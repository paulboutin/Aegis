import {
  approvalQueueSnapshotSchema,
  auditViewSnapshotSchema,
  notificationInboxSnapshotSchema,
  runReplayPacketSchema
} from "../../shared/contracts";
import { contractJson, extractApprovalDecisionInput, json, readBody } from "../server-helpers";
import { ApiRouteContext } from "./types";

export async function handleApprovalNotificationAuditRoutes(context: ApiRouteContext): Promise<boolean> {
  const { method, notifyRunQueueChanged, request, response, segments, service, validateContracts } = context;

  if (method === "GET" && segments.length === 1 && segments[0] === "notifications") {
    contractJson(
      response,
      200,
      service.getNotificationInbox(),
      notificationInboxSnapshotSchema,
      "GET /notifications",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "notifications" && segments[2] === "read") {
    contractJson(
      response,
      200,
      service.markNotificationRead(decodeURIComponent(segments[1])),
      notificationInboxSnapshotSchema,
      "POST /notifications/:id/read",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "notifications" && segments[2] === "unread") {
    contractJson(
      response,
      200,
      service.markNotificationUnread(decodeURIComponent(segments[1])),
      notificationInboxSnapshotSchema,
      "POST /notifications/:id/unread",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "notifications" && segments[2] === "dismiss") {
    contractJson(
      response,
      200,
      service.dismissNotification(decodeURIComponent(segments[1])),
      notificationInboxSnapshotSchema,
      "POST /notifications/:id/dismiss",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "notifications" && segments[2] === "archive") {
    contractJson(
      response,
      200,
      service.archiveNotification(decodeURIComponent(segments[1])),
      notificationInboxSnapshotSchema,
      "POST /notifications/:id/archive",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "notifications" && segments[2] === "delete") {
    contractJson(
      response,
      200,
      service.deleteNotification(decodeURIComponent(segments[1])),
      notificationInboxSnapshotSchema,
      "POST /notifications/:id/delete",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "notifications" && segments[1] === "read-all") {
    contractJson(
      response,
      200,
      service.markAllNotificationsRead(),
      notificationInboxSnapshotSchema,
      "POST /notifications/read-all",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "approvals" && segments[1] === "queue") {
    contractJson(
      response,
      200,
      await service.getApprovalQueue(),
      approvalQueueSnapshotSchema,
      "GET /approvals/queue",
      validateContracts
    );
    return true;
  }

  if (segments.length === 3 && segments[0] === "runs" && segments[2] === "timeline" && method === "GET") {
    json(response, 200, service.getTimeline(segments[1]));
    return true;
  }

  if (segments.length === 3 && segments[0] === "runs" && segments[2] === "audit" && method === "GET") {
    json(response, 200, await service.exportRunAudit(segments[1]));
    return true;
  }

  if (segments.length === 3 && segments[0] === "runs" && segments[2] === "audit-view" && method === "GET") {
    contractJson(
      response,
      200,
      await service.getAuditView(segments[1]),
      auditViewSnapshotSchema,
      "GET /runs/:id/audit-view",
      validateContracts
    );
    return true;
  }

  if (segments.length === 3 && segments[0] === "runs" && segments[2] === "replay-packet" && method === "GET") {
    contractJson(
      response,
      200,
      await service.createRunReplayPacket(segments[1]),
      runReplayPacketSchema,
      "GET /runs/:id/replay-packet",
      validateContracts
    );
    return true;
  }

  if (segments.length === 3 && segments[0] === "approvals" && segments[2] === "approve" && method === "POST") {
    const body = await readBody(request);
    const result = await service.approveCheckpoint(segments[1], extractApprovalDecisionInput(body));
    notifyRunQueueChanged?.();
    json(response, 200, result);
    return true;
  }

  if (segments.length === 3 && segments[0] === "approvals" && segments[2] === "reject" && method === "POST") {
    const body = await readBody(request);
    const result = await service.rejectCheckpoint(segments[1], extractApprovalDecisionInput(body));
    notifyRunQueueChanged?.();
    json(response, 200, result);
    return true;
  }

  return false;
}
