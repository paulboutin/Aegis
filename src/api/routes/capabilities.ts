import { capabilityRecordSchema } from "../../shared/contracts";
import { contractJson } from "../server-helpers";
import { ApiRouteContext } from "./types";

export async function handleCapabilitiesRoute(context: ApiRouteContext): Promise<boolean> {
  const { method, response, segments, service, url, validateContracts } = context;

  if (method === "GET" && segments.length === 1 && segments[0] === "capabilities") {
    contractJson(
      response,
      200,
      await service.listCapabilities({
        kind: url.searchParams.get("kind") ?? undefined,
        state: url.searchParams.get("state") ?? undefined
      }),
      capabilityRecordSchema.array(),
      "GET /capabilities",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "capabilities") {
    contractJson(
      response,
      200,
      await service.getCapability(decodeURIComponent(segments[1])),
      capabilityRecordSchema,
      "GET /capabilities/:id",
      validateContracts
    );
    return true;
  }

  return false;
}
