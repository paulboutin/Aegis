import { json, readBody } from "../server-helpers";
import { ApiRouteContext } from "./types";

export async function handleDashboardRoutes(context: ApiRouteContext): Promise<boolean> {
  const { method, request, response, segments, service } = context;

  if (method === "POST" && segments.length === 3 && segments[0] === "dashboard" && segments[1] === "calendar" && segments[2] === "events") {
    const body = await readBody(request);
    json(
      response,
      200,
      await service.listDashboardCalendarEvents(
        typeof body === "object" && body !== null && !Array.isArray(body) ? body : {}
      )
    );
    return true;
  }

  return false;
}
