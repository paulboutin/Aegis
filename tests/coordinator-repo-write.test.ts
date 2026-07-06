import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { createHarnessService } from "../src/orchestrator";
import { coordinatorMessageResultSchema } from "../src/shared/contracts";
import { createCodingEditGateway, createTestBaseDir, humanReviewedApproval } from "../test-helpers/coordinator-fixtures";

test("small coordinator coding requests use the designer coding workflow and apply verified bundles", async () => {
  const baseDir = await createTestBaseDir();
  const repoFile = path.join(baseDir, "repo", "README.md");
  await fs.writeFile(repoFile, "# Original\n", "utf8");
  const codingGateway = createCodingEditGateway("# Updated By Small Coding Agent\n");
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
                summary: "Use one patch author for the small README update.",
                rationale: "The request is a small repo edit.",
                references: {},
                actions: [
                  {
                    type: "answer",
                    summary: "Tell the user one patch author will run.",
                    rationale: "The user should see the selected small-work route.",
                    content: "I will send this to one patch author, verify the bundle, and apply it if checks pass."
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

        return codingGateway.generate(request);
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Small patch",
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
    assert.equal(queued.run?.workflowTemplateId, "coding-implementation");
    assert.equal(queued.run?.requestExternalWrite, true);

    assert.ok(await service.runWorkerCycle(queued.run!.id) > 0);
    const waitingForApproval = service.getRun(queued.run!.id);
    assert.equal(waitingForApproval.run.status, "waiting_for_approval");
    const repoWriteApproval = waitingForApproval.approvals.find((approval) => approval.actionType === "repo-write");
    assert.equal(repoWriteApproval?.status, "pending");

    await service.approveCheckpoint(repoWriteApproval!.id, humanReviewedApproval("Approved exact patch bundle."));
    assert.ok(await service.runWorkerCycle(queued.run!.id) > 0);
    const completed = service.getRun(queued.run!.id);
    assert.equal(completed.run.status, "completed");
    assert.match(await fs.readFile(repoFile, "utf8"), /Updated By Small Coding Agent/);
    assert.ok((await service.listArtifacts(queued.run!.id)).includes("work/repo-write-applied.json"));
    const approvedRepoWrite = completed.approvals.find((approval) => approval.id === repoWriteApproval!.id);
    assert.equal(approvedRepoWrite?.status, "approved");
    assert.match(approvedRepoWrite?.reviewerDecision ?? "", /actor=human/);
    const finalSummary = (await service.readArtifact(queued.run!.id, "final/summary.md")).content;
    assert.match(finalSummary, /I applied the approved patch to the repository checkout/);
    assert.match(finalSummary, /Updated 1 file/);
    assert.doesNotMatch(finalSummary, /# Patch Proposal/);
    assert.doesNotMatch(finalSummary, /still requires .*approval/i);
    const verification = JSON.parse((await service.readArtifact(queued.run!.id, "evals/coding-verification.json")).content) as {
      checks: Array<{ passed: boolean }>;
      repairClassification?: unknown;
    };
    assert.ok(verification.checks.every((check) => check.passed));
    assert.equal(Object.hasOwn(verification, "repairClassification"), false);
    const workspaceManifest = JSON.parse((await service.readArtifact(queued.run!.id, "manifest.json")).content) as {
      status?: string;
      completedAt?: string | null;
    };
    assert.equal(workspaceManifest.status, "completed");
    assert.equal(typeof workspaceManifest.completedAt, "string");
    assert.ok(completed.tasks.some((task) => task.role === "implementer"));
    assert.ok(completed.tasks.some((task) => task.role === "planner"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("approval conversation events stay bundle-level for coordinator approvals", async () => {
  const baseDir = await createTestBaseDir();
  const repoFile = path.join(baseDir, "repo", "README.md");
  await fs.writeFile(repoFile, "# Original\n", "utf8");
  let approvalId = "";
  let runId = "";
  const codingGateway = createCodingEditGateway("# Coordinator Applied Self Development\n");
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
                summary: "Approve the start checkpoint for the run.",
                rationale: "The run is waiting on a coordinator-approvable start approval checkpoint.",
                references: {
                  runIds: [runId],
                  approvalIds: [approvalId]
                },
                actions: [
                  {
                    type: "decide-approval",
                    summary: "Approve the start checkpoint.",
                    rationale: "This self-development start checkpoint can be coordinator-approved.",
                    runId,
                    approvalId,
                    decision: "approve",
                    reviewerNote: "Coordinator approved the bundle-level start checkpoint."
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
      workflowTemplateId: "self-development",
      goal: "Update README.md after a coordinator-approved start checkpoint.",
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
      title: "Coordinator approval summary",
      origin: "dashboard",
      activeRunId: runId
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "approve the start checkpoint",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "approval-decision");
    const approvalEvent = result.conversation.events.at(-1)?.content ?? "";
    assert.match(approvalEvent, /^Approved: 0 files - approved by coordinator at /i);
    assert.doesNotMatch(approvalEvent, /approval before this can continue/i);
    assert.doesNotMatch(approvalEvent, /files pending approval/i);
    assert.equal(result.conversation.events.at(-1)?.metadata.action, "model-backed-coordinator");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
