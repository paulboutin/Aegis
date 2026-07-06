import fs from "node:fs";
import path from "node:path";

import { HarnessDatabase } from "../db/database";
import { makeId } from "../shared/id";
import { nowIso } from "../shared/time";
import type { CoordinatorReport, RunRecord, TaskSession } from "../shared/types";
import { userFacingAgentRoleLabel, userFacingApprovalLabel } from "../shared/user-facing-labels";
import { TraceStore } from "../trace";
import { TRACE_EVENT } from "../trace/types";
import { reportingTaskSessions, summarizeTaskSessionProgress } from "./command-center";

export function createCoordinatorReportRecord(
  database: HarnessDatabase,
  trace: TraceStore,
  run: RunRecord,
  trigger: string
): CoordinatorReport | undefined {
  const plan = database.getDelegationPlan(run.id);

  if (!plan) {
    return undefined;
  }

  const report = buildCoordinatorReport(database, run, trigger);

  database.createCoordinatorReport(report);
  trace.record(run.id, TRACE_EVENT.coordinatorReportCreated, "coordinator", {
    reportId: report.id,
    trigger,
    blockers: report.blockers.length,
    completedTaskSessions: report.completedTaskSessionIds.length
  });
  return report;
}

export function buildCoordinatorReport(database: HarnessDatabase, run: RunRecord, trigger: string): CoordinatorReport {
  const sessions = database.listTaskSessions(run.id);
  const progressSessions = reportingTaskSessions(sessions);
  const approvals = database.listApprovals(run.id);
  const steeringEvents = database.listSteeringEventsByRun(run.id);
  const sessionProgress = summarizeTaskSessionProgress(progressSessions);
  const pendingApprovals = approvals.filter((approval) => approval.status === "pending");
  const pendingGuidance = steeringEvents.filter((event) => !event.consumed);
  const linkedArtifactCount = new Set(sessions.flatMap((session) => session.artifactPaths)).size;
  const blockedOrFailedSessions = progressSessions.filter((session) => session.status === "blocked" || session.status === "failed");
  const blockers = [
    ...pendingApprovals.map((approval) => `${userFacingApprovalLabel(approval.actionClass || approval.actionType)}: ${approval.reason}`),
    ...blockedOrFailedSessions.map((session) => `${userFacingAgentRoleLabel(session.role)}: ${session.summary ?? session.status}`)
  ];
  const completedTaskSessionIds = sessions.filter((session) => session.status === "completed").map((session) => session.id);
  const runIsTerminal = run.status === "completed" || run.status === "failed" || run.status === "canceled";
  const openSessions = runIsTerminal ? [] : sessions.filter((session) => session.status === "planned" || session.status === "running");
  const finalArtifactNextAction = runIsTerminal ? recommendedNextActionFromFinalArtifacts(run) : "";
  const openQuestions = [
    ...(blockedOrFailedSessions.length > 0 ? ["Operator guidance may be needed for blocked or failed task sessions."] : []),
    ...(pendingApprovals.length > 0 ? ["Approval is required before high-risk work can continue."] : []),
    ...(pendingGuidance.length > 0 ? [`${pendingGuidance.length} steering guidance event(s) are waiting for the next execution boundary.`] : []),
    ...(openSessions.length > 0 ? ["Specialist work is still in progress."] : [])
  ];

  return {
    id: makeId("report"),
    runId: run.id,
    summary: `${summarizeCoordinatorProgress(run, sessions)} ${sessionProgress.percent}% task-session completion, ${pendingApprovals.length} pending approval(s), ${pendingGuidance.length} pending guidance item(s), and ${linkedArtifactCount} linked artifact(s). Trigger: ${trigger}.`,
    blockers,
    completedTaskSessionIds,
    openQuestions,
    recommendedNextAction:
      pendingApprovals.length > 0
        ? "Review pending approval checkpoints."
        : blockers.length > 0
          ? "Inspect failed or blocked task sessions before retrying."
          : pendingGuidance.length > 0 && openSessions.length > 0
            ? "Continue processing specialist work so pending guidance is consumed."
            : openSessions.length > 0
              ? "Continue processing queued specialist work."
              : finalArtifactNextAction || "Review final artifacts and audit package.",
    createdAt: nowIso()
  };
}

function summarizeCoordinatorProgress(run: RunRecord, sessions: TaskSession[]): string {
  const completed = sessions.filter((session) => session.status === "completed").length;
  const failed = sessions.filter((session) => session.status === "failed").length;
  const running = sessions.filter((session) => session.status === "running").length;
  return `${run.status} run with ${completed}/${sessions.length} task sessions completed, ${running} running, and ${failed} failed.`;
}

function recommendedNextActionFromFinalArtifacts(run: RunRecord): string {
  const candidates = [
    path.join(run.workspacePath, "work", "result.json"),
    path.join(run.workspacePath, "work", "branch-summary.md")
  ];
  const fromJson = readRecommendedNextActionFromResultJson(candidates[0]);
  if (fromJson) {
    return fromJson;
  }
  return readFirstMarkdownListItem(candidates[1], "Recommended Next Steps");
}

function readRecommendedNextActionFromResultJson(filePath: string): string {
  try {
    const payload = JSON.parse(fs.readFileSync(filePath, "utf8")) as { recommendedNextSteps?: unknown };
    if (!Array.isArray(payload.recommendedNextSteps)) {
      return "";
    }
    const first = payload.recommendedNextSteps.find((item): item is string => typeof item === "string" && item.trim().length > 0);
    return first ? stripMarkdown(first) : "";
  } catch {
    return "";
  }
}

function readFirstMarkdownListItem(filePath: string, heading: string): string {
  let content = "";
  try {
    content = fs.readFileSync(filePath, "utf8");
  } catch {
    return "";
  }
  const headingPattern = new RegExp(`^#{1,6}\\s+${escapeRegExpLiteral(heading)}\\s*$`, "i");
  let inSection = false;
  for (const line of content.split(/\r?\n/)) {
    if (/^#{1,6}\s+/.test(line)) {
      inSection = headingPattern.test(line.trim());
      continue;
    }
    if (!inSection) {
      continue;
    }
    const match = /^\s*(?:[-*+]|\d+\.)\s+(.+)$/.exec(line);
    if (match?.[1]) {
      return stripMarkdown(match[1]);
    }
  }
  return "";
}

function stripMarkdown(value: string): string {
  return value
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[`*_]+/g, "")
    .trim();
}

function escapeRegExpLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
