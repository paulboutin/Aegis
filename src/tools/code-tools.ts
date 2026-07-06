import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { createCommandEnvironment, DEFAULT_VERIFIER_MAX_OUTPUT_BYTES, DEFAULT_VERIFIER_TIMEOUT_MS } from "../verifiers";
import type { ToolHandlerContext, ToolManifest } from "./index";

const execFileAsync = promisify(execFile);

interface ToolRegistryLike {
  register<Input, Output>(tool: ToolManifest<Input, Output>): void;
}

export interface CodeRunInput {
  source: string;
  input?: unknown;
  timeoutMs?: number;
}

export interface CodeRunOutput {
  code: number | null;
  output: string;
  status: "passed" | "failed";
}

export interface CodeCommandInput {
  command: string[];
  paths?: string[];
  timeoutMs?: number;
  maxOutputBytes?: number;
}

export interface CodeCommandOutput {
  code: number | null;
  output: string;
  status: "passed" | "failed";
}

export interface CodeGeneratePatchInput {
  outputPath?: string;
}

export interface CodeGeneratePatchOutput {
  artifactPath: string;
  bytes: number;
}

export function registerCodeTools(registry: ToolRegistryLike): void {
  registry.register<CodeRunInput, CodeRunOutput>({
    id: "code.run-js",
    actionType: "verifier-command",
    requiredAllowlist: ["code:run-js", "verifier:command"],
    description: "Run bounded JavaScript with JSON input available as input.",
    target: () => "node",
    describeResult: (result) => result.status,
    handler: async (input, context) => runJavaScriptPrimitive(input, context)
  });

  registry.register<CodeRunInput, CodeRunOutput>({
    id: "code.run-python",
    actionType: "verifier-command",
    requiredAllowlist: ["code:run-python", "verifier:command"],
    description: "Run bounded Python with JSON input available on stdin.",
    target: () => "python",
    describeResult: (result) => result.status,
    handler: async (input, context) => runPythonPrimitive(input, context)
  });

  registry.register<CodeCommandInput, CodeCommandOutput>({
    id: "code.format",
    actionType: "verifier-command",
    requiredAllowlist: ["code:format", "verifier:command"],
    description: "Run a configured project formatter command.",
    target: (input) => input.command.join(" "),
    describeResult: (result) => result.status,
    handler: async (input, context) => runCodeCommand(input, context)
  });

  registry.register<CodeCommandInput, CodeCommandOutput>({
    id: "code.lint",
    actionType: "verifier-command",
    requiredAllowlist: ["code:lint", "verifier:command"],
    description: "Run a configured project lint command.",
    target: (input) => input.command.join(" "),
    describeResult: (result) => result.status,
    handler: async (input, context) => runCodeCommand(input, context)
  });

  registry.register<CodeCommandInput, CodeCommandOutput>({
    id: "code.security-scan",
    actionType: "verifier-command",
    requiredAllowlist: ["code:security-scan", "verifier:command"],
    description: "Run a configured project security scan command.",
    target: (input) => input.command.join(" "),
    describeResult: (result) => result.status,
    handler: async (input, context) => runCodeCommand(input, context)
  });

  registry.register<CodeGeneratePatchInput, CodeGeneratePatchOutput>({
    id: "code.generate-patch",
    actionType: "workspace-write",
    requiredAllowlist: ["code:generate-patch", "repo:read", "filesystem:workspace-write"],
    description: "Capture the current repository diff into a patch artifact.",
    target: (input) => input.outputPath ?? "work/generated.patch",
    describeResult: (result) => result.artifactPath,
    handler: async (input, context) => generatePatchArtifact(input, context)
  });
}

async function runJavaScriptPrimitive(input: CodeRunInput, context: ToolHandlerContext): Promise<CodeRunOutput> {
  const wrapped = [
    "const input = JSON.parse(process.env.AGENT_HARNESS_INPUT_JSON || 'null');",
    "Promise.resolve((async () => {",
    input.source,
    "})()).then((result) => { if (result !== undefined) console.log(JSON.stringify(result)); }).catch((error) => { console.error(error && error.stack || String(error)); process.exit(1); });"
  ].join("\n");
  return runExecFilePrimitive(process.execPath, ["-e", wrapped], input, context);
}

async function runPythonPrimitive(input: CodeRunInput, context: ToolHandlerContext): Promise<CodeRunOutput> {
  const wrapped = [
    "import json, os",
    "input = json.loads(os.environ.get('AGENT_HARNESS_INPUT_JSON', 'null'))",
    input.source
  ].join("\n");
  return runExecFilePrimitive(process.env.AGENT_HARNESS_PYTHON_BIN || "python3", ["-c", wrapped], input, context);
}

async function runExecFilePrimitive(
  command: string,
  args: string[],
  input: CodeRunInput,
  context: ToolHandlerContext
): Promise<CodeRunOutput> {
  try {
    const { stdout, stderr } = await execFileAsync(command, args, {
      cwd: context.run.repoPath,
      timeout: Math.max(1, Math.min(input.timeoutMs ?? 5_000, 30_000)),
      maxBuffer: 1024 * 1024,
      env: createCommandEnvironment({
        AGENT_HARNESS_INPUT_JSON: JSON.stringify(input.input ?? null)
      })
    });
    return {
      code: 0,
      output: `${stdout}${stderr}`,
      status: "passed"
    };
  } catch (error) {
    const failure = error as Error & { code?: number | null; stdout?: string; stderr?: string };
    return {
      code: failure.code ?? 1,
      output: `${failure.stdout ?? ""}${failure.stderr ?? failure.message}`,
      status: "failed"
    };
  }
}

async function runCodeCommand(input: CodeCommandInput, context: ToolHandlerContext): Promise<CodeCommandOutput> {
  const command = input.paths?.length ? input.command.concat(input.paths) : input.command;
  return context.verifier.run(command, context.run.repoPath, {
    timeoutMs: input.timeoutMs ?? DEFAULT_VERIFIER_TIMEOUT_MS,
    maxOutputBytes: input.maxOutputBytes ?? DEFAULT_VERIFIER_MAX_OUTPUT_BYTES,
    signal: context.signal
  });
}

async function generatePatchArtifact(
  input: CodeGeneratePatchInput,
  context: ToolHandlerContext
): Promise<CodeGeneratePatchOutput> {
  const { stdout } = await execFileAsync("git", ["diff", "--binary"], {
    cwd: context.run.repoPath,
    timeout: 10_000,
    maxBuffer: 1024 * 1024 * 8
  });
  const artifactPath = input.outputPath ?? "work/generated.patch";
  await context.workspace.writeArtifact(context.run, artifactPath, stdout || "");
  return {
    artifactPath,
    bytes: Buffer.byteLength(stdout || "", "utf8")
  };
}
