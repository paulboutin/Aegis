import { headlessAgentClientContractSchema } from "../../shared/contracts";
import { contractJson } from "../server-helpers";
import { ApiRouteContext } from "./types";

export async function handleAgentClientRoutes(context: ApiRouteContext): Promise<boolean> {
  const { method, response, segments, service, validateContracts } = context;

  if (method === "GET" && segments.length === 2 && segments[0] === "agent-client" && segments[1] === "contract") {
    contractJson(
      response,
      200,
      service.getHeadlessAgentClientContract(),
      headlessAgentClientContractSchema,
      "GET /agent-client/contract",
      validateContracts
    );
    return true;
  }

  return false;
}
