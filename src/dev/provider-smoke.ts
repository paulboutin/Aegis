import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  CodexModelGateway,
  ModelGateway,
  OllamaModelGateway,
  OpenCodeGoModelGateway,
  OpenCodeZenModelGateway,
  ProviderCredentialResolver
} from "../model-runtime";
import { createHarnessService } from "../orchestrator";
import { RunRecord, TaskContract, WorkerProvider } from "../shared/types";

const PROVIDERS: WorkerProvider[] = ["codex", "ollama", "opencode-zen", "opencode-go"];

interface SmokeOptions {
  providers: WorkerProvider[];
  models: Partial<Record<WorkerProvider, string>>;
  mode: "gateway" | "workflow";
  timeoutMs?: number;
}

interface SmokeResult {
  provider: WorkerProvider;
  model: string | undefined;
  status: "passed" | "failed";
  detail: string;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));

  if (process.env.AGENT_HARNESS_ALLOW_LIVE_MODEL_SMOKE !== "1") {
    throw new Error(
      "Live provider smoke tests call configured model providers. Set AGENT_HARNESS_ALLOW_LIVE_MODEL_SMOKE=1 to run them."
    );
  }

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-provider-smoke-"));
  const repoPath = path.join(tempDir, "repo");
  await fs.mkdir(repoPath, { recursive: true });
  await fs.writeFile(
    path.join(repoPath, "README.md"),
    "# Provider smoke fixture\n\nTemporary empty repository for Aegis provider connectivity checks.\n",
    "utf8"
  );

  try {
    const results: SmokeResult[] = [];

    if (options.mode === "workflow") {
      await fs.mkdir(path.join(tempDir, "workflows"), { recursive: true });
      await fs.cp(path.resolve(process.cwd(), "src", "skills", "manifests"), path.join(tempDir, "src", "skills", "manifests"), { recursive: true });
    }

    for (const provider of options.providers) {
      results.push(
        options.mode === "workflow"
          ? await smokeProviderWorkflow(provider, repoPath, tempDir, options)
          : await smokeProviderGateway(provider, repoPath, options)
      );
    }

    for (const result of results) {
      const marker = result.status === "passed" ? "PASS" : "FAIL";
      process.stdout.write(`${marker} ${result.provider}${result.model ? ` (${result.model})` : ""}: ${result.detail}\n`);
    }

    if (results.some((result) => result.status === "failed")) {
      process.exitCode = 1;
    }
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

async function smokeProviderGateway(provider: WorkerProvider, repoPath: string, options: SmokeOptions): Promise<SmokeResult> {
  const model = resolveModel(provider, options.models);
  const gateway = createGateway(provider, options.timeoutMs);
  const { run, task } = createFixture(provider, model, repoPath);

  try {
    const response = await gateway.generate({
      run,
      task,
      promptKind: "provider-smoke",
      systemPrompt:
        "You are performing a provider connectivity smoke test. Do not inspect files, run commands, or change anything. Return only valid JSON.",
      userPrompt:
        'Return exactly this JSON shape with ok set to true: {"ok":true,"provider":"provider-smoke","message":"connected"}',
      format: "json",
      temperature: 0
    });
    const payload = JSON.parse(response.text) as { ok?: unknown; message?: unknown };

    if (payload.ok !== true) {
      return {
        provider,
        model,
        status: "failed",
        detail: `provider returned JSON without ok=true: ${response.text.slice(0, 500)}`
      };
    }

    return {
      provider,
      model: response.model,
      status: "passed",
      detail: typeof payload.message === "string" ? payload.message : "connected"
    };
  } catch (error) {
    return {
      provider,
      model,
      status: "failed",
      detail: error instanceof Error ? error.message : String(error)
    };
  }
}

async function smokeProviderWorkflow(
  provider: WorkerProvider,
  repoPath: string,
  baseDir: string,
  options: SmokeOptions
): Promise<SmokeResult> {
  const model = resolveModel(provider, options.models);
  const service = await createHarnessService(baseDir, {
    liveModels: true
  });

  try {
    const details = await service.createRun({
      workflowTemplateId: "provider-smoke",
      worker: {
        provider,
        model
      },
      goal: "Run provider smoke through the full Aegis workflow.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });
    const failedEvaluation = details.evaluations.find((evaluation) => evaluation.status === "failed");

    if (details.run.status !== "completed" || failedEvaluation) {
      return {
        provider,
        model,
        status: "failed",
        detail: failedEvaluation?.findings.join("; ") || details.summary.lastFailure?.reason || `run ended ${details.run.status}`
      };
    }

    return {
      provider,
      model: details.run.workerModel,
      status: "passed",
      detail: `workflow completed with ${details.evaluations.length} evaluation(s)`
    };
  } catch (error) {
    return {
      provider,
      model,
      status: "failed",
      detail: error instanceof Error ? error.message : String(error)
    };
  } finally {
    service.close();
  }
}

function createGateway(provider: WorkerProvider, timeoutMs: number | undefined): ModelGateway {
  const credentialResolver = createSmokeCredentialResolver();
  const options = timeoutMs === undefined ? { credentialResolver } : { timeoutMs, credentialResolver };

  if (provider === "codex") {
    return new CodexModelGateway(options);
  }
  if (provider === "ollama") {
    return new OllamaModelGateway(undefined, credentialResolver);
  }
  if (provider === "opencode-go") {
    return new OpenCodeGoModelGateway(options);
  }
  return new OpenCodeZenModelGateway(options);
}

function createSmokeCredentialResolver(env: NodeJS.ProcessEnv = process.env): ProviderCredentialResolver {
  return async (provider) => ({
    env: smokeCredentialEnv(provider, env)
  });
}

function smokeCredentialEnv(provider: WorkerProvider, env: NodeJS.ProcessEnv): Record<string, string> {
  const envNames = smokeCredentialEnvNames(provider);
  const credentials: Record<string, string> = {};

  for (const envName of envNames) {
    const value = env[envName];
    if (value) {
      credentials[envName] = value;
    }
  }

  return credentials;
}

function smokeCredentialEnvNames(provider: WorkerProvider): string[] {
  if (provider === "codex") {
    return ["OPENAI_API_KEY"];
  }
  if (provider === "ollama") {
    return ["OLLAMA_API_KEY"];
  }
  if (provider === "opencode-zen" || provider === "opencode-go") {
    return ["OPENCODE_API_KEY"];
  }
  return [];
}

function createFixture(
  workerProvider: WorkerProvider,
  workerModel: string | undefined,
  repoPath: string
): { run: RunRecord; task: TaskContract } {
  const timestamp = new Date().toISOString();
  const run: RunRecord = {
    id: `run_provider_smoke_${workerProvider.replace(/[^a-z0-9]/gi, "_")}`,
    workflowTemplateId: "provider-smoke",
    workerProvider,
    workerModel,
    status: "running",
    currentStage: "plan",
    goal: "Provider smoke test",
    workspacePath: path.join(repoPath, ".agent-harness-smoke"),
    repoPath,
    verifierCommand: ["node", "-e", "process.exit(0)"],
    requestExternalWrite: false,
    repairCount: 0,
    displayName: "Provider smoke test",
    createdAt: timestamp,
    updatedAt: timestamp
  };
  const task: TaskContract = {
    id: `task_provider_smoke_${workerProvider.replace(/[^a-z0-9]/gi, "_")}`,
    runId: run.id,
    role: "provider-smoke",
    objective: "Verify provider connectivity with a minimal JSON response.",
    inputs: {},
    expectedOutputs: ["valid JSON with ok=true"],
    toolAllowlist: ["model:generate"],
    budget: {},
    verifier: {},
    stopConditions: [],
    escalationRules: [],
    status: "running",
    createdAt: timestamp,
    updatedAt: timestamp
  };

  return { run, task };
}

function parseArgs(args: string[]): SmokeOptions {
  const providers = new Set<WorkerProvider>();
  const models: Partial<Record<WorkerProvider, string>> = {};
  let timeoutMs: number | undefined;
  let mode: SmokeOptions["mode"] = "gateway";

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === "--help" || arg === "-h") {
      printHelp();
      process.exit(0);
    }

    if (arg === "--provider") {
      for (const provider of parseProviderList(requireArg(args, index + 1, "--provider"))) {
        providers.add(provider);
      }
      index += 1;
      continue;
    }

    if (arg.startsWith("--provider=")) {
      for (const provider of parseProviderList(arg.slice("--provider=".length))) {
        providers.add(provider);
      }
      continue;
    }

    if (arg === "--model") {
      parseModelOverride(requireArg(args, index + 1, "--model"), models);
      index += 1;
      continue;
    }

    if (arg.startsWith("--model=")) {
      parseModelOverride(arg.slice("--model=".length), models);
      continue;
    }

    if (arg === "--timeout-ms") {
      timeoutMs = Number(requireArg(args, index + 1, "--timeout-ms"));
      index += 1;
      continue;
    }

    if (arg.startsWith("--timeout-ms=")) {
      timeoutMs = Number(arg.slice("--timeout-ms=".length));
      continue;
    }

    if (arg === "--mode") {
      mode = parseMode(requireArg(args, index + 1, "--mode"));
      index += 1;
      continue;
    }

    if (arg.startsWith("--mode=")) {
      mode = parseMode(arg.slice("--mode=".length));
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  applyEnvModelOverrides(models);

  return {
    providers: providers.size > 0 ? [...providers] : PROVIDERS,
    models,
    mode,
    timeoutMs
  };
}

function parseMode(raw: string): SmokeOptions["mode"] {
  if (raw !== "gateway" && raw !== "workflow") {
    throw new Error("--mode must be gateway or workflow.");
  }
  return raw;
}

function parseProviderList(raw: string): WorkerProvider[] {
  if (raw === "all") {
    return PROVIDERS;
  }

  return raw.split(",").map((provider) => {
    if (!PROVIDERS.includes(provider as WorkerProvider)) {
      throw new Error(`Unknown provider: ${provider}`);
    }

    return provider as WorkerProvider;
  });
}

function parseModelOverride(raw: string, models: Partial<Record<WorkerProvider, string>>): void {
  const separator = raw.indexOf("=");
  if (separator === -1) {
    throw new Error("--model must use provider=model, for example --model codex=gpt-5.4-mini");
  }

  const provider = raw.slice(0, separator) as WorkerProvider;
  if (!PROVIDERS.includes(provider)) {
    throw new Error(`Unknown provider in model override: ${provider}`);
  }

  models[provider] = raw.slice(separator + 1);
}

function applyEnvModelOverrides(models: Partial<Record<WorkerProvider, string>>): void {
  const envMap: Array<[WorkerProvider, string]> = [
    ["codex", "AGENT_HARNESS_SMOKE_CODEX_MODEL"],
    ["ollama", "AGENT_HARNESS_SMOKE_OLLAMA_MODEL"],
    ["opencode-zen", "AGENT_HARNESS_SMOKE_OPENCODE_ZEN_MODEL"],
    ["opencode-go", "AGENT_HARNESS_SMOKE_OPENCODE_GO_MODEL"]
  ];

  for (const [provider, envName] of envMap) {
    if (process.env[envName]) {
      models[provider] = process.env[envName];
    }
  }
}

function resolveModel(provider: WorkerProvider, models: Partial<Record<WorkerProvider, string>>): string | undefined {
  if (models[provider]) {
    return models[provider];
  }

  if (provider === "codex") {
    return "gpt-5.4-mini";
  }
  if (provider === "ollama") {
    return "qwen3-coder:480b-cloud";
  }
  if (provider === "opencode-go") {
    return "alibaba-coding-plan/qwen3-coder-plus";
  }
  return "opencode/gpt-5-nano";
}

function requireArg(args: string[], index: number, flag: string): string {
  const value = args[index];
  if (!value) {
    throw new Error(`${flag} requires a value`);
  }

  return value;
}

function printHelp(): void {
  process.stdout.write(`Provider smoke test

Calls live configured model providers with a minimal JSON-only prompt.

Usage:
  AGENT_HARNESS_ALLOW_LIVE_MODEL_SMOKE=1 npm run smoke:providers -- [options]

Options:
  --provider codex,ollama,opencode-zen,opencode-go  Providers to test. Use "all" for every provider.
  --model provider=model                            Override a provider model. Repeatable.
  --mode gateway|workflow                           Direct gateway check or full provider-smoke workflow.
  --timeout-ms 300000                               CLI provider timeout.

Modes:
  gateway   Direct provider gateway JSON check. This is the default.
  workflow  Full Aegis provider-smoke workflow with artifacts, traces, and verifier output.

Environment model overrides:
  AGENT_HARNESS_SMOKE_CODEX_MODEL
  AGENT_HARNESS_SMOKE_OLLAMA_MODEL
  AGENT_HARNESS_SMOKE_OPENCODE_ZEN_MODEL
  AGENT_HARNESS_SMOKE_OPENCODE_GO_MODEL
`);
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
