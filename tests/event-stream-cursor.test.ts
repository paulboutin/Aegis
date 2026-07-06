import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { HarnessService } from "../src/orchestrator";
import { aegisRuntimeStatusEventSchema, conversationRuntimeEventRecordSchema, liveEventSchema } from "../src/shared/contracts";
import { buildAegisRuntimeStatusEvent } from "../src/shared/runtime-status-contract";
import { closeApiFixture, createApiFixture, createApiTestBaseDir } from "./api-fixture";

async function createTraceProducingRun(service: HarnessService, baseDir: string, goal: string): Promise<void> {
  await service.createRun({
    workflowTemplateId: "provider-smoke",
    goal,
    repoPath: path.join(baseDir, "repo"),
    verifier: {
      command: ["node", "-e", "process.exit(0)"]
    }
  });
}

async function readTraceEvent(baseUrl: string, options: { lastEventId?: number; cursor?: number } = {}): Promise<{
  cursor: number;
  payload: unknown;
  raw: string;
}> {
  const abort = new AbortController();
  const headers: Record<string, string> = {};
  if (options.lastEventId !== undefined) {
    headers["last-event-id"] = String(options.lastEventId);
  }
  const url = new URL(`${baseUrl}/events`);
  if (options.cursor !== undefined) {
    url.searchParams.set("cursor", String(options.cursor));
  }
  const response = await fetch(url, {
    headers,
    signal: abort.signal
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /text\/event-stream/);
  const reader = response.body?.getReader();
  assert.ok(reader);

  try {
    const { raw, block: traceBlock } = await readSseEventBlock(reader, "trace", "trace event");
    const idLine = traceBlock.split("\n").find((line) => line.startsWith("id: "));
    const dataLine = traceBlock.split("\n").find((line) => line.startsWith("data: "));
    assert.ok(idLine);
    assert.ok(dataLine);
    const cursor = Number(idLine.slice("id: ".length));
    assert.ok(Number.isInteger(cursor) && cursor > 0);
    const payload = JSON.parse(dataLine.slice("data: ".length)) as unknown;
    liveEventSchema.parse(payload);
    return { cursor, payload, raw };
  } finally {
    abort.abort();
  }
}

async function readRuntimeEvent(
  baseUrl: string,
  conversationId: string,
  afterOpen?: () => void,
  options: { cursor?: number; lastEventId?: number } = {}
): Promise<{
  cursor: number;
  payload: unknown;
  raw: string;
}> {
  const abort = new AbortController();
  const url = new URL(`${baseUrl}/coordinator/conversations/${encodeURIComponent(conversationId)}/runtime-events/stream`);
  if (options.cursor !== undefined) {
    url.searchParams.set("cursor", String(options.cursor));
  } else if (options.lastEventId === undefined) {
    url.searchParams.set("cursor", "latest");
  }
  const headers: Record<string, string> = {};
  if (options.lastEventId !== undefined) {
    headers["last-event-id"] = String(options.lastEventId);
  }
  const response = await fetch(url, {
    headers,
    signal: abort.signal
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /text\/event-stream/);
  const reader = response.body?.getReader();
  assert.ok(reader);
  afterOpen?.();

  try {
    const { raw, block: runtimeBlock } = await readSseEventBlock(reader, "conversation-runtime-event", "runtime event");
    const idLine = runtimeBlock.split("\n").find((line) => line.startsWith("id: "));
    const dataLine = runtimeBlock.split("\n").find((line) => line.startsWith("data: "));
    assert.ok(idLine);
    assert.ok(dataLine);
    const cursor = Number(idLine.slice("id: ".length));
    assert.ok(Number.isInteger(cursor) && cursor > 0);
    const payload = JSON.parse(dataLine.slice("data: ".length)) as unknown;
    liveEventSchema.parse(payload);
    return { cursor, payload, raw };
  } finally {
    abort.abort();
  }
}

async function readSseEventBlock(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  eventName: string,
  label: string
): Promise<{ raw: string; block: string }> {
  const decoder = new TextDecoder();
  let raw = "";
  const startedAt = Date.now();
  while (true) {
    const block = raw
      .split(/\n\n/)
      .find((candidate) => {
        const lines = candidate.split("\n");
        return lines.some((line) => line === `event: ${eventName}`) &&
          lines.some((line) => line.startsWith("data: "));
      });
    if (block) {
      return { raw, block };
    }
    if (Date.now() - startedAt > 5000) {
      throw new Error(`Timed out waiting for ${label}. Received:\n${raw}`);
    }
    const chunk = await reader.read();
    assert.equal(chunk.done, false);
    raw += decoder.decode(chunk.value, { stream: true });
  }
}

test("trace events expose increasing cursors for resumable reads", async () => {
  const baseDir = await createApiTestBaseDir("agent-harness-event-stream-");
  const fixture = await createApiFixture(baseDir);

  try {
    await createTraceProducingRun(fixture.service, baseDir, "Emit trace events for cursor replay.");

    const records = fixture.service.listTraceEventsAfterCursor(0, 100);
    assert.ok(records.length > 1);
    assert.equal(fixture.service.getLatestTraceCursor(), records.at(-1)?.cursor);
    for (let index = 1; index < records.length; index += 1) {
      assert.ok(records[index].cursor > records[index - 1].cursor);
    }

    const first = records[0];
    const afterFirst = fixture.service.listTraceEventsAfterCursor(first.cursor, 100);
    assert.equal(afterFirst.some((record) => record.event.id === first.event.id), false);
    assert.equal(afterFirst[0].cursor, records[1].cursor);
  } finally {
    await closeApiFixture(fixture);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("event stream cursor=latest starts after existing trace history", async () => {
  const baseDir = await createApiTestBaseDir("agent-harness-event-stream-");
  const fixture = await createApiFixture(baseDir);

  try {
    await createTraceProducingRun(fixture.service, baseDir, "Existing trace history should not replay.");
    const latestBefore = fixture.service.getLatestTraceCursor();
    const abort = new AbortController();
    const response = await fetch(`${fixture.baseUrl}/events?cursor=latest`, {
      signal: abort.signal
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") ?? "", /text\/event-stream/);
    const reader = response.body?.getReader();
    assert.ok(reader);

    await createTraceProducingRun(fixture.service, baseDir, "Future trace should stream after latest cursor.");
    const decoder = new TextDecoder();
    let raw = "";
    const startedAt = Date.now();
    try {
      while (!raw.includes("event: trace")) {
        if (Date.now() - startedAt > 5000) {
          throw new Error(`Timed out waiting for post-latest trace event. Received:\n${raw}`);
        }
        const chunk = await reader.read();
        assert.equal(chunk.done, false);
        raw += decoder.decode(chunk.value, { stream: true });
      }
    } finally {
      abort.abort();
    }

    const traceBlock = raw
      .split("\n\n")
      .find((block) => block.includes("event: trace"));
    assert.ok(traceBlock);
    const idLine = traceBlock.split("\n").find((line) => line.startsWith("id: "));
    assert.ok(idLine);
    assert.ok(Number(idLine.slice("id: ".length)) > latestBefore);
  } finally {
    await closeApiFixture(fixture);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("event stream sends SSE cursor ids and honors Last-Event-ID", async () => {
  const baseDir = await createApiTestBaseDir("agent-harness-event-stream-");
  const fixture = await createApiFixture(baseDir);

  try {
    await createTraceProducingRun(fixture.service, baseDir, "Emit trace events for SSE replay.");

    const firstStreamEvent = await readTraceEvent(fixture.baseUrl);
    const firstPayload = firstStreamEvent.payload as { id: string; cursor?: number };
    assert.equal(firstPayload.cursor, firstStreamEvent.cursor);

    const resumedEvent = await readTraceEvent(fixture.baseUrl, {
      lastEventId: firstStreamEvent.cursor
    });
    const resumedPayload = resumedEvent.payload as { id: string; cursor?: number };
    assert.ok(resumedEvent.cursor > firstStreamEvent.cursor);
    assert.notEqual(resumedPayload.id, firstPayload.id);
  } finally {
    await closeApiFixture(fixture);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("conversation runtime events support catch-up and conversation-scoped SSE", async () => {
  const baseDir = await createApiTestBaseDir("agent-harness-event-stream-");
  const fixture = await createApiFixture(baseDir);

  try {
    const conversation = fixture.service.createConversationSession({
      origin: "dashboard",
      title: "Runtime stream test"
    });

    const existing = fixture.service.recordConversationRuntimeEvent(conversation.session.id, {
      kind: "coordinator.turn.started",
      status: "started",
      title: "Coordinator started",
      summary: "Existing runtime event.",
      payload: {
        source: "test"
      }
    });
    const recordsResponse = await fetch(
      `${fixture.baseUrl}/coordinator/conversations/${encodeURIComponent(conversation.session.id)}/runtime-events?cursor=0`
    );
    assert.equal(recordsResponse.status, 200);
    const records = (await recordsResponse.json()) as unknown[];
    assert.equal(records.length, 1);
    const parsedRecord = conversationRuntimeEventRecordSchema.parse(records[0]);
    assert.equal(parsedRecord.event.id, existing.id);
    const parsedStatusEvent = aegisRuntimeStatusEventSchema.parse(parsedRecord.event.payload.statusEvent);
    assert.equal(parsedStatusEvent.schemaVersion, "aegis.runtime-status.v1");
    assert.equal(parsedStatusEvent.source, "coordinator");
    assert.equal(parsedStatusEvent.phase, "turn");
    assert.equal(parsedStatusEvent.state, "started");
    assert.equal(parsedStatusEvent.label, "Inspecting request");

    const missingDiscovery = fixture.service.recordConversationRuntimeEvent(conversation.session.id, {
      kind: "tool.failed",
      status: "failed",
      title: "Tool failed: repo.list-files",
      summary: "ENOENT: no such file or directory",
      payload: {
        tool: "repo.list-files",
        target: "packages/web",
        error: "ENOENT: no such file or directory"
      }
    });
    const missingDiscoveryStatus = aegisRuntimeStatusEventSchema.parse(missingDiscovery.payload.statusEvent);
    assert.equal(missingDiscoveryStatus.source, "tool");
    assert.equal(missingDiscoveryStatus.phase, "file-probe");
    assert.equal(missingDiscoveryStatus.state, "info");
    assert.equal(missingDiscoveryStatus.label, "File not found: packages/web");

    const latestBefore = fixture.service.getLatestConversationRuntimeEventCursor(conversation.session.id);
    let futureId = "";
    const streamed = await readRuntimeEvent(fixture.baseUrl, conversation.session.id, () => {
      const future = fixture.service.recordConversationRuntimeEvent(conversation.session.id, {
        kind: "coordinator.turn.completed",
        status: "completed",
        title: "Coordinator completed",
        summary: "Future runtime event.",
        payload: {
          source: "test"
        }
      });
      futureId = future.id;
    });
    const streamedPayload = streamed.payload as { cursor?: number; data?: { id?: string } };
    assert.ok(streamed.cursor > latestBefore);
    assert.equal(streamedPayload.data?.id, futureId);
    const futureEvent = fixture.service
      .listConversationRuntimeEventsAfterCursor(conversation.session.id, latestBefore, 100)
      .find((record) => record.event.id === futureId)?.event;
    assert.ok(futureEvent);
    const futureStatusEvent = aegisRuntimeStatusEventSchema.parse(futureEvent.payload.statusEvent);
    assert.equal(futureStatusEvent.source, "coordinator");
    assert.equal(futureStatusEvent.phase, "turn");
    assert.equal(futureStatusEvent.label, "Coordinator response ready");

    let reconnectEventId = "";
    const reconnected = await readRuntimeEvent(
      fixture.baseUrl,
      conversation.session.id,
      () => {
        const reconnectEvent = fixture.service.recordConversationRuntimeEvent(conversation.session.id, {
          kind: "coordinator.tool.completed",
          status: "completed",
          title: "Tool completed",
          summary: "Runtime reconnect event.",
          payload: {
            source: "test"
          }
        });
        reconnectEventId = reconnectEvent.id;
      },
      { lastEventId: streamed.cursor }
    );
    const reconnectPayload = reconnected.payload as { data?: { id?: string } };
    assert.equal(reconnectPayload.data?.id, reconnectEventId);
  } finally {
    await closeApiFixture(fixture);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("run trace events are mirrored into linked conversation runtime events", async () => {
  const baseDir = await createApiTestBaseDir("agent-harness-event-stream-");
  const fixture = await createApiFixture(baseDir);

  try {
    const conversation = fixture.service.createConversationSession({
      origin: "dashboard",
      title: "Trace bridge test"
    });
    const run = await fixture.service.createQueuedRun({
      workflowTemplateId: "provider-smoke",
      goal: "Trace bridge run",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });
    fixture.service.appendConversationEvent(conversation.session.id, {
      source: "coordinator",
      type: "run-link",
      content: "Linked run.",
      runId: run.run.id,
      metadata: {
        action: "test-run-link"
      }
    });

    const trace = (fixture.service as unknown as {
      dependencies: {
        trace: {
          record(runId: string, type: string, actor: string, payload: Record<string, unknown>, taskId?: string): unknown;
        };
      };
    }).dependencies.trace;
    trace.record(run.run.id, "artifact.written", "workspace", {
      path: "work/result.md"
    });

    const records = fixture.service.listConversationRuntimeEventsAfterCursor(conversation.session.id, 0, 100);
    const artifactEvent = records.find((record) => record.event.kind === "artifact.written" && record.event.summary === "work/result.md")?.event;
    assert.ok(artifactEvent);
    const artifactStatusEvent = aegisRuntimeStatusEventSchema.parse(artifactEvent.payload.statusEvent);
    assert.equal(artifactStatusEvent.source, "workflow");
    assert.equal(artifactStatusEvent.phase, "artifact");
    assert.equal(artifactStatusEvent.state, "completed");
    assert.equal(artifactStatusEvent.label, "Artifact written");
    assert.equal(artifactStatusEvent.target, "work/result.md");

    trace.record(run.run.id, "model.called", "worker", {
      provider: "codex",
      model: "gpt-5.4-mini",
      promptKind: "coding-implementation"
    });
    const modelRecords = fixture.service.listConversationRuntimeEventsAfterCursor(conversation.session.id, 0, 100);
    const modelEvent = modelRecords.find((record) => record.event.kind === "model.called")?.event;
    assert.ok(modelEvent);
    const modelStatusEvent = aegisRuntimeStatusEventSchema.parse(modelEvent.payload.statusEvent);
    assert.equal(modelStatusEvent.source, "model");
    assert.equal(modelStatusEvent.phase, "model-call");
    assert.equal(modelStatusEvent.state, "started");
    assert.equal(modelStatusEvent.label, "Drafting code changes");

    trace.record(run.run.id, "tool.completed", "worker", {
      tool: "workspace.gitDiff",
      summary: "Loaded git diff preview."
    });
    const gitDiffRecords = fixture.service.listConversationRuntimeEventsAfterCursor(conversation.session.id, 0, 100);
    const gitDiffEvent = gitDiffRecords.find((record) => record.event.kind === "tool.completed" && record.event.summary === "Loaded git diff preview.")?.event;
    assert.ok(gitDiffEvent);
    const gitDiffStatusEvent = aegisRuntimeStatusEventSchema.parse(gitDiffEvent.payload.statusEvent);
    assert.equal(gitDiffStatusEvent.source, "tool");
    assert.equal(gitDiffStatusEvent.phase, "tool");
    assert.equal(gitDiffStatusEvent.state, "completed");
    assert.equal(gitDiffStatusEvent.label, "Checked workspace changes");

    const directGitDiffStatusEvent = aegisRuntimeStatusEventSchema.parse(buildAegisRuntimeStatusEvent({
      kind: "workspace.gitDiff.completed",
      status: "completed",
      title: "workspace.gitDiff completed",
      summary: "Loaded git diff preview."
    }));
    assert.equal(directGitDiffStatusEvent.source, "tool");
    assert.equal(directGitDiffStatusEvent.phase, "workspace");
    assert.equal(directGitDiffStatusEvent.state, "completed");
    assert.equal(directGitDiffStatusEvent.label, "Checked workspace changes");

    const researchQueuedStatusEvent = aegisRuntimeStatusEventSchema.parse(buildAegisRuntimeStatusEvent({
      kind: "run.queued",
      status: "started",
      title: "Run queued",
      summary: "Queued research-memo run run_research."
    }, {
      workflowTemplateId: "research-memo"
    }));
    assert.equal(researchQueuedStatusEvent.source, "workflow");
    assert.equal(researchQueuedStatusEvent.phase, "queue");
    assert.equal(researchQueuedStatusEvent.label, "Run queued");
    assert.equal(researchQueuedStatusEvent.detail, "A research-memo workflow run was queued.");

    trace.record(run.run.id, "job.started", "stage-worker", {
      stage: "finalize",
      attempt: 1
    });
    const finalizeRecords = fixture.service.listConversationRuntimeEventsAfterCursor(conversation.session.id, 0, 100);
    const finalizeEvent = finalizeRecords.find((record) => record.event.kind === "job.started" && record.event.summary === "Applying the approved patch.")?.event;
    assert.ok(finalizeEvent);
    const finalizeStatusEvent = aegisRuntimeStatusEventSchema.parse(finalizeEvent.payload.statusEvent);
    assert.equal(finalizeStatusEvent.source, "workflow");
    assert.equal(finalizeStatusEvent.phase, "job");
    assert.equal(finalizeStatusEvent.state, "started");
    assert.equal(finalizeStatusEvent.label, "Applying approved patch");
    assert.equal(finalizeStatusEvent.detail, "Applying the approved patch.");

    trace.record(run.run.id, "tool.failed", "worker", {
      tool: "repo.read-text",
      target: "tsconfig.json",
      error: "ENOENT: no such file or directory"
    });
    trace.record(run.run.id, "tool.failed", "worker", {
      tool: "workspace.read-artifact",
      target: "work/proposed-edits.json",
      error: "ENOENT: no such file or directory"
    });
    trace.record(run.run.id, "tool.failed", "worker", {
      tool: "repo.read-text",
      target: "src/required-config.ts",
      error: "ENOENT: no such file or directory"
    });
    const missingFileRecords = fixture.service.listConversationRuntimeEventsAfterCursor(conversation.session.id, 0, 100);
    const tsconfigProbeEvent = missingFileRecords.find((record) => record.event.kind === "tool.probe_missed" && record.event.summary.includes("tsconfig.json"))?.event;
    assert.ok(tsconfigProbeEvent);
    assert.equal(tsconfigProbeEvent.status, "info");
    assert.equal(tsconfigProbeEvent.title, "File not found: tsconfig.json");
    const tsconfigProbeStatusEvent = aegisRuntimeStatusEventSchema.parse(tsconfigProbeEvent.payload.statusEvent);
    assert.equal(tsconfigProbeStatusEvent.source, "tool");
    assert.equal(tsconfigProbeStatusEvent.phase, "file-probe");
    assert.equal(tsconfigProbeStatusEvent.state, "info");
    assert.equal(tsconfigProbeStatusEvent.label, "File not found: tsconfig.json");
    assert.equal(tsconfigProbeStatusEvent.target, "tsconfig.json");

    const proposalProbeEvent = missingFileRecords.find((record) => record.event.kind === "tool.probe_missed" && record.event.summary.includes("work/proposed-edits.json"))?.event;
    assert.ok(proposalProbeEvent);
    assert.equal(proposalProbeEvent.status, "info");
    const proposalProbeStatusEvent = aegisRuntimeStatusEventSchema.parse(proposalProbeEvent.payload.statusEvent);
    assert.equal(proposalProbeStatusEvent.phase, "file-probe");
    assert.equal(proposalProbeStatusEvent.state, "info");
    assert.equal(proposalProbeStatusEvent.target, "work/proposed-edits.json");

    const requiredFileFailure = missingFileRecords.find((record) => record.event.kind === "tool.failed" && record.event.summary.includes("ENOENT"))?.event;
    assert.ok(requiredFileFailure);
    assert.equal(requiredFileFailure.status, "failed");
    assert.equal(requiredFileFailure.title, "Tool failed: repo.read-text");
  } finally {
    await closeApiFixture(fixture);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
