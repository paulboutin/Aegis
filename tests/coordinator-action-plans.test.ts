import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { createHarnessService } from "../src/orchestrator";
import {
  buildCoordinatorQueuedRunMessage,
  coordinatorRequestIsExplicitReadOnlyAnalysis,
  inferCoordinatorIntent,
  resolveCoordinatorActionWorkflowTemplate,
  resolveCoordinatorExecutionWorkflow,
  shouldRequestRepoWriteFromCoordinatorMessage
} from "../src/orchestrator/coordinator-intent-routing";
import { coordinatorMessageResultSchema } from "../src/shared/contracts";
import { createCodingEditGateway, createTestBaseDir, humanReviewedApproval, waitFor } from "../test-helpers/coordinator-fixtures";

test("coordinator routes direct complete feature implementation to designer-managed coding", () => {
  const content = [
    "Implement the complete release readiness cockpit feature now.",
    "Expand src/readiness.js, update README.md, add tests, and run npm test."
  ].join("\n");
  const intent = inferCoordinatorIntent({
    content,
    repoPath: "/tmp/aegis-fixture-release-cockpit"
  }, {
    conversationId: "conv-routing",
    requestedRepoPath: "/tmp/aegis-fixture-release-cockpit",
    activeRun: undefined,
    conversationEvents: [],
    projectContextDocuments: [],
    blockers: [],
    recentEvents: [],
    relevantMemory: [],
    projectKind: "standard"
  }, undefined);
  assert.equal(intent.type, "execute-workflow");
  assert.equal(intent.workflowTemplateId, "coding-implementation");
  assert.equal(resolveCoordinatorExecutionWorkflow(intent, content), "coding-implementation");
  assert.equal(resolveCoordinatorActionWorkflowTemplate({
    type: "queue-run",
    summary: "Queue implementation.",
    rationale: "Direct code work should use the designer-managed coding path.",
    request: content
  }), "coding-implementation");
  assert.match(buildCoordinatorQueuedRunMessage("coding-implementation"), /specialist agents/);
});

test("model-backed coordinator action plans can queue specialist work", async () => {
  const baseDir = await createTestBaseDir();
  const seenPromptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        seenPromptKinds.push(request.promptKind);
        assert.equal(request.promptKind, "coordinator-tool-plan");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            toolCalls: [],
            actionPlan: {
              version: "1.0",
              summary: "Queue one coding specialist for the UI fix.",
              rationale: "The user asked for a bounded implementation task.",
              references: { capabilityIds: ["single-agent-coding"] },
              actions: [
                {
                  type: "answer",
                  summary: "Tell the user work is starting.",
                  rationale: "The coordinator should explain the selected delegation.",
                  content: "I will send this to one coding specialist and keep repo writes behind the patch-bundle path."
                },
                {
                  type: "queue-run",
                  summary: "Queue small coding work.",
                  rationale: "A focused UI fix should use one coding specialist.",
                  request: "Fix the dashboard conversation update behavior.",
                  workflowTemplateId: "single-agent-coding",
                  repoPath: path.join(baseDir, "repo"),
                  requestExternalWrite: true
                }
              ],
              risk: {
                requiresApproval: false
              }
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Model queues work",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Please fix the dashboard conversation update behavior.",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "coding-implementation");
    assert.equal(result.run?.requestExternalWrite, true);
    assert.equal(seenPromptKinds.join(","), "coordinator-tool-plan");
    assert.ok(result.conversation.events.at(-1)?.content.includes("one coding specialist"));
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id)[0];
    assert.equal(turn.status, "completed");
    assert.deepEqual(turn.validationErrors, []);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator infers missing action plan risk metadata", async () => {
  const baseDir = await createTestBaseDir();
  const seenPromptKinds: string[] = [];
  const repoPath = path.join(baseDir, "repo");
  const ambientRepoPath = path.join(baseDir, "ambient");
  await fs.mkdir(repoPath, { recursive: true });
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        seenPromptKinds.push(request.promptKind);
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [
                {
                  id: "tool_call_1",
                  name: "capabilities.list",
                  kind: "read",
                  arguments: {},
                  reason: "Verify available workflow templates before queuing the requested workflow."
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
            summary: "Queue code security QA.",
            rationale: "The user explicitly requested the code-security-qa workflow.",
            references: { capabilityIds: ["workflow-template:code-security-qa"] },
            actions: [
              {
                type: "queue-run",
                summary: "Queue code-security-qa review.",
                rationale: "Code security QA should review the requested files without editing.",
                request: "Queue code-security-qa workflow for security and code-quality review.",
                requestExternalWrite: false
              }
            ]
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Missing risk",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: `Explicitly queue workflowTemplateId code-security-qa for project ${repoPath}. Read-only task: review src/readiness.js and package.json. Do not edit files.`,
      repoPath: ambientRepoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "code-security-qa");
    assert.equal(result.run?.repoPath, repoPath);
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id)[0];
    assert.equal(turn.status, "completed");
    assert.deepEqual(turn.validationErrors, []);
    assert.equal(turn.actionPlan?.risk.requiresApproval, false);
    assert.deepEqual(turn.actionPlan?.risk.policyClasses, ["read-only"]);
    assert.match(turn.actionPlan?.risk.notes.join("\n") ?? "", /omitted risk metadata/);
    assert.deepEqual(seenPromptKinds, ["coordinator-tool-plan", "coordinator-action-plan"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator preserves detailed user requirements when queue action is a short paraphrase", async () => {
  const baseDir = await createTestBaseDir();
  const userContent = [
    "Implement a release readiness cockpit in this fixture project now.",
    "",
    "Requirements:",
    "- Expand src/readiness.js so it exports buildReleaseCockpit(checks, options) in addition to summarizeRelease.",
    "- Validate check objects with useful errors for missing id/name/status/category/owner and unknown status/severity values.",
    "- Update README.md with concise usage docs.",
    "- Add node:test coverage in test/readiness.test.js for scoring, grouping, filters, blockers, validation, deterministic sorting, and legacy summarizeRelease compatibility.",
    "- Run npm test as verification."
  ].join("\n");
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
              summary: "Queue coding agent.",
              rationale: "The user asked for implementation work.",
              references: { capabilityIds: ["single-agent-coding"] },
              actions: [
                {
                  type: "queue-run",
                  summary: "Queue coding agent.",
                  rationale: "Use the coding agent.",
                  request: "Queue coding agent to implement release readiness cockpit",
                  workflowTemplateId: "single-agent-coding",
                  repoPath: path.join(baseDir, "repo"),
                  requestExternalWrite: true
                }
              ],
              risk: {
                requiresApproval: false
              }
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Detailed request preservation",
      origin: "dashboard",
      projectPath: path.join(baseDir, "repo"),
      projectName: "Fixture"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: userContent,
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "coding-implementation");
    assert.match(result.run?.goal ?? "", /buildReleaseCockpit/);
    assert.match(result.run?.goal ?? "", /test\/readiness\.test\.js/);
    assert.notEqual(result.run?.goal, "Queue coding agent to implement release readiness cockpit");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator queued workflow runs inherit configured workflow profile worker", async () => {
  const baseDir = await createTestBaseDir();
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
              summary: "Queue coding workflow.",
              rationale: "The user requested implementation work.",
              references: {},
              actions: [
                {
                  type: "queue-run",
                  summary: "Queue coding workflow.",
                  rationale: "Use the coding workflow for this implementation.",
                  request: "Implement the release readiness cockpit feature.",
                  workflowTemplateId: "coding-implementation",
                  repoPath: path.join(baseDir, "repo"),
                  requestExternalWrite: true
                }
              ],
              risk: {
                requiresApproval: false
              }
            }
          })
        };
      }
    }
  });

  try {
    const implementerProfile = service
      .listAgentProfiles({ role: "implementer", status: "active" })
      .find((profile) => profile.workflowTemplateId === "coding-implementation");
    assert.ok(implementerProfile);
    await service.applyAgentProfileSettings({
      targetProfileId: implementerProfile.id,
      profile: {
        ...implementerProfile,
        provider: "ollama",
        model: "qwen3-coder:480b-cloud",
        skillIds: []
      }
    });

    const conversation = service.createConversationSession({
      title: "Profile worker routing",
      origin: "dashboard",
      projectPath: path.join(baseDir, "repo"),
      projectName: "Fixture"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Run the full coding-implementation workflow for the release readiness cockpit feature.",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "coding-implementation");
    assert.equal(result.run?.workerProvider, "ollama");
    assert.equal(result.run?.workerModel, "qwen3-coder:480b-cloud");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator treats README-only write restrictions as scoped writes", () => {
  const request = [
    "Run a writable single-agent coding workflow in /tmp/repo.",
    "Modify only README.md by adding one line exactly: `Aegis auto-approval UI QA marker`.",
    "Preserve all existing CONTEXT-ALPHA content.",
    "Do not modify any file other than README.md.",
    "Run `npm run verify`.",
    "If verification passes, commit the README.md change and then confirm the worktree is clean.",
    "Final report must include the verification result, commit hash if committed, and clean worktree status."
  ].join(" ");

  assert.equal(coordinatorRequestIsExplicitReadOnlyAnalysis(request), false);
  assert.equal(shouldRequestRepoWriteFromCoordinatorMessage("single-agent-coding", request), true);
  assert.equal(resolveCoordinatorActionWorkflowTemplate({
    type: "queue-run",
    summary: "Queue README marker edit.",
    rationale: "This is a bounded repo write and should stay on the coding workflow.",
    request,
    workflowTemplateId: "single-agent-coding",
    requestExternalWrite: true
  }), "single-agent-coding");
});

test("model-backed coordinator repairs invalid action plans with full conversation context", async () => {
  const baseDir = await createTestBaseDir();
  const seenPromptKinds: string[] = [];
  const earlierContext = "The user clarified that previous approval text was only a sample for a new UI change request.";
  const requestContent = [
    "In the dashboard conversation, when an approval is processed, replace the old needs-approval text with a compact approved message.",
    "",
    "Below is sample text from the old behavior that should be replaced:",
    "I prepared the repo changes and need your approval before I write them into the repository.",
    "Approval checkpoint: approval_5447609e-efab-4cbd-a6c4-6af3fb0f50fc"
  ].join("\n");
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        seenPromptKinds.push(request.promptKind);
        if (request.promptKind === "coordinator-tool-plan") {
          assert.match(request.userPrompt, /Full conversation and runtime context packet/);
          assert.match(request.userPrompt, /Approval checkpoint: approval_5447609e/);
          assert.match(request.systemPrompt, /quoted or pasted prior approval messages/i);
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: []
            })
          };
        }
        if (request.promptKind === "coordinator-action-plan") {
          assert.match(request.userPrompt, new RegExp(earlierContext.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
          assert.match(request.userPrompt, /Approval checkpoint: approval_5447609e/);
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              actions: [
                {
                  type: "queue-run",
                  request: "Update the approval processed conversation messaging."
                }
              ]
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan-repair");
        assert.match(request.userPrompt, /Validation error:/);
        assert.match(request.systemPrompt, /sample text unless they explicitly asked/i);
        assert.match(request.userPrompt, /Approval checkpoint: approval_5447609e/);
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Queue a focused UI fix for approval messaging.",
            rationale: "The current user request asks for a new dashboard behavior; the approval checkpoint text is pasted as sample content to replace.",
            references: {},
            actions: [
              {
                type: "answer",
                summary: "Acknowledge the new change request.",
                rationale: "The user should see that the coordinator understood this as new work.",
                content: "I understand this as a new dashboard approval-message change, not an instruction to act on the pasted approval checkpoint."
              },
              {
                type: "queue-run",
                summary: "Queue approval messaging UI fix.",
                rationale: "A focused dashboard UI change should be handled by one coding specialist.",
                request: requestContent,
                workflowTemplateId: "single-agent-coding",
                repoPath: path.join(baseDir, "repo"),
                requestExternalWrite: true
              }
            ],
            risk: {
              requiresApproval: false
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Full context repair",
      origin: "dashboard"
    });
    service.appendConversationEvent(conversation.session.id, {
      source: "user",
      type: "message",
      content: earlierContext
    });

    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: requestContent,
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "coding-implementation");
    assert.deepEqual(seenPromptKinds, ["coordinator-tool-plan", "coordinator-action-plan", "coordinator-action-plan-repair"]);
    assert.match(result.conversation.events.at(-1)?.content ?? "", /new dashboard approval-message change/i);
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.equal(turns.length, 1);
    assert.equal(turns[0].status, "completed");
    assert.match(turns[0].actionPlan?.rationale ?? "", /sample content/i);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator tolerates loose Ollama-style tool args and graph actions", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(path.join(repoPath, "src"), { recursive: true });
  await fs.writeFile(path.join(repoPath, "src", "readiness.js"), "module.exports = {};\n", "utf8");
  const seenPromptKinds: string[] = [];
  const requestContent = "Implement the release readiness cockpit feature.";
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        seenPromptKinds.push(request.promptKind);
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [
                {
                  name: "workspace.readFile",
                  arguments: {
                    repoPath,
                    filePath: "src/readiness.js"
                  },
                  reason: "Inspect the implementation file."
                }
              ]
            })
          };
        }
        if (request.promptKind === "coordinator-action-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              actions: [
                {
                  type: "queue-run",
                  request: "Implement the release readiness cockpit feature."
                }
              ]
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan-repair");
        assert.match(request.userPrompt, /module\.exports = \{\}/);
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Create and run an execution graph.",
            rationale: "The model tried to use durable graph actions for direct coding work.",
            references: {},
            actions: [
              {
                type: "answer",
                summary: "Confirm the implementation route.",
                rationale: "Tell the user work is starting.",
                content: "I will start the release readiness cockpit implementation."
              },
              {
                type: "coordinator-execution-graph-create",
                summary: "Implement release cockpit.",
                rationale: "Track the implementation steps.",
                nodes: [
                  {
                    instructions: "Update src/readiness.js, README.md, and tests for the release readiness cockpit."
                  }
                ]
              },
              {
                type: "coordinator-execution-graph-run-next",
                summary: "Run the implementation node.",
                rationale: "The just-created graph should run next."
              }
            ],
            risk: {
              requiresApproval: false,
              policyClasses: ["repo-write"]
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Ollama-style repair",
      origin: "dashboard",
      projectPath: repoPath,
      projectName: "Fixture"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: requestContent,
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.notEqual(result.action.type, "clarification");
    assert.deepEqual(seenPromptKinds, ["coordinator-tool-plan", "coordinator-action-plan", "coordinator-action-plan-repair"]);
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id)[0];
    assert.equal(turn.status, "completed", JSON.stringify(turn.validationErrors, null, 2));
    assert.equal(turn.toolResults[0]?.status, "completed");
    assert.deepEqual(turn.validationErrors, []);
    assert.deepEqual(turn.actionPlan?.actions.map((action) => action.type), [
      "answer",
      "coordinator-execution-graph-create",
      "answer"
    ]);
    assert.equal(turn.actionPlan?.actions[1]?.type, "coordinator-execution-graph-create");
    assert.equal(result.conversation.executionGraphs.length, 1);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator does not block plain answers on bogus passive tool-call run references", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [],
              actionPlan: {
                version: "1.0",
                summary: "Answer with malformed passive references.",
                rationale: "The answer is plain text, but the model confused tool-call ids for run ids.",
                references: { runIds: ["tool_call_1", "tool_call_2"] },
                actions: [
                  {
                    type: "answer",
                    summary: "Answer directly.",
                    rationale: "The user asked a plain read-only question.",
                    content: "I can answer this directly in plain English."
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
        assert.equal(request.promptKind, "coordinator-action-plan-validation-repair");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Repair still has malformed passive references.",
            rationale: "Simulate a model repair that fails to remove tool-call ids from run references.",
            references: { runIds: ["tool_call_1", "tool_call_2"] },
            actions: [
              {
                type: "answer",
                summary: "Answer directly.",
                rationale: "The user asked a plain read-only question.",
                content: "I can answer this directly in plain English."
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
    const conversation = service.createConversationSession({
      title: "Plain answer references",
      origin: "dashboard",
      projectPath: path.join(baseDir, "repo"),
      projectName: "Harness"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Tell me what you can answer directly."
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "chat");
    assert.match(result.conversation.events.at(-1)?.content ?? "", /plain English/);
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id)[0];
    assert.equal(turn.status, "completed");
    assert.deepEqual(turn.validationErrors, []);
    assert.deepEqual(turn.actionPlan?.references.runIds, []);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator planning failures recover explicit execution requests without legacy routing", async () => {
  const baseDir = await createTestBaseDir();
  const seenPromptKinds: string[] = [];
  const requestContent = [
    "Change the dashboard so approved approvals render as compact approved summaries.",
    "",
    "Old sample copy:",
    "I prepared the repo changes and need your approval before I write them into the repository.",
    "Approval checkpoint: approval_5447609e-efab-4cbd-a6c4-6af3fb0f50fc"
  ].join("\n");
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        seenPromptKinds.push(request.promptKind);
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text:
            request.promptKind === "coordinator-tool-plan"
              ? JSON.stringify({ toolCalls: [] })
              : JSON.stringify({
                  actions: [
                    {
                      type: "answer",
                      content: "This intentionally lacks the required action-plan envelope."
                    }
                  ]
                })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "No legacy fallback",
      origin: "dashboard"
    });
    const runCount = service.listRuns().length;
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: requestContent,
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "coding-implementation");
    assert.equal(service.listRuns().length, runCount + 1);
    assert.deepEqual(seenPromptKinds, ["coordinator-tool-plan", "coordinator-action-plan", "coordinator-action-plan-repair"]);
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.equal(turns.length, 1);
    assert.equal(turns[0].status, "completed");
    assert.deepEqual(turns[0].actionPlan?.actions.map((action) => action.type), ["queue-run"]);
    assert.match(turns[0].actionPlan?.risk.notes.join("\n") ?? "", /Recovered from invalid coordinator repair output/i);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("research corpus queued-source context reaches model-backed coordinator without queueing", async () => {
  const baseDir = await createTestBaseDir();
  const seenPrompts: string[] = [];
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        seenPrompts.push(request.promptKind);
        if (request.promptKind === "coordinator-tool-plan") {
          assert.match(request.userPrompt, /"researchContext"/);
          assert.match(request.userPrompt, /"sourceAction": "chat-with-sources"/);
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({ toolCalls: [] })
          };
        }
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Confirm research source processing.",
            rationale: "The typed research context shows queued sources and no processed artifacts.",
            actions: [
              {
                type: "answer",
                summary: "Ask user to process sources.",
                rationale: "The coordinator should answer naturally before source processing.",
                content: "Got it. Please process the selected sources in the Sources panel and I’ll use them to focus the interview prep."
              }
            ],
            references: {
              conversationEventIds: [],
              runIds: [],
              taskSessionIds: [],
              approvalIds: [],
              artifactPaths: [],
              conversationArtifactPaths: [],
              memoryRecordIds: [],
              profileIds: [],
              capabilityIds: [],
              planIds: []
            },
            risk: { requiresApproval: false, policyClasses: ["read-only"], notes: [] }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Research corpus",
      origin: "dashboard",
      projectKind: "research-corpus",
      projectPath: path.join(baseDir, "research-corpus"),
      projectName: "Research corpus"
    });
    const beforeRuns = service.listRuns().length;
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: [
        "I'm going to have an interview this afternoon with HR for the role listed in the attached PDF.",
        "I've also attached my resume in PDF format and some links about the company to review."
      ].join("\n"),
      repoPath: path.join(baseDir, "research-corpus"),
      createRun: false,
      researchContext: {
        sourceAction: "chat-with-sources",
        userRequest: "Interview prep",
        queuedSourceCount: 2,
        selectedSourceCount: 2,
        processedArtifactCount: 0,
        sources: [
          { type: "file", name: "Director of Web Engineering (1).pdf", mimeType: "application/pdf" },
          { type: "url", title: "About", url: "https://insightsoftware.com/about/" }
        ]
      }
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "chat");
    assert.equal(service.listRuns().length, beforeRuns);
    const latest = result.conversation.events.at(-1);
    assert.equal(latest?.metadata.action, "model-backed-coordinator");
    assert.match(latest?.content ?? "", /process.*selected/i);
    assert.deepEqual(seenPrompts, ["coordinator-tool-plan", "coordinator-action-plan"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator repair normalizes legacy actions and drops unsupported repaired actions", async () => {
  const baseDir = await createTestBaseDir();
  const seenPromptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        seenPromptKinds.push(request.promptKind);
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({ toolCalls: [] })
          };
        }
        if (request.promptKind === "coordinator-action-plan-repair") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Recover repaired plan.",
              rationale: "The repaired plan uses one legacy action spelling and one unsupported cleanup action.",
              actions: [
                {
                  type: "answer",
                  summary: "Report recovery.",
                  rationale: "The operator should see that planning recovered.",
                  content: "I recovered the plan and kept only supported coordinator actions."
                },
                {
                  type: "I-design-doc-create",
                  summary: "Draft implementation design.",
                  rationale: "Legacy internal design-doc action names should normalize to supported coordinator action names.",
                  title: "Phigure Onboarding Parity",
                  docSummary: "Capture the next onboarding implementation pass.",
                  content: "## Decision\nUse the demo onboarding flow as the iOS implementation reference.",
                  status: "draft",
                  decisions: ["Use demo parity as the implementation baseline."],
                  openQuestions: []
                },
                {
                  type: "clean-working-tree",
                  summary: "Clean the tree.",
                  rationale: "This is not a supported coordinator action and must not execute.",
                  paths: ["apps/ios/.DS_Store"]
                }
              ],
              risk: {
                requiresApproval: false,
                policyClasses: ["read-only"],
                notes: []
              }
            })
          };
        }
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            actions: [
              {
                type: "answer",
                content: "This intentionally lacks the required action-plan envelope."
              }
            ]
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Phigure repair recovery",
      origin: "dashboard",
      projectPath: path.join(baseDir, "Phigure"),
      projectName: "Phigure"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Commit the current code, clean the tree, and plan the Phigure onboarding parity pass."
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "plan");
    assert.equal(result.conversation.events.at(-1)?.metadata.action, "model-backed-coordinator");
    assert.equal(service.listCoordinatorDesignDocs(conversation.session.id).length, 1);
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id)[0];
    assert.equal(turn.status, "completed");
    assert.deepEqual(turn.validationErrors, []);
    assert.deepEqual(turn.actionPlan?.actions.map((action) => action.type), ["answer", "coordinator-design-doc-create"]);
    assert.deepEqual(turn.executedActionIds, ["answer:1", "coordinator-design-doc-create:2"]);
    assert.match(turn.actionPlan?.risk.notes.join("\n") ?? "", /clean-working-tree/);
    assert.deepEqual(seenPromptKinds, ["coordinator-tool-plan", "coordinator-action-plan", "coordinator-action-plan-repair"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator scoped tools do not leak old approvals into fresh change requests", async () => {
  const baseDir = await createTestBaseDir();
  const repoFile = path.join(baseDir, "repo", "README.md");
  await fs.writeFile(repoFile, "# Original\n", "utf8");
  const codingGateway = createCodingEditGateway("# Existing Approved Patch\n");
  let existingRunId = "";
  let existingApprovalId = "";
  let conversationId = "";
  const requestContent = [
    "In the Aegis dashboard conversation when an approval is processed the conversation view should remove the messaging around approval needed and switch to an applied/approved styled message.",
    "Below is a sample needs approval messaging that should be replaced with a simple Approved messaging with just the relevant details like 3 files approved, timestamp, approved by xx.",
    "",
    "I prepared the repo changes and need your approval before I write them into the repository.",
    "",
    "Files pending approval:",
    "",
    "src/api/shell-html.ts (modify)",
    "src/api/shell-js.ts (modify)",
    "src/orchestrator/service.ts (modify)",
    "This is one approval for the prepared patch bundle, not one approval per file.",
    "",
    "Review artifact: work/result.md",
    "",
    "Patch: work/proposed-diff.patch"
  ].join("\n");
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [
                {
                  id: "tool_call_approvals",
                  name: "approvals.list",
                  kind: "read",
                  arguments: {
                    conversationId
                  },
                  reason: "The user pasted approval text as sample UI copy, so inspect only approvals linked to this conversation before deciding."
                },
                {
                  id: "tool_call_active_runs",
                  name: "runs.list",
                  kind: "read",
                  arguments: {
                    status: "active",
                    limit: 20
                  },
                  reason: "Check for active work before deciding whether to queue a fresh change request."
                }
              ]
            })
          };
        }
        if (request.promptKind === "coordinator-action-plan") {
          assert.match(request.userPrompt, /"name": "approvals.list"/);
          assert.match(request.userPrompt, /"content": \[\]/);
          assert.doesNotMatch(request.userPrompt, new RegExp(existingApprovalId));
          assert.doesNotMatch(request.userPrompt, new RegExp(existingRunId));
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Queue a fresh dashboard approval-message change.",
              rationale: "The scoped tools found no approvals or active runs linked to this fresh conversation; the pasted approval text is sample UI copy in a new change request.",
              references: {},
              actions: [
                {
                  type: "answer",
                  summary: "Acknowledge fresh request.",
                  rationale: "The coordinator should make clear it is not acting on old approvals.",
                  content: "I understand this as a fresh dashboard UI change, not an approval action on an existing patch."
                },
                {
                  type: "queue-run",
                  summary: "Queue approval-message UI change.",
                  rationale: "The user requested a concrete dashboard behavior change.",
                  request: requestContent,
                  workflowTemplateId: "single-agent-coding",
                  repoPath: path.join(baseDir, "repo"),
                  requestExternalWrite: true
                }
              ],
              risk: {
                requiresApproval: false
              }
            })
          };
        }
        return codingGateway.generate(request);
      }
    }
  });

  try {
    const existing = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Create an unrelated completed approval so scoped tools must not leak it.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });
    existingRunId = existing.run.id;
    assert.ok(await service.runWorkerCycle(existingRunId) > 0);
    const waiting = service.getRun(existingRunId);
    assert.equal(waiting.run.status, "waiting_for_approval");
    existingApprovalId = waiting.approvals[0].id;
    await service.approveCheckpoint(existingApprovalId, humanReviewedApproval("Approved unrelated patch."));
    assert.ok(await service.runWorkerCycle(existingRunId) > 0);
    assert.equal(service.getRun(existingRunId).run.status, "completed");

    const conversation = service.createConversationSession({
      title: "Fresh approval-message request",
      origin: "dashboard"
    });
    conversationId = conversation.session.id;
    const result = await service.handleCoordinatorMessage(conversationId, {
      content: requestContent,
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.notEqual(result.run?.id, existingRunId);
    assert.match(result.conversation.events.at(-1)?.content ?? "", /fresh dashboard UI change/i);
    const turn = service.listCoordinatorTurnTranscripts(conversationId)[0];
    assert.equal(turn.status, "completed");
    const approvalsResult = turn.toolResults.find((toolResult) => toolResult.name === "approvals.list");
    const activeRunsResult = turn.toolResults.find((toolResult) => toolResult.name === "runs.list");
    assert.deepEqual(approvalsResult?.content, []);
    assert.deepEqual(activeRunsResult?.content, []);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator repairs artifact reference validation failures before blocking", async () => {
  const baseDir = await createTestBaseDir();
  const seenPromptKinds: string[] = [];
  const requestContent = [
    "In the dashboard conversation when an approval is processed, replace approval-needed text with an approved summary.",
    "",
    "Sample old text:",
    "Review artifact: work/result.md",
    "Patch: work/proposed-diff.patch"
  ].join("\n");
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        seenPromptKinds.push(request.promptKind);
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [
                {
                  id: "tool_call_conversation",
                  name: "conversation.get",
                  kind: "read",
                  arguments: {},
                  reason: "Inspect the current conversation before deciding."
                }
              ]
            })
          };
        }
        if (request.promptKind === "coordinator-action-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Answer with pasted sample artifact references.",
              rationale: "This intentionally treats pasted sample paths as artifact references and should be repaired.",
              references: {
                artifactPaths: ["work/result.md", "work/proposed-diff.patch"]
              },
              actions: [
                {
                  type: "answer",
                  summary: "Answer from malformed plan.",
                  rationale: "Exercise validation repair.",
                  content: "I found the patch artifacts."
                }
              ],
              risk: {
                requiresApproval: false
              }
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan-validation-repair");
        assert.match(request.userPrompt, /Artifact references require at least one run reference or active run/);
        assert.match(request.systemPrompt, /pasted sample text/);
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Queue a fresh approval-message UI change.",
            rationale: "The artifact paths were pasted sample text, not current run artifacts.",
            references: {},
            actions: [
              {
                type: "answer",
                summary: "Acknowledge repaired interpretation.",
                rationale: "The user should see that the coordinator treated pasted paths as sample text.",
                content: "I understand those artifact paths as sample UI copy and will queue the dashboard change."
              },
              {
                type: "queue-run",
                summary: "Queue approval-message UI change.",
                rationale: "The user asked for a concrete dashboard behavior change.",
                request: requestContent,
                workflowTemplateId: "single-agent-coding",
                repoPath: path.join(baseDir, "repo"),
                requestExternalWrite: true
              }
            ],
            risk: {
              requiresApproval: false
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Validation repair",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: requestContent,
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.deepEqual(seenPromptKinds, [
      "coordinator-tool-plan",
      "coordinator-action-plan",
      "coordinator-action-plan-validation-repair"
    ]);
    assert.match(result.conversation.events.at(-1)?.content ?? "", /sample UI copy/i);
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id)[0];
    assert.equal(turn.status, "completed");
    assert.deepEqual(turn.validationErrors, []);
    assert.equal(turn.actionPlan?.references.artifactPaths.length, 0);
    const runtimeEvents = service.listConversationRuntimeEventsAfterCursor(conversation.session.id);
    const validationEvent = runtimeEvents.find((entry) => entry.event.kind === "coordinator.validation.failed")?.event;
    const recoveryPlaybooks = validationEvent?.payload.recoveryPlaybooks as Array<{ id: string }> | undefined;
    assert.ok(recoveryPlaybooks?.some((playbook) => playbook.id === "stale-artifact-refs"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator exposes raw validation repair failures in timeline events", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({ toolCalls: [] })
          };
        }
        if (request.promptKind === "coordinator-action-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Malformed artifact reference.",
              rationale: "Exercise raw repair failure reporting.",
              references: {
                artifactPaths: ["work/missing.md"]
              },
              actions: [
                {
                  type: "answer",
                  summary: "Answer incorrectly.",
                  rationale: "The artifact reference should force validation repair.",
                  content: "The missing artifact exists."
                }
              ],
              risk: {
                requiresApproval: false
              }
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan-validation-repair");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: "not json from repair model"
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Raw repair failure",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Use the referenced artifact.",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "chat");
    const runtimeEvents = service.listConversationRuntimeEventsAfterCursor(conversation.session.id);
    const repairFailed = runtimeEvents.find((entry) => entry.event.kind === "coordinator.repair.failed")?.event;
    assert.ok(repairFailed);
    const repairFailure = repairFailed.payload.repairFailure as { error?: string; rawResponse?: string } | undefined;
    assert.match(repairFailure?.rawResponse ?? "", /not json from repair model/);
    assert.match(repairFailure?.error ?? "", /Invalid|JSON|CoordinatorActionPlan/i);
    const recoveryPlaybooks = repairFailed.payload.recoveryPlaybooks as Array<{ id: string }> | undefined;
    assert.ok(recoveryPlaybooks?.some((playbook) => playbook.id === "stale-artifact-refs"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator repairs approval requests without real checkpoints", async () => {
  const baseDir = await createTestBaseDir();
  const seenPromptKinds: string[] = [];
  let unrelatedRunId = "";
  let conversationId = "";
  const requestContent = [
    "In the Aegis dashboard conversation when an approval is processed the conversation view should remove the messaging around approval needed and switch to an applied/approved styled message.",
    "Below is a sample needs approval messaging that should be replaced with a simple Approved messaging with just the relevant details like 3 files approved, timestamp, approved by xx.",
    "",
    "I prepared the repo changes and need your approval before I write them into the repository.",
    "",
    "Files pending approval:",
    "",
    "src/api/shell-html.ts (modify)",
    "src/api/shell-js.ts (modify)",
    "src/orchestrator/service.ts (modify)"
  ].join("\n");
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        seenPromptKinds.push(request.promptKind);
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [
                {
                  id: "tool_call_runs",
                  name: "runs.list",
                  kind: "read",
                  arguments: {
                    conversationId
                  },
                  reason: "Check whether a run is actually linked to the current conversation."
                },
                {
                  id: "tool_call_approvals",
                  name: "approvals.list",
                  kind: "read",
                  arguments: {
                    status: "waiting_for_approval"
                  },
                  reason: "Check whether a real approval checkpoint exists."
                }
              ]
            })
          };
        }
        if (request.promptKind === "coordinator-action-plan") {
          assert.doesNotMatch(request.userPrompt, new RegExp(unrelatedRunId));
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Ask for approval without a real checkpoint.",
              rationale: "This intentionally asks for approval despite no checkpoint existing.",
              references: {},
              actions: [
                {
                  type: "present-approval",
                  summary: "Present nonexistent approval.",
                  rationale: "Exercise validation repair for generated approval ids.",
                  approvalId: "approval_generated_fake",
                  runId: unrelatedRunId
                }
              ],
              risk: {
                requiresApproval: true,
                policyClasses: ["repo-write-requires-approval"]
              }
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan-validation-repair");
        assert.match(request.userPrompt, /Referenced approval does not exist/i);
        assert.match(request.systemPrompt, /no approval checkpoint exists/i);
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Queue the fresh dashboard approval-message change.",
            rationale: "No real approval checkpoint exists yet, so the coordinator should start the coding work and let the normal patch-bundle approval be created later.",
            references: {},
            actions: [
              {
                type: "answer",
                summary: "Acknowledge fresh work.",
                rationale: "The user should see the coordinator is starting the requested change, not asking for a nonexistent approval.",
                content: "I understand this as a fresh dashboard approval-message change. I will start the coding work and keep repo writes behind the normal patch-bundle approval."
              },
              {
                type: "queue-run",
                summary: "Queue approval-message UI change.",
                rationale: "A concrete dashboard behavior change needs implementation work before a patch approval can exist.",
                request: requestContent,
                workflowTemplateId: "single-agent-coding",
                repoPath: path.join(baseDir, "repo"),
                requestExternalWrite: true
              }
            ],
            risk: {
              requiresApproval: false,
              policyClasses: []
            }
          })
        };
      }
    }
  });

  try {
    const unrelated = await service.createQueuedCoordinatorRun({
      request: "Unrelated completed work should not appear in conversation-scoped run tools.",
      workflowTemplateId: "single-agent-coding",
      repoPath: path.join(baseDir, "repo"),
      requestExternalWrite: true
    });
    unrelatedRunId = unrelated.run.id;
    const conversation = service.createConversationSession({
      title: "Approval without checkpoint repair",
      origin: "dashboard"
    });
    conversationId = conversation.session.id;
    const result = await service.handleCoordinatorMessage(conversationId, {
      content: requestContent,
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.deepEqual(seenPromptKinds, [
      "coordinator-tool-plan",
      "coordinator-action-plan",
      "coordinator-action-plan-validation-repair"
    ]);
    assert.match(result.conversation.events.at(-1)?.content ?? "", /fresh dashboard approval-message change/i);
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id)[0];
    assert.equal(turn.status, "completed");
    const runsResult = turn.toolResults.find((toolResult) => toolResult.name === "runs.list");
    assert.deepEqual(runsResult?.content, []);
    assert.equal(turn.actionPlan?.actions.some((action) => action.type === "queue-run"), true);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator normalizes missing tool reasons for inspection turns", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [
                {
                  id: "tool_call_conversation",
                  name: "conversation.get",
                  kind: "read",
                  arguments: {}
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
            summary: "Explain the failed coordinator turn.",
            rationale: "The user asked to inspect a coordinator error.",
            references: {},
            actions: [
              {
                type: "answer",
                summary: "Explain blocking error.",
                rationale: "The coordinator can answer from the loaded conversation context.",
                content: "The previous coordinator turn failed during structured planning, before any run was started."
              }
            ],
            risk: {
              requiresApproval: false
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Missing tool reason",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "please inspect the error and let me know whats blocking you",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "chat");
    assert.match(result.conversation.events.at(-1)?.content ?? "", /structured planning/i);
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id)[0];
    assert.equal(turn.status, "completed");
    assert.match(turn.toolCalls[0]?.reason ?? "", /requested this tool/i);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator inspects conversation project directories directly", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.writeFile(
    path.join(repoPath, "package.json"),
    JSON.stringify({ name: "sample-project", scripts: { build: "tsc -p tsconfig.json" }, dependencies: { zod: "^3.0.0" } }, null, 2),
    "utf8"
  );
  await fs.writeFile(path.join(repoPath, "README.md"), "# Sample Project\n\nLocal-first coordinator test fixture.\n", "utf8");
  await fs.mkdir(path.join(repoPath, "src"), { recursive: true });
  await fs.writeFile(path.join(repoPath, "src", "index.ts"), "export const ok = true;\n", "utf8");

  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [],
              actionPlan: {
                version: "1.0",
                summary: "Premature answer with a malformed reference.",
                rationale: "The runtime should inspect the project before using this direct answer.",
                references: { runIds: ["tool_call_1"] },
                actions: [
                  {
                    type: "answer",
                    summary: "Premature project answer.",
                    rationale: "This answer was not grounded in project inspection.",
                    content: "I cannot inspect the project."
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
        assert.equal(request.promptKind, "coordinator-action-plan");
        assert.match(request.userPrompt, /workspace\.inspectProject/);
        assert.match(request.userPrompt, /sample-project/);
        assert.match(request.userPrompt, /Local-first coordinator test fixture/);
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Summarize inspected project.",
            rationale: "The project inspection tool returned package, README, and file listing context.",
            references: {},
            actions: [
              {
                type: "answer",
                summary: "Project summary.",
                rationale: "Answer directly from the inspected project directory.",
                content: "This is sample-project, a small TypeScript fixture with a README, package.json, and src/index.ts."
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
    const conversation = service.createConversationSession({
      title: "Project inspection",
      origin: "dashboard",
      projectPath: repoPath,
      projectName: "Sample"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Inspect the current project dir and give me a summary of what it is."
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "chat");
    assert.match(result.conversation.events.at(-1)?.content ?? "", /sample-project/);
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id)[0];
    assert.deepEqual(turn.toolCalls.map((call) => call.name), ["workspace.inspectProject"]);
    assert.equal(turn.validationErrors.length, 0);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator compacts large status follow-up tool context", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.writeFile(path.join(repoPath, "README.md"), `# Large Fixture\n\n${"context ".repeat(8000)}\n`, "utf8");
  await fs.mkdir(path.join(repoPath, "bulk"), { recursive: true });
  for (let index = 0; index < 160; index += 1) {
    await fs.writeFile(path.join(repoPath, "bulk", `file-${String(index).padStart(3, "0")}.txt`), `file ${index}\n`, "utf8");
  }

  let toolPromptLength = 0;
  let toolPromptLargeEventCount = 0;
  let sawActionPrompt = false;
  let actionPromptLength = 0;
  let actionPromptContainsOmittedFileCount = false;
  let actionPromptContainsLateFile = false;
  let actionPromptLargeEventCount = 0;
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coordinator-tool-plan") {
          toolPromptLength = request.userPrompt.length;
          toolPromptLargeEventCount = (request.userPrompt.match(/large-event/g) ?? []).length;
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [
                {
                  id: "tool_call_conversation",
                  name: "conversation.get",
                  kind: "read",
                  arguments: {},
                  reason: "Inspect the conversation state for the follow-up."
                },
                {
                  id: "tool_call_workspace",
                  name: "runs.getWorkspace",
                  kind: "read",
                  arguments: {},
                  reason: "Inspect the active run before answering status."
                },
                {
                  id: "tool_call_project",
                  name: "workspace.inspectProject",
                  kind: "read",
                  arguments: {
                    repoPath,
                    maxFiles: 500,
                    maxReadmeBytes: 50000
                  },
                  reason: "Inspect bounded project context without flooding the action prompt."
                }
              ]
            })
          };
        }

        assert.equal(request.promptKind, "coordinator-action-plan");
        sawActionPrompt = true;
        actionPromptLength = request.userPrompt.length;
        actionPromptContainsOmittedFileCount = /omittedFileCount/.test(request.userPrompt);
        actionPromptContainsLateFile = /file-159\.txt/.test(request.userPrompt);
        actionPromptLargeEventCount = (request.userPrompt.match(/large-event/g) ?? []).length;
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Answer status from compacted context.",
            rationale: "The coordinator inspected the active run and compacted project context.",
            references: {},
            actions: [
              {
                type: "answer",
                summary: "Status answer.",
                rationale: "No duplicate run is needed for this follow-up.",
                content: "I inspected the active run and project context without starting another workstream."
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
    const run = await service.createQueuedCoordinatorRun({
      request: "Run a read-only baseline inspection.",
      workflowTemplateId: "single-agent-analysis",
      repoPath,
      requestExternalWrite: false
    });
    const conversation = service.createConversationSession({
      title: "Large status follow-up",
      origin: "dashboard",
      projectPath: repoPath,
      activeRunId: run.run.id
    });
    service.appendConversationEvent(conversation.session.id, {
      source: "coordinator",
      type: "message",
      content: "Prior status context " + "large-event ".repeat(6000),
      runId: run.run.id,
      metadata: {}
    });

    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "What happened with the previous workflow run?",
      repoPath,
      createRun: false
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "chat");
    assert.equal(service.listRuns().length, 1);
    assert.ok(toolPromptLength > 0 && toolPromptLength < 30000, `tool-planning prompt was not compacted: ${toolPromptLength}`);
    assert.ok(toolPromptLargeEventCount < 150, `tool-planning prompt retained too much event content: ${toolPromptLargeEventCount}`);
    assert.equal(sawActionPrompt, true);
    assert.ok(actionPromptLength > 0 && actionPromptLength < 40000, `action-planning prompt was not compacted: ${actionPromptLength}`);
    assert.equal(actionPromptContainsOmittedFileCount, true);
    assert.equal(actionPromptContainsLateFile, false);
    assert.ok(actionPromptLargeEventCount < 150, `action-planning prompt retained too much event content: ${actionPromptLargeEventCount}`);
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id)[0];
    assert.deepEqual(turn.toolCalls.map((call) => call.name), ["conversation.get", "runs.getWorkspace", "workspace.inspectProject"]);
    assert.equal(turn.status, "completed");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator blocks stale approval presentation", async () => {
  const baseDir = await createTestBaseDir();
  const repoFile = path.join(baseDir, "repo", "README.md");
  await fs.writeFile(repoFile, "# Original\n", "utf8");
  const codingGateway = createCodingEditGateway("# Approved Already\n");
  let runId = "";
  let approvalId = "";
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [],
              actionPlan: {
                version: "1.0",
                summary: "Present the approval that the user referred to.",
                rationale: "The user asked to review the prior approval.",
                references: {
                  runIds: [runId],
                  approvalIds: [approvalId]
                },
                actions: [
                  {
                    type: "present-approval",
                    summary: "Surface prior approval.",
                    rationale: "The action plan should fail validation because the approval is no longer pending.",
                    runId,
                    approvalId
                  }
                ],
                risk: {
                  requiresApproval: false
                }
              }
            })
          };
        }

        return codingGateway.generate(request);
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Create and apply a patch so the approval is no longer pending.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });
    runId = created.run.id;
    approvalId = created.approvals[0].id;
    assert.equal(created.run.status, "waiting_for_approval");
    await service.approveCheckpoint(approvalId, humanReviewedApproval());

    const conversation = service.createConversationSession({
      title: "Stale approval",
      origin: "dashboard",
      activeRunId: runId
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "show me the approval for that patch",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "chat");
    assert.match(result.conversation.events.at(-1)?.content ?? "", /failed validation/i);
    assert.match(result.conversation.events.at(-1)?.content ?? "", /not pending/i);
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.equal(turns.length, 1);
    assert.equal(turns[0].status, "blocked");
    assert.match(turns[0].validationErrors.join("\n"), /not pending/i);
    assert.deepEqual(turns[0].executedActionIds, []);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator blocks duplicate queue plans for active equivalent runs", async () => {
  const baseDir = await createTestBaseDir();
  const request = "Fix dashboard conversation append updates without full refresh.";
  let existingRunId = "";
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(requestContext) {
        assert.equal(requestContext.promptKind, "coordinator-tool-plan");
        return {
          provider: requestContext.run.workerProvider,
          model: requestContext.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            toolCalls: [],
            actionPlan: {
              version: "1.0",
              summary: "Queue another copy of the same UI fix.",
              rationale: "This intentionally references an active equivalent run and should be blocked.",
              references: {
                runIds: [existingRunId]
              },
              actions: [
                {
                  type: "queue-run",
                  summary: "Queue duplicate UI work.",
                  rationale: "The validator should prevent duplicate active work.",
                  request,
                  workflowTemplateId: "single-agent-coding",
                  repoPath: path.join(baseDir, "repo"),
                  requestExternalWrite: true
                }
              ],
              risk: {
                requiresApproval: false
              }
            }
          })
        };
      }
    }
  });

  try {
    const existing = await service.createQueuedCoordinatorRun({
      request,
      workflowTemplateId: "single-agent-coding",
      repoPath: path.join(baseDir, "repo"),
      requestExternalWrite: true
    });
    existingRunId = existing.run.id;
    assert.equal(existing.run.status, "queued");

    const conversation = service.createConversationSession({
      title: "Duplicate queue",
      origin: "dashboard",
      activeRunId: existingRunId
    });
    const runCount = service.listRuns().length;
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "start that UI fix again",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "chat");
    assert.equal(service.listRuns().length, runCount);
    assert.match(result.conversation.events.at(-1)?.content ?? "", /failed validation/i);
    assert.match(result.conversation.events.at(-1)?.content ?? "", /duplicate run/i);
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.equal(turns.length, 1);
    assert.equal(turns[0].status, "blocked");
    assert.match(turns[0].validationErrors.join("\n"), /equivalent work/i);
    assert.deepEqual(turns[0].executedActionIds, []);
    const runtimeEvents = service.listConversationRuntimeEventsAfterCursor(conversation.session.id);
    const validationEvent = runtimeEvents.find((entry) => entry.event.kind === "coordinator.validation.failed")?.event;
    const recoveryPlaybooks = validationEvent?.payload.recoveryPlaybooks as Array<{ id: string }> | undefined;
    assert.ok(recoveryPlaybooks?.some((playbook) => playbook.id === "duplicate-work"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator keeps active run followups conversational", async () => {
  const baseDir = await createTestBaseDir();
  let activeRunId = "";
  const seenPromptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(requestContext) {
        seenPromptKinds.push(requestContext.promptKind);
        if (requestContext.promptKind === "coordinator-tool-plan") {
          assert.match(requestContext.systemPrompt, /active nonterminal run/i);
          return {
            provider: requestContext.run.workerProvider,
            model: requestContext.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [
                {
                  id: "tool_call_active_workspace",
                  name: "runs.getWorkspace",
                  kind: "read",
                  arguments: {},
                  reason: "The user is asking about the active work, so inspect the active run before answering."
                }
              ]
            })
          };
        }
        assert.equal(requestContext.promptKind, "coordinator-action-plan");
        assert.match(requestContext.systemPrompt, /Queue or delegate another workstream only when the user explicitly asks/i);
        assert.match(requestContext.userPrompt, new RegExp(activeRunId));
        return {
          provider: requestContext.run.workerProvider,
          model: requestContext.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Answer about the active run without starting new work.",
            rationale: "The active run workspace was inspected and the user asked for status, not a separate workstream.",
            references: {
              runIds: [activeRunId]
            },
            actions: [
              {
                type: "answer",
                summary: "Report active work state.",
                rationale: "The coordinator should stay conversational while active work runs.",
                content: "I inspected the active run. It is still queued, so I did not start another workstream."
              }
            ],
            risk: {
              requiresApproval: false
            }
          })
        };
      }
    }
  });

  try {
    const active = await service.createQueuedCoordinatorRun({
      request: "Fix dashboard conversation append updates without full refresh.",
      workflowTemplateId: "single-agent-coding",
      repoPath: path.join(baseDir, "repo"),
      requestExternalWrite: true
    });
    activeRunId = active.run.id;
    const conversation = service.createConversationSession({
      title: "Active run followup",
      origin: "dashboard",
      activeRunId
    });
    const runCount = service.listRuns().length;
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "what's going on with it?",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "chat");
    assert.equal(result.run?.id, activeRunId);
    assert.equal(service.listRuns().length, runCount);
    assert.match(result.conversation.events.at(-1)?.content ?? "", /did not start another workstream/i);
    assert.deepEqual(seenPromptKinds, ["coordinator-tool-plan", "coordinator-action-plan"]);
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.equal(turns.length, 1);
    assert.equal(turns[0].toolCalls[0]?.name, "runs.getWorkspace");
    assert.equal(turns[0].toolResults[0]?.status, "completed");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator can resume a paused active run even when action rationale is omitted", async () => {
  const baseDir = await createTestBaseDir();
  let activeRunId = "";
  const seenPromptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(requestContext) {
        seenPromptKinds.push(requestContext.promptKind);
        if (requestContext.promptKind === "coordinator-tool-plan") {
          assert.match(requestContext.systemPrompt, /active nonterminal run/i);
          return {
            provider: requestContext.run.workerProvider,
            model: requestContext.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [
                {
                  id: "tool_call_paused_workspace",
                  name: "runs.getWorkspace",
                  kind: "read",
                  arguments: {
                    runId: activeRunId
                  },
                  reason: "The user asked to continue the paused active run, so inspect its workspace before resuming."
                }
              ]
            })
          };
        }
        assert.equal(requestContext.promptKind, "coordinator-action-plan");
        assert.match(requestContext.userPrompt, new RegExp(activeRunId));
        assert.match(requestContext.systemPrompt, /instead of asking the user to resend/i);
        return {
          provider: requestContext.run.workerProvider,
          model: requestContext.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Resume the paused audit run.",
            rationale: "The user asked to continue and the inspected active run is paused.",
            references: {
              runIds: [activeRunId]
            },
            actions: [
              {
                type: "resume-run",
                summary: "Resume the paused audit run.",
                runId: activeRunId,
                reason: "The user asked to continue the paused run."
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
    const active = await service.createQueuedCoordinatorRun({
      request: "Audit the demo repo before creating a plan.",
      workflowTemplateId: "single-agent-coding",
      repoPath: path.join(baseDir, "repo"),
      requestExternalWrite: false
    });
    activeRunId = active.run.id;
    await service.pauseRun(activeRunId);
    assert.equal(service.getRun(activeRunId).run.status, "paused");

    const conversation = service.createConversationSession({
      title: "Paused run followup",
      origin: "dashboard",
      activeRunId
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "continue",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "status-report");
    assert.equal(result.run?.id, activeRunId);
    assert.equal(result.run?.status, "running");
    assert.deepEqual(seenPromptKinds, ["coordinator-tool-plan", "coordinator-action-plan"]);
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.equal(turns.length, 1);
    assert.equal(turns[0].status, "completed");
    assert.deepEqual(turns[0].executedActionIds, ["resume-run:1"]);
    assert.equal(turns[0].actionPlan?.actions[0]?.rationale, "The operator asked me to continue work on a paused run.");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator keeps read-only planning audits in coordinator tools", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "demo");
  await fs.mkdir(repoPath, { recursive: true });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Demo\n\nReference app for planning.\n");
  await fs.writeFile(path.join(repoPath, "package.json"), JSON.stringify({ name: "demo", scripts: { test: "vitest" } }, null, 2));
  const auditRequest = [
    `Perform a read-only audit of ${repoPath}.`,
    "Inventory features and API usage for planning context.",
    "Do not modify files, initialize repos, install packages, or create commits."
  ].join(" ");
  const promptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(requestContext) {
        promptKinds.push(requestContext.promptKind);
        if (requestContext.promptKind === "coordinator-tool-plan") {
          return {
            provider: requestContext.run.workerProvider,
            model: requestContext.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [],
              actionPlan: {
                version: "1.0",
                summary: "Queue the audit.",
                rationale: "This intentionally mirrors an over-delegated read-only planning audit.",
                references: {},
                actions: [
                  {
                    type: "queue-run",
                    summary: "Queue read-only audit.",
                    rationale: "The audit should gather planning context.",
                    request: auditRequest,
                    workflowTemplateId: "single-agent-analysis",
                    repoPath,
                    requestExternalWrite: false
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
        assert.equal(requestContext.promptKind, "coordinator-action-plan");
        assert.match(requestContext.userPrompt, /workspace\.inspectProject/);
        return {
          provider: requestContext.run.workerProvider,
          model: requestContext.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Answer from coordinator inspection.",
            rationale: "The coordinator has the read-only context it needs.",
            references: {},
            actions: [
              {
                type: "answer",
                summary: "Share inspection result.",
                rationale: "Bounded planning context belongs in the coordinator.",
                content: "I inspected the reference project directly and have enough context to ask the next planning question."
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
    const conversation = service.createConversationSession({
      title: "Read-only audit route",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: `Please audit ${repoPath} to gain context before planning.`,
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "chat");
    assert.equal(result.run, undefined);
    assert.deepEqual(promptKinds, ["coordinator-tool-plan", "coordinator-action-plan"]);
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id).at(-1);
    assert.deepEqual(turn?.toolCalls.map((call) => call.name), ["workspace.inspectProject"]);
    assert.equal(turn?.toolCalls[0]?.arguments.repoPath, repoPath);
    assert.match(result.conversation.events.at(-1)?.content ?? "", /inspected the reference project directly/i);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator allows implementation runs with read-only reference inspection and no commits", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "Phigure");
  const referencePath = path.join(baseDir, "Sample_App");
  await fs.mkdir(path.join(repoPath, "apps", "ios"), { recursive: true });
  await fs.mkdir(referencePath, { recursive: true });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Phigure\n", "utf8");
  await fs.writeFile(path.join(referencePath, "README.md"), "# Demo\n", "utf8");
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(requestContext) {
        assert.equal(requestContext.promptKind, "coordinator-tool-plan");
        return {
          provider: requestContext.run.workerProvider,
          model: requestContext.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            toolCalls: [],
            actionPlan: {
              version: "1.0",
              summary: "Queue iOS prototype implementation.",
              rationale: "The request asks to start building while using the demo as reference.",
              references: {},
              actions: [
                {
                  type: "queue-run",
                  summary: "Build iOS prototype.",
                  rationale: "This is a repo-writing implementation run with read-only reference inspection.",
                  request: [
                    `Build the first iOS prototype in ${repoPath}.`,
                    `Inspect ${referencePath} before implementation and do not modify it.`,
                    "Create or update files under apps/ios.",
                    "Do not commit or push changes."
                  ].join(" "),
                  workflowTemplateId: "single-agent-coding",
                  repoPath,
                  requestExternalWrite: true
                }
              ],
              risk: {
                requiresApproval: false,
                policyClasses: ["write-to-workspace"]
              }
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Implementation with reference inspection",
      origin: "dashboard",
      projectPath: repoPath
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Start building the iOS prototype using the demo as a read-only reference.",
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run", result.conversation.events.at(-1)?.content ?? "expected queued run");
    assert.equal(result.run?.workflowTemplateId, "coding-implementation");
    assert.equal(result.run?.requestExternalWrite, true);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator allows full read-only audits to queue analysis agents", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "demo");
  await fs.mkdir(repoPath, { recursive: true });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Demo\n\nReference app for planning.\n");
  const fullAuditRequest = [
    `Perform a full audit of ${repoPath} before planning.`,
    "Inventory every feature, AI call path, Firebase boundary, reusable asset, and native migration implication.",
    "Do not modify files, initialize repos, install packages, or create commits."
  ].join(" ");
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(requestContext) {
        assert.equal(requestContext.promptKind, "coordinator-tool-plan");
        return {
          provider: requestContext.run.workerProvider,
          model: requestContext.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            toolCalls: [],
            actionPlan: {
              version: "1.0",
              summary: "Queue full audit.",
              rationale: "A full file-level audit is too broad for bounded coordinator tools.",
              references: {},
              actions: [
                {
                  type: "queue-run",
                  summary: "Queue full read-only audit.",
                  rationale: "The audit should be performed by an analysis agent.",
                  request: fullAuditRequest,
                  workflowTemplateId: "single-agent-analysis",
                  repoPath,
                  requestExternalWrite: false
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
      title: "Full audit route",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: fullAuditRequest,
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "single-agent-analysis");
    assert.equal(result.run?.requestExternalWrite, false);
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id).at(-1);
    assert.equal(turn?.status, "completed");
    assert.deepEqual(turn?.validationErrors, []);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator reports active duplicate work before planning a new workstream", async () => {
  const baseDir = await createTestBaseDir();
  let activeRunId = "";
  let modelCallCount = 0;
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate() {
        modelCallCount += 1;
        throw new Error("duplicate active work should not invoke model planning");
      }
    }
  });

  try {
    const active = await service.createQueuedCoordinatorRun({
      request: "Fix dashboard conversation append updates without full refresh.",
      workflowTemplateId: "single-agent-coding",
      repoPath: path.join(baseDir, "repo"),
      requestExternalWrite: true
    });
    activeRunId = active.run.id;
    const conversation = service.createConversationSession({
      title: "Blocked active run followup",
      origin: "dashboard",
      activeRunId
    });
    const runCount = service.listRuns().length;
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Update README.md by adding the duplicate-active-work marker sentence.",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(modelCallCount, 0);
    assert.equal(result.action.type, "status-report");
    assert.equal(result.run?.id, activeRunId);
    assert.equal(service.listRuns().length, runCount);
    const latest = result.conversation.events.at(-1);
    assert.equal(latest?.type, "status");
    assert.equal(latest?.metadata.action, "active-run-duplicate-work");
    assert.match(latest?.content ?? "", /already in progress/i);
    assert.match(latest?.content ?? "", /did not start another workstream/i);
    assert.doesNotMatch(latest?.content ?? "", /failed validation/i);
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.equal(turns.length, 0);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("legacy coordinator fallback does not queue implicit active run followups", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false
  });

  try {
    const active = await service.createQueuedCoordinatorRun({
      request: "Fix dashboard conversation append updates without full refresh.",
      workflowTemplateId: "single-agent-coding",
      repoPath: path.join(baseDir, "repo"),
      requestExternalWrite: true
    });
    const conversation = service.createConversationSession({
      title: "Legacy active run followup",
      origin: "dashboard",
      activeRunId: active.run.id
    });
    const runCount = service.listRuns().length;
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "please fix that failure now",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "status-report");
    assert.equal(result.run?.id, active.run.id);
    assert.equal(service.listRuns().length, runCount);
    assert.match(result.conversation.events.at(-1)?.content ?? "", /did not start another workstream/i);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator can delegate specialist work directly", async () => {
  const baseDir = await createTestBaseDir();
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
              summary: "Delegate the UI fix to a coding specialist.",
              rationale: "The coordinator should assign bounded implementation work to a specialist.",
              references: {},
              actions: [
                {
                  type: "answer",
                  summary: "Tell the user delegation is starting.",
                  rationale: "The coordinator should make the delegation visible.",
                  content: "I delegated this to a coding specialist and will keep repo writes on the verified patch path."
                },
                {
                  type: "delegate-task",
                  summary: "Delegate coding work.",
                  rationale: "This is a bounded dashboard implementation task.",
                  role: "coding-agent",
                  objective: "Fix the dashboard scroll behavior in the Aegis UI.",
                  inputs: {
                    repoPath: path.join(baseDir, "repo")
                  },
                  expectedArtifacts: ["work/result.md", "work/proposed-edits.json"]
                }
              ],
              risk: {
                requiresApproval: false
              }
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Delegate work",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Have a coding agent fix the dashboard scroll behavior.",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "coding-implementation");
    assert.equal(result.run?.goal, "Fix the dashboard scroll behavior in the Aegis UI.");
    assert.equal(result.run?.requestExternalWrite, true);
    assert.ok(result.delegationPlan?.tasks.some((task) => task.role === "implementer"));
    assert.match(result.conversation.events.at(-1)?.content ?? "", /coding specialist/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator keeps implementation with read-only reference material on coding workflow", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        assert.equal(request.promptKind, "coordinator-tool-plan");
        const objective = [
          "Workflow template: single-agent-coding.",
          `Repo path: ${path.join(baseDir, "Phigure")}.`,
          `Allowed write scope: ${path.join(baseDir, "Phigure", "apps", "ios")}/**, ${path.join(baseDir, "Phigure", "README.md")}.`,
          `Use ${path.join(baseDir, "Sample_App")} as read-only reference material.`,
          `Do not modify ${path.join(baseDir, "Sample_App")}.`,
          "Implement the iOS onboarding prototype under apps/ios and document setup."
        ].join(" ");
        const actionPlan = {
          version: "1.0",
          summary: "Delegate implementation work with a protected reference app.",
          rationale: "The target project should be writable while the reference project stays read-only.",
          references: {},
          actions: [
            {
              type: "delegate-task",
              summary: "Build iOS onboarding prototype.",
              rationale: "This is implementation work in the target repo.",
              role: "coding-agent",
              objective,
              inputs: {
                repoPath: path.join(baseDir, "Phigure")
              },
              filesAllowed: [path.join(baseDir, "Phigure", "apps", "ios", "**"), path.join(baseDir, "Phigure", "README.md")],
              expectedArtifacts: ["work/result.md", "work/proposed-edits.json"]
            }
          ],
          risk: {
            requiresApproval: false
          }
        };
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({ toolCalls: [], actionPlan })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Coding with read-only reference",
      origin: "dashboard",
      projectPath: path.join(baseDir, "Phigure")
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Build the iOS prototype in Phigure using Sample_App as a read-only reference.",
      repoPath: path.join(baseDir, "Phigure")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "coding-implementation");
    assert.equal(result.run?.requestExternalWrite, true);
    assert.ok(result.delegationPlan?.tasks.some((task) => task.role === "implementer"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("deterministic direct-work fallback preserves explicit project path", async () => {
  const baseDir = await createTestBaseDir();
  const selectedProjectPath = path.join(baseDir, "selected-project");
  const explicitProjectPath = path.join(baseDir, "explicit-target");
  await fs.mkdir(selectedProjectPath, { recursive: true });
  await fs.mkdir(explicitProjectPath, { recursive: true });
  await fs.writeFile(path.join(selectedProjectPath, "README.md"), "# Selected\n", "utf8");
  await fs.writeFile(path.join(explicitProjectPath, "README.md"), "# Explicit\n", "utf8");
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
              summary: "Over-plan a narrow README edit.",
              rationale: "The deterministic fallback should convert this to direct work.",
              references: {},
              actions: [
                {
                  type: "coordinator-plan-create",
                  summary: "Create a durable plan unnecessarily.",
                  rationale: "This intentionally over-plans a focused edit.",
                  title: "README marker update",
                  goal: "Add the marker to README.",
                  planSummary: "Update one README file.",
                  status: "ready",
                  steps: [
                    {
                      id: "update-readme",
                      title: "Update README",
                      objective: "Add the requested marker sentence.",
                      status: "pending",
                      role: "coding-agent",
                      workflowTemplateId: "single-agent-coding",
                      filesAllowed: ["README.md"],
                      instructions: "Add the requested marker sentence.",
                      definitionOfDone: ["README.md contains the marker."],
                      verification: ["Read README.md."],
                      expectedArtifacts: ["work/result.md", "work/proposed-edits.json"]
                    }
                  ]
                }
              ],
              risk: {
                requiresApproval: false
              }
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Explicit path direct work",
      origin: "dashboard",
      projectPath: selectedProjectPath,
      projectName: "Selected"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: `In ${explicitProjectPath}, update README.md by adding one sentence containing AEGIS_EXPLICIT_PATH_DIRECT_WORK.`,
      repoPath: selectedProjectPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "coding-implementation");
    assert.equal(result.run?.repoPath, path.resolve(explicitProjectPath));
    assert.notEqual(result.run?.repoPath, path.resolve(selectedProjectPath));
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id)[0];
    assert.equal(turn.status, "completed");
    assert.deepEqual(turn.actionPlan?.actions.map((action) => action.type), ["queue-run"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator maps invented codebase-auditor delegate role to analysis agent", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        assert.ok(request.promptKind === "coordinator-tool-plan" || request.promptKind === "coordinator-action-plan");
        const actionPlan = {
          version: "1.0",
          summary: "Delegate audit work.",
          rationale: "The model invented a role alias that should normalize.",
          references: {},
          actions: [
            {
              type: "delegate-task",
              summary: "Audit the codebase.",
              rationale: "The coordinator needs a read-only repo audit.",
              role: "codebase-auditor",
              objective: "Produce a separate audit artifact for the codebase.",
              inputs: {
                repoPath: path.join(baseDir, "repo")
              },
              expectedArtifacts: ["work/result.md"]
            }
          ],
          risk: {
            requiresApproval: false,
            policyClasses: ["read-only"]
          }
        };
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify(request.promptKind === "coordinator-tool-plan" ? { toolCalls: [], actionPlan } : actionPlan)
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Audit delegate",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Have a codebase auditor produce a separate audit artifact for this repo.",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run", JSON.stringify(result.conversation.events.at(-1), null, 2));
    assert.equal(result.run?.workflowTemplateId, "single-agent-analysis");
    assert.equal(result.run?.requestExternalWrite, false);
    assert.ok(result.delegationPlan?.tasks.some((task) => task.role === "analysis-agent"));
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id).at(-1);
    assert.equal(turn?.actionPlan?.actions.find((action) => action.type === "delegate-task")?.role, "analysis-agent");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator preserves specialist workflow for single delegate tasks", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        assert.ok(request.promptKind === "coordinator-tool-plan" || request.promptKind === "coordinator-action-plan");
        const actionPlan = {
          version: "1.0",
          summary: "Delegate browser QA work.",
          rationale: "The browser QA specialist should run its configured workflow.",
          references: {},
          actions: [
            {
              type: "delegate-task",
              summary: "Inspect the UI.",
              rationale: "Browser QA should capture UI evidence.",
              role: "browser-qa",
              objective: "Inspect the dashboard UI and report any layout or interaction issues.",
              inputs: {
                targetUrl: "http://127.0.0.1:4317/"
              },
              expectedArtifacts: ["browser-qa/report.json"]
            }
          ],
          risk: {
            requiresApproval: false,
            policyClasses: ["read-only"]
          }
        };
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify(request.promptKind === "coordinator-tool-plan" ? { toolCalls: [], actionPlan } : actionPlan)
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Browser QA delegate",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Have browser QA inspect the dashboard UI.",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run", JSON.stringify(result.conversation.events.at(-1), null, 2));
    assert.equal(result.run?.workflowTemplateId, "browser-qa");
    assert.equal(result.run?.requestExternalWrite, false);
    assert.ok(result.delegationPlan?.tasks.some((task) => task.role === "browser-qa"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("research corpus messages force research workflow over coding delegation", async () => {
  const baseDir = await createTestBaseDir();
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
              summary: "Incorrectly delegate research to a coding specialist.",
              rationale: "The server should keep research-corpus queued work on the research workflow.",
              references: {},
              actions: [
                {
                  type: "delegate-task",
                  summary: "Delegate to coding.",
                  rationale: "This deliberately mirrors a bad coordinator choice.",
                  role: "coding-agent",
                  objective: "Patch-author a small scoped coding change or produce a concise repository-inspection answer.",
                  inputs: {
                    repoPath: path.join(baseDir, "repo")
                  },
                  expectedArtifacts: ["work/result.md"]
                }
              ],
              risk: {
                requiresApproval: false
              }
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Research corpus",
      origin: "dashboard",
      projectPath: path.join(baseDir, "repo"),
      projectName: "Research corpus",
      projectKind: "research-corpus"
    });
    const userRequest = "Use this transcript included below from a YT video. Search the web for supporting and contradicting source material.";
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: userRequest,
      repoPath: path.join(baseDir, "repo"),
      createRun: true
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "research-memo");
    assert.equal(result.run?.goal, userRequest);
    assert.equal(result.run?.requestExternalWrite, false);
    assert.ok(result.delegationPlan?.tasks.some((task) => task.role === "researcher"));
    assert.equal(result.delegationPlan?.tasks.some((task) => task.role === "coding-agent"), false);
    assert.equal(result.preRunChecklist?.workflowTemplateId, "research-memo");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator blocks delegation to unavailable specialist roles", async () => {
  const baseDir = await createTestBaseDir();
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
              summary: "Delegate work to a role that is not available.",
              rationale: "This should be rejected by specialist profile validation.",
              references: {},
              actions: [
                {
                  type: "delegate-task",
                  summary: "Delegate to unavailable role.",
                  rationale: "The role is intentionally not present in active agent profiles.",
                  role: "unknown-specialist",
                  objective: "Inspect the dashboard behavior and propose a fix.",
                  inputs: {},
                  expectedArtifacts: ["work/result.md"]
                }
              ],
              risk: {
                requiresApproval: false
              }
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Invalid delegation",
      origin: "dashboard"
    });
    const runCount = service.listRuns().length;
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Have an unknown specialist inspect the dashboard behavior.",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "chat");
    assert.equal(service.listRuns().length, runCount);
    assert.match(result.conversation.events.at(-1)?.content ?? "", /failed validation/i);
    assert.match(result.conversation.events.at(-1)?.content ?? "", /No active specialist profile/i);
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.equal(turns.length, 1);
    assert.equal(turns[0].status, "blocked");
    assert.match(turns[0].validationErrors.join("\n"), /unknown-specialist/);
    assert.deepEqual(turns[0].executedActionIds, []);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator groups compatible delegate tasks into one run", async () => {
  const baseDir = await createTestBaseDir();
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
              summary: "Delegate planning and implementation as one coordinated coding run.",
              rationale: "Planner and implementer are compatible coding-implementation specialist profiles.",
              references: {},
              actions: [
                {
                  type: "answer",
                  summary: "Tell the user the grouped delegation is starting.",
                  rationale: "The coordinator should make the delegation visible.",
                  content: "I will coordinate a planner and implementer in one run."
                },
                {
                  id: "delegate_plan",
                  type: "delegate-task",
                  summary: "Delegate planning.",
                  rationale: "Planning should produce a bounded implementation plan.",
                  role: "planner",
                  objective: "Plan a targeted dashboard transcript UI improvement.",
                  inputs: {},
                  expectedArtifacts: ["plan.md"]
                },
                {
                  id: "delegate_implement",
                  type: "delegate-task",
                  summary: "Delegate implementation.",
                  rationale: "Implementation should follow the planner output.",
                  role: "implementer",
                  objective: "Implement the targeted dashboard transcript UI improvement.",
                  inputs: {},
                  expectedArtifacts: ["work/implementation.md"],
                  dependencyActionIds: ["delegate_plan"]
                }
              ],
              risk: {
                requiresApproval: false
              }
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Grouped delegation",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Use a planner and implementer for the dashboard transcript UI improvement.",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "coding-implementation");
    assert.equal(service.listRuns().length, 1);
    assert.equal(result.delegationPlan?.tasks.length, 2);
    assert.deepEqual(result.delegationPlan?.tasks.map((task) => task.role), ["planner", "implementer"]);
    assert.equal(result.delegationPlan?.tasks[0].objective, "Plan a targeted dashboard transcript UI improvement.");
    assert.deepEqual(result.delegationPlan?.tasks[1].dependencies, ["delegate_plan"]);
    const sessions = service.listTaskSessions(result.run!.id);
    assert.equal(sessions.length, 2);
    assert.deepEqual(sessions.map((session) => session.role), ["planner", "implementer"]);
    assert.deepEqual(sessions[1].dependencySessionIds, [sessions[0].id]);
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.equal(turns.length, 1);
    assert.equal(turns[0].status, "completed");
    assert.deepEqual(turns[0].executedActionIds, ["answer:1", "delegate_plan", "delegate_implement"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator blocks invalid delegate dependency graphs", async () => {
  const baseDir = await createTestBaseDir();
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
              summary: "Delegate cyclic work.",
              rationale: "This intentionally creates an invalid dependency cycle.",
              references: {},
              actions: [
                {
                  id: "delegate_plan",
                  type: "delegate-task",
                  summary: "Delegate planning.",
                  rationale: "Planning depends on implementation, making a cycle.",
                  role: "planner",
                  objective: "Plan a targeted dashboard transcript UI improvement.",
                  inputs: {},
                  expectedArtifacts: ["plan.md"],
                  dependencyActionIds: ["delegate_implement"]
                },
                {
                  id: "delegate_implement",
                  type: "delegate-task",
                  summary: "Delegate implementation.",
                  rationale: "Implementation depends on planning, making a cycle.",
                  role: "implementer",
                  objective: "Implement the targeted dashboard transcript UI improvement.",
                  inputs: {},
                  expectedArtifacts: ["work/implementation.md"],
                  dependencyActionIds: ["delegate_plan"]
                }
              ],
              risk: {
                requiresApproval: false
              }
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Invalid delegate dependencies",
      origin: "dashboard"
    });
    const runCount = service.listRuns().length;
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Use a planner and implementer for the dashboard transcript UI improvement.",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "chat");
    assert.equal(service.listRuns().length, runCount);
    assert.match(result.conversation.events.at(-1)?.content ?? "", /failed validation/i);
    assert.match(result.conversation.events.at(-1)?.content ?? "", /cycle/i);
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.equal(turns.length, 1);
    assert.equal(turns[0].status, "blocked");
    assert.match(turns[0].validationErrors.join("\n"), /cycle/i);
    assert.deepEqual(turns[0].executedActionIds, []);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator presents pending approval evidence from tools", async () => {
  const baseDir = await createTestBaseDir();
  const repoFile = path.join(baseDir, "repo", "README.md");
  await fs.writeFile(repoFile, "# Original\n", "utf8");
  const codingGateway = createCodingEditGateway("# Waiting For Approval\n");
  let runId = "";
  let approvalId = "";
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [
                {
                  id: "tool_call_approvals",
                  name: "approvals.list",
                  kind: "read",
                  arguments: {
                    runId,
                    status: "pending"
                  },
                  reason: "The user asked to apply a proposed patch, so inspect pending approvals first."
                }
              ]
            })
          };
        }
        if (request.promptKind === "coordinator-action-plan") {
          assert.match(request.userPrompt, new RegExp(approvalId));
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Present the pending repo-write approval.",
              rationale: "The approval tool result shows the patch bundle is pending review.",
              references: {
                runIds: [runId],
                approvalIds: [approvalId]
              },
              actions: [
                {
                  type: "present-approval",
                  summary: "Surface approval evidence.",
                  rationale: "The coordinator can present approval evidence but cannot silently bypass review.",
                  runId,
                  approvalId
                }
              ],
              risk: {
                requiresApproval: true,
                policyClasses: ["repo-write-requires-approval"]
              }
            })
          };
        }

        return codingGateway.generate(request);
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Update README.md and wait for approval.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });
    runId = created.run.id;
    approvalId = created.approvals[0].id;
    assert.equal(created.run.status, "waiting_for_approval");

    const conversation = service.createConversationSession({
      title: "Approval followup",
      origin: "dashboard",
      activeRunId: runId
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "please apply the proposed patch",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "status-report");
    assert.equal(result.run?.id, runId);
    assert.match(result.conversation.events.at(-1)?.content ?? "", /need your approval/i);
    assert.doesNotMatch(result.conversation.events.at(-1)?.content ?? "", new RegExp(approvalId));
    assert.equal(service.getRun(runId).run.status, "waiting_for_approval");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator can stop active specialist work", async () => {
  const baseDir = await createTestBaseDir();
  let seenSignal: AbortSignal | undefined;
  let runningSessionId = "";
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [
                {
                  id: "tool_call_session",
                  name: "taskSessions.get",
                  kind: "read",
                  arguments: {
                    taskSessionId: runningSessionId
                  },
                  reason: "Inspect the active specialist session before stopping it."
                }
              ],
              actionPlan: {
                version: "1.0",
                summary: "Stop the active specialist session.",
                rationale: "The user asked to stop the active agent.",
                references: {
                  taskSessionIds: [runningSessionId]
                },
                actions: [
                  {
                    type: "answer",
                    summary: "Tell the user the stop is being applied.",
                    rationale: "The coordinator should clearly report the action.",
                    content: "I stopped the active specialist session and paused the run."
                  },
                  {
                    type: "stop-task-session",
                    summary: "Stop active work.",
                    rationale: "The active task session is the target of the user's request.",
                    taskSessionId: runningSessionId,
                    reason: "Stopped from coordinator action plan."
                  }
                ],
                risk: {
                  requiresApproval: false
                }
              }
            })
          };
        }

        seenSignal = request.signal;
        await new Promise<never>((_resolve, reject) => {
          request.signal?.addEventListener("abort", () => reject(new Error("gateway aborted by coordinator test")), { once: true });
        });
        throw new Error("unreachable");
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Start active work the coordinator will stop.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });
    const cycle = service.runWorkerCycle(created.run.id, 2);
    const signal = await waitFor(async () => seenSignal, (value) => Boolean(value));
    assert.ok(signal);
    const sessions = await waitFor(
      async () => service.listTaskSessions(created.run.id),
      (items) => items.some((session) => session.status === "running")
    );
    const runningSession = sessions.find((session) => session.status === "running");
    assert.ok(runningSession);
    runningSessionId = runningSession.id;

    const conversation = service.createConversationSession({
      title: "Stop active work",
      origin: "dashboard",
      activeRunId: created.run.id
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "stop that agent",
      repoPath: path.join(baseDir, "repo")
    });
    await cycle;

    coordinatorMessageResultSchema.parse(result);
    assert.equal(signal.aborted, true);
    assert.equal(result.action.type, "status-report");
    assert.equal(result.action.taskSessionId, runningSession.id);
    assert.equal(service.getRun(created.run.id).run.status, "paused");
    assert.equal(service.getTaskSession(runningSession.id).session.status, "canceled");
    assert.match(result.conversation.events.at(-1)?.content ?? "", /stopped the active specialist/i);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
