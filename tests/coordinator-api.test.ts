import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import test from "node:test";

import { resolveControlPlaneConfig } from "../src/api/config";
import { createApiServer } from "../src/api/server";
import { coordinatorValidationProgressSummary } from "../src/orchestrator/coordinator-action-validation";
import {
  approvalQueueSnapshotSchema,
  artifactIndexSnapshotSchema,
  auditViewSnapshotSchema,
  audioSessionDetailsSchema,
  audioSessionSchema,
  audioTranscriptionResultSchema,
  capabilityRecordSchema,
  commandCenterSnapshotSchema,
  conversationAttachmentSchema,
  conversationDetailsSchema,
  conversationSessionSchema,
  conversationSummarySchema,
  coordinatorMessageResultSchema,
  coordinatorTurnTranscriptSchema,
  memoryCandidateSchema,
  memoryContextPreviewSchema,
  memoryMaintenanceReportSchema,
  memoryRecordSchema,
  memoryReviewReportSchema,
  preRunChecklistSchema,
  runWorkspaceSnapshotSchema,
  taskSessionDetailsSchema
} from "../src/shared/contracts";
import { createTestBaseDir } from "../test-helpers/coordinator-fixtures";
import { closeServer, listen } from "./http-server-fixture";

test("coordinator validation progress summarizes stale references", () => {
  assert.equal(
    coordinatorValidationProgressSummary(["Referenced conversation event does not exist in this conversation: stale-event-id"]),
    "I found a stale conversation event reference, so I'm removing that reference and rebuilding the plan."
  );
  assert.equal(
    coordinatorValidationProgressSummary(["Referenced run does not exist: run_missing"]),
    "I found a stale run reference, so I'm removing that reference and rebuilding the plan."
  );
});

test("coordinator turn transcripts are exposed through the conversation API", async () => {
  const baseDir = await createTestBaseDir();
  const { server, service } = await createApiServer(baseDir, {
    config: resolveControlPlaneConfig({
      cwd: baseDir,
      env: {
        AGENT_HARNESS_DATA_DIR: baseDir,
        AGENT_HARNESS_WORKER_MODE: "api-only"
      }
    }),
    liveModels: true,
    modelGateway: {
      async generate(request) {
        assert.equal(request.promptKind, "coordinator-tool-plan");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            toolCalls: [],
            actionPlan: {
              version: "1.0",
              summary: "Answer directly from conversation context.",
              rationale: "No extra tool reads are required for this test message.",
              references: {},
              actions: [
                {
                  type: "answer",
                  summary: "Confirm transcript visibility.",
                  rationale: "The coordinator can answer directly.",
                  content: "I recorded this coordinator turn."
                }
              ],
              risk: {
                requiresApproval: false
              }
            }
          })
        };
      }
    },
    validateContracts: true
  });

  try {
    const baseUrl = await listen(server);
    const conversationResponse = await fetch(`${baseUrl}/coordinator/conversations`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        title: "Transcript API",
        origin: "dashboard",
        createInitialEvent: false
      })
    });
    assert.equal(conversationResponse.status, 201);
    const conversation = (await conversationResponse.json()) as { session: { id: string } };
    conversationDetailsSchema.parse(conversation);

    const messageResponse = await fetch(`${baseUrl}/coordinator/conversations/${conversation.session.id}/messages`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        content: "Record a coordinator turn transcript."
      })
    });
    assert.equal(messageResponse.status, 201);

    const turnsResponse = await fetch(`${baseUrl}/coordinator/conversations/${conversation.session.id}/turns`);
    assert.equal(turnsResponse.status, 200);
    const turns = coordinatorTurnTranscriptSchema.array().parse(await turnsResponse.json());
    assert.equal(turns.length, 1);
    assert.equal(turns[0].status, "completed");
    assert.match(turns[0].actionPlan?.summary ?? "", /conversation context/i);
  } finally {
    await closeServer(server);
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator API exposes plans, task sessions, guidance, and reports", async () => {
  const routeSource = await fs.readFile(path.resolve(process.cwd(), "src/api/routes/coordinator.ts"), "utf8");
  assert.match(routeSource, /GET \/coordinator\/command-center/);
  assert.match(routeSource, /GET \/coordinator\/conversations/);
  assert.match(routeSource, /POST \/coordinator\/conversations\/:id\/messages/);
  assert.match(routeSource, /segments\[3\] === "attachments"/);
  const runRouteSource = await fs.readFile(path.resolve(process.cwd(), "src/api/routes/runs.ts"), "utf8");
  assert.match(runRouteSource, /POST \/runs\/:id\/research-notes/);
  assert.match(runRouteSource, /GET \/runs\/:id\/artifact-index/);
  assert.match(runRouteSource, /POST \/task-sessions\/:id\/guidance/);
  assert.match(runRouteSource, /linkDirectCoordinatorRunToProjectSession/);
  assert.match(runRouteSource, /segments\[2\] === "artifact-file"/);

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

  try {
    const baseUrl = await listen(server);
    const capabilitiesResponse = await fetch(`${baseUrl}/capabilities?kind=tool`);
    assert.equal(capabilitiesResponse.status, 200);
    const apiCapabilities = (await capabilitiesResponse.json()) as Array<{ id: string; kind: string }>;
    capabilityRecordSchema.array().parse(apiCapabilities);
    assert.ok(apiCapabilities.some((capability) => capability.id === "tool:repo.write-text" && capability.kind === "tool"));

    const conversationResponse = await fetch(`${baseUrl}/coordinator/conversations`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        title: "Provider smoke conversation",
        origin: "dashboard"
      })
    });
    assert.equal(conversationResponse.status, 201);
    const conversation = (await conversationResponse.json()) as { session: { id: string }; events: Array<{ source: string }> };
    conversationDetailsSchema.parse(conversation);
    assert.equal(conversation.events[0].source, "system");
    const designDocsResponse = await fetch(`${baseUrl}/coordinator/conversations/${conversation.session.id}/design-docs`);
    assert.equal(designDocsResponse.status, 200);
    assert.deepEqual(await designDocsResponse.json(), []);
    const executionGraphsResponse = await fetch(`${baseUrl}/coordinator/conversations/${conversation.session.id}/execution-graphs`);
    assert.equal(executionGraphsResponse.status, 200);
    assert.deepEqual(await executionGraphsResponse.json(), []);

    const renamedConversationResponse = await fetch(`${baseUrl}/coordinator/conversations/${conversation.session.id}`, {
      method: "PATCH",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        title: "Provider Smoke Session"
      })
    });
    assert.equal(renamedConversationResponse.status, 200);
    const renamedConversation = (await renamedConversationResponse.json()) as { session: { title: string } };
    conversationDetailsSchema.parse(renamedConversation);
    assert.equal(renamedConversation.session.title, "Provider Smoke Session");

    const blankConversationResponse = await fetch(`${baseUrl}/coordinator/conversations`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        title: "Untitled session",
        origin: "dashboard",
        projectKind: "standard",
        projectPath: path.join(baseDir, "repo"),
        createInitialEvent: false
      })
    });
    assert.equal(blankConversationResponse.status, 201);
    const blankConversation = (await blankConversationResponse.json()) as { session: { id: string; title: string }; events: unknown[] };
    conversationDetailsSchema.parse(blankConversation);
    assert.equal(blankConversation.session.title, "Untitled session");
    assert.equal(blankConversation.events.length, 0);

    const titledConversationResponse = await fetch(`${baseUrl}/coordinator/conversations/${blankConversation.session.id}/messages`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        content: "fix new session conversation titles when the first request is sent",
        createRun: false
      })
    });
    assert.equal(titledConversationResponse.status, 201);
    const titledConversation = (await titledConversationResponse.json()) as {
      conversation: { session: { title: string }; events: unknown[] };
    };
    coordinatorMessageResultSchema.parse(titledConversation);
    assert.equal(titledConversation.conversation.session.title, "Fix new session conversation titles");
    assert.ok(titledConversation.conversation.events.length >= 2);

    const planningConversationResponse = await fetch(`${baseUrl}/coordinator/conversations/${blankConversation.session.id}/messages`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        content: "Let's plan a small coding fix before starting.",
        createRun: false
      })
    });
    assert.equal(planningConversationResponse.status, 201);
    const planningConversation = (await planningConversationResponse.json()) as {
      action: { type: string };
      conversation: { events: Array<{ source: string; metadata?: { planningInterview?: { questions?: unknown[] } } }> };
    };
    coordinatorMessageResultSchema.parse(planningConversation);
    assert.equal(planningConversation.action.type, "plan");
    assert.ok(
      planningConversation.conversation.events.some(
        (event) => event.source === "coordinator" && Array.isArray(event.metadata?.planningInterview?.questions)
      )
    );

    const preRunChecklistResponse = await fetch(`${baseUrl}/coordinator/conversations/${conversation.session.id}/pre-run-checklist`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        content: "Coordinate a provider smoke workflow from this conversation.",
        workflowTemplateId: "provider-smoke",
        repoPath: path.join(baseDir, "repo")
      })
    });
    assert.equal(preRunChecklistResponse.status, 201);
    const preRunChecklist = await preRunChecklistResponse.json();
    preRunChecklistSchema.parse(preRunChecklist);
    assert.equal(preRunChecklist.workflowTemplateId, "provider-smoke");
    assert.equal(preRunChecklist.canQueue, true);
    assert.ok(preRunChecklist.checklistItems.some((item: { id: string; status: string }) => item.id === "workspace" && item.status === "ready"));
    const conversationWithChecklistResponse = await fetch(`${baseUrl}/coordinator/conversations/${conversation.session.id}`);
    const conversationWithChecklist = (await conversationWithChecklistResponse.json()) as {
      events: Array<{ type: string; metadata: { preRunChecklist?: unknown } }>;
    };
    assert.ok(
      conversationWithChecklist.events.some((event) => event.type === "pre-run-checklist" && event.metadata.preRunChecklist)
    );

    const researchConversationResponse = await fetch(`${baseUrl}/coordinator/conversations`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        title: "Research source processing",
        origin: "dashboard",
        projectPath: path.join(baseDir, "research-corpus"),
        projectName: "Research corpus",
        projectKind: "research-corpus",
        createInitialEvent: false
      })
    });
    assert.equal(researchConversationResponse.status, 201);
    const researchConversation = (await researchConversationResponse.json()) as { session: { id: string } };
    conversationDetailsSchema.parse(researchConversation);
    const selectedSourcesResponse = await fetch(`${baseUrl}/coordinator/conversations/${researchConversation.session.id}/messages`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        content: [
          "Use the sources I selected for the interview prep run.",
          "",
          "The message wording is intentionally not a process-selected template."
        ].join("\n"),
        repoPath: path.join(baseDir, "research-corpus"),
        researchContext: {
          sourceAction: "process-selected-sources",
          selectedSourceCount: 1,
          queuedSourceCount: 1,
          processedArtifactCount: 0,
          sources: [
            { type: "url", title: "Example", url: "https://example.com" }
          ]
        },
        createRun: false
      })
    });
    assert.equal(selectedSourcesResponse.status, 201);
    const selectedSourcesResult = (await selectedSourcesResponse.json()) as {
      action: { type: string; runId?: string };
      run?: { workflowTemplateId: string };
      conversation: { events: Array<{ type: string; runId?: string; metadata?: { selectedResearchSources?: boolean; preRunChecklist?: { workflowTemplateId?: string } } }> };
    };
    coordinatorMessageResultSchema.parse(selectedSourcesResult);
    assert.equal(selectedSourcesResult.action.type, "queued-run");
    assert.equal(selectedSourcesResult.run?.workflowTemplateId, "research-memo");
    assert.ok(selectedSourcesResult.action.runId);
    assert.ok(
      selectedSourcesResult.conversation.events.some(
        (event) => event.type === "run-link" && event.runId === selectedSourcesResult.action.runId && event.metadata?.selectedResearchSources
      )
    );
    assert.ok(
      selectedSourcesResult.conversation.events.some(
        (event) => event.type === "pre-run-checklist" && event.metadata?.preRunChecklist?.workflowTemplateId === "research-memo"
      )
    );

    const attachmentResponse = await fetch(`${baseUrl}/coordinator/conversations/${conversation.session.id}/attachments`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        files: [
          {
            name: "fixture-notes.md",
            mimeType: "text/markdown",
            contentBase64: Buffer.from("# Fixture notes\nUse provider smoke validation.\n", "utf8").toString("base64")
          }
        ]
      })
    });
    assert.equal(attachmentResponse.status, 201);
    const attachments = await attachmentResponse.json();
    conversationAttachmentSchema.array().parse(attachments);
    assert.equal(attachments.length, 1);
    assert.match(attachments[0].contentPreview, /Fixture notes/);
    assert.ok(attachments[0].path.includes("conversations"));

    const preferenceMemoryResponse = await fetch(`${baseUrl}/memory`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        type: "user-preference",
        scope: "conversation",
        content: "Prefer provider smoke checks when validating model plumbing.",
        conversationId: conversation.session.id,
        tags: ["provider-smoke", "coordinator"]
      })
    });
    assert.equal(preferenceMemoryResponse.status, 201);
    const preferenceMemory = (await preferenceMemoryResponse.json()) as { id: string };

    const coordinatorMessageResponse = await fetch(`${baseUrl}/coordinator/conversations/${conversation.session.id}/messages`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        content: "Coordinate a provider smoke workflow from this conversation.",
        workflowTemplateId: "provider-smoke",
        repoPath: path.join(baseDir, "repo"),
        attachmentIds: [attachments[0].id],
        createRun: true
      })
    });
    assert.equal(coordinatorMessageResponse.status, 201);
    const coordinatorMessage = (await coordinatorMessageResponse.json()) as {
      action: { type: string; runId?: string; delegationPlanId?: string; contextMemoryIds: string[] };
      run?: { id: string; status: string };
      delegationPlan?: { id: string; tasks: Array<{ role: string }> };
      preRunChecklist?: { workflowTemplateId: string; checklistItems: Array<{ id: string }> };
      attachments?: Array<{ id: string; name: string }>;
      conversation: { session: { activeRunId?: string }; events: Array<{ source: string; type: string; content?: string; runId?: string; metadata?: { attachments?: unknown[] } }> };
    };
    coordinatorMessageResultSchema.parse(coordinatorMessage);
    assert.equal(coordinatorMessage.action.type, "queued-run");
    assert.equal(coordinatorMessage.run?.status, "queued");
    assert.equal(coordinatorMessage.attachments?.[0]?.id, attachments[0].id);
    assert.equal(coordinatorMessage.preRunChecklist?.workflowTemplateId, "provider-smoke");
    assert.ok(coordinatorMessage.preRunChecklist?.checklistItems.some((item) => item.id === "approvals"));
    assert.equal(coordinatorMessage.conversation.session.activeRunId, coordinatorMessage.action.runId);
    assert.equal(coordinatorMessage.delegationPlan?.id, coordinatorMessage.action.delegationPlanId);
    assert.equal(coordinatorMessage.delegationPlan?.tasks[0].role, "provider-smoke");
    assert.ok(coordinatorMessage.action.contextMemoryIds.includes(preferenceMemory.id));
    assert.ok(coordinatorMessage.conversation.events.some((event) => event.source === "user" && event.type === "message"));
    assert.ok(coordinatorMessage.conversation.events.some((event) => event.source === "coordinator" && event.type === "run-link"));
    assert.ok(
      coordinatorMessage.conversation.events.some(
        (event) =>
          event.source === "coordinator" &&
          event.type === "run-link" &&
          typeof event.content === "string" &&
          event.content.includes("I'm on it") &&
          !event.content.includes("Delegation plan")
      )
    );
    assert.ok(coordinatorMessage.conversation.events.some((event) => event.source === "coordinator" && event.type === "pre-run-checklist"));
    assert.ok(
      coordinatorMessage.conversation.events.some(
        (event) => event.source === "user" && event.type === "message" && Array.isArray(event.metadata?.attachments)
      )
    );

    const coordinatorGuidanceResponse = await fetch(`${baseUrl}/coordinator/conversations/${conversation.session.id}/messages`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        content: "For the provider-smoke specialist, on the next retry return the exact JSON payload shape.",
        targetRole: "provider-smoke",
        createRun: false
      })
    });
    assert.equal(coordinatorGuidanceResponse.status, 201);
    const coordinatorGuidance = (await coordinatorGuidanceResponse.json()) as {
      action: { type: string; taskSessionId?: string; targetRole?: string };
      conversation: { events: Array<{ type: string; taskSessionId?: string }> };
    };
    coordinatorMessageResultSchema.parse(coordinatorGuidance);
    assert.equal(coordinatorGuidance.action.type, "guidance");
    assert.equal(coordinatorGuidance.action.targetRole, "provider-smoke");
    assert.ok(coordinatorGuidance.action.taskSessionId);
    assert.ok(coordinatorGuidance.conversation.events.some((event) => event.type === "guidance" && event.taskSessionId === coordinatorGuidance.action.taskSessionId));

    const guidedSessionResponse = await fetch(`${baseUrl}/task-sessions/${coordinatorGuidance.action.taskSessionId}`);
    assert.equal(guidedSessionResponse.status, 200);
    const guidedSession = (await guidedSessionResponse.json()) as { events: Array<{ instruction: string; consumed: boolean }> };
    taskSessionDetailsSchema.parse(guidedSession);
    assert.ok(guidedSession.events.some((event) => event.instruction.includes("exact JSON payload") && event.consumed === false));

    const auditResponse = await fetch(`${baseUrl}/runs/${coordinatorMessage.action.runId}/audit`);
    assert.equal(auditResponse.status, 200);
    const audit = (await auditResponse.json()) as {
      coordinatorConversationEvents: Array<{ type: string; runId?: string; taskSessionId?: string }>;
      trace: Array<{ type: string; payload: { memoryIds?: string[]; sourceConversationEventId?: string } }>;
    };
    assert.ok(
      audit.coordinatorConversationEvents.some(
        (event) => event.type === "guidance" && event.taskSessionId === coordinatorGuidance.action.taskSessionId
      )
    );
    assert.ok(
      audit.trace.some(
        (event) =>
          event.type === "coordinator.context_packed" &&
          event.payload.memoryIds?.includes(preferenceMemory.id) &&
          typeof event.payload.sourceConversationEventId === "string"
      )
    );

    const coordinatorStatusResponse = await fetch(`${baseUrl}/coordinator/conversations/${conversation.session.id}/messages`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        content: "Status report please."
      })
    });
    assert.equal(coordinatorStatusResponse.status, 201);
    const coordinatorStatus = (await coordinatorStatusResponse.json()) as { action: { type: string; runId?: string; reportId?: string } };
    coordinatorMessageResultSchema.parse(coordinatorStatus);
    assert.equal(coordinatorStatus.action.type, "status-report");
    assert.equal(coordinatorStatus.action.runId, coordinatorMessage.action.runId);
    assert.ok(coordinatorStatus.action.reportId);

    const coordinatorClarificationResponse = await fetch(`${baseUrl}/coordinator/conversations/${conversation.session.id}/messages`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        content: "help"
      })
    });
    assert.equal(coordinatorClarificationResponse.status, 201);
    const coordinatorClarification = (await coordinatorClarificationResponse.json()) as { action: { type: string } };
    coordinatorMessageResultSchema.parse(coordinatorClarification);
    assert.equal(coordinatorClarification.action.type, "clarification");

    const createResponse = await fetch(`${baseUrl}/coordinator/runs`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        request: "Coordinate a provider smoke workflow.",
        workflowTemplateId: "provider-smoke",
        repoPath: path.join(baseDir, "repo")
      })
    });
    assert.equal(createResponse.status, 201);
    const created = (await createResponse.json()) as { run: { id: string } };

    const autoLinkedConversationsResponse = await fetch(`${baseUrl}/coordinator/conversations`);
    assert.equal(autoLinkedConversationsResponse.status, 200);
    const autoLinkedConversations = (await autoLinkedConversationsResponse.json()) as Array<{
      id: string;
      activeRunId?: string;
      origin?: string;
      projectName?: string;
      projectPath?: string;
      title?: string;
    }>;
    conversationSessionSchema.array().parse(autoLinkedConversations);
    const autoLinkedConversation = autoLinkedConversations.find(
      (session) => session.activeRunId === created.run.id && session.projectPath === path.join(baseDir, "repo")
    );
    assert.ok(autoLinkedConversation);
    assert.equal(autoLinkedConversation.origin, "api");
    assert.equal(autoLinkedConversation.projectName, "repo");
    assert.equal(autoLinkedConversation.title, "Coordinate a provider smoke workflow.");

    const autoLinkedConversationResponse = await fetch(`${baseUrl}/coordinator/conversations/${autoLinkedConversation.id}`);
    assert.equal(autoLinkedConversationResponse.status, 200);
    const autoLinkedConversationDetails = (await autoLinkedConversationResponse.json()) as {
      events: Array<{ source: string; type: string; runId?: string; metadata?: { action?: string } }>;
    };
    conversationDetailsSchema.parse(autoLinkedConversationDetails);
    assert.ok(
      autoLinkedConversationDetails.events.some(
        (event) =>
          event.source === "coordinator" &&
          event.type === "run-link" &&
          event.runId === created.run.id &&
          event.metadata?.action === "direct-coordinator-run"
      )
    );

    const conversationEventResponse = await fetch(`${baseUrl}/coordinator/conversations/${conversation.session.id}/events`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        source: "user",
        type: "run-link",
        content: "Link provider smoke run.",
        runId: created.run.id
      })
    });
    assert.equal(conversationEventResponse.status, 201);
    const linkedConversation = (await conversationEventResponse.json()) as {
      session: { activeRunId?: string };
      events: Array<{ type: string; runId?: string }>;
    };
    conversationDetailsSchema.parse(linkedConversation);
    assert.equal(linkedConversation.session.activeRunId, created.run.id);
    assert.ok(linkedConversation.events.some((event) => event.type === "run-link" && event.runId === created.run.id));

    const conversationsResponse = await fetch(`${baseUrl}/coordinator/conversations`);
    assert.equal(conversationsResponse.status, 200);
    const conversations = (await conversationsResponse.json()) as unknown[];
    conversationSessionSchema.array().parse(conversations);
    assert.ok(conversations.length > 0);

    const firstPreferenceEventResponse = await fetch(`${baseUrl}/coordinator/conversations/${conversation.session.id}/events`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        source: "user",
        type: "message",
        content: "I prefer concise coordinator updates and I do not want dashboard work before backend primitives are stable."
      })
    });
    assert.equal(firstPreferenceEventResponse.status, 201);

    const secondPreferenceEventResponse = await fetch(`${baseUrl}/coordinator/conversations/${conversation.session.id}/events`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        source: "user",
        type: "message",
        content: "Always keep high-risk approvals human-owned."
      })
    });
    assert.equal(secondPreferenceEventResponse.status, 201);

    const decisionEventResponse = await fetch(`${baseUrl}/coordinator/conversations/${conversation.session.id}/events`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        source: "user",
        type: "message",
        content: "We decided the next milestone should finish backend primitives before new dashboard polish."
      })
    });
    assert.equal(decisionEventResponse.status, 201);

    const summaryResponse = await fetch(`${baseUrl}/coordinator/conversations/${conversation.session.id}/summary`, {
      method: "POST"
    });
    assert.equal(summaryResponse.status, 201);
    const summary = (await summaryResponse.json()) as {
      conversationId: string;
      memoryRecord: { id: string; scope: string };
      candidates: Array<{ id: string; type: string; content: string; evidenceEventIds: string[]; metadata: { eventCreatedAt?: string; category?: string } }>;
    };
    conversationSummarySchema.parse(summary);
    assert.equal(summary.conversationId, conversation.session.id);
    assert.equal(summary.memoryRecord.scope, "conversation");
    assert.ok(summary.candidates.length >= 2);
    assert.ok(summary.candidates.every((candidate) => candidate.evidenceEventIds.length > 0));
    assert.ok(summary.candidates.every((candidate) => candidate.metadata.eventCreatedAt));
    assert.ok(summary.candidates.some((candidate) => candidate.type === "decision"));

    const repeatedSummaryResponse = await fetch(`${baseUrl}/coordinator/conversations/${conversation.session.id}/summary`, {
      method: "POST"
    });
    assert.equal(repeatedSummaryResponse.status, 201);
    const repeatedSummary = (await repeatedSummaryResponse.json()) as {
      memoryRecord: { id: string };
      candidates: Array<{ id: string }>;
    };
    conversationSummarySchema.parse(repeatedSummary);
    assert.equal(repeatedSummary.memoryRecord.id, summary.memoryRecord.id);
    assert.equal(repeatedSummary.candidates.length, 0);

    const fetchedSummaryResponse = await fetch(`${baseUrl}/coordinator/conversations/${conversation.session.id}/summary`);
    assert.equal(fetchedSummaryResponse.status, 200);
    const fetchedSummary = (await fetchedSummaryResponse.json()) as { memoryRecord: { id: string }; candidates: Array<{ id: string }> };
    conversationSummarySchema.parse(fetchedSummary);
    assert.equal(fetchedSummary.memoryRecord.id, summary.memoryRecord.id);
    assert.ok(fetchedSummary.candidates.length >= summary.candidates.length);

    const contextPreviewResponse = await fetch(`${baseUrl}/memory/context-preview?conversationId=${conversation.session.id}`);
    assert.equal(contextPreviewResponse.status, 200);
    const contextPreview = (await contextPreviewResponse.json()) as {
      includedMemory: Array<{ id: string }>;
      candidateIds: string[];
      estimatedTokens: number;
    };
    memoryContextPreviewSchema.parse(contextPreview);
    assert.ok(contextPreview.includedMemory.some((record) => record.id === preferenceMemory.id));
    assert.ok(contextPreview.candidateIds.includes(summary.candidates[0].id));
    assert.ok(contextPreview.estimatedTokens > 0);

    const memoryReviewResponse = await fetch(`${baseUrl}/memory/review`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        conversationId: conversation.session.id
      })
    });
    assert.equal(memoryReviewResponse.status, 201);
    const memoryReview = (await memoryReviewResponse.json()) as {
      id: string;
      candidateCount: number;
      recommendations: Array<{ action: string; targetId: string }>;
    };
    memoryReviewReportSchema.parse(memoryReview);
    assert.ok(memoryReview.candidateCount >= 2);
    assert.ok(memoryReview.recommendations.some((item) => item.action === "promote-candidate"));

    const firstDuplicate = service.createMemoryRecord({
      type: "guidance",
      scope: "conversation",
      content: "Duplicate memory fixture.",
      conversationId: conversation.session.id,
      tags: ["duplicate-fixture"]
    });
    const secondDuplicate = service.createMemoryRecord({
      type: "guidance",
      scope: "conversation",
      content: "Duplicate memory fixture.",
      conversationId: conversation.session.id,
      tags: ["duplicate-fixture"]
    });
    const duplicateReviewResponse = await fetch(`${baseUrl}/memory/review`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        conversationId: conversation.session.id,
        archiveStale: true
      })
    });
    assert.equal(duplicateReviewResponse.status, 201);
    const duplicateReview = (await duplicateReviewResponse.json()) as { staleMemoryIds: string[]; archivedMemoryIds: string[] };
    memoryReviewReportSchema.parse(duplicateReview);
    assert.ok(duplicateReview.staleMemoryIds.includes(firstDuplicate.id) || duplicateReview.staleMemoryIds.includes(secondDuplicate.id));
    assert.ok(duplicateReview.archivedMemoryIds.length > 0);

    const maintenanceResponse = await fetch(`${baseUrl}/memory/maintenance`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        conversationId: conversation.session.id,
        archiveStale: false
      })
    });
    assert.equal(maintenanceResponse.status, 201);
    const maintenance = (await maintenanceResponse.json()) as { memoryReview: { id: string }; warnings: string[] };
    memoryMaintenanceReportSchema.parse(maintenance);
    assert.ok(maintenance.memoryReview.id);
    assert.ok(maintenance.warnings.some((warning) => warning.includes("already has a current summary")));

    const getMemoryReviewResponse = await fetch(`${baseUrl}/memory/reviews/${memoryReview.id}`);
    assert.equal(getMemoryReviewResponse.status, 200);
    memoryReviewReportSchema.parse(await getMemoryReviewResponse.json());

    const listMemoryReviewsResponse = await fetch(`${baseUrl}/memory/reviews`);
    assert.equal(listMemoryReviewsResponse.status, 200);
    const memoryReviews = (await listMemoryReviewsResponse.json()) as Array<{ id: string }>;
    memoryReviewReportSchema.array().parse(memoryReviews);
    assert.ok(memoryReviews.some((report) => report.id === memoryReview.id));

    const candidatesResponse = await fetch(`${baseUrl}/memory/candidates?conversationId=${conversation.session.id}`);
    assert.equal(candidatesResponse.status, 200);
    const candidates = (await candidatesResponse.json()) as Array<{ id: string; status: string; content: string }>;
    memoryCandidateSchema.array().parse(candidates);
    assert.ok(candidates.some((candidate) => candidate.content.includes("concise coordinator updates")));

    const promoteCandidateResponse = await fetch(`${baseUrl}/memory/candidates/${summary.candidates[0].id}/promote`, {
      method: "POST"
    });
    assert.equal(promoteCandidateResponse.status, 200);
    const promotedMemory = (await promoteCandidateResponse.json()) as { content: string; metadata: { memoryCandidateId?: string } };
    memoryRecordSchema.parse(promotedMemory);
    assert.equal(promotedMemory.metadata.memoryCandidateId, summary.candidates[0].id);

    const rejectCandidateResponse = await fetch(`${baseUrl}/memory/candidates/${summary.candidates[1].id}/reject`, {
      method: "POST"
    });
    assert.equal(rejectCandidateResponse.status, 200);
    const rejectedCandidate = (await rejectCandidateResponse.json()) as { status: string };
    memoryCandidateSchema.parse(rejectedCandidate);
    assert.equal(rejectedCandidate.status, "rejected");

    const audioResponse = await fetch(`${baseUrl}/audio-sessions`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        conversationId: conversation.session.id,
        mode: "realtime-audio",
        provider: "openai-realtime",
        model: "gpt-realtime",
        voice: "alloy"
      })
    });
    assert.equal(audioResponse.status, 201);
    const audio = (await audioResponse.json()) as { session: { id: string; status: string; model?: string }; events: Array<{ type: string }> };
    audioSessionDetailsSchema.parse(audio);
    assert.equal(audio.session.status, "active");
    assert.equal(audio.session.model, "gpt-realtime");
    assert.equal(audio.events[0].type, "session-started");

    const transcriptResponse = await fetch(`${baseUrl}/audio-sessions/${audio.session.id}/events`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        type: "input-transcript",
        source: "user",
        content: "Start the provider smoke workflow."
      })
    });
    assert.equal(transcriptResponse.status, 201);
    const transcriptAudio = (await transcriptResponse.json()) as { events: Array<{ type: string; content: string }> };
    assert.ok(transcriptAudio.events.some((event) => event.type === "input-transcript" && event.content.includes("provider smoke")));

    const sttResponse = await fetch(`${baseUrl}/audio-sessions/${audio.session.id}/transcriptions`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        audioPath: path.join(baseDir, "meeting.wav"),
        transcript: "Remember that I prefer local STT before realtime audio.",
        language: "en",
        provider: "whisper"
      })
    });
    assert.equal(sttResponse.status, 201);
    const stt = (await sttResponse.json()) as { status: string; requestEvent: { type: string }; transcriptEvent?: { type: string } };
    audioTranscriptionResultSchema.parse(stt);
    assert.equal(stt.status, "recorded");
    assert.equal(stt.requestEvent.type, "transcription-requested");
    assert.equal(stt.transcriptEvent?.type, "input-transcript");

    const transcriptConversationResponse = await fetch(`${baseUrl}/coordinator/conversations/${conversation.session.id}`);
    assert.equal(transcriptConversationResponse.status, 200);
    const transcriptConversation = (await transcriptConversationResponse.json()) as { events: Array<{ type: string; source: string }> };
    assert.ok(transcriptConversation.events.some((event) => event.type === "transcript" && event.source === "audio"));

    const audioSessionsResponse = await fetch(`${baseUrl}/audio-sessions`);
    assert.equal(audioSessionsResponse.status, 200);
    const audioSessions = (await audioSessionsResponse.json()) as unknown[];
    audioSessionSchema.array().parse(audioSessions);
    assert.ok(audioSessions.length > 0);

    const endedAudioResponse = await fetch(`${baseUrl}/audio-sessions/${audio.session.id}/end`, {
      method: "POST"
    });
    assert.equal(endedAudioResponse.status, 200);
    const endedAudio = (await endedAudioResponse.json()) as { session: { status: string } };
    assert.equal(endedAudio.session.status, "ended");

    const planResponse = await fetch(`${baseUrl}/runs/${created.run.id}/delegation-plan`);
    assert.equal(planResponse.status, 200);
    const plan = (await planResponse.json()) as { coordinatorProfile: { approvalAuthority: string }; tasks: Array<{ role: string }> };
    assert.equal(plan.coordinatorProfile.approvalAuthority, "none");
    assert.equal(plan.tasks[0].role, "provider-smoke");

    const sessionsResponse = await fetch(`${baseUrl}/runs/${created.run.id}/task-sessions`);
    assert.equal(sessionsResponse.status, 200);
    const sessions = (await sessionsResponse.json()) as Array<{ id: string; status: string }>;
    assert.ok(sessions.length > 0);
    assert.equal(sessions[0].status, "planned");

    const guidanceResponse = await fetch(`${baseUrl}/task-sessions/${sessions[0].id}/guidance`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        instruction: "Use this as an API steering fixture."
      })
    });
    assert.equal(guidanceResponse.status, 201);
    const guided = (await guidanceResponse.json()) as { events: Array<{ instruction: string }> };
    assert.equal(guided.events[0].instruction, "Use this as an API steering fixture.");

    const sessionResponse = await fetch(`${baseUrl}/task-sessions/${sessions[0].id}`);
    assert.equal(sessionResponse.status, 200);
    const session = (await sessionResponse.json()) as { session: { id: string }; events: Array<{ consumed: boolean }> };
    taskSessionDetailsSchema.parse(session);
    assert.equal(session.session.id, sessions[0].id);
    assert.equal(session.events[0].consumed, false);

    const reportResponse = await fetch(`${baseUrl}/runs/${created.run.id}/coordinator-report`, {
      method: "POST"
    });
    assert.equal(reportResponse.status, 200);
    const report = (await reportResponse.json()) as { runId: string; recommendedNextAction: string };
    assert.equal(report.runId, created.run.id);
    assert.match(report.recommendedNextAction, /Continue|Review|Inspect/);

    const memoryResponse = await fetch(`${baseUrl}/memory?runId=${created.run.id}`);
    assert.equal(memoryResponse.status, 200);
    const runMemory = (await memoryResponse.json()) as Array<{ type: string; content: string; runId?: string }>;
    memoryRecordSchema.array().parse(runMemory);
    assert.ok(runMemory.some((record) => record.type === "run-summary" && record.runId === created.run.id));

    const createMemoryResponse = await fetch(`${baseUrl}/memory`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        type: "user-preference",
        scope: "conversation",
        content: "Prefer concise coordinator updates.",
        conversationId: conversation.session.id,
        tags: ["preference", "coordinator"]
      })
    });
    assert.equal(createMemoryResponse.status, 201);
    const createdMemory = (await createMemoryResponse.json()) as { id: string; conversationId?: string };
    memoryRecordSchema.parse(createdMemory);
    assert.equal(createdMemory.conversationId, conversation.session.id);

    const searchedMemoryResponse = await fetch(`${baseUrl}/memory?query=concise`);
    assert.equal(searchedMemoryResponse.status, 200);
    const searchedMemory = (await searchedMemoryResponse.json()) as Array<{ id: string }>;
    assert.ok(searchedMemory.some((record) => record.id === createdMemory.id));

    const archivedMemoryResponse = await fetch(`${baseUrl}/memory/${createdMemory.id}/archive`, {
      method: "POST"
    });
    assert.equal(archivedMemoryResponse.status, 200);
    const archivedMemory = (await archivedMemoryResponse.json()) as { status: string };
    assert.equal(archivedMemory.status, "archived");

    const commandCenterResponse = await fetch(`${baseUrl}/coordinator/command-center`);
    assert.equal(commandCenterResponse.status, 200);
    const commandCenter = (await commandCenterResponse.json()) as {
      activeRuns: Array<{
        run: { id: string };
        humanFeedback: {
          status: string;
          summary: string;
          nextAction: string;
          statusEvent: { schemaVersion: string; source: string; phase: string; state: string; label: string; runId?: string };
          artifactLinks: Array<{ label: string; path: string }>;
          taskSessionIds: string[];
        };
        taskSessionCounts: { planned: number };
        taskSessionProgress: { total: number };
      }>;
      queue: { pending: number };
    };
    commandCenterSnapshotSchema.parse(commandCenter);
    const commandCenterRun = commandCenter.activeRuns.find((row) => row.run.id === created.run.id);
    assert.ok(commandCenterRun);
    assert.ok(commandCenterRun.taskSessionCounts.planned > 0);
    assert.ok(commandCenterRun.taskSessionProgress.total > 0);
    assert.equal(commandCenterRun.humanFeedback.status, "queued");
    assert.equal(commandCenterRun.humanFeedback.statusEvent.schemaVersion, "aegis.runtime-status.v1");
    assert.equal(commandCenterRun.humanFeedback.statusEvent.source, "workflow");
    assert.equal(commandCenterRun.humanFeedback.statusEvent.phase, "run");
    assert.equal(commandCenterRun.humanFeedback.statusEvent.state, "started");
    assert.equal(commandCenterRun.humanFeedback.statusEvent.runId, created.run.id);
    assert.match(commandCenterRun.humanFeedback.summary, /running|complete|planned|task sessions|queued/i);
    assert.equal(commandCenterRun.humanFeedback.nextAction, "");
    assert.ok(commandCenterRun.humanFeedback.artifactLinks.some((artifact) => artifact.path === "coordinator/delegation-plan.json"));
    assert.ok(commandCenterRun.humanFeedback.taskSessionIds.length > 0);

    const workspaceResponse = await fetch(`${baseUrl}/runs/${created.run.id}/workspace`);
    assert.equal(workspaceResponse.status, 200);
    const workspace = (await workspaceResponse.json()) as {
      run: { id: string };
      taskSessions: Array<{ session: { id: string }; dispatch: { dispatchReason: string; dependencyRollup: { ready: boolean } }; progress: { percent: number } }>;
      progress: { taskSessions: { total: number } };
      artifacts: { byPurpose: { coordinator: string[] }; index: Array<{ path: string; sha256: string }> };
      auditSummary: { taskSessionCount: number };
    };
    runWorkspaceSnapshotSchema.parse(workspace);
    assert.equal(workspace.run.id, created.run.id);
    assert.ok(workspace.taskSessions.some((session) => session.dispatch.dispatchReason === "delegation-plan"));
    assert.ok(workspace.taskSessions.some((session) => session.dispatch.dependencyRollup.ready));
    assert.ok(workspace.taskSessions.every((session) => session.progress.percent >= 0));
    assert.ok(workspace.progress.taskSessions.total > 0);
    assert.ok(workspace.artifacts.byPurpose.coordinator.includes("coordinator/delegation-plan.json"));
    assert.ok(workspace.artifacts.index.some((artifact) => artifact.path === "coordinator/delegation-plan.json" && artifact.sha256.length === 64));
    assert.equal(workspace.auditSummary.taskSessionCount, workspace.taskSessions.length);

    const artifactIndexResponse = await fetch(`${baseUrl}/runs/${created.run.id}/artifact-index`);
    assert.equal(artifactIndexResponse.status, 200);
    const artifactIndex = (await artifactIndexResponse.json()) as {
      artifacts: Array<{ path: string; purpose: string; previewType: string; sha256: string }>;
      byPurpose: { coordinator: Array<{ path: string }> };
    };
    artifactIndexSnapshotSchema.parse(artifactIndex);
    assert.ok(artifactIndex.artifacts.some((artifact) => artifact.path === "coordinator/delegation-plan.json" && artifact.purpose === "coordinator"));
    assert.ok(artifactIndex.artifacts.every((artifact) => artifact.sha256.length === 64));
    assert.ok(artifactIndex.byPurpose.coordinator.length > 0);

    const auditViewResponse = await fetch(`${baseUrl}/runs/${created.run.id}/audit-view`);
    assert.equal(auditViewResponse.status, 200);
    const auditView = (await auditViewResponse.json()) as {
      run: { id: string };
      coordinator: { taskSessionCounts: { planned: number }; reportCount: number };
      narrative: Array<{ type: string; summary: string }>;
      artifactHashes: Array<{ path: string; sha256: string }>;
      integrity: { artifactCount: number };
    };
    auditViewSnapshotSchema.parse(auditView);
    assert.equal(auditView.run.id, created.run.id);
    assert.ok(auditView.coordinator.taskSessionCounts.planned > 0);
    assert.ok(auditView.coordinator.reportCount > 0);
    assert.ok(auditView.narrative.some((entry) => entry.type === "coordinator.plan_created"));
    assert.ok(auditView.artifactHashes.some((artifact) => artifact.path === "coordinator/delegation-plan.json" && artifact.sha256.length === 64));
    assert.equal(auditView.integrity.artifactCount, auditView.artifactHashes.length);

    const approvalQueueResponse = await fetch(`${baseUrl}/approvals/queue`);
    assert.equal(approvalQueueResponse.status, 200);
    const approvalQueue = (await approvalQueueResponse.json()) as { pendingCount: number; pending: unknown[] };
    approvalQueueSnapshotSchema.parse(approvalQueue);
    assert.equal(approvalQueue.pendingCount, 0);
    assert.deepEqual(approvalQueue.pending, []);
  } finally {
    await closeServer(server);
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
