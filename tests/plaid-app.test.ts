import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { HarnessDatabase } from "../src/db/database";
import { PlaidAppService } from "../src/orchestrator/plaid-app";
import { SecretStoreService } from "../src/orchestrator/secret-store";
import { createHarnessPaths } from "../src/shared/fs";

async function createFixture(): Promise<{
  baseDir: string;
  database: HarnessDatabase;
  secretStore: SecretStoreService;
  service: PlaidAppService;
}> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-plaid-app-"));
  const paths = createHarnessPaths(baseDir);
  const database = new HarnessDatabase(paths.dbPath);
  const secretStore = new SecretStoreService({
    database,
    paths,
    providerMatchesSecret: (provider, secretProvider) => provider === secretProvider
  });
  const service = new PlaidAppService({
    database,
    paths,
    setSecret: (input) => secretStore.setSecret(input),
    deleteSecretPermanently: (id) => secretStore.deleteSecretPermanently(id)
  });
  return { baseDir, database, secretStore, service };
}

test("Plaid app service requires an initial app secret", async () => {
  const { baseDir, database, service } = await createFixture();
  try {
    await assert.rejects(
      () => service.savePlaidAppConfig({
        environment: "sandbox",
        clientId: "plaid-client-id",
        products: ["transactions"],
        countryCodes: ["US"],
        language: "en"
      }),
      /Plaid app secret is required/
    );
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("Plaid app service preserves the saved app secret during metadata-only updates", async () => {
  const { baseDir, database, secretStore, service } = await createFixture();
  try {
    const saved = await service.savePlaidAppConfig({
      environment: "development",
      clientId: "plaid-client-id",
      appSecret: "plaid-secret-value",
      products: ["transactions"],
      countryCodes: ["us"],
      language: "en",
      webhookUrl: "https://example.test/plaid/webhook"
    });

    assert.equal(saved.id, "plaid");
    assert.equal(saved.environment, "development");
    assert.equal(saved.appSecretConfigured, true);
    assert.deepEqual(saved.countryCodes, ["US"]);

    const updated = await service.savePlaidAppConfig({
      environment: "sandbox",
      clientId: "new-client-id",
      products: ["transactions"],
      countryCodes: ["US"],
      language: "en"
    });

    assert.equal(updated.environment, "sandbox");
    assert.equal(updated.clientId, "new-client-id");
    assert.equal(updated.appSecretConfigured, true);

    const secrets = secretStore.listSecrets({ kind: "plaid-app-secret", provider: "plaid" });
    assert.equal(secrets.length, 1);
    assert.equal(secrets[0]?.status, "present");
    assert.equal(secrets[0]?.metadata.clientId, "new-client-id");
    assert.equal(secrets[0]?.metadata.environment, "sandbox");
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("Plaid routes own app, link, connection, and item endpoints", async () => {
  const routeSource = await fs.readFile(path.resolve(process.cwd(), "src/api/routes/plaid.ts"), "utf8");

  assert.match(routeSource, /GET \/plaid\/app/);
  assert.match(routeSource, /POST \/plaid\/app/);
  assert.match(routeSource, /POST \/plaid\/app\/smoke-check/);
  assert.match(routeSource, /POST \/plaid\/link\/token\/create/);
  assert.match(routeSource, /POST \/plaid\/link\/token\/exchange/);
  assert.match(routeSource, /GET \/plaid\/connections/);
  assert.match(routeSource, /POST \/plaid\/accounts\/:id\/settings/);
  assert.match(routeSource, /POST \/plaid\/items\/:id\/disconnect/);
});
