import type { HarnessDatabase } from "../db/database";
import {
  createMemoryRecordInputSchema,
  memoryMaintenanceInputSchema,
  memoryReviewInputSchema
} from "../shared/contracts";
import { makeId } from "../shared/id";
import { nowIso } from "../shared/time";
import type {
  ConversationEvent,
  ConversationSession,
  ConversationSummary,
  MemoryCandidate,
  MemoryContextPreview,
  MemoryMaintenanceReport,
  MemoryRecord,
  MemoryReviewReport,
  RunRecord
} from "../shared/types";

export interface CreateMemoryRecordInput {
  type?: MemoryRecord["type"];
  scope?: MemoryRecord["scope"];
  content: string;
  source?: MemoryRecord["source"];
  confidence?: number;
  runId?: string;
  conversationId?: string;
  taskSessionId?: string;
  tags?: string[];
  metadata?: Record<string, unknown>;
}

export interface CreateMemoryReviewInput {
  conversationId?: string;
  runId?: string;
  taskSessionId?: string;
  archiveStale?: boolean;
}

export interface MemoryContextPreviewInput {
  conversationId?: string;
  runId?: string;
  taskSessionId?: string;
}

interface ConversationTimeline {
  session: ConversationSession;
  events: ConversationEvent[];
}

interface MemoryServiceDependencies {
  database: HarnessDatabase;
  requireRun: (id: string) => RunRecord;
}

export class MemoryService {
  public constructor(private readonly dependencies: MemoryServiceDependencies) {}

  public createMemoryRecord(input: CreateMemoryRecordInput): MemoryRecord {
    const parsed = createMemoryRecordInputSchema.parse(input);
    if (parsed.runId) {
      this.dependencies.requireRun(parsed.runId);
    }
    if (parsed.conversationId && !this.dependencies.database.getConversationSession(parsed.conversationId)) {
      throw new Error(`Conversation session not found: ${parsed.conversationId}`);
    }
    if (parsed.taskSessionId && !this.dependencies.database.getTaskSession(parsed.taskSessionId)) {
      throw new Error(`Task session not found: ${parsed.taskSessionId}`);
    }

    const timestamp = nowIso();
    const record: MemoryRecord = {
      id: makeId("mem"),
      type: parsed.type,
      scope: parsed.scope,
      content: parsed.content,
      source: parsed.source,
      confidence: parsed.confidence,
      status: "active",
      runId: parsed.runId,
      conversationId: parsed.conversationId,
      taskSessionId: parsed.taskSessionId,
      tags: parsed.tags,
      metadata: parsed.metadata,
      createdAt: timestamp,
      updatedAt: timestamp
    };
    this.dependencies.database.createMemoryRecord(record);
    return record;
  }

  public listMemoryRecords(filters: {
    query?: string;
    type?: string;
    scope?: string;
    runId?: string;
    conversationId?: string;
    status?: string;
  } = {}): MemoryRecord[] {
    return this.dependencies.database.listMemoryRecords(filters);
  }

  public archiveMemoryRecord(id: string): MemoryRecord {
    const record = this.dependencies.database.getMemoryRecord(id);
    if (!record) {
      throw new Error(`Memory record not found: ${id}`);
    }
    record.status = "archived";
    record.updatedAt = nowIso();
    this.dependencies.database.updateMemoryRecord(record);
    return record;
  }

  public listMemoryCandidates(filters: {
    status?: string;
    type?: string;
    scope?: string;
    runId?: string;
    conversationId?: string;
    taskSessionId?: string;
  } = {}): MemoryCandidate[] {
    return this.dependencies.database.listMemoryCandidates(filters);
  }

  public promoteMemoryCandidate(id: string): MemoryRecord {
    const candidate = this.dependencies.database.getMemoryCandidate(id);
    if (!candidate) {
      throw new Error(`Memory candidate not found: ${id}`);
    }
    if (candidate.promotedMemoryId) {
      const existing = this.dependencies.database.getMemoryRecord(candidate.promotedMemoryId);
      if (existing) {
        return existing;
      }
    }
    if (candidate.status === "rejected") {
      throw new Error(`Rejected memory candidate cannot be promoted: ${id}`);
    }

    const record = this.createMemoryRecord({
      type: candidate.type,
      scope: candidate.scope,
      content: candidate.content,
      source: "coordinator",
      confidence: candidate.confidence,
      runId: candidate.runId,
      conversationId: candidate.conversationId,
      taskSessionId: candidate.taskSessionId,
      tags: Array.from(new Set([...candidate.tags, "promoted-candidate"])),
      metadata: {
        ...candidate.metadata,
        memoryCandidateId: candidate.id,
        evidenceEventIds: candidate.evidenceEventIds
      }
    });

    candidate.status = "promoted";
    candidate.promotedMemoryId = record.id;
    candidate.updatedAt = nowIso();
    this.dependencies.database.updateMemoryCandidate(candidate);
    return record;
  }

  public rejectMemoryCandidate(id: string): MemoryCandidate {
    const candidate = this.dependencies.database.getMemoryCandidate(id);
    if (!candidate) {
      throw new Error(`Memory candidate not found: ${id}`);
    }
    candidate.status = "rejected";
    candidate.updatedAt = nowIso();
    this.dependencies.database.updateMemoryCandidate(candidate);
    return candidate;
  }

  public createConversationSummary(conversationId: string): ConversationSummary {
    const conversation = this.getConversationTimeline(conversationId);
    const generatedAt = nowIso();
    const userEvents = conversation.events.filter((event) => event.source === "user" || event.source === "audio");
    const decisionEvents = userEvents.filter((event) => isDecisionSignal(event.content));
    const preferenceEvents = userEvents.filter((event) => isPreferenceSignal(event.content));
    const questionEvents = userEvents.filter((event) => event.content.includes("?"));
    const activeConversationMemory = this.dependencies.database.listMemoryRecords({ conversationId, status: "active" });
    const freshSummary = findFreshConversationSummary(activeConversationMemory, conversation.events);
    const existingCandidates = this.dependencies.database.listMemoryCandidates({ conversationId });
    const existingCandidateKeys = new Set(
      existingCandidates
        .filter((candidate) => candidate.status !== "rejected")
        .map((candidate) => normalizeMemoryCandidateKey(candidate.type, candidate.content))
    );
    const candidates: MemoryCandidate[] = [];

    for (const event of userEvents) {
      for (const extracted of extractMemoryCandidatesFromEvent(event)) {
        const key = normalizeMemoryCandidateKey(extracted.type, extracted.content);
        if (existingCandidateKeys.has(key)) {
          continue;
        }
        existingCandidateKeys.add(key);
        const candidate: MemoryCandidate = {
          id: makeId("mcand"),
          type: extracted.type,
          scope: "conversation",
          content: extracted.content,
          source: "coordinator",
          confidence: extracted.confidence,
          status: "candidate",
          conversationId,
          evidenceEventIds: [event.id],
          tags: extracted.tags,
          metadata: {
            category: extracted.category,
            eventSource: event.source,
            eventType: event.type,
            eventCreatedAt: event.createdAt
          },
          createdAt: generatedAt,
          updatedAt: generatedAt
        };
        this.dependencies.database.createMemoryCandidate(candidate);
        candidates.push(candidate);
      }
    }

    const summary = summarizeConversation(conversation.events);
    const memoryRecord = freshSummary ?? this.createMemoryRecord({
      type: "run-summary",
      scope: "conversation",
      content: summary,
      source: "coordinator",
      confidence: 0.75,
      conversationId,
      tags: ["conversation-summary"],
      metadata: {
        generatedAt,
        eventIds: conversation.events.map((event) => event.id),
        candidateIds: candidates.map((candidate) => candidate.id)
      }
    });

    return {
      conversationId,
      generatedAt: freshSummary ? String(freshSummary.metadata.generatedAt ?? freshSummary.updatedAt) : generatedAt,
      summary: memoryRecord.content,
      decisions: decisionEvents.map((event) => event.content),
      preferenceSignals: preferenceEvents.map((event) => event.content),
      openQuestions: questionEvents.slice(-5).map((event) => event.content),
      memoryRecord,
      candidates
    };
  }

  public getConversationSummary(conversationId: string): ConversationSummary {
    const conversation = this.getConversationTimeline(conversationId);
    const userEvents = conversation.events.filter((event) => event.source === "user" || event.source === "audio");
    const memoryRecords = this.dependencies.database.listMemoryRecords({ conversationId, status: "active" });
    const memoryRecord =
      findFreshConversationSummary(memoryRecords, conversation.events) ??
      memoryRecords
        .filter((record) => record.tags.includes("conversation-summary"))
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0];

    if (!memoryRecord) {
      throw new Error(`Conversation summary not found: ${conversationId}`);
    }

    const summarizedEventIds = Array.isArray(memoryRecord.metadata.eventIds)
      ? new Set(memoryRecord.metadata.eventIds.map((id) => String(id)))
      : new Set(conversation.events.map((event) => event.id));
    const candidates = this.dependencies.database
      .listMemoryCandidates({ conversationId })
      .filter((candidate) => candidate.evidenceEventIds.some((id) => summarizedEventIds.has(id)));

    return {
      conversationId,
      generatedAt: String(memoryRecord.metadata.generatedAt ?? memoryRecord.updatedAt),
      summary: memoryRecord.content,
      decisions: userEvents.filter((event) => isDecisionSignal(event.content)).map((event) => event.content),
      preferenceSignals: userEvents.filter((event) => isPreferenceSignal(event.content)).map((event) => event.content),
      openQuestions: userEvents.filter((event) => event.content.includes("?")).slice(-5).map((event) => event.content),
      memoryRecord,
      candidates
    };
  }

  public createMemoryReview(input: CreateMemoryReviewInput = {}): MemoryReviewReport {
    const parsed = memoryReviewInputSchema.parse(input);
    this.validateMemoryContextFilters(parsed);
    const filters = {
      conversationId: parsed.conversationId,
      runId: parsed.runId,
      taskSessionId: parsed.taskSessionId
    };
    const activeMemory = this.filterMemoryByContext(this.dependencies.database.listMemoryRecords({ status: "active" }), filters);
    const candidates = this.filterCandidatesByContext(
      this.dependencies.database.listMemoryCandidates({ status: "candidate" }),
      filters
    );
    const duplicateGroups = buildMemoryDuplicateGroups(activeMemory, candidates);
    const conflictGroups = buildMemoryConflictGroups(activeMemory, candidates);
    const staleMemoryIds = activeMemory
      .filter((record) => isStaleMemoryRecord(record, activeMemory))
      .map((record) => record.id);
    const recommendations = buildMemoryReviewRecommendations(candidates, duplicateGroups, conflictGroups, staleMemoryIds);
    const archivedMemoryIds: string[] = [];

    if (parsed.archiveStale) {
      for (const id of staleMemoryIds) {
        const archived = this.archiveMemoryRecord(id);
        archivedMemoryIds.push(archived.id);
      }
    }

    const timestamp = nowIso();
    const report: MemoryReviewReport = {
      id: makeId("memrev"),
      generatedAt: timestamp,
      filters,
      candidateCount: candidates.length,
      activeMemoryCount: activeMemory.length,
      duplicateGroups,
      conflictGroups,
      staleMemoryIds,
      recommendations,
      archivedMemoryIds,
      createdAt: timestamp
    };
    this.dependencies.database.createMemoryReviewReport(report);
    return report;
  }

  public getMemoryReview(id: string): MemoryReviewReport {
    const report = this.dependencies.database.getMemoryReviewReport(id);
    if (!report) {
      throw new Error(`Memory review report not found: ${id}`);
    }
    return report;
  }

  public listMemoryReviews(): MemoryReviewReport[] {
    return this.dependencies.database.listMemoryReviewReports();
  }

  public runMemoryMaintenance(input: Record<string, unknown> = {}): MemoryMaintenanceReport {
    const parsed = memoryMaintenanceInputSchema.parse(input);
    const warnings: string[] = [];
    const conversationSummaries: ConversationSummary[] = [];
    const conversations = parsed.conversationId
      ? [this.getConversationTimeline(parsed.conversationId)]
      : this.dependencies.database.listConversationSessions().map((conversation) => this.getConversationTimeline(conversation.id));

    if (parsed.summarizeConversations) {
      for (const conversation of conversations) {
        if (conversation.events.length === 0) {
          continue;
        }
        if (
          hasFreshConversationSummary(
            this.dependencies.database.listMemoryRecords({ conversationId: conversation.session.id }),
            conversation.events
          )
        ) {
          warnings.push(`Conversation ${conversation.session.id} already has a current summary for its latest event set.`);
          continue;
        }
        conversationSummaries.push(this.createConversationSummary(conversation.session.id));
      }
    }

    const memoryReview = this.createMemoryReview({
      conversationId: parsed.conversationId,
      archiveStale: parsed.archiveStale
    });
    const promotedCandidateIds: string[] = [];

    if (parsed.promoteHighConfidenceCandidates) {
      for (const recommendation of memoryReview.recommendations) {
        if (recommendation.action !== "promote-candidate") {
          continue;
        }
        const candidate = this.dependencies.database.getMemoryCandidate(recommendation.targetId);
        if (!candidate || candidate.confidence < 0.9) {
          continue;
        }
        this.promoteMemoryCandidate(candidate.id);
        promotedCandidateIds.push(candidate.id);
      }
    }

    return {
      id: makeId("memmaint"),
      generatedAt: nowIso(),
      filters: {
        conversationId: parsed.conversationId,
        archiveStale: parsed.archiveStale,
        summarizeConversations: parsed.summarizeConversations
      },
      conversationSummaries,
      memoryReview,
      promotedCandidateIds,
      archivedMemoryIds: memoryReview.archivedMemoryIds,
      warnings
    };
  }

  public previewMemoryContext(input: MemoryContextPreviewInput = {}): MemoryContextPreview {
    this.validateMemoryContextFilters(input);
    const allActive = this.dependencies.database.listMemoryRecords({ status: "active" });
    const candidates = this.filterCandidatesByContext(
      this.dependencies.database.listMemoryCandidates({ status: "candidate" }),
      input
    );
    const scopedMemory = this.filterMemoryByContext(allActive, input);
    const backgroundMemory = allActive.filter((record) => record.scope === "project" || record.scope === "global").slice(0, 8);
    const memoryById = new Map<string, MemoryRecord>();
    for (const record of [...scopedMemory, ...backgroundMemory]) {
      memoryById.set(record.id, record);
    }
    const includedMemory = Array.from(memoryById.values()).slice(0, 12);
    const includedIds = new Set(includedMemory.map((record) => record.id));
    const excludedMemoryIds = allActive
      .filter((record) => !includedIds.has(record.id))
      .map((record) => record.id)
      .slice(0, 50);
    const warnings: string[] = [];
    if (candidates.length > 0) {
      warnings.push(`${candidates.length} memory candidates match this context but are not active prompt memory.`);
    }
    if (excludedMemoryIds.length > 0) {
      warnings.push(`${excludedMemoryIds.length} active memory records were excluded by relevance limits.`);
    }

    return {
      generatedAt: nowIso(),
      conversationId: input.conversationId,
      runId: input.runId,
      taskSessionId: input.taskSessionId,
      includedMemory,
      candidateIds: candidates.map((candidate) => candidate.id),
      excludedMemoryIds,
      rationale: [
        "Directly scoped active memory is included first.",
        "Project and global active memory are added as background context.",
        "Candidates remain visible but are excluded until promoted."
      ],
      warnings,
      estimatedTokens: estimateMemoryTokens(includedMemory)
    };
  }

  private getConversationTimeline(id: string): ConversationTimeline {
    const session = this.dependencies.database.getConversationSession(id);
    if (!session) {
      throw new Error(`Conversation session not found: ${id}`);
    }
    return {
      session,
      events: this.dependencies.database.listConversationEvents(id)
    };
  }

  private validateMemoryContextFilters(filters: {
    conversationId?: string;
    runId?: string;
    taskSessionId?: string;
  }): void {
    if (filters.conversationId && !this.dependencies.database.getConversationSession(filters.conversationId)) {
      throw new Error(`Conversation session not found: ${filters.conversationId}`);
    }
    if (filters.runId) {
      this.dependencies.requireRun(filters.runId);
    }
    if (filters.taskSessionId && !this.dependencies.database.getTaskSession(filters.taskSessionId)) {
      throw new Error(`Task session not found: ${filters.taskSessionId}`);
    }
  }

  private filterMemoryByContext(records: MemoryRecord[], filters: MemoryContextPreviewInput): MemoryRecord[] {
    return records.filter((record) => {
      if (filters.conversationId && record.conversationId === filters.conversationId) {
        return true;
      }
      if (filters.runId && record.runId === filters.runId) {
        return true;
      }
      if (filters.taskSessionId && record.taskSessionId === filters.taskSessionId) {
        return true;
      }
      return !filters.conversationId && !filters.runId && !filters.taskSessionId;
    });
  }

  private filterCandidatesByContext(candidates: MemoryCandidate[], filters: MemoryContextPreviewInput): MemoryCandidate[] {
    return candidates.filter((candidate) => {
      if (filters.conversationId && candidate.conversationId === filters.conversationId) {
        return true;
      }
      if (filters.runId && candidate.runId === filters.runId) {
        return true;
      }
      if (filters.taskSessionId && candidate.taskSessionId === filters.taskSessionId) {
        return true;
      }
      return !filters.conversationId && !filters.runId && !filters.taskSessionId;
    });
  }
}

function hasFreshConversationSummary(records: MemoryRecord[], events: ConversationEvent[]): boolean {
  return findFreshConversationSummary(records, events) != null;
}

function findFreshConversationSummary(records: MemoryRecord[], events: ConversationEvent[]): MemoryRecord | undefined {
  const eventIds = events.map((event) => event.id);
  return records.find((record) => {
    if (!record.tags.includes("conversation-summary")) {
      return false;
    }
    const summarizedEventIds = Array.isArray(record.metadata.eventIds) ? record.metadata.eventIds.map((id) => String(id)) : [];
    return eventIds.length > 0 && eventIds.every((id) => summarizedEventIds.includes(id));
  });
}

function summarizeConversation(events: ConversationEvent[]): string {
  const substantive = events
    .filter((event) => event.source !== "system")
    .map((event) => event.content.trim())
    .filter((content) => content.length > 0);
  if (substantive.length === 0) {
    return "Conversation has no substantive user or coordinator messages yet.";
  }

  const first = truncateForSummary(substantive[0], 180);
  const last = truncateForSummary(substantive[substantive.length - 1] ?? substantive[0], 180);
  return substantive.length === 1
    ? `Conversation summary: ${first}`
    : `Conversation summary: started with "${first}" and most recently discussed "${last}".`;
}

function isPreferenceSignal(content: string): boolean {
  return /\b(i prefer|prefer|i want|i don't want|i do not want|always|never|keep|remember|should|must|need to)\b/i.test(
    content
  );
}

function isDecisionSignal(content: string): boolean {
  return /\b(decide|decided|decision|we should|let's|lets|we need to|we will|we want|roadmap|plan)\b/i.test(content);
}

function isProjectFactSignal(content: string): boolean {
  return /\b(project|roadmap|north star|goal|scope|milestone|dashboard|server|local-first|network host|model|memory|voice|audio)\b/i.test(content);
}

function extractMemoryCandidatesFromEvent(event: ConversationEvent): Array<{
  type: MemoryCandidate["type"];
  content: string;
  confidence: number;
  tags: string[];
  category: string;
}> {
  const content = normalizeMemoryContent(event.content);
  const candidates: Array<{
    type: MemoryCandidate["type"];
    content: string;
    confidence: number;
    tags: string[];
    category: string;
  }> = [];

  if (isPreferenceSignal(content)) {
    candidates.push({
      type: "user-preference",
      content,
      confidence: 0.65,
      tags: ["preference", "conversation-log"],
      category: "preference"
    });
  }

  if (isDecisionSignal(content)) {
    candidates.push({
      type: "decision",
      content,
      confidence: 0.7,
      tags: ["decision", "conversation-log"],
      category: "decision"
    });
  }

  if (isProjectFactSignal(content) && !isPreferenceSignal(content) && !isDecisionSignal(content)) {
    candidates.push({
      type: "project",
      content,
      confidence: 0.6,
      tags: ["project-fact", "conversation-log"],
      category: "project-fact"
    });
  }

  return candidates;
}

function normalizeMemoryContent(content: string): string {
  return content.trim().replace(/\s+/g, " ").slice(0, 500);
}

function normalizeMemoryCandidateKey(type: MemoryCandidate["type"], content: string): string {
  return `${type}:${content.trim().toLowerCase().replace(/\s+/g, " ")}`;
}

function buildMemoryDuplicateGroups(
  records: MemoryRecord[],
  candidates: MemoryCandidate[]
): MemoryReviewReport["duplicateGroups"] {
  const groups = new Map<string, { memoryIds: string[]; candidateIds: string[] }>();
  for (const record of records) {
    const key = normalizeMemoryCandidateKey(record.type, record.content);
    const group = groups.get(key) ?? { memoryIds: [], candidateIds: [] };
    group.memoryIds.push(record.id);
    groups.set(key, group);
  }
  for (const candidate of candidates) {
    const key = normalizeMemoryCandidateKey(candidate.type, candidate.content);
    const group = groups.get(key) ?? { memoryIds: [], candidateIds: [] };
    group.candidateIds.push(candidate.id);
    groups.set(key, group);
  }
  return Array.from(groups.entries())
    .filter(([, group]) => group.memoryIds.length + group.candidateIds.length > 1)
    .map(([key, group]) => ({ key, ...group }));
}

function buildMemoryConflictGroups(
  records: MemoryRecord[],
  candidates: MemoryCandidate[]
): MemoryReviewReport["conflictGroups"] {
  const preferenceItems = [
    ...records
      .filter((record) => record.type === "user-preference")
      .map((record) => ({ id: record.id, kind: "memory" as const, content: record.content })),
    ...candidates
      .filter((candidate) => candidate.type === "user-preference")
      .map((candidate) => ({ id: candidate.id, kind: "candidate" as const, content: candidate.content }))
  ];
  const conflicts: MemoryReviewReport["conflictGroups"] = [];

  for (let index = 0; index < preferenceItems.length; index += 1) {
    for (let otherIndex = index + 1; otherIndex < preferenceItems.length; otherIndex += 1) {
      const left = preferenceItems[index];
      const right = preferenceItems[otherIndex];
      if (!looksContradictory(left.content, right.content)) {
        continue;
      }
      conflicts.push({
        key: `conflict:${left.id}:${right.id}`,
        memoryIds: [left, right].filter((item) => item.kind === "memory").map((item) => item.id),
        candidateIds: [left, right].filter((item) => item.kind === "candidate").map((item) => item.id),
        reason: "Preference-like statements contain opposing always/never or want/do-not-want signals."
      });
    }
  }

  return conflicts;
}

function isStaleMemoryRecord(record: MemoryRecord, activeMemory: MemoryRecord[]): boolean {
  if (record.tags.includes("stale") || record.metadata.stale === true) {
    return true;
  }
  const key = normalizeMemoryCandidateKey(record.type, record.content);
  const duplicates = activeMemory
    .filter((candidate) => normalizeMemoryCandidateKey(candidate.type, candidate.content) === key)
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  return duplicates.length > 1 && duplicates[0]?.id !== record.id;
}

function buildMemoryReviewRecommendations(
  candidates: MemoryCandidate[],
  duplicateGroups: MemoryReviewReport["duplicateGroups"],
  conflictGroups: MemoryReviewReport["conflictGroups"],
  staleMemoryIds: string[]
): MemoryReviewReport["recommendations"] {
  const recommendations: MemoryReviewReport["recommendations"] = [];
  const duplicateCandidateIds = new Set(duplicateGroups.flatMap((group) => group.candidateIds));
  const conflictTargetIds = new Set([
    ...conflictGroups.flatMap((group) => group.memoryIds),
    ...conflictGroups.flatMap((group) => group.candidateIds)
  ]);

  for (const candidate of candidates) {
    if (conflictTargetIds.has(candidate.id)) {
      recommendations.push({
        action: "inspect-conflict",
        targetType: "memory-candidate",
        targetId: candidate.id,
        reason: "Candidate may conflict with existing context and needs operator review.",
        evidenceIds: candidate.evidenceEventIds
      });
      continue;
    }
    if (duplicateCandidateIds.has(candidate.id)) {
      recommendations.push({
        action: "keep-memory",
        targetType: "memory-candidate",
        targetId: candidate.id,
        reason: "Candidate duplicates existing memory or another candidate.",
        evidenceIds: candidate.evidenceEventIds
      });
      continue;
    }
    recommendations.push({
      action: "promote-candidate",
      targetType: "memory-candidate",
      targetId: candidate.id,
      reason: "Candidate has source evidence and no duplicate or conflict was detected.",
      evidenceIds: candidate.evidenceEventIds
    });
  }

  for (const id of staleMemoryIds) {
    recommendations.push({
      action: "archive-memory",
      targetType: "memory-record",
      targetId: id,
      reason: "Memory is marked stale or superseded by a newer duplicate.",
      evidenceIds: []
    });
  }

  for (const group of conflictGroups) {
    recommendations.push({
      action: "inspect-conflict",
      targetType: "memory-group",
      targetId: group.key,
      reason: group.reason,
      evidenceIds: []
    });
  }

  return recommendations;
}

function looksContradictory(left: string, right: string): boolean {
  const leftText = left.toLowerCase();
  const rightText = right.toLowerCase();
  const leftNegative = /\b(do not|don't|never|avoid|no )\b/.test(leftText);
  const rightNegative = /\b(do not|don't|never|avoid|no )\b/.test(rightText);
  const leftPositive = /\b(always|prefer|want|should|keep|use)\b/.test(leftText);
  const rightPositive = /\b(always|prefer|want|should|keep|use)\b/.test(rightText);
  const overlap = sharedSignificantWords(leftText, rightText);
  return overlap >= 2 && leftNegative !== rightNegative && (leftPositive || rightPositive);
}

function sharedSignificantWords(left: string, right: string): number {
  const stopWords = new Set(["the", "and", "or", "to", "a", "an", "i", "we", "you", "it", "is", "are", "be"]);
  const leftWords = new Set(left.split(/[^a-z0-9]+/).filter((word) => word.length > 3 && !stopWords.has(word)));
  const rightWords = new Set(right.split(/[^a-z0-9]+/).filter((word) => word.length > 3 && !stopWords.has(word)));
  return Array.from(leftWords).filter((word) => rightWords.has(word)).length;
}

function estimateMemoryTokens(records: MemoryRecord[]): number {
  const chars = records.reduce((total, record) => total + record.content.length + record.tags.join(" ").length, 0);
  return Math.ceil(chars / 4);
}

function truncateForSummary(content: string, maxLength: number): string {
  const normalized = content.trim().replace(/\s+/g, " ");
  if (normalized.length <= maxLength) {
    return normalized;
  }
  return `${normalized.slice(0, Math.max(0, maxLength - 3)).trimEnd()}...`;
}
