export interface DesignerProjectWorkflowDefaults {
  version: string;
  stages: string[];
  roles: string[];
  taskRoles?: string[];
  allowedTools: string[];
  verifierConfig: Record<string, unknown>;
  approvalRules: Array<{ actionType: string; required: boolean }>;
  repairPolicy?: { maxAttempts: number; repairStages: string[]; retryOn: string[] };
}

export const DESIGNER_PROJECT_WORKFLOW_DEFAULTS: Record<string, DesignerProjectWorkflowDefaults> = {
  "browser-qa": {
    version: "0.1.0",
    stages: ["intake", "execute", "verify", "finalize"],
    roles: ["browser-qa"],
    allowedTools: ["model:generate", "filesystem:read", "workspace-write", "filesystem:workspace-write", "agent:qa-browser", "browser:control", "browser:screenshot", "browser:dom", "browser:console", "browser:network", "runtime:verify-local", "verifier:command", "vision:analyze"],
    verifierConfig: { type: "browser-qa-contract" },
    approvalRules: []
  },
  "ux-audit": {
    version: "0.1.0",
    stages: ["intake", "execute", "verify", "finalize"],
    roles: ["ux-auditor"],
    allowedTools: ["model:generate", "filesystem:read", "workspace-write", "filesystem:workspace-write", "agent:qa-browser", "browser:control", "browser:screenshot", "browser:dom", "browser:console", "browser:network", "runtime:verify-local", "verifier:command", "vision:analyze", "ux:app-map", "ux:task-run", "ux:heuristic-eval", "ux:accessibility", "ux:screenshot-policy"],
    verifierConfig: { type: "browser-qa-contract" },
    approvalRules: []
  },
  "report-synthesizer": {
    version: "0.1.0",
    stages: ["intake", "execute", "verify", "finalize"],
    roles: ["report-synthesizer"],
    allowedTools: ["model:generate", "filesystem:read", "workspace-write", "filesystem:workspace-write"],
    verifierConfig: { type: "single-agent-output" },
    approvalRules: []
  },
  "code-security-qa": {
    version: "0.1.0",
    stages: ["intake", "execute", "verify", "finalize"],
    roles: ["static-analysis-qa", "security-reviewer", "code-quality-reviewer", "dependency-risk-reviewer"],
    allowedTools: ["model:generate", "filesystem:read", "workspace-write", "filesystem:workspace-write", "repo:read", "repo:check", "search:read", "verifier:command"],
    verifierConfig: {
      type: "code-security-qa-contract",
      qualityGate: {
        failOnSecuritySeverities: ["critical"],
        warnOnSecuritySeverities: ["high"],
        failOnQualitySeverities: [],
        warnOnQualitySeverities: ["high"],
        blockRepoWrite: true,
        blockExternalWrite: false
      }
    },
    approvalRules: []
  },
  "security-pentest-lite": {
    version: "0.1.0",
    stages: ["intake", "plan", "execute", "verify", "finalize"],
    roles: ["pentest-planner", "attack-surface-mapper", "api-prober", "finding-validator", "pentest-reporter"],
    allowedTools: [
      "model:generate",
      "filesystem:read",
      "workspace-write",
      "filesystem:workspace-write",
      "repo:read",
      "repo:check",
      "search:read",
      "external-read",
      "browser:control",
      "browser:screenshot",
      "browser:dom",
      "browser:console",
      "browser:network",
      "security:scope",
      "security:http-probe",
      "security:header-check",
      "security:cors-check",
      "security:secret-scan",
      "artifact:read",
      "artifact:write",
      "data:validate",
      "data:template",
      "flow:branch",
      "flow:filter",
      "notify:dashboard",
      "agent:review",
      "agent:delegate",
      "coordinator:queue",
      "verifier:command"
    ],
    verifierConfig: {
      type: "security-pentest-lite-contract",
      qualityGate: {
        failOnSeverities: ["critical"],
        warnOnSeverities: ["high"],
        requireScopeArtifact: true,
        requireEvidenceReferences: true
      }
    },
    approvalRules: []
  },
  "coding-implementation": {
    version: "1.1.0",
    stages: ["intake", "plan", "prepare", "execute", "verify", "repair", "review", "finalize"],
    roles: ["planner", "implementer", "verifier", "architect", "reviewer"],
    taskRoles: ["planner", "implementer", "verifier", "reviewer"],
    allowedTools: ["filesystem:read", "workspace-write", "filesystem:workspace-write", "verifier:command", "model:generate", "repo:read", "repo:write", "repo:check", "search:read"],
    verifierConfig: { type: "command" },
    approvalRules: [{ actionType: "repo-write", required: true }],
    repairPolicy: { maxAttempts: 1, repairStages: ["repair"], retryOn: ["verifier-failed"] }
  },
  "provider-smoke": {
    version: "1.0.0",
    stages: ["intake", "execute", "verify", "finalize"],
    roles: ["provider-smoke", "verifier"],
    allowedTools: ["workspace-write", "filesystem:workspace-write", "filesystem:read", "model:generate", "agent:ask", "agent:classifier", "repo:check", "verifier:command"],
    verifierConfig: { type: "provider-smoke" },
    approvalRules: []
  },
  "research-memo": {
    version: "1.0.0",
    stages: ["intake", "plan", "prepare", "execute", "verify", "repair", "review", "finalize"],
    roles: ["researcher", "synthesizer", "citation-verifier", "repairer", "reviewer"],
    allowedTools: ["filesystem:read", "workspace-write", "filesystem:workspace-write", "search:read", "model:generate", "web:search", "web:fetch", "citation:extract", "repo:read", "research:ingest", "external-read", "external-write"],
    verifierConfig: { type: "citation-review" },
    approvalRules: [{ actionType: "external-write", required: true }],
    repairPolicy: { maxAttempts: 2, repairStages: ["repair"], retryOn: ["research-verification-failed"] }
  },
  "self-development": {
    version: "0.1.0",
    stages: ["intake", "plan", "prepare", "execute", "verify", "repair", "review", "finalize"],
    roles: ["planner", "implementer", "verifier", "reviewer"],
    allowedTools: ["filesystem:read", "workspace-write", "filesystem:workspace-write", "verifier:command", "model:generate", "repo:read", "repo:write", "repo:check", "search:read"],
    verifierConfig: { type: "command" },
    approvalRules: [{ actionType: "self-development", required: true }, { actionType: "repo-write", required: true }],
    repairPolicy: { maxAttempts: 1, repairStages: ["repair"], retryOn: ["verifier-failed"] }
  },
  "single-agent-analysis": {
    version: "0.1.0",
    stages: ["intake", "execute", "verify", "finalize"],
    roles: ["analysis-agent"],
    allowedTools: ["filesystem:read", "workspace-write", "filesystem:workspace-write", "model:generate", "repo:read", "search:read"],
    verifierConfig: { type: "single-agent-output" },
    approvalRules: []
  },
  "single-agent-coding": {
    version: "0.1.0",
    stages: ["intake", "execute", "verify", "finalize"],
    roles: ["coding-agent"],
    allowedTools: ["filesystem:read", "workspace-write", "filesystem:workspace-write", "model:generate", "repo:read", "repo:write", "repo:check", "search:read", "verifier:command"],
    verifierConfig: { type: "single-agent-output" },
    approvalRules: [],
    repairPolicy: { maxAttempts: 3, repairStages: ["execute"], retryOn: ["single-agent-verification-failed"] }
  }
};

export const DESIGNER_AUTOMATION_WORKFLOW_DEFAULTS: Array<{
  id: string;
  name: string;
  draft: Record<string, unknown>;
}> = [];

export function defaultDesignerProjectWorkflowDraft(templateId: string): Record<string, unknown> {
  const defaults = DESIGNER_PROJECT_WORKFLOW_DEFAULTS[templateId];
  const agentNodes = (defaults.taskRoles ?? defaults.roles).map((role, index) => ({
    id: `node-agent-${projectWorkflowSafeId(role)}`,
    type: "agent",
    role: "agent.delegate",
    label: titleFromKebabCase(role),
    objective: defaultDesignerWorkflowObjective(templateId, role),
    promptProfile: defaultDesignerWorkflowPromptProfile(templateId, role),
    approvalPolicyClass: defaultDesignerWorkflowApprovalPolicyClass(templateId, role) ?? "",
    outputFormatter: "Agent report",
    x: 80 + index * 230,
    y: index % 2 === 0 ? 92 : 282,
    config: {
      agentRole: role,
      managedRuntimeTemplate: true,
      runtimeTemplateId: templateId,
      runtimeTemplateVersion: defaults.version,
      systemToolAllowlist: defaults.allowedTools,
      sharedProjectContext: true,
      projectContextRequired: true,
      workspaceScope: "active-project",
      reportToCoordinator: true
    }
  }));
  const nodes = [
    {
      id: "node-start",
      type: "trigger",
      role: "trigger.coordinator-chat",
      label: "Coordinator chat",
      objective: "Start from coordinator chat with the active project context.",
      config: {
        source: "coordinator.chat",
        managedRuntimeTemplate: true,
        runtimeTemplateId: templateId,
        sharedProjectContext: true
      }
    },
    ...agentNodes,
    {
      id: "node-final",
      type: "final",
      role: "finalize",
      label: "Report to coordinator",
      objective: "Publish agent reports, artifacts, approvals, verifier evidence, and final status back to the coordinator.",
      config: {
        managedRuntimeTemplate: true,
        runtimeTemplateId: templateId,
        reportTarget: "coordinator"
      }
    }
  ];
  const connectors = nodes.slice(0, -1).map((node, index) => ({
    from: String(node.id),
    to: String(nodes[index + 1].id)
  }));
  return {
    schemaVersion: 1,
    name: titleFromKebabCase(templateId),
    workflowKind: "project",
    selectedTemplateId: templateId,
    nodes,
    connectors,
    runtime: { active: true, status: "active" },
    template: {
      id: templateId,
      version: defaults.version,
      source: "project-template",
      managed: true,
      executionSupported: false,
      safeEditFields: ["label", "objective", "promptProfile", "provider", "model"]
    }
  };
}

export function defaultDesignerWorkflowObjective(templateId: string, role: string): string {
  const objectives: Record<string, string> = {
    "browser-qa:browser-qa": "Inspect a browser target using evidence-oriented QA contracts and produce screenshots, DOM/accessibility evidence, console/network observations, and structured findings.",
    "ux-audit:ux-auditor": "Run an app-map-first UX audit: generate a durable screen/state graph, walk required task paths, score NN/g-style heuristics and WCAG-oriented operability checks, and include screenshots only for recommended changes or sticky spots.",
    "code-security-qa:static-analysis-qa": "Inspect repository code, dependency metadata, configuration, and available command evidence for security, vulnerability, lint, maintainability, and best-practice risks.",
    "code-security-qa:security-reviewer": "Review Code QA security reports and handoff evidence for OWASP, CWE, auth, input-validation, crypto, configuration, and secret risks.",
    "code-security-qa:code-quality-reviewer": "Review Code QA quality reports and handoff evidence for lint, type-safety, test, complexity, duplication, maintainability, and coding-smell risks.",
    "code-security-qa:dependency-risk-reviewer": "Review Code QA dependency manifests, audit evidence, lockfiles, and supply-chain risk findings.",
    "security-pentest-lite:pentest-planner": "Validate authorization assumptions and produce a bounded security test plan with safe checks, exclusions, evidence requirements, and non-goals.",
    "security-pentest-lite:attack-surface-mapper": "Map authorized web, API, and repository attack surface into observed routes, inferred endpoints, app assets, and blocker assumptions.",
    "security-pentest-lite:api-prober": "Run bounded read-only HTTP, header, CORS, and secret-scan checks against validated scope and save evidence artifacts.",
    "security-pentest-lite:finding-validator": "Validate candidate security findings against scope, evidence references, reproducibility, severity, and duplicate status.",
    "security-pentest-lite:pentest-reporter": "Prepare an evidence-backed security assessment report with scope, methodology, limitations, findings, remediation, and retest guidance.",
    "report-synthesizer:report-synthesizer": "Synthesize completed report sections into ranked top risks, remediation order, score summary, confidence penalties, and a native report.section.v1 artifact.",
    "coding-implementation:planner": "Produce a bounded implementation plan artifact.",
    "coding-implementation:implementer": "Patch-author concrete repo edits and bounded work artifacts.",
    "coding-implementation:verifier": "Run deterministic verification and report results.",
    "coding-implementation:architect": "Review architecture risks and integration constraints.",
    "coding-implementation:reviewer": "Summarize results, patch-bundle evidence, and repo-write approval status.",
    "provider-smoke:provider-smoke": "Verify that the selected provider and model execute through the harness and return structured JSON.",
    "provider-smoke:verifier": "Verify provider smoke artifacts and model-call metadata.",
    "research-memo:researcher": "Collect evidence and write an evidence log.",
    "research-memo:synthesizer": "Produce a structured memo from collected evidence.",
    "research-memo:citation-verifier": "Check citations and evidence completeness.",
    "research-memo:repairer": "Repair memo and evidence artifacts using verifier findings.",
    "research-memo:reviewer": "Prepare final package for review.",
    "self-development:planner": "Plan a bounded Aegis self-development change without granting approval authority.",
    "self-development:implementer": "Patch-author concrete Aegis repo edits as a workspace proposal; do not mutate the repo directly.",
    "self-development:verifier": "Run required build, test, scope, and patch-bundle checks before approval.",
    "self-development:reviewer": "Summarize self-development risks, rollback notes, and coordinator patch-review evidence.",
    "single-agent-analysis:analysis-agent": "Inspect context or repository state and produce a concise answer, review, or recommendation without repo writes.",
    "single-agent-coding:coding-agent": "Patch-author a small scoped coding change or produce a concise repository-inspection answer."
  };
  return objectives[`${templateId}:${role}`] ?? `Complete ${role} work.`;
}

export function titleFromKebabCase(value: string): string {
  return value
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`)
    .join(" ");
}

export function defaultDesignerWorkflowPromptProfile(templateId: string, role: string): string {
  const profiles: Record<string, string> = {
    "browser-qa:browser-qa": "critic",
    "ux-audit:ux-auditor": "critic",
    "code-security-qa:static-analysis-qa": "critic",
    "code-security-qa:security-reviewer": "critic",
    "code-security-qa:code-quality-reviewer": "critic",
    "code-security-qa:dependency-risk-reviewer": "critic",
    "security-pentest-lite:pentest-planner": "critic",
    "security-pentest-lite:attack-surface-mapper": "critic",
    "security-pentest-lite:api-prober": "critic",
    "security-pentest-lite:finding-validator": "critic",
    "security-pentest-lite:pentest-reporter": "balanced",
    "report-synthesizer:report-synthesizer": "critic",
    "coding-implementation:planner": "force",
    "coding-implementation:implementer": "balanced",
    "coding-implementation:verifier": "critic",
    "coding-implementation:architect": "critic",
    "coding-implementation:reviewer": "critic",
    "provider-smoke:provider-smoke": "balanced",
    "provider-smoke:verifier": "critic",
    "research-memo:researcher": "force",
    "research-memo:synthesizer": "force",
    "research-memo:citation-verifier": "critic",
    "research-memo:repairer": "critic",
    "research-memo:reviewer": "critic",
    "self-development:planner": "force",
    "self-development:implementer": "balanced",
    "self-development:verifier": "critic",
    "self-development:reviewer": "critic",
    "single-agent-analysis:analysis-agent": "balanced",
    "single-agent-coding:coding-agent": "balanced"
  };
  return profiles[`${templateId}:${role}`] ?? "balanced";
}

export function defaultDesignerWorkflowApprovalPolicyClass(templateId: string, role: string): string | undefined {
  if (templateId === "browser-qa" || templateId === "ux-audit" || templateId === "code-security-qa" || templateId === "security-pentest-lite" || templateId === "report-synthesizer") {
    return "read-only";
  }
  if (templateId === "research-memo" && role === "reviewer") {
    return "external-write-requires-approval";
  }
  if ((templateId === "coding-implementation" || templateId === "self-development") && role === "reviewer") {
    return "repo-write-requires-approval";
  }
  if (templateId === "self-development") {
    return "self-extension-requires-approval";
  }
  return undefined;
}

export function projectWorkflowSafeId(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "task";
}
