import { HarnessDatabase } from "../db/database";
import { makeId } from "../shared/id";
import { nowIso } from "../shared/time";
import { RunRecord, TaskContract, TaskVerifierConfig, WorkflowTemplate } from "../shared/types";

export interface EffectiveAgentProfile {
  role: string;
  provider: string;
  model?: string;
  promptProfile?: string;
  toolAllowlist?: string[];
  approvalPolicyClass?: string;
  allowedPolicyClasses?: string[];
  skillIds?: string[];
}

export function createTaskContract(
  database: HarnessDatabase,
  run: RunRecord,
  role: string,
  objective: string,
  inputs: Record<string, unknown>,
  expectedOutputs: string[],
  toolAllowlist: string[],
  verifier: TaskVerifierConfig = {},
  options: {
    agentProfile?: EffectiveAgentProfile;
  } = {}
): TaskContract {
  const timestamp = nowIso();
  const task: TaskContract = {
    id: makeId("task"),
    runId: run.id,
    role,
    objective,
    inputs: options.agentProfile ? { ...inputs, agentProfile: options.agentProfile } : inputs,
    expectedOutputs,
    toolAllowlist,
    budget: {
      tokens: 0,
      milliseconds: 0
    },
    verifier,
    stopConditions: ["stage-complete", "run-paused", "run-canceled"],
    escalationRules: [],
    status: "pending",
    createdAt: timestamp,
    updatedAt: timestamp
  };

  database.createTask(task);
  return task;
}

export function resolveAgentProfile(
  database: HarnessDatabase,
  template: WorkflowTemplate,
  run: RunRecord,
  role: string,
  promptProfile?: string
): EffectiveAgentProfile {
  const configured = template.agentProfiles?.find((profile) => profile.role === role);
  const registry = database.findAgentProfileForTask(template.id, role);
  const knownProfiles = database.listAgentProfiles({ role }).filter((profile) => profile.workflowTemplateId === template.id || !profile.workflowTemplateId);
  if (!registry && knownProfiles.length > 0) {
    throw new Error(`No active agent profile is available for ${template.id} / ${role}.`);
  }
  const profile = registry ?? configured;
  const explicitRunWorker = run.modelRoutingDecision?.explicitOverride === true;

  return {
    role,
    provider: explicitRunWorker ? run.workerProvider : profile?.provider ?? run.workerProvider,
    model: explicitRunWorker ? run.workerModel : profile?.model ?? run.workerModel,
    promptProfile: profile?.promptProfile ?? promptProfile,
    toolAllowlist: mergeProfileToolAllowlist(profile?.toolAllowlist, template.allowedTools),
    approvalPolicyClass: profile?.approvalPolicyClass,
    allowedPolicyClasses: profile?.allowedPolicyClasses ?? inferAllowedPolicyClasses(profile?.approvalPolicyClass),
    skillIds: profile?.skillIds ?? []
  };
}

function mergeProfileToolAllowlist(configured: string[] | undefined, templateAllowedTools: string[]): string[] | undefined {
  const merged = Array.from(new Set([...(configured ?? []), ...templateAllowedTools]));
  return merged.length > 0 ? merged : undefined;
}

function inferAllowedPolicyClasses(approvalPolicyClass: string | undefined): string[] {
  const classes = new Set<string>(["read-only", "write-to-workspace"]);
  if (approvalPolicyClass) {
    classes.add(approvalPolicyClass);
  }
  return Array.from(classes);
}

export function getRepairPolicyMaxAttempts(template: WorkflowTemplate, fallback: number): number {
  return template.repairPolicy?.maxAttempts ?? fallback;
}
