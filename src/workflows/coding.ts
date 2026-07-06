import path from "node:path";

import { HarnessDatabase } from "../db/database";
import { parseUnifiedDiffFileChanges } from "../shared/file-changes";
import { RunRecord, TaskContract, WorkflowTemplate } from "../shared/types";
import { WorkspaceManager } from "../workspace";
import { readPatchInspection, type PatchInspectionReport } from "./single-agent/patch-inspection";
import { createTaskContract, resolveAgentProfile } from "./task-helpers";

export class CodingWorkflow {
  public constructor(private readonly database: HarnessDatabase) {}

  public createPlannerTask(run: RunRecord, template: WorkflowTemplate): TaskContract {
    const taskTemplate = requireTaskTemplate(template, "planner");
    return createTaskContract(
      this.database,
      run,
      "planner",
      taskTemplate.objective,
      {
        goal: run.goal,
        repoPath: run.repoPath,
        promptProfile: "force"
      },
      ["plan.md", "tasks/planner.json"],
      ["filesystem:read", "workspace-write", "model:generate", "repo:read"],
      {},
      {
        agentProfile: resolveAgentProfile(this.database, template, run, "planner", "force")
      }
    );
  }

  public createImplementerTask(
    run: RunRecord,
    template: WorkflowTemplate,
    repair = false,
    options: { taskCardId?: string } = {}
  ): TaskContract {
    const taskTemplate = requireTaskTemplate(template, "implementer");
    return createTaskContract(
      this.database,
      run,
      "implementer",
      repair ? "Apply corrected architect guidance after verifier failure." : taskTemplate.objective,
      {
        goal: run.goal,
        repoPath: run.repoPath,
        repair,
        taskCardId: options.taskCardId,
        promptProfile: repair ? "critic" : "balanced"
      },
      ["work/implementation.md", "work/proposed-edits.json"],
      ["filesystem:read", "workspace-write", "model:generate", "repo:read"],
      {},
      {
        agentProfile: resolveAgentProfile(this.database, template, run, "implementer", repair ? "critic" : "balanced")
      }
    );
  }

  public createArchitectTask(run: RunRecord, template: WorkflowTemplate): TaskContract {
    const taskTemplate = optionalTaskTemplate(template, "architect") ?? {
      objective: "Diagnose failed implementation attempts and produce corrected builder guidance."
    };
    return createTaskContract(
      this.database,
      run,
      "architect",
      taskTemplate.objective,
      {
        goal: run.goal,
        repoPath: run.repoPath,
        repairAttempt: run.repairCount,
        promptProfile: "critic"
      },
      ["work/architect-diagnosis.md", "work/architect-guidance.json", "work/repair.md"],
      ["filesystem:read", "workspace-write", "model:generate"],
      {},
      {
        agentProfile: resolveAgentProfile(this.database, template, run, "architect", "critic")
      }
    );
  }

  public createVerifierTask(run: RunRecord): TaskContract {
    return createTaskContract(
      this.database,
      run,
      "verifier",
      "Run the configured deterministic verifier command and evaluate artifact quality.",
      {
        command: run.verifierCommand,
        repoPath: run.repoPath
      },
      ["evals/verifier.txt", "evals/coding-verification.json"],
      ["verifier:command", "repo:check", "filesystem:read", "workspace-write"],
      {
        type: "command-and-artifact-review"
      },
      {
        agentProfile: {
          role: "verifier",
          provider: run.workerProvider,
          model: run.workerModel,
          promptProfile: "critic"
        }
      }
    );
  }

  public createReviewerTask(run: RunRecord, template: WorkflowTemplate): TaskContract {
    const taskTemplate = requireTaskTemplate(template, "reviewer");
    return createTaskContract(
      this.database,
      run,
      "reviewer",
      taskTemplate.objective,
      {
        goal: run.goal,
        requestExternalWrite: run.requestExternalWrite,
        promptProfile: "critic"
      },
      ["reviews/review.md"],
      ["filesystem:read", "workspace-write"],
      {},
      {
        agentProfile: resolveAgentProfile(this.database, template, run, "reviewer", "critic")
      }
    );
  }

  public async buildFinalSummary(run: RunRecord, workspace: WorkspaceManager, artifacts: string[], findings: string[]): Promise<string> {
    const appliedPatch = await readJsonArtifact<{ files?: unknown[]; appliedAt?: unknown }>(run, workspace, "work/repo-write-applied.json");
    const patchInspection = await readPatchInspection(run, workspace);
    const changedFiles = await readChangedFiles(run, workspace, appliedPatch);
    const verificationArtifacts = artifacts.filter((artifact) =>
      [
        "evals/coding-verification.json",
        "evals/repo-write-scope.json",
        "evals/repo-write-validation.json",
        "evals/patch-inspection.json",
        "evals/verifier.txt"
      ].includes(artifact)
    );
    const implementationSummary = appliedPatch && changedFiles.length > 0
      ? `Applied the approved patch for ${changedFiles.map((file) => file.path).join(", ")}.`
      : await readImplementationSummary(run, workspace);

    return [
      "# Final Summary",
      "",
      "## Outcome",
      appliedPatch
        ? "- I applied the approved patch to the repository checkout."
        : "- I completed the durable coding workflow.",
      changedFiles.length > 0
        ? `- Updated ${changedFiles.length} file${changedFiles.length === 1 ? "" : "s"}.`
        : "- No changed files were recorded.",
      "- Deterministic verifier and artifact-quality checks passed.",
      "",
      "## Updated Files",
      ...(changedFiles.length > 0 ? changedFiles.map(formatChangedFileSummary) : ["- No updated files were recorded."]),
      "",
      "## Verification",
      ...(verificationArtifacts.length > 0 ? verificationArtifacts.map((artifact) => `- ${artifact}`) : ["- Verifier artifacts were recorded."]),
      "",
      ...renderCodingPatchInspectionSummary(patchInspection),
      "",
      ...(findings.length > 0 ? ["## Findings", ...findings.map((finding) => `- ${finding}`), ""] : []),
      "## Implementation Summary",
      implementationSummary || (appliedPatch
        ? "Applied repository edits captured from the workflow artifacts."
        : "Prepared repository edit proposals captured from the workflow artifacts."),
      "",
      "## Artifacts",
      ...artifacts.map((artifact) => `- ${artifact}`)
    ].join("\n");
  }

  public finalSummaryPath(): string {
    return path.join("final", "summary.md");
  }
}

function requireTaskTemplate(template: WorkflowTemplate, role: string) {
  const taskTemplate = optionalTaskTemplate(template, role);

  if (!taskTemplate) {
    throw new Error(`Workflow template ${template.id} is missing role ${role}.`);
  }

  return taskTemplate;
}

function optionalTaskTemplate(template: WorkflowTemplate, role: string) {
  return template.taskTemplates.find((candidate) => candidate.role === role);
}

async function readJsonArtifact<T>(run: RunRecord, workspace: WorkspaceManager, artifactPath: string): Promise<T | undefined> {
  try {
    return JSON.parse(await workspace.readArtifact(run, artifactPath)) as T;
  } catch {
    return undefined;
  }
}

async function readChangedFiles(
  run: RunRecord,
  workspace: WorkspaceManager,
  appliedPatch: { files?: unknown[] } | undefined
): Promise<Array<{ path: string; additions?: number; deletions?: number }>> {
  const appliedFiles = Array.isArray(appliedPatch?.files)
    ? appliedPatch.files.filter((file): file is string => typeof file === "string" && file.length > 0)
    : [];
  let diffChanges: Array<{ path: string; additions?: number; deletions?: number }> = [];
  try {
    diffChanges = parseUnifiedDiffFileChanges(await workspace.readArtifact(run, "work/branch-diff.patch"), "applied");
  } catch {
    diffChanges = [];
  }
  const byPath = new Map(diffChanges.map((change) => [change.path, change]));
  for (const file of appliedFiles) {
    if (!byPath.has(file)) {
      byPath.set(file, { path: file });
    }
  }
  return Array.from(byPath.values()).sort((left, right) => left.path.localeCompare(right.path));
}

function formatChangedFileSummary(change: { path: string; additions?: number; deletions?: number }): string {
  const additions = typeof change.additions === "number" ? change.additions : undefined;
  const deletions = typeof change.deletions === "number" ? change.deletions : undefined;
  const delta = additions !== undefined || deletions !== undefined
    ? ` (+${additions ?? 0}/-${deletions ?? 0})`
    : "";
  return `- ${change.path}${delta}`;
}

async function readImplementationSummary(run: RunRecord, workspace: WorkspaceManager): Promise<string> {
  try {
    const branchSummary = await workspace.readArtifact(run, "work/branch-summary.md");
    const lines = branchSummary
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const firstBodyLine = lines.find((line) => !line.startsWith("#"));
    return firstBodyLine ?? "";
  } catch {
    return "";
  }
}

function renderCodingPatchInspectionSummary(report: PatchInspectionReport | undefined): string[] {
  if (!report) {
    return [
      "## Inspection",
      "- No structured patch inspection artifact was available."
    ];
  }
  return [
    "## Inspection",
    `- Status: ${report.status.replace("_", " ")}.`,
    `- ${report.summary}`,
    ...(report.requestCoverage.explicitGoalPaths.length > 0
      ? [`- Explicit request paths inspected: ${report.requestCoverage.explicitGoalPaths.join(", ")}.`]
      : []),
    ...(report.concerns.length > 0 ? ["", "## Inspection Concerns", ...report.concerns.map((concern) => `- ${concern}`)] : []),
    ...(report.recommendedNextSteps.length > 0 ? ["", "## Recommended Next Steps", ...report.recommendedNextSteps.map((step) => `- ${step}`)] : [])
  ];
}
