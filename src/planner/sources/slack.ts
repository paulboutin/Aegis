import {
  PlannerIngestInput,
  PlannerPendingInput,
  PlannerPriority,
  PlannerSourceArtifact,
  PlannerSourcePlugin
} from "../contracts";
import { fallbackPlannerSourcePositiveInteger } from "./source-options";

export const SLACK_PLANNER_READ_SCOPES = ["channels:read", "channels:history", "users:read"] as const;

export interface SlackPlannerOAuthRuntime {
  getAccessToken(accountId: string, requiredScopes?: string[]): Promise<string>;
}

export interface SlackPlannerSourcePluginOptions {
  oauth: SlackPlannerOAuthRuntime;
  apiBaseUrl?: string;
  maxChannels?: number;
  maxMessages?: number;
  pageSize?: number;
  channelTypes?: string;
  channelIds?: string[];
  userIds?: string[];
  highPriorityChannelIds?: string[];
  mediumPriorityChannelIds?: string[];
  highPriorityUserIds?: string[];
  mediumPriorityUserIds?: string[];
  includeThreadReplies?: boolean;
}

interface SlackApiResponse {
  ok?: boolean;
  error?: string;
  response_metadata?: {
    next_cursor?: string;
  };
}

interface SlackConversationsListResponse extends SlackApiResponse {
  channels?: SlackChannel[];
}

interface SlackConversationsInfoResponse extends SlackApiResponse {
  channel?: SlackChannel;
}

interface SlackConversationsHistoryResponse extends SlackApiResponse {
  messages?: SlackMessage[];
}

interface SlackUsersInfoResponse extends SlackApiResponse {
  user?: SlackUser;
}

interface SlackChannel {
  id: string;
  name?: string;
  is_archived?: boolean;
  is_channel?: boolean;
  is_private?: boolean;
  is_im?: boolean;
  is_mpim?: boolean;
  num_members?: number;
  topic?: { value?: string };
  purpose?: { value?: string };
}

interface SlackMessage {
  type?: string;
  subtype?: string;
  ts: string;
  user?: string;
  username?: string;
  bot_id?: string;
  text?: string;
  thread_ts?: string;
  reply_count?: number;
  reactions?: Array<{ name?: string; count?: number; users?: string[] }>;
}

interface SlackUser {
  id?: string;
  name?: string;
  real_name?: string;
  profile?: {
    display_name?: string;
    real_name?: string;
    email?: string;
  };
}

interface SlackMessageContext {
  identity?: SlackUserIdentity;
  threadReplies?: SlackThreadReply[];
}

interface SlackUserIdentity {
  userId: string;
  handle?: string;
  displayName?: string;
  realName?: string;
  email?: string;
}

interface SlackThreadReply {
  ts: string;
  sender: string;
  text: string;
}

export class SlackPlannerSourcePlugin implements PlannerSourcePlugin {
  public readonly name = "slack" as const;
  public readonly label = "Slack";
  public readonly order = 30;

  public constructor(private readonly options: SlackPlannerSourcePluginOptions) {}

  public async *iterArtifacts(input: PlannerIngestInput): AsyncIterable<PlannerSourceArtifact> {
    const accessToken = await this.readAccessToken(input.accountId);
    const channels = await this.listChannels(accessToken);
    let yielded = 0;
    const maxMessages = fallbackPlannerSourcePositiveInteger(this.options.maxMessages, 250, 2500);
    for (const channel of channels) {
      let cursor: string | undefined;
      do {
        const page = await this.listMessages({
          accessToken,
          channelId: channel.id,
          input,
          cursor,
          limit: Math.min(maxMessages - yielded, fallbackPlannerSourcePositiveInteger(this.options.pageSize, 100, 1000))
        });
        for (const message of page.messages ?? []) {
          if (yielded >= maxMessages) {
            return;
          }
          if (!this.includeUser(message.user) || !slackMessageCanProduceArtifact(message)) {
            continue;
          }
          const artifact = slackMessageToPlannerArtifact(message, channel, input.accountId, {
            identity: await this.userIdentity(accessToken, message.user),
            threadReplies: await this.threadReplies(accessToken, channel.id, message)
          });
          if (artifact) {
            yield artifact;
            yielded += 1;
          }
        }
        cursor = page.response_metadata?.next_cursor || undefined;
      } while (cursor && yielded < maxMessages);
      if (yielded >= maxMessages) {
        return;
      }
    }
  }

  public async countPending(input: PlannerPendingInput): Promise<number | null> {
    const accessToken = await this.readAccessToken(input.accountId);
    const channels = await this.listChannels(accessToken);
    if (channels.length === 0) {
      return 0;
    }
    let total = 0;
    for (const channel of channels.slice(0, fallbackPlannerSourcePositiveInteger(this.options.maxChannels, 25, 250))) {
      const page = await this.listMessages({
        accessToken,
        channelId: channel.id,
        input,
        limit: 1
      });
      total += page.messages?.filter((message) => this.includeUser(message.user) && slackMessageCanProduceArtifact(message)).length ?? 0;
    }
    return total;
  }

  public assessorHint(): "slack" {
    return "slack";
  }

  public searchableText(artifact: PlannerSourceArtifact): string {
    const reactions = Array.isArray(artifact.rawData.reactions)
      ? artifact.rawData.reactions.map((reaction) => reactionName(reaction)).filter(Boolean).join(", ")
      : "";
    return [
      artifact.title,
      stringFromUnknown(artifact.rawData.channelName) ? `Channel: #${stringFromUnknown(artifact.rawData.channelName)}` : "",
      artifact.sender ? `Sender: ${artifact.sender}` : "",
      stringFromUnknown(artifact.rawData.realName) ? `Real name: ${stringFromUnknown(artifact.rawData.realName)}` : "",
      stringFromUnknown(artifact.rawData.email) ? `Email: ${stringFromUnknown(artifact.rawData.email)}` : "",
      artifact.receivedAt ? `Sent: ${artifact.receivedAt}` : "",
      stringFromUnknown(artifact.rawData.threadTs) ? `Thread: ${stringFromUnknown(artifact.rawData.threadTs)}` : "",
      reactions ? `Reactions: ${reactions}` : "",
      artifact.body
    ].filter(Boolean).join("\n\n");
  }

  public postAssessPriority(artifact: PlannerSourceArtifact, assessment: { priority: PlannerPriority }): PlannerPriority | undefined {
    const channelId = stringFromUnknown(artifact.rawData.channelId);
    const userId = stringFromUnknown(artifact.rawData.user);
    if ((channelId && normalizedStringSet(this.options.highPriorityChannelIds).has(channelId)) ||
      (userId && normalizedStringSet(this.options.highPriorityUserIds).has(userId))) {
      return "high";
    }
    if ((channelId && normalizedStringSet(this.options.mediumPriorityChannelIds).has(channelId)) ||
      (userId && normalizedStringSet(this.options.mediumPriorityUserIds).has(userId))) {
      return assessment.priority === "high" ? "high" : "medium";
    }
    return assessment.priority;
  }

  private async readAccessToken(accountId: string): Promise<string> {
    return this.options.oauth.getAccessToken(accountId, [...SLACK_PLANNER_READ_SCOPES]);
  }

  private async listChannels(accessToken: string): Promise<SlackChannel[]> {
    const selectedChannelIds = normalizedStringSet(this.options.channelIds);
    if (selectedChannelIds.size > 0) {
      const channels: SlackChannel[] = [];
      for (const channelId of selectedChannelIds) {
        const channel = await this.fetchChannel(accessToken, channelId);
        if (channel && !channel.is_archived) {
          channels.push(channel);
        }
      }
      return channels;
    }

    const channels: SlackChannel[] = [];
    let cursor: string | undefined;
    const maxChannels = fallbackPlannerSourcePositiveInteger(this.options.maxChannels, 25, 250);
    do {
      const url = this.slackUrl("/conversations.list");
      url.searchParams.set("exclude_archived", "true");
      url.searchParams.set("limit", String(Math.min(maxChannels - channels.length, fallbackPlannerSourcePositiveInteger(this.options.pageSize, 100, 1000))));
      url.searchParams.set("types", this.options.channelTypes ?? "public_channel");
      if (cursor) {
        url.searchParams.set("cursor", cursor);
      }
      const page = await fetchSlackJson<SlackConversationsListResponse>(url, accessToken, "Slack planner channel list");
      channels.push(...(page.channels ?? []).filter((channel) => channel.id && !channel.is_archived));
      cursor = page.response_metadata?.next_cursor || undefined;
    } while (cursor && channels.length < maxChannels);
    return channels.slice(0, maxChannels);
  }

  private async fetchChannel(accessToken: string, channelId: string): Promise<SlackChannel | undefined> {
    const url = this.slackUrl("/conversations.info");
    url.searchParams.set("channel", channelId);
    const response = await fetchSlackJson<SlackConversationsInfoResponse>(url, accessToken, "Slack planner channel info");
    return response.channel;
  }

  private async listMessages(input: {
    accessToken: string;
    channelId: string;
    input: PlannerIngestInput | PlannerPendingInput;
    cursor?: string;
    limit: number;
  }): Promise<SlackConversationsHistoryResponse> {
    const url = this.slackUrl("/conversations.history");
    url.searchParams.set("channel", input.channelId);
    url.searchParams.set("limit", String(input.limit));
    const oldest = slackUnixTimestamp(input.input.startDate);
    const latest = slackUnixTimestamp(input.input.endDate);
    if (oldest) {
      url.searchParams.set("oldest", oldest);
    }
    if (latest) {
      url.searchParams.set("latest", latest);
    }
    if (input.cursor) {
      url.searchParams.set("cursor", input.cursor);
    }
    return fetchSlackJson<SlackConversationsHistoryResponse>(url, input.accessToken, "Slack planner conversation history");
  }

  private async threadReplies(accessToken: string, channelId: string, message: SlackMessage): Promise<SlackThreadReply[]> {
    if (this.options.includeThreadReplies === false || !message.thread_ts || message.thread_ts === message.ts && !message.reply_count) {
      return [];
    }
    const url = this.slackUrl("/conversations.replies");
    url.searchParams.set("channel", channelId);
    url.searchParams.set("ts", message.thread_ts);
    url.searchParams.set("limit", String(fallbackPlannerSourcePositiveInteger(this.options.pageSize, 100, 1000)));
    const response = await fetchSlackJson<SlackConversationsHistoryResponse>(url, accessToken, "Slack planner thread replies");
    const replies: SlackThreadReply[] = [];
    for (const reply of response.messages ?? []) {
      if (reply.ts === message.ts || ignoredSlackSubtype(reply.subtype) || !this.includeUser(reply.user)) {
        continue;
      }
      const text = normalizeSlackText(reply.text ?? "");
      if (!text) {
        continue;
      }
      const identity = await this.userIdentity(accessToken, reply.user);
      replies.push({
        ts: reply.ts,
        sender: identity?.displayName ?? identity?.realName ?? identity?.handle ?? reply.username ?? reply.user ?? "Slack",
        text
      });
    }
    return replies;
  }

  private async userIdentity(accessToken: string, userId: string | undefined): Promise<SlackUserIdentity | undefined> {
    if (!userId) {
      return undefined;
    }
    const url = this.slackUrl("/users.info");
    url.searchParams.set("user", userId);
    const response = await fetchSlackJson<SlackUsersInfoResponse>(url, accessToken, "Slack planner user info");
    const user = response.user;
    if (!user) {
      return undefined;
    }
    return {
      userId,
      handle: user.name,
      displayName: user.profile?.display_name || user.name,
      realName: user.profile?.real_name || user.real_name,
      email: user.profile?.email
    };
  }

  private includeUser(userId: string | undefined): boolean {
    const selectedUserIds = normalizedStringSet(this.options.userIds);
    return selectedUserIds.size === 0 || Boolean(userId && selectedUserIds.has(userId));
  }

  private slackUrl(path: string): URL {
    return new URL(path.replace(/^\/+/, ""), `${(this.options.apiBaseUrl ?? "https://slack.com/api").replace(/\/+$/, "")}/`);
  }
}

export function slackMessageToPlannerArtifact(message: SlackMessage, channel: SlackChannel, accountId: string, context: SlackMessageContext = {}): PlannerSourceArtifact | undefined {
  if (message.type && message.type !== "message") {
    return undefined;
  }
  if (!message.ts || ignoredSlackSubtype(message.subtype)) {
    return undefined;
  }
  const text = normalizeSlackText(message.text ?? "");
  if (!text) {
    return undefined;
  }
  const sender = context.identity?.displayName ?? context.identity?.realName ?? context.identity?.handle ?? message.username ?? message.user ?? message.bot_id ?? "Slack";
  const channelName = channel.name ?? channel.id;
  const sentAt = slackIsoTimestamp(message.ts);
  const titleText = text.replace(/\s+/g, " ").trim();
  const threadBody = context.threadReplies?.length
    ? `\n\nThread replies:\n${context.threadReplies.map((reply) => `- ${reply.sender}: ${reply.text}`).join("\n")}`
    : "";
  return {
    source: "slack",
    sourceId: `${channel.id}:${message.ts}`,
    accountId,
    title: `#${channelName}: ${truncateText(titleText, 90)}`,
    body: `${text}${threadBody}`,
    sender,
    receivedAt: sentAt,
    isRedacted: false,
    etag: `${message.ts}:${message.reply_count ?? 0}`,
    rawData: {
      channelId: channel.id,
      channelName,
      channelTopic: channel.topic?.value,
      channelPurpose: channel.purpose?.value,
      channelMemberCount: channel.num_members,
      ts: message.ts,
      threadTs: message.thread_ts,
      replyCount: message.reply_count,
      user: message.user,
      username: message.username,
      handle: context.identity?.handle,
      realName: context.identity?.realName,
      displayName: context.identity?.displayName,
      email: context.identity?.email,
      botId: message.bot_id,
      subtype: message.subtype,
      reactions: message.reactions ?? [],
      threadReplies: context.threadReplies ?? []
    }
  };
}

async function fetchSlackJson<T extends SlackApiResponse>(url: URL, accessToken: string, operation: string): Promise<T> {
  const response = await fetch(url, {
    headers: {
      authorization: `Bearer ${accessToken}`,
      accept: "application/json",
      "user-agent": "Aegis/1.0"
    }
  });
  const body = await response.text();
  let parsed: T;
  try {
    parsed = JSON.parse(body) as T;
  } catch {
    throw new Error(`${operation} returned invalid JSON.`);
  }
  if (!response.ok || parsed.ok === false) {
    throw new Error(`${operation} failed: ${parsed.error ?? `${response.status} ${response.statusText}`}`);
  }
  return parsed;
}

function ignoredSlackSubtype(subtype: string | undefined): boolean {
  return Boolean(subtype && [
    "bot_message",
    "channel_join",
    "channel_leave",
    "channel_name",
    "channel_purpose",
    "channel_topic",
    "message_deleted",
    "message_changed"
  ].includes(subtype));
}

function slackMessageCanProduceArtifact(message: SlackMessage): boolean {
  return !(message.type && message.type !== "message") &&
    !ignoredSlackSubtype(message.subtype) &&
    Boolean(message.ts && normalizeSlackText(message.text ?? ""));
}

function slackUnixTimestamp(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) {
    throw new Error(`Invalid Slack planner date: ${value}`);
  }
  return (timestamp / 1000).toFixed(6);
}

function slackIsoTimestamp(value: string): string | undefined {
  const seconds = Number(value);
  if (!Number.isFinite(seconds)) {
    return undefined;
  }
  return new Date(seconds * 1000).toISOString();
}

function normalizeSlackText(value: string): string {
  return value
    .replace(/<mailto:([^|>]+)(?:\|[^>]+)?>/g, "$1")
    .replace(/<https?:\/\/([^|>]+)(?:\|([^>]+))?>/g, (_match, url, label) => label ? `${label} (${url})` : url)
    .replace(/<#([A-Z0-9]+)\|([^>]+)>/g, "#$2")
    .replace(/<@([A-Z0-9]+)>/g, "@$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

function reactionName(value: unknown): string {
  if (!value || typeof value !== "object") {
    return "";
  }
  const reaction = value as { name?: unknown; count?: unknown };
  const name = stringFromUnknown(reaction.name);
  if (!name) {
    return "";
  }
  const count = typeof reaction.count === "number" ? reaction.count : undefined;
  return count ? `${name} x${count}` : name;
}

function truncateText(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }
  return `${value.slice(0, Math.max(0, maxLength - 1)).trim()}...`;
}

function stringFromUnknown(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function normalizedStringSet(values: string[] | undefined): Set<string> {
  return new Set((values ?? []).map((value) => value.trim()).filter(Boolean));
}
