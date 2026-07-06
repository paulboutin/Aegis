import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { HarnessDatabase } from "../src/db/database";
import { OAuthConnectorService } from "../src/orchestrator/oauth-connectors";
import { SecretStoreService } from "../src/orchestrator/secret-store";
import { createHarnessPaths } from "../src/shared/fs";

async function createFixture(): Promise<{
  baseDir: string;
  database: HarnessDatabase;
  secretStore: SecretStoreService;
  service: OAuthConnectorService;
}> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-oauth-service-"));
  const paths = createHarnessPaths(baseDir);
  const database = new HarnessDatabase(paths.dbPath);
  const secretStore = new SecretStoreService({
    database,
    paths,
    providerMatchesSecret: (provider, secretProvider) => provider === secretProvider
  });
  const service = new OAuthConnectorService({
    database,
    paths,
    setSecret: (input) => secretStore.setSecret(input),
    deleteSecretPermanently: (id) => secretStore.deleteSecretPermanently(id)
  });
  return { baseDir, database, secretStore, service };
}

test("OAuth connector service requires an initial client secret", async () => {
  const { baseDir, database, service } = await createFixture();
  try {
    await assert.rejects(
      () => service.saveOAuthAppConfig({
        connectorId: "gmail",
        clientId: "gmail-client-id",
        redirectUri: "http://127.0.0.1/oauth/callback"
      }),
      /OAuth client secret is required/
    );
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("OAuth connector service preserves and reuses configured app secrets", async () => {
  const { baseDir, database, secretStore, service } = await createFixture();
  try {
    const saved = await service.saveOAuthAppConfig({
      connectorId: "gmail",
      clientId: "gmail-client-id",
      clientSecret: "gmail-client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      scopes: ["https://www.googleapis.com/auth/gmail.readonly"]
    });

    assert.equal(saved.connectorId, "gmail");
    assert.equal(saved.provider, "google");
    assert.equal(saved.clientSecretConfigured, true);
    assert.deepEqual(saved.scopes, ["https://www.googleapis.com/auth/gmail.readonly"]);

    const updated = await service.saveOAuthAppConfig({
      connectorId: "gmail",
      clientId: "updated-gmail-client-id",
      redirectUri: "http://127.0.0.1/oauth/callback",
      scopes: ["https://www.googleapis.com/auth/gmail.compose"]
    });

    assert.equal(updated.clientId, "updated-gmail-client-id");
    assert.equal(updated.clientSecretConfigured, true);
    assert.deepEqual(updated.scopes, ["https://www.googleapis.com/auth/gmail.compose"]);

    const calendar = await service.saveOAuthAppConfig({
      connectorId: "google-calendar",
      sourceConnectorId: "gmail",
      clientId: "calendar-client-id",
      redirectUri: "http://127.0.0.1/oauth/callback",
      scopes: ["https://www.googleapis.com/auth/calendar.readonly"]
    });

    assert.equal(calendar.connectorId, "google-calendar");
    assert.equal(calendar.provider, "google");
    assert.equal(calendar.clientSecretConfigured, true);
    assert.equal(calendar.sourceConnectorId, "gmail");

    const secrets = secretStore.listSecrets({ kind: "oauth-client-secret", provider: "google" });
    assert.equal(secrets.length, 2);
    assert.equal(secrets.some((secret) => secret.metadata.connectorId === "gmail"), true);
    assert.equal(secrets.some((secret) => secret.metadata.connectorId === "google-calendar"), true);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
