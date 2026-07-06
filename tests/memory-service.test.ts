import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { HarnessDatabase } from "../src/db/database";
import { MemoryService } from "../src/orchestrator/memory-service";
import { createHarnessPaths } from "../src/shared/fs";
import { makeId } from "../src/shared/id";
import { nowIso } from "../src/shared/time";
import type { ConversationEvent, ConversationSession, RunRecord } from "../src/shared/types";

async function createFixture(): Promise<{
  baseDir: string;
  database: HarnessDatabase;
  service: MemoryService;
}> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-memory-service-"));
  const paths = createHarnessPaths(baseDir);
  const database = new HarnessDatabase(paths.dbPath);
  const service = new MemoryService({
    database,
    requireRun: (id) => {
      const run = database.getRun(id);
      if (!run) {
        throw new Error(`Run not found: ${id}`);
      }
      return run;
    }
  });
  return { baseDir, database, service };
}

test("memory service summarizes conversations and creates candidates", async () => {
  const { baseDir, database, service } = await createFixture();
  try {
    const conversation = createConversationSession("Memory planning");
    database.createConversationSession(conversation);
    database.createConversationEvent(createConversationEvent(conversation.id, "user", "message", "I prefer small PRs and we should keep merge tracking."));
    database.createConversationEvent(createConversationEvent(conversation.id, "coordinator", "status", "Acknowledged."));

    const summary = service.createConversationSummary(conversation.id);

    assert.equal(summary.conversationId, conversation.id);
    assert.equal(summary.memoryRecord.tags.includes("conversation-summary"), true);
    assert.equal(summary.preferenceSignals.length, 1);
    assert.equal(summary.decisions.length, 1);
    assert.equal(summary.candidates.length, 2);

    const fetched = service.getConversationSummary(conversation.id);
    assert.equal(fetched.memoryRecord.id, summary.memoryRecord.id);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("memory service reviews, archives stale records, and previews context", async () => {
  const { baseDir, database, service } = await createFixture();
  try {
    const run = createRunRecord();
    database.createRun(run);
    const stale = service.createMemoryRecord({
      type: "project",
      scope: "project",
      content: "Use the architecture decomposition plan as the source of truth.",
      source: "coordinator",
      confidence: 0.9,
      runId: run.id,
      tags: ["stale"],
      metadata: { stale: true }
    });
    const active = service.createMemoryRecord({
      type: "project",
      scope: "project",
      content: "Keep merge tracking between decomposition slices.",
      source: "coordinator",
      confidence: 0.9,
      runId: run.id,
      tags: ["workflow"],
      metadata: {}
    });

    const review = service.createMemoryReview({ runId: run.id, archiveStale: true });

    assert.deepEqual(review.archivedMemoryIds, [stale.id]);
    assert.equal(service.listMemoryRecords({ status: "active" }).some((record) => record.id === active.id), true);
    assert.equal(service.listMemoryRecords({ status: "archived" }).some((record) => record.id === stale.id), true);

    const preview = service.previewMemoryContext({ runId: run.id });
    assert.equal(preview.includedMemory.some((record) => record.id === active.id), true);
    assert.equal(preview.includedMemory.some((record) => record.id === stale.id), false);
    assert.equal(preview.excludedMemoryIds.includes(stale.id), false);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("memory routes own memory and candidate endpoints", async () => {
  const routeSource = await fs.readFile(path.resolve(process.cwd(), "src/api/routes/memory.ts"), "utf8");

  assert.match(routeSource, /GET \/memory/);
  assert.match(routeSource, /POST \/memory/);
  assert.match(routeSource, /POST \/memory\/:id\/archive/);
  assert.match(routeSource, /GET \/memory\/context-preview/);
  assert.match(routeSource, /GET \/memory\/reviews/);
  assert.match(routeSource, /POST \/memory\/maintenance/);
  assert.match(routeSource, /POST \/memory\/review/);
  assert.match(routeSource, /GET \/memory\/candidates/);
  assert.match(routeSource, /POST \/memory\/candidates\/:id\/promote/);
  assert.match(routeSource, /POST \/memory\/candidates\/:id\/reject/);
});

function createConversationSession(title: string): ConversationSession {
  const timestamp = nowIso();
  return {
    id: makeId("conv"),
    title,
    origin: "api",
    status: "active",
    createdAt: timestamp,
    updatedAt: timestamp
  };
}

function createConversationEvent(
  conversationId: string,
  source: ConversationEvent["source"],
  type: ConversationEvent["type"],
  content: string
): ConversationEvent {
  return {
    id: makeId("cevt"),
    conversationId,
    source,
    type,
    content,
    metadata: {},
    createdAt: nowIso()
  };
}

function createRunRecord(): RunRecord {
  const timestamp = nowIso();
  return {
    id: makeId("run"),
    workflowTemplateId: "provider-smoke",
    workerProvider: "codex",
    workerModel: "test-runner",
    status: "completed",
    currentStage: "finalize",
    goal: "Test memory service",
    workspacePath: "/tmp/aegis-memory-test-workspace",
    repoPath: "/tmp/aegis-memory-test-repo",
    verifierCommand: ["node", "-e", "process.exit(0)"],
    requestExternalWrite: false,
    repairCount: 0,
    displayName: "Test memory service",
    createdAt: timestamp,
    updatedAt: timestamp
  };
}
