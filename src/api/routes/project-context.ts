import {
  createProjectContextDocumentInputSchema,
  projectContextDocumentSchema,
  projectContextDocumentWithContentSchema,
  projectContextListQuerySchema,
  updateProjectContextDocumentInputSchema
} from "../../shared/contracts";
import {
  PROJECT_CONTEXT_DOCUMENT_TYPES,
  PROJECT_CONTEXT_INCLUDE_MODES,
  ProjectContextDocument,
  ProjectKind
} from "../../shared/types";
import {
  ATTACHMENT_MAX_JSON_BODY_BYTES,
  ATTACHMENT_MAX_MULTIPART_BODY_BYTES,
  contractJson,
  parseMultipartFormData,
  readBody,
  readRawBody
} from "../server-helpers";
import { ApiRouteContext } from "./types";

export async function handleProjectContextRoutes(context: ApiRouteContext): Promise<boolean> {
  const { method, request, response, segments, service, url, validateContracts } = context;

  if (method === "GET" && segments.length === 2 && segments[0] === "projects" && segments[1] === "context") {
    const query = projectContextListQuerySchema.parse({
      projectPath: url.searchParams.get("projectPath") ?? "",
      status: url.searchParams.get("status") || undefined,
      documentType: url.searchParams.get("documentType") || undefined,
      includeArchived: url.searchParams.get("includeArchived") === "true",
      query: url.searchParams.get("query") || undefined,
      limit: url.searchParams.get("limit") ? Number(url.searchParams.get("limit")) : undefined
    });
    const result = query.query
      ? await service.searchProjectContextDocuments({
          projectPath: query.projectPath,
          query: query.query,
          status: query.status,
          documentType: query.documentType,
          limit: query.limit
        })
      : service.listProjectContextDocuments(query);
    contractJson(
      response,
      200,
      result,
      query.query ? projectContextDocumentWithContentSchema.array() : projectContextDocumentSchema.array(),
      "GET /projects/context",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "projects" && segments[1] === "context") {
    const body = createProjectContextDocumentInputSchema.parse(await readBody(request, ATTACHMENT_MAX_JSON_BODY_BYTES));
    contractJson(
      response,
      201,
      await service.createProjectContextDocument(body),
      projectContextDocumentSchema,
      "POST /projects/context",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "projects" && segments[1] === "context" && segments[2] === "upload") {
    const contentType = Array.isArray(request.headers["content-type"])
      ? request.headers["content-type"][0]
      : request.headers["content-type"] ?? "";
    if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
      throw new Error("Project context upload requires multipart/form-data.");
    }
    const parts = parseMultipartFormData(
      await readRawBody(request, ATTACHMENT_MAX_MULTIPART_BODY_BYTES, "Project context upload request body"),
      request.headers["content-type"]
    );
    const field = (name: string): string | undefined => {
      const part = parts.find((item) => item.fieldName === name && !item.filename);
      return part ? part.bytes.toString("utf8").trim() : undefined;
    };
    const documentType = field("documentType");
    const includeMode = field("includeMode");
    const projectKind = field("projectKind");
    const result = await service.createProjectContextUploadDocuments({
      projectPath: field("projectPath") ?? "",
      projectName: field("projectName") || undefined,
      projectKind: projectKind === "standard" || projectKind === "research-corpus" ? projectKind as ProjectKind : undefined,
      title: field("title") || undefined,
      documentType: PROJECT_CONTEXT_DOCUMENT_TYPES.includes(documentType as ProjectContextDocument["documentType"])
        ? documentType as ProjectContextDocument["documentType"]
        : undefined,
      includeMode: PROJECT_CONTEXT_INCLUDE_MODES.includes(includeMode as ProjectContextDocument["includeMode"])
        ? includeMode as ProjectContextDocument["includeMode"]
        : undefined,
      conversationId: field("conversationId") || undefined,
      files: parts
        .filter((part) => part.filename)
        .map((part) => ({
          name: part.filename ?? part.fieldName,
          mimeType: part.mimeType,
          bytes: part.bytes
        }))
    });
    contractJson(
      response,
      201,
      result,
      projectContextDocumentSchema.array(),
      "POST /projects/context/upload",
      validateContracts
    );
    return true;
  }

  if (segments.length === 3 && segments[0] === "projects" && segments[1] === "context" && method === "GET") {
    contractJson(
      response,
      200,
      await service.readProjectContextDocument(decodeURIComponent(segments[2])),
      projectContextDocumentWithContentSchema,
      "GET /projects/context/:id",
      validateContracts
    );
    return true;
  }

  if (segments.length === 4 && segments[0] === "projects" && segments[1] === "context" && segments[3] === "original" && method === "GET") {
    const file = await service.readProjectContextOriginalFile(decodeURIComponent(segments[2]));
    const disposition = url.searchParams.get("disposition") === "inline" ? "inline" : "attachment";
    response.statusCode = 200;
    response.setHeader("content-type", file.mimeType);
    response.setHeader("cache-control", "no-store");
    response.setHeader("content-disposition", `${disposition}; filename="${file.filename.replace(/"/g, "")}"`);
    response.end(file.content);
    return true;
  }

  if (segments.length === 3 && segments[0] === "projects" && segments[1] === "context" && method === "PATCH") {
    const body = updateProjectContextDocumentInputSchema.parse(await readBody(request, ATTACHMENT_MAX_JSON_BODY_BYTES));
    contractJson(
      response,
      200,
      await service.updateProjectContextDocument(decodeURIComponent(segments[2]), body),
      projectContextDocumentSchema,
      "PATCH /projects/context/:id",
      validateContracts
    );
    return true;
  }

  if (segments.length === 4 && segments[0] === "projects" && segments[1] === "context" && segments[3] === "archive" && method === "POST") {
    contractJson(
      response,
      200,
      await service.archiveProjectContextDocument(decodeURIComponent(segments[2])),
      projectContextDocumentSchema,
      "POST /projects/context/:id/archive",
      validateContracts
    );
    return true;
  }

  return false;
}
