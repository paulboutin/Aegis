import type {
  CoordinatorMessageContext,
  CoordinatorMessageInput,
  RunRecord,
  TaskSession
} from "../shared/types";

export function shouldKeepActiveRunFollowupWithCoordinator(content: string): boolean {
  const text = content.trim().toLowerCase().replace(/\s+/g, " ");
  if (text.length === 0) {
    return true;
  }
  if (isExplicitSeparateCoordinatorWorkstreamRequest(text)) {
    return false;
  }
  return true;
}

function isExplicitSeparateCoordinatorWorkstreamRequest(text: string): boolean {
  return (
    /\b(new|another|separate|second|parallel|additional)\s+(run|workstream|task|agent|specialist|worker)\b/.test(text) ||
    /\b(start|queue|launch|create|open|kick off|spin up)\b.{0,80}\b(new|another|separate|second|parallel|additional)\b/.test(text) ||
    /\b(new|another|separate|second|parallel|additional)\b.{0,80}\b(start|queue|launch|create|open|kick off|spin up)\b/.test(text) ||
    /\b(start|queue|launch|run|do)\b.{0,80}\bagain\b/.test(text) ||
    /\brun\b.{0,80}\b(the same task|the same work|same task|same work)\b/.test(text) ||
    /\bdelegate\b.{0,80}\b(new|another|separate|second|parallel|additional|agent|specialist|worker)\b/.test(text) ||
    /\b(ask|have|tell|use)\b.{0,80}\b(agent|specialist|worker)\b/.test(text)
  );
}

export function selectCoordinatorGuidanceTarget(
  input: CoordinatorMessageInput,
  context: CoordinatorMessageContext,
  sessions: TaskSession[]
): { session: TaskSession; reason: string } | undefined {
  if (!context.activeRun || sessions.length === 0 || isTerminalRunStatus(context.activeRun.status)) {
    return undefined;
  }
  if (!input.targetTaskSessionId && !input.targetRole && !looksLikeSteeringGuidance(input.content)) {
    return undefined;
  }

  if (input.targetTaskSessionId) {
    const session = sessions.find((candidate) => candidate.id === input.targetTaskSessionId);
    return session ? { session, reason: "explicit task session target" } : undefined;
  }

  const role = input.targetRole ?? inferGuidanceRole(input.content, sessions);
  if (role) {
    const byRole = prioritizeGuidanceSessions(sessions.filter((session) => session.role === role))[0];
    return byRole ? { session: byRole, reason: `matched role ${role}` } : undefined;
  }

  const candidate = prioritizeGuidanceSessions(sessions)[0];
  return candidate ? { session: candidate, reason: "selected most actionable active run session" } : undefined;
}

function looksLikeSteeringGuidance(content: string): boolean {
  return /\b(guidance|steer|tell|ask|have|next attempt|retry|repair|follow-up|when .* runs|focus|use|try|make sure|remind)\b/i.test(
    content
  );
}

function inferGuidanceRole(content: string, sessions: TaskSession[]): string | undefined {
  const text = content.toLowerCase();
  const roles = Array.from(new Set(sessions.map((session) => session.role))).sort((left, right) => right.length - left.length);
  return roles.find((role) => text.includes(role.toLowerCase()));
}

function prioritizeGuidanceSessions(sessions: TaskSession[]): TaskSession[] {
  const order: Record<TaskSession["status"], number> = {
    failed: 0,
    blocked: 1,
    running: 2,
    planned: 3,
    completed: 4,
    canceled: 5
  };
  return [...sessions].sort((left, right) => {
    const statusDiff = order[left.status] - order[right.status];
    return statusDiff !== 0 ? statusDiff : right.updatedAt.localeCompare(left.updatedAt);
  });
}

export function isTerminalRunStatus(status: RunRecord["status"]): boolean {
  return status === "completed" || status === "failed" || status === "canceled";
}

export function isActiveRunForDeduplication(status: RunRecord["status"]): boolean {
  return status === "queued" ||
    status === "running" ||
    status === "paused" ||
    status === "waiting_for_approval";
}
