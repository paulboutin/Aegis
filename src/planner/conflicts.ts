import { createHash } from "node:crypto";

import {
  PlannerArtifactRecord,
  PlannerConflict,
  PlannerConflictArtifact,
  PlannerConflictImpact,
  PlannerConflictQuery,
  PlannerConflictResolutionPolicy,
  PlannerPriority,
  PlannerConflictSuppression
} from "./contracts";

interface PlannerConflictRange {
  artifact: PlannerArtifactRecord;
  ref: PlannerConflictArtifact;
  startMs: number;
  endMs: number;
  startValue: string;
  endValue: string;
  startDateOnly: boolean;
  endDateOnly: boolean;
  timeZone?: string;
  transparent: boolean;
  cancelled: boolean;
  holiday: boolean;
  priority: PlannerPriority;
  attendeeCount: number;
  attendeeSummary: PlannerConflictAttendeeSummary;
  eventType: string;
  redacted: boolean;
}

interface PlannerConflictAttendeeSummary {
  total: number;
  active: number;
  accepted: number;
  tentative: number;
  needsAction: number;
  declined: number;
}

export function buildPlannerConflicts(
  artifacts: PlannerArtifactRecord[],
  suppressions: PlannerConflictSuppression[],
  query: PlannerConflictQuery,
  options: { resolutionPolicy?: PlannerConflictResolutionPolicy } = {}
): PlannerConflict[] {
  const suppressionById = new Map(suppressions.map((suppression) => [suppression.conflictId, suppression]));
  const ranges = artifacts
    .map(plannerConflictRange)
    .filter((range): range is PlannerConflictRange => Boolean(range))
    .filter((range) => plannerConflictRangeMatchesQuery(range, query))
    .sort((left, right) => left.startMs - right.startMs || left.endMs - right.endMs);
  const conflicts: PlannerConflict[] = [];
  for (let leftIndex = 0; leftIndex < ranges.length; leftIndex += 1) {
    const left = ranges[leftIndex]!;
    for (let rightIndex = leftIndex + 1; rightIndex < ranges.length; rightIndex += 1) {
      const right = ranges[rightIndex]!;
      const leftBounds = plannerConflictRangeBounds(left, right.timeZone);
      const rightBounds = plannerConflictRangeBounds(right, left.timeZone);
      if (!plannerConflictRangesOverlap(leftBounds, rightBounds)) {
        continue;
      }
      const classification = plannerConflictClassification(left, right);
      if (classification.severity === "allowed" && !query.includeAllowed) {
        continue;
      }
      const startsAt = new Date(Math.max(leftBounds.startMs, rightBounds.startMs)).toISOString();
      const endsAt = new Date(Math.min(leftBounds.endMs, rightBounds.endMs)).toISOString();
      const id = plannerConflictId(left.ref.artifactId, right.ref.artifactId, startsAt, endsAt, classification.severity);
      const suppression = suppressionById.get(id);
      const resolution = plannerConflictResolution(left, right, classification, options.resolutionPolicy ?? "suggest");
      const conflict: PlannerConflict = {
        id,
        severity: classification.severity,
        status: suppression ? "suppressed" : "open",
        impact: resolution.impact,
        resolutionPolicy: resolution.policy,
        reason: classification.reason,
        startsAt,
        endsAt,
        artifacts: [left.ref, right.ref],
        resolution: resolution.resolution,
        suppression: suppression ? {
          reason: suppression.reason,
          createdAt: suppression.createdAt,
          updatedAt: suppression.updatedAt
        } : undefined,
        metadata: {
          allDayOverlap: left.ref.allDay || right.ref.allDay,
          transparentOverlap: left.transparent || right.transparent,
          attendeeSummaries: [
            { artifactId: left.ref.artifactId, ...left.attendeeSummary },
            { artifactId: right.ref.artifactId, ...right.attendeeSummary }
          ]
        }
      };
      conflicts.push(conflict);
    }
  }
  const filtered = conflicts.filter((conflict) => conflict.status === query.status);
  const offset = Math.max(0, Math.trunc(query.offset));
  return filtered.slice(offset, offset + query.limit);
}

function plannerConflictRange(artifact: PlannerArtifactRecord): PlannerConflictRange | undefined {
  if (artifact.source !== "google-calendar" || artifact.status !== "active") {
    return undefined;
  }
  const itemType = plannerEffectiveItemType(artifact);
  if (!itemType || !plannerConflictBlocksTime(itemType)) {
    return undefined;
  }
  const startValue = stringFromUnknown(artifact.sourceData.startTime) || artifact.receivedAt || "";
  const endValue = stringFromUnknown(artifact.sourceData.endTime);
  const timeZone = stringFromUnknown(artifact.sourceData.startTimeZone) || stringFromUnknown(artifact.sourceData.endTimeZone) || undefined;
  const startDateOnly = plannerDateOnly(startValue);
  const endDateOnly = plannerDateOnly(endValue);
  const displayStartMs = plannerTimeMs(startValue, timeZone);
  const displayEndMs = plannerTimeMs(endValue, timeZone);
  if (!Number.isFinite(displayStartMs) || !Number.isFinite(displayEndMs) || displayEndMs <= displayStartMs) {
    return undefined;
  }
  const allDay = artifact.sourceData.allDay === true || plannerDateOnly(startValue) || plannerDateOnly(endValue);
  const startMs = displayStartMs;
  const endMs = displayEndMs;
  const attendeeEmails = Array.isArray(artifact.sourceData.attendeeEmails)
    ? artifact.sourceData.attendeeEmails.filter((value): value is string => typeof value === "string")
    : [];
  const attendeeSummary = plannerConflictAttendeeSummary(artifact, attendeeEmails);
  const priority = plannerEffectivePriority(artifact);
  const ref: PlannerConflictArtifact = {
    artifactId: artifact.id,
    source: artifact.source,
    accountId: artifact.accountId,
    title: artifact.title,
    itemType,
    priority,
    startsAt: new Date(displayStartMs).toISOString(),
    endsAt: new Date(displayEndMs).toISOString(),
    allDay,
    calendarId: stringFromUnknown(artifact.sourceData.calendarId) || undefined,
    organizer: artifact.sender || stringFromUnknown(artifact.sourceData.organizerText) || undefined,
    attendeeEmails,
    location: stringFromUnknown(artifact.sourceData.location) || undefined
  };
  return {
    artifact,
    ref,
    startMs,
    endMs,
    startValue,
    endValue,
    startDateOnly,
    endDateOnly,
    timeZone,
    transparent: artifact.sourceData.transparency === "transparent",
    cancelled: artifact.sourceData.status === "cancelled",
    holiday: /\b(holiday|company holiday|observed)\b/i.test(`${artifact.title}\n${artifact.bodyPreview}`),
    priority,
    attendeeCount: attendeeSummary.active,
    attendeeSummary,
    eventType: stringFromUnknown(artifact.sourceData.eventType),
    redacted: artifact.isRedacted
  };
}

function plannerConflictRangeMatchesQuery(range: PlannerConflictRange, query: PlannerConflictQuery): boolean {
  if (range.cancelled) {
    return false;
  }
  const fromMs = plannerTimeMs(query.from);
  const toMs = plannerTimeMs(query.to);
  return (!Number.isFinite(fromMs) || range.endMs > fromMs) &&
    (!Number.isFinite(toMs) || range.startMs < toMs);
}

function plannerConflictRangeBounds(range: PlannerConflictRange, peerTimeZone?: string): { startMs: number; endMs: number } {
  const timeZone = range.timeZone ?? peerTimeZone;
  return {
    startMs: range.startDateOnly ? plannerTimeMs(range.startValue, timeZone) : range.startMs,
    endMs: range.endDateOnly ? plannerTimeMs(range.endValue, timeZone) : range.endMs
  };
}

function plannerConflictRangesOverlap(left: { startMs: number; endMs: number }, right: { startMs: number; endMs: number }): boolean {
  return Number.isFinite(left.startMs) &&
    Number.isFinite(left.endMs) &&
    Number.isFinite(right.startMs) &&
    Number.isFinite(right.endMs) &&
    right.startMs < left.endMs &&
    left.startMs < right.endMs;
}

function plannerConflictClassification(left: PlannerConflictRange, right: PlannerConflictRange): { severity: "hard" | "allowed"; reason: string } {
  if (left.transparent || right.transparent) {
    return { severity: "allowed", reason: "Transparent calendar event overlap is allowed." };
  }
  if (left.ref.allDay && right.ref.allDay) {
    return { severity: "allowed", reason: "All-day calendar events can overlap as whole-day context." };
  }
  if ((left.holiday && left.ref.allDay) || (right.holiday && right.ref.allDay)) {
    return { severity: "allowed", reason: "All-day holiday context can overlap timed meetings." };
  }
  if (left.ref.itemType === "vacation" && right.ref.itemType === "vacation") {
    return { severity: "allowed", reason: "Overlapping time-off records are informational." };
  }
  if (left.ref.itemType === "vacation" || right.ref.itemType === "vacation") {
    return { severity: "hard", reason: "Meeting overlaps time-off or out-of-office availability." };
  }
  return { severity: "hard", reason: "Meetings overlap on the calendar." };
}

function plannerConflictResolution(
  left: PlannerConflictRange,
  right: PlannerConflictRange,
  classification: { severity: "hard" | "allowed"; reason: string },
  configuredPolicy: PlannerConflictResolutionPolicy
): {
  impact: PlannerConflictImpact;
  policy: PlannerConflictResolutionPolicy;
  resolution: NonNullable<PlannerConflict["resolution"]>;
} {
  if (classification.severity === "allowed") {
    return {
      impact: "informational",
      policy: "manual",
      resolution: {
        summary: "No schedule change is recommended for this allowed overlap.",
        autoEligible: false,
        reasons: [classification.reason]
      }
    };
  }

  const leftScore = plannerPriorityScore(left.priority);
  const rightScore = plannerPriorityScore(right.priority);
  const winner = leftScore === rightScore ? undefined : leftScore > rightScore ? left : right;
  const loser = winner ? winner === left ? right : left : undefined;
  const impact = plannerConflictImpact(left, right, leftScore, rightScore);
  const policy = plannerConflictPolicy(left, right, loser, impact, configuredPolicy);
  const reasons = plannerConflictResolutionReasons(left, right, winner, loser, impact);
  const summary = loser
    ? `${loser.ref.title || "Lower-priority event"} should move if this conflict is resolved automatically or by an agent.`
    : "Review both events because they have matching priority.";
  return {
    impact,
    policy,
    resolution: {
      summary,
      winnerArtifactId: winner?.ref.artifactId,
      loserArtifactId: loser?.ref.artifactId,
      autoEligible: policy === "auto_low_risk",
      reasons
    }
  };
}

function plannerConflictImpact(left: PlannerConflictRange, right: PlannerConflictRange, leftScore: number, rightScore: number): PlannerConflictImpact {
  if (left.ref.itemType === "vacation" || right.ref.itemType === "vacation") {
    return "critical";
  }
  const highScore = Math.max(leftScore, rightScore);
  const lowScore = Math.min(leftScore, rightScore);
  if (highScore >= 3 && lowScore >= 3) {
    return "critical";
  }
  if (highScore >= 3 && lowScore < 3) {
    return "high";
  }
  if (highScore >= 2 && lowScore >= 2) {
    return "medium";
  }
  if (Math.max(left.attendeeCount, right.attendeeCount) > 1) {
    return "medium";
  }
  return "low";
}

function plannerConflictPolicy(
  left: PlannerConflictRange,
  right: PlannerConflictRange,
  loser: PlannerConflictRange | undefined,
  impact: PlannerConflictImpact,
  configuredPolicy: PlannerConflictResolutionPolicy
): PlannerConflictResolutionPolicy {
  const configuredRank = plannerResolutionPolicyRank(configuredPolicy);
  if (configuredRank <= plannerResolutionPolicyRank("manual")) {
    return "manual";
  }
  if (configuredRank <= plannerResolutionPolicyRank("suggest")) {
    return "suggest";
  }
  if (left.ref.itemType === "vacation" || right.ref.itemType === "vacation" || impact === "critical") {
    return "agent_draft";
  }
  if (configuredPolicy === "auto_tasks_only") {
    return "suggest";
  }
  if (configuredPolicy === "auto_low_risk" && loser && plannerLowRiskMovable(loser)) {
    return "auto_low_risk";
  }
  return "agent_draft";
}

function plannerConflictResolutionReasons(
  left: PlannerConflictRange,
  right: PlannerConflictRange,
  winner: PlannerConflictRange | undefined,
  loser: PlannerConflictRange | undefined,
  impact: PlannerConflictImpact
): string[] {
  const reasons = [
    `Impact is ${impact}.`,
    `${left.ref.title || "Left event"} is ${left.priority} priority.`,
    `${right.ref.title || "Right event"} is ${right.priority} priority.`,
    `${left.ref.title || "Left event"} has ${plannerConflictAttendeeReason(left)}.`,
    `${right.ref.title || "Right event"} has ${plannerConflictAttendeeReason(right)}.`
  ];
  if (winner && loser) {
    reasons.push(`${winner.ref.title || "Higher-priority event"} outranks ${loser.ref.title || "lower-priority event"}.`);
  }
  if (left.ref.itemType === "vacation" || right.ref.itemType === "vacation") {
    reasons.push("Time off and out-of-office events protect availability.");
  }
  return reasons;
}

function plannerLowRiskMovable(range: PlannerConflictRange): boolean {
  return range.priority === "low" &&
    plannerConflictCanMove(range.ref.itemType) &&
    range.attendeeCount <= 1 &&
    !range.ref.allDay &&
    !range.redacted &&
    range.eventType !== "outOfOffice";
}

function plannerConflictAttendeeSummary(artifact: PlannerArtifactRecord, attendeeEmails: string[]): PlannerConflictAttendeeSummary {
  const attendees = Array.isArray(artifact.sourceData.attendees)
    ? artifact.sourceData.attendees.filter(isRecord)
    : [];
  if (attendees.length === 0) {
    return {
      total: attendeeEmails.length,
      active: attendeeEmails.length,
      accepted: attendeeEmails.length,
      tentative: 0,
      needsAction: 0,
      declined: 0
    };
  }
  let accepted = 0;
  let tentative = 0;
  let needsAction = 0;
  let declined = 0;
  for (const attendee of attendees) {
    const status = stringFromUnknown(attendee.responseStatus) || "needsAction";
    if (status === "declined") {
      declined += 1;
    } else if (status === "tentative") {
      tentative += 1;
    } else if (status === "accepted") {
      accepted += 1;
    } else {
      needsAction += 1;
    }
  }
  return {
    total: attendees.length,
    active: accepted + tentative + needsAction,
    accepted,
    tentative,
    needsAction,
    declined
  };
}

function plannerConflictAttendeeReason(range: PlannerConflictRange): string {
  const summary = range.attendeeSummary;
  if (summary.total === 0) {
    return "no invited attendees";
  }
  const parts = [
    `${summary.active} active attendee${summary.active === 1 ? "" : "s"}`,
    summary.declined ? `${summary.declined} declined` : "",
    summary.needsAction ? `${summary.needsAction} not responded` : ""
  ].filter(Boolean);
  return `${parts.join(", ")} out of ${summary.total} invited`;
}

function plannerResolutionPolicyRank(policy: PlannerConflictResolutionPolicy): number {
  return ["manual", "suggest", "agent_draft", "auto_tasks_only", "auto_low_risk"].indexOf(policy);
}

function plannerPriorityScore(priority: PlannerPriority): number {
  return priority === "high" ? 3 : priority === "medium" ? 2 : 1;
}

function plannerConflictId(leftId: string, rightId: string, startsAt: string, endsAt: string, severity: string): string {
  const [first, second] = [leftId, rightId].sort();
  const digest = createHash("sha256").update([first, second, startsAt, endsAt, severity].join("|")).digest("hex").slice(0, 16);
  return `planner_conflict_${digest}`;
}

function plannerEffectivePriority(artifact: PlannerArtifactRecord): PlannerPriority {
  const override = typeof artifact.override.priority === "string" ? artifact.override.priority : undefined;
  const priority = override ?? artifact.assessment?.priority;
  return priority === "high" || priority === "medium" || priority === "low" ? priority : "medium";
}

function plannerEffectiveItemType(artifact: PlannerArtifactRecord): PlannerConflictArtifact["itemType"] | undefined {
  const override = typeof artifact.override.itemType === "string" ? artifact.override.itemType : undefined;
  const itemType = override ?? artifact.assessment?.itemType;
  return itemType === "meeting" || itemType === "appointment" || itemType === "event" || itemType === "vacation" || itemType === "task" || itemType === "informational" || itemType === "discard"
    ? itemType
    : undefined;
}

function plannerConflictBlocksTime(itemType: PlannerConflictArtifact["itemType"] | undefined): boolean {
  return itemType === "meeting" || itemType === "appointment" || itemType === "event" || itemType === "vacation";
}

function plannerConflictCanMove(itemType: PlannerConflictArtifact["itemType"] | undefined): boolean {
  return itemType === "meeting" || itemType === "appointment" || itemType === "event";
}

function plannerTimeMs(value: string | undefined, timeZone?: string): number {
  if (!value) {
    return Number.NaN;
  }
  if (plannerDateOnly(value)) {
    const [year, month, day] = value.split("-").map((part) => Number.parseInt(part, 10));
    if (timeZone) {
      return plannerDateOnlyMsInZone({ year, month, day }, timeZone);
    }
    return Date.UTC(year, month - 1, day, 0, 0, 0, 0);
  }
  const date = new Date(value);
  return date.getTime();
}

function plannerDateOnlyMsInZone(date: { year: number; month: number; day: number }, timeZone: string): number {
  const guess = new Date(Date.UTC(date.year, date.month - 1, date.day, 0, 0, 0, 0));
  const actual = plannerWallDateTimeInZone(guess, timeZone);
  if (!actual) {
    return guess.getTime();
  }
  const desiredUtcMs = Date.UTC(date.year, date.month - 1, date.day, 0, 0, 0, 0);
  const actualUtcMs = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hours, actual.minutes, 0, 0);
  return guess.getTime() - (actualUtcMs - desiredUtcMs);
}

function plannerWallDateTimeInZone(date: Date, timeZone: string): { year: number; month: number; day: number; hours: number; minutes: number } | undefined {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).formatToParts(date);
    const values = new Map(parts.map((part) => [part.type, part.value]));
    return {
      year: Number(values.get("year")),
      month: Number(values.get("month")),
      day: Number(values.get("day")),
      hours: Number(values.get("hour")) % 24,
      minutes: Number(values.get("minute"))
    };
  } catch {
    return undefined;
  }
}

function plannerDateOnly(value: string | undefined): boolean {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
}

function stringFromUnknown(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
