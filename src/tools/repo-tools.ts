import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import { DEFAULT_VERIFIER_MAX_OUTPUT_BYTES, DEFAULT_VERIFIER_TIMEOUT_MS } from "../verifiers";
import { collectRepoFiles, resolveWithinRepoRoot } from "./repo-boundary";
import type { ToolManifest } from "./index";

const execFileAsync = promisify(execFile);

interface ToolRegistryLike {
  register<Input, Output>(tool: ToolManifest<Input, Output>): void;
}

export interface RepoWriteEdit {
  path: string;
  content: string;
  rationale?: string;
}

export function registerRepoTools(registry: ToolRegistryLike): void {
  registry.register<{ includeHidden?: boolean } | undefined, string[]>({
    id: "repo.list-files",
    actionType: "repo-read",
    requiredAllowlist: ["repo:read", "filesystem:read"],
    description: "List readable files in the connected repository.",
    target: (_input, context) => context.run.repoPath,
    describeResult: (result) => `${result.length} file(s)`,
    handler: async (input, context) => collectRepoFiles(context.run.repoPath, context.run.repoPath, Boolean(input?.includeHidden))
  });

  registry.register<{ path: string }, string>({
    id: "repo.read-text",
    actionType: "repo-read",
    requiredAllowlist: ["repo:read", "filesystem:read"],
    description: "Read a UTF-8 text file from the connected repository.",
    target: (input) => input.path,
    describeResult: (result) => `${result.length} char(s)`,
    handler: async (input, context) => {
      const targetPath = await resolveWithinRepoRoot(context.run.repoPath, input.path);
      return fs.readFile(targetPath, "utf8");
    }
  });

  registry.register<RepoWriteEdit, string>({
    id: "repo.write-text",
    actionType: "repo-write",
    requiredAllowlist: ["repo:write"],
    description: "Write a UTF-8 text file into the connected repository.",
    target: (input) => input.path,
    describeResult: (result) => result,
    handler: async (input, context) => {
      const targetPath = await resolveWithinRepoRoot(context.run.repoPath, input.path);
      await fs.mkdir(path.dirname(targetPath), { recursive: true });
      await fs.writeFile(targetPath, input.content, "utf8");
      return input.path;
    }
  });

  registry.register<{ paths?: string[] }, string>({
    id: "repo.diff",
    actionType: "repo-diff",
    requiredAllowlist: ["repo:read"],
    description: "Read the current git diff for the repository or selected paths.",
    target: (input, context) => input.paths?.join(", ") ?? context.run.repoPath,
    describeResult: (result) => `${result.length} char(s)`,
    handler: async (input, context) => {
      const args = ["-C", context.run.repoPath, "diff", "--", ...(input.paths ?? [])];
      const { stdout } = await execFileAsync("git", args, {
        cwd: context.run.repoPath,
        maxBuffer: 1024 * 1024 * 4
      });
      return stdout;
    }
  });

  registry.register<
    { command: string[]; cwd?: string; timeoutMs?: number; maxOutputBytes?: number },
    { code: number | null; output: string; status: "passed" | "failed" }
  >({
    id: "repo.run-check",
    actionType: "repo-check",
    requiredAllowlist: ["repo:check", "verifier:command"],
    description: "Run a bounded check command in the repository.",
    target: (input, context) => `${input.cwd ?? context.run.repoPath} :: ${input.command.join(" ")}`,
    describeResult: (result) => `${result.status} (${result.code ?? "null"})`,
    handler: async (input, context) => {
      const cwd = await resolveWithinRepoRoot(context.run.repoPath, input.cwd ?? ".");
      return context.verifier.run(input.command, cwd, {
        timeoutMs: input.timeoutMs ?? DEFAULT_VERIFIER_TIMEOUT_MS,
        maxOutputBytes: input.maxOutputBytes ?? DEFAULT_VERIFIER_MAX_OUTPUT_BYTES,
        signal: context.signal
      });
    }
  });
}
