import type { CoordinatorAction, CoordinatorActionPlan, CoordinatorPlanStep } from "../shared/types";
import { collectCoordinatorActionPlanReferences } from "./coordinator-action-references";

export const COORDINATOR_PLAN_CREATE_REQUIRES_STEPS_ERROR =
  "coordinator-plan-create must include at least one task-card step when creating an actionable implementation/task-card plan.";
export const COORDINATOR_SMALL_WORK_MUST_BYPASS_DURABLE_PLAN_ERROR =
  "Narrow direct work must queue single-agent work instead of creating or updating a durable plan.";

export type CoordinatorRecoveryPlaybook = {
  id: "timeout" | "no-artifacts" | "stale-artifact-refs" | "unknown-plan-ids" | "unknown-step-ids" | "duplicate-work";
  title: string;
  trigger: string;
  nextAction: string;
  deterministic: boolean;
};

export function isCoordinatorGitAction(
  action: CoordinatorAction
): action is Extract<CoordinatorAction, { type: "git-plan" | "git-clone" | "git-init" | "git-remote-add" | "git-commit" | "git-push" | "git-branch" | "git-pr-create" }> {
  return action.type === "git-plan" ||
    action.type === "git-clone" ||
    action.type === "git-init" ||
    action.type === "git-remote-add" ||
    action.type === "git-commit" ||
    action.type === "git-push" ||
    action.type === "git-branch" ||
    action.type === "git-pr-create";
}

export function shouldRepairCoordinatorValidationErrors(errors: string[]): boolean {
  return errors.some(
    (error) =>
      error === "Artifact references require at least one run reference or active run." ||
      error === "Action plan requires approval but does not reference or present an approval checkpoint, and it does not queue or delegate work that can create one." ||
      error === "Plan requires approval but does not reference or present an approval checkpoint, and it does not queue or delegate work that can create one." ||
      error === "Action plan asks for approval without a real pending approval checkpoint, and it does not queue or delegate work that can create one." ||
      error === "Plan asks for approval without a real pending approval checkpoint, and it does not queue or delegate work that can create one." ||
      error === "Action plan declares write or approval-gated risk but only contains conversational actions; queue, delegate, control active work, or make the plan read-only." ||
      error === "Plan declares write or approval-gated risk but only contains conversational actions; queue, delegate, control active work, or make the plan read-only." ||
      error === "Repo-write work from an existing durable coordinator plan must use coordinator-plan-delegate instead of queue-run so accepted plan artifacts and task cards are the source of truth." ||
      error === "Repo-write work from an existing durable plan must use coordinator-plan-delegate instead of queue-run so accepted plan artifacts and task cards are the source of truth." ||
      error === "Durable coordinator plan updates must use coordinator-plan-update instead of only answering with plan text." ||
      error === "Durable plan updates must use coordinator-plan-update instead of only answering with plan text." ||
      error === COORDINATOR_SMALL_WORK_MUST_BYPASS_DURABLE_PLAN_ERROR ||
      error === "coordinator-plan-update must include at least one changed field; no-op plan updates are not allowed." ||
      error === "coordinator-plan-delegate must include explicit stepIds; empty stepIds would delegate the whole plan." ||
      error === COORDINATOR_PLAN_CREATE_REQUIRES_STEPS_ERROR ||
      error.startsWith("coordinator-plan-delegate references unknown stepIds:") ||
      error.startsWith("coordinator plan step ") ||
      error.startsWith("plan step ") ||
      error.startsWith("Referenced coordinator plan does not exist:") ||
      error.startsWith("Referenced plan does not exist:") ||
      error.startsWith("Coordinator plan not found:") ||
      error.startsWith("Plan not found:") ||
      error.startsWith("Read-only planning-context inspection should stay in the coordinator") ||
      error.startsWith("Read-only planning-context inspection should stay here") ||
      error.startsWith("Cannot prepare git clone action:") ||
      error === "git-commit requires includeAll=true or at least one explicit path." ||
      error === "Planning choice questions must use planning-interview instead of plain numbered answer text." ||
      error.startsWith("Referenced conversation event does not exist in this conversation:") ||
      error.startsWith("Referenced run does not exist:") ||
      error.startsWith("Referenced approval does not exist:") ||
      error.startsWith("Referenced artifact does not exist in the referenced run context:")
  );
}

export function coordinatorValidationProgressSummary(errors: string[]): string {
  const normalized = errors.map((error) => error.trim()).filter(Boolean);
  if (normalized.length === 0) {
    return "I'm adjusting the plan after validation errors.";
  }
  if (normalized.some((error) => error.startsWith("Referenced conversation event does not exist in this conversation:"))) {
    return "I found a stale conversation event reference, so I'm removing that reference and rebuilding the plan.";
  }
  if (normalized.some((error) => error.startsWith("Referenced run does not exist:"))) {
    return "I found a stale run reference, so I'm removing that reference and rebuilding the plan.";
  }
  if (normalized.some((error) => error.startsWith("Referenced approval does not exist:"))) {
    return "I found a stale approval reference, so I'm removing that reference and rebuilding the plan.";
  }
  if (normalized.some((error) => error.startsWith("Referenced artifact does not exist in the referenced run context:") || error === "Artifact references require at least one run reference or active run.")) {
    return "I found a stale artifact reference, so I'm dropping it and continuing from the available run evidence.";
  }
  if (normalized.some((error) => error.startsWith("Referenced coordinator plan does not exist:") || error.startsWith("Referenced plan does not exist:") || error.startsWith("Coordinator plan not found:") || error.startsWith("Plan not found:"))) {
    return "I found a stale plan reference, so I'm resolving the real plan context before continuing.";
  }
  if (normalized.some((error) => error.startsWith("coordinator-plan-delegate references unknown stepIds:") || error === "coordinator-plan-delegate must include explicit stepIds; empty stepIds would delegate the whole plan.")) {
    return "I found invalid plan step references, so I'm selecting concrete task-card steps before delegating work.";
  }
  if (normalized.some((error) => error === "git-commit requires includeAll=true or at least one explicit path.")) {
    return "I found a commit plan without concrete files, so I'm rebuilding it from the inspected git status.";
  }
  if (normalized.some((error) => error.startsWith("Git precondition failed:"))) {
    return "I found a stale git precondition, so I'm refreshing the git plan before mutating the repo.";
  }
  return `I'm adjusting the plan after validation found: ${normalized.slice(0, 2).join("; ")}${normalized.length > 2 ? "." : ""}`;
}

export function coordinatorRecoveryPlaybooksForValidationErrors(errors: string[]): CoordinatorRecoveryPlaybook[] {
  const playbooks: CoordinatorRecoveryPlaybook[] = [];
  const add = (playbook: CoordinatorRecoveryPlaybook): void => {
    if (!playbooks.some((existing) => existing.id === playbook.id)) {
      playbooks.push(playbook);
    }
  };
  for (const error of errors) {
    if (
      error === "Artifact references require at least one run reference or active run." ||
      error.startsWith("Referenced artifact does not exist in the referenced run context:")
    ) {
      add({
        id: "stale-artifact-refs",
        title: "Drop stale artifact references",
        trigger: error,
        nextAction: "Remove unproven artifact references, inspect real run artifacts when available, then continue with the user's actual request.",
        deterministic: true
      });
    }
    if (error.startsWith("Referenced coordinator plan does not exist:") || error.startsWith("Referenced plan does not exist:") || error.startsWith("Coordinator plan not found:") || error.startsWith("Plan not found:")) {
      add({
        id: "unknown-plan-ids",
        title: "Resolve unknown plan ids",
        trigger: error,
        nextAction: "Use exactly one real plan from conversation context, a same-turn create alias, or ask the operator which plan to target.",
        deterministic: true
      });
    }
    if (
      error === "coordinator-plan-delegate must include explicit stepIds; empty stepIds would delegate the whole plan." ||
      error.startsWith("coordinator-plan-delegate references unknown stepIds:")
    ) {
      add({
        id: "unknown-step-ids",
        title: "Resolve unknown plan step ids",
        trigger: error,
        nextAction: "Delegate only step ids that exist after same-turn plan updates, or update the plan with concrete task cards before delegating.",
        deterministic: true
      });
    }
    if (/equivalent work|duplicate (?:run|specialist work)|starting duplicate/i.test(error)) {
      add({
        id: "duplicate-work",
        title: "Avoid duplicate active work",
        trigger: error,
        nextAction: "Inspect or steer the active run instead of queueing another equivalent workstream.",
        deterministic: true
      });
    }
  }
  return playbooks;
}

export function coordinatorRecoveryPlaybooksForRunFailure(reason: string, findings: string[]): CoordinatorRecoveryPlaybook[] {
  const text = [reason, ...findings].join("\n");
  const playbooks: CoordinatorRecoveryPlaybook[] = [];
  if (/\b(timeout|timed out|deadline|no response content)\b/i.test(text)) {
    playbooks.push({
      id: "timeout",
      title: "Recover from timeout",
      trigger: reason,
      nextAction: "Inspect partial artifacts and task-session output, then retry with a narrower recovery node or ask for direction if no useful partial state exists.",
      deterministic: false
    });
  }
  if (/\b(no artifacts?|missing artifacts?|artifact .*missing|no patch|no proposed edits?|empty patch bundle|repo-write-bundle-empty)\b/i.test(text)) {
    playbooks.push({
      id: "no-artifacts",
      title: "Recover from missing artifacts",
      trigger: reason,
      nextAction: "Inspect task output and expected artifacts, then retry with explicit artifact requirements or mark the node blocked if the model produced no usable evidence.",
      deterministic: false
    });
  }
  return playbooks;
}

export function coordinatorPlanCreateRequiresTaskCardSteps(
  action: Extract<CoordinatorAction, { type: "coordinator-plan-create" }>
): boolean {
  if (action.steps.length > 0) {
    return false;
  }
  if (action.status !== "draft") {
    return true;
  }
  const text = [
    action.title,
    action.goal,
    action.planSummary,
    action.summary,
    action.rationale
  ].join(" ").toLowerCase().replace(/\s+/g, " ");
  const looksLikePlaceholder = /\b(placeholder|shell|outline|sketch|stub)\b/.test(text);
  const claimsTaskCardsExist = /\b(task cards?|task-card)\s+(exist|ready|created|available|stored|captured|defined)\b/.test(text);
  if (looksLikePlaceholder && !claimsTaskCardsExist) {
    return false;
  }
  return (
    /\b(task-card|task cards?|concrete task cards?|accepted task-card)\b/.test(text) ||
    /\b(implementation plan|feature pass|coding work|repo-writing)\b/.test(text) ||
    /\b(delegate|delegation|queue coding|queued coding|work should be queued)\b/.test(text) ||
    /\b(all required planning choices|completed planning choices)\b/.test(text)
  );
}

export function coordinatorPlanUpdateIsNoOp(action: Extract<CoordinatorAction, { type: "coordinator-plan-update" }>): boolean {
  return (
    action.title === undefined &&
    action.goal === undefined &&
    action.planSummary === undefined &&
    action.status === undefined &&
    action.steps === undefined &&
    action.supersedesPlanId === undefined &&
    (!action.appendNotes || action.appendNotes.length === 0)
  );
}

export function normalizeCoordinatorPlanStep(step: CoordinatorPlanStep): CoordinatorPlanStep {
  return {
    id: step.id,
    title: step.title,
    objective: step.objective,
    status: step.status ?? "pending",
    role: step.role,
    workflowTemplateId: step.workflowTemplateId,
    filesAllowed: step.filesAllowed ?? [],
    instructions: step.instructions,
    definitionOfDone: step.definitionOfDone ?? [],
    verification: step.verification ?? [],
    expectedArtifacts: step.expectedArtifacts ?? [],
    dependencies: step.dependencies ?? [],
    notes: step.notes ?? [],
    runId: step.runId,
    taskSessionId: step.taskSessionId
  };
}

export function mergeCoordinatorPlanSteps(existingSteps: CoordinatorPlanStep[], incomingSteps: CoordinatorPlanStep[]): CoordinatorPlanStep[] {
  const normalizedIncoming = incomingSteps.map(normalizeCoordinatorPlanStep);
  const incomingById = new Map(normalizedIncoming.map((step) => [step.id, step]));
  const seen = new Set<string>();
  const merged = existingSteps.map((existingStep) => {
    const incoming = incomingById.get(existingStep.id);
    if (!incoming) {
      return existingStep;
    }
    seen.add(existingStep.id);
    return incoming;
  });
  for (const incoming of normalizedIncoming) {
    if (!seen.has(incoming.id)) {
      merged.push(incoming);
    }
  }
  return merged;
}

export function coordinatorPlanStepsAfterPriorUpdates(
  existingSteps: CoordinatorPlanStep[],
  actionPlan: CoordinatorActionPlan,
  actionIndex: number,
  planId: string
): CoordinatorPlanStep[] {
  let steps = existingSteps;
  for (const action of actionPlan.actions.slice(0, actionIndex)) {
    if (action.type === "coordinator-plan-update" && action.planId === planId && action.steps) {
      steps = mergeCoordinatorPlanSteps(steps, action.steps);
    }
  }
  return steps;
}

export function validateCoordinatorPlanStepDependencies(steps: CoordinatorPlanStep[]): string[] {
  const stepIds = new Set(steps.map((step) => step.id));
  return steps.flatMap((step) => {
    const invalid = step.dependencies.filter((dependencyId) => dependencyId === step.id || !stepIds.has(dependencyId));
    return invalid.length > 0
      ? [`plan step ${step.id} references unknown or invalid dependencies: ${invalid.join(", ")}`]
      : [];
  });
}

export function coordinatorActionPlanRequiresApprovalWithoutCheckpoint(actionPlan: CoordinatorActionPlan): boolean {
  if (!actionPlan.risk.requiresApproval) {
    return false;
  }
  const references = collectCoordinatorActionPlanReferences(actionPlan);
  if (references.approvalIds.length > 0) {
    return false;
  }
  return !actionPlan.actions.some((action) =>
    action.type === "present-approval" ||
    action.type === "decide-approval" ||
    action.type === "queue-run" ||
    action.type === "coordinator-plan-delegate" ||
    action.type === "delegate-task" ||
    isCoordinatorGitAction(action)
  );
}

export function coordinatorActionPlanClaimsWriteRiskWithoutExecutableAction(actionPlan: CoordinatorActionPlan): boolean {
  const riskyPolicyClasses = actionPlan.risk.policyClasses.filter((policyClass) => policyClass !== "read-only");
  if (riskyPolicyClasses.length === 0) {
    return false;
  }
  return actionPlan.actions.every((action) => action.type === "answer" || action.type === "ask-clarification");
}
