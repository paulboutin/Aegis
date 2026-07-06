import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { HarnessDatabase } from "../src/db/database";
import { createLocalKnowledgeStore } from "../src/knowledge";
import { ModelGateway, ModelGatewayRequest } from "../src/model-runtime";
import {
  PLANNER_ASSESSMENT_PROMPT_VERSION,
  PlannerAssessment,
  PlannerArtifactRecord,
  PlannerService,
  PlannerSourceArtifact,
  plannerArtifactId,
  plannerDerivedTaskId,
  plannerKnowledgeCollectionId
} from "../src/planner";

async function createPlannerServiceContext(): Promise<{
  baseDir: string;
  database: HarnessDatabase;
  service: PlannerService;
  knowledgeStore: ReturnType<typeof createLocalKnowledgeStore>;
}> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-planner-service-"));
  const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "agent-harness.db"));
  const knowledgeStore = createLocalKnowledgeStore(path.join(baseDir, "knowledge"));
  let tick = 0;
  const service = new PlannerService({
    database,
    knowledgeStore,
    now: () => `2026-05-24T12:${String(tick++).padStart(2, "0")}:00.000Z`
  });
  return {
    baseDir,
    database,
    service,
    knowledgeStore
  };
}

function sourceArtifact(overrides: Partial<PlannerSourceArtifact> = {}): PlannerSourceArtifact {
  return {
    source: "gmail",
    sourceId: "Msg/123",
    accountId: "acct_google",
    title: "Proposal review",
    body: "Please review the alpha proposal before Friday. Jordan needs the decision.",
    sender: "jordan@example.com",
    receivedAt: "2026-05-24T10:00:00.000Z",
    isRedacted: false,
    etag: "etag-1",
    rawData: {
      threadId: "thread_123",
      labels: ["INBOX"]
    },
    ...overrides
  };
}

function assessment(overrides: Partial<PlannerAssessment> = {}): PlannerAssessment {
  return {
    itemType: "task",
    excluded: false,
    priority: "high",
    actionItems: ["Review the alpha proposal."],
    summary: "Jordan asked for a proposal review.",
    keyPoints: ["Decision needed before Friday."],
    assessedAt: "2026-05-24T11:00:00.000Z",
    memoryCandidates: [],
    metadata: {
      assessor: "test"
    },
    ...overrides
  };
}

function calendarArtifactRecord(overrides: Partial<PlannerArtifactRecord> = {}): PlannerArtifactRecord {
  const startTime = typeof overrides.sourceData?.startTime === "string" ? overrides.sourceData.startTime : "2026-06-01T16:00:00.000Z";
  const id = overrides.id ?? `planner-google-calendar-acct_google-${String(overrides.sourceId ?? "event").replace(/[^a-z0-9]+/gi, "-")}`;
  return {
    id,
    source: "google-calendar",
    sourceId: overrides.sourceId ?? id,
    accountId: "acct_google",
    title: overrides.title ?? "Calendar event",
    bodyPreview: overrides.bodyPreview ?? "",
    sender: "calendar@example.com",
    receivedAt: overrides.receivedAt ?? startTime,
    etag: "",
    isRedacted: false,
    sourceData: {
      startTime,
      endTime: typeof overrides.sourceData?.endTime === "string" ? overrides.sourceData.endTime : "2026-06-01T17:00:00.000Z",
      calendarId: "primary",
      ...overrides.sourceData
    },
    assessment: {
      itemType: "meeting",
      excluded: false,
      priority: "medium",
      actionItems: [],
      summary: overrides.title ?? "Calendar event",
      keyPoints: [],
      assessedAt: "2026-05-26T10:00:00.000Z",
      memoryCandidates: [],
      metadata: {}
    },
    override: {},
    status: "active",
    createdAt: "2026-05-26T10:00:00.000Z",
    updatedAt: "2026-05-26T10:00:00.000Z",
    ...overrides
  };
}

test("planner service validates and ingests source artifacts into planner knowledge", async () => {
  const { baseDir, database, service, knowledgeStore } = await createPlannerServiceContext();
  try {
    const artifact = sourceArtifact();
    const expectedArtifactId = plannerArtifactId(artifact.source, artifact.accountId, artifact.sourceId);
    const output = await service.ingestArtifact({
      artifact,
      assessment: assessment()
    });

    assert.equal(output.wasDuplicate, false);
    assert.equal(output.artifact.id, expectedArtifactId);
    assert.equal(output.knowledgeCollectionId, plannerKnowledgeCollectionId("gmail", "acct_google"));
    assert.equal(output.knowledgeDocumentId, expectedArtifactId);

    const stored = database.getPlannerArtifact(expectedArtifactId);
    assert.equal(stored?.knowledgeCollectionId, output.knowledgeCollectionId);
    assert.equal(stored?.knowledgeDocumentId, output.knowledgeDocumentId);
    assert.equal(stored?.sourceData.threadId, "thread_123");
    assert.equal(stored?.assessment?.priority, "high");

    const results = await knowledgeStore.search({
      query: "alpha proposal decision",
      collectionIds: [output.knowledgeCollectionId],
      filters: {
        artifactId: expectedArtifactId,
        source: "gmail",
        accountId: "acct_google",
        itemType: "task",
        priority: "high",
        people: "jordan@example.com"
      }
    });
    assert.equal(results.length, 1);
    assert.equal(results[0]?.documentId, expectedArtifactId);
    assert.equal(results[0]?.sourceType, "planner:gmail");
    assert.match(results[0]?.sourceUri ?? "", /^aegis:\/\/planner\/artifacts\//);
    assert.match(results[0]?.text ?? "", /alpha proposal/);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner artifact ids stay bounded for long external source ids", async () => {
  const { baseDir, database, service, knowledgeStore } = await createPlannerServiceContext();
  try {
    const longGoogleEventId = "_60q30c1g60o30e1i60o4ac1g60rj8gpl88rj2c1h84s34h9g60s30c1g60o30c1g64sj0ghk70qkaea38opk8gpg64o30c1g60o30c1g60o30c1g60o32c1g60o30c1g8oqj2d9h6cokahi375134g9k8p144dhm6gr3cd2264p3ig9k74q0";
    const artifact = sourceArtifact({
      source: "google-calendar",
      sourceId: longGoogleEventId,
      accountId: "oauth_63b8f1f8-5d23-418e-aebd-afb860b44864",
      title: "Teams Interview",
      body: "Calendar event",
      rawData: {
        startTime: "2026-06-05T16:00:00.000Z",
        endTime: "2026-06-05T16:30:00.000Z",
        calendarId: "primary"
      }
    });
    const expectedArtifactId = plannerArtifactId(artifact.source, artifact.accountId, artifact.sourceId);

    assert.ok(expectedArtifactId.length < 180);
    assert.match(expectedArtifactId, /7546690a$/);

    const output = await service.ingestArtifact({
      artifact,
      assessment: assessment({ itemType: "meeting", actionItems: [], summary: "Calendar meeting." })
    });

    assert.equal(output.artifact.id, expectedArtifactId);
    assert.equal(output.knowledgeDocumentId, expectedArtifactId);
    assert.equal(database.getPlannerArtifact(expectedArtifactId)?.title, "Teams Interview");
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner service dedupes artifacts and replaces knowledge text on reingest", async () => {
  const { baseDir, database, service, knowledgeStore } = await createPlannerServiceContext();
  try {
    const artifact = sourceArtifact();
    assert.equal(service.hasSourceArtifact(artifact), false);
    const first = await service.ingestArtifact({
      artifact,
      assessment: assessment()
    });
    assert.equal(service.hasSourceArtifact(artifact), true);

    const second = await service.ingestArtifact({
      artifact: sourceArtifact({
        body: "Updated beta proposal notes replaced the earlier alpha proposal text.",
        etag: "etag-2"
      })
    });
    assert.equal(second.wasDuplicate, true);
    assert.equal(second.knowledgeDocumentId, first.knowledgeDocumentId);

    const stored = database.getPlannerArtifact(first.artifact.id);
    assert.equal(stored?.etag, "etag-2");
    assert.equal(stored?.assessment?.summary, "Jordan asked for a proposal review.");
    assert.equal(stored?.createdAt, "2026-05-24T12:00:00.000Z");
    assert.equal(stored?.updatedAt, "2026-05-24T12:02:00.000Z");

    const snapshot = await knowledgeStore.snapshot({ collectionId: first.knowledgeCollectionId });
    assert.equal(snapshot.documentCount, 1);
    assert.equal(snapshot.chunkCount, 1);
    const results = await knowledgeStore.search({
      query: "beta proposal",
      collectionIds: [first.knowledgeCollectionId],
      filters: {
        artifactId: first.artifact.id
      }
    });
    assert.equal(results.length, 1);
    assert.match(results[0]?.text ?? "", /Updated beta proposal/);
    assert.doesNotMatch(results[0]?.text ?? "", /Please review the alpha proposal before Friday/);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner service records refresh run lifecycle accounting", async () => {
  const { baseDir, database, service } = await createPlannerServiceContext();
  try {
    const started = service.startRefreshRun({
      id: "planner_refresh_test",
      source: "gmail",
      accountId: "acct_google",
      metadata: {
        force: false
      }
    });
    assert.equal(started.status, "running");
    assert.equal(started.processedCount, 0);

    const completed = service.completeRefreshRun({
      runId: "planner_refresh_test",
      processedCount: 7,
      skippedCount: 2,
      errorCount: 1,
      metadata: {
        cursor: "cursor_123"
      }
    });

    assert.equal(completed.status, "completed");
    assert.equal(completed.completedAt, "2026-05-24T12:01:00.000Z");
    assert.equal(completed.processedCount, 7);
    assert.deepEqual(completed.metadata, {
      force: false,
      cursor: "cursor_123"
    });
    assert.equal(database.getPlannerRefreshRun("planner_refresh_test")?.status, "completed");
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner service assesses artifacts with model gateway JSON and assessor metadata", async () => {
  const { baseDir, database, knowledgeStore } = await createPlannerServiceContext();
  const requests: ModelGatewayRequest[] = [];
  const gateway: ModelGateway = {
    async generate(request) {
      requests.push(request);
      return {
        provider: "codex",
        model: request.run.workerModel ?? "test-model",
        text: JSON.stringify({
          itemType: "task",
          excluded: false,
          priority: "high",
          actionItems: ["Review the alpha proposal."],
          summary: "Jordan asked for proposal review.",
          keyPoints: ["Decision needed before Friday."],
          memoryCandidates: [{
            type: "project",
            scope: "project",
            category: "project-fact",
            content: "The alpha proposal needs review before Friday.",
            confidence: 0.82,
            tags: ["alpha"],
            metadata: { source: "model" }
          }],
          metadata: { confidence: 0.9 }
        })
      };
    }
  };
  const service = new PlannerService({
    database,
    knowledgeStore,
    modelGateway: gateway,
    assessment: {
      provider: "codex",
      model: "gpt-test",
      repoPath: baseDir
    },
    now: () => "2026-05-24T12:00:00.000Z"
  });
  try {
    const result = await service.assessArtifact({
      artifact: sourceArtifact(),
      sourceHints: ["Favor explicit action requests."]
    });
    assert.equal(result.itemType, "task");
    assert.equal(result.assessedAt, "2026-05-24T12:00:00.000Z");
    assert.equal(result.metadata.confidence, 0.9);
    assert.deepEqual(result.metadata.assessor, {
      promptKind: "planner.assessment",
      assessmentMode: "model",
      provider: "codex",
      model: "gpt-test",
      promptVersion: PLANNER_ASSESSMENT_PROMPT_VERSION,
      fallback: false,
      attempt: 1,
      assessedAt: "2026-05-24T12:00:00.000Z"
    });
    assert.equal(requests.length, 1);
    assert.equal(requests[0]?.format, "json");
    assert.equal(requests[0]?.promptKind, "planner.assessment");
    assert.match(requests[0]?.userPrompt ?? "", /Gmail guidance/);
    assert.match(requests[0]?.userPrompt ?? "", /Favor explicit action requests/);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner service fails visibly for invalid model assessment output", async () => {
  const { baseDir, database, knowledgeStore } = await createPlannerServiceContext();
  const gateway: ModelGateway = {
    async generate() {
      return {
        provider: "codex",
        model: "test-model",
        text: JSON.stringify({
          itemType: "reminder",
          excluded: false,
          priority: "urgent",
          actionItems: [],
          summary: "Invalid enum output."
        })
      };
    }
  };
  const service = new PlannerService({
    database,
    knowledgeStore,
    modelGateway: gateway,
    assessment: {
      maxAttempts: 1
    },
    now: () => "2026-05-24T12:00:00.000Z"
  });
  try {
    await assert.rejects(() => service.assessArtifact({ artifact: sourceArtifact() }), /Invalid enum value/);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner service uses heuristic fallback only when explicitly enabled", async () => {
  const { baseDir, database, knowledgeStore } = await createPlannerServiceContext();
  let calls = 0;
  const gateway: ModelGateway = {
    async generate() {
      calls += 1;
      return {
        provider: "codex",
        model: "test-model",
        text: "not json"
      };
    }
  };
  const service = new PlannerService({
    database,
    knowledgeStore,
    modelGateway: gateway,
    assessment: {
      maxAttempts: 1,
      heuristicFallback: true
    },
    now: () => "2026-05-24T12:00:00.000Z"
  });
  try {
    const result = await service.assessArtifact({ artifact: sourceArtifact() });
    assert.equal(calls, 1);
    assert.equal(result.itemType, "task");
    assert.equal(result.metadata.assessor && (result.metadata.assessor as { fallback?: unknown }).fallback, true);
    assert.equal(
      result.metadata.assessor && (result.metadata.assessor as { assessmentMode?: unknown }).assessmentMode,
      "heuristic-fallback"
    );
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner service batches model assessments by source id", async () => {
  const { baseDir, database, knowledgeStore } = await createPlannerServiceContext();
  const requests: ModelGatewayRequest[] = [];
  const gateway: ModelGateway = {
    async generate(request) {
      requests.push(request);
      assert.equal(request.promptKind, "planner.assessment.batch");
      assert.match(request.userPrompt, /batch-email-1/);
      assert.match(request.userPrompt, /batch-email-2/);
      return {
        provider: "codex",
        model: "test-batch-model",
        text: JSON.stringify({
          assessments: [{
            sourceId: "batch-email-1",
            assessment: {
              itemType: "task",
              excluded: false,
              priority: "high",
              actionItems: ["Review the batch launch plan"],
              summary: "Batch launch plan needs review.",
              keyPoints: ["Launch plan"],
              memoryCandidates: [],
              metadata: {}
            }
          }, {
            sourceId: "batch-email-2",
            assessment: {
              itemType: "informational",
              excluded: false,
              priority: "low",
              actionItems: [],
              summary: "Batch FYI.",
              keyPoints: ["FYI"],
              memoryCandidates: [],
              metadata: {}
            }
          }]
        })
      };
    }
  };
  const service = new PlannerService({
    database,
    knowledgeStore,
    modelGateway: gateway,
    assessment: { repoPath: baseDir, batchSize: 2 },
    now: () => "2026-05-24T12:00:00.000Z"
  });
  try {
    const assessments = await service.assessArtifacts({
      artifacts: [
        sourceArtifact({ sourceId: "batch-email-1", title: "Batch launch plan" }),
        sourceArtifact({ sourceId: "batch-email-2", title: "Batch FYI" })
      ],
      sourceHints: ["gmail"]
    });
    assert.equal(assessments.length, 2);
    assert.equal(assessments[0]?.itemType, "task");
    assert.equal(assessments[1]?.itemType, "informational");
    assert.equal((assessments[0]?.metadata.assessor as { promptKind?: unknown }).promptKind, "planner.assessment.batch");
    assert.equal(requests.length, 1);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner service batch assessment falls back heuristically when enabled", async () => {
  const { baseDir, database, knowledgeStore } = await createPlannerServiceContext();
  const gateway: ModelGateway = {
    async generate() {
      throw new Error("batch model unavailable");
    }
  };
  const service = new PlannerService({
    database,
    knowledgeStore,
    modelGateway: gateway,
    assessment: { repoPath: baseDir, batchSize: 2, heuristicFallback: true },
    now: () => "2026-05-24T12:00:00.000Z"
  });
  try {
    const assessments = await service.assessArtifacts({
      artifacts: [
        sourceArtifact({ sourceId: "fallback-email-1", title: "Fallback action", body: "Please review the launch plan." }),
        sourceArtifact({ sourceId: "fallback-email-2", title: "Fallback FYI", body: "Newsletter update." })
      ],
      sourceHints: ["gmail"]
    });
    assert.equal(assessments.length, 2);
    assert.equal((assessments[0]?.metadata.assessor as { fallback?: unknown }).fallback, true);
    assert.match(JSON.stringify(assessments[0]?.metadata), /batch model unavailable/);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner ask rewrites relative dates and uses gated model synthesis", async () => {
  const { baseDir, database, knowledgeStore } = await createPlannerServiceContext();
  const requests: ModelGatewayRequest[] = [];
  const gateway: ModelGateway = {
    async generate(request) {
      requests.push(request);
      assert.equal(request.promptKind, "planner.answer");
      assert.match(request.userPrompt, /2026-05-25/);
      return {
        provider: "codex",
        model: "test-answer-model",
        text: JSON.stringify({
          answer: "The next appointment in the planner context is Launch review today at 2:00 PM. I don't see any separate prep appointment named Launch in the provided context."
        })
      };
    }
  };
  const service = new PlannerService({
    database,
    knowledgeStore,
    modelGateway: gateway,
    assessment: { repoPath: baseDir },
    now: () => "2026-05-25T10:00:00.000Z"
  });
  try {
    const artifact = sourceArtifact({
      source: "google-calendar",
      sourceId: "launch-review",
      accountId: "acct_calendar",
      title: "Launch review",
      body: "Review launch readiness.",
      sender: "manager@example.com",
      receivedAt: "2026-05-25T21:00:00.000Z",
      rawData: {
        startTime: "2026-05-25T21:00:00.000Z",
        endTime: "2026-05-25T21:30:00.000Z",
        location: "Zoom"
      }
    });
    await service.ingestArtifact({
      artifact,
      assessment: assessment({
        itemType: "meeting",
        priority: "medium",
        actionItems: [],
        summary: "Calendar meeting: Launch review."
      })
    });

    const answer = await service.ask({
      messages: [{ role: "user", content: "What meetings do I have today?" }],
      sources: ["google-calendar"],
      itemTypes: [],
      stream: false,
      k: 3
    });
    assert.equal(answer.metadata.generatedBy, "model");
    assert.match(answer.metadata.rewrittenQuery ?? "", /2026-05-25/);
    assert.match(answer.metadata.from ?? "", /2026-05-25/);
    assert.equal(answer.citations[0]?.title, "Launch review");
    assert.match(answer.answer, /next appointment you have on your calendar is Launch review today at 2:00 PM/i);
    assert.match(answer.answer, /appointment for Launch/i);
    assert.doesNotMatch(answer.answer, /planner context|provided context/i);
    assert.equal(requests.length, 1);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner ask falls back to deterministic answer when model synthesis fails", async () => {
  const { baseDir, database, knowledgeStore } = await createPlannerServiceContext();
  const gateway: ModelGateway = {
    async generate() {
      throw new Error("model unavailable");
    }
  };
  const service = new PlannerService({
    database,
    knowledgeStore,
    modelGateway: gateway,
    assessment: { repoPath: baseDir },
    now: () => "2026-05-25T10:00:00.000Z"
  });
  try {
    await service.ingestArtifact({
      artifact: sourceArtifact({
        sourceId: "fallback-launch-plan",
        title: "Launch plan",
        body: "The launch plan is ready for review.",
        receivedAt: "2026-05-25T09:00:00.000Z"
      }),
      assessment: assessment({
        itemType: "informational",
        actionItems: [],
        summary: "Launch plan reference."
      })
    });

    const answer = await service.ask({
      messages: [{ role: "user", content: "What should I know about the launch plan?" }],
      sources: ["gmail"],
      itemTypes: [],
      stream: false,
      k: 3
    });
    assert.equal(answer.metadata.generatedBy, "deterministic");
    assert.match(answer.metadata.modelFallbackReason ?? "", /model unavailable/);
    assert.match(answer.answer, /Launch plan/);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner ask includes direct future calendar matches when knowledge retrieval misses", async () => {
  const { baseDir, database, knowledgeStore } = await createPlannerServiceContext();
  const service = new PlannerService({
    database,
    knowledgeStore,
    now: () => "2026-05-26T18:45:00.000Z"
  });
  try {
    database.upsertPlannerArtifact(calendarArtifactRecord({
      id: "calendar-dr-apt",
      sourceId: "dr-apt",
      title: "Dr Apt",
      receivedAt: "2026-05-27T20:30:00.000Z",
      sourceData: {
        startTime: "2026-05-27T20:30:00.000Z",
        endTime: "2026-05-27T21:30:00.000Z",
        calendarId: "primary"
      }
    }));
    database.upsertPlannerArtifact(calendarArtifactRecord({
      id: "calendar-ozzy-grooming",
      sourceId: "ozzy-grooming",
      title: "Ozzy grooming",
      receivedAt: "2026-06-01T16:00:00.000Z",
      sourceData: {
        startTime: "2026-06-01T16:00:00.000Z",
        endTime: "2026-06-01T18:00:00.000Z",
        calendarId: "primary",
        location: "Oh My Dog! Grooming"
      }
    }));

    const answer = await service.ask({
      messages: [{ role: "user", content: "Whens Ozzys next grooming apt?" }],
      sources: ["google-calendar"],
      itemTypes: [],
      stream: false,
      k: 3
    });

    assert.equal(answer.citations[0]?.artifactId, "calendar-ozzy-grooming");
    assert.match(answer.answer, /Ozzy grooming/i);
    assert.match(answer.answer, /Jun 1/i);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner service materializes only durable memory candidate suggestions with provenance", async () => {
  const { baseDir, database, service } = await createPlannerServiceContext();
  try {
    const artifact = sourceArtifact({ sourceId: "memory-source" });
    const first = await service.ingestArtifact({
      artifact,
      assessment: assessment({
        itemType: "informational",
        priority: "medium",
        actionItems: [],
        memoryCandidates: [{
          type: "user-preference",
          scope: "project",
          category: "preference",
          content: "User prefers proposal reviews to be tracked in Planner.",
          confidence: 0.8,
          tags: ["proposal"],
          metadata: { extractedFrom: "assessment" }
        }, {
          type: "guidance",
          scope: "project",
          category: "task-intent",
          content: "Review this specific proposal.",
          confidence: 0.9,
          tags: ["transient"],
          metadata: {}
        }, {
          type: "project",
          scope: "project",
          category: "noise",
          content: "Ignore this automated footer.",
          confidence: 0.9,
          tags: ["noise"],
          metadata: {}
        }]
      })
    });
    await service.ingestArtifact({
      artifact: sourceArtifact({ sourceId: "memory-source", etag: "etag-2" }),
      assessment: assessment({
        itemType: "informational",
        priority: "medium",
        actionItems: [],
        memoryCandidates: [{
          type: "user-preference",
          scope: "project",
          category: "preference",
          content: "User prefers proposal reviews to be tracked in Planner.",
          confidence: 0.8,
          tags: ["proposal"],
          metadata: { extractedFrom: "assessment" }
        }]
      })
    });

    const candidates = database.listMemoryCandidates();
    assert.equal(candidates.length, 1);
    const candidate = candidates[0]!;
    assert.equal(candidate.type, "user-preference");
    assert.equal(candidate.status, "candidate");
    assert.equal(candidate.source, "coordinator");
    assert.deepEqual(candidate.evidenceEventIds, [first.artifact.id]);
    assert.ok(candidate.tags.includes("planner-source"));
    assert.ok(candidate.tags.includes("gmail"));
    assert.ok(candidate.tags.includes("account:acct_google"));
    assert.ok(candidate.tags.includes("preference"));
    assert.ok(candidate.tags.includes("proposal"));
    assert.equal(candidate.metadata.plannerArtifactId, first.artifact.id);
    assert.equal(candidate.metadata.sourceId, "memory-source");
    assert.equal(candidate.metadata.accountId, "acct_google");
    assert.equal(candidate.metadata.knowledgeDocumentId, first.knowledgeDocumentId);
    assert.equal(candidate.metadata.extractedFrom, "assessment");
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner service projects assessment action items into durable derived tasks", async () => {
  const { baseDir, database, service } = await createPlannerServiceContext();
  try {
    const artifact = sourceArtifact();
    const first = await service.ingestArtifact({
      artifact,
      assessment: assessment({
        actionItems: ["Review the alpha proposal.", "Reply to Jordan."],
        summary: "Jordan needs proposal follow-up."
      })
    });
    const reviewTaskId = plannerDerivedTaskId(first.artifact.id, "Review the alpha proposal.");
    const replyTaskId = plannerDerivedTaskId(first.artifact.id, "Reply to Jordan.");
    let tasks = database.listPlannerTasks({ artifactId: first.artifact.id });
    assert.deepEqual(tasks.map((task) => task.id).sort(), [replyTaskId, reviewTaskId].sort());
    assert.equal(tasks.find((task) => task.id === reviewTaskId)?.metadata.knowledgeDocumentId, first.knowledgeDocumentId);

    database.updatePlannerTaskState(reviewTaskId, "done", "2026-05-24T13:00:00.000Z", "2026-05-24T13:00:00.000Z");
    database.schedulePlannerTask(reviewTaskId, "2026-05-26", "2026-05-29", "2026-05-24T13:05:00.000Z");
    await service.ingestArtifact({
      artifact: sourceArtifact({ etag: "etag-2" }),
      assessment: assessment({
        actionItems: ["Review the alpha proposal.", "Schedule a launch meeting."],
        summary: "Jordan needs proposal follow-up and a launch meeting."
      })
    });

    const meetingTaskId = plannerDerivedTaskId(first.artifact.id, "Schedule a launch meeting.");
    tasks = database.listPlannerTasks({ artifactId: first.artifact.id, limit: 10 });
    assert.equal(tasks.find((task) => task.id === reviewTaskId)?.state, "done");
    assert.equal(tasks.find((task) => task.id === reviewTaskId)?.completedAt, "2026-05-24T13:00:00.000Z");
    assert.equal(tasks.find((task) => task.id === reviewTaskId)?.scheduledDate, "2026-05-26");
    assert.equal(tasks.find((task) => task.id === reviewTaskId)?.dueDate, "2026-05-29");
    assert.equal(tasks.find((task) => task.id === replyTaskId)?.state, "archived");
    assert.equal(tasks.find((task) => task.id === meetingTaskId)?.state, "open");
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner service respects classification override without deleting source assessment", async () => {
  const { baseDir, database, service } = await createPlannerServiceContext();
  try {
    const output = await service.ingestArtifact({
      artifact: sourceArtifact({ sourceId: "override-source" }),
      assessment: assessment({
        itemType: "task",
        actionItems: ["Review the alpha proposal."]
      })
    });
    const taskId = plannerDerivedTaskId(output.artifact.id, "Review the alpha proposal.");
    assert.equal(database.getPlannerTask(taskId)?.state, "open");

    const overridden = {
      ...output.artifact,
      override: {
        itemType: "informational"
      },
      updatedAt: "2026-05-24T13:00:00.000Z"
    };
    database.upsertPlannerArtifact(overridden);
    service.projectTasksForArtifact(overridden);

    const stored = database.getPlannerArtifact(output.artifact.id);
    assert.equal(stored?.assessment?.itemType, "task");
    assert.equal(stored?.override.itemType, "informational");
    assert.equal(database.getPlannerTask(taskId)?.state, "archived");
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner service does not project tasks for excluded or discarded artifacts", async () => {
  const { baseDir, database, service } = await createPlannerServiceContext();
  try {
    const output = await service.ingestArtifact({
      artifact: sourceArtifact({ sourceId: "discarded" }),
      assessment: assessment({
        itemType: "discard",
        excluded: true,
        actionItems: ["Ignore this promotional message."]
      })
    });
    assert.equal(database.listPlannerTasks({ artifactId: output.artifact.id }).length, 0);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
