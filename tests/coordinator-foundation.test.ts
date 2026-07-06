import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { createHarnessService } from "../src/orchestrator";
import { COORDINATOR_TOOL_DEFINITIONS } from "../src/orchestrator/coordinator-tools";
import { PolicyEngine } from "../src/policy";
import { delegationPlanSchema } from "../src/shared/contracts";
import { createTestBaseDir } from "../test-helpers/coordinator-fixtures";

test("coordinator exposes model failure recovery as a typed tool", () => {
  const tool = COORDINATOR_TOOL_DEFINITIONS.find((definition) => definition.name === "runs.recoverModelFailure");
  assert.ok(tool);
  assert.equal(tool.kind, "action");
  assert.match(tool.description, /provider\/model availability/);
});

test("coordinator runs create durable delegation plans and planned task sessions before worker execution", async () => {
  const baseDir = await createTestBaseDir();
  const firstService = await createHarnessService(baseDir, {
    autoRun: false
  });

  try {
    const created = await firstService.createQueuedCoordinatorRun({
      request: "Coordinate a bounded coding implementation.",
      workflowTemplateId: "coding-implementation",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    assert.equal(created.run.status, "queued");
    const plan = firstService.getDelegationPlan(created.run.id);
    assert.doesNotThrow(() => delegationPlanSchema.parse(plan));
    assert.equal(plan.status, "planned");
    assert.equal(plan.coordinatorProfile.approvalAuthority, "none");
    assert.equal(plan.tasks[0].role, "planner");
    assert.deepEqual(plan.tasks.map((task) => task.status), ["pending", "pending", "pending", "pending"]);
    assert.equal(plan.artifactPath, "coordinator/delegation-plan.json");
    const sessions = firstService.listTaskSessions(created.run.id);
    assert.equal(sessions.length, plan.tasks.length);
    assert.ok(sessions.every((session) => session.status === "planned" && !session.taskId));
    assert.ok(sessions.every((session) => session.dispatchReason === "delegation-plan"));
    assert.deepEqual(sessions[0].dependencySessionIds, []);
    assert.deepEqual(sessions[1].dependencySessionIds, [sessions[0].id]);
    assert.ok(sessions[1].expectedArtifactPaths.length > 0);

    firstService.close();
    const secondService = await createHarnessService(baseDir, {
      autoRun: false
    });
    try {
      assert.equal(secondService.getDelegationPlan(created.run.id).id, plan.id);
      assert.deepEqual(
        secondService.listTaskSessions(created.run.id).map((session) => session.id),
        sessions.map((session) => session.id)
      );
      assert.ok((await secondService.listArtifacts(created.run.id)).includes("coordinator/delegation-plan.json"));
    } finally {
      secondService.close();
    }
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent coordinator bridge preserves the concrete request in delegated task cards", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false
  });
  const request = [
    "Implement compliance/legal escalation tier.",
    "Expected order: billing-1, security-1, compliance-1, legal-1, enterprise-1, bug-1, feedback-1.",
    "Run npm run verify."
  ].join("\n");

  try {
    const created = await service.createQueuedCoordinatorRun({
      request,
      workflowTemplateId: "single-agent-coding",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["npm", "run", "verify"]
      },
      requestExternalWrite: true
    });

    const plan = service.getDelegationPlan(created.run.id);
    assert.equal(plan.tasks.length, 1);
    assert.equal(plan.tasks[0]?.role, "coding-agent");
    assert.match(plan.tasks[0]?.objective ?? "", /compliance\/legal escalation tier/);
    assert.match(plan.tasks[0]?.objective ?? "", /billing-1, security-1, compliance-1/);
    assert.match(plan.tasks[0]?.instructions ?? "", /Coordinator request and expected output/);
    assert.match(plan.tasks[0]?.instructions ?? "", /Run npm run verify/);
    const session = service.listTaskSessions(created.run.id)[0];
    assert.match(session?.objective ?? "", /compliance\/legal escalation tier/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator runs preserve explicit QA and pentest workflow templates", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false
  });

  try {
    const browserQa = await service.createQueuedCoordinatorRun({
      request: "Run Browser QA against the local project page.",
      workflowTemplateId: "browser-qa",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: false
    });
    assert.equal(browserQa.run.workflowTemplateId, "browser-qa");
    assert.equal(browserQa.run.requestExternalWrite, false);

    const codeSecurityQa = await service.createQueuedCoordinatorRun({
      request: "Run Code Security QA against the project.",
      workflowTemplateId: "code-security-qa",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: false
    });
    assert.equal(codeSecurityQa.run.workflowTemplateId, "code-security-qa");
    assert.equal(codeSecurityQa.run.requestExternalWrite, false);

    const pentestLite = await service.createQueuedCoordinatorRun({
      request: "Run a scoped security assessment against authorized targets.",
      workflowTemplateId: "security-pentest-lite",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: false
    });
    assert.equal(pentestLite.run.workflowTemplateId, "security-pentest-lite");
    assert.equal(pentestLite.run.requestExternalWrite, false);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator handoff persists trusted repo-write auto-approval policy", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false
  });
  const repoPath = path.join(baseDir, "repo");

  try {
    const created = await service.createQueuedCoordinatorRun({
      request: "Project: TestSite\n\nUpdate index.html.",
      workflowTemplateId: "single-agent-coding",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true,
      autoApplyRepoWrite: true,
      metadata: {
        trustedRepoWrite: {
          autoApplyRepoWrite: true,
          senderEmail: "paul@example.com",
          senderTrusted: true,
          projectPath: repoPath,
          projectTrusted: true,
          maxFiles: 5,
          maxContentBytes: 50000
        }
      }
    });

    const artifact = JSON.parse((await service.readArtifact(created.run.id, "policy/trusted-repo-write.json")).content) as {
      autoApplyRepoWrite?: boolean;
      metadata?: { trustedRepoWrite?: { senderEmail?: string; projectPath?: string; senderTrusted?: boolean; projectTrusted?: boolean } };
    };
    assert.equal(artifact.autoApplyRepoWrite, true);
    assert.equal(artifact.metadata?.trustedRepoWrite?.senderEmail, "paul@example.com");
    assert.equal(artifact.metadata?.trustedRepoWrite?.projectPath, repoPath);
    assert.equal(artifact.metadata?.trustedRepoWrite?.senderTrusted, true);
    assert.equal(artifact.metadata?.trustedRepoWrite?.projectTrusted, true);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator foundation keeps high-risk approvals human-gated", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);

  try {
    const created = await service.createCoordinatorRun({
      request: "Prepare a research memo and request external delivery approval.",
      workflowTemplateId: "research-memo",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval");
    assert.equal(service.getDelegationPlan(created.run.id).coordinatorProfile.approvalAuthority, "none");
    assert.ok(created.approvals.some((approval) => approval.actionClass === "external-write-requires-approval"));

    const policy = new PolicyEngine();
    for (const actionType of ["repo-write", "external-write", "self-development", "purchase", "trade", "network-change", "device-control", "self-extension"]) {
      const decision = policy.evaluate(actionType);
      assert.equal(decision.allowed, actionType === "repo-write" || actionType === "external-write" || actionType === "self-development");
      assert.equal(decision.requiresApproval, true);
    }
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
