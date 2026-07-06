import {
  appendConversationEventInputSchema,
  commandCenterSnapshotSchema,
  conversationAttachmentSchema,
  conversationDetailsSchema,
  conversationRuntimeEventRecordSchema,
  conversationSessionSchema,
  conversationSummarySchema,
  coordinatorDesignDocRecordSchema,
  coordinatorExecutionGraphRecordSchema,
  coordinatorMessageInputSchema,
  coordinatorMessageResultSchema,
  coordinatorPlanRecordSchema,
  coordinatorTurnTranscriptSchema,
  createConversationAttachmentsInputSchema,
  createConversationSessionInputSchema,
  preRunChecklistSchema,
  saveConversationResearchAssetInputSchema,
  updateConversationSessionInputSchema
} from "../../shared/contracts";
import {
  ATTACHMENT_MAX_JSON_BODY_BYTES,
  ATTACHMENT_MAX_MULTIPART_BODY_BYTES,
  contractJson,
  json,
  parseMultipartFormData,
  readBody,
  readRawBody,
  streamConversationRuntimeEvents
} from "../server-helpers";
import { ApiRouteContext } from "./types";

export async function handleCoordinatorRoutes(context: ApiRouteContext): Promise<boolean> {
  const { method, notifyRunQueueChanged, request, response, segments, service, url, validateContracts } = context;

  if (method === "GET" && segments.length === 2 && segments[0] === "coordinator" && segments[1] === "command-center") {
    contractJson(
      response,
      200,
      service.getCommandCenter({ includeAllRuns: url.searchParams.get("scope") === "all" }),
      commandCenterSnapshotSchema,
      "GET /coordinator/command-center",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "coordinator" && segments[1] === "conversations") {
    contractJson(
      response,
      200,
      service.listConversationSessions(),
      conversationSessionSchema.array(),
      "GET /coordinator/conversations",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "coordinator" && segments[1] === "conversations") {
    const body = createConversationSessionInputSchema.parse(await readBody(request));
    contractJson(
      response,
      201,
      service.createConversationSession(body),
      conversationDetailsSchema,
      "POST /coordinator/conversations",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 3 && segments[0] === "coordinator" && segments[1] === "conversations") {
    contractJson(
      response,
      200,
      service.getConversationSession(segments[2]),
      conversationDetailsSchema,
      "GET /coordinator/conversations/:id",
      validateContracts
    );
    return true;
  }

  if (
    method === "GET" &&
    segments.length === 4 &&
    segments[0] === "coordinator" &&
    segments[1] === "conversations" &&
    segments[3] === "runtime-events"
  ) {
    const rawCursor = url.searchParams.get("cursor");
    const cursor = rawCursor === "latest"
      ? service.getLatestConversationRuntimeEventCursor(segments[2])
      : Math.max(0, Number.parseInt(rawCursor ?? "0", 10) || 0);
    const limit = Math.max(1, Math.min(500, Number.parseInt(url.searchParams.get("limit") ?? "100", 10) || 100));
    contractJson(
      response,
      200,
      service.listConversationRuntimeEventsAfterCursor(segments[2], cursor, limit),
      conversationRuntimeEventRecordSchema.array(),
      "GET /coordinator/conversations/:id/runtime-events",
      validateContracts
    );
    return true;
  }

  if (
    method === "GET" &&
    segments.length === 5 &&
    segments[0] === "coordinator" &&
    segments[1] === "conversations" &&
    segments[3] === "runtime-events" &&
    segments[4] === "stream"
  ) {
    streamConversationRuntimeEvents(request, response, service, segments[2]);
    return true;
  }

  if (
    method === "GET" &&
    segments.length === 4 &&
    segments[0] === "coordinator" &&
    segments[1] === "conversations" &&
    segments[3] === "plans"
  ) {
    contractJson(
      response,
      200,
      service.listCoordinatorPlans(segments[2]),
      coordinatorPlanRecordSchema.array(),
      "GET /coordinator/conversations/:id/plans",
      validateContracts
    );
    return true;
  }

  if (
    method === "GET" &&
    segments.length === 4 &&
    segments[0] === "coordinator" &&
    segments[1] === "conversations" &&
    segments[3] === "artifact"
  ) {
    const artifactPath = url.searchParams.get("path");

    if (!artifactPath) {
      json(response, 400, {
        error: "Missing artifact path."
      });
      return true;
    }

    json(response, 200, await service.readConversationArtifact(segments[2], artifactPath));
    return true;
  }

  if (
    method === "GET" &&
    segments.length === 4 &&
    segments[0] === "coordinator" &&
    segments[1] === "conversations" &&
    segments[3] === "design-docs"
  ) {
    contractJson(
      response,
      200,
      service.listCoordinatorDesignDocs(segments[2]),
      coordinatorDesignDocRecordSchema.array(),
      "GET /coordinator/conversations/:id/design-docs",
      validateContracts
    );
    return true;
  }

  if (
    method === "GET" &&
    segments.length === 4 &&
    segments[0] === "coordinator" &&
    segments[1] === "conversations" &&
    segments[3] === "execution-graphs"
  ) {
    contractJson(
      response,
      200,
      service.listCoordinatorExecutionGraphs(segments[2]),
      coordinatorExecutionGraphRecordSchema.array(),
      "GET /coordinator/conversations/:id/execution-graphs",
      validateContracts
    );
    return true;
  }

  if (
    method === "GET" &&
    segments.length === 4 &&
    segments[0] === "coordinator" &&
    segments[1] === "conversations" &&
    segments[3] === "turns"
  ) {
    contractJson(
      response,
      200,
      service.listCoordinatorTurnTranscripts(segments[2]),
      coordinatorTurnTranscriptSchema.array(),
      "GET /coordinator/conversations/:id/turns",
      validateContracts
    );
    return true;
  }

  if (method === "PATCH" && segments.length === 3 && segments[0] === "coordinator" && segments[1] === "conversations") {
    const body = updateConversationSessionInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      service.updateConversationSession(segments[2], body),
      conversationDetailsSchema,
      "PATCH /coordinator/conversations/:id",
      validateContracts
    );
    return true;
  }

  if (
    method === "GET" &&
    segments.length === 4 &&
    segments[0] === "coordinator" &&
    segments[1] === "conversations" &&
    segments[3] === "summary"
  ) {
    contractJson(
      response,
      200,
      service.getConversationSummary(segments[2]),
      conversationSummarySchema,
      "GET /coordinator/conversations/:id/summary",
      validateContracts
    );
    return true;
  }

  if (
    method === "GET" &&
    segments.length === 6 &&
    segments[0] === "coordinator" &&
    segments[1] === "conversations" &&
    segments[3] === "attachments" &&
    segments[5] === "file"
  ) {
    const file = await service.readConversationAttachmentFile(segments[2], segments[4]);
    const disposition = url.searchParams.get("disposition") === "inline" ? "inline" : "attachment";
    response.statusCode = 200;
    response.setHeader("content-type", file.mimeType);
    response.setHeader("cache-control", "no-store");
    response.setHeader("content-disposition", `${disposition}; filename="${file.filename.replace(/"/g, "")}"`);
    response.end(file.content);
    return true;
  }

  if (
    method === "POST" &&
    segments.length === 4 &&
    segments[0] === "coordinator" &&
    segments[1] === "conversations" &&
    segments[3] === "pre-run-checklist"
  ) {
    const body = coordinatorMessageInputSchema.parse(await readBody(request));
    contractJson(
      response,
      201,
      await service.createPreRunChecklist(segments[2], body),
      preRunChecklistSchema,
      "POST /coordinator/conversations/:id/pre-run-checklist",
      validateContracts
    );
    return true;
  }

  if (
    method === "POST" &&
    segments.length === 4 &&
    segments[0] === "coordinator" &&
    segments[1] === "conversations" &&
    segments[3] === "summary"
  ) {
    contractJson(
      response,
      201,
      service.createConversationSummary(segments[2]),
      conversationSummarySchema,
      "POST /coordinator/conversations/:id/summary",
      validateContracts
    );
    return true;
  }

  if (
    method === "POST" &&
    segments.length === 4 &&
    segments[0] === "coordinator" &&
    segments[1] === "conversations" &&
    segments[3] === "attachments"
  ) {
    const contentType = Array.isArray(request.headers["content-type"])
      ? request.headers["content-type"][0]
      : request.headers["content-type"] ?? "";
    const attachments = contentType.toLowerCase().startsWith("multipart/form-data")
      ? await service.createConversationAttachmentFiles(
          segments[2],
          parseMultipartFormData(
            await readRawBody(request, ATTACHMENT_MAX_MULTIPART_BODY_BYTES, "Multipart attachment request body"),
            request.headers["content-type"]
          )
            .filter((part) => part.filename)
            .map((part) => ({
              name: part.filename ?? part.fieldName,
              mimeType: part.mimeType,
              bytes: part.bytes
            }))
        )
      : await service.createConversationAttachments(
          segments[2],
          createConversationAttachmentsInputSchema.parse(await readBody(request, ATTACHMENT_MAX_JSON_BODY_BYTES))
        );
    contractJson(
      response,
      201,
      attachments,
      conversationAttachmentSchema.array(),
      "POST /coordinator/conversations/:id/attachments",
      validateContracts
    );
    return true;
  }

  if (
    method === "POST" &&
    segments.length === 4 &&
    segments[0] === "coordinator" &&
    segments[1] === "conversations" &&
    segments[3] === "events"
  ) {
    const body = appendConversationEventInputSchema.parse(await readBody(request));
    contractJson(
      response,
      201,
      service.appendConversationEvent(segments[2], body),
      conversationDetailsSchema,
      "POST /coordinator/conversations/:id/events",
      validateContracts
    );
    return true;
  }

  if (
    method === "POST" &&
    segments.length === 4 &&
    segments[0] === "coordinator" &&
    segments[1] === "conversations" &&
    segments[3] === "research-assets"
  ) {
    const body = saveConversationResearchAssetInputSchema.parse(await readBody(request, ATTACHMENT_MAX_JSON_BODY_BYTES));
    contractJson(
      response,
      201,
      await service.saveConversationResearchAsset(segments[2], body),
      conversationDetailsSchema,
      "POST /coordinator/conversations/:id/research-assets",
      validateContracts
    );
    return true;
  }

  if (
    method === "POST" &&
    segments.length === 4 &&
    segments[0] === "coordinator" &&
    segments[1] === "conversations" &&
    segments[3] === "messages"
  ) {
    const body = coordinatorMessageInputSchema.parse(await readBody(request));
    const result = await service.handleCoordinatorMessage(segments[2], body);
    if (result.action.type === "queued-run") {
      notifyRunQueueChanged?.();
    }
    contractJson(
      response,
      201,
      result,
      coordinatorMessageResultSchema,
      "POST /coordinator/conversations/:id/messages",
      validateContracts
    );
    return true;
  }

  return false;
}
