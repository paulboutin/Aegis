import { createHash, randomBytes, randomUUID } from "node:crypto";

import type { HarnessDatabase } from "../db/database";
import {
  getOAuthConnectorCatalogEntry,
  normalizeOAuthScopesForConnector
} from "../connectors/catalog";
import {
  exchangeOAuthAuthorizationCode,
  readSecretValue,
  refreshOAuthAccountIfNeeded,
  tokenExchangeScopes
} from "../connectors/oauth";
import {
  oauthAuthorizationCallbackInputSchema,
  oauthAppConfigInputSchema,
  oauthAuthorizationStartInputSchema,
  oauthRefreshInputSchema
} from "../shared/contracts";
import { makeId } from "../shared/id";
import { nowIso } from "../shared/time";
import type {
  HarnessPaths,
  OAuthAuthorizationStartResult,
  OAuthAppConfig,
  OAuthConnectorAccount,
  SecretRecord
} from "../shared/types";

interface OAuthConnectorServiceDependencies {
  database: HarnessDatabase;
  paths: HarnessPaths;
  setSecret: (input: Record<string, unknown>) => Promise<SecretRecord>;
  deleteSecretPermanently: (id: string) => Promise<void>;
}

export class OAuthConnectorService {
  public constructor(private readonly dependencies: OAuthConnectorServiceDependencies) {}

  public listOAuthConnectorAccounts(
    filters: { provider?: string; connectorId?: string; status?: string } = {}
  ): OAuthConnectorAccount[] {
    return visibleOAuthConnectorAccounts(this.dependencies.database.listOAuthConnectorAccounts(filters));
  }

  public getOAuthAppConfig(connectorId = "gmail"): OAuthAppConfig {
    const defaults = oauthConnectorDefaults(connectorId);
    const record = this.dependencies.database.getSecretRecord(oauthAppSecretId(defaults.provider, connectorId));
    const metadata = record?.metadata ?? {};
    return {
      provider: defaults.provider,
      connectorId,
      clientId: stringFromUnknown(metadata.clientId) ?? "",
      clientSecretConfigured: record?.status === "present",
      sourceConnectorId: stringFromUnknown(metadata.sourceConnectorId),
      redirectUri: stringFromUnknown(metadata.redirectUri) ?? defaults.redirectUri,
      scopes: normalizeOAuthRequestedScopes(connectorId, arrayOfStrings(metadata.scopes) ?? defaults.scopes),
      authorizationEndpoint: stringFromUnknown(metadata.authorizationEndpoint) ?? defaults.authorizationEndpoint,
      tokenEndpoint: stringFromUnknown(metadata.tokenEndpoint) ?? defaults.tokenEndpoint,
      updatedAt: record?.updatedAt
    };
  }

  public async saveOAuthAppConfig(input: Record<string, unknown>): Promise<OAuthAppConfig> {
    const parsed = oauthAppConfigInputSchema.parse(input);
    const provider = stringFromUnknown(input.provider) ? parsed.provider : oauthConnectorDefaults(parsed.connectorId).provider;
    const secretId = oauthAppSecretId(provider, parsed.connectorId);
    const existing = this.dependencies.database.getSecretRecord(secretId);
    const existingMetadata = existing?.metadata ?? {};
    const scopes = normalizeOAuthRequestedScopes(parsed.connectorId, arrayOfStrings(input.scopes) ?? oauthConnectorDefaults(parsed.connectorId).scopes);
    const metadata = {
      connectorId: parsed.connectorId,
      clientId: parsed.clientId,
      ...(!parsed.clientSecret && (parsed.sourceConnectorId || stringFromUnknown(existingMetadata.sourceConnectorId))
        ? { sourceConnectorId: parsed.sourceConnectorId || stringFromUnknown(existingMetadata.sourceConnectorId) }
        : {}),
      redirectUri: parsed.redirectUri,
      scopes,
      authorizationEndpoint: parsed.authorizationEndpoint,
      tokenEndpoint: parsed.tokenEndpoint
    };
    if (parsed.clientSecret) {
      await this.dependencies.setSecret({
        id: secretId,
        name: `${parsed.connectorId} OAuth app client secret`,
        kind: "oauth-client-secret",
        provider,
        description: `Application-level OAuth client secret for ${parsed.connectorId}.`,
        value: parsed.clientSecret,
        metadata
      });
    } else if (parsed.sourceConnectorId) {
      const sourceDefaults = oauthConnectorDefaults(parsed.sourceConnectorId);
      if (sourceDefaults.provider !== provider) {
        throw new Error(`OAuth client secret source must use the same provider as ${parsed.connectorId}.`);
      }
      const sourceSecretId = oauthAppSecretId(provider, parsed.sourceConnectorId);
      const sourceRecord = this.dependencies.database.getSecretRecord(sourceSecretId);
      if (!sourceRecord || sourceRecord.status !== "present") {
        throw new Error(`OAuth client secret source ${parsed.sourceConnectorId} is not configured.`);
      }
      await this.dependencies.setSecret({
        id: secretId,
        name: `${parsed.connectorId} OAuth app client secret`,
        kind: "oauth-client-secret",
        provider,
        description: `Application-level OAuth client secret for ${parsed.connectorId}.`,
        value: await readSecretValue(this.dependencies.paths, sourceSecretId),
        metadata
      });
    } else {
      if (!existing || existing.status !== "present") {
        throw new Error(`OAuth client secret is required before the ${parsed.connectorId} app can be saved.`);
      }
      const timestamp = nowIso();
      this.dependencies.database.updateSecretRecord({
        ...existing,
        name: `${parsed.connectorId} OAuth app client secret`,
        kind: "oauth-client-secret",
        provider,
        description: `Application-level OAuth client secret for ${parsed.connectorId}.`,
        metadata,
        updatedAt: timestamp,
        lastCheckedAt: timestamp
      });
    }
    return this.getOAuthAppConfig(parsed.connectorId);
  }

  public async startConfiguredOAuthAuthorization(connectorId = "gmail", input: Record<string, unknown> = {}): Promise<OAuthAuthorizationStartResult> {
    const config = this.getOAuthAppConfig(connectorId);
    const secretId = oauthAppSecretId(config.provider, connectorId);
    const secretRecord = this.dependencies.database.getSecretRecord(secretId);
    if (!config.clientId || !secretRecord || secretRecord.status !== "present") {
      throw new Error(`Configure the ${connectorId} OAuth app before connecting an account.`);
    }
    const dynamic = dynamicOAuthConnectionMetadata(connectorId, input);
    const clientSecret = await readSecretValue(this.dependencies.paths, secretId);
    const reconnectAccountId = stringFromUnknown(input.reconnectAccountId);
    return this.startOAuthAuthorization({
      provider: config.provider,
      connectorId,
      ...(reconnectAccountId ? { reconnectAccountId } : {}),
      label: dynamic.label ?? oauthConnectorDefaults(connectorId).label,
      clientId: config.clientId,
      clientSecret,
      redirectUri: dynamic.redirectUri ?? config.redirectUri,
      scopes: normalizeOAuthRequestedScopes(connectorId, config.scopes),
      authorizationEndpoint: dynamic.authorizationEndpoint ?? config.authorizationEndpoint,
      tokenEndpoint: dynamic.tokenEndpoint ?? config.tokenEndpoint,
      metadata: {
        source: "configured-oauth-app",
        configuredClientSecretId: secretId,
        ...dynamic.metadata
      }
    });
  }

  public async startOAuthAuthorization(input: Record<string, unknown>): Promise<OAuthAuthorizationStartResult> {
    const parsed = oauthAuthorizationStartInputSchema.parse(input);
    const provider = stringFromUnknown(input.provider) ? parsed.provider : oauthConnectorDefaults(parsed.connectorId).provider;
    const reconnectTarget = parsed.reconnectAccountId ? this.dependencies.database.getOAuthConnectorAccount(parsed.reconnectAccountId) : undefined;
    if (parsed.reconnectAccountId && !reconnectTarget) {
      throw new Error(`OAuth connector account not found: ${parsed.reconnectAccountId}`);
    }
    if (reconnectTarget && reconnectTarget.connectorId !== parsed.connectorId) {
      throw new Error(`OAuth reconnect target must be a ${parsed.connectorId} account: ${reconnectTarget.id}`);
    }
    if (reconnectTarget && reconnectTarget.provider !== provider) {
      throw new Error(`OAuth reconnect target provider mismatch: ${reconnectTarget.id}`);
    }
    const timestamp = nowIso();
    const id = makeId("oauth");
    const state = randomUUID();
    const configuredClientSecretId = stringFromUnknown(parsed.metadata.configuredClientSecretId);
    const configuredAppSecretId = oauthAppSecretId(provider, parsed.connectorId);
    const reuseConfiguredSecret = parsed.metadata.source === "configured-oauth-app" && configuredClientSecretId === configuredAppSecretId;
    const clientSecretId = reuseConfiguredSecret ? configuredAppSecretId : `oauth_client_${id}`;
    if (reuseConfiguredSecret) {
      const record = this.dependencies.database.getSecretRecord(configuredAppSecretId);
      if (!record || record.status !== "present") {
        throw new Error(`Configured OAuth client secret is not available for ${parsed.connectorId}.`);
      }
    } else {
      await this.dependencies.setSecret({
        id: clientSecretId,
        name: `${parsed.connectorId} OAuth client secret`,
        kind: "oauth-client-secret",
        provider: parsed.provider,
        value: parsed.clientSecret,
        metadata: {
          accountId: id,
          connectorId: parsed.connectorId
        }
      });
    }
    const requestedScopes = normalizeOAuthRequestedScopes(parsed.connectorId, arrayOfStrings(input.scopes) ?? oauthConnectorDefaults(parsed.connectorId).scopes);
    const catalogEntry = getOAuthConnectorCatalogEntry(parsed.connectorId);
    const pkce = catalogEntry.authorizationPkceMethod ? createOAuthPkceChallenge(catalogEntry.authorizationPkceMethod) : undefined;
    const metadata = {
      ...parsed.metadata,
      ...(reconnectTarget ? { reconnectTargetAccountId: reconnectTarget.id } : {})
    };
    const account: OAuthConnectorAccount = {
      id,
      provider,
      connectorId: parsed.connectorId,
      label: reconnectTarget?.label ?? parsed.label ?? `${parsed.connectorId} account`,
      status: "authorization-pending",
      scopes: requestedScopes,
      clientId: parsed.clientId,
      clientSecretId,
      redirectUri: parsed.redirectUri,
      authorizationEndpoint: parsed.authorizationEndpoint,
      tokenEndpoint: parsed.tokenEndpoint,
      state,
      accountEmail: reconnectTarget?.accountEmail,
      metadata: pkce ? { ...metadata, oauthCodeVerifier: pkce.codeVerifier } : metadata,
      createdAt: timestamp,
      updatedAt: timestamp
    };
    this.dependencies.database.upsertOAuthConnectorAccount(account);

    const authorizationUrl = new URL(parsed.authorizationEndpoint);
    authorizationUrl.searchParams.set("response_type", "code");
    authorizationUrl.searchParams.set("client_id", parsed.clientId);
    authorizationUrl.searchParams.set("redirect_uri", parsed.redirectUri);
    if (requestedScopes.length > 0) {
      authorizationUrl.searchParams.set("scope", requestedScopes.join(catalogEntry.scopeSeparator ?? " "));
    }
    if (pkce) {
      authorizationUrl.searchParams.set("code_challenge", pkce.codeChallenge);
      authorizationUrl.searchParams.set("code_challenge_method", pkce.method);
    }
    for (const [key, value] of Object.entries(catalogEntry.authorizationParams ?? {})) {
      authorizationUrl.searchParams.set(key, value);
    }
    if (provider === "google") {
      authorizationUrl.searchParams.set("access_type", "offline");
      authorizationUrl.searchParams.set("include_granted_scopes", "false");
      authorizationUrl.searchParams.set("prompt", "consent");
    }
    authorizationUrl.searchParams.set("state", state);

    return {
      account,
      authorizationUrl: authorizationUrl.toString()
    };
  }

  public async completeOAuthAuthorization(input: Record<string, unknown>): Promise<OAuthConnectorAccount> {
    const parsed = oauthAuthorizationCallbackInputSchema.parse(input);
    const account = this.dependencies.database.getOAuthConnectorAccountByState(parsed.state);
    if (!account) {
      throw new Error(`OAuth connector account not found for state: ${parsed.state}`);
    }
    const clientSecret = await readSecretValue(this.dependencies.paths, account.clientSecretId);
    const tokenResponse = await exchangeOAuthAuthorizationCode({
      connectorId: account.connectorId,
      tokenEndpoint: parsed.tokenEndpoint ?? account.tokenEndpoint,
      clientId: account.clientId,
      clientSecret,
      redirectUri: account.redirectUri,
      code: parsed.code,
      codeVerifier: stringFromUnknown(account.metadata.oauthCodeVerifier)
    });
    if (!tokenResponse.access_token) {
      throw new Error("OAuth token exchange response did not include an access token.");
    }
    const accountEmail = parsed.accountEmail ?? oauthAccountDisplayNameFromMetadata(account) ?? await resolveOAuthAccountEmail(account.connectorId, tokenResponse.access_token);
    const tokenSecretId = account.tokenSecretId ?? `oauth_token_${account.id}`;
    const expiresAt = tokenResponse.expires_in ? new Date(Date.now() + tokenResponse.expires_in * 1000).toISOString() : undefined;
    const grantedScopes = normalizeOAuthRequestedScopes(account.connectorId, tokenExchangeScopes(tokenResponse.scope, account.scopes));
    await this.dependencies.setSecret({
      id: tokenSecretId,
      name: `${account.label} OAuth token`,
      kind: "oauth-token",
      provider: account.provider,
      value: JSON.stringify({
        accessToken: tokenResponse.access_token,
        refreshToken: tokenResponse.refresh_token,
        tokenType: tokenResponse.token_type,
        scope: grantedScopes.join(" "),
        expiresAt
      }),
      metadata: {
        accountId: account.id,
        connectorId: account.connectorId,
        scopes: account.scopes
      }
    });
    const timestamp = nowIso();
    const reconnectTargetId = stringFromUnknown(account.metadata.reconnectTargetAccountId);
    const reconnectTarget = reconnectTargetId ? this.dependencies.database.getOAuthConnectorAccount(reconnectTargetId) : undefined;
    const target = reconnectTarget && reconnectTarget.connectorId === account.connectorId && reconnectTarget.provider === account.provider ? reconnectTarget : account;
    const targetTokenSecretId = target.tokenSecretId ?? `oauth_token_${target.id}`;
    if (reconnectTargetId && !reconnectTarget) {
      throw new Error(`OAuth reconnect target account not found: ${reconnectTargetId}`);
    }
    if (reconnectTarget && reconnectTarget.id !== account.id && account.tokenSecretId && account.tokenSecretId !== targetTokenSecretId) {
      await this.dependencies.deleteSecretPermanently(account.tokenSecretId);
    }
    if (targetTokenSecretId !== tokenSecretId) {
      await this.dependencies.setSecret({
        id: targetTokenSecretId,
        name: `${target.label} OAuth token`,
        kind: "oauth-token",
        provider: target.provider,
        value: JSON.stringify({
          accessToken: tokenResponse.access_token,
          refreshToken: tokenResponse.refresh_token,
          tokenType: tokenResponse.token_type,
          scope: grantedScopes.join(" "),
          expiresAt
        }),
        metadata: {
          accountId: target.id,
          connectorId: target.connectorId,
          scopes: target.scopes
        }
      });
    }
    const updated: OAuthConnectorAccount = {
      ...target,
      status: "connected",
      scopes: normalizeOAuthRequestedScopes(target.connectorId, grantedScopes),
      clientId: account.clientId,
      clientSecretId: account.clientSecretId,
      redirectUri: account.redirectUri,
      authorizationEndpoint: account.authorizationEndpoint,
      tokenEndpoint: account.tokenEndpoint,
      state: account.state,
      tokenSecretId: targetTokenSecretId,
      accountEmail: accountEmail ?? target.accountEmail,
      expiresAt,
      lastRefreshedAt: timestamp,
      lastError: undefined,
      metadata: stripOAuthTransientMetadata({
        ...target.metadata,
        ...account.metadata
      }),
      updatedAt: timestamp
    };
    this.dependencies.database.upsertOAuthConnectorAccount(updated);
    if (reconnectTarget && reconnectTarget.id !== account.id) {
      if (tokenSecretId !== targetTokenSecretId) {
        await this.dependencies.deleteSecretPermanently(tokenSecretId);
      }
      const appSecretId = oauthAppSecretId(account.provider, account.connectorId);
      if (account.clientSecretId && account.clientSecretId !== appSecretId && account.clientSecretId !== reconnectTarget.clientSecretId) {
        await this.dependencies.deleteSecretPermanently(account.clientSecretId);
      }
      this.dependencies.database.deleteOAuthConnectorAccount(account.id);
    }
    await this.detachSupersededExpiredOAuthAccountTokens(updated);
    return updated;
  }

  public async refreshOAuthConnectorAccount(id: string, input: Record<string, unknown> = {}): Promise<OAuthConnectorAccount> {
    const parsed = oauthRefreshInputSchema.parse(input);
    const account = this.dependencies.database.getOAuthConnectorAccount(id);
    if (!account) {
      throw new Error(`OAuth connector account not found: ${id}`);
    }
    const accountForRefresh: OAuthConnectorAccount = parsed.tokenEndpoint
      ? { ...account, tokenEndpoint: parsed.tokenEndpoint }
      : account;
    if (parsed.tokenEndpoint) {
      this.dependencies.database.upsertOAuthConnectorAccount(accountForRefresh);
    }
    return refreshOAuthAccountIfNeeded(this.dependencies.paths, this.dependencies.database, accountForRefresh.id, [], { force: true });
  }

  public async revokeOAuthConnectorAccount(id: string): Promise<OAuthConnectorAccount> {
    const account = this.dependencies.database.getOAuthConnectorAccount(id);
    if (!account) {
      throw new Error(`OAuth connector account not found: ${id}`);
    }
    if (account.tokenSecretId) {
      await this.dependencies.deleteSecretPermanently(account.tokenSecretId);
    }
    const appSecretId = oauthAppSecretId(account.provider, account.connectorId);
    if (account.clientSecretId && account.clientSecretId !== appSecretId) {
      await this.dependencies.deleteSecretPermanently(account.clientSecretId);
    }
    this.dependencies.database.deleteOAuthConnectorAccount(account.id);
    return {
      ...account,
      status: "revoked",
      tokenSecretId: undefined,
      expiresAt: undefined,
      lastError: undefined,
      updatedAt: nowIso()
    };
  }

  private async detachSupersededExpiredOAuthAccountTokens(replacement: OAuthConnectorAccount): Promise<void> {
    const emailKey = normalizeOAuthAccountEmail(replacement.accountEmail);
    if (!emailKey || replacement.status !== "connected") {
      return;
    }
    const candidates = this.dependencies.database.listOAuthConnectorAccounts({
      provider: replacement.provider,
      connectorId: replacement.connectorId
    });
    const appSecretId = oauthAppSecretId(replacement.provider, replacement.connectorId);
    for (const account of candidates) {
      if (account.id === replacement.id || account.status === "connected") {
        continue;
      }
      if (account.status !== "expired" && account.status !== "error") {
        continue;
      }
      if (normalizeOAuthAccountEmail(account.accountEmail) !== emailKey) {
        continue;
      }
      if (account.tokenSecretId && account.tokenSecretId !== replacement.tokenSecretId) {
        await this.dependencies.deleteSecretPermanently(account.tokenSecretId);
      }
      if (account.clientSecretId !== appSecretId && account.clientSecretId !== replacement.clientSecretId) {
        await this.dependencies.deleteSecretPermanently(account.clientSecretId);
      }
      this.dependencies.database.upsertOAuthConnectorAccount({
        ...account,
        tokenSecretId: undefined,
        lastError: account.lastError ?? `Superseded by OAuth account ${replacement.id}.`,
        metadata: {
          ...account.metadata,
          supersededByAccountId: replacement.id
        },
        updatedAt: nowIso()
      });
    }
  }
}

function visibleOAuthConnectorAccounts(accounts: OAuthConnectorAccount[]): OAuthConnectorAccount[] {
  const groups = new Map<string, OAuthConnectorAccount[]>();
  for (const account of accounts) {
    const key = oauthConnectorAccountIdentityKey(account);
    if (!key) {
      continue;
    }
    groups.set(key, [...(groups.get(key) ?? []), account]);
  }

  const hiddenIds = new Set<string>();
  for (const group of groups.values()) {
    const connected = group.filter((account) => account.status === "connected");
    const reconnectable = group.filter((account) => account.status === "expired" || account.status === "error");
    if (connected.length > 0) {
      for (const account of reconnectable) {
        hiddenIds.add(account.id);
      }
      continue;
    }
    if (reconnectable.length > 1) {
      const olderReconnectable = reconnectable
        .sort((left, right) => oauthAccountRecency(right) - oauthAccountRecency(left))
        .slice(1);
      for (const account of olderReconnectable) {
        hiddenIds.add(account.id);
      }
    }
  }

  return accounts.filter((account) => !hiddenIds.has(account.id));
}

function oauthConnectorAccountIdentityKey(account: OAuthConnectorAccount): string | undefined {
  const email = normalizeOAuthAccountEmail(account.accountEmail);
  return email ? `${account.provider}:${account.connectorId}:${email}` : undefined;
}

function normalizeOAuthAccountEmail(value: string | undefined): string | undefined {
  const trimmed = value?.trim().toLowerCase();
  return trimmed || undefined;
}

function oauthAccountRecency(account: OAuthConnectorAccount): number {
  const parsed = Date.parse(account.lastRefreshedAt ?? account.updatedAt ?? account.createdAt);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeOAuthRequestedScopes(connectorId: string, scopes: string[]): string[] {
  return normalizeOAuthScopesForConnector(connectorId, scopes);
}

function createOAuthPkceChallenge(method: "S256" | "plain"): {
  codeVerifier: string;
  codeChallenge: string;
  method: "S256" | "plain";
} {
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = method === "S256"
    ? createHash("sha256").update(codeVerifier).digest("base64url")
    : codeVerifier;
  return { codeVerifier, codeChallenge, method };
}

function stripOAuthTransientMetadata(metadata: Record<string, unknown>): Record<string, unknown> {
  const cleaned = { ...metadata };
  delete cleaned.oauthCodeVerifier;
  delete cleaned.reconnectTargetAccountId;
  return cleaned;
}

function dynamicOAuthConnectionMetadata(
  connectorId: string,
  input: Record<string, unknown>
): {
  authorizationEndpoint?: string;
  tokenEndpoint?: string;
  redirectUri?: string;
  label?: string;
  metadata: Record<string, unknown>;
} {
  if (connectorId !== "shopify") {
    return { metadata: {} };
  }
  const shopDomain = normalizeShopifyShopDomain(input.shopDomain);
  const apiVersion = stringFromUnknown(input.apiVersion) ?? "2026-01";
  const redirectUri = stringFromUnknown(input.redirectUri);
  if (!shopDomain) {
    throw new Error("Shopify shop domain is required before connecting an account.");
  }
  return {
    authorizationEndpoint: `https://${shopDomain}/admin/oauth/authorize`,
    tokenEndpoint: `https://${shopDomain}/admin/oauth/access_token`,
    ...(redirectUri ? { redirectUri } : {}),
    label: `Shopify ${shopDomain}`,
    metadata: {
      shopDomain,
      apiVersion,
      apiBaseUrl: `https://${shopDomain}/admin/api/${apiVersion}`
    }
  };
}

function normalizeShopifyShopDomain(value: unknown): string | undefined {
  const raw = stringFromUnknown(value)?.toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").trim();
  if (!raw) {
    return undefined;
  }
  const withDomain = raw.endsWith(".myshopify.com") ? raw : `${raw}.myshopify.com`;
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(withDomain)) {
    throw new Error("Shopify shop domain must look like example.myshopify.com.");
  }
  return withDomain;
}

function oauthAccountDisplayNameFromMetadata(account: OAuthConnectorAccount): string | undefined {
  if (account.connectorId === "shopify") {
    return stringFromUnknown(account.metadata.shopDomain);
  }
  return undefined;
}

function oauthConnectorDefaults(connectorId: string): {
  provider: OAuthAppConfig["provider"];
  label: string;
  redirectUri: string;
  scopes: string[];
  authorizationEndpoint: string;
  tokenEndpoint: string;
} {
  const entry = getOAuthConnectorCatalogEntry(connectorId);
  return {
    provider: entry.provider,
    label: entry.label,
    redirectUri: entry.defaultRedirectUri,
    scopes: [...entry.defaultScopes],
    authorizationEndpoint: entry.authorizationEndpoint,
    tokenEndpoint: entry.tokenEndpoint
  };
}

function oauthAppSecretId(provider: string, connectorId: string): string {
  return `oauth_app_${provider}_${connectorId}_client_secret`;
}

async function resolveOAuthAccountEmail(connectorId: string, accessToken: string): Promise<string | undefined> {
  if (!accessToken) {
    return undefined;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);
  try {
    const profileEndpoint = getOAuthConnectorCatalogEntry(connectorId).profileEndpoint;
    if (!profileEndpoint) {
      return undefined;
    }
    const response = await fetch(profileEndpoint, {
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/json",
        "user-agent": "Aegis/1.0"
      },
      signal: controller.signal
    });
    if (!response.ok) {
      return undefined;
    }
    const profile = await response.json() as {
      emailAddress?: unknown;
      login?: unknown;
      email?: unknown;
      username?: unknown;
      name?: unknown;
      displayName?: unknown;
      userPrincipalName?: unknown;
      user?: unknown;
      team?: unknown;
      resource?: unknown;
    };
    if (connectorId === "gmail") {
      return typeof profile.emailAddress === "string" && profile.emailAddress.includes("@")
        ? profile.emailAddress
        : undefined;
    }
    if (connectorId === "gitlab") {
      return typeof profile.username === "string" && profile.username.trim()
        ? profile.username.trim()
        : typeof profile.email === "string" && profile.email.includes("@")
          ? profile.email
          : undefined;
    }
    if (connectorId === "calendly" && isRecord(profile.resource)) {
      const resource = profile.resource;
      return typeof resource.email === "string" && resource.email.includes("@")
        ? resource.email
        : typeof resource.name === "string" && resource.name.trim()
          ? resource.name.trim()
          : undefined;
    }
    if (connectorId === "slack") {
      return [profile.user, profile.team].filter((value) => typeof value === "string" && value.trim()).join("@") || undefined;
    }
    return typeof profile.login === "string" && profile.login.trim()
      ? profile.login.trim()
      : typeof profile.email === "string" && profile.email.includes("@")
        ? profile.email
        : typeof profile.userPrincipalName === "string" && profile.userPrincipalName.trim()
          ? profile.userPrincipalName.trim()
          : typeof profile.displayName === "string" && profile.displayName.trim()
            ? profile.displayName.trim()
            : typeof profile.name === "string" && profile.name.trim()
              ? profile.name.trim()
              : typeof profile.username === "string" && profile.username.trim()
                ? profile.username.trim()
                : undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timeout);
  }
}

function arrayOfStrings(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const values = value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  return values.length > 0 ? values : undefined;
}

function stringFromUnknown(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
