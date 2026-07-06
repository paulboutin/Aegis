import type { HarnessDatabase } from "../db/database";
import type {
  AegisRuntimeStatusEvent,
  ApprovalCheckpoint,
  CoordinatorReport,
  DelegationPlan,
  RunRecord,
  RunSummary,
  TaskContract,
  TaskSession
} from "../shared/types";
import { userFacingRunFailureReason } from "../shared/failure-classification";
import { runIsActivelyRecoveringFromFailure } from "../shared/run-status";
import { nowIso } from "../shared/time";
import { userFacingAgentRoleLabel, userFacingApprovalLabel } from "../shared/user-facing-labels";
import type { TraceStore } from "../trace";
import { TRACE_EVENT } from "../trace/types";
import { selectDashboardSupportRuns } from "./dashboard-support-runs";

const terminalCommandCenterApprovalStatuses = new Set<RunRecord["status"]>(["completed", "failed", "canceled"]);

interface CommandCenterRunDetails {
  run: RunRecord;
  summary: RunSummary;
  tasks: TaskContract[];
  approvals: ApprovalCheckpoint[];
}

interface CommandCenterServiceDependencies {
  database: HarnessDatabase;
  trace: TraceStore;
  listRuns: () => RunRecord[];
  getRun: (id: string) => CommandCenterRunDetails;
}

export interface CommandCenterSnapshot {
  generatedAt: string;
  activeRuns: Array<{
    run: RunRecord;
    summary: RunSummary;
    delegationPlan?: DelegationPlan;
    latestCoordinatorReport?: CoordinatorReport;
    humanFeedback: {
      status: "queued" | "running" | "blocked" | "needs-approval" | "completed" | "failed" | "canceled";
      title: string;
      summary: string;
      nextAction: string;
      statusEvent: AegisRuntimeStatusEvent;
      artifactLinks: Array<{
        label: string;
        path: string;
      }>;
      taskSessionIds: string[];
    };
    taskSessionCounts: Record<TaskSession["status"], number>;
    taskSessionProgress: {
      total: number;
      completed: number;
      running: number;
      blocked: number;
      failed: number;
      planned: number;
      canceled: number;
      percent: number;
      statusLabel: string;
    };
  }>;
  blockers: Array<{
    runId: string;
    kind: "approval" | "failure" | "blocked-job" | "session";
    label: string;
    detail: string;
    relatedId?: string;
    statusEvent: AegisRuntimeStatusEvent;
  }>;
  pendingApprovals: ApprovalCheckpoint[];
  recentFailures: Array<{
    runId: string;
    reason: string;
    timestamp: string;
  }>;
  queue: {
    pending: number;
    running: number;
    retryScheduled: number;
    blocked: number;
  };
}

export class CommandCenterService {
  public constructor(private readonly dependencies: CommandCenterServiceDependencies) {}

  public getCommandCenter(options: { includeAllRuns?: boolean } = {}): CommandCenterSnapshot {
    const runs = this.dependencies.listRuns();
    const dashboardRuns = selectDashboardSupportRuns(runs, { includeAll: options.includeAllRuns });
    const rows = dashboardRuns.map((run) => {
      const details = this.dependencies.getRun(run.id);
      const reports = this.dependencies.database.listCoordinatorReports(run.id);
      const taskSessions = this.dependencies.database.listTaskSessions(run.id);
      const progressSessions = reportingTaskSessions(taskSessions);
      const traceArtifactPaths = this.dependencies.trace
        .list(run.id)
        .filter((event) => event.type === TRACE_EVENT.artifactWritten && typeof event.payload.path === "string")
        .map((event) => String(event.payload.path));
      return {
        run,
        summary: details.summary,
        delegationPlan: this.dependencies.database.getDelegationPlan(run.id),
        latestCoordinatorReport: reports.at(-1),
        humanFeedback: buildHumanRunFeedback(run, details, progressSessions, reports.at(-1), traceArtifactPaths),
        taskSessionCounts: countTaskSessionsByStatus(progressSessions),
        taskSessionProgress: summarizeTaskSessionProgress(progressSessions)
      };
    });
    const blockers = rows.flatMap((row) => buildCommandCenterBlockers(row.run, row.summary, this.dependencies.database));
    const recentFailures = rows
      .map((row) =>
        row.summary.lastFailure && !runIsActivelyRecoveringFromFailure(row.run, row.summary)
          ? {
              runId: row.run.id,
              reason: userFacingRunFailureReason(row.summary.lastFailure.reason),
              timestamp: row.summary.lastFailure.timestamp
            }
          : undefined
      )
      .filter((item): item is { runId: string; reason: string; timestamp: string } => item != null)
      .sort((left, right) => right.timestamp.localeCompare(left.timestamp))
      .slice(0, 10);
    const queue = rows.reduce(
      (counts, row) => ({
        pending: counts.pending + row.summary.queueCounts.pending,
        running: counts.running + row.summary.queueCounts.running,
        retryScheduled: counts.retryScheduled + row.summary.queueCounts.retry_scheduled,
        blocked: counts.blocked + row.summary.queueCounts.blocked
      }),
      {
        pending: 0,
        running: 0,
        retryScheduled: 0,
        blocked: 0
      }
    );

    return {
      generatedAt: nowIso(),
      activeRuns: rows,
      blockers,
      pendingApprovals: dashboardRuns.flatMap((run) =>
        this.dependencies.database.listApprovals(run.id).filter((approval) => approval.status === "pending")
      ),
      recentFailures,
      queue
    };
  }
}

export function countTaskSessionsByStatus(sessions: TaskSession[]): Record<TaskSession["status"], number> {
  return sessions.reduce(
    (counts, session) => ({
      ...counts,
      [session.status]: counts[session.status] + 1
    }),
    {
      planned: 0,
      running: 0,
      completed: 0,
      failed: 0,
      blocked: 0,
      canceled: 0
    } satisfies Record<TaskSession["status"], number>
  );
}

export function reportingTaskSessions(sessions: TaskSession[]): TaskSession[] {
  const byId = new Map(sessions.map((session) => [session.id, session]));
  const supersededIds = new Set<string>();
  for (const session of sessions) {
    if (session.status !== "completed") {
      continue;
    }
    let parentId = session.parentSessionId;
    while (parentId) {
      const parent = byId.get(parentId);
      if (!parent) {
        break;
      }
      if (parent.status !== "completed") {
        supersededIds.add(parent.id);
      }
      parentId = parent.parentSessionId;
    }
  }
  return sessions.filter((session) => !supersededIds.has(session.id));
}

export function summarizeTaskSessionProgress(sessions: TaskSession[]): CommandCenterSnapshot["activeRuns"][number]["taskSessionProgress"] {
  const counts = countTaskSessionsByStatus(sessions);
  const total = sessions.length;
  const percent = total === 0 ? 0 : Math.round((counts.completed / total) * 100);
  const statusLabel =
    total === 0
      ? "no task sessions"
      : counts.failed > 0
        ? `${counts.failed} failed`
        : counts.blocked > 0
          ? `${counts.blocked} blocked`
          : counts.running > 0
            ? `${counts.running} running`
            : counts.planned > 0
              ? `${counts.planned} planned`
              : `${counts.completed}/${total} completed`;

  return {
    total,
    completed: counts.completed,
    running: counts.running,
    blocked: counts.blocked,
    failed: counts.failed,
    planned: counts.planned,
    canceled: counts.canceled,
    percent,
    statusLabel
  };
}

function buildHumanRunFeedback(
  run: RunRecord,
  details: CommandCenterRunDetails,
  sessions: TaskSession[],
  report: CoordinatorReport | undefined,
  traceArtifactPaths: string[]
): CommandCenterSnapshot["activeRuns"][number]["humanFeedback"] {
  const progress = summarizeTaskSessionProgress(sessions);
  const pendingApproval = details.approvals.find((approval) => approval.status === "pending");
  const artifacts = dedupeStrings([
    ...details.tasks.flatMap((task) =>
      Array.isArray(task.output?.artifacts) ? task.output.artifacts.filter((artifact): artifact is string => typeof artifact === "string") : []
    ),
    ...sessions.flatMap((session) => session.artifactPaths),
    ...traceArtifactPaths
  ]).slice(0, 8);
  const hasRunningSession = sessions.some((session) => session.status === "running");
  const failedSession = hasRunningSession ? undefined : sessions.find((session) => session.status === "failed" || session.status === "blocked");
  const status =
    run.status === "waiting_for_approval"
      ? "needs-approval"
      : run.status === "paused"
        ? "blocked"
        : run.status === "completed"
          ? "completed"
          : run.status === "failed"
            ? "failed"
            : run.status === "canceled"
              ? "canceled"
              : run.status === "queued"
                ? "queued"
                : "running";
  const artifactSummary = artifacts.length > 0 ? ` Saved ${artifacts.length} run artifact${artifacts.length === 1 ? "" : "s"}.` : "";
  const title =
    status === "completed"
      ? "Run completed"
      : status === "failed"
        ? "Run failed"
        : status === "needs-approval"
          ? "Approval needed"
          : status === "blocked"
            ? "Run blocked"
            : status === "queued"
              ? "Run queued"
              : status === "canceled"
                ? "Run canceled"
                : "Run in progress";
  const summary =
    status === "failed"
      ? userFacingRunFailureReason(details.summary.lastFailure?.reason ?? "A failure was recorded.")
      : status === "needs-approval"
        ? pendingApproval?.reason ?? "Approval is required before continuing."
        : status === "completed"
          ? `Run completed.${artifactSummary}`
          : status === "canceled"
            ? `The run was canceled after ${progress.statusLabel}.`
            : failedSession
              ? `${failedSession.role} is ${failedSession.status}: ${failedSession.summary ?? "needs inspection"}.`
              : activeRunProgressSummary(sessions, progress.statusLabel);
  const nextAction =
    status === "completed"
      ? artifacts.length > 0
        ? "Review the produced artifacts or open the run workspace for full trace detail."
        : "Open the run workspace to inspect task results and traces."
      : status === "failed"
        ? "Open the run workspace, inspect the failed task, then retry if the failure is understood."
        : status === "needs-approval"
          ? "Open approvals and review the exact evidence before deciding."
          : status === "blocked"
            ? "Inspect blockers and add guidance or resume when ready."
            : "";

  return {
    status,
    title,
    summary,
    nextAction,
    statusEvent: commandCenterRunStatusEvent(run.id, status, title, summary),
    artifactLinks: artifacts.map((artifact) => ({
      label: artifactLabel(artifact),
      path: artifact
    })),
    taskSessionIds: sessions.map((session) => session.id)
  };
}

function activeRunProgressSummary(sessions: TaskSession[], fallback: string): string {
  const running = sessions.filter((session) => session.status === "running").length;
  const completed = sessions.filter((session) => session.status === "completed").length;
  const total = Math.max(sessions.length, running + completed);
  if (running > 0) {
    return `${running} agent${running === 1 ? "" : "s"} running${completed > 0 ? `, ${completed}/${total} complete` : ""}.`;
  }
  if (completed > 0) {
    return `${completed}/${total} agent${total === 1 ? "" : "s"} complete.`;
  }
  return fallback;
}

export function buildCommandCenterBlockers(
  run: RunRecord,
  summary: RunSummary,
  database: HarnessDatabase
): CommandCenterSnapshot["blockers"] {
  const blockers: CommandCenterSnapshot["blockers"] = [];

  if (!terminalCommandCenterApprovalStatuses.has(run.status)) {
    for (const approval of database.listApprovals(run.id).filter((item) => item.status === "pending")) {
      const approvalLabel = userFacingApprovalLabel(approval.actionClass || approval.actionType);
      blockers.push({
        runId: run.id,
        kind: "approval",
        label: approvalLabel,
        detail: approval.reason,
        relatedId: approval.id,
        statusEvent: {
          schemaVersion: "aegis.runtime-status.v1",
          source: "approval",
          phase: "approval",
          state: "blocked",
          label: "Waiting for approval",
          detail: approval.reason,
          target: approvalLabel,
          runId: run.id,
          rawKind: "command-center.blocker.approval"
        }
      });
    }
  }

  if (summary.lastFailure && !runIsActivelyRecoveringFromFailure(run, summary)) {
    const reason = userFacingRunFailureReason(summary.lastFailure.reason);
    blockers.push({
      runId: run.id,
      kind: "failure",
      label: summary.lastFailure.source,
      detail: reason,
      statusEvent: {
        schemaVersion: "aegis.runtime-status.v1",
        source: "workflow",
        phase: "run",
        state: "failed",
        label: "Run failed",
        detail: reason,
        runId: run.id,
        rawKind: "command-center.blocker.failure"
      }
    });
  }

  if (summary.blockedReason) {
    blockers.push({
      runId: run.id,
      kind: "blocked-job",
      label: summary.currentCheckpoint,
      detail: summary.blockedReason,
      statusEvent: {
        schemaVersion: "aegis.runtime-status.v1",
        source: "workflow",
        phase: "job",
        state: "blocked",
        label: "Worker job blocked",
        detail: summary.blockedReason,
        runId: run.id,
        rawKind: "command-center.blocker.job"
      }
    });
  }

  for (const session of reportingTaskSessions(database.listTaskSessions(run.id)).filter((item) => item.status === "failed" || item.status === "blocked")) {
    const state = session.status === "failed" ? "failed" : "blocked";
    const sessionLabel = userFacingAgentRoleLabel(session.role);
    blockers.push({
      runId: run.id,
      kind: "session",
      label: sessionLabel,
      detail: session.summary ?? session.status,
      relatedId: session.id,
      statusEvent: {
        schemaVersion: "aegis.runtime-status.v1",
        source: "workflow",
        phase: "agent-session",
        state,
        label: `${sessionLabel} ${state === "failed" ? "failed" : "blocked"}`,
        detail: session.summary ?? session.status,
        runId: run.id,
        taskSessionId: session.id,
        rawKind: "command-center.blocker.session"
      }
    });
  }

  return blockers;
}

function commandCenterRunStatusEvent(
  runId: string,
  status: CommandCenterSnapshot["activeRuns"][number]["humanFeedback"]["status"],
  title: string,
  summary: string
): AegisRuntimeStatusEvent {
  return {
    schemaVersion: "aegis.runtime-status.v1",
    source: status === "needs-approval" ? "approval" : "workflow",
    phase: status === "needs-approval" ? "approval" : "run",
    state: commandCenterRunStatusState(status),
    label: status === "needs-approval" ? "Waiting for approval" : title,
    detail: summary,
    runId,
    rawKind: `command-center.run.${status}`
  };
}

function commandCenterRunStatusState(
  status: CommandCenterSnapshot["activeRuns"][number]["humanFeedback"]["status"]
): AegisRuntimeStatusEvent["state"] {
  if (status === "completed") {
    return "completed";
  }
  if (status === "failed") {
    return "failed";
  }
  if (status === "blocked" || status === "needs-approval") {
    return "blocked";
  }
  if (status === "canceled") {
    return "info";
  }
  return "started";
}

function artifactLabel(pathname: string): string {
  const parts = pathname.split("/");
  return parts.at(-1) || pathname;
}

function dedupeStrings(values: string[]): string[] {
  return Array.from(
    new Set(
      values
        .map((value) => value.trim())
        .filter((value) => value.length > 0)
    )
  );
}
