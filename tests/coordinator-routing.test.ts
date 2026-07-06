import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { createHarnessService } from "../src/orchestrator";
import { coordinatorMessageResultSchema } from "../src/shared/contracts";
import { createTestBaseDir } from "../test-helpers/coordinator-fixtures";

test("coordinator can chat through a model-backed intent path without queueing work", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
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
              summary: "Discussed approach without execution.",
              rationale: "The user asked for discussion.",
              references: {},
              actions: [
                {
                  type: "answer",
                  summary: "Discuss before starting.",
                  rationale: "No work should be queued because the user asked to discuss first.",
                  content: "We can talk this through before I start anything."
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
      title: "Coordinator chat",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Can we discuss the best approach before running anything?",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "chat");
    assert.equal(result.run, undefined);
    assert.ok(result.conversation.events.some((event) => event.source === "coordinator" && event.type === "message" && event.content.includes("talk this through")));
    assert.equal(service.listRuns().length, 0);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator model settings drive model-backed coordinator turns", async () => {
  const baseDir = await createTestBaseDir();
  let seenModel = "";
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        assert.equal(request.promptKind, "coordinator-tool-plan");
        seenModel = request.run.workerModel ?? "";
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            toolCalls: [],
            actionPlan: {
              version: "1.0",
              summary: "Answered with selected coordinator model.",
              rationale: "The user asked a chat question.",
              references: {},
              actions: [
                {
                  type: "answer",
                  summary: "Answer from selected coordinator model.",
                  rationale: "No tool reads are needed to answer this capability question.",
                  content: "I am answering with the selected coordinator model."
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
    await service.applyAgentProfileSettings({
      targetProfileId: "profile_builtin_coordinator",
      profile: {
        id: "profile_user_dashboard_coordinator",
        role: "coordinator",
        label: "Dashboard Coordinator",
        provider: "codex",
        model: "test-coordinator-model",
        promptProfile: "force",
        toolAllowlist: ["workflow:plan", "run:queue", "report:create", "memory:read"],
        skillIds: [],
        allowedPolicyClasses: ["read-only", "write-to-workspace"]
      }
    });
    const conversation = service.createConversationSession({
      title: "Coordinator model",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "What can you do here?",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "chat");
    assert.equal(seenModel, "test-coordinator-model");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator falls back from non-json tool-plan output and still queues work", async () => {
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
            text: "\u001b[0m> build transcript that is not json"
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Queue fixture work.",
            rationale: "The user asked to run a workflow.",
            references: {},
            actions: [
              {
                type: "queue-run",
                summary: "Queue coding workflow.",
                rationale: "A coding workflow is needed.",
                workflowTemplateId: "coding-implementation",
                request: "Create PROVIDER_OPENCODE_ZEN_SMOKE.md and run npm test.",
                requestExternalWrite: true
              }
            ],
            risk: {
              requiresApproval: true,
              policyClasses: ["repo-write-requires-approval"],
              notes: []
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Fallback",
      origin: "dashboard"
    });
    const queued = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Run coding-implementation and create PROVIDER_OPENCODE_ZEN_SMOKE.md.",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(queued);
    assert.equal(queued.action.type, "queued-run");
    assert.equal(queued.run?.workflowTemplateId, "coding-implementation");
    const runtimeEvents = service.listConversationRuntimeEventsAfterCursor(conversation.session.id).map((entry) => entry.event);
    assert.ok(runtimeEvents.some((event) =>
      event.kind === "coordinator.tool_plan.completed" &&
      event.summary.includes("deterministic inspection fallback")
    ));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator queues explicit execution request when action-plan repair is non-json", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: request.promptKind === "coordinator-tool-plan"
            ? JSON.stringify({ toolCalls: [] })
            : "\u001b[0m> build · model\n$ ls -la /tmp/not-json"
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Repair fallback",
      origin: "dashboard"
    });
    const queued = await service.handleCoordinatorMessage(conversation.session.id, {
      content:
        "Provider UI smoke test. Use workflowTemplateId coding-implementation for project /tmp/repo. Make one tiny repository change only: create PROVIDER_OPENCODE_ZEN_RECOVERY_SMOKE.md. Run npm test.",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(queued);
    assert.equal(queued.action.type, "queued-run");
    assert.equal(queued.run?.workflowTemplateId, "coding-implementation");
    assert.equal(queued.run?.requestExternalWrite, true);
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id)[0];
    assert.equal(turn.status, "completed");
    assert.deepEqual(turn.validationErrors, []);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator proposes a plan, then confirmation queues a designer coding run", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false
  });

  try {
    const conversation = service.createConversationSession({
      title: "Plan then go",
      origin: "dashboard"
    });
    const plan = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Can we plan a small dashboard summary cleanup before doing it?",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(plan);
    assert.equal(plan.action.type, "plan");
    assert.equal(plan.run, undefined);
    assert.equal(service.listRuns().length, 0);

    const queued = await service.handleCoordinatorMessage(conversation.session.id, {
      content:
        "i think the intent is for me to review the changes before they are implemented. but if we need approval up front than YES you have permission",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(queued);
    assert.equal(queued.action.type, "queued-run");
    assert.equal(queued.run?.workflowTemplateId, "coding-implementation");
    assert.ok(queued.action.intent?.type === "execute-workflow");
    assert.ok(queued.delegationPlan?.tasks.some((task) => task.role === "implementer"));

    assert.ok(await service.runWorkerCycle(queued.run!.id) > 0);
    const completed = service.getRun(queued.run!.id);
    assert.equal(completed.run.status, "completed");
    const sessions = service.listTaskSessions(queued.run!.id);
    assert.ok(sessions.length >= 1);
    assert.ok(sessions.some((session) => session.role === "implementer"));
    assert.ok((await service.listArtifacts(queued.run!.id)).includes("work/implementation.md"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator routes small Aegis UI fixes to the designer coding workflow", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false
  });

  try {
    const conversation = service.createConversationSession({
      title: "Small Aegis UI fix",
      origin: "dashboard"
    });

    const queued = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Fix the Aegis dashboard agent chat overlay styling so model output is not boxed.",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(queued);
    assert.equal(queued.action.type, "queued-run");
    assert.equal(queued.action.intent?.type, "execute-workflow");
    assert.equal(queued.run?.workflowTemplateId, "coding-implementation");
    assert.equal(queued.run?.requestExternalWrite, true);
    assert.ok(queued.delegationPlan?.tasks.some((task) => task.role === "implementer"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator fast-queues exact small file edits without model planning", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(repoPath, { recursive: true });
  await fs.writeFile(path.join(repoPath, "index.html"), "<main>Fixture</main>\n", "utf8");
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        throw new Error(`Direct small file edits should not call ${request.promptKind}.`);
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Fast small file edit",
      origin: "dashboard"
    });
    const queued = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Please make the exact small edit now: add one HTML comment line containing AEGIS_UI_FASTPATH_TEST to index.html in this TestSite project, then verify the marker exists.",
      repoPath
    });

    coordinatorMessageResultSchema.parse(queued);
    assert.equal(queued.action.type, "queued-run");
    assert.equal(queued.action.intent?.type, "execute-small");
    assert.equal(queued.run?.workflowTemplateId, "coding-implementation");
    assert.equal(queued.run?.requestExternalWrite, true);
    assert.equal(service.listCoordinatorTurnTranscripts(conversation.session.id).length, 0);
    const runtimeEvents = service.listConversationRuntimeEventsAfterCursor(conversation.session.id).map((entry) => entry.event);
    assert.equal(runtimeEvents.some((event) => event.kind === "coordinator.repair.started"), false);
    assert.ok(runtimeEvents.some((event) => event.kind === "run.queued" && event.payload.fastPath === "direct-small-work"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator context summary prefers explicit project path in current message", async () => {
  const baseDir = await createTestBaseDir();
  const staleRepoPath = path.join(baseDir, "stale-fixture");
  const explicitRepoPath = path.join(baseDir, "agent-harness");
  const service = await createHarnessService(baseDir, {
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
              summary: "Answered without queueing.",
              rationale: "This test only needs context loading.",
              references: {},
              actions: [
                {
                  type: "answer",
                  summary: "No queued work.",
                  rationale: "No execution is needed.",
                  content: "I can use the explicit project path."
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
      title: "Stale project path",
      origin: "dashboard",
      projectPath: staleRepoPath
    });
    await service.handleCoordinatorMessage(conversation.session.id, {
      content: `Please inspect project ${explicitRepoPath} and tell me if it is ready.`
    });

    const contextEvent = service
      .listConversationRuntimeEventsAfterCursor(conversation.session.id)
      .map((entry) => entry.event)
      .find((event) => event.kind === "coordinator.context.loaded");
    assert.ok(contextEvent);
    assert.ok(contextEvent.summary.includes(explicitRepoPath), contextEvent.summary);
    assert.equal(contextEvent.summary.includes(staleRepoPath), false);
    assert.equal(contextEvent.payload.requestedRepoPath, explicitRepoPath);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator routes scoped pentest requests to the security pentest workflow", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false
  });

  try {
    const conversation = service.createConversationSession({
      title: "Scoped pentest",
      origin: "dashboard"
    });

    const queued = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Run a scoped security assessment for http://127.0.0.1:3000/health. Authorized hosts: 127.0.0.1. Excluded paths: /admin.",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(queued);
    assert.equal(queued.action.type, "queued-run");
    assert.equal(queued.action.intent?.type, "execute-workflow");
    assert.equal(queued.run?.workflowTemplateId, "security-pentest-lite");
    assert.equal(queued.run?.requestExternalWrite, false);
    assert.ok(queued.delegationPlan?.tasks.some((task) => task.role === "api-prober"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator preserves pentest target scope when action request is shortened", async () => {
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
        assert.equal(request.promptKind, "coordinator-action-plan");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Queue scoped pentest.",
            rationale: "The user supplied authorization scope.",
            references: {},
            actions: [
              {
                type: "queue-run",
                summary: "Queue security pentest lite workflow.",
                rationale: "Use the named security workflow.",
                request: "Queue security pentest lite workflow",
                workflowTemplateId: "security-pentest-lite",
                requestExternalWrite: false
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
      title: "Scoped pentest",
      origin: "dashboard"
    });
    const userMessage = [
      "Explicitly queue workflowTemplateId security-pentest-lite for project /tmp/repo.",
      "Authorized hosts: http://127.0.0.1:4317 only.",
      "Scope: perform read-only security assessment of http://127.0.0.1:4317/health and the dashboard landing page.",
      "Do not authenticate, do not fuzz, do not edit files, and keep the request limit under 5 HTTP requests."
    ].join(" ");

    const queued = await service.handleCoordinatorMessage(conversation.session.id, {
      content: userMessage,
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(queued);
    assert.equal(queued.action.type, "queued-run");
    assert.equal(queued.run?.workflowTemplateId, "security-pentest-lite");
    assert.match(queued.run?.goal ?? "", /http:\/\/127\.0\.0\.1:4317\/health/);
    assert.match(queued.run?.goal ?? "", /Authorized hosts/i);
    assert.match(queued.preRunChecklist?.request ?? "", /request limit under 5/i);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator asks for pentest authorization scope before queueing", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false
  });

  try {
    const conversation = service.createConversationSession({
      title: "Pentest scope",
      origin: "dashboard"
    });

    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Run a security assessment against the app.",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "clarification");
    assert.equal(result.run, undefined);
    assert.match(result.action.intent?.response ?? "", /authorized hosts/i);
    assert.equal(service.listRuns().length, 0);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator pre-run checklist suppresses external-write approvals for local-only research", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false
  });

  try {
    const conversation = service.createConversationSession({
      title: "Local research",
      origin: "dashboard"
    });
    const checklist = await service.createPreRunChecklist(conversation.session.id, {
      content: "Explicitly queue workflowTemplateId research-memo. Use only local project files as sources and do not edit files.",
      workflowTemplateId: "research-memo",
      repoPath: path.join(baseDir, "repo"),
      requestExternalWrite: false
    });

    assert.equal(checklist.approvalExpectations.length, 0);
    assert.match(checklist.summary, /0 approval checkpoint/);
    assert.equal(checklist.checklistItems.find((item) => item.id === "approvals")?.status, "ready");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("live coordinator intent can semantically accept a pending plan without keyword confirmation", async () => {
  const baseDir = await createTestBaseDir();
  let callCount = 0;
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        assert.equal(request.promptKind, "coordinator-tool-plan");
        callCount += 1;
        const actionPlan =
          callCount === 1
            ? {
                version: "1.0",
                summary: "Proposed a focused coding route.",
                rationale: "The user asked to discuss the route before starting.",
                references: {},
                actions: [
                  {
                    type: "answer",
                    summary: "Propose the route without starting.",
                    rationale: "The user asked to talk through the route before execution.",
                    content: "I can route this to one coding specialist and keep repo writes behind the approval checkpoint."
                  }
                ],
                risk: {
                  requiresApproval: false
                }
              }
            : {
                version: "1.0",
                summary: "Accepted the pending route.",
                rationale: "The user accepted the pending route semantically without using a command keyword.",
                references: {},
                actions: [
                  {
                    type: "answer",
                    summary: "Tell the user the route is starting.",
                    rationale: "The user should see that the coordinator understood the semantic confirmation.",
                    content: "Starting the focused coding specialist."
                  },
                  {
                    type: "queue-run",
                    summary: "Queue the previously discussed focused route.",
                    rationale: "The user accepted the route described in the prior coordinator answer.",
                    request: "Small dashboard fix from the previously discussed route.",
                    workflowTemplateId: "single-agent-coding",
                    repoPath: path.join(baseDir, "repo"),
                    requestExternalWrite: true
                  }
                ],
                risk: {
                  requiresApproval: false
                }
              };
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            toolCalls: [],
            actionPlan
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Semantic confirmation",
      origin: "dashboard"
    });
    const plan = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Let's talk through a small dashboard fix before starting.",
      repoPath: path.join(baseDir, "repo")
    });
    assert.equal(plan.action.type, "chat");
    assert.equal(plan.run, undefined);

    const queued = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "that works, continue with the route you described",
      repoPath: path.join(baseDir, "repo")
    });

    assert.equal(queued.action.type, "queued-run");
    assert.equal(queued.run?.workflowTemplateId, "coding-implementation");
    assert.ok(
      queued.conversation.events.some(
        (event) => event.source === "coordinator" && event.type === "run-link" && event.content.includes("Starting the focused coding specialist.")
      )
    );
    assert.equal(callCount, 2);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator repairs unbacked approval answers into queued work", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  const userRequest = [
    "in the Aegis dashboard conversation when an approval is processed the conversation view should remove the messaging around approval needed and switch to an applied/approved styled message.",
    "Below is a sample needs approval messaging that should be replaced with a simple Approved messaging with just the relevant details like 3 files approved, timestamp, approved by xx.",
    "",
    "I prepared the repo changes and need your approval before I write them into the repository.",
    "",
    "Files pending approval:",
    "src/api/shell-html.ts (modify)",
    "src/api/shell-js.ts (modify)",
    "src/orchestrator/service.ts (modify)",
    "Patch: work/proposed-diff.patch"
  ].join("\n");
  const promptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        promptKinds.push(request.promptKind);
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [],
              actionPlan: {
                version: "1.0",
                summary: "Ask for approval before writing the prepared dashboard patch.",
                rationale: "The pasted sample includes approval language.",
                references: {},
                actions: [
                  {
                    type: "answer",
                    summary: "Request approval for the prepared patch.",
                    rationale: "The model treated pasted sample text as a live approval.",
                    content:
                      "Please approve the prepared patch bundle before I write to the repository. Scope: src/api/shell-html.ts, src/api/shell-js.ts, and src/orchestrator/service.ts."
                  }
                ],
                risk: {
                  requiresApproval: false
                }
              }
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan-validation-repair");
        assert.match(request.userPrompt, /Plan asks for approval without a real pending approval checkpoint/);
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Queue the requested dashboard approval-message change.",
            rationale: "The user asked for a new UI behavior change and the pasted approval text is sample copy.",
            references: {},
            actions: [
              {
                type: "answer",
                summary: "Tell the user the change is starting.",
                rationale: "The coordinator should acknowledge the actual request.",
                content: "I’m starting the dashboard approval-message change as a coding run."
              },
              {
                type: "queue-run",
                summary: "Queue the dashboard approval-message update.",
                rationale: "Specialist coding work should produce the patch bundle and normal approval checkpoint later.",
                request: userRequest,
                workflowTemplateId: "single-agent-coding",
                repoPath,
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
      title: "Approval message update",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: userRequest,
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "coding-implementation");
    assert.equal(result.run?.goal, userRequest);
    assert.deepEqual(promptKinds, ["coordinator-tool-plan", "coordinator-action-plan-validation-repair"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator repairs approval-only answer for explicit workflow file creation", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(repoPath, { recursive: true });
  await fs.writeFile(path.join(repoPath, "package.json"), JSON.stringify({ scripts: { test: "node --test" } }, null, 2), "utf8");
  const userRequest = `Use workflowTemplateId coding-implementation for project ${repoPath}. Create PROVIDER_OPENCODE_ZEN_ISOLATED_SMOKE.md with one sentence. Run npm test.`;
  const promptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        promptKinds.push(request.promptKind);
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [],
              actionPlan: {
                version: "1.0",
                summary: "Create PROVIDER_OPENCODE_ZEN_ISOLATED_SMOKE.md.",
                rationale: "Need user approval before creating PROVIDER_OPENCODE_ZEN_ISOLATED_SMOKE.md as this is a repo edit.",
                references: {},
                actions: [
                  {
                    type: "answer",
                    summary: "Create isolated worktree routing documentation file.",
                    rationale: "Need user approval before creating PROVIDER_OPENCODE_ZEN_ISOLATED_SMOKE.md.",
                    content: "I need a real pending approval checkpoint before I can present or decide an approval."
                  }
                ],
                risk: {
                  requiresApproval: false,
                  policyClasses: []
                }
              }
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan-validation-repair");
        assert.match(request.userPrompt, /Plan asks for approval without a real pending approval checkpoint/);
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Queue the explicit file creation workflow.",
            rationale: "The user asked for executable workflow work; the workflow will create the approval checkpoint later.",
            references: {},
            actions: [
              {
                type: "queue-run",
                summary: "Queue isolated smoke file creation.",
                rationale: "Specialist coding work should produce the patch bundle and normal approval checkpoint.",
                request: userRequest,
                workflowTemplateId: "coding-implementation",
                repoPath,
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
    const conversation = service.createConversationSession({
      title: "OpenCode isolated smoke",
      origin: "dashboard",
      projectPath: repoPath
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: userRequest,
      repoPath,
      createRun: true,
      workflowTemplateId: "coding-implementation",
      worker: { provider: "opencode-zen", model: "opencode/north-mini-code-free" },
      permissionOverride: "auto"
    });

    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "coding-implementation");
    assert.equal(result.run?.workerProvider, "opencode-zen");
    assert.deepEqual(promptKinds, ["coordinator-tool-plan", "coordinator-action-plan-validation-repair"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator defaults focused queue-run actions to designer coding", async () => {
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
              summary: "Queue a focused dashboard fix.",
              rationale: "The user asked for one focused UI/code change.",
              references: {},
              actions: [
                {
                  type: "queue-run",
                  summary: "Queue the focused dashboard rendering fix.",
                  rationale: "This does not need the full multi-agent coding workflow.",
                  request: "Update the dashboard conversation approval rendering."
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
      title: "Focused dashboard fix",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Update the dashboard conversation approval rendering.",
      repoPath: path.join(baseDir, "repo")
    });

    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "coding-implementation");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator preserves embedded workflow template on queue-run request text", async () => {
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
              summary: "Queue the implementation pass.",
              rationale: "The prior run was analysis-only, so the next run must write code.",
              references: {},
              actions: [
                {
                  type: "queue-run",
                  summary: "Queue iOS prototype implementation.",
                  rationale: "The request text carries the workflow template selected by the coordinator.",
                  request:
                    "Workflow template: single-agent-coding. Target repo path: " +
                    repoPath +
                    ". Title: Implement iOS launch and onboarding prototype.\n\n" +
                    "Use the completed analysis artifacts as implementation guidance. Build the first working iOS-only native prototype under apps/ios.\n\n" +
                    "Verification: inspect changed files for scope and run available generation/build checks if tooling permits."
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
      title: "Implementation handoff",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Continue the handoff by queueing the actual iOS prototype implementation.",
      repoPath
    });

    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "single-agent-coding");
    assert.ok(result.delegationPlan?.tasks.some((task) => task.role === "coding-agent"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator deterministically bypasses durable plans for narrow direct coding requests", async () => {
  const baseDir = await createTestBaseDir();
  const promptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        promptKinds.push(request.promptKind);
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [],
              actionPlan: {
                version: "1.0",
                summary: "Create a durable plan for a narrow dashboard fix.",
                rationale: "This intentionally over-plans a focused UI request.",
                references: {},
                actions: [
                  {
                    type: "coordinator-plan-create",
                    summary: "Create durable plan.",
                    rationale: "The model incorrectly chooses durable planning for narrow direct work.",
                    title: "Dashboard Badge Fix",
                    goal: "Fix the dashboard badge spacing.",
                    planSummary: "Adjust one dashboard badge rendering issue.",
                    status: "ready",
                    steps: [
                      {
                        id: "badge-spacing",
                        title: "Fix badge spacing",
                        objective: "Patch the dashboard badge spacing.",
                        status: "pending",
                        filesAllowed: ["src/api/shell-css-fragments/chat-runs.ts"],
                        instructions: "Make the smallest CSS adjustment.",
                        definitionOfDone: ["Badge spacing is fixed."],
                        verification: ["Run focused dashboard tests."],
                        expectedArtifacts: ["work/result.md"],
                        dependencies: []
                      }
                    ],
                    assumptions: [],
                    risks: [],
                    references: {}
                  }
                ],
                risk: {
                  requiresApproval: false
                }
              }
            })
          };
        }
        if (request.promptKind === "coordinator-action-plan-validation-repair") {
          throw new Error("Narrow direct coding requests should bypass model repair.");
        }
        throw new Error(`Unexpected prompt kind: ${request.promptKind}`);
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Direct work guardrail",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Fix the dashboard badge spacing.",
      repoPath: path.join(baseDir, "repo")
    });

    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "coding-implementation");
    assert.equal(service.listCoordinatorPlans(conversation.session.id).length, 0);
    assert.deepEqual(promptKinds, ["coordinator-tool-plan"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator drops stale passive artifact references before queueing direct work", async () => {
  const baseDir = await createTestBaseDir();
  const promptKinds: string[] = [];
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(repoPath, { recursive: true });
  await fs.writeFile(path.join(repoPath, "index.html"), "<main>Fixture</main>\n", "utf8");
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        promptKinds.push(request.promptKind);
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [],
              actionPlan: {
                version: "1.0",
                summary: "Queue a small HTML edit.",
                rationale: "The request is direct, but the model included a stale passive artifact reference.",
                references: {
                  artifactPaths: ["work/missing-stale-evidence.md"]
                },
                actions: [
                  {
                    type: "queue-run",
                    summary: "Queue single-agent coding.",
                    rationale: "One coding agent is enough for the one-line HTML comment.",
                    request: "Add one HTML comment line containing AEGIS_UI_VALIDATION_20260702 to index.html, then verify the marker exists.",
                    workflowTemplateId: "single-agent-coding",
                    repoPath,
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
        if (request.promptKind === "coordinator-action-plan-validation-repair") {
          throw new Error("Stale passive references should be stripped before model repair.");
        }
        throw new Error(`Unexpected prompt kind: ${request.promptKind}`);
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Direct HTML edit",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Update index.html with the requested validation token and verify it exists.",
      repoPath
    });

    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "coding-implementation");
    assert.deepEqual(promptKinds, ["coordinator-tool-plan"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator creates durable plans for broad deep code changes", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(path.join(repoPath, "src/workflows"), { recursive: true });
  await fs.mkdir(path.join(repoPath, "src/orchestrator"), { recursive: true });
  await fs.mkdir(path.join(repoPath, "tests"), { recursive: true });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Aegis Fixture\n\nWorkflow runtime planning fixture.\n", "utf8");
  await fs.writeFile(path.join(repoPath, "src/workflows/index.ts"), "export const workflows = [];\n", "utf8");
  await fs.writeFile(path.join(repoPath, "src/orchestrator/service.ts"), "export const coordinator = {};\n", "utf8");
  await fs.writeFile(path.join(repoPath, "tests/workflows.test.ts"), "export {};\n", "utf8");
  const userRequest = [
    "Create a broad and deep implementation plan for replacing embedded coding workflows with designer-backed project workflows.",
    "Cover coordinator context handoff, task-card delegation, repair loops, agent communication, runtime execution, browser QA, verifier behavior, rollout safety, and tests.",
    "Do not start agents yet; I want the durable plan and task cards first."
  ].join(" ");
  const promptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        promptKinds.push(request.promptKind);
        if (request.promptKind === "coordinator-tool-plan") {
          assert.match(request.userPrompt, /broad and deep implementation plan/i);
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [
                {
                  id: "tool_call_project",
                  name: "workspace.inspectProject",
                  kind: "read",
                  arguments: { repoPath, maxFiles: 40 },
                  reason: "Ground the broad workflow plan in the current project structure."
                },
                {
                  id: "tool_call_files",
                  name: "workspace.listFiles",
                  kind: "read",
                  arguments: { repoPath, maxFiles: 80 },
                  reason: "Find workflow, orchestrator, and test surfaces before creating task cards."
                },
                {
                  id: "tool_call_plans",
                  name: "conversation.plans",
                  kind: "read",
                  arguments: {},
                  reason: "Avoid duplicating an existing durable plan."
                }
              ]
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        assert.match(request.userPrompt, /workspace\.inspectProject/);
        assert.match(request.userPrompt, /workspace\.listFiles/);
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Create a broad project-workflow migration plan.",
            rationale: "The request is broad, deep, and explicitly asks for durable task cards before agents start.",
            references: {},
            actions: [
              {
                type: "coordinator-plan-create",
                summary: "Create project workflow migration plan.",
                rationale: "Broad/deep implementation work should be captured as a durable coordinator plan before delegation.",
                title: "Designer-backed project workflow migration",
                goal: "Replace embedded coding workflows with designer-backed project workflows while preserving coordinator context, repair loops, verifier gates, and QA evidence.",
                planSummary: "Sequence project workflow runtime parity through context contracts, task-card delegation, runtime execution, QA/verifier hardening, and rollout validation.",
                status: "ready",
                steps: [
                  {
                    id: "context-contract",
                    title: "Define coordinator and agent context contract",
                    objective: "Specify how project context, conversation history, run state, artifacts, and peer-agent reports flow into designer-backed project workflows.",
                    status: "pending",
                    role: "planner",
                    filesAllowed: ["src/orchestrator/service.ts", "src/shared/types.ts", "src/shared/contracts.ts"],
                    instructions: "Design the context packet and handoff contract before runtime changes.",
                    definitionOfDone: ["Context fields are explicit.", "Coordinator report-back requirements are defined."],
                    verification: ["npm run build", "npm test -- --test-name-pattern coordinator"],
                    expectedArtifacts: ["docs/context-contract.md"],
                    dependencies: []
                  },
                  {
                    id: "workflow-runtime",
                    title: "Implement designer-backed project workflow execution",
                    objective: "Run saved project workflow graphs from coordinator-triggered project work while preserving workspace permissions and approval gates.",
                    status: "pending",
                    role: "implementer",
                    filesAllowed: ["src/orchestrator/service.ts", "src/workflows/index.ts", "src/workflows/coding-stage-executor.ts"],
                    instructions: "Bridge project workflow templates into the coordinator runtime without bypassing repo-write validation.",
                    definitionOfDone: ["Coordinator can launch project workflows.", "Embedded workflow behavior has parity tests."],
                    verification: ["npm run build", "npm test -- --test-name-pattern project workflow"],
                    expectedArtifacts: ["work/runtime-bridge.md", "work/proposed-edits.json"],
                    dependencies: ["context-contract"]
                  },
                  {
                    id: "agent-team-handoffs",
                    title: "Harden agent team communication",
                    objective: "Ensure agents can report to the coordinator and hand off work through durable artifacts, task cards, and repair guidance.",
                    status: "pending",
                    role: "implementer",
                    filesAllowed: ["src/workflows/coding-stage-executor.ts", "src/workflows/single-agent-stage-executor.ts", "tests/coding-stage-executor.test.ts", "tests/task-session-service.test.ts"],
                    instructions: "Add task-card and artifact contracts for agent-to-agent and agent-to-coordinator communication.",
                    definitionOfDone: ["Repair loops keep upstream context.", "Coordinator receives useful reports instead of generic completion strings."],
                    verification: ["npm test -- --test-name-pattern task-card", "npm test -- --test-name-pattern repair"],
                    expectedArtifacts: ["work/handoff-contract.md"],
                    dependencies: ["workflow-runtime"]
                  },
                  {
                    id: "qa-verifier-rollout",
                    title: "Validate QA, verifier, and rollout behavior",
                    objective: "Prove Browser QA, Code Security QA, verifier branches, false-completion guards, and rollback behavior in TestSite and Phigure.",
                    status: "pending",
                    role: "verifier",
                    filesAllowed: ["tests/agent-workflows.test.ts", "docs/operations/project-workflow-runtime-test-matrix.md"],
                    instructions: "Expand the matrix and automated coverage for broad workflow migration before flipping runtime defaults.",
                    definitionOfDone: ["S1-S9 matrix is green.", "Broad planning test covers durable plan creation before delegation."],
                    verification: ["npm run build", "npm test"],
                    expectedArtifacts: ["docs/operations/project-workflow-runtime-test-matrix.md"],
                    dependencies: ["agent-team-handoffs"]
                  }
                ],
                assumptions: ["Project workflows remain editable in the designer.", "Repo writes stay approval-gated."],
                risks: ["Runtime parity can drift if selected project workflow behavior is not tested continuously.", "Broad migration can overrun unless task cards stay dependency-ordered."],
                references: {}
              },
              {
                type: "answer",
                summary: "Report durable plan creation.",
                rationale: "The user asked for planning only.",
                content: "I created the durable project workflow migration plan and did not start agents yet."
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
      title: "Broad workflow planning",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: userRequest,
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "plan");
    assert.equal(result.run, undefined);
    assert.equal(service.listRuns().length, 0);
    assert.deepEqual(promptKinds, ["coordinator-tool-plan", "coordinator-action-plan"]);
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id).at(-1);
    assert.deepEqual(turn?.toolCalls.map((call) => call.name), ["workspace.inspectProject", "workspace.listFiles", "conversation.plans"]);
    assert.deepEqual(turn?.executedActionIds, ["coordinator-plan-create:1", "answer:2"]);

    const plans = service.listCoordinatorPlans(conversation.session.id);
    assert.equal(plans.length, 1);
    assert.equal(plans[0].status, "ready");
    assert.equal(plans[0].steps.length, 4);
    assert.deepEqual(plans[0].steps.map((step) => step.id), ["context-contract", "workflow-runtime", "agent-team-handoffs", "qa-verifier-rollout"]);
    assert.deepEqual(plans[0].steps.map((step) => step.dependencies), [[], ["context-contract"], ["workflow-runtime"], ["agent-team-handoffs"]]);
    assert.deepEqual(plans[0].steps.map((step) => step.role), ["planner", "implementer", "implementer", "verifier"]);
    assert.ok(plans[0].steps.every((step) => step.filesAllowed.length > 0));
    assert.ok(plans[0].steps.every((step) => step.definitionOfDone.length > 0));
    assert.ok(plans[0].steps.every((step) => step.verification.length > 0));
    assert.match(plans[0].goal, /designer-backed project workflows/i);
    assert.equal(result.conversation.events.some((event) => event.source === "coordinator" && event.type === "run-link"), false);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator repairs write-risk answer-only plans into queued work", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  const promptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        promptKinds.push(request.promptKind);
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [],
              actionPlan: {
                version: "1.0",
                summary: "Update dashboard approval rendering.",
                rationale: "The user asked for a dashboard UI/content change.",
                references: {},
                actions: [
                  {
                    type: "answer",
                    summary: "Internal implementation instruction.",
                    rationale: "The model incorrectly answered with instructions to itself.",
                    content:
                      "Inspect the dashboard conversation rendering path, identify where approval-needed content is emitted, and update the approved state so it renders a compact approved/applied message."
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
        assert.equal(request.promptKind, "coordinator-action-plan-validation-repair");
        assert.match(request.userPrompt, /declares write or approval-gated risk but only contains conversational actions/);
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Queue the focused dashboard approval-rendering change.",
            rationale: "The user asked for work to be done, not just a plan.",
            references: {},
            actions: [
              {
                type: "queue-run",
                summary: "Queue focused dashboard approval-rendering work.",
                rationale: "The coding agent should implement and verify the dashboard change.",
                request: "Update the dashboard conversation approval rendering.",
                workflowTemplateId: "single-agent-coding",
                repoPath,
                requestExternalWrite: true
              }
            ],
            risk: {
              requiresApproval: false,
              policyClasses: ["write-to-workspace"]
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Focused dashboard approval rendering",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Update the dashboard conversation approval rendering.",
      repoPath
    });

    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "coding-implementation");
    assert.deepEqual(promptKinds, ["coordinator-tool-plan", "coordinator-action-plan-validation-repair"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator drops stale conversation event references before queueing work", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  const promptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        promptKinds.push(request.promptKind);
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [],
              actionPlan: {
                version: "1.0",
                summary: "Queue the dashboard approval rendering fix.",
                rationale: "The user asked for a focused dashboard UI/code change.",
                references: {
                  conversationEventIds: ["cevt_70c64a5f-62e6-4860-8a16-4574607d9d"]
                },
                actions: [
                  {
                    type: "queue-run",
                    summary: "Queue focused dashboard approval-rendering work.",
                    rationale: "The coding agent should implement and verify the dashboard change.",
                    references: {
                      conversationEventIds: ["cevt_70c64a5f-62e6-4860-8a16-457460802s?"]
                    },
                    request: "Update the dashboard conversation approval rendering.",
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
        throw new Error("Stale passive conversation event references should be stripped before model repair.");
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Focused dashboard approval rendering",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Update the dashboard conversation approval rendering.",
      repoPath
    });

    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "coding-implementation");
    assert.deepEqual(promptKinds, ["coordinator-tool-plan"]);
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.equal(turns.length, 1);
    assert.equal(turns[0].status, "completed");
    assert.deepEqual(turns[0].validationErrors, []);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
