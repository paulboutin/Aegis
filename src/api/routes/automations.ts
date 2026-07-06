import {
  automationDefinitionInputSchema,
  automationDefinitionSchema,
  automationDetailsSchema,
  automationPreviewSchema
} from "../../shared/contracts";
import { contractJson, json, readBody } from "../server-helpers";
import { ApiRouteContext } from "./types";

export async function handleAutomationRoutes(context: ApiRouteContext): Promise<boolean> {
  const { method, request, response, segments, service, url, validateContracts } = context;

  if (method === "GET" && segments.length === 1 && segments[0] === "automations") {
    contractJson(
      response,
      200,
      service.listAutomationDefinitions({
        status: url.searchParams.get("status") ?? undefined
      }),
      automationDefinitionSchema.array(),
      "GET /automations",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 1 && segments[0] === "automations") {
    const body = automationDefinitionInputSchema.parse(await readBody(request));
    contractJson(
      response,
      201,
      service.createAutomationDefinition(body),
      automationDetailsSchema,
      "POST /automations",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "automations") {
    contractJson(
      response,
      200,
      service.getAutomationDefinition(segments[1]),
      automationDetailsSchema,
      "GET /automations/:id",
      validateContracts
    );
    return true;
  }

  if (method === "DELETE" && segments.length === 2 && segments[0] === "automations") {
    json(response, 200, service.deleteAutomationDefinition(segments[1]));
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "automations" && segments[2] === "enable") {
    contractJson(
      response,
      200,
      service.setAutomationStatus(segments[1], "enabled"),
      automationDetailsSchema,
      "POST /automations/:id/enable",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "automations" && segments[2] === "disable") {
    contractJson(
      response,
      200,
      service.setAutomationStatus(segments[1], "disabled"),
      automationDetailsSchema,
      "POST /automations/:id/disable",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "automations" && segments[2] === "pause") {
    contractJson(
      response,
      200,
      service.setAutomationStatus(segments[1], "paused"),
      automationDetailsSchema,
      "POST /automations/:id/pause",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 3 && segments[0] === "automations" && segments[2] === "preview") {
    contractJson(
      response,
      200,
      service.previewAutomation(segments[1]),
      automationPreviewSchema,
      "GET /automations/:id/preview",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "automations" && segments[2] === "trigger") {
    json(response, 201, await service.triggerAutomation(segments[1]));
    return true;
  }

  if (method === "POST" && segments.length >= 2 && segments[0] === "automation-webhooks") {
    const webhookPath = segments.slice(1).join("/");
    const secret = request.headers["x-agent-harness-webhook-secret"];
    json(
      response,
      202,
      await service.triggerWebhookAutomations({
        path: webhookPath,
        secret: Array.isArray(secret) ? secret[0] : secret
      })
    );
    return true;
  }

  return false;
}
