import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  buildReportDeliveryDraft,
  evaluateDeliverySendGate,
  evaluateDatabaseAccessGate,
  evaluateNdaClearanceGate,
  evaluateQuarantineGate,
  publishReportApproval,
  verifyReportDeliveryDraft,
  writeApprovalRecord
} from "../src/report-automation";
import { createHarnessService } from "../src/orchestrator";
import { ApprovalCheckpoint, RunRecord } from "../src/shared/types";
import { WorkspaceManager } from "../src/workspace";

test("NDA-required order blocks before source acquisition until clearance artifact exists", () => {
  const run = makeRun();
  const order = {
    schemaVersion: "reportops.order.v1",
    access: {
      nda: {
        required: true
      }
    }
  };

  const blocked = evaluateNdaClearanceGate({ run, order, artifactPaths: [] });
  const cleared = evaluateNdaClearanceGate({ run, order, artifactPaths: ["approvals/nda-clearance.json"] });

  assert.equal(blocked.status, "approval-required");
  if (blocked.status === "approval-required") {
    assert.equal(blocked.approval.actionType, "report-nda-clearance");
    assert.equal(blocked.approval.status, "pending");
    assert.equal(blocked.notification.severity, "warning");
    assert.equal((blocked.approval.evidence as Record<string, unknown>).requestedArtifact, "approvals/nda-clearance.json");
  }
  assert.equal(cleared.status, "proceed");
});

test("NDA gate proceeds when order does not require clearance", () => {
  const result = evaluateNdaClearanceGate({
    run: makeRun(),
    order: {
      schemaVersion: "reportops.order.v1",
      access: {
        nda: {
          required: false
        }
      }
    }
  });

  assert.equal(result.status, "proceed");
});

test("quarantine gate auto-continues for clean source and escalates failed inspection", () => {
  const run = makeRun();
  const clean = evaluateQuarantineGate({
    run,
    inspection: {
      status: "passed",
      findings: [],
      archivePath: "incoming/source.zip"
    }
  });
  const pathTraversal = evaluateQuarantineGate({
    run,
    inspection: {
      status: "failed",
      archivePath: "incoming/source.zip",
      findings: ["Archive entry escapes extraction root: ../secret.txt."],
      nestedArchives: [],
      binaryFiles: []
    }
  });

  assert.equal(clean.status, "proceed");
  assert.equal(pathTraversal.status, "approval-required");
  if (pathTraversal.status === "approval-required") {
    assert.equal(pathTraversal.approval.actionType, "source-quarantine-escalation");
    assert.match(pathTraversal.notification.summary, /escapes extraction root/);
    assert.deepEqual((pathTraversal.approval.evidence as Record<string, unknown>).findings, ["Archive entry escapes extraction root: ../secret.txt."]);
  }
});

test("database gate only escalates production live access", () => {
  const run = makeRun();

  assert.equal(evaluateDatabaseAccessGate({ run, databaseAccess: null }).status, "proceed");
  assert.equal(evaluateDatabaseAccessGate({ run, databaseAccess: { mode: "schema-only" } }).status, "proceed");
  assert.equal(evaluateDatabaseAccessGate({ run, databaseAccess: { mode: "sanitized-export" } }).status, "proceed");
  assert.equal(evaluateDatabaseAccessGate({ run, databaseAccess: { mode: "read-only-live", environment: "staging" } }).status, "proceed");

  const production = evaluateDatabaseAccessGate({
    run,
    databaseAccess: {
      mode: "production-live",
      environment: "production",
      credentialArtifact: "secrets/database-prod.json",
      summary: "Inspect production database schema and selected records."
    }
  });

  assert.equal(production.status, "approval-required");
  if (production.status === "approval-required") {
    assert.equal(production.approval.actionType, "database-production-access");
    assert.equal((production.approval.evidence as Record<string, unknown>).requestedArtifact, "approvals/database-access.json");
    assert.equal(production.notification.title, "Production database access required");
  }
});

test("delivery send gate requires approval after Gmail draft creation", async () => {
  const assembly = JSON.parse(await fs.readFile(path.join(process.cwd(), "tests", "fixtures", "report-automation", "assembly-signal-scan.json"), "utf8"));
  const draft = buildReportDeliveryDraft({
    assembly,
    mode: "gmail-draft",
    createdAt: "2026-06-07T18:00:00.000Z"
  });
  const verification = verifyReportDeliveryDraft({
    draft,
    artifactPaths: ["final/report.pdf"],
    artifactSizes: {
      "final/report.pdf": 2048
    }
  });

  const blocked = evaluateDeliverySendGate({
    run: makeRun(),
    draft,
    verification,
    draftArtifactPath: "delivery/gmail-draft.json",
    artifactPaths: []
  });
  const approved = evaluateDeliverySendGate({
    run: makeRun(),
    draft,
    verification,
    artifactPaths: ["approvals/delivery-send.json"]
  });

  assert.equal(blocked.status, "approval-required");
  if (blocked.status === "approval-required") {
    assert.equal(blocked.approval.actionType, "report-delivery-send");
    assert.equal((blocked.approval.evidence as Record<string, unknown>).requestedArtifact, "approvals/delivery-send.json");
    assert.equal((blocked.approval.evidence as Record<string, unknown>).draftArtifact, "delivery/gmail-draft.json");
    assert.deepEqual((blocked.approval.evidence as Record<string, unknown>).to, ["jordan@example.com"]);
    assert.equal(blocked.notification.title, "Report delivery send approval required");
  }
  assert.equal(approved.status, "proceed");
});

test("delivery send gate blocks until report verification passes", async () => {
  const assembly = JSON.parse(await fs.readFile(path.join(process.cwd(), "tests", "fixtures", "report-automation", "assembly-signal-scan.json"), "utf8"));
  const draft = buildReportDeliveryDraft({
    assembly,
    mode: "gmail-draft",
    createdAt: "2026-06-07T18:00:00.000Z"
  });
  const deliveryVerification = verifyReportDeliveryDraft({
    draft,
    artifactPaths: ["final/report.pdf"],
    artifactSizes: {
      "final/report.pdf": 2048
    }
  });

  const blocked = evaluateDeliverySendGate({
    run: makeRun(),
    draft,
    verification: deliveryVerification,
    reportVerification: {
      status: "failed",
      checks: [
        {
          name: "public-output",
          status: "failed",
          detail: "PDF text contains internal language."
        }
      ],
      findings: ["public-output: PDF text contains internal language."]
    },
    artifactPaths: ["approvals/delivery-send.json"]
  });

  assert.equal(blocked.status, "blocked");
  if (blocked.status === "blocked") {
    assert.match(blocked.reason, /public QA pass/);
    assert.deepEqual(blocked.findings, ["public-output: PDF text contains internal language."]);
  }
});

test("delivery send gate proceeds for local artifact delivery", async () => {
  const assembly = JSON.parse(await fs.readFile(path.join(process.cwd(), "tests", "fixtures", "report-automation", "assembly-signal-scan.json"), "utf8"));
  const draft = buildReportDeliveryDraft({
    assembly,
    mode: "local",
    createdAt: "2026-06-07T18:00:00.000Z"
  });

  const result = evaluateDeliverySendGate({
    run: makeRun(),
    draft
  });

  assert.equal(result.status, "proceed");
});

test("approval record writer stores checkpoint artifact in the run workspace", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-report-approval-"));
  const run = makeRun(path.join(baseDir, ".agent-harness", "runs", "run_report_approval"));
  const workspace = new WorkspaceManager();
  await workspace.initializeWorkspace(run);
  const blocked = evaluateNdaClearanceGate({
    run,
    order: {
      access: {
        nda: {
          required: true
        }
      }
    }
  });
  assert.equal(blocked.status, "approval-required");
  if (blocked.status !== "approval-required") {
    throw new Error("Expected approval-required gate result.");
  }

  await writeApprovalRecord({ workspace, run, approval: blocked.approval });
  const artifacts = await workspace.listArtifacts(run);
  const approvalArtifactPath = `approvals/${blocked.approval.id}.json`;
  const approval = JSON.parse(await workspace.readArtifact(run, approvalArtifactPath)) as { id?: string; status?: string };

  assert.ok(artifacts.includes(approvalArtifactPath));
  assert.equal(approval.id, blocked.approval.id);
  assert.equal(approval.status, "pending");
});

test("published report approvals surface in the approval queue and notification center", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-report-approval-service-"));
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(repoPath, { recursive: true });
  const service = await createHarnessService(baseDir, { autoRun: false });
  const dependencies = (service as unknown as {
    dependencies: {
      database: {
        createApproval(approval: ApprovalCheckpoint): void;
        getApproval(id: string): ApprovalCheckpoint | undefined;
        listApprovals(runId: string): ApprovalCheckpoint[];
      };
      trace: {
        record(runId: string, type: string, actor: string, payload?: Record<string, unknown>): unknown;
      };
      workspace: WorkspaceManager;
    };
  }).dependencies;

  try {
    const created = await service.createRun({
      workflowTemplateId: "security-pentest-lite",
      goal: "Publish report approval to dashboard.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });
    const blocked = evaluateDatabaseAccessGate({
      run: created.run,
      databaseAccess: {
        mode: "production-live",
        environment: "production",
        summary: "Inspect production database for requested report evidence."
      }
    });
    assert.equal(blocked.status, "approval-required");
    if (blocked.status !== "approval-required") {
      throw new Error("Expected approval-required gate result.");
    }

    const published = await publishReportApproval({
      database: dependencies.database,
      trace: dependencies.trace,
      workspace: dependencies.workspace,
      run: created.run,
      blocked
    });
    const republished = await publishReportApproval({
      database: dependencies.database,
      trace: dependencies.trace,
      workspace: dependencies.workspace,
      run: created.run,
      blocked
    });
    const queue = await service.getApprovalQueue();
    const inbox = service.getNotificationInbox();
    const artifacts = await dependencies.workspace.listArtifacts(created.run);

    assert.equal(published.approvalId, blocked.approval.id);
    assert.equal(published.alreadyPublished, false);
    assert.equal(republished.alreadyPublished, true);
    assert.equal(dependencies.database.listApprovals(created.run.id).filter((approval) => approval.id === blocked.approval.id).length, 1);
    assert.equal(queue.pendingCount, 1);
    assert.equal(queue.pending[0].approval.id, blocked.approval.id);
    assert.ok(queue.pending[0].relatedTraceEvents.some((event) => event.type === "approval.requested"));
    assert.ok(inbox.notifications.some((notification) =>
      notification.category === "approval" &&
      notification.relatedId === blocked.approval.id &&
      notification.runId === created.run.id
    ));
    assert.ok(published.approvalArtifactPath && artifacts.includes(published.approvalArtifactPath));
    assert.ok(published.notificationArtifactPath && artifacts.includes(published.notificationArtifactPath));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

function makeRun(workspacePath = "/tmp/report-approval-run"): RunRecord {
  const timestamp = "2026-06-07T18:00:00.000Z";
  return {
    id: "run_report_approval",
    workflowTemplateId: "report-automation",
    workerProvider: "codex",
    status: "running",
    currentStage: "intake",
    goal: "Evaluate report automation approval gates",
    workspacePath,
    repoPath: process.cwd(),
    verifierCommand: [],
    requestExternalWrite: false,
    repairCount: 0,
    displayName: "Report Approval Gates",
    createdAt: timestamp,
    updatedAt: timestamp
  };
}
