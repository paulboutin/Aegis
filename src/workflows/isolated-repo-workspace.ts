import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import { RunRecord } from "../shared/types";

const execFileAsync = promisify(execFile);

export interface IsolatedRepoWorkspace {
  branchName: string;
  worktreePath: string;
  baselineCommit: string;
  sourceMode: "git-worktree" | "copied-workdir";
  sourceIsGitRepository: boolean;
}

export interface IsolatedRepoChangedFile {
  path: string;
  content?: string;
  contentBase64?: string;
  encoding: "utf8" | "base64";
}

export async function prepareIsolatedRepoWorkspace(run: RunRecord, worktreePath = path.join(run.workspacePath, "repo-worktree")): Promise<IsolatedRepoWorkspace> {
  const branchName = `agent-run/${run.id}`;
  if (await isGitRepository(run.repoPath)) {
    await cleanupBranchWorktree(run.repoPath, worktreePath);
    await git(run.repoPath, ["worktree", "add", "-B", branchName, worktreePath, "HEAD"]);
    await linkWorkspaceNodeModules(run.repoPath, worktreePath);
    const inheritedDiff = await git(run.repoPath, ["diff", "--binary", "HEAD", "--", "."]);
    if (inheritedDiff.trim().length > 0) {
      await gitApply(worktreePath, inheritedDiff);
    }
    await copyGitUntrackedFiles(run.repoPath, worktreePath);
    const baselineCommit = await commitIsolatedWorkspaceBaseline(worktreePath, run.id);
    return {
      branchName,
      worktreePath,
      baselineCommit,
      sourceMode: "git-worktree",
      sourceIsGitRepository: true
    };
  }

  await fs.rm(worktreePath, { recursive: true, force: true });
  await fs.mkdir(worktreePath, { recursive: true });
  await copyNonGitWorkspaceSnapshot(run.repoPath, worktreePath);
  await initializeTemporaryGitWorkspace(worktreePath, branchName);
  await linkWorkspaceNodeModules(run.repoPath, worktreePath);
  const baselineCommit = await commitIsolatedWorkspaceBaseline(worktreePath, run.id);
  return {
    branchName,
    worktreePath,
    baselineCommit,
    sourceMode: "copied-workdir",
    sourceIsGitRepository: false
  };
}

export async function captureIsolatedRepoChanges(workspace: IsolatedRepoWorkspace): Promise<{ diff: string; changedFiles: IsolatedRepoChangedFile[] }> {
  await git(workspace.worktreePath, ["add", "-N", "."]).catch(() => undefined);
  const diff = await git(workspace.worktreePath, ["diff", "--binary", workspace.baselineCommit, "--", "."]);
  const changedFiles = await readIsolatedWorkspaceChangedFiles(workspace.worktreePath, workspace.baselineCommit);
  return { diff, changedFiles };
}

export async function applyPatchToIsolatedRepoWorkspace(workspace: IsolatedRepoWorkspace, patch: string): Promise<void> {
  if (patch.trim().length === 0 || patch.includes("(no diff output)")) {
    return;
  }
  await gitApply(workspace.worktreePath, patch);
}

export async function git(cwd: string, args: string[], env: Record<string, string> = {}): Promise<string> {
  const { stdout } = await execFileAsync("git", args, {
    cwd,
    env: { ...process.env, ...env },
    timeout: 120_000,
    maxBuffer: 1024 * 1024 * 16
  });
  return stdout;
}

export function resolveWithin(rootPath: string, relativePath: string): string {
  if (path.isAbsolute(relativePath)) {
    throw new Error(`Path must be relative: ${relativePath}`);
  }
  const resolved = path.resolve(rootPath, relativePath);
  const root = path.resolve(rootPath);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) {
    throw new Error(`Path escapes repository root: ${relativePath}`);
  }
  return resolved;
}

async function initializeTemporaryGitWorkspace(worktreePath: string, branchName: string): Promise<void> {
  await git(worktreePath, ["init", "-b", branchName]).catch(async () => {
    await git(worktreePath, ["init"]);
    await git(worktreePath, ["checkout", "-B", branchName]);
  });
}

async function commitIsolatedWorkspaceBaseline(worktreePath: string, runId: string): Promise<string> {
  await git(worktreePath, ["add", "-A"]);
  await git(worktreePath, ["commit", "--allow-empty", "-m", `agent baseline snapshot for ${runId}`], {
    GIT_AUTHOR_NAME: "Aegis",
    GIT_AUTHOR_EMAIL: "aegis.invalid",
    GIT_COMMITTER_NAME: "Aegis",
    GIT_COMMITTER_EMAIL: "aegis.invalid"
  });
  return (await git(worktreePath, ["rev-parse", "HEAD"])).trim();
}

async function copyNonGitWorkspaceSnapshot(sourceRoot: string, targetRoot: string): Promise<void> {
  const sourceStat = await fs.stat(sourceRoot).catch(() => undefined);
  if (!sourceStat?.isDirectory()) {
    return;
  }

  await fs.cp(sourceRoot, targetRoot, {
    recursive: true,
    dereference: false,
    filter: (source) => {
      const relative = path.relative(sourceRoot, source);
      if (!relative) {
        return true;
      }
      const parts = relative.split(path.sep);
      return !parts.some((part) => part === ".git" || part === "node_modules" || part === ".agent-harness");
    }
  });
}

async function copyGitUntrackedFiles(sourceRoot: string, targetRoot: string): Promise<void> {
  const raw = await git(sourceRoot, ["ls-files", "--others", "--exclude-standard", "-z"]);
  const relativePaths = raw.split("\0").filter(Boolean);
  for (const relativePath of relativePaths) {
    const source = resolveWithin(sourceRoot, relativePath);
    const target = resolveWithin(targetRoot, relativePath);
    const sourceStat = await fs.lstat(source).catch(() => undefined);
    if (!sourceStat) {
      continue;
    }
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.rm(target, { recursive: true, force: true }).catch(() => undefined);
    await fs.cp(source, target, {
      recursive: sourceStat.isDirectory(),
      dereference: false
    });
  }
}

async function linkWorkspaceNodeModules(sourceRoot: string, targetRoot: string): Promise<void> {
  const sourceNodeModules = path.join(sourceRoot, "node_modules");
  const targetNodeModules = path.join(targetRoot, "node_modules");
  try {
    const stat = await fs.lstat(sourceNodeModules);
    if (!stat.isDirectory() && !stat.isSymbolicLink()) {
      return;
    }
  } catch {
    return;
  }

  try {
    await fs.symlink(sourceNodeModules, targetNodeModules, "dir");
  } catch {
    // Workspaces without dependency links can still run language-native checks.
  }
}

async function isGitRepository(repoPath: string): Promise<boolean> {
  try {
    return (await git(repoPath, ["rev-parse", "--is-inside-work-tree"])).trim() === "true";
  } catch {
    return false;
  }
}

async function readIsolatedWorkspaceChangedFiles(worktreePath: string, baselineCommit: string): Promise<IsolatedRepoChangedFile[]> {
  const status = await git(worktreePath, ["diff", "--name-status", "-z", baselineCommit, "--", "."]);
  const changedFiles: IsolatedRepoChangedFile[] = [];
  const entries = status.split("\0").filter(Boolean);
  for (let index = 0; index < entries.length;) {
    const statusCode = entries[index++] ?? "";
    const oldPath = statusCode.startsWith("R") || statusCode.startsWith("C") ? entries[index++] : undefined;
    const filePath = entries[index++] ?? oldPath;
    if (statusCode.startsWith("D")) {
      continue;
    }
    if (!filePath) {
      continue;
    }
    const targetPath = resolveWithin(worktreePath, filePath);
    const content = await fs.readFile(targetPath).catch(() => undefined);
    if (content) {
      changedFiles.push(
        isProbablyTextBuffer(content)
          ? { path: filePath, content: content.toString("utf8"), encoding: "utf8" }
          : { path: filePath, contentBase64: content.toString("base64"), encoding: "base64" }
      );
    }
  }
  return changedFiles;
}

function isProbablyTextBuffer(content: Buffer): boolean {
  if (content.includes(0)) {
    return false;
  }
  const decoded = content.toString("utf8");
  return Buffer.from(decoded, "utf8").equals(content);
}

async function cleanupBranchWorktree(repoPath: string, worktreePath: string): Promise<void> {
  await git(repoPath, ["worktree", "remove", "--force", worktreePath]).catch(() => undefined);
  await git(repoPath, ["worktree", "prune"]).catch(() => undefined);
  await fs.rm(worktreePath, { recursive: true, force: true }).catch(() => undefined);
}

async function gitApply(cwd: string, patch: string): Promise<void> {
  const child = await import("node:child_process");
  await new Promise<void>((resolve, reject) => {
    const childProcess = child.spawn("git", ["apply", "--whitespace=nowarn", "-"], { cwd, stdio: ["pipe", "pipe", "pipe"] });
    let stderr = "";
    childProcess.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    childProcess.on("error", reject);
    childProcess.on("close", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(stderr.trim() || `git apply exited with ${code}`));
      }
    });
    childProcess.stdin.end(patch);
  });
}
