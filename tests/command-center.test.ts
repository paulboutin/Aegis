import assert from "node:assert/strict";
import test from "node:test";

import {
  buildCommandCenterBlockers,
  CommandCenterService,
  countTaskSessionsByStatus,
  reportingTaskSessions,
  summarizeTaskSessionProgress
} from "../src/orchestrator/command-center";
import type { TaskSession, TaskSessionStatus } from "../src/shared/types";

function taskSession(id: string, status: TaskSessionStatus, overrides: Partial<TaskSession> = {}): TaskSession {
  return {
    id,
    runId: "run-command-center-test",
    role: id,
    status,
    objective: `${id} objective`,
    dependencySessionIds: [],
    expectedArtifactPaths: [],
    dispatchReason: "delegation-plan",
    attempt: 1,
    artifactPaths: [],
    createdAt: "2026-06-21T00:00:00.000Z",
    updatedAt: "2026-06-21T00:00:00.000Z",
    ...overrides
  };
}

test("command center progress helpers hide incomplete parent sessions completed by children", () => {
  const sessions = [
    taskSession("parent", "running"),
    taskSession("child", "completed", { parentSessionId: "parent" }),
    taskSession("blocked", "blocked")
  ];

  const reporting = reportingTaskSessions(sessions);

  assert.deepEqual(
    reporting.map((session) => session.id),
    ["child", "blocked"]
  );
  assert.deepEqual(countTaskSessionsByStatus(reporting), {
    planned: 0,
    running: 0,
    completed: 1,
    failed: 0,
    blocked: 1,
    canceled: 0
  });
  assert.deepEqual(summarizeTaskSessionProgress(reporting), {
    total: 2,
    completed: 1,
    running: 0,
    blocked: 1,
    failed: 0,
    planned: 0,
    canceled: 0,
    percent: 50,
    statusLabel: "1 blocked"
  });
});

test("command center surfaces user-facing failure reasons", () => {
  const run = {
    id: "run_failure_classification",
    status: "failed",
    workflowTemplateId: "single-agent-coding",
    displayName: "Runtime verifier check"
  };
  const summary = {
    currentCheckpoint: "failed",
    blockedReason: null,
    queueCounts: { pending: 0, running: 0, retry_scheduled: 0, blocked: 0 },
    lastFailure: {
      source: "job",
      reason: "browser.capture-page failed: Chrome exited unexpectedly",
      timestamp: "2026-07-01T12:00:00.000Z"
    }
  };
  const service = new CommandCenterService({
    listRuns: () => [run as never],
    getRun: () => ({
      run,
      summary,
      tasks: [],
      approvals: []
    }) as never,
    database: {
      listCoordinatorReports: () => [],
      listTaskSessions: () => [],
      getDelegationPlan: () => undefined,
      listApprovals: () => []
    } as never,
    trace: {
      list: () => []
    } as never
  });

  const snapshot = service.getCommandCenter({ includeAllRuns: true });
  const row = snapshot.activeRuns.find((item) => item.run.id === run.id);
  assert.ok(row);
  assert.equal(row.humanFeedback.summary, "Browser inspection failed because the browser tooling was unavailable or crashed.");
  assert.equal(row.humanFeedback.statusEvent.detail, row.humanFeedback.summary);
  assert.equal(snapshot.blockers[0]?.detail, row.humanFeedback.summary);
  assert.equal(snapshot.blockers[0]?.statusEvent.detail, row.humanFeedback.summary);
  assert.equal(snapshot.recentFailures[0]?.reason, row.humanFeedback.summary);
  assert.match(row.summary.lastFailure?.reason ?? "", /Chrome exited unexpectedly/);
  assert.doesNotMatch(JSON.stringify({
    humanFeedback: row.humanFeedback,
    blockers: snapshot.blockers,
    recentFailures: snapshot.recentFailures
  }), /Chrome exited unexpectedly/);
});

test("command center does not present active repairs as live failures", () => {
  const run = {
    id: "run_active_repair",
    status: "running",
    repairCount: 2,
    workflowTemplateId: "single-agent-coding",
    displayName: "Repairing README edit"
  };
  const summary = {
    currentCheckpoint: "running",
    blockedReason: null,
    queueCounts: { pending: 0, running: 1, retry_scheduled: 0, blocked: 0 },
    activeJob: {
      id: "job_repair",
      stage: "execute",
      status: "running",
      attempts: 1
    },
    lastFailure: {
      source: "verifier",
      reason: "already-satisfied requires a meaningful verifier command or a concrete patch; the configured verifier is a no-op.",
      timestamp: "2026-07-02T16:02:49.915Z"
    },
    latestModelCall: {
      provider: "codex",
      model: "gpt-5.4-mini",
      status: "running",
      promptKind: "coding-implementation",
      timestamp: "2026-07-02T16:05:45.615Z"
    }
  };
  const service = new CommandCenterService({
    listRuns: () => [run as never],
    getRun: () => ({
      run,
      summary,
      tasks: [],
      approvals: []
    }) as never,
    database: {
      listCoordinatorReports: () => [],
      listTaskSessions: () => [],
      getDelegationPlan: () => undefined,
      listApprovals: () => []
    } as never,
    trace: {
      list: () => []
    } as never
  });

  const snapshot = service.getCommandCenter({ includeAllRuns: true });
  const row = snapshot.activeRuns.find((item) => item.run.id === run.id);
  assert.ok(row);
  assert.equal(row.humanFeedback.status, "running");
  assert.equal(row.humanFeedback.title, "Run in progress");
  assert.deepEqual(snapshot.blockers, []);
  assert.deepEqual(snapshot.recentFailures, []);
});

test("command center titles canceled runs as canceled", () => {
  const run = {
    id: "run_canceled_title",
    status: "canceled",
    workflowTemplateId: "single-agent-coding",
    displayName: "Canceled coding run"
  };
  const service = new CommandCenterService({
    listRuns: () => [run as never],
    getRun: () => ({
      run,
      summary: {
        currentCheckpoint: "canceled",
        queueCounts: { pending: 0, running: 0, retry_scheduled: 0, blocked: 0, canceled: 1 }
      },
      tasks: [],
      approvals: []
    }) as never,
    database: {
      listCoordinatorReports: () => [],
      listTaskSessions: () => [
        taskSession("canceled", "canceled", {
          runId: run.id,
          role: "coding-agent",
          summary: "Task stopped by operator."
        })
      ],
      getDelegationPlan: () => undefined,
      listApprovals: () => []
    } as never,
    trace: {
      list: () => []
    } as never
  });

  const snapshot = service.getCommandCenter({ includeAllRuns: true });
  const row = snapshot.activeRuns.find((item) => item.run.id === run.id);
  assert.ok(row);
  assert.equal(row.humanFeedback.status, "canceled");
  assert.equal(row.humanFeedback.title, "Run canceled");
  assert.equal(row.humanFeedback.statusEvent.label, "Run canceled");
});

test("command center blocker contracts use user-facing labels", () => {
  const blockers = buildCommandCenterBlockers(
    {
      id: "run_blocker_labels",
      status: "waiting_for_approval",
      workflowTemplateId: "single-agent-coding",
      displayName: "Approval label check"
    } as never,
    {
      currentCheckpoint: "approval",
      blockedReason: null,
      queueCounts: { pending: 0, running: 0, retry_scheduled: 0, blocked: 0 }
    } as never,
    {
      listApprovals: () => [
        {
          id: "approval_labels",
          runId: "run_blocker_labels",
          actionType: "repo-write",
          actionClass: "repo-write-requires-approval",
          status: "pending",
          reason: "Review the repo patch.",
          timestamps: { requestedAt: "2026-07-01T12:00:00.000Z" }
        }
      ],
      listTaskSessions: () => [
        taskSession("browser-qa", "blocked", {
          role: "browser-qa",
          summary: "Browser tool unavailable."
        })
      ]
    } as never
  );

  assert.equal(blockers[0]?.label, "Repository write approval");
  assert.equal(blockers[0]?.statusEvent.target, "Repository write approval");
  assert.equal(blockers[1]?.label, "Browser Qa");
  assert.equal(blockers[1]?.statusEvent.label, "Browser Qa blocked");
  assert.doesNotMatch(JSON.stringify({
    labels: blockers.map((blocker) => blocker.label),
    statusLabels: blockers.map((blocker) => blocker.statusEvent.label),
    targets: blockers.map((blocker) => blocker.statusEvent.target)
  }), /repo-write-requires-approval|browser-qa/);
});
