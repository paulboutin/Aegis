import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import { makeId } from "../shared/id";
import { nowIso } from "../shared/time";
import type {
  CoordinatorAction,
  CoordinatorActionPlan,
  CoordinatorGitOperationRecord,
  CoordinatorGitStatusSnapshot,
  CoordinatorMessageContext,
  CoordinatorPlannedGitAction
} from "../shared/types";

const execFileAsync = promisify(execFile);
const COORDINATOR_STALE_GIT_LOCK_MS = 2 * 60 * 1000;

function sha256Text(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function resolveCoordinatorActionRepoPath(repoPath: string | undefined, context: CoordinatorMessageContext): string {
  const resolved = repoPath ?? context.requestedRepoPath ?? context.activeRun?.repoPath;
  if (!resolved) {
    throw new Error("Git coordinator actions require repoPath when there is no active run.");
  }

  return path.resolve(resolved);
}

export function coordinatorActionPlanHasPriorGitRemoteAdd(
  actionPlan: CoordinatorActionPlan,
  actionIndex: number,
  repoPath: string,
  remote: string,
  context: CoordinatorMessageContext
): boolean {
  return actionPlan.actions.slice(0, actionIndex).some((action) => {
    if (action.type !== "git-remote-add" || action.remote !== remote) {
      return false;
    }
    try {
      return resolveCoordinatorActionRepoPath(action.repoPath, context) === repoPath;
    } catch {
      return false;
    }
  });
}

export function coordinatorActionPlanHasPriorGitInit(
  actionPlan: CoordinatorActionPlan,
  actionIndex: number,
  repoPath: string,
  context: CoordinatorMessageContext
): boolean {
  return actionPlan.actions.slice(0, actionIndex).some((action) => {
    if (action.type !== "git-init") {
      return false;
    }
    try {
      return resolveCoordinatorActionRepoPath(action.repoPath, context) === repoPath;
    } catch {
      return false;
    }
  });
}

export function coordinatorActionPlanPriorGitBranch(
  actionPlan: CoordinatorActionPlan,
  actionIndex: number,
  repoPath: string,
  context: CoordinatorMessageContext
): string | undefined {
  for (const action of actionPlan.actions.slice(0, actionIndex).reverse()) {
    if (action.type !== "git-branch" && action.type !== "git-init") {
      continue;
    }
    try {
      if (resolveCoordinatorActionRepoPath(action.repoPath, context) !== repoPath) {
        continue;
      }
    } catch {
      continue;
    }
    if (action.type === "git-branch" && action.branch) {
      return action.branch;
    }
    if (action.type === "git-init" && action.initialBranch) {
      return action.initialBranch;
    }
  }
  return undefined;
}

export async function readCoordinatorGitStatus(repoPath: string): Promise<CoordinatorGitStatusSnapshot> {
  const [root, branch, head, status] = await Promise.all([
    runGit(repoPath, ["rev-parse", "--show-toplevel"]),
    runGit(repoPath, ["branch", "--show-current"]),
    runGit(repoPath, ["rev-parse", "--short", "HEAD"]).catch(() => ""),
    runGit(repoPath, ["status", "--short", "--branch"])
  ]);
  const changedFiles = status
    .split("\n")
    .filter((line) => line.trim().length > 0 && !line.startsWith("##"))
    .map((line) => ({
      status: line.slice(0, 2).trim() || line.slice(0, 2),
      path: line.slice(3).trim()
    }));

  return {
    repoPath,
    gitRoot: root.trim(),
    branch: branch.trim() || "detached",
    head: head.trim(),
    clean: changedFiles.length === 0,
    rawStatus: status,
    changedFiles
  };
}

export async function readCoordinatorGitBranches(repoPath: string): Promise<{
  repoPath: string;
  gitRoot: string;
  current: string;
  local: string[];
  remote: string[];
}> {
  const [status, local, remote] = await Promise.all([
    readCoordinatorGitStatus(repoPath),
    runGit(repoPath, ["branch", "--format=%(refname:short)"]),
    runGit(repoPath, ["branch", "-r", "--format=%(refname:short)"])
  ]);
  return {
    repoPath,
    gitRoot: status.gitRoot,
    current: status.branch,
    local: local.split("\n").map((line) => line.trim()).filter(Boolean),
    remote: remote.split("\n").map((line) => line.trim()).filter((line) => line.length > 0 && !line.endsWith("/HEAD"))
  };
}

export async function readCoordinatorGitRemotes(repoPath: string): Promise<{
  repoPath: string;
  gitRoot: string;
  remotes: Array<{ name: string; url: string; direction: "fetch" | "push" }>;
}> {
  const [status, output] = await Promise.all([
    readCoordinatorGitStatus(repoPath),
    runGit(repoPath, ["remote", "-v"])
  ]);
  const remotes = output
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      const match = line.match(/^(\S+)\s+(\S+)\s+\((fetch|push)\)$/);
      if (!match) {
        return [];
      }
      return [{ name: match[1], url: match[2], direction: match[3] as "fetch" | "push" }];
    });
  return {
    repoPath,
    gitRoot: status.gitRoot,
    remotes
  };
}

export async function readCoordinatorGitPlan(
  repoPath: string,
  options: { actions?: Array<Record<string, unknown>> | CoordinatorPlannedGitAction[]; maxBytes: number }
): Promise<{
  repoPath: string;
  gitRoot: string;
  currentStatus: CoordinatorGitStatusSnapshot;
  plannedActions: CoordinatorPlannedGitAction[];
  predictedOperations: string[];
  statusHash: string;
  diffHash: string;
  planHash: string;
  wouldCommitFiles: string[];
  pushTargets: Array<{ remote: string; branch: string; setUpstream: boolean; remoteExists: boolean; upstream?: string }>;
  existingPullRequests: Array<{ head: string; base?: string; url?: string; title?: string; number?: number; isDraft?: boolean }>;
  diff: Awaited<ReturnType<typeof readCoordinatorGitDiff>>;
  preconditions: {
    statusHash: string;
    diffHash: string;
    planHash: string;
  };
}> {
  const plannedActions = normalizeCoordinatorPlannedGitActions(options.actions ?? []);
  const [status, diff, fullUnstagedDiff, fullStagedDiff] = await Promise.all([
    readCoordinatorGitStatus(repoPath),
    readCoordinatorGitDiff(repoPath, { maxBytes: options.maxBytes }),
    runGit(repoPath, ["diff"]),
    runGit(repoPath, ["diff", "--cached"])
  ]);
  const statusHash = sha256Text(status.rawStatus);
  const diffHash = sha256Text(JSON.stringify({
    staged: fullStagedDiff,
    unstaged: fullUnstagedDiff
  }));
  const wouldCommitFiles = Array.from(new Set(plannedActions.flatMap((action) => {
    if (action.type !== "git-commit") {
      return [];
    }
    return action.includeAll ? status.changedFiles.map((file) => file.path) : action.paths ?? [];
  }))).sort();
  const pushTargets: Array<{ remote: string; branch: string; setUpstream: boolean; remoteExists: boolean; upstream?: string }> = [];
  const existingPullRequests: Array<{ head: string; base?: string; url?: string; title?: string; number?: number; isDraft?: boolean }> = [];
  const predictedOperations: string[] = [];

  for (const action of plannedActions) {
    if (action.type === "git-init") {
      predictedOperations.push(`initialize git repository${action.initialBranch ? ` with initial branch ${action.initialBranch}` : ""}`);
      continue;
    }
    if (action.type === "git-remote-add") {
      predictedOperations.push(`add remote ${action.remote}`);
      continue;
    }
    if (action.type === "git-commit") {
      const files = action.includeAll ? wouldCommitFiles : action.paths ?? [];
      predictedOperations.push(`commit ${files.length} file(s) on ${status.branch}`);
      continue;
    }
    if (action.type === "git-branch") {
      if (action.mode === "rename-current") {
        predictedOperations.push(`rename current branch ${status.branch} to ${action.branch}`);
        continue;
      }
      const exists = await localGitBranchExists(repoPath, action.branch);
      predictedOperations.push(`${exists ? "checkout" : "create"} branch ${action.branch}${action.startPoint ? ` from ${action.startPoint}` : ""}`);
      continue;
    }
    if (action.type === "git-push") {
      const remote = action.remote ?? "origin";
      const branch = action.branch ?? status.branch;
      const [remoteExists, upstream] = await Promise.all([
        gitRemoteExists(repoPath, remote),
        readGitUpstream(repoPath, branch)
      ]);
      pushTargets.push({
        remote,
        branch,
        setUpstream: action.setUpstream ?? false,
        remoteExists,
        upstream
      });
      predictedOperations.push(`push ${branch} to ${remote}${action.setUpstream ? " with upstream" : ""}`);
      continue;
    }
    if (action.type === "git-pr-create") {
      const head = action.head ?? status.branch;
      const base = action.base;
      const existingPr = await findExistingOpenCoordinatorGitPr(repoPath, { head, base });
      if (existingPr) {
        existingPullRequests.push({
          head,
          base: existingPr.base ?? base,
          url: existingPr.url,
          title: existingPr.title,
          number: existingPr.number,
          isDraft: existingPr.isDraft
        });
      }
      predictedOperations.push(existingPr ? `reuse open PR for ${head}` : `create PR from ${head}${base ? ` into ${base}` : ""}`);
    }
  }

  const planHash = sha256Text(JSON.stringify({
    gitRoot: status.gitRoot,
    branch: status.branch,
    head: status.head,
    statusHash,
    diffHash,
    plannedActions: plannedActions.map(coordinatorPlannedGitActionHashInput)
  }));

  return {
    repoPath: status.gitRoot || repoPath,
    gitRoot: status.gitRoot,
    currentStatus: status,
    plannedActions,
    predictedOperations,
    statusHash,
    diffHash,
    planHash,
    wouldCommitFiles,
    pushTargets,
    existingPullRequests,
    diff,
    preconditions: {
      statusHash,
      diffHash,
      planHash
    }
  };
}

function coordinatorPlannedGitActionHashInput(action: CoordinatorPlannedGitAction): CoordinatorPlannedGitAction {
  const hashInput = { ...action };
  delete hashInput.preconditionPlanHash;
  delete hashInput.preconditionStatusHash;
  delete hashInput.preconditionDiffHash;
  return hashInput;
}

export async function executeCoordinatorGitPlan(
  repoPath: string,
  action: Extract<CoordinatorAction, { type: "git-plan" }>,
  actionId: string | undefined
): Promise<CoordinatorGitOperationRecord> {
  const plan = await readCoordinatorGitPlan(repoPath, {
    actions: action.actions,
    maxBytes: 12000
  });
  return {
    id: makeId("gitop"),
    actionId,
    actionType: "git-plan",
    status: "completed",
    repoPath: plan.repoPath,
    branch: plan.currentStatus.branch,
    planHash: plan.planHash,
    statusHash: plan.statusHash,
    diffHash: plan.diffHash,
    plannedActions: plan.plannedActions,
    planSummary: plan.predictedOperations.join("; ") || "No git mutations planned.",
    wouldCommitFiles: plan.wouldCommitFiles,
    beforeStatus: plan.currentStatus,
    afterStatus: plan.currentStatus,
    output: JSON.stringify({
      planHash: plan.planHash,
      statusHash: plan.statusHash,
      diffHash: plan.diffHash,
      predictedOperations: plan.predictedOperations,
      wouldCommitFiles: plan.wouldCommitFiles,
      pushTargets: plan.pushTargets,
      existingPullRequests: plan.existingPullRequests
    }, null, 2),
    createdAt: nowIso()
  };
}

export async function validateCoordinatorGitInitAction(
  repoPath: string,
  action: Extract<CoordinatorAction, { type: "git-init" }>
): Promise<void> {
  const stat = await fs.stat(repoPath);
  if (!stat.isDirectory()) {
    throw new Error(`Git init target is not a directory: ${repoPath}`);
  }
  if (action.initialBranch) {
    await runGit(repoPath, ["check-ref-format", "--branch", action.initialBranch]);
  }
  const existingStatus = await readCoordinatorGitStatus(repoPath).catch(() => undefined);
  if (existingStatus) {
    throw new Error(`Git repository already exists at ${existingStatus.gitRoot}.`);
  }
}

export async function validateCoordinatorGitCloneAction(
  repoPath: string,
  action: Extract<CoordinatorAction, { type: "git-clone" }>
): Promise<void> {
  if (action.url.trim().length === 0) {
    throw new Error("Git clone URL is required.");
  }
  if (action.branch) {
    await runGit(path.dirname(path.resolve(repoPath)), ["check-ref-format", "--branch", action.branch]);
  }
  const targetPath = path.resolve(repoPath);
  const parentPath = path.dirname(targetPath);
  const parent = await fs.stat(parentPath);
  if (!parent.isDirectory()) {
    throw new Error(`Git clone parent is not a directory: ${parentPath}`);
  }
  const existing = await fs.stat(targetPath).catch(() => undefined);
  if (!existing) {
    return;
  }
  if (!existing.isDirectory()) {
    throw new Error(`Git clone target is not a directory: ${targetPath}`);
  }
  const existingStatus = await readCoordinatorGitStatus(targetPath).catch(() => undefined);
  if (existingStatus) {
    throw new Error(`Git repository already exists at ${existingStatus.gitRoot}.`);
  }
  const entries = await fs.readdir(targetPath);
  if (entries.length > 0) {
    throw new Error(
      `Git clone target is not empty: ${targetPath}. For an existing project folder, use git-init, git-remote-add, git-commit, and git-push instead.`
    );
  }
}

export async function executeCoordinatorGitClone(
  repoPath: string,
  action: Extract<CoordinatorAction, { type: "git-clone" }>,
  actionId: string | undefined
): Promise<CoordinatorGitOperationRecord & { remoteUrl: string; afterStatus: CoordinatorGitStatusSnapshot }> {
  await validateCoordinatorGitCloneAction(repoPath, action);
  const targetPath = path.resolve(repoPath);
  const parentPath = path.dirname(targetPath);
  const args = ["clone"];
  if (action.branch) {
    args.push("--branch", action.branch);
  }
  args.push(action.url, targetPath);
  const output = await runGit(parentPath, args);
  const afterStatus = await readCoordinatorGitStatus(targetPath);
  return {
    id: makeId("gitop"),
    actionId,
    actionType: "git-clone",
    status: "completed",
    repoPath: afterStatus.gitRoot || targetPath,
    branch: afterStatus.branch,
    remote: "origin",
    remoteUrl: action.url,
    afterStatus,
    output,
    createdAt: nowIso()
  };
}

export async function executeCoordinatorGitInit(
  repoPath: string,
  action: Extract<CoordinatorAction, { type: "git-init" }>,
  actionId: string | undefined
): Promise<CoordinatorGitOperationRecord & { afterStatus: CoordinatorGitStatusSnapshot }> {
  await validateCoordinatorGitInitAction(repoPath, action);
  const args = action.initialBranch ? ["init", "-b", action.initialBranch] : ["init"];
  const output = await runGit(repoPath, args);
  const afterStatus = await readCoordinatorGitStatus(repoPath);
  return {
    id: makeId("gitop"),
    actionId,
    actionType: "git-init",
    status: "completed",
    repoPath: afterStatus.gitRoot || repoPath,
    branch: afterStatus.branch,
    initialBranch: action.initialBranch,
    afterStatus,
    output,
    createdAt: nowIso()
  };
}

export async function validateCoordinatorGitRemoteAddAction(
  repoPath: string,
  action: Extract<CoordinatorAction, { type: "git-remote-add" }>
): Promise<void> {
  await readCoordinatorGitStatus(repoPath);
  if (action.remote.trim().length === 0) {
    throw new Error("Git remote name is required.");
  }
  if (action.url.trim().length === 0) {
    throw new Error("Git remote URL is required.");
  }
  if (await gitRemoteExists(repoPath, action.remote)) {
    throw new Error(`Git remote already exists: ${action.remote}`);
  }
}

export async function executeCoordinatorGitRemoteAdd(
  repoPath: string,
  action: Extract<CoordinatorAction, { type: "git-remote-add" }>,
  actionId: string | undefined
): Promise<CoordinatorGitOperationRecord & { remote: string; remoteUrl: string; afterStatus: CoordinatorGitStatusSnapshot }> {
  const beforeStatus = await readCoordinatorGitStatus(repoPath);
  await assertCoordinatorGitPreconditions(repoPath, action);
  await validateCoordinatorGitRemoteAddAction(repoPath, action);
  const output = await runGit(repoPath, ["remote", "add", action.remote, action.url]);
  const afterStatus = await readCoordinatorGitStatus(repoPath);
  return {
    id: makeId("gitop"),
    actionId,
    actionType: "git-remote-add",
    status: "completed",
    repoPath: beforeStatus.gitRoot || repoPath,
    branch: afterStatus.branch,
    remote: action.remote,
    remoteUrl: action.url,
    beforeStatus,
    afterStatus,
    output,
    createdAt: nowIso()
  };
}

export async function executeCoordinatorGitCommit(
  repoPath: string,
  action: Extract<CoordinatorAction, { type: "git-commit" }>,
  actionId: string | undefined
): Promise<CoordinatorGitOperationRecord & { branch: string; commit: string; committedFiles: string[]; afterStatus: CoordinatorGitStatusSnapshot }> {
  const beforeStatus = await readCoordinatorGitStatus(repoPath);
  await assertCoordinatorGitPreconditions(repoPath, action);
  if (action.includeAll) {
    await runGit(repoPath, ["add", "-A"]);
  } else {
    await runGit(repoPath, ["add", "--", ...action.paths]);
  }

  const stagedNameStatus = await runGit(repoPath, ["diff", "--cached", "--name-only"]);
  const committedFiles = stagedNameStatus.split("\n").map((line) => line.trim()).filter(Boolean);
  if (committedFiles.length === 0) {
    throw new Error("No staged changes are available to commit.");
  }

  const output = await runGit(repoPath, ["commit", "-m", action.message]);
  const afterStatus = await readCoordinatorGitStatus(repoPath);
  const commit = (await runGit(repoPath, ["rev-parse", "--short", "HEAD"])).trim();
  return {
    id: makeId("gitop"),
    actionId,
    actionType: "git-commit",
    status: "completed",
    repoPath: beforeStatus.gitRoot || repoPath,
    branch: afterStatus.branch,
    commit,
    message: action.message,
    includeAll: action.includeAll,
    paths: action.paths,
    committedFiles,
    beforeStatus,
    afterStatus,
    output,
    createdAt: nowIso()
  };
}

export async function validateCoordinatorGitBranchAction(
  repoPath: string,
  action: Extract<CoordinatorAction, { type: "git-branch" }>
): Promise<void> {
  await runGit(repoPath, ["check-ref-format", "--branch", action.branch]);
  if (action.mode === "rename-current") {
    const status = await readCoordinatorGitStatus(repoPath);
    if (status.branch === "detached") {
      throw new Error("Cannot rename a detached git HEAD.");
    }
    return;
  }
  const exists = await localGitBranchExists(repoPath, action.branch);
  if (action.mode === "create" && exists) {
    throw new Error(`Branch already exists: ${action.branch}`);
  }
  if (action.mode === "checkout" && !exists) {
    throw new Error(`Branch does not exist: ${action.branch}`);
  }
}

export async function executeCoordinatorGitBranch(
  repoPath: string,
  action: Extract<CoordinatorAction, { type: "git-branch" }>,
  actionId: string | undefined
): Promise<CoordinatorGitOperationRecord & { branch: string; afterStatus: CoordinatorGitStatusSnapshot }> {
  const beforeStatus = await readCoordinatorGitStatus(repoPath);
  await assertCoordinatorGitPreconditions(repoPath, action);
  await validateCoordinatorGitBranchAction(repoPath, action);
  const alreadyRenamed = action.mode === "rename-current" && beforeStatus.branch === action.branch;
  const args = action.mode === "rename-current"
    ? ["branch", "-M", action.branch]
    : await (async () => {
        const exists = await localGitBranchExists(repoPath, action.branch);
        const branchArgs = exists && action.mode !== "create" ? ["checkout", action.branch] : ["checkout", "-b", action.branch];
        if (!exists && action.startPoint) {
          branchArgs.push(action.startPoint);
        }
        return branchArgs;
      })();
  const output = alreadyRenamed ? `Current branch is already named ${action.branch}.` : await runGit(repoPath, args);
  const afterStatus = await readCoordinatorGitStatus(repoPath);
  return {
    id: makeId("gitop"),
    actionId,
    actionType: "git-branch",
    status: "completed",
    repoPath: beforeStatus.gitRoot || repoPath,
    branch: afterStatus.branch,
    previousBranch: beforeStatus.branch,
    mode: action.mode,
    startPoint: action.startPoint,
    beforeStatus,
    afterStatus,
    output,
    createdAt: nowIso()
  };
}

export async function executeCoordinatorGitPush(
  repoPath: string,
  action: Extract<CoordinatorAction, { type: "git-push" }>,
  actionId: string | undefined
): Promise<CoordinatorGitOperationRecord & { remote: string; branch: string; pushedRef: string; afterStatus: CoordinatorGitStatusSnapshot }> {
  const beforeStatus = await readCoordinatorGitStatus(repoPath);
  await assertCoordinatorGitPreconditions(repoPath, action);
  const remote = action.remote ?? "origin";
  const branch = action.branch ?? beforeStatus.branch;
  const args = ["push"];
  if (action.setUpstream) {
    args.push("-u");
  }
  args.push(remote, branch);
  const output = await runGit(repoPath, args);
  const afterStatus = await readCoordinatorGitStatus(repoPath);
  return {
    id: makeId("gitop"),
    actionId,
    actionType: "git-push",
    status: "completed",
    repoPath: beforeStatus.gitRoot || repoPath,
    remote,
    branch,
    setUpstream: action.setUpstream,
    pushedRef: `${remote}/${branch}`,
    beforeStatus,
    afterStatus,
    output,
    createdAt: nowIso()
  };
}

export async function validateCoordinatorGitPrAction(
  repoPath: string,
  action: Extract<CoordinatorAction, { type: "git-pr-create" }>
): Promise<void> {
  await runGh(repoPath, ["--version"]);
  const status = await readCoordinatorGitStatus(repoPath);
  const remote = action.remote ?? "origin";
  const head = action.head ?? status.branch;
  if (head === "detached") {
    throw new Error("Cannot create a PR from a detached git HEAD without an explicit head branch.");
  }
  await runGit(repoPath, ["remote", "get-url", remote]);
}

export async function executeCoordinatorGitPrCreate(
  repoPath: string,
  action: Extract<CoordinatorAction, { type: "git-pr-create" }>,
  actionId: string | undefined
): Promise<CoordinatorGitOperationRecord & { title: string; afterStatus: CoordinatorGitStatusSnapshot }> {
  const beforeStatus = await readCoordinatorGitStatus(repoPath);
  await assertCoordinatorGitPreconditions(repoPath, action);
  await validateCoordinatorGitPrAction(repoPath, action);
  const head = action.head ?? beforeStatus.branch;
  const existingPr = await findExistingOpenCoordinatorGitPr(repoPath, {
    head,
    base: action.base
  });
  if (existingPr) {
    const afterStatus = await readCoordinatorGitStatus(repoPath);
    return {
      id: makeId("gitop"),
      actionId,
      actionType: "git-pr-create",
      status: "completed",
      repoPath: beforeStatus.gitRoot || repoPath,
      branch: afterStatus.branch,
      remote: action.remote ?? "origin",
      base: existingPr.base ?? action.base,
      head: existingPr.head ?? head,
      title: existingPr.title ?? action.title,
      body: action.body,
      draft: existingPr.isDraft ?? action.draft,
      prUrl: existingPr.url,
      prNumber: existingPr.number,
      prAlreadyExisted: true,
      beforeStatus,
      afterStatus,
      output: `Existing open PR found: ${existingPr.url ?? existingPr.title ?? head}`,
      createdAt: nowIso()
    };
  }
  const args = ["pr", "create", "--title", action.title, "--body", action.body ?? ""];
  if (action.base) {
    args.push("--base", action.base);
  }
  if (head) {
    args.push("--head", head);
  }
  if (action.draft) {
    args.push("--draft");
  }
  const output = await runGh(repoPath, args);
  const afterStatus = await readCoordinatorGitStatus(repoPath);
  const prUrl = output.split(/\s+/).find((item) => /^https?:\/\/\S+\/pull\/\d+/.test(item));
  const parsedPrNumber = prUrl ? Number(prUrl.match(/\/pull\/(\d+)/)?.[1]) : undefined;
  return {
    id: makeId("gitop"),
    actionId,
    actionType: "git-pr-create",
    status: "completed",
    repoPath: beforeStatus.gitRoot || repoPath,
    branch: afterStatus.branch,
    remote: action.remote ?? "origin",
    base: action.base,
    head,
    title: action.title,
    body: action.body,
    draft: action.draft,
    prUrl,
    prNumber: typeof parsedPrNumber === "number" && Number.isFinite(parsedPrNumber) && parsedPrNumber > 0 ? parsedPrNumber : undefined,
    prAlreadyExisted: false,
    beforeStatus,
    afterStatus,
    output,
    createdAt: nowIso()
  };
}

export async function buildFailedCoordinatorGitOperation(
  action: Extract<CoordinatorAction, { type: "git-plan" | "git-clone" | "git-init" | "git-remote-add" | "git-commit" | "git-push" | "git-branch" | "git-pr-create" }>,
  actionId: string | undefined,
  context: CoordinatorMessageContext,
  error: unknown
): Promise<CoordinatorGitOperationRecord> {
  const repoPath = resolveCoordinatorActionRepoPath(action.repoPath, context);
  const beforeStatus = await readCoordinatorGitStatus(repoPath).catch(() => undefined);
  return {
    id: makeId("gitop"),
    actionId,
    actionType: action.type,
    status: "failed",
    repoPath: beforeStatus?.gitRoot ?? repoPath,
    branch: beforeStatus?.branch,
    remote: action.type === "git-clone" ? "origin" : action.type === "git-push" || action.type === "git-pr-create" ? action.remote ?? "origin" : action.type === "git-remote-add" ? action.remote : undefined,
    remoteUrl: action.type === "git-remote-add" || action.type === "git-clone" ? action.url : undefined,
    initialBranch: action.type === "git-init" ? action.initialBranch : undefined,
    message: action.type === "git-commit" ? action.message : undefined,
    includeAll: action.type === "git-commit" ? action.includeAll : undefined,
    paths: action.type === "git-commit" ? action.paths : undefined,
    setUpstream: action.type === "git-push" ? action.setUpstream : undefined,
    mode: action.type === "git-branch" ? action.mode : undefined,
    startPoint: action.type === "git-branch" ? action.startPoint : undefined,
    plannedActions: action.type === "git-plan" ? action.actions : undefined,
    base: action.type === "git-pr-create" ? action.base : undefined,
    head: action.type === "git-pr-create" ? action.head : undefined,
    title: action.type === "git-pr-create" ? action.title : undefined,
    body: action.type === "git-pr-create" ? action.body : undefined,
    draft: action.type === "git-pr-create" ? action.draft : undefined,
    beforeStatus,
    error: error instanceof Error ? error.message : String(error),
    createdAt: nowIso()
  };
}

async function findExistingOpenCoordinatorGitPr(
  repoPath: string,
  options: { head: string; base?: string }
): Promise<{ number?: number; title?: string; url?: string; isDraft?: boolean; head?: string; base?: string } | undefined> {
  const args = [
    "pr",
    "list",
    "--state",
    "open",
    "--head",
    options.head,
    "--json",
    "number,title,url,isDraft,headRefName,baseRefName",
    "--limit",
    "20"
  ];
  if (options.base) {
    args.push("--base", options.base);
  }
  let output = "";
  try {
    output = await runGh(repoPath, args);
  } catch {
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(output);
  } catch {
    return undefined;
  }
  if (!Array.isArray(parsed)) {
    return undefined;
  }
  const match = parsed.find((item) => {
    if (typeof item !== "object" || item === null) {
      return false;
    }
    const record = item as Record<string, unknown>;
    const headMatches = typeof record.headRefName !== "string" || record.headRefName === options.head;
    const baseMatches = !options.base || typeof record.baseRefName !== "string" || record.baseRefName === options.base;
    return headMatches && baseMatches;
  });
  if (typeof match !== "object" || match === null) {
    return undefined;
  }
  const record = match as Record<string, unknown>;
  return {
    number: typeof record.number === "number" && Number.isFinite(record.number) ? record.number : undefined,
    title: typeof record.title === "string" ? record.title : undefined,
    url: typeof record.url === "string" ? record.url : undefined,
    isDraft: typeof record.isDraft === "boolean" ? record.isDraft : undefined,
    head: typeof record.headRefName === "string" ? record.headRefName : undefined,
    base: typeof record.baseRefName === "string" ? record.baseRefName : undefined
  };
}

function normalizeCoordinatorPlannedGitActions(actions: Array<Record<string, unknown>> | CoordinatorPlannedGitAction[]): CoordinatorPlannedGitAction[] {
  return actions.map((action) => normalizeCoordinatorPlannedGitAction(action as Record<string, unknown>));
}

function normalizeCoordinatorPlannedGitAction(action: Record<string, unknown>): CoordinatorPlannedGitAction {
  const type = typeof action.type === "string" ? action.type : undefined;
  const preconditions = {
    ...(typeof action.preconditionPlanHash === "string" && action.preconditionPlanHash.trim().length > 0
      ? { preconditionPlanHash: action.preconditionPlanHash.trim() }
      : {}),
    ...(typeof action.preconditionStatusHash === "string" && action.preconditionStatusHash.trim().length > 0
      ? { preconditionStatusHash: action.preconditionStatusHash.trim() }
      : {}),
    ...(typeof action.preconditionDiffHash === "string" && action.preconditionDiffHash.trim().length > 0
      ? { preconditionDiffHash: action.preconditionDiffHash.trim() }
      : {})
  };
  if (type === "git-clone") {
    const url =
      typeof action.url === "string" && action.url.trim().length > 0
        ? action.url.trim()
        : typeof action.remoteUrl === "string" && action.remoteUrl.trim().length > 0
          ? action.remoteUrl.trim()
          : typeof action.cloneUrl === "string" && action.cloneUrl.trim().length > 0
            ? action.cloneUrl.trim()
            : undefined;
    if (!url) {
      throw new Error("git-plan git-clone actions require url.");
    }
    return {
      type,
      url,
      branch: typeof action.branch === "string" ? action.branch : undefined,
      ...preconditions
    };
  }
  if (type === "git-init") {
    return {
      type,
      initialBranch: typeof action.initialBranch === "string" ? action.initialBranch : undefined,
      ...preconditions
    };
  }
  if (type === "git-remote-add") {
    const remote = typeof action.remote === "string" && action.remote.trim().length > 0 ? action.remote.trim() : "origin";
    const url = typeof action.url === "string" && action.url.trim().length > 0 ? action.url.trim() : undefined;
    if (!url) {
      throw new Error("git-plan git-remote-add actions require url.");
    }
    return {
      type,
      remote,
      url,
      ...preconditions
    };
  }
  if (type === "git-commit") {
    const paths = Array.isArray(action.paths)
      ? action.paths.filter((item): item is string => typeof item === "string")
      : Array.isArray(action.files)
        ? action.files.filter((item): item is string => typeof item === "string")
        : [];
    const message =
      typeof action.message === "string" && action.message.trim().length > 0
        ? action.message
        : typeof action.commitMessage === "string" && action.commitMessage.trim().length > 0
          ? action.commitMessage
          : undefined;
    return {
      type,
      message,
      paths,
      includeAll: action.includeAll === true,
      ...preconditions
    };
  }
  if (type === "git-push") {
    return {
      type,
      remote: typeof action.remote === "string" ? action.remote : undefined,
      branch: typeof action.branch === "string" ? action.branch : undefined,
      setUpstream: action.setUpstream === true,
      ...preconditions
    };
  }
  if (type === "git-branch") {
    const branch = typeof action.branch === "string" && action.branch.trim().length > 0 ? action.branch.trim() : undefined;
    if (!branch) {
      throw new Error("git-plan git-branch actions require branch.");
    }
    const mode = action.mode === "checkout" || action.mode === "create-or-checkout" || action.mode === "rename-current" ? action.mode : "create";
    return {
      type,
      branch,
      mode,
      startPoint: typeof action.startPoint === "string" ? action.startPoint : undefined,
      ...preconditions
    };
  }
  if (type === "git-pr-create") {
    return {
      type,
      remote: typeof action.remote === "string" ? action.remote : undefined,
      base: typeof action.base === "string" ? action.base : undefined,
      head: typeof action.head === "string" ? action.head : undefined,
      title: typeof action.title === "string" ? action.title : undefined,
      body: typeof action.body === "string" ? action.body : undefined,
      draft: action.draft === true,
      ...preconditions
    };
  }
  throw new Error(`Unsupported git plan action type: ${type ?? "unknown"}`);
}

function coordinatorActionToPlannedGitAction(
  action: Extract<CoordinatorAction, { type: "git-clone" | "git-init" | "git-remote-add" | "git-commit" | "git-push" | "git-branch" | "git-pr-create" }>
): CoordinatorPlannedGitAction {
  if (action.type === "git-clone") {
    return {
      type: action.type,
      url: action.url,
      branch: action.branch,
      preconditionPlanHash: action.preconditionPlanHash,
      preconditionStatusHash: action.preconditionStatusHash,
      preconditionDiffHash: action.preconditionDiffHash
    };
  }
  if (action.type === "git-init") {
    return {
      type: action.type,
      initialBranch: action.initialBranch,
      preconditionPlanHash: action.preconditionPlanHash,
      preconditionStatusHash: action.preconditionStatusHash,
      preconditionDiffHash: action.preconditionDiffHash
    };
  }
  if (action.type === "git-remote-add") {
    return {
      type: action.type,
      remote: action.remote,
      url: action.url,
      preconditionPlanHash: action.preconditionPlanHash,
      preconditionStatusHash: action.preconditionStatusHash,
      preconditionDiffHash: action.preconditionDiffHash
    };
  }
  if (action.type === "git-commit") {
    return {
      type: action.type,
      message: action.message,
      paths: action.paths,
      includeAll: action.includeAll,
      preconditionPlanHash: action.preconditionPlanHash,
      preconditionStatusHash: action.preconditionStatusHash,
      preconditionDiffHash: action.preconditionDiffHash
    };
  }
  if (action.type === "git-push") {
    return {
      type: action.type,
      remote: action.remote,
      branch: action.branch,
      setUpstream: action.setUpstream,
      preconditionPlanHash: action.preconditionPlanHash,
      preconditionStatusHash: action.preconditionStatusHash,
      preconditionDiffHash: action.preconditionDiffHash
    };
  }
  if (action.type === "git-branch") {
    return {
      type: action.type,
      branch: action.branch,
      mode: action.mode,
      startPoint: action.startPoint,
      preconditionPlanHash: action.preconditionPlanHash,
      preconditionStatusHash: action.preconditionStatusHash,
      preconditionDiffHash: action.preconditionDiffHash
    };
  }
  return {
    type: action.type,
    remote: action.remote,
    base: action.base,
    head: action.head,
    title: action.title,
    body: action.body,
    draft: action.draft,
    preconditionPlanHash: action.preconditionPlanHash,
    preconditionStatusHash: action.preconditionStatusHash,
    preconditionDiffHash: action.preconditionDiffHash
  };
}

export async function validateCoordinatorGitPreconditions(
  repoPath: string,
  action: Extract<CoordinatorAction, { type: "git-clone" | "git-init" | "git-remote-add" | "git-commit" | "git-push" | "git-branch" | "git-pr-create" }>
): Promise<string[]> {
  const expectedPlanHash = action.preconditionPlanHash;
  const expectedStatusHash = action.preconditionStatusHash;
  const expectedDiffHash = action.preconditionDiffHash;
  if (!expectedPlanHash && !expectedStatusHash && !expectedDiffHash) {
    return [];
  }
  const plan = await readCoordinatorGitPlan(repoPath, {
    actions: [coordinatorActionToPlannedGitAction(action)],
    maxBytes: 12000
  });
  const errors: string[] = [];
  if (expectedPlanHash && expectedPlanHash !== plan.planHash) {
    errors.push(`Git precondition failed: planHash changed from ${expectedPlanHash} to ${plan.planHash}.`);
  }
  if (expectedStatusHash && expectedStatusHash !== plan.statusHash) {
    errors.push(`Git precondition failed: statusHash changed from ${expectedStatusHash} to ${plan.statusHash}.`);
  }
  if (expectedDiffHash && expectedDiffHash !== plan.diffHash) {
    errors.push(`Git precondition failed: diffHash changed from ${expectedDiffHash} to ${plan.diffHash}.`);
  }
  return errors;
}

async function assertCoordinatorGitPreconditions(
  repoPath: string,
  action: Extract<CoordinatorAction, { type: "git-clone" | "git-init" | "git-remote-add" | "git-commit" | "git-push" | "git-branch" | "git-pr-create" }>
): Promise<void> {
  const errors = await validateCoordinatorGitPreconditions(repoPath, action);
  if (errors.length > 0) {
    throw new Error(errors.join(" "));
  }
}

export async function gitRemoteExists(repoPath: string, remote: string): Promise<boolean> {
  try {
    await runGit(repoPath, ["remote", "get-url", remote]);
    return true;
  } catch {
    return false;
  }
}

async function readGitUpstream(repoPath: string, branch: string): Promise<string | undefined> {
  if (branch === "detached") {
    return undefined;
  }
  try {
    return (await runGit(repoPath, ["rev-parse", "--abbrev-ref", `${branch}@{upstream}`])).trim();
  } catch {
    return undefined;
  }
}

async function localGitBranchExists(repoPath: string, branch: string): Promise<boolean> {
  try {
    await runGit(repoPath, ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`]);
    return true;
  } catch {
    return false;
  }
}

export async function readCoordinatorGitDiff(
  repoPath: string,
  options: { paths?: string[]; maxBytes: number }
): Promise<{
  repoPath: string;
  paths?: string[];
  unstaged: { stat: string; nameStatus: string };
  staged: { stat: string; nameStatus: string };
  preview: string;
  truncated: boolean;
}> {
  const maxBytes = Math.min(Math.max(options.maxBytes, 1000), 60000);
  const pathArgs = options.paths && options.paths.length > 0 ? ["--", ...options.paths] : [];
  const [unstagedStat, unstagedNameStatus, stagedStat, stagedNameStatus, unstagedDiff, stagedDiff] = await Promise.all([
    runGit(repoPath, ["diff", "--stat", ...pathArgs]),
    runGit(repoPath, ["diff", "--name-status", ...pathArgs]),
    runGit(repoPath, ["diff", "--cached", "--stat", ...pathArgs]),
    runGit(repoPath, ["diff", "--cached", "--name-status", ...pathArgs]),
    runGit(repoPath, ["diff", ...pathArgs]),
    runGit(repoPath, ["diff", "--cached", ...pathArgs])
  ]);
  const fullPreview = [
    stagedDiff.trim().length > 0 ? "## Staged diff\n\n" + stagedDiff : "",
    unstagedDiff.trim().length > 0 ? "## Unstaged diff\n\n" + unstagedDiff : ""
  ].filter(Boolean).join("\n\n");
  const preview = truncateText(fullPreview, maxBytes);

  return {
    repoPath,
    paths: options.paths,
    unstaged: {
      stat: unstagedStat,
      nameStatus: unstagedNameStatus
    },
    staged: {
      stat: stagedStat,
      nameStatus: stagedNameStatus
    },
    preview,
    truncated: preview.length < fullPreview.length
  };
}

export async function runGit(cwd: string, args: string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync("git", args, {
      cwd,
      maxBuffer: 1024 * 1024
    });
    return stdout;
  } catch (error) {
    if (!shouldRecoverStaleGitIndexLock(args, error)) {
      throw error;
    }
    const recovery = await recoverStaleGitIndexLock(cwd);
    if (!recovery.recovered) {
      throw error;
    }
    const { stdout } = await execFileAsync("git", args, {
      cwd,
      maxBuffer: 1024 * 1024
    });
    return [
      stdout,
      `Recovered stale git index lock at ${recovery.lockPath}.`
    ].filter((part) => part.trim().length > 0).join("\n");
  }
}

function shouldRecoverStaleGitIndexLock(args: string[], error: unknown): boolean {
  const command = args[0];
  if (!command || !["add", "commit", "branch", "checkout", "merge", "rebase", "reset", "rm", "mv"].includes(command)) {
    return false;
  }
  const text = error instanceof Error ? `${error.message}\n${String((error as { stderr?: unknown }).stderr ?? "")}` : String(error);
  return /index\.lock/i.test(text) && /unable to create/i.test(text);
}

async function recoverStaleGitIndexLock(cwd: string): Promise<{ recovered: boolean; lockPath?: string }> {
  const gitDir = await resolveGitDir(cwd).catch(() => undefined);
  if (!gitDir) {
    return { recovered: false };
  }
  const lockPath = path.join(gitDir, "index.lock");
  const stat = await fs.stat(lockPath).catch(() => undefined);
  if (!stat?.isFile()) {
    return { recovered: false };
  }
  const ageMs = Date.now() - stat.mtimeMs;
  if (ageMs < COORDINATOR_STALE_GIT_LOCK_MS) {
    return { recovered: false, lockPath };
  }
  await fs.unlink(lockPath);
  return { recovered: true, lockPath };
}

async function resolveGitDir(cwd: string): Promise<string> {
  const { stdout } = await execFileAsync("git", ["rev-parse", "--absolute-git-dir"], {
    cwd,
    maxBuffer: 1024 * 1024
  });
  return stdout.trim();
}

async function runGh(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("gh", args, {
    cwd,
    maxBuffer: 1024 * 1024
  });
  return stdout;
}

function truncateText(value: string, maxBytes: number): string {
  if (Buffer.byteLength(value, "utf8") <= maxBytes) {
    return value;
  }

  return `${Buffer.from(value, "utf8").subarray(0, maxBytes).toString("utf8")}\n\n[truncated]`;
}
