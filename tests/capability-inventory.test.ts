import assert from "node:assert/strict";
import test from "node:test";

import { CapabilityInventoryService } from "../src/orchestrator/capabilities";
import type { CapabilityRecord } from "../src/shared/types";

test("capability inventory service syncs tool, skill, workflow, and generated records", async () => {
  const records = new Map<string, CapabilityRecord>([
    [
      "tool:repo.write-text",
      {
        id: "tool:repo.write-text",
        kind: "tool",
        name: "repo.write-text",
        state: "installed",
        source: "tool-registry",
        description: "existing",
        policyClasses: ["repo-write-requires-approval"],
        profileIds: [],
        toolAllowlist: ["repo:write"],
        owner: "system",
        riskLevel: "high",
        requiresReview: false,
        reviewStatus: "not-required",
        reviewNotes: [],
        requiredInputs: [],
        smokeStatus: "unknown",
        isolationBoundary: "workspace",
        metadata: {},
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z"
      }
    ]
  ]);
  const inventory = new CapabilityInventoryService({
    database: {
      listAgentProfiles: () => [
        {
          id: "profile_builtin_coordinator",
          role: "coordinator",
          status: "active",
          toolAllowlist: ["planning:interview", "task-card:retry"],
          skillIds: [],
          allowedPolicyClasses: ["read-only", "write-to-workspace"]
        },
        {
          id: "profile_implementer",
          role: "implementer",
          status: "active",
          workflowTemplateId: "self-development",
          toolAllowlist: [],
          skillIds: ["repo-editing"],
          allowedPolicyClasses: ["read-only", "write-to-workspace", "repo-write-requires-approval"]
        },
        {
          id: "profile_browser",
          role: "browser-qa",
          status: "active",
          toolAllowlist: ["browser:control", "browser:screenshot", "browser:dom", "browser:console", "browser:network", "vision:analyze"],
          skillIds: [],
          provider: "ollama",
          model: "llava:latest",
          allowedPolicyClasses: ["read-only"]
        }
      ],
      getCapabilityRecord: (id: string) => records.get(id),
      upsertCapabilityRecord: (record: CapabilityRecord) => records.set(record.id, record),
      listCapabilityRecords: (filters: { kind?: string; state?: string } = {}) =>
        Array.from(records.values())
          .filter((record) => !filters.kind || record.kind === filters.kind)
          .filter((record) => !filters.state || record.state === filters.state)
          .sort((left, right) => left.id.localeCompare(right.id))
    } as never,
    policy: {
      evaluate: (actionType: string) => actionType === "repo-write"
        ? {
            actionClass: "repo-write-requires-approval",
            riskLevel: "high",
            requiresApproval: true,
            reason: "repo write"
          }
        : {
            actionClass: "read-only",
            riskLevel: "low",
            requiresApproval: false,
            reason: "read only"
          }
    } as never,
    workflows: {
      list: async () => [
        {
          id: "self-development",
          version: "0.1.0",
          stages: ["execute"],
          roles: ["implementer"],
          allowedTools: ["repo:write"],
          approvalRules: [{ actionType: "repo-write", required: true }],
          verifierConfig: { type: "command" }
        }
      ]
    } as never,
    skills: {
      list: async () => [
        {
          id: "repo-editing",
          version: "0.1.0",
          description: "Repo editing",
          tools: ["repo.write-text"],
          owner: "system",
          promptProfile: "balanced",
          requiredInputs: ["goal", "repoPath"],
          risk: { policyClasses: ["repo-write-requires-approval"], level: "high" }
        }
      ]
    } as never,
    tools: {
      list: () => [
        {
          id: "repo.write-text",
          actionType: "repo-write",
          requiredAllowlist: ["repo:write"],
          description: "Write repo files",
          riskLevel: "high",
          runtimeIsolation: {
            boundary: "workspace",
            networkEgress: "none",
            filesystem: "repo-write",
            secrets: "none",
            subprocess: "none"
          }
        }
      ]
    } as never,
    getModelCatalog: () => [
      {
        provider: "ollama",
        model: "llava:latest",
        status: "available",
        source: "static",
        execution: "http-local",
        privacy: "local",
        capabilities: ["vision"],
        recommendedFor: [],
        defaultForRoles: [],
        notes: []
      }
    ]
  });

  const synced = await inventory.syncCapabilityInventory();
  const ids = new Set(synced.map((record) => record.id));
  assert.ok(ids.has("tool:repo.write-text"));
  assert.ok(ids.has("skill:repo-editing"));
  assert.ok(ids.has("workflow-template:self-development"));
  assert.ok(ids.has("generated-capability:coordinator-gc-control"));
  assert.ok(ids.has("generated-capability:browser-qa-toolkit"));

  const repoWrite = await inventory.getCapability("tool:repo.write-text");
  assert.equal(repoWrite.createdAt, "2026-01-01T00:00:00.000Z");
  assert.equal(repoWrite.isolationBoundary, "workspace");
  assert.ok(repoWrite.policyClasses.includes("repo-write-requires-approval"));
  assert.ok(repoWrite.profileIds.includes("profile_implementer"));

  const repoEditing = await inventory.getCapability("skill:repo-editing");
  assert.equal(repoEditing.riskLevel, "high");
  assert.ok(repoEditing.profileIds.includes("profile_implementer"));

  const gcControl = await inventory.getCapability("generated-capability:coordinator-gc-control");
  assert.equal(gcControl.metadata.approvalAuthority, "none");
  assert.ok(gcControl.toolAllowlist.includes("workspace:git-plan"));
  assert.ok(gcControl.profileIds.includes("profile_builtin_coordinator"));

  const draftCapabilities = await inventory.listCapabilities({ state: "draft" });
  assert.ok(draftCapabilities.some((record) => record.id === "generated-capability:browser-qa-toolkit"));

  const browserProfileReview = await inventory.validateAgentProfilePermissions({
    role: "browser-qa",
    toolAllowlist: ["browser:control", "browser:screenshot", "browser:dom", "browser:console", "browser:network", "vision:analyze"],
    skillIds: [],
    allowedPolicyClasses: ["read-only"],
    provider: "ollama",
    model: "llava:latest"
  });
  assert.deepEqual(browserProfileReview.requiredModelCapabilities, ["vision"]);
  assert.ok((browserProfileReview.selectedModelCapabilities as string[]).includes("vision"));
  assert.equal((browserProfileReview.capabilityDiagnostics as { ready?: boolean }).ready, true);

  await assert.rejects(
    () => inventory.validateAgentProfilePermissions({
      role: "browser-qa",
      toolAllowlist: ["browser:control", "not:a-real-token"],
      skillIds: [],
      allowedPolicyClasses: ["read-only"],
      provider: "ollama",
      model: "llava:latest"
    }),
    /Unknown tool allowlist token\(s\): not:a-real-token/
  );
});
