import { AegisRuntimeStatusEvent, ConversationRuntimeEvent } from "./types";

export interface RuntimeStatusEventInput {
  runId?: string;
  taskSessionId?: string;
  kind: string;
  status?: ConversationRuntimeEvent["status"];
  title: string;
  summary: string;
}

export function buildAegisRuntimeStatusEvent(
  input: RuntimeStatusEventInput,
  payload: Record<string, unknown> = {}
): AegisRuntimeStatusEvent | undefined {
  const state = normalizeAegisRuntimeStatusState(input.status);
  const kind = String(input.kind || "");
  const toolName = runtimeStatusToolName(payload);
  const base = {
    schemaVersion: "aegis.runtime-status.v1" as const,
    state,
    detail: input.summary,
    runId: input.runId,
    taskSessionId: input.taskSessionId,
    rawKind: kind
  };

  if (kind === "coordinator.turn.started") {
    return {
      ...base,
      source: "coordinator",
      phase: "turn",
      label: "Inspecting request"
    };
  }
  if (kind === "coordinator.turn.completed") {
    return {
      ...base,
      source: "coordinator",
      phase: "turn",
      label: "Coordinator response ready"
    };
  }
  if (kind === "coordinator.turn.failed") {
    return {
      ...base,
      source: "coordinator",
      phase: "turn",
      label: "Coordinator turn failed"
    };
  }
  if (kind === "coordinator.tool_plan.completed") {
    return {
      ...base,
      source: "coordinator",
      phase: "tool-plan",
      label: "Selected inspection tools"
    };
  }
  if (kind === "run.queued" || kind === "coordinator.run.queued") {
    const workflowTemplateId = typeof payload.workflowTemplateId === "string" ? payload.workflowTemplateId.trim() : "";
    return {
      ...base,
      source: "workflow",
      phase: "queue",
      label: "Run queued",
      detail: workflowTemplateId ? `A ${workflowTemplateId} workflow run was queued.` : "A workflow run was queued."
    };
  }
  if (kind.startsWith("run.")) {
    return {
      ...base,
      source: "workflow",
      phase: "run",
      label: runtimeStatusRunLabel(kind, state)
    };
  }
  if (kind.startsWith("job.")) {
    return {
      ...base,
      source: "workflow",
      phase: "job",
      label: runtimeStatusJobLabel(kind, state, payload)
    };
  }
  if (kind.startsWith("task_session.")) {
    return {
      ...base,
      source: "workflow",
      phase: "agent-session",
      label: runtimeStatusTaskSessionLabel(kind, state)
    };
  }
  if (kind.startsWith("task.")) {
    return {
      ...base,
      source: "workflow",
      phase: "agent-task",
      label: runtimeStatusTaskLabel(kind, state)
    };
  }
  if (kind === "model.call.started" || kind === "coordinator.model.started" || kind === "model.called") {
    return {
      ...base,
      source: "model",
      phase: "model-call",
      label: runtimeStatusModelLabel(payload.promptKind ?? input.title),
      detail: runtimeStatusModelDetail(payload.promptKind ?? input.summary ?? input.title)
    };
  }
  if (kind === "model.completed" || kind === "model.failed") {
    return {
      ...base,
      source: "model",
      phase: "model-call",
      label: kind === "model.failed" ? "Model call failed" : "Model response complete"
    };
  }
  if (kind.startsWith("coordinator.handoff.")) {
    const handoffKind = typeof payload.handoffKind === "string" ? payload.handoffKind : kind.replace("coordinator.handoff.", "");
    return {
      ...base,
      source: handoffKind === "approval-required" ? "approval" : "workflow",
      phase: "handoff",
      label: runtimeStatusHandoffLabel(handoffKind, state)
    };
  }
  if (toolName === "runtime.verify-local-app") {
    const verifierState = runtimeStatusToolResultState(payload, state);
    return {
      ...base,
      state: verifierState,
      source: "runtime",
      phase: "runtime-verification",
      label: runtimeStatusVerifierLabel(verifierState),
      detail: runtimeStatusVerifierDetail(input.summary),
      target: runtimeStatusToolTarget(payload)
    };
  }
  if (toolName === "browser.capture-page") {
    const browserState = runtimeStatusToolResultState(payload, state);
    return {
      ...base,
      state: browserState,
      source: "browser",
      phase: "browser-inspection",
      label: runtimeStatusBrowserLabel(browserState),
      detail: runtimeStatusBrowserDetail(input.summary),
      target: runtimeStatusToolTarget(payload)
    };
  }
  const missingFileTarget = kind === "tool.failed" || kind === "tool.probe_missed" ? runtimeStatusMissingFileProbeTarget(payload, input.summary) : "";
  if (missingFileTarget) {
    return {
      ...base,
      state: "info",
      source: "tool",
      phase: "file-probe",
      label: `File not found: ${missingFileTarget}`,
      target: missingFileTarget
    };
  }
  if (kind === "coordinator.tool.started" || kind === "coordinator.tool.completed" || kind === "tool.called" || kind === "tool.completed" || kind === "tool.failed" || kind === "tool.probe_missed" || kind === "tool.blocked" || kind === "policy.denied") {
    return {
      ...base,
      source: "tool",
      phase: "tool",
      label: runtimeStatusToolLabel(state, toolName),
      target: runtimeStatusToolTarget(payload)
    };
  }
  if (kind === "artifact.written") {
    return {
      ...base,
      source: "workflow",
      phase: "artifact",
      label: "Artifact written",
      target: runtimeStatusToolTarget(payload)
    };
  }
  const workspaceLabel = runtimeStatusWorkspaceEventLabel(kind, state);
  if (workspaceLabel) {
    return {
      ...base,
      source: "tool",
      phase: "workspace",
      label: workspaceLabel,
      target: runtimeStatusToolTarget(payload)
    };
  }
  if (kind === "verifier.passed" || kind === "verifier.failed") {
    return {
      ...base,
      source: "runtime",
      phase: "verification",
      label: kind === "verifier.failed" ? "Verification failed" : "Verification passed"
    };
  }
  if (kind.startsWith("approval.")) {
    return {
      ...base,
      source: "approval",
      phase: "approval",
      label: runtimeStatusApprovalLabel(kind, state)
    };
  }
  if (kind.startsWith("coordinator.validation.") || kind.startsWith("coordinator.repair.") || kind.startsWith("coordinator.action_plan.")) {
    return {
      ...base,
      source: "coordinator",
      phase: "planning",
      label: input.title
    };
  }
  return {
    ...base,
    source: runtimeStatusGenericSource(kind),
    phase: runtimeStatusGenericPhase(kind),
    label: runtimeStatusGenericLabel(input, kind)
  };
}

function normalizeAegisRuntimeStatusState(status: ConversationRuntimeEvent["status"] | undefined): AegisRuntimeStatusEvent["state"] {
  return status ?? "info";
}

function runtimeStatusToolName(payload: Record<string, unknown>): string {
  const toolCall = isRuntimeStatusRecord(payload.toolCall) ? payload.toolCall : undefined;
  if (typeof toolCall?.name === "string") {
    return toolCall.name;
  }
  if (typeof payload.name === "string") {
    return payload.name;
  }
  const nestedPayload = isRuntimeStatusRecord(payload.payload) ? payload.payload : payload;
  if (typeof nestedPayload.tool === "string") {
    return nestedPayload.tool;
  }
  return "";
}

function runtimeStatusToolTarget(payload: Record<string, unknown>): string | undefined {
  if (typeof payload.target === "string") {
    return payload.target;
  }
  if (typeof payload.path === "string") {
    return payload.path;
  }
  const nestedPayload = isRuntimeStatusRecord(payload.payload) ? payload.payload : payload;
  if (typeof nestedPayload.target === "string") {
    return nestedPayload.target;
  }
  return typeof nestedPayload.path === "string" ? nestedPayload.path : undefined;
}

function runtimeStatusToolResultState(
  payload: Record<string, unknown>,
  fallback: AegisRuntimeStatusEvent["state"]
): AegisRuntimeStatusEvent["state"] {
  const nestedPayload = isRuntimeStatusRecord(payload.payload) ? payload.payload : payload;
  const rawStatus = typeof nestedPayload.resultStatus === "string" ? nestedPayload.resultStatus.toLowerCase() : "";
  if (rawStatus === "passed") {
    return "completed";
  }
  if (rawStatus === "failed") {
    return "failed";
  }
  if (rawStatus === "blocked") {
    return "blocked";
  }
  return fallback;
}

function runtimeStatusMissingFileProbeTarget(payload: Record<string, unknown>, summary: string): string {
  const nestedPayload = isRuntimeStatusRecord(payload.payload) ? payload.payload : payload;
  const tool = typeof nestedPayload.tool === "string" ? nestedPayload.tool : "";
  const actionType = typeof nestedPayload.actionType === "string" ? nestedPayload.actionType : "";
  const target = runtimeStatusToolTarget(payload) || "";
  const detail = [nestedPayload.detail, nestedPayload.error, summary].map((value) => String(value || "")).join(" ");
  if (!/\b(no such file|enoent|not found)\b/i.test(detail)) {
    return "";
  }
  const expectedProbe = runtimeStatusIsReadProbeTool(tool, actionType) ||
    runtimeStatusIsShellMissingFileProbe(tool, target);
  if (!expectedProbe) {
    return "";
  }
  return runtimeStatusShellProbeTarget(target) || target || "requested file";
}

function runtimeStatusIsReadProbeTool(tool: string, actionType: string): boolean {
  const normalizedTool = tool.toLowerCase();
  const normalizedAction = actionType.toLowerCase();
  const directReadTools = new Set([
    "artifact.read",
    "artifact.list",
    "filesystem.read",
    "filesystem:read",
    "file.read",
    "path.exists",
    "repo.exists",
    "repo.glob",
    "repo.list-files",
    "repo.read-text",
    "repo.search",
    "workspace.exists",
    "workspace.list-artifacts",
    "workspace.list-files",
    "workspace.read-artifact",
    "workspace.read-file",
    "workspace.readfile"
  ]);
  if (directReadTools.has(normalizedTool)) {
    return true;
  }
  if (/\b(read|list|inspect|discover|probe|exists|stat|glob|search)\b/.test(normalizedAction)) {
    return true;
  }
  return /(?:^|[.:_-])(read|list|inspect|discover|probe|exists|stat|glob|search)(?:$|[.:_-])/.test(normalizedTool) &&
    /\b(repo|workspace|artifact|file|files|filesystem|fs|path|directory|dir|tree)\b/.test(normalizedTool.replace(/[.:_-]+/g, " "));
}

function runtimeStatusIsShellMissingFileProbe(tool: string, target: string): boolean {
  const normalizedTool = tool.toLowerCase();
  const command = target.trim();
  if (!command || !(normalizedTool === "shell.run" || normalizedTool === "repo.run-check" || normalizedTool === "command.run" || normalizedTool === "runtime.exec")) {
    return false;
  }
  return /^(test\s+-[efsrd]\b|ls\b|cat\b|stat\b|find\b)/i.test(command);
}

function runtimeStatusShellProbeTarget(target: string): string {
  const command = target.trim();
  if (!command) {
    return "";
  }
  const match = command.match(/^(?:test\s+-[efsrd]|ls|cat|stat|find)\s+(?:--\s+)?(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))/i);
  return match ? match[1] || match[2] || match[3] || "" : "";
}

function runtimeStatusRunLabel(kind: string, state: AegisRuntimeStatusEvent["state"]): string {
  if (kind === "run.completed") {
    return "Run completed";
  }
  if (kind === "run.failed" || state === "failed") {
    return "Run failed";
  }
  if (kind === "run.canceled") {
    return "Run canceled";
  }
  if (kind === "run.paused") {
    return "Run paused";
  }
  if (kind === "run.blocked" || state === "blocked") {
    return "Run blocked";
  }
  if (kind === "run.resumed") {
    return "Run resumed";
  }
  return "Run update";
}

function runtimeStatusJobLabel(
  kind: string,
  state: AegisRuntimeStatusEvent["state"],
  payload: Record<string, unknown>
): string {
  const nestedPayload = isRuntimeStatusRecord(payload.payload) ? payload.payload : payload;
  const stage = typeof nestedPayload.stage === "string" ? nestedPayload.stage.toLowerCase() : "";
  if (kind === "job.queued") {
    return "Worker job queued";
  }
  if (kind === "job.started") {
    if (stage === "finalize") {
      return "Applying approved patch";
    }
    if (stage === "verify") {
      return "Checking changes";
    }
    if (stage === "execute") {
      return "Drafting changes";
    }
    if (stage === "repair") {
      return "Repairing changes";
    }
    return "Worker job started";
  }
  if (kind === "job.completed") {
    return "Worker job completed";
  }
  if (kind === "job.retry_scheduled" || kind === "job.requeued") {
    return "Worker retry scheduled";
  }
  if (state === "failed") {
    return "Worker job failed";
  }
  if (state === "blocked") {
    return "Worker job blocked";
  }
  return "Worker job update";
}

function runtimeStatusTaskLabel(kind: string, state: AegisRuntimeStatusEvent["state"]): string {
  if (kind === "task.dispatched") {
    return "Agent task started";
  }
  if (kind === "task.completed") {
    return "Agent task completed";
  }
  if (kind === "task.failed" || state === "failed") {
    return "Agent task failed";
  }
  return "Agent task update";
}

function runtimeStatusTaskSessionLabel(kind: string, state: AegisRuntimeStatusEvent["state"]): string {
  if (kind === "task_session.started") {
    return "Agent session started";
  }
  if (kind === "task_session.completed") {
    return "Agent session completed";
  }
  if (kind === "task_session.failed" || state === "failed") {
    return "Agent session failed";
  }
  if (kind === "task_session.stopped" || state === "blocked") {
    return "Agent session stopped";
  }
  return "Agent session update";
}

function runtimeStatusVerifierLabel(state: AegisRuntimeStatusEvent["state"]): string {
  if (state === "failed") {
    return "Runtime verification failed";
  }
  if (state === "blocked") {
    return "Runtime verification blocked";
  }
  if (state === "completed") {
    return "Runtime verification complete";
  }
  return "Verifying local runtime";
}

function runtimeStatusVerifierDetail(summary: string): string {
  return summary.trim() && !/runtime\.verify-local-app/i.test(summary)
    ? summary
    : "Checking local service startup, loopback health probes, and cleanup.";
}

function runtimeStatusBrowserLabel(state: AegisRuntimeStatusEvent["state"]): string {
  if (state === "failed") {
    return "Browser inspection failed";
  }
  if (state === "blocked") {
    return "Browser inspection blocked";
  }
  if (state === "completed") {
    return "Browser inspection complete";
  }
  return "Inspecting browser page";
}

function runtimeStatusBrowserDetail(summary: string): string {
  return summary.trim() && !/browser\.capture-page/i.test(summary)
    ? summary
    : "Opening the page and collecting browser evidence.";
}

function runtimeStatusModelLabel(promptKind: unknown): string {
  const value = String(promptKind || "").toLowerCase();
  if (value.includes("coding") || value.includes("implementation")) {
    return "Drafting code changes";
  }
  if (value.includes("verify") || value.includes("validation")) {
    return "Checking changes";
  }
  if (value.includes("review") || value.includes("inspect")) {
    return "Reviewing changes";
  }
  if (value.includes("plan")) {
    return "Planning";
  }
  return "Working";
}

function runtimeStatusModelDetail(promptKind: unknown): string {
  const label = runtimeStatusModelLabel(promptKind);
  if (label === "Drafting code changes") {
    return "Drafting code changes.";
  }
  if (label === "Checking changes") {
    return "Checking changes.";
  }
  if (label === "Reviewing changes") {
    return "Reviewing changes.";
  }
  if (label === "Planning") {
    return "Planning the next step.";
  }
  return "Working on the next step.";
}

function runtimeStatusHandoffLabel(handoffKind: string, state: AegisRuntimeStatusEvent["state"]): string {
  if (handoffKind === "approval-required") {
    return "Waiting for approval";
  }
  if (state === "failed" || handoffKind === "failed") {
    return "Run failed";
  }
  if (handoffKind === "stopped") {
    return "Run stopped";
  }
  return "Run summary ready";
}

function runtimeStatusToolLabel(state: AegisRuntimeStatusEvent["state"], toolName: string): string {
  const specific = runtimeStatusSpecificToolLabel(state, toolName);
  if (specific) {
    return specific;
  }
  const displayName = runtimeStatusToolDisplayName(toolName);
  if (state === "started") {
    return displayName ? `Running ${displayName}` : "Running tool";
  }
  if (state === "failed") {
    return displayName ? `${displayName} failed` : "Tool failed";
  }
  if (state === "blocked") {
    return displayName ? `${displayName} blocked` : "Tool blocked";
  }
  return displayName ? `${displayName} completed` : "Tool completed";
}

function runtimeStatusSpecificToolLabel(state: AegisRuntimeStatusEvent["state"], toolName: string): string {
  const completed = state === "completed";
  const failed = state === "failed";
  const blocked = state === "blocked";
  if (toolName === "workspace.gitStatus") {
    return failed ? "Could not check git status" : blocked ? "Git status check blocked" : completed ? "Checked git status" : "Checking git status";
  }
  if (toolName === "workspace.gitDiff") {
    return failed ? "Could not inspect workspace changes" : blocked ? "Workspace change inspection blocked" : completed ? "Checked workspace changes" : "Checking workspace changes";
  }
  if (toolName === "workspace.readFile") {
    return failed ? "Could not read file" : blocked ? "File read blocked" : completed ? "Read file" : "Reading file";
  }
  if (toolName === "project.context.read") {
    return failed ? "Could not load project context" : blocked ? "Project context blocked" : completed ? "Loaded project context" : "Loading project context";
  }
  if (toolName === "workspace.gitPlan") {
    return failed ? "Could not prepare git plan" : blocked ? "Git planning blocked" : completed ? "Prepared git plan" : "Preparing git plan";
  }
  return "";
}

function runtimeStatusToolDisplayName(toolName: string): string {
  const spaced = toolName
    .replace(/\b([a-z][a-z0-9_-]*)\.([a-z][a-z0-9_-]*)\b/gi, (_match, left: string, right: string) => {
      return `${left} ${right.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase()}`;
    })
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : "";
}

function runtimeStatusWorkspaceEventLabel(kind: string, state: AegisRuntimeStatusEvent["state"]): string {
  if (kind.startsWith("workspace.gitStatus")) {
    return runtimeStatusSpecificToolLabel(state, "workspace.gitStatus");
  }
  if (kind.startsWith("workspace.gitDiff")) {
    return runtimeStatusSpecificToolLabel(state, "workspace.gitDiff");
  }
  if (kind.startsWith("workspace.readFile")) {
    return runtimeStatusSpecificToolLabel(state, "workspace.readFile");
  }
  if (kind.startsWith("workspace.gitPlan")) {
    return runtimeStatusSpecificToolLabel(state, "workspace.gitPlan");
  }
  return "";
}

function runtimeStatusApprovalLabel(kind: string, state: AegisRuntimeStatusEvent["state"]): string {
  if (kind === "approval.requested" || state === "blocked") {
    return "Waiting for approval";
  }
  if (kind === "approval.rejected") {
    return "Approval rejected";
  }
  return "Approval approved";
}

function runtimeStatusGenericSource(kind: string): AegisRuntimeStatusEvent["source"] {
  if (kind.startsWith("coordinator.")) {
    return "coordinator";
  }
  if (kind.startsWith("model.")) {
    return "model";
  }
  if (kind.startsWith("approval.")) {
    return "approval";
  }
  if (kind.startsWith("tool.") || kind === "policy.denied") {
    return "tool";
  }
  return "workflow";
}

function runtimeStatusGenericPhase(kind: string): string {
  const prefix = kind.split(".")[0]?.trim();
  return prefix || "event";
}

function runtimeStatusGenericLabel(input: RuntimeStatusEventInput, kind: string): string {
  const title = String(input.title || "").trim();
  if (title && title !== kind) {
    return title;
  }
  return runtimeStatusToolDisplayName(kind) || "Runtime update";
}

function isRuntimeStatusRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}
