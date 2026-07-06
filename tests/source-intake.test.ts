import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import zlib from "node:zlib";

import {
  acquireGitSource,
  acquireLocalZipSource,
  buildSourceQuarantineReport,
  buildSourceManifest,
  inspectZipArchive,
  runSourceMalwareScannerCommand,
  runSourceSecretScan,
  writeSourceSecretScanArtifact,
  writeSourceQuarantineReport
} from "../src/source-intake";

const execFileAsync = promisify(execFile);

test("source intake acquires a clean local zip and builds a manifest", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-source-"));
  const archivePath = path.join(baseDir, "source.zip");
  const destinationDir = path.join(baseDir, "quarantine", "source");
  await fs.writeFile(archivePath, makeZip([
    {
      name: "package.json",
      data: JSON.stringify({ scripts: { build: "tsc -p tsconfig.json", test: "node --test" } })
    },
    {
      name: "src/index.ts",
      data: "export const value = 42;\n"
    }
  ]));

  const acquired = await acquireLocalZipSource({ archivePath, destinationDir });

  assert.equal(acquired.kind, "local-zip");
  assert.equal(acquired.inspection?.status, "passed");
  assert.equal(acquired.manifest.fileCount, 2);
  assert.ok(acquired.manifest.languages.some((language) => language.language === "TypeScript"));
  assert.ok(acquired.manifest.packageManifests.some((manifest) => manifest.path === "package.json" && manifest.kind === "node-package"));
  assert.ok(acquired.manifest.candidateBuildCommands.some((command) => command.command === "npm run build"));
  assert.equal(acquired.manifest.buildPlan.status, "ready");
  assert.equal(await fs.readFile(path.join(destinationDir, "src", "index.ts"), "utf8"), "export const value = 42;\n");

  const quarantineReport = buildSourceQuarantineReport({
    sourceKind: acquired.kind,
    manifest: acquired.manifest,
    inspection: acquired.inspection
  });
  assert.equal(quarantineReport.schemaVersion, "source.quarantine-report.v1");
  assert.equal(quarantineReport.status, "passed");
  assert.equal(quarantineReport.fileCount, 2);
});

test("source quarantine rejects archive path traversal", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-source-"));
  const archivePath = path.join(baseDir, "evil.zip");
  await fs.writeFile(archivePath, makeZip([{ name: "../evil.txt", data: "escaped\n" }]));

  const inspection = await inspectZipArchive(archivePath);

  assert.equal(inspection.status, "failed");
  assert.match(inspection.findings.join("\n"), /escapes extraction root/);
  await assert.rejects(
    acquireLocalZipSource({ archivePath, destinationDir: path.join(baseDir, "quarantine") }),
    /Source quarantine failed/
  );
});

test("source quarantine enforces file count and symlink policy", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-source-"));
  const manyFilesArchive = path.join(baseDir, "many.zip");
  await fs.writeFile(manyFilesArchive, makeZip([
    { name: "a.txt", data: "a\n" },
    { name: "b.txt", data: "b\n" }
  ]));
  const symlinkArchive = path.join(baseDir, "symlink.zip");
  await fs.writeFile(symlinkArchive, makeZip([
    { name: "linked-secret", data: "../secret", mode: 0o120777 }
  ]));

  const tooMany = await inspectZipArchive(manyFilesArchive, { maxFiles: 1 });
  const symlink = await inspectZipArchive(symlinkArchive);

  assert.equal(tooMany.status, "failed");
  assert.match(tooMany.findings.join("\n"), /max file count/);
  assert.equal(symlink.status, "failed");
  assert.match(symlink.findings.join("\n"), /unsafe symlink/);
});

test("source quarantine detects executable entries and high expansion ratios", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-source-"));
  const executableArchive = path.join(baseDir, "executable.zip");
  await fs.writeFile(executableArchive, makeZip([
    { name: "scripts/install.sh", data: "#!/bin/sh\necho installing\n", mode: 0o100755 }
  ]));
  const highExpansionArchive = path.join(baseDir, "expanded.zip");
  await fs.writeFile(highExpansionArchive, makeZip([
    { name: "large.txt", data: "a".repeat(2 * 1024 * 1024) }
  ]));

  const executable = await inspectZipArchive(executableArchive);
  const highExpansion = await inspectZipArchive(highExpansionArchive, { maxCompressionRatio: 10 });

  assert.equal(executable.status, "failed");
  assert.ok(executable.executableFiles.includes("scripts/install.sh"));
  assert.match(executable.findings.join("\n"), /executable file/);
  assert.equal(highExpansion.status, "failed");
  assert.ok(highExpansion.maxExpansionRatio > 10);
  assert.match(highExpansion.findings.join("\n"), /compression ratio/);
});

test("source manifest inventories nested archives and binary files", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-source-"));
  const root = path.join(baseDir, "source");
  await fs.mkdir(path.join(root, "assets"), { recursive: true });
  await fs.mkdir(path.join(root, "scripts"), { recursive: true });
  await fs.writeFile(path.join(root, "assets", "bundle.zip"), Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  await fs.writeFile(path.join(root, "assets", "logo.png"), Buffer.from([0, 1, 2, 3]));
  await fs.writeFile(path.join(root, "README.md"), "# Project\n");
  await fs.writeFile(path.join(root, "scripts", "install.sh"), "#!/bin/sh\n", "utf8");
  await fs.chmod(path.join(root, "scripts", "install.sh"), 0o755);

  const manifest = await buildSourceManifest(root);

  assert.equal(manifest.fileCount, 4);
  assert.ok(manifest.nestedArchives.includes("assets/bundle.zip"));
  assert.ok(manifest.binaryFiles.includes("assets/logo.png"));
  assert.ok(manifest.executableFiles.includes("scripts/install.sh"));
  assert.ok(manifest.contentTypes.some((contentType) => contentType.mimeType === "application/archive"));
  assert.ok(manifest.contentTypes.some((contentType) => contentType.mimeType === "image/png"));
});

test("source manifest plans safe commands for common non-node ecosystems", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-source-planning-"));
  const root = path.join(baseDir, "source");
  await fs.mkdir(path.join(root, "python-poetry"), { recursive: true });
  await fs.writeFile(path.join(root, "python-poetry", "pyproject.toml"), "[tool.poetry]\nname = 'demo'\n", "utf8");
  await fs.mkdir(path.join(root, "python-uv"), { recursive: true });
  await fs.writeFile(path.join(root, "python-uv", "pyproject.toml"), "[project]\nname = 'demo'\n", "utf8");
  await fs.writeFile(path.join(root, "python-uv", "uv.lock"), "", "utf8");
  await fs.mkdir(path.join(root, "python-pip"), { recursive: true });
  await fs.writeFile(path.join(root, "python-pip", "requirements.txt"), "pytest\n", "utf8");
  await fs.mkdir(path.join(root, "go"), { recursive: true });
  await fs.writeFile(path.join(root, "go", "go.mod"), "module example.com/demo\n", "utf8");
  await fs.mkdir(path.join(root, "rust"), { recursive: true });
  await fs.writeFile(path.join(root, "rust", "Cargo.toml"), "[package]\nname = 'demo'\nversion = '0.1.0'\n", "utf8");
  await fs.mkdir(path.join(root, "gradle"), { recursive: true });
  await fs.writeFile(path.join(root, "gradle", "build.gradle"), "plugins { id 'java' }\n", "utf8");
  await fs.writeFile(path.join(root, "gradle", "gradlew"), "#!/bin/sh\n", "utf8");
  await fs.mkdir(path.join(root, "maven"), { recursive: true });
  await fs.writeFile(path.join(root, "maven", "pom.xml"), "<project></project>\n", "utf8");

  const manifest = await buildSourceManifest(root);
  const commands = manifest.candidateBuildCommands.map((command) => `${command.cwd}: ${command.command}`);

  assert.equal(manifest.buildPlan.status, "ready");
  assert.ok(commands.includes("python-poetry: poetry install"));
  assert.ok(commands.includes("python-poetry: poetry run pytest"));
  assert.ok(commands.includes("python-uv: uv sync"));
  assert.ok(commands.includes("python-uv: uv run pytest"));
  assert.ok(commands.includes("python-pip: python -m pip install -r requirements.txt"));
  assert.ok(commands.includes("go: go test ./..."));
  assert.ok(commands.includes("rust: cargo fetch"));
  assert.ok(commands.includes("rust: cargo test"));
  assert.ok(commands.includes("gradle: ./gradlew test"));
  assert.ok(commands.includes("maven: mvn test"));
});

test("source manifest blocks build planning when no safe project root is inferred", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-source-no-plan-"));
  const root = path.join(baseDir, "source");
  await fs.mkdir(root, { recursive: true });
  await fs.writeFile(path.join(root, "README.md"), "# Notes\n", "utf8");

  const manifest = await buildSourceManifest(root);

  assert.equal(manifest.buildPlan.status, "blocked");
  assert.match(manifest.buildPlan.findings.join("\n"), /No supported project root/);
  assert.equal(manifest.candidateBuildCommands.length, 0);
});

test("source intake clones a git source and emits the same manifest shape", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-source-git-"));
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(path.join(repoPath, "src"), { recursive: true });
  await fs.writeFile(path.join(repoPath, "package.json"), JSON.stringify({ scripts: { test: "node --test" } }), "utf8");
  await fs.writeFile(path.join(repoPath, "src", "index.js"), "module.exports = 42;\n", "utf8");
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.email", "test@example.invalid"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.name", "Test User"], { cwd: repoPath });
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], { cwd: repoPath });

  const acquired = await acquireGitSource({
    repoUrl: repoPath,
    destinationDir: path.join(baseDir, "quarantine", "repo")
  });

  assert.equal(acquired.kind, "git");
  assert.equal(acquired.manifest.schemaVersion, "source.manifest.v1");
  assert.equal(acquired.manifest.fileCount, 2);
  assert.ok(acquired.manifest.languages.some((language) => language.language === "JavaScript"));
  assert.ok(acquired.manifest.candidateBuildCommands.some((command) => command.command === "npm test"));
});

test("source quarantine report normalizes manifest-only source and writes an artifact", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-source-report-"));
  const root = path.join(baseDir, "source");
  await fs.mkdir(path.join(root, "assets"), { recursive: true });
  await fs.writeFile(path.join(root, "README.md"), "# Project\n", "utf8");
  await fs.writeFile(path.join(root, "assets", "nested.zip"), Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  const manifest = await buildSourceManifest(root);
  const report = buildSourceQuarantineReport({
    sourceKind: "git",
    manifest
  });
  const written = await writeSourceQuarantineReport({
    report,
    outputDir: path.join(baseDir, "run")
  });

  assert.equal(report.status, "warning");
  assert.equal(report.riskSummary.nestedArchiveCount, 1);
  assert.ok(report.contentTypes.some((contentType) => contentType.mimeType === "application/archive"));
  assert.equal(written.artifactPath, path.join(baseDir, "run", "source", "quarantine-report.json"));
  assert.equal(JSON.parse(await fs.readFile(written.artifactPath, "utf8")).schemaVersion, "source.quarantine-report.v1");
});

test("source quarantine report scores binary-heavy packages", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-source-binary-risk-"));
  const root = path.join(baseDir, "source");
  await fs.mkdir(path.join(root, "assets"), { recursive: true });
  await fs.writeFile(path.join(root, "README.md"), "# Project\n", "utf8");
  await fs.writeFile(path.join(root, "assets", "a.png"), Buffer.from([0, 1, 2]));
  await fs.writeFile(path.join(root, "assets", "b.png"), Buffer.from([0, 1, 2]));
  await fs.writeFile(path.join(root, "assets", "c.sqlite"), Buffer.from([0, 1, 2]));
  const report = buildSourceQuarantineReport({
    sourceKind: "git",
    manifest: await buildSourceManifest(root)
  });

  assert.equal(report.status, "warning");
  assert.equal(report.binaryRisk.severity, "high");
  assert.equal(report.binaryRisk.binaryFileRatio, 0.75);
  assert.equal(report.riskSummary.binaryRiskSeverity, "high");
});

test("source malware scanner command normalizes clean infected and failed scanner results", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-source-malware-"));
  const targetPath = path.join(baseDir, "source");
  await fs.mkdir(targetPath, { recursive: true });
  const clean = await runSourceMalwareScannerCommand({
    targetPath,
    scanner: {
      scannerName: "fake-clean",
      command: ["node", "-e", "process.exit(0)"]
    }
  });
  const infected = await runSourceMalwareScannerCommand({
    targetPath,
    scanner: {
      scannerName: "fake-infected",
      command: ["node", "-e", "console.log(process.argv[1] + ': Eicar-Test-Signature FOUND'); process.exit(1)"]
    }
  });
  const failed = await runSourceMalwareScannerCommand({
    targetPath,
    scanner: {
      scannerName: "fake-failed",
      command: ["node", "-e", "console.error('scanner crashed'); process.exit(2)"]
    }
  });
  const report = buildSourceQuarantineReport({
    sourceKind: "git",
    rootPath: targetPath,
    malwareScan: infected
  });

  assert.equal(clean.status, "clean");
  assert.equal(infected.status, "infected");
  assert.equal(infected.findings[0].signature, "Eicar-Test-Signature");
  assert.equal(failed.status, "failed");
  assert.match(failed.error ?? "", /Command failed/);
  assert.equal(report.status, "failed");
  assert.equal(report.riskSummary.malwareFindingCount, 1);
});

test("source secret scan writes first-class quarantine artifact and escalates report", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-source-secret-"));
  const root = path.join(baseDir, "source");
  await fs.mkdir(root, { recursive: true });
  await fs.writeFile(path.join(root, ".env"), "API_KEY='abcdefghijklmnopqrstuvwxyz123456'\n", "utf8");
  await fs.writeFile(path.join(root, "index.js"), "console.log('ok');\n", "utf8");
  const secretScan = await runSourceSecretScan({ rootPath: root });
  const written = await writeSourceSecretScanArtifact({
    result: secretScan,
    outputDir: path.join(baseDir, "run")
  });
  const report = buildSourceQuarantineReport({
    sourceKind: "git",
    manifest: await buildSourceManifest(root),
    secretScan
  });

  assert.equal(secretScan.status, "failed");
  assert.equal(secretScan.findingCount, 1);
  assert.equal(secretScan.findings[0].ruleId, "generic-secret-assignment");
  assert.doesNotMatch(secretScan.findings[0].excerpt, /abcdefghijklmnopqrstuvwxyz123456/);
  assert.equal(written.artifactPath, path.join(baseDir, "run", "source", "secret-scan.json"));
  assert.equal(JSON.parse(await fs.readFile(written.artifactPath, "utf8")).schemaVersion, "source.secret-scan.v1");
  assert.equal(report.status, "failed");
  assert.equal(report.riskSummary.secretFindingCount, 1);
});

interface ZipEntryInput {
  name: string;
  data: string | Buffer;
  mode?: number;
}

function makeZip(entries: ZipEntryInput[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const filename = Buffer.from(entry.name);
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data);
    const compressed = zlib.deflateRawSync(data);
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt32LE(0, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(filename.length, 26);
    localHeader.writeUInt16LE(0, 28);
    localParts.push(localHeader, filename, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(0x0314, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt32LE(0, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(filename.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(((entry.mode ?? 0o100644) * 0x10000) >>> 0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    centralParts.push(centralHeader, filename);
    offset += localHeader.length + filename.length + compressed.length;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const localData = Buffer.concat(localParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirectory.length, 12);
  eocd.writeUInt32LE(localData.length, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([localData, centralDirectory, eocd]);
}
