import {
  createMemoryRecordInputSchema,
  memoryCandidateSchema,
  memoryContextPreviewSchema,
  memoryMaintenanceInputSchema,
  memoryMaintenanceReportSchema,
  memoryRecordSchema,
  memoryReviewInputSchema,
  memoryReviewReportSchema
} from "../../shared/contracts";
import { contractJson, readBody } from "../server-helpers";
import { ApiRouteContext } from "./types";

export async function handleMemoryRoutes(context: ApiRouteContext): Promise<boolean> {
  const { method, request, response, segments, service, url, validateContracts } = context;

  if (method === "GET" && segments.length === 1 && segments[0] === "memory") {
    contractJson(
      response,
      200,
      service.listMemoryRecords({
        query: url.searchParams.get("query") ?? undefined,
        type: url.searchParams.get("type") ?? undefined,
        scope: url.searchParams.get("scope") ?? undefined,
        runId: url.searchParams.get("runId") ?? undefined,
        conversationId: url.searchParams.get("conversationId") ?? undefined,
        status: url.searchParams.get("status") ?? undefined
      }),
      memoryRecordSchema.array(),
      "GET /memory",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 1 && segments[0] === "memory") {
    const body = createMemoryRecordInputSchema.parse(await readBody(request));
    contractJson(
      response,
      201,
      service.createMemoryRecord(body),
      memoryRecordSchema,
      "POST /memory",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "memory" && segments[2] === "archive") {
    contractJson(
      response,
      200,
      service.archiveMemoryRecord(segments[1]),
      memoryRecordSchema,
      "POST /memory/:id/archive",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "memory" && segments[1] === "context-preview") {
    contractJson(
      response,
      200,
      service.previewMemoryContext({
        conversationId: url.searchParams.get("conversationId") ?? undefined,
        runId: url.searchParams.get("runId") ?? undefined,
        taskSessionId: url.searchParams.get("taskSessionId") ?? undefined
      }),
      memoryContextPreviewSchema,
      "GET /memory/context-preview",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "memory" && segments[1] === "reviews") {
    contractJson(
      response,
      200,
      service.listMemoryReviews(),
      memoryReviewReportSchema.array(),
      "GET /memory/reviews",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "memory" && segments[1] === "maintenance") {
    const body = memoryMaintenanceInputSchema.parse(await readBody(request));
    contractJson(
      response,
      201,
      service.runMemoryMaintenance(body),
      memoryMaintenanceReportSchema,
      "POST /memory/maintenance",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "memory" && segments[1] === "review") {
    const body = memoryReviewInputSchema.parse(await readBody(request));
    contractJson(
      response,
      201,
      service.createMemoryReview(body),
      memoryReviewReportSchema,
      "POST /memory/review",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 3 && segments[0] === "memory" && segments[1] === "reviews") {
    contractJson(
      response,
      200,
      service.getMemoryReview(segments[2]),
      memoryReviewReportSchema,
      "GET /memory/reviews/:id",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "memory" && segments[1] === "candidates") {
    contractJson(
      response,
      200,
      service.listMemoryCandidates({
        status: url.searchParams.get("status") ?? undefined,
        type: url.searchParams.get("type") ?? undefined,
        scope: url.searchParams.get("scope") ?? undefined,
        runId: url.searchParams.get("runId") ?? undefined,
        conversationId: url.searchParams.get("conversationId") ?? undefined,
        taskSessionId: url.searchParams.get("taskSessionId") ?? undefined
      }),
      memoryCandidateSchema.array(),
      "GET /memory/candidates",
      validateContracts
    );
    return true;
  }

  if (
    method === "POST" &&
    segments.length === 4 &&
    segments[0] === "memory" &&
    segments[1] === "candidates" &&
    segments[3] === "promote"
  ) {
    contractJson(
      response,
      200,
      service.promoteMemoryCandidate(segments[2]),
      memoryRecordSchema,
      "POST /memory/candidates/:id/promote",
      validateContracts
    );
    return true;
  }

  if (
    method === "POST" &&
    segments.length === 4 &&
    segments[0] === "memory" &&
    segments[1] === "candidates" &&
    segments[3] === "reject"
  ) {
    contractJson(
      response,
      200,
      service.rejectMemoryCandidate(segments[2]),
      memoryCandidateSchema,
      "POST /memory/candidates/:id/reject",
      validateContracts
    );
    return true;
  }

  return false;
}
