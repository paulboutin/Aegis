import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { ModelGateway, ModelGatewayRequest } from "../src/model-runtime";
import { createHarnessService } from "../src/orchestrator";

async function createTestBaseDir(): Promise<string> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-workflow-assist-"));
  await fs.mkdir(path.join(baseDir, "workflows"), { recursive: true });
  await fs.cp(path.resolve(process.cwd(), "src", "skills", "manifests"), path.join(baseDir, "src", "skills", "manifests"), { recursive: true });
  return baseDir;
}

test("workflow builder assist uses the model gateway and returns concrete Gmail nodes", async () => {
  const baseDir = await createTestBaseDir();
  const prompts: ModelGatewayRequest[] = [];
  const gateway: ModelGateway = {
    async generate(request) {
      prompts.push(request);
      return {
        provider: "codex",
        model: "test-model",
        text: JSON.stringify({
          draft: {
            name: "Gmail work intake",
            nodes: [
              {
                role: "trigger.schedule",
                label: "Schedule",
                config: { interval: "1 day", intervalMs: 3600000, runDays: "Mon,Tue,Wed,Thu,Fri,Sat,Sun" }
              },
              {
                role: "gmail.search-messages",
                label: "New Email Matching Search",
                config: { query: "subject:Agent work", maxResults: 10 }
              },
              {
                role: "gmail.read-message",
                label: "Read Gmail message",
                config: { gmailFormat: "full" }
              },
              {
                role: "email.parse-work-request",
                label: "Parse work request",
                config: {}
              },
              {
                role: "coordinator.queue-from-request",
                label: "Queue coordinator work",
                config: {}
              }
            ]
          },
          reply: "I drafted a Gmail work intake workflow and need the Gmail account.",
          questions: ["Which Gmail OAuth account should this use?"],
          notes: ["Connect Gmail before testing the trigger."],
          warnings: []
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
    const result = await service.assistWorkflowBuilder({
      prompt: "Build a workflow that reads Gmail for subject Agent work and queues coordinator work."
    });

    assert.equal(prompts.length, 1);
    assert.equal(prompts[0].promptKind, "workflow-builder-assist");
    assert.match(prompts[0].systemPrompt, /You are Workflow Assistant/);
    assert.match(prompts[0].systemPrompt, /Do not assume every operator message requests a draft change/);
    assert.match(prompts[0].systemPrompt, /return the draft unchanged/);
    assert.match(prompts[0].systemPrompt, /workflow chat supports multi-turn discussion/);
    assert.match(prompts[0].systemPrompt, /edit or configure one node/);
    assert.match(prompts[0].systemPrompt, /smallest useful workflow change/);
    assert.match(prompts[0].systemPrompt, /Do not create one node per sentence/);
    assert.match(prompts[0].systemPrompt, /canonical compact shape/);
    assert.match(prompts[0].systemPrompt, /Do not add gmail\.check-processed/);
    assert.match(prompts[0].systemPrompt, /Do not insert a triage agent between email\.parse-work-request and coordinator\.queue-from-request/);
    assert.match(prompts[0].systemPrompt, /Configure parser defaults, coordinator mappings, and queue skip behavior instead/);
    assert.match(prompts[0].systemPrompt, /Never map requestPath to bodyText/);
    assert.match(prompts[0].systemPrompt, /Preserve coordinator repo-write guardrails/);
    assert.match(prompts[0].systemPrompt, /exactSubject/);
    assert.match(prompts[0].systemPrompt, /draft creation is already non-sending/);
    assert.match(prompts[0].systemPrompt, /supports explicit connectors, including fan-out and fan-in/);
    assert.match(prompts[0].systemPrompt, /fan back into a cleanup node/);
    assert.match(prompts[0].systemPrompt, /config\.intervalMs/);
    assert.match(prompts[0].systemPrompt, /daily is 86400000/);
    assert.match(prompts[0].systemPrompt, /trigger run time/);
    assert.match(prompts[0].systemPrompt, /Do not claim a schedule will run at a specific local time/);
    assert.match(prompts[0].userPrompt, /visibleNodeBudget/);
    assert.match(prompts[0].userPrompt, /noChangeGuidance/);
    assert.match(prompts[0].userPrompt, /clarificationGuidance/);
    assert.match(prompts[0].userPrompt, /singleNodeEditGuidance/);
    assert.match(prompts[0].userPrompt, /graphShape/);
    assert.match(prompts[0].userPrompt, /explicit connector graph with fan-out and fan-in/);
    assert.match(prompts[0].userPrompt, /collapseIntoAgentOrConfig/);
    assert.match(prompts[0].userPrompt, /gmailTriageCanonicalShape/);
    assert.match(prompts[0].userPrompt, /emailCoordinatorRules/);
    assert.match(prompts[0].userPrompt, /Do not add a tool-less triage agent/);
    assert.match(prompts[0].userPrompt, /never bodyText/);
    assert.match(prompts[0].userPrompt, /trustedRepoWriteAccess/);
    assert.match(prompts[0].userPrompt, /gmailSearchRules/);
    assert.match(prompts[0].userPrompt, /scheduleConfig/);
    assert.match(prompts[0].userPrompt, /avoidAliases/);
    assert.doesNotMatch(prompts[0].userPrompt, /one agent\.delegate for triage/);
    assert.match(prompts[0].userPrompt, /gmail.search-messages/);
    const nodes = result.draft.nodes as Array<{ id: string; role: string; type: string; y: number; config?: Record<string, unknown> }>;
    assert.deepEqual(nodes.map((node) => node.role), [
      "trigger.schedule",
      "gmail.search-messages",
      "gmail.read-message",
      "email.parse-work-request",
      "coordinator.queue-from-request"
    ]);
    assert.equal(nodes[0].id, "node-trigger-schedule-1");
    assert.equal(nodes[0].config?.intervalMs, 86400000);
    assert.equal(nodes[0].config?.interval, undefined);
    assert.equal(nodes[0].config?.runDays, undefined);
    assert.equal(nodes[1].type, "action");
    assert.equal(nodes[2].y, 600);
    assert.deepEqual(result.draft.connectors, [
      { from: "node-trigger-schedule-1", to: "node-gmail-search-messages-2" },
      { from: "node-gmail-search-messages-2", to: "node-gmail-read-message-3" },
      { from: "node-gmail-read-message-3", to: "node-email-parse-work-request-4" },
      { from: "node-email-parse-work-request-4", to: "node-coordinator-queue-from-request-5" }
    ]);
    assert.deepEqual(result.questions, ["Which Gmail OAuth account should this use?"]);
    assert.match(result.reply, /Gmail work intake/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow builder assist leaves the draft unchanged when live models are disabled", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, { autoRun: false, liveModels: false });

  try {
    const result = await service.assistWorkflowBuilder({
      prompt: "Build a Gmail workflow.",
      currentDraft: {
        name: "Existing draft",
        nodes: [],
        connectors: []
      }
    });

    assert.equal(result.draft.name, "Existing draft");
    assert.deepEqual(result.draft.nodes, []);
    assert.match(result.reply, /live workflow authoring model/);
    assert.match(result.warnings.join("\n"), /Live model-backed workflow assist is disabled/);
    assert.match(result.questions.join("\n"), /AI-capable workflow authoring provider/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow builder assist returns a generic warning when the model runner fails", async () => {
  const baseDir = await createTestBaseDir();
  const gateway: ModelGateway = {
    async generate() {
      throw new Error("codex exited with code unknown: \"provider\",\"label\":\"Provider\",\"required\":false,\"type\":\"text\" [truncated 2832 chars]");
    }
  };
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: gateway
  });

  try {
    const result = await service.assistWorkflowBuilder({
      prompt: "Can you inspect and fix this workflow?",
      currentDraft: {
        name: "Existing workflow",
        nodes: [{ id: "notify", role: "notify.dashboard", label: "Notify", config: {} }],
        connectors: []
      }
    });

    assert.match(result.reply, /could not complete/i);
    assert.deepEqual(result.warnings, ["The workflow authoring model failed before returning a valid response."]);
    assert.doesNotMatch(JSON.stringify(result), /provider.*label.*Provider/i);
    assert.doesNotMatch(JSON.stringify(result), /truncated 2832 chars/i);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow builder assist compacts large draft context before calling the model", async () => {
  const baseDir = await createTestBaseDir();
  const prompts: ModelGatewayRequest[] = [];
  const largeText = "x".repeat(1_200_000);
  const gateway: ModelGateway = {
    async generate(request) {
      prompts.push(request);
      return {
        provider: "codex",
        model: "test-model",
        text: JSON.stringify({
          draft: {
            name: "Existing draft",
            nodes: [
              { id: "node-1", type: "trigger", role: "trigger.schedule", label: "Schedule", config: {} },
              { id: "node-2", type: "action", role: "gmail.search-messages", label: "Search Gmail", config: { query: "from:client@example.com" } }
            ],
            connectors: [{ from: "node-1", to: "node-2" }]
          },
          reply: "I kept the workflow compact.",
          questions: [],
          notes: [],
          warnings: []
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
    await service.assistWorkflowBuilder({
      prompt: "Move Gmail search before the agent and keep processed state on the message.",
      currentDraft: {
        name: "Existing draft",
        assistantMessages: [{ role: "user", content: largeText }],
        failedRun: { logs: largeText },
        nodes: [
          {
            id: "node-1",
            type: "trigger",
            role: "trigger.schedule",
            label: "Schedule",
            config: { notes: largeText }
          },
          {
            id: "node-2",
            type: "action",
            role: "gmail.search-messages",
            label: "Search Gmail",
            config: { query: "from:client@example.com" }
          }
        ],
        connectors: [{ from: "node-1", to: "node-2" }]
      }
    });

    assert.equal(prompts.length, 1);
    assert.ok(prompts[0].userPrompt.length < 250_000, `prompt was ${prompts[0].userPrompt.length} chars`);
    assert.doesNotMatch(prompts[0].userPrompt, new RegExp("x{10000}"));
    assert.doesNotMatch(prompts[0].userPrompt, /assistantMessages/);
    assert.match(prompts[0].userPrompt, /truncated/);
    assert.match(prompts[0].userPrompt, /gmail\.search-messages/);
    assert.match(prompts[0].userPrompt, /email\.parse-work-request/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow builder assist sends recent conversation context for follow-up edits", async () => {
  const baseDir = await createTestBaseDir();
  const prompts: ModelGatewayRequest[] = [];
  const gateway: ModelGateway = {
    async generate(request) {
      prompts.push(request);
      return {
        provider: "codex",
        model: "test-model",
        text: JSON.stringify({
          draft: {
            name: "Daily important email summary",
            nodes: [
              {
                id: "notify",
                type: "action",
                role: "notify.dashboard",
                label: "Post summary",
                config: {
                  title: "Daily important email summary",
                  messagePath: "previous.summary",
                  message: "",
                  severity: "info"
                }
              }
            ],
            connectors: []
          },
          reply: "I updated only the Post summary node.",
          questions: [],
          notes: [],
          warnings: []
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
    const result = await service.assistWorkflowBuilder({
      prompt: "yeah if you could fix the node isolated and I can test again",
      currentDraft: {
        name: "Daily important email summary",
        assistantMessages: [
          {
            role: "user",
            content: "The notification is showing previous.summary as literal text."
          },
          {
            role: "assistant",
            content: "The smallest fix is to change the Post summary node to use messagePath: previous.summary and clear the literal message fallback."
          }
        ],
        nodes: [
          {
            id: "notify",
            type: "action",
            role: "notify.dashboard",
            label: "Post summary",
            config: {
              title: "Daily important email summary",
              message: "previous.summary",
              severity: "info"
            }
          }
        ],
        connectors: []
      }
    });

    assert.equal(prompts.length, 1);
    const prompt = JSON.parse(prompts[0].userPrompt) as {
      recentConversation?: Array<{ role: string; content: string }>;
      currentDraft?: { nodes?: Array<{ config?: Record<string, unknown> }> };
    };
    assert.match(prompts[0].systemPrompt, /Use recentConversation to resolve follow-ups/);
    assert.match(prompts[0].systemPrompt, /Do not claim you changed/);
    assert.match(prompts[0].systemPrompt, /messagePath: previous\.summary/);
    assert.equal(prompt.recentConversation?.length, 2);
    assert.match(prompt.recentConversation?.[1]?.content ?? "", /messagePath: previous\.summary/);
    assert.equal(prompt.currentDraft?.nodes?.[0]?.config?.message, "previous.summary");
    const notify = (result.draft.nodes as Array<{ config?: Record<string, unknown> }>)[0];
    assert.equal(notify.config?.messagePath, "previous.summary");
    assert.equal(notify.config?.message, "");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
