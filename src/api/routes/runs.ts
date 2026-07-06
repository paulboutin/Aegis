import path from "node:path";

import {
  addTaskGuidanceInputSchema,
  artifactIndexSnapshotSchema,
  createCoordinatorRunInputSchema,
  createResearchAssetInputSchema,
  createRunInputSchema,
  researchAssetSchema,
  researchNoteSchema,
  runWorkspaceSnapshotSchema,
  saveResearchNoteInputSchema,
  taskSessionDetailsSchema
} from "../../shared/contracts";
import { CreateCoordinatorRunInput } from "../../shared/types";
import { contractJson, json, readBody } from "../server-helpers";
import { ApiRouteContext } from "./types";

export async function handleRunRoutes(context: ApiRouteContext): Promise<boolean> {
  const { method, notifyRunQueueChanged, request, response, segments, service, url, validateContracts } = context;

  if (method === "GET" && segments.length === 1 && segments[0] === "runs") {
    json(response, 200, service.listRuns());
    return true;
  }

  if (method === "GET" && segments.length === 1 && segments[0] === "history") {
    json(response, 200, service.listHistory());
    return true;
  }

  if (method === "GET" && segments.length === 1 && segments[0] === "tools") {
    json(response, 200, service.listTools());
    return true;
  }

  if (method === "POST" && segments.length === 1 && segments[0] === "runs") {
    const body = createRunInputSchema.parse(await readBody(request));
    archiveCompletedRuns(service);
    const created = await service.createQueuedRun(body);
    notifyRunQueueChanged?.();
    json(response, 201, created);
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "coordinator" && segments[1] === "runs") {
    const body = createCoordinatorRunInputSchema.parse(await readBody(request));
    archiveCompletedRuns(service);
    const created = await service.createQueuedCoordinatorRun(body);
    linkDirectCoordinatorRunToProjectSession(service, body, created);
    notifyRunQueueChanged?.();
    json(response, 201, created);
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "runs" && segments[1] === "archive") {
    const runs = service.listRuns();
    archiveCompletedRuns(service, runs);
    json(response, 200, { archived: runs.length });
    return true;
  }

  if (segments.length === 3 && segments[0] === "runs" && segments[2] === "delete" && method === "POST") {
    service.deleteRun(segments[1]);
    json(response, 200, { deleted: segments[1] });
    return true;
  }

  if (segments.length === 3 && segments[0] === "runs" && segments[2] === "retry" && method === "POST") {
    const source = service.getRun(segments[1]).run;
    const body = await readBody(request);
    const retryGoal = body && typeof body === "object" && !Array.isArray(body)
      ? typeof (body as { goal?: unknown }).goal === "string" && (body as { goal: string }).goal.trim().length > 0
        ? (body as { goal: string }).goal.trim()
        : typeof (body as { correctedRequest?: unknown }).correctedRequest === "string" && (body as { correctedRequest: string }).correctedRequest.trim().length > 0
          ? (body as { correctedRequest: string }).correctedRequest.trim()
          : source.goal
      : source.goal;
    const created = await service.createQueuedRun({
      workflowTemplateId: source.workflowTemplateId,
      worker: {
        provider: source.workerProvider,
        model: source.workerModel
      },
      goal: retryGoal,
      repoPath: source.repoPath,
      verifier: {
        command: source.verifierCommand
      },
      requestExternalWrite: source.requestExternalWrite
    });
    notifyRunQueueChanged?.();
    const sourceConversationId = body && typeof body === "object" && !Array.isArray(body) && typeof (body as { conversationId?: unknown }).conversationId === "string"
      ? (body as { conversationId: string }).conversationId.trim()
      : "";
    const replaceEventId = body && typeof body === "object" && !Array.isArray(body) && typeof (body as { replaceConversationRunLinkEventId?: unknown }).replaceConversationRunLinkEventId === "string"
      ? (body as { replaceConversationRunLinkEventId: string }).replaceConversationRunLinkEventId.trim()
      : "";
    if (sourceConversationId && replaceEventId && created.run.id) {
      service.replaceConversationRunLinkRun(sourceConversationId, replaceEventId, source.id, created.run.id);
    }
    json(response, 201, created);
    return true;
  }

  if (segments.length === 2 && segments[0] === "runs" && method === "GET") {
    json(response, 200, service.getRun(segments[1]));
    return true;
  }

  if (segments.length === 3 && segments[0] === "runs" && segments[2] === "delegation-plan" && method === "GET") {
    json(response, 200, service.getDelegationPlan(segments[1]));
    return true;
  }

  if (segments.length === 3 && segments[0] === "runs" && segments[2] === "workspace" && method === "GET") {
    contractJson(
      response,
      200,
      await service.getRunWorkspace(segments[1]),
      runWorkspaceSnapshotSchema,
      "GET /runs/:id/workspace",
      validateContracts
    );
    return true;
  }

  if (segments.length === 3 && segments[0] === "runs" && segments[2] === "artifact-index" && method === "GET") {
    contractJson(
      response,
      200,
      await service.getArtifactIndex(segments[1]),
      artifactIndexSnapshotSchema,
      "GET /runs/:id/artifact-index",
      validateContracts
    );
    return true;
  }

  if (segments.length === 3 && segments[0] === "runs" && segments[2] === "task-sessions" && method === "GET") {
    json(response, 200, service.listTaskSessions(segments[1]));
    return true;
  }

  if (segments.length === 3 && segments[0] === "runs" && segments[2] === "coordinator-report" && method === "POST") {
    json(response, 200, await service.createCoordinatorReport(segments[1]));
    return true;
  }

  if (segments.length === 3 && segments[0] === "runs" && segments[2] === "research-notes" && method === "POST") {
    const body = saveResearchNoteInputSchema.parse(await readBody(request));
    contractJson(
      response,
      201,
      await service.saveResearchNote(segments[1], body),
      researchNoteSchema,
      "POST /runs/:id/research-notes",
      validateContracts
    );
    return true;
  }

  if (segments.length === 3 && segments[0] === "runs" && segments[2] === "research-assets" && method === "POST") {
    const body = createResearchAssetInputSchema.parse(await readBody(request));
    contractJson(
      response,
      201,
      await service.createResearchAsset(segments[1], body),
      researchAssetSchema,
      "POST /runs/:id/research-assets",
      validateContracts
    );
    return true;
  }

  if (segments.length === 2 && segments[0] === "task-sessions" && method === "GET") {
    contractJson(
      response,
      200,
      service.getTaskSession(segments[1]),
      taskSessionDetailsSchema,
      "GET /task-sessions/:id",
      validateContracts
    );
    return true;
  }

  if (segments.length === 3 && segments[0] === "task-sessions" && segments[2] === "guidance" && method === "POST") {
    const body = addTaskGuidanceInputSchema.parse(await readBody(request));
    contractJson(
      response,
      201,
      service.addTaskGuidance(segments[1], body),
      taskSessionDetailsSchema,
      "POST /task-sessions/:id/guidance",
      validateContracts
    );
    return true;
  }

  if (segments.length === 3 && segments[0] === "task-sessions" && segments[2] === "stop" && method === "POST") {
    contractJson(
      response,
      200,
      await service.stopTaskSession(segments[1]),
      taskSessionDetailsSchema,
      "POST /task-sessions/:id/stop",
      validateContracts
    );
    return true;
  }

  if (segments.length === 3 && segments[0] === "runs" && segments[2] === "pause" && method === "POST") {
    json(response, 200, await service.pauseRun(segments[1]));
    return true;
  }

  if (segments.length === 3 && segments[0] === "runs" && segments[2] === "resume" && method === "POST") {
    json(response, 200, await service.resumeRun(segments[1]));
    return true;
  }

  if (segments.length === 3 && segments[0] === "runs" && segments[2] === "cancel" && method === "POST") {
    json(response, 200, await service.cancelRun(segments[1]));
    return true;
  }

  if (segments.length === 5 && segments[0] === "runs" && segments[2] === "task-cards" && method === "POST") {
    const action = segments[4];
    if (action !== "retry" && action !== "escalate" && action !== "block") {
      json(response, 400, { error: `Unsupported task card action: ${action}` });
      return true;
    }
    const body = await readBody(request);
    const reason = body && typeof body === "object" && !Array.isArray(body) && typeof (body as { reason?: unknown }).reason === "string"
      ? (body as { reason: string }).reason
      : undefined;
    json(
      response,
      200,
      await service.controlRunTaskCard(segments[1], decodeURIComponent(segments[3]), {
        action,
        reason
      })
    );
    return true;
  }

  if (segments.length === 3 && segments[0] === "runs" && segments[2] === "artifacts" && method === "GET") {
    json(response, 200, await service.listArtifacts(segments[1]));
    return true;
  }

  if (segments.length === 3 && segments[0] === "runs" && segments[2] === "artifact" && method === "GET") {
    const artifactPath = url.searchParams.get("path");

    if (!artifactPath) {
      json(response, 400, {
        error: "Missing artifact path."
      });
      return true;
    }

    json(response, 200, await service.readArtifact(segments[1], artifactPath));
    return true;
  }

  if (segments.length === 3 && segments[0] === "runs" && segments[2] === "artifact-file" && method === "GET") {
    const artifactPath = url.searchParams.get("path");

    if (!artifactPath) {
      json(response, 400, {
        error: "Missing artifact path."
      });
      return true;
    }

    const file = await service.readArtifactFile(segments[1], artifactPath);
    const disposition = url.searchParams.get("disposition") === "inline" ? "inline" : "attachment";
    response.statusCode = 200;
    response.setHeader("content-type", file.mimeType);
    response.setHeader("cache-control", "no-store");
    response.setHeader("content-disposition", `${disposition}; filename="${file.filename.replace(/"/g, "")}"`);
    response.end(file.content);
    return true;
  }

  return false;
}

function archiveCompletedRuns(service: ApiRouteContext["service"], runs = service.listRuns()): void {
  for (const run of runs) {
    if (run.status === "completed" || run.status === "failed" || run.status === "canceled") {
      service.archiveRun(run.id);
    }
  }
}

function linkDirectCoordinatorRunToProjectSession(
  service: ApiRouteContext["service"],
  input: CreateCoordinatorRunInput,
  details: Awaited<ReturnType<ApiRouteContext["service"]["createQueuedCoordinatorRun"]>>
): void {
  const runId = details.run.id;
  const projectPath = details.run.repoPath ?? input.repoPath;
  if (!runId || !projectPath) {
    return;
  }

  const existingSession = service.listConversationSessions().find(
    (session) => session.status === "active" && session.activeRunId === runId && session.projectPath === projectPath
  );
  if (existingSession) {
    return;
  }

  const workflowTemplateId = input.workflowTemplateId ?? details.run.workflowTemplateId;
  const conversation = service.createConversationSession({
    title: directCoordinatorRunConversationTitle(input.request, workflowTemplateId),
    origin: "api",
    projectPath,
    projectName: projectNameFromRequest(input.request) ?? path.basename(projectPath),
    projectKind: "standard",
    activeRunId: runId,
    createInitialEvent: true
  });

  service.appendConversationEvent(conversation.session.id, {
    source: "coordinator",
    type: "run-link",
    content: `Queued ${workflowTemplateId ?? "coordinator"} run.`,
    runId,
    metadata: {
      action: "direct-coordinator-run",
      workflowTemplateId
    }
  });
}

function directCoordinatorRunConversationTitle(request: string, workflowTemplateId?: string): string {
  const requestLine = request
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !/^project\s*:/i.test(line));
  const source = requestLine ?? workflowTemplateId ?? "Coordinator run";
  const cleaned = source.replace(/^task\s*:/i, "").trim() || source;
  return truncateConversationTitle(cleaned);
}

function projectNameFromRequest(request: string): string | undefined {
  const projectLine = request
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => /^project\s*:/i.test(line));
  const projectName = projectLine?.replace(/^project\s*:/i, "").trim();
  return projectName || undefined;
}

function truncateConversationTitle(title: string): string {
  const normalized = title.replace(/\s+/g, " ").trim();
  if (normalized.length <= 80) {
    return normalized;
  }
  return `${normalized.slice(0, 77).trimEnd()}...`;
}
