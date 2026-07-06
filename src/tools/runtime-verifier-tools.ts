import net from "node:net";

import { DEFAULT_VERIFIER_MAX_OUTPUT_BYTES, DEFAULT_VERIFIER_TIMEOUT_MS } from "../verifiers";
import type { ToolHandlerContext, ToolManifest } from "./index";

interface ToolRegistryLike {
  register<Input, Output>(tool: ToolManifest<Input, Output>): void;
}

export interface RuntimeVerifierCommandInput {
  label?: string;
  command: string[];
  timeoutMs?: number;
  maxOutputBytes?: number;
}

export interface RuntimeVerifierHttpProbeInput {
  label?: string;
  url: string;
  method?: "GET" | "HEAD";
  headers?: Record<string, string>;
  expectedStatusCodes?: number[];
  expectedText?: string;
  timeoutMs?: number;
  maxBodyBytes?: number;
}

export interface RuntimeVerifyLocalAppInput {
  startCommands?: RuntimeVerifierCommandInput[];
  healthProbes?: RuntimeVerifierHttpProbeInput[];
  checkCommands?: RuntimeVerifierCommandInput[];
  cleanupCommands?: RuntimeVerifierCommandInput[];
  outputPath?: string;
}

export interface RuntimeVerifierCommandStep {
  kind: "command";
  phase: "start" | "check" | "cleanup";
  label: string;
  command: string[];
  status: "passed" | "failed";
  code: number | null;
  output: string;
  durationMs: number;
}

export interface RuntimeVerifierHttpProbeStep {
  kind: "http-probe";
  phase: "health";
  label: string;
  url: string;
  method: "GET" | "HEAD";
  status: "passed" | "failed" | "blocked";
  httpStatus?: number;
  statusText?: string;
  headers?: Record<string, string>;
  bodySample?: string;
  durationMs: number;
  findings: string[];
}

export type RuntimeVerifierStep = RuntimeVerifierCommandStep | RuntimeVerifierHttpProbeStep;

export interface RuntimeVerifyLocalAppOutput {
  schemaVersion: "runtime.verification.v1";
  status: "passed" | "failed" | "blocked";
  summary: string;
  startedAt: string;
  completedAt: string;
  steps: RuntimeVerifierStep[];
  blockers: string[];
  artifactPath: string;
  artifactPaths: string[];
}

export function registerRuntimeVerifierTools(registry: ToolRegistryLike): void {
  registry.register<RuntimeVerifyLocalAppInput, RuntimeVerifyLocalAppOutput>({
    id: "runtime.verify-local-app",
    actionType: "verifier-command",
    requiredAllowlist: ["runtime:verify-local", "verifier:command", "filesystem:workspace-write"],
    description: "Run bounded local runtime verification commands and loopback-only HTTP health probes, then store a structured verification artifact.",
    runtimeIsolation: {
      boundary: "network",
      networkEgress: "local-only",
      filesystem: "workspace-artifacts",
      secrets: "none",
      subprocess: "bounded-host-command",
      notes: [
        "HTTP probes are limited to loopback or localhost targets.",
        "Host subprocess execution uses bounded argv execution, timeout, output caps, and environment allowlists."
      ]
    },
    target: (input) => (input.healthProbes ?? []).map((probe) => probe.url).join(", ") || "local runtime",
    describeResult: (result) => result.summary,
    handler: async (input, context) => verifyLocalRuntime(input, context)
  });
}

async function verifyLocalRuntime(
  input: RuntimeVerifyLocalAppInput,
  context: ToolHandlerContext
): Promise<RuntimeVerifyLocalAppOutput> {
  ensureTaskAllowsAll(context, ["runtime:verify-local", "verifier:command", "filesystem:workspace-write"]);
  const startedAt = new Date().toISOString();
  const steps: RuntimeVerifierStep[] = [];
  const artifactPath = input.outputPath ?? "runtime/verification.json";
  let setupBlocked = false;

  try {
    for (const command of input.startCommands ?? []) {
      const step = await runRuntimeCommand("start", command, context);
      steps.push(step);
      if (step.status === "failed") {
        setupBlocked = true;
      }
    }

    if (!setupBlocked) {
      for (const probe of input.healthProbes ?? []) {
        steps.push(await runHttpProbe(probe, context));
      }
      for (const command of input.checkCommands ?? []) {
        steps.push(await runRuntimeCommand("check", command, context));
      }
    }
  } finally {
    for (const command of input.cleanupCommands ?? []) {
      steps.push(await runRuntimeCommand("cleanup", command, context));
    }
  }

  if (steps.length === 0) {
    steps.push({
      kind: "http-probe",
      phase: "health",
      label: "runtime verification input",
      url: "",
      method: "GET",
      status: "blocked",
      durationMs: 0,
      findings: ["At least one start command, health probe, check command, or cleanup command is required."]
    });
  }

  const blockers = runtimeVerificationBlockers(steps);
  const status = runtimeVerificationStatus(steps, blockers);
  const output: RuntimeVerifyLocalAppOutput = {
    schemaVersion: "runtime.verification.v1",
    status,
    summary: runtimeVerificationSummary(status, steps, blockers),
    startedAt,
    completedAt: new Date().toISOString(),
    steps,
    blockers,
    artifactPath,
    artifactPaths: [artifactPath]
  };
  await context.workspace.writeArtifact(context.run, artifactPath, `${JSON.stringify(output, null, 2)}\n`);
  return output;
}

async function runRuntimeCommand(
  phase: RuntimeVerifierCommandStep["phase"],
  input: RuntimeVerifierCommandInput,
  context: ToolHandlerContext
): Promise<RuntimeVerifierCommandStep> {
  const started = Date.now();
  const result = await context.verifier.run(input.command, context.run.repoPath, {
    timeoutMs: input.timeoutMs ?? DEFAULT_VERIFIER_TIMEOUT_MS,
    maxOutputBytes: input.maxOutputBytes ?? DEFAULT_VERIFIER_MAX_OUTPUT_BYTES,
    signal: context.signal
  });
  return {
    kind: "command",
    phase,
    label: input.label ?? `${phase} command`,
    command: input.command,
    status: result.status,
    code: result.code,
    output: result.output,
    durationMs: Date.now() - started
  };
}

async function runHttpProbe(
  input: RuntimeVerifierHttpProbeInput,
  context: ToolHandlerContext
): Promise<RuntimeVerifierHttpProbeStep> {
  const started = Date.now();
  const method = input.method ?? "GET";
  let target: URL;
  try {
    target = normalizeLocalHttpUrl(input.url);
  } catch (error) {
    return {
      kind: "http-probe",
      phase: "health",
      label: input.label ?? "health probe",
      url: input.url,
      method,
      status: "blocked",
      durationMs: Date.now() - started,
      findings: [error instanceof Error ? error.message : String(error)]
    };
  }

  const timeoutMs = clampInteger(input.timeoutMs, 1, 60_000, 10_000);
  const timeoutController = new AbortController();
  const timeout = setTimeout(() => timeoutController.abort(), timeoutMs);
  const headers = new Headers(input.headers ?? {});
  if (!headers.has("user-agent")) {
    headers.set("user-agent", "Aegis-RuntimeVerifier/1.0");
  }

  try {
    const response = await fetch(target.toString(), {
      method,
      headers,
      redirect: "manual",
      signal: signalAny([context.signal, timeoutController.signal])
    });
    const expectedStatusCodes = input.expectedStatusCodes?.length
      ? input.expectedStatusCodes
      : defaultExpectedStatusCodes();
    const findings: string[] = [];
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      try {
        const redirectTarget = new URL(location, target);
        normalizeLocalHttpUrl(redirectTarget.toString());
      } catch (error) {
        return {
          kind: "http-probe",
          phase: "health",
          label: input.label ?? "health probe",
          url: target.toString(),
          method,
          status: "blocked",
          httpStatus: response.status,
          statusText: response.statusText,
          headers: Object.fromEntries(response.headers.entries()),
          durationMs: Date.now() - started,
          findings: [
            `Runtime health probe redirect target is not allowed: ${location}`,
            error instanceof Error ? error.message : String(error)
          ]
        };
      }
    }
    const bodyText = method === "HEAD" ? "" : await response.text();
    const maxBodyBytes = clampInteger(input.maxBodyBytes, 0, 128_000, 16_000);
    const bodySample = Buffer.from(bodyText).subarray(0, maxBodyBytes).toString("utf8");
    if (!expectedStatusCodes.includes(response.status)) {
      findings.push(`Expected HTTP status ${expectedStatusCodes.join(", ")} but received ${response.status}.`);
    }
    if (input.expectedText && !bodyText.includes(input.expectedText)) {
      findings.push(`Response body did not include expected text: ${input.expectedText}`);
    }
    return {
      kind: "http-probe",
      phase: "health",
      label: input.label ?? "health probe",
      url: target.toString(),
      method,
      status: findings.length === 0 ? "passed" : "failed",
      httpStatus: response.status,
      statusText: response.statusText,
      headers: Object.fromEntries(response.headers.entries()),
      bodySample,
      durationMs: Date.now() - started,
      findings
    };
  } catch (error) {
    return {
      kind: "http-probe",
      phase: "health",
      label: input.label ?? "health probe",
      url: target.toString(),
      method,
      status: "failed",
      durationMs: Date.now() - started,
      findings: [error instanceof Error ? error.message : String(error)]
    };
  } finally {
    clearTimeout(timeout);
  }
}

function ensureTaskAllowsAll(context: ToolHandlerContext, requiredTools: string[]): void {
  const missing = requiredTools.filter((tool) => !context.task.toolAllowlist.includes(tool));
  if (missing.length > 0) {
    throw new Error(`Task ${context.task.id} (${context.task.role}) is missing required runtime verifier token(s): ${missing.join(", ")}.`);
  }
}

function normalizeLocalHttpUrl(value: string): URL {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error("Runtime health probe URL is required.");
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Unsupported runtime health probe protocol: ${parsed.protocol}`);
  }
  if (parsed.username || parsed.password) {
    throw new Error("Runtime health probe URLs must not include credentials.");
  }
  if (!isLoopbackHostname(parsed.hostname)) {
    throw new Error(`Runtime health probe target must be loopback or localhost, received: ${parsed.hostname}`);
  }
  parsed.hash = "";
  return parsed;
}

function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (normalized === "localhost" || normalized.endsWith(".localhost")) {
    return true;
  }
  if (normalized === "::1") {
    return true;
  }
  const ipVersion = net.isIP(normalized);
  if (ipVersion === 4) {
    return normalized === "0.0.0.0" || normalized.startsWith("127.");
  }
  return false;
}

function runtimeVerificationBlockers(steps: RuntimeVerifierStep[]): string[] {
  return steps.flatMap((step) => {
    if (step.status === "passed") {
      return [];
    }
    if (step.kind === "command") {
      return [`${step.phase} command failed: ${step.label}`];
    }
    return step.findings.map((finding) => `${step.label}: ${finding}`);
  });
}

function runtimeVerificationStatus(
  steps: RuntimeVerifierStep[],
  blockers: string[]
): RuntimeVerifyLocalAppOutput["status"] {
  if (steps.some((step) => step.status === "blocked")) {
    return "blocked";
  }
  if (blockers.length > 0 || steps.some((step) => step.status === "failed")) {
    return "failed";
  }
  return "passed";
}

function runtimeVerificationSummary(
  status: RuntimeVerifyLocalAppOutput["status"],
  steps: RuntimeVerifierStep[],
  blockers: string[]
): string {
  if (status === "passed") {
    return `Runtime verification passed across ${steps.length} step(s).`;
  }
  if (status === "blocked") {
    return `Runtime verification blocked: ${blockers[0] ?? "missing runtime verification input"}`;
  }
  return `Runtime verification failed: ${blockers[0] ?? "one or more runtime checks failed"}`;
}

function defaultExpectedStatusCodes(): number[] {
  return Array.from({ length: 200 }, (_, index) => index + 200);
}

function clampInteger(value: number | undefined, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, value));
}

function signalAny(signals: Array<AbortSignal | undefined>): AbortSignal | undefined {
  const activeSignals = signals.filter(Boolean) as AbortSignal[];
  if (activeSignals.length === 0) {
    return undefined;
  }
  if (activeSignals.length === 1) {
    return activeSignals[0];
  }
  const controller = new AbortController();
  const abort = () => controller.abort();
  for (const signal of activeSignals) {
    if (signal.aborted) {
      controller.abort();
      break;
    }
    signal.addEventListener("abort", abort, { once: true });
  }
  return controller.signal;
}
