import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { createHarnessService } from "../src/orchestrator";
import { PolicyEngine } from "../src/policy";
import {
  approvalCheckpointSchema,
  approvalQueueSnapshotSchema,
  artifactIndexSnapshotSchema,
  auditViewSnapshotSchema,
  repoWritePatchBundleApprovalEvidenceSchema,
  taskSessionDetailsSchema
} from "../src/shared/contracts";
import { ModelGateway } from "../src/model-runtime";

test("repo write requests create approval checkpoints and approval completes the run", async () => {
  const baseDir = await createTestBaseDir();
  await fs.writeFile(path.join(baseDir, "repo", "README.md"), "# Original\n", "utf8");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: createCodingEditGateway("# Approved By Test\n")
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Require approval before external writes",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval");
    assert.equal(created.approvals.length, 1);
    assert.equal(created.approvals[0].actionType, "repo-write");
    assert.equal(created.approvals[0].actionClass, "repo-write-requires-approval");
    assert.equal(created.approvals[0].riskLevel, "high");
    assert.equal(created.approvals[0].policyDecision.auditRequired, true);
    assert.ok(created.jobs.some((job) => job.stage === "review" && job.status === "blocked"));
    assert.equal(created.summary.currentCheckpoint, "approval");
    assert.equal(created.summary.pendingApprovalCount, 1);
    assert.equal(created.summary.blockedReason, created.approvals[0].reason);

    const resumed = await service.approveCheckpoint(created.approvals[0].id, humanReviewedApproval());
    assert.equal(resumed.run.status, "completed");
    assert.equal(resumed.approvals[0].status, "approved");
    assert.ok(resumed.summary.invariantWarnings.every((warning) => !warning.includes("approval")));
    assert.ok(resumed.jobs.some((job) => job.stage === "review" && job.status === "superseded"));
    assert.ok(resumed.jobs.some((job) => job.stage === "finalize" && job.status === "completed"));
    assert.ok(
      service.getTimeline(created.run.id).some(
        (event) =>
          event.type === "policy.evaluated" &&
          event.payload.actionType === "repo-write" &&
          event.payload.actionClass === "repo-write-requires-approval"
      )
    );
    assert.ok(
      service.getTimeline(created.run.id).some(
        (event) =>
          event.type === "approval.requested" &&
          event.payload.actionType === "repo-write" &&
          event.payload.actionClass === "repo-write-requires-approval"
      )
    );
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("policy engine classifies future high-risk actions as blocked and auditable", () => {
  const policy = new PolicyEngine();

  for (const actionType of ["purchase", "trade", "tax-advice", "network-change", "device-control", "self-extension"]) {
    const decision = policy.evaluate(actionType);
    assert.equal(decision.allowed, false);
    assert.equal(decision.implemented, false);
    assert.equal(decision.requiresApproval, true);
    assert.equal(decision.auditRequired, true);
    assert.equal(decision.riskLevel, "critical");
    assert.notEqual(decision.actionClass, "forbidden");
  }

  const selfDevelopment = policy.evaluate("self-development");
  assert.equal(selfDevelopment.allowed, true);
  assert.equal(selfDevelopment.implemented, true);
  assert.equal(selfDevelopment.requiresApproval, true);
  assert.equal(selfDevelopment.actionClass, "self-extension-requires-approval");
});

test("rejecting an approval checkpoint cancels the run deterministically", async () => {
  const baseDir = await createTestBaseDir();
  await fs.writeFile(path.join(baseDir, "repo", "README.md"), "# Original\n", "utf8");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: createCodingEditGateway("# Rejected By Test\n")
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Cancel on rejected approval",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    const rejected = await service.rejectCheckpoint(created.approvals[0].id, humanRejectedApproval());
    assert.equal(rejected.run.status, "canceled");
    assert.equal(rejected.approvals[0].status, "rejected");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("approval checkpoints are single-decision and idempotency guarded", async () => {
  const baseDir = await createTestBaseDir();
  const repoFile = path.join(baseDir, "repo", "README.md");
  await fs.writeFile(repoFile, "# Original\n", "utf8");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: createCodingEditGateway("# Approved Once\n")
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Apply an approval exactly once.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    await service.approveCheckpoint(created.approvals[0].id, humanReviewedApproval());
    await assert.rejects(
      () => service.approveCheckpoint(created.approvals[0].id, humanReviewedApproval("Second approval attempt.")),
      /already been decided/
    );
    await assert.rejects(
      () => service.rejectCheckpoint(created.approvals[0].id, humanRejectedApproval("Reject after approve.")),
      /already been decided/
    );

    const approvals = service.getRun(created.run.id).approvals;
    assert.equal(approvals[0].status, "approved");
    assert.match(approvals[0].reviewerDecision ?? "", /approved/);
    assert.equal(await fs.readFile(repoFile, "utf8"), "# Approved Once\n");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("approved coding runs can apply prepared repo edits during finalize", async () => {
  const baseDir = await createTestBaseDir();
  const repoFile = path.join(baseDir, "repo", "README.md");
  await fs.writeFile(repoFile, "# Original\n", "utf8");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: createCodingEditGateway("# Updated By Harness\n")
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
    approvalCheckpointSchema.parse(created.approvals[0]);
    const evidence = repoWritePatchBundleApprovalEvidenceSchema.parse(created.approvals[0].evidence);
    assert.equal(evidence.evidenceKind, "repo-write-patch-bundle");
    assert.equal(evidence.evidenceVersion, "1.0");
    assert.equal(evidence.patchBundleArtifact, "work/repo-write-bundle.json");
    assert.equal(typeof evidence.patchBundleHash, "string");
    assert.throws(() => repoWritePatchBundleApprovalEvidenceSchema.parse({ ...evidence, patchBundleHash: undefined }));
    assert.throws(() =>
      approvalCheckpointSchema.parse({
        ...created.approvals[0],
        evidence: {
          ...evidence,
          evidenceVersion: "2.0"
        }
      })
    );

    const approvalQueue = await service.getApprovalQueue();
    approvalQueueSnapshotSchema.parse(approvalQueue);
    assert.equal(approvalQueue.pendingCount, 1);
    assert.equal(approvalQueue.pending[0].approval.id, created.approvals[0].id);
    assert.equal(approvalQueue.pending[0].coordinatorAuthority, "unknown");
    assert.ok(approvalQueue.pending[0].evidenceArtifacts.some((artifact) => artifact.path === "work/repo-write-bundle.json" && artifact.exists));
    assert.ok(approvalQueue.pending[0].evidenceHashes.some((hash) => hash.label === "patchBundleHash"));
    assert.ok(approvalQueue.pending[0].evidenceHashes.some((hash) => hash.label.endsWith(".beforeSha256")));
    assert.equal(approvalQueue.pending[0].taskSession?.role, "reviewer");
    assert.ok(approvalQueue.pending[0].relatedTraceEvents.some((event) => event.type === "approval.requested"));

    const canceled = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Canceled approval should not remain actionable",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });
    assert.equal(canceled.run.status, "waiting_for_approval");
    await service.cancelRun(canceled.run.id);
    const queueAfterCancel = await service.getApprovalQueue();
    assert.equal(queueAfterCancel.pendingCount, 1);
    assert.equal(queueAfterCancel.pending[0].approval.id, created.approvals[0].id);
    assert.ok(queueAfterCancel.pending.every((item) => item.run.id !== canceled.run.id));

    const artifactIndex = await service.getArtifactIndex(created.run.id);
    artifactIndexSnapshotSchema.parse(artifactIndex);
    const patchBundle = artifactIndex.artifacts.find((artifact) => artifact.path === "work/repo-write-bundle.json");
    assert.ok(patchBundle);
    assert.equal(patchBundle.purpose, "approval-bundle");
    assert.equal(patchBundle.previewType, "json");
    assert.equal(patchBundle.sha256.length, 64);
    assert.deepEqual(patchBundle.relatedApprovalIds, [created.approvals[0].id]);
    const verifierSession = service.listTaskSessions(created.run.id).find((session) => session.role === "verifier");
    assert.ok(verifierSession);
    taskSessionDetailsSchema.parse(service.getTaskSession(verifierSession.id));

    const resumed = await service.approveCheckpoint(created.approvals[0].id, humanReviewedApproval());
    assert.equal(resumed.run.status, "completed");
    assert.match(await fs.readFile(repoFile, "utf8"), /Updated By Harness/);
    assert.ok((await service.listArtifacts(created.run.id)).includes("work/repo-write-applied.json"));

    const audit = await service.exportRunAudit(created.run.id);
    assert.ok(audit.approvals.some((approval) => approval.actionType === "repo-write"));
    assert.ok(audit.artifacts.some((artifact) => artifact.path === "work/repo-write-bundle.json" && artifact.sha256.length === 64));

    const auditView = await service.getAuditView(created.run.id);
    auditViewSnapshotSchema.parse(auditView);
    assert.ok(auditView.narrative.some((entry) => entry.summary.includes("Approval requested")));
    assert.ok(
      auditView.approvalTimeline.some(
        (item) =>
          item.approval.actionType === "repo-write" &&
          item.evidenceArtifacts.some((artifact) => artifact.path === "work/repo-write-bundle.json" && artifact.exists) &&
          item.evidenceHashes.some((hash) => hash.label === "patchBundleHash") &&
          item.traceEvents.some((event) => event.type === "approval.requested")
      )
    );
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

async function createTestBaseDir(): Promise<string> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-approvals-"));
  await fs.mkdir(path.join(baseDir, "repo"), { recursive: true });
  await fs.mkdir(path.join(baseDir, "workflows"), { recursive: true });
  await fs.cp(path.resolve(process.cwd(), "src", "skills", "manifests"), path.join(baseDir, "src", "skills", "manifests"), { recursive: true });
  return baseDir;
}

function createCodingEditGateway(readmeContent: string): ModelGateway {
  return {
    async generate(request) {
      if (request.promptKind === "coding-implementation-branch") {
        const targetPath = path.join(request.run.repoPath, "README.md");
        await fs.mkdir(path.dirname(targetPath), { recursive: true });
        await fs.writeFile(targetPath, readmeContent, "utf8");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: "Updated README.md in the isolated workspace."
        };
      }
      const payload =
        request.promptKind === "coding-plan"
          ? {
              repoFindings: ["README.md contains the target content for this fixture."],
              candidateFiles: ["README.md"],
              planSteps: ["Read README.md.", "Propose a bounded README.md edit.", "Verify before approval."],
              assumptions: ["The fixture repository contains README.md."],
              unknowns: ["No hidden files are relevant to this fixture."],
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

function humanReviewedApproval(note = "Evidence, hashes, and policy class reviewed."): Record<string, unknown> {
  return {
    actorType: "human",
    reviewedEvidence: true,
    reviewedHashes: true,
    reviewedPolicyClass: true,
    reviewerNote: note
  };
}

function humanRejectedApproval(note = "Rejected by human reviewer."): Record<string, unknown> {
  return {
    actorType: "human",
    reviewerNote: note
  };
}
