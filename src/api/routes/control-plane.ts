import { z } from "zod";

import {
  backupManifestSchema,
  controlPlaneStatusSchema,
  restoreVerificationReportSchema
} from "../../shared/contracts";
import { contractJson, json, readBody, readControlPlaneLog, streamControlPlaneEvents } from "../server-helpers";
import { ApiRouteContext } from "./types";

const restoreVerificationInputSchema = z.object({
  dataDir: z.string().min(1).optional(),
  manifestPath: z.string().min(1).optional()
});

export async function handleControlPlaneRoutes(context: ApiRouteContext): Promise<boolean> {
  const {
    authContext,
    config,
    getControlPlaneStatus,
    method,
    request,
    response,
    segments,
    service,
    url,
    validateContracts
  } = context;

  if (method === "GET" && segments.length === 1 && segments[0] === "events") {
    streamControlPlaneEvents(request, response, service);
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "control-plane" && segments[1] === "status") {
    if (!getControlPlaneStatus) {
      throw new Error("Control-plane status reader is not configured.");
    }
    contractJson(
      response,
      200,
      await getControlPlaneStatus({
        includeAllRuns: url.searchParams.get("scope") === "all",
        redactProviderCredentials: authContext.role === "agent"
      }),
      controlPlaneStatusSchema,
      "GET /control-plane/status",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "control-plane" && segments[1] === "logs") {
    json(response, 200, await readControlPlaneLog(config, url.searchParams.get("stream") ?? "stderr"));
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "control-plane" && segments[1] === "backup-manifest") {
    contractJson(
      response,
      200,
      await service.createBackupManifest(),
      backupManifestSchema,
      "GET /control-plane/backup-manifest",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "control-plane" && segments[1] === "restore-verification") {
    const body = restoreVerificationInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      await service.verifyRestore(body),
      restoreVerificationReportSchema,
      "POST /control-plane/restore-verification",
      validateContracts
    );
    return true;
  }

  return false;
}
