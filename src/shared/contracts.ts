import { z } from "zod";

import {
  AGENT_CLIENT_OPERATION_CLASSES,
  AUTOMATION_STATUSES,
  AUTOMATION_TRIGGER_TYPES,
  APPROVAL_STATUSES,
  CAPABILITY_KINDS,
  CAPABILITY_STATES,
  COORDINATOR_TASK_QUEUE_STATUSES,
  EVALUATION_STATUSES,
  FILE_CHANGE_STATUSES,
  JOB_STATUSES,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_SEVERITIES,
  NOTIFICATION_STATUSES,
  POLICY_ACTION_CLASSES,
  POLICY_DOMAINS,
  POLICY_RISK_LEVELS,
  PLAID_ENVIRONMENTS,
  PLAID_PRODUCTS,
  PROJECT_CONTEXT_DOCUMENT_TYPES,
  PROJECT_CONTEXT_INCLUDE_MODES,
  PROJECT_CONTEXT_PREVIEW_TYPES,
  PROJECT_CONTEXT_SOURCES,
  PROJECT_CONTEXT_STATUSES,
  RESEARCH_CITATION_TARGET_KINDS,
  RESEARCH_CONTENT_BLOCK_KINDS,
  RESEARCH_SOURCE_KINDS,
  RESEARCH_VISUAL_KINDS,
  RESEARCH_VISUAL_RELEVANCE,
  RUN_STAGES,
  RUN_STATUSES,
  SECRET_KINDS,
  STEERING_EVENT_SOURCES,
  TASK_STATUSES,
  TASK_SESSION_STATUSES,
  WORKER_PROVIDERS
} from "./types";

const SECRET_PROVIDERS = [...WORKER_PROVIDERS, "openai", "anthropic", "github", "gitlab", "google", "gmail", "calendly", "slack", "atlassian", "microsoft", "notion", "discord", "linear", "stripe", "zoom", "spotify", "strava", "mailchimp", "bitly", "paypal", "shopify", "linkedin", "facebook", "instagram", "whatsapp", "twitter-x", "telegram", "plaid", "apple-developer", "generic"] as const;

export const DEFAULT_GMAIL_OAUTH_SCOPES = [
  "https://mail.google.com/",
  "https://www.googleapis.com/auth/gmail.modify",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.insert",
  "https://www.googleapis.com/auth/gmail.labels",
  "https://www.googleapis.com/auth/gmail.settings.basic",
  "https://www.googleapis.com/auth/gmail.settings.sharing",
  "https://www.googleapis.com/auth/gmail.addons.current.action.compose",
  "https://www.googleapis.com/auth/gmail.addons.current.message.action",
  "https://www.googleapis.com/auth/gmail.addons.current.message.metadata",
  "https://www.googleapis.com/auth/gmail.addons.current.message.readonly"
] as const;

export const DEFAULT_GITHUB_OAUTH_SCOPES = [
  "read:user",
  "user:email",
  "read:org"
] as const;

export const DEFAULT_GITLAB_OAUTH_SCOPES = [
  "read_user",
  "read_api"
] as const;

export const DEFAULT_CALENDLY_OAUTH_SCOPES = [
  "users:read",
  "event_types:read",
  "scheduled_events:read"
] as const;

export const DEFAULT_GOOGLE_DRIVE_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/drive.metadata.readonly",
  "https://www.googleapis.com/auth/drive.file"
] as const;

export const DEFAULT_GOOGLE_CALENDAR_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/calendar.events"
] as const;

export const DEFAULT_GOOGLE_CHAT_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/chat.spaces.readonly",
  "https://www.googleapis.com/auth/chat.messages"
] as const;

export const DEFAULT_GOOGLE_MEET_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/meetings.space.readonly",
  "https://www.googleapis.com/auth/meetings.space.created",
  "https://www.googleapis.com/auth/meetings.space.settings"
] as const;

export const DEFAULT_GOOGLE_DOCS_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/documents.readonly",
  "https://www.googleapis.com/auth/documents"
] as const;

export const DEFAULT_GOOGLE_SHEETS_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/spreadsheets.readonly",
  "https://www.googleapis.com/auth/spreadsheets"
] as const;

export const DEFAULT_GOOGLE_SLIDES_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/presentations.readonly",
  "https://www.googleapis.com/auth/presentations"
] as const;

export const DEFAULT_GOOGLE_ANALYTICS_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/analytics.readonly"
] as const;

export const DEFAULT_YOUTUBE_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/youtube.readonly"
] as const;

export const DEFAULT_SLACK_OAUTH_SCOPES = [
  "channels:read",
  "channels:history",
  "chat:write",
  "users:read"
] as const;

export const DEFAULT_JIRA_OAUTH_SCOPES = [
  "read:jira-user",
  "read:jira-work",
  "write:jira-work",
  "offline_access"
] as const;

export const DEFAULT_MICROSOFT_TEAMS_OAUTH_SCOPES = [
  "offline_access",
  "User.Read",
  "Team.ReadBasic.All",
  "ChannelMessage.Send"
] as const;

export const DEFAULT_NOTION_OAUTH_SCOPES = [] as const;

export const DEFAULT_MICROSOFT_EXCEL_OAUTH_SCOPES = [
  "offline_access",
  "User.Read",
  "Files.ReadWrite",
  "Sites.Read.All"
] as const;

export const DEFAULT_DISCORD_OAUTH_SCOPES = [
  "identify",
  "email",
  "guilds"
] as const;

export const DEFAULT_LINEAR_OAUTH_SCOPES = [
  "read",
  "issues:create",
  "comments:create"
] as const;

export const DEFAULT_STRIPE_OAUTH_SCOPES = [
  "read_write"
] as const;

export const DEFAULT_ZOOM_OAUTH_SCOPES = [
  "user:read:user",
  "meeting:read:meeting",
  "meeting:write:meeting"
] as const;

export const DEFAULT_SPOTIFY_OAUTH_SCOPES = [
  "user-read-private",
  "user-read-email",
  "playlist-read-private"
] as const;

export const DEFAULT_STRAVA_OAUTH_SCOPES = [
  "read",
  "profile:read_all",
  "activity:read"
] as const;

export const DEFAULT_MAILCHIMP_OAUTH_SCOPES = [] as const;

export const DEFAULT_BITLY_OAUTH_SCOPES = [] as const;

export const DEFAULT_PAYPAL_OAUTH_SCOPES = [] as const;

export const DEFAULT_SHOPIFY_OAUTH_SCOPES = [
  "read_products",
  "read_orders",
  "write_orders"
] as const;

export const DEFAULT_LINKEDIN_OAUTH_SCOPES = [
  "openid",
  "profile",
  "email",
  "w_member_social"
] as const;

export const DEFAULT_FACEBOOK_OAUTH_SCOPES = [
  "public_profile",
  "email",
  "pages_show_list",
  "pages_read_engagement"
] as const;

export const DEFAULT_INSTAGRAM_OAUTH_SCOPES = [
  "instagram_basic",
  "instagram_manage_insights",
  "pages_show_list",
  "pages_read_engagement"
] as const;

export const DEFAULT_WHATSAPP_OAUTH_SCOPES = [
  "whatsapp_business_management",
  "whatsapp_business_messaging"
] as const;

export const DEFAULT_TWITTER_X_OAUTH_SCOPES = [
  "tweet.read",
  "users.read",
  "offline.access"
] as const;

export const workflowTaskTemplateSchema = z.object({
  role: z.string(),
  objective: z.string()
});

export const approvalRuleSchema = z.object({
  actionType: z.string(),
  required: z.boolean()
});

export const agentProfileSchema = z.object({
  role: z.string(),
  provider: z.preprocess((value) => value === "" ? undefined : value, z.enum(WORKER_PROVIDERS).optional()),
  model: z.string().min(1).optional(),
  promptProfile: z.string().optional(),
  toolAllowlist: z.array(z.string()).optional(),
  approvalPolicyClass: z.enum(POLICY_ACTION_CLASSES).optional(),
  allowedPolicyClasses: z.array(z.enum(POLICY_ACTION_CLASSES)).optional(),
  skillIds: z.array(z.string()).optional()
});

export const skillManifestSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9._-]*[a-z0-9]$/),
  version: z.string().min(1),
  description: z.string().min(1),
  tools: z.array(z.string()),
  promptProfile: z.enum(["balanced", "critic", "force"]).or(z.string().min(1)),
  artifacts: z.array(z.string()),
  owner: z.string().optional(),
  requiredInputs: z.array(z.string()).optional(),
  operatingRules: z.array(z.string()).optional(),
  examples: z.array(z.string()).optional(),
  failureModes: z.array(z.string()).optional(),
  lifecycle: z.object({
    defaultState: z.enum(CAPABILITY_STATES).optional(),
    requiresReview: z.boolean().optional(),
    reviewStatus: z.enum(["not-required", "pending", "approved", "rejected"]).optional(),
    notes: z.array(z.string()).optional()
  }).optional(),
  risk: z.object({
    level: z.enum(POLICY_RISK_LEVELS).optional(),
    policyClasses: z.array(z.enum(POLICY_ACTION_CLASSES)).optional(),
    externalSideEffects: z.boolean().optional(),
    requiresHumanReview: z.boolean().optional()
  }).optional(),
  smoke: z.object({
    command: z.array(z.string()).optional(),
    description: z.string().optional()
  }).optional()
});

export const agentProfileRecordSchema = agentProfileSchema.extend({
  id: z.string(),
  label: z.string(),
  description: z.string().optional(),
  status: z.enum(["active", "disabled", "deprecated"]),
  source: z.enum(["builtin", "workflow-template", "user"]),
  version: z.string(),
  workflowTemplateId: z.string().optional(),
  skillIds: z.array(z.string()),
  allowedPolicyClasses: z.array(z.string()),
  metadata: z.record(z.unknown()),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const proposedAgentProfileSchema = z.object({
  id: z.string().optional(),
  role: z.string(),
  label: z.string(),
  description: z.string().optional(),
  status: z.enum(["active", "disabled", "deprecated"]).optional().default("active"),
  version: z.string().optional().default("1.0"),
  workflowTemplateId: z.string().optional(),
  provider: z.preprocess((value) => value === "" ? undefined : value, z.enum(WORKER_PROVIDERS).optional()),
  model: z.string().min(1).optional(),
  promptProfile: z.string().optional(),
  toolAllowlist: z.array(z.string()).optional().default([]),
  approvalPolicyClass: z.enum(POLICY_ACTION_CLASSES).optional(),
  skillIds: z.array(z.string()).optional().default([]),
  allowedPolicyClasses: z.array(z.enum(POLICY_ACTION_CLASSES)).optional().default(["read-only"]),
  metadata: z.record(z.unknown()).optional().default({})
});

export const createAgentProfileChangeInputSchema = z.object({
  targetProfileId: z.string().optional(),
  proposedProfile: proposedAgentProfileSchema,
  requestedBy: z.enum(["user", "coordinator", "system"]).optional().default("user"),
  reason: z.string().min(1)
});

export const applyAgentProfileSettingsInputSchema = z.object({
  targetProfileId: z.string().optional(),
  profile: proposedAgentProfileSchema
});

export const reviewAgentProfileChangeInputSchema = z.object({
  reviewerNote: z.string().optional()
});

export const approvalDecisionInputSchema = z.object({
  actorType: z.enum(["human", "coordinator", "agent", "system"]),
  reviewedEvidence: z.boolean().optional().default(false),
  reviewedHashes: z.boolean().optional().default(false),
  reviewedPolicyClass: z.boolean().optional().default(false),
  reviewerNote: z.string().optional()
});

export const agentProfileChangeRequestSchema = z.object({
  id: z.string(),
  targetProfileId: z.string().optional(),
  proposedProfile: agentProfileRecordSchema,
  status: z.enum(["pending", "approved", "rejected"]),
  requestedBy: z.enum(["user", "coordinator", "system"]),
  reason: z.string(),
  reviewerNote: z.string().optional(),
  timestamps: z.object({
    requestedAt: z.string(),
    reviewedAt: z.string().optional()
  })
});

export const skillManifestValidationInputSchema = z.object({
  manifest: z.unknown()
});

export const skillManifestImportInputSchema = z.object({
  manifest: skillManifestSchema,
  overwrite: z.boolean().optional()
});

export const skillManifestValidationIssueSchema = z.object({
  path: z.string(),
  message: z.string()
});

export const skillManifestValidationResultSchema = z.object({
  valid: z.boolean(),
  manifest: skillManifestSchema.optional(),
  errors: z.array(skillManifestValidationIssueSchema),
  warnings: z.array(z.string()),
  diagnostics: z.record(z.unknown())
});

export const skillManifestImportResultSchema = z.object({
  imported: z.literal(true),
  skill: skillManifestSchema,
  validation: skillManifestValidationResultSchema
});

export const skillManifestBuilderSchema = z.record(z.unknown());

export const agentClientOperationSchema = z.object({
  id: z.string(),
  method: z.string(),
  path: z.string(),
  operationClass: z.enum(AGENT_CLIENT_OPERATION_CLASSES),
  authRequired: z.boolean(),
  cliCommand: z.string().optional(),
  description: z.string(),
  notes: z.array(z.string())
});

export const headlessAgentClientContractSchema = z.object({
  version: z.literal("1.0"),
  generatedAt: z.string(),
  boundarySummary: z.array(z.string()),
  operations: z.array(agentClientOperationSchema),
  humanOnlyActionClasses: z.array(z.enum(POLICY_ACTION_CLASSES)),
  blockedCapabilityClasses: z.array(z.enum(POLICY_ACTION_CLASSES)),
  recommendedHeadlessFlow: z.array(z.string())
});

export const modelCatalogEntrySchema = z.object({
  provider: z.enum(WORKER_PROVIDERS),
  model: z.string(),
  status: z.enum(["available", "fallback", "unavailable"]),
  source: z.enum(["live", "fallback", "static"]),
  execution: z.enum(["cli", "http-local"]),
  privacy: z.enum(["local", "remote", "mixed"]),
  capabilities: z.array(z.string()),
  recommendedFor: z.array(z.string()),
  defaultForRoles: z.array(z.string()),
  notes: z.array(z.string())
});

export const modelRoutingPreviewInputSchema = z.object({
  role: z.string().optional(),
  workflowTemplateId: z.string().optional(),
  provider: z.enum(WORKER_PROVIDERS).optional(),
  model: z.string().optional(),
  privacy: z.enum(["local-only", "local-preferred", "remote-allowed"]).optional(),
  taskKind: z.enum(["coding", "research", "automation", "provider-smoke", "coordination", "memory", "voice", "qa"]).optional(),
  requiresStructuredOutput: z.boolean().optional(),
  requiresVision: z.boolean().optional(),
  requiredCapabilities: z.array(z.string()).optional().default([])
});

export const modelRoutingPolicyInputSchema = z.object({
  id: z.string().optional(),
  status: z.enum(["active", "disabled"]).optional().default("active"),
  role: z.string().optional(),
  workflowTemplateId: z.string().optional(),
  taskKind: z.enum(["coding", "research", "automation", "provider-smoke", "coordination", "memory", "voice", "qa"]).optional(),
  privacy: z.enum(["local-only", "local-preferred", "remote-allowed"]).optional(),
  preferredProvider: z.enum(WORKER_PROVIDERS),
  preferredModel: z.string().optional(),
  fallbackProviders: z.array(z.enum(WORKER_PROVIDERS)).optional().default([]),
  requiresApprovalForRemote: z.boolean().optional().default(true),
  rationale: z.string().min(1)
});

export const modelRoutingPolicySchema = modelRoutingPolicyInputSchema.extend({
  id: z.string(),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const modelRoutingPreviewSchema = z.object({
  requested: modelRoutingPreviewInputSchema,
  selected: modelCatalogEntrySchema,
  alternatives: z.array(modelCatalogEntrySchema),
  rationale: z.array(z.string()),
  warnings: z.array(z.string()),
  policyId: z.string().optional()
});

export const modelRoutingDecisionSchema = z.object({
  requested: modelRoutingPreviewInputSchema,
  selectedProvider: z.enum(WORKER_PROVIDERS),
  selectedModel: z.string(),
  selectedCatalogEntry: modelCatalogEntrySchema,
  policyId: z.string().optional(),
  rationale: z.array(z.string()),
  warnings: z.array(z.string()),
  explicitOverride: z.boolean()
});

export const capabilityRecordSchema = z.object({
  id: z.string(),
  kind: z.enum(CAPABILITY_KINDS),
  name: z.string(),
  version: z.string().optional(),
  state: z.enum(CAPABILITY_STATES),
  source: z.enum(["builtin", "workflow-template", "skill-manifest", "tool-registry", "generated", "connector"]),
  description: z.string().optional(),
  policyClasses: z.array(z.enum(POLICY_ACTION_CLASSES)),
  profileIds: z.array(z.string()),
  toolAllowlist: z.array(z.string()),
  owner: z.string().optional(),
  riskLevel: z.enum(POLICY_RISK_LEVELS).optional(),
  requiresReview: z.boolean(),
  reviewStatus: z.enum(["not-required", "pending", "approved", "rejected"]).optional(),
  reviewedAt: z.string().optional(),
  reviewer: z.string().optional(),
  reviewNotes: z.array(z.string()),
  requiredInputs: z.array(z.string()),
  smokeStatus: z.enum(["unknown", "passed", "failed", "not-required"]).optional(),
  smokeCommand: z.array(z.string()).optional(),
  lastSmokeAt: z.string().optional(),
  lastFailure: z.string().optional(),
  isolationBoundary: z.enum(["local-process", "workspace", "network", "external-service", "none"]).optional(),
  metadata: z.record(z.unknown()),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const setSecretInputSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().min(1),
  kind: z.enum(SECRET_KINDS),
  provider: z.enum(SECRET_PROVIDERS).optional(),
  description: z.string().optional(),
  value: z.string().min(1),
  metadata: z.record(z.unknown()).optional().default({})
});

export const secretRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(SECRET_KINDS),
  provider: z.enum(SECRET_PROVIDERS).optional(),
  description: z.string().optional(),
  status: z.enum(["present", "missing", "deleted"]),
  storage: z.literal("local-file"),
  valueSha256: z.string().regex(/^[a-f0-9]{64}$/),
  valuePreview: z.string(),
  metadata: z.record(z.unknown()),
  createdAt: z.string(),
  updatedAt: z.string(),
  lastCheckedAt: z.string().optional()
});

export const secretStatusSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(SECRET_KINDS),
  provider: z.enum(SECRET_PROVIDERS).optional(),
  status: z.enum(["present", "missing", "deleted"]),
  present: z.boolean(),
  valueSha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  valuePreview: z.string().optional(),
  lastCheckedAt: z.string()
});

export const oauthConnectorProviderSchema = z.enum(["google", "github", "gitlab", "calendly", "slack", "atlassian", "microsoft", "notion", "discord", "linear", "stripe", "zoom", "spotify", "strava", "mailchimp", "bitly", "paypal", "shopify", "linkedin", "facebook", "instagram", "whatsapp", "twitter-x"]);

export const oauthConnectorAccountSchema = z.object({
  id: z.string(),
  provider: oauthConnectorProviderSchema,
  connectorId: z.string(),
  label: z.string(),
  status: z.enum(["authorization-pending", "connected", "expired", "revoked", "error"]),
  scopes: z.array(z.string()),
  clientId: z.string(),
  clientSecretId: z.string(),
  tokenSecretId: z.string().optional(),
  redirectUri: z.string(),
  authorizationEndpoint: z.string(),
  tokenEndpoint: z.string(),
  state: z.string(),
  accountEmail: z.string().optional(),
  expiresAt: z.string().optional(),
  lastRefreshedAt: z.string().optional(),
  lastError: z.string().optional(),
  metadata: z.record(z.unknown()),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const oauthAuthorizationStartInputSchema = z.object({
  provider: oauthConnectorProviderSchema.default("google"),
  connectorId: z.string().min(1).default("gmail"),
  reconnectAccountId: z.string().min(1).optional(),
  label: z.string().min(1).optional(),
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
  redirectUri: z.string().url(),
  scopes: z.array(z.string().min(1)).optional().default([...DEFAULT_GMAIL_OAUTH_SCOPES]),
  authorizationEndpoint: z.string().url().optional().default("https://accounts.google.com/o/oauth2/v2/auth"),
  tokenEndpoint: z.string().url().optional().default("https://oauth2.googleapis.com/token"),
  metadata: z.record(z.unknown()).optional().default({})
});

export const oauthAuthorizationStartResultSchema = z.object({
  account: oauthConnectorAccountSchema,
  authorizationUrl: z.string().url()
});

export const oauthAppConfigSchema = z.object({
  provider: oauthConnectorProviderSchema,
  connectorId: z.string(),
  clientId: z.string(),
  clientSecretConfigured: z.boolean(),
  sourceConnectorId: z.string().optional(),
  redirectUri: z.string().url(),
  scopes: z.array(z.string()),
  authorizationEndpoint: z.string().url(),
  tokenEndpoint: z.string().url(),
  updatedAt: z.string().optional()
});

export const oauthAppConfigInputSchema = z.object({
  provider: oauthConnectorProviderSchema.default("google"),
  connectorId: z.string().min(1).default("gmail"),
  clientId: z.string().min(1),
  clientSecret: z.string().min(1).optional(),
  sourceConnectorId: z.string().min(1).optional(),
  redirectUri: z.string().url(),
  scopes: z.array(z.string().min(1)).optional().default([...DEFAULT_GMAIL_OAUTH_SCOPES]),
  authorizationEndpoint: z.string().url().optional().default("https://accounts.google.com/o/oauth2/v2/auth"),
  tokenEndpoint: z.string().url().optional().default("https://oauth2.googleapis.com/token")
});

export const oauthAuthorizationCallbackInputSchema = z.object({
  state: z.string().min(1),
  code: z.string().min(1),
  accountEmail: z.string().email().optional(),
  tokenEndpoint: z.string().url().optional()
});

export const oauthRefreshInputSchema = z.object({
  tokenEndpoint: z.string().url().optional()
});

export const plaidProductSchema = z.enum(PLAID_PRODUCTS);
export const plaidEnvironmentSchema = z.enum(PLAID_ENVIRONMENTS);

export const plaidConnectorConfigSchema = z.object({
  id: z.literal("plaid"),
  environment: plaidEnvironmentSchema,
  clientId: z.string(),
  appSecretId: z.string(),
  products: z.array(plaidProductSchema),
  countryCodes: z.array(z.string().min(2)),
  language: z.string().min(2),
  redirectUri: z.string().url().optional(),
  webhookUrl: z.string().url().optional(),
  status: z.enum(["configured", "incomplete", "error"]),
  lastSmokeCheckedAt: z.string().optional(),
  lastSmokeStatus: z.enum(["passed", "failed"]).optional(),
  lastError: z.string().optional(),
  metadata: z.record(z.unknown()),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const plaidAppConfigSchema = z.object({
  id: z.literal("plaid"),
  environment: plaidEnvironmentSchema,
  clientId: z.string(),
  appSecretConfigured: z.boolean(),
  products: z.array(plaidProductSchema),
  countryCodes: z.array(z.string().min(2)),
  language: z.string().min(2),
  redirectUri: z.string().url().optional(),
  webhookUrl: z.string().url().optional(),
  status: z.enum(["configured", "incomplete", "error"]),
  lastSmokeCheckedAt: z.string().optional(),
  lastSmokeStatus: z.enum(["passed", "failed"]).optional(),
  lastError: z.string().optional(),
  updatedAt: z.string().optional()
});

export const plaidAppConfigInputSchema = z.object({
  environment: plaidEnvironmentSchema.default("sandbox"),
  clientId: z.string().min(1),
  appSecret: z.string().min(1).optional(),
  products: z.array(plaidProductSchema).min(1).default(["transactions"]),
  countryCodes: z.array(z.string().min(2).max(2)).min(1).default(["US"]),
  language: z.string().min(2).default("en"),
  redirectUri: z.string().url().optional(),
  webhookUrl: z.string().url().optional(),
  metadata: z.record(z.unknown()).optional().default({})
});

export const appleDeveloperAppConfigSchema = z.object({
  id: z.literal("apple-developer"),
  keyId: z.string(),
  issuerId: z.string(),
  teamId: z.string(),
  teamName: z.string().optional(),
  appAppleId: z.string().optional(),
  bundleIds: z.array(z.string()),
  apiBaseUrl: z.string().url(),
  privateKeyConfigured: z.boolean(),
  status: z.enum(["configured", "incomplete", "error"]),
  lastSmokeCheckedAt: z.string().optional(),
  lastSmokeStatus: z.enum(["passed", "failed"]).optional(),
  lastError: z.string().optional(),
  updatedAt: z.string().optional()
});

export const appleDeveloperAppConfigInputSchema = z.object({
  keyId: z.string().min(1),
  issuerId: z.string().min(1),
  teamId: z.string().min(1),
  teamName: z.string().optional(),
  appAppleId: z.string().optional(),
  bundleIds: z.array(z.string().min(1)).optional().default([]),
  apiBaseUrl: z.string().url().optional().default("https://api.appstoreconnect.apple.com"),
  privateKey: z.string().min(1).optional(),
  metadata: z.record(z.unknown()).optional().default({})
});

export const plaidLinkTokenCreateInputSchema = z.object({
  clientUserId: z.string().min(1).optional(),
  clientName: z.string().min(1).optional(),
  products: z.array(plaidProductSchema).min(1).optional(),
  countryCodes: z.array(z.string().min(2).max(2)).min(1).optional(),
  language: z.string().min(2).optional(),
  redirectUri: z.string().url().optional(),
  webhookUrl: z.string().url().optional()
});

export const plaidLinkTokenCreateResultSchema = z.object({
  linkToken: z.string().min(1),
  expiration: z.string().optional(),
  requestId: z.string().optional(),
  environment: plaidEnvironmentSchema,
  products: z.array(plaidProductSchema),
  countryCodes: z.array(z.string().min(2))
});

export const plaidPublicTokenExchangeInputSchema = z.object({
  publicToken: z.string().min(1),
  ownerScope: z.enum(["user", "workspace", "project"]).optional(),
  ownerId: z.string().min(1).optional(),
  connectionId: z.string().min(1).optional(),
  connectionLabel: z.string().min(1).optional(),
  institutionId: z.string().min(1).optional(),
  institutionName: z.string().min(1).optional(),
  metadata: z.record(z.unknown()).optional().default({})
});

export const plaidAccountUpdateInputSchema = z.object({
  workflowEnabled: z.boolean()
});

export const plaidItemDisconnectInputSchema = z.object({
  removeFromPlaid: z.boolean().optional().default(true),
  deleteLocalData: z.boolean().optional().default(false)
});

export const plaidConnectionSchema = z.object({
  id: z.string(),
  ownerScope: z.enum(["user", "workspace", "project"]),
  ownerId: z.string(),
  label: z.string(),
  status: z.enum(["active", "disabled", "deleted"]),
  metadata: z.record(z.unknown()),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const plaidItemSchema = z.object({
  id: z.string(),
  connectionId: z.string(),
  plaidItemId: z.string(),
  institutionId: z.string().optional(),
  institutionName: z.string().optional(),
  accessTokenSecretId: z.string(),
  status: z.enum(["pending", "active", "login-required", "consent-expired", "error", "disconnected"]),
  availableProducts: z.array(plaidProductSchema),
  billedProducts: z.array(plaidProductSchema),
  consentExpiresAt: z.string().optional(),
  webhookUrl: z.string().url().optional(),
  lastWebhookAt: z.string().optional(),
  lastSuccessfulSyncAt: z.string().optional(),
  lastError: z.string().optional(),
  metadata: z.record(z.unknown()),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const plaidAccountSchema = z.object({
  id: z.string(),
  itemId: z.string(),
  plaidAccountId: z.string(),
  name: z.string(),
  officialName: z.string().optional(),
  mask: z.string().optional(),
  type: z.string(),
  subtype: z.string().optional(),
  isoCurrencyCode: z.string().optional(),
  unofficialCurrencyCode: z.string().optional(),
  status: z.enum(["active", "disabled", "deleted"]),
  workflowEnabled: z.boolean(),
  metadata: z.record(z.unknown()),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const plaidWebhookEventSchema = z.object({
  id: z.string(),
  plaidItemId: z.string().optional(),
  itemId: z.string().optional(),
  webhookType: z.string().optional(),
  webhookCode: z.string().optional(),
  bodySha256: z.string().regex(/^[a-f0-9]{64}$/),
  headers: z.record(z.string()),
  payload: z.record(z.unknown()),
  status: z.enum(["received", "verified", "rejected", "processed", "failed"]),
  rejectionReason: z.string().optional(),
  processedAt: z.string().optional(),
  createdAt: z.string()
});

export const plaidSyncCursorSchema = z.object({
  itemId: z.string(),
  cursor: z.string().optional(),
  status: z.enum(["never-synced", "syncing", "synced", "error"]),
  lastSyncedAt: z.string().optional(),
  lastError: z.string().optional(),
  updatedAt: z.string()
});

export const plaidTransactionSummarySchema = z.object({
  plaidTransactionId: z.string(),
  accountId: z.string(),
  amount: z.number(),
  isoCurrencyCode: z.string().optional(),
  unofficialCurrencyCode: z.string().optional(),
  date: z.string(),
  authorizedDate: z.string().optional(),
  name: z.string(),
  merchantName: z.string().optional(),
  category: z.array(z.string()).optional(),
  pending: z.boolean(),
  transactionType: z.string().optional()
});

export const plaidTransactionsUpdatedTriggerEventSchema = z.object({
  type: z.literal("plaid.transactions.updated"),
  itemId: z.string(),
  accountIds: z.array(z.string()),
  addedCount: z.number().int().nonnegative(),
  modifiedCount: z.number().int().nonnegative(),
  removedCount: z.number().int().nonnegative(),
  dateWindow: z.object({
    startDate: z.string().optional(),
    endDate: z.string().optional()
  }),
  sampleTransactions: z.array(plaidTransactionSummarySchema),
  createdAt: z.string()
});

export const plaidAccountsListOutputSchema = z.object({
  accounts: z.array(plaidAccountSchema)
});

export const plaidConnectionsListOutputSchema = z.object({
  connections: z.array(z.object({
    connection: plaidConnectionSchema,
    items: z.array(z.object({
      item: plaidItemSchema,
      accounts: z.array(plaidAccountSchema)
    }))
  }))
});

export const plaidPublicTokenExchangeResultSchema = z.object({
  connection: plaidConnectionSchema,
  item: plaidItemSchema,
  accounts: z.array(plaidAccountSchema),
  requestId: z.string().optional()
});

export const plaidItemDisconnectResultSchema = z.object({
  itemId: z.string(),
  removedFromPlaid: z.boolean(),
  localDataDeleted: z.boolean(),
  item: plaidItemSchema.optional()
});

export const plaidAccountBalanceSchema = z.object({
  accountId: z.string(),
  available: z.number().optional(),
  current: z.number().optional(),
  limit: z.number().optional(),
  isoCurrencyCode: z.string().optional(),
  unofficialCurrencyCode: z.string().optional(),
  checkedAt: z.string()
});

export const plaidAccountBalanceGetOutputSchema = z.object({
  balances: z.array(plaidAccountBalanceSchema)
});

export const plaidTransactionsSyncOutputSchema = z.object({
  itemId: z.string(),
  cursor: z.string().optional(),
  hasMore: z.boolean(),
  added: z.array(plaidTransactionSummarySchema),
  modified: z.array(plaidTransactionSummarySchema),
  removed: z.array(z.object({
    plaidTransactionId: z.string(),
    accountId: z.string().optional()
  }))
});

export const plaidTransactionsSearchOutputSchema = z.object({
  transactions: z.array(plaidTransactionSummarySchema),
  total: z.number().int().nonnegative(),
  truncated: z.boolean()
});

export const plaidItemStatusOutputSchema = z.object({
  items: z.array(z.object({
    itemId: z.string(),
    plaidItemId: z.string(),
    institutionName: z.string().optional(),
    status: plaidItemSchema.shape.status,
    accountCount: z.number().int().nonnegative(),
    lastWebhookAt: z.string().optional(),
    lastSuccessfulSyncAt: z.string().optional(),
    lastError: z.string().optional()
  }))
});

export const automationTriggerSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("manual"),
    config: z.record(z.never()).optional().default({})
  }),
  z.object({
    type: z.literal("schedule"),
    config: z.object({
      nextRunAt: z.string().optional(),
      lastTriggeredAt: z.string().optional(),
      intervalMs: z.number().positive().optional(),
      everyMinutes: z.number().positive().optional(),
      everyHours: z.number().positive().optional(),
      cadence: z.enum(["hourly", "daily", "weekdays", "weekly"]).optional(),
      time: z.string().optional(),
      timezone: z.string().optional()
    })
  }),
  z.object({
    type: z.literal("file-watch"),
    config: z.object({
      path: z.string().min(1),
      pattern: z.string().min(1).optional(),
      debounceMs: z.number().positive().optional()
    })
  }),
  z.object({
    type: z.literal("webhook"),
    config: z.object({
      path: z.string().min(1).optional(),
      secretId: z.string().min(1).optional(),
      method: z.literal("POST").optional()
    })
  })
]);

export const automationDefinitionInputSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1),
  description: z.string().optional(),
  status: z.enum(AUTOMATION_STATUSES).optional().default("disabled"),
  mode: z.enum(["workflow-run", "coordinator-run"]).optional().default("coordinator-run"),
  trigger: automationTriggerSchema.optional().default({
    type: "manual",
    config: {}
  }),
  workflowTemplateId: z.string().min(1).optional().default("provider-smoke"),
  request: z.string().min(1),
  worker: z
    .object({
      provider: z.enum(WORKER_PROVIDERS).optional(),
      model: z.string().min(1).optional()
    })
    .optional(),
  repoPath: z.string().min(1).optional().default(process.cwd()),
  verifierCommand: z.array(z.string()).min(1).optional().default(["node", "-e", "process.exit(0)"]),
  requestExternalWrite: z.boolean().optional().default(false),
  approvalPolicyClass: z.string().optional().default("read-only")
});

export const automationDefinitionSchema = automationDefinitionInputSchema.extend({
  id: z.string(),
  status: z.enum(AUTOMATION_STATUSES),
  version: z.number().int().positive(),
  workflowTemplateId: z.string(),
  repoPath: z.string(),
  verifierCommand: z.array(z.string()).min(1),
  requestExternalWrite: z.boolean(),
  approvalPolicyClass: z.string(),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const automationEventSchema = z.object({
  id: z.string(),
  automationId: z.string(),
  type: z.enum(["created", "updated", "enabled", "disabled", "paused", "triggered", "dry-run-preview", "schedule-skipped"]),
  message: z.string(),
  runId: z.string().optional(),
  metadata: z.record(z.unknown()),
  createdAt: z.string()
});

export const automationRunLinkSchema = z.object({
  id: z.string(),
  automationId: z.string(),
  runId: z.string(),
  triggerType: z.enum(AUTOMATION_TRIGGER_TYPES),
  triggerSource: z.enum(["manual", "system"]),
  createdAt: z.string()
});

export const automationPreviewSchema = z.object({
  automation: automationDefinitionSchema,
  wouldCreate: z.object({
    mode: z.enum(["workflow-run", "coordinator-run"]),
    workflowTemplateId: z.string(),
    request: z.string(),
    repoPath: z.string(),
    worker: z
      .object({
        provider: z.enum(WORKER_PROVIDERS).optional(),
        model: z.string().optional()
      })
      .optional(),
    verifierCommand: z.array(z.string()).min(1),
    requestExternalWrite: z.boolean()
  }),
  statusWarnings: z.array(z.string()),
  policyWarnings: z.array(z.string()),
  runHistoryCount: z.number().int().nonnegative()
});

export const automationDetailsSchema = z.object({
  automation: automationDefinitionSchema,
  events: z.array(automationEventSchema),
  runs: z.array(automationRunLinkSchema)
});

export const savedWorkflowInputSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().min(1),
  workflowKind: z.enum(["automation", "project"]).optional(),
  draft: z.record(z.unknown()),
  active: z.boolean().optional().default(false)
});

export const savedWorkflowSchema = savedWorkflowInputSchema.extend({
  id: z.string(),
  workflowKind: z.enum(["automation", "project"]),
  active: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const workflowRepairPolicySchema = z.object({
  maxAttempts: z.number().int().nonnegative(),
  repairStages: z.array(z.string()),
  retryOn: z.array(z.string())
});

export const workflowTemplateSchema = z.object({
  id: z.string(),
  version: z.string(),
  stages: z.array(z.string()).min(1),
  roles: z.array(z.string()).min(1),
  taskTemplates: z.array(workflowTaskTemplateSchema),
  agentProfiles: z.array(agentProfileSchema).optional(),
  repairPolicy: workflowRepairPolicySchema.optional(),
  allowedTools: z.array(z.string()),
  verifierConfig: z.record(z.unknown()),
  approvalRules: z.array(approvalRuleSchema)
});

export const workflowPrimitiveSchema = z.object({
  id: z.string(),
  label: z.string(),
  kind: z.enum(["trigger", "flow", "http", "data", "code", "storage", "notification", "agent", "approval", "tool", "connector", "documentation", "coordinator", "workflow"]),
  group: z.string(),
  description: z.string(),
  status: z.enum(["planned", "authoring", "runtime"]),
  toolAllowlist: z.array(z.string()),
  configuration: z.array(z.string()),
  settings: z.array(z.object({
    name: z.string(),
    label: z.string(),
    type: z.enum(["text", "textarea", "select", "number", "checkbox"]),
    required: z.boolean().optional(),
    defaultValue: z.union([z.string(), z.number(), z.boolean()]).optional(),
    options: z.array(z.object({
      value: z.string(),
      label: z.string()
    })).optional(),
    placeholder: z.string().optional(),
    hint: z.string().optional()
  })).optional(),
  outputContract: z.string(),
  riskLevel: z.enum(["low", "medium", "high", "critical"])
});

export const workflowTestNodeInputSchema = z.object({
  id: z.string().min(1),
  type: z.string().optional(),
  role: z.string().optional(),
  label: z.string().optional(),
  objective: z.string().optional(),
  provider: z.preprocess((value) => value === "" ? undefined : value, z.enum(WORKER_PROVIDERS).optional()),
  model: z.string().optional(),
  promptProfile: z.string().optional(),
  memory: z.string().optional(),
  tools: z.array(z.string()).or(z.string()).optional(),
  outputFormatter: z.string().optional(),
  config: z.record(z.unknown()).optional().default({})
}).passthrough();

export const workflowTestConnectorInputSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  label: z.string().optional(),
  route: z.string().optional(),
  status: z.string().optional(),
  payloadMapping: z.array(z.object({
    target: z.string().optional(),
    source: z.string().optional()
  })).optional()
}).passthrough();

export const workflowTestRunInputSchema = z.object({
  name: z.string().min(1).optional(),
  projectPath: z.string().min(1).optional(),
  initialInput: z.unknown().optional(),
  nodes: z.array(workflowTestNodeInputSchema).min(1),
  connectors: z.array(workflowTestConnectorInputSchema).optional()
});

export const workflowTestNodeResultSchema = z.object({
  nodeId: z.string(),
  label: z.string(),
  role: z.string(),
  status: z.enum(["pending", "running", "passed", "failed", "skipped"]),
  startedAt: z.string().optional(),
  completedAt: z.string().optional(),
  input: z.unknown().optional(),
  output: z.unknown().optional(),
  error: z.string().optional()
});

export const workflowTestRunResultSchema = z.object({
  id: z.string(),
  name: z.string(),
  workflowId: z.string().optional(),
  status: z.enum(["passed", "failed"]),
  startedAt: z.string(),
  completedAt: z.string(),
  nodes: z.array(workflowTestNodeResultSchema),
  queuedRunIds: z.array(z.string()),
  queuedRunDetails: z.array(z.record(z.unknown())).optional(),
  deferredGmailProcessedMarkers: z.array(z.record(z.unknown())).optional(),
  triggerContext: z.record(z.unknown()).optional(),
  warnings: z.array(z.string())
});

export const workflowBuilderAssistInputSchema = z.object({
  prompt: z.string().min(1),
  provider: z.enum(WORKER_PROVIDERS).optional(),
  model: z.string().min(1).optional(),
  currentDraft: z.record(z.unknown()).optional()
});

export const workflowBuilderAssistResultSchema = z.object({
  draft: z.record(z.unknown()),
  reply: z.string(),
  questions: z.array(z.string()),
  notes: z.array(z.string()),
  warnings: z.array(z.string())
});

export const createConversationSessionInputSchema = z.object({
  title: z.string().min(1).optional(),
  origin: z.enum(["dashboard", "api", "audio", "system"]).optional().default("dashboard"),
  conversationType: z.enum(["standard", "live-audio"]).optional(),
  projectPath: z.string().min(1).optional(),
  projectName: z.string().min(1).optional(),
  projectKind: z.enum(["standard", "research-corpus"]).optional(),
  audioProvider: z.string().min(1).optional(),
  audioModel: z.string().min(1).optional(),
  audioVoice: z.string().min(1).optional(),
  activeRunId: z.string().optional(),
  createInitialEvent: z.boolean().optional().default(true)
});

export const appendConversationEventInputSchema = z.object({
  source: z.enum(["user", "coordinator", "system", "audio"]).optional().default("user"),
  type: z.enum(["message", "status", "run-link", "guidance", "transcript", "pre-run-checklist", "attachment"]).optional().default("message"),
  content: z.string().min(1),
  runId: z.string().optional(),
  taskSessionId: z.string().optional(),
  metadata: z.record(z.unknown()).optional().default({})
});

export const updateConversationSessionInputSchema = z.object({
  title: z.string().min(1).optional(),
  status: z.enum(["active", "archived"]).optional(),
  conversationType: z.enum(["standard", "live-audio"]).nullable().optional(),
  projectPath: z.string().min(1).nullable().optional(),
  projectName: z.string().min(1).nullable().optional(),
  projectKind: z.enum(["standard", "research-corpus"]).nullable().optional(),
  audioProvider: z.string().min(1).nullable().optional(),
  audioModel: z.string().min(1).nullable().optional(),
  audioVoice: z.string().min(1).nullable().optional(),
  activeRunId: z.string().nullable().optional()
});

export const conversationSessionSchema = z.object({
  id: z.string(),
  title: z.string(),
  status: z.enum(["active", "archived"]),
  origin: z.enum(["dashboard", "api", "audio", "system"]),
  conversationType: z.enum(["standard", "live-audio"]).optional(),
  projectPath: z.string().optional(),
  projectName: z.string().optional(),
  projectKind: z.enum(["standard", "research-corpus"]).optional(),
  audioProvider: z.string().optional(),
  audioModel: z.string().optional(),
  audioVoice: z.string().optional(),
  activeRunId: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const projectContextDocumentSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  projectPath: z.string(),
  projectName: z.string().optional(),
  projectKind: z.enum(["standard", "research-corpus"]).optional(),
  title: z.string(),
  summary: z.string().optional(),
  documentType: z.enum(PROJECT_CONTEXT_DOCUMENT_TYPES),
  source: z.enum(PROJECT_CONTEXT_SOURCES),
  status: z.enum(PROJECT_CONTEXT_STATUSES),
  includeMode: z.enum(PROJECT_CONTEXT_INCLUDE_MODES),
  contentPath: z.string().optional(),
  originalPath: z.string().optional(),
  mimeType: z.string().optional(),
  previewType: z.enum(PROJECT_CONTEXT_PREVIEW_TYPES).optional(),
  sourceUri: z.string().optional(),
  conversationId: z.string().optional(),
  conversationEventId: z.string().optional(),
  runId: z.string().optional(),
  taskSessionId: z.string().optional(),
  knowledgeCollectionId: z.string().optional(),
  knowledgeDocumentId: z.string().optional(),
  tags: z.array(z.string()),
  metadata: z.record(z.unknown()),
  createdAt: z.string(),
  updatedAt: z.string(),
  archivedAt: z.string().optional()
});

export const createProjectContextDocumentInputSchema = z.object({
  projectPath: z.string().min(1),
  projectName: z.string().min(1).optional(),
  projectKind: z.enum(["standard", "research-corpus"]).optional(),
  title: z.string().min(1).max(200),
  summary: z.string().max(2000).optional(),
  documentType: z.enum(PROJECT_CONTEXT_DOCUMENT_TYPES).optional().default("note"),
  source: z.enum(PROJECT_CONTEXT_SOURCES).optional().default("user"),
  includeMode: z.enum(PROJECT_CONTEXT_INCLUDE_MODES).optional().default("retrieval"),
  content: z.string().max(2_000_000).optional(),
  originalPath: z.string().min(1).optional(),
  mimeType: z.string().min(1).optional(),
  previewType: z.enum(PROJECT_CONTEXT_PREVIEW_TYPES).optional().default("markdown"),
  sourceUri: z.string().min(1).optional(),
  conversationId: z.string().min(1).optional(),
  conversationEventId: z.string().min(1).optional(),
  runId: z.string().min(1).optional(),
  taskSessionId: z.string().min(1).optional(),
  tags: z.array(z.string().min(1)).optional().default([]),
  metadata: z.record(z.unknown()).optional().default({})
});

export const updateProjectContextDocumentInputSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  summary: z.string().max(2000).nullable().optional(),
  documentType: z.enum(PROJECT_CONTEXT_DOCUMENT_TYPES).optional(),
  includeMode: z.enum(PROJECT_CONTEXT_INCLUDE_MODES).optional(),
  status: z.enum(PROJECT_CONTEXT_STATUSES).optional(),
  content: z.string().max(2_000_000).nullable().optional(),
  mimeType: z.string().min(1).nullable().optional(),
  previewType: z.enum(PROJECT_CONTEXT_PREVIEW_TYPES).nullable().optional(),
  sourceUri: z.string().min(1).nullable().optional(),
  tags: z.array(z.string().min(1)).optional(),
  metadata: z.record(z.unknown()).optional()
});

export const projectContextDocumentWithContentSchema = z.object({
  document: projectContextDocumentSchema,
  content: z.string().optional()
});

export const projectContextListQuerySchema = z.object({
  projectPath: z.string().min(1),
  status: z.enum(PROJECT_CONTEXT_STATUSES).optional(),
  documentType: z.enum(PROJECT_CONTEXT_DOCUMENT_TYPES).optional(),
  includeArchived: z.boolean().optional(),
  query: z.string().min(1).optional(),
  limit: z.number().int().positive().max(200).optional()
});

export const conversationEventSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  source: z.enum(["user", "coordinator", "system", "audio"]),
  type: z.enum(["message", "status", "run-link", "guidance", "transcript", "pre-run-checklist", "attachment"]),
  content: z.string(),
  runId: z.string().optional(),
  taskSessionId: z.string().optional(),
  metadata: z.record(z.unknown()),
  createdAt: z.string()
});

export const aegisRuntimeStatusEventSchema = z.object({
  schemaVersion: z.literal("aegis.runtime-status.v1"),
  source: z.enum(["approval", "browser", "coordinator", "model", "runtime", "tool", "workflow"]),
  phase: z.string(),
  state: z.enum(["started", "completed", "failed", "blocked", "info"]),
  label: z.string(),
  detail: z.string().optional(),
  target: z.string().optional(),
  runId: z.string().optional(),
  taskSessionId: z.string().optional(),
  rawKind: z.string().optional()
});

export const conversationRuntimeEventSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  runId: z.string().optional(),
  taskSessionId: z.string().optional(),
  coordinatorTurnId: z.string().optional(),
  kind: z.string(),
  status: z.enum(["started", "completed", "failed", "blocked", "info"]),
  title: z.string(),
  summary: z.string(),
  payload: z.record(z.unknown()),
  createdAt: z.string()
});

export const conversationRuntimeEventRecordSchema = z.object({
  cursor: z.number().int().nonnegative(),
  event: conversationRuntimeEventSchema
});

export const conversationAttachmentSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  name: z.string(),
  mimeType: z.string().optional(),
  sizeBytes: z.number().int().nonnegative(),
  path: z.string(),
  contentPreview: z.string().optional(),
  createdAt: z.string()
});

export const createConversationAttachmentsInputSchema = z.object({
  files: z.array(
    z.object({
      name: z.string().min(1),
      mimeType: z.string().optional(),
      contentBase64: z.string().min(1)
    })
  ).min(1).max(8)
});

export const createMemoryRecordInputSchema = z.object({
  type: z
    .enum(["project", "user-preference", "agent-skill", "run-summary", "failure-fix", "decision", "guidance"])
    .optional()
    .default("project"),
  scope: z.enum(["global", "project", "run", "conversation", "agent"]).optional().default("project"),
  content: z.string().min(1),
  source: z.enum(["user", "coordinator", "system"]).optional().default("user"),
  confidence: z.number().min(0).max(1).optional().default(0.8),
  runId: z.string().optional(),
  conversationId: z.string().optional(),
  taskSessionId: z.string().optional(),
  tags: z.array(z.string()).optional().default([]),
  metadata: z.record(z.unknown()).optional().default({})
});

export const memoryRecordSchema = z.object({
  id: z.string(),
  type: z.enum(["project", "user-preference", "agent-skill", "run-summary", "failure-fix", "decision", "guidance"]),
  scope: z.enum(["global", "project", "run", "conversation", "agent"]),
  content: z.string(),
  source: z.enum(["user", "coordinator", "system"]),
  confidence: z.number().min(0).max(1),
  status: z.enum(["active", "archived"]),
  runId: z.string().optional(),
  conversationId: z.string().optional(),
  taskSessionId: z.string().optional(),
  tags: z.array(z.string()),
  metadata: z.record(z.unknown()),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const memoryCandidateSchema = z.object({
  id: z.string(),
  type: z.enum(["project", "user-preference", "agent-skill", "run-summary", "failure-fix", "decision", "guidance"]),
  scope: z.enum(["global", "project", "run", "conversation", "agent"]),
  content: z.string(),
  source: z.enum(["coordinator", "system"]),
  confidence: z.number().min(0).max(1),
  status: z.enum(["candidate", "promoted", "rejected"]),
  runId: z.string().optional(),
  conversationId: z.string().optional(),
  taskSessionId: z.string().optional(),
  evidenceEventIds: z.array(z.string()),
  tags: z.array(z.string()),
  metadata: z.record(z.unknown()),
  promotedMemoryId: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const conversationSummarySchema = z.object({
  conversationId: z.string(),
  generatedAt: z.string(),
  summary: z.string(),
  decisions: z.array(z.string()),
  preferenceSignals: z.array(z.string()),
  openQuestions: z.array(z.string()),
  memoryRecord: memoryRecordSchema,
  candidates: z.array(memoryCandidateSchema)
});

export const memoryReviewInputSchema = z.object({
  conversationId: z.string().optional(),
  runId: z.string().optional(),
  taskSessionId: z.string().optional(),
  archiveStale: z.boolean().optional().default(false)
});

export const memoryReviewRecommendationSchema = z.object({
  action: z.enum(["promote-candidate", "archive-memory", "keep-memory", "inspect-conflict"]),
  targetType: z.enum(["memory-record", "memory-candidate", "memory-group"]),
  targetId: z.string(),
  reason: z.string(),
  evidenceIds: z.array(z.string())
});

export const memoryReviewReportSchema = z.object({
  id: z.string(),
  generatedAt: z.string(),
  filters: z.object({
    conversationId: z.string().optional(),
    runId: z.string().optional(),
    taskSessionId: z.string().optional()
  }),
  candidateCount: z.number().int().nonnegative(),
  activeMemoryCount: z.number().int().nonnegative(),
  duplicateGroups: z.array(
    z.object({
      key: z.string(),
      memoryIds: z.array(z.string()),
      candidateIds: z.array(z.string())
    })
  ),
  conflictGroups: z.array(
    z.object({
      key: z.string(),
      memoryIds: z.array(z.string()),
      candidateIds: z.array(z.string()),
      reason: z.string()
    })
  ),
  staleMemoryIds: z.array(z.string()),
  recommendations: z.array(memoryReviewRecommendationSchema),
  archivedMemoryIds: z.array(z.string()),
  createdAt: z.string()
});

export const memoryContextPreviewSchema = z.object({
  generatedAt: z.string(),
  conversationId: z.string().optional(),
  runId: z.string().optional(),
  taskSessionId: z.string().optional(),
  includedMemory: z.array(memoryRecordSchema),
  candidateIds: z.array(z.string()),
  excludedMemoryIds: z.array(z.string()),
  rationale: z.array(z.string()),
  warnings: z.array(z.string()),
  estimatedTokens: z.number().int().nonnegative()
});

export const memoryMaintenanceInputSchema = z.object({
  conversationId: z.string().optional(),
  summarizeConversations: z.boolean().optional().default(true),
  archiveStale: z.boolean().optional().default(false),
  promoteHighConfidenceCandidates: z.boolean().optional().default(false)
});

export const memoryMaintenanceReportSchema = z.object({
  id: z.string(),
  generatedAt: z.string(),
  filters: z.object({
    conversationId: z.string().optional(),
    archiveStale: z.boolean(),
    summarizeConversations: z.boolean()
  }),
  conversationSummaries: z.array(conversationSummarySchema),
  memoryReview: memoryReviewReportSchema,
  promotedCandidateIds: z.array(z.string()),
  archivedMemoryIds: z.array(z.string()),
  warnings: z.array(z.string())
});

export const createAudioSessionInputSchema = z.object({
  conversationId: z.string().optional(),
  mode: z.enum(["realtime-audio", "transcription"]).optional().default("realtime-audio"),
  provider: z.string().min(1).optional().default("openai-realtime"),
  model: z.string().min(1).optional(),
  voice: z.string().optional()
});

export const appendAudioEventInputSchema = z.object({
  type: z.enum(["session-started", "transcription-requested", "input-transcript", "output-transcript", "status", "error"]).optional().default("status"),
  source: z.enum(["user", "coordinator", "system"]).optional().default("system"),
  content: z.string().min(1),
  metadata: z.record(z.unknown()).optional().default({})
});

export const audioTranscriptionInputSchema = z.object({
  audioPath: z.string().min(1).optional(),
  transcript: z.string().min(1).optional(),
  language: z.string().min(1).optional(),
  provider: z.string().min(1).optional(),
  metadata: z.record(z.unknown()).optional().default({})
});

export const audioSessionSchema = z.object({
  id: z.string(),
  conversationId: z.string().optional(),
  status: z.enum(["created", "active", "ended", "failed"]),
  mode: z.enum(["realtime-audio", "transcription"]),
  provider: z.string(),
  model: z.string().optional(),
  voice: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  endedAt: z.string().optional()
});

export const audioEventSchema = z.object({
  id: z.string(),
  audioSessionId: z.string(),
  type: z.enum(["session-started", "transcription-requested", "input-transcript", "output-transcript", "status", "error"]),
  source: z.enum(["user", "coordinator", "system"]),
  content: z.string(),
  metadata: z.record(z.unknown()),
  createdAt: z.string()
});

export const audioTranscriptionResultSchema = z.object({
  session: audioSessionSchema,
  requestEvent: audioEventSchema,
  transcriptEvent: audioEventSchema.optional(),
  status: z.enum(["recorded", "pending"]),
  provider: z.string(),
  model: z.string().optional(),
  audioPath: z.string().optional(),
  language: z.string().optional(),
  message: z.string()
});

export const audioSessionDetailsSchema = z.object({
  session: audioSessionSchema,
  events: z.array(audioEventSchema)
});

export const coordinatorProfileSchema = z.object({
  role: z.literal("coordinator"),
  provider: z.enum(WORKER_PROVIDERS).optional(),
  model: z.string().min(1).optional(),
  promptProfile: z.string(),
  skillIds: z.array(z.string()).optional(),
  delegationPolicy: z.literal("plan-and-delegate"),
  allowedSpecialistRoles: z.array(z.string()),
  approvalAuthority: z.literal("none"),
  escalationRules: z.array(z.string())
});

export const delegatedTaskSpecSchema = z.object({
  id: z.string(),
  title: z.string().default("Task"),
  role: z.string(),
  objective: z.string(),
  status: z.enum(COORDINATOR_TASK_QUEUE_STATUSES).default("pending"),
  dependencies: z.array(z.string()),
  filesAllowed: z.array(z.string()).default([]),
  instructions: z.string().default(""),
  definitionOfDone: z.array(z.string()).default([]),
  verification: z.array(z.string()).default([]),
  expectedArtifacts: z.array(z.string()),
  risks: z.array(z.string()),
  approvalPolicyClass: z.string().optional()
});

export const delegationPlanSchema = z.object({
  id: z.string(),
  runId: z.string(),
  coordinatorProfile: coordinatorProfileSchema,
  userRequest: z.string(),
  goalInterpretation: z.string(),
  tasks: z.array(delegatedTaskSpecSchema),
  risks: z.array(z.string()),
  approvalExpectations: z.array(approvalRuleSchema),
  status: z.enum(["planned", "in_progress", "completed", "failed"]),
  artifactPath: z.string(),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const createRunInputSchema = z.object({
  workflowTemplateId: z.string(),
  worker: z
    .object({
      provider: z.enum(WORKER_PROVIDERS).optional().default("codex"),
      model: z.string().min(1).optional()
    })
    .optional()
    .default({
      provider: "codex"
    }),
  goal: z.string().min(1),
  repoPath: z.string().min(1),
  verifier: z.object({
    command: z.array(z.string()).min(1)
  }),
  requestExternalWrite: z.boolean().optional().default(false)
});

export const createCoordinatorRunInputSchema = z.object({
  request: z.string().min(1),
  workflowTemplateId: z.string().optional(),
  worker: z
    .object({
      provider: z.enum(WORKER_PROVIDERS).optional().default("codex"),
      model: z.string().min(1).optional()
    })
    .optional()
    .default({
      provider: "codex"
    }),
  repoPath: z.string().min(1).optional(),
  verifier: z
    .object({
      command: z.array(z.string()).min(1)
    })
    .optional()
    .default({
      command: ["node", "-e", "process.exit(0)"]
    }),
  requestExternalWrite: z.boolean().optional().default(false),
  autoApplyRepoWrite: z.boolean().optional().default(false),
  metadata: z.record(z.unknown()).optional()
});

export const coordinatorMessageInputSchema = z.object({
  content: z.string().min(1),
  source: z.enum(["user", "audio"]).optional().default("user"),
  eventType: z.enum(["message", "guidance"]).optional().default("message"),
  permissionOverride: z.enum(["default", "auto", "full"]).optional().default("default"),
  targetTaskSessionId: z.string().optional(),
  targetRole: z.string().optional(),
  workflowTemplateId: z.string().optional(),
  worker: z
    .object({
      provider: z.enum(WORKER_PROVIDERS).optional().default("codex"),
      model: z.string().min(1).optional()
    })
    .optional(),
  repoPath: z.string().min(1).optional(),
  verifier: z
    .object({
      command: z.array(z.string()).min(1)
    })
    .optional(),
  requestExternalWrite: z.boolean().optional().default(false),
  createRun: z.boolean().optional(),
  attachmentIds: z.array(z.string()).optional().default([]),
  researchContext: z
    .object({
      sourceAction: z.enum(["chat-with-sources", "process-selected-sources"]).optional(),
      userRequest: z.string().optional(),
      selectedSourceCount: z.number().int().nonnegative().optional(),
      queuedSourceCount: z.number().int().nonnegative().optional(),
      processedArtifactCount: z.number().int().nonnegative().optional(),
      sources: z.array(z.object({
        id: z.string().optional(),
        type: z.enum(["url", "file"]),
        title: z.string().optional(),
        url: z.string().optional(),
        name: z.string().optional(),
        mimeType: z.string().optional(),
        size: z.number().nonnegative().optional(),
        attachmentId: z.string().optional(),
        attachmentPath: z.string().optional(),
        processingRunId: z.string().optional(),
        processedRunId: z.string().optional()
      })).optional()
    })
    .optional()
});

export const saveResearchNoteInputSchema = z.object({
  title: z.string().min(1).max(160).optional(),
  content: z.string().min(1),
  conversationId: z.string().optional(),
  sourceEventId: z.string().optional()
});

export const researchNoteSchema = z.object({
  runId: z.string(),
  path: z.string(),
  title: z.string(),
  content: z.string()
});

export const createResearchAssetInputSchema = z.object({
  type: z.enum(["brief", "pdf-brief", "qa-sheet", "study-guide", "slide-outline", "infographic", "draft-article"]),
  request: z.string().min(1).max(2000).optional()
});

export const saveConversationResearchAssetInputSchema = z.object({
  title: z.string().min(1).max(200),
  path: z.string().min(1).max(300),
  previewType: z.string().min(1).max(40).optional().default("markdown"),
  type: z.enum(["brief", "pdf-brief", "qa-sheet", "study-guide", "slide-outline", "infographic", "draft-article"]),
  content: z.string().min(1).max(1_000_000)
});

export const researchAssetSchema = z.object({
  runId: z.string(),
  path: z.string(),
  title: z.string(),
  type: z.enum(["brief", "pdf-brief", "qa-sheet", "study-guide", "slide-outline", "infographic", "draft-article"]),
  content: z.string()
});

export const researchSourceLocationSchema = z.object({
  pageNumber: z.number().int().positive().optional(),
  slideNumber: z.number().int().positive().optional(),
  sheetName: z.string().min(1).optional(),
  range: z.string().min(1).optional(),
  section: z.string().min(1).optional(),
  blockIndex: z.number().int().nonnegative().optional(),
  imageIndex: z.number().int().nonnegative().optional(),
  coordinates: z.object({
    x: z.number(),
    y: z.number(),
    width: z.number().nonnegative(),
    height: z.number().nonnegative(),
    unit: z.enum(["px", "pt", "percent"])
  }).optional()
});

export const researchCitationTargetSchema = z.object({
  id: z.string(),
  kind: z.enum(RESEARCH_CITATION_TARGET_KINDS),
  sourceId: z.string(),
  parentSourceId: z.string().optional(),
  label: z.string(),
  uri: z.string().optional(),
  path: z.string().optional(),
  artifactPath: z.string().optional(),
  location: researchSourceLocationSchema.optional(),
  metadata: z.record(z.unknown()).optional().default({})
});

export const researchTextBlockSchema = z.object({
  id: z.string(),
  sourceId: z.string(),
  kind: z.enum(RESEARCH_CONTENT_BLOCK_KINDS),
  text: z.string(),
  location: researchSourceLocationSchema.optional(),
  citationTargetId: z.string(),
  metadata: z.record(z.unknown()).optional().default({})
});

export const researchTableBlockSchema = z.object({
  id: z.string(),
  sourceId: z.string(),
  label: z.string().optional(),
  columns: z.array(z.string()),
  rows: z.array(z.array(z.string())),
  location: researchSourceLocationSchema.optional(),
  citationTargetId: z.string(),
  metadata: z.record(z.unknown()).optional().default({})
});

export const researchVisualEvidenceSchema = z.object({
  id: z.string(),
  sourceId: z.string(),
  parentSourceId: z.string().optional(),
  kind: z.enum(RESEARCH_VISUAL_KINDS),
  relevance: z.enum(RESEARCH_VISUAL_RELEVANCE),
  relevanceScore: z.number().min(0).max(1),
  label: z.string().optional(),
  summary: z.string().optional(),
  imageUri: z.string().optional(),
  artifactPath: z.string().optional(),
  mimeType: z.string().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  altText: z.string().optional(),
  caption: z.string().optional(),
  nearbyText: z.string().optional(),
  location: researchSourceLocationSchema.optional(),
  citationTargetId: z.string(),
  metadata: z.record(z.unknown()).optional().default({})
});

export const researchSourceBundleSchema = z.object({
  version: z.literal("1.0"),
  id: z.string(),
  projectId: z.string().optional(),
  conversationId: z.string().optional(),
  runId: z.string().optional(),
  source: z.object({
    id: z.string(),
    kind: z.enum(RESEARCH_SOURCE_KINDS),
    title: z.string().optional(),
    uri: z.string().optional(),
    path: z.string().optional(),
    mimeType: z.string().optional(),
    sizeBytes: z.number().int().nonnegative().optional(),
    checksum: z.string().optional()
  }),
  textBlocks: z.array(researchTextBlockSchema).default([]),
  tables: z.array(researchTableBlockSchema).default([]),
  visuals: z.array(researchVisualEvidenceSchema).default([]),
  citationTargets: z.array(researchCitationTargetSchema).default([]),
  metadata: z.record(z.unknown()).optional().default({}),
  createdAt: z.string(),
  updatedAt: z.string().optional()
});

export const preRunChecklistSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  request: z.string(),
  workflowTemplateId: z.string(),
  provider: z.enum(WORKER_PROVIDERS),
  model: z.string().optional(),
  repoPath: z.string(),
  verifierCommand: z.array(z.string()),
  requestExternalWrite: z.boolean(),
  specialistRoles: z.array(z.string()),
  expectedTaskCount: z.number().int().nonnegative(),
  approvalExpectations: z.array(approvalRuleSchema),
  checklistItems: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      status: z.enum(["ready", "needs-input", "requires-approval", "blocked"]),
      detail: z.string()
    })
  ),
  canQueue: z.boolean(),
  summary: z.string(),
  createdAt: z.string()
});

export const addTaskGuidanceInputSchema = z.object({
  instruction: z.string().min(1),
  source: z.enum(STEERING_EVENT_SOURCES).optional().default("user")
});

export const runRecordSchema = z.object({
  id: z.string(),
  workflowTemplateId: z.string(),
  workerProvider: z.enum(WORKER_PROVIDERS),
  workerModel: z.string().optional(),
  status: z.enum(RUN_STATUSES),
  currentStage: z.enum(RUN_STAGES),
  goal: z.string(),
  workspacePath: z.string(),
  repoPath: z.string(),
  verifierCommand: z.array(z.string()).min(1),
  requestExternalWrite: z.boolean(),
  modelRoutingDecision: modelRoutingDecisionSchema.optional(),
  repairCount: z.number().int().nonnegative(),
  displayName: z.string(),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const taskBudgetSchema = z.object({
  tokens: z.number().int().nonnegative().optional().default(0),
  milliseconds: z.number().int().nonnegative().optional().default(0)
});

export const taskVerifierConfigSchema = z
  .object({
    type: z.string().optional(),
    command: z.array(z.string()).min(1).optional()
  })
  .catchall(z.unknown());

export const taskEscalationRuleSchema = z
  .object({
    condition: z.string(),
    action: z.string(),
    targetRole: z.string().optional()
  })
  .catchall(z.unknown());

export const modelTokenUsageSchema = z.object({
  inputTokens: z.number().int().nonnegative().optional(),
  outputTokens: z.number().int().nonnegative().optional(),
  cachedInputTokens: z.number().int().nonnegative().optional(),
  totalTokens: z.number().int().nonnegative().optional()
});

export const modelSessionEvidenceSchema = z.object({
  provider: z.enum(WORKER_PROVIDERS),
  model: z.string(),
  promptKind: z.string(),
  runId: z.string(),
  taskId: z.string(),
  taskSessionId: z.string().optional(),
  providerSessionId: z.string().optional(),
  hostSessionArtifactPath: z.string().optional(),
  importedSessionArtifactRef: z.string().optional(),
  usage: modelTokenUsageSchema.optional(),
  startedAt: z.string(),
  completedAt: z.string().optional(),
  completionReason: z.string().optional(),
  status: z.enum(["completed", "completed-with-cleanup-warning", "failed"]),
  contextPacketId: z.string().optional(),
  contextPacketSha256: z.string().regex(/^[a-f0-9]{64}$/).optional()
});

export const modelCallRecordSchema = z.object({
  provider: z.enum(WORKER_PROVIDERS),
  model: z.string(),
  status: z.enum(["completed", "completed-with-cleanup-warning", "failed"]),
  summary: z.string(),
  promptKind: z.string(),
  promptProfile: z.enum(["balanced", "critic", "force"]),
  skillIds: z.array(z.string()).optional(),
  warnings: z.array(z.string()).optional(),
  timestamp: z.string(),
  durationMs: z.number().int().nonnegative().optional(),
  promptHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  responseHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  routingPolicyId: z.string().optional(),
  routingRationale: z.array(z.string()).optional(),
  routingWarnings: z.array(z.string()).optional(),
  contextPacketId: z.string().optional(),
  contextPacketSha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  sessionEvidence: modelSessionEvidenceSchema.optional()
});

export const toolUseRecordSchema = z.object({
  tool: z.string(),
  actionType: z.string(),
  target: z.string(),
  status: z.enum(["completed", "failed", "blocked"]),
  detail: z.string(),
  timestamp: z.string()
});

export const taskOutputSchema = z
  .object({
    summary: z.string(),
    artifacts: z.array(z.string()),
    findings: z.array(z.string()),
    activeSkillIds: z.array(z.string()).optional(),
    modelCalls: z.array(modelCallRecordSchema),
    toolUses: z.array(toolUseRecordSchema)
  })
  .catchall(z.unknown());

export const browserQaViewportSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  deviceScaleFactor: z.number().positive().optional(),
  isMobile: z.boolean().optional(),
  label: z.string().optional()
});

export const browserQaEvidenceArtifactSchema = z.object({
  path: z.string(),
  kind: z.enum(["screenshot", "dom-snapshot", "accessibility-tree", "console-log", "network-log", "trace", "report", "other"]),
  viewport: browserQaViewportSchema.optional(),
  description: z.string().optional(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/).optional()
});

export const browserQaFindingSchema = z.object({
  id: z.string(),
  severity: z.enum(["low", "medium", "high", "critical"]),
  category: z.enum(["layout", "accessibility", "console", "network", "interaction", "visual", "performance"]),
  summary: z.string(),
  detail: z.string(),
  targetUrl: z.string().optional(),
  viewport: browserQaViewportSchema.optional(),
  selector: z.string().optional(),
  coordinates: z
    .object({
      x: z.number(),
      y: z.number(),
      width: z.number().optional(),
      height: z.number().optional()
    })
    .optional(),
  evidenceArtifacts: z.array(z.string()).default([]),
  recommendation: z.string().optional()
});

export const browserQaReportSchema = z.object({
  version: z.literal("1.0"),
  targetUrl: z.string(),
  testGoal: z.string(),
  status: z.enum(["passed", "failed", "blocked"]),
  viewports: z.array(browserQaViewportSchema),
  evidence: z.array(browserQaEvidenceArtifactSchema),
  findings: z.array(browserQaFindingSchema),
  nextActions: z.array(z.string()).default([]),
  summary: z.string(),
  createdAt: z.string()
});

export const codeQaEvidenceArtifactSchema = z.object({
  path: z.string(),
  kind: z.enum(["command-output", "source-file", "dependency-manifest", "config", "report", "trace", "other"]),
  description: z.string().optional(),
  command: z.array(z.string()).optional(),
  exitCode: z.number().int().nullable().optional(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/).optional()
});

export const codeQaFindingSchema = z.object({
  id: z.string(),
  severity: z.enum(["info", "low", "medium", "high", "critical"]),
  category: z.enum([
    "owasp",
    "cwe",
    "dependency",
    "secret",
    "auth",
    "input-validation",
    "crypto",
    "configuration",
    "lint",
    "type-safety",
    "complexity",
    "duplication",
    "maintainability",
    "test-coverage",
    "other"
  ]),
  ruleId: z.string().optional(),
  standard: z.enum(["OWASP", "CWE", "lint", "typecheck", "dependency-audit", "maintainability", "best-practice", "other"]).optional(),
  summary: z.string(),
  detail: z.string(),
  file: z.string().optional(),
  line: z.number().int().positive().optional(),
  symbol: z.string().optional(),
  evidenceArtifacts: z.array(z.string()).default([]),
  recommendation: z.string(),
  confidence: z.number().min(0).max(1)
});

export const codeQaReportSchema = z.object({
  version: z.literal("1.0"),
  testGoal: z.string(),
  status: z.enum(["passed", "failed", "blocked"]),
  summary: z.string(),
  evidence: z.array(codeQaEvidenceArtifactSchema),
  findings: z.array(codeQaFindingSchema),
  createdAt: z.string()
});

export const codeQaRoleHandoffSchema = z.object({
  version: z.literal("1.0"),
  sourceRole: z.string(),
  targetRole: z.enum(["security-reviewer", "dependency-risk-reviewer", "code-quality-reviewer"]),
  testGoal: z.string(),
  summary: z.string(),
  focusAreas: z.array(z.string()),
  evidenceArtifacts: z.array(z.string()),
  findingIds: z.array(z.string()),
  recommendedNextActions: z.array(z.string()),
  createdAt: z.string()
});

export const taskContractSchema = z.object({
  id: z.string(),
  runId: z.string(),
  role: z.string(),
  objective: z.string(),
  inputs: z.record(z.unknown()),
  expectedOutputs: z.array(z.string()),
  toolAllowlist: z.array(z.string()),
  budget: taskBudgetSchema,
  verifier: taskVerifierConfigSchema,
  stopConditions: z.array(z.string()),
  escalationRules: z.array(taskEscalationRuleSchema),
  status: z.enum(TASK_STATUSES),
  output: taskOutputSchema.optional(),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const taskSessionSchema = z.object({
  id: z.string(),
  runId: z.string(),
  taskId: z.string().optional(),
  delegatedTaskId: z.string().optional(),
  parentSessionId: z.string().optional(),
  role: z.string(),
  status: z.enum(TASK_SESSION_STATUSES),
  objective: z.string(),
  agentProfile: agentProfileSchema.optional(),
  dependencySessionIds: z.array(z.string()),
  expectedArtifactPaths: z.array(z.string()),
  dispatchReason: z.enum(["delegation-plan", "follow-up", "repair", "direct-task"]),
  attempt: z.number().int().positive(),
  summary: z.string().optional(),
  artifactPaths: z.array(z.string()),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const contextPacketSchema = z.object({
  id: z.string(),
  version: z.literal("1.0"),
  scope: z.enum(["task-session", "coordinator-turn"]),
  runId: z.string(),
  taskSessionId: z.string().optional(),
  taskId: z.string().optional(),
  conversationId: z.string().optional(),
  role: z.string(),
  generatedAt: z.string(),
  source: z.object({
    kind: z.enum(["task-session-start", "coordinator-turn"]),
    traceEventIds: z.array(z.string()),
    conversationEventId: z.string().optional()
  }),
  context: z.object({
    memoryRecordIds: z.array(z.string()),
    conversationEventIds: z.array(z.string()),
    steeringEventIds: z.array(z.string()),
    dependencySessionIds: z.array(z.string()),
    dependencyStatuses: z.array(
      z.object({
        id: z.string(),
        role: z.string(),
        status: z.enum(TASK_SESSION_STATUSES)
      })
    ),
    artifactRefs: z.array(
      z.object({
        path: z.string(),
        source: z.enum(["dependency", "expected", "produced"])
      })
    ),
    blockers: z.array(z.string()).optional(),
    activeRunId: z.string().optional()
  }),
  execution: z.object({
    task: z.object({
      id: z.string(),
      role: z.string(),
      objective: z.string(),
      inputs: z.record(z.unknown()),
      expectedOutputs: z.array(z.string()),
      toolAllowlist: z.array(z.string()),
      verifier: taskVerifierConfigSchema
    }).optional(),
    agentProfile: agentProfileSchema.optional(),
    coordinatorProfile: coordinatorProfileSchema.optional(),
    coordinatorAction: z.enum(["chat", "clarification", "plan", "queued-run", "status-report", "guidance", "automation"]).optional(),
    routingPolicyId: z.string().optional(),
    workerProvider: z.enum(WORKER_PROVIDERS).optional(),
    workerModel: z.string().optional()
  }),
  hashes: z.object({
    packetSha256: z.string().regex(/^[a-f0-9]{64}$/),
    modelCallHashes: z
      .array(
        z.object({
          taskId: z.string().optional(),
          promptKind: z.string(),
          provider: z.enum(WORKER_PROVIDERS),
          model: z.string(),
          status: z.enum(["completed", "completed-with-cleanup-warning", "failed"]),
          skillIds: z.array(z.string()).optional(),
          promptHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
          responseHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
          timestamp: z.string()
        })
      )
      .optional()
  })
});

export const steeringEventSchema = z.object({
  id: z.string(),
  runId: z.string(),
  taskSessionId: z.string(),
  source: z.enum(STEERING_EVENT_SOURCES),
  instruction: z.string(),
  consumed: z.boolean(),
  consumedAt: z.string().optional(),
  createdAt: z.string()
});

export const coordinatorReportSchema = z.object({
  id: z.string(),
  runId: z.string(),
  summary: z.string(),
  blockers: z.array(z.string()),
  completedTaskSessionIds: z.array(z.string()),
  openQuestions: z.array(z.string()),
  recommendedNextAction: z.string(),
  createdAt: z.string()
});

export const stageJobPayloadSchema = z
  .object({
    reason: z.string().optional(),
    error: z.string().optional(),
    jobId: z.string().optional(),
    approvalId: z.string().optional(),
    actionType: z.string().optional(),
    actionClass: z.enum(POLICY_ACTION_CLASSES).optional(),
    delayMs: z.number().nonnegative().optional(),
    stage: z.enum(RUN_STAGES).optional()
  })
  .catchall(z.unknown());

export const jobRecordSchema = z.object({
  id: z.string(),
  runId: z.string(),
  kind: z.literal("stage"),
  queue: z.string(),
  stage: z.enum(RUN_STAGES),
  payload: stageJobPayloadSchema,
  status: z.enum(JOB_STATUSES),
  attempts: z.number().int().nonnegative(),
  maxAttempts: z.number().int().positive(),
  retryBackoffMs: z.number().int().nonnegative(),
  availableAt: z.string(),
  lastError: z.string().optional(),
  blockReason: z.string().optional(),
  supersededByJobId: z.string().optional(),
  claimedBy: z.string().optional(),
  claimedAt: z.string().optional(),
  leaseExpiresAt: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const tracePayloadSchema = z
  .object({
    reason: z.string().optional(),
    error: z.string().optional(),
    stage: z.enum(RUN_STAGES).optional(),
    jobId: z.string().optional(),
    taskId: z.string().optional(),
    taskSessionId: z.string().optional(),
    approvalId: z.string().optional(),
    actionType: z.string().optional(),
    actionClass: z.string().optional(),
    policyClass: z.string().optional(),
    toolId: z.string().optional(),
    tool: z.string().optional(),
    target: z.string().optional(),
    path: z.string().optional(),
    provider: z.enum(WORKER_PROVIDERS).optional(),
    model: z.string().optional(),
    promptKind: z.string().optional(),
    promptProfile: z.enum(["balanced", "critic", "force"]).optional(),
    durationMs: z.number().nonnegative().optional(),
    summary: z.string().optional(),
    promptHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    responseHash: z.string().regex(/^[a-f0-9]{64}$/).optional()
  })
  .catchall(z.unknown());

export const traceEventSchema = z.object({
  id: z.string(),
  runId: z.string(),
  taskId: z.string().optional(),
  type: z.string(),
  actor: z.string(),
  payload: tracePayloadSchema,
  timestamp: z.string()
});

export const repoWriteScopeMetadataSchema = z.object({
  workflowTemplateId: z.string(),
  mode: z.enum(["standard", "self-development"]),
  baseGitCommit: z.string().optional(),
  baseGitTree: z.string().optional(),
  allowedPathRules: z.array(z.string()),
  blockedPathRules: z.array(z.string()),
  requiredCommands: z.array(z.string()),
  rollbackNotes: z.array(z.string()),
  riskLabels: z.array(z.string()),
  files: z.array(
    z.object({
      path: z.string(),
      allowed: z.boolean(),
      blocked: z.boolean(),
      riskLabels: z.array(z.string())
    })
  )
});

export const externalWriteApprovalEvidenceSchema = z.object({
  evidenceKind: z.literal("external-write-artifact"),
  evidenceVersion: z.literal("1.0"),
  requestedArtifact: z.string(),
  scope: z.string(),
  policy: z.record(z.unknown()).optional()
});

export const repoWritePatchBundleApprovalEvidenceSchema = z.object({
  evidenceKind: z.literal("repo-write-patch-bundle"),
  evidenceVersion: z.literal("1.0"),
  requestedArtifact: z.string(),
  patchBundleArtifact: z.string(),
  patchArtifact: z.string(),
  scopeReportArtifact: z.string(),
  validationArtifact: z.string().optional(),
  inspectionArtifact: z.string().optional(),
  patchBundleHash: z.string(),
  scopeMetadata: repoWriteScopeMetadataSchema,
  riskLabels: z.array(z.string()),
  fileCount: z.number().int().nonnegative(),
  contentBytes: z.number().int().nonnegative(),
  files: z.array(
    z.object({
      path: z.string(),
      beforeSha256: z.string(),
      afterSha256: z.string(),
      operation: z.enum(["create", "modify"])
    })
  ),
  scope: z.string(),
  policy: z.record(z.unknown()).optional()
});

export const genericApprovalEvidenceSchema = z
  .object({
    evidenceKind: z.literal("generic").optional(),
    evidenceVersion: z.literal("1.0").optional()
  })
  .catchall(z.unknown());

export const approvalEvidenceSchema = z.union([
  repoWritePatchBundleApprovalEvidenceSchema,
  externalWriteApprovalEvidenceSchema,
  genericApprovalEvidenceSchema
]);

export const approvalCheckpointSchema = z.object({
  id: z.string(),
  runId: z.string(),
  actionType: z.string(),
  actionClass: z.enum(POLICY_ACTION_CLASSES),
  riskLevel: z.enum(POLICY_RISK_LEVELS),
  reason: z.string(),
  evidence: approvalEvidenceSchema,
  policyDecision: z.lazy(() => policyDecisionSchema),
  status: z.enum(APPROVAL_STATUSES),
  reviewerDecision: z.string().optional(),
  timestamps: z.record(z.string())
});

export const evaluationResultSchema = z.object({
  id: z.string(),
  runId: z.string(),
  taskId: z.string().optional(),
  evaluatorType: z.string(),
  status: z.enum(EVALUATION_STATUSES),
  findings: z.array(z.string()),
  artifacts: z.array(z.string()),
  timestamp: z.string()
});

export const policyDecisionSchema = z.object({
  actionClass: z.enum(POLICY_ACTION_CLASSES),
  actionType: z.string(),
  domain: z.enum(POLICY_DOMAINS),
  riskLevel: z.enum(POLICY_RISK_LEVELS),
  requiresApproval: z.boolean(),
  auditRequired: z.boolean(),
  implemented: z.boolean(),
  allowed: z.boolean(),
  reason: z.string()
});

const jobStatusCountsSchema = z.record(z.enum(JOB_STATUSES), z.number().int().nonnegative());

export const runSummarySchema = z.object({
  queueCounts: jobStatusCountsSchema,
  activeJob: z
    .object({
      id: z.string(),
      stage: z.enum(RUN_STAGES),
      status: z.enum(JOB_STATUSES),
      attempts: z.number().int().nonnegative()
    })
    .optional(),
  blockedReason: z.string().optional(),
  nextRunnableAt: z.string().optional(),
  pendingApprovalCount: z.number().int().nonnegative(),
  lastFailure: z
    .object({
      source: z.enum(["job", "run", "task", "verifier"]),
      reason: z.string(),
      timestamp: z.string().optional()
    })
    .optional(),
  latestModelCall: z
    .object({
      provider: z.enum(WORKER_PROVIDERS),
      model: z.string(),
      status: z.enum(["running", "completed", "failed"]),
      promptKind: z.string(),
      taskId: z.string().optional(),
      timestamp: z.string(),
      durationMs: z.number().optional(),
      summary: z.string().optional(),
      error: z.string().optional()
    })
    .optional(),
  currentCheckpoint: z.enum(["approval", "paused", "running", "completed", "failed", "canceled", "queued"]),
  invariantWarnings: z.array(z.string())
});

export const coordinatorMessageContextSchema = z.object({
  conversationId: z.string(),
  conversationEvents: z.array(conversationEventSchema),
  recentEvents: z.array(conversationEventSchema),
  relevantMemory: z.array(memoryRecordSchema),
  requestedRepoPath: z.string().optional(),
  activeRun: runRecordSchema.optional(),
  blockers: z.array(z.string())
});

export const coordinatorIntentSchema = z.object({
  type: z.enum(["chat", "clarify", "plan", "execute-small", "execute-workflow", "status", "steer"]),
  summary: z.string(),
  response: z.string(),
  workflowTemplateId: z.string().optional(),
  executionMode: z.enum(["single-agent-coding", "single-agent-analysis", "workflow"]).optional(),
  requiresConfirmation: z.boolean(),
  confidence: z.number().min(0).max(1),
  rationale: z.string()
});

export const coordinatorReferenceSetSchema = z.object({
  conversationEventIds: z.array(z.string()).default([]),
  runIds: z.array(z.string()).default([]),
  taskSessionIds: z.array(z.string()).default([]),
  approvalIds: z.array(z.string()).default([]),
  artifactPaths: z.array(z.string()).default([]),
  conversationArtifactPaths: z.array(z.string()).default([]),
  memoryRecordIds: z.array(z.string()).default([]),
  profileIds: z.array(z.string()).default([]),
  capabilityIds: z.array(z.string()).default([]),
  planIds: z.array(z.string()).default([])
});

export const coordinatorToolCallSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(["read", "action"]),
  arguments: z.record(z.unknown()).default({}),
  reason: z.string(),
  references: coordinatorReferenceSetSchema.optional(),
  createdAt: z.string().optional()
});

export const coordinatorToolResultSchema = z.object({
  id: z.string(),
  callId: z.string(),
  name: z.string(),
  status: z.enum(["completed", "failed", "blocked"]),
  summary: z.string(),
  content: z.unknown().optional(),
  error: z.string().optional(),
  references: coordinatorReferenceSetSchema.optional(),
  createdAt: z.string().optional()
});

const coordinatorActionBaseSchema = z.object({
  id: z.string().optional(),
  summary: z.string(),
  rationale: z.string(),
  references: coordinatorReferenceSetSchema.optional()
});

const coordinatorGitPreconditionsSchema = z.object({
  preconditionPlanHash: z.string().optional(),
  preconditionStatusHash: z.string().optional(),
  preconditionDiffHash: z.string().optional()
});

const coordinatorPlannedGitActionSchema = z.discriminatedUnion("type", [
  coordinatorGitPreconditionsSchema.extend({
    type: z.literal("git-clone"),
    url: z.string().min(1),
    branch: z.string().optional()
  }),
  coordinatorGitPreconditionsSchema.extend({
    type: z.literal("git-init"),
    initialBranch: z.string().optional()
  }),
  coordinatorGitPreconditionsSchema.extend({
    type: z.literal("git-remote-add"),
    remote: z.string().min(1),
    url: z.string().min(1)
  }),
  coordinatorGitPreconditionsSchema.extend({
    type: z.literal("git-commit"),
    message: z.string().optional(),
    paths: z.array(z.string()).default([]),
    includeAll: z.boolean().default(false)
  }),
  coordinatorGitPreconditionsSchema.extend({
    type: z.literal("git-push"),
    remote: z.string().optional(),
    branch: z.string().optional(),
    setUpstream: z.boolean().default(false)
  }),
  coordinatorGitPreconditionsSchema.extend({
    type: z.literal("git-branch"),
    branch: z.string().min(1),
    mode: z.enum(["create", "checkout", "create-or-checkout", "rename-current"]).default("create"),
    startPoint: z.string().optional()
  }),
  coordinatorGitPreconditionsSchema.extend({
    type: z.literal("git-pr-create"),
    remote: z.string().optional(),
    base: z.string().optional(),
    head: z.string().optional(),
    title: z.string().optional(),
    body: z.string().optional(),
    draft: z.boolean().default(false)
  })
]);

export const coordinatorPlanStepSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  objective: z.string().min(1),
  status: z.enum(COORDINATOR_TASK_QUEUE_STATUSES).default("pending"),
  role: z.string().optional(),
  workflowTemplateId: z.string().optional(),
  filesAllowed: z.array(z.string()).default([]),
  instructions: z.string().optional(),
  definitionOfDone: z.array(z.string()).default([]),
  verification: z.array(z.string()).default([]),
  expectedArtifacts: z.array(z.string()).default([]),
  dependencies: z.array(z.string()).default([]),
  notes: z.array(z.string()).default([]),
  runId: z.string().optional(),
  taskSessionId: z.string().optional()
});

export const coordinatorPlanRecordSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  sourceEventId: z.string().optional(),
  title: z.string(),
  goal: z.string(),
  summary: z.string(),
  status: z.enum(["draft", "ready", "executing", "superseded", "completed", "blocked"]),
  steps: z.array(coordinatorPlanStepSchema),
  assumptions: z.array(z.string()).default([]),
  risks: z.array(z.string()).default([]),
  notes: z.array(z.string()).default([]),
  references: coordinatorReferenceSetSchema.default({}),
  supersedesPlanId: z.string().optional(),
  runIds: z.array(z.string()).default([]),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const coordinatorDesignDocRecordSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  sourceEventId: z.string().optional(),
  title: z.string(),
  summary: z.string(),
  content: z.string(),
  status: z.enum(["draft", "accepted", "superseded", "archived"]),
  decisions: z.array(z.string()).default([]),
  openQuestions: z.array(z.string()).default([]),
  notes: z.array(z.string()).default([]),
  references: coordinatorReferenceSetSchema.default({}),
  supersedesDesignDocId: z.string().optional(),
  supersededByDesignDocId: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const coordinatorExecutionGraphNodeSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  objective: z.string().min(1),
  status: z.enum(["pending", "running", "completed", "blocked", "skipped"]).default("pending"),
  nodeType: z.enum(["direct-analysis", "direct-coding", "planned-coding", "reviewed-coding", "recovery", "manual"]).default("direct-coding"),
  dependencies: z.array(z.string()).default([]),
  filesAllowed: z.array(z.string()).default([]),
  instructions: z.string().optional(),
  verification: z.array(z.string()).default([]),
  expectedArtifacts: z.array(z.string()).default([]),
  risk: z.enum(["read-only", "repo-write", "external-write", "manual"]).default("repo-write"),
  workflowTemplateId: z.string().optional(),
  runId: z.string().optional(),
  notes: z.array(z.string()).default([])
});

export const coordinatorExecutionGraphRecordSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  sourceEventId: z.string().optional(),
  designDocId: z.string().optional(),
  title: z.string(),
  summary: z.string(),
  status: z.enum(["draft", "ready", "running", "paused", "completed", "blocked", "superseded"]),
  nodes: z.array(coordinatorExecutionGraphNodeSchema),
  notes: z.array(z.string()).default([]),
  references: coordinatorReferenceSetSchema.default({}),
  runIds: z.array(z.string()).default([]),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const conversationDetailsSchema = z.object({
  session: conversationSessionSchema,
  events: z.array(conversationEventSchema),
  plans: z.array(coordinatorPlanRecordSchema).default([]),
  designDocs: z.array(coordinatorDesignDocRecordSchema).default([]),
  executionGraphs: z.array(coordinatorExecutionGraphRecordSchema).default([])
});

export const coordinatorPlanningInterviewOptionSchema = z.object({
  label: z.string().min(1),
  description: z.string().min(1),
  recommended: z.boolean().optional().default(false)
});

export const coordinatorPlanningInterviewQuestionSchema = z.object({
  id: z.string().min(1),
  header: z.string().min(1),
  question: z.string().min(1),
  options: z.array(coordinatorPlanningInterviewOptionSchema).min(1).max(4),
  allowWriteIn: z.boolean().optional().default(true)
});

export const coordinatorPlanningInterviewSchema = z.object({
  title: z.string().min(1),
  intro: z.string().min(1),
  questions: z.array(coordinatorPlanningInterviewQuestionSchema).min(1).max(1)
});

export const coordinatorActionSchema = z.discriminatedUnion("type", [
  coordinatorActionBaseSchema.extend({
    type: z.literal("answer"),
    content: z.string()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("ask-clarification"),
    question: z.string()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("planning-interview"),
    interview: coordinatorPlanningInterviewSchema
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("queue-run"),
    request: z.string(),
    workflowTemplateId: z.string().optional(),
    repoPath: z.string().optional(),
    requestExternalWrite: z.boolean().optional(),
    worker: z
      .object({
        provider: z.enum(WORKER_PROVIDERS).optional(),
        model: z.string().optional()
      })
      .optional()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("automation-create"),
    name: z.string().min(1),
    description: z.string().optional(),
    status: z.enum(AUTOMATION_STATUSES).optional().default("disabled"),
    trigger: automationTriggerSchema.optional().default({
      type: "manual",
      config: {}
    }),
    workflowTemplateId: z.string().min(1).optional().default("provider-smoke"),
    request: z.string().min(1),
    worker: z
      .object({
        provider: z.enum(WORKER_PROVIDERS).optional(),
        model: z.string().min(1).optional()
      })
      .optional(),
    repoPath: z.string().min(1).optional(),
    verifierCommand: z.array(z.string()).min(1).optional().default(["node", "-e", "process.exit(0)"]),
    requestExternalWrite: z.boolean().optional().default(false),
    approvalPolicyClass: z.string().optional().default("read-only")
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("automation-trigger"),
    automationId: z.string().min(1)
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("automation-update"),
    automationId: z.string().min(1),
    name: z.string().min(1).optional(),
    description: z.string().optional(),
    status: z.enum(AUTOMATION_STATUSES).optional(),
    trigger: automationTriggerSchema.optional(),
    workflowTemplateId: z.string().min(1).optional(),
    request: z.string().min(1).optional(),
    worker: z
      .object({
        provider: z.enum(WORKER_PROVIDERS).optional(),
        model: z.string().min(1).optional()
      })
      .optional(),
    repoPath: z.string().min(1).optional(),
    verifierCommand: z.array(z.string()).min(1).optional(),
    requestExternalWrite: z.boolean().optional(),
    approvalPolicyClass: z.string().optional()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("delegate-task"),
    role: z.string(),
    title: z.string().optional(),
    objective: z.string(),
    inputs: z.record(z.unknown()).default({}),
    filesAllowed: z.array(z.string()).default([]),
    instructions: z.string().optional(),
    definitionOfDone: z.array(z.string()).default([]),
    verification: z.array(z.string()).default([]),
    expectedArtifacts: z.array(z.string()).default([]),
    dependencyActionIds: z.array(z.string()).optional(),
    dependencyTaskSessionIds: z.array(z.string()).default([])
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("attach-guidance"),
    taskSessionId: z.string(),
    instruction: z.string()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("stop-task-session"),
    taskSessionId: z.string(),
    reason: z.string()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("pause-run"),
    runId: z.string(),
    reason: z.string()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("resume-run"),
    runId: z.string(),
    reason: z.string()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("cancel-run"),
    runId: z.string(),
    reason: z.string()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("git-clone"),
    repoPath: z.string().optional(),
    url: z.string().min(1),
    branch: z.string().optional(),
    preconditionPlanHash: z.string().optional(),
    preconditionStatusHash: z.string().optional(),
    preconditionDiffHash: z.string().optional()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("git-init"),
    repoPath: z.string().optional(),
    initialBranch: z.string().optional(),
    preconditionPlanHash: z.string().optional(),
    preconditionStatusHash: z.string().optional(),
    preconditionDiffHash: z.string().optional()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("git-remote-add"),
    repoPath: z.string().optional(),
    remote: z.string().min(1),
    url: z.string().min(1),
    preconditionPlanHash: z.string().optional(),
    preconditionStatusHash: z.string().optional(),
    preconditionDiffHash: z.string().optional()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("git-commit"),
    repoPath: z.string().optional(),
    message: z.string().min(1),
    paths: z.array(z.string()).default([]),
    includeAll: z.boolean().default(false),
    preconditionPlanHash: z.string().optional(),
    preconditionStatusHash: z.string().optional(),
    preconditionDiffHash: z.string().optional()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("git-push"),
    repoPath: z.string().optional(),
    remote: z.string().optional(),
    branch: z.string().optional(),
    setUpstream: z.boolean().default(false),
    preconditionPlanHash: z.string().optional(),
    preconditionStatusHash: z.string().optional(),
    preconditionDiffHash: z.string().optional()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("git-branch"),
    repoPath: z.string().optional(),
    branch: z.string().min(1),
    mode: z.enum(["create", "checkout", "create-or-checkout", "rename-current"]).default("create"),
    startPoint: z.string().optional(),
    preconditionPlanHash: z.string().optional(),
    preconditionStatusHash: z.string().optional(),
    preconditionDiffHash: z.string().optional()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("git-pr-create"),
    repoPath: z.string().optional(),
    remote: z.string().optional(),
    base: z.string().optional(),
    head: z.string().optional(),
    title: z.string().min(1),
    body: z.string().optional(),
    draft: z.boolean().default(false),
    preconditionPlanHash: z.string().optional(),
    preconditionStatusHash: z.string().optional(),
    preconditionDiffHash: z.string().optional()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("git-plan"),
    repoPath: z.string().optional(),
    actions: z.array(coordinatorPlannedGitActionSchema).default([])
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("coordinator-plan-create"),
    title: z.string().min(1),
    goal: z.string().min(1),
    planSummary: z.string().min(1),
    status: z.enum(["draft", "ready", "executing", "superseded", "completed", "blocked"]).default("draft"),
    steps: z.array(coordinatorPlanStepSchema).default([]),
    assumptions: z.array(z.string()).default([]),
    risks: z.array(z.string()).default([])
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("coordinator-plan-update"),
    planId: z.string().min(1),
    title: z.string().optional(),
    goal: z.string().optional(),
    planSummary: z.string().optional(),
    status: z.enum(["draft", "ready", "executing", "superseded", "completed", "blocked"]).optional(),
    steps: z.array(coordinatorPlanStepSchema).optional(),
    appendNotes: z.array(z.string()).optional(),
    supersedesPlanId: z.string().optional()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("coordinator-plan-delegate"),
    planId: z.string().min(1),
    stepIds: z.array(z.string()).default([]),
    repoPath: z.string().optional(),
    requestExternalWrite: z.boolean().optional()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("coordinator-design-doc-create"),
    title: z.string().min(1),
    docSummary: z.string().min(1),
    content: z.string().min(1),
    status: z.enum(["draft", "accepted", "superseded", "archived"]).optional().default("draft"),
    decisions: z.array(z.string()).optional().default([]),
    openQuestions: z.array(z.string()).optional().default([]),
    supersedesDesignDocId: z.string().optional()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("coordinator-design-doc-update"),
    designDocId: z.string().min(1),
    title: z.string().optional(),
    docSummary: z.string().optional(),
    content: z.string().optional(),
    status: z.enum(["draft", "accepted", "superseded", "archived"]).optional(),
    decisions: z.array(z.string()).optional(),
    openQuestions: z.array(z.string()).optional(),
    appendNotes: z.array(z.string()).optional(),
    supersedesDesignDocId: z.string().optional()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("coordinator-design-doc-accept"),
    designDocId: z.string().min(1),
    note: z.string().optional()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("coordinator-design-doc-supersede"),
    designDocId: z.string().min(1),
    supersededByDesignDocId: z.string().optional(),
    reason: z.string().optional()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("coordinator-execution-graph-create"),
    designDocId: z.string().optional(),
    title: z.string().min(1),
    graphSummary: z.string().min(1),
    status: z.enum(["draft", "ready", "running", "paused", "completed", "blocked", "superseded"]).optional().default("ready"),
    nodes: z.array(coordinatorExecutionGraphNodeSchema).default([])
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("coordinator-execution-graph-update"),
    graphId: z.string().min(1),
    title: z.string().optional(),
    graphSummary: z.string().optional(),
    status: z.enum(["draft", "ready", "running", "paused", "completed", "blocked", "superseded"]).optional(),
    nodes: z.array(coordinatorExecutionGraphNodeSchema).optional(),
    appendNotes: z.array(z.string()).optional()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("coordinator-execution-graph-run-next"),
    graphId: z.string().min(1),
    repoPath: z.string().optional(),
    requestExternalWrite: z.boolean().optional()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("coordinator-execution-graph-node-control"),
    graphId: z.string().min(1),
    nodeId: z.string().min(1),
    status: z.enum(["pending", "running", "completed", "blocked", "skipped"]),
    note: z.string().optional()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("present-approval"),
    approvalId: z.string(),
    runId: z.string()
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("decide-approval"),
    approvalId: z.string(),
    runId: z.string(),
    decision: z.enum(["approve", "reject"]),
    reviewerNote: z.string().optional(),
    reviewedEvidence: z.boolean().default(true),
    reviewedHashes: z.boolean().default(true),
    reviewedPolicyClass: z.boolean().default(true)
  }),
  coordinatorActionBaseSchema.extend({
    type: z.literal("create-memory-candidate"),
    content: z.string(),
    memoryType: z.enum(["project", "user-preference", "agent-skill", "run-summary", "failure-fix", "decision", "guidance"]),
    confidence: z.number().min(0).max(1)
  })
]);

export const coordinatorActionPlanSchema = z.object({
  version: z.literal("1.0"),
  summary: z.string(),
  rationale: z.string(),
  actions: z.array(coordinatorActionSchema).min(1),
  references: coordinatorReferenceSetSchema.default({}),
  risk: z.object({
    requiresApproval: z.boolean(),
    policyClasses: z.array(z.enum(POLICY_ACTION_CLASSES)).default([]),
    notes: z.array(z.string()).default([])
  })
});

export const coordinatorGitStatusSnapshotSchema = z.object({
  repoPath: z.string(),
  gitRoot: z.string(),
  branch: z.string(),
  head: z.string(),
  clean: z.boolean(),
  rawStatus: z.string(),
  changedFiles: z.array(
    z.object({
      status: z.string(),
      path: z.string()
    })
  )
});

export const coordinatorGitOperationRecordSchema = z.object({
  id: z.string(),
  actionId: z.string().optional(),
  actionType: z.enum(["git-plan", "git-clone", "git-init", "git-remote-add", "git-commit", "git-push", "git-branch", "git-pr-create"]),
  status: z.enum(["completed", "failed"]),
  repoPath: z.string(),
  branch: z.string().optional(),
  remote: z.string().optional(),
  remoteUrl: z.string().optional(),
  initialBranch: z.string().optional(),
  commit: z.string().optional(),
  message: z.string().optional(),
  includeAll: z.boolean().optional(),
  paths: z.array(z.string()).optional(),
  setUpstream: z.boolean().optional(),
  mode: z.enum(["create", "checkout", "create-or-checkout", "rename-current"]).optional(),
  startPoint: z.string().optional(),
  previousBranch: z.string().optional(),
  base: z.string().optional(),
  head: z.string().optional(),
  title: z.string().optional(),
  body: z.string().optional(),
  draft: z.boolean().optional(),
  prUrl: z.string().optional(),
  prNumber: z.number().int().positive().optional(),
  prAlreadyExisted: z.boolean().optional(),
  committedFiles: z.array(z.string()).optional(),
  pushedRef: z.string().optional(),
  planHash: z.string().optional(),
  statusHash: z.string().optional(),
  diffHash: z.string().optional(),
  plannedActions: z.array(coordinatorPlannedGitActionSchema).optional(),
  planSummary: z.string().optional(),
  wouldCommitFiles: z.array(z.string()).optional(),
  beforeStatus: coordinatorGitStatusSnapshotSchema.optional(),
  afterStatus: coordinatorGitStatusSnapshotSchema.optional(),
  output: z.string().optional(),
  error: z.string().optional(),
  createdAt: z.string()
});

export const coordinatorTurnTranscriptSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  sourceEventId: z.string(),
  status: z.enum(["running", "completed", "failed", "blocked"]),
  toolCalls: z.array(coordinatorToolCallSchema),
  toolResults: z.array(coordinatorToolResultSchema),
  actionPlan: coordinatorActionPlanSchema.optional(),
  validationErrors: z.array(z.string()).default([]),
  executedActionIds: z.array(z.string()).default([]),
  gitOperations: z.array(coordinatorGitOperationRecordSchema).default([]),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const coordinatorMessageResultSchema = z.object({
  conversation: conversationDetailsSchema,
  action: z.object({
    type: z.enum(["chat", "clarification", "plan", "queued-run", "status-report", "guidance", "approval-decision", "git-operation", "automation"]),
    summary: z.string(),
    intent: coordinatorIntentSchema.optional(),
    runId: z.string().optional(),
    taskSessionId: z.string().optional(),
    targetRole: z.string().optional(),
    reportId: z.string().optional(),
    delegationPlanId: z.string().optional(),
    contextMemoryIds: z.array(z.string()),
    recentEventIds: z.array(z.string())
  }),
  context: coordinatorMessageContextSchema,
  run: runRecordSchema.optional(),
  delegationPlan: delegationPlanSchema.optional(),
  report: coordinatorReportSchema.optional(),
  preRunChecklist: preRunChecklistSchema.optional(),
  attachments: z.array(conversationAttachmentSchema).optional()
});

export const backupManifestSchema = z.object({
  version: z.literal("1.0"),
  generatedAt: z.string(),
  dataDir: z.string(),
  paths: z.object({
    rootDir: z.string(),
    dbPath: z.string(),
    runsDir: z.string(),
    workflowDir: z.string(),
    skillDir: z.string(),
    secretsDir: z.string()
  }),
  database: z.object({
    exists: z.boolean(),
    sizeBytes: z.number().int().nonnegative(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    walExists: z.boolean(),
    shmExists: z.boolean()
  }),
  counts: z.object({
    activeRuns: z.number().int().nonnegative(),
    archivedRuns: z.number().int().nonnegative(),
    automations: z.number().int().nonnegative(),
    conversations: z.number().int().nonnegative(),
    agentProfileChanges: z.number().int().nonnegative(),
    memoryRecords: z.number().int().nonnegative(),
    memoryCandidates: z.number().int().nonnegative(),
    memoryReviews: z.number().int().nonnegative(),
    audioSessions: z.number().int().nonnegative(),
    agentProfiles: z.number().int().nonnegative(),
    secretRecords: z.number().int().nonnegative()
  }),
  runs: z.array(
    z.object({
      id: z.string(),
      status: z.enum(RUN_STATUSES),
      workflowTemplateId: z.string(),
      artifactCount: z.number().int().nonnegative(),
      artifactBytes: z.number().int().nonnegative(),
      artifactHashes: z.array(
        z.object({
          path: z.string(),
          sizeBytes: z.number().int().nonnegative(),
          sha256: z.string().regex(/^[a-f0-9]{64}$/)
        })
      ),
      auditPackagePath: z.string()
    })
  ),
  restoreNotes: z.array(z.string()),
  warnings: z.array(z.string())
});

export const restoreVerificationReportSchema = z.object({
  version: z.literal("1.0"),
  generatedAt: z.string(),
  dataDir: z.string(),
  status: z.enum(["passed", "warning", "failed"]),
  manifestPath: z.string().optional(),
  checks: z.array(
    z.object({
      name: z.string(),
      status: z.enum(["passed", "warning", "failed"]),
      detail: z.string()
    })
  ),
  counts: z.object({
    activeRuns: z.number().int().nonnegative(),
    archivedRuns: z.number().int().nonnegative(),
    automations: z.number().int().nonnegative(),
    conversations: z.number().int().nonnegative(),
    agentProfileChanges: z.number().int().nonnegative(),
    memoryRecords: z.number().int().nonnegative(),
    memoryCandidates: z.number().int().nonnegative(),
    memoryReviews: z.number().int().nonnegative(),
    audioSessions: z.number().int().nonnegative(),
    agentProfiles: z.number().int().nonnegative(),
    secretRecords: z.number().int().nonnegative()
  }),
  warnings: z.array(z.string())
});

const replayArtifactManifestEntrySchema = z.object({
  path: z.string(),
  purpose: z.string(),
  previewType: z.string(),
  label: z.string(),
  summary: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  producingTaskSessionId: z.string().optional(),
  producingTaskId: z.string().optional(),
  relatedApprovalIds: z.array(z.string()),
  relatedEvaluationIds: z.array(z.string())
});

export const runReplayPacketSchema = z.object({
  version: z.literal("1.0"),
  generatedAt: z.string(),
  run: runRecordSchema,
  summary: runSummarySchema,
  latestCoordinatorReport: coordinatorReportSchema.optional(),
  jobs: z.array(jobRecordSchema),
  tasks: z.array(taskContractSchema),
  taskSessions: z.array(taskSessionSchema),
  contextPackets: z.array(contextPacketSchema),
  approvals: z.array(approvalCheckpointSchema),
  evaluations: z.array(evaluationResultSchema),
  traceTail: z.array(traceEventSchema),
  artifactHashes: z.array(
    z.object({
      path: z.string(),
      purpose: z.string(),
      sizeBytes: z.number().int().nonnegative(),
      sha256: z.string().regex(/^[a-f0-9]{64}$/)
    })
  ),
  capturedInput: z.object({
    goal: z.string(),
    workflowTemplateId: z.string(),
    workerProvider: z.enum(WORKER_PROVIDERS),
    workerModel: z.string().optional(),
    verifierCommand: z.array(z.string()),
    repoPath: z.string(),
    workspacePath: z.string(),
    requestExternalWrite: z.boolean(),
    repairCount: z.number().int().nonnegative(),
    createdAt: z.string(),
    updatedAt: z.string()
  }),
  workflowSnapshot: z
    .object({
      id: z.string(),
      version: z.string(),
      stages: z.array(z.string()),
      roles: z.array(z.string()),
      allowedTools: z.array(z.string()),
      approvalRules: z.array(approvalRuleSchema),
      repairPolicy: workflowRepairPolicySchema.optional()
    })
    .optional(),
  taskInputs: z.array(
    z.object({
      taskId: z.string(),
      role: z.string(),
      objective: z.string(),
      inputs: z.record(z.unknown()),
      expectedOutputs: z.array(z.string()),
      toolAllowlist: z.array(z.string()),
      verifier: taskVerifierConfigSchema,
      stopConditions: z.array(z.string()),
      escalationRules: z.array(taskEscalationRuleSchema)
    })
  ),
  modelTraceSummaries: z.array(
    z.object({
      taskId: z.string(),
      role: z.string(),
      provider: z.enum(WORKER_PROVIDERS).optional(),
      model: z.string().optional(),
      status: z.string().optional(),
      promptKind: z.string().optional(),
      promptProfile: z.string().optional(),
      skillIds: z.array(z.string()).optional(),
      warnings: z.array(z.string()).optional(),
      summary: z.string().optional(),
      timestamp: z.string().optional(),
      durationMs: z.number().int().nonnegative().optional(),
      promptHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
      responseHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
      sessionEvidence: modelSessionEvidenceSchema.optional()
    })
  ),
  artifactManifest: z.array(replayArtifactManifestEntrySchema),
  replayPlan: z.object({
    mode: z.literal("dry-run-only"),
    canReplayAutomatically: z.boolean(),
    requiredInputs: z.array(z.string()),
    steps: z.array(z.string()),
    warnings: z.array(z.string())
  }),
  reproduction: z.object({
    verifierCommand: z.array(z.string()),
    repoPath: z.string(),
    workspacePath: z.string(),
    suggestedCommands: z.array(z.string()),
    notes: z.array(z.string())
  })
});

export const taskSessionEventStreamEntrySchema = z.object({
  type: z.string(),
  timestamp: z.string(),
  actor: z.string(),
  payload: tracePayloadSchema
});

export const fileChangeStatSchema = z.object({
  path: z.string(),
  additions: z.number().int().nonnegative(),
  deletions: z.number().int().nonnegative(),
  status: z.enum(FILE_CHANGE_STATUSES),
  operation: z.enum(["create", "modify", "delete"]).optional()
});

export const runtimeEvidenceSummarySchema = z.object({
  modelSessions: z.object({
    available: z.boolean(),
    total: z.number().int().nonnegative(),
    providers: z.array(z.string()),
    models: z.array(z.string()),
    statuses: z.record(z.number().int().nonnegative()),
    usage: z.object({
      knownCalls: z.number().int().nonnegative(),
      unknownCalls: z.number().int().nonnegative(),
      inputTokens: z.number().int().nonnegative().optional(),
      outputTokens: z.number().int().nonnegative().optional(),
      cachedInputTokens: z.number().int().nonnegative().optional(),
      totalTokens: z.number().int().nonnegative().optional()
    }),
    warnings: z.array(z.string())
  }),
  worktree: z.object({
    available: z.boolean(),
    branchName: z.string().optional(),
    worktreePath: z.string().optional(),
    baselineCommit: z.string().optional(),
    sourceMode: z.string().optional(),
    sourceIsGitRepository: z.boolean().optional(),
    changedFileCount: z.number().int().nonnegative().optional(),
    changedFiles: z.array(z.string()).optional(),
    fileChanges: z.array(fileChangeStatSchema).optional(),
    diffArtifactPath: z.string().optional(),
    summaryArtifactPath: z.string().optional(),
    preserved: z.boolean().optional()
  }),
  sandbox: z.object({
    available: z.boolean(),
    provider: z.literal("docker").optional(),
    status: z.string().optional(),
    networkMode: z.string().optional(),
    effectiveDockerNetwork: z.string().optional(),
    dockerReadinessStatus: z.string().optional(),
    artifactAllowlist: z.array(z.string()).optional(),
    collectedArtifactCount: z.number().int().nonnegative().optional(),
    resourceLimits: z.object({
      cpus: z.number().optional(),
      memory: z.string().optional(),
      pidsLimit: z.number().int().nonnegative().optional(),
      timeoutMs: z.number().int().nonnegative().optional(),
      readOnlyRootFilesystem: z.boolean().optional(),
      dockerSocketMounted: z.boolean().optional(),
      secretsInjected: z.boolean().optional(),
      runAsNonRoot: z.boolean().optional()
    }).optional()
  }),
  completionWarnings: z.array(z.string()),
  missing: z.array(z.string())
});

export const taskSessionDetailsSchema = z.object({
  session: taskSessionSchema,
  profileRegistryEntry: agentProfileRecordSchema.optional(),
  events: z.array(steeringEventSchema),
  task: taskContractSchema.optional(),
  evaluations: z.array(evaluationResultSchema),
  trace: z.array(traceEventSchema),
  artifacts: z.array(z.string()),
  modelCalls: z.array(modelCallRecordSchema),
  toolUses: z.array(toolUseRecordSchema),
  contextPackets: z.array(contextPacketSchema),
  fileChanges: z.array(fileChangeStatSchema),
  runtimeEvidence: runtimeEvidenceSummarySchema,
  dispatch: z.object({
    dependencySessionIds: z.array(z.string()),
    dependencyStatuses: z.array(
      z.object({
        id: z.string(),
        role: z.string(),
        status: z.enum(TASK_SESSION_STATUSES)
      })
    ),
    dependencyRollup: z.object({
      total: z.number().int().nonnegative(),
      completed: z.number().int().nonnegative(),
      waiting: z.number().int().nonnegative(),
      failed: z.number().int().nonnegative(),
      blocked: z.number().int().nonnegative(),
      ready: z.boolean(),
      waitingSessionIds: z.array(z.string())
    }),
    ready: z.boolean(),
    parentSessionId: z.string().optional(),
    expectedArtifactPaths: z.array(z.string()),
    dispatchReason: z.enum(["delegation-plan", "follow-up", "repair", "direct-task"]),
    attempt: z.number().int().positive(),
    blocker: z.string().optional()
  }),
  progress: z.object({
    percent: z.number().int().min(0).max(100),
    statusLabel: z.string(),
    dependencies: z.object({
      total: z.number().int().nonnegative(),
      completed: z.number().int().nonnegative(),
      waiting: z.number().int().nonnegative(),
      failed: z.number().int().nonnegative(),
      blocked: z.number().int().nonnegative()
    }),
    artifacts: z.object({
      expected: z.number().int().nonnegative(),
      produced: z.number().int().nonnegative(),
      missingExpectedPaths: z.array(z.string())
    }),
    guidance: z.object({
      total: z.number().int().nonnegative(),
      pending: z.number().int().nonnegative(),
      consumed: z.number().int().nonnegative()
    }),
    activity: z.object({
      events: z.number().int().nonnegative(),
      traceEvents: z.number().int().nonnegative(),
      modelCalls: z.number().int().nonnegative(),
      toolUses: z.number().int().nonnegative(),
      evaluations: z.number().int().nonnegative()
    })
  }),
  eventStream: z.array(taskSessionEventStreamEntrySchema)
});

export const taskSessionCountsSchema = z.object({
  planned: z.number().int().nonnegative(),
  running: z.number().int().nonnegative(),
  completed: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  blocked: z.number().int().nonnegative(),
  canceled: z.number().int().nonnegative()
});

export const commandCenterSnapshotSchema = z.object({
  generatedAt: z.string(),
  activeRuns: z.array(
    z.object({
      run: runRecordSchema,
      summary: runSummarySchema,
      delegationPlan: delegationPlanSchema.optional(),
      latestCoordinatorReport: coordinatorReportSchema.optional(),
      humanFeedback: z.object({
        status: z.enum(["queued", "running", "blocked", "needs-approval", "completed", "failed", "canceled"]),
        title: z.string(),
        summary: z.string(),
        nextAction: z.string(),
        statusEvent: aegisRuntimeStatusEventSchema,
        artifactLinks: z.array(
          z.object({
            label: z.string(),
            path: z.string()
          })
        ),
        taskSessionIds: z.array(z.string())
      }),
      taskSessionCounts: taskSessionCountsSchema,
      taskSessionProgress: z.object({
        total: z.number().int().nonnegative(),
        completed: z.number().int().nonnegative(),
        running: z.number().int().nonnegative(),
        blocked: z.number().int().nonnegative(),
        failed: z.number().int().nonnegative(),
        planned: z.number().int().nonnegative(),
        canceled: z.number().int().nonnegative(),
        percent: z.number().int().min(0).max(100),
        statusLabel: z.string()
      })
    })
  ),
  blockers: z.array(
    z.object({
      runId: z.string(),
      kind: z.enum(["approval", "failure", "blocked-job", "session"]),
      label: z.string(),
      detail: z.string(),
      relatedId: z.string().optional(),
      statusEvent: aegisRuntimeStatusEventSchema
    })
  ),
  pendingApprovals: z.array(approvalCheckpointSchema),
  recentFailures: z.array(
    z.object({
      runId: z.string(),
      reason: z.string(),
      timestamp: z.string()
    })
  ),
  queue: z.object({
    pending: z.number().int().nonnegative(),
    running: z.number().int().nonnegative(),
    retryScheduled: z.number().int().nonnegative(),
    blocked: z.number().int().nonnegative()
  })
});

export const notificationRecordSchema = z.object({
  id: z.string(),
  category: z.enum(NOTIFICATION_CATEGORIES),
  severity: z.enum(NOTIFICATION_SEVERITIES),
  title: z.string(),
  detail: z.string(),
  runId: z.string().optional(),
  taskId: z.string().optional(),
  taskSessionId: z.string().optional(),
  relatedId: z.string().optional(),
  sourceType: z.enum(["trace", "command-center", "system"]),
  sourceId: z.string(),
  createdAt: z.string(),
  status: z.enum(NOTIFICATION_STATUSES),
  readAt: z.string().optional(),
  dismissedAt: z.string().optional(),
  archivedAt: z.string().optional(),
  deletedAt: z.string().optional()
});

export const notificationInboxSnapshotSchema = z.object({
  generatedAt: z.string(),
  unreadCount: z.number().int().nonnegative(),
  readCount: z.number().int().nonnegative(),
  dismissedCount: z.number().int().nonnegative(),
  criticalCount: z.number().int().nonnegative(),
  notifications: z.array(notificationRecordSchema)
});

export const liveEventSchema = z.object({
  id: z.string(),
  type: z.string(),
  timestamp: z.string(),
  cursor: z.number().int().nonnegative().optional(),
  data: z.union([traceEventSchema, notificationInboxSnapshotSchema, conversationRuntimeEventSchema])
});

export const artifactPurposeSchema = z.enum([
  "coordinator",
  "task",
  "work",
  "research-evidence",
  "qa-evidence",
  "security-evidence",
  "quality-evidence",
  "approval-bundle",
  "evaluation",
  "review",
  "handoff",
  "final",
  "log",
  "run-metadata",
  "other"
]);

export const artifactPreviewTypeSchema = z.enum(["markdown", "json", "text", "patch", "log", "image", "binary"]);

export const artifactIndexEntrySchema = z.object({
  path: z.string(),
  purpose: artifactPurposeSchema,
  previewType: artifactPreviewTypeSchema,
  label: z.string(),
  summary: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  producingTaskSessionId: z.string().optional(),
  producingTaskId: z.string().optional(),
  relatedApprovalIds: z.array(z.string()),
  relatedEvaluationIds: z.array(z.string())
});

export const artifactIndexSnapshotSchema = z.object({
  generatedAt: z.string(),
  runId: z.string(),
  artifacts: z.array(artifactIndexEntrySchema),
  byPurpose: z.record(artifactPurposeSchema, z.array(artifactIndexEntrySchema))
});

export const runWorkspaceSnapshotSchema = z.object({
  generatedAt: z.string(),
  run: runRecordSchema,
  summary: runSummarySchema,
  delegationPlan: delegationPlanSchema.optional(),
  taskSessions: z.array(taskSessionDetailsSchema),
  approvals: z.array(approvalCheckpointSchema),
  evaluations: z.array(evaluationResultSchema),
  latestCoordinatorReport: coordinatorReportSchema.optional(),
  runtimeEvidence: runtimeEvidenceSummarySchema,
  progress: z.object({
    taskSessions: z.object({
      total: z.number().int().nonnegative(),
      completed: z.number().int().nonnegative(),
      running: z.number().int().nonnegative(),
      blocked: z.number().int().nonnegative(),
      failed: z.number().int().nonnegative(),
      planned: z.number().int().nonnegative(),
      canceled: z.number().int().nonnegative(),
      percent: z.number().int().min(0).max(100),
      statusLabel: z.string()
    }),
    artifacts: z.object({
      total: z.number().int().nonnegative(),
      coordinator: z.number().int().nonnegative(),
      task: z.number().int().nonnegative(),
      approvalBundle: z.number().int().nonnegative(),
      final: z.number().int().nonnegative()
    }),
    guidance: z.object({
      total: z.number().int().nonnegative(),
      pending: z.number().int().nonnegative(),
      consumed: z.number().int().nonnegative()
    }),
    approvals: z.object({
      total: z.number().int().nonnegative(),
      pending: z.number().int().nonnegative()
    })
  }),
  artifacts: z.object({
    all: z.array(z.string()),
    byPurpose: z.record(z.string(), z.array(z.string())),
    index: z.array(artifactIndexEntrySchema)
  }),
  auditSummary: z.object({
    taskCount: z.number().int().nonnegative(),
    taskSessionCount: z.number().int().nonnegative(),
    steeringEventCount: z.number().int().nonnegative(),
    coordinatorReportCount: z.number().int().nonnegative(),
    approvalCount: z.number().int().nonnegative(),
    evaluationCount: z.number().int().nonnegative(),
    traceEventCount: z.number().int().nonnegative(),
    artifactCount: z.number().int().nonnegative()
  })
});

export const approvalEvidenceArtifactSchema = z.object({
  label: z.string(),
  path: z.string(),
  exists: z.boolean()
});

export const approvalEvidenceHashSchema = z.object({
  label: z.string(),
  value: z.string()
});

export const approvalQueueItemSchema = z.object({
  approval: approvalCheckpointSchema,
  run: runRecordSchema,
  runSummary: runSummarySchema,
  delegationPlan: delegationPlanSchema.optional(),
  taskSession: taskSessionSchema.optional(),
  evidenceArtifacts: z.array(approvalEvidenceArtifactSchema),
  evidenceHashes: z.array(approvalEvidenceHashSchema),
  relatedTraceEvents: z.array(traceEventSchema),
  coordinatorAuthority: z.enum(["none", "bounded", "unknown"]),
  recommendedAction: z.enum(["approve-or-reject", "inspect-first"])
});

export const approvalQueueSnapshotSchema = z.object({
  generatedAt: z.string(),
  pendingCount: z.number().int().nonnegative(),
  pending: z.array(approvalQueueItemSchema)
});

export const auditNarrativeEntrySchema = z.object({
  id: z.string(),
  timestamp: z.string(),
  type: z.string(),
  actor: z.string(),
  taskId: z.string().optional(),
  taskSessionId: z.string().optional(),
  summary: z.string(),
  payload: tracePayloadSchema
});

export const auditViewSnapshotSchema = z.object({
  generatedAt: z.string(),
  run: runRecordSchema,
  summary: runSummarySchema,
  coordinator: z.object({
    delegationPlan: delegationPlanSchema.optional(),
    taskSessionCounts: taskSessionCountsSchema,
    latestReport: coordinatorReportSchema.optional(),
    reportCount: z.number().int().nonnegative()
  }),
  narrative: z.array(auditNarrativeEntrySchema),
  stageTimeline: z.array(auditNarrativeEntrySchema),
  taskSessionTimeline: z.array(auditNarrativeEntrySchema),
  approvalTimeline: z.array(
    z.object({
      approval: approvalCheckpointSchema,
      taskSession: taskSessionSchema.optional(),
      evidenceArtifacts: z.array(approvalEvidenceArtifactSchema),
      evidenceHashes: z.array(approvalEvidenceHashSchema),
      traceEvents: z.array(traceEventSchema)
    })
  ),
  evaluationSummary: z.array(
    z.object({
      evaluation: evaluationResultSchema,
      taskSession: taskSessionSchema.optional()
    })
  ),
  riskEvents: z.array(auditNarrativeEntrySchema),
  artifactHashes: z.array(
    z.object({
      path: z.string(),
      purpose: artifactPurposeSchema,
      sizeBytes: z.number().int().nonnegative(),
      sha256: z.string().regex(/^[a-f0-9]{64}$/),
      relatedApprovalIds: z.array(z.string()),
      relatedEvaluationIds: z.array(z.string())
    })
  ),
  integrity: z.object({
    traceEventCount: z.number().int().nonnegative(),
    artifactCount: z.number().int().nonnegative(),
    pendingApprovalCount: z.number().int().nonnegative(),
    warnings: z.array(z.string())
  })
});

export const providerHealthSchema = z.object({
  provider: z.enum(WORKER_PROVIDERS),
  status: z.string(),
  readiness: z.enum(["ready", "degraded", "unavailable"]),
  configured: z.boolean(),
  execution: z.enum(["cli", "http-local"]),
  executionAvailable: z.boolean(),
  defaultModel: z.string(),
  detail: z.string(),
  credential: z.object({
    required: z.boolean(),
    status: z.enum(["present", "missing", "not-required", "external-cli-auth", "redacted"]),
    secretIds: z.array(z.string()),
    detail: z.string()
  }),
  catalogSource: z.enum(["live", "fallback", "unavailable"]),
  modelCount: z.number().int().nonnegative(),
  modelsPreview: z.array(z.string()),
  lastCheckedAt: z.string(),
  lastError: z.string().optional(),
  binaryPath: z.string().optional()
});

export const providerHealthCheckRecordSchema = providerHealthSchema.extend({
  id: z.string(),
  createdAt: z.string()
});

export const controlPlaneStatusSchema = z.object({
  name: z.literal("aegis"),
  mode: z.literal("local-personal-automation-control-plane"),
  generatedAt: z.string(),
  server: z.object({
    host: z.string(),
    port: z.number().int().positive(),
    dataDir: z.string(),
    workflowDir: z.string(),
    skillDir: z.string(),
    authRequired: z.boolean(),
    staticUiMode: z.enum(["local-public", "authenticated"]),
    publicHttps: z.string(),
    startedAt: z.string(),
    uptimeMs: z.number().nonnegative(),
    logs: z.object({
      stdoutPath: z.string(),
      stderrPath: z.string(),
      stdoutTailUrl: z.string(),
      stderrTailUrl: z.string(),
      tailBytes: z.number().int().positive()
    })
  }),
  worker: z
    .object({
      mode: z.enum(["api-worker", "api-only"]),
      state: z.enum(["disabled", "idle", "running", "stopped"]),
      running: z.boolean(),
      stopped: z.boolean(),
      pollIntervalMs: z.number().int().positive().optional(),
      totalProcessed: z.number().int().nonnegative(),
      lastProcessed: z.number().int().nonnegative(),
      lastCycleAt: z.string().optional(),
      lastError: z.string().optional()
    })
    .passthrough(),
  runs: z.object({
    activeCount: z.number().int().nonnegative(),
    historyCount: z.number().int().nonnegative(),
    byStatus: z.record(z.enum(RUN_STATUSES), z.number().int().nonnegative()),
    pendingApprovalCount: z.number().int().nonnegative(),
    recentFailures: z.array(
      z.object({
        runId: z.string(),
        displayName: z.string(),
        reason: z.string(),
        source: z.string(),
        timestamp: z.string().optional()
      })
    ),
    activeRuns: z.array(
      z.object({
        runId: z.string(),
        displayName: z.string(),
        workflowTemplateId: z.string(),
        status: z.enum(RUN_STATUSES),
        currentStage: z.enum(RUN_STAGES),
        currentCheckpoint: z.string(),
        workerProvider: z.enum(WORKER_PROVIDERS),
        workerModel: z.string().optional(),
        queueCounts: jobStatusCountsSchema,
        pendingApprovalCount: z.number().int().nonnegative(),
        activeJob: z.unknown().optional(),
        blockedReason: z.string().optional(),
        lastFailure: z.unknown().optional()
      })
    )
  }),
  queue: z.object({
    totals: z.object({
      pending: z.number().int().nonnegative(),
      running: z.number().int().nonnegative(),
      retryScheduled: z.number().int().nonnegative(),
      blocked: z.number().int().nonnegative()
    }),
    byRun: z.array(
      z.object({
        runId: z.string(),
        status: z.enum(RUN_STATUSES),
        currentCheckpoint: z.string(),
        queueCounts: jobStatusCountsSchema,
        activeJob: z.unknown().optional(),
        blockedReason: z.string().optional()
      })
    )
  }),
  providers: z.record(z.enum(WORKER_PROVIDERS), providerHealthSchema),
  riskBoundary: z.object({
    summary: z.object({
      highRiskHumanApprovalRequired: z.array(z.enum(POLICY_ACTION_CLASSES)),
      futureCapabilitiesBlocked: z.array(z.enum(POLICY_ACTION_CLASSES))
    }),
    classes: z.array(
      z.object({
        actionType: z.string(),
        actionClass: z.enum(POLICY_ACTION_CLASSES),
        domain: z.enum(POLICY_DOMAINS),
        riskLevel: z.enum(POLICY_RISK_LEVELS),
        implemented: z.boolean(),
        allowed: z.boolean(),
        requiresApproval: z.boolean(),
        auditRequired: z.boolean(),
        enforcement: z.enum([
          "blocked-until-connector-policy",
          "human-approval-required",
          "human-start-approval-required",
          "verified-patch-bundle-approval-required",
          "audited",
          "allowed"
        ])
      })
    )
  })
});
