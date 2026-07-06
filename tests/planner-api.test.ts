import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { createApiServer } from "../src/api/server";
import { HarnessService } from "../src/orchestrator";
import {
  PlannerArtifactRecord,
  PlannerRefreshRun,
  plannerArtifactRecordSchema,
  plannerArtifactSearchResultSchema,
  plannerAskResponseSchema,
  plannerCalendarActionResponseSchema,
  plannerConflictSchema,
  plannerConflictSuppressionSchema,
  plannerPendingCountsSchema,
  plannerRefreshRunSchema,
  plannerRetrievalStatusSchema,
  plannerSettingsSchema,
  plannerSourceCapabilitySchema,
  plannerSourceStatusSchema,
  plannerTaskSchema
} from "../src/planner";
import { closeServer, listen } from "./http-server-fixture";

test("planner API refreshes Gmail and exposes artifact list, detail, and pending counts", async () => {
  const routeSource = await fs.readFile(path.resolve(process.cwd(), "src/api/routes/planner.ts"), "utf8");
  assert.match(routeSource, /POST \/planner\/refresh/);
  assert.match(routeSource, /GET \/planner\/artifacts/);
  assert.match(routeSource, /POST \/planner\/calendar-actions\/execute/);
  assert.match(routeSource, /POST \/planner\/tasks\/_bulk\/schedule/);

  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-planner-api-"));
  await prepareApiBaseDir(baseDir);
  const tokenServer = http.createServer((_request, response) => {
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({
      access_token: "gmail-token",
      refresh_token: "refresh-token",
      token_type: "Bearer",
      scope: "https://www.googleapis.com/auth/gmail.readonly",
      expires_in: 3600
    }));
  });
  const gmailServer = http.createServer((request, response) => {
    assert.equal(request.headers.authorization, "Bearer gmail-token");
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    response.setHeader("content-type", "application/json");
    if (url.pathname === "/gmail/v1/users/me/messages") {
      assert.equal(url.searchParams.get("q"), "after:2026/05/01 before:2026/05/24");
      response.end(JSON.stringify({
        messages: [{ id: "msg-1", threadId: "thread-1" }],
        resultSizeEstimate: 1
      }));
      return;
    }
    if (url.pathname === "/gmail/v1/users/me/messages/msg-1") {
      response.end(JSON.stringify({
        id: "msg-1",
        threadId: "thread-1",
        labelIds: ["INBOX"],
        internalDate: "1778792064000",
        historyId: "hist-1",
        snippet: "Review the launch plan.",
        payload: {
          mimeType: "text/plain",
          headers: [
            { name: "From", value: "Jordan <jordan@example.com>" },
            { name: "To", value: "agent@example.com" },
            { name: "Date", value: "Thu, 14 May 2026 13:54:24 -0700" },
            { name: "Subject", value: "Launch plan" }
          ],
          body: {
            data: encodeBase64Url("Please review the launch plan before Friday.")
          }
        }
      }));
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ error: "not found" }));
  });
  let server: http.Server | undefined;
  let service: HarnessService | undefined;
  try {
    const tokenEndpoint = await listen(tokenServer);
    const gmailBaseUrl = await listen(gmailServer);
    const fixture = await createApiServer(baseDir, { validateContracts: true });
    server = fixture.server;
    service = fixture.service;
    const apiBaseUrl = await listen(server);
    const start = await service.startOAuthAuthorization({
      connectorId: "gmail",
      clientId: "client-id",
      clientSecret: "client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      authorizationEndpoint: "https://accounts.example.test/oauth",
      tokenEndpoint,
      scopes: ["https://www.googleapis.com/auth/gmail.readonly"],
      metadata: {
        apiBaseUrl: gmailBaseUrl
      }
    });
    const connected = await service.completeOAuthAuthorization({
      state: start.account.state,
      code: "auth-code",
      accountEmail: "agent@example.com"
    });

    const refreshResponse = await fetch(`${apiBaseUrl}/planner/refresh`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        sources: ["gmail"],
        accountId: connected.id,
        startDate: "2026-05-01T00:00:00.000Z",
        endDate: "2026-05-24T00:00:00.000Z"
      })
    });
    const runs = plannerRefreshRunSchema.array().parse(await responseJson(refreshResponse, 200)) satisfies PlannerRefreshRun[];
    assert.equal(runs.length, 1);
    assert.equal(runs[0]?.processedCount, 1);
    assert.equal(runs[0]?.skippedCount, 0);

    const pendingResponse = await fetch(`${apiBaseUrl}/planner/refresh/pending?source=gmail&accountId=${encodeURIComponent(connected.id)}&startDate=2026-05-01T00%3A00%3A00.000Z&endDate=2026-05-24T00%3A00%3A00.000Z`);
    const pending = plannerPendingCountsSchema.parse(await responseJson(pendingResponse, 200));
    assert.equal(pending.total, 1);
    assert.equal(pending.sources.gmail, 1);

    const statusResponse = await fetch(`${apiBaseUrl}/planner/sources/status?source=gmail&accountId=${encodeURIComponent(connected.id)}&startDate=2026-05-01T00%3A00%3A00.000Z&endDate=2026-05-24T00%3A00%3A00.000Z`);
    const statuses = plannerSourceStatusSchema.array().parse(await responseJson(statusResponse, 200));
    assert.equal(statuses.length, 1);
    assert.equal(statuses[0]?.source, "gmail");
    assert.equal(statuses[0]?.connected, true);
    assert.equal(statuses[0]?.pendingCount, 1);
    assert.equal(statuses[0]?.lastRefreshRun?.status, "completed");
    assert.equal((statuses[0]?.lastSuccessfulRefresh as { force?: unknown } | undefined)?.force, false);

    const listResponse = await fetch(`${apiBaseUrl}/planner/artifacts?source=gmail&accountId=${encodeURIComponent(connected.id)}&query=launch`);
    const artifacts = plannerArtifactRecordSchema.array().parse(await responseJson(listResponse, 200)) satisfies PlannerArtifactRecord[];
    assert.equal(artifacts.length, 1);
    assert.equal(artifacts[0]?.title, "Launch plan");
    assert.equal(artifacts[0]?.sourceData.threadId, "thread-1");
    assert.ok(artifacts[0]?.knowledgeCollectionId);

    const detailResponse = await fetch(`${apiBaseUrl}/planner/artifacts/${encodeURIComponent(artifacts[0]!.id)}`);
    const detail = plannerArtifactRecordSchema.parse(await responseJson(detailResponse, 200));
    assert.equal(detail.id, artifacts[0]?.id);
    assert.equal(detail.sender, "Jordan <jordan@example.com>");

    const classifyResponse = await fetch(`${apiBaseUrl}/planner/artifacts/${encodeURIComponent(detail.id)}/classify`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemType: "informational" })
    });
    const classified = plannerArtifactRecordSchema.parse(await responseJson(classifyResponse, 200));
    assert.equal(classified.override.itemType, "informational");

    const rescrapeResponse = await fetch(`${apiBaseUrl}/planner/artifacts/${encodeURIComponent(detail.id)}/rescrape`, { method: "POST" });
    const rescraped = plannerArtifactRecordSchema.parse(await responseJson(rescrapeResponse, 200));
    assert.equal(rescraped.id, detail.id);
    assert.equal(rescraped.override.itemType, "informational");

    const searchResponse = await fetch(`${apiBaseUrl}/planner/search?q=launch%20plan&source=gmail&accountId=${encodeURIComponent(connected.id)}&itemType=informational&includeDiagnostics=true`);
    const searchResults = plannerArtifactSearchResultSchema.array().parse(await responseJson(searchResponse, 200));
    assert.equal(searchResults.length, 1);
    assert.equal(searchResults[0]?.artifactId, detail.id);
    assert.equal(searchResults[0]?.itemType, "informational");
    assert.match(searchResults[0]?.snippet ?? "", /launch plan/i);
    assert.ok(searchResults[0]?.citation.uri.includes(encodeURIComponent(detail.id)));
    assert.equal((searchResults[0]?.metadata.diagnostics as { rank?: unknown } | undefined)?.rank, 1);

    const askResponse = await fetch(`${apiBaseUrl}/planner/ask`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "user", content: "What should I know about the launch plan?" }],
        sources: ["gmail"],
        accountId: connected.id,
        itemTypes: ["informational"],
        k: 3
      })
    });
    const ask = plannerAskResponseSchema.parse(await responseJson(askResponse, 200));
    assert.equal(ask.metadata.noContext, false);
    assert.equal(ask.citations[0]?.artifactId, detail.id);
    assert.match(ask.answer, /Launch plan/);
    assert.match(ask.answer, /source chip/i);
    assert.doesNotMatch(ask.answer, /\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}/);

    const streamResponse = await fetch(`${apiBaseUrl}/planner/ask/stream`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "user", content: "What should I know about the launch plan?" }],
        sources: ["gmail"],
        accountId: connected.id,
        itemTypes: ["informational"],
        k: 3,
        stream: true
      })
    });
    assert.equal(streamResponse.status, 200);
    assert.match(streamResponse.headers.get("content-type") ?? "", /text\/event-stream/);
    const streamText = await streamResponse.text();
    assert.match(streamText, /event: start/);
    assert.match(streamText, /event: answer/);
    assert.match(streamText, /event: done/);
    const answerPayload = plannerAskResponseSchema.parse(JSON.parse(streamText.match(/event: answer\ndata: (.+)\n\n/)?.[1] ?? "{}"));
    assert.equal(answerPayload.citations[0]?.artifactId, detail.id);

    const noContextResponse = await fetch(`${apiBaseUrl}/planner/ask`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "user", content: "Anything about a nonexistent banana migration?" }],
        sources: ["google-calendar"],
        accountId: connected.id,
        k: 3
      })
    });
    const noContext = plannerAskResponseSchema.parse(await responseJson(noContextResponse, 200));
    assert.equal(noContext.metadata.noContext, true);
    assert.deepEqual(noContext.citations, []);
  } finally {
    service?.close();
    if (server) {
      await closeServer(server);
    }
    await closeServer(tokenServer);
    await closeServer(gmailServer);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner API validates refresh body and artifact query contracts", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-planner-api-validation-"));
  await prepareApiBaseDir(baseDir);
  const originalElasticsearchStartCommand = process.env.AGENT_HARNESS_ELASTICSEARCH_START_COMMAND;
  delete process.env.AGENT_HARNESS_ELASTICSEARCH_START_COMMAND;
  let server: http.Server | undefined;
  let service: HarnessService | undefined;
  try {
    const fixture = await createApiServer(baseDir, { validateContracts: true });
    server = fixture.server;
    service = fixture.service;
    const apiBaseUrl = await listen(server);
    const invalidRefresh = await fetch(`${apiBaseUrl}/planner/refresh`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sources: ["unknown"] })
    });
    await responseText(invalidRefresh, 400);

    const invalidQuery = await fetch(`${apiBaseUrl}/planner/artifacts?limit=not-a-number`);
    await responseText(invalidQuery, 400);

    const defaultSettings = plannerSettingsSchema.parse(await responseJson(await fetch(`${apiBaseUrl}/planner/settings`), 200));
    assert.deepEqual(defaultSettings.enabledSources, ["gmail", "google-calendar"]);

    const sourceRegistry = plannerSourceCapabilitySchema.array().parse(await responseJson(await fetch(`${apiBaseUrl}/planner/sources/registry`), 200));
    assert.deepEqual(sourceRegistry.map((source) => source.source), ["gmail", "google-calendar", "slack"]);
    assert.equal(sourceRegistry.find((source) => source.source === "slack")?.defaultEnabled, false);
    assert.deepEqual(sourceRegistry.find((source) => source.source === "google-calendar")?.optionalScopes, ["https://www.googleapis.com/auth/calendar.events"]);

    const savedSettingsResponse = await fetch(`${apiBaseUrl}/planner/settings`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        enabledSources: ["google-calendar", "slack"],
        gmailLookbackDays: 30,
        calendarDaysBack: 14,
        calendarDaysAhead: 120,
        highPriorityCalendarIds: ["exec-calendar"],
        mediumPriorityCalendarIds: ["team-calendar"],
        highPriorityContacts: ["Jordan@Example.com"],
        conflictResolutionPolicy: "agent_draft",
        assessmentFallbackMode: "heuristic",
        retrievalBackend: "hybrid"
      })
    });
    const savedSettings = plannerSettingsSchema.parse(await responseJson(savedSettingsResponse, 200));
    assert.deepEqual(savedSettings.enabledSources, ["google-calendar", "slack"]);
    assert.deepEqual(savedSettings.highPriorityContacts, ["jordan@example.com"]);
    assert.equal(savedSettings.conflictResolutionPolicy, "agent_draft");
    assert.equal(savedSettings.retrievalBackend, "hybrid");

    const retrievalStatus = plannerRetrievalStatusSchema.parse(await responseJson(await fetch(`${apiBaseUrl}/planner/retrieval/status`), 200));
    assert.equal(retrievalStatus.backend, "hybrid");
    assert.equal(retrievalStatus.elasticsearch.enabled, true);
    assert.equal(retrievalStatus.elasticsearch.startCommandConfigured, false);

    const startStatus = plannerRetrievalStatusSchema.parse(await responseJson(await fetch(`${apiBaseUrl}/planner/retrieval/start`, { method: "POST" }), 200));
    assert.equal(startStatus.elasticsearch.startCommandConfigured, false);
    assert.match(startStatus.elasticsearch.message, /No Elasticsearch start command is configured|Elasticsearch retrieval is selected/i);

    const missingDetail = await fetch(`${apiBaseUrl}/planner/artifacts/missing`);
    await responseText(missingDetail, 404);
  } finally {
    if (originalElasticsearchStartCommand === undefined) {
      delete process.env.AGENT_HARNESS_ELASTICSEARCH_START_COMMAND;
    } else {
      process.env.AGENT_HARNESS_ELASTICSEARCH_START_COMMAND = originalElasticsearchStartCommand;
    }
    service?.close();
    if (server) {
      await closeServer(server);
    }
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner retrieval status auto-starts configured Elasticsearch when hybrid backend is down", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-planner-es-autostart-"));
  await prepareApiBaseDir(baseDir);
  const markerPath = path.join(baseDir, "elasticsearch-started.txt");
  const originalElasticsearchUrl = process.env.AGENT_HARNESS_ELASTICSEARCH_URL;
  const originalElasticsearchStartCommand = process.env.AGENT_HARNESS_ELASTICSEARCH_START_COMMAND;
  const originalElasticsearchFailOpen = process.env.AGENT_HARNESS_ELASTICSEARCH_FAIL_OPEN;
  const originalElasticsearchStartTimeout = process.env.AGENT_HARNESS_ELASTICSEARCH_START_TIMEOUT_MS;
  let server: http.Server | undefined;
  let service: HarnessService | undefined;
  try {
    process.env.AGENT_HARNESS_ELASTICSEARCH_URL = "http://127.0.0.1:1";
    process.env.AGENT_HARNESS_ELASTICSEARCH_FAIL_OPEN = "false";
    process.env.AGENT_HARNESS_ELASTICSEARCH_START_TIMEOUT_MS = "5000";
    process.env.AGENT_HARNESS_ELASTICSEARCH_START_COMMAND = `${JSON.stringify(process.execPath)} -e "require('node:fs').writeFileSync(process.argv[1], 'started')" ${JSON.stringify(markerPath)}`;
    const fixture = await createApiServer(baseDir, { validateContracts: true });
    server = fixture.server;
    service = fixture.service;
    const apiBaseUrl = await listen(server);

    const savedSettingsResponse = await fetch(`${apiBaseUrl}/planner/settings`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ retrievalBackend: "hybrid" })
    });
    await responseJson(savedSettingsResponse, 200);

    const retrievalStatus = plannerRetrievalStatusSchema.parse(await responseJson(await fetch(`${apiBaseUrl}/planner/retrieval/status`), 200));
    assert.equal(retrievalStatus.backend, "hybrid");
    assert.equal(retrievalStatus.elasticsearch.startCommandConfigured, true);
    await waitForFile(markerPath);
  } finally {
    restoreEnv("AGENT_HARNESS_ELASTICSEARCH_URL", originalElasticsearchUrl);
    restoreEnv("AGENT_HARNESS_ELASTICSEARCH_START_COMMAND", originalElasticsearchStartCommand);
    restoreEnv("AGENT_HARNESS_ELASTICSEARCH_FAIL_OPEN", originalElasticsearchFailOpen);
    restoreEnv("AGENT_HARNESS_ELASTICSEARCH_START_TIMEOUT_MS", originalElasticsearchStartTimeout);
    service?.close();
    if (server) {
      await closeServer(server);
    }
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner source status includes expired Google Calendar accounts", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-planner-status-expired-calendar-"));
  await prepareApiBaseDir(baseDir);
  const tokenServer = http.createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const body = new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
    response.setHeader("content-type", "application/json");
    if (body.get("grant_type") === "authorization_code") {
      response.end(JSON.stringify({
        access_token: "calendar-token",
        refresh_token: "revoked-refresh-token",
        token_type: "Bearer",
        scope: "https://www.googleapis.com/auth/calendar.events.readonly",
        expires_in: 3600
      }));
      return;
    }
    response.statusCode = 400;
    response.end(JSON.stringify({
      error: "invalid_grant",
      error_description: "Token has been expired or revoked."
    }));
  });
  let server: http.Server | undefined;
  let service: HarnessService | undefined;
  try {
    const tokenEndpoint = await listen(tokenServer);
    const fixture = await createApiServer(baseDir, { validateContracts: true });
    server = fixture.server;
    service = fixture.service;
    const apiBaseUrl = await listen(server);
    const start = await service.startOAuthAuthorization({
      connectorId: "google-calendar",
      clientId: "client-id",
      clientSecret: "client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      authorizationEndpoint: "https://accounts.example.test/oauth",
      tokenEndpoint,
      scopes: ["https://www.googleapis.com/auth/calendar.events.readonly"]
    });
    const connected = await service.completeOAuthAuthorization({
      state: start.account.state,
      code: "auth-code",
      accountEmail: "calendar@example.com"
    });

    await assert.rejects(
      () => service!.refreshOAuthConnectorAccount(connected.id),
      /invalid_grant/
    );

    const statusResponse = await fetch(`${apiBaseUrl}/planner/sources/status?source=google-calendar&startDate=2026-05-01T00%3A00%3A00.000Z&endDate=2026-06-01T00%3A00%3A00.000Z`);
    const statuses = plannerSourceStatusSchema.array().parse(await responseJson(statusResponse, 200));
    assert.equal(statuses.length, 1);
    assert.equal(statuses[0]?.source, "google-calendar");
    assert.equal(statuses[0]?.accountId, connected.id);
    assert.equal(statuses[0]?.connected, false);
    assert.equal(statuses[0]?.oauthStatus, "expired");
    assert.equal(statuses[0]?.pendingCount, null);
    assert.match(statuses[0]?.error ?? "", /invalid_grant|expired or revoked/i);
  } finally {
    service?.close();
    if (server) {
      await closeServer(server);
    }
    await closeServer(tokenServer);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner API refreshes Google Calendar and exposes source status", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-planner-api-calendar-"));
  await prepareApiBaseDir(baseDir);
  const originalElasticsearchUrl = process.env.AGENT_HARNESS_ELASTICSEARCH_URL;
  const originalElasticsearchFailOpen = process.env.AGENT_HARNESS_ELASTICSEARCH_FAIL_OPEN;
  const tokenServer = http.createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const body = new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
    const code = body.get("code") ?? "";
    const scope = code === "zoom-code"
      ? "meeting:write:meeting"
      : code === "meet-code"
        ? "https://www.googleapis.com/auth/meetings.space.created"
        : code === "gmail-code"
          ? "https://www.googleapis.com/auth/gmail.compose"
          : "https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/calendar.events";
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({
      access_token: code === "gmail-code" ? "gmail-token" : "calendar-token",
      refresh_token: "refresh-token",
      token_type: "Bearer",
      scope,
      expires_in: 3600
    }));
  });
  const calendarPatches: Array<{ path: string; sendUpdates: string | null; body: Record<string, unknown> }> = [];
  const calendarDeletes: Array<{ path: string; sendUpdates: string | null }> = [];
  const calendarCreates: Array<{ path: string; sendUpdates: string | null; conferenceDataVersion: string | null; body: Record<string, unknown> }> = [];
  const calendarServer = http.createServer(async (request, response) => {
    assert.equal(request.headers.authorization, "Bearer calendar-token");
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    response.setHeader("content-type", "application/json");
    if (request.method === "DELETE") {
      calendarDeletes.push({ path: url.pathname, sendUpdates: url.searchParams.get("sendUpdates") });
      assert.equal(url.pathname, "/calendars/primary/events/owned-event");
      response.statusCode = 204;
      response.end("");
      return;
    }
    if (request.method === "PATCH") {
      const chunks: Buffer[] = [];
      for await (const chunk of request) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
      calendarPatches.push({ path: url.pathname, sendUpdates: url.searchParams.get("sendUpdates"), body });
      assert.match(url.pathname, /^\/calendars\/primary\/events\/(event-1|owned-event)$/);
      response.end(JSON.stringify({
        id: url.pathname.endsWith("/owned-event") ? "owned-event" : "event-1",
        etag: "\"calendar-etag-updated\"",
        summary: body.summary,
        description: body.description,
        location: "Conference Room",
        start: body.start,
        end: body.end,
        organizer: { displayName: "Agent", email: "agent@example.com", self: true },
        attendees: [{ email: "teammate@example.com", displayName: "Teammate", responseStatus: "accepted" }],
        eventType: "default"
      }));
      return;
    }
    if (request.method === "POST") {
      const chunks: Buffer[] = [];
      for await (const chunk of request) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
      calendarCreates.push({ path: url.pathname, sendUpdates: url.searchParams.get("sendUpdates"), conferenceDataVersion: url.searchParams.get("conferenceDataVersion"), body });
      assert.equal(url.pathname, "/calendars/primary/events");
      response.end(JSON.stringify({
        id: "event-created",
        etag: "\"calendar-created-etag\"",
        summary: body.summary,
        description: body.description,
        location: body.location,
        start: body.start,
        end: body.end,
        recurrence: body.recurrence,
        conferenceData: body.conferenceData,
        organizer: { email: "agent@example.com" },
        eventType: body.eventType || "default"
      }));
      return;
    }
    assert.equal(url.pathname, "/calendars/primary/events");
    assert.equal(url.searchParams.get("timeMin"), "2026-05-01T00:00:00.000Z");
    assert.equal(url.searchParams.get("timeMax"), "2026-06-01T00:00:00.000Z");
    response.end(JSON.stringify({
      items: [{
        id: "event-1",
        etag: "\"calendar-etag\"",
        summary: "Launch review",
        description: "Review launch plan.",
        location: "Conference Room",
        start: { dateTime: "2026-05-20T17:00:00-07:00", timeZone: "America/Los_Angeles" },
        end: { dateTime: "2026-05-20T18:00:00-07:00", timeZone: "America/Los_Angeles" },
        organizer: { displayName: "Jordan", email: "jordan@example.com" },
        attendees: [{ email: "teammate@example.com", displayName: "Teammate", responseStatus: "accepted" }],
        eventType: "default"
      }, {
        id: "event-2",
        etag: "\"calendar-overlap-etag\"",
        summary: "Launch stakeholder sync",
        description: "Overlapping launch meeting.",
        location: "Zoom",
        start: { dateTime: "2026-05-20T17:30:00-07:00", timeZone: "America/Los_Angeles" },
        end: { dateTime: "2026-05-20T18:30:00-07:00", timeZone: "America/Los_Angeles" },
        organizer: { displayName: "Morgan", email: "morgan@example.com" },
        attendees: [{ email: "teammate@example.com", displayName: "Teammate", responseStatus: "accepted" }],
        eventType: "default"
      }, {
        id: "event-holiday",
        etag: "\"holiday-etag\"",
        summary: "Company holiday",
        description: "Office holiday",
        start: { date: "2026-05-20" },
        end: { date: "2026-05-21" },
        organizer: { email: "agent@example.com" },
        eventType: "default"
      }, {
        id: "event-ooo",
        etag: "\"ooo-etag\"",
        summary: "OOO",
        description: "PTO",
        start: { date: "2026-05-24" },
        end: { date: "2026-05-25" },
        organizer: { email: "agent@example.com" },
        eventType: "outOfOffice"
      }]
    }));
  });
  const gmailDrafts: Array<{ path: string; body: Record<string, unknown>; raw: string }> = [];
  const gmailDraftUpdates: Array<{ path: string; body: Record<string, unknown>; raw: string }> = [];
  const gmailSends: Array<{ path: string; body: Record<string, unknown> }> = [];
  const gmailDeletes: Array<{ path: string }> = [];
  const gmailServer = http.createServer(async (request, response) => {
    assert.equal(request.headers.authorization, "Bearer gmail-token");
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const chunks: Buffer[] = [];
    for await (const chunk of request) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    if (request.method === "DELETE" && url.pathname === "/gmail/v1/users/me/drafts/gmail-draft-1") {
      gmailDeletes.push({ path: url.pathname });
      response.statusCode = 204;
      response.end("");
      return;
    }
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
    if (request.method === "PUT" && url.pathname === "/gmail/v1/users/me/drafts/gmail-draft-1") {
      const raw = plannerDecodeBase64Url(String((body.message as { raw?: string } | undefined)?.raw ?? ""));
      gmailDraftUpdates.push({ path: url.pathname, body, raw });
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({
        id: "gmail-draft-1",
        message: { id: "gmail-message-1" }
      }));
      return;
    }
    if (url.pathname === "/gmail/v1/users/me/drafts/send") {
      gmailSends.push({ path: url.pathname, body });
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({ id: "sent-message-1" }));
      return;
    }
    const raw = plannerDecodeBase64Url(String((body.message as { raw?: string } | undefined)?.raw ?? ""));
    gmailDrafts.push({ path: url.pathname, body, raw });
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({
      id: "gmail-draft-1",
      message: { id: "gmail-message-1" }
    }));
  });
  const zoomCreates: Array<{ path: string; body: Record<string, unknown> }> = [];
  const zoomServer = http.createServer(async (request, response) => {
    assert.equal(request.headers.authorization, "Bearer calendar-token");
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const chunks: Buffer[] = [];
    for await (const chunk of request) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
    zoomCreates.push({ path: url.pathname, body });
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({
      id: 987654,
      join_url: "https://zoom.example.test/j/987654"
    }));
  });
  let server: http.Server | undefined;
  let service: HarnessService | undefined;
  try {
    process.env.AGENT_HARNESS_ELASTICSEARCH_URL = "http://127.0.0.1:1";
    process.env.AGENT_HARNESS_ELASTICSEARCH_FAIL_OPEN = "false";
    const tokenEndpoint = await listen(tokenServer);
    const calendarBaseUrl = await listen(calendarServer);
    const gmailBaseUrl = await listen(gmailServer);
    const zoomBaseUrl = await listen(zoomServer);
    const fixture = await createApiServer(baseDir, { validateContracts: true });
    server = fixture.server;
    service = fixture.service;
    const apiBaseUrl = await listen(server);
    const start = await service.startOAuthAuthorization({
      connectorId: "google-calendar",
      clientId: "client-id",
      clientSecret: "client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      authorizationEndpoint: "https://accounts.example.test/oauth",
      tokenEndpoint,
      scopes: ["https://www.googleapis.com/auth/calendar.readonly", "https://www.googleapis.com/auth/calendar.events"],
      metadata: {
        apiBaseUrl: calendarBaseUrl
      }
    });
    const connected = await service.completeOAuthAuthorization({
      state: start.account.state,
      code: "auth-code",
      accountEmail: "agent@example.com"
    });
    const gmailStart = await service.startOAuthAuthorization({
      connectorId: "gmail",
      clientId: "client-id",
      clientSecret: "client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      authorizationEndpoint: "https://accounts.example.test/oauth",
      tokenEndpoint,
      scopes: ["https://www.googleapis.com/auth/gmail.compose"],
      metadata: {
        apiBaseUrl: gmailBaseUrl
      }
    });
    await service.completeOAuthAuthorization({
      state: gmailStart.account.state,
      code: "gmail-code",
      accountEmail: "agent@example.com"
    });
    const meetStart = await service.startOAuthAuthorization({
      connectorId: "google-meet",
      clientId: "client-id",
      clientSecret: "client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      authorizationEndpoint: "https://accounts.example.test/oauth",
      tokenEndpoint,
      scopes: ["https://www.googleapis.com/auth/meetings.space.created"]
    });
    const meetConnected = await service.completeOAuthAuthorization({
      state: meetStart.account.state,
      code: "meet-code",
      accountEmail: "agent@example.com"
    });
    const zoomStart = await service.startOAuthAuthorization({
      connectorId: "zoom",
      clientId: "client-id",
      clientSecret: "client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      authorizationEndpoint: "https://zoom.example.test/oauth",
      tokenEndpoint,
      scopes: ["meeting:write:meeting"],
      metadata: {
        apiBaseUrl: zoomBaseUrl
      }
    });
    const zoomConnected = await service.completeOAuthAuthorization({
      state: zoomStart.account.state,
      code: "zoom-code",
      accountEmail: "agent@example.com"
    });
    const hybridSettingsResponse = await fetch(`${apiBaseUrl}/planner/settings`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ retrievalBackend: "hybrid" })
    });
    const hybridSettings = plannerSettingsSchema.parse(await responseJson(hybridSettingsResponse, 200));
    assert.equal(hybridSettings.retrievalBackend, "hybrid");

    const refreshResponse = await fetch(`${apiBaseUrl}/planner/refresh`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        sources: ["google-calendar"],
        accountId: connected.id,
        startDate: "2026-05-01T00:00:00.000Z",
        endDate: "2026-06-01T00:00:00.000Z"
      })
    });
    const runs = plannerRefreshRunSchema.array().parse(await responseJson(refreshResponse, 200));
    assert.equal(runs[0]?.source, "google-calendar");
    assert.equal(runs[0]?.processedCount, 4);

    const pendingResponse = await fetch(`${apiBaseUrl}/planner/refresh/pending?source=google-calendar&accountId=${encodeURIComponent(connected.id)}&startDate=2026-05-01T00%3A00%3A00.000Z&endDate=2026-06-01T00%3A00%3A00.000Z`);
    const pending = plannerPendingCountsSchema.parse(await responseJson(pendingResponse, 200));
    assert.equal(pending.sources["google-calendar"], 4);

    const statusResponse = await fetch(`${apiBaseUrl}/planner/sources/status?source=google-calendar&accountId=${encodeURIComponent(connected.id)}&startDate=2026-05-01T00%3A00%3A00.000Z&endDate=2026-06-01T00%3A00%3A00.000Z`);
    const statuses = plannerSourceStatusSchema.array().parse(await responseJson(statusResponse, 200));
    assert.equal(statuses[0]?.source, "google-calendar");
    assert.equal(statuses[0]?.lastRefreshRun?.status, "completed");

    const listResponse = await fetch(`${apiBaseUrl}/planner/artifacts?source=google-calendar&accountId=${encodeURIComponent(connected.id)}&query=review`);
    const artifacts = plannerArtifactRecordSchema.array().parse(await responseJson(listResponse, 200));
    assert.equal(artifacts.length, 1);
    assert.equal(artifacts[0]?.title, "Launch review");
    assert.equal(artifacts[0]?.sourceData.location, "Conference Room");
    const crossAccountAppointment = plannerArtifactRecordSchema.parse({
      ...artifacts[0]!,
      id: "planner_artifact_google-calendar_personal_account_appointment",
      sourceId: "personal-appointment",
      accountId: "personal-calendar-account",
      title: "Ozzy grooming",
      bodyPreview: "Personal appointment.",
      sourceData: {
        ...artifacts[0]!.sourceData,
        calendarAccountId: "personal-calendar-account",
        startTime: "2026-05-20T16:00:00.000Z",
        endTime: "2026-05-20T19:00:00.000Z",
        startTimeZone: "America/Los_Angeles",
        endTimeZone: "America/Los_Angeles",
        location: "Groomer"
      },
      assessment: {
        ...artifacts[0]!.assessment!,
        itemType: "appointment",
        summary: "Personal appointment."
      },
      updatedAt: "2026-05-19T12:00:00.000Z"
    } satisfies PlannerArtifactRecord);
    (service as unknown as {
      dependencies: { database: { upsertPlannerArtifact(record: PlannerArtifactRecord): void } };
    }).dependencies.database.upsertPlannerArtifact(crossAccountAppointment);
    const calendarActionResponse = await fetch(`${apiBaseUrl}/planner/calendar-actions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        artifactId: artifacts[0]!.id,
        action: "propose-reschedule",
        preferredDate: "2026-05-20",
        durationMinutes: 30,
        message: "Can we move this to an open slot?"
      })
    });
    const calendarAction = plannerCalendarActionResponseSchema.parse(await responseJson(calendarActionResponse, 200));
    assert.equal(calendarAction.action, "propose-reschedule");
    assert.equal(calendarAction.requiresConfirmation, true);
    assert.equal(calendarAction.externalWritesReady, false);
    assert.equal(calendarAction.metadata.actionMode, "proposal-draft");
    assert.equal(calendarAction.metadata.userOwnsEvent, false);
    assert.equal(calendarAction.draft.emailDraft?.to.includes("jordan@example.com"), true);
    assert.equal(calendarAction.draft.emailDraft?.cc?.includes("teammate@example.com"), true);
    assert.match(calendarAction.draft.emailDraft?.body ?? "", /Proposed time/);
    assert.ok(calendarAction.proposedSlots.length > 0);
    const crossAccountBusyStart = new Date("2026-05-20T16:00:00.000Z").getTime();
    const crossAccountBusyEnd = new Date("2026-05-20T19:00:00.000Z").getTime();
    assert.ok(calendarAction.proposedSlots.every((slot) => {
      const start = new Date(slot.start).getTime();
      const end = new Date(slot.end).getTime();
      return end <= crossAccountBusyStart || start >= crossAccountBusyEnd;
    }));

    const nearbyCalendarActionResponse = await fetch(`${apiBaseUrl}/planner/calendar-actions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        artifactId: artifacts[0]!.id,
        action: "propose-reschedule",
        preferredStart: "2099-05-20T17:00:00-07:00",
        durationMinutes: 60
      })
    });
    const nearbyCalendarAction = plannerCalendarActionResponseSchema.parse(await responseJson(nearbyCalendarActionResponse, 200));
    assert.ok(nearbyCalendarAction.proposedSlots.length > 0);
    assert.ok(nearbyCalendarAction.proposedSlots.every((slot) => {
      const start = new Date(slot.start).getTime();
      const end = new Date(slot.end).getTime();
      return end <= crossAccountBusyStart || start >= crossAccountBusyEnd;
    }));
    const nearbyMinutes = plannerWallClockMinutes(nearbyCalendarAction.proposedSlots[0]!.start, "America/Los_Angeles");
    const originalMinutes = plannerWallClockMinutes("2099-05-20T17:00:00-07:00", "America/Los_Angeles");
    assert.ok(
      Math.abs(nearbyMinutes - originalMinutes) <= 2 * 60,
      `expected nearby slot ${nearbyCalendarAction.proposedSlots[0]!.start} to stay near original local time`
    );

    const meetingsResponse = await fetch(`${apiBaseUrl}/planner/meetings?accountId=${encodeURIComponent(connected.id)}`);
    const meetings = plannerArtifactRecordSchema.array().parse(await responseJson(meetingsResponse, 200));
    assert.equal(meetings.length, 2);
    assert.equal(meetings[0]?.assessment?.itemType, "meeting");
    assert.equal(meetings.find((meeting) => meeting.title === "Launch stakeholder sync")?.sourceData.location, "Zoom");

    const attendeeResponse = await fetch(`${apiBaseUrl}/planner/meetings?accountId=${encodeURIComponent(connected.id)}&person=teammate%40example.com`);
    const attendeeMeetings = plannerArtifactRecordSchema.array().parse(await responseJson(attendeeResponse, 200));
    assert.equal(attendeeMeetings.length, 2);

    const timeOffResponse = await fetch(`${apiBaseUrl}/planner/time-off?accountId=${encodeURIComponent(connected.id)}`);
    const timeOff = plannerArtifactRecordSchema.array().parse(await responseJson(timeOffResponse, 200));
    assert.equal(timeOff.length, 2);
    assert.equal(timeOff[0]?.assessment?.itemType, "vacation");

    const oooResponse = await fetch(`${apiBaseUrl}/planner/time-off?accountId=${encodeURIComponent(connected.id)}&query=OOO`);
    const ooo = plannerArtifactRecordSchema.array().parse(await responseJson(oooResponse, 200));
    assert.equal(ooo.length, 1);
    assert.equal(ooo[0]?.sourceData.eventType, "outOfOffice");

    const holidayResponse = await fetch(`${apiBaseUrl}/planner/time-off?accountId=${encodeURIComponent(connected.id)}&query=holiday&from=2026-05-20&to=2026-05-21`);
    const holidays = plannerArtifactRecordSchema.array().parse(await responseJson(holidayResponse, 200));
    assert.equal(holidays.length, 1);
    assert.equal(holidays[0]?.sourceData.calendarId, "primary");

    const prepTaskResponse = await fetch(`${apiBaseUrl}/planner/tasks`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Prepare for launch review",
        priority: "high",
        metadata: { durationMinutes: 30 }
      })
    });
    const prepTask = plannerTaskSchema.parse(await responseJson(prepTaskResponse, 200));
    const scheduledPrepResponse = await fetch(`${apiBaseUrl}/planner/tasks/${encodeURIComponent(prepTask.id)}/schedule`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        preset: "smart",
        placement: "before-next-meeting",
        date: "2026-05-20",
        durationMinutes: 30,
        accountId: connected.id
      })
    });
    const scheduledPrep = plannerTaskSchema.parse(await responseJson(scheduledPrepResponse, 200));
    assert.match(scheduledPrep.scheduledDate ?? "", /^2026-05-20T/);
    assert.equal(scheduledPrep.metadata.durationMinutes, 30);
    assert.equal(scheduledPrep.metadata.scheduledBy, "smart-before-next-meeting");

    const conflictsResponse = await fetch(`${apiBaseUrl}/planner/conflicts?accountId=${encodeURIComponent(connected.id)}`);
    const conflicts = plannerConflictSchema.array().parse(await responseJson(conflictsResponse, 200));
    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0]?.severity, "hard");
    assert.equal(conflicts[0]?.impact, "medium");
    assert.equal(conflicts[0]?.resolutionPolicy, "suggest");
    assert.equal(conflicts[0]?.resolution?.winnerArtifactId, undefined);
    assert.equal(conflicts[0]?.resolution?.loserArtifactId, undefined);
    assert.match(conflicts[0]?.reason ?? "", /Meetings overlap/);

    const allowedConflictsResponse = await fetch(`${apiBaseUrl}/planner/conflicts?accountId=${encodeURIComponent(connected.id)}&includeAllowed=true`);
    const allowedConflicts = plannerConflictSchema.array().parse(await responseJson(allowedConflictsResponse, 200));
    assert.ok(allowedConflicts.some((conflict) => conflict.severity === "allowed"));
    assert.ok(allowedConflicts.some((conflict) => conflict.impact === "informational"));

    const suppressionResponse = await fetch(`${apiBaseUrl}/planner/conflicts/${encodeURIComponent(conflicts[0]!.id)}/suppress`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ reason: "Accepted overlap in test." })
    });
    const suppression = plannerConflictSuppressionSchema.parse(await responseJson(suppressionResponse, 200));
    assert.equal(suppression.conflictId, conflicts[0]?.id);

    const openAfterSuppressResponse = await fetch(`${apiBaseUrl}/planner/conflicts?accountId=${encodeURIComponent(connected.id)}`);
    const openAfterSuppress = plannerConflictSchema.array().parse(await responseJson(openAfterSuppressResponse, 200));
    assert.equal(openAfterSuppress.length, 0);

    const suppressedResponse = await fetch(`${apiBaseUrl}/planner/conflicts?accountId=${encodeURIComponent(connected.id)}&status=suppressed`);
    const suppressed = plannerConflictSchema.array().parse(await responseJson(suppressedResponse, 200));
    assert.equal(suppressed.length, 1);
    assert.equal(suppressed[0]?.suppression?.reason, "Accepted overlap in test.");

    const unsuppressResponse = await fetch(`${apiBaseUrl}/planner/conflicts/${encodeURIComponent(conflicts[0]!.id)}/unsuppress`, {
      method: "POST"
    });
    const unsuppressed = await responseJson(unsuppressResponse, 200) as { conflictId?: string; deleted?: boolean };
    assert.deepEqual(unsuppressed, { conflictId: conflicts[0]?.id, deleted: true });

    const byArtifactSuppressResponse = await fetch(`${apiBaseUrl}/planner/conflicts/by-artifact/${encodeURIComponent(conflicts[0]!.artifacts[0]!.artifactId)}/suppress`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ reason: "Suppress all conflicts for event." })
    });
    const byArtifactSuppressions = plannerConflictSuppressionSchema.array().parse(await responseJson(byArtifactSuppressResponse, 200));
    assert.ok(byArtifactSuppressions.some((item) => item.conflictId === conflicts[0]?.id));

    const calendarAskResponse = await fetch(`${apiBaseUrl}/planner/ask`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "user", content: "When is the launch review?" }],
        accountId: connected.id,
        k: 3
      })
    });
    const calendarAsk = plannerAskResponseSchema.parse(await responseJson(calendarAskResponse, 200));
    assert.equal(calendarAsk.citations[0]?.source, "google-calendar");
    assert.equal(calendarAsk.citations.length, 1);
    assert.match(calendarAsk.answer, /Launch review/);
    assert.match(calendarAsk.answer, /May 20/);
    assert.doesNotMatch(calendarAsk.answer, /Here is the useful context/i);

    const executeResponse = await fetch(`${apiBaseUrl}/planner/calendar-actions/execute`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        artifactId: artifacts[0]!.id,
        action: "propose-reschedule",
        preferredDate: "2026-05-20",
        durationMinutes: 30,
        message: "Can we move this to an open slot?",
        confirm: true,
        selectedSlotStart: calendarAction.proposedSlots[0]!.start,
        selectedSlotEnd: calendarAction.proposedSlots[0]!.end
      })
    });
    const executedAction = plannerCalendarActionResponseSchema.parse(await responseJson(executeResponse, 200));
    assert.equal(executedAction.status, "executed");
    assert.equal(executedAction.externalWritesReady, true);
    assert.equal(executedAction.metadata.actionMode, "proposal-draft");
    assert.equal(executedAction.metadata.gmailDraftId, "gmail-draft-1");
    assert.equal(calendarPatches.length, 0);
    assert.equal(gmailDrafts.length, 1);
    assert.equal(gmailDrafts[0]?.path, "/gmail/v1/users/me/drafts");
    assert.match(gmailDrafts[0]?.raw ?? "", /To: jordan@example.com/);
    assert.match(gmailDrafts[0]?.raw ?? "", /Cc: teammate@example.com/);
    assert.match(gmailDrafts[0]?.raw ?? "", /Can we move this to an open slot\?/);
    assert.match(gmailDrafts[0]?.raw ?? "", /Other open options:/);

    const sendDraftResponse = await fetch(`${apiBaseUrl}/planner/calendar-actions/drafts/send`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        gmailAccountId: executedAction.metadata.gmailAccountId,
        gmailDraftId: executedAction.metadata.gmailDraftId,
        to: ["jordan@example.com"],
        cc: ["teammate@example.com"],
        subject: "Updated proposed time",
        body: "Edited proposal body before sending.",
        confirm: true
      })
    });
    const sentDraft = await responseJson(sendDraftResponse, 200) as { status?: string; gmailMessageId?: string };
    assert.equal(sentDraft.status, "sent");
    assert.equal(sentDraft.gmailMessageId, "sent-message-1");
    assert.equal(gmailDraftUpdates.length, 1);
    assert.equal(gmailDraftUpdates[0]?.path, "/gmail/v1/users/me/drafts/gmail-draft-1");
    assert.match(gmailDraftUpdates[0]?.raw ?? "", /Subject: Updated proposed time/);
    assert.match(gmailDraftUpdates[0]?.raw ?? "", /Edited proposal body before sending\./);
    assert.equal(gmailSends.length, 1);
    assert.deepEqual(gmailSends[0]?.body, { id: "gmail-draft-1" });

    const deleteDraftResponse = await fetch(`${apiBaseUrl}/planner/calendar-actions/drafts/delete`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        gmailAccountId: executedAction.metadata.gmailAccountId,
        gmailDraftId: executedAction.metadata.gmailDraftId,
        confirm: true
      })
    });
    const deletedDraft = await responseJson(deleteDraftResponse, 200) as { status?: string };
    assert.equal(deletedDraft.status, "deleted");
    assert.equal(gmailDeletes.length, 1);

    const cancelProposalResponse = await fetch(`${apiBaseUrl}/planner/calendar-actions/execute`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        artifactId: artifacts[0]!.id,
        action: "cancel-event",
        message: "I need to cancel this meeting.",
        confirm: true
      })
    });
    const cancelProposal = plannerCalendarActionResponseSchema.parse(await responseJson(cancelProposalResponse, 200));
    assert.equal(cancelProposal.status, "executed");
    assert.equal(cancelProposal.action, "cancel-event");
    assert.equal(cancelProposal.metadata.actionMode, "proposal-draft");
    assert.equal(gmailDrafts.length, 2);
    assert.match(gmailDrafts[1]?.raw ?? "", /Subject: Cancel: Launch review/);
    assert.match(gmailDrafts[1]?.raw ?? "", /I need to cancel this meeting\./);
    assert.equal(calendarDeletes.length, 0);

    const ownedLaunchReview = plannerArtifactRecordSchema.parse({
      ...artifacts[0]!,
      id: "planner_artifact_google-calendar_connected_owned-event",
      sourceId: "owned-event",
      title: "Owned launch review",
      sender: "Agent <agent@example.com>",
      sourceData: {
        ...artifacts[0]!.sourceData,
        organizer: { displayName: "Agent", email: "agent@example.com", self: true },
        organizerText: "Agent <agent@example.com>",
        organizerEmail: "agent@example.com",
        creator: { displayName: "Agent", email: "agent@example.com", self: true },
        attendeeEmails: ["teammate@example.com"],
        attendees: [{ email: "teammate@example.com", displayName: "Teammate", responseStatus: "accepted" }]
      }
    } satisfies PlannerArtifactRecord);
    (service as unknown as {
      dependencies: { database: { upsertPlannerArtifact(record: PlannerArtifactRecord): void } };
    }).dependencies.database.upsertPlannerArtifact(ownedLaunchReview);

    const ownedExecuteResponse = await fetch(`${apiBaseUrl}/planner/calendar-actions/execute`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        artifactId: ownedLaunchReview.id,
        action: "propose-reschedule",
        preferredDate: "2026-05-20",
        durationMinutes: 30,
        message: "Moving this to avoid a conflict.",
        confirm: true,
        selectedSlotStart: calendarAction.proposedSlots[0]!.start,
        selectedSlotEnd: calendarAction.proposedSlots[0]!.end
      })
    });
    const ownedExecutedAction = plannerCalendarActionResponseSchema.parse(await responseJson(ownedExecuteResponse, 200));
    assert.equal(ownedExecutedAction.status, "executed");
    assert.equal(ownedExecutedAction.metadata.actionMode, "update-event");
    assert.equal(calendarPatches.length, 1);
    assert.equal(calendarPatches[0]?.sendUpdates, "all");
    assert.equal(calendarPatches[0]?.path, "/calendars/primary/events/owned-event");
    assert.deepEqual(calendarPatches[0]?.body.start, { dateTime: calendarAction.proposedSlots[0]!.start });
    assert.match(String(calendarPatches[0]?.body.description ?? ""), /Reschedule note: Moving this to avoid a conflict\./);
    (service as unknown as {
      dependencies: { database: { upsertPlannerArtifact(record: PlannerArtifactRecord): void } };
    }).dependencies.database.upsertPlannerArtifact(ownedLaunchReview);

    const cancelOwnedResponse = await fetch(`${apiBaseUrl}/planner/calendar-actions/execute`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        artifactId: ownedLaunchReview.id,
        action: "cancel-event",
        message: "Cancelling this meeting.",
        confirm: true,
        sendUpdates: "all"
      })
    });
    const cancelledOwnedAction = plannerCalendarActionResponseSchema.parse(await responseJson(cancelOwnedResponse, 200));
    assert.equal(cancelledOwnedAction.status, "executed");
    assert.equal(cancelledOwnedAction.metadata.actionMode, "cancel-event");
    assert.equal(calendarDeletes.length, 1);
    assert.equal(calendarDeletes[0]?.path, "/calendars/primary/events/owned-event");
    assert.equal(calendarDeletes[0]?.sendUpdates, "all");
    assert.equal(service.getPlannerArtifact(ownedLaunchReview.id).status, "deleted");

    const createEventResponse = await fetch(`${apiBaseUrl}/planner/calendar-events/create`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        accountId: connected.id,
        itemType: "appointment",
        title: "Dentist cleaning",
        start: "2026-05-21T16:00:00.000Z",
        end: "2026-05-21T16:30:00.000Z",
        timeZone: "America/Los_Angeles",
        recurrenceRule: "FREQ=WEEKLY;BYDAY=TH",
        location: "Dental office",
        visibility: "private"
      })
    });
    const createdEvent = plannerArtifactRecordSchema.parse(await responseJson(createEventResponse, 200));
    assert.equal(createdEvent.title, "Dentist cleaning");
    assert.equal(createdEvent.assessment?.itemType, "appointment");
    assert.equal(calendarCreates.length, 1);
    assert.equal(calendarCreates[0]?.sendUpdates, "none");
    assert.deepEqual(calendarCreates[0]?.body.start, { dateTime: "2026-05-21T16:00:00.000Z", timeZone: "America/Los_Angeles" });
    assert.deepEqual(calendarCreates[0]?.body.end, { dateTime: "2026-05-21T16:30:00.000Z", timeZone: "America/Los_Angeles" });
    assert.deepEqual(calendarCreates[0]?.body.recurrence, ["RRULE:FREQ=WEEKLY;BYDAY=TH"]);
    assert.equal(calendarCreates[0]?.body.eventType, undefined);
    assert.equal(calendarCreates[0]?.body.visibility, "private");
    assert.equal(calendarCreates[0]?.conferenceDataVersion, null);

    const createMeetEventResponse = await fetch(`${apiBaseUrl}/planner/calendar-events/create`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        accountId: connected.id,
        itemType: "event",
        title: "Meet planning",
        start: "2026-05-22T16:00:00.000Z",
        end: "2026-05-22T16:30:00.000Z",
        attendees: ["teammate@example.com"],
        conferenceProvider: "google-meet",
        conferenceAccountId: meetConnected.id
      })
    });
    await responseJson(createMeetEventResponse, 200);
    assert.equal(calendarCreates[1]?.sendUpdates, "all");
    assert.deepEqual(calendarCreates[1]?.body.attendees, [{ email: "teammate@example.com" }]);
    assert.equal(calendarCreates[1]?.conferenceDataVersion, "1");
    assert.deepEqual(calendarCreates[1]?.body.conferenceData, {
      createRequest: {
        requestId: (calendarCreates[1]?.body.conferenceData as { createRequest?: { requestId?: string } })?.createRequest?.requestId,
        conferenceSolutionKey: { type: "hangoutsMeet" }
      }
    });

    const createZoomEventResponse = await fetch(`${apiBaseUrl}/planner/calendar-events/create`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        accountId: connected.id,
        itemType: "event",
        title: "Zoom planning",
        start: "2026-05-23T16:00:00.000Z",
        end: "2026-05-23T17:00:00.000Z",
        timeZone: "America/Los_Angeles",
        description: "Discuss launch.",
        conferenceProvider: "zoom",
        conferenceAccountId: zoomConnected.id
      })
    });
    await responseJson(createZoomEventResponse, 200);
    assert.equal(zoomCreates[0]?.path, "/users/me/meetings");
    assert.equal(zoomCreates[0]?.body.topic, "Zoom planning");
    assert.equal(zoomCreates[0]?.body.duration, 60);
    assert.equal(calendarCreates[2]?.body.location, "https://zoom.example.test/j/987654");
    assert.equal(calendarCreates[2]?.body.description, "Discuss launch.\n\nZoom: https://zoom.example.test/j/987654");
  } finally {
    if (originalElasticsearchUrl === undefined) {
      delete process.env.AGENT_HARNESS_ELASTICSEARCH_URL;
    } else {
      process.env.AGENT_HARNESS_ELASTICSEARCH_URL = originalElasticsearchUrl;
    }
    if (originalElasticsearchFailOpen === undefined) {
      delete process.env.AGENT_HARNESS_ELASTICSEARCH_FAIL_OPEN;
    } else {
      process.env.AGENT_HARNESS_ELASTICSEARCH_FAIL_OPEN = originalElasticsearchFailOpen;
    }
    service?.close();
    if (server) {
      await closeServer(server);
    }
    await closeServer(tokenServer);
    await closeServer(calendarServer);
    await closeServer(gmailServer);
    await closeServer(zoomServer);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner API manages manual tasks with filters, toggle, schedule, and reorder", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-planner-api-tasks-"));
  await prepareApiBaseDir(baseDir);
  let server: http.Server | undefined;
  let service: HarnessService | undefined;
  try {
    const fixture = await createApiServer(baseDir, { validateContracts: true });
    server = fixture.server;
    service = fixture.service;
    const apiBaseUrl = await listen(server);

    const firstResponse = await fetch(`${apiBaseUrl}/planner/tasks`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Review planner task API",
        description: "Manual smoke task",
        priority: "high",
        scheduledDate: "2026-05-25",
        dueDate: "2026-05-30",
        metadata: { test: true }
      })
    });
    const first = plannerTaskSchema.parse(await responseJson(firstResponse, 200));
    assert.equal(first.isManual, true);
    assert.equal(first.state, "open");

    const secondResponse = await fetch(`${apiBaseUrl}/planner/tasks`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Second planner task",
        priority: "medium",
        scheduledDate: "2026-05-26"
      })
    });
    const second = plannerTaskSchema.parse(await responseJson(secondResponse, 200));

    const filteredResponse = await fetch(`${apiBaseUrl}/planner/tasks?state=open&priority=high&scheduledDate=2026-05-25&dueDate=2026-05-30`);
    const filtered = plannerTaskSchema.array().parse(await responseJson(filteredResponse, 200));
    assert.deepEqual(filtered.map((task) => task.id), [first.id]);

    const toggledResponse = await fetch(`${apiBaseUrl}/planner/tasks/${encodeURIComponent(first.id)}/toggle`, { method: "POST" });
    const toggled = plannerTaskSchema.parse(await responseJson(toggledResponse, 200));
    assert.equal(toggled.state, "done");
    assert.ok(toggled.completedAt);

    const scheduledResponse = await fetch(`${apiBaseUrl}/planner/tasks/${encodeURIComponent(first.id)}/schedule`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ date: "2026-06-01" })
    });
    const scheduled = plannerTaskSchema.parse(await responseJson(scheduledResponse, 200));
    assert.equal(scheduled.scheduledDate, "2026-06-01");
    assert.equal(scheduled.dueDate, "2026-05-30");

    const smartScheduledResponse = await fetch(`${apiBaseUrl}/planner/tasks/${encodeURIComponent(second.id)}/schedule`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ preset: "smart", date: "2099-01-02", durationMinutes: 45 })
    });
    const smartScheduled = plannerTaskSchema.parse(await responseJson(smartScheduledResponse, 200));
    assert.match(smartScheduled.scheduledDate ?? "", /^2099-01-02T/);
    assert.equal(smartScheduled.metadata.scheduledDurationMinutes, 45);

    const updateResponse = await fetch(`${apiBaseUrl}/planner/tasks/${encodeURIComponent(second.id)}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Second planner task revised",
        priority: "low",
        dueDate: "2099-01-09",
        scheduledDate: "2099-01-03"
      })
    });
    const updated = plannerTaskSchema.parse(await responseJson(updateResponse, 200));
    assert.equal(updated.title, "Second planner task revised");
    assert.equal(updated.priority, "low");
    assert.equal(updated.dueDate, "2099-01-09");
    assert.equal(updated.scheduledDate, "2099-01-03");

    const reorderResponse = await fetch(`${apiBaseUrl}/planner/tasks/reorder`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ taskIds: [second.id, first.id] })
    });
    const reordered = plannerTaskSchema.array().parse(await responseJson(reorderResponse, 200));
    assert.deepEqual(reordered.map((task) => task.id), [second.id, first.id]);
    assert.deepEqual(reordered.map((task) => task.sortOrder), [1, 2]);

    const deleteResponse = await fetch(`${apiBaseUrl}/planner/tasks/${encodeURIComponent(second.id)}`, { method: "DELETE" });
    const archived = plannerTaskSchema.parse(await responseJson(deleteResponse, 200));
    assert.equal(archived.state, "archived");

    const bulkScheduleResponse = await fetch(`${apiBaseUrl}/planner/tasks/_bulk/schedule`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ taskIds: [first.id, second.id], date: "2099-02-01" })
    });
    const bulkScheduled = plannerTaskSchema.array().parse(await responseJson(bulkScheduleResponse, 200));
    assert.deepEqual(bulkScheduled.map((task) => task.scheduledDate), ["2099-02-01", "2099-02-01"]);

    const bulkToggleResponse = await fetch(`${apiBaseUrl}/planner/tasks/_bulk/toggle`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ taskIds: [first.id, second.id] })
    });
    const bulkToggled = plannerTaskSchema.array().parse(await responseJson(bulkToggleResponse, 200));
    assert.deepEqual(bulkToggled.map((task) => task.state), ["open", "done"]);
  } finally {
    service?.close();
    if (server) {
      await closeServer(server);
    }
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

function encodeBase64Url(value: string): string {
  return Buffer.from(value, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function plannerDecodeBase64Url(value: string): string {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf8");
}

function plannerWallClockMinutes(value: string, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit"
  }).formatToParts(new Date(value));
  const hours = Number.parseInt(parts.find((part) => part.type === "hour")?.value ?? "", 10);
  const minutes = Number.parseInt(parts.find((part) => part.type === "minute")?.value ?? "", 10);
  assert.ok(Number.isFinite(hours));
  assert.ok(Number.isFinite(minutes));
  return hours * 60 + minutes;
}

async function prepareApiBaseDir(baseDir: string): Promise<void> {
  await fs.mkdir(path.join(baseDir, "workflows"), { recursive: true });
  await fs.mkdir(path.join(baseDir, "src", "skills", "manifests"), { recursive: true });
}

async function responseJson(response: Response, expectedStatus: number): Promise<unknown> {
  const text = await response.text();
  assert.equal(response.status, expectedStatus, text);
  return JSON.parse(text);
}

async function responseText(response: Response, expectedStatus: number): Promise<string> {
  const text = await response.text();
  assert.equal(response.status, expectedStatus, text);
  return text;
}

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
    return;
  }
  process.env[name] = value;
}

async function waitForFile(filePath: string): Promise<void> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < 2_000) {
    try {
      await fs.access(filePath);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }
  assert.fail(`Timed out waiting for file: ${filePath}`);
}
