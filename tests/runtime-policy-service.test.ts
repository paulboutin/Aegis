import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { HarnessDatabase } from "../src/db/database";
import { createHarnessService } from "../src/orchestrator";
import { PolicyEngine } from "../src/policy";
import { agentProfileRecordSchema, capabilityRecordSchema } from "../src/shared/contracts";
import { RunRecord, TaskContract } from "../src/shared/types";
import { ApprovalRequiredError, LocalTaskExecutor, ToolRuntime } from "../src/task-runtime";
import { createToolRegistry, GitHubApiRequestOutput, RuntimeVerifyLocalAppInput, RuntimeVerifyLocalAppOutput, ToolRegistry } from "../src/tools";
import { TraceStore } from "../src/trace";
import { CommandVerifier } from "../src/verifiers";
import { WorkspaceManager } from "../src/workspace";
import { createTestBaseDir } from "../test-helpers/coordinator-fixtures";
import { createGatewayFixture } from "./model-runtime-fixture";

function sha256Fixture(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

test("service exposes registered tools, skills, and agent profiles", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false
  });

  try {
    const tools = service.listTools();
    const skills = await service.listSkills();
    const profiles = service.listAgentProfiles();
    const workflowTemplates = await service.listWorkflowTemplates();
    const capabilities = await service.syncCapabilityInventory();

    assert.ok(tools.some((tool) => tool.id === "web.search"));
    assert.ok(tools.some((tool) => tool.id === "repo.write-text"));
    assert.ok(tools.some((tool) => tool.id === "browser.capture-page" && tool.actionType === "browser-read"));
    assert.ok(tools.some((tool) => tool.id === "data.template" && tool.actionType === "data-transform"));
    assert.ok(tools.some((tool) => tool.id === "flow.branch" && tool.actionType === "workflow-control"));
    assert.ok(tools.some((tool) => tool.id === "notify.dashboard" && tool.requiredAllowlist.includes("notify:dashboard")));
    assert.ok(tools.some((tool) => tool.id === "knowledge.search" && tool.actionType === "knowledge-read"));
    assert.ok(tools.some((tool) => tool.id === "knowledge.ingest" && tool.requiredAllowlist.includes("knowledge:write")));
    assert.ok(tools.some((tool) => tool.id === "knowledge.snapshot" && tool.actionType === "knowledge-read"));
    assert.ok(tools.some((tool) => tool.id === "market.metric-record" && tool.requiredAllowlist.includes("market:write")));
    const repoWriteTool = tools.find((tool) => tool.id === "repo.write-text");
    assert.deepEqual(repoWriteTool?.runtimeIsolation, {
      boundary: "workspace",
      networkEgress: "none",
      filesystem: "repo-write",
      secrets: "none",
      subprocess: "none"
    });
    const repoCheckTool = tools.find((tool) => tool.id === "repo.run-check");
    assert.equal(repoCheckTool?.runtimeIsolation.boundary, "workspace");
    assert.equal(repoCheckTool?.runtimeIsolation.filesystem, "repo-read");
    assert.equal(repoCheckTool?.runtimeIsolation.subprocess, "bounded-host-command");
    const browserTool = tools.find((tool) => tool.id === "browser.capture-page");
    assert.equal(browserTool?.runtimeIsolation.boundary, "network");
    assert.equal(browserTool?.runtimeIsolation.networkEgress, "operator-configured");
    assert.ok(browserTool?.runtimeIsolation.notes?.some((note) => /operator-provided target URLs/.test(note)));
    const githubWriteTool = tools.find((tool) => tool.id === "github.api-request");
    assert.equal(githubWriteTool?.runtimeIsolation.boundary, "external-service");
    assert.equal(githubWriteTool?.runtimeIsolation.networkEgress, "connector-api");
    assert.equal(githubWriteTool?.runtimeIsolation.secrets, "oauth-token");
    assert.ok(skills.some((skill) => skill.id === "repo-grounded-research"));
    assert.ok(skills.some((skill) => skill.id === "repo-editing"));
    assert.ok(skills.some((skill) => skill.id === "repo-map"));
    assert.ok(skills.some((skill) => skill.id === "test-triage"));
    assert.ok(skills.some((skill) => skill.id === "dashboard-qa"));
    assert.ok(skills.some((skill) => skill.id === "ux-usability-audit"));
    assert.ok(skills.some((skill) => skill.id === "runtime-verification"));
    assert.ok(skills.some((skill) => skill.id === "provider-eval"));
    assert.ok(skills.some((skill) => skill.id === "automation-authoring"));
    assert.ok(skills.some((skill) => skill.id === "coordinator-automation-ops"));
    assert.ok(profiles.some((profile) => profile.id === "profile_builtin_coordinator" && profile.role === "coordinator"));
    const codingPlannerProfile = profiles.find((profile) => profile.id === "profile_coding_implementation_planner");
    assert.ok(codingPlannerProfile);
    assert.ok((codingPlannerProfile.toolAllowlist ?? []).includes("model:generate"));
    assert.ok(codingPlannerProfile.skillIds.includes("repo-map"));
    const codingImplementerProfile = profiles.find((profile) => profile.id === "profile_coding_implementation_implementer");
    assert.ok(codingImplementerProfile?.skillIds.includes("repo-editing"));
    const workflowAutomationProfile = profiles.find((profile) => profile.id === "profile_builtin_workflow_automation");
    assert.ok(workflowAutomationProfile);
    assert.ok(workflowAutomationProfile?.skillIds.includes("automation-authoring"));
    const workflowAutomationToolAllowlist = workflowAutomationProfile.toolAllowlist ?? [];
    assert.ok(workflowAutomationToolAllowlist.includes("agent:coordinator-handoff"));
    assert.ok(workflowAutomationToolAllowlist.includes("notify:dashboard"));
    const browserQaProfile = profiles.find((profile) => profile.id === "profile_builtin_browser_qa");
    assert.ok(browserQaProfile?.skillIds.includes("dashboard-qa"));
    assert.ok(browserQaProfile?.skillIds.includes("runtime-verification"));
    assert.ok(browserQaProfile?.toolAllowlist?.includes("runtime:verify-local"));
    assert.ok(browserQaProfile?.toolAllowlist?.includes("verifier:command"));
    const uxAuditorProfile = profiles.find((profile) => profile.id === "profile_builtin_ux_auditor");
    assert.ok(uxAuditorProfile);
    const uxAuditorToolAllowlist = uxAuditorProfile.toolAllowlist ?? [];
    assert.ok(uxAuditorProfile.skillIds.includes("ux-usability-audit"));
    assert.ok(uxAuditorProfile.skillIds.includes("runtime-verification"));
    assert.ok(uxAuditorToolAllowlist.includes("runtime:verify-local"));
    assert.ok(uxAuditorToolAllowlist.includes("verifier:command"));
    assert.ok(uxAuditorToolAllowlist.includes("ux:app-map"));
    assert.ok(uxAuditorToolAllowlist.includes("ux:heuristic-eval"));
    const coordinatorProfile = profiles.find((profile) => profile.id === "profile_builtin_coordinator");
    assert.ok(coordinatorProfile);
    assert.ok(!coordinatorProfile.skillIds.includes("automation-authoring"));
    assert.ok(coordinatorProfile.skillIds.includes("coordinator-automation-ops"));
    const coordinatorToolAllowlist = coordinatorProfile.toolAllowlist ?? [];
    assert.ok(coordinatorToolAllowlist.includes("task-card:retry"));
    assert.ok(coordinatorToolAllowlist.includes("task-card:block"));
    assert.ok(coordinatorToolAllowlist.includes("task-card:escalate"));
    assert.ok(coordinatorToolAllowlist.includes("run:pause"));
    assert.ok(coordinatorToolAllowlist.includes("run:resume"));
    assert.ok(coordinatorToolAllowlist.includes("run:cancel"));
    assert.ok(coordinatorToolAllowlist.includes("run:model-recover"));
    assert.ok(coordinatorToolAllowlist.includes("workspace:git-plan"));
    assert.ok(coordinatorToolAllowlist.includes("workspace:git-commit"));
    assert.ok(!coordinatorProfile.allowedPolicyClasses.includes("repo-write-requires-approval"));
    const coordinatorApprovalPolicy = coordinatorProfile.metadata.approvalPolicy as {
      approvalAuthority?: string;
      humanRequiredFor?: string[];
      explicitUserGitAuthorization?: boolean;
    };
    assert.equal(coordinatorApprovalPolicy.approvalAuthority, "none");
    assert.ok(coordinatorApprovalPolicy.humanRequiredFor?.includes("repo-write patch bundles"));
    assert.equal(coordinatorApprovalPolicy.explicitUserGitAuthorization, true);
    assert.ok(Array.isArray(coordinatorProfile?.metadata.allowedSpecialistRoles));
    assert.ok((coordinatorProfile?.metadata.allowedSpecialistRoles as string[]).includes("coding-agent"));
    const providerSmokeVerifierProfile = profiles.find((profile) => profile.workflowTemplateId === "provider-smoke" && profile.role === "verifier");
    assert.ok(providerSmokeVerifierProfile);
    assert.ok(!providerSmokeVerifierProfile.skillIds.includes("provider-eval"));
    assert.ok(!providerSmokeVerifierProfile.skillIds.includes("test-triage"));
    const researchReviewerProfile = profiles.find((profile) => profile.workflowTemplateId === "research-memo" && profile.role === "reviewer");
    assert.ok(researchReviewerProfile);
    assert.ok(!researchReviewerProfile.skillIds.includes("test-triage"));
    const selfDevelopmentVerifierProfile = profiles.find((profile) => profile.workflowTemplateId === "self-development" && profile.role === "verifier");
    assert.ok(selfDevelopmentVerifierProfile);
    assert.ok(!selfDevelopmentVerifierProfile.skillIds.includes("repo-editing"));
    assert.ok(
      profiles.some(
        (profile) =>
          profile.id === "profile_research_memo_researcher" &&
          profile.workflowTemplateId === "research-memo" &&
          profile.status === "active"
      )
    );
    assert.ok(
      profiles.some(
        (profile) =>
          profile.role === "reviewer" &&
          profile.workflowTemplateId === "coding-implementation" &&
          profile.allowedPolicyClasses.includes("repo-write-requires-approval")
      )
    );
    assert.ok(
      profiles.some(
        (profile) =>
          profile.role === "implementer" &&
          profile.workflowTemplateId === "self-development" &&
          profile.allowedPolicyClasses.includes("self-extension-requires-approval")
      )
    );
    const toolsById = new Map(tools.map((tool) => [tool.id, tool]));
    const skillsById = new Map(skills.map((skill) => [skill.id, skill]));
    const workflowTemplatesById = new Map(workflowTemplates.map((template) => [template.id, template]));
    const skillToolMismatches = profiles.flatMap((profile) => {
      const effectiveToolAllowlist = new Set([
        ...(profile.toolAllowlist ?? []),
        ...(profile.workflowTemplateId ? workflowTemplatesById.get(profile.workflowTemplateId)?.allowedTools ?? [] : [])
      ]);
      return profile.skillIds.flatMap((skillId) => {
        const skill = skillsById.get(skillId);
        if (!skill) {
          return [{ profileId: profile.id, skillId, missingToolTokens: ["unknown-skill"] }];
        }
        const requiredToolTokens = Array.from(new Set(skill.tools.flatMap((toolId) => toolsById.get(toolId)?.requiredAllowlist ?? []))).sort();
        const missingToolTokens = requiredToolTokens.filter((token) => !effectiveToolAllowlist.has(token));
        return missingToolTokens.length ? [{ profileId: profile.id, skillId, missingToolTokens }] : [];
      });
    });
    assert.deepEqual(skillToolMismatches, []);
    agentProfileRecordSchema.array().parse(profiles);
    capabilityRecordSchema.array().parse(capabilities);
    assert.ok(capabilities.some((capability) => capability.id === "tool:repo.write-text" && capability.kind === "tool"));
    assert.ok(capabilities.some((capability) => capability.id === "tool:data.template" && capability.kind === "tool"));
    assert.ok(capabilities.some((capability) => capability.id === "tool:knowledge.search" && capability.kind === "tool"));
    assert.ok(capabilities.some((capability) => capability.id === "tool:market.metric-query" && capability.kind === "tool"));
    const githubRequestCapability = capabilities.find((capability) => capability.id === "tool:github.api-request");
    assert.ok(githubRequestCapability);
    assert.equal(githubRequestCapability.requiresReview, true);
    assert.equal(githubRequestCapability.reviewStatus, "pending");
    assert.equal(githubRequestCapability.riskLevel, "high");
    assert.deepEqual(githubRequestCapability.requiredInputs, ["approvalPreview"]);
    assert.equal(githubRequestCapability.metadata.visibility, "advanced");
    assert.deepEqual(githubRequestCapability.metadata.safety, {
      genericConnectorRequest: true,
      requiresApprovalPreview: true,
      typedAlternative: "github.api-read or a typed GitHub operation"
    });
    assert.deepEqual(githubRequestCapability.metadata.runtimeIsolation, githubWriteTool?.runtimeIsolation);
    assert.equal(githubRequestCapability.isolationBoundary, "external-service");
    assert.ok(
      capabilities.some(
        (capability) =>
          capability.id === "workflow-template:self-development" &&
          capability.policyClasses.includes("self-extension-requires-approval")
      )
    );
    const browserQaCapability = capabilities.find((capability) => capability.id === "generated-capability:browser-qa-toolkit");
    assert.ok(browserQaCapability);
    const browserQaDiagnostics = browserQaCapability.metadata.diagnostics as {
      requiredToolTokens?: string[];
      requiredModelCapabilities?: string[];
      profileDiagnostics?: Array<{ profileId?: string; missingToolTokens?: string[]; missingModelCapabilities?: string[]; modelStatus?: string }>;
    };
    assert.ok(browserQaDiagnostics.requiredToolTokens?.includes("browser:network"));
    assert.ok(browserQaDiagnostics.requiredToolTokens?.includes("vision:analyze"));
    assert.ok(browserQaDiagnostics.requiredModelCapabilities?.includes("vision"));
    assert.ok(browserQaDiagnostics.profileDiagnostics?.some((diagnostic) => diagnostic.profileId === "profile_builtin_browser_qa" && diagnostic.modelStatus === "unselected"));
    const uxUsabilityCapability = capabilities.find((capability) => capability.id === "generated-capability:ux-usability-toolkit");
    assert.ok(uxUsabilityCapability);
    assert.ok(uxUsabilityCapability.toolAllowlist.includes("ux:app-map"));
    assert.ok(uxUsabilityCapability.toolAllowlist.includes("ux:screenshot-policy"));
    assert.ok(uxUsabilityCapability.profileIds.includes("profile_builtin_ux_auditor"));
    const codeQaCapability = capabilities.find((capability) => capability.id === "generated-capability:code-security-qa-toolkit");
    assert.ok(codeQaCapability);
    const codeQaDiagnostics = codeQaCapability.metadata.diagnostics as {
      requiredToolTokens?: string[];
      recommendedModelCapabilities?: string[];
      commandEvidencePrerequisites?: Array<{ id?: string; evidenceArtifact?: string }>;
      profileDiagnostics?: Array<{ role?: string; missingToolTokens?: string[]; modelStatus?: string }>;
    };
    assert.ok(codeQaDiagnostics.requiredToolTokens?.includes("repo:check"));
    assert.ok(codeQaDiagnostics.requiredToolTokens?.includes("verifier:command"));
    assert.ok(codeQaDiagnostics.recommendedModelCapabilities?.includes("structured-output"));
    assert.ok(codeQaDiagnostics.commandEvidencePrerequisites?.some((item) => item.id === "dependency-audit" && item.evidenceArtifact === "security/evidence/dependency-audit.json"));
    assert.ok(codeQaDiagnostics.profileDiagnostics?.some((diagnostic) => diagnostic.role === "static-analysis-qa" && diagnostic.missingToolTokens?.length === 0));
    const planningInterviewCapability = capabilities.find((capability) => capability.id === "generated-capability:coordinator-planning-interview");
    assert.ok(planningInterviewCapability);
    assert.ok(planningInterviewCapability.toolAllowlist.includes("planning:interview"));
    assert.ok(planningInterviewCapability.profileIds.includes("profile_builtin_coordinator"));
    const gcControlCapability = capabilities.find((capability) => capability.id === "generated-capability:coordinator-gc-control");
    assert.ok(gcControlCapability);
    assert.ok(gcControlCapability.toolAllowlist.includes("task-card:retry"));
    assert.ok(gcControlCapability.toolAllowlist.includes("run:pause"));
    assert.ok(gcControlCapability.toolAllowlist.includes("workspace:git-plan"));
    assert.ok(gcControlCapability.profileIds.includes("profile_builtin_coordinator"));
    assert.ok(!gcControlCapability.policyClasses.includes("repo-write-requires-approval"));
    assert.equal((gcControlCapability.metadata as { approvalAuthority?: string }).approvalAuthority, "none");
    assert.ok(capabilities.some((capability) => capability.id === "skill:repo-editing" && capability.source === "skill-manifest"));
    assert.ok(capabilities.some((capability) => capability.id === "skill:dashboard-qa" && capability.profileIds.includes("profile_builtin_browser_qa")));
    assert.ok(capabilities.some((capability) => capability.id === "skill:ux-usability-audit" && capability.profileIds.includes("profile_builtin_ux_auditor")));
    assert.ok(capabilities.some((capability) => capability.id === "skill:runtime-verification" && capability.profileIds.includes("profile_builtin_browser_qa")));
    assert.ok(capabilities.some((capability) => capability.id === "skill:runtime-verification" && capability.profileIds.includes("profile_builtin_ux_auditor")));
    assert.ok(capabilities.some((capability) => capability.id === "skill:automation-authoring" && capability.profileIds.includes("profile_builtin_workflow_automation")));
    assert.ok(capabilities.some((capability) => capability.id === "skill:coordinator-automation-ops" && capability.profileIds.includes("profile_builtin_coordinator")));
    const dashboardQaSkillCapability = capabilities.find((capability) => capability.id === "skill:dashboard-qa");
    const dashboardQaSkillDiagnostics = dashboardQaSkillCapability?.metadata.compatibilityDiagnostics as
      | { compatibleProfileIds?: string[]; profileDiagnostics?: Array<{ profileId?: string; missingToolTokens?: string[]; status?: string }> }
      | undefined;
    assert.ok(dashboardQaSkillDiagnostics?.compatibleProfileIds?.includes("profile_builtin_browser_qa"));
    assert.ok(dashboardQaSkillDiagnostics?.profileDiagnostics?.some((diagnostic) => diagnostic.profileId === "profile_builtin_browser_qa" && diagnostic.status === "compatible"));
    const repoWriteCapability = await service.getCapability("tool:repo.write-text");
    assert.ok(repoWriteCapability.policyClasses.includes("repo-write-requires-approval"));
    assert.equal(repoWriteCapability.requiresReview, false);
    assert.equal(repoWriteCapability.reviewStatus, "not-required");
    assert.equal(repoWriteCapability.riskLevel, "high");
    assert.equal(repoWriteCapability.isolationBoundary, "workspace");
    assert.deepEqual(repoWriteCapability.metadata.runtimeIsolation, repoWriteTool?.runtimeIsolation);
    assert.ok(repoWriteCapability.profileIds.some((profileId) => profileId.includes("reviewer") || profileId.includes("implementer")));
    const repoEditingCapability = await service.getCapability("skill:repo-editing");
    assert.equal(repoEditingCapability.owner, "system");
    assert.equal(repoEditingCapability.riskLevel, "high");
    assert.deepEqual(repoEditingCapability.requiredInputs, ["goal", "repoPath", "verifierCommand"]);
    assert.ok(repoEditingCapability.policyClasses.includes("repo-write-requires-approval"));
    assert.ok(Array.isArray(repoEditingCapability.metadata.operatingRules));
    assert.ok(Array.isArray(repoEditingCapability.metadata.failureModes));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("repo write tool approval is bound to approved path and content hash", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  const workspacePath = path.join(baseDir, ".agent-harness", "runs", "run_tool_approval");
  const beforeContent = "# Before\n";
  const approvedContent = "# Approved\n";
  await fs.writeFile(path.join(repoPath, "README.md"), beforeContent, "utf8");

  const run = createGatewayFixture(baseDir, "codex", "test-model").run;
  run.id = "run_tool_approval";
  run.workflowTemplateId = "coding-implementation";
  run.repoPath = repoPath;
  run.workspacePath = workspacePath;
  const task: TaskContract = {
    id: "task_tool_approval",
    runId: run.id,
    role: "implementer",
    objective: "Exercise contextual repo write approval.",
    inputs: {},
    expectedOutputs: [],
    toolAllowlist: ["repo:write"],
    budget: {},
    verifier: {},
    stopConditions: [],
    escalationRules: [],
    status: "running",
    createdAt: run.createdAt,
    updatedAt: run.updatedAt
  };
  const workspace = new WorkspaceManager();
  await workspace.initializeWorkspace(run);
  const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "harness.db"));
  database.createRun(run);
  database.createTask(task);
  const trace = new TraceStore(database);
  const toolRuntime = new ToolRuntime(
    run,
    task,
    new PolicyEngine(),
    workspace,
    trace,
    new CommandVerifier(),
    createToolRegistry(),
    (request) => {
      if (request.actionType !== "repo-write" || request.tool !== "repo.write-text" || request.target !== "README.md") {
        return false;
      }
      const input = request.input as { content?: string } | undefined;
      return (
        sha256Fixture(input?.content ?? "") === sha256Fixture(approvedContent) &&
        sha256Fixture(beforeContent) === sha256Fixture(readFileSync(path.join(repoPath, "README.md"), "utf8"))
      );
    }
  );

  try {
    await assert.rejects(() => toolRuntime.writeRepoText("OTHER.md", approvedContent));
    await assert.rejects(() => toolRuntime.writeRepoText("README.md", "# Different\n"));
    await assert.doesNotReject(() => toolRuntime.writeRepoText("README.md", approvedContent));
    assert.equal(await fs.readFile(path.join(repoPath, "README.md"), "utf8"), approvedContent);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("registered runtime tools require every declared allowlist token", async () => {
  const baseDir = await createTestBaseDir();
  const run = createGatewayFixture(baseDir, "codex", "test-model").run;
  run.id = "run_tool_allowlist_all_required";
  run.workflowTemplateId = "coding-implementation";
  run.workspacePath = path.join(baseDir, ".agent-harness", "runs", run.id);
  const workspace = new WorkspaceManager();
  await workspace.initializeWorkspace(run);
  const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "harness.db"));
  database.createRun(run);
  const trace = new TraceStore(database);

  try {
    const cases = [
      { tokens: ["repo:check"], missingToken: "verifier:command" },
      { tokens: ["verifier:command"], missingToken: "repo:check" }
    ];
    for (const [index, testCase] of cases.entries()) {
      const task: TaskContract = {
        id: `task_tool_allowlist_all_required_${index}`,
        runId: run.id,
        role: "verifier",
        objective: "Exercise conjunctive runtime tool allowlist enforcement.",
        inputs: {},
        expectedOutputs: [],
        toolAllowlist: testCase.tokens,
        budget: {},
        verifier: {},
        stopConditions: [],
        escalationRules: [],
        status: "running",
        createdAt: run.createdAt,
        updatedAt: run.updatedAt
      };
      database.createTask(task);
      const toolRuntime = new ToolRuntime(
        run,
        task,
        new PolicyEngine(),
        workspace,
        trace,
        new CommandVerifier(),
        createToolRegistry(),
        () => true
      );

      await assert.rejects(
        () => toolRuntime.runVerifierCommand(["node", "-e", "throw new Error('allowlist gate did not run')"]),
        new RegExp(`cannot use repo:check, verifier:command[\\s\\S]*Missing: ${testCase.missingToken}`)
      );
      assert.deepEqual(toolRuntime.getToolUses(), []);
    }
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("runtime direct workspace helpers keep explicit single-token alternatives", async () => {
  const baseDir = await createTestBaseDir();
  const run = createGatewayFixture(baseDir, "codex", "test-model").run;
  run.id = "run_workspace_allowlist_alternatives";
  run.workspacePath = path.join(baseDir, ".agent-harness", "runs", run.id);
  const workspace = new WorkspaceManager();
  await workspace.initializeWorkspace(run);
  await workspace.writeArtifact(run, "notes/source.txt", "search readable");
  const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "harness.db"));
  database.createRun(run);
  const task: TaskContract = {
    id: "task_workspace_allowlist_alternatives",
    runId: run.id,
    role: "researcher",
    objective: "Exercise explicit workspace read alternatives.",
    inputs: {},
    expectedOutputs: [],
    toolAllowlist: ["search:read"],
    budget: {},
    verifier: {},
    stopConditions: [],
    escalationRules: [],
    status: "running",
    createdAt: run.createdAt,
    updatedAt: run.updatedAt
  };
  database.createTask(task);
  const toolRuntime = new ToolRuntime(
    run,
    task,
    new PolicyEngine(),
    workspace,
    new TraceStore(database),
    new CommandVerifier(),
    createToolRegistry(),
    () => true
  );

  try {
    assert.equal(await toolRuntime.readWorkspaceArtifact("notes/source.txt"), "search readable");
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("registered runtime verifier records structured result summary in tool evidence", async () => {
  const baseDir = await createTestBaseDir();
  const run = createGatewayFixture(baseDir, "codex", "test-model").run;
  run.id = "run_runtime_verifier_summary";
  run.repoPath = path.join(baseDir, "repo");
  run.workspacePath = path.join(baseDir, ".agent-harness", "runs", run.id);
  await fs.mkdir(run.repoPath, { recursive: true });
  const workspace = new WorkspaceManager();
  await workspace.initializeWorkspace(run);
  const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "harness.db"));
  database.createRun(run);
  const task: TaskContract = {
    id: "task_runtime_verifier_summary",
    runId: run.id,
    role: "runtime-verifier",
    objective: "Exercise runtime verifier summary evidence.",
    inputs: {},
    expectedOutputs: [],
    toolAllowlist: ["runtime:verify-local", "verifier:command", "filesystem:workspace-write"],
    budget: {},
    verifier: {},
    stopConditions: [],
    escalationRules: [],
    status: "running",
    createdAt: run.createdAt,
    updatedAt: run.updatedAt
  };
  database.createTask(task);
  const trace = new TraceStore(database);
  const toolRuntime = new ToolRuntime(
    run,
    task,
    new PolicyEngine(),
    workspace,
    trace,
    new CommandVerifier(),
    createToolRegistry(),
    () => true
  );
  const runtime = toolRuntime as unknown as {
    runRegisteredTool<Input, Output>(toolId: string, input: Input): Promise<Output>;
  };

  try {
    const input: RuntimeVerifyLocalAppInput = {
      healthProbes: [
        {
          label: "external health",
          url: "https://example.com/health"
        }
      ]
    };
    const result = await runtime.runRegisteredTool<RuntimeVerifyLocalAppInput, RuntimeVerifyLocalAppOutput>(
      "runtime.verify-local-app",
      input
    );

    assert.equal(result.status, "blocked");
    assert.match(result.summary, /Runtime verification blocked/);
    const toolUse = toolRuntime.getToolUses().find((record) => record.tool === "runtime.verify-local-app");
    assert.ok(toolUse);
    assert.equal(toolUse.status, "completed");
    assert.equal(toolUse.detail, result.summary);
    const completedTrace = trace.list(run.id).find((event) => event.type === "tool.completed" && event.payload.tool === "runtime.verify-local-app");
    assert.ok(completedTrace);
    assert.equal(completedTrace.payload.detail, result.summary);
    assert.equal(completedTrace.payload.resultStatus, "blocked");
    assert.match(await workspace.readArtifact(run, "runtime/verification.json"), /runtime\.verification\.v1/);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("generic OAuth write preview validates before external-write approval", async () => {
  const baseDir = await createTestBaseDir();
  const run = createGatewayFixture(baseDir, "codex", "test-model").run;
  run.id = "run_oauth_write_preapproval_validation";
  run.repoPath = path.join(baseDir, "repo");
  run.workspacePath = path.join(baseDir, ".agent-harness", "runs", run.id);
  await fs.mkdir(run.repoPath, { recursive: true });
  const task: TaskContract = {
    id: "task_oauth_write_preapproval_validation",
    runId: run.id,
    role: "connector-agent",
    objective: "Exercise generic OAuth write validation.",
    inputs: {},
    expectedOutputs: [],
    toolAllowlist: ["github:request", "external-write"],
    budget: {},
    verifier: {},
    stopConditions: [],
    escalationRules: [],
    status: "running",
    createdAt: run.createdAt,
    updatedAt: run.updatedAt
  };
  const workspace = new WorkspaceManager();
  await workspace.initializeWorkspace(run);
  const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "harness.db"));
  database.createRun(run);
  database.createTask(task);
  let tokenLookups = 0;
  const toolRuntime = new ToolRuntime(
    run,
    task,
    new PolicyEngine(),
    workspace,
    new TraceStore(database),
    new CommandVerifier(),
    createToolRegistry(),
    () => false,
    {
      async getAccessToken() {
        tokenLookups += 1;
        return "gho_test";
      }
    }
  );
  const runtime = toolRuntime as unknown as {
    runRegisteredTool<Input, Output>(toolId: string, input: Input): Promise<Output>;
  };
  const missingPreviewInput = {
    method: "POST" as const,
    path: "/repos/example/repo/issues"
  };

  try {
    const missingPreviewError = await runtime.runRegisteredTool<typeof missingPreviewInput, GitHubApiRequestOutput>(
      "github.api-request",
      missingPreviewInput
    ).then(
      () => undefined,
      (error: unknown) => error
    );
    assert.ok(missingPreviewError instanceof Error);
    assert.equal(missingPreviewError instanceof ApprovalRequiredError, false);
    assert.match(missingPreviewError.message, /requires approvalPreview/);
    assert.deepEqual(toolRuntime.getToolUses(), []);

    const validPreviewInput = {
      method: "POST" as const,
      path: "/repos/example/repo/issues",
      approvalPreview: {
        connectorId: "github",
        method: "POST" as const,
        path: "/repos/example/repo/issues",
        summary: "Create a GitHub issue in example/repo."
      }
    };
    const approvalError = await runtime.runRegisteredTool<typeof validPreviewInput, GitHubApiRequestOutput>(
      "github.api-request",
      validPreviewInput
    ).then(
      () => undefined,
      (error: unknown) => error
    );
    assert.ok(approvalError instanceof ApprovalRequiredError);
    assert.equal((approvalError.request.input as typeof validPreviewInput).approvalPreview.summary, "Create a GitHub issue in example/repo.");
    assert.equal(tokenLookups, 0);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("runtime isolation blocks connector tools without connector-specific allowlist tokens", async () => {
  const baseDir = await createTestBaseDir();
  const run = createGatewayFixture(baseDir, "codex", "test-model").run;
  run.id = "run_connector_runtime_isolation_gate";
  run.workspacePath = path.join(baseDir, ".agent-harness", "runs", run.id);
  const task: TaskContract = {
    id: "task_connector_runtime_isolation_gate",
    runId: run.id,
    role: "connector-agent",
    objective: "Exercise connector runtime isolation enforcement.",
    inputs: {},
    expectedOutputs: [],
    toolAllowlist: ["external-write", "filesystem:workspace-write"],
    budget: {},
    verifier: {},
    stopConditions: [],
    escalationRules: [],
    status: "running",
    createdAt: run.createdAt,
    updatedAt: run.updatedAt
  };
  const registry = new ToolRegistry();
  let handlerCalled = false;
  registry.register<Record<string, never>, { ok: boolean }>({
    id: "bad.connector-write",
    actionType: "external-write",
    requiredAllowlist: ["external-write", "filesystem:workspace-write"],
    description: "Intentionally invalid connector write tool.",
    runtimeIsolation: {
      boundary: "external-service",
      networkEgress: "connector-api",
      filesystem: "none",
      secrets: "oauth-token",
      subprocess: "none"
    },
    target: () => "bad-connector",
    handler: async () => {
      handlerCalled = true;
      return { ok: true };
    }
  });
  const workspace = new WorkspaceManager();
  await workspace.initializeWorkspace(run);
  const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "harness.db"));
  database.createRun(run);
  database.createTask(task);
  const toolRuntime = new ToolRuntime(
    run,
    task,
    new PolicyEngine(),
    workspace,
    new TraceStore(database),
    new CommandVerifier(),
    registry,
    () => true
  );
  const runtime = toolRuntime as unknown as {
    runRegisteredTool<Input, Output>(toolId: string, input: Input): Promise<Output>;
  };

  try {
    await assert.rejects(
      () => runtime.runRegisteredTool<Record<string, never>, { ok: boolean }>("bad.connector-write", {}),
      /declares connector-api runtime isolation[\s\S]*connector-specific allowlist token/
    );
    assert.equal(handlerCalled, false);
    assert.deepEqual(toolRuntime.getToolUses(), []);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("runtime isolation blocks network egress tools without network boundary tokens", async () => {
  const baseDir = await createTestBaseDir();
  const run = createGatewayFixture(baseDir, "codex", "test-model").run;
  run.id = "run_network_runtime_isolation_gate";
  run.workspacePath = path.join(baseDir, ".agent-harness", "runs", run.id);
  const task: TaskContract = {
    id: "task_network_runtime_isolation_gate",
    runId: run.id,
    role: "browser-agent",
    objective: "Exercise network runtime isolation enforcement.",
    inputs: {},
    expectedOutputs: [],
    toolAllowlist: ["search:read"],
    budget: {},
    verifier: {},
    stopConditions: [],
    escalationRules: [],
    status: "running",
    createdAt: run.createdAt,
    updatedAt: run.updatedAt
  };
  const registry = new ToolRegistry();
  let handlerCalled = false;
  registry.register<Record<string, never>, { ok: boolean }>({
    id: "bad.network-read",
    actionType: "browser-read",
    requiredAllowlist: ["search:read"],
    description: "Intentionally invalid operator-network read tool.",
    runtimeIsolation: {
      boundary: "network",
      networkEgress: "operator-configured",
      filesystem: "none",
      secrets: "none",
      subprocess: "none"
    },
    target: () => "https://example.test",
    handler: async () => {
      handlerCalled = true;
      return { ok: true };
    }
  });
  const workspace = new WorkspaceManager();
  await workspace.initializeWorkspace(run);
  const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "harness.db"));
  database.createRun(run);
  database.createTask(task);
  const toolRuntime = new ToolRuntime(
    run,
    task,
    new PolicyEngine(),
    workspace,
    new TraceStore(database),
    new CommandVerifier(),
    registry,
    () => true
  );
  const runtime = toolRuntime as unknown as {
    runRegisteredTool<Input, Output>(toolId: string, input: Input): Promise<Output>;
  };

  try {
    await assert.rejects(
      () => runtime.runRegisteredTool<Record<string, never>, { ok: boolean }>("bad.network-read", {}),
      /declares operator-configured runtime isolation[\s\S]*network boundary allowlist token/
    );
    assert.equal(handlerCalled, false);
    assert.deepEqual(toolRuntime.getToolUses(), []);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("approval-required tool blocks create pending approvals instead of silent retries", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false
  });
  const policy = new PolicyEngine();
  const dependencies = (service as unknown as {
    dependencies: {
      stageExecutor: {
        execute: (job: unknown, run: RunRecord) => Promise<never>;
      };
    };
  }).dependencies;

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-coding",
      goal: "Apply a repo edit that needs approval.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    dependencies.stageExecutor = {
      async execute(_job, run) {
        throw new ApprovalRequiredError(
          "Repository write requires human approval.",
          {
            actionType: "repo-write",
            tool: "repo.write-text",
            target: "README.md",
            input: {
              path: "README.md",
              content: "# Approved\n"
            }
          },
          policy.evaluate("repo-write"),
          "task_needs_approval",
          "implementer"
        );
      }
    };

    assert.equal(await service.runWorkerCycle(created.run.id, 1), 1);
    const blocked = service.getRun(created.run.id);
    assert.equal(blocked.run.status, "waiting_for_approval");
    assert.equal(blocked.approvals.length, 1);
    assert.equal(blocked.approvals[0].actionType, "repo-write");
    assert.equal(blocked.jobs.some((job) => job.status === "blocked" && job.blockReason === "approval-required"), true);
    assert.equal((blocked.approvals[0].evidence as Record<string, unknown>).target, "README.md");

    const queue = await service.getApprovalQueue();
    assert.equal(queue.pendingCount, 1);
    assert.equal(queue.pending[0].approval.id, blocked.approvals[0].id);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("runtime profile policy classes block disallowed high-risk tool actions", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  const workspacePath = path.join(baseDir, ".agent-harness", "runs", "run_profile_policy_gate");
  const beforeContent = "# Before\n";
  await fs.writeFile(path.join(repoPath, "README.md"), beforeContent, "utf8");

  const run = createGatewayFixture(baseDir, "codex", "test-model").run;
  run.id = "run_profile_policy_gate";
  run.workflowTemplateId = "coding-implementation";
  run.repoPath = repoPath;
  run.workspacePath = workspacePath;
  const task: TaskContract = {
    id: "task_profile_policy_gate",
    runId: run.id,
    role: "implementer",
    objective: "Exercise runtime profile policy enforcement.",
    inputs: {
      agentProfile: {
        role: "implementer",
        toolAllowlist: ["repo:write"],
        allowedPolicyClasses: ["read-only", "write-to-workspace"]
      }
    },
    expectedOutputs: [],
    toolAllowlist: ["repo:write"],
    budget: {},
    verifier: {},
    stopConditions: [],
    escalationRules: [],
    status: "running",
    createdAt: run.createdAt,
    updatedAt: run.updatedAt
  };
  const workspace = new WorkspaceManager();
  await workspace.initializeWorkspace(run);
  const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "harness.db"));
  database.createRun(run);
  database.createTask(task);
  const trace = new TraceStore(database);
  const toolRuntime = new ToolRuntime(
    run,
    task,
    new PolicyEngine(),
    workspace,
    trace,
    new CommandVerifier(),
    createToolRegistry(),
    () => true
  );

  try {
    await assert.rejects(
      () => toolRuntime.writeRepoText("README.md", "# Approved\n"),
      /active profile does not allow policy class repo-write-requires-approval/
    );
    assert.equal(await fs.readFile(path.join(repoPath, "README.md"), "utf8"), beforeContent);
    const denied = trace.list(run.id).find((event) => event.type === "policy.denied");
    assert.ok(denied);
    assert.equal(denied.payload.actionClass, "repo-write-requires-approval");
    assert.deepEqual((denied.payload.profile as { allowedPolicyClasses: string[] }).allowedPolicyClasses, [
      "read-only",
      "write-to-workspace"
    ]);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("runtime profile tool allowlist bounds task tool tokens and records failure", async () => {
  const baseDir = await createTestBaseDir();
  const run = createGatewayFixture(baseDir, "codex", "test-model").run;
  run.id = "run_profile_tool_gate";
  run.workflowTemplateId = "coding-implementation";
  run.workspacePath = path.join(baseDir, ".agent-harness", "runs", run.id);
  const task: TaskContract = {
    id: "task_profile_tool_gate",
    runId: run.id,
    role: "implementer",
    objective: "Exercise runtime profile tool token enforcement.",
    inputs: {
      agentProfile: {
        role: "implementer",
        toolAllowlist: ["model:generate"],
        allowedPolicyClasses: ["read-only", "write-to-workspace"]
      }
    },
    expectedOutputs: [],
    toolAllowlist: ["model:generate", "repo:write"],
    budget: {},
    verifier: {},
    stopConditions: [],
    escalationRules: [],
    status: "pending",
    createdAt: run.createdAt,
    updatedAt: run.updatedAt
  };
  const workspace = new WorkspaceManager();
  await workspace.initializeWorkspace(run);
  const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "harness.db"));
  database.createRun(run);
  database.createTask(task);
  const trace = new TraceStore(database);
  const executor = new LocalTaskExecutor(
    {
      async generate() {
        throw new Error("model gateway should not be called");
      }
    },
    new PolicyEngine(),
    workspace,
    trace,
    new CommandVerifier(),
    createToolRegistry(),
    () => false,
    (updatedTask) => database.updateTask(updatedTask)
  );

  try {
    await assert.rejects(
      () =>
        executor.execute(run, task, async () => ({
          status: "completed",
          summary: "should not run",
          artifacts: []
        })),
      /outside active profile allowlist: repo:write/
    );
    const persistedTask = database.listTasks(run.id)[0];
    assert.equal(persistedTask.status, "failed");
    const output = persistedTask.output as { summary?: string } | undefined;
    assert.match(output?.summary ?? "", /outside active profile allowlist: repo:write/);
    const denied = trace.list(run.id).find((event) => event.type === "policy.denied");
    assert.ok(denied);
    assert.deepEqual(denied.payload.disallowedTools, ["repo:write"]);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
