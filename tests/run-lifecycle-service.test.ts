import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { createHarnessService } from "../src/orchestrator";
import { automationDetailsSchema } from "../src/shared/contracts";
import { createCodingEditGateway, createTestBaseDir } from "../test-helpers/coordinator-fixtures";

test("create-run persists state, creates a workspace, and finalizes on verifier pass", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);

  try {
    const created = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Create a durable coding workflow run",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    assert.equal(created.run.status, "completed");
    assert.equal(created.run.currentStage, "finalize");
    await fs.access(created.run.workspacePath);

    const artifacts = await service.listArtifacts(created.run.id);
    assert.deepEqual(
      artifacts,
      [
        "evals/coding-verification.json",
        "evals/repo-write-scope.json",
        "evals/verifier.txt",
        "final/summary.md",
        "goal.md",
        "manifest.json",
        "plan.md",
        "reviews/review.md",
        "tasks/current-task-card.json",
        "tasks/planner.json",
        "tasks/prepare.json",
        "tasks/task-cards.json",
        "tasks/task-cards/task-01/implementation.md",
        "tasks/task-cards/task-01/proposed-edits.json",
        "tasks/task-cards/task-01/verification.json",
        "tasks/task-cards/task-01/verifier.txt",
        "tasks/task-cards/task-02/implementation.md",
        "tasks/task-cards/task-02/proposed-edits.json",
        "tasks/task-cards/task-02/verification.json",
        "tasks/task-cards/task-02/verifier.txt",
        "tasks/task-cards/task-03/implementation.md",
        "tasks/task-cards/task-03/proposed-edits.json",
        "tasks/task-cards/task-03/verification.json",
        "tasks/task-cards/task-03/verifier.txt",
        "tasks/task-cards/task-04/implementation.md",
        "tasks/task-cards/task-04/proposed-edits.json",
        "tasks/task-cards/task-04/verification.json",
        "tasks/task-cards/task-04/verifier.txt",
        "tasks/task-ledger.json",
        "work/implementation.md",
        "work/proposed-diff.patch",
        "work/proposed-edits.json",
        "work/repo-write-bundle.json",
        "workflow.json"
      ]
    );

    const timeline = service.getTimeline(created.run.id);
    assert.equal(timeline[0]?.type, "run.created");
    assert.equal(timeline[0]?.domain, "run");
    assert.equal(timeline[0]?.action, "created");
    assert.ok(timeline.some((event) => event.type === "job.queued"));
    assert.ok(timeline.some((event) => event.type === "job.started"));
    assert.ok(timeline.some((event) => event.type === "job.completed"));
    assert.ok(timeline.some((event) => event.type === "run.finalized"));
    assert.equal(created.summary.currentCheckpoint, "completed");
    assert.equal(created.summary.queueCounts.completed >= 1, true);
    assert.equal(created.summary.invariantWarnings.length, 0);

    const plan = await service.readArtifact(created.run.id, "plan.md");
    assert.match(plan.content, /## Assumptions/);
    assert.match(plan.content, /## Unknowns/);
    assert.match(plan.content, /## Failure Modes/);
    assert.match(plan.content, /## Required Tests/);
    assert.match(plan.content, /## Do Not Trust Without Verifying/);
	    const ledger = JSON.parse((await service.readArtifact(created.run.id, "tasks/task-ledger.json")).content) as {
	      taskCards: Array<{ status: string; artifacts: string[] }>;
	      repoWrite: { requested: boolean; applied: boolean; files: string[] };
	      summaryArtifact: string;
	    };
	    const finalSummary = (await service.readArtifact(created.run.id, "final/summary.md")).content;
	    assert.match(finalSummary, /## Outcome/);
	    assert.match(finalSummary, /## Updated Files/);
	    assert.match(finalSummary, /## Verification/);
	    assert.match(finalSummary, /## Inspection/);
	    assert.doesNotMatch(finalSummary, /## Goal/);
	    assert.doesNotMatch(finalSummary.slice(0, 400), /Goal: Create a durable coding workflow run/);
	    assert.equal(ledger.summaryArtifact, "final/summary.md");
    assert.ok(ledger.taskCards.every((card) => card.status === "complete"));
    assert.ok(ledger.taskCards.every((card) => card.artifacts.length >= 1));
    assert.equal(ledger.repoWrite.requested, false);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("delete-run clears linked conversation state", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const created = await service.createQueuedRun({
      workflowTemplateId: "coding-implementation",
      goal: "Exercise deleted run cleanup",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });
    const conversation = service.createConversationSession({
      title: "Deleted run cleanup",
      origin: "dashboard",
      activeRunId: created.run.id
    });
    service.appendConversationEvent(conversation.session.id, {
      source: "coordinator",
      type: "run-link",
      content: "Open linked run.",
      runId: created.run.id
    });

    service.deleteRun(created.run.id);

    const afterDelete = service.getConversationSession(conversation.session.id);
    assert.equal(afterDelete.session.activeRunId, undefined);
    assert.equal(afterDelete.events.some((event) => event.runId === created.run.id), false);
    assert.equal(service.listRuns().some((run) => run.id === created.run.id), false);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coding task-card controls block, retry, and escalate queued work", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const created = await service.createQueuedRun({
      workflowTemplateId: "coding-implementation",
      goal: "Exercise task-card control actions",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    await service.runWorkerCycle(created.run.id, 1);
    await service.runWorkerCycle(created.run.id, 1);
    assert.ok((await service.listArtifacts(created.run.id)).includes("tasks/task-cards.json"));

    const blocked = await service.controlRunTaskCard(created.run.id, "task-01", {
      action: "block",
      reason: "Need operator input."
    });
    assert.equal(blocked.run.status, "paused");
    assert.equal(blocked.taskQueue.activeTaskId, "task-01");
    assert.equal(blocked.taskQueue.cards.find((card) => card.id === "task-01")?.status, "blocked");

    const retried = await service.controlRunTaskCard(created.run.id, "task-01", {
      action: "retry",
      reason: "Resume after operator input."
    });
    assert.equal(retried.run.status, "running");
    assert.equal(retried.run.currentStage, "execute");
    assert.equal(retried.taskQueue.cards.find((card) => card.id === "task-01")?.status, "in_progress");
    assert.ok(service.getRun(created.run.id).jobs.some((job) => job.stage === "execute" && job.status === "pending"));

    const escalated = await service.controlRunTaskCard(created.run.id, "task-01", {
      action: "escalate",
      reason: "Needs architect diagnosis."
    });
    assert.equal(escalated.run.status, "running");
    assert.equal(escalated.run.currentStage, "repair");
    assert.equal(escalated.run.repairCount, 1);
    assert.equal(escalated.taskQueue.cards.find((card) => card.id === "task-01")?.status, "escalated");
    assert.ok(service.getRun(created.run.id).jobs.some((job) => job.stage === "repair" && job.status === "pending"));
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("queued run creation deduplicates identical active retry submissions", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const input = {
      workflowTemplateId: "single-agent-coding",
      worker: {
        provider: "codex" as const,
        model: "gpt-5.4-mini"
      },
      goal: "Project: TestSite\n\nPlease update index.html.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    };

    const first = await service.createQueuedRun(input);
    const second = await service.createQueuedRun({
      ...input,
      goal: "Project: TestSite\n\nPlease update index.html."
    });

    assert.equal(second.run.id, first.run.id);
    assert.equal(service.listRuns().filter((run) => run.goal === input.goal).length, 1);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("queued run creation deduplicates concurrent identical submissions", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const input = {
      workflowTemplateId: "research-memo",
      worker: {
        provider: "codex" as const,
        model: "gpt-5.4-mini"
      },
      goal: "Research the same source set once, even if the retry action is submitted twice.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: false
    };

    const [first, second] = await Promise.all([
      service.createQueuedRun(input),
      service.createQueuedRun({ ...input })
    ]);

    assert.equal(second.run.id, first.run.id);
    assert.equal(service.listRuns().filter((run) => run.goal === input.goal).length, 1);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("scheduled automation maintenance queues due runs and advances next run time", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);

  try {
    const details = service.createAutomationDefinition({
      name: "Scheduled provider smoke",
      status: "enabled",
      mode: "coordinator-run",
      trigger: {
        type: "schedule",
        config: {
          everyMinutes: 30
        }
      },
      workflowTemplateId: "provider-smoke",
      request: "Run provider smoke from schedule.",
      repoPath: path.join(baseDir, "repo"),
      verifierCommand: ["node", "-e", "process.exit(0)"],
      approvalPolicyClass: "read-only"
    });
    automationDetailsSchema.parse(details);

    const firstScan = await service.runScheduledAutomations(new Date("2030-01-01T00:00:00.000Z"));
    assert.equal(firstScan.scanned, 1);
    assert.equal(firstScan.triggered.length, 1);
    assert.equal(firstScan.triggered[0].automationId, details.automation.id);
    assert.equal(firstScan.triggered[0].nextRunAt, "2030-01-01T00:30:00.000Z");

    const fetched = service.getAutomationDefinition(details.automation.id);
    assert.equal(fetched.runs.length, 1);
    assert.equal(fetched.runs[0].triggerSource, "system");
    assert.equal(fetched.automation.trigger.type, "schedule");
    assert.equal(fetched.automation.trigger.config.nextRunAt, "2030-01-01T00:30:00.000Z");

    const secondScan = await service.runScheduledAutomations(new Date("2030-01-01T00:05:00.000Z"));
    assert.equal(secondScan.triggered.length, 0);
    assert.ok(secondScan.skipped.some((skip) => skip.reason === "not-due"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("verifier failure routes through repair and re-verifies before finalizing", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);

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

    const created = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Exercise repair flow",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", verifierScript]
      }
    });

    assert.equal(created.run.status, "completed");
    assert.equal(created.run.repairCount, 1);
    const artifacts = await service.listArtifacts(created.run.id);
    assert.ok(artifacts.includes("work/repair.md"));
    assert.ok(artifacts.includes("work/architect-diagnosis.md"));
    assert.ok(artifacts.includes("work/architect-guidance.json"));

    const timeline = service.getTimeline(created.run.id).map((event) => event.type);
    assert.ok(timeline.includes("verifier.failed"));
    assert.ok(timeline.includes("verifier.passed"));
    assert.ok(service.getTimeline(created.run.id).some((event) => event.actor === "stage-worker"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("pause and resume survive service restart without duplicating approvals", async () => {
  const baseDir = await createTestBaseDir();
  await fs.writeFile(path.join(baseDir, "repo", "README.md"), "# Original\n", "utf8");
  const firstService = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: createCodingEditGateway("# Paused Approval Test\n")
  });

  try {
    const created = await firstService.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Pause and resume around approval wait",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    await firstService.pauseRun(created.run.id);
    firstService.close();

    const secondService = await createHarnessService(baseDir);

    try {
      const paused = secondService.getRun(created.run.id);
      assert.equal(paused.run.status, "paused");
      assert.equal(paused.approvals.length, 1);

      const resumed = await secondService.resumeRun(created.run.id);
      assert.equal(resumed.run.status, "waiting_for_approval");
      assert.equal(resumed.approvals.length, 1);
    } finally {
      secondService.close();
    }
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("pause and resume operate on durable queued jobs before execution starts", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Pause queued work before a worker consumes it",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "queued");

    const paused = await service.pauseRun(created.run.id);
    assert.equal(paused.status, "paused");
    const pausedInbox = service.getNotificationInbox();
    assert.ok(
      pausedInbox.notifications.some((notification) =>
        notification.category === "queue" &&
        /^Run paused: coding-implementation/.test(notification.title) &&
        notification.runId === created.run.id &&
        notification.status === "unread"
      )
    );

    const pausedRun = service.getRun(created.run.id);
    assert.ok(pausedRun.jobs.some((job) => job.stage === "intake" && job.status === "blocked"));
    assert.ok(pausedRun.jobs.some((job) => job.blockReason === "run-paused"));
    assert.equal(pausedRun.summary.currentCheckpoint, "paused");
    assert.equal(pausedRun.summary.blockedReason, "run-paused");

    const resumed = await service.resumeRun(created.run.id);
    assert.equal(resumed.run.status, "running");
    assert.ok(resumed.jobs.some((job) => job.stage === "intake" && job.status === "pending"));
    assert.equal(resumed.summary.currentCheckpoint, "running");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("queued jobs persist across restart and can be processed by a later worker cycle", async () => {
  const baseDir = await createTestBaseDir();
  const firstService = await createHarnessService(baseDir, {
    autoRun: false
  });

  try {
    const created = await firstService.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Persist queued work across restart",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    assert.equal(created.run.status, "queued");
    assert.equal(created.jobs.filter((job) => job.status === "pending").length, 1);
    firstService.close();

    const secondService = await createHarnessService(baseDir, {
      autoRun: false
    });

    try {
      const processed = await secondService.runWorkerCycle(created.run.id);
      assert.ok(processed > 0);

      const finished = secondService.getRun(created.run.id);
      assert.equal(finished.run.status, "completed");
      assert.ok(finished.jobs.length >= 7);
      assert.ok(finished.jobs.some((job) => job.stage === "verify" && job.status === "completed"));
    } finally {
      secondService.close();
    }
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("retryable verifier command errors stay in durable queue state before terminal failure", async () => {
  const baseDir = await createTestBaseDir();
  const firstService = await createHarnessService(baseDir, {
    autoRun: false
  });

  try {
    const created = await firstService.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Retry queue-native verifier command errors",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["definitely-not-a-real-command"]
      }
    });

    const processed = await firstService.runWorkerCycle(created.run.id);
    assert.ok(processed > 0);

    const retrying = firstService.getRun(created.run.id);
    const verifyJob = retrying.jobs.find((job) => job.stage === "verify" && job.status === "retry_scheduled");
    assert.ok(verifyJob);
    assert.equal(retrying.run.status, "running");
    firstService.close();

    await new Promise((resolve) => setTimeout(resolve, 150));

    const secondService = await createHarnessService(baseDir, {
      autoRun: false
    });

    try {
      const secondProcessed = await secondService.runWorkerCycle(created.run.id);
      assert.ok(secondProcessed > 0);

      const failed = secondService.getRun(created.run.id);
      assert.equal(failed.run.status, "failed");
      assert.ok(failed.jobs.some((job) => job.stage === "verify" && job.status === "failed"));
      assert.equal(failed.summary.currentCheckpoint, "failed");
      assert.equal(failed.summary.lastFailure?.source, "job");
      assert.ok(failed.summary.invariantWarnings.length === 0);
      assert.ok(
        secondService
          .getTimeline(created.run.id)
          .some((event) => event.type === "job.retry_scheduled" && event.payload.reason === "verifier-command-error")
      );
    } finally {
      secondService.close();
    }
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("worker configuration persists on queued runs before execution", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "research-memo",
      worker: {
        provider: "ollama",
        model: "qwen3-coder:480b-cloud"
      },
      goal: "Persist external worker configuration.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    assert.equal(created.run.status, "queued");
    assert.equal(created.run.workerProvider, "ollama");
    assert.equal(created.run.workerModel, "qwen3-coder:480b-cloud");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
