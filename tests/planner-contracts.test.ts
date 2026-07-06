import assert from "node:assert/strict";
import test from "node:test";

import {
  buildPlannerConflicts,
  plannerAskInputSchema,
  plannerAssessmentSchema,
  plannerArtifactRecordSchema,
  plannerBulkScheduleTasksInputSchema,
  plannerBulkToggleTasksInputSchema,
  plannerClassifyArtifactInputSchema,
  plannerCreateCalendarEventInputSchema,
  plannerConflictQuerySchema,
  plannerConflictSchema,
  plannerConflictUnsuppressionSchema,
  plannerSuppressConflictInputSchema,
  plannerKnownSourceSchema,
  plannerPendingCountsSchema,
  plannerRefreshInputSchema,
  rankPlannerAskResults,
  plannerScheduleTaskInputSchema,
  plannerSearchInputSchema,
  plannerSettingsInputSchema,
  plannerSettingsSchema,
  plannerSourceArtifactSchema,
  plannerSourceCapabilitySchema,
  plannerSourceSchema,
  plannerTaskSchema,
  plannerUpdateTaskInputSchema,
  rewritePlannerAskQuery
} from "../src/planner";

function calendarConflictArtifact(overrides: {
  id: string;
  title: string;
  priority: "low" | "medium" | "high";
  startTime: string;
  endTime: string;
  allDay?: boolean;
  attendeeEmails?: string[];
  attendees?: Array<{ email: string; responseStatus?: string }>;
}) {
  return plannerArtifactRecordSchema.parse({
    id: overrides.id,
    source: "google-calendar",
    sourceId: overrides.id,
    accountId: "acct_google",
    title: overrides.title,
    bodyPreview: "",
    sender: "organizer@example.com",
    receivedAt: overrides.startTime,
    isRedacted: false,
    sourceData: {
      startTime: overrides.startTime,
      endTime: overrides.endTime,
      allDay: overrides.allDay ?? false,
      calendarId: "primary",
      attendees: overrides.attendees ?? [],
      attendeeEmails: overrides.attendeeEmails ?? overrides.attendees?.map((attendee) => attendee.email) ?? []
    },
    assessment: {
      itemType: "meeting",
      excluded: false,
      priority: overrides.priority,
      actionItems: [],
      summary: overrides.title,
      assessedAt: "2026-05-24T12:00:00.000Z"
    },
    override: {},
    status: "active",
    createdAt: "2026-05-24T12:00:00.000Z",
    updatedAt: "2026-05-24T12:00:00.000Z"
  });
}

test("planner source artifacts validate strict Gmail and Calendar records", () => {
  const gmail = plannerSourceArtifactSchema.parse({
    source: "gmail",
    sourceId: "msg_123",
    accountId: "acct_google",
    title: "Follow up on proposal",
    body: "Can you review the proposal by Friday?",
    sender: "sender@example.com",
    receivedAt: "2026-05-24T12:00:00.000Z",
    rawData: {
      threadId: "thread_123",
      labelIds: ["INBOX"]
    }
  });
  assert.equal(gmail.source, "gmail");
  assert.equal(gmail.isRedacted, false);
  assert.equal(gmail.etag, "");

  const calendar = plannerSourceArtifactSchema.parse({
    source: "google-calendar",
    sourceId: "event_123",
    accountId: "acct_google",
    title: "OOO",
    body: "",
    sender: "calendar@example.com",
    receivedAt: "2026-06-01",
    isRedacted: true,
    etag: "\"abc\"",
    rawData: {
      startTime: "2026-06-01",
      endTime: "2026-06-05",
      allDay: true,
      eventType: "outOfOffice"
    }
  });
  assert.equal(calendar.source, "google-calendar");
  assert.equal(calendar.rawData.eventType, "outOfOffice");
});

test("planner conflict ranking discounts declined attendees", () => {
  const conflicts = buildPlannerConflicts([
    calendarConflictArtifact({
      id: "event-high",
      title: "Customer escalation",
      priority: "high",
      startTime: "2026-05-25T16:00:00.000Z",
      endTime: "2026-05-25T17:00:00.000Z",
      attendees: [{ email: "customer@example.com", responseStatus: "accepted" }]
    }),
    calendarConflictArtifact({
      id: "event-low",
      title: "Optional project readout",
      priority: "low",
      startTime: "2026-05-25T16:30:00.000Z",
      endTime: "2026-05-25T17:30:00.000Z",
      attendees: [
        { email: "one@example.com", responseStatus: "accepted" },
        { email: "two@example.com", responseStatus: "declined" },
        { email: "three@example.com", responseStatus: "declined" },
        { email: "four@example.com", responseStatus: "declined" },
        { email: "five@example.com", responseStatus: "declined" },
        { email: "six@example.com", responseStatus: "declined" }
      ]
    })
  ], [], plannerConflictQuerySchema.parse({}), { resolutionPolicy: "auto_low_risk" });

  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0]?.resolutionPolicy, "auto_low_risk");
  assert.equal(conflicts[0]?.resolution?.autoEligible, true);
  assert.equal(conflicts[0]?.resolution?.loserArtifactId, "event-low");
  assert.deepEqual(conflicts[0]?.metadata?.attendeeSummaries, [
    { artifactId: "event-high", total: 1, active: 1, accepted: 1, tentative: 0, needsAction: 0, declined: 0 },
    { artifactId: "event-low", total: 6, active: 1, accepted: 1, tentative: 0, needsAction: 0, declined: 5 }
  ]);
  assert.ok(conflicts[0]?.resolution?.reasons?.some((reason) => /1 active attendee, 5 declined out of 6 invited/.test(reason)));
});

test("planner source artifacts validate Slack and reject unknown sources", () => {
  assert.equal(plannerKnownSourceSchema.parse("slack"), "slack");
  assert.equal(plannerSourceSchema.parse("slack"), "slack");
  const slack = plannerSourceArtifactSchema.parse({
    source: "slack",
    sourceId: "slack_123",
    accountId: "acct_slack",
    title: "Question",
    body: "Can you check this?",
    sender: "teammate@example.com"
  });
  assert.equal(slack.source, "slack");
  assert.throws(() => plannerSourceArtifactSchema.parse({
    source: "unknown",
    sourceId: "source_123",
    accountId: "acct_unknown",
    title: "Question",
    body: "Can you check this?",
    sender: "teammate@example.com"
  }), /Invalid enum value/);
});

test("planner source artifacts enforce strict top-level fields", () => {
  assert.throws(() => plannerSourceArtifactSchema.parse({
    source: "gmail",
    sourceId: "msg_extra",
    accountId: "acct_google",
    title: "Extra field",
    body: "Body",
    sender: "sender@example.com",
    threadId: "must-live-under-rawData"
  }), /Unrecognized key/);
});

test("planner assessments validate output enums and memory suggestions", () => {
  const assessment = plannerAssessmentSchema.parse({
    itemType: "task",
    excluded: false,
    priority: "high",
    actionItems: ["Review the proposal."],
    summary: "Sender asked for proposal review.",
    assessedAt: "2026-05-24T12:05:00.000Z",
    memoryCandidates: [{
      type: "user-preference",
      scope: "global",
      category: "preference",
      content: "User prefers proposal follow-ups to be tracked as planner tasks.",
      confidence: 0.74,
      tags: ["planner-source", "gmail"],
      metadata: {
        artifactId: "gmail:msg_123"
      }
    }]
  });
  assert.equal(assessment.itemType, "task");
  assert.equal(assessment.keyPoints.length, 0);
  assert.equal(assessment.memoryCandidates[0]?.category, "preference");

  assert.throws(() => plannerAssessmentSchema.parse({
    itemType: "reminder",
    excluded: false,
    priority: "high",
    actionItems: [],
    summary: "Bad item type.",
    assessedAt: "2026-05-24T12:05:00.000Z"
  }), /Invalid enum value/);

  assert.throws(() => plannerAssessmentSchema.parse({
    itemType: "task",
    excluded: false,
    priority: "urgent",
    actionItems: [],
    summary: "Bad priority.",
    assessedAt: "2026-05-24T12:05:00.000Z"
  }), /Invalid enum value/);
});

test("planner artifact records keep source evidence separate from assessment and overrides", () => {
  const artifact = plannerArtifactRecordSchema.parse({
    id: "gmail:msg_123",
    source: "gmail",
    sourceId: "msg_123",
    accountId: "acct_google",
    title: "Follow up on proposal",
    bodyPreview: "Can you review the proposal by Friday?",
    sender: "sender@example.com",
    receivedAt: "2026-05-24T12:00:00.000Z",
    isRedacted: false,
    sourceData: {
      threadId: "thread_123"
    },
    assessment: {
      itemType: "task",
      excluded: false,
      priority: "high",
      actionItems: ["Review the proposal."],
      summary: "Sender asked for proposal review.",
      assessedAt: "2026-05-24T12:05:00.000Z"
    },
    override: {
      itemType: "informational"
    },
    knowledgeCollectionId: "planner-gmail-acct_google",
    knowledgeDocumentId: "gmail:msg_123",
    status: "active",
    createdAt: "2026-05-24T12:00:00.000Z",
    updatedAt: "2026-05-24T12:05:00.000Z"
  });
  assert.equal(artifact.assessment?.itemType, "task");
  assert.equal(artifact.override.itemType, "informational");
});

test("planner task contract stays separate from workflow task contracts", () => {
  const task = plannerTaskSchema.parse({
    id: "ptask_123",
    artifactId: "gmail:msg_123",
    isManual: false,
    title: "Review the proposal.",
    priority: "high",
    state: "open",
    dueDate: null,
    scheduledDate: "2026-05-25",
    completedAt: null,
    sortOrder: 1,
    createdAt: "2026-05-24T12:05:00.000Z",
    updatedAt: "2026-05-24T12:05:00.000Z"
  });
  assert.equal(task.isManual, false);
  assert.equal(task.description, "");
  assert.equal(task.metadata && Object.keys(task.metadata).length, 0);

  assert.throws(() => plannerTaskSchema.parse({
    id: "ptask_123",
    runId: "run_should_not_exist",
    isManual: false,
    title: "Review the proposal.",
    priority: "high",
    state: "open",
    createdAt: "2026-05-24T12:05:00.000Z",
    updatedAt: "2026-05-24T12:05:00.000Z"
  }), /Unrecognized key/);
});

test("planner API input contracts validate defaults and mutual exclusions", () => {
  const refresh = plannerRefreshInputSchema.parse({});
  assert.deepEqual(refresh.sources, []);
  assert.equal(refresh.force, false);

  assert.deepEqual(plannerPendingCountsSchema.parse({
    total: 3,
    sources: {
      gmail: 2,
      "google-calendar": 1
    }
  }).sources, {
    gmail: 2,
    "google-calendar": 1
  });

  assert.equal(plannerScheduleTaskInputSchema.parse({ preset: "today" }).preset, "today");
  assert.equal(plannerScheduleTaskInputSchema.parse({ date: "2026-05-25" }).date, "2026-05-25");
  assert.equal(plannerScheduleTaskInputSchema.parse({ preset: "smart", date: "2026-05-25", durationMinutes: 45 }).durationMinutes, 45);
  assert.equal(plannerScheduleTaskInputSchema.parse({ preset: "smart", placement: "before-next-meeting", durationMinutes: 30 }).placement, "before-next-meeting");
  assert.throws(() => plannerScheduleTaskInputSchema.parse({ preset: "today", date: "2026-05-25" }), /exactly one/i);
  assert.throws(() => plannerScheduleTaskInputSchema.parse({}), /exactly one/i);
  assert.deepEqual(plannerBulkToggleTasksInputSchema.parse({ taskIds: ["task-1", "task-2"] }).taskIds, ["task-1", "task-2"]);
  assert.equal(plannerBulkScheduleTasksInputSchema.parse({ taskIds: ["task-1"], preset: "smart", durationMinutes: 30 }).durationMinutes, 30);
  assert.equal(plannerBulkScheduleTasksInputSchema.parse({ taskIds: ["task-1"], preset: "smart", placement: "open-slot", durationMinutes: 30 }).placement, "open-slot");
  assert.throws(() => plannerBulkScheduleTasksInputSchema.parse({ taskIds: ["task-1"], preset: "today", date: "2026-05-25" }), /exactly one/i);
  assert.equal(plannerUpdateTaskInputSchema.parse({ title: "Revise brief" }).title, "Revise brief");
  assert.throws(() => plannerUpdateTaskInputSchema.parse({}), /at least one/i);
  assert.equal(plannerConflictUnsuppressionSchema.parse({ conflictId: "conflict-1", deleted: true }).deleted, true);

  assert.equal(plannerClassifyArtifactInputSchema.parse({ itemType: "vacation" }).itemType, "vacation");
  assert.equal(plannerClassifyArtifactInputSchema.parse({ itemType: "appointment" }).itemType, "appointment");
  assert.equal(plannerClassifyArtifactInputSchema.parse({ itemType: "event" }).itemType, "event");
  assert.equal(plannerCreateCalendarEventInputSchema.parse({
    title: "Dentist cleaning",
    start: "2026-05-27T16:00:00.000Z",
    end: "2026-05-27T16:30:00.000Z",
    itemType: "appointment"
  }).calendarId, "primary");
  assert.equal(plannerCreateCalendarEventInputSchema.parse({
    title: "Out of office",
    start: "2026-05-27",
    end: "2026-05-28",
    allDay: true
  }).allDay, true);
  assert.equal(plannerCreateCalendarEventInputSchema.parse({
    title: "Weekly sync",
    start: "2026-05-27T16:00:00.000Z",
    end: "2026-05-27T16:30:00.000Z",
    timeZone: "America/Los_Angeles",
    recurrenceRule: "FREQ=WEEKLY;BYDAY=WE",
    attendees: ["teammate@example.com"],
    conferenceProvider: "zoom",
    conferenceAccountId: "oauth_zoom"
  }).conferenceProvider, "zoom");
});

test("planner ask ranking prefers exact future calendar events for next appointment questions", () => {
  const ranked = rankPlannerAskResults("When is Ozzys next grooming Apt?", [{
    artifactId: "calendar:hotel",
    source: "google-calendar",
    accountId: "acct_google",
    title: "Pixar Place Hotel",
    snippet: "Family trip. Starts: 2026-05-22. Ozzy is mentioned in travel notes.",
    receivedAt: "2026-05-22T00:00:00.000Z",
    itemType: "meeting",
    score: 0.91,
    citation: { label: "Pixar Place Hotel", uri: "aegis://planner/artifacts/calendar%3Ahotel" },
    metadata: { startTime: "2026-05-22T00:00:00.000Z", allDay: true }
  }, {
    artifactId: "calendar:grooming",
    source: "google-calendar",
    accountId: "acct_google",
    title: "Ozzy grooming",
    snippet: "Starts: 2026-06-01T16:00:00.000Z Location: Oh My Dog! Grooming",
    receivedAt: "2026-06-01T16:00:00.000Z",
    itemType: "meeting",
    score: 0.74,
    citation: { label: "Ozzy grooming", uri: "aegis://planner/artifacts/calendar%3Agrooming" },
    metadata: { startTime: "2026-06-01T16:00:00.000Z", location: "Oh My Dog! Grooming" }
  }, {
    artifactId: "calendar:birthday",
    source: "google-calendar",
    accountId: "acct_google",
    title: "Ozzys Birthday",
    snippet: "Starts: 2026-05-19T00:00:00.000Z",
    receivedAt: "2026-05-19T00:00:00.000Z",
    itemType: "meeting",
    score: 0.88,
    citation: { label: "Ozzys Birthday", uri: "aegis://planner/artifacts/calendar%3Abirthday" },
    metadata: { startTime: "2026-05-19T00:00:00.000Z", allDay: true }
  }], "2026-05-24T19:52:00.000Z");

  assert.equal(ranked[0]?.artifactId, "calendar:grooming");
});

test("planner search and ask contracts require grounded queries and bounded retrieval", () => {
  const search = plannerSearchInputSchema.parse({
    query: "GSS Cyber contract",
    sources: ["gmail"],
    limit: 5
  });
  assert.equal(search.limit, 5);
  assert.equal(search.includeDiagnostics, false);

  const ask = plannerAskInputSchema.parse({
    messages: [{ role: "user", content: "What meetings do I have this week?" }],
    sources: ["google-calendar"]
  });
  assert.equal(ask.k, 10);
  assert.equal(ask.stream, false);
  const todayRewrite = rewritePlannerAskQuery("What meetings do I have today?", "2026-05-25T15:30:00.000Z");
  assert.match(todayRewrite.query, /2026-05-25/);
  assert.match(todayRewrite.from ?? "", /2026-05-25/);
  assert.match(todayRewrite.to ?? "", /2026-05-26/);
  const upcomingRewrite = rewritePlannerAskQuery("When is Ozzy's next grooming appointment?", "2026-05-25T15:30:00.000Z");
  assert.match(upcomingRewrite.query, /upcoming/);
  assert.equal(upcomingRewrite.from, "2026-05-25T15:30:00.000Z");

  const conflictQuery = plannerConflictQuerySchema.parse({
    includeAllowed: true,
    status: "suppressed",
    limit: 5
  });
  assert.equal(conflictQuery.includeAllowed, true);
  assert.equal(conflictQuery.status, "suppressed");
  assert.equal(conflictQuery.limit, 5);

  const conflict = plannerConflictSchema.parse({
    id: "planner_conflict_123",
    severity: "hard",
    status: "open",
    impact: "medium",
    resolutionPolicy: "suggest",
    reason: "Meetings overlap on the calendar.",
    startsAt: "2026-05-20T17:30:00.000Z",
    endsAt: "2026-05-20T18:00:00.000Z",
    artifacts: [{
      artifactId: "event-1",
      source: "google-calendar",
      accountId: "acct_google",
      title: "Launch review",
      itemType: "meeting",
      priority: "medium",
      startsAt: "2026-05-20T17:00:00.000Z",
      endsAt: "2026-05-20T18:00:00.000Z",
      allDay: false
    }, {
      artifactId: "event-2",
      source: "google-calendar",
      accountId: "acct_google",
      title: "Launch overlap",
      itemType: "meeting",
      priority: "medium",
      startsAt: "2026-05-20T17:30:00.000Z",
      endsAt: "2026-05-20T18:30:00.000Z",
      allDay: false
    }]
  });
  assert.equal(conflict.artifacts.length, 2);
  assert.equal(conflict.impact, "medium");
  assert.equal(plannerSuppressConflictInputSchema.parse({}).reason, "");

  const settings = plannerSettingsInputSchema.parse({
    enabledSources: ["gmail"],
    gmailLookbackDays: 30,
    calendarDaysBack: 14,
    calendarDaysAhead: 120,
    highPriorityCalendarIds: ["exec-calendar"],
    mediumPriorityCalendarIds: ["team-calendar"],
    highPriorityContacts: ["jordan@example.com"],
    conflictResolutionPolicy: "agent_draft",
    assessmentFallbackMode: "heuristic",
    retrievalBackend: "hybrid"
  });
  assert.deepEqual(settings.enabledSources, ["gmail"]);
  assert.equal(settings.conflictResolutionPolicy, "agent_draft");
  assert.equal(settings.assessmentFallbackMode, "heuristic");
  assert.equal(plannerSettingsSchema.parse({ ...settings, updatedAt: "2026-05-24T12:00:00.000Z" }).retrievalBackend, "hybrid");
  assert.equal(plannerSourceCapabilitySchema.parse({
    source: "slack",
    label: "Slack",
    connectorId: "slack",
    defaultEnabled: false,
    requiredScopes: ["channels:read", "channels:history", "users:read"],
    supportedItemTypes: ["task", "informational", "discard"],
    searchableTextBehavior: "Indexes channel messages."
  }).refreshWindow, "date-range");

  assert.throws(() => plannerSearchInputSchema.parse({ query: "", limit: 5 }), /String must contain/);
  assert.throws(() => plannerAskInputSchema.parse({ messages: [], k: 10 }), /Array must contain/);
  assert.throws(() => plannerConflictQuerySchema.parse({ limit: 500 }), /Number must be less than or equal/);
  assert.throws(() => plannerSettingsInputSchema.parse({ gmailLookbackDays: 0 }), /Number must be greater than or equal/);
  assert.throws(() => plannerAskInputSchema.parse({
    messages: [{ role: "user", content: "Show me tasks" }],
    k: 100
  }), /less than or equal/);
});

test("planner conflict impact ranks higher-priority events over lower-priority events", () => {
  const conflicts = buildPlannerConflicts([
    calendarConflictArtifact({
      id: "event-high",
      title: "Executive review",
      priority: "high",
      startTime: "2026-05-25T16:00:00.000Z",
      endTime: "2026-05-25T17:00:00.000Z",
      attendeeEmails: ["ceo@example.com"]
    }),
    calendarConflictArtifact({
      id: "event-low",
      title: "Desk cleanup block",
      priority: "low",
      startTime: "2026-05-25T16:30:00.000Z",
      endTime: "2026-05-25T17:30:00.000Z"
    })
  ], [], plannerConflictQuerySchema.parse({}), { resolutionPolicy: "auto_low_risk" });

  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0]?.impact, "high");
  assert.equal(conflicts[0]?.resolutionPolicy, "auto_low_risk");
  assert.equal(conflicts[0]?.resolution?.winnerArtifactId, "event-high");
  assert.equal(conflicts[0]?.resolution?.loserArtifactId, "event-low");
  assert.equal(conflicts[0]?.resolution?.autoEligible, true);
});

test("planner conflicts preserve local date for all-day calendar overlaps", () => {
  const conflicts = buildPlannerConflicts([
    calendarConflictArtifact({
      id: "event-all-day",
      title: "Happy birthday!",
      priority: "medium",
      startTime: "2026-07-01",
      endTime: "2026-07-02",
      allDay: true
    }),
    calendarConflictArtifact({
      id: "event-timed",
      title: "Gary - Product Discussion",
      priority: "medium",
      startTime: "2026-07-01T09:00:00-07:00",
      endTime: "2026-07-01T10:00:00-07:00"
    })
  ], [], plannerConflictQuerySchema.parse({}), { resolutionPolicy: "suggest" });

  assert.equal(conflicts.length, 1);
  const startsAt = new Date(conflicts[0]!.startsAt);
  assert.equal(startsAt.getFullYear(), 2026);
  assert.equal(startsAt.getMonth(), 6);
  assert.equal(startsAt.getDate(), 1);
});

test("planner conflicts do not spill all-day events into adjacent local days", () => {
  const conflicts = buildPlannerConflicts([
    calendarConflictArtifact({
      id: "event-all-day",
      title: "Happy birthday!",
      priority: "medium",
      startTime: "2026-07-01",
      endTime: "2026-07-02",
      allDay: true
    }),
    calendarConflictArtifact({
      id: "event-before",
      title: "Previous day lunch",
      priority: "medium",
      startTime: "2026-06-30T11:30:00-07:00",
      endTime: "2026-06-30T12:30:00-07:00"
    }),
    calendarConflictArtifact({
      id: "event-during",
      title: "July 1 discussion",
      priority: "medium",
      startTime: "2026-07-01T09:00:00-07:00",
      endTime: "2026-07-01T10:00:00-07:00"
    }),
    calendarConflictArtifact({
      id: "event-after",
      title: "Next day coffee",
      priority: "medium",
      startTime: "2026-07-02T09:00:00-07:00",
      endTime: "2026-07-02T10:00:00-07:00"
    })
  ], [], plannerConflictQuerySchema.parse({}), { resolutionPolicy: "suggest" });

  assert.equal(conflicts.length, 1);
  assert.deepEqual(conflicts[0]?.artifacts.map((artifact) => artifact.artifactId).sort(), ["event-all-day", "event-during"]);
  const startsAt = new Date(conflicts[0]!.startsAt);
  assert.equal(startsAt.getFullYear(), 2026);
  assert.equal(startsAt.getMonth(), 6);
  assert.equal(startsAt.getDate(), 1);
});
