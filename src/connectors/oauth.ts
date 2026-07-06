import fs from "node:fs/promises";
import path from "node:path";

import { HarnessDatabase } from "../db/database";
import { OAuthConnectorAccount, HarnessPaths } from "../shared/types";
import { OAuthToolRuntime } from "../tools";
import { getOAuthConnectorCatalogEntry, normalizeOAuthScopesForConnector, oauthScopesCover, splitOAuthScopeList } from "./catalog";

export interface OAuthTokenMaterial {
  accessToken: string;
  refreshToken?: string;
  tokenType?: string;
  scope?: string;
  expiresAt?: string;
}

export interface OAuthTokenExchangeResponse {
  access_token: string;
  refresh_token?: string;
  token_type?: string;
  scope?: string | string[];
  expires_in?: number;
}

export function createOAuthToolRuntime(paths: HarnessPaths, database: HarnessDatabase): OAuthToolRuntime {
  return {
    getAccessToken: async (accountId, requiredScopes) => {
      const refreshed = await refreshOAuthAccountForAccess(paths, database, accountId, requiredScopes);
      return readOAuthToken(paths, refreshed).then((token) => token.accessToken);
    },
    getAppAccessToken: async (connectorId, requiredScopes) => {
      const token = await requestOAuthClientCredentialsTokenForConnector(paths, database, connectorId);
      const grantedScopes = tokenExchangeScopes(token.scope);
      for (const scope of requiredScopes ?? []) {
        if (!oauthScopesCover(connectorId, grantedScopes, scope)) {
          throw new Error(`OAuth app token for ${connectorId} is missing required scope: ${scope}`);
        }
      }
      return token.access_token;
    },
    getAccountMetadata: async (accountId) => {
      return requireOAuthAccount(database, accountId).metadata;
    }
  };
}

async function refreshOAuthAccountForAccess(
  paths: HarnessPaths,
  database: HarnessDatabase,
  accountId: string,
  requiredScopes: string[] = []
): Promise<OAuthConnectorAccount> {
  try {
    return await refreshOAuthAccountIfNeeded(paths, database, accountId, requiredScopes);
  } catch (error) {
    const fallback = findOAuthAccountFallback(database, accountId, requiredScopes, error);
    if (!fallback) {
      throw error;
    }
    return refreshOAuthAccountIfNeeded(paths, database, fallback.id, requiredScopes);
  }
}

export async function refreshOAuthAccountIfNeeded(
  paths: HarnessPaths,
  database: HarnessDatabase,
  accountId: string,
  requiredScopes: string[] = [],
  options: { force?: boolean } = {}
): Promise<OAuthConnectorAccount> {
  const account = requireOAuthAccount(database, accountId);
  if (account.status !== "connected") {
    throw new Error(`OAuth account is not connected: ${account.id}`);
  }
  const token = await readOAuthToken(paths, account);
  const grantedScopes = token.scope ? splitOAuthScopeList(token.scope) : account.scopes;
  for (const scope of requiredScopes) {
    if (!oauthScopesCover(account.connectorId, grantedScopes, scope)) {
      throw new Error(`OAuth account ${account.id} is missing required scope: ${scope}`);
    }
  }
  if (!options.force && !isExpiring(token.expiresAt)) {
    return account;
  }
  if (!token.refreshToken) {
    const error = new Error(`OAuth account ${account.id} has no refresh token.`);
    recordOAuthRefreshFailure(database, account, error);
    throw error;
  }
  const clientSecret = await readSecretValue(paths, account.clientSecretId);
  let refreshed: OAuthTokenExchangeResponse;
  try {
    refreshed = await refreshOAuthToken({
      connectorId: account.connectorId,
      tokenEndpoint: account.tokenEndpoint,
      clientId: account.clientId,
      clientSecret,
      refreshToken: token.refreshToken
    });
  } catch (error) {
    recordOAuthRefreshFailure(database, account, error);
    throw error;
  }
  const merged: OAuthTokenMaterial = {
    accessToken: refreshed.access_token,
    refreshToken: refreshed.refresh_token ?? token.refreshToken,
    tokenType: refreshed.token_type ?? token.tokenType,
    scope: normalizeOAuthScopesForConnector(account.connectorId, tokenExchangeScopes(refreshed.scope, token.scope ?? account.scopes.join(" "))).join(" "),
    expiresAt: refreshed.expires_in ? new Date(Date.now() + refreshed.expires_in * 1000).toISOString() : token.expiresAt
  };
  await writeSecretValue(paths, account.tokenSecretId!, JSON.stringify(merged));
  const now = new Date().toISOString();
  const updated: OAuthConnectorAccount = {
    ...account,
    scopes: normalizeOAuthScopesForConnector(account.connectorId, merged.scope ? splitOAuthScopeList(merged.scope) : account.scopes),
    expiresAt: merged.expiresAt,
    lastRefreshedAt: now,
    updatedAt: now,
    lastError: undefined
  };
  database.upsertOAuthConnectorAccount(updated);
  return updated;
}

export async function exchangeOAuthAuthorizationCode(input: {
  connectorId?: string;
  tokenEndpoint: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  code: string;
  codeVerifier?: string;
}): Promise<OAuthTokenExchangeResponse> {
  const params: Record<string, string> = {
    grant_type: "authorization_code",
    client_id: input.clientId,
    client_secret: input.clientSecret,
    redirect_uri: input.redirectUri,
    code: input.code
  };
  if (input.codeVerifier) {
    params.code_verifier = input.codeVerifier;
  }
  return postOAuthToken(input.tokenEndpoint, params, oauthTokenRequestOptions(input.connectorId));
}

export async function refreshOAuthToken(input: {
  connectorId?: string;
  tokenEndpoint: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}): Promise<OAuthTokenExchangeResponse> {
  return postOAuthToken(input.tokenEndpoint, {
    grant_type: "refresh_token",
    client_id: input.clientId,
    client_secret: input.clientSecret,
    refresh_token: input.refreshToken
  }, oauthTokenRequestOptions(input.connectorId));
}

export async function requestOAuthClientCredentialsToken(input: {
  connectorId?: string;
  tokenEndpoint: string;
  clientId: string;
  clientSecret: string;
}): Promise<OAuthTokenExchangeResponse> {
  return postOAuthToken(input.tokenEndpoint, {
    grant_type: "client_credentials",
    client_id: input.clientId,
    client_secret: input.clientSecret
  }, oauthTokenRequestOptions(input.connectorId));
}

export async function readOAuthToken(paths: HarnessPaths, account: OAuthConnectorAccount): Promise<OAuthTokenMaterial> {
  if (!account.tokenSecretId) {
    throw new Error(`OAuth account has no token secret: ${account.id}`);
  }
  const raw = await readSecretValue(paths, account.tokenSecretId);
  const parsed = JSON.parse(raw) as OAuthTokenMaterial;
  if (!parsed.accessToken) {
    throw new Error(`OAuth token secret is missing accessToken: ${account.tokenSecretId}`);
  }
  return parsed;
}

async function requestOAuthClientCredentialsTokenForConnector(
  paths: HarnessPaths,
  database: HarnessDatabase,
  connectorId: string
): Promise<OAuthTokenExchangeResponse> {
  const entry = getOAuthConnectorCatalogEntry(connectorId);
  if (entry.tokenGrantType !== "client_credentials") {
    throw new Error(`${entry.label} is not configured for OAuth client credentials.`);
  }
  const secretId = oauthAppSecretId(entry.provider, connectorId);
  const record = database.getSecretRecord(secretId);
  if (!record || record.status !== "present") {
    throw new Error(`Configure the ${connectorId} OAuth app before using app-token API access.`);
  }
  const clientId = stringFromUnknown(record.metadata.clientId);
  const tokenEndpoint = stringFromUnknown(record.metadata.tokenEndpoint) ?? entry.tokenEndpoint;
  if (!clientId) {
    throw new Error(`${entry.label} OAuth client ID is not configured.`);
  }
  const clientSecret = await readSecretValue(paths, secretId);
  return requestOAuthClientCredentialsToken({
    connectorId,
    tokenEndpoint,
    clientId,
    clientSecret
  });
}

function oauthAppSecretId(provider: string, connectorId: string): string {
  return `oauth_app_${provider}_${connectorId}_client_secret`;
}

function stringFromUnknown(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export async function readSecretValue(paths: HarnessPaths, id: string): Promise<string> {
  return fs.readFile(secretFilePath(paths, id), "utf8");
}

export async function writeSecretValue(paths: HarnessPaths, id: string, value: string): Promise<void> {
  await fs.writeFile(secretFilePath(paths, id), value, { encoding: "utf8", mode: 0o600 });
  await fs.chmod(secretFilePath(paths, id), 0o600);
}

function requireOAuthAccount(database: HarnessDatabase, accountId: string): OAuthConnectorAccount {
  const account = database.getOAuthConnectorAccount(accountId);
  if (!account) {
    throw new Error(`OAuth connector account not found: ${accountId}`);
  }
  return account;
}

function findOAuthAccountFallback(
  database: HarnessDatabase,
  accountId: string,
  requiredScopes: string[],
  error: unknown
): OAuthConnectorAccount | undefined {
  const account = database.getOAuthConnectorAccount(accountId);
  if (!account || !oauthFallbackEligible(account, error)) {
    return undefined;
  }
  const accountEmail = normalizeOAuthAccountEmail(account.accountEmail);
  if (!accountEmail) {
    return undefined;
  }
  return database.listOAuthConnectorAccounts({
    provider: account.provider,
    connectorId: account.connectorId,
    status: "connected"
  })
    .filter((candidate) => candidate.id !== account.id)
    .filter((candidate) => normalizeOAuthAccountEmail(candidate.accountEmail) === accountEmail)
    .filter((candidate) => requiredScopes.every((scope) => oauthScopesCover(candidate.connectorId, candidate.scopes, scope)))
    .sort((left, right) => oauthAccountRecency(right) - oauthAccountRecency(left))[0];
}

function oauthFallbackEligible(account: OAuthConnectorAccount, error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  if (account.status !== "connected") {
    return /not connected|expired|revoked/i.test(message) || account.status === "expired";
  }
  return isTerminalOAuthRefreshFailure(message);
}

function normalizeOAuthAccountEmail(value: string | undefined): string | undefined {
  const trimmed = value?.trim().toLowerCase();
  return trimmed || undefined;
}

function oauthAccountRecency(account: OAuthConnectorAccount): number {
  const parsed = Date.parse(account.lastRefreshedAt ?? account.updatedAt ?? account.createdAt);
  return Number.isFinite(parsed) ? parsed : 0;
}

function recordOAuthRefreshFailure(database: HarnessDatabase, account: OAuthConnectorAccount, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  const now = new Date().toISOString();
  database.upsertOAuthConnectorAccount({
    ...account,
    status: isTerminalOAuthRefreshFailure(message) ? "expired" : account.status,
    lastError: message,
    updatedAt: now
  });
}

function isTerminalOAuthRefreshFailure(message: string): boolean {
  return /invalid_grant|expired or revoked|no refresh token/i.test(message);
}

function isExpiring(expiresAt: string | undefined): boolean {
  if (!expiresAt) {
    return false;
  }
  return Date.parse(expiresAt) - Date.now() < 60_000;
}

function oauthTokenRequestOptions(connectorId: string | undefined): {
  authMethod: "client_secret_post" | "basic";
  requestFormat: "form" | "json";
} {
  const entry = connectorId ? getOAuthConnectorCatalogEntry(connectorId) : undefined;
  return {
    authMethod: entry?.tokenAuthMethod ?? "client_secret_post",
    requestFormat: entry?.tokenRequestFormat ?? "form"
  };
}

async function postOAuthToken(
  endpoint: string,
  params: Record<string, string>,
  options: { authMethod: "client_secret_post" | "basic"; requestFormat: "form" | "json" } = {
    authMethod: "client_secret_post",
    requestFormat: "form"
  }
): Promise<OAuthTokenExchangeResponse> {
  const requestParams = { ...params };
  const headers: Record<string, string> = {
    accept: "application/json"
  };
  if (options.authMethod === "basic") {
    const clientId = requestParams.client_id ?? "";
    const clientSecret = requestParams.client_secret ?? "";
    headers.authorization = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`;
    delete requestParams.client_id;
    delete requestParams.client_secret;
  }
  const body = options.requestFormat === "json"
    ? JSON.stringify(requestParams)
    : new URLSearchParams(requestParams);
  headers["content-type"] = options.requestFormat === "json" ? "application/json" : "application/x-www-form-urlencoded";
  const response = await fetch(endpoint, {
    method: "POST",
    headers,
    body
  });
  const responseText = await response.text();
  if (!response.ok) {
    throw new Error(`OAuth token request failed with ${response.status}: ${responseText}`);
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json") || responseText.trim().startsWith("{")) {
    return JSON.parse(responseText) as OAuthTokenExchangeResponse;
  }
  const parsed = new URLSearchParams(responseText);
  return {
    access_token: parsed.get("access_token") ?? "",
    refresh_token: parsed.get("refresh_token") ?? undefined,
    token_type: parsed.get("token_type") ?? undefined,
    scope: parsed.get("scope") ?? undefined,
    expires_in: parsed.get("expires_in") ? Number(parsed.get("expires_in")) : undefined
  };
}

export function tokenExchangeScopes(scope: string | string[] | undefined, fallback: string | string[] = []): string[] {
  const value = scope ?? fallback;
  if (Array.isArray(value)) {
    return value.filter(Boolean);
  }
  return splitOAuthScopeList(value);
}

function secretFilePath(paths: HarnessPaths, id: string): string {
  return path.join(paths.secretsDir, `${sanitizeSecretId(id)}.secret`);
}

function sanitizeSecretId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_.:-]+/g, "_");
}
