import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { HarnessDatabase } from "../src/db/database";
import { closeNonterminalRunWork, closeSupersededRunningTaskSessions } from "../src/orchestrator/service";
import { JobRecord, RunRecord, TaskContract, TaskSession } from "../src/shared/types";
import { TraceStore } from "../src/trace";

async function createTestBaseDir(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-job-claiming-"));
}

function createJob(overrides: Partial<JobRecord> = {}): JobRecord {
  const timestamp = new Date().toISOString();
  return {
    id: overrides.id ?? "job_claim_fixture",
    runId: overrides.runId ?? "run_claim_fixture",
    kind: "stage",
    queue: "default",
    stage: "intake",
    payload: { reason: "claim-fixture" },
    status: overrides.status ?? "pending",
    attempts: overrides.attempts ?? 0,
    maxAttempts: overrides.maxAttempts ?? 2,
    retryBackoffMs: overrides.retryBackoffMs ?? 100,
    availableAt: overrides.availableAt ?? timestamp,
    lastError: overrides.lastError,
    blockReason: overrides.blockReason,
    supersededByJobId: overrides.supersededByJobId,
    claimedBy: overrides.claimedBy,
    claimedAt: overrides.claimedAt,
    leaseExpiresAt: overrides.leaseExpiresAt,
    createdAt: overrides.createdAt ?? timestamp,
    updatedAt: overrides.updatedAt ?? timestamp
  };
}

test("job claims are atomic and lease-owned", async () => {
  const baseDir = await createTestBaseDir();
  const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "agent-harness.db"));

  try {
    database.createJob(createJob());

    const firstClaim = database.claimNextPendingJob(undefined, "worker-one");
    assert.ok(firstClaim);
    assert.equal(firstClaim.status, "running");
    assert.equal(firstClaim.claimedBy, "worker-one");
    assert.equal(firstClaim.attempts, 1);

    const secondClaim = database.claimNextPendingJob(undefined, "worker-two");
    assert.equal(secondClaim, undefined);

    assert.equal(database.requeueRunningJobs(), 0);
    assert.equal(database.listJobs("run_claim_fixture")[0].status, "running");
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("startup requeue only releases expired or legacy running jobs", async () => {
  const baseDir = await createTestBaseDir();
  const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "agent-harness.db"));

  try {
    const now = Date.now();
    database.createJob(
      createJob({
        id: "job_expired",
        status: "running",
        claimedBy: "dead-worker",
        claimedAt: new Date(now - 60_000).toISOString(),
        leaseExpiresAt: new Date(now - 1_000).toISOString()
      })
    );
    database.createJob(
      createJob({
        id: "job_active",
        status: "running",
        claimedBy: "active-worker",
        claimedAt: new Date(now).toISOString(),
        leaseExpiresAt: new Date(now + 60_000).toISOString()
      })
    );

    assert.equal(database.requeueRunningJobs(), 1);
    const jobs = new Map(database.listJobs("run_claim_fixture").map((job) => [job.id, job]));
    assert.equal(jobs.get("job_expired")?.status, "pending");
    assert.equal(jobs.get("job_expired")?.claimedBy, undefined);
    assert.equal(jobs.get("job_active")?.status, "running");
    assert.equal(jobs.get("job_active")?.claimedBy, "active-worker");
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("startup requeue releases running jobs claimed by another worker instance", async () => {
  const baseDir = await createTestBaseDir();
  const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "agent-harness.db"));

  try {
    const now = Date.now();
    database.createJob(
      createJob({
        id: "job_previous_worker",
        status: "running",
        claimedBy: "worker-before-restart",
        claimedAt: new Date(now).toISOString(),
        leaseExpiresAt: new Date(now + 60_000).toISOString()
      })
    );
    database.createJob(
      createJob({
        id: "job_current_worker",
        status: "running",
        claimedBy: "worker-after-restart",
        claimedAt: new Date(now).toISOString(),
        leaseExpiresAt: new Date(now + 60_000).toISOString()
      })
    );

    assert.equal(database.requeueRunningJobs("worker-after-restart"), 1);
    const jobs = new Map(database.listJobs("run_claim_fixture").map((job) => [job.id, job]));
    assert.equal(jobs.get("job_previous_worker")?.status, "pending");
    assert.equal(jobs.get("job_previous_worker")?.claimedBy, undefined);
    assert.equal(jobs.get("job_current_worker")?.status, "running");
    assert.equal(jobs.get("job_current_worker")?.claimedBy, "worker-after-restart");
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("terminal run cleanup closes nonterminal tasks and sessions", async () => {
  const baseDir = await createTestBaseDir();
  const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "agent-harness.db"));
  const trace = new TraceStore(database);
  const timestamp = new Date().toISOString();
  const run = {
    id: "run_terminal_cleanup",
    workflowTemplateId: "coding-implementation",
    workerProvider: "codex",
    status: "completed",
    currentStage: "finalize",
    goal: "Clean up terminal task state.",
    workspacePath: path.join(baseDir, "workspace"),
    repoPath: path.join(baseDir, "repo"),
    verifierCommand: [],
    requestExternalWrite: false,
    repairCount: 0,
    displayName: "terminal cleanup",
    createdAt: timestamp,
    updatedAt: timestamp
  } as RunRecord;
  const runningTask = {
    id: "task_running_cleanup",
    runId: run.id,
    role: "implementer",
    objective: "Interrupted work.",
    inputs: {},
    expectedOutputs: [],
    toolAllowlist: [],
    budget: {},
    verifier: {},
    stopConditions: [],
    escalationRules: [],
    status: "running",
    createdAt: timestamp,
    updatedAt: timestamp
  } as TaskContract;
  const completedTask = {
    ...runningTask,
    id: "task_completed_cleanup",
    status: "completed",
    output: { summary: "Already done.", artifacts: [], findings: [], modelCalls: [], toolUses: [] }
  } as TaskContract;
  const runningSession = {
    id: "session_running_cleanup",
    runId: run.id,
    taskId: runningTask.id,
    role: "implementer",
    status: "running",
    objective: runningTask.objective,
    dependencySessionIds: [],
    expectedArtifactPaths: [],
    dispatchReason: "direct-task",
    attempt: 1,
    artifactPaths: [],
    createdAt: timestamp,
    updatedAt: timestamp
  } as TaskSession;

  try {
    database.createTask(runningTask);
    database.createTask(completedTask);
    database.createTaskSession(runningSession);

    const closed = closeNonterminalRunWork(database, trace, run, "run-completed");

    assert.deepEqual(closed, { tasks: 1, sessions: 1 });
    const tasks = new Map(database.listTasks(run.id).map((task) => [task.id, task]));
    assert.equal(tasks.get(runningTask.id)?.status, "failed");
    assert.equal(tasks.get(runningTask.id)?.output?.closedByTerminalRun, true);
    assert.equal(tasks.get(completedTask.id)?.status, "completed");
    assert.equal(database.getTaskSession(runningSession.id)?.status, "canceled");
    assert.equal(trace.list(run.id).some((event) => event.type === "task_session.stopped"), true);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("replacement task sessions close older running sessions in the run", async () => {
  const baseDir = await createTestBaseDir();
  const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "agent-harness.db"));
  const trace = new TraceStore(database);
  const timestamp = new Date().toISOString();
  const run = {
    id: "run_superseded_session_cleanup",
    workflowTemplateId: "coding-implementation",
    workerProvider: "codex",
    status: "running",
    currentStage: "verify",
    goal: "Replace a stale verifier session.",
    workspacePath: path.join(baseDir, "workspace"),
    repoPath: path.join(baseDir, "repo"),
    verifierCommand: [],
    requestExternalWrite: false,
    repairCount: 1,
    displayName: "superseded session cleanup",
    createdAt: timestamp,
    updatedAt: timestamp
  } as RunRecord;
  const staleTask = {
    id: "task_stale_verifier",
    runId: run.id,
    role: "verifier",
    objective: "Verify the first attempt.",
    inputs: {},
    expectedOutputs: [],
    toolAllowlist: [],
    budget: {},
    verifier: {},
    stopConditions: [],
    escalationRules: [],
    status: "running",
    createdAt: timestamp,
    updatedAt: timestamp
  } as TaskContract;
  const replacementTask = {
    ...staleTask,
    id: "task_replacement_verifier",
    objective: "Verify the replacement attempt."
  } as TaskContract;
  const staleSession = {
    id: "session_stale_verifier",
    runId: run.id,
    taskId: staleTask.id,
    role: "verifier",
    status: "running",
    objective: staleTask.objective,
    dependencySessionIds: [],
    expectedArtifactPaths: [],
    dispatchReason: "follow-up",
    attempt: 2,
    artifactPaths: [],
    createdAt: timestamp,
    updatedAt: timestamp
  } as TaskSession;
  const activeSession = {
    ...staleSession,
    id: "session_replacement_verifier",
    taskId: replacementTask.id,
    objective: replacementTask.objective,
    attempt: 3
  } as TaskSession;
  const staleImplementerTask = {
    ...staleTask,
    id: "task_stale_implementer",
    role: "implementer",
    objective: "Implement the previous attempt."
  } as TaskContract;
  const staleImplementerSession = {
    ...staleSession,
    id: "session_stale_implementer",
    taskId: staleImplementerTask.id,
    role: "implementer",
    objective: staleImplementerTask.objective
  } as TaskSession;

  try {
    database.createTask(staleTask);
    database.createTask(replacementTask);
    database.createTask(staleImplementerTask);
    database.createTaskSession(staleSession);
    database.createTaskSession(activeSession);
    database.createTaskSession(staleImplementerSession);

    const closed = closeSupersededRunningTaskSessions(database, trace, run, replacementTask, activeSession, timestamp);

    assert.equal(closed, 2);
    assert.equal(database.getTaskSession(staleSession.id)?.status, "canceled");
    assert.equal(database.getTaskSession(staleImplementerSession.id)?.status, "canceled");
    assert.equal(database.getTaskSession(activeSession.id)?.status, "running");
    const stale = database.listTasks(run.id).find((task) => task.id === staleTask.id);
    assert.equal(stale?.status, "failed");
    assert.equal(stale?.output?.recoveryReason, "replacement-task-session");
    const staleImplementer = database.listTasks(run.id).find((task) => task.id === staleImplementerTask.id);
    assert.equal(staleImplementer?.status, "failed");
    assert.equal(staleImplementer?.output?.recoveryReason, "replacement-task-session");
    assert.equal(trace.list(run.id).some((event) => event.type === "task_session.stopped"), true);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
