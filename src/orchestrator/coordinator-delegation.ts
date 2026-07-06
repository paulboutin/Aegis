import type { CoordinatorAction } from "../shared/types";

export type CoordinatorDelegateAction = Extract<CoordinatorAction, { type: "delegate-task" }>;

export function renderCoordinatorDelegationRequest(actions: CoordinatorDelegateAction[]): string {
  return [
    "Coordinate the following delegated specialist tasks from the plan:",
    ...actions.flatMap((action, index) => [
      `${index + 1}. ${action.title ?? titleFromTaskObjective(action.objective, action.role)} (${action.role}): ${action.objective}`,
      ...(action.filesAllowed.length > 0 ? [`   Files allowed: ${action.filesAllowed.join(", ")}`] : []),
      ...(action.definitionOfDone.length > 0 ? [`   Definition of done: ${action.definitionOfDone.join("; ")}`] : []),
      ...(action.verification.length > 0 ? [`   Verification: ${action.verification.join(" ")}`] : [])
    ])
  ].join("\n");
}

export function coordinatorDelegateActionTaskId(action: CoordinatorDelegateAction, index: number): string {
  return action.id ?? `delegated-${index + 1}-${action.role}`;
}

export function validateCoordinatorDelegateDependencies(actions: CoordinatorDelegateAction[]): string[] {
  if (!actions.some((action) => Array.isArray(action.dependencyActionIds))) {
    return [];
  }

  const errors: string[] = [];
  const actionIds = new Set<string>();
  for (const action of actions) {
    if (!action.id) {
      errors.push("Delegate actions must include stable ids when dependencyActionIds are used.");
      continue;
    }
    if (actionIds.has(action.id)) {
      errors.push(`Duplicate delegate action id: ${action.id}`);
    }
    actionIds.add(action.id);
  }

  for (const action of actions) {
    for (const dependencyId of action.dependencyActionIds ?? []) {
      if (dependencyId === action.id) {
        errors.push(`Delegate action ${action.id ?? action.role} cannot depend on itself.`);
      } else if (!actionIds.has(dependencyId)) {
        errors.push(`Delegate action ${action.id ?? action.role} depends on unknown delegate action: ${dependencyId}`);
      }
    }
  }

  if (errors.length === 0 && !canOrderCoordinatorDelegateActions(actions)) {
    errors.push("Delegate action dependencies contain a cycle.");
  }

  return errors;
}

export function orderCoordinatorDelegateActions(actions: CoordinatorDelegateAction[]): CoordinatorDelegateAction[] {
  if (!actions.some((action) => Array.isArray(action.dependencyActionIds))) {
    return actions;
  }

  const remaining = new Map(
    actions
      .map((action) => [action.id, action])
      .filter((entry): entry is [string, CoordinatorDelegateAction] => typeof entry[0] === "string")
  );
  const ordered: CoordinatorDelegateAction[] = [];
  const satisfied = new Set<string>();
  while (remaining.size > 0) {
    const ready = [...remaining.values()].filter((action) =>
      (action.dependencyActionIds ?? []).every((dependencyId) => satisfied.has(dependencyId))
    );
    if (ready.length === 0) {
      return [];
    }
    for (const action of ready) {
      const actionId = action.id as string;
      ordered.push(action);
      satisfied.add(actionId);
      remaining.delete(actionId);
    }
  }
  return ordered;
}

export function canOrderCoordinatorDelegateActions(actions: CoordinatorDelegateAction[]): boolean {
  return orderCoordinatorDelegateActions(actions).length === actions.length;
}

export function titleFromTaskObjective(objective: string, role: string): string {
  const firstSentence = objective.split(/[.!?]\s/)[0]?.trim();
  if (firstSentence && firstSentence.length <= 80) {
    return firstSentence.replace(/[.!?]+$/, "");
  }
  return role
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`)
    .join(" ");
}
