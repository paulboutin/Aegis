import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { HarnessDatabase } from "../src/db/database";
import { createHarnessService } from "../src/orchestrator";

async function createTestBaseDir(): Promise<string> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-automation-hardening-"));
  await fs.mkdir(path.join(baseDir, "repo"), { recursive: true });
  return baseDir;
}

function harnessOptions(): Parameters<typeof createHarnessService>[1] {
  return {
    autoRun: false,
    workflowDir: path.resolve(process.cwd(), "workflows"),
    skillDir: path.resolve(process.cwd(), "src", "skills", "manifests")
  };
}

test("scheduled automation scans do not queue duplicate runs concurrently", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, harnessOptions());

  try {
    const details = service.createAutomationDefinition({
      name: "Concurrent scheduled provider smoke",
      status: "enabled",
      mode: "coordinator-run",
      trigger: {
        type: "schedule",
        config: {
          everyMinutes: 15
        }
      },
      workflowTemplateId: "provider-smoke",
      request: "Run provider smoke once from a concurrent schedule scan.",
      repoPath: path.join(baseDir, "repo"),
      verifierCommand: ["node", "-e", "process.exit(0)"],
      approvalPolicyClass: "read-only"
    });

    const now = new Date("2030-01-01T00:00:00.000Z");
    const [firstScan, secondScan] = await Promise.all([service.runScheduledAutomations(now), service.runScheduledAutomations(now)]);
    const triggered = [...firstScan.triggered, ...secondScan.triggered];
    const skipped = [...firstScan.skipped, ...secondScan.skipped];

    assert.equal(triggered.length, 1);
    assert.equal(triggered[0].automationId, details.automation.id);
    assert.equal(skipped.some((skip) => skip.reason === "schedule-trigger-in-progress"), true);

    const fetched = service.getAutomationDefinition(details.automation.id);
    assert.equal(fetched.runs.length, 1);
    assert.equal(fetched.automation.trigger.type, "schedule");
    assert.equal(fetched.automation.trigger.config.nextRunAt, "2030-01-01T00:15:00.000Z");
    assert.equal(
      fetched.events.some(
        (event) =>
          event.type === "schedule-skipped" &&
          event.metadata.triggerType === "schedule" &&
          event.metadata.outcome === "skipped" &&
          event.metadata.reason === "schedule-trigger-in-progress"
      ),
      true
    );
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("webhook rejected and no-match outcomes persist automation audit events", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, harnessOptions());

  try {
    const secret = await service.setSecret({
      name: "Webhook hardening secret",
      kind: "webhook-secret",
      value: "expected-secret"
    });
    const details = service.createAutomationDefinition({
      name: "Audited webhook provider smoke",
      status: "enabled",
      mode: "coordinator-run",
      trigger: {
        type: "webhook",
        config: {
          path: "audited-hook",
          secretId: secret.id
        }
      },
      workflowTemplateId: "provider-smoke",
      request: "Run provider smoke from a hardened webhook.",
      repoPath: path.join(baseDir, "repo"),
      verifierCommand: ["node", "-e", "process.exit(0)"],
      approvalPolicyClass: "read-only"
    });

    const missingSecret = await service.triggerWebhookAutomations({ path: "audited-hook" });
    assert.equal(missingSecret.triggered.length, 0);
    assert.equal(missingSecret.skipped[0].reason, "missing-webhook-secret");

    const invalidSecret = await service.triggerWebhookAutomations({ path: "audited-hook", secret: "wrong-secret" });
    assert.equal(invalidSecret.triggered.length, 0);
    assert.equal(invalidSecret.skipped[0].reason, "invalid-webhook-secret");

    const noMatch = await service.triggerWebhookAutomations({ path: "missing-hook" });
    assert.equal(noMatch.matched, 0);
    assert.equal(noMatch.triggered.length, 0);

    const fetched = service.getAutomationDefinition(details.automation.id);
    const webhookEvents = fetched.events.filter((event) => event.metadata.triggerType === "webhook");
    assert.equal(webhookEvents.some((event) => event.metadata.outcome === "rejected" && event.metadata.reason === "missing-webhook-secret"), true);
    assert.equal(webhookEvents.some((event) => event.metadata.outcome === "rejected" && event.metadata.reason === "invalid-webhook-secret"), true);

    const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "agent-harness.db"));
    try {
      const noMatchEvents = database.listAutomationEvents("webhook:missing-hook");
      assert.equal(
        noMatchEvents.some(
          (event) =>
            event.type === "schedule-skipped" &&
            event.metadata.triggerType === "webhook" &&
            event.metadata.outcome === "no-match" &&
            event.metadata.path === "missing-hook"
        ),
        true
      );
    } finally {
      database.close();
    }
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
