import {
  PlannerIngestInput,
  PlannerPendingInput,
  PlannerPriority,
  PlannerSourceArtifact,
  PlannerSourcePlugin
} from "../contracts";
import { boundedPlannerSourcePositiveInteger } from "./source-options";

export const GMAIL_PLANNER_READ_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
const GMAIL_DEFAULT_METADATA_HEADERS = ["From", "To", "Cc", "Date", "Subject"];

export interface GmailPlannerOAuthRuntime {
  getAccessToken(accountId: string, requiredScopes?: string[]): Promise<string>;
}

export interface GmailPlannerSourcePluginOptions {
  oauth: GmailPlannerOAuthRuntime;
  apiBaseUrl?: string;
  userId?: string;
  maxResults?: number;
  pageSize?: number;
  maxBodyChars?: number;
  metadataHeaders?: string[];
}

interface GmailListMessagesResponse {
  messages?: Array<{ id: string; threadId: string }>;
  nextPageToken?: string;
  resultSizeEstimate?: number;
}

interface GmailApiMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  historyId?: string;
  internalDate?: string;
  payload?: GmailApiMessagePart;
}

interface GmailApiMessagePart {
  mimeType?: string;
  headers?: Array<{ name: string; value: string }>;
  body?: {
    data?: string;
    size?: number;
  };
  parts?: GmailApiMessagePart[];
}

interface GmailMessageBodies {
  bodyText?: string;
  bodyHtml?: string;
}

export class GmailPlannerSourcePlugin implements PlannerSourcePlugin {
  public readonly name = "gmail" as const;
  public readonly label = "Gmail";
  public readonly order = 10;

  public constructor(private readonly options: GmailPlannerSourcePluginOptions) {}

  public async *iterArtifacts(input: PlannerIngestInput): AsyncIterable<PlannerSourceArtifact> {
    const accessToken = await this.readAccessToken(input.accountId);
    let pageToken: string | undefined;
    let yielded = 0;
    const maxResults = boundedPlannerSourcePositiveInteger(this.options.maxResults, 100, 500);
    do {
      const page = await this.listMessages({
        accessToken,
        input,
        pageToken,
        maxResults: Math.min(maxResults - yielded, boundedPlannerSourcePositiveInteger(this.options.pageSize, 50, 500))
      });
      for (const message of page.messages ?? []) {
        if (yielded >= maxResults) {
          return;
        }
        const detail = await this.fetchMessage({
          accessToken,
          messageId: message.id,
          format: "full"
        });
        yield gmailMessageToPlannerArtifact(detail, input.accountId, this.options.maxBodyChars);
        yielded += 1;
      }
      pageToken = page.nextPageToken;
    } while (pageToken && yielded < maxResults);
  }

  public async countPending(input: PlannerPendingInput): Promise<number | null> {
    const accessToken = await this.readAccessToken(input.accountId);
    const page = await this.listMessages({
      accessToken,
      input,
      maxResults: 1
    });
    return typeof page.resultSizeEstimate === "number" ? page.resultSizeEstimate : page.messages?.length ?? null;
  }

  public assessorHint(): "gmail" {
    return "gmail";
  }

  public searchableText(artifact: PlannerSourceArtifact): string {
    const recipients = [
      stringFromUnknown(artifact.rawData.to),
      stringFromUnknown(artifact.rawData.cc)
    ].filter(Boolean).join("\n");
    return [
      artifact.title,
      artifact.sender ? `From: ${artifact.sender}` : "",
      recipients ? `Recipients:\n${recipients}` : "",
      artifact.receivedAt ? `Received: ${artifact.receivedAt}` : "",
      artifact.body
    ].filter(Boolean).join("\n\n");
  }

  public postAssessPriority(_artifact: PlannerSourceArtifact, assessment: { priority: PlannerPriority }): PlannerPriority | undefined {
    return assessment.priority;
  }

  private async readAccessToken(accountId: string): Promise<string> {
    return this.options.oauth.getAccessToken(accountId, [GMAIL_PLANNER_READ_SCOPE]);
  }

  private async listMessages(input: {
    accessToken: string;
    input: PlannerIngestInput | PlannerPendingInput;
    pageToken?: string;
    maxResults: number;
  }): Promise<GmailListMessagesResponse> {
    const url = this.gmailUrl(`/gmail/v1/users/${encodeURIComponent(this.userId())}/messages`);
    const query = gmailSearchQuery(input.input);
    if (query) {
      url.searchParams.set("q", query);
    }
    if (input.pageToken) {
      url.searchParams.set("pageToken", input.pageToken);
    }
    url.searchParams.set("maxResults", String(input.maxResults));
    return fetchGmailJson<GmailListMessagesResponse>(url, input.accessToken, "Gmail planner message search");
  }

  private async fetchMessage(input: {
    accessToken: string;
    messageId: string;
    format: "metadata" | "full";
  }): Promise<GmailApiMessage> {
    const url = this.gmailUrl(`/gmail/v1/users/${encodeURIComponent(this.userId())}/messages/${encodeURIComponent(input.messageId)}`);
    url.searchParams.set("format", input.format);
    for (const header of this.options.metadataHeaders ?? GMAIL_DEFAULT_METADATA_HEADERS) {
      url.searchParams.append("metadataHeaders", header);
    }
    return fetchGmailJson<GmailApiMessage>(url, input.accessToken, `Gmail planner message read ${input.messageId}`);
  }

  private gmailUrl(path: string): URL {
    return new URL(path.replace(/^\/+/, ""), `${(this.options.apiBaseUrl ?? "https://gmail.googleapis.com").replace(/\/+$/, "")}/`);
  }

  private userId(): string {
    return this.options.userId ?? "me";
  }
}

export function gmailMessageToPlannerArtifact(message: GmailApiMessage, accountId: string, maxBodyChars = 50_000): PlannerSourceArtifact {
  const headers = normalizeGmailHeaders(message.payload?.headers ?? []);
  const bodies = extractGmailBodies(message.payload);
  const bodyText = usefulGmailBodyText(bodies, message.snippet ?? "");
  const truncatedBody = truncateText(bodyText, boundedPlannerSourcePositiveInteger(maxBodyChars, 50_000, 250_000));
  return {
    source: "gmail",
    sourceId: message.id,
    accountId,
    title: headers.subject ?? "(no subject)",
    body: truncatedBody.text,
    sender: headers.from ?? "",
    receivedAt: gmailReceivedAt(message, headers),
    isRedacted: false,
    etag: message.historyId ?? "",
    rawData: {
      threadId: message.threadId,
      labelIds: message.labelIds ?? [],
      internalDate: message.internalDate,
      historyId: message.historyId,
      snippet: message.snippet,
      headers,
      to: headers.to,
      cc: headers.cc,
      date: headers.date,
      mimeType: message.payload?.mimeType,
      bodyHtml: bodies.bodyHtml,
      bodyTruncated: truncatedBody.truncated
    }
  };
}

export function gmailSearchQuery(input: { startDate?: string; endDate?: string }): string {
  const parts = [
    input.startDate ? `after:${gmailQueryDate(input.startDate)}` : "",
    input.endDate ? `before:${gmailQueryDate(input.endDate)}` : ""
  ].filter(Boolean);
  return parts.join(" ");
}

function usefulGmailBodyText(bodies: GmailMessageBodies, snippet: string): string {
  if (bodies.bodyText?.trim()) {
    return bodies.bodyText.trim();
  }
  if (bodies.bodyHtml?.trim()) {
    return htmlToPlainText(bodies.bodyHtml).trim();
  }
  return snippet.trim();
}

function gmailReceivedAt(message: GmailApiMessage, headers: Record<string, string>): string | undefined {
  if (message.internalDate && /^\d+$/.test(message.internalDate)) {
    return new Date(Number(message.internalDate)).toISOString();
  }
  if (headers.date) {
    const parsed = Date.parse(headers.date);
    return Number.isFinite(parsed) ? new Date(parsed).toISOString() : undefined;
  }
  return undefined;
}

function normalizeGmailHeaders(headers: Array<{ name: string; value: string }>): Record<string, string> {
  const normalized: Record<string, string> = {};
  for (const header of headers) {
    normalized[header.name.toLowerCase()] = header.value;
  }
  return normalized;
}

function extractGmailBodies(part: GmailApiMessagePart | undefined): GmailMessageBodies {
  const textParts: string[] = [];
  const htmlParts: string[] = [];
  const visit = (current: GmailApiMessagePart | undefined): void => {
    if (!current) {
      return;
    }
    if (current.body?.data && current.mimeType === "text/plain") {
      textParts.push(decodeBase64UrlString(current.body.data));
    } else if (current.body?.data && current.mimeType === "text/html") {
      htmlParts.push(decodeBase64UrlString(current.body.data));
    }
    for (const child of current.parts ?? []) {
      visit(child);
    }
  };
  visit(part);
  return {
    bodyText: textParts.length > 0 ? textParts.join("\n") : undefined,
    bodyHtml: htmlParts.length > 0 ? htmlParts.join("\n") : undefined
  };
}

async function fetchGmailJson<T>(url: URL, accessToken: string, operation: string): Promise<T> {
  const response = await fetch(url, {
    headers: {
      authorization: `Bearer ${accessToken}`
    }
  });
  const responseText = await response.text();
  if (!response.ok) {
    throw new Error(`${operation} failed with ${response.status}: ${responseText}`);
  }
  return responseText ? JSON.parse(responseText) as T : {} as T;
}

function gmailQueryDate(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new Error(`Invalid Gmail planner date: ${value}`);
  }
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0")
  ].join("/");
}

function decodeBase64UrlString(value: string): string {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf8");
}

function htmlToPlainText(raw: string): string {
  return raw
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/(p|div|section|article|header|footer|h[1-6]|li|tr)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function truncateText(value: string, maxLength: number): { text: string; truncated: boolean } {
  return value.length <= maxLength
    ? { text: value, truncated: false }
    : { text: value.slice(0, maxLength), truncated: true };
}

function stringFromUnknown(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}
