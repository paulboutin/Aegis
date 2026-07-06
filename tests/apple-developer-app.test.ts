import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { HarnessDatabase } from "../src/db/database";
import { AppleDeveloperAppService } from "../src/orchestrator/apple-developer-app";
import { SecretStoreService } from "../src/orchestrator/secret-store";
import { createHarnessPaths } from "../src/shared/fs";

function createP8PrivateKey(): string {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  return privateKey.export({ type: "pkcs8", format: "pem" }).toString();
}

async function createFixture(): Promise<{
  baseDir: string;
  database: HarnessDatabase;
  secretStore: SecretStoreService;
  service: AppleDeveloperAppService;
}> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-apple-developer-app-"));
  const paths = createHarnessPaths(baseDir);
  const database = new HarnessDatabase(paths.dbPath);
  const secretStore = new SecretStoreService({
    database,
    paths,
    providerMatchesSecret: (provider, secretProvider) => provider === secretProvider
  });
  const service = new AppleDeveloperAppService({
    database,
    paths,
    setSecret: (input) => secretStore.setSecret(input)
  });
  return { baseDir, database, secretStore, service };
}

test("Apple Developer app service requires an initial private key", async () => {
  const { baseDir, database, service } = await createFixture();
  try {
    await assert.rejects(
      () => service.saveAppleDeveloperAppConfig({
        keyId: "ABC123DEFG",
        issuerId: "11111111-2222-3333-4444-555555555555",
        teamId: "TEAM123456"
      }),
      /private key is required/
    );
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("Apple Developer app service preserves the saved key during metadata-only updates", async () => {
  const { baseDir, database, secretStore, service } = await createFixture();
  try {
    const saved = await service.saveAppleDeveloperAppConfig({
      keyId: "ABC123DEFG",
      issuerId: "11111111-2222-3333-4444-555555555555",
      teamId: "TEAM123456",
      teamName: "Example Apps",
      bundleIds: [" com.example.app ", "com.example.app", "com.example.watch"],
      privateKey: createP8PrivateKey()
    });

    assert.equal(saved.id, "apple-developer");
    assert.equal(saved.privateKeyConfigured, true);
    assert.equal(saved.status, "configured");
    assert.deepEqual(saved.bundleIds, ["com.example.app", "com.example.watch"]);

    const updated = await service.saveAppleDeveloperAppConfig({
      keyId: "ABC123DEFG",
      issuerId: "11111111-2222-3333-4444-555555555555",
      teamId: "TEAM123456",
      teamName: "Updated Apps",
      bundleIds: ["com.example.app"]
    });

    assert.equal(updated.privateKeyConfigured, true);
    assert.equal(updated.teamName, "Updated Apps");
    assert.deepEqual(updated.bundleIds, ["com.example.app"]);

    const secrets = secretStore.listSecrets({ provider: "apple-developer" });
    assert.equal(secrets.length, 1);
    assert.equal(secrets[0]?.status, "present");
    assert.equal(secrets[0]?.metadata.teamName, "Updated Apps");
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("Apple Developer routes own app configuration endpoints", async () => {
  const routeSource = await fs.readFile(path.resolve(process.cwd(), "src/api/routes/apple-developer.ts"), "utf8");

  assert.match(routeSource, /GET \/apple-developer\/app/);
  assert.match(routeSource, /POST \/apple-developer\/app/);
  assert.match(routeSource, /POST \/apple-developer\/app\/smoke-check/);
});
