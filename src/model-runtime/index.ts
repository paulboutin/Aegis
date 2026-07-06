import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  DEFAULT_SUBPROCESS_ENV_ALLOWLIST,
  createBoundedSubprocessEnvironment
} from "../shared/subprocess-env";
import { ModelTokenUsage, TaskContract, RunRecord, TaskModelCallRecord, WorkerProvider } from "../shared/types";
import { PromptProfile } from "../task-runtime/prompting";
import {
  createCodexLogicalCompletionLineBuffer,
  extractCodexSessionEvidence,
  ModelGatewaySessionEvidence
} from "./session-evidence";

export interface ModelCallRecord extends TaskModelCallRecord {
  promptProfile: PromptProfile;
}

export interface ModelGatewayRequest {
  run: RunRecord;
  task: TaskContract;
  promptKind: string;
  systemPrompt: string;
  userPrompt: string;
  format?: "json";
  sandbox?: "read-only" | "workspace-write" | "danger-full-access";
  fullAuto?: boolean;
  temperature?: number;
  onOutput?: (event: { stream: "stdout" | "stderr"; text: string; metadataOnly?: boolean }) => void;
  signal?: AbortSignal;
}

export interface ModelGatewayResponse {
  provider: WorkerProvider;
  model: string;
  text: string;
  sessionEvidence?: ModelGatewaySessionEvidence;
  cleanupWarning?: string;
}

export interface ModelGateway {
  generate(request: ModelGatewayRequest): Promise<ModelGatewayResponse>;
}

export interface ProviderCredentials {
  env: Record<string, string>;
}

export type ProviderCredentialResolver = (provider: WorkerProvider) => Promise<ProviderCredentials>;

interface CliGatewayOptions {
  binaryPath?: string;
  timeoutMs?: number;
  completionGraceMs?: number;
  exitDrainMs?: number;
  credentialResolver?: ProviderCredentialResolver;
}

interface CliResult {
  stdout: string;
  stderr: string;
  cleanupWarning?: string;
}

export const MODEL_PROVIDER_CLI_ENV_ALLOWLIST = [
  ...DEFAULT_SUBPROCESS_ENV_ALLOWLIST,
  "CODEX_HOME",
  "OPENCODE_HOME",
  "XDG_CONFIG_HOME",
  "XDG_CACHE_HOME",
  "XDG_DATA_HOME",
  "XDG_STATE_HOME"
] as const;

export class CodexModelGateway implements ModelGateway {
  public constructor(private readonly options: CliGatewayOptions = {}) {}

  public async generate(request: ModelGatewayRequest): Promise<ModelGatewayResponse> {
    const model = request.run.workerModel ?? "gpt-5.4-mini";
    const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-codex-"));
    const outputPath = path.join(outputDir, "last-message.txt");
    const prompt = buildCliPrompt(request);
    const sandboxMode = request.sandbox ?? (request.fullAuto ? "workspace-write" : "read-only");
    const hasLogicalCompletionLine = createCodexLogicalCompletionLineBuffer();

    try {
      const result = await runCli(resolveCodexBin(this.options.binaryPath), [
        "exec",
        "--model",
        model,
        "--cd",
        request.run.repoPath,
        "--sandbox",
        sandboxMode,
        "--color",
        "never",
        "--ephemeral",
        "--skip-git-repo-check",
        "--json",
        "--output-last-message",
        outputPath,
        "-"
      ], {
        cwd: request.run.repoPath,
        input: prompt,
        env: (await this.options.credentialResolver?.("codex"))?.env,
        timeoutMs: this.options.timeoutMs,
        completionGraceMs: this.options.completionGraceMs,
        exitDrainMs: this.options.exitDrainMs,
        isLogicalCompletionOutput: (event) => event.stream === "stdout" && hasLogicalCompletionLine(event.text),
        onOutput: (event) => request.onOutput?.({
          ...event,
          metadataOnly: event.stream === "stdout"
        }),
        signal: request.signal
      });
      const finalMessage = await fs.readFile(outputPath, "utf8");

      return {
        provider: "codex",
        model,
        text: request.format === "json" ? extractJsonTextOrRaw(finalMessage, "Codex") : finalMessage.trim(),
        sessionEvidence: extractCodexSessionEvidence([result.stdout, result.stderr].join("\n")),
        cleanupWarning: result.cleanupWarning
      };
    } finally {
      await fs.rm(outputDir, { recursive: true, force: true });
    }
  }
}

export class OpenCodeZenModelGateway implements ModelGateway {
  public constructor(private readonly options: CliGatewayOptions = {}) {}

  public async generate(request: ModelGatewayRequest): Promise<ModelGatewayResponse> {
    return runOpenCode(request, "opencode-zen", "opencode", this.options);
  }
}

export class OpenCodeGoModelGateway implements ModelGateway {
  public constructor(private readonly options: CliGatewayOptions = {}) {}

  public async generate(request: ModelGatewayRequest): Promise<ModelGatewayResponse> {
    return runOpenCode(request, "opencode-go", "alibaba-coding-plan", this.options);
  }
}

export class OllamaModelGateway implements ModelGateway {
  public constructor(
    private readonly defaultBaseUrl = "http://127.0.0.1:11434",
    private readonly credentialResolver?: ProviderCredentialResolver
  ) {}

  public async generate(request: ModelGatewayRequest): Promise<ModelGatewayResponse> {
    const model = request.run.workerModel ?? "qwen3-coder:480b-cloud";
    const credentials = await this.credentialResolver?.("ollama");
    const headers: Record<string, string> = {
      "content-type": "application/json"
    };
    if (credentials?.env.OLLAMA_API_KEY) {
      headers.authorization = `Bearer ${credentials.env.OLLAMA_API_KEY}`;
    }
    const response = await fetch(`${this.defaultBaseUrl}/api/generate`, {
      method: "POST",
      headers,
      signal: request.signal,
      body: JSON.stringify({
        model,
        system: request.systemPrompt,
        prompt: request.userPrompt,
        stream: false,
        format: request.format === "json" ? "json" : undefined,
        options: request.temperature === undefined ? undefined : { temperature: request.temperature }
      })
    });

    if (!response.ok) {
      throw new Error(`Ollama request failed with ${response.status}: ${await response.text()}`);
    }

    const payload = (await response.json()) as {
      response?: string;
      error?: string;
      model?: string;
      prompt_eval_count?: number;
      eval_count?: number;
    };

    if (payload.error) {
      throw new Error(payload.error);
    }

    if (!payload.response) {
      throw new Error("Ollama returned no response content.");
    }

    return {
      provider: "ollama",
      model: payload.model ?? model,
      text: payload.response.trim(),
      sessionEvidence: ollamaSessionEvidence(payload)
    };
  }
}

function ollamaSessionEvidence(payload: { prompt_eval_count?: number; eval_count?: number }): ModelGatewaySessionEvidence | undefined {
  const inputTokens = normalizeGatewayTokenCount(payload.prompt_eval_count);
  const outputTokens = normalizeGatewayTokenCount(payload.eval_count);
  const usage: ModelTokenUsage = {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens !== undefined && outputTokens !== undefined ? inputTokens + outputTokens : undefined
  };

  return Object.values(usage).some((value) => typeof value === "number") ? { usage } : undefined;
}

function normalizeGatewayTokenCount(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.trunc(value) : undefined;
}

export class RoutingModelGateway implements ModelGateway {
  private readonly gateways: Partial<Record<WorkerProvider, ModelGateway>>;

  public constructor(
    gateways?: Partial<Record<WorkerProvider, ModelGateway>>,
    credentialResolver?: ProviderCredentialResolver
  ) {
    this.gateways =
      gateways ?? {
        codex: new CodexModelGateway({ credentialResolver }),
        ollama: new OllamaModelGateway("http://127.0.0.1:11434", credentialResolver),
        "opencode-zen": new OpenCodeZenModelGateway({ credentialResolver }),
        "opencode-go": new OpenCodeGoModelGateway({ credentialResolver })
      };
  }

  public async generate(request: ModelGatewayRequest): Promise<ModelGatewayResponse> {
    const gateway = this.gateways[request.run.workerProvider];
    if (!gateway) {
      throw new Error(`No model gateway configured for provider ${request.run.workerProvider}.`);
    }

    return gateway.generate(request);
  }
}

async function runOpenCode(
  request: ModelGatewayRequest,
  provider: Extract<WorkerProvider, "opencode-zen" | "opencode-go">,
  opencodeProvider: string,
  options: CliGatewayOptions
): Promise<ModelGatewayResponse> {
  const model = normalizeOpenCodeModel(request.run.workerModel, opencodeProvider);
  const prompt = buildCliPrompt(request);
  const result = await runCli(resolveOpenCodeBin(options.binaryPath), [
    "run",
    "--model",
    model,
    "--dir",
    request.run.repoPath,
    prompt
  ], {
    cwd: request.run.repoPath,
    env: (await options.credentialResolver?.(provider))?.env,
    timeoutMs: options.timeoutMs,
    exitDrainMs: options.exitDrainMs,
    onOutput: request.onOutput,
    signal: request.signal
  });
  const output = result.stdout.trim().length > 0 ? result.stdout : result.stderr;

  return {
    provider,
    model,
    text: request.format === "json" ? extractJsonTextOrRaw(output, provider) : output.trim()
  };
}

function buildCliPrompt(request: ModelGatewayRequest): string {
  const responseFormat = request.format === "json" ? "\n\nReturn only valid JSON. Do not wrap it in markdown." : "";
  return [
    "System instructions:",
    request.systemPrompt,
    "",
    "User request:",
    request.userPrompt,
    responseFormat
  ].join("\n");
}

function normalizeOpenCodeModel(model: string | undefined, provider: string): string {
  if (model && model.includes("/")) {
    return model;
  }

  if (model && model !== "default") {
    return `${provider}/${model}`;
  }

  return provider === "alibaba-coding-plan" ? "alibaba-coding-plan/qwen3-coder-plus" : "opencode/gpt-5-nano";
}

function resolveCodexBin(configured?: string): string {
  return configured ?? process.env.AGENT_HARNESS_CODEX_BIN ?? "/Applications/Codex.app/Contents/Resources/codex";
}

function resolveOpenCodeBin(configured?: string): string {
  return configured ?? process.env.AGENT_HARNESS_OPENCODE_BIN ?? `${process.env.HOME ?? ""}/.opencode/bin/opencode`;
}

async function runCli(
  command: string,
  args: string[],
  options: {
    cwd: string;
    input?: string;
    env?: Record<string, string>;
    timeoutMs?: number;
    completionGraceMs?: number;
    exitDrainMs?: number;
    isLogicalCompletionOutput?: (event: { stream: "stdout" | "stderr"; text: string }) => boolean;
    onOutput?: (event: { stream: "stdout" | "stderr"; text: string; metadataOnly?: boolean }) => void;
    signal?: AbortSignal;
  }
): Promise<CliResult> {
  const timeoutMs = options.timeoutMs ?? Number(process.env.AGENT_HARNESS_MODEL_TIMEOUT_MS ?? 300000);
  const completionGraceMs = options.completionGraceMs ?? configuredCompletionGraceMs();
  const exitDrainMs = options.exitDrainMs ?? configuredExitDrainMs();

  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: createModelProviderCliEnvironment(options.env),
      stdio: ["pipe", "pipe", "pipe"]
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    const startedAt = Date.now();
    let lastOutputAt = startedAt;
    let lastCheckAt = startedAt;
    let settled = false;
    let timer: NodeJS.Timeout | undefined;
    let completionGraceTimer: NodeJS.Timeout | undefined;
    let exitDrainTimer: NodeJS.Timeout | undefined;
    let forceKillTimer: NodeJS.Timeout | undefined;
    const currentResult = (cleanupWarning?: string): CliResult => ({
      stdout: Buffer.concat(stdout).toString("utf8"),
      stderr: Buffer.concat(stderr).toString("utf8"),
      cleanupWarning
    });
    const clearTimers = () => {
      if (timer) {
        clearTimeout(timer);
      }
      if (completionGraceTimer) {
        clearTimeout(completionGraceTimer);
      }
      if (forceKillTimer) {
        clearTimeout(forceKillTimer);
      }
      if (exitDrainTimer) {
        clearTimeout(exitDrainTimer);
      }
    };
    const fail = (error: Error) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimers();
      options.signal?.removeEventListener("abort", abort);
      child.kill("SIGTERM");
      reject(error);
    };
    const resolveAfterCompletionGrace = () => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimers();
      options.signal?.removeEventListener("abort", abort);
      const warning = `${path.basename(command)} emitted a logical completion event but did not close within ${completionGraceMs}ms; continuing with captured output.`;
      child.kill("SIGTERM");
      forceKillTimer = setTimeout(() => {
        child.kill("SIGKILL");
      }, 1000);
      resolve(currentResult(warning));
    };
    const markLogicalCompletion = () => {
      if (completionGraceTimer || settled) {
        return;
      }
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
      }
      completionGraceTimer = setTimeout(resolveAfterCompletionGrace, completionGraceMs);
    };
    const observeLogicalCompletion = (stream: "stdout" | "stderr", text: string) => {
      if (!options.isLogicalCompletionOutput) {
        return;
      }
      if (options.isLogicalCompletionOutput({ stream, text })) {
        markLogicalCompletion();
      }
    };
    const checkIdle = () => {
      if (settled) {
        return;
      }
      if (lastOutputAt <= lastCheckAt) {
        fail(new Error(`${path.basename(command)} timed out after ${timeoutMs}ms without observable output.`));
        return;
      }
      lastCheckAt = Date.now();
      timer = setTimeout(checkIdle, timeoutMs);
    };
    timer = setTimeout(checkIdle, timeoutMs);
    const abort = () => {
      child.kill("SIGTERM");
      forceKillTimer = setTimeout(() => {
        child.kill("SIGKILL");
      }, 1000);
    };
    const finishFromExit = (code: number | null, cleanupWarning?: string) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimers();
      options.signal?.removeEventListener("abort", abort);
      const result = currentResult(cleanupWarning);

      if (options.signal?.aborted) {
        reject(new Error(`${path.basename(command)} was stopped.`));
        return;
      }

      if (code === 0) {
        resolve(result);
        return;
      }

      reject(new Error(formatCliFailure(command, code, result)));
    };
    if (options.signal?.aborted) {
      abort();
    }
    options.signal?.addEventListener("abort", abort, { once: true });

    child.stdout.on("data", (chunk: Buffer) => {
      stdout.push(chunk);
      lastOutputAt = Date.now();
      const text = chunk.toString("utf8");
      observeLogicalCompletion("stdout", text);
      options.onOutput?.({ stream: "stdout", text });
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr.push(chunk);
      lastOutputAt = Date.now();
      const text = chunk.toString("utf8");
      observeLogicalCompletion("stderr", text);
      options.onOutput?.({ stream: "stderr", text });
    });
    child.on("error", (error) => {
      fail(error);
    });
    child.on("close", (code) => {
      finishFromExit(code);
    });
    child.on("exit", (code) => {
      if (settled || exitDrainTimer) {
        return;
      }
      exitDrainTimer = setTimeout(() => {
        const warning = `${path.basename(command)} exited but stdio did not close within ${exitDrainMs}ms; continuing with captured output.`;
        finishFromExit(code, warning);
      }, exitDrainMs);
    });

    if (options.input) {
      child.stdin.end(options.input);
    } else {
      child.stdin.end();
    }
  });
}

function configuredCompletionGraceMs(): number {
  const raw = Number(process.env.AGENT_HARNESS_MODEL_COMPLETION_GRACE_MS ?? 3000);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 3000;
}

function configuredExitDrainMs(): number {
  const raw = Number(process.env.AGENT_HARNESS_MODEL_EXIT_DRAIN_MS ?? 1000);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 1000;
}

export function createModelProviderCliEnvironment(extraEnv: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  return createBoundedSubprocessEnvironment({
    allowedKeys: MODEL_PROVIDER_CLI_ENV_ALLOWLIST,
    extraEnv
  });
}

function formatCliFailure(command: string, code: number | null, result: CliResult): string {
  const output = [result.stderr, result.stdout]
    .map((value) => value.trim())
    .filter(Boolean)
    .join("\n")
    .slice(-4000);
  return `${path.basename(command)} exited with code ${code ?? "unknown"}${output ? `: ${output}` : "."}`;
}

export function extractJsonText(raw: string, source = "Model response"): string {
  const trimmed = stripAnsiSequences(raw).trim();
  if (trimmed.length === 0) {
    throw new Error(`${source} returned no response content.`);
  }

  if (isJson(trimmed)) {
    return trimmed;
  }

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && isJson(fenced[1].trim())) {
    return fenced[1].trim();
  }

  const objectText = extractBalancedJson(trimmed, "{", "}");
  if (objectText) {
    return objectText;
  }

  const arrayText = extractBalancedJson(trimmed, "[", "]");
  if (arrayText) {
    return arrayText;
  }

  throw new Error(`${source} did not contain valid JSON. Output excerpt: ${trimmed.slice(0, 1000)}`);
}

function stripAnsiSequences(raw: string): string {
  return raw.replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, "");
}

function extractJsonTextOrRaw(raw: string, source: string): string {
  try {
    return extractJsonText(raw, source);
  } catch {
    return raw.trim();
  }
}

function extractBalancedJson(raw: string, open: "{" | "[", close: "}" | "]"): string | undefined {
  for (let start = raw.indexOf(open); start >= 0; start = raw.indexOf(open, start + 1)) {
    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let index = start; index < raw.length; index += 1) {
      const char = raw[index];

      if (escaped) {
        escaped = false;
        continue;
      }

      if (char === "\\") {
        escaped = true;
        continue;
      }

      if (char === "\"") {
        inString = !inString;
        continue;
      }

      if (inString) {
        continue;
      }

      if (char === open) {
        depth += 1;
      } else if (char === close) {
        depth -= 1;
      }

      if (depth === 0) {
        const candidate = raw.slice(start, index + 1).trim();
        if (isJson(candidate)) {
          return candidate;
        }
      }
    }
  }

  return undefined;
}

function isJson(value: string): boolean {
  try {
    JSON.parse(value);
    return true;
  } catch {
    return false;
  }
}
