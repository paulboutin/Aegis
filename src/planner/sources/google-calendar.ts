import {
  PlannerAssessment,
  PlannerIngestInput,
  PlannerPendingInput,
  PlannerPriority,
  PlannerSourceArtifact,
  PlannerSourcePlugin
} from "../contracts";
import { boundedPlannerSourceNonnegativeInteger, boundedPlannerSourcePositiveInteger } from "./source-options";

export const GOOGLE_CALENDAR_PLANNER_READ_SCOPE = "https://www.googleapis.com/auth/calendar.events.readonly";
export const GOOGLE_CALENDAR_PLANNER_WRITE_SCOPE = "https://www.googleapis.com/auth/calendar.events";

export interface GoogleCalendarPlannerOAuthRuntime {
  getAccessToken(accountId: string, requiredScopes?: string[]): Promise<string>;
}

export interface GoogleCalendarPlannerSourcePluginOptions {
  oauth: GoogleCalendarPlannerOAuthRuntime;
  apiBaseUrl?: string;
  calendarId?: string;
  maxResults?: number;
  pageSize?: number;
  defaultDaysBack?: number;
  defaultDaysAhead?: number;
  highPriorityCalendarIds?: string[];
  mediumPriorityCalendarIds?: string[];
  highPriorityOrganizerEmails?: string[];
}

interface GoogleCalendarEventsResponse {
  items?: GoogleCalendarApiEvent[];
  nextPageToken?: string;
}

interface GoogleCalendarApiEvent {
  id: string;
  iCalUID?: string;
  etag?: string;
  status?: string;
  htmlLink?: string;
  hangoutLink?: string;
  summary?: string;
  description?: string;
  location?: string;
  created?: string;
  updated?: string;
  start?: GoogleCalendarApiEventDate;
  end?: GoogleCalendarApiEventDate;
  organizer?: GoogleCalendarPerson;
  creator?: GoogleCalendarPerson;
  attendees?: GoogleCalendarPerson[];
  recurrence?: string[];
  recurringEventId?: string;
  eventType?: string;
  transparency?: string;
  visibility?: string;
  conferenceData?: GoogleCalendarConferenceData;
}

interface GoogleCalendarApiEventDate {
  date?: string;
  dateTime?: string;
  timeZone?: string;
}

interface GoogleCalendarPerson {
  email?: string;
  displayName?: string;
  self?: boolean;
  responseStatus?: string;
}

interface GoogleCalendarConferenceData {
  conferenceId?: string;
  conferenceSolution?: {
    name?: string;
    key?: {
      type?: string;
    };
  };
  entryPoints?: GoogleCalendarConferenceEntryPoint[];
}

interface GoogleCalendarConferenceEntryPoint {
  entryPointType?: string;
  uri?: string;
  label?: string;
  pin?: string;
  accessCode?: string;
  meetingCode?: string;
  passcode?: string;
  password?: string;
  regionCode?: string;
}

export class GoogleCalendarPlannerSourcePlugin implements PlannerSourcePlugin {
  public readonly name = "google-calendar" as const;
  public readonly label = "Google Calendar";
  public readonly order = 20;

  public constructor(private readonly options: GoogleCalendarPlannerSourcePluginOptions) {}

  public async *iterArtifacts(input: PlannerIngestInput): AsyncIterable<PlannerSourceArtifact> {
    const accessToken = await this.readAccessToken(input.accountId);
    let pageToken: string | undefined;
    let yielded = 0;
    const maxResults = boundedPlannerSourcePositiveInteger(this.options.maxResults, 250, 2500);
    do {
      const page = await this.listEvents({
        accessToken,
        input,
        pageToken,
        maxResults: Math.min(maxResults - yielded, boundedPlannerSourcePositiveInteger(this.options.pageSize, 100, 2500))
      });
      for (const event of page.items ?? []) {
        if (yielded >= maxResults) {
          return;
        }
        yield googleCalendarEventToPlannerArtifact(event, input.accountId, this.options.calendarId ?? "primary");
        yielded += 1;
      }
      pageToken = page.nextPageToken;
    } while (pageToken && yielded < maxResults);
  }

  public async countPending(input: PlannerPendingInput): Promise<number | null> {
    const accessToken = await this.readAccessToken(input.accountId);
    const page = await this.listEvents({
      accessToken,
      input,
      maxResults: 1
    });
    return page.items?.length ?? null;
  }

  public assessorHint(): "calendar" {
    return "calendar";
  }

  public searchableText(artifact: PlannerSourceArtifact): string {
    return [
      artifact.title,
      artifact.sender ? `Organizer: ${artifact.sender}` : "",
      artifact.receivedAt ? `Starts: ${artifact.receivedAt}` : "",
      stringFromUnknown(artifact.rawData.endTime) ? `Ends: ${stringFromUnknown(artifact.rawData.endTime)}` : "",
      artifact.rawData.allDay ? "All-day event" : "",
      stringFromUnknown(artifact.rawData.calendarId) ? `Calendar: ${stringFromUnknown(artifact.rawData.calendarId)}` : "",
      stringFromUnknown(artifact.rawData.location) ? `Location: ${stringFromUnknown(artifact.rawData.location)}` : "",
      stringFromUnknown(artifact.rawData.organizerText) ? `Organizer: ${stringFromUnknown(artifact.rawData.organizerText)}` : "",
      arrayOfStrings(artifact.rawData.attendeeEmails)?.length ? `Attendees: ${arrayOfStrings(artifact.rawData.attendeeEmails)!.join(", ")}` : "",
      arrayOfStrings(artifact.rawData.recurrence)?.length ? `Recurrence: ${arrayOfStrings(artifact.rawData.recurrence)!.join("; ")}` : "",
      stringFromUnknown(artifact.rawData.eventType) ? `Event type: ${stringFromUnknown(artifact.rawData.eventType)}` : "",
      stringFromUnknown(artifact.rawData.status) ? `Status: ${stringFromUnknown(artifact.rawData.status)}` : "",
      stringFromUnknown(artifact.rawData.transparency) ? `Transparency: ${stringFromUnknown(artifact.rawData.transparency)}` : "",
      artifact.body
    ].filter(Boolean).join("\n\n");
  }

  public postAssessPriority(artifact: PlannerSourceArtifact, assessment: { priority: PlannerPriority }): PlannerPriority | undefined {
    if (this.highPriorityCalendar(artifact) || this.highPriorityOrganizer(artifact)) {
      return "high";
    }
    if (this.mediumPriorityCalendar(artifact) || artifact.rawData.eventType === "outOfOffice") {
      return "medium";
    }
    return assessment.priority;
  }

  public synthesizeAssessment(artifact: PlannerSourceArtifact): PlannerAssessment {
    const text = `${artifact.title}\n${artifact.body}`.toLowerCase();
    const eventType = stringFromUnknown(artifact.rawData.eventType);
    const attendeeCount = Array.isArray(artifact.rawData.attendees) ? artifact.rawData.attendees.length : 0;
    const redacted = artifact.isRedacted || artifact.title === "(busy)";
    const vacation = eventType === "outOfOffice" ||
      /\b(ooo|out of office|pto|vacation|holiday|leave|travel|away)\b/i.test(text);
    const appointment = !vacation &&
      /\b(appointment|apt|dentist|doctor|cleaning|grooming|reservation)\b/i.test(text);
    const focusBlock = /\b(focus|focus time|deep work|hold|blocked|tentative|placeholder|personal)\b/i.test(text) &&
      attendeeCount <= 1 &&
      eventType !== "outOfOffice";
    const itemType = vacation ? "vacation" : appointment ? "appointment" : focusBlock ? "informational" : "meeting";
    const priority = redacted ? "low" : this.postAssessPriority(artifact, { priority: itemType === "informational" ? "low" : "medium" }) ?? "medium";
    return {
      itemType,
      excluded: false,
      priority,
      actionItems: [],
      summary: calendarAssessmentSummary(artifact, itemType, redacted),
      keyPoints: calendarAssessmentKeyPoints(artifact),
      assessedAt: new Date().toISOString(),
      memoryCandidates: [],
      metadata: {
        assessor: {
          assessmentMode: "calendar-synthesis",
          source: "google-calendar",
          synthesized: true,
          taskCreationSuppressed: true
        }
      }
    };
  }

  private async readAccessToken(accountId: string): Promise<string> {
    return this.options.oauth.getAccessToken(accountId, [GOOGLE_CALENDAR_PLANNER_READ_SCOPE]);
  }

  private async listEvents(input: {
    accessToken: string;
    input: PlannerIngestInput | PlannerPendingInput;
    pageToken?: string;
    maxResults: number;
  }): Promise<GoogleCalendarEventsResponse> {
    const calendarId = encodeURIComponent(this.options.calendarId ?? "primary");
    const url = this.calendarUrl(`/calendars/${calendarId}/events`);
    const window = calendarWindow(input.input, {
      defaultDaysBack: this.options.defaultDaysBack,
      defaultDaysAhead: this.options.defaultDaysAhead
    });
    url.searchParams.set("singleEvents", "true");
    url.searchParams.set("orderBy", "startTime");
    url.searchParams.set("conferenceDataVersion", "1");
    url.searchParams.set("timeMin", window.startDate);
    url.searchParams.set("timeMax", window.endDate);
    url.searchParams.set("maxResults", String(input.maxResults));
    if (input.pageToken) {
      url.searchParams.set("pageToken", input.pageToken);
    }
    return fetchCalendarJson<GoogleCalendarEventsResponse>(url, input.accessToken, "Google Calendar planner event search");
  }

  private calendarUrl(path: string): URL {
    return new URL(path.replace(/^\/+/, ""), `${(this.options.apiBaseUrl ?? "https://www.googleapis.com/calendar/v3").replace(/\/+$/, "")}/`);
  }

  private highPriorityCalendar(artifact: PlannerSourceArtifact): boolean {
    const calendarId = stringFromUnknown(artifact.rawData.calendarId);
    return Boolean(calendarId && (this.options.highPriorityCalendarIds ?? []).includes(calendarId));
  }

  private mediumPriorityCalendar(artifact: PlannerSourceArtifact): boolean {
    const calendarId = stringFromUnknown(artifact.rawData.calendarId);
    return Boolean(calendarId && (this.options.mediumPriorityCalendarIds ?? []).includes(calendarId));
  }

  private highPriorityOrganizer(artifact: PlannerSourceArtifact): boolean {
    const organizerEmail = stringFromUnknown(artifact.rawData.organizerEmail);
    return Boolean(organizerEmail && (this.options.highPriorityOrganizerEmails ?? []).map((email) => email.toLowerCase()).includes(organizerEmail.toLowerCase()));
  }
}

export function googleCalendarEventToPlannerArtifact(
  event: GoogleCalendarApiEvent,
  accountId: string,
  calendarId = accountId
): PlannerSourceArtifact {
  const start = calendarDateValue(event.start);
  const end = calendarDateValue(event.end);
  const organizer = calendarPersonLabel(event.organizer) ?? calendarPersonLabel(event.creator) ?? "";
  const allDay = Boolean(event.start?.date && !event.start.dateTime);
  const redacted = event.visibility === "private" || (!event.summary && !event.description);
  return {
    source: "google-calendar",
    sourceId: event.id,
    accountId,
    title: event.summary || (redacted ? "(busy)" : "(untitled event)"),
    body: [event.description, event.location ? `Location: ${event.location}` : ""].filter(Boolean).join("\n\n"),
    sender: organizer,
    receivedAt: start ?? event.updated ?? event.created,
    isRedacted: redacted,
    etag: event.etag ?? event.updated ?? "",
    rawData: {
      iCalUID: event.iCalUID,
      status: event.status,
      htmlLink: event.htmlLink,
      hangoutLink: event.hangoutLink,
      description: event.description,
      created: event.created,
      updated: event.updated,
      startTime: start,
      endTime: end,
      startTimeZone: event.start?.timeZone,
      endTimeZone: event.end?.timeZone,
      allDay,
      location: event.location,
      calendarId,
      calendarAccountId: accountId,
      organizer: event.organizer,
      organizerText: organizer,
      organizerEmail: event.organizer?.email ?? event.creator?.email,
      creator: event.creator,
      attendees: event.attendees ?? [],
      attendeeEmails: (event.attendees ?? []).map((attendee) => attendee.email).filter(Boolean),
      recurrence: event.recurrence ?? [],
      recurringEventId: event.recurringEventId,
      eventType: event.eventType,
      transparency: event.transparency,
      visibility: event.visibility,
      conferenceData: event.conferenceData,
      conferenceEntryPoints: event.conferenceData?.entryPoints ?? [],
      conferenceSolution: event.conferenceData?.conferenceSolution?.name,
      conferenceId: event.conferenceData?.conferenceId
    }
  };
}

function calendarAssessmentSummary(artifact: PlannerSourceArtifact, itemType: PlannerAssessment["itemType"], redacted: boolean): string {
  if (redacted) {
    return "Private busy calendar event.";
  }
  if (itemType === "vacation") {
    return `Time off or availability event: ${artifact.title}`;
  }
  if (itemType === "appointment") {
    return `Calendar appointment: ${artifact.title}`;
  }
  if (itemType === "event") {
    return `Calendar event: ${artifact.title}`;
  }
  if (itemType === "informational") {
    return `Calendar placeholder or focus block: ${artifact.title}`;
  }
  return `Calendar meeting: ${artifact.title}`;
}

function calendarAssessmentKeyPoints(artifact: PlannerSourceArtifact): string[] {
  return [
    artifact.receivedAt ? `Starts: ${artifact.receivedAt}` : "",
    stringFromUnknown(artifact.rawData.endTime) ? `Ends: ${stringFromUnknown(artifact.rawData.endTime)}` : "",
    artifact.sender ? `Organizer: ${artifact.sender}` : "",
    stringFromUnknown(artifact.rawData.location) ? `Location: ${stringFromUnknown(artifact.rawData.location)}` : "",
    stringFromUnknown(artifact.rawData.eventType) ? `Event type: ${stringFromUnknown(artifact.rawData.eventType)}` : ""
  ].filter(Boolean);
}

function calendarWindow(input: { startDate?: string; endDate?: string }, options: {
  defaultDaysBack?: number;
  defaultDaysAhead?: number;
}): { startDate: string; endDate: string } {
  if (input.startDate && input.endDate) {
    return {
      startDate: calendarIso(input.startDate),
      endDate: calendarIso(input.endDate)
    };
  }
  const now = new Date();
  const start = new Date(now);
  start.setUTCDate(start.getUTCDate() - boundedPlannerSourceNonnegativeInteger(options.defaultDaysBack, 7, 365));
  const end = new Date(now);
  end.setUTCDate(end.getUTCDate() + boundedPlannerSourceNonnegativeInteger(options.defaultDaysAhead, 90, 730));
  return {
    startDate: input.startDate ? calendarIso(input.startDate) : start.toISOString(),
    endDate: input.endDate ? calendarIso(input.endDate) : end.toISOString()
  };
}

function calendarIso(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new Error(`Invalid Google Calendar planner date: ${value}`);
  }
  return date.toISOString();
}

function calendarDateValue(value: GoogleCalendarApiEventDate | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  if (value.dateTime) {
    const date = new Date(value.dateTime);
    return Number.isFinite(date.getTime()) ? date.toISOString() : value.dateTime;
  }
  return value.date;
}

function calendarPersonLabel(value: GoogleCalendarPerson | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  return [value.displayName, value.email].filter(Boolean).join(" <").replace(/ <([^>]+)$/, " <$1>");
}

async function fetchCalendarJson<T>(url: URL, accessToken: string, operation: string): Promise<T> {
  const response = await fetch(url, {
    headers: {
      accept: "application/json",
      authorization: `Bearer ${accessToken}`
    }
  });
  const responseText = await response.text();
  if (!response.ok) {
    throw new Error(`${operation} failed with ${response.status}: ${responseText}`);
  }
  return responseText ? JSON.parse(responseText) as T : {} as T;
}

function stringFromUnknown(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function arrayOfStrings(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const values = value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  return values.length > 0 ? values : undefined;
}
