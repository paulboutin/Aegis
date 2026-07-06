import { HarnessDatabase } from "../db/database";
import { makeId } from "../shared/id";
import { buildAegisRuntimeStatusEvent } from "../shared/runtime-status-contract";
import { nowIso } from "../shared/time";
import { ConversationRuntimeEvent, TraceEvent, TracePayload } from "../shared/types";
import { TRACE_EVENT, parseTraceType } from "./types";

export class TraceStore {
  public constructor(private readonly database: HarnessDatabase) {}

  public record(
    runId: string,
    type: string,
    actor: string,
    payload: TracePayload,
    taskId?: string
  ): TraceEvent {
    const event: TraceEvent = {
      id: makeId("trace"),
      runId,
      taskId,
      type,
      actor,
      payload,
      timestamp: nowIso(),
      ...parseTraceType(type)
    };

    this.database.createTraceEvent(event);
    this.recordConversationRuntimeEvents(event);
    return event;
  }

  public list(runId: string): TraceEvent[] {
    return this.database.listTraceEvents(runId).map((event) => ({
      ...event,
      ...parseTraceType(event.type)
    }));
  }

  public listRecent(limit = 100): TraceEvent[] {
    return this.database.listRecentTraceEvents(limit).map((event) => ({
      ...event,
      ...parseTraceType(event.type)
    }));
  }

  public listAfterCursor(cursor = 0, limit = 100): Array<{ cursor: number; event: TraceEvent }> {
    return this.database.listTraceEventsAfterCursor(cursor, limit).map((record) => ({
      cursor: record.cursor,
      event: {
        ...record.event,
        ...parseTraceType(record.event.type)
      }
    }));
  }

  public latestCursor(): number {
    return this.database.getLatestTraceCursor();
  }

  private recordConversationRuntimeEvents(event: TraceEvent): void {
    const runtime = runtimeEventFromTrace(event, this.database);
    if (!runtime) {
      return;
    }
    for (const conversationId of this.database.listConversationIdsForRun(event.runId)) {
      this.database.createConversationRuntimeEvent({
        ...runtime,
        id: makeId("crtevt"),
        conversationId,
        createdAt: event.timestamp
      });
    }
  }
}

export function createTraceStore(database: HarnessDatabase): TraceStore {
  return new TraceStore(database);
}

function runtimeEventFromTrace(
  event: TraceEvent,
  database: HarnessDatabase
): Omit<ConversationRuntimeEvent, "id" | "conversationId" | "createdAt"> | undefined {
  return withRuntimeStatusEvent(runtimeEventFromTraceCore(event, database));
}

function runtimeEventFromTraceCore(
  event: TraceEvent,
  database: HarnessDatabase
): Omit<ConversationRuntimeEvent, "id" | "conversationId" | "createdAt"> | undefined {
  if (event.type === TRACE_EVENT.modelOutput || event.type === TRACE_EVENT.policyEvaluated) {
    return undefined;
  }
  const payload = event.payload ?? {};
  const taskSessionId = stringPayload(payload.taskSessionId) ?? taskSessionIdForTrace(event, database);
  const basePayload = {
    traceEventId: event.id,
    traceType: event.type,
    actor: event.actor,
    taskId: event.taskId,
    payload
  };
  const common = {
    runId: event.runId,
    taskSessionId,
    payload: basePayload
  };

  switch (event.type) {
    case TRACE_EVENT.runCreated:
      return {
        ...common,
        kind: "run.queued",
        status: "started",
        title: "Run queued",
        summary: `Queued ${stringPayload(payload.workflowTemplateId) ?? "workflow"} run ${event.runId}.`
      };
    case TRACE_EVENT.runPaused:
    case TRACE_EVENT.runBlocked:
      return {
        ...common,
        kind: event.type,
        status: "blocked",
        title: event.type === TRACE_EVENT.runPaused ? "Run paused" : "Run blocked",
        summary: stringPayload(payload.reason) ?? `Run ${event.runId} is no longer progressing.`
      };
    case TRACE_EVENT.runResumed:
      return {
        ...common,
        kind: "run.resumed",
        status: "started",
        title: "Run resumed",
        summary: `Run ${event.runId} resumed.`
      };
    case TRACE_EVENT.runCanceled:
      return {
        ...common,
        kind: "run.canceled",
        status: "blocked",
        title: "Run canceled",
        summary: stringPayload(payload.reason) ?? `Run ${event.runId} was canceled.`
      };
    case TRACE_EVENT.runFinalized:
      return {
        ...common,
        kind: "run.completed",
        status: "completed",
        title: "Run completed",
        summary: stringPayload(payload.summary) ?? `Run ${event.runId} completed.`
      };
    case TRACE_EVENT.runFailed:
      return {
        ...common,
        kind: "run.failed",
        status: "failed",
        title: "Run failed",
        summary: stringPayload(payload.reason) ?? stringPayload(payload.error) ?? `Run ${event.runId} failed.`
      };
    case TRACE_EVENT.jobQueued:
      return {
        ...common,
        kind: "job.queued",
        status: "started",
        title: `Queued ${stringPayload(payload.stage) ?? "stage"} job`,
        summary: stringPayload(payload.reason) ?? "A stage job entered the work queue."
      };
    case TRACE_EVENT.jobStarted:
      return {
        ...common,
        kind: "job.started",
        status: "started",
        title: `Started ${stringPayload(payload.stage) ?? "stage"} job`,
        summary: jobStartedSummary(payload)
      };
    case TRACE_EVENT.jobCompleted:
      return {
        ...common,
        kind: "job.completed",
        status: "completed",
        title: `Completed ${stringPayload(payload.stage) ?? "stage"} job`,
        summary: "The stage job completed."
      };
    case TRACE_EVENT.jobFailed:
    case TRACE_EVENT.jobBlocked:
      return {
        ...common,
        kind: event.type,
        status: event.type === TRACE_EVENT.jobFailed ? "failed" : "blocked",
        title: event.type === TRACE_EVENT.jobFailed ? "Job failed" : "Job blocked",
        summary: stringPayload(payload.reason) ?? stringPayload(payload.error) ?? "A stage job could not continue."
      };
    case TRACE_EVENT.jobRetryScheduled:
    case TRACE_EVENT.jobRequeued:
      return {
        ...common,
        kind: event.type,
        status: "started",
        title: "Job retry scheduled",
        summary: stringPayload(payload.reason) ?? "The runtime scheduled another attempt."
      };
    case TRACE_EVENT.taskDispatched:
      return {
        ...common,
        kind: "task.dispatched",
        status: "started",
        title: `Task started: ${event.actor}`,
        summary: stringPayload(payload.objective) ?? "A task was dispatched to an agent."
      };
    case TRACE_EVENT.taskCompleted:
      return {
        ...common,
        kind: "task.completed",
        status: "completed",
        title: `Task completed: ${event.actor}`,
        summary: stringPayload(payload.summary) ?? "The task completed."
      };
    case TRACE_EVENT.taskFailed:
      return {
        ...common,
        kind: "task.failed",
        status: "failed",
        title: `Task failed: ${event.actor}`,
        summary: stringPayload(payload.summary) ?? stringPayload(payload.error) ?? "The task failed."
      };
    case TRACE_EVENT.taskSessionStarted:
      return {
        ...common,
        kind: "task_session.started",
        status: "started",
        title: `Agent session started: ${event.actor}`,
        summary: stringPayload(payload.objective) ?? "An agent session started."
      };
    case TRACE_EVENT.taskSessionCompleted:
      return {
        ...common,
        kind: "task_session.completed",
        status: "completed",
        title: `Agent session completed: ${event.actor}`,
        summary: stringPayload(payload.summary) ?? "The agent session completed."
      };
    case TRACE_EVENT.taskSessionFailed:
    case TRACE_EVENT.taskSessionStopped:
      return {
        ...common,
        kind: event.type,
        status: event.type === TRACE_EVENT.taskSessionFailed ? "failed" : "blocked",
        title: event.type === TRACE_EVENT.taskSessionFailed ? `Agent session failed: ${event.actor}` : `Agent session stopped: ${event.actor}`,
        summary: stringPayload(payload.summary) ?? stringPayload(payload.reason) ?? "The agent session stopped."
      };
    case TRACE_EVENT.modelCalled:
      return {
        ...common,
        kind: "model.called",
        status: "started",
        title: `Model call started: ${stringPayload(payload.promptKind) ?? event.actor}`,
        summary: [stringPayload(payload.provider), stringPayload(payload.model)].filter(Boolean).join(" / ") || "A model call started."
      };
    case TRACE_EVENT.modelCompleted:
      return {
        ...common,
        kind: "model.completed",
        status: "completed",
        title: `Model call completed: ${stringPayload(payload.promptKind) ?? event.actor}`,
        summary: durationSummary(payload) ?? "A model call completed."
      };
    case TRACE_EVENT.modelFailed:
      return {
        ...common,
        kind: "model.failed",
        status: "failed",
        title: `Model call failed: ${stringPayload(payload.promptKind) ?? event.actor}`,
        summary: stringPayload(payload.error) ?? "A model call failed."
      };
    case TRACE_EVENT.toolCalled:
      return {
        ...common,
        kind: "tool.called",
        status: "started",
        title: `Tool started: ${stringPayload(payload.tool) ?? event.actor}`,
        summary: stringPayload(payload.target) ?? stringPayload(payload.actionType) ?? "A tool call started."
      };
    case TRACE_EVENT.toolCompleted:
      return {
        ...common,
        kind: "tool.completed",
        status: "completed",
        title: `Tool completed: ${stringPayload(payload.tool) ?? event.actor}`,
        summary: durationSummary(payload) ?? stringPayload(payload.summary) ?? "A tool call completed."
      };
    case TRACE_EVENT.toolFailed:
      {
        const probeMiss = expectedToolProbeMiss(payload);
        if (probeMiss) {
          return {
            ...common,
            kind: "tool.probe_missed",
            status: "info",
            title: probeMiss.title,
            summary: probeMiss.summary
          };
        }
        return {
          ...common,
          kind: event.type,
          status: "failed",
          title: `Tool failed: ${stringPayload(payload.tool) ?? event.actor}`,
          summary: stringPayload(payload.reason) ?? stringPayload(payload.error) ?? "A tool call could not continue."
        };
      }
    case TRACE_EVENT.toolBlocked:
    case TRACE_EVENT.policyDenied:
      return {
        ...common,
        kind: event.type,
        status: "blocked",
        title: "Tool blocked",
        summary: stringPayload(payload.reason) ?? stringPayload(payload.error) ?? "A tool call could not continue."
      };
    case TRACE_EVENT.artifactWritten:
      return {
        ...common,
        kind: "artifact.written",
        status: "completed",
        title: "Artifact written",
        summary: stringPayload(payload.path) ?? "An artifact was written."
      };
    case TRACE_EVENT.verifierPassed:
      return {
        ...common,
        kind: "verifier.passed",
        status: "completed",
        title: "Verification passed",
        summary: stringPayload(payload.summary) ?? "Verifier checks passed."
      };
    case TRACE_EVENT.verifierFailed:
      return {
        ...common,
        kind: "verifier.failed",
        status: "failed",
        title: "Verification failed",
        summary: stringArraySummary(payload.findings) ?? stringPayload(payload.summary) ?? "Verifier checks failed."
      };
    case TRACE_EVENT.approvalRequested:
      return {
        ...common,
        kind: "approval.requested",
        status: "blocked",
        title: "Approval requested",
        summary: `${stringPayload(payload.actionType) ?? "Action"} requires ${stringPayload(payload.actionClass) ?? "approval"}.`
      };
    case TRACE_EVENT.approvalApproved:
      return {
        ...common,
        kind: "approval.approved",
        status: "completed",
        title: "Approval approved",
        summary: stringPayload(payload.approvalId) ?? "Approval checkpoint approved."
      };
    case TRACE_EVENT.approvalRejected:
      return {
        ...common,
        kind: "approval.rejected",
        status: "blocked",
        title: "Approval rejected",
        summary: stringPayload(payload.approvalId) ?? "Approval checkpoint rejected."
      };
    default:
      return undefined;
  }
}

function withRuntimeStatusEvent(
  event: Omit<ConversationRuntimeEvent, "id" | "conversationId" | "createdAt"> | undefined
): Omit<ConversationRuntimeEvent, "id" | "conversationId" | "createdAt"> | undefined {
  if (!event) {
    return undefined;
  }
  const statusEvent = buildAegisRuntimeStatusEvent(event, event.payload);
  return statusEvent
    ? { ...event, payload: { ...event.payload, statusEvent } }
    : event;
}

function taskSessionIdForTrace(event: TraceEvent, database: HarnessDatabase): string | undefined {
  if (!event.taskId) {
    return undefined;
  }
  return database.getTaskSessionByTaskId(event.taskId)?.id;
}

function stringPayload(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

function expectedToolProbeMiss(payload: TracePayload): { title: string; summary: string } | undefined {
  const tool = stringPayload(payload.tool)?.toLowerCase();
  const target = normalizeProbeTarget(stringPayload(payload.target));
  const detail = [payload.reason, payload.error, payload.summary, payload.detail].map((value) => String(value || "")).join(" ");
  if (!/\b(no such file|enoent|not found)\b/i.test(detail)) {
    return undefined;
  }
  const expectedProbe =
    (tool === "repo.read-text" && target === "tsconfig.json") ||
    (tool === "workspace.read-artifact" && target === "work/proposed-edits.json");
  if (!expectedProbe) {
    return undefined;
  }
  return {
    title: `File not found: ${target}`,
    summary: `${target} is not present yet; continuing discovery.`
  };
}

function normalizeProbeTarget(target: string | undefined): string {
  return (target || "").replace(/\\/g, "/").replace(/^\.\/+/, "").replace(/^\/+/, "").trim().toLowerCase();
}

function numberPayload(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function durationSummary(payload: TracePayload): string | undefined {
  const durationMs = numberPayload(payload.durationMs);
  return durationMs === undefined ? undefined : `Completed in ${Math.round(durationMs)} ms.`;
}

function jobStartedSummary(payload: TracePayload): string {
  const stage = stringPayload(payload.stage)?.toLowerCase();
  if (stage === "finalize") {
    return "Applying the approved patch.";
  }
  if (stage === "verify") {
    return "Checking the proposed changes.";
  }
  if (stage === "execute") {
    return "Drafting the requested changes.";
  }
  if (stage === "repair") {
    return "Repairing the proposed changes.";
  }
  if (stage === "intake") {
    return "Preparing the run.";
  }
  return `Started the ${stringPayload(payload.stage) ?? "next"} stage.`;
}

function stringArraySummary(value: unknown): string | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const items = value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  if (items.length === 0) {
    return undefined;
  }
  return items.slice(0, 3).join("; ");
}
