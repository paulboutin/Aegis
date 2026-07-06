import type { HarnessDatabase } from "../db/database";
import {
  skillManifestImportInputSchema,
  skillManifestSchema,
  skillManifestValidationInputSchema
} from "../shared/contracts";
import {
  POLICY_ACTION_CLASSES,
  SkillManifest,
  SkillManifestImportResult,
  SkillManifestValidationResult
} from "../shared/types";
import type { SkillRegistry } from "../skills";
import type { RegisteredTool, ToolRegistry } from "../tools";
import type { WorkflowRegistry } from "../workflows";
import {
  buildSkillProfileCompatibilityDiagnostics,
  skillRequiredToolTokens
} from "./capabilities";

interface SkillCatalogServiceDependencies {
  database: HarnessDatabase;
  skills: SkillRegistry;
  tools: ToolRegistry;
  workflows: WorkflowRegistry;
  syncCapabilityInventory: () => Promise<unknown>;
}

export class SkillCatalogService {
  public constructor(private readonly dependencies: SkillCatalogServiceDependencies) {}

  public async listSkills(): Promise<SkillManifest[]> {
    return this.dependencies.skills.list();
  }

  public getSkillManifestBuilderSchema(): Record<string, unknown> {
    return {
      version: "1.0",
      defaults: {
        version: "1.0.0",
        promptProfile: "force",
        tools: [],
        artifacts: [],
        requiredInputs: ["goal"],
        operatingRules: [],
        examples: [],
        failureModes: [],
        lifecycle: {
          defaultState: "enabled",
          requiresReview: false,
          reviewStatus: "not-required",
          notes: []
        },
        risk: {
          level: "low",
          policyClasses: ["read-only"],
          externalSideEffects: false,
          requiresHumanReview: false
        },
        smoke: {
          description: "Preview this skill against a sample task before attaching it to production profiles."
        }
      },
      fields: [
        { name: "id", type: "text", required: true, label: "Skill ID", placeholder: "browser-release-qa" },
        { name: "description", type: "textarea", required: true, label: "Description" },
        { name: "tools", type: "multi-select", required: true, label: "Tools", optionsSource: "tools" },
        { name: "promptProfile", type: "select", required: true, label: "Prompt profile", options: ["balanced", "critic", "force"] },
        { name: "operatingRules", type: "list", required: true, label: "Operating rules" },
        { name: "artifacts", type: "list", required: false, label: "Expected artifacts" },
        { name: "risk.level", type: "select", required: true, label: "Risk", options: ["low", "medium", "high", "critical"] },
        { name: "risk.policyClasses", type: "multi-select", required: true, label: "Policy classes", options: POLICY_ACTION_CLASSES },
        { name: "advanced", type: "section", required: false, label: "Advanced options" }
      ],
      schema: "skillManifestSchema"
    };
  }

  public async validateSkillManifest(input: unknown): Promise<SkillManifestValidationResult> {
    const parsedInput = skillManifestValidationInputSchema.parse(input);
    const result = skillManifestSchema.safeParse(parsedInput.manifest);
    if (!result.success) {
      return {
        valid: false,
        errors: result.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message
        })),
        warnings: [],
        diagnostics: {}
      };
    }

    const manifest = result.data as SkillManifest;
    const registeredToolsById = new Map(this.dependencies.tools.list().map((tool) => [tool.id, tool]));
    const unknownToolIds = manifest.tools.filter((toolId) => !registeredToolsById.has(toolId)).sort();
    const warnings = skillManifestWarnings(manifest, unknownToolIds);
    const profiles = this.dependencies.database.listAgentProfiles();
    const templates = await this.dependencies.workflows.list();
    const templatesById = new Map(templates.map((template) => [template.id, template]));
    const diagnostics = {
      unknownToolIds,
      requiredToolTokens: skillRequiredToolTokens(manifest, registeredToolsById),
      compatibilityDiagnostics: buildSkillProfileCompatibilityDiagnostics(manifest, profiles, templatesById, registeredToolsById)
    };
    return {
      valid: unknownToolIds.length === 0,
      manifest,
      errors: unknownToolIds.map((toolId) => ({
        path: "tools",
        message: `Unknown tool id: ${toolId}`
      })),
      warnings,
      diagnostics
    };
  }

  public async importSkillManifest(input: unknown): Promise<SkillManifestImportResult> {
    const parsed = skillManifestImportInputSchema.parse(input);
    const validation = await this.validateSkillManifest({ manifest: parsed.manifest });
    if (!validation.valid) {
      throw new Error(`Skill manifest is invalid: ${validation.errors.map((error) => error.message).join("; ")}`);
    }
    const skill = await this.dependencies.skills.upsert(parsed.manifest as SkillManifest, {
      overwrite: parsed.overwrite
    });
    await this.dependencies.syncCapabilityInventory();
    return {
      imported: true,
      skill,
      validation
    };
  }
}

function skillManifestWarnings(skill: SkillManifest, unknownToolIds: string[]): string[] {
  const warnings: string[] = [];
  if (unknownToolIds.length > 0) {
    warnings.push(`Unknown tool id(s): ${unknownToolIds.join(", ")}`);
  }
  if (skill.tools.length === 0) {
    warnings.push("Skills should declare at least one tool so profile compatibility can be checked.");
  }
  if ((skill.operatingRules ?? []).length === 0) {
    warnings.push("Add at least one operating rule so agents receive concrete guidance.");
  }
  if (!skill.risk?.level) {
    warnings.push("Set a risk level before attaching this skill to agent profiles.");
  }
  if (!skill.smoke?.description && !skill.smoke?.command?.length) {
    warnings.push("Add a smoke description or command so users know how to test the skill.");
  }
  return warnings;
}
