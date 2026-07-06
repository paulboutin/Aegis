import {
  oauthAppConfigInputSchema,
  oauthAppConfigSchema,
  oauthAuthorizationCallbackInputSchema,
  oauthAuthorizationStartInputSchema,
  oauthAuthorizationStartResultSchema,
  oauthConnectorAccountSchema,
  oauthRefreshInputSchema
} from "../../shared/contracts";
import { contractJson, readBody } from "../server-helpers";
import { ApiRouteContext } from "./types";

export async function handleOAuthRoutes(context: ApiRouteContext): Promise<boolean> {
  const { method, request, response, segments, service, url, validateContracts } = context;

  if (method === "GET" && segments.length === 2 && segments[0] === "oauth" && segments[1] === "accounts") {
    contractJson(
      response,
      200,
      service.listOAuthConnectorAccounts({
        provider: url.searchParams.get("provider") ?? undefined,
        connectorId: url.searchParams.get("connectorId") ?? undefined,
        status: url.searchParams.get("status") ?? undefined
      }),
      oauthConnectorAccountSchema.array(),
      "GET /oauth/accounts",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 3 && segments[0] === "oauth" && segments[1] === "apps") {
    contractJson(
      response,
      200,
      service.getOAuthAppConfig(segments[2]),
      oauthAppConfigSchema,
      "GET /oauth/apps/:connectorId",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "oauth" && segments[1] === "apps") {
    const rawBody = await readBody(request);
    const body = oauthAppConfigInputSchema.parse({
      ...(typeof rawBody === "object" && rawBody !== null && !Array.isArray(rawBody) ? rawBody : {}),
      connectorId: segments[2]
    });
    contractJson(
      response,
      200,
      await service.saveOAuthAppConfig(body),
      oauthAppConfigSchema,
      "POST /oauth/apps/:connectorId",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 4 && segments[0] === "oauth" && segments[1] === "apps" && segments[3] === "start") {
    const rawBody = await readBody(request);
    const body = typeof rawBody === "object" && rawBody !== null && !Array.isArray(rawBody)
      ? rawBody as Record<string, unknown>
      : {};
    contractJson(
      response,
      201,
      await service.startConfiguredOAuthAuthorization(segments[2], body),
      oauthAuthorizationStartResultSchema,
      "POST /oauth/apps/:connectorId/start",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "oauth" && segments[1] === "start") {
    const body = oauthAuthorizationStartInputSchema.parse(await readBody(request));
    contractJson(
      response,
      201,
      await service.startOAuthAuthorization(body),
      oauthAuthorizationStartResultSchema,
      "POST /oauth/start",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "oauth" && segments[1] === "callback") {
    const body = oauthAuthorizationCallbackInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      await service.completeOAuthAuthorization(body),
      oauthConnectorAccountSchema,
      "POST /oauth/callback",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 4 && segments[0] === "oauth" && segments[1] === "accounts" && segments[3] === "refresh") {
    const body = oauthRefreshInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      await service.refreshOAuthConnectorAccount(segments[2], body),
      oauthConnectorAccountSchema,
      "POST /oauth/accounts/:id/refresh",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 4 && segments[0] === "oauth" && segments[1] === "accounts" && segments[3] === "revoke") {
    contractJson(
      response,
      200,
      await service.revokeOAuthConnectorAccount(segments[2]),
      oauthConnectorAccountSchema,
      "POST /oauth/accounts/:id/revoke",
      validateContracts
    );
    return true;
  }

  return false;
}
