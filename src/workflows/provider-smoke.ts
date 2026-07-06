import path from "node:path";

import { HarnessDatabase } from "../db/database";
import { RunRecord, TaskContract, WorkflowTemplate } from "../shared/types";
import { createTaskContract, resolveAgentProfile } from "./task-helpers";

export class ProviderSmokeWorkflow {
  public constructor(private readonly database: HarnessDatabase) {}

  public createSmokeTask(run: RunRecord, template: WorkflowTemplate): TaskContract {
    const taskTemplate = requireTaskTemplate(template, "provider-smoke");
    return createTaskContract(
      this.database,
      run,
      "provider-smoke",
      taskTemplate.objective,
      {
        goal: run.goal,
        workerProvider: run.workerProvider,
        workerModel: run.workerModel ?? null
      },
      ["provider-smoke/result.json", "provider-smoke/result.md"],
      ["workspace-write", "filesystem:read", "model:generate"],
      {},
      {
        agentProfile: resolveAgentProfile(this.database, template, run, "provider-smoke", "balanced")
      }
    );
  }

  public createVerifierTask(run: RunRecord, template: WorkflowTemplate): TaskContract {
    const taskTemplate = requireTaskTemplate(template, "verifier");
    return createTaskContract(
      this.database,
      run,
      "verifier",
      taskTemplate.objective,
      {
        goal: run.goal,
        workerProvider: run.workerProvider,
        workerModel: run.workerModel ?? null
      },
      ["evals/provider-smoke-verification.json"],
      ["filesystem:read", "workspace-write"],
      {
        type: "provider-smoke"
      },
      {
        agentProfile: resolveAgentProfile(this.database, template, run, "verifier", "critic")
      }
    );
  }

  public finalSummaryPath(): string {
    return path.join("final", "summary.md");
  }
}

function requireTaskTemplate(template: WorkflowTemplate, role: string) {
  const taskTemplate = template.taskTemplates.find((candidate) => candidate.role === role);

  if (!taskTemplate) {
    throw new Error(`Workflow template ${template.id} is missing role ${role}.`);
  }

  return taskTemplate;
}
