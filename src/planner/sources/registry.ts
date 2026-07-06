import { PlannerSource, PlannerSourceCapability, plannerSourceCapabilitySchema } from "../contracts";
import { GMAIL_PLANNER_READ_SCOPE } from "./gmail";
import { GOOGLE_CALENDAR_PLANNER_READ_SCOPE, GOOGLE_CALENDAR_PLANNER_WRITE_SCOPE } from "./google-calendar";
import { SLACK_PLANNER_READ_SCOPES } from "./slack";

const PLANNER_SOURCE_CAPABILITIES: PlannerSourceCapability[] = [
  {
    source: "gmail",
    label: "Gmail",
    connectorId: "gmail",
    defaultEnabled: true,
    requiredScopes: [GMAIL_PLANNER_READ_SCOPE],
    optionalScopes: [],
    supportedItemTypes: ["task", "informational", "discard"],
    searchableTextBehavior: "Indexes subject, sender, recipients, received time, and cleaned message body.",
    refreshWindow: "lookback"
  },
  {
    source: "google-calendar",
    label: "Google Calendar",
    connectorId: "google-calendar",
    defaultEnabled: true,
    requiredScopes: [GOOGLE_CALENDAR_PLANNER_READ_SCOPE],
    optionalScopes: [GOOGLE_CALENDAR_PLANNER_WRITE_SCOPE],
    supportedItemTypes: ["meeting", "appointment", "event", "vacation", "task", "informational", "discard"],
    searchableTextBehavior: "Indexes title, organizer, attendee metadata, event times, location, recurrence, and description.",
    refreshWindow: "date-range"
  },
  {
    source: "slack",
    label: "Slack",
    connectorId: "slack",
    defaultEnabled: false,
    requiredScopes: [...SLACK_PLANNER_READ_SCOPES],
    optionalScopes: [],
    supportedItemTypes: ["task", "informational", "discard"],
    searchableTextBehavior: "Indexes channel name, sender identity, message timestamp, text, thread replies, and reactions.",
    refreshWindow: "lookback"
  }
].map((source) => plannerSourceCapabilitySchema.parse(source));

export function listPlannerSourceCapabilities(): PlannerSourceCapability[] {
  return PLANNER_SOURCE_CAPABILITIES.map((source) => ({
    ...source,
    requiredScopes: [...source.requiredScopes],
    optionalScopes: [...source.optionalScopes],
    supportedItemTypes: [...source.supportedItemTypes]
  }));
}

export function getPlannerSourceCapability(source: PlannerSource): PlannerSourceCapability {
  const capability = PLANNER_SOURCE_CAPABILITIES.find((candidate) => candidate.source === source);
  if (!capability) {
    throw new Error(`Unknown planner source: ${source}`);
  }
  return {
    ...capability,
    requiredScopes: [...capability.requiredScopes],
    optionalScopes: [...capability.optionalScopes],
    supportedItemTypes: [...capability.supportedItemTypes]
  };
}
