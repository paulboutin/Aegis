import fs from "node:fs/promises";
import path from "node:path";

import { SourceManifest } from "../source-intake";
import { createSandboxProvider } from "./provider";

export { checkDockerReadiness, createSandboxProvider, ensureDockerReadiness } from "./provider";

const MAX_SANDBOX_COMMANDS = 50;
const MAX_SANDBOX_COMMAND_BYTES = 16 * 1024;

export interface SandboxCommandLanguage {
  kind: "container-shell-v1";
  shell: "sh -lc";
  hostExecution: false;
  commandStringsAreShell: true;
  multilineCommandsAllowed: false;
}

export interface SandboxPlan {
  schemaVersion: "sandbox.plan.v1";
  image: string;
  commandLanguage?: SandboxCommandLanguage;
  commands: string[];
  phases?: SandboxPlanPhase[];
  artifactPaths: string[];
  network: SandboxNetworkMode;
  cpus: number;
  memory: string;
  pidsLimit: number;
  timeoutMs: number;
  runAsUser?: string;
}

export interface SandboxPlanOverrides {
  commands?: string[];
  artifactPaths?: string[];
  image?: string;
  network?: SandboxNetworkMode;
  cpus?: number;
  memory?: string;
  pidsLimit?: number;
  timeoutMs?: number;
  runAsUser?: string;
  reason?: string;
}

export interface SandboxNetworkPolicy {
  requested: SandboxNetworkMode;
  effectiveDockerNetwork: "none" | "bridge";
  staticInspectionNetworkDisabled: boolean;
}

export type SandboxNetworkMode = "none" | "enabled" | "enabled-for-dependency-install";

export type SandboxPhaseKind = "dependency-prep" | "build" | "verification" | "artifact-collection";

export interface SandboxPlanPhase {
  id: SandboxPhaseKind;
  label: string;
  commands: string[];
  network: SandboxNetworkMode;
}

export interface SandboxResourceLimits {
  cpus: number;
  memory: string;
  pidsLimit: number;
  timeoutMs: number;
  readOnlyRootFilesystem: boolean;
  sourceMount: "read-only";
  outputMount: "declared-artifacts-only";
  ephemeralWritableMounts: string[];
  dockerSocketMounted: false;
  secretsInjected: false;
  runAsUser?: string;
  runAsNonRoot: boolean;
}

export type DockerReadinessStatus = "ready" | "missing" | "daemon-unavailable" | "error";

export interface DockerReadiness {
  status: DockerReadinessStatus;
  ok: boolean;
  command: string;
  detail: string;
  attemptedStart?: boolean;
  startCommand?: string;
  waitMs?: number;
}

export interface SandboxRunResult {
  schemaVersion: "sandbox.result.v1";
  status: "completed" | "failed";
  exitCode: number | null;
  image: string;
  commandLanguage: SandboxCommandLanguage;
  commands: string[];
  artifactPaths: string[];
  collectedArtifacts: string[];
  phases?: SandboxPhaseResult[];
  logPath: string;
  resultPath: string;
  summaryPath: string;
  networkPolicy: SandboxNetworkPolicy;
  resourceLimits: SandboxResourceLimits;
  dockerReadiness?: DockerReadiness;
  durationMs: number;
  error?: string;
}

export interface SandboxSummary {
  schemaVersion: "sandbox.summary.v1";
  status: SandboxRunResult["status"];
  exitCode: number | null;
  image: string;
  commandLanguage: SandboxCommandLanguage;
  commands: string[];
  artifactAllowlist: string[];
  collectedArtifacts: string[];
  phases?: SandboxPhaseResult[];
  logPath: string;
  resultPath: string;
  summaryPath: string;
  durationMs: number;
  networkPolicy: SandboxNetworkPolicy;
  resourceLimits: SandboxResourceLimits;
  dockerReadiness?: DockerReadiness;
  lifecycle: {
    containerRemoved: true;
    writableVolumesDestroyed: boolean;
    retainedOutputMount: true;
  };
  error?: string;
}

export interface RunSandboxOptions {
  sourceDir: string;
  outputDir: string;
  plan: SandboxPlan;
  dockerCommand?: string;
  startDockerIfUnavailable?: boolean;
  dockerStartTimeoutMs?: number;
}

export interface SandboxPhaseResult {
  id: SandboxPhaseKind;
  label: string;
  commands: string[];
  network: SandboxNetworkMode;
  effectiveDockerNetwork: "none" | "bridge";
  status: "completed" | "failed" | "skipped";
  exitCode: number | null;
  durationMs: number;
  stdoutSnippet?: string;
  stderrSnippet?: string;
  error?: string;
}

export function planSandboxRun(input: {
  manifest: SourceManifest;
  commands?: string[];
  artifactPaths?: string[];
  image?: string;
  network?: SandboxNetworkMode;
  cpus?: number;
  memory?: string;
  pidsLimit?: number;
  timeoutMs?: number;
  runAsUser?: string;
  overrides?: SandboxPlanOverrides;
  allowEmptyCommands?: boolean;
}): SandboxPlan {
  const commands = normalizeSandboxCommands(
    input.commands ?? input.overrides?.commands ?? input.manifest.candidateBuildCommands.map((command) => command.command),
    "sandbox commands"
  );
  if (commands.length === 0 && !input.allowEmptyCommands) {
    const reason = input.manifest.buildPlan.findings.join(" ") || "No safe sandbox commands were provided or inferred.";
    throw new Error(`Sandbox plan blocked: ${reason}`);
  }
  return normalizeSandboxPlan({
    schemaVersion: "sandbox.plan.v1",
    image: input.image ?? input.overrides?.image ?? chooseSandboxImage(input.manifest),
    commandLanguage: defaultSandboxCommandLanguage(),
    commands,
    phases: planSandboxPhases(commands, input.network ?? input.overrides?.network ?? inferSandboxNetwork(commands)),
    artifactPaths: normalizeSandboxArtifactPaths(input.artifactPaths ?? input.overrides?.artifactPaths ?? ["dist", "build", "coverage"]),
    network: input.network ?? input.overrides?.network ?? inferSandboxNetwork(commands),
    cpus: input.cpus ?? input.overrides?.cpus ?? 1,
    memory: input.memory ?? input.overrides?.memory ?? "768m",
    pidsLimit: input.pidsLimit ?? input.overrides?.pidsLimit ?? 256,
    timeoutMs: input.timeoutMs ?? input.overrides?.timeoutMs ?? 120000,
    runAsUser: input.runAsUser ?? input.overrides?.runAsUser ?? defaultRunAsUser()
  });
}

export async function runSandbox(options: RunSandboxOptions): Promise<SandboxRunResult> {
  const plan = normalizeSandboxPlan(options.plan);
  const runOptions: RunSandboxOptions = { ...options, plan };

  await fs.rm(options.outputDir, { recursive: true, force: true });
  await fs.mkdir(path.join(options.outputDir, "logs"), { recursive: true });
  const workDir = path.join(options.outputDir, "workspace");
  await fs.cp(options.sourceDir, workDir, { recursive: true });
  const logPath = path.join(options.outputDir, "logs", "sandbox.log");
  const resultPath = path.join(options.outputDir, "sandbox-result.json");
  const summaryPath = path.join(options.outputDir, "sandbox-summary.json");
  const startedAt = Date.now();
  const provider = await createSandboxProvider({
    sourceDir: options.sourceDir,
    outputDir: options.outputDir,
    workDir,
    plan,
    dockerCommand: options.dockerCommand,
    startDockerIfUnavailable: options.startDockerIfUnavailable ?? false,
    dockerStartTimeoutMs: options.dockerStartTimeoutMs
  });
  const dockerReadiness = provider.readiness;
  let exitCode: number | null = 0;
  let errorMessage: string | undefined;
  const phases: SandboxPhaseResult[] = [];
  const logSections: string[] = [
    "## docker readiness",
    JSON.stringify(dockerReadiness, null, 2)
  ];

  if (!dockerReadiness.ok) {
    exitCode = null;
    errorMessage = `Docker unavailable: ${dockerReadiness.detail}`;
  } else {
    for (const phase of executableSandboxPhases(plan)) {
      const phaseExecution = await provider.exec({
        phase,
        timeoutMs: plan.timeoutMs
      });
      const phaseResult = phaseExecution.phaseResult;
      phases.push(phaseResult);
      logSections.push(renderPhaseLog(phase, phaseResult, phaseExecution.command));
      if (phaseResult.status === "failed") {
        exitCode = phaseResult.exitCode;
        errorMessage = phaseResult.error ?? `Sandbox phase ${phase.label} failed.`;
        break;
      }
    }
  }
  await provider.close();
  await fs.rm(workDir, { recursive: true, force: true });

  const logContent = `${logSections.join("\n\n").trimEnd()}\n`;
  await fs.writeFile(logPath, logContent, "utf8");

  const collectedArtifacts = await listCollectedArtifacts(path.join(options.outputDir, "artifacts"));
  const networkPolicy = buildNetworkPolicy(plan);
  const resourceLimits = buildResourceLimits(plan);
  const durationMs = Date.now() - startedAt;
  const result: SandboxRunResult = {
    schemaVersion: "sandbox.result.v1",
    status: exitCode === 0 ? "completed" : "failed",
    exitCode,
    image: plan.image,
    commandLanguage: plan.commandLanguage ?? defaultSandboxCommandLanguage(),
    commands: plan.commands,
    artifactPaths: plan.artifactPaths,
    collectedArtifacts,
    phases,
    logPath,
    resultPath,
    summaryPath,
    networkPolicy,
    resourceLimits,
    dockerReadiness,
    durationMs,
    error: errorMessage
  };
  const summary: SandboxSummary = {
    schemaVersion: "sandbox.summary.v1",
    status: result.status,
    exitCode: result.exitCode,
    image: result.image,
    commandLanguage: result.commandLanguage,
    commands: result.commands,
    artifactAllowlist: result.artifactPaths,
    collectedArtifacts: result.collectedArtifacts,
    phases,
    logPath,
    resultPath,
    summaryPath,
    durationMs,
    networkPolicy,
    resourceLimits,
    dockerReadiness,
    lifecycle: {
      containerRemoved: true,
      writableVolumesDestroyed: true,
      retainedOutputMount: true
    },
    error: errorMessage
  };
  await fs.writeFile(resultPath, `${JSON.stringify(result, null, 2)}\n`, "utf8");
  await fs.writeFile(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, "utf8");
  return result;
}

function chooseSandboxImage(manifest: SourceManifest): string {
  if (manifest.packageManifests.some((manifestEntry) => manifestEntry.kind === "node-package")) {
    return "node:26-alpine";
  }
  if (manifest.packageManifests.some((manifestEntry) => manifestEntry.kind === "python-project")) {
    return "python:3.12-alpine";
  }
  if (manifest.packageManifests.some((manifestEntry) => manifestEntry.kind === "go-module")) {
    return "golang:alpine";
  }
  if (manifest.packageManifests.some((manifestEntry) => manifestEntry.kind === "rust-crate")) {
    return "rust:alpine";
  }
  if (manifest.packageManifests.some((manifestEntry) => manifestEntry.kind === "gradle-project")) {
    return "gradle:8-jdk21";
  }
  if (manifest.packageManifests.some((manifestEntry) => manifestEntry.kind === "maven-project")) {
    return "maven:3-eclipse-temurin-21";
  }
  return "alpine:3.20";
}

function renderPhaseLog(phase: SandboxPlanPhase, result: SandboxPhaseResult, command: { binary: string; args: string[] }): string {
  return [
    `## phase: ${phase.id}`,
    `label: ${phase.label}`,
    `status: ${result.status}`,
    `network: ${phase.network} (${result.effectiveDockerNetwork})`,
    `exitCode: ${String(result.exitCode)}`,
    `$ ${command.binary}`,
    ...command.args.map((arg) => `  ${arg}`),
    "",
    "### stdout",
    result.stdoutSnippet ?? "",
    "",
    "### stderr",
    result.stderrSnippet ?? "",
    result.error ? ["", "### error", result.error].join("\n") : ""
  ].filter((line) => line !== "").join("\n");
}

function collectArtifactCommand(artifactPath: string): string {
  const quoted = shellQuote(artifactPath);
  const dirname = shellQuote(path.posix.dirname(artifactPath));
  return `if [ -e ${quoted} ]; then mkdir -p -- /output/artifacts/${dirname}; cp -R -- ${quoted} /output/artifacts/${quoted}; fi`;
}

function buildNetworkPolicy(plan: SandboxPlan): SandboxNetworkPolicy {
  return {
    requested: plan.network,
    effectiveDockerNetwork: plan.network === "none" ? "none" : "bridge",
    staticInspectionNetworkDisabled: plan.network === "none"
  };
}

function networkModeToDockerNetwork(network: SandboxNetworkMode): "none" | "bridge" {
  return network === "none" ? "none" : "bridge";
}

function inferSandboxNetwork(commands: string[]): SandboxNetworkMode {
  return commands.some((command) => sandboxCommandRequiresDependencyNetwork(command))
    ? "enabled-for-dependency-install"
    : "none";
}

function sandboxCommandRequiresDependencyNetwork(command: string): boolean {
  return /\b(npm\s+(install|ci)|pnpm\s+(install|fetch)|yarn\s+(install|add)|bun\s+install|python\s+-m\s+pip\s+install|pip\s+install|poetry\s+install|uv\s+sync|cargo\s+fetch)\b/i.test(command);
}

function planSandboxPhases(commands: string[], planNetwork: SandboxNetworkMode): SandboxPlanPhase[] {
  const dependencyCommands = commands.filter((command) => sandboxCommandRequiresDependencyNetwork(command));
  const verificationCommands = commands.filter((command) => !sandboxCommandRequiresDependencyNetwork(command) && sandboxCommandIsVerification(command));
  const buildCommands = commands.filter((command) => !sandboxCommandRequiresDependencyNetwork(command) && !sandboxCommandIsVerification(command));
  return [
    dependencyCommands.length > 0
      ? {
          id: "dependency-prep",
          label: "Dependency preparation",
          commands: dependencyCommands,
          network: phaseNetwork(planNetwork, "dependency-prep")
        }
      : undefined,
    buildCommands.length > 0
      ? {
          id: "build",
          label: "Build",
          commands: buildCommands,
          network: phaseNetwork(planNetwork, "build")
        }
      : undefined,
    verificationCommands.length > 0
      ? {
          id: "verification",
          label: "Verification",
          commands: verificationCommands,
          network: phaseNetwork(planNetwork, "verification")
        }
      : undefined
  ].filter((phase): phase is SandboxPlanPhase => Boolean(phase));
}

function executableSandboxPhases(plan: SandboxPlan): SandboxPlanPhase[] {
  return [
    ...(plan.phases ?? planSandboxPhases(plan.commands, plan.network)).filter((phase) => phase.commands.length > 0),
    {
      id: "artifact-collection",
      label: "Artifact collection",
      commands: plan.artifactPaths.map((artifactPath) => collectArtifactCommand(artifactPath)),
      network: "none"
    }
  ];
}

function phaseNetwork(planNetwork: SandboxNetworkMode, phase: Exclude<SandboxPhaseKind, "artifact-collection">): SandboxNetworkMode {
  if (planNetwork === "enabled") {
    return "enabled";
  }
  if (phase === "dependency-prep" && planNetwork === "enabled-for-dependency-install") {
    return "enabled-for-dependency-install";
  }
  return "none";
}

function sandboxCommandIsVerification(command: string): boolean {
  return /\b(test|pytest|vitest|jest|node --test|lint|typecheck|type-check|tsc|mypy|pyright|ruff)\b/i.test(command);
}

function buildResourceLimits(plan: SandboxPlan): SandboxResourceLimits {
  return {
    cpus: plan.cpus,
    memory: plan.memory,
    pidsLimit: plan.pidsLimit,
    timeoutMs: plan.timeoutMs,
    readOnlyRootFilesystem: true,
    sourceMount: "read-only",
    outputMount: "declared-artifacts-only",
    ephemeralWritableMounts: ["/tmp", "/work/source"],
    dockerSocketMounted: false,
    secretsInjected: false,
    runAsUser: plan.runAsUser,
    runAsNonRoot: isNonRootUser(plan.runAsUser)
  };
}

function defaultRunAsUser(): string | undefined {
  if (typeof process.getuid !== "function" || typeof process.getgid !== "function") {
    return undefined;
  }
  const uid = process.getuid();
  if (uid === 0) {
    return undefined;
  }
  return `${uid}:${process.getgid()}`;
}

function isNonRootUser(runAsUser: string | undefined): boolean {
  if (!runAsUser) {
    return false;
  }
  const userPart = runAsUser.split(":")[0];
  return userPart !== "0" && userPart !== "root";
}

function defaultSandboxCommandLanguage(): SandboxCommandLanguage {
  return {
    kind: "container-shell-v1",
    shell: "sh -lc",
    hostExecution: false,
    commandStringsAreShell: true,
    multilineCommandsAllowed: false
  };
}

function normalizeSandboxPlan(plan: SandboxPlan): SandboxPlan {
  const commands = normalizeSandboxCommands(plan.commands, "sandbox commands");
  return {
    ...plan,
    commandLanguage: normalizeSandboxCommandLanguage(plan.commandLanguage),
    commands,
    phases: plan.phases?.map((phase) => ({
      ...phase,
      commands: normalizeSandboxCommands(phase.commands, `sandbox phase ${phase.id} commands`)
    })),
    artifactPaths: normalizeSandboxArtifactPaths(plan.artifactPaths)
  };
}

function normalizeSandboxCommandLanguage(commandLanguage: SandboxCommandLanguage | undefined): SandboxCommandLanguage {
  const expected = defaultSandboxCommandLanguage();
  if (!commandLanguage) {
    return expected;
  }
  if (
    commandLanguage.kind !== expected.kind ||
    commandLanguage.shell !== expected.shell ||
    commandLanguage.hostExecution !== expected.hostExecution ||
    commandLanguage.commandStringsAreShell !== expected.commandStringsAreShell ||
    commandLanguage.multilineCommandsAllowed !== expected.multilineCommandsAllowed
  ) {
    throw new Error("Unsupported sandbox command language.");
  }
  return expected;
}

function normalizeSandboxCommands(commands: unknown, label: string): string[] {
  if (!Array.isArray(commands)) {
    throw new Error(`${label} must be an array.`);
  }
  if (commands.length > MAX_SANDBOX_COMMANDS) {
    throw new Error(`${label} exceeds ${MAX_SANDBOX_COMMANDS} command(s).`);
  }
  return commands.map((command, index) => normalizeSandboxCommand(command, `${label}[${index}]`));
}

function normalizeSandboxCommand(command: unknown, label: string): string {
  if (typeof command !== "string") {
    throw new Error(`${label} must be a string.`);
  }
  if (!command.trim()) {
    throw new Error(`${label} must not be empty.`);
  }
  if (command.includes("\0")) {
    throw new Error(`${label} contains a null byte.`);
  }
  if (/[\r\n]/.test(command)) {
    throw new Error(`${label} must be a single-line container shell command.`);
  }
  if (/[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(command)) {
    throw new Error(`${label} contains unsupported control characters.`);
  }
  if (Buffer.byteLength(command, "utf8") > MAX_SANDBOX_COMMAND_BYTES) {
    throw new Error(`${label} exceeds ${MAX_SANDBOX_COMMAND_BYTES} byte(s).`);
  }
  return command;
}

function normalizeSandboxArtifactPaths(artifactPaths: unknown): string[] {
  if (!Array.isArray(artifactPaths)) {
    throw new Error("Sandbox artifact paths must be an array.");
  }
  return artifactPaths.map((artifactPath) => normalizeSafeRelativePath(artifactPath));
}

async function listCollectedArtifacts(artifactRoot: string): Promise<string[]> {
  const exists = await fs.stat(artifactRoot).then((stats) => stats.isDirectory()).catch(() => false);
  if (!exists) {
    return [];
  }
  const artifacts: string[] = [];
  async function walk(currentPath: string): Promise<void> {
    const entries = await fs.readdir(currentPath, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(currentPath, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
        continue;
      }
      if (entry.isFile()) {
        artifacts.push(path.relative(artifactRoot, fullPath).split(path.sep).join("/"));
      }
    }
  }
  await walk(artifactRoot);
  return artifacts.sort();
}

function normalizeSafeRelativePath(value: unknown): string {
  if (typeof value !== "string" || value.length === 0 || path.isAbsolute(value) || value.includes("\0")) {
    throw new Error(`Unsafe artifact path: ${value}`);
  }
  if (/[\r\n\x01-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value)) {
    throw new Error(`Unsafe artifact path: ${value}`);
  }
  const normalizedInput = value.replace(/\\/g, "/");
  if (path.posix.isAbsolute(normalizedInput)) {
    throw new Error(`Unsafe artifact path: ${value}`);
  }
  if (normalizedInput.split("/").includes("..")) {
    throw new Error(`Unsafe artifact path: ${value}`);
  }
  const normalized = path.posix.normalize(normalizedInput);
  if (normalized === "." || normalized === ".." || normalized.startsWith("../")) {
    throw new Error(`Unsafe artifact path: ${value}`);
  }
  return normalized;
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\"'\"'")}'`;
}
