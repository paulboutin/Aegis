import {
  readPersistentStoreValue,
  writePersistentStoreValue
} from "./store-artifact-tools";
import type { ToolHandlerContext, ToolManifest } from "./index";

const GMAIL_DEFAULT_METADATA_HEADERS = ["From", "To", "Cc", "Date", "Subject"];

interface ToolRegistryLike {
  register<Input, Output>(tool: ToolManifest<Input, Output>): void;
}

export interface DashboardNotificationInput {
  title: string;
  message: string;
  severity?: "info" | "warning" | "critical";
}

export interface DashboardNotificationOutput {
  title: string;
  message: string;
  severity: "info" | "warning" | "critical";
  artifactPath: string;
  assetPath: string;
}

export interface EmailDraftNotificationInput {
  to: string[];
  subject: string;
  body: string;
  attachments?: string[];
}

export interface EmailDraftNotificationOutput {
  artifactPath: string;
  to: string[];
  subject: string;
}

export interface GmailCreateDraftInput {
  accountId: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  bodyText?: string;
  bodyHtml?: string;
  userId?: string;
  apiBaseUrl?: string;
}

export interface GmailCreateDraftOutput {
  accountId: string;
  draftId: string;
  messageId?: string;
  artifactPath: string;
  status: number;
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  snippet?: string;
  labelIds: string[];
  internalDate?: string;
  headers: Record<string, string>;
}

export interface GmailSearchMessagesInput {
  accountId: string;
  query?: string;
  exactSubject?: string;
  labelIds?: string[];
  includeSpamTrash?: boolean;
  maxResults?: number;
  pageToken?: string;
  userId?: string;
  apiBaseUrl?: string;
}

export interface GmailSearchMessagesOutput {
  accountId: string;
  messages: GmailMessageSummary[];
  nextPageToken?: string;
  resultSizeEstimate?: number;
}

export interface GmailReadMessageInput {
  accountId: string;
  messageId: string;
  userId?: string;
  apiBaseUrl?: string;
  format?: "metadata" | "full";
  metadataHeaders?: string[];
}

export interface GmailReadMessageOutput extends GmailMessageSummary {
  accountId: string;
  bodyText?: string;
  bodyHtml?: string;
  mimeType?: string;
}

export interface EmailParseWorkRequestInput {
  subject?: string;
  bodyText?: string;
  bodyHtml?: string;
  fieldAliases?: {
    projectName?: string[];
    projectPath?: string[];
    request?: string[];
    workflowTemplateId?: string[];
  };
  customFields?: Array<{
    name: string;
    aliases: string[];
  }>;
  defaults?: {
    projectName?: string;
    projectPath?: string;
    workflowTemplateId?: string;
  };
}

export interface EmailParseWorkRequestOutput {
  valid: boolean;
  projectName?: string;
  projectPath?: string;
  request?: string;
  workflowTemplateId?: string;
  subject?: string;
  bodyText?: string;
  bodyHtml?: string;
  fields: Record<string, string>;
  errors: string[];
  rawFields: Record<string, string>;
}

export interface GmailProcessedCheckInput {
  accountId: string;
  messageId: string;
  namespace?: string;
}

export interface GmailProcessedCheckOutput {
  accountId: string;
  messageId: string;
  namespace: string;
  key: string;
  processed: boolean;
  value?: unknown;
}

export interface GmailMarkProcessedInput {
  accountId: string;
  messageId: string;
  namespace?: string;
  labelName?: string;
  userId?: string;
  apiBaseUrl?: string;
  metadata?: Record<string, unknown>;
}

export interface GmailMarkProcessedOutput {
  accountId: string;
  messageId: string;
  namespace: string;
  key: string;
  processed: boolean;
  labelName?: string;
  labelId?: string;
}

export interface CoordinatorQueueFromRequestInput {
  projectName?: string;
  projectPath?: string;
  request: string;
  workflowTemplateId?: string;
  requestExternalWrite?: boolean;
  autoApplyRepoWrite?: boolean;
  verifier?: {
    command: string[];
  };
  source?: string;
  metadata?: Record<string, unknown>;
  inputArtifacts?: string[];
}

export interface CoordinatorQueueFromRequestOutput {
  runId: string;
  workflowTemplateId: string;
  repoPath: string;
  request: string;
  status: string;
  statusMessage: string;
}

export interface SystemNotificationInput {
  title: string;
  message: string;
  urgency?: "low" | "normal" | "critical";
}

export interface SystemNotificationOutput {
  artifactPath: string;
  title: string;
  urgency: "low" | "normal" | "critical";
}

export interface SummaryNotificationInput {
  title?: string;
  items: unknown[];
  summaryStyle?: "short" | "detailed" | "action-items";
}

export interface SummaryNotificationOutput {
  summary: string;
  itemCount: number;
}

export function registerNotificationGmailTools(registry: ToolRegistryLike): void {
  registry.register<DashboardNotificationInput, DashboardNotificationOutput>({
    id: "notify.dashboard",
    actionType: "workspace-write",
    requiredAllowlist: ["notify:dashboard", "filesystem:workspace-write"],
    description: "Create an in-app dashboard notification artifact.",
    target: (input) => input.title,
    describeResult: (result) => result.artifactPath,
    handler: async (input, context) => createDashboardNotification(input, context)
  });

  registry.register<EmailDraftNotificationInput, EmailDraftNotificationOutput>({
    id: "notify.email-draft",
    actionType: "workspace-write",
    requiredAllowlist: ["notify:email-draft", "filesystem:workspace-write"],
    description: "Create an email draft artifact without sending it.",
    target: (input) => input.subject,
    describeResult: (result) => result.artifactPath,
    handler: async (input, context) => createEmailDraft(input, context)
  });

  registry.register<GmailCreateDraftInput, GmailCreateDraftOutput>({
    id: "gmail.create-draft",
    actionType: "external-write",
    requiredAllowlist: ["gmail:draft", "external-write"],
    description: "Create a Gmail draft through a connected OAuth account without sending it.",
    target: (input) => `${input.accountId}:${input.subject}`,
    describeResult: (result) => `${result.status} ${result.draftId}`,
    handler: async (input, context) => createGmailDraft(input, context)
  });

  registry.register<GmailSearchMessagesInput, GmailSearchMessagesOutput>({
    id: "gmail.search-messages",
    actionType: "external-read",
    requiredAllowlist: ["gmail:read", "external-read"],
    description: "Search Gmail messages through a connected read-only OAuth account.",
    target: (input) => `${input.accountId}:${input.query ?? input.labelIds?.join(",") ?? "mailbox"}`,
    describeResult: (result) => `${result.messages.length} message(s)`,
    handler: async (input, context) => searchGmailMessages(input, context)
  });

  registry.register<GmailReadMessageInput, GmailReadMessageOutput>({
    id: "gmail.read-message",
    actionType: "external-read",
    requiredAllowlist: ["gmail:read", "external-read"],
    description: "Read a Gmail message through a connected read-only OAuth account.",
    target: (input) => `${input.accountId}:${input.messageId}`,
    describeResult: (result) => result.id,
    handler: async (input, context) => readGmailMessage(input, context)
  });
}

export function registerEmailCoordinatorTools(registry: ToolRegistryLike): void {
  registry.register<EmailParseWorkRequestInput, EmailParseWorkRequestOutput>({
    id: "email.parse-work-request",
    actionType: "data-transform",
    requiredAllowlist: ["email:parse", "data:read"],
    description: "Parse a structured email body into a project work request for coordinator handoff.",
    target: (input) => input.subject ?? "email",
    describeResult: (result) => result.valid ? "valid work request" : `${result.errors.length} error(s)`,
    handler: async (input) => parseEmailWorkRequest(input)
  });

  registry.register<GmailProcessedCheckInput, GmailProcessedCheckOutput>({
    id: "gmail.check-processed",
    actionType: "workflow-control",
    requiredAllowlist: ["gmail:state", "store:read"],
    description: "Check persistent workflow state for a processed Gmail message id.",
    target: (input) => `${input.accountId}:${input.messageId}`,
    describeResult: (result) => result.processed ? "processed" : "new",
    handler: async (input, context) => checkGmailProcessed(input, context)
  });

  registry.register<GmailMarkProcessedInput, GmailMarkProcessedOutput>({
    id: "gmail.mark-processed",
    actionType: "workspace-write",
    requiredAllowlist: ["gmail:state", "store:write", "external-write"],
    description: "Mark a Gmail message id as processed in persistent workflow state and optionally on the Gmail message label.",
    target: (input) => `${input.accountId}:${input.messageId}`,
    describeResult: (result) => result.key,
    handler: async (input, context) => markGmailProcessed(input, context)
  });

  registry.register<CoordinatorQueueFromRequestInput, CoordinatorQueueFromRequestOutput>({
    id: "coordinator.queue-from-request",
    actionType: "workflow-control",
    requiredAllowlist: ["run:queue", "coordinator:queue"],
    description: "Queue coordinator-managed agent work from a structured workflow request.",
    target: (input) => input.projectPath ?? input.projectName ?? "coordinator",
    describeResult: (result) => `${result.workflowTemplateId}:${result.runId}`,
    handler: async (input, context) => queueCoordinatorWorkFromRequest(input, context)
  });

  registry.register<SystemNotificationInput, SystemNotificationOutput>({
    id: "notify.system",
    actionType: "workspace-write",
    requiredAllowlist: ["notify:system", "filesystem:workspace-write"],
    description: "Create a local system-notification request artifact.",
    target: (input) => input.title,
    describeResult: (result) => result.artifactPath,
    handler: async (input, context) => createSystemNotification(input, context)
  });

  registry.register<SummaryNotificationInput, SummaryNotificationOutput>({
    id: "notify.summary",
    actionType: "data-transform",
    requiredAllowlist: ["notify:summary"],
    description: "Summarize workflow results for notification.",
    target: (input) => input.title ?? "summary",
    describeResult: (result) => `${result.itemCount} item(s)`,
    handler: async (input) => summarizeNotification(input)
  });
}

async function createDashboardNotification(
  input: DashboardNotificationInput,
  context: ToolHandlerContext
): Promise<DashboardNotificationOutput> {
  const severity = input.severity ?? "info";
  const artifactStem = `${Date.now()}-${sanitizeArtifactSegment(input.title || "notification", 1)}`;
  const artifactPath = `notifications/${artifactStem}.json`;
  const assetPath = `notifications/${artifactStem}.md`;
  const output: DashboardNotificationOutput = {
    title: input.title,
    message: input.message,
    severity,
    artifactPath,
    assetPath
  };
  await context.workspace.writeArtifact(context.run, artifactPath, `${JSON.stringify(output, null, 2)}\n`);
  await context.workspace.writeArtifact(
    context.run,
    assetPath,
    `# ${input.title || "Workflow notification"}\n\n${input.message || ""}\n\nSeverity: ${severity}\n`
  );
  return output;
}

async function createEmailDraft(
  input: EmailDraftNotificationInput,
  context: ToolHandlerContext
): Promise<EmailDraftNotificationOutput> {
  const artifactPath = `notifications/email-drafts/${Date.now()}-${sanitizeArtifactSegment(input.subject || "draft", 1)}.json`;
  const draft = {
    to: input.to,
    subject: input.subject,
    body: input.body,
    attachments: input.attachments ?? [],
    createdAt: new Date().toISOString(),
    status: "draft"
  };
  await context.workspace.writeArtifact(context.run, artifactPath, `${JSON.stringify(draft, null, 2)}\n`);
  return {
    artifactPath,
    to: input.to,
    subject: input.subject
  };
}

async function createGmailDraft(
  input: GmailCreateDraftInput,
  context: ToolHandlerContext
): Promise<GmailCreateDraftOutput> {
  if (!context.oauth) {
    throw new Error("OAuth runtime is not configured for Gmail draft creation.");
  }
  if (!input.bodyText && !input.bodyHtml) {
    throw new Error("Gmail draft requires bodyText or bodyHtml.");
  }
  const accessToken = await context.oauth.getAccessToken(input.accountId, ["https://www.googleapis.com/auth/gmail.compose"]);
  const apiBaseUrl = input.apiBaseUrl ?? "https://gmail.googleapis.com";
  const userId = input.userId ?? "me";
  const response = await fetch(`${apiBaseUrl.replace(/\/+$/, "")}/gmail/v1/users/${encodeURIComponent(userId)}/drafts`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({
      message: {
        raw: encodeBase64Url(buildGmailMimeMessage(input))
      }
    })
  });
  const responseText = await response.text();
  if (!response.ok) {
    throw new Error(`Gmail draft creation failed with ${response.status}: ${responseText}`);
  }
  const parsed = JSON.parse(responseText) as { id?: string; message?: { id?: string } };
  if (!parsed.id) {
    throw new Error("Gmail draft response did not include a draft id.");
  }
  const artifactPath = `connectors/gmail/drafts/${Date.now()}-${sanitizeArtifactSegment(parsed.id, 1)}.json`;
  const receipt: GmailCreateDraftOutput & { to: string[]; subject: string; createdAt: string } = {
    accountId: input.accountId,
    draftId: parsed.id,
    messageId: parsed.message?.id,
    artifactPath,
    status: response.status,
    to: input.to,
    subject: input.subject,
    createdAt: new Date().toISOString()
  };
  await context.workspace.writeArtifact(context.run, artifactPath, `${JSON.stringify(receipt, null, 2)}\n`);
  return {
    accountId: receipt.accountId,
    draftId: receipt.draftId,
    messageId: receipt.messageId,
    artifactPath,
    status: receipt.status
  };
}

async function searchGmailMessages(
  input: GmailSearchMessagesInput,
  context: ToolHandlerContext
): Promise<GmailSearchMessagesOutput> {
  const accessToken = await getGmailReadAccessToken(input.accountId, context);
  const apiBaseUrl = input.apiBaseUrl ?? "https://gmail.googleapis.com";
  const userId = input.userId ?? "me";
  const listUrl = new URL(`${apiBaseUrl.replace(/\/+$/, "")}/gmail/v1/users/${encodeURIComponent(userId)}/messages`);
  if (input.query) {
    listUrl.searchParams.set("q", input.query);
  }
  for (const labelId of input.labelIds ?? []) {
    listUrl.searchParams.append("labelIds", labelId);
  }
  if (input.includeSpamTrash !== undefined) {
    listUrl.searchParams.set("includeSpamTrash", String(input.includeSpamTrash));
  }
  if (input.pageToken) {
    listUrl.searchParams.set("pageToken", input.pageToken);
  }
  const requestedMaxResults = Math.min(500, Math.max(1, Math.floor(input.maxResults ?? 10)));
  const hasExactSubject = Boolean(normalizedGmailExactSubject(input.exactSubject));
  listUrl.searchParams.set("maxResults", String(hasExactSubject ? Math.min(500, Math.max(50, requestedMaxResults * 10)) : requestedMaxResults));

  const listed = await fetchGmailJson<{
    messages?: Array<{ id: string; threadId: string }>;
    nextPageToken?: string;
    resultSizeEstimate?: number;
  }>(listUrl, accessToken, "Gmail message search");
  const messageSummaries = await Promise.all((listed.messages ?? []).map(async (message) => {
    const detail = await fetchGmailMessage({
      apiBaseUrl,
      userId,
      messageId: message.id,
      accessToken,
      format: "metadata",
      metadataHeaders: GMAIL_DEFAULT_METADATA_HEADERS
    });
    return summarizeGmailMessage(detail);
  }));
  const messages = filterGmailMessagesByExactSubject(messageSummaries, input.exactSubject).slice(0, requestedMaxResults);
  return {
    accountId: input.accountId,
    messages,
    nextPageToken: listed.nextPageToken,
    resultSizeEstimate: hasExactSubject ? messages.length : listed.resultSizeEstimate
  };
}

function filterGmailMessagesByExactSubject(messages: GmailMessageSummary[], exactSubject: string | undefined): GmailMessageSummary[] {
  const expected = normalizedGmailExactSubject(exactSubject);
  if (!expected) {
    return messages;
  }
  return messages.filter((message) => normalizedGmailExactSubject(message.headers.subject) === expected);
}

function normalizedGmailExactSubject(value: string | undefined): string {
  const trimmed = (value ?? "").trim().replace(/^["']|["']$/g, "");
  return trimmed.replace(/\s+/g, " ").toLowerCase();
}

async function readGmailMessage(
  input: GmailReadMessageInput,
  context: ToolHandlerContext
): Promise<GmailReadMessageOutput> {
  const accessToken = await getGmailReadAccessToken(input.accountId, context);
  const apiBaseUrl = input.apiBaseUrl ?? "https://gmail.googleapis.com";
  const userId = input.userId ?? "me";
  const format = input.format ?? "full";
  const metadataHeaders = format === "metadata"
    ? input.metadataHeaders && input.metadataHeaders.length > 0
      ? input.metadataHeaders
      : GMAIL_DEFAULT_METADATA_HEADERS
    : input.metadataHeaders;
  const message = await fetchGmailMessage({
    apiBaseUrl,
    userId,
    messageId: input.messageId,
    accessToken,
    format,
    metadataHeaders
  });
  const summary = summarizeGmailMessage(message);
  const bodies = format === "full" ? extractGmailBodies(message.payload) : {};
  return {
    accountId: input.accountId,
    ...summary,
    bodyText: bodies.bodyText,
    bodyHtml: bodies.bodyHtml,
    mimeType: message.payload?.mimeType
  };
}

function parseEmailWorkRequest(input: EmailParseWorkRequestInput): EmailParseWorkRequestOutput {
  const bodyText = usefulEmailBodyText(input.bodyText);
  const htmlText = input.bodyHtml ? stripEmailHtml(input.bodyHtml) : undefined;
  const rawFields = parseKeyedEmailFields(bodyText ?? htmlText ?? "");
  const fallbackRawFields = Object.keys(rawFields).length === 0 && bodyText && htmlText
    ? parseKeyedEmailFields(htmlText)
    : rawFields;
  const aliases = normalizedEmailFieldAliases(input.fieldAliases);
  const projectName = valueFromEmailFields(fallbackRawFields, aliases.projectName) ?? input.defaults?.projectName;
  const projectPath = valueFromEmailFields(fallbackRawFields, aliases.projectPath) ?? input.defaults?.projectPath;
  const request = valueFromEmailFields(fallbackRawFields, aliases.request);
  const workflowTemplateId = valueFromEmailFields(fallbackRawFields, aliases.workflowTemplateId) ?? input.defaults?.workflowTemplateId;
  const fields = parsedEmailCustomFields(fallbackRawFields, input.customFields);
  if (projectName) {
    fields.projectName = projectName;
  }
  if (projectPath) {
    fields.projectPath = projectPath;
  }
  if (request) {
    fields.request = request;
  }
  if (workflowTemplateId) {
    fields.workflowTemplateId = workflowTemplateId;
  }
  if (input.subject) {
    fields.subject = input.subject;
  }
  if (bodyText) {
    fields.bodyText = bodyText;
  }
  const errors: string[] = [];
  if (!bodyText && !htmlText && Object.keys(fallbackRawFields).length === 0) {
    errors.push("No email body text was available to parse.");
  }
  if (!projectName && !projectPath) {
    errors.push("No project name was found in the email, and no default project was configured.");
  }
  return {
    valid: errors.length === 0,
    projectName,
    projectPath,
    request,
    workflowTemplateId,
    subject: input.subject,
    bodyText,
    bodyHtml: input.bodyHtml,
    fields,
    errors,
    rawFields: fallbackRawFields
  };
}

function parsedEmailCustomFields(fields: Record<string, string>, customFields: EmailParseWorkRequestInput["customFields"] | undefined): Record<string, string> {
  const output: Record<string, string> = {};
  for (const customField of customFields ?? []) {
    const name = normalizeEmailVariableName(customField.name);
    const aliases = normalizeEmailAliasList(customField.aliases, []);
    if (!name || aliases.length === 0) {
      continue;
    }
    const value = valueFromEmailFields(fields, aliases);
    if (value !== undefined) {
      output[name] = value;
    }
  }
  return output;
}

function normalizeEmailVariableName(value: string | undefined): string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) {
    return "";
  }
  return trimmed.replace(/[^A-Za-z0-9_$]+/g, "_").replace(/^_+|_+$/g, "");
}

function usefulEmailBodyText(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) {
    return undefined;
  }
  return trimmed.toLowerCase() === "json" ? undefined : value;
}

function normalizedEmailFieldAliases(aliases: EmailParseWorkRequestInput["fieldAliases"] | undefined): Required<NonNullable<EmailParseWorkRequestInput["fieldAliases"]>> {
  return {
    projectName: normalizeEmailAliasList(aliases?.projectName, ["Project", "Project Name"]),
    projectPath: normalizeEmailAliasList(aliases?.projectPath, ["Project Path", "Path", "Directory"]),
    request: normalizeEmailAliasList(aliases?.request, ["Request", "Changes", "Change", "Task", "Instructions"]),
    workflowTemplateId: normalizeEmailAliasList(aliases?.workflowTemplateId, ["Workflow", "Workflow Template", "Workflow Template Id"])
  };
}

function normalizeEmailAliasList(configured: string[] | undefined, defaults: string[]): string[] {
  return Array.from(new Set((configured && configured.length > 0 ? configured : defaults).map(normalizeEmailFieldKey).filter(Boolean)));
}

function valueFromEmailFields(fields: Record<string, string>, aliases: string[]): string | undefined {
  for (const alias of aliases) {
    const value = fields[alias];
    if (value) {
      return value;
    }
  }
  return undefined;
}

async function checkGmailProcessed(
  input: GmailProcessedCheckInput,
  context: ToolHandlerContext
): Promise<GmailProcessedCheckOutput> {
  const namespace = input.namespace ?? "gmail-processed";
  const key = gmailProcessedKey(input.accountId, input.messageId);
  const value = await readPersistentToolState(context, namespace, key);
  return {
    accountId: input.accountId,
    messageId: input.messageId,
    namespace,
    key,
    processed: value !== undefined,
    value
  };
}

async function markGmailProcessed(
  input: GmailMarkProcessedInput,
  context: ToolHandlerContext
): Promise<GmailMarkProcessedOutput> {
  const namespace = input.namespace ?? "gmail-processed";
  const key = gmailProcessedKey(input.accountId, input.messageId);
  const labelName = gmailProcessedLabelName(input);
  const labelResult = labelName ? await addGmailProcessedLabel(input, context, labelName) : {};
  await writePersistentToolState(context, namespace, key, {
    accountId: input.accountId,
    messageId: input.messageId,
    labelName,
    labelId: labelResult.labelId,
    metadata: input.metadata ?? {},
    processedAt: new Date().toISOString()
  });
  return {
    accountId: input.accountId,
    messageId: input.messageId,
    namespace,
    key,
    processed: true,
    ...(labelName ? { labelName } : {}),
    ...labelResult
  };
}

function gmailProcessedLabelName(input: GmailMarkProcessedInput): string | undefined {
  const configured = input.labelName?.trim() || input.namespace?.trim();
  if (!configured || configured === "gmail-processed") {
    return undefined;
  }
  return configured.replace(/^label:/i, "").trim() || undefined;
}

async function addGmailProcessedLabel(
  input: GmailMarkProcessedInput,
  context: ToolHandlerContext,
  labelName: string
): Promise<{ labelId?: string }> {
  if (!context.oauth) {
    throw new Error("OAuth runtime is not configured for Gmail label updates.");
  }
  const accessToken = await context.oauth.getAccessToken(input.accountId, ["https://www.googleapis.com/auth/gmail.modify"]);
  const apiBaseUrl = input.apiBaseUrl ?? "https://gmail.googleapis.com";
  const userId = input.userId ?? "me";
  const labelId = await ensureGmailLabel(apiBaseUrl, userId, accessToken, labelName);
  const modifyUrl = new URL(`${apiBaseUrl.replace(/\/+$/, "")}/gmail/v1/users/${encodeURIComponent(userId)}/messages/${encodeURIComponent(input.messageId)}/modify`);
  await fetchGmailApiJson<{ id?: string }>(modifyUrl, accessToken, `Gmail message label update ${input.messageId}`, {
    method: "POST",
    body: {
      addLabelIds: [labelId]
    }
  });
  return { labelId };
}

async function ensureGmailLabel(apiBaseUrl: string, userId: string, accessToken: string, labelName: string): Promise<string> {
  const labelsUrl = new URL(`${apiBaseUrl.replace(/\/+$/, "")}/gmail/v1/users/${encodeURIComponent(userId)}/labels`);
  const existing = await fetchGmailApiJson<{ labels?: Array<{ id?: string; name?: string }> }>(labelsUrl, accessToken, "Gmail labels list");
  const match = (existing.labels ?? []).find((label) => label.name === labelName && label.id);
  if (match?.id) {
    return match.id;
  }
  const created = await fetchGmailApiJson<{ id?: string }>(labelsUrl, accessToken, `Gmail label create ${labelName}`, {
    method: "POST",
    body: {
      name: labelName,
      labelListVisibility: "labelShow",
      messageListVisibility: "show"
    }
  });
  if (!created.id) {
    throw new Error(`Gmail label create ${labelName} did not return a label id.`);
  }
  return created.id;
}

async function queueCoordinatorWorkFromRequest(
  input: CoordinatorQueueFromRequestInput,
  context: ToolHandlerContext
): Promise<CoordinatorQueueFromRequestOutput> {
  if (!context.coordinator) {
    throw new Error("Coordinator runtime is not configured for workflow handoff.");
  }
  return context.coordinator.queueFromRequest({
    ...input,
    repoPath: input.projectPath ?? context.run.repoPath
  });
}

async function readPersistentToolState(context: ToolHandlerContext, namespace: string, key: string): Promise<unknown | undefined> {
  if (context.state) {
    return context.state.get(namespace, key);
  }
  return readPersistentStoreValue(context, namespace, key);
}

async function writePersistentToolState(context: ToolHandlerContext, namespace: string, key: string, value: unknown): Promise<void> {
  if (context.state) {
    await context.state.set(namespace, key, value);
    return;
  }
  await writePersistentStoreValue(context, namespace, key, value);
}

function gmailProcessedKey(accountId: string, messageId: string): string {
  return `${sanitizeArtifactSegment(accountId, 1)}-${sanitizeArtifactSegment(messageId, 1)}`;
}

function parseKeyedEmailFields(body: string): Record<string, string> {
  const fields: Record<string, string> = {};
  let currentKey: string | undefined;
  for (const rawLine of body.replace(/\r\n/g, "\n").split("\n")) {
    const line = rawLine.trimEnd();
    const match = /^([A-Za-z][A-Za-z0-9 _-]{1,40})\s*:\s*(.*)$/.exec(line);
    if (match) {
      currentKey = normalizeEmailFieldKey(match[1]);
      fields[currentKey] = match[2].trim();
      continue;
    }
    if (currentKey && (rawLine.startsWith(" ") || rawLine.startsWith("\t") || line.trim().length > 0)) {
      fields[currentKey] = `${fields[currentKey]}${fields[currentKey] ? "\n" : ""}${line.trim()}`.trim();
    }
  }
  return fields;
}

function normalizeEmailFieldKey(value: string): string {
  return value.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
}

function stripEmailHtml(value: string): string {
  return value
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

async function getGmailReadAccessToken(accountId: string, context: ToolHandlerContext): Promise<string> {
  if (!context.oauth) {
    throw new Error("OAuth runtime is not configured for Gmail read access.");
  }
  return context.oauth.getAccessToken(accountId, ["https://www.googleapis.com/auth/gmail.readonly"]);
}

interface GmailApiMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailApiMessagePart;
}

interface GmailApiMessagePart {
  mimeType?: string;
  headers?: Array<{ name: string; value: string }>;
  body?: {
    data?: string;
    size?: number;
  };
  parts?: GmailApiMessagePart[];
}

async function fetchGmailMessage(input: {
  apiBaseUrl: string;
  userId: string;
  messageId: string;
  accessToken: string;
  format: "metadata" | "full";
  metadataHeaders?: string[];
}): Promise<GmailApiMessage> {
  const url = new URL(`${input.apiBaseUrl.replace(/\/+$/, "")}/gmail/v1/users/${encodeURIComponent(input.userId)}/messages/${encodeURIComponent(input.messageId)}`);
  url.searchParams.set("format", input.format);
  for (const header of input.metadataHeaders ?? []) {
    url.searchParams.append("metadataHeaders", header);
  }
  return fetchGmailJson<GmailApiMessage>(url, input.accessToken, `Gmail message read ${input.messageId}`);
}

async function fetchGmailJson<T>(url: URL, accessToken: string, operation: string): Promise<T> {
  return fetchGmailApiJson<T>(url, accessToken, operation);
}

async function fetchGmailApiJson<T>(
  url: URL,
  accessToken: string,
  operation: string,
  options: { method?: string; body?: unknown } = {}
): Promise<T> {
  const response = await fetch(url, {
    method: options.method ?? "GET",
    headers: {
      authorization: `Bearer ${accessToken}`,
      ...(options.body === undefined ? {} : { "content-type": "application/json" })
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) })
  });
  const responseText = await response.text();
  if (!response.ok) {
    throw new Error(`${operation} failed with ${response.status}: ${responseText}`);
  }
  return responseText ? JSON.parse(responseText) as T : {} as T;
}

function summarizeGmailMessage(message: GmailApiMessage): GmailMessageSummary {
  return {
    id: message.id,
    threadId: message.threadId,
    snippet: message.snippet,
    labelIds: message.labelIds ?? [],
    internalDate: message.internalDate,
    headers: normalizeGmailHeaders(message.payload?.headers ?? [])
  };
}

function normalizeGmailHeaders(headers: Array<{ name: string; value: string }>): Record<string, string> {
  const normalized: Record<string, string> = {};
  for (const header of headers) {
    normalized[header.name.toLowerCase()] = header.value;
  }
  return normalized;
}

function extractGmailBodies(part: GmailApiMessagePart | undefined): { bodyText?: string; bodyHtml?: string } {
  const textParts: string[] = [];
  const htmlParts: string[] = [];
  const visit = (current: GmailApiMessagePart | undefined): void => {
    if (!current) {
      return;
    }
    if (current.body?.data && current.mimeType === "text/plain") {
      textParts.push(decodeBase64UrlString(current.body.data));
    } else if (current.body?.data && current.mimeType === "text/html") {
      htmlParts.push(decodeBase64UrlString(current.body.data));
    }
    for (const child of current.parts ?? []) {
      visit(child);
    }
  };
  visit(part);
  return {
    bodyText: textParts.length > 0 ? textParts.join("\n") : undefined,
    bodyHtml: htmlParts.length > 0 ? htmlParts.join("\n") : undefined
  };
}

function decodeBase64UrlString(value: string): string {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf8");
}

function buildGmailMimeMessage(input: GmailCreateDraftInput): string {
  const headers = [
    ["To", input.to.join(", ")],
    ...(input.cc && input.cc.length > 0 ? [["Cc", input.cc.join(", ")]] : []),
    ...(input.bcc && input.bcc.length > 0 ? [["Bcc", input.bcc.join(", ")]] : []),
    ["Subject", input.subject],
    ["MIME-Version", "1.0"]
  ];
  const body = input.bodyHtml ?? input.bodyText ?? "";
  const contentType = input.bodyHtml ? "text/html; charset=UTF-8" : "text/plain; charset=UTF-8";
  return [
    ...headers.map(([key, value]) => `${key}: ${encodeMimeHeader(value)}`),
    `Content-Type: ${contentType}`,
    "Content-Transfer-Encoding: 8bit",
    "",
    body
  ].join("\r\n");
}

function encodeMimeHeader(value: string): string {
  return /[^\x20-\x7e]/.test(value) ? `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=` : value;
}

function encodeBase64Url(value: string): string {
  return Buffer.from(value, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function createSystemNotification(
  input: SystemNotificationInput,
  context: ToolHandlerContext
): Promise<SystemNotificationOutput> {
  const urgency = input.urgency ?? "normal";
  const artifactPath = `notifications/system/${Date.now()}-${sanitizeArtifactSegment(input.title || "notification", 1)}.json`;
  await context.workspace.writeArtifact(context.run, artifactPath, `${JSON.stringify({
    title: input.title,
    message: input.message,
    urgency,
    createdAt: new Date().toISOString()
  }, null, 2)}\n`);
  return {
    artifactPath,
    title: input.title,
    urgency
  };
}

function summarizeNotification(input: SummaryNotificationInput): SummaryNotificationOutput {
  const title = input.title ? `${input.title}\n` : "";
  const style = input.summaryStyle ?? "short";
  const lines = input.items.map((item, index) => {
    const value = typeof item === "string" ? item : JSON.stringify(item);
    return style === "action-items" ? `- [ ] ${value}` : `${index + 1}. ${value}`;
  });
  return {
    summary: `${title}${lines.join("\n")}`,
    itemCount: input.items.length
  };
}

function sanitizeArtifactSegment(value: string, fallbackIndex: number): string {
  const sanitized = value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return sanitized || `item-${fallbackIndex}`;
}
