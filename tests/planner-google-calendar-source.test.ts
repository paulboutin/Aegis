import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { HarnessDatabase } from "../src/db/database";
import { createLocalKnowledgeStore } from "../src/knowledge";
import {
  GOOGLE_CALENDAR_PLANNER_READ_SCOPE,
  GoogleCalendarPlannerSourcePlugin,
  PlannerService,
  PlannerSourceArtifact,
  PlannerSourcePlugin,
  googleCalendarEventToPlannerArtifact,
  plannerArtifactId
} from "../src/planner";
import { closeServer, listen } from "./http-server-fixture";

test("google calendar planner source paginates events and maps event artifacts", async () => {
  const requests: URL[] = [];
  const server = http.createServer((request, response) => {
    assert.equal(request.headers.authorization, "Bearer calendar-token");
    assert.equal(request.headers.accept, "application/json");
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    requests.push(url);
    response.setHeader("content-type", "application/json");
    assert.equal(url.pathname, "/calendars/primary/events");
    assert.equal(url.searchParams.get("singleEvents"), "true");
    assert.equal(url.searchParams.get("orderBy"), "startTime");
    assert.equal(url.searchParams.get("conferenceDataVersion"), "1");
    assert.equal(url.searchParams.get("timeMin"), "2026-05-01T00:00:00.000Z");
    assert.equal(url.searchParams.get("timeMax"), "2026-05-31T00:00:00.000Z");
    if (!url.searchParams.get("pageToken")) {
      response.end(JSON.stringify({
        items: [{
          id: "event-1",
          etag: "\"etag-1\"",
          summary: "Launch review",
          description: "Review launch plan.\n\nZoom: https://example.zoom.us/j/123456789?pwd=secret",
          hangoutLink: "https://meet.google.com/abc-defg-hij",
          location: "Conference Room",
          updated: "2026-05-10T10:00:00.000Z",
          start: { dateTime: "2026-05-20T17:00:00-07:00", timeZone: "America/Los_Angeles" },
          end: { dateTime: "2026-05-20T18:00:00-07:00", timeZone: "America/Los_Angeles" },
          organizer: { displayName: "Jordan", email: "jordan@example.com" },
          attendees: [{ email: "agent@example.com", self: true, responseStatus: "accepted" }],
          eventType: "default",
          conferenceData: {
            conferenceId: "abc-defg-hij",
            conferenceSolution: { name: "Google Meet", key: { type: "hangoutsMeet" } },
            entryPoints: [
              { entryPointType: "video", label: "meet.google.com/abc-defg-hij", uri: "https://meet.google.com/abc-defg-hij" },
              { entryPointType: "phone", label: "+1 555-0100", uri: "tel:+15550100", pin: "123456" }
            ]
          }
        }],
        nextPageToken: "next"
      }));
      return;
    }
    response.end(JSON.stringify({
      items: [{
        id: "event-2",
        etag: "\"etag-2\"",
        summary: "OOO",
        start: { date: "2026-05-24" },
        end: { date: "2026-05-25" },
        organizer: { email: "agent@example.com", self: true },
        eventType: "outOfOffice"
      }]
    }));
  });
  try {
    const apiBaseUrl = await listen(server);
    const scopes: string[][] = [];
    const plugin = new GoogleCalendarPlannerSourcePlugin({
      apiBaseUrl,
      oauth: {
        async getAccessToken(_accountId, requiredScopes) {
          scopes.push(requiredScopes ?? []);
          return "calendar-token";
        }
      },
      pageSize: 1,
      maxResults: 2
    });
    const artifacts = [];
    for await (const artifact of plugin.iterArtifacts({
      accountId: "calendar-account",
      startDate: "2026-05-01T00:00:00.000Z",
      endDate: "2026-05-31T00:00:00.000Z"
    })) {
      artifacts.push(artifact);
    }

    assert.equal(requests.length, 2);
    assert.equal(requests[1]?.searchParams.get("pageToken"), "next");
    assert.deepEqual(scopes, [[GOOGLE_CALENDAR_PLANNER_READ_SCOPE]]);
    assert.equal(artifacts[0]?.source, "google-calendar");
    assert.equal(artifacts[0]?.sourceId, "event-1");
    assert.equal(artifacts[0]?.title, "Launch review");
    assert.equal(artifacts[0]?.sender, "Jordan <jordan@example.com>");
    assert.equal(artifacts[0]?.receivedAt, "2026-05-21T00:00:00.000Z");
    assert.equal(artifacts[0]?.rawData.calendarId, "primary");
    assert.equal(artifacts[0]?.rawData.calendarAccountId, "calendar-account");
    assert.equal(artifacts[0]?.rawData.location, "Conference Room");
    assert.equal(artifacts[0]?.rawData.description, "Review launch plan.\n\nZoom: https://example.zoom.us/j/123456789?pwd=secret");
    assert.equal(artifacts[0]?.rawData.hangoutLink, "https://meet.google.com/abc-defg-hij");
    assert.equal(artifacts[0]?.rawData.conferenceSolution, "Google Meet");
    assert.equal((artifacts[0]?.rawData.conferenceEntryPoints as Array<{ uri?: string }> | undefined)?.[1]?.uri, "tel:+15550100");
    assert.equal(artifacts[0]?.rawData.allDay, false);
    assert.equal(artifacts[1]?.rawData.eventType, "outOfOffice");
    assert.equal(artifacts[1]?.rawData.allDay, true);
  } finally {
    await closeServer(server);
  }
});

test("google calendar planner source counts pending events and maps redacted busy events", async () => {
  const server = http.createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    response.setHeader("content-type", "application/json");
    assert.equal(url.searchParams.get("maxResults"), "1");
    response.end(JSON.stringify({
      items: [{ id: "busy-1", visibility: "private", start: { dateTime: "2026-05-20T10:00:00Z" } }]
    }));
  });
  try {
    const apiBaseUrl = await listen(server);
    const plugin = new GoogleCalendarPlannerSourcePlugin({
      apiBaseUrl,
      oauth: {
        async getAccessToken() {
          return "calendar-token";
        }
      }
    });
    assert.equal(await plugin.countPending({
      accountId: "calendar-account",
      startDate: "2026-05-01T00:00:00.000Z",
      endDate: "2026-05-31T00:00:00.000Z"
    }), 1);

    const artifact = googleCalendarEventToPlannerArtifact({
      id: "busy-1",
      visibility: "private",
      start: { dateTime: "2026-05-20T10:00:00Z" }
    }, "calendar-account");
    assert.equal(artifact.title, "(busy)");
    assert.equal(artifact.isRedacted, true);
  } finally {
    await closeServer(server);
  }
});

test("google calendar planner source synthesizes meeting, vacation, informational, and redacted assessments", () => {
  const plugin = new GoogleCalendarPlannerSourcePlugin({
    oauth: {
      async getAccessToken() {
        return "calendar-token";
      }
    },
    highPriorityCalendarIds: ["exec-calendar"],
    highPriorityOrganizerEmails: ["ceo@example.com"]
  });

  const meeting = plugin.synthesizeAssessment(calendarArtifact({
    rawData: {
      calendarId: "exec-calendar",
      eventType: "default",
      attendees: [{ email: "agent@example.com" }, { email: "ceo@example.com" }],
      organizerEmail: "ceo@example.com"
    }
  }));
  assert.equal(meeting.itemType, "meeting");
  assert.equal(meeting.priority, "high");
  assert.deepEqual(meeting.actionItems, []);
  assert.equal((meeting.metadata.assessor as { taskCreationSuppressed?: unknown }).taskCreationSuppressed, true);

  const vacation = plugin.synthesizeAssessment(calendarArtifact({
    title: "OOO",
    body: "PTO",
    rawData: {
      eventType: "outOfOffice"
    }
  }));
  assert.equal(vacation.itemType, "vacation");
  assert.equal(vacation.priority, "medium");

  const focus = plugin.synthesizeAssessment(calendarArtifact({
    title: "Focus time",
    body: "Deep work block",
    rawData: {
      eventType: "default",
      attendees: []
    }
  }));
  assert.equal(focus.itemType, "informational");
  assert.equal(focus.priority, "low");

  const redacted = plugin.synthesizeAssessment(calendarArtifact({
    title: "(busy)",
    isRedacted: true,
    rawData: {
      eventType: "default"
    }
  }));
  assert.equal(redacted.itemType, "meeting");
  assert.equal(redacted.priority, "low");
});

test("google calendar refresh reprocesses changed etags and force refreshes unchanged events", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-planner-calendar-refresh-"));
  const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "agent-harness.db"));
  const knowledgeStore = createLocalKnowledgeStore(path.join(baseDir, "knowledge"));
  let tick = 0;
  let etag = "etag-1";
  const service = new PlannerService({
    database,
    knowledgeStore,
    now: () => `2026-05-24T12:${String(tick++).padStart(2, "0")}:00.000Z`
  });
  const plugin: PlannerSourcePlugin = {
    name: "google-calendar",
    label: "Google Calendar",
    order: 20,
    async *iterArtifacts() {
      yield calendarArtifact({ etag });
    },
    async countPending() {
      return 1;
    },
    assessorHint() {
      return "calendar";
    },
    searchableText(artifact) {
      return artifact.body;
    }
  };
  try {
    const first = await service.refreshSource({ plugin, accountId: "calendar-account" });
    const second = await service.refreshSource({ plugin, accountId: "calendar-account" });
    etag = "etag-2";
    const changed = await service.refreshSource({ plugin, accountId: "calendar-account" });
    const forced = await service.refreshSource({ plugin, accountId: "calendar-account", force: true });
    assert.equal(first.processedCount, 1);
    assert.equal(second.skippedCount, 1);
    assert.equal(changed.processedCount, 1);
    assert.equal(forced.processedCount, 1);
    assert.equal(database.getPlannerArtifact(plannerArtifactId("google-calendar", "calendar-account", "event-1"))?.etag, "etag-2");
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("google calendar refresh marks missing events deleted inside explicit refresh windows", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-planner-calendar-delete-"));
  const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "agent-harness.db"));
  const knowledgeStore = createLocalKnowledgeStore(path.join(baseDir, "knowledge"));
  let tick = 0;
  let artifacts = [
    calendarArtifact({ sourceId: "event-1", etag: "etag-1" }),
    calendarArtifact({ sourceId: "event-2", etag: "etag-1", title: "OOO", rawData: { eventType: "outOfOffice" } })
  ];
  const service = new PlannerService({
    database,
    knowledgeStore,
    now: () => `2026-05-24T13:${String(tick++).padStart(2, "0")}:00.000Z`
  });
  const plugin: PlannerSourcePlugin = {
    name: "google-calendar",
    label: "Google Calendar",
    order: 20,
    async *iterArtifacts() {
      for (const artifact of artifacts) {
        yield artifact;
      }
    },
    async countPending() {
      return artifacts.length;
    },
    assessorHint() {
      return "calendar";
    },
    searchableText(artifact) {
      return artifact.body;
    }
  };
  try {
    await service.refreshSource({
      plugin,
      accountId: "calendar-account",
      startDate: "2026-05-01T00:00:00.000Z",
      endDate: "2026-06-01T00:00:00.000Z"
    });
    artifacts = [calendarArtifact({ sourceId: "event-1", etag: "etag-1" })];
    const second = await service.refreshSource({
      plugin,
      accountId: "calendar-account",
      startDate: "2026-05-01T00:00:00.000Z",
      endDate: "2026-06-01T00:00:00.000Z"
    });
    assert.equal(second.metadata.deletedCount, 1);
    assert.equal(database.getPlannerArtifact(plannerArtifactId("google-calendar", "calendar-account", "event-1"))?.status, "active");
    assert.equal(database.getPlannerArtifact(plannerArtifactId("google-calendar", "calendar-account", "event-2"))?.status, "deleted");
    artifacts = [
      calendarArtifact({ sourceId: "event-1", etag: "etag-1" }),
      calendarArtifact({ sourceId: "event-2", etag: "etag-1", title: "OOO", rawData: { eventType: "outOfOffice" } })
    ];
    const restored = await service.refreshSource({
      plugin,
      accountId: "calendar-account",
      startDate: "2026-05-01T00:00:00.000Z",
      endDate: "2026-06-01T00:00:00.000Z"
    });
    assert.equal(restored.processedCount, 1);
    assert.equal(database.getPlannerArtifact(plannerArtifactId("google-calendar", "calendar-account", "event-2"))?.status, "active");
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

function calendarArtifact(overrides: Partial<PlannerSourceArtifact> = {}): PlannerSourceArtifact {
  return {
    source: "google-calendar",
    sourceId: "event-1",
    accountId: "calendar-account",
    title: "Launch review",
    body: "Review launch plan.",
    sender: "jordan@example.com",
    receivedAt: "2026-05-20T17:00:00.000Z",
    isRedacted: false,
    etag: "etag-1",
    rawData: {
      eventType: "default"
    },
    ...overrides
  };
}
