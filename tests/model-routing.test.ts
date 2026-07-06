import assert from "node:assert/strict";
import test from "node:test";

import { ModelRoutingService } from "../src/orchestrator/model-routing";
import type { AgentProfileRecord, ModelRoutingPolicy } from "../src/shared/types";

test("model routing service previews policy matches and capability fallbacks", () => {
  const profiles: AgentProfileRecord[] = [
    {
      id: "profile_coordinator",
      role: "coordinator",
      label: "Coordinator",
      status: "active",
      source: "builtin",
      version: "0.1.0",
      provider: "codex",
      model: "gpt-5.4-mini",
      toolAllowlist: [],
      skillIds: [],
      allowedPolicyClasses: ["read-only"],
      metadata: {},
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z"
    },
    {
      id: "profile_provider_smoke",
      role: "provider-smoke",
      label: "Provider Smoke",
      status: "active",
      source: "builtin",
      version: "0.1.0",
      provider: "ollama",
      model: "qwen3-coder:480b-cloud",
      toolAllowlist: [],
      skillIds: [],
      allowedPolicyClasses: ["read-only"],
      metadata: {},
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z"
    }
  ];
  const policies: ModelRoutingPolicy[] = [
    {
      id: "routepol_provider_smoke",
      status: "active",
      workflowTemplateId: "provider-smoke",
      privacy: "remote-allowed",
      preferredProvider: "ollama",
      preferredModel: "qwen3-coder:480b-cloud",
      fallbackProviders: ["codex"],
      requiresApprovalForRemote: false,
      rationale: "Keep provider smoke local.",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z"
    }
  ];
  const routing = new ModelRoutingService({
    listAgentProfiles: () => profiles,
    listModelRoutingPolicies: () => policies,
    hasProviderSecret: () => false
  });

  const policyPreview = routing.previewModelRouting({
    workflowTemplateId: "provider-smoke",
    privacy: "remote-allowed",
    requiresStructuredOutput: true
  });
  assert.equal(policyPreview.policyId, "routepol_provider_smoke");
  assert.equal(policyPreview.selected.provider, "ollama");
  assert.equal(policyPreview.selected.model, "qwen3-coder:480b-cloud");

  const decision = routing.createModelRoutingDecision({
    workflowTemplateId: "provider-smoke",
    privacy: "remote-allowed",
    requiresStructuredOutput: true
  });
  assert.equal(decision.selectedProvider, "ollama");
  assert.equal(decision.policyId, "routepol_provider_smoke");
  assert.equal(decision.explicitOverride, false);

  const capabilityPreview = routing.previewModelRouting({
    taskKind: "qa",
    provider: "ollama",
    model: "qwen3:32b",
    privacy: "remote-allowed",
    requiresVision: true
  });
  assert.notEqual(capabilityPreview.selected.provider, "ollama");
  assert.equal(capabilityPreview.selected.capabilities.includes("vision"), true);
  assert.ok(capabilityPreview.warnings.some((warning) => warning.includes("Requested provider ollama has no catalog entries")));
  assert.ok(capabilityPreview.warnings.some((warning) => warning.includes("No local secret registry entry is present")));
});
