import assert from "node:assert/strict";
import test from "node:test";

import { selectDashboardRecentFailureRuns, selectDashboardSupportRuns } from "../src/orchestrator/dashboard-support-runs";
import type { RunRecord, RunStatus } from "../src/shared/types";

function run(id: string, status: RunStatus): RunRecord {
  return {
    id,
    workflowTemplateId: "single-agent-coding",
    workerProvider: "codex",
    workerModel: "gpt-5.4-mini",
    status,
    currentStage: "finalize",
    goal: id,
    workspacePath: `/tmp/${id}`,
    repoPath: "/tmp/repo",
    verifierCommand: ["node", "-e", "process.exit(0)"],
    requestExternalWrite: false,
    repairCount: 0,
    displayName: id,
    createdAt: "2026-06-25T00:00:00.000Z",
    updatedAt: "2026-06-25T00:00:00.000Z"
  };
}

test("dashboard support run selection prioritizes operational runs and bounds terminal history", () => {
  const runs = [
    run("completed-newest", "completed"),
    run("paused", "paused"),
    run("failed", "failed"),
    run("running", "running"),
    run("queued", "queued"),
    run("completed-older", "completed")
  ];

  assert.deepEqual(selectDashboardSupportRuns(runs, { limit: 4 }).map((item) => item.id), [
    "paused",
    "running",
    "queued",
    "completed-newest"
  ]);
});

test("dashboard support run selection preserves full scope on request", () => {
  const runs = [run("completed", "completed"), run("running", "running")];

  assert.deepEqual(selectDashboardSupportRuns(runs, { includeAll: true, limit: 1 }).map((item) => item.id), [
    "completed",
    "running"
  ]);
});

test("dashboard recent failure selection does not bury failed runs behind active work", () => {
  const runs = Array.from({ length: 30 }, (_, index) => run(`running-${index}`, "running"));
  runs.push(run("failed", "failed"));

  assert.deepEqual(selectDashboardRecentFailureRuns(runs, { limit: 25 }).map((item) => item.id).slice(0, 2), [
    "failed",
    "running-0"
  ]);
});
