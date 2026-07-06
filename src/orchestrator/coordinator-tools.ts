export const COORDINATOR_ACTION_TYPE_LIST = [
  "answer",
  "ask-clarification",
  "planning-interview",
  "queue-run",
  "automation-create",
  "automation-trigger",
  "automation-update",
  "delegate-task",
  "attach-guidance",
  "stop-task-session",
  "pause-run",
  "resume-run",
  "cancel-run",
  "git-plan",
  "git-clone",
  "git-init",
  "git-remote-add",
  "git-commit",
  "git-push",
  "git-branch",
  "git-pr-create",
  "coordinator-plan-create",
  "coordinator-plan-update",
  "coordinator-plan-delegate",
  "coordinator-design-doc-create",
  "coordinator-design-doc-update",
  "coordinator-design-doc-accept",
  "coordinator-design-doc-supersede",
  "coordinator-execution-graph-create",
  "coordinator-execution-graph-update",
  "coordinator-execution-graph-run-next",
  "coordinator-execution-graph-node-control",
  "present-approval",
  "decide-approval",
  "create-memory-candidate"
] as const;

export const COORDINATOR_ACTION_TYPES = new Set<string>(COORDINATOR_ACTION_TYPE_LIST);

export type CoordinatorToolKind = "read" | "action";

export interface CoordinatorToolDefinition {
  name: string;
  kind: CoordinatorToolKind;
  description: string;
}

export const COORDINATOR_TOOL_DEFINITIONS: CoordinatorToolDefinition[] = [
  {
    name: "conversation.get",
    kind: "read",
    description: "Read the current conversation, recent events, active run, and attachments."
  },
  {
    name: "conversation.search",
    kind: "read",
    description: "Search conversation events for prior references and linked runs."
  },
  {
    name: "conversation.turns",
    kind: "read",
    description: "Read recent turn transcripts, including prior typed actions and durable git operation results."
  },
  {
    name: "conversation.plans",
    kind: "read",
    description: "Read durable plans for the conversation, including plan status, steps, linked runs, and notes."
  },
  {
    name: "conversation.designDocs",
    kind: "read",
    description: "Read durable coordinator design documents for the conversation, including ADR-depth content, decisions, open questions, status, and artifact paths."
  },
  {
    name: "conversation.executionGraphs",
    kind: "read",
    description: "Read durable execution graphs for the conversation, including checklist nodes, dependencies, status, linked runs, and expected artifacts."
  },
  {
    name: "runs.list",
    kind: "read",
    description: "List active and recent runs with status, goal, workflow, and timestamps. Supports status filters such as active, queued, running, completed, failed, canceled, paused, and waiting_for_approval."
  },
  {
    name: "runs.getWorkspace",
    kind: "read",
    description: "Read run status, summary, jobs, tasks, sessions, approvals, reports, and artifact index."
  },
  {
    name: "runs.recoverModelFailure",
    kind: "action",
    description: "Recover a failed run when the failure is provider/model availability, such as model capacity, rate limit, or temporary unavailability. Arguments: runId, optional provider/model override, optional goal. Queues a replacement run with the same workflow, repo, verifier, and write policy using a different compatible worker model."
  },
  {
    name: "runs.readArtifact",
    kind: "read",
    description: "Read a named artifact from a run workspace."
  },
  {
    name: "web.fetch",
    kind: "read",
    description: "Fetch and simplify a public web page URL so the coordinator can answer directly with citations to that URL."
  },
  {
    name: "research.createAsset",
    kind: "action",
    description: "Create a reusable research asset for a run. Arguments: runId, type (brief, pdf-brief, qa-sheet, study-guide, slide-outline for editable PowerPoint, infographic for generated image, draft-article), and optional request."
  },
  {
    name: "taskSessions.get",
    kind: "read",
    description: "Read task session details, event stream, model calls, tool uses, guidance, and artifacts."
  },
  {
    name: "approvals.list",
    kind: "read",
    description: "List pending or recent approvals. Scope with runId or conversationId when resolving the current conversation; unscoped results are only for broad audit."
  },
  {
    name: "automations.list",
    kind: "read",
    description: "List saved automation definitions by status so the coordinator can answer automation questions or resolve a manual trigger request."
  },
  {
    name: "automations.get",
    kind: "read",
    description: "Read one saved automation definition with event and run history before previewing or triggering it."
  },
  {
    name: "memory.search",
    kind: "read",
    description: "Retrieve relevant active memory records for a query."
  },
  {
    name: "projectContext.list",
    kind: "read",
    description: "List active project context documents for the current project or explicit projectPath. Use for shared non-repo plans, specs, notes, uploads, and research material."
  },
  {
    name: "projectContext.search",
    kind: "read",
    description: "Search shared project context documents for the current project or explicit projectPath."
  },
  {
    name: "projectContext.read",
    kind: "read",
    description: "Read one shared project context document by id, including stored text content when available."
  },
  {
    name: "projectContext.create",
    kind: "action",
    description: "Create a shared project context document outside the code repo. Use for coordinator-authored plans, specs, notes, decisions, guidance, and research assets that should persist across project sessions."
  },
  {
    name: "projectContext.update",
    kind: "action",
    description: "Update metadata, include mode, status, or text content for a shared project context document."
  },
  {
    name: "projectContext.archive",
    kind: "action",
    description: "Archive a shared project context document without deleting its stored content or provenance."
  },
  {
    name: "profiles.list",
    kind: "read",
    description: "Inspect available coordinator and specialist profiles."
  },
  {
    name: "capabilities.list",
    kind: "read",
    description: "Inspect known tools, skills, workflow templates, and policy classes."
  },
  {
    name: "planning.interview",
    kind: "action",
    description: "Prepare the next single Codex Plan-mode style planning interview question for a standard coding project. Use when the coordinator needs one user choice before deciding whether to ask another question, create a plan, or queue work. Arguments include title, intro, and exactly one question with id, header, question, 2-3 recommended options, and allowWriteIn."
  },
  {
    name: "workspace.inspectProject",
    kind: "read",
    description: "Inspect the current project directory or an explicit repoPath with a bounded file listing plus package/readme metadata. Use this for direct questions such as what the project is, how it is structured, or read-only planning context."
  },
  {
    name: "workspace.listFiles",
    kind: "read",
    description: "List files under the current project directory or an explicit repoPath/subdirectory. Skips heavy generated directories by default."
  },
  {
    name: "workspace.readFile",
    kind: "read",
    description: "Read a bounded text file from the current project directory or an explicit repoPath for direct inspection."
  },
  {
    name: "workspace.gitStatus",
    kind: "read",
    description: "Inspect the current git branch and dirty worktree status for the requested repo path or active run repo."
  },
  {
    name: "workspace.gitDiff",
    kind: "read",
    description: "Read a bounded git diff summary and preview for commit preparation. This is read-only and does not stage or commit files."
  },
  {
    name: "workspace.gitPlan",
    kind: "read",
    description: "Preview proposed typed git actions without mutating the repo. Returns current branch/head, hashes for drift checks, affected files, push/PR checks, and predicted operations."
  },
  {
    name: "workspace.gitBranches",
    kind: "read",
    description: "List local and remote branches plus current branch for typed branch and PR planning."
  },
  {
    name: "workspace.gitRemotes",
    kind: "read",
    description: "List configured git remotes and fetch/push URLs for typed push and PR planning."
  }
];
