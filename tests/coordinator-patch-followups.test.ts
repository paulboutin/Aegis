import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { createHarnessService } from "../src/orchestrator";
import {
  coordinatorMessageResultSchema,
  coordinatorTurnTranscriptSchema
} from "../src/shared/contracts";
import {
  createCodingEditGateway,
  createTestBaseDir,
  humanReviewedApproval
} from "../test-helpers/coordinator-fixtures";

test("coordinator proposed patch followups reuse the completed patch run", async () => {
  const baseDir = await createTestBaseDir();
  const repoFile = path.join(baseDir, "repo", "README.md");
  await fs.writeFile(repoFile, "# Original\n", "utf8");
  const codingGateway = createCodingEditGateway("# Updated By Followup Patch\n");
  let completedRunId = "";
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coordinator-tool-plan") {
          if (request.userPrompt.includes("please implement the proposed patch")) {
            return {
              provider: request.run.workerProvider,
              model: request.run.workerModel ?? "test-coordinator",
              text: JSON.stringify({
                toolCalls: [
                  {
                    id: "tool_call_workspace",
                    name: "runs.getWorkspace",
                    kind: "read",
                    arguments: {
                      runId: completedRunId
                    },
                    reason: "Inspect the prior completed patch run before deciding whether more work is needed."
                  }
                ]
              })
            };
          }
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [],
              actionPlan: {
                version: "1.0",
                summary: "Use one patch author for the small README update.",
                rationale: "The request is a small repo edit.",
                references: {},
                actions: [
                  {
                    type: "answer",
                    summary: "Tell the user one patch author will run.",
                    rationale: "The user should see the selected small-work route.",
                    content: "I will send this to one patch author."
                  },
                  {
                    type: "queue-run",
                    summary: "Queue small coding work.",
                    rationale: "This bounded request should use one coding specialist.",
                    request: "Update README.md with a small focused change.",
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
        if (request.promptKind === "coordinator-action-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Report that the proposed patch was already applied.",
              rationale: "The inspected run workspace shows the repo-write application artifact.",
              references: {
                runIds: [completedRunId],
                artifactPaths: ["work/repo-write-applied.json", "final/summary.md"]
              },
              actions: [
                {
                  type: "answer",
                  summary: "Answer from inspected completed run.",
                  rationale: "No new work is needed because the prior patch run completed and applied the repo write.",
                  content: "That proposed patch has already been applied. README.md was updated and the final summary is available."
                }
              ],
              risk: {
                requiresApproval: false,
                policyClasses: ["approval_bundle"]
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
      title: "Patch followup",
      origin: "dashboard"
    });
    const queued = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Update README.md with a small focused change.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    assert.equal(queued.action.type, "queued-run");
    assert.ok(await service.runWorkerCycle(queued.run!.id) > 0);
    const waitingForApproval = service.getRun(queued.run!.id);
    assert.equal(waitingForApproval.run.status, "waiting_for_approval");
    const repoWriteApproval = waitingForApproval.approvals.find((approval) => approval.actionType === "repo-write");
    assert.equal(repoWriteApproval?.status, "pending");
    await service.approveCheckpoint(repoWriteApproval!.id, humanReviewedApproval("Approved exact patch bundle."));
    assert.ok(await service.runWorkerCycle(queued.run!.id) > 0);
    const completed = service.getRun(queued.run!.id);
    completedRunId = completed.run.id;
    assert.equal(completed.run.status, "completed");
    assert.match(await fs.readFile(repoFile, "utf8"), /Updated By Followup Patch/);

    const runCount = service.listRuns().length;
    const followup = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "please implement the proposed patch",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(followup);
    assert.equal(followup.action.type, "chat");
    assert.equal(followup.run?.id, queued.run?.id);
    assert.equal(service.listRuns().length, runCount);
    assert.match(followup.conversation.events.at(-1)?.content ?? "", /already been applied/i);
    assert.match(followup.conversation.events.at(-1)?.content ?? "", /README\.md/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator uses tools to answer applied patch followups", async () => {
  const baseDir = await createTestBaseDir();
  const repoFile = path.join(baseDir, "repo", "README.md");
  await fs.writeFile(repoFile, "# Original\n", "utf8");
  const codingGateway = createCodingEditGateway("# Updated By Tool Loop\n");
  let completedRunId = "";
  const seenPromptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        seenPromptKinds.push(request.promptKind);
        if (request.promptKind === "coordinator-tool-plan") {
          assert.match(request.userPrompt, /runs\.getWorkspace/);
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [
                {
                  id: "tool_call_workspace",
                  name: "runs.getWorkspace",
                  kind: "read",
                  arguments: {
                    runId: completedRunId
                  },
                  reason: "The user is referring to a prior patch, so inspect the linked run before deciding."
                }
              ]
            })
          };
        }
        if (request.promptKind === "coordinator-action-plan") {
          assert.match(request.userPrompt, /work\/repo-write-applied\.json/);
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Report that the proposed patch was already applied.",
              rationale: "The run workspace tool result includes the applied repo-write artifact.",
              references: {
                runIds: [completedRunId],
                artifactPaths: ["work/repo-write-applied.json"]
              },
              actions: [
                {
                  type: "answer",
                  summary: "Answer from inspected run artifacts.",
                  rationale: "No new coding run is needed because the patch application artifact exists.",
                  content: "That proposed patch was already applied. The run has work/repo-write-applied.json."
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
    const completed = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Update README.md with a small focused change.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });
    completedRunId = completed.run.id;
    assert.equal(completed.run.status, "waiting_for_approval");
    const applied = await service.approveCheckpoint(completed.approvals[0].id, humanReviewedApproval());
    assert.equal(applied.run.status, "completed");
    assert.ok((await service.listArtifacts(completed.run.id)).includes("work/repo-write-applied.json"));

    const conversation = service.createConversationSession({
      title: "Tool-backed followup",
      origin: "dashboard",
      activeRunId: completed.run.id
    });
    const runCount = service.listRuns().length;
    const followup = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "please implement the proposed patch",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(followup);
    assert.equal(followup.action.type, "chat");
    assert.equal(followup.run?.id, completed.run.id);
    assert.equal(service.listRuns().length, runCount);
    assert.match(followup.conversation.events.at(-1)?.content ?? "", /already applied/i);
    assert.deepEqual(seenPromptKinds.slice(-2), ["coordinator-tool-plan", "coordinator-action-plan"]);
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.equal(turns.length, 1);
    coordinatorTurnTranscriptSchema.parse(turns[0]);
    assert.equal(turns[0].status, "completed");
    assert.equal(turns[0].sourceEventId, followup.conversation.events.find((event) => event.source === "user")?.id);
    assert.equal(turns[0].toolCalls[0]?.name, "runs.getWorkspace");
    assert.equal(turns[0].toolResults[0]?.status, "completed");
    assert.match(turns[0].actionPlan?.summary ?? "", /already applied/i);
    assert.deepEqual(turns[0].executedActionIds, ["answer:1"]);
    assert.equal(followup.conversation.events.at(-1)?.metadata.coordinatorTurnTranscriptId, turns[0].id);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
