import {
  KnowledgeDocumentInput,
  KnowledgeSearchResult,
  KnowledgeScopeKind,
  KnowledgeStoreOptions,
  KnowledgeStoreProvider,
  createKnowledgeStore,
  defaultKnowledgeRoot
} from "../knowledge";
import { ModelGateway, extractJsonText } from "../model-runtime";
import { makeId } from "../shared/id";
import { MemoryCandidate, RunRecord, TaskContract, WorkerProvider } from "../shared/types";
import {
  PlannerArtifactRecord,
  PlannerArtifactCitation,
  PlannerArtifactStatus,
  PlannerArtifactSearchResult,
  PlannerAskInput,
  PlannerAskResponse,
  PlannerAssessment,
  PlannerMemoryCandidateSuggestion,
  PlannerRefreshRun,
  PlannerRefreshStatus,
  PlannerSearchInput,
  PlannerSource,
  PlannerSourceArtifact,
  PlannerSourcePlugin,
  PlannerSourceStateRecord,
  PlannerTask,
  PLANNER_ITEM_TYPES,
  plannerAssessmentSchema,
  plannerAskInputSchema,
  plannerRefreshRunSchema,
  plannerSearchInputSchema,
  plannerSourceArtifactSchema
} from "./contracts";

export const PLANNER_ASSESSMENT_PROMPT_VERSION = "planner-assessment-v1";

export interface PlannerDatabaseStore {
  upsertPlannerArtifact(record: PlannerArtifactRecord): void;
  getPlannerArtifact(id: string): PlannerArtifactRecord | undefined;
  listPlannerArtifacts(filters?: { source?: PlannerSource; accountId?: string; status?: PlannerArtifactStatus; itemType?: string; priority?: string; from?: string; to?: string; person?: string; query?: string; limit?: number; offset?: number }): PlannerArtifactRecord[];
  createPlannerRefreshRun(run: PlannerRefreshRun): void;
  updatePlannerRefreshRun(run: PlannerRefreshRun): void;
  getPlannerRefreshRun(id: string): PlannerRefreshRun | undefined;
  upsertPlannerSourceState(record: PlannerSourceStateRecord): void;
  upsertPlannerTask(task: PlannerTask): void;
  listPlannerTasks(filters?: { artifactId?: string; state?: PlannerTask["state"]; limit?: number }): PlannerTask[];
  createMemoryCandidate(candidate: MemoryCandidate): void;
  listMemoryCandidates(filters?: { status?: string; type?: string; scope?: string; runId?: string; conversationId?: string; taskSessionId?: string }): MemoryCandidate[];
}

export interface PlannerServiceOptions {
  database: PlannerDatabaseStore;
  knowledgeStore: KnowledgeStoreProvider;
  modelGateway?: ModelGateway;
  assessment?: PlannerAssessmentRuntimeOptions;
  now?: () => string;
  collectionScope?: KnowledgeScopeKind;
  chunkSize?: number;
  chunkOverlap?: number;
}

export interface PlannerAssessmentRuntimeOptions {
  provider?: WorkerProvider;
  model?: string;
  repoPath?: string;
  maxAttempts?: number;
  heuristicFallback?: boolean;
  promptVersion?: string;
  batchSize?: number;
  batchSizeBySource?: Partial<Record<PlannerSource, number>>;
}

interface PlannerAskRewrite {
  query: string;
  from?: string;
  to?: string;
}

export interface CreatePlannerServiceInput {
  database: PlannerDatabaseStore;
  repoPath?: string;
  knowledgeRoot?: string;
  knowledgeOptions?: KnowledgeStoreOptions;
  knowledgeStore?: KnowledgeStoreProvider;
  modelGateway?: ModelGateway;
  assessment?: PlannerAssessmentRuntimeOptions;
  now?: () => string;
}

export interface IngestPlannerArtifactInput {
  artifact: PlannerSourceArtifact;
  assessment?: PlannerAssessment;
  override?: Record<string, unknown>;
  status?: PlannerArtifactStatus;
  searchableText?: string;
}

export interface IngestPlannerArtifactOutput {
  artifact: PlannerArtifactRecord;
  wasDuplicate: boolean;
  knowledgeCollectionId: string;
  knowledgeDocumentId: string;
}

export interface StartPlannerRefreshRunInput {
  id?: string;
  source: PlannerSource;
  accountId: string;
  metadata?: Record<string, unknown>;
}

export interface CompletePlannerRefreshRunInput {
  runId: string;
  status?: Extract<PlannerRefreshStatus, "completed" | "failed" | "canceled">;
  processedCount: number;
  skippedCount: number;
  errorCount: number;
  metadata?: Record<string, unknown>;
}

export interface RefreshPlannerSourceInput {
  plugin: PlannerSourcePlugin;
  accountId: string;
  startDate?: string;
  endDate?: string;
  force?: boolean;
}

export interface AssessPlannerArtifactInput {
  artifact: PlannerSourceArtifact;
  sourceHints?: string[];
  heuristicFallback?: boolean;
  provider?: WorkerProvider;
  model?: string;
  repoPath?: string;
}

export class PlannerService {
  private readonly now: () => string;
  private readonly collectionScope: KnowledgeScopeKind;

  public constructor(private readonly options: PlannerServiceOptions) {
    this.now = options.now ?? (() => new Date().toISOString());
    this.collectionScope = options.collectionScope ?? "project";
  }

  public async searchArtifacts(input: Partial<PlannerSearchInput> & { query: string }): Promise<PlannerArtifactSearchResult[]> {
    const parsed = plannerSearchInputSchema.parse(input);
    const collections = await this.plannerSearchCollectionIds(parsed);
    if (collections.length === 0) {
      return [];
    }
    const filters = removeUndefinedValues({
      planner: true,
      source: parsed.sources.length > 0 ? { in: parsed.sources } : undefined,
      accountId: parsed.accountId,
      receivedAt: plannerDateRangeFilter(parsed.from, parsed.to)
    });
    const results = await this.options.knowledgeStore.search({
      query: parsed.query,
      collectionIds: collections,
      filters,
      limit: parsed.limit,
      dedupeBy: "document",
      minScore: 0.05,
      includeDiagnostics: parsed.includeDiagnostics
    });
    return results
      .map((result) => this.plannerSearchResultFromKnowledge(result, parsed))
      .filter((result): result is PlannerArtifactSearchResult => Boolean(result));
  }

  public async ask(input: PlannerAskInput): Promise<PlannerAskResponse> {
    const parsed = plannerAskInputSchema.parse(input);
    const query = latestPlannerUserMessage(parsed.messages);
    const rewrite = rewritePlannerAskQuery(query, this.now(), {
      from: parsed.from,
      to: parsed.to
    });
    const sources = parsed.sources.length ? parsed.sources : plannerAskInferredSources(rewrite.query);
    const itemTypes = parsed.itemTypes.length ? parsed.itemTypes : plannerAskInferredItemTypes(rewrite.query);
    const searchResults = await this.searchArtifacts({
      query: rewrite.query,
      sources,
      accountId: parsed.accountId,
      from: rewrite.from,
      to: rewrite.to,
      itemTypes,
      limit: parsed.k
    });
    const directResults = this.plannerAskDirectArtifactResults({
      query: rewrite.query,
      sources,
      accountId: parsed.accountId,
      from: rewrite.from,
      to: rewrite.to,
      itemTypes,
      limit: parsed.k
    });
    const allResults = mergePlannerAskResults(searchResults, directResults);
    const rankedResults = rankPlannerAskResults(query, allResults, this.now());
    const citationResults = plannerAskCitationResults(query, rankedResults);
    const citations = dedupePlannerCitations(citationResults.map((result) => ({
      artifactId: result.artifactId,
      source: result.source,
      title: result.title,
      label: result.citation.label,
      uri: result.citation.uri
    })));
    if (allResults.length === 0) {
      return {
        answer: "No relevant planner artifacts were found for that question. I do not have enough grounded context to answer it.",
        citations: [],
        searchResults: [],
        metadata: {
          noContext: true,
          retrievalCount: 0,
          generatedBy: "deterministic",
          originalQuery: query,
          rewrittenQuery: rewrite.query === query ? undefined : rewrite.query,
          from: rewrite.from,
          to: rewrite.to
        }
      };
    }
    const deterministicAnswer = deterministicPlannerAnswer(query, rankedResults);
    const modelAnswer = await this.modelPlannerAnswer({
      query,
      rewrite,
      results: citationResults,
      deterministicAnswer
    });
    return {
      answer: modelAnswer.answer,
      citations,
      searchResults: rankedResults,
      metadata: {
        noContext: false,
        retrievalCount: rankedResults.length,
        generatedBy: modelAnswer.generatedBy,
        originalQuery: query,
        rewrittenQuery: rewrite.query === query ? undefined : rewrite.query,
        from: rewrite.from,
        to: rewrite.to,
        modelFallbackReason: modelAnswer.fallbackReason
      }
    };
  }

  private async modelPlannerAnswer(input: {
    query: string;
    rewrite: PlannerAskRewrite;
    results: PlannerArtifactSearchResult[];
    deterministicAnswer: string;
  }): Promise<{ answer: string; generatedBy: "deterministic" | "model"; fallbackReason?: string }> {
    const gateway = this.options.modelGateway;
    if (!gateway || input.results.length === 0) {
      return { answer: input.deterministicAnswer, generatedBy: "deterministic" };
    }
    try {
      const timestamp = this.now();
      const run = plannerAskRun({
        provider: "codex",
        repoPath: this.options.assessment?.repoPath ?? process.cwd(),
        timestamp
      });
      const response = await gateway.generate({
        run,
        task: plannerAskTask(run.id, input.query, timestamp),
        promptKind: "planner.answer",
        systemPrompt: plannerAskSystemPrompt(),
        userPrompt: buildPlannerAskPrompt(input),
        format: "json",
        sandbox: "read-only",
        temperature: 0
      });
      const answer = sanitizePlannerAskAnswer(parsePlannerAskModelOutput(response.text), input.query);
      return { answer, generatedBy: "model" };
    } catch (error) {
      return {
        answer: input.deterministicAnswer,
        generatedBy: "deterministic",
        fallbackReason: error instanceof Error ? error.message : String(error)
      };
    }
  }

  public async ingestArtifact(input: IngestPlannerArtifactInput): Promise<IngestPlannerArtifactOutput> {
    const artifact = plannerSourceArtifactSchema.parse(input.artifact);
    const assessment = input.assessment ? plannerAssessmentSchema.parse(input.assessment) : undefined;
    const id = plannerArtifactId(artifact.source, artifact.accountId, artifact.sourceId);
    const existing = this.options.database.getPlannerArtifact(id);
    const timestamp = this.now();
    const collection = await this.options.knowledgeStore.upsertCollection({
      id: plannerKnowledgeCollectionId(artifact.source, artifact.accountId),
      scope: this.collectionScope,
      label: plannerKnowledgeCollectionLabel(artifact.source, artifact.accountId),
      description: `Planner artifacts from ${artifact.source} for ${artifact.accountId}.`,
      metadata: {
        planner: true,
        plannerSource: artifact.source,
        plannerAccountId: artifact.accountId
      }
    });
    const document = plannerKnowledgeDocumentInput({
      artifact,
      artifactId: id,
      assessment: assessment ?? existing?.assessment,
      searchableText: input.searchableText ?? defaultPlannerSearchableText(artifact),
      capturedAt: artifact.receivedAt ?? timestamp
    });
    const ingest = await this.options.knowledgeStore.ingest({
      collectionId: collection.id,
      documents: [document],
      chunkSize: this.options.chunkSize,
      chunkOverlap: this.options.chunkOverlap
    });
    const knowledgeDocumentId = ingest.documentIds[0];
    if (!knowledgeDocumentId) {
      throw new Error(`Planner artifact did not produce a knowledge document: ${id}`);
    }

    const record = buildPlannerArtifactRecord({
      artifact,
      id,
      existing,
      assessment,
      override: input.override,
      status: input.status,
      knowledgeCollectionId: collection.id,
      knowledgeDocumentId,
      timestamp
    });
    this.options.database.upsertPlannerArtifact(record);
    if (record.assessment) {
      this.projectTasksForArtifact(record);
      this.materializeMemoryCandidates(record);
    }
    return {
      artifact: record,
      wasDuplicate: Boolean(existing),
      knowledgeCollectionId: collection.id,
      knowledgeDocumentId
    };
  }

  public hasSourceArtifact(artifact: PlannerSourceArtifact): boolean {
    const parsed = plannerSourceArtifactSchema.parse(artifact);
    return Boolean(this.options.database.getPlannerArtifact(
      plannerArtifactId(parsed.source, parsed.accountId, parsed.sourceId)
    ));
  }

  public shouldSkipSourceArtifact(artifact: PlannerSourceArtifact): boolean {
    const parsed = plannerSourceArtifactSchema.parse(artifact);
    const existing = this.options.database.getPlannerArtifact(
      plannerArtifactId(parsed.source, parsed.accountId, parsed.sourceId)
    );
    return Boolean(existing && existing.status === "active" && (!parsed.etag || existing.etag === parsed.etag));
  }

  public startRefreshRun(input: StartPlannerRefreshRunInput): PlannerRefreshRun {
    const timestamp = this.now();
    const run = plannerRefreshRunSchema.parse({
      id: input.id ?? makeId("planner_refresh"),
      source: input.source,
      accountId: input.accountId,
      status: "running",
      startedAt: timestamp,
      processedCount: 0,
      skippedCount: 0,
      errorCount: 0,
      metadata: input.metadata ?? {}
    });
    this.options.database.createPlannerRefreshRun(run);
    return run;
  }

  public completeRefreshRun(input: CompletePlannerRefreshRunInput): PlannerRefreshRun {
    const existing = this.options.database.getPlannerRefreshRun(input.runId);
    if (!existing) {
      throw new Error(`Planner refresh run not found: ${input.runId}`);
    }
    const run = plannerRefreshRunSchema.parse({
      ...existing,
      status: input.status ?? "completed",
      completedAt: this.now(),
      processedCount: input.processedCount,
      skippedCount: input.skippedCount,
      errorCount: input.errorCount,
      metadata: {
        ...existing.metadata,
        ...(input.metadata ?? {})
      }
    });
    this.options.database.updatePlannerRefreshRun(run);
    return run;
  }

  public async refreshSource(input: RefreshPlannerSourceInput): Promise<PlannerRefreshRun> {
    const run = this.startRefreshRun({
      source: input.plugin.name,
      accountId: input.accountId,
      metadata: {
        force: input.force ?? false,
        startDate: input.startDate,
        endDate: input.endDate
      }
    });
    let processedCount = 0;
    let skippedCount = 0;
    let errorCount = 0;
    const seenSourceIds = new Set<string>();
    const batchCandidates: Array<{ artifact: PlannerSourceArtifact; searchableText: string }> = [];
    const errorSamples: Array<{ sourceId?: string; message: string; stack?: string }> = [];

    try {
      for await (const artifact of input.plugin.iterArtifacts({
        accountId: input.accountId,
        startDate: input.startDate,
        endDate: input.endDate,
        force: input.force
      })) {
        try {
          seenSourceIds.add(artifact.sourceId);
          if (!input.force && this.shouldSkipSourceArtifact(artifact)) {
            skippedCount += 1;
            continue;
          }
          const synthesizedAssessment = input.plugin.synthesizeAssessment?.(artifact);
          const assessment = synthesizedAssessment
            ? plannerAssessmentSchema.parse({
                ...synthesizedAssessment,
                priority: input.plugin.postAssessPriority?.(artifact, synthesizedAssessment) ?? synthesizedAssessment.priority
              })
            : this.options.modelGateway
              ? undefined
              : undefined;
          if (!synthesizedAssessment && this.options.modelGateway && this.assessmentBatchSize(input.plugin.name) > 1) {
            batchCandidates.push({
              artifact,
              searchableText: input.plugin.searchableText(artifact)
            });
            continue;
          }
          const modelAssessment = !synthesizedAssessment && this.options.modelGateway
            ? await this.assessArtifact({ artifact })
            : undefined;
          await this.ingestArtifact({
            artifact,
            assessment: assessment ?? modelAssessment,
            searchableText: input.plugin.searchableText(artifact)
          });
          processedCount += 1;
        } catch (error) {
          errorCount += 1;
          if (errorSamples.length < 5) {
            errorSamples.push({
              sourceId: artifact.sourceId,
              message: error instanceof Error ? error.message : String(error),
              ...(error instanceof Error && error.stack ? { stack: error.stack } : {})
            });
          }
        }
      }
      for (const batch of chunkArray(batchCandidates, this.assessmentBatchSize(input.plugin.name))) {
        try {
          const assessments = await this.assessArtifacts({
            artifacts: batch.map((candidate) => candidate.artifact),
            sourceHints: [input.plugin.assessorHint()],
            heuristicFallback: this.options.assessment?.heuristicFallback
          });
          for (const [index, candidate] of batch.entries()) {
            try {
              const rawAssessment = assessments[index];
              const assessment = rawAssessment
                ? plannerAssessmentSchema.parse({
                    ...rawAssessment,
                    priority: input.plugin.postAssessPriority?.(candidate.artifact, rawAssessment) ?? rawAssessment.priority
                  })
                : undefined;
              await this.ingestArtifact({
                artifact: candidate.artifact,
                assessment,
                searchableText: candidate.searchableText
              });
              processedCount += 1;
            } catch (error) {
              errorCount += 1;
              if (errorSamples.length < 5) {
                errorSamples.push({
                  sourceId: candidate.artifact.sourceId,
                  message: error instanceof Error ? error.message : String(error),
                  ...(error instanceof Error && error.stack ? { stack: error.stack } : {})
                });
              }
            }
          }
        } catch (error) {
          errorCount += batch.length;
          if (errorSamples.length < 5) {
            errorSamples.push({
              message: error instanceof Error ? error.message : String(error),
              ...(error instanceof Error && error.stack ? { stack: error.stack } : {})
            });
          }
        }
      }
      const deletedCount = this.reconcileMissingSourceArtifacts({
        source: input.plugin.name,
        accountId: input.accountId,
        startDate: input.startDate,
        endDate: input.endDate,
        seenSourceIds
      });

      const completed = this.completeRefreshRun({
        runId: run.id,
        processedCount,
        skippedCount,
        errorCount,
        metadata: {
          outcome: "completed",
          seenSourceIds: seenSourceIds.size,
          deletedCount,
          ...(errorSamples.length ? { errorSamples } : {})
        }
      });
      this.options.database.upsertPlannerSourceState({
        source: input.plugin.name,
        accountId: input.accountId,
        key: "lastSuccessfulRefresh",
        value: {
          completedAt: completed.completedAt,
          startDate: input.startDate,
          endDate: input.endDate,
          force: input.force ?? false
        },
        updatedAt: completed.completedAt ?? this.now()
      });
      await input.plugin.onRunComplete?.({
        source: input.plugin.name,
        accountId: input.accountId,
        processedCount,
        skippedCount,
        errorCount
      });
      return completed;
    } catch (error) {
      return this.completeRefreshRun({
        runId: run.id,
        status: "failed",
        processedCount,
        skippedCount,
        errorCount: errorCount + 1,
        metadata: {
          outcome: "failed",
          error: error instanceof Error ? error.message : String(error)
        }
      });
    }
  }

  public async countPending(input: { plugin: PlannerSourcePlugin; accountId: string; startDate?: string; endDate?: string }): Promise<number | null> {
    return input.plugin.countPending({
      accountId: input.accountId,
      startDate: input.startDate,
      endDate: input.endDate
    });
  }

  private assessmentBatchSize(source: PlannerSource): number {
    const configured = this.options.assessment?.batchSizeBySource?.[source] ?? this.options.assessment?.batchSize ?? 1;
    return Math.max(1, Math.min(10, Math.trunc(configured)));
  }

  public reconcileMissingSourceArtifacts(input: {
    source: PlannerSource;
    accountId: string;
    startDate?: string;
    endDate?: string;
    seenSourceIds: Set<string>;
  }): number {
    if (input.source !== "google-calendar" || !input.startDate || !input.endDate) {
      return 0;
    }
    const timestamp = this.now();
    let deletedCount = 0;
    const existing = this.options.database.listPlannerArtifacts({
      source: input.source,
      accountId: input.accountId,
      status: "active",
      from: input.startDate,
      to: input.endDate,
      limit: 500
    });
    for (const artifact of existing) {
      if (input.seenSourceIds.has(artifact.sourceId)) {
        continue;
      }
      this.options.database.upsertPlannerArtifact({
        ...artifact,
        status: "deleted",
        updatedAt: timestamp
      });
      deletedCount += 1;
    }
    return deletedCount;
  }

  public async assessArtifact(input: AssessPlannerArtifactInput): Promise<PlannerAssessment> {
    const artifact = plannerSourceArtifactSchema.parse(input.artifact);
    const assessedAt = this.now();
    const promptVersion = this.options.assessment?.promptVersion ?? PLANNER_ASSESSMENT_PROMPT_VERSION;
    const fallbackEnabled = input.heuristicFallback ?? this.options.assessment?.heuristicFallback ?? false;
    const gateway = this.options.modelGateway;
    const attempts = Math.max(1, Math.min(3, Math.trunc(this.options.assessment?.maxAttempts ?? 2)));
    let lastError: unknown;

    if (gateway) {
      for (let attempt = 1; attempt <= attempts; attempt += 1) {
        try {
          const provider = input.provider ?? this.options.assessment?.provider ?? "codex";
          const model = input.model ?? this.options.assessment?.model;
          const repoPath = input.repoPath ?? this.options.assessment?.repoPath ?? process.cwd();
          const run = plannerAssessmentRun({
            provider,
            model,
            repoPath,
            timestamp: assessedAt
          });
          const response = await gateway.generate({
            run,
            task: plannerAssessmentTask(run.id, artifact, assessedAt),
            promptKind: "planner.assessment",
            systemPrompt: plannerAssessmentSystemPrompt(),
            userPrompt: buildPlannerAssessmentPrompt({
              artifact,
              sourceHints: input.sourceHints,
              promptVersion
            }),
            format: "json",
            sandbox: "read-only",
            temperature: 0
          });
          return parsePlannerAssessmentModelOutput(response.text, {
            assessedAt,
            promptVersion,
            provider: response.provider,
            model: response.model,
            fallback: false,
            attempt
          });
        } catch (error) {
          lastError = error;
        }
      }
    } else {
      lastError = new Error("Planner assessment requires a model gateway unless heuristic fallback is enabled.");
    }

    if (fallbackEnabled) {
      return heuristicPlannerAssessment(artifact, {
        assessedAt,
        promptVersion,
        error: lastError instanceof Error ? lastError.message : String(lastError)
      });
    }

    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }

  public async assessArtifacts(input: {
    artifacts: PlannerSourceArtifact[];
    sourceHints?: string[];
    provider?: WorkerProvider;
    model?: string;
    repoPath?: string;
    heuristicFallback?: boolean;
  }): Promise<PlannerAssessment[]> {
    const artifacts = input.artifacts.map((artifact) => plannerSourceArtifactSchema.parse(artifact));
    if (artifacts.length === 0) {
      return [];
    }
    if (artifacts.length === 1) {
      return [await this.assessArtifact({
        artifact: artifacts[0]!,
        sourceHints: input.sourceHints,
        provider: input.provider,
        model: input.model,
        repoPath: input.repoPath,
        heuristicFallback: input.heuristicFallback
      })];
    }

    const assessedAt = this.now();
    const promptVersion = this.options.assessment?.promptVersion ?? PLANNER_ASSESSMENT_PROMPT_VERSION;
    const fallbackEnabled = input.heuristicFallback ?? this.options.assessment?.heuristicFallback ?? false;
    const gateway = this.options.modelGateway;
    if (!gateway) {
      if (fallbackEnabled) {
        return artifacts.map((artifact) => heuristicPlannerAssessment(artifact, {
          assessedAt,
          promptVersion,
          error: "Planner batch assessment requires a model gateway unless heuristic fallback is enabled."
        }));
      }
      throw new Error("Planner batch assessment requires a model gateway unless heuristic fallback is enabled.");
    }

    try {
      const provider = input.provider ?? this.options.assessment?.provider ?? "codex";
      const model = input.model ?? this.options.assessment?.model;
      const repoPath = input.repoPath ?? this.options.assessment?.repoPath ?? process.cwd();
      const run = plannerAssessmentRun({
        provider,
        model,
        repoPath,
        timestamp: assessedAt
      });
      const response = await gateway.generate({
        run,
        task: plannerAssessmentBatchTask(run.id, artifacts, assessedAt),
        promptKind: "planner.assessment.batch",
        systemPrompt: plannerAssessmentBatchSystemPrompt(),
        userPrompt: buildPlannerAssessmentBatchPrompt({
          artifacts,
          sourceHints: input.sourceHints,
          promptVersion
        }),
        format: "json",
        sandbox: "read-only",
        temperature: 0
      });
      return parsePlannerAssessmentBatchModelOutput(response.text, {
        artifacts,
        assessedAt,
        promptVersion,
        provider: response.provider,
        model: response.model
      });
    } catch (error) {
      if (!fallbackEnabled) {
        throw error;
      }
      return artifacts.map((artifact) => heuristicPlannerAssessment(artifact, {
        assessedAt,
        promptVersion,
        error: error instanceof Error ? error.message : String(error)
      }));
    }
  }

  public projectTasksForArtifact(artifact: PlannerArtifactRecord): PlannerTask[] {
    const timestamp = this.now();
    const existing = this.options.database.listPlannerTasks({
      artifactId: artifact.id,
      limit: 500
    });
    const existingById = new Map(existing.map((task) => [task.id, task]));
    const overrideItemType = plannerOverrideItemType(artifact);
    const effectiveItemType = overrideItemType ?? artifact.assessment?.itemType;
    const shouldProject = artifact.status === "active" &&
      artifact.assessment &&
      !artifact.assessment.excluded &&
      effectiveItemType !== "discard" &&
      (effectiveItemType === "task" || (!overrideItemType && artifact.assessment.actionItems.length > 0));
    const projected: PlannerTask[] = [];
    const desiredIds = new Set<string>();

    if (shouldProject) {
      for (const [index, actionItem] of artifact.assessment!.actionItems.entries()) {
        const id = plannerDerivedTaskId(artifact.id, actionItem);
        desiredIds.add(id);
        const previous = existingById.get(id);
        const task: PlannerTask = {
          id,
          artifactId: artifact.id,
          isManual: false,
          title: actionItem,
          description: artifact.assessment!.summary,
          priority: artifact.assessment!.priority,
          state: previous?.state ?? "open",
          dueDate: previous?.dueDate ?? null,
          scheduledDate: previous?.scheduledDate ?? null,
          completedAt: previous?.completedAt ?? null,
          sortOrder: previous?.sortOrder ?? index + 1,
          metadata: {
            ...(previous?.metadata ?? {}),
            derived: true,
            actionItem,
            actionItemHash: stableHash(normalizeActionItem(actionItem)).toString(16),
            artifactId: artifact.id,
            source: artifact.source,
            sourceId: artifact.sourceId,
            accountId: artifact.accountId,
            knowledgeCollectionId: artifact.knowledgeCollectionId,
            knowledgeDocumentId: artifact.knowledgeDocumentId
          },
          createdAt: previous?.createdAt ?? timestamp,
          updatedAt: timestamp
        };
        this.options.database.upsertPlannerTask(task);
        projected.push(task);
      }
    }

    for (const task of existing) {
      if (task.isManual || desiredIds.has(task.id) || task.state === "archived") {
        continue;
      }
      const archived: PlannerTask = {
        ...task,
        state: "archived",
        updatedAt: timestamp
      };
      this.options.database.upsertPlannerTask(archived);
      projected.push(archived);
    }

    return projected;
  }

  public materializeMemoryCandidates(artifact: PlannerArtifactRecord): MemoryCandidate[] {
    if (!artifact.assessment?.memoryCandidates.length) {
      return [];
    }
    const timestamp = this.now();
    const existingKeys = new Set(
      this.options.database.listMemoryCandidates()
        .filter((candidate) => candidate.status !== "rejected")
        .map((candidate) => normalizeMemoryCandidateKey(candidate.type, candidate.content))
    );
    const created: MemoryCandidate[] = [];

    for (const suggestion of artifact.assessment.memoryCandidates) {
      const candidateType = plannerMemoryCandidateType(suggestion);
      if (!candidateType) {
        continue;
      }
      const key = normalizeMemoryCandidateKey(candidateType, suggestion.content);
      if (existingKeys.has(key)) {
        continue;
      }
      existingKeys.add(key);
      const candidate: MemoryCandidate = {
        id: makeId("mcand"),
        type: candidateType,
        scope: suggestion.scope,
        content: suggestion.content,
        source: "coordinator",
        confidence: suggestion.confidence,
        status: "candidate",
        evidenceEventIds: [artifact.id],
        tags: plannerMemoryCandidateTags(artifact, suggestion),
        metadata: {
          ...suggestion.metadata,
          category: suggestion.category,
          planner: true,
          plannerArtifactId: artifact.id,
          source: artifact.source,
          sourceId: artifact.sourceId,
          accountId: artifact.accountId,
          knowledgeCollectionId: artifact.knowledgeCollectionId,
          knowledgeDocumentId: artifact.knowledgeDocumentId,
          assessedAt: artifact.assessment.assessedAt,
          receivedAt: artifact.receivedAt
        },
        createdAt: timestamp,
        updatedAt: timestamp
      };
      this.options.database.createMemoryCandidate(candidate);
      created.push(candidate);
    }

    return created;
  }

  private async plannerSearchCollectionIds(input: PlannerSearchInput): Promise<string[]> {
    const collections = await this.options.knowledgeStore.listCollections();
    return collections
      .filter((collection) => collection.metadata.planner === true)
      .filter((collection) => input.sources.length === 0 || input.sources.includes(String(collection.metadata.plannerSource) as PlannerSource))
      .filter((collection) => !input.accountId || collection.metadata.plannerAccountId === input.accountId)
      .map((collection) => collection.id);
  }

  private plannerSearchResultFromKnowledge(result: KnowledgeSearchResult, input: PlannerSearchInput): PlannerArtifactSearchResult | undefined {
    const artifactId = typeof result.metadata.artifactId === "string" ? result.metadata.artifactId : result.documentId;
    const artifact = this.options.database.getPlannerArtifact(artifactId);
    if (!artifact || artifact.status !== "active") {
      return undefined;
    }
    if (input.sources.length > 0 && !input.sources.includes(artifact.source)) {
      return undefined;
    }
    if (input.accountId && artifact.accountId !== input.accountId) {
      return undefined;
    }
    if (input.from && (!artifact.receivedAt || artifact.receivedAt < input.from)) {
      return undefined;
    }
    if (input.to && (!artifact.receivedAt || artifact.receivedAt > input.to)) {
      return undefined;
    }
    const itemType = plannerOverrideItemType(artifact) ?? artifact.assessment?.itemType;
    if (input.itemTypes.length > 0 && (!itemType || !input.itemTypes.includes(itemType))) {
      return undefined;
    }
    const priority = typeof artifact.override.priority === "string"
      ? artifact.override.priority as PlannerArtifactSearchResult["priority"]
      : artifact.assessment?.priority;
    return {
      artifactId: artifact.id,
      source: artifact.source,
      accountId: artifact.accountId,
      title: artifact.title || "(untitled artifact)",
      snippet: plannerSearchSnippet(result.text, input.query),
      receivedAt: artifact.receivedAt,
      itemType,
      priority,
      score: result.score,
      vectorScore: result.vectorScore,
      keywordScore: result.keywordScore,
      knowledgeCollectionId: artifact.knowledgeCollectionId ?? result.collectionId,
      knowledgeDocumentId: artifact.knowledgeDocumentId ?? result.documentId,
      citation: plannerArtifactCitation(artifact),
      metadata: {
        sourceUri: result.sourceUri,
        sourceType: result.sourceType,
        startTime: stringFromPlannerUnknown(artifact.sourceData.startTime) || artifact.receivedAt,
        endTime: stringFromPlannerUnknown(artifact.sourceData.endTime),
        startTimeZone: stringFromPlannerUnknown(artifact.sourceData.startTimeZone),
        endTimeZone: stringFromPlannerUnknown(artifact.sourceData.endTimeZone),
        location: stringFromPlannerUnknown(artifact.sourceData.location),
        allDay: artifact.sourceData.allDay === true,
        eventType: stringFromPlannerUnknown(artifact.sourceData.eventType),
        chunkId: result.chunkId,
        diagnostics: result.diagnostics
      }
    };
  }

  private plannerAskDirectArtifactResults(input: {
    query: string;
    sources: PlannerSource[];
    accountId?: string;
    from?: string;
    to?: string;
    itemTypes: PlannerSearchInput["itemTypes"];
    limit: number;
  }): PlannerArtifactSearchResult[] {
    if (input.sources.length > 0 && !input.sources.includes("google-calendar")) {
      return [];
    }
    if (!/\b(when|what time|next|upcoming|soonest|appointment|apt|meeting|event|calendar|grooming|dentist|doctor)\b/i.test(input.query)) {
      return [];
    }
    const tokens = plannerAskQueryTokens(input.query);
    if (tokens.length === 0) {
      return [];
    }
    const fromMs = input.from ? new Date(input.from).getTime() : Number.NEGATIVE_INFINITY;
    const toMs = input.to ? new Date(input.to).getTime() : Number.POSITIVE_INFINITY;
    return this.options.database.listPlannerArtifacts({
      source: "google-calendar",
      accountId: input.accountId,
      status: "active",
      from: input.from,
      to: input.to,
      limit: Math.max(100, input.limit * 20)
    }).map((artifact) => this.plannerDirectSearchResult(artifact, input.query, tokens))
      .filter((result): result is PlannerArtifactSearchResult => Boolean(result))
      .filter((result) => {
        if (input.itemTypes.length > 0 && (!result.itemType || !input.itemTypes.includes(result.itemType))) {
          return false;
        }
        const start = plannerAnswerDateValue(result);
        const startMs = start ? new Date(start).getTime() : Number.NaN;
        return !Number.isFinite(startMs) || (startMs >= fromMs && startMs <= toMs);
      })
      .sort((left, right) => right.score - left.score)
      .slice(0, input.limit);
  }

  private plannerDirectSearchResult(artifact: PlannerArtifactRecord, query: string, tokens: string[]): PlannerArtifactSearchResult | undefined {
    const itemType = plannerOverrideItemType(artifact) ?? artifact.assessment?.itemType;
    const searchable = plannerNormalizedSearchText([
      artifact.title,
      artifact.bodyPreview,
      stringFromPlannerUnknown(artifact.sourceData.location),
      stringFromPlannerUnknown(artifact.sourceData.eventType),
      stringFromPlannerUnknown(artifact.sourceData.calendarId)
    ].filter(Boolean).join(" "));
    const title = plannerNormalizedSearchText(artifact.title);
    let tokenHits = 0;
    let titleHits = 0;
    for (const token of tokens) {
      if (title.includes(token)) {
        titleHits += 1;
        tokenHits += 1;
      } else if (searchable.includes(token)) {
        tokenHits += 1;
      }
    }
    if (tokenHits === 0 || titleHits === 0) {
      return undefined;
    }
    const priority = typeof artifact.override.priority === "string"
      ? artifact.override.priority as PlannerArtifactSearchResult["priority"]
      : artifact.assessment?.priority;
    const startTime = stringFromPlannerUnknown(artifact.sourceData.startTime) || artifact.receivedAt;
    const endTime = stringFromPlannerUnknown(artifact.sourceData.endTime);
    return {
      artifactId: artifact.id,
      source: artifact.source,
      accountId: artifact.accountId,
      title: artifact.title || "(untitled artifact)",
      snippet: plannerSearchSnippet([
        artifact.title,
        startTime ? `Starts: ${startTime}` : "",
        endTime ? `Ends: ${endTime}` : "",
        artifact.bodyPreview,
        stringFromPlannerUnknown(artifact.sourceData.location) ? `Location: ${stringFromPlannerUnknown(artifact.sourceData.location)}` : ""
      ].filter(Boolean).join(" "), query),
      receivedAt: artifact.receivedAt,
      itemType,
      priority,
      score: 0.6 + (titleHits * 8) + (tokenHits * 2),
      knowledgeCollectionId: artifact.knowledgeCollectionId,
      knowledgeDocumentId: artifact.knowledgeDocumentId,
      citation: plannerArtifactCitation(artifact),
      metadata: {
        sourceUri: `aegis://planner/artifacts/${encodeURIComponent(artifact.id)}`,
        startTime,
        endTime,
        startTimeZone: stringFromPlannerUnknown(artifact.sourceData.startTimeZone),
        endTimeZone: stringFromPlannerUnknown(artifact.sourceData.endTimeZone),
        location: stringFromPlannerUnknown(artifact.sourceData.location),
        allDay: artifact.sourceData.allDay === true,
        eventType: stringFromPlannerUnknown(artifact.sourceData.eventType),
        diagnostics: {
          directPlannerArtifactMatch: true,
          tokenHits,
          titleHits
        }
      }
    };
  }
}

export function createPlannerService(input: CreatePlannerServiceInput): PlannerService {
  const knowledgeStore = input.knowledgeStore ?? createKnowledgeStore(
    input.knowledgeRoot ?? defaultKnowledgeRoot(input.repoPath ?? process.cwd()),
    input.knowledgeOptions
  );
  return new PlannerService({
    database: input.database,
    knowledgeStore,
    modelGateway: input.modelGateway,
    assessment: {
      ...input.assessment,
      repoPath: input.assessment?.repoPath ?? input.repoPath
    },
    now: input.now
  });
}

export function plannerArtifactId(source: PlannerSource, accountId: string, sourceId: string): string {
  const hash = stableHash(`${source}:${accountId}:${sourceId}`).toString(16);
  return `planner-${safeIdSegment(source)}-${safeIdSegment(accountId)}-${safeIdSegment(sourceId, 96)}-${hash}`;
}

export function plannerKnowledgeCollectionId(source: PlannerSource, accountId: string): string {
  return `planner-${safeIdSegment(source)}-${safeIdSegment(accountId)}`;
}

export function defaultPlannerSearchableText(artifact: PlannerSourceArtifact): string {
  return [
    artifact.title,
    artifact.sender ? `From: ${artifact.sender}` : "",
    artifact.receivedAt ? `Received: ${artifact.receivedAt}` : "",
    artifact.body
  ].filter(Boolean).join("\n\n");
}

export function plannerDerivedTaskId(artifactId: string, actionItem: string): string {
  return `planner-task-${safeIdSegment(artifactId)}-${stableHash(normalizeActionItem(actionItem)).toString(16)}`;
}

export function buildPlannerAssessmentPrompt(input: {
  artifact: PlannerSourceArtifact;
  sourceHints?: string[];
  promptVersion?: string;
}): string {
  const sourceGuidance = plannerAssessmentSourceGuidance(input.artifact.source);
  const hints = input.sourceHints?.filter(Boolean) ?? [];
  return [
    `Prompt version: ${input.promptVersion ?? PLANNER_ASSESSMENT_PROMPT_VERSION}`,
    "",
    "Classify this planner artifact into exactly one itemType and extract concrete user-facing action items.",
    "",
    "Return JSON with this shape:",
    "{",
    "  \"itemType\": \"meeting\" | \"appointment\" | \"event\" | \"vacation\" | \"task\" | \"informational\" | \"discard\",",
    "  \"excluded\": boolean,",
    "  \"priority\": \"low\" | \"medium\" | \"high\",",
    "  \"actionItems\": string[],",
    "  \"summary\": string,",
    "  \"keyPoints\": string[],",
    "  \"memoryCandidates\": [{ \"type\": \"project\" | \"user-preference\" | \"agent-skill\" | \"run-summary\" | \"failure-fix\" | \"decision\" | \"guidance\", \"scope\": \"global\" | \"project\" | \"run\" | \"conversation\" | \"agent\", \"category\": \"preference\" | \"project-fact\" | \"decision\" | \"guidance\" | \"task-intent\" | \"noise\", \"content\": string, \"confidence\": number, \"tags\": string[], \"metadata\": object }],",
    "  \"metadata\": object",
    "}",
    "",
    "Classification rules:",
    "- Use task only when the user needs to do something concrete.",
    "- Use meeting for calendar invitations, calls, team syncs, or attendee-driven scheduling without a separate task.",
    "- Use appointment for personal/professional appointments, reservations, grooming, medical, dental, service, or vendor bookings.",
    "- Use event for calendar events that are neither meetings nor appointments, such as birthdays, holidays, milestones, reminders, and general calendar blocks.",
    "- Use vacation for time off, out-of-office, leave, or travel availability records.",
    "- Use informational for useful reference material without action.",
    "- Use discard for spam, marketing, automated noise, duplicates, or irrelevant items.",
    "- Set excluded true only for discard or records that should not affect planning.",
    "- Keep actionItems short, imperative, and deduplicated. Do not create action items for informational/discard items.",
    "- Suggest memory candidates only for durable preferences, decisions, project facts, or guidance. Do not suggest transient task intent as durable memory.",
    "- Never include credentials, tokens, or private secret values in summaries or memory candidates.",
    "",
    sourceGuidance,
    hints.length > 0 ? `Additional source hints:\n${hints.map((hint) => `- ${hint}`).join("\n")}` : "",
    "",
    "Artifact:",
    JSON.stringify({
      source: input.artifact.source,
      sourceId: input.artifact.sourceId,
      accountId: input.artifact.accountId,
      title: input.artifact.title,
      sender: input.artifact.sender,
      receivedAt: input.artifact.receivedAt,
      isRedacted: input.artifact.isRedacted,
      body: truncateText(input.artifact.body, 6000),
      rawData: input.artifact.rawData
    }, null, 2)
  ].filter(Boolean).join("\n");
}

function buildPlannerAssessmentBatchPrompt(input: {
  artifacts: PlannerSourceArtifact[];
  sourceHints?: string[];
  promptVersion?: string;
}): string {
  const sources = Array.from(new Set(input.artifacts.map((artifact) => artifact.source)));
  const sourceGuidance = sources.map((source) => plannerAssessmentSourceGuidance(source)).join("\n\n");
  const hints = input.sourceHints?.filter(Boolean) ?? [];
  return [
    `Prompt version: ${input.promptVersion ?? PLANNER_ASSESSMENT_PROMPT_VERSION}`,
    "",
    "Classify each planner artifact independently into exactly one itemType and extract concrete user-facing action items.",
    "",
    "Return JSON with this shape:",
    "{ \"assessments\": [{ \"sourceId\": string, \"assessment\": { \"itemType\": \"meeting\" | \"appointment\" | \"event\" | \"vacation\" | \"task\" | \"informational\" | \"discard\", \"excluded\": boolean, \"priority\": \"low\" | \"medium\" | \"high\", \"actionItems\": string[], \"summary\": string, \"keyPoints\": string[], \"memoryCandidates\": [], \"metadata\": object } }] }",
    "",
    "Return exactly one assessment for each artifact sourceId. Do not merge artifacts together.",
    "",
    sourceGuidance,
    hints.length > 0 ? `Additional source hints:\n${hints.map((hint) => `- ${hint}`).join("\n")}` : "",
    "",
    "Artifacts:",
    JSON.stringify(input.artifacts.map((artifact) => ({
      source: artifact.source,
      sourceId: artifact.sourceId,
      accountId: artifact.accountId,
      title: artifact.title,
      sender: artifact.sender,
      receivedAt: artifact.receivedAt,
      isRedacted: artifact.isRedacted,
      body: truncateText(artifact.body, 4000),
      rawData: artifact.rawData
    })), null, 2)
  ].filter(Boolean).join("\n");
}

export function parsePlannerAssessmentModelOutput(raw: string, input: {
  assessedAt: string;
  promptVersion: string;
  provider?: WorkerProvider;
  model?: string;
  fallback: boolean;
  attempt?: number;
}): PlannerAssessment {
  const parsed = JSON.parse(extractJsonText(raw, "Planner assessment model response")) as Record<string, unknown>;
  const metadata = typeof parsed.metadata === "object" && parsed.metadata !== null && !Array.isArray(parsed.metadata)
    ? parsed.metadata as Record<string, unknown>
    : {};
  return plannerAssessmentSchema.parse({
    ...parsed,
    assessedAt: input.assessedAt,
    metadata: {
      ...metadata,
      assessor: {
        promptKind: "planner.assessment",
        assessmentMode: input.fallback ? "heuristic-fallback" : "model",
        provider: input.provider,
        model: input.model,
        promptVersion: input.promptVersion,
        fallback: input.fallback,
        attempt: input.attempt,
        assessedAt: input.assessedAt
      }
    }
  });
}

function parsePlannerAssessmentBatchModelOutput(raw: string, input: {
  artifacts: PlannerSourceArtifact[];
  assessedAt: string;
  promptVersion: string;
  provider?: WorkerProvider;
  model?: string;
}): PlannerAssessment[] {
  const parsed = JSON.parse(extractJsonText(raw, "Planner batch assessment model response")) as Record<string, unknown>;
  const items = Array.isArray(parsed.assessments) ? parsed.assessments : [];
  const bySourceId = new Map<string, Record<string, unknown>>();
  for (const item of items) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }
    const record = item as Record<string, unknown>;
    const sourceId = typeof record.sourceId === "string" ? record.sourceId : "";
    const assessment = record.assessment && typeof record.assessment === "object" && !Array.isArray(record.assessment)
      ? record.assessment as Record<string, unknown>
      : record;
    if (sourceId) {
      bySourceId.set(sourceId, assessment);
    }
  }
  return input.artifacts.map((artifact, index) => {
    const assessment = bySourceId.get(artifact.sourceId);
    if (!assessment) {
      throw new Error(`Planner batch assessment omitted sourceId ${artifact.sourceId}.`);
    }
    const metadata = typeof assessment.metadata === "object" && assessment.metadata !== null && !Array.isArray(assessment.metadata)
      ? assessment.metadata as Record<string, unknown>
      : {};
    return plannerAssessmentSchema.parse({
      ...assessment,
      assessedAt: input.assessedAt,
      metadata: {
        ...metadata,
        assessor: {
          promptKind: "planner.assessment.batch",
          assessmentMode: "model-batch",
          provider: input.provider,
          model: input.model,
          promptVersion: input.promptVersion,
          batchSize: input.artifacts.length,
          batchIndex: index,
          assessedAt: input.assessedAt
        }
      }
    });
  });
}

function plannerAssessmentSystemPrompt(): string {
  return [
    "You are Aegis Planner's artifact assessor.",
    "You classify email, calendar, and connector-sourced artifacts for a local-first personal planning system.",
    "Assess only the provided artifact. Do not infer hidden context.",
    "Return one strict JSON object that matches the requested schema."
  ].join("\n");
}

function plannerAssessmentBatchSystemPrompt(): string {
  return [
    "You are Aegis Planner's artifact assessor.",
    "You classify batches of email, calendar, and connector-sourced artifacts for a local-first personal planning system.",
    "Assess each artifact independently. Do not infer hidden context between artifacts.",
    "Return one strict JSON object containing an assessments array keyed by sourceId."
  ].join("\n");
}

function plannerAssessmentSourceGuidance(source: PlannerSource): string {
  if (source === "gmail") {
    return [
      "Gmail guidance:",
      "- Treat direct requests, approvals, decisions, deadlines, and follow-ups as task candidates.",
      "- Treat newsletters, receipts, promotional mail, automated alerts without user action, and spam as discard or informational.",
      "- Do not create a task just because an email mentions a date; create one only when a user action is needed.",
      "- Use sender, subject, received time, labels, and body as source evidence."
    ].join("\n");
  }

  if (source === "slack") {
    return [
      "Slack guidance:",
      "- Treat direct asks, mentions, decisions, approvals, deadlines, blockers, and follow-ups as task candidates.",
      "- Treat casual chatter, status updates with no user action, and broad announcements as informational or discard.",
      "- Do not create a task from a Slack message unless it clearly asks the user to do something.",
      "- Use channel name, sender, sent time, thread metadata, reactions, and message text as source evidence."
    ].join("\n");
  }

  return [
    "Google Calendar guidance:",
    "- Classify out-of-office, time off, PTO, travel availability, and leave records as vacation.",
    "- Classify meetings, calls, and attendee-driven event logistics as meeting.",
    "- Classify personal/professional appointments, reservations, grooming, medical, dental, service, or vendor bookings as appointment.",
    "- Classify birthdays, holidays, milestones, reminders, and general non-meeting calendar blocks as event.",
    "- Create action items only when event text asks the user to prepare, send, decide, or follow up.",
    "- For redacted or busy-only events, avoid inventing details."
  ].join("\n");
}

function plannerAssessmentRun(input: {
  provider: WorkerProvider;
  model?: string;
  repoPath: string;
  timestamp: string;
}): RunRecord {
  return {
    id: `planner_assessment_${stableHash(`${input.provider}:${input.model ?? "default"}:${input.timestamp}`).toString(16)}`,
    workflowTemplateId: "planner-assessment",
    workerProvider: input.provider,
    workerModel: input.model,
    status: "running",
    currentStage: "execute",
    goal: "Assess planner artifact.",
    workspacePath: input.repoPath,
    repoPath: input.repoPath,
    verifierCommand: [],
    requestExternalWrite: false,
    repairCount: 0,
    displayName: "Planner assessment",
    createdAt: input.timestamp,
    updatedAt: input.timestamp
  };
}

function plannerAssessmentTask(runId: string, artifact: PlannerSourceArtifact, timestamp: string): TaskContract {
  return {
    id: `task_${plannerArtifactId(artifact.source, artifact.accountId, artifact.sourceId)}`,
    runId,
    role: "planner-assessor",
    objective: "Classify one planner source artifact and return a validated assessment JSON object.",
    inputs: {
      source: artifact.source,
      sourceId: artifact.sourceId,
      accountId: artifact.accountId
    },
    expectedOutputs: ["PlannerAssessment JSON"],
    toolAllowlist: ["model:generate"],
    budget: {},
    verifier: { type: "schema", schema: "plannerAssessmentSchema" },
    stopConditions: ["valid planner assessment JSON returned"],
    escalationRules: [],
    status: "running",
    createdAt: timestamp,
    updatedAt: timestamp
  };
}

function plannerAssessmentBatchTask(runId: string, artifacts: PlannerSourceArtifact[], timestamp: string): TaskContract {
  return {
    id: `task_planner_assessment_batch_${stableHash(artifacts.map((artifact) => artifact.sourceId).join(":")).toString(16)}`,
    runId,
    role: "planner-assessor",
    objective: "Classify a batch of planner source artifacts and return validated assessment JSON objects keyed by sourceId.",
    inputs: {
      sourceIds: artifacts.map((artifact) => artifact.sourceId),
      sources: Array.from(new Set(artifacts.map((artifact) => artifact.source)))
    },
    expectedOutputs: ["PlannerAssessment batch JSON"],
    toolAllowlist: ["model:generate"],
    budget: {},
    verifier: { type: "schema", schema: "plannerAssessmentBatchSchema" },
    stopConditions: ["valid planner assessment batch JSON returned"],
    escalationRules: [],
    status: "running",
    createdAt: timestamp,
    updatedAt: timestamp
  };
}

function plannerAskRun(input: {
  provider: WorkerProvider;
  model?: string;
  repoPath: string;
  timestamp: string;
}): RunRecord {
  return {
    id: `planner_ask_${stableHash(`${input.provider}:${input.model ?? "default"}:${input.timestamp}`).toString(16)}`,
    workflowTemplateId: "planner-answer",
    workerProvider: input.provider,
    workerModel: input.model,
    status: "running",
    currentStage: "execute",
    goal: "Answer grounded planner question.",
    workspacePath: input.repoPath,
    repoPath: input.repoPath,
    verifierCommand: [],
    requestExternalWrite: false,
    repairCount: 0,
    displayName: "Planner answer",
    createdAt: input.timestamp,
    updatedAt: input.timestamp
  };
}

function plannerAskTask(runId: string, query: string, timestamp: string): TaskContract {
  return {
    id: `task_planner_ask_${stableHash(query).toString(16)}`,
    runId,
    role: "planner-answerer",
    objective: "Answer a planner question using only cited planner artifacts.",
    inputs: { query },
    expectedOutputs: ["Planner answer JSON"],
    toolAllowlist: ["model:generate"],
    budget: {},
    verifier: { type: "schema", schema: "plannerAskAnswerSchema" },
    stopConditions: ["grounded planner answer JSON returned"],
    escalationRules: [],
    status: "running",
    createdAt: timestamp,
    updatedAt: timestamp
  };
}

function plannerAskSystemPrompt(): string {
  return [
    "You answer questions for Aegis Planner.",
    "Use only the supplied schedule, email, task, note, and message records.",
    "Answer in plain conversation, not as a search result dump.",
    "If the records do not support an answer, say that clearly in natural user-facing language.",
    "Return one strict JSON object with an answer string."
  ].join("\n");
}

function buildPlannerAskPrompt(input: {
  query: string;
  rewrite: PlannerAskRewrite;
  results: PlannerArtifactSearchResult[];
  deterministicAnswer: string;
}): string {
  return [
    "Return JSON with this shape:",
    "{ \"answer\": string }",
    "",
    "Rules:",
    "- Answer the user's question directly in one or two short paragraphs.",
    "- Do not list every search result.",
    "- Do not mention unsupported facts.",
    "- Do not include raw ISO timestamps; use readable dates and times from the context.",
    "- Never say \"planner context\", \"provided context\", \"artifact context\", \"retrieval\", or \"search results\".",
    "- Speak as if you are looking at the user's schedule, email, tasks, notes, and messages.",
    "- For calendar appointment questions, prefer wording like: \"The next appointment you have on your calendar is ...\"",
    "- If the requested item is missing, say \"I don't see ...\" instead of saying it is not in the context.",
    "- You may refer to source chips/citations generally, but do not invent links.",
    "- If the deterministic fallback answer is already correct, keep the same facts and improve the wording only.",
    "",
    `User question: ${input.query}`,
    input.rewrite.query !== input.query ? `Search query after relative-date rewrite: ${input.rewrite.query}` : "",
    input.rewrite.from || input.rewrite.to ? `Date bounds: ${input.rewrite.from ?? "unbounded"} to ${input.rewrite.to ?? "unbounded"}` : "",
    "",
    "Deterministic fallback:",
    input.deterministicAnswer,
    "",
    "Planner artifact context:",
    JSON.stringify(input.results.map((result) => ({
      artifactId: result.artifactId,
      source: result.source,
      title: result.title,
      snippet: result.snippet,
      receivedAt: result.receivedAt,
      itemType: result.itemType,
      metadata: result.metadata
    })), null, 2)
  ].filter(Boolean).join("\n");
}

function parsePlannerAskModelOutput(raw: string): string {
  const parsed = JSON.parse(extractJsonText(raw, "Planner answer model response")) as Record<string, unknown>;
  const answer = typeof parsed.answer === "string" ? parsed.answer.trim() : "";
  if (!answer) {
    throw new Error("Planner answer model response did not include an answer.");
  }
  if (answer.length > 4000) {
    throw new Error("Planner answer model response was too long.");
  }
  return answer;
}

function sanitizePlannerAskAnswer(answer: string, query: string): string {
  let sanitized = answer
    .replace(/\s+\b(?:in|from|within)\s+(?:the\s+)?(?:planner|provided|supplied|retrieved|available|artifact)\s+context\b/gi, "")
    .replace(/\s+\b(?:in|from|within)\s+(?:the\s+)?search\s+results\b/gi, "")
    .replace(/\bprovided context\b/gi, "what I found")
    .replace(/\bplanner context\b/gi, "what I found")
    .replace(/\bartifact context\b/gi, "what I found")
    .replace(/\bretrieval\b/gi, "search")
    .replace(/\bappointment named ([A-Za-z0-9][A-Za-z0-9' -]{0,80})\b/g, "appointment for $1")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([.,!?])/g, "$1")
    .trim();
  if (/\b(appointment|apt|meetings?|calendar)\b/i.test(query)) {
    sanitized = sanitized.replace(/^The next appointment is\b/i, "The next appointment you have on your calendar is");
    sanitized = sanitized.replace(/^The next meeting is\b/i, "The next meeting you have on your calendar is");
  }
  return sanitized;
}

function heuristicPlannerAssessment(artifact: PlannerSourceArtifact, input: {
  assessedAt: string;
  promptVersion: string;
  error?: string;
}): PlannerAssessment {
  const text = `${artifact.title}\n${artifact.body}`.toLowerCase();
  const discard = /\b(unsubscribe|sale|promotion|newsletter|receipt|automated|no[- ]?reply|spam)\b/i.test(text);
  const vacation = /\b(ooo|out of office|pto|vacation|leave|time off)\b/i.test(text);
  const appointment = /\b(appointment|apt|dentist|doctor|cleaning|grooming|reservation)\b/i.test(text);
  const event = /\b(event|birthday|holiday|anniversary|milestone)\b/i.test(text);
  const meeting = /\b(meeting|calendar|invite|call|zoom|meet|teams)\b/i.test(text);
  const task = /\b(please|can you|could you|review|send|follow up|reply|approve|decide|schedule|prepare|due|deadline)\b/i.test(text);
  const itemType = discard ? "discard" : vacation ? "vacation" : task ? "task" : appointment ? "appointment" : meeting ? "meeting" : event ? "event" : "informational";
  const actionItems = itemType === "task" ? [heuristicActionItem(artifact)] : [];
  return plannerAssessmentSchema.parse({
    itemType,
    excluded: itemType === "discard",
    priority: /\b(urgent|asap|today|blocked|critical)\b/i.test(text) ? "high" : "medium",
    actionItems,
    summary: truncateText(artifact.title || artifact.body || "Planner artifact assessed by fallback.", 240),
    keyPoints: [artifact.sender ? `From: ${artifact.sender}` : "", artifact.receivedAt ? `Received: ${artifact.receivedAt}` : ""].filter(Boolean),
    assessedAt: input.assessedAt,
    memoryCandidates: [],
    metadata: {
      assessor: {
        promptKind: "planner.assessment",
        promptVersion: input.promptVersion,
        fallback: true,
        assessmentMode: "heuristic-fallback",
        assessedAt: input.assessedAt,
        error: input.error
      }
    }
  });
}

function heuristicActionItem(artifact: PlannerSourceArtifact): string {
  const base = artifact.title.trim() || "planner artifact";
  return `Follow up on ${truncateText(base, 120)}`;
}

function plannerMemoryCandidateType(suggestion: PlannerMemoryCandidateSuggestion): MemoryCandidate["type"] | undefined {
  switch (suggestion.category) {
    case "preference":
      return "user-preference";
    case "project-fact":
      return "project";
    case "decision":
      return "decision";
    case "guidance":
      return "guidance";
    case "task-intent":
    case "noise":
      return undefined;
    default:
      return undefined;
  }
}

function plannerMemoryCandidateTags(
  artifact: PlannerArtifactRecord,
  suggestion: PlannerMemoryCandidateSuggestion
): string[] {
  return Array.from(new Set([
    "planner-source",
    artifact.source,
    `account:${artifact.accountId}`,
    suggestion.category,
    ...suggestion.tags
  ].filter(Boolean)));
}

function latestPlannerUserMessage(messages: PlannerAskInput["messages"]): string {
  const userMessage = [...messages].reverse().find((message) => message.role === "user");
  return userMessage?.content.trim() || messages[messages.length - 1]?.content.trim() || "";
}

export function rewritePlannerAskQuery(query: string, nowIso: string, input: { from?: string; to?: string } = {}): PlannerAskRewrite {
  const normalized = query.toLowerCase();
  const now = new Date(nowIso);
  if (Number.isNaN(now.getTime()) || input.from || input.to) {
    return { query, from: input.from, to: input.to };
  }

  const range = plannerAskRelativeDateRange(normalized, now);
  const rewrittenQuery = range
    ? `${query} ${range.label} ${range.from.slice(0, 10)}${range.to ? ` ${range.to.slice(0, 10)}` : ""}`
    : query;
  return {
    query: rewrittenQuery,
    from: range?.from,
    to: range?.to
  };
}

function plannerAskRelativeDateRange(query: string, now: Date): { label: string; from: string; to?: string } | undefined {
  if (/\b(today|tonight)\b/.test(query)) {
    return plannerAskDayRange(now, "today");
  }
  if (/\btomorrow\b/.test(query)) {
    const date = new Date(now);
    date.setDate(date.getDate() + 1);
    return plannerAskDayRange(date, "tomorrow");
  }
  if (/\byesterday\b/.test(query)) {
    const date = new Date(now);
    date.setDate(date.getDate() - 1);
    return plannerAskDayRange(date, "yesterday");
  }
  if (/\b(this week|week ahead)\b/.test(query)) {
    const start = startOfLocalDay(now);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    return { label: "this week", from: start.toISOString(), to: end.toISOString() };
  }
  if (/\bnext week\b/.test(query)) {
    const start = startOfLocalDay(now);
    start.setDate(start.getDate() + 7);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    return { label: "next week", from: start.toISOString(), to: end.toISOString() };
  }
  if (/\b(upcoming|soonest|next)\b/.test(query)) {
    const end = new Date(now);
    end.setDate(end.getDate() + 365);
    return { label: "upcoming", from: now.toISOString(), to: end.toISOString() };
  }
  return undefined;
}

function plannerAskDayRange(date: Date, label: string): { label: string; from: string; to: string } {
  const start = startOfLocalDay(date);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { label, from: start.toISOString(), to: end.toISOString() };
}

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

function plannerAskInferredSources(query: string): PlannerSource[] {
  const normalized = query.toLowerCase();
  if (/\b(email|gmail|mail|inbox|sender|thread)\b/.test(normalized)) {
    return ["gmail"];
  }
  if (/\b(calendar|meeting|event|appointment|apt|when|what time|reschedule|schedule|conflict|invite|birthday|holiday|ooo|pto|vacation|time off|dentist|doctor|grooming)\b/.test(normalized)) {
    return ["google-calendar"];
  }
  if (/\b(slack|channel|thread|dm|message|teammate|workspace)\b/.test(normalized)) {
    return ["slack"];
  }
  return [];
}

function plannerAskInferredItemTypes(query: string): PlannerSearchInput["itemTypes"] {
  const normalized = query.toLowerCase();
  if (/\b(task|todo|to-do|action item)\b/.test(normalized)) {
    return ["task"];
  }
  if (/\b(ooo|pto|vacation|time off|holiday)\b/.test(normalized)) {
    return ["vacation"];
  }
  if (/\b(calendar|meeting|event|appointment|apt|when|what time|reschedule|schedule|conflict|invite|birthday|dentist|doctor|grooming)\b/.test(normalized)) {
    return ["meeting", "appointment", "event", "vacation"];
  }
  return [];
}

export function rankPlannerAskResults(query: string, results: PlannerArtifactSearchResult[], nowIso: string): PlannerArtifactSearchResult[] {
  const tokens = plannerAskQueryTokens(query);
  const asksForNext = /\b(next|upcoming|soonest|future)\b/i.test(query);
  const now = new Date(nowIso).getTime();
  return results.slice().sort((left, right) => {
    const rightScore = plannerAskResultScore(query, tokens, right, asksForNext, now);
    const leftScore = plannerAskResultScore(query, tokens, left, asksForNext, now);
    if (rightScore !== leftScore) {
      return rightScore - leftScore;
    }
    const leftStart = plannerAnswerDateValue(left);
    const rightStart = plannerAnswerDateValue(right);
    if (asksForNext && leftStart && rightStart) {
      return new Date(leftStart).getTime() - new Date(rightStart).getTime();
    }
    return right.score - left.score;
  });
}

function plannerAskCitationResults(query: string, results: PlannerArtifactSearchResult[]): PlannerArtifactSearchResult[] {
  if (/\b(when|what time|where|which|find|show me|next|appointment|apt)\b/i.test(query)) {
    return results.slice(0, 1);
  }
  return results;
}

function mergePlannerAskResults(...groups: PlannerArtifactSearchResult[][]): PlannerArtifactSearchResult[] {
  const byArtifact = new Map<string, PlannerArtifactSearchResult>();
  for (const group of groups) {
    for (const result of group) {
      const existing = byArtifact.get(result.artifactId);
      if (!existing || result.score > existing.score) {
        byArtifact.set(result.artifactId, result);
      }
    }
  }
  return Array.from(byArtifact.values());
}

function plannerAskResultScore(query: string, tokens: string[], result: PlannerArtifactSearchResult, asksForNext: boolean, now: number): number {
  const title = plannerNormalizedSearchText(result.title);
  const snippet = plannerNormalizedSearchText(result.snippet);
  const normalizedQuery = plannerNormalizedSearchText(query);
  let score = result.score;
  for (const token of tokens) {
    if (title.indexOf(token) >= 0) {
      score += 8;
    } else if (snippet.indexOf(token) >= 0) {
      score += 2;
    }
  }
  if (title && normalizedQuery.indexOf(title) >= 0) {
    score += 12;
  }
  const eventStart = plannerAnswerDateValue(result);
  if (asksForNext && eventStart) {
    const startsAt = new Date(eventStart).getTime();
    if (!Number.isNaN(startsAt)) {
      score += startsAt >= now ? 20 : -20;
    }
  }
  if (/\b(appointment|apt|meeting|event|calendar|when|what time|grooming|dentist|doctor)\b/i.test(query) && result.source === "google-calendar") {
    score += 4;
  }
  return score;
}

function plannerAskQueryTokens(query: string): string[] {
  const stop = new Set(["a", "an", "and", "apt", "appointment", "are", "calendar", "event", "for", "is", "me", "meeting", "my", "next", "on", "the", "time", "what", "when"]);
  const tokens = plannerNormalizedSearchText(query)
    .split(" ")
    .map((token) => token.replace(/s$/, ""))
    .filter((token) => token.length > 2 && !stop.has(token));
  return Array.from(new Set(tokens));
}

function plannerNormalizedSearchText(value: string): string {
  return String(value || "")
    .toLowerCase()
    .replace(/['\u2019]s\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function deterministicPlannerAnswer(query: string, results: PlannerArtifactSearchResult[]): string {
  const primary = results[0];
  if (!primary) {
    return "I do not have enough grounded planner context to answer that yet.";
  }
  const dateLabel = plannerAnswerDateLabel(
    plannerAnswerDateValue(primary),
    plannerAnswerAllDay(primary),
    plannerAnswerMetadataString(primary, "startTimeZone")
  );
  const typeLabel = plannerAnswerItemTypeLabel(primary.itemType);
  const sourceLabel = plannerAnswerSourceLabel(primary.source);
  const snippet = plannerAnswerSnippet(primary.snippet);
  const asksForWhen = /\b(when|what time|date|appointment|apt|meeting|event)\b/i.test(query);
  const asksForWhere = /\b(where|which email|find|show me|link)\b/i.test(query);
  const title = primary.title || "the strongest planner match";
  if (asksForWhen && dateLabel) {
    const location = plannerAnswerMetadataString(primary, "location");
    const locationText = location ? ` Location: ${location}.` : "";
    return `**${title}** is scheduled for **${dateLabel}**.${locationText}`;
  }
  const lead = asksForWhere
      ? `The best match I found is **${title}** in ${sourceLabel}${dateLabel ? ` from **${dateLabel}**` : ""}.`
      : `The strongest planner match is **${title}**${dateLabel ? ` from **${dateLabel}**` : ""}.`;
  const context = snippet
    ? `Here is the useful context in plain terms: ${snippet}`
    : `It is classified as ${typeLabel.toLowerCase()} from ${sourceLabel}.`;
  const lines = [lead, "", context];
  lines.push("", "Use the source chip below to open the supporting item.");
  return lines.join("\n");
}

function plannerAnswerSnippet(value: string): string {
  const normalized = String(value || "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized) {
    return "";
  }
  const trimmed = normalized.length > 360 ? normalized.slice(0, 357).trimEnd() + "..." : normalized;
  return trimmed.replace(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z\b/g, (value) => plannerAnswerDateLabel(value));
}

function plannerAnswerDateValue(result: PlannerArtifactSearchResult): string | undefined {
  return plannerAnswerMetadataString(result, "startTime") || result.receivedAt;
}

function plannerAnswerAllDay(result: PlannerArtifactSearchResult): boolean {
  return result.metadata?.allDay === true;
}

function plannerAnswerMetadataString(result: PlannerArtifactSearchResult, key: string): string {
  const value = result.metadata ? result.metadata[key] : undefined;
  return typeof value === "string" ? value : "";
}

function plannerAnswerDateLabel(value?: string, allDay = false, timeZone?: string): string {
  if (!value) {
    return "";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  if (allDay) {
    const dateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
    const allDayDate = dateOnly
      ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
      : date;
    return allDayDate.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: allDayDate.getFullYear() === new Date().getFullYear() ? undefined : "numeric"
    });
  }
  return date.toLocaleString("en-US", {
    ...(timeZone ? { timeZone } : {}),
    month: "short",
    day: "numeric",
    year: plannerAnswerYearInZone(date, timeZone) === plannerAnswerYearInZone(new Date(), timeZone) ? undefined : "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
}

function plannerAnswerYearInZone(date: Date, timeZone?: string): number {
  if (!timeZone) {
    return date.getFullYear();
  }
  try {
    const year = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric" }).format(date);
    return Number.parseInt(year, 10);
  } catch (_error) {
    return date.getFullYear();
  }
}

function plannerAnswerSourceLabel(source: PlannerSource): string {
  if (source === "gmail") {
    return "email";
  }
  if (source === "google-calendar") {
    return "calendar";
  }
  if (source === "slack") {
    return "Slack";
  }
  return source;
}

function plannerAnswerItemTypeLabel(itemType?: PlannerArtifactSearchResult["itemType"]): string {
  if (itemType === "appointment") {
    return "Appointment";
  }
  if (itemType === "event") {
    return "Event";
  }
  if (itemType === "vacation") {
    return "Time off";
  }
  if (itemType === "informational") {
    return "Informational";
  }
  if (itemType === "discard") {
    return "Discarded";
  }
  if (itemType === "task") {
    return "Task";
  }
  return "Meeting";
}

function stringFromPlannerUnknown(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function dedupePlannerCitations(citations: PlannerArtifactCitation[]): PlannerArtifactCitation[] {
  const seen = new Set<string>();
  const deduped: PlannerArtifactCitation[] = [];
  for (const citation of citations) {
    if (seen.has(citation.artifactId)) {
      continue;
    }
    seen.add(citation.artifactId);
    deduped.push(citation);
  }
  return deduped;
}

function plannerArtifactCitation(artifact: PlannerArtifactRecord): PlannerArtifactSearchResult["citation"] {
  return {
    label: `${artifact.title || "Planner artifact"} (${artifact.source})`,
    uri: `aegis://planner/artifacts/${encodeURIComponent(artifact.id)}`
  };
}

function plannerDateRangeFilter(from?: string, to?: string): Record<string, unknown> | undefined {
  if (!from && !to) {
    return undefined;
  }
  return removeUndefinedValues({
    gte: from,
    lte: to
  });
}

function plannerSearchSnippet(text: string, query: string): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= 260) {
    return normalized;
  }
  const tokens = tokenizePlannerSearchQuery(query);
  const lower = normalized.toLowerCase();
  const firstHit = tokens
    .map((token) => lower.indexOf(token))
    .filter((index) => index >= 0)
    .sort((left, right) => left - right)[0] ?? 0;
  const start = Math.max(0, firstHit - 90);
  const snippet = normalized.slice(start, start + 260).trim();
  return `${start > 0 ? "..." : ""}${snippet}${start + 260 < normalized.length ? "..." : ""}`;
}

function tokenizePlannerSearchQuery(query: string): string[] {
  return query.toLowerCase().split(/[^a-z0-9]+/g).filter((token) => token.length > 1);
}

function plannerOverrideItemType(artifact: PlannerArtifactRecord): PlannerAssessment["itemType"] | undefined {
  return typeof artifact.override.itemType === "string" &&
    PLANNER_ITEM_TYPES.includes(artifact.override.itemType as PlannerAssessment["itemType"])
    ? artifact.override.itemType as PlannerAssessment["itemType"]
    : undefined;
}

function normalizeMemoryCandidateKey(type: MemoryCandidate["type"], content: string): string {
  return `${type}:${content.trim().replace(/\s+/g, " ").toLowerCase()}`;
}

function buildPlannerArtifactRecord(input: {
  artifact: PlannerSourceArtifact;
  id: string;
  existing?: PlannerArtifactRecord;
  assessment?: PlannerAssessment;
  override?: Record<string, unknown>;
  status?: PlannerArtifactStatus;
  knowledgeCollectionId: string;
  knowledgeDocumentId: string;
  timestamp: string;
}): PlannerArtifactRecord {
  return {
    id: input.id,
    source: input.artifact.source,
    sourceId: input.artifact.sourceId,
    accountId: input.artifact.accountId,
    title: input.artifact.title,
    bodyPreview: truncateText(input.artifact.body, 500),
    sender: input.artifact.sender,
    receivedAt: input.artifact.receivedAt,
    etag: input.artifact.etag,
    isRedacted: input.artifact.isRedacted,
    sourceData: input.artifact.rawData,
    assessment: input.assessment ?? input.existing?.assessment,
    override: input.override ?? input.existing?.override ?? {},
    knowledgeCollectionId: input.knowledgeCollectionId,
    knowledgeDocumentId: input.knowledgeDocumentId,
    status: input.status ?? (input.existing?.status === "archived" ? "archived" : "active"),
    createdAt: input.existing?.createdAt ?? input.timestamp,
    updatedAt: input.timestamp
  };
}

function plannerKnowledgeDocumentInput(input: {
  artifact: PlannerSourceArtifact;
  artifactId: string;
  assessment?: PlannerAssessment;
  searchableText: string;
  capturedAt: string;
}): KnowledgeDocumentInput {
  const metadata = removeUndefinedValues({
    planner: true,
    artifactId: input.artifactId,
    source: input.artifact.source,
    accountId: input.artifact.accountId,
    sourceId: input.artifact.sourceId,
    title: input.artifact.title,
    sender: input.artifact.sender,
    receivedAt: input.artifact.receivedAt,
    itemType: input.assessment?.itemType,
    priority: input.assessment?.priority,
    people: [input.artifact.sender].filter(Boolean),
    dates: input.artifact.receivedAt ? [input.artifact.receivedAt] : []
  });
  return {
    id: input.artifactId,
    text: input.searchableText,
    sourceUri: `aegis://planner/artifacts/${encodeURIComponent(input.artifactId)}`,
    sourceType: `planner:${input.artifact.source}`,
    capturedAt: input.capturedAt,
    metadata
  };
}

function plannerKnowledgeCollectionLabel(source: PlannerSource, accountId: string): string {
  return `Planner ${source} ${accountId}`;
}

function truncateText(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : value.slice(0, maxLength);
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

function removeUndefinedValues(input: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
}

function safeIdSegment(value: string, maxLength = 160): string {
  const sanitized = value.toLowerCase().replace(/[^a-z0-9_.-]+/g, "-").replace(/^-+|-+$/g, "");
  const fallback = sanitized || "unknown";
  return fallback.length > maxLength ? fallback.slice(0, maxLength).replace(/[-_.]+$/g, "") || "unknown" : fallback;
}

function normalizeActionItem(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function stableHash(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
