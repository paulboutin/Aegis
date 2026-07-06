import path from "node:path";

import { RunRecord, TaskContract } from "../src/shared/types";

export function createGatewayFixture(
  baseDir: string,
  workerProvider: RunRecord["workerProvider"],
  workerModel: string
): { run: RunRecord; task: TaskContract } {
  const timestamp = new Date().toISOString();
  const runId = `run_${workerProvider.replace(/[^a-z0-9]/gi, "_")}`;
  const run: RunRecord = {
    id: runId,
    workflowTemplateId: "research-memo",
    workerProvider,
    workerModel,
    status: "running",
    currentStage: "plan",
    goal: "Exercise provider gateway.",
    workspacePath: path.join(baseDir, ".agent-harness", "runs", runId),
    repoPath: path.join(baseDir, "repo"),
    verifierCommand: ["node", "-e", "process.exit(0)"],
    requestExternalWrite: false,
    repairCount: 0,
    displayName: "provider gateway",
    createdAt: timestamp,
    updatedAt: timestamp
  };
  const task: TaskContract = {
    id: `task_${workerProvider.replace(/[^a-z0-9]/gi, "_")}`,
    runId: run.id,
    role: "researcher",
    objective: "Exercise provider gateway.",
    inputs: {},
    expectedOutputs: [],
    toolAllowlist: ["model:generate"],
    budget: {},
    verifier: {},
    stopConditions: [],
    escalationRules: [],
    status: "running",
    createdAt: timestamp,
    updatedAt: timestamp
  };

  return { run, task };
}
