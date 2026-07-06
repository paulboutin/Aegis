import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { z } from "zod";

import { HarnessDatabase } from "../db/database";
import { StageExecutionContext, StageExecutionResult, StageExecutor } from "../orchestrator/execution";
import { PolicyEngine } from "../policy";
import { parseUnifiedDiffFileChanges } from "../shared/file-changes";
import { makeId } from "../shared/id";
import { nowIso } from "../shared/time";
import {
  CoordinatorTaskQueueStatus,
  ApprovalCheckpoint,
	  EvaluationResult,
	  JobRecord,
	  RepoWritePatchBundleApprovalEvidence,
	  RepoWriteScopeMetadata,
	  RunRecord,
	  TaskContract,
	  VerifierResult
	} from "../shared/types";
import { LocalTaskExecutor, ModelRuntime, ToolRuntime } from "../task-runtime";
import { TraceStore } from "../trace";
import { TRACE_EVENT } from "../trace/types";
import { CommandVerifier } from "../verifiers";
import { WorkspaceManager } from "../workspace";
import { CodingWorkflow } from "./coding";
import { WorkflowRegistry } from "./index";
import {
  resolveWithin
} from "./isolated-repo-workspace";
import { createRepoWorktreeSession } from "./repo-worktree-session";
import { PATCH_INSPECTION_ARTIFACT, readPatchInspection, writePatchInspection } from "./single-agent/patch-inspection";
import {
  formatProviderAvailabilityFailure,
  isProviderAvailabilityFailure,
  summarizeModelFailure
} from "./model-failure";
import { getRepairPolicyMaxAttempts } from "./task-helpers";

const execFileAsync = promisify(execFile);
export const MAX_REPO_WRITE_FILE_COUNT = 12;
export const MAX_REPO_WRITE_FILE_CONTENT_BYTES = 1024 * 1024;
export const MAX_REPO_WRITE_TOTAL_CONTENT_BYTES = 4 * 1024 * 1024;

interface CodingPlanPayload {
  repoFindings: string[];
  candidateFiles: string[];
  planSteps: string[];
  assumptions: string[];
  unknowns: string[];
  failureModes: string[];
  requiredTests: string[];
  doNotTrustWithoutVerifying: string[];
  taskCards?: unknown[];
}

interface CodingTaskCard {
  id: string;
  title: string;
  status: CoordinatorTaskQueueStatus;
  dependencies: string[];
  filesAllowed: string[];
  instructions: string;
  definitionOfDone: string[];
  verification: string[];
  expectedArtifacts: string[];
}

interface CodingTaskQueue {
  version: "1.0";
  runId: string;
  activeTaskId?: string;
  cards: CodingTaskCard[];
}

export function isCodingExecuteRepairPass(
  run: Pick<RunRecord, "repairCount">,
  activeCard: { status: CoordinatorTaskQueueStatus }
): boolean {
  return run.repairCount > 0 || activeCard.status === "escalated" || activeCard.status === "failed";
}

interface CodingTaskLedger {
  version: "1.0";
  runId: string;
  generatedAt: string;
  status: RunRecord["status"];
  taskCards: Array<{
    id: string;
    title: string;
    status: CoordinatorTaskQueueStatus;
    dependencies: string[];
    filesAllowed: string[];
    definitionOfDone: string[];
    verification: string[];
    artifacts: string[];
  }>;
  approvals: Array<{
    id: string;
    actionType: string;
    status: string;
    patchBundleHash?: string;
    fileCount?: number;
  }>;
  evaluations: Array<{
    id: string;
    evaluatorType: string;
    status: string;
    findingCount: number;
    artifacts: string[];
  }>;
  repoWrite: {
    requested: boolean;
    applied: boolean;
    approvalId?: string;
    patchBundleHash?: string;
    appliedAt?: string;
    files: string[];
    appliedDiffArtifact?: string;
    appliedRecordArtifact?: string;
  };
  summaryArtifact: string;
}

interface TrustedRepoWritePolicyArtifact {
  version?: string;
  autoApplyRepoWrite?: boolean;
  metadata?: Record<string, unknown>;
  createdAt?: string;
}

interface CodingEditProposalPayload {
  summary: string;
  rationale: string[];
  risks: string[];
  edits: Array<{
    path: string;
    content?: string;
    contentBase64?: string;
    encoding?: "utf8" | "base64";
    rationale: string;
  }>;
}

const codingEditProposalPayloadSchema = z.object({
  summary: z.string().min(1),
  rationale: z.array(z.string()),
  risks: z.array(z.string()),
  edits: z.array(z.object({
    path: z.string().min(1),
    content: z.string().optional(),
    contentBase64: z.string().optional(),
    encoding: z.enum(["utf8", "base64"]).optional(),
    rationale: z.string().min(1)
  }).refine(
    (edit) =>
      typeof edit.contentBase64 === "string" && edit.contentBase64.length > 0 ||
      typeof edit.content === "string" && edit.content.length > 0,
    "Each edit must include complete content or contentBase64."
  ))
});

type CodingEdit = CodingEditProposalPayload["edits"][number];

interface ArchitectRepairPayload {
  summary: string;
  failureAnalysis: string[];
  correctedInstructions: string[];
  builderWarnings: string[];
  verificationFocus: string[];
}

export interface RepoWriteBundle {
  version: "1.0";
  actionType: "repo-write";
  runId: string;
  repoPath: string;
  scopeMetadata: RepoWriteScopeMetadata;
  summary: string;
  rationale: string[];
  risks: string[];
  files: Array<{
    path: string;
    operation: "create" | "modify";
    beforeSha256: string;
    afterSha256: string;
    contentBytes: number;
    rationale?: string;
  }>;
  totals: {
    fileCount: number;
    contentBytes: number;
  };
  unifiedDiff: string;
  verifier: {
    status: string;
    code: number | null;
    artifact: string;
  };
  checks: Array<{
    name: string;
    passed: boolean;
    detail: string;
  }>;
  bundleHash: string;
}

interface RepoWriteValidationCommand {
  label: string;
  command: string[];
}

interface RepoWriteValidationReport {
  status: "passed" | "failed";
  commands: Array<{
    label: string;
    command: string[];
    status: string;
    code: number | null;
    output: string;
  }>;
  checks: Array<{
    name: string;
    passed: boolean;
    detail: string;
  }>;
}

export class CodingStageExecutor implements StageExecutor {
  public constructor(
    private readonly database: HarnessDatabase,
    private readonly policy: PolicyEngine,
    private readonly workspace: WorkspaceManager,
    private readonly trace: TraceStore,
    private readonly verifier: CommandVerifier,
    private readonly workflows: WorkflowRegistry,
    private readonly codingWorkflow: CodingWorkflow,
    private readonly taskExecutor: LocalTaskExecutor
  ) {}

  public async execute(job: JobRecord, run: RunRecord, context: StageExecutionContext = {}): Promise<StageExecutionResult> {
    switch (job.stage) {
      case "intake":
        return {
          type: "transition",
          nextStage: "plan"
        };
      case "plan":
        return this.runPlanStage(run, context);
	      case "prepare":
	        return this.runPrepareStage(run, context);
	      case "execute":
	        return this.runExecuteStage(job, run, context);
      case "verify":
        return this.runVerifyStage(run, context);
      case "repair":
        return this.runRepairStage(run, context);
      case "review":
        return this.runReviewStage(run, context);
      case "finalize":
        return this.runFinalizeStage(run);
      default:
        throw new Error(`Unsupported stage job: ${String(job.stage)}`);
    }
  }

  private async runPlanStage(run: RunRecord, context: StageExecutionContext = {}): Promise<StageExecutionResult> {
    const workflowTemplate = await this.workflows.get(run.workflowTemplateId);
    const task = this.codingWorkflow.createPlannerTask(run, workflowTemplate);

    await this.taskExecutor.execute(run, task, async ({ run: currentRun, tools, model }) => {
      const repoFiles = await tools.listRepoFiles({
        limit: 24
      });
      const repoSignals = await readRepoSignals(tools, ["README.md", "package.json", "tsconfig.json"]);
      const candidateFiles = prioritizeCodingFiles(repoFiles);
      const plannerWorkspace = await createRepoWorktreeSession(currentRun);
      const isolatedGoal = goalForIsolatedWorkspace(currentRun.goal, currentRun.repoPath, plannerWorkspace.worktreePath);
      const planPayload = await model.generateJson<CodingPlanPayload>({
        promptKind: "coding-plan",
        promptProfile: "force",
        repoPath: plannerWorkspace.worktreePath,
        sandbox: "workspace-write",
        systemPrompt: [
          "You are a coding planner working inside Aegis.",
          "You are planning against an isolated workspace snapshot, not the operator's active checkout.",
          "Return strict JSON with keys: repoFindings, candidateFiles, planSteps, assumptions, unknowns, failureModes, requiredTests, doNotTrustWithoutVerifying, taskCards.",
          "Each field must be an array of concise strings.",
          "taskCards must be an array of task-card objects with keys: id, title, dependencies, filesAllowed, instructions, definitionOfDone, verification.",
          "Do not create, edit, delete, commit, or apply repository files during planning.",
          "Do not invent observed behavior that is not present in repo signals."
        ].join(" "),
        responseRules: [
          "Use direct criticism when the plan has weak assumptions or verification gaps.",
          "Expose what should not be trusted without checking code directly.",
          "Keep recommendations bounded to the current repository and task."
        ],
        validate: (payload) => normalizeCodingPlanPayload(payload, currentRun.goal, repoSignals, candidateFiles),
        userPrompt: [
          `Goal:\n${isolatedGoal}`,
          "",
          `Isolated planning workspace:\n${plannerWorkspace.worktreePath}`,
          "",
          "Use the isolated planning workspace above as the project root for any inspection. If the original user request mentioned a different local project path, treat that path as context only and do not access it.",
          "",
          "Repo Signals:",
          repoSignals.map((signal) => `- ${signal}`).join("\n"),
          "",
          "Candidate Files:",
          candidateFiles.map((file) => `- ${file}`).join("\n")
        ].join("\n"),
        fallback: () => buildDeterministicCodingPlan(currentRun.goal, repoSignals, candidateFiles)
      });
      const taskQueue = buildCodingTaskQueue(currentRun, planPayload, candidateFiles);
      const plan = [
        "# Plan",
        "",
        `Goal: ${currentRun.goal}`,
        "",
        "## Repo Signals",
        ...planPayload.repoFindings.map((signal) => `- ${signal}`),
        "",
        "## Candidate Files",
        ...dedupeStrings(planPayload.candidateFiles).map((file) => `- ${file}`),
        "",
        "## Steps",
        ...dedupeStrings(planPayload.planSteps).map((step, index) => `${index + 1}. ${step}`),
        "",
        "## Assumptions",
        ...dedupeStrings(planPayload.assumptions).map((item) => `- ${item}`),
        "",
        "## Unknowns",
        ...dedupeStrings(planPayload.unknowns).map((item) => `- ${item}`),
        "",
        "## Failure Modes",
        ...dedupeStrings(planPayload.failureModes).map((item) => `- ${item}`),
        "",
        "## Required Tests",
        ...dedupeStrings(planPayload.requiredTests).map((item) => `- ${item}`),
        "",
        "## Do Not Trust Without Verifying",
        ...dedupeStrings(planPayload.doNotTrustWithoutVerifying).map((item) => `- ${item}`),
        "",
        "## Task Cards",
        ...taskQueue.cards.flatMap((card) => [
          `- ${card.id}: ${card.title}`,
          `  Files: ${card.filesAllowed.join(", ") || "(planner did not restrict files)"}`,
          `  Verification: ${card.verification.join(" && ") || "(run verifier command)"}`
        ])
      ].join("\n");

      await tools.writeWorkspaceArtifact("plan.md", `${plan}\n`);
      await tools.writeWorkspaceArtifact("tasks/task-cards.json", `${JSON.stringify(taskQueue, null, 2)}\n`);
      await tools.writeWorkspaceArtifact(
        "tasks/planner.json",
        `${JSON.stringify(
          {
            goal: currentRun.goal,
            repoPath: currentRun.repoPath,
            promptProfile: "force",
            repoSignals,
            ...planPayload,
            candidateFiles: dedupeStrings(planPayload.candidateFiles),
            taskCards: taskQueue.cards
          },
          null,
          2
        )}\n`
      );

      return {
        status: "completed",
        artifacts: ["plan.md", "tasks/planner.json", "tasks/task-cards.json"],
        summary:
          currentRun.workerProvider === "ollama"
            ? "Planner used a F.O.R.C.E.-style critique pass to produce a bounded coding plan."
            : "Planner produced a bounded coding plan with explicit assumptions, risks, and verification gaps.",
        metadata: {
          repoSignals: planPayload.repoFindings,
          candidateFiles: dedupeStrings(planPayload.candidateFiles),
          taskCardCount: taskQueue.cards.length,
          promptProfile: "force"
        }
      };
    }, context);

    return {
      type: "transition",
      nextStage: "prepare"
    };
  }

  private async runPrepareStage(run: RunRecord, context: StageExecutionContext = {}): Promise<StageExecutionResult> {
    const artifactPath = "tasks/prepare.json";
    const content = {
      repoPath: run.repoPath,
      verifierCommand: run.verifierCommand,
      requestExternalWrite: run.requestExternalWrite
    };

    await this.workspace.writeArtifact(run, artifactPath, `${JSON.stringify(content, null, 2)}\n`);
    this.trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: artifactPath });

    return {
      type: "transition",
      nextStage: "execute"
    };
  }

  private async runExecuteStage(job: JobRecord, run: RunRecord, context: StageExecutionContext = {}): Promise<StageExecutionResult> {
    const workflowTemplate = await this.workflows.get(run.workflowTemplateId);
    const taskQueue = await readCodingTaskQueue(run, this.workspace);
    const activeCard = selectNextCodingTaskCard(taskQueue, run.repairCount > 0);
    if (!activeCard) {
      if (taskQueue.cards.every((card) => card.status === "passed" || card.status === "complete")) {
        return {
          type: "transition",
          nextStage: "review"
        };
      }
      return {
        type: "fail-run",
        reason: "coding-task-queue-blocked",
        payload: {
          taskCards: taskQueue.cards.map((card) => ({ id: card.id, status: card.status, dependencies: card.dependencies }))
        }
      };
    }
    const isRepair = isCodingExecuteRepairPass(run, activeCard);
    if (job.attempts > 1 && activeCard.status === "in_progress") {
      markInterruptedCodingImplementerTasks(this.database, this.trace, run, activeCard, isRepair);
    }
    const task = this.codingWorkflow.createImplementerTask(run, workflowTemplate, isRepair, { taskCardId: activeCard.id });
    await writeCodingTaskQueue(run, this.workspace, markCodingTaskCard(taskQueue, activeCard.id, "in_progress", activeCard.id));

    await this.taskExecutor.execute(run, task, async ({ run: currentRun, tools, model }) => {
      const repoFiles = await tools.listRepoFiles({
        limit: 160
      });
      const plan = await tools.readWorkspaceArtifact("plan.md");
      const architectGuidance = isRepair ? await readOptionalWorkspaceArtifact(tools, "work/architect-guidance.json") : "";
      const architectDiagnosis = isRepair ? await readOptionalWorkspaceArtifact(tools, "work/architect-diagnosis.md") : "";
      const plannerCandidateFiles = await readPlannerCandidateFiles(tools);
      const repairScopeFiles = isRepair
        ? repairGuidanceAdditionalAllowedFiles({
            architectGuidance,
            architectDiagnosis,
            existingFilesAllowed: activeCard.filesAllowed,
            repoPath: currentRun.repoPath
          })
        : [];
      const effectiveFilesAllowed = activeCard.filesAllowed.length > 0
        ? dedupeStrings([...activeCard.filesAllowed, ...repairScopeFiles])
        : [];
      const effectiveActiveCard = repairScopeFiles.length > 0
        ? { ...activeCard, filesAllowed: effectiveFilesAllowed }
        : activeCard;
      const baseCandidateFiles = effectiveActiveCard.filesAllowed.length > 0
        ? effectiveActiveCard.filesAllowed
        : selectCodingCandidateFiles(currentRun.goal, repoFiles, plan, plannerCandidateFiles);
      const candidateFiles = isRepair
        ? dedupeStrings([...repairScopeFiles, ...baseCandidateFiles])
        : baseCandidateFiles;
      const repoSignals = await readRepoSignals(
        tools,
        dedupeStrings(["README.md", "package.json", ...candidateFiles.slice(0, 6)]).slice(0, 8)
      );
      const editableFiles = candidateFiles.slice(0, 8);
      const fileContents = await readRepoFilesForProposal(tools, editableFiles);
      const branchImplementation = currentRun.requestExternalWrite
        ? await runBranchNativeCodingImplementation(currentRun, tools, model, {
            activeCard: effectiveActiveCard,
            plan,
            repoSignals,
            editableFiles,
            candidateFiles,
            architectGuidance,
            architectDiagnosis,
            isRepair
          })
        : undefined;
      const editProposal = branchImplementation?.proposal ?? normalizeCodingEditProposalPayload(await model.generateJson<CodingEditProposalPayload>({
        promptKind: "coding-implementation",
        promptProfile: isRepair ? "critic" : "balanced",
        systemPrompt: [
          isRepair
            ? "You are a builder repairing a failed patch proposal from architect guidance inside Aegis."
            : "You are a patch author proposing bounded repository edits inside Aegis.",
          "You are not writing to the repository. You are writing a workspace patch proposal that a verifier and coordinator may later apply.",
          "Repository mutation is approval-gated, but producing proposed full-file contents in the edits array is allowed and required when the user asked for a code change.",
          "Do not describe the workspace as read-only when editable file contents are provided.",
          "Return strict JSON with keys: summary, rationale, risks, edits.",
          "summary is a short string. rationale and risks are arrays of strings.",
          "edits must be an array of objects with keys: path, content, rationale.",
          "Only edit files from the provided editable file list.",
          "Return complete file contents for each edited file.",
          "If a file is large or only excerpted in the prompt and you cannot produce the complete current file with the intended change applied, do not return a partial snippet as content."
        ].join(" "),
        responseRules: [
          "Do not invent new file paths outside the provided editable file list.",
          "Keep edits small and directly tied to the goal.",
          "Never replace a large file with only the changed function, helper, or test snippet.",
          "For code-change requests, return at least one edit unless every provided editable file is unrelated to the requested change.",
          ...(isRepair ? ["Treat architect guidance as the authoritative repair brief and do not repeat the failed approach."] : []),
          "Never leave edits empty merely because repo writes are approval-gated; approval applies after this patch proposal is verified."
        ],
        userPrompt: [
          `Goal:\n${currentRun.goal}`,
          "",
          "Current Task Card:",
          renderCodingTaskCardForPrompt(effectiveActiveCard),
          "",
          "Plan:",
          plan,
          "",
          ...(isRepair
            ? [
                "Architect Repair Guidance:",
                architectGuidance || "(no structured architect guidance found)",
                "",
                "Architect Diagnosis:",
                architectDiagnosis || "(no architect diagnosis found)",
                ""
              ]
            : []),
          "Repo Signals:",
          repoSignals.map((signal) => `- ${signal}`).join("\n"),
          "",
          "Editable Files:",
          editableFiles.map((file) => `- ${file}`).join("\n"),
          "",
          "Current File Contents:",
          fileContents
            .map((file) => [`File: ${file.path}`, "```", file.content.slice(0, 8000), "```"].join("\n"))
            .join("\n\n")
        ].join("\n"),
        validate: (payload) => codingEditProposalPayloadSchema.parse(normalizeCodingEditProposalPayload(payload)),
        maxRepairAttempts: 1,
        fallback: () => buildDeterministicEditProposal(currentRun.goal)
      }));
      const normalizedEditCandidates = normalizeEditCandidates(
        branchImplementation?.proposal.edits ?? editProposal.edits,
        currentRun.repoPath
      );
      const rejectedEdits = !branchImplementation && effectiveActiveCard.filesAllowed.length > 0
        ? normalizedEditCandidates
            .filter((edit) => !pathMatchesAllowedPatterns(edit.path, effectiveActiveCard.filesAllowed))
            .map((edit) => ({
              path: edit.path,
              rationale: edit.rationale ?? "Proposed by patch author.",
              reason: "outside task card filesAllowed"
            }))
        : [];
      const proposedEdits = branchImplementation
        ? normalizedEditCandidates
        : filterEditsToAllowedPaths(normalizedEditCandidates, editableFiles);
      const implementation = [
        "# Implementation Notes",
        "",
        `Goal: ${currentRun.goal}`,
        "",
        "## Task Card",
        `- ID: ${activeCard.id}`,
        `- Title: ${activeCard.title}`,
        `- Instructions: ${activeCard.instructions}`,
        ...(activeCard.definitionOfDone.length > 0 ? activeCard.definitionOfDone.map((item) => `- Done: ${item}`) : []),
        "",
        "## Context",
        ...repoSignals.map((signal) => `- ${signal}`),
        "",
        "## Plan Reference",
        plan.split("\n").slice(0, 8).join("\n"),
        "",
        ...(isRepair
          ? [
              "## Architect Repair Guidance",
              architectGuidance || architectDiagnosis || "- No architect guidance artifact was available.",
              ""
            ]
          : []),
        "## Changed File Summary",
        ...candidateFiles.slice(0, 6).map((file) => `- ${file}`),
        "",
        "## Bounded Change Plan",
        "- Keep orchestration logic intact and route work through the task execution layer.",
        "- Mediate reads and writes through the tool runtime for traceability.",
        "- Preserve approval-gated external effects.",
        "",
        "## Proposed Repo Edits",
        ...(proposedEdits.length > 0
          ? proposedEdits.map((edit) => `- ${edit.path}: ${edit.rationale ?? "Proposed by patch author."}`)
          : ["- No concrete repo edits were proposed in this pass."]),
        "",
        "## Risks",
        ...dedupeStrings(editProposal.risks).map((risk) => `- ${risk}`)
      ].join("\n");

      const existingProposal = parseEditProposal(await readOptionalWorkspaceArtifact(tools, "work/proposed-edits.json"));
      const aggregateProposal = mergeCodingEditProposals(existingProposal, {
        summary: editProposal.summary,
        rationale: dedupeStrings(editProposal.rationale),
        risks: dedupeStrings(editProposal.risks),
        edits: proposedEdits.map((edit) => ({
          path: edit.path,
          content: edit.content,
          rationale: edit.rationale ?? "Proposed by patch author."
        }))
      });
      await tools.writeWorkspaceArtifact("tasks/current-task-card.json", `${JSON.stringify(effectiveActiveCard, null, 2)}\n`);
      await tools.writeWorkspaceArtifact(`tasks/task-cards/${activeCard.id}/implementation.md`, `${implementation}\n`);
      await tools.writeWorkspaceArtifact(
        `tasks/task-cards/${activeCard.id}/proposed-edits.json`,
        `${JSON.stringify(
          {
            summary: editProposal.summary,
            rationale: dedupeStrings(editProposal.rationale),
            risks: dedupeStrings(editProposal.risks),
            edits: proposedEdits,
            rejectedEdits
          },
          null,
          2
        )}\n`
      );
      await tools.writeWorkspaceArtifact("work/implementation.md", `${implementation}\n`);
      await tools.writeWorkspaceArtifact(
        "work/proposed-edits.json",
        `${JSON.stringify(aggregateProposal, null, 2)}\n`
      );

      return {
        status: "completed",
        artifacts: [
          "tasks/current-task-card.json",
          `tasks/task-cards/${activeCard.id}/implementation.md`,
          `tasks/task-cards/${activeCard.id}/proposed-edits.json`,
          "work/implementation.md",
          "work/proposed-edits.json",
          ...(branchImplementation ? ["work/branch-worktree.json", "work/branch-summary.md", "work/branch-diff.patch"] : [])
        ],
        summary:
          proposedEdits.length > 0
            ? isRepair
              ? "Builder applied architect repair guidance to produce concrete repo edit proposals."
              : "Patch author produced concrete repo edit proposals."
            : isRepair
              ? "Builder repair pass did not produce concrete repo edits."
              : "Patch author did not produce concrete repo edits.",
        metadata: {
          candidateFiles: candidateFiles.slice(0, 6),
          proposedEditCount: proposedEdits.length,
          taskCardId: activeCard.id,
          repairAttempt: isRepair ? currentRun.repairCount : undefined,
          repairScopeFiles: repairScopeFiles.length > 0 ? repairScopeFiles : undefined
        }
      };
    }, context);

    return {
      type: "transition",
      nextStage: "verify"
    };
  }

  private async runVerifyStage(run: RunRecord, context: StageExecutionContext = {}): Promise<StageExecutionResult> {
    const task = this.codingWorkflow.createVerifierTask(run);
    const workflowTemplate = await this.workflows.get(run.workflowTemplateId);
    const maxRepairAttempts = getRepairPolicyMaxAttempts(workflowTemplate, 1);
    const result = await this.taskExecutor.execute(run, task, async ({ run: currentRun, tools }) => {
      const activeTaskCard = await readCurrentCodingTaskCard(tools);
      const taskQueue = await readCodingTaskQueue(currentRun, this.workspace);
      const plan = await tools.readWorkspaceArtifact("plan.md");
      const implementation = await tools.readWorkspaceArtifact("work/implementation.md");
      const activeTaskCardProposalPath = activeTaskCard ? `tasks/task-cards/${activeTaskCard.id}/proposed-edits.json` : "work/proposed-edits.json";
      const hasDownstreamTaskCard = Boolean(activeTaskCard && hasRunnablePendingCodingTaskCardAfter(taskQueue, activeTaskCard.id));
      const proposedEditsPath = repoWriteProposalPathForVerification({
        requestExternalWrite: currentRun.requestExternalWrite,
        activeTaskCardProposalPath
      });
      const proposedEdits = JSON.parse(await tools.readWorkspaceArtifact(proposedEditsPath)) as {
        edits?: Array<{ path: string }>;
      };
      const proposedEditCount = Array.isArray(proposedEdits.edits) ? proposedEdits.edits.length : 0;
      const deferRunVerifierForIntermediateTask = Boolean(
        currentRun.requestExternalWrite &&
        activeTaskCard &&
        hasDownstreamTaskCard
      );
      const validateProposedPatch = currentRun.requestExternalWrite && proposedEditCount > 0;
      let taskCardVerification = validateProposedPatch || deferRunVerifierForIntermediateTask
        ? undefined
        : await runTaskCardVerifierCommands(tools, currentRun, activeTaskCard);
      let commandResult: VerifierResult = taskCardVerification?.commandResult ??
        (deferRunVerifierForIntermediateTask
          ? {
              status: "passed",
              code: 0,
              output: "Run-level verifier deferred until downstream task cards have produced the requested repo-write patch."
            }
          : {
              status: "passed",
              code: 0,
              output: "Configured verifier is deferred to disposable proposed-patch validation before repo-write approval."
            });
      if (deferRunVerifierForIntermediateTask) {
        taskCardVerification = {
          commandResult,
          report: {
            taskCardId: activeTaskCard?.id,
            source: "task-card",
            status: "passed",
            commands: [
              {
                label: "Defer run-level verifier",
                command: currentRun.verifierCommand,
                status: "passed",
                code: 0,
                output: commandResult.output
              }
            ]
          }
        };
      }

      const candidateFiles = extractBulletItems(implementation, "## Changed File Summary");
      const repoWriteCandidateFiles = proposedEditsPath === "work/proposed-edits.json" && Array.isArray(proposedEdits.edits)
        ? proposedEdits.edits.map((edit) => String(edit.path ?? "").trim()).filter(Boolean)
        : candidateFiles;
      const repoWriteBundle = await buildRepoWriteBundle(currentRun, this.workspace, {
        candidateFiles: repoWriteCandidateFiles,
        verifierStatus: commandResult.status,
        verifierCode: commandResult.code,
        proposedEditsPath
      });
      const fileChanges = fileChangesFromRepoWriteBundle(repoWriteBundle, "proposed");
      const taskCardScopeCheck = await readTaskCardFilesAllowedCheck(tools, currentRun.repoPath, {
        advisory: currentRun.requestExternalWrite
      });
      await tools.writeWorkspaceArtifact("work/proposed-diff.patch", `${repoWriteBundle.unifiedDiff || "(no diff output)"}\n`);
      await tools.writeWorkspaceArtifact("work/repo-write-bundle.json", `${JSON.stringify(repoWriteBundle, null, 2)}\n`);
      await tools.writeWorkspaceArtifact(
        "evals/repo-write-scope.json",
        `${JSON.stringify({ checks: repoWriteBundle.checks, scopeMetadata: repoWriteBundle.scopeMetadata, bundleHash: repoWriteBundle.bundleHash }, null, 2)}\n`
      );
      const repoWriteValidation =
        validateProposedPatch
          ? await validateRepoWriteBundleOnDisposableCopy(currentRun, this.workspace, this.verifier, {
              signal: context.signal,
              proposedEditsPath
            })
          : undefined;
      if (repoWriteValidation) {
        commandResult = {
          status: repoWriteValidation.status,
          code: repoWriteValidation.status === "passed" ? 0 : 1,
          output: renderRepoWriteValidationVerifierOutput(currentRun, repoWriteValidation)
        };
        taskCardVerification = {
          commandResult,
          report: {
            taskCardId: activeTaskCard?.id,
            source: proposedEditsPath === "work/proposed-edits.json" ? "run" : activeTaskCard && activeTaskCard.verification.length > 0 ? "task-card" : "run",
            status: repoWriteValidation.status,
            commands: repoWriteValidation.commands.map((command) => ({
              ...command,
              status: command.status === "passed" ? "passed" : "failed"
            }))
          }
        };
      }
      await tools.writeWorkspaceArtifact("evals/verifier.txt", `${commandResult.output || "(no verifier output)\n"}`);
      if (activeTaskCard && taskCardVerification) {
        await tools.writeWorkspaceArtifact(`tasks/task-cards/${activeTaskCard.id}/verifier.txt`, `${commandResult.output || "(no verifier output)\n"}`);
        await tools.writeWorkspaceArtifact(
          `tasks/task-cards/${activeTaskCard.id}/verification.json`,
          `${JSON.stringify(taskCardVerification.report, null, 2)}\n`
        );
      }
      if (repoWriteValidation) {
        await tools.writeWorkspaceArtifact("evals/repo-write-validation.json", `${JSON.stringify(repoWriteValidation, null, 2)}\n`);
      }
      const checks = [
        {
          name: "verifier-command-passed",
          passed: commandResult.status === "passed",
          detail: commandResult.code === null ? "command error" : `exit code ${commandResult.code}`
        },
        {
          name: "plan-has-steps",
          passed: plan.includes("## Steps"),
          detail: "plan.md should contain an execution steps section."
        },
        {
          name: "plan-has-assumptions",
          passed: plan.includes("## Assumptions"),
          detail: "plan.md should document explicit assumptions."
        },
        {
          name: "plan-has-unknowns",
          passed: plan.includes("## Unknowns"),
          detail: "plan.md should identify unknowns before implementation."
        },
        {
          name: "plan-has-failure-modes",
          passed: plan.includes("## Failure Modes"),
          detail: "plan.md should include likely failure modes."
        },
        {
          name: "plan-has-required-tests",
          passed: plan.includes("## Required Tests"),
          detail: "plan.md should include required tests."
        },
        {
          name: "plan-has-verification-warnings",
          passed: plan.includes("## Do Not Trust Without Verifying"),
          detail: "plan.md should expose what must be independently verified."
        },
        {
          name: "implementation-has-context",
          passed: implementation.includes("## Context"),
          detail: "work/implementation.md should capture repo context."
        },
        {
          name: "implementation-has-bounded-plan",
          passed: implementation.includes("## Bounded Change Plan"),
          detail: "work/implementation.md should describe bounded implementation scope."
        },
        {
          name: "implementation-has-candidate-files",
          passed: candidateFiles.length >= 1,
          detail: "Changed File Summary should identify at least one candidate file."
        },
        {
          name: "implementation-has-edit-proposal",
          passed: Array.isArray(proposedEdits.edits),
          detail: "work/proposed-edits.json should exist and contain an edits array."
        },
        {
          name: "implementation-has-concrete-repo-edits",
          passed: !currentRun.requestExternalWrite || proposedEditCount > 0 || deferRunVerifierForIntermediateTask,
          detail:
            proposedEditCount > 0
              ? `${proposedEditCount} repo edit proposal(s) were prepared.`
              : deferRunVerifierForIntermediateTask
                ? "Intermediate task card produced coordination artifacts; repo-write verification is deferred to a downstream task card."
                : "Approval-gated coding runs must prepare at least one concrete repo edit before review."
        },
        taskCardScopeCheck,
        ...(deferRunVerifierForIntermediateTask
          ? [
              {
                name: "intermediate-task-card-verifier-deferred",
                passed: true,
                detail: "A downstream pending task card remains, so the run-level verifier will execute after that card produces the patch proposal."
              }
            ]
          : []),
        ...(repoWriteValidation
          ? [
              {
                name: "repo-write-disposable-copy-validation-passed",
                passed: repoWriteValidation.status === "passed",
                detail:
                  repoWriteValidation.status === "passed"
                    ? `Validated proposed patch with ${repoWriteValidation.commands.length} command(s) in a disposable repo copy.`
                    : repoWriteValidation.checks
                        .filter((check) => !check.passed)
                        .map((check) => check.detail)
                        .join("; ")
              }
            ]
          : []),
        ...(deferRunVerifierForIntermediateTask ? [] : repoWriteBundle.checks)
      ];

      const findings = checks.filter((check) => !check.passed).map((check) => `${check.name}: ${check.detail}`);
      await tools.writeWorkspaceArtifact(
        "evals/coding-verification.json",
        `${JSON.stringify({ checks, commandResult, commandResults: taskCardVerification?.report.commands ?? [], taskCardVerification: taskCardVerification?.report, repoWriteBundleHash: repoWriteBundle.bundleHash, repoWriteValidation }, null, 2)}\n`
      );

      const artifacts = ["evals/verifier.txt", "evals/coding-verification.json", "evals/repo-write-scope.json"];
      if (activeTaskCard) {
        artifacts.push(`tasks/task-cards/${activeTaskCard.id}/verifier.txt`, `tasks/task-cards/${activeTaskCard.id}/verification.json`);
      }
      if (repoWriteValidation) {
        artifacts.push("evals/repo-write-validation.json");
      }

      return {
        status: checks.every((check) => check.passed) ? "completed" : "failed",
        artifacts,
        summary:
          checks.every((check) => check.passed)
            ? "Verifier command and artifact-quality checks passed."
            : "Verifier command or artifact-quality checks failed.",
        findings,
        metadata: {
          commandCode: commandResult.code,
          commandStatus: commandResult.status,
          fileChanges,
          checks
        }
      };
    }, context);

    const evaluation = createEvaluationFromTask(run, task, "deterministic-command-and-artifact-review", result);
    this.database.createEvaluation(evaluation);
    this.trace.record(
      run.id,
      result.status === "completed" ? TRACE_EVENT.verifierPassed : TRACE_EVENT.verifierFailed,
      "verifier",
      {
        evaluatorType: evaluation.evaluatorType,
        findings: evaluation.findings
      },
      task.id
    );

    if (result.status === "completed") {
      const taskQueue = await readCodingTaskQueue(run, this.workspace);
      const activeCardId = taskQueue.activeTaskId ?? taskQueue.cards.find((card) => card.status === "in_progress")?.id;
      if (activeCardId) {
        const nextQueue = markCodingTaskCard(taskQueue, activeCardId, "passed", undefined);
        await writeCodingTaskQueue(run, this.workspace, nextQueue);
        if (nextQueue.cards.some((card) => card.status === "pending" && codingTaskCardDependenciesPassed(nextQueue, card))) {
          return {
            type: "transition",
            nextStage: "execute",
            payload: {
              trigger: "coding-task-card-passed",
              completedTaskCardId: activeCardId
            }
          };
        }
      }
      return {
        type: "transition",
        nextStage: "review"
      };
    }

    const commandCode = Number(task.output?.commandCode ?? -1);
    if (task.output?.commandCode === null) {
      return {
        type: "retry-job",
        reason: "verifier-command-error",
        delayMs: 100,
        payload: {
          stage: "verify"
        }
      };
    }

    if (commandCode !== 0 || run.repairCount < maxRepairAttempts) {
      if (run.repairCount < maxRepairAttempts) {
        const taskQueue = await readCodingTaskQueue(run, this.workspace);
        const activeCardId = taskQueue.activeTaskId ?? taskQueue.cards.find((card) => card.status === "in_progress")?.id;
        if (activeCardId) {
          await writeCodingTaskQueue(run, this.workspace, markCodingTaskCard(taskQueue, activeCardId, "escalated", activeCardId));
        }
        run.repairCount += 1;
        run.updatedAt = nowIso();
        this.database.updateRun(run);
        this.trace.record(run.id, TRACE_EVENT.jobRequeued, "stage-worker", {
          stage: "repair",
          reason: "verifier-failed"
        });
        return {
          type: "transition",
          nextStage: "repair",
          payload: {
            trigger: "verifier-failed"
          }
        };
      }
    }

    const taskQueue = await readCodingTaskQueue(run, this.workspace);
    const activeCardId = taskQueue.activeTaskId ?? taskQueue.cards.find((card) => card.status === "in_progress" || card.status === "escalated")?.id;
    if (activeCardId) {
      await writeCodingTaskQueue(run, this.workspace, markCodingTaskCard(taskQueue, activeCardId, "failed", undefined));
    }
    return {
      type: "fail-run",
      reason: "verifier-failed-after-repair",
      payload: {
        findings: evaluation.findings
      }
    };
  }

  private async runRepairStage(run: RunRecord, context: StageExecutionContext = {}): Promise<StageExecutionResult> {
    const workflowTemplate = await this.workflows.get(run.workflowTemplateId);
    const task = this.codingWorkflow.createArchitectTask(run, workflowTemplate);

    await this.taskExecutor.execute(run, task, async ({ run: currentRun, tools, model }) => {
      const latestEvaluation = this.database.listEvaluations(currentRun.id).slice(-1)[0];
      const verifierOutput = await readOptionalWorkspaceArtifact(tools, "evals/verifier.txt");
      const implementation = await readOptionalWorkspaceArtifact(tools, "work/implementation.md");
      const proposedEdits = await readOptionalWorkspaceArtifact(tools, "work/proposed-edits.json");
      const codingVerification = await readOptionalWorkspaceArtifact(tools, "evals/coding-verification.json");
      const repoWriteValidation = await readOptionalWorkspaceArtifact(tools, "evals/repo-write-validation.json");
      const repairPayload = await model.generateJson<ArchitectRepairPayload>({
        promptKind: "coding-architect-repair",
        promptProfile: "critic",
        systemPrompt: [
          "You are the Architect specialist in an Aegis coding workflow.",
          "The coordinator owns control flow. You diagnose a failed builder attempt and write corrected guidance for the next builder pass.",
          "Do not perform repository edits yourself.",
          "Return strict JSON with keys: summary, failureAnalysis, correctedInstructions, builderWarnings, verificationFocus.",
          "Each array must contain concise, actionable strings."
        ].join(" "),
        responseRules: [
          "Tie every instruction to observed verifier or artifact evidence.",
          "Prefer small corrections over broad rewrites.",
          "Call out any failed assumption the builder should not repeat.",
          "Include the verifier checks the coordinator should use after the builder retries."
        ],
        userPrompt: [
          `Goal:\n${currentRun.goal}`,
          "",
          `Repair attempt: ${currentRun.repairCount}`,
          "",
          "Persisted verifier findings:",
          ...(latestEvaluation?.findings ?? ["No persisted findings were available."]).map((finding) => `- ${finding}`),
          "",
          "Verifier output excerpt:",
          verifierOutput.split("\n").slice(0, 40).join("\n"),
          "",
          "Coding verification JSON excerpt:",
          codingVerification.slice(0, 12000) || "(missing)",
          "",
          "Repo-write validation JSON excerpt:",
          repoWriteValidation.slice(0, 12000) || "(missing)",
          "",
          "Prior implementation excerpt:",
          implementation.slice(0, 12000) || "(missing)",
          "",
          "Prior proposed edits excerpt:",
          proposedEdits.slice(0, 12000) || "(missing)"
        ].join("\n"),
        fallback: () => buildDeterministicArchitectRepair(currentRun, latestEvaluation, verifierOutput)
      });
      const normalizedRepairPayload = normalizeArchitectRepairPayload(repairPayload);
      const repair = [
        "# Architect Repair Guidance",
        "",
        `Repair attempt: ${currentRun.repairCount}`,
        "",
        "## Summary",
        normalizedRepairPayload.summary || "Architect diagnosed verifier failure from persisted findings.",
        "",
        "## Failure Signals",
        ...normalizedRepairPayload.failureAnalysis.map((finding) => `- ${finding}`),
        "",
        "## Verifier Output Excerpt",
        verifierOutput.split("\n").slice(0, 10).join("\n"),
        "",
        "## Corrected Builder Instructions",
        ...normalizedRepairPayload.correctedInstructions.map((instruction) => `- ${instruction}`),
        "",
        "## Builder Warnings",
        ...normalizedRepairPayload.builderWarnings.map((warning) => `- ${warning}`),
        "",
        "## Verification Focus",
        ...normalizedRepairPayload.verificationFocus.map((focus) => `- ${focus}`)
      ].join("\n");

      await tools.writeWorkspaceArtifact("work/architect-diagnosis.md", `${repair}\n`);
      await tools.writeWorkspaceArtifact("work/architect-guidance.json", `${JSON.stringify(normalizedRepairPayload, null, 2)}\n`);
      await tools.writeWorkspaceArtifact("work/repair.md", `${repair}\n`);
      return {
        status: "completed",
        artifacts: ["work/architect-diagnosis.md", "work/architect-guidance.json", "work/repair.md"],
        summary: "Architect produced corrected guidance for the next builder pass.",
        findings: latestEvaluation?.findings ?? []
      };
    }, context);

    return {
      type: "transition",
      nextStage: "execute",
      payload: {
        trigger: "architect-guidance-complete",
        repairAttempt: run.repairCount
      }
    };
  }

  private async runReviewStage(run: RunRecord, context: StageExecutionContext = {}): Promise<StageExecutionResult> {
    await this.refreshAggregateRepoWriteArtifacts(run, context);
    const workflowTemplate = await this.workflows.get(run.workflowTemplateId);
    const task = this.codingWorkflow.createReviewerTask(run, workflowTemplate);

    await this.taskExecutor.execute(run, task, async ({ run: currentRun, tools }) => {
      const artifacts = await tools.listWorkspaceArtifacts();
      const evaluation = this.database.listEvaluations(currentRun.id).slice(-1)[0];
      const implementation = await tools.readWorkspaceArtifact("work/implementation.md");
      const proposedEdits = JSON.parse(await tools.readWorkspaceArtifact("work/proposed-edits.json")) as {
        edits?: Array<{ path: string }>;
      };
      const repoWriteBundle = JSON.parse(await tools.readWorkspaceArtifact("work/repo-write-bundle.json")) as RepoWriteBundle;
      const candidateFiles = extractBulletItems(implementation, "## Changed File Summary");

      const content = [
        "# Review",
        "",
        `Verifier status: ${evaluation?.status ?? "unknown"}`,
        "",
        "## Candidate Files",
        ...candidateFiles.map((file) => `- ${file}`),
        "",
        "## Artifacts",
        ...artifacts.map((artifact) => `- ${artifact}`),
        "",
        "## Risks",
        currentRun.requestExternalWrite
          ? "- External write was requested and must remain behind an approval checkpoint before any repo mutation."
          : "- No external write requested in this run, so proposed repo edits remain unapplied.",
        "- Repository mutations are intentionally deferred in this local executor."
        ,
        "",
        "## Proposed Repo Edits",
        `- ${proposedEdits.edits?.length ?? 0} edit(s) prepared for potential application after approval.`,
        `- Patch bundle: ${repoWriteBundle.bundleHash}`
      ].join("\n");

      await tools.writeWorkspaceArtifact("reviews/review.md", `${content}\n`);
      return {
        status: "completed",
        artifacts: ["reviews/review.md"],
        summary: "Reviewer summarized artifacts, candidate files, and operational risks.",
        metadata: {
          candidateFiles
        }
      };
    }, context);

    if (!run.requestExternalWrite) {
      return {
        type: "transition",
        nextStage: "finalize"
      };
    }

    const existingApproval = this.database.listApprovals(run.id).find((approval) => approval.status === "pending");

    if (existingApproval) {
      return {
        type: "blocked",
        runStatus: "waiting_for_approval",
        reason: "approval-pending",
        payload: {
          approvalId: existingApproval.id
        }
      };
    }

    const repoWriteBundle = JSON.parse(await this.workspace.readArtifact(run, "work/repo-write-bundle.json")) as RepoWriteBundle;
    if (repoWriteBundle.totals.fileCount <= 0) {
      this.trace.record(run.id, TRACE_EVENT.verifierFailed, "reviewer", {
        evaluatorType: "repo-write-bundle-review",
        findings: ["No repository edits were prepared; refusing to request repo-write approval for an empty patch bundle."]
      });
      return {
        type: "fail-run",
        reason: "repo-write-bundle-empty",
        payload: {
          findings: ["No repository edits were prepared; rerun after the patch author receives the correct editable files."]
        }
      };
    }
    const decision = this.policy.evaluate("repo-write", {
      target: run.repoPath,
      summary: "apply prepared repo edits"
    });
    this.trace.record(run.id, TRACE_EVENT.policyEvaluated, "policy", this.policy.toAuditPayload(decision, {
      target: run.repoPath,
      summary: "apply prepared repo edits",
      workflowTemplateId: run.workflowTemplateId
    }));

    if (!decision.allowed) {
      this.trace.record(run.id, TRACE_EVENT.policyDenied, "policy", this.policy.toAuditPayload(decision, {
        target: run.repoPath,
        workflowTemplateId: run.workflowTemplateId
      }));
      return {
        type: "fail-run",
        reason: decision.reason
      };
    }

    await writePatchInspection({
      run,
      workspace: this.workspace,
      trace: this.trace,
      repoWriteBundle
    });

    const approval = this.policy.createApprovalCheckpoint({
      run,
      decision,
      evidence: {
        evidenceKind: "repo-write-patch-bundle",
        evidenceVersion: "1.0",
        requestedArtifact: "reviews/review.md",
        patchBundleArtifact: "work/repo-write-bundle.json",
        patchArtifact: "work/proposed-diff.patch",
        scopeReportArtifact: "evals/repo-write-scope.json",
        validationArtifact: "evals/repo-write-validation.json",
        inspectionArtifact: PATCH_INSPECTION_ARTIFACT,
        patchBundleHash: repoWriteBundle.bundleHash,
        scopeMetadata: repoWriteBundle.scopeMetadata,
        riskLabels: repoWriteBundle.scopeMetadata.riskLabels,
        fileCount: repoWriteBundle.totals.fileCount,
        contentBytes: repoWriteBundle.totals.contentBytes,
        files: repoWriteBundle.files.map((file) => ({
          path: file.path,
          beforeSha256: file.beforeSha256,
          afterSha256: file.afterSha256,
          operation: file.operation
        })),
        scope: "apply prepared repo edits after review"
      }
    });

    const autoApproval = await this.autoApprovedTrustedRepoWrite(run, repoWriteBundle, approval);
    if (autoApproval) {
      this.database.createApproval(autoApproval);
      this.trace.record(run.id, TRACE_EVENT.approvalApproved, "coordinator", {
        approvalId: autoApproval.id,
        actionType: autoApproval.actionType,
        actionClass: autoApproval.actionClass,
        riskLevel: autoApproval.riskLevel,
        actorType: "coordinator",
        reviewedEvidence: true,
        reviewedHashes: true,
        reviewedPolicyClass: true,
        reviewerNote: autoApproval.reviewerDecision
      });
      return {
        type: "transition",
        nextStage: "finalize",
        payload: {
          approvalId: autoApproval.id,
          autoApproved: true
        }
      };
    }

    this.database.createApproval(approval);
    this.trace.record(run.id, TRACE_EVENT.approvalRequested, "policy", {
      approvalId: approval.id,
      actionType: approval.actionType,
      actionClass: approval.actionClass,
      riskLevel: approval.riskLevel,
      policy: this.policy.toAuditPayload(decision)
    });

    return {
      type: "blocked",
      runStatus: "waiting_for_approval",
      reason: "approval-requested",
      payload: {
        approvalId: approval.id
      }
    };
  }

  private async refreshAggregateRepoWriteArtifacts(run: RunRecord, context: StageExecutionContext = {}): Promise<RepoWriteBundle> {
    const proposedEdits = await readProposedEdits(run, this.workspace);
    const repoWriteBundle = await buildRepoWriteBundle(run, this.workspace, {
      candidateFiles: proposedEdits.map((edit) => edit.path),
      verifierStatus: "passed",
      verifierCode: 0
    });
    await this.workspace.writeArtifact(run, "work/proposed-diff.patch", `${repoWriteBundle.unifiedDiff || "(no diff output)"}\n`);
    this.trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "work/proposed-diff.patch" });
    await this.workspace.writeArtifact(run, "work/repo-write-bundle.json", `${JSON.stringify(repoWriteBundle, null, 2)}\n`);
    this.trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "work/repo-write-bundle.json" });
    await this.workspace.writeArtifact(
      run,
      "evals/repo-write-scope.json",
      `${JSON.stringify({ checks: repoWriteBundle.checks, scopeMetadata: repoWriteBundle.scopeMetadata, bundleHash: repoWriteBundle.bundleHash }, null, 2)}\n`
    );
    this.trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "evals/repo-write-scope.json" });

    if (run.requestExternalWrite && proposedEdits.length > 0) {
      const repoWriteValidation = await validateRepoWriteBundleOnDisposableCopy(run, this.workspace, this.verifier, {
        signal: context.signal
      });
      await this.workspace.writeArtifact(run, "evals/repo-write-validation.json", `${JSON.stringify(repoWriteValidation, null, 2)}\n`);
      this.trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "evals/repo-write-validation.json" });
    }

    return repoWriteBundle;
  }

  private async autoApprovedTrustedRepoWrite(
    run: RunRecord,
    repoWriteBundle: RepoWriteBundle,
    approval: ApprovalCheckpoint
  ): Promise<ApprovalCheckpoint | undefined> {
    const trusted = await readJsonWorkspaceArtifact<TrustedRepoWritePolicyArtifact>(run, this.workspace, "policy/trusted-repo-write.json");
    const metadata = trusted?.metadata;
    const trust = isRecord(metadata?.trustedRepoWrite) ? metadata.trustedRepoWrite : {};
    const coordinatorInspection = await readPatchInspection(run, this.workspace);
    const maxFiles = numberFromUnknown(trust.maxFiles) ?? 5;
    const maxContentBytes = numberFromUnknown(trust.maxContentBytes) ?? 50_000;
    const projectPath = typeof trust.projectPath === "string" ? trust.projectPath : "";
    const autoApplyAllowed =
      trusted?.autoApplyRepoWrite === true &&
      trust.autoApplyRepoWrite === true &&
      trust.senderTrusted === true &&
      trust.projectTrusted === true &&
      projectPath.length > 0 &&
      path.resolve(projectPath) === path.resolve(run.repoPath) &&
      repoWriteBundle.totals.fileCount > 0 &&
      repoWriteBundle.totals.fileCount <= maxFiles &&
      repoWriteBundle.totals.contentBytes <= maxContentBytes &&
      repoWriteBundle.checks.every((check) => check.passed) &&
      coordinatorInspection &&
      coordinatorInspection.status !== "failed";
    if (!autoApplyAllowed) {
      return undefined;
    }
    return {
      ...approval,
      status: "approved",
      reviewerDecision: [
        "approved: actor=coordinator",
        "trustedSender=true",
        "trustedProject=true",
        `coordinatorInspection=${coordinatorInspection.status}`,
        `sender=${String(trust.senderEmail ?? "")}`,
        `projectPath=${run.repoPath}`,
        `fileCount=${repoWriteBundle.totals.fileCount}`,
        `contentBytes=${repoWriteBundle.totals.contentBytes}`
      ].join(" "),
      timestamps: {
        ...approval.timestamps,
        decidedAt: nowIso(),
        decidedBy: "coordinator"
      }
    };
  }

  private async runFinalizeStage(run: RunRecord): Promise<StageExecutionResult> {
    const proposedEdits = await readProposedEdits(run, this.workspace);

    if (run.requestExternalWrite && proposedEdits.length > 0) {
      const currentBundle = await buildRepoWriteBundle(run, this.workspace, {
        candidateFiles: proposedEdits.map((edit) => edit.path),
        verifierStatus: "passed",
        verifierCode: 0
      });
      const approvedRepoWrite = this.database
        .listApprovals(run.id)
        .find(
          (approval) =>
            approval.status === "approved" &&
            approval.actionType === "repo-write" &&
            isRepoWritePatchBundleEvidence(approval.evidence) &&
            approval.evidence.patchBundleHash === currentBundle.bundleHash
        );
      if (!approvedRepoWrite) {
        const approvedBundleHashes = this.database
          .listApprovals(run.id)
          .flatMap((approval) =>
            approval.status === "approved" && approval.actionType === "repo-write" && isRepoWritePatchBundleEvidence(approval.evidence)
              ? [approval.evidence.patchBundleHash]
              : []
          );
        await this.workspace.writeArtifact(
          run,
          "evals/repo-write-finalize.json",
          `${JSON.stringify(
            {
              checks: [
                {
                  name: "approved-patch-bundle-hash-matches",
                  passed: false,
                  detail: `No approved repo-write checkpoint matched current bundle ${currentBundle.bundleHash}.`
                }
              ],
              approvedBundleHashes,
              currentBundleHash: currentBundle.bundleHash
            },
            null,
            2
          )}\n`
        );
        this.trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "evals/repo-write-finalize.json" });
        return {
          type: "fail-run",
          reason: "approved-repo-write-bundle-mismatch",
          payload: {
            checks: [
              {
                name: "approved-patch-bundle-hash-matches",
                passed: false,
                detail: `No approved repo-write checkpoint matched current bundle ${currentBundle.bundleHash}.`
              }
            ]
          }
        };
      }
      const approvedEvidence = isRepoWritePatchBundleEvidence(approvedRepoWrite.evidence)
        ? approvedRepoWrite.evidence
        : undefined;
      const approvedBundleHash = String(approvedEvidence?.patchBundleHash ?? "");
      const hashMatches = approvedBundleHash.length > 0 && currentBundle.bundleHash === approvedBundleHash;
      const beforeHashesMatch = currentBundle.files.every((file) => {
        const approvedFile = approvedEvidence?.files.find((candidate) => candidate.path === file.path);
        return approvedFile?.beforeSha256 === file.beforeSha256;
      });
      const finalizeChecks = [
        {
          name: "approved-patch-bundle-hash-matches",
          passed: hashMatches,
          detail: `approved=${approvedBundleHash || "missing"} current=${currentBundle.bundleHash}`
        },
        {
          name: "approved-file-before-hashes-match",
          passed: beforeHashesMatch,
          detail: "Current repo file hashes must match the hashes approved for mutation."
        }
      ];

      await this.workspace.writeArtifact(
        run,
        "evals/repo-write-finalize.json",
        `${JSON.stringify({ checks: finalizeChecks, approvedBundleHash, currentBundleHash: currentBundle.bundleHash }, null, 2)}\n`
      );
      this.trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "evals/repo-write-finalize.json" });

      if (!hashMatches || !beforeHashesMatch) {
        return {
          type: "fail-run",
          reason: "approved-repo-write-bundle-mismatch",
          payload: {
            checks: finalizeChecks
          }
        };
      }

      for (const edit of proposedEdits) {
        const targetPath = resolveWithin(run.repoPath, edit.path);
        await fs.mkdir(path.dirname(targetPath), { recursive: true });
        await fs.writeFile(targetPath, editContentBuffer(edit));
      }

      const diff = await captureRepoDiff(run.repoPath, proposedEdits.map((edit) => edit.path));
      await this.workspace.writeArtifact(run, "work/applied-diff.patch", `${diff}\n`);
      this.trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "work/applied-diff.patch" });
      await this.workspace.writeArtifact(
        run,
        "work/repo-write-applied.json",
        `${JSON.stringify(
          {
            approvalId: approvedRepoWrite.id,
            patchBundleHash: approvedBundleHash,
            appliedAt: nowIso(),
            files: proposedEdits.map((edit) => edit.path)
          },
          null,
          2
        )}\n`
      );
      this.trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "work/repo-write-applied.json" });
    }

    const completedQueue = markAllCodingTaskCardsComplete(await readCodingTaskQueue(run, this.workspace));
    await writeCodingTaskQueue(run, this.workspace, completedQueue);
    const artifactsBeforeLedger = await this.workspace.listArtifacts(run);
    const latestEvaluation = this.database.listEvaluations(run.id).slice(-1)[0];
    const summary = await this.codingWorkflow.buildFinalSummary(run, this.workspace, artifactsBeforeLedger, latestEvaluation?.findings ?? []);
    await this.workspace.writeArtifact(run, this.codingWorkflow.finalSummaryPath(), `${summary}\n`);
    this.trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "final/summary.md" });
    const ledger = await buildCodingTaskLedger(run, this.workspace, this.database, completedQueue, this.codingWorkflow.finalSummaryPath());
    await this.workspace.writeArtifact(run, "tasks/task-ledger.json", `${JSON.stringify(ledger, null, 2)}\n`);
    this.trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "tasks/task-ledger.json" });

    return {
      type: "complete-run",
      payload: {
        artifactCount: artifactsBeforeLedger.length + 2
      }
    };
  }
}

export function markInterruptedCodingImplementerTasks(
  database: HarnessDatabase,
  trace: TraceStore,
  run: RunRecord,
  activeCard: Pick<CodingTaskCard, "id">,
  isRepair: boolean
): number {
  const interrupted: TaskContract[] = database.listTasks(run.id).filter((task) => {
    if (task.role !== "implementer" || (task.status !== "running" && task.status !== "pending")) {
      return false;
    }
    if (Boolean(task.inputs.repair) !== isRepair) {
      return false;
    }
    const taskCardId = typeof task.inputs.taskCardId === "string" ? task.inputs.taskCardId : "";
    return taskCardId ? taskCardId === activeCard.id : true;
  });
  const timestamp = nowIso();
  const summary = `Interrupted Patch Author attempt for task card ${activeCard.id}; starting a replacement.`;

  for (const task of interrupted) {
    task.status = "failed";
    task.output = {
      summary,
      artifacts: [],
      findings: [],
      modelCalls: [],
      toolUses: [],
      taskCardId: activeCard.id,
      interruptedByRecovery: true,
      recoveryReason: "execute-job-reclaimed"
    };
    task.updatedAt = timestamp;
    database.updateTask(task);
    trace.record(run.id, TRACE_EVENT.taskFailed, task.role, task.output, task.id);

    const session = database.getTaskSessionByTaskId(task.id);
    if (session && session.status !== "completed" && session.status !== "canceled") {
      session.status = "canceled";
      session.summary = summary;
      session.updatedAt = timestamp;
      database.updateTaskSession(session);
      trace.record(run.id, TRACE_EVENT.taskSessionStopped, "stage-worker", {
        taskSessionId: session.id,
        taskId: task.id,
        reason: "execute-job-reclaimed",
        taskCardId: activeCard.id
      }, task.id);
    }
  }

  return interrupted.length;
}

async function buildCodingTaskLedger(
  run: RunRecord,
  workspace: WorkspaceManager,
  database: HarnessDatabase,
  taskQueue: CodingTaskQueue,
  summaryArtifact: string
): Promise<CodingTaskLedger> {
  const artifacts = await workspace.listArtifacts(run);
  const approvals = database.listApprovals(run.id);
  const evaluations = database.listEvaluations(run.id);
  const appliedRecord = await readJsonWorkspaceArtifact<{
    approvalId?: unknown;
    patchBundleHash?: unknown;
    appliedAt?: unknown;
    files?: unknown;
  }>(run, workspace, "work/repo-write-applied.json");
  const appliedFiles = Array.isArray(appliedRecord?.files)
    ? appliedRecord.files.filter((file): file is string => typeof file === "string" && file.length > 0)
    : [];
  return {
    version: "1.0",
    runId: run.id,
    generatedAt: nowIso(),
    status: "completed",
    taskCards: taskQueue.cards.map((card) => ({
      id: card.id,
      title: card.title,
      status: card.status,
      dependencies: card.dependencies,
      filesAllowed: card.filesAllowed,
      definitionOfDone: card.definitionOfDone,
      verification: card.verification,
      artifacts: artifacts.filter((artifactPath) => artifactPath.startsWith(`tasks/task-cards/${card.id}/`))
    })),
    approvals: approvals.map((approval) => ({
      id: approval.id,
      actionType: approval.actionType,
      status: approval.status,
      patchBundleHash: isRepoWritePatchBundleEvidence(approval.evidence) ? approval.evidence.patchBundleHash : undefined,
      fileCount: isRepoWritePatchBundleEvidence(approval.evidence) ? approval.evidence.fileCount : undefined
    })),
    evaluations: evaluations.map((evaluation) => ({
      id: evaluation.id,
      evaluatorType: evaluation.evaluatorType,
      status: evaluation.status,
      findingCount: evaluation.findings.length,
      artifacts: evaluation.artifacts
    })),
    repoWrite: {
      requested: run.requestExternalWrite,
      applied: appliedFiles.length > 0,
      approvalId: typeof appliedRecord?.approvalId === "string" ? appliedRecord.approvalId : undefined,
      patchBundleHash: typeof appliedRecord?.patchBundleHash === "string" ? appliedRecord.patchBundleHash : undefined,
      appliedAt: typeof appliedRecord?.appliedAt === "string" ? appliedRecord.appliedAt : undefined,
      files: appliedFiles,
      appliedDiffArtifact: artifacts.includes("work/applied-diff.patch") ? "work/applied-diff.patch" : undefined,
      appliedRecordArtifact: artifacts.includes("work/repo-write-applied.json") ? "work/repo-write-applied.json" : undefined
    },
    summaryArtifact
  };
}

function buildDeterministicCodingPlan(goal: string, repoSignals: string[], candidateFiles: string[]): CodingPlanPayload {
  return {
    repoFindings: repoSignals,
    candidateFiles: candidateFiles.slice(0, 8),
    planSteps: [
      "Inspect the runtime and workflow modules most relevant to the goal.",
      "Produce concrete patch-author artifacts inside the run workspace.",
      "Run the configured deterministic verifier command plus artifact checks.",
      "Request approval before any external write."
    ],
    assumptions: [
      `The current repository already contains the core runtime paths needed for ${goal}.`,
      "Concrete patch-author artifacts are required before repo-write approval can be recorded."
    ],
    unknowns: [
      "Whether the target change requires schema updates beyond the currently visible workflow contracts.",
      "Whether any hidden coupling exists between the orchestrator and workflow-specific modules."
    ],
    failureModes: [
      "The plan could overfit to visible files and miss implicit runtime dependencies.",
      "Verification fails if patch-author artifacts do not include concrete repo edits when writes were requested."
    ],
    requiredTests: [
      "Run the configured deterministic verifier command.",
      "Check that the implementation artifact captures concrete candidate files and bounded scope."
    ],
    doNotTrustWithoutVerifying: [
      "Do not trust assumptions about file ownership or module boundaries without reading the referenced files directly.",
      "Do not trust implementation feasibility until verifier output and affected-file context agree."
    ]
  };
}

function normalizeCodingPlanPayload(
  payload: unknown,
  goal: string,
  repoSignals: string[],
  candidateFiles: string[]
): CodingPlanPayload {
  const fallback = buildDeterministicCodingPlan(goal, repoSignals, candidateFiles);
  const record = typeof payload === "object" && payload !== null ? payload as Record<string, unknown> : {};
  return {
    repoFindings: nonEmptyStringArray(record.repoFindings, fallback.repoFindings),
    candidateFiles: nonEmptyStringArray(record.candidateFiles, fallback.candidateFiles),
    planSteps: nonEmptyStringArray(record.planSteps, fallback.planSteps),
    assumptions: nonEmptyStringArray(record.assumptions, fallback.assumptions),
    unknowns: nonEmptyStringArray(record.unknowns, fallback.unknowns),
    failureModes: nonEmptyStringArray(record.failureModes, fallback.failureModes),
    requiredTests: nonEmptyStringArray(record.requiredTests, fallback.requiredTests),
    doNotTrustWithoutVerifying: nonEmptyStringArray(record.doNotTrustWithoutVerifying, fallback.doNotTrustWithoutVerifying),
    taskCards: Array.isArray(record.taskCards) ? record.taskCards : fallback.taskCards
  };
}

function nonEmptyStringArray(value: unknown, fallback: string[]): string[] {
  const values = stringArray(value).map((item) => item.trim()).filter(Boolean);
  return values.length > 0 ? values : fallback;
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

function normalizeTaskCardFilesAllowed(values: string[], repoPath?: string): string[] {
  const repoRoot = repoPath ? path.resolve(repoPath).replace(/\\/g, "/").replace(/\/+$/, "") : "";
  return dedupeStrings(values.map((value) => normalizeTaskCardAllowedPath(value, repoRoot)));
}

function normalizeTaskCardAllowedPath(value: string, repoRoot: string): string {
  const raw = value.trim();
  if (!raw) {
    return "";
  }
  const normalized = raw.replace(/\\/g, "/").replace(/\/+/g, "/");
  if (repoRoot && (normalized === repoRoot || normalized.startsWith(`${repoRoot}/`))) {
    return normalizeRepoRelativePath(normalized.slice(repoRoot.length).replace(/^\/+/, ""));
  }
  return normalizeRepoRelativePath(normalized);
}

export function repairGuidanceAdditionalAllowedFiles(input: {
  architectGuidance?: string;
  architectDiagnosis?: string;
  existingFilesAllowed?: string[];
  repoPath?: string;
}): string[] {
  const repoRoot = input.repoPath ? path.resolve(input.repoPath).replace(/\\/g, "/").replace(/\/+$/, "") : "";
  const existingAllowed = normalizeTaskCardFilesAllowed(input.existingFilesAllowed ?? [], input.repoPath);
  const mentions = extractRepairFileMentions([input.architectGuidance ?? "", input.architectDiagnosis ?? ""].join("\n"));
  return dedupeStrings(
    mentions
      .map((mention) => normalizeTaskCardAllowedPath(mention, repoRoot))
      .filter((filePath) => isSafeRepairScopeFile(filePath, input.repoPath))
      .filter((filePath) => !pathMatchesAllowedPatterns(filePath, existingAllowed))
  );
}

function extractRepairFileMentions(text: string): string[] {
  const candidates: string[] = [];
  const quotedPathPattern = /["'`]([^"'`\n]*[A-Za-z0-9_.-]+\/[A-Za-z0-9_./-]+\.[A-Za-z0-9]{1,12}|[^"'`\n]*[A-Za-z0-9_.-]+\.[A-Za-z0-9]{1,12})["'`]/g;
  const barePathPattern = /(?:^|[\s([:])((?:[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_./-]+\.[A-Za-z0-9]{1,12}|[A-Za-z0-9_.-]+\.[A-Za-z0-9]{1,12})(?=$|[\s)\],.;:])/gm;

  for (const match of text.matchAll(quotedPathPattern)) {
    candidates.push(match[1]);
  }
  for (const match of text.matchAll(barePathPattern)) {
    candidates.push(match[1]);
  }

  return dedupeStrings(candidates);
}

function isSafeRepairScopeFile(filePath: string, repoPath?: string): boolean {
  if (
    !filePath ||
    filePath.length > 240 ||
    filePath.includes("*") ||
    filePath.includes("?") ||
    /\s/.test(filePath) ||
    /^https?:\/\//i.test(filePath)
  ) {
    return false;
  }
  if (!isRelativeRepoPath(filePath) || isGeneratedOrSensitivePath(filePath)) {
    return false;
  }
  if (repoPath && !isPathInsideRepo(repoPath, filePath)) {
    return false;
  }
  if (path.extname(filePath).length === 0) {
    return false;
  }

  const normalized = filePath.replace(/\\/g, "/");
  const blockedWorkspaceArtifacts = new Set([
    "work/proposed-edits.json",
    "work/implementation.md",
    "work/architect-guidance.json",
    "work/architect-diagnosis.md"
  ]);
  return !normalized.startsWith("evals/") && !normalized.startsWith("tasks/") && !blockedWorkspaceArtifacts.has(normalized);
}

function createEvaluationFromTask(
  run: RunRecord,
  task: { id: string; output?: Record<string, unknown> },
  evaluatorType: string,
  result: { status: "completed" | "failed"; findings?: string[]; artifacts: string[] }
): EvaluationResult {
  return {
    id: makeId("eval"),
    runId: run.id,
    taskId: task.id,
    evaluatorType,
    status: result.status === "completed" ? "passed" : "failed",
    findings: result.findings ?? [],
    artifacts: result.artifacts,
    timestamp: nowIso()
  };
}

function buildCodingTaskQueue(run: RunRecord, payload: CodingPlanPayload, fallbackCandidateFiles: string[]): CodingTaskQueue {
  const candidateFiles = dedupeStrings(payload.candidateFiles.length > 0 ? payload.candidateFiles : fallbackCandidateFiles).slice(0, 8);
  const normalizedCards = Array.isArray(payload.taskCards)
    ? payload.taskCards
        .map((value, index) => normalizeCodingTaskCard(value, index, candidateFiles, payload.requiredTests, run.repoPath))
        .filter((card): card is CodingTaskCard => Boolean(card))
    : [];
  const cards = filterRepairControlTaskCards(normalizedCards);

  if (cards.length > 0) {
    return {
      version: "1.0",
      runId: run.id,
      cards: sanitizeCodingTaskCardDependencies(cards)
    };
  }

  const steps = dedupeStrings(payload.planSteps);
  return {
    version: "1.0",
    runId: run.id,
    cards: (steps.length > 0 ? steps : [`Complete the requested coding work: ${run.goal}`]).map((step, index) => {
      const id = `task-${String(index + 1).padStart(2, "0")}`;
      return {
        id,
        title: titleFromSentence(step, `Task ${index + 1}`),
        status: "pending",
        dependencies: index === 0 ? [] : [`task-${String(index).padStart(2, "0")}`],
        filesAllowed: [],
        instructions: step,
        definitionOfDone: [
          `Task card ${id} has implementation notes and proposed edits where needed.`,
          "The verifier command and artifact checks pass before the coordinator advances."
        ],
        verification: dedupeStrings(payload.requiredTests),
        expectedArtifacts: [`tasks/task-cards/${id}/implementation.md`, `tasks/task-cards/${id}/proposed-edits.json`]
      };
    })
  };
}

function sanitizeCodingTaskCardDependencies(cards: CodingTaskCard[]): CodingTaskCard[] {
  const ids = new Set(cards.map((card) => card.id));
  return cards.map((card) => ({
    ...card,
    dependencies: card.dependencies.filter((dependencyId) => dependencyId !== card.id && ids.has(dependencyId))
  }));
}

function filterRepairControlTaskCards(cards: CodingTaskCard[]): CodingTaskCard[] {
  const filtered = cards.filter((card) => !isRepairControlTaskCard(card));
  return filtered.length > 0 ? filtered : cards;
}

export function isRepairControlTaskCard(card: {
  title?: string;
  instructions?: string;
  verification?: string[];
  expectedArtifacts?: string[];
}): boolean {
  const text = [
    card.title ?? "",
    card.instructions ?? "",
    ...(Array.isArray(card.verification) ? card.verification : [])
  ].join(" ").toLowerCase();
  const expectedArtifacts = Array.isArray(card.expectedArtifacts) ? card.expectedArtifacts : [];
  const hasRuntimeRepairLanguage =
    /\bif\s+(?:the\s+)?verifier\s+feedback\b/.test(text) ||
    /\bverifier\s+feedback\b/.test(text) ||
    /\brepair[- ]loop\b/.test(text) ||
    /\bretry\s+loop\b/.test(text);
  const hasImplementationArtifact = expectedArtifacts.some((artifact) => {
    const normalized = normalizeRepoRelativePath(artifact);
    return normalized.length > 0 && !normalized.startsWith("tasks/") && !normalized.startsWith("work/");
  });
  return hasRuntimeRepairLanguage && !hasImplementationArtifact;
}

function normalizeCodingTaskCard(
  value: unknown,
  index: number,
  fallbackFiles: string[],
  fallbackVerification: string[],
  repoPath?: string
): CodingTaskCard | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const id = nonEmptyString(record.id) ?? `task-${String(index + 1).padStart(2, "0")}`;
  const title = nonEmptyString(record.title) ?? titleFromSentence(nonEmptyString(record.instructions) ?? id, `Task ${index + 1}`);
  const filesAllowed = normalizeTaskCardFilesAllowed(
    stringArray(record.filesAllowed).length > 0 ? stringArray(record.filesAllowed) : stringArray(record.files_allowed),
    repoPath
  );
  const verification = dedupeStrings(stringArray(record.verification));
  return {
    id,
    title,
    status: "pending",
    dependencies: dedupeStrings(stringArray(record.dependencies)),
    filesAllowed: filesAllowed.length > 0 ? filesAllowed : normalizeTaskCardFilesAllowed(fallbackFiles, repoPath),
    instructions: nonEmptyString(record.instructions) ?? nonEmptyString(record.objective) ?? title,
    definitionOfDone: dedupeStrings(
      stringArray(record.definitionOfDone).length > 0 ? stringArray(record.definitionOfDone) : stringArray(record.definition_of_done)
    ),
    verification: verification.length > 0 ? verification : dedupeStrings(fallbackVerification),
    expectedArtifacts: dedupeStrings(stringArray(record.expectedArtifacts))
  };
}

async function readCodingTaskQueue(run: RunRecord, workspace: WorkspaceManager): Promise<CodingTaskQueue> {
  try {
    const raw = await workspace.readArtifact(run, "tasks/task-cards.json");
    const parsed = JSON.parse(raw) as Partial<CodingTaskQueue>;
    const cards = Array.isArray(parsed.cards)
      ? parsed.cards
          .map((card, index) => normalizePersistedCodingTaskCard(card, index))
          .filter((card): card is CodingTaskCard => Boolean(card))
      : [];
    if (cards.length > 0) {
      return {
        version: "1.0",
        runId: run.id,
        activeTaskId: typeof parsed.activeTaskId === "string" ? parsed.activeTaskId : undefined,
        cards: sanitizeCodingTaskCardDependencies(cards)
      };
    }
  } catch {
    // Fall through to a single-card queue for older runs or incomplete planner artifacts.
  }
  return {
    version: "1.0",
    runId: run.id,
    cards: [
      {
        id: "task-01",
        title: "Complete coding request",
        status: "pending",
        dependencies: [],
        filesAllowed: [],
        instructions: run.goal,
        definitionOfDone: ["The requested coding work is represented by implementation and verification artifacts."],
        verification: run.verifierCommand,
        expectedArtifacts: ["work/implementation.md", "work/proposed-edits.json"]
      }
    ]
  };
}

function normalizePersistedCodingTaskCard(value: unknown, index: number): CodingTaskCard | undefined {
  const card = normalizeCodingTaskCard(value, index, [], []);
  if (!card || typeof value !== "object" || value === null) {
    return card;
  }
  const status = (value as Record<string, unknown>).status;
  return {
    ...card,
    status: isCodingTaskQueueStatus(status) ? status : card.status
  };
}

async function writeCodingTaskQueue(run: RunRecord, workspace: WorkspaceManager, queue: CodingTaskQueue): Promise<void> {
  await workspace.writeArtifact(run, "tasks/task-cards.json", `${JSON.stringify(queue, null, 2)}\n`);
}

function selectNextCodingTaskCard(queue: CodingTaskQueue, repair: boolean): CodingTaskCard | undefined {
  if (repair) {
    const repairCard = queue.cards.find((card) => card.status === "escalated" || card.status === "failed") ??
      queue.cards.find((card) => card.status === "in_progress");
    if (repairCard) {
      return repairCard;
    }
  }
  return queue.cards.find((card) => card.status === "in_progress") ??
    queue.cards.find((card) => card.status === "pending" && codingTaskCardDependenciesPassed(queue, card));
}

function codingTaskCardDependenciesPassed(queue: CodingTaskQueue, card: CodingTaskCard): boolean {
  const byId = new Map(queue.cards.map((candidate) => [candidate.id, candidate]));
  return card.dependencies.every((dependencyId) => {
    const dependency = byId.get(dependencyId);
    return dependency?.status === "passed" || dependency?.status === "complete";
  });
}

function hasRunnablePendingCodingTaskCardAfter(queue: CodingTaskQueue, activeTaskId: string): boolean {
  const simulatedQueue = markCodingTaskCard(queue, activeTaskId, "passed", undefined);
  return simulatedQueue.cards.some((card) => card.status === "pending" && codingTaskCardDependenciesPassed(simulatedQueue, card));
}

function markCodingTaskCard(
  queue: CodingTaskQueue,
  taskCardId: string,
  status: CoordinatorTaskQueueStatus,
  activeTaskId: string | undefined
): CodingTaskQueue {
  return {
    ...queue,
    activeTaskId,
    cards: queue.cards.map((card) => card.id === taskCardId ? { ...card, status } : card)
  };
}

function markAllCodingTaskCardsComplete(queue: CodingTaskQueue): CodingTaskQueue {
  return {
    ...queue,
    activeTaskId: undefined,
    cards: queue.cards.map((card) =>
      card.status === "passed" || card.status === "needs_review" || card.status === "in_progress"
        ? { ...card, status: "complete" }
        : card
    )
  };
}

function renderCodingTaskCardForPrompt(card: CodingTaskCard): string {
  return [
    `ID: ${card.id}`,
    `Title: ${card.title}`,
    `Status: ${card.status}`,
    `Dependencies: ${card.dependencies.join(", ") || "(none)"}`,
    `Files allowed: ${card.filesAllowed.join(", ") || "(no explicit file bound)"}`,
    `Instructions: ${card.instructions}`,
    "Definition of done:",
    ...(card.definitionOfDone.length > 0 ? card.definitionOfDone.map((item) => `- ${item}`) : ["- Satisfy the task card instructions."]),
    "Verification:",
    ...(card.verification.length > 0 ? card.verification.map((item) => `- ${item}`) : ["- Run the configured verifier command."])
  ].join("\n");
}

async function runBranchNativeCodingImplementation(
  run: RunRecord,
  tools: ToolRuntime,
  model: ModelRuntime,
  options: {
    activeCard: CodingTaskCard;
    plan: string;
    repoSignals: string[];
    editableFiles: string[];
    candidateFiles: string[];
    architectGuidance: string;
    architectDiagnosis: string;
    isRepair: boolean;
  }
): Promise<{ proposal: CodingEditProposalPayload }> {
  const isolated = await createRepoWorktreeSession(run);
  const isolatedGoal = goalForIsolatedWorkspace(run.goal, run.repoPath, isolated.worktreePath);
  const existingProposal = parseEditProposal(await readOptionalWorkspaceArtifact(tools, "work/proposed-edits.json"));
  for (const edit of existingProposal.edits) {
    const targetPath = resolveWithin(isolated.worktreePath, edit.path);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, editContentBuffer(edit));
  }

  let finalMessage = "";
  let modelFailure: string | undefined;
  try {
    finalMessage = await model.generateText({
      promptKind: "coding-implementation-branch",
      promptProfile: options.isRepair ? "critic" : "balanced",
      repoPath: isolated.worktreePath,
      sandbox: "workspace-write",
      fullAuto: true,
      systemPrompt: [
        "You are a branch-native coding implementer in Aegis.",
        isolated.sourceIsGitRepository
          ? "You are working in an isolated git worktree and branch, not the operator's active checkout."
          : "You are working in an isolated copied workdir with an internal git baseline, not the operator's active directory.",
        "Edit the isolated workspace directly like a normal developer.",
        "Do not write patch JSON as the primary output; the harness derives review artifacts from your final diff.",
        "Stay inside the allowed write scope for the active task card.",
        "Read any files needed for context, but do not edit files outside the allowed write scope.",
        "Run the narrowest relevant verification command before finishing.",
        "Do not commit, push, install dependencies globally, or write outside the isolated workspace.",
        "Your final answer should summarize changed files, checks run, and any blockers."
      ].join(" "),
      responseRules: [
        "Do not return a JSON patch.",
        "Do not claim the operator's active checkout was modified.",
        "Leave the isolated workspace with the final proposed edits."
      ],
      userPrompt: [
        `Goal:\n${isolatedGoal}`,
        "",
        "Current Task Card:",
        renderCodingTaskCardForPrompt(options.activeCard),
        "",
        "Plan:",
        options.plan,
        "",
        ...(options.isRepair
          ? [
              "Architect Repair Guidance:",
              options.architectGuidance || "(no structured architect guidance found)",
              "",
              "Architect Diagnosis:",
              options.architectDiagnosis || "(no architect diagnosis found)",
              ""
            ]
          : []),
        "Repo Signals:",
        options.repoSignals.map((signal) => `- ${signal}`).join("\n"),
        "",
        `Isolated workspace:\n${isolated.worktreePath}`,
        "",
        "Use the isolated workspace above as the project root for every file read, file write, and verification command. If the original user request mentioned a different local project path, treat that path as context only and do not access it.",
        "",
        "Sandbox write policy:",
        "- You may edit any file inside the isolated repository when it is necessary to satisfy the user request.",
        "- Treat task-card files as suggested focus, not the complete write allowlist.",
        "- Do not edit generated, dependency, VCS, log, environment, or other sensitive paths.",
        "",
        "Task-card suggested files:",
        (options.activeCard.filesAllowed.length > 0 ? options.activeCard.filesAllowed : options.candidateFiles).map((file) => `- ${file}`).join("\n"),
        "",
        "Suggested starting files:",
        options.editableFiles.map((file) => `- ${file}`).join("\n"),
        "",
        existingProposal.edits.length > 0
          ? "The existing aggregate proposal has already been materialized into this isolated workspace. Continue from it and keep the final workspace internally consistent."
          : "No prior aggregate proposal was materialized into this workspace."
      ].join("\n"),
      fallback: () => ""
    });
  } catch (error) {
    modelFailure = error instanceof Error ? error.message : String(error);
  }

  const allowedWriteScope = options.activeCard.filesAllowed.length > 0 ? options.activeCard.filesAllowed : options.candidateFiles;
  const responseProposalEdits = filterEditsToAllowedPaths(
    normalizeEditCandidates(parseEditProposal(finalMessage).edits, isolated.worktreePath),
    allowedWriteScope
  );
  for (const edit of responseProposalEdits) {
    const targetPath = resolveWithin(isolated.worktreePath, edit.path);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, editContentBuffer(edit));
  }

  const modelFailureSummary = modelFailure ? summarizeModelFailure(modelFailure) : undefined;
  const summaryText = finalMessage.trim() ||
    (modelFailure
      ? `Branch-native worker stopped before a final response: ${modelFailureSummary}`
      : "Branch-native worker finished without a final text response.");
  const { changedFiles } = await isolated.writeArtifacts(tools, { summaryText });
  if (isProviderAvailabilityFailure(modelFailure)) {
    throw new Error(formatProviderAvailabilityFailure(modelFailure));
  }
  if (modelFailure && changedFiles.length === 0) {
    throw new Error(modelFailureSummary);
  }

  const existingContentByPath = new Map(existingProposal.edits.map((edit) => [edit.path, edit.content]));
  const activeChangedEdits = changedFiles
    .filter((file) => existingContentByPath.get(file.path) !== file.content || file.encoding === "base64")
    .map((file) => ({
      path: file.path,
      content: file.content ?? "",
      contentBase64: file.contentBase64,
      encoding: file.encoding,
      rationale: "Changed by branch-native worker."
    }));
  const proposalEdits = activeChangedEdits.length > 0 ? activeChangedEdits : existingProposal.edits;
  return {
    proposal: {
      summary: modelFailure
        ? "Recovered repository edits from the isolated workspace after the model call failed or timed out."
        : "Branch-native worker prepared repository edits in an isolated workspace.",
      rationale: [
        "The worker edited an isolated workspace directly; the runtime derived approval artifacts from the captured diff."
      ],
      risks: [
        "The isolated workspace diff still requires validation and repo-write approval before it can be applied.",
        ...(modelFailure ? [`The model call failed or timed out after writing isolated workspace edits: ${modelFailureSummary}`] : [])
      ],
      edits: proposalEdits
    }
  };
}

function parseEditProposal(raw: string): CodingEditProposalPayload {
  for (const candidate of editProposalJsonCandidates(raw)) {
    try {
      const parsed = JSON.parse(candidate) as Partial<CodingEditProposalPayload>;
      const normalized = normalizeCodingEditProposalPayload(parsed);
      if (normalized.edits.length > 0 || Array.isArray((parsed as { edits?: unknown }).edits)) {
        return normalized;
      }
    } catch {
      // Keep trying weaker extraction candidates below.
    }
  }
  const transcriptEdits = extractShellTranscriptEditProposals(raw);
  if (transcriptEdits.length > 0) {
    return {
      summary: "Recovered file edits from a shell transcript in the model response.",
      rationale: ["The model described a direct file write instead of returning structured patch JSON."],
      risks: ["Recovered transcript edits still require normal scope checks and verifier validation."],
      edits: transcriptEdits
    };
  }
  return {
    summary: "",
    rationale: [],
    risks: [],
    edits: []
  };
}

function editProposalJsonCandidates(raw: string): string[] {
  const text = String(raw || "").trim();
  if (!text) {
    return [];
  }
  const candidates = [text];
  const fenced = /```(?:json)?\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = fenced.exec(text)) !== null) {
    if (match[1]?.trim()) {
      candidates.push(match[1].trim());
    }
  }
  const editsIndex = text.indexOf("\"edits\"");
  if (editsIndex >= 0) {
    const objectCandidate = extractBalancedJsonObject(text, editsIndex);
    if (objectCandidate) {
      candidates.push(objectCandidate);
    }
  }
  return Array.from(new Set(candidates));
}

function extractShellTranscriptEditProposals(raw: string): CodingEdit[] {
  const text = String(raw || "");
  if (!text.trim()) {
    return [];
  }
  const edits: CodingEdit[] = [];
  const heredocPattern = /cat\s*>\s*(?:"([^"]+)"|'([^']+)'|([^\s<|&;]+))\s*<<\s*['"]?([A-Za-z_][A-Za-z0-9_]*)['"]?\s*\n([\s\S]*?)\n\4/g;
  let match: RegExpExecArray | null;
  while ((match = heredocPattern.exec(text)) !== null) {
    const editPath = nonEmptyString(match[1] || match[2] || match[3]);
    const marker = match[4];
    const content = match[5];
    if (!editPath || !marker || typeof content !== "string" || content.length === 0) {
      continue;
    }
    edits.push({
      path: editPath,
      content: content.endsWith("\n") ? content : `${content}\n`,
      rationale: "Recovered from shell transcript file write."
    });
  }
  return edits;
}

function extractBalancedJsonObject(value: string, anchorIndex: number): string | undefined {
  const start = value.lastIndexOf("{", anchorIndex);
  if (start < 0) {
    return undefined;
  }
  let depth = 0;
  let inString = false;
  let escaping = false;
  for (let index = start; index < value.length; index += 1) {
    const char = value[index];
    if (escaping) {
      escaping = false;
      continue;
    }
    if (char === "\\") {
      escaping = true;
      continue;
    }
    if (char === "\"") {
      inString = !inString;
      continue;
    }
    if (inString) {
      continue;
    }
    if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        return value.slice(start, index + 1);
      }
    }
  }
  return undefined;
}

function normalizeCodingEditProposalPayload(value: unknown): CodingEditProposalPayload {
  const record = typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
  return {
    summary: typeof record.summary === "string" ? record.summary : "",
    rationale: stringArray(record.rationale),
    risks: stringArray(record.risks),
    edits: Array.isArray(record.edits)
      ? record.edits
          .map((edit) => {
            if (typeof edit !== "object" || edit === null) {
              return undefined;
            }
            const editRecord = edit as Record<string, unknown>;
            const editPath = nonEmptyString(editRecord.path) ?? nonEmptyString(editRecord.filePath);
            const content = typeof editRecord.content === "string" ? editRecord.content : "";
            const contentBase64 = typeof editRecord.contentBase64 === "string" ? editRecord.contentBase64 : undefined;
            const encoding: "utf8" | "base64" | undefined = editRecord.encoding === "base64" ? "base64" : editRecord.encoding === "utf8" ? "utf8" : undefined;
            if (!editPath || (content.length === 0 && typeof contentBase64 !== "string")) {
              return undefined;
            }
            return {
              path: editPath,
              content,
              contentBase64,
              encoding,
              rationale: stringFromLooseInput(editRecord.rationale) ?? "Proposed by patch author."
            };
          })
          .filter((edit): edit is NonNullable<typeof edit> => Boolean(edit))
      : []
  };
}

function mergeCodingEditProposals(left: CodingEditProposalPayload, right: CodingEditProposalPayload): CodingEditProposalPayload {
  const editsByPath = new Map<string, CodingEditProposalPayload["edits"][number]>();
  for (const edit of [...left.edits, ...right.edits]) {
    editsByPath.set(edit.path, edit);
  }
  return {
    summary: right.summary || left.summary,
    rationale: dedupeStrings([...left.rationale, ...right.rationale]),
    risks: dedupeStrings([...left.risks, ...right.risks]),
    edits: Array.from(editsByPath.values())
  };
}

function isCodingTaskQueueStatus(value: unknown): value is CoordinatorTaskQueueStatus {
  return typeof value === "string" &&
    ["pending", "in_progress", "needs_review", "passed", "failed", "blocked", "escalated", "complete"].includes(value);
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function titleFromSentence(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return fallback;
  }
  return trimmed.split(/[.!?]\s/)[0]?.replace(/[.!?]+$/, "").slice(0, 80) || fallback;
}

function normalizeArchitectRepairPayload(payload: ArchitectRepairPayload): ArchitectRepairPayload {
  return {
    summary: String(payload.summary ?? "").trim(),
    failureAnalysis: dedupeStrings(stringArray(payload.failureAnalysis)),
    correctedInstructions: dedupeStrings(stringArray(payload.correctedInstructions)),
    builderWarnings: dedupeStrings(stringArray(payload.builderWarnings)),
    verificationFocus: dedupeStrings(stringArray(payload.verificationFocus))
  };
}

function buildDeterministicArchitectRepair(
  run: RunRecord,
  evaluation: EvaluationResult | undefined,
  verifierOutput: string
): ArchitectRepairPayload {
  const findings = evaluation?.findings.length ? evaluation.findings : ["No persisted findings were available."];
  return {
    summary: `Architect diagnosed repair attempt ${run.repairCount} from verifier findings.`,
    failureAnalysis: findings,
    correctedInstructions: [
      "Repair only the failing verifier and artifact-quality findings.",
      "Preserve the original goal, bounded scope, and existing candidate-file constraints.",
      "Regenerate work/implementation.md and work/proposed-edits.json so the next verifier pass evaluates the corrected proposal."
    ],
    builderWarnings: [
      "Do not repeat the failed assumption from the prior implementation pass.",
      "Do not broaden the edit scope unless the verifier evidence directly requires it."
    ],
    verificationFocus: [
      "Run the configured verifier command again.",
      verifierOutput.trim() ? "Confirm the prior verifier output no longer reproduces." : "Confirm verifier output is available on the next pass.",
      "Confirm repo-write bundle validation passes when concrete edits are present."
    ]
  };
}

async function readOptionalWorkspaceArtifact(
  tools: {
    readWorkspaceArtifact(relativePath: string): Promise<string>;
  },
  relativePath: string
): Promise<string> {
  try {
    return await tools.readWorkspaceArtifact(relativePath);
  } catch {
    return "";
  }
}

async function readJsonWorkspaceArtifact<T>(run: RunRecord, workspace: WorkspaceManager, relativePath: string): Promise<T | undefined> {
  try {
    return JSON.parse(await workspace.readArtifact(run, relativePath)) as T;
  } catch {
    return undefined;
  }
}

function numberFromUnknown(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim().length > 0 && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readCurrentCodingTaskCard(tools: { readWorkspaceArtifact(relativePath: string): Promise<string> }): Promise<CodingTaskCard | undefined> {
  try {
    const parsed = JSON.parse(await tools.readWorkspaceArtifact("tasks/current-task-card.json"));
    return normalizePersistedCodingTaskCard(parsed, 0);
  } catch {
    return undefined;
  }
}

async function runTaskCardVerifierCommands(
  tools: {
    runVerifierCommand(command: string[], cwd?: string): Promise<VerifierResult>;
  },
  run: RunRecord,
  activeTaskCard: CodingTaskCard | undefined
): Promise<{
  commandResult: VerifierResult;
  report: {
    taskCardId?: string;
    source: "task-card" | "run";
    status: VerifierResult["status"];
    commands: Array<{
      label: string;
      command: string[];
      status: VerifierResult["status"];
      code: number | null;
      output: string;
    }>;
  };
}> {
  const commands = taskCardVerifierCommands(activeTaskCard, run.verifierCommand);
  const commandResults = [];
  for (const command of commands) {
    const result = await tools.runVerifierCommand(command.command, run.repoPath);
    commandResults.push({
      label: command.label,
      command: command.command,
      status: result.status,
      code: result.code,
      output: result.output
    });
  }
  const passed = commandResults.every((result) => result.status === "passed");
  const failed = commandResults.find((result) => result.status !== "passed");
  const output = commandResults
    .map((result, index) =>
      [
        `## Verification ${index + 1}: ${result.label}`,
        `Command: ${result.command.join(" ")}`,
        `Status: ${result.status}`,
        `Exit code: ${result.code === null ? "null" : result.code}`,
        "",
        result.output || "(no verifier output)"
      ].join("\n")
    )
    .join("\n\n");
  return {
    commandResult: {
      status: passed ? "passed" : "failed",
      code: passed ? 0 : failed?.code ?? null,
      output
    },
    report: {
      taskCardId: activeTaskCard?.id,
      source: activeTaskCard && activeTaskCard.verification.length > 0 ? "task-card" : "run",
      status: passed ? "passed" : "failed",
      commands: commandResults
    }
  };
}

export function taskCardVerifierCommands(
  activeTaskCard: Pick<CodingTaskCard, "id" | "verification"> | undefined,
  fallbackCommand: string[]
): Array<{ label: string; command: string[] }> {
  const fallback = fallbackCommand.length > 0 ? fallbackCommand : ["node", "-e", "process.exit(0)"];
  const verification = activeTaskCard?.verification.map((item) => item.trim()).filter(Boolean) ?? [];
  if (verification.length === 0 || stringArraysEqual(verification, fallback)) {
    return [{ label: "Run verifier command", command: fallback }];
  }
  const parsed = verification
    .map((item, index) => ({
      label: item,
      command: parseTaskCardVerifierCommand(item),
      index
    }))
    .filter((item) => item.command.length > 0 && looksLikeExecutableVerificationCommand(item.label, item.command));
  return parsed.length > 0
    ? parsed.map((item) => ({ label: item.label || `Task verification ${item.index + 1}`, command: item.command }))
    : [{ label: "Run verifier command", command: fallback }];
}

export function repoWriteProposalPathForVerification(input: {
  requestExternalWrite?: boolean;
  activeTaskCardProposalPath?: string;
}): string {
  return input.requestExternalWrite
    ? "work/proposed-edits.json"
    : input.activeTaskCardProposalPath || "work/proposed-edits.json";
}

export function parseTaskCardVerifierCommand(value: string): string[] {
  const trimmed = value.trim();
  if (!trimmed) {
    return [];
  }
  try {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed) && parsed.every((part) => typeof part === "string")) {
      return parsed.map((part) => part.trim()).filter(Boolean);
    }
  } catch {
    // Fall back to shell-like splitting below.
  }
  const parts: string[] = [];
  let current = "";
  let quote: "'" | '"' | "" = "";
  let escaping = false;
  for (const char of trimmed) {
    if (escaping) {
      current += char;
      escaping = false;
      continue;
    }
    if (char === "\\") {
      escaping = true;
      continue;
    }
    if (quote) {
      if (char === quote) {
        quote = "";
      } else {
        current += char;
      }
      continue;
    }
    if (char === "'" || char === '"') {
      quote = char;
      continue;
    }
    if (/\s/.test(char)) {
      if (current) {
        parts.push(current);
        current = "";
      }
      continue;
    }
    current += char;
  }
  if (escaping) {
    current += "\\";
  }
  if (current) {
    parts.push(current);
  }
  return parts;
}

function looksLikeExecutableVerificationCommand(raw: string, command: string[]): boolean {
  if (raw.trim().startsWith("[")) {
    return true;
  }
  const executable = command[0] ?? "";
  if (!executable) {
    return false;
  }
  if (executable.includes("/") || executable.startsWith(".")) {
    return true;
  }
  if (looksLikeNarratedVerification(raw, command)) {
    return false;
  }
  return new Set([
    "bun",
    "cargo",
    "deno",
    "go",
    "gradle",
    "jest",
    "make",
    "node",
    "npm",
    "npx",
    "pnpm",
    "pytest",
    "python",
    "python3",
    "rspec",
    "ruby",
    "ruff",
    "tsc",
    "uv",
    "vitest",
    "yarn"
  ]).has(executable);
}

function looksLikeNarratedVerification(raw: string, command: string[]): boolean {
  const normalized = raw.toLowerCase();
  if (/[.!?]$/.test(raw.trim())) {
    return true;
  }
  if (/\b(command|check|test|tests|verification)\s+(completes?|passes?|succeeds?|runs?|should|must|with|without)\b/.test(normalized)) {
    return true;
  }
  if (/\b(completes?|passes?|succeeds?|renders?|exists?|contains?)\s+(with|without|successfully|correctly|all)\b/.test(normalized)) {
    return true;
  }
  const executable = command[0] ?? "";
  if ((executable === "npm" || executable === "pnpm" || executable === "yarn" || executable === "bun") && command.length > 2) {
    const scriptLike = command.slice(2);
    if (scriptLike.some((part) => /^(command|completes?|passes?|passing|successfully|with|without|all|tests?)$/i.test(part))) {
      return true;
    }
  }
  return false;
}

function goalForIsolatedWorkspace(goal: string, originalRepoPath: string, isolatedRepoPath: string): string {
  const normalizedOriginal = path.resolve(originalRepoPath);
  const variants = new Set([
    originalRepoPath,
    normalizedOriginal,
    originalRepoPath.replace(/\\/g, "/"),
    normalizedOriginal.replace(/\\/g, "/")
  ]);
  let rewritten = goal;
  for (const variant of variants) {
    if (variant.length === 0) {
      continue;
    }
    rewritten = rewritten.split(variant).join(isolatedRepoPath);
  }
  return rewritten;
}

function stringArraysEqual(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((item, index) => item === right[index]);
}

async function readTaskCardFilesAllowedCheck(
  tools: { readWorkspaceArtifact(relativePath: string): Promise<string> },
  repoPath?: string,
  options: { advisory?: boolean } = {}
): Promise<{
  name: string;
  passed: boolean;
  detail: string;
}> {
  try {
    const taskCard = JSON.parse(await tools.readWorkspaceArtifact("tasks/current-task-card.json")) as {
      id?: unknown;
      filesAllowed?: unknown;
      files_allowed?: unknown;
    };
    const taskId = String(taskCard.id ?? "").trim();
    const proposal = taskId
      ? JSON.parse(await tools.readWorkspaceArtifact(`tasks/task-cards/${taskId}/proposed-edits.json`)) as {
          edits?: Array<{ path?: unknown }>;
          rejectedEdits?: Array<{ path?: unknown; reason?: unknown }>;
        }
      : {};
    return taskCardFilesAllowedCheck({ taskCard, proposal, repoPath, advisory: options.advisory });
  } catch {
    return {
      name: "task-card-files-allowed-enforced",
      passed: true,
      detail: "No active task-card scope artifact was available for this verifier pass."
    };
  }
}

export function taskCardFilesAllowedCheck(input: {
  taskCard?: { filesAllowed?: unknown; files_allowed?: unknown };
  proposal?: {
    edits?: Array<{ path?: unknown }>;
    rejectedEdits?: Array<{ path?: unknown; reason?: unknown }>;
  };
  repoPath?: string;
  advisory?: boolean;
}): { name: string; passed: boolean; detail: string } {
  const repoRoot = input.repoPath ? path.resolve(input.repoPath).replace(/\\/g, "/").replace(/\/+$/, "") : "";
  const allowed = normalizeTaskCardFilesAllowed(
    stringArray(input.taskCard?.filesAllowed).length > 0
      ? stringArray(input.taskCard?.filesAllowed)
      : stringArray(input.taskCard?.files_allowed),
    input.repoPath
  );
  if (allowed.length === 0) {
    return {
      name: "task-card-files-allowed-enforced",
      passed: true,
      detail: "The active task card did not declare filesAllowed, so no task-card file allowlist was enforced."
    };
  }
  const editPaths = Array.isArray(input.proposal?.edits)
    ? input.proposal.edits.map((edit) => normalizeTaskCardAllowedPath(String(edit.path ?? ""), repoRoot)).filter(Boolean)
    : [];
  const rejectedPaths = Array.isArray(input.proposal?.rejectedEdits)
    ? input.proposal.rejectedEdits.map((edit) => normalizeTaskCardAllowedPath(String(edit.path ?? ""), repoRoot)).filter(Boolean)
    : [];
  const outsidePaths = dedupeStrings(
    editPaths
      .concat(rejectedPaths)
      .filter((editPath) => !pathMatchesAllowedPatterns(editPath, allowed))
  );
  if (input.advisory) {
    return {
      name: "task-card-files-allowed-enforced",
      passed: true,
      detail:
        outsidePaths.length === 0
          ? `Sandboxed repo-write edits stayed within the task-card suggested files: ${allowed.join(", ")}.`
          : `Sandboxed repo-write edits touched files outside the task-card suggestions: ${outsidePaths.join(", ")}. Suggested files: ${allowed.join(", ")}. Repo-write safety checks still enforce repo-local, non-generated, non-sensitive paths.`
    };
  }
  return {
    name: "task-card-files-allowed-enforced",
    passed: outsidePaths.length === 0,
    detail:
      outsidePaths.length === 0
        ? `Task-card proposed edits stayed within filesAllowed: ${allowed.join(", ")}.`
        : `Task-card proposed edits attempted files outside filesAllowed: ${outsidePaths.join(", ")}. Allowed files: ${allowed.join(", ")}.`
  };
}

async function readRepoFilesForProposal(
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
      continue;
    }
  }

  return entries;
}

async function readPlannerCandidateFiles(
  tools: {
    readWorkspaceArtifact(relativePath: string): Promise<string>;
  }
): Promise<string[]> {
  try {
    const payload = JSON.parse(await tools.readWorkspaceArtifact("tasks/planner.json")) as {
      candidateFiles?: unknown;
    };
    return Array.isArray(payload.candidateFiles)
      ? payload.candidateFiles.map((file) => String(file)).filter((file) => file.length > 0)
      : [];
  } catch {
    return [];
  }
}

async function readRepoSignals(
  tools: {
    readRepoText(relativePath: string): Promise<string>;
  },
  candidates: string[]
): Promise<string[]> {
  const signals: string[] = [];

  for (const candidate of candidates) {
    try {
      const content = await tools.readRepoText(candidate);
      const firstMeaningfulLine = content
        .split("\n")
        .map((line) => line.trim())
        .find((line) => line.length > 0);
      signals.push(`${candidate}: ${firstMeaningfulLine ?? "(empty file)"}`);
    } catch {
      signals.push(`${candidate}: unavailable`);
    }
  }

  return signals;
}

export async function readProposedEdits(
  run: RunRecord,
  workspace: WorkspaceManager,
  relativePath = "work/proposed-edits.json"
): Promise<Array<{ path: string; content: string; contentBase64?: string; encoding?: "utf8" | "base64"; rationale?: string }>> {
  try {
    const raw = await workspace.readArtifact(run, relativePath);
    const payload = JSON.parse(raw) as {
      edits?: Array<{ path: string; content?: string; contentBase64?: string; encoding?: "utf8" | "base64"; rationale?: string }>;
    };
    return Array.isArray(payload.edits)
      ? payload.edits
          .filter((edit) => typeof edit.content === "string" || typeof edit.contentBase64 === "string")
          .map((edit) => ({
            ...edit,
            content: sanitizeRepoWriteTextContent(edit.content ?? "")
          }))
      : [];
  } catch {
    return [];
  }
}

export async function buildRepoWriteBundle(
  run: RunRecord,
  workspace: WorkspaceManager,
  options: {
    candidateFiles: string[];
    verifierStatus: string;
    verifierCode: number | null;
    proposedEditsPath?: string;
  }
): Promise<RepoWriteBundle> {
  const raw = await workspace.readArtifact(run, options.proposedEditsPath ?? "work/proposed-edits.json");
  const payload = JSON.parse(raw) as CodingEditProposalPayload;
  const edits = Array.isArray(payload.edits) ? payload.edits : [];
  const normalizedEdits = edits.map((edit) => ({
    path: String(edit.path ?? "").trim(),
    content: typeof edit.content === "string" ? sanitizeRepoWriteTextContent(edit.content) : undefined,
    contentBase64: typeof edit.contentBase64 === "string" ? edit.contentBase64 : undefined,
    encoding: edit.encoding,
    rationale: edit.rationale?.trim()
  })).filter((edit) => typeof edit.content === "string" || typeof edit.contentBase64 === "string");
  const duplicatePaths = findDuplicates(normalizedEdits.map((edit) => edit.path).filter(Boolean));
  const candidateScopeRules = options.candidateFiles;
  const structuralFailures: string[] = [];
  const pathChecks = normalizedEdits.map((edit) => ({
    path: edit.path,
    relative: isRelativeRepoPath(edit.path),
    insideRepo: isPathInsideRepo(run.repoPath, edit.path),
    generated: isGeneratedOrSensitivePath(edit.path),
    allowedForSelfDevelopment: run.workflowTemplateId !== "self-development" || isAllowedSelfDevelopmentPath(edit.path),
    inScope: candidateScopeRules.length === 0 || pathMatchesAllowedPatterns(edit.path, candidateScopeRules)
  }));
  const fileRecords: RepoWriteBundle["files"] = [];

  for (const edit of normalizedEdits.filter((item) => item.path.length > 0 && isPathInsideRepo(run.repoPath, item.path))) {
    const targetPath = resolveWithin(run.repoPath, edit.path);
    let beforeContent = Buffer.alloc(0);
    let operation: "create" | "modify" = "modify";
    const afterContent = editContentBuffer(edit);

    try {
      beforeContent = await fs.readFile(targetPath);
    } catch {
      operation = "create";
    }
    if (operation === "modify" && !isBinaryEdit(edit) && isProbablyTextBuffer(beforeContent)) {
      const beforeLineCount = countLines(beforeContent.toString("utf8"));
      const afterLineCount = countLines(edit.content ?? "");
      if (looksLikeTruncatedLargeFileReplacement(beforeLineCount, afterLineCount)) {
        structuralFailures.push(
          `${edit.path}: current file has ${beforeLineCount} line(s), proposed replacement has ${afterLineCount} line(s). Use complete file content, not a snippet.`
        );
      }
    }

    fileRecords.push({
      path: edit.path,
      operation,
      beforeSha256: sha256(beforeContent),
      afterSha256: sha256(afterContent),
      contentBytes: afterContent.byteLength,
      rationale: edit.rationale
    });
  }

  const totalBytes = fileRecords.reduce((total, file) => total + file.contentBytes, 0);
  const unifiedDiff = await buildUnifiedDiff(run.repoPath, normalizedEdits, workspace, run);
  const checks = [
    {
      name: "repo-write-edits-array-present",
      passed: Array.isArray(payload.edits),
      detail: "work/proposed-edits.json must contain an edits array."
    },
    {
      name: "repo-write-edits-non-empty-when-requested",
      passed: !run.requestExternalWrite || fileRecords.length > 0,
      detail:
        fileRecords.length > 0
          ? `${fileRecords.length} file edit(s) are included in the patch bundle.`
          : "A run that requested repo writes must include at least one file edit in the patch bundle."
    },
    {
      name: "repo-write-paths-unique",
      passed: duplicatePaths.length === 0,
      detail: duplicatePaths.length === 0 ? "No duplicate edit paths." : `Duplicate edit paths: ${duplicatePaths.join(", ")}.`
    },
    {
      name: "repo-write-file-count-within-limit",
      passed: fileRecords.length <= MAX_REPO_WRITE_FILE_COUNT,
      detail: `Expected at most ${MAX_REPO_WRITE_FILE_COUNT} files, found ${fileRecords.length}.`
    },
    {
      name: "repo-write-total-size-within-limit",
      passed: totalBytes <= MAX_REPO_WRITE_TOTAL_CONTENT_BYTES,
      detail: `Expected at most ${MAX_REPO_WRITE_TOTAL_CONTENT_BYTES} bytes of proposed content, found ${totalBytes}.`
    },
    {
      name: "repo-write-file-size-within-limit",
      passed: fileRecords.every((file) => file.contentBytes <= MAX_REPO_WRITE_FILE_CONTENT_BYTES),
      detail: `Each proposed file content must be ${MAX_REPO_WRITE_FILE_CONTENT_BYTES} bytes or smaller.`
    },
    {
      name: "repo-write-large-file-replacements-preserve-content",
      passed: structuralFailures.length === 0,
      detail:
        structuralFailures.length === 0
          ? "Large-file replacements do not look like truncated snippets."
          : `Large-file replacement appears destructive: ${structuralFailures.join("; ")}`
    },
    {
      name: "repo-write-paths-relative",
      passed: pathChecks.every((check) => check.relative),
      detail: "All proposed edit paths must be relative repository paths."
    },
    {
      name: "repo-write-paths-inside-repo",
      passed: pathChecks.every((check) => check.insideRepo),
      detail: "All proposed edit paths must resolve inside the target repository."
    },
    {
      name: "repo-write-paths-not-generated-or-sensitive",
      passed: pathChecks.every((check) => !check.generated),
      detail: "Generated, dependency, VCS, log, and env paths are blocked."
    },
    {
      name: "repo-write-paths-in-candidate-scope",
      passed: pathChecks.every((check) => check.inScope),
      detail: "Proposed edit paths must stay within the implementation candidate file scope."
    },
    {
      name: "self-development-paths-allowed",
      passed: pathChecks.every((check) => check.allowedForSelfDevelopment),
      detail: "Self-development edits must stay within explicit Aegis implementation, test, workflow, schema, docs, skill, or root config paths."
    }
  ];
  const scopeMetadata = await buildRepoWriteScopeMetadata(run, pathChecks);
  const unsignedBundle = {
    version: "1.0" as const,
    actionType: "repo-write" as const,
    runId: run.id,
    repoPath: run.repoPath,
    scopeMetadata,
    summary: String(payload.summary ?? ""),
    rationale: dedupeStrings(Array.isArray(payload.rationale) ? payload.rationale : []),
    risks: dedupeStrings(Array.isArray(payload.risks) ? payload.risks : []),
    files: fileRecords,
    totals: {
      fileCount: fileRecords.length,
      contentBytes: totalBytes
    },
    unifiedDiff,
    verifier: {
      status: options.verifierStatus,
      code: options.verifierCode,
      artifact: "evals/verifier.txt"
    },
    checks
  };

  return {
    ...unsignedBundle,
    bundleHash: sha256(canonicalJson(unsignedBundle))
  };
}

export async function validateRepoWriteBundleOnDisposableCopy(
  run: RunRecord,
  workspace: WorkspaceManager,
  verifier: CommandVerifier,
  options: { signal?: AbortSignal; proposedEditsPath?: string } = {}
): Promise<RepoWriteValidationReport> {
  const proposedEdits = await readProposedEdits(run, workspace, options.proposedEditsPath);
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-repo-validate-"));
  const validationRepoPath = path.join(tempRoot, "repo");
  const commands = await resolveRepoWriteValidationCommands(run, proposedEdits.map((edit) => edit.path));
  const commandResults: RepoWriteValidationReport["commands"] = [];

  try {
    await copyRepoForValidation(run.repoPath, validationRepoPath);
    const setupCommands: RepoWriteValidationCommand[] = [
      { label: "initialize disposable git index", command: ["git", "init"] },
      { label: "snapshot disposable repo baseline", command: ["git", "add", "-A"] }
    ];
    for (const setupCommand of setupCommands) {
      const result = await verifier.run(setupCommand.command, validationRepoPath, {
        signal: options.signal,
        timeoutMs: 120_000,
        maxOutputBytes: 128 * 1024
      });
      commandResults.push({
        label: setupCommand.label,
        command: setupCommand.command,
        status: result.status,
        code: result.code,
        output: result.output
      });
      if (result.status !== "passed") {
        const checks = buildValidationChecks(commandResults);
        return {
          status: "failed",
          commands: commandResults,
          checks
        };
      }
    }

    await linkValidationNodeModules(run.repoPath, validationRepoPath);
    for (const edit of proposedEdits) {
      if (!isRelativeRepoPath(edit.path) || !isPathInsideRepo(run.repoPath, edit.path) || isGeneratedOrSensitivePath(edit.path)) {
        continue;
      }
      const targetPath = resolveWithin(validationRepoPath, edit.path);
      await fs.mkdir(path.dirname(targetPath), { recursive: true });
      await fs.writeFile(targetPath, editContentBuffer(edit));
    }

    for (const command of commands) {
      const result = await verifier.run(command.command, validationRepoPath, {
        signal: options.signal,
        timeoutMs: 120_000,
        maxOutputBytes: 128 * 1024
      });
      commandResults.push({
        label: command.label,
        command: command.command,
        status: result.status,
        code: result.code,
        output: result.output
      });
      if (result.status !== "passed") {
        break;
      }
    }

    const checks = buildValidationChecks(commandResults);
    return {
      status: checks.every((check) => check.passed) ? "passed" : "failed",
      commands: commandResults,
      checks
    };
  } catch (error) {
    commandResults.push({
      label: "prepare disposable repo validation",
      command: [],
      status: "failed",
      code: null,
      output: error instanceof Error ? error.message : String(error)
    });
    const checks = buildValidationChecks(commandResults);
    return {
      status: "failed",
      commands: commandResults,
      checks
    };
  } finally {
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
}

function renderRepoWriteValidationVerifierOutput(run: RunRecord, validation: RepoWriteValidationReport): string {
  const lines = [
    "Configured verifier ran on a disposable copy after applying the proposed patch.",
    "The active project checkout is verified after the approved patch bundle is applied.",
    `Repository: ${run.repoPath}`,
    `Validation status: ${validation.status}`,
    ""
  ];
  for (const command of validation.commands) {
    lines.push(`$ ${command.command.join(" ") || command.label}`);
    lines.push(`status=${command.status} code=${command.code ?? "error"} label=${command.label}`);
    if (command.output?.trim()) {
      lines.push(command.output.trim());
    }
    lines.push("");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

function fileChangesFromRepoWriteBundle(bundle: RepoWriteBundle, status: "proposed" | "pending-approval" | "applied" | "failed") {
  const operations = new Map(bundle.files.map((file) => [file.path, file.operation]));
  const parsed = parseUnifiedDiffFileChanges(bundle.unifiedDiff, status, operations);
  const byPath = new Set(parsed.map((change) => change.path));
  for (const file of bundle.files) {
    if (!byPath.has(file.path)) {
      parsed.push({
        path: file.path,
        additions: 0,
        deletions: 0,
        status,
        operation: file.operation
      });
    }
  }
  return parsed.sort((left, right) => left.path.localeCompare(right.path));
}

async function buildRepoWriteScopeMetadata(
  run: RunRecord,
  pathChecks: Array<{ path: string; generated: boolean; allowedForSelfDevelopment: boolean }>
): Promise<RepoWriteScopeMetadata> {
  const mode = run.workflowTemplateId === "self-development" ? "self-development" : "standard";
  const files = pathChecks.map((check) => {
    const riskLabels = classifyRepoWriteRiskLabels(check.path, check.generated);
    return {
      path: check.path,
      allowed: mode !== "self-development" || check.allowedForSelfDevelopment,
      blocked: check.generated || (mode === "self-development" && !check.allowedForSelfDevelopment),
      riskLabels
    };
  });
  const riskLabels = dedupeStrings(files.flatMap((file) => file.riskLabels));
  const baseGitCommit = await readGitCommit(run.repoPath);
  const baseGitTree = await readGitTree(run.repoPath);

  return {
    workflowTemplateId: run.workflowTemplateId,
    mode,
    baseGitCommit,
    baseGitTree,
    allowedPathRules:
      mode === "self-development"
        ? ["src/**", "tests/**", "workflows/**", "schemas/**", "docs/**", "skills/*.skill.json", "package.json", "package-lock.json", "tsconfig.json", "README.md"]
        : ["candidate file scope"],
    blockedPathRules: [".git/**", ".agent-harness/**", "node_modules/**", "dist/**", "coverage/**", ".env", ".env.local", "*.log"],
    requiredCommands: await resolveRepoWriteRequiredCommandLabels(run, pathChecks.map((check) => check.path)),
    rollbackNotes:
      mode === "self-development"
        ? ["Reject the approval checkpoint to leave the repo unchanged.", "If applied, revert the exact approved patch bundle or reset the touched files from git."]
        : ["Reject the approval checkpoint to leave the repo unchanged."],
    riskLabels,
    files
  };
}

async function resolveRepoWriteRequiredCommandLabels(run: RunRecord, changedPaths: string[] = []): Promise<string[]> {
  return (await resolveRepoWriteValidationCommands(run, changedPaths)).map((command) => command.command.join(" "));
}

async function resolveRepoWriteValidationCommands(run: RunRecord, changedPaths: string[] = []): Promise<RepoWriteValidationCommand[]> {
  const commands: RepoWriteValidationCommand[] = [];
  if (run.verifierCommand.length > 0) {
    commands.push({
      label: "configured verifier command after proposed patch",
      command: run.verifierCommand
    });
  }

  const packageScripts = await readPackageScripts(run.repoPath);
  if (packageScripts.has("build")) {
    commands.push({
      label: "package build after proposed patch",
      command: ["npm", "run", "build"]
    });
  }
  if (packageScripts.has("test")) {
    if (shouldRunPackageTestsForRepoWrite(run, changedPaths)) {
      commands.push({
        label: "package test after proposed patch",
        command: ["npm", "test"]
      });
    }
  }
  commands.push({
    label: "diff whitespace check after proposed patch",
    command: ["git", "diff", "--check"]
  });

  const seen = new Set<string>();
  return commands.filter((command) => {
    const key = command.command.join("\0");
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function shouldRunPackageTestsForRepoWrite(run: RunRecord, changedPaths: string[]): boolean {
  if (run.workflowTemplateId !== "self-development") {
    return true;
  }
  if (changedPaths.length === 0) {
    return true;
  }
  return !changedPaths.every(isDocumentationOnlyRepoWritePath);
}

function isDocumentationOnlyRepoWritePath(filePath: string): boolean {
  const normalized = filePath.replace(/\\/g, "/").replace(/^\.\/+/, "");
  return normalized === "README.md" || normalized.startsWith("docs/") || normalized.endsWith(".md");
}

async function readPackageScripts(repoPath: string): Promise<Set<string>> {
  try {
    const packageJson = JSON.parse(await fs.readFile(path.join(repoPath, "package.json"), "utf8")) as { scripts?: Record<string, unknown> };
    return new Set(Object.entries(packageJson.scripts ?? {}).filter(([, value]) => typeof value === "string").map(([key]) => key));
  } catch {
    return new Set();
  }
}

async function copyRepoForValidation(repoPath: string, validationRepoPath: string): Promise<void> {
  await fs.cp(repoPath, validationRepoPath, {
    recursive: true,
    verbatimSymlinks: true,
    filter: (source) => {
      const relative = path.relative(repoPath, source);
      if (!relative) {
        return true;
      }
      const firstSegment = relative.split(path.sep)[0];
      if ([".git", ".agent-harness", "node_modules", "dist", "coverage", "logs"].includes(firstSegment)) {
        return false;
      }
      const basename = path.basename(relative);
      return basename !== ".env" && basename !== ".env.local" && !basename.endsWith(".log");
    }
  });
}

async function linkValidationNodeModules(repoPath: string, validationRepoPath: string): Promise<void> {
  const sourceNodeModules = path.join(repoPath, "node_modules");
  const targetNodeModules = path.join(validationRepoPath, "node_modules");
  try {
    const stat = await fs.lstat(sourceNodeModules);
    if (!stat.isDirectory() && !stat.isSymbolicLink()) {
      return;
    }
  } catch {
    return;
  }

  try {
    await fs.symlink(sourceNodeModules, targetNodeModules, "dir");
  } catch {
    // Validation can still run commands that do not require local dependencies.
  }
}

function buildValidationChecks(commandResults: RepoWriteValidationReport["commands"]): RepoWriteValidationReport["checks"] {
  return commandResults.map((result) => ({
    name: `repo-write-validation:${slugifyCheckName(result.label)}`,
    passed: result.status === "passed",
    detail:
      result.status === "passed"
        ? `${result.command.join(" ")} passed.`
        : `${result.command.join(" ") || result.label} failed with exit code ${result.code ?? "error"}. ${firstOutputLine(result.output)}`
  }));
}

function slugifyCheckName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "command";
}

function firstOutputLine(output: string): string {
  const line = output.split("\n").map((item) => item.trim()).find((item) => item.length > 0);
  return line ?? "No output captured.";
}

async function buildUnifiedDiff(
  repoPath: string,
  edits: Array<{ path: string; content?: string; contentBase64?: string; encoding?: "utf8" | "base64" }>,
  workspace?: WorkspaceManager,
  run?: RunRecord
): Promise<string> {
  if (workspace && run && edits.some((edit) => isBinaryEdit(edit))) {
    const branchDiff = await workspace.readArtifact(run, "work/branch-diff.patch").catch(() => "");
    if (branchDiff && branchDiff.trim().length > 0 && !branchDiff.includes("(no diff output)")) {
      return branchDiff.trimEnd();
    }
  }

  const diffs: string[] = [];
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-diff-"));

  try {
    for (const edit of edits) {
      if (!isRelativeRepoPath(edit.path) || !isPathInsideRepo(repoPath, edit.path) || isGeneratedOrSensitivePath(edit.path)) {
        continue;
      }

      const beforePath = path.join(tempRoot, "before");
      const afterPath = path.join(tempRoot, "after");
      let beforeContent = Buffer.alloc(0);

      try {
        beforeContent = await fs.readFile(resolveWithin(repoPath, edit.path));
      } catch {
        beforeContent = Buffer.alloc(0);
      }

      await fs.writeFile(beforePath, beforeContent);
      await fs.writeFile(afterPath, editContentBuffer(edit));

      try {
        const { stdout } = await execFileAsync("diff", ["-u", "-L", `a/${edit.path}`, "-L", `b/${edit.path}`, beforePath, afterPath], {
          cwd: repoPath,
          maxBuffer: 1024 * 1024 * 4
        });
        if (stdout.trim().length > 0) {
          diffs.push(stdout.trimEnd());
        }
      } catch (error) {
        const stdout = typeof error === "object" && error !== null && "stdout" in error ? String(error.stdout) : "";
        if (stdout.trim().length > 0) {
          diffs.push(stdout.trimEnd());
          continue;
        }

        throw error;
      }
    }
  } finally {
    await fs.rm(tempRoot, { recursive: true, force: true });
  }

  return diffs.join("\n");
}

async function captureRepoDiff(repoPath: string, paths: string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync("git", ["-C", repoPath, "diff", "--", ...paths], {
      cwd: repoPath,
      maxBuffer: 1024 * 1024 * 4
    });
    return stdout || "(no diff output)";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

export function editContentBuffer(edit: { content?: string; contentBase64?: string }): Buffer {
  if (typeof edit.contentBase64 === "string") {
    return Buffer.from(edit.contentBase64, "base64");
  }
  return Buffer.from(edit.content ?? "", "utf8");
}

function sanitizeRepoWriteTextContent(content: string): string {
  return content.replace(/[ \t]+$/gm, "");
}

function isBinaryEdit(edit: { contentBase64?: string; encoding?: "utf8" | "base64" }): boolean {
  return edit.encoding === "base64" || typeof edit.contentBase64 === "string";
}

function isProbablyTextBuffer(content: Buffer): boolean {
  if (content.includes(0)) {
    return false;
  }
  const decoded = content.toString("utf8");
  return Buffer.from(decoded, "utf8").equals(content);
}

function sha256(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function canonicalJson(value: unknown): string {
  return JSON.stringify(sortJson(value));
}

function sortJson(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortJson);
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, entry]) => [key, sortJson(entry)])
    );
  }

  return value;
}

function findDuplicates(values: string[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();

  for (const value of values) {
    if (seen.has(value)) {
      duplicates.add(value);
    }
    seen.add(value);
  }

  return Array.from(duplicates).sort();
}

function isRelativeRepoPath(relativePath: string): boolean {
  return relativePath.length > 0 && !path.isAbsolute(relativePath) && !relativePath.split(/[\\/]/).includes("..");
}

function isPathInsideRepo(repoPath: string, relativePath: string): boolean {
  try {
    resolveWithin(repoPath, relativePath);
    return true;
  } catch {
    return false;
  }
}

function isGeneratedOrSensitivePath(relativePath: string): boolean {
  const normalized = relativePath.replaceAll("\\", "/");
  const segments = normalized.split("/");
  const blockedSegments = new Set([".git", ".agent-harness", "node_modules", "dist", "coverage"]);
  return (
    segments.some((segment) => blockedSegments.has(segment)) ||
    normalized === ".env" ||
    normalized === ".env.local" ||
    normalized.endsWith(".log")
  );
}

function stringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => String(item).trim())
      .filter((item) => item.length > 0);
  }
  const single = stringFromLooseInput(value);
  return single ? [single] : [];
}

function stringFromLooseInput(value: unknown): string | undefined {
  if (typeof value === "string") {
    return value.trim().length > 0 ? value.trim() : undefined;
  }
  if (Array.isArray(value)) {
    const joined = value
      .map((item) => String(item).trim())
      .filter((item) => item.length > 0)
      .join(" ");
    return joined.length > 0 ? joined : undefined;
  }
  return undefined;
}

function isAllowedSelfDevelopmentPath(relativePath: string): boolean {
  const normalized = relativePath.replaceAll("\\", "/");
  return (
    normalized.startsWith("src/") ||
    normalized.startsWith("tests/") ||
    normalized.startsWith("workflows/") ||
    normalized.startsWith("schemas/") ||
    normalized.startsWith("docs/") ||
    /^skills\/[^/]+\.skill\.json$/.test(normalized) ||
    ["package.json", "package-lock.json", "tsconfig.json", "README.md"].includes(normalized)
  );
}

function classifyRepoWriteRiskLabels(relativePath: string, blocked: boolean): string[] {
  const normalized = relativePath.replaceAll("\\", "/");
  const labels: string[] = [];

  if (blocked) {
    labels.push("generated-or-sensitive-blocked");
  }
  if (normalized.startsWith("src/")) {
    labels.push("harness-runtime");
  }
  if (
    normalized.startsWith("src/policy/") ||
    normalized.includes("approval") ||
    normalized.includes("finalize") ||
    normalized.includes("coding-stage-executor") ||
    normalized.endsWith(".workflow.json")
  ) {
    labels.push("policy-boundary");
  }
  if (normalized.startsWith("workflows/")) {
    labels.push("workflow-definition");
  }
  if (normalized.startsWith("tests/")) {
    labels.push("test-only");
  }
  if (normalized.startsWith("schemas/") || normalized === "src/shared/contracts.ts" || normalized === "src/shared/types.ts") {
    labels.push("schema-contract");
  }
  if (normalized.startsWith("docs/") || normalized === "README.md") {
    labels.push("documentation");
  }
  if (normalized === "package.json" || normalized === "package-lock.json") {
    labels.push("dependency-change");
  }
  if (normalized.startsWith("skills/") || normalized.startsWith("src/tools/") || normalized.includes("allowedTools")) {
    labels.push("self-extension-surface");
  }

  return dedupeStrings(labels);
}

async function readGitCommit(repoPath: string): Promise<string | undefined> {
  try {
    const result = await execFileAsync("git", ["rev-parse", "HEAD"], {
      cwd: repoPath,
      timeout: 5000,
      maxBuffer: 64 * 1024
    });
    const value = result.stdout.trim();
    return value.length > 0 ? value : undefined;
  } catch {
    return undefined;
  }
}

async function readGitTree(repoPath: string): Promise<string | undefined> {
  try {
    const result = await execFileAsync("git", ["rev-parse", "HEAD^{tree}"], {
      cwd: repoPath,
      timeout: 5000,
      maxBuffer: 64 * 1024
    });
    const value = result.stdout.trim();
    return value.length > 0 ? value : undefined;
  } catch {
    return undefined;
  }
}

export function isRepoWritePatchBundleEvidence(value: unknown): value is RepoWritePatchBundleApprovalEvidence {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { evidenceKind?: unknown }).evidenceKind === "repo-write-patch-bundle" &&
    typeof (value as { patchBundleHash?: unknown }).patchBundleHash === "string" &&
    Array.isArray((value as { files?: unknown }).files)
  );
}

function prioritizeCodingFiles(files: string[]): string[] {
  const preferred = files.filter((file) =>
    /^(src\/|tests\/|workflows\/|schemas\/|docs\/|package\.json|README\.md|tsconfig\.json)/.test(file)
  );
  return (preferred.length > 0 ? preferred : files).slice(0, 12);
}

export function selectCodingCandidateFiles(goal: string, files: string[], plan: string, plannerCandidateFiles: string[] = []): string[] {
  const available = new Set(files);
  const goalRelevant = goalRelevantFiles(goal).filter((file) => available.has(file));
  const plannerCandidates = plannerCandidateFiles.filter((file) => available.has(file));
  const planCandidates = extractBulletItems(plan, "## Candidate Files").filter((file) => available.has(file));
  const prioritized = prioritizeCodingFiles(files);
  return dedupeStrings([...goalRelevant, ...plannerCandidates, ...planCandidates, ...prioritized]).slice(0, 16);
}

function goalRelevantFiles(goal: string): string[] {
  const normalized = goal.toLowerCase();
  const files: string[] = [];
  if (/\b(ui|dashboard|menu|nav|navigation|panel|chat|shell|agent settings|agents?|models?|default models?)\b/.test(normalized)) {
    files.push(
      "src/api/shell-html.ts",
      "src/api/shell-js.ts",
      "src/api/shell-css.ts",
      "tests/shell-ui-api.test.ts",
      "tests/dashboard-assets.test.ts"
    );
  }
  if (/\b(session|sessions|conversation|conversations|title|name|rename|new session|conversation window)\b/.test(normalized)) {
    files.push(
      "src/orchestrator/service.ts",
      "src/api/server.ts",
      "src/api/shell-js.ts",
      "src/api/shell-html.ts",
      "src/shared/contracts.ts",
      "src/shared/types.ts",
      "src/db/database.ts",
      "tests/coordinator-api.test.ts",
      "tests/coordinator-routing.test.ts"
    );
  }
  if (/\b(agent profile|agent settings|permissions?|policy|tools?|skills?|default models?)\b/.test(normalized)) {
    files.push(
      "src/orchestrator/service.ts",
      "src/shared/contracts.ts",
      "src/shared/types.ts",
      "src/db/database.ts",
      "tests/runtime-policy-service.test.ts",
      "tests/capability-inventory.test.ts"
    );
  }
  if (/\b(workflow|self-development|coding implementation|coding-stage-executor|coding stage executor|delegation|task session)\b/.test(normalized)) {
    files.push(
      "workflows/coding-implementation.workflow.json",
      "workflows/self-development.workflow.json",
      "src/workflows/coding-stage-executor.ts",
      "src/orchestrator/service.ts",
      "tests/coding-stage-executor.test.ts",
      "tests/task-session-service.test.ts"
    );
  }
  return files;
}

function buildDeterministicEditProposal(_goal: string): CodingEditProposalPayload {
  return {
    summary: "No concrete repo edits were generated in deterministic mode.",
    rationale: ["Builtin mode keeps coding runs artifact-oriented unless a model-backed worker is configured."],
    risks: ["A repo mutation should not be trusted until a model-backed proposal or explicit human edit exists."],
    edits: []
  };
}

function normalizeEditCandidates(edits: CodingEdit[], repoPath?: string): CodingEdit[] {
  const repoRoot = repoPath ? path.resolve(repoPath).replace(/\\/g, "/").replace(/\/+$/, "") : "";
  return edits
    .map((edit): CodingEdit => ({
      path: normalizeTaskCardAllowedPath(edit.path, repoRoot),
      content: edit.content ?? "",
      contentBase64: edit.contentBase64,
      encoding: edit.encoding,
      rationale: edit.rationale?.trim()
    }))
    .filter((edit): edit is CodingEdit => edit.path.length > 0 && ((edit.content?.length ?? 0) > 0 || (edit.contentBase64?.length ?? 0) > 0));
}

function filterEditsToAllowedPaths(
  edits: CodingEdit[],
  allowedPaths: string[]
): CodingEdit[] {
  return edits.filter((edit) => pathMatchesAllowedPatterns(edit.path, allowedPaths));
}

function pathMatchesAllowedPatterns(filePath: string, allowedPatterns: string[]): boolean {
  return allowedPatterns.some((pattern) => pathMatchesAllowedPattern(filePath, pattern));
}

function pathMatchesAllowedPattern(filePath: string, allowedPattern: string): boolean {
  const normalizedPath = normalizeRepoRelativePath(filePath);
  const normalizedPattern = normalizeRepoRelativePath(allowedPattern);
  if (!normalizedPath || !normalizedPattern) {
    return false;
  }
  if (normalizedPattern === normalizedPath) {
    return true;
  }
  if (!normalizedPattern.includes("*")) {
    return false;
  }
  const escaped = normalizedPattern
    .split("**")
    .map((part) => part.split("*").map(escapeRegExp).join("[^/]*"))
    .join(".*");
  return new RegExp(`^${escaped}$`).test(normalizedPath);
}

function normalizeRepoRelativePath(value: string): string {
  return value.trim().replace(/\\/g, "/").replace(/^\.\/+/, "").replace(/\/+/g, "/");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function countLines(content: string): number {
  if (content.length === 0) {
    return 0;
  }
  return content.split("\n").length;
}

function looksLikeTruncatedLargeFileReplacement(beforeLineCount: number, afterLineCount: number): boolean {
  if (beforeLineCount < 500) {
    return false;
  }
  return afterLineCount < Math.max(50, Math.floor(beforeLineCount * 0.5));
}

function extractBulletItems(content: string, heading: string): string[] {
  const [, section = ""] = content.split(`${heading}\n`);
  return section
    .split("\n")
    .filter((line) => line.startsWith("- "))
    .map((line) => line.slice(2).trim())
    .filter(Boolean);
}
