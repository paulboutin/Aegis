import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { createHarnessService } from "../src/orchestrator";
import { coordinatorMessageResultSchema } from "../src/shared/contracts";
import { createTestBaseDir } from "../test-helpers/coordinator-fixtures";

test("model-backed coordinator can create an automation from chat", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        assert.equal(request.promptKind, "coordinator-tool-plan");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            toolCalls: [],
            actionPlan: {
              version: "1.0",
              summary: "Create a disabled daily status automation.",
              rationale: "The user asked to save this as an automation.",
              references: {},
              actions: [
                {
                  type: "automation-create",
                  summary: "Save the daily status automation.",
                  rationale: "A durable automation lets the coordinator run this request later.",
                  name: "Daily git standup",
                  status: "disabled",
                  trigger: {
                    type: "schedule",
                    config: {
                      everyMinutes: 1440
                    }
                  },
                  workflowTemplateId: "provider-smoke",
                  request: "Summarize yesterday's git activity for standup.",
                  repoPath
                }
              ],
              risk: {
                requiresApproval: false,
                policyClasses: ["read-only"]
              }
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Automation create",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Create a daily standup automation from this chat.",
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "automation");
    const automations = service.listAutomationDefinitions();
    const saved = automations.find((automation) => automation.name === "Daily git standup");
    assert.ok(saved);
    assert.equal(saved.mode, "coordinator-run");
    assert.equal(saved.status, "disabled");
    assert.equal(saved.trigger.type, "schedule");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator resolves and triggers an existing automation", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  let callCount = 0;
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        callCount += 1;
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [
                {
                  id: "tool_call_automation_list",
                  name: "automations.list",
                  kind: "read",
                  arguments: { status: "enabled" },
                  reason: "Resolve the enabled automation before triggering it."
                }
              ]
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Trigger the saved automation.",
            rationale: "The enabled automation was resolved from inspected state.",
            references: {},
            actions: [
              {
                type: "automation-trigger",
                summary: "Trigger the enabled provider smoke automation.",
                rationale: "The user asked to run this saved automation.",
                automationId: "auto_provider_smoke"
              }
            ],
            risk: {
              requiresApproval: false,
              policyClasses: ["read-only"]
            }
          })
        };
      }
    }
  });

  try {
    service.createAutomationDefinition({
      id: "auto_provider_smoke",
      name: "Provider smoke",
      status: "enabled",
      mode: "coordinator-run",
      trigger: {
        type: "manual",
        config: {}
      },
      workflowTemplateId: "provider-smoke",
      request: "Run provider smoke from saved automation.",
      repoPath,
      verifierCommand: ["node", "-e", "process.exit(0)"],
      approvalPolicyClass: "read-only"
    });
    const conversation = service.createConversationSession({
      title: "Automation trigger",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Run the provider smoke automation.",
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.status, "queued");
    assert.equal(result.run?.workflowTemplateId, "provider-smoke");
    assert.equal(service.getAutomationDefinition("auto_provider_smoke").runs[0].runId, result.run?.id);
    assert.equal(callCount, 2);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator resolves and updates an existing automation", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  let callCount = 0;
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        callCount += 1;
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [
                {
                  id: "tool_call_automation_get",
                  name: "automations.get",
                  kind: "read",
                  arguments: { id: "auto_followup" },
                  reason: "Inspect the automation before changing it."
                }
              ]
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Update the saved automation.",
            rationale: "The automation was resolved from inspected state.",
            references: {},
            actions: [
              {
                type: "automation-update",
                summary: "Update the automation lifecycle.",
                rationale: "The coordinator is managing a durable follow-up automation.",
                automationId: "auto_followup",
                status: "paused"
              }
            ],
            risk: {
              requiresApproval: false,
              policyClasses: ["read-only"]
            }
          })
        };
      }
    }
  });

  try {
    service.createAutomationDefinition({
      id: "auto_followup",
      name: "Follow-up",
      status: "enabled",
      mode: "coordinator-run",
      trigger: {
        type: "schedule",
        config: {
          everyMinutes: 10
        }
      },
      workflowTemplateId: "provider-smoke",
      request: "Continue the deferred coordinator follow-up.",
      repoPath,
      verifierCommand: ["node", "-e", "process.exit(0)"],
      approvalPolicyClass: "read-only"
    });
    const conversation = service.createConversationSession({
      title: "Automation update",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Update the follow-up automation.",
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "automation");
    const updated = service.getAutomationDefinition("auto_followup").automation;
    assert.equal(updated.status, "paused");
    assert.equal(updated.version, 2);
    assert.equal(updated.request, "Continue the deferred coordinator follow-up.");
    assert.equal(updated.trigger.type, "schedule");
    assert.equal(callCount, 2);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
