import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { SkillRegistry } from "../src/skills";
import { createToolRegistry } from "../src/tools";

test("built-in skill manifests load and reference registered tools", async () => {
  const skills = await new SkillRegistry(path.resolve(process.cwd(), "src", "skills", "manifests")).list();
  const skillIds = new Set(skills.map((skill) => skill.id));
  const toolIds = new Set(createToolRegistry().list().map((tool) => tool.id));

  for (const expected of [
    "automation-authoring",
    "api-behavioral-probing",
    "attack-surface-map",
    "coordinator-automation-ops",
    "dashboard-qa",
    "finding-validation",
    "pentest-reporting",
    "provider-eval",
    "remediation-retest",
    "repo-editing",
    "repo-grounded-research",
    "repo-map",
    "runtime-verification",
    "security-test-planning",
    "test-triage",
    "ux-usability-audit"
  ]) {
    assert.ok(skillIds.has(expected), `missing skill manifest: ${expected}`);
  }

  for (const skill of skills) {
    assert.ok(skill.tools.length > 0, `skill ${skill.id} must declare at least one tool`);
    assert.ok((skill.operatingRules ?? []).length > 0, `skill ${skill.id} must declare operating rules`);
    for (const toolId of skill.tools) {
      assert.ok(toolIds.has(toolId), `skill ${skill.id} references unknown tool ${toolId}`);
    }
  }
});

test("direct model prompts opt into skill guidance separately from task profiles", async () => {
  const serviceSource = await fs.readFile(path.resolve(process.cwd(), "src/orchestrator/service.ts"), "utf8");

  assert.match(serviceSource, /buildDirectSkillSystemPrompt\(/);
  assert.match(serviceSource, /buildCoordinatorSkillSystemPrompt\(buildCoordinatorToolPlanningSystemPrompt\(\)\)/);
  assert.match(serviceSource, /buildCoordinatorSkillSystemPrompt\(buildCoordinatorActionPlanningSystemPrompt\(\)\)/);
  assert.match(serviceSource, /buildDirectSkillSystemPrompt\(\s*buildWorkflowAssistSystemPrompt\(\),\s*this\.dependencies\.database\.getAgentProfile\("profile_builtin_workflow_automation"\)\?\.skillIds/s);
  assert.match(serviceSource, /buildDirectSkillSystemPrompt\(buildWorkflowAgentToolLoopSystemPrompt\(\), profile\?\.skillIds \?\? \[\]\)/);
});

test("skill registry can import a validated manifest and refresh its cache", async () => {
  const skillDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-skills-"));
  const registry = new SkillRegistry(skillDir);
  const manifest = {
    id: "custom-review",
    version: "1.0.0",
    description: "Review a change for focused risks.",
    tools: ["repo.read-text"],
    promptProfile: "critic",
    artifacts: ["review/findings.md"],
    requiredInputs: ["goal"],
    operatingRules: ["Start from the changed files."],
    examples: [],
    failureModes: [],
    risk: {
      level: "low" as const,
      policyClasses: ["read-only" as const],
      externalSideEffects: false,
      requiresHumanReview: false
    },
    smoke: {
      description: "Preview against a sample diff."
    }
  };

  assert.deepEqual(await registry.list(), []);
  await registry.upsert(manifest);
  assert.deepEqual((await registry.list()).map((skill) => skill.id), ["custom-review"]);
  assert.equal((await registry.get("custom-review")).description, manifest.description);
  await assert.rejects(() => registry.upsert(manifest), /Skill already exists/);
});

test("server exposes skill schema validation and import routes", async () => {
  const routeSource = await fs.readFile(path.resolve(process.cwd(), "src/api/routes/skills.ts"), "utf8");

  assert.match(routeSource, new RegExp("GET /skills/schema"));
  assert.match(routeSource, new RegExp("POST /skills/validate"));
  assert.match(routeSource, new RegExp("POST /skills/import"));
});
