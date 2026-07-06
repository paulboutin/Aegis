import { POLICY_ACTION_CLASSES, type CoordinatorTaskQueueStatus, type PolicyActionClass } from "../shared/types";
import { COORDINATOR_ACTION_TYPES } from "./coordinator-tools";
import { nonEmptyString } from "./coordinator-text";

export function normalizeCoordinatorToolCallCandidate(value: unknown, index: number): unknown {
  if (typeof value !== "object" || value === null) {
    return value;
  }
  const record = value as Record<string, unknown>;
  return {
    ...record,
    id:
      typeof record.id === "string" && record.id.trim().length > 0
        ? record.id
        : `tool_call_${index + 1}`,
    kind: record.kind === "action" ? "action" : "read",
    arguments:
      typeof record.arguments === "object" && record.arguments !== null
        ? record.arguments
        : typeof record.input === "object" && record.input !== null
          ? record.input
          : {},
    reason:
      typeof record.reason === "string" && record.reason.trim().length > 0
        ? record.reason
        : "I requested this tool while inspecting the current turn."
  };
}

export function sanitizeUnknownCoordinatorActionTypesCandidate(value: unknown): { value: unknown; changed: boolean } {
  if (typeof value !== "object" || value === null) {
    return { value, changed: false };
  }
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.actions)) {
    return { value, changed: false };
  }

  const droppedTypes: string[] = [];
  const actions = record.actions.filter((action) => {
    if (typeof action !== "object" || action === null) {
      droppedTypes.push(typeof action);
      return false;
    }
    const type = (action as Record<string, unknown>).type;
    if (typeof type === "string" && COORDINATOR_ACTION_TYPES.has(type)) {
      return true;
    }
    droppedTypes.push(typeof type === "string" && type.trim().length > 0 ? type : "missing-type");
    return false;
  });

  if (droppedTypes.length === 0) {
    return { value, changed: false };
  }

  const risk = typeof record.risk === "object" && record.risk !== null ? record.risk as Record<string, unknown> : {};
  const riskNotes = Array.isArray(risk.notes) ? risk.notes.filter((item): item is string => typeof item === "string") : [];
  const hasSupportedActions = actions.length > 0;
  const fallbackAction = {
    type: "answer",
    summary: "Unsupported action skipped.",
    rationale: "The repaired action plan still contained unsupported coordinator action types, so I avoided executing them.",
    content: "I could not safely execute the repaired plan because it only contained unsupported internal actions."
  };

  return {
    changed: true,
    value: {
      ...record,
      actions: hasSupportedActions ? actions : [fallbackAction],
      risk: {
        ...risk,
        requiresApproval: hasSupportedActions && typeof risk.requiresApproval === "boolean" ? risk.requiresApproval : false,
        policyClasses: hasSupportedActions && Array.isArray(risk.policyClasses) ? risk.policyClasses : ["read-only"],
        notes: [
          ...riskNotes,
          `Dropped unsupported coordinator action type${droppedTypes.length === 1 ? "" : "s"} after schema repair: ${droppedTypes.join(", ")}.`
        ]
      }
    }
  };
}

export function normalizeCoordinatorActionPlanCandidate(value: unknown): unknown {
  if (typeof value !== "object" || value === null) {
    return value;
  }
  const record = value as Record<string, unknown>;
  const inferredPlanId = singlePlanIdFromLooseReferences(record.references);
  const actions = Array.isArray(record.actions)
    ? record.actions.map((action) => normalizeCoordinatorActionCandidate(action, inferredPlanId))
    : record.actions;
  const risk = typeof record.risk === "object" && record.risk !== null ? (record.risk as Record<string, unknown>) : undefined;
  if (!risk || !Array.isArray(risk.policyClasses)) {
    const inferredRisk = inferCoordinatorActionPlanRisk(actions);
    return {
      ...record,
      summary: nonEmptyString(record.summary) ?? "Plan.",
      rationale:
        nonEmptyString(record.rationale) ??
        "I created this plan from the user message, conversation context, and tool results.",
      actions,
      risk: {
        requiresApproval: inferredRisk.requiresApproval,
        policyClasses: inferredRisk.policyClasses,
        notes: [
          ...inferredRisk.notes,
          "Coordinator model output omitted risk metadata; Aegis inferred the risk class from the requested action."
        ]
      }
    };
  }
  const allowedPolicyClasses = new Set<string>(POLICY_ACTION_CLASSES);
  return {
    ...record,
    summary: nonEmptyString(record.summary) ?? "Plan.",
    rationale:
      nonEmptyString(record.rationale) ??
      "I created this plan from the user message, conversation context, and tool results.",
    actions,
    risk: {
      ...risk,
      policyClasses: risk.policyClasses.filter((item): item is string => typeof item === "string" && allowedPolicyClasses.has(item))
    }
  };
}

function inferCoordinatorActionPlanRisk(actions: unknown): { requiresApproval: boolean; policyClasses: PolicyActionClass[]; notes: string[] } {
  const policyClasses = new Set<PolicyActionClass>();
  const notes: string[] = [];
  const actionRecords = Array.isArray(actions)
    ? actions.filter((action): action is Record<string, unknown> => typeof action === "object" && action !== null)
    : [];

  for (const action of actionRecords) {
    const type = typeof action.type === "string" ? action.type : "";
    if (type === "queue-run") {
      if (action.requestExternalWrite === true) {
        policyClasses.add("repo-write-requires-approval");
        notes.push("Queued run requested repository writes.");
      } else if (typeof action.workflowTemplateId === "string" && action.workflowTemplateId === "self-development") {
        policyClasses.add("self-extension-requires-approval");
        notes.push("Queued run targets self-development.");
      }
      continue;
    }
    if (type.startsWith("git-") || type === "approve-run" || type === "resume-run") {
      policyClasses.add("repo-write-requires-approval");
      notes.push(`Coordinator action ${type} can mutate repository state.`);
      continue;
    }
    if (type === "automation" || type === "create-automation" || type === "update-automation") {
      policyClasses.add("write-to-workspace");
      notes.push(`Coordinator action ${type} changes automation state.`);
    }
  }

  if (policyClasses.size === 0) {
    policyClasses.add("read-only");
  }

  return {
    requiresApproval: Array.from(policyClasses).some((policyClass) => policyClass.endsWith("-requires-approval")),
    policyClasses: Array.from(policyClasses),
    notes
  };
}

function singlePlanIdFromLooseReferences(value: unknown): string | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const references = value as Record<string, unknown>;
  const planIds = Array.isArray(references.planIds)
    ? references.planIds.map(nonEmptyString).filter((item): item is string => Boolean(item))
    : [];
  const uniquePlanIds = [...new Set(planIds)];
  return uniquePlanIds.length === 1 ? uniquePlanIds[0] : undefined;
}

function normalizeCoordinatorActionCandidate(value: unknown, inferredPlanId?: string): unknown {
  if (typeof value !== "object" || value === null) {
    return value;
  }
  const action = value as Record<string, unknown>;
  const normalizedAction: Record<string, unknown> = {
    ...action,
    type: normalizeCoordinatorActionType(action.type) ?? action.type,
    summary: nonEmptyString(action.summary) ?? defaultCoordinatorActionSummary(action),
    rationale: nonEmptyString(action.rationale) ?? defaultCoordinatorActionRationale(action)
  };
  if (normalizedAction.type === "coordinator-plan-update" || normalizedAction.type === "coordinator-plan-delegate") {
    const planId =
      nonEmptyString(normalizedAction.planId) ??
      nonEmptyString(normalizedAction.coordinatorPlanId) ??
      nonEmptyString(normalizedAction.durablePlanId) ??
      inferredPlanId;
    if (planId) {
      normalizedAction.planId = planId;
    }
  }
  if (normalizedAction.type === "coordinator-plan-create" || normalizedAction.type === "coordinator-plan-update") {
    const status = normalizeCoordinatorPlanStatusCandidate(normalizedAction.status);
    if (status) {
      normalizedAction.status = status;
    }
  }
  if (normalizedAction.type === "git-commit") {
    const message =
      nonEmptyString(normalizedAction.message) ??
      nonEmptyString(normalizedAction.commitMessage) ??
      nonEmptyString(normalizedAction.commit_message) ??
      nonEmptyString(normalizedAction.title) ??
      nonEmptyString(normalizedAction.summary);
    const paths = Array.isArray(normalizedAction.paths) ? normalizedAction.paths : [];
    const commitText = [
      nonEmptyString(normalizedAction.summary),
      nonEmptyString(normalizedAction.rationale),
      nonEmptyString(normalizedAction.instructions)
    ].filter(Boolean).join("\n");
    const includeAll = normalizedAction.includeAll === true ||
      (paths.length === 0 && /\b(current|initial|all|existing)\b/i.test(commitText));
    return {
      ...normalizedAction,
      ...(message ? { message } : {}),
      ...(includeAll ? { includeAll: true } : {})
    };
  }
  if (normalizedAction.type === "git-clone") {
    const url =
      nonEmptyString(normalizedAction.url) ??
      nonEmptyString(normalizedAction.remoteUrl) ??
      nonEmptyString(normalizedAction.repositoryUrl) ??
      nonEmptyString(normalizedAction.cloneUrl);
    const repoPath =
      nonEmptyString(normalizedAction.repoPath) ??
      nonEmptyString(normalizedAction.targetPath) ??
      nonEmptyString(normalizedAction.destinationPath) ??
      nonEmptyString(normalizedAction.path);
    return {
      ...normalizedAction,
      ...(url ? { url } : {}),
      ...(repoPath ? { repoPath } : {})
    };
  }
  if (normalizedAction.type === "git-remote-add") {
    const remote = nonEmptyString(normalizedAction.remote) ?? "origin";
    const url =
      nonEmptyString(normalizedAction.url) ??
      nonEmptyString(normalizedAction.remoteUrl) ??
      nonEmptyString(normalizedAction.repositoryUrl) ??
      nonEmptyString(normalizedAction.cloneUrl);
    return {
      ...normalizedAction,
      remote,
      ...(url ? { url } : {})
    };
  }
  if (normalizedAction.type === "git-branch") {
    const branch =
      nonEmptyString(normalizedAction.branch) ??
      nonEmptyString(normalizedAction.name) ??
      nonEmptyString(normalizedAction.targetBranch);
    const mode = normalizedAction.mode === "rename" || normalizedAction.rename === true ? "rename-current" : normalizedAction.mode;
    return {
      ...normalizedAction,
      ...(branch ? { branch } : {}),
      ...(mode ? { mode } : {})
    };
  }
  if (normalizedAction.type === "git-plan" && !Array.isArray(normalizedAction.actions) && Array.isArray(normalizedAction.plannedActions)) {
    return {
      ...normalizedAction,
      actions: normalizedAction.plannedActions
    };
  }
  if (normalizedAction.type === "queue-run") {
    const request =
      nonEmptyString(normalizedAction.request) ??
      nonEmptyString(normalizedAction.instructions) ??
      nonEmptyString(normalizedAction.objective) ??
      nonEmptyString(normalizedAction.content) ??
      nonEmptyString(normalizedAction.title) ??
      nonEmptyString(normalizedAction.summary);
    const workflowTemplateId =
      nonEmptyString(normalizedAction.workflowTemplateId) === "single-agent-coding" &&
      !coordinatorActionExplicitlyRequestsSingleAgentCoding(normalizedAction)
        ? "coding-implementation"
        : nonEmptyString(normalizedAction.workflowTemplateId);
    return {
      ...normalizedAction,
      ...(request ? { request } : {}),
      ...(workflowTemplateId ? { workflowTemplateId } : {})
    };
  }
  if (normalizedAction.type === "coordinator-execution-graph-create") {
    const title =
      nonEmptyString(normalizedAction.title) ??
      nonEmptyString(normalizedAction.objective) ??
      nonEmptyString(normalizedAction.summary) ??
      "Execution graph";
    const graphSummary =
      nonEmptyString(normalizedAction.graphSummary) ??
      nonEmptyString(normalizedAction.summary) ??
      nonEmptyString(normalizedAction.rationale) ??
      title;
    return {
      ...normalizedAction,
      title,
      graphSummary,
      nodes: Array.isArray(normalizedAction.nodes)
        ? normalizedAction.nodes.map((node, index) => normalizeCoordinatorExecutionGraphNodeCandidate(node, index))
        : normalizedAction.nodes
    };
  }
  if (normalizedAction.type === "coordinator-execution-graph-update" && !nonEmptyString(normalizedAction.graphId)) {
    return malformedExecutionGraphActionFallback(normalizedAction, "I need a real execution graph before I can update it.");
  }
  if (normalizedAction.type === "coordinator-execution-graph-run-next" && !nonEmptyString(normalizedAction.graphId)) {
    const request =
      nonEmptyString(action.request) ??
      nonEmptyString(action.instructions) ??
      nonEmptyString(action.objective) ??
      nonEmptyString(action.content);
    if (request) {
      return {
        type: "queue-run",
        summary: nonEmptyString(normalizedAction.summary) ?? "Queue execution graph work.",
        rationale:
          nonEmptyString(normalizedAction.rationale) ??
          "The model intended to execute a new graph but did not provide a graph id, so I queued the concrete work request directly.",
        request,
        repoPath: nonEmptyString(normalizedAction.repoPath),
        workflowTemplateId: nonEmptyString(normalizedAction.workflowTemplateId) ?? "coding-implementation",
        requestExternalWrite: normalizedAction.requestExternalWrite === true
      };
    }
    return malformedExecutionGraphActionFallback(normalizedAction, "I need a real execution graph before I can run its next node.");
  }
  if (normalizedAction.type === "coordinator-execution-graph-node-control" && !nonEmptyString(normalizedAction.graphId)) {
    return malformedExecutionGraphActionFallback(normalizedAction, "I need a real execution graph before I can update a node.");
  }
  if (normalizedAction.type === "planning-interview" && typeof normalizedAction.interview !== "object" && Array.isArray(normalizedAction.questions)) {
    return {
      ...normalizedAction,
      interview: {
        title: nonEmptyString(normalizedAction.title) ?? "Planning interview",
        intro: nonEmptyString(normalizedAction.intro) ?? "I need a few planning choices before I queue coding work.",
        questions: normalizedAction.questions.slice(0, 1)
      }
    };
  }
  if (normalizedAction.type === "planning-interview" && typeof normalizedAction.interview === "object" && normalizedAction.interview !== null) {
    const interview = normalizedAction.interview as Record<string, unknown>;
    return {
      ...normalizedAction,
      interview: {
        ...interview,
        questions: Array.isArray(interview.questions) ? interview.questions.slice(0, 1) : interview.questions
      }
    };
  }
  if (Array.isArray(normalizedAction.steps)) {
    normalizedAction.steps = normalizedAction.steps.map((step, index) => normalizeCoordinatorPlanStepCandidate(step, index));
  }
  if (normalizedAction.type === "delegate-task") {
    const objective =
      nonEmptyString(normalizedAction.objective) ??
      nonEmptyString(normalizedAction.instructions) ??
      nonEmptyString(normalizedAction.summary) ??
      nonEmptyString(normalizedAction.title);
    const role = normalizeCoordinatorDelegateRole(nonEmptyString(normalizedAction.role), objective);
    return {
      ...normalizedAction,
      ...(role ? { role } : {}),
      ...(objective ? { objective } : {}),
      filesAllowed: stringListFromLooseInput(normalizedAction.filesAllowed),
      definitionOfDone: stringListFromLooseInput(normalizedAction.definitionOfDone),
      verification: stringListFromLooseInput(normalizedAction.verification),
      expectedArtifacts: stringListFromLooseInput(normalizedAction.expectedArtifacts),
      dependencyTaskSessionIds: stringListFromLooseInput(normalizedAction.dependencyTaskSessionIds)
    };
  }
  if (
    (normalizedAction.type === "present-approval" || normalizedAction.type === "decide-approval") &&
    (typeof normalizedAction.approvalId !== "string" || typeof normalizedAction.runId !== "string")
  ) {
    return {
      type: "answer",
      summary: typeof normalizedAction.summary === "string" ? normalizedAction.summary : "Approval action was not executable.",
      rationale:
        typeof normalizedAction.rationale === "string"
          ? normalizedAction.rationale
          : "The model proposed an approval action without a real approval checkpoint.",
      content: "I need a real pending approval checkpoint before I can present or decide an approval."
    };
  }

  return normalizedAction;
}

function coordinatorActionExplicitlyRequestsSingleAgentCoding(action: Record<string, unknown>): boolean {
  return [
    action.request,
    action.summary,
    action.rationale,
    action.instructions,
    action.content,
    action.objective,
    action.title
  ].some((value) => typeof value === "string" && /\bsingle-agent-coding\b/i.test(value));
}

function malformedExecutionGraphActionFallback(action: Record<string, unknown>, content: string): Record<string, unknown> {
  return {
    type: "answer",
    summary: nonEmptyString(action.summary) ?? "Execution graph action was not executable.",
    rationale:
      nonEmptyString(action.rationale) ??
      "The model proposed an execution graph action without the required graph identifier.",
    content
  };
}

function normalizeCoordinatorExecutionGraphNodeCandidate(value: unknown, index: number): unknown {
  if (typeof value !== "object" || value === null) {
    return value;
  }
  const record = value as Record<string, unknown>;
  const id = nonEmptyString(record.id) ?? `node-${index + 1}`;
  const title =
    nonEmptyString(record.title) ??
    nonEmptyString(record.objective) ??
    nonEmptyString(record.instructions) ??
    nonEmptyString(record.summary) ??
    id;
  const objective =
    nonEmptyString(record.objective) ??
    nonEmptyString(record.instructions) ??
    nonEmptyString(record.summary) ??
    nonEmptyString(record.description) ??
    title;
  const text = [
    nonEmptyString(record.title),
    nonEmptyString(record.objective),
    nonEmptyString(record.instructions),
    nonEmptyString(record.summary),
    nonEmptyString(record.description)
  ].filter(Boolean).join("\n");
  const filesAllowed = stringListFromLooseInput(record.filesAllowed);
  const verification = stringListFromLooseInput(record.verification);
  const expectedArtifacts = stringListFromLooseInput(record.expectedArtifacts);
  return {
    ...record,
    id,
    title,
    objective,
    dependencies: stringListFromLooseInput(record.dependencies),
    filesAllowed: filesAllowed.length > 0 ? filesAllowed : filePathsFromLooseText(text),
    verification: verification.length > 0 ? verification : ["Run the requested verification before reporting completion."],
    expectedArtifacts: expectedArtifacts.length > 0 ? expectedArtifacts : ["Implementation changes and verification results."],
    notes: stringListFromLooseInput(record.notes)
  };
}

function filePathsFromLooseText(text: string): string[] {
  const matches = text.match(/\b(?:[\w.-]+\/)*[\w.-]+\.(?:[cm]?[jt]sx?|json|md|css|html|py|swift|kt|go|rs|rb|php|java)\b/g) ?? [];
  const paths = matches
    .map((item) => item.trim().replace(/[.,;:]+$/, ""))
    .filter((item) => item.length > 0);
  return [...new Set(paths)];
}

function normalizeCoordinatorActionType(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const type = value.trim().toLowerCase().replace(/[_\s]+/g, "-");
  const aliases: Record<string, string> = {
    "clone": "git-clone",
    "clone-repo": "git-clone",
    "clone-repository": "git-clone",
    "git-clone-repo": "git-clone",
    "git-clone-repository": "git-clone",
    "commit": "git-commit",
    "commit-changes": "git-commit",
    "create-commit": "git-commit",
    "git-create-commit": "git-commit",
    "push": "git-push",
    "push-branch": "git-push",
    "branch": "git-branch",
    "create-branch": "git-branch",
    "git-add-remote": "git-remote-add",
    "git-remote": "git-remote-add",
    "git-set-remote": "git-remote-add",
    "git-rename-branch": "git-branch",
    "git-branch-rename": "git-branch",
    "git-checkout-branch": "git-branch",
    "git-create-branch": "git-branch",
    "git-create-pr": "git-pr-create",
    "git-open-pr": "git-pr-create",
    "create-pr": "git-pr-create",
    "open-pr": "git-pr-create",
    "pr-create": "git-pr-create",
    "pull-request-create": "git-pr-create",
    "queue": "queue-run",
    "queue-work": "queue-run",
    "create-run": "queue-run",
    "start-run": "queue-run",
    "run-create": "queue-run",
    "clarification": "ask-clarification",
    "ask": "ask-clarification",
    "interview": "planning-interview",
    "plan-create": "coordinator-plan-create",
    "plan-update": "coordinator-plan-update",
    "plan-delegate": "coordinator-plan-delegate",
    "durable-plan-create": "coordinator-plan-create",
    "durable-plan-update": "coordinator-plan-update",
    "durable-plan-delegate": "coordinator-plan-delegate",
    "design-doc-create": "coordinator-design-doc-create",
    "design-doc-update": "coordinator-design-doc-update",
    "design-doc-accept": "coordinator-design-doc-accept",
    "design-doc-supersede": "coordinator-design-doc-supersede",
    "i-design-doc-create": "coordinator-design-doc-create",
    "i-design-doc-update": "coordinator-design-doc-update",
    "i-design-doc-accept": "coordinator-design-doc-accept",
    "i-design-doc-supersede": "coordinator-design-doc-supersede",
    "execution-graph-create": "coordinator-execution-graph-create",
    "execution-graph-update": "coordinator-execution-graph-update",
    "execution-graph-run-next": "coordinator-execution-graph-run-next",
    "execution-graph-node-control": "coordinator-execution-graph-node-control",
    "i-execution-graph-create": "coordinator-execution-graph-create",
    "i-execution-graph-update": "coordinator-execution-graph-update",
    "i-execution-graph-run-next": "coordinator-execution-graph-run-next",
    "i-execution-graph-node-control": "coordinator-execution-graph-node-control"
  };
  return aliases[type] ?? type;
}

function normalizeCoordinatorPlanStatusCandidate(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const normalized = value.trim().toLowerCase().replace(/[_\s]+/g, "-");
  const aliases: Record<string, string> = {
    accepted: "ready",
    approved: "ready",
    queued: "executing",
    running: "executing",
    active: "executing",
    done: "completed",
    complete: "completed",
    failed: "blocked"
  };
  return aliases[normalized] ?? normalized;
}

function normalizeCoordinatorDelegateRole(role: string | undefined, _objective: string | undefined): string | undefined {
  if (!role) {
    return role;
  }
  const normalizedRole = role.toLowerCase().replace(/[_\s]+/g, "-").trim();
  if (
    normalizedRole === "codebase-auditor" ||
    normalizedRole === "repo-auditor" ||
    normalizedRole === "repository-auditor" ||
    normalizedRole === "auditor" ||
    normalizedRole === "codebase-analyst" ||
    normalizedRole === "repository-analyst"
  ) {
    return "analysis-agent";
  }
  if (normalizedRole === "coder" || normalizedRole === "developer" || normalizedRole === "patch-author") {
    return "coding-agent";
  }
  if (normalizedRole === "research-agent") {
    return "researcher";
  }
  return normalizedRole;
}

function normalizeCoordinatorPlanStepCandidate(value: unknown, index: number): unknown {
  if (typeof value !== "object" || value === null) {
    return value;
  }
  const record = value as Record<string, unknown>;
  const id = nonEmptyString(record.id) ?? `step-${index + 1}`;
  const title =
    nonEmptyString(record.title) ??
    nonEmptyString(record.objective) ??
    nonEmptyString(record.instructions) ??
    nonEmptyString(record.summary) ??
    id;
  const objective =
    nonEmptyString(record.objective) ??
    nonEmptyString(record.instructions) ??
    nonEmptyString(record.summary) ??
    nonEmptyString(record.description) ??
    title;
  const status = isCoordinatorTaskQueueStatus(record.status) ? record.status : "pending";
  return {
    ...record,
    id,
    title,
    objective,
    status,
    filesAllowed: stringListFromLooseInput(record.filesAllowed),
    definitionOfDone: stringListFromLooseInput(record.definitionOfDone),
    verification: stringListFromLooseInput(record.verification),
    expectedArtifacts: stringListFromLooseInput(record.expectedArtifacts),
    dependencies: stringListFromLooseInput(record.dependencies),
    notes: stringListFromLooseInput(record.notes)
  };
}

function defaultCoordinatorActionSummary(action: Record<string, unknown>): string {
  const type = typeof action.type === "string" && action.type.trim().length > 0 ? action.type.trim() : "action";
  switch (type) {
    case "resume-run":
      return "Resume the paused run.";
    case "pause-run":
      return "Pause the active run.";
    case "cancel-run":
      return "Cancel the run.";
    case "queue-run":
      return "Queue the requested work.";
    case "answer":
      return "Answer the user.";
    default:
      return `Execute ${type}.`;
  }
}

function defaultCoordinatorActionRationale(action: Record<string, unknown>): string {
  const type = typeof action.type === "string" && action.type.trim().length > 0 ? action.type.trim() : "action";
  switch (type) {
    case "resume-run":
      return "The operator asked me to continue work on a paused run.";
    case "pause-run":
      return "The operator asked me to pause active work.";
    case "cancel-run":
      return "The operator asked me to stop the run.";
    case "queue-run":
      return "The operator asked me to start or restart executable work.";
    default:
      return "I selected this action from the user message, conversation context, and inspected tool results.";
  }
}

function stringListFromLooseInput(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => typeof item === "string" ? item.trim() : "")
      .filter((item) => item.length > 0);
  }
  const single = nonEmptyString(value);
  return single ? [single] : [];
}

function isCoordinatorTaskQueueStatus(value: unknown): value is CoordinatorTaskQueueStatus {
  return typeof value === "string" && [
    "pending",
    "in_progress",
    "needs_review",
    "passed",
    "failed",
    "blocked",
    "escalated",
    "complete"
  ].includes(value);
}
