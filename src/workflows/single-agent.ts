import path from "node:path";

import { HarnessDatabase } from "../db/database";
import { RunRecord, TaskContract, WorkflowTemplate } from "../shared/types";
import { createTaskContract, resolveAgentProfile } from "./task-helpers";

export class SingleAgentWorkflow {
  public constructor(private readonly database: HarnessDatabase) {}

  public createAgentTask(run: RunRecord, template: WorkflowTemplate): TaskContract {
    const role = template.roles.includes("coding-agent")
      ? "coding-agent"
      : template.roles.includes("analysis-agent")
        ? "analysis-agent"
        : template.roles[0];
    const taskTemplate = template.taskTemplates.find((candidate) => candidate.role === role);
    if (!taskTemplate) {
      throw new Error(`Workflow template ${template.id} is missing role ${role}.`);
    }

    const agentProfile = resolveAgentProfile(this.database, template, run, role, "balanced");

    return createTaskContract(
      this.database,
      run,
      role,
      objectiveForSingleAgentTask(role, taskTemplate.objective, run.goal),
      {
        goal: run.goal,
        repoPath: run.repoPath,
        promptProfile: "balanced"
      },
      expectedOutputsForSingleAgentRole(role, run.requestExternalWrite),
      toolAllowlistForSingleAgentRole(role, agentProfile.toolAllowlist),
      {},
      {
        agentProfile
      }
    );
  }

  public finalSummaryPath(): string {
    return path.join("final", "summary.md");
  }
}

function expectedOutputsForSingleAgentRole(role: string, requestExternalWrite: boolean): string[] {
  if (role === "report-synthesizer") {
    return ["report/risk-fix-order.json", "report/reportops-score-summary.json", "work/result.md", "work/result.json"];
  }
  if (role === "browser-qa") {
    return ["qa/report.md", "qa/report.json", "qa/findings.json", "qa/evidence-manifest.json"];
  }
  if (role === "ux-auditor") {
    return [
      "ux/app-map.json",
      "ux/app-map.md",
      "ux/task-paths.json",
      "ux/task-runs.json",
      "ux/usability-matrix.json",
      "ux/accessibility-checks.json",
      "ux/screenshot-policy.json",
      "qa/report.md",
      "qa/report.json",
      "qa/findings.json",
      "qa/evidence-manifest.json"
    ];
  }
  if (isCodeQaRole(role)) {
    return [
      "source/source-manifest.json",
      "quality/preflight-summary.json",
      "quality/preflight-summary.md",
      "security/report.md",
      "security/report.json",
      "security/findings.json",
      "security/evidence-manifest.json",
      "quality/report.md",
      "quality/report.json",
      "quality/findings.json",
      "quality/evidence-manifest.json",
      "handoffs/security-reviewer.json",
      "handoffs/dependency-risk-reviewer.json",
      "handoffs/code-quality-reviewer.json"
    ];
  }
  if (role === "coding-agent" && requestExternalWrite) {
    return ["work/result.md", "work/result.json", "work/proposed-edits.json"];
  }
  return ["work/result.md", "work/result.json"];
}

function toolAllowlistForSingleAgentRole(role: string, profileToolAllowlist?: string[]): string[] {
  const base = toolAllowlistForSingleAgentRoleFallback(role);
  return Array.from(new Set([...base, ...(profileToolAllowlist ?? [])]));
}

function toolAllowlistForSingleAgentRoleFallback(role: string): string[] {
  if (role === "report-synthesizer") {
    return ["filesystem:read", "workspace-write", "model:generate"];
  }
  if (role === "browser-qa") {
    return ["filesystem:read", "workspace-write", "model:generate", "browser:control", "browser:screenshot", "browser:dom", "browser:console", "browser:network", "runtime:verify-local", "verifier:command", "vision:analyze"];
  }
  if (role === "ux-auditor") {
    return [
      "filesystem:read",
      "workspace-write",
      "model:generate",
      "browser:control",
      "browser:screenshot",
      "browser:dom",
      "browser:console",
      "browser:network",
      "runtime:verify-local",
      "verifier:command",
      "vision:analyze",
      "ux:app-map",
      "ux:task-run",
      "ux:heuristic-eval",
      "ux:accessibility",
      "ux:screenshot-policy"
    ];
  }
  if (isCodeQaRole(role)) {
    return ["filesystem:read", "workspace-write", "model:generate", "repo:read", "repo:check", "verifier:command"];
  }
  if (role === "coding-agent") {
    return ["filesystem:read", "workspace-write", "model:generate", "repo:read"];
  }
  return ["filesystem:read", "workspace-write", "model:generate"];
}

function objectiveForSingleAgentTask(role: string, templateObjective: string, goal: string): string {
  if (role !== "coding-agent" && role !== "analysis-agent") {
    return templateObjective;
  }
  const trimmedGoal = goal.trim();
  if (!trimmedGoal) {
    return templateObjective;
  }
  const boundedGoal = trimmedGoal.length > 1800 ? `${trimmedGoal.slice(0, 1800).trim()}...` : trimmedGoal;
  const verb = role === "coding-agent" ? "Deliver the requested code change" : "Inspect and answer the requested analysis";
  return `${verb}: ${boundedGoal}`;
}

function isCodeQaRole(role: string): boolean {
  return role === "static-analysis-qa" || role === "security-reviewer" || role === "code-quality-reviewer" || role === "dependency-risk-reviewer";
}
