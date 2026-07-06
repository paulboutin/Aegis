import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { deflateRawSync, deflateSync } from "node:zlib";

import { RunRecord, TaskContract } from "../src/shared/types";
import {
  AgentMemoryWriteInput,
  AgentReviewInput,
  AgentTaskSpecInput,
  AgentTaskSpecOutput,
  ArtifactAppendInput,
  ArtifactAppendOutput,
  ArtifactConvertInput,
  ArtifactConvertOutput,
  ArtifactReadInput,
  ArtifactReadOutput,
  ArtifactWriteInput,
  ArtifactWriteOutput,
  CodeGeneratePatchInput,
  CodeGeneratePatchOutput,
  CodeCommandInput,
  CodeCommandOutput,
  CodeRunInput,
  CodeRunOutput,
  DashboardNotificationInput,
  DashboardNotificationOutput,
  DataDedupeInput,
  DataDedupeOutput,
  DataExtractJsonInput,
  DataExtractJsonOutput,
  DataJqInput,
  DataJqOutput,
  DataJsonPathInput,
  DataJsonPathOutput,
  DataMapInput,
  DataMapOutput,
  DataSortFilterInput,
  DataSortFilterOutput,
  DataTemplateInput,
  DataTemplateOutput,
  DataValidateSchemaInput,
  DataValidateSchemaOutput,
  EmailParseWorkRequestInput,
  EmailParseWorkRequestOutput,
  FlowBranchInput,
  FlowBranchOutput,
  FlowDelayInput,
  FlowDelayOutput,
  FlowFilterInput,
  FlowFilterOutput,
  FlowFormatOutputInput,
  FlowFormatOutputOutput,
  FlowLoopInput,
  FlowLoopOutput,
  FlowManualApprovalInput,
  FlowManualApprovalOutput,
  FlowMergeInput,
  FlowMergeOutput,
  FlowRetryInput,
  FlowRetryOutput,
  FormEncodeInput,
  FormEncodeOutput,
  GmailMarkProcessedInput,
  GmailMarkProcessedOutput,
  GmailProcessedCheckInput,
  GmailProcessedCheckOutput,
  HttpRequestInput,
  HttpRequestOutput,
  CoordinatorQueueFromRequestInput,
  CoordinatorQueueFromRequestOutput,
  MediaGenerateImageInput,
  MediaGenerateImageOutput,
  MediaGeneratePresentationInput,
  MediaGeneratePresentationOutput,
  ResearchAnalyzeVisualInput,
  ResearchAnalyzeVisualOutput,
  ResearchAssetCreateInput,
  ResearchAssetCreateOutput,
  ResearchClassifyVisualInput,
  ResearchClassifyVisualOutput,
  ResearchExtractVisualsInput,
  ResearchExtractVisualsOutput,
  ResearchIngestSourceInput,
  ResearchIngestSourceOutput,
  RuntimeVerifyLocalAppInput,
  RuntimeVerifyLocalAppOutput,
  SecurityCorsCheckInput,
  SecurityCorsCheckOutput,
  SecurityHeaderCheckInput,
  SecurityHeaderCheckOutput,
  SecurityHttpProbeInput,
  SecurityHttpProbeOutput,
  SecurityScopeValidateInput,
  SecurityScopeValidateOutput,
  SecuritySecretScanInput,
  SecuritySecretScanOutput,
  SourceAcquireInput,
  SourceAcquireOutput,
  SourceManifestInput,
  SourceManifestOutput,
  SourceQuarantineInspectInput,
  SourceQuarantineInspectOutput,
  StoreDeleteInput,
  StoreDeleteOutput,
  StoreGetInput,
  StoreGetOutput,
  StoreListInput,
  StoreListOutput,
  StoreSetInput,
  StoreSetOutput,
  SummaryNotificationInput,
  SummaryNotificationOutput,
  SystemNotificationInput,
  SystemNotificationOutput,
  ToolHandlerContext,
  TriggerFileWatchInput,
  TriggerFileWatchOutput,
  TriggerGitChangeInput,
  TriggerGitChangeOutput,
  TriggerManualChatInput,
  TriggerManualChatOutput,
  TriggerManualRunInput,
  TriggerManualRunOutput,
  TriggerProviderHealthInput,
  TriggerProviderHealthOutput,
  TriggerScheduleInput,
  TriggerScheduleOutput,
  TriggerWebhookInput,
  TriggerWebhookOutput,
  UrlParseInput,
  UrlParseOutput,
  EmailDraftNotificationInput,
  EmailDraftNotificationOutput,
  WebhookNotificationInput,
  WebhookNotificationOutput,
  WebhookResponseInput,
  WebhookResponseOutput,
  WebhookVerifySignatureInput,
  WebhookVerifySignatureOutput,
  createToolRegistry
} from "../src/tools";
import { CommandVerifier } from "../src/verifiers";
import { listWorkflowPrimitives } from "../src/workflows";
import { WorkspaceManager } from "../src/workspace";

async function createPrimitiveContext(): Promise<{ baseDir: string; context: ToolHandlerContext }> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-primitives-"));
  const timestamp = new Date().toISOString();
  const run: RunRecord = {
    id: "run_primitives",
    workflowTemplateId: "workflow-primitives",
    workerProvider: "codex",
    workerModel: "test-model",
    status: "running",
    currentStage: "execute",
    goal: "Exercise workflow primitive tools.",
    workspacePath: path.join(baseDir, ".agent-harness", "runs", "run_primitives"),
    repoPath: path.join(baseDir, "repo"),
    verifierCommand: [process.execPath, "-e", "process.exit(0)"],
    requestExternalWrite: false,
    repairCount: 0,
    displayName: "primitive tools",
    createdAt: timestamp,
    updatedAt: timestamp
  };
  const task: TaskContract = {
    id: "task_primitives",
    runId: run.id,
    role: "automation-planner",
    objective: "Exercise workflow primitive tools.",
    inputs: {},
    expectedOutputs: [],
    toolAllowlist: [
      "artifact:convert",
      "agent:ask",
      "agent:delegate",
      "agent:memory-write",
      "agent:classifier",
      "agent:coordinator-handoff",
      "agent:extractor",
      "agent:qa-browser",
      "agent:qa-security",
      "agent:researcher",
      "agent:review",
      "agent:summarizer",
      "browser:control",
      "browser:screenshot",
      "code:generate-patch",
      "code:run-js",
      "code:run-python",
      "data:dedupe",
      "data:map",
      "data:read",
      "data:sort-filter",
      "data:template",
      "data:transform",
      "data:validate",
      "email:parse",
      "filesystem:read",
      "filesystem:workspace-write",
      "flow:delay",
      "flow:branch",
      "flow:filter",
      "flow:loop",
      "flow:merge",
      "flow:retry",
      "form:encode",
      "http:request",
      "model:image-generate",
      "model:presentation-generate",
      "notify:dashboard",
      "notify:email-draft",
      "notify:summary",
      "notify:system",
      "notify:webhook",
      "external-write",
      "gmail:state",
      "coordinator:queue",
      "store:read",
      "store:write",
      "url:parse",
      "vision:analyze",
      "webhook:respond",
      "webhook:receive",
      "webhook:verify",
      "workspace-write",
      "workflow:trigger",
      "schedule:read",
      "schedule:write",
      "filesystem:watch",
      "provider:health-read",
      "external-read",
      "research:analyze-visual",
      "research:classify-visual",
      "research:extract-visuals",
      "research:ingest",
      "repo:read",
      "runtime:verify-local",
      "source:acquire",
      "source:quarantine",
      "source:manifest",
      "quality:preflight",
      "sandbox:plan",
      "sandbox:run",
      "database:intake-review",
      "database:schema-inspect",
      "report:resolve-profile",
      "report:measurement-router",
      "report:queue-sections",
      "report:collect-sections",
      "report:render-html",
      "report:print-pdf",
      "report:verify",
      "report:delivery-draft",
      "security:cors-check",
      "security:header-check",
      "security:http-probe",
      "security:scope",
      "verifier:command",
      "security:secret-scan"
    ],
    budget: {},
    verifier: {},
    stopConditions: [],
    escalationRules: [],
    status: "running",
    createdAt: timestamp,
    updatedAt: timestamp
  };
  const workspace = new WorkspaceManager();
  await fs.mkdir(run.repoPath, { recursive: true });
  await workspace.initializeWorkspace(run);
  return {
    baseDir,
    context: {
      run,
      task,
      workspace,
      verifier: new CommandVerifier(),
      state: createMemoryState(),
      coordinator: {
        queueFromRequest: async (input) => ({
          runId: "run_queued_email",
          workflowTemplateId: input.workflowTemplateId ?? "single-agent-coding",
          repoPath: input.repoPath,
          request: input.request,
          status: "queued",
          statusMessage: "Coordinator run run_queued_email is queued."
        })
      }
    }
  };
}

function createMemoryState() {
  const records = new Map<string, unknown>();
  return {
    get: async (namespace: string, key: string) => records.get(`${namespace}:${key}`),
    set: async (namespace: string, key: string, value: unknown) => {
      records.set(`${namespace}:${key}`, value);
    }
  };
}

function reportSectionFixture(sectionId: string): Record<string, unknown> {
  return {
    schemaVersion: "report.section.v1",
    sectionId,
    title: sectionId.split("-").map((part) => part.slice(0, 1).toUpperCase() + part.slice(1)).join(" "),
    status: "completed",
    summary: `Completed ${sectionId} review.`,
    narrative: `The ${sectionId} section was produced by a primitive adapter test fixture using source manifest evidence and a completed child workflow artifact.`,
    findings: [],
    evidence: [
      {
        id: `${sectionId}-evidence`,
        label: "Source manifest",
        artifactPath: "source/source-manifest.json"
      }
    ],
    scores: [
      {
        dimension: sectionId,
        score: 80,
        label: "Ready",
        rationale: "Fixture score for adapter coverage.",
        evidenceRefs: [`${sectionId}-evidence`]
      }
    ],
    checklist: [
      {
        label: "Adapter produced a valid report section.",
        status: "pass"
      }
    ]
  };
}

interface PrimitiveZipEntryInput {
  name: string;
  data: string | Buffer;
  mode?: number;
}

function makePrimitiveZip(entries: PrimitiveZipEntryInput[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const filename = Buffer.from(entry.name);
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data);
    const compressed = deflateRawSync(data);
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt32LE(0, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(filename.length, 26);
    localHeader.writeUInt16LE(0, 28);
    localParts.push(localHeader, filename, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(0x0314, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt32LE(0, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(filename.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(((entry.mode ?? 0o100644) * 0x10000) >>> 0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    centralParts.push(centralHeader, filename);
    offset += localHeader.length + filename.length + compressed.length;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const localData = Buffer.concat(localParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirectory.length, 12);
  eocd.writeUInt32LE(localData.length, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([localData, centralDirectory, eocd]);
}

test("data.template renders text and structured JSON", async () => {
  const tool = createToolRegistry().get<DataTemplateInput, DataTemplateOutput>("data.template");
  const text = await tool.handler({
    template: "Hello {{user.name}}",
    variables: { user: { name: "Ada" } },
    outputType: "text"
  }, (await createPrimitiveContext()).context);
  assert.deepEqual(text, {
    output: "Hello Ada",
    outputType: "text"
  });

  const json = await tool.handler({
    template: "{ \"name\": \"{{user.name}}\" }",
    variables: { user: { name: "Ada" } },
    outputType: "json"
  }, (await createPrimitiveContext()).context);
  assert.deepEqual(json, {
    output: { name: "Ada" },
    outputType: "json"
  });
});

test("data.extract-json parses raw, fenced, and pre-structured JSON", async () => {
  const tool = createToolRegistry().get<DataExtractJsonInput, DataExtractJsonOutput>("data.extract-json");
  const context = (await createPrimitiveContext()).context;
  assert.deepEqual(await tool.handler({
    input: "{\"ok\":true}"
  }, context), {
    output: { ok: true },
    sourceFormat: "json"
  });
  assert.deepEqual(await tool.handler({
    input: "Order:\n```json\n{\"review\":{\"plan\":\"signal-scan\"}}\n```"
  }, context), {
    output: { review: { plan: "signal-scan" } },
    sourceFormat: "fenced-json"
  });
  assert.deepEqual(await tool.handler({
    input: { orderId: "ORDER-001" }
  }, context), {
    output: { orderId: "ORDER-001" },
    sourceFormat: "object"
  });
  await assert.rejects(
    () => tool.handler({ input: "not json" }, context),
    /could not be parsed/
  );
});

test("trigger primitives normalize chat, schedule, webhook, file, git, and provider events", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  try {
    await fs.writeFile(path.join(context.run.repoPath, "watched.txt"), "hello\n", "utf8");
    await new CommandVerifier().run(["git", "init"], context.run.repoPath, { timeoutMs: 10_000, maxOutputBytes: 1024 * 1024 });

    const registry = createToolRegistry();
    const manualRun = registry.get<TriggerManualRunInput, TriggerManualRunOutput>("trigger.manual");
    assert.deepEqual(await manualRun.handler({
      requestedBy: "workflow-screen"
    }, context), {
      eventType: "manual",
      requestedBy: "workflow-screen",
      metadata: {}
    });

    const manual = registry.get<TriggerManualChatInput, TriggerManualChatOutput>("trigger.manual-chat");
    assert.deepEqual(await manual.handler({
      message: "Run this workflow",
      projectId: "project-1"
    }, context), {
      eventType: "manual-chat",
      message: "Run this workflow",
      projectId: "project-1",
      sessionId: undefined,
      metadata: {}
    });

    const schedule = registry.get<TriggerScheduleInput, TriggerScheduleOutput>("trigger.schedule");
    const scheduled = await schedule.handler({ intervalMs: 1, timezone: "America/Los_Angeles" }, context);
    assert.equal(scheduled.eventType, "schedule");
    assert.equal(scheduled.timezone, "America/Los_Angeles");

    const webhook = registry.get<TriggerWebhookInput, TriggerWebhookOutput>("trigger.webhook");
    assert.deepEqual(await webhook.handler({
      path: "/hooks/test",
      method: "POST",
      body: { ok: true }
    }, context), {
      eventType: "webhook",
      path: "/hooks/test",
      method: "POST",
      headers: {},
      body: { ok: true }
    });

    const fileWatch = registry.get<TriggerFileWatchInput, TriggerFileWatchOutput>("trigger.file-watch");
    const watched = await fileWatch.handler({ path: "watched.txt", eventTypes: ["modify"] }, context);
    assert.equal(watched.exists, true);
    assert.equal(watched.isDirectory, false);
    assert.deepEqual(watched.watchedEvents, ["modify"]);

    const gitChange = registry.get<TriggerGitChangeInput, TriggerGitChangeOutput>("trigger.git-change");
    const gitEvent = await gitChange.handler({ scope: "status" }, context);
    assert.equal(gitEvent.eventType, "git-change");
    assert.match(gitEvent.output, /watched\.txt/);

    const provider = registry.get<TriggerProviderHealthInput, TriggerProviderHealthOutput>("trigger.provider-health");
    assert.deepEqual(await provider.handler({
      provider: "local",
      state: "healthy"
    }, context), {
      eventType: "provider-health",
      provider: "local",
      state: "healthy",
      details: undefined
    });
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("data primitives extract, map, validate, dedupe, and sort/filter payloads", async () => {
  const context = (await createPrimitiveContext()).context;
  const registry = createToolRegistry();
  const jsonPath = registry.get<DataJsonPathInput, DataJsonPathOutput>("data.json-path");
  assert.deepEqual(await jsonPath.handler({
    input: { user: { name: "Ada", score: 42 } },
    path: "user.name"
  }, context), {
    value: "Ada",
    exists: true
  });

  const jq = registry.get<DataJqInput, DataJqOutput>("data.jq");
  assert.deepEqual(await jq.handler({
    input: { user: { name: "Ada" } },
    expression: ".user.name"
  }, context), {
    output: "Ada"
  });

  const map = registry.get<DataMapInput, DataMapOutput>("data.map");
  assert.deepEqual(await map.handler({
    input: { user: { name: "Ada" } },
    mapping: {
      "profile.displayName": "user.name",
      "profile.role": "user.role"
    },
    defaults: {
      "profile.role": "Engineer"
    }
  }, context), {
    output: {
      profile: {
        displayName: "Ada",
        role: "Engineer"
      }
    }
  });

  const validate = registry.get<DataValidateSchemaInput, DataValidateSchemaOutput>("data.validate-schema");
  assert.deepEqual(await validate.handler({
    input: { name: "Ada", score: 42 },
    schema: {
      type: "object",
      required: ["name", "score"],
      properties: {
        name: { type: "string" },
        score: { type: "integer" }
      }
    }
  }, context), {
    valid: true,
    errors: []
  });

  const invalid = await validate.handler({
    input: { name: "Ada" },
    schema: {
      type: "object",
      required: ["score"],
      properties: {
        score: { type: "integer" }
      }
    }
  }, context);
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.includes("$.score is required"));

  const dedupe = registry.get<DataDedupeInput, DataDedupeOutput>("data.dedupe");
  assert.deepEqual(await dedupe.handler({
    items: [{ id: "a", score: 2 }, { id: "a", score: 5 }, { id: "b", score: 1 }],
    keyPath: "id"
  }, context), {
    items: [{ id: "a", score: 2 }, { id: "b", score: 1 }],
    removedCount: 1
  });

  const sortFilter = registry.get<DataSortFilterInput, DataSortFilterOutput>("data.sort-filter");
  assert.deepEqual(await sortFilter.handler({
    items: [{ name: "B", score: 2 }, { name: "A", score: 5 }, { name: "C", score: 1 }],
    filters: [{ path: "score", operator: "greater-than", value: 1 }],
    sort: [{ path: "name", direction: "asc" }]
  }, context), {
    items: [{ name: "A", score: 5 }, { name: "B", score: 2 }],
    inputCount: 3,
    outputCount: 2
  });
});

test("email workflow helpers parse, dedupe, and queue coordinator work", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  try {
    const registry = createToolRegistry();
    const parse = registry.get<EmailParseWorkRequestInput, EmailParseWorkRequestOutput>("email.parse-work-request");
    const parsed = await parse.handler({
      subject: "Agent work",
      bodyText: [
        "Project: Aegis",
        "Project Path: /tmp/agent-harness",
        "Workflow Template: single-agent-coding",
        "Request:",
        "Update the dashboard copy and run tests."
      ].join("\n")
    }, context);
    assert.equal(parsed.valid, true);
    assert.equal(parsed.projectName, "Aegis");
    assert.equal(parsed.projectPath, "/tmp/agent-harness");
    assert.match(parsed.request ?? "", /Update the dashboard copy/);

    const customParsed = await parse.handler({
      subject: "Agent work",
      bodyText: [
        "Repo: /tmp/agent-harness",
        "Do:",
        "Update the workflow intake parser."
      ].join("\n"),
      fieldAliases: {
        projectPath: ["Repo"],
        request: ["Do"]
      }
    }, context);
    assert.equal(customParsed.valid, true);
    assert.equal(customParsed.projectPath, "/tmp/agent-harness");
    assert.match(customParsed.request ?? "", /workflow intake parser/);

    const summaryParsed = await parse.handler({
      subject: "Priorities for today",
      bodyText: [
        "Focus:",
        "Prepare the roadmap notes.",
        "Due today:",
        "Send the client recap."
      ].join("\n"),
      defaults: {
        projectName: "Aegis"
      },
      customFields: [
        { name: "focus", aliases: ["Focus"] },
        { name: "todayTasks", aliases: ["Due today", "Tasks"] }
      ]
    }, context);
    assert.equal(summaryParsed.valid, true);
    assert.equal(summaryParsed.subject, "Priorities for today");
    assert.match(summaryParsed.bodyText ?? "", /client recap/);
    assert.match(summaryParsed.fields.focus, /roadmap notes/);
    assert.match(summaryParsed.fields.todayTasks, /client recap/);

    const htmlFallbackParsed = await parse.handler({
      subject: "Agent work",
      bodyText: "json",
      bodyHtml: "<div>Project: TestSite<br>Project Path: /tmp/test-site<br>Workflow: single-agent-coding<br>Request: Build an icon grid.</div>"
    }, context);
    assert.equal(htmlFallbackParsed.valid, true);
    assert.equal(htmlFallbackParsed.projectName, "TestSite");
    assert.equal(htmlFallbackParsed.projectPath, "/tmp/test-site");
    assert.match(htmlFallbackParsed.request ?? "", /icon grid/);

    const marketingParsed = await parse.handler({
      subject: "Pueblo Life May Updates !!",
      bodyText: "Thank you for an incredible weekend. Online Store."
    }, context);
    assert.equal(marketingParsed.valid, false);
    assert.match(marketingParsed.errors.join("\n"), /No project name was found/);

    const check = registry.get<GmailProcessedCheckInput, GmailProcessedCheckOutput>("gmail.check-processed");
    const mark = registry.get<GmailMarkProcessedInput, GmailMarkProcessedOutput>("gmail.mark-processed");
    const firstCheck = await check.handler({
      accountId: "oauth-read",
      messageId: "msg-1"
    }, context);
    assert.equal(firstCheck.processed, false);
    await mark.handler({
      accountId: "oauth-read",
      messageId: "msg-1",
      metadata: {
        runId: "queued-run"
      }
    }, context);
    const secondCheck = await check.handler({
      accountId: "oauth-read",
      messageId: "msg-1"
    }, context);
    assert.equal(secondCheck.processed, true);

    const queue = registry.get<CoordinatorQueueFromRequestInput, CoordinatorQueueFromRequestOutput>("coordinator.queue-from-request");
    const queued = await queue.handler({
      projectName: parsed.projectName,
      projectPath: parsed.projectPath,
      request: parsed.request ?? "",
      workflowTemplateId: parsed.workflowTemplateId
    }, context);
    assert.deepEqual(queued, {
      runId: "run_queued_email",
      workflowTemplateId: "single-agent-coding",
      repoPath: "/tmp/agent-harness",
      request: "Update the dashboard copy and run tests.",
      status: "queued",
      statusMessage: "Coordinator run run_queued_email is queued."
    });
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow primitive catalog includes global workflow building blocks", () => {
  const primitives = listWorkflowPrimitives();
  for (const id of [
    "gmail.search-messages",
    "gmail.read-message",
    "gmail.check-processed",
    "gmail.mark-processed",
    "gmail.create-draft",
    "email.parse-work-request",
    "coordinator.queue-from-request",
    "workflow.run-saved",
    "data.extract-json",
    "research.ingest-source",
    "research.extract-visuals",
    "research.classify-visual",
    "research.analyze-visual",
    "research.create-asset",
    "media.generate-image",
    "media.generate-presentation",
    "source.acquire",
    "source.quarantine-inspect",
    "source.manifest",
    "quality.preflight-inspect",
    "runtime.verify-local-app",
    "browser.capture-page",
    "sandbox.plan",
    "sandbox.run",
    "database.intake-review",
    "database.schema-inspect",
    "report.resolve-profile",
    "report.queue-sections",
    "report.collect-sections",
    "report.render",
    "report.delivery-draft",
    "report.reportops-measurement-router",
    "trigger.security-pentest",
    "security.scope-validate",
    "security.http-probe",
    "security.header-check",
    "security.cors-check",
    "security.secret-scan"
  ]) {
    assert.ok(primitives.some((primitive) => primitive.id === id), `${id} should be in workflow primitives`);
  }
  const search = primitives.find((primitive) => primitive.id === "gmail.search-messages");
  assert.deepEqual(search?.toolAllowlist, ["gmail:read", "external-read"]);
  const savedWorkflow = primitives.find((primitive) => primitive.id === "workflow.run-saved");
  assert.equal(savedWorkflow?.kind, "workflow");
  assert.deepEqual(savedWorkflow?.toolAllowlist, ["workflow:trigger", "workflow:read"]);
  const webhook = primitives.find((primitive) => primitive.id === "trigger.webhook");
  const webhookPath = webhook?.settings?.find((setting) => setting.name === "path");
  assert.equal(webhookPath?.label, "Webhook path");
  assert.equal(webhookPath?.placeholder, "/webhooks/workflow-name");
  const researchIngest = primitives.find((primitive) => primitive.id === "research.ingest-source");
  assert.deepEqual(researchIngest?.toolAllowlist, ["research:ingest", "external-read", "filesystem:read", "filesystem:workspace-write"]);
  const researchVisual = primitives.find((primitive) => primitive.id === "research.analyze-visual");
  assert.deepEqual(researchVisual?.toolAllowlist, ["research:analyze-visual", "vision:analyze", "filesystem:read", "filesystem:workspace-write"]);
  const researchAsset = primitives.find((primitive) => primitive.id === "research.create-asset");
  assert.deepEqual(researchAsset?.toolAllowlist, ["workspace-write"]);
  const mediaImage = primitives.find((primitive) => primitive.id === "media.generate-image");
  assert.deepEqual(mediaImage?.toolAllowlist, ["model:image-generate", "filesystem:workspace-write"]);
  const mediaDeck = primitives.find((primitive) => primitive.id === "media.generate-presentation");
  assert.deepEqual(mediaDeck?.toolAllowlist, ["model:presentation-generate", "filesystem:workspace-write"]);
  const sourceAcquire = primitives.find((primitive) => primitive.id === "source.acquire");
  assert.deepEqual(sourceAcquire?.toolAllowlist, ["source:acquire", "external-read", "filesystem:workspace-write"]);
  const quarantineInspect = primitives.find((primitive) => primitive.id === "source.quarantine-inspect");
  assert.deepEqual(quarantineInspect?.outputContract, "source quarantine report");
  const preflightInspect = primitives.find((primitive) => primitive.id === "quality.preflight-inspect");
  assert.equal(preflightInspect?.status, "authoring");
  assert.equal(preflightInspect?.outputContract, "quality/preflight-summary.json");
  const runtimeVerify = primitives.find((primitive) => primitive.id === "runtime.verify-local-app");
  assert.deepEqual(runtimeVerify?.toolAllowlist, ["runtime:verify-local", "verifier:command", "filesystem:workspace-write"]);
  assert.equal(runtimeVerify?.outputContract, "runtime/verification.json");
  const browserCapture = primitives.find((primitive) => primitive.id === "browser.capture-page");
  assert.deepEqual(browserCapture?.toolAllowlist, ["browser:control", "browser:screenshot", "browser:dom", "browser:console", "browser:network"]);
  assert.equal(browserCapture?.outputContract, "qa/browser-capture.json");
  const sandboxRun = primitives.find((primitive) => primitive.id === "sandbox.run");
  assert.deepEqual(sandboxRun?.toolAllowlist, ["sandbox:run", "filesystem:read", "filesystem:workspace-write"]);
  const reportRouter = primitives.find((primitive) => primitive.id === "report.reportops-measurement-router");
  assert.equal(reportRouter?.status, "authoring");
  assert.ok(reportRouter?.settings?.some((setting) => setting.name === "profileId" && setting.type === "select"));
  const reportResolve = primitives.find((primitive) => primitive.id === "report.resolve-profile");
  assert.ok(reportResolve?.settings?.some((setting) => setting.name === "templateUrl" && setting.label === "Template URL"));
  const reportRender = primitives.find((primitive) => primitive.id === "report.render");
  assert.ok(reportRender?.settings?.some((setting) => setting.name === "templateUrl" && setting.label === "Template URL"));
  const pentestTrigger = primitives.find((primitive) => primitive.id === "trigger.security-pentest");
  assert.deepEqual(pentestTrigger?.toolAllowlist, ["workflow:trigger", "security:scope"]);
  const scopeValidate = primitives.find((primitive) => primitive.id === "security.scope-validate");
  assert.deepEqual(scopeValidate?.toolAllowlist, ["security:scope", "external-read", "filesystem:workspace-write"]);
});

test("runtime verifier primitive probes local apps and blocks external targets", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  const server = http.createServer((request, response) => {
    if (request.url === "/health") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ ok: true }));
      return;
    }
    if (request.url === "/redirect-external") {
      response.writeHead(302, { location: "https://example.com/health" });
      response.end();
      return;
    }
    response.writeHead(404, { "content-type": "text/plain" });
    response.end("not found");
  });

  try {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const registry = createToolRegistry();
    const tool = registry.get<RuntimeVerifyLocalAppInput, RuntimeVerifyLocalAppOutput>("runtime.verify-local-app");

    const passed = await tool.handler({
      checkCommands: [
        {
          label: "runtime fixture command",
          command: [process.execPath, "-e", "console.log('runtime command ok')"]
        }
      ],
      healthProbes: [
        {
          label: "fixture health",
          url: `http://127.0.0.1:${address.port}/health`,
          expectedText: "\"ok\":true"
        }
      ]
    }, context);
    assert.equal(passed.status, "passed");
    assert.equal(passed.schemaVersion, "runtime.verification.v1");
    assert.equal(passed.artifactPath, "runtime/verification.json");
    assert.equal(passed.steps.length, 2);
    assert.ok(passed.steps.some((step) => step.kind === "http-probe" && step.status === "passed"));
    const artifact = JSON.parse(await context.workspace.readArtifact(context.run, passed.artifactPath)) as RuntimeVerifyLocalAppOutput;
    assert.equal(artifact.status, "passed");

    const blocked = await tool.handler({
      healthProbes: [
        {
          label: "external health",
          url: "https://example.com/health"
        }
      ],
      outputPath: "runtime/external-blocked.json"
    }, context);
    assert.equal(blocked.status, "blocked");
    assert.match(blocked.blockers[0], /loopback or localhost/);

    const redirected = await tool.handler({
      healthProbes: [
        {
          label: "redirecting health",
          url: `http://127.0.0.1:${address.port}/redirect-external`
        }
      ],
      outputPath: "runtime/redirect-blocked.json"
    }, context);
    assert.equal(redirected.status, "blocked");
    assert.match(redirected.blockers.join("\n"), /redirect target is not allowed/i);
    assert.match(redirected.blockers.join("\n"), /example\.com/);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("report automation primitives execute source, prep, section collection, render, and delivery adapters", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  const sourceDir = path.join(baseDir, "source-app");
  await fs.mkdir(path.join(sourceDir, "src"), { recursive: true });
  await fs.writeFile(path.join(sourceDir, "README.md"), "# Demo app\n", "utf8");
  await fs.writeFile(path.join(sourceDir, "package.json"), JSON.stringify({
    scripts: {
      build: "node -e \"console.log('build ok')\"",
      test: "node -e \"console.log('test ok')\""
    }
  }), "utf8");
  await fs.writeFile(path.join(sourceDir, "src", "index.js"), "console.log('hello');\n", "utf8");

  const queuedSections = new Map<string, string>();
  let queuedIndex = 0;
  context.coordinator = {
    queueFromRequest: async (input) => {
      queuedIndex += 1;
      const runId = `run_section_${queuedIndex}`;
      queuedSections.set(runId, String(input.metadata?.sectionId ?? "section"));
      return {
        runId,
        workflowTemplateId: input.workflowTemplateId ?? "single-agent-analysis",
        repoPath: input.repoPath,
        request: input.request,
        status: "queued",
        statusMessage: `Queued ${runId}.`
      };
    },
    getRunStatus: async (runId) => ({
      runId,
      status: "completed"
    }),
    readRunArtifact: async (runId) => reportSectionFixture(queuedSections.get(runId) ?? "section")
  };

  const registry = createToolRegistry();
  const order = {
    schemaVersion: "reportops.order.v1",
    orderId: "ORDER-PRIMITIVE-001",
    createdAt: "2026-06-08T18:00:00.000Z",
    source: { system: "test", channel: "manual" },
    contact: {
      businessName: "Primitive Demo",
      email: "owner@example.com"
    },
    review: {
      plan: "signal-scan",
      reportProfile: "reportops-signal-scan-v1"
    },
    product: {
      appUrl: "https://example.test",
      source: {
        method: "archive",
        archiveReference: sourceDir
      }
    },
    access: {
      database: { available: false },
      nda: { required: false }
    },
    delivery: {
      replyTo: "owner@example.com",
      subject: "Signal Scan report",
      preferredDelivery: "gmail-draft"
    }
  };

  const resolve = await registry.get("report.resolve-profile").handler({
    order,
    profileId: "reportops-signal-scan-v1"
  }, context) as Record<string, unknown> & { artifactPaths: string[] };
  assert.deepEqual(resolve.artifactPaths, ["orders/order.json", "orders/ORDER-PRIMITIVE-001/order.json", "report/assembly.json"]);

  const acquire = await registry.get<SourceAcquireInput, SourceAcquireOutput>("source.acquire").handler({
    source: order.product.source,
    destinationPath: "source/incoming"
  }, context);
  assert.equal(acquire.status, "acquired");

  const quarantine = await registry.get<SourceQuarantineInspectInput, SourceQuarantineInspectOutput>("source.quarantine-inspect").handler({
    sourcePath: "source/incoming"
  }, context);
  assert.ok(["passed", "warning"].includes(quarantine.status));

  const manifest = await registry.get<SourceManifestInput, SourceManifestOutput>("source.manifest").handler({
    sourcePath: "source/quarantine"
  }, context);
  assert.equal(manifest.manifest.schemaVersion, "source.manifest.v1");

  const dbIntake = await registry.get("database.intake-review").handler({}, context) as Record<string, unknown>;
  assert.equal(dbIntake.status, "ready");
  const dbSchema = await registry.get("database.schema-inspect").handler({}, context) as Record<string, unknown>;
  assert.equal(dbSchema.status, "blocked");

  const sandboxPlan = await registry.get("sandbox.plan").handler({
    allowEmptyCommands: true
  }, context) as { plan: { schemaVersion: string } };
  assert.equal(sandboxPlan.plan.schemaVersion, "sandbox.plan.v1");
  const originalPath = process.env.PATH;
  process.env.PATH = "";
  try {
    const sandboxRun = await registry.get("sandbox.run").handler({}, context) as Record<string, unknown>;
    assert.ok(["completed", "failed"].includes(String(sandboxRun.status)));
    const planAfterRun = JSON.parse(await context.workspace.readArtifact(context.run, "sandbox/sandbox-plan.json"));
    assert.equal(planAfterRun.schemaVersion, "sandbox.plan.v1");
  } finally {
    process.env.PATH = originalPath;
  }

  const quality = await registry.get("quality.preflight-inspect").handler({}, context) as Record<string, unknown>;
  assert.ok(["passed", "warning", "failed"].includes(String(quality.status)));

  const measurements = await registry.get("report.reportops-measurement-router").handler({}, context) as Record<string, unknown>;
  assert.equal(measurements.plan, "signal-scan");

  const queued = await registry.get("report.queue-sections").handler({}, context) as { queuedRunIds: string[] };
  assert.equal(queued.queuedRunIds.length, 4);

  const collected = await registry.get("report.collect-sections").handler({
    timeoutMs: 10,
    pollIntervalMs: 1
  }, context) as Record<string, unknown>;
  assert.equal(collected.sectionCount, 4);

  const rendered = await registry.get("report.render").handler({
    includePdf: false
  }, context) as Record<string, unknown> & { artifactPaths: string[] };
  assert.equal(rendered.status, "passed");
  assert.ok(rendered.artifactPaths.includes("report/report-data.json"));
  assert.ok(rendered.artifactPaths.includes("report/public-report-data.json"));

  const delivery = await registry.get("report.delivery-draft").handler({}, context) as Record<string, unknown> & { artifactPaths: string[] };
  assert.equal(delivery.status, "draft");
  assert.ok(delivery.artifactPaths.includes("delivery/draft.json"));
});

test("report.render fails when report verification fails", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  try {
    const registry = createToolRegistry();
    const assembly = JSON.parse(await fs.readFile(path.join(process.cwd(), "tests", "fixtures", "report-automation", "assembly-signal-scan.json"), "utf8"));
    await context.workspace.writeArtifact(context.run, "report/assembly.json", `${JSON.stringify(assembly, null, 2)}\n`);
    await context.workspace.writeArtifact(context.run, "report/section-index.json", "[]\n");

    await assert.rejects(
      () => registry.get("report.render").handler({ includePdf: false }, context),
      /Report verification failed: required-sections/
    );
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("source.acquire downloads shared zip URLs through quarantine before extraction", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  const archive = makePrimitiveZip([
    {
      name: "package.json",
      data: JSON.stringify({ scripts: { test: "node --test" } })
    },
    {
      name: "src/index.js",
      data: "console.log('remote archive ok');\n"
    }
  ]);
  const server = http.createServer((_request, response) => {
    response.setHeader("content-type", "application/zip");
    response.setHeader("content-length", String(archive.length));
    response.end(archive);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const url = `http://127.0.0.1:${address.port}/source.zip`;
    const registry = createToolRegistry();
    const acquire = await registry.get<SourceAcquireInput, SourceAcquireOutput>("source.acquire").handler({
      source: {
        method: "archive",
        archiveReference: url
      },
      destinationPath: "source/incoming",
      maxDownloadBytes: archive.length + 1024
    }, context);

    assert.equal(acquire.status, "acquired");
    assert.equal(acquire.sourceKind, "remote-archive");
    assert.equal(acquire.downloadedArchivePath, "source/download/source.zip");
    assert.ok(acquire.artifactPaths.includes("source/download/source.zip"));
    assert.ok(acquire.quarantineInspectionPath);
    assert.equal(await fs.readFile(path.join(context.run.workspacePath, "source", "incoming", "src", "index.js"), "utf8"), "console.log('remote archive ok');\n");

    await assert.rejects(
      registry.get<SourceAcquireInput, SourceAcquireOutput>("source.acquire").handler({
        source: {
          method: "archive",
          archiveReference: url
        },
        destinationPath: "source/too-large",
        maxDownloadBytes: archive.length - 1
      }, context),
      /max download size/
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("flow.filter evaluates structured predicates", async () => {
  const tool = createToolRegistry().get<FlowFilterInput, FlowFilterOutput>("flow.filter");
  const passed = await tool.handler({
    input: { status: "ready", count: 3 },
    condition: { path: "status", operator: "equals", value: "ready" }
  }, (await createPrimitiveContext()).context);
  assert.equal(passed.passed, true);
  assert.equal(passed.status, "ready");
  assert.equal(passed.count, 3);
  assert.deepEqual(passed.output, { status: "ready", count: 3 });

  const filtered = await tool.handler({
    input: { status: "blocked", count: 3 },
    condition: { path: "status", operator: "equals", value: "ready" }
  }, (await createPrimitiveContext()).context);
  assert.equal(filtered.passed, false);
  assert.equal(filtered.output, null);
});

test("flow.branch selects the first matching branch or default", async () => {
  const tool = createToolRegistry().get<FlowBranchInput, FlowBranchOutput>("flow.branch");
  const selected = await tool.handler({
    input: { severity: "high" },
    branches: [
      { id: "low", condition: { path: "severity", operator: "equals", value: "low" } },
      { id: "high", label: "High priority", condition: { path: "severity", operator: "equals", value: "high" } }
    ],
    defaultBranch: "default"
  }, (await createPrimitiveContext()).context);
  assert.deepEqual(selected, {
    severity: "high",
    branchId: "high",
    branchLabel: "High priority",
    matched: true,
    input: { severity: "high" }
  });

  const defaulted = await tool.handler({
    input: { severity: "medium" },
    branches: [
      { id: "low", condition: { path: "severity", operator: "equals", value: "low" } }
    ],
    defaultBranch: "default"
  }, (await createPrimitiveContext()).context);
  assert.deepEqual(defaulted, {
    severity: "medium",
    branchId: "default",
    matched: false,
    input: { severity: "medium" }
  });
});

test("flow composition primitives merge, loop, delay, retry, approval, and format output", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  try {
    const registry = createToolRegistry();
    const merge = registry.get<FlowMergeInput, FlowMergeOutput>("flow.merge");
    assert.deepEqual(await merge.handler({
      branches: [
        { id: "left", output: { a: 1 } },
        { id: "right", output: { b: 2 } }
      ]
    }, context), {
      output: { a: 1, b: 2 },
      mergedCount: 2
    });

    const loop = registry.get<FlowLoopInput, FlowLoopOutput>("flow.loop");
    assert.deepEqual(await loop.handler({
      items: ["a", "b", "c"],
      maxIterations: 2
    }, context), {
      iterations: [{ index: 0, item: "a" }, { index: 1, item: "b" }],
      truncated: true
    });

    const delay = registry.get<FlowDelayInput, FlowDelayOutput>("flow.delay");
    const delayed = await delay.handler({ durationMs: 1 }, context);
    assert.equal(delayed.delayedMs, 1);

    const retry = registry.get<FlowRetryInput, FlowRetryOutput>("flow.retry");
    assert.deepEqual(await retry.handler({
      attempt: 1,
      maxAttempts: 3,
      error: "ETIMEDOUT",
      retryableErrors: ["TIME"]
    }, context), {
      shouldRetry: true,
      nextAttempt: 2,
      delayMs: 0,
      reason: "Retry is allowed."
    });

    const approval = registry.get<FlowManualApprovalInput, FlowManualApprovalOutput>("flow.manual-approval");
    const approvalRequest = await approval.handler({
      title: "Ship workflow",
      summary: "Approve outbound notification."
    }, context);
    assert.equal(approvalRequest.status, "pending");
    assert.match(approvalRequest.artifactPath, /^approvals\/approval_.+\.json$/);

    const format = registry.get<FlowFormatOutputInput, FlowFormatOutputOutput>("flow.format-output");
    assert.deepEqual(await format.handler({
      input: { ok: true },
      schema: {
        type: "object",
        required: ["ok"],
        properties: {
          ok: { type: "boolean" }
        }
      }
    }, context), {
      output: { ok: true },
      valid: true,
      errors: []
    });
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("store primitives persist, list, and delete namespaced values", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  try {
    const registry = createToolRegistry();
    const set = registry.get<StoreSetInput, StoreSetOutput>("store.set");
    const get = registry.get<StoreGetInput, StoreGetOutput>("store.get");
    const list = registry.get<StoreListInput, StoreListOutput>("store.list");
    const remove = registry.get<StoreDeleteInput, StoreDeleteOutput>("store.delete");

    const written = await set.handler({
      namespace: "workflow",
      key: "latest-result",
      value: { status: "ok" }
    }, context);
    assert.equal(written.artifactPath, "store/workflow/latest-result.json");

    assert.deepEqual(await get.handler({
      namespace: "workflow",
      key: "latest-result"
    }, context), {
      namespace: "workflow",
      key: "latest-result",
      value: { status: "ok" },
      found: true
    });

    assert.deepEqual(await list.handler({
      namespace: "workflow"
    }, context), {
      namespace: "workflow",
      keys: ["latest-result"]
    });

    assert.deepEqual(await remove.handler({
      namespace: "workflow",
      key: "latest-result"
    }, context), {
      namespace: "workflow",
      key: "latest-result",
      deleted: true
    });

    const missing = await get.handler({
      namespace: "workflow",
      key: "latest-result"
    }, context);
    assert.equal(missing.found, false);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("http and webhook utility primitives parse, encode, verify, respond, and send bounded requests", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  const server = http.createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    request.on("end", () => {
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({
        method: request.method,
        body: Buffer.concat(chunks).toString("utf8")
      }));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const url = `http://127.0.0.1:${address.port}/hook?b=2&a=1`;
    const registry = createToolRegistry();

    const parse = registry.get<UrlParseInput, UrlParseOutput>("url.parse");
    const parsed = await parse.handler({ url, normalization: "canonical" }, context);
    assert.equal(parsed.hostname, "127.0.0.1");
    assert.deepEqual(parsed.searchParams, { b: "2", a: "1" });

    const form = registry.get<FormEncodeInput, FormEncodeOutput>("form.encode");
    assert.deepEqual(await form.handler({
      encoding: "form-urlencoded",
      fields: { a: 1, b: "two" }
    }, context), {
      contentType: "application/x-www-form-urlencoded",
      body: "a=1&b=two"
    });

    const payload = JSON.stringify({ ok: true });
    const signature = `sha256=${createHmac("sha256", "secret").update(payload).digest("hex")}`;
    const verify = registry.get<WebhookVerifySignatureInput, WebhookVerifySignatureOutput>("webhook.verify-signature");
    assert.deepEqual(await verify.handler({
      payload,
      secret: "secret",
      signature
    }, context), {
      verified: true,
      algorithm: "hmac-sha256"
    });

    const respond = registry.get<WebhookResponseInput, WebhookResponseOutput>("webhook.respond");
    assert.deepEqual(await respond.handler({
      statusCode: 202,
      body: { accepted: true }
    }, context), {
      statusCode: 202,
      headers: { "content-type": "application/json" },
      body: { accepted: true }
    });

    const request = registry.get<HttpRequestInput, HttpRequestOutput>("http.request");
    const response = await request.handler({
      method: "POST",
      url,
      body: { ok: true }
    }, context);
    assert.equal(response.status, 200);
    assert.match(response.body, /"method":"POST"/);

    const notify = registry.get<WebhookNotificationInput, WebhookNotificationOutput>("notify.webhook");
    const receipt = await notify.handler({
      url,
      body: { message: "hello" }
    }, context);
    assert.equal(receipt.status, 200);
    assert.match(receipt.artifactPath, /^notifications\/webhooks\/.+\.json$/);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("security primitives validate scope, probe authorized targets, and scan local secrets", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  await fs.writeFile(
    path.join(context.run.repoPath, ".env"),
    "API_KEY='abcdefghijklmnopqrstuvwxyz123456'\n",
    "utf8"
  );
  const server = http.createServer((request, response) => {
    response.setHeader("content-type", "application/json");
    response.setHeader("access-control-allow-origin", "*");
    if (request.method === "OPTIONS") {
      response.setHeader("access-control-allow-methods", "GET, OPTIONS");
      response.end();
      return;
    }
    response.end(JSON.stringify({ method: request.method, path: request.url }));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const url = `http://127.0.0.1:${address.port}/health`;
    const registry = createToolRegistry();

    const scopeTool = registry.get<SecurityScopeValidateInput, SecurityScopeValidateOutput>("security.scope-validate");
    const scope = await scopeTool.handler({
      targetUrls: [url],
      authorizedHosts: ["127.0.0.1"],
      excludedPaths: ["/admin"],
      rateLimitPerMinute: 10
    }, context);
    assert.equal(scope.status, "ready");
    assert.equal(scope.targetUrls[0]?.authorized, true);
    assert.equal(scope.artifactPath, "pentest/scope.json");

    const probeTool = registry.get<SecurityHttpProbeInput, SecurityHttpProbeOutput>("security.http-probe");
    const probe = await probeTool.handler({ url, authorizedHosts: scope.authorizedHosts }, context);
    assert.equal(probe.status, 200);
    assert.match(probe.bodySample, /"method":"GET"/);
    await assert.rejects(
      () => probeTool.handler({ url: "http://example.com/", authorizedHosts: scope.authorizedHosts }, context),
      /outside authorized scope/
    );

    const headerTool = registry.get<SecurityHeaderCheckInput, SecurityHeaderCheckOutput>("security.header-check");
    const headerCheck = await headerTool.handler({ url, authorizedHosts: scope.authorizedHosts }, context);
    assert.ok(headerCheck.findings.some((finding) => finding.id === "missing-csp"));

    const corsTool = registry.get<SecurityCorsCheckInput, SecurityCorsCheckOutput>("security.cors-check");
    const corsCheck = await corsTool.handler({ url, authorizedHosts: scope.authorizedHosts }, context);
    assert.ok(corsCheck.findings.some((finding) => finding.id === "cors-wildcard-origin"));

    const secretTool = registry.get<SecuritySecretScanInput, SecuritySecretScanOutput>("security.secret-scan");
    const secrets = await secretTool.handler({}, context);
    assert.equal(secrets.scannedFiles, 1);
    assert.ok(secrets.findings.some((finding) => finding.ruleId === "generic-api-key-assignment"));
    assert.match(secrets.findings[0]?.redactedPreview ?? "", /\[redacted\]/);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("artifact primitives read, write, and append run workspace artifacts", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  try {
    const registry = createToolRegistry();
    const write = registry.get<ArtifactWriteInput, ArtifactWriteOutput>("artifact.write");
    const append = registry.get<ArtifactAppendInput, ArtifactAppendOutput>("artifact.append");
    const read = registry.get<ArtifactReadInput, ArtifactReadOutput>("artifact.read");
    const convert = registry.get<ArtifactConvertInput, ArtifactConvertOutput>("artifact.convert");

    await write.handler({
      path: "work/report.md",
      content: "# Report\n",
      format: "markdown"
    }, context);
    await append.handler({
      path: "work/report.md",
      content: "\nDone.\n"
    }, context);
    assert.deepEqual(await read.handler({
      path: "work/report.md"
    }, context), {
      path: "work/report.md",
      content: "# Report\n\nDone.\n",
      format: "text"
    });

    await write.handler({
      path: "work/payload.json",
      content: { ok: true },
      format: "json"
    }, context);
    assert.deepEqual(await convert.handler({
      inputPath: "work/payload.json",
      outputPath: "work/payload.md",
      outputFormat: "markdown"
    }, context), {
      inputPath: "work/payload.json",
      outputPath: "work/payload.md",
      outputFormat: "markdown"
    });
    assert.deepEqual(await read.handler({
      path: "work/payload.json",
      format: "json"
    }, context), {
      path: "work/payload.json",
      content: { ok: true },
      format: "json"
    });
    await assert.rejects(
      () => write.handler({
        path: "work/missing.json",
        content: undefined,
        format: "json"
      }, context),
      /artifact\.write requires content/
    );
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("research asset primitive creates readable cited assets from run artifacts", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  try {
    await context.workspace.writeArtifact(
      context.run,
      "final/summary.md",
      [
        "# Final Summary",
        "",
        "- The corpus identifies member engagement as the central opportunity.",
        "- Source gap: outcome measurement needs verification before publication.",
        "- Medicare Advantage retention is tied to clearer member communication.",
        "- Healthy Living Engine appears as a recurring concept in the source material."
      ].join("\n")
    );
    const createAsset = createToolRegistry().get<ResearchAssetCreateInput, ResearchAssetCreateOutput>("research.create-asset");
    const result = await createAsset.handler({
      type: "draft-article",
      request: "Turn the corpus into a short post.",
      sourcePaths: ["final/summary.md"]
    }, context);

    assert.equal(result.type, "draft-article");
    assert.match(result.path, /^articles\/.+draft-article\.md$/);
    assert.deepEqual(result.sourcePaths, ["final/summary.md"]);
    const content = await context.workspace.readArtifact(context.run, result.path);
    assert.match(content, /# Draft Article/);
    assert.match(content, /\[source\]\(artifact:final\/summary\.md\)/);

    const deck = await createAsset.handler({
      type: "slide-outline",
      sourcePaths: ["final/summary.md"]
    }, context);
    assert.match(deck.path, /^decks\/.+research-slide-deck\.pptx$/);
    const deckBuffer = await context.workspace.readArtifactBuffer(context.run, deck.path);
    assert.equal(deckBuffer.subarray(0, 2).toString("utf8"), "PK");
    assert.match(deckBuffer.toString("utf8"), /ppt\/presentation\.xml/);

    const infographic = await createAsset.handler({
      type: "infographic",
      sourcePaths: ["final/summary.md"]
    }, context);
    assert.match(infographic.path, /^infographics\/.+research-infographic\.svg$/);
    const svg = await context.workspace.readArtifact(context.run, infographic.path);
    assert.match(svg, /^<svg /);
    assert.match(svg, /Source: final\/summary\.md/);

    const qa = await createAsset.handler({
      type: "qa-sheet",
      sourcePaths: ["final/summary.md"]
    }, context);
    const qaContent = await context.workspace.readArtifact(context.run, qa.path);
    assert.match(qaContent, /## Q&A/);
    assert.match(qaContent, /\*\*Answer:\*\*/);
    assert.match(qaContent, /\*\*Source strength:\*\*/);

    const guide = await createAsset.handler({
      type: "study-guide",
      sourcePaths: ["final/summary.md"]
    }, context);
    const guideContent = await context.workspace.readArtifact(context.run, guide.path);
    assert.match(guideContent, /## Terms And Concepts/);
    assert.match(guideContent, /## Watchouts/);

    const pdfBrief = await createAsset.handler({
      type: "pdf-brief",
      sourcePaths: ["final/summary.md"]
    }, context);
    assert.match(pdfBrief.path, /^pdf\/.+research-pdf-brief\.pdf$/);
    const pdfBytes = await context.workspace.readArtifactBuffer(context.run, pdfBrief.path);
    assert.equal(pdfBytes.subarray(0, 8).toString("utf8"), "%PDF-1.4");
    assert.match(pdfBytes.toString("latin1"), /Research PDF Brief/);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("media generation primitives create provider-backed image and presentation artifacts", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  try {
    const registry = createToolRegistry();
    const image = registry.get<MediaGenerateImageInput, MediaGenerateImageOutput>("media.generate-image");
    const imageAdapter = [
      process.execPath,
      "-e",
      [
        "let input='';",
        "process.stdin.on('data', chunk => input += chunk);",
        "process.stdin.on('end', () => {",
        "const request = JSON.parse(input);",
        `const imageBase64 = ${JSON.stringify(fakePngBytes(1024, 768).toString("base64"))};`,
        "process.stdout.write(JSON.stringify({ imageBase64, mimeType: 'image/png', provider: request.provider, model: request.model, revisedPrompt: request.prompt + ' refined' }));",
        "});"
      ].join("")
    ];
    const imageResult = await image.handler({
      prompt: "Create an executive research infographic with cited callouts.",
      provider: "test-image-provider",
      model: "test-image-model",
      size: "1024x768",
      format: "png",
      outputPath: "infographics/adapter-backed.png",
      adapterCommand: imageAdapter
    }, context);

    assert.equal(imageResult.path, "infographics/adapter-backed.png");
    assert.equal(imageResult.mimeType, "image/png");
    assert.equal(imageResult.provider, "test-image-provider");
    assert.equal(imageResult.model, "test-image-model");
    assert.match(imageResult.revisedPrompt || "", /refined/);
    const imageBuffer = await context.workspace.readArtifactBuffer(context.run, imageResult.path);
    assert.equal(imageBuffer.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");

    const deck = registry.get<MediaGeneratePresentationInput, MediaGeneratePresentationOutput>("media.generate-presentation");
    const pptxBase64 = storedZip({
      "ppt/presentation.xml": "<p:presentation><p:sldIdLst/></p:presentation>"
    }).toString("base64");
    const deckAdapter = [
      process.execPath,
      "-e",
      [
        "let input='';",
        "process.stdin.on('data', chunk => input += chunk);",
        "process.stdin.on('end', () => {",
        "const request = JSON.parse(input);",
        `const pptxBase64 = ${JSON.stringify(pptxBase64)};`,
        "process.stdout.write(JSON.stringify({ pptxBase64, provider: request.provider, model: request.model, revisedPrompt: request.prompt + ' deck' }));",
        "});"
      ].join("")
    ];
    const deckResult = await deck.handler({
      prompt: "Create an editable presentation from the research corpus.",
      provider: "test-presentation-provider",
      model: "test-presentation-model",
      slideCount: 8,
      theme: "research",
      outputPath: "decks/adapter-backed.pptx",
      adapterCommand: deckAdapter
    }, context);

    assert.equal(deckResult.path, "decks/adapter-backed.pptx");
    assert.equal(deckResult.mimeType, "application/vnd.openxmlformats-officedocument.presentationml.presentation");
    assert.equal(deckResult.provider, "test-presentation-provider");
    assert.equal(deckResult.model, "test-presentation-model");
    const deckBuffer = await context.workspace.readArtifactBuffer(context.run, deckResult.path);
    assert.equal(deckBuffer.subarray(0, 2).toString("utf8"), "PK");
    assert.match(deckBuffer.toString("latin1"), /ppt\/presentation\.xml/);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("research source and visual primitives are globally callable", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  try {
    const registry = createToolRegistry();
    const ingest = registry.get<ResearchIngestSourceInput, ResearchIngestSourceOutput>("research.ingest-source");
    const extracted = registry.get<ResearchExtractVisualsInput, ResearchExtractVisualsOutput>("research.extract-visuals");
    const classify = registry.get<ResearchClassifyVisualInput, ResearchClassifyVisualOutput>("research.classify-visual");
    const analyze = registry.get<ResearchAnalyzeVisualInput, ResearchAnalyzeVisualOutput>("research.analyze-visual");
    await context.workspace.writeBinaryArtifact(context.run, "uploads/workflow-diagram.png", fakePngBytes(640, 360));

    const bundle = await ingest.handler({
      kind: "image",
      title: "Workflow diagram",
      path: "uploads/workflow-diagram.png",
      mimeType: "image/png",
      content: "A workflow diagram showing source ingestion, visual classification, and cited output generation."
    }, context);
    assert.match(bundle.bundlePath, /^research\/sources\/source_workflow-diagram\.bundle\.json$/);
    assert.equal(bundle.textBlockCount, 1);
    assert.equal(bundle.visualCount, 1);
    assert.equal(bundle.bundle.visuals[0]?.kind, "diagram");
    assert.equal(bundle.bundle.visuals[0]?.width, 640);
    assert.equal(bundle.bundle.visuals[0]?.height, 360);
    assert.match(bundle.bundle.source.checksum || "", /^[a-f0-9]{64}$/);

    const visuals = await extracted.handler({ bundlePath: bundle.bundlePath }, context);
    assert.equal(visuals.visualCount, 1);
    assert.equal(visuals.visuals[0]?.citationTargetId, "cite_source_workflow-diagram_visual_1");

    const classified = await classify.handler({ bundlePath: bundle.bundlePath }, context);
    assert.equal(classified.evidence.length, 1);
    assert.equal(classified.context.length, 0);
    assert.equal(classified.noise.length, 0);

    const analysis = await analyze.handler({
      bundlePath: bundle.bundlePath,
      visualId: visuals.visuals[0]?.id,
      outputPath: "research/visual-analysis/workflow-diagram.json"
    }, context);
    assert.equal(analysis.visualId, "source_workflow-diagram_visual_1");
    assert.equal(analysis.relevance, "evidence");
    assert.equal(analysis.citationTargetId, "cite_source_workflow-diagram_visual_1");
    assert.equal(analysis.analysisMode, "metadata-fallback");
    assert.equal(analysis.visionAvailable, false);
    const written = await context.workspace.readArtifact(context.run, "research/visual-analysis/workflow-diagram.json");
    assert.match(written, /Workflow diagram/);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

function fakePngBytes(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes, 0);
  bytes.writeUInt32BE(13, 8);
  bytes.write("IHDR", 12, "ascii");
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

test("research web source ingestion extracts useful visuals and filters noise", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  const server = http.createServer((request, response) => {
    if (request.url === "/chart.png" || request.url === "/logo.png") {
      response.writeHead(200, { "content-type": "image/png" });
      response.end(Buffer.from("png"));
      return;
    }
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end([
      "<!doctype html><html><head><title>Recursive systems report</title></head><body>",
      "<article><h1>Recursive systems report</h1><p>Key finding: recursive systems are being tested in constrained workflows.</p>",
      "<img src='/logo.png' alt='Company logo' width='32' height='32'>",
      "<figure><img src='/chart.png' alt='Adoption chart' width='640' height='360'><figcaption>Adoption chart showing workflow growth.</figcaption></figure>",
      "</article></body></html>"
    ].join(""));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const url = `http://127.0.0.1:${address.port}/report`;
    const ingest = createToolRegistry().get<ResearchIngestSourceInput, ResearchIngestSourceOutput>("research.ingest-source");
    const result = await ingest.handler({
      kind: "web",
      uri: url,
      title: "Recursive systems report"
    }, context);

    assert.equal(result.visualCount, 1);
    assert.equal(result.bundle.visuals[0]?.kind, "chart");
    assert.equal(result.bundle.visuals[0]?.relevance, "evidence");
    assert.equal(result.bundle.visuals[0]?.imageUri, `http://127.0.0.1:${address.port}/chart.png`);
    assert.match(result.bundle.textBlocks.map((block) => block.text).join("\n"), /recursive systems are being tested/);
    assert.ok(result.bundle.citationTargets.some((target) => target.kind === "extracted-image" && target.uri?.endsWith("/chart.png")));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("research PDF ingestion preserves page citation targets", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  try {
    await context.workspace.writeBinaryArtifact(context.run, "uploads/report.pdf", Buffer.from([
      "%PDF-1.4",
      "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
      "2 0 obj << /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >> endobj",
      "3 0 obj << /Type /Page /Contents 5 0 R >> endobj",
      "4 0 obj << /Type /Page /Contents 6 0 R >> endobj",
      "5 0 obj << /Length 50 >> stream BT (First page finding about recursive systems.) Tj ET endstream endobj",
      "6 0 obj << /Length 50 >> stream BT (Second page contains a diagram reference.) Tj ET endstream endobj",
      "%%EOF"
    ].join("\n"), "latin1"));
    const ingest = createToolRegistry().get<ResearchIngestSourceInput, ResearchIngestSourceOutput>("research.ingest-source");
    const result = await ingest.handler({
      kind: "pdf",
      title: "Recursive systems PDF",
      path: "uploads/report.pdf",
      mimeType: "application/pdf"
    }, context);

    assert.equal(result.bundle.source.kind, "pdf");
    assert.equal(result.visualCount, 2);
    assert.equal(result.bundle.visuals[0]?.location?.pageNumber, 1);
    assert.ok(result.bundle.citationTargets.some((target) => target.kind === "page" && target.location?.pageNumber === 2));
    assert.match(result.bundle.textBlocks.map((block) => block.text).join("\n"), /First page finding/);
    assert.match(result.bundle.textBlocks.find((block) => block.location?.pageNumber === 1)?.text ?? "", /First page finding/);
    assert.match(result.bundle.textBlocks.find((block) => block.location?.pageNumber === 2)?.text ?? "", /Second page contains/);
    assert.equal(result.bundle.textBlocks.find((block) => block.location?.pageNumber === 2)?.citationTargetId, "cite_source_recursive-systems-pdf_page_2");
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("research PDF ingestion extracts compressed and hex text streams", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  try {
    const compressed = deflateSync(Buffer.from("BT (Compressed PDF finding about revenue operations.) Tj <486578205044462066696e64696e67> Tj ET", "latin1"));
    await context.workspace.writeBinaryArtifact(context.run, "uploads/compressed.pdf", Buffer.concat([
      Buffer.from([
        "%PDF-1.4",
        "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
        "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
        "3 0 obj << /Type /Page /Contents 4 0 R >> endobj",
        `4 0 obj << /Length ${compressed.byteLength} /Filter /FlateDecode >> stream\n`
      ].join("\n"), "latin1"),
      compressed,
      Buffer.from("\nendstream endobj\n%%EOF", "latin1")
    ]));
    const ingest = createToolRegistry().get<ResearchIngestSourceInput, ResearchIngestSourceOutput>("research.ingest-source");
    const result = await ingest.handler({
      kind: "pdf",
      title: "Compressed PDF",
      path: "uploads/compressed.pdf",
      mimeType: "application/pdf"
    }, context);

    const extracted = result.bundle.textBlocks.map((block) => block.text).join("\n");
    assert.match(extracted, /Compressed PDF finding/);
    assert.match(extracted, /Hex PDF finding/);
    assert.equal(result.bundle.textBlocks[0]?.citationTargetId, "cite_source_compressed-pdf_page_1");
    assert.equal(result.bundle.source.kind, "pdf");
    assert.ok(result.bundle.citationTargets.some((target) => target.kind === "page" && target.location?.pageNumber === 1));
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("research PDF ingestion decodes ToUnicode font maps", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  try {
    await context.workspace.writeBinaryArtifact(context.run, "uploads/cmap.pdf", Buffer.from([
      "%PDF-1.4",
      "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
      "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
      "3 0 obj << /Type /Page /Resources << /Font << /F4 5 0 R >> >> /Contents 4 0 R >> endobj",
      "4 0 obj << /Length 80 >> stream",
      "BT /F4 12 Tf <003300240038002F00030025003200380037002C0031> Tj ET",
      "endstream endobj",
      "5 0 obj << /Type /Font /Subtype /Type0 /Encoding /Identity-H /ToUnicode 6 0 R >> endobj",
      "6 0 obj << /Length 320 >> stream",
      "/CIDInit /ProcSet findresource begin",
      "12 dict begin",
      "begincmap",
      "1 begincodespacerange",
      "<0000> <FFFF>",
      "endcodespacerange",
      "4 beginbfchar",
      "<0003> <0020>",
      "<002C> <0049>",
      "<0031> <004E>",
      "<0033> <0050>",
      "endbfchar",
      "3 beginbfrange",
      "<0024> <0025> <0041>",
      "<002F> <002F> <004C>",
      "<0032> <0038> <004F>",
      "endbfrange",
      "endcmap",
      "CMapName currentdict /CMap defineresource pop",
      "end",
      "end",
      "endstream endobj",
      "%%EOF"
    ].join("\n"), "latin1"));
    const ingest = createToolRegistry().get<ResearchIngestSourceInput, ResearchIngestSourceOutput>("research.ingest-source");
    const result = await ingest.handler({
      kind: "pdf",
      title: "CMap PDF",
      path: "uploads/cmap.pdf",
      mimeType: "application/pdf"
    }, context);

    const extracted = result.bundle.textBlocks.map((block) => block.text).join("\n");
    assert.match(extracted, /PAUL BOUTIN/);
    assert.doesNotMatch(extracted, /\u0000/);
    assert.equal(result.bundle.textBlocks[0]?.metadata?.extraction, "pdf-text-stream");
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("research PDF ingestion parses PDF URLs as PDF sources", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  const pdfBytes = Buffer.from([
    "%PDF-1.4",
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Contents 4 0 R >> endobj",
    "4 0 obj << /Length 64 >> stream BT (URL PDF finding about source ingestion.) Tj ET endstream endobj",
    "%%EOF"
  ].join("\n"), "latin1");
  const server = http.createServer((request, response) => {
    response.writeHead(200, {
      "content-type": "application/pdf",
      "content-length": String(pdfBytes.byteLength)
    });
    response.end(pdfBytes);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.equal(typeof address, "object");
  assert.ok(address);
  const port = typeof address === "object" && address ? address.port : 0;
  assert.ok(port > 0);
  try {
    const ingest = createToolRegistry().get<ResearchIngestSourceInput, ResearchIngestSourceOutput>("research.ingest-source");
    const result = await ingest.handler({
      kind: "pdf",
      title: "URL PDF",
      uri: `http://127.0.0.1:${port}/report.pdf`,
      mimeType: "application/pdf"
    }, context);

    assert.equal(result.bundle.source.kind, "pdf");
    assert.match(result.bundle.textBlocks[0]?.text ?? "", /URL PDF finding/);
    assert.equal(result.bundle.textBlocks[0]?.citationTargetId, "cite_source_url-pdf_page_1");
    assert.equal(result.bundle.visuals[0]?.imageUri, `http://127.0.0.1:${port}/report.pdf`);
    assert.ok(result.bundle.citationTargets.some((target) => target.kind === "page" && target.uri?.endsWith("/report.pdf")));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("research OOXML ingestion extracts text and embedded visuals", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  try {
    await context.workspace.writeBinaryArtifact(context.run, "uploads/research.docx", storedZip({
      "word/document.xml": "<w:document><w:body><w:p><w:r><w:t>Document finding about source evidence.</w:t></w:r></w:p></w:body></w:document>",
      "word/media/image1.png": fakePngBytes(320, 180)
    }));
    const ingest = createToolRegistry().get<ResearchIngestSourceInput, ResearchIngestSourceOutput>("research.ingest-source");
    const docx = await ingest.handler({
      kind: "docx",
      title: "Research document",
      path: "uploads/research.docx",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    }, context);

    assert.equal(docx.bundle.source.kind, "docx");
    assert.match(docx.bundle.textBlocks.map((block) => block.text).join("\n"), /Document finding/);
    assert.equal(docx.visualCount, 1);
    assert.equal(docx.bundle.visuals[0]?.width, 320);
    assert.ok(docx.bundle.citationTargets.some((target) => target.kind === "document-section"));
    assert.equal(docx.bundle.textBlocks[0]?.citationTargetId, "cite_source_research-document_word-document-xml");
    assert.ok(docx.bundle.citationTargets.some((target) => target.id === docx.bundle.textBlocks[0]?.citationTargetId && target.kind === "document-section"));

    await context.workspace.writeBinaryArtifact(context.run, "uploads/slides.pptx", storedZip({
      "ppt/slides/slide1.xml": "<p:sld><a:t>Slide finding about workflow evidence.</a:t></p:sld>",
      "ppt/media/image1.png": fakePngBytes(640, 360)
    }));
    const pptx = await ingest.handler({
      kind: "pptx",
      title: "Research slides",
      path: "uploads/slides.pptx"
    }, context);
    assert.match(pptx.bundle.textBlocks.map((block) => block.text).join("\n"), /Slide finding/);
    assert.equal(pptx.bundle.textBlocks[0]?.citationTargetId, "cite_source_research-slides_ppt-slides-slide1-xml");
    assert.ok(pptx.bundle.citationTargets.some((target) => target.kind === "slide"));

    await context.workspace.writeBinaryArtifact(context.run, "uploads/data.xlsx", storedZip({
      "xl/sharedStrings.xml": "<sst><si><t>Spreadsheet finding</t></si></sst>",
      "xl/media/image1.png": fakePngBytes(200, 100)
    }));
    const xlsx = await ingest.handler({
      kind: "spreadsheet",
      title: "Research workbook",
      path: "uploads/data.xlsx"
    }, context);
    assert.match(xlsx.bundle.textBlocks.map((block) => block.text).join("\n"), /Spreadsheet finding/);
    assert.equal(xlsx.bundle.textBlocks[0]?.citationTargetId, "cite_source_research-workbook_xl-sharedstrings-xml");
    assert.ok(xlsx.bundle.citationTargets.some((target) => target.kind === "sheet-range"));
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

function storedZip(entries: Record<string, string | Buffer>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  for (const [name, value] of Object.entries(entries)) {
    const nameBytes = Buffer.from(name, "utf8");
    const data = Buffer.isBuffer(value) ? value : Buffer.from(value, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(0, 10);
    local.writeUInt32LE(0, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, nameBytes, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt32LE(0, 12);
    central.writeUInt32LE(0, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt32LE(0, 34);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBytes);
    offset += local.length + nameBytes.length + data.length;
  }
  const centralOffset = offset;
  const central = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(entries).length, 8);
  end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(centralOffset, 16);
  return Buffer.concat([...localParts, central, end]);
}

test("code primitives run bounded transforms, commands, and patch capture", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  try {
    await fs.writeFile(path.join(context.run.repoPath, "changed.txt"), "changed\n", "utf8");
    await new CommandVerifier().run(["git", "init"], context.run.repoPath, { timeoutMs: 10_000, maxOutputBytes: 1024 * 1024 });
    await new CommandVerifier().run(["git", "config", "user.email", "test@example.com"], context.run.repoPath, { timeoutMs: 10_000, maxOutputBytes: 1024 * 1024 });
    await new CommandVerifier().run(["git", "config", "user.name", "Test User"], context.run.repoPath, { timeoutMs: 10_000, maxOutputBytes: 1024 * 1024 });
    await new CommandVerifier().run(["git", "add", "changed.txt"], context.run.repoPath, { timeoutMs: 10_000, maxOutputBytes: 1024 * 1024 });
    await new CommandVerifier().run(["git", "commit", "-m", "initial"], context.run.repoPath, { timeoutMs: 10_000, maxOutputBytes: 1024 * 1024 });
    await fs.writeFile(path.join(context.run.repoPath, "changed.txt"), "changed again\n", "utf8");

    const registry = createToolRegistry();
    const runJs = registry.get<CodeRunInput, CodeRunOutput>("code.run-js");
    const jsResult = await runJs.handler({
      source: "return { doubled: input.value * 2 };",
      input: { value: 3 }
    }, context);
    assert.equal(jsResult.status, "passed");
    assert.match(jsResult.output, /"doubled":6/);

    const runPython = registry.get<CodeRunInput, CodeRunOutput>("code.run-python");
    const pythonResult = await runPython.handler({
      source: "print(input['value'] + 4)",
      input: { value: 3 }
    }, context);
    assert.equal(pythonResult.status, "passed");
    assert.match(pythonResult.output, /7/);

    const lint = registry.get<CodeCommandInput, CodeCommandOutput>("code.lint");
    const lintResult = await lint.handler({
      command: [process.execPath, "-e", "process.exit(0)"]
    }, context);
    assert.equal(lintResult.status, "passed");

    const patch = registry.get<CodeGeneratePatchInput, CodeGeneratePatchOutput>("code.generate-patch");
    const patchResult = await patch.handler({ outputPath: "work/generated.patch" }, context);
    assert.equal(patchResult.artifactPath, "work/generated.patch");
    assert.ok(patchResult.bytes > 0);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("notify.dashboard writes a notification artifact", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  try {
    const tool = createToolRegistry().get<DashboardNotificationInput, DashboardNotificationOutput>("notify.dashboard");
    const output = await tool.handler({
      title: "Primitive complete",
      message: "The workflow primitive finished.",
      severity: "info"
    }, context);
    assert.equal(output.title, "Primitive complete");
    assert.match(output.artifactPath, /^notifications\/.+\.json$/);
    assert.match(output.assetPath, /^notifications\/.+\.md$/);
    const artifact = await context.workspace.readArtifact(context.run, output.artifactPath);
    assert.match(artifact, /Primitive complete/);
    const asset = await context.workspace.readArtifact(context.run, output.assetPath);
    assert.match(asset, /# Primitive complete/);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("remaining notification primitives create drafts, system requests, and summaries", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  try {
    const registry = createToolRegistry();
    const email = registry.get<EmailDraftNotificationInput, EmailDraftNotificationOutput>("notify.email-draft");
    const draft = await email.handler({
      to: ["ops@example.com"],
      subject: "Workflow result",
      body: "Done"
    }, context);
    assert.match(draft.artifactPath, /^notifications\/email-drafts\/.+\.json$/);

    const system = registry.get<SystemNotificationInput, SystemNotificationOutput>("notify.system");
    const systemResult = await system.handler({
      title: "Workflow complete",
      message: "Done",
      urgency: "normal"
    }, context);
    assert.match(systemResult.artifactPath, /^notifications\/system\/.+\.json$/);

    const summary = registry.get<SummaryNotificationInput, SummaryNotificationOutput>("notify.summary");
    assert.deepEqual(await summary.handler({
      title: "Summary",
      items: ["one", "two"],
      summaryStyle: "action-items"
    }, context), {
      summary: "Summary\n- [ ] one\n- [ ] two",
      itemCount: 2
    });
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("agent primitives write task specifications and memory requests", async () => {
  const { baseDir, context } = await createPrimitiveContext();
  try {
    const registry = createToolRegistry();
    const delegate = registry.get<AgentTaskSpecInput, AgentTaskSpecOutput>("agent.delegate");
    const delegated = await delegate.handler({
      objective: "Inspect dashboard",
      role: "qa-browser",
      tools: ["browser.capture-page"]
    }, context);
    assert.match(delegated.artifactPath, /^agents\/.+delegate\.json$/);

    const ask = registry.get<AgentTaskSpecInput, AgentTaskSpecOutput>("agent.ask");
    const asked = await ask.handler({
      objective: "Summarize the artifact",
      provider: "local",
      model: "test-model"
    }, context);
    assert.equal(asked.taskSpec.kind, "ask");

    const review = registry.get<AgentReviewInput, AgentTaskSpecOutput>("agent.review");
    const reviewed = await review.handler({
      artifacts: ["work/report.md"],
      reviewerRole: "security-reviewer"
    }, context);
    assert.equal(reviewed.taskSpec.kind, "review");

    const browserQa = registry.get<AgentTaskSpecInput, AgentTaskSpecOutput>("agent.qa-browser");
    const browserSpec = await browserQa.handler({
      objective: "Capture browser layout",
      role: "qa-browser"
    }, context);
    assert.equal(browserSpec.taskSpec.kind, "qa-browser");

    const securityQa = registry.get<AgentTaskSpecInput, AgentTaskSpecOutput>("agent.qa-security");
    const securitySpec = await securityQa.handler({
      objective: "Review code security",
      role: "qa-security"
    }, context);
    assert.equal(securitySpec.taskSpec.kind, "qa-security");

    const highLevelAgents: Array<[string, string]> = [
      ["agent.classifier", "classifier"],
      ["agent.extractor", "extractor"],
      ["agent.summarizer", "summarizer"],
      ["agent.researcher", "researcher"],
      ["agent.coordinator-handoff", "coordinator-handoff"]
    ];
    for (const [toolId, kind] of highLevelAgents) {
      const tool = registry.get<AgentTaskSpecInput, AgentTaskSpecOutput>(toolId);
      const spec = await tool.handler({
        objective: `Run ${kind} work.`,
        role: kind,
        provider: "local",
        model: "test-model"
      }, context);
      assert.equal(spec.taskSpec.kind, kind);
      assert.equal(spec.taskSpec.role, kind);
      assert.equal(spec.taskSpec.provider, "local");
      assert.equal(spec.taskSpec.model, "test-model");
    }

    const memory = registry.get<AgentMemoryWriteInput, AgentTaskSpecOutput>("agent.memory-write");
    const memoryRequest = await memory.handler({
      memoryType: "decision",
      content: "Use tool-backed workflows."
    }, context);
    assert.match(memoryRequest.artifactPath, /^agents\/memory\/.+decision\.json$/);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
