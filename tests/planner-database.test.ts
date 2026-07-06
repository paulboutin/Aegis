import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { HarnessDatabase } from "../src/db/database";
import { PlannerArtifactRecord, PlannerRefreshRun } from "../src/planner";

async function createPlannerDatabase(): Promise<{ baseDir: string; database: HarnessDatabase }> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-planner-db-"));
  const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "agent-harness.db"));
  return { baseDir, database };
}

function plannerArtifact(overrides: Partial<PlannerArtifactRecord> = {}): PlannerArtifactRecord {
  const timestamp = "2026-05-24T12:00:00.000Z";
  return {
    id: "gmail:msg_123",
    source: "gmail",
    sourceId: "msg_123",
    accountId: "acct_google",
    title: "Follow up on proposal",
    bodyPreview: "Can you review the proposal by Friday?",
    sender: "sender@example.com",
    receivedAt: timestamp,
    etag: "",
    isRedacted: false,
    sourceData: {
      threadId: "thread_123"
    },
    assessment: {
      itemType: "task",
      excluded: false,
      priority: "high",
      actionItems: ["Review the proposal."],
      summary: "Sender asked for proposal review.",
      keyPoints: [],
      assessedAt: "2026-05-24T12:05:00.000Z",
      memoryCandidates: [],
      metadata: {}
    },
    override: {},
    knowledgeCollectionId: "planner-gmail-acct_google",
    knowledgeDocumentId: "gmail:msg_123",
    status: "active",
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides
  };
}

test("planner artifacts upsert by source account and source id", async () => {
  const { baseDir, database } = await createPlannerDatabase();
  try {
    database.upsertPlannerArtifact(plannerArtifact());
    database.upsertPlannerArtifact(plannerArtifact({
      id: "gmail:msg_123_rewritten",
      title: "Updated proposal follow-up",
      bodyPreview: "Please review the revised proposal.",
      updatedAt: "2026-05-24T12:10:00.000Z"
    }));

    assert.equal(database.getPlannerArtifact("gmail:msg_123"), undefined);
    const artifact = database.getPlannerArtifact("gmail:msg_123_rewritten");
    assert.equal(artifact?.title, "Updated proposal follow-up");
    assert.equal(artifact?.sourceData.threadId, "thread_123");
    assert.equal(artifact?.assessment?.priority, "high");

    const listed = database.listPlannerArtifacts({
      source: "gmail",
      accountId: "acct_google",
      itemType: "task",
      priority: "high",
      query: "proposal"
    });
    assert.equal(listed.length, 1);
    assert.equal(listed[0]?.id, "gmail:msg_123_rewritten");
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner artifact status updates are durable", async () => {
  const { baseDir, database } = await createPlannerDatabase();
  try {
    database.upsertPlannerArtifact(plannerArtifact());
    const archived = database.updatePlannerArtifactStatus("gmail:msg_123", "archived", "2026-05-24T12:20:00.000Z");
    assert.equal(archived.status, "archived");
    assert.equal(archived.updatedAt, "2026-05-24T12:20:00.000Z");
    assert.equal(database.listPlannerArtifacts({ status: "active" }).length, 0);
    assert.equal(database.listPlannerArtifacts({ status: "archived" }).length, 1);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner artifact person filters and conflict suppressions are durable", async () => {
  const { baseDir, database } = await createPlannerDatabase();
  try {
    database.upsertPlannerArtifact(plannerArtifact({
      id: "calendar:event-1",
      source: "google-calendar",
      sourceId: "event-1",
      title: "Launch review",
      sender: "Jordan <jordan@example.com>",
      receivedAt: "2026-05-20T17:00:00.000Z",
      sourceData: {
        startTime: "2026-05-20T17:00:00.000Z",
        endTime: "2026-05-20T18:00:00.000Z",
        attendeeEmails: ["teammate@example.com"],
        location: "Conference Room"
      },
      assessment: {
        itemType: "meeting",
        excluded: false,
        priority: "medium",
        actionItems: [],
        summary: "Calendar meeting.",
        keyPoints: [],
        assessedAt: "2026-05-20T12:00:00.000Z",
        memoryCandidates: [],
        metadata: {}
      }
    }));

    const listed = database.listPlannerArtifacts({
      source: "google-calendar",
      itemType: "meeting",
      person: "teammate@example.com"
    });
    assert.equal(listed.length, 1);
    assert.equal(listed[0]?.title, "Launch review");

    const suppression = database.upsertPlannerConflictSuppression({
      conflictId: "planner_conflict_123",
      reason: "Accepted overlap.",
      createdAt: "2026-05-24T12:00:00.000Z",
      updatedAt: "2026-05-24T12:00:00.000Z"
    });
    assert.equal(suppression.reason, "Accepted overlap.");
    assert.equal(database.listPlannerConflictSuppressions().length, 1);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner refresh runs persist lifecycle counts", async () => {
  const { baseDir, database } = await createPlannerDatabase();
  try {
    const run: PlannerRefreshRun = {
      id: "pref_123",
      source: "gmail",
      accountId: "acct_google",
      status: "running",
      startedAt: "2026-05-24T12:00:00.000Z",
      processedCount: 0,
      skippedCount: 0,
      errorCount: 0,
      metadata: {
        forced: false
      }
    };
    database.createPlannerRefreshRun(run);
    database.updatePlannerRefreshRun({
      ...run,
      status: "completed",
      completedAt: "2026-05-24T12:01:00.000Z",
      processedCount: 3,
      skippedCount: 2
    });

    const stored = database.getPlannerRefreshRun("pref_123");
    assert.equal(stored?.status, "completed");
    assert.equal(stored?.processedCount, 3);
    assert.equal(stored?.metadata.forced, false);

    const listed = database.listPlannerRefreshRuns({ source: "gmail", accountId: "acct_google", status: "completed" });
    assert.deepEqual(listed.map((item) => item.id), ["pref_123"]);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner source state upserts cursor values by source account and key", async () => {
  const { baseDir, database } = await createPlannerDatabase();
  try {
    database.upsertPlannerSourceState({
      source: "gmail",
      accountId: "acct_google",
      key: "lastRunAt",
      value: { at: "2026-05-24T12:00:00.000Z" },
      updatedAt: "2026-05-24T12:00:00.000Z"
    });
    database.upsertPlannerSourceState({
      source: "gmail",
      accountId: "acct_google",
      key: "lastRunAt",
      value: { at: "2026-05-24T12:30:00.000Z" },
      updatedAt: "2026-05-24T12:30:00.000Z"
    });

    const state = database.getPlannerSourceState("gmail", "acct_google", "lastRunAt");
    assert.deepEqual(state?.value, { at: "2026-05-24T12:30:00.000Z" });
    assert.equal(state?.updatedAt, "2026-05-24T12:30:00.000Z");
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner settings are durable", async () => {
  const { baseDir, database } = await createPlannerDatabase();
  try {
    const saved = database.upsertPlannerSettings({
      enabledSources: ["google-calendar"],
      gmailLookbackDays: 21,
      calendarDaysBack: 10,
      calendarDaysAhead: 180,
      highPriorityCalendarIds: ["exec"],
      mediumPriorityCalendarIds: ["team"],
      highPriorityContacts: ["jordan@example.com"],
      conflictResolutionPolicy: "auto_tasks_only",
      assessmentFallbackMode: "heuristic",
      retrievalBackend: "hybrid",
      updatedAt: "2026-05-24T12:00:00.000Z"
    });
    assert.equal(saved.gmailLookbackDays, 21);
    assert.deepEqual(database.getPlannerSettings()?.enabledSources, ["google-calendar"]);
    assert.equal(database.getPlannerSettings()?.conflictResolutionPolicy, "auto_tasks_only");
    assert.equal(database.getPlannerSettings()?.retrievalBackend, "hybrid");
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
