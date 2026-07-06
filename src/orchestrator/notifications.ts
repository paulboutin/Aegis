import type { HarnessDatabase } from "../db/database";
import type {
  NotificationInboxSnapshot,
  NotificationRecord,
  NotificationState,
  RunRecord,
  TraceEvent
} from "../shared/types";
import { nowIso } from "../shared/time";
import { userFacingApprovalLabel } from "../shared/user-facing-labels";
import type { TraceStore } from "../trace";
import { TRACE_EVENT } from "../trace/types";

interface NotificationInboxServiceDependencies {
  database: HarnessDatabase;
  trace: TraceStore;
  listRuns: () => RunRecord[];
}

interface TraceNotificationContext {
  runDisplayName?: string;
  runStatus?: RunRecord["status"];
  workflowTemplateId?: string;
}

export class NotificationInboxService {
  public constructor(private readonly dependencies: NotificationInboxServiceDependencies) {}

  public getNotificationInbox(limit = 50): NotificationInboxSnapshot {
    const generatedAt = nowIso();
    const activeRuns = this.dependencies.listRuns();
    const runContextById = new Map(
      activeRuns.map((run) => [
        run.id,
        {
          runDisplayName: run.displayName,
          runStatus: run.status,
          workflowTemplateId: run.workflowTemplateId
        } satisfies TraceNotificationContext
      ])
    );
    const approvalNotifications = buildApprovalNotifications(activeRuns, this.dependencies.database, generatedAt);
    const traceNotifications = this.dependencies.trace
      .listRecent(Math.max(limit * 2, 50))
      .map((event) => traceEventToNotification(event, runContextById.get(event.runId)))
      .filter((item): item is NotificationRecord => item != null);
    const allNotificationIds = [...approvalNotifications, ...traceNotifications].map((item) => item.id);
    const allNotifications = applyNotificationState(
      dedupeNotifications([...approvalNotifications, ...traceNotifications]).sort(compareNotificationPriority),
      this.dependencies.database.listNotificationStates(allNotificationIds)
    );
    const visibleNotifications = allNotifications.filter((item) => !isHiddenNotificationStatus(item.status));
    const notifications = visibleNotifications.slice(0, limit);

    return {
      generatedAt,
      unreadCount: visibleNotifications.filter((item) => item.status === "unread").length,
      readCount: visibleNotifications.filter((item) => item.status === "read").length,
      dismissedCount: allNotifications.filter((item) => item.status === "dismissed").length,
      criticalCount: notifications.filter((item) => item.severity === "critical").length,
      notifications
    };
  }
}

function buildApprovalNotifications(
  activeRuns: RunRecord[],
  database: HarnessDatabase,
  generatedAt: string
): NotificationRecord[] {
  return activeRuns.flatMap((run) =>
    database
      .listApprovals(run.id)
      .filter((approval) => approval.status === "pending")
      .map((approval) => ({
        id: `approval:${approval.id}`,
        category: "approval",
        severity: "critical",
        title: `Approval required: ${userFacingApprovalLabel(approval.actionClass || approval.actionType)}`,
        detail: approval.reason,
        runId: run.id,
        relatedId: approval.id,
        sourceType: "command-center",
        sourceId: approval.id,
        createdAt: approval.timestamps.requestedAt ?? generatedAt,
        status: "unread"
      }))
  );
}

export function traceEventToNotification(event: TraceEvent, context: TraceNotificationContext = {}): NotificationRecord | undefined {
  if (context.runStatus === "canceled" && isCanceledRunNoiseEvent(event)) {
    return undefined;
  }
  switch (event.type) {
    case TRACE_EVENT.approvalRequested:
      return undefined;
    case TRACE_EVENT.runFailed:
    case TRACE_EVENT.jobFailed:
    case TRACE_EVENT.taskFailed:
    case TRACE_EVENT.taskSessionFailed:
    case TRACE_EVENT.verifierFailed:
      return {
        id: `trace:${event.id}`,
        category: "failure",
        severity: event.type === TRACE_EVENT.runFailed ? "critical" : "warning",
        title: summarizeTraceNotificationTitle(event, context),
        detail: traceFailureNotificationDetail(event),
        runId: event.runId,
        taskId: event.taskId,
        taskSessionId: typeof event.payload.taskSessionId === "string" ? event.payload.taskSessionId : undefined,
        relatedId: typeof event.payload.jobId === "string" ? event.payload.jobId : undefined,
        sourceType: "trace",
        sourceId: event.id,
        createdAt: event.timestamp,
        status: "unread"
      };
    case TRACE_EVENT.runPaused:
    case TRACE_EVENT.runBlocked:
      return {
        id: `trace:${event.id}`,
        category: "queue",
        severity: "warning",
        title: summarizeTraceNotificationTitle(event, context),
        detail: String(event.payload.reason ?? event.payload.error ?? event.payload.summary ?? (event.type === TRACE_EVENT.runPaused ? "Run paused." : "Run blocked.")),
        runId: event.runId,
        sourceType: "trace",
        sourceId: event.id,
        createdAt: event.timestamp,
        status: "unread"
      };
    case TRACE_EVENT.jobBlocked:
      if (String(event.payload.reason ?? event.payload.error ?? "") === "approval-requested") {
        return undefined;
      }
      return {
        id: `trace:${event.id}`,
        category: "queue",
        severity: "warning",
        title: summarizeTraceNotificationTitle(event, context),
        detail: String(event.payload.reason ?? event.payload.error ?? "Queue state needs attention."),
        runId: event.runId,
        relatedId: typeof event.payload.jobId === "string" ? event.payload.jobId : undefined,
        sourceType: "trace",
        sourceId: event.id,
        createdAt: event.timestamp,
        status: "unread"
      };
    case TRACE_EVENT.jobRetryScheduled:
      return {
        id: `trace:${event.id}`,
        category: "queue",
        severity: "warning",
        title: summarizeTraceNotificationTitle(event, context),
        detail: String(event.payload.reason ?? event.payload.error ?? "Queue state needs attention."),
        runId: event.runId,
        relatedId: typeof event.payload.jobId === "string" ? event.payload.jobId : undefined,
        sourceType: "trace",
        sourceId: event.id,
        createdAt: event.timestamp,
        status: "unread"
      };
    case TRACE_EVENT.modelFailed:
      return {
        id: `trace:${event.id}`,
        category: "provider",
        severity: "warning",
        title: `Model failed: ${String(event.payload.provider ?? "provider")}`,
        detail: modelFailureNotificationDetail(event),
        runId: event.runId,
        taskId: event.taskId,
        sourceType: "trace",
        sourceId: event.id,
        createdAt: event.timestamp,
        status: "unread"
      };
    case TRACE_EVENT.artifactWritten:
      if (isRoutineWorkflowResultArtifactPath(String(event.payload.path ?? ""))) {
        return undefined;
      }
      return {
        id: `trace:${event.id}`,
        category: "artifact",
        severity: "info",
        title: "Artifact written",
        detail: String(event.payload.path ?? "New artifact recorded."),
        runId: event.runId,
        taskId: event.taskId,
        relatedId: typeof event.payload.path === "string" ? event.payload.path : undefined,
        sourceType: "trace",
        sourceId: event.id,
        createdAt: event.timestamp,
        status: "unread"
      };
    default:
      return undefined;
  }
}

function isCanceledRunNoiseEvent(event: TraceEvent): boolean {
  return event.type === TRACE_EVENT.jobFailed ||
    event.type === TRACE_EVENT.taskFailed ||
    event.type === TRACE_EVENT.taskSessionFailed ||
    event.type === TRACE_EVENT.verifierFailed ||
    event.type === TRACE_EVENT.jobBlocked ||
    event.type === TRACE_EVENT.jobRetryScheduled ||
    event.type === TRACE_EVENT.modelFailed ||
    event.type === TRACE_EVENT.artifactWritten;
}

function modelFailureNotificationDetail(event: TraceEvent): string {
  const detail = String(event.payload.error ?? event.payload.summary ?? "Model call failed.");
  if (looksLikeProviderEventStream(detail)) {
    return "The model process stopped while streaming provider events. Open the run trace for raw provider output.";
  }
  return detail;
}

function looksLikeProviderEventStream(value: string): boolean {
  return /"type"\s*:\s*"(thread|turn|item)\./.test(value) || value.split("\n").filter(function(line) {
    return line.trim().indexOf("{") === 0 && line.indexOf('"type"') >= 0;
  }).length >= 2;
}

function traceFailureNotificationDetail(event: TraceEvent): string {
  const detail = String(event.payload.reason ?? event.payload.error ?? event.payload.summary ?? "Failure recorded.");
  const failedNodeId = typeof event.payload.failedNodeId === "string" ? event.payload.failedNodeId.trim() : "";
  const failedNodeRole = typeof event.payload.failedNodeRole === "string" ? event.payload.failedNodeRole.trim() : "";
  if (!failedNodeId && !failedNodeRole) {
    return detail;
  }
  const nodeDetail = failedNodeId && failedNodeRole
    ? `Failed node: ${failedNodeRole} (${failedNodeId}).`
    : `Failed node: ${failedNodeId || failedNodeRole}.`;
  return `${detail} ${nodeDetail}`;
}

function summarizeTraceNotificationTitle(event: TraceEvent, context: TraceNotificationContext = {}): string {
  const scope = traceNotificationScope(event, context);
  switch (event.type) {
    case TRACE_EVENT.runFailed:
      return withNotificationScope("Run failed", scope);
    case TRACE_EVENT.runPaused:
      return withNotificationScope("Run paused", scope);
    case TRACE_EVENT.runBlocked:
      return withNotificationScope("Run blocked", scope);
    case TRACE_EVENT.jobFailed:
      return withNotificationScope(`Job failed: ${String(event.payload.stage ?? "stage")}`, scope);
    case TRACE_EVENT.taskFailed:
      return withNotificationScope("Task failed", scope);
    case TRACE_EVENT.taskSessionFailed:
      return withNotificationScope("Task session failed", scope);
    case TRACE_EVENT.verifierFailed:
      return withNotificationScope("Verifier failed", scope);
    case TRACE_EVENT.jobBlocked:
      return withNotificationScope(`Job blocked: ${String(event.payload.stage ?? "stage")}`, scope);
    case TRACE_EVENT.jobRetryScheduled:
      return withNotificationScope(`Retry scheduled: ${String(event.payload.stage ?? "stage")}`, scope);
    default:
      return event.type;
  }
}

function traceNotificationScope(event: TraceEvent, context: TraceNotificationContext): string | undefined {
  return compactNotificationText(
    stringPayload(event.payload.displayName) ??
      stringPayload(event.payload.workflowName) ??
      stringPayload(event.payload.workflowTemplateId) ??
      context.runDisplayName ??
      context.workflowTemplateId
  );
}

function withNotificationScope(title: string, scope: string | undefined): string {
  if (!scope) {
    return title;
  }
  return truncateNotificationTitle(`${title}: ${scope}`);
}

function stringPayload(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

function compactNotificationText(value: string | undefined): string | undefined {
  const compacted = value?.replace(/\s+/g, " ").trim();
  return compacted && compacted.length > 0 ? compacted : undefined;
}

function truncateNotificationTitle(value: string): string {
  return value.length <= 96 ? value : `${value.slice(0, 93).trimEnd()}...`;
}

export function dedupeNotifications(notifications: NotificationRecord[]): NotificationRecord[] {
  return dedupeNotificationsByFailureKey(
    dedupeNotificationsByFailureKey(notifications, notificationRunFailureDedupeKey),
    notificationRepeatedFailureDedupeKey
  );
}

function dedupeNotificationsByFailureKey(
  notifications: NotificationRecord[],
  keyForNotification: (notification: NotificationRecord) => string | undefined
): NotificationRecord[] {
  const seen = new Set<string>();
  const deduped: NotificationRecord[] = [];
  const failureIndexByKey = new Map<string, number>();
  for (const notification of notifications) {
    const failureKey = keyForNotification(notification);
    if (failureKey) {
      const existingIndex = failureIndexByKey.get(failureKey);
      if (existingIndex != null) {
        const existing = deduped[existingIndex];
        const rankDelta = notificationFailureRank(notification) - notificationFailureRank(existing);
        if (rankDelta > 0 || (rankDelta === 0 && notification.createdAt > existing.createdAt)) {
          seen.delete(existing.id);
          seen.add(notification.id);
          deduped[existingIndex] = notification;
        }
        continue;
      }
      failureIndexByKey.set(failureKey, deduped.length);
    }
    if (seen.has(notification.id)) {
      continue;
    }
    seen.add(notification.id);
    deduped.push(notification);
  }
  return deduped;
}

function compareNotificationPriority(left: NotificationRecord, right: NotificationRecord): number {
  const categoryDelta = notificationCategoryPriority(right) - notificationCategoryPriority(left);
  if (categoryDelta !== 0) {
    return categoryDelta;
  }
  const severityDelta = notificationSeverityPriority(right) - notificationSeverityPriority(left);
  if (severityDelta !== 0) {
    return severityDelta;
  }
  return right.createdAt.localeCompare(left.createdAt);
}

function notificationCategoryPriority(notification: NotificationRecord): number {
  return notification.category === "approval" ? 100 : 0;
}

function notificationSeverityPriority(notification: NotificationRecord): number {
  if (notification.severity === "critical") {
    return 30;
  }
  if (notification.severity === "warning") {
    return 20;
  }
  return 10;
}

function notificationRunFailureDedupeKey(notification: NotificationRecord): string | undefined {
  if (notification.category !== "failure" || !notification.runId) {
    return undefined;
  }
  const detail = notification.detail.trim().toLowerCase().replace(/\s+/g, " ");
  return `failure:${notification.runId}:${detail || notification.title.toLowerCase()}`;
}

function notificationRepeatedFailureDedupeKey(notification: NotificationRecord): string | undefined {
  if (notification.category !== "failure") {
    return undefined;
  }
  const title = notification.title.trim().toLowerCase().replace(/\s+/g, " ");
  const detail = notification.detail.trim().toLowerCase().replace(/\s+/g, " ");
  return `repeated-failure:${title}:${detail || title}`;
}

function notificationFailureRank(notification: NotificationRecord): number {
  if (notification.title === "Run failed" || notification.title.startsWith("Run failed:")) {
    return 30;
  }
  if (notification.severity === "critical") {
    return 20;
  }
  if (notification.title.startsWith("Job failed")) {
    return 5;
  }
  return 10;
}

export function applyNotificationState(
  notifications: NotificationRecord[],
  states: NotificationState[]
): NotificationRecord[] {
  const byId = new Map(states.map((state) => [state.notificationId, state]));
  return notifications.map((notification) => {
    const state = byId.get(notification.id);
    if (!state) {
      return notification;
    }

    return {
      ...notification,
      status: state.deletedAt ? "deleted" : state.archivedAt ? "archived" : state.dismissedAt ? "dismissed" : state.readAt ? "read" : "unread",
      readAt: state.readAt,
      dismissedAt: state.dismissedAt,
      archivedAt: state.archivedAt,
      deletedAt: state.deletedAt
    };
  });
}

function isHiddenNotificationStatus(status: NotificationRecord["status"]): boolean {
  return status === "dismissed" || status === "archived" || status === "deleted";
}

function isRoutineWorkflowResultArtifactPath(pathname: string): boolean {
  const normalized = pathname.replace(/^\/+/, "");
  return normalized === "workflow-run/result.json" || normalized === "workflow-test/result.json";
}
