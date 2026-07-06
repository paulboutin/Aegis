import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { createHarnessService } from "../src/orchestrator";
import { PolicyEngine } from "../src/policy";
import { workflowTemplateSchema } from "../src/shared/contracts";
import { createCodingEditGateway, createTestBaseDir, humanReviewedApproval } from "../test-helpers/coordinator-fixtures";

test("self-development workflow prepares harness patch bundles behind human-owned policy boundaries", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false
  });

  try {
    const selfDevelopmentPolicy = new PolicyEngine().evaluate("self-development");
    assert.equal(selfDevelopmentPolicy.allowed, true);
    assert.equal(selfDevelopmentPolicy.implemented, true);
    assert.equal(selfDevelopmentPolicy.requiresApproval, true);
    assert.equal(selfDevelopmentPolicy.actionClass, "self-extension-requires-approval");

    const template = (await service.listWorkflowTemplates()).find((candidate) => candidate.id === "self-development");
    assert.ok(template);
    workflowTemplateSchema.parse(template);
    assert.equal(template.id, "self-development");
    assert.ok(template.approvalRules.some((rule) => rule.actionType === "self-development" && rule.required));
    assert.ok(template.approvalRules.some((rule) => rule.actionType === "repo-write" && rule.required));

    const created = await service.createQueuedCoordinatorRun({
      request: "Go agent mode and improve Aegis with a bounded self-development patch proposal.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    assert.equal(created.run.workflowTemplateId, "self-development");
    assert.equal(created.run.status, "waiting_for_approval");
    assert.equal(created.approvals.length, 1);
    assert.equal(created.approvals[0].actionType, "self-development");
    assert.equal(created.approvals[0].status, "pending");
    assert.equal((created.approvals[0].evidence as Record<string, unknown>).requestedAction, "self-development");
    const plan = service.getDelegationPlan(created.run.id);
    assert.equal(plan.coordinatorProfile.approvalAuthority, "none");
    assert.ok(plan.approvalExpectations.some((rule) => rule.actionType === "self-development"));
    assert.ok(plan.tasks.some((task) => task.risks.some((risk) => risk.includes("Self-development must produce reviewed patch bundles"))));

    const approvedStart = await service.approveCheckpoint(
      created.approvals[0].id,
      humanReviewedApproval("Approved starting the self-development run.")
    );
    assert.equal(approvedStart.approvals.some((approval) => approval.actionType === "self-development" && approval.status === "approved"), true);
    assert.ok(await service.runWorkerCycle(created.run.id) > 0);
    const completed = service.getRun(created.run.id);
    assert.equal(completed.run.status, "completed");
    assert.equal(completed.approvals.some((approval) => approval.actionType === "self-development" && approval.status === "approved"), true);
    assert.ok((await service.listArtifacts(created.run.id)).includes("work/repo-write-bundle.json"));

    const audit = await service.exportRunAudit(created.run.id);
    assert.equal(audit.delegationPlan?.id, plan.id);
    assert.ok(audit.taskSessions.some((session) => session.role === "reviewer"));
    assert.ok(audit.artifacts.some((artifact) => artifact.path === "work/repo-write-bundle.json" && artifact.sha256.length === 64));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("self-development pre-execution approval blocks intake before auto workers start", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);

  try {
    const created = await service.createRun({
      workflowTemplateId: "self-development",
      goal: "Do bounded Aegis self-development only after approval.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    assert.equal(created.run.status, "waiting_for_approval");
    assert.equal(created.approvals.length, 1);
    assert.equal(created.jobs.some((job) => job.stage === "intake" && job.status === "blocked"), true);
    assert.equal(created.jobs.some((job) => job.blockReason === "pre-execution-approval-required"), true);
    assert.equal(created.tasks.length, 0);
    const audit = await service.exportRunAudit(created.run.id);
    const auditTaskSessions = Array.isArray(audit.taskSessions) ? audit.taskSessions : [];
    assert.equal(auditTaskSessions.some((session) => session.status === "running"), false);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator approval replies do not approve repo-write checkpoints", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "self-development",
      goal: "Improve Aegis after explicit self-development approval.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });
    const conversation = service.createConversationSession({
      title: "Self-development approval",
      origin: "dashboard",
      activeRunId: created.run.id
    });

    const approved = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Approved"
    });

    assert.equal(approved.action.type, "clarification");
    assert.equal(service.getRun(created.run.id).run.status, "waiting_for_approval");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("self-development start approval still requires human repo-write approval", async () => {
  const baseDir = await createTestBaseDir();
  const repoFile = path.join(baseDir, "repo", "README.md");
  await fs.writeFile(repoFile, "# Original\n", "utf8");
  await fs.writeFile(path.join(baseDir, "repo", "package.json"), `${JSON.stringify({ name: "fixture" }, null, 2)}\n`, "utf8");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: createCodingEditGateway("# Coordinator Applied Self Development\n")
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "self-development",
      goal: "Update README.md through self-development after start approval.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval");
    const waitingForRepoWrite = await service.approveCheckpoint(
      created.approvals[0].id,
      humanReviewedApproval("Approved starting the self-development run.")
    );
    assert.equal(waitingForRepoWrite.run.status, "waiting_for_approval");
    assert.doesNotMatch(await fs.readFile(repoFile, "utf8"), /Coordinator Applied Self Development/);
    const approvals = service.getRun(created.run.id).approvals;
    const repoWriteApproval = approvals.find((approval) => approval.actionType === "repo-write");
    assert.equal(repoWriteApproval?.status, "pending");

    await service.approveCheckpoint(repoWriteApproval!.id, humanReviewedApproval("Approved exact patch bundle."));
    const completed = service.getRun(created.run.id);
    assert.equal(completed.run.status, "completed");
    assert.match(await fs.readFile(repoFile, "utf8"), /Coordinator Applied Self Development/);
    const approvedRepoWrite = service.getRun(created.run.id).approvals.find((approval) => approval.id === repoWriteApproval!.id);
    assert.equal(approvedRepoWrite?.status, "approved");
    assert.match(approvedRepoWrite?.reviewerDecision ?? "", /actor=human/);
    const finalSummary = (await service.readArtifact(created.run.id, "final/summary.md")).content;
    assert.match(finalSummary, /Applied the approved patch for README\.md\./);
    assert.doesNotMatch(finalSummary, /## Goal/);
    assert.doesNotMatch(finalSummary, /already present|did not modify/i);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("self-development bundles include scope metadata and risk labels", async () => {
  const baseDir = await createTestBaseDir();
  await fs.writeFile(path.join(baseDir, "repo", "package.json"), `${JSON.stringify({ name: "fixture" }, null, 2)}\n`, "utf8");
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        const payload =
          request.promptKind === "coding-plan"
            ? {
                repoFindings: ["package.json is the target fixture."],
                candidateFiles: ["package.json"],
                planSteps: ["Update package metadata.", "Verify the patch bundle."],
                assumptions: ["The fixture package file is safe to edit."],
                unknowns: [],
                failureModes: ["Dependency metadata changes require review."],
                requiredTests: ["npm run build", "npm test"],
                doNotTrustWithoutVerifying: ["Do not apply without approval."]
              }
            : {
                summary: "Update package metadata.",
                rationale: ["Exercise self-development scope labels."],
                risks: ["Dependency metadata changes must be visible in approval evidence."],
                edits: [
                  {
                    path: "package.json",
                    content: `${JSON.stringify({ name: "fixture", private: true }, null, 2)}\n`,
                    rationale: "Trigger dependency-change scope labeling."
                  }
                ]
              };
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify(payload)
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "self-development",
      goal: "Run a self-development package metadata patch proposal.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    assert.equal(created.run.status, "waiting_for_approval");
    await service.approveCheckpoint(created.approvals[0].id, humanReviewedApproval("Approved starting self-development planning only."));
    assert.ok(await service.runWorkerCycle(created.run.id) > 0);
    const bundle = JSON.parse(await service.readArtifact(created.run.id, "work/repo-write-bundle.json").then((artifact) => artifact.content)) as {
      scopeMetadata: { mode: string; riskLabels: string[]; files: Array<{ path: string; allowed: boolean; riskLabels: string[] }> };
    };
    assert.equal(bundle.scopeMetadata.mode, "self-development");
    assert.ok(bundle.scopeMetadata.riskLabels.includes("dependency-change"));
    assert.ok(bundle.scopeMetadata.files.some((file) => file.path === "package.json" && file.allowed && file.riskLabels.includes("dependency-change")));

    const scope = JSON.parse(await service.readArtifact(created.run.id, "evals/repo-write-scope.json").then((artifact) => artifact.content)) as {
      scopeMetadata: { allowedPathRules: string[]; blockedPathRules: string[]; riskLabels: string[] };
      bundleHash: string;
    };
    assert.ok(scope.scopeMetadata.allowedPathRules.includes("package.json"));
    assert.ok(scope.scopeMetadata.blockedPathRules.includes(".agent-harness/**"));
    assert.ok(scope.scopeMetadata.riskLabels.includes("dependency-change"));
    assert.equal(typeof scope.bundleHash, "string");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coding implementer receives goal-relevant dashboard files as editable candidates", async () => {
  const baseDir = await createTestBaseDir();
  await fs.mkdir(path.join(baseDir, "repo", "src", "api"), { recursive: true });
  await fs.mkdir(path.join(baseDir, "repo", "tests"), { recursive: true });
  await fs.writeFile(path.join(baseDir, "repo", "README.md"), "# Fixture\n", "utf8");
  await fs.writeFile(path.join(baseDir, "repo", "package.json"), `${JSON.stringify({ name: "fixture" }, null, 2)}\n`, "utf8");
  await fs.writeFile(path.join(baseDir, "repo", "src", "api", "server.ts"), "export {};\n", "utf8");
  await fs.writeFile(path.join(baseDir, "repo", "src", "api", "shell-js.ts"), "export const SHELL_JS = ``;\n", "utf8");
  await fs.writeFile(path.join(baseDir, "repo", "src", "api", "shell-html.ts"), "export const SHELL_HTML = ``;\n", "utf8");
  await fs.mkdir(path.join(baseDir, "repo", "src", "orchestrator"), { recursive: true });
  await fs.writeFile(path.join(baseDir, "repo", "src", "orchestrator", "service.ts"), "export {};\n", "utf8");
  await fs.writeFile(path.join(baseDir, "repo", "tests", "shell-ui-api.test.ts"), "export {};\n", "utf8");
  await fs.writeFile(path.join(baseDir, "repo", "tests", "dashboard-candidate.test.ts"), "export {};\n", "utf8");
  let implementationPrompt = "";
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coding-implementation") {
          implementationPrompt = request.userPrompt;
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-model",
            text: JSON.stringify({
              summary: "No edit needed for candidate prompt assertion.",
              rationale: ["Exercise editable candidate selection."],
              risks: [],
              edits: []
            })
          };
        }
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify({
            repoFindings: ["Dashboard files should be considered."],
            candidateFiles: ["README.md"],
            planSteps: ["Inspect the Agents UI surface."],
            assumptions: [],
            unknowns: [],
            failureModes: [],
            requiredTests: ["npm test"],
            doNotTrustWithoutVerifying: []
          })
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "self-development",
      goal: "Add a menu item in the menu panel for Agents where default models and agent settings can be modified, and fix new session conversation titles.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });
    assert.equal(created.run.status, "waiting_for_approval");
    await service.approveCheckpoint(created.approvals[0].id, humanReviewedApproval("Approved starting self-development planning only."));
    assert.ok(await service.runWorkerCycle(created.run.id) > 0);
    assert.match(implementationPrompt, /Editable Files:[\s\S]*src\/api\/shell-js\.ts/);
    assert.match(implementationPrompt, /Editable Files:[\s\S]*src\/api\/shell-html\.ts/);
    assert.match(implementationPrompt, /Editable Files:[\s\S]*src\/orchestrator\/service\.ts/);
    assert.match(implementationPrompt, /Editable Files:[\s\S]*src\/api\/server\.ts/);
    assert.match(implementationPrompt, /Editable Files:[\s\S]*tests\/shell-ui-api\.test\.ts/);
    assert.match(implementationPrompt, /Editable Files:[\s\S]*tests\/dashboard-candidate\.test\.ts/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coding patch author prompt permits proposed edits while repo writes stay gated", async () => {
  const baseDir = await createTestBaseDir();
  await fs.mkdir(path.join(baseDir, "repo", "src", "api"), { recursive: true });
  await fs.writeFile(path.join(baseDir, "repo", "README.md"), "# Fixture\n", "utf8");
  await fs.writeFile(path.join(baseDir, "repo", "package.json"), `${JSON.stringify({ name: "fixture" }, null, 2)}\n`, "utf8");
  await fs.writeFile(path.join(baseDir, "repo", "src", "api", "shell-js.ts"), "export const SHELL_JS = `old`;\n", "utf8");
  let systemPrompt = "";
  let userPrompt = "";
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coding-implementation") {
          systemPrompt = request.systemPrompt;
          userPrompt = request.userPrompt;
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-model",
            text: JSON.stringify({
              summary: "Propose shell session behavior update.",
              rationale: ["Exercise workspace patch proposal wording."],
              risks: [],
              edits: [
                {
                  path: "src/api/shell-js.ts",
                  content: "export const SHELL_JS = `new`;\n",
                  rationale: "Proposed full-file content without direct repo mutation."
                }
              ]
            })
          };
        }
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify({
            repoFindings: ["src/api/shell-js.ts owns shell session behavior."],
            candidateFiles: ["src/api/shell-js.ts"],
            planSteps: ["Prepare proposed shell edit."],
            assumptions: [],
            unknowns: [],
            failureModes: [],
            requiredTests: ["node -e process.exit(0)"],
            doNotTrustWithoutVerifying: []
          })
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "self-development",
      goal: "Update the shell new session behavior.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });
    assert.equal(created.run.status, "waiting_for_approval");
    await service.approveCheckpoint(created.approvals[0].id, humanReviewedApproval("Approved starting self-development planning only."));
    assert.ok(await service.runWorkerCycle(created.run.id) > 0);
    assert.match(systemPrompt, /not writing to the repository/i);
    assert.match(systemPrompt, /workspace patch proposal/i);
    assert.match(systemPrompt, /proposed full-file contents/i);
    assert.match(systemPrompt, /approval-gated/i);
    assert.doesNotMatch(systemPrompt, /read-only workspace/i);
    assert.match(userPrompt, /Editable Files:[\s\S]*src\/api\/shell-js\.ts/);
    const proposed = JSON.parse(await service.readArtifact(created.run.id, "work/proposed-edits.json").then((artifact) => artifact.content)) as {
      edits: Array<{ path: string }>;
    };
    assert.equal(proposed.edits[0].path, "src/api/shell-js.ts");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
