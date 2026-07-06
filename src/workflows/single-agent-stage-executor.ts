import fs from "node:fs/promises";
import { z } from "zod";

import { HarnessDatabase } from "../db/database";
import { StageExecutionContext, StageExecutionResult, StageExecutor } from "../orchestrator/execution";
import { PolicyEngine } from "../policy";
import { makeId } from "../shared/id";
import { nowIso } from "../shared/time";
import {
  EvaluationResult,
  JobRecord,
  RunRecord
} from "../shared/types";
import { LocalTaskExecutor } from "../task-runtime";
import { TraceStore } from "../trace";
import { TRACE_EVENT } from "../trace/types";
import { CommandVerifier } from "../verifiers";
import { WorkspaceManager } from "../workspace";
import {
  type RepoWriteBundle
} from "./coding-stage-executor";
import { WorkflowRegistry } from "./index";
import { SingleAgentWorkflow } from "./single-agent";
import { applyApprovedPatchDuringSingleAgentFinalize } from "./single-agent/apply";
import {
  buildAppliedPatchFinalSummary,
  buildDefaultSingleAgentFinalSummary,
  publishRepoWriteCompletionContract,
  publishSingleAgentReportSection
} from "./single-agent/final-summary";
import {
  buildCodeQaReportSection as buildCodeQaReportSectionFromArtifacts,
  runCodeQaExecuteStage,
  runCodeQaVerifyStage
} from "./single-agent/code-qa";
import { runReportSynthesizerExecuteStage } from "./single-agent/report-synthesizer";
import {
  buildSingleAgentAnalysisReportSection,
  buildSingleAgentReportSection,
  extractMarkdownListSection,
  reportSectionIdFromGoal,
  reportSectionTitleFromGoal,
  slugReportSectionTitle
} from "./single-agent/report-section";
import {
  reviewRepoWriteBundle,
  reviewRepoWriteChunks,
  type RepoWriteChunkManifest
} from "./single-agent/approval";
import {
  buildFallbackBrowserQaPayload,
  buildBrowserQaReportSection as buildBrowserQaReportSectionFromArtifacts,
  buildBrowserQaTaskPlan,
  browserQaAuthenticatedCaptureCorrection,
  browserQaFilterUxTelemetryOnlyFindings,
  browserQaDeterministicCaptureReview,
  captureBrowserQaEvidence,
  findBrowserQaTargetUrl,
  mergeBrowserQaCaptureEvidence,
  normalizeBrowserQaReport,
  renderBrowserQaReportMarkdown,
  runBrowserQaVerifyStage,
  summarizeBrowserCaptureForPrompt,
  writeBrowserQaReportArtifacts,
  writeBrowserQaTaskPlanArtifact,
  writeUxAuditArtifacts,
  type BrowserQaAgentPayload,
  type BrowserQaTaskPlan,
  type BrowserQaTaskPath
} from "./single-agent/browser-qa";
import {
  buildJsonPatchAuthorPrompt,
  extractSingleAgentFilesAllowedFromGoal,
  runBranchBackedPatchAuthor,
  selectSingleAgentAllowedCandidateFiles,
  selectSmallCodingCandidateFiles
} from "./single-agent/proposal";
import {
  classifySingleAgentVerificationFailure,
  prepareSingleAgentVerificationRepairTransition
} from "./single-agent/repair";
import { executeSingleAgentStage } from "./single-agent/stage-machine";
import {
  buildAlreadySatisfiedRepairPrompt,
  buildAlreadySatisfiedVerifierPrompt,
  expandAndValidateEdits,
  formatModelListItem,
  isPatchProducingSingleAgentRun,
  normalizeEditProposal,
  normalizeNoopVerification,
  readSingleAgentResult,
  singleAgentEditProposalPayloadSchema,
  singleAgentAnalysisGoalRequestsRepoWrite,
  singleAgentNoopVerificationPayloadSchema,
  verifySingleAgentAlreadySatisfied,
  verifySingleAgentRepoWrite,
  type SingleAgentEditProposalPayload,
  type SingleAgentNoopVerificationPayload,
  type SingleAgentRepoWriteValidationReport
} from "./single-agent/verification";

export {
  extractSingleAgentFilesAllowedFromGoal,
  selectSingleAgentAllowedCandidateFiles,
  selectSmallCodingCandidateFiles
} from "./single-agent/proposal";

interface SingleAgentPayload {
  summary: string;
  responseMarkdown: string;
  findings: string[];
  nextActions: string[];
}

const singleAgentPayloadSchema = z.object({
  summary: z.string().min(1),
  responseMarkdown: z.string().min(1),
  findings: z.array(z.string()),
  nextActions: z.array(z.string())
});

interface SingleAgentRepairContext {
  attempt: number;
  verificationOutput?: string;
  repoWriteValidationOutput?: string;
  previousBranchDiff?: string;
  repairRequestOutput?: string;
  classification?: SingleAgentFailureClassification;
}

interface SingleAgentFailureClassification {
  kind: string;
  summary: string;
  repairHints: string[];
  focusedCommands: string[];
}

function buildSingleAgentResultPayload(input: {
  editProposal: SingleAgentEditProposalPayload;
  proposedEdits: SingleAgentEditProposalPayload["edits"];
  resultMarkdown: string;
  branchBacked: boolean;
}): SingleAgentEditProposalPayload & {
  responseMarkdown: string;
  filesChanged: Array<{ path: string; rationale?: string }>;
  verification: string[];
  inspectionConcerns: string[];
  recommendedNextSteps: string[];
  branchBacked?: boolean;
} {
  const verification = mergeResultListItems(input.editProposal.verification, extractMarkdownItems(input.resultMarkdown, "Verification"));
  const inspectionConcerns = mergeResultListItems(input.editProposal.inspectionConcerns, [
    ...extractMarkdownItems(input.resultMarkdown, "Inspection Notes"),
    ...extractMarkdownItems(input.resultMarkdown, "Inspection Concerns")
  ]);
  const recommendedNextSteps = mergeResultListItems(input.editProposal.recommendedNextSteps, extractMarkdownItems(input.resultMarkdown, "Recommended Next Steps"));
  return {
    ...input.editProposal,
    edits: input.proposedEdits,
    responseMarkdown: input.resultMarkdown,
    filesChanged: input.proposedEdits.map((edit) => ({
      path: edit.path,
      rationale: edit.rationale
    })),
    verification,
    inspectionConcerns,
    recommendedNextSteps,
    ...(input.branchBacked ? { branchBacked: true } : {})
  };
}

function mergeResultListItems(...groups: Array<string[] | undefined>): string[] {
  const items: string[] = [];
  const seen = new Set<string>();
  for (const group of groups) {
    for (const item of group ?? []) {
      const trimmed = item.trim();
      if (!trimmed) {
        continue;
      }
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        items.push(trimmed);
      }
    }
  }
  return items;
}

function extractMarkdownItems(markdown: string, heading: string): string[] {
  const bulletItems = extractMarkdownListSection(markdown, heading);
  if (bulletItems.length > 0) {
    return bulletItems;
  }
  const lines = markdown.split(/\r?\n/);
  const headingPattern = new RegExp(`^#{1,6}\\s+${escapeRegExpLiteral(heading)}\\s*$`, "i");
  const items: string[] = [];
  let inSection = false;
  for (const line of lines) {
    if (/^#{1,6}\s+/.test(line)) {
      inSection = headingPattern.test(line.trim());
      continue;
    }
    if (!inSection) {
      continue;
    }
    const match = /^\s*(?:[-*+]|\d+\.)\s+(.+)$/.exec(line);
    if (match?.[1]) {
      items.push(match[1].trim());
    }
  }
  return items;
}

function escapeRegExpLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export class SingleAgentStageExecutor implements StageExecutor {
  public constructor(
    private readonly database: HarnessDatabase,
    private readonly policy: PolicyEngine,
    private readonly workspace: WorkspaceManager,
    private readonly trace: TraceStore,
    private readonly verifier: CommandVerifier,
    private readonly workflows: WorkflowRegistry,
    private readonly singleAgentWorkflow: SingleAgentWorkflow,
    private readonly taskExecutor: LocalTaskExecutor
  ) {}

  public async execute(_job: JobRecord, run: RunRecord, context: StageExecutionContext = {}): Promise<StageExecutionResult> {
    return executeSingleAgentStage(run, context, {
      execute: (currentRun, currentContext) => this.runExecuteStage(currentRun, currentContext),
      verify: (currentRun, currentContext) => this.runVerifyStage(currentRun, currentContext),
      finalize: (currentRun) => this.runFinalizeStage(currentRun)
    });
  }

  private async runExecuteStage(run: RunRecord, context: StageExecutionContext = {}): Promise<StageExecutionResult> {
    const template = await this.workflows.get(run.workflowTemplateId);
    const task = this.singleAgentWorkflow.createAgentTask(run, template);

    await this.taskExecutor.execute(run, task, async ({ run: currentRun, tools, model }) => {
      if (isPatchProducingSingleAgentRun(currentRun)) {
        // Target selection must see the full file list; otherwise explicitly named files
        // can be excluded before the editable scope is chosen.
        const repoFiles = await tools.listRepoFiles({ includeHidden: true });
        const allowedFiles = extractSingleAgentFilesAllowedFromGoal(currentRun.goal, currentRun.repoPath);
        const candidateFiles = allowedFiles.length > 0
          ? selectSingleAgentAllowedCandidateFiles(allowedFiles, repoFiles)
          : selectSmallCodingCandidateFiles(currentRun.goal, repoFiles);
        const editableFiles = candidateFiles.slice(0, allowedFiles.length > 0 ? 32 : 8);
        const fileContents = await readRepoFilesForPrompt(tools, editableFiles);
        const repairContext = await readSingleAgentRepairContext(currentRun, this.workspace);
        const editableScopeArtifact = "work/editable-scope.json";
        await tools.writeWorkspaceArtifact(
          editableScopeArtifact,
          `${JSON.stringify({
            goal: currentRun.goal,
            repoFileCount: repoFiles.length,
            allowedFiles,
            candidateFiles,
            editableFiles
          }, null, 2)}\n`
        );
        const branchProposal = await runBranchBackedPatchAuthor({
          run: currentRun,
          tools,
          model,
          editableFiles,
          repairPromptSection: repairContext ? renderSingleAgentRepairPromptSection(repairContext) : undefined,
          previousBranchDiff: repairContext?.previousBranchDiff
        });
        let editProposal = branchProposal ?? normalizeEditProposal(
          await model.generateJson<SingleAgentEditProposalPayload>({
            ...buildJsonPatchAuthorPrompt({
              run: currentRun,
              editableFiles,
              fileContents,
              promptProfile: "balanced",
              repositoryContext: repositoryValidationContext(fileContents),
              repairPromptSection: repairContext ? renderSingleAgentRepairPromptSection(repairContext) : undefined
            }),
            validate: (payload) => singleAgentEditProposalPayloadSchema.parse(payload),
            maxRepairAttempts: 1
          })
        );
        const validationAllowedPaths = branchProposal ? branchProposal.edits.map((edit) => edit.path) : editableFiles;
        const validationFileContents = branchProposal
          ? branchProposal.edits
              .filter((edit): edit is { path: string; content: string; replacements?: Array<{ oldText: string; newText: string }>; rationale?: string } => typeof edit.content === "string")
              .map((edit) => ({ path: edit.path, content: edit.content }))
          : fileContents;
        let proposalNormalization = expandAndValidateEdits(editProposal.edits, validationAllowedPaths, validationFileContents);
        let proposedEdits = proposalNormalization.edits;
        if ((proposedEdits.length === 0 || proposalNormalization.invalidReasons.length > 0) && editProposal.status !== "already-satisfied") {
          editProposal = normalizeEditProposal(
            await model.generateJson<SingleAgentEditProposalPayload>({
              promptKind: "coding-implementation",
              promptProfile: "critic",
              systemPrompt: [
                "You are reviewing an empty patch proposal for an approval-gated repo-write run.",
                "The prior response returned no edits. That is only valid if the requested change is already implemented.",
                "If the prior response edited files outside the editable file list, ignore those edits and produce a valid patch for the editable target files.",
                "Return strict JSON with keys: status, summary, rationale, risks, evidence, edits.",
                "If the code already satisfies the request, set status to already-satisfied and cite concrete file/function evidence.",
                "Otherwise set status to patch and return at least one valid edit from the editable file list.",
                "When an editable file is listed with empty current content because it does not exist yet, you may create it by returning complete file content.",
                "Use edit.content only for complete post-change file contents.",
                "For large files or excerpted files, use edit.replacements with exact oldText/newText snippets from the provided content.",
                "Patch hunks, snippets in content, and partial file replacements are invalid.",
                "Do not use status blocked unless the editable file list is unrelated to the request."
              ].join(" "),
              responseRules: [
                "No markdown wrapper.",
                "Do not leave edits empty for status patch.",
                "Do not return unified diffs or @@ hunks in edit.content.",
                "Each replacement oldText must match the current file exactly once.",
                "Do not claim already-satisfied without citing the exact current files that implement the behavior."
              ],
              userPrompt: [
                `Goal:\n${currentRun.goal}`,
                ...(repairContext ? ["", renderSingleAgentRepairPromptSection(repairContext)] : []),
                "",
                "Prior Invalid Proposal:",
                JSON.stringify(editProposal, null, 2),
                "",
                "Problem:",
                [
                  "The prior proposal did not provide valid complete-file edits or exact replacements.",
                  "Empty edits, unified diff hunks, @@ markers, snippets in content, and partial file replacements cannot be applied safely.",
                  ...proposalNormalization.invalidReasons.map((reason) => `- ${reason}`)
                ].join("\n"),
                "",
                "Editable Files:",
                editableFiles.map((file) => `- ${file}`).join("\n"),
                "",
                "Current File Contents:",
                fileContents
                  .map((file) => [`File: ${file.path}`, "```", file.content.slice(0, 8000), "```"].join("\n"))
                  .join("\n\n")
              ].join("\n"),
              fallback: () => editProposal,
              validate: (payload) => singleAgentEditProposalPayloadSchema.parse(payload),
              maxRepairAttempts: 1
            })
          );
          proposalNormalization = expandAndValidateEdits(editProposal.edits, editableFiles, fileContents);
          proposedEdits = proposalNormalization.edits;
        }
        let noopVerificationArtifact: string | undefined;
        if (editProposal.status === "already-satisfied") {
          const noopVerification = normalizeNoopVerification(
            await model.generateJson<SingleAgentNoopVerificationPayload>({
              ...buildAlreadySatisfiedVerifierPrompt(currentRun, editProposal, editableFiles, fileContents),
              validate: (payload) => singleAgentNoopVerificationPayloadSchema.parse(payload),
              maxRepairAttempts: 1
            })
          );
          noopVerificationArtifact = "work/already-satisfied-verification.json";
          await tools.writeWorkspaceArtifact(noopVerificationArtifact, `${JSON.stringify(noopVerification, null, 2)}\n`);
          if (noopVerification.status !== "passed") {
            editProposal = normalizeEditProposal(
              await model.generateJson<SingleAgentEditProposalPayload>({
                ...buildAlreadySatisfiedRepairPrompt(
                  currentRun,
                  editProposal,
                  noopVerification,
                  editableFiles,
                  fileContents,
                  repairContext ? renderSingleAgentRepairPromptSection(repairContext) : undefined
                ),
                validate: (payload) => singleAgentEditProposalPayloadSchema.parse(payload),
                maxRepairAttempts: 1
              })
            );
            proposalNormalization = expandAndValidateEdits(editProposal.edits, editableFiles, fileContents);
            proposedEdits = proposalNormalization.edits;
            if (proposedEdits.length === 0 && editProposal.status === "already-satisfied") {
              editProposal = {
                status: "blocked",
                summary: "The no-op claim could not be verified and no corrective patch was produced.",
                rationale: [
                  noopVerification.summary,
                  ...noopVerification.findings
                ].filter((item) => item.trim().length > 0),
                risks: ["Completing this run would incorrectly report success without changing or verifying the requested target."],
                evidence: noopVerification.evidence,
                edits: []
              };
            }
          }
        }
        const branchArtifacts = branchProposal ? ["work/branch-worktree.json", "work/branch-summary.md", "work/branch-diff.patch"] : [];
        const branchSummaryMarkdown = branchProposal?.branchSummaryMarkdown?.trim();
        const fallbackResultMarkdown = [
          "# Patch Proposal",
          "",
          editProposal.summary,
          "",
          "## Status",
          editProposal.status ?? (proposedEdits.length > 0 ? "patch" : "blocked"),
          "",
          "## Changed Files",
          ...(proposedEdits.length > 0
            ? proposedEdits.map((edit) => `- ${edit.path}: ${edit.rationale ?? "Patch-author proposed edit."}`)
            : ["- No concrete repo edits were proposed."]),
          "",
          "## Evidence",
          ...(editProposal.evidence && editProposal.evidence.length > 0 ? editProposal.evidence.map((item) => `- ${item}`) : ["- No evidence was provided."]),
          "",
          "## Rationale",
          ...editProposal.rationale.map((item) => `- ${item}`),
          "",
          "## Risks",
          ...editProposal.risks.map((item) => `- ${item}`)
        ].join("\n");
        const resultMarkdown = branchSummaryMarkdown || fallbackResultMarkdown;
        const resultPayload = buildSingleAgentResultPayload({
          editProposal,
          proposedEdits,
          resultMarkdown,
          branchBacked: Boolean(branchProposal)
        });

        await tools.writeWorkspaceArtifact("work/result.json", `${JSON.stringify(resultPayload, null, 2)}\n`);
        await tools.writeWorkspaceArtifact("work/result.md", `${resultMarkdown.trim()}\n`);
        await tools.writeWorkspaceArtifact(
          "work/proposed-edits.json",
          `${JSON.stringify({ ...editProposal, edits: proposedEdits }, null, 2)}\n`
        );

        return {
          status: "completed",
          artifacts: [
            editableScopeArtifact,
            "work/result.json",
            "work/result.md",
            "work/proposed-edits.json",
            ...(noopVerificationArtifact ? [noopVerificationArtifact] : []),
            ...branchArtifacts
          ],
          summary:
            proposedEdits.length > 0
              ? `Patch author prepared ${proposedEdits.length} repo edit proposal(s).`
              : editProposal.status === "already-satisfied"
                ? "Patch author found the requested behavior already present."
                : "Patch author did not prepare concrete repo edits.",
          findings:
            proposedEdits.length > 0 || editProposal.status === "already-satisfied"
              ? []
              : ["No concrete repo edits were proposed."],
          metadata: {
            candidateFiles,
            editableFiles,
            editableScopeArtifact,
            noopVerificationArtifact,
            proposedEditCount: proposedEdits.length,
            branchBacked: Boolean(branchProposal)
          }
        };
      }

      if (isBrowserQaTaskRole(task.role)) {
        const browserCapture = await captureBrowserQaEvidence(currentRun, tools);
        const taskPlan = buildBrowserQaTaskPlan({
          run: currentRun,
          capture: browserCapture,
          targetUrl: browserCapture?.targetUrl ?? findBrowserQaTargetUrl(currentRun.goal),
          reportSectionId: reportSectionIdFromGoal(currentRun.goal),
          reportSectionTitle: reportSectionTitleFromGoal(currentRun.goal)
        });
        const taskPlanArtifactPath = await writeBrowserQaTaskPlanArtifact(tools, taskPlan);
        const uxRole = task.role === "ux-auditor";
        const payload = await model.generateJson<BrowserQaAgentPayload>({
          promptKind: "browser-qa-contract",
          promptProfile: "critic",
          systemPrompt: [
            uxRole
              ? "You are a UX auditor for Aegis. Treat browser tooling as evidence collection, then evaluate the user journey, page coverage, task completion, accessibility, responsiveness, and recoverability."
              : "You are a browser QA specialist for Aegis.",
            "Use browser, screenshot, DOM, console, network, accessibility, interaction, and vision evidence when those tools are available to the task.",
            "Return a provider-neutral QA report contract, not a free-form answer.",
            "Return strict JSON with keys: targetUrl, status, summary, viewports, evidence, findings, nextActions."
          ].join(" "),
          responseRules: [
            "status must be passed, failed, or blocked.",
            "Every finding must include id, severity, category, summary, detail, and evidenceArtifacts.",
            "Every finding should cite the most specific selector, viewport, coordinates, and recommendation available from the evidence.",
            "Do not invent evidence artifact paths; evidenceArtifacts must reference paths listed in Browser Evidence.",
            "Use severity low, medium, high, or critical.",
            "Use category layout, accessibility, console, network, interaction, visual, or performance.",
            "evidence must list artifact paths and kinds even when no issue is found.",
            "Do not wrap the JSON in Markdown."
          ],
          userPrompt: [
            `Workflow: ${currentRun.workflowTemplateId}`,
            `Role: ${task.role}`,
            `Goal:\n${currentRun.goal}`,
            "",
            uxRole
              ? "Run the review in two passes: first confirm the tested screen map and coverage, then analyze UX trouble spots against the required task path and heuristics."
              : "Inspect the browser target and ground all issues in collected evidence.",
            "",
            "Required UX Task Paths:",
            JSON.stringify(taskPlan, null, 2),
            "",
            "Browser Evidence:",
            browserCapture ? JSON.stringify(summarizeBrowserCaptureForPrompt(browserCapture), null, 2) : "No browser target URL was provided in the run goal.",
            "",
            "Produce artifacts suitable for automated verification:",
            "- qa/report.json",
            "- qa/report.md",
            "- qa/findings.json",
            "- qa/evidence-manifest.json",
            "",
            "If a required task path is only partially covered, keep the report evidence-specific and call out the missing completion signal.",
            "A partial authenticated journey should remain on watch in the final report until a required task path is completed end to end.",
            "For Launch/Scale UX report sections, include logged-out or public entry evidence plus at least one meaningful in-app flow; if access blocks that flow, report the blocker in customer-safe terms.",
            "If browser evidence cannot be gathered, set status to blocked and explain the missing prerequisite in summary/findings.",
            "Return only JSON."
          ].join("\n"),
          fallback: () => buildFallbackBrowserQaPayload(currentRun)
        });
        const nextActions = stringArray(payload.nextActions);
        let report = mergeBrowserQaCaptureEvidence(normalizeBrowserQaReport({
          ...payload,
          nextActions
        }, currentRun), browserCapture, taskPlan);
        if (uxRole && browserCapture) {
          report = (browserQaAuthenticatedCaptureCorrection(currentRun.goal, report, browserCapture, taskPlan)
            ?? browserQaDeterministicCaptureReview(currentRun.goal, report, browserCapture, taskPlan))?.report ?? report;
        }
        if (uxRole) {
          report = browserQaFilterUxTelemetryOnlyFindings(report);
        }
        const uxArtifactPaths = uxRole
          ? await writeUxAuditArtifacts(currentRun, tools, browserCapture, taskPlan, report)
          : [];
        const reportMarkdown = renderBrowserQaReportMarkdown(
          report,
          report.nextActions ?? nextActions,
          uxRole ? "UX Audit Report" : "Browser QA Report"
        );
        const findings = report.findings.map((finding) => `${finding.severity}: ${finding.summary}`);
        const reportArtifactPaths = await writeBrowserQaReportArtifacts({ tools, report, reportMarkdown });

        return {
          status: "completed",
          artifacts: Array.from(new Set([
            ...reportArtifactPaths,
            taskPlanArtifactPath,
            ...uxArtifactPaths,
            ...(browserCapture?.artifactPaths ?? [])
          ])),
          summary: report.summary,
          findings,
          metadata: {
            browserQaStatus: report.status,
            nextActions: stringArray(payload.nextActions),
            taskPlan
          }
        };
      }

      if (isCodeQaRole(task.role)) {
        return runCodeQaExecuteStage({
          run: currentRun,
          taskRole: task.role,
          tools,
          model
        });
      }

      if (task.role === "report-synthesizer") {
        return runReportSynthesizerExecuteStage({
          run: currentRun,
          tools
        });
      }
      const payload = normalizeSingleAgentPayload(
        await model.generateJson<SingleAgentPayload>({
          promptKind: "single-agent-work",
          promptProfile: "balanced",
          systemPrompt: [
            "You are a focused specialist in Aegis.",
            "Handle the user request directly with the smallest useful amount of work.",
            "Do not claim repo writes were applied. Produce a human-readable answer or patch proposal.",
            "Return strict JSON with keys: summary, responseMarkdown, findings, nextActions."
          ].join(" "),
          responseRules: [
            "responseMarkdown must answer the user's request directly.",
            "findings and nextActions must be arrays of short strings.",
            "Do not wrap the JSON in Markdown."
          ],
          userPrompt: [
            `Workflow: ${currentRun.workflowTemplateId}`,
            `Goal:\n${currentRun.goal}`,
            "",
            "If this is coding work, keep it as a proposal unless explicit approved repo-write tooling is later granted.",
            "Return only JSON."
          ].join("\n"),
          validate: (candidate) => singleAgentPayloadSchema.parse(candidate),
          maxRepairAttempts: 1,
          fallback: () => buildFallbackPayload(currentRun)
        })
      );

      await tools.writeWorkspaceArtifact("work/result.json", `${JSON.stringify(payload, null, 2)}\n`);
      await tools.writeWorkspaceArtifact("work/result.md", `${payload.responseMarkdown.trim()}\n`);

      return {
        status: "completed",
        artifacts: ["work/result.json", "work/result.md"],
        summary: payload.summary,
        findings: payload.findings,
        metadata: { nextActions: payload.nextActions }
      };
    }, context);

    return { type: "transition", nextStage: "verify" };
  }

  private async runVerifyStage(run: RunRecord, context: StageExecutionContext = {}): Promise<StageExecutionResult> {
    if (isBrowserQaSingleAgentRun(run)) {
      return runBrowserQaVerifyStage({
        run,
        workspace: this.workspace,
        database: this.database,
        trace: this.trace
      });
    }
    if (isCodeQaSingleAgentRun(run)) {
      return runCodeQaVerifyStage({
        run,
        database: this.database,
        workspace: this.workspace,
        workflows: this.workflows,
        trace: this.trace
      });
    }

    const artifacts = await this.workspace.listArtifacts(run);
    const hasMarkdown = artifacts.includes("work/result.md");
    const hasJson = artifacts.includes("work/result.json");
    const resultPayload = await readSingleAgentResult(run, this.workspace);
    const proposedEditCount = resultPayload?.edits.length ?? 0;
    const findings = [
      ...(hasMarkdown ? [] : ["work/result.md was not produced."]),
      ...(hasJson ? [] : ["work/result.json was not produced."]),
      ...(resultPayload?.status === "already-satisfied" && (resultPayload.evidence ?? []).length === 0
        ? ["already-satisfied result must cite concrete evidence."]
        : []),
      ...(isPatchProducingSingleAgentRun(run) && resultPayload?.status !== "already-satisfied" && proposedEditCount === 0
        ? ["No concrete repo edits were proposed, and the run was not verified as already satisfied."]
        : [])
    ];
    if (
      run.workflowTemplateId === "single-agent-analysis" &&
      (run.requestExternalWrite || singleAgentAnalysisGoalRequestsRepoWrite(run.goal))
    ) {
      findings.push("single-agent-analysis cannot satisfy write/edit requests; route to single-agent-coding or mark the request read-only.");
    }
    const checks: Record<string, unknown> = {
      markdownProduced: hasMarkdown,
      jsonProduced: hasJson,
      alreadySatisfiedEvidenceProvided:
        resultPayload?.status === "already-satisfied" ? (resultPayload.evidence ?? []).length > 0 : undefined,
      proposedEditCount,
      analysisRequestIsReadOnly:
        run.workflowTemplateId === "single-agent-analysis" ? !run.requestExternalWrite && !singleAgentAnalysisGoalRequestsRepoWrite(run.goal) : undefined
    };
    let verificationArtifacts = ["evals/single-agent-verification.json"];
    let repoWriteBundle: RepoWriteBundle | undefined;
    let repoWriteChunks: RepoWriteChunkManifest | undefined;
    let repoWriteValidation: SingleAgentRepoWriteValidationReport | undefined;

    if (isPatchProducingSingleAgentRun(run) && resultPayload?.status === "already-satisfied") {
      const alreadySatisfiedVerification = await verifySingleAgentAlreadySatisfied({
        run,
        workspace: this.workspace,
        verifier: this.verifier,
        trace: this.trace,
        signal: context.signal
      });
      Object.assign(checks, alreadySatisfiedVerification.checks);
      findings.push(...alreadySatisfiedVerification.findings);
      verificationArtifacts = ["evals/single-agent-verification.json", ...alreadySatisfiedVerification.verificationArtifacts];
    } else if (isPatchProducingSingleAgentRun(run)) {
      const repoWriteVerification = await verifySingleAgentRepoWrite({
        run,
        workspace: this.workspace,
        verifier: this.verifier,
        trace: this.trace,
        signal: context.signal
      });
      Object.assign(checks, repoWriteVerification.checks);
      findings.push(...repoWriteVerification.findings);
      repoWriteBundle = repoWriteVerification.repoWriteBundle;
      repoWriteChunks = repoWriteVerification.repoWriteChunks;
      repoWriteValidation = repoWriteVerification.repoWriteValidation;
      verificationArtifacts = [
        "evals/single-agent-verification.json",
        ...repoWriteVerification.verificationArtifacts
      ];
    }

    const repairClassification = findings.length > 0
      ? classifySingleAgentVerificationFailure({
          findings,
          repoWriteValidation,
          proposedEditPaths: resultPayload?.edits.map((edit) => edit.path) ?? []
        })
      : undefined;
    await this.workspace.writeArtifact(run, "evals/single-agent-verification.json", `${JSON.stringify({ checks, findings, repairClassification }, null, 2)}\n`);
    this.trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", {
      path: "evals/single-agent-verification.json"
    });

    const evaluation = {
      id: makeId("eval"),
      runId: run.id,
      evaluatorType: "single-agent-output",
      status: findings.length === 0 ? "passed" : "failed",
      findings,
      artifacts: verificationArtifacts,
      timestamp: nowIso()
    } satisfies EvaluationResult;
    this.database.createEvaluation(evaluation);
    this.trace.record(
      run.id,
      findings.length === 0 ? TRACE_EVENT.verifierPassed : TRACE_EVENT.verifierFailed,
      "verifier",
      {
        evaluatorType: evaluation.evaluatorType,
        findings: evaluation.findings
      }
    );

    if (findings.length > 0) {
      const template = await this.workflows.get(run.workflowTemplateId);
      const maxRepairAttempts = template.repairPolicy?.maxAttempts ?? 0;
      if (isPatchProducingSingleAgentRun(run) && run.repairCount < maxRepairAttempts) {
        return prepareSingleAgentVerificationRepairTransition({
          run,
          findings: evaluation.findings,
          repairClassification,
          database: this.database,
          workspace: this.workspace,
          trace: this.trace
        });
      }
      return {
        type: "fail-run",
        reason: "single-agent-verification-failed",
        payload: { findings: evaluation.findings }
      };
    }

    if (repoWriteChunks && repoWriteChunks.unchunkableFiles.length === 0 && repoWriteChunks.chunks.length > 0) {
      return reviewRepoWriteChunks({
        run,
        manifest: repoWriteChunks,
        database: this.database,
        policy: this.policy,
        workspace: this.workspace,
        trace: this.trace
      });
    }

    if (repoWriteBundle) {
      return reviewRepoWriteBundle({
        run,
        repoWriteBundle,
        database: this.database,
        policy: this.policy,
        workspace: this.workspace,
        trace: this.trace
      });
    }

    return { type: "transition", nextStage: "finalize" };
  }

  private async runFinalizeStage(run: RunRecord): Promise<StageExecutionResult> {
    const patchApplication = await applyApprovedPatchDuringSingleAgentFinalize({
      run,
      database: this.database,
      workspace: this.workspace,
      trace: this.trace
    });
    if (patchApplication.failure) {
      return patchApplication.failure;
    }
    const { resultPayload, appliedPatch } = patchApplication;

    const result = isCodeQaSingleAgentRun(run)
      ? [
          await this.workspace.readArtifact(run, "security/report.md"),
          await this.workspace.readArtifact(run, "quality/report.md")
        ].join("\n\n")
      : await this.workspace.readArtifact(run, isBrowserQaSingleAgentRun(run) ? "qa/report.md" : "work/result.md");
    if (isPatchProducingSingleAgentRun(run) && resultPayload?.status !== "already-satisfied" && appliedPatch) {
      await publishRepoWriteCompletionContract({
        run,
        workspace: this.workspace,
        trace: this.trace
      });
    }
    const artifacts = await this.workspace.listArtifacts(run);
    const summary =
      isPatchProducingSingleAgentRun(run) && resultPayload?.status !== "already-satisfied" && appliedPatch
        ? await buildAppliedPatchFinalSummary(run, this.workspace, resultPayload, appliedPatch, artifacts)
        : buildDefaultSingleAgentFinalSummary(result, artifacts);

    await this.workspace.writeArtifact(run, this.singleAgentWorkflow.finalSummaryPath(), `${summary}\n`);
    this.trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", {
      path: this.singleAgentWorkflow.finalSummaryPath()
    });
    const reportSection = isBrowserQaSingleAgentRun(run)
      ? await buildBrowserQaReportSectionFromArtifacts({
          run,
          workspace: this.workspace,
          fallbackSection: buildSingleAgentReportSection(run, summary, artifacts),
          title: reportSectionTitleFromGoal(run.goal),
          sectionId: reportSectionIdFromGoal(run.goal) ?? slugReportSectionTitle(reportSectionTitleFromGoal(run.goal)),
          fallbackNextActions: extractMarkdownListSection(summary, "Next Actions"),
          artifacts
        })
      : isCodeQaSingleAgentRun(run)
        ? await buildCodeQaReportSectionFromArtifacts({
            run,
            workspace: this.workspace,
            fallbackSection: buildSingleAgentReportSection(run, summary, artifacts),
            title: reportSectionTitleFromGoal(run.goal),
            sectionId: reportSectionIdFromGoal(run.goal) ?? slugReportSectionTitle(reportSectionTitleFromGoal(run.goal)),
            artifacts
          })
        : await buildSingleAgentAnalysisReportSection(run, this.workspace, summary, artifacts, await readJsonArtifact(run, this.workspace, "work/result.json"));
    const reportArtifacts = await publishSingleAgentReportSection({
      run,
      workspace: this.workspace,
      trace: this.trace,
      reportSection
    });

    return {
      type: "complete-run",
      payload: {
        artifacts: [...artifacts, this.singleAgentWorkflow.finalSummaryPath(), ...reportArtifacts]
      }
    };
  }

}

function normalizeSingleAgentPayload(value: unknown): SingleAgentPayload {
  const record = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const summary = typeof record.summary === "string" && record.summary.trim().length > 0 ? record.summary.trim() : "Single-agent task completed.";
  const responseMarkdown =
    typeof record.responseMarkdown === "string" && record.responseMarkdown.trim().length > 0
      ? record.responseMarkdown
      : `# Result\n\n${summary}`;

  return {
    summary,
    responseMarkdown,
    findings: stringArray(record.findings),
    nextActions: stringArray(record.nextActions)
  };
}

async function readJsonArtifact<T>(run: RunRecord, workspace: WorkspaceManager, artifactPath: string): Promise<T | undefined> {
  try {
    return JSON.parse(await workspace.readArtifact(run, artifactPath)) as T;
  } catch {
    return undefined;
  }
}

function buildFallbackPayload(run: RunRecord): SingleAgentPayload {
  return {
    summary: "Deterministic fallback single-agent response prepared.",
    responseMarkdown: [
      "# Result",
      "",
      `I prepared a scoped response for: ${run.goal}`,
      "",
      "This run used deterministic fallback mode, so no live model reasoning was performed."
    ].join("\n"),
    findings: [],
    nextActions: ["Enable live models for model-backed specialist output."]
  };
}

async function readSingleAgentRepairContext(run: RunRecord, workspace: WorkspaceManager): Promise<SingleAgentRepairContext | undefined> {
  if (run.repairCount <= 0) {
    return undefined;
  }
  const [verificationOutput, repoWriteValidationOutput, previousBranchDiff, repairRequestOutput] = await Promise.all([
    readOptionalWorkspaceArtifact(run, workspace, "evals/single-agent-verification.json"),
    readOptionalWorkspaceArtifact(run, workspace, "evals/repo-write-validation.json"),
    readOptionalWorkspaceArtifact(run, workspace, "work/branch-diff.patch"),
    readOptionalWorkspaceArtifact(run, workspace, "work/repair-request.json")
  ]);
  const repairRequest = parseJsonObject(repairRequestOutput);
  const classification = parseSingleAgentFailureClassification(repairRequest?.repairClassification);
  return {
    attempt: run.repairCount,
    verificationOutput,
    repoWriteValidationOutput,
    previousBranchDiff,
    repairRequestOutput,
    classification
  };
}

async function readOptionalWorkspaceArtifact(run: RunRecord, workspace: WorkspaceManager, artifactPath: string): Promise<string | undefined> {
  try {
    return await workspace.readArtifact(run, artifactPath);
  } catch {
    return undefined;
  }
}

function renderSingleAgentRepairPromptSection(repairContext: SingleAgentRepairContext): string {
  return [
    `Repair attempt: ${repairContext.attempt}`,
    "",
    "The previous patch failed verification. Repair the existing patch instead of starting over.",
    ...(repairContext.classification
      ? [
          "",
          `Failure class: ${repairContext.classification.kind}`,
          `Failure summary: ${repairContext.classification.summary}`,
          "",
    "Targeted repair hints:",
          ...repairContext.classification.repairHints.map((hint) => `- ${hint}`),
          "",
          "Focused commands to run before finishing:",
          ...repairContext.classification.focusedCommands.map((command) => `- ${command}`)
        ]
      : []),
    "If the failure mentions Invalid regular expression, missing /, or evalmachine inside SHELL_JS, inspect src/api/shell-js.ts for template-string escaping mistakes. This file embeds browser JavaScript inside a TypeScript template string, so regex/string backslashes must be doubled in the TypeScript source, for example /\\\\r?\\\\n/ rather than /\\r?\\n/.",
    "For embedded UI JavaScript failures, run: node --import tsx --test --test-name-pattern=\"embedded UI JavaScript|shell .*render\" tests/shell-ui-api.test.ts",
    "",
    "Previous single-agent verification:",
    excerptForPrompt(repairContext.verificationOutput),
    "",
    "Previous repo-write disposable validation:",
    excerptForPrompt(repairContext.repoWriteValidationOutput),
    "",
    "Repair request artifact:",
    excerptForPrompt(repairContext.repairRequestOutput),
    "",
    "Previous branch diff excerpt:",
    excerptForPrompt(repairContext.previousBranchDiff, 12000)
  ].join("\n");
}

function repositoryValidationContext(fileContents: Array<{ path: string; content: string }>): string {
  const packageFile = fileContents.find((file) => file.path === "package.json");
  if (!packageFile) {
    return [
      "- package.json was not provided in the editable context.",
      "- Do not require npm build, npm test, or package scripts for this run.",
      "- A plain HTML/static asset folder can be patched when the requested file is present and the proposed edit passes harness validation.",
      "- The harness will perform approval-gated repo-write bundle validation after you return concrete edits."
    ].join("\n");
  }
  const scripts = readPackageJson(fileContents)?.scripts ?? {};
  const available = Object.keys(scripts).filter((key) => typeof scripts[key] === "string").sort();
  return available.length
    ? `- package.json scripts available: ${available.join(", ")}.`
    : "- package.json was provided but no runnable scripts were discovered.";
}

function readPackageJson(fileContents: Array<{ path: string; content: string }>): { scripts?: Record<string, unknown> } | undefined {
  const packageFile = fileContents.find((file) => file.path === "package.json");
  if (!packageFile) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(packageFile.content) as Record<string, unknown>;
    return {
      scripts: typeof parsed.scripts === "object" && parsed.scripts !== null ? parsed.scripts as Record<string, unknown> : {}
    };
  } catch {
    return undefined;
  }
}

function parseJsonObject(value: string | undefined): Record<string, unknown> | undefined {
  if (!value) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(value) as unknown;
    return typeof parsed === "object" && parsed !== null ? parsed as Record<string, unknown> : undefined;
  } catch {
    return undefined;
  }
}

function parseSingleAgentFailureClassification(value: unknown): SingleAgentFailureClassification | undefined {
  const record = typeof value === "object" && value !== null ? value as Record<string, unknown> : undefined;
  if (!record || typeof record.kind !== "string" || typeof record.summary !== "string") {
    return undefined;
  }
  return {
    kind: record.kind,
    summary: record.summary,
    repairHints: stringArray(record.repairHints),
    focusedCommands: stringArray(record.focusedCommands)
  };
}

function excerptForPrompt(value: string | undefined, limit = 6000): string {
  if (!value || value.trim().length === 0) {
    return "(not available)";
  }
  return value.length > limit ? `${value.slice(0, limit)}\n...(truncated)` : value;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map(formatModelListItem).filter((item) => item.trim().length > 0) : [];
}

function isBrowserQaSingleAgentRun(run: RunRecord): boolean {
  return run.workflowTemplateId === "browser-qa" || run.workflowTemplateId === "ux-audit";
}

function isBrowserQaTaskRole(role: string): boolean {
  return role === "browser-qa" || role === "ux-auditor";
}

function isCodeQaSingleAgentRun(run: RunRecord): boolean {
  return run.workflowTemplateId === "code-security-qa";
}

function isCodeQaRole(role: string): boolean {
  return role === "static-analysis-qa" || role === "security-reviewer" || role === "code-quality-reviewer" || role === "dependency-risk-reviewer";
}

async function readRepoFilesForPrompt(
  tools: {
    readRepoText(relativePath: string): Promise<string>;
  },
  files: string[]
): Promise<Array<{ path: string; content: string }>> {
  const entries: Array<{ path: string; content: string }> = [];

  for (const file of files) {
    try {
      entries.push({
        path: file,
        content: await tools.readRepoText(file)
      });
    } catch {
      entries.push({
        path: file,
        content: ""
      });
    }
  }

  return entries;
}
