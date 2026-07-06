import { createHash, createHmac } from "node:crypto";

export type ReportOpsWorkerAction =
  | "claim-next"
  | "heartbeat"
  | "event"
  | "download-url"
  | "upload-url"
  | "complete"
  | "wait"
  | "fail";

export interface ReportOpsWorkerCredentials {
  baseUrl: string;
  workerId: string;
  token: string;
  hmacSecret?: string;
  keyId?: string;
}

export interface ReportOpsWorkerRequestInput {
  action: ReportOpsWorkerAction;
  capability?: string;
  jobId?: string;
  artifactId?: string;
  body?: unknown;
  timeoutMs?: number;
  exposeSignedUrls?: boolean;
}

export interface ReportOpsWorkerRequestOutput {
  action: ReportOpsWorkerAction;
  status: number;
  statusText: string;
  ok: boolean;
  request: {
    method: string;
    pathAndQuery: string;
    signed: boolean;
    keyId?: string;
  };
  headers: Record<string, string>;
  body: string;
  json?: unknown;
}

export interface ReportOpsWorkerSignedRequest {
  method: "GET" | "POST";
  url: URL;
  pathAndQuery: string;
  body: string;
  headers: Record<string, string>;
  signed: boolean;
}

const SIGNED_URL_KEYS = new Set(["url", "uploadUrl", "downloadUrl", "signedUrl"]);

export function buildReportOpsWorkerSignedRequest(
  credentials: ReportOpsWorkerCredentials,
  input: ReportOpsWorkerRequestInput,
  now = new Date()
): ReportOpsWorkerSignedRequest {
  const endpoint = reportopsWorkerEndpoint(input);
  const url = new URL(endpoint.path, normalizedBaseUrl(credentials.baseUrl));
  for (const [key, value] of Object.entries(endpoint.query)) {
    if (value !== undefined && value.length > 0) {
      url.searchParams.set(key, value);
    }
  }

  const body = endpoint.method === "GET"
    ? ""
    : input.body === undefined
      ? "{}"
      : typeof input.body === "string"
        ? input.body
        : JSON.stringify(input.body);
  const bodyHash = createHash("sha256").update(body).digest("hex");
  const pathAndQuery = `${url.pathname}${url.search}`;
  const headers: Record<string, string> = {
    authorization: `Bearer ${credentials.token}`,
    "content-type": "application/json",
    "x-automation-worker-id": credentials.workerId
  };

  if (credentials.hmacSecret) {
    if (!credentials.keyId) {
      throw new Error("ReportOps worker HMAC signing requires a key id.");
    }
    const timestamp = now.toISOString();
    const canonical = [timestamp, endpoint.method, pathAndQuery, bodyHash].join("\n");
    const signature = createHmac("sha256", credentials.hmacSecret).update(canonical).digest("hex");
    headers["x-key-id"] = credentials.keyId;
    headers["x-request-timestamp"] = timestamp;
    headers["x-body-sha256"] = bodyHash;
    headers["x-signature"] = `v1=${signature}`;
  }

  return {
    method: endpoint.method,
    url,
    pathAndQuery,
    body,
    headers,
    signed: Boolean(credentials.hmacSecret)
  };
}

export async function sendReportOpsWorkerRequest(
  credentials: ReportOpsWorkerCredentials,
  input: ReportOpsWorkerRequestInput,
  options: { signal?: AbortSignal; now?: Date } = {}
): Promise<ReportOpsWorkerRequestOutput> {
  const request = buildReportOpsWorkerSignedRequest(credentials, input, options.now);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.max(1, Math.min(input.timeoutMs ?? 15_000, 60_000)));
  try {
    const response = await fetch(request.url, {
      method: request.method,
      headers: request.headers,
      body: request.method === "GET" ? undefined : request.body,
      signal: signalAny([options.signal, controller.signal])
    });
    const body = await response.text();
    const json = parseJsonBody(body);
    return {
      action: input.action,
      status: response.status,
      statusText: response.statusText,
      ok: response.ok,
      request: {
        method: request.method,
        pathAndQuery: request.pathAndQuery,
        signed: request.signed,
        keyId: credentials.keyId
      },
      headers: Object.fromEntries(response.headers.entries()),
      body,
      ...(json !== undefined ? { json: input.exposeSignedUrls ? json : redactSignedUrls(json) } : {})
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function validateReportOpsClaimedJob(value: unknown): { valid: boolean; reason?: string } {
  if (!isRecord(value)) {
    return { valid: false, reason: "Response JSON was not an object." };
  }
  const job = value.job;
  if (job === null) {
    return { valid: true };
  }
  if (!isRecord(job)) {
    return { valid: false, reason: "Response job was not an object or null." };
  }
  if (typeof job.jobId !== "string" || job.jobId.length === 0) {
    return { valid: false, reason: "Claimed job is missing jobId." };
  }
  if (typeof job.orderId !== "string" || job.orderId.length === 0) {
    return { valid: false, reason: "Claimed job is missing orderId." };
  }
  if (!isRecord(job.payload)) {
    return { valid: false, reason: "Claimed job is missing payload." };
  }
  if (job.payload.schemaVersion !== "reportops.order.v1") {
    return { valid: false, reason: "Claimed job payload schemaVersion is not reportops.order.v1." };
  }
  if (job.payload.type !== "reportops.order.created") {
    return { valid: false, reason: "Claimed job payload type is not reportops.order.created." };
  }
  return { valid: true };
}

function reportopsWorkerEndpoint(input: ReportOpsWorkerRequestInput): {
  method: "GET" | "POST";
  path: string;
  query: Record<string, string | undefined>;
} {
  switch (input.action) {
    case "claim-next":
      return { method: "GET", path: "/api/worker/jobs/next", query: { capability: input.capability } };
    case "heartbeat":
      return { method: "POST", path: `/api/worker/jobs/${requiredPathSegment(input.jobId, "jobId")}/heartbeat`, query: {} };
    case "event":
      return { method: "POST", path: `/api/worker/jobs/${requiredPathSegment(input.jobId, "jobId")}/events`, query: {} };
    case "download-url":
      return { method: "POST", path: `/api/worker/artifacts/${requiredPathSegment(input.artifactId, "artifactId")}/download-url`, query: {} };
    case "upload-url":
      return { method: "POST", path: `/api/worker/jobs/${requiredPathSegment(input.jobId, "jobId")}/artifacts/upload-url`, query: {} };
    case "complete":
      return { method: "POST", path: `/api/worker/jobs/${requiredPathSegment(input.jobId, "jobId")}/complete`, query: {} };
    case "wait":
      return { method: "POST", path: `/api/worker/jobs/${requiredPathSegment(input.jobId, "jobId")}/wait`, query: {} };
    case "fail":
      return { method: "POST", path: `/api/worker/jobs/${requiredPathSegment(input.jobId, "jobId")}/fail`, query: {} };
  }
}

function normalizedBaseUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim();
  if (!trimmed) {
    throw new Error("ReportOps API base URL is required.");
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "https:" && parsed.hostname !== "127.0.0.1" && parsed.hostname !== "localhost") {
    throw new Error("ReportOps worker requests require HTTPS except for localhost test endpoints.");
  }
  return parsed.toString().replace(/\/+$/, "/");
}

function requiredPathSegment(value: string | undefined, label: string): string {
  if (!value) {
    throw new Error(`ReportOps worker action requires ${label}.`);
  }
  return encodeURIComponent(value);
}

function parseJsonBody(body: string): unknown | undefined {
  if (body.trim().length === 0) {
    return undefined;
  }
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

function redactSignedUrls(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => redactSignedUrls(item));
  }
  if (!isRecord(value)) {
    return value;
  }
  const redacted: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    redacted[key] = SIGNED_URL_KEYS.has(key) && typeof entry === "string"
      ? "[signed-url-redacted]"
      : redactSignedUrls(entry);
  }
  return redacted;
}

function signalAny(signals: Array<AbortSignal | undefined>): AbortSignal {
  const active = signals.filter((signal): signal is AbortSignal => Boolean(signal));
  if (active.length === 1) {
    return active[0];
  }
  const controller = new AbortController();
  for (const signal of active) {
    if (signal.aborted) {
      controller.abort(signal.reason);
      break;
    }
    signal.addEventListener("abort", () => controller.abort(signal.reason), { once: true });
  }
  return controller.signal;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
