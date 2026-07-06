import { spawn } from "node:child_process";

import { createBoundedSubprocessEnvironment } from "../shared/subprocess-env";
import { VerifierResult } from "../shared/types";

export const DEFAULT_VERIFIER_TIMEOUT_MS = 60_000;
export const DEFAULT_VERIFIER_MAX_OUTPUT_BYTES = 1024 * 1024;
const COMMAND_SPAWN_ERROR_PREFIX = "[aegis-command-spawn-error] ";
const COMMAND_SUPERVISOR_SOURCE = [
  "const { spawn } = require('node:child_process');",
  "let payload = '';",
  "process.stdin.setEncoding('utf8');",
  "let cleanupStarted = false;",
  "let child;",
  "process.on('SIGTERM', () => {",
  "  if (cleanupStarted) return;",
  "  if (child && child.pid) child.kill('SIGTERM');",
  "});",
  "function cleanupProcessGroup() {",
  "  cleanupStarted = true;",
  "  if (process.platform !== 'win32') {",
  "    try { process.kill(-process.pid, 'SIGTERM'); } catch {}",
  "  }",
  "}",
  "process.stdin.on('data', (chunk) => { payload += chunk; });",
  "process.stdin.on('end', () => {",
  "  const command = JSON.parse(payload);",
  "  const [file, ...args] = command;",
  "  child = spawn(file, args, { cwd: process.cwd(), env: process.env, stdio: ['ignore', 'inherit', 'inherit'] });",
  "  child.on('error', (error) => {",
  `    console.error(${JSON.stringify(COMMAND_SPAWN_ERROR_PREFIX)} + (error && error.message || String(error)));`,
  "    cleanupProcessGroup();",
  "    setTimeout(() => process.exit(127), 100);",
  "  });",
  "  child.on('close', (code, signal) => {",
  "    cleanupProcessGroup();",
  "    setTimeout(() => process.exit(code ?? (signal ? 1 : 0)), 100);",
  "  });",
  "});"
].join("\n");

export interface CommandVerifierOptions {
  timeoutMs?: number;
  maxOutputBytes?: number;
  env?: Record<string, string | undefined>;
  signal?: AbortSignal;
}

export class CommandVerifier {
  public async run(command: string[], cwd: string, options: CommandVerifierOptions = {}): Promise<VerifierResult> {
    const validationError = validateCommand(command);

    if (validationError) {
      return {
        status: "failed",
        output: validationError,
        code: null
      };
    }

    const timeoutMs = resolvePositiveInteger(options.timeoutMs, DEFAULT_VERIFIER_TIMEOUT_MS, "timeoutMs");
    const maxOutputBytes = resolvePositiveInteger(
      options.maxOutputBytes,
      DEFAULT_VERIFIER_MAX_OUTPUT_BYTES,
      "maxOutputBytes"
    );

    return new Promise<VerifierResult>((resolve) => {
      const child = spawn(process.execPath, ["-e", COMMAND_SUPERVISOR_SOURCE], {
        cwd,
        detached: process.platform !== "win32",
        env: createCommandEnvironment(options.env),
        stdio: ["pipe", "pipe", "pipe"]
      });

      let output = "";
      let outputBytes = 0;
      let outputTruncated = false;
      let timedOut = false;
      let stopped = false;
      let settled = false;
      let forceKillTimer: NodeJS.Timeout | undefined;

      const appendOutput = (chunk: Buffer | string): void => {
        if (outputBytes >= maxOutputBytes) {
          outputTruncated = true;
          return;
        }

        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        const remainingBytes = maxOutputBytes - outputBytes;
        const captured = buffer.length > remainingBytes ? buffer.subarray(0, remainingBytes) : buffer;
        output += captured.toString("utf8");
        outputBytes += captured.length;

        if (captured.length < buffer.length) {
          outputTruncated = true;
        }
      };

      const finishOutput = (): string => {
        const notes: string[] = [];

        if (outputTruncated) {
          notes.push(`output truncated to ${maxOutputBytes} byte(s)`);
        }

        if (timedOut) {
          notes.push(`command timed out after ${timeoutMs} ms`);
        }
        if (stopped) {
          notes.push("command stopped by operator");
        }

        if (notes.length === 0) {
          return output;
        }

        return `${output}${output.endsWith("\n") || output.length === 0 ? "" : "\n"}[${notes.join("; ")}]`;
      };

      const settle = (result: VerifierResult): void => {
        if (settled) {
          return;
        }

        settled = true;
        clearTimeout(timeoutTimer);

        if (forceKillTimer) {
          clearTimeout(forceKillTimer);
        }
        options.signal?.removeEventListener("abort", stopCommand);

        resolve(result);
      };

      const stopCommand = (): void => {
        stopped = true;
        killVerifierProcess(child, "SIGTERM");
        forceKillTimer = setTimeout(() => {
          killVerifierProcess(child, "SIGKILL");
        }, 1000);
      };
      if (options.signal?.aborted) {
        stopCommand();
      }
      options.signal?.addEventListener("abort", stopCommand, { once: true });

      const timeoutTimer = setTimeout(() => {
        timedOut = true;
        killVerifierProcess(child, "SIGTERM");
        forceKillTimer = setTimeout(() => {
          killVerifierProcess(child, "SIGKILL");
        }, 1000);
      }, timeoutMs);

      child.stdout.on("data", (chunk) => {
        appendOutput(chunk);
      });

      child.stderr.on("data", (chunk) => {
        appendOutput(chunk);
      });

      child.on("close", (code) => {
        const finishedOutput = finishOutput();
        const commandSpawnError = code === 127 && finishedOutput.includes(COMMAND_SPAWN_ERROR_PREFIX);
        settle({
          status: code === 0 && !timedOut ? "passed" : "failed",
          output: commandSpawnError ? finishedOutput.replace(COMMAND_SPAWN_ERROR_PREFIX, "") : finishedOutput,
          code: commandSpawnError ? null : code
        });
      });

      child.on("error", (error) => {
        settle({
          status: "failed",
          output: error.message,
          code: null
        });
      });

      child.stdin.on("error", (error) => {
        settle({
          status: "failed",
          output: error.message,
          code: null
        });
      });

      try {
        child.stdin.end(JSON.stringify(command));
      } catch (error) {
        settle({
          status: "failed",
          output: error instanceof Error ? error.message : String(error),
          code: null
        });
      }
    });
  }
}

export function createVerifier(): CommandVerifier {
  return new CommandVerifier();
}

export function createCommandEnvironment(extraEnv: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  return createBoundedSubprocessEnvironment({ extraEnv });
}

function validateCommand(command: string[]): string | undefined {
  if (!Array.isArray(command) || command.length === 0) {
    return "Verifier command is empty.";
  }
  if (command.length > 256) {
    return "Verifier command has too many arguments.";
  }
  for (const [index, value] of command.entries()) {
    if (typeof value !== "string") {
      return `Verifier command item ${index} must be a string.`;
    }
    if (value.includes("\0")) {
      return `Verifier command item ${index} contains a null byte.`;
    }
    if (Buffer.byteLength(value, "utf8") > 32 * 1024) {
      return `Verifier command item ${index} exceeds the maximum length.`;
    }
  }
  if (!command[0].trim()) {
    return "Verifier command executable is empty.";
  }
  return undefined;
}

function resolvePositiveInteger(value: number | undefined, fallback: number, label: string): number {
  if (value === undefined) {
    return fallback;
  }

  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${label} must be a positive integer.`);
  }

  return value;
}

function killVerifierProcess(child: ReturnType<typeof spawn>, signal: NodeJS.Signals): void {
  if (!child.pid) {
    return;
  }
  try {
    if (process.platform !== "win32") {
      process.kill(-child.pid, signal);
      return;
    }
  } catch {
    // Fall back to the direct child if the process group already exited.
  }
  try {
    child.kill(signal);
  } catch {
    // The process may have already exited between close/error handling and cleanup.
  }
}
