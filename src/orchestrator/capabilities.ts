import type { HarnessDatabase } from "../db/database";
import type { PolicyEngine } from "../policy";
import type { SkillRegistry } from "../skills";
import { nowIso } from "../shared/time";
import { POLICY_ACTION_CLASSES } from "../shared/types";
import type {
  AgentProfileRecord,
  CapabilityRecord,
  ModelCatalogEntry,
  PolicyActionClass,
  PolicyRiskLevel,
  SkillManifest,
  WorkerProvider,
  WorkflowTemplate
} from "../shared/types";
import type { RegisteredTool, ToolRegistry } from "../tools";
import type { WorkflowRegistry } from "../workflows";
import { inferModelCapabilities, profileDeclaredModelCapabilities } from "./model-routing";

export const COORDINATOR_GC_TOOL_ALLOWLIST = [
  "workflow:plan",
  "planning:interview",
  "run:queue",
  "run:pause",
  "run:resume",
  "run:cancel",
  "run:model-recover",
  "task-card:retry",
  "task-card:block",
  "task-card:escalate",
  "coordinator:queue",
  "coordinator:plan",
  "coordinator:delegate",
  "report:create",
  "memory:read",
  "workspace:git-clone",
  "workspace:git-init",
  "workspace:git-remote-add",
  "workspace:git-status",
  "workspace:git-diff",
  "workspace:git-plan",
  "workspace:git-commit",
  "workspace:git-push",
  "workspace:git-branch",
  "workspace:git-pr-create"
];

export const COORDINATOR_GC_HUMAN_REQUIRED_ACTIONS = [
  "repo-write patch bundles",
  "external writes",
  "self-extension repo mutation",
  "purchase/trade/device/network high-risk actions"
];

export const COORDINATOR_GC_ESCALATION_RULES = [
  "Coordinator owns task-card flow and may queue, pause, resume, cancel, retry, block, and escalate workflow runs.",
  "Coordinator may execute bounded git actions only when explicitly requested by the operator.",
  "Coordinator cannot approve repo-write patch bundles or external connector side effects.",
  "Repo-write patch bundles require explicit human approval before mutation."
];

interface CapabilityInventoryServiceDependencies {
  database: HarnessDatabase;
  policy: PolicyEngine;
  workflows: WorkflowRegistry;
  skills: SkillRegistry;
  tools: ToolRegistry;
  getModelCatalog: () => ModelCatalogEntry[];
  referenceAliases?: () => string[];
}

export interface AgentProfilePermissionReviewInput {
  toolAllowlist: string[];
  skillIds: string[];
  allowedPolicyClasses: string[];
  approvalPolicyClass?: string;
  role?: string;
  provider?: WorkerProvider;
  model?: string;
  metadata?: Record<string, unknown>;
  workflowTemplateId?: string;
}

export class CapabilityInventoryService {
  public constructor(private readonly dependencies: CapabilityInventoryServiceDependencies) {}

  public async syncCapabilityInventory(): Promise<CapabilityRecord[]> {
    const timestamp = nowIso();
    const profiles = this.dependencies.database.listAgentProfiles();
    const templates = await this.dependencies.workflows.list();
    const templatesById = new Map(templates.map((template) => [template.id, template]));
    const registeredTools = this.dependencies.tools.list();
    const registeredToolsById = new Map(registeredTools.map((tool) => [tool.id, tool]));

    const records: CapabilityRecord[] = [];
    for (const tool of registeredTools) {
      const policyDecision = this.dependencies.policy.evaluate(tool.actionType);
      const genericConnectorRequest = tool.safety?.genericConnectorRequest === true;
      const runtimeIsolation = tool.runtimeIsolation;
      records.push({
        id: `tool:${tool.id}`,
        kind: "tool",
        name: tool.id,
        state: "installed",
        source: "tool-registry",
        description: tool.description,
        policyClasses: [policyDecision.actionClass],
        profileIds: profiles
          .filter((profile) => {
            const allowlist = new Set([
              ...(profile.toolAllowlist ?? []),
              ...(profile.workflowTemplateId ? templatesById.get(profile.workflowTemplateId)?.allowedTools ?? [] : [])
            ]);
            return tool.requiredAllowlist.every((token) => allowlist.has(token));
          })
          .map((profile) => profile.id)
          .sort(),
        toolAllowlist: tool.requiredAllowlist,
        owner: "system",
        riskLevel: tool.riskLevel ?? policyDecision.riskLevel,
        requiresReview: genericConnectorRequest,
        reviewStatus: genericConnectorRequest ? "pending" : "not-required",
        reviewNotes: genericConnectorRequest
          ? ["Generic OAuth API request tools are advanced escape hatches. Prefer typed connector operations; unsafe methods require an approvalPreview that matches the request."]
          : [],
        requiredInputs: tool.safety?.requiresApprovalPreview ? ["approvalPreview"] : [],
        smokeStatus: "unknown",
        isolationBoundary: runtimeIsolation?.boundary ?? inferCapabilityIsolationBoundary(tool.requiredAllowlist, tool.actionType),
        metadata: {
          actionType: tool.actionType,
          requiredAllowlist: tool.requiredAllowlist,
          visibility: tool.visibility ?? "standard",
          safety: tool.safety,
          runtimeIsolation,
          policyReason: policyDecision.reason,
          approvalRequired: policyDecision.requiresApproval
        },
        createdAt: timestamp,
        updatedAt: timestamp
      });
    }

    const skills = await this.dependencies.skills.list();
    for (const skill of skills) {
      const skillPolicyClasses: PolicyActionClass[] = skill.risk?.policyClasses ?? Array.from(
        new Set(
          skill.tools
            .map((toolId) => registeredToolsById.get(toolId))
            .filter((tool): tool is RegisteredTool => Boolean(tool))
            .map((tool) => this.dependencies.policy.evaluate(tool.actionType).actionClass)
        )
      ).sort();
      const requiresReview = skill.lifecycle?.requiresReview ?? skill.risk?.requiresHumanReview ?? false;
      records.push({
        id: `skill:${skill.id}`,
        kind: "skill",
        name: skill.id,
        version: skill.version,
        state: skill.lifecycle?.defaultState ?? "installed",
        source: "skill-manifest",
        description: skill.description,
        policyClasses: skillPolicyClasses,
        profileIds: profiles.filter((profile) => profile.skillIds.includes(skill.id)).map((profile) => profile.id).sort(),
        toolAllowlist: skill.tools,
        owner: skill.owner ?? "system",
        riskLevel: skill.risk?.level ?? highestCapabilityRiskLevel(skillPolicyClasses),
        requiresReview,
        reviewStatus: skill.lifecycle?.reviewStatus ?? (requiresReview ? "pending" : "not-required"),
        reviewNotes: skill.lifecycle?.notes ?? [],
        requiredInputs: skill.requiredInputs ?? [],
        smokeStatus: "not-required",
        smokeCommand: skill.smoke?.command,
        isolationBoundary: "workspace",
        metadata: {
          promptProfile: skill.promptProfile,
          artifacts: skill.artifacts,
          operatingRules: skill.operatingRules ?? [],
          examples: skill.examples ?? [],
          failureModes: skill.failureModes ?? [],
          compatibilityDiagnostics: buildSkillProfileCompatibilityDiagnostics(skill, profiles, templatesById, registeredToolsById),
          smokeDescription: skill.smoke?.description,
          externalSideEffects: skill.risk?.externalSideEffects ?? false
        },
        createdAt: timestamp,
        updatedAt: timestamp
      });
    }

    for (const template of templates) {
      const policyClasses: PolicyActionClass[] = Array.from(
        new Set(template.approvalRules.map((rule) => this.dependencies.policy.evaluate(rule.actionType).actionClass))
      ).sort();
      records.push({
        id: `workflow-template:${template.id}`,
        kind: "workflow-template",
        name: template.id,
        version: template.version,
        state: "enabled",
        source: "workflow-template",
        description: `Workflow template with roles: ${template.roles.join(", ")}`,
        policyClasses,
        profileIds: profiles.filter((profile) => profile.workflowTemplateId === template.id).map((profile) => profile.id).sort(),
        toolAllowlist: template.allowedTools,
        owner: "system",
        riskLevel: highestCapabilityRiskLevel(policyClasses),
        requiresReview: false,
        reviewStatus: "not-required",
        reviewNotes: [],
        requiredInputs: ["goal", "repoPath", "verifierCommand"],
        smokeStatus: "unknown",
        isolationBoundary: "workspace",
        metadata: {
          stages: template.stages,
          roles: template.roles,
          approvalRules: template.approvalRules
        },
        createdAt: timestamp,
        updatedAt: timestamp
      });
    }

    records.push({
      id: "generated-capability:coordinator-planning-interview",
      kind: "generated-capability",
      name: "Coordinator Planning Interview",
      state: "enabled",
      source: "generated",
      description: "Codex Plan-mode style coordinator interview capability with recommended multiple-choice answers and write-in responses before standard coding work is queued.",
      policyClasses: ["read-only"],
      profileIds: profiles.filter((profile) => (profile.toolAllowlist ?? []).includes("planning:interview")).map((profile) => profile.id).sort(),
      toolAllowlist: ["planning:interview"],
      owner: "system",
      riskLevel: "low",
      requiresReview: false,
      reviewStatus: "not-required",
      reviewNotes: [],
      requiredInputs: ["request", "planningChoices"],
      smokeStatus: "not-required",
      isolationBoundary: "none",
      metadata: {
        coordinatorTool: "planning.interview",
        questionLimit: 1,
        supportsWriteIn: true
      },
      createdAt: timestamp,
      updatedAt: timestamp
    });

    records.push({
      id: "generated-capability:coordinator-gc-control",
      kind: "generated-capability",
      name: "Coordinator GC Control",
      state: "enabled",
      source: "generated",
      description: "General-contractor coordinator controls for owning task-card flow, run state, specialist delegation, and explicitly requested git operations without self-approval for repo-write or external side effects.",
      policyClasses: ["read-only", "write-to-workspace"],
      profileIds: profiles.filter((profile) => (profile.toolAllowlist ?? []).includes("task-card:retry")).map((profile) => profile.id).sort(),
      toolAllowlist: COORDINATOR_GC_TOOL_ALLOWLIST,
      owner: "system",
      riskLevel: "medium",
      requiresReview: false,
      reviewStatus: "not-required",
      reviewNotes: [],
      requiredInputs: ["runId", "taskCardId", "operatorIntent"],
      smokeStatus: "not-required",
      isolationBoundary: "workspace",
      metadata: {
        gcRole: "owner-orchestrator",
        approvalAuthority: "none",
        coordinatorAllowedDecisions: ["pre-execution-self-development-start"],
        humanRequiredFor: COORDINATOR_GC_HUMAN_REQUIRED_ACTIONS,
        explicitUserGitAuthorization: true,
        doesNotGrantPolicyClasses: ["repo-write-requires-approval", "external-write-requires-approval"]
      },
      createdAt: timestamp,
      updatedAt: timestamp
    });

    records.push({
      id: "generated-capability:browser-qa-toolkit",
      kind: "generated-capability",
      name: "Browser QA Toolkit",
      state: "draft",
      source: "generated",
      description: "Prerequisite-gated browser control, screenshot capture, DOM/console/network inspection, and visual analysis tool bundle for QA agents.",
      policyClasses: ["read-only"],
      profileIds: profiles
        .filter((profile) => requiredModelCapabilitiesForProfile(profile).includes("vision"))
        .map((profile) => profile.id)
        .sort(),
      toolAllowlist: ["browser:control", "browser:screenshot", "browser:dom", "browser:console", "browser:network", "vision:analyze"],
      owner: "system",
      riskLevel: "low",
      requiresReview: true,
      reviewStatus: "pending",
      reviewNotes: ["Browser QA tools require a model that advertises the vision capability before visual analysis is allowed."],
      requiredInputs: ["targetUrl", "viewport", "testGoal"],
      smokeStatus: "unknown",
      isolationBoundary: "workspace",
      metadata: {
        requiredModelCapabilities: ["vision"],
        evidenceArtifacts: ["screenshots", "dom-snapshot", "console-log", "network-failures", "accessibility-tree", "qa-findings-json"],
        diagnostics: buildBrowserQaCapabilityDiagnostics(profiles, templatesById, this.dependencies.getModelCatalog())
      },
      createdAt: timestamp,
      updatedAt: timestamp
    });

    records.push({
      id: "generated-capability:ux-usability-toolkit",
      kind: "generated-capability",
      name: "UX Usability Toolkit",
      state: "enabled",
      source: "generated",
      description: "App-map-first UX usability audit capability with task-path walking, heuristic evaluation, WCAG-oriented operability checks, and screenshot policy validation.",
      policyClasses: ["read-only", "write-to-workspace"],
      profileIds: profiles
        .filter((profile) => profile.role === "ux-auditor" || profile.skillIds.includes("ux-usability-audit"))
        .map((profile) => profile.id)
        .sort(),
      toolAllowlist: ["ux:app-map", "ux:task-run", "ux:heuristic-eval", "ux:accessibility", "ux:screenshot-policy", "browser:control", "browser:dom", "browser:screenshot", "vision:analyze"],
      owner: "system",
      riskLevel: "medium",
      requiresReview: false,
      reviewStatus: "not-required",
      reviewNotes: [],
      requiredInputs: ["targetUrl", "taskPaths", "viewports"],
      smokeStatus: "unknown",
      isolationBoundary: "workspace",
      metadata: {
        standards: ["NN/g 10 heuristics", "WCAG 2.2 A/AA-oriented checks", "GOV.UK task-based usability testing"],
        evidenceArtifacts: ["ux/app-map.json", "ux/task-paths.json", "ux/task-runs.json", "ux/usability-matrix.json", "ux/accessibility-checks.json", "ux/screenshot-policy.json"],
        screenshotPolicy: "Only screenshots linked to recommendations, sticky spots, blocked states, visible usability issues, or accessibility/form evidence."
      },
      createdAt: timestamp,
      updatedAt: timestamp
    });

    records.push({
      id: "generated-capability:media-generation-toolkit",
      kind: "generated-capability",
      name: "Media Generation Toolkit",
      state: "draft",
      source: "generated",
      description: "Provider-adapter-backed raster image and editable presentation generation for Studio assets, workflows, automations, and specialist agents.",
      policyClasses: ["write-to-workspace"],
      profileIds: profiles
        .filter((profile) => requiredModelCapabilitiesForProfile(profile).includes("image-generation") || effectiveProfileToolAllowlist(profile, templatesById).some((tool) => tool === "model:image-generate" || tool === "model:presentation-generate"))
        .map((profile) => profile.id)
        .sort(),
      toolAllowlist: ["model:image-generate", "model:presentation-generate", "filesystem:workspace-write"],
      owner: "system",
      riskLevel: "medium",
      requiresReview: true,
      reviewStatus: "pending",
      reviewNotes: ["Media generation requires a configured provider adapter command; the harness should not downgrade infographics or presentations to hand-rolled SVG/markdown when this capability is requested."],
      requiredInputs: ["prompt", "outputPath"],
      smokeStatus: "unknown",
      isolationBoundary: "workspace",
      metadata: {
        requiredModelCapabilities: ["image-generation"],
        recommendedModelCapabilities: ["presentation-generation"],
        adapterEnv: ["AGENT_HARNESS_IMAGE_GENERATION_COMMAND", "AGENT_HARNESS_PRESENTATION_GENERATION_COMMAND"]
      },
      createdAt: timestamp,
      updatedAt: timestamp
    });

    records.push({
      id: "generated-capability:code-security-qa-toolkit",
      kind: "generated-capability",
      name: "Code Security QA Toolkit",
      state: "draft",
      source: "generated",
      description: "Evidence-grounded static analysis, dependency risk, OWASP/CWE, lint, and coding-smell report bundle for QA agents.",
      policyClasses: ["read-only"],
      profileIds: profiles
        .filter((profile) => isCodeQaRole(profile.role))
        .map((profile) => profile.id)
        .sort(),
      toolAllowlist: ["filesystem:read", "workspace-write", "model:generate", "repo:read", "repo:check", "verifier:command"],
      owner: "system",
      riskLevel: "low",
      requiresReview: true,
      reviewStatus: "pending",
      reviewNotes: ["Code security QA is read-only and must produce structured contracts with evidence references before findings are trusted."],
      requiredInputs: ["goal", "repoPath", "verifierCommand"],
      smokeStatus: "unknown",
      isolationBoundary: "workspace",
      metadata: {
        requiredModelCapabilities: [],
        recommendedModelCapabilities: ["structured-output"],
        evidenceArtifacts: ["repo-file-inventory", "source-excerpts", "dependency-manifests", "verifier-output", "security-findings-json", "quality-findings-json"],
        diagnostics: buildCodeQaCapabilityDiagnostics(profiles, templatesById, this.dependencies.getModelCatalog())
      },
      createdAt: timestamp,
      updatedAt: timestamp
    });

    records.push({
      id: "generated-capability:security-pentest-lite-toolkit",
      kind: "generated-capability",
      name: "Security Pentest Lite Toolkit",
      state: "draft",
      source: "generated",
      description: "Scoped security assessment toolkit for authorized attack-surface mapping, bounded HTTP/header/CORS probing, finding validation, reporting, and retest handoff.",
      policyClasses: ["read-only", "write-to-workspace"],
      profileIds: profiles
        .filter((profile) => profile.workflowTemplateId === "security-pentest-lite" || profile.skillIds.some((skillId) => skillId.includes("pentest") || skillId.includes("probing") || skillId.includes("finding-validation")))
        .map((profile) => profile.id)
        .sort(),
      toolAllowlist: [
        "security:scope",
        "security:http-probe",
        "security:header-check",
        "security:cors-check",
        "security:secret-scan",
        "external-read",
        "repo:read",
        "filesystem:workspace-write"
      ],
      owner: "system",
      riskLevel: "medium",
      requiresReview: true,
      reviewStatus: "pending",
      reviewNotes: ["Pentest-lite probes require explicit authorized target scope, test-account assumptions, rate limits, exclusions, and evidence artifacts before findings are trusted."],
      requiredInputs: ["targetUrls", "authorizedHosts", "goal"],
      smokeStatus: "unknown",
      isolationBoundary: "workspace",
      metadata: {
        workflowTemplateId: "security-pentest-lite",
        defaultTrigger: "coordinator-chat",
        repeatableTrigger: "trigger.security-pentest",
        evidenceArtifacts: ["pentest/scope.json", "pentest/attack-surface.json", "pentest/findings.json", "pentest/report.md", "pentest/evidence-manifest.json"],
        nonGoals: ["destructive payloads", "exploit chaining", "public-target probing without explicit authorization", "compliance attestation claims"]
      },
      createdAt: timestamp,
      updatedAt: timestamp
    });

    for (const record of records) {
      const existing = this.dependencies.database.getCapabilityRecord(record.id);
      this.dependencies.database.upsertCapabilityRecord({
        ...record,
        createdAt: existing?.createdAt ?? record.createdAt
      });
    }

    return this.dependencies.database.listCapabilityRecords();
  }

  public async listCapabilities(filters: { kind?: string; state?: string } = {}): Promise<CapabilityRecord[]> {
    await this.syncCapabilityInventory();
    return this.dependencies.database.listCapabilityRecords(filters);
  }

  public async getCapability(id: string): Promise<CapabilityRecord> {
    await this.listCapabilities();
    const record = this.dependencies.database.getCapabilityRecord(id);
    if (!record) {
      throw new Error(`Capability not found: ${id}`);
    }
    return record;
  }

  public hasCapabilityReference(id: string): boolean {
    return Boolean(this.dependencies.database.getCapabilityRecord(id)) || (this.dependencies.referenceAliases?.() ?? []).includes(id);
  }

  public async validateAgentProfilePermissions(profile: AgentProfilePermissionReviewInput): Promise<Record<string, unknown>> {
    const knownPolicyClasses = new Set<string>(POLICY_ACTION_CLASSES);
    const unknownPolicyClasses = profile.allowedPolicyClasses.filter((policyClass) => !knownPolicyClasses.has(policyClass));
    if (unknownPolicyClasses.length > 0) {
      throw new Error(`Unknown allowed policy class(es): ${unknownPolicyClasses.join(", ")}`);
    }

    if (profile.approvalPolicyClass) {
      if (!knownPolicyClasses.has(profile.approvalPolicyClass)) {
        throw new Error(`Unknown approval policy class: ${profile.approvalPolicyClass}`);
      }
      if (!profile.allowedPolicyClasses.includes(profile.approvalPolicyClass)) {
        throw new Error(`Approval policy class ${profile.approvalPolicyClass} must be included in allowedPolicyClasses.`);
      }
    }

    const knownToolAllowlist = new Set(buildKnownAgentToolAllowlist(this.dependencies.tools));
    const unknownToolAllowlist = profile.toolAllowlist.filter((tool) => !knownToolAllowlist.has(tool));
    if (unknownToolAllowlist.length > 0) {
      throw new Error(`Unknown tool allowlist token(s): ${unknownToolAllowlist.join(", ")}`);
    }

    const skillManifests = await this.dependencies.skills.list();
    const skillIds = new Set(skillManifests.map((skill) => skill.id));
    const unknownSkillIds = profile.skillIds.filter((skillId) => !skillIds.has(skillId));
    if (unknownSkillIds.length > 0) {
      throw new Error(`Unknown skill id(s): ${unknownSkillIds.join(", ")}`);
    }
    const templates = await this.dependencies.workflows.list();
    const templatesById = new Map(templates.map((template) => [template.id, template]));

    const requiredModelCapabilities = requiredModelCapabilitiesForProfile(profile);
    const selectedModel = profile.provider && profile.model
      ? this.dependencies.getModelCatalog().find((entry) =>
          entry.provider === profile.provider && (entry.model === profile.model || entry.model.endsWith(`/${profile.model}`))
        )
      : undefined;
    const selectedModelCapabilities = Array.from(new Set([
      ...(selectedModel?.capabilities ?? []),
      ...(profile.provider && profile.model ? inferModelCapabilities(profile.provider, profile.model) : []),
      ...profileDeclaredModelCapabilities(profile)
    ])).sort();
    if (requiredModelCapabilities.length > 0 && profile.provider && profile.model) {
      if (!selectedModel && selectedModelCapabilities.length === 0) {
        throw new Error(`Model catalog entry or profile-declared modelCapabilities not found for ${profile.provider}/${profile.model}; cannot validate required capability/capabilities: ${requiredModelCapabilities.join(", ")}.`);
      }
      const missingCapabilities = requiredModelCapabilities.filter((capability) => !selectedModelCapabilities.includes(capability));
      if (missingCapabilities.length > 0) {
        throw new Error(`${profile.provider}/${profile.model} does not advertise required model capability/capabilities: ${missingCapabilities.join(", ")}. Selected model capabilities: ${selectedModelCapabilities.join(", ") || "(none)"}.`);
      }
    }
    const capabilityDiagnostics = buildAgentProfileCapabilityDiagnostics(profile, {
      knownToolTokens: Array.from(knownToolAllowlist),
      requiredModelCapabilities,
      selectedModelCapabilities,
      skillCompatibility: buildProfileSkillCompatibilityDiagnostics(
        profile,
        skillManifests,
        new Map(this.dependencies.tools.list().map((tool) => [tool.id, tool])),
        templatesById
      )
    });

    return {
      validatedAt: nowIso(),
      toolAllowlist: profile.toolAllowlist,
      skillIds: profile.skillIds,
      allowedPolicyClasses: profile.allowedPolicyClasses,
      approvalPolicyClass: profile.approvalPolicyClass,
      requiredModelCapabilities,
      selectedModelCapabilities,
      capabilityDiagnostics
    };
  }
}

export function requiredModelCapabilitiesForProfile(profile: {
  role?: string;
  toolAllowlist?: string[];
  metadata?: Record<string, unknown>;
}): string[] {
  const metadataCapabilities = Array.isArray(profile.metadata?.requiredModelCapabilities)
    ? profile.metadata.requiredModelCapabilities.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];
  const toolAllowlist = profile.toolAllowlist ?? [];
  const requiresVision =
    profile.role === "browser-qa" ||
    profile.role === "ux-auditor" ||
    profile.role === "qa" ||
    Boolean(profile.metadata?.requiresVision) ||
    toolAllowlist.some((tool) => tool.startsWith("browser:") || tool === "vision:analyze");
  const requiresImageGeneration = toolAllowlist.some((tool) => tool === "model:image-generate");
  const requiresPresentationGeneration = toolAllowlist.some((tool) => tool === "model:presentation-generate");
  return Array.from(new Set([
    ...metadataCapabilities,
    ...(requiresVision ? ["vision"] : []),
    ...(requiresImageGeneration ? ["image-generation"] : []),
    ...(requiresPresentationGeneration ? ["presentation-generation"] : [])
  ])).sort();
}

export function browserQaRequiredToolTokens(): string[] {
  return ["browser:control", "browser:screenshot", "browser:dom", "browser:console", "browser:network", "vision:analyze"];
}

export function uxUsabilityRequiredToolTokens(): string[] {
  return [...browserQaRequiredToolTokens(), "ux:app-map", "ux:task-run", "ux:heuristic-eval", "ux:accessibility", "ux:screenshot-policy"];
}

export function codeQaRequiredToolTokens(): string[] {
  return ["filesystem:read", "workspace-write", "model:generate", "repo:read", "repo:check", "verifier:command"];
}

export function isCodeQaRole(role: string | undefined): boolean {
  return role === "static-analysis-qa" || role === "security-reviewer" || role === "code-quality-reviewer" || role === "dependency-risk-reviewer";
}

export function effectiveProfileToolAllowlist(profile: AgentProfileRecord, templatesById: Map<string, WorkflowTemplate>): string[] {
  return Array.from(new Set([
    ...(profile.toolAllowlist ?? []),
    ...(profile.workflowTemplateId ? templatesById.get(profile.workflowTemplateId)?.allowedTools ?? [] : [])
  ])).sort();
}

export function skillRequiredToolTokens(skill: SkillManifest, registeredToolsById: Map<string, RegisteredTool>): string[] {
  return Array.from(new Set(
    skill.tools.flatMap((toolId) => registeredToolsById.get(toolId)?.requiredAllowlist ?? [])
  )).sort();
}

function buildKnownAgentToolAllowlist(tools: ToolRegistry): string[] {
  const tokens = new Set<string>([
    "model:generate",
    "workspace-write",
    "filesystem:workspace-write",
    "workflow:plan",
    "planning:interview",
    "run:queue",
    "run:pause",
    "run:resume",
    "run:cancel",
    "task-card:retry",
    "task-card:block",
    "task-card:escalate",
    "coordinator:queue",
    "coordinator:plan",
    "coordinator:delegate",
    "report:create",
    "memory:read",
    "workspace:git-status",
    "workspace:git-diff",
    "workspace:git-clone",
    "workspace:git-init",
    "workspace:git-remote-add",
    "workspace:git-plan",
    "workspace:git-commit",
    "workspace:git-push",
    "workspace:git-branch",
    "workspace:git-pr-create",
    "external-write",
    "browser:control",
    "browser:screenshot",
    "browser:dom",
    "browser:console",
    "browser:network",
    "vision:analyze",
    "ux:app-map",
    "ux:task-run",
    "ux:heuristic-eval",
    "ux:accessibility",
    "ux:screenshot-policy",
    "model:image-generate",
    "model:presentation-generate"
  ]);

  for (const tool of tools.list()) {
    for (const token of tool.requiredAllowlist) {
      tokens.add(token);
    }
  }

  return Array.from(tokens).sort();
}

function buildProfileSkillCompatibilityDiagnostics(
  profile: { toolAllowlist: string[]; skillIds: string[]; workflowTemplateId?: string },
  skills: SkillManifest[],
  registeredToolsById: Map<string, RegisteredTool>,
  templatesById = new Map<string, WorkflowTemplate>()
): Record<string, unknown> {
  const skillIds = new Set(profile.skillIds);
  const toolAllowlist = Array.from(new Set([
    ...profile.toolAllowlist,
    ...(profile.workflowTemplateId ? templatesById.get(profile.workflowTemplateId)?.allowedTools ?? [] : [])
  ]));
  const diagnostics = skills
    .filter((skill) => skillIds.has(skill.id))
    .map((skill) => {
      const requiredToolTokens = skillRequiredToolTokens(skill, registeredToolsById);
      const unknownToolIds = skill.tools.filter((toolId) => !registeredToolsById.has(toolId)).sort();
      const missingToolTokens = requiredToolTokens.filter((token) => !toolAllowlist.includes(token));
      return {
        skillId: skill.id,
        requiredToolTokens,
        unknownToolIds,
        missingToolTokens,
        status: unknownToolIds.length > 0 ? "unknown-tool-ids" : missingToolTokens.length === 0 ? "compatible" : "missing-tool-tokens"
      };
    });
  return {
    compatibleSkillIds: diagnostics.filter((item) => item.status === "compatible").map((item) => item.skillId),
    incompatibleSkillIds: diagnostics.filter((item) => item.status !== "compatible").map((item) => item.skillId),
    diagnostics
  };
}

export function buildSkillProfileCompatibilityDiagnostics(
  skill: SkillManifest,
  profiles: AgentProfileRecord[],
  templatesById: Map<string, WorkflowTemplate>,
  registeredToolsById: Map<string, RegisteredTool>
): Record<string, unknown> {
  const requiredToolTokens = skillRequiredToolTokens(skill, registeredToolsById);
  const unknownToolIds = skill.tools.filter((toolId) => !registeredToolsById.has(toolId)).sort();
  const profileDiagnostics = profiles
    .filter((profile) => profile.skillIds.includes(skill.id))
    .map((profile) => {
      const toolAllowlist = effectiveProfileToolAllowlist(profile, templatesById);
      const profileRequiredToolTokens = profile.role === "ux-auditor" ? uxUsabilityRequiredToolTokens() : requiredToolTokens;
      const missingToolTokens = profileRequiredToolTokens.filter((token) => !toolAllowlist.includes(token));
      return {
        profileId: profile.id,
        role: profile.role,
        workflowTemplateId: profile.workflowTemplateId,
        missingToolTokens,
        status: unknownToolIds.length > 0 ? "unknown-tool-ids" : missingToolTokens.length === 0 ? "compatible" : "missing-tool-tokens"
      };
    });
  return {
    requiredToolTokens,
    unknownToolIds,
    compatibleProfileIds: profileDiagnostics.filter((profile) => profile.status === "compatible").map((profile) => profile.profileId),
    incompatibleProfileIds: profileDiagnostics.filter((profile) => profile.status !== "compatible").map((profile) => profile.profileId),
    profileDiagnostics
  };
}

function buildBrowserQaCapabilityDiagnostics(
  profiles: AgentProfileRecord[],
  templatesById: Map<string, WorkflowTemplate>,
  catalog: ModelCatalogEntry[]
): Record<string, unknown> {
  const requiredToolTokens = browserQaRequiredToolTokens();
  const requiredModelCapabilities = ["vision"];
  const profileDiagnostics = profiles
    .filter((profile) => profile.role === "browser-qa" || profile.role === "ux-auditor" || requiredModelCapabilitiesForProfile(profile).includes("vision"))
    .map((profile) => {
      const toolAllowlist = effectiveProfileToolAllowlist(profile, templatesById);
      const selectedModel = profile.provider && profile.model
        ? catalog.find((entry) => entry.provider === profile.provider && (entry.model === profile.model || entry.model.endsWith(`/${profile.model}`)))
        : undefined;
      const selectedModelCapabilities = Array.from(new Set([
        ...(selectedModel?.capabilities ?? []),
        ...(profile.provider && profile.model ? inferModelCapabilities(profile.provider, profile.model) : []),
        ...profileDeclaredModelCapabilities(profile)
      ])).sort();
      const missingToolTokens = requiredToolTokens.filter((token) => !toolAllowlist.includes(token));
      const missingModelCapabilities = profile.provider && profile.model
        ? requiredModelCapabilities.filter((capability) => !selectedModelCapabilities.includes(capability))
        : requiredModelCapabilities;
      return {
        profileId: profile.id,
        role: profile.role,
        workflowTemplateId: profile.workflowTemplateId,
        provider: profile.provider,
        model: profile.model,
        modelStatus: profile.provider && profile.model ? (missingModelCapabilities.length === 0 ? "ready" : "missing-capabilities") : "unselected",
        toolStatus: missingToolTokens.length === 0 ? "ready" : "missing-tool-tokens",
        requiredToolTokens,
        missingToolTokens,
        requiredModelCapabilities,
        selectedModelCapabilities,
        missingModelCapabilities,
        ready: missingToolTokens.length === 0 && missingModelCapabilities.length === 0
      };
    });
  return {
    requiredToolTokens,
    requiredModelCapabilities,
    readyProfileIds: profileDiagnostics.filter((profile) => profile.ready).map((profile) => profile.profileId),
    profileDiagnostics
  };
}

function buildCodeQaCapabilityDiagnostics(
  profiles: AgentProfileRecord[],
  templatesById: Map<string, WorkflowTemplate>,
  catalog: ModelCatalogEntry[]
): Record<string, unknown> {
  const requiredToolTokens = codeQaRequiredToolTokens();
  const recommendedModelCapabilities = ["structured-output"];
  const commandEvidencePrerequisites = [
    {
      id: "lint",
      scope: "quality",
      required: false,
      evidenceArtifact: "quality/evidence/lint.json",
      prerequisite: "package.json defines a lint script"
    },
    {
      id: "typecheck",
      scope: "quality",
      required: false,
      evidenceArtifact: "quality/evidence/typecheck.json",
      prerequisite: "package.json defines a typecheck script"
    },
    {
      id: "test",
      scope: "quality",
      required: false,
      evidenceArtifact: "quality/evidence/test.json",
      prerequisite: "package.json defines a test script"
    },
    {
      id: "dependency-audit",
      scope: "security",
      required: false,
      evidenceArtifact: "security/evidence/dependency-audit.json",
      prerequisite: "package.json and package-lock.json/npm-shrinkwrap.json exist; AGENT_HARNESS_CODE_QA_ENABLE_NETWORK_AUDIT=1 enables npm audit"
    },
    {
      id: "secret-scan",
      scope: "security",
      required: true,
      evidenceArtifact: "security/evidence/secret-scan.json",
      prerequisite: "repository source excerpts are readable"
    }
  ];
  const profileDiagnostics = profiles
    .filter((profile) => isCodeQaRole(profile.role))
    .map((profile) => {
      const toolAllowlist = effectiveProfileToolAllowlist(profile, templatesById);
      const selectedModel = profile.provider && profile.model
        ? catalog.find((entry) => entry.provider === profile.provider && (entry.model === profile.model || entry.model.endsWith(`/${profile.model}`)))
        : undefined;
      const selectedModelCapabilities = Array.from(new Set([
        ...(selectedModel?.capabilities ?? []),
        ...(profile.provider && profile.model ? inferModelCapabilities(profile.provider, profile.model) : []),
        ...profileDeclaredModelCapabilities(profile)
      ])).sort();
      const missingToolTokens = requiredToolTokens.filter((token) => !toolAllowlist.includes(token));
      const missingRecommendedModelCapabilities = profile.provider && profile.model
        ? recommendedModelCapabilities.filter((capability) => !selectedModelCapabilities.includes(capability))
        : recommendedModelCapabilities;
      return {
        profileId: profile.id,
        role: profile.role,
        workflowTemplateId: profile.workflowTemplateId,
        provider: profile.provider,
        model: profile.model,
        modelStatus: profile.provider && profile.model
          ? missingRecommendedModelCapabilities.length === 0 ? "ready" : "advisory-missing-capabilities"
          : "unselected",
        toolStatus: missingToolTokens.length === 0 ? "ready" : "missing-tool-tokens",
        requiredToolTokens,
        missingToolTokens,
        requiredModelCapabilities: [],
        recommendedModelCapabilities,
        selectedModelCapabilities,
        missingRecommendedModelCapabilities,
        commandEvidencePrerequisites,
        ready: missingToolTokens.length === 0
      };
    });
  return {
    requiredToolTokens,
    requiredModelCapabilities: [],
    recommendedModelCapabilities,
    commandEvidencePrerequisites,
    readyProfileIds: profileDiagnostics.filter((profile) => profile.ready).map((profile) => profile.profileId),
    profileDiagnostics
  };
}

export function buildAgentProfileCapabilityDiagnostics(
  profile: {
    role?: string;
    toolAllowlist: string[];
    provider?: string;
    model?: string;
  },
  context: {
    knownToolTokens: string[];
    requiredModelCapabilities: string[];
    selectedModelCapabilities: string[];
    skillCompatibility?: Record<string, unknown>;
  }
): Record<string, unknown> {
  const requiredToolTokens = profile.role === "ux-auditor"
    ? uxUsabilityRequiredToolTokens()
    : profile.role === "browser-qa" || profile.role === "qa" || context.requiredModelCapabilities.includes("vision")
      ? browserQaRequiredToolTokens()
    : isCodeQaRole(profile.role)
      ? codeQaRequiredToolTokens()
      : [];
  const missingToolTokens = requiredToolTokens.filter((token) => !profile.toolAllowlist.includes(token));
  const unknownRequiredToolTokens = requiredToolTokens.filter((token) => !context.knownToolTokens.includes(token));
  const missingModelCapabilities = profile.provider && profile.model
    ? context.requiredModelCapabilities.filter((capability) => !context.selectedModelCapabilities.includes(capability))
    : context.requiredModelCapabilities;
  return {
    requiredToolTokens,
    missingToolTokens,
    unknownRequiredToolTokens,
    requiredModelCapabilities: context.requiredModelCapabilities,
    selectedModelCapabilities: context.selectedModelCapabilities,
    missingModelCapabilities,
    skillCompatibility: context.skillCompatibility,
    modelStatus: profile.provider && profile.model ? (missingModelCapabilities.length === 0 ? "ready" : "missing-capabilities") : "unselected",
    ready: missingToolTokens.length === 0 && missingModelCapabilities.length === 0 && unknownRequiredToolTokens.length === 0
  };
}

function highestCapabilityRiskLevel(policyClasses: PolicyActionClass[]): PolicyRiskLevel {
  const riskOrder: PolicyRiskLevel[] = ["low", "medium", "high", "critical"];
  const levels = policyClasses.map((policyClass) => {
    switch (policyClass) {
      case "read-only":
        return "low";
      case "write-to-workspace":
        return "medium";
      case "forbidden":
      case "network-device-requires-approval":
      case "purchase-requires-approval":
      case "trade-requires-approval":
      case "tax-advice-requires-approval":
        return "critical";
      default:
        return "high";
    }
  });

  return levels.reduce<PolicyRiskLevel>(
    (highest, level) => (riskOrder.indexOf(level) > riskOrder.indexOf(highest) ? level : highest),
    "low"
  );
}

function inferCapabilityIsolationBoundary(
  allowlist: string[],
  actionType: string
): NonNullable<CapabilityRecord["isolationBoundary"]> {
  if (allowlist.some((item) => item.startsWith("network:")) || actionType.includes("network")) {
    return "network";
  }
  if (allowlist.some((item) => item.startsWith("repo:") || item.startsWith("filesystem:"))) {
    return "workspace";
  }
  if (actionType.includes("external") || actionType.includes("purchase") || actionType.includes("trade")) {
    return "external-service";
  }
  return "local-process";
}
