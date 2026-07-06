import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { createHarnessService } from "../src/orchestrator";
import {
  createCodingEditGateway,
  createSingleFileCodingEditGateway,
  createTestBaseDir,
  humanReviewedApproval,
  waitFor
} from "../test-helpers/coordinator-fixtures";

test("coordinator chat receives approval and completion handoffs for repo writes", async () => {
  const baseDir = await createTestBaseDir();
  const repoFile = path.join(baseDir, "repo", "README.md");
  await fs.writeFile(repoFile, "# Original\n", "utf8");
  const codingGateway = createCodingEditGateway("# Updated Through Coordinator\n");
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
                summary: "Run the coordinator-reviewed coding workflow.",
                rationale: "The user asked to update code through coordinator-reviewed patch application.",
                references: {},
                actions: [
                  {
                    type: "answer",
                    summary: "Tell the user the repo-write path is starting.",
                    rationale: "The user should know the coordinator will keep repo writes behind approval.",
                    content: "I will prepare and verify the repo patch, then apply it if the coordinator review checks out."
                  },
                  {
                    type: "queue-run",
                    summary: "Queue coding workflow.",
                    rationale: "This request should use the coordinator-reviewed coding workflow.",
                    request: "Update README.md through the coding workflow and ask before writing to the repo.",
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

        return codingGateway.generate(request);
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Repo write handoff",
      origin: "dashboard"
    });
    const queued = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Update README.md through the coding workflow and ask before writing to the repo.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    assert.equal(queued.action.type, "queued-run");
    assert.equal(queued.run?.status, "queued");
    assert.equal(queued.run?.requestExternalWrite, true);

    assert.ok(await service.runWorkerCycle(queued.run!.id));
    const waitingForApproval = service.getRun(queued.run!.id);
    assert.equal(waitingForApproval.run.status, "waiting_for_approval");
    const repoWriteApproval = waitingForApproval.approvals.find((approval) => approval.actionType === "repo-write");
    assert.equal(repoWriteApproval?.status, "pending");

    await service.approveCheckpoint(repoWriteApproval!.id, humanReviewedApproval("Approved exact patch bundle."));
    assert.ok(await service.runWorkerCycle(queued.run!.id) > 0);
    const completed = service.getRun(queued.run!.id);
    assert.equal(completed.run.status, "completed");
    assert.match(await fs.readFile(repoFile, "utf8"), /Updated Through Coordinator/);
    const approvedRepoWrite = completed.approvals.find((approval) => approval.id === repoWriteApproval!.id);
    assert.equal(approvedRepoWrite?.status, "approved");
    assert.match(approvedRepoWrite?.reviewerDecision ?? "", /actor=human/);
    assert.equal(completed.approvals.some((approval) => approval.status === "pending"), false);

    const completionConversation = service.getConversationSession(conversation.session.id);
    const completionHandoff = completionConversation.events.find(
      (event) => event.source === "coordinator" && event.metadata.action === "coordinator-handoff" && event.metadata.handoffKind === "completed"
    );
    assert.ok(completionHandoff);
    assert.match(completionHandoff.content, /^Applied: 1 file - approved by user at /i);
    assert.doesNotMatch(completionHandoff.content, /Updated files in the repo/i);
    assert.doesNotMatch(completionHandoff.content, /README\.md/i);
    assert.doesNotMatch(completionHandoff.content, /final\/summary\.md/i);
    assert.equal(completionHandoff.metadata.contentFormat, undefined);
    assert.equal(completionHandoff.metadata.approvedBy, "user");
    assert.equal(completionHandoff.metadata.approvalState, "applied");
    assert.equal(completionHandoff.metadata.restartRecommended, false);
    assert.deepEqual(completionHandoff.metadata.restartRelevantFiles, []);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator completion handoff recommends restart for dashboard runtime source changes", async () => {
  const baseDir = await createTestBaseDir();
  const changedPath = "src/api/shell-js.ts";
  await fs.mkdir(path.join(baseDir, "repo", "src", "api"), { recursive: true });
  await fs.writeFile(path.join(baseDir, "repo", changedPath), "export const SHELL_JS = `console.log('old');`;\n", "utf8");
  const codingGateway = createSingleFileCodingEditGateway(changedPath, "export const SHELL_JS = `console.log('new');`;\n");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: codingGateway
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Update dashboard runtime source.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });
    const conversation = service.createConversationSession({
      title: "Runtime restart handoff",
      origin: "dashboard",
      activeRunId: created.run.id
    });

    assert.equal(created.run.status, "waiting_for_approval");
    const repoWriteApproval = created.approvals.find((approval) => approval.actionType === "repo-write");
    assert.ok(repoWriteApproval);

    const completed = await service.approveCheckpoint(repoWriteApproval.id, humanReviewedApproval("Approved dashboard source patch."));
    assert.equal(completed.run.status, "completed");
    const completionConversation = service.getConversationSession(conversation.session.id);
    const completionHandoff = completionConversation.events.find(
      (event) => event.source === "coordinator" && event.metadata.action === "coordinator-handoff" && event.metadata.handoffKind === "completed"
    );
    assert.ok(completionHandoff);
    assert.match(completionHandoff.content, /Restart recommended: rebuild and restart the dashboard service/i);
    assert.equal(completionHandoff.metadata.restartRecommended, true);
    assert.deepEqual(completionHandoff.metadata.restartRelevantFiles, [changedPath]);
    assert.deepEqual(completionHandoff.metadata.restartCommands, ["npm run build", "restart the :4399 service", "refresh the browser"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("agent handoff continuation keeps agent report freeform and wakes coordinator inspection", async () => {
  const baseDir = await createTestBaseDir();
  const promptKinds: string[] = [];
  let handoffRunId = "";
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        promptKinds.push(request.promptKind);
        if (request.promptKind === "single-agent-work") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-agent",
            text: JSON.stringify({
              summary: "Freeform audit complete.",
              responseMarkdown: "## Audit notes\n\nThe agent inspected the repo and left freeform findings.",
              findings: ["README exists."],
              nextActions: ["Coordinator should decide the next planning question."]
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        assert.match(request.userPrompt, /agent report is intentionally freeform/i);
        assert.match(request.userPrompt, /Freeform agent handoff\/report/i);
        assert.match(request.userPrompt, /runs\.getWorkspace/i);
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Inspect the agent result and continue planning.",
            rationale: "The coordinator must consume the agent output before moving on.",
            references: {
              runIds: [handoffRunId]
            },
            actions: [
              {
                type: "answer",
                summary: "Report coordinator inspection.",
                rationale: "The user should see that the coordinator consumed the freeform handoff.",
                content: "I inspected the agent's freeform report in work/result.md. The result is ready for the next planning decision."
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
    const created = await service.createQueuedCoordinatorRun({
      request: "Inspect the repo and report findings for the coordinator.",
      workflowTemplateId: "single-agent-analysis",
      repoPath: path.join(baseDir, "repo"),
      requestExternalWrite: false
    });
    handoffRunId = created.run.id;
    const conversation = service.createConversationSession({
      title: "Agent handoff",
      origin: "dashboard",
      activeRunId: created.run.id
    });
    service.appendConversationEvent(conversation.session.id, {
      source: "coordinator",
      type: "run-link",
      content: "Starting the analysis agent.",
      runId: created.run.id,
      metadata: {
        action: "model-backed-coordinator"
      }
    });

    const completed = await waitFor(
      async () => {
        await service.runWorkerCycle(created.run.id);
        return service.getRun(created.run.id);
      },
      (details) => details.run.status === "completed" || details.run.status === "failed"
    );

    assert.equal(completed.run.status, "completed");
    assert.deepEqual(promptKinds, ["single-agent-work", "coordinator-action-plan"]);
    const updated = service.getConversationSession(conversation.session.id);
    const start = updated.events.find((event) => event.metadata.action === "coordinator-handoff-continuation-start");
    assert.ok(start);
    assert.match(start.content, /finished its work/i);
    assert.match(start.content, /freeform report and artifacts/i);
    assert.equal(updated.events.some((event) => event.metadata.action === "coordinator-handoff"), false);
    const final = updated.events.at(-1);
    assert.match(final?.content ?? "", /inspected the agent's freeform report/i);
    assert.match(final?.content ?? "", /artifact:work\/result\.md/);
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id).at(-1);
    assert.equal(turn?.status, "completed");
    assert.deepEqual(turn?.toolCalls.map((call) => call.name), ["runs.getWorkspace"]);
    assert.ok(turn?.actionPlan?.references.artifactPaths?.includes("final/summary.md"));
    assert.ok(turn?.actionPlan?.references.artifactPaths?.includes("work/result.md"));

    const second = await service.createQueuedCoordinatorRun({
      request: "Run one more read-only analysis pass after the first result.",
      workflowTemplateId: "single-agent-analysis",
      repoPath: path.join(baseDir, "repo"),
      requestExternalWrite: false
    });
    handoffRunId = second.run.id;
    service.appendConversationEvent(conversation.session.id, {
      source: "coordinator",
      type: "run-link",
      content: "Starting another analysis agent.",
      runId: second.run.id,
      metadata: {
        action: "model-backed-coordinator"
      }
    });
    const secondCompleted = await waitFor(
      async () => {
        await service.runWorkerCycle(second.run.id);
        return service.getRun(second.run.id);
      },
      (details) => details.run.status === "completed" || details.run.status === "failed"
    );

    assert.equal(secondCompleted.run.status, "completed");
    const afterSecond = service.getConversationSession(conversation.session.id);
    const starts = afterSecond.events.filter((event) => event.metadata.action === "coordinator-handoff-continuation-start");
    assert.equal(starts.length, 2);
    assert.ok(starts.some((event) => event.runId === created.run.id));
    assert.ok(starts.some((event) => event.runId === second.run.id));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("agent handoff continuation inherits auto-approval for replacement repo-write runs", async () => {
  const baseDir = await createTestBaseDir();
  await fs.writeFile(path.join(baseDir, "repo", "README.md"), "# Fixture\n", "utf8");
  let handoffRunId = "";
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "single-agent-work") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-agent",
            text: JSON.stringify({
              summary: "Analysis-only run completed.",
              responseMarkdown: "README marker is absent; a writable replacement run is needed.",
              findings: ["README exists."],
              nextActions: ["Queue writable README edit."]
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        assert.match(request.userPrompt, /runs\.getWorkspace/i);
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Queue writable replacement run.",
            rationale: "The completed handoff shows the requested edit still needs a writable run.",
            references: {
              runIds: [handoffRunId]
            },
            actions: [
              {
                type: "queue-run",
                summary: "Queue README marker edit.",
                rationale: "The follow-up run must perform a scoped repo write.",
                request: "Run single-agent-coding and modify README.md by adding one QA marker line, then verify.",
                workflowTemplateId: "single-agent-coding",
                requestExternalWrite: true
              }
            ],
            risk: {
              requiresApproval: false,
              policyClasses: ["repo-write-requires-approval"]
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Auto approval handoff",
      origin: "dashboard",
      projectPath: path.join(baseDir, "repo")
    });
    service.appendConversationEvent(conversation.session.id, {
      source: "user",
      type: "message",
      content: "Use Auto-Approval for the writable follow-up if the coordinator inspection accepts the patch.",
      metadata: {
        coordinatorRuntime: true,
        permissionOverride: "auto"
      }
    });
    const created = await service.createQueuedCoordinatorRun({
      request: "Inspect README and report whether a writable follow-up is needed.",
      workflowTemplateId: "single-agent-analysis",
      repoPath: path.join(baseDir, "repo"),
      requestExternalWrite: false
    });
    handoffRunId = created.run.id;
    service.appendConversationEvent(conversation.session.id, {
      source: "coordinator",
      type: "run-link",
      content: "Starting analysis-only handoff run.",
      runId: created.run.id,
      metadata: {
        action: "model-backed-coordinator"
      }
    });

    await waitFor(
      async () => {
        await service.runWorkerCycle(created.run.id);
        return service.getConversationSession(conversation.session.id);
      },
      (details) =>
        details.events.some(
          (event) => event.metadata.action === "model-backed-coordinator" && event.runId && event.runId !== created.run.id
        )
    );

    const updated = service.getConversationSession(conversation.session.id);
    const replacementEvent = updated.events.find(
      (event) => event.metadata.action === "model-backed-coordinator" && event.runId && event.runId !== created.run.id
    );
    assert.ok(replacementEvent?.runId);
    const trustPolicy = JSON.parse((await service.readArtifact(replacementEvent.runId, "policy/trusted-repo-write.json")).content) as {
      autoApplyRepoWrite?: boolean;
      metadata?: {
        permissionOverride?: string;
        trustedRepoWrite?: { autoApplyRepoWrite?: boolean; projectPath?: string };
      };
    };
    assert.equal(trustPolicy.autoApplyRepoWrite, true);
    assert.equal(trustPolicy.metadata?.permissionOverride, "auto");
    assert.equal(trustPolicy.metadata?.trustedRepoWrite?.autoApplyRepoWrite, true);
    assert.equal(trustPolicy.metadata?.trustedRepoWrite?.projectPath, path.join(baseDir, "repo"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("agent handoff continuation repairs plain planning choices into interview UI", async () => {
  const baseDir = await createTestBaseDir();
  const promptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        promptKinds.push(request.promptKind);
        if (request.promptKind === "single-agent-work") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-agent",
            text: JSON.stringify({
              summary: "Audit complete.",
              responseMarkdown: "The audit recommends asking one architecture question next.",
              findings: [],
              nextActions: ["Ask architecture direction."]
            })
          };
        }
        if (request.promptKind === "coordinator-action-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Ask architecture choice.",
              rationale: "The next planning step needs one user choice.",
              references: {},
              actions: [
                {
                  type: "answer",
                  summary: "Ask as plain text incorrectly.",
                  rationale: "This deliberately mirrors a bad model response.",
                  content: "Before implementation begins, please choose the architecture direction:\n\nRecommended: KMP shared core - Share domain models and API clients while keeping native SwiftUI and Compose apps.\n\nShared backend only - Keep platform apps separate and share backend services, prompts, and schemas.\n\nNative isolation - Keep iOS and Android mostly independent for platform-specific iteration.\n\nChoose one of the recommended answers above, or write your own answer in the chat box."
                }
              ],
              risk: {
                requiresApproval: false,
                policyClasses: ["read-only"]
              }
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan-validation-repair");
        assert.match(request.systemPrompt, /planning choice questions must use planning-interview/i);
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Ask architecture choice in the interview UI.",
            rationale: "The user needs one structured planning choice.",
            references: {},
            actions: [
              {
                type: "planning-interview",
                summary: "Choose architecture direction.",
                rationale: "Planning choices belong in the interview UI.",
                interview: {
                  title: "Architecture Direction",
                  intro: "Choose the native architecture direction before implementation begins.",
                  questions: [
                    {
                      id: "architecture_direction",
                      header: "Architecture",
                      question: "Which architecture direction should the Phigure_AI monorepo use?",
                      options: [
                        {
                          label: "KMP shared core",
                          description: "Share domain models and API clients while keeping native SwiftUI and Compose apps.",
                          recommended: true
                        },
                        {
                          label: "Shared backend only",
                          description: "Keep platform apps separate and share backend services, prompts, and schemas."
                        },
                        {
                          label: "Native isolation",
                          description: "Keep iOS and Android mostly independent for platform-specific iteration."
                        }
                      ],
                      allowWriteIn: true
                    }
                  ]
                }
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
    const created = await service.createQueuedCoordinatorRun({
      request: "Audit and then ask the first planning question.",
      workflowTemplateId: "single-agent-analysis",
      repoPath: path.join(baseDir, "repo"),
      requestExternalWrite: false
    });
    const conversation = service.createConversationSession({
      title: "Handoff interview",
      origin: "dashboard",
      activeRunId: created.run.id,
      projectKind: "standard",
      projectPath: path.join(baseDir, "repo")
    });
    service.appendConversationEvent(conversation.session.id, {
      source: "coordinator",
      type: "run-link",
      content: "Starting the analysis agent.",
      runId: created.run.id,
      metadata: {
        action: "model-backed-coordinator"
      }
    });

    const completed = await waitFor(
      async () => {
        await service.runWorkerCycle(created.run.id);
        return service.getRun(created.run.id);
      },
      (details) => details.run.status === "completed" || details.run.status === "failed"
    );

    assert.equal(completed.run.status, "completed");
    assert.deepEqual(promptKinds, ["single-agent-work", "coordinator-action-plan", "coordinator-action-plan-validation-repair"]);
    const updated = service.getConversationSession(conversation.session.id);
    const final = updated.events.at(-1);
    assert.equal(final?.metadata.action, "model-backed-coordinator");
    assert.ok(final?.metadata.planningInterview);
    assert.match(final?.content ?? "", /Choose one of the recommended answers/i);
    assert.doesNotMatch(final?.content ?? "", /\n1\.\s+KMP/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator recovery request uses typed model recovery tool after inspecting failed run", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n", "utf8");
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
                  id: "tool_call_1",
                  name: "runs.getWorkspace",
                  kind: "read",
                  arguments: { runId: "placeholder" },
                  reason: "Inspect the failed run before recovery."
                }
              ]
            }).replace("placeholder", request.userPrompt.match(/run_[a-z0-9-]+/)?.[0] ?? "missing")
          };
        }
        if (request.promptKind === "coordinator-action-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Recovery queued.",
              rationale: "The typed recovery tool handled the reroute.",
              actions: [{
                type: "answer",
                summary: "Report recovery.",
                rationale: "The user needs the new run id.",
                content: "Recovery run queued."
              }],
              risk: { requiresApproval: false, policyClasses: ["read-only"] }
            })
          };
        }
        throw new Error("Selected model is at capacity. Please try a different model.");
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Update README.md before a model capacity failure.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: false
    });
    const failed = await waitFor(
      async () => {
        await service.runWorkerCycle(created.run.id);
        return service.getRun(created.run.id);
      },
      (details) => details.run.status === "failed"
    );
    assert.match(failed.summary.lastFailure?.reason ?? "", /model-provider-unavailable/);

    const conversation = service.createConversationSession({
      title: "Recover model failure",
      origin: "dashboard",
      projectKind: "standard",
      projectPath: repoPath
    });
    await service.handleCoordinatorMessage(conversation.session.id, {
      content: `Recover failed run ${failed.run.id} by switching to a different available model and rerunning the same task.`,
      repoPath,
      permissionOverride: "auto"
    });

    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    const turn = turns.at(-1);
    assert.ok(turn);
    assert.ok(turn.toolCalls.some((call) => call.name === "runs.getWorkspace"));
    assert.ok(turn.toolCalls.some((call) => call.name === "runs.recoverModelFailure"));
    const recovery = turn.toolResults.find((result) => result.name === "runs.recoverModelFailure");
    assert.equal(recovery?.status, "completed", JSON.stringify(recovery));
    const recoveryRunId = (recovery?.content as { runId?: string } | undefined)?.runId;
    assert.ok(recoveryRunId);
    const recovered = service.getRun(recoveryRunId);
    assert.equal(recovered.run.status, "queued");
    assert.notEqual(`${recovered.run.workerProvider}:${recovered.run.workerModel}`, `${failed.run.workerProvider}:${failed.run.workerModel}`);
    const trustPolicy = JSON.parse((await service.readArtifact(recoveryRunId, "policy/trusted-repo-write.json")).content) as {
      autoApplyRepoWrite?: boolean;
      metadata?: {
        permissionOverride?: string;
        trustedRepoWrite?: { autoApplyRepoWrite?: boolean; projectPath?: string };
        recovery?: { sourceRunId?: string };
      };
    };
    assert.equal(trustPolicy.autoApplyRepoWrite, true);
    assert.equal(trustPolicy.metadata?.permissionOverride, "auto");
    assert.equal(trustPolicy.metadata?.trustedRepoWrite?.autoApplyRepoWrite, true);
    assert.equal(trustPolicy.metadata?.trustedRepoWrite?.projectPath, repoPath);
    assert.equal(trustPolicy.metadata?.recovery?.sourceRunId, failed.run.id);
    await service.runWorkerCycle(recoveryRunId);
    const attemptedRecovery = service.getRun(recoveryRunId);
    const recoveredTask = attemptedRecovery.tasks.find((task) => task.role === "coding-agent");
    assert.ok(recoveredTask);
    const recoveredTaskProfile = recoveredTask.inputs.agentProfile as { provider?: string; model?: string } | undefined;
    assert.equal(recoveredTaskProfile?.provider, attemptedRecovery.run.workerProvider);
    assert.equal(recoveredTaskProfile?.model, attemptedRecovery.run.workerModel);
    const updated = service.getConversationSession(conversation.session.id);
    assert.ok(updated.events.some((event) => event.type === "run-link" && event.runId === recoveryRunId));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
