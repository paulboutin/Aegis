import {
  savedWorkflowInputSchema,
  savedWorkflowSchema,
  workflowBuilderAssistInputSchema,
  workflowBuilderAssistResultSchema,
  workflowPrimitiveSchema,
  workflowTestRunInputSchema,
  workflowTestRunResultSchema
} from "../../shared/contracts";
import { contractJson, json, readBody } from "../server-helpers";
import { ApiRouteContext } from "./types";

export async function handleWorkflowRoutes(context: ApiRouteContext): Promise<boolean> {
  const { method, request, response, segments, service, validateContracts } = context;

  if (method === "GET" && segments.length === 1 && segments[0] === "workflow-templates") {
    json(response, 200, await service.listWorkflowTemplates());
    return true;
  }

  if (method === "GET" && segments.length === 1 && segments[0] === "workflow-primitives") {
    contractJson(
      response,
      200,
      service.listWorkflowPrimitives(),
      workflowPrimitiveSchema.array(),
      "GET /workflow-primitives",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "workflow-builder" && segments[1] === "assist") {
    const body = workflowBuilderAssistInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      await service.assistWorkflowBuilder(body),
      workflowBuilderAssistResultSchema,
      "POST /workflow-builder/assist",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "workflow-test-runs" && segments[1] === "run") {
    const body = workflowTestRunInputSchema.parse(await readBody(request));
    contractJson(
      response,
      201,
      await service.testWorkflowDraft(body),
      workflowTestRunResultSchema,
      "POST /workflow-test-runs/run",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 1 && segments[0] === "saved-workflows") {
    contractJson(
      response,
      200,
      service.listSavedWorkflows(),
      savedWorkflowSchema.array(),
      "GET /saved-workflows",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 1 && segments[0] === "saved-workflows") {
    const body = savedWorkflowInputSchema.parse(await readBody(request));
    contractJson(
      response,
      201,
      service.upsertSavedWorkflow(body),
      savedWorkflowSchema,
      "POST /saved-workflows",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "saved-workflows") {
    contractJson(
      response,
      200,
      service.getSavedWorkflow(segments[1]),
      savedWorkflowSchema,
      "GET /saved-workflows/:id",
      validateContracts
    );
    return true;
  }

  if (method === "DELETE" && segments.length === 2 && segments[0] === "saved-workflows") {
    json(response, 200, service.deleteSavedWorkflow(segments[1]));
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "saved-workflows" && segments[2] === "activate") {
    contractJson(
      response,
      200,
      service.setSavedWorkflowActive(segments[1], true),
      savedWorkflowSchema,
      "POST /saved-workflows/:id/activate",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "saved-workflows" && segments[2] === "deactivate") {
    contractJson(
      response,
      200,
      service.setSavedWorkflowActive(segments[1], false),
      savedWorkflowSchema,
      "POST /saved-workflows/:id/deactivate",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "saved-workflows" && segments[2] === "run") {
    const body = await readBody(request);
    const initialInput = typeof body === "object" && body !== null && "initialInput" in body
      ? (body as { initialInput?: unknown }).initialInput
      : undefined;
    contractJson(
      response,
      201,
      await service.runSavedWorkflowManually(segments[1], new Date(), initialInput),
      workflowTestRunResultSchema,
      "POST /saved-workflows/:id/run",
      validateContracts
    );
    return true;
  }

  return false;
}
