import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";

import { createHarnessService } from "../src/orchestrator";
import { buildFailedRunHandoff } from "../src/orchestrator/coordinator-handoffs";
import { reportSectionSchema } from "../src/report-automation";
import { normalizeEditProposal, singleAgentEditProposalPayloadSchema } from "../src/workflows/single-agent/verification";
import {
  createCodingEditGateway,
  createTestBaseDir,
  humanReviewedApproval,
  waitFor
} from "../test-helpers/coordinator-fixtures";

const execFileAsync = promisify(execFile);

test("single-agent edit proposal accepts loose string list fields", () => {
  const parsed = singleAgentEditProposalPayloadSchema.parse({
    status: "patch",
    summary: "Repair release cockpit compatibility.",
    rationale: "The cloud model returned a string rationale instead of an array.",
    risks: "The repair still needs package-test validation.",
    evidence: "npm test identified the compatibility failure.",
    edits: [
      {
        path: "src/readiness.js",
        content: "module.exports = {};\n",
        rationale: "Minimal fixture edit."
      }
    ]
  });

  assert.deepEqual(parsed.rationale, ["The cloud model returned a string rationale instead of an array."]);
  assert.deepEqual(parsed.risks, ["The repair still needs package-test validation."]);
  assert.deepEqual(parsed.evidence, ["npm test identified the compatibility failure."]);
  assert.equal(parsed.edits[0]?.rationale, "Minimal fixture edit.");
});

test("single-agent edit proposal accepts loose edit rationale fields", () => {
  const parsed = singleAgentEditProposalPayloadSchema.parse({
    status: "patch",
    summary: "Repair release cockpit compatibility.",
    rationale: ["The branch diff includes the requested change."],
    risks: [],
    edits: [
      {
        path: "src/readiness.js",
        content: "module.exports = {};\n",
        rationale: ["Document the new compatibility helper.", { path: "src/readiness.js", detail: "Keeps the edit scoped." }]
      }
    ]
  });

  assert.equal(
    parsed.edits[0]?.rationale,
    "Document the new compatibility helper.; src/readiness.js - Keeps the edit scoped."
  );

  const normalized = normalizeEditProposal({
    summary: "Repair release cockpit compatibility.",
    rationale: "The persisted result used a string rationale.",
    risks: "Low risk.",
    edits: [
      {
        path: "src/readiness.js",
        content: "module.exports = {};\n",
        rationale: ["Document the new compatibility helper."]
      }
    ]
  });
  assert.deepEqual(normalized.rationale, ["The persisted result used a string rationale."]);
  assert.deepEqual(normalized.risks, ["Low risk."]);
  assert.equal(normalized.edits[0]?.rationale, "Document the new compatibility helper.");
});

test("single-agent coding uses isolated workspace branching for empty non-git scaffold runs", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "empty-project");
  await fs.mkdir(repoPath, { recursive: true });
  let branchCalls = 0;
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        assert.equal(request.promptKind, "coding-implementation-branch");
        branchCalls += 1;
        assert.notEqual(request.run.repoPath, repoPath);
        assert.match(request.userPrompt, /Do not initialize git in the operator's target directory/);
        await fs.mkdir(path.join(request.run.repoPath, "apps", "ios", "Phigure", "Views"), { recursive: true });
        await fs.mkdir(path.join(request.run.repoPath, "apps", "android"), { recursive: true });
        await fs.writeFile(path.join(request.run.repoPath, "README.md"), "# Phigure\n\nInitial scaffold.\n", "utf8");
        await fs.writeFile(path.join(request.run.repoPath, "apps", "ios", "README.md"), "# iOS\n\nSwiftUI scaffold notes.\n", "utf8");
        await fs.writeFile(
          path.join(request.run.repoPath, "apps", "ios", "Phigure", "Views", "LaunchView.swift"),
          "import SwiftUI\n\nstruct LaunchView: View {\n    var body: some View {\n        Text(\"Phigure\")\n    }\n}\n",
          "utf8"
        );
        await fs.writeFile(path.join(request.run.repoPath, "apps", "android", "README.md"), "# Android\n\nKotlin scaffold notes.\n", "utf8");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: [
            "Created scaffold files in the isolated workspace.",
            "",
            "Verification",
            "- npm run verify passed.",
            "",
            "Inspection concerns",
            "- Scaffold files stayed inside the requested native app scope.",
            "",
            "Recommended next steps",
            "1. Open the generated iOS and Android scaffold in the target build tools."
          ].join("\n")
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Initialize a monorepo scaffold for native iOS and Android with setup documentation.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    const waitingForApproval = await waitFor(
      async () => {
        await service.runWorkerCycle(created.run.id);
        return service.getRun(created.run.id);
      },
      (details) => details.run.status === "waiting_for_approval"
    );
    assert.equal(waitingForApproval.run.status, "waiting_for_approval", JSON.stringify(waitingForApproval.summary.lastFailure));
    assert.equal(branchCalls, 1);
    const codingTask = waitingForApproval.tasks.find((task) => task.role === "coding-agent");
    assert.ok(codingTask);
    assert.match(codingTask.objective, /Initialize a monorepo scaffold/);
    assert.ok(codingTask.toolAllowlist.includes("repo:write"));
    assert.ok(codingTask.toolAllowlist.includes("repo:check"));
    assert.ok(codingTask.toolAllowlist.includes("verifier:command"));
    assert.equal(await fs.stat(path.join(repoPath, ".git")).then(() => true).catch(() => false), false);
    assert.equal(await fs.stat(path.join(repoPath, "README.md")).then(() => true).catch(() => false), false);
    const branchSummary = (await service.readArtifact(created.run.id, "work/branch-summary.md")).content;
    assert.match(branchSummary, /temporary workspace git baseline/);
    const resultMarkdown = (await service.readArtifact(created.run.id, "work/result.md")).content;
    assert.match(resultMarkdown, /Created scaffold files in the isolated workspace/);
    assert.match(resultMarkdown, /Recommended next steps/);
    assert.doesNotMatch(resultMarkdown, /Branch-backed worker prepared repository edits in an isolated worktree/);
    const resultJson = JSON.parse((await service.readArtifact(created.run.id, "work/result.json")).content) as {
      responseMarkdown: string;
      branchBacked: boolean;
      filesChanged: Array<{ path: string }>;
      verification: string[];
      inspectionConcerns: string[];
      recommendedNextSteps: string[];
    };
    assert.equal(resultJson.branchBacked, true);
    assert.match(resultJson.responseMarkdown, /Created scaffold files/);
    assert.ok(resultJson.filesChanged.some((file) => file.path === "README.md"));
    assert.deepEqual(resultJson.verification, ["npm run verify passed."]);
    assert.deepEqual(resultJson.inspectionConcerns, ["Scaffold files stayed inside the requested native app scope."]);
    assert.deepEqual(resultJson.recommendedNextSteps, ["Open the generated iOS and Android scaffold in the target build tools."]);
    const inspection = JSON.parse((await service.readArtifact(created.run.id, "evals/patch-inspection.json")).content) as {
      concerns: string[];
      recommendedNextSteps: string[];
      recommendationSources: Array<{ source: string; text: string }>;
    };
    assert.ok(inspection.concerns.includes("Scaffold files stayed inside the requested native app scope."));
    assert.ok(inspection.recommendedNextSteps.includes("Open the generated iOS and Android scaffold in the target build tools."));
    assert.ok(inspection.recommendationSources.some((step) =>
      step.source === "patch-author" &&
      step.text === "Open the generated iOS and Android scaffold in the target build tools."
    ));
    const diff = (await service.readArtifact(created.run.id, "work/branch-diff.patch")).content;
    assert.match(diff, /README\.md/);
    assert.match(diff, /apps\/ios\/README\.md/);
    assert.match(diff, /apps\/ios\/Phigure\/Views\/LaunchView\.swift/);
    assert.match(diff, /apps\/android\/README\.md/);
    assert.ok(waitingForApproval.runtimeEvidence.worktree.fileChanges?.some(
      (change) => change.path === "README.md" && change.status === "proposed" && change.additions > 0
    ));
    const proposed = JSON.parse((await service.readArtifact(created.run.id, "work/proposed-edits.json")).content) as { edits: Array<{ path: string }> };
    assert.deepEqual(proposed.edits.map((edit) => edit.path).sort(), [
      "README.md",
      "apps/android/README.md",
      "apps/ios/Phigure/Views/LaunchView.swift",
      "apps/ios/README.md"
    ]);
    const approval = waitingForApproval.approvals.find((item) => item.actionType === "repo-write");
    assert.ok(approval);
    const completed = await service.approveCheckpoint(approval.id, humanReviewedApproval("Approved non-git scaffold patch."));
    assert.equal(completed.run.status, "completed", JSON.stringify(completed.summary.lastFailure));
    assert.equal(await fs.stat(path.join(repoPath, ".git")).then(() => true).catch(() => false), false);
    assert.match(await fs.readFile(path.join(repoPath, "README.md"), "utf8"), /Initial scaffold/);
    const finalSummary = (await service.readArtifact(created.run.id, "final/summary.md")).content;
    assert.match(finalSummary, /Applied branch-backed repository edits captured from the isolated temporary workspace/);
    assert.match(finalSummary, /Status: not requested/);
    assert.doesNotMatch(finalSummary, /fatal: not a git repository/i);
    assert.doesNotMatch(finalSummary, /Git state unavailable/i);
    assert.doesNotMatch(finalSummary, /project is not a git repository/i);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent branch-backed repo writes preserve binary files through auto-apply", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  const binary = Buffer.from([0, 255, 1, 2, 3, 128, 64, 32, 16, 8]);
  let jsonFallbackCalls = 0;
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coding-implementation-branch") {
          await fs.mkdir(path.join(request.run.repoPath, "assets"), { recursive: true });
          await fs.writeFile(path.join(request.run.repoPath, "assets", "logo.bin"), binary);
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-model",
            text: "Created binary asset in the isolated workspace."
          };
        }
        jsonFallbackCalls += 1;
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify({
            status: "patch",
            summary: "Create binary asset.",
            rationale: ["Exercise binary repo-write auto-apply."],
            risks: [],
            evidence: ["assets/logo.bin should be created as a binary file."],
            edits: [
              {
                path: "assets/logo.bin",
                content: "",
                contentBase64: binary.toString("base64"),
                encoding: "base64",
                rationale: "Add bundled binary asset."
              }
            ]
          })
        };
      }
    }
  });

  try {
    const created = await service.createCoordinatorRun({
      request: "Initialize a project scaffold and create assets/logo.bin as a bundled binary asset.\n\nFiles allowed: assets/logo.bin",
      workflowTemplateId: "single-agent-coding",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true,
      autoApplyRepoWrite: true,
      metadata: {
        trustedRepoWrite: {
          autoApplyRepoWrite: true,
          senderEmail: "paul@example.com",
          senderTrusted: true,
          projectPath: repoPath,
          projectTrusted: true,
          maxFiles: 5,
          maxContentBytes: 50000
        }
      }
    });

    const completed = await waitFor(
      async () => {
        await service.runWorkerCycle(created.run.id);
        return service.getRun(created.run.id);
      },
      (details) => details.run.status === "completed" || details.run.status === "failed"
    );
    assert.equal(completed.run.status, "completed", JSON.stringify(completed.summary.lastFailure));
    assert.equal(jsonFallbackCalls, 0);
    assert.equal(completed.approvals[0].status, "approved");
    const proposed = JSON.parse((await service.readArtifact(created.run.id, "work/proposed-edits.json")).content) as {
      edits: Array<{ path: string; contentBase64?: string; encoding?: string }>;
    };
    assert.equal(proposed.edits[0].path, "assets/logo.bin");
    assert.equal(proposed.edits[0].encoding, "base64");
    assert.equal(Buffer.from(proposed.edits[0].contentBase64 ?? "", "base64").equals(binary), true);
    assert.equal((await fs.readFile(path.join(repoPath, "assets", "logo.bin"))).equals(binary), true);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent coding defaults implementation requests to patch-producing work", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(path.join(repoPath, "src"), { recursive: true });
  await fs.writeFile(path.join(repoPath, "src", "feature.js"), "export const flags = [];\n", "utf8");
  let branchCalls = 0;
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        assert.equal(request.promptKind, "coding-implementation-branch");
        branchCalls += 1;
        await fs.writeFile(path.join(request.run.repoPath, "src", "feature.js"), "export const flags = [\"vip\"];\n", "utf8");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: "Added VIP feature flag."
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Add VIP support to src/feature.js.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: false
    });

    const waitingForApproval = await waitFor(
      async () => {
        await service.runWorkerCycle(created.run.id);
        return service.getRun(created.run.id);
      },
      (details) => details.run.status === "waiting_for_approval"
    );
    assert.equal(waitingForApproval.run.status, "waiting_for_approval", JSON.stringify(waitingForApproval.summary.lastFailure));
    assert.equal(branchCalls, 1);
    const codingTask = waitingForApproval.tasks.find((task) => task.role === "coding-agent");
    assert.ok(codingTask);
    assert.match(codingTask.output?.summary ?? "", /repo edit proposal/);
    const proposed = JSON.parse((await service.readArtifact(created.run.id, "work/proposed-edits.json")).content) as {
      edits: Array<{ path: string }>;
    };
    assert.deepEqual(proposed.edits.map((edit) => edit.path), ["src/feature.js"]);
    assert.match((await service.readArtifact(created.run.id, "work/proposed-diff.patch")).content, /vip/);
    assert.equal((await fs.readFile(path.join(repoPath, "src", "feature.js"), "utf8")), "export const flags = [];\n");
    assert.equal(waitingForApproval.approvals.some((approval) => approval.actionType === "repo-write"), true);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent coding rejects docs-only patches for app implementation requests", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(repoPath, { recursive: true });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Phigure\n\nBaseline.\n", "utf8");
  let branchCalls = 0;
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        assert.equal(request.promptKind, "coding-implementation-branch");
        branchCalls += 1;
        const readmePath = path.join(request.run.repoPath, "README.md");
        const content = await fs.readFile(readmePath, "utf8");
        await fs.writeFile(readmePath, `${content}\nPrototype notes only.\n`, "utf8");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: "Updated README.md with prototype notes."
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Build the first iOS prototype under apps/ios with launch and onboarding screens.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    const failed = await waitFor(
      async () => {
        await service.runWorkerCycle(created.run.id);
        return service.getRun(created.run.id);
      },
      (details) => details.run.status === "failed"
    );
    assert.equal(failed.run.status, "failed", JSON.stringify(failed.summary.lastFailure));
    assert.ok(branchCalls >= 2);
    const verification = JSON.parse((await service.readArtifact(created.run.id, "evals/single-agent-verification.json")).content) as {
      findings: string[];
    };
    assert.ok(verification.findings.some((finding) => finding.includes("Implementation request only changed documentation")));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent coding rejects no-op patches that miss requested code symbols", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(path.join(repoPath, "src"), { recursive: true });
  await fs.writeFile(
    path.join(repoPath, "src", "readiness.js"),
    [
      "\"use strict\";",
      "",
      "function summarizeRelease(checks) {",
      "  return { total: checks.length };",
      "}",
      "",
      "module.exports = { summarizeRelease };",
      ""
    ].join("\n"),
    "utf8"
  );
  await fs.writeFile(
    path.join(repoPath, "test-readiness.js"),
    "const { summarizeRelease } = require('./src/readiness');\nif (summarizeRelease([]).total !== 0) process.exit(1);\n",
    "utf8"
  );
  const unchangedReadiness = await fs.readFile(path.join(repoPath, "src", "readiness.js"), "utf8");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coding-implementation-branch") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-model",
            text: "No file edits were needed."
          };
        }
        assert.equal(request.promptKind, "coding-implementation");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify({
            status: "patch",
            summary: "Only normalize existing whitespace.",
            rationale: ["Exercise no-op feature coverage rejection."],
            risks: [],
            edits: [
              {
                path: "src/readiness.js",
                content: unchangedReadiness,
                rationale: "No effective change."
              }
            ]
          })
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Expand src/readiness.js so it exports buildReleaseCockpit(checks, options) in addition to summarizeRelease.",
      repoPath,
      verifier: {
        command: ["node", "test-readiness.js"]
      },
      requestExternalWrite: true
    });

    const failed = await waitFor(
      async () => {
        await service.runWorkerCycle(created.run.id);
        return service.getRun(created.run.id);
      },
      (details) => details.run.status === "failed"
    );
    assert.equal(failed.run.status, "failed", JSON.stringify(failed.summary.lastFailure));
    assert.equal(failed.approvals.some((approval) => approval.actionType === "repo-write"), false);
    const verification = JSON.parse((await service.readArtifact(created.run.id, "evals/single-agent-verification.json")).content) as {
      checks: Record<string, unknown>;
      findings: string[];
    };
    assert.equal(verification.checks.repoWriteHasEffectiveChanges, false);
    assert.equal(verification.checks.requestedCodeSymbolsPresent, false);
    assert.ok(verification.findings.some((finding) => finding.includes("proposed patch does not change repository content")));
    assert.ok(verification.findings.some((finding) => finding.includes("buildReleaseCockpit")));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent coding rejects iOS buildable project scaffolds without project markers", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(repoPath, { recursive: true });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Phigure\n\nBaseline.\n", "utf8");
  let branchCalls = 0;
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        assert.equal(request.promptKind, "coding-implementation-branch");
        branchCalls += 1;
        const appPath = path.join(request.run.repoPath, "apps", "ios", "Phigure", "PhigureApp.swift");
        await fs.mkdir(path.dirname(appPath), { recursive: true });
        await fs.writeFile(
          appPath,
          "import SwiftUI\n\n@main\nstruct PhigureApp: App {\n    var body: some Scene {\n        WindowGroup {\n            Text(\"Phigure\")\n        }\n    }\n}\n",
          "utf8"
        );
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: "Created loose Swift app files."
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: [
        "Scaffold Native iOS App Shell under apps/ios using SwiftUI.",
        "Definition of done: The iOS app has a buildable native project structure, a launch/root view, and shared model contracts.",
        "Verification: Run the relevant iOS build or project validation command available in the workspace."
      ].join("\n"),
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    const failed = await waitFor(
      async () => {
        await service.runWorkerCycle(created.run.id);
        return service.getRun(created.run.id);
      },
      (details) => details.run.status === "failed"
    );
    assert.equal(failed.run.status, "failed", JSON.stringify(failed.summary.lastFailure));
    assert.equal(failed.approvals.some((approval) => approval.actionType === "repo-write"), false);
    assert.ok(branchCalls >= 2);
    const verification = JSON.parse((await service.readArtifact(created.run.id, "evals/single-agent-verification.json")).content) as {
      checks: Record<string, unknown>;
      findings: string[];
    };
    assert.equal(verification.checks.iosBuildableProjectStructurePresent, false);
    assert.ok(verification.findings.some((finding) => finding.includes("iOS buildable project request produced Swift files")));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent coding accepts Xcode project-only repairs for buildable iOS requests", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(path.join(repoPath, "apps", "ios", "Phigure.xcodeproj"), { recursive: true });
  await fs.mkdir(path.join(repoPath, "apps", "ios", "Phigure", "Views"), { recursive: true });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Phigure\n", "utf8");
  await fs.writeFile(path.join(repoPath, "apps", "ios", "Phigure.xcodeproj", "project.pbxproj"), "// broken project\n", "utf8");
  await fs.writeFile(path.join(repoPath, "apps", "ios", "Phigure", "Views", "LaunchView.swift"), "import SwiftUI\n", "utf8");

  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        assert.equal(request.promptKind, "coding-implementation-branch");
        const projectFile = path.join(request.run.repoPath, "apps", "ios", "Phigure.xcodeproj", "project.pbxproj");
        await fs.writeFile(projectFile, "// fixed project wiring\n", "utf8");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: "Fixed Xcode project wiring."
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Fix apps/ios/Phigure.xcodeproj/project.pbxproj so the native iOS app has a buildable Xcode project structure.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    const waitingForApproval = await waitFor(
      async () => {
        await service.runWorkerCycle(created.run.id);
        return service.getRun(created.run.id);
      },
      (details) => details.run.status === "waiting_for_approval"
    );
    assert.equal(waitingForApproval.run.status, "waiting_for_approval", JSON.stringify(waitingForApproval.summary.lastFailure));
    const verification = JSON.parse((await service.readArtifact(created.run.id, "evals/single-agent-verification.json")).content) as {
      checks: Record<string, unknown>;
      findings: string[];
    };
    assert.equal(verification.checks.iosBuildableProjectStructurePresent, true);
    assert.equal(verification.findings.some((finding) => finding.includes("iOS buildable project request produced Swift files")), false);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent coding validates proposed patch on disposable copy before approval", async () => {
  const baseDir = await createTestBaseDir();
  const repoFile = path.join(baseDir, "repo", "README.md");
  await fs.writeFile(repoFile, "# Original\n", "utf8");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: createCodingEditGateway("# Updated By Disposable Validation\n")
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Update README.md with the requested marker.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "const fs=require('fs'); process.exit(fs.readFileSync('README.md','utf8').includes('Updated By Disposable Validation') ? 0 : 1);"]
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
    const completed = await service.approveCheckpoint(approval.id, humanReviewedApproval("Approved disposable-validated patch."));
    assert.equal(completed.run.status, "completed");
    assert.match(await fs.readFile(repoFile, "utf8"), /Updated By Disposable Validation/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("small coding runs fail instead of requesting approval for empty patch bundles", async () => {
  const baseDir = await createTestBaseDir();
  await fs.writeFile(path.join(baseDir, "repo", "README.md"), "# Original\n", "utf8");
  const service = await createHarnessService(baseDir, {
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

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Update README.md but return no edits.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "failed");
    assert.equal(created.approvals.some((approval) => approval.actionType === "repo-write"), false);
    assert.match(created.summary.lastFailure?.reason ?? "", /repo-write-bundle-empty|verifier-failed|single-agent-verification-failed/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("misrouted explicit read-only audit does not enter repair loop for no-op verifier", async () => {
  const baseDir = await createTestBaseDir();
  await fs.writeFile(path.join(baseDir, "repo", "README.md"), "# Audit Target\n", "utf8");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coding-noop-verification") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-model",
            text: JSON.stringify({
              status: "passed",
              summary: "The read-only audit claim is supported by cited repository evidence.",
              evidence: [path.join(baseDir, "repo", "README.md")],
              findings: []
            })
          };
        }
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify({
            status: "already-satisfied",
            summary: "The requested read-only audit was completed from repository inspection.",
            rationale: ["The goal explicitly forbids modification."],
            risks: [],
            evidence: [path.join(baseDir, "repo", "README.md")],
            edits: []
          })
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Perform a read-only audit for planning context. Do not modify files, install packages, or create commits.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "completed");
    assert.equal(created.run.repairCount, 0);
    const verificationOutput = await service.readArtifact(created.run.id, "evals/single-agent-verification.json").then((artifact) => artifact.content);
    assert.doesNotMatch(verificationOutput, /already-satisfied requires a meaningful verifier command/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("repo-write approval is blocked when disposable patch validation fails", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(path.join(repoPath, "src", "api"), { recursive: true });
  const cssModule = path.join(repoPath, "src", "api", "shell-css.ts");
  await fs.writeFile(cssModule, "export const SHELL_CSS = `\\n.chat-text { color: white; }\\n`;\\n", "utf8");
  await fs.writeFile(
    path.join(repoPath, "package.json"),
    `${JSON.stringify(
      {
        name: "fixture",
        scripts: {
          build: "node -e \"require('fs').readFileSync('src/api/shell-css.ts','utf8').includes('color: white') || process.exit(2)\""
        }
      },
      null,
      2
    )}\n`,
    "utf8"
  );
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify({
            summary: "Replace the UI CSS module incorrectly.",
            rationale: ["Exercise disposable validation before approval."],
            risks: ["Raw CSS would break the TypeScript build."],
            edits: [
              {
                path: "src/api/shell-css.ts",
                content: "export const SHELL_CSS = `\\n.chat-text { color: red; }\\n`;\\n",
                rationale: "Syntactically valid fixture edit that should fail package build validation."
              }
            ]
          })
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Fix dashboard chat CSS formatting.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "failed");
    assert.equal(created.approvals.some((approval) => approval.actionType === "repo-write"), false);
    assert.match(created.summary.lastFailure?.reason ?? "", /single-agent-verification-failed/);
    assert.match(await fs.readFile(cssModule, "utf8"), /export const SHELL_CSS/);
    const validation = JSON.parse((await service.readArtifact(created.run.id, "evals/repo-write-validation.json")).content) as {
      status: string;
      commands: Array<{ command: string[]; status: string }>;
    };
    assert.equal(validation.status, "failed");
    assert.ok(validation.commands.some((command) => command.command.join(" ") === "npm run build" && command.status === "failed"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent coding can complete when requested change is already satisfied", async () => {
  const baseDir = await createTestBaseDir();
  await fs.writeFile(path.join(baseDir, "repo", "README.md"), "# Already Updated\n", "utf8");
  let calls = 0;
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coding-implementation-branch") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-model",
            text: "No branch edits were made."
          };
        }
        calls += 1;
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify(
            calls === 1
              ? {
                  status: "patch",
                  summary: "No edits returned on first pass.",
                  rationale: [],
                  risks: [],
                  evidence: [],
                  edits: []
                }
              : calls === 2
                ? {
                    status: "already-satisfied",
                    summary: "README already contains the requested heading.",
                    rationale: ["The current repository content already satisfies the requested change."],
                    risks: [],
                    evidence: [
                      {
                        path: "README.md",
                        line: 1,
                        summary: "README starts with the requested heading.",
                        excerpt: "# Already Updated"
                      }
                    ],
                    edits: []
                  }
                : {
                    status: "passed",
                    summary: "README.md already starts with the requested heading.",
                    findings: [],
                    evidence: ["README.md:1 - # Already Updated"]
                  }
          )
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Update README.md so it starts with # Already Updated.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "const fs = require('fs'); process.exit(fs.readFileSync('README.md', 'utf8').startsWith('# Already Updated') ? 0 : 1);"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "completed");
    assert.equal(created.approvals.some((approval) => approval.actionType === "repo-write"), false);
    assert.equal(calls, 3);
    const finalSummary = await service.readArtifact(created.run.id, "final/summary.md").then((artifact) => artifact.content);
    assert.match(finalSummary, /already contains the requested heading/i);
    assert.match(finalSummary, /README\.md:1 - README starts with the requested heading/);
    assert.doesNotMatch(finalSummary, /\\[object Object\\]/);
    const reportSection = reportSectionSchema.parse(JSON.parse((await service.readArtifact(created.run.id, "final/report-section.json")).content));
    assert.equal(reportSection.schemaVersion, "report.section.v1");
    assert.equal(reportSection.status, "completed");
    assert.equal(reportSection.title, "Workflow Review");
    assert.match(reportSection.summary, /already contains the requested heading/i);
    assert.ok(reportSection.evidence.some((evidence) => evidence.artifactPath === "work/result.json"));
    assert.match((await service.readArtifact(created.run.id, "final/report-section.md")).content, /Workflow Review/);
    const noopVerification = JSON.parse((await service.readArtifact(created.run.id, "work/already-satisfied-verification.json")).content) as {
      status: string;
    };
    assert.equal(noopVerification.status, "passed");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent coding repairs false already-satisfied claims before approval", async () => {
  const baseDir = await createTestBaseDir();
  const repoFile = path.join(baseDir, "repo", "index.html");
  await fs.writeFile(repoFile, "<!doctype html><div class=\"thumb-wrap\"><img src=\"white-logo.svg\"></div>\n", "utf8");
  let calls = 0;
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coding-implementation-branch") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-model",
            text: "No branch edits were made."
          };
        }
        calls += 1;
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify(
            calls === 1
              ? {
                  status: "already-satisfied",
                  summary: "index.html already uses dark backgrounds for white SVG thumbnails.",
                  rationale: ["The gallery has thumbnail markup."],
                  risks: [],
                  evidence: [
                    {
                      path: "index.html",
                      line: 1,
                      summary: "Thumbnail markup is present.",
                      excerpt: "thumb-wrap"
                    }
                  ],
                  edits: []
                }
              : calls === 2
                ? {
                    status: "passed",
                    summary: "index.html appears to define a dark thumbnail class.",
                    evidence: ["index.html contains .thumb-wrap--dark."],
                    findings: []
                  }
                : {
                    status: "patch",
                    summary: "Add dark backgrounds for white SVG thumbnails.",
                    rationale: ["The no-op verifier found the requested behavior missing."],
                    risks: [],
                    evidence: ["index.html was the explicitly requested target file."],
                    edits: [
                      {
                        path: "index.html",
                        content: "<!doctype html><style>.thumb-wrap--dark{background:#111827}</style><div class=\"thumb-wrap thumb-wrap--dark\"><img src=\"white-logo.svg\"></div>\n",
                        rationale: "Add a dark thumbnail background class and apply it to the white SVG thumbnail."
                      }
                    ]
                  }
          )
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Update index.html so white SVG thumbnails use a dark background.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval");
    assert.equal(calls, 3);
    const noopVerification = JSON.parse((await service.readArtifact(created.run.id, "work/already-satisfied-verification.json")).content) as {
      status: string;
      findings: string[];
    };
    assert.equal(noopVerification.status, "passed");
    const repairRequest = JSON.parse((await service.readArtifact(created.run.id, "work/repair-request.json")).content) as {
      findings: string[];
    };
    assert.ok(repairRequest.findings.some((finding) => /meaningful verifier command/.test(finding)));
    const proposed = JSON.parse((await service.readArtifact(created.run.id, "work/proposed-edits.json")).content) as {
      status: string;
      edits: Array<{ path: string; content: string }>;
    };
    assert.equal(proposed.status, "patch");
    assert.match(proposed.edits.find((edit) => edit.path === "index.html")?.content ?? "", /thumb-wrap--dark/);
    assert.equal(created.approvals[0]?.actionType, "repo-write");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent coding retries patch hunks and requires full-file edits", async () => {
  const baseDir = await createTestBaseDir();
  const repoFile = path.join(baseDir, "repo", "README.md");
  await fs.writeFile(repoFile, "# Original\n", "utf8");
  let calls = 0;
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        calls += 1;
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify(
            calls === 1
              ? {
                  status: "patch",
                  summary: "Return a patch hunk by mistake.",
                  rationale: ["Exercise correction pass."],
                  risks: [],
                  evidence: [],
                  edits: [
                    {
                      path: "README.md",
                      content: "@@ README.md\n-# Original\n+# Updated\n",
                      rationale: "Invalid hunk format."
                    }
                  ]
                }
              : {
                  status: "patch",
                  summary: "Return full file content on correction.",
                  rationale: ["The corrected edit contains the whole file."],
                  risks: [],
                  evidence: [],
                  edits: [
                    {
                      path: "README.md",
                      content: "# Updated\n",
                      rationale: "Complete replacement content."
                    }
                  ]
                }
          )
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Update README.md to # Updated.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval");
    assert.equal(calls, 2);
    assert.equal(created.approvals[0].actionType, "repo-write");
    const proposed = JSON.parse((await service.readArtifact(created.run.id, "work/proposed-edits.json")).content) as {
      edits: Array<{ content: string }>;
    };
    assert.equal(proposed.edits[0].content, "# Updated\n");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("trusted auto-apply requires concrete patch evidence", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.writeFile(path.join(repoPath, "index.html"), "<div class=\"thumb-wrap\"><img src=\"github.svg\"></div>\n", "utf8");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify({
            status: "patch",
            summary: "Adjust thumbnail detection.",
            rationale: ["Exercise trusted auto-apply evidence gate."],
            risks: [],
            evidence: [],
            edits: [
              {
                path: "index.html",
                content: "<div class=\"thumb-wrap thumb-wrap--dark\"><img src=\"github.svg\"></div>\n",
                rationale: "Apply dark thumbnail class."
              }
            ]
          })
        };
      }
    }
  });

  try {
    const created = await service.createCoordinatorRun({
      request: "Project: TestSite\n\nUpdate index.html so white SVG thumbnails use dark backgrounds.",
      workflowTemplateId: "single-agent-coding",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true,
      autoApplyRepoWrite: true,
      metadata: {
        trustedRepoWrite: {
          autoApplyRepoWrite: true,
          senderEmail: "paul@example.com",
          senderTrusted: true,
          projectPath: repoPath,
          projectTrusted: true,
          maxFiles: 5,
          maxContentBytes: 50000
        }
      }
    });

    assert.equal(created.run.status, "waiting_for_approval");
    assert.equal(created.approvals.length, 1);
    assert.equal(created.approvals[0].status, "pending");
    assert.equal(created.approvals[0].timestamps.decidedBy, undefined);
    const fileContent = await fs.readFile(path.join(repoPath, "index.html"), "utf8");
    assert.doesNotMatch(fileContent, /thumb-wrap--dark/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("trusted auto-apply can approve verified code patches within limits", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(path.join(repoPath, "src"), { recursive: true });
  await fs.writeFile(path.join(repoPath, "src", "app.ts"), "export const value = \"old\";\n", "utf8");
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], {
    cwd: repoPath,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.invalid",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.invalid"
    }
  });
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify({
            status: "patch",
            summary: "Update app value.",
            rationale: ["Exercise trusted auto-apply for a non-documentation code patch."],
            risks: ["The branch diff still requires disposable-copy validation and human approval before it can be applied to the active checkout."],
            evidence: ["src/app.ts currently exports the old value and should export the new value."],
            verification: ["node -e process.exit(0) passed."],
            inspectionConcerns: [
              "npm run test:perf failed once at 223.2ms against a 180ms threshold, then passed on rerun.",
              "prioritizeTickets uses wall-clock time for sla_at_risk, so future tests near the 30-minute boundary should keep a buffer or use now-aware helpers."
            ],
            recommendedNextSteps: ["Tune the performance threshold or record a larger timing sample before relying on this benchmark."],
            edits: [
              {
                path: "src/app.ts",
                content: "export const value = \"new\";\n",
                rationale: "Update the exported value."
              }
            ]
          })
        };
      }
    }
  });

  try {
    const created = await service.createCoordinatorRun({
      request: "Update src/app.ts to export the new value. Final report must include the verification result, commit hash if committed, and clean worktree status.",
      workflowTemplateId: "single-agent-coding",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true,
      autoApplyRepoWrite: true,
      metadata: {
        trustedRepoWrite: {
          autoApplyRepoWrite: true,
          senderEmail: "paul@example.com",
          senderTrusted: true,
          projectPath: repoPath,
          projectTrusted: true,
          maxFiles: 5,
          maxContentBytes: 50000
        }
      }
    });

    assert.equal(created.run.status, "completed", JSON.stringify(created.summary.lastFailure));
    assert.equal(created.approvals.length, 1);
    assert.equal(created.approvals[0].status, "approved");
    assert.equal(created.approvals[0].timestamps.decidedBy, "coordinator");
    assert.match(created.approvals[0].reviewerDecision ?? "", /coordinatorInspection=needs_attention/);
    assert.match(await fs.readFile(path.join(repoPath, "src", "app.ts"), "utf8"), /"new"/);
    const summary = (await service.readArtifact(created.run.id, "final/summary.md")).content;
    assert.match(summary, /## Inspection/);
    assert.match(summary, /Status: needs attention/);
    assert.match(summary, /I found advisory follow-up items after the patch passed validation/);
    assert.match(summary, /npm run test:perf failed once at 223\.2ms/);
    assert.match(summary, /Tune the performance threshold or record a larger timing sample/);
    assert.match(summary, /Review residual risk: npm run test:perf failed once at 223\.2ms/);
    assert.match(summary, /Stabilize or widen the noisy performance check/);
    assert.match(summary, /Make the time-sensitive path deterministic in tests/);
    assert.match(summary, /Approval: repo-write approved and applied/);
    assert.match(summary, /Review the approval history in Run details/);
    assert.doesNotMatch(summary, /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    assert.doesNotMatch(summary, /Run completed after approval approval_/);
    assert.match(summary, /## Completion Contract/);
    assert.match(summary, /Status: unmet/);
    assert.match(summary, /Commit evidence requested: unmet/);
    assert.match(summary, /Clean worktree requested: unmet/);
    assert.match(summary, /git status --short: 1 changed file\(s\)/);
    assert.match(summary, /evals\/repo-write-completion-contract\.json/);
    assert.match(summary, /## Recommended Next Steps/);
    assert.doesNotMatch(summary, /Run a broader integration check if this change affects workflows beyond the focused verifier/);
    assert.doesNotMatch(summary, /human approval before it can be applied to the active checkout/);
    assert.match(summary, /evals\/patch-inspection\.json/);
    const contract = JSON.parse((await service.readArtifact(created.run.id, "evals/repo-write-completion-contract.json")).content) as {
      requirements: { commitEvidence: boolean; cleanWorktree: boolean };
      status: string;
      git: { changedFiles: string[] };
      findings: string[];
    };
    assert.equal(contract.requirements.commitEvidence, true);
    assert.equal(contract.requirements.cleanWorktree, true);
    assert.equal(contract.status, "unmet");
    assert.deepEqual(contract.git.changedFiles, ["M src/app.ts"]);
    assert.ok(contract.findings.some((finding) => finding.includes("Commit evidence was requested")));
    assert.ok(contract.findings.some((finding) => finding.includes("Clean worktree status was requested")));
    const inspection = JSON.parse((await service.readArtifact(created.run.id, "evals/patch-inspection.json")).content) as {
      concerns: string[];
      recommendedNextSteps: string[];
      recommendationSources: Array<{ source: string; text: string }>;
    };
    assert.ok(inspection.concerns.some((concern) => concern.includes("npm run test:perf failed once")));
    assert.ok(inspection.recommendedNextSteps.some((step) => step.includes("Tune the performance threshold")));
    assert.ok(inspection.recommendedNextSteps.some((step) => step.includes("Make the time-sensitive path deterministic")));
    assert.ok(inspection.recommendationSources.some((step) =>
      step.source === "residual-risk" &&
      step.text.includes("npm run test:perf failed once")
    ));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("trusted auto-apply ignores inspect-only file mentions when checking named-file coverage", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(path.join(repoPath, "test"), { recursive: true });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Fixture\n", "utf8");
  await fs.writeFile(path.join(repoPath, "package.json"), "{\"scripts\":{\"verify\":\"node --test\"}}\n", "utf8");
  await fs.writeFile(path.join(repoPath, "test", "prioritizer.test.js"), "\"use strict\";\n", "utf8");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify({
            status: "patch",
            summary: "Add live validation README note and assertion.",
            rationale: ["Exercise trusted auto-apply with operational file mentions."],
            risks: [],
            evidence: [
              "README.md needs the validation note.",
              "test/prioritizer.test.js is the existing obvious test file."
            ],
            edits: [
              {
                path: "README.md",
                content: "# Fixture\n\n## Live status validation\n\nThis run is for UI status validation.\n",
                rationale: "Add the requested validation note."
              },
              {
                path: "test/prioritizer.test.js",
                content: [
                  "\"use strict\";",
                  "",
                  "const assert = require(\"node:assert/strict\");",
                  "const fs = require(\"node:fs\");",
                  "const path = require(\"node:path\");",
                  "const test = require(\"node:test\");",
                  "",
                  "test(\"documents the live status validation note\", () => {",
                  "  const readme = fs.readFileSync(path.join(__dirname, \"..\", \"README.md\"), \"utf8\");",
                  "  assert.match(readme, /^## Live status validation$/m);",
                  "  assert.match(readme, /UI status validation/);",
                  "});",
                  ""
                ].join("\n"),
                rationale: "Add a minimal assertion against README.md."
              }
            ]
          })
        };
      }
    }
  });

  try {
    const created = await service.createCoordinatorRun({
      request: [
        "Title: Add live validation README note.",
        "Disposable live validation run for coordinator trust/status UI.",
        "Before editing, inspect README.md, package.json, and test/prioritizer.test.js from the actual repo.",
        "Add a short README note titled exactly `Live status validation` that mentions this run is for UI status validation.",
        "Because test/prioritizer.test.js is an obvious existing test file, add one minimal assertion that confirms the README note exists.",
        "Prefer changing only README.md and test/prioritizer.test.js; do not touch unrelated files.",
        "Run npm run verify after the edit and report changed files."
      ].join(" "),
      workflowTemplateId: "single-agent-coding",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true,
      autoApplyRepoWrite: true,
      metadata: {
        trustedRepoWrite: {
          autoApplyRepoWrite: true,
          senderEmail: "dashboard-user",
          senderTrusted: true,
          projectPath: repoPath,
          projectTrusted: true,
          maxFiles: 5,
          maxContentBytes: 50000
        }
      }
    });

    assert.equal(created.run.status, "completed", JSON.stringify(created.summary.lastFailure));
    assert.equal(created.approvals.length, 1);
    assert.equal(created.approvals[0].status, "approved");
    assert.equal(created.approvals[0].timestamps.decidedBy, "coordinator");
    assert.match(await fs.readFile(path.join(repoPath, "README.md"), "utf8"), /Live status validation/);
    assert.match(await fs.readFile(path.join(repoPath, "test", "prioritizer.test.js"), "utf8"), /readFileSync/);
    assert.equal(await fs.readFile(path.join(repoPath, "package.json"), "utf8"), "{\"scripts\":{\"verify\":\"node --test\"}}\n");
    const inspection = JSON.parse((await service.readArtifact(created.run.id, "evals/patch-inspection.json")).content) as {
      status: string;
      requestCoverage: { explicitGoalPaths: string[]; missingExplicitGoalPaths: string[] };
    };
    assert.equal(inspection.status, "passed");
    assert.ok(inspection.requestCoverage.explicitGoalPaths.includes("test/prioritizer.test.js"));
    assert.ok(!inspection.requestCoverage.explicitGoalPaths.includes("package.json"));
    assert.deepEqual(inspection.requestCoverage.missingExplicitGoalPaths, []);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("trusted auto-apply is blocked when coordinator inspection finds a named-file coverage gap", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(path.join(repoPath, "src"), { recursive: true });
  await fs.writeFile(path.join(repoPath, "src", "app.ts"), "export const appValue = \"old\";\n", "utf8");
  await fs.writeFile(path.join(repoPath, "src", "api.ts"), "export const apiValue = \"old\";\n", "utf8");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify({
            status: "patch",
            summary: "Update only app value.",
            rationale: ["Exercise coordinator inspection coverage."],
            risks: [],
            evidence: ["src/app.ts and src/api.ts currently export old values."],
            edits: [
              {
                path: "src/app.ts",
                content: "export const appValue = \"new\";\n",
                rationale: "Update one exported value."
              }
            ]
          })
        };
      }
    }
  });

  try {
    const created = await service.createCoordinatorRun({
      request: "Update src/app.ts and src/api.ts to export the new value.",
      workflowTemplateId: "single-agent-coding",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true,
      autoApplyRepoWrite: true,
      metadata: {
        trustedRepoWrite: {
          autoApplyRepoWrite: true,
          senderEmail: "paul@example.com",
          senderTrusted: true,
          projectPath: repoPath,
          projectTrusted: true,
          maxFiles: 5,
          maxContentBytes: 50000
        }
      }
    });

    assert.equal(created.run.status, "failed", JSON.stringify(created.summary.lastFailure));
    assert.equal(created.approvals.some((approval) => approval.actionType === "repo-write"), false);
    assert.equal(await fs.readFile(path.join(repoPath, "src", "app.ts"), "utf8"), "export const appValue = \"old\";\n");
    const inspection = JSON.parse((await service.readArtifact(created.run.id, "evals/patch-inspection.json")).content) as {
      status: string;
      summary: string;
      requestCoverage: { missingExplicitGoalPaths: string[] };
      recommendedNextSteps: string[];
    };
    assert.equal(inspection.status, "failed");
    assert.match(inspection.summary, /^I found request-coverage gaps/);
    assert.deepEqual(inspection.requestCoverage.missingExplicitGoalPaths, ["src/api.ts"]);
    assert.ok(inspection.recommendedNextSteps.some((step) => step.includes("src/api.ts")));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent coding chunks oversized repo-write proposals before trusted auto-apply", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(path.join(repoPath, "src"), { recursive: true });
  for (let index = 0; index < 13; index += 1) {
    await fs.writeFile(path.join(repoPath, "src", `file-${String(index).padStart(2, "0")}.txt`), "old\n", "utf8");
  }
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify({
            status: "patch",
            summary: "Update thirteen files.",
            rationale: ["Exercise chunked repo-write approval."],
            risks: [],
            evidence: ["All thirteen src files currently contain old and should contain new."],
            edits: Array.from({ length: 13 }, (_, index) => ({
              path: `src/file-${String(index).padStart(2, "0")}.txt`,
              content: "new\n",
              rationale: "Update fixture content."
            }))
          })
        };
      }
    }
  });

  try {
    const created = await service.createCoordinatorRun({
      request: [
        "Update the thirteen fixture files from old to new.",
        "",
        `Files allowed: ${path.join(repoPath, "src", "**")}`
      ].join("\n"),
      workflowTemplateId: "single-agent-coding",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true,
      autoApplyRepoWrite: true,
      metadata: {
        trustedRepoWrite: {
          autoApplyRepoWrite: true,
          senderEmail: "paul@example.com",
          senderTrusted: true,
          projectPath: repoPath,
          projectTrusted: true,
          maxFiles: 12,
          maxContentBytes: 50000
        }
      }
    });

    assert.equal(created.run.status, "completed", JSON.stringify(created.summary.lastFailure));
    assert.equal(created.approvals.length, 1);
    assert.equal(created.approvals[0].status, "approved");
    assert.equal(created.approvals[0].timestamps.decidedBy, "coordinator");
    const chunks = JSON.parse((await service.readArtifact(created.run.id, "work/repo-write-chunks.json")).content) as {
      chunks: Array<{ fileCount: number }>;
    };
    assert.deepEqual(chunks.chunks.map((chunk) => chunk.fileCount), [12, 1]);
    for (let index = 0; index < 13; index += 1) {
      assert.equal(await fs.readFile(path.join(repoPath, "src", `file-${String(index).padStart(2, "0")}.txt`), "utf8"), "new\n");
    }
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent coding expands exact replacements for large file edits", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(path.join(repoPath, "src", "api"), { recursive: true });
  const shellFile = path.join(repoPath, "src", "api", "shell-js.ts");
  const oldBlock = [
    "function messageHtml(event) {",
    "  return escapeHtml(event.content);",
    "}"
  ].join("\n");
  const newBlock = [
    "function messageHtml(event) {",
    "  return renderMarkdown(event.content);",
    "}"
  ].join("\n");
  await fs.writeFile(
    shellFile,
    `export const SHELL_JS = \`\n${oldBlock}\n${"// filler\\n".repeat(4000)}\`;\n`,
    "utf8"
  );
  await fs.writeFile(
    path.join(repoPath, "package.json"),
    `${JSON.stringify(
      {
        name: "fixture",
        scripts: {
          build: "node -e \"const c=require('fs').readFileSync('src/api/shell-js.ts','utf8'); process.exit(c.includes('renderMarkdown(event.content)') ? 0 : 2)\""
        }
      },
      null,
      2
    )}\n`,
    "utf8"
  );
  let calls = 0;
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        calls += 1;
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify(
            calls === 1
              ? {
                  status: "patch",
                  summary: "Return a partial large file replacement by mistake.",
                  rationale: ["Exercise structural correction pass."],
                  risks: [],
                  evidence: [],
                  edits: [
                    {
                      path: "src/api/shell-js.ts",
                      content: newBlock,
                      rationale: "Invalid partial content for a large TypeScript module."
                    }
                  ]
                }
              : {
                  status: "patch",
                  summary: "Return exact replacement for the large shell file.",
                  rationale: ["The runtime can expand exact replacements into a full-file patch bundle."],
                  risks: [],
                  evidence: [],
                  edits: [
                    {
                      path: "src/api/shell-js.ts",
                      replacements: [
                        {
                          oldText: oldBlock,
                          newText: newBlock
                        }
                      ],
                      rationale: "Exact localized replacement."
                    }
                  ]
                }
          )
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Fix dashboard shell markdown rendering in the chat message path.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval");
    assert.equal(calls, 2);
    const proposed = JSON.parse((await service.readArtifact(created.run.id, "work/proposed-edits.json")).content) as {
      edits: Array<{ path: string; content: string }>;
    };
    assert.equal(proposed.edits[0].path, "src/api/shell-js.ts");
    assert.match(proposed.edits[0].content, /export const SHELL_JS/);
    assert.match(proposed.edits[0].content, /renderMarkdown\(event\.content\)/);
    assert.match(proposed.edits[0].content, /filler/);
    assert.equal(created.approvals[0].actionType, "repo-write");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent coding runs branch-backed workers in an isolated worktree", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  const largeBody = `# Original\n\n${"Large tracked file line.\n".repeat(14000)}`;
  await fs.writeFile(path.join(repoPath, "README.md"), largeBody, "utf8");
  await fs.writeFile(
    path.join(repoPath, "package.json"),
    `${JSON.stringify(
      {
        name: "fixture",
        scripts: {
          build: "node -e \"require('fs').readFileSync('README.md','utf8').includes('Branch Worker') || process.exit(2)\""
        }
      },
      null,
      2
    )}\n`,
    "utf8"
  );
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], {
    cwd: repoPath,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.invalid",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.invalid"
    }
  });
  await fs.writeFile(path.join(repoPath, "README.md"), `${largeBody}\nCurrent dirty baseline.\n`, "utf8");

  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        assert.equal(request.promptKind, "coding-implementation-branch");
        assert.equal(request.sandbox, "workspace-write");
        assert.equal(request.fullAuto, true);
        assert.notEqual(request.run.repoPath, repoPath);
        const readmePath = path.join(request.run.repoPath, "README.md");
        const content = await fs.readFile(readmePath, "utf8");
        assert.match(content, /Current dirty baseline/);
        await fs.writeFile(readmePath, `${content}\nBranch Worker changed this.\n`, "utf8");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: "Updated README.md and verified the fixture build."
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Update README.md with a Branch Worker note.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval");
    assert.match(await fs.readFile(path.join(repoPath, "README.md"), "utf8"), /Current dirty baseline/);
    assert.doesNotMatch(await fs.readFile(path.join(repoPath, "README.md"), "utf8"), /Branch Worker changed this/);
    const branchState = JSON.parse((await service.readArtifact(created.run.id, "work/branch-worktree.json")).content) as {
      branchName: string;
      worktreePath: string;
      changedFiles: string[];
    };
    assert.match(branchState.branchName, new RegExp(created.run.id));
    assert.deepEqual(branchState.changedFiles, ["README.md"]);
    assert.match((await service.readArtifact(created.run.id, "work/branch-diff.patch")).content, /Branch Worker changed this/);
    const proposed = JSON.parse((await service.readArtifact(created.run.id, "work/proposed-edits.json")).content) as {
      edits: Array<{ path: string; content: string }>;
    };
    assert.equal(proposed.edits[0].path, "README.md");
    assert.match(proposed.edits[0].content, /Current dirty baseline/);
    assert.match(proposed.edits[0].content, /Branch Worker changed this/);
    assert.ok(Buffer.byteLength(proposed.edits[0].content, "utf8") > 262144);
    assert.equal(created.approvals[0].actionType, "repo-write");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent coding branch worktree includes untracked source files in the baseline", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n", "utf8");
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["add", "README.md"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], {
    cwd: repoPath,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.invalid",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.invalid"
    }
  });
  await fs.mkdir(path.join(repoPath, "apps", "ios", "Phigure.xcodeproj"), { recursive: true });
  await fs.mkdir(path.join(repoPath, "apps", "ios", "Phigure", "Views"), { recursive: true });
  await fs.writeFile(path.join(repoPath, "apps", "ios", "Phigure.xcodeproj", "project.pbxproj"), "// untracked project\n", "utf8");
  await fs.writeFile(path.join(repoPath, "apps", "ios", "Phigure", "Views", "LaunchView.swift"), "import SwiftUI\n", "utf8");

  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        assert.equal(request.promptKind, "coding-implementation-branch");
        assert.notEqual(request.run.repoPath, repoPath);
        assert.equal(await fs.readFile(path.join(request.run.repoPath, "apps", "ios", "Phigure.xcodeproj", "project.pbxproj"), "utf8"), "// untracked project\n");
        assert.equal(await fs.readFile(path.join(request.run.repoPath, "apps", "ios", "Phigure", "Views", "LaunchView.swift"), "utf8"), "import SwiftUI\n");
        await fs.writeFile(path.join(request.run.repoPath, "README.md"), "# Original\n\nSaw untracked project files.\n", "utf8");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: "Verified untracked project files were present in the isolated worktree."
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Update README after inspecting the untracked iOS project.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval", JSON.stringify(created.summary.lastFailure));
    const branchState = JSON.parse((await service.readArtifact(created.run.id, "work/branch-worktree.json")).content) as {
      changedFiles: string[];
    };
    assert.deepEqual(branchState.changedFiles, ["README.md"]);
    assert.equal(await fs.stat(path.join(repoPath, "apps", "ios", "Phigure.xcodeproj", "project.pbxproj")).then(() => true), true);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent coding uses delegated filesAllowed as editable scope", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n", "utf8");
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["add", "README.md"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], {
    cwd: repoPath,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.invalid",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.invalid"
    }
  });
  await fs.mkdir(path.join(repoPath, "apps", "ios", "Phigure.xcodeproj"), { recursive: true });
  await fs.mkdir(path.join(repoPath, "apps", "ios", "Phigure", "Views"), { recursive: true });
  await fs.writeFile(path.join(repoPath, "apps", "ios", ".DS_Store"), "fixture", "utf8");
  await fs.writeFile(path.join(repoPath, "apps", "ios", "Phigure.xcodeproj", "project.pbxproj"), "// duplicated path wiring\n", "utf8");
  await fs.writeFile(path.join(repoPath, "apps", "ios", "Phigure", "Views", "LaunchView.swift"), "import SwiftUI\n", "utf8");
  let branchPrompt = "";

  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        assert.equal(request.promptKind, "coding-implementation-branch");
        branchPrompt = request.userPrompt;
        const projectPath = path.join(request.run.repoPath, "apps", "ios", "Phigure.xcodeproj", "project.pbxproj");
        await fs.writeFile(projectPath, "// fixed project wiring\n", "utf8");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: "Fixed the Xcode project wiring in the isolated worktree."
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: [
        "Track iOS project files and fix Xcode references.",
        `   Files allowed: ${path.join(repoPath, "apps", "ios", "Phigure.xcodeproj", "**")}, ${path.join(repoPath, "apps", "ios", "Phigure", "**")}, ${path.join(repoPath, "apps", "ios", ".DS_Store")}, ${path.join(repoPath, "apps", "ios", "README.md")}`
      ].join("\n"),
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval", JSON.stringify(created.summary.lastFailure));
    const editableScope = JSON.parse((await service.readArtifact(created.run.id, "work/editable-scope.json")).content) as {
      allowedFiles: string[];
      candidateFiles: string[];
      editableFiles: string[];
    };
    assert.ok(editableScope.allowedFiles.includes("apps/ios/Phigure.xcodeproj/**"));
    assert.ok(editableScope.allowedFiles.includes("apps/ios/Phigure/**"));
    assert.ok(editableScope.allowedFiles.includes("apps/ios/.DS_Store"));
    assert.ok(editableScope.candidateFiles.includes("apps/ios/Phigure.xcodeproj/project.pbxproj"));
    assert.ok(editableScope.candidateFiles.includes("apps/ios/Phigure/Views/LaunchView.swift"));
    assert.ok(editableScope.editableFiles.includes("apps/ios/Phigure.xcodeproj/project.pbxproj"));
    assert.match(branchPrompt, /apps\/ios\/Phigure\.xcodeproj\/project\.pbxproj/);
    assert.doesNotMatch(branchPrompt, /src\/orchestrator\/service\.ts/);
    const proposed = JSON.parse((await service.readArtifact(created.run.id, "work/proposed-edits.json")).content) as {
      edits: Array<{ path: string; content: string }>;
    };
    assert.deepEqual(proposed.edits.map((edit) => edit.path), ["apps/ios/Phigure.xcodeproj/project.pbxproj"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent coding validates aggregate repo-write patch after downstream task cards finish", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(path.join(repoPath, "src"), { recursive: true });
  await fs.mkdir(path.join(repoPath, "test"), { recursive: true });
  await fs.writeFile(
    path.join(repoPath, "src", "ticket-prioritizer.js"),
    `"use strict";\n\nfunction prioritizeTickets(tickets) {\n  if (!Array.isArray(tickets)) throw new TypeError("tickets must be an array");\n  return tickets;\n}\n\nmodule.exports = { prioritizeTickets };\n`,
    "utf8"
  );
  await fs.writeFile(
    path.join(repoPath, "test", "prioritizer.test.js"),
    `"use strict";\n\nconst test = require("node:test");\nconst assert = require("node:assert/strict");\nconst { prioritizeTickets } = require("../src/ticket-prioritizer");\n\ntest("keeps legacy prioritizeTickets export", () => {\n  assert.deepEqual(prioritizeTickets([{ id: "one" }]), [{ id: "one" }]);\n});\n`,
    "utf8"
  );
  await fs.writeFile(path.join(repoPath, "package.json"), `${JSON.stringify({ name: "fixture", scripts: { test: "node --test" } }, null, 2)}\n`, "utf8");
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], {
    cwd: repoPath,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.invalid",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.invalid"
    }
  });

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
              repoFindings: ["The fixture exposes a CommonJS ticket-prioritizer module."],
              candidateFiles: ["src/ticket-prioritizer.js", "test/prioritizer.test.js"],
              planSteps: ["Add the source helper.", "Add tests for the helper.", "Run package tests against the aggregate patch."],
              assumptions: ["The helper can be implemented in the existing module."],
              unknowns: ["No external dependencies are needed."],
              failureModes: ["Validating a downstream task-card patch alone would miss the source export."],
              requiredTests: ["npm test"],
              doNotTrustWithoutVerifying: ["Do not validate only the final task-card patch when prior task cards changed source."],
              taskCards: [
                {
                  id: "task-01",
                  title: "Add digest helper export",
                  dependencies: [],
                  filesAllowed: ["src/ticket-prioritizer.js"],
                  instructions: "Add buildCustomerImpactDigest and export it.",
                  definitionOfDone: ["The module exports buildCustomerImpactDigest."],
                  verification: ["npm test"]
                },
                {
                  id: "task-02",
                  title: "Add digest helper tests",
                  dependencies: ["task-01"],
                  filesAllowed: ["test/prioritizer.test.js"],
                  instructions: "Add tests that require buildCustomerImpactDigest.",
                  definitionOfDone: ["The tests fail if the helper is not exported."],
                  verification: ["npm test"]
                }
              ]
            })
          };
        }
        assert.equal(request.promptKind, "coding-implementation-branch");
        branchCalls += 1;
        if (branchCalls === 1) {
          await fs.writeFile(
            path.join(request.run.repoPath, "src", "ticket-prioritizer.js"),
            `"use strict";\n\nfunction prioritizeTickets(tickets) {\n  if (!Array.isArray(tickets)) throw new TypeError("tickets must be an array");\n  return tickets;\n}\n\nfunction buildCustomerImpactDigest(tickets) {\n  if (!Array.isArray(tickets)) throw new TypeError("tickets must be an array");\n  return { totalTickets: tickets.length };\n}\n\nmodule.exports = { buildCustomerImpactDigest, prioritizeTickets };\n`,
            "utf8"
          );
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-model",
            text: "Added the digest helper export."
          };
        }
        await fs.writeFile(
          path.join(request.run.repoPath, "test", "prioritizer.test.js"),
          `"use strict";\n\nconst test = require("node:test");\nconst assert = require("node:assert/strict");\nconst { buildCustomerImpactDigest, prioritizeTickets } = require("../src/ticket-prioritizer");\n\ntest("keeps legacy prioritizeTickets export", () => {\n  assert.deepEqual(prioritizeTickets([{ id: "one" }]), [{ id: "one" }]);\n});\n\ntest("exports buildCustomerImpactDigest", () => {\n  assert.deepEqual(buildCustomerImpactDigest([{ id: "one" }, { id: "two" }]), { totalTickets: 2 });\n});\n`,
          "utf8"
        );
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: "Added digest helper tests."
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Add buildCustomerImpactDigest and cover it with tests.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    const waiting = await waitFor(
      async () => {
        await service.runWorkerCycle(created.run.id);
        return service.getRun(created.run.id);
      },
      (details) => details.run.status === "waiting_for_approval" || ["completed", "failed", "canceled"].includes(details.run.status),
      { timeoutMs: 8000 }
    );
    assert.equal(waiting.run.status, "waiting_for_approval", JSON.stringify(waiting.summary.lastFailure));
    const taskCards = JSON.parse((await service.readArtifact(created.run.id, "tasks/task-cards.json")).content) as {
      cards: Array<{ id: string; status: string; dependencies: string[] }>;
      activeTaskId?: string;
    };
    assert.equal(branchCalls, 2, JSON.stringify(taskCards));
    assert.equal(waiting.run.repairCount, 0);
    const finalVerification = JSON.parse((await service.readArtifact(created.run.id, "evals/coding-verification.json")).content) as {
      taskCardVerification?: { source: string; commands: Array<{ label: string; status: string }> };
    };
    assert.equal(finalVerification.taskCardVerification?.source, "run");
    assert.ok(finalVerification.taskCardVerification?.commands.some((command) => command.label === "package test after proposed patch" && command.status === "passed"));
    const proposed = JSON.parse((await service.readArtifact(created.run.id, "work/proposed-edits.json")).content) as {
      edits: Array<{ path: string }>;
    };
    assert.deepEqual(proposed.edits.map((edit) => edit.path).sort(), ["src/ticket-prioritizer.js", "test/prioritizer.test.js"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent sandbox repo-write allows task-related files outside task-card suggestions", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(path.join(repoPath, "src"), { recursive: true });
  await fs.mkdir(path.join(repoPath, "test"), { recursive: true });
  await fs.writeFile(
    path.join(repoPath, "src", "ticket-prioritizer.js"),
    `"use strict";\n\nfunction prioritizeTickets(tickets) {\n  if (!Array.isArray(tickets)) throw new TypeError("tickets must be an array");\n  return tickets;\n}\n\nmodule.exports = { prioritizeTickets };\n`,
    "utf8"
  );
  await fs.writeFile(
    path.join(repoPath, "test", "prioritizer.test.js"),
    `"use strict";\n\nconst test = require("node:test");\nconst assert = require("node:assert/strict");\nconst { prioritizeTickets } = require("../src/ticket-prioritizer");\n\ntest("keeps legacy prioritizeTickets export", () => {\n  assert.deepEqual(prioritizeTickets([{ id: "one" }]), [{ id: "one" }]);\n});\n`,
    "utf8"
  );
  await fs.writeFile(path.join(repoPath, "README.md"), "# Ticket prioritizer\n", "utf8");
  await fs.writeFile(
    path.join(repoPath, "package.json"),
    `${JSON.stringify({ name: "fixture", scripts: { test: "node --test" } }, null, 2)}\n`,
    "utf8"
  );
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], {
    cwd: repoPath,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.invalid",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.invalid"
    }
  });

  let branchPrompt = "";
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coding-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-model",
            text: JSON.stringify({
              repoFindings: ["The fixture exposes a CommonJS ticket-prioritizer module."],
              candidateFiles: ["src/ticket-prioritizer.js"],
              planSteps: ["Add the helper, tests, and README example."],
              assumptions: ["Tests and docs are task-related even if not listed in the first task card."],
              unknowns: ["No external dependencies are needed."],
              failureModes: ["A strict task-card file gate would reject legitimate tests or docs."],
              requiredTests: ["npm test"],
              doNotTrustWithoutVerifying: ["Run the package tests after applying the aggregate patch."],
              taskCards: [
                {
                  id: "brief-impl",
                  title: "Add triage brief helper",
                  dependencies: [],
                  filesAllowed: ["src/ticket-prioritizer.js"],
                  instructions: "Add buildDailyTriageBrief with tests and README usage.",
                  definitionOfDone: ["The helper is exported, tested, and documented."],
                  verification: ["npm test"]
                }
              ]
            })
          };
        }
        assert.equal(request.promptKind, "coding-implementation-branch");
        branchPrompt = request.userPrompt;
        await fs.writeFile(
          path.join(request.run.repoPath, "src", "ticket-prioritizer.js"),
          `"use strict";\n\nfunction prioritizeTickets(tickets) {\n  if (!Array.isArray(tickets)) throw new TypeError("tickets must be an array");\n  return tickets;\n}\n\nfunction buildDailyTriageBrief(tickets) {\n  if (!Array.isArray(tickets)) throw new TypeError("tickets must be an array");\n  return { totalTickets: tickets.length };\n}\n\nmodule.exports = { buildDailyTriageBrief, prioritizeTickets };\n`,
          "utf8"
        );
        await fs.writeFile(
          path.join(request.run.repoPath, "test", "prioritizer.test.js"),
          `"use strict";\n\nconst test = require("node:test");\nconst assert = require("node:assert/strict");\nconst { buildDailyTriageBrief, prioritizeTickets } = require("../src/ticket-prioritizer");\n\ntest("keeps legacy prioritizeTickets export", () => {\n  assert.deepEqual(prioritizeTickets([{ id: "one" }]), [{ id: "one" }]);\n});\n\ntest("exports buildDailyTriageBrief", () => {\n  assert.deepEqual(buildDailyTriageBrief([{ id: "one" }, { id: "two" }]), { totalTickets: 2 });\n});\n`,
          "utf8"
        );
        await fs.writeFile(path.join(request.run.repoPath, "README.md"), "# Ticket prioritizer\n\nUse `buildDailyTriageBrief(tickets)` for daily support review.\n", "utf8");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: "Added the helper, tests, and README usage in the isolated sandbox."
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Add buildDailyTriageBrief and include tests plus README usage.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    const waiting = await waitFor(
      async () => {
        await service.runWorkerCycle(created.run.id);
        return service.getRun(created.run.id);
      },
      (details) => details.run.status === "waiting_for_approval" || ["completed", "failed", "canceled"].includes(details.run.status),
      { timeoutMs: 8000 }
    );
    assert.equal(waiting.run.status, "waiting_for_approval", JSON.stringify(waiting.summary.lastFailure));
    assert.match(branchPrompt, /Sandbox write policy/);
    assert.match(branchPrompt, /suggested focus/);
    const proposed = JSON.parse((await service.readArtifact(created.run.id, "work/proposed-edits.json")).content) as {
      edits: Array<{ path: string }>;
    };
    assert.deepEqual(proposed.edits.map((edit) => edit.path).sort(), ["README.md", "src/ticket-prioritizer.js", "test/prioritizer.test.js"]);
    const verification = JSON.parse((await service.readArtifact(created.run.id, "evals/coding-verification.json")).content) as {
      checks: Array<{ name: string; passed: boolean; detail: string }>;
    };
    assert.equal(verification.checks.find((check) => check.name === "task-card-files-allowed-enforced")?.passed, true);
    assert.match(verification.checks.find((check) => check.name === "task-card-files-allowed-enforced")?.detail ?? "", /outside the task-card suggestions/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent coding preserves branch edits outside the initial prompt file list", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(path.join(repoPath, "src", "api"), { recursive: true });
  await fs.mkdir(path.join(repoPath, "src", "orchestrator"), { recursive: true });
  await fs.mkdir(path.join(repoPath, "tests"), { recursive: true });
  for (const file of ["shell-html.ts", "shell-js.ts", "shell-css.ts"]) {
    await fs.writeFile(path.join(repoPath, "src", "api", file), `export const ${file.replace(/[^a-z]/g, "_").toUpperCase()} = "";\n`, "utf8");
  }
  await fs.writeFile(path.join(repoPath, "src", "api", "server.ts"), "export const SERVER = true;\n", "utf8");
  await fs.writeFile(
    path.join(repoPath, "src", "orchestrator", "service.ts"),
    "export function summarize(): string {\n  return \"plain\";\n}\n",
    "utf8"
  );
  await fs.writeFile(path.join(repoPath, "tests", "single-agent-regression.test.ts"), "export const COVERAGE = \"plain\";\n", "utf8");
  await fs.writeFile(
    path.join(repoPath, "package.json"),
    `${JSON.stringify(
      {
        name: "fixture",
        scripts: {
          build:
            "node -e \"const fs=require('fs'); const s=fs.readFileSync('src/orchestrator/service.ts','utf8'); const t=fs.readFileSync('tests/single-agent-regression.test.ts','utf8'); process.exit(s.includes('excerptMarkdown') && t.includes('markdown handoff') ? 0 : 2)\""
        }
      },
      null,
      2
    )}\n`,
    "utf8"
  );
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], {
    cwd: repoPath,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.invalid",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.invalid"
    }
  });

  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        assert.equal(request.promptKind, "coding-implementation-branch");
        const servicePath = path.join(request.run.repoPath, "src", "orchestrator", "service.ts");
        const testPath = path.join(request.run.repoPath, "tests", "single-agent-regression.test.ts");
        await fs.writeFile(
          servicePath,
          "export function summarize(): string {\n  return excerptMarkdown(\"# Final Summary\", 900);\n}\n\nfunction excerptMarkdown(content: string, limit: number): string {\n  return content.slice(0, limit);\n}\n",
          "utf8"
        );
        await fs.writeFile(testPath, "export const COVERAGE = \"markdown handoff\";\n", "utf8");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: "Updated service and regression test."
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Fix dashboard conversation markdown completion handoff rendering.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval");
    const branchState = JSON.parse((await service.readArtifact(created.run.id, "work/branch-worktree.json")).content) as {
      changedFiles: string[];
    };
    assert.deepEqual(branchState.changedFiles.sort(), ["src/orchestrator/service.ts", "tests/single-agent-regression.test.ts"]);
    const proposed = JSON.parse((await service.readArtifact(created.run.id, "work/proposed-edits.json")).content) as {
      edits: Array<{ path: string; content: string }>;
    };
    assert.deepEqual(proposed.edits.map((edit) => edit.path).sort(), ["src/orchestrator/service.ts", "tests/single-agent-regression.test.ts"]);
    assert.match(proposed.edits.find((edit) => edit.path === "src/orchestrator/service.ts")?.content ?? "", /function excerptMarkdown/);
    assert.match(proposed.edits.find((edit) => edit.path === "tests/single-agent-regression.test.ts")?.content ?? "", /markdown handoff/);
    assert.equal(created.approvals[0].actionType, "repo-write");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent coding cleans stale branch worktrees before retrying", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n", "utf8");
  await fs.writeFile(
    path.join(repoPath, "package.json"),
    `${JSON.stringify(
      {
        name: "fixture",
        scripts: {
          build: "node -e \"require('fs').readFileSync('README.md','utf8').includes('Recovered Worktree') || process.exit(2)\""
        }
      },
      null,
      2
    )}\n`,
    "utf8"
  );
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], {
    cwd: repoPath,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.invalid",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.invalid"
    }
  });
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        const readmePath = path.join(request.run.repoPath, "README.md");
        await fs.writeFile(readmePath, "# Recovered Worktree\n", "utf8");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: "Updated README.md after stale worktree cleanup."
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Update README after a stale worktree retry.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });
    const staleWorktreePath = path.join(created.run.workspacePath, "repo-worktree");
    const branchName = `agent-run/${created.run.id}`;
    await execFileAsync("git", ["worktree", "add", "-B", branchName, staleWorktreePath, "HEAD"], { cwd: repoPath });
    await fs.rm(staleWorktreePath, { recursive: true, force: true });

    assert.ok(await service.runWorkerCycle(created.run.id) > 0);
    const waiting = service.getRun(created.run.id);
    assert.equal(waiting.run.status, "waiting_for_approval");
    const proposed = JSON.parse((await service.readArtifact(created.run.id, "work/proposed-edits.json")).content) as {
      edits: Array<{ path: string; content: string }>;
    };
    assert.match(proposed.edits.find((edit) => edit.path === "README.md")?.content ?? "", /Recovered Worktree/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent coding salvages branch edits when the model call times out", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n", "utf8");
  await fs.writeFile(
    path.join(repoPath, "package.json"),
    `${JSON.stringify(
      {
        name: "fixture",
        scripts: {
          build: "node -e \"require('fs').readFileSync('README.md','utf8').includes('Timed Out But Edited') || process.exit(2)\""
        }
      },
      null,
      2
    )}\n`,
    "utf8"
  );
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], {
    cwd: repoPath,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.invalid",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.invalid"
    }
  });
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        await fs.writeFile(path.join(request.run.repoPath, "README.md"), "# Timed Out But Edited\n", "utf8");
        throw new Error("codex timed out after 300000ms.");
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Update README even if the branch worker times out after editing.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval");
    const proposed = JSON.parse((await service.readArtifact(created.run.id, "work/proposed-edits.json")).content) as {
      summary: string;
      risks: string[];
      evidence: string[];
      edits: Array<{ path: string; content: string }>;
    };
    assert.match(proposed.summary, /Recovered repository edits/);
    assert.ok(proposed.risks.some((risk) => /timed out/.test(risk)));
    assert.ok(proposed.evidence.some((item) => /captured and preserved/.test(item)));
    assert.match(proposed.edits.find((edit) => edit.path === "README.md")?.content ?? "", /Timed Out But Edited/);
    assert.equal(created.approvals[0].actionType, "repo-write");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent coding fails closed on provider capacity errors after branch edits", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n", "utf8");
  await fs.writeFile(
    path.join(repoPath, "package.json"),
    `${JSON.stringify(
      {
        name: "fixture",
        scripts: {
          build: "node -e \"process.exit(0)\""
        }
      },
      null,
      2
    )}\n`,
    "utf8"
  );
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], {
    cwd: repoPath,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.invalid",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.invalid"
    }
  });
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        await fs.writeFile(path.join(request.run.repoPath, "README.md"), "# Edited Before Capacity Failure\n", "utf8");
        throw new Error(
          [
            "codex exited with code 1: partial output followed",
            "+ LEAKED_PATCH_CONTENT_SHOULD_NOT_BE_IN_SUMMARY",
            "{\"type\":\"error\",\"message\":\"Selected model is at capacity. Please try a different model.\"}",
            "{\"type\":\"turn.failed\",\"error\":{\"message\":\"Selected model is at capacity. Please try a different model.\"}}"
          ].join("\n")
        );
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      worker: {
        provider: "codex",
        model: "gpt-5.5"
      },
      goal: "Update README before a provider capacity failure.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    const failed = await waitFor(
      async () => {
        await service.runWorkerCycle(created.run.id);
        return service.getRun(created.run.id);
      },
      (details) => details.run.status === "failed"
    );

    assert.equal(failed.run.status, "failed", JSON.stringify(failed.summary.lastFailure));
    assert.equal(failed.approvals.some((approval) => approval.actionType === "repo-write"), false);
    assert.match(failed.summary.lastFailure?.reason ?? "", /model-provider-unavailable/);
    assert.match(failed.summary.lastFailure?.reason ?? "", /Selected model is at capacity/);

    const branchSummary = (await service.readArtifact(created.run.id, "work/branch-summary.md")).content;
    assert.match(branchSummary, /Selected model is at capacity/);
    assert.doesNotMatch(branchSummary, /LEAKED_PATCH_CONTENT_SHOULD_NOT_BE_IN_SUMMARY/);
    await assert.rejects(() => service.readArtifact(created.run.id, "work/proposed-edits.json"));

    const conversation = service.createConversationSession({
      title: "Recover capacity failure",
      origin: "dashboard"
    });
    const recovered = await service.recoverRunFromModelFailure({
      runId: failed.run.id,
      conversationId: conversation.session.id
    });
    assert.equal(recovered.recovered, true);
    assert.equal(recovered.sourceRunId, failed.run.id);
    assert.notEqual(`${recovered.selectedProvider}:${recovered.selectedModel}`, `${failed.run.workerProvider}:${failed.run.workerModel}`);
    assert.notEqual(`${recovered.selectedProvider}:${recovered.selectedModel}`, `${failed.summary.latestModelCall?.provider}:${failed.summary.latestModelCall?.model}`);
    const recoveryRun = service.getRun(recovered.runId);
    assert.equal(recoveryRun.run.status, "queued");
    assert.equal(recoveryRun.run.goal, failed.run.goal);
    assert.equal(recoveryRun.run.repoPath, failed.run.repoPath);
    assert.equal(recoveryRun.run.requestExternalWrite, failed.run.requestExternalWrite);
    assert.equal(recoveryRun.run.workerProvider, recovered.selectedProvider);
    assert.equal(recoveryRun.run.workerModel, recovered.selectedModel);
    const linkedConversation = service.getConversationSession(conversation.session.id);
    const runLink = linkedConversation.events.find((event) => event.type === "run-link" && event.runId === recovered.runId);
    assert.ok(runLink);
    assert.equal(runLink.metadata.action, "recover-model-failure");
    const runtimeEvents = service.listConversationRuntimeEventsAfterCursor(conversation.session.id, 0, 10).map((record) => record.event);
    assert.ok(runtimeEvents.some((event) => event.kind === "coordinator.model_recovery.queued" && event.runId === recovered.runId));

    await service.runWorkerCycle(recovered.runId);
    const attemptedRecoveryRun = service.getRun(recovered.runId);
    const recoveredTask = attemptedRecoveryRun.tasks.find((task) => task.role === "coding-agent");
    assert.ok(recoveredTask);
    const recoveredTaskProfile = recoveredTask.inputs.agentProfile as { provider?: string; model?: string } | undefined;
    assert.equal(recoveredTaskProfile?.provider, recovered.selectedProvider);
    assert.equal(recoveredTaskProfile?.model, recovered.selectedModel);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent coding salvages branch edits when the model call never settles", async () => {
  const previousTimeout = process.env.AGENT_HARNESS_MODEL_TIMEOUT_MS;
  process.env.AGENT_HARNESS_MODEL_TIMEOUT_MS = "50";
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n", "utf8");
  await fs.writeFile(
    path.join(repoPath, "package.json"),
    `${JSON.stringify(
      {
        name: "fixture",
        scripts: {
          build: "node -e \"require('fs').readFileSync('README.md','utf8').includes('Hung But Edited') || process.exit(2)\""
        }
      },
      null,
      2
    )}\n`,
    "utf8"
  );
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], {
    cwd: repoPath,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.invalid",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.invalid"
    }
  });
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        await fs.writeFile(path.join(request.run.repoPath, "README.md"), "# Hung But Edited\n", "utf8");
        return await new Promise<never>(() => undefined);
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Update README even if the branch worker hangs after editing.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval");
    const details = service.getRun(created.run.id);
    assert.equal(details.summary.latestModelCall?.status, "failed");
    const proposed = JSON.parse((await service.readArtifact(created.run.id, "work/proposed-edits.json")).content) as {
      summary: string;
      risks: string[];
      evidence: string[];
      edits: Array<{ path: string; content: string }>;
    };
    assert.match(proposed.summary, /Recovered repository edits/);
    assert.ok(proposed.risks.some((risk) => /timed out after 50ms/.test(risk)));
    assert.ok(proposed.evidence.some((item) => /captured and preserved/.test(item)));
    assert.match(proposed.edits.find((edit) => edit.path === "README.md")?.content ?? "", /Hung But Edited/);
    assert.equal(created.approvals[0].actionType, "repo-write");
  } finally {
    service.close();
    if (previousTimeout === undefined) {
      delete process.env.AGENT_HARNESS_MODEL_TIMEOUT_MS;
    } else {
      process.env.AGENT_HARNESS_MODEL_TIMEOUT_MS = previousTimeout;
    }
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent coding repairs failed branch validation in the same worktree flow", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n", "utf8");
  await fs.writeFile(
    path.join(repoPath, "package.json"),
    `${JSON.stringify(
      {
        name: "fixture",
        scripts: {
          build: "node -e \"process.exit(0)\"",
          test: "node -e \"require('fs').readFileSync('README.md','utf8').includes('Fixed Patch') || process.exit(2)\""
        }
      },
      null,
      2
    )}\n`,
    "utf8"
  );
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], {
    cwd: repoPath,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.invalid",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.invalid"
    }
  });

  let branchCalls = 0;
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        assert.equal(request.promptKind, "coding-implementation-branch");
        assert.match(request.systemPrompt, /TypeScript template-string exports?/);
        assert.match(request.systemPrompt, /embedded UI JavaScript/);
        branchCalls += 1;
        const readmePath = path.join(request.run.repoPath, "README.md");
        const content = await fs.readFile(readmePath, "utf8");
        if (branchCalls === 1) {
          assert.doesNotMatch(request.userPrompt, /Repair attempt:/);
          await fs.writeFile(readmePath, `${content}\nBroken Patch\n`, "utf8");
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-model",
            text: "Wrote an intentionally incomplete patch."
          };
        }

        assert.match(request.userPrompt, /Repair attempt: 1/);
        assert.match(request.userPrompt, /Previous repo-write disposable validation:/);
        assert.match(request.userPrompt, /template-string escaping mistakes/);
        assert.match(request.userPrompt, /tests\/shell-ui-api\.test\.ts/);
        assert.doesNotMatch(request.userPrompt, /embedded UI JavaScript\|shell \.\*render" tests\/harness\.test\.ts/);
        assert.match(content, /Broken Patch/);
        await fs.writeFile(readmePath, content.replace("Broken Patch", "Fixed Patch"), "utf8");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: "Repaired the prior branch patch after validation failed."
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Update README.md with the required Fixed Patch marker.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    const waiting = await waitFor(
      async () => {
        await service.runWorkerCycle(created.run.id);
        return service.getRun(created.run.id);
      },
      (details) => details.run.status === "waiting_for_approval" || ["completed", "failed", "canceled"].includes(details.run.status)
    );
    const validationOutput = await service.readArtifact(created.run.id, "evals/repo-write-validation.json").then((artifact) => artifact.content).catch(() => "");
    const verificationOutput = await service.readArtifact(created.run.id, "evals/single-agent-verification.json").then((artifact) => artifact.content).catch(() => "");
    assert.equal(
      waiting.run.status,
      "waiting_for_approval",
      JSON.stringify({ branchCalls, repairCount: waiting.run.repairCount, lastFailure: waiting.summary.lastFailure, validationOutput, verificationOutput })
    );
    assert.equal(waiting.run.repairCount, 1);
    assert.equal(branchCalls, 2);
    assert.equal(waiting.approvals[0].actionType, "repo-write");
    assert.match((await service.readArtifact(created.run.id, "work/repair-request.json")).content, /single-agent-verification-failed/);
    assert.match((await service.readArtifact(created.run.id, "work/branch-diff.patch")).content, /Fixed Patch/);
    assert.doesNotMatch((await service.readArtifact(created.run.id, "work/branch-diff.patch")).content, /Broken Patch/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("failed coding handoff includes concrete verifier evidence", () => {
  const handoff = buildFailedRunHandoff({
    runId: "run_failed",
    reason: "PORT=4329 npm start failed with listen EPERM on 127.0.0.1:4329",
    repairCount: 1,
    findings: ["repo-write-disposable-copy-validation-passed: npm test failed with exit code 1."],
    evidenceSummary: [
      "Failed command package test after proposed patch (npm test) exited 1",
      "TypeError: buildCustomerImpactDigest is not a function"
    ],
    failedSessions: []
  });

  assert.match(handoff.content, /I could not verify the runtime because local service binding was denied/);
  assert.doesNotMatch(handoff.content, /listen EPERM/);
  assert.equal(handoff.metadata.reason, "I could not verify the runtime because local service binding was denied.");
  assert.equal(handoff.metadata.rawReason, "PORT=4329 npm start failed with listen EPERM on 127.0.0.1:4329");
  assert.match(handoff.content, /What I found:/);
  assert.match(handoff.content, /Failed command package test after proposed patch/);
  assert.match(handoff.content, /TypeError: buildCustomerImpactDigest is not a function/);
  assert.match(handoff.content, /Failure signals:/);
});
