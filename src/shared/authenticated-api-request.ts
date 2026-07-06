export type AuthenticatedApiRequestMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface AuthenticatedApiRequestInput {
  label: string;
  method?: AuthenticatedApiRequestMethod;
  baseUrl: string;
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
  signal?: AbortSignal;
  configureHeaders?: (headers: Headers) => void;
}

export interface AuthenticatedApiRequestOutput {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  body: unknown;
  bodyText: string;
}

export async function sendAuthenticatedApiRequest(input: AuthenticatedApiRequestInput): Promise<AuthenticatedApiRequestOutput> {
  const method = input.method ?? "GET";
  assertAuthenticatedApiRequestMethod(input.label, method);
  const url = new URL(authenticatedApiPath(input.label, input.path), input.baseUrl.replace(/\/+$/, "") + "/");
  for (const [key, value] of Object.entries(input.query ?? {})) {
    if (value !== undefined) {
      url.searchParams.set(key, String(value));
    }
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.max(1, Math.min(input.timeoutMs ?? 15_000, 60_000)));
  const headers = new Headers(input.headers ?? {});
  input.configureHeaders?.(headers);
  if (!headers.has("user-agent")) {
    headers.set("user-agent", "Aegis/1.0");
  }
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
    const response = await fetch(url, {
      method,
      headers,
      body,
      signal: signalAny([input.signal, controller.signal])
    });
    const bodyText = await response.text();
    return {
      status: response.status,
      statusText: response.statusText,
      headers: Object.fromEntries(response.headers.entries()),
      body: parseAuthenticatedApiBody(bodyText),
      bodyText
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function assertAuthenticatedApiRequestMethod(label: string, method: string): asserts method is AuthenticatedApiRequestMethod {
  if (method !== "GET" && method !== "POST" && method !== "PUT" && method !== "PATCH" && method !== "DELETE") {
    throw new Error(`Unsupported ${label} API method: ${method}`);
  }
}

function authenticatedApiPath(label: string, value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error(`${label} API path is required.`);
  }
  if (/^https?:\/\//i.test(trimmed)) {
    throw new Error(`${label} API path must be relative to the configured API base URL.`);
  }
  return trimmed.replace(/^\/+/, "");
}

function parseAuthenticatedApiBody(bodyText: string): unknown {
  if (!bodyText.trim()) {
    return undefined;
  }
  try {
    return JSON.parse(bodyText);
  } catch {
    return bodyText;
  }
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
