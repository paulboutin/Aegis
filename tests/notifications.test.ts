import assert from "node:assert/strict";
import test from "node:test";

import {
  applyNotificationState,
  dedupeNotifications,
  traceEventToNotification
} from "../src/orchestrator/notifications";
import type { NotificationRecord, TraceEvent } from "../src/shared/types";
import { TRACE_EVENT } from "../src/trace/types";

test("notification helpers build trace notifications and apply persisted state", () => {
  const runFailed: TraceEvent = {
    id: "evt_run_failed",
    runId: "run_1",
    type: TRACE_EVENT.runFailed,
    actor: "system",
    timestamp: "2026-01-01T00:00:10.000Z",
    payload: {
      reason: "Verifier failed.",
      failedNodeId: "node_1",
      failedNodeRole: "qa"
    }
  };
  const notification = traceEventToNotification(runFailed);
  assert.ok(notification);
  assert.equal(notification.id, "trace:evt_run_failed");
  assert.equal(notification.category, "failure");
  assert.equal(notification.severity, "critical");
  assert.equal(notification.title, "Run failed");
  assert.equal(notification.detail, "Verifier failed. Failed node: qa (node_1).");

  const hidden = applyNotificationState([notification], [
    {
      notificationId: notification.id,
      dismissedAt: "2026-01-01T00:01:00.000Z",
      updatedAt: "2026-01-01T00:01:00.000Z"
    }
  ]);
  assert.equal(hidden[0]?.status, "dismissed");
  assert.equal(hidden[0]?.dismissedAt, "2026-01-01T00:01:00.000Z");
});

test("trace notifications include available run context in titles", () => {
  const runFailed: TraceEvent = {
    id: "evt_context_failed",
    runId: "run_1",
    type: TRACE_EVENT.runFailed,
    actor: "system",
    timestamp: "2026-01-01T00:00:10.000Z",
    payload: {
      reason: "Verifier failed.",
      workflowName: "Fixture smoke"
    }
  };
  const fromPayload = traceEventToNotification(runFailed);
  assert.equal(fromPayload?.title, "Run failed: Fixture smoke");

  const fromRun = traceEventToNotification({
    ...runFailed,
    id: "evt_context_from_run",
    payload: {
      reason: "Verifier failed."
    }
  }, {
    runDisplayName: "Coding implementation - Aegis fixture"
  });
  assert.equal(fromRun?.title, "Run failed: Coding implementation - Aegis fixture");
});

test("trace notifications hide canceled-run noise and summarize provider event streams", () => {
  const taskSessionFailed: TraceEvent = {
    id: "evt_canceled_task",
    runId: "run_1",
    type: TRACE_EVENT.taskSessionFailed,
    actor: "system",
    timestamp: "2026-01-01T00:00:10.000Z",
    payload: {
      error: "The active model process was stopped."
    }
  };
  assert.equal(traceEventToNotification(taskSessionFailed, { runStatus: "canceled" }), undefined);
  assert.equal(traceEventToNotification({
    ...taskSessionFailed,
    id: "evt_canceled_artifact",
    type: TRACE_EVENT.artifactWritten,
    payload: {
      path: "manifest.json"
    }
  }, { runStatus: "canceled" }), undefined);

  const modelFailed: TraceEvent = {
    ...taskSessionFailed,
    id: "evt_model_failed",
    type: TRACE_EVENT.modelFailed,
    payload: {
      provider: "codex",
      error: '{"type":"thread.started","thread_id":"thread_1"}\n{"type":"turn.started"}'
    }
  };
  const notification = traceEventToNotification(modelFailed);
  assert.equal(notification?.title, "Model failed: codex");
  assert.equal(notification?.detail, "The model process stopped while streaming provider events. Open the run trace for raw provider output.");
});

test("notification dedupe keeps the highest-ranked failure for a run and detail", () => {
  const lowerRanked: NotificationRecord = {
    id: "trace:job_failed",
    category: "failure",
    severity: "warning",
    title: "Job failed: execute",
    detail: "same failure",
    runId: "run_1",
    sourceType: "trace",
    sourceId: "job_failed",
    createdAt: "2026-01-01T00:00:00.000Z",
    status: "unread"
  };
  const higherRanked: NotificationRecord = {
    ...lowerRanked,
    id: "trace:run_failed",
    title: "Run failed",
    severity: "critical",
    sourceId: "run_failed",
    createdAt: "2026-01-01T00:00:01.000Z"
  };

  assert.deepEqual(dedupeNotifications([lowerRanked, higherRanked]), [higherRanked]);
});

test("notification dedupe collapses repeated failures across runs", () => {
  const first: NotificationRecord = {
    id: "trace:first",
    category: "failure",
    severity: "critical",
    title: "Run failed: Email Intake",
    detail: "OAuth account is not connected.",
    runId: "run_1",
    sourceType: "trace",
    sourceId: "first",
    createdAt: "2026-01-01T00:00:00.000Z",
    status: "unread"
  };
  const latest: NotificationRecord = {
    ...first,
    id: "trace:latest",
    runId: "run_2",
    sourceId: "latest",
    createdAt: "2026-01-01T00:01:00.000Z"
  };

  assert.deepEqual(dedupeNotifications([first, latest]), [latest]);
});
