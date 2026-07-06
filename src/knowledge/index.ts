import fs from "node:fs/promises";
import path from "node:path";

export const KNOWLEDGE_SCOPE_KINDS = ["global", "project", "workflow", "agent", "research", "market"] as const;
export type KnowledgeScopeKind = (typeof KNOWLEDGE_SCOPE_KINDS)[number];

export interface KnowledgeCollection {
  id: string;
  scope: KnowledgeScopeKind;
  label: string;
  description?: string;
  metadata: Record<string, unknown>;
  documentCount: number;
  chunkCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeDocumentInput {
  id?: string;
  text: string;
  sourceUri?: string;
  sourceType?: string;
  capturedAt?: string;
  metadata?: Record<string, unknown>;
}

export interface KnowledgeDocumentRecord {
  id: string;
  text: string;
  sourceUri?: string;
  sourceType?: string;
  capturedAt: string;
  metadata: Record<string, unknown>;
  chunkIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeChunkRecord {
  id: string;
  documentId: string;
  text: string;
  embedding: number[];
  metadata: Record<string, unknown>;
  sourceUri?: string;
  sourceType?: string;
  capturedAt: string;
  createdAt: string;
}

export interface KnowledgeCollectionStore {
  collection: KnowledgeCollection;
  documents: KnowledgeDocumentRecord[];
  chunks: KnowledgeChunkRecord[];
}

export interface UpsertKnowledgeCollectionInput {
  id: string;
  scope: KnowledgeScopeKind;
  label?: string;
  description?: string;
  metadata?: Record<string, unknown>;
  backend?: KnowledgeBackendId;
}

export interface IngestKnowledgeInput {
  collectionId: string;
  documents: KnowledgeDocumentInput[];
  chunkSize?: number;
  chunkOverlap?: number;
  backend?: KnowledgeBackendId;
}

export interface IngestKnowledgeOutput {
  collection: KnowledgeCollection;
  documentIds: string[];
  chunkCount: number;
}

export interface KnowledgeSearchInput {
  query: string;
  collectionIds?: string[];
  scopes?: KnowledgeScopeKind[];
  filters?: Record<string, unknown>;
  limit?: number;
  minScore?: number;
  dedupeBy?: "chunk" | "document";
  includeDiagnostics?: boolean;
  backend?: KnowledgeBackendId;
}

export interface KnowledgeSearchResult {
  collectionId: string;
  collectionScope: KnowledgeScopeKind;
  documentId: string;
  chunkId: string;
  text: string;
  score: number;
  vectorScore: number;
  keywordScore: number;
  diagnostics?: {
    rank: number;
    queryTokenCount: number;
    matchedFilterCount: number;
    dedupeKey?: string;
  };
  metadata: Record<string, unknown>;
  sourceUri?: string;
  sourceType?: string;
  capturedAt: string;
}

export interface DeleteKnowledgeInput {
  collectionId: string;
  documentId?: string;
  backend?: KnowledgeBackendId;
}

export interface DeleteKnowledgeOutput {
  collectionId: string;
  deletedCollection: boolean;
  deletedDocumentIds: string[];
  deletedChunkCount: number;
}

export interface ReindexKnowledgeInput {
  collectionId: string;
  chunkSize?: number;
  chunkOverlap?: number;
  backend?: KnowledgeBackendId;
}

export interface ReindexKnowledgeOutput {
  collection: KnowledgeCollection;
  documentCount: number;
  chunkCount: number;
  embeddingProviderId: string;
  backendId: KnowledgeBackendId;
}

export interface SnapshotKnowledgeInput {
  collectionId?: string;
  backend?: KnowledgeBackendId;
}

export interface SnapshotKnowledgeOutput {
  generatedAt: string;
  collectionCount: number;
  documentCount: number;
  chunkCount: number;
  collections: KnowledgeCollection[];
}

export interface RetrievalEvalInput {
  queries: Array<{
    query: string;
    expectedText?: string;
    collectionIds?: string[];
    scopes?: KnowledgeScopeKind[];
    filters?: Record<string, unknown>;
  }>;
  limit?: number;
}

export interface RetrievalEvalOutput {
  queryCount: number;
  passedCount: number;
  results: Array<{
    query: string;
    passed: boolean;
    topScore?: number;
    topChunkId?: string;
    reason: string;
  }>;
}

export interface SpecialistCollectionInput {
  projectId?: string;
  projectPath?: string;
  workflowId?: string;
  agentRole?: string;
  researchTopic?: string;
  marketDomain?: string;
}

export interface SpecialistCollectionOutput {
  collections: KnowledgeCollection[];
}

export interface MarketMetricRecordInput {
  marketDomain: string;
  metric: string;
  value: number;
  observedAt?: string;
  entity?: string;
  unit?: string;
  sourceUri?: string;
  metadata?: Record<string, unknown>;
}

export interface MarketMetricRecord extends MarketMetricRecordInput {
  id: string;
  observedAt: string;
  createdAt: string;
}

export interface MarketMetricQueryInput {
  marketDomain: string;
  metric?: string;
  entity?: string;
  from?: string;
  to?: string;
  limit?: number;
}

export interface KnowledgeBackendDefinition {
  id: KnowledgeBackendId;
  label: string;
  status: "available" | "configured-service-required" | "optional-dependency-required";
  local: boolean;
  notes: string[];
}

export type KnowledgeBackendId = "local-json" | "lancedb" | "qdrant" | "elasticsearch";

export interface KnowledgeStoreOptions {
  backend?: KnowledgeBackendId;
  qdrant?: {
    url?: string;
    apiKey?: string;
  };
  lancedb?: {
    uri?: string;
  };
  elasticsearch?: {
    url?: string;
    apiKey?: string;
    indexPrefix?: string;
    failOpen?: boolean;
  };
  embeddingProvider?: EmbeddingProvider;
}

export interface EmbeddingProviderDefinition {
  id: "local-hashing" | "ollama";
  label: string;
  status: "available" | "local-service-required";
  dimensions?: number;
  notes: string[];
}

export interface EmbeddingProvider {
  id: string;
  dimensions: number;
  embed(text: string): Promise<number[]>;
}

export interface KnowledgeStoreProvider {
  listCollections(): Promise<KnowledgeCollection[]>;
  upsertCollection(input: UpsertKnowledgeCollectionInput): Promise<KnowledgeCollection>;
  ingest(input: IngestKnowledgeInput): Promise<IngestKnowledgeOutput>;
  search(input: KnowledgeSearchInput): Promise<KnowledgeSearchResult[]>;
  delete(input: DeleteKnowledgeInput): Promise<DeleteKnowledgeOutput>;
  reindex(input: ReindexKnowledgeInput): Promise<ReindexKnowledgeOutput>;
  snapshot(input?: SnapshotKnowledgeInput): Promise<SnapshotKnowledgeOutput>;
  evaluateRetrieval(input: RetrievalEvalInput): Promise<RetrievalEvalOutput>;
}

export class HashingEmbeddingProvider implements EmbeddingProvider {
  public readonly id = "local-hashing";

  public constructor(public readonly dimensions = 256) {}

  public async embed(text: string): Promise<number[]> {
    const vector = Array.from({ length: this.dimensions }, () => 0);
    for (const token of tokenize(text)) {
      const index = stableHash(token) % this.dimensions;
      vector[index] += 1;
    }
    const magnitude = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
    return magnitude === 0 ? vector : vector.map((value) => value / magnitude);
  }
}

export class OllamaEmbeddingProvider implements EmbeddingProvider {
  public readonly id: string;

  public constructor(
    private readonly options: {
      model?: string;
      endpoint?: string;
      dimensions?: number;
    } = {}
  ) {
    this.id = `ollama:${options.model ?? "nomic-embed-text"}`;
  }

  public get dimensions(): number {
    return this.options.dimensions ?? 768;
  }

  public async embed(text: string): Promise<number[]> {
    const endpoint = (this.options.endpoint ?? process.env.OLLAMA_HOST ?? "http://127.0.0.1:11434").replace(/\/+$/, "");
    const model = this.options.model ?? process.env.AGENT_HARNESS_OLLAMA_EMBED_MODEL ?? "nomic-embed-text";
    const response = await fetch(`${endpoint}/api/embed`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model, input: text })
    });
    if (!response.ok) {
      throw new Error(`Ollama embedding request failed with ${response.status}: ${await response.text()}`);
    }
    const payload = await response.json() as { embeddings?: number[][]; embedding?: number[] };
    const embedding = payload.embeddings?.[0] ?? payload.embedding;
    if (!embedding) {
      throw new Error("Ollama embedding response did not include an embedding.");
    }
    return normalizeVector(embedding);
  }
}

export class LocalKnowledgeStore implements KnowledgeStoreProvider {
  public constructor(
    protected readonly rootDir: string,
    protected readonly embeddingProvider: EmbeddingProvider = new HashingEmbeddingProvider()
  ) {}

  public async listCollections(): Promise<KnowledgeCollection[]> {
    await fs.mkdir(this.collectionsDir(), { recursive: true });
    const entries = await fs.readdir(this.collectionsDir(), { withFileTypes: true });
    const collections: KnowledgeCollection[] = [];
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith(".json")) {
        continue;
      }
      const store = await this.readStore(entry.name.slice(0, -".json".length));
      collections.push(store.collection);
    }
    return collections.sort((left, right) => left.id.localeCompare(right.id));
  }

  public async upsertCollection(input: UpsertKnowledgeCollectionInput): Promise<KnowledgeCollection> {
    const id = sanitizeKnowledgeId(input.id);
    const existing = await this.tryReadStore(id);
    const timestamp = new Date().toISOString();
    const collection: KnowledgeCollection = {
      id,
      scope: input.scope,
      label: input.label ?? existing?.collection.label ?? id,
      description: input.description ?? existing?.collection.description,
      metadata: {
        ...(existing?.collection.metadata ?? {}),
        ...(input.metadata ?? {})
      },
      documentCount: existing?.documents.length ?? 0,
      chunkCount: existing?.chunks.length ?? 0,
      createdAt: existing?.collection.createdAt ?? timestamp,
      updatedAt: timestamp
    };
    await this.writeStore({
      collection,
      documents: existing?.documents ?? [],
      chunks: existing?.chunks ?? []
    });
    return collection;
  }

  public async ingest(input: IngestKnowledgeInput): Promise<IngestKnowledgeOutput> {
    const collectionId = sanitizeKnowledgeId(input.collectionId);
    const store = await this.readStore(collectionId);
    const timestamp = new Date().toISOString();
    const chunkSize = Math.max(200, Math.min(input.chunkSize ?? 1200, 8000));
    const chunkOverlap = Math.max(0, Math.min(input.chunkOverlap ?? 120, Math.floor(chunkSize / 2)));
    const documentIds: string[] = [];

    for (const document of input.documents) {
      const documentId = sanitizeKnowledgeId(document.id ?? stableDocumentId(document.text, document.sourceUri));
      const chunks = chunkText(document.text, chunkSize, chunkOverlap);
      const chunkRecords: KnowledgeChunkRecord[] = [];
      for (const [index, chunk] of chunks.entries()) {
        chunkRecords.push({
          id: `${documentId}-chunk-${index + 1}`,
          documentId,
          text: chunk,
          embedding: await this.embeddingProvider.embed(chunk),
          metadata: document.metadata ?? {},
          sourceUri: document.sourceUri,
          sourceType: document.sourceType,
          capturedAt: document.capturedAt ?? timestamp,
          createdAt: timestamp
        });
      }

      const record: KnowledgeDocumentRecord = {
        id: documentId,
        text: document.text,
        sourceUri: document.sourceUri,
        sourceType: document.sourceType,
        capturedAt: document.capturedAt ?? timestamp,
        metadata: document.metadata ?? {},
        chunkIds: chunkRecords.map((chunk) => chunk.id),
        createdAt: store.documents.find((item) => item.id === documentId)?.createdAt ?? timestamp,
        updatedAt: timestamp
      };

      store.documents = store.documents.filter((item) => item.id !== documentId).concat(record);
      store.chunks = store.chunks.filter((item) => item.documentId !== documentId).concat(chunkRecords);
      documentIds.push(documentId);
    }

    store.collection.documentCount = store.documents.length;
    store.collection.chunkCount = store.chunks.length;
    store.collection.updatedAt = timestamp;
    await this.writeStore(store);
    return {
      collection: store.collection,
      documentIds,
      chunkCount: store.chunks.length
    };
  }

  public async search(input: KnowledgeSearchInput): Promise<KnowledgeSearchResult[]> {
    const queryEmbedding = await this.embeddingProvider.embed(input.query);
    const queryTokens = new Set(tokenize(input.query));
    const limit = Math.max(1, Math.min(input.limit ?? 8, 50));
    const minScore = Math.max(0, Math.min(input.minScore ?? 0, 1));
    const dedupeBy = input.dedupeBy ?? "chunk";
    const collectionIds = input.collectionIds?.map(sanitizeKnowledgeId);
    const stores = collectionIds?.length
      ? await Promise.all(collectionIds.map((id) => this.readStore(id)))
      : await Promise.all((await this.listCollections()).map((collection) => this.readStore(collection.id)));
    const filteredStores = input.scopes?.length
      ? stores.filter((store) => input.scopes?.includes(store.collection.scope))
      : stores;

    const ranked = filteredStores
      .flatMap((store) => store.chunks
        .filter((chunk) => metadataMatches(chunk.metadata, input.filters ?? {}))
        .map((chunk) => {
          const vectorScore = cosineSimilarity(queryEmbedding, chunk.embedding);
          const keywordScore = keywordOverlapScore(queryTokens, chunk.text, input.query);
          const score = Number((vectorScore * 0.7 + keywordScore * 0.3).toFixed(6));
          return {
            collectionId: store.collection.id,
            collectionScope: store.collection.scope,
            documentId: chunk.documentId,
            chunkId: chunk.id,
            text: chunk.text,
            score,
            vectorScore: Number(vectorScore.toFixed(6)),
            keywordScore: Number(keywordScore.toFixed(6)),
            ...(input.includeDiagnostics ? {
              diagnostics: {
                rank: 0,
                queryTokenCount: queryTokens.size,
                matchedFilterCount: Object.keys(input.filters ?? {}).length,
                dedupeKey: dedupeBy === "document" ? `${store.collection.id}:${chunk.documentId}` : chunk.id
              }
            } : {}),
            metadata: chunk.metadata,
            sourceUri: chunk.sourceUri,
            sourceType: chunk.sourceType,
            capturedAt: chunk.capturedAt
          } satisfies KnowledgeSearchResult;
        }))
      .filter((result) => result.score >= minScore)
      .sort((left, right) => right.score - left.score)
    const deduped = dedupeBy === "document" ? dedupeKnowledgeResultsByDocument(ranked) : ranked;
    return deduped.slice(0, limit).map((result, index) => input.includeDiagnostics
      ? {
          ...result,
          diagnostics: {
            ...(result.diagnostics ?? {
              queryTokenCount: queryTokens.size,
              matchedFilterCount: Object.keys(input.filters ?? {}).length
            }),
            rank: index + 1
          }
        }
      : result);
  }

  public async delete(input: DeleteKnowledgeInput): Promise<DeleteKnowledgeOutput> {
    const collectionId = sanitizeKnowledgeId(input.collectionId);
    if (!input.documentId) {
      const store = await this.readStore(collectionId);
      await fs.rm(this.storePath(collectionId), { force: true });
      return {
        collectionId,
        deletedCollection: true,
        deletedDocumentIds: store.documents.map((document) => document.id),
        deletedChunkCount: store.chunks.length
      };
    }

    const documentId = sanitizeKnowledgeId(input.documentId);
    const store = await this.readStore(collectionId);
    const deletedDocument = store.documents.find((document) => document.id === documentId);
    const deletedChunkCount = store.chunks.filter((chunk) => chunk.documentId === documentId).length;
    store.documents = store.documents.filter((document) => document.id !== documentId);
    store.chunks = store.chunks.filter((chunk) => chunk.documentId !== documentId);
    store.collection.documentCount = store.documents.length;
    store.collection.chunkCount = store.chunks.length;
    store.collection.updatedAt = new Date().toISOString();
    await this.writeStore(store);
    return {
      collectionId,
      deletedCollection: false,
      deletedDocumentIds: deletedDocument ? [documentId] : [],
      deletedChunkCount
    };
  }

  public async reindex(input: ReindexKnowledgeInput): Promise<ReindexKnowledgeOutput> {
    const collectionId = sanitizeKnowledgeId(input.collectionId);
    const store = await this.readStore(collectionId);
    const timestamp = new Date().toISOString();
    const chunkSize = Math.max(200, Math.min(input.chunkSize ?? 1200, 8000));
    const chunkOverlap = Math.max(0, Math.min(input.chunkOverlap ?? 120, Math.floor(chunkSize / 2)));
    const chunks: KnowledgeChunkRecord[] = [];
    store.documents = await Promise.all(store.documents.map(async (document) => {
      const documentChunks = chunkText(document.text, chunkSize, chunkOverlap);
      const chunkRecords: KnowledgeChunkRecord[] = [];
      for (const [index, chunk] of documentChunks.entries()) {
        chunkRecords.push({
          id: `${document.id}-chunk-${index + 1}`,
          documentId: document.id,
          text: chunk,
          embedding: await this.embeddingProvider.embed(chunk),
          metadata: document.metadata,
          sourceUri: document.sourceUri,
          sourceType: document.sourceType,
          capturedAt: document.capturedAt,
          createdAt: timestamp
        });
      }
      chunks.push(...chunkRecords);
      return {
        ...document,
        chunkIds: chunkRecords.map((chunk) => chunk.id),
        updatedAt: timestamp
      };
    }));
    store.chunks = chunks;
    store.collection.chunkCount = chunks.length;
    store.collection.documentCount = store.documents.length;
    store.collection.updatedAt = timestamp;
    store.collection.metadata = {
      ...store.collection.metadata,
      embeddingProviderId: this.embeddingProvider.id
    };
    await this.writeStore(store);
    return {
      collection: store.collection,
      documentCount: store.documents.length,
      chunkCount: chunks.length,
      embeddingProviderId: this.embeddingProvider.id,
      backendId: "local-json"
    };
  }

  public async snapshot(input: SnapshotKnowledgeInput = {}): Promise<SnapshotKnowledgeOutput> {
    const collections = input.collectionId
      ? [(await this.readStore(input.collectionId)).collection]
      : await this.listCollections();
    const stores = await Promise.all(collections.map((collection) => this.readStore(collection.id)));
    return {
      generatedAt: new Date().toISOString(),
      collectionCount: stores.length,
      documentCount: stores.reduce((count, store) => count + store.documents.length, 0),
      chunkCount: stores.reduce((count, store) => count + store.chunks.length, 0),
      collections: stores.map((store) => store.collection)
    };
  }

  public async evaluateRetrieval(input: RetrievalEvalInput): Promise<RetrievalEvalOutput> {
    const results = [];
    for (const query of input.queries) {
      const searchResults = await this.search({
        query: query.query,
        collectionIds: query.collectionIds,
        scopes: query.scopes,
        filters: query.filters,
        limit: input.limit ?? 3
      });
      const top = searchResults[0];
      const passed = query.expectedText
        ? searchResults.some((result) => result.text.toLowerCase().includes(query.expectedText!.toLowerCase()))
        : searchResults.length > 0;
      results.push({
        query: query.query,
        passed,
        topScore: top?.score,
        topChunkId: top?.chunkId,
        reason: passed ? "Expected evidence was retrieved." : "Expected evidence was not retrieved."
      });
    }
    return {
      queryCount: input.queries.length,
      passedCount: results.filter((result) => result.passed).length,
      results
    };
  }

  protected collectionsDir(): string {
    return path.join(this.rootDir, "collections");
  }

  protected async tryReadStore(collectionId: string): Promise<KnowledgeCollectionStore | undefined> {
    try {
      return await this.readStore(collectionId);
    } catch (error) {
      if (isNodeError(error, "ENOENT")) {
        return undefined;
      }
      throw error;
    }
  }

  protected async readStore(collectionId: string): Promise<KnowledgeCollectionStore> {
    const raw = await fs.readFile(this.storePath(collectionId), "utf8");
    return JSON.parse(raw) as KnowledgeCollectionStore;
  }

  protected async writeStore(store: KnowledgeCollectionStore): Promise<void> {
    await fs.mkdir(this.collectionsDir(), { recursive: true });
    await fs.writeFile(this.storePath(store.collection.id), `${JSON.stringify(store, null, 2)}\n`, "utf8");
  }

  protected storePath(collectionId: string): string {
    return path.join(this.collectionsDir(), `${sanitizeKnowledgeId(collectionId)}.json`);
  }
}

export class QdrantKnowledgeStore extends LocalKnowledgeStore {
  private readonly url: string;
  private readonly apiKey?: string;

  public constructor(rootDir: string, embeddingProvider: EmbeddingProvider = new HashingEmbeddingProvider(), options: { url?: string; apiKey?: string } = {}) {
    super(rootDir, embeddingProvider);
    this.url = (options.url ?? process.env.AGENT_HARNESS_QDRANT_URL ?? "http://127.0.0.1:6333").replace(/\/+$/, "");
    this.apiKey = options.apiKey ?? process.env.AGENT_HARNESS_QDRANT_API_KEY;
  }

  public override async upsertCollection(input: UpsertKnowledgeCollectionInput): Promise<KnowledgeCollection> {
    const collection = await super.upsertCollection(input);
    await this.ensureQdrantCollection(collection.id);
    return {
      ...collection,
      metadata: {
        ...collection.metadata,
        backendId: "qdrant",
        qdrantUrl: this.url
      }
    };
  }

  public override async ingest(input: IngestKnowledgeInput): Promise<IngestKnowledgeOutput> {
    const output = await super.ingest(input);
    await this.ensureQdrantCollection(output.collection.id);
    const store = await this.readStore(output.collection.id);
    await this.upsertQdrantPoints(store);
    return {
      ...output,
      collection: {
        ...output.collection,
        metadata: {
          ...output.collection.metadata,
          backendId: "qdrant"
        }
      }
    };
  }

  public override async search(input: KnowledgeSearchInput): Promise<KnowledgeSearchResult[]> {
    const queryEmbedding = await this.embeddingProvider.embed(input.query);
    const queryTokens = new Set(tokenize(input.query));
    const limit = Math.max(1, Math.min(input.limit ?? 8, 50));
    const collectionIds = input.collectionIds?.map(sanitizeKnowledgeId)
      ?? (await this.listCollections())
        .filter((collection) => !input.scopes?.length || input.scopes.includes(collection.scope))
        .map((collection) => collection.id);
    const results: KnowledgeSearchResult[] = [];

    for (const collectionId of collectionIds) {
      try {
        const response = await this.requestQdrant(`/collections/${encodeURIComponent(collectionId)}/points/query`, {
          method: "POST",
          body: {
            query: queryEmbedding,
            filter: qdrantFilter(input.filters ?? {}),
            with_payload: true,
            limit
          }
        }) as { result?: { points?: Array<{ score?: number; payload?: Record<string, unknown> }> } };
        for (const point of response.result?.points ?? []) {
          const payload = point.payload ?? {};
          const text = String(payload.text ?? "");
          const vectorScore = Number(point.score ?? 0);
          const keywordScore = keywordOverlapScore(queryTokens, text);
          results.push({
            collectionId: String(payload.collectionId ?? collectionId),
            collectionScope: String(payload.collectionScope ?? "project") as KnowledgeScopeKind,
            documentId: String(payload.documentId ?? ""),
            chunkId: String(payload.chunkId ?? ""),
            text,
            score: Number((vectorScore * 0.75 + keywordScore * 0.25).toFixed(6)),
            vectorScore: Number(vectorScore.toFixed(6)),
            keywordScore: Number(keywordScore.toFixed(6)),
            metadata: isRecord(payload.metadata) ? payload.metadata : {},
            sourceUri: optionalString(payload.sourceUri),
            sourceType: optionalString(payload.sourceType),
            capturedAt: String(payload.capturedAt ?? new Date(0).toISOString())
          });
        }
      } catch (error) {
        if (!(error instanceof Error && error.message.includes("404"))) {
          throw error;
        }
      }
    }

    return results.sort((left, right) => right.score - left.score).slice(0, limit);
  }

  public override async delete(input: DeleteKnowledgeInput): Promise<DeleteKnowledgeOutput> {
    const output = await super.delete(input);
    if (input.documentId) {
      await this.deleteQdrantDocument(input.collectionId, input.documentId);
    } else {
      await this.requestQdrant(`/collections/${encodeURIComponent(sanitizeKnowledgeId(input.collectionId))}`, {
        method: "DELETE"
      }).catch((error) => {
        if (!(error instanceof Error && error.message.includes("404"))) {
          throw error;
        }
      });
    }
    return output;
  }

  public override async reindex(input: ReindexKnowledgeInput): Promise<ReindexKnowledgeOutput> {
    const output = await super.reindex(input);
    const store = await this.readStore(input.collectionId);
    await this.ensureQdrantCollection(store.collection.id);
    await this.upsertQdrantPoints(store);
    return {
      ...output,
      backendId: "qdrant"
    };
  }

  private async ensureQdrantCollection(collectionId: string): Promise<void> {
    await this.requestQdrant(`/collections/${encodeURIComponent(sanitizeKnowledgeId(collectionId))}`, {
      method: "PUT",
      body: {
        vectors: {
          size: this.embeddingProvider.dimensions,
          distance: "Cosine"
        }
      }
    });
  }

  private async upsertQdrantPoints(store: KnowledgeCollectionStore): Promise<void> {
    const points = store.chunks.map((chunk) => ({
      id: qdrantPointId(store.collection.id, chunk.id),
      vector: chunk.embedding,
      payload: {
        collectionId: store.collection.id,
        collectionScope: store.collection.scope,
        documentId: chunk.documentId,
        chunkId: chunk.id,
        text: chunk.text,
        metadata: chunk.metadata,
        sourceUri: chunk.sourceUri,
        sourceType: chunk.sourceType,
        capturedAt: chunk.capturedAt
      }
    }));
    if (points.length === 0) {
      return;
    }
    await this.requestQdrant(`/collections/${encodeURIComponent(store.collection.id)}/points?wait=true`, {
      method: "PUT",
      body: { points }
    });
  }

  private async deleteQdrantDocument(collectionId: string, documentId: string): Promise<void> {
    await this.requestQdrant(`/collections/${encodeURIComponent(sanitizeKnowledgeId(collectionId))}/points/delete?wait=true`, {
      method: "POST",
      body: {
        filter: {
          must: [{
            key: "documentId",
            match: { value: sanitizeKnowledgeId(documentId) }
          }]
        }
      }
    });
  }

  private async requestQdrant(pathname: string, options: { method: string; body?: unknown }): Promise<unknown> {
    const response = await fetch(`${this.url}${pathname}`, {
      method: options.method,
      headers: {
        "content-type": "application/json",
        ...(this.apiKey ? { "api-key": this.apiKey } : {})
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body)
    });
    if (!response.ok) {
      throw new Error(`Qdrant request failed with ${response.status}: ${await response.text()}`);
    }
    const text = await response.text();
    return text ? JSON.parse(text) : {};
  }
}

export class LanceDbKnowledgeStore extends LocalKnowledgeStore {
  private readonly uri: string;

  public constructor(rootDir: string, embeddingProvider: EmbeddingProvider = new HashingEmbeddingProvider(), options: { uri?: string } = {}) {
    super(rootDir, embeddingProvider);
    this.uri = options.uri ?? process.env.AGENT_HARNESS_LANCEDB_URI ?? path.join(rootDir, "lancedb");
  }

  public override async upsertCollection(input: UpsertKnowledgeCollectionInput): Promise<KnowledgeCollection> {
    const collection = await super.upsertCollection(input);
    return {
      ...collection,
      metadata: {
        ...collection.metadata,
        backendId: "lancedb",
        lancedbUri: this.uri
      }
    };
  }

  public override async ingest(input: IngestKnowledgeInput): Promise<IngestKnowledgeOutput> {
    const output = await super.ingest(input);
    await this.writeLanceTable(output.collection.id).catch((error) => {
      if (!isOptionalDependencyError(error)) {
        throw error;
      }
    });
    return {
      ...output,
      collection: {
        ...output.collection,
        metadata: {
          ...output.collection.metadata,
          backendId: "lancedb"
        }
      }
    };
  }

  public override async search(input: KnowledgeSearchInput): Promise<KnowledgeSearchResult[]> {
    try {
      return await this.searchLance(input);
    } catch (error) {
      if (isOptionalDependencyError(error)) {
        return super.search(input);
      }
      throw error;
    }
  }

  public override async reindex(input: ReindexKnowledgeInput): Promise<ReindexKnowledgeOutput> {
    const output = await super.reindex(input);
    await this.writeLanceTable(input.collectionId).catch((error) => {
      if (!isOptionalDependencyError(error)) {
        throw error;
      }
    });
    return {
      ...output,
      backendId: "lancedb"
    };
  }

  private async writeLanceTable(collectionId: string): Promise<void> {
    const lancedb = await importOptionalLanceDb();
    const db = await lancedb.connect(this.uri);
    const store = await this.readStore(collectionId);
    const rows = store.chunks.map((chunk) => ({
      vector: chunk.embedding,
      collectionId: store.collection.id,
      collectionScope: store.collection.scope,
      documentId: chunk.documentId,
      chunkId: chunk.id,
      text: chunk.text,
      metadataJson: JSON.stringify(chunk.metadata),
      sourceUri: chunk.sourceUri ?? null,
      sourceType: chunk.sourceType ?? null,
      capturedAt: chunk.capturedAt
    }));
    if (rows.length === 0) {
      return;
    }
    await db.createTable(store.collection.id, rows, { mode: "overwrite" });
  }

  private async searchLance(input: KnowledgeSearchInput): Promise<KnowledgeSearchResult[]> {
    const lancedb = await importOptionalLanceDb();
    const db = await lancedb.connect(this.uri);
    const queryEmbedding = await this.embeddingProvider.embed(input.query);
    const queryTokens = new Set(tokenize(input.query));
    const limit = Math.max(1, Math.min(input.limit ?? 8, 50));
    const collectionIds = input.collectionIds?.map(sanitizeKnowledgeId)
      ?? (await this.listCollections())
        .filter((collection) => !input.scopes?.length || input.scopes.includes(collection.scope))
        .map((collection) => collection.id);
    const results: KnowledgeSearchResult[] = [];
    for (const collectionId of collectionIds) {
      const table = await db.openTable(collectionId);
      const rows = await table.vectorSearch(queryEmbedding).limit(limit).toArray();
      for (const row of rows as Array<Record<string, unknown>>) {
        const metadata = parseMetadataJson(row.metadataJson);
        if (!metadataMatches(metadata, input.filters ?? {})) {
          continue;
        }
        const text = String(row.text ?? "");
        const vectorScore = Number(row._distance == null ? row.score ?? 0 : 1 / (1 + Number(row._distance)));
        const keywordScore = keywordOverlapScore(queryTokens, text);
        results.push({
          collectionId: String(row.collectionId ?? collectionId),
          collectionScope: String(row.collectionScope ?? "project") as KnowledgeScopeKind,
          documentId: String(row.documentId ?? ""),
          chunkId: String(row.chunkId ?? ""),
          text,
          score: Number((vectorScore * 0.75 + keywordScore * 0.25).toFixed(6)),
          vectorScore: Number(vectorScore.toFixed(6)),
          keywordScore: Number(keywordScore.toFixed(6)),
          metadata,
          sourceUri: optionalString(row.sourceUri),
          sourceType: optionalString(row.sourceType),
          capturedAt: String(row.capturedAt ?? new Date(0).toISOString())
        });
      }
    }
    return results.sort((left, right) => right.score - left.score).slice(0, limit);
  }
}

export class ElasticsearchKnowledgeStore extends LocalKnowledgeStore {
  private readonly url?: string;
  private readonly apiKey?: string;
  private readonly indexPrefix: string;
  private readonly failOpen: boolean;

  public constructor(
    rootDir: string,
    embeddingProvider: EmbeddingProvider = new HashingEmbeddingProvider(),
    options: { url?: string; apiKey?: string; indexPrefix?: string; failOpen?: boolean } = {}
  ) {
    super(rootDir, embeddingProvider);
    this.url = options.url ?? process.env.AGENT_HARNESS_ELASTICSEARCH_URL;
    this.apiKey = options.apiKey ?? process.env.AGENT_HARNESS_ELASTICSEARCH_API_KEY;
    this.indexPrefix = sanitizeKnowledgeId(options.indexPrefix ?? process.env.AGENT_HARNESS_ELASTICSEARCH_INDEX_PREFIX ?? "aegis-knowledge");
    this.failOpen = options.failOpen ?? process.env.AGENT_HARNESS_ELASTICSEARCH_FAIL_OPEN !== "false";
  }

  public override async upsertCollection(input: UpsertKnowledgeCollectionInput): Promise<KnowledgeCollection> {
    const collection = await super.upsertCollection(input);
    if (!this.url) {
      return this.withElasticsearchMetadata(collection, "local-fallback");
    }
    return this.withElasticsearchFallback(
      async () => {
        await this.ensureElasticsearchIndex(collection);
        return this.withElasticsearchMetadata(collection, "configured");
      },
      async (error) => this.withElasticsearchMetadata(collection, "local-fallback", error)
    );
  }

  public override async ingest(input: IngestKnowledgeInput): Promise<IngestKnowledgeOutput> {
    const output = await super.ingest(input);
    if (!this.url) {
      return {
        ...output,
        collection: this.withElasticsearchMetadata(output.collection, "local-fallback")
      };
    }
    return this.withElasticsearchFallback(
      async () => {
        const store = await this.readStore(output.collection.id);
        await this.ensureElasticsearchIndex(store.collection);
        await this.upsertElasticsearchChunks(store);
        return {
          ...output,
          collection: this.withElasticsearchMetadata(output.collection, "configured")
        };
      },
      async (error) => ({
        ...output,
        collection: this.withElasticsearchMetadata(output.collection, "local-fallback", error)
      })
    );
  }

  public override async search(input: KnowledgeSearchInput): Promise<KnowledgeSearchResult[]> {
    if (!this.failOpen && !this.url) {
      throw new Error("Elasticsearch knowledge backend requires AGENT_HARNESS_ELASTICSEARCH_URL or options.elasticsearch.url.");
    }
    if (!this.url) {
      return super.search(input);
    }
    return this.withElasticsearchFallback(
      async () => this.searchElasticsearch(input),
      async () => super.search(input)
    );
  }

  public override async delete(input: DeleteKnowledgeInput): Promise<DeleteKnowledgeOutput> {
    const output = await super.delete(input);
    if (!this.url) {
      return output;
    }
    return this.withElasticsearchFallback(
      async () => {
        if (input.documentId) {
          await this.deleteElasticsearchDocument(input.collectionId, input.documentId);
        } else {
          await this.requestElasticsearch(`/${encodeURIComponent(this.indexName(input.collectionId))}`, {
            method: "DELETE",
            allowMissing: true
          });
        }
        return output;
      },
      async () => output
    );
  }

  public override async reindex(input: ReindexKnowledgeInput): Promise<ReindexKnowledgeOutput> {
    const output = await super.reindex(input);
    if (this.url) {
      await this.withElasticsearchFallback(
        async () => {
          const store = await this.readStore(input.collectionId);
          await this.ensureElasticsearchIndex(store.collection);
          await this.upsertElasticsearchChunks(store);
        },
        async () => undefined
      );
    }
    return {
      ...output,
      backendId: "elasticsearch"
    };
  }

  private withElasticsearchMetadata(
    collection: KnowledgeCollection,
    mode: "configured" | "local-fallback",
    error?: unknown
  ): KnowledgeCollection {
    return {
      ...collection,
      metadata: {
        ...collection.metadata,
        backendId: "elasticsearch",
        elasticsearchUrl: this.url,
        elasticsearchIndex: `${this.indexPrefix}-${collection.id}`,
        elasticsearchMode: mode,
        ...(error ? { elasticsearchFallbackReason: error instanceof Error ? error.message : String(error) } : {})
      }
    };
  }

  private async withElasticsearchFallback<T>(operation: () => Promise<T>, fallback: (error: unknown) => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (!this.failOpen) {
        throw error;
      }
      return fallback(error);
    }
  }

  private indexName(collectionId: string): string {
    return `${this.indexPrefix}-${sanitizeKnowledgeId(collectionId)}`;
  }

  private async ensureElasticsearchIndex(collection: KnowledgeCollection): Promise<void> {
    const index = this.indexName(collection.id);
    await this.requestElasticsearch(`/${encodeURIComponent(index)}`, {
      method: "PUT",
      body: {
        settings: {
          index: {
            number_of_shards: 1,
            number_of_replicas: 0
          }
        },
        mappings: {
          properties: {
            collectionId: { type: "keyword" },
            collectionScope: { type: "keyword" },
            documentId: { type: "keyword" },
            chunkId: { type: "keyword" },
            text: { type: "text" },
            embedding: {
              type: "dense_vector",
              dims: this.embeddingProvider.dimensions,
              index: true,
              similarity: "cosine"
            },
            metadata: {
              properties: {
                source: { type: "keyword" },
                accountId: { type: "keyword" },
                sourceId: { type: "keyword" },
                itemType: { type: "keyword" },
                priority: { type: "keyword" },
                receivedAt: { type: "date", ignore_malformed: true },
                startTime: { type: "date", ignore_malformed: true },
                endTime: { type: "date", ignore_malformed: true }
              }
            },
            sourceUri: { type: "keyword", ignore_above: 2048 },
            sourceType: { type: "keyword" },
            capturedAt: { type: "date", ignore_malformed: true },
            createdAt: { type: "date", ignore_malformed: true }
          }
        }
      },
      allowAlreadyExists: true
    });
  }

  private async upsertElasticsearchChunks(store: KnowledgeCollectionStore): Promise<void> {
    if (store.chunks.length === 0) {
      return;
    }
    const lines: string[] = [];
    const index = this.indexName(store.collection.id);
    for (const chunk of store.chunks) {
      lines.push(JSON.stringify({
        index: {
          _index: index,
          _id: elasticsearchDocumentId(store.collection.id, chunk.id)
        }
      }));
      lines.push(JSON.stringify({
        collectionId: store.collection.id,
        collectionScope: store.collection.scope,
        documentId: chunk.documentId,
        chunkId: chunk.id,
        text: chunk.text,
        embedding: chunk.embedding,
        metadata: chunk.metadata,
        sourceUri: chunk.sourceUri,
        sourceType: chunk.sourceType,
        capturedAt: chunk.capturedAt,
        createdAt: chunk.createdAt
      }));
    }
    const response = await this.requestElasticsearch("/_bulk?refresh=true", {
      method: "POST",
      bodyText: `${lines.join("\n")}\n`,
      ndjson: true
    }) as { errors?: boolean; items?: unknown[] };
    if (response.errors) {
      throw new Error(`Elasticsearch bulk ingest reported item errors: ${JSON.stringify(response.items ?? []).slice(0, 1000)}`);
    }
  }

  private async searchElasticsearch(input: KnowledgeSearchInput): Promise<KnowledgeSearchResult[]> {
    const queryEmbedding = await this.embeddingProvider.embed(input.query);
    const queryTokens = new Set(tokenize(input.query));
    const limit = Math.max(1, Math.min(input.limit ?? 8, 50));
    const minScore = Math.max(0, Math.min(input.minScore ?? 0, 1));
    const dedupeBy = input.dedupeBy ?? "chunk";
    const collectionIds = input.collectionIds?.map(sanitizeKnowledgeId)
      ?? (await this.listCollections())
        .filter((collection) => !input.scopes?.length || input.scopes.includes(collection.scope))
        .map((collection) => collection.id);
    if (collectionIds.length === 0) {
      return [];
    }
    const response = await this.requestElasticsearch(`/${collectionIds.map((id) => encodeURIComponent(this.indexName(id))).join(",")}/_search`, {
      method: "POST",
      body: {
        size: Math.max(limit * 3, limit),
        query: {
          bool: {
            filter: elasticsearchFilters(input.filters ?? {}),
            should: [
              {
                match: {
                  text: {
                    query: input.query,
                    boost: 2
                  }
                }
              },
              {
                script_score: {
                  query: { match_all: {} },
                  script: {
                    source: "cosineSimilarity(params.query_vector, 'embedding') + 1.0",
                    params: {
                      query_vector: queryEmbedding
                    }
                  }
                }
              }
            ],
            minimum_should_match: 1
          }
        }
      }
    }) as { hits?: { hits?: Array<{ _score?: number; _source?: Record<string, unknown> }> } };
    const ranked = (response.hits?.hits ?? [])
      .map((hit) => this.elasticsearchHitToResult(hit, queryTokens, input))
      .filter((result): result is KnowledgeSearchResult => Boolean(result))
      .filter((result) => result.score >= minScore)
      .sort((left, right) => right.score - left.score);
    const deduped = dedupeBy === "document" ? dedupeKnowledgeResultsByDocument(ranked) : ranked;
    return deduped.slice(0, limit).map((result, index) => input.includeDiagnostics
      ? {
          ...result,
          diagnostics: {
            ...(result.diagnostics ?? {
              queryTokenCount: queryTokens.size,
              matchedFilterCount: Object.keys(input.filters ?? {}).length
            }),
            rank: index + 1
          }
        }
      : result);
  }

  private elasticsearchHitToResult(
    hit: { _score?: number; _source?: Record<string, unknown> },
    queryTokens: Set<string>,
    input: KnowledgeSearchInput
  ): KnowledgeSearchResult | undefined {
    const source = hit._source;
    if (!source) {
      return undefined;
    }
    const text = String(source.text ?? "");
    const esScore = Number(hit._score ?? 0);
    const vectorScore = Number(Math.max(0, Math.min(1, esScore / (1 + esScore))).toFixed(6));
    const keywordScore = Number(keywordOverlapScore(queryTokens, text, input.query).toFixed(6));
    const score = Number((vectorScore * 0.75 + keywordScore * 0.25).toFixed(6));
    return {
      collectionId: String(source.collectionId ?? ""),
      collectionScope: String(source.collectionScope ?? "project") as KnowledgeScopeKind,
      documentId: String(source.documentId ?? ""),
      chunkId: String(source.chunkId ?? ""),
      text,
      score,
      vectorScore,
      keywordScore,
      ...(input.includeDiagnostics ? {
        diagnostics: {
          rank: 0,
          queryTokenCount: queryTokens.size,
          matchedFilterCount: Object.keys(input.filters ?? {}).length,
          dedupeKey: (input.dedupeBy ?? "chunk") === "document"
            ? `${String(source.collectionId ?? "")}:${String(source.documentId ?? "")}`
            : String(source.chunkId ?? "")
        }
      } : {}),
      metadata: isRecord(source.metadata) ? source.metadata : {},
      sourceUri: optionalString(source.sourceUri),
      sourceType: optionalString(source.sourceType),
      capturedAt: String(source.capturedAt ?? new Date(0).toISOString())
    };
  }

  private async deleteElasticsearchDocument(collectionId: string, documentId: string): Promise<void> {
    await this.requestElasticsearch(`/${encodeURIComponent(this.indexName(collectionId))}/_delete_by_query?refresh=true`, {
      method: "POST",
      body: {
        query: {
          term: {
            documentId: sanitizeKnowledgeId(documentId)
          }
        }
      },
      allowMissing: true
    });
  }

  private async requestElasticsearch(pathname: string, options: {
    method: string;
    body?: unknown;
    bodyText?: string;
    ndjson?: boolean;
    allowAlreadyExists?: boolean;
    allowMissing?: boolean;
  }): Promise<unknown> {
    if (!this.url) {
      throw new Error("Elasticsearch URL is not configured.");
    }
    const response = await fetch(`${this.url}${pathname}`, {
      method: options.method,
      headers: {
        "content-type": options.ndjson ? "application/x-ndjson" : "application/json",
        ...(this.apiKey ? { authorization: `ApiKey ${this.apiKey}` } : {})
      },
      body: options.bodyText ?? (options.body === undefined ? undefined : JSON.stringify(options.body))
    });
    const text = await response.text();
    if (!response.ok) {
      if (options.allowAlreadyExists && response.status === 400 && text.includes("resource_already_exists_exception")) {
        return text ? JSON.parse(text) : {};
      }
      if (options.allowMissing && response.status === 404) {
        return {};
      }
      throw new Error(`Elasticsearch request failed with ${response.status}: ${text}`);
    }
    return text ? JSON.parse(text) : {};
  }
}

export function createKnowledgeStore(rootDir: string, options: KnowledgeStoreOptions = {}): KnowledgeStoreProvider {
  const embeddingProvider = options.embeddingProvider ?? new HashingEmbeddingProvider();
  const backend = options.backend ?? parseKnowledgeBackendId(process.env.AGENT_HARNESS_KNOWLEDGE_BACKEND) ?? "local-json";
  if (backend === "qdrant") {
    return new QdrantKnowledgeStore(rootDir, embeddingProvider, options.qdrant);
  }
  if (backend === "lancedb") {
    return new LanceDbKnowledgeStore(rootDir, embeddingProvider, options.lancedb);
  }
  if (backend === "elasticsearch") {
    return new ElasticsearchKnowledgeStore(rootDir, embeddingProvider, options.elasticsearch);
  }
  return new LocalKnowledgeStore(rootDir, embeddingProvider);
}

export function createLocalKnowledgeStore(rootDir: string, embeddingProvider: EmbeddingProvider = new HashingEmbeddingProvider()): LocalKnowledgeStore {
  return new LocalKnowledgeStore(rootDir, embeddingProvider);
}

export function listKnowledgeBackends(): KnowledgeBackendDefinition[] {
  return [
    {
      id: "local-json",
      label: "Local JSON",
      status: "available",
      local: true,
      notes: ["Zero-dependency embedded provider used for local development, tests, and small stores."]
    },
    {
      id: "lancedb",
      label: "LanceDB",
      status: "optional-dependency-required",
      local: true,
      notes: ["Designed as the embedded vector backend path once the optional LanceDB package is added."]
    },
    {
      id: "qdrant",
      label: "Qdrant",
      status: "configured-service-required",
      local: true,
      notes: ["Designed for larger local service-backed vector stores when a local Qdrant instance is configured."]
    },
    {
      id: "elasticsearch",
      label: "Elasticsearch",
      status: "configured-service-required",
      local: false,
      notes: [
        "Planner-compatible hybrid BM25 + vector backend target.",
        "Current implementation keeps local JSON as the source of truth and fail-open fallback until the ES client is accepted."
      ]
    }
  ];
}

export function listEmbeddingProviders(): EmbeddingProviderDefinition[] {
  return [
    {
      id: "local-hashing",
      label: "Local hashing",
      status: "available",
      dimensions: 256,
      notes: ["Deterministic, free, offline fallback. Good for tests and basic retrieval, not semantic quality."]
    },
    {
      id: "ollama",
      label: "Ollama",
      status: "local-service-required",
      notes: ["Uses a local Ollama embedding model such as nomic-embed-text through /api/embed."]
    }
  ];
}

export async function ensureSpecialistCollections(
  rootDir: string,
  input: SpecialistCollectionInput,
  options: KnowledgeStoreOptions = {}
): Promise<SpecialistCollectionOutput> {
  const store = createKnowledgeStore(rootDir, options);
  const collections: KnowledgeCollection[] = [];
  const sharedMetadata = {
    projectId: input.projectId,
    projectPath: input.projectPath,
    workflowId: input.workflowId,
    agentRole: input.agentRole,
    researchTopic: input.researchTopic,
    marketDomain: input.marketDomain
  };
  if (input.projectId || input.projectPath) {
    collections.push(await store.upsertCollection({
      id: `project-${input.projectId ?? stableHash(input.projectPath ?? "project").toString(16)}`,
      scope: "project",
      label: "Project knowledge",
      metadata: sharedMetadata
    }));
  }
  if (input.workflowId) {
    collections.push(await store.upsertCollection({
      id: `workflow-${input.workflowId}`,
      scope: "workflow",
      label: "Workflow knowledge",
      metadata: sharedMetadata
    }));
  }
  if (input.agentRole) {
    collections.push(await store.upsertCollection({
      id: `agent-${input.agentRole}`,
      scope: "agent",
      label: `${input.agentRole} knowledge`,
      metadata: sharedMetadata
    }));
  }
  if (input.researchTopic) {
    collections.push(await store.upsertCollection({
      id: `research-${input.researchTopic}`,
      scope: "research",
      label: `${input.researchTopic} research`,
      metadata: sharedMetadata
    }));
  }
  if (input.marketDomain) {
    collections.push(await store.upsertCollection({
      id: `market-${input.marketDomain}`,
      scope: "market",
      label: `${input.marketDomain} market research`,
      metadata: sharedMetadata
    }));
  }
  return { collections };
}

export async function recordMarketMetric(rootDir: string, input: MarketMetricRecordInput): Promise<MarketMetricRecord> {
  const metrics = await readMarketMetrics(rootDir);
  const timestamp = new Date().toISOString();
  const record: MarketMetricRecord = {
    ...input,
    id: `metric-${stableHash(JSON.stringify({ ...input, observedAt: input.observedAt ?? timestamp })).toString(16)}`,
    observedAt: input.observedAt ?? timestamp,
    createdAt: timestamp
  };
  metrics.push(record);
  await writeMarketMetrics(rootDir, metrics);
  return record;
}

export async function queryMarketMetrics(rootDir: string, input: MarketMetricQueryInput): Promise<MarketMetricRecord[]> {
  const from = input.from ? Date.parse(input.from) : Number.NEGATIVE_INFINITY;
  const to = input.to ? Date.parse(input.to) : Number.POSITIVE_INFINITY;
  return (await readMarketMetrics(rootDir))
    .filter((record) => record.marketDomain === input.marketDomain)
    .filter((record) => !input.metric || record.metric === input.metric)
    .filter((record) => !input.entity || record.entity === input.entity)
    .filter((record) => {
      const observedAt = Date.parse(record.observedAt);
      return observedAt >= from && observedAt <= to;
    })
    .sort((left, right) => left.observedAt.localeCompare(right.observedAt))
    .slice(0, Math.max(1, Math.min(input.limit ?? 100, 1000)));
}

export function defaultKnowledgeRoot(repoPath: string): string {
  return path.join(repoPath, ".agent-harness", "knowledge");
}

async function readMarketMetrics(rootDir: string): Promise<MarketMetricRecord[]> {
  try {
    const raw = await fs.readFile(path.join(rootDir, "market-metrics.json"), "utf8");
    return JSON.parse(raw) as MarketMetricRecord[];
  } catch (error) {
    if (isNodeError(error, "ENOENT")) {
      return [];
    }
    throw error;
  }
}

async function writeMarketMetrics(rootDir: string, records: MarketMetricRecord[]): Promise<void> {
  await fs.mkdir(rootDir, { recursive: true });
  await fs.writeFile(path.join(rootDir, "market-metrics.json"), `${JSON.stringify(records, null, 2)}\n`, "utf8");
}

function chunkText(text: string, chunkSize: number, chunkOverlap: number): string[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) {
    return [];
  }
  const chunks: string[] = [];
  let cursor = 0;
  while (cursor < normalized.length) {
    const end = Math.min(normalized.length, cursor + chunkSize);
    const chunk = normalized.slice(cursor, end).trim();
    if (chunk) {
      chunks.push(chunk);
    }
    if (end >= normalized.length) {
      break;
    }
    cursor = Math.max(end - chunkOverlap, cursor + 1);
  }
  return chunks;
}

function dedupeKnowledgeResultsByDocument(results: KnowledgeSearchResult[]): KnowledgeSearchResult[] {
  const seen = new Set<string>();
  const deduped: KnowledgeSearchResult[] = [];
  for (const result of results) {
    const key = `${result.collectionId}:${result.documentId}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    deduped.push(result);
  }
  return deduped;
}

function keywordOverlapScore(queryTokens: Set<string>, text: string, rawQuery = ""): number {
  if (queryTokens.size === 0) {
    return 0;
  }
  const normalizedText = text.toLowerCase();
  const textTokens = tokenize(text);
  const textTokenSet = new Set(textTokens);
  let matches = 0;
  for (const token of queryTokens) {
    if (textTokenSet.has(token)) {
      matches += 1;
    }
  }
  const overlap = matches / queryTokens.size;
  const normalizedQuery = rawQuery.trim().toLowerCase();
  const phraseBoost = normalizedQuery && normalizedText.includes(normalizedQuery) ? 0.2 : 0;
  return Math.min(1, overlap + phraseBoost);
}

function cosineSimilarity(left: number[], right: number[]): number {
  const length = Math.min(left.length, right.length);
  let dot = 0;
  for (let index = 0; index < length; index += 1) {
    dot += (left[index] ?? 0) * (right[index] ?? 0);
  }
  return dot;
}

function normalizeVector(vector: number[]): number[] {
  const magnitude = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  return magnitude === 0 ? vector : vector.map((value) => value / magnitude);
}

function qdrantFilter(filters: Record<string, unknown>): Record<string, unknown> | undefined {
  const must = Object.entries(filters).map(([key, value]) => ({
    key: `metadata.${key}`,
    match: { value }
  }));
  return must.length > 0 ? { must } : undefined;
}

function qdrantPointId(collectionId: string, chunkId: string): number {
  return stableHash(`${collectionId}:${chunkId}`);
}

function elasticsearchDocumentId(collectionId: string, chunkId: string): string {
  return `${sanitizeKnowledgeId(collectionId)}:${sanitizeKnowledgeId(chunkId)}`;
}

function elasticsearchFilters(filters: Record<string, unknown>): Array<Record<string, unknown>> {
  return Object.entries(filters).flatMap(([key, expected]) => {
    const field = `metadata.${key}`;
    if (isPlainObject(expected)) {
      return elasticsearchOperatorFilters(field, expected as Record<string, unknown>);
    }
    return [{ term: { [field]: expected } }];
  });
}

function elasticsearchOperatorFilters(field: string, expected: Record<string, unknown>): Array<Record<string, unknown>> {
  const clauses: Array<Record<string, unknown>> = [];
  if ("eq" in expected) {
    clauses.push({ term: { [field]: expected.eq } });
  }
  if ("in" in expected) {
    const values = Array.isArray(expected.in) ? expected.in : [expected.in];
    clauses.push({ terms: { [field]: values } });
  }
  const lowerBound = expected.gte ?? expected.from ?? expected.min;
  const upperBound = expected.lte ?? expected.to ?? expected.max;
  if (lowerBound !== undefined || upperBound !== undefined) {
    clauses.push({
      range: {
        [field]: {
          ...(lowerBound !== undefined ? { gte: lowerBound } : {}),
          ...(upperBound !== undefined ? { lte: upperBound } : {})
        }
      }
    });
  }
  return clauses;
}

function parseKnowledgeBackendId(value: string | undefined): KnowledgeBackendId | undefined {
  return value === "local-json" || value === "lancedb" || value === "qdrant" || value === "elasticsearch" ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

async function importOptionalLanceDb(): Promise<any> {
  const dynamicImport = new Function("specifier", "return import(specifier)") as (specifier: string) => Promise<any>;
  try {
    return await dynamicImport("@lancedb/lancedb");
  } catch (firstError) {
    try {
      return await dynamicImport("vectordb");
    } catch {
      throw firstError;
    }
  }
}

function isOptionalDependencyError(error: unknown): boolean {
  return error instanceof Error && (
    error.message.includes("Cannot find package") ||
    error.message.includes("Cannot find module") ||
    error.message.includes("@lancedb/lancedb") ||
    error.message.includes("vectordb")
  );
}

function parseMetadataJson(value: unknown): Record<string, unknown> {
  if (typeof value !== "string") {
    return {};
  }
  try {
    const parsed = JSON.parse(value);
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function metadataMatches(metadata: Record<string, unknown>, filters: Record<string, unknown>): boolean {
  return Object.entries(filters).every(([key, expected]) => {
    const actual = metadata[key];
    if (isPlainObject(expected)) {
      return metadataOperatorMatches(actual, expected as Record<string, unknown>);
    }
    if (Array.isArray(actual)) {
      return actual.includes(expected);
    }
    return actual === expected;
  });
}

function metadataOperatorMatches(actual: unknown, expected: Record<string, unknown>): boolean {
  if ("eq" in expected && !metadataValueEquals(actual, expected.eq)) {
    return false;
  }
  if ("in" in expected) {
    const values = Array.isArray(expected.in) ? expected.in : [expected.in];
    if (!values.some((value) => metadataValueEquals(actual, value))) {
      return false;
    }
  }
  const lowerBound = expected.gte ?? expected.from ?? expected.min;
  if (lowerBound !== undefined && compareMetadataValues(actual, lowerBound) < 0) {
    return false;
  }
  const upperBound = expected.lte ?? expected.to ?? expected.max;
  if (upperBound !== undefined && compareMetadataValues(actual, upperBound) > 0) {
    return false;
  }
  return true;
}

function metadataValueEquals(actual: unknown, expected: unknown): boolean {
  if (Array.isArray(actual)) {
    return actual.some((value) => metadataValueEquals(value, expected));
  }
  return actual === expected;
}

function compareMetadataValues(actual: unknown, expected: unknown): number {
  const actualDate = metadataComparableDate(actual);
  const expectedDate = metadataComparableDate(expected);
  if (actualDate !== undefined && expectedDate !== undefined) {
    return actualDate - expectedDate;
  }
  const actualNumber = typeof actual === "number" ? actual : Number(actual);
  const expectedNumber = typeof expected === "number" ? expected : Number(expected);
  if (Number.isFinite(actualNumber) && Number.isFinite(expectedNumber)) {
    return actualNumber - expectedNumber;
  }
  return String(actual ?? "").localeCompare(String(expected ?? ""));
}

function metadataComparableDate(value: unknown): number | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.getTime() : undefined;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/g)
    .filter((token) => token.length > 1);
}

function stableDocumentId(text: string, sourceUri?: string): string {
  return `doc-${stableHash(`${sourceUri ?? ""}:${text}`).toString(16)}`;
}

function stableHash(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function sanitizeKnowledgeId(value: string): string {
  const sanitized = value.toLowerCase().replace(/[^a-z0-9_.-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!sanitized) {
    throw new Error("Knowledge collection/document id is required.");
  }
  return sanitized;
}

function isNodeError(error: unknown, code: string): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && error.code === code;
}
