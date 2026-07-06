import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { resolveControlPlaneConfig } from "../src/api/config";
import { createApiServer } from "../src/api/server";
import { ModelGateway, ModelGatewayRequest } from "../src/model-runtime";
import { createHarnessService, HarnessService } from "../src/orchestrator";
import { closeServer, listen } from "./http-server-fixture";

async function createTestBaseDir(): Promise<string> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-saved-workflows-"));
  await fs.mkdir(path.join(baseDir, "repo"), { recursive: true });
  await fs.mkdir(path.join(baseDir, "workflows"), { recursive: true });
  await fs.cp(path.resolve(process.cwd(), "src", "skills", "manifests"), path.join(baseDir, "src", "skills", "manifests"), { recursive: true });
  return baseDir;
}

function harnessOptions(): Parameters<typeof createHarnessService>[1] {
  return {
    autoRun: false,
    seedDefaultProjectWorkflows: false,
    workflowDir: path.resolve(process.cwd(), "workflows"),
    skillDir: path.resolve(process.cwd(), "src", "skills", "manifests")
  };
}

async function createApiFixture(): Promise<{
  baseDir: string;
  baseUrl: string;
  server: http.Server;
  service: HarnessService;
}> {
  const baseDir = await createTestBaseDir();
  const { server, service } = await createApiServer(baseDir, {
    config: resolveControlPlaneConfig({
      cwd: baseDir,
      env: {
        AGENT_HARNESS_DATA_DIR: baseDir,
        AGENT_HARNESS_WORKER_MODE: "api-only"
      }
    }),
    validateContracts: true
  });
  const baseUrl = await listen(server);
  return { baseDir, baseUrl, server, service };
}

async function closeApiFixture(fixture: { baseDir: string; server: http.Server; service: HarnessService }): Promise<void> {
  await closeServer(fixture.server);
  await fixture.service.drainBackgroundWorkerCycles();
  fixture.service.close();
  await fs.rm(fixture.baseDir, { recursive: true, force: true });
}

function selectSingleAgentCodingProjectWorkflow(service: HarnessService): void {
  service.upsertSavedWorkflow({
    id: "runtime-template-single-agent-coding-test",
    name: "Single-agent coding test workflow",
    workflowKind: "project",
    active: true,
    draft: {
      schemaVersion: 1,
      name: "Single-agent coding test workflow",
      workflowKind: "project",
      selectedTemplateId: "single-agent-coding",
      nodes: [
        {
          id: "node-coding-agent",
          type: "agent",
          role: "agent.delegate",
          label: "Coding agent",
          objective: "Patch-author a small scoped coding change or produce a concise repository-inspection answer.",
          config: {
            agentRole: "coding-agent",
            managedRuntimeTemplate: true,
            runtimeTemplateId: "single-agent-coding"
          }
        }
      ],
      connectors: [],
      runtime: { active: false, status: "inactive" },
      template: {
        id: "single-agent-coding",
        version: "0.1.0",
        source: "project-template",
        managed: true,
        executionSupported: false
      }
    }
  });
}

test("fresh installs seed core project workflows into the designer store", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    workflowDir: path.join(baseDir, "workflows"),
    skillDir: path.join(baseDir, "src", "skills", "manifests")
  });
  const expectedTemplateIds = [
    "browser-qa",
    "code-security-qa",
    "coding-implementation",
    "provider-smoke",
    "report-synthesizer",
    "research-memo",
    "security-pentest-lite",
    "self-development",
    "single-agent-analysis",
    "single-agent-coding",
    "ux-audit"
  ];

  try {
    const projectWorkflows = service.listSavedWorkflows()
      .filter((workflow) => workflow.workflowKind === "project")
      .map((workflow) => ({
        active: workflow.active,
        templateId: (workflow.draft.template as { id?: string } | undefined)?.id,
        nodes: Array.isArray(workflow.draft.nodes) ? workflow.draft.nodes.length : 0,
        connectors: Array.isArray(workflow.draft.connectors) ? workflow.draft.connectors.length : 0
      }))
      .sort((left, right) => String(left.templateId).localeCompare(String(right.templateId)));
    assert.deepEqual(projectWorkflows.map((workflow) => workflow.templateId), expectedTemplateIds);
    assert.ok(projectWorkflows.every((workflow) => workflow.active));
    assert.ok(projectWorkflows.every((workflow) => workflow.nodes > 0));
    assert.ok(projectWorkflows.every((workflow) => workflow.connectors > 0));

    const templates = await service.listWorkflowTemplates();
    assert.deepEqual(templates.map((template) => template.id).sort(), expectedTemplateIds);
    assert.ok(templates.every((template) => template.taskTemplates.length > 0));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("saved workflow trigger node runs a child workflow with merged parameters", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, harnessOptions());

  try {
    service.upsertSavedWorkflow({
      id: "workflow-child-report-section",
      name: "Child report section",
      workflowKind: "automation",
      active: false,
      draft: {
        schemaVersion: 1,
        name: "Child report section",
        nodes: [
          {
            id: "node-child-trigger",
            type: "trigger",
            role: "trigger.manual",
            label: "Child input"
          },
          {
            id: "node-child-notify",
            type: "notification",
            role: "notify.dashboard",
            label: "Child output",
            config: {
              title: "Child report section",
              messagePath: "input.message",
              severity: "info"
            }
          }
        ],
        connectors: [{ from: "node-child-trigger", to: "node-child-notify" }],
        runtime: { active: false, status: "inactive" },
        runHistory: []
      }
    });
    const parent = service.upsertSavedWorkflow({
      id: "workflow-parent-composite",
      name: "Parent composite",
      workflowKind: "automation",
      active: false,
      draft: {
        schemaVersion: 1,
        name: "Parent composite",
        nodes: [
          {
            id: "node-parent-trigger",
            type: "trigger",
            role: "trigger.manual",
            label: "Parent input"
          },
          {
            id: "node-run-child",
            type: "workflow",
            role: "workflow.run-saved",
            label: "Run child",
            config: {
              workflowId: "workflow-child-report-section",
              inputPath: "previous",
              parameters: JSON.stringify({ message: "child received merged params" }),
              failureBehavior: "fail"
            }
          }
        ],
        connectors: [{ from: "node-parent-trigger", to: "node-run-child" }],
        runtime: { active: false, status: "inactive" },
        runHistory: []
      }
    });

    const result = await service.runSavedWorkflowManually(parent.id, new Date("2030-01-06T12:00:00.000Z"), { message: "original" });

    assert.equal(result.status, "passed");
    assert.equal(result.workflowId, "workflow-parent-composite");
    assert.equal(result.nodes.length, 2);
    const runChild = result.nodes.find((node) => node.nodeId === "node-run-child");
    assert.equal(runChild?.status, "passed");
    assert.equal((runChild?.input as Record<string, unknown>).workflowId, "workflow-child-report-section");
    const childOutput = runChild?.output as {
      workflowId?: string;
      runId?: string;
      parentRunId?: string;
      parentWorkflowId?: string;
      parentNodeId?: string;
      finalOutput?: { message?: string };
    };
    assert.equal(childOutput.workflowId, "workflow-child-report-section");
    assert.match(childOutput.runId ?? "", /^wfrun_/);
    assert.equal(childOutput.finalOutput?.message, "child received merged params");
    assert.deepEqual(result.queuedRunIds, [childOutput.runId]);
    assert.equal(childOutput.parentRunId, result.id);
    assert.equal(childOutput.parentWorkflowId, "workflow-parent-composite");
    assert.equal(childOutput.parentNodeId, "node-run-child");
    const parentHistory = service.getSavedWorkflow(parent.id).draft.runHistory as Array<Record<string, unknown>>;
    const parentRunNode = (parentHistory[0].nodes as Array<Record<string, unknown>>).find((node) => node.nodeId === "node-run-child");
    assert.equal((parentRunNode?.output as Record<string, unknown>).workflowId, "workflow-child-report-section");
    assert.equal((parentRunNode?.output as Record<string, unknown>).runId, childOutput.runId);
    const childHistory = service.getSavedWorkflow("workflow-child-report-section").draft.runHistory as Array<Record<string, unknown>>;
    assert.equal(childHistory[0].trigger, "Workflow trigger: Run child");
    assert.equal(childHistory[0].triggerType, "workflow");
    assert.equal(childHistory[0].triggerSource, "workflow.run-saved");
    assert.equal(childHistory[0].parentWorkflowId, "workflow-parent-composite");
    assert.equal(childHistory[0].parentRunId, result.id);
    assert.equal(childHistory[0].parentNodeId, "node-run-child");
    assert.equal(childHistory[0].rootWorkflowId, "workflow-parent-composite");
    assert.equal(childHistory[0].rootRunId, result.id);
    const childArtifact = JSON.parse(await fs.readFile(path.join(baseDir, ".agent-harness", "runs", childOutput.runId ?? "", "workflow-run", "result.json"), "utf8")) as Record<string, unknown>;
    assert.equal((childArtifact.triggerContext as Record<string, unknown>).parentRunId, result.id);
    assert.equal((childArtifact.triggerContext as Record<string, unknown>).rootRunId, result.id);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("saved workflow save and activation persist server-side", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, harnessOptions());

  try {
    const draft = {
      schemaVersion: 1,
      name: "Gmail coordinator intake",
      nodes: [
        {
          id: "node-trigger-schedule-1",
          type: "trigger",
          role: "trigger.schedule",
          label: "Schedule",
          config: {
            intervalMs: 3_600_000,
            timezone: "America/Los_Angeles",
            startTime: "2030-01-01T15:00:00.000Z"
          }
        }
      ],
      connectors: [],
      runtime: {
        active: false,
        status: "inactive"
      }
    };

    const saved = service.upsertSavedWorkflow({
      id: "workflow-gmail-intake",
      name: "Gmail coordinator intake",
      draft,
      active: false
    });
    assert.equal(saved.id, "workflow-gmail-intake");
    assert.equal(saved.active, false);
    assert.equal(saved.workflowKind, "automation");

    const activated = service.setSavedWorkflowActive(saved.id, true);
    assert.equal(activated.active, true);
    const activatedRuntime = activated.draft.runtime as { active: boolean; status: string; nextRunAt?: string };
    assert.equal(activatedRuntime.active, true);
    assert.equal(activatedRuntime.status, "active");
    assert.equal(activatedRuntime.nextRunAt, "2030-01-01T15:00:00.000Z");

    const listed = service.listSavedWorkflows();
    assert.equal(listed.length, 1);
    assert.equal(listed[0].id, saved.id);
    assert.equal(listed[0].active, true);

    const deactivated = service.setSavedWorkflowActive(saved.id, false);
    assert.equal(deactivated.active, false);
    const deactivatedRuntime = deactivated.draft.runtime as { active: boolean; status: string; nextRunAt?: string };
    assert.equal(deactivatedRuntime.active, false);
    assert.equal(deactivatedRuntime.status, "inactive");
    assert.equal(deactivatedRuntime.nextRunAt, "2030-01-01T15:00:00.000Z");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("saved workflow editor saves preserve server-owned run history", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, harnessOptions());

  try {
    const saved = service.upsertSavedWorkflow({
      id: "workflow-history-preserved",
      name: "History preserved",
      active: false,
      draft: {
        schemaVersion: 1,
        name: "History preserved",
        nodes: [],
        connectors: [],
        runtime: { active: false, status: "inactive", lastRunId: "wfrun_previous" },
        runHistory: [{
          id: "wfrun_previous",
          startedAt: "2030-01-01T12:00:00.000Z",
          finishedAt: "2030-01-01T12:01:00.000Z",
          durationMs: 60_000,
          status: "failed",
          trigger: "Manual run",
          processedItems: 1,
          completedItems: 0,
          failedItems: 1,
          nodes: [],
          error: "previous failure",
          summary: "Manual run failed."
        }]
      }
    });

    service.upsertSavedWorkflow({
      id: saved.id,
      name: "History preserved",
      active: false,
      draft: {
        schemaVersion: 1,
        name: "History preserved",
        nodes: [{ id: "node-note", role: "workflow.note", label: "Note", config: { body: "Updated" } }],
        connectors: [],
        runtime: { active: false, status: "inactive" }
      }
    });

    const fetched = service.getSavedWorkflow(saved.id);
    assert.equal((fetched.draft.nodes as Array<{ id: string }>)[0].id, "node-note");
    assert.equal((fetched.draft.runHistory as Array<{ id: string }>)[0].id, "wfrun_previous");
    assert.equal((fetched.draft.runtime as { lastRunId?: string }).lastRunId, "wfrun_previous");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("active project workflow template updates effective coding task metadata", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, harnessOptions());
  const repoPath = path.join(baseDir, "repo");

  try {
    const draft = {
      schemaVersion: 1,
      name: "Coding implementation overlay",
      workflowKind: "project",
      selectedTemplateId: "coding-implementation",
      nodes: [
        {
          id: "node-planner",
          type: "agent",
          role: "agent.delegate",
          label: "Planner",
          objective: "Use the edited planner objective from the designer overlay.",
          provider: "ollama",
          model: "qwen3-coder:480b-cloud",
          promptProfile: "critic",
          config: {
            agentRole: "planner",
            managedRuntimeTemplate: true,
            runtimeTemplateId: "coding-implementation",
            runtimeTemplateVersion: "1.1.0"
          }
        },
        {
          id: "node-unsafe",
          type: "agent",
          role: "agent.delegate",
          label: "Unsafe",
          objective: "This node should be ignored because it targets an unknown role.",
          provider: "ollama",
          model: "ignored",
          promptProfile: "critic",
          config: {
            agentRole: "root",
            managedRuntimeTemplate: true,
            runtimeTemplateId: "coding-implementation"
          }
        }
      ],
      connectors: [],
      runtime: { active: false, status: "inactive" },
      template: {
        id: "coding-implementation",
        version: "1.1.0",
        source: "project-template",
        managed: true,
        executionSupported: false,
        safeEditFields: ["label", "objective", "promptProfile", "provider", "model"]
      }
    };

    service.upsertSavedWorkflow({
      id: "runtime-template-coding-implementation",
      name: "Coding implementation overlay",
      workflowKind: "project",
      draft,
      active: false
    });

    const inactiveTemplate = (await service.listWorkflowTemplates()).find((template) => template.id === "coding-implementation");
    assert.equal(inactiveTemplate, undefined);

    service.setSavedWorkflowActive("runtime-template-coding-implementation", true);

    const effectiveTemplate = (await service.listWorkflowTemplates()).find((template) => template.id === "coding-implementation");
    assert.ok(effectiveTemplate);
    assert.match(effectiveTemplate.version, /^1\.1\.0\+managed\./);
    assert.equal(effectiveTemplate.taskTemplates.find((task) => task.role === "planner")?.objective, "Use the edited planner objective from the designer overlay.");
    const plannerProfile = effectiveTemplate.agentProfiles?.find((profile) => profile.role === "planner");
    assert.equal(plannerProfile?.provider, "ollama");
    assert.equal(plannerProfile?.model, "qwen3-coder:480b-cloud");
    assert.equal(plannerProfile?.promptProfile, "critic");
    assert.equal(effectiveTemplate.agentProfiles?.some((profile) => profile.role === "root"), false);

    const created = await service.createQueuedCoordinatorRun({
      request: "Use the managed overlay for the planner task.",
      workflowTemplateId: "coding-implementation",
      repoPath,
      verifier: { command: ["node", "-e", "process.exit(0)"] }
    });
    await service.runWorkerCycle(created.run.id, 1);
    await service.runWorkerCycle(created.run.id, 1);
    const details = service.getRun(created.run.id);
    const plannerTask = details.tasks.find((task) => task.role === "planner");
    assert.ok(plannerTask);
    assert.equal(plannerTask.objective, "Use the edited planner objective from the designer overlay.");
    const agentProfile = (plannerTask.inputs as { agentProfile?: { provider?: string; model?: string; promptProfile?: string } }).agentProfile;
    assert.equal(agentProfile?.provider, "ollama");
    assert.equal(agentProfile?.model, "qwen3-coder:480b-cloud");
    assert.equal(agentProfile?.promptProfile, "critic");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("active project workflow template updates effective QA task metadata", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, harnessOptions());
  const repoPath = path.join(baseDir, "repo");

  try {
    const draft = {
      schemaVersion: 1,
      name: "Browser QA overlay",
      workflowKind: "project",
      selectedTemplateId: "browser-qa",
      nodes: [
        {
          id: "node-trigger",
          type: "trigger",
          role: "trigger.coordinator-chat",
          label: "Coordinator chat"
        },
        {
          id: "node-browser-qa",
          type: "agent",
          role: "agent.delegate",
          label: "Browser QA",
          objective: "Use the edited Browser QA objective from the designer overlay.",
          provider: "codex",
          model: "gpt-5.4-mini",
          promptProfile: "critic",
          config: {
            agentRole: "browser-qa",
            managedRuntimeTemplate: true,
            runtimeTemplateId: "browser-qa",
            runtimeTemplateVersion: "0.1.0"
          }
        },
        {
          id: "node-report",
          type: "action",
          role: "coordinator.report",
          label: "Report to coordinator"
        }
      ],
      connectors: [
        { from: "node-trigger", to: "node-browser-qa" },
        { from: "node-browser-qa", to: "node-report" }
      ],
      runtime: { active: false, status: "inactive" },
      template: {
        id: "browser-qa",
        version: "0.1.0",
        source: "project-template",
        managed: true,
        executionSupported: false,
        safeEditFields: ["label", "objective", "promptProfile", "provider", "model"]
      }
    };

    service.upsertSavedWorkflow({
      id: "runtime-template-browser-qa",
      name: "Browser QA overlay",
      workflowKind: "project",
      draft,
      active: true
    });

    const effectiveTemplate = (await service.listWorkflowTemplates()).find((template) => template.id === "browser-qa");
    assert.ok(effectiveTemplate);
    assert.match(effectiveTemplate.version, /^0\.1\.0\+managed\./);
    assert.equal(effectiveTemplate.taskTemplates.find((task) => task.role === "browser-qa")?.objective, "Use the edited Browser QA objective from the designer overlay.");
    const browserProfile = effectiveTemplate.agentProfiles?.find((profile) => profile.role === "browser-qa");
    assert.equal(browserProfile?.provider, "codex");
    assert.equal(browserProfile?.model, "gpt-5.4-mini");
    assert.equal(browserProfile?.promptProfile, "critic");

    const created = await service.createQueuedCoordinatorRun({
      request: "Run the managed Browser QA overlay.",
      workflowTemplateId: "browser-qa",
      repoPath,
      verifier: { command: ["node", "-e", "process.exit(0)"] },
      requestExternalWrite: false
    });
    assert.equal(created.run.workflowTemplateId, "browser-qa");
    const plan = service.getDelegationPlan(created.run.id);
    assert.equal(plan.tasks.find((task) => task.role === "browser-qa")?.objective, "Use the edited Browser QA objective from the designer overlay.");
    assert.equal(plan.tasks.find((task) => task.role === "browser-qa")?.approvalPolicyClass, "read-only");
    const bridge = JSON.parse((await service.readArtifact(created.run.id, "project-workflow/bridge.json")).content) as {
      workflowId: string;
      runtimeTemplateId: string;
      executionMode: string;
      delegatedTaskCount: number;
      delegationTasks: Array<{ role: string; objective: string; approvalPolicyClass?: string }>;
    };
    assert.equal(bridge.workflowId, "runtime-template-browser-qa");
    assert.equal(bridge.runtimeTemplateId, "browser-qa");
    assert.equal(bridge.executionMode, "coordinator-project-workflow-bridge");
    assert.equal(bridge.delegatedTaskCount, 1);
    assert.equal(bridge.delegationTasks[0]?.role, "browser-qa");
    assert.equal(bridge.delegationTasks[0]?.objective, "Use the edited Browser QA objective from the designer overlay.");
    assert.equal(bridge.delegationTasks[0]?.approvalPolicyClass, "read-only");
    const result = JSON.parse((await service.readArtifact(created.run.id, "project-workflow/result.json")).content) as {
      status: string;
      nodes: Array<{ nodeId: string; status: string; output?: { delegated?: boolean; upstreamValuesPassThrough?: boolean } }>;
    };
    assert.equal(result.status, "passed");
    assert.equal(result.nodes.find((node) => node.nodeId === "node-browser-qa")?.output?.delegated, true);
    assert.equal(result.nodes.find((node) => node.nodeId === "node-report")?.output?.upstreamValuesPassThrough, true);
    const snapshot = JSON.parse((await service.readArtifact(created.run.id, "project-workflow/draft.json")).content) as {
      selectedTemplateId?: string;
      connectors?: unknown[];
    };
    assert.equal(snapshot.selectedTemplateId, "browser-qa");
    assert.equal(snapshot.connectors?.length, 2);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("active project workflow graph becomes coordinator bridge delegation source", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, harnessOptions());
  const repoPath = path.join(baseDir, "repo");

  try {
    service.upsertSavedWorkflow({
      id: "runtime-template-coding-bridge",
      name: "Coding bridge workflow",
      workflowKind: "project",
      draft: {
        schemaVersion: 1,
        name: "Coding bridge workflow",
        workflowKind: "project",
        selectedTemplateId: "coding-implementation",
        nodes: [
          {
            id: "node-trigger",
            type: "trigger",
            role: "trigger.coordinator-chat",
            label: "Coordinator chat"
          },
          {
            id: "node-planner",
            type: "agent",
            role: "agent.delegate",
            label: "Planning agent",
            objective: "Designer planner objective.",
            config: {
              agentRole: "planner",
              managedRuntimeTemplate: true,
              runtimeTemplateId: "coding-implementation"
            }
          },
          {
            id: "node-branch",
            type: "flow",
            role: "flow.branch",
            label: "Verifier branch"
          },
          {
            id: "node-implementer",
            type: "agent",
            role: "agent.delegate",
            label: "Implementation agent",
            objective: "Designer implementer objective.",
            config: {
              agentRole: "implementer",
              managedRuntimeTemplate: true,
              runtimeTemplateId: "coding-implementation"
            }
          }
        ],
        connectors: [
          { from: "node-trigger", to: "node-planner" },
          { from: "node-planner", to: "node-branch" },
          { from: "node-branch", to: "node-implementer", label: "needs changes", route: "fail" }
        ],
        runtime: { active: false, status: "inactive" },
        template: {
          id: "coding-implementation",
          version: "1.1.0",
          source: "project-template",
          managed: true,
          executionSupported: false
        }
      },
      active: true
    });

    const created = await service.createQueuedCoordinatorRun({
      request: "Run the coding bridge workflow.",
      workflowTemplateId: "coding-implementation",
      repoPath,
      verifier: { command: ["node", "-e", "process.exit(0)"] }
    });
    const plan = service.getDelegationPlan(created.run.id);
    assert.equal(plan.tasks.length, 2);
    assert.equal(plan.tasks[0]?.role, "planner");
    assert.equal(plan.tasks[0]?.objective, "Designer planner objective.");
    assert.equal(plan.tasks[1]?.role, "implementer");
    assert.equal(plan.tasks[1]?.objective, "Designer implementer objective.");
    assert.deepEqual(plan.tasks[1]?.dependencies, [plan.tasks[0]?.id]);

    const bridge = JSON.parse((await service.readArtifact(created.run.id, "project-workflow/bridge.json")).content) as {
      workflowId: string;
      delegatedTaskCount: number;
      connectors: Array<{ from: string; to: string; route?: string }>;
    };
    assert.equal(bridge.workflowId, "runtime-template-coding-bridge");
    assert.equal(bridge.delegatedTaskCount, 2);
    assert.equal(bridge.connectors.find((connector) => connector.from === "node-branch" && connector.to === "node-implementer")?.route, "fail");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("all core project workflows can launch through the coordinator bridge", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, harnessOptions());
  const repoPath = path.join(baseDir, "repo");
  const cases = [
    { templateId: "single-agent-coding", version: "0.1.0", roles: ["coding-agent"] },
    { templateId: "single-agent-analysis", version: "0.1.0", roles: ["analysis-agent"] },
    { templateId: "coding-implementation", version: "1.1.0", roles: ["planner", "implementer", "verifier", "reviewer"] },
    { templateId: "research-memo", version: "1.0.0", roles: ["researcher", "synthesizer", "citation-verifier", "repairer", "reviewer"] },
    { templateId: "security-pentest-lite", version: "0.1.0", roles: ["pentest-planner", "attack-surface-mapper", "api-prober", "finding-validator", "pentest-reporter"] },
    { templateId: "browser-qa", version: "0.1.0", roles: ["browser-qa"] },
    { templateId: "ux-audit", version: "0.1.0", roles: ["ux-auditor"] },
    { templateId: "provider-smoke", version: "1.0.0", roles: ["provider-smoke", "verifier"] },
    { templateId: "self-development", version: "0.1.0", roles: ["planner", "implementer", "verifier", "reviewer"] },
    {
      templateId: "code-security-qa",
      version: "0.1.0",
      roles: ["static-analysis-qa", "security-reviewer", "code-quality-reviewer", "dependency-risk-reviewer"]
    }
  ];

  try {
    for (const testCase of cases) {
      const agentNodes = testCase.roles.map((role) => ({
        id: `node-agent-${role}`,
        type: "agent",
        role: "agent.delegate",
        label: `${role} designer node`,
        objective: `Designer objective for ${testCase.templateId}:${role}.`,
        provider: "codex",
        model: "gpt-5.4-mini",
        promptProfile: "critic",
        config: {
          agentRole: role,
          managedRuntimeTemplate: true,
          runtimeTemplateId: testCase.templateId,
          runtimeTemplateVersion: testCase.version
        }
      }));
      const nodes = [
        {
          id: `node-trigger-${testCase.templateId}`,
          type: "trigger",
          role: "trigger.coordinator-chat",
          label: "Coordinator chat"
        },
        agentNodes[0],
        ...(agentNodes.length > 1
          ? [{
              id: `node-branch-${testCase.templateId}`,
              type: "flow",
              role: "flow.branch",
              label: "Verifier result branch"
            }]
          : []),
        ...agentNodes.slice(1),
        {
          id: `node-report-${testCase.templateId}`,
          type: "action",
          role: "coordinator.report",
          label: "Report to coordinator"
        }
      ];
      const connectors = [
        { from: `node-trigger-${testCase.templateId}`, to: agentNodes[0].id },
        ...(agentNodes.length > 1
          ? [
              { from: agentNodes[0].id, to: `node-branch-${testCase.templateId}` },
              { from: `node-branch-${testCase.templateId}`, to: agentNodes[1].id, route: "success" },
              ...agentNodes.slice(1, -1).map((node, index) => ({ from: node.id, to: agentNodes[index + 2].id }))
            ]
          : []),
        { from: agentNodes[agentNodes.length - 1].id, to: `node-report-${testCase.templateId}` }
      ];
      service.upsertSavedWorkflow({
        id: `runtime-template-${testCase.templateId}-bridge-proof`,
        name: `${testCase.templateId} bridge proof`,
        workflowKind: "project",
        draft: {
          schemaVersion: 1,
          name: `${testCase.templateId} bridge proof`,
          workflowKind: "project",
          selectedTemplateId: testCase.templateId,
          nodes,
          connectors,
          runtime: { active: false, status: "inactive" },
          template: {
            id: testCase.templateId,
            version: testCase.version,
            source: "project-template",
            managed: true,
            executionSupported: false
          }
        },
        active: true
      });

      const created = await service.createQueuedCoordinatorRun({
        request: `Run bridged workflow proof for ${testCase.templateId}.`,
        workflowTemplateId: testCase.templateId,
        repoPath,
        verifier: { command: ["node", "-e", "process.exit(0)"] },
        requestExternalWrite: false
      });
      assert.equal(created.run.workflowTemplateId, testCase.templateId);
      const plan = service.getDelegationPlan(created.run.id);
      assert.deepEqual(plan.tasks.map((task) => task.role), testCase.roles);
      assert.deepEqual(
        plan.tasks.map((task) => task.objective),
        testCase.roles.map((role) => `Designer objective for ${testCase.templateId}:${role}.`)
      );
      if (testCase.roles.length > 1) {
        assert.deepEqual(plan.tasks[1]?.dependencies, [plan.tasks[0]?.id]);
      }

      const bridge = JSON.parse((await service.readArtifact(created.run.id, "project-workflow/bridge.json")).content) as {
        workflowId: string;
        runtimeTemplateId: string;
        delegatedTaskCount: number;
        delegationTasks: Array<{ role: string; objective: string }>;
        connectors: Array<{ from: string; to: string; route?: string }>;
      };
      assert.equal(bridge.workflowId, `runtime-template-${testCase.templateId}-bridge-proof`);
      assert.equal(bridge.runtimeTemplateId, testCase.templateId);
      assert.equal(bridge.delegatedTaskCount, testCase.roles.length);
      assert.deepEqual(bridge.delegationTasks.map((task) => task.role), testCase.roles);
      assert.equal(bridge.connectors.length, connectors.length);
      if (testCase.roles.length > 1) {
        assert.equal(
          bridge.connectors.find((connector) => connector.from === `node-branch-${testCase.templateId}`)?.route,
          "success"
        );
      }

      const result = JSON.parse((await service.readArtifact(created.run.id, "project-workflow/result.json")).content) as {
        status: string;
        nodes: Array<{ nodeId: string; output?: { delegated?: boolean; upstreamValuesPassThrough?: boolean } }>;
      };
      assert.equal(result.status, "passed");
      for (const role of testCase.roles) {
        assert.equal(result.nodes.find((node) => node.nodeId === `node-agent-${role}`)?.output?.delegated, true);
      }
      assert.equal(
        result.nodes.find((node) => node.nodeId === `node-report-${testCase.templateId}`)?.output?.upstreamValuesPassThrough,
        true
      );

      const snapshot = JSON.parse((await service.readArtifact(created.run.id, "project-workflow/draft.json")).content) as {
        selectedTemplateId?: string;
        workflowKind?: string;
      };
      assert.equal(snapshot.workflowKind, "project");
      assert.equal(snapshot.selectedTemplateId, testCase.templateId);
    }
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("selected project workflows are required for coordinator project runs", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    ...harnessOptions(),
    seedDefaultProjectWorkflows: false,
    requireSelectedProjectWorkflow: true
  });

  try {
    await assert.rejects(
      () => service.createQueuedCoordinatorRun({
        request: "Run research without an active designer project workflow.",
        workflowTemplateId: "research-memo",
        repoPath: path.join(baseDir, "repo"),
        verifier: { command: ["node", "-e", "process.exit(0)"] },
        requestExternalWrite: false
      }),
      /Coordinator project runs for research-memo require an active selected designer project workflow/
    );
    assert.equal(service.listRuns().length, 0);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("project workflow bridge ignores retry back-edges when deriving dependencies", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, harnessOptions());
  const repoPath = path.join(baseDir, "repo");
  const roles = ["researcher", "synthesizer", "citation-verifier", "repairer", "reviewer"];
  const agentNodes = roles.map((role, index) => ({
    id: `node-${role}`,
    type: "agent",
    role: "agent.delegate",
    label: role,
    objective: `Designer objective for ${role}.`,
    config: {
      agentRole: role,
      managedRuntimeTemplate: true,
      runtimeTemplateId: "research-memo"
    },
    x: 80 + index * 200,
    y: 90
  }));

  try {
    service.upsertSavedWorkflow({
      id: "runtime-template-research-retry-proof",
      name: "Research retry proof",
      workflowKind: "project",
      draft: {
        schemaVersion: 1,
        name: "Research retry proof",
        workflowKind: "project",
        selectedTemplateId: "research-memo",
        nodes: [
          { id: "node-trigger", type: "trigger", role: "trigger.coordinator-chat", label: "Coordinator chat" },
          ...agentNodes,
          { id: "node-branch", type: "flow", role: "flow.branch", label: "Citation branch" },
          { id: "node-retry", type: "flow", role: "flow.retry", label: "Repair retry" },
          { id: "node-report", type: "final", role: "finalize", label: "Report to coordinator" }
        ],
        connectors: [
          { from: "node-trigger", to: "node-researcher" },
          { from: "node-researcher", to: "node-synthesizer" },
          { from: "node-synthesizer", to: "node-citation-verifier" },
          { from: "node-citation-verifier", to: "node-branch" },
          { from: "node-branch", to: "node-reviewer", route: "success" },
          { from: "node-branch", to: "node-repairer", route: "failure" },
          { from: "node-repairer", to: "node-retry" },
          { from: "node-retry", to: "node-synthesizer", route: "retry" },
          { from: "node-reviewer", to: "node-report" }
        ],
        runtime: { active: false, status: "inactive" },
        template: {
          id: "research-memo",
          version: "1.0.0",
          source: "project-template",
          managed: true,
          executionSupported: false
        }
      },
      active: true
    });

    const created = await service.createQueuedCoordinatorRun({
      request: "Run bridged research workflow proof.",
      workflowTemplateId: "research-memo",
      repoPath,
      verifier: { command: ["node", "-e", "process.exit(0)"] },
      requestExternalWrite: false
    });
    const plan = service.getDelegationPlan(created.run.id);
    const researcher = plan.tasks.find((task) => task.role === "researcher");
    const synthesizer = plan.tasks.find((task) => task.role === "synthesizer");
    const repairer = plan.tasks.find((task) => task.role === "repairer");
    const verifier = plan.tasks.find((task) => task.role === "citation-verifier");
    assert.ok(researcher);
    assert.ok(synthesizer);
    assert.ok(repairer);
    assert.ok(verifier);
    assert.deepEqual(synthesizer.dependencies, [researcher.id]);
    assert.deepEqual(repairer.dependencies, [verifier.id]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("project workflows are not run through the generic saved automation runner", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, harnessOptions());

  try {
    const saved = service.upsertSavedWorkflow({
      id: "project-workflow-template",
      name: "Project workflow template",
      workflowKind: "project",
      draft: {
        schemaVersion: 1,
        name: "Project workflow template",
        workflowKind: "project",
        selectedTemplateId: "single-agent-coding",
        nodes: [{
          id: "node-agent",
          type: "agent",
          role: "agent.delegate",
          label: "Coding agent",
          config: {
            agentRole: "coding-agent",
            managedRuntimeTemplate: true,
            runtimeTemplateId: "single-agent-coding"
          }
        }],
        connectors: [],
        runtime: { active: false, status: "inactive" },
        template: {
          id: "single-agent-coding",
          source: "project-template",
          managed: true
        }
      },
      active: false
    });

    assert.equal(saved.workflowKind, "project");
    await assert.rejects(
      () => service.runSavedWorkflowManually(saved.id),
      /Project workflows run through coordinator project execution/
    );
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("managed project workflow save normalizes designer validation metadata", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, harnessOptions());

  try {
    const saved = service.upsertSavedWorkflow({
      id: "runtime-template-single-agent-coding-minimal",
      name: "Minimal managed project workflow",
      workflowKind: "project",
      draft: {
        schemaVersion: 1,
        name: "Minimal managed project workflow",
        workflowKind: "project",
        selectedTemplateId: "single-agent-coding",
        nodes: [
          {
            id: "node-trigger",
            type: "trigger",
            role: "trigger.coordinator-chat",
            label: "Coordinator chat"
          },
          {
            id: "node-agent",
            type: "agent",
            role: "agent.delegate",
            label: "Coding agent",
            memory: "None",
            config: {
              agentRole: "coding-agent",
              managedRuntimeTemplate: true,
              runtimeTemplateId: "single-agent-coding"
            }
          },
          {
            id: "node-report",
            type: "action",
            role: "coordinator.report",
            label: "Report to coordinator"
          }
        ],
        connectors: [
          { from: "node-trigger", to: "node-agent" },
          { from: "node-agent", to: "node-report" }
        ],
        runtime: { active: false, status: "inactive" },
        template: {
          id: "single-agent-coding",
          source: "project-template",
          managed: true
        }
      },
      active: true
    });

    const agent = ((saved.draft.nodes as Array<Record<string, unknown>>).find((node) => node.id === "node-agent")) as {
      memory?: string;
      outputFormatter?: string;
      config?: Record<string, unknown>;
    };
    assert.equal(agent.memory, "Project memory");
    assert.equal(agent.outputFormatter, "Agent report");
    assert.equal(agent.config?.sharedProjectContext, true);
    assert.equal(agent.config?.projectContextRequired, true);
    assert.equal(agent.config?.workspaceScope, "active-project");
    assert.equal(agent.config?.reportToCoordinator, true);
    assert.equal(agent.config?.lockedRuntimeSettings, true);

    const trigger = ((service.getSavedWorkflow(saved.id).draft.nodes as Array<Record<string, unknown>>).find((node) => node.id === "node-trigger")) as {
      config?: Record<string, unknown>;
    };
    assert.equal(trigger.config?.source, "coordinator.chat");
    assert.equal(trigger.config?.sharedProjectContext, true);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("project workflow activation selects one active workflow per project workflow type", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, harnessOptions());

  const projectDraft = (name: string, objective: string) => ({
    schemaVersion: 1,
    name,
    workflowKind: "project",
    selectedTemplateId: "single-agent-coding",
    nodes: [{
      id: `node-${name}`,
      type: "agent",
      role: "agent.delegate",
      label: name,
      objective,
      config: {
        agentRole: "coding-agent",
        managedRuntimeTemplate: true,
        runtimeTemplateId: "single-agent-coding",
        runtimeTemplateVersion: "0.1.0"
      }
    }],
    connectors: [],
    runtime: { active: false, status: "inactive", nextRunAt: "2030-01-01T15:00:00.000Z" },
    template: {
      id: "single-agent-coding",
      version: "0.1.0",
      source: "project-template",
      managed: true,
      executionSupported: false
    }
  });

  try {
    service.upsertSavedWorkflow({
      id: "runtime-template-single-agent-coding-a",
      name: "Single agent coding A",
      workflowKind: "project",
      draft: projectDraft("coding-a", "Use project workflow A."),
      active: false
    });
    service.upsertSavedWorkflow({
      id: "runtime-template-single-agent-coding-b",
      name: "Single agent coding B",
      workflowKind: "project",
      draft: projectDraft("coding-b", "Use project workflow B."),
      active: false
    });

    const first = service.setSavedWorkflowActive("runtime-template-single-agent-coding-a", true);
    assert.equal(first.active, true);
    assert.equal((first.draft.runtime as { nextRunAt?: string }).nextRunAt, undefined);
    assert.equal(service.getSavedWorkflow("runtime-template-single-agent-coding-a").active, true);

    const second = service.setSavedWorkflowActive("runtime-template-single-agent-coding-b", true);
    assert.equal(second.active, true);
    assert.equal((second.draft.runtime as { nextRunAt?: string }).nextRunAt, undefined);
    assert.equal(service.getSavedWorkflow("runtime-template-single-agent-coding-a").active, false);
    assert.equal(service.getSavedWorkflow("runtime-template-single-agent-coding-b").active, true);
    const activeCodingWorkflows = service.listSavedWorkflows().filter((workflow) =>
      workflow.active && workflow.workflowKind === "project" && workflow.draft.selectedTemplateId === "single-agent-coding"
    );
    assert.deepEqual(activeCodingWorkflows.map((workflow) => workflow.id), ["runtime-template-single-agent-coding-b"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("saving an active project workflow replaces the previous active workflow for that template", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, harnessOptions());

  const draft = (templateId: string, role: string, objective: string) => ({
    schemaVersion: 1,
    name: `${templateId} project workflow`,
    workflowKind: "project",
    selectedTemplateId: templateId,
    nodes: [{
      id: `node-${role}`,
      type: "agent",
      role: "agent.delegate",
      label: role,
      objective,
      config: {
        agentRole: role,
        managedRuntimeTemplate: true,
        runtimeTemplateId: templateId
      }
    }],
    connectors: [],
    runtime: { active: false, status: "inactive" },
    template: {
      id: templateId,
      source: "project-template",
      managed: true
    }
  });

  try {
    service.upsertSavedWorkflow({
      id: "runtime-template-analysis-active",
      name: "Analysis active",
      workflowKind: "project",
      draft: draft("single-agent-analysis", "analysis-agent", "First analysis workflow."),
      active: true
    });
    service.upsertSavedWorkflow({
      id: "runtime-template-analysis-replacement",
      name: "Analysis replacement",
      workflowKind: "project",
      draft: draft("single-agent-analysis", "analysis-agent", "Replacement analysis workflow."),
      active: true
    });
    service.upsertSavedWorkflow({
      id: "runtime-template-browser-active",
      name: "Browser active",
      workflowKind: "project",
      draft: draft("browser-qa", "browser-qa", "Browser workflow."),
      active: true
    });

    assert.equal(service.getSavedWorkflow("runtime-template-analysis-active").active, false);
    assert.equal(service.getSavedWorkflow("runtime-template-analysis-replacement").active, true);
    assert.equal(service.getSavedWorkflow("runtime-template-browser-active").active, true);
    assert.throws(() => service.upsertSavedWorkflow({
      id: "runtime-template-invalid-project",
      name: "Invalid project workflow",
      workflowKind: "project",
      draft: {
        schemaVersion: 1,
        name: "Invalid project workflow",
        workflowKind: "project",
        nodes: [],
        connectors: [],
        runtime: { active: false, status: "inactive" },
        template: { id: "not-managed", source: "custom", managed: false }
      },
      active: true
    }), /Active project workflows must target a managed project workflow type/);
    assert.equal(service.listSavedWorkflows().some((workflow) => workflow.id === "runtime-template-invalid-project"), false);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("saved workflow save normalizes legacy Gmail-intake agent nodes", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, harnessOptions());

  try {
    const saved = service.upsertSavedWorkflow({
      id: "workflow-legacy-gmail-agent",
      name: "Legacy Gmail intake",
      active: true,
      draft: {
        schemaVersion: 1,
        name: "Legacy Gmail intake",
        nodes: [
          {
            id: "node-trigger",
            type: "trigger",
            role: "trigger.schedule",
            label: "Schedule",
            config: { intervalMs: 3_600_000 }
          },
          {
            id: "node-agent",
            type: "agent",
            role: "agent.gmail-intake",
            label: "Gmail intake agent",
            tools: ["model:generate", "gmail.search-messages", "gmail.read-message", "email.parse-work-request"],
            config: {
              accountId: "oauth_test",
              gmailOperation: "search",
              query: "subject:Updates newer_than: 1d",
              labelIds: "INBOX",
              maxResults: 10,
              projectNameFields: "Project, Project Name",
              projectPathFields: "Project Path, Path",
              requestFields: "Request, Task",
              workflowTemplateFields: "Workflow, Workflow Template"
            }
          },
          {
            id: "node-queue",
            type: "action",
            role: "coordinator.queue-from-request",
            label: "Queue coordinator work",
            config: {
              projectNamePath: "previous.projectName",
              projectPathPath: "previous.projectPath",
              requestPath: "previous.request",
              workflowTemplatePath: "previous.workflowTemplateId"
            }
          }
        ],
        connectors: [
          { from: "node-trigger", to: "node-agent" },
          { from: "node-agent", to: "node-queue" }
        ],
        runtime: { active: true, status: "active" },
        runHistory: []
      }
    });

    const roles = (saved.draft.nodes as Array<{ role: string }>).map((node) => node.role);
    assert.deepEqual(roles, [
      "trigger.schedule",
      "gmail.search-messages",
      "gmail.read-message",
      "email.parse-work-request",
      "coordinator.queue-from-request"
    ]);
    const search = (saved.draft.nodes as Array<{ role: string; config?: Record<string, unknown> }>).find((node) => node.role === "gmail.search-messages");
    assert.equal(search?.config?.query, "subject:Updates newer_than:1d");
    assert.deepEqual(saved.draft.connectors, [
      { from: "node-trigger", to: "node-agent-gmail-search" },
      { from: "node-agent-email-parse", to: "node-queue" },
      { from: "node-agent-gmail-search", to: "node-agent-gmail-read" },
      { from: "node-agent-gmail-read", to: "node-agent-email-parse" }
    ]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("active saved workflow schedule queues a real workflow execution", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, harnessOptions());

  try {
    const saved = service.upsertSavedWorkflow({
      id: "workflow-hourly-notify",
      name: "Hourly notification",
      active: true,
      draft: {
        schemaVersion: 1,
        name: "Hourly notification",
        nodes: [
          {
            id: "node-trigger-schedule-1",
            type: "trigger",
            role: "trigger.schedule",
            label: "Schedule",
            config: {
              intervalMs: 3_600_000,
              startTime: "2030-01-01T00:00:00.000Z"
            }
          },
          {
            id: "node-notify-dashboard-2",
            type: "notification",
            role: "notify.dashboard",
            label: "Dashboard summary",
            config: {
              title: "Scheduled workflow ran",
              message: "The saved workflow scheduler executed this node.",
              severity: "info"
            }
          }
        ],
        connectors: [{ from: "node-trigger-schedule-1", to: "node-notify-dashboard-2" }],
        runtime: { active: true, status: "active" },
        runHistory: []
      }
    });
    assert.equal((saved.draft.runtime as { nextRunAt?: string }).nextRunAt, "2030-01-01T00:00:00.000Z");

    const result = await service.runScheduledSavedWorkflows(new Date("2030-01-01T00:00:00.000Z"));
    assert.equal(result.scanned, 1);
    assert.equal(result.triggered.length, 1);
    assert.equal(result.triggered[0].workflowId, saved.id);
    assert.match(result.triggered[0].runId, /^wfrun_/);
    assert.equal(result.triggered[0].nextRunAt, "2030-01-01T01:00:00.000Z");
    const internals = service as unknown as { dependencies: { database: { getRun(id: string): { workflowTemplateId: string; workerModel: string } | undefined } } };
    const run = internals.dependencies.database.getRun(result.triggered[0].runId);
    assert.equal(run?.workflowTemplateId, "saved-workflow");
    assert.equal(run?.workerModel, "workflow-runner");

    const fetched = service.getSavedWorkflow(saved.id);
    assert.equal(fetched.active, true);
    assert.equal((fetched.draft.runtime as { nextRunAt?: string }).nextRunAt, "2030-01-01T01:00:00.000Z");
    const history = fetched.draft.runHistory as Array<{ id: string; status: string; trigger: string }>;
    assert.equal(history.length, 1);
    assert.equal(history[0].id, result.triggered[0].runId);
    assert.equal(history[0].status, "completed");
    assert.equal(history[0].trigger, "Scheduled workflow");

    const second = await service.runScheduledSavedWorkflows(new Date("2030-01-01T00:30:00.000Z"));
    assert.equal(second.triggered.length, 0);
    assert.equal(second.skipped[0].reason, "not-due");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("scheduled saved workflow no-op keeps history but prunes run artifacts", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, harnessOptions());

  try {
    const saved = service.upsertSavedWorkflow({
      id: "workflow-noop-intake",
      name: "No-op intake",
      active: true,
      draft: {
        schemaVersion: 1,
        name: "No-op intake",
        nodes: [
          {
            id: "node-trigger-schedule-1",
            type: "trigger",
            role: "trigger.schedule",
            label: "Schedule",
            config: {
              intervalMs: 3_600_000,
              startTime: "2030-01-01T00:00:00.000Z"
            }
          },
          {
            id: "node-filter-1",
            type: "flow",
            role: "flow.filter",
            label: "Nothing to process",
            config: {
              predicate: "Boolean(false)",
              emptyResultBehavior: "stop workflow"
            }
          },
          {
            id: "node-notify-dashboard-2",
            type: "notification",
            role: "notify.dashboard",
            label: "Dashboard summary",
            config: {
              title: "Should not notify",
              message: "This node should be skipped.",
              severity: "info"
            }
          }
        ],
        connectors: [
          { from: "node-trigger-schedule-1", to: "node-filter-1" },
          { from: "node-filter-1", to: "node-notify-dashboard-2" }
        ],
        runtime: { active: true, status: "active" },
        runHistory: []
      }
    });

    const result = await service.runScheduledSavedWorkflows(new Date("2030-01-01T00:00:00.000Z"));
    assert.equal(result.triggered.length, 1);
    assert.equal(result.triggered[0].workflowId, saved.id);
    const runId = result.triggered[0].runId;
    assert.match(runId, /^wfrun_/);

    const fetched = service.getSavedWorkflow(saved.id);
    const history = fetched.draft.runHistory as Array<Record<string, unknown>>;
    assert.equal(history.length, 1);
    assert.equal(history[0].id, runId);
    assert.equal(history[0].status, "completed");
    assert.equal(history[0].artifactsRetained, false);
    assert.equal(history[0].retentionReason, "scheduled-no-op");

    const internals = service as unknown as {
      dependencies: {
        database: {
          getRun(id: string): unknown;
          listTraceEvents(id: string): unknown[];
        };
      };
    };
    assert.equal(internals.dependencies.database.getRun(runId), undefined);
    assert.deepEqual(internals.dependencies.database.listTraceEvents(runId), []);
    await assert.rejects(
      fs.stat(path.join(baseDir, ".agent-harness", "runs", runId)),
      (error: NodeJS.ErrnoException) => error.code === "ENOENT"
    );
    assert.equal(service.getNotificationInbox().notifications.some((item) => item.runId === runId), false);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("active saved workflow schedule respects weekday time windows", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, harnessOptions());

  try {
    const saved = service.upsertSavedWorkflow({
      id: "workflow-business-hours",
      name: "Business hours workflow",
      active: true,
      draft: {
        schemaVersion: 1,
        name: "Business hours workflow",
        nodes: [
          {
            id: "node-trigger-schedule-1",
            type: "trigger",
            role: "trigger.schedule",
            label: "Schedule",
            config: {
              intervalMs: 3_600_000,
              timezone: "UTC",
              startTime: "2030-01-04T17:00:00.000Z",
              daysOfWeek: ["1", "2", "3", "4", "5"],
              activeStartTime: "06:00",
              activeEndTime: "18:00"
            }
          },
          {
            id: "node-notify-dashboard-2",
            type: "notification",
            role: "notify.dashboard",
            label: "Dashboard summary",
            config: {
              title: "Scheduled workflow ran",
              message: "The saved workflow scheduler executed this node.",
              severity: "info"
            }
          }
        ],
        connectors: [{ from: "node-trigger-schedule-1", to: "node-notify-dashboard-2" }],
        runtime: { active: true, status: "active" },
        runHistory: []
      }
    });
    assert.equal((saved.draft.runtime as { nextRunAt?: string }).nextRunAt, "2030-01-04T17:00:00.000Z");

    const first = await service.runScheduledSavedWorkflows(new Date("2030-01-04T17:00:00.000Z"));
    assert.equal(first.triggered.length, 1);
    assert.equal(first.triggered[0].nextRunAt, "2030-01-04T18:00:00.000Z");

    const second = await service.runScheduledSavedWorkflows(new Date("2030-01-04T18:00:00.000Z"));
    assert.equal(second.triggered.length, 1);
    assert.equal(second.triggered[0].nextRunAt, "2030-01-07T06:00:00.000Z");
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("saved workflow manual run executes from saved draft and records run history", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, harnessOptions());

  try {
    const saved = service.upsertSavedWorkflow({
      id: "workflow-manual-run",
      name: "Manual workflow",
      active: false,
      draft: {
        schemaVersion: 1,
        name: "Manual workflow",
        nodes: [
          { id: "node-trigger-manual-1", type: "trigger", role: "trigger.manual", label: "Manual" },
          {
            id: "node-notify-dashboard-2",
            type: "notification",
            role: "notify.dashboard",
            label: "Dashboard notification",
            config: {
              title: "Manual workflow ran",
              message: "The workflow was manually triggered.",
              severity: "info"
            }
          }
        ],
        connectors: [{ from: "node-trigger-manual-1", to: "node-notify-dashboard-2" }],
        runtime: { active: false, status: "inactive" },
        runHistory: []
      }
    });

    const result = await service.runSavedWorkflowManually(saved.id, new Date("2030-01-05T12:00:00.000Z"));

    assert.equal(result.status, "passed");
    assert.match(result.id, /^wfrun_/);
    assert.deepEqual(result.nodes.map((node) => node.status), ["passed", "passed"]);
    const resultArtifact = await fs.readFile(path.join(baseDir, ".agent-harness", "runs", result.id, "workflow-run", "result.json"), "utf8");
    assert.match(resultArtifact, /Manual workflow ran/);
    const internals = service as unknown as { dependencies: { database: { getRun(id: string): { workflowTemplateId: string; workerModel: string } | undefined } } };
    const run = internals.dependencies.database.getRun(result.id);
    assert.equal(run?.workflowTemplateId, "saved-workflow");
    assert.equal(run?.workerModel, "workflow-runner");
    const fetched = service.getSavedWorkflow(saved.id);
    assert.equal(fetched.active, false);
    const history = fetched.draft.runHistory as Array<{ id: string; status: string; trigger: string }>;
    assert.equal(history.length, 1);
    assert.equal(history[0].id, result.id);
    assert.equal(history[0].status, "completed");
    assert.equal(history[0].trigger, "Manual run");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("saved workflow manual agent run uses a real model and compacts HTML prompt context", async () => {
  const baseDir = await createTestBaseDir();
  const requests: ModelGatewayRequest[] = [];
  const gateway: ModelGateway = {
    async generate(request) {
      requests.push(request);
      return {
        provider: request.run.workerProvider,
        model: request.run.workerModel ?? "test-agent",
        text: JSON.stringify({
          toolCalls: [],
          finalOutput: requests.length === 1
            ? {
                bodyHtml: "<div><a style=\"color: #0366d6; text-decoration: none;\">Manage your GitHub Actions notifications</a></div>",
                subject: "GitHub Actions"
              }
            : {
                summary: "GitHub Actions notification settings need review."
              },
          response: "Done."
        })
      };
    }
  };
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: gateway
  });

  try {
    const saved = service.upsertSavedWorkflow({
      id: "workflow-manual-agent-run",
      name: "Manual agent workflow",
      active: false,
      draft: {
        schemaVersion: 1,
        name: "Manual agent workflow",
        nodes: [
          {
            id: "node-read",
            type: "agent",
            role: "agent.reader",
            label: "Read message",
            config: { tools: ["model:generate"] }
          },
          {
            id: "node-summarizer",
            type: "agent",
            role: "agent.summarizer",
            label: "Generate summary",
            config: { tools: ["model:generate"] }
          }
        ],
        connectors: [{ from: "node-read", to: "node-summarizer" }],
        runtime: { active: false, status: "inactive" },
        runHistory: []
      }
    });

    const result = await service.runSavedWorkflowManually(saved.id, new Date("2030-01-05T13:00:00.000Z"));

    assert.equal(result.status, "passed");
    assert.equal(requests.length, 2);
    assert.equal(requests[0].run.workerModel, "gpt-5.3-codex-spark");
    assert.equal(requests[1].run.workerModel, "gpt-5.3-codex-spark");
    assert.doesNotMatch(requests[1].userPrompt, /style=|text-decoration|<a\b/i);
    assert.match(requests[1].userPrompt, /Manage your GitHub Actions notifications/);
    const internals = service as unknown as { dependencies: { database: { getRun(id: string): { workflowTemplateId: string; workerModel: string } | undefined } } };
    const run = internals.dependencies.database.getRun(result.id);
    assert.equal(run?.workflowTemplateId, "saved-workflow");
    assert.equal(run?.workerModel, "workflow-runner");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("saved workflow run history surfaces linked coordinator run failures", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, harnessOptions());

  try {
    selectSingleAgentCodingProjectWorkflow(service);
    const repoPath = path.join(baseDir, "repo");
    const queued = await service.createQueuedCoordinatorRun({
      request: "Create index.html",
      workflowTemplateId: "single-agent-coding",
      repoPath,
      verifier: { command: ["true"] },
      worker: { provider: "codex", model: "gpt-5.3-codex-spark" }
    });
    const internals = service as unknown as {
      dependencies: {
        database: {
          updateRun: (run: typeof queued.run) => void;
          createEvaluation: (result: {
            id: string;
            runId: string;
            evaluatorType: string;
            status: "failed";
            findings: string[];
            artifacts: string[];
            timestamp: string;
          }) => void;
        };
      };
    };
    internals.dependencies.database.updateRun({
      ...queued.run,
      status: "failed",
      currentStage: "verify",
      repairCount: 2,
      updatedAt: "2030-01-05T12:05:00.000Z"
    });
    internals.dependencies.database.createEvaluation({
      id: "eval-linked-failure",
      runId: queued.run.id,
      evaluatorType: "repo-write",
      status: "failed",
      findings: ["repo-write-edits-non-empty-when-requested"],
      artifacts: ["work/repo-write-bundle.json"],
      timestamp: "2030-01-05T12:05:00.000Z"
    });

    const saved = service.upsertSavedWorkflow({
      id: "workflow-linked-run-failure",
      name: "Linked run failure",
      active: false,
      draft: {
        schemaVersion: 1,
        name: "Linked run failure",
        nodes: [],
        connectors: [],
        runtime: { active: false, status: "inactive" },
        runHistory: [{
          id: "wftest-linked",
          startedAt: "2030-01-05T12:00:00.000Z",
          finishedAt: "2030-01-05T12:01:00.000Z",
          durationMs: 60_000,
          status: "completed",
          trigger: "Manual run",
          processedItems: 3,
          completedItems: 3,
          failedItems: 0,
          nodes: [],
          queuedRunIds: [queued.run.id],
          queuedRunDetails: [{ id: queued.run.id, status: "queued", maxRepairAttempts: 3 }],
          summary: "Manual run completed."
        }]
      }
    });

    const fetched = service.getSavedWorkflow(saved.id);
    const [history] = fetched.draft.runHistory as Array<Record<string, unknown>>;
    assert.equal(history.status, "failed");
    assert.equal(history.failedItems, 1);
    assert.match(String(history.summary), /Coordinator run failed/);
    assert.match(String(history.recommendedFix), /patch bundle/i);
    const [detail] = history.queuedRunDetails as Array<Record<string, unknown>>;
    assert.equal(detail.status, "failed");
    assert.equal(detail.repairAttempts, 2);
    assert.equal(detail.maxRepairAttempts, 3);
    assert.match(String(detail.lastFailureReason), /repo-write-edits-non-empty/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("saved workflow marks Gmail processed only after linked coordinator run completes", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, harnessOptions());

  try {
    selectSingleAgentCodingProjectWorkflow(service);
    const repoPath = path.join(baseDir, "repo");
    const queued = await service.createQueuedCoordinatorRun({
      request: "Create index.html",
      workflowTemplateId: "single-agent-coding",
      repoPath,
      verifier: { command: ["true"] },
      worker: { provider: "codex", model: "gpt-5.3-codex-spark" }
    });
    const internals = service as unknown as {
      dependencies: {
        database: {
          updateRun: (run: typeof queued.run) => void;
        };
      };
    };
    const marker = {
      accountId: "oauth_test",
      messageId: "msg_1",
      namespace: "email-intake",
      key: "oauth-test-msg-1",
      queuedRunIds: [queued.run.id],
      metadata: { queuedRunIds: [queued.run.id] },
      status: "pending"
    };
    const saved = service.upsertSavedWorkflow({
      id: "workflow-deferred-gmail-processed",
      name: "Deferred Gmail processed",
      active: false,
      draft: {
        schemaVersion: 1,
        name: "Deferred Gmail processed",
        nodes: [],
        connectors: [],
        runtime: { active: false, status: "inactive" },
        runHistory: [{
          id: "wftest-deferred",
          startedAt: "2030-01-05T12:00:00.000Z",
          finishedAt: "2030-01-05T12:01:00.000Z",
          durationMs: 60_000,
          status: "completed",
          trigger: "Manual run",
          processedItems: 3,
          completedItems: 3,
          failedItems: 0,
          nodes: [],
          queuedRunIds: [queued.run.id],
          queuedRunDetails: [{ id: queued.run.id, status: "running", maxRepairAttempts: 3 }],
          deferredGmailProcessedMarkers: [marker],
          summary: "Manual run completed."
        }]
      }
    });
    const markerPath = path.join(baseDir, ".agent-harness", "tool-state", "email-intake", "oauth-test-msg-1.json");
    await assert.rejects(fs.readFile(markerPath, "utf8"));

    internals.dependencies.database.updateRun({
      ...queued.run,
      status: "waiting_for_approval",
      currentStage: "verify",
      updatedAt: "2030-01-05T12:03:00.000Z"
    });
    const approvalBlocked = service.getSavedWorkflow(saved.id);
    const [blockedHistory] = approvalBlocked.draft.runHistory as Array<Record<string, unknown>>;
    assert.equal(blockedHistory.status, "waiting_for_approval");
    assert.match(String(blockedHistory.summary), /waiting for approval/i);
    await assert.rejects(fs.readFile(markerPath, "utf8"));

    internals.dependencies.database.updateRun({
      ...queued.run,
      status: "completed",
      currentStage: "finalize",
      updatedAt: "2030-01-05T12:05:00.000Z"
    });

    const fetched = service.getSavedWorkflow(saved.id);
    const [history] = fetched.draft.runHistory as Array<Record<string, unknown>>;
    const [updatedMarker] = history.deferredGmailProcessedMarkers as Array<Record<string, unknown>>;
    assert.equal(updatedMarker.status, "marked");
    const stored = JSON.parse(await fs.readFile(markerPath, "utf8")) as { value: { accountId: string; messageId: string; metadata: Record<string, unknown> } };
    assert.equal(stored.value.accountId, "oauth_test");
    assert.equal(stored.value.messageId, "msg_1");
    assert.deepEqual(stored.value.metadata.queuedRunIds, [queued.run.id]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("saved workflow reconciles stale running history after linked coordinator run completes", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, harnessOptions());

  try {
    selectSingleAgentCodingProjectWorkflow(service);
    const queued = await service.createQueuedCoordinatorRun({
      request: "Update index.html",
      workflowTemplateId: "single-agent-coding",
      repoPath: path.join(baseDir, "repo"),
      verifier: { command: ["true"] }
    });
    const internals = service as unknown as {
      dependencies: {
        database: {
          updateRun: (run: typeof queued.run) => void;
        };
      };
    };
    service.upsertSavedWorkflow({
      id: "workflow-stale-running-history",
      name: "Stale running history",
      active: false,
      draft: {
        schemaVersion: 1,
        name: "Stale running history",
        nodes: [],
        connectors: [],
        runtime: { active: false, status: "inactive" },
        runHistory: [{
          id: "wftest-stale-running",
          startedAt: "2030-01-05T12:00:00.000Z",
          finishedAt: "",
          durationMs: 0,
          status: "running",
          trigger: "Manual run",
          processedItems: 3,
          completedItems: 3,
          failedItems: 0,
          nodes: [],
          queuedRunIds: [queued.run.id],
          queuedRunDetails: [{ id: queued.run.id, status: "running" }],
          summary: "Coordinator run is running."
        }]
      }
    });

    internals.dependencies.database.updateRun({
      ...queued.run,
      status: "completed",
      currentStage: "finalize",
      updatedAt: "2030-01-05T12:05:00.000Z"
    });

    const fetched = service.getSavedWorkflow("workflow-stale-running-history");
    const [history] = fetched.draft.runHistory as Array<Record<string, unknown>>;
    assert.equal(history.status, "completed");
    assert.equal(history.finishedAt, "2030-01-05T12:05:00.000Z");
    assert.equal(history.summary, "Manual run completed.");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("saved workflow rejection clears premature Gmail processed marker and preserves rejection state", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, harnessOptions());

  try {
    selectSingleAgentCodingProjectWorkflow(service);
    const repoPath = path.join(baseDir, "repo");
    const queued = await service.createQueuedCoordinatorRun({
      request: "Update index.html",
      workflowTemplateId: "single-agent-coding",
      repoPath,
      verifier: { command: ["true"] },
      worker: { provider: "codex", model: "gpt-5.3-codex-spark" }
    });
    const internals = service as unknown as {
      dependencies: {
        database: {
          createApproval: (approval: unknown) => void;
        };
        policy: {
          evaluate: (actionType: string) => unknown;
          createApprovalCheckpoint: (input: Record<string, unknown>) => { id: string };
        };
      };
    };
    const approval = internals.dependencies.policy.createApprovalCheckpoint({
      run: queued.run,
      decision: internals.dependencies.policy.evaluate("repo-write"),
      evidence: {
        evidenceKind: "generic",
        evidenceVersion: "1.0",
        requestedAction: "repo-write",
        target: repoPath
      },
      requestedBy: "test"
    });
    internals.dependencies.database.createApproval(approval);
    await service.rejectCheckpoint(approval.id, {
      actorType: "human",
      reviewerNote: "Rejected because the patch targeted the wrong file."
    });

    const markerPath = path.join(baseDir, ".agent-harness", "tool-state", "email-intake", "oauth-test-msg-rejected.json");
    await fs.mkdir(path.dirname(markerPath), { recursive: true });
    await fs.writeFile(markerPath, JSON.stringify({
      namespace: "email-intake",
      key: "oauth-test-msg-rejected",
      value: {
        accountId: "oauth_test",
        messageId: "msg_rejected",
        processedAt: "2030-01-05T12:00:00.000Z"
      },
      updatedAt: "2030-01-05T12:00:00.000Z"
    }));

    service.upsertSavedWorkflow({
      id: "workflow-rejected-gmail-marker",
      name: "Rejected Gmail marker",
      active: false,
      draft: {
        schemaVersion: 1,
        name: "Rejected Gmail marker",
        nodes: [],
        connectors: [],
        runtime: { active: false, status: "inactive" },
        runHistory: [{
          id: "wftest-rejected",
          startedAt: "2030-01-05T12:00:00.000Z",
          finishedAt: "2030-01-05T12:01:00.000Z",
          durationMs: 60_000,
          status: "completed",
          trigger: "Manual run",
          processedItems: 3,
          completedItems: 3,
          failedItems: 0,
          nodes: [{
            nodeId: "agent",
            label: "Gmail Intake",
            role: "agent.delegate",
            status: "passed",
            output: {
              toolCalls: [{
                name: "gmail.mark-processed",
                input: {
                  accountId: "oauth_test",
                  messageId: "msg_rejected",
                  namespace: "email-intake"
                },
                output: {
                  accountId: "oauth_test",
                  messageId: "msg_rejected",
                  namespace: "email-intake",
                  key: "oauth-test-msg-rejected",
                  processed: true
                }
              }]
            }
          }],
          queuedRunIds: [queued.run.id],
          summary: "Manual run completed."
        }]
      }
    });

    const fetched = service.getSavedWorkflow("workflow-rejected-gmail-marker");
    const [history] = fetched.draft.runHistory as Array<Record<string, unknown>>;
    assert.equal(history.status, "rejected");
    assert.match(String(history.summary), /wrong file/);
    await assert.rejects(fs.readFile(markerPath, "utf8"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("saved workflow API saves, lists, activates, and deletes workflows", async () => {
  const fixture = await createApiFixture();

  try {
    const createResponse = await fetch(`${fixture.baseUrl}/saved-workflows`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: "workflow-gmail-intake",
        name: "Gmail coordinator intake",
        active: false,
        draft: {
          schemaVersion: 1,
          name: "Gmail coordinator intake",
          nodes: [{ id: "node-trigger-schedule-1", type: "trigger", role: "trigger.schedule", label: "Schedule" }],
          connectors: [],
          runtime: { active: false, status: "inactive" }
        }
      })
    });
    assert.equal(createResponse.status, 201);
    const created = (await createResponse.json()) as { id: string; active: boolean };
    assert.equal(created.id, "workflow-gmail-intake");
    assert.equal(created.active, false);

    const activateResponse = await fetch(`${fixture.baseUrl}/saved-workflows/workflow-gmail-intake/activate`, { method: "POST" });
    assert.equal(activateResponse.status, 200);
    const activated = (await activateResponse.json()) as { active: boolean; draft: { runtime?: { active?: boolean; status?: string } } };
    assert.equal(activated.active, true);
    assert.equal(activated.draft.runtime?.status, "active");

    const listResponse = await fetch(`${fixture.baseUrl}/saved-workflows`);
    assert.equal(listResponse.status, 200);
    const listed = (await listResponse.json()) as Array<{ id: string; active: boolean }>;
    assert.deepEqual(
      listed.filter((item) => item.id === "workflow-gmail-intake").map((item) => [item.id, item.active]),
      [["workflow-gmail-intake", true]]
    );

    const deleteResponse = await fetch(`${fixture.baseUrl}/saved-workflows/workflow-gmail-intake`, { method: "DELETE" });
    assert.equal(deleteResponse.status, 200);
    assert.deepEqual(await deleteResponse.json(), { id: "workflow-gmail-intake", deleted: true });
  } finally {
    await closeApiFixture(fixture);
  }
});

test("saved workflow API manual run accepts initial input payloads", async () => {
  const fixture = await createApiFixture();

  try {
    const createResponse = await fetch(`${fixture.baseUrl}/saved-workflows`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: "workflow-manual-input-api",
        name: "Manual input API workflow",
        active: false,
        draft: {
          schemaVersion: 1,
          name: "Manual input API workflow",
          nodes: [
            { id: "node-trigger-manual", type: "trigger", role: "trigger.manual", label: "Manual" },
            {
              id: "node-route",
              type: "data",
              role: "flow.branch",
              label: "Route plan",
              config: {
                inputPath: "input",
                defaultBranch: "manual-review",
                branches: JSON.stringify([
                  {
                    id: "signal-scan",
                    label: "Signal Scan",
                    condition: { path: "review.plan", operator: "equals", value: "signal-scan" }
                  }
                ])
              }
            }
          ],
          connectors: [{ from: "node-trigger-manual", to: "node-route" }],
          runtime: { active: false, status: "inactive" }
        }
      })
    });
    assert.equal(createResponse.status, 201);

    const runResponse = await fetch(`${fixture.baseUrl}/saved-workflows/workflow-manual-input-api/run`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        initialInput: {
          review: {
            plan: "signal-scan"
          }
        }
      })
    });
    assert.equal(runResponse.status, 201);
    const result = (await runResponse.json()) as { status: string; nodes: Array<{ nodeId: string; output?: { branchId?: string } }> };
    assert.equal(result.status, "passed");
    assert.equal(result.nodes.find((node) => node.nodeId === "node-route")?.output?.branchId, "signal-scan");
  } finally {
    await closeApiFixture(fixture);
  }
});

test("workflow routes expose workflow builder and saved workflow endpoints", async () => {
  const routeSource = await fs.readFile(path.resolve(process.cwd(), "src/api/routes/workflows.ts"), "utf8");

  assert.match(routeSource, new RegExp("workflow-templates"));
  assert.match(routeSource, new RegExp("GET /workflow-primitives"));
  assert.match(routeSource, new RegExp("POST /workflow-builder/assist"));
  assert.match(routeSource, new RegExp("POST /workflow-test-runs/run"));
  assert.match(routeSource, new RegExp("GET /saved-workflows"));
  assert.match(routeSource, new RegExp("POST /saved-workflows/:id/run"));
});

test("saved workflow report section queueing creates real child workflow runs", async () => {
  const fixture = await createApiFixture();

  try {
    const createResponse = await fetch(`${fixture.baseUrl}/saved-workflows`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: "workflow-report-real-child-runs",
        name: "Report real child runs",
        active: false,
        draft: {
          schemaVersion: 1,
          name: "Report real child runs",
          nodes: [
            { id: "node-trigger-manual", type: "trigger", role: "trigger.manual", label: "Manual" },
            {
              id: "node-resolve-profile",
              type: "action",
              role: "report.resolve-profile",
              label: "Resolve profile",
              config: {
                profileId: "reportops-launch-audit-v1"
              }
            },
            {
              id: "node-queue-sections",
              type: "action",
              role: "report.queue-sections",
              label: "Queue sections",
              config: {
                assemblyPath: "report/assembly.json",
                manifestPath: "report/child-runs.json"
              }
            }
          ],
          connectors: [
            { from: "node-trigger-manual", to: "node-resolve-profile" },
            { from: "node-resolve-profile", to: "node-queue-sections" }
          ],
          runtime: { active: false, status: "inactive" }
        }
      })
    });
    assert.equal(createResponse.status, 201);

    const runResponse = await fetch(`${fixture.baseUrl}/saved-workflows/workflow-report-real-child-runs/run`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        initialInput: launchAuditOrder("REPORTOPS-REAL-CHILD-RUNS")
      })
    });
    assert.equal(runResponse.status, 201);
    const result = await runResponse.json() as {
      status: string;
      queuedRunIds: string[];
      nodes: Array<{ nodeId: string; output?: { queuedRunIds?: string[] } }>;
    };
    const queuedRunIds = result.nodes.find((node) => node.nodeId === "node-queue-sections")?.output?.queuedRunIds ?? [];

    assert.equal(result.status, "passed");
    assert.equal(queuedRunIds.length, 5);
    assert.deepEqual(result.queuedRunIds, queuedRunIds);

    const internals = fixture.service as unknown as {
      dependencies: {
        database: {
          getRun(id: string): { id: string; status: string; workflowTemplateId: string; workerModel?: string } | undefined;
        };
      };
    };
    for (const runId of queuedRunIds) {
      const childRun = internals.dependencies.database.getRun(runId);
      assert.ok(childRun, `${runId} should be persisted`);
      assert.ok(["queued", "running", "completed", "failed", "waiting_for_approval", "paused"].includes(childRun.status));
    }
  } finally {
    await closeApiFixture(fixture);
  }
});

function launchAuditOrder(orderId: string): Record<string, unknown> {
  return {
    schemaVersion: "reportops.order.v1",
    type: "reportops.order.created",
    orderId,
    createdAt: "2026-06-08T18:35:00.000Z",
    source: { system: "ReportOps", channel: "manual-workflow-test" },
    contact: {
      name: "Paul Boutin",
      email: "paul@example.com",
      businessName: "SampleCo Demo",
      contactRole: "Owner",
      companyUrl: "https://sampleco-demo.onrender.com/"
    },
    review: {
      plan: "launch-audit",
      reportProfile: "reportops-launch-audit-v1",
      upgrades: [],
      details: {
        kind: "launch-audit",
        launchTimingType: "test",
        launchWindow: "Production-like workflow validation run",
        launchWorkflows: "Hosted login, text onboarding, voice onboarding, health data access prompt, public demo readiness, code quality, security, and launch UX."
      }
    },
    product: {
      appUrl: "https://sampleco-demo.onrender.com/",
      loginUrl: "https://sampleco-demo.onrender.com/system-login",
      appType: "AI health companion demo",
      dataSensitivity: "Public/demo data only",
      source: {
        method: "archive",
        archiveReference: "/tmp/sampleco-demo.zip"
      }
    },
    access: {
      database: { available: false },
      nda: { required: false }
    },
    delivery: {
      replyTo: "paul@example.com",
      subject: "ReportOps Launch Audit report for SampleCo Demo",
      preferredDelivery: "gmail-draft"
    }
  };
}
