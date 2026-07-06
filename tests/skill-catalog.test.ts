import assert from "node:assert/strict";
import test from "node:test";

import { SkillCatalogService } from "../src/orchestrator/skill-catalog";
import type { SkillManifest } from "../src/shared/types";
import type { RegisteredTool } from "../src/tools";

function registeredTool(id: string, requiredAllowlist: string[] = ["model:generate"]): RegisteredTool {
  return {
    id,
    actionType: "read",
    requiredAllowlist,
    description: `${id} tool`,
    runtimeIsolation: {
      boundary: "none",
      networkEgress: "none",
      filesystem: "none",
      secrets: "none",
      subprocess: "none"
    }
  };
}

function skill(overrides: Partial<SkillManifest> = {}): SkillManifest {
  return {
    id: "review-skill",
    version: "1.0.0",
    description: "Review a focused artifact.",
    tools: ["model.generate"],
    promptProfile: "balanced",
    artifacts: ["review.md"],
    operatingRules: ["Use direct evidence."],
    risk: {
      level: "low",
      policyClasses: ["read-only"]
    },
    smoke: {
      description: "Validate against a fixture artifact."
    },
    ...overrides
  };
}

test("skill catalog service validates manifests with tool and profile diagnostics", async () => {
  const service = new SkillCatalogService({
    database: {
      listAgentProfiles: () => [
        {
          id: "profile_reviewer",
          role: "reviewer",
          label: "Reviewer",
          status: "active",
          source: "user",
          version: "1.0",
          toolAllowlist: ["model:generate"],
          skillIds: ["review-skill"],
          allowedPolicyClasses: ["read-only"],
          metadata: {},
          createdAt: "2026-06-21T00:00:00.000Z",
          updatedAt: "2026-06-21T00:00:00.000Z"
        }
      ]
    } as never,
    skills: {
      list: async () => []
    } as never,
    tools: {
      list: () => [registeredTool("model.generate")]
    } as never,
    workflows: {
      list: async () => []
    } as never,
    syncCapabilityInventory: async () => []
  });

  const result = await service.validateSkillManifest({ manifest: skill() });

  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
  assert.deepEqual((result.diagnostics.requiredToolTokens as string[]), ["model:generate"]);
  assert.deepEqual((result.diagnostics.compatibilityDiagnostics as { compatibleProfileIds: string[] }).compatibleProfileIds, ["profile_reviewer"]);
});

test("skill catalog service imports valid manifests and rejects unknown tool ids", async () => {
  let imported: SkillManifest | undefined;
  let syncs = 0;
  const service = new SkillCatalogService({
    database: {
      listAgentProfiles: () => []
    } as never,
    skills: {
      list: async () => imported ? [imported] : [],
      upsert: async (manifest: SkillManifest) => {
        imported = manifest;
        return manifest;
      }
    } as never,
    tools: {
      list: () => [registeredTool("model.generate")]
    } as never,
    workflows: {
      list: async () => []
    } as never,
    syncCapabilityInventory: async () => {
      syncs += 1;
      return [];
    }
  });

  await assert.rejects(
    () => service.importSkillManifest({ manifest: skill({ tools: ["missing.tool"] }) }),
    /Unknown tool id: missing\.tool/
  );

  const importedResult = await service.importSkillManifest({ manifest: skill(), overwrite: true });

  assert.equal(importedResult.imported, true);
  assert.equal(importedResult.skill.id, "review-skill");
  assert.equal(imported?.id, "review-skill");
  assert.equal(syncs, 1);
});
