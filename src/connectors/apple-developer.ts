import { createPrivateKey, sign } from "node:crypto";

import { HarnessDatabase } from "../db/database";
import { HarnessPaths } from "../shared/types";
import { readSecretValue } from "./oauth";

export const APPLE_DEVELOPER_CONNECTOR_ID = "apple-developer";
export const APPLE_DEVELOPER_API_BASE_URL = "https://api.appstoreconnect.apple.com";
export const APPLE_DEVELOPER_API_KEY_SECRET_ID = "connector_apple_developer_app_store_connect_api_key";

export interface AppleDeveloperApiKeyMaterial {
  issuerId: string;
  keyId: string;
  privateKey: string;
}

export interface AppleDeveloperApiToken {
  token: string;
  issuedAt: string;
  expiresAt: string;
}

export interface AppleDeveloperToolRuntime {
  getAccessToken(): Promise<string>;
  getMetadata(): Promise<Record<string, unknown>>;
}

export interface AppleDeveloperApiSmokeCheckInput {
  apiBaseUrl?: string;
  token: string;
}

export interface AppleDeveloperApiSmokeCheckResult {
  status: number;
  requestId?: string;
  resourceCount?: number;
}

const APP_STORE_CONNECT_AUDIENCE = "appstoreconnect-v1";
const APP_STORE_CONNECT_TOKEN_TTL_SECONDS = 20 * 60;
const APP_STORE_CONNECT_SMOKE_CHECK_TIMEOUT_MS = 15_000;

export function createAppleDeveloperToolRuntime(paths: HarnessPaths, database: HarnessDatabase): AppleDeveloperToolRuntime {
  return {
    getAccessToken: async () => {
      const record = requireAppleDeveloperSecret(database);
      const token = createAppleDeveloperApiToken({
        issuerId: stringFromUnknown(record.metadata.issuerId) ?? "",
        keyId: stringFromUnknown(record.metadata.keyId) ?? "",
        privateKey: await readSecretValue(paths, APPLE_DEVELOPER_API_KEY_SECRET_ID)
      });
      return token.token;
    },
    getMetadata: async () => requireAppleDeveloperSecret(database).metadata
  };
}

export function createAppleDeveloperApiToken(input: AppleDeveloperApiKeyMaterial): AppleDeveloperApiToken {
  const issuedAtSeconds = Math.floor(Date.now() / 1000);
  const expiresAtSeconds = issuedAtSeconds + APP_STORE_CONNECT_TOKEN_TTL_SECONDS;
  const header = {
    alg: "ES256",
    kid: input.keyId,
    typ: "JWT"
  };
  const payload = {
    iss: input.issuerId,
    iat: issuedAtSeconds,
    exp: expiresAtSeconds,
    aud: APP_STORE_CONNECT_AUDIENCE
  };
  const signingInput = `${base64UrlJson(header)}.${base64UrlJson(payload)}`;
  const privateKey = createPrivateKey(normalizeAppleDeveloperPrivateKey(input.privateKey));
  const signature = sign("sha256", Buffer.from(signingInput), {
    key: privateKey,
    dsaEncoding: "ieee-p1363"
  });
  return {
    token: `${signingInput}.${base64Url(signature)}`,
    issuedAt: new Date(issuedAtSeconds * 1000).toISOString(),
    expiresAt: new Date(expiresAtSeconds * 1000).toISOString()
  };
}

export function normalizeAppleDeveloperPrivateKey(value: string): string {
  return value.trim().replace(/\\n/g, "\n");
}

export async function requestAppleDeveloperApiSmokeCheck(input: AppleDeveloperApiSmokeCheckInput): Promise<AppleDeveloperApiSmokeCheckResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), APP_STORE_CONNECT_SMOKE_CHECK_TIMEOUT_MS);
  const url = new URL("/v1/apps", (input.apiBaseUrl || APPLE_DEVELOPER_API_BASE_URL).replace(/\/+$/, ""));
  url.searchParams.set("limit", "1");
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        accept: "application/json",
        authorization: `Bearer ${input.token}`
      },
      signal: controller.signal
    });
    const requestId = response.headers.get("x-request-id") ?? response.headers.get("x-apple-request-id") ?? undefined;
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      const detail = body.trim().slice(0, 500);
      throw new Error(`App Store Connect API check failed (${response.status} ${response.statusText})${detail ? `: ${detail}` : ""}`);
    }
    const body = await response.json().catch(() => ({})) as { data?: unknown };
    return {
      status: response.status,
      requestId,
      resourceCount: Array.isArray(body.data) ? body.data.length : undefined
    };
  } finally {
    clearTimeout(timer);
  }
}

function base64UrlJson(value: Record<string, unknown>): string {
  return base64Url(Buffer.from(JSON.stringify(value)));
}

function base64Url(value: Buffer): string {
  return value.toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function requireAppleDeveloperSecret(database: HarnessDatabase) {
  const record = database.getSecretRecord(APPLE_DEVELOPER_API_KEY_SECRET_ID);
  if (!record || record.status !== "present") {
    throw new Error("Configure the Apple Developer API key before using App Store Connect API access.");
  }
  return record;
}

function stringFromUnknown(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}
