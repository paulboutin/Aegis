import {
  plaidAccountSchema,
  plaidAccountUpdateInputSchema,
  plaidAppConfigInputSchema,
  plaidAppConfigSchema,
  plaidConnectionsListOutputSchema,
  plaidItemDisconnectInputSchema,
  plaidItemDisconnectResultSchema,
  plaidLinkTokenCreateInputSchema,
  plaidLinkTokenCreateResultSchema,
  plaidPublicTokenExchangeInputSchema,
  plaidPublicTokenExchangeResultSchema
} from "../../shared/contracts";
import { contractJson, readBody } from "../server-helpers";
import { ApiRouteContext } from "./types";

export async function handlePlaidRoutes(context: ApiRouteContext): Promise<boolean> {
  const { method, request, response, segments, service, validateContracts } = context;

  if (method === "GET" && segments.length === 2 && segments[0] === "plaid" && segments[1] === "app") {
    contractJson(
      response,
      200,
      service.getPlaidAppConfig(),
      plaidAppConfigSchema,
      "GET /plaid/app",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "plaid" && segments[1] === "app") {
    const body = plaidAppConfigInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      await service.savePlaidAppConfig(body),
      plaidAppConfigSchema,
      "POST /plaid/app",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "plaid" && segments[1] === "app" && segments[2] === "smoke-check") {
    contractJson(
      response,
      200,
      await service.runPlaidAppSmokeCheck(),
      plaidAppConfigSchema,
      "POST /plaid/app/smoke-check",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 4 && segments[0] === "plaid" && segments[1] === "link" && segments[2] === "token" && segments[3] === "create") {
    const body = plaidLinkTokenCreateInputSchema.parse(await readBody(request));
    contractJson(
      response,
      201,
      await service.createPlaidLinkToken(body),
      plaidLinkTokenCreateResultSchema,
      "POST /plaid/link/token/create",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 4 && segments[0] === "plaid" && segments[1] === "link" && segments[2] === "token" && segments[3] === "exchange") {
    const body = plaidPublicTokenExchangeInputSchema.parse(await readBody(request));
    contractJson(
      response,
      201,
      await service.exchangePlaidPublicToken(body),
      plaidPublicTokenExchangeResultSchema,
      "POST /plaid/link/token/exchange",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "plaid" && segments[1] === "connections") {
    contractJson(
      response,
      200,
      service.listPlaidConnections(),
      plaidConnectionsListOutputSchema,
      "GET /plaid/connections",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 4 && segments[0] === "plaid" && segments[1] === "accounts" && segments[3] === "settings") {
    const body = plaidAccountUpdateInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      service.updatePlaidAccount(segments[2] ?? "", body),
      plaidAccountSchema,
      "POST /plaid/accounts/:id/settings",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 4 && segments[0] === "plaid" && segments[1] === "items" && segments[3] === "disconnect") {
    const body = plaidItemDisconnectInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      await service.disconnectPlaidItem(segments[2] ?? "", body),
      plaidItemDisconnectResultSchema,
      "POST /plaid/items/:id/disconnect",
      validateContracts
    );
    return true;
  }

  return false;
}
