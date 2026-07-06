export const RUN_STAGES = [
  "intake",
  "plan",
  "prepare",
  "execute",
  "verify",
  "repair",
  "review",
  "finalize"
] as const;

export type RunStage = (typeof RUN_STAGES)[number];

export const RUN_STATUSES = [
  "queued",
  "running",
  "paused",
  "waiting_for_approval",
  "completed",
  "failed",
  "canceled"
] as const;

export type RunStatus = (typeof RUN_STATUSES)[number];

export const WORKER_PROVIDERS = ["codex", "ollama", "opencode-zen", "opencode-go"] as const;
export type WorkerProvider = (typeof WORKER_PROVIDERS)[number];

export const SECRET_KINDS = [
  "provider-api-key",
  "control-plane-token",
  "cli-credential",
  "webhook-secret",
  "oauth-client-secret",
  "oauth-token",
  "plaid-app-secret",
  "plaid-item-access-token",
  "other"
] as const;
export type SecretKind = (typeof SECRET_KINDS)[number];

export const AUTOMATION_STATUSES = ["enabled", "disabled", "paused"] as const;
export type AutomationStatus = (typeof AUTOMATION_STATUSES)[number];

export const AUTOMATION_TRIGGER_TYPES = ["manual", "schedule", "file-watch", "webhook"] as const;
export type AutomationTriggerType = (typeof AUTOMATION_TRIGGER_TYPES)[number];

export const TASK_STATUSES = ["pending", "running", "completed", "failed"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const PROMPT_PROFILES = ["balanced", "critic", "force"] as const;
export type PromptProfile = (typeof PROMPT_PROFILES)[number];

export const TASK_SESSION_STATUSES = ["planned", "running", "completed", "failed", "blocked", "canceled"] as const;
export type TaskSessionStatus = (typeof TASK_SESSION_STATUSES)[number];

export const COORDINATOR_TASK_QUEUE_STATUSES = [
  "pending",
  "in_progress",
  "needs_review",
  "passed",
  "failed",
  "blocked",
  "escalated",
  "complete"
] as const;
export type CoordinatorTaskQueueStatus = (typeof COORDINATOR_TASK_QUEUE_STATUSES)[number];

export const FILE_CHANGE_STATUSES = ["proposed", "pending-approval", "applied", "failed"] as const;
export type FileChangeStatus = (typeof FILE_CHANGE_STATUSES)[number];

export interface FileChangeStat {
  path: string;
  additions: number;
  deletions: number;
  status: FileChangeStatus;
  operation?: "create" | "modify" | "delete";
}

export const STEERING_EVENT_SOURCES = ["user", "coordinator", "system"] as const;
export type SteeringEventSource = (typeof STEERING_EVENT_SOURCES)[number];

export const JOB_STATUSES = [
  "pending",
  "running",
  "retry_scheduled",
  "completed",
  "failed",
  "blocked",
  "superseded",
  "canceled"
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const APPROVAL_STATUSES = ["pending", "approved", "rejected"] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const APPROVAL_EVIDENCE_KINDS = [
  "generic",
  "external-write-artifact",
  "repo-write-patch-bundle"
] as const;
export type ApprovalEvidenceKind = (typeof APPROVAL_EVIDENCE_KINDS)[number];

export const CAPABILITY_KINDS = ["skill", "tool", "workflow-template", "connector", "generated-capability"] as const;
export type CapabilityKind = (typeof CAPABILITY_KINDS)[number];

export const CAPABILITY_STATES = ["installed", "draft", "pending-review", "enabled", "disabled", "deprecated", "removed"] as const;
export type CapabilityState = (typeof CAPABILITY_STATES)[number];

export const AGENT_CLIENT_OPERATION_CLASSES = [
  "agent-readable",
  "agent-steering",
  "human-only",
  "operator-only",
  "blocked"
] as const;
export type AgentClientOperationClass = (typeof AGENT_CLIENT_OPERATION_CLASSES)[number];

export const EVALUATION_STATUSES = ["passed", "failed"] as const;
export type EvaluationStatus = (typeof EVALUATION_STATUSES)[number];

export const POLICY_ACTION_CLASSES = [
  "read-only",
  "write-to-workspace",
  "external-write-requires-approval",
  "repo-write-requires-approval",
  "network-device-requires-approval",
  "purchase-requires-approval",
  "trade-requires-approval",
  "tax-advice-requires-approval",
  "self-extension-requires-approval",
  "forbidden"
] as const;

export type PolicyActionClass = (typeof POLICY_ACTION_CLASSES)[number];

export const POLICY_RISK_LEVELS = ["low", "medium", "high", "critical"] as const;
export type PolicyRiskLevel = (typeof POLICY_RISK_LEVELS)[number];

export const POLICY_DOMAINS = [
  "read",
  "workspace",
  "model",
  "external",
  "repo",
  "network-device",
  "purchase",
  "trade",
  "tax",
  "self-extension",
  "unknown"
] as const;
export type PolicyDomain = (typeof POLICY_DOMAINS)[number];

export const NOTIFICATION_SEVERITIES = ["info", "warning", "critical"] as const;
export type NotificationSeverity = (typeof NOTIFICATION_SEVERITIES)[number];

export const NOTIFICATION_CATEGORIES = ["approval", "failure", "queue", "artifact", "provider", "memory", "system"] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const NOTIFICATION_STATUSES = ["unread", "read", "dismissed", "archived", "deleted"] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];

export const PROJECT_KINDS = ["standard", "research-corpus"] as const;
export type ProjectKind = (typeof PROJECT_KINDS)[number];

export const PROJECT_CONTEXT_DOCUMENT_TYPES = [
  "plan",
  "spec",
  "note",
  "decision",
  "guidance",
  "upload",
  "research-source",
  "research-asset",
  "run-output"
] as const;
export type ProjectContextDocumentType = (typeof PROJECT_CONTEXT_DOCUMENT_TYPES)[number];

export const PROJECT_CONTEXT_SOURCES = ["user", "coordinator", "system", "run", "upload"] as const;
export type ProjectContextSource = (typeof PROJECT_CONTEXT_SOURCES)[number];

export const PROJECT_CONTEXT_INCLUDE_MODES = ["pinned", "retrieval", "manual"] as const;
export type ProjectContextIncludeMode = (typeof PROJECT_CONTEXT_INCLUDE_MODES)[number];

export const PROJECT_CONTEXT_STATUSES = ["active", "archived"] as const;
export type ProjectContextStatus = (typeof PROJECT_CONTEXT_STATUSES)[number];

export const PROJECT_CONTEXT_PREVIEW_TYPES = [
  "markdown",
  "text",
  "image",
  "pdf",
  "document",
  "spreadsheet",
  "presentation"
] as const;
export type ProjectContextPreviewType = (typeof PROJECT_CONTEXT_PREVIEW_TYPES)[number];

export const RESEARCH_SOURCE_KINDS = [
  "web",
  "pdf",
  "docx",
  "pptx",
  "spreadsheet",
  "html",
  "markdown",
  "text",
  "image",
  "uploaded-file"
] as const;
export type ResearchSourceKind = (typeof RESEARCH_SOURCE_KINDS)[number];

export const RESEARCH_CONTENT_BLOCK_KINDS = ["heading", "paragraph", "list", "quote", "code", "caption", "table-text", "other"] as const;
export type ResearchContentBlockKind = (typeof RESEARCH_CONTENT_BLOCK_KINDS)[number];

export const RESEARCH_VISUAL_KINDS = ["image", "chart", "diagram", "table-visual", "screenshot", "map", "figure", "other"] as const;
export type ResearchVisualKind = (typeof RESEARCH_VISUAL_KINDS)[number];

export const RESEARCH_VISUAL_RELEVANCE = ["evidence", "context", "noise"] as const;
export type ResearchVisualRelevance = (typeof RESEARCH_VISUAL_RELEVANCE)[number];

export const RESEARCH_CITATION_TARGET_KINDS = [
  "original-url",
  "uploaded-file",
  "extracted-image",
  "page",
  "slide",
  "sheet-range",
  "document-section",
  "artifact"
] as const;
export type ResearchCitationTargetKind = (typeof RESEARCH_CITATION_TARGET_KINDS)[number];

export interface WorkflowTaskTemplate {
  role: string;
  objective: string;
}

export interface AgentProfile {
  role: string;
  provider?: WorkerProvider;
  model?: string;
  promptProfile?: string;
  toolAllowlist?: string[];
  approvalPolicyClass?: string;
  allowedPolicyClasses?: string[];
  skillIds?: string[];
}

export interface AgentProfileRecord extends AgentProfile {
  id: string;
  label: string;
  description?: string;
  status: "active" | "disabled" | "deprecated";
  source: "builtin" | "workflow-template" | "user";
  version: string;
  workflowTemplateId?: string;
  skillIds: string[];
  allowedPolicyClasses: string[];
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface AgentProfileChangeRequest {
  id: string;
  targetProfileId?: string;
  proposedProfile: AgentProfileRecord;
  status: "pending" | "approved" | "rejected";
  requestedBy: "user" | "coordinator" | "system";
  reason: string;
  reviewerNote?: string;
  timestamps: {
    requestedAt: string;
    reviewedAt?: string;
  };
}

export interface AgentClientOperation {
  id: string;
  method: string;
  path: string;
  operationClass: AgentClientOperationClass;
  authRequired: boolean;
  cliCommand?: string;
  description: string;
  notes: string[];
}

export interface HeadlessAgentClientContract {
  version: "1.0";
  generatedAt: string;
  boundarySummary: string[];
  operations: AgentClientOperation[];
  humanOnlyActionClasses: PolicyActionClass[];
  blockedCapabilityClasses: PolicyActionClass[];
  recommendedHeadlessFlow: string[];
}

export interface ModelCatalogEntry {
  provider: WorkerProvider;
  model: string;
  status: "available" | "fallback" | "unavailable";
  source: "live" | "fallback" | "static";
  execution: "cli" | "http-local";
  privacy: "local" | "remote" | "mixed";
  capabilities: string[];
  recommendedFor: string[];
  defaultForRoles: string[];
  notes: string[];
}

export interface ProviderHealth {
  provider: WorkerProvider;
  status: string;
  readiness: "ready" | "degraded" | "unavailable";
  configured: boolean;
  execution: "cli" | "http-local";
  executionAvailable: boolean;
  defaultModel: string;
  detail: string;
  credential: {
    required: boolean;
    status: "present" | "missing" | "not-required" | "external-cli-auth" | "redacted";
    secretIds: string[];
    detail: string;
  };
  catalogSource: "live" | "fallback" | "unavailable";
  modelCount: number;
  modelsPreview: string[];
  lastCheckedAt: string;
  lastError?: string;
  binaryPath?: string;
}

export interface ProviderHealthCheckRecord extends ProviderHealth {
  id: string;
  createdAt: string;
}

export interface ModelRoutingPreviewInput {
  role?: string;
  workflowTemplateId?: string;
  provider?: WorkerProvider;
  model?: string;
  privacy?: "local-only" | "local-preferred" | "remote-allowed";
  taskKind?: "coding" | "research" | "automation" | "provider-smoke" | "coordination" | "memory" | "voice" | "qa";
  requiresStructuredOutput?: boolean;
  requiresVision?: boolean;
  requiredCapabilities?: string[];
}

export interface ModelRoutingPolicy {
  id: string;
  status: "active" | "disabled";
  role?: string;
  workflowTemplateId?: string;
  taskKind?: ModelRoutingPreviewInput["taskKind"];
  privacy?: ModelRoutingPreviewInput["privacy"];
  preferredProvider: WorkerProvider;
  preferredModel?: string;
  fallbackProviders: WorkerProvider[];
  requiresApprovalForRemote: boolean;
  rationale: string;
  createdAt: string;
  updatedAt: string;
}

export interface ModelRoutingPreview {
  requested: ModelRoutingPreviewInput;
  selected: ModelCatalogEntry;
  alternatives: ModelCatalogEntry[];
  rationale: string[];
  warnings: string[];
  policyId?: string;
}

export interface ModelRoutingDecision {
  requested: ModelRoutingPreviewInput;
  selectedProvider: WorkerProvider;
  selectedModel: string;
  selectedCatalogEntry: ModelCatalogEntry;
  policyId?: string;
  rationale: string[];
  warnings: string[];
  explicitOverride: boolean;
}

export type SecretProvider = WorkerProvider | "openai" | "anthropic" | "github" | "gitlab" | "google" | "gmail" | "calendly" | "slack" | "atlassian" | "microsoft" | "notion" | "discord" | "linear" | "stripe" | "zoom" | "spotify" | "strava" | "mailchimp" | "bitly" | "paypal" | "shopify" | "linkedin" | "facebook" | "instagram" | "whatsapp" | "twitter-x" | "telegram" | "plaid" | "apple-developer" | "generic";

export interface SecretRecord {
  id: string;
  name: string;
  kind: SecretKind;
  provider?: SecretProvider;
  description?: string;
  status: "present" | "missing" | "deleted";
  storage: "local-file";
  valueSha256: string;
  valuePreview: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  lastCheckedAt?: string;
}

export type OAuthConnectorProvider = "google" | "github" | "gitlab" | "calendly" | "slack" | "atlassian" | "microsoft" | "notion" | "discord" | "linear" | "stripe" | "zoom" | "spotify" | "strava" | "mailchimp" | "bitly" | "paypal" | "shopify" | "linkedin" | "facebook" | "instagram" | "whatsapp" | "twitter-x";

export interface OAuthConnectorAccount {
  id: string;
  provider: OAuthConnectorProvider;
  connectorId: "gmail" | string;
  label: string;
  status: "authorization-pending" | "connected" | "expired" | "revoked" | "error";
  scopes: string[];
  clientId: string;
  clientSecretId: string;
  tokenSecretId?: string;
  redirectUri: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  state: string;
  accountEmail?: string;
  expiresAt?: string;
  lastRefreshedAt?: string;
  lastError?: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface OAuthAuthorizationStartResult {
  account: OAuthConnectorAccount;
  authorizationUrl: string;
}

export interface OAuthAppConfig {
  provider: OAuthConnectorProvider;
  connectorId: "gmail" | string;
  clientId: string;
  clientSecretConfigured: boolean;
  sourceConnectorId?: string;
  redirectUri: string;
  scopes: string[];
  authorizationEndpoint: string;
  tokenEndpoint: string;
  updatedAt?: string;
}

export interface OAuthAppConfigInput {
  provider?: OAuthConnectorProvider;
  connectorId?: string;
  clientId: string;
  clientSecret?: string;
  sourceConnectorId?: string;
  redirectUri: string;
  scopes?: string[];
  authorizationEndpoint?: string;
  tokenEndpoint?: string;
}

export interface SecretStatus {
  id: string;
  name: string;
  kind: SecretKind;
  provider?: SecretRecord["provider"];
  status: SecretRecord["status"];
  present: boolean;
  valueSha256?: string;
  valuePreview?: string;
  lastCheckedAt: string;
}

export const PLAID_ENVIRONMENTS = ["sandbox", "development", "production"] as const;
export type PlaidEnvironment = (typeof PLAID_ENVIRONMENTS)[number];

export const PLAID_PRODUCTS = [
  "transactions",
  "auth",
  "identity",
  "assets",
  "investments",
  "liabilities",
  "recurring_transactions"
] as const;
export type PlaidProduct = (typeof PLAID_PRODUCTS)[number];

export interface PlaidConnectorConfig {
  id: "plaid";
  environment: PlaidEnvironment;
  clientId: string;
  appSecretId: string;
  products: PlaidProduct[];
  countryCodes: string[];
  language: string;
  redirectUri?: string;
  webhookUrl?: string;
  status: "configured" | "incomplete" | "error";
  lastSmokeCheckedAt?: string;
  lastSmokeStatus?: "passed" | "failed";
  lastError?: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface PlaidAppConfig {
  id: "plaid";
  environment: PlaidEnvironment;
  clientId: string;
  appSecretConfigured: boolean;
  products: PlaidProduct[];
  countryCodes: string[];
  language: string;
  redirectUri?: string;
  webhookUrl?: string;
  status: PlaidConnectorConfig["status"];
  lastSmokeCheckedAt?: string;
  lastSmokeStatus?: PlaidConnectorConfig["lastSmokeStatus"];
  lastError?: string;
  updatedAt?: string;
}

export interface AppleDeveloperAppConfig {
  id: "apple-developer";
  keyId: string;
  issuerId: string;
  teamId: string;
  teamName?: string;
  appAppleId?: string;
  bundleIds: string[];
  apiBaseUrl: string;
  privateKeyConfigured: boolean;
  status: "configured" | "incomplete" | "error";
  lastSmokeCheckedAt?: string;
  lastSmokeStatus?: "passed" | "failed";
  lastError?: string;
  updatedAt?: string;
}

export interface PlaidLinkTokenCreateInput {
  clientUserId?: string;
  clientName?: string;
  products?: PlaidProduct[];
  countryCodes?: string[];
  language?: string;
  redirectUri?: string;
  webhookUrl?: string;
}

export interface PlaidLinkTokenCreateResult {
  linkToken: string;
  expiration?: string;
  requestId?: string;
  environment: PlaidEnvironment;
  products: PlaidProduct[];
  countryCodes: string[];
}

export interface PlaidPublicTokenExchangeInput {
  publicToken: string;
  ownerScope?: "user" | "workspace" | "project";
  ownerId?: string;
  connectionId?: string;
  connectionLabel?: string;
  institutionId?: string;
  institutionName?: string;
  metadata?: Record<string, unknown>;
}

export interface PlaidAccountUpdateInput {
  workflowEnabled: boolean;
}

export interface PlaidItemDisconnectInput {
  removeFromPlaid?: boolean;
  deleteLocalData?: boolean;
}

export interface PlaidConnection {
  id: string;
  ownerScope: "user" | "workspace" | "project";
  ownerId: string;
  label: string;
  status: "active" | "disabled" | "deleted";
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface PlaidItem {
  id: string;
  connectionId: string;
  plaidItemId: string;
  institutionId?: string;
  institutionName?: string;
  accessTokenSecretId: string;
  status: "pending" | "active" | "login-required" | "consent-expired" | "error" | "disconnected";
  availableProducts: PlaidProduct[];
  billedProducts: PlaidProduct[];
  consentExpiresAt?: string;
  webhookUrl?: string;
  lastWebhookAt?: string;
  lastSuccessfulSyncAt?: string;
  lastError?: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface PlaidAccount {
  id: string;
  itemId: string;
  plaidAccountId: string;
  name: string;
  officialName?: string;
  mask?: string;
  type: string;
  subtype?: string;
  isoCurrencyCode?: string;
  unofficialCurrencyCode?: string;
  status: "active" | "disabled" | "deleted";
  workflowEnabled: boolean;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface PlaidWebhookEvent {
  id: string;
  plaidItemId?: string;
  itemId?: string;
  webhookType?: string;
  webhookCode?: string;
  bodySha256: string;
  headers: Record<string, string>;
  payload: Record<string, unknown>;
  status: "received" | "verified" | "rejected" | "processed" | "failed";
  rejectionReason?: string;
  processedAt?: string;
  createdAt: string;
}

export interface PlaidSyncCursor {
  itemId: string;
  cursor?: string;
  status: "never-synced" | "syncing" | "synced" | "error";
  lastSyncedAt?: string;
  lastError?: string;
  updatedAt: string;
}

export interface PlaidTransactionSummary {
  plaidTransactionId: string;
  accountId: string;
  amount: number;
  isoCurrencyCode?: string;
  unofficialCurrencyCode?: string;
  date: string;
  authorizedDate?: string;
  name: string;
  merchantName?: string;
  category?: string[];
  pending: boolean;
  transactionType?: string;
}

export interface PlaidTransactionsUpdatedTriggerEvent {
  type: "plaid.transactions.updated";
  itemId: string;
  accountIds: string[];
  addedCount: number;
  modifiedCount: number;
  removedCount: number;
  dateWindow: {
    startDate?: string;
    endDate?: string;
  };
  sampleTransactions: PlaidTransactionSummary[];
  createdAt: string;
}

export interface PlaidAccountsListOutput {
  accounts: PlaidAccount[];
}

export interface PlaidConnectionHierarchy {
  connection: PlaidConnection;
  items: Array<{
    item: PlaidItem;
    accounts: PlaidAccount[];
  }>;
}

export interface PlaidConnectionsListOutput {
  connections: PlaidConnectionHierarchy[];
}

export interface PlaidPublicTokenExchangeResult {
  connection: PlaidConnection;
  item: PlaidItem;
  accounts: PlaidAccount[];
  requestId?: string;
}

export interface PlaidItemDisconnectResult {
  itemId: string;
  removedFromPlaid: boolean;
  localDataDeleted: boolean;
  item?: PlaidItem;
}

export interface PlaidAccountBalance {
  accountId: string;
  available?: number;
  current?: number;
  limit?: number;
  isoCurrencyCode?: string;
  unofficialCurrencyCode?: string;
  checkedAt: string;
}

export interface PlaidAccountBalanceGetOutput {
  balances: PlaidAccountBalance[];
}

export interface PlaidTransactionsSyncOutput {
  itemId: string;
  cursor?: string;
  hasMore: boolean;
  added: PlaidTransactionSummary[];
  modified: PlaidTransactionSummary[];
  removed: Array<{ plaidTransactionId: string; accountId?: string }>;
}

export interface PlaidTransactionsSearchOutput {
  transactions: PlaidTransactionSummary[];
  total: number;
  truncated: boolean;
}

export interface PlaidItemStatusOutput {
  items: Array<{
    itemId: string;
    plaidItemId: string;
    institutionName?: string;
    status: PlaidItem["status"];
    accountCount: number;
    lastWebhookAt?: string;
    lastSuccessfulSyncAt?: string;
    lastError?: string;
  }>;
}

export type AutomationTrigger =
  | {
      type: "manual";
      config: Record<string, never>;
    }
  | {
      type: "schedule";
      config: {
        nextRunAt?: string;
        lastTriggeredAt?: string;
        intervalMs?: number;
        everyMinutes?: number;
        everyHours?: number;
        cadence?: "hourly" | "daily" | "weekdays" | "weekly";
        time?: string;
        timezone?: string;
      };
    }
  | {
      type: "file-watch";
      config: {
        path: string;
        pattern?: string;
        debounceMs?: number;
      };
    }
  | {
      type: "webhook";
      config: {
        path?: string;
        secretId?: string;
        method?: "POST";
      };
    };

export interface AutomationDefinition {
  id: string;
  name: string;
  description?: string;
  status: AutomationStatus;
  version: number;
  mode: "workflow-run" | "coordinator-run";
  trigger: AutomationTrigger;
  workflowTemplateId: string;
  request: string;
  worker?: {
    provider?: WorkerProvider;
    model?: string;
  };
  repoPath: string;
  verifierCommand: string[];
  requestExternalWrite: boolean;
  approvalPolicyClass: string;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationEvent {
  id: string;
  automationId: string;
  type: "created" | "updated" | "enabled" | "disabled" | "paused" | "triggered" | "dry-run-preview" | "schedule-skipped";
  message: string;
  runId?: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AutomationRunLink {
  id: string;
  automationId: string;
  runId: string;
  triggerType: AutomationTriggerType;
  triggerSource: "manual" | "system";
  createdAt: string;
}

export interface AutomationPreview {
  automation: AutomationDefinition;
  wouldCreate: {
    mode: AutomationDefinition["mode"];
    workflowTemplateId: string;
    request: string;
    repoPath: string;
    worker?: AutomationDefinition["worker"];
    verifierCommand: string[];
    requestExternalWrite: boolean;
  };
  statusWarnings: string[];
  policyWarnings: string[];
  runHistoryCount: number;
}

export interface AutomationDetails {
  automation: AutomationDefinition;
  events: AutomationEvent[];
  runs: AutomationRunLink[];
}

export interface SavedWorkflow {
  id: string;
  name: string;
  workflowKind: WorkflowKind;
  draft: Record<string, unknown>;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export type WorkflowKind = "automation" | "project";

export interface WorkflowRepairPolicy {
  maxAttempts: number;
  repairStages: string[];
  retryOn: string[];
}

export interface ApprovalRule {
  actionType: string;
  required: boolean;
}

export interface WorkflowTemplate {
  id: string;
  version: string;
  stages: string[];
  roles: string[];
  taskTemplates: WorkflowTaskTemplate[];
  agentProfiles?: AgentProfile[];
  repairPolicy?: WorkflowRepairPolicy;
  allowedTools: string[];
  verifierConfig: Record<string, unknown>;
  approvalRules: ApprovalRule[];
}

export type WorkflowPrimitiveStatus = "planned" | "authoring" | "runtime";
export type WorkflowPrimitiveSettingType = "text" | "textarea" | "select" | "number" | "checkbox";

export interface WorkflowPrimitiveSettingOption {
  value: string;
  label: string;
}

export interface WorkflowPrimitiveSetting {
  name: string;
  label: string;
  type: WorkflowPrimitiveSettingType;
  required?: boolean;
  defaultValue?: string | number | boolean;
  options?: WorkflowPrimitiveSettingOption[];
  placeholder?: string;
  hint?: string;
}

export interface WorkflowPrimitive {
  id: string;
  label: string;
  kind: "trigger" | "flow" | "http" | "data" | "code" | "storage" | "notification" | "agent" | "approval" | "tool" | "connector" | "documentation" | "coordinator" | "workflow";
  group: string;
  description: string;
  status: WorkflowPrimitiveStatus;
  toolAllowlist: string[];
  configuration: string[];
  settings?: WorkflowPrimitiveSetting[];
  outputContract: string;
  riskLevel: PolicyRiskLevel;
}

export interface WorkflowTestNodeInput {
  id: string;
  type?: string;
  role?: string;
  label?: string;
  objective?: string;
  provider?: WorkerProvider;
  model?: string;
  promptProfile?: string;
  memory?: string;
  tools?: string[] | string;
  outputFormatter?: string;
  config?: Record<string, unknown>;
}

export interface WorkflowTestRunInput {
  name?: string;
  projectPath?: string;
  nodes: WorkflowTestNodeInput[];
}

export interface WorkflowTestNodeResult {
  nodeId: string;
  label: string;
  role: string;
  status: "pending" | "running" | "passed" | "failed" | "skipped";
  startedAt?: string;
  completedAt?: string;
  input?: unknown;
  output?: unknown;
  error?: string;
}

export interface WorkflowTestRunResult {
  id: string;
  name: string;
  workflowId?: string;
  status: "passed" | "failed";
  startedAt: string;
  completedAt: string;
  nodes: WorkflowTestNodeResult[];
  queuedRunIds: string[];
  queuedRunDetails?: Array<Record<string, unknown>>;
  deferredGmailProcessedMarkers?: Array<Record<string, unknown>>;
  triggerContext?: Record<string, unknown>;
  warnings: string[];
}

export interface WorkflowBuilderAssistInput {
  prompt: string;
  provider?: WorkerProvider;
  model?: string;
  currentDraft?: Record<string, unknown>;
}

export interface WorkflowBuilderAssistResult {
  draft: Record<string, unknown>;
  reply: string;
  questions: string[];
  notes: string[];
  warnings: string[];
}

export interface ConversationSession {
  id: string;
  title: string;
  status: "active" | "archived";
  origin: "dashboard" | "api" | "audio" | "system";
  conversationType?: "standard" | "live-audio";
  projectPath?: string;
  projectName?: string;
  projectKind?: ProjectKind;
  audioProvider?: string;
  audioModel?: string;
  audioVoice?: string;
  activeRunId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectContextDocument {
  id: string;
  projectId: string;
  projectPath: string;
  projectName?: string;
  projectKind?: ProjectKind;
  title: string;
  summary?: string;
  documentType: ProjectContextDocumentType;
  source: ProjectContextSource;
  status: ProjectContextStatus;
  includeMode: ProjectContextIncludeMode;
  contentPath?: string;
  originalPath?: string;
  mimeType?: string;
  previewType?: ProjectContextPreviewType;
  sourceUri?: string;
  conversationId?: string;
  conversationEventId?: string;
  runId?: string;
  taskSessionId?: string;
  knowledgeCollectionId?: string;
  knowledgeDocumentId?: string;
  tags: string[];
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  archivedAt?: string;
}

export interface ConversationEvent {
  id: string;
  conversationId: string;
  source: "user" | "coordinator" | "system" | "audio";
  type: "message" | "status" | "run-link" | "guidance" | "transcript" | "pre-run-checklist" | "attachment";
  content: string;
  runId?: string;
  taskSessionId?: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export type AegisRuntimeStatusEventState = "started" | "completed" | "failed" | "blocked" | "info";
export type AegisRuntimeStatusEventSource =
  | "approval"
  | "browser"
  | "coordinator"
  | "model"
  | "runtime"
  | "tool"
  | "workflow";

export interface AegisRuntimeStatusEvent {
  schemaVersion: "aegis.runtime-status.v1";
  source: AegisRuntimeStatusEventSource;
  phase: string;
  state: AegisRuntimeStatusEventState;
  label: string;
  detail?: string;
  target?: string;
  runId?: string;
  taskSessionId?: string;
  rawKind?: string;
}

export interface ConversationRuntimeEvent {
  id: string;
  conversationId: string;
  runId?: string;
  taskSessionId?: string;
  coordinatorTurnId?: string;
  kind: string;
  status: "started" | "completed" | "failed" | "blocked" | "info";
  title: string;
  summary: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface ConversationAttachment {
  id: string;
  conversationId: string;
  name: string;
  mimeType?: string;
  sizeBytes: number;
  path: string;
  contentPreview?: string;
  createdAt: string;
}

export interface ConversationDetails {
  session: ConversationSession;
  events: ConversationEvent[];
  plans: CoordinatorPlanRecord[];
  designDocs: CoordinatorDesignDocRecord[];
  executionGraphs: CoordinatorExecutionGraphRecord[];
}

export interface ResearchSourceLocation {
  pageNumber?: number;
  slideNumber?: number;
  sheetName?: string;
  range?: string;
  section?: string;
  blockIndex?: number;
  imageIndex?: number;
  coordinates?: {
    x: number;
    y: number;
    width: number;
    height: number;
    unit: "px" | "pt" | "percent";
  };
}

export interface ResearchCitationTarget {
  id: string;
  kind: ResearchCitationTargetKind;
  sourceId: string;
  parentSourceId?: string;
  label: string;
  uri?: string;
  path?: string;
  artifactPath?: string;
  location?: ResearchSourceLocation;
  metadata: Record<string, unknown>;
}

export interface ResearchTextBlock {
  id: string;
  sourceId: string;
  kind: ResearchContentBlockKind;
  text: string;
  location?: ResearchSourceLocation;
  citationTargetId: string;
  metadata: Record<string, unknown>;
}

export interface ResearchTableBlock {
  id: string;
  sourceId: string;
  label?: string;
  columns: string[];
  rows: string[][];
  location?: ResearchSourceLocation;
  citationTargetId: string;
  metadata: Record<string, unknown>;
}

export interface ResearchVisualEvidence {
  id: string;
  sourceId: string;
  parentSourceId?: string;
  kind: ResearchVisualKind;
  relevance: ResearchVisualRelevance;
  relevanceScore: number;
  label?: string;
  summary?: string;
  imageUri?: string;
  artifactPath?: string;
  mimeType?: string;
  width?: number;
  height?: number;
  altText?: string;
  caption?: string;
  nearbyText?: string;
  location?: ResearchSourceLocation;
  citationTargetId: string;
  metadata: Record<string, unknown>;
}

export interface ResearchSourceBundle {
  version: "1.0";
  id: string;
  projectId?: string;
  conversationId?: string;
  runId?: string;
  source: {
    id: string;
    kind: ResearchSourceKind;
    title?: string;
    uri?: string;
    path?: string;
    mimeType?: string;
    sizeBytes?: number;
    checksum?: string;
  };
  textBlocks: ResearchTextBlock[];
  tables: ResearchTableBlock[];
  visuals: ResearchVisualEvidence[];
  citationTargets: ResearchCitationTarget[];
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt?: string;
}

export interface CoordinatorMessageInput {
  content: string;
  source?: "user" | "audio";
  eventType?: "message" | "guidance";
  permissionOverride?: "default" | "auto" | "full";
  targetTaskSessionId?: string;
  targetRole?: string;
  workflowTemplateId?: string;
  worker?: {
    provider?: WorkerProvider;
    model?: string;
  };
  repoPath?: string;
  verifier?: {
    command: string[];
  };
  requestExternalWrite?: boolean;
  createRun?: boolean;
  attachmentIds?: string[];
  researchContext?: CoordinatorResearchContext;
}

export interface CoordinatorResearchContext {
  sourceAction?: "chat-with-sources" | "process-selected-sources";
  userRequest?: string;
  selectedSourceCount?: number;
  queuedSourceCount?: number;
  processedArtifactCount?: number;
  sources?: Array<{
    id?: string;
    type: "url" | "file";
    title?: string;
    url?: string;
    name?: string;
    mimeType?: string;
    size?: number;
    attachmentId?: string;
    attachmentPath?: string;
    processingRunId?: string;
    processedRunId?: string;
  }>;
}

export interface PreRunChecklist {
  id: string;
  conversationId: string;
  request: string;
  workflowTemplateId: string;
  provider: WorkerProvider;
  model?: string;
  repoPath: string;
  verifierCommand: string[];
  requestExternalWrite: boolean;
  specialistRoles: string[];
  expectedTaskCount: number;
  approvalExpectations: ApprovalRule[];
  checklistItems: Array<{
    id: string;
    label: string;
    status: "ready" | "needs-input" | "requires-approval" | "blocked";
    detail: string;
  }>;
  canQueue: boolean;
  summary: string;
  createdAt: string;
}

export interface MemoryRecord {
  id: string;
  type: "project" | "user-preference" | "agent-skill" | "run-summary" | "failure-fix" | "decision" | "guidance";
  scope: "global" | "project" | "run" | "conversation" | "agent";
  content: string;
  source: "user" | "coordinator" | "system";
  confidence: number;
  status: "active" | "archived";
  runId?: string;
  conversationId?: string;
  taskSessionId?: string;
  tags: string[];
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface MemoryCandidate {
  id: string;
  type: MemoryRecord["type"];
  scope: MemoryRecord["scope"];
  content: string;
  source: "coordinator" | "system";
  confidence: number;
  status: "candidate" | "promoted" | "rejected";
  runId?: string;
  conversationId?: string;
  taskSessionId?: string;
  evidenceEventIds: string[];
  tags: string[];
  metadata: Record<string, unknown>;
  promotedMemoryId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationSummary {
  conversationId: string;
  generatedAt: string;
  summary: string;
  decisions: string[];
  preferenceSignals: string[];
  openQuestions: string[];
  memoryRecord: MemoryRecord;
  candidates: MemoryCandidate[];
}

export interface MemoryReviewRecommendation {
  action: "promote-candidate" | "archive-memory" | "keep-memory" | "inspect-conflict";
  targetType: "memory-record" | "memory-candidate" | "memory-group";
  targetId: string;
  reason: string;
  evidenceIds: string[];
}

export interface MemoryReviewReport {
  id: string;
  generatedAt: string;
  filters: {
    conversationId?: string;
    runId?: string;
    taskSessionId?: string;
  };
  candidateCount: number;
  activeMemoryCount: number;
  duplicateGroups: Array<{
    key: string;
    memoryIds: string[];
    candidateIds: string[];
  }>;
  conflictGroups: Array<{
    key: string;
    memoryIds: string[];
    candidateIds: string[];
    reason: string;
  }>;
  staleMemoryIds: string[];
  recommendations: MemoryReviewRecommendation[];
  archivedMemoryIds: string[];
  createdAt: string;
}

export interface MemoryContextPreview {
  generatedAt: string;
  conversationId?: string;
  runId?: string;
  taskSessionId?: string;
  includedMemory: MemoryRecord[];
  candidateIds: string[];
  excludedMemoryIds: string[];
  rationale: string[];
  warnings: string[];
  estimatedTokens: number;
}

export interface MemoryMaintenanceReport {
  id: string;
  generatedAt: string;
  filters: {
    conversationId?: string;
    archiveStale: boolean;
    summarizeConversations: boolean;
  };
  conversationSummaries: ConversationSummary[];
  memoryReview: MemoryReviewReport;
  promotedCandidateIds: string[];
  archivedMemoryIds: string[];
  warnings: string[];
}

export interface AudioSession {
  id: string;
  conversationId?: string;
  status: "created" | "active" | "ended" | "failed";
  mode: "realtime-audio" | "transcription";
  provider: string;
  model?: string;
  voice?: string;
  createdAt: string;
  updatedAt: string;
  endedAt?: string;
}

export interface AudioEvent {
  id: string;
  audioSessionId: string;
  type: "session-started" | "transcription-requested" | "input-transcript" | "output-transcript" | "status" | "error";
  source: "user" | "coordinator" | "system";
  content: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AudioTranscriptionResult {
  session: AudioSession;
  requestEvent: AudioEvent;
  transcriptEvent?: AudioEvent;
  status: "recorded" | "pending";
  provider: string;
  model?: string;
  audioPath?: string;
  language?: string;
  message: string;
}

export interface AudioSessionDetails {
  session: AudioSession;
  events: AudioEvent[];
}

export interface CoordinatorProfile {
  role: "coordinator";
  provider?: WorkerProvider;
  model?: string;
  promptProfile: string;
  skillIds?: string[];
  delegationPolicy: "plan-and-delegate";
  allowedSpecialistRoles: string[];
  approvalAuthority: "none";
  escalationRules: string[];
}

export interface DelegatedTaskSpec {
  id: string;
  title: string;
  role: string;
  objective: string;
  status: CoordinatorTaskQueueStatus;
  dependencies: string[];
  filesAllowed: string[];
  instructions: string;
  definitionOfDone: string[];
  verification: string[];
  expectedArtifacts: string[];
  risks: string[];
  approvalPolicyClass?: string;
}

export interface DelegationPlan {
  id: string;
  runId: string;
  coordinatorProfile: CoordinatorProfile;
  userRequest: string;
  goalInterpretation: string;
  tasks: DelegatedTaskSpec[];
  risks: string[];
  approvalExpectations: ApprovalRule[];
  status: "planned" | "in_progress" | "completed" | "failed";
  artifactPath: string;
  createdAt: string;
  updatedAt: string;
}

export interface RunRecord {
  id: string;
  workflowTemplateId: string;
  workerProvider: WorkerProvider;
  workerModel?: string;
  status: RunStatus;
  currentStage: RunStage;
  goal: string;
  workspacePath: string;
  repoPath: string;
  verifierCommand: string[];
  requestExternalWrite: boolean;
  modelRoutingDecision?: ModelRoutingDecision;
  repairCount: number;
  displayName: string;
  createdAt: string;
  updatedAt: string;
}

export interface TaskContract {
  id: string;
  runId: string;
  role: string;
  objective: string;
  inputs: Record<string, unknown>;
  expectedOutputs: string[];
  toolAllowlist: string[];
  budget: TaskBudget;
  verifier: TaskVerifierConfig;
  stopConditions: string[];
  escalationRules: TaskEscalationRule[];
  status: TaskStatus;
  output?: TaskOutput;
  createdAt: string;
  updatedAt: string;
}

export interface TaskBudget {
  tokens?: number;
  milliseconds?: number;
}

export interface ModelTokenUsage {
  inputTokens?: number;
  outputTokens?: number;
  cachedInputTokens?: number;
  totalTokens?: number;
}

export interface ModelSessionEvidence {
  provider: WorkerProvider;
  model: string;
  promptKind: string;
  runId: string;
  taskId: string;
  taskSessionId?: string;
  providerSessionId?: string;
  hostSessionArtifactPath?: string;
  importedSessionArtifactRef?: string;
  usage?: ModelTokenUsage;
  startedAt: string;
  completedAt?: string;
  completionReason?: string;
  status: "completed" | "completed-with-cleanup-warning" | "failed";
  contextPacketId?: string;
  contextPacketSha256?: string;
}

export interface TaskVerifierConfig {
  type?: string;
  command?: string[];
  [key: string]: unknown;
}

export interface TaskEscalationRule {
  condition: string;
  action: string;
  targetRole?: string;
  [key: string]: unknown;
}

export interface TaskModelCallRecord {
  provider: WorkerProvider;
  model: string;
  status: "completed" | "completed-with-cleanup-warning" | "failed";
  summary: string;
  promptKind: string;
  promptProfile: PromptProfile;
  skillIds?: string[];
  warnings?: string[];
  timestamp: string;
  durationMs?: number;
  promptHash?: string;
  responseHash?: string;
  routingPolicyId?: string;
  routingRationale?: string[];
  routingWarnings?: string[];
  contextPacketId?: string;
  contextPacketSha256?: string;
  sessionEvidence?: ModelSessionEvidence;
}

export interface TaskToolUseRecord {
  tool: string;
  actionType: string;
  target: string;
  status: "completed" | "failed" | "blocked";
  detail: string;
  timestamp: string;
}

export interface TaskOutput {
  summary: string;
  artifacts: string[];
  findings: string[];
  activeSkillIds?: string[];
  modelCalls: TaskModelCallRecord[];
  toolUses: TaskToolUseRecord[];
  [key: string]: unknown;
}

export type BrowserQaFindingSeverity = "low" | "medium" | "high" | "critical";
export type BrowserQaFindingCategory = "layout" | "accessibility" | "console" | "network" | "interaction" | "visual" | "performance";

export interface BrowserQaViewport {
  width: number;
  height: number;
  deviceScaleFactor?: number;
  isMobile?: boolean;
  label?: string;
}

export interface BrowserQaEvidenceArtifact {
  path: string;
  kind: "screenshot" | "dom-snapshot" | "accessibility-tree" | "console-log" | "network-log" | "trace" | "report" | "other";
  viewport?: BrowserQaViewport;
  description?: string;
  sha256?: string;
}

export interface BrowserQaFinding {
  id: string;
  severity: BrowserQaFindingSeverity;
  category: BrowserQaFindingCategory;
  summary: string;
  detail: string;
  targetUrl?: string;
  viewport?: BrowserQaViewport;
  selector?: string;
  coordinates?: {
    x: number;
    y: number;
    width?: number;
    height?: number;
  };
  evidenceArtifacts: string[];
  recommendation?: string;
}

export interface BrowserQaReport {
  version: "1.0";
  targetUrl: string;
  testGoal: string;
  status: "passed" | "failed" | "blocked";
  viewports: BrowserQaViewport[];
  evidence: BrowserQaEvidenceArtifact[];
  findings: BrowserQaFinding[];
  nextActions?: string[];
  summary: string;
  createdAt: string;
}

export type CodeQaFindingSeverity = "info" | "low" | "medium" | "high" | "critical";
export type CodeQaFindingCategory =
  | "owasp"
  | "cwe"
  | "dependency"
  | "secret"
  | "auth"
  | "input-validation"
  | "crypto"
  | "configuration"
  | "lint"
  | "type-safety"
  | "complexity"
  | "duplication"
  | "maintainability"
  | "test-coverage"
  | "other";

export interface CodeQaEvidenceArtifact {
  path: string;
  kind: "command-output" | "source-file" | "dependency-manifest" | "config" | "report" | "trace" | "other";
  description?: string;
  command?: string[];
  exitCode?: number | null;
  sha256?: string;
}

export interface CodeQaFinding {
  id: string;
  severity: CodeQaFindingSeverity;
  category: CodeQaFindingCategory;
  ruleId?: string;
  standard?: "OWASP" | "CWE" | "lint" | "typecheck" | "dependency-audit" | "maintainability" | "best-practice" | "other";
  summary: string;
  detail: string;
  file?: string;
  line?: number;
  symbol?: string;
  evidenceArtifacts: string[];
  recommendation: string;
  confidence: number;
}

export interface CodeQaReport {
  version: "1.0";
  testGoal: string;
  status: "passed" | "failed" | "blocked";
  summary: string;
  evidence: CodeQaEvidenceArtifact[];
  findings: CodeQaFinding[];
  createdAt: string;
}

export interface CodeQaRoleHandoff {
  version: "1.0";
  sourceRole: string;
  targetRole: "security-reviewer" | "dependency-risk-reviewer" | "code-quality-reviewer";
  testGoal: string;
  summary: string;
  focusAreas: string[];
  evidenceArtifacts: string[];
  findingIds: string[];
  recommendedNextActions: string[];
  createdAt: string;
}

export interface TaskSession {
  id: string;
  runId: string;
  taskId?: string;
  delegatedTaskId?: string;
  parentSessionId?: string;
  role: string;
  status: TaskSessionStatus;
  objective: string;
  agentProfile?: AgentProfile;
  dependencySessionIds: string[];
  expectedArtifactPaths: string[];
  dispatchReason: "delegation-plan" | "follow-up" | "repair" | "direct-task";
  attempt: number;
  summary?: string;
  artifactPaths: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ContextPacket {
  id: string;
  version: "1.0";
  scope: "task-session" | "coordinator-turn";
  runId: string;
  taskSessionId?: string;
  taskId?: string;
  conversationId?: string;
  role: string;
  generatedAt: string;
  source: {
    kind: "task-session-start" | "coordinator-turn";
    traceEventIds: string[];
    conversationEventId?: string;
  };
  context: {
    memoryRecordIds: string[];
    conversationEventIds: string[];
    steeringEventIds: string[];
    dependencySessionIds: string[];
    dependencyStatuses: Array<{
      id: string;
      role: string;
      status: TaskSessionStatus;
    }>;
    artifactRefs: Array<{
      path: string;
      source: "dependency" | "expected" | "produced";
    }>;
    blockers?: string[];
    activeRunId?: string;
    projectContextDocumentIds?: string[];
  };
  execution: {
    task?: Pick<TaskContract, "id" | "role" | "objective" | "inputs" | "expectedOutputs" | "toolAllowlist" | "verifier">;
    agentProfile?: AgentProfile;
    coordinatorProfile?: CoordinatorProfile;
    coordinatorAction?: CoordinatorMessageResult["action"]["type"];
    routingPolicyId?: string;
    workerProvider?: WorkerProvider;
    workerModel?: string;
  };
  hashes: {
    packetSha256: string;
    modelCallHashes?: Array<{
      taskId?: string;
      promptKind: string;
      provider: WorkerProvider;
      model: string;
      status: "completed" | "completed-with-cleanup-warning" | "failed";
      skillIds?: string[];
      promptHash?: string;
      responseHash?: string;
      timestamp: string;
    }>;
  };
}

export interface SteeringEvent {
  id: string;
  runId: string;
  taskSessionId: string;
  source: SteeringEventSource;
  instruction: string;
  consumed: boolean;
  consumedAt?: string;
  createdAt: string;
}

export interface CoordinatorReport {
  id: string;
  runId: string;
  summary: string;
  blockers: string[];
  completedTaskSessionIds: string[];
  openQuestions: string[];
  recommendedNextAction: string;
  createdAt: string;
}

export interface CoordinatorMessageContext {
  conversationId: string;
  projectKind?: ConversationSession["projectKind"];
  conversationEvents: ConversationEvent[];
  recentEvents: ConversationEvent[];
  relevantMemory: MemoryRecord[];
  projectContextDocuments: ProjectContextDocument[];
  requestedRepoPath?: string;
  activeRun?: RunRecord;
  blockers: string[];
}

export type CoordinatorIntentType =
  | "chat"
  | "clarify"
  | "plan"
  | "execute-small"
  | "execute-workflow"
  | "status"
  | "steer";

export interface CoordinatorIntent {
  type: CoordinatorIntentType;
  summary: string;
  response: string;
  workflowTemplateId?: string;
  executionMode?: "single-agent-coding" | "single-agent-analysis" | "workflow";
  requiresConfirmation: boolean;
  confidence: number;
  rationale: string;
}

export interface CoordinatorReferenceSet {
  conversationEventIds: string[];
  runIds: string[];
  taskSessionIds: string[];
  approvalIds: string[];
  artifactPaths: string[];
  conversationArtifactPaths: string[];
  memoryRecordIds: string[];
  profileIds: string[];
  capabilityIds: string[];
  planIds: string[];
}

export interface CoordinatorToolCall {
  id: string;
  name: string;
  kind: "read" | "action";
  arguments: Record<string, unknown>;
  reason: string;
  references?: Partial<CoordinatorReferenceSet>;
  createdAt?: string;
}

export interface CoordinatorToolResult {
  id: string;
  callId: string;
  name: string;
  status: "completed" | "failed" | "blocked";
  summary: string;
  content?: unknown;
  error?: string;
  references?: Partial<CoordinatorReferenceSet>;
  createdAt?: string;
}

interface CoordinatorActionBase {
  id?: string;
  summary: string;
  rationale: string;
  references?: Partial<CoordinatorReferenceSet>;
}

export interface CoordinatorGitPreconditions {
  preconditionPlanHash?: string;
  preconditionStatusHash?: string;
  preconditionDiffHash?: string;
}

export interface CoordinatorPlanningInterviewOption {
  label: string;
  description: string;
  recommended?: boolean;
}

export interface CoordinatorPlanningInterviewQuestion {
  id: string;
  header: string;
  question: string;
  options: CoordinatorPlanningInterviewOption[];
  allowWriteIn?: boolean;
}

export interface CoordinatorPlanningInterview {
  title: string;
  intro: string;
  questions: CoordinatorPlanningInterviewQuestion[];
}

export type CoordinatorPlannedGitAction =
  | ({
      type: "git-clone";
      url: string;
      branch?: string;
    } & CoordinatorGitPreconditions)
  | ({
      type: "git-init";
      initialBranch?: string;
    } & CoordinatorGitPreconditions)
  | ({
      type: "git-remote-add";
      remote: string;
      url: string;
    } & CoordinatorGitPreconditions)
  | ({
      type: "git-commit";
      message?: string;
      paths?: string[];
      includeAll?: boolean;
    } & CoordinatorGitPreconditions)
  | ({
      type: "git-push";
      remote?: string;
      branch?: string;
      setUpstream?: boolean;
    } & CoordinatorGitPreconditions)
  | ({
      type: "git-branch";
      branch: string;
      mode?: "create" | "checkout" | "create-or-checkout" | "rename-current";
      startPoint?: string;
    } & CoordinatorGitPreconditions)
  | ({
      type: "git-pr-create";
      remote?: string;
      base?: string;
      head?: string;
      title?: string;
      body?: string;
      draft?: boolean;
    } & CoordinatorGitPreconditions);

export type CoordinatorAction =
  | (CoordinatorActionBase & {
      type: "answer";
      content: string;
    })
  | (CoordinatorActionBase & {
      type: "ask-clarification";
      question: string;
    })
  | (CoordinatorActionBase & {
      type: "planning-interview";
      interview: CoordinatorPlanningInterview;
    })
  | (CoordinatorActionBase & {
      type: "queue-run";
      request: string;
      workflowTemplateId?: string;
      repoPath?: string;
      requestExternalWrite?: boolean;
      worker?: {
        provider?: WorkerProvider;
        model?: string;
      };
    })
  | (CoordinatorActionBase & {
      type: "automation-create";
      name: string;
      description?: string;
      status?: AutomationDefinition["status"];
      trigger?: AutomationDefinition["trigger"];
      workflowTemplateId?: string;
      request: string;
      worker?: AutomationDefinition["worker"];
      repoPath?: string;
      verifierCommand?: string[];
      requestExternalWrite?: boolean;
      approvalPolicyClass?: string;
    })
  | (CoordinatorActionBase & {
      type: "automation-trigger";
      automationId: string;
    })
  | (CoordinatorActionBase & {
      type: "automation-update";
      automationId: string;
      name?: string;
      description?: string;
      status?: AutomationDefinition["status"];
      trigger?: AutomationDefinition["trigger"];
      workflowTemplateId?: string;
      request?: string;
      worker?: AutomationDefinition["worker"];
      repoPath?: string;
      verifierCommand?: string[];
      requestExternalWrite?: boolean;
      approvalPolicyClass?: string;
    })
  | (CoordinatorActionBase & {
      type: "delegate-task";
      role: string;
      title?: string;
      objective: string;
      inputs: Record<string, unknown>;
      filesAllowed: string[];
      instructions?: string;
      definitionOfDone: string[];
      verification: string[];
      expectedArtifacts: string[];
      dependencyActionIds?: string[];
      dependencyTaskSessionIds: string[];
    })
  | (CoordinatorActionBase & {
      type: "attach-guidance";
      taskSessionId: string;
      instruction: string;
    })
  | (CoordinatorActionBase & {
      type: "stop-task-session";
      taskSessionId: string;
      reason: string;
    })
  | (CoordinatorActionBase & {
      type: "pause-run";
      runId: string;
      reason: string;
    })
  | (CoordinatorActionBase & {
      type: "resume-run";
      runId: string;
      reason: string;
    })
  | (CoordinatorActionBase & {
      type: "cancel-run";
      runId: string;
      reason: string;
    })
  | (CoordinatorActionBase & {
      type: "git-clone";
      repoPath?: string;
      url: string;
      branch?: string;
    } & CoordinatorGitPreconditions)
  | (CoordinatorActionBase & {
      type: "git-init";
      repoPath?: string;
      initialBranch?: string;
    } & CoordinatorGitPreconditions)
  | (CoordinatorActionBase & {
      type: "git-remote-add";
      repoPath?: string;
      remote: string;
      url: string;
    } & CoordinatorGitPreconditions)
  | (CoordinatorActionBase & {
      type: "git-commit";
      repoPath?: string;
      message: string;
      paths: string[];
      includeAll: boolean;
    } & CoordinatorGitPreconditions)
  | (CoordinatorActionBase & {
      type: "git-push";
      repoPath?: string;
      remote?: string;
      branch?: string;
      setUpstream: boolean;
    } & CoordinatorGitPreconditions)
  | (CoordinatorActionBase & {
      type: "git-branch";
      repoPath?: string;
      branch: string;
      mode: "create" | "checkout" | "create-or-checkout" | "rename-current";
      startPoint?: string;
    } & CoordinatorGitPreconditions)
  | (CoordinatorActionBase & {
      type: "git-pr-create";
      repoPath?: string;
      remote?: string;
      base?: string;
      head?: string;
      title: string;
      body?: string;
      draft: boolean;
    } & CoordinatorGitPreconditions)
  | (CoordinatorActionBase & {
      type: "git-plan";
      repoPath?: string;
      actions: CoordinatorPlannedGitAction[];
    })
  | (CoordinatorActionBase & {
      type: "coordinator-plan-create";
      title: string;
      goal: string;
      planSummary: string;
      status: CoordinatorPlanRecord["status"];
      steps: CoordinatorPlanStep[];
      assumptions: string[];
      risks: string[];
    })
  | (CoordinatorActionBase & {
      type: "coordinator-plan-update";
      planId: string;
      title?: string;
      goal?: string;
      planSummary?: string;
      status?: CoordinatorPlanRecord["status"];
      steps?: CoordinatorPlanStep[];
      appendNotes?: string[];
      supersedesPlanId?: string;
    })
  | (CoordinatorActionBase & {
      type: "coordinator-plan-delegate";
      planId: string;
      stepIds: string[];
      repoPath?: string;
      requestExternalWrite?: boolean;
    })
  | (CoordinatorActionBase & {
      type: "coordinator-design-doc-create";
      title: string;
      docSummary: string;
      content: string;
      status?: CoordinatorDesignDocRecord["status"];
      decisions?: string[];
      openQuestions?: string[];
      supersedesDesignDocId?: string;
    })
  | (CoordinatorActionBase & {
      type: "coordinator-design-doc-update";
      designDocId: string;
      title?: string;
      docSummary?: string;
      content?: string;
      status?: CoordinatorDesignDocRecord["status"];
      decisions?: string[];
      openQuestions?: string[];
      appendNotes?: string[];
      supersedesDesignDocId?: string;
    })
  | (CoordinatorActionBase & {
      type: "coordinator-design-doc-accept";
      designDocId: string;
      note?: string;
    })
  | (CoordinatorActionBase & {
      type: "coordinator-design-doc-supersede";
      designDocId: string;
      supersededByDesignDocId?: string;
      reason?: string;
    })
  | (CoordinatorActionBase & {
      type: "coordinator-execution-graph-create";
      designDocId?: string;
      title: string;
      graphSummary: string;
      status?: CoordinatorExecutionGraphRecord["status"];
      nodes: CoordinatorExecutionGraphNode[];
    })
  | (CoordinatorActionBase & {
      type: "coordinator-execution-graph-update";
      graphId: string;
      title?: string;
      graphSummary?: string;
      status?: CoordinatorExecutionGraphRecord["status"];
      nodes?: CoordinatorExecutionGraphNode[];
      appendNotes?: string[];
    })
  | (CoordinatorActionBase & {
      type: "coordinator-execution-graph-run-next";
      graphId: string;
      repoPath?: string;
      requestExternalWrite?: boolean;
    })
  | (CoordinatorActionBase & {
      type: "coordinator-execution-graph-node-control";
      graphId: string;
      nodeId: string;
      status: CoordinatorExecutionGraphNode["status"];
      note?: string;
    })
  | (CoordinatorActionBase & {
      type: "present-approval";
      approvalId: string;
      runId: string;
    })
  | (CoordinatorActionBase & {
      type: "decide-approval";
      approvalId: string;
      runId: string;
      decision: "approve" | "reject";
      reviewerNote?: string;
      reviewedEvidence: boolean;
      reviewedHashes: boolean;
      reviewedPolicyClass: boolean;
    })
  | (CoordinatorActionBase & {
      type: "create-memory-candidate";
      content: string;
      memoryType: MemoryRecord["type"];
      confidence: number;
    });

export interface CoordinatorActionPlan {
  version: "1.0";
  summary: string;
  rationale: string;
  actions: CoordinatorAction[];
  references: CoordinatorReferenceSet;
  risk: {
    requiresApproval: boolean;
    policyClasses: PolicyActionClass[];
    notes: string[];
  };
}

export interface CoordinatorTurnTranscript {
  id: string;
  conversationId: string;
  sourceEventId: string;
  status: "running" | "completed" | "failed" | "blocked";
  toolCalls: CoordinatorToolCall[];
  toolResults: CoordinatorToolResult[];
  actionPlan?: CoordinatorActionPlan;
  validationErrors: string[];
  executedActionIds: string[];
  gitOperations: CoordinatorGitOperationRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface CoordinatorPlanStep {
  id: string;
  title: string;
  objective: string;
  status: CoordinatorTaskQueueStatus;
  role?: string;
  workflowTemplateId?: string;
  filesAllowed: string[];
  instructions?: string;
  definitionOfDone: string[];
  verification: string[];
  expectedArtifacts: string[];
  dependencies: string[];
  notes: string[];
  runId?: string;
  taskSessionId?: string;
}

export interface CoordinatorPlanRecord {
  id: string;
  conversationId: string;
  sourceEventId?: string;
  title: string;
  goal: string;
  summary: string;
  status: "draft" | "ready" | "executing" | "superseded" | "completed" | "blocked";
  steps: CoordinatorPlanStep[];
  assumptions: string[];
  risks: string[];
  notes: string[];
  references: CoordinatorReferenceSet;
  supersedesPlanId?: string;
  runIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CoordinatorDesignDocRecord {
  id: string;
  conversationId: string;
  sourceEventId?: string;
  title: string;
  summary: string;
  content: string;
  status: "draft" | "accepted" | "superseded" | "archived";
  decisions: string[];
  openQuestions: string[];
  notes: string[];
  references: CoordinatorReferenceSet;
  supersedesDesignDocId?: string;
  supersededByDesignDocId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CoordinatorExecutionGraphNode {
  id: string;
  title: string;
  objective: string;
  status: "pending" | "running" | "completed" | "blocked" | "skipped";
  nodeType: "direct-analysis" | "direct-coding" | "planned-coding" | "reviewed-coding" | "recovery" | "manual";
  dependencies: string[];
  filesAllowed: string[];
  instructions?: string;
  verification: string[];
  expectedArtifacts: string[];
  risk: "read-only" | "repo-write" | "external-write" | "manual";
  workflowTemplateId?: string;
  runId?: string;
  notes: string[];
}

export interface CoordinatorExecutionGraphRecord {
  id: string;
  conversationId: string;
  sourceEventId?: string;
  designDocId?: string;
  title: string;
  summary: string;
  status: "draft" | "ready" | "running" | "paused" | "completed" | "blocked" | "superseded";
  nodes: CoordinatorExecutionGraphNode[];
  notes: string[];
  references: CoordinatorReferenceSet;
  runIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CoordinatorGitStatusSnapshot {
  repoPath: string;
  gitRoot: string;
  branch: string;
  head: string;
  clean: boolean;
  rawStatus: string;
  changedFiles: Array<{ status: string; path: string }>;
}

export interface CoordinatorGitOperationRecord {
  id: string;
  actionId?: string;
  actionType: "git-plan" | "git-clone" | "git-init" | "git-remote-add" | "git-commit" | "git-push" | "git-branch" | "git-pr-create";
  status: "completed" | "failed";
  repoPath: string;
  branch?: string;
  remote?: string;
  remoteUrl?: string;
  initialBranch?: string;
  commit?: string;
  message?: string;
  includeAll?: boolean;
  paths?: string[];
  setUpstream?: boolean;
  mode?: "create" | "checkout" | "create-or-checkout" | "rename-current";
  startPoint?: string;
  previousBranch?: string;
  base?: string;
  head?: string;
  title?: string;
  body?: string;
  draft?: boolean;
  prUrl?: string;
  prNumber?: number;
  prAlreadyExisted?: boolean;
  committedFiles?: string[];
  pushedRef?: string;
  planHash?: string;
  statusHash?: string;
  diffHash?: string;
  plannedActions?: CoordinatorPlannedGitAction[];
  planSummary?: string;
  wouldCommitFiles?: string[];
  beforeStatus?: CoordinatorGitStatusSnapshot;
  afterStatus?: CoordinatorGitStatusSnapshot;
  output?: string;
  error?: string;
  createdAt: string;
}

export interface CoordinatorMessageResult {
  conversation: ConversationDetails;
  action: {
    type: "chat" | "clarification" | "plan" | "queued-run" | "status-report" | "guidance" | "approval-decision" | "git-operation" | "automation";
    summary: string;
    intent?: CoordinatorIntent;
    runId?: string;
    taskSessionId?: string;
    targetRole?: string;
    reportId?: string;
    delegationPlanId?: string;
    contextMemoryIds: string[];
    recentEventIds: string[];
  };
  context: CoordinatorMessageContext;
  run?: RunRecord;
  delegationPlan?: DelegationPlan;
  report?: CoordinatorReport;
  preRunChecklist?: PreRunChecklist;
  attachments?: ConversationAttachment[];
}

export interface BackupManifest {
  version: "1.0";
  generatedAt: string;
  dataDir: string;
  paths: {
    rootDir: string;
    dbPath: string;
    runsDir: string;
    workflowDir: string;
    skillDir: string;
    secretsDir: string;
  };
  database: {
    exists: boolean;
    sizeBytes: number;
    sha256?: string;
    walExists: boolean;
    shmExists: boolean;
  };
  counts: {
    activeRuns: number;
    archivedRuns: number;
    automations: number;
    conversations: number;
    agentProfileChanges: number;
    memoryRecords: number;
    memoryCandidates: number;
    memoryReviews: number;
    audioSessions: number;
    agentProfiles: number;
    secretRecords: number;
  };
  runs: Array<{
    id: string;
    status: RunStatus;
    workflowTemplateId: string;
    artifactCount: number;
    artifactBytes: number;
    artifactHashes: Array<{
      path: string;
      sizeBytes: number;
      sha256: string;
    }>;
    auditPackagePath: string;
  }>;
  restoreNotes: string[];
  warnings: string[];
}

export interface RestoreVerificationReport {
  version: "1.0";
  generatedAt: string;
  dataDir: string;
  status: "passed" | "warning" | "failed";
  manifestPath?: string;
  checks: Array<{
    name: string;
    status: "passed" | "warning" | "failed";
    detail: string;
  }>;
  counts: {
    activeRuns: number;
    archivedRuns: number;
    automations: number;
    conversations: number;
    agentProfileChanges: number;
    memoryRecords: number;
    memoryCandidates: number;
    memoryReviews: number;
    audioSessions: number;
    agentProfiles: number;
    secretRecords: number;
  };
  warnings: string[];
}

export interface RunReplayPacket {
  version: "1.0";
  generatedAt: string;
  run: RunRecord;
  summary: RunSummary;
  latestCoordinatorReport?: CoordinatorReport;
  jobs: JobRecord[];
  tasks: TaskContract[];
  taskSessions: TaskSession[];
  contextPackets: ContextPacket[];
  approvals: ApprovalCheckpoint[];
  evaluations: EvaluationResult[];
  traceTail: TraceEvent[];
  artifactHashes: Array<{
    path: string;
    purpose: string;
    sizeBytes: number;
    sha256: string;
  }>;
  capturedInput: {
    goal: string;
    workflowTemplateId: string;
    workerProvider: WorkerProvider;
    workerModel?: string;
    verifierCommand: string[];
    repoPath: string;
    workspacePath: string;
    requestExternalWrite: boolean;
    repairCount: number;
    createdAt: string;
    updatedAt: string;
  };
  workflowSnapshot?: {
    id: string;
    version: string;
    stages: string[];
    roles: string[];
    allowedTools: string[];
    approvalRules: ApprovalRule[];
    repairPolicy?: WorkflowRepairPolicy;
  };
  taskInputs: Array<{
    taskId: string;
    role: string;
    objective: string;
    inputs: Record<string, unknown>;
    expectedOutputs: string[];
    toolAllowlist: string[];
    verifier: TaskVerifierConfig;
    stopConditions: string[];
    escalationRules: TaskEscalationRule[];
  }>;
  modelTraceSummaries: Array<{
    taskId: string;
    role: string;
    provider?: WorkerProvider;
    model?: string;
    status?: string;
    promptKind?: string;
    promptProfile?: string;
    skillIds?: string[];
    warnings?: string[];
    summary?: string;
    timestamp?: string;
    durationMs?: number;
    promptHash?: string;
    responseHash?: string;
    sessionEvidence?: ModelSessionEvidence;
  }>;
  artifactManifest: Array<{
    path: string;
    purpose: string;
    previewType: string;
    label: string;
    summary: string;
    sizeBytes: number;
    sha256: string;
    producingTaskSessionId?: string;
    producingTaskId?: string;
    relatedApprovalIds: string[];
    relatedEvaluationIds: string[];
  }>;
  replayPlan: {
    mode: "dry-run-only";
    canReplayAutomatically: boolean;
    requiredInputs: string[];
    steps: string[];
    warnings: string[];
  };
  reproduction: {
    verifierCommand: string[];
    repoPath: string;
    workspacePath: string;
    suggestedCommands: string[];
    notes: string[];
  };
}

export interface JobRecord {
  id: string;
  runId: string;
  kind: "stage";
  queue: string;
  stage: RunStage;
  payload: StageJobPayload;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  retryBackoffMs: number;
  availableAt: string;
  lastError?: string;
  blockReason?: string;
  supersededByJobId?: string;
  claimedBy?: string;
  claimedAt?: string;
  leaseExpiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StageJobPayload {
  reason?: string;
  error?: string;
  jobId?: string;
  approvalId?: string;
  actionType?: string;
  actionClass?: PolicyActionClass;
  delayMs?: number;
  stage?: RunStage;
  [key: string]: unknown;
}

export interface TraceEvent {
  id: string;
  runId: string;
  taskId?: string;
  type: string;
  actor: string;
  payload: TracePayload;
  timestamp: string;
  domain?: string;
  action?: string;
  qualifier?: string;
}

export interface TracePayload {
  reason?: string;
  error?: string;
  stage?: RunStage;
  jobId?: string;
  taskId?: string;
  taskSessionId?: string;
  approvalId?: string;
  actionType?: string;
  actionClass?: string;
  policyClass?: string;
  toolId?: string;
  tool?: string;
  target?: string;
  path?: string;
  provider?: WorkerProvider;
  model?: string;
  promptKind?: string;
  promptProfile?: PromptProfile;
  durationMs?: number;
  summary?: string;
  promptHash?: string;
  responseHash?: string;
  [key: string]: unknown;
}

export interface NotificationRecord {
  id: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  detail: string;
  runId?: string;
  taskId?: string;
  taskSessionId?: string;
  relatedId?: string;
  sourceType: "trace" | "command-center" | "system";
  sourceId: string;
  createdAt: string;
  status: NotificationStatus;
  readAt?: string;
  dismissedAt?: string;
  archivedAt?: string;
  deletedAt?: string;
}

export interface NotificationState {
  notificationId: string;
  readAt?: string;
  dismissedAt?: string;
  archivedAt?: string;
  deletedAt?: string;
  updatedAt: string;
}

export interface NotificationInboxSnapshot {
  generatedAt: string;
  unreadCount: number;
  readCount: number;
  dismissedCount: number;
  criticalCount: number;
  notifications: NotificationRecord[];
}

export interface GenericApprovalEvidence {
  evidenceKind?: "generic";
  evidenceVersion?: "1.0";
  requestedArtifact?: string;
  scope?: string;
  policy?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface ExternalWriteApprovalEvidence {
  evidenceKind: "external-write-artifact";
  evidenceVersion: "1.0";
  requestedArtifact: string;
  scope: string;
  policy?: Record<string, unknown>;
}

export interface RepoWriteScopeFileMetadata {
  path: string;
  allowed: boolean;
  blocked: boolean;
  riskLabels: string[];
}

export interface RepoWriteScopeMetadata {
  workflowTemplateId: string;
  mode: "standard" | "self-development";
  baseGitCommit?: string;
  baseGitTree?: string;
  allowedPathRules: string[];
  blockedPathRules: string[];
  requiredCommands: string[];
  rollbackNotes: string[];
  riskLabels: string[];
  files: RepoWriteScopeFileMetadata[];
}

export interface RepoWriteApprovalEvidenceFile {
  path: string;
  beforeSha256: string;
  afterSha256: string;
  operation: "create" | "modify";
}

export interface RepoWritePatchBundleApprovalEvidence {
  evidenceKind: "repo-write-patch-bundle";
  evidenceVersion: "1.0";
  requestedArtifact: string;
  patchBundleArtifact: string;
  patchArtifact: string;
  scopeReportArtifact: string;
  validationArtifact?: string;
  inspectionArtifact?: string;
  patchBundleHash: string;
  scopeMetadata: RepoWriteScopeMetadata;
  riskLabels: string[];
  fileCount: number;
  contentBytes: number;
  files: RepoWriteApprovalEvidenceFile[];
  scope: string;
  policy?: Record<string, unknown>;
}

export type ApprovalEvidence =
  | ExternalWriteApprovalEvidence
  | RepoWritePatchBundleApprovalEvidence
  | GenericApprovalEvidence;

export interface ApprovalCheckpoint {
  id: string;
  runId: string;
  actionType: string;
  actionClass: PolicyActionClass;
  riskLevel: PolicyRiskLevel;
  reason: string;
  evidence: ApprovalEvidence;
  policyDecision: PolicyDecision;
  status: ApprovalStatus;
  reviewerDecision?: string;
  timestamps: Record<string, string>;
}

export interface EvaluationResult {
  id: string;
  runId: string;
  taskId?: string;
  evaluatorType: string;
  status: EvaluationStatus;
  findings: string[];
  artifacts: string[];
  timestamp: string;
}

export interface CreateRunInput {
  workflowTemplateId: string;
  worker?: {
    provider?: WorkerProvider;
    model?: string;
  };
  goal: string;
  repoPath: string;
  verifier: {
    command: string[];
  };
  requestExternalWrite?: boolean;
}

export interface CreateCoordinatorRunInput {
  request: string;
  workflowTemplateId?: string;
  worker?: {
    provider?: WorkerProvider;
    model?: string;
  };
  repoPath?: string;
  verifier?: {
    command: string[];
  };
  requestExternalWrite?: boolean;
  autoApplyRepoWrite?: boolean;
  metadata?: Record<string, unknown>;
}

export interface AddTaskGuidanceInput {
  instruction: string;
  source?: SteeringEventSource;
}

export interface HarnessPaths {
  rootDir: string;
  dbPath: string;
  runsDir: string;
  workflowDir: string;
  skillDir: string;
  secretsDir: string;
}

export interface TaskDefinition {
  role: string;
  objective: string;
  expectedOutputs: string[];
  toolAllowlist: string[];
}

export interface SkillManifest {
  id: string;
  version: string;
  description: string;
  tools: string[];
  promptProfile: string;
  artifacts: string[];
  owner?: string;
  requiredInputs?: string[];
  operatingRules?: string[];
  examples?: string[];
  failureModes?: string[];
  lifecycle?: {
    defaultState?: CapabilityState;
    requiresReview?: boolean;
    reviewStatus?: "not-required" | "pending" | "approved" | "rejected";
    notes?: string[];
  };
  risk?: {
    level?: PolicyRiskLevel;
    policyClasses?: PolicyActionClass[];
    externalSideEffects?: boolean;
    requiresHumanReview?: boolean;
  };
  smoke?: {
    command?: string[];
    description?: string;
  };
}

export interface SkillManifestValidationResult {
  valid: boolean;
  manifest?: SkillManifest;
  errors: Array<{
    path: string;
    message: string;
  }>;
  warnings: string[];
  diagnostics: Record<string, unknown>;
}

export interface SkillManifestImportResult {
  imported: true;
  skill: SkillManifest;
  validation: SkillManifestValidationResult;
}

export interface CapabilityRecord {
  id: string;
  kind: CapabilityKind;
  name: string;
  version?: string;
  state: CapabilityState;
  source: "builtin" | "workflow-template" | "skill-manifest" | "tool-registry" | "generated" | "connector";
  description?: string;
  policyClasses: PolicyActionClass[];
  profileIds: string[];
  toolAllowlist: string[];
  owner?: string;
  riskLevel?: PolicyRiskLevel;
  requiresReview: boolean;
  reviewStatus?: "not-required" | "pending" | "approved" | "rejected";
  reviewedAt?: string;
  reviewer?: string;
  reviewNotes: string[];
  requiredInputs: string[];
  smokeStatus?: "unknown" | "passed" | "failed" | "not-required";
  smokeCommand?: string[];
  lastSmokeAt?: string;
  lastFailure?: string;
  isolationBoundary?: "local-process" | "workspace" | "network" | "external-service" | "none";
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface PolicyDecision {
  actionClass: PolicyActionClass;
  actionType: string;
  domain: PolicyDomain;
  riskLevel: PolicyRiskLevel;
  requiresApproval: boolean;
  auditRequired: boolean;
  implemented: boolean;
  allowed: boolean;
  reason: string;
}

export interface VerifierResult {
  status: EvaluationStatus;
  output: string;
  code: number | null;
}

export interface RunSummary {
  queueCounts: Record<JobStatus, number>;
  activeJob?: {
    id: string;
    stage: RunStage;
    status: JobStatus;
    attempts: number;
  };
  blockedReason?: string;
  nextRunnableAt?: string;
  pendingApprovalCount: number;
  lastFailure?: {
    source: "job" | "run" | "task" | "verifier";
    reason: string;
    timestamp?: string;
  };
  latestModelCall?: {
    provider: WorkerProvider;
    model: string;
    status: "running" | "completed" | "failed";
    promptKind: string;
    taskId?: string;
    timestamp: string;
    durationMs?: number;
    summary?: string;
    error?: string;
  };
  currentCheckpoint: "approval" | "paused" | "running" | "completed" | "failed" | "canceled" | "queued";
  invariantWarnings: string[];
}
