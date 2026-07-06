import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { HarnessDatabase } from "../src/db/database";
import { ModelGateway } from "../src/model-runtime";
import { createHarnessService, HarnessService } from "../src/orchestrator";
import { TraceEvent } from "../src/shared/types";

async function createTestBaseDir(): Promise<string> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-transactions-"));
  await fs.mkdir(path.join(baseDir, "repo"), { recursive: true });
  await fs.mkdir(path.join(baseDir, "workflows"), { recursive: true });
  await fs.cp(path.resolve(process.cwd(), "src", "skills", "manifests"), path.join(baseDir, "src", "skills", "manifests"), { recursive: true });
  return baseDir;
}

function humanReviewedApproval(note = "Evidence, hashes, and policy class reviewed."): Record<string, unknown> {
  return {
    actorType: "human",
    reviewedEvidence: true,
    reviewedHashes: true,
    reviewedPolicyClass: true,
    reviewerNote: note
  };
}

function serviceDatabase(service: HarnessService): HarnessDatabase {
  return (service as unknown as { dependencies: { database: HarnessDatabase } }).dependencies.database;
}

function createCodingEditGateway(readmeContent: string): ModelGateway {
  return {
    async generate(request) {
      const payload =
        request.promptKind === "coding-plan"
          ? {
              repoFindings: ["README.md contains the target content for this fixture."],
              candidateFiles: ["README.md"],
              planSteps: ["Read README.md.", "Propose a bounded README.md edit.", "Verify before approval."],
              assumptions: ["The fixture repository contains README.md."],
              unknowns: [],
              failureModes: ["The approved patch bundle could drift before finalize."],
              requiredTests: ["Run the configured verifier command."],
              doNotTrustWithoutVerifying: ["Do not apply repo writes unless the approved patch hash still matches."]
            }
          : {
              summary: "Update README after approval.",
              rationale: ["Exercise the finalize-time repo write path."],
              risks: ["The patch must remain bound to the approval hash."],
              edits: [
                {
                  path: "README.md",
                  content: readmeContent,
                  rationale: "Bounded approval-gated repo edit."
                }
              ]
            };

      return {
        provider: request.run.workerProvider,
        model: request.run.workerModel ?? "test-model",
        text: JSON.stringify(payload)
      };
    }
  };
}

test("database transaction rolls back trace writes on failure", async () => {
  const baseDir = await createTestBaseDir();
  const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "agent-harness.db"));

  try {
    const event: TraceEvent = {
      id: "trace_transaction_fixture",
      runId: "run_transaction_fixture",
      type: "run.created",
      actor: "test",
      payload: {},
      timestamp: new Date().toISOString()
    };

    assert.throws(
      () =>
        database.transaction(() => {
          database.createTraceEvent(event);
          throw new Error("Injected transaction failure.");
        }),
      /Injected transaction failure/
    );

    assert.deepEqual(database.listTraceEvents(event.runId), []);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("approval resume rolls back decision, job, and run updates on mid-transition failure", async () => {
  const baseDir = await createTestBaseDir();
  await fs.writeFile(path.join(baseDir, "repo", "README.md"), "# Original\n", "utf8");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: createCodingEditGateway("# Transaction Boundary Test\n")
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Create an approval that will fail midway through resume.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval");
    assert.equal(created.approvals.length, 1);
    const database = serviceDatabase(service);
    const originalUpdateRun = database.updateRun.bind(database);
    database.updateRun = ((run) => {
      if (run.id === created.run.id && run.status === "running") {
        throw new Error("Injected approval resume failure.");
      }
      originalUpdateRun(run);
    }) as HarnessDatabase["updateRun"];

    try {
      await assert.rejects(
        () => service.approveCheckpoint(created.approvals[0].id, humanReviewedApproval()),
        /Injected approval resume failure/
      );
    } finally {
      database.updateRun = originalUpdateRun as HarnessDatabase["updateRun"];
    }

    const afterFailure = service.getRun(created.run.id);
    assert.equal(afterFailure.run.status, "waiting_for_approval");
    assert.equal(afterFailure.approvals[0].status, "pending");
    assert.ok(afterFailure.jobs.some((job) => job.stage === "review" && job.status === "blocked"));
    assert.equal(afterFailure.jobs.some((job) => job.stage === "finalize"), false);
    assert.equal(
      service.getTimeline(created.run.id).some((event) => event.type === "approval.approved"),
      false
    );

    const resumed = await service.approveCheckpoint(created.approvals[0].id, humanReviewedApproval("Retry after rollback."));
    assert.equal(resumed.run.status, "completed");
    assert.equal(resumed.approvals[0].status, "approved");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
