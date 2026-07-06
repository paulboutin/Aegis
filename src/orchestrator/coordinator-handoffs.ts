import type {
  ApprovalCheckpoint,
  CoordinatorAction,
  CoordinatorActionPlan,
  FileChangeStat,
  RunRecord,
  TaskSession
} from "../shared/types";
import { userFacingRunFailureReason } from "../shared/failure-classification";
import {
  approvalBundleApprovalTimestamp,
  approvalBundleApprovedByLabel,
  buildCompactApprovalBundleEvent,
  buildDashboardRestartRecommendation
} from "./approval-conversation-events";
import { findPendingRepoWritePatchApproval } from "./approvals";

export interface CoordinatorRunHandoff {
  key: string;
  content: string;
  metadata: Record<string, unknown>;
}

export function buildApprovalRequiredHandoff(pendingApprovals: ApprovalCheckpoint[]): CoordinatorRunHandoff | undefined {
  if (pendingApprovals.length === 0) {
    return undefined;
  }

  const repoWriteApproval = findPendingRepoWritePatchApproval(pendingApprovals);
  const approval = repoWriteApproval ?? pendingApprovals[0];
  const key = `approval-required:${approval.id}`;

  if (repoWriteApproval) {
    const files = repoWriteApproval.evidence.files.map((file) => `- ${file.path} (${file.operation})`);
    return {
      key,
      content: [
        "I prepared the repo changes and need your approval before I write them into the repository.",
        "",
        "Files pending approval:",
        ...files
      ].join("\n"),
      metadata: {
        approvalId: repoWriteApproval.id,
        approvalActionType: repoWriteApproval.actionType,
        files: repoWriteApproval.evidence.files,
        patchArtifact: repoWriteApproval.evidence.patchArtifact,
        reviewArtifact: repoWriteApproval.evidence.requestedArtifact
      }
    };
  }

  return {
    key,
    content: [
      "I need your approval before this run can continue.",
      "",
      `Reason: ${approval.reason}`,
      "No repository files have been changed by this checkpoint."
    ].join("\n"),
    metadata: {
      approvalId: approval.id,
      approvalActionType: approval.actionType
    }
  };
}

export function buildCompletedRunHandoff(input: {
  runId: string;
  requestExternalWrite: boolean;
  appliedFiles: string[];
  appliedFileChanges: FileChangeStat[];
  approval?: ApprovalCheckpoint;
  approvalId?: string;
  summaryExcerpt: string;
}): CoordinatorRunHandoff {
  const restartRecommendation = buildDashboardRestartRecommendation(input.appliedFiles);
  const content =
    input.approval && input.approval.status === "approved"
      ? buildCompactApprovalBundleEvent(input.approval, "applied", input.appliedFiles.length, restartRecommendation)
      : [
          "Done. I completed the run.",
          "",
          input.appliedFiles.length > 0
            ? ["Updated files in the repo:", ...input.appliedFiles.map((file) => `- ${file}`)].join("\n")
            : input.requestExternalWrite
              ? "No repository files were changed. Repo writes were requested, but no approved patch application was recorded."
              : "No repository files were changed. This run produced artifacts only and did not request repo writes.",
          ...(restartRecommendation.recommended
            ? [
                "",
                "Restart recommended:",
                restartRecommendation.reason,
                `Run: ${restartRecommendation.commands.join(" && ")}`
              ]
            : []),
          ...(input.summaryExcerpt ? ["", "Summary:", input.summaryExcerpt] : []),
          "",
          "Debug artifacts:",
          ...(input.appliedFiles.length > 0 ? ["- work/applied-diff.patch", "- work/repo-write-applied.json"] : []),
          "- final/summary.md"
        ].join("\n");

  const metadata: Record<string, unknown> = {
    appliedFiles: input.appliedFiles,
    appliedFileChanges: input.appliedFileChanges,
    approvalId: input.approvalId,
    approvalTimestamp: input.approval ? approvalBundleApprovalTimestamp(input.approval) : undefined,
    approvedBy: input.approval ? approvalBundleApprovedByLabel(input.approval) : undefined,
    approvalState: input.approval?.status === "approved" ? "applied" : undefined,
    finalSummaryArtifact: "final/summary.md",
    appliedDiffArtifact: input.appliedFiles.length > 0 ? "work/applied-diff.patch" : undefined,
    restartRecommended: restartRecommendation.recommended,
    restartReason: restartRecommendation.recommended ? restartRecommendation.reason : undefined,
    restartCommands: restartRecommendation.recommended ? restartRecommendation.commands : undefined,
    restartRelevantFiles: restartRecommendation.relevantFiles
  };
  if (!(input.approval && input.approval.status === "approved")) {
    metadata.contentFormat = "markdown";
  }

  return {
    key: `completed:${input.runId}`,
    content,
    metadata
  };
}

export function buildStoppedRunHandoff(input: {
  runId: string;
  stoppedSessions: Array<Pick<TaskSession, "id" | "role" | "summary" | "status">>;
}): CoordinatorRunHandoff {
  const latestStopped = input.stoppedSessions.at(-1);
  const content = [
    "Stopped the active agent work and paused the run.",
    "",
    latestStopped
      ? `Stopped agent: ${latestStopped.role}${latestStopped.summary ? ` - ${latestStopped.summary}` : ""}`
      : "No active task session was available to mark as stopped.",
    "Queued follow-on jobs are blocked until the run is resumed."
  ].join("\n");

  return {
    key: `stopped:${latestStopped?.id ?? input.runId}`,
    content,
    metadata: {
      taskSessionId: latestStopped?.id,
      role: latestStopped?.role
    }
  };
}

export function buildFailedRunHandoff(input: {
  runId: string;
  reason: string;
  repairCount: number;
  findings: string[];
  evidenceSummary?: string[];
  failedSessions: Array<Pick<TaskSession, "id" | "role" | "summary" | "status">>;
}): CoordinatorRunHandoff {
  const repairClassification = classifyCoordinatorFailureForHandoff(input.findings);
  const evidenceSummary = dedupeStrings(input.evidenceSummary ?? []).slice(0, 5);
  const reason = userFacingRunFailureReason(input.reason);
  return {
    key: `failed:${input.runId}`,
    content: [
      "I could not complete the run.",
      "",
      `Reason: ${reason}`,
      ...(input.repairCount > 0 ? ["", `Repair attempts used: ${input.repairCount}`] : []),
      ...(repairClassification ? ["", `Likely failure class: ${repairClassification}`] : []),
      ...(evidenceSummary.length > 0 ? ["", "What I found:", ...evidenceSummary.map((item) => `- ${item}`)] : []),
      ...(input.findings.length > 0 ? ["", "Failure signals:", ...input.findings.map((finding) => `- ${finding}`)] : []),
      ...(input.failedSessions.length > 0
        ? [
            "",
            "Failed task sessions:",
            ...input.failedSessions.map((session) => `- ${session.role}: ${session.summary ?? session.status}`)
          ]
        : []),
      "",
      "Open the run details for the failing task session, logs, and artifacts."
    ].join("\n"),
    metadata: {
      reason,
      rawReason: input.reason === reason ? undefined : input.reason,
      findings: input.findings,
      evidenceSummary,
      repairAttempts: input.repairCount,
      repairClassification,
      failedTaskSessionIds: input.failedSessions.map((session) => session.id),
      contentFormat: "markdown"
    }
  };
}

export function buildCoordinatorHandoffInspectionMessage(
  run: RunRecord,
  handoffKind: "approval-required" | "completed" | "failed" | "stopped",
  taskSessions: TaskSession[]
): string {
  const latestSession = [...taskSessions].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0];
  const role = latestSession?.role ? humanizeAgentRole(latestSession.role) : humanizeAgentRole(run.workflowTemplateId);
  if (handoffKind === "failed") {
    return `${role} reported a failure. I’m inspecting the freeform report, logs, and artifacts before deciding whether to retry, block, escalate, or ask you for direction.`;
  }
  if (handoffKind === "stopped") {
    return `${role} stopped. I’m checking the run state and artifacts before deciding what can safely continue.`;
  }
  if (handoffKind === "approval-required") {
    return `${role} reached an approval checkpoint. I’m checking the prepared work before presenting the decision point.`;
  }
  return `${role} finished its work. I’m inspecting the freeform report and artifacts before moving to the next step.`;
}

export function buildCoordinatorAgentHandoffContinuationPrompt(input: {
  run: RunRecord;
  handoffKind: "completed" | "failed";
  handoffContent: string;
  artifactPaths: string[];
}): string {
  const preferredArtifacts = preferredHandoffArtifactPaths(input.artifactPaths);
  return [
    "Internal coordinator continuation: an agent has reported back to the coordinator.",
    "",
    `Run: ${input.run.id}`,
    `Workflow: ${input.run.workflowTemplateId}`,
    `Status: ${input.run.status}`,
    `Boundary: ${input.handoffKind}`,
    `Readable artifacts: ${preferredArtifacts.length > 0 ? preferredArtifacts.join(", ") : "none"}`,
    "",
    "The agent report is intentionally freeform. Do not require the agent to conform to a result schema. Inspect the run workspace, task sessions, artifacts, approvals, verification output, and the freeform report before deciding the next control-flow action.",
    "",
    "Coordinator decision rules:",
    "- If the work passed, update/complete the relevant task card or plan step and dispatch the next ready step when appropriate.",
    "- If the work failed, decide whether to retry once, block, escalate to an architect, or ask the user.",
    "- If repo-write or external side-effect approval is required, present it to the human; do not self-approve.",
    "- Keep the user informed with a concise visible answer. Do not repeat the full audit summary if final/summary.md or work/result.md already contains it.",
    "- When mentioning an artifact, use a markdown artifact link such as [final summary](artifact:final/summary.md), and include that path in references.artifactPaths.",
    "- If the next step is asking the user to choose between planning options, use a planning-interview action with exactly one question. Do not write numbered options in a plain answer.",
    "",
    "Freeform agent handoff/report:",
    input.handoffContent
  ].join("\n");
}

export function preferredHandoffArtifactPaths(artifactPaths: string[]): string[] {
  const preferred = ["final/summary.md", "work/result.md", "work/result.json", "evals/single-agent-verification.json"];
  const available = new Set(artifactPaths);
  return [
    ...preferred.filter((artifactPath) => available.has(artifactPath)),
    ...artifactPaths.filter((artifactPath) => !preferred.includes(artifactPath)).slice(0, 4)
  ];
}

export function addHandoffContinuationReferences(
  actionPlan: CoordinatorActionPlan,
  runId: string,
  artifactPaths: string[]
): CoordinatorActionPlan {
  const preferredArtifacts = preferredHandoffArtifactPaths(artifactPaths).slice(0, 4);
  return {
    ...actionPlan,
    references: {
      ...actionPlan.references,
      runIds: dedupeStrings([...(actionPlan.references.runIds ?? []), runId]),
      artifactPaths: dedupeStrings([...(actionPlan.references.artifactPaths ?? []), ...preferredArtifacts])
    }
  };
}

export function linkKnownArtifactsInCoordinatorAnswers(
  actionPlan: CoordinatorActionPlan,
  artifactPaths: string[]
): CoordinatorActionPlan {
  if (artifactPaths.length === 0) {
    return actionPlan;
  }
  const known = new Set(artifactPaths);
  return {
    ...actionPlan,
    actions: actionPlan.actions.map((action) => {
      if (action.type !== "answer") {
        return action;
      }
      let content = action.content;
      for (const artifactPath of preferredHandoffArtifactPaths(artifactPaths)) {
        if (!known.has(artifactPath) || content.includes(`artifact:${artifactPath}`)) {
          continue;
        }
        const escaped = escapeRegExp(artifactPath);
        content = content.replace(
          new RegExp(`(?<!artifact:)\\b${escaped}\\b`, "g"),
          `[${artifactPath}](artifact:${artifactPath})`
        );
      }
      return {
        ...action,
        content
      } satisfies Extract<CoordinatorAction, { type: "answer" }>;
    })
  };
}

function classifyCoordinatorFailureForHandoff(findings: string[]): string | undefined {
  const text = findings.join("\n");
  if (/invalid regular expression|missing \//i.test(text) && /\bSHELL_JS\b|evalmachine/i.test(text)) {
    return "embedded-ui-js-template-escaping";
  }
  if (/diff-whitespace-check/i.test(text)) {
    return "diff-whitespace";
  }
  if (/package-build|tsc/i.test(text)) {
    return "build-failure";
  }
  if (/package-test|npm test/i.test(text)) {
    return "test-failure";
  }
  return findings.length > 0 ? "verification-failure" : undefined;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function humanizeAgentRole(value: string): string {
  const cleaned = value.replace(/^agent[._-]/i, "").replace(/[._-]+/g, " ").trim();
  if (!cleaned) {
    return "The agent";
  }
  return cleaned
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function dedupeStrings(values: string[]): string[] {
  return [...new Set(values)];
}
