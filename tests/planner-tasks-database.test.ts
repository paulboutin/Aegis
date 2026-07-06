import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { HarnessDatabase } from "../src/db/database";
import { PlannerArtifactRecord, PlannerTask } from "../src/planner";

async function createPlannerDatabase(): Promise<{ baseDir: string; database: HarnessDatabase }> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-planner-tasks-db-"));
  const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "agent-harness.db"));
  return { baseDir, database };
}

function plannerArtifact(overrides: Partial<PlannerArtifactRecord> = {}): PlannerArtifactRecord {
  const timestamp = "2026-05-24T12:00:00.000Z";
  return {
    id: "planner-gmail-acct-google-msg-123",
    source: "gmail",
    sourceId: "msg-123",
    accountId: "acct_google",
    title: "Follow up on proposal",
    bodyPreview: "Can you review the proposal by Friday?",
    sender: "sender@example.com",
    receivedAt: timestamp,
    etag: "",
    isRedacted: false,
    sourceData: {
      threadId: "thread-123"
    },
    override: {},
    knowledgeCollectionId: "planner-gmail-acct_google",
    knowledgeDocumentId: "planner-gmail-acct-google-msg-123",
    status: "active",
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides
  };
}

function plannerTask(overrides: Partial<PlannerTask> = {}): PlannerTask {
  const timestamp = "2026-05-24T12:00:00.000Z";
  return {
    id: "planner_task_1",
    artifactId: "planner-gmail-acct-google-msg-123",
    isManual: false,
    title: "Review proposal",
    description: "Review the proposal before Friday.",
    priority: "high",
    state: "open",
    dueDate: "2026-05-29",
    scheduledDate: "2026-05-25",
    completedAt: undefined,
    sortOrder: 2,
    metadata: {
      actionItemHash: "hash-1"
    },
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides
  };
}

test("planner tasks upsert, filter by artifact source account, and preserve metadata", async () => {
  const { baseDir, database } = await createPlannerDatabase();
  try {
    database.upsertPlannerArtifact(plannerArtifact());
    database.upsertPlannerTask(plannerTask());
    database.upsertPlannerTask(plannerTask({
      title: "Review revised proposal",
      sortOrder: 1,
      metadata: {
        actionItemHash: "hash-2"
      },
      updatedAt: "2026-05-24T12:05:00.000Z"
    }));

    const task = database.getPlannerTask("planner_task_1");
    assert.equal(task?.title, "Review revised proposal");
    assert.deepEqual(task?.metadata, { actionItemHash: "hash-2" });

    const filtered = database.listPlannerTasks({
      source: "gmail",
      accountId: "acct_google",
      state: "open",
      priority: "high",
      scheduledDate: "2026-05-25"
    });
    assert.deepEqual(filtered.map((item) => item.id), ["planner_task_1"]);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner task state, schedule, and reorder updates are durable", async () => {
  const { baseDir, database } = await createPlannerDatabase();
  try {
    database.upsertPlannerArtifact(plannerArtifact());
    database.upsertPlannerTask(plannerTask({ id: "planner_task_1", sortOrder: 2 }));
    database.upsertPlannerTask(plannerTask({
      id: "planner_task_2",
      title: "Manual follow-up",
      artifactId: undefined,
      isManual: true,
      priority: "medium",
      sortOrder: 1,
      metadata: {}
    }));

    const done = database.updatePlannerTaskState(
      "planner_task_1",
      "done",
      "2026-05-24T13:00:00.000Z",
      "2026-05-24T13:00:00.000Z"
    );
    assert.equal(done.state, "done");
    assert.equal(done.completedAt, "2026-05-24T13:00:00.000Z");

    const scheduled = database.schedulePlannerTask("planner_task_2", "2026-05-26", "2026-05-30", "2026-05-24T13:05:00.000Z");
    assert.equal(scheduled.scheduledDate, "2026-05-26");
    assert.equal(scheduled.dueDate, "2026-05-30");

    const updated = database.updatePlannerTask(
      "planner_task_2",
      {
        title: "Manual follow-up revised",
        priority: "low",
        scheduledDate: "2026-05-26T16:00:00.000Z",
        metadata: {
          scheduledDurationMinutes: 45
        }
      },
      "2026-05-24T13:07:00.000Z"
    );
    assert.equal(updated.title, "Manual follow-up revised");
    assert.equal(updated.priority, "low");
    assert.equal(updated.scheduledDate, "2026-05-26T16:00:00.000Z");
    assert.deepEqual(updated.metadata, { scheduledDurationMinutes: 45 });

    const reordered = database.reorderPlannerTasks(["planner_task_2", "planner_task_1"], "2026-05-24T13:10:00.000Z");
    assert.deepEqual(reordered.map((task) => [task.id, task.sortOrder]), [
      ["planner_task_2", 1],
      ["planner_task_1", 2]
    ]);

    const listed = database.listPlannerTasks({ limit: 10 });
    assert.deepEqual(listed.map((task) => task.id), ["planner_task_2", "planner_task_1"]);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
