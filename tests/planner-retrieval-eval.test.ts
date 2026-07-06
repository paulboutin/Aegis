import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { KnowledgeStoreProvider, createKnowledgeStore, createLocalKnowledgeStore } from "../src/knowledge";

test("planner fixture corpus passes local retrieval eval cases", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-planner-retrieval-eval-"));
  try {
    const store = createLocalKnowledgeStore(path.join(baseDir, "knowledge"));
    const fixture = await ingestPlannerRetrievalFixture(store);
    await assertPlannerRetrievalFixturePasses(store, fixture.gmailCollection.id, fixture.calendarCollection.id);

    const noContext = await store.search({
      query: "dentist cleaning",
      collectionIds: [fixture.gmailCollection.id, fixture.calendarCollection.id],
      filters: {
        source: "google-calendar",
        itemType: "task"
      },
      limit: 3
    });
    assert.equal(noContext.length, 0);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner retrieval eval compares configured optional backends when available", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-planner-retrieval-optional-"));
  const calls: Array<{ method?: string; url?: string; body?: unknown }> = [];
  const elasticsearch = http.createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    request.on("end", () => {
      const bodyText = Buffer.concat(chunks).toString("utf8");
      const body = bodyText && request.headers["content-type"] === "application/x-ndjson"
        ? bodyText
        : bodyText ? JSON.parse(bodyText) : undefined;
      calls.push({ method: request.method, url: request.url, body });
      response.setHeader("content-type", "application/json");
      if (request.method === "POST" && request.url?.endsWith("/_search")) {
        response.end(JSON.stringify({
          hits: {
            hits: plannerRetrievalFixtureHits()
          }
        }));
        return;
      }
      if (request.method === "POST" && request.url?.startsWith("/_bulk")) {
        response.end(JSON.stringify({ errors: false, items: [] }));
        return;
      }
      response.end(JSON.stringify({ acknowledged: true }));
    });
  });
  await new Promise<void>((resolve) => elasticsearch.listen(0, "127.0.0.1", resolve));

  try {
    const address = elasticsearch.address();
    assert.ok(address && typeof address === "object");
    const elasticsearchStore = createKnowledgeStore(path.join(baseDir, "es-knowledge"), {
      backend: "elasticsearch",
      elasticsearch: {
        url: `http://127.0.0.1:${address.port}`,
        indexPrefix: "aegis-eval",
        failOpen: false
      }
    });
    const esFixture = await ingestPlannerRetrievalFixture(elasticsearchStore);
    await assertPlannerRetrievalFixturePasses(elasticsearchStore, esFixture.gmailCollection.id, esFixture.calendarCollection.id);
    assert.ok(calls.some((call) => call.method === "POST" && call.url?.endsWith("/_search")));

    const lanceDbStore = createKnowledgeStore(path.join(baseDir, "lancedb-knowledge"), { backend: "lancedb" });
    const lanceFixture = await ingestPlannerRetrievalFixture(lanceDbStore);
    await assertPlannerRetrievalFixturePasses(lanceDbStore, lanceFixture.gmailCollection.id, lanceFixture.calendarCollection.id);
  } finally {
    await new Promise<void>((resolve, reject) => elasticsearch.close((error) => error ? reject(error) : resolve()));
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

async function ingestPlannerRetrievalFixture(store: KnowledgeStoreProvider): Promise<{
  gmailCollection: { id: string };
  calendarCollection: { id: string };
}> {
  const gmailCollection = await store.upsertCollection({
    id: "planner-gmail-acct-google",
    scope: "project",
    label: "Planner Gmail fixture",
    metadata: {
      planner: true,
      source: "gmail",
      accountId: "acct_google"
    }
  });
  const calendarCollection = await store.upsertCollection({
    id: "planner-google-calendar-acct-google",
    scope: "project",
    label: "Planner Calendar fixture",
    metadata: {
      planner: true,
      source: "google-calendar",
      accountId: "acct_google"
    }
  });

  await store.ingest({
    collectionId: gmailCollection.id,
    documents: [{
      id: "planner-gmail-launch-plan",
      text: "Gmail from Jordan: please review the launch plan before Friday. The launch plan needs legal approval and a final pricing pass.",
      sourceUri: "aegis://planner/artifacts/planner-gmail-launch-plan",
      sourceType: "gmail",
      capturedAt: "2026-05-14T20:54:24.000Z",
      metadata: {
        planner: true,
        source: "gmail",
        accountId: "acct_google",
        artifactId: "planner-gmail-launch-plan",
        itemType: "task",
        priority: "high",
        receivedAt: "2026-05-14T20:54:24.000Z"
      }
    }, {
      id: "planner-gmail-hybrid-cars",
      text: "Newsletter: ranking affordable hybrid cars and compact SUVs for summer buyers.",
      sourceUri: "aegis://planner/artifacts/planner-gmail-hybrid-cars",
      sourceType: "gmail",
      capturedAt: "2026-05-23T18:09:23.000Z",
      metadata: {
        planner: true,
        source: "gmail",
        accountId: "acct_google",
        artifactId: "planner-gmail-hybrid-cars",
        itemType: "informational",
        priority: "low",
        receivedAt: "2026-05-23T18:09:23.000Z"
      }
    }]
  });

  await store.ingest({
    collectionId: calendarCollection.id,
    documents: [{
      id: "planner-calendar-launch-review",
      text: "Calendar event: Launch review is scheduled for May 20 2026 from 10:00 AM to 11:00 AM with teammate@example.com.",
      sourceUri: "aegis://planner/artifacts/planner-calendar-launch-review",
      sourceType: "google-calendar",
      capturedAt: "2026-05-20T17:00:00.000Z",
      metadata: {
        planner: true,
        source: "google-calendar",
        accountId: "acct_google",
        artifactId: "planner-calendar-launch-review",
        itemType: "meeting",
        priority: "high",
        receivedAt: "2026-05-20T17:00:00.000Z"
      }
    }, {
      id: "planner-calendar-ozzy-grooming",
      text: "Calendar event: Ozzy grooming appointment is scheduled for Jun 1 2026 at 9:00 AM at Oh My Dog Grooming.",
      sourceUri: "aegis://planner/artifacts/planner-calendar-ozzy-grooming",
      sourceType: "google-calendar",
      capturedAt: "2026-06-01T16:00:00.000Z",
      metadata: {
        planner: true,
        source: "google-calendar",
        accountId: "acct_google",
        artifactId: "planner-calendar-ozzy-grooming",
        itemType: "meeting",
        priority: "medium",
        receivedAt: "2026-06-01T16:00:00.000Z"
      }
    }]
  });

  return { gmailCollection, calendarCollection };
}

async function assertPlannerRetrievalFixturePasses(
  store: KnowledgeStoreProvider,
  gmailCollectionId: string,
  calendarCollectionId: string
): Promise<void> {
  const evaluation = await store.evaluateRetrieval({
    limit: 3,
    queries: [{
      query: "Jordan launch plan legal approval",
      expectedText: "please review the launch plan before Friday",
      collectionIds: [gmailCollectionId],
      filters: {
        source: "gmail",
        itemType: "task"
      }
    }, {
      query: "Launch review May 20 teammate",
      expectedText: "Launch review is scheduled for May 20 2026",
      collectionIds: [calendarCollectionId],
      filters: {
        source: "google-calendar",
        itemType: "meeting",
        receivedAt: {
          from: "2026-05-01T00:00:00.000Z",
          to: "2026-05-31T23:59:59.999Z"
        }
      }
    }, {
      query: "Ozzy next grooming appointment",
      expectedText: "Ozzy grooming appointment is scheduled for Jun 1 2026",
      collectionIds: [gmailCollectionId, calendarCollectionId],
      filters: {
        accountId: "acct_google"
      }
    }]
  });
  assert.equal(evaluation.queryCount, 3);
  assert.equal(evaluation.passedCount, 3);
}

function plannerRetrievalFixtureHits(): Array<{ _score: number; _source: Record<string, unknown> }> {
  return [{
    _score: 5,
    _source: {
      collectionId: "planner-gmail-acct-google",
      collectionScope: "project",
      documentId: "planner-gmail-launch-plan",
      chunkId: "planner-gmail-launch-plan-chunk-1",
      text: "Gmail from Jordan: please review the launch plan before Friday. The launch plan needs legal approval and a final pricing pass.",
      metadata: {
        source: "gmail",
        accountId: "acct_google",
        itemType: "task"
      },
      sourceType: "gmail",
      capturedAt: "2026-05-14T20:54:24.000Z"
    }
  }, {
    _score: 4,
    _source: {
      collectionId: "planner-google-calendar-acct-google",
      collectionScope: "project",
      documentId: "planner-calendar-launch-review",
      chunkId: "planner-calendar-launch-review-chunk-1",
      text: "Calendar event: Launch review is scheduled for May 20 2026 from 10:00 AM to 11:00 AM with teammate@example.com.",
      metadata: {
        source: "google-calendar",
        accountId: "acct_google",
        itemType: "meeting",
        receivedAt: "2026-05-20T17:00:00.000Z"
      },
      sourceType: "google-calendar",
      capturedAt: "2026-05-20T17:00:00.000Z"
    }
  }, {
    _score: 3,
    _source: {
      collectionId: "planner-google-calendar-acct-google",
      collectionScope: "project",
      documentId: "planner-calendar-ozzy-grooming",
      chunkId: "planner-calendar-ozzy-grooming-chunk-1",
      text: "Calendar event: Ozzy grooming appointment is scheduled for Jun 1 2026 at 9:00 AM at Oh My Dog Grooming.",
      metadata: {
        source: "google-calendar",
        accountId: "acct_google",
        itemType: "meeting",
        receivedAt: "2026-06-01T16:00:00.000Z"
      },
      sourceType: "google-calendar",
      capturedAt: "2026-06-01T16:00:00.000Z"
    }
  }];
}
