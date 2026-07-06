import {
  secretRecordSchema,
  secretStatusSchema,
  setSecretInputSchema
} from "../../shared/contracts";
import { contractJson, readBody } from "../server-helpers";
import { ApiRouteContext } from "./types";

export async function handleSecretRoutes(context: ApiRouteContext): Promise<boolean> {
  const { method, request, response, segments, service, url, validateContracts } = context;

  if (method === "GET" && segments.length === 1 && segments[0] === "secrets") {
    contractJson(
      response,
      200,
      service.listSecrets({
        kind: url.searchParams.get("kind") ?? undefined,
        provider: url.searchParams.get("provider") ?? undefined,
        status: url.searchParams.get("status") ?? undefined
      }),
      secretRecordSchema.array(),
      "GET /secrets",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 1 && segments[0] === "secrets") {
    const body = setSecretInputSchema.parse(await readBody(request));
    contractJson(
      response,
      201,
      await service.setSecret(body),
      secretRecordSchema,
      "POST /secrets",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "secrets" && segments[1] === "status") {
    contractJson(
      response,
      200,
      await service.checkSecrets({
        kind: url.searchParams.get("kind") ?? undefined,
        provider: url.searchParams.get("provider") ?? undefined,
        status: url.searchParams.get("status") ?? undefined
      }),
      secretStatusSchema.array(),
      "GET /secrets/status",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "secrets") {
    contractJson(
      response,
      200,
      service.getSecret(segments[1]),
      secretRecordSchema,
      "GET /secrets/:id",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 3 && segments[0] === "secrets" && segments[2] === "status") {
    contractJson(
      response,
      200,
      await service.checkSecret(segments[1]),
      secretStatusSchema,
      "GET /secrets/:id/status",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "secrets" && segments[2] === "delete") {
    contractJson(
      response,
      200,
      await service.deleteSecret(segments[1]),
      secretRecordSchema,
      "POST /secrets/:id/delete",
      validateContracts
    );
    return true;
  }

  return false;
}
