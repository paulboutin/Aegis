import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import { promisify } from "node:util";

import type { RunRecord } from "../shared/types";
import type { ToolRuntime } from "../task-runtime";
import {
  applyPatchToIsolatedRepoWorkspace,
  captureIsolatedRepoChanges,
  git,
  prepareIsolatedRepoWorkspace,
  type IsolatedRepoChangedFile,
  type IsolatedRepoWorkspace
} from "./isolated-repo-workspace";

const execFileAsync = promisify(execFile);

export interface RepoWorktreeSessionCloseResult {
  removed: boolean;
  preserved: boolean;
  reason: string;
  changedFiles: string[];
}

export interface RepoWorktreeSessionExecOptions {
  env?: Record<string, string>;
  timeoutMs?: number;
  maxBufferBytes?: number;
}

export interface RepoWorktreeSessionExecResult {
  stdout: string;
  stderr: string;
}

export interface RepoWorktreeSessionArtifactOptions {
  metadataArtifact?: string;
  summaryArtifact?: string;
  diffArtifact?: string;
  summaryText?: string;
  emptyChangedFilesText?: string;
  metadata?: Record<string, unknown>;
}

export interface RepoWorktreeSessionArtifacts {
  diff: string;
  changedFiles: IsolatedRepoChangedFile[];
}

export interface RepoWorktreeSession {
  readonly branchName: string;
  readonly worktreePath: string;
  readonly baselineCommit: string;
  readonly sourceMode: IsolatedRepoWorkspace["sourceMode"];
  readonly sourceIsGitRepository: boolean;
  readonly snapshot: IsolatedRepoWorkspace;
  exec(command: string[], options?: RepoWorktreeSessionExecOptions): Promise<RepoWorktreeSessionExecResult>;
  applyPatch(patch: string): Promise<void>;
  captureChanges(): Promise<RepoWorktreeSessionArtifacts>;
  writeArtifacts(tools: ToolRuntime, options?: RepoWorktreeSessionArtifactOptions): Promise<RepoWorktreeSessionArtifacts>;
  close(options?: { preserve?: boolean; reason?: string }): Promise<RepoWorktreeSessionCloseResult>;
}

export async function createRepoWorktreeSession(run: RunRecord, options: { worktreePath?: string } = {}): Promise<RepoWorktreeSession> {
  const snapshot = await prepareIsolatedRepoWorkspace(run, options.worktreePath);
  return new DefaultRepoWorktreeSession(run.repoPath, snapshot);
}

class DefaultRepoWorktreeSession implements RepoWorktreeSession {
  public constructor(
    private readonly repoPath: string,
    public readonly snapshot: IsolatedRepoWorkspace
  ) {}

  public get branchName(): string {
    return this.snapshot.branchName;
  }

  public get worktreePath(): string {
    return this.snapshot.worktreePath;
  }

  public get baselineCommit(): string {
    return this.snapshot.baselineCommit;
  }

  public get sourceMode(): IsolatedRepoWorkspace["sourceMode"] {
    return this.snapshot.sourceMode;
  }

  public get sourceIsGitRepository(): boolean {
    return this.snapshot.sourceIsGitRepository;
  }

  public async exec(command: string[], options: RepoWorktreeSessionExecOptions = {}): Promise<RepoWorktreeSessionExecResult> {
    if (command.length === 0) {
      throw new Error("Repo worktree session command cannot be empty.");
    }
    const [executable, ...args] = command;
    const result = await execFileAsync(executable, args, {
      cwd: this.worktreePath,
      env: { ...process.env, ...options.env },
      timeout: options.timeoutMs ?? 120_000,
      maxBuffer: options.maxBufferBytes ?? 1024 * 1024 * 16
    });
    return {
      stdout: result.stdout,
      stderr: result.stderr
    };
  }

  public async applyPatch(patch: string): Promise<void> {
    await applyPatchToIsolatedRepoWorkspace(this.snapshot, patch);
  }

  public async captureChanges(): Promise<RepoWorktreeSessionArtifacts> {
    return captureIsolatedRepoChanges(this.snapshot);
  }

  public async writeArtifacts(tools: ToolRuntime, options: RepoWorktreeSessionArtifactOptions = {}): Promise<RepoWorktreeSessionArtifacts> {
    const artifacts = await this.captureChanges();
    const changedFilePaths = artifacts.changedFiles.map((file) => file.path);
    await tools.writeWorkspaceArtifact(
      options.metadataArtifact ?? "work/branch-worktree.json",
      `${JSON.stringify(
        {
          branchName: this.branchName,
          worktreePath: this.worktreePath,
          baselineCommit: this.baselineCommit,
          sourceMode: this.sourceMode,
          sourceIsGitRepository: this.sourceIsGitRepository,
          changedFiles: changedFilePaths,
          ...(options.metadata ?? {})
        },
        null,
        2
      )}\n`
    );
    await tools.writeWorkspaceArtifact(
      options.summaryArtifact ?? "work/branch-summary.md",
      [
        "# Branch Worker Summary",
        "",
        options.summaryText?.trim() || "Branch-backed worker finished without a final text response.",
        "",
        "## Branch",
        `- ${this.branchName}`,
        `- source: ${this.sourceIsGitRepository ? "git worktree" : "temporary workspace git baseline"}`,
        `- baseline: ${this.baselineCommit}`,
        "",
        "## Changed Files",
        ...(changedFilePaths.length > 0 ? changedFilePaths.map((file) => `- ${file}`) : [`- ${options.emptyChangedFilesText ?? "No branch changes were detected."}`])
      ].join("\n")
    );
    await tools.writeWorkspaceArtifact(options.diffArtifact ?? "work/branch-diff.patch", `${artifacts.diff || "(no diff output)"}\n`);
    return artifacts;
  }

  public async close(options: { preserve?: boolean; reason?: string } = {}): Promise<RepoWorktreeSessionCloseResult> {
    const artifacts = await this.captureChanges().catch((): RepoWorktreeSessionArtifacts => ({ diff: "", changedFiles: [] }));
    const changedFiles = artifacts.changedFiles.map((file) => file.path);
    const hasDiff = artifacts.diff.trim().length > 0;
    const preserve = options.preserve ?? hasDiff;
    if (preserve) {
      return {
        removed: false,
        preserved: true,
        reason: options.reason ?? (hasDiff ? "worktree has uncommitted changes" : "preserve requested"),
        changedFiles
      };
    }

    if (this.sourceIsGitRepository) {
      await git(this.repoPath, ["worktree", "remove", "--force", this.worktreePath]).catch(() => undefined);
      await git(this.repoPath, ["worktree", "prune"]).catch(() => undefined);
    }
    await fs.rm(this.worktreePath, { recursive: true, force: true }).catch(() => undefined);
    return {
      removed: true,
      preserved: false,
      reason: options.reason ?? "clean worktree removed",
      changedFiles
    };
  }
}
