import assert from "node:assert/strict";
import test from "node:test";

import { LocalTaskExecutor, ModelRuntime } from "../src/task-runtime";
import { buildPromptEnvelope, skillPromptDirectiveFromManifest } from "../src/task-runtime/prompting";
import { PolicyEngine } from "../src/policy";
import { ModelGatewayRequest } from "../src/model-runtime";
import { RunRecord, SkillManifest, TaskContract } from "../src/shared/types";
import { createToolRegistry } from "../src/tools";

test("prompt envelope includes active skill guidance", () => {
  const skill = skillPromptDirectiveFromManifest({
    id: "repo-map",
    version: "1.0.0",
    description: "Build a compact repository map before planning.",
    tools: ["repo.list-files", "repo.read-text"],
    promptProfile: "force",
    artifacts: ["analysis/repo-map.md"],
    requiredInputs: ["goal", "repoPath"],
    operatingRules: ["Start with file discovery."],
    examples: ["Map relevant files before a coding plan."],
    failureModes: ["Repository is too large for a single compact map."]
  } satisfies SkillManifest);

  const prompt = buildPromptEnvelope({
    baseSystemPrompt: "Base task prompt.",
    promptProfile: "balanced",
    skills: [skill]
  });

  assert.match(prompt, /Active skill guidance:/);
  assert.match(prompt, /repo-map: Build a compact repository map before planning\./);
  assert.match(prompt, /Tools: repo\.list-files, repo\.read-text/);
  assert.match(prompt, /Artifacts: analysis\/repo-map\.md/);
  assert.match(prompt, /Operating rules: Start with file discovery\./);
});

test("model runtime sends active skill guidance to the gateway", async () => {
  let captured: ModelGatewayRequest | undefined;
  const run = {
    id: "run_skill_prompt",
    workerProvider: "codex",
    workerModel: "gpt-5.4-mini",
    repoPath: process.cwd()
  } as RunRecord;
  const task = {
    id: "task_skill_prompt",
    runId: run.id,
    role: "planner",
    inputs: {
      agentProfile: {
        role: "planner",
        skillIds: ["repo-map"],
        allowedPolicyClasses: ["read-only"]
      }
    },
    toolAllowlist: ["model:generate"],
    expectedOutputs: [],
    budget: {},
    verifier: {},
    stopConditions: [],
    escalationRules: []
  } as unknown as TaskContract;
  const trace = {
    record() {
      return undefined;
    }
  };
  const gateway = {
    async generate(request: ModelGatewayRequest) {
      captured = request;
      return {
        provider: "codex" as const,
        model: "gpt-5.4-mini",
        text: "{\"ok\":true}"
      };
    }
  };
  const model = new ModelRuntime(
    run,
    task,
    new PolicyEngine(),
    trace as never,
    gateway,
    true,
    undefined,
    [
      {
        id: "repo-map",
        description: "Build a compact repository map before planning.",
        tools: ["repo.list-files"],
        artifacts: ["analysis/repo-map.md"],
        requiredInputs: ["goal", "repoPath"],
        operatingRules: ["Start with file discovery."],
        examples: [],
        failureModes: []
      }
    ]
  );

  await model.generateJson<{ ok: boolean }>({
    promptKind: "unit-test",
    systemPrompt: "Base task prompt.",
    userPrompt: "Do the work.",
    promptProfile: "balanced"
  });

  assert.ok(captured);
  assert.match(captured.systemPrompt, /Active skill guidance:/);
  assert.match(captured.systemPrompt, /repo-map: Build a compact repository map before planning\./);
  assert.deepEqual(model.getModelCalls()[0]?.skillIds, ["repo-map"]);
});

test("local task output persists active skill ids", async () => {
  let updatedTask: TaskContract | undefined;
  const run = {
    id: "run_skill_output",
    workerProvider: "codex",
    workerModel: "gpt-5.4-mini",
    repoPath: process.cwd()
  } as RunRecord;
  const task = {
    id: "task_skill_output",
    runId: run.id,
    role: "planner",
    status: "pending",
    objective: "Build a repo map.",
    inputs: {
      agentProfile: {
        role: "planner",
        toolAllowlist: ["model:generate"],
        skillIds: ["repo-map"],
        allowedPolicyClasses: ["read-only"]
      }
    },
    toolAllowlist: ["model:generate"],
    expectedOutputs: [],
    budget: {},
    verifier: {},
    stopConditions: [],
    escalationRules: []
  } as unknown as TaskContract;
  const gateway = {
    async generate() {
      return {
        provider: "codex" as const,
        model: "gpt-5.4-mini",
        text: "{\"summary\":\"mapped\"}"
      };
    }
  };
  const trace = {
    record() {
      return undefined;
    }
  };
  const executor = new LocalTaskExecutor(
    gateway,
    new PolicyEngine(),
    {} as never,
    trace as never,
    {} as never,
    createToolRegistry(),
    () => false,
    (nextTask) => {
      updatedTask = nextTask;
    },
    true,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    async () => [
      {
        id: "repo-map",
        version: "1.0.0",
        description: "Build a compact repository map before planning.",
        tools: ["repo.list-files"],
        promptProfile: "force",
        artifacts: ["analysis/repo-map.md"],
        requiredInputs: ["goal", "repoPath"],
        operatingRules: ["Start with file discovery."],
        examples: [],
        failureModes: []
      }
    ]
  );

  await executor.execute(run, task, async ({ model }) => {
    await model.generateJson<{ summary: string }>({
      promptKind: "unit-test",
      systemPrompt: "Base task prompt.",
      userPrompt: "Do the work.",
      promptProfile: "balanced"
    });
    return {
      status: "completed",
      summary: "done",
      artifacts: [],
      findings: []
    };
  });

  assert.deepEqual(updatedTask?.output?.activeSkillIds, ["repo-map"]);
  assert.deepEqual(updatedTask?.output?.modelCalls[0]?.skillIds, ["repo-map"]);
});
