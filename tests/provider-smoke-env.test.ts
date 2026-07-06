import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import test from "node:test";

const execFileAsync = promisify(execFile);

test("provider smoke passes documented Codex env credentials without full env inheritance", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-provider-smoke-"));

  try {
    const binaryPath = await writeFakeSmokeCli(baseDir, "codex", "OPENAI_API_KEY");
    const { stdout } = await execFileAsync(
      process.execPath,
      ["--import", "tsx", "src/dev/provider-smoke.ts", "--provider", "codex", "--timeout-ms", "5000"],
      {
        cwd: path.resolve(__dirname, ".."),
        env: {
          ...process.env,
          AGENT_HARNESS_ALLOW_LIVE_MODEL_SMOKE: "1",
          AGENT_HARNESS_CODEX_BIN: binaryPath,
          AGENT_HARNESS_DATA_DIR: path.join(baseDir, "operator-data"),
          OPENAI_API_KEY: "sk-smoke-test"
        },
        timeout: 10_000,
        maxBuffer: 256 * 1024
      }
    );

    assert.match(stdout, /PASS codex/);
    assert.match(stdout, /connected/);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("provider smoke passes documented OpenCode env credentials without full env inheritance", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-provider-smoke-"));

  try {
    const binaryPath = await writeFakeSmokeCli(baseDir, "opencode", "OPENCODE_API_KEY");
    const { stdout } = await execFileAsync(
      process.execPath,
      ["--import", "tsx", "src/dev/provider-smoke.ts", "--provider", "opencode-zen", "--timeout-ms", "5000"],
      {
        cwd: path.resolve(__dirname, ".."),
        env: {
          ...process.env,
          AGENT_HARNESS_ALLOW_LIVE_MODEL_SMOKE: "1",
          AGENT_HARNESS_OPENCODE_BIN: binaryPath,
          AGENT_HARNESS_DATA_DIR: path.join(baseDir, "operator-data"),
          OPENCODE_API_KEY: "opencode-smoke-test"
        },
        timeout: 10_000,
        maxBuffer: 256 * 1024
      }
    );

    assert.match(stdout, /PASS opencode-zen/);
    assert.match(stdout, /connected/);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

async function writeFakeSmokeCli(baseDir: string, mode: "codex" | "opencode", credentialEnvName: string): Promise<string> {
  const scriptPath = path.join(baseDir, `${mode}-smoke-cli.js`);
  const captureSource = [
    "const fs = require('node:fs');",
    `const credentialEnvName = ${JSON.stringify(credentialEnvName)};`,
    "const payload = {",
    "  ok: Boolean(process.env[credentialEnvName]) && !process.env.AGENT_HARNESS_DATA_DIR,",
    "  provider: 'provider-smoke',",
    "  message: process.env.AGENT_HARNESS_DATA_DIR ? 'leaked ambient env' : (process.env[credentialEnvName] ? 'connected' : 'missing credential')",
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
