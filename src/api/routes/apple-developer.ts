import {
  appleDeveloperAppConfigInputSchema,
  appleDeveloperAppConfigSchema
} from "../../shared/contracts";
import { contractJson, readBody } from "../server-helpers";
import { ApiRouteContext } from "./types";

export async function handleAppleDeveloperRoutes(context: ApiRouteContext): Promise<boolean> {
  const { method, request, response, segments, service, validateContracts } = context;

  if (method === "GET" && segments.length === 2 && segments[0] === "apple-developer" && segments[1] === "app") {
    contractJson(
      response,
      200,
      service.getAppleDeveloperAppConfig(),
      appleDeveloperAppConfigSchema,
      "GET /apple-developer/app",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "apple-developer" && segments[1] === "app") {
    const body = appleDeveloperAppConfigInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      await service.saveAppleDeveloperAppConfig(body),
      appleDeveloperAppConfigSchema,
      "POST /apple-developer/app",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "apple-developer" && segments[1] === "app" && segments[2] === "smoke-check") {
    contractJson(
      response,
      200,
      await service.runAppleDeveloperAppSmokeCheck(),
      appleDeveloperAppConfigSchema,
      "POST /apple-developer/app/smoke-check",
      validateContracts
    );
    return true;
  }

  return false;
}
