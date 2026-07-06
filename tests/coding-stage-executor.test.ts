import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { HarnessDatabase } from "../src/db/database";
import { createHarnessService } from "../src/orchestrator";
import { RunRecord, TaskContract, TaskSession } from "../src/shared/types";
import { TraceStore } from "../src/trace";
import { WorkspaceManager } from "../src/workspace";
import {
  buildRepoWriteBundle,
  isCodingExecuteRepairPass,
  isRepairControlTaskCard,
  markInterruptedCodingImplementerTasks,
  parseTaskCardVerifierCommand,
  readProposedEdits,
  repairGuidanceAdditionalAllowedFiles,
  repoWriteProposalPathForVerification,
  selectCodingCandidateFiles,
  taskCardFilesAllowedCheck,
  taskCardVerifierCommands
} from "../src/workflows/coding-stage-executor";
import { createTestBaseDir } from "../test-helpers/coordinator-fixtures";

test("task-card filesAllowed check rejects proposed edits outside the active card scope", () => {
  const passed = taskCardFilesAllowedCheck({
    taskCard: { filesAllowed: ["src/gameLoop.js", "src/Enemy.js"] },
    proposal: { edits: [{ path: "src/gameLoop.js" }] }
  });
  assert.equal(passed.passed, true);

  const globPassed = taskCardFilesAllowedCheck({
    taskCard: { filesAllowed: ["shared/contracts/**"] },
    proposal: {
      edits: [{ path: "shared/contracts/index.md" }],
      rejectedEdits: [{ path: "shared/contracts/schema.md", reason: "outside task card filesAllowed" }]
    }
  });
  assert.equal(globPassed.passed, true);

  const absolutePassed = taskCardFilesAllowedCheck({
    repoPath: "/Users/paulboutin/projects/Phigure",
    taskCard: { filesAllowed: ["/Users/paulboutin/projects/Phigure/AEGIS_STABLE_S5.md"] },
    proposal: { edits: [{ path: "AEGIS_STABLE_S5.md" }] }
  });
  assert.equal(absolutePassed.passed, true);
  assert.match(absolutePassed.detail, /AEGIS_STABLE_S5\.md/);
  assert.doesNotMatch(absolutePassed.detail, /Users\/paulboutin/);

  const absoluteEditPassed = taskCardFilesAllowedCheck({
    repoPath: "/Users/paulboutin/projects/Phigure",
    taskCard: { filesAllowed: ["apps/ios/README.md"] },
    proposal: {
      edits: [{ path: "/Users/paulboutin/projects/Phigure/apps/ios/README.md" }],
      rejectedEdits: [{ path: "/Users/paulboutin/projects/Phigure/apps/ios/README.md", reason: "outside task card filesAllowed" }]
    }
  });
  assert.equal(absoluteEditPassed.passed, true);
  assert.match(absoluteEditPassed.detail, /apps\/ios\/README\.md/);
  assert.doesNotMatch(absoluteEditPassed.detail, /Users\/paulboutin/);

  const failed = taskCardFilesAllowedCheck({
    taskCard: { filesAllowed: ["src/gameLoop.js"] },
    proposal: {
      edits: [{ path: "src/gameLoop.js" }],
      rejectedEdits: [{ path: "src/config.js", reason: "outside task card filesAllowed" }]
    }
  });
  assert.equal(failed.passed, false);
  assert.match(failed.detail, /src\/config\.js/);
  assert.match(failed.detail, /src\/gameLoop\.js/);
});

test("task-card filesAllowed check is advisory for sandboxed repo-write runs", () => {
  const advisory = taskCardFilesAllowedCheck({
    advisory: true,
    taskCard: { filesAllowed: ["src/ticket-prioritizer.js"] },
    proposal: {
      edits: [
        { path: "src/ticket-prioritizer.js" },
        { path: "test/prioritizer.test.js" },
        { path: "README.md" }
      ],
      rejectedEdits: [{ path: "test/perf-check.js", reason: "outside task card filesAllowed" }]
    }
  });

  assert.equal(advisory.passed, true);
  assert.match(advisory.detail, /outside the task-card suggestions/);
  assert.match(advisory.detail, /test\/prioritizer\.test\.js/);
  assert.match(advisory.detail, /Repo-write safety checks still enforce/);
});

test("execute-stage recovery terminalizes interrupted patch author attempts", async () => {
  const baseDir = await createTestBaseDir();
  const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "agent-harness.db"));
  const trace = new TraceStore(database);
  const timestamp = "2026-05-21T00:00:00.000Z";
  const run = {
    id: "run_interrupted_patch_author",
    workflowTemplateId: "coding-implementation",
    workerProvider: "codex",
    workerModel: "test-model",
    status: "running",
    currentStage: "execute",
    goal: "Recover interrupted patch author.",
    workspacePath: path.join(baseDir, "workspace"),
    repoPath: path.join(baseDir, "repo"),
    verifierCommand: ["node", "-e", "process.exit(0)"],
    requestExternalWrite: true,
    repairCount: 0,
    displayName: "interrupted patch author",
    createdAt: timestamp,
    updatedAt: timestamp
  } as RunRecord;
  const task = {
    id: "task_interrupted_implementer",
    runId: run.id,
    role: "implementer",
    objective: "Patch-author concrete repo edits.",
    inputs: { goal: run.goal, repoPath: run.repoPath, repair: false, taskCardId: "brief-helper" },
    expectedOutputs: ["work/implementation.md", "work/proposed-edits.json"],
    toolAllowlist: ["filesystem:read", "workspace-write", "model:generate", "repo:read"],
    budget: {},
    verifier: {},
    stopConditions: [],
    escalationRules: [],
    status: "running",
    createdAt: timestamp,
    updatedAt: timestamp
  } as TaskContract;
  const session = {
    id: "session_interrupted_implementer",
    runId: run.id,
    taskId: task.id,
    role: "implementer",
    status: "running",
    objective: task.objective,
    dependencySessionIds: [],
    expectedArtifactPaths: task.expectedOutputs,
    dispatchReason: "direct-task",
    attempt: 1,
    artifactPaths: [],
    createdAt: timestamp,
    updatedAt: timestamp
  } as TaskSession;

  try {
    database.createTask(task);
    database.createTaskSession(session);

    const interrupted = markInterruptedCodingImplementerTasks(database, trace, run, { id: "brief-helper" }, false);

    assert.equal(interrupted, 1);
    const recoveredTask = database.listTasks(run.id)[0];
    assert.equal(recoveredTask.status, "failed");
    assert.equal(recoveredTask.output?.interruptedByRecovery, true);
    assert.equal(recoveredTask.output?.taskCardId, "brief-helper");
    const recoveredSession = database.getTaskSession(session.id);
    assert.equal(recoveredSession?.status, "canceled");
    assert.match(recoveredSession?.summary ?? "", /starting a replacement/);
    assert.equal(trace.list(run.id).some((event) => event.type === "task_session.stopped"), true);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("repo-write verifier uses aggregate proposal for writable task-card runs", () => {
  assert.equal(
    repoWriteProposalPathForVerification({
      requestExternalWrite: true,
      activeTaskCardProposalPath: "tasks/task-cards/card-1/proposed-edits.json"
    }),
    "work/proposed-edits.json"
  );
  assert.equal(
    repoWriteProposalPathForVerification({
      requestExternalWrite: false,
      activeTaskCardProposalPath: "tasks/task-cards/card-1/proposed-edits.json"
    }),
    "tasks/task-cards/card-1/proposed-edits.json"
  );
});

test("reclaimed execute jobs preserve repair mode for in-progress cards", () => {
  assert.equal(isCodingExecuteRepairPass({ repairCount: 1 }, { status: "in_progress" }), true);
  assert.equal(isCodingExecuteRepairPass({ repairCount: 0 }, { status: "in_progress" }), false);
  assert.equal(isCodingExecuteRepairPass({ repairCount: 0 }, { status: "failed" }), true);
  assert.equal(isCodingExecuteRepairPass({ repairCount: 0 }, { status: "escalated" }), true);
});

test("repair guidance can safely expand task-card file scope", () => {
  const expanded = repairGuidanceAdditionalAllowedFiles({
    repoPath: "/Users/paulboutin/projects/Phigure",
    existingFilesAllowed: ["/Users/paulboutin/projects/Phigure/AEGIS_STABLE_S8.md"],
    architectGuidance: JSON.stringify({
      correctedInstructions: [
        "Keep `AEGIS_STABLE_S8.md` and add `work/repair.md` with the required repair marker.",
        "Do not edit `work/proposed-edits.json`, `evals/coding-verification.json`, or `.env`."
      ]
    })
  });

  assert.deepEqual(expanded, ["work/repair.md"]);
});

test("planner repair-control cards are not scheduled as implementation work", () => {
  assert.equal(
    isRepairControlTaskCard({
      title: "Repair verifier feedback without changing the marker",
      instructions: "If verifier feedback reports a mismatch, correct only AEGIS_STABLE_S8.md.",
      verification: ["Check that the marker still exists."],
      expectedArtifacts: []
    }),
    true
  );

  assert.equal(
    isRepairControlTaskCard({
      title: "Create repair notes",
      instructions: "Add docs/repair-plan.md with the requested implementation plan.",
      verification: ["Check docs/repair-plan.md exists."],
      expectedArtifacts: ["docs/repair-plan.md"]
    }),
    false
  );
});

test("task-card repo-write verification can use scoped proposal instead of accumulated edits", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  const workspacePath = path.join(baseDir, "workspace");
  await fs.mkdir(repoPath, { recursive: true });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Fixture\n", "utf8");

  const workspace = new WorkspaceManager();
  const run = {
    id: "run_task_card_scope",
    workflowTemplateId: "coding-implementation",
    workerProvider: "codex",
    workerModel: "test-model",
    status: "running",
    currentStage: "verify",
    goal: "Verify a scoped task card proposal.",
    workspacePath,
    repoPath,
    verifierCommand: ["node", "-e", "process.exit(0)"],
    requestExternalWrite: true,
    repairCount: 0,
    displayName: "scope fixture",
    createdAt: "2026-05-21T00:00:00.000Z",
    updatedAt: "2026-05-21T00:00:00.000Z"
  } as RunRecord;

  try {
    await workspace.initializeWorkspace(run);
    await workspace.writeArtifact(
      run,
      "work/proposed-edits.json",
      `${JSON.stringify(
        {
          edits: [
            { path: "README.md", content: "# Fixture\n\nUpdated root.\n" },
            { path: "docs/adr/README.md", content: "# ADR Index\n" }
          ]
        },
        null,
        2
      )}\n`
    );
    await workspace.writeArtifact(
      run,
      "tasks/task-cards/create-adr-structure/proposed-edits.json",
      `${JSON.stringify({ edits: [{ path: "docs/adr/README.md", content: "# ADR Index\n" }] }, null, 2)}\n`
    );

    const aggregateBundle = await buildRepoWriteBundle(run, workspace, {
      candidateFiles: ["docs/adr/README.md"],
      verifierStatus: "passed",
      verifierCode: 0
    });
    assert.equal(aggregateBundle.checks.find((check) => check.name === "repo-write-paths-in-candidate-scope")?.passed, false);

    const scopedBundle = await buildRepoWriteBundle(run, workspace, {
      candidateFiles: ["docs/adr/README.md"],
      verifierStatus: "passed",
      verifierCode: 0,
      proposedEditsPath: "tasks/task-cards/create-adr-structure/proposed-edits.json"
    });
    assert.deepEqual(scopedBundle.files.map((file) => file.path), ["docs/adr/README.md"]);
    assert.equal(scopedBundle.checks.find((check) => check.name === "repo-write-paths-in-candidate-scope")?.passed, true);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("repo-write proposals strip trailing whitespace before validation and apply", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  const workspacePath = path.join(baseDir, "workspace");
  await fs.mkdir(repoPath, { recursive: true });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Fixture\n", "utf8");

  const workspace = new WorkspaceManager();
  const run = {
    id: "run_repo_write_whitespace",
    workflowTemplateId: "single-agent-coding",
    workerProvider: "ollama",
    workerModel: "qwen3-coder:480b-cloud",
    status: "running",
    currentStage: "verify",
    goal: "Verify a proposed README patch.",
    workspacePath,
    repoPath,
    verifierCommand: ["node", "-e", "process.exit(0)"],
    requestExternalWrite: true,
    repairCount: 0,
    displayName: "whitespace fixture",
    createdAt: "2026-05-21T00:00:00.000Z",
    updatedAt: "2026-05-21T00:00:00.000Z"
  } as RunRecord;

  try {
    await workspace.initializeWorkspace(run);
    await workspace.writeArtifact(
      run,
      "work/proposed-edits.json",
      `${JSON.stringify(
        {
          summary: "Update README.",
          rationale: [],
          risks: [],
          edits: [
            { path: "README.md", content: "# Fixture   \n\nUsage example. \t\n", rationale: "Document usage." }
          ]
        },
        null,
        2
      )}\n`
    );

    const proposedEdits = await readProposedEdits(run, workspace);
    assert.equal(proposedEdits[0]?.content, "# Fixture\n\nUsage example.\n");

    const bundle = await buildRepoWriteBundle(run, workspace, {
      candidateFiles: ["README.md"],
      verifierStatus: "passed",
      verifierCode: 0
    });
    assert.doesNotMatch(bundle.unifiedDiff, /\+[^\n]*[ \t]$/m);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("self-development docs-only bundles do not require package tests", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  const workspacePath = path.join(baseDir, "workspace");
  await fs.mkdir(repoPath, { recursive: true });
  await fs.writeFile(
    path.join(repoPath, "package.json"),
    `${JSON.stringify({ scripts: { build: "tsc -p tsconfig.json", test: "node --test" } }, null, 2)}\n`,
    "utf8"
  );

  const workspace = new WorkspaceManager();
  const run = {
    id: "run_self_development_docs_only",
    workflowTemplateId: "self-development",
    workerProvider: "ollama",
    workerModel: "qwen3-coder:480b-cloud",
    status: "running",
    currentStage: "verify",
    goal: "Create a docs-only self-development smoke note.",
    workspacePath,
    repoPath,
    verifierCommand: ["node", "-e", "process.exit(0)"],
    requestExternalWrite: true,
    repairCount: 0,
    displayName: "docs-only fixture",
    createdAt: "2026-05-21T00:00:00.000Z",
    updatedAt: "2026-05-21T00:00:00.000Z"
  } as RunRecord;

  try {
    await workspace.initializeWorkspace(run);
    await workspace.writeArtifact(
      run,
      "work/proposed-edits.json",
      `${JSON.stringify(
        {
          summary: "Add docs smoke note.",
          rationale: [],
          risks: [],
          edits: [
            {
              path: "docs/operations/aegis-ui-regression-self-development-smoke.md",
              content: "# Smoke\n\nDocs-only change.\n",
              rationale: "Record the smoke pass."
            }
          ]
        },
        null,
        2
      )}\n`
    );

    const bundle = await buildRepoWriteBundle(run, workspace, {
      candidateFiles: ["docs/operations/aegis-ui-regression-self-development-smoke.md"],
      verifierStatus: "passed",
      verifierCode: 0
    });
    assert.ok(bundle.scopeMetadata.requiredCommands.includes("node -e process.exit(0)"));
    assert.ok(bundle.scopeMetadata.requiredCommands.includes("npm run build"));
    assert.ok(bundle.scopeMetadata.requiredCommands.includes("git diff --check"));
    assert.equal(bundle.scopeMetadata.requiredCommands.includes("npm test"), false);

    const sourceRun = {
      ...run,
      id: "run_self_development_source_change",
      workspacePath: path.join(baseDir, "workspace-source")
    } as RunRecord;
    await workspace.initializeWorkspace(sourceRun);
    await workspace.writeArtifact(
      sourceRun,
      "work/proposed-edits.json",
      `${JSON.stringify(
        {
          summary: "Add source helper.",
          rationale: [],
          risks: [],
          edits: [{ path: "src/helper.ts", content: "export const helper = true;\n", rationale: "Exercise source verification." }]
        },
        null,
        2
      )}\n`
    );
    const sourceBundle = await buildRepoWriteBundle(sourceRun, workspace, {
      candidateFiles: ["src/helper.ts"],
      verifierStatus: "passed",
      verifierCode: 0
    });
    assert.ok(sourceBundle.scopeMetadata.requiredCommands.includes("npm test"));
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coding task cards ignore prose dependencies that are not task ids", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(repoPath, { recursive: true });
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coding-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-model",
            text: JSON.stringify({
              repoFindings: ["README is the only file needed for this fixture."],
              candidateFiles: ["README.md"],
              planSteps: ["Update README."],
              assumptions: [],
              unknowns: [],
              failureModes: [],
              requiredTests: ["node -e process.exit(0)"],
              doNotTrustWithoutVerifying: [],
              taskCards: [
                {
                  id: "task-docs",
                  title: "Update README",
                  dependencies: ["Accepted plan artifacts are readable before implementation."],
                  filesAllowed: ["README.md"],
                  instructions: "Create a README for the fixture project.",
                  definitionOfDone: ["README exists."],
                  verification: ["node -e process.exit(0)"],
                  expectedArtifacts: ["tasks/task-cards/task-docs/proposed-edits.json"]
                }
              ]
            })
          };
        }
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify({
            summary: "Create README.",
            rationale: ["The single task card is ready after invalid prose dependencies are ignored."],
            risks: [],
            edits: [{ path: "README.md", content: "# Fixture\n", rationale: "Create the fixture README." }]
          })
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Create a README through a task card with a prose dependency.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval", JSON.stringify(created.summary.lastFailure));
    const taskCards = JSON.parse((await service.readArtifact(created.run.id, "tasks/task-cards.json")).content) as {
      cards: Array<{ id: string; dependencies: string[] }>;
    };
    assert.equal(taskCards.cards[0].id, "task-docs");
    assert.deepEqual(taskCards.cards[0].dependencies, []);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("branch-native coding recovers fenced filePath edit proposals from model transcripts", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(path.join(repoPath, "src"), { recursive: true });
  await fs.writeFile(path.join(repoPath, "package.json"), JSON.stringify({ type: "module" }, null, 2), "utf8");
  await fs.writeFile(path.join(repoPath, "src/readiness.js"), "export const ready = true;\n", "utf8");
  let plannerPrompt = "";
  let plannerRepoPath = "";
  let implementationPrompt = "";
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coding-plan") {
          plannerPrompt = request.userPrompt;
          plannerRepoPath = request.run.repoPath;
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-model",
            text: JSON.stringify({
              repoFindings: ["README.md is missing."],
              candidateFiles: ["README.md"],
              planSteps: ["Create README.md."],
              assumptions: [],
              unknowns: [],
              failureModes: [],
              requiredTests: ["node -e process.exit(0)"],
              doNotTrustWithoutVerifying: [],
              taskCards: [
                {
                  id: "create-readme",
                  title: "Create README",
                  filesAllowed: ["README.md"],
                  instructions: "Create the fixture README.",
                  definitionOfDone: ["README.md exists."],
                  verification: ["node -e process.exit(0)"]
                }
              ]
            })
          };
        }
        implementationPrompt = request.userPrompt;
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: [
            "I created the requested README in the isolated workspace.",
            "",
            "```json",
            JSON.stringify({
              edits: [
                {
                  filePath: "README.md",
                  content: "# Aegis UI Regression Fixture\n\nThis fixture is used for Aegis UI workflow regression tests.\n",
                  editType: "create"
                }
              ]
            }),
            "```"
          ].join("\n")
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Create README.md if it is missing.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval", JSON.stringify(created.summary.lastFailure));
    const proposed = JSON.parse((await service.readArtifact(created.run.id, "work/proposed-edits.json")).content) as {
      edits: Array<{ path: string; content: string }>;
    };
    assert.equal(proposed.edits.length, 1);
    assert.equal(proposed.edits[0].path, "README.md");
    assert.match(proposed.edits[0].content, /Aegis UI Regression Fixture/);
    assert.notEqual(plannerRepoPath, repoPath);
    assert.doesNotMatch(plannerPrompt, new RegExp(repoPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(plannerPrompt, /Use the isolated planning workspace above as the project root/);
    assert.doesNotMatch(implementationPrompt, new RegExp(repoPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(implementationPrompt, /Use the isolated workspace above as the project root/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("branch-native coding recovers heredoc file writes from model transcripts", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(path.join(repoPath, "src"), { recursive: true });
  await fs.writeFile(path.join(repoPath, "package.json"), JSON.stringify({ scripts: { test: "node --test" }, type: "module" }, null, 2), "utf8");
  await fs.writeFile(path.join(repoPath, "src/readiness.js"), "export const ready = true;\n", "utf8");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coding-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-model",
            text: JSON.stringify({
              repoFindings: ["NOTES.md is missing."],
              candidateFiles: ["NOTES.md"],
              planSteps: ["Create NOTES.md."],
              assumptions: [],
              unknowns: [],
              failureModes: [],
              requiredTests: ["node -e process.exit(0)"],
              doNotTrustWithoutVerifying: [],
              taskCards: [
                {
                  id: "create-notes",
                  title: "Create NOTES",
                  filesAllowed: ["NOTES.md"],
                  instructions: "Create the fixture notes file.",
                  definitionOfDone: ["NOTES.md exists."],
                  verification: ["node -e process.exit(0)"]
                }
              ]
            })
          };
        }
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: [
            "I created the requested file:",
            "",
            "```bash",
            "cat > NOTES.md << 'EOF'",
            "# Aegis UI Regression Notes",
            "",
            "This fixture records Aegis UI workflow regression notes.",
            "EOF",
            "```"
          ].join("\n")
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Create NOTES.md if it is missing.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval", JSON.stringify(created.summary.lastFailure));
    const proposed = JSON.parse((await service.readArtifact(created.run.id, "work/proposed-edits.json")).content) as {
      edits: Array<{ path: string; content: string }>;
    };
    assert.equal(proposed.edits.length, 1);
    assert.equal(proposed.edits[0].path, "NOTES.md");
    assert.match(proposed.edits[0].content, /Aegis UI Regression Notes/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coding planner normalizes partial JSON plans before building task cards", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(repoPath, { recursive: true });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Existing\n", "utf8");
  await fs.writeFile(path.join(repoPath, "package.json"), JSON.stringify({ type: "module" }, null, 2), "utf8");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coding-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-model",
            text: JSON.stringify({
              repoFindings: ["README.md exists."],
              candidateFiles: ["README.md"]
            })
          };
        }
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify({
            edits: [
              {
                path: "README.md",
                content: "# Existing\n\nPlanner partial JSON fallback worked.\n"
              }
            ]
          })
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Update README.md to mention that planner partial JSON fallback worked.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval", JSON.stringify(created.summary.lastFailure));
    const planner = JSON.parse((await service.readArtifact(created.run.id, "tasks/planner.json")).content) as {
      planSteps?: string[];
      requiredTests?: string[];
    };
    assert.ok((planner.planSteps?.length ?? 0) > 0);
    assert.ok((planner.requiredTests?.length ?? 0) > 0);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("task-card repo-write approval uses aggregate patch bundle", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.writeFile(path.join(repoPath, "README.md"), "# Fixture\n", "utf8");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coding-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-model",
            text: JSON.stringify({
              repoFindings: ["README.md is present; docs/plan.md is not present yet."],
              candidateFiles: ["README.md", "docs/plan.md"],
              planSteps: ["Update README.", "Create docs plan."],
              assumptions: [],
              unknowns: [],
              failureModes: [],
              requiredTests: ["node -e process.exit(0)"],
              doNotTrustWithoutVerifying: [],
              taskCards: [
                {
                  id: "task-readme",
                  title: "Update README",
                  filesAllowed: ["README.md"],
                  instructions: "Update the root README.",
                  definitionOfDone: ["README includes the task-card update."],
                  verification: ["node -e process.exit(0)"]
                },
                {
                  id: "task-doc",
                  title: "Create docs plan",
                  dependencies: ["task-readme"],
                  filesAllowed: ["docs/plan.md"],
                  instructions: "Create the docs plan.",
                  definitionOfDone: ["docs/plan.md exists."],
                  verification: ["node -e process.exit(0)"]
                }
              ]
            })
          };
        }
        const isDocTask = request.userPrompt.includes("ID: task-doc");
        if (request.promptKind === "coding-implementation-branch") {
          if (isDocTask) {
            await fs.mkdir(path.join(request.run.repoPath, "docs"), { recursive: true });
            await fs.writeFile(path.join(request.run.repoPath, "docs", "plan.md"), "# Plan\n\nCreated by task-card two.\n", "utf8");
          } else {
            await fs.writeFile(path.join(request.run.repoPath, "README.md"), "# Fixture\n\nUpdated by task-card one.\n", "utf8");
          }
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-model",
            text: isDocTask ? "Created docs/plan.md in isolated workspace." : "Updated README.md in isolated workspace."
          };
        }
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify(
            isDocTask
              ? {
                  summary: "Create docs plan.",
                  rationale: ["Second task-card edit."],
                  risks: [],
                  edits: [{ path: "docs/plan.md", content: "# Plan\n\nCreated by task-card two.\n" }]
                }
              : {
                  summary: "Update README.",
                  edits: [{ path: "README.md", content: "# Fixture\n\nUpdated by task-card one.\n" }]
                }
          )
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Apply two task-card documentation edits.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval", JSON.stringify(created.summary.lastFailure));
    const proposed = JSON.parse((await service.readArtifact(created.run.id, "work/proposed-edits.json")).content) as { edits: Array<{ path: string }> };
    assert.deepEqual(proposed.edits.map((edit) => edit.path).sort(), ["README.md", "docs/plan.md"]);
    const bundle = JSON.parse((await service.readArtifact(created.run.id, "work/repo-write-bundle.json")).content) as {
      bundleHash: string;
      files: Array<{ path: string }>;
    };
    assert.deepEqual(bundle.files.map((file) => file.path).sort(), ["README.md", "docs/plan.md"]);
    const approval = service.getRun(created.run.id).approvals.find((item) => item.actionType === "repo-write");
    assert.equal(approval?.status, "pending");
    const evidence = approval?.evidence as { patchBundleHash: string; files: Array<{ path: string }> } | undefined;
    assert.equal(evidence?.patchBundleHash, bundle.bundleHash);
    assert.deepEqual(evidence?.files.map((file) => file.path).sort(), ["README.md", "docs/plan.md"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("intermediate task cards can defer repo-write verification to downstream patch tasks", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.writeFile(path.join(repoPath, "README.md"), "# Fixture\n", "utf8");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coding-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-model",
            text: JSON.stringify({
              repoFindings: ["README.md exists and is the downstream edit target."],
              candidateFiles: ["README.md"],
              planSteps: ["Confirm the requested marker.", "Update README with the requested marker."],
              assumptions: [],
              unknowns: [],
              failureModes: ["The run-level verifier must not run before the patch task."],
              requiredTests: ["node -e \"const fs=require('fs'); process.exit(fs.readFileSync('README.md','utf8').includes('deferred downstream marker') ? 0 : 1)\""],
              doNotTrustWithoutVerifying: ["Do not approve until README contains the marker in the disposable copy."],
              taskCards: [
                {
                  id: "confirm-marker",
                  title: "Confirm marker",
                  filesAllowed: ["README.md"],
                  instructions: "Confirm README is the right downstream target. Do not edit yet.",
                  definitionOfDone: ["The downstream target is identified."],
                  verification: ["Confirm README is the downstream target."]
                },
                {
                  id: "update-readme",
                  title: "Update README",
                  dependencies: ["confirm-marker"],
                  filesAllowed: ["README.md"],
                  instructions: "Add the deferred downstream marker to README.",
                  definitionOfDone: ["README includes the deferred downstream marker."],
                  verification: ["node -e \"const fs=require('fs'); process.exit(fs.readFileSync('README.md','utf8').includes('deferred downstream marker') ? 0 : 1)\""]
                }
              ]
            })
          };
        }
        const isPatchTask = request.userPrompt.includes("ID: update-readme");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify(
            isPatchTask
              ? {
                  summary: "Update README.",
                  rationale: ["The downstream task is responsible for the actual repo edit."],
                  risks: [],
                  edits: [{ path: "README.md", content: "# Fixture\n\ndeferred downstream marker\n", rationale: "Add the marker after the coordination card." }]
                }
              : {
                  summary: "Confirmed downstream target.",
                  rationale: ["README.md is the downstream target."],
                  risks: [],
                  edits: []
                }
          )
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Use an intermediate task card before updating README with the deferred downstream marker.",
      repoPath,
      verifier: {
        command: ["node", "-e", "const fs=require('fs'); process.exit(fs.readFileSync('README.md','utf8').includes('deferred downstream marker') ? 0 : 1);"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval", JSON.stringify(created.summary.lastFailure));
    const taskCards = JSON.parse((await service.readArtifact(created.run.id, "tasks/task-cards.json")).content) as {
      cards: Array<{ id: string; status: string }>;
    };
    assert.deepEqual(taskCards.cards.map((card) => [card.id, card.status]), [
      ["confirm-marker", "passed"],
      ["update-readme", "passed"]
    ]);
    const firstVerification = JSON.parse((await service.readArtifact(created.run.id, "tasks/task-cards/confirm-marker/verification.json")).content) as {
      commands: Array<{ output?: string }>;
    };
    assert.match(JSON.stringify(firstVerification), /deferred/i);
    const proposed = JSON.parse((await service.readArtifact(created.run.id, "work/proposed-edits.json")).content) as { edits: Array<{ path: string }> };
    assert.deepEqual(proposed.edits.map((edit) => edit.path), ["README.md"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("task-card verifier commands use card verification entries before run fallback", () => {
  assert.deepEqual(parseTaskCardVerifierCommand("npm run lint"), ["npm", "run", "lint"]);
  assert.deepEqual(parseTaskCardVerifierCommand("[\"node\",\"-e\",\"process.exit(0)\"]"), ["node", "-e", "process.exit(0)"]);
  assert.deepEqual(parseTaskCardVerifierCommand("node -e \"console.log('ok')\""), ["node", "-e", "console.log('ok')"]);

  assert.deepEqual(
    taskCardVerifierCommands({ id: "task-01", verification: ["npm test", "npm run lint"] }, ["node", "-e", "process.exit(0)"]).map((item) => item.command),
    [
      ["npm", "test"],
      ["npm", "run", "lint"]
    ]
  );
  assert.deepEqual(
    taskCardVerifierCommands({ id: "task-01", verification: ["node", "-e", "process.exit(0)"] }, ["node", "-e", "process.exit(0)"]).map((item) => item.command),
    [["node", "-e", "process.exit(0)"]]
  );
  assert.deepEqual(
    taskCardVerifierCommands({ id: "task-01", verification: ["Verify the UI renders without overlap."] }, ["node", "-e", "process.exit(0)"]).map((item) => item.command),
    [["node", "-e", "process.exit(0)"]]
  );
  assert.deepEqual(
    taskCardVerifierCommands({ id: "task-01", verification: ["npm test command completes with all tests passing"] }, ["npm", "test"]).map((item) => item.command),
    [["npm", "test"]]
  );
});

test("coding-stage executor candidate selection includes focused regression suite", () => {
  const candidates = selectCodingCandidateFiles(
    "Update the coding-stage-executor task-card workflow and its regression coverage.",
    [
      "README.md",
      "src/orchestrator/service.ts",
      "src/workflows/coding-stage-executor.ts",
      "tests/coding-stage-executor.test.ts",
      "tests/run-lifecycle-service.test.ts",
      "workflows/coding-implementation.workflow.json",
      "workflows/self-development.workflow.json"
    ],
    ""
  );

  assert.deepEqual(candidates.slice(0, 6), [
    "workflows/coding-implementation.workflow.json",
    "workflows/self-development.workflow.json",
    "src/workflows/coding-stage-executor.ts",
    "src/orchestrator/service.ts",
    "tests/coding-stage-executor.test.ts",
    "README.md"
  ]);
});
