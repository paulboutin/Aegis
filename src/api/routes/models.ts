import { z } from "zod";

import {
  modelCatalogEntrySchema,
  modelRoutingPolicyInputSchema,
  modelRoutingPolicySchema,
  modelRoutingPreviewInputSchema,
  modelRoutingPreviewSchema,
  providerHealthCheckRecordSchema,
  providerHealthSchema
} from "../../shared/contracts";
import {
  buildProviderHealth,
  checkProviderHealth,
  contractJson,
  isWorkerProvider,
  json,
  listCodexModels,
  listOpenCodeModels,
  listProviderHealthHistory,
  readBody,
  recordProviderHealthCheck,
  STATIC_PROVIDER_MODELS
} from "../server-helpers";
import { ApiRouteContext } from "./types";

export async function handleModelRoutes(context: ApiRouteContext): Promise<boolean> {
  const { authContext, config, method, request, response, segments, service, url, validateContracts } = context;

  if (method === "GET" && segments.length === 1 && segments[0] === "models") {
    const provider = url.searchParams.get("provider");
    if (provider === "ollama") {
      try {
        const res = await fetch("http://127.0.0.1:11434/api/tags");
        if (res.ok) {
          const data = (await res.json()) as { models: Array<{ name: string }> };
          json(response, 200, data.models.map((m) => m.name));
          return true;
        }
      } catch {
        json(response, 200, ["qwen3-coder:480b-cloud", "qwen3:32b", "llama3.3:70b"]);
        return true;
      }
    }
    if (provider === "opencode-zen" || provider === "opencode-go") {
      json(response, 200, await listOpenCodeModels(provider));
      return true;
    }
    if (provider === "codex") {
      json(response, 200, await listCodexModels());
      return true;
    }
    json(response, 200, STATIC_PROVIDER_MODELS[provider ?? ""] ?? []);
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "providers" && segments[1] === "health") {
    contractJson(
      response,
      200,
      await buildProviderHealth(service, [...service.listRuns(), ...service.listHistory()].slice(0, 25), {
        redactCredentials: authContext.role === "agent"
      }),
      z.record(providerHealthSchema),
      "GET /providers/health",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 3 && segments[0] === "providers" && segments[2] === "health-history") {
    const provider = segments[1];
    if (!isWorkerProvider(provider)) {
      json(response, 404, { error: `Unknown provider: ${provider}` });
      return true;
    }
    contractJson(
      response,
      200,
      listProviderHealthHistory(config, provider, url.searchParams.get("limit")),
      providerHealthCheckRecordSchema.array(),
      "GET /providers/:provider/health-history",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "providers" && segments[2] === "health-check") {
    const provider = segments[1];
    if (!isWorkerProvider(provider)) {
      json(response, 404, { error: `Unknown provider: ${provider}` });
      return true;
    }
    const health = await checkProviderHealth(service, provider, true);
    recordProviderHealthCheck(config, health);
    contractJson(
      response,
      200,
      health,
      providerHealthSchema,
      "POST /providers/:provider/health-check",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 1 && segments[0] === "model-catalog") {
    contractJson(
      response,
      200,
      service.getModelCatalog(),
      modelCatalogEntrySchema.array(),
      "GET /model-catalog",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "model-routing" && segments[1] === "preview") {
    const body = modelRoutingPreviewInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      service.previewModelRouting(body),
      modelRoutingPreviewSchema,
      "POST /model-routing/preview",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "model-routing" && segments[1] === "policies") {
    contractJson(
      response,
      200,
      service.listModelRoutingPolicies({
        status: url.searchParams.get("status") ?? undefined
      }),
      modelRoutingPolicySchema.array(),
      "GET /model-routing/policies",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "model-routing" && segments[1] === "policies") {
    const body = modelRoutingPolicyInputSchema.parse(await readBody(request));
    contractJson(
      response,
      201,
      service.upsertModelRoutingPolicy(body),
      modelRoutingPolicySchema,
      "POST /model-routing/policies",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 3 && segments[0] === "model-routing" && segments[1] === "policies") {
    contractJson(
      response,
      200,
      service.getModelRoutingPolicy(segments[2]),
      modelRoutingPolicySchema,
      "GET /model-routing/policies/:id",
      validateContracts
    );
    return true;
  }

  return false;
}
