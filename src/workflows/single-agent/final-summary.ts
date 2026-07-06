import { execFile } from "node:child_process";
import { promisify } from "node:util";

import {
  renderReportSectionMarkdown,
  type ReportSection
} from "../../report-automation";
import type { RunRecord } from "../../shared/types";
import type { TraceStore } from "../../trace";
import { TRACE_EVENT } from "../../trace/types";
import type { WorkspaceManager } from "../../workspace";
import { readPatchInspection, type PatchInspectionReport } from "./patch-inspection";
import type { SingleAgentEditProposalPayload } from "./verification";

const execFileAsync = promisify(execFile);
const REPO_WRITE_COMPLETION_CONTRACT_ARTIFACT = "evals/repo-write-completion-contract.json";

export interface RepoWriteCompletionGitState {
  available: boolean;
  headShort?: string;
  statusShort?: string;
  changedFiles: string[];
  notGitRepository?: boolean;
  error?: string;
}

export interface RepoWriteCompletionRequirements {
  commitEvidence: boolean;
  cleanWorktree: boolean;
}

export interface RepoWriteCompletionContract {
  version: "1.0";
  runId: string;
  requirements: RepoWriteCompletionRequirements;
  git: RepoWriteCompletionGitState;
  status: "satisfied" | "unmet" | "not_requested" | "unknown";
  findings: string[];
}

export async function buildAppliedPatchFinalSummary(
  run: RunRecord,
  workspace: WorkspaceManager,
  resultPayload: SingleAgentEditProposalPayload | undefined,
  appliedPatch: { files?: unknown[]; approvalId?: unknown; patchBundleHash?: unknown; appliedAt?: unknown },
  artifacts: string[]
): Promise<string> {
  const appliedFiles = Array.isArray(appliedPatch.files)
    ? appliedPatch.files.filter((file): file is string => typeof file === "string" && file.length > 0)
    : [];
  const patchInspection = await readPatchInspection(run, workspace);
  const completionContract = await readRepoWriteCompletionContract(run, workspace);
  const verificationArtifacts = artifacts.filter((artifact) =>
    [
      "evals/single-agent-verification.json",
      "evals/repo-write-validation.json",
      "evals/patch-inspection.json",
      REPO_WRITE_COMPLETION_CONTRACT_ARTIFACT,
      "evals/verifier.txt"
    ].includes(artifact)
  );
  return [
    "# Final Summary",
    "",
    "## Outcome",
    "- I applied the approved patch to the repository checkout.",
    `- Updated ${appliedFiles.length} file${appliedFiles.length === 1 ? "" : "s"}.`,
    `- Approval: ${appliedPatchApprovalSummary(appliedPatch)}.`,
    "",
    "## Updated Files",
    ...(appliedFiles.length > 0 ? appliedFiles.map((file) => `- ${file}`) : ["- No applied files were recorded."]),
    "",
    "## Verification",
    "- The patch bundle passed pre-approval validation.",
    "- The finalize step reapplied the approved bundle hash before writing files.",
    ...(verificationArtifacts.length > 0 ? verificationArtifacts.map((artifact) => `- ${artifact}`) : []),
    "",
    ...renderRepoWriteCompletionContractSummary(completionContract),
    "",
    ...renderPatchInspectionSummary(patchInspection, { patchAlreadyApplied: true }),
    "",
    "## Implementation Summary",
    appliedPatchImplementationSummary(resultPayload, run.goal),
    "",
    "## Artifacts",
    ...artifacts.map((artifact) => `- ${artifact}`)
  ].join("\n");
}

export async function publishRepoWriteCompletionContract(input: {
  run: RunRecord;
  workspace: WorkspaceManager;
  trace: TraceStore;
}): Promise<RepoWriteCompletionContract> {
  const { run, workspace, trace } = input;
  const git = await readRepoWriteCompletionGitState(run.repoPath);
  const contract = evaluateRepoWriteCompletionContract(run, git);
  await workspace.writeArtifact(run, REPO_WRITE_COMPLETION_CONTRACT_ARTIFACT, `${JSON.stringify(contract, null, 2)}\n`);
  trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: REPO_WRITE_COMPLETION_CONTRACT_ARTIFACT });
  return contract;
}

export function evaluateRepoWriteCompletionContract(
  run: Pick<RunRecord, "id" | "goal">,
  git: RepoWriteCompletionGitState
): RepoWriteCompletionContract {
  const requirements = repoWriteCompletionRequirementsFromGoal(run.goal);
  const findings: string[] = [];
  const hasRequirements = requirements.commitEvidence || requirements.cleanWorktree;
  const isClean = git.available && git.changedFiles.length === 0;

  if (requirements.commitEvidence) {
    if (!git.available) {
      findings.push(`Commit evidence was requested, but ${gitUnavailableFindingReason(git)}.`);
    } else if (!isClean) {
      findings.push(
        `Commit evidence was requested, but the approved repo-write left ${git.changedFiles.length} uncommitted changed file${git.changedFiles.length === 1 ? "" : "s"} in the repository checkout.`
      );
    }
  }

  if (requirements.cleanWorktree) {
    if (!git.available) {
      findings.push(`Clean worktree status was requested, but ${gitUnavailableFindingReason(git)}.`);
    } else if (!isClean) {
      findings.push(
        `Clean worktree status was requested, but git status --short reported ${git.changedFiles.length} changed file${git.changedFiles.length === 1 ? "" : "s"}.`
      );
    }
  }

  return {
    version: "1.0",
    runId: run.id,
    requirements,
    git,
    status: !hasRequirements ? "not_requested" : !git.available ? "unknown" : findings.length === 0 ? "satisfied" : "unmet",
    findings
  };
}

export function buildDefaultSingleAgentFinalSummary(resultMarkdown: string, artifacts: string[]): string {
  return [
    "# Final Summary",
    "",
    resultMarkdown.trim(),
    "",
    "## Artifacts",
    ...artifacts.map((artifact) => `- ${artifact}`)
  ].join("\n");
}

export async function publishSingleAgentReportSection(input: {
  run: RunRecord;
  workspace: WorkspaceManager;
  trace: TraceStore;
  reportSection: ReportSection;
}): Promise<string[]> {
  const { run, workspace, trace, reportSection } = input;
  await workspace.writeArtifact(run, "final/report-section.json", `${JSON.stringify(reportSection, null, 2)}\n`);
  await workspace.writeArtifact(run, "final/report-section.md", renderReportSectionMarkdown(reportSection));
  trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "final/report-section.json" });
  trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "final/report-section.md" });
  return ["final/report-section.json", "final/report-section.md"];
}

async function readRepoWriteCompletionContract(
  run: RunRecord,
  workspace: WorkspaceManager
): Promise<RepoWriteCompletionContract | undefined> {
  try {
    return JSON.parse(await workspace.readArtifact(run, REPO_WRITE_COMPLETION_CONTRACT_ARTIFACT)) as RepoWriteCompletionContract;
  } catch {
    return undefined;
  }
}

async function readRepoWriteCompletionGitState(repoPath: string): Promise<RepoWriteCompletionGitState> {
  try {
    const [headResult, statusResult] = await Promise.all([
      execFileAsync("git", ["-C", repoPath, "rev-parse", "--short", "HEAD"]),
      execFileAsync("git", ["-C", repoPath, "status", "--short"])
    ]);
    const statusShort = statusResult.stdout.trimEnd();
    return {
      available: true,
      headShort: headResult.stdout.trim(),
      statusShort,
      changedFiles: parseGitStatusShort(statusShort)
    };
  } catch (error) {
    const output = gitErrorOutput(error);
    const notGitRepository = /not a git repository/i.test(output);
    return {
      available: false,
      changedFiles: [],
      notGitRepository,
      error: notGitRepository ? "project is not a git repository" : output || "unknown error"
    };
  }
}

function gitErrorOutput(error: unknown): string {
  if (error && typeof error === "object") {
    const maybe = error as { message?: unknown; stderr?: unknown; stdout?: unknown };
    return [maybe.stderr, maybe.stdout, maybe.message]
      .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
      .join("\n")
      .trim();
  }
  return String(error || "").trim();
}

function gitUnavailableFindingReason(git: RepoWriteCompletionGitState): string {
  return git.notGitRepository
    ? "the project is not a git repository"
    : `git state could not be read: ${git.error ?? "unknown error"}`;
}

function repoWriteCompletionRequirementsFromGoal(goal: string): RepoWriteCompletionRequirements {
  const normalized = goal.toLowerCase();
  const forbidsCommit =
    /\bdo not (?:create )?(?:a )?commit\b/.test(normalized) ||
    /\bdon't (?:create )?(?:a )?commit\b/.test(normalized) ||
    /\bno commits?\b/.test(normalized) ||
    /\bwithout (?:creating )?(?:a )?commit\b/.test(normalized);
  return {
    commitEvidence: !forbidsCommit && (
      /\bcommit hash\b/.test(normalized) ||
      /\bcommitted\b/.test(normalized) ||
      /\bcreate (?:a )?commit\b/.test(normalized) ||
      /\bgit commit\b/.test(normalized) ||
      /\bcommit\b/.test(normalized)
    ),
    cleanWorktree:
      /\bclean worktree\b/.test(normalized) ||
      /\bworktree (?:is )?clean\b/.test(normalized) ||
      /\bclean working tree\b/.test(normalized) ||
      /\bgit status\b/.test(normalized) ||
      /\bstatus --short\b/.test(normalized)
  };
}

function parseGitStatusShort(statusShort: string): string[] {
  return statusShort
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function renderRepoWriteCompletionContractSummary(contract: RepoWriteCompletionContract | undefined): string[] {
  if (!contract) {
    return [
      "## Completion Contract",
      "- No structured repo-write completion contract was available."
    ];
  }

  const rows = [
    "## Completion Contract",
    `- Status: ${contract.status.replace("_", " ")}.`
  ];
  if (contract.requirements.commitEvidence) {
    rows.push(`- Commit evidence requested: ${contract.status === "satisfied" ? "satisfied" : "unmet"}.`);
  }
  if (contract.requirements.cleanWorktree) {
    rows.push(`- Clean worktree requested: ${contract.status === "satisfied" ? "satisfied" : "unmet"}.`);
  }
  if (!contract.requirements.commitEvidence && !contract.requirements.cleanWorktree) {
    rows.push("- No explicit git commit or clean-worktree requirement was detected.");
  }
  const gitRequirementRequested = contract.requirements.commitEvidence || contract.requirements.cleanWorktree;
  if (contract.git.available) {
    rows.push(`- Current HEAD: ${contract.git.headShort ?? "unknown"}.`);
    rows.push(`- git status --short: ${contract.git.statusShort ? `${contract.git.changedFiles.length} changed file(s)` : "clean"}.`);
  } else if (gitRequirementRequested) {
    rows.push(contract.git.notGitRepository
      ? "- Git state unavailable: project is not a git repository."
      : `- Git state unavailable: ${contract.git.error ?? "unknown error"}.`);
  }
  if (contract.findings.length > 0) {
    rows.push("", "## Unmet Completion Requirements", ...contract.findings.map((finding) => `- ${finding}`));
  }
  return rows;
}

function appliedPatchImplementationSummary(
  resultPayload: SingleAgentEditProposalPayload | undefined,
  fallback: string
): string {
  const summary = resultPayload?.summary?.trim();
  if (!summary) {
    return fallback;
  }
  if (/^branch-backed worker prepared repository edits in an isolated worktree\.?$/i.test(summary)) {
    return "Applied branch-backed repository edits captured from the isolated worktree.";
  }
  if (/^branch-backed worker prepared repository edits in an isolated temporary workspace\.?$/i.test(summary)) {
    return "Applied branch-backed repository edits captured from the isolated temporary workspace.";
  }
  if (/^recovered repository edits from the isolated branch after the model call failed or timed out\.?$/i.test(summary)) {
    return "Applied recovered branch-backed repository edits after validation.";
  }
  if (/^recovered repository edits from the isolated (?:git worktree|temporary workspace) after the model call failed or timed out\.?$/i.test(summary)) {
    return "Applied recovered branch-backed repository edits after validation.";
  }
  return summary;
}

function renderPatchInspectionSummary(report: PatchInspectionReport | undefined, options: { patchAlreadyApplied?: boolean } = {}): string[] {
  if (!report) {
    return [
      "## Inspection",
      "- No structured patch inspection artifact was available."
    ];
  }
  const recommendedNextSteps = options.patchAlreadyApplied
    ? report.recommendedNextSteps.filter((step) => !isPreApplyPatchRecommendation(step))
    : report.recommendedNextSteps;
  return [
    "## Inspection",
    `- Status: ${report.status.replace("_", " ")}.`,
    `- ${report.summary}`,
    ...(report.requestCoverage.explicitGoalPaths.length > 0
      ? [`- Explicit request paths inspected: ${report.requestCoverage.explicitGoalPaths.join(", ")}.`]
      : ["- No explicit file paths were named in the user request."]),
    ...(report.concerns.length > 0
      ? ["", "## Inspection Concerns", ...report.concerns.map((concern) => `- ${concern}`)]
      : []),
    ...(recommendedNextSteps.length > 0
      ? ["", "## Recommended Next Steps", ...recommendedNextSteps.map((step) => `- ${step}`)]
      : [])
  ];
}

function isPreApplyPatchRecommendation(step: string): boolean {
  return /\b(human approval|approve|approval)\b/i.test(step) && /\b(apply|applied|active checkout|repository checkout|branch diff|patch bundle)\b/i.test(step);
}

function appliedPatchApprovalSummary(appliedPatch: { approvalId?: unknown; appliedAt?: unknown }): string {
  const appliedAt = formatApprovalTimestamp(appliedPatch.appliedAt);
  return `repo-write approved and applied${appliedAt}. Review the approval history in Run details`;
}

function formatApprovalTimestamp(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) {
    return "";
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    return ` at ${raw}`;
  }
  const formatted = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short"
  }).format(parsed);
  return formatted ? ` at ${formatted}` : "";
}
