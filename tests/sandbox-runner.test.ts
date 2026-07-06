import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";

import { checkDockerReadiness, createSandboxProvider, ensureDockerReadiness, planSandboxRun, runSandbox } from "../src/sandbox-runner";
import { buildSourceManifest } from "../src/source-intake";

const execFileAsync = promisify(execFile);
const nodeImage = "node:26-alpine";

test("sandbox planner chooses a node image and candidate commands from source manifest", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-sandbox-"));
  const sourceDir = path.join(baseDir, "source");
  await writeNodeFixture(sourceDir);

  const manifest = await buildSourceManifest(sourceDir);
  const plan = planSandboxRun({ manifest });

  assert.equal(plan.schemaVersion, "sandbox.plan.v1");
  assert.equal(plan.image, nodeImage);
  assert.deepEqual(plan.commandLanguage, {
    kind: "container-shell-v1",
    shell: "sh -lc",
    hostExecution: false,
    commandStringsAreShell: true,
    multilineCommandsAllowed: false
  });
  assert.equal(plan.network, "enabled-for-dependency-install");
  assert.deepEqual(plan.phases?.map((phase) => [phase.id, phase.network]), [
    ["dependency-prep", "enabled-for-dependency-install"],
    ["build", "none"],
    ["verification", "none"]
  ]);
  assert.equal(plan.pidsLimit, 256);
  assert.ok(plan.runAsUser === undefined || /^\d+:\d+$/.test(plan.runAsUser));
  assert.ok(plan.commands.some((command) => command.startsWith("npm install ") && command.includes("--fetch-timeout=30000")));
  assert.ok(plan.commands.includes("npm run build"));
});

test("sandbox planner supports explicit resource and non-root policy", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-sandbox-"));
  const sourceDir = path.join(baseDir, "source");
  await writeNodeFixture(sourceDir);

  const manifest = await buildSourceManifest(sourceDir);
  const plan = planSandboxRun({
    manifest,
    cpus: 2,
    memory: "1g",
    pidsLimit: 64,
    timeoutMs: 30000,
    runAsUser: "1000:1000"
  });

  assert.equal(plan.cpus, 2);
  assert.equal(plan.memory, "1g");
  assert.equal(plan.pidsLimit, 64);
  assert.equal(plan.timeoutMs, 30000);
  assert.equal(plan.runAsUser, "1000:1000");
});

test("sandbox planner accepts workflow and profile command overrides", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-sandbox-"));
  const sourceDir = path.join(baseDir, "source");
  await writeNodeFixture(sourceDir);
  const manifest = await buildSourceManifest(sourceDir);

  const plan = planSandboxRun({
    manifest,
    overrides: {
      commands: ["npm run lint", "npm test -- --runInBand"],
      artifactPaths: ["coverage"],
      network: "enabled",
      timeoutMs: 45000,
      reason: "Launch Audit profile requests lint/test evidence."
    }
  });

  assert.deepEqual(plan.commands, ["npm run lint", "npm test -- --runInBand"]);
  assert.deepEqual(plan.artifactPaths, ["coverage"]);
  assert.equal(plan.network, "enabled");
  assert.equal(plan.timeoutMs, 45000);
});

test("sandbox planner rejects ambiguous command-language entries", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-sandbox-"));
  const sourceDir = path.join(baseDir, "source");
  await writeNodeFixture(sourceDir);
  const manifest = await buildSourceManifest(sourceDir);

  assert.throws(
    () => planSandboxRun({ manifest, commands: ["npm run build\ncat /etc/passwd"] }),
    /single-line container shell command/
  );
  assert.throws(
    () => planSandboxRun({ manifest, commands: [""] }),
    /must not be empty/
  );
  assert.throws(
    () => planSandboxRun({ manifest, commands: ["npm run build\0"] }),
    /null byte/
  );
  assert.throws(
    () => planSandboxRun({ manifest, commands: Array.from({ length: 51 }, () => "npm run build") }),
    /exceeds 50 command/
  );
});

test("sandbox planner rejects ambiguous artifact paths", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-sandbox-"));
  const sourceDir = path.join(baseDir, "source");
  await writeNodeFixture(sourceDir);
  const manifest = await buildSourceManifest(sourceDir);

  assert.throws(
    () => planSandboxRun({ manifest, artifactPaths: ["dist/../secrets"] }),
    /Unsafe artifact path/
  );
  assert.throws(
    () => planSandboxRun({ manifest, artifactPaths: ["dist\nsecrets"] }),
    /Unsafe artifact path/
  );
  assert.throws(
    () => planSandboxRun({ manifest, artifactPaths: ["\\etc\\passwd"] }),
    /Unsafe artifact path/
  );
  const plan = planSandboxRun({ manifest, artifactPaths: ["dist//result"] });
  assert.deepEqual(plan.artifactPaths, ["dist/result"]);
});

test("sandbox planner blocks when no safe build commands are inferred", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-sandbox-"));
  const sourceDir = path.join(baseDir, "source");
  await fs.mkdir(sourceDir, { recursive: true });
  await fs.writeFile(path.join(sourceDir, "README.md"), "# Notes\n", "utf8");
  const manifest = await buildSourceManifest(sourceDir);

  assert.throws(
    () => planSandboxRun({ manifest }),
    /Sandbox plan blocked: No supported project root/
  );
  const emptyPlan = planSandboxRun({ manifest, allowEmptyCommands: true });
  assert.deepEqual(emptyPlan.commands, []);
});

test("sandbox runner validates prebuilt plan command language before Docker readiness", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-sandbox-"));
  const sourceDir = path.join(baseDir, "source");
  const outputDir = path.join(baseDir, "sandbox-output");
  await writeNodeFixture(sourceDir);
  const manifest = await buildSourceManifest(sourceDir);
  const plan = planSandboxRun({
    manifest,
    artifactPaths: ["dist"],
    commands: ["npm run build"],
    image: nodeImage
  });

  await assert.rejects(
    () =>
      runSandbox({
        sourceDir,
        outputDir,
        plan: {
          ...plan,
          phases: [
            {
              id: "build",
              label: "Build",
              commands: ["npm run build\ncat /etc/passwd"],
              network: "none"
            }
          ]
        }
      }),
    /single-line container shell command/
  );
});

test("sandbox runner checks Docker readiness before execution", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-sandbox-"));
  const sourceDir = path.join(baseDir, "source");
  const outputDir = path.join(baseDir, "sandbox-output");
  await writeNodeFixture(sourceDir);
  const manifest = await buildSourceManifest(sourceDir);
  const plan = planSandboxRun({
    manifest,
    artifactPaths: ["dist"],
    commands: ["npm run build"],
    image: nodeImage
  });

  const result = await runSandbox({
    sourceDir,
    outputDir,
    plan,
    dockerCommand: "__agent_harness_missing_docker__"
  });

  assert.equal(result.status, "failed");
  assert.equal(result.exitCode, null);
  assert.equal(result.commandLanguage.kind, "container-shell-v1");
  assert.equal(result.commandLanguage.hostExecution, false);
  assert.equal(result.dockerReadiness?.status, "missing");
  assert.match(result.error ?? "", /Docker unavailable/);
  assert.match(await fs.readFile(result.logPath, "utf8"), /docker readiness/);
  const summary = JSON.parse(await fs.readFile(result.summaryPath, "utf8"));
  assert.equal(summary.status, "failed");
  assert.equal(summary.commandLanguage.kind, "container-shell-v1");
  assert.equal(summary.dockerReadiness.status, "missing");
});

test("sandbox provider handle exposes readiness and bounded copy helpers", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-sandbox-"));
  const sourceDir = path.join(baseDir, "source");
  const outputDir = path.join(baseDir, "sandbox-output");
  const workDir = path.join(outputDir, "workspace");
  await writeNodeFixture(sourceDir);
  await fs.mkdir(workDir, { recursive: true });
  await fs.mkdir(outputDir, { recursive: true });
  const manifest = await buildSourceManifest(sourceDir);
  const plan = planSandboxRun({
    manifest,
    artifactPaths: ["dist"],
    commands: ["npm run build"],
    image: nodeImage
  });
  const inputFile = path.join(baseDir, "input.txt");
  const copiedOut = path.join(baseDir, "copied-out.txt");
  await fs.writeFile(inputFile, "provider copy\n", "utf8");

  const provider = await createSandboxProvider({
    sourceDir,
    outputDir,
    workDir,
    plan,
    dockerCommand: "__agent_harness_missing_docker__"
  });

  try {
    assert.equal(provider.kind, "docker");
    assert.equal(provider.readiness.status, "missing");
    await provider.copyFileIn(inputFile, "nested/input.txt");
    assert.equal(await fs.readFile(path.join(workDir, "nested", "input.txt"), "utf8"), "provider copy\n");
    await assert.rejects(() => provider.copyFileIn(inputFile, "../escape.txt"), /escapes root/);
    await fs.mkdir(path.join(outputDir, "artifacts"), { recursive: true });
    await fs.writeFile(path.join(outputDir, "artifacts", "result.txt"), "result\n", "utf8");
    await provider.copyFileOut("artifacts/result.txt", copiedOut);
    assert.equal(await fs.readFile(copiedOut, "utf8"), "result\n");
  } finally {
    await provider.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("sandbox provider streams full output while retaining bounded snippets", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-sandbox-"));
  const sourceDir = path.join(baseDir, "source");
  const outputDir = path.join(baseDir, "sandbox-output");
  const workDir = path.join(outputDir, "workspace");
  const stdoutBodyLength = 1024 * 1024;
  const stderrBodyLength = 768 * 1024;
  const stdoutTail = "STDOUT_TAIL";
  const stderrTail = "STDERR_TAIL";
  const fakeDocker = await writeFakeDockerBinary(baseDir, {
    stdoutText: `"O".repeat(${stdoutBodyLength}) + ${JSON.stringify(stdoutTail)}`,
    stderrText: `"E".repeat(${stderrBodyLength}) + ${JSON.stringify(stderrTail)}`
  });
  await writeNodeFixture(sourceDir);
  await fs.mkdir(workDir, { recursive: true });
  await fs.mkdir(outputDir, { recursive: true });
  const manifest = await buildSourceManifest(sourceDir);
  const plan = planSandboxRun({
    manifest,
    artifactPaths: ["dist"],
    commands: ["npm run build"],
    image: nodeImage
  });
  const provider = await createSandboxProvider({
    sourceDir,
    outputDir,
    workDir,
    plan,
    dockerCommand: fakeDocker
  });

  try {
    let streamedStdoutLength = 0;
    let streamedStderrLength = 0;
    const execution = await provider.exec({
      phase: {
        id: "build",
        label: "Build",
        commands: ["npm run build"],
        network: "none"
      },
      timeoutMs: 10000,
      onOutput: (event) => {
        if (event.stream === "stdout") {
          streamedStdoutLength += event.text.length;
        } else {
          streamedStderrLength += event.text.length;
        }
      }
    });

    assert.equal(provider.readiness.status, "ready");
    assert.equal(execution.phaseResult.status, "completed");
    assert.equal(streamedStdoutLength, stdoutBodyLength + stdoutTail.length);
    assert.equal(streamedStderrLength, stderrBodyLength + stderrTail.length);
    assert.equal(
      execution.phaseResult.stdoutSnippet,
      `${"O".repeat(4000)}\n...[truncated ${stdoutBodyLength + stdoutTail.length - 4000} chars]`
    );
    assert.equal(
      execution.phaseResult.stderrSnippet,
      `${"E".repeat(4000)}\n...[truncated ${stderrBodyLength + stderrTail.length - 4000} chars]`
    );
    assert.doesNotMatch(execution.phaseResult.stdoutSnippet ?? "", /STDOUT_TAIL/);
    assert.doesNotMatch(execution.phaseResult.stderrSnippet ?? "", /STDERR_TAIL/);
  } finally {
    await provider.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("sandbox runner writes bounded phase output in result artifacts", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-sandbox-"));
  const sourceDir = path.join(baseDir, "source");
  const outputDir = path.join(baseDir, "sandbox-output");
  const fakeDocker = await writeFakeDockerBinary(baseDir, {
    stdoutText: `"R".repeat(${256 * 1024}) + "RUNNER_STDOUT_TAIL"`,
    stderrText: `"S".repeat(${128 * 1024}) + "RUNNER_STDERR_TAIL"`,
    writeArtifact: true
  });
  await writeNodeFixture(sourceDir);
  const manifest = await buildSourceManifest(sourceDir);
  const plan = planSandboxRun({
    manifest,
    artifactPaths: ["dist"],
    commands: ["npm run build"],
    image: nodeImage
  });

  try {
    const result = await runSandbox({ sourceDir, outputDir, plan, dockerCommand: fakeDocker });
    const resultContent = await fs.readFile(result.resultPath, "utf8");
    const summaryContent = await fs.readFile(result.summaryPath, "utf8");
    const summary = JSON.parse(summaryContent);

    assert.equal(result.status, "completed");
    assert.equal(result.schemaVersion, "sandbox.result.v1");
    assert.ok(result.collectedArtifacts.includes("dist/result.txt"));
    assert.equal(await fs.readFile(path.join(outputDir, "artifacts", "dist", "result.txt"), "utf8"), "built\n");
    assert.ok(result.phases?.every((phase) => (phase.stdoutSnippet?.length ?? 0) < 4100));
    assert.ok(result.phases?.every((phase) => (phase.stderrSnippet?.length ?? 0) < 4100));
    assert.equal(summary.schemaVersion, "sandbox.summary.v1");
    assert.ok(summary.phases.every((phase: { stdoutSnippet?: string; stderrSnippet?: string }) => (phase.stdoutSnippet?.length ?? 0) < 4100));
    assert.ok(summary.phases.every((phase: { stdoutSnippet?: string; stderrSnippet?: string }) => (phase.stderrSnippet?.length ?? 0) < 4100));
    assert.doesNotMatch(resultContent, /RUNNER_STDOUT_TAIL|RUNNER_STDERR_TAIL/);
    assert.doesNotMatch(summaryContent, /RUNNER_STDOUT_TAIL|RUNNER_STDERR_TAIL/);
    assert.ok(resultContent.length < 50000);
    assert.ok(summaryContent.length < 50000);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("Docker readiness classifies a missing CLI", async () => {
  const readiness = await checkDockerReadiness("__agent_harness_missing_docker__");

  assert.equal(readiness.ok, false);
  assert.equal(readiness.status, "missing");
  assert.equal(readiness.command, "__agent_harness_missing_docker__");
});

test("Docker auto-start does not hide a missing CLI", async () => {
  const readiness = await ensureDockerReadiness({
    dockerCommand: "__agent_harness_missing_docker__",
    startIfUnavailable: true,
    timeoutMs: 1000,
    pollIntervalMs: 250
  });

  assert.equal(readiness.ok, false);
  assert.equal(readiness.status, "missing");
  assert.equal(readiness.attemptedStart, undefined);
});

test("docker sandbox runs npm install/build and collects declared artifacts", async (t) => {
  if (!(await dockerImageAvailable(nodeImage))) {
    t.diagnostic(`Skipping Docker sandbox run because ${nodeImage} is not available locally or Docker is unavailable.`);
    return;
  }
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-sandbox-"));
  const sourceDir = path.join(baseDir, "source");
  const outputDir = path.join(baseDir, "sandbox-output");
  await writeNodeFixture(sourceDir);
  await fs.mkdir(path.join(sourceDir, "tmp"), { recursive: true });
  await fs.writeFile(path.join(sourceDir, "tmp", "hidden.txt"), "not collected\n", "utf8");
  const manifest = await buildSourceManifest(sourceDir);
  const plan = planSandboxRun({
    manifest,
    artifactPaths: ["dist"],
    commands: ["npm install --ignore-scripts --no-audit --fund=false", "npm run build"],
    image: nodeImage
  });

  const result = await runSandbox({ sourceDir, outputDir, plan });

  assert.equal(result.status, "completed");
  assert.equal(result.exitCode, 0);
  assert.equal(result.summaryPath, path.join(outputDir, "sandbox-summary.json"));
  assert.equal(result.networkPolicy.requested, "enabled-for-dependency-install");
  assert.equal(result.networkPolicy.effectiveDockerNetwork, "bridge");
  assert.equal(result.networkPolicy.staticInspectionNetworkDisabled, false);
  assert.deepEqual(result.phases?.map((phase) => [phase.id, phase.network, phase.effectiveDockerNetwork, phase.status]), [
    ["dependency-prep", "enabled-for-dependency-install", "bridge", "completed"],
    ["build", "none", "none", "completed"],
    ["artifact-collection", "none", "none", "completed"]
  ]);
  assert.equal(result.resourceLimits.pidsLimit, 256);
  assert.equal(result.resourceLimits.readOnlyRootFilesystem, true);
  assert.equal(result.resourceLimits.sourceMount, "read-only");
  assert.equal(result.resourceLimits.dockerSocketMounted, false);
  assert.equal(result.resourceLimits.secretsInjected, false);
  assert.ok(result.collectedArtifacts.includes("dist/result.txt"));
  assert.ok(!result.collectedArtifacts.includes("tmp/hidden.txt"));
  assert.equal(await fs.readFile(path.join(outputDir, "artifacts", "dist", "result.txt"), "utf8"), "built\n");
  assert.match(await fs.readFile(result.logPath, "utf8"), /npm run build/);
  const summary = JSON.parse(await fs.readFile(result.summaryPath, "utf8"));
  assert.equal(summary.schemaVersion, "sandbox.summary.v1");
  assert.equal(summary.status, "completed");
  assert.deepEqual(summary.artifactAllowlist, ["dist"]);
  assert.equal(summary.networkPolicy.requested, "enabled-for-dependency-install");
  assert.equal(summary.networkPolicy.effectiveDockerNetwork, "bridge");
  assert.equal(summary.resourceLimits.outputMount, "declared-artifacts-only");
  assert.deepEqual(summary.resourceLimits.ephemeralWritableMounts, ["/tmp", "/work/source"]);
  assert.deepEqual(summary.phases.map((phase: { id: string; network: string; effectiveDockerNetwork: string; status: string }) => [phase.id, phase.network, phase.effectiveDockerNetwork, phase.status]), [
    ["dependency-prep", "enabled-for-dependency-install", "bridge", "completed"],
    ["build", "none", "none", "completed"],
    ["artifact-collection", "none", "none", "completed"]
  ]);
  assert.equal(summary.lifecycle.containerRemoved, true);
  assert.equal(summary.lifecycle.writableVolumesDestroyed, true);
});

test("docker sandbox returns structured failure logs", async (t) => {
  if (!(await dockerImageAvailable(nodeImage))) {
    t.diagnostic(`Skipping Docker sandbox failure check because ${nodeImage} is not available locally or Docker is unavailable.`);
    return;
  }
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-sandbox-"));
  const sourceDir = path.join(baseDir, "source");
  const outputDir = path.join(baseDir, "sandbox-output");
  await writeNodeFixture(sourceDir);
  const manifest = await buildSourceManifest(sourceDir);
  const plan = planSandboxRun({
    manifest,
    artifactPaths: ["dist"],
    commands: ["node -e \"console.error('build failed'); process.exit(7)\""],
    image: nodeImage
  });

  const result = await runSandbox({ sourceDir, outputDir, plan });

  assert.equal(result.status, "failed");
  assert.equal(result.exitCode, 7);
  assert.deepEqual(result.phases?.map((phase) => [phase.id, phase.status]), [["build", "failed"]]);
  assert.match(await fs.readFile(result.logPath, "utf8"), /build failed/);
  assert.equal(JSON.parse(await fs.readFile(result.resultPath, "utf8")).status, "failed");
  const summary = JSON.parse(await fs.readFile(result.summaryPath, "utf8"));
  assert.equal(summary.status, "failed");
  assert.equal(summary.exitCode, 7);
});

async function writeNodeFixture(sourceDir: string): Promise<void> {
  await fs.mkdir(path.join(sourceDir, "scripts"), { recursive: true });
  await fs.writeFile(
    path.join(sourceDir, "package.json"),
    JSON.stringify({
      scripts: {
        build: "node scripts/build.js",
        test: "node --test"
      }
    }),
    "utf8"
  );
  await fs.writeFile(
    path.join(sourceDir, "scripts", "build.js"),
    "const fs = require('fs'); fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/result.txt', 'built\\n');\n",
    "utf8"
  );
}

async function dockerImageAvailable(image: string): Promise<boolean> {
  const readiness = await checkDockerReadiness();
  if (!readiness.ok) {
    return false;
  }
  try {
    await execFileAsync(readiness.command, ["image", "inspect", image], { timeout: 10000, maxBuffer: 128 * 1024 });
    return true;
  } catch {
    // A ready Docker daemon can fetch the pinned runtime image on demand.
  }
  try {
    await execFileAsync(readiness.command, ["pull", image], { timeout: 120000, maxBuffer: 1024 * 1024 });
    await execFileAsync(readiness.command, ["image", "inspect", image], { timeout: 10000, maxBuffer: 128 * 1024 });
    return true;
  } catch {
    return false;
  }
}

async function writeFakeDockerBinary(baseDir: string, options: {
  stdoutText: string;
  stderrText: string;
  writeArtifact?: boolean;
}): Promise<string> {
  const fakeDocker = path.join(baseDir, "fake-docker.js");
  await fs.writeFile(
    fakeDocker,
    `#!/usr/bin/env node
const fs = require("fs");
const path = require("path");
const args = process.argv.slice(2);

if (args[0] === "info") {
  process.stdout.write(JSON.stringify("fake-docker-26"));
  process.exit(0);
}

if (args[0] === "run") {
  runFakeContainer().then(() => process.exit(0), (error) => {
    process.stderr.write(String(error && error.stack ? error.stack : error));
    process.exit(1);
  });
} else {
  process.stderr.write("unexpected fake docker args: " + args.join(" "));
  process.exit(64);
}

async function runFakeContainer() {
  if (${options.writeArtifact ? "true" : "false"}) {
    const outputVolume = args.find((arg) => arg.endsWith(":/output:rw"));
    if (outputVolume) {
      const outputDir = outputVolume.slice(0, -":/output:rw".length);
      fs.mkdirSync(path.join(outputDir, "artifacts", "dist"), { recursive: true });
      fs.writeFileSync(path.join(outputDir, "artifacts", "dist", "result.txt"), "built\\n");
    }
  }
  await writeAll(process.stdout, ${options.stdoutText});
  await writeAll(process.stderr, ${options.stderrText});
}

function writeAll(stream, text) {
  return new Promise((resolve, reject) => {
    stream.write(text, (error) => error ? reject(error) : resolve());
  });
}
`,
    { encoding: "utf8", mode: 0o755 }
  );
  return fakeDocker;
}
