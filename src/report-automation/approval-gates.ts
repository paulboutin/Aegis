import { PolicyEngine } from "../policy";
import { TRACE_EVENT } from "../trace/types";
import { RunRecord, ApprovalCheckpoint, GenericApprovalEvidence, NotificationSeverity } from "../shared/types";
import { WorkspaceManager } from "../workspace";

import { ReportDeliveryDraft, DeliveryVerification } from "./delivery";
import type { ReportArtifactVerification } from "./render";

export type ReportApprovalGate = "nda-clearance" | "source-quarantine" | "database-access" | "delivery-send";

export interface ReportApprovalGateProceed {
  status: "proceed";
  gate: ReportApprovalGate;
  reason: string;
}

export interface ReportApprovalGateBlocked {
  status: "approval-required";
  gate: ReportApprovalGate;
  reason: string;
  approval: ApprovalCheckpoint;
  notification: {
    severity: NotificationSeverity;
    title: string;
    summary: string;
  };
}

export interface ReportApprovalGateStopped {
  status: "blocked";
  gate: ReportApprovalGate;
  reason: string;
  findings: string[];
}

export type ReportApprovalGateResult = ReportApprovalGateProceed | ReportApprovalGateBlocked | ReportApprovalGateStopped;

export interface ReportApprovalPublishResult {
  approvalId: string;
  approvalArtifactPath?: string;
  notificationArtifactPath?: string;
  alreadyPublished: boolean;
}

export interface DatabaseAccessRequest {
  mode?: "absent" | "none" | "schema-only" | "sanitized-export" | "read-only-live" | "production-live";
  environment?: "local" | "staging" | "production" | string;
  credentialArtifact?: string;
  summary?: string;
}

export function evaluateNdaClearanceGate(input: {
  run: RunRecord;
  order: unknown;
  artifactPaths?: string[];
  policy?: PolicyEngine;
}): ReportApprovalGateResult {
  const required = orderRequiresNda(input.order);
  if (!required) {
    return {
      status: "proceed",
      gate: "nda-clearance",
      reason: "No NDA clearance was required by the order."
    };
  }

  if ((input.artifactPaths ?? []).includes("approvals/nda-clearance.json")) {
    return {
      status: "proceed",
      gate: "nda-clearance",
      reason: "NDA clearance artifact is already present."
    };
  }

  return requireReportApproval({
    run: input.run,
    gate: "nda-clearance",
    actionType: "report-nda-clearance",
    title: "NDA clearance required",
    summary: "This order requires NDA clearance before source acquisition or report workflow execution.",
    evidence: {
      requestedArtifact: "approvals/nda-clearance.json",
      scope: "report automation NDA clearance",
      orderAccess: getRecordPath(input.order, ["access"])
    },
    policy: input.policy
  });
}

export function evaluateQuarantineGate(input: {
  run: RunRecord;
  inspection: { status?: string; findings?: string[]; archivePath?: string; nestedArchives?: string[]; binaryFiles?: string[] };
  policy?: PolicyEngine;
}): ReportApprovalGateResult {
  const findings = input.inspection.findings ?? [];
  if (input.inspection.status === "passed" && findings.length === 0) {
    return {
      status: "proceed",
      gate: "source-quarantine",
      reason: "Quarantine inspection passed without escalation findings."
    };
  }

  return requireReportApproval({
    run: input.run,
    gate: "source-quarantine",
    actionType: "source-quarantine-escalation",
    title: "Source quarantine review required",
    summary: findings.length > 0
      ? findings.join("; ")
      : "Source quarantine did not pass.",
    evidence: {
      requestedArtifact: "approvals/source-quarantine-review.json",
      scope: "source quarantine escalation",
      archivePath: input.inspection.archivePath,
      findings,
      nestedArchives: input.inspection.nestedArchives ?? [],
      binaryFiles: input.inspection.binaryFiles ?? []
    },
    policy: input.policy
  });
}

export function evaluateDatabaseAccessGate(input: {
  run: RunRecord;
  databaseAccess?: DatabaseAccessRequest | null;
  policy?: PolicyEngine;
}): ReportApprovalGateResult {
  const access = input.databaseAccess;
  const mode = access?.mode ?? "absent";
  const environment = access?.environment ?? "unknown";
  if (["absent", "none", "schema-only", "sanitized-export"].includes(mode)) {
    return {
      status: "proceed",
      gate: "database-access",
      reason: `Database access mode ${mode} does not require human approval.`
    };
  }

  if (mode === "read-only-live" && environment !== "production") {
    return {
      status: "proceed",
      gate: "database-access",
      reason: "Non-production read-only live database access does not require escalation."
    };
  }

  return requireReportApproval({
    run: input.run,
    gate: "database-access",
    actionType: "database-production-access",
    title: "Production database access required",
    summary: access?.summary ?? `Database access mode ${mode} in ${environment} requires human approval.`,
    evidence: {
      requestedArtifact: "approvals/database-access.json",
      scope: "report automation database access",
      databaseAccess: access ?? { mode }
    },
    policy: input.policy
  });
}

export function evaluateDeliverySendGate(input: {
  run: RunRecord;
  draft: ReportDeliveryDraft;
  verification?: DeliveryVerification;
  reportVerification?: ReportArtifactVerification;
  draftArtifactPath?: string;
  artifactPaths?: string[];
  policy?: PolicyEngine;
}): ReportApprovalGateResult {
  const approvalArtifact = "approvals/delivery-send.json";
  if (input.draft.mode !== "gmail-draft") {
    return {
      status: "proceed",
      gate: "delivery-send",
      reason: `Delivery mode ${input.draft.mode} does not require Gmail send approval.`
    };
  }
  if (input.reportVerification && input.reportVerification.status !== "passed") {
    return {
      status: "blocked",
      gate: "delivery-send",
      reason: "Report delivery send is blocked until report verification and public QA pass.",
      findings: input.reportVerification.findings
    };
  }
  if (input.verification && input.verification.status !== "passed") {
    return {
      status: "blocked",
      gate: "delivery-send",
      reason: "Report delivery send is blocked until delivery draft verification passes.",
      findings: input.verification.findings
    };
  }
  if ((input.artifactPaths ?? []).includes(approvalArtifact)) {
    return {
      status: "proceed",
      gate: "delivery-send",
      reason: "Delivery send approval artifact is already present."
    };
  }

  const verificationStatus = input.verification?.status ?? "unknown";
  return requireReportApproval({
    run: input.run,
    gate: "delivery-send",
    actionType: "report-delivery-send",
    title: "Report delivery send approval required",
    summary: `Gmail draft for ${input.draft.to.join(", ") || "unknown recipient"} requires approval before sending.`,
    evidence: {
      requestedArtifact: approvalArtifact,
      scope: "report automation delivery send",
      draftArtifact: input.draftArtifactPath ?? "delivery/draft.json",
      requestId: input.draft.requestId,
      mode: input.draft.mode,
      to: input.draft.to,
      cc: input.draft.cc,
      subject: input.draft.subject,
      attachments: input.draft.attachments.map((attachment) => ({
        path: attachment.path,
        filename: attachment.filename,
        mimeType: attachment.mimeType,
        required: attachment.required
      })),
      verificationStatus,
      verificationFindings: input.verification?.findings ?? []
    },
    policy: input.policy
  });
}

export async function writeApprovalRecord(input: {
  workspace: WorkspaceManager;
  run: RunRecord;
  approval: ApprovalCheckpoint;
  artifactPath?: string;
}): Promise<string> {
  return input.workspace.writeArtifact(
    input.run,
    input.artifactPath ?? `approvals/${input.approval.id}.json`,
    `${JSON.stringify(input.approval, null, 2)}\n`
  );
}

export async function publishReportApproval(input: {
  database: {
    createApproval(approval: ApprovalCheckpoint): void;
    getApproval(id: string): ApprovalCheckpoint | undefined;
  };
  workspace?: WorkspaceManager;
  trace?: {
    record(runId: string, type: string, actor: string, payload?: Record<string, unknown>): unknown;
  };
  run: RunRecord;
  blocked: ReportApprovalGateBlocked;
  approvalArtifactPath?: string;
  notificationArtifactPath?: string;
}): Promise<ReportApprovalPublishResult> {
  const existing = input.database.getApproval(input.blocked.approval.id);
  const alreadyPublished = existing != null;
  const approvalArtifactPath = input.approvalArtifactPath ?? `approvals/${input.blocked.approval.id}.json`;
  const notificationArtifactPath = input.notificationArtifactPath ?? `notifications/report-approvals/${input.blocked.approval.id}.json`;
  if (!alreadyPublished) {
    input.database.createApproval(input.blocked.approval);
    input.trace?.record(input.run.id, TRACE_EVENT.approvalRequested, "report-automation", {
      approvalId: input.blocked.approval.id,
      actionType: input.blocked.approval.actionType,
      actionClass: input.blocked.approval.actionClass,
      riskLevel: input.blocked.approval.riskLevel,
      gate: input.blocked.gate,
      title: input.blocked.notification.title,
      summary: input.blocked.notification.summary
    });
  }

  if (input.workspace) {
    await writeApprovalRecord({
      workspace: input.workspace,
      run: input.run,
      approval: input.blocked.approval,
      artifactPath: approvalArtifactPath
    });
    await input.workspace.writeArtifact(
      input.run,
      notificationArtifactPath,
      `${JSON.stringify({
        category: "approval",
        approvalId: input.blocked.approval.id,
        runId: input.run.id,
        gate: input.blocked.gate,
        actionType: input.blocked.approval.actionType,
        severity: input.blocked.notification.severity,
        title: input.blocked.notification.title,
        summary: input.blocked.notification.summary,
        evidence: input.blocked.approval.evidence,
        createdAt: input.blocked.approval.timestamps.requestedAt
      }, null, 2)}\n`
    );
  }

  return {
    approvalId: input.blocked.approval.id,
    approvalArtifactPath: input.workspace ? approvalArtifactPath : undefined,
    notificationArtifactPath: input.workspace ? notificationArtifactPath : undefined,
    alreadyPublished
  };
}

function requireReportApproval(input: {
  run: RunRecord;
  gate: ReportApprovalGate;
  actionType: string;
  title: string;
  summary: string;
  evidence: GenericApprovalEvidence;
  policy?: PolicyEngine;
}): ReportApprovalGateBlocked {
  const policy = input.policy ?? new PolicyEngine();
  const decision = policy.evaluate(input.actionType, {
    workflowTemplateId: input.run.workflowTemplateId,
    summary: input.summary
  });
  const approval = policy.createApprovalCheckpoint({
    run: input.run,
    decision,
    evidence: {
      evidenceKind: "generic",
      evidenceVersion: "1.0",
      gate: input.gate,
      ...input.evidence
    },
    requestedBy: "report-automation"
  });

  return {
    status: "approval-required",
    gate: input.gate,
    reason: decision.reason,
    approval,
    notification: {
      severity: decision.riskLevel === "critical" ? "critical" : "warning",
      title: input.title,
      summary: input.summary
    }
  };
}

function orderRequiresNda(order: unknown): boolean {
  return getRecordPath(order, ["access", "nda", "required"]) === true
    || getRecordPath(order, ["sourcePayload", "access", "nda", "required"]) === true
    || getRecordPath(order, ["request", "sourcePayload", "access", "nda", "required"]) === true;
}

function getRecordPath(input: unknown, pathParts: string[]): unknown {
  let current = input;
  for (const pathPart of pathParts) {
    if (!isRecord(current)) {
      return undefined;
    }
    current = current[pathPart];
  }
  return current;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
