import { execFile, spawn } from "node:child_process";
import { constants as fsConstants } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import type {
  DockerReadiness,
  RunSandboxOptions,
  SandboxPhaseResult,
  SandboxPlanPhase
} from "./index";

const execFileAsync = promisify(execFile);
const MAX_OUTPUT_SNIPPET_CHARS = 4000;

export interface SandboxProviderExecOptions {
  phase: SandboxPlanPhase;
  timeoutMs: number;
  onOutput?: (event: { stream: "stdout" | "stderr"; text: string }) => void;
}

export interface SandboxProviderExecResult {
  phaseResult: SandboxPhaseResult;
  command: {
    binary: string;
    args: string[];
  };
}

export interface SandboxProviderHandle {
  readonly kind: "docker";
  readonly readiness: DockerReadiness;
  exec(options: SandboxProviderExecOptions): Promise<SandboxProviderExecResult>;
  copyFileIn(hostPath: string, sandboxPath: string): Promise<void>;
  copyFileOut(sandboxPath: string, hostPath: string): Promise<void>;
  close(): Promise<void>;
}

export interface SandboxProviderConfig {
  sourceDir: string;
  outputDir: string;
  workDir: string;
  plan: RunSandboxOptions["plan"];
  dockerCommand?: string;
  startDockerIfUnavailable?: boolean;
  dockerStartTimeoutMs?: number;
}

export async function createSandboxProvider(config: SandboxProviderConfig): Promise<SandboxProviderHandle> {
  const dockerCommand = config.dockerCommand ?? await resolveDockerCommand();
  const readiness = await ensureDockerReadiness({
    dockerCommand,
    startIfUnavailable: config.startDockerIfUnavailable ?? false,
    timeoutMs: config.dockerStartTimeoutMs
  });
  return new DockerSandboxProvider(config, dockerCommand, readiness);
}

export async function checkDockerReadiness(dockerCommand = "docker"): Promise<DockerReadiness> {
  const resolvedDockerCommand = dockerCommand === "docker" ? await resolveDockerCommand() : dockerCommand;
  try {
    const result = await execFileAsync(resolvedDockerCommand, ["info", "--format", "{{json .ServerVersion}}"], {
      timeout: 10000,
      maxBuffer: 256 * 1024
    });
    const version = result.stdout.trim().replace(/^"|"$/g, "");
    return {
      status: "ready",
      ok: true,
      command: resolvedDockerCommand,
      detail: version ? `Docker daemon is ready (server ${version}).` : "Docker daemon is ready."
    };
  } catch (error) {
    if (isExecError(error)) {
      const stderr = typeof error.stderr === "string" ? error.stderr.trim() : "";
      const message = stderr || error.message;
      const missing = isNodeError(error, "ENOENT");
      const daemonUnavailable = /cannot connect to the docker daemon|is the docker daemon running|docker daemon is not running|Cannot connect/i.test(message);
      return {
        status: missing ? "missing" : daemonUnavailable ? "daemon-unavailable" : "error",
        ok: false,
        command: resolvedDockerCommand,
        detail: missing ? `Docker CLI not found: ${resolvedDockerCommand}.` : message || "Docker readiness check failed."
      };
    }
    return {
      status: "error",
      ok: false,
      command: resolvedDockerCommand,
      detail: error instanceof Error ? error.message : String(error)
    };
  }
}

export async function ensureDockerReadiness(input: {
  dockerCommand?: string;
  startIfUnavailable?: boolean;
  timeoutMs?: number;
  pollIntervalMs?: number;
} = {}): Promise<DockerReadiness> {
  const dockerCommand = input.dockerCommand ?? await resolveDockerCommand();
  const initial = await checkDockerReadiness(dockerCommand);
  if (initial.ok || !input.startIfUnavailable || initial.status !== "daemon-unavailable") {
    return initial;
  }
  if (process.platform !== "darwin") {
    return {
      ...initial,
      attemptedStart: false,
      detail: `${initial.detail} Automatic Docker startup is only supported for Docker Desktop on macOS.`
    };
  }

  const startCommand = "open -ga Docker";
  const timeoutMs = Math.max(1000, input.timeoutMs ?? 60000);
  const pollIntervalMs = Math.max(250, input.pollIntervalMs ?? 2000);
  const startedAt = Date.now();
  try {
    await execFileAsync("open", ["-ga", "Docker"], {
      timeout: 10000,
      maxBuffer: 128 * 1024
    });
  } catch (error) {
    return {
      ...initial,
      attemptedStart: true,
      startCommand,
      waitMs: Date.now() - startedAt,
      detail: `${initial.detail} Attempted to start Docker Desktop with \`${startCommand}\`, but startup failed: ${error instanceof Error ? error.message : String(error)}`
    };
  }

  let latest = initial;
  while (Date.now() - startedAt < timeoutMs) {
    await sleep(pollIntervalMs);
    latest = await checkDockerReadiness(dockerCommand);
    if (latest.ok) {
      return {
        ...latest,
        attemptedStart: true,
        startCommand,
        waitMs: Date.now() - startedAt,
        detail: `${latest.detail} Docker Desktop was started automatically.`
      };
    }
  }

  return {
    ...latest,
    attemptedStart: true,
    startCommand,
    waitMs: Date.now() - startedAt,
    detail: `${latest.detail} Attempted to start Docker Desktop with \`${startCommand}\`, but Docker was not ready within ${timeoutMs}ms.`
  };
}

async function resolveDockerCommand(): Promise<string> {
  const pathMatch = await findExecutableOnPath("docker");
  if (pathMatch) {
    return pathMatch;
  }
  for (const candidate of dockerCommandCandidates()) {
    if (await isExecutableFile(candidate)) {
      return candidate;
    }
  }
  return "docker";
}

async function findExecutableOnPath(command: string): Promise<string | undefined> {
  const paths = (process.env.PATH ?? "").split(path.delimiter).filter(Boolean);
  for (const searchPath of paths) {
    const candidate = path.join(searchPath, command);
    if (await isExecutableFile(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

function dockerCommandCandidates(): string[] {
  const homeDir = os.homedir();
  return [
    "/usr/local/bin/docker",
    "/opt/homebrew/bin/docker",
    "/Applications/Docker.app/Contents/Resources/bin/docker",
    path.join(homeDir, ".docker", "bin", "docker")
  ];
}

async function isExecutableFile(candidate: string): Promise<boolean> {
  try {
    await fs.access(candidate, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

class DockerSandboxProvider implements SandboxProviderHandle {
  public readonly kind = "docker" as const;

  public constructor(
    private readonly config: SandboxProviderConfig,
    private readonly dockerCommand: string,
    public readonly readiness: DockerReadiness
  ) {}

  public async exec(options: SandboxProviderExecOptions): Promise<SandboxProviderExecResult> {
    const startedAt = Date.now();
    let stdoutSnippet: string | undefined;
    let stderrSnippet: string | undefined;
    let exitCode: number | null = 0;
    let errorMessage: string | undefined;
    const args = buildDockerArgs(this.config, options.phase);

    try {
      const result = await runStreamingProcess(this.dockerCommand, args, {
        timeoutMs: options.timeoutMs,
        onOutput: options.onOutput
      });
      stdoutSnippet = result.stdoutSnippet;
      stderrSnippet = result.stderrSnippet;
      exitCode = result.exitCode;
      errorMessage = result.error;
    } catch (error) {
      exitCode = null;
      errorMessage = error instanceof Error ? error.message : String(error);
    }

    return {
      command: {
        binary: this.dockerCommand,
        args
      },
      phaseResult: {
        id: options.phase.id,
        label: options.phase.label,
        commands: options.phase.commands,
        network: options.phase.network,
        effectiveDockerNetwork: networkModeToDockerNetwork(options.phase.network),
        status: exitCode === 0 ? "completed" : "failed",
        exitCode,
        durationMs: Date.now() - startedAt,
        stdoutSnippet,
        stderrSnippet,
        error: errorMessage
      }
    };
  }

  public async copyFileIn(hostPath: string, sandboxPath: string): Promise<void> {
    const targetPath = resolveProviderPath(this.config.workDir, sandboxPath);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.cp(hostPath, targetPath, { recursive: true });
  }

  public async copyFileOut(sandboxPath: string, hostPath: string): Promise<void> {
    const sourcePath = resolveProviderPath(this.config.outputDir, sandboxPath);
    await fs.mkdir(path.dirname(hostPath), { recursive: true });
    await fs.cp(sourcePath, hostPath, { recursive: true });
  }

  public async close(): Promise<void> {
    return undefined;
  }
}

function buildDockerArgs(config: SandboxProviderConfig, phase: SandboxPlanPhase): string[] {
  const script = [
    "set -eu",
    "mkdir -p /output/artifacts",
    "cd /work/source",
    ...phase.commands
  ].join("\n");

  return [
    "run",
    "--rm",
    "--network", networkModeToDockerNetwork(phase.network),
    "--cpus", String(config.plan.cpus),
    "--memory", config.plan.memory,
    "--pids-limit", String(config.plan.pidsLimit),
    "--read-only",
    "--tmpfs", tmpfsMount("/tmp", "128m", config.plan.runAsUser, false),
    "--env", "HOME=/tmp",
    ...userArgs(config.plan.runAsUser),
    "--volume", `${path.resolve(config.sourceDir)}:/source:ro`,
    "--volume", `${path.resolve(config.workDir)}:/work/source:rw`,
    "--volume", `${path.resolve(config.outputDir)}:/output:rw`,
    "--workdir", "/work/source",
    config.plan.image,
    "sh",
    "-lc",
    script
  ];
}

async function runStreamingProcess(
  command: string,
  args: string[],
  options: {
    timeoutMs: number;
    onOutput?: (event: { stream: "stdout" | "stderr"; text: string }) => void;
  }
): Promise<{ stdoutSnippet?: string; stderrSnippet?: string; exitCode: number | null; error?: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"]
    });
    const stdout = new RetainedOutput(MAX_OUTPUT_SNIPPET_CHARS);
    const stderr = new RetainedOutput(MAX_OUTPUT_SNIPPET_CHARS);
    let settled = false;
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
    }, options.timeoutMs);

    child.stdout.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      stdout.append(text);
      options.onOutput?.({ stream: "stdout", text });
    });
    child.stderr.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      stderr.append(text);
      options.onOutput?.({ stream: "stderr", text });
    });
    child.on("error", (error) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code, signal) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve({
        stdoutSnippet: stdout.snippet(),
        stderrSnippet: stderr.snippet(),
        exitCode: code,
        error: signal ? `Sandbox phase process was terminated by ${signal}.` : code === 0 ? undefined : "Sandbox phase failed."
      });
    });
  });
}

class RetainedOutput {
  private prefix = "";
  private totalLength = 0;
  private trailingTrimLength = 0;

  public constructor(private readonly maxSnippetChars: number) {}

  public append(text: string): void {
    if (!text) {
      return;
    }
    this.totalLength += text.length;
    if (this.prefix.length < this.maxSnippetChars) {
      this.prefix += text.slice(0, this.maxSnippetChars - this.prefix.length);
    }
    const trimmed = text.trimEnd();
    this.trailingTrimLength = trimmed.length === 0
      ? this.trailingTrimLength + text.length
      : text.length - trimmed.length;
  }

  public snippet(): string | undefined {
    const trimmedLength = this.totalLength - this.trailingTrimLength;
    if (trimmedLength <= 0) {
      return undefined;
    }
    if (trimmedLength <= this.maxSnippetChars) {
      return this.prefix.slice(0, trimmedLength);
    }
    return `${this.prefix.slice(0, this.maxSnippetChars)}\n...[truncated ${trimmedLength - this.maxSnippetChars} chars]`;
  }
}

function networkModeToDockerNetwork(network: SandboxPlanPhase["network"]): "none" | "bridge" {
  return network === "none" ? "none" : "bridge";
}

function userArgs(runAsUser: string | undefined): string[] {
  return runAsUser ? ["--user", runAsUser] : [];
}

function tmpfsMount(mountPath: string, size: string, runAsUser: string | undefined, executable: boolean): string {
  const ownership = tmpfsOwnership(runAsUser);
  return [
    `${mountPath}:rw`,
    "nosuid",
    "nodev",
    executable ? "exec" : "noexec",
    "mode=1777",
    `size=${size}`,
    ...ownership
  ].join(",");
}

function tmpfsOwnership(runAsUser: string | undefined): string[] {
  const parsed = parseNumericUser(runAsUser);
  return parsed ? [`uid=${parsed.uid}`, `gid=${parsed.gid}`] : [];
}

function parseNumericUser(runAsUser: string | undefined): { uid: number; gid: number } | undefined {
  if (!runAsUser) {
    return undefined;
  }
  const [uidValue, gidValue] = runAsUser.split(":");
  if (!uidValue || !gidValue || !/^\d+$/.test(uidValue) || !/^\d+$/.test(gidValue)) {
    return undefined;
  }
  return { uid: Number(uidValue), gid: Number(gidValue) };
}

function resolveProviderPath(rootPath: string, sandboxPath: string): string {
  const resolved = path.resolve(rootPath, sandboxPath);
  const root = path.resolve(rootPath);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) {
    throw new Error(`Sandbox provider path escapes root: ${sandboxPath}`);
  }
  return resolved;
}

function isExecError(error: unknown): error is Error & {
  code?: number | string;
  killed?: boolean;
  stdout?: string | Buffer;
  stderr?: string | Buffer;
} {
  return error instanceof Error && ("code" in error || "stdout" in error || "stderr" in error);
}

function isNodeError(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && (error as { code?: unknown }).code === code;
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
