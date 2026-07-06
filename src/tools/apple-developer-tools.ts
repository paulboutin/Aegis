import { APPLE_DEVELOPER_API_BASE_URL } from "../connectors/apple-developer";
import type { GitHubApiRequestInput, GitHubApiRequestOutput } from "../connectors/oauth-api-tools";
import { assertAuthenticatedApiRequestMethod, sendAuthenticatedApiRequest } from "../shared/authenticated-api-request";
import type { ToolHandlerContext, ToolRegistry } from "./index";

export function registerAppleDeveloperTools(registry: ToolRegistry): void {
  registry.register<GitHubApiRequestInput, GitHubApiRequestOutput>({
    id: "apple-developer.api-read",
    actionType: "external-read",
    requiredAllowlist: ["apple-developer:read", "external-read"],
    description: "Call an App Store Connect API GET endpoint with the saved Apple Developer API key.",
    target: (input) => `app:${input.path}`,
    describeResult: (result) => `${result.status} ${result.statusText}`,
    handler: async (input, context) => sendAppleDeveloperApiRequest({ ...input, method: "GET" }, context)
  });

  registry.register<GitHubApiRequestInput, GitHubApiRequestOutput>({
    id: "apple-developer.api-request",
    actionType: "external-write",
    requiredAllowlist: ["apple-developer:request", "external-write"],
    description: "Call an App Store Connect API endpoint with the saved Apple Developer API key.",
    target: (input) => `app:${input.method ?? "GET"} ${input.path}`,
    describeResult: (result) => `${result.status} ${result.statusText}`,
    handler: async (input, context) => sendAppleDeveloperApiRequest(input, context)
  });
}

async function sendAppleDeveloperApiRequest(input: GitHubApiRequestInput, context: ToolHandlerContext): Promise<GitHubApiRequestOutput> {
  if (!context.appleDeveloper) {
    throw new Error("Apple Developer runtime is not configured for App Store Connect API access.");
  }
  const method = input.method ?? "GET";
  assertAuthenticatedApiRequestMethod("Apple Developer", method);
  const metadata = await context.appleDeveloper.getMetadata();
  const token = await context.appleDeveloper.getAccessToken();
  const baseUrl = input.apiBaseUrl ??
    (typeof metadata.apiBaseUrl === "string" && metadata.apiBaseUrl.trim() ? metadata.apiBaseUrl.trim() : APPLE_DEVELOPER_API_BASE_URL);
  return sendAuthenticatedApiRequest({
    label: "Apple Developer",
    method,
    baseUrl,
    path: input.path,
    query: input.query,
    headers: input.headers,
    body: input.body,
    timeoutMs: input.timeoutMs,
    signal: context.signal,
    configureHeaders: (headers) => {
      headers.set("authorization", `Bearer ${token}`);
      if (!headers.has("accept")) {
        headers.set("accept", "application/json");
      }
    }
  });
}
