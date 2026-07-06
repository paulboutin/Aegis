import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { HarnessDatabase } from "../src/db/database";
import { AgentProfileService } from "../src/orchestrator/agent-profiles";
import type { AgentProfileRecord, WorkflowTemplate } from "../src/shared/types";
import { WorkflowRegistry } from "../src/workflows";

function profile(overrides: Partial<AgentProfileRecord> = {}): AgentProfileRecord {
  return {
    id: "profile_coding_implementation_implementer",
    role: "implementer",
    label: "Workflow Demo",
    description: "Demo profile",
    status: "active",
    source: "workflow-template",
    version: "1.0",
    workflowTemplateId: "coding-implementation",
    provider: "codex",
    model: "gpt-5.4-mini",
    promptProfile: "balanced",
    toolAllowlist: ["model:generate"],
    approvalPolicyClass: "read-only",
    skillIds: [],
    allowedPolicyClasses: ["read-only"],
    metadata: {},
    createdAt: "2026-06-21T00:00:00.000Z",
    updatedAt: "2026-06-21T00:00:00.000Z",
    ...overrides
  };
}

async function createDatabase(): Promise<{ baseDir: string; database: HarnessDatabase }> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-agent-profile-service-"));
  return {
    baseDir,
    database: new HarnessDatabase(path.join(baseDir, "harness.db"))
  };
}

function workflowRegistry(baseDir: string, templates: WorkflowTemplate[] = []): WorkflowRegistry {
  return new WorkflowRegistry(path.join(baseDir, "workflows"), {
    templateListResolver: () => templates
  });
}

function workflowTemplateForProfile(record: AgentProfileRecord): WorkflowTemplate {
  return {
    id: record.workflowTemplateId ?? "coding-implementation",
    version: record.version,
    stages: ["execute"],
    roles: [record.role],
    taskTemplates: [{ role: record.role, objective: "Exercise the profile registry." }],
    agentProfiles: [{
      role: record.role,
      provider: record.provider,
      model: record.model,
      promptProfile: record.promptProfile,
      toolAllowlist: record.toolAllowlist,
      approvalPolicyClass: record.approvalPolicyClass,
      skillIds: record.skillIds,
      allowedPolicyClasses: record.allowedPolicyClasses
    }],
    allowedTools: record.toolAllowlist ?? [],
    verifierConfig: {},
    approvalRules: []
  };
}

test("agent profile service applies workflow profile overrides and resyncs after delete", async () => {
  const { baseDir, database } = await createDatabase();
  const originalProfile = profile();
  let syncs = 0;
  const workflows = workflowRegistry(baseDir, [workflowTemplateForProfile(originalProfile)]);
  const service = new AgentProfileService({
    database,
    workflows,
    validateAgentProfilePermissions: async (input) => ({
      reviewed: true,
      toolAllowlist: input.toolAllowlist
    })
  });
  const serviceSyncAgentProfileRegistry = service.syncAgentProfileRegistry.bind(service);
  service.syncAgentProfileRegistry = async () => {
    syncs += 1;
    return serviceSyncAgentProfileRegistry();
  };

  try {
    database.upsertAgentProfile(originalProfile);

    await assert.rejects(
      () => service.deleteAgentProfile(originalProfile.id),
      /Protected agent profiles cannot be deleted/
    );

    const updated = await service.applyAgentProfileSettings({
      targetProfileId: originalProfile.id,
      profile: {
        ...originalProfile,
        id: "profile_user_should_not_replace_workflow_id",
        label: "Workflow Demo Edited",
        toolAllowlist: ["model:generate", "repo:read"]
      }
    });

    assert.equal(updated.id, originalProfile.id);
    assert.equal(updated.source, "user");
    assert.equal(updated.label, "Workflow Demo Edited");
    assert.deepEqual((updated.metadata.permissionReview as { toolAllowlist: string[] }).toolAllowlist, ["model:generate", "repo:read"]);

    await service.deleteAgentProfile(originalProfile.id);

    assert.equal(syncs, 1);
    assert.equal(service.getAgentProfile(originalProfile.id).source, "workflow-template");
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("agent profile service persists reviewed change request decisions", async () => {
  const { baseDir, database } = await createDatabase();
  const service = new AgentProfileService({
    database,
    workflows: workflowRegistry(baseDir),
    validateAgentProfilePermissions: async (input) => ({
      allowedPolicyClasses: input.allowedPolicyClasses,
      reviewed: true
    })
  });

  try {
    database.upsertAgentProfile(profile({ id: "profile_builtin_demo", source: "builtin", workflowTemplateId: undefined }));

    const request = await service.createAgentProfileChangeRequest({
      targetProfileId: "profile_builtin_demo",
      reason: "Create a reviewed user profile.",
      proposedProfile: {
        id: "profile_user_reviewed",
        role: "reviewer",
        label: "Reviewed User Profile",
        toolAllowlist: ["model:generate"],
        allowedPolicyClasses: ["read-only", "write-to-workspace"],
        skillIds: []
      }
    });

    assert.equal(request.status, "pending");
    assert.equal(database.getAgentProfile("profile_user_reviewed"), undefined);
    assert.deepEqual(
      (request.proposedProfile.metadata.permissionReview as { allowedPolicyClasses: string[] }).allowedPolicyClasses,
      ["read-only", "write-to-workspace"]
    );

    const approved = service.approveAgentProfileChangeRequest(request.id, { reviewerNote: "Looks scoped." });
    assert.equal(approved.status, "approved");
    assert.equal(approved.reviewerNote, "Looks scoped.");
    assert.equal(database.getAgentProfile("profile_user_reviewed")?.metadata.approvedProfileChangeRequestId, request.id);

    const rejected = await service.createAgentProfileChangeRequest({
      reason: "Reject this profile.",
      proposedProfile: {
        id: "profile_user_rejected",
        role: "reviewer",
        label: "Rejected User Profile",
        toolAllowlist: ["model:generate"],
        allowedPolicyClasses: ["read-only"],
        skillIds: []
      }
    });

    service.rejectAgentProfileChangeRequest(rejected.id, { reviewerNote: "No need." });
    assert.equal(service.getAgentProfileChangeRequest(rejected.id).status, "rejected");
    assert.equal(database.getAgentProfile("profile_user_rejected"), undefined);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("agent profile routes expose profile and change request endpoints", async () => {
  const routeSource = await fs.readFile(path.resolve(process.cwd(), "src/api/routes/agent-profiles.ts"), "utf8");

  assert.match(routeSource, new RegExp("GET /agent-profiles"));
  assert.match(routeSource, new RegExp("POST /agent-profiles/settings"));
  assert.match(routeSource, new RegExp("GET /agent-profile-changes"));
  assert.match(routeSource, new RegExp("POST /agent-profile-changes/:id/approve"));
  assert.match(routeSource, new RegExp("POST /agent-profile-changes/:id/reject"));
});
