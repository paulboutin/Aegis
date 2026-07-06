import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { createHarnessService } from "../src/orchestrator";
import { createCodingEditGateway, createTestBaseDir, humanReviewedApproval } from "../test-helpers/coordinator-fixtures";

test("coding implementation validates proposed patch on disposable copy before approval", async () => {
  const baseDir = await createTestBaseDir();
  const repoFile = path.join(baseDir, "repo", "README.md");
  await fs.writeFile(repoFile, "# Original\n", "utf8");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: createCodingEditGateway("# Coding Implementation Disposable Validation\n")
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Update README.md with the requested coding implementation marker.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "const fs=require('fs'); process.exit(fs.readFileSync('README.md','utf8').includes('Coding Implementation Disposable Validation') ? 0 : 1);"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval", JSON.stringify(created.summary.lastFailure));
    assert.equal(created.run.repairCount, 0);
    assert.equal(await fs.readFile(repoFile, "utf8"), "# Original\n");
    const verifier = (await service.readArtifact(created.run.id, "evals/verifier.txt")).content;
    assert.match(verifier, /disposable copy/i);
    assert.match(verifier, /Validation status: passed/i);
    const validation = JSON.parse((await service.readArtifact(created.run.id, "evals/repo-write-validation.json")).content) as {
      status: string;
    };
    assert.equal(validation.status, "passed");

    const approval = created.approvals.find((item) => item.actionType === "repo-write");
    assert.ok(approval);
    const completed = await service.approveCheckpoint(approval.id, humanReviewedApproval("Approved broader disposable-validated patch."));
    assert.equal(completed.run.status, "completed");
    assert.match(await fs.readFile(repoFile, "utf8"), /Coding Implementation Disposable Validation/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coding patch inspection ignores explicitly excluded paths", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  const repoFile = path.join(repoPath, "README.md");
  await fs.writeFile(repoFile, "# Original\n", "utf8");
  await fs.writeFile(path.join(repoPath, "package-lock.json"), "{}\n", "utf8");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: createCodingEditGateway("# Aegis UI Regression Fixture\n\nThis fixture is used for Aegis UI workflow regression tests.\n")
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Create or update README.md with one sentence about Aegis UI workflow regression tests. Do not modify package-lock.json or other files.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval", JSON.stringify(created.summary.lastFailure));
    const approval = created.approvals.find((item) => item.actionType === "repo-write");
    assert.ok(approval);
    const completed = await service.approveCheckpoint(approval.id, humanReviewedApproval("Approved README-only patch."));
    assert.equal(completed.run.status, "completed", JSON.stringify(completed.summary.lastFailure));
    assert.equal(await fs.readFile(path.join(repoPath, "package-lock.json"), "utf8"), "{}\n");
    const inspection = JSON.parse((await service.readArtifact(created.run.id, "evals/patch-inspection.json")).content) as {
      status: string;
      requestCoverage: { explicitGoalPaths: string[]; missingExplicitGoalPaths: string[] };
    };
    assert.equal(inspection.status, "passed");
    assert.deepEqual(inspection.requestCoverage.missingExplicitGoalPaths, []);
    assert.equal(inspection.requestCoverage.explicitGoalPaths.includes("package-lock.json"), false);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coding implementation derives approval bundle from branch workspace edits inside glob scope", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(path.join(repoPath, "apps", "ios"), { recursive: true });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Phigure\n", "utf8");
  await fs.writeFile(path.join(repoPath, "apps", "ios", "README.md"), "# iOS\n", "utf8");
  let branchCalls = 0;
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coding-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-model",
            text: JSON.stringify({
              repoFindings: ["The iOS app needs a build marker."],
              candidateFiles: ["apps/ios/**"],
              planSteps: ["Create a Swift package marker under apps/ios."],
              assumptions: [],
              unknowns: [],
              failureModes: ["The patch must stay inside apps/ios."],
              requiredTests: ["test -f apps/ios/Package.swift"],
              doNotTrustWithoutVerifying: [],
              taskCards: [
                {
                  id: "ios-package",
                  title: "Add iOS package marker",
                  status: "pending",
                  dependencies: [],
                  filesAllowed: ["apps/ios/**"],
                  instructions: "Create a minimal Swift Package manifest.",
                  definitionOfDone: ["apps/ios/Package.swift exists."],
                  verification: ["test -f apps/ios/Package.swift"],
                  expectedArtifacts: []
                }
              ]
            })
          };
        }
        assert.equal(request.promptKind, "coding-implementation-branch");
        branchCalls += 1;
        const packagePath = path.join(request.run.repoPath, "apps", "ios", "Package.swift");
        await fs.writeFile(
          packagePath,
          "// swift-tools-version: 5.9\nimport PackageDescription\n\nlet package = Package(name: \"Phigure\")\n",
          "utf8"
        );
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: "Created apps/ios/Package.swift in the isolated workspace."
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Create a runnable iOS build marker under apps/ios.",
      repoPath,
      verifier: {
        command: ["test", "-f", "apps/ios/Package.swift"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval", JSON.stringify(created.summary.lastFailure));
    assert.equal(branchCalls, 1);
    assert.equal(await fs.stat(path.join(repoPath, "apps", "ios", "Package.swift")).then(() => true).catch(() => false), false);
    const proposed = JSON.parse((await service.readArtifact(created.run.id, "work/proposed-edits.json")).content) as { edits: Array<{ path: string }> };
    assert.deepEqual(proposed.edits.map((edit) => edit.path), ["apps/ios/Package.swift"]);
    const bundle = JSON.parse((await service.readArtifact(created.run.id, "work/repo-write-bundle.json")).content) as {
      checks: Array<{ name: string; passed: boolean }>;
      files: Array<{ path: string }>;
    };
    assert.deepEqual(bundle.files.map((file) => file.path), ["apps/ios/Package.swift"]);
    assert.equal(bundle.checks.find((check) => check.name === "repo-write-paths-in-candidate-scope")?.passed, true);
    assert.match((await service.readArtifact(created.run.id, "work/branch-summary.md")).content, /isolated workspace/i);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coding implementation normalizes loose model proposal rationale fields", async () => {
  const baseDir = await createTestBaseDir();
  const repoFile = path.join(baseDir, "repo", "README.md");
  await fs.writeFile(repoFile, "# Original\n", "utf8");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        const text = request.promptKind === "coding-plan"
          ? JSON.stringify({
              repoFindings: ["README.md is the editable release note."],
              candidateFiles: ["README.md"],
              planSteps: ["Update README.md with the cockpit note."],
              assumptions: [],
              unknowns: [],
              failureModes: [],
              requiredTests: ["node -e process.exit(0)"],
              doNotTrustWithoutVerifying: []
            })
          : JSON.stringify({
              summary: "Add a cockpit note.",
              rationale: "The model returned a string rationale instead of an array.",
              risks: "Low risk documentation-only change.",
              edits: [
                {
                  path: "README.md",
                  content: "# Original\n\nRelease cockpit enabled.\n",
                  rationale: ["Document the new fixture capability."]
                }
              ]
            });
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Document the release cockpit fixture.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: false
    });

    assert.notEqual(created.run.status, "failed", JSON.stringify(created.summary.lastFailure));
    const proposed = JSON.parse((await service.readArtifact(created.run.id, "work/proposed-edits.json")).content) as {
      rationale: string[];
      risks: string[];
      edits: Array<{ rationale: string }>;
    };
    assert.deepEqual(proposed.rationale, ["The model returned a string rationale instead of an array."]);
    assert.deepEqual(proposed.risks, ["Low risk documentation-only change."]);
    assert.equal(proposed.edits[0]?.rationale, "Document the new fixture capability.");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("approval-gated coding runs fail before approval when no repo edits are proposed", async () => {
  const baseDir = await createTestBaseDir();
  await fs.writeFile(path.join(baseDir, "repo", "README.md"), "# Original\n", "utf8");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        const payload =
          request.promptKind === "coding-plan"
            ? {
                repoFindings: ["README.md is the relevant file."],
                candidateFiles: ["README.md"],
                planSteps: ["Inspect README.md.", "Prepare the patch bundle."],
                assumptions: ["README.md is editable."],
                unknowns: [],
                failureModes: ["The implementer might fail to prepare edits."],
                requiredTests: ["node -e process.exit(0)"],
                doNotTrustWithoutVerifying: ["Do not approve an empty patch bundle."]
              }
            : {
                summary: "No concrete edits were prepared.",
                rationale: ["Exercise the empty edit guard."],
                risks: ["A successful run with no edits would mislead the coordinator handoff."],
                edits: []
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
      workflowTemplateId: "coding-implementation",
      goal: "Update README.md but produce no edits.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "failed");
    assert.equal(created.approvals.some((approval) => approval.actionType === "repo-write"), false);
    assert.match(created.summary.lastFailure?.reason ?? "", /verifier-failed-after-repair/);
    const verification = JSON.parse(await service.readArtifact(created.run.id, "evals/coding-verification.json").then((artifact) => artifact.content)) as {
      checks: Array<{ name: string; passed: boolean }>;
    };
    assert.ok(verification.checks.some((check) => check.name === "implementation-has-concrete-repo-edits" && !check.passed));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("repo-write verification flags destructive large-file replacements", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(path.join(repoPath, "src", "api"), { recursive: true });
  await fs.writeFile(
    path.join(repoPath, "src", "api", "shell-js.ts"),
    `export const SHELL_JS = \`\n${"console.log('keep');\n".repeat(900)}\`;\n`,
    "utf8"
  );
  await fs.writeFile(
    path.join(repoPath, "package.json"),
    `${JSON.stringify({ name: "fixture", scripts: { build: "node -e \"process.exit(0)\"" } }, null, 2)}\n`,
    "utf8"
  );
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        const text =
          request.promptKind === "coding-plan"
            ? JSON.stringify({
                repoFindings: ["src/api/shell-js.ts contains the dashboard JavaScript."],
                candidateFiles: ["src/api/shell-js.ts"],
                planSteps: ["Make a focused dashboard JavaScript update."],
                assumptions: ["The UI module is the only required file."],
                unknowns: [],
                failureModes: ["Partial large-file replacements can delete existing code."],
                requiredTests: ["npm run build"],
                doNotTrustWithoutVerifying: ["Verify proposed replacement preserves existing content."]
              })
            : JSON.stringify({
                summary: "Incorrectly replace a large UI module with a snippet.",
                rationale: ["Exercise destructive replacement detection."],
                risks: ["The proposed content is only a snippet."],
                edits: [
                  {
                    path: "src/api/shell-js.ts",
                    content: "export const SHELL_JS = `\\nconsole.log('snippet only');\\n`;\\n",
                    rationale: "Snippet replacement."
                  }
                ]
              });
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Update the dashboard JavaScript approval rendering.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "failed");
    assert.equal(created.approvals.some((approval) => approval.actionType === "repo-write"), false);
    const verification = JSON.parse((await service.readArtifact(created.run.id, "evals/coding-verification.json")).content) as {
      checks: Array<{ name: string; passed: boolean; detail: string }>;
    };
    const destructiveCheck = verification.checks.find((check) => check.name === "repo-write-large-file-replacements-preserve-content");
    assert.equal(destructiveCheck?.passed, false);
    assert.match(destructiveCheck?.detail ?? "", /Large-file replacement appears destructive/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("approved coding runs reject proposed edit drift before applying repo writes", async () => {
  const baseDir = await createTestBaseDir();
  const repoFile = path.join(baseDir, "repo", "README.md");
  await fs.writeFile(repoFile, "# Original\n", "utf8");
  const gateway = createCodingEditGateway("# Approved Content\n");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: gateway
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Apply an approved README change",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval");
    await fs.writeFile(
      path.join(created.run.workspacePath, "work", "proposed-edits.json"),
      `${JSON.stringify(
        {
          summary: "Tamper with README after approval bundle creation.",
          rationale: ["This should not match the approved patch bundle."],
          risks: [],
          edits: [
            {
              path: "README.md",
              content: "# Tampered Content\n",
              rationale: "Drift after approval request."
            }
          ]
        },
        null,
        2
      )}\n`,
      "utf8"
    );

    const resumed = await service.approveCheckpoint(created.approvals[0].id, humanReviewedApproval());
    assert.equal(resumed.run.status, "failed");
    assert.match(resumed.summary.lastFailure?.reason ?? "", /approved-repo-write-bundle-mismatch/);
    assert.equal(await fs.readFile(repoFile, "utf8"), "# Original\n");
    const inbox = service.getNotificationInbox();
    const failureNotifications = inbox.notifications.filter((notification) =>
      notification.category === "failure" &&
      notification.runId === created.run.id &&
      notification.detail === "approved-repo-write-bundle-mismatch"
    );
    assert.equal(failureNotifications.length, 1);
    assert.match(failureNotifications[0]?.title ?? "", /^Run failed: coding-implementation/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
