import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { RunRecord } from "../src/shared/types";
import { WorkspaceManager } from "../src/workspace";

async function createRun(): Promise<{ baseDir: string; run: RunRecord }> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-workspace-"));
  const workspacePath = path.join(baseDir, "workspace");
  await fs.mkdir(workspacePath, { recursive: true });

  const timestamp = new Date().toISOString();
  return {
    baseDir,
    run: {
      id: "run_workspace_containment",
      workflowTemplateId: "research-memo",
      workerProvider: "codex",
      workerModel: "test-model",
      status: "running",
      currentStage: "plan",
      goal: "Exercise workspace path containment.",
      workspacePath,
      repoPath: path.join(baseDir, "repo"),
      verifierCommand: ["node", "-e", "process.exit(0)"],
      requestExternalWrite: false,
      repairCount: 0,
      displayName: "workspace containment",
      createdAt: timestamp,
      updatedAt: timestamp
    }
  };
}

test("workspace rejects sibling-prefix artifact reads and writes", async (t) => {
  const { baseDir, run } = await createRun();
  t.after(async () => {
    await fs.rm(baseDir, { recursive: true, force: true });
  });

  const workspace = new WorkspaceManager();
  const siblingPath = path.join(baseDir, "workspace-sibling");
  await fs.mkdir(siblingPath);
  await fs.writeFile(path.join(siblingPath, "outside.md"), "outside", "utf8");

  await assert.rejects(
    workspace.writeArtifact(run, "../workspace-sibling/write.md", "escaped"),
    /Artifact path escapes workspace/
  );
  await assert.rejects(
    workspace.readArtifact(run, "../workspace-sibling/outside.md"),
    /Artifact path escapes workspace/
  );
  await assert.rejects(fs.access(path.join(siblingPath, "write.md")));
});

test("workspace writes nested artifacts inside the workspace", async (t) => {
  const { baseDir, run } = await createRun();
  t.after(async () => {
    await fs.rm(baseDir, { recursive: true, force: true });
  });

  const workspace = new WorkspaceManager();

  await workspace.writeArtifact(run, "work/output.md", "inside");

  assert.equal(await workspace.readArtifact(run, "work/output.md"), "inside");
  assert.deepEqual(await workspace.listArtifacts(run), ["manifest.json", "work/output.md"]);
});

test("workspace rejects artifact access through symlinks", async (t) => {
  const { baseDir, run } = await createRun();
  t.after(async () => {
    await fs.rm(baseDir, { recursive: true, force: true });
  });

  const workspace = new WorkspaceManager();
  const outsidePath = path.join(baseDir, "outside");
  await fs.mkdir(outsidePath);
  await fs.writeFile(path.join(outsidePath, "secret.md"), "secret", "utf8");
  await fs.symlink(outsidePath, path.join(run.workspacePath, "linked-outside"), "dir");
  await fs.symlink(path.join(outsidePath, "secret.md"), path.join(run.workspacePath, "secret-link.md"));

  await assert.rejects(
    workspace.writeArtifact(run, "linked-outside/write.md", "escaped"),
    /Artifact path escapes workspace through symlink/
  );
  await assert.rejects(
    workspace.readArtifact(run, "secret-link.md"),
    /Artifact path escapes workspace/
  );
  await assert.rejects(fs.access(path.join(outsidePath, "write.md")));
});

test("workspace artifact listing skips symlink entries", async (t) => {
  const { baseDir, run } = await createRun();
  t.after(async () => {
    await fs.rm(baseDir, { recursive: true, force: true });
  });

  const workspace = new WorkspaceManager();
  const outsidePath = path.join(baseDir, "outside");
  await fs.mkdir(outsidePath);
  await fs.writeFile(path.join(outsidePath, "secret.md"), "secret", "utf8");
  await fs.writeFile(path.join(run.workspacePath, "actual.md"), "inside", "utf8");
  await fs.symlink(outsidePath, path.join(run.workspacePath, "linked-outside"), "dir");
  await fs.symlink(path.join(outsidePath, "secret.md"), path.join(run.workspacePath, "secret-link.md"));

  assert.deepEqual(await workspace.listArtifacts(run), ["actual.md"]);
});

test("workspace artifact listing skips source worktree internals", async (t) => {
  const { baseDir, run } = await createRun();
  t.after(async () => {
    await fs.rm(baseDir, { recursive: true, force: true });
  });

  const workspace = new WorkspaceManager();
  await fs.mkdir(path.join(run.workspacePath, "repo-worktree", ".github"), { recursive: true });
  await fs.mkdir(path.join(run.workspacePath, "repo-worktree", "node_modules", "pkg"), { recursive: true });
  await fs.mkdir(path.join(run.workspacePath, "final"), { recursive: true });
  await fs.writeFile(path.join(run.workspacePath, "repo-worktree", ".git"), "gitdir: ../.git/worktrees/run\n", "utf8");
  await fs.writeFile(path.join(run.workspacePath, "repo-worktree", "README.md"), "source checkout", "utf8");
  await fs.writeFile(path.join(run.workspacePath, "repo-worktree", ".github", "ci.yml"), "name: ci\n", "utf8");
  await fs.writeFile(path.join(run.workspacePath, "repo-worktree", "node_modules", "pkg", "index.js"), "", "utf8");
  await fs.writeFile(path.join(run.workspacePath, "final", "summary.md"), "summary", "utf8");

  assert.deepEqual(await workspace.listArtifacts(run), ["final/summary.md"]);
});
