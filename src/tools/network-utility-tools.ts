import { createHmac, timingSafeEqual } from "node:crypto";

import type { ToolHandlerContext, ToolManifest } from "./index";

interface ToolRegistryLike {
  register<Input, Output>(tool: ToolManifest<Input, Output>): void;
}

export interface HttpRequestInput {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  url: string;
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
}

export interface HttpRequestOutput {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  body: string;
}

export interface WebhookResponseInput {
  statusCode?: number;
  headers?: Record<string, string>;
  body?: unknown;
}

export interface WebhookResponseOutput {
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
}

export interface WebhookVerifySignatureInput {
  payload: string;
  secret: string;
  signature: string;
  algorithm?: "hmac-sha256" | "hmac-sha1" | "header-token";
}

export interface WebhookVerifySignatureOutput {
  verified: boolean;
  algorithm: "hmac-sha256" | "hmac-sha1" | "header-token";
}

export interface UrlParseInput {
  url: string;
  normalization?: "none" | "origin" | "canonical";
}

export interface UrlParseOutput {
  href: string;
  origin: string;
  protocol: string;
  hostname: string;
  port: string;
  pathname: string;
  searchParams: Record<string, string | string[]>;
}

export interface FormEncodeInput {
  encoding?: "json" | "form-urlencoded" | "multipart";
  fields: Record<string, unknown>;
}

export interface FormEncodeOutput {
  contentType: string;
  body: string;
}

export interface WebhookNotificationInput {
  url: string;
  method?: "POST" | "PUT" | "PATCH";
  headers?: Record<string, string>;
  body: unknown;
  timeoutMs?: number;
}

export interface WebhookNotificationOutput {
  status: number;
  statusText: string;
  artifactPath: string;
}

export function registerNetworkUtilityTools(registry: ToolRegistryLike): void {
  registry.register<HttpRequestInput, HttpRequestOutput>({
    id: "http.request",
    actionType: "external-write",
    requiredAllowlist: ["http:request", "external-write"],
    description: "Send a bounded HTTP request and return the response.",
    target: (input) => `${input.method ?? "GET"} ${input.url}`,
    describeResult: (result) => `${result.status} ${result.statusText}`,
    handler: async (input, context) => sendHttpRequest(input, context)
  });

  registry.register<WebhookResponseInput, WebhookResponseOutput>({
    id: "webhook.respond",
    actionType: "workflow-control",
    requiredAllowlist: ["webhook:respond"],
    description: "Prepare a structured response for an inbound webhook caller.",
    target: (input) => String(input.statusCode ?? 200),
    describeResult: (result) => `${result.statusCode}`,
    handler: async (input) => ({
      statusCode: input.statusCode ?? 200,
      headers: input.headers ?? { "content-type": "application/json" },
      body: input.body ?? null
    })
  });

  registry.register<WebhookVerifySignatureInput, WebhookVerifySignatureOutput>({
    id: "webhook.verify-signature",
    actionType: "data-transform",
    requiredAllowlist: ["webhook:verify"],
    description: "Verify a webhook payload signature with HMAC or header token matching.",
    target: (input) => input.algorithm ?? "hmac-sha256",
    describeResult: (result) => result.verified ? "verified" : "rejected",
    handler: async (input) => verifyWebhookSignature(input)
  });

  registry.register<UrlParseInput, UrlParseOutput>({
    id: "url.parse",
    actionType: "data-transform",
    requiredAllowlist: ["url:parse"],
    description: "Parse and normalize a URL into structured components.",
    target: (input) => input.url,
    describeResult: (result) => result.href,
    handler: async (input) => parseUrlPrimitive(input)
  });

  registry.register<FormEncodeInput, FormEncodeOutput>({
    id: "form.encode",
    actionType: "data-transform",
    requiredAllowlist: ["form:encode"],
    description: "Encode fields as JSON, x-www-form-urlencoded, or a simple multipart body.",
    target: (input) => input.encoding ?? "json",
    describeResult: (result) => result.contentType,
    handler: async (input) => encodeFormPrimitive(input)
  });

  registry.register<WebhookNotificationInput, WebhookNotificationOutput>({
    id: "notify.webhook",
    actionType: "external-write",
    requiredAllowlist: ["notify:webhook", "external-write"],
    description: "Send an outbound webhook notification and store a delivery receipt artifact.",
    target: (input) => input.url,
    describeResult: (result) => result.artifactPath,
    handler: async (input, context) => sendWebhookNotification(input, context)
  });
}

async function sendHttpRequest(input: HttpRequestInput, context: ToolHandlerContext): Promise<HttpRequestOutput> {
  const method = input.method ?? "GET";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.max(1, Math.min(input.timeoutMs ?? 15_000, 60_000)));
  const headers = new Headers(input.headers ?? {});
  let body: BodyInit | undefined;
  if (input.body !== undefined && method !== "GET") {
    if (typeof input.body === "string") {
      body = input.body;
    } else {
      body = JSON.stringify(input.body);
      if (!headers.has("content-type")) {
        headers.set("content-type", "application/json");
      }
    }
  }

  try {
    const response = await fetch(input.url, {
      method,
      headers,
      body,
      signal: signalAny([context.signal, controller.signal])
    });
    return {
      status: response.status,
      statusText: response.statusText,
      headers: Object.fromEntries(response.headers.entries()),
      body: await response.text()
    };
  } finally {
    clearTimeout(timeout);
  }
}

function verifyWebhookSignature(input: WebhookVerifySignatureInput): WebhookVerifySignatureOutput {
  const algorithm = input.algorithm ?? "hmac-sha256";
  if (algorithm === "header-token") {
    return {
      verified: safeStringEqual(input.secret, input.signature),
      algorithm
    };
  }
  const digestAlgorithm = algorithm === "hmac-sha1" ? "sha1" : "sha256";
  const expectedDigest = createHmac(digestAlgorithm, input.secret).update(input.payload).digest("hex");
  const candidates = [
    expectedDigest,
    `${digestAlgorithm}=${expectedDigest}`,
    `sha${digestAlgorithm.replace("sha", "")}=${expectedDigest}`
  ];
  return {
    verified: candidates.some((candidate) => safeStringEqual(candidate, input.signature)),
    algorithm
  };
}

function parseUrlPrimitive(input: UrlParseInput): UrlParseOutput {
  const parsed = new URL(input.url);
  if (input.normalization === "origin") {
    parsed.pathname = "/";
    parsed.search = "";
    parsed.hash = "";
  } else if (input.normalization === "canonical") {
    parsed.hash = "";
    parsed.hostname = parsed.hostname.toLowerCase();
    if ((parsed.protocol === "https:" && parsed.port === "443") || (parsed.protocol === "http:" && parsed.port === "80")) {
      parsed.port = "";
    }
  }
  const searchParams: Record<string, string | string[]> = {};
  for (const key of new Set(parsed.searchParams.keys())) {
    const values = parsed.searchParams.getAll(key);
    searchParams[key] = values.length > 1 ? values : values[0] ?? "";
  }
  return {
    href: parsed.href,
    origin: parsed.origin,
    protocol: parsed.protocol,
    hostname: parsed.hostname,
    port: parsed.port,
    pathname: parsed.pathname,
    searchParams
  };
}

function encodeFormPrimitive(input: FormEncodeInput): FormEncodeOutput {
  const encoding = input.encoding ?? "json";
  if (encoding === "form-urlencoded") {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(input.fields)) {
      params.set(key, typeof value === "string" ? value : JSON.stringify(value));
    }
    return {
      contentType: "application/x-www-form-urlencoded",
      body: params.toString()
    };
  }
  if (encoding === "multipart") {
    const boundary = `agent-harness-${Date.now()}`;
    const parts = Object.entries(input.fields).map(([key, value]) => [
      `--${boundary}`,
      `Content-Disposition: form-data; name="${key}"`,
      "",
      typeof value === "string" ? value : JSON.stringify(value)
    ].join("\r\n"));
    return {
      contentType: `multipart/form-data; boundary=${boundary}`,
      body: `${parts.join("\r\n")}\r\n--${boundary}--\r\n`
    };
  }
  return {
    contentType: "application/json",
    body: JSON.stringify(input.fields)
  };
}

async function sendWebhookNotification(
  input: WebhookNotificationInput,
  context: ToolHandlerContext
): Promise<WebhookNotificationOutput> {
  const response = await sendHttpRequest({
    method: input.method ?? "POST",
    url: input.url,
    headers: input.headers,
    body: input.body,
    timeoutMs: input.timeoutMs
  }, context);
  const artifactPath = `notifications/webhooks/${Date.now()}-${sanitizeArtifactSegment(new URL(input.url).hostname || "webhook", 1)}.json`;
  const receipt = {
    url: input.url,
    method: input.method ?? "POST",
    status: response.status,
    statusText: response.statusText,
    deliveredAt: new Date().toISOString()
  };
  await context.workspace.writeArtifact(context.run, artifactPath, `${JSON.stringify(receipt, null, 2)}\n`);
  return {
    status: response.status,
    statusText: response.statusText,
    artifactPath
  };
}

function signalAny(signals: Array<AbortSignal | undefined>): AbortSignal | undefined {
  const activeSignals = signals.filter(Boolean) as AbortSignal[];
  if (activeSignals.length === 0) {
    return undefined;
  }
  if (activeSignals.length === 1) {
    return activeSignals[0];
  }
  const controller = new AbortController();
  const abort = () => controller.abort();
  for (const signal of activeSignals) {
    if (signal.aborted) {
      controller.abort();
      break;
    }
    signal.addEventListener("abort", abort, { once: true });
  }
  return controller.signal;
}

function safeStringEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function sanitizeArtifactSegment(value: string, fallbackIndex: number): string {
  const sanitized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return sanitized || `item-${fallbackIndex}`;
}
