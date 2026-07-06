import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { providerHealthCheckRecordSchema, providerHealthSchema } from "../src/shared/contracts";
import { closeApiFixture, createApiFixture, createApiTestBaseDir } from "./api-fixture";

test("provider health-check writes durable history readable after API restart", async () => {
  const baseDir = await createApiTestBaseDir("agent-harness-provider-health-");

  try {
    const firstFixture = await createApiFixture(baseDir);
    let checkedStatus = "";
    let checkedReadiness = "";
    try {
      const response = await fetch(`${firstFixture.baseUrl}/providers/ollama/health-check`, {
        method: "POST"
      });

      assert.equal(response.status, 200);
      const health = providerHealthSchema.parse(await response.json());
      assert.equal(health.provider, "ollama");
      checkedStatus = health.status;
      checkedReadiness = health.readiness;
    } finally {
      await closeApiFixture(firstFixture);
    }

    const secondFixture = await createApiFixture(baseDir);
    try {
      const historyResponse = await fetch(`${secondFixture.baseUrl}/providers/ollama/health-history`);

      assert.equal(historyResponse.status, 200);
      const history = providerHealthCheckRecordSchema.array().parse(await historyResponse.json());
      assert.equal(history.length, 1);
      assert.equal(history[0].provider, "ollama");
      assert.equal(history[0].status, checkedStatus);
      assert.equal(history[0].readiness, checkedReadiness);
      assert.match(history[0].id, /^phc_/);
      assert.ok(Date.parse(history[0].createdAt) > 0);
    } finally {
      await closeApiFixture(secondFixture);
    }
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("provider health-history rejects unknown providers", async () => {
  const baseDir = await createApiTestBaseDir("agent-harness-provider-health-");
  const fixture = await createApiFixture(baseDir);

  try {
    const response = await fetch(`${fixture.baseUrl}/providers/not-a-provider/health-history`);

    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), {
      error: "Unknown provider: not-a-provider"
    });
  } finally {
    await closeApiFixture(fixture);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model routes expose provider health and routing endpoints", async () => {
  const routeSource = await fs.readFile(path.resolve(process.cwd(), "src/api/routes/models.ts"), "utf8");

  assert.match(routeSource, /segments\[0\] === "models"/);
  assert.match(routeSource, new RegExp("GET /providers/health"));
  assert.match(routeSource, new RegExp("GET /providers/:provider/health-history"));
  assert.match(routeSource, new RegExp("POST /providers/:provider/health-check"));
  assert.match(routeSource, new RegExp("GET /model-catalog"));
  assert.match(routeSource, new RegExp("POST /model-routing/preview"));
  assert.match(routeSource, new RegExp("POST /model-routing/policies"));
});
