export function summarizeCoordinatorToolContent(toolName: string, content: unknown): string {
  if (toolName === "runs.list" && Array.isArray(content)) {
    return `Found ${content.length} run(s).`;
  }
  if (toolName === "approvals.list" && Array.isArray(content)) {
    return `Found ${content.length} approval(s).`;
  }
  if (toolName === "automations.list" && Array.isArray(content)) {
    return `Found ${content.length} automation(s).`;
  }
  if (toolName === "automations.get" && typeof content === "object" && content !== null) {
    const automation = (content as { automation?: { id?: string; name?: string; status?: string } }).automation;
    return automation?.id
      ? `Loaded automation ${automation.name ?? automation.id} (${automation.status ?? "unknown"}).`
      : "Loaded automation.";
  }
  if (toolName === "conversation.get" && typeof content === "object" && content !== null) {
    const events = (content as { events?: unknown[] }).events;
    return `Conversation loaded with ${Array.isArray(events) ? events.length : 0} event(s).`;
  }
  if (toolName === "conversation.turns" && Array.isArray(content)) {
    const gitOperationCount = content.reduce((count, turn) => {
      const operations = typeof turn === "object" && turn !== null ? (turn as { gitOperations?: unknown[] }).gitOperations : undefined;
      return count + (Array.isArray(operations) ? operations.length : 0);
    }, 0);
    return `Loaded ${content.length} turn(s) with ${gitOperationCount} git operation(s).`;
  }
  if (toolName === "conversation.plans" && Array.isArray(content)) {
    const executingCount = content.filter(
      (plan) => typeof plan === "object" && plan !== null && (plan as { status?: string }).status === "executing"
    ).length;
    return `Loaded ${content.length} plan(s), ${executingCount} executing.`;
  }
  if (toolName === "conversation.designDocs" && Array.isArray(content)) {
    const acceptedCount = content.filter(
      (doc) => typeof doc === "object" && doc !== null && (doc as { status?: string }).status === "accepted"
    ).length;
    return `Loaded ${content.length} design document(s), ${acceptedCount} accepted.`;
  }
  if (toolName === "conversation.executionGraphs" && Array.isArray(content)) {
    const runningCount = content.filter(
      (graph) => typeof graph === "object" && graph !== null && (graph as { status?: string }).status === "running"
    ).length;
    return `Loaded ${content.length} execution graph(s), ${runningCount} running.`;
  }
  if (toolName === "runs.getWorkspace" && typeof content === "object" && content !== null) {
    const run = (content as { run?: { id?: string; status?: string } }).run;
    return run?.id ? `Loaded workspace for ${run.id} (${run.status ?? "unknown"}).` : "Loaded run workspace.";
  }
  if (toolName === "runs.recoverModelFailure" && typeof content === "object" && content !== null) {
    const result = content as { runId?: string; failedProvider?: string; failedModel?: string; selectedProvider?: string; selectedModel?: string };
    return result.runId
      ? `Queued recovery run ${result.runId}: ${result.failedProvider ?? "provider"} / ${result.failedModel ?? "model"} -> ${result.selectedProvider ?? "provider"} / ${result.selectedModel ?? "model"}.`
      : "Queued model recovery run.";
  }
  if ((toolName === "projectContext.list" || toolName === "projectContext.search") && Array.isArray(content)) {
    return `Found ${content.length} project context document(s).`;
  }
  if (toolName === "projectContext.read" && typeof content === "object" && content !== null) {
    const document = (content as { document?: { title?: string } }).document;
    return `Loaded project context document ${document?.title ?? "document"}.`;
  }
  if (
    (toolName === "projectContext.create" ||
      toolName === "projectContext.update" ||
      toolName === "projectContext.archive") &&
    typeof content === "object" &&
    content !== null
  ) {
    const document = content as { title?: string; status?: string };
    return `Saved project context document ${document.title ?? "document"} (${document.status ?? "unknown"}).`;
  }
  if (toolName === "workspace.inspectProject" && typeof content === "object" && content !== null) {
    const project = content as { name?: string; fileCount?: number; packageJson?: { scripts?: Record<string, unknown> } };
    const scriptCount = project.packageJson?.scripts ? Object.keys(project.packageJson.scripts).length : 0;
    return `Inspected project ${project.name ?? "directory"} with ${project.fileCount ?? 0} file(s) and ${scriptCount} package script(s).`;
  }
  if (toolName === "workspace.listFiles" && typeof content === "object" && content !== null) {
    const listing = content as { files?: unknown[]; truncated?: boolean };
    return `Listed ${Array.isArray(listing.files) ? listing.files.length : 0} project file(s)${listing.truncated ? ", truncated" : ""}.`;
  }
  if (toolName === "workspace.readFile" && typeof content === "object" && content !== null) {
    const file = content as { path?: string; bytesRead?: number; truncated?: boolean };
    return `Read ${file.path ?? "project file"} (${file.bytesRead ?? 0} byte(s)${file.truncated ? ", truncated" : ""}).`;
  }
  if (toolName === "workspace.gitStatus" && typeof content === "object" && content !== null) {
    const status = content as { clean?: boolean; changedFiles?: unknown[]; branch?: string };
    return status.clean
      ? `Git worktree is clean on ${status.branch ?? "unknown branch"}.`
      : `Git worktree has ${Array.isArray(status.changedFiles) ? status.changedFiles.length : 0} changed file(s).`;
  }
  if (toolName === "workspace.gitDiff" && typeof content === "object" && content !== null) {
    const diff = content as { preview?: string; truncated?: boolean };
    return `Loaded git diff preview (${diff.preview?.length ?? 0} char(s)${diff.truncated ? ", truncated" : ""}).`;
  }
  if (toolName === "workspace.gitPlan" && typeof content === "object" && content !== null) {
    const plan = content as { plannedActions?: unknown[]; planHash?: string; wouldCommitFiles?: unknown[] };
    return `Prepared git plan for ${Array.isArray(plan.plannedActions) ? plan.plannedActions.length : 0} action(s), ${
      Array.isArray(plan.wouldCommitFiles) ? plan.wouldCommitFiles.length : 0
    } commit file(s), hash ${plan.planHash ?? "unknown"}.`;
  }
  if (toolName === "workspace.gitBranches" && typeof content === "object" && content !== null) {
    const branches = content as { current?: string; local?: unknown[]; remote?: unknown[] };
    return `Loaded ${Array.isArray(branches.local) ? branches.local.length : 0} local and ${
      Array.isArray(branches.remote) ? branches.remote.length : 0
    } remote branch(es); current is ${branches.current ?? "unknown"}.`;
  }
  if (toolName === "workspace.gitRemotes" && typeof content === "object" && content !== null) {
    const remotes = content as { remotes?: unknown[] };
    return `Loaded ${Array.isArray(remotes.remotes) ? remotes.remotes.length : 0} git remote endpoint(s).`;
  }
  return `Tool ${toolName} completed.`;
}
