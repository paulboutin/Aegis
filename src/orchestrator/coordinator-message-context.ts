import { createHash } from "node:crypto";
import path from "node:path";

import { HarnessDatabase } from "../db/database";
import type {
  ConversationDetails,
  CoordinatorMessageContext,
  MemoryRecord,
  ProjectContextDocument,
  RunSummary
} from "../shared/types";
import { buildCommandCenterBlockers } from "./command-center";

export interface AssembleCoordinatorMessageContextOptions {
  database: HarnessDatabase;
  conversation: ConversationDetails;
  requestedRepoPath?: string;
  getRunSummary: (runId: string) => RunSummary;
}

export function assembleCoordinatorMessageContext(options: AssembleCoordinatorMessageContextOptions): CoordinatorMessageContext {
  const { database, conversation } = options;
  const conversationId = conversation.session.id;
  const recentEvents = conversation.events.slice(-8);
  const projectPath = options.requestedRepoPath ?? conversation.session.projectPath;
  const resolvedProjectPath = projectPath ? path.resolve(projectPath) : undefined;
  const memoryById = new Map<string, MemoryRecord>();
  const addMemory = (records: MemoryRecord[]): void => {
    for (const record of records) {
      if (record.status === "active") {
        memoryById.set(record.id, record);
      }
    }
  };
  addMemory(database.listMemoryRecords({ conversationId, status: "active" }));
  addMemory(database.listMemoryRecords({ scope: "project", status: "active" })
    .filter((record) => memoryRecordAppliesToProject(record, resolvedProjectPath))
    .slice(0, 6));
  addMemory(database.listMemoryRecords({ scope: "global", status: "active" }).slice(0, 4));
  const latestUserText = [...recentEvents].reverse().find((event) => event.source === "user" || event.source === "audio")?.content;
  if (latestUserText) {
    addMemory(database.listMemoryRecords({ query: latestUserText, status: "active" }).slice(0, 6));
  }

  const projectContextById = new Map<string, ProjectContextDocument>();
  if (resolvedProjectPath) {
    for (const document of database.listProjectContextDocuments({
      projectId: projectContextProjectId(resolvedProjectPath),
      projectPath: resolvedProjectPath,
      status: "active",
      limit: 40
    })) {
      if (document.includeMode === "pinned") {
        projectContextById.set(document.id, document);
      }
    }
    if (latestUserText) {
      for (const document of database.listProjectContextDocuments({
        projectId: projectContextProjectId(resolvedProjectPath),
        projectPath: resolvedProjectPath,
        status: "active",
        query: latestUserText,
        limit: 8
      })) {
        if (document.includeMode !== "manual") {
          projectContextById.set(document.id, document);
        }
      }
    }
  }

  const activeRun = conversation.session.activeRunId ? database.getRun(conversation.session.activeRunId) : undefined;
  const blockers = activeRun
    ? buildCommandCenterBlockers(
        activeRun,
        options.getRunSummary(activeRun.id),
        database
      ).map((blocker) => `${blocker.kind}: ${blocker.detail}`)
    : [];

  return {
    conversationId,
    projectKind: conversation.session.projectKind,
    conversationEvents: conversation.events,
    recentEvents,
    relevantMemory: Array.from(memoryById.values()).slice(0, 10),
    projectContextDocuments: Array.from(projectContextById.values()).slice(0, 12),
    requestedRepoPath: resolvedProjectPath,
    activeRun,
    blockers
  };
}

export function summarizeCoordinatorMessageContext(context: CoordinatorMessageContext): Record<string, unknown> {
  return {
    conversationId: context.conversationId,
    projectKind: context.projectKind,
    requestedRepoPath: context.requestedRepoPath,
    recentEventIds: context.recentEvents.map((event) => event.id),
    memoryIds: context.relevantMemory.map((record) => record.id),
    projectContextDocumentIds: context.projectContextDocuments.map((document) => document.id),
    projectContextDocuments: context.projectContextDocuments.map((document) => ({
      id: document.id,
      title: document.title,
      documentType: document.documentType,
      includeMode: document.includeMode,
      source: document.source,
      tags: document.tags
    })),
    activeRunId: context.activeRun?.id,
    blockers: context.blockers
  };
}

export function projectContextProjectId(projectPath: string): string {
  return `proj_${createHash("sha256").update(path.resolve(projectPath)).digest("hex").slice(0, 16)}`;
}

function memoryRecordAppliesToProject(record: MemoryRecord, projectPath: string | undefined): boolean {
  if (record.scope !== "project" || !projectPath) {
    return true;
  }
  const metadataPath = typeof record.metadata.projectPath === "string" ? record.metadata.projectPath : undefined;
  const metadataProjectPaths = Array.isArray(record.metadata.projectPaths)
    ? record.metadata.projectPaths.filter((item): item is string => typeof item === "string")
    : [];
  if (!metadataPath && metadataProjectPaths.length === 0) {
    return true;
  }
  const resolved = path.resolve(projectPath);
  return [metadataPath, ...metadataProjectPaths]
    .filter((candidate): candidate is string => typeof candidate === "string" && candidate.length > 0)
    .some((candidate) => path.resolve(candidate) === resolved);
}
