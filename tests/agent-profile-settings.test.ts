import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { createHarnessService } from "../src/orchestrator";

async function createTestBaseDir(): Promise<string> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-agent-profiles-"));
  await fs.mkdir(path.join(baseDir, "workflows"), { recursive: true });
  await fs.cp(path.resolve(process.cwd(), "src", "skills", "manifests"), path.join(baseDir, "src", "skills", "manifests"), { recursive: true });
  return baseDir;
}

test("workflow agent settings update the active profile id and can be restored by delete", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  try {
    const target = service.listAgentProfiles().find((profile) => profile.source === "workflow-template" && profile.workflowTemplateId);
    assert.ok(target);
    const countBefore = service.listAgentProfiles().length;

    await assert.rejects(
      () => service.deleteAgentProfile(target.id),
      /Protected agent profiles cannot be deleted/
    );

    const updated = await service.applyAgentProfileSettings({
      targetProfileId: target.id,
      profile: {
        id: "profile_user_should_not_be_created",
        role: target.role,
        label: `${target.label} Edited`,
        description: target.description,
        status: target.status,
        version: target.version,
        workflowTemplateId: target.workflowTemplateId,
        provider: target.provider,
        model: target.model,
        promptProfile: target.promptProfile,
        toolAllowlist: target.toolAllowlist,
        approvalPolicyClass: target.approvalPolicyClass,
        skillIds: target.skillIds,
        allowedPolicyClasses: target.allowedPolicyClasses,
        metadata: target.metadata
      }
    });

    assert.equal(updated.id, target.id);
    assert.equal(updated.source, "user");
    assert.equal(updated.workflowTemplateId, target.workflowTemplateId);
    assert.equal(service.listAgentProfiles().length, countBefore);
    assert.equal(service.getAgentProfile(target.id).label, `${target.label} Edited`);

    await service.syncAgentProfileRegistry();
    assert.equal(service.getAgentProfile(target.id).source, "user");
    assert.equal(service.getAgentProfile(target.id).label, `${target.label} Edited`);

    await service.deleteAgentProfile(target.id);
    const restored = service.getAgentProfile(target.id);
    assert.equal(restored.source, "workflow-template");
    assert.equal(restored.workflowTemplateId, target.workflowTemplateId);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow task sessions resolve edited agent settings from the profile registry", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false
  });
  try {
    const target = service.getAgentProfile("profile_coding_implementation_planner");
    assert.equal(target.workflowTemplateId, "coding-implementation");

    await service.applyAgentProfileSettings({
      targetProfileId: target.id,
      profile: {
        ...target,
        model: "test-edited-planner-model"
      }
    });

    const created = await service.createCoordinatorRun({
      workflowTemplateId: "coding-implementation",
      request: "Plan a small implementation change.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });
    const plannerSession = service.listTaskSessions(created.run.id).find((session) => session.role === "planner");

    assert.ok(plannerSession);
    assert.equal(plannerSession.agentProfile?.model, "test-edited-planner-model");
    assert.equal(plannerSession.agentProfile?.provider, "codex");
    assert.ok(plannerSession.agentProfile?.toolAllowlist?.includes("model:generate"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
