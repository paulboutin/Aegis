import { getOAuthConnectorCatalogEntry } from "./catalog";
import { assertAuthenticatedApiRequestMethod, sendAuthenticatedApiRequest, type AuthenticatedApiRequestMethod, type AuthenticatedApiRequestOutput } from "../shared/authenticated-api-request";
import type { ToolHandlerContext, ToolManifest } from "../tools";

export interface GitHubApiRequestInput {
  accountId?: string;
  method?: AuthenticatedApiRequestMethod;
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  headers?: Record<string, string>;
  body?: unknown;
  approvalPreview?: OAuthApiApprovalPreview;
  apiBaseUrl?: string;
  requiredScopes?: string[];
  timeoutMs?: number;
}

export interface OAuthApiApprovalPreview {
  connectorId: string;
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  accountId?: string;
  summary: string;
}

export type GitHubApiRequestOutput = AuthenticatedApiRequestOutput;

interface ToolRegistryLike {
  register<Input, Output>(tool: ToolManifest<Input, Output>): void;
}

const OAUTH_API_CONNECTOR_IDS = [
  "github",
  "google-drive",
  "google-calendar",
  "google-chat",
  "google-meet",
  "google-docs",
  "google-sheets",
  "google-slides",
  "google-analytics",
  "youtube",
  "slack",
  "gitlab",
  "jira",
  "microsoft-teams",
  "notion",
  "microsoft-excel",
  "calendly",
  "discord",
  "linear",
  "stripe",
  "zoom",
  "spotify",
  "strava",
  "mailchimp",
  "bitly",
  "paypal",
  "shopify",
  "linkedin",
  "facebook",
  "instagram",
  "whatsapp",
  "twitter-x"
];

export function registerOAuthApiTools(registry: ToolRegistryLike): void {
  for (const connectorId of OAUTH_API_CONNECTOR_IDS) {
    const entry = getOAuthConnectorCatalogEntry(connectorId);
    registry.register<GitHubApiRequestInput, GitHubApiRequestOutput>({
      id: `${connectorId}.api-read`,
      actionType: "external-read",
      requiredAllowlist: [`${connectorId}:read`, "external-read"],
      description: `Call a ${entry.label} API GET endpoint through a connected OAuth account.`,
      target: (input) => `${input.accountId ?? "app"}:${input.path}`,
      describeResult: (result) => `${result.status} ${result.statusText}`,
      handler: async (input, context) => sendOAuthConnectorApiRequest(connectorId, { ...input, method: "GET" }, context)
    });

    registry.register<GitHubApiRequestInput, GitHubApiRequestOutput>({
      id: `${connectorId}.api-request`,
      actionType: "external-write",
      requiredAllowlist: [`${connectorId}:request`, "external-write"],
      description: `Advanced escape hatch for calling a ${entry.label} API endpoint through a connected OAuth account. Prefer typed ${entry.label} tools when available; unsafe methods require an approvalPreview that matches the request.`,
      visibility: "advanced",
      riskLevel: "high",
      safety: {
        genericConnectorRequest: true,
        requiresApprovalPreview: true,
        typedAlternative: `${connectorId}.api-read or a typed ${entry.label} operation`
      },
      target: (input) => `${input.accountId ?? "app"}:${input.method ?? "GET"} ${input.path}`,
      preApprovalValidate: (input) => requireOAuthApiApprovalPreview(connectorId, input.method ?? "GET", input),
      describeResult: (result) => `${result.status} ${result.statusText}`,
      handler: async (input, context) => sendOAuthConnectorApiRequest(connectorId, input, context)
    });
  }
}

async function sendOAuthConnectorApiRequest(connectorId: string, input: GitHubApiRequestInput, context: ToolHandlerContext): Promise<GitHubApiRequestOutput> {
  if (!context.oauth) {
    throw new Error(`OAuth runtime is not configured for ${connectorId} API access.`);
  }
  const connector = getOAuthConnectorCatalogEntry(connectorId);
  const method = input.method ?? "GET";
  assertAuthenticatedApiRequestMethod(connector.label, method);
  requireOAuthApiApprovalPreview(connectorId, method, input);
  const accessToken = connector.tokenGrantType === "client_credentials"
    ? await getOAuthConnectorAppAccessToken(connectorId, input.requiredScopes ?? [], context)
    : await getOAuthConnectorAccountAccessToken(connectorId, input.accountId, input.requiredScopes ?? [], context);
  const accountMetadata = connectorId === "shopify" && input.accountId
    ? await getOAuthConnectorAccountMetadata(input.accountId, context)
    : {};
  const baseUrl = input.apiBaseUrl ?? oauthConnectorApiBaseUrl(connectorId, connector.apiBaseUrl ?? "", accountMetadata);
  if (!baseUrl) {
    throw new Error(`${connector.label} API base URL is not configured.`);
  }
  return sendAuthenticatedApiRequest({
    label: connector.label,
    method,
    baseUrl,
    path: input.path,
    query: input.query,
    headers: input.headers,
    body: input.body,
    timeoutMs: input.timeoutMs,
    signal: context.signal,
    configureHeaders: (headers) => {
      if (connector.apiAccessTokenHeader) {
        headers.set(connector.apiAccessTokenHeader, accessToken);
      } else {
        headers.set("authorization", `${connector.apiAuthorizationScheme ?? "Bearer"} ${accessToken}`);
      }
      if (!headers.has("accept") && connector.apiAcceptHeader) {
        headers.set("accept", connector.apiAcceptHeader);
      }
      if (connector.apiVersionHeader && !headers.has(connector.apiVersionHeader.name)) {
        headers.set(connector.apiVersionHeader.name, connector.apiVersionHeader.value);
      }
    }
  });
}

async function getOAuthConnectorAccountAccessToken(
  connectorId: string,
  accountId: string | undefined,
  requiredScopes: string[],
  context: ToolHandlerContext
): Promise<string> {
  if (!accountId) {
    throw new Error(`${getOAuthConnectorCatalogEntry(connectorId).label} OAuth account id is required.`);
  }
  return context.oauth!.getAccessToken(accountId, requiredScopes);
}

async function getOAuthConnectorAppAccessToken(
  connectorId: string,
  requiredScopes: string[],
  context: ToolHandlerContext
): Promise<string> {
  if (!context.oauth?.getAppAccessToken) {
    throw new Error(`OAuth runtime is not configured for ${getOAuthConnectorCatalogEntry(connectorId).label} app-token access.`);
  }
  return context.oauth.getAppAccessToken(connectorId, requiredScopes);
}

async function getOAuthConnectorAccountMetadata(
  accountId: string,
  context: ToolHandlerContext
): Promise<Record<string, unknown>> {
  if (!context.oauth?.getAccountMetadata) {
    return {};
  }
  return context.oauth.getAccountMetadata(accountId);
}

function requireOAuthApiApprovalPreview(
  connectorId: string,
  method: GitHubApiRequestInput["method"],
  input: GitHubApiRequestInput
): void {
  if (method === undefined || method === "GET") {
    return;
  }
  const preview = input.approvalPreview;
  if (!preview) {
    throw new Error(`${connectorId}.api-request ${method} ${input.path} requires approvalPreview before generic OAuth writes can run.`);
  }
  if (preview.connectorId !== connectorId) {
    throw new Error(`OAuth approvalPreview connectorId must match ${connectorId}.`);
  }
  if (preview.method !== method) {
    throw new Error(`OAuth approvalPreview method must match ${method}.`);
  }
  if (preview.path !== input.path) {
    throw new Error(`OAuth approvalPreview path must match ${input.path}.`);
  }
  if ((preview.accountId ?? "") !== (input.accountId ?? "")) {
    throw new Error("OAuth approvalPreview accountId must match the request accountId.");
  }
  if (!preview.summary.trim()) {
    throw new Error("OAuth approvalPreview summary is required for generic OAuth writes.");
  }
}

function oauthConnectorApiBaseUrl(
  connectorId: string,
  template: string,
  accountMetadata: Record<string, unknown>
): string {
  if (connectorId !== "shopify") {
    return template;
  }
  const shopDomain = typeof accountMetadata.shopDomain === "string" ? accountMetadata.shopDomain : "";
  const apiVersion = typeof accountMetadata.apiVersion === "string" && accountMetadata.apiVersion.trim()
    ? accountMetadata.apiVersion.trim()
    : "2026-01";
  if (!shopDomain) {
    return template;
  }
  return template.replace("{shop}", shopDomain).replace("2026-01", apiVersion);
}
