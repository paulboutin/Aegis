---
title: API Reference
---

# API Reference

The Aegis API creates, observes, steers, and approves durable automation runs through the local app. This reference documents methods, paths, scopes, request bodies, and response contracts.

## Base URL

Local development defaults to:

```text
http://127.0.0.1:4317
```

The host and port come from `AGENT_HARNESS_HOST` and `AGENT_HARNESS_PORT`. Binding beyond localhost should use bearer-token authentication and a private network boundary.

## Authentication

Most API routes require the operator token when `AGENT_HARNESS_TOKEN` is configured:

```http
Authorization: Bearer <operator-token>
Content-Type: application/json
```

`GET /health` is unauthenticated for local process checks. Static UI assets are served without API auth only in localhost `local-public` mode.

`AGENT_HARNESS_AGENT_TOKEN` enables a narrower headless-agent token. Agent tokens can inspect allowed state and add steering input, but cannot approve high-risk actions, mutate operator-owned configuration, read secret metadata, or use blocked/destructive operations.

## Response Contracts

JSON responses are validated in development and test modes against Zod contracts in `src/shared/contracts.ts`. Contract validation can also be enabled with:

```text
AGENT_HARNESS_VALIDATE_CONTRACTS=1
```

Key contract discovery endpoints include `GET /agent-client/contract` for headless-agent boundaries and `GET /agent-profiles` for the active coordinator and specialist profile registry.

Errors use a simple JSON envelope:

```json
{
  "error": "Human-readable error message"
}
```

Typical status codes are `200` for reads and updates, `201` for created records, `202` for accepted webhook work, `400` for invalid input, `401` for missing auth, `403` for token scope denial, `404` for missing routes or records, and `500` for unexpected server errors.

## Scope Legend

| Scope | Meaning |
| --- | --- |
| Public | Available without API token. |
| Operator | Requires the operator token when auth is enabled. |
| Agent readable | Allowed for the scoped headless-agent token. |
| Agent steering | Allowed for headless agents when the operation only routes work or adds guidance. |
| Human only | Requires a human approval decision. |
| Internal | Used by the bundled dashboard or local host integration; not a stable external contract. |

## Core Shapes

### Create Coordinator Run

`POST /coordinator/runs` creates a coordinator-led run with a delegation plan and planned task sessions.

```json
{
  "request": "Inspect this repository and propose a small docs patch.",
  "repoPath": "/path/to/project",
  "worker": {
    "provider": "codex",
    "model": "gpt-5.3-codex"
  },
  "verifier": {
    "command": "npm test"
  }
}
```

### Approval Decision

`POST /approvals/:id/approve` and `POST /approvals/:id/reject` accept the same decision body. Repo-write approvals require evidence review fields before the runtime can apply the prepared bundle.

```json
{
  "actorType": "human",
  "reviewerNote": "Reviewed the diff and verifier output.",
  "reviewedEvidence": true,
  "reviewedHashes": true,
  "reviewedPolicyClass": true
}
```

### Memory Record

`POST /memory` creates durable context for coordinator and run prompts.

```json
{
  "type": "decision",
  "scope": "project",
  "content": "Use static docs pages for API reference.",
  "source": {
    "kind": "conversation",
    "id": "conversation_..."
  }
}
```

## System And Local Service

| Method | Path | Scope | Response Contract | Notes |
| --- | --- | --- | --- | --- |
| <span class="api-method get">GET</span> | `/health` | Public | Health object | Local process readiness check. |
| <span class="api-method get">GET</span> | `/agent-client/contract` | Operator, agent readable | `headlessAgentClientContractSchema` | Lists operation classes and agent-token boundaries. |
| <span class="api-method get">GET</span> | `/control-plane/status` | Operator, agent readable | `controlPlaneStatusSchema` | Server config, worker state, queue health, recent failures, provider status, and links. Agent responses redact provider credential details. |
| <span class="api-method get">GET</span> | `/control-plane/logs?stream=stdout\|stderr` | Operator | Log tail object | Bounded local stdout/stderr tail. |
| <span class="api-method get">GET</span> | `/control-plane/backup-manifest` | Operator | `backupManifestSchema` | Exports migration metadata without raw secret values. |
| <span class="api-method post">POST</span> | `/control-plane/restore-verification` | Operator | `restoreVerificationReportSchema` | Verifies candidate restored data read-only before migration cutover. |
| <span class="api-method get">GET</span> | `/events` | Operator | Server-sent events | Control-plane event stream. |

## Notifications

| Method | Path | Scope | Response Contract | Notes |
| --- | --- | --- | --- | --- |
| <span class="api-method get">GET</span> | `/notifications` | Operator, agent readable | `notificationInboxSnapshotSchema` | Inbox derived from approvals, run failures, trace events, and outputs. |
| <span class="api-method post">POST</span> | `/notifications/:id/read` | Operator | `notificationInboxSnapshotSchema` | Marks one notification read. |
| <span class="api-method post">POST</span> | `/notifications/:id/unread` | Operator | `notificationInboxSnapshotSchema` | Marks one notification unread. |
| <span class="api-method post">POST</span> | `/notifications/:id/dismiss` | Operator | `notificationInboxSnapshotSchema` | Hides one notification without mutating the source record. |
| <span class="api-method post">POST</span> | `/notifications/:id/archive` | Operator | `notificationInboxSnapshotSchema` | Archives one notification. |
| <span class="api-method post">POST</span> | `/notifications/:id/delete` | Operator | `notificationInboxSnapshotSchema` | Deletes notification state only. |
| <span class="api-method post">POST</span> | `/notifications/read-all` | Operator | `notificationInboxSnapshotSchema` | Marks all inbox items read. |

## Coordinator And Conversations

| Method | Path | Scope | Response Contract | Notes |
| --- | --- | --- | --- | --- |
| <span class="api-method get">GET</span> | `/coordinator/command-center` | Operator, agent readable | `commandCenterSnapshotSchema` | Aggregate dashboard state for active runs, blockers, pending approvals, and recent failures. |
| <span class="api-method get">GET</span> | `/coordinator/conversations` | Operator, agent readable | `conversationSessionSchema[]` | Lists coordinator chat sessions. |
| <span class="api-method post">POST</span> | `/coordinator/conversations` | Operator | `conversationDetailsSchema` | Creates a new conversation. Body: `createConversationSessionInputSchema`. |
| <span class="api-method get">GET</span> | `/coordinator/conversations/:id` | Operator, agent readable | `conversationDetailsSchema` | Reads a conversation with events and run links. |
| <span class="api-method patch">PATCH</span> | `/coordinator/conversations/:id` | Operator | `conversationDetailsSchema` | Renames, archives, or updates session metadata. Body: `updateConversationSessionInputSchema`. |
| <span class="api-method get">GET</span> | `/coordinator/conversations/:id/runtime-events` | Operator, agent readable | `conversationRuntimeEventRecordSchema[]` | Supports `cursor` and `limit`. Use `cursor=latest` to start after the current tail. |
| <span class="api-method get">GET</span> | `/coordinator/conversations/:id/runtime-events/stream` | Operator | Server-sent events | Live runtime events for one conversation. |
| <span class="api-method get">GET</span> | `/coordinator/conversations/:id/plans` | Operator, agent readable | `coordinatorPlanRecordSchema[]` | Durable coordinator plans. |
| <span class="api-method get">GET</span> | `/coordinator/conversations/:id/artifact?path=...` | Operator, agent readable | Artifact object | Reads one conversation-scoped artifact. |
| <span class="api-method get">GET</span> | `/coordinator/conversations/:id/design-docs` | Operator, agent readable | `coordinatorDesignDocRecordSchema[]` | Design documents created during planning. |
| <span class="api-method get">GET</span> | `/coordinator/conversations/:id/execution-graphs` | Operator, agent readable | `coordinatorExecutionGraphRecordSchema[]` | Execution graph records for planned work. |
| <span class="api-method get">GET</span> | `/coordinator/conversations/:id/turns` | Operator, agent readable | `coordinatorTurnTranscriptSchema[]` | Model/tool turn transcripts. |
| <span class="api-method get">GET</span> | `/coordinator/conversations/:id/summary` | Operator, agent readable | `conversationSummarySchema` | Reads the current durable summary. |
| <span class="api-method post">POST</span> | `/coordinator/conversations/:id/summary` | Operator | `conversationSummarySchema` | Creates or refreshes a summary memory record. |
| <span class="api-method post">POST</span> | `/coordinator/conversations/:id/pre-run-checklist` | Operator, agent steering | `preRunChecklistSchema` | Records the coordinator's preflight interpretation before queueing work. Body: `coordinatorMessageInputSchema`. |
| <span class="api-method post">POST</span> | `/coordinator/conversations/:id/attachments` | Operator | `conversationAttachmentSchema[]` | Stores uploaded conversation attachments. Body: `createConversationAttachmentsInputSchema`. |
| <span class="api-method post">POST</span> | `/coordinator/conversations/:id/events` | Operator, agent steering | `conversationDetailsSchema` | Appends durable user/coordinator/system events. Body: `appendConversationEventInputSchema`. |
| <span class="api-method post">POST</span> | `/coordinator/conversations/:id/messages` | Operator, agent steering | `coordinatorMessageResultSchema` | Processes a coordinator message through the intent layer. Body: `coordinatorMessageInputSchema`. |
| <span class="api-method post">POST</span> | `/coordinator/conversations/:id/research-assets` | Operator | `conversationDetailsSchema` | Saves generated or imported research assets. Body: `saveConversationResearchAssetInputSchema`. |

## Runs, Task Sessions, And Approvals

| Method | Path | Scope | Response Contract | Notes |
| --- | --- | --- | --- | --- |
| <span class="api-method post">POST</span> | `/coordinator/runs` | Operator, agent steering | Queued run object | Creates a coordinator-led run. Body: `createCoordinatorRunInputSchema`. |
| <span class="api-method post">POST</span> | `/runs` | Operator, agent steering | Queued run object | Creates a direct workflow run. Body: `createRunInputSchema`. |
| <span class="api-method get">GET</span> | `/runs` | Operator, agent readable | Run summary array | Lists active runs. |
| <span class="api-method post">POST</span> | `/runs/archive` | Operator | `{ archived: number }` | Archives terminal active runs. |
| <span class="api-method post">POST</span> | `/runs/:id/delete` | Operator | `{ deleted: string }` | Local destructive cleanup endpoint. |
| <span class="api-method post">POST</span> | `/runs/:id/retry` | Operator, agent steering | Queued run object | Queues a new run from source configuration; optional body can include corrected request fields. |
| <span class="api-method get">GET</span> | `/runs/:id` | Operator, agent readable | Run details object | Reads run state, jobs, tasks, approvals, traces, and summary. |
| <span class="api-method get">GET</span> | `/runs/:id/workspace` | Operator, agent readable | `runWorkspaceSnapshotSchema` | Aggregate run workspace for dashboard and headless inspection. |
| <span class="api-method get">GET</span> | `/runs/:id/artifact-index` | Operator, agent readable | `artifactIndexSnapshotSchema` | Artifact metadata with purpose, preview type, hashes, labels, related approvals, and evaluations. |
| <span class="api-method get">GET</span> | `/runs/:id/delegation-plan` | Operator, agent readable | Delegation plan object | Coordinator-authored specialist plan. |
| <span class="api-method get">GET</span> | `/runs/:id/task-sessions` | Operator, agent readable | Task session summary array | Lists specialist task sessions attached to a run. |
| <span class="api-method post">POST</span> | `/runs/:id/coordinator-report` | Operator, agent steering | Coordinator report object | Records a status report without approving high-risk work. |
| <span class="api-method post">POST</span> | `/runs/:id/pause` | Operator | Run object | Pauses a running or queued run. |
| <span class="api-method post">POST</span> | `/runs/:id/resume` | Operator | Run object | Resumes a paused run. |
| <span class="api-method post">POST</span> | `/runs/:id/cancel` | Operator | Run object | Cancels a run. |
| <span class="api-method post">POST</span> | `/runs/:id/task-cards/:taskId/retry` | Operator, agent steering | Task card result | Retries one task card. Body may include `reason`. |
| <span class="api-method post">POST</span> | `/runs/:id/task-cards/:taskId/escalate` | Operator, agent steering | Task card result | Escalates one task card. Body may include `reason`. |
| <span class="api-method post">POST</span> | `/runs/:id/task-cards/:taskId/block` | Operator, agent steering | Task card result | Blocks one task card. Body may include `reason`. |
| <span class="api-method get">GET</span> | `/runs/:id/timeline` | Operator, agent readable | Timeline object | Stage and trace timeline. |
| <span class="api-method get">GET</span> | `/runs/:id/audit` | Operator, agent readable | Audit export object | Archival audit package. |
| <span class="api-method get">GET</span> | `/runs/:id/audit-view` | Operator, agent readable | `auditViewSnapshotSchema` | Dashboard-readable narrative audit view. |
| <span class="api-method get">GET</span> | `/runs/:id/replay-packet` | Operator, agent readable | `runReplayPacketSchema` | Compact reproduction packet and dry-run replay plan. |
| <span class="api-method get">GET</span> | `/runs/:id/artifacts` | Operator, agent readable | Artifact path array | Lists run artifacts. |
| <span class="api-method get">GET</span> | `/runs/:id/artifact?path=...` | Operator, agent readable | Artifact object | Reads one artifact body. |
| <span class="api-method get">GET</span> | `/runs/:id/artifact-file?path=...` | Operator | Binary response | Downloads one artifact file. |
| <span class="api-method post">POST</span> | `/runs/:id/research-notes` | Operator | `researchNoteSchema` | Saves a run-scoped research note. Body: `saveResearchNoteInputSchema`. |
| <span class="api-method post">POST</span> | `/runs/:id/research-assets` | Operator | `researchAssetSchema` | Creates a research asset. Body: `createResearchAssetInputSchema`. |
| <span class="api-method get">GET</span> | `/task-sessions/:id` | Operator, agent readable | `taskSessionDetailsSchema` | Reads role/profile context, guidance, artifacts, evaluations, and trace slices. |
| <span class="api-method post">POST</span> | `/task-sessions/:id/guidance` | Operator, agent steering | `taskSessionDetailsSchema` | Appends steering guidance consumed at the next task boundary. Body: `addTaskGuidanceInputSchema`. |
| <span class="api-method post">POST</span> | `/task-sessions/:id/stop` | Operator | `taskSessionDetailsSchema` | Requests stop for one task session. |
| <span class="api-method get">GET</span> | `/approvals/queue` | Operator, agent readable | `approvalQueueSnapshotSchema` | Pending approvals with evidence, hashes, related run/session context, and authority status. |
| <span class="api-method post">POST</span> | `/approvals/:id/approve` | Human only | Approval result | Approves an approval checkpoint. Body: `approvalDecisionInputSchema`. |
| <span class="api-method post">POST</span> | `/approvals/:id/reject` | Human only | Approval result | Rejects an approval checkpoint. Body: `approvalDecisionInputSchema`. |

## Project Context And Research Utilities

| Method | Path | Scope | Response Contract | Notes |
| --- | --- | --- | --- | --- |
| <span class="api-method get">GET</span> | `/projects/context` | Operator, agent readable | `projectContextDocumentSchema[]` or `projectContextDocumentWithContentSchema[]` | Lists or searches project context documents. Query: `projectPath`, `status`, `documentType`, `includeArchived`, `query`, `limit`. |
| <span class="api-method post">POST</span> | `/projects/context` | Operator | `projectContextDocumentSchema` | Creates a project context document. Body: `createProjectContextDocumentInputSchema`. |
| <span class="api-method get">GET</span> | `/projects/context/:id` | Operator, agent readable | `projectContextDocumentWithContentSchema` | Reads one context document. |
| <span class="api-method patch">PATCH</span> | `/projects/context/:id` | Operator | `projectContextDocumentSchema` | Updates one context document. Body: `updateProjectContextDocumentInputSchema`. |
| <span class="api-method post">POST</span> | `/projects/context/:id/archive` | Operator | `projectContextDocumentSchema` | Archives one context document. |
| <span class="api-method post">POST</span> | `/research/source-metadata` | Operator | Metadata object | Fetches metadata for a source URL. Body: `{ "url": "..." }`. |
| <span class="api-method post">POST</span> | `/research/source-search` | Operator | Search result array | Searches public research sources. Body: `query`, optional `limit`. |
| <span class="api-method post">POST</span> | `/research/source-preview` | Operator | Preview object | Builds a preview for one source URL. |

## Secrets, OAuth, And Connector Credentials

Secret values are write-only. API responses return metadata, hashes, redacted previews, storage class, and material status only. Scoped headless-agent tokens cannot read secret records or connector credential metadata.

| Method | Path | Scope | Response Contract | Notes |
| --- | --- | --- | --- | --- |
| <span class="api-method get">GET</span> | `/secrets` | Operator | `secretRecordSchema[]` | Query by `kind`, `provider`, or `status`. |
| <span class="api-method post">POST</span> | `/secrets` | Operator | `secretRecordSchema` | Stores or rotates local secret material. Body: `setSecretInputSchema`. |
| <span class="api-method get">GET</span> | `/secrets/status` | Operator | `secretStatusSchema[]` | Verifies local material presence without revealing values. |
| <span class="api-method get">GET</span> | `/secrets/:id` | Operator | `secretRecordSchema` | Reads secret metadata only. |
| <span class="api-method get">GET</span> | `/secrets/:id/status` | Operator | `secretStatusSchema` | Checks one secret's local material. |
| <span class="api-method post">POST</span> | `/secrets/:id/delete` | Operator | `secretRecordSchema` | Deletes local material and marks metadata deleted. |
| <span class="api-method get">GET</span> | `/oauth/accounts` | Operator | `oauthConnectorAccountSchema[]` | Query by `provider`, `connectorId`, or `status`. |
| <span class="api-method get">GET</span> | `/oauth/apps/:connectorId` | Operator | `oauthAppConfigSchema` | Reads connector OAuth app metadata. |
| <span class="api-method post">POST</span> | `/oauth/apps/:connectorId` | Operator | `oauthAppConfigSchema` | Saves connector OAuth app config. Body: `oauthAppConfigInputSchema`. |
| <span class="api-method post">POST</span> | `/oauth/apps/:connectorId/start` | Operator | `oauthAuthorizationStartResultSchema` | Starts OAuth for a configured connector app. |
| <span class="api-method post">POST</span> | `/oauth/start` | Operator | `oauthAuthorizationStartResultSchema` | Starts generic OAuth authorization. Body: `oauthAuthorizationStartInputSchema`. |
| <span class="api-method post">POST</span> | `/oauth/callback` | Operator | `oauthConnectorAccountSchema` | Completes OAuth authorization. Body: `oauthAuthorizationCallbackInputSchema`. |
| <span class="api-method get">GET</span> | `/oauth/callback` | Public callback | HTML response | Browser redirect target for configured OAuth apps. |
| <span class="api-method post">POST</span> | `/oauth/accounts/:id/refresh` | Operator | `oauthConnectorAccountSchema` | Refreshes one connected account. Body: `oauthRefreshInputSchema`. |
| <span class="api-method post">POST</span> | `/oauth/accounts/:id/revoke` | Operator | `oauthConnectorAccountSchema` | Revokes one connected account. |
| <span class="api-method get">GET</span> | `/apple-developer/app` | Operator | `appleDeveloperAppConfigSchema` | Reads Apple Developer connector app config. |
| <span class="api-method post">POST</span> | `/apple-developer/app` | Operator | `appleDeveloperAppConfigSchema` | Saves Apple Developer app config. |
| <span class="api-method post">POST</span> | `/apple-developer/app/smoke-check` | Operator | `appleDeveloperAppConfigSchema` | Runs a connector smoke check. |
| <span class="api-method get">GET</span> | `/plaid/app` | Operator | `plaidAppConfigSchema` | Reads Plaid app config. |
| <span class="api-method post">POST</span> | `/plaid/app` | Operator | `plaidAppConfigSchema` | Saves Plaid app config. |
| <span class="api-method post">POST</span> | `/plaid/app/smoke-check` | Operator | `plaidAppConfigSchema` | Runs a Plaid smoke check. |
| <span class="api-method post">POST</span> | `/plaid/link/token/create` | Operator | `plaidLinkTokenCreateResultSchema` | Creates a Plaid Link token. |
| <span class="api-method post">POST</span> | `/plaid/link/token/exchange` | Operator | `plaidPublicTokenExchangeResultSchema` | Exchanges a public token for local item material. |
| <span class="api-method get">GET</span> | `/plaid/connections` | Operator | `plaidConnectionsListOutputSchema` | Lists Plaid items and accounts. |
| <span class="api-method post">POST</span> | `/plaid/accounts/:id/settings` | Operator | `plaidAccountSchema` | Updates Plaid account settings. |
| <span class="api-method post">POST</span> | `/plaid/items/:id/disconnect` | Operator | `plaidItemDisconnectResultSchema` | Disconnects a Plaid item. |

## Planner

Planner endpoints power the local task, calendar, search, and personal context dashboard. They are operator APIs unless otherwise documented in `GET /agent-client/contract`.

| Method | Path | Scope | Response Contract | Notes |
| --- | --- | --- | --- | --- |
| <span class="api-method post">POST</span> | `/planner/refresh` | Operator | `plannerRefreshRunSchema[]` | Refreshes configured planner sources. Body: `plannerRefreshInputSchema`. |
| <span class="api-method get">GET</span> | `/planner/refresh/pending` | Operator | `plannerPendingCountsSchema` | Estimates pending source changes. Query accepts source and date filters. |
| <span class="api-method get">GET</span> | `/planner/settings` | Operator | `plannerSettingsSchema` | Reads planner settings. |
| <span class="api-method post">POST</span> | `/planner/settings` | Operator | `plannerSettingsSchema` | Saves planner settings. Body: `plannerSettingsInputSchema`. |
| <span class="api-method get">GET</span> | `/planner/retrieval/status` | Operator | `plannerRetrievalStatusSchema` | Reads local retrieval backend status. |
| <span class="api-method post">POST</span> | `/planner/retrieval/start` | Operator | `plannerRetrievalStatusSchema` | Starts local Elasticsearch retrieval when configured. |
| <span class="api-method get">GET</span> | `/planner/sources/registry` | Operator | `plannerSourceCapabilitySchema[]` | Lists source capabilities. |
| <span class="api-method get">GET</span> | `/planner/sources/status` | Operator | `plannerSourceStatusSchema[]` | Lists source/account refresh health. |
| <span class="api-method get">GET</span> | `/planner/search` | Operator | `plannerArtifactSearchResultSchema[]` | Query: `query` or `q`, `sources`, `accountId`, `from`, `to`, `itemTypes`, `limit`, `includeDiagnostics`. |
| <span class="api-method post">POST</span> | `/planner/ask` | Operator | `plannerAskResponseSchema` | Answers against planner artifacts. Body: `plannerAskInputSchema`. |
| <span class="api-method post">POST</span> | `/planner/ask/stream` | Operator | Server-sent events | Streaming planner answer. |
| <span class="api-method post">POST</span> | `/planner/calendar-actions` | Operator | `plannerCalendarActionResponseSchema` | Plans a calendar action without executing it. |
| <span class="api-method post">POST</span> | `/planner/calendar-actions/execute` | Operator | `plannerCalendarActionResponseSchema` | Executes a reviewed calendar action. |
| <span class="api-method post">POST</span> | `/planner/calendar-actions/drafts/send` | Operator | `plannerCalendarDraftSendResponseSchema` | Sends a prepared calendar proposal draft. |
| <span class="api-method post">POST</span> | `/planner/calendar-actions/drafts/delete` | Operator | `plannerCalendarDraftDeleteResponseSchema` | Deletes a calendar proposal draft. |
| <span class="api-method post">POST</span> | `/planner/calendar-events/create` | Operator | `plannerArtifactRecordSchema` | Creates a calendar event and planner artifact. |
| <span class="api-method get">GET</span> | `/planner/artifacts` | Operator | `plannerArtifactRecordSchema[]` | Lists artifacts with source, account, status, type, priority, person, query, date, limit, and offset filters. |
| <span class="api-method get">GET</span> | `/planner/artifacts/:id` | Operator | `plannerArtifactRecordSchema` | Reads one planner artifact. |
| <span class="api-method post">POST</span> | `/planner/artifacts/:id/classify` | Operator | `plannerArtifactRecordSchema` | Classifies one artifact. Body: `plannerClassifyArtifactInputSchema`. |
| <span class="api-method post">POST</span> | `/planner/artifacts/:id/rescrape` | Operator | `plannerArtifactRecordSchema` | Rescrapes one artifact. |
| <span class="api-method get">GET</span> | `/planner/time-off` | Operator | `plannerArtifactRecordSchema[]` | Calendar-backed vacation/time-off view. |
| <span class="api-method get">GET</span> | `/planner/meetings` | Operator | `plannerArtifactRecordSchema[]` | Calendar-backed meetings view. |
| <span class="api-method get">GET</span> | `/planner/conflicts` | Operator | `plannerConflictSchema[]` | Lists scheduling conflicts. |
| <span class="api-method post">POST</span> | `/planner/conflicts/:id/suppress` | Operator | `plannerConflictSuppressionSchema` | Suppresses one conflict. |
| <span class="api-method post">POST</span> | `/planner/conflicts/:id/unsuppress` | Operator | `plannerConflictUnsuppressionSchema` | Restores one suppressed conflict. |
| <span class="api-method post">POST</span> | `/planner/conflicts/by-artifact/:id/suppress` | Operator | `plannerConflictSuppressionSchema[]` | Suppresses all conflicts from one artifact. |
| <span class="api-method get">GET</span> | `/planner/tasks` | Operator | `plannerTaskSchema[]` | Lists tasks by source, account, state, priority, schedule, due date, limit, or offset. |
| <span class="api-method post">POST</span> | `/planner/tasks` | Operator | `plannerTaskSchema` | Creates a manual planner task. |
| <span class="api-method patch">PATCH</span> | `/planner/tasks/:id` | Operator | `plannerTaskSchema` | Updates one task. Body: `plannerUpdateTaskInputSchema`. |
| <span class="api-method put">PUT</span> | `/planner/tasks/:id` | Operator | `plannerTaskSchema` | Same update contract as `PATCH`. |
| <span class="api-method delete">DELETE</span> | `/planner/tasks/:id` | Operator | `plannerTaskSchema` | Archives one task. |
| <span class="api-method post">POST</span> | `/planner/tasks/:id/toggle` | Operator | `plannerTaskSchema` | Toggles task completion state. |
| <span class="api-method post">POST</span> | `/planner/tasks/:id/schedule` | Operator | `plannerTaskSchema` | Schedules one task. |
| <span class="api-method post">POST</span> | `/planner/tasks/reorder` | Operator | `plannerTaskSchema[]` | Reorders tasks. |
| <span class="api-method post">POST</span> | `/planner/tasks/_bulk/toggle` | Operator | `plannerTaskSchema[]` | Toggles multiple tasks. |
| <span class="api-method post">POST</span> | `/planner/tasks/_bulk/schedule` | Operator | `plannerTaskSchema[]` | Schedules multiple tasks. |

## Profiles, Capabilities, Skills, And Workflows

| Method | Path | Scope | Response Contract | Notes |
| --- | --- | --- | --- | --- |
| <span class="api-method get">GET</span> | `/agent-profiles` | Operator, agent readable | `agentProfileRecordSchema[]` | Query by `role`, `status`, or `workflowTemplateId`. |
| <span class="api-method get">GET</span> | `/agent-profiles/:id` | Operator, agent readable | `agentProfileRecordSchema` | Reads one agent profile. |
| <span class="api-method delete">DELETE</span> | `/agent-profiles/:id` | Operator | `{ deleted: true }` | Deletes a user profile entry. |
| <span class="api-method post">POST</span> | `/agent-profiles/settings` | Operator | `agentProfileRecordSchema` | Applies profile settings. Body: `applyAgentProfileSettingsInputSchema`. |
| <span class="api-method get">GET</span> | `/agent-profile-changes` | Operator | `agentProfileChangeRequestSchema[]` | Query by `status` or `targetProfileId`. |
| <span class="api-method post">POST</span> | `/agent-profile-changes` | Operator | `agentProfileChangeRequestSchema` | Creates a pending profile change request. |
| <span class="api-method get">GET</span> | `/agent-profile-changes/:id` | Operator | `agentProfileChangeRequestSchema` | Reads a change request. |
| <span class="api-method post">POST</span> | `/agent-profile-changes/:id/approve` | Human only | `agentProfileChangeRequestSchema` | Activates an approved user profile change. |
| <span class="api-method post">POST</span> | `/agent-profile-changes/:id/reject` | Human only | `agentProfileChangeRequestSchema` | Rejects a profile change while preserving audit history. |
| <span class="api-method get">GET</span> | `/capabilities` | Operator, agent readable | `capabilityRecordSchema[]` | Query by `kind` or `state`. |
| <span class="api-method get">GET</span> | `/capabilities/:id` | Operator, agent readable | `capabilityRecordSchema` | Reads one tool/skill/capability record. |
| <span class="api-method get">GET</span> | `/skills` | Operator, agent readable | `skillManifestSchema[]` | Lists installed skill manifests. |
| <span class="api-method get">GET</span> | `/skills/schema` | Operator | `skillManifestBuilderSchema` | Schema used by the skill builder. |
| <span class="api-method post">POST</span> | `/skills/validate` | Operator | `skillManifestValidationResultSchema` | Validates a skill manifest. |
| <span class="api-method post">POST</span> | `/skills/import` | Operator | `skillManifestImportResultSchema` | Imports a skill manifest. |
| <span class="api-method get">GET</span> | `/workflow-templates` | Operator, agent readable | Workflow template array | Lists built-in workflow templates. |
| <span class="api-method get">GET</span> | `/workflow-primitives` | Operator, agent readable | `workflowPrimitiveSchema[]` | Lists workflow authoring primitives. |
| <span class="api-method post">POST</span> | `/workflow-builder/assist` | Operator | `workflowBuilderAssistResultSchema` | Assists workflow authoring. |
| <span class="api-method post">POST</span> | `/workflow-test-runs/run` | Operator | `workflowTestRunResultSchema` | Executes a draft workflow test run. |
| <span class="api-method get">GET</span> | `/saved-workflows` | Operator | `savedWorkflowSchema[]` | Lists saved workflow definitions. |
| <span class="api-method post">POST</span> | `/saved-workflows` | Operator | `savedWorkflowSchema` | Creates or updates a saved workflow. |
| <span class="api-method get">GET</span> | `/saved-workflows/:id` | Operator | `savedWorkflowSchema` | Reads one saved workflow. |
| <span class="api-method delete">DELETE</span> | `/saved-workflows/:id` | Operator | Delete result | Deletes one saved workflow. |
| <span class="api-method post">POST</span> | `/saved-workflows/:id/activate` | Operator | `savedWorkflowSchema` | Activates one saved workflow. |
| <span class="api-method post">POST</span> | `/saved-workflows/:id/deactivate` | Operator | `savedWorkflowSchema` | Deactivates one saved workflow. |
| <span class="api-method post">POST</span> | `/saved-workflows/:id/run` | Operator | `workflowTestRunResultSchema` | Runs a saved workflow manually. |
| <span class="api-method get">GET</span> | `/tools` | Operator, agent readable | Tool record array | Lists executable tool registry entries. |

## Automations

| Method | Path | Scope | Response Contract | Notes |
| --- | --- | --- | --- | --- |
| <span class="api-method get">GET</span> | `/automations` | Operator | `automationDefinitionSchema[]` | Query by `status`. |
| <span class="api-method post">POST</span> | `/automations` | Operator | `automationDetailsSchema` | Creates an automation. Body: `automationDefinitionInputSchema`. |
| <span class="api-method get">GET</span> | `/automations/:id` | Operator | `automationDetailsSchema` | Reads one automation definition and event history. |
| <span class="api-method delete">DELETE</span> | `/automations/:id` | Operator | Delete result | Deletes one automation definition. |
| <span class="api-method post">POST</span> | `/automations/:id/enable` | Operator | `automationDetailsSchema` | Enables one automation. |
| <span class="api-method post">POST</span> | `/automations/:id/disable` | Operator | `automationDetailsSchema` | Disables one automation. |
| <span class="api-method post">POST</span> | `/automations/:id/pause` | Operator | `automationDetailsSchema` | Pauses one automation. |
| <span class="api-method get">GET</span> | `/automations/:id/preview` | Operator | `automationPreviewSchema` | Dry-run preview; reports what would be queued without creating a run. |
| <span class="api-method post">POST</span> | `/automations/:id/trigger` | Operator | Trigger result | Manually triggers one automation. |
| <span class="api-method post">POST</span> | `/automation-webhooks/:path` | Webhook | Accepted result | Triggers matching webhook automations. Header: `x-agent-harness-webhook-secret`. |

## Memory

| Method | Path | Scope | Response Contract | Notes |
| --- | --- | --- | --- | --- |
| <span class="api-method get">GET</span> | `/memory` | Operator, agent readable | `memoryRecordSchema[]` | Query by `query`, `type`, `scope`, `runId`, `conversationId`, or `status`. |
| <span class="api-method post">POST</span> | `/memory` | Operator | `memoryRecordSchema` | Creates a durable memory record. Body: `createMemoryRecordInputSchema`. |
| <span class="api-method post">POST</span> | `/memory/:id/archive` | Operator | `memoryRecordSchema` | Archives one memory record without deleting history. |
| <span class="api-method get">GET</span> | `/memory/context-preview` | Operator, agent readable | `memoryContextPreviewSchema` | Shows active records selected for a conversation/run/task context. |
| <span class="api-method get">GET</span> | `/memory/candidates` | Operator | `memoryCandidateSchema[]` | Query pending, promoted, or rejected candidates. |
| <span class="api-method post">POST</span> | `/memory/candidates/:id/promote` | Operator | `memoryRecordSchema` | Promotes a candidate into an active memory record. |
| <span class="api-method post">POST</span> | `/memory/candidates/:id/reject` | Operator | `memoryCandidateSchema` | Marks a candidate rejected but keeps it auditable. |
| <span class="api-method post">POST</span> | `/memory/maintenance` | Operator | `memoryMaintenanceReportSchema` | Runs summary extraction, review, optional stale archive, and optional promotion. |
| <span class="api-method post">POST</span> | `/memory/review` | Operator | `memoryReviewReportSchema` | Creates a non-destructive memory review report. |
| <span class="api-method get">GET</span> | `/memory/reviews` | Operator | `memoryReviewReportSchema[]` | Lists prior memory reviews. |
| <span class="api-method get">GET</span> | `/memory/reviews/:id` | Operator | `memoryReviewReportSchema` | Reads one memory review. |

## Audio Sessions

| Method | Path | Scope | Response Contract | Notes |
| --- | --- | --- | --- | --- |
| <span class="api-method get">GET</span> | `/audio-sessions` | Operator | `audioSessionSchema[]` | Lists audio sessions. |
| <span class="api-method post">POST</span> | `/audio-sessions` | Operator | `audioSessionDetailsSchema` | Creates a transcription or realtime-audio session. Body: `createAudioSessionInputSchema`. |
| <span class="api-method get">GET</span> | `/audio-sessions/:id` | Operator | `audioSessionDetailsSchema` | Reads one audio session with events. |
| <span class="api-method post">POST</span> | `/audio-sessions/:id/events` | Operator | `audioSessionDetailsSchema` | Appends transcript/status/error events. |
| <span class="api-method post">POST</span> | `/audio-sessions/:id/transcriptions` | Operator | `audioTranscriptionResultSchema` | Records a local STT/import request and optional transcript text. |
| <span class="api-method post">POST</span> | `/audio-sessions/:id/end` | Operator | `audioSessionDetailsSchema` | Ends one audio session. |

## Models And Providers

| Method | Path | Scope | Response Contract | Notes |
| --- | --- | --- | --- | --- |
| <span class="api-method get">GET</span> | `/models?provider=...` | Operator, agent readable | String array | Lists models for configured provider catalogs or static fallbacks. |
| <span class="api-method get">GET</span> | `/providers/health` | Operator, agent readable | `Record<string, providerHealthSchema>` | Reports CLI/API reachability, catalog source, credentials, last errors, and model preview. Agent responses redact credential status and secret identifiers. |
| <span class="api-method get">GET</span> | `/providers/:provider/health-history` | Operator | `providerHealthCheckRecordSchema[]` | Recent durable on-demand health-check records. Query: `limit`. |
| <span class="api-method post">POST</span> | `/providers/:provider/health-check` | Operator | `providerHealthSchema` | Runs an on-demand provider check with forced catalog refresh when supported. |
| <span class="api-method get">GET</span> | `/model-catalog` | Operator, agent readable | `modelCatalogEntrySchema[]` | Provider/model metadata for routing: execution path, privacy, capabilities, roles, and notes. |
| <span class="api-method post">POST</span> | `/model-routing/preview` | Operator, agent readable | `modelRoutingPreviewSchema` | Returns selected model, alternatives, rationale, warnings, and matching policy ID. |
| <span class="api-method get">GET</span> | `/model-routing/policies` | Operator | `modelRoutingPolicySchema[]` | Query by `status`. |
| <span class="api-method post">POST</span> | `/model-routing/policies` | Operator | `modelRoutingPolicySchema` | Creates or updates a routing policy. Body: `modelRoutingPolicyInputSchema`. |
| <span class="api-method get">GET</span> | `/model-routing/policies/:id` | Operator | `modelRoutingPolicySchema` | Reads one routing policy. |

## Static Dashboard And Local Shell Routes

These routes support the bundled dashboard and local host integration. They are documented for operator awareness, but they should not be treated as stable third-party API contracts.

| Method | Path | Scope | Response Contract | Notes |
| --- | --- | --- | --- | --- |
| <span class="api-method get">GET</span> | `/` | Public or token-mode UI | HTML | Bundled dashboard shell. |
| <span class="api-method get">GET</span> | `/dashboard/styles.css` | Public or token-mode UI | CSS | Bundled dashboard CSS. |
| <span class="api-method get">GET</span> | `/dashboard/app.js` | Public or token-mode UI | JavaScript | Bundled dashboard JavaScript. |
| <span class="api-method get">GET</span> | `/assets/...` | Public or token-mode UI | Static asset | Bundled dashboard assets. |
| <span class="api-method post">POST</span> | `/shell/select-directory` | Internal | Directory selection result | Host file picker integration. |
| <span class="api-method post">POST</span> | `/shell/open-path` | Internal | Open-path result | Opens a local host path. |
| <span class="api-method get">GET</span> | `/shell/git-status?path=...` | Internal | Git status object | Reads local git status for dashboard display. |
| <span class="api-method post">POST</span> | `/dashboard/calendar/events` | Internal | Calendar event array | Dashboard calendar aggregation route. |
| <span class="api-method get">GET</span> | `/history` | Internal | Run history array | Legacy dashboard history route. |

## Safety Notes

- Approval endpoints are not generic action shortcuts. Repo writes, external side effects, and unsupported high-risk approval classes remain human-owned and require explicit evidence review.
- OAuth and connector endpoints store raw tokens and secrets outside the SQLite metadata database in local secret material. API responses must never expose raw secret values.
- Webhook automations are accepted only through configured automation definitions and should use the webhook secret header.
- Purchases, trades, tax advice, self-extension, network automation, and device control are future high-risk domains with explicit blocked policy classes. They cannot execute until a connector deliberately enables the class with verifier coverage, approval checkpoints, and audit traces.
- Public HTTPS is deferred to a later deployment layer behind a reverse proxy or private access layer.
- Model/provider behavior is documented in the model-provider guide and routing API sections.
- Operator dashboard response shapes are summarized in `docs/architecture/operator-contracts.md`; headless agent boundaries are documented in `docs/architecture/headless-agent-client.md`.
