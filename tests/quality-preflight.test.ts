import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  buildQualityPreflightSummary,
  renderQualityPreflightMarkdown,
  writeQualityPreflightArtifacts
} from "../src/quality-preflight";
import { SandboxRunResult } from "../src/sandbox-runner";
import { buildSourceManifest, SourceQuarantineInspection } from "../src/source-intake";

test("quality preflight summarizes a documented tested linted package", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-quality-preflight-"));
  const sourceDir = path.join(baseDir, "source");
  await writeHealthyNodePackage(sourceDir);
  const manifest = await buildSourceManifest(sourceDir);
  const summary = await buildQualityPreflightSummary({
    manifest,
    quarantine: quarantine(sourceDir, "passed"),
    sandbox: sandboxResult(baseDir, "completed", [
      "npm install",
      "npm run build",
      "npm test",
      "npm run lint",
      "npm run typecheck"
    ]),
    generatedAt: "2026-06-07T20:00:00.000Z"
  });

  assert.equal(summary.schemaVersion, "quality.preflight-summary.v1");
  assert.equal(summary.status, "passed");
  assert.equal(summary.source.fileCount > 0, true);
  assert.equal(dimension(summary, "documentation")?.status, "pass");
  assert.equal(dimension(summary, "tests")?.status, "pass");
  assert.equal(dimension(summary, "lint-types")?.status, "pass");
  assert.equal(dimension(summary, "sandbox")?.status, "pass");
  assert.equal(signal(summary, "package-structure", "package.manifests")?.status, "pass");
  assert.match(signal(summary, "package-structure", "package.manifests")?.note ?? "", /Found package manifest/);
  assert.doesNotMatch(signal(summary, "package-structure", "package.manifests")?.note ?? "", /No package manifest/);
  assert.equal(signal(summary, "package-structure", "package.roots")?.status, "pass");
  assert.match(signal(summary, "package-structure", "package.roots")?.note ?? "", /Found candidate project root/);
  assert.doesNotMatch(signal(summary, "package-structure", "package.roots")?.note ?? "", /No candidate project root/);
  assert.equal(signal(summary, "package-structure", "package.lockfiles")?.status, "pass");
  assert.match(signal(summary, "package-structure", "package.lockfiles")?.note ?? "", /Found dependency lockfile/);
  assert.doesNotMatch(signal(summary, "package-structure", "package.lockfiles")?.note ?? "", /No dependency lockfile/);
  assert.ok(summary.reusableArtifacts.includes("quality/preflight-summary.json"));
  assert.match(renderQualityPreflightMarkdown(summary), /Documentation Posture/);
});

test("quality preflight warns on missing docs tests lint package hygiene and TODO-heavy files", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-quality-preflight-"));
  const sourceDir = path.join(baseDir, "source");
  await fs.mkdir(path.join(sourceDir, "src"), { recursive: true });
  await fs.writeFile(path.join(sourceDir, "package.json"), JSON.stringify({ scripts: { start: "node src/index.js" } }), "utf8");
  await fs.writeFile(path.join(sourceDir, "src", "index.js"), `${Array.from({ length: 25 }, (_, index) => `// TODO item ${index}`).join("\n")}\nmodule.exports = function work() { return 42; };\n`, "utf8");
  await fs.writeFile(path.join(sourceDir, "asset.bin"), Buffer.from([0, 1, 2, 3]));
  const manifest = await buildSourceManifest(sourceDir);
  const summary = await buildQualityPreflightSummary({
    manifest,
    generatedAt: "2026-06-07T20:10:00.000Z"
  });

  assert.equal(summary.status, "warning");
  assert.equal(dimension(summary, "documentation")?.status, "warn");
  assert.equal(dimension(summary, "tests")?.status, "warn");
  assert.equal(dimension(summary, "lint-types")?.status, "warn");
  assert.ok(summary.warnings.some((warning) => /README present/.test(warning)));
  assert.ok(summary.warnings.some((warning) => /Test files present/.test(warning)));
  assert.ok(summary.warnings.some((warning) => /Lockfile present/.test(warning)));
  assert.ok(summary.warnings.some((warning) => /TODO\/FIXME\/HACK density/.test(warning)));
});

test("quality preflight accepts dependency-only sandbox network phases", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-quality-preflight-"));
  const sourceDir = path.join(baseDir, "source");
  await writeHealthyNodePackage(sourceDir);
  const manifest = await buildSourceManifest(sourceDir);
  const sandbox = sandboxResult(baseDir, "completed", [
    "npm ci --no-audit --fund=false --fetch-retries=1 --fetch-timeout=30000",
    "npm run build",
    "npm test",
    "npm run lint"
  ]);
  sandbox.networkPolicy = {
    requested: "enabled-for-dependency-install",
    effectiveDockerNetwork: "bridge",
    staticInspectionNetworkDisabled: false
  };
  sandbox.phases = [
    {
      id: "dependency-prep",
      label: "Dependency preparation",
      commands: ["npm ci --no-audit --fund=false --fetch-retries=1 --fetch-timeout=30000"],
      network: "enabled-for-dependency-install",
      effectiveDockerNetwork: "bridge",
      status: "completed",
      exitCode: 0,
      durationMs: 10
    },
    {
      id: "build",
      label: "Build",
      commands: ["npm run build"],
      network: "none",
      effectiveDockerNetwork: "none",
      status: "completed",
      exitCode: 0,
      durationMs: 10
    },
    {
      id: "verification",
      label: "Verification",
      commands: ["npm test", "npm run lint"],
      network: "none",
      effectiveDockerNetwork: "none",
      status: "completed",
      exitCode: 0,
      durationMs: 10
    },
    {
      id: "artifact-collection",
      label: "Artifact collection",
      commands: [],
      network: "none",
      effectiveDockerNetwork: "none",
      status: "completed",
      exitCode: 0,
      durationMs: 10
    }
  ];

  const summary = await buildQualityPreflightSummary({
    manifest,
    quarantine: quarantine(sourceDir, "passed"),
    sandbox,
    generatedAt: "2026-06-07T20:15:00.000Z"
  });

  assert.equal(signal(summary, "sandbox", "sandbox.network")?.status, "pass");
  assert.match(signal(summary, "sandbox", "sandbox.network")?.note ?? "", /Network was limited to dependency preparation/);
  assert.equal(summary.blockers.some((blocker) => /Sandbox network policy/.test(blocker)), false);
});

test("quality preflight records failed quarantine and sandbox as blockers", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-quality-preflight-"));
  const sourceDir = path.join(baseDir, "source");
  await writeHealthyNodePackage(sourceDir);
  const manifest = await buildSourceManifest(sourceDir);
  const summary = await buildQualityPreflightSummary({
    manifest,
    quarantine: quarantine(sourceDir, "failed", ["Archive contains nested archive: source.zip."]),
    sandbox: sandboxResult(baseDir, "failed", ["npm test"], 7),
    generatedAt: "2026-06-07T20:20:00.000Z"
  });

  assert.equal(summary.status, "failed");
  assert.ok(summary.blockers.some((blocker) => /Quarantine result/.test(blocker)));
  assert.ok(summary.blockers.some((blocker) => /Sandbox command status/.test(blocker)));
});

test("quality preflight writer stores JSON and markdown artifacts", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-quality-preflight-"));
  const sourceDir = path.join(baseDir, "source");
  const outputDir = path.join(baseDir, "run");
  await writeHealthyNodePackage(sourceDir);
  const summary = await buildQualityPreflightSummary({
    manifest: await buildSourceManifest(sourceDir),
    generatedAt: "2026-06-07T20:30:00.000Z"
  });

  const written = await writeQualityPreflightArtifacts({ summary, outputDir });

  assert.equal(JSON.parse(await fs.readFile(written.summaryPath, "utf8")).schemaVersion, "quality.preflight-summary.v1");
  assert.match(await fs.readFile(written.markdownPath, "utf8"), /Quality Preflight Summary/);
});

async function writeHealthyNodePackage(sourceDir: string): Promise<void> {
  await fs.mkdir(path.join(sourceDir, "src", "__tests__"), { recursive: true });
  await fs.mkdir(path.join(sourceDir, "docs"), { recursive: true });
  await fs.mkdir(path.join(sourceDir, ".github", "workflows"), { recursive: true });
  await fs.writeFile(path.join(sourceDir, "README.md"), "# Project\n\nRun npm test.\n", "utf8");
  await fs.writeFile(path.join(sourceDir, "docs", "architecture.md"), "# Architecture\n", "utf8");
  await fs.writeFile(path.join(sourceDir, ".env.example"), "API_KEY=\n", "utf8");
  await fs.writeFile(path.join(sourceDir, ".github", "workflows", "ci.yml"), "name: ci\n", "utf8");
  await fs.writeFile(path.join(sourceDir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true } }), "utf8");
  await fs.writeFile(path.join(sourceDir, "vitest.config.ts"), "export default { test: { coverage: { enabled: true } } };\n", "utf8");
  await fs.writeFile(path.join(sourceDir, "eslint.config.js"), "module.exports = [];\n", "utf8");
  await fs.writeFile(path.join(sourceDir, "package-lock.json"), JSON.stringify({ lockfileVersion: 3 }), "utf8");
  await fs.writeFile(
    path.join(sourceDir, "package.json"),
    JSON.stringify({
      scripts: {
        build: "tsc -p tsconfig.json",
        test: "node --test",
        lint: "eslint src",
        typecheck: "tsc --noEmit"
      }
    }),
    "utf8"
  );
  await fs.writeFile(path.join(sourceDir, "src", "index.ts"), "export const value = 42;\n", "utf8");
  await fs.writeFile(path.join(sourceDir, "src", "__tests__", "index.test.ts"), "import '../index';\n", "utf8");
}

function quarantine(rootPath: string, status: SourceQuarantineInspection["status"], findings: string[] = []): SourceQuarantineInspection {
  return {
    schemaVersion: "source.quarantine-inspection.v1",
    status,
    archivePath: path.join(rootPath, "source.zip"),
    entryCount: 1,
    totalUncompressedBytes: 1,
    findings,
    entries: [],
    nestedArchives: findings.some((finding) => /nested archive/i.test(finding)) ? ["source.zip"] : [],
    binaryFiles: [],
    executableFiles: [],
    contentTypes: [],
    maxExpansionRatio: 0
  };
}

function sandboxResult(
  baseDir: string,
  status: SandboxRunResult["status"],
  commands: string[],
  exitCode = 0
): SandboxRunResult {
  return {
    schemaVersion: "sandbox.result.v1",
    status,
    exitCode: status === "completed" ? 0 : exitCode,
    image: "node:26-alpine",
    commandLanguage: {
      kind: "container-shell-v1",
      shell: "sh -lc",
      hostExecution: false,
      commandStringsAreShell: true,
      multilineCommandsAllowed: false
    },
    commands,
    artifactPaths: ["dist"],
    collectedArtifacts: status === "completed" ? ["dist/result.txt"] : [],
    logPath: path.join(baseDir, "sandbox.log"),
    resultPath: path.join(baseDir, "sandbox-result.json"),
    summaryPath: path.join(baseDir, "sandbox-summary.json"),
    networkPolicy: {
      requested: "none",
      effectiveDockerNetwork: "none",
      staticInspectionNetworkDisabled: true
    },
    resourceLimits: {
      cpus: 1,
      memory: "768m",
      pidsLimit: 256,
      timeoutMs: 120000,
      readOnlyRootFilesystem: true,
      sourceMount: "read-only",
      outputMount: "declared-artifacts-only",
      ephemeralWritableMounts: ["/tmp", "/work/source"],
      dockerSocketMounted: false,
      secretsInjected: false,
      runAsUser: "1000:1000",
      runAsNonRoot: true
    },
    durationMs: 25,
    error: status === "failed" ? "failed" : undefined
  };
}

function dimension(
  summary: Awaited<ReturnType<typeof buildQualityPreflightSummary>>,
  id: string
) {
  return summary.dimensions.find((candidate) => candidate.id === id);
}

function signal(
  summary: Awaited<ReturnType<typeof buildQualityPreflightSummary>>,
  dimensionId: string,
  signalId: string
) {
  return dimension(summary, dimensionId)?.signals.find((candidate) => candidate.id === signalId);
}
