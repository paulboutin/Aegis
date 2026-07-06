import { nowIso } from "../shared/time";
import type { HeadlessAgentClientContract } from "../shared/types";

export function buildHeadlessAgentClientContract(): HeadlessAgentClientContract {
  const operations: HeadlessAgentClientContract["operations"] = [
    {
      id: "health",
      method: "GET",
      path: "/health",
      operationClass: "agent-readable",
      authRequired: false,
      description: "Process liveness check for local service monitors.",
      notes: ["Unauthenticated by design; returns no run, secret, or approval data."]
    },
    {
      id: "agent-client-contract",
      method: "GET",
      path: "/agent-client/contract",
      operationClass: "agent-readable",
      authRequired: true,
      cliCommand: "agent-client-contract",
      description: "Machine-readable contract for headless agent/API use.",
      notes: ["Agents should read this before using privileged control-plane endpoints."]
    },
    {
      id: "command-center",
      method: "GET",
      path: "/coordinator/command-center",
      operationClass: "agent-readable",
      authRequired: true,
      cliCommand: "command-center",
      description: "List active runs, blockers, queue counts, and pending approvals.",
      notes: ["Read-only; use this to decide what to inspect next."]
    },
    {
      id: "notification-inbox",
      method: "GET",
      path: "/notifications",
      operationClass: "agent-readable",
      authRequired: true,
      cliCommand: undefined,
      description: "Read the durable operator notification inbox derived from approvals, queue state, and trace events.",
      notes: ["Read-only; notification content is derived from persisted control-plane state."]
    },
    {
      id: "live-events",
      method: "GET",
      path: "/events",
      operationClass: "agent-readable",
      authRequired: true,
      cliCommand: undefined,
      description: "Open a server-sent event stream for live trace and notification updates.",
      notes: ["Read-only event stream; use durable endpoints for catch-up if disconnected."]
    },
    {
      id: "mark-notification-read",
      method: "POST",
      path: "/notifications/:id/read",
      operationClass: "operator-only",
      authRequired: true,
      cliCommand: undefined,
      description: "Mark one operator notification as read without copying notification content.",
      notes: ["Operator-only UI state; agents should not hide human-visible work."]
    },
    {
      id: "dismiss-notification",
      method: "POST",
      path: "/notifications/:id/dismiss",
      operationClass: "operator-only",
      authRequired: true,
      cliCommand: undefined,
      description: "Dismiss one operator notification from the active inbox.",
      notes: ["Operator-only UI state; dismissed content remains reconstructable from source records and audit data."]
    },
    {
      id: "mark-all-notifications-read",
      method: "POST",
      path: "/notifications/read-all",
      operationClass: "operator-only",
      authRequired: true,
      cliCommand: undefined,
      description: "Mark the current operator notification inbox as read.",
      notes: ["Operator-only UI state; does not alter underlying approvals, runs, jobs, or trace events."]
    },
    {
      id: "create-coordinator-run",
      method: "POST",
      path: "/coordinator/runs",
      operationClass: "agent-steering",
      authRequired: true,
      cliCommand: "create-coordinator-run --request \"...\"",
      description: "Create a coordinator-led run from a user request.",
      notes: ["May queue work, but does not grant approval authority to the coordinator or caller."]
    },
    {
      id: "create-run",
      method: "POST",
      path: "/runs",
      operationClass: "agent-steering",
      authRequired: true,
      cliCommand: "create-run --input examples/coding-run-input.json",
      description: "Create a workflow run directly when a workflow template is already known.",
      notes: ["Use coordinator runs for ambiguous user intent; direct runs are for explicit workflow execution."]
    },
    {
      id: "list-runs",
      method: "GET",
      path: "/runs",
      operationClass: "agent-readable",
      authRequired: true,
      cliCommand: "list-runs",
      description: "List current non-archived runs.",
      notes: ["Use run workspace, audit view, or replay packet for details."]
    },
    {
      id: "run-workspace",
      method: "GET",
      path: "/runs/:id/workspace",
      operationClass: "agent-readable",
      authRequired: true,
      cliCommand: "run-workspace <run-id>",
      description: "Inspect one run as coordinated work with plan, sessions, approvals, artifacts, and audit counts.",
      notes: ["Preferred headless inspection surface for one active run."]
    },
    {
      id: "task-session-details",
      method: "GET",
      path: "/task-sessions/:id",
      operationClass: "agent-readable",
      authRequired: true,
      cliCommand: "get-task-session <task-session-id>",
      description: "Inspect a delegated specialist task session.",
      notes: ["Includes model calls, tool uses, evaluations, artifacts, guidance, and trace slices when available."]
    },
    {
      id: "add-task-guidance",
      method: "POST",
      path: "/task-sessions/:id/guidance",
      operationClass: "agent-steering",
      authRequired: true,
      cliCommand: "add-task-guidance <task-session-id> --instruction \"...\"",
      description: "Append durable steering guidance for the next execution boundary.",
      notes: ["Does not interrupt a running model call and does not approve high-risk work."]
    },
    {
      id: "coordinator-report",
      method: "POST",
      path: "/runs/:id/coordinator-report",
      operationClass: "agent-steering",
      authRequired: true,
      cliCommand: "coordinator-report <run-id>",
      description: "Request and persist a coordinator status report.",
      notes: ["Reports may recommend human review but cannot approve blocked actions."]
    },
    {
      id: "approval-queue",
      method: "GET",
      path: "/approvals/queue",
      operationClass: "agent-readable",
      authRequired: true,
      cliCommand: "approval-queue",
      description: "Inspect pending human approval checkpoints and typed evidence.",
      notes: ["Agents may summarize or route approvals to a human but must not decide them."]
    },
    {
      id: "approve-checkpoint",
      method: "POST",
      path: "/approvals/:id/approve",
      operationClass: "human-only",
      authRequired: true,
      cliCommand: "approve-checkpoint <approval-id>",
      description: "Approve a checkpoint after human evidence review.",
      notes: ["High-risk approvals require actorType=human.", "Repo-write and self-development approvals require evidence, hash, and policy-class review flags."]
    },
    {
      id: "reject-checkpoint",
      method: "POST",
      path: "/approvals/:id/reject",
      operationClass: "human-only",
      authRequired: true,
      cliCommand: "reject-checkpoint <approval-id>",
      description: "Reject a checkpoint and keep the decision auditable.",
      notes: ["Agents may recommend rejection, but the decision endpoint is human-owned."]
    },
    {
      id: "agent-profile-approval",
      method: "POST",
      path: "/agent-profile-changes/:id/approve|reject",
      operationClass: "human-only",
      authRequired: true,
      cliCommand: "approve-agent-profile-change <change-id>",
      description: "Activate or reject profile changes that affect future agent authority.",
      notes: ["Profile activation changes permissions and routing, so it remains human-owned."]
    },
    {
      id: "audit-view",
      method: "GET",
      path: "/runs/:id/audit-view",
      operationClass: "agent-readable",
      authRequired: true,
      cliCommand: "audit-view <run-id>",
      description: "Read the dashboard-ready audit story for a run.",
      notes: ["Use for summaries and review preparation; raw audit export remains available for archival context."]
    },
    {
      id: "replay-packet",
      method: "GET",
      path: "/runs/:id/replay-packet",
      operationClass: "agent-readable",
      authRequired: true,
      cliCommand: "replay-packet <run-id>",
      description: "Read a compact failure/debugging packet for reproduction.",
      notes: ["Useful for headless failure triage before creating a retry or repair follow-up."]
    },
    {
      id: "models-and-providers",
      method: "GET",
      path: "/model-catalog",
      operationClass: "agent-readable",
      authRequired: true,
      cliCommand: "model-catalog",
      description: "Inspect provider/model catalog metadata for routing decisions.",
      notes: ["Use model-routing-preview before changing execution assumptions."]
    },
    {
      id: "routing-policy-mutation",
      method: "POST",
      path: "/model-routing/policies",
      operationClass: "human-only",
      authRequired: true,
      cliCommand: "upsert-model-routing-policy --preferred-provider <provider> --rationale \"...\"",
      description: "Change durable model-routing policy.",
      notes: ["Routing policy can expose data to remote providers; keep mutation human-owned until scoped tokens exist."]
    },
    {
      id: "secret-mutation",
      method: "POST",
      path: "/secrets|/secrets/:id/delete",
      operationClass: "operator-only",
      authRequired: true,
      cliCommand: "set-secret --name \"...\" --kind provider-api-key --value-file ./secret.txt",
      description: "Inspect, create, update, or delete local secret metadata and material.",
      notes: ["Secret metadata, hashes, previews, and status are operator-owned; scoped agent tokens cannot read or mutate them."]
    },
    {
      id: "destructive-run-cleanup",
      method: "POST",
      path: "/runs/:id/delete",
      operationClass: "blocked",
      authRequired: true,
      description: "Delete a local run and workspace state.",
      notes: ["This is destructive cleanup and should not be automated by agents."]
    },
    {
      id: "future-high-risk-connectors",
      method: "N/A",
      path: "purchase|trade|tax-advice|network-device|device-control|general-self-extension",
      operationClass: "blocked",
      authRequired: true,
      description: "Future high-risk connector classes that are represented by policy but not executable.",
      notes: ["No headless client should assume these capabilities exist until dedicated connectors, verifiers, approvals, and audit paths are implemented."]
    }
  ];

  return {
    version: "1.0",
    generatedAt: nowIso(),
    boundarySummary: [
      "Headless agents may create runs, inspect work, request reports, and append steering guidance.",
      "Headless agents may inspect approval queues and typed evidence, but high-risk approval decisions are human-only.",
      "Bearer auth supports an operator token and an optional headless agent token. The agent token is limited to readable and steering operations.",
      "Operator-only endpoints cover secrets, destructive cleanup, restore checks, and local service administration.",
      "Future purchases, trades, tax actions, network/device changes, and broad self-extension remain blocked policy classes."
    ],
    operations,
    humanOnlyActionClasses: [
      "external-write-requires-approval",
      "repo-write-requires-approval",
      "self-extension-requires-approval",
      "network-device-requires-approval",
      "purchase-requires-approval",
      "trade-requires-approval",
      "tax-advice-requires-approval"
    ],
    blockedCapabilityClasses: [
      "network-device-requires-approval",
      "purchase-requires-approval",
      "trade-requires-approval",
      "tax-advice-requires-approval",
      "self-extension-requires-approval"
    ],
    recommendedHeadlessFlow: [
      "Read GET /agent-client/contract or run `npm run cli -- agent-client-contract`.",
      "Create work with `create-coordinator-run` or POST /coordinator/runs.",
      "Inspect progress with command-center, run-workspace, task-session details, artifact-index, audit-view, and replay-packet.",
      "Steer work with add-task-guidance or coordinator messages when needed.",
      "When approvals appear, summarize evidence for the human and wait for a human approve/reject decision."
    ]
  };
}
