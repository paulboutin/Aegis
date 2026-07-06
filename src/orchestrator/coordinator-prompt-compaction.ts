import type {
  CoordinatorMessageContext,
  CoordinatorToolResult,
  RunRecord
} from "../shared/types";

export type CoordinatorPromptValueCompactor = (value: unknown, depth?: number, keyHint?: string) => unknown;

export function compactCoordinatorContextForPrompt(
  context: CoordinatorMessageContext,
  compactPromptValue: CoordinatorPromptValueCompactor
): Record<string, unknown> {
  return {
    conversationId: context.conversationId,
    projectKind: context.projectKind,
    requestedRepoPath: context.requestedRepoPath,
    activeRun: context.activeRun
      ? {
          id: context.activeRun.id,
          workflowTemplateId: context.activeRun.workflowTemplateId,
          status: context.activeRun.status,
          currentStage: context.activeRun.currentStage,
          goal: context.activeRun.goal,
          updatedAt: context.activeRun.updatedAt
        }
      : undefined,
    blockers: context.blockers,
    conversationEvents: context.conversationEvents.map((event) => ({
      id: event.id,
      source: event.source,
      type: event.type,
      content: truncateForSummary(event.content, 500),
      researchContext: compactResearchContextForPrompt(event.metadata.researchContext, compactPromptValue),
      runId: event.runId,
      taskSessionId: event.taskSessionId,
      createdAt: event.createdAt
    })),
    recentEvents: context.recentEvents.map((event) => ({
      id: event.id,
      source: event.source,
      type: event.type,
      content: truncateForSummary(event.content, 500),
      researchContext: compactResearchContextForPrompt(event.metadata.researchContext, compactPromptValue),
      runId: event.runId,
      taskSessionId: event.taskSessionId,
      createdAt: event.createdAt
    })),
    relevantMemory: context.relevantMemory.map((record) => ({
      id: record.id,
      type: record.type,
      content: truncateForSummary(record.content, 700),
      confidence: record.confidence
    })),
    projectContextDocuments: context.projectContextDocuments.map((document) => ({
      id: document.id,
      title: document.title,
      summary: document.summary,
      documentType: document.documentType,
      includeMode: document.includeMode,
      source: document.source,
      tags: document.tags,
      updatedAt: document.updatedAt
    }))
  };
}

function compactResearchContextForPrompt(value: unknown, compactPromptValue: CoordinatorPromptValueCompactor): unknown {
  if (!isRecord(value)) {
    return undefined;
  }
  const sources = Array.isArray(value.sources)
    ? value.sources.slice(0, 12).map((source) => compactPromptValue(source, 0, "researchSources"))
    : undefined;
  return {
    sourceAction: stringFromUnknown(value.sourceAction),
    userRequest: stringFromUnknown(value.userRequest),
    selectedSourceCount: typeof value.selectedSourceCount === "number" ? value.selectedSourceCount : undefined,
    queuedSourceCount: typeof value.queuedSourceCount === "number" ? value.queuedSourceCount : undefined,
    processedArtifactCount: typeof value.processedArtifactCount === "number" ? value.processedArtifactCount : undefined,
    sources
  };
}

export function compactCoordinatorToolResultsForPrompt(results: CoordinatorToolResult[]): Array<Record<string, unknown>> {
  return results.map((result) => ({
    id: result.id,
    callId: result.callId,
    name: result.name,
    status: result.status,
    summary: result.summary,
    error: result.error,
    content: compactCoordinatorToolResultContent(result.name, result.content)
  }));
}

function compactCoordinatorToolResultContent(toolName: string, content: unknown): unknown {
  if (toolName === "conversation.get" && typeof content === "object" && content !== null) {
    const conversation = content as {
      session?: { id?: string; title?: string; projectPath?: string; projectName?: string; projectKind?: string; activeRunId?: string };
      events?: Array<{ id?: string; source?: string; type?: string; content?: string; runId?: string; taskSessionId?: string; createdAt?: string }>;
    };
    return {
      session: conversation.session
        ? {
            id: conversation.session.id,
            title: conversation.session.title,
            projectPath: conversation.session.projectPath,
            projectName: conversation.session.projectName,
            projectKind: conversation.session.projectKind,
            activeRunId: conversation.session.activeRunId
          }
        : undefined,
      eventCount: Array.isArray(conversation.events) ? conversation.events.length : 0,
      recentEvents: (conversation.events ?? []).slice(-12).map((event) => ({
        id: event.id,
        source: event.source,
        type: event.type,
        content: truncateForSummary(event.content ?? "", 400),
        runId: event.runId,
        taskSessionId: event.taskSessionId,
        createdAt: event.createdAt
      }))
    };
  }

  if (toolName === "runs.getWorkspace" && typeof content === "object" && content !== null) {
    const workspace = content as {
      run?: RunRecord;
      summary?: unknown;
      jobs?: unknown[];
      tasks?: unknown[];
      taskSessions?: Array<{ id?: string; role?: string; status?: string; summary?: string; updatedAt?: string }>;
      approvals?: Array<{ id?: string; status?: string; actionType?: string; createdAt?: string; updatedAt?: string }>;
      evaluations?: unknown[];
      artifactIndex?: { artifacts?: Array<{ path?: string; type?: string; bytes?: number; updatedAt?: string }> };
      coordinatorReports?: unknown[];
    };
    return {
      run: workspace.run
        ? {
            id: workspace.run.id,
            workflowTemplateId: workspace.run.workflowTemplateId,
            status: workspace.run.status,
            currentStage: workspace.run.currentStage,
            goal: truncateForSummary(workspace.run.goal, 1200),
            repairCount: workspace.run.repairCount,
            requestExternalWrite: workspace.run.requestExternalWrite,
            updatedAt: workspace.run.updatedAt
          }
        : undefined,
      summary: workspace.summary,
      jobCount: Array.isArray(workspace.jobs) ? workspace.jobs.length : 0,
      tasks: Array.isArray(workspace.tasks) ? workspace.tasks.slice(0, 12) : [],
      taskSessions: (workspace.taskSessions ?? []).slice(-12).map((session) => ({
        id: session.id,
        role: session.role,
        status: session.status,
        summary: truncateForSummary(session.summary ?? "", 700),
        updatedAt: session.updatedAt
      })),
      approvals: (workspace.approvals ?? []).map((approval) => ({
        id: approval.id,
        status: approval.status,
        actionType: approval.actionType,
        createdAt: approval.createdAt,
        updatedAt: approval.updatedAt
      })),
      evaluationCount: Array.isArray(workspace.evaluations) ? workspace.evaluations.length : 0,
      artifacts: compactCoordinatorArtifactEntries(workspace.artifactIndex?.artifacts ?? []),
      artifactCount: workspace.artifactIndex?.artifacts?.length ?? 0,
      coordinatorReportCount: Array.isArray(workspace.coordinatorReports) ? workspace.coordinatorReports.length : 0
    };
  }

  if (toolName === "workspace.inspectProject" && typeof content === "object" && content !== null) {
    const project = content as {
      repoPath?: string;
      name?: string;
      packageJson?: Record<string, unknown>;
      readme?: { path?: string; content?: string; truncated?: boolean };
      directories?: string[];
      files?: string[];
      fileCount?: number;
      truncated?: boolean;
      gitStatus?: unknown;
    };
    return {
      repoPath: project.repoPath,
      name: project.name,
      packageJson: compactCoordinatorPackageJson(project.packageJson),
      readme: project.readme
        ? {
            path: project.readme.path,
            content: truncateForSummary(project.readme.content ?? "", 1600),
            truncated: Boolean(project.readme.truncated) || (project.readme.content ?? "").length > 1600
          }
        : undefined,
      directories: (project.directories ?? []).slice(0, 30),
      files: (project.files ?? []).slice(0, 50),
      omittedFileCount: Math.max(0, (project.files?.length ?? 0) - 50),
      fileCount: project.fileCount,
      truncated: project.truncated,
      gitStatus: compactCoordinatorGenericContent(project.gitStatus, 3000)
    };
  }

  if (toolName === "workspace.listFiles" && typeof content === "object" && content !== null) {
    const listing = content as { repoPath?: string; directory?: string; files?: string[]; totalCount?: number; truncated?: boolean };
    return {
      repoPath: listing.repoPath,
      directory: listing.directory,
      files: (listing.files ?? []).slice(0, 80),
      omittedFileCount: Math.max(0, (listing.files?.length ?? 0) - 80),
      totalCount: listing.totalCount,
      truncated: listing.truncated
    };
  }

  if (toolName === "workspace.readFile" && typeof content === "object" && content !== null) {
    const file = content as { repoPath?: string; path?: string; bytesRead?: number; truncated?: boolean; content?: string };
    return {
      repoPath: file.repoPath,
      path: file.path,
      bytesRead: file.bytesRead,
      truncated: Boolean(file.truncated) || (file.content ?? "").length > 5000,
      content: truncateForSummary(file.content ?? "", 5000)
    };
  }

  return compactCoordinatorGenericContent(content, 10000);
}

function compactCoordinatorPackageJson(packageJson: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (!packageJson) {
    return undefined;
  }
  const scripts = typeof packageJson.scripts === "object" && packageJson.scripts !== null
    ? Object.fromEntries(Object.entries(packageJson.scripts as Record<string, unknown>).slice(0, 20))
    : undefined;
  const dependencies = Array.isArray(packageJson.dependencies) ? packageJson.dependencies.slice(0, 40) : packageJson.dependencies;
  const devDependencies = Array.isArray(packageJson.devDependencies) ? packageJson.devDependencies.slice(0, 40) : packageJson.devDependencies;
  return {
    name: packageJson.name,
    version: packageJson.version,
    description: truncateForSummary(typeof packageJson.description === "string" ? packageJson.description : "", 500) || undefined,
    scripts,
    dependencies,
    devDependencies
  };
}

function compactCoordinatorArtifactEntries(
  artifacts: Array<{ path?: string; type?: string; bytes?: number; size?: number; updatedAt?: string }>
): Array<{ path?: string; type?: string; bytes?: number; size?: number; updatedAt?: string }> {
  const preferred = new Set([
    "final/summary.md",
    "work/result.md",
    "work/result.json",
    "work/proposed-edits.json",
    "work/repo-write-bundle.json",
    "work/repo-write-applied.json",
    "evals/single-agent-verification.json",
    "evals/coding-verification.json",
    "evals/repo-write-validation.json",
    "evals/browser-qa-verification.json",
    "evals/code-security-qa-verification.json"
  ]);
  const ordered = [
    ...artifacts.filter((artifact) => artifact.path && preferred.has(artifact.path)),
    ...artifacts.filter((artifact) => !artifact.path || !preferred.has(artifact.path))
  ];
  const seen = new Set<string>();
  return ordered
    .filter((artifact) => {
      const key = artifact.path ?? JSON.stringify(artifact);
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    })
    .slice(0, 40)
    .map((artifact) => ({
      path: artifact.path,
      type: artifact.type,
      bytes: artifact.bytes,
      size: artifact.size,
      updatedAt: artifact.updatedAt
    }));
}

function compactCoordinatorGenericContent(content: unknown, maxChars: number): unknown {
  if (typeof content === "string") {
    return truncateForSummary(content, maxChars);
  }
  if (typeof content !== "object" || content === null) {
    return content;
  }
  const serialized = JSON.stringify(content);
  if (serialized.length <= maxChars) {
    return content;
  }
  return {
    truncated: true,
    preview: truncateForSummary(serialized, maxChars)
  };
}

function truncateForSummary(content: string, maxLength: number): string {
  const normalized = content.replace(/\s+/g, " ").trim();
  return normalized.length <= maxLength ? normalized : `${normalized.slice(0, maxLength - 1)}...`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function stringFromUnknown(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}
