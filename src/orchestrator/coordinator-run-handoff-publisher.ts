import type { HarnessDatabase } from "../db/database";
import { parseUnifiedDiffFileChanges } from "../shared/file-changes";
import type {
  ConversationDetails,
  ConversationEvent,
  ConversationRuntimeEvent,
  FileChangeStat,
  RunRecord,
  RunSummary
} from "../shared/types";
import type { WorkspaceManager } from "../workspace";
import type { ApprovalReviewService } from "./approvals";
import {
  buildApprovalRequiredHandoff as buildApprovalRequiredCoordinatorHandoff,
  buildCompletedRunHandoff as buildCompletedCoordinatorRunHandoff,
  buildCoordinatorHandoffInspectionMessage,
  buildFailedRunHandoff as buildFailedCoordinatorRunHandoff,
  buildStoppedRunHandoff as buildStoppedCoordinatorRunHandoff,
  type CoordinatorRunHandoff
} from "./coordinator-handoffs";

export type CoordinatorHandoffKind = "approval-required" | "completed" | "failed" | "stopped";

interface AppendConversationEventInput {
  source?: ConversationEvent["source"];
  type?: ConversationEvent["type"];
  content: string;
  runId?: string;
  taskSessionId?: string;
  metadata?: Record<string, unknown>;
}

interface RecordConversationRuntimeEventInput {
  runId?: string;
  taskSessionId?: string;
  coordinatorTurnId?: string;
  kind: string;
  status?: ConversationRuntimeEvent["status"];
  title: string;
  summary: string;
  payload?: Record<string, unknown>;
}

export interface CoordinatorRunHandoffPublisherDependencies {
  database: HarnessDatabase;
  workspace: WorkspaceManager;
  approvalReviewService: ApprovalReviewService;
  liveModels: boolean;
  requireRun: (id: string) => RunRecord;
  getRunSummary: (id: string) => RunSummary;
  appendConversationEvent: (conversationId: string, input: AppendConversationEventInput) => ConversationDetails;
  recordConversationRuntimeEvent: (conversationId: string, input: RecordConversationRuntimeEventInput) => ConversationRuntimeEvent;
  continueCoordinatorAfterAgentHandoff: (options: {
    conversationId: string;
    run: RunRecord;
    handoffKind: "completed" | "failed";
    handoffKey: string;
    handoffContent: string;
    sourceConversationEvent?: ConversationEvent;
  }) => Promise<ConversationDetails | undefined>;
}

export class CoordinatorRunHandoffPublisher {
  public constructor(private readonly dependencies: CoordinatorRunHandoffPublisherDependencies) {}

  public async publish(
    runId: string,
    handoffKind: CoordinatorHandoffKind,
    options: { conversationId?: string } = {}
  ): Promise<ConversationDetails | undefined> {
    const run = this.dependencies.requireRun(runId);
    const conversationIds = options.conversationId
      ? [options.conversationId]
      : this.findConversationIdsForRun(runId);

    if (conversationIds.length === 0) {
      return undefined;
    }

    const handoff = await this.buildCoordinatorRunHandoff(run, handoffKind);
    if (!handoff) {
      return undefined;
    }

    let latest: ConversationDetails | undefined;
    for (const conversationId of conversationIds) {
      const conversation = this.dependencies.database.getConversationSession(conversationId);
      if (!conversation || this.hasCoordinatorHandoff(conversationId, handoff.key, run.id)) {
        continue;
      }
      const shouldContinue = this.shouldStartCoordinatorHandoffContinuation(conversationId, run, handoffKind, handoff.key);
      this.dependencies.recordConversationRuntimeEvent(conversationId, {
        runId,
        kind: `coordinator.handoff.${handoffKind}`,
        status: handoffKind === "failed" ? "failed" : handoffKind === "approval-required" || handoffKind === "stopped" ? "blocked" : "completed",
        title: "Coordinator handoff received",
        summary: buildCoordinatorHandoffInspectionMessage(run, handoffKind, this.dependencies.database.listTaskSessions(run.id)),
        payload: {
          handoffKind,
          handoffKey: handoff.key,
          metadata: handoff.metadata
        }
      });
      const continuationStart = shouldContinue
        ? this.dependencies.appendConversationEvent(conversationId, {
            source: "coordinator",
            type: "status",
            content: buildCoordinatorHandoffInspectionMessage(run, handoffKind, this.dependencies.database.listTaskSessions(run.id)),
            runId,
            metadata: {
              action: "coordinator-handoff-continuation-start",
              handoffKind,
              handoffKey: handoff.key,
              reportStyle: "freeform-agent-output"
            }
          })
        : undefined;
      if (shouldContinue && continuationStart && (handoffKind === "completed" || handoffKind === "failed")) {
        latest = await this.dependencies.continueCoordinatorAfterAgentHandoff({
          conversationId,
          run,
          handoffKind,
          handoffKey: handoff.key,
          handoffContent: handoff.content,
          sourceConversationEvent: continuationStart.events.at(-1)
        }) ?? continuationStart;
        continue;
      }
      latest = this.dependencies.appendConversationEvent(conversationId, {
        source: "coordinator",
        type: "message",
        content: handoff.content,
        runId,
        metadata: {
          action: "coordinator-handoff",
          handoffKind,
          handoffKey: handoff.key,
          ...handoff.metadata
        }
      });
    }
    return latest;
  }

  public buildApprovalRequiredHandoff(run: RunRecord): CoordinatorRunHandoff | undefined {
    const pendingApprovals = this.dependencies.approvalReviewService.listPendingApprovalsForRun(run.id);
    return buildApprovalRequiredCoordinatorHandoff(pendingApprovals);
  }

  public async buildCompletedRunHandoff(run: RunRecord): Promise<CoordinatorRunHandoff> {
    const applied = await this.readJsonArtifact(run, "work/repo-write-applied.json") as { files?: unknown[]; approvalId?: unknown } | undefined;
    const appliedFiles = Array.isArray(applied?.files)
      ? applied.files.filter((file): file is string => typeof file === "string" && file.length > 0)
      : [];
    const appliedDiff = await this.readOptionalArtifact(run, "work/applied-diff.patch");
    const appliedFileChanges = normalizeAppliedFileChanges(appliedFiles, appliedDiff);
    const approvalId = typeof applied?.approvalId === "string" ? applied.approvalId : undefined;
    const approval = approvalId ? this.dependencies.database.getApproval(approvalId) : undefined;
    const finalSummary = await this.readOptionalArtifact(run, "final/summary.md");
    const summaryExcerpt = excerptMarkdown(finalSummary, 900);
    return buildCompletedCoordinatorRunHandoff({
      runId: run.id,
      requestExternalWrite: run.requestExternalWrite,
      appliedFiles,
      appliedFileChanges,
      approval,
      approvalId,
      summaryExcerpt
    });
  }

  public buildStoppedRunHandoff(run: RunRecord): CoordinatorRunHandoff {
    const stoppedSessions = this.dependencies.database
      .listTaskSessions(run.id)
      .filter((session) => session.status === "canceled");
    return buildStoppedCoordinatorRunHandoff({
      runId: run.id,
      stoppedSessions
    });
  }

  public async buildFailedRunHandoff(run: RunRecord): Promise<CoordinatorRunHandoff> {
    const summary = this.dependencies.getRunSummary(run.id);
    const reason = summary.lastFailure?.reason ?? "The run failed before completion.";
    const latestEvaluation = this.dependencies.database.listEvaluations(run.id).slice(-1)[0];
    const findings = latestEvaluation?.findings?.slice(0, 6) ?? [];
    const evidenceSummary = await this.buildFailedRunEvidenceSummary(run);
    const failedSessions = this.dependencies.database
      .listTaskSessions(run.id)
      .filter((session) => session.status === "failed")
      .slice(-3);
    return buildFailedCoordinatorRunHandoff({
      runId: run.id,
      reason,
      repairCount: run.repairCount,
      findings,
      evidenceSummary,
      failedSessions
    });
  }

  private shouldStartCoordinatorHandoffContinuation(
    conversationId: string,
    run: RunRecord,
    handoffKind: CoordinatorHandoffKind,
    handoffKey: string
  ): boolean {
    if (!this.dependencies.liveModels || (handoffKind !== "completed" && handoffKind !== "failed")) {
      return false;
    }
    if (run.workflowTemplateId !== "single-agent-analysis") {
      return false;
    }
    const events = this.dependencies.database.listConversationEvents(conversationId);
    const alreadyStarted = events.some(
      (event) =>
        event.source === "coordinator" &&
        event.metadata.action === "coordinator-handoff-continuation-start" &&
        event.metadata.handoffKey === handoffKey &&
        event.runId === run.id
    );
    if (alreadyStarted) {
      return false;
    }
    return events.some((event) => {
      if (event.type !== "run-link" || event.runId !== run.id) {
        return false;
      }
      return event.metadata.action === "model-backed-coordinator" || event.metadata.action === "queued-run";
    });
  }

  private findConversationIdsForRun(runId: string): string[] {
    const ids = new Set<string>();
    for (const session of this.dependencies.database.listConversationSessions()) {
      if (session.activeRunId === runId) {
        ids.add(session.id);
      }
      for (const event of this.dependencies.database.listConversationEvents(session.id)) {
        if (event.runId === runId || event.metadata.runId === runId) {
          ids.add(session.id);
        }
      }
    }
    return Array.from(ids);
  }

  private hasCoordinatorHandoff(conversationId: string, handoffKey: string, runId: string): boolean {
    return this.dependencies.database
      .listConversationEvents(conversationId)
      .some(
        (event) =>
          event.source === "coordinator" &&
          (event.metadata.action === "coordinator-handoff" || event.metadata.action === "coordinator-handoff-continuation-start") &&
          event.metadata.handoffKey === handoffKey &&
          event.runId === runId
      );
  }

  private async buildCoordinatorRunHandoff(
    run: RunRecord,
    handoffKind: CoordinatorHandoffKind
  ): Promise<CoordinatorRunHandoff | undefined> {
    if (handoffKind === "approval-required") {
      return this.buildApprovalRequiredHandoff(run);
    }
    if (handoffKind === "completed") {
      return this.buildCompletedRunHandoff(run);
    }
    if (handoffKind === "stopped") {
      return this.buildStoppedRunHandoff(run);
    }
    return this.buildFailedRunHandoff(run);
  }

  private async buildFailedRunEvidenceSummary(run: RunRecord): Promise<string[]> {
    const lines: string[] = [];
    const codingVerification = await this.readJsonArtifact(run, "evals/coding-verification.json") as {
      checks?: Array<{ name?: unknown; passed?: unknown; detail?: unknown }>;
      commandResults?: Array<{ label?: unknown; command?: unknown; status?: unknown; code?: unknown; output?: unknown }>;
    } | undefined;
    for (const check of Array.isArray(codingVerification?.checks) ? codingVerification.checks : []) {
      if (check.passed === false && typeof check.name === "string") {
        const detail = typeof check.detail === "string" && check.detail.trim() ? `: ${check.detail.trim()}` : "";
        lines.push(`Failed check ${check.name}${detail}`);
      }
    }
    const failedCommand = (Array.isArray(codingVerification?.commandResults) ? codingVerification.commandResults : [])
      .find((command) => command.status !== "passed");
    if (failedCommand) {
      const label = typeof failedCommand.label === "string" && failedCommand.label.trim() ? failedCommand.label.trim() : "verification command";
      const commandText = Array.isArray(failedCommand.command) ? failedCommand.command.filter((part) => typeof part === "string").join(" ") : "";
      const code = failedCommand.code == null ? "error" : String(failedCommand.code);
      lines.push(`Failed command ${label}${commandText ? ` (${commandText})` : ""} exited ${code}`);
      const errorLine = firstUsefulVerifierOutputLine(typeof failedCommand.output === "string" ? failedCommand.output : "");
      if (errorLine) {
        lines.push(errorLine);
      }
    }
    const verifierOutput = await this.readOptionalArtifact(run, "evals/verifier.txt");
    const verifierLine = firstUsefulVerifierOutputLine(verifierOutput);
    if (verifierLine) {
      lines.push(verifierLine);
    }
    return dedupeStrings(lines).slice(0, 5);
  }

  private async readJsonArtifact(run: RunRecord, relativePath: string): Promise<unknown | undefined> {
    const content = await this.readOptionalArtifact(run, relativePath);
    if (!content) {
      return undefined;
    }
    try {
      return JSON.parse(content);
    } catch {
      return undefined;
    }
  }

  private async readOptionalArtifact(run: RunRecord, relativePath: string): Promise<string | undefined> {
    try {
      return await this.dependencies.workspace.readArtifact(run, relativePath);
    } catch {
      return undefined;
    }
  }
}

function excerptMarkdown(content: string | undefined, limit: number): string {
  const normalized = String(content || "").trim();
  if (normalized.length <= limit) {
    return normalized;
  }
  const excerpt = normalized.slice(0, limit);
  const lastBreak = Math.max(excerpt.lastIndexOf("\n## "), excerpt.lastIndexOf("\n- "), excerpt.lastIndexOf("\n\n"));
  const trimmed = excerpt.slice(0, lastBreak > 800 ? lastBreak : limit).trim();
  return `${trimmed}\n\n_Excerpt shown. Open the result file for the full output._`;
}

function normalizeAppliedFileChanges(appliedFiles: string[], diff: string | undefined): FileChangeStat[] {
  const parsed = parseUnifiedDiffFileChanges(diff ?? "", "applied");
  const byPath = new Set(parsed.map((change) => change.path));
  for (const file of appliedFiles) {
    if (!byPath.has(file)) {
      parsed.push({
        path: file,
        additions: 0,
        deletions: 0,
        status: "applied"
      });
    }
  }
  return parsed.sort((left, right) => left.path.localeCompare(right.path));
}

function firstUsefulVerifierOutputLine(output: string | undefined): string | undefined {
  const lines = String(output || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const useful = lines.find((line) =>
    /(?:TypeError|ReferenceError|SyntaxError|AssertionError|Error:|ERR_|expected .* got|not a function|failed|Validation status: failed)/i.test(line) &&
    !/^status=failed\b/i.test(line) &&
    !/^✖ failing tests:?$/i.test(line)
  );
  return useful ? truncateMiddle(useful, 240) : undefined;
}

function truncateMiddle(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }
  const prefixLength = Math.ceil((maxLength - 3) / 2);
  const suffixLength = Math.floor((maxLength - 3) / 2);
  return `${value.slice(0, prefixLength)}...${value.slice(value.length - suffixLength)}`;
}

function dedupeStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const normalized = value.trim();
    if (!normalized || seen.has(normalized)) {
      continue;
    }
    seen.add(normalized);
    result.push(normalized);
  }
  return result;
}
