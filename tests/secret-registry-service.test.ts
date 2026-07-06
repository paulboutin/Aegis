import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { createHarnessService } from "../src/orchestrator";
import { secretRecordSchema, secretStatusSchema } from "../src/shared/contracts";
import { createTestBaseDir } from "../test-helpers/coordinator-fixtures";

test("secret registry stores local material while API-safe records stay redacted", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);

  try {
    const secret = await service.setSecret({
      name: "OpenAI test key",
      kind: "provider-api-key",
      provider: "openai",
      value: "sk-test-secret-value",
      metadata: {
        purpose: "test"
      }
    });

    secretRecordSchema.parse(secret);
    assert.equal(secret.status, "present");
    assert.equal(secret.valueSha256.length, 64);
    assert.match(secret.valuePreview, /^\*+alue$/);
    assert.equal(JSON.stringify(secret).includes("sk-test-secret-value"), false);

    const material = await fs.readFile(path.join(baseDir, ".agent-harness-secrets", `${secret.id}.secret`), "utf8");
    assert.equal(material, "sk-test-secret-value");

    const listed = service.listSecrets({ provider: "openai" });
    secretRecordSchema.array().parse(listed);
    assert.equal(listed.length, 1);
    assert.equal(JSON.stringify(listed).includes("sk-test-secret-value"), false);

    const status = await service.checkSecret(secret.id);
    secretStatusSchema.parse(status);
    assert.equal(status.present, true);
    assert.equal(status.status, "present");
    assert.equal(status.valueSha256, secret.valueSha256);
    assert.equal(JSON.stringify(status).includes("sk-test-secret-value"), false);

    await fs.rm(path.join(baseDir, ".agent-harness-secrets", `${secret.id}.secret`), { force: true });
    const missing = await service.checkSecret(secret.id);
    assert.equal(missing.present, false);
    assert.equal(missing.status, "missing");

    const deleted = await service.deleteSecret(secret.id);
    secretRecordSchema.parse(deleted);
    assert.equal(deleted.status, "deleted");
    const deletedStatus = await service.checkSecret(secret.id);
    assert.equal(deletedStatus.present, false);
    assert.equal(deletedStatus.status, "deleted");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
