import { execFile } from "node:child_process";
import { randomUUID, timingSafeEqual } from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { URL } from "node:url";
import { promisify } from "node:util";
import { z, ZodTypeAny } from "zod";

import { HarnessDatabase } from "../db/database";
import { HarnessService } from "../orchestrator";
import { selectDashboardRecentFailureRuns, selectDashboardSupportRuns } from "../orchestrator/dashboard-support-runs";
import { PolicyEngine } from "../policy";
import { approvalDecisionInputSchema } from "../shared/contracts";
import { createHarnessPaths } from "../shared/fs";
import { runIsActivelyRecoveringFromFailure } from "../shared/run-status";
import { AgentClientOperationClass, ProviderHealth, ProviderHealthCheckRecord, RunRecord, WORKER_PROVIDERS } from "../shared/types";
import { ControlPlaneConfig } from "./config";
import { ControlPlaneWorker } from "./worker";

export const STATIC_PROVIDER_MODELS: Record<string, string[]> = {
  codex: ["gpt-5.4-mini", "gpt-5.4", "gpt-5.3-codex", "gpt-5.2", "gpt-5.3-codex-spark"],
  "opencode-zen": ["opencode/big-pickle", "opencode/gpt-5-nano"],
  "opencode-go": ["alibaba-coding-plan/qwen3-coder-plus", "alibaba-coding-plan/qwen3-coder-next"]
};

const execFileAsync = promisify(execFile);
const CONTROL_PLANE_STARTED_AT = new Date().toISOString();
const CONTROL_PLANE_LOG_TAIL_BYTES = 12000;
const PROVIDER_CATALOG_CACHE_MS = 30_000;
const PROVIDER_HEALTH_CACHE_MS = 60_000;
export const CONTROL_PLANE_STATUS_CACHE_MS = 10_000;
const DEFAULT_MAX_JSON_BODY_BYTES = 1024 * 1024;
export const ATTACHMENT_MAX_JSON_BODY_BYTES = 8 * 1024 * 1024;
export const ATTACHMENT_MAX_MULTIPART_BODY_BYTES = 64 * 1024 * 1024;
export const LOCAL_UI_MUTATION_HEADER = "x-aegis-local-ui";
const SAFE_HTTP_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const providerCatalogCache = new Map<string, { checkedAt: number; value: CatalogCheck }>();
const providerHealthCache = new Map<string, { checkedAt: number; value: ProviderHealth; pending?: Promise<ProviderHealth> }>();

export type AuthContext = { role: "local" | "operator" | "agent" };

class ApiRequestBodyError extends Error {
  constructor(
    message: string,
    readonly statusCode: 400 | 413
  ) {
    super(message);
    this.name = "ApiRequestBodyError";
  }
}

export function json(response: http.ServerResponse, statusCode: number, payload: unknown): void {
  response.statusCode = statusCode;
  response.setHeader("content-type", "application/json");
  response.end(`${JSON.stringify(payload, null, 2)}\n`);
}

export function contractJson(
  response: http.ServerResponse,
  statusCode: number,
  payload: unknown,
  schema: ZodTypeAny,
  label: string,
  validateContracts: boolean
): void {
  if (validateContracts) {
    const result = schema.safeParse(payload);
    if (!result.success) {
      throw new Error(`Response contract validation failed for ${label}: ${result.error.message}`);
    }
  }

  return json(response, statusCode, payload);
}

export function shouldValidateContracts(): boolean {
  if (process.env.AGENT_HARNESS_VALIDATE_CONTRACTS === "1") {
    return true;
  }

  if (process.env.AGENT_HARNESS_VALIDATE_CONTRACTS === "0") {
    return false;
  }

  return process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test";
}

export function text(response: http.ServerResponse, statusCode: number, payload: string, contentType: string): void {
  response.statusCode = statusCode;
  response.setHeader("content-type", contentType);
  response.setHeader("cache-control", "no-store");
  response.end(payload);
}

export function streamControlPlaneEvents(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  service: HarnessService
): void {
  response.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive"
  });

  const send = (eventName: string, payload: unknown, id?: string) => {
    if (response.destroyed || response.writableEnded) {
      return;
    }
    if (id) {
      response.write(`id: ${id}\n`);
    }
    response.write(`event: ${eventName}\n`);
    response.write(`data: ${JSON.stringify(payload)}\n\n`);
  };
  let interval: NodeJS.Timeout | undefined;
  const closeStream = () => {
    if (interval) {
      clearInterval(interval);
      interval = undefined;
    }
    if (!response.destroyed && !response.writableEnded) {
      response.end();
    }
  };
  let lastCursor = eventStreamCursor(request, service);
  const sendTraceEvents = () => {
    try {
      const records = service.listTraceEventsAfterCursor(lastCursor, 100);
      for (const record of records) {
        lastCursor = Math.max(lastCursor, record.cursor);
        const { event } = record;
        send("trace", {
          id: event.id,
          type: event.type,
          timestamp: event.timestamp,
          cursor: record.cursor,
          data: event
        }, String(record.cursor));
      }
    } catch {
      closeStream();
    }
  };

  response.write("retry: 1000\n\n");
  send("notification-inbox", service.getNotificationInbox());
  sendTraceEvents();

  interval = setInterval(() => {
    sendTraceEvents();
  }, 2000);

  request.on("close", () => {
    closeStream();
  });
}

export function streamConversationRuntimeEvents(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  service: HarnessService,
  conversationId: string
): void {
  response.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive"
  });

  const send = (payload: unknown, id?: string) => {
    if (response.destroyed || response.writableEnded) {
      return;
    }
    if (id) {
      response.write(`id: ${id}\n`);
    }
    response.write("event: conversation-runtime-event\n");
    response.write(`data: ${JSON.stringify(payload)}\n\n`);
  };
  let interval: NodeJS.Timeout | undefined;
  const closeStream = () => {
    if (interval) {
      clearInterval(interval);
      interval = undefined;
    }
    if (!response.destroyed && !response.writableEnded) {
      response.end();
    }
  };
  let lastCursor = conversationRuntimeEventStreamCursor(request, service, conversationId);
  const sendRuntimeEvents = () => {
    try {
      const records = service.listConversationRuntimeEventsAfterCursor(conversationId, lastCursor, 100);
      for (const record of records) {
        lastCursor = Math.max(lastCursor, record.cursor);
        send({
          id: record.event.id,
          type: record.event.kind,
          timestamp: record.event.createdAt,
          cursor: record.cursor,
          data: record.event
        }, String(record.cursor));
      }
    } catch {
      closeStream();
    }
  };

  response.write("retry: 1000\n\n");
  sendRuntimeEvents();

  interval = setInterval(() => {
    sendRuntimeEvents();
  }, 1000);

  request.on("close", () => {
    closeStream();
  });
}

export function eventStreamCursor(request: http.IncomingMessage, service: HarnessService): number {
  const requestUrl = new URL(request.url ?? "/events", "http://localhost");
  if (requestUrl.searchParams.get("cursor") === "latest") {
    return service.getLatestTraceCursor();
  }
  const headerCursor = parseEventCursor(request.headers["last-event-id"]);
  const queryCursor = parseEventCursor(requestUrl.searchParams.get("cursor"));
  return Math.max(headerCursor, queryCursor);
}

export function conversationRuntimeEventStreamCursor(
  request: http.IncomingMessage,
  service: HarnessService,
  conversationId: string
): number {
  const requestUrl = new URL(request.url ?? "/", "http://localhost");
  if (requestUrl.searchParams.get("cursor") === "latest") {
    return service.getLatestConversationRuntimeEventCursor(conversationId);
  }
  const headerCursor = parseEventCursor(request.headers["last-event-id"]);
  const queryCursor = parseEventCursor(requestUrl.searchParams.get("cursor"));
  return Math.max(headerCursor, queryCursor);
}

export function parseEventCursor(value: string | string[] | null | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) {
    return 0;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return 0;
  }
  return Math.trunc(parsed);
}

export async function readBody(request: http.IncomingMessage, maxBytes = DEFAULT_MAX_JSON_BODY_BYTES): Promise<unknown> {
  const raw = await readRawBody(request, maxBytes, "JSON request body");
  if (raw.length === 0) {
    return {};
  }

  try {
    return JSON.parse(raw.toString("utf8")) as unknown;
  } catch {
    throw new ApiRequestBodyError("Malformed JSON request body.", 400);
  }
}

export async function readRawBody(request: http.IncomingMessage, maxBytes: number, label = "Request body"): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  const contentLength = parseContentLength(request.headers["content-length"]);
  if (contentLength !== undefined && contentLength > maxBytes) {
    request.resume();
    throw new ApiRequestBodyError(`${label} exceeds ${maxBytes} byte limit.`, 413);
  }

  for await (const chunk of request) {
    const buffer = Buffer.from(chunk);
    totalBytes += buffer.byteLength;
    if (totalBytes > maxBytes) {
      request.resume();
      throw new ApiRequestBodyError(`${label} exceeds ${maxBytes} byte limit.`, 413);
    }
    chunks.push(buffer);
  }

  return Buffer.concat(chunks);
}

export function parseMultipartFormData(
  body: Buffer,
  contentType: string | string[] | undefined
): Array<{ fieldName: string; filename?: string; mimeType?: string; bytes: Buffer }> {
  const rawContentType = Array.isArray(contentType) ? contentType[0] : contentType;
  const boundary = multipartBoundaryFromContentType(rawContentType);
  if (!boundary) {
    throw new ApiRequestBodyError("Multipart request is missing a boundary.", 400);
  }

  const delimiter = Buffer.from(`--${boundary}`);
  const prefixedDelimiter = Buffer.from(`\r\n--${boundary}`);
  const parts: Array<{ fieldName: string; filename?: string; mimeType?: string; bytes: Buffer }> = [];
  let cursor = body.indexOf(delimiter);
  if (cursor < 0) {
    throw new ApiRequestBodyError("Malformed multipart request body.", 400);
  }

  while (cursor >= 0) {
    cursor += cursor === 0 ? delimiter.length : prefixedDelimiter.length;
    if (body.subarray(cursor, cursor + 2).toString("utf8") === "--") {
      break;
    }
    if (body.subarray(cursor, cursor + 2).toString("utf8") === "\r\n") {
      cursor += 2;
    }

    const headersEnd = body.indexOf(Buffer.from("\r\n\r\n"), cursor);
    if (headersEnd < 0) {
      throw new ApiRequestBodyError("Malformed multipart part headers.", 400);
    }
    const headers = parseMultipartPartHeaders(body.subarray(cursor, headersEnd).toString("utf8"));
    const disposition = headers.get("content-disposition") ?? "";
    const dispositionParams = parseContentDispositionParams(disposition);
    const fieldName = dispositionParams.name;
    if (!fieldName) {
      throw new ApiRequestBodyError("Multipart part is missing a field name.", 400);
    }

    const contentStart = headersEnd + 4;
    const nextDelimiter = body.indexOf(prefixedDelimiter, contentStart);
    if (nextDelimiter < 0) {
      throw new ApiRequestBodyError("Malformed multipart request boundary.", 400);
    }
    parts.push({
      fieldName,
      filename: dispositionParams.filename,
      mimeType: headers.get("content-type") || undefined,
      bytes: body.subarray(contentStart, nextDelimiter)
    });
    cursor = nextDelimiter;
  }

  return parts;
}

export function parseContentLength(value: string | string[] | undefined): number | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

function multipartBoundaryFromContentType(value: string | undefined): string | undefined {
  const match = /(?:^|;\s*)boundary=(?:"([^"]+)"|([^;]+))/i.exec(value ?? "");
  return (match?.[1] ?? match?.[2])?.trim();
}

function parseMultipartPartHeaders(value: string): Map<string, string> {
  const headers = new Map<string, string>();
  for (const line of value.split("\r\n")) {
    const separator = line.indexOf(":");
    if (separator <= 0) {
      continue;
    }
    headers.set(line.slice(0, separator).trim().toLowerCase(), line.slice(separator + 1).trim());
  }
  return headers;
}

function parseContentDispositionParams(value: string): { name?: string; filename?: string } {
  const params: { name?: string; filename?: string } = {};
  for (const part of value.split(";").slice(1)) {
    const separator = part.indexOf("=");
    if (separator <= 0) {
      continue;
    }
    const key = part.slice(0, separator).trim().toLowerCase();
    const raw = part.slice(separator + 1).trim();
    const parsed = raw.startsWith("\"") && raw.endsWith("\"")
      ? raw.slice(1, -1).replace(/\\"/g, "\"")
      : raw;
    if (key === "name") {
      params.name = parsed;
    } else if (key === "filename") {
      params.filename = parsed;
    }
  }
  return params;
}

export function extractReviewerNote(body: unknown): string | undefined {
  if (body == null || typeof body !== "object" || Array.isArray(body)) {
    return undefined;
  }

  const value = (body as { note?: unknown; reviewerNote?: unknown }).reviewerNote ?? (body as { note?: unknown }).note;
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

export function extractApprovalDecisionInput(body: unknown): Record<string, unknown> {
  if (body == null || typeof body !== "object" || Array.isArray(body)) {
    return approvalDecisionInputSchema.parse({});
  }

  const payload = body as Record<string, unknown>;
  return approvalDecisionInputSchema.parse({
    actorType: payload.actorType,
    reviewedEvidence: payload.reviewedEvidence,
    reviewedHashes: payload.reviewedHashes,
    reviewedPolicyClass: payload.reviewedPolicyClass,
    reviewerNote: extractReviewerNote(body)
  });
}

export function statusCodeForApiError(error: unknown): number {
  if (error instanceof ApiRequestBodyError) {
    return error.statusCode;
  }
  if (error instanceof z.ZodError) {
    return 400;
  }
  const message = error instanceof Error ? error.message : "";
  if (message.includes("requires a human decision")) {
    return 403;
  }
  if (message.includes("requires reviewedEvidence")) {
    return 400;
  }
  if (/not found/i.test(message)) {
    return 404;
  }
  if (
    message.includes("Unknown tool allowlist") ||
    message.includes("Unknown skill id") ||
    message.includes("Unknown allowed policy class") ||
    message.includes("Unknown approval policy class") ||
    message.includes("must be included in allowedPolicyClasses")
  ) {
    return 400;
  }
  return 500;
}

export function unauthorized(response: http.ServerResponse): void {
  response.statusCode = 401;
  response.setHeader("content-type", "application/json");
  response.setHeader("www-authenticate", 'Bearer realm="aegis"');
  response.end(
    `${JSON.stringify(
      {
        error: "Unauthorized"
      },
      null,
      2
    )}\n`
  );
}

export function forbidden(response: http.ServerResponse, message: string): void {
  response.statusCode = 403;
  response.setHeader("content-type", "application/json");
  response.end(
    `${JSON.stringify(
      {
        error: message
      },
      null,
      2
    )}\n`
  );
}

export function canServeStaticUi(request: http.IncomingMessage, config: ControlPlaneConfig): boolean {
  const authContext = authenticateRequest(request, config);
  return config.staticUiMode === "local-public" || authContext?.role === "operator" || authContext?.role === "local";
}

export function authenticateRequest(request: http.IncomingMessage, config: ControlPlaneConfig): AuthContext | undefined {
  if (!config.authRequired) {
    return { role: "local" };
  }

  const authorization = request.headers.authorization;

  if (!authorization?.startsWith("Bearer ")) {
    return undefined;
  }

  const token = authorization.slice("Bearer ".length);
  if (config.token && safeEqual(token, config.token)) {
    return { role: "operator" };
  }
  if (config.agentToken && safeEqual(token, config.agentToken)) {
    return { role: "agent" };
  }
  return undefined;
}

export function isOperationAllowedForAuthContext(authContext: AuthContext, operationClass: AgentClientOperationClass): boolean {
  if (authContext.role === "local" || authContext.role === "operator") {
    return true;
  }

  return operationClass === "agent-readable" || operationClass === "agent-steering";
}

export function localBrowserMutationBoundaryViolation(
  request: http.IncomingMessage,
  requestUrl: URL,
  authContext: AuthContext,
  config: ControlPlaneConfig
): string | undefined {
  const method = (request.method ?? "GET").toUpperCase();
  if (SAFE_HTTP_METHODS.has(method) || authContext.role !== "local") {
    return undefined;
  }

  const origin = headerValue(request.headers.origin);
  const referer = headerValue(request.headers.referer);
  const secFetchSite = headerValue(request.headers["sec-fetch-site"])?.toLowerCase();
  const localUiHeader = headerValue(request.headers[LOCAL_UI_MUTATION_HEADER]);
  const browserOriginated = Boolean(origin || referer || secFetchSite || localUiHeader);
  if (!browserOriginated) {
    return undefined;
  }

  if (!isAllowedLocalBrowserHost(requestUrl.hostname, config)) {
    return "Browser-originated mutation requires a localhost Host header.";
  }

  if (secFetchSite === "cross-site") {
    return "Cross-origin browser mutation blocked.";
  }

  if (origin && !sameOrigin(origin, requestUrl)) {
    return "Cross-origin browser mutation blocked.";
  }

  if (referer && !sameOrigin(referer, requestUrl)) {
    return "Cross-origin browser mutation blocked.";
  }

  if (localUiHeader !== "1") {
    return "Browser-originated mutation requires the Aegis local UI header.";
  }

  return undefined;
}

export function classifyApiOperation(method: string, segments: string[]): AgentClientOperationClass {
  if (method === "GET") {
    if (segments.length === 2 && segments[0] === "control-plane" && segments[1] === "logs") {
      return "operator-only";
    }
    if (segments.length === 2 && segments[0] === "control-plane" && segments[1] === "backup-manifest") {
      return "operator-only";
    }
    if (segments[0] === "secrets") {
      return "operator-only";
    }
    if (segments[0] === "oauth") {
      return "operator-only";
    }
    if (segments[0] === "plaid") {
      return "operator-only";
    }
    return "agent-readable";
  }

  if (method === "POST") {
    if (segments.length === 2 && segments[0] === "control-plane" && segments[1] === "restore-verification") {
      return "operator-only";
    }
    if (segments[0] === "secrets") {
      return "operator-only";
    }
    if (segments[0] === "oauth") {
      return "operator-only";
    }
    if (segments[0] === "plaid") {
      return "operator-only";
    }
    if (segments[0] === "notifications") {
      return "operator-only";
    }
    if (segments[0] === "approvals") {
      return "human-only";
    }
    if (segments[0] === "agent-profile-changes") {
      return "human-only";
    }
    if (segments[0] === "model-routing" && segments[1] === "policies") {
      return "human-only";
    }
    if (segments[0] === "automations") {
      return segments[2] === "trigger" ? "agent-steering" : "human-only";
    }
    if (segments[0] === "automation-webhooks") {
      return "agent-steering";
    }
    if (segments[0] === "memory") {
      return "human-only";
    }
    if (segments[0] === "audio-sessions") {
      return "human-only";
    }
    if (segments.length === 3 && segments[0] === "providers" && segments[2] === "health-check") {
      return "agent-readable";
    }
    if (segments.length === 2 && segments[0] === "coordinator" && segments[1] === "runs") {
      return "agent-steering";
    }
    if (segments.length === 1 && segments[0] === "runs") {
      return "agent-steering";
    }
    if (segments.length === 2 && segments[0] === "runs" && segments[1] === "archive") {
      return "operator-only";
    }
    if (segments.length === 3 && segments[0] === "runs" && segments[2] === "delete") {
      return "blocked";
    }
    if (
      segments.length === 3 &&
      segments[0] === "runs" &&
      (segments[2] === "retry" || segments[2] === "pause" || segments[2] === "resume" || segments[2] === "cancel" || segments[2] === "coordinator-report")
    ) {
      return "agent-steering";
    }
    if (segments.length === 3 && segments[0] === "task-sessions" && (segments[2] === "guidance" || segments[2] === "stop")) {
      return "agent-steering";
    }
    if (segments.length === 2 && segments[0] === "coordinator" && segments[1] === "conversations") {
      return "agent-steering";
    }
    if (segments.length === 4 && segments[0] === "coordinator" && segments[1] === "conversations") {
      return "agent-steering";
    }
    if (segments.length === 2 && segments[0] === "model-routing" && segments[1] === "preview") {
      return "agent-readable";
    }
  }

  return "operator-only";
}

function headerValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    return value[0];
  }
  return value;
}

function sameOrigin(value: string, requestUrl: URL): boolean {
  try {
    return new URL(value).origin === requestUrl.origin;
  } catch {
    return false;
  }
}

function isAllowedLocalBrowserHost(hostname: string, config: ControlPlaneConfig): boolean {
  if (!config.isLocalHost) {
    return false;
  }

  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (normalized === "localhost" || normalized === "::1") {
    return true;
  }

  return /^127(?:\.\d{1,3}){3}$/.test(normalized);
}

export function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);

  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export function isWorkerProvider(value: string): value is RunRecord["workerProvider"] {
  return WORKER_PROVIDERS.includes(value as RunRecord["workerProvider"]);
}

export async function buildControlPlaneStatus(
  service: HarnessService,
  config: ControlPlaneConfig,
  worker: ControlPlaneWorker | undefined,
  options: { includeAllRuns?: boolean; redactProviderCredentials?: boolean } = {}
): Promise<Record<string, unknown>> {
  const activeRuns = service.listRuns();
  const historyRuns = service.listHistory();
  const dashboardRuns = selectDashboardSupportRuns(activeRuns, { includeAll: options.includeAllRuns });
  const failureRuns = selectDashboardRecentFailureRuns([...activeRuns, ...historyRuns], {
    includeAll: options.includeAllRuns,
    limit: 25
  });
  const runStatusCounts = countRunsByStatus(activeRuns);
  const dashboardRunHealth = dashboardRuns.map((run) => buildRunHealth(service, run));
  const pendingApprovalCount = dashboardRunHealth.reduce((count, run) => count + run.pendingApprovalCount, 0);
  const queueTotals = dashboardRunHealth.reduce(
    (counts, run) => ({
      pending: counts.pending + run.queueCounts.pending,
      running: counts.running + run.queueCounts.running,
      retryScheduled: counts.retryScheduled + run.queueCounts.retry_scheduled,
      blocked: counts.blocked + run.queueCounts.blocked
    }),
    {
      pending: 0,
      running: 0,
      retryScheduled: 0,
      blocked: 0
    }
  );
  const logPaths = buildControlPlaneLogPaths(config);

  return {
    name: "aegis",
    mode: "local-personal-automation-control-plane",
    generatedAt: new Date().toISOString(),
    server: {
      host: config.host,
      port: config.port,
      dataDir: config.dataDir,
      workflowDir: config.workflowDir,
      skillDir: config.skillDir,
      authRequired: config.authRequired,
      staticUiMode: config.staticUiMode,
      publicHttps: "planned-behind-reverse-proxy",
      startedAt: CONTROL_PLANE_STARTED_AT,
      uptimeMs: Date.now() - Date.parse(CONTROL_PLANE_STARTED_AT),
      logs: {
        stdoutPath: logPaths.stdout,
        stderrPath: logPaths.stderr,
        stdoutTailUrl: "/control-plane/logs?stream=stdout",
        stderrTailUrl: "/control-plane/logs?stream=stderr",
        tailBytes: CONTROL_PLANE_LOG_TAIL_BYTES
      }
    },
    worker: buildWorkerHealth(worker),
    runs: {
      activeCount: activeRuns.length,
      historyCount: historyRuns.length,
      byStatus: runStatusCounts,
      pendingApprovalCount,
      recentFailures: buildRecentFailures(service, failureRuns),
      activeRuns: dashboardRunHealth
    },
    queue: {
      totals: queueTotals,
      byRun: dashboardRunHealth.map((run) => ({
        runId: run.runId,
        status: run.status,
        currentCheckpoint: run.currentCheckpoint,
        queueCounts: run.queueCounts,
        activeJob: run.activeJob,
        blockedReason: run.blockedReason
      }))
    },
    providers: await buildProviderHealth(service, [...activeRuns, ...historyRuns].slice(0, 25), {
      redactCredentials: options.redactProviderCredentials
    }),
    riskBoundary: buildRiskBoundaryStatus()
  };
}

export function buildControlPlaneLogPaths(config: ControlPlaneConfig): { stdout: string; stderr: string } {
  return {
    stdout: path.join(config.dataDir, ".agent-harness", "logs", "control-plane.out.log"),
    stderr: path.join(config.dataDir, ".agent-harness", "logs", "control-plane.err.log")
  };
}

export function buildWorkerHealth(worker: ControlPlaneWorker | undefined): Record<string, unknown> {
  if (!worker) {
    return {
      mode: "api-only",
      state: "disabled",
      running: false,
      stopped: true,
      totalProcessed: 0,
      lastProcessed: 0
    };
  }

  const status = worker.getStatus();
  return {
    ...status,
    state: status.stopped ? "stopped" : status.running ? "running" : "idle"
  };
}

export function buildRunHealth(service: HarnessService, run: RunRecord): {
  runId: string;
  displayName: string;
  workflowTemplateId: string;
  status: RunRecord["status"];
  currentStage: RunRecord["currentStage"];
  currentCheckpoint: string;
  workerProvider: RunRecord["workerProvider"];
  workerModel?: string;
  queueCounts: Record<string, number>;
  pendingApprovalCount: number;
  activeJob?: unknown;
  blockedReason?: string;
  lastFailure?: unknown;
} {
  const detail = service.getRun(run.id);

  return {
    runId: run.id,
    displayName: run.displayName,
    workflowTemplateId: run.workflowTemplateId,
    status: run.status,
    currentStage: run.currentStage,
    currentCheckpoint: detail.summary.currentCheckpoint,
    workerProvider: run.workerProvider,
    workerModel: run.workerModel,
    queueCounts: detail.summary.queueCounts,
    pendingApprovalCount: detail.summary.pendingApprovalCount,
    activeJob: detail.summary.activeJob,
    blockedReason: detail.summary.blockedReason,
    lastFailure: detail.summary.lastFailure
  };
}

export function buildRecentFailures(
  service: HarnessService,
  runs: RunRecord[]
): Array<{ runId: string; displayName: string; reason: string; source: string; timestamp?: string }> {
  const failures: Array<{ runId: string; displayName: string; reason: string; source: string; timestamp?: string }> = [];

  for (const run of runs) {
    try {
      const details = service.getRun(run.id);
      const failure = details.summary.lastFailure;
      if (failure && !runIsActivelyRecoveringFromFailure(run, details.summary)) {
        failures.push({
          runId: run.id,
          displayName: run.displayName,
          reason: failure.reason,
          source: failure.source,
          timestamp: failure.timestamp
        });
      }
    } catch {
      // Ignore runs that disappear between list and summary reads.
    }
  }

  return failures
    .sort((left, right) => String(right.timestamp ?? "").localeCompare(String(left.timestamp ?? "")))
    .slice(0, 10);
}

export async function buildProviderHealth(
  service: HarnessService,
  runs: RunRecord[],
  options: { redactCredentials?: boolean } = {}
): Promise<Record<string, ProviderHealth>> {
  const [codex, ollama, openCodeZen, openCodeGo] = await Promise.all([
    checkProviderHealth(service, "codex"),
    checkProviderHealth(service, "ollama"),
    checkProviderHealth(service, "opencode-zen"),
    checkProviderHealth(service, "opencode-go")
  ]);
  const health = {
    codex,
    ollama,
    "opencode-zen": openCodeZen,
    "opencode-go": openCodeGo
  };

  for (const run of runs) {
    let latest = undefined;
    try {
      latest = service.getRun(run.id).summary.latestModelCall;
    } catch {
      latest = undefined;
    }

    if (latest?.status === "failed") {
      health[latest.provider] = classifyProviderFailure(health[latest.provider], latest.error ?? latest.summary ?? "");
    }
  }

  if (!options.redactCredentials) {
    return health;
  }

  return Object.fromEntries(
    Object.entries(health).map(([provider, providerHealth]) => [provider, redactProviderCredentialHealth(providerHealth)])
  ) as Record<string, ProviderHealth>;
}

export async function checkProviderHealth(
  service: HarnessService,
  provider: RunRecord["workerProvider"],
  forceCatalogRefresh = false
): Promise<ProviderHealth> {
  if (!forceCatalogRefresh) {
    const cached = providerHealthCache.get(provider);
    if (cached && Date.now() - cached.checkedAt < PROVIDER_HEALTH_CACHE_MS) {
      return refreshProviderHealthCredential(service, cached.value);
    }
    if (cached?.pending) {
      return cached.pending.then((value) => refreshProviderHealthCredential(service, value));
    }
    const pending = checkProviderHealthUncached(service, provider, false).then((value) => {
      providerHealthCache.set(provider, {
        checkedAt: Date.now(),
        value
      });
      return value;
    }).catch((error) => {
      providerHealthCache.delete(provider);
      throw error;
    });
    providerHealthCache.set(provider, {
      checkedAt: cached?.checkedAt ?? 0,
      value: cached?.value ?? providerUnknownHealth(provider),
      pending
    });
    return pending;
  }
  return checkProviderHealthUncached(service, provider, true).then((value) => {
    providerHealthCache.set(provider, {
      checkedAt: Date.now(),
      value
    });
    return value;
  });
}

function refreshProviderHealthCredential(
  service: HarnessService,
  health: ProviderHealth
): ProviderHealth {
  return {
    ...health,
    credential: providerCredentialHealth(service, health.provider, health.credential.required)
  };
}

async function checkProviderHealthUncached(
  service: HarnessService,
  provider: RunRecord["workerProvider"],
  forceCatalogRefresh = false
): Promise<ProviderHealth> {
  switch (provider) {
    case "codex":
      return checkCodexHealth(service, forceCatalogRefresh);
    case "ollama":
      return checkOllamaHealth(service);
    case "opencode-zen":
    case "opencode-go":
      return checkOpenCodeHealth(service, provider, forceCatalogRefresh);
  }
}

function providerUnknownHealth(provider: RunRecord["workerProvider"]): ProviderHealth {
  return {
    provider,
    status: "unknown",
    readiness: "unavailable",
    configured: false,
    execution: provider === "ollama" ? "http-local" : provider === "codex" ? "cli" : "cli",
    executionAvailable: false,
    defaultModel: provider === "ollama"
      ? "qwen3-coder:480b-cloud"
      : provider === "codex"
      ? STATIC_PROVIDER_MODELS.codex[0]
      : STATIC_PROVIDER_MODELS[provider][0],
    detail: "Provider health check is pending.",
    credential: {
      required: false,
      status: "not-required",
      secretIds: [],
      detail: "Provider health check is pending."
    },
    catalogSource: "unavailable",
    modelCount: 0,
    modelsPreview: [],
    lastCheckedAt: new Date().toISOString()
  };
}

export function recordProviderHealthCheck(config: ControlPlaneConfig, health: ProviderHealth): void {
  const database = new HarnessDatabase(providerHealthDatabasePath(config));
  try {
    database.createProviderHealthCheckRecord({
      ...health,
      id: `phc_${randomUUID()}`,
      createdAt: new Date().toISOString()
    });
  } finally {
    database.close();
  }
}

export function listProviderHealthHistory(
  config: ControlPlaneConfig,
  provider: RunRecord["workerProvider"],
  rawLimit: string | null
): ProviderHealthCheckRecord[] {
  const database = new HarnessDatabase(providerHealthDatabasePath(config));
  try {
    return database.listProviderHealthCheckRecords({
      provider,
      limit: parseProviderHealthHistoryLimit(rawLimit)
    });
  } finally {
    database.close();
  }
}

export function providerHealthDatabasePath(config: ControlPlaneConfig): string {
  return createHarnessPaths(config.dataDir).dbPath;
}

export function parseProviderHealthHistoryLimit(rawLimit: string | null): number | undefined {
  if (!rawLimit) {
    return undefined;
  }

  const limit = Number(rawLimit);
  return Number.isInteger(limit) && limit > 0 ? limit : undefined;
}

export async function checkCodexHealth(service: HarnessService, forceCatalogRefresh = false): Promise<ProviderHealth> {
  const checkedAt = new Date().toISOString();
  const binaryPath = resolveCodexBin();
  const fallback = STATIC_PROVIDER_MODELS.codex;
  const catalog = await readCachedCatalog("codex", readCodexCatalog, forceCatalogRefresh);
  const status = catalog.source === "live" ? "available" : catalog.status;

  return {
    provider: "codex",
    status,
    readiness: providerReadiness(status, catalog.source),
    configured: catalog.source === "live",
    execution: "cli",
    executionAvailable: catalog.source === "live",
    defaultModel: fallback[0],
    detail: catalog.detail,
    credential: providerCredentialHealth(service, "codex", false),
    catalogSource: catalog.source,
    modelCount: catalog.models.length,
    modelsPreview: catalog.models.slice(0, 8),
    lastCheckedAt: checkedAt,
    lastError: catalog.error,
    binaryPath
  };
}

export async function checkOllamaHealth(service: HarnessService): Promise<ProviderHealth> {
  const checkedAt = new Date().toISOString();
  const credential = providerCredentialHealth(service, "ollama", false);
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1500);
    const res = await fetch("http://127.0.0.1:11434/api/tags", { signal: controller.signal });
    clearTimeout(timeout);

    if (!res.ok) {
      return {
        provider: "ollama",
        status: "unknown",
        readiness: "unavailable",
        configured: false,
        execution: "http-local",
        executionAvailable: false,
        defaultModel: "qwen3-coder:480b-cloud",
        detail: `Ollama tags endpoint returned ${res.status}.`,
        credential,
        catalogSource: "unavailable",
        modelCount: 0,
        modelsPreview: [],
        lastCheckedAt: checkedAt
      };
    }

    const data = (await res.json()) as { models?: Array<{ name?: string }> };
    const models = (data.models ?? []).map((model) => model.name).filter((name): name is string => typeof name === "string");
    return {
      provider: "ollama",
      status: "available",
      readiness: "ready",
      configured: true,
      execution: "http-local",
      executionAvailable: true,
      defaultModel: "qwen3-coder:480b-cloud",
      detail: "Ollama local API is reachable.",
      credential,
      catalogSource: "live",
      modelCount: models.length,
      modelsPreview: models.slice(0, 8),
      lastCheckedAt: checkedAt
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      provider: "ollama",
      status: "not-running",
      readiness: "unavailable",
      configured: false,
      execution: "http-local",
      executionAvailable: false,
      defaultModel: "qwen3-coder:480b-cloud",
      detail: `Ollama local API is not reachable: ${message}`,
      credential,
      catalogSource: "unavailable",
      modelCount: 0,
      modelsPreview: [],
      lastCheckedAt: checkedAt,
      lastError: message
    };
  }
}

export async function checkOpenCodeHealth(
  service: HarnessService,
  provider: "opencode-zen" | "opencode-go",
  forceCatalogRefresh = false
): Promise<ProviderHealth> {
  const checkedAt = new Date().toISOString();
  const fallback = STATIC_PROVIDER_MODELS[provider] ?? ["default"];
  const catalog = await readCachedCatalog(provider, () => readOpenCodeCatalog(provider), forceCatalogRefresh);
  const status = catalog.source === "live" ? "available" : catalog.status;
  return {
    provider,
    status,
    readiness: providerReadiness(status, catalog.source),
    configured: catalog.source === "live",
    execution: "cli",
    executionAvailable: catalog.source === "live",
    defaultModel: fallback[0],
    detail: catalog.detail,
    credential: providerCredentialHealth(service, provider, false),
    catalogSource: catalog.source,
    modelCount: catalog.models.length,
    modelsPreview: catalog.models.slice(0, 8),
    lastCheckedAt: checkedAt,
    lastError: catalog.error,
    binaryPath: resolveOpenCodeBin()
  };
}

export function classifyProviderSetupError(error: unknown, fallback: string): { status: string; detail: string } {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("ENOENT") || message.includes("not found")) {
    return {
      status: "not-installed",
      detail: message
    };
  }

  return {
    status: "unknown",
    detail: message || fallback
  };
}

export function providerReadiness(status: string, catalogSource: "live" | "fallback" | "unavailable"): ProviderHealth["readiness"] {
  if (status === "available" && catalogSource === "live") {
    return "ready";
  }
  if (status === "auth-error" || status === "rate-limited" || catalogSource === "fallback") {
    return "degraded";
  }
  return "unavailable";
}

export function providerCredentialHealth(
  service: HarnessService,
  provider: RunRecord["workerProvider"],
  required: boolean
): ProviderHealth["credential"] {
  const records = service
    .listSecrets({ status: "present" })
    .filter((record) => record.provider === provider || providerSecretAliasMatches(provider, record.provider));
  if (records.length > 0) {
    return {
      required,
      status: "present",
      secretIds: records.map((record) => record.id),
      detail: "Credential material is present in the local secret registry."
    };
  }
  if (!required && (provider === "codex" || provider === "opencode-zen" || provider === "opencode-go")) {
    return {
      required,
      status: "external-cli-auth",
      secretIds: [],
      detail: "No registry secret is present; provider may still work through its external CLI auth state."
    };
  }

  return {
    required,
    status: required ? "missing" : "not-required",
    secretIds: [],
    detail: required ? "Required credential material is missing." : "No registry credential is required for this local provider."
  };
}

function redactProviderCredentialHealth(health: ProviderHealth): ProviderHealth {
  return {
    ...health,
    credential: {
      required: health.credential.required,
      status: "redacted",
      secretIds: [],
      detail: "Credential status and secret identifiers are operator-only."
    }
  };
}

export function providerSecretAliasMatches(provider: RunRecord["workerProvider"], secretProvider: string | undefined): boolean {
  if (!secretProvider) {
    return false;
  }
  if (provider === "codex") {
    return secretProvider === "openai";
  }
  if (provider === "opencode-zen" || provider === "opencode-go") {
    return secretProvider === "generic";
  }
  return false;
}

export function classifyProviderFailure(
  current: ProviderHealth,
  error: string
): ProviderHealth {
  const normalized = error.toLowerCase();
  const status =
    normalized.includes("token") || normalized.includes("unauthorized") || normalized.includes("auth")
      ? "auth-error"
      : normalized.includes("rate limit") ||
          normalized.includes("rate-limit") ||
          normalized.includes("usage limit") ||
          normalized.includes("weekly limit") ||
          normalized.includes("quota") ||
          normalized.includes("429")
        ? "rate-limited"
        : current.status;

  return {
    ...current,
    status,
    readiness: providerReadiness(status, current.catalogSource),
    lastError: error.slice(0, 1000)
  };
}

export function buildRiskBoundaryStatus(): Record<string, unknown> {
  const policy = new PolicyEngine();
  const actionTypes = [
    "workspace-write",
    "external-write",
    "repo-write",
    "self-development",
    "purchase",
    "trade",
    "tax-advice",
    "network-change",
    "device-control",
    "self-extension"
  ];
  const classes = actionTypes.map((actionType) => {
    const decision = policy.evaluate(actionType);
    return {
      actionType,
      actionClass: decision.actionClass,
      domain: decision.domain,
      riskLevel: decision.riskLevel,
      implemented: decision.implemented,
      allowed: decision.allowed,
      requiresApproval: decision.requiresApproval,
      auditRequired: decision.auditRequired,
      enforcement: !decision.implemented && !decision.allowed
        ? "blocked-until-connector-policy"
        : actionType === "self-development"
          ? "human-start-approval-required"
        : actionType === "repo-write"
          ? "verified-patch-bundle-approval-required"
        : decision.requiresApproval
          ? "human-approval-required"
          : decision.auditRequired
            ? "audited"
            : "allowed"
    };
  });

  return {
    summary: {
      highRiskHumanApprovalRequired: classes
        .filter((item) => item.implemented && item.requiresApproval && item.actionType !== "repo-write")
        .map((item) => item.actionClass),
      futureCapabilitiesBlocked: classes
        .filter((item) => !item.implemented && !item.allowed)
        .map((item) => item.actionClass)
    },
    classes
  };
}

export async function readControlPlaneLog(config: ControlPlaneConfig, requestedStream: string): Promise<{
  stream: "stdout" | "stderr";
  path: string;
  content: string;
}> {
  const stream = requestedStream === "stdout" ? "stdout" : "stderr";
  const filePath = path.join(
    config.dataDir,
    ".agent-harness",
    "logs",
    stream === "stdout" ? "control-plane.out.log" : "control-plane.err.log"
  );

  try {
    const content = await fs.readFile(filePath, "utf8");
    return {
      stream,
      path: filePath,
      content: content.slice(-CONTROL_PLANE_LOG_TAIL_BYTES)
    };
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
    if (code === "ENOENT") {
      return {
        stream,
        path: filePath,
        content: ""
      };
    }

    throw error;
  }
}

export function countRunsByStatus(runs: RunRecord[]): Record<string, number> {
  const counts: Record<string, number> = {};

  for (const run of runs) {
    counts[run.status] = (counts[run.status] ?? 0) + 1;
  }

  return counts;
}

interface CatalogCheck {
  source: "live" | "fallback" | "unavailable";
  status: string;
  detail: string;
  models: string[];
  error?: string;
}

export async function readCachedCatalog(key: string, loader: () => Promise<CatalogCheck>, forceRefresh = false): Promise<CatalogCheck> {
  const cached = providerCatalogCache.get(key);
  const now = Date.now();
  if (!forceRefresh && cached && now - cached.checkedAt < PROVIDER_CATALOG_CACHE_MS) {
    return cached.value;
  }

  const value = await loader();
  providerCatalogCache.set(key, { checkedAt: now, value });
  return value;
}

export async function readCodexCatalog(): Promise<CatalogCheck> {
  const fallback = STATIC_PROVIDER_MODELS.codex;

  try {
    const { stdout } = await execFileAsync(resolveCodexBin(), ["debug", "models"], {
      timeout: 5000,
      maxBuffer: 10 * 1024 * 1024
    });
    const catalog = JSON.parse(stdout) as { models?: Array<{ slug?: string; visibility?: string }> };
    const models = (catalog.models ?? [])
      .filter((model) => model.visibility === "list" && typeof model.slug === "string")
      .map((model) => model.slug as string);

    if (models.length > 0) {
      return {
        source: "live",
        status: "available",
        detail: "Codex CLI model catalog is available.",
        models
      };
    }

    return {
      source: "fallback",
      status: "unknown",
      detail: "Codex CLI returned no listed models; using built-in fallback catalog.",
      models: fallback
    };
  } catch (error) {
    const classified = classifyProviderSetupError(error, "Codex CLI check failed.");
    return {
      source: "fallback",
      status: classified.status,
      detail: `${classified.detail} Built-in fallback model names are available for selection.`,
      models: fallback,
      error: classified.detail
    };
  }
}

export async function readOpenCodeCatalog(provider: string): Promise<CatalogCheck> {
  const opencodeProvider = provider === "opencode-go" ? "alibaba-coding-plan" : "opencode";
  const fallback = STATIC_PROVIDER_MODELS[provider] ?? ["default"];

  try {
    const { stdout } = await execFileAsync(resolveOpenCodeBin(), ["models", opencodeProvider], {
      timeout: 5000,
      maxBuffer: 1024 * 1024
    });
    const models = stdout
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && line.includes("/"));

    if (models.length > 0) {
      return {
        source: "live",
        status: "available",
        detail: `${provider} model catalog is available.`,
        models
      };
    }

    return {
      source: "fallback",
      status: "unknown",
      detail: `${provider} returned no model rows; using built-in fallback catalog.`,
      models: fallback
    };
  } catch (error) {
    const classified = classifyProviderSetupError(error, `${provider} catalog check failed.`);
    return {
      source: "fallback",
      status: classified.status,
      detail: `${classified.detail} Built-in fallback model names are available for selection.`,
      models: fallback,
      error: classified.detail
    };
  }
}

export async function listOpenCodeModels(provider: string): Promise<string[]> {
  return (await readCachedCatalog(provider, () => readOpenCodeCatalog(provider))).models;
}

export async function listCodexModels(): Promise<string[]> {
  return (await readCachedCatalog("codex", readCodexCatalog)).models;
}

export function resolveCodexBin(): string {
  return process.env.AGENT_HARNESS_CODEX_BIN ?? "/Applications/Codex.app/Contents/Resources/codex";
}

export function resolveOpenCodeBin(): string {
  return process.env.AGENT_HARNESS_OPENCODE_BIN ?? `${process.env.HOME ?? ""}/.opencode/bin/opencode`;
}
