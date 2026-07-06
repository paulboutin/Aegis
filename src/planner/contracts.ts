import { z } from "zod";

export const PLANNER_ACTIVE_SOURCES = ["gmail", "google-calendar", "slack"] as const;
export const PLANNER_RESERVED_SOURCES = [] as const;
export const PLANNER_ITEM_TYPES = ["meeting", "appointment", "event", "vacation", "task", "informational", "discard"] as const;
export const PLANNER_PRIORITIES = ["low", "medium", "high"] as const;
export const PLANNER_ARTIFACT_STATUSES = ["active", "archived", "deleted", "errored"] as const;
export const PLANNER_TASK_STATES = ["open", "done", "snoozed", "archived"] as const;
export const PLANNER_REFRESH_STATUSES = ["pending", "running", "completed", "failed", "canceled"] as const;
export const PLANNER_CONFLICT_SEVERITIES = ["hard", "allowed"] as const;
export const PLANNER_CONFLICT_STATUSES = ["open", "suppressed"] as const;
export const PLANNER_CONFLICT_IMPACTS = ["critical", "high", "medium", "low", "informational"] as const;
export const PLANNER_CONFLICT_RESOLUTION_POLICIES = ["manual", "suggest", "agent_draft", "auto_tasks_only", "auto_low_risk"] as const;
export const PLANNER_ASSESSMENT_FALLBACK_MODES = ["disabled", "heuristic"] as const;
export const PLANNER_RETRIEVAL_BACKENDS = ["local", "elasticsearch", "hybrid"] as const;
export const PLANNER_MEMORY_CANDIDATE_CATEGORIES = [
  "preference",
  "project-fact",
  "decision",
  "guidance",
  "task-intent",
  "noise"
] as const;

export const plannerSourceSchema = z.enum(PLANNER_ACTIVE_SOURCES);
export const plannerReservedSourceSchema = z.never();
export const plannerKnownSourceSchema = z.union([plannerSourceSchema, plannerReservedSourceSchema]);
export const plannerItemTypeSchema = z.enum(PLANNER_ITEM_TYPES);
export const plannerPrioritySchema = z.enum(PLANNER_PRIORITIES);
export const plannerArtifactStatusSchema = z.enum(PLANNER_ARTIFACT_STATUSES);
export const plannerTaskStateSchema = z.enum(PLANNER_TASK_STATES);
export const plannerRefreshStatusSchema = z.enum(PLANNER_REFRESH_STATUSES);
export const plannerConflictSeveritySchema = z.enum(PLANNER_CONFLICT_SEVERITIES);
export const plannerConflictStatusSchema = z.enum(PLANNER_CONFLICT_STATUSES);
export const plannerConflictImpactSchema = z.enum(PLANNER_CONFLICT_IMPACTS);
export const plannerConflictResolutionPolicySchema = z.enum(PLANNER_CONFLICT_RESOLUTION_POLICIES);
export const plannerAssessmentFallbackModeSchema = z.enum(PLANNER_ASSESSMENT_FALLBACK_MODES);
export const plannerRetrievalBackendSchema = z.enum(PLANNER_RETRIEVAL_BACKENDS);
export const plannerMemoryCandidateCategorySchema = z.enum(PLANNER_MEMORY_CANDIDATE_CATEGORIES);

const optionalIsoStringSchema = z.string().min(1).optional();
const optionalNullableIsoStringSchema = z.string().min(1).nullable().optional();

export const plannerSourceArtifactSchema = z.object({
  source: plannerSourceSchema,
  sourceId: z.string().min(1),
  accountId: z.string().min(1),
  title: z.string(),
  body: z.string(),
  sender: z.string(),
  receivedAt: optionalIsoStringSchema,
  isRedacted: z.boolean().optional().default(false),
  etag: z.string().optional().default(""),
  rawData: z.record(z.unknown()).optional().default({})
}).strict();

export const plannerMemoryCandidateSuggestionSchema = z.object({
  type: z.enum(["project", "user-preference", "agent-skill", "run-summary", "failure-fix", "decision", "guidance"]),
  scope: z.enum(["global", "project", "run", "conversation", "agent"]),
  category: plannerMemoryCandidateCategorySchema,
  content: z.string().min(1),
  confidence: z.number().min(0).max(1),
  tags: z.array(z.string()).optional().default([]),
  metadata: z.record(z.unknown()).optional().default({})
}).strict();

export const plannerAssessmentSchema = z.object({
  itemType: plannerItemTypeSchema,
  excluded: z.boolean(),
  priority: plannerPrioritySchema,
  actionItems: z.array(z.string().min(1)),
  summary: z.string(),
  keyPoints: z.array(z.string().min(1)).optional().default([]),
  assessedAt: z.string().min(1),
  memoryCandidates: z.array(plannerMemoryCandidateSuggestionSchema).optional().default([]),
  metadata: z.record(z.unknown()).optional().default({})
}).strict();

export const plannerArtifactRecordSchema = z.object({
  id: z.string().min(1),
  source: plannerSourceSchema,
  sourceId: z.string().min(1),
  accountId: z.string().min(1),
  title: z.string(),
  bodyPreview: z.string(),
  sender: z.string(),
  receivedAt: optionalIsoStringSchema,
  etag: z.string().optional().default(""),
  isRedacted: z.boolean(),
  sourceData: z.record(z.unknown()),
  assessment: plannerAssessmentSchema.optional(),
  override: z.record(z.unknown()).optional().default({}),
  knowledgeCollectionId: z.string().optional(),
  knowledgeDocumentId: z.string().optional(),
  status: plannerArtifactStatusSchema,
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1)
}).strict();

export const plannerRefreshRunSchema = z.object({
  id: z.string().min(1),
  source: plannerSourceSchema,
  accountId: z.string().min(1),
  status: plannerRefreshStatusSchema,
  startedAt: z.string().min(1),
  completedAt: optionalIsoStringSchema,
  processedCount: z.number().int().nonnegative(),
  skippedCount: z.number().int().nonnegative(),
  errorCount: z.number().int().nonnegative(),
  metadata: z.record(z.unknown()).optional().default({})
}).strict();

export const plannerSourceStateRecordSchema = z.object({
  source: plannerSourceSchema,
  accountId: z.string().min(1),
  key: z.string().min(1),
  value: z.unknown(),
  updatedAt: z.string().min(1)
}).strict();

export const plannerTaskSchema = z.object({
  id: z.string().min(1),
  artifactId: z.string().min(1).optional(),
  isManual: z.boolean(),
  title: z.string().min(1),
  description: z.string().optional().default(""),
  priority: plannerPrioritySchema,
  state: plannerTaskStateSchema,
  dueDate: optionalNullableIsoStringSchema,
  scheduledDate: optionalNullableIsoStringSchema,
  completedAt: optionalNullableIsoStringSchema,
  sortOrder: z.number().nullable().optional(),
  metadata: z.record(z.unknown()).optional().default({}),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1)
}).strict();

export const plannerArtifactSearchResultSchema = z.object({
  artifactId: z.string().min(1),
  source: plannerSourceSchema,
  accountId: z.string().min(1),
  title: z.string(),
  snippet: z.string(),
  receivedAt: optionalIsoStringSchema,
  itemType: plannerItemTypeSchema.optional(),
  priority: plannerPrioritySchema.optional(),
  score: z.number(),
  vectorScore: z.number().optional(),
  keywordScore: z.number().optional(),
  knowledgeCollectionId: z.string().optional(),
  knowledgeDocumentId: z.string().optional(),
  citation: z.object({
    label: z.string().min(1),
    uri: z.string().min(1)
  }).strict(),
  metadata: z.record(z.unknown()).optional().default({})
}).strict();

export const plannerArtifactCitationSchema = z.object({
  artifactId: z.string().min(1),
  source: plannerSourceSchema,
  title: z.string().min(1),
  label: z.string().min(1),
  uri: z.string().min(1)
}).strict();

export const plannerConflictArtifactSchema = z.object({
  artifactId: z.string().min(1),
  source: plannerSourceSchema,
  accountId: z.string().min(1),
  title: z.string(),
  itemType: plannerItemTypeSchema,
  priority: plannerPrioritySchema.optional(),
  startsAt: z.string().min(1),
  endsAt: z.string().min(1),
  allDay: z.boolean(),
  calendarId: z.string().optional(),
  organizer: z.string().optional(),
  attendeeEmails: z.array(z.string()).optional().default([]),
  location: z.string().optional()
}).strict();

export const plannerConflictSchema = z.object({
  id: z.string().min(1),
  severity: plannerConflictSeveritySchema,
  status: plannerConflictStatusSchema,
  impact: plannerConflictImpactSchema,
  resolutionPolicy: plannerConflictResolutionPolicySchema,
  reason: z.string().min(1),
  startsAt: z.string().min(1),
  endsAt: z.string().min(1),
  artifacts: z.tuple([plannerConflictArtifactSchema, plannerConflictArtifactSchema]),
  resolution: z.object({
    summary: z.string().min(1),
    winnerArtifactId: z.string().min(1).optional(),
    loserArtifactId: z.string().min(1).optional(),
    autoEligible: z.boolean(),
    reasons: z.array(z.string().min(1)).optional().default([])
  }).optional(),
  suppression: z.object({
    reason: z.string(),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1)
  }).optional(),
  metadata: z.record(z.unknown()).optional().default({})
}).strict();

export const plannerRefreshInputSchema = z.object({
  sources: z.array(plannerSourceSchema).optional().default([]),
  accountId: z.string().min(1).optional(),
  startDate: optionalIsoStringSchema,
  endDate: optionalIsoStringSchema,
  force: z.boolean().optional().default(false)
}).strict();

export const plannerPendingCountsSchema = z.object({
  total: z.number().int().nonnegative().nullable(),
  sources: z.record(plannerSourceSchema, z.number().int().nonnegative().nullable())
}).strict();

export const plannerSourceStatusSchema = z.object({
  source: plannerSourceSchema,
  accountId: z.string().min(1),
  label: z.string().min(1),
  accountEmail: z.string().optional(),
  connected: z.boolean(),
  oauthStatus: z.string().min(1),
  pendingCount: z.number().int().nonnegative().nullable(),
  lastRefreshRun: plannerRefreshRunSchema.optional(),
  lastSuccessfulRefresh: z.unknown().optional(),
  error: z.string().optional(),
  metadata: z.record(z.unknown()).optional().default({})
}).strict();

export const plannerArtifactListQuerySchema = z.object({
  source: plannerSourceSchema.optional(),
  accountId: z.string().min(1).optional(),
  status: plannerArtifactStatusSchema.optional(),
  itemType: plannerItemTypeSchema.optional(),
  priority: plannerPrioritySchema.optional(),
  from: optionalIsoStringSchema,
  to: optionalIsoStringSchema,
  person: z.string().min(1).optional(),
  query: z.string().optional(),
  limit: z.number().int().positive().max(200).optional().default(50),
  offset: z.number().int().nonnegative().optional().default(0)
}).strict();

export const plannerConflictQuerySchema = z.object({
  accountId: z.string().min(1).optional(),
  from: optionalIsoStringSchema,
  to: optionalIsoStringSchema,
  includeAllowed: z.boolean().optional().default(false),
  status: plannerConflictStatusSchema.optional().default("open"),
  limit: z.number().int().positive().max(200).optional().default(50),
  offset: z.number().int().nonnegative().optional().default(0)
}).strict();

export const plannerSuppressConflictInputSchema = z.object({
  reason: z.string().optional().default("")
}).strict();

export const plannerSuppressConflictsByArtifactInputSchema = z.object({
  reason: z.string().optional().default(""),
  accountId: z.string().min(1).optional(),
  from: optionalIsoStringSchema,
  to: optionalIsoStringSchema
}).strict();

export const plannerConflictSuppressionSchema = z.object({
  conflictId: z.string().min(1),
  reason: z.string(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1)
}).strict();

export const plannerConflictUnsuppressionSchema = z.object({
  conflictId: z.string().min(1),
  deleted: z.boolean()
}).strict();

export const plannerSettingsInputSchema = z.object({
  enabledSources: z.array(plannerSourceSchema).optional().default(["gmail", "google-calendar"]),
  gmailLookbackDays: z.number().int().min(1).max(365).optional().default(14),
  calendarDaysBack: z.number().int().min(0).max(365).optional().default(7),
  calendarDaysAhead: z.number().int().min(1).max(730).optional().default(90),
  highPriorityCalendarIds: z.array(z.string()).optional().default([]),
  mediumPriorityCalendarIds: z.array(z.string()).optional().default([]),
  highPriorityContacts: z.array(z.string()).optional().default([]),
  conflictResolutionPolicy: plannerConflictResolutionPolicySchema.optional().default("suggest"),
  assessmentFallbackMode: plannerAssessmentFallbackModeSchema.optional().default("disabled"),
  retrievalBackend: plannerRetrievalBackendSchema.optional().default("local")
}).strict();

export const plannerSettingsSchema = plannerSettingsInputSchema.extend({
  updatedAt: z.string().min(1)
}).strict();

export const plannerRetrievalServiceStateSchema = z.enum([
  "disabled",
  "unconfigured",
  "starting",
  "running",
  "unreachable",
  "unknown"
]);

export const plannerRetrievalStatusSchema = z.object({
  backend: plannerRetrievalBackendSchema,
  checkedAt: z.string().min(1),
  indexingQueuedAt: z.string().optional(),
  elasticsearch: z.object({
    enabled: z.boolean(),
    state: plannerRetrievalServiceStateSchema,
    urlConfigured: z.boolean(),
    url: z.string().optional(),
    failOpen: z.boolean(),
    startCommandConfigured: z.boolean(),
    startCommandLabel: z.string().optional(),
    startedAt: z.string().optional(),
    message: z.string().min(1)
  }).strict()
}).strict();

export const plannerSourceCapabilitySchema = z.object({
  source: plannerSourceSchema,
  label: z.string().min(1),
  connectorId: z.string().min(1),
  defaultEnabled: z.boolean(),
  requiredScopes: z.array(z.string().min(1)),
  optionalScopes: z.array(z.string().min(1)).optional().default([]),
  supportedItemTypes: z.array(plannerItemTypeSchema),
  searchableTextBehavior: z.string().min(1),
  refreshWindow: z.enum(["lookback", "date-range", "cursor"]).optional().default("date-range")
}).strict();

export const plannerTaskListQuerySchema = z.object({
  source: plannerSourceSchema.optional(),
  accountId: z.string().min(1).optional(),
  state: plannerTaskStateSchema.optional(),
  priority: plannerPrioritySchema.optional(),
  scheduledDate: optionalNullableIsoStringSchema,
  dueDate: optionalNullableIsoStringSchema,
  limit: z.number().int().positive().max(200).optional().default(50),
  offset: z.number().int().nonnegative().optional().default(0)
}).strict();

export const plannerCreateManualTaskInputSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional().default(""),
  priority: plannerPrioritySchema.optional().default("medium"),
  dueDate: optionalNullableIsoStringSchema,
  scheduledDate: optionalNullableIsoStringSchema,
  metadata: z.record(z.unknown()).optional().default({})
}).strict();

export const plannerUpdateTaskInputSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().optional(),
  priority: plannerPrioritySchema.optional(),
  state: plannerTaskStateSchema.optional(),
  dueDate: optionalNullableIsoStringSchema,
  scheduledDate: optionalNullableIsoStringSchema,
  metadata: z.record(z.unknown()).optional()
}).strict().refine((input) => Object.keys(input).length > 0, {
  message: "Provide at least one task field to update."
});

export const plannerScheduleTaskInputSchema = z.object({
  preset: z.enum(["today", "tomorrow", "next-week", "clear", "smart"]).optional(),
  date: z.string().min(1).optional(),
  durationMinutes: z.number().int().positive().max(480).optional(),
  placement: z.enum(["open-slot", "before-next-meeting"]).optional(),
  accountId: z.string().min(1).optional()
}).strict().refine((input) => {
  if (input.preset === "smart") {
    return true;
  }
  return Boolean(input.preset) !== Boolean(input.date);
}, {
  message: "Provide exactly one of preset or date unless preset is smart."
});

export const plannerBulkToggleTasksInputSchema = z.object({
  taskIds: z.array(z.string().min(1)).min(1).max(200)
}).strict();

export const plannerBulkScheduleTasksInputSchema = z.object({
  taskIds: z.array(z.string().min(1)).min(1).max(200),
  preset: z.enum(["today", "tomorrow", "next-week", "clear", "smart"]).optional(),
  date: z.string().min(1).optional(),
  durationMinutes: z.number().int().positive().max(480).optional(),
  placement: z.enum(["open-slot", "before-next-meeting"]).optional(),
  accountId: z.string().min(1).optional()
}).strict().refine((input) => {
  if (input.preset === "smart") {
    return true;
  }
  return Boolean(input.preset) !== Boolean(input.date);
}, {
  message: "Provide exactly one of preset or date unless preset is smart."
});

export const plannerReorderTasksInputSchema = z.object({
  taskIds: z.array(z.string().min(1)).min(1)
}).strict();

export const plannerCalendarActionTypeSchema = z.enum(["propose-reschedule", "decline", "send-update", "cancel-event"]);

export const plannerCalendarActionInputSchema = z.object({
  artifactId: z.string().min(1),
  action: plannerCalendarActionTypeSchema,
  preferredDate: z.string().min(1).optional(),
  preferredStart: z.string().min(1).optional(),
  durationMinutes: z.number().int().positive().max(480).optional(),
  message: z.string().optional().default(""),
  dryRun: z.boolean().optional().default(true)
}).strict();

export const plannerCalendarActionExecuteInputSchema = plannerCalendarActionInputSchema.extend({
  confirm: z.literal(true),
  selectedSlotStart: z.string().min(1).optional(),
  selectedSlotEnd: z.string().min(1).optional(),
  sendUpdates: z.enum(["all", "externalOnly", "none"]).optional().default("all")
}).strict();

export const plannerCalendarDraftSendInputSchema = z.object({
  gmailAccountId: z.string().min(1),
  gmailDraftId: z.string().min(1),
  to: z.array(z.string().trim().email()).optional().default([]),
  cc: z.array(z.string().trim().email()).optional().default([]),
  subject: z.string().optional().default(""),
  body: z.string().optional().default(""),
  confirm: z.literal(true)
}).strict();

export const plannerCalendarDraftDeleteInputSchema = z.object({
  gmailAccountId: z.string().min(1),
  gmailDraftId: z.string().min(1),
  confirm: z.literal(true)
}).strict();

export const plannerCalendarDraftSendResponseSchema = z.object({
  status: z.enum(["sent"]),
  gmailAccountId: z.string().min(1),
  gmailDraftId: z.string().min(1),
  gmailMessageId: z.string().optional(),
  remoteStatus: z.number().int(),
  sentAt: z.string().min(1)
}).strict();

export const plannerCalendarDraftDeleteResponseSchema = z.object({
  status: z.enum(["deleted"]),
  gmailAccountId: z.string().min(1),
  gmailDraftId: z.string().min(1),
  remoteStatus: z.number().int(),
  deletedAt: z.string().min(1)
}).strict();

export const plannerCreateCalendarEventInputSchema = z.object({
  accountId: z.string().min(1).optional(),
  calendarId: z.string().min(1).optional().default("primary"),
  itemType: z.enum(["event", "appointment", "vacation"]).optional().default("event"),
  title: z.string().trim().min(1),
  start: z.string().min(1),
  end: z.string().min(1),
  timeZone: z.string().trim().min(1).optional(),
  allDay: z.boolean().optional().default(false),
  recurrenceRule: z.string().trim().min(1).optional(),
  attendees: z.array(z.string().trim().email()).optional().default([]),
  description: z.string().optional().default(""),
  location: z.string().optional().default(""),
  conferenceProvider: z.enum(["none", "google-meet", "zoom"]).optional().default("none"),
  conferenceAccountId: z.string().min(1).optional(),
  visibility: z.enum(["default", "public", "private"]).optional().default("default"),
  sendUpdates: z.enum(["all", "externalOnly", "none"]).optional().default("none")
}).strict();

export const plannerCalendarActionSlotSchema = z.object({
  start: z.string().min(1),
  end: z.string().min(1),
  durationMinutes: z.number().int().positive()
}).strict();

export const plannerCalendarActionDraftSchema = z.object({
  calendarPatch: z.record(z.unknown()).optional(),
  emailDraft: z.object({
    to: z.array(z.string()),
    cc: z.array(z.string()).optional().default([]),
    subject: z.string(),
    body: z.string()
  }).strict().optional()
}).strict();

export const plannerCalendarActionResponseSchema = z.object({
  actionId: z.string().min(1),
  status: z.enum(["draft", "blocked", "executed"]),
  action: plannerCalendarActionTypeSchema,
  requiresConfirmation: z.boolean(),
  externalWritesReady: z.boolean(),
  artifactId: z.string().min(1),
  title: z.string(),
  proposedSlots: z.array(plannerCalendarActionSlotSchema),
  draft: plannerCalendarActionDraftSchema,
  warnings: z.array(z.string()),
  metadata: z.record(z.unknown()).optional().default({})
}).strict();

export const plannerClassifyArtifactInputSchema = z.object({
  itemType: plannerItemTypeSchema
}).strict();

export const plannerSearchInputSchema = z.object({
  query: z.string().min(1),
  sources: z.array(plannerSourceSchema).optional().default([]),
  accountId: z.string().min(1).optional(),
  from: optionalIsoStringSchema,
  to: optionalIsoStringSchema,
  itemTypes: z.array(plannerItemTypeSchema).optional().default([]),
  limit: z.number().int().positive().max(50).optional().default(10),
  includeDiagnostics: z.boolean().optional().default(false)
}).strict();

export const plannerAskInputSchema = z.object({
  messages: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string().min(1)
  }).strict()).min(1),
  sources: z.array(plannerSourceSchema).optional().default([]),
  accountId: z.string().min(1).optional(),
  from: optionalIsoStringSchema,
  to: optionalIsoStringSchema,
  itemTypes: z.array(plannerItemTypeSchema).optional().default([]),
  k: z.number().int().positive().max(50).optional().default(10),
  stream: z.boolean().optional().default(false)
}).strict();

export const plannerAskResponseSchema = z.object({
  answer: z.string(),
  citations: z.array(plannerArtifactCitationSchema),
  searchResults: z.array(plannerArtifactSearchResultSchema),
  metadata: z.object({
    noContext: z.boolean(),
    retrievalCount: z.number().int().nonnegative(),
    generatedBy: z.enum(["deterministic", "model"]).optional(),
    originalQuery: z.string().optional(),
    rewrittenQuery: z.string().optional(),
    from: optionalIsoStringSchema,
    to: optionalIsoStringSchema,
    modelFallbackReason: z.string().optional()
  }).strict()
}).strict();

export interface PlannerIngestInput {
  accountId: string;
  startDate?: string;
  endDate?: string;
  force?: boolean;
}

export interface PlannerPendingInput {
  accountId: string;
  startDate?: string;
  endDate?: string;
}

export interface PlannerRefreshResult {
  source: PlannerSource;
  accountId: string;
  processedCount: number;
  skippedCount: number;
  errorCount: number;
}

export interface PlannerSourcePlugin {
  name: PlannerSource;
  label: string;
  order: number;
  iterArtifacts(input: PlannerIngestInput): AsyncIterable<PlannerSourceArtifact>;
  countPending(input: PlannerPendingInput): Promise<number | null>;
  assessorHint(): "gmail" | "calendar" | "slack";
  synthesizeAssessment?(artifact: PlannerSourceArtifact): PlannerAssessment | undefined;
  postAssessPriority?(artifact: PlannerSourceArtifact, assessment: PlannerAssessment): PlannerPriority | undefined;
  searchableText(artifact: PlannerSourceArtifact): string;
  onRunComplete?(result: PlannerRefreshResult): Promise<void>;
}

export type PlannerSource = z.infer<typeof plannerSourceSchema>;
export type PlannerReservedSource = z.infer<typeof plannerReservedSourceSchema>;
export type PlannerKnownSource = z.infer<typeof plannerKnownSourceSchema>;
export type PlannerItemType = z.infer<typeof plannerItemTypeSchema>;
export type PlannerPriority = z.infer<typeof plannerPrioritySchema>;
export type PlannerConflictImpact = z.infer<typeof plannerConflictImpactSchema>;
export type PlannerConflictResolutionPolicy = z.infer<typeof plannerConflictResolutionPolicySchema>;
export type PlannerArtifactStatus = z.infer<typeof plannerArtifactStatusSchema>;
export type PlannerTaskState = z.infer<typeof plannerTaskStateSchema>;
export type PlannerRefreshStatus = z.infer<typeof plannerRefreshStatusSchema>;
export type PlannerMemoryCandidateCategory = z.infer<typeof plannerMemoryCandidateCategorySchema>;
export type PlannerSourceArtifact = z.infer<typeof plannerSourceArtifactSchema>;
export type PlannerMemoryCandidateSuggestion = z.infer<typeof plannerMemoryCandidateSuggestionSchema>;
export type PlannerAssessment = z.infer<typeof plannerAssessmentSchema>;
export type PlannerArtifactRecord = z.infer<typeof plannerArtifactRecordSchema>;
export type PlannerRefreshRun = z.infer<typeof plannerRefreshRunSchema>;
export type PlannerSourceStateRecord = z.infer<typeof plannerSourceStateRecordSchema>;
export type PlannerTask = z.infer<typeof plannerTaskSchema>;
export type PlannerArtifactSearchResult = z.infer<typeof plannerArtifactSearchResultSchema>;
export type PlannerArtifactCitation = z.infer<typeof plannerArtifactCitationSchema>;
export type PlannerConflict = z.infer<typeof plannerConflictSchema>;
export type PlannerConflictArtifact = z.infer<typeof plannerConflictArtifactSchema>;
export type PlannerConflictSuppression = z.infer<typeof plannerConflictSuppressionSchema>;
export type PlannerConflictUnsuppression = z.infer<typeof plannerConflictUnsuppressionSchema>;
export type PlannerSettingsInput = z.infer<typeof plannerSettingsInputSchema>;
export type PlannerSettings = z.infer<typeof plannerSettingsSchema>;
export type PlannerRetrievalStatus = z.infer<typeof plannerRetrievalStatusSchema>;
export type PlannerSourceCapability = z.infer<typeof plannerSourceCapabilitySchema>;
export type PlannerRefreshInput = z.infer<typeof plannerRefreshInputSchema>;
export type PlannerPendingCounts = z.infer<typeof plannerPendingCountsSchema>;
export type PlannerSourceStatus = z.infer<typeof plannerSourceStatusSchema>;
export type PlannerArtifactListQuery = z.infer<typeof plannerArtifactListQuerySchema>;
export type PlannerConflictQuery = z.infer<typeof plannerConflictQuerySchema>;
export type PlannerSuppressConflictInput = z.infer<typeof plannerSuppressConflictInputSchema>;
export type PlannerSuppressConflictsByArtifactInput = z.infer<typeof plannerSuppressConflictsByArtifactInputSchema>;
export type PlannerTaskListQuery = z.infer<typeof plannerTaskListQuerySchema>;
export type PlannerCreateManualTaskInput = z.infer<typeof plannerCreateManualTaskInputSchema>;
export type PlannerUpdateTaskInput = z.infer<typeof plannerUpdateTaskInputSchema>;
export type PlannerScheduleTaskInput = z.infer<typeof plannerScheduleTaskInputSchema>;
export type PlannerBulkToggleTasksInput = z.infer<typeof plannerBulkToggleTasksInputSchema>;
export type PlannerBulkScheduleTasksInput = z.infer<typeof plannerBulkScheduleTasksInputSchema>;
export type PlannerReorderTasksInput = z.infer<typeof plannerReorderTasksInputSchema>;
export type PlannerCalendarActionInput = z.infer<typeof plannerCalendarActionInputSchema>;
export type PlannerCalendarActionExecuteInput = z.infer<typeof plannerCalendarActionExecuteInputSchema>;
export type PlannerCalendarActionResponse = z.infer<typeof plannerCalendarActionResponseSchema>;
export type PlannerCalendarDraftSendInput = z.infer<typeof plannerCalendarDraftSendInputSchema>;
export type PlannerCalendarDraftSendResponse = z.infer<typeof plannerCalendarDraftSendResponseSchema>;
export type PlannerCalendarDraftDeleteInput = z.infer<typeof plannerCalendarDraftDeleteInputSchema>;
export type PlannerCalendarDraftDeleteResponse = z.infer<typeof plannerCalendarDraftDeleteResponseSchema>;
export type PlannerCreateCalendarEventInput = z.infer<typeof plannerCreateCalendarEventInputSchema>;
export type PlannerClassifyArtifactInput = z.infer<typeof plannerClassifyArtifactInputSchema>;
export type PlannerSearchInput = z.infer<typeof plannerSearchInputSchema>;
export type PlannerAskInput = z.infer<typeof plannerAskInputSchema>;
export type PlannerAskResponse = z.infer<typeof plannerAskResponseSchema>;
