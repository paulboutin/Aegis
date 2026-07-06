import {
  DeleteKnowledgeInput,
  DeleteKnowledgeOutput,
  IngestKnowledgeInput,
  IngestKnowledgeOutput,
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
  defaultKnowledgeRoot,
  ensureSpecialistCollections,
  listEmbeddingProviders,
  listKnowledgeBackends,
  queryMarketMetrics,
  recordMarketMetric
} from "../knowledge";
import type { ToolRegistry } from "./index";

export function registerKnowledgeTools(registry: ToolRegistry): void {
  registry.register<void, KnowledgeCollection[]>({
    id: "knowledge.collections",
    actionType: "knowledge-read",
    requiredAllowlist: ["knowledge:read"],
    description: "List local knowledge/RAG collections for the current project.",
    target: (_input, context) => defaultKnowledgeRoot(context.run.repoPath),
    describeResult: (result) => `${result.length} collection(s)`,
    handler: async (_input, context) => createKnowledgeStore(defaultKnowledgeRoot(context.run.repoPath)).listCollections()
  });

  registry.register<UpsertKnowledgeCollectionInput, KnowledgeCollection>({
    id: "knowledge.collection-upsert",
    actionType: "knowledge-write",
    requiredAllowlist: ["knowledge:write"],
    description: "Create or update a scoped local knowledge/RAG collection.",
    target: (input) => input.id,
    describeResult: (result) => result.id,
    handler: async (input, context) => createKnowledgeStore(defaultKnowledgeRoot(context.run.repoPath), { backend: input.backend }).upsertCollection(input)
  });

  registry.register<IngestKnowledgeInput, IngestKnowledgeOutput>({
    id: "knowledge.ingest",
    actionType: "knowledge-write",
    requiredAllowlist: ["knowledge:write"],
    description: "Chunk and index text documents into a local knowledge/RAG collection.",
    target: (input) => input.collectionId,
    describeResult: (result) => `${result.documentIds.length} document(s), ${result.chunkCount} chunk(s)`,
    handler: async (input, context) => createKnowledgeStore(defaultKnowledgeRoot(context.run.repoPath), { backend: input.backend }).ingest(input)
  });

  registry.register<KnowledgeSearchInput, KnowledgeSearchResult[]>({
    id: "knowledge.search",
    actionType: "knowledge-read",
    requiredAllowlist: ["knowledge:read"],
    description: "Search local knowledge/RAG collections with vector-like and keyword scoring.",
    target: (input) => input.query,
    describeResult: (result) => `${result.length} result(s)`,
    handler: async (input, context) => createKnowledgeStore(defaultKnowledgeRoot(context.run.repoPath), { backend: input.backend }).search(input)
  });

  registry.register<void, ReturnType<typeof listKnowledgeBackends>>({
    id: "knowledge.backends",
    actionType: "knowledge-read",
    requiredAllowlist: ["knowledge:read"],
    description: "List supported local knowledge-store backend options.",
    target: () => "knowledge backends",
    describeResult: (result) => `${result.length} backend(s)`,
    handler: async () => listKnowledgeBackends()
  });

  registry.register<void, ReturnType<typeof listEmbeddingProviders>>({
    id: "knowledge.embedding-providers",
    actionType: "knowledge-read",
    requiredAllowlist: ["knowledge:read"],
    description: "List supported local embedding provider options.",
    target: () => "embedding providers",
    describeResult: (result) => `${result.length} provider(s)`,
    handler: async () => listEmbeddingProviders()
  });

  registry.register<DeleteKnowledgeInput, DeleteKnowledgeOutput>({
    id: "knowledge.delete",
    actionType: "knowledge-write",
    requiredAllowlist: ["knowledge:write"],
    description: "Delete a local knowledge collection or one document from a collection.",
    target: (input) => input.documentId ? `${input.collectionId}/${input.documentId}` : input.collectionId,
    describeResult: (result) => result.deletedCollection ? "collection deleted" : `${result.deletedDocumentIds.length} document(s) deleted`,
    handler: async (input, context) => createKnowledgeStore(defaultKnowledgeRoot(context.run.repoPath), { backend: input.backend }).delete(input)
  });

  registry.register<ReindexKnowledgeInput, ReindexKnowledgeOutput>({
    id: "knowledge.reindex",
    actionType: "knowledge-write",
    requiredAllowlist: ["knowledge:write"],
    description: "Rebuild local knowledge chunks and embeddings for a collection.",
    target: (input) => input.collectionId,
    describeResult: (result) => `${result.chunkCount} chunk(s)`,
    handler: async (input, context) => createKnowledgeStore(defaultKnowledgeRoot(context.run.repoPath), { backend: input.backend }).reindex(input)
  });

  registry.register<SnapshotKnowledgeInput, SnapshotKnowledgeOutput>({
    id: "knowledge.snapshot",
    actionType: "knowledge-read",
    requiredAllowlist: ["knowledge:read"],
    description: "Create an inspectable local knowledge collection manifest.",
    target: (input) => input.collectionId ?? "all collections",
    describeResult: (result) => `${result.collectionCount} collection(s)`,
    handler: async (input, context) => createKnowledgeStore(defaultKnowledgeRoot(context.run.repoPath), { backend: input?.backend }).snapshot(input ?? {})
  });

  registry.register<RetrievalEvalInput, RetrievalEvalOutput>({
    id: "knowledge.eval-retrieval",
    actionType: "knowledge-read",
    requiredAllowlist: ["knowledge:read"],
    description: "Run lightweight retrieval quality checks over local knowledge collections.",
    target: (input) => `${input.queries.length} query(ies)`,
    describeResult: (result) => `${result.passedCount}/${result.queryCount} passed`,
    handler: async (input, context) => createKnowledgeStore(defaultKnowledgeRoot(context.run.repoPath)).evaluateRetrieval(input)
  });

  registry.register<SpecialistCollectionInput, SpecialistCollectionOutput>({
    id: "knowledge.specialist-collections",
    actionType: "knowledge-write",
    requiredAllowlist: ["knowledge:write"],
    description: "Ensure scoped knowledge collections exist for project, workflow, agent, research, or market specialists.",
    target: (input) => input.agentRole ?? input.researchTopic ?? input.marketDomain ?? input.projectId ?? "specialist",
    describeResult: (result) => `${result.collections.length} collection(s)`,
    handler: async (input, context) => ensureSpecialistCollections(defaultKnowledgeRoot(context.run.repoPath), input)
  });

  registry.register<MarketMetricRecordInput, MarketMetricRecord>({
    id: "market.metric-record",
    actionType: "knowledge-write",
    requiredAllowlist: ["knowledge:write", "market:write"],
    description: "Record a structured local market metric for historical analysis.",
    target: (input) => `${input.marketDomain}:${input.metric}`,
    describeResult: (result) => result.id,
    handler: async (input, context) => recordMarketMetric(defaultKnowledgeRoot(context.run.repoPath), input)
  });

  registry.register<MarketMetricQueryInput, MarketMetricRecord[]>({
    id: "market.metric-query",
    actionType: "knowledge-read",
    requiredAllowlist: ["knowledge:read", "market:read"],
    description: "Query structured local market metrics for historical analysis.",
    target: (input) => `${input.marketDomain}:${input.metric ?? "*"}`,
    describeResult: (result) => `${result.length} metric(s)`,
    handler: async (input, context) => queryMarketMetrics(defaultKnowledgeRoot(context.run.repoPath), input)
  });
}
