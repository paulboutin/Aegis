import http from "node:http";
import { z } from "zod";

import {
  plannerArtifactListQuerySchema,
  plannerArtifactRecordSchema,
  plannerArtifactSearchResultSchema,
  plannerAskInputSchema,
  plannerAskResponseSchema,
  plannerBulkScheduleTasksInputSchema,
  plannerBulkToggleTasksInputSchema,
  plannerCalendarActionExecuteInputSchema,
  plannerCalendarActionInputSchema,
  plannerCalendarActionResponseSchema,
  plannerCalendarDraftDeleteInputSchema,
  plannerCalendarDraftDeleteResponseSchema,
  plannerCalendarDraftSendInputSchema,
  plannerCalendarDraftSendResponseSchema,
  plannerClassifyArtifactInputSchema,
  plannerConflictQuerySchema,
  plannerConflictSchema,
  plannerConflictSuppressionSchema,
  plannerConflictUnsuppressionSchema,
  plannerCreateCalendarEventInputSchema,
  plannerCreateManualTaskInputSchema,
  plannerPendingCountsSchema,
  plannerRefreshInputSchema,
  plannerRefreshRunSchema,
  plannerReorderTasksInputSchema,
  plannerRetrievalStatusSchema,
  plannerScheduleTaskInputSchema,
  plannerSearchInputSchema,
  plannerSettingsInputSchema,
  plannerSettingsSchema,
  plannerSourceCapabilitySchema,
  plannerSourceStatusSchema,
  plannerSuppressConflictInputSchema,
  plannerSuppressConflictsByArtifactInputSchema,
  plannerTaskListQuerySchema,
  plannerTaskSchema,
  plannerUpdateTaskInputSchema
} from "../../planner";
import { contractJson, readBody } from "../server-helpers";
import { ApiRouteContext } from "./types";

export async function handlePlannerRoutes(context: ApiRouteContext): Promise<boolean> {
  const { method, request, response, segments, service, url, validateContracts } = context;

  if (method === "POST" && segments.length === 2 && segments[0] === "planner" && segments[1] === "refresh") {
    const body = plannerRefreshInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      await service.refreshPlanner(body),
      plannerRefreshRunSchema.array(),
      "POST /planner/refresh",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "planner" && segments[1] === "settings") {
    contractJson(
      response,
      200,
      service.getPlannerSettings(),
      plannerSettingsSchema,
      "GET /planner/settings",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "planner" && segments[1] === "settings") {
    const body = plannerSettingsInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      service.savePlannerSettings(body),
      plannerSettingsSchema,
      "POST /planner/settings",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 3 && segments[0] === "planner" && segments[1] === "retrieval" && segments[2] === "status") {
    contractJson(
      response,
      200,
      await service.getPlannerRetrievalStatus(),
      plannerRetrievalStatusSchema,
      "GET /planner/retrieval/status",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "planner" && segments[1] === "retrieval" && segments[2] === "start") {
    contractJson(
      response,
      200,
      await service.startPlannerElasticsearch(),
      plannerRetrievalStatusSchema,
      "POST /planner/retrieval/start",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 3 && segments[0] === "planner" && segments[1] === "sources" && segments[2] === "registry") {
    contractJson(
      response,
      200,
      service.listPlannerSourceCapabilities(),
      plannerSourceCapabilitySchema.array(),
      "GET /planner/sources/registry",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 3 && segments[0] === "planner" && segments[1] === "refresh" && segments[2] === "pending") {
    const query = plannerRefreshInputSchema.parse({
      sources: plannerSourcesFromQuery(url),
      accountId: url.searchParams.get("accountId") ?? undefined,
      startDate: url.searchParams.get("startDate") ?? undefined,
      endDate: url.searchParams.get("endDate") ?? undefined
    });
    contractJson(
      response,
      200,
      await service.getPlannerPendingCounts(query),
      plannerPendingCountsSchema,
      "GET /planner/refresh/pending",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 3 && segments[0] === "planner" && segments[1] === "sources" && segments[2] === "status") {
    const query = plannerRefreshInputSchema.parse({
      sources: plannerSourcesFromQuery(url),
      accountId: url.searchParams.get("accountId") ?? undefined,
      startDate: url.searchParams.get("startDate") ?? undefined,
      endDate: url.searchParams.get("endDate") ?? undefined
    });
    contractJson(
      response,
      200,
      await service.listPlannerSourceStatuses(query),
      plannerSourceStatusSchema.array(),
      "GET /planner/sources/status",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "planner" && segments[1] === "search") {
    const query = plannerSearchInputSchema.parse({
      query: url.searchParams.get("query") ?? url.searchParams.get("q") ?? "",
      sources: plannerSourcesFromQuery(url),
      accountId: url.searchParams.get("accountId") ?? undefined,
      from: url.searchParams.get("from") ?? undefined,
      to: url.searchParams.get("to") ?? undefined,
      itemTypes: plannerItemTypesFromQuery(url),
      limit: optionalIntegerQuery(url, "limit"),
      includeDiagnostics: optionalBooleanQuery(url, "includeDiagnostics") ?? false
    });
    contractJson(
      response,
      200,
      await service.searchPlannerArtifacts(query),
      plannerArtifactSearchResultSchema.array(),
      "GET /planner/search",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "planner" && segments[1] === "ask") {
    const body = plannerAskInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      await service.askPlanner(body),
      plannerAskResponseSchema,
      "POST /planner/ask",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "planner" && segments[1] === "ask" && segments[2] === "stream") {
    const body = plannerAskInputSchema.parse(await readBody(request));
    streamPlannerAskResponse(request, response, service, body);
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "planner" && segments[1] === "calendar-actions") {
    const body = plannerCalendarActionInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      service.planPlannerCalendarAction(body),
      plannerCalendarActionResponseSchema,
      "POST /planner/calendar-actions",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "planner" && segments[1] === "calendar-actions" && segments[2] === "execute") {
    const body = plannerCalendarActionExecuteInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      await service.executePlannerCalendarAction(body),
      plannerCalendarActionResponseSchema,
      "POST /planner/calendar-actions/execute",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 4 && segments[0] === "planner" && segments[1] === "calendar-actions" && segments[2] === "drafts" && segments[3] === "send") {
    const body = plannerCalendarDraftSendInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      await service.sendPlannerCalendarProposalDraft(body),
      plannerCalendarDraftSendResponseSchema,
      "POST /planner/calendar-actions/drafts/send",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 4 && segments[0] === "planner" && segments[1] === "calendar-actions" && segments[2] === "drafts" && segments[3] === "delete") {
    const body = plannerCalendarDraftDeleteInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      await service.deletePlannerCalendarProposalDraft(body),
      plannerCalendarDraftDeleteResponseSchema,
      "POST /planner/calendar-actions/drafts/delete",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "planner" && segments[1] === "calendar-events" && segments[2] === "create") {
    const body = plannerCreateCalendarEventInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      await service.createPlannerCalendarEvent(body),
      plannerArtifactRecordSchema,
      "POST /planner/calendar-events/create",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "planner" && segments[1] === "artifacts") {
    const query = plannerArtifactListQuerySchema.parse({
      source: url.searchParams.get("source") ?? undefined,
      accountId: url.searchParams.get("accountId") ?? undefined,
      status: url.searchParams.get("status") ?? undefined,
      itemType: url.searchParams.get("itemType") ?? undefined,
      priority: url.searchParams.get("priority") ?? undefined,
      from: url.searchParams.get("from") ?? undefined,
      to: url.searchParams.get("to") ?? undefined,
      person: url.searchParams.get("person") ?? undefined,
      query: url.searchParams.get("query") ?? undefined,
      limit: optionalIntegerQuery(url, "limit"),
      offset: optionalIntegerQuery(url, "offset")
    });
    contractJson(
      response,
      200,
      service.listPlannerArtifacts(query),
      plannerArtifactRecordSchema.array(),
      "GET /planner/artifacts",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 3 && segments[0] === "planner" && segments[1] === "artifacts") {
    contractJson(
      response,
      200,
      service.getPlannerArtifact(decodeURIComponent(segments[2] ?? "")),
      plannerArtifactRecordSchema,
      "GET /planner/artifacts/:id",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "planner" && segments[1] === "time-off") {
    const query = plannerArtifactListQuerySchema.parse({
      source: "google-calendar",
      accountId: url.searchParams.get("accountId") ?? undefined,
      status: url.searchParams.get("status") ?? undefined,
      itemType: "vacation",
      priority: url.searchParams.get("priority") ?? undefined,
      from: url.searchParams.get("from") ?? undefined,
      to: url.searchParams.get("to") ?? undefined,
      person: url.searchParams.get("person") ?? undefined,
      query: url.searchParams.get("query") ?? undefined,
      limit: optionalIntegerQuery(url, "limit"),
      offset: optionalIntegerQuery(url, "offset")
    });
    contractJson(
      response,
      200,
      service.listPlannerTimeOff(query),
      plannerArtifactRecordSchema.array(),
      "GET /planner/time-off",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "planner" && segments[1] === "meetings") {
    const query = plannerArtifactListQuerySchema.parse({
      source: "google-calendar",
      accountId: url.searchParams.get("accountId") ?? undefined,
      status: url.searchParams.get("status") ?? undefined,
      itemType: "meeting",
      priority: url.searchParams.get("priority") ?? undefined,
      from: url.searchParams.get("from") ?? undefined,
      to: url.searchParams.get("to") ?? undefined,
      query: url.searchParams.get("query") ?? undefined,
      limit: optionalIntegerQuery(url, "limit"),
      offset: optionalIntegerQuery(url, "offset")
    });
    contractJson(
      response,
      200,
      service.listPlannerMeetings(query),
      plannerArtifactRecordSchema.array(),
      "GET /planner/meetings",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "planner" && segments[1] === "conflicts") {
    const query = plannerConflictQuerySchema.parse({
      accountId: url.searchParams.get("accountId") ?? undefined,
      from: url.searchParams.get("from") ?? undefined,
      to: url.searchParams.get("to") ?? undefined,
      includeAllowed: optionalBooleanQuery(url, "includeAllowed") ?? false,
      status: url.searchParams.get("status") ?? undefined,
      limit: optionalIntegerQuery(url, "limit"),
      offset: optionalIntegerQuery(url, "offset")
    });
    contractJson(
      response,
      200,
      service.listPlannerConflicts(query),
      plannerConflictSchema.array(),
      "GET /planner/conflicts",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 4 && segments[0] === "planner" && segments[1] === "conflicts" && segments[3] === "suppress") {
    const body = plannerSuppressConflictInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      service.suppressPlannerConflict(decodeURIComponent(segments[2] ?? ""), body),
      plannerConflictSuppressionSchema,
      "POST /planner/conflicts/:id/suppress",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 4 && segments[0] === "planner" && segments[1] === "conflicts" && segments[3] === "unsuppress") {
    contractJson(
      response,
      200,
      service.unsuppressPlannerConflict(decodeURIComponent(segments[2] ?? "")),
      plannerConflictUnsuppressionSchema,
      "POST /planner/conflicts/:id/unsuppress",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 5 && segments[0] === "planner" && segments[1] === "conflicts" && segments[2] === "by-artifact" && segments[4] === "suppress") {
    const body = plannerSuppressConflictsByArtifactInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      service.suppressPlannerConflictsByArtifact(decodeURIComponent(segments[3] ?? ""), body),
      plannerConflictSuppressionSchema.array(),
      "POST /planner/conflicts/by-artifact/:id/suppress",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 4 && segments[0] === "planner" && segments[1] === "artifacts" && segments[3] === "classify") {
    const body = plannerClassifyArtifactInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      service.classifyPlannerArtifact(decodeURIComponent(segments[2] ?? ""), body),
      plannerArtifactRecordSchema,
      "POST /planner/artifacts/:id/classify",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 4 && segments[0] === "planner" && segments[1] === "artifacts" && segments[3] === "rescrape") {
    contractJson(
      response,
      200,
      await service.rescrapePlannerArtifact(decodeURIComponent(segments[2] ?? "")),
      plannerArtifactRecordSchema,
      "POST /planner/artifacts/:id/rescrape",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "planner" && segments[1] === "tasks") {
    const query = plannerTaskListQuerySchema.parse({
      source: url.searchParams.get("source") ?? undefined,
      accountId: url.searchParams.get("accountId") ?? undefined,
      state: url.searchParams.get("state") ?? undefined,
      priority: url.searchParams.get("priority") ?? undefined,
      scheduledDate: nullableDateQuery(url, "scheduledDate"),
      dueDate: nullableDateQuery(url, "dueDate"),
      limit: optionalIntegerQuery(url, "limit"),
      offset: optionalIntegerQuery(url, "offset")
    });
    contractJson(
      response,
      200,
      service.listPlannerTasks(query),
      plannerTaskSchema.array(),
      "GET /planner/tasks",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "planner" && segments[1] === "tasks") {
    const body = plannerCreateManualTaskInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      service.createManualPlannerTask(body),
      plannerTaskSchema,
      "POST /planner/tasks",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "planner" && segments[1] === "tasks" && segments[2] === "reorder") {
    const body = plannerReorderTasksInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      service.reorderPlannerTasks(body),
      plannerTaskSchema.array(),
      "POST /planner/tasks/reorder",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 4 && segments[0] === "planner" && segments[1] === "tasks" && segments[2] === "_bulk" && segments[3] === "toggle") {
    const body = plannerBulkToggleTasksInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      service.bulkTogglePlannerTasks(body),
      plannerTaskSchema.array(),
      "POST /planner/tasks/_bulk/toggle",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 4 && segments[0] === "planner" && segments[1] === "tasks" && segments[2] === "_bulk" && segments[3] === "schedule") {
    const body = plannerBulkScheduleTasksInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      service.bulkSchedulePlannerTasks(body),
      plannerTaskSchema.array(),
      "POST /planner/tasks/_bulk/schedule",
      validateContracts
    );
    return true;
  }

  if ((method === "PATCH" || method === "PUT") && segments.length === 3 && segments[0] === "planner" && segments[1] === "tasks") {
    const body = plannerUpdateTaskInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      service.updatePlannerTask(decodeURIComponent(segments[2] ?? ""), body),
      plannerTaskSchema,
      `${method} /planner/tasks/:id`,
      validateContracts
    );
    return true;
  }

  if (method === "DELETE" && segments.length === 3 && segments[0] === "planner" && segments[1] === "tasks") {
    contractJson(
      response,
      200,
      service.archivePlannerTask(decodeURIComponent(segments[2] ?? "")),
      plannerTaskSchema,
      "DELETE /planner/tasks/:id",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 4 && segments[0] === "planner" && segments[1] === "tasks" && segments[3] === "toggle") {
    contractJson(
      response,
      200,
      service.togglePlannerTask(decodeURIComponent(segments[2] ?? "")),
      plannerTaskSchema,
      "POST /planner/tasks/:id/toggle",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 4 && segments[0] === "planner" && segments[1] === "tasks" && segments[3] === "schedule") {
    const body = plannerScheduleTaskInputSchema.parse(await readBody(request));
    contractJson(
      response,
      200,
      service.schedulePlannerTask(decodeURIComponent(segments[2] ?? ""), body),
      plannerTaskSchema,
      "POST /planner/tasks/:id/schedule",
      validateContracts
    );
    return true;
  }

  return false;
}

function streamPlannerAskResponse(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  service: ApiRouteContext["service"],
  body: z.infer<typeof plannerAskInputSchema>
): void {
  response.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive"
  });
  const send = (eventName: string, payload: unknown) => {
    if (response.destroyed || response.writableEnded) {
      return;
    }
    response.write(`event: ${eventName}\n`);
    response.write(`data: ${JSON.stringify(payload)}\n\n`);
  };
  const close = () => {
    if (!response.destroyed && !response.writableEnded) {
      response.end();
    }
  };

  request.on("close", close);
  send("start", {
    stream: "planner.ask",
    timestamp: new Date().toISOString()
  });
  service.askPlanner({
    ...body,
    stream: true
  }).then((result) => {
    send("answer", result);
    send("done", {
      retrievalCount: result.metadata.retrievalCount,
      generatedBy: result.metadata.generatedBy ?? "deterministic"
    });
    close();
  }).catch((error) => {
    send("error", {
      error: error instanceof Error ? error.message : String(error)
    });
    close();
  });
}

function optionalIntegerQuery(url: URL, key: string): number | undefined {
  const value = url.searchParams.get(key);
  return value === null ? undefined : Number(value);
}

function nullableDateQuery(url: URL, key: string): string | null | undefined {
  const value = url.searchParams.get(key);
  if (value === null) {
    return undefined;
  }
  return value === "null" || value === "" ? null : value;
}

function plannerSourcesFromQuery(url: URL): string[] {
  const repeated = url.searchParams.getAll("source");
  const sources = repeated.length > 0 ? repeated : url.searchParams.get("sources")?.split(",") ?? [];
  return sources.map((source) => source.trim()).filter(Boolean);
}

function plannerItemTypesFromQuery(url: URL): string[] {
  const repeated = url.searchParams.getAll("itemType");
  const values = repeated.length > 0 ? repeated : url.searchParams.get("itemTypes")?.split(",") ?? [];
  return values.map((value) => value.trim()).filter(Boolean);
}

function optionalBooleanQuery(url: URL, key: string): boolean | undefined {
  const value = url.searchParams.get(key);
  if (value === null) {
    return undefined;
  }
  return value === "true" || value === "1";
}
