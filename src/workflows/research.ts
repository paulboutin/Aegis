import path from "node:path";

import { HarnessDatabase } from "../db/database";
import { RunRecord, TaskContract, WorkflowTemplate } from "../shared/types";
import { createTaskContract, resolveAgentProfile } from "./task-helpers";

export class ResearchWorkflow {
  public constructor(private readonly database: HarnessDatabase) {}

  public createPlannerTask(run: RunRecord, template: WorkflowTemplate): TaskContract {
    const taskTemplate = requireTaskTemplate(template, "researcher");
    return createTaskContract(
      this.database,
      run,
      "researcher",
      `Plan research execution. ${taskTemplate.objective}`,
      {
        goal: run.goal,
        repoPath: run.repoPath,
        promptProfile: "force"
      },
      ["plan.md", "tasks/research-plan.json"],
      ["filesystem:read", "workspace-write", "search:read", "model:generate", "repo:read"],
      {},
      {
        agentProfile: resolveAgentProfile(this.database, template, run, "researcher", "force")
      }
    );
  }

  public createResearcherTask(run: RunRecord, template: WorkflowTemplate): TaskContract {
    const taskTemplate = requireTaskTemplate(template, "researcher");
    return createTaskContract(
      this.database,
      run,
      "researcher",
      taskTemplate.objective,
      {
        goal: run.goal,
        repoPath: run.repoPath,
        promptProfile: "force"
      },
      ["research/evidence-log.md", "research/evidence-log.json"],
      ["filesystem:read", "workspace-write", "filesystem:workspace-write", "search:read", "model:generate", "research:ingest", "external-read"],
      {},
      {
        agentProfile: resolveAgentProfile(this.database, template, run, "researcher", "force")
      }
    );
  }

  public createSynthesizerTask(run: RunRecord, template: WorkflowTemplate): TaskContract {
    const taskTemplate = requireTaskTemplate(template, "synthesizer");
    return createTaskContract(
      this.database,
      run,
      "synthesizer",
      taskTemplate.objective,
      {
        goal: run.goal,
        promptProfile: "force"
      },
      ["research/memo.md", "research/memo.json"],
      ["filesystem:read", "workspace-write", "model:generate"],
      {},
      {
        agentProfile: resolveAgentProfile(this.database, template, run, "synthesizer", "force")
      }
    );
  }

  public createCitationVerifierTask(run: RunRecord, template: WorkflowTemplate): TaskContract {
    const taskTemplate = requireTaskTemplate(template, "citation-verifier");
    return createTaskContract(
      this.database,
      run,
      "citation-verifier",
      taskTemplate.objective,
      {
        goal: run.goal,
        promptProfile: "critic"
      },
      ["reviews/citation-review.md", "evals/research-verification.json", "evals/research-grounding.json"],
      ["filesystem:read", "workspace-write"],
      {
        type: "deterministic-research-review"
      },
      {
        agentProfile: resolveAgentProfile(this.database, template, run, "citation-verifier", "critic")
      }
    );
  }

  public createRepairTask(run: RunRecord, template: WorkflowTemplate): TaskContract {
    const taskTemplate = requireTaskTemplate(template, "repairer");
    return createTaskContract(
      this.database,
      run,
      "repairer",
      taskTemplate.objective,
      {
        goal: run.goal,
        repairAttempt: run.repairCount,
        promptProfile: "critic"
      },
      [
        "research/evidence-log.md",
        "research/evidence-log.json",
        "research/memo.md",
        "research/memo.json",
        `repairs/research-repair-${run.repairCount}.json`
      ],
      ["filesystem:read", "workspace-write", "model:generate"],
      {},
      {
        agentProfile: resolveAgentProfile(this.database, template, run, "repairer", "critic")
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
      ["filesystem:read", "workspace-write", "external-write"],
      {},
      {
        agentProfile: resolveAgentProfile(this.database, template, run, "reviewer", "critic")
      }
    );
  }

  public buildFinalSummary(run: RunRecord, artifacts: string[], findings: string[]): string {
    return [
      "# Final Summary",
      "",
      `Goal: ${researchSummaryGoal(run.goal)}`,
      "",
      "## Outcome",
      "- Research workflow completed successfully.",
      "- Evidence, memo, citation review, and final summary artifacts were produced through task execution adapters.",
      "- Deterministic citation coverage, grounding, and weakness-disclosure checks passed.",
      "",
      "## Findings",
      ...findings.map((finding) => `- ${finding}`),
      "",
      "## Artifacts",
      ...artifacts.map((artifact) => `- ${artifact}`),
      "",
      "## Follow-ups",
      run.requestExternalWrite
        ? "- External distribution remains approval-gated."
        : "- Memo is ready for local inspection."
    ].join("\n");
  }

  public finalSummaryPath(): string {
    return path.join("final", "summary.md");
  }
}

function researchSummaryGoal(goal: string): string {
  const cleaned = stripResearchGoalInstructions(goal)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !/^[-*]\s/.test(line) && !/^https?:\/\//i.test(line));
  return cleaned[0] ?? "Selected research sources";
}

function stripResearchGoalInstructions(goal: string): string {
  let value = String(goal || "").trim();
  value = value.split(/\n\n---\nResearch response requirements:/i)[0] ?? value;
  value = value.replace(/\nRequirements:[\s\S]*$/i, "");
  value = value.replace(/\nSelected web links:[\s\S]*$/i, "");
  value = value.replace(/\nSelected files:[\s\S]*$/i, "");
  value = value.replace(/\nAttached files provided by the user:[\s\S]*$/i, "");
  return value.trim();
}

function requireTaskTemplate(template: WorkflowTemplate, role: string) {
  const taskTemplate = template.taskTemplates.find((candidate) => candidate.role === role);

  if (!taskTemplate) {
    throw new Error(`Workflow template ${template.id} is missing role ${role}.`);
  }

  return taskTemplate;
}
