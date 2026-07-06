import { z } from "zod";

import {
  agentProfileChangeRequestSchema,
  agentProfileRecordSchema,
  applyAgentProfileSettingsInputSchema,
  createAgentProfileChangeInputSchema,
  reviewAgentProfileChangeInputSchema
} from "../../shared/contracts";
import { contractJson, readBody } from "../server-helpers";
import { ApiRouteContext } from "./types";

export async function handleAgentProfileRoutes(context: ApiRouteContext): Promise<boolean> {
  const { method, request, response, segments, service, url, validateContracts } = context;

  if (method === "GET" && segments.length === 1 && segments[0] === "agent-profiles") {
    contractJson(
      response,
      200,
      service.listAgentProfiles({
        role: url.searchParams.get("role") ?? undefined,
        status: url.searchParams.get("status") ?? undefined,
        workflowTemplateId: url.searchParams.get("workflowTemplateId") ?? undefined
      }),
      agentProfileRecordSchema.array(),
      "GET /agent-profiles",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "agent-profiles") {
    contractJson(
      response,
      200,
      service.getAgentProfile(segments[1]),
      agentProfileRecordSchema,
      "GET /agent-profiles/:id",
      validateContracts
    );
    return true;
  }

  if (method === "DELETE" && segments.length === 2 && segments[0] === "agent-profiles") {
    contractJson(
      response,
      200,
      await service.deleteAgentProfile(segments[1]),
      z.object({ deleted: z.literal(true) }),
      "DELETE /agent-profiles/:id",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "agent-profiles" && segments[1] === "settings") {
    const body = applyAgentProfileSettingsInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      await service.applyAgentProfileSettings(body),
      agentProfileRecordSchema,
      "POST /agent-profiles/settings",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 1 && segments[0] === "agent-profile-changes") {
    contractJson(
      response,
      200,
      service.listAgentProfileChangeRequests({
        status: url.searchParams.get("status") ?? undefined,
        targetProfileId: url.searchParams.get("targetProfileId") ?? undefined
      }),
      agentProfileChangeRequestSchema.array(),
      "GET /agent-profile-changes",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 1 && segments[0] === "agent-profile-changes") {
    const body = createAgentProfileChangeInputSchema.parse(await readBody(request));
    contractJson(
      response,
      201,
      await service.createAgentProfileChangeRequest(body),
      agentProfileChangeRequestSchema,
      "POST /agent-profile-changes",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "agent-profile-changes") {
    contractJson(
      response,
      200,
      service.getAgentProfileChangeRequest(segments[1]),
      agentProfileChangeRequestSchema,
      "GET /agent-profile-changes/:id",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "agent-profile-changes" && segments[2] === "approve") {
    const body = reviewAgentProfileChangeInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      service.approveAgentProfileChangeRequest(segments[1], body),
      agentProfileChangeRequestSchema,
      "POST /agent-profile-changes/:id/approve",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "agent-profile-changes" && segments[2] === "reject") {
    const body = reviewAgentProfileChangeInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      service.rejectAgentProfileChangeRequest(segments[1], body),
      agentProfileChangeRequestSchema,
      "POST /agent-profile-changes/:id/reject",
      validateContracts
    );
    return true;
  }

  return false;
}
