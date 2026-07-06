import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  DeleteKnowledgeInput,
  DeleteKnowledgeOutput,
  IngestKnowledgeInput,
  KnowledgeCollection,
  KnowledgeSearchInput,
  KnowledgeSearchResult,
  MarketMetricQueryInput,
  MarketMetricRecord,
  MarketMetricRecordInput,
  ReindexKnowledgeInput,
  ReindexKnowledgeOutput,
  RetrievalEvalInput,
  RetrievalEvalOutput,
  SnapshotKnowledgeInput,
  SnapshotKnowledgeOutput,
  SpecialistCollectionInput,
  SpecialistCollectionOutput,
  UpsertKnowledgeCollectionInput,
  createKnowledgeStore,
  createLocalKnowledgeStore,
  listEmbeddingProviders,
  listKnowledgeBackends
} from "../src/knowledge";
import { RunRecord, TaskContract } from "../src/shared/types";
import { ToolHandlerContext, createToolRegistry } from "../src/tools";
import { CommandVerifier } from "../src/verifiers";
import { WorkspaceManager } from "../src/workspace";

async function createKnowledgeToolContext(): Promise<{ baseDir: string; context: ToolHandlerContext }> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-knowledge-"));
  const timestamp = new Date().toISOString();
  const run: RunRecord = {
    id: "run_knowledge",
    workflowTemplateId: "knowledge-rag",
    workerProvider: "codex",
    workerModel: "test-model",
    status: "running",
    currentStage: "execute",
    goal: "Exercise local knowledge tools.",
    workspacePath: path.join(baseDir, ".agent-harness", "runs", "run_knowledge"),
    repoPath: path.join(baseDir, "repo"),
    verifierCommand: [process.execPath, "-e", "process.exit(0)"],
    requestExternalWrite: false,
    repairCount: 0,
    displayName: "knowledge tools",
    createdAt: timestamp,
    updatedAt: timestamp
  };
  const task: TaskContract = {
    id: "task_knowledge",
    runId: run.id,
    role: "researcher",
    objective: "Exercise local knowledge tools.",
    inputs: {},
    expectedOutputs: [],
    toolAllowlist: ["knowledge:read", "knowledge:write", "market:read", "market:write"],
    budget: {},
    verifier: {},
    stopConditions: [],
    escalationRules: [],
    status: "running",
    createdAt: timestamp,
    updatedAt: timestamp
  };
  const workspace = new WorkspaceManager();
  await fs.mkdir(run.repoPath, { recursive: true });
  await workspace.initializeWorkspace(run);
  return {
    baseDir,
    context: {
      run,
      task,
      workspace,
      verifier: new CommandVerifier()
    }
  };
}

test("local knowledge store creates scoped collections and persists indexed chunks", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-knowledge-store-"));
  try {
    const store = createLocalKnowledgeStore(path.join(baseDir, "knowledge"));
    const collection = await store.upsertCollection({
      id: "market-ai-tools",
      scope: "market",
      label: "AI tools market",
      metadata: {
        domain: "ai-tools",
        agentRole: "market-researcher"
      }
    });
    assert.equal(collection.id, "market-ai-tools");
    assert.equal(collection.scope, "market");

    const ingest = await store.ingest({
      collectionId: "market-ai-tools",
      documents: [{
        id: "pricing-snapshot",
        text: "Competitor Alpha raised pricing in Q1. Competitor Beta kept the free tier for small teams.",
        sourceUri: "local://market/pricing-snapshot",
        sourceType: "market-snapshot",
        metadata: {
          year: 2026,
          competitor: "alpha"
        }
      }]
    });
    assert.deepEqual(ingest.documentIds, ["pricing-snapshot"]);
    assert.equal(ingest.collection.documentCount, 1);
    assert.equal(ingest.collection.chunkCount, 1);

    const reopened = createLocalKnowledgeStore(path.join(baseDir, "knowledge"));
    const results = await reopened.search({
      query: "pricing free tier",
      collectionIds: ["market-ai-tools"],
      filters: {
        competitor: "alpha"
      }
    });
    assert.equal(results.length, 1);
    assert.equal(results[0]?.collectionScope, "market");
    assert.match(results[0]?.text ?? "", /free tier/);
    assert.equal(results[0]?.sourceType, "market-snapshot");
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("local knowledge search supports hybrid filters, document dedupe, min score, and diagnostics", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-knowledge-hybrid-"));
  try {
    const store = createLocalKnowledgeStore(path.join(baseDir, "knowledge"));
    await store.upsertCollection({
      id: "planner-gmail-acct",
      scope: "project",
      label: "Planner Gmail"
    });
    await store.ingest({
      collectionId: "planner-gmail-acct",
      chunkSize: 64,
      chunkOverlap: 0,
      documents: [{
        id: "artifact-alpha",
        text: "Acme renewal review with Lauren. Acme pricing and procurement follow-up.",
        sourceUri: "aegis://planner/gmail/artifact-alpha",
        sourceType: "planner:gmail",
        metadata: {
          source: "gmail",
          accountId: "acct-google",
          itemType: "task",
          priority: "high",
          receivedAt: "2026-05-20T12:00:00.000Z"
        }
      }, {
        id: "artifact-beta",
        text: "Calendar hold for internal planning with no customer context.",
        sourceUri: "aegis://planner/calendar/artifact-beta",
        sourceType: "planner:google-calendar",
        metadata: {
          source: "google-calendar",
          accountId: "acct-calendar",
          itemType: "meeting",
          priority: "medium",
          receivedAt: "2026-05-22T12:00:00.000Z"
        }
      }]
    });

    const filtered = await store.search({
      query: "Acme pricing",
      collectionIds: ["planner-gmail-acct"],
      filters: {
        source: { in: ["gmail"] },
        receivedAt: {
          gte: "2026-05-19T00:00:00.000Z",
          lte: "2026-05-21T00:00:00.000Z"
        },
        priority: "high"
      },
      dedupeBy: "document",
      minScore: 0.1,
      includeDiagnostics: true,
      limit: 5
    });

    assert.equal(filtered.length, 1);
    assert.equal(filtered[0]?.documentId, "artifact-alpha");
    assert.equal(filtered[0]?.keywordScore, 1);
    assert.equal(filtered[0]?.diagnostics?.rank, 1);
    assert.equal(filtered[0]?.diagnostics?.matchedFilterCount, 3);

    const tooStrict = await store.search({
      query: "Acme pricing",
      collectionIds: ["planner-gmail-acct"],
      minScore: 1
    });
    assert.equal(tooStrict.length, 0);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("knowledge tools expose collection upsert, ingestion, listing, and search", async () => {
  const { baseDir, context } = await createKnowledgeToolContext();
  try {
    const registry = createToolRegistry();
    const upsert = registry.get<UpsertKnowledgeCollectionInput, KnowledgeCollection>("knowledge.collection-upsert");
    const ingest = registry.get<IngestKnowledgeInput, { documentIds: string[]; chunkCount: number }>("knowledge.ingest");
    const collections = registry.get<void, KnowledgeCollection[]>("knowledge.collections");
    const search = registry.get<KnowledgeSearchInput, KnowledgeSearchResult[]>("knowledge.search");

    await upsert.handler({
      id: "research-local-rag",
      scope: "research",
      label: "Local RAG research",
      metadata: {
        topic: "local-rag",
        projectPath: context.run.repoPath
      }
    }, context);
    const ingestResult = await ingest.handler({
      collectionId: "research-local-rag",
      documents: [{
        text: "LanceDB and Qdrant are local-first vector options. Ollama can provide local embeddings.",
        metadata: {
          topic: "local-rag",
          tool: "vector"
        }
      }]
    }, context);
    assert.equal(ingestResult.documentIds.length, 1);
    assert.equal(ingestResult.chunkCount, 1);

    const collectionList = await collections.handler(undefined, context);
    assert.ok(collectionList.some((collection) => collection.id === "research-local-rag"));

    const results = await search.handler({
      query: "local vector embeddings",
      scopes: ["research"],
      filters: {
        topic: "local-rag"
      }
    }, context);
    assert.equal(results.length, 1);
    assert.equal(results[0]?.collectionId, "research-local-rag");
    assert.match(results[0]?.text ?? "", /Ollama/);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("knowledge store management supports snapshot, reindex, eval, and delete", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-knowledge-management-"));
  try {
    const store = createLocalKnowledgeStore(path.join(baseDir, "knowledge"));
    await store.upsertCollection({ id: "agent-security-reviewer", scope: "agent", label: "Security reviewer" });
    await store.ingest({
      collectionId: "agent-security-reviewer",
      documents: [{
        id: "owasp-rubric",
        text: "Security QA should check OWASP risks, dependency vulnerabilities, and secret handling.",
        metadata: { role: "security-reviewer" }
      }]
    });

    const snapshot = await store.snapshot({ collectionId: "agent-security-reviewer" });
    assert.equal(snapshot.collectionCount, 1);
    assert.equal(snapshot.documentCount, 1);
    assert.equal(snapshot.chunkCount, 1);

    const reindex = await store.reindex({ collectionId: "agent-security-reviewer" });
    assert.equal(reindex.documentCount, 1);
    assert.equal(reindex.embeddingProviderId, "local-hashing");

    const evaluation = await store.evaluateRetrieval({
      queries: [{
        query: "dependency vulnerability checks",
        expectedText: "dependency vulnerabilities",
        collectionIds: ["agent-security-reviewer"]
      }]
    });
    assert.deepEqual({
      queryCount: evaluation.queryCount,
      passedCount: evaluation.passedCount
    }, {
      queryCount: 1,
      passedCount: 1
    });

    const deletedDocument = await store.delete({
      collectionId: "agent-security-reviewer",
      documentId: "owasp-rubric"
    });
    assert.deepEqual(deletedDocument.deletedDocumentIds, ["owasp-rubric"]);
    assert.equal(deletedDocument.deletedCollection, false);

    const deletedCollection = await store.delete({ collectionId: "agent-security-reviewer" });
    assert.equal(deletedCollection.deletedCollection, true);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("knowledge provider catalogs expose local backend and embedding options", () => {
  assert.ok(listKnowledgeBackends().some((backend) => backend.id === "local-json" && backend.status === "available"));
  assert.ok(listKnowledgeBackends().some((backend) => backend.id === "lancedb"));
  assert.ok(listKnowledgeBackends().some((backend) => backend.id === "qdrant"));
  assert.ok(listKnowledgeBackends().some((backend) => backend.id === "elasticsearch" && backend.status === "configured-service-required"));
  assert.ok(listEmbeddingProviders().some((provider) => provider.id === "local-hashing" && provider.status === "available"));
  assert.ok(listEmbeddingProviders().some((provider) => provider.id === "ollama"));
});

test("elasticsearch knowledge backend remains optional and falls back to local search", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-elasticsearch-"));
  try {
    const store = createKnowledgeStore(path.join(baseDir, "knowledge"), {
      backend: "elasticsearch",
      elasticsearch: {
        indexPrefix: "aegis-test",
        failOpen: true
      }
    });
    const collection = await store.upsertCollection({
      id: "planner-calendar-acct",
      scope: "project",
      label: "Planner Calendar"
    });
    assert.equal(collection.metadata.backendId, "elasticsearch");
    assert.equal(collection.metadata.elasticsearchMode, "local-fallback");
    assert.equal(collection.metadata.elasticsearchIndex, "aegis-test-planner-calendar-acct");

    await store.ingest({
      collectionId: "planner-calendar-acct",
      documents: [{
        id: "ozzy-grooming",
        text: "Ozzy grooming appointment on Jun 1 at 9:00 AM.",
        sourceType: "planner:google-calendar",
        metadata: {
          source: "google-calendar",
          itemType: "meeting",
          receivedAt: "2026-05-24T12:00:00.000Z"
        }
      }]
    });
    const results = await store.search({
      query: "Ozzy grooming appointment",
      collectionIds: ["planner-calendar-acct"],
      filters: {
        source: "google-calendar"
      }
    });
    assert.equal(results[0]?.documentId, "ozzy-grooming");
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("elasticsearch knowledge backend uses REST indexing, search, delete, and auth when configured", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-elasticsearch-rest-"));
  const calls: Array<{ method?: string; url?: string; body?: unknown; authorization?: string }> = [];
  const server = http.createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    request.on("end", () => {
      const bodyText = Buffer.concat(chunks).toString("utf8");
      const body = bodyText && request.headers["content-type"] === "application/x-ndjson"
        ? bodyText
        : bodyText ? JSON.parse(bodyText) : undefined;
      calls.push({
        method: request.method,
        url: request.url,
        body,
        authorization: String(request.headers.authorization ?? "")
      });
      response.setHeader("content-type", "application/json");
      if (request.method === "POST" && request.url?.endsWith("/_search")) {
        response.end(JSON.stringify({
          hits: {
            hits: [{
              _score: 3.5,
              _source: {
                collectionId: "planner-calendar-acct",
                collectionScope: "project",
                documentId: "ozzy-grooming",
                chunkId: "ozzy-grooming-chunk-1",
                text: "Ozzy grooming appointment on Jun 1 at 9:00 AM.",
                metadata: {
                  source: "google-calendar",
                  itemType: "meeting",
                  receivedAt: "2026-05-24T12:00:00.000Z"
                },
                sourceType: "planner:google-calendar",
                capturedAt: "2026-05-24T12:00:00.000Z"
              }
            }]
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
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const store = createKnowledgeStore(path.join(baseDir, "knowledge"), {
      backend: "elasticsearch",
      elasticsearch: {
        url: `http://127.0.0.1:${address.port}`,
        apiKey: "test-key",
        indexPrefix: "aegis-test",
        failOpen: false
      }
    });
    const collection = await store.upsertCollection({
      id: "planner-calendar-acct",
      scope: "project",
      label: "Planner Calendar"
    });
    assert.equal(collection.metadata.elasticsearchMode, "configured");

    await store.ingest({
      collectionId: "planner-calendar-acct",
      documents: [{
        id: "ozzy-grooming",
        text: "Ozzy grooming appointment on Jun 1 at 9:00 AM.",
        sourceType: "planner:google-calendar",
        capturedAt: "2026-05-24T12:00:00.000Z",
        metadata: {
          source: "google-calendar",
          itemType: "meeting",
          receivedAt: "2026-05-24T12:00:00.000Z"
        }
      }]
    });
    const results = await store.search({
      query: "Ozzy grooming appointment",
      collectionIds: ["planner-calendar-acct"],
      filters: {
        source: { in: ["google-calendar"] },
        receivedAt: {
          gte: "2026-05-24T00:00:00.000Z",
          lte: "2026-05-25T00:00:00.000Z"
        }
      },
      dedupeBy: "document",
      includeDiagnostics: true
    });
    assert.equal(results[0]?.documentId, "ozzy-grooming");
    assert.equal(results[0]?.diagnostics?.rank, 1);

    await store.delete({ collectionId: "planner-calendar-acct", documentId: "ozzy-grooming" });
    await store.reindex({ collectionId: "planner-calendar-acct" });

    const indexCall = calls.find((call) => call.method === "PUT" && call.url === "/aegis-test-planner-calendar-acct");
    assert.ok(indexCall);
    assert.equal((indexCall.body as { mappings?: { properties?: { embedding?: { dims?: number } } } }).mappings?.properties?.embedding?.dims, 256);
    assert.ok(calls.some((call) => call.method === "POST" && call.url === "/_bulk?refresh=true" && String(call.body).includes("ozzy-grooming-chunk-1")));
    const searchCall = calls.find((call) => call.method === "POST" && call.url === "/aegis-test-planner-calendar-acct/_search");
    assert.ok(searchCall);
    assert.deepEqual(
      (searchCall.body as { query: { bool: { filter: unknown[] } } }).query.bool.filter,
      [
        { terms: { "metadata.source": ["google-calendar"] } },
        { range: { "metadata.receivedAt": { gte: "2026-05-24T00:00:00.000Z", lte: "2026-05-25T00:00:00.000Z" } } }
      ]
    );
    assert.ok(calls.some((call) => call.method === "POST" && call.url?.includes("_delete_by_query")));
    assert.ok(calls.every((call) => call.authorization === "ApiKey test-key"));
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("qdrant backend uses the local REST API for collection, upsert, search, and delete", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-qdrant-"));
  const calls: Array<{ method?: string; url?: string; body?: unknown }> = [];
  const server = http.createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    request.on("end", () => {
      const bodyText = Buffer.concat(chunks).toString("utf8");
      const body = bodyText ? JSON.parse(bodyText) : undefined;
      calls.push({ method: request.method, url: request.url, body });
      response.setHeader("content-type", "application/json");
      if (request.method === "POST" && request.url?.includes("/points/query")) {
        response.end(JSON.stringify({
          result: {
            points: [{
              score: 0.9,
              payload: {
                collectionId: "research-qdrant",
                collectionScope: "research",
                documentId: "qdrant-doc",
                chunkId: "qdrant-doc-chunk-1",
                text: "Qdrant stores vectors as points with payload metadata.",
                metadata: { topic: "qdrant" },
                sourceType: "note",
                capturedAt: "2026-05-09T00:00:00.000Z"
              }
            }]
          }
        }));
        return;
      }
      response.end(JSON.stringify({ result: true }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const store = createKnowledgeStore(path.join(baseDir, "knowledge"), {
      backend: "qdrant",
      qdrant: { url: `http://127.0.0.1:${address.port}` }
    });
    await store.upsertCollection({ id: "research-qdrant", scope: "research" });
    await store.ingest({
      collectionId: "research-qdrant",
      documents: [{
        id: "qdrant-doc",
        text: "Qdrant stores vectors as points with payload metadata.",
        metadata: { topic: "qdrant" },
        sourceType: "note",
        capturedAt: "2026-05-09T00:00:00.000Z"
      }]
    });
    const results = await store.search({
      query: "vectors payload metadata",
      collectionIds: ["research-qdrant"],
      filters: { topic: "qdrant" }
    });
    assert.equal(results.length, 1);
    assert.equal(results[0]?.collectionScope, "research");
    assert.match(results[0]?.text ?? "", /Qdrant/);
    await store.delete({ collectionId: "research-qdrant", documentId: "qdrant-doc" });

    assert.ok(calls.some((call) => call.method === "PUT" && call.url === "/collections/research-qdrant"));
    assert.ok(calls.some((call) => call.method === "PUT" && call.url?.includes("/collections/research-qdrant/points")));
    assert.ok(calls.some((call) => call.method === "POST" && call.url === "/collections/research-qdrant/points/query"));
    assert.ok(calls.some((call) => call.method === "POST" && call.url?.includes("/points/delete")));
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("lancedb backend keeps a local mirror when the optional package is unavailable", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-lancedb-"));
  try {
    const store = createKnowledgeStore(path.join(baseDir, "knowledge"), { backend: "lancedb" });
    await store.upsertCollection({ id: "research-lancedb", scope: "research" });
    await store.ingest({
      collectionId: "research-lancedb",
      documents: [{
        id: "lancedb-doc",
        text: "LanceDB is an embedded vector backend target for local RAG."
      }]
    });
    const results = await store.search({
      query: "embedded vector backend",
      collectionIds: ["research-lancedb"]
    });
    assert.equal(results.length, 1);
    assert.match(results[0]?.text ?? "", /LanceDB/);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("knowledge tools expose management, specialist, eval, and market metric operations", async () => {
  const { baseDir, context } = await createKnowledgeToolContext();
  try {
    const registry = createToolRegistry();
    const specialist = registry.get<SpecialistCollectionInput, SpecialistCollectionOutput>("knowledge.specialist-collections");
    const ingest = registry.get<IngestKnowledgeInput, { documentIds: string[]; chunkCount: number }>("knowledge.ingest");
    const reindex = registry.get<ReindexKnowledgeInput, ReindexKnowledgeOutput>("knowledge.reindex");
    const snapshot = registry.get<SnapshotKnowledgeInput, SnapshotKnowledgeOutput>("knowledge.snapshot");
    const evaluate = registry.get<RetrievalEvalInput, RetrievalEvalOutput>("knowledge.eval-retrieval");
    const remove = registry.get<DeleteKnowledgeInput, DeleteKnowledgeOutput>("knowledge.delete");
    const metricRecord = registry.get<MarketMetricRecordInput, MarketMetricRecord>("market.metric-record");
    const metricQuery = registry.get<MarketMetricQueryInput, MarketMetricRecord[]>("market.metric-query");

    const specialistCollections = await specialist.handler({
      projectPath: context.run.repoPath,
      agentRole: "market-researcher",
      researchTopic: "local-rag",
      marketDomain: "ai-tools"
    }, context);
    assert.ok(specialistCollections.collections.some((collection) => collection.scope === "agent"));
    assert.ok(specialistCollections.collections.some((collection) => collection.scope === "market"));

    await ingest.handler({
      collectionId: "agent-market-researcher",
      documents: [{
        id: "market-rubric",
        text: "Market researchers track pricing history, demand signals, competitors, and source provenance.",
        metadata: { agentRole: "market-researcher" }
      }]
    }, context);
    assert.equal((await reindex.handler({ collectionId: "agent-market-researcher" }, context)).documentCount, 1);
    assert.equal((await snapshot.handler({ collectionId: "agent-market-researcher" }, context)).collectionCount, 1);
    assert.equal((await evaluate.handler({
      queries: [{
        query: "pricing competitors provenance",
        expectedText: "source provenance",
        collectionIds: ["agent-market-researcher"]
      }]
    }, context)).passedCount, 1);

    const metric = await metricRecord.handler({
      marketDomain: "ai-tools",
      metric: "monthly-price",
      entity: "competitor-alpha",
      value: 29,
      unit: "usd",
      observedAt: "2026-05-01T00:00:00.000Z"
    }, context);
    assert.equal(metric.marketDomain, "ai-tools");
    const metrics = await metricQuery.handler({
      marketDomain: "ai-tools",
      metric: "monthly-price",
      entity: "competitor-alpha"
    }, context);
    assert.equal(metrics.length, 1);
    assert.equal(metrics[0]?.value, 29);

    assert.equal((await remove.handler({
      collectionId: "agent-market-researcher",
      documentId: "market-rubric"
    }, context)).deletedChunkCount, 1);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
