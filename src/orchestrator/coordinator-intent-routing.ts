import type {
  ConversationEvent,
  CoordinatorAction,
  CoordinatorIntent,
  CoordinatorMessageContext,
  CoordinatorMessageInput
} from "../shared/types";
import { nonEmptyString } from "./coordinator-text";

export interface PendingCoordinatorPlan {
  request: string;
  workflowTemplateId: string;
  executionMode: NonNullable<CoordinatorIntent["executionMode"]>;
  response: string;
}

export function inferCoordinatorWorkflowTemplate(request: string): string {
  const normalized = request.toLowerCase();

  if (coordinatorRequestLooksLikeScopedPentest(normalized)) {
    return "security-pentest-lite";
  }

  if (
    normalized.includes("self-development") ||
    normalized.includes("self development") ||
    normalized.includes("self-extension") ||
    normalized.includes("self extension") ||
    normalized.includes("agent mode") ||
    normalized.includes("develop itself") ||
    normalized.includes("improve itself")
  ) {
    return "self-development";
  }

  if (normalized.includes("research") || normalized.includes("memo") || normalized.includes("citation")) {
    return "research-memo";
  }

  if (normalized.includes("provider") || normalized.includes("smoke") || /\b(model plumbing|model provider|provider model)\b/.test(normalized)) {
    return "provider-smoke";
  }

  return "coding-implementation";
}

export function inferCoordinatorIntent(
  input: CoordinatorMessageInput,
  context: CoordinatorMessageContext,
  pendingPlan: PendingCoordinatorPlan | undefined
): CoordinatorIntent {
  const content = input.content.trim();
  const normalized = content.toLowerCase();
  if (pendingPlan && isPendingPlanConfirmationMessage(content)) {
    return {
      type: pendingPlan.executionMode === "workflow" ? "execute-workflow" : "execute-small",
      summary: `Confirmed plan for ${pendingPlan.workflowTemplateId}.`,
      response: buildCoordinatorQueuedRunMessage(pendingPlan.workflowTemplateId),
      workflowTemplateId: pendingPlan.workflowTemplateId,
      executionMode: pendingPlan.executionMode,
      requiresConfirmation: false,
      confidence: 0.9,
      rationale: "User confirmed the latest pending plan."
    };
  }
  if (shouldAskForCoordinatorClarification(content)) {
    return {
      type: "clarify",
      summary: "Coordinator needs a clearer goal.",
      response: "I need a little more detail before I do anything. What outcome do you want, and should I just discuss it, propose a plan, or start work?",
      requiresConfirmation: false,
      confidence: 0.8,
      rationale: "Request was too short or lacked actionable scope."
    };
  }
  if (context.activeRun && shouldRouteToStatusReport(content, context.activeRun.id)) {
    return {
      type: "status",
      summary: "User asked for active run status.",
      response: "I'll check the active run status.",
      requiresConfirmation: false,
      confidence: 0.8,
      rationale: "Message matched status-report phrasing while a run is active."
    };
  }
  if (looksLikeSteering(normalized) && context.activeRun) {
    return {
      type: "steer",
      summary: "User appears to be steering active work.",
      response: "I'll attach that as guidance to the active work.",
      requiresConfirmation: false,
      confidence: 0.7,
      rationale: "Message appears to modify active work."
    };
  }
  if (
    coordinatorRequestLooksLikeScopedPentest(content) &&
    (looksLikeExecutionRequest(normalized) || input.createRun === true || input.workflowTemplateId === "security-pentest-lite") &&
    !coordinatorRequestHasPentestMinimumScope(content)
  ) {
    return {
      type: "clarify",
      summary: "Pentest request is missing authorized scope.",
      response: "I need explicit target URLs and authorized hosts before I start a security assessment. Include exclusions, rate limits, and any test credential reference if they apply.",
      workflowTemplateId: "security-pentest-lite",
      executionMode: "workflow",
      requiresConfirmation: false,
      confidence: 0.85,
      rationale: "Security assessment runs require target URLs plus authorized host scope before active probing."
    };
  }
  if (looksLikeDiscussion(normalized)) {
    const workflowTemplateId = inferCoordinatorWorkflowTemplate(content);
    const executionMode = workflowTemplateId === "research-memo" || workflowTemplateId === "coding-implementation" ? "workflow" : "single-agent-analysis";
    return {
      type: "plan",
      summary: "Coordinator proposed a plan without starting work.",
      response: buildPlanProposalResponse(content, workflowTemplateId, executionMode),
      workflowTemplateId,
      executionMode,
      requiresConfirmation: true,
      confidence: 0.75,
      rationale: "Planning or discussion language should not start execution immediately."
    };
  }
  if (looksLikeExecutionRequest(normalized) || input.createRun === true) {
    const workflowTemplateId = input.workflowTemplateId
      ? normalizeCoordinatorWorkflowTemplate(input.workflowTemplateId)
      : inferCoordinatorWorkflowTemplate(content);
    const directRepoWrite = shouldUseDirectRepoWriteWorkflow(content, workflowTemplateId);
    const smallWorkflow = directRepoWrite && workflowTemplateId === "single-agent-coding"
      ? "single-agent-coding"
      : chooseSmallWorkflow(content, workflowTemplateId);
    const executeSmall =
      shouldUseSmallExecution(normalized, workflowTemplateId) &&
      (smallWorkflow === "single-agent-coding" || smallWorkflow === "single-agent-analysis");
    return {
      type: executeSmall ? "execute-small" : "execute-workflow",
      summary: executeSmall ? `Selected ${smallWorkflow}.` : `Selected ${workflowTemplateId}.`,
      response: buildCoordinatorQueuedRunMessage(executeSmall ? smallWorkflow : workflowTemplateId),
      workflowTemplateId: executeSmall ? smallWorkflow : workflowTemplateId,
      executionMode: executeSmall ? (smallWorkflow === "single-agent-coding" ? "single-agent-coding" : "single-agent-analysis") : "workflow",
      requiresConfirmation: false,
      confidence: 0.78,
      rationale: executeSmall ? "Request is actionable and small enough for one specialist." : "Request explicitly asks to execute a workflow-sized task."
    };
  }
  return {
    type: "chat",
    summary: "Coordinator answered conversationally.",
    response: "I can talk this through first. Tell me what outcome you want, or say “go” after a plan and I’ll start the right level of work.",
    requiresConfirmation: false,
    confidence: 0.65,
    rationale: "No direct execution or status intent was detected."
  };
}

export function normalizeCoordinatorIntent(value: unknown, fallback: CoordinatorIntent): CoordinatorIntent {
  const record = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const type = stringIn(record.type, ["chat", "clarify", "plan", "execute-small", "execute-workflow", "status", "steer"]) ?? fallback.type;
  const workflowTemplateId =
    typeof record.workflowTemplateId === "string" && record.workflowTemplateId.trim().length > 0
      ? normalizeCoordinatorWorkflowTemplate(record.workflowTemplateId)
      : fallback.workflowTemplateId;
  const executionMode = stringIn(record.executionMode, ["single-agent-coding", "single-agent-analysis", "workflow"]) ?? fallback.executionMode;
  return {
    type,
    summary: nonEmptyString(record.summary) ?? fallback.summary,
    response: nonEmptyString(record.response) ?? fallback.response,
    workflowTemplateId,
    executionMode,
    requiresConfirmation: typeof record.requiresConfirmation === "boolean" ? record.requiresConfirmation : fallback.requiresConfirmation,
    confidence: clampConfidence(record.confidence, fallback.confidence),
    rationale: nonEmptyString(record.rationale) ?? fallback.rationale
  };
}

export function resolveCoordinatorExecutionWorkflow(intent: CoordinatorIntent, content: string): string {
  if (intent.workflowTemplateId) {
    return normalizeCoordinatorWorkflowTemplate(intent.workflowTemplateId);
  }
  if (intent.type === "execute-small") {
    return chooseSmallWorkflow(content, inferCoordinatorWorkflowTemplate(content));
  }
  return inferCoordinatorWorkflowTemplate(content);
}

export function resolveCoordinatorActionWorkflowTemplate(action: Extract<CoordinatorAction, { type: "queue-run" }>, fallbackContent = ""): string {
  if (action.workflowTemplateId) {
    return normalizeCoordinatorWorkflowTemplate(action.workflowTemplateId);
  }
  const embeddedWorkflowTemplateId = extractEmbeddedCoordinatorWorkflowTemplate(action.request) ||
    extractEmbeddedCoordinatorWorkflowTemplate(fallbackContent);
  if (embeddedWorkflowTemplateId) {
    return embeddedWorkflowTemplateId;
  }
  const inferred = inferCoordinatorWorkflowTemplate(action.request);
  return shouldUseDirectRepoWriteWorkflow(action.request, inferred) || shouldUseSmallExecution(action.request.toLowerCase(), inferred)
    ? chooseSmallWorkflow(action.request, inferred)
    : inferred;
}

function shouldUseDirectRepoWriteWorkflow(content: string, workflowTemplateId: string): boolean {
  const normalized = content.toLowerCase().replace(/\s+/g, " ");
  const normalizedWorkflow = normalizeCoordinatorWorkflowTemplate(workflowTemplateId);
  if (
    normalizedWorkflow !== "coding-implementation" &&
    normalizedWorkflow !== "self-development" &&
    normalizedWorkflow !== "single-agent-coding"
  ) {
    return false;
  }
  if (!shouldRequestRepoWriteFromCoordinatorMessage(normalizedWorkflow, content)) {
    return false;
  }
  if (coordinatorUserExplicitlyAskedForDurablePlanning(normalized)) {
    return false;
  }
  return !/\b(full|multi[- ]agent|workflow-sized|durable workflow|full workflow|end-to-end workflow)\b/.test(normalized);
}

function chooseSmallWorkflow(content: string, workflowTemplateId: string): string {
  const normalizedWorkflow = normalizeCoordinatorWorkflowTemplate(workflowTemplateId);
  if (normalizedWorkflow === "single-agent-coding") {
    return "single-agent-coding";
  }
  if (normalizedWorkflow === "single-agent-analysis") {
    return "single-agent-analysis";
  }
  if (!coordinatorRequestIsExplicitReadOnlyAnalysis(content) && shouldRequestRepoWriteFromCoordinatorMessage(normalizedWorkflow, content)) {
    return "coding-implementation";
  }
  if (normalizedWorkflow === "research-memo" || /\b(analy[sz]e|inspect|review|explain|summari[sz]e)\b/i.test(content)) {
    return "single-agent-analysis";
  }
  return "coding-implementation";
}

function extractEmbeddedCoordinatorWorkflowTemplate(content: string): string | undefined {
  const match = content.match(/\bworkflow\s+template\s*:\s*([a-z0-9-]+)/i) ||
    content.match(/\bworkflowTemplateId\s*:?\s*([a-z0-9-]+)/i);
  return match ? normalizeCoordinatorWorkflowTemplate(match[1]) : undefined;
}

export function shouldUseSmallExecution(normalized: string, workflowTemplateId: string): boolean {
  if (
    workflowTemplateId === "provider-smoke" ||
    workflowTemplateId === "research-memo" ||
    workflowTemplateId === "browser-qa" ||
    workflowTemplateId === "ux-audit" ||
    workflowTemplateId === "code-security-qa" ||
    workflowTemplateId === "security-pentest-lite"
  ) {
    return false;
  }
  if (
    workflowTemplateId === "self-development" &&
    /\b(self-development|self development|self-extension|self extension|agent mode|develop itself|improve itself|full workflow|multi[- ]agent workflow)\b/.test(normalized)
  ) {
    return false;
  }
  if (/\b(full|thorough|complete|end-to-end|multi[- ]agent|workflow|research memo|citation)\b/.test(normalized)) {
    return false;
  }
  return /\b(simple|small|quick|inspect|review|explain|summarize|summary|proposal|patch proposal|fix|improve|update|change|add)\b/.test(normalized);
}

export function looksLikeExecutionRequest(normalized: string): boolean {
  return /\b(implement|run|queue|start|do it|fix|add|update|change|create|write|generate|improve|build|patch)\b/.test(normalized);
}

export function looksLikePatchProposalFollowup(content: string): boolean {
  const normalized = content.trim().toLowerCase();
  if (!/\b(implement|apply|use|accept|approve|merge|commit)\b/.test(normalized)) {
    return false;
  }
  return /\b(proposed patch|patch proposal|proposal|proposed change|patch bundle|diff)\b/.test(normalized);
}

export function shouldRequestRepoWriteFromCoordinatorMessage(workflowTemplateId: string, content: string): boolean {
  const normalizedWorkflow = normalizeCoordinatorWorkflowTemplate(workflowTemplateId);
  if (
    normalizedWorkflow !== "coding-implementation" &&
    normalizedWorkflow !== "self-development" &&
    normalizedWorkflow !== "single-agent-coding"
  ) {
    return false;
  }
  if (coordinatorRequestIsExplicitReadOnlyAnalysis(content)) {
    return false;
  }

  return /\b(implement|fix|add|update|change|create|write|edit|modify|refactor|remove|delete|build|patch|apply|improve)\b/i.test(content);
}

export function coordinatorRequestIsExplicitReadOnlyAnalysis(content: string): boolean {
  const normalized = content.toLowerCase().replace(/\s+/g, " ");
  const analysisIntent =
    /\b(audit|inspect|inventory|analy[sz]e|review|summari[sz]e|report|planning[- ]context|context[- ]gathering)\b/.test(normalized) ||
    /\bbefore (planning|creating a plan|implementation|coding|work)\b/.test(normalized);
  return coordinatorTextHasExplicitNoWriteDirective(normalized) && analysisIntent;
}

export function coordinatorRequestLooksLikeScopedPentest(content: string): boolean {
  const normalized = content.toLowerCase().replace(/\s+/g, " ");
  return (
    /\b(ai[- ]?pentest|pentest|penetration test|security assessment|attack surface map|attack-surface map)\b/.test(normalized) ||
    /\b(api|web|http)\s+(security|behavioral)\s+(probe|probes|probing|test|tests|assessment)\b/.test(normalized) ||
    /\b(authorized hosts?|allowed hosts?|in[- ]scope target|excluded paths?|rate limit)\b/.test(normalized)
  );
}

function coordinatorRequestHasPentestMinimumScope(content: string): boolean {
  const normalized = content.toLowerCase();
  return /https?:\/\/[^\s),]+/.test(content) && /\b(authorized hosts?|allowed hosts?)\s*:/i.test(normalized);
}

export function coordinatorTextHasExplicitNoWriteDirective(content: string): boolean {
  const normalized = content.toLowerCase().replace(/\s+/g, " ");
  if (
    /\bdo not (modify|edit|change|write) (any )?(files?|the repo|repo|repository|workspace|working tree|source|code|project)\s+(other than|except|besides|outside)\b/.test(normalized)
  ) {
    return false;
  }
  return (
    /\bread[- ]only (audit|analysis|inspection|review|task|run|workflow|mode)\b/.test(normalized) ||
    /\b(audit|analysis|inspection|review|task|run|workflow) is read[- ]only\b/.test(normalized) ||
    /\bdo not (modify|edit|change|write) (any )?(files?|the repo|repo|repository|workspace|working tree|source|code|project)\b/.test(normalized) ||
    /\bwithout (modifying|editing|changing|writing) (any )?(files?|the repo|repo|repository|workspace|working tree|source|code|project)\b/.test(normalized) ||
    /\bno (file )?(edits|changes|writes|commits?)\b/.test(normalized) ||
    /\bno files? (are |should be |will be )?(modified|changed|edited|written)\b/.test(normalized)
  );
}

export function coordinatorRequestShouldStayInCoordinatorForPlanningContext(userMessage: string, requestedWork: string): boolean {
  const normalized = `${userMessage} ${requestedWork}`.toLowerCase().replace(/\s+/g, " ");
  const inspectionIntent = /\b(audit|inspect|inventory|analy[sz]e|review|summari[sz]e|scan|read|look at)\b/.test(normalized);
  const planningContextIntent =
    /\b(planning[- ]context|gain context|for context|before (planning|creating a plan|implementation|coding|work)|for the plan|to plan|planning interview)\b/.test(normalized);
  const writeIntent =
    !coordinatorRequestIsExplicitReadOnlyAnalysis(normalized) &&
    /\b(implement|fix|add|update|change|create(?! (?:a )?plan)|write|edit|modify|refactor|remove|delete|build|patch|apply|commit|push)\b/.test(normalized);
  const explicitOffload = /\b(delegate|specialist|another agent|separate workstream|offload|audit artifact|write an audit report|save an audit)\b/.test(normalized);
  if (coordinatorRequestIsBroadReadOnlyAudit(normalized)) {
    return false;
  }
  return inspectionIntent && planningContextIntent && !writeIntent && !explicitOffload;
}

export function coordinatorRequestIsBroadReadOnlyAudit(content: string): boolean {
  const normalized = content.toLowerCase().replace(/\s+/g, " ");
  return (
    /\b(full|deep|comprehensive|complete|exhaustive|thorough|detailed|file[- ]level|implementation)\s+(audit|review|inventory|analysis)\b/.test(normalized) ||
    /\b(audit|review|inventory|analy[sz]e)\s+(all|every|the full|the complete|the entire|each)\b/.test(normalized) ||
    /\b(all|every|each)\s+(source )?(file|files|component|components|feature|features|flow|flows)\b/.test(normalized)
  );
}

function looksLikeDiscussion(normalized: string): boolean {
  return /\b(discuss|talk through|what do you think|should we|plan|proposal|before|approach|tradeoff|recommend)\b/.test(normalized) && !/\b(implement|run|queue|start)\b/.test(normalized);
}

function looksLikeSteering(normalized: string): boolean {
  return /\b(make it|instead|change|stop|pause|retry|resume|simpler|use |focus on|check )\b/.test(normalized);
}

function isConfirmationMessage(normalized: string): boolean {
  return /^(yes|yep|yeah|ok|okay|go|go ahead|proceed|do it|run it|queue it|start|approved|ship it)[.! ]*$/.test(normalized);
}

function isPendingPlanConfirmationMessage(content: string): boolean {
  const normalized = content.trim().toLowerCase();
  if (isConfirmationMessage(normalized)) {
    return true;
  }
  if (/\b(no|don't|do not|not now|wait|hold off|stop|cancel)\b/.test(normalized)) {
    return false;
  }
  return /\b(yes|yep|yeah|approved|approve|permission|you have permission|go ahead|proceed|do it|run it|queue it|start)\b/.test(
    normalized
  );
}

function buildPlanProposalResponse(content: string, workflowTemplateId: string, executionMode: string): string {
  const size = executionMode === "workflow" ? "a full workflow" : "one specialist";
  const approval =
    workflowTemplateId === "single-agent-coding" || workflowTemplateId === "coding-implementation" || workflowTemplateId === "self-development"
      ? "Repo writes stay gated: I will prepare a reviewed patch bundle first, then ask for human approval before applying it."
      : "No high-risk approval should be needed unless the scope changes.";
  return [
    `I’d handle this with ${size}.`,
    "",
    `Proposed route: ${workflowTemplateId}.`,
    `Scope: ${content}`,
    approval,
    "",
    "Say “go” and I’ll start it, or tell me what to change first."
  ].join("\n");
}

export function normalizeCoordinatorWorkflowTemplate(value: string): string {
  const normalized = value.trim();
  return [
    "single-agent-coding",
    "single-agent-analysis",
    "coding-implementation",
    "browser-qa",
    "ux-audit",
    "code-security-qa",
    "security-pentest-lite",
    "report-synthesizer",
    "research-memo",
    "provider-smoke",
    "self-development"
  ].includes(normalized)
    ? normalized
    : "coding-implementation";
}

export function findPendingCoordinatorPlan(events: ConversationEvent[]): PendingCoordinatorPlan | undefined {
  return events
    .slice()
    .reverse()
    .map((event) => event.metadata.pendingPlan)
    .find((candidate): candidate is PendingCoordinatorPlan => isPendingCoordinatorPlan(candidate));
}

function isPendingCoordinatorPlan(value: unknown): value is PendingCoordinatorPlan {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.request === "string" &&
    typeof record.workflowTemplateId === "string" &&
    typeof record.response === "string" &&
    (record.executionMode === "single-agent-coding" || record.executionMode === "single-agent-analysis" || record.executionMode === "workflow")
  );
}

export function coordinatorUserExplicitlyAskedForDurablePlanning(normalized: string): boolean {
  return (
    /\b(durable plan|coordinator plan|task cards?|task-card|accepted plan|implementation plan|execution checklist)\b/.test(normalized) ||
    /\b(adr|architecture document|design document|technical design|design doc|roadmap)\b/.test(normalized) ||
    /\b(make|create|write|draft|update|store|save|persist|author)\b.{0,40}\b(plan|design|architecture|adr|checklist)\b/.test(normalized)
  );
}

export function coordinatorUserAskedForWorkflowSizedPlanning(normalized: string): boolean {
  return (
    /\b(full|deep|comprehensive|complete|exhaustive|thorough|end-to-end|multi[- ]agent|workflow-sized|large|architecture|migration)\b/.test(normalized) ||
    /\b(split|break down|decompose|sequence)\b.{0,40}\b(work|tasks?|phases?|implementation)\b/.test(normalized)
  );
}

export function buildCoordinatorQueuedRunMessage(workflowTemplateId: string): string {
  if (workflowTemplateId === "research-memo") {
    return "I'm on it. I've delegated the research work to specialist agents and will bring the answer back here when it is ready.";
  }
  if (workflowTemplateId === "provider-smoke") {
    return "I'm on it. I've started a provider smoke check and will report back here with the result.";
  }
  if (workflowTemplateId === "browser-qa") {
    return "I'm on it. I've delegated browser QA and will bring back the evidence package and findings.";
  }
  if (workflowTemplateId === "ux-audit") {
    return "I'm on it. I've delegated UX audit and will bring back the app map, tested task paths, usability matrix, accessibility checks, and prioritized sticky spots.";
  }
  if (workflowTemplateId === "code-security-qa") {
    return "I'm on it. I've delegated code security and quality QA and will bring back the evidence package and findings.";
  }
  if (workflowTemplateId === "security-pentest-lite") {
    return "I'm on it. I've started a scoped security assessment and will bring back the evidence package, validated findings, and report.";
  }
  if (workflowTemplateId === "report-synthesizer") {
    return "I'm on it. I've delegated report synthesis and will bring back ranked risks, score summary, and the report section.";
  }
  if (workflowTemplateId === "self-development") {
    return "I'm on it. I've delegated the project work behind the usual approval gates and will summarize the result here when it finishes.";
  }
  if (workflowTemplateId === "single-agent-coding") {
    return "I'm on it. I've queued one coding agent and will bring the result back here when it is ready.";
  }
  return "I'm on it. I've delegated the coding work to specialist agents and will bring the result back here when it is ready.";
}

function shouldRouteToStatusReport(content: string, activeRunId: string | undefined): boolean {
  if (!activeRunId) {
    return false;
  }
  const text = content.toLowerCase();
  return /\b(status|report|progress|what happened|where are we)\b/.test(text);
}

function shouldAskForCoordinatorClarification(content: string): boolean {
  const text = content.trim().toLowerCase();
  if (text.length < 12) {
    return true;
  }
  if (/^(help|start|go|continue|do it|ok|yes|no)\.?$/.test(text)) {
    return true;
  }
  if (/\b(approve|reject)\b/.test(text) && /\b(repo|external|purchase|trade|tax|device|network|self-extension)\b/.test(text)) {
    return true;
  }
  return false;
}

function stringIn<T extends string>(value: unknown, allowed: T[]): T | undefined {
  return typeof value === "string" && allowed.includes(value as T) ? (value as T) : undefined;
}

function clampConfidence(value: unknown, fallback: number): number {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.max(0, Math.min(1, numeric)) : fallback;
}
