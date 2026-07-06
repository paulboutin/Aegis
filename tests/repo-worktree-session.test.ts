import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";

import type { RunRecord } from "../src/shared/types";
import { createRepoWorktreeSession } from "../src/workflows/repo-worktree-session";

const execFileAsync = promisify(execFile);

test("repo worktree session snapshots dirty tracked and untracked git files", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "aegis-repo-session-"));
  const repoPath = path.join(baseDir, "repo");
  const workspacePath = path.join(baseDir, "workspace");
  await fs.mkdir(repoPath, { recursive: true });
  await fs.mkdir(workspacePath, { recursive: true });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n", "utf8");
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["add", "README.md"], { cwd: repoPath });
  await gitCommit(repoPath, "initial");
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n\nDirty baseline.\n", "utf8");
  await fs.writeFile(path.join(repoPath, "new-file.txt"), "untracked baseline\n", "utf8");

  try {
    const session = await createRepoWorktreeSession(runRecord({ repoPath, workspacePath, id: "run_git_session" }));
    assert.equal(session.sourceIsGitRepository, true);
    assert.equal(session.sourceMode, "git-worktree");
    assert.match(session.branchName, /run_git_session/);
    assert.match(await fs.readFile(path.join(session.worktreePath, "README.md"), "utf8"), /Dirty baseline/);
    assert.equal(await fs.readFile(path.join(session.worktreePath, "new-file.txt"), "utf8"), "untracked baseline\n");

    await fs.writeFile(path.join(session.worktreePath, "README.md"), "# Original\n\nDirty baseline.\n\nSession edit.\n", "utf8");
    const changes = await session.captureChanges();
    assert.deepEqual(changes.changedFiles.map((file) => file.path), ["README.md"]);
    assert.match(changes.diff, /Session edit/);

    const closeResult = await session.close();
    assert.equal(closeResult.preserved, true);
    assert.equal(closeResult.removed, false);
    assert.deepEqual(closeResult.changedFiles, ["README.md"]);
    assert.equal(await fs.stat(session.worktreePath).then(() => true), true);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("repo worktree session removes clean non-git temporary workspaces", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "aegis-repo-session-"));
  const repoPath = path.join(baseDir, "plain");
  const workspacePath = path.join(baseDir, "workspace");
  await fs.mkdir(repoPath, { recursive: true });
  await fs.mkdir(workspacePath, { recursive: true });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Plain\n", "utf8");

  try {
    const session = await createRepoWorktreeSession(runRecord({ repoPath, workspacePath, id: "run_plain_session" }));
    assert.equal(session.sourceIsGitRepository, false);
    assert.equal(session.sourceMode, "copied-workdir");
    assert.equal(await fs.readFile(path.join(session.worktreePath, "README.md"), "utf8"), "# Plain\n");

    const execResult = await session.exec(["node", "-e", "process.stdout.write(require('fs').readFileSync('README.md', 'utf8'))"]);
    assert.equal(execResult.stdout, "# Plain\n");
    const closeResult = await session.close();
    assert.equal(closeResult.removed, true);
    assert.equal(closeResult.preserved, false);
    assert.deepEqual(closeResult.changedFiles, []);
    assert.equal(await fs.stat(session.worktreePath).then(() => true).catch(() => false), false);
    assert.equal(await fs.stat(path.join(repoPath, ".git")).then(() => true).catch(() => false), false);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("repo worktree session preserves deletion-only dirty worktrees on close", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "aegis-repo-session-"));
  const repoPath = path.join(baseDir, "plain");
  const workspacePath = path.join(baseDir, "workspace");
  await fs.mkdir(repoPath, { recursive: true });
  await fs.mkdir(workspacePath, { recursive: true });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Plain\n", "utf8");

  try {
    const session = await createRepoWorktreeSession(runRecord({ repoPath, workspacePath, id: "run_delete_session" }));
    await fs.rm(path.join(session.worktreePath, "README.md"));
    const changes = await session.captureChanges();
    assert.match(changes.diff, /deleted file mode/);
    assert.deepEqual(changes.changedFiles, []);

    const closeResult = await session.close();
    assert.equal(closeResult.preserved, true);
    assert.equal(closeResult.removed, false);
    assert.deepEqual(closeResult.changedFiles, []);
    assert.equal(await fs.stat(session.worktreePath).then(() => true), true);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

function runRecord(input: { id: string; repoPath: string; workspacePath: string }): RunRecord {
  return {
    id: input.id,
    repoPath: input.repoPath,
    workspacePath: input.workspacePath
  } as RunRecord;
}

async function gitCommit(repoPath: string, message: string): Promise<void> {
  await execFileAsync("git", ["commit", "-m", message], {
    cwd: repoPath,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.invalid",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.invalid"
    }
  });
}
