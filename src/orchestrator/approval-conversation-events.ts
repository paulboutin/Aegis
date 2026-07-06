import type { ApprovalCheckpoint, RunRecord } from "../shared/types";
import { isPreExecutionApproval, isRepoWritePatchBundleEvidence } from "./approvals";

export interface DashboardRestartRecommendation {
  recommended: boolean;
  reason: string;
  commands: string[];
  relevantFiles: string[];
}

export function buildConversationApprovalDecisionResponse(
  decision: "approved" | "rejected",
  approval: ApprovalCheckpoint,
  runStatus: RunRecord["status"],
  remainingPendingApprovals: number
): string {
  if (decision === "approved") {
    return buildCompactApprovalBundleEvent(approval, runStatus === "completed" ? "applied" : "approved");
  }

  const preExecutionApproval = isPreExecutionApproval(approval);
  const next = preExecutionApproval
    ? "That checkpoint only allowed the workflow to start; it did not approve or apply repository edits."
    : "The run was canceled at that checkpoint.";
  const remaining =
    remainingPendingApprovals > 0
      ? `There ${remainingPendingApprovals === 1 ? "is" : "are"} still ${remainingPendingApprovals} pending approval checkpoint${remainingPendingApprovals === 1 ? "" : "s"}.`
      : "There are no other pending approval checkpoints right now.";
  return [
    `Approval rejected: ${approval.actionType} checkpoint ${approval.id}.`,
    next,
    remaining
  ].join(" ");
}

export function buildCompactApprovalBundleEvent(
  approval: ApprovalCheckpoint,
  state: "approved" | "applied",
  fallbackFileCount = 0,
  restartRecommendation?: DashboardRestartRecommendation
): string {
  const fileCount = approvalBundleFileCount(approval, fallbackFileCount);
  const approvedBy = approvalBundleApprovedByLabel(approval);
  const approvalTimestamp = approvalBundleApprovalTimestamp(approval);
  const headline = state === "applied" ? "Applied" : "Approved";
  const parts = [
    `${headline}: ${fileCount} file${fileCount === 1 ? "" : "s"} - approved by ${approvedBy} at ${approvalTimestamp}`
  ];
  if (restartRecommendation?.recommended) {
    parts.push("Restart recommended: rebuild and restart the dashboard service");
  }
  return parts.join(" · ");
}

export function approvalBundleFileCount(approval: ApprovalCheckpoint, fallbackFileCount = 0): number {
  if (!isRepoWritePatchBundleEvidence(approval.evidence)) {
    return fallbackFileCount;
  }
  return approval.evidence.files.filter((file) => typeof file.path === "string" && file.path.length > 0).length;
}

export function approvalBundleApprovedByLabel(approval: ApprovalCheckpoint): string {
  const decidedBy = approval.timestamps.decidedBy ?? approval.reviewerDecision?.match(/\bactor=([a-z-]+)/i)?.[1] ?? "";
  if (decidedBy === "coordinator" || decidedBy === "coordinator-request") {
    return "coordinator";
  }
  if (decidedBy === "human" || decidedBy === "human-request") {
    return "user";
  }
  return decidedBy || "unknown";
}

export function approvalBundleApprovalTimestamp(approval: ApprovalCheckpoint): string {
  return approval.timestamps.decidedAt ?? approval.timestamps.requestedAt ?? "unknown";
}

export function buildDashboardRestartRecommendation(files: string[]): DashboardRestartRecommendation {
  const relevantFiles = files.filter(isDashboardRestartRelevantPath).sort((left, right) => left.localeCompare(right));
  return {
    recommended: relevantFiles.length > 0,
    reason:
      relevantFiles.length > 0
        ? "The applied patch changed code or workflow files served by the local control-plane process. Rebuild and restart before relying on the dashboard UI."
        : "The applied patch did not touch known local dashboard/runtime source paths.",
    commands: ["npm run build", "restart the :4399 service", "refresh the browser"],
    relevantFiles
  };
}

function isDashboardRestartRelevantPath(file: string): boolean {
  const normalized = file.replaceAll("\\", "/");
  return (
    normalized === "package.json" ||
    normalized === "package-lock.json" ||
    normalized === "tsconfig.json" ||
    normalized.startsWith("src/api/") ||
    normalized.startsWith("src/orchestrator/") ||
    normalized.startsWith("src/workflows/") ||
    normalized.startsWith("src/task-runtime/") ||
    normalized.startsWith("src/model-runtime/") ||
    normalized.startsWith("src/shared/") ||
    normalized.startsWith("src/policy/") ||
    normalized.startsWith("workflows/")
  );
}
