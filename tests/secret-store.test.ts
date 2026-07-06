import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { HarnessDatabase } from "../src/db/database";
import { SecretStoreService, secretFilePath } from "../src/orchestrator/secret-store";
import { createHarnessPaths } from "../src/shared/fs";

async function createFixture(): Promise<{
  baseDir: string;
  database: HarnessDatabase;
  service: SecretStoreService;
  paths: ReturnType<typeof createHarnessPaths>;
}> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-secret-store-"));
  const paths = createHarnessPaths(baseDir);
  const database = new HarnessDatabase(paths.dbPath);
  const service = new SecretStoreService({
    database,
    paths,
    providerMatchesSecret: (provider, secretProvider) => provider === "codex" && secretProvider === "openai"
  });
  return { baseDir, database, service, paths };
}

test("secret store service writes, checks, deletes, and purges local secret material", async () => {
  const { baseDir, database, service, paths } = await createFixture();
  try {
    const record = await service.setSecret({
      name: "OpenAI API key",
      kind: "provider-api-key",
      provider: "openai",
      value: "sk-test-secret-value",
      metadata: {
        envVar: "OPENAI_API_KEY"
      }
    });

    assert.equal(record.id, "secret_provider-api-key_openai");
    assert.equal(record.status, "present");
    assert.equal(record.valuePreview.endsWith("alue"), true);
    assert.equal(await fs.readFile(secretFilePath(paths, record.id), "utf8"), "sk-test-secret-value");
    assert.equal(service.hasProviderSecret("codex"), true);

    const present = await service.checkSecret(record.id);
    assert.equal(present.status, "present");
    assert.equal(present.present, true);
    assert.equal(present.valueSha256, record.valueSha256);

    await fs.rm(secretFilePath(paths, record.id));
    const missing = await service.checkSecret(record.id);
    assert.equal(missing.status, "missing");
    assert.equal(missing.present, false);
    assert.equal(service.getSecret(record.id).status, "missing");

    await service.setSecret({
      id: record.id,
      name: "OpenAI API key",
      kind: "provider-api-key",
      provider: "openai",
      value: "sk-test-secret-value-restored"
    });
    const deleted = await service.deleteSecret(record.id);
    assert.equal(deleted.status, "deleted");
    await assert.rejects(() => fs.readFile(secretFilePath(paths, record.id), "utf8"));

    await service.deleteSecretPermanently(record.id);
    assert.equal(database.getSecretRecord(record.id), undefined);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("secret store service status checks preserve deleted records", async () => {
  const { baseDir, database, service } = await createFixture();
  try {
    const record = await service.setSecret({
      id: "control-token",
      name: "Control token",
      kind: "control-plane-token",
      value: "control-token-value"
    });
    await service.deleteSecret(record.id);

    const statuses = await service.checkSecrets({ kind: "control-plane-token" });

    assert.equal(statuses.length, 1);
    assert.equal(statuses[0]?.status, "deleted");
    assert.equal(statuses[0]?.present, false);
    assert.equal(service.hasProviderSecret("codex"), false);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("secret routes own secret management endpoints", async () => {
  const routeSource = await fs.readFile(path.resolve(process.cwd(), "src/api/routes/secrets.ts"), "utf8");

  assert.match(routeSource, /GET \/secrets/);
  assert.match(routeSource, /POST \/secrets/);
  assert.match(routeSource, /GET \/secrets\/status/);
  assert.match(routeSource, /GET \/secrets\/:id/);
  assert.match(routeSource, /GET \/secrets\/:id\/status/);
  assert.match(routeSource, /POST \/secrets\/:id\/delete/);
});
