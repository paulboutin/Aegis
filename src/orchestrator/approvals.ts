import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

import { HarnessDatabase } from "../db/database";
import { PolicyEngine } from "../policy";
import { approvalDecisionInputSchema } from "../shared/contracts";
import { makeId } from "../shared/id";
import { nowIso } from "../shared/time";
import {
  ApprovalCheckpoint,
  ConversationDetails,
  CoordinatorAction,
  DelegationPlan,
  JobRecord,
  RepoWritePatchBundleApprovalEvidence,
  RunRecord,
  RunSummary,
  RunStage,
  StageJobPayload,
  TaskSession,
  TraceEvent,
  WorkflowTemplate
} from "../shared/types";
import { ApprovalRequiredError, ApprovalToolRequest } from "../task-runtime";
import { TraceStore } from "../trace";
import { TRACE_EVENT } from "../trace/types";

export interface ApprovalDecisionInput {
  actorType: "human" | "coordinator" | "agent" | "system";
  reviewedEvidence?: boolean;
  reviewedHashes?: boolean;
  reviewedPolicyClass?: boolean;
  reviewerNote?: string;
}

type StageJobOverrides = Partial<Pick<JobRecord, "id" | "maxAttempts" | "retryBackoffMs" | "status" | "blockReason" | "availableAt">>;
type CoordinatorApprovalAction =
  | Extract<CoordinatorAction, { type: "present-approval" }>
  | Extract<CoordinatorAction, { type: "decide-approval" }>;

const terminalApprovalRunStatuses = new Set<RunRecord["status"]>(["completed", "failed", "canceled"]);

export interface ApprovalQueueSnapshot {
  generatedAt: string;
  pendingCount: number;
  pending: ApprovalQueueItem[];
}

export interface ApprovalQueueItem {
  approval: ApprovalCheckpoint;
  run: RunRecord;
  runSummary: RunSummary;
  delegationPlan?: DelegationPlan;
  taskSession?: TaskSession;
  evidenceArtifacts: Array<{
    label: string;
    path: string;
    exists: boolean;
  }>;
  evidenceHashes: Array<{
    label: string;
    value: string;
  }>;
  relatedTraceEvents: TraceEvent[];
  coordinatorAuthority: "none" | "bounded" | "unknown";
  recommendedAction: "approve-or-reject" | "inspect-first";
}

export interface ApprovalTimelineItem {
  approval: ApprovalCheckpoint;
  taskSession?: TaskSession;
  evidenceArtifacts: Array<{
    label: string;
    path: string;
    exists: boolean;
  }>;
  evidenceHashes: Array<{
    label: string;
    value: string;
  }>;
  traceEvents: TraceEvent[];
}

interface ApprovalServiceDependencies {
  database: HarnessDatabase;
  policy: PolicyEngine;
  trace: TraceStore;
  requireRun: (id: string) => RunRecord;
  enqueueStageJob: (
    runId: string,
    stage: RunStage,
    payload?: StageJobPayload,
    overrides?: StageJobOverrides
  ) => JobRecord;
  transitionStageRecords: (
    run: RunRecord,
    nextStage: RunStage,
    payload?: StageJobPayload,
    overrides?: StageJobOverrides
  ) => void;
  recordCoordinatorReport: (run: RunRecord, reason: string) => void;
}

interface ApprovalReviewServiceDependencies {
  database: HarnessDatabase;
  trace: TraceStore;
  listRuns: () => RunRecord[];
  requireRun: (id: string) => RunRecord;
  getRunSummary: (id: string) => RunSummary;
  listArtifacts: (runId: string) => Promise<string[]>;
  getConversationSession: (id: string) => ConversationDetails;
}

export class ApprovalReviewService {
  public constructor(private readonly dependencies: ApprovalReviewServiceDependencies) {}

  public buildApprovalTimeline(input: {
    approvals: ApprovalCheckpoint[];
    artifactPaths: string[];
    traceEvents: TraceEvent[];
  }): ApprovalTimelineItem[] {
    return input.approvals.map((approval) => {
      const taskSession = findApprovalTaskSession(this.dependencies.database, approval);
      return {
        approval,
        taskSession,
        evidenceArtifacts: extractApprovalEvidenceArtifacts(approval, input.artifactPaths),
        evidenceHashes: extractApprovalEvidenceHashes(approval),
        traceEvents: input.traceEvents.filter(
          (event) =>
            event.payload.approvalId === approval.id ||
            event.payload.actionType === approval.actionType ||
            event.payload.actionClass === approval.actionClass
        )
      };
    });
  }

  public async getApprovalQueue(): Promise<ApprovalQueueSnapshot> {
    const pendingApprovals = this.dependencies.listRuns().flatMap((run) =>
      isActionableApprovalRun(run) ? this.dependencies.database.listApprovals(run.id).filter((approval) => approval.status === "pending") : []
    );
    const pending = await Promise.all(
      pendingApprovals.map(async (approval) => {
        const run = this.dependencies.requireRun(approval.runId);
        const plan = this.dependencies.database.getDelegationPlan(run.id);
        const taskSession = findApprovalTaskSession(this.dependencies.database, approval);
        const artifacts = await this.dependencies.listArtifacts(run.id);
        const relatedTraceEvents = this.dependencies.trace
          .list(run.id)
          .filter(
            (event) =>
              event.payload.approvalId === approval.id ||
              (taskSession?.taskId != null && event.taskId === taskSession.taskId)
          );

        return {
          approval,
          run,
          runSummary: this.dependencies.getRunSummary(run.id),
          delegationPlan: plan,
          taskSession,
          evidenceArtifacts: extractApprovalEvidenceArtifacts(approval, artifacts),
          evidenceHashes: extractApprovalEvidenceHashes(approval),
          relatedTraceEvents,
          coordinatorAuthority: coordinatorCanApproveCheckpoint(approval) ? "bounded" : plan?.coordinatorProfile.approvalAuthority ?? "unknown",
          recommendedAction: taskSession && relatedTraceEvents.length > 0 ? "approve-or-reject" : "inspect-first"
        } satisfies ApprovalQueueItem;
      })
    );

    return {
      generatedAt: nowIso(),
      pendingCount: pending.length,
      pending: pending.sort((left, right) =>
        String(left.approval.timestamps.requestedAt ?? "").localeCompare(String(right.approval.timestamps.requestedAt ?? ""))
      )
    };
  }

  public listApprovalsForConversation(conversationId: string): ApprovalCheckpoint[] {
    const conversation = this.dependencies.getConversationSession(conversationId);
    const runIds = new Set<string>();

    if (conversation.session.activeRunId) {
      runIds.add(conversation.session.activeRunId);
    }

    for (const event of conversation.events) {
      if (event.runId) {
        runIds.add(event.runId);
      }
      const metadataRunId = event.metadata.runId;
      if (typeof metadataRunId === "string" && metadataRunId.trim().length > 0) {
        runIds.add(metadataRunId);
      }
      const metadataRunIds = event.metadata.runIds;
      if (Array.isArray(metadataRunIds)) {
        for (const candidate of metadataRunIds) {
          if (typeof candidate === "string" && candidate.trim().length > 0) {
            runIds.add(candidate);
          }
        }
      }
    }

    return [...runIds].flatMap((id) => this.dependencies.database.listApprovals(id));
  }

  public hasApproval(id: string): boolean {
    return Boolean(this.dependencies.database.getApproval(id));
  }

  public listPendingApprovalsForRun(runId: string): ApprovalCheckpoint[] {
    const run = this.dependencies.database.getRun(runId);
    if (run && !isActionableApprovalRun(run)) {
      return [];
    }
    return this.dependencies.database.listApprovals(runId).filter((approval) => approval.status === "pending");
  }

  public validateCoordinatorApprovalAction(action: CoordinatorApprovalAction): string[] {
    const errors: string[] = [];
    const approval = this.dependencies.database.getApproval(action.approvalId);
    const run = this.dependencies.database.getRun(action.runId);

    if (!approval || !run) {
      return errors;
    }
    if (approval.runId !== action.runId) {
      errors.push(`Approval ${action.approvalId} belongs to run ${approval.runId}, not ${action.runId}.`);
    }
    if (approval.status !== "pending") {
      errors.push(`Approval ${action.approvalId} is ${approval.status}, not pending.`);
    }
    if (action.type === "decide-approval" && action.decision === "approve" && !coordinatorCanApproveCheckpoint(approval)) {
      errors.push(`Coordinator approval is not allowed for ${approval.actionClass} approval ${approval.id}; present it to the human instead.`);
    }

    return errors;
  }
}

export class ApprovalService {
  public constructor(private readonly dependencies: ApprovalServiceDependencies) {}

  public createPreExecutionApprovalCheckpoints(run: RunRecord, workflowTemplate: WorkflowTemplate): void {
    const preExecutionRules = workflowTemplate.approvalRules.filter((rule) => rule.required && rule.actionType === "self-development");

    if (preExecutionRules.length === 0) {
      return;
    }

    this.dependencies.database.transaction(() => {
      for (const rule of preExecutionRules) {
        const decision = this.dependencies.policy.evaluate(rule.actionType, {
          target: run.repoPath,
          summary: run.goal,
          workflowTemplateId: run.workflowTemplateId
        });
        this.dependencies.trace.record(run.id, TRACE_EVENT.policyEvaluated, "policy", this.dependencies.policy.toAuditPayload(decision, {
          target: run.repoPath,
          summary: run.goal,
          workflowTemplateId: run.workflowTemplateId
        }));

        if (!decision.allowed) {
          continue;
        }

        const approval = this.dependencies.policy.createApprovalCheckpoint({
          run,
          decision,
          evidence: {
            evidenceKind: "generic",
            evidenceVersion: "1.0",
            workflowTemplateId: run.workflowTemplateId,
            requestedAction: rule.actionType,
            target: run.repoPath,
            scope: run.goal,
            note:
              "Approve starting Aegis self-development work. Repo writes still require an exact verified patch-bundle approval before mutation."
          },
          requestedBy: "coordinator"
        });
        this.dependencies.database.createApproval(approval);
        this.dependencies.trace.record(run.id, TRACE_EVENT.approvalRequested, "policy", {
          approvalId: approval.id,
          actionType: approval.actionType,
          actionClass: approval.actionClass,
          riskLevel: approval.riskLevel,
          workflowTemplateId: run.workflowTemplateId,
          policy: this.dependencies.policy.toAuditPayload(decision)
        });
      }

      if (this.dependencies.database.listApprovals(run.id).some((approval) => approval.status === "pending")) {
        run.status = "waiting_for_approval";
        run.updatedAt = nowIso();
        this.dependencies.database.updateRun(run);
        this.dependencies.trace.record(run.id, TRACE_EVENT.runBlocked, "orchestrator", {
          reason: "pre-execution-approval-required",
          workflowTemplateId: run.workflowTemplateId
        });
      }
    });
  }

  public handleApprovalRequired(run: RunRecord, job: JobRecord, error: ApprovalRequiredError): ApprovalCheckpoint {
    let blockedApproval: ApprovalCheckpoint | undefined;
    this.dependencies.database.transaction(() => {
      const existingApproval = this.dependencies.database
        .listApprovals(run.id)
        .find((approval) => approval.status === "pending" && approval.actionType === error.request.actionType);
      const approval =
        existingApproval ??
        this.dependencies.policy.createApprovalCheckpoint({
          run,
          decision: error.decision,
          requestedBy: error.role,
          evidence: {
            evidenceKind: "generic",
            evidenceVersion: "1.0",
            requestedTool: error.request.tool,
            target: error.request.target,
            taskId: error.taskId,
            role: error.role,
            stage: job.stage
          }
        });

      if (!existingApproval) {
        this.dependencies.database.createApproval(approval);
        this.dependencies.trace.record(run.id, TRACE_EVENT.approvalRequested, "policy", {
          approvalId: approval.id,
          actionType: approval.actionType,
          actionClass: approval.actionClass,
          riskLevel: approval.riskLevel,
          taskId: error.taskId,
          role: error.role,
          tool: error.request.tool,
          target: error.request.target,
          policy: this.dependencies.policy.toAuditPayload(error.decision)
        }, error.taskId);
      }

      run.status = "waiting_for_approval";
      run.updatedAt = nowIso();
      this.dependencies.database.updateRun(run);
      job.status = "blocked";
      job.blockReason = "approval-required";
      job.lastError = error.message;
      job.updatedAt = nowIso();
      this.dependencies.database.updateJob(job);
      this.dependencies.trace.record(run.id, TRACE_EVENT.jobBlocked, "stage-worker", {
        jobId: job.id,
        stage: job.stage,
        status: run.status,
        reason: "approval-required",
        approvalId: approval.id,
        taskId: error.taskId,
        role: error.role
      }, error.taskId);
      this.dependencies.recordCoordinatorReport(run, "run-blocked");
      blockedApproval = approval;
    });

    if (!blockedApproval) {
      throw new Error(`Approval checkpoint was not created for run ${run.id}.`);
    }
    return blockedApproval;
  }

  public approveCheckpoint(id: string, input: Record<string, unknown>): string {
    const approval = this.requirePendingApproval(id);
    const decisionInput = parseApprovalDecisionInput(input);
    assertHumanApprovalDecision(approval, decisionInput, "approved");

    let runId = approval.runId;
    this.dependencies.database.transaction(() => {
      approval.status = "approved";
      approval.reviewerDecision = buildReviewerDecision("approved", decisionInput);
      approval.timestamps.decidedAt = nowIso();
      approval.timestamps.decidedBy = decisionInput.actorType;
      if (!this.dependencies.database.updatePendingApprovalDecision(approval)) {
        throw new Error(`Approval checkpoint ${id} has already been decided.`);
      }
      this.dependencies.trace.record(approval.runId, TRACE_EVENT.approvalApproved, "operator", {
        approvalId: approval.id,
        actionType: approval.actionType,
        actionClass: approval.actionClass,
        riskLevel: approval.riskLevel,
        actorType: decisionInput.actorType,
        reviewedEvidence: decisionInput.reviewedEvidence,
        reviewedHashes: decisionInput.reviewedHashes,
        reviewedPolicyClass: decisionInput.reviewedPolicyClass,
        reviewerNote: decisionInput.reviewerNote
      });

      const run = this.dependencies.requireRun(approval.runId);
      runId = run.id;
      if (isPreExecutionApproval(approval)) {
        run.status = "running";
        run.updatedAt = nowIso();
        this.dependencies.database.updateRun(run);
        this.dependencies.database.unblockJobs(run.id);
        this.dependencies.trace.record(run.id, TRACE_EVENT.runResumed, "operator", {
          reason: "pre-execution-approval-approved",
          approvalId: approval.id
        });

        if (this.dependencies.database.listActiveJobs(run.id).length === 0) {
          this.dependencies.enqueueStageJob(run.id, run.currentStage, {
            reason: "pre-execution-approval-approved"
          });
        }
      } else {
        const finalizeJobId = makeId("job");
        this.dependencies.database.supersedeActiveJobs(run.id, finalizeJobId);
        run.status = "running";
        run.updatedAt = nowIso();
        this.dependencies.database.updateRun(run);
        this.dependencies.transitionStageRecords(run, "finalize", {
          reason: "approval-approved"
        }, {
          id: finalizeJobId
        });
      }
    });

    return runId;
  }

  public rejectCheckpoint(id: string, input: Record<string, unknown>): string {
    const approval = this.requirePendingApproval(id);
    const decisionInput = parseApprovalDecisionInput(input);
    assertHumanApprovalDecision(approval, decisionInput, "rejected");

    this.dependencies.database.transaction(() => {
      approval.status = "rejected";
      approval.reviewerDecision = buildReviewerDecision("rejected", decisionInput);
      approval.timestamps.decidedAt = nowIso();
      approval.timestamps.decidedBy = decisionInput.actorType;
      if (!this.dependencies.database.updatePendingApprovalDecision(approval)) {
        throw new Error(`Approval checkpoint ${id} has already been decided.`);
      }
      this.dependencies.trace.record(approval.runId, TRACE_EVENT.approvalRejected, "operator", {
        approvalId: approval.id,
        actionType: approval.actionType,
        actionClass: approval.actionClass,
        riskLevel: approval.riskLevel,
        actorType: decisionInput.actorType,
        reviewedEvidence: decisionInput.reviewedEvidence,
        reviewedHashes: decisionInput.reviewedHashes,
        reviewedPolicyClass: decisionInput.reviewedPolicyClass,
        reviewerNote: decisionInput.reviewerNote
      });

      const run = this.dependencies.requireRun(approval.runId);
      run.status = "canceled";
      run.updatedAt = nowIso();
      this.dependencies.database.updateRun(run);
      this.dependencies.database.cancelActiveJobs(run.id);
      this.dependencies.trace.record(run.id, TRACE_EVENT.runCanceled, "orchestrator", {
        reason: "approval-rejected"
      });
    });

    return approval.runId;
  }

  private requirePendingApproval(id: string): ApprovalCheckpoint {
    const approval = this.dependencies.database.getApproval(id);

    if (!approval) {
      throw new Error(`Approval checkpoint not found: ${id}`);
    }
    if (approval.status !== "pending") {
      throw new Error(`Approval checkpoint ${id} has already been decided as ${approval.status}.`);
    }

    return approval;
  }
}

export function approvalAllowsToolRequest(database: HarnessDatabase, run: RunRecord, request: ApprovalToolRequest): boolean {
  const approvals = database.listApprovals(run.id).filter((approval) => approval.status === "approved" && approval.actionType === request.actionType);

  if (request.actionType !== "repo-write") {
    return approvals.length > 0;
  }

  return approvals.some((approval) => repoWriteApprovalAllowsRequest(run, approval, request));
}

function isActionableApprovalRun(run: RunRecord): boolean {
  return !terminalApprovalRunStatuses.has(run.status);
}

export function isRepoWritePatchBundleEvidence(value: unknown): value is RepoWritePatchBundleApprovalEvidence {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { evidenceKind?: unknown }).evidenceKind === "repo-write-patch-bundle" &&
    Array.isArray((value as { files?: unknown }).files)
  );
}

export type RepoWritePatchApprovalCheckpoint = ApprovalCheckpoint & {
  actionType: "repo-write";
  evidence: RepoWritePatchBundleApprovalEvidence;
};

export function isRepoWritePatchApproval(approval: ApprovalCheckpoint): approval is RepoWritePatchApprovalCheckpoint {
  return approval.actionType === "repo-write" && isRepoWritePatchBundleEvidence(approval.evidence);
}

export function findPendingRepoWritePatchApproval(approvals: ApprovalCheckpoint[]): RepoWritePatchApprovalCheckpoint | undefined {
  return approvals.find((approval): approval is RepoWritePatchApprovalCheckpoint => approval.status === "pending" && isRepoWritePatchApproval(approval));
}

export function approvalEvidenceMentionsArtifact(approval: ApprovalCheckpoint, artifactPath: string): boolean {
  return Object.values(approval.evidence).some((value) => value === artifactPath);
}

export function isPreExecutionApproval(approval: ApprovalCheckpoint): boolean {
  const evidence = approval.evidence as Record<string, unknown>;
  return approval.actionType === "self-development" && evidence.requestedAction === "self-development";
}

export function findApprovalTaskSession(database: HarnessDatabase, approval: ApprovalCheckpoint): TaskSession | undefined {
  const requestedArtifact =
    typeof approval.evidence.requestedArtifact === "string" ? approval.evidence.requestedArtifact : undefined;
  const taskId =
    typeof (approval.evidence as Record<string, unknown>).taskId === "string"
      ? String((approval.evidence as Record<string, unknown>).taskId)
      : undefined;
  const sessions = database.listTaskSessions(approval.runId);

  if (taskId) {
    const taskSession = sessions.find((session) => session.taskId === taskId);

    if (taskSession) {
      return taskSession;
    }
  }

  if (requestedArtifact) {
    const artifactSession = sessions.find((session) => session.artifactPaths.includes(requestedArtifact));

    if (artifactSession) {
      return artifactSession;
    }
  }

  return [...sessions].reverse().find((session) => session.role === "reviewer" && session.taskId);
}

export function extractApprovalEvidenceArtifacts(
  approval: ApprovalCheckpoint,
  existingArtifacts: string[]
): Array<{ label: string; path: string; exists: boolean }> {
  const artifactKeys = new Set(["requestedArtifact", "patchBundleArtifact", "patchArtifact", "scopeReportArtifact", "inspectionArtifact"]);
  return Object.entries(approval.evidence)
    .filter(([key, value]) => artifactKeys.has(key) && typeof value === "string")
    .map(([key, value]) => ({
      label: key,
      path: String(value),
      exists: existingArtifacts.includes(String(value))
    }));
}

export function extractApprovalEvidenceHashes(approval: ApprovalCheckpoint): Array<{ label: string; value: string }> {
  const hashes: Array<{ label: string; value: string }> = [];

  for (const [key, value] of Object.entries(approval.evidence)) {
    if (typeof value === "string" && /hash|sha256/i.test(key)) {
      hashes.push({
        label: key,
        value
      });
    }
  }

  if (isRepoWritePatchBundleEvidence(approval.evidence)) {
    for (const file of approval.evidence.files) {
      if (typeof file !== "object" || file === null) {
        continue;
      }

      const filePath = file.path;
      for (const hashKey of ["beforeSha256", "afterSha256"] as const) {
        const value = file[hashKey];
        if (typeof value === "string") {
          hashes.push({
            label: `${filePath}.${hashKey}`,
            value
          });
        }
      }
    }
  }

  return hashes;
}

function repoWriteApprovalAllowsRequest(run: RunRecord, approval: ApprovalCheckpoint, request: ApprovalToolRequest): boolean {
  if (request.tool !== "repo.write-text") {
    return false;
  }

  const input = request.input;
  if (typeof input !== "object" || input === null || !("content" in input)) {
    return false;
  }

  const target = normalizeRepoRelativePath(request.target);
  const approvedFile = findApprovedRepoWriteFile(approval, target);
  if (!approvedFile) {
    return false;
  }

  const content = String((input as { content?: unknown }).content ?? "");
  if (sha256Text(content) !== approvedFile.afterSha256) {
    return false;
  }

  try {
    const currentContent = existsSync(path.resolve(run.repoPath, target))
      ? readFileSync(path.resolve(run.repoPath, target), "utf8")
      : "";
    return sha256Text(currentContent) === approvedFile.beforeSha256;
  } catch {
    return false;
  }
}

function findApprovedRepoWriteFile(
  approval: ApprovalCheckpoint,
  target: string
): { path: string; beforeSha256: string; afterSha256: string } | undefined {
  if (!isRepoWritePatchBundleEvidence(approval.evidence)) {
    return undefined;
  }

  return approval.evidence.files.find((candidate) => normalizeRepoRelativePath(candidate.path) === target);
}

function normalizeRepoRelativePath(value: string): string {
  return value.replaceAll("\\", "/").replace(/^\.\/+/, "");
}

function sha256Text(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function parseApprovalDecisionInput(input: Record<string, unknown>): ApprovalDecisionInput {
  return approvalDecisionInputSchema.parse(input);
}

function assertHumanApprovalDecision(
  approval: ApprovalCheckpoint,
  input: ApprovalDecisionInput,
  decision: "approved" | "rejected"
): void {
  if (approval.riskLevel === "high" || approval.riskLevel === "critical") {
    if (input.actorType !== "human" && !(input.actorType === "coordinator" && coordinatorCanApproveCheckpoint(approval))) {
      throw new Error(`Approval checkpoint ${approval.id} requires a human decision for ${approval.actionClass}.`);
    }
  }

  if (decision === "approved" && approvalRequiresEvidenceReview(approval)) {
    if (!input.reviewedEvidence || !input.reviewedHashes || !input.reviewedPolicyClass) {
      throw new Error(`Approval checkpoint ${approval.id} requires reviewedEvidence, reviewedHashes, and reviewedPolicyClass before approval.`);
    }
  }
}

function approvalRequiresEvidenceReview(approval: ApprovalCheckpoint): boolean {
  return (
    approval.actionClass === "repo-write-requires-approval" ||
    approval.actionClass === "self-extension-requires-approval" ||
    approval.evidence.evidenceKind === "repo-write-patch-bundle"
  );
}

export function coordinatorCanApproveCheckpoint(approval: ApprovalCheckpoint): boolean {
  return (
    approval.actionType === "self-development" &&
    approval.actionClass === "self-extension-requires-approval" &&
    approval.evidence.evidenceKind !== "repo-write-patch-bundle" &&
    isPreExecutionApproval(approval)
  );
}

function buildReviewerDecision(decision: "approved" | "rejected", input: ApprovalDecisionInput): string {
  const review = [
    `actor=${input.actorType}`,
    `reviewedEvidence=${input.reviewedEvidence === true}`,
    `reviewedHashes=${input.reviewedHashes === true}`,
    `reviewedPolicyClass=${input.reviewedPolicyClass === true}`
  ].join(" ");
  const note = input.reviewerNote?.trim();
  return note && note.length > 0 ? `${decision}: ${review}; ${note}` : `${decision}: ${review}`;
}
