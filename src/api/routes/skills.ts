import {
  skillManifestBuilderSchema,
  skillManifestImportInputSchema,
  skillManifestImportResultSchema,
  skillManifestSchema,
  skillManifestValidationInputSchema,
  skillManifestValidationResultSchema
} from "../../shared/contracts";
import { contractJson, readBody } from "../server-helpers";
import { ApiRouteContext } from "./types";

export async function handleSkillsRoute(context: ApiRouteContext): Promise<boolean> {
  const { method, request, response, segments, service, validateContracts } = context;

  if (method === "GET" && segments.length === 1 && segments[0] === "skills") {
    contractJson(
      response,
      200,
      await service.listSkills(),
      skillManifestSchema.array(),
      "GET /skills",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "skills" && segments[1] === "schema") {
    contractJson(
      response,
      200,
      service.getSkillManifestBuilderSchema(),
      skillManifestBuilderSchema,
      "GET /skills/schema",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "skills" && segments[1] === "validate") {
    const body = skillManifestValidationInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      await service.validateSkillManifest(body),
      skillManifestValidationResultSchema,
      "POST /skills/validate",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "skills" && segments[1] === "import") {
    const body = skillManifestImportInputSchema.parse(await readBody(request));
    contractJson(
      response,
      201,
      await service.importSkillManifest(body),
      skillManifestImportResultSchema,
      "POST /skills/import",
      validateContracts
    );
    return true;
  }

  return false;
}
