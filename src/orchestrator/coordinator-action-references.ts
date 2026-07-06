import type {
  ApprovalCheckpoint,
  CoordinatorActionPlan,
  CoordinatorReferenceSet
} from "../shared/types";

export function coordinatorActionPlanAsksForUnbackedApproval(actionPlan: CoordinatorActionPlan, approvals: ApprovalCheckpoint[]): boolean {
  if (approvals.some((approval) => approval.status === "pending")) {
    return false;
  }
  if (
    actionPlan.actions.some((action) =>
      action.type === "present-approval" ||
      action.type === "decide-approval" ||
      action.type === "queue-run" ||
      action.type === "coordinator-plan-delegate" ||
      action.type === "delegate-task"
    )
  ) {
    return false;
  }
  return actionPlan.actions.some((action) =>
    action.type === "answer" &&
    answerRequestsRepoWriteApproval([action.summary, action.rationale, action.content].filter(Boolean).join(" "))
  );
}

export function collectCoordinatorActionPlanReferences(actionPlan: CoordinatorActionPlan): CoordinatorReferenceSet {
  const references: CoordinatorReferenceSet = {
    conversationEventIds: [],
    runIds: [],
    taskSessionIds: [],
    approvalIds: [],
    artifactPaths: [],
    conversationArtifactPaths: [],
    memoryRecordIds: [],
    profileIds: [],
    capabilityIds: [],
    planIds: []
  };
  const addReferences = (partial: Partial<CoordinatorReferenceSet> | undefined): void => {
    if (!partial) {
      return;
    }
    for (const key of Object.keys(references) as Array<keyof CoordinatorReferenceSet>) {
      if (key === "artifactPaths" || key === "conversationArtifactPaths") {
        continue;
      }
      for (const value of partial[key] ?? []) {
        references[key].push(value);
      }
    }
    for (const value of partial.artifactPaths ?? []) {
      const conversationArtifactPath = normalizeCoordinatorConversationArtifactReferencePath(value);
      if (conversationArtifactPath) {
        references.conversationArtifactPaths.push(conversationArtifactPath);
      } else {
        references.artifactPaths.push(value);
      }
    }
    for (const value of partial.conversationArtifactPaths ?? []) {
      references.conversationArtifactPaths.push(normalizeCoordinatorConversationArtifactReferencePath(value) ?? value);
    }
  };

  addReferences(actionPlan.references);
  for (const action of actionPlan.actions) {
    addReferences(action.references);
    switch (action.type) {
      case "attach-guidance":
      case "stop-task-session":
        references.taskSessionIds.push(action.taskSessionId);
        break;
      case "pause-run":
      case "resume-run":
      case "cancel-run":
        references.runIds.push(action.runId);
        break;
      case "present-approval":
      case "decide-approval":
        references.approvalIds.push(action.approvalId);
        references.runIds.push(action.runId);
        break;
      case "delegate-task":
        references.taskSessionIds.push(...action.dependencyTaskSessionIds);
        break;
      case "coordinator-plan-update":
      case "coordinator-plan-delegate":
        references.planIds.push(action.planId);
        break;
    }
  }

  return {
    conversationEventIds: [...new Set(references.conversationEventIds)],
    runIds: [...new Set(references.runIds)],
    taskSessionIds: [...new Set(references.taskSessionIds)],
    approvalIds: [...new Set(references.approvalIds)],
    artifactPaths: [...new Set(references.artifactPaths)],
    conversationArtifactPaths: [...new Set(references.conversationArtifactPaths)],
    memoryRecordIds: [...new Set(references.memoryRecordIds)],
    profileIds: [...new Set(references.profileIds)],
    capabilityIds: [...new Set(references.capabilityIds)],
    planIds: [...new Set(references.planIds)]
  };
}

function answerRequestsRepoWriteApproval(content: string): boolean {
  const normalized = content.toLowerCase().replace(/\s+/g, " ");
  if (/\bfuture repo writes?\b/.test(normalized) || /\bapproval flow\b/.test(normalized)) {
    return false;
  }
  const approvalIntent = /\b(approve|approval|approved|permission|authorize|authorization)\b/.test(normalized);
  const repoWriteTarget = /\b(repo|repository|patch|bundle|diff|file|files|write|writes|writing|create|creating|edit|editing|modify|modifying|apply|applying|changes?)\b/.test(normalized);
  const waitingLanguage = /\b(before|until|pending|holding|need|needs|required|requires|request|requested|ready|waiting)\b/.test(normalized);
  const asksHuman =
    /\b(need your|needs your|requires your|waiting for your|need user approval|needs user approval|requires user approval|pending approval checkpoint|real pending approval|please approve|approve this|approve the|review and approve|authorize this|authorize the)\b/.test(
      normalized
    );
  return approvalIntent && repoWriteTarget && waitingLanguage && asksHuman;
}

function normalizeCoordinatorConversationArtifactReferencePath(value: string): string | undefined {
  const normalized = value.trim().replace(/\\/g, "/").replace(/^\/+/, "").replace(/^\.\//, "");
  if (normalized.startsWith("conversations/")) {
    return normalized;
  }
  const dataDirPrefix = ".agent-harness/";
  if (normalized.startsWith(`${dataDirPrefix}conversations/`)) {
    return normalized.slice(dataDirPrefix.length);
  }
  return undefined;
}
