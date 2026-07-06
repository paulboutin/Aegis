import type { HarnessDatabase } from "../db/database";
import {
  applyAgentProfileSettingsInputSchema,
  createAgentProfileChangeInputSchema,
  reviewAgentProfileChangeInputSchema
} from "../shared/contracts";
import { makeId } from "../shared/id";
import { nowIso } from "../shared/time";
import type {
  AgentProfile,
  AgentProfileChangeRequest,
  AgentProfileRecord
} from "../shared/types";
import type { WorkflowRegistry } from "../workflows";
import {
  COORDINATOR_GC_ESCALATION_RULES,
  COORDINATOR_GC_HUMAN_REQUIRED_ACTIONS,
  COORDINATOR_GC_TOOL_ALLOWLIST,
  type AgentProfilePermissionReviewInput
} from "./capabilities";

interface AgentProfileServiceDependencies {
  database: HarnessDatabase;
  workflows: WorkflowRegistry;
  validateAgentProfilePermissions: (profile: AgentProfilePermissionReviewInput) => Promise<Record<string, unknown>>;
}

export class AgentProfileService {
  public constructor(private readonly dependencies: AgentProfileServiceDependencies) {}

  public listAgentProfiles(filters: {
    role?: string;
    status?: string;
    workflowTemplateId?: string;
  } = {}): AgentProfileRecord[] {
    return this.dependencies.database.listAgentProfiles(filters);
  }

  public getAgentProfile(id: string): AgentProfileRecord {
    const profile = this.dependencies.database.getAgentProfile(id);

    if (!profile) {
      throw new Error(`Agent profile not found: ${id}`);
    }

    return profile;
  }

  public async deleteAgentProfile(id: string): Promise<{ deleted: true }> {
    const profile = this.dependencies.database.getAgentProfile(id);
    if (!profile) {
      throw new Error(`Agent profile not found: ${id}`);
    }
    if (profile.source !== "user") {
      throw new Error("Protected agent profiles cannot be deleted. Create or edit a user profile override instead.");
    }
    this.dependencies.database.deleteAgentProfile(id);
    if (profile.workflowTemplateId || id.startsWith("profile_builtin_")) {
      await this.syncAgentProfileRegistry();
    }
    return { deleted: true };
  }

  public async syncAgentProfileRegistry(): Promise<AgentProfileRecord[]> {
    const timestamp = nowIso();
    const profiles: AgentProfileRecord[] = [
      {
        id: "profile_builtin_coordinator",
        role: "coordinator",
        label: "Coordinator",
        description: "Owns workflow planning, task-card orchestration, specialist delegation, run controls, and explicitly requested git operations without high-risk self-approval authority.",
        status: "active",
        source: "builtin",
        version: "1.0",
        promptProfile: "force",
        toolAllowlist: COORDINATOR_GC_TOOL_ALLOWLIST,
        approvalPolicyClass: "read-only",
        skillIds: ["coordinator-automation-ops"],
        allowedPolicyClasses: ["read-only", "write-to-workspace"],
        metadata: {
          approvalAuthority: "none",
          delegationPolicy: "plan-and-delegate",
          gcRole: "owner-orchestrator",
          taskCardAuthority: ["create", "queue", "retry", "block", "escalate", "mark-complete"],
          allowedRunControls: ["queue", "pause", "resume", "cancel", "retry-task", "block-task", "escalate-task"],
          approvalPolicy: {
            approvalAuthority: "none",
            coordinatorAllowedDecisions: ["pre-execution-self-development-start"],
            humanRequiredFor: COORDINATOR_GC_HUMAN_REQUIRED_ACTIONS,
            explicitUserGitAuthorization: true
          },
          escalationRules: COORDINATOR_GC_ESCALATION_RULES
        },
        createdAt: timestamp,
        updatedAt: timestamp
      },
      {
        id: "profile_builtin_workflow_automation",
        role: "workflow-automation",
        label: "Workflow Automation",
        description: "Builds and runs low-risk workflow automations that can read connected services and hand structured work to the coordinator.",
        status: "active",
        source: "builtin",
        version: "1.0",
        promptProfile: "balanced",
        toolAllowlist: [
          "model:generate",
          "workflow:plan",
          "gmail:read",
          "external-read",
          "gmail:state",
          "store:read",
          "store:write",
          "email:parse",
          "data:read",
          "data:map",
          "data:template",
          "data:validate",
          "flow:filter",
          "flow:loop",
          "run:queue",
          "coordinator:queue",
          "agent:coordinator-handoff",
          "notify:dashboard",
          "filesystem:workspace-write"
        ],
        approvalPolicyClass: "read-only",
        skillIds: ["automation-authoring"],
        allowedPolicyClasses: ["read-only", "write-to-workspace"],
        metadata: {
          specialization: "workflow-automation",
          connectors: ["gmail"]
        },
        createdAt: timestamp,
        updatedAt: timestamp
      },
      {
        id: "profile_builtin_browser_qa",
        role: "browser-qa",
        label: "Browser QA",
        description: "Uses browser automation evidence, screenshots, and visual analysis for UI/runtime QA.",
        status: "active",
        source: "builtin",
        version: "1.0",
        promptProfile: "critic",
        toolAllowlist: [
          "model:generate",
          "agent:qa-browser",
          "browser:control",
          "browser:screenshot",
          "browser:dom",
          "browser:console",
          "browser:network",
          "runtime:verify-local",
          "verifier:command",
          "vision:analyze",
          "filesystem:workspace-write"
        ],
        approvalPolicyClass: "read-only",
        skillIds: ["dashboard-qa", "runtime-verification"],
        allowedPolicyClasses: ["read-only", "write-to-workspace"],
        metadata: {
          requiredModelCapabilities: ["vision"],
          specialization: "browser-visual-qa"
        },
        createdAt: timestamp,
        updatedAt: timestamp
      },
      {
        id: "profile_builtin_ux_auditor",
        role: "ux-auditor",
        label: "UX Auditor",
        description: "Runs app-map-first usability audits with task-path walking, heuristic scoring, accessibility-operability checks, and screenshot policy validation.",
        status: "active",
        source: "builtin",
        version: "1.0",
        promptProfile: "critic",
        toolAllowlist: [
          "model:generate",
          "agent:qa-browser",
          "browser:control",
          "browser:screenshot",
          "browser:dom",
          "browser:console",
          "browser:network",
          "runtime:verify-local",
          "verifier:command",
          "vision:analyze",
          "ux:app-map",
          "ux:task-run",
          "ux:heuristic-eval",
          "ux:accessibility",
          "ux:screenshot-policy",
          "filesystem:read",
          "filesystem:workspace-write",
          "workspace-write"
        ],
        approvalPolicyClass: "read-only",
        skillIds: ["runtime-verification", "ux-usability-audit"],
        allowedPolicyClasses: ["read-only", "write-to-workspace"],
        metadata: {
          requiredModelCapabilities: ["vision"],
          specialization: "app-map-first-usability-audit",
          standards: ["NN/g heuristics", "WCAG 2.2-oriented operability checks"]
        },
        createdAt: timestamp,
        updatedAt: timestamp
      },
      {
        id: "profile_builtin_visual_asset_designer",
        role: "visual-asset-designer",
        label: "Visual Asset Designer",
        description: "Generates raster images and editable presentation decks through configured specialist media-generation adapters.",
        status: "active",
        source: "builtin",
        version: "1.0",
        promptProfile: "balanced",
        toolAllowlist: ["model:image-generate", "model:presentation-generate", "filesystem:read", "filesystem:workspace-write"],
        approvalPolicyClass: "write-to-workspace",
        skillIds: [],
        allowedPolicyClasses: ["read-only", "write-to-workspace"],
        metadata: {
          requiredModelCapabilities: ["image-generation"],
          recommendedModelCapabilities: ["presentation-generation"],
          specialization: "visual-asset-generation"
        },
        createdAt: timestamp,
        updatedAt: timestamp
      }
    ];
    const templates = await this.dependencies.workflows.list();
    for (const template of templates) {
      const roles = new Set(template.roles);
      for (const configured of template.agentProfiles ?? []) {
        roles.add(configured.role);
      }
      for (const role of Array.from(roles).sort()) {
        const configured = template.agentProfiles?.find((profile) => profile.role === role);
        profiles.push({
          id: stableAgentProfileId(template.id, role),
          role,
          label: `${template.id} / ${role}`,
          description: `Specialist profile for ${role} in ${template.id}.`,
          status: "active",
          source: "workflow-template",
          version: template.version,
          workflowTemplateId: template.id,
          provider: configured?.provider,
          model: configured?.model,
          promptProfile: configured?.promptProfile,
          toolAllowlist: configured?.toolAllowlist ?? [],
          approvalPolicyClass: configured?.approvalPolicyClass,
          skillIds: inferAgentProfileSkillIds(template.id, role, configured),
          allowedPolicyClasses: inferAllowedPolicyClasses(configured),
          metadata: {
            workflowTemplateId: template.id,
            workflowVersion: template.version,
            configured: configured != null
          },
          createdAt: timestamp,
          updatedAt: timestamp
        });
      }
    }
    const allowedSpecialistRoles = Array.from(
      new Set(profiles.filter((profile) => profile.role !== "coordinator" && profile.status === "active").map((profile) => profile.role))
    ).sort();
    const coordinatorProfile = profiles.find((profile) => profile.id === "profile_builtin_coordinator");
    if (coordinatorProfile) {
      coordinatorProfile.metadata = {
        ...coordinatorProfile.metadata,
        allowedSpecialistRoles
      };
    }

    for (const profile of profiles) {
      const existing = this.dependencies.database.getAgentProfile(profile.id);
      if (existing?.source === "user" && existing.workflowTemplateId) {
        continue;
      }
      this.dependencies.database.upsertAgentProfile({
        ...profile,
        createdAt: existing?.createdAt ?? profile.createdAt
      });
    }

    return this.listAgentProfiles();
  }

  public async createAgentProfileChangeRequest(input: Record<string, unknown>): Promise<AgentProfileChangeRequest> {
    const parsed = createAgentProfileChangeInputSchema.parse(input);
    const target = parsed.targetProfileId ? this.dependencies.database.getAgentProfile(parsed.targetProfileId) : undefined;

    if (parsed.targetProfileId && !target) {
      throw new Error(`Agent profile not found: ${parsed.targetProfileId}`);
    }
    if (target && target.source !== "user" && (!parsed.proposedProfile.id || parsed.proposedProfile.id === target.id)) {
      throw new Error("Built-in and workflow-template profiles cannot be overwritten; propose a new user profile id instead.");
    }

    const permissionReview = await this.dependencies.validateAgentProfilePermissions(parsed.proposedProfile);
    const timestamp = nowIso();
    const proposedProfile: AgentProfileRecord = {
      id: parsed.proposedProfile.id ?? parsed.targetProfileId ?? makeId("profile_user"),
      role: parsed.proposedProfile.role,
      label: parsed.proposedProfile.label,
      description: parsed.proposedProfile.description,
      status: parsed.proposedProfile.status,
      source: "user",
      version: parsed.proposedProfile.version,
      workflowTemplateId: parsed.proposedProfile.workflowTemplateId,
      provider: parsed.proposedProfile.provider,
      model: parsed.proposedProfile.model,
      promptProfile: parsed.proposedProfile.promptProfile,
      toolAllowlist: parsed.proposedProfile.toolAllowlist,
      approvalPolicyClass: parsed.proposedProfile.approvalPolicyClass,
      skillIds: parsed.proposedProfile.skillIds,
      allowedPolicyClasses: parsed.proposedProfile.allowedPolicyClasses,
      metadata: {
        ...parsed.proposedProfile.metadata,
        proposedFromProfileId: parsed.targetProfileId,
        permissionReview
      },
      createdAt: target?.source === "user" ? target.createdAt : timestamp,
      updatedAt: timestamp
    };
    const request: AgentProfileChangeRequest = {
      id: makeId("profilechg"),
      targetProfileId: parsed.targetProfileId,
      proposedProfile,
      status: "pending",
      requestedBy: parsed.requestedBy,
      reason: parsed.reason,
      timestamps: {
        requestedAt: timestamp
      }
    };
    this.dependencies.database.createAgentProfileChangeRequest(request);
    return request;
  }

  public async applyAgentProfileSettings(input: Record<string, unknown>): Promise<AgentProfileRecord> {
    const parsed = applyAgentProfileSettingsInputSchema.parse(input);
    const target = parsed.targetProfileId ? this.dependencies.database.getAgentProfile(parsed.targetProfileId) : undefined;

    if (parsed.targetProfileId && !target) {
      throw new Error(`Agent profile not found: ${parsed.targetProfileId}`);
    }

    const permissionReview = await this.dependencies.validateAgentProfilePermissions(parsed.profile);
    const timestamp = nowIso();
    const id = target?.source === "user" || target?.source === "workflow-template"
      ? target.id
      : parsed.profile.id ?? makeId("profile_user");
    const profile: AgentProfileRecord = {
      id,
      role: parsed.profile.role,
      label: parsed.profile.label,
      description: parsed.profile.description,
      status: parsed.profile.status,
      source: "user",
      version: parsed.profile.version,
      workflowTemplateId: parsed.profile.workflowTemplateId,
      provider: parsed.profile.provider,
      model: parsed.profile.model,
      promptProfile: parsed.profile.promptProfile,
      toolAllowlist: parsed.profile.toolAllowlist,
      approvalPolicyClass: parsed.profile.approvalPolicyClass,
      skillIds: parsed.profile.skillIds,
      allowedPolicyClasses: parsed.profile.allowedPolicyClasses,
      metadata: {
        ...parsed.profile.metadata,
        appliedFromProfileId: parsed.targetProfileId,
        appliedBy: "human-dashboard",
        permissionReview
      },
      createdAt: target?.source === "user" || target?.source === "workflow-template" ? target.createdAt : timestamp,
      updatedAt: timestamp
    };

    this.dependencies.database.upsertAgentProfile(profile);
    return profile;
  }

  public listAgentProfileChangeRequests(filters: { status?: string; targetProfileId?: string } = {}): AgentProfileChangeRequest[] {
    return this.dependencies.database.listAgentProfileChangeRequests(filters);
  }

  public getAgentProfileChangeRequest(id: string): AgentProfileChangeRequest {
    const request = this.dependencies.database.getAgentProfileChangeRequest(id);

    if (!request) {
      throw new Error(`Agent profile change request not found: ${id}`);
    }

    return request;
  }

  public approveAgentProfileChangeRequest(id: string, input: Record<string, unknown> = {}): AgentProfileChangeRequest {
    const parsed = reviewAgentProfileChangeInputSchema.parse(input);
    const request = this.getAgentProfileChangeRequest(id);

    if (request.status !== "pending") {
      throw new Error(`Agent profile change request ${id} is already ${request.status}.`);
    }

    const timestamp = nowIso();
    const profile: AgentProfileRecord = {
      ...request.proposedProfile,
      metadata: {
        ...request.proposedProfile.metadata,
        approvedProfileChangeRequestId: request.id
      },
      updatedAt: timestamp
    };
    this.dependencies.database.upsertAgentProfile(profile);
    request.status = "approved";
    request.reviewerNote = parsed.reviewerNote;
    request.timestamps.reviewedAt = timestamp;
    this.dependencies.database.updateAgentProfileChangeRequest(request);
    return request;
  }

  public rejectAgentProfileChangeRequest(id: string, input: Record<string, unknown> = {}): AgentProfileChangeRequest {
    const parsed = reviewAgentProfileChangeInputSchema.parse(input);
    const request = this.getAgentProfileChangeRequest(id);

    if (request.status !== "pending") {
      throw new Error(`Agent profile change request ${id} is already ${request.status}.`);
    }

    request.status = "rejected";
    request.reviewerNote = parsed.reviewerNote;
    request.timestamps.reviewedAt = nowIso();
    this.dependencies.database.updateAgentProfileChangeRequest(request);
    return request;
  }
}

function stableAgentProfileId(workflowTemplateId: string, role: string): string {
  return `profile_${slugifyForId(workflowTemplateId)}_${slugifyForId(role)}`;
}

function slugifyForId(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "default";
}

export function inferAllowedPolicyClasses(profile: AgentProfile | undefined): string[] {
  const classes = new Set<string>(["read-only", "write-to-workspace"]);
  if (profile?.approvalPolicyClass) {
    classes.add(profile.approvalPolicyClass);
  }
  return Array.from(classes);
}

function inferAgentProfileSkillIds(workflowTemplateId: string, role: string, profile: AgentProfile | undefined): string[] {
  const skillIds = new Set(profile?.skillIds ?? []);
  const key = `${workflowTemplateId}:${role}`;

  if (
    role === "planner" ||
    role === "architect" ||
    role === "analysis-agent" ||
    key === "single-agent-coding:coding-agent"
  ) {
    skillIds.add("repo-map");
  }

  if (
    role === "implementer" ||
    role === "coding-agent"
  ) {
    skillIds.add("repo-editing");
  }

  const testTriageWorkflowIds = new Set(["coding-implementation", "self-development", "code-security-qa"]);
  if (
    (role === "verifier" && testTriageWorkflowIds.has(workflowTemplateId)) ||
    role === "static-analysis-qa" ||
    role === "security-reviewer" ||
    role === "code-quality-reviewer" ||
    role === "dependency-risk-reviewer" ||
    (role === "reviewer" && testTriageWorkflowIds.has(workflowTemplateId))
  ) {
    skillIds.add("test-triage");
  }

  if (workflowTemplateId === "research-memo") {
    skillIds.add("repo-grounded-research");
  }

  if (workflowTemplateId === "browser-qa" || workflowTemplateId === "ux-audit" || role === "browser-qa" || role === "ux-auditor") {
    skillIds.add("dashboard-qa");
    skillIds.add("runtime-verification");
  }

  if (workflowTemplateId === "security-pentest-lite") {
    if (role === "pentest-planner") {
      skillIds.add("security-test-planning");
    }
    if (role === "attack-surface-mapper") {
      skillIds.add("attack-surface-map");
    }
    if (role === "api-prober") {
      skillIds.add("api-behavioral-probing");
    }
    if (role === "finding-validator") {
      skillIds.add("finding-validation");
    }
    if (role === "pentest-reporter") {
      skillIds.add("pentest-reporting");
    }
  }

  if (role === "provider-smoke") {
    skillIds.add("provider-eval");
  }

  return Array.from(skillIds).sort();
}
