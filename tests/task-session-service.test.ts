import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";

import { ModelGateway } from "../src/model-runtime";
import { createHarnessService } from "../src/orchestrator";
import { HarnessDatabase } from "../src/db/database";
import { commandCenterSnapshotSchema, runReplayPacketSchema, runWorkspaceSnapshotSchema, taskSessionDetailsSchema } from "../src/shared/contracts";
import { createCodingEditGateway, createTestBaseDir, waitFor } from "../test-helpers/coordinator-fixtures";

const execFileAsync = promisify(execFile);

function createRecordingCodingGateway(prompts: string[]): ModelGateway {
  const delegate = createCodingEditGateway("# Coordinator Guided Output\n");

  return {
    async generate(request) {
      prompts.push(request.userPrompt);
      const response = await delegate.generate(request);
      return {
        ...response,
        sessionEvidence: {
          providerSessionId: `provider-session-${request.task.id}`,
          usage: {
            inputTokens: 101,
            outputTokens: 37,
            cachedInputTokens: 9,
            totalTokens: 138
          },
          completionReason: "stop"
        }
      };
    }
  };
}

test("task sessions link tasks, artifacts, evaluations, model traces, and consume steering guidance", async () => {
  const baseDir = await createTestBaseDir();
  const prompts: string[] = [];
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: createRecordingCodingGateway(prompts)
  });

  try {
    const created = await service.createQueuedCoordinatorRun({
      request: "Implement a tiny README update through delegated specialists.",
      workflowTemplateId: "coding-implementation",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });
    const plannerSession = service.listTaskSessions(created.run.id).find((session) => session.role === "planner");
    assert.ok(plannerSession);
    const guided = service.addTaskGuidance(plannerSession.id, {
      instruction: "Keep the implementation bounded to README-level changes."
    });
    assert.equal(guided.events[0].consumed, false);

    const processed = await service.runWorkerCycle(created.run.id);
    assert.ok(processed > 0);
    assert.ok(prompts.some((prompt) => prompt.includes("Keep the implementation bounded to README-level changes.")));

    const completedSessions = service.listTaskSessions(created.run.id);
    assert.ok(completedSessions.some((session) => session.role === "planner" && session.taskId && session.status === "completed"));
    assert.ok(completedSessions.some((session) => session.role === "verifier" && session.taskId && session.artifactPaths.length > 0));

    const completedPlanner = completedSessions.find((session) => session.role === "planner");
    assert.ok(completedPlanner);
    const plannerDetails = service.getTaskSession(completedPlanner.id);
    taskSessionDetailsSchema.parse(plannerDetails);
    assert.equal(plannerDetails.profileRegistryEntry?.id, "profile_coding_implementation_planner");
    assert.ok(plannerDetails.task);
    assert.ok(plannerDetails.trace.some((event) => event.type === "model.completed"));
    assert.ok(plannerDetails.artifacts.includes("plan.md"));
    assert.equal(plannerDetails.events[0].consumed, true);
    assert.ok(plannerDetails.modelCalls.length > 0);
    assert.equal(plannerDetails.modelCalls[0].status, "completed");
    assert.equal(typeof plannerDetails.modelCalls[0].promptHash, "string");
    assert.equal(typeof plannerDetails.modelCalls[0].responseHash, "string");
    assert.equal(plannerDetails.modelCalls[0].contextPacketId, plannerDetails.contextPackets[0].id);
    assert.equal(plannerDetails.modelCalls[0].contextPacketSha256, plannerDetails.contextPackets[0].hashes.packetSha256);
    assert.equal(plannerDetails.modelCalls[0].sessionEvidence?.provider, "codex");
    assert.equal(plannerDetails.modelCalls[0].sessionEvidence?.model, plannerDetails.modelCalls[0].model);
    assert.equal(plannerDetails.modelCalls[0].sessionEvidence?.runId, created.run.id);
    assert.equal(plannerDetails.modelCalls[0].sessionEvidence?.taskId, plannerDetails.task.id);
    assert.equal(plannerDetails.modelCalls[0].sessionEvidence?.taskSessionId, plannerDetails.session.id);
    assert.equal(plannerDetails.modelCalls[0].sessionEvidence?.providerSessionId, `provider-session-${plannerDetails.task.id}`);
    assert.equal(plannerDetails.modelCalls[0].sessionEvidence?.usage?.inputTokens, 101);
    assert.equal(plannerDetails.modelCalls[0].sessionEvidence?.usage?.outputTokens, 37);
    assert.equal(plannerDetails.modelCalls[0].sessionEvidence?.usage?.cachedInputTokens, 9);
    assert.equal(plannerDetails.modelCalls[0].sessionEvidence?.usage?.totalTokens, 138);
    assert.equal(plannerDetails.modelCalls[0].sessionEvidence?.completionReason, "stop");
    assert.equal(plannerDetails.modelCalls[0].sessionEvidence?.contextPacketId, plannerDetails.contextPackets[0].id);
    assert.equal(plannerDetails.modelCalls[0].sessionEvidence?.contextPacketSha256, plannerDetails.contextPackets[0].hashes.packetSha256);
    assert.equal(plannerDetails.runtimeEvidence.modelSessions.available, true);
    assert.equal(plannerDetails.runtimeEvidence.modelSessions.total, plannerDetails.modelCalls.length);
    assert.ok(plannerDetails.runtimeEvidence.modelSessions.providers.includes("codex"));
    assert.equal(plannerDetails.runtimeEvidence.modelSessions.usage.inputTokens, 101);
    assert.equal(plannerDetails.runtimeEvidence.modelSessions.usage.totalTokens, 138);
    assert.equal(plannerDetails.runtimeEvidence.worktree.available, false);
    assert.equal(plannerDetails.runtimeEvidence.sandbox.available, false);
    assert.ok(plannerDetails.runtimeEvidence.missing.includes("worktree evidence unavailable"));
    assert.ok(plannerDetails.runtimeEvidence.missing.includes("sandbox evidence unavailable"));
    assert.ok(
      plannerDetails.contextPackets[0].hashes.modelCallHashes?.some(
        (call) =>
          call.promptHash === plannerDetails.modelCalls[0].promptHash &&
          call.responseHash === plannerDetails.modelCalls[0].responseHash
      )
    );
    assert.ok(
      plannerDetails.trace.some(
        (event) =>
          event.type === "model.completed" &&
          event.payload.contextPacketId === plannerDetails.contextPackets[0].id &&
          event.payload.contextPacketSha256 === plannerDetails.contextPackets[0].hashes.packetSha256
      )
    );
    assert.ok(plannerDetails.toolUses.length > 0);
    assert.ok(["completed", "failed", "blocked"].includes(plannerDetails.toolUses[0].status));
    assert.equal(typeof plannerDetails.toolUses[0].detail, "string");
    assert.equal(plannerDetails.dispatch.dispatchReason, "delegation-plan");
    assert.equal(plannerDetails.dispatch.ready, true);
    assert.equal(plannerDetails.dispatch.dependencyRollup.ready, true);
    assert.equal(plannerDetails.progress.percent, 100);
    assert.equal(plannerDetails.progress.guidance.consumed, 1);
    assert.ok(plannerDetails.eventStream.some((event) => event.type === "guidance.consumed"));

    const verifierSession = completedSessions.find((session) => session.role === "verifier");
    assert.ok(verifierSession);
    const verifierDetails = service.getTaskSession(verifierSession.id);
    assert.ok(verifierDetails.evaluations.some((evaluation) => evaluation.status === "passed"));

    const plan = service.getDelegationPlan(created.run.id);
    assert.equal(plan.status, "completed");
    assert.deepEqual(plan.tasks.map((task) => task.status), ["complete", "complete", "complete", "complete"]);
    const taskCards = JSON.parse((await service.readArtifact(created.run.id, "tasks/task-cards.json")).content) as {
      cards: Array<{ id: string; status: string; dependencies: string[]; filesAllowed: string[]; definitionOfDone: string[]; verification: string[] }>;
    };
    assert.ok(taskCards.cards.length >= 1);
    assert.ok(taskCards.cards.every((card) => card.status === "complete"));
    assert.ok(taskCards.cards[0].definitionOfDone.length > 0);
    const audit = await service.exportRunAudit(created.run.id);
    assert.equal(audit.delegationPlan?.id, plan.id);
    assert.ok(audit.taskSessions.length >= completedSessions.length);
    assert.ok(audit.steeringEvents.some((event) => event.instruction.includes("README-level")));
    assert.ok(audit.coordinatorReports.some((report) => report.summary.includes("task-session-completed")));
    assert.ok(
      audit.tasks.some((task) =>
        task.output?.modelCalls.some((call) => call.sessionEvidence?.providerSessionId === `provider-session-${plannerDetails.task?.id}`)
      )
    );
    const replayPacket = await service.createRunReplayPacket(created.run.id);
    runReplayPacketSchema.parse(replayPacket);
    assert.ok(
      replayPacket.modelTraceSummaries.some((call) => call.sessionEvidence?.providerSessionId === `provider-session-${plannerDetails.task?.id}`)
    );

    await fs.mkdir(path.join(created.run.workspacePath, "work"), { recursive: true });
    await fs.writeFile(
      path.join(created.run.workspacePath, "work", "result.json"),
      `${JSON.stringify({
        recommendedNextSteps: ["Wire the completed README update into the next fixture scenario."]
      }, null, 2)}\n`,
      "utf8"
    );
    const report = await service.createCoordinatorReport(created.run.id);
    assert.match(report.summary, /completed/);
    assert.equal(report.recommendedNextAction, "Wire the completed README update into the next fixture scenario.");
    const auditWithReport = await service.exportRunAudit(created.run.id);
    assert.ok(auditWithReport.coordinatorReports.some((item) => item.id === report.id));

    const commandCenter = service.getCommandCenter();
    assert.ok(commandCenter.activeRuns.some((row) => row.run.id === created.run.id));
    assert.equal(commandCenter.queue.pending, 0);
    commandCenterSnapshotSchema.parse(commandCenter);
    assert.ok(commandCenter.activeRuns.some((row) => row.run.id === created.run.id && row.taskSessionProgress.percent === 100));

    const workspace = await service.getRunWorkspace(created.run.id);
    runWorkspaceSnapshotSchema.parse(workspace);
    assert.equal(workspace.run.id, created.run.id);
    assert.equal(workspace.delegationPlan?.id, plan.id);
    assert.equal(workspace.runtimeEvidence.modelSessions.available, true);
    assert.ok(workspace.runtimeEvidence.modelSessions.total >= plannerDetails.modelCalls.length);
    assert.equal(workspace.runtimeEvidence.worktree.available, false);
    assert.equal(workspace.runtimeEvidence.sandbox.available, false);
    assert.ok(workspace.taskSessions.some((session) => session.session.role === "planner"));
    assert.ok(workspace.artifacts.byPurpose.coordinator.includes("coordinator/delegation-plan.json"));
    assert.ok(workspace.artifacts.index.some((artifact) => artifact.path === "coordinator/delegation-plan.json" && artifact.sha256.length === 64));
    assert.equal(workspace.auditSummary.taskSessionCount, workspace.taskSessions.length);
    assert.equal(workspace.progress.taskSessions.percent, 100);
    assert.equal(workspace.progress.guidance.consumed, 1);

    service.addTaskGuidance(completedPlanner.id, {
      instruction: "Capture this as a completed-run follow-up session."
    });
    const followUpSessions = service
      .listTaskSessions(created.run.id)
      .filter((session) => session.parentSessionId === completedPlanner.id && session.dispatchReason === "follow-up");
    assert.equal(followUpSessions.length, 1);
    assert.equal(followUpSessions[0].status, "planned");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("runtime evidence presents the configured cloud model when the provider returns a base alias", async () => {
  const baseDir = await createTestBaseDir();
  const delegate = createCodingEditGateway("# Alias Model Output\n");
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        const response = await delegate.generate(request);
        return {
          ...response,
          provider: "ollama",
          model: "qwen3-coder:480b"
        };
      }
    }
  });

  try {
    const created = await service.createQueuedCoordinatorRun({
      request: "Implement a tiny README update with the cloud Qwen coding model.",
      workflowTemplateId: "coding-implementation",
      worker: {
        provider: "ollama",
        model: "qwen3-coder:480b-cloud"
      },
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    await service.runWorkerCycle(created.run.id);

    const details = service.getRun(created.run.id);
    assert.equal(details.summary.latestModelCall?.provider, "ollama");
    assert.equal(details.summary.latestModelCall?.model, "qwen3-coder:480b-cloud");

    const workspace = await service.getRunWorkspace(created.run.id);
    assert.ok(workspace.runtimeEvidence.modelSessions.models.includes("qwen3-coder:480b-cloud"));
    assert.ok(!workspace.runtimeEvidence.modelSessions.models.includes("qwen3-coder:480b"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("stopping an active task session aborts model work and pauses the run", async () => {
  const baseDir = await createTestBaseDir();
  let seenSignal: AbortSignal | undefined;
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        seenSignal = request.signal;
        await new Promise<never>((_resolve, reject) => {
          request.signal?.addEventListener("abort", () => reject(new Error("gateway aborted by test")), { once: true });
        });
        throw new Error("unreachable");
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Start a long-running model call that can be stopped.",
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

    const stopped = await service.stopTaskSession(runningSession.id);
    assert.equal(signal.aborted, true);
    await cycle;

    const run = service.getRun(created.run.id).run;
    const finalSession = service.getTaskSession(runningSession.id);
    assert.equal(run.status, "paused");
    assert.equal(stopped.session.id, runningSession.id);
    assert.equal(finalSession.session.status, "canceled");
    assert.ok(finalSession.eventStream.some((event) => event.type === "task_session.stop_requested"));
    assert.ok(finalSession.eventStream.some((event) => event.type === "task_session.stopped"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("canceling a run aborts active model work and keeps the run canceled", async () => {
  const baseDir = await createTestBaseDir();
  let seenSignal: AbortSignal | undefined;
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        seenSignal = request.signal;
        await new Promise<never>((_resolve, reject) => {
          request.signal?.addEventListener("abort", () => reject(new Error("gateway aborted by test")), { once: true });
        });
        throw new Error("unreachable");
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Start a long-running model call that can be canceled with the run.",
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

    const canceled = await service.cancelRun(created.run.id);
    assert.equal(signal.aborted, true);
    assert.equal(canceled.status, "canceled");
    await cycle;

    const details = service.getRun(created.run.id);
    const finalSession = service.getTaskSession(runningSession.id);
    assert.equal(details.run.status, "canceled");
    assert.equal(details.summary.currentCheckpoint, "canceled");
    assert.equal(details.summary.queueCounts.running, 0);
    assert.notEqual(details.summary.latestModelCall?.status, "running");
    assert.match(details.summary.latestModelCall?.error ?? "", /canceled/i);
    assert.equal(finalSession.session.status, "canceled");
    assert.ok(finalSession.eventStream.some((event) => event.type === "task_session.stopped"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("run workspace summarizes worktree and sandbox runtime evidence from artifacts", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false
  });

  try {
    const created = await service.createQueuedRun({
      workflowTemplateId: "provider-smoke",
      goal: "Collect runtime evidence summaries.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: false
    });
    const preservedWorktree = path.join(baseDir, "preserved-worktree");
    await fs.mkdir(preservedWorktree, { recursive: true });
    await fs.mkdir(path.join(created.run.workspacePath, "work"), { recursive: true });
    await fs.writeFile(
      path.join(created.run.workspacePath, "work", "branch-worktree.json"),
      `${JSON.stringify({
        branchName: "codex/example",
        worktreePath: preservedWorktree,
        baselineCommit: "abc123",
        sourceMode: "git-worktree",
        sourceIsGitRepository: true,
        changedFiles: ["README.md", "src/index.ts"]
      }, null, 2)}\n`,
      "utf8"
    );
    await fs.writeFile(path.join(created.run.workspacePath, "work", "branch-diff.patch"), "diff --git a/README.md b/README.md\n", "utf8");
    await fs.writeFile(path.join(created.run.workspacePath, "work", "branch-summary.md"), "# Branch\n", "utf8");
    await fs.mkdir(path.join(created.run.workspacePath, "sandbox"), { recursive: true });
    await fs.writeFile(
      path.join(created.run.workspacePath, "sandbox", "sandbox-summary.json"),
      `${JSON.stringify({
        schemaVersion: "sandbox.summary.v1",
        status: "completed",
        networkPolicy: {
          requested: "enabled-for-dependency-install",
          effectiveDockerNetwork: "bridge"
        },
        dockerReadiness: {
          status: "ready"
        },
        artifactAllowlist: ["dist"],
        collectedArtifacts: ["dist/result.txt"],
        resourceLimits: {
          cpus: 1,
          memory: "768m",
          pidsLimit: 256,
          timeoutMs: 120000,
          readOnlyRootFilesystem: true,
          dockerSocketMounted: false,
          secretsInjected: false,
          runAsNonRoot: true
        }
      }, null, 2)}\n`,
      "utf8"
    );

    const runDetails = service.getRun(created.run.id);
    assert.equal(runDetails.runtimeEvidence.worktree.available, true);
    assert.equal(runDetails.runtimeEvidence.worktree.branchName, "codex/example");
    assert.equal(runDetails.runtimeEvidence.worktree.changedFileCount, 2);
    assert.equal(runDetails.runtimeEvidence.worktree.preserved, true);
    assert.equal(runDetails.runtimeEvidence.sandbox.available, true);
    assert.equal(runDetails.runtimeEvidence.sandbox.provider, "docker");
    assert.equal(runDetails.runtimeEvidence.sandbox.networkMode, "enabled-for-dependency-install");
    assert.equal(runDetails.runtimeEvidence.sandbox.resourceLimits?.dockerSocketMounted, false);
    assert.equal(runDetails.runtimeEvidence.sandbox.resourceLimits?.secretsInjected, false);

    const workspace = await service.getRunWorkspace(created.run.id);
    runWorkspaceSnapshotSchema.parse(workspace);
    assert.equal(workspace.runtimeEvidence.worktree.diffArtifactPath, "work/branch-diff.patch");
    assert.equal(workspace.runtimeEvidence.sandbox.dockerReadinessStatus, "ready");
    assert.equal(workspace.runtimeEvidence.sandbox.collectedArtifactCount, 1);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("run workspace recovers proposed file changes from persisted diff artifacts", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false
  });

  try {
    const created = await service.createQueuedRun({
      workflowTemplateId: "provider-smoke",
      goal: "Recover proposed diff evidence after restart.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: false
    });
    await fs.mkdir(path.join(created.run.workspacePath, "work"), { recursive: true });
    await fs.writeFile(
      path.join(created.run.workspacePath, "work", "proposed-diff.patch"),
      [
        "diff --git a/README.md b/README.md",
        "--- a/README.md",
        "+++ b/README.md",
        "@@ -1 +1,2 @@",
        " # Fixture",
        "+Release cockpit docs",
        "diff --git a/src/readiness.js b/src/readiness.js",
        "--- a/src/readiness.js",
        "+++ b/src/readiness.js",
        "@@ -1 +1,2 @@",
        " module.exports = {};",
        "+exports.buildReleaseCockpit = function buildReleaseCockpit() {};",
        ""
      ].join("\n"),
      "utf8"
    );
    created.run.status = "completed";
    (service as unknown as { dependencies: { database: HarnessDatabase } }).dependencies.database.updateRun(created.run);

    const workspace = await service.getRunWorkspace(created.run.id);
    runWorkspaceSnapshotSchema.parse(workspace);
    assert.equal(workspace.runtimeEvidence.worktree.available, true);
    assert.equal(workspace.runtimeEvidence.worktree.sourceMode, "diff-artifact");
    assert.equal(workspace.runtimeEvidence.worktree.diffArtifactPath, "work/proposed-diff.patch");
    assert.equal(workspace.runtimeEvidence.worktree.changedFileCount, 2);
    assert.deepEqual(
      workspace.runtimeEvidence.worktree.fileChanges?.map((change) => [change.path, change.status]),
      [
        ["README.md", "proposed"],
        ["src/readiness.js", "proposed"]
      ]
    );
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("run workspace prefers proposed diff when branch metadata has no changed files", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false
  });

  try {
    const created = await service.createQueuedRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Surface rejected proposed diff evidence.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });
    await fs.mkdir(path.join(created.run.workspacePath, "work"), { recursive: true });
    await fs.writeFile(
      path.join(created.run.workspacePath, "work", "branch-worktree.json"),
      `${JSON.stringify({
        branchName: `agent-run/${created.run.id}`,
        worktreePath: path.join(created.run.workspacePath, "repo-worktree"),
        sourceMode: "git-worktree",
        sourceIsGitRepository: true,
        changedFiles: []
      }, null, 2)}\n`,
      "utf8"
    );
    await fs.writeFile(path.join(created.run.workspacePath, "work", "branch-diff.patch"), "(no diff output)\n", "utf8");
    await fs.writeFile(
      path.join(created.run.workspacePath, "work", "proposed-diff.patch"),
      [
        "diff --git a/src/readiness.js b/src/readiness.js",
        "--- a/src/readiness.js",
        "+++ b/src/readiness.js",
        "@@ -1 +1,2 @@",
        " module.exports = {};",
        "+exports.buildReleaseCockpit = function buildReleaseCockpit() {};",
        ""
      ].join("\n"),
      "utf8"
    );
    created.run.status = "failed";
    (service as unknown as { dependencies: { database: HarnessDatabase } }).dependencies.database.updateRun(created.run);

    const workspace = await service.getRunWorkspace(created.run.id);
    runWorkspaceSnapshotSchema.parse(workspace);
    assert.equal(workspace.runtimeEvidence.worktree.sourceMode, "diff-artifact");
    assert.equal(workspace.runtimeEvidence.worktree.diffArtifactPath, "work/proposed-diff.patch");
    assert.equal(workspace.runtimeEvidence.worktree.changedFileCount, 1);
    assert.deepEqual(
      workspace.runtimeEvidence.worktree.fileChanges?.map((change) => [change.path, change.status]),
      [["src/readiness.js", "proposed"]]
    );
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("run workspace surfaces interim repo-worktree file changes before final artifacts", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false
  });

  try {
    const created = await service.createQueuedRun({
      workflowTemplateId: "provider-smoke",
      goal: "Collect live worktree evidence.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: false
    });
    const repoWorktree = path.join(created.run.workspacePath, "repo-worktree");
    await fs.mkdir(path.join(repoWorktree, "src"), { recursive: true });
    await fs.writeFile(path.join(repoWorktree, "README.md"), "# Fixture\n", "utf8");
    await execFileAsync("git", ["init"], { cwd: repoWorktree });
    await execFileAsync("git", ["config", "user.name", "Aegis"], { cwd: repoWorktree });
    await execFileAsync("git", ["config", "user.email", "aegis.invalid"], { cwd: repoWorktree });
    await execFileAsync("git", ["add", "-A"], { cwd: repoWorktree });
    await execFileAsync("git", ["commit", "-m", "baseline"], { cwd: repoWorktree });
    await fs.writeFile(path.join(repoWorktree, "README.md"), "# Fixture\n\nLive edit.\n", "utf8");
    await fs.writeFile(path.join(repoWorktree, "src", "new-helper.js"), "export const value = 1;\n", "utf8");

    const workspace = await service.getRunWorkspace(created.run.id);
    runWorkspaceSnapshotSchema.parse(workspace);
    assert.equal(workspace.runtimeEvidence.worktree.available, true);
    assert.equal(workspace.runtimeEvidence.worktree.sourceMode, "copied-workdir");
    assert.equal(workspace.runtimeEvidence.worktree.sourceIsGitRepository, false);
    assert.equal(workspace.runtimeEvidence.worktree.changedFileCount, 2);
    assert.deepEqual(workspace.runtimeEvidence.worktree.changedFiles?.sort(), ["README.md", "src/new-helper.js"]);
    assert.equal(workspace.runtimeEvidence.worktree.diffArtifactPath, undefined);
    assert.ok(workspace.runtimeEvidence.worktree.fileChanges?.some(
      (change) => change.path === "README.md" && change.status === "proposed" && change.additions === 2 && change.deletions === 0
    ));
    assert.ok(workspace.runtimeEvidence.worktree.fileChanges?.some(
      (change) => change.path === "src/new-helper.js" && change.status === "proposed"
    ));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("repair follow-up sessions inherit parent role guidance at the next execution boundary", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false
  });

  try {
    const verifierScript = [
      "const fs=require('fs');",
      "const path=require('path');",
      "const runsRoot=path.join(process.cwd(),'..','.agent-harness','runs');",
      "let repaired=false;",
      "if(fs.existsSync(runsRoot)){",
      "  for(const runId of fs.readdirSync(runsRoot)){",
      "    if(fs.existsSync(path.join(runsRoot,runId,'work','repair.md'))){ repaired=true; }",
      "  }",
      "}",
      "process.exit(repaired?0:1);"
    ].join("");
    const created = await service.createQueuedCoordinatorRun({
      request: "Exercise repair follow-up dispatch.",
      workflowTemplateId: "coding-implementation",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", verifierScript]
      }
    });

    for (let index = 0; index < 4; index += 1) {
      assert.equal(await service.runWorkerCycle(created.run.id, 1), 1);
    }

    const firstImplementer = service
      .listTaskSessions(created.run.id)
      .find((session) => session.role === "implementer" && session.status === "completed");
    assert.ok(firstImplementer);
    service.addTaskGuidance(firstImplementer.id, {
      instruction: "During repair, keep the fix focused on verifier findings only."
    });

    assert.ok(await service.runWorkerCycle(created.run.id) > 0);
    const architectSessions = service
      .listTaskSessions(created.run.id)
      .filter((session) => session.role === "architect");
    assert.equal(architectSessions.length, 1);
    assert.equal(architectSessions[0].dispatchReason, "repair");
    assert.ok(architectSessions[0].artifactPaths.includes("work/architect-guidance.json"));
    const implementerSessions = service
      .listTaskSessions(created.run.id)
      .filter((session) => session.role === "implementer")
      .sort((left, right) => left.attempt - right.attempt);
    assert.ok(implementerSessions.length >= 2);
    assert.equal(implementerSessions[1].dispatchReason, "repair");
    assert.equal(implementerSessions[1].parentSessionId, implementerSessions[0].id);
    assert.deepEqual(implementerSessions[1].dependencySessionIds, [implementerSessions[0].id]);

    const repairDetails = service.getTaskSession(implementerSessions[1].id);
    assert.ok(repairDetails.task);
    const guidance = repairDetails.task.inputs.steeringGuidance as Array<{ instruction: string }> | undefined;
    assert.ok(guidance?.some((event) => event.instruction.includes("verifier findings only")));
    const parentDetails = service.getTaskSession(implementerSessions[0].id);
    assert.equal(parentDetails.events[0].consumed, true);
    assert.equal(repairDetails.dispatch.attempt, 2);
    assert.equal(repairDetails.dispatch.parentSessionId, implementerSessions[0].id);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
