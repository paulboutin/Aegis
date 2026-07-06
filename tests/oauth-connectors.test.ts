import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { createHarnessService } from "../src/orchestrator";
import {
  DEFAULT_CALENDLY_OAUTH_SCOPES,
  DEFAULT_GITHUB_OAUTH_SCOPES,
  DEFAULT_GITLAB_OAUTH_SCOPES,
  DEFAULT_GMAIL_OAUTH_SCOPES,
  DEFAULT_GOOGLE_ANALYTICS_OAUTH_SCOPES,
  DEFAULT_GOOGLE_CALENDAR_OAUTH_SCOPES,
  DEFAULT_GOOGLE_CHAT_OAUTH_SCOPES,
  DEFAULT_GOOGLE_DOCS_OAUTH_SCOPES,
  DEFAULT_GOOGLE_MEET_OAUTH_SCOPES,
  DEFAULT_GOOGLE_SHEETS_OAUTH_SCOPES,
  DEFAULT_GOOGLE_SLIDES_OAUTH_SCOPES,
  DEFAULT_BITLY_OAUTH_SCOPES,
  DEFAULT_FACEBOOK_OAUTH_SCOPES,
  DEFAULT_INSTAGRAM_OAUTH_SCOPES,
  DEFAULT_LINKEDIN_OAUTH_SCOPES,
  DEFAULT_MAILCHIMP_OAUTH_SCOPES,
  DEFAULT_PAYPAL_OAUTH_SCOPES,
  DEFAULT_SHOPIFY_OAUTH_SCOPES,
  DEFAULT_SPOTIFY_OAUTH_SCOPES,
  DEFAULT_STRAVA_OAUTH_SCOPES,
  DEFAULT_STRIPE_OAUTH_SCOPES,
  DEFAULT_TWITTER_X_OAUTH_SCOPES,
  DEFAULT_WHATSAPP_OAUTH_SCOPES,
  DEFAULT_ZOOM_OAUTH_SCOPES,
  DEFAULT_YOUTUBE_OAUTH_SCOPES
} from "../src/shared/contracts";
import { oauthScopesCover } from "../src/connectors/catalog";
import { createOAuthToolRuntime, requestOAuthClientCredentialsToken } from "../src/connectors/oauth";
import {
  createToolRegistry,
  GitHubApiRequestInput,
  GitHubApiRequestOutput,
  GmailCreateDraftInput,
  GmailCreateDraftOutput,
  GmailMarkProcessedInput,
  GmailMarkProcessedOutput,
  GmailReadMessageInput,
  GmailReadMessageOutput,
  GmailSearchMessagesInput,
  GmailSearchMessagesOutput,
  ToolHandlerContext
} from "../src/tools";
import type { OAuthConnectorAccount } from "../src/shared/types";
import { closeServer, listen } from "./http-server-fixture";

async function createTestBaseDir(): Promise<string> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-oauth-"));
  await fs.mkdir(path.join(baseDir, "workflows"), { recursive: true });
  await fs.cp(path.resolve(process.cwd(), "src", "skills", "manifests"), path.join(baseDir, "src", "skills", "manifests"), { recursive: true });
  return baseDir;
}

async function readRequestBody(request: http.IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

test("OAuth routes own account, app, and authorization endpoints", async () => {
  const routeSource = await fs.readFile(path.resolve(process.cwd(), "src/api/routes/oauth.ts"), "utf8");

  assert.match(routeSource, /GET \/oauth\/accounts/);
  assert.match(routeSource, /GET \/oauth\/apps\/:connectorId/);
  assert.match(routeSource, /POST \/oauth\/apps\/:connectorId/);
  assert.match(routeSource, /POST \/oauth\/apps\/:connectorId\/start/);
  assert.match(routeSource, /POST \/oauth\/start/);
  assert.match(routeSource, /POST \/oauth\/callback/);
  assert.match(routeSource, /POST \/oauth\/accounts\/:id\/refresh/);
  assert.match(routeSource, /POST \/oauth\/accounts\/:id\/revoke/);
});

test("OAuth connector lifecycle stores account metadata and refreshes tokens", async () => {
  const baseDir = await createTestBaseDir();
  const tokenRequests: URLSearchParams[] = [];
  const tokenServer = http.createServer(async (request, response) => {
    const body = new URLSearchParams(await readRequestBody(request));
    tokenRequests.push(body);
    response.setHeader("content-type", "application/json");
    if (body.get("grant_type") === "authorization_code") {
      response.end(JSON.stringify({
        access_token: "first-access-token",
        refresh_token: "refresh-token",
        token_type: "Bearer",
        scope: "https://www.googleapis.com/auth/gmail.compose",
        expires_in: 3600
      }));
      return;
    }
    response.end(JSON.stringify({
      access_token: "refreshed-access-token",
      token_type: "Bearer",
      expires_in: 3600
    }));
  });

  const service = await createHarnessService(baseDir);
  const tokenEndpoint = await listen(tokenServer);
  try {
    const start = await service.startOAuthAuthorization({
      connectorId: "gmail",
      clientId: "client-id",
      clientSecret: "client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      authorizationEndpoint: "https://accounts.example.test/oauth",
      tokenEndpoint
    });
    const authorizationUrl = new URL(start.authorizationUrl);
    assert.equal(authorizationUrl.searchParams.get("access_type"), "offline");
    assert.equal(authorizationUrl.searchParams.get("prompt"), "consent");
    assert.equal(authorizationUrl.searchParams.get("include_granted_scopes"), "false");
    assert.equal(authorizationUrl.searchParams.get("scope"), DEFAULT_GMAIL_OAUTH_SCOPES.join(" "));
    assert.equal(authorizationUrl.searchParams.get("state"), start.account.state);

    const connected = await service.completeOAuthAuthorization({
      state: start.account.state,
      code: "auth-code",
      accountEmail: "person@example.com"
    });
    assert.equal(connected.status, "connected");
    assert.equal(connected.accountEmail, "person@example.com");
    assert.ok(connected.tokenSecretId);
    const tokenSecretId = connected.tokenSecretId;
    assert.equal(tokenRequests[0].get("grant_type"), "authorization_code");
    assert.equal(tokenRequests[0].get("client_secret"), "client-secret");

    const refreshed = await service.refreshOAuthConnectorAccount(connected.id);
    assert.equal(refreshed.status, "connected");
    assert.equal(tokenRequests[1].get("grant_type"), "refresh_token");
    assert.equal(tokenRequests[1].get("refresh_token"), "refresh-token");

    const accounts = service.listOAuthConnectorAccounts({ connectorId: "gmail" });
    assert.equal(accounts.length, 1);
    assert.equal(accounts[0].id, connected.id);

    const revoked = await service.revokeOAuthConnectorAccount(connected.id);
    assert.equal(revoked.status, "revoked");
    assert.equal(revoked.tokenSecretId, undefined);
    assert.equal(revoked.expiresAt, undefined);
    assert.throws(() => service.getSecret(tokenSecretId), /Secret record not found/);
    assert.throws(() => service.getSecret(start.account.clientSecretId), /Secret record not found/);
    const revokedAccounts = service.listOAuthConnectorAccounts({ connectorId: "gmail" });
    assert.equal(revokedAccounts.length, 0);
  } finally {
    service.close();
    await closeServer(tokenServer);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("OAuth refresh marks revoked refresh tokens expired", async () => {
  const baseDir = await createTestBaseDir();
  const tokenServer = http.createServer(async (request, response) => {
    const body = new URLSearchParams(await readRequestBody(request));
    response.setHeader("content-type", "application/json");
    if (body.get("grant_type") === "authorization_code") {
      response.end(JSON.stringify({
        access_token: "first-access-token",
        refresh_token: "revoked-refresh-token",
        token_type: "Bearer",
        scope: "https://www.googleapis.com/auth/calendar.readonly",
        expires_in: 1
      }));
      return;
    }
    response.statusCode = 400;
    response.end(JSON.stringify({
      error: "invalid_grant",
      error_description: "Token has been expired or revoked."
    }));
  });

  const service = await createHarnessService(baseDir);
  const tokenEndpoint = await listen(tokenServer);
  try {
    const start = await service.startOAuthAuthorization({
      connectorId: "google-calendar",
      clientId: "client-id",
      clientSecret: "client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      authorizationEndpoint: "https://accounts.example.test/oauth",
      tokenEndpoint
    });
    const connected = await service.completeOAuthAuthorization({
      state: start.account.state,
      code: "auth-code",
      accountEmail: "person@example.com"
    });

    await assert.rejects(
      () => service.refreshOAuthConnectorAccount(connected.id),
      /invalid_grant/
    );
    const accounts = service.listOAuthConnectorAccounts({ connectorId: "google-calendar" });
    assert.equal(accounts[0]?.status, "expired");
    assert.match(accounts[0]?.lastError ?? "", /invalid_grant/);
  } finally {
    service.close();
    await closeServer(tokenServer);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("OAuth reconnect updates the expired account instead of creating a duplicate", async () => {
  const baseDir = await createTestBaseDir();
  const tokenServer = http.createServer(async (request, response) => {
    const body = new URLSearchParams(await readRequestBody(request));
    response.setHeader("content-type", "application/json");
    if (body.get("grant_type") === "authorization_code") {
      const code = body.get("code");
      response.end(JSON.stringify({
        access_token: code === "reconnect-code" ? "reconnected-access-token" : "first-access-token",
        refresh_token: code === "reconnect-code" ? "reconnected-refresh-token" : "revoked-refresh-token",
        token_type: "Bearer",
        scope: "https://www.googleapis.com/auth/calendar.events.readonly",
        expires_in: 3600
      }));
      return;
    }
    response.statusCode = 400;
    response.end(JSON.stringify({
      error: "invalid_grant",
      error_description: "Token has been expired or revoked."
    }));
  });

  const service = await createHarnessService(baseDir);
  const tokenEndpoint = await listen(tokenServer);
  try {
    const start = await service.startOAuthAuthorization({
      connectorId: "google-calendar",
      clientId: "client-id",
      clientSecret: "client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      authorizationEndpoint: "https://accounts.example.test/oauth",
      tokenEndpoint
    });
    const connected = await service.completeOAuthAuthorization({
      state: start.account.state,
      code: "auth-code",
      accountEmail: "person@example.com"
    });

    await assert.rejects(
      () => service.refreshOAuthConnectorAccount(connected.id),
      /invalid_grant/
    );
    assert.equal(service.listOAuthConnectorAccounts({ connectorId: "google-calendar" })[0]?.status, "expired");

    const reconnect = await service.startOAuthAuthorization({
      connectorId: "google-calendar",
      reconnectAccountId: connected.id,
      clientId: "client-id",
      clientSecret: "client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      authorizationEndpoint: "https://accounts.example.test/oauth",
      tokenEndpoint
    });
    assert.notEqual(reconnect.account.id, connected.id);
    const reconnected = await service.completeOAuthAuthorization({
      state: reconnect.account.state,
      code: "reconnect-code",
      accountEmail: "person@example.com"
    });
    assert.equal(reconnected.id, connected.id);
    assert.equal(reconnected.status, "connected");
    assert.equal(reconnected.accountEmail, "person@example.com");

    const accounts = service.listOAuthConnectorAccounts({ connectorId: "google-calendar" });
    assert.equal(accounts.length, 1);
    assert.equal(accounts[0]?.id, connected.id);
    assert.equal(accounts[0]?.status, "connected");
    assert.equal(accounts[0]?.lastError, undefined);
  } finally {
    service.close();
    await closeServer(tokenServer);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("OAuth runtime falls back to connected replacement account for same email", async () => {
  const baseDir = await createTestBaseDir();
  const tokenServer = http.createServer(async (request, response) => {
    const body = new URLSearchParams(await readRequestBody(request));
    response.setHeader("content-type", "application/json");
    if (body.get("grant_type") === "authorization_code") {
      const code = body.get("code");
      response.end(JSON.stringify({
        access_token: code === "replacement-code" ? "replacement-access-token" : "stale-access-token",
        refresh_token: code === "replacement-code" ? "replacement-refresh-token" : "stale-refresh-token",
        token_type: "Bearer",
        scope: "https://www.googleapis.com/auth/gmail.readonly",
        expires_in: code === "replacement-code" ? 3600 : 1
      }));
      return;
    }
    if (body.get("refresh_token") === "stale-refresh-token") {
      response.statusCode = 400;
      response.end(JSON.stringify({
        error: "invalid_grant",
        error_description: "Token has been expired or revoked."
      }));
      return;
    }
    response.end(JSON.stringify({
      access_token: "refreshed-replacement-access-token",
      token_type: "Bearer",
      scope: "https://www.googleapis.com/auth/gmail.readonly",
      expires_in: 3600
    }));
  });

  const service = await createHarnessService(baseDir);
  const tokenEndpoint = await listen(tokenServer);
  try {
    const staleStart = await service.startOAuthAuthorization({
      connectorId: "gmail",
      clientId: "client-id",
      clientSecret: "client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      authorizationEndpoint: "https://accounts.example.test/oauth",
      tokenEndpoint,
      scopes: ["https://www.googleapis.com/auth/gmail.readonly"]
    });
    const staleAccount = await service.completeOAuthAuthorization({
      state: staleStart.account.state,
      code: "stale-code",
      accountEmail: "person@example.com"
    });
    const replacementStart = await service.startOAuthAuthorization({
      connectorId: "gmail",
      clientId: "client-id",
      clientSecret: "client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      authorizationEndpoint: "https://accounts.example.test/oauth",
      tokenEndpoint,
      scopes: ["https://www.googleapis.com/auth/gmail.readonly"]
    });
    const replacementAccount = await service.completeOAuthAuthorization({
      state: replacementStart.account.state,
      code: "replacement-code",
      accountEmail: "person@example.com"
    });

    const internals = service as unknown as Parameters<typeof createOAuthToolRuntime> extends [infer Paths, infer Database] ? {
      dependencies: { paths: Paths; database: Database };
    } : never;
    const oauth = createOAuthToolRuntime(internals.dependencies.paths, internals.dependencies.database);
    const accessToken = await oauth.getAccessToken(staleAccount.id, ["https://www.googleapis.com/auth/gmail.readonly"]);
    assert.equal(accessToken, "replacement-access-token");
    const visibleAccounts = service.listOAuthConnectorAccounts({ connectorId: "gmail" });
    assert.equal(visibleAccounts.some((account) => account.id === staleAccount.id), false);
    assert.equal(visibleAccounts.find((account) => account.id === replacementAccount.id)?.status, "connected");
  } finally {
    service.close();
    await closeServer(tokenServer);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("OAuth account list keeps only the latest expired token per connector email", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  try {
    const internals = service as unknown as {
      dependencies: {
        database: {
          upsertOAuthConnectorAccount: (account: OAuthConnectorAccount) => void;
        };
      };
    };
    const baseAccount: OAuthConnectorAccount = {
      id: "oauth_expired_oldest",
      provider: "google",
      connectorId: "gmail",
      label: "Gmail",
      status: "expired",
      scopes: ["https://www.googleapis.com/auth/gmail.readonly"],
      clientId: "client-id",
      clientSecretId: "client-secret-id",
      tokenSecretId: "token-secret-oldest",
      redirectUri: "http://127.0.0.1/oauth/callback",
      authorizationEndpoint: "https://accounts.example.test/oauth",
      tokenEndpoint: "https://accounts.example.test/token",
      state: "state-oldest",
      accountEmail: "person@example.com",
      metadata: {},
      createdAt: "2026-06-25T09:00:00.000Z",
      updatedAt: "2026-06-25T09:00:00.000Z",
      lastError: "invalid_grant"
    };
    for (const account of [
      baseAccount,
      {
        ...baseAccount,
        id: "oauth_expired_middle",
        tokenSecretId: "token-secret-middle",
        state: "state-middle",
        updatedAt: "2026-06-25T10:00:00.000Z"
      },
      {
        ...baseAccount,
        id: "oauth_expired_latest",
        tokenSecretId: "token-secret-latest",
        state: "state-latest",
        updatedAt: "2026-06-25T11:00:00.000Z"
      },
      {
        ...baseAccount,
        id: "oauth_other_email",
        tokenSecretId: "token-secret-other",
        state: "state-other",
        accountEmail: "other@example.com",
        updatedAt: "2026-06-25T08:00:00.000Z"
      }
    ] satisfies OAuthConnectorAccount[]) {
      internals.dependencies.database.upsertOAuthConnectorAccount(account);
    }

    const accounts = service.listOAuthConnectorAccounts({ connectorId: "gmail" });
    assert.deepEqual(accounts.map((account) => account.id).sort(), ["oauth_expired_latest", "oauth_other_email"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("OAuth callback detaches superseded expired connector tokens while preserving account fallback", async () => {
  const baseDir = await createTestBaseDir();
  const tokenServer = http.createServer(async (request, response) => {
    const body = new URLSearchParams(await readRequestBody(request));
    response.setHeader("content-type", "application/json");
    if (body.get("grant_type") === "refresh_token") {
      response.end(JSON.stringify({
        access_token: "refreshed-fresh-access-token",
        token_type: "Bearer",
        scope: "https://www.googleapis.com/auth/gmail.readonly",
        expires_in: 3600
      }));
      return;
    }
    response.end(JSON.stringify({
      access_token: "fresh-access-token",
      refresh_token: "fresh-refresh-token",
      token_type: "Bearer",
      scope: "https://www.googleapis.com/auth/gmail.readonly",
      expires_in: 3600
    }));
  });
  const service = await createHarnessService(baseDir);
  const tokenEndpoint = await listen(tokenServer);
  try {
    const internals = service as unknown as {
      dependencies: {
        database: {
          getOAuthConnectorAccount: (id: string) => OAuthConnectorAccount | undefined;
          upsertOAuthConnectorAccount: (account: OAuthConnectorAccount) => void;
        };
      };
    };
    internals.dependencies.database.upsertOAuthConnectorAccount({
      id: "oauth_expired_to_delete",
      provider: "google",
      connectorId: "gmail",
      label: "Gmail",
      status: "expired",
      scopes: ["https://www.googleapis.com/auth/gmail.readonly"],
      clientId: "old-client-id",
      clientSecretId: "old-client-secret-id",
      tokenSecretId: "old-token-secret-id",
      redirectUri: "http://127.0.0.1/oauth/callback",
      authorizationEndpoint: "https://accounts.example.test/oauth",
      tokenEndpoint,
      state: "old-state",
      accountEmail: "person@example.com",
      metadata: {},
      createdAt: "2026-06-25T09:00:00.000Z",
      updatedAt: "2026-06-25T09:00:00.000Z",
      lastError: "invalid_grant"
    });

    const start = await service.startOAuthAuthorization({
      connectorId: "gmail",
      clientId: "client-id",
      clientSecret: "client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      authorizationEndpoint: "https://accounts.example.test/oauth",
      tokenEndpoint,
      scopes: ["https://www.googleapis.com/auth/gmail.readonly"]
    });
    const connected = await service.completeOAuthAuthorization({
      state: start.account.state,
      code: "auth-code",
      accountEmail: "person@example.com"
    });

    const superseded = internals.dependencies.database.getOAuthConnectorAccount("oauth_expired_to_delete");
    assert.equal(superseded?.status, "expired");
    assert.equal(superseded?.tokenSecretId, undefined);
    assert.equal(superseded?.metadata.supersededByAccountId, connected.id);
    assert.deepEqual(service.listOAuthConnectorAccounts({ connectorId: "gmail" }).map((account) => account.id), [connected.id]);

    const runtimeInternals = service as unknown as Parameters<typeof createOAuthToolRuntime> extends [infer Paths, infer Database] ? {
      dependencies: { paths: Paths; database: Database };
    } : never;
    const oauth = createOAuthToolRuntime(runtimeInternals.dependencies.paths, runtimeInternals.dependencies.database);
    assert.equal(
      await oauth.getAccessToken("oauth_expired_to_delete", ["https://www.googleapis.com/auth/gmail.readonly"]),
      "fresh-access-token"
    );
  } finally {
    service.close();
    await closeServer(tokenServer);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("Gmail OAuth callback resolves the connected account email when Google profile is available", async () => {
  const baseDir = await createTestBaseDir();
  const originalFetch = globalThis.fetch;
  const tokenServer = http.createServer(async (request, response) => {
    const body = new URLSearchParams(await readRequestBody(request));
    response.setHeader("content-type", "application/json");
    assert.equal(body.get("grant_type"), "authorization_code");
    response.end(JSON.stringify({
      access_token: "profile-access-token",
      refresh_token: "refresh-token",
      token_type: "Bearer",
      scope: "https://www.googleapis.com/auth/gmail.readonly",
      expires_in: 3600
    }));
  });
  const service = await createHarnessService(baseDir);
  const tokenEndpoint = await listen(tokenServer);
  try {
    globalThis.fetch = async (input, init) => {
      if (String(input) !== "https://gmail.googleapis.com/gmail/v1/users/me/profile") {
        return originalFetch(input, init);
      }
      assert.equal(String(input), "https://gmail.googleapis.com/gmail/v1/users/me/profile");
      assert.equal((init?.headers as Record<string, string>).authorization, "Bearer profile-access-token");
      return new Response(JSON.stringify({ emailAddress: "resolved@example.com" }), {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    };
    const start = await service.startOAuthAuthorization({
      connectorId: "gmail",
      clientId: "client-id",
      clientSecret: "client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      authorizationEndpoint: "https://accounts.example.test/oauth",
      tokenEndpoint
    });
    const connected = await service.completeOAuthAuthorization({
      state: start.account.state,
      code: "auth-code"
    });
    assert.equal(connected.accountEmail, "resolved@example.com");
  } finally {
    globalThis.fetch = originalFetch;
    service.close();
    await closeServer(tokenServer);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("configured OAuth app starts Gmail account authorization without prompting for client credentials", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  try {
    const config = await service.saveOAuthAppConfig({
      connectorId: "gmail",
      clientId: "configured-client-id",
      clientSecret: "configured-client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      scopes: [
        "https://www.googleapis.com/auth/gmail.readonly",
        "https://www.googleapis.com/auth/gmail.metadata"
      ],
      authorizationEndpoint: "https://accounts.example.test/oauth",
      tokenEndpoint: "https://accounts.example.test/token"
    });
    assert.equal(config.clientId, "configured-client-id");
    assert.equal(config.clientSecretConfigured, true);
    assert.deepEqual(config.scopes, ["https://www.googleapis.com/auth/gmail.readonly"]);

    const start = await service.startConfiguredOAuthAuthorization("gmail");
    const authorizationUrl = new URL(start.authorizationUrl);
    assert.equal(authorizationUrl.searchParams.get("client_id"), "configured-client-id");
    assert.equal(authorizationUrl.searchParams.get("redirect_uri"), "http://127.0.0.1/oauth/callback");
    assert.equal(authorizationUrl.searchParams.get("scope"), "https://www.googleapis.com/auth/gmail.readonly");
    assert.equal(start.account.metadata.source, "configured-oauth-app");
    assert.equal(start.account.clientId, "configured-client-id");
    assert.equal(start.account.clientSecretId, "oauth_app_google_gmail_client_secret");
    assert.equal(service.listSecrets({ kind: "oauth-client-secret", provider: "google" }).length, 1);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("configured OAuth app can update metadata without re-entering the client secret", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  try {
    await service.saveOAuthAppConfig({
      connectorId: "gmail",
      clientId: "configured-client-id",
      clientSecret: "configured-client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      authorizationEndpoint: "https://accounts.example.test/oauth",
      tokenEndpoint: "https://accounts.example.test/token"
    });

    const updated = await service.saveOAuthAppConfig({
      connectorId: "gmail",
      clientId: "updated-client-id",
      redirectUri: "http://127.0.0.1/oauth/updated-callback",
      authorizationEndpoint: "https://accounts.example.test/oauth",
      tokenEndpoint: "https://accounts.example.test/token"
    });
    assert.equal(updated.clientId, "updated-client-id");
    assert.equal(updated.clientSecretConfigured, true);
    assert.equal(updated.redirectUri, "http://127.0.0.1/oauth/updated-callback");

    const start = await service.startConfiguredOAuthAuthorization("gmail");
    const authorizationUrl = new URL(start.authorizationUrl);
    assert.equal(authorizationUrl.searchParams.get("client_id"), "updated-client-id");
    assert.equal(start.account.clientSecretId, "oauth_app_google_gmail_client_secret");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("Google connector app config can reuse an existing Google OAuth client secret", async () => {
  const baseDir = await createTestBaseDir();
  const tokenRequests: URLSearchParams[] = [];
  const tokenServer = http.createServer(async (request, response) => {
    tokenRequests.push(new URLSearchParams(await readRequestBody(request)));
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({
      access_token: "drive-access-token",
      refresh_token: "drive-refresh-token",
      token_type: "Bearer",
      scope: "https://www.googleapis.com/auth/drive.file",
      expires_in: 3600
    }));
  });
  const service = await createHarnessService(baseDir);
  const tokenEndpoint = await listen(tokenServer);
  try {
    await service.saveOAuthAppConfig({
      connectorId: "gmail",
      clientId: "shared-google-client-id",
      clientSecret: "shared-google-client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      tokenEndpoint
    });

    const driveConfig = await service.saveOAuthAppConfig({
      connectorId: "google-drive",
      clientId: "shared-google-client-id",
      sourceConnectorId: "gmail",
      redirectUri: "http://127.0.0.1/oauth/callback",
      scopes: ["https://www.googleapis.com/auth/drive.file"],
      tokenEndpoint
    });

    assert.equal(driveConfig.provider, "google");
    assert.equal(driveConfig.clientSecretConfigured, true);
    assert.equal(driveConfig.sourceConnectorId, "gmail");
    assert.equal(service.listSecrets({ kind: "oauth-client-secret", provider: "google" }).length, 2);

    const start = await service.startConfiguredOAuthAuthorization("google-drive");
    const authorizationUrl = new URL(start.authorizationUrl);
    assert.equal(authorizationUrl.searchParams.get("include_granted_scopes"), "false");
    const connected = await service.completeOAuthAuthorization({
      state: start.account.state,
      code: "drive-auth-code",
      accountEmail: "drive-user@example.com"
    });
    assert.equal(connected.status, "connected");
    assert.equal(tokenRequests[0].get("client_id"), "shared-google-client-id");
    assert.equal(tokenRequests[0].get("client_secret"), "shared-google-client-secret");
  } finally {
    service.close();
    await closeServer(tokenServer);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("unconfigured Gmail app advertises all supported connector scopes", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  try {
    const config = service.getOAuthAppConfig("gmail");
    assert.deepEqual(config.scopes, [...DEFAULT_GMAIL_OAUTH_SCOPES]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("configured OAuth app starts GitHub account authorization through reusable OAuth catalog", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  try {
    const config = await service.saveOAuthAppConfig({
      provider: "github",
      connectorId: "github",
      clientId: "github-client-id",
      clientSecret: "github-client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      scopes: ["read:user", "user:email"],
      authorizationEndpoint: "https://github.example.test/login/oauth/authorize",
      tokenEndpoint: "https://github.example.test/login/oauth/access_token"
    });
    assert.equal(config.provider, "github");
    assert.equal(config.clientSecretConfigured, true);
    assert.deepEqual(config.scopes, ["read:user", "user:email"]);

    const start = await service.startConfiguredOAuthAuthorization("github");
    const authorizationUrl = new URL(start.authorizationUrl);
    assert.equal(authorizationUrl.origin + authorizationUrl.pathname, "https://github.example.test/login/oauth/authorize");
    assert.equal(authorizationUrl.searchParams.get("client_id"), "github-client-id");
    assert.equal(authorizationUrl.searchParams.get("redirect_uri"), "http://127.0.0.1/oauth/callback");
    assert.equal(authorizationUrl.searchParams.get("scope"), "read:user user:email");
    assert.equal(authorizationUrl.searchParams.get("access_type"), null);
    assert.equal(start.account.provider, "github");
    assert.equal(start.account.connectorId, "github");
    assert.equal(start.account.clientSecretId, "oauth_app_github_github_client_secret");
    assert.equal(service.listSecrets({ kind: "oauth-client-secret", provider: "github" }).length, 1);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("unconfigured GitHub app advertises default OAuth scopes", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  try {
    const config = service.getOAuthAppConfig("github");
    assert.equal(config.provider, "github");
    assert.equal(config.authorizationEndpoint, "https://github.com/login/oauth/authorize");
    assert.equal(config.tokenEndpoint, "https://github.com/login/oauth/access_token");
    assert.deepEqual(config.scopes, [...DEFAULT_GITHUB_OAUTH_SCOPES]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("unconfigured GitLab and Calendly apps advertise OAuth catalog defaults", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  try {
    const gitlab = service.getOAuthAppConfig("gitlab");
    assert.equal(gitlab.provider, "gitlab");
    assert.equal(gitlab.authorizationEndpoint, "https://gitlab.com/oauth/authorize");
    assert.equal(gitlab.tokenEndpoint, "https://gitlab.com/oauth/token");
    assert.deepEqual(gitlab.scopes, [...DEFAULT_GITLAB_OAUTH_SCOPES]);

    const calendly = service.getOAuthAppConfig("calendly");
    assert.equal(calendly.provider, "calendly");
    assert.equal(calendly.authorizationEndpoint, "https://auth.calendly.com/oauth/authorize");
    assert.equal(calendly.tokenEndpoint, "https://auth.calendly.com/oauth/token");
    assert.deepEqual(calendly.scopes, [...DEFAULT_CALENDLY_OAUTH_SCOPES]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("unconfigured Google family apps advertise reusable OAuth catalog defaults", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  try {
    const expected = [
      ["google-calendar", DEFAULT_GOOGLE_CALENDAR_OAUTH_SCOPES, "https://www.googleapis.com/calendar/v3"],
      ["google-chat", DEFAULT_GOOGLE_CHAT_OAUTH_SCOPES, "https://chat.googleapis.com/v1"],
      ["google-meet", DEFAULT_GOOGLE_MEET_OAUTH_SCOPES, "https://meet.googleapis.com"],
      ["google-docs", DEFAULT_GOOGLE_DOCS_OAUTH_SCOPES, "https://docs.googleapis.com/v1"],
      ["google-sheets", DEFAULT_GOOGLE_SHEETS_OAUTH_SCOPES, "https://sheets.googleapis.com/v4"],
      ["google-slides", DEFAULT_GOOGLE_SLIDES_OAUTH_SCOPES, "https://slides.googleapis.com/v1"],
      ["google-analytics", DEFAULT_GOOGLE_ANALYTICS_OAUTH_SCOPES, "https://analyticsdata.googleapis.com/v1beta"],
      ["youtube", DEFAULT_YOUTUBE_OAUTH_SCOPES, "https://www.googleapis.com/youtube/v3"]
    ] as const;

    for (const [connectorId, scopes] of expected) {
      const config = service.getOAuthAppConfig(connectorId);
      assert.equal(config.provider, "google");
      assert.equal(config.authorizationEndpoint, "https://accounts.google.com/o/oauth2/v2/auth");
      assert.equal(config.tokenEndpoint, "https://oauth2.googleapis.com/token");
      assert.deepEqual(config.scopes, [...scopes]);
    }
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("unconfigured commerce and activity apps advertise reusable OAuth catalog defaults", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  try {
    const expected = [
      ["stripe", "stripe", "https://connect.stripe.com/oauth/authorize", "https://connect.stripe.com/oauth/token", DEFAULT_STRIPE_OAUTH_SCOPES],
      ["zoom", "zoom", "https://zoom.us/oauth/authorize", "https://zoom.us/oauth/token", DEFAULT_ZOOM_OAUTH_SCOPES],
      ["spotify", "spotify", "https://accounts.spotify.com/authorize", "https://accounts.spotify.com/api/token", DEFAULT_SPOTIFY_OAUTH_SCOPES],
      ["strava", "strava", "https://www.strava.com/oauth/authorize", "https://www.strava.com/oauth/token", DEFAULT_STRAVA_OAUTH_SCOPES],
      ["mailchimp", "mailchimp", "https://login.mailchimp.com/oauth2/authorize", "https://login.mailchimp.com/oauth2/token", DEFAULT_MAILCHIMP_OAUTH_SCOPES],
      ["bitly", "bitly", "https://bitly.com/oauth/authorize", "https://api-ssl.bitly.com/oauth/access_token", DEFAULT_BITLY_OAUTH_SCOPES],
      ["paypal", "paypal", "https://www.paypal.com/signin/authorize", "https://api-m.paypal.com/v1/oauth2/token", DEFAULT_PAYPAL_OAUTH_SCOPES],
      ["shopify", "shopify", "https://shop.myshopify.com/admin/oauth/authorize", "https://shop.myshopify.com/admin/oauth/access_token", DEFAULT_SHOPIFY_OAUTH_SCOPES]
    ] as const;

    for (const [connectorId, provider, authorizationEndpoint, tokenEndpoint, scopes] of expected) {
      const config = service.getOAuthAppConfig(connectorId);
      assert.equal(config.provider, provider);
      assert.equal(config.authorizationEndpoint, authorizationEndpoint);
      assert.equal(config.tokenEndpoint, tokenEndpoint);
      assert.deepEqual(config.scopes, [...scopes]);
    }
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("unconfigured social apps advertise reusable OAuth catalog defaults", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  try {
    const expected = [
      ["linkedin", "linkedin", "https://www.linkedin.com/oauth/v2/authorization", "https://www.linkedin.com/oauth/v2/accessToken", DEFAULT_LINKEDIN_OAUTH_SCOPES],
      ["facebook", "facebook", "https://www.facebook.com/v25.0/dialog/oauth", "https://graph.facebook.com/v25.0/oauth/access_token", DEFAULT_FACEBOOK_OAUTH_SCOPES],
      ["instagram", "instagram", "https://www.facebook.com/v25.0/dialog/oauth", "https://graph.facebook.com/v25.0/oauth/access_token", DEFAULT_INSTAGRAM_OAUTH_SCOPES],
      ["whatsapp", "whatsapp", "https://www.facebook.com/v25.0/dialog/oauth", "https://graph.facebook.com/v25.0/oauth/access_token", DEFAULT_WHATSAPP_OAUTH_SCOPES],
      ["twitter-x", "twitter-x", "https://x.com/i/oauth2/authorize", "https://api.x.com/2/oauth2/token", DEFAULT_TWITTER_X_OAUTH_SCOPES]
    ] as const;

    for (const [connectorId, provider, authorizationEndpoint, tokenEndpoint, scopes] of expected) {
      const config = service.getOAuthAppConfig(connectorId);
      assert.equal(config.provider, provider);
      assert.equal(config.authorizationEndpoint, authorizationEndpoint);
      assert.equal(config.tokenEndpoint, tokenEndpoint);
      assert.deepEqual(config.scopes, [...scopes]);
    }
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("PayPal client credentials token exchange uses basic client authentication", async () => {
  const tokenServer = http.createServer(async (request, response) => {
    const body = new URLSearchParams(await readRequestBody(request));
    assert.equal(request.headers.authorization, `Basic ${Buffer.from("paypal-client-id:paypal-client-secret").toString("base64")}`);
    assert.equal(body.get("grant_type"), "client_credentials");
    assert.equal(body.get("client_id"), null);
    assert.equal(body.get("client_secret"), null);
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({
      access_token: "paypal-access-token",
      token_type: "Bearer",
      expires_in: 31668,
      scope: "https://uri.paypal.com/services/payments/payment/authcapture"
    }));
  });
  const tokenEndpoint = await listen(tokenServer);
  try {
    const token = await requestOAuthClientCredentialsToken({
      connectorId: "paypal",
      tokenEndpoint,
      clientId: "paypal-client-id",
      clientSecret: "paypal-client-secret"
    });
    assert.equal(token.access_token, "paypal-access-token");
    assert.equal(token.token_type, "Bearer");
  } finally {
    await closeServer(tokenServer);
  }
});

test("Shopify configured OAuth start uses shop-domain endpoints and comma scopes", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  try {
    await service.saveOAuthAppConfig({
      provider: "shopify",
      connectorId: "shopify",
      clientId: "shopify-client-id",
      clientSecret: "shopify-client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      scopes: [...DEFAULT_SHOPIFY_OAUTH_SCOPES],
      authorizationEndpoint: "https://shop.myshopify.com/admin/oauth/authorize",
      tokenEndpoint: "https://shop.myshopify.com/admin/oauth/access_token"
    });

    const start = await service.startConfiguredOAuthAuthorization("shopify", {
      shopDomain: "sample-shop",
      apiVersion: "2026-01"
    });
    const authorizationUrl = new URL(start.authorizationUrl);
    assert.equal(authorizationUrl.origin + authorizationUrl.pathname, "https://sample-shop.myshopify.com/admin/oauth/authorize");
    assert.equal(authorizationUrl.searchParams.get("scope"), "read_products,read_orders,write_orders");
    assert.equal(start.account.tokenEndpoint, "https://sample-shop.myshopify.com/admin/oauth/access_token");
    assert.equal(start.account.accountEmail, undefined);
    assert.equal(start.account.metadata.shopDomain, "sample-shop.myshopify.com");
    assert.equal(start.account.metadata.apiBaseUrl, "https://sample-shop.myshopify.com/admin/api/2026-01");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("Shopify OAuth callback stores shop metadata as account display", async () => {
  const baseDir = await createTestBaseDir();
  const tokenServer = http.createServer(async (request, response) => {
    const body = new URLSearchParams(await readRequestBody(request));
    assert.equal(body.get("client_id"), "shopify-client-id");
    assert.equal(body.get("client_secret"), "shopify-client-secret");
    assert.equal(body.get("code"), "shopify-code");
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({
      access_token: "shopify-access-token",
      scope: "read_products,read_orders,write_orders"
    }));
  });
  const service = await createHarnessService(baseDir);
  const tokenEndpoint = await listen(tokenServer);
  try {
    await service.saveOAuthAppConfig({
      provider: "shopify",
      connectorId: "shopify",
      clientId: "shopify-client-id",
      clientSecret: "shopify-client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      scopes: [...DEFAULT_SHOPIFY_OAUTH_SCOPES],
      authorizationEndpoint: "https://shop.myshopify.com/admin/oauth/authorize",
      tokenEndpoint: "https://shop.myshopify.com/admin/oauth/access_token"
    });
    const start = await service.startConfiguredOAuthAuthorization("shopify", {
      shopDomain: "sample-shop.myshopify.com"
    });
    const connected = await service.completeOAuthAuthorization({
      state: start.account.state,
      code: "shopify-code",
      tokenEndpoint
    });
    assert.equal(connected.status, "connected");
    assert.equal(connected.accountEmail, "sample-shop.myshopify.com");
    assert.equal(connected.metadata.shopDomain, "sample-shop.myshopify.com");
    assert.deepEqual(connected.scopes, [...DEFAULT_SHOPIFY_OAUTH_SCOPES]);
  } finally {
    service.close();
    await closeServer(tokenServer);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("Bitly OAuth callback stores URL-encoded access token responses", async () => {
  const baseDir = await createTestBaseDir();
  const tokenServer = http.createServer(async (request, response) => {
    const body = new URLSearchParams(await readRequestBody(request));
    assert.equal(body.get("client_id"), "bitly-client-id");
    assert.equal(body.get("client_secret"), "bitly-client-secret");
    assert.equal(body.get("code"), "bitly-code");
    assert.equal(body.get("redirect_uri"), "http://127.0.0.1/oauth/callback");
    response.setHeader("content-type", "application/x-www-form-urlencoded");
    response.end("access_token=bitly-access-token&login=bitly-user");
  });
  const service = await createHarnessService(baseDir);
  const tokenEndpoint = await listen(tokenServer);
  try {
    const start = await service.startOAuthAuthorization({
      provider: "bitly",
      connectorId: "bitly",
      clientId: "bitly-client-id",
      clientSecret: "bitly-client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      scopes: [],
      authorizationEndpoint: "https://bitly.com/oauth/authorize",
      tokenEndpoint
    });
    const connected = await service.completeOAuthAuthorization({
      state: start.account.state,
      code: "bitly-code",
      accountEmail: "bitly-user@example.com"
    });
    assert.equal(connected.status, "connected");
    assert.equal(connected.accountEmail, "bitly-user@example.com");
    assert.deepEqual(connected.scopes, []);
  } finally {
    service.close();
    await closeServer(tokenServer);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("Strava authorization uses comma-delimited scopes from reusable OAuth catalog", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  try {
    await service.saveOAuthAppConfig({
      provider: "strava",
      connectorId: "strava",
      clientId: "strava-client-id",
      clientSecret: "strava-client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      scopes: [...DEFAULT_STRAVA_OAUTH_SCOPES],
      authorizationEndpoint: "https://www.strava.com/oauth/authorize",
      tokenEndpoint: "https://www.strava.com/oauth/token"
    });

    const start = await service.startConfiguredOAuthAuthorization("strava");
    const authorizationUrl = new URL(start.authorizationUrl);
    assert.equal(authorizationUrl.origin + authorizationUrl.pathname, "https://www.strava.com/oauth/authorize");
    assert.equal(authorizationUrl.searchParams.get("scope"), "read,profile:read_all,activity:read");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("Spotify OAuth callback exchanges tokens with basic client authentication", async () => {
  const baseDir = await createTestBaseDir();
  const tokenServer = http.createServer(async (request, response) => {
    const body = new URLSearchParams(await readRequestBody(request));
    assert.equal(request.headers.authorization, `Basic ${Buffer.from("spotify-client-id:spotify-client-secret").toString("base64")}`);
    assert.equal(body.get("grant_type"), "authorization_code");
    assert.equal(body.get("client_id"), null);
    assert.equal(body.get("client_secret"), null);
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({
      access_token: "spotify-access-token",
      refresh_token: "spotify-refresh-token",
      token_type: "Bearer",
      expires_in: 3600,
      scope: "user-read-private user-read-email playlist-read-private"
    }));
  });
  const service = await createHarnessService(baseDir);
  const tokenEndpoint = await listen(tokenServer);
  try {
    const start = await service.startOAuthAuthorization({
      provider: "spotify",
      connectorId: "spotify",
      clientId: "spotify-client-id",
      clientSecret: "spotify-client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      scopes: [...DEFAULT_SPOTIFY_OAUTH_SCOPES],
      authorizationEndpoint: "https://accounts.spotify.com/authorize",
      tokenEndpoint
    });
    const connected = await service.completeOAuthAuthorization({
      state: start.account.state,
      code: "spotify-code",
      accountEmail: "listener@example.com"
    });
    assert.equal(connected.status, "connected");
    assert.equal(connected.accountEmail, "listener@example.com");
    assert.deepEqual(connected.scopes, [...DEFAULT_SPOTIFY_OAUTH_SCOPES]);
  } finally {
    service.close();
    await closeServer(tokenServer);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("Twitter/X OAuth authorization uses PKCE and exchanges the verifier", async () => {
  const baseDir = await createTestBaseDir();
  const tokenServer = http.createServer(async (request, response) => {
    const body = new URLSearchParams(await readRequestBody(request));
    assert.equal(request.headers.authorization, `Basic ${Buffer.from("x-client-id:x-client-secret").toString("base64")}`);
    assert.equal(body.get("grant_type"), "authorization_code");
    assert.equal(body.get("client_id"), null);
    assert.equal(body.get("client_secret"), null);
    assert.equal(body.get("code"), "x-code");
    assert.ok(body.get("code_verifier"));
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({
      access_token: "x-access-token",
      refresh_token: "x-refresh-token",
      token_type: "Bearer",
      expires_in: 7200,
      scope: "tweet.read users.read offline.access"
    }));
  });
  const service = await createHarnessService(baseDir);
  const tokenEndpoint = await listen(tokenServer);
  try {
    const start = await service.startOAuthAuthorization({
      provider: "twitter-x",
      connectorId: "twitter-x",
      clientId: "x-client-id",
      clientSecret: "x-client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      scopes: [...DEFAULT_TWITTER_X_OAUTH_SCOPES],
      authorizationEndpoint: "https://x.com/i/oauth2/authorize",
      tokenEndpoint
    });
    const authorizationUrl = new URL(start.authorizationUrl);
    assert.equal(authorizationUrl.searchParams.get("code_challenge_method"), "S256");
    assert.ok(authorizationUrl.searchParams.get("code_challenge"));
    assert.equal(authorizationUrl.searchParams.get("scope"), "tweet.read users.read offline.access");
    assert.equal(typeof start.account.metadata.oauthCodeVerifier, "string");

    const connected = await service.completeOAuthAuthorization({
      state: start.account.state,
      code: "x-code",
      accountEmail: "x-user@example.com"
    });
    assert.equal(connected.status, "connected");
    assert.equal(connected.accountEmail, "x-user@example.com");
    assert.equal(connected.metadata.oauthCodeVerifier, undefined);
    assert.deepEqual(connected.scopes, [...DEFAULT_TWITTER_X_OAUTH_SCOPES]);
  } finally {
    service.close();
    await closeServer(tokenServer);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("GitHub OAuth callback stores URL-encoded token exchange responses", async () => {
  const baseDir = await createTestBaseDir();
  const originalFetch = globalThis.fetch;
  const tokenServer = http.createServer(async (request, response) => {
    const body = new URLSearchParams(await readRequestBody(request));
    assert.equal(body.get("grant_type"), "authorization_code");
    assert.equal(request.headers.accept, "application/json");
    response.setHeader("content-type", "application/x-www-form-urlencoded");
    response.end("access_token=github-access-token&scope=read:user,user:email&token_type=bearer");
  });
  const service = await createHarnessService(baseDir);
  const tokenEndpoint = await listen(tokenServer);
  try {
    globalThis.fetch = async (input, init) => {
      if (String(input) === "https://api.github.com/user") {
        assert.equal((init?.headers as Record<string, string>).authorization, "Bearer github-access-token");
        return new Response(JSON.stringify({ login: "octocat" }), {
          status: 200,
          headers: { "content-type": "application/json" }
        });
      }
      return originalFetch(input, init);
    };
    const start = await service.startOAuthAuthorization({
      provider: "github",
      connectorId: "github",
      clientId: "github-client-id",
      clientSecret: "github-client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      scopes: ["read:user", "user:email"],
      authorizationEndpoint: "https://github.example.test/login/oauth/authorize",
      tokenEndpoint
    });
    const connected = await service.completeOAuthAuthorization({
      state: start.account.state,
      code: "github-code"
    });
    assert.equal(connected.status, "connected");
    assert.equal(connected.accountEmail, "octocat");
    assert.deepEqual(connected.scopes, ["read:user", "user:email"]);
    assert.ok(connected.tokenSecretId);
  } finally {
    globalThis.fetch = originalFetch;
    service.close();
    await closeServer(tokenServer);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("gmail.search-messages and gmail.read-message use readonly OAuth access", async () => {
  let requestedTokenAccount = "";
  let requestedScopes: string[] = [];
  const gmailServer = http.createServer(async (request, response) => {
    assert.equal(request.headers.authorization, "Bearer read-token");
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    response.setHeader("content-type", "application/json");
    if (url.pathname === "/gmail/v1/users/me/messages" && request.method === "GET") {
      assert.equal(url.searchParams.get("q"), "from:person@example.com newer_than:7d");
      const maxResults = url.searchParams.get("maxResults");
      assert.ok(maxResults === "2" || maxResults === "50");
      response.end(JSON.stringify({
        messages: maxResults === "50"
          ? [
              { id: "msg-1", threadId: "thread-1" },
              { id: "msg-2", threadId: "thread-2" }
            ]
          : [
              { id: "msg-1", threadId: "thread-1" }
            ],
        resultSizeEstimate: maxResults === "50" ? 2 : 1
      }));
      return;
    }
    if (url.pathname === "/gmail/v1/users/me/messages/msg-1" && request.method === "GET") {
      const format = url.searchParams.get("format");
      if (format === "metadata") {
        assert.deepEqual(url.searchParams.getAll("metadataHeaders"), ["From", "To", "Cc", "Date", "Subject"]);
        response.end(JSON.stringify(gmailMessage("metadata")));
        return;
      }
      assert.equal(format, "full");
      response.end(JSON.stringify(gmailMessage("full")));
      return;
    }
    if (url.pathname === "/gmail/v1/users/me/messages/msg-2" && request.method === "GET") {
      assert.equal(url.searchParams.get("format"), "metadata");
      response.end(JSON.stringify(gmailMessage("metadata", { id: "msg-2", threadId: "thread-2", subject: "Read subject extended" })));
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ error: "not found" }));
  });
  const gmailBaseUrl = await listen(gmailServer);
  const context = {
    run: { id: "run-1" },
    task: { id: "task-1" },
    oauth: {
      getAccessToken: async (accountId: string, scopes?: string[]) => {
        requestedTokenAccount = accountId;
        requestedScopes = scopes ?? [];
        return "read-token";
      }
    },
    workspace: {}
  } as unknown as ToolHandlerContext;

  try {
    const registry = createToolRegistry();
    const search = registry.get<GmailSearchMessagesInput, GmailSearchMessagesOutput>("gmail.search-messages");
    const searchResult = await search.handler({
      accountId: "oauth-read",
      query: "from:person@example.com newer_than:7d",
      maxResults: 2,
      apiBaseUrl: gmailBaseUrl
    }, context);
    assert.equal(requestedTokenAccount, "oauth-read");
    assert.deepEqual(requestedScopes, ["https://www.googleapis.com/auth/gmail.readonly"]);
    assert.equal(searchResult.resultSizeEstimate, 1);
    assert.equal(searchResult.messages[0].id, "msg-1");
    assert.equal(searchResult.messages[0].headers.subject, "Read subject");

    const exactSearchResult = await search.handler({
      accountId: "oauth-read",
      query: "from:person@example.com newer_than:7d",
      exactSubject: "Read subject",
      maxResults: 2,
      apiBaseUrl: gmailBaseUrl
    }, context);
    assert.equal(exactSearchResult.resultSizeEstimate, 1);
    assert.deepEqual(exactSearchResult.messages.map((message) => message.id), ["msg-1"]);

    const read = registry.get<GmailReadMessageInput, GmailReadMessageOutput>("gmail.read-message");
    const readResult = await read.handler({
      accountId: "oauth-read",
      messageId: "msg-1",
      apiBaseUrl: gmailBaseUrl
    }, context);
    assert.equal(readResult.id, "msg-1");
    assert.equal(readResult.headers.from, "Person <person@example.com>");
    assert.equal(readResult.bodyText, "Plain body");
    assert.equal(readResult.bodyHtml, "<p>HTML body</p>");

    const metadataReadResult = await read.handler({
      accountId: "oauth-read",
      messageId: "msg-1",
      format: "metadata",
      apiBaseUrl: gmailBaseUrl
    }, context);
    assert.equal(metadataReadResult.id, "msg-1");
    assert.equal(metadataReadResult.headers.subject, "Read subject");
    assert.equal(metadataReadResult.bodyText, undefined);
  } finally {
    await closeServer(gmailServer);
  }
});

test("github.api-read calls GitHub REST API with OAuth access", async () => {
  let requestedTokenAccount = "";
  let requestedScopes: string[] = [];
  const githubServer = http.createServer(async (request, response) => {
    assert.equal(request.method, "GET");
    assert.equal(request.headers.authorization, "Bearer github-token");
    assert.equal(request.headers.accept, "application/vnd.github+json");
    assert.equal(request.headers["x-github-api-version"], "2022-11-28");
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    assert.equal(url.pathname, "/repos/openai/codex/pulls");
    assert.equal(url.searchParams.get("state"), "open");
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify([{ number: 42, title: "Add connector" }]));
  });
  const githubBaseUrl = await listen(githubServer);
  try {
    const tool = createToolRegistry().get<GitHubApiRequestInput, GitHubApiRequestOutput>("github.api-read");
    const result = await tool.handler({
      accountId: "github-oauth",
      path: "/repos/openai/codex/pulls",
      query: { state: "open" },
      requiredScopes: ["repo"],
      apiBaseUrl: githubBaseUrl
    }, {
      run: { id: "run-1" },
      task: { id: "task-1" },
      oauth: {
        getAccessToken: async (accountId: string, scopes?: string[]) => {
          requestedTokenAccount = accountId;
          requestedScopes = scopes ?? [];
          return "github-token";
        }
      },
      workspace: {}
    } as unknown as ToolHandlerContext);

    assert.equal(requestedTokenAccount, "github-oauth");
    assert.deepEqual(requestedScopes, ["repo"]);
    assert.equal(result.status, 200);
    assert.deepEqual(result.body, [{ number: 42, title: "Add connector" }]);
  } finally {
    await closeServer(githubServer);
  }
});

test("gitlab.api-read and calendly.api-read use reusable OAuth API request handling", async () => {
  const requests: Array<{ url: URL; authorization: string | undefined; accept: string | undefined }> = [];
  const apiServer = http.createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    requests.push({
      url,
      authorization: request.headers.authorization,
      accept: request.headers.accept
    });
    response.setHeader("content-type", "application/json");
    if (url.pathname === "/api/v4/projects" || url.pathname === "/event_types") {
      response.end(JSON.stringify({ ok: true, path: url.pathname }));
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ error: "not found" }));
  });
  const apiBaseUrl = await listen(apiServer);
  try {
    const registry = createToolRegistry();
    const gitlab = registry.get<GitHubApiRequestInput, GitHubApiRequestOutput>("gitlab.api-read");
    const calendly = registry.get<GitHubApiRequestInput, GitHubApiRequestOutput>("calendly.api-read");
    const context = {
      run: { id: "run-1" },
      task: { id: "task-1" },
      oauth: {
        getAccessToken: async (accountId: string, scopes?: string[]) => {
          return `${accountId}:${(scopes ?? []).join(",")}`;
        }
      },
      workspace: {}
    } as unknown as ToolHandlerContext;

    const gitlabResult = await gitlab.handler({
      accountId: "gitlab-oauth",
      path: "/api/v4/projects",
      requiredScopes: ["read_api"],
      apiBaseUrl
    }, context);
    const calendlyResult = await calendly.handler({
      accountId: "calendly-oauth",
      path: "/event_types",
      requiredScopes: ["event_types:read"],
      apiBaseUrl
    }, context);

    assert.equal(gitlabResult.status, 200);
    assert.equal(calendlyResult.status, 200);
    assert.equal(requests[0]?.authorization, "Bearer gitlab-oauth:read_api");
    assert.equal(requests[0]?.accept, "application/json");
    assert.equal(requests[1]?.authorization, "Bearer calendly-oauth:event_types:read");
    assert.equal(requests[1]?.accept, "application/json");
  } finally {
    await closeServer(apiServer);
  }
});

test("generic OAuth API writes require a matching approval preview before token access", async () => {
  let tokenLookups = 0;
  const tool = createToolRegistry().get<GitHubApiRequestInput, GitHubApiRequestOutput>("github.api-request");
  const context = {
    run: { id: "run-1" },
    task: { id: "task-1" },
    oauth: {
      getAccessToken: async () => {
        tokenLookups += 1;
        return "github-token";
      }
    },
    workspace: {}
  } as unknown as ToolHandlerContext;

  await assert.rejects(
    () =>
      tool.handler({
        accountId: "github-oauth",
        method: "POST",
        path: "/repos/openai/codex/issues",
        requiredScopes: ["repo"],
        body: { title: "Unsafe write" },
        apiBaseUrl: "https://api.github.example.test"
      }, context),
    /requires approvalPreview/
  );
  await assert.rejects(
    () =>
      tool.handler({
        accountId: "github-oauth",
        method: "POST",
        path: "/repos/openai/codex/issues",
        approvalPreview: {
          connectorId: "github",
          method: "POST",
          path: "/repos/openai/codex/pulls",
          accountId: "github-oauth",
          summary: "Create an issue."
        },
        requiredScopes: ["repo"],
        body: { title: "Mismatched preview" },
        apiBaseUrl: "https://api.github.example.test"
      }, context),
    /approvalPreview path must match/
  );
  assert.equal(tokenLookups, 0);
});

test("Google family API tools use reusable OAuth API request handling", async () => {
  const requests: Array<{ url: URL; authorization: string | undefined; accept: string | undefined }> = [];
  const apiServer = http.createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    requests.push({
      url,
      authorization: request.headers.authorization,
      accept: request.headers.accept
    });
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({ ok: true, path: url.pathname }));
  });
  const apiBaseUrl = await listen(apiServer);
  try {
    const registry = createToolRegistry();
    const calendar = registry.get<GitHubApiRequestInput, GitHubApiRequestOutput>("google-calendar.api-read");
    const meet = registry.get<GitHubApiRequestInput, GitHubApiRequestOutput>("google-meet.api-request");
    const sheets = registry.get<GitHubApiRequestInput, GitHubApiRequestOutput>("google-sheets.api-request");
    const youtube = registry.get<GitHubApiRequestInput, GitHubApiRequestOutput>("youtube.api-read");
    const context = {
      run: { id: "run-1" },
      task: { id: "task-1" },
      oauth: {
        getAccessToken: async (accountId: string, scopes?: string[]) => {
          return `${accountId}:${(scopes ?? []).join(",")}`;
        }
      },
      workspace: {}
    } as unknown as ToolHandlerContext;

    const calendarResult = await calendar.handler({
      accountId: "calendar-oauth",
      path: "/users/me/calendarList",
      requiredScopes: ["https://www.googleapis.com/auth/calendar.readonly"],
      apiBaseUrl
    }, context);
    const sheetsResult = await sheets.handler({
      accountId: "sheets-oauth",
      method: "POST",
      path: "/spreadsheets/sheet-1/values/A1:append",
      requiredScopes: ["https://www.googleapis.com/auth/spreadsheets"],
      apiBaseUrl,
      approvalPreview: {
        connectorId: "google-sheets",
        method: "POST",
        path: "/spreadsheets/sheet-1/values/A1:append",
        accountId: "sheets-oauth",
        summary: "Append one row to a Google Sheet range."
      },
      body: { values: [["ok"]] }
    }, context);
    const meetResult = await meet.handler({
      accountId: "meet-oauth",
      method: "POST",
      path: "/v2/spaces",
      requiredScopes: ["https://www.googleapis.com/auth/meetings.space.created"],
      apiBaseUrl,
      approvalPreview: {
        connectorId: "google-meet",
        method: "POST",
        path: "/v2/spaces",
        accountId: "meet-oauth",
        summary: "Create a Google Meet space."
      },
      body: {}
    }, context);
    const youtubeResult = await youtube.handler({
      accountId: "youtube-oauth",
      path: "/channels",
      query: { mine: true, part: "snippet" },
      requiredScopes: ["https://www.googleapis.com/auth/youtube.readonly"],
      apiBaseUrl
    }, context);

    assert.equal(calendarResult.status, 200);
    assert.equal(sheetsResult.status, 200);
    assert.equal(meetResult.status, 200);
    assert.equal(youtubeResult.status, 200);
    assert.equal(requests[0]?.authorization, "Bearer calendar-oauth:https://www.googleapis.com/auth/calendar.readonly");
    assert.equal(requests[0]?.accept, "application/json");
    assert.equal(requests[1]?.authorization, "Bearer sheets-oauth:https://www.googleapis.com/auth/spreadsheets");
    assert.equal(requests[2]?.authorization, "Bearer meet-oauth:https://www.googleapis.com/auth/meetings.space.created");
    assert.equal(requests[2]?.url.pathname, "/v2/spaces");
    assert.equal(requests[3]?.authorization, "Bearer youtube-oauth:https://www.googleapis.com/auth/youtube.readonly");
    assert.equal(requests[3]?.url.searchParams.get("mine"), "true");
  } finally {
    await closeServer(apiServer);
  }
});

test("Google Calendar full scope covers Planner read and write scopes", () => {
  const granted = ["https://www.googleapis.com/auth/calendar"];
  assert.equal(oauthScopesCover("google-calendar", granted, "https://www.googleapis.com/auth/calendar.readonly"), true);
  assert.equal(oauthScopesCover("google-calendar", granted, "https://www.googleapis.com/auth/calendar.events.readonly"), true);
  assert.equal(oauthScopesCover("google-calendar", granted, "https://www.googleapis.com/auth/calendar.events"), true);
  assert.equal(oauthScopesCover("google-calendar", ["https://www.googleapis.com/auth/calendar.events.readonly"], "https://www.googleapis.com/auth/calendar.events.readonly"), true);
  assert.equal(oauthScopesCover("google-calendar", ["https://www.googleapis.com/auth/calendar.readonly"], "https://www.googleapis.com/auth/calendar.events.readonly"), true);
  assert.equal(oauthScopesCover("google-calendar", ["https://www.googleapis.com/auth/calendar.events"], "https://www.googleapis.com/auth/calendar.events.readonly"), true);
  assert.equal(oauthScopesCover("google-calendar", granted, "https://www.googleapis.com/auth/drive.file"), false);
});

test("commerce and activity API tools use reusable OAuth API request handling", async () => {
  const requests: Array<{ url: URL; authorization: string | undefined; accept: string | undefined; shopifyToken: string | undefined }> = [];
  const apiServer = http.createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    requests.push({
      url,
      authorization: request.headers.authorization,
      accept: request.headers.accept,
      shopifyToken: request.headers["x-shopify-access-token"] as string | undefined
    });
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({ ok: true, path: url.pathname }));
  });
  const apiBaseUrl = await listen(apiServer);
  try {
    const registry = createToolRegistry();
    const stripe = registry.get<GitHubApiRequestInput, GitHubApiRequestOutput>("stripe.api-read");
    const zoom = registry.get<GitHubApiRequestInput, GitHubApiRequestOutput>("zoom.api-request");
    const spotify = registry.get<GitHubApiRequestInput, GitHubApiRequestOutput>("spotify.api-read");
    const strava = registry.get<GitHubApiRequestInput, GitHubApiRequestOutput>("strava.api-read");
    const mailchimp = registry.get<GitHubApiRequestInput, GitHubApiRequestOutput>("mailchimp.api-read");
    const bitly = registry.get<GitHubApiRequestInput, GitHubApiRequestOutput>("bitly.api-request");
    const paypal = registry.get<GitHubApiRequestInput, GitHubApiRequestOutput>("paypal.api-request");
    const shopify = registry.get<GitHubApiRequestInput, GitHubApiRequestOutput>("shopify.api-read");
    const context = {
      run: { id: "run-1" },
      task: { id: "task-1" },
      oauth: {
        getAccessToken: async (accountId: string, scopes?: string[]) => {
          return `${accountId}:${(scopes ?? []).join(",")}`;
        },
        getAppAccessToken: async (connectorId: string) => {
          return `${connectorId}-app-token`;
        },
        getAccountMetadata: async (accountId: string) => {
          return accountId === "shopify-oauth"
            ? { shopDomain: "sample-shop.myshopify.com", apiVersion: "2026-01" }
            : {};
        }
      },
      workspace: {}
    } as unknown as ToolHandlerContext;

    const stripeResult = await stripe.handler({
      accountId: "stripe-oauth",
      path: "/customers",
      requiredScopes: ["read_write"],
      apiBaseUrl
    }, context);
    const zoomResult = await zoom.handler({
      accountId: "zoom-oauth",
      method: "POST",
      path: "/users/me/meetings",
      requiredScopes: ["meeting:write:meeting"],
      apiBaseUrl,
      approvalPreview: {
        connectorId: "zoom",
        method: "POST",
        path: "/users/me/meetings",
        accountId: "zoom-oauth",
        summary: "Create a Zoom meeting for Planning."
      },
      body: { topic: "Planning" }
    }, context);
    const spotifyResult = await spotify.handler({
      accountId: "spotify-oauth",
      path: "/me/playlists",
      requiredScopes: ["playlist-read-private"],
      apiBaseUrl
    }, context);
    const stravaResult = await strava.handler({
      accountId: "strava-oauth",
      path: "/athlete/activities",
      requiredScopes: ["activity:read"],
      apiBaseUrl
    }, context);
    const mailchimpResult = await mailchimp.handler({
      accountId: "mailchimp-oauth",
      path: "/ping",
      apiBaseUrl
    }, context);
    const bitlyResult = await bitly.handler({
      accountId: "bitly-oauth",
      method: "POST",
      path: "/shorten",
      apiBaseUrl,
      approvalPreview: {
        connectorId: "bitly",
        method: "POST",
        path: "/shorten",
        accountId: "bitly-oauth",
        summary: "Shorten https://example.com through Bitly."
      },
      body: { long_url: "https://example.com" }
    }, context);
    const paypalResult = await paypal.handler({
      method: "POST",
      path: "/v2/checkout/orders",
      apiBaseUrl,
      approvalPreview: {
        connectorId: "paypal",
        method: "POST",
        path: "/v2/checkout/orders",
        summary: "Create a PayPal checkout order."
      },
      body: { intent: "CAPTURE" }
    }, context);
    const shopifyResult = await shopify.handler({
      accountId: "shopify-oauth",
      path: "/products.json",
      requiredScopes: ["read_products"],
      apiBaseUrl
    }, context);

    assert.equal(stripeResult.status, 200);
    assert.equal(zoomResult.status, 200);
    assert.equal(spotifyResult.status, 200);
    assert.equal(stravaResult.status, 200);
    assert.equal(mailchimpResult.status, 200);
    assert.equal(bitlyResult.status, 200);
    assert.equal(paypalResult.status, 200);
    assert.equal(shopifyResult.status, 200);
    assert.equal(requests[0]?.authorization, "Bearer stripe-oauth:read_write");
    assert.equal(requests[0]?.accept, "application/json");
    assert.equal(requests[1]?.authorization, "Bearer zoom-oauth:meeting:write:meeting");
    assert.equal(requests[2]?.authorization, "Bearer spotify-oauth:playlist-read-private");
    assert.equal(requests[3]?.authorization, "Bearer strava-oauth:activity:read");
    assert.equal(requests[4]?.authorization, "OAuth mailchimp-oauth:");
    assert.equal(requests[5]?.authorization, "Bearer bitly-oauth:");
    assert.equal(requests[6]?.authorization, "Bearer paypal-app-token");
    assert.equal(requests[7]?.authorization, undefined);
    assert.equal(requests[7]?.shopifyToken, "shopify-oauth:read_products");
  } finally {
    await closeServer(apiServer);
  }
});

test("social API tools use reusable OAuth API request handling", async () => {
  const requests: Array<{ url: URL; authorization: string | undefined; accept: string | undefined }> = [];
  const apiServer = http.createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    requests.push({
      url,
      authorization: request.headers.authorization,
      accept: request.headers.accept
    });
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({ ok: true, path: url.pathname }));
  });
  const apiBaseUrl = await listen(apiServer);
  try {
    const registry = createToolRegistry();
    const linkedin = registry.get<GitHubApiRequestInput, GitHubApiRequestOutput>("linkedin.api-read");
    const facebook = registry.get<GitHubApiRequestInput, GitHubApiRequestOutput>("facebook.api-read");
    const instagram = registry.get<GitHubApiRequestInput, GitHubApiRequestOutput>("instagram.api-read");
    const whatsapp = registry.get<GitHubApiRequestInput, GitHubApiRequestOutput>("whatsapp.api-request");
    const twitterX = registry.get<GitHubApiRequestInput, GitHubApiRequestOutput>("twitter-x.api-read");
    const context = {
      run: { id: "run-1" },
      task: { id: "task-1" },
      oauth: {
        getAccessToken: async (accountId: string, scopes?: string[]) => {
          return `${accountId}:${(scopes ?? []).join(",")}`;
        }
      },
      workspace: {}
    } as unknown as ToolHandlerContext;

    const linkedinResult = await linkedin.handler({
      accountId: "linkedin-oauth",
      path: "/userinfo",
      requiredScopes: ["openid"],
      apiBaseUrl
    }, context);
    const facebookResult = await facebook.handler({
      accountId: "facebook-oauth",
      path: "/me/accounts",
      requiredScopes: ["pages_show_list"],
      apiBaseUrl
    }, context);
    const instagramResult = await instagram.handler({
      accountId: "instagram-oauth",
      path: "/me/accounts",
      requiredScopes: ["instagram_basic"],
      apiBaseUrl
    }, context);
    const whatsappResult = await whatsapp.handler({
      accountId: "whatsapp-oauth",
      method: "POST",
      path: "/phone-number-id/messages",
      requiredScopes: ["whatsapp_business_messaging"],
      apiBaseUrl,
      approvalPreview: {
        connectorId: "whatsapp",
        method: "POST",
        path: "/phone-number-id/messages",
        accountId: "whatsapp-oauth",
        summary: "Send a WhatsApp Business message."
      },
      body: { messaging_product: "whatsapp" }
    }, context);
    const twitterResult = await twitterX.handler({
      accountId: "twitter-oauth",
      path: "/users/me",
      requiredScopes: ["users.read"],
      apiBaseUrl
    }, context);

    assert.equal(linkedinResult.status, 200);
    assert.equal(facebookResult.status, 200);
    assert.equal(instagramResult.status, 200);
    assert.equal(whatsappResult.status, 200);
    assert.equal(twitterResult.status, 200);
    assert.equal(requests[0]?.authorization, "Bearer linkedin-oauth:openid");
    assert.equal(requests[0]?.accept, "application/json");
    assert.equal(requests[1]?.authorization, "Bearer facebook-oauth:pages_show_list");
    assert.equal(requests[2]?.authorization, "Bearer instagram-oauth:instagram_basic");
    assert.equal(requests[3]?.authorization, "Bearer whatsapp-oauth:whatsapp_business_messaging");
    assert.equal(requests[4]?.authorization, "Bearer twitter-oauth:users.read");
  } finally {
    await closeServer(apiServer);
  }
});

test("gmail.create-draft posts a MIME draft through OAuth and stores a receipt", async () => {
  const artifacts = new Map<string, string>();
  let requestedTokenAccount = "";
  let requestedScopes: string[] = [];
  let decodedMime = "";
  const gmailServer = http.createServer(async (request, response) => {
    assert.equal(request.method, "POST");
    assert.equal(request.url, "/gmail/v1/users/me/drafts");
    assert.equal(request.headers.authorization, "Bearer access-token");
    const body = JSON.parse(await readRequestBody(request)) as { message: { raw: string } };
    decodedMime = decodeBase64Url(body.message.raw);
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({
      id: "draft-1",
      message: {
        id: "message-1"
      }
    }));
  });
  const gmailBaseUrl = await listen(gmailServer);
  try {
    const tool = createToolRegistry().get<GmailCreateDraftInput, GmailCreateDraftOutput>("gmail.create-draft");
    const result = await tool.handler({
      accountId: "oauth-1",
      to: ["person@example.com"],
      subject: "Draft subject",
      bodyText: "Draft body",
      apiBaseUrl: gmailBaseUrl
    }, {
      run: { id: "run-1" },
      task: { id: "task-1" },
      oauth: {
        getAccessToken: async (accountId: string, scopes?: string[]) => {
          requestedTokenAccount = accountId;
          requestedScopes = scopes ?? [];
          return "access-token";
        }
      },
      workspace: {
        writeArtifact: async (_run: unknown, artifactPath: string, content: string) => {
          artifacts.set(artifactPath, content);
        }
      }
    } as unknown as ToolHandlerContext);

    assert.equal(result.draftId, "draft-1");
    assert.equal(result.messageId, "message-1");
    assert.equal(requestedTokenAccount, "oauth-1");
    assert.deepEqual(requestedScopes, ["https://www.googleapis.com/auth/gmail.compose"]);
    assert.match(decodedMime, /^To: person@example\.com\r\nSubject: Draft subject/m);
    assert.match(decodedMime, /Content-Type: text\/plain; charset=UTF-8/);
    assert.match(decodedMime, /Draft body$/);
    assert.equal(artifacts.size, 1);
    assert.ok([...artifacts.keys()][0].startsWith("connectors/gmail/drafts/"));
  } finally {
    await closeServer(gmailServer);
  }
});

test("gmail.mark-processed can apply a Gmail label through OAuth modify access", async () => {
  const state = new Map<string, unknown>();
  let requestedTokenAccount = "";
  let requestedScopes: string[] = [];
  const requests: Array<{ method?: string; path?: string; body?: unknown }> = [];
  const gmailServer = http.createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    requests.push({
      method: request.method,
      path: url.pathname,
      body: request.method === "GET" ? undefined : JSON.parse(await readRequestBody(request))
    });
    assert.equal(request.headers.authorization, "Bearer modify-token");
    response.setHeader("content-type", "application/json");
    if (url.pathname === "/gmail/v1/users/me/labels" && request.method === "GET") {
      response.end(JSON.stringify({ labels: [] }));
      return;
    }
    if (url.pathname === "/gmail/v1/users/me/labels" && request.method === "POST") {
      response.end(JSON.stringify({ id: "Label_Processed" }));
      return;
    }
    if (url.pathname === "/gmail/v1/users/me/messages/msg-1/modify" && request.method === "POST") {
      response.end(JSON.stringify({ id: "msg-1", labelIds: ["Label_Processed"] }));
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ error: "not found" }));
  });
  const gmailBaseUrl = await listen(gmailServer);
  try {
    const tool = createToolRegistry().get<GmailMarkProcessedInput, GmailMarkProcessedOutput>("gmail.mark-processed");
    const result = await tool.handler({
      accountId: "oauth-1",
      messageId: "msg-1",
      namespace: "agent-intake-processed",
      apiBaseUrl: gmailBaseUrl
    }, {
      run: { id: "run-1" },
      task: { id: "task-1" },
      oauth: {
        getAccessToken: async (accountId: string, scopes?: string[]) => {
          requestedTokenAccount = accountId;
          requestedScopes = scopes ?? [];
          return "modify-token";
        }
      },
      state: {
        get: async (namespace: string, key: string) => state.get(`${namespace}:${key}`),
        set: async (namespace: string, key: string, value: unknown) => {
          state.set(`${namespace}:${key}`, value);
        }
      }
    } as unknown as ToolHandlerContext);

    assert.equal(requestedTokenAccount, "oauth-1");
    assert.deepEqual(requestedScopes, ["https://www.googleapis.com/auth/gmail.modify"]);
    assert.equal(result.labelName, "agent-intake-processed");
    assert.equal(result.labelId, "Label_Processed");
    assert.deepEqual(requests.map((request) => `${request.method} ${request.path}`), [
      "GET /gmail/v1/users/me/labels",
      "POST /gmail/v1/users/me/labels",
      "POST /gmail/v1/users/me/messages/msg-1/modify"
    ]);
    assert.deepEqual(requests[1]?.body, {
      name: "agent-intake-processed",
      labelListVisibility: "labelShow",
      messageListVisibility: "show"
    });
    assert.deepEqual(requests[2]?.body, { addLabelIds: ["Label_Processed"] });
    assert.equal(state.size, 1);
  } finally {
    await closeServer(gmailServer);
  }
});

function decodeBase64Url(value: string): string {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf8");
}

function encodeBase64Url(value: string): string {
  return Buffer.from(value, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function gmailMessage(format: "metadata" | "full", options: { id?: string; threadId?: string; subject?: string } = {}): Record<string, unknown> {
  const payload = {
    mimeType: "multipart/alternative",
    headers: [
      { name: "From", value: "Person <person@example.com>" },
      { name: "To", value: "Me <me@example.com>" },
      { name: "Subject", value: options.subject ?? "Read subject" },
      { name: "Date", value: "Sat, 09 May 2026 10:00:00 -0700" }
    ],
    parts: format === "full"
      ? [
          {
            mimeType: "text/plain",
            body: {
              data: encodeBase64Url("Plain body")
            }
          },
          {
            mimeType: "text/html",
            body: {
              data: encodeBase64Url("<p>HTML body</p>")
            }
          }
        ]
      : undefined
  };
  return {
    id: options.id ?? "msg-1",
    threadId: options.threadId ?? "thread-1",
    labelIds: ["INBOX"],
    snippet: "Plain body",
    internalDate: "1778346000000",
    payload
  };
}
