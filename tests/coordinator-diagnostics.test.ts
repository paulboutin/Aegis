import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { createHarnessService } from "../src/orchestrator";
import { createTestBaseDir } from "../test-helpers/coordinator-fixtures";

test("coordinator diagnostic classifies failed runs with missing artifacts", async () => {
  const baseDir = await createTestBaseDir();
  await fs.writeFile(path.join(baseDir, "repo", "README.md"), "# Original\n", "utf8");
  const setupService = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify({
            summary: "No concrete edits.",
            rationale: ["Exercise empty small-change bundle handling."],
            risks: ["Empty patch bundles should not become approvals."],
            edits: []
          })
        };
      }
    }
  });
  const failed = await setupService.createRun({
    workflowTemplateId: "single-agent-coding",
    goal: "Update README.md but return no edits.",
    repoPath: path.join(baseDir, "repo"),
    verifier: {
      command: ["node", "-e", "process.exit(0)"]
    },
    requestExternalWrite: true
  });
  assert.equal(failed.run.status, "failed");
  setupService.close();

  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate() {
        throw new Error("No artifacts were produced while explaining the failed run.");
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Missing artifact failure",
      origin: "dashboard",
      activeRunId: failed.run.id
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "What happened with this failed run?",
      repoPath: path.join(baseDir, "repo")
    });

    assert.equal(result.action.type, "status-report");
    const recoveryPlaybooks = result.conversation.events.at(-1)?.metadata.recoveryPlaybooks as Array<{ id: string }> | undefined;
    assert.ok(recoveryPlaybooks?.some((playbook) => playbook.id === "no-artifacts"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator explains active failed run when model planning returns no content", async () => {
  const baseDir = await createTestBaseDir();
  await fs.writeFile(path.join(baseDir, "repo", "README.md"), "# Original\n", "utf8");
  const setupService = await createHarnessService(baseDir);
  const failed = await setupService.createRun({
    workflowTemplateId: "coding-implementation",
    goal: "Create a failed run for coordinator explanation.",
    repoPath: path.join(baseDir, "repo"),
    verifier: {
      command: ["node", "-e", "process.exit(1)"]
    }
  });
  assert.equal(failed.run.status, "failed");
  setupService.close();

  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate() {
        throw new Error("Codex returned no response content.");
      }
    }
  });

  try {
    const failedDetails = service.getRun(failed.run.id);
    assert.equal(failedDetails.run.status, "failed");
    const conversation = service.createConversationSession({
      title: "Failed run explanation",
      origin: "dashboard",
      activeRunId: failedDetails.run.id
    });

    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Can you explain what happened and why this patch failed?",
      repoPath: path.join(baseDir, "repo")
    });

    assert.equal(result.action.type, "status-report");
    const latest = result.conversation.events.at(-1);
    assert.match(latest?.content ?? "", /inspected the active run state directly/i);
    assert.match(latest?.content ?? "", /No new workstream was started/i);
    assert.equal(latest?.metadata.action, "coordinator-planning-error-diagnostic");
    const recoveryPlaybooks = latest?.metadata.recoveryPlaybooks as Array<{ id: string }> | undefined;
    assert.ok(recoveryPlaybooks?.some((playbook) => playbook.id === "timeout"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
