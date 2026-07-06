import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { CodexModelGateway, OpenCodeZenModelGateway } from "../src/model-runtime";
import { RunRecord, TaskContract } from "../src/shared/types";

test("Codex provider CLI receives allowlisted runtime env and explicit credentials only", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-provider-env-"));
  const secretKey = `AGENT_HARNESS_TEST_PROVIDER_SECRET_${Date.now()}`;
  const previousSecret = process.env[secretKey];
  const previousDataDir = process.env.AGENT_HARNESS_DATA_DIR;
  const previousCodexHome = process.env.CODEX_HOME;

  process.env[secretKey] = "should-not-leak";
  process.env.AGENT_HARNESS_DATA_DIR = path.join(baseDir, "operator-data");
  process.env.CODEX_HOME = path.join(baseDir, "codex-home");

  try {
    const repoPath = path.join(baseDir, "repo");
    await fs.mkdir(repoPath, { recursive: true });
    const binaryPath = await writeFakeProviderCli(baseDir, "codex", secretKey);
    const gateway = new CodexModelGateway({
      binaryPath,
      timeoutMs: 5000,
      credentialResolver: async () => ({
        env: {
          AEGIS_EXPLICIT_PROVIDER_ENV: "present"
        }
      })
    });

    const response = await gateway.generate({
      ...createGatewayRequest(baseDir, repoPath, "codex"),
      format: "json"
    });
    const payload = JSON.parse(response.text) as ProviderEnvCapture;

    assert.equal(payload.ambientSecret, "absent");
    assert.equal(payload.ambientAegisDataDir, "absent");
    assert.equal(payload.explicitProviderEnv, "present");
    assert.equal(payload.codexHome, process.env.CODEX_HOME);
    assert.equal(payload.hasPath, true);
  } finally {
    restoreEnv(secretKey, previousSecret);
    restoreEnv("AGENT_HARNESS_DATA_DIR", previousDataDir);
    restoreEnv("CODEX_HOME", previousCodexHome);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("OpenCode provider CLI does not inherit unrelated ambient secrets", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-provider-env-"));
  const secretKey = `AGENT_HARNESS_TEST_OPENCODE_SECRET_${Date.now()}`;
  const previousSecret = process.env[secretKey];
  const previousOpenCodeHome = process.env.OPENCODE_HOME;

  process.env[secretKey] = "should-not-leak";
  process.env.OPENCODE_HOME = path.join(baseDir, "opencode-home");

  try {
    const repoPath = path.join(baseDir, "repo");
    await fs.mkdir(repoPath, { recursive: true });
    const binaryPath = await writeFakeProviderCli(baseDir, "opencode", secretKey);
    const gateway = new OpenCodeZenModelGateway({
      binaryPath,
      timeoutMs: 5000,
      credentialResolver: async () => ({
        env: {
          OPENCODE_API_KEY: "explicit-key"
        }
      })
    });

    const response = await gateway.generate({
      ...createGatewayRequest(baseDir, repoPath, "opencode-zen"),
      format: "json"
    });
    const payload = JSON.parse(response.text) as ProviderEnvCapture;

    assert.equal(payload.ambientSecret, "absent");
    assert.equal(payload.openCodeApiKey, "explicit-key");
    assert.equal(payload.openCodeHome, process.env.OPENCODE_HOME);
    assert.equal(payload.hasPath, true);
  } finally {
    restoreEnv(secretKey, previousSecret);
    restoreEnv("OPENCODE_HOME", previousOpenCodeHome);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

interface ProviderEnvCapture {
  ambientSecret: string;
  ambientAegisDataDir?: string;
  codexHome?: string;
  explicitProviderEnv?: string;
  hasPath: boolean;
  openCodeApiKey?: string;
  openCodeHome?: string;
}

function createGatewayRequest(
  baseDir: string,
  repoPath: string,
  provider: RunRecord["workerProvider"]
) {
  const timestamp = new Date().toISOString();
  const run: RunRecord = {
    id: `run_${provider}`,
    workflowTemplateId: "provider-smoke",
    workerProvider: provider,
    workerModel: "test-model",
    status: "running",
    currentStage: "execute",
    goal: "Capture provider CLI environment.",
    workspacePath: path.join(baseDir, ".agent-harness", "runs", `run_${provider}`),
    repoPath,
    verifierCommand: [process.execPath, "-e", "process.exit(0)"],
    requestExternalWrite: false,
    repairCount: 0,
    displayName: "provider env",
    createdAt: timestamp,
    updatedAt: timestamp
  };
  const task: TaskContract = {
    id: `task_${provider}`,
    runId: run.id,
    role: "provider-smoke",
    objective: "Capture provider CLI environment.",
    inputs: {},
    expectedOutputs: [],
    toolAllowlist: ["model:generate"],
    budget: {},
    verifier: {},
    stopConditions: [],
    escalationRules: [],
    status: "running",
    createdAt: timestamp,
    updatedAt: timestamp
  };

  return {
    run,
    task,
    promptKind: "provider-env",
    systemPrompt: "Return JSON.",
    userPrompt: "{}"
  };
}

async function writeFakeProviderCli(baseDir: string, mode: "codex" | "opencode", secretKey: string): Promise<string> {
  const scriptPath = path.join(baseDir, `${mode}-fake-cli.js`);
  const captureSource = [
    "const fs = require('node:fs');",
    `const secretKey = ${JSON.stringify(secretKey)};`,
    "const payload = {",
    "  ambientSecret: process.env[secretKey] || 'absent',",
    "  ambientAegisDataDir: process.env.AGENT_HARNESS_DATA_DIR || 'absent',",
    "  codexHome: process.env.CODEX_HOME || 'absent',",
    "  explicitProviderEnv: process.env.AEGIS_EXPLICIT_PROVIDER_ENV || 'absent',",
    "  hasPath: Boolean(process.env.PATH),",
    "  openCodeApiKey: process.env.OPENCODE_API_KEY || 'absent',",
    "  openCodeHome: process.env.OPENCODE_HOME || 'absent'",
    "};",
    "const output = JSON.stringify(payload);"
  ].join("\n");
  const codexSource = [
    `#!${process.execPath}`,
    captureSource,
    "let input = '';",
    "process.stdin.setEncoding('utf8');",
    "process.stdin.on('data', (chunk) => { input += chunk; });",
    "process.stdin.on('end', () => {",
    "  const outputIndex = process.argv.indexOf('--output-last-message');",
    "  if (outputIndex < 0 || !process.argv[outputIndex + 1]) {",
    "    console.error('missing --output-last-message');",
    "    process.exit(2);",
    "  }",
    "  fs.writeFileSync(process.argv[outputIndex + 1], output);",
    "});"
  ].join("\n");
  const opencodeSource = [
    `#!${process.execPath}`,
    captureSource,
    "process.stdout.write(output);"
  ].join("\n");

  await fs.writeFile(scriptPath, mode === "codex" ? codexSource : opencodeSource, "utf8");
  await fs.chmod(scriptPath, 0o755);
  return scriptPath;
}

function restoreEnv(key: string, previousValue: string | undefined): void {
  if (previousValue === undefined) {
    delete process.env[key];
  } else {
    process.env[key] = previousValue;
  }
}
