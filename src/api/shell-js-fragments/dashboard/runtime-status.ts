export const SHELL_RUNTIME_STATUS_JS = `
function isRuntimeStatusContract(statusEvent) {
  return !!(statusEvent && typeof statusEvent === "object" && statusEvent.schemaVersion === "aegis.runtime-status.v1");
}

function normalizedRuntimeEventStatus(status) {
  const value = String(status || "info").toLowerCase().replace(/_/g, "-");
  if (value === "complete" || value === "completed" || value === "passed" || value === "success" || value === "succeeded" || value === "ok") {
    return "completed";
  }
  if (value === "fail" || value === "failed" || value === "failure" || value === "error" || value === "errored") {
    return "failed";
  }
  if (value === "blocked" || value === "needs-approval" || value === "waiting-for-approval" || value === "paused") {
    return "blocked";
  }
  if (value === "queued" || value === "pending") {
    return "queued";
  }
  if (value === "running" || value === "started" || value === "in-progress") {
    return "started";
  }
  return value || "info";
}

function commandCenterRuntimeStatus(row, runId) {
  const feedback = row && row.humanFeedback && typeof row.humanFeedback === "object" ? row.humanFeedback : null;
  const run = row && row.run ? row.run : {};
  return runtimeStatusFromFeedback(feedback, run, runId);
}

function runtimeStatusFromFeedback(feedback, run, runId) {
  const statusEvent = feedback && isRuntimeStatusContract(feedback.statusEvent) ? feedback.statusEvent : null;
  if (!statusEvent) {
    return null;
  }
  return {
    source: statusEvent.source || "run",
    phase: statusEvent.phase || "",
    state: normalizedRuntimeEventStatus(statusEvent.state || ""),
    label: String(statusEvent.label || feedback.title || run.displayName || "Run in progress"),
    detail: String(statusEvent.detail || feedback.summary || ""),
    runId: statusEvent.runId || runId || run.id || "",
    taskSessionId: statusEvent.taskSessionId || "",
    raw: statusEvent
  };
}

function runtimeStatusFromNotificationItem(item) {
  const statusEvent = item && isRuntimeStatusContract(item.statusEvent) ? item.statusEvent : null;
  if (!statusEvent) {
    return null;
  }
  return {
    source: statusEvent.source || item.category || "notification",
    phase: statusEvent.phase || item.category || "",
    state: normalizedRuntimeEventStatus(statusEvent.state || item.severity || ""),
    label: String(statusEvent.label || item.title || "Notification"),
    detail: String(statusEvent.detail || item.detail || item.description || ""),
    runId: statusEvent.runId || item.runId || "",
    taskSessionId: statusEvent.taskSessionId || "",
    raw: statusEvent
  };
}

function runtimeStatusNotificationKind(status, run) {
  const runStatus = String(run && run.status || "").toLowerCase();
  const state = status && status.state ? status.state : normalizedRuntimeEventStatus(runStatus);
  if (state === "failed" || runStatus === "failed") {
    return "danger";
  }
  if (state === "blocked" || runStatus === "waiting_for_approval" || runStatus === "paused") {
    return "attention";
  }
  return "ready";
}

function runtimeStatusIcon(status, run) {
  const runStatus = String(run && run.status || "").toLowerCase();
  const state = status && status.state ? status.state : normalizedRuntimeEventStatus(runStatus);
  const phase = String(status && status.phase || "").toLowerCase();
  const source = String(status && status.source || "").toLowerCase();
  if (state === "failed") {
    return "fa-solid fa-triangle-exclamation";
  }
  if (state === "blocked" || runStatus === "waiting_for_approval") {
    return "fa-solid fa-user-check";
  }
  if (state === "queued") {
    return "fa-solid fa-clock";
  }
  if (state === "completed") {
    return "fa-regular fa-circle-check";
  }
  if (phase === "verification" || source === "verifier") {
    return "fa-solid fa-vial-circle-check";
  }
  if (source === "model") {
    return "fa-solid fa-brain";
  }
  return "fa-solid fa-circle-nodes";
}

function userFacingLabelTitleCase(value) {
  return String(value || "")
    .replace(/\\s+/g, " ")
    .trim()
    .replace(/\\b\\w/g, function(letter) { return letter.toUpperCase(); });
}

function userFacingApprovalLabel(value) {
  const raw = String(value || "").trim();
  if (!raw) {
    return "Approval";
  }
  const labels = {
    "external-write-requires-approval": "External write approval",
    "repo-write": "Repository write",
    "repo-write-requires-approval": "Repository write approval",
    "self-extension-requires-approval": "Self-development approval",
    "write-to-workspace": "Workspace write"
  };
  return labels[raw] || userFacingLabelTitleCase(raw.replace(/[-_.:]+/g, " "));
}
`;
