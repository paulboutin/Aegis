import { HarnessDatabase } from "../db/database";
import { nowIso } from "../shared/time";
import {
  ApprovalCheckpoint,
  CoordinatorReport,
  DelegationPlan,
  EvaluationResult,
  RunRecord,
  RunSummary,
  TaskSession,
  TraceEvent,
  TracePayload
} from "../shared/types";
import { TraceStore } from "../trace";
import { TRACE_EVENT } from "../trace/types";
import { ApprovalTimelineItem } from "./approvals";
import { countTaskSessionsByStatus } from "./command-center";

type ArtifactPurpose =
  | "coordinator"
  | "task"
  | "work"
  | "research-evidence"
  | "qa-evidence"
  | "security-evidence"
  | "quality-evidence"
  | "approval-bundle"
  | "evaluation"
  | "review"
  | "handoff"
  | "final"
  | "log"
  | "run-metadata"
  | "other";

interface AuditArtifactIndexEntry {
  path: string;
  purpose: ArtifactPurpose;
  sizeBytes: number;
  sha256: string;
  relatedApprovalIds: string[];
  relatedEvaluationIds: string[];
}

interface AuditArtifactIndexSnapshot {
  artifacts: AuditArtifactIndexEntry[];
}

interface AuditRunDetails {
  run: RunRecord;
  summary: RunSummary;
  approvals: ApprovalCheckpoint[];
  evaluations: EvaluationResult[];
}

export interface AuditNarrativeEntry {
  id: string;
  timestamp: string;
  type: string;
  actor: string;
  taskId?: string;
  taskSessionId?: string;
  summary: string;
  payload: TracePayload;
}

export interface AuditViewSnapshot {
  generatedAt: string;
  run: RunRecord;
  summary: RunSummary;
  coordinator: {
    delegationPlan?: DelegationPlan;
    taskSessionCounts: Record<TaskSession["status"], number>;
    latestReport?: CoordinatorReport;
    reportCount: number;
  };
  narrative: AuditNarrativeEntry[];
  stageTimeline: AuditNarrativeEntry[];
  taskSessionTimeline: AuditNarrativeEntry[];
  approvalTimeline: ApprovalTimelineItem[];
  evaluationSummary: Array<{
    evaluation: EvaluationResult;
    taskSession?: TaskSession;
  }>;
  riskEvents: AuditNarrativeEntry[];
  artifactHashes: Array<{
    path: string;
    purpose: ArtifactPurpose;
    sizeBytes: number;
    sha256: string;
    relatedApprovalIds: string[];
    relatedEvaluationIds: string[];
  }>;
  integrity: {
    traceEventCount: number;
    artifactCount: number;
    pendingApprovalCount: number;
    warnings: string[];
  };
}

interface AuditViewServiceDependencies {
  database: HarnessDatabase;
  trace: TraceStore;
  getRun: (id: string) => AuditRunDetails;
  getArtifactIndex: (id: string) => Promise<AuditArtifactIndexSnapshot>;
  buildApprovalTimeline: (input: {
    approvals: ApprovalCheckpoint[];
    artifactPaths: string[];
    traceEvents: TraceEvent[];
  }) => ApprovalTimelineItem[];
}

export class AuditViewService {
  public constructor(private readonly dependencies: AuditViewServiceDependencies) {}

  public async getAuditView(id: string): Promise<AuditViewSnapshot> {
    const details = this.dependencies.getRun(id);
    const sessions = this.dependencies.database.listTaskSessions(id);
    const reports = this.dependencies.database.listCoordinatorReports(id);
    const trace = this.dependencies.trace.list(id);
    const artifactIndex = await this.dependencies.getArtifactIndex(id);
    const artifactPaths = artifactIndex.artifacts.map((artifact) => artifact.path);
    const narrative = trace.map((event) => toAuditNarrativeEntry(event, sessions));
    const approvalTimeline = this.dependencies.buildApprovalTimeline({
      approvals: details.approvals,
      artifactPaths,
      traceEvents: trace
    });

    return {
      generatedAt: nowIso(),
      run: details.run,
      summary: details.summary,
      coordinator: {
        delegationPlan: this.dependencies.database.getDelegationPlan(id),
        taskSessionCounts: countTaskSessionsByStatus(sessions),
        latestReport: reports.at(-1),
        reportCount: reports.length
      },
      narrative,
      stageTimeline: narrative.filter((entry) => isStageAuditEvent(entry.type)),
      taskSessionTimeline: narrative.filter((entry) => isTaskSessionAuditEvent(entry.type)),
      approvalTimeline,
      evaluationSummary: details.evaluations.map((evaluation) => ({
        evaluation,
        taskSession: evaluation.taskId ? this.dependencies.database.getTaskSessionByTaskId(evaluation.taskId) : undefined
      })),
      riskEvents: narrative.filter((entry) => isRiskAuditEvent(entry.type)),
      artifactHashes: artifactIndex.artifacts.map((artifact) => ({
        path: artifact.path,
        purpose: artifact.purpose,
        sizeBytes: artifact.sizeBytes,
        sha256: artifact.sha256,
        relatedApprovalIds: artifact.relatedApprovalIds,
        relatedEvaluationIds: artifact.relatedEvaluationIds
      })),
      integrity: {
        traceEventCount: trace.length,
        artifactCount: artifactIndex.artifacts.length,
        pendingApprovalCount: details.summary.pendingApprovalCount,
        warnings: buildAuditViewWarnings(details, approvalTimeline)
      }
    };
  }
}

function toAuditNarrativeEntry(event: TraceEvent, sessions: TaskSession[]): AuditNarrativeEntry {
  const taskSession = event.taskId ? sessions.find((session) => session.taskId === event.taskId) : undefined;

  return {
    id: event.id,
    timestamp: event.timestamp,
    type: event.type,
    actor: event.actor,
    taskId: event.taskId,
    taskSessionId: taskSession?.id,
    summary: summarizeTraceEvent(event, taskSession),
    payload: event.payload
  };
}

function summarizeTraceEvent(event: TraceEvent, taskSession?: TaskSession): string {
  switch (event.type) {
    case TRACE_EVENT.runCreated:
      return `Run created: ${stringPayload(event, "workflowTemplateId", "workflow")}`;
    case TRACE_EVENT.runFinalized:
      return "Run finalized successfully.";
    case TRACE_EVENT.runFailed:
      return `Run failed: ${stringPayload(event, "reason", "unknown reason")}`;
    case TRACE_EVENT.runPaused:
      return `Run paused: ${stringPayload(event, "reason", "operator requested pause")}`;
    case TRACE_EVENT.runBlocked:
      return `Run blocked: ${stringPayload(event, "reason", "blocked")}`;
    case TRACE_EVENT.runCanceled:
      return `Run canceled: ${stringPayload(event, "reason", "canceled")}`;
    case TRACE_EVENT.stageEntered:
      return `Stage entered: ${stringPayload(event, "stage", "unknown")}`;
    case TRACE_EVENT.stageExited:
      return `Stage exited: ${stringPayload(event, "stage", "unknown")}`;
    case TRACE_EVENT.jobQueued:
      return `Job queued: ${stringPayload(event, "stage", "unknown stage")}`;
    case TRACE_EVENT.jobStarted:
      return `Job started: ${stringPayload(event, "stage", "unknown stage")}`;
    case TRACE_EVENT.jobCompleted:
      return `Job completed: ${stringPayload(event, "stage", "unknown stage")}`;
    case TRACE_EVENT.jobFailed:
      return `Job failed: ${stringPayload(event, "stage", "unknown stage")}`;
    case TRACE_EVENT.taskDispatched:
      return `Task dispatched: ${stringPayload(event, "role", taskSession?.role ?? "unknown role")}`;
    case TRACE_EVENT.taskCompleted:
      return `Task completed: ${stringPayload(event, "role", taskSession?.role ?? "unknown role")}`;
    case TRACE_EVENT.taskFailed:
      return `Task failed: ${stringPayload(event, "role", taskSession?.role ?? "unknown role")}`;
    case TRACE_EVENT.coordinatorPlanCreated:
      return "Delegation plan created.";
    case TRACE_EVENT.coordinatorReportCreated:
      return "Report recorded.";
    case TRACE_EVENT.delegationDispatchPlanned:
      return `Delegated session planned: ${stringPayload(event, "role", taskSession?.role ?? "unknown role")}`;
    case TRACE_EVENT.delegationDispatchLinked:
      return `Delegated session linked to task: ${stringPayload(event, "role", taskSession?.role ?? "unknown role")}`;
    case TRACE_EVENT.taskSessionStarted:
      return `Task session started: ${stringPayload(event, "role", taskSession?.role ?? "unknown role")}`;
    case TRACE_EVENT.taskSessionCompleted:
      return `Task session completed: ${stringPayload(event, "role", taskSession?.role ?? "unknown role")}`;
    case TRACE_EVENT.taskSessionFailed:
      return `Task session failed: ${stringPayload(event, "role", taskSession?.role ?? "unknown role")}`;
    case TRACE_EVENT.taskSessionGuidanceAdded:
      return `Guidance added: ${stringPayload(event, "role", taskSession?.role ?? "unknown role")}`;
    case TRACE_EVENT.taskSessionGuidanceConsumed:
      return `Guidance consumed: ${stringPayload(event, "role", taskSession?.role ?? "unknown role")}`;
    case TRACE_EVENT.modelCalled:
      return `Model called: ${stringPayload(event, "provider", "provider")}/${stringPayload(event, "model", "model")}`;
    case TRACE_EVENT.modelCompleted:
      return `Model completed: ${stringPayload(event, "provider", "provider")}/${stringPayload(event, "model", "model")}`;
    case TRACE_EVENT.modelFailed:
      return `Model failed: ${stringPayload(event, "provider", "provider")}/${stringPayload(event, "model", "model")}`;
    case TRACE_EVENT.toolBlocked:
      return `Tool blocked: ${stringPayload(event, "toolId", "unknown tool")}`;
    case TRACE_EVENT.policyEvaluated:
      return `Policy evaluated: ${stringPayload(event, "actionClass", stringPayload(event, "actionType", "unknown action"))}`;
    case TRACE_EVENT.policyDenied:
      return `Policy denied: ${stringPayload(event, "actionClass", stringPayload(event, "actionType", "unknown action"))}`;
    case TRACE_EVENT.approvalRequested:
      return `Approval requested: ${stringPayload(event, "actionClass", stringPayload(event, "actionType", "unknown action"))}`;
    case TRACE_EVENT.approvalApproved:
      return `Approval approved: ${stringPayload(event, "approvalId", "unknown approval")}`;
    case TRACE_EVENT.approvalRejected:
      return `Approval rejected: ${stringPayload(event, "approvalId", "unknown approval")}`;
    case TRACE_EVENT.artifactWritten:
      return `Artifact written: ${stringPayload(event, "path", "unknown artifact")}`;
    case TRACE_EVENT.verifierPassed:
      return `Verifier passed: ${stringPayload(event, "evaluatorType", "verifier")}`;
    case TRACE_EVENT.verifierFailed:
      return `Verifier failed: ${stringPayload(event, "evaluatorType", "verifier")}`;
    default:
      return event.type;
  }
}

function stringPayload(event: TraceEvent, key: string, fallback: string): string {
  const value = event.payload[key];
  return typeof value === "string" && value.length > 0 ? value : fallback;
}

function isStageAuditEvent(type: string): boolean {
  return type.startsWith("stage.") || type.startsWith("job.") || type.startsWith("run.");
}

function isTaskSessionAuditEvent(type: string): boolean {
  return type.startsWith("task_session.") || type.startsWith("task.") || type.startsWith("delegation.");
}

function isRiskAuditEvent(type: string): boolean {
  return type.startsWith("policy.") || type.startsWith("approval.") || type === TRACE_EVENT.toolBlocked;
}

function buildAuditViewWarnings(
  details: AuditRunDetails,
  approvals: AuditViewSnapshot["approvalTimeline"]
): string[] {
  const warnings = [...details.summary.invariantWarnings];

  for (const item of approvals) {
    for (const artifact of item.evidenceArtifacts) {
      if (!artifact.exists) {
        warnings.push(`Approval ${item.approval.id} references missing artifact ${artifact.path}.`);
      }
    }
  }

  return warnings;
}
