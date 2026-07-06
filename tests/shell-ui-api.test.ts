import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

import { createApiServer } from "../src/api/server";
import { SHELL_JS } from "../src/api/ui";
import {
  agentProfileChangeRequestSchema,
  agentProfileRecordSchema,
  automationDefinitionSchema,
  automationDetailsSchema,
  automationPreviewSchema,
  backupManifestSchema,
  modelCatalogEntrySchema,
  modelRoutingPolicySchema,
  modelRoutingPreviewSchema,
  workflowPrimitiveSchema
} from "../src/shared/contracts";
import { createTestBaseDir } from "../test-helpers/coordinator-fixtures";
import { closeServer, listen } from "./http-server-fixture";

test("embedded UI JavaScript is syntactically valid", () => {
  assert.doesNotThrow(() => {
    new vm.Script(SHELL_JS);
  });
});

test("shell active run duration uses current time instead of stale updatedAt", () => {
  class FixedDate extends Date {
    constructor(value?: string | number | Date) {
      super(value ?? "2026-07-05T18:05:00.000Z");
    }

    static now() {
      return Date.parse("2026-07-05T18:05:00.000Z");
    }
  }

  const context: Record<string, any> = {
    assert,
    Date: FixedDate,
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      }
    },
    window: {
      location: {
        href: "http://127.0.0.1:4317/"
      }
    }
  };

  new vm.Script(`${SHELL_JS}
    assert.equal(runDurationLabel({
      status: "running",
      createdAt: "2026-07-05T18:00:00.000Z",
      updatedAt: "2026-07-05T18:00:01.000Z"
    }), "5m 00s");
    assert.equal(runDurationLabel({
      status: "completed",
      createdAt: "2026-07-05T18:00:00.000Z",
      updatedAt: "2026-07-05T18:00:01.000Z"
    }), "1s");
  `).runInNewContext(context);
});

test("shell conversation deep links open the chat view", () => {
  const context: Record<string, any> = {
    assert,
    URL,
    localStorage: {
      getItem(name: string) {
        return name === "agentHarnessShellView" ? "dashboard" : "";
      },
      setItem() {}
    },
    document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      }
    },
    window: {
      location: {
        href: "http://127.0.0.1:4317/?conversationId=conv_deep_link"
      }
    }
  };

  new vm.Script(`${SHELL_JS}
    assert.equal(shellState.view, "chat");
    assert.equal(shellState.conversationId, "conv_deep_link");
  `).runInNewContext(context);
});

test("shell notifications scope run-specific items to the current conversation runs", () => {
  const context: Record<string, any> = {
    assert,
    Date,
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      }
    },
    window: {
      setTimeout,
      clearTimeout
    }
  };

  new vm.Script(`${SHELL_JS}
    shellState.conversationId = "conv-notifications";
    shellState.conversation = {
      session: { activeRunId: "run_current" },
      events: [
        { id: "run-link-current", source: "coordinator", type: "run-link", runId: "run_current", createdAt: "2026-05-21T10:00:00.000Z" }
      ]
    };
    shellState.notificationInbox = {
      notifications: [
        { id: "old-approval", category: "approval", runId: "run_old", status: "unread", severity: "warning", title: "Old approval", detail: "Old run approval", createdAt: "2026-05-21T09:00:00.000Z" },
        { id: "current-approval", category: "approval", runId: "run_current", status: "unread", severity: "warning", title: "Current approval", detail: "Current run approval", createdAt: "2026-05-21T10:01:00.000Z" },
        { id: "old-failure", category: "failure", runId: "run_old", status: "unread", severity: "critical", title: "Old failure", detail: "Old run failed", createdAt: "2026-05-21T09:01:00.000Z" },
        { id: "current-failure", category: "failure", runId: "run_current", status: "unread", severity: "critical", title: "Current failure", detail: "Current run failed", createdAt: "2026-05-21T10:02:00.000Z" }
      ]
    };

    const groups = notificationGroups();
    const approvals = groups.find(function(group) { return group.id === "approvals"; }).items;
    const failures = groups.find(function(group) { return group.id === "failures"; }).items;
    assert.equal(approvals.length, 1);
    assert.equal(failures.length, 1);
    assert.match(approvals[0].title, /Current approval/);
    assert.match(failures[0].title, /Current failure/);
    assert.doesNotMatch(notificationGroupHtml(groups[0]), /Old approval/);
    assert.doesNotMatch(notificationGroupHtml(groups[1]), /Old failure/);
  `).runInNewContext(context);
});

test("shell runtime timeline rolls transient updates until durable milestones", () => {
  const context: Record<string, any> = {
    assert,
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
      document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      }
    },
    window: {
      setTimeout,
      clearTimeout
    }
  };

  new vm.Script(`${SHELL_JS}
    function runtimeEvent(id, kind, status, title) {
      return {
        id,
        conversationId: "conv-roll",
        kind,
        status,
        title,
        summary: title,
        payload: {},
        createdAt: "2026-05-21T10:00:00.000Z"
      };
    }
    shellState.runtimeEventsByConversationId["conv-roll"] = {
      cursor: 4,
      records: [
        { cursor: 1, event: runtimeEvent("tool-start-a", "coordinator.tool.started", "started", "Running repo.read-text") },
        { cursor: 2, event: runtimeEvent("tool-done-a", "coordinator.tool.completed", "completed", "repo.read-text completed") },
        { cursor: 3, event: runtimeEvent("tool-start-b", "coordinator.tool.started", "started", "Running repo.read-text") },
        { cursor: 4, event: runtimeEvent("tool-done-b", "coordinator.tool.completed", "completed", "repo.read-text completed") }
      ]
    };
    assert.deepEqual(
      conversationRuntimeTimelineEvents("conv-roll", null).map(function(event) { return event.id; }),
      ["tool-done-b"]
    );

    shellState.runtimeEventsByConversationId["conv-roll"].records.push(
      { cursor: 5, event: runtimeEvent("plan-created", "coordinator.action_plan.created", "completed", "Plan created") },
      { cursor: 6, event: runtimeEvent("validation-started", "coordinator.validation.started", "started", "Checking plan") },
      { cursor: 7, event: runtimeEvent("validation-failed", "coordinator.validation.failed", "failed", "Validation failed") },
      { cursor: 8, event: runtimeEvent("repair-started", "coordinator.repair.started", "started", "Adjusting plan") },
      { cursor: 9, event: runtimeEvent("repair-completed", "coordinator.repair.completed", "completed", "Plan adjusted") },
      { cursor: 10, event: runtimeEvent("next-tool-started", "coordinator.tool.started", "started", "Running workspace.list") }
    );
    assert.deepEqual(
      conversationRuntimeTimelineEvents("conv-roll", null).map(function(event) { return event.id; }),
      ["plan-created", "repair-completed", "next-tool-started"]
    );
    const html = conversationRuntimeTimelineHtml("conv-roll", null);
    assert.match(html, /conversation-runtime-timeline-shell/);
    assert.match(html, /coordinator-progress-timeline/);
    assert.match(html, /<summary><span>Coordinator progress<\\/span><strong>3<\\/strong><\\/summary>/);
    assert.doesNotMatch(html, /class='message agent system runtime-event/);
    assert.match(html, /class='runtime-event completed'/);
    assert.doesNotMatch(html, /tool-start-a/);
    assert.doesNotMatch(html, /tool-done-b/);
    assert.doesNotMatch(html, /validation-failed/);
    assert.match(html, /plan-created/);
    assert.match(html, /repair-completed/);
    assert.match(html, /next-tool-started/);

    shellState.runtimeEventsByConversationId["conv-recovered-run"] = {
      cursor: 5,
      records: [
        { cursor: 1, event: { ...runtimeEvent("task-failed", "task.failed", "failed", "Agent task failed"), runId: "run_recovered", taskSessionId: "session_failed" } },
        { cursor: 2, event: { ...runtimeEvent("session-failed", "task_session.failed", "failed", "Agent session failed"), runId: "run_recovered", taskSessionId: "session_failed" } },
        { cursor: 3, event: { ...runtimeEvent("verifier-failed", "verifier.failed", "failed", "Verification failed"), runId: "run_recovered", taskSessionId: "session_failed" } },
        { cursor: 4, event: { ...runtimeEvent("verifier-passed", "verifier.passed", "completed", "Verification passed"), runId: "run_recovered", taskSessionId: "session_passed" } },
        { cursor: 5, event: { ...runtimeEvent("approval-waiting", "approval.requested", "blocked", "Waiting for approval"), runId: "run_recovered" } }
      ]
    };
    assert.deepEqual(
      conversationRuntimeTimelineEvents("conv-recovered-run", null).map(function(event) { return event.id; }),
      ["approval-waiting"]
    );

    shellState.runtimeEventsByConversationId["conv-context"] = {
      cursor: 1,
      records: [
        {
          cursor: 1,
          event: {
            id: "context-loaded",
            conversationId: "conv-context",
            runId: "run-context",
            kind: "coordinator.context.loaded",
            status: "completed",
            title: "Context loaded",
            summary: "Loaded 1 project context doc (1 pinned).",
            payload: {
              sourceEventId: "user-context",
              projectContextDocuments: [
                {
                  id: "pctx_fixture",
                  title: "Fixture coordinator rule",
                  includeMode: "pinned",
                  tags: ["CONTEXT-ALPHA"]
                }
              ]
            },
            createdAt: "2026-05-21T10:01:00.000Z"
          }
        }
      ]
    };
    const contextHtml = conversationRuntimeTimelineHtml("conv-context", null);
    assert.match(contextHtml, /conversation-runtime-timeline-shell/);
    assert.doesNotMatch(contextHtml, /conversation-runtime-timeline-shell[^>]*open/);
    assert.doesNotMatch(contextHtml, /runtime-event-chip-row/);
    assert.match(contextHtml, /Context loaded/);
    assert.match(contextHtml, /Fixture coordinator rule/);
    assert.match(contextHtml, /CONTEXT-ALPHA/);
    shellState.chat.openConversationDetailIds = ["conversation-runtime-timeline:conv-context"];
    assert.match(conversationRuntimeTimelineHtml("conv-context", null), /conversation-runtime-timeline-shell[^>]*open/);
    shellState.runtimeEventsByConversationId["conv-context"].records.push({
      cursor: 2,
      event: {
        id: "turn-completed",
        conversationId: "conv-context",
        kind: "coordinator.turn.completed",
        status: "completed",
        title: "Turn completed",
        summary: "Coordinator turn completed.",
        createdAt: "2026-05-21T10:02:00.000Z"
      }
    });
    const refreshedContextHtml = conversationRuntimeTimelineHtml("conv-context", null);
    assert.match(refreshedContextHtml, /conversation-runtime-timeline-shell[^>]*open/);
    assert.match(refreshedContextHtml, /Turn completed/);
    shellState.chat.openConversationDetailIds = [];

    shellState.conversationId = "conv-context";
    shellState.conversation = {
      events: [
        { id: "user-context", source: "user", createdAt: "2026-05-21T10:00:00.000Z" },
        { id: "run-context", source: "coordinator", type: "run-link", runId: "run-context", createdAt: "2026-05-21T10:00:02.000Z" }
      ]
    };
    shellState.workspaceByRunId = {
      "run-context": {
        run: { id: "run-context", status: "running" }
      }
    };
    const activeContextHtml = conversationRuntimeTimelineHtml("conv-context", latestUserTurnBoundary(shellState.conversation.events));
    assert.match(activeContextHtml, /conversation-runtime-timeline-inline/);
    assert.doesNotMatch(activeContextHtml, /Coordinator progress/);
    assert.match(activeContextHtml, /Context loaded/);
    assert.doesNotMatch(activeContextHtml, /conversation-runtime-timeline-shell/);
    assert.doesNotMatch(activeContextHtml, /<summary>/);
    shellState.workspaceByRunId["run-context"].run.status = "failed";
    const terminalContextHtml = conversationRuntimeTimelineHtml("conv-context", latestUserTurnBoundary(shellState.conversation.events));
    assert.match(terminalContextHtml, /conversation-runtime-timeline-shell/);
    assert.doesNotMatch(terminalContextHtml, /conversation-runtime-timeline-inline/);
    assert.doesNotMatch(terminalContextHtml, /conversation-runtime-timeline-shell[^>]*open/);
    shellState.workspaceByRunId["run-context"].run.status = "completed";
    shellState.primaryResultByRunId["run-context"] = {
      path: "final/summary.md",
      label: "Final summary",
      content: "Done."
    };
    const completedRunLinkHtml = messageHtml(shellState.conversation.events[1]);
    assert.match(completedRunLinkHtml, /Run timeline/);
    assert.doesNotMatch(completedRunLinkHtml, /coordinator-progress-timeline/);
    assert.match(completedRunLinkHtml, /Context loaded/);
    const completedConversationTimelineHtml = conversationRuntimeTimelineHtml("conv-context", latestUserTurnBoundary(shellState.conversation.events));
    assert.equal(completedConversationTimelineHtml, "");
    const completedConversationHtml = conversationMessagesWithRuntimeTimelineHtml(
      shellState.conversation.events,
      completedConversationTimelineHtml,
      latestUserTurnBoundary(shellState.conversation.events),
      false
    );
    assert.equal((completedConversationHtml.match(/conversation-runtime-timeline-shell/g) || []).length, 1);
    assert.doesNotMatch(completedConversationHtml, /Coordinator progress/);

    shellState.conversationId = "conv-live-progress";
    shellState.conversation = {
      events: [
        { id: "user-live", source: "user", createdAt: "2026-05-21T10:20:00.000Z" }
      ]
    };
    shellState.coordinatorTurnsByConversationId["conv-live-progress"] = [
      { id: "turn-live", status: "running", updatedAt: new Date().toISOString() }
    ];
    shellState.runtimeEventsByConversationId["conv-live-progress"] = {
      cursor: 2,
      records: [
        { cursor: 1, event: { id: "live-plan", conversationId: "conv-live-progress", kind: "coordinator.action_plan.created", status: "completed", title: "Plan created", summary: "Created a plan.", payload: { sourceEventId: "user-live" }, createdAt: "2026-05-21T10:20:01.000Z" } },
        { cursor: 2, event: { id: "live-repair", conversationId: "conv-live-progress", kind: "coordinator.repair.started", status: "started", title: "Adjusting plan", summary: "I found a stale conversation event reference, so I'm removing that reference and rebuilding the plan.", payload: { sourceEventId: "user-live" }, createdAt: "2026-05-21T10:20:02.000Z" } }
      ]
    };
    const liveProgressHtml = conversationRuntimeTimelineHtml("conv-live-progress", latestUserTurnBoundary(shellState.conversation.events));
    assert.match(liveProgressHtml, /conversation-runtime-timeline-inline/);
    assert.doesNotMatch(liveProgressHtml, /conversation-runtime-timeline-shell/);
    assert.doesNotMatch(liveProgressHtml, /<summary>/);
    assert.doesNotMatch(liveProgressHtml, /steps complete/);
    assert.doesNotMatch(liveProgressHtml, /Coordinator progress/);
    assert.match(liveProgressHtml, /Adjusting plan/);
    assert.match(liveProgressHtml, /stale conversation event reference/);
    assert.match(pendingCoordinatorMessageHtml(), /Adjusting plan/);

    shellState.conversationId = "conv-blocked-turn";
    shellState.conversation = {
      events: [
        { id: "user-blocked", source: "user", createdAt: "2026-05-21T10:25:00.000Z" },
        {
          id: "coordinator-blocked",
          source: "coordinator",
          type: "message",
          content: "I could not execute that plan because it failed validation.\\n\\n- Referenced capability does not exist: single-agent-coding",
          metadata: { coordinatorTurnTranscriptId: "turn-blocked" },
          createdAt: "2026-05-21T10:25:05.000Z"
        }
      ]
    };
    shellState.coordinatorTurnsByConversationId["conv-blocked-turn"] = [
      {
        id: "turn-blocked",
        sourceEventId: "user-blocked",
        status: "blocked",
        toolCalls: [{ name: "workspace.inspectProject" }, { name: "runs.queue" }],
        toolResults: [
          {
            name: "workspace.gitStatus",
            status: "failed",
            summary: "Command failed: git -C /tmp/non-git status --short\\nfatal: not a git repository (or any of the parent directories): .git"
          },
          {
            name: "workspace.gitDiff",
            status: "failed",
            summary: "Command failed: git -C /tmp/non-git diff -- README.md\\nfatal: not a git repository (or any of the parent directories): .git"
          }
        ],
        actionPlan: {
          actions: [{ type: "queue-run" }, { type: "answer" }]
        },
        validationErrors: ["Referenced capability does not exist: single-agent-coding"]
      }
    ];
    shellState.runtimeEventsByConversationId["conv-blocked-turn"] = {
      cursor: 2,
      records: [
        { cursor: 1, event: { id: "blocked-context", conversationId: "conv-blocked-turn", kind: "coordinator.context.loaded", status: "completed", title: "Context loaded", summary: "Loaded context.", payload: { sourceEventId: "user-blocked" }, createdAt: "2026-05-21T10:25:01.000Z" } },
        { cursor: 2, event: { id: "blocked-validation", conversationId: "conv-blocked-turn", kind: "coordinator.validation.failed", status: "failed", title: "Validation failed", summary: "Referenced capability does not exist: single-agent-coding", payload: { sourceEventId: "user-blocked" }, createdAt: "2026-05-21T10:25:04.000Z" } }
      ]
    };
    const blockedTimelineHtml = conversationRuntimeTimelineHtml("conv-blocked-turn", latestUserTurnBoundary(shellState.conversation.events));
    assert.equal(blockedTimelineHtml, "");
    const blockedConversationHtml = conversationMessagesWithRuntimeTimelineHtml(
      shellState.conversation.events,
      blockedTimelineHtml,
      latestUserTurnBoundary(shellState.conversation.events),
      false
    );
    assert.match(blockedConversationHtml, /coordinator-turn-card/);
    assert.match(blockedConversationHtml, /Referenced capability does not exist/);
    assert.match(blockedConversationHtml, /Git status is not applicable for this non-git project/);
    assert.match(blockedConversationHtml, /Workspace diff is not applicable for this non-git project/);
    assert.doesNotMatch(blockedConversationHtml, /fatal: not a git repository/);
    assert.doesNotMatch(blockedConversationHtml, /workspace\\.gitStatus<\\/span><small>failed/);
    assert.doesNotMatch(blockedConversationHtml, /workspace\\.gitDiff<\\/span><small>failed/);
    assert.doesNotMatch(blockedConversationHtml, /Coordinator progress/);
    shellState.conversationId = "conv-live-progress";
    shellState.conversation = {
      events: [
        { id: "user-live", source: "user", createdAt: "2026-05-21T10:20:00.000Z" }
      ]
    };
    const log = {
      innerHTML: "",
      scrollTop: 0,
      scrollHeight: 1000,
      clientHeight: 400,
      addEventListener() {},
      classList: {
        toggle() {}
      },
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      }
    };
    document.getElementById = function(id) {
      return id === "chat-log" ? log : null;
    };
    renderChat();
    assert.equal((log.innerHTML.match(/data-pending-coordinator/g) || []).length, 0);
    assert.equal((log.innerHTML.match(/Adjusting plan/g) || []).length, 1);
    shellState.runtimeEventsByConversationId["conv-live-progress"].records.push(
      { cursor: 3, event: { id: "git-diff", conversationId: "conv-live-progress", kind: "workspace.gitDiff.completed", status: "completed", title: "workspace.gitDiff completed", summary: "Loaded git diff preview.", payload: { sourceEventId: "user-live" }, createdAt: "2026-05-21T10:20:02.500Z" } },
    );
    const liveProgressWorkspaceHtml = conversationRuntimeTimelineHtml("conv-live-progress", latestUserTurnBoundary(shellState.conversation.events));
    assert.match(liveProgressWorkspaceHtml, /Checked workspace changes/);
    assert.doesNotMatch(liveProgressWorkspaceHtml, /Workspace git diff completed/);
    assert.doesNotMatch(liveProgressWorkspaceHtml, /workspace\\.gitDiff completed/);
    shellState.runtimeEventsByConversationId["conv-live-progress"].records.push(
      { cursor: 3, event: { id: "run-queued", conversationId: "conv-live-progress", kind: "run.queued", status: "started", title: "Run queued", summary: "Queued single-agent-coding run run_abc123.", payload: { runId: "run_abc123", sourceEventId: "user-live" }, createdAt: "2026-05-21T10:20:03.000Z" } },
      { cursor: 4, event: { id: "model-started", conversationId: "conv-live-progress", runId: "run_abc123", kind: "model.call.started", status: "started", title: "Model call started: coding-implementation-branch", summary: "codex / gpt-5.4-mini", payload: { promptKind: "coding-implementation-branch", provider: "codex", model: "gpt-5.4-mini", sourceEventId: "user-live" }, createdAt: "2026-05-21T10:20:04.000Z" } }
    );
    const liveProgressSanitizedHtml = conversationRuntimeTimelineHtml("conv-live-progress", latestUserTurnBoundary(shellState.conversation.events));
    assert.doesNotMatch(liveProgressSanitizedHtml, /steps complete/);
    assert.match(liveProgressSanitizedHtml, /A workflow run was queued/);
    assert.match(liveProgressSanitizedHtml, /Drafting code changes/);
    assert.doesNotMatch(liveProgressSanitizedHtml, /run_abc123/);
    assert.doesNotMatch(liveProgressSanitizedHtml, /codex \\/ gpt-5\\.4-mini/);
    assert.doesNotMatch(liveProgressSanitizedHtml, /coding-implementation-branch/);
    shellState.runtimeEventsByConversationId["conv-live-progress"].records = [
      { cursor: 5, event: { id: "research-run-queued", conversationId: "conv-live-progress", kind: "run.queued", status: "started", title: "Run queued", summary: "Queued research-memo run run_research.", payload: { runId: "run_research", workflowTemplateId: "research-memo", sourceEventId: "user-live", statusEvent: { schemaVersion: "aegis.runtime-status.v1", source: "workflow", phase: "queue", state: "started", label: "Run queued", detail: "A coding run was queued.", rawKind: "run.queued" } }, createdAt: "2026-05-21T10:20:05.000Z" } }
    ];
    const researchRunQueuedHtml = conversationRuntimeTimelineHtml("conv-live-progress", latestUserTurnBoundary(shellState.conversation.events));
    assert.match(researchRunQueuedHtml, /A research-memo workflow run was queued/);
    assert.doesNotMatch(researchRunQueuedHtml, /coding run/);
    const contextLoadedDefaultHtml = conversationRuntimeEventHtml({
      id: "context-loaded-raw-payload",
      conversationId: "conv-live-progress",
      kind: "coordinator.context.loaded",
      status: "completed",
      title: "Context loaded",
      summary: "Loaded context.",
      payload: {
        sourceEventId: "user-live",
        projectContextDocuments: [],
        statusEvent: {
          schemaVersion: "aegis.runtime-status.v1",
          state: "completed",
          label: "Context loaded",
          detail: "Project context loaded.",
          rawKind: "coordinator.context.loaded"
        }
      },
      createdAt: "2026-05-21T10:20:04.100Z"
    });
    assert.match(contextLoadedDefaultHtml, /Context loaded/);
    assert.doesNotMatch(contextLoadedDefaultHtml, /<summary>Details<\\/summary>/);
    assert.doesNotMatch(contextLoadedDefaultHtml, /projectContextDocuments/);
    const runtimeVerifierStartedHtml = conversationRuntimeEventHtml({
      id: "runtime-started",
      kind: "coordinator.tool.started",
      status: "started",
      title: "Running runtime.verify-local-app",
      summary: "I'm running runtime.verify-local-app.",
      payload: { toolCall: { name: "runtime.verify-local-app" } },
      createdAt: "2026-05-21T10:20:04.250Z"
    }, { showDetails: false });
    assert.match(runtimeVerifierStartedHtml, /Verifying local runtime/);
    assert.match(runtimeVerifierStartedHtml, /Checking local service startup, loopback health probes, and cleanup/);
    assert.doesNotMatch(runtimeVerifierStartedHtml, /runtime\\.verify-local-app/);
    const runtimeVerifierCompletedHtml = conversationRuntimeEventHtml({
      id: "runtime-completed",
      kind: "coordinator.tool.completed",
      status: "completed",
      title: "runtime.verify-local-app completed",
      summary: "Runtime verification passed across 2 step(s).",
      payload: { name: "runtime.verify-local-app" },
      createdAt: "2026-05-21T10:20:04.300Z"
    }, { showDetails: false });
    assert.match(runtimeVerifierCompletedHtml, /Runtime verification complete/);
    assert.match(runtimeVerifierCompletedHtml, /Runtime verification passed across 2 step/);
    assert.doesNotMatch(runtimeVerifierCompletedHtml, /runtime\\.verify-local-app/);
    const runtimeVerifierBlockedHtml = conversationRuntimeEventHtml({
      id: "runtime-blocked",
      kind: "coordinator.tool.completed",
      status: "completed",
      title: "runtime.verify-local-app completed",
      summary: "Runtime verification blocked: health probe target must be loopback or localhost.",
      payload: { name: "runtime.verify-local-app", resultStatus: "blocked" },
      createdAt: "2026-05-21T10:20:04.350Z"
    }, { showDetails: false });
    assert.match(runtimeVerifierBlockedHtml, /class='runtime-event blocked'/);
    assert.match(runtimeVerifierBlockedHtml, /Runtime verification blocked/);
    assert.doesNotMatch(runtimeVerifierBlockedHtml, /Runtime verification complete/);
    const browserInspectionFailedHtml = conversationRuntimeEventHtml({
      id: "browser-failed",
      kind: "coordinator.tool.completed",
      status: "failed",
      title: "browser.capture-page failed",
      summary: "Browser process crashed before screenshot capture.",
      payload: { name: "browser.capture-page", error: "Chrome exited unexpectedly" },
      createdAt: "2026-05-21T10:20:04.400Z"
    }, { showDetails: false });
    assert.match(browserInspectionFailedHtml, /Browser inspection failed/);
    assert.match(browserInspectionFailedHtml, /Browser process crashed before screenshot capture/);
    assert.doesNotMatch(browserInspectionFailedHtml, /browser\\.capture-page/);
    const contractRuntimeHtml = conversationRuntimeEventHtml({
      id: "contract-runtime",
      kind: "coordinator.tool.completed",
      status: "completed",
      title: "runtime.verify-local-app completed",
      summary: "raw runtime.verify-local-app text",
      payload: {
        statusEvent: {
          schemaVersion: "aegis.runtime-status.v1",
          source: "runtime",
          phase: "runtime-verification",
          state: "completed",
          label: "Local runtime verified",
          detail: "2 health probes passed.",
          target: "http://127.0.0.1:4317/health",
          rawKind: "coordinator.tool.completed"
        }
      },
      createdAt: "2026-05-21T10:20:04.450Z"
    }, { showDetails: false });
    assert.match(contractRuntimeHtml, /Local runtime verified/);
    assert.match(contractRuntimeHtml, /2 health probes passed/);
    assert.doesNotMatch(contractRuntimeHtml, /runtime\\.verify-local-app/);
    assert.doesNotMatch(contractRuntimeHtml, /raw runtime/);
    const gitDiffRuntimeHtml = conversationRuntimeEventHtml({
      id: "git-diff-contract",
      kind: "coordinator.tool.completed",
      status: "completed",
      title: "workspace.gitDiff completed",
      summary: "Loaded git diff preview.",
      payload: {
        name: "workspace.gitDiff",
        statusEvent: {
          schemaVersion: "aegis.runtime-status.v1",
          source: "tool",
          phase: "tool",
          state: "completed",
          label: "Workspace git diff completed",
          rawKind: "coordinator.tool.completed"
        }
      },
      createdAt: "2026-05-21T10:20:04.475Z"
    }, { showDetails: false });
    assert.match(gitDiffRuntimeHtml, /Checked workspace changes/);
    assert.doesNotMatch(gitDiffRuntimeHtml, /Workspace git diff completed/);
    const historicalPatchRuntimeHtml = conversationRuntimeEventHtml({
      id: "legacy-finalize-job",
      kind: "job.started",
      status: "started",
      title: "Started finalize job",
      summary: "Attempt 1 is running.",
      payload: {
        payload: { stage: "finalize", attempt: 1 },
        statusEvent: {
          schemaVersion: "aegis.runtime-status.v1",
          source: "workflow",
          phase: "job",
          state: "started",
          label: "Worker job started",
          detail: "Attempt 1 is running.",
          rawKind: "job.started"
        }
      },
      createdAt: "2026-05-21T10:20:04.490Z"
    }, { showDetails: false });
    assert.match(historicalPatchRuntimeHtml, /Applying approved patch/);
    assert.match(historicalPatchRuntimeHtml, /Applying the approved patch/);
    assert.doesNotMatch(historicalPatchRuntimeHtml, /Attempt 1 is running/);
    assert.doesNotMatch(historicalPatchRuntimeHtml, /Worker job started/);
    shellState.runtimeEventsByConversationId["conv-live-progress"].records.push(
      { cursor: 5, event: { id: "expected-artifact-miss", conversationId: "conv-live-progress", runId: "run_abc123", kind: "tool.failed", status: "failed", title: "Tool failed: workspace.read-artifact", summary: "ENOENT: no such file or directory, realpath '/tmp/run/work/proposed-edits.json'", payload: { sourceEventId: "user-live", payload: { tool: "workspace.read-artifact", target: "work/proposed-edits.json", error: "ENOENT: no such file or directory" } }, createdAt: "2026-05-21T10:20:04.500Z" } },
    );
    const liveProgressNoisyFailureHtml = conversationRuntimeTimelineHtml("conv-live-progress", latestUserTurnBoundary(shellState.conversation.events));
    assert.doesNotMatch(liveProgressNoisyFailureHtml, /expected-artifact-miss/);
    assert.doesNotMatch(liveProgressNoisyFailureHtml, /work\\/proposed-edits\\.json/);
    shellState.runtimeEventsByConversationId["conv-live-progress"].records.push(
      { cursor: 6, event: { id: "missing-file-probe", conversationId: "conv-live-progress", runId: "run_abc123", kind: "tool.failed", status: "failed", title: "Tool failed: repo.read-text", summary: "ENOENT", payload: { sourceEventId: "user-live", payload: { tool: "repo.read-text", target: "tsconfig.json", error: "ENOENT" }, statusEvent: { schemaVersion: "aegis.runtime-status.v1", source: "tool", phase: "tool", state: "failed", label: "Repo read text failed", detail: "ENOENT", rawKind: "tool.failed" } }, createdAt: "2026-05-21T10:20:05.000Z" } }
    );
    const liveProgressMissingFileHtml = conversationRuntimeTimelineHtml("conv-live-progress", latestUserTurnBoundary(shellState.conversation.events));
    assert.match(liveProgressMissingFileHtml, /class='runtime-event info'/);
    assert.match(liveProgressMissingFileHtml, /File not found: tsconfig\\.json/);
    assert.doesNotMatch(liveProgressMissingFileHtml, /Repo read text failed/);
    assert.doesNotMatch(liveProgressMissingFileHtml, /class='runtime-event failed'/);
    shellState.runtimeEventsByConversationId["conv-live-progress"].records.push(
      { cursor: 7, event: { id: "missing-list-probe", conversationId: "conv-live-progress", runId: "run_abc123", kind: "tool.failed", status: "failed", title: "Tool failed: repo.list-files", summary: "ENOENT", payload: { sourceEventId: "user-live", payload: { tool: "repo.list-files", target: "examples", error: "ENOENT: no such file or directory" } }, createdAt: "2026-05-21T10:20:05.500Z" } }
    );
    const liveProgressMissingListHtml = conversationRuntimeTimelineHtml("conv-live-progress", latestUserTurnBoundary(shellState.conversation.events));
    assert.match(liveProgressMissingListHtml, /class='runtime-event info'/);
    assert.match(liveProgressMissingListHtml, /File not found: examples/);
    assert.doesNotMatch(liveProgressMissingListHtml, /class='runtime-event failed'/);
    shellState.runtimeEventsByConversationId["conv-live-progress"].records.push(
      { cursor: 8, event: { id: "tool-failed", conversationId: "conv-live-progress", runId: "run_abc123", kind: "tool.failed", status: "failed", title: "Tool failed: repo.run-check", summary: "npm test exited 1", payload: { sourceEventId: "user-live", payload: { tool: "repo.run-check", target: "npm test", error: "exit 1" } }, createdAt: "2026-05-21T10:20:06.000Z" } }
    );
    const liveProgressFailedHtml = conversationRuntimeTimelineHtml("conv-live-progress", latestUserTurnBoundary(shellState.conversation.events));
    assert.doesNotMatch(liveProgressFailedHtml, /steps complete/);
    assert.match(liveProgressFailedHtml, /class='runtime-event failed'/);

    shellState.conversationId = "conv-tail-runtime";
    shellState.conversation = {
      events: [
        { id: "user-tail", source: "user", createdAt: "2026-05-21T10:30:00.000Z" }
      ]
    };
    shellState.coordinatorTurnsByConversationId["conv-tail-runtime"] = [];
    shellState.runtimeEventsByConversationId["conv-tail-runtime"] = {
      cursor: 1,
      records: [
        { cursor: 1, event: { id: "tail-context", conversationId: "conv-tail-runtime", kind: "coordinator.context.loaded", status: "completed", title: "Context loaded", summary: "Loaded context.", payload: { sourceEventId: "user-tail" }, createdAt: "2026-05-21T10:30:01.000Z" } }
      ]
    };
    const tailRuntimeHtml = conversationRuntimeTimelineHtml("conv-tail-runtime", latestUserTurnBoundary(shellState.conversation.events));
    assert.match(tailRuntimeHtml, /conversation-runtime-timeline-inline/);
    assert.doesNotMatch(tailRuntimeHtml, /steps complete/);
    assert.doesNotMatch(tailRuntimeHtml, /conversation-runtime-timeline-shell/);
    assert.doesNotMatch(tailRuntimeHtml, /Coordinator progress/);
    const handoffPendingHtml = pendingCoordinatorMessageHtml();
    assert.doesNotMatch(handoffPendingHtml, /Applying approved patch/);
    assert.doesNotMatch(handoffPendingHtml, /Attempt 1 is running/);

    shellState.conversationId = "conv-multi";
    shellState.conversation = {
      events: [
        { id: "user-old", source: "user", createdAt: "2026-05-21T10:00:00.000Z" },
        { id: "run-link-old", source: "coordinator", runId: "run-old", createdAt: "2026-05-21T10:00:01.000Z" },
        { id: "user-new", source: "user", createdAt: "2026-05-21T10:10:00.000Z" },
        { id: "run-link-new", source: "coordinator", runId: "run-new", createdAt: "2026-05-21T10:10:01.000Z" }
      ]
    };
    shellState.runtimeEventsByConversationId["conv-multi"] = {
      cursor: 3,
      records: [
        { cursor: 1, event: { id: "old-run", conversationId: "conv-multi", runId: "run-old", kind: "coordinator.run.queued", status: "started", title: "Old run queued", payload: { sourceEventId: "user-old" }, createdAt: "2026-05-21T10:00:02.000Z" } },
        { cursor: 2, event: { id: "old-generic", conversationId: "conv-multi", kind: "coordinator.action_plan.created", status: "completed", title: "Old plan created", payload: { sourceEventId: "user-old" }, createdAt: "2026-05-21T10:00:03.000Z" } },
        { cursor: 3, event: { id: "new-generic", conversationId: "conv-multi", kind: "coordinator.action_plan.created", status: "completed", title: "New plan created", payload: { sourceEventId: "user-new" }, createdAt: "2026-05-21T10:10:02.000Z" } }
      ]
    };
    const oldRunTimeline = runRuntimeTimelineHtml("run-old", userTurnBoundaryForConversationEvent(shellState.conversation.events[1]));
    assert.match(oldRunTimeline, /old-generic/);
    assert.doesNotMatch(oldRunTimeline, /new-generic/);
  `).runInNewContext(context);
});

test("shell keeps thinking visible after a user message is accepted but before progress starts", () => {
  const context: Record<string, any> = {
    assert,
    Date,
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      }
    },
    window: {
      setTimeout,
      clearTimeout
    }
  };

  new vm.Script(`${SHELL_JS}
    shellState.conversationId = "conv-awaiting";
    shellState.conversation = {
      events: [
        {
          id: "user-awaiting",
          source: "user",
          type: "message",
          content: "Run the coding task.",
          createdAt: new Date().toISOString()
        }
      ]
    };
    assert.match(pendingCoordinatorMessageHtml(), /Thinking/);
    assert.match(pendingCoordinatorMessageHtml(), /thinking-indicator/);
    assert.match(pendingCoordinatorMessageHtml(), /pending-status-body/);
    shellState.runtimeEventsByConversationId["conv-awaiting"] = {
      cursor: 1,
      records: [
        {
          cursor: 1,
          event: {
            id: "plan-started",
            conversationId: "conv-awaiting",
            kind: "coordinator.action_plan.created",
            status: "completed",
            title: "Plan created",
            summary: "Created a plan.",
            payload: { sourceEventId: "user-awaiting" },
            createdAt: new Date().toISOString()
          }
        }
      ]
    };
    assert.match(pendingCoordinatorMessageHtml(), /Thinking/);
    shellState.runtimeEventsByConversationId["conv-awaiting"].records.push({
      cursor: 2,
      event: {
        id: "model-started",
        conversationId: "conv-awaiting",
        kind: "coordinator.model.started",
        status: "started",
        title: "Model call started",
        summary: "Calling coordinator model.",
        payload: { sourceEventId: "user-awaiting" },
        createdAt: new Date().toISOString()
      }
    });
    assert.match(pendingCoordinatorMessageHtml(), /Working/);
    shellState.runtimeEventsByConversationId["conv-awaiting"].records.push({
      cursor: 3,
      event: {
        id: "git-diff-completed",
        conversationId: "conv-awaiting",
        kind: "coordinator.tool.completed",
        status: "completed",
        title: "workspace.gitDiff completed",
        summary: "Loaded git diff preview.",
        payload: { sourceEventId: "user-awaiting" },
        createdAt: new Date().toISOString()
      }
    });
    assert.match(pendingCoordinatorMessageHtml(), /Thinking/);
  `).runInNewContext(context);
});

test("shell live status reducer selects one authoritative active status", () => {
  const context: Record<string, any> = {
    assert,
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      }
    },
    window: {
      setTimeout,
      clearTimeout
    }
  };

  new vm.Script(`${SHELL_JS}
    const createdAt = new Date().toISOString();
    shellState.conversationId = "conv-live-status";
    shellState.conversation = {
      session: {},
      events: [
        {
          id: "user-live-status",
          source: "user",
          type: "message",
          content: "Make a small repo change.",
          createdAt
        }
      ]
    };
    shellState.coordinatorTurnsByConversationId["conv-live-status"] = [{
      id: "turn-live-status",
      status: "running",
      sourceEventId: "user-live-status",
      updatedAt: createdAt,
      toolCalls: []
    }];
    shellState.runtimeEventsByConversationId["conv-live-status"] = {
      cursor: 1,
      records: [
        {
          cursor: 1,
          event: {
            id: "inspect-started",
            conversationId: "conv-live-status",
            kind: "coordinator.tool.started",
            status: "started",
            title: "coordinator.tool.started",
            summary: "workspace.gitStatus",
            payload: {
              sourceEventId: "user-live-status",
              statusEvent: {
                schemaVersion: "aegis.runtime-status.v1",
                label: "Inspecting request",
                detail: "Checking git state before planning.",
                state: "started"
              }
            },
            createdAt
          }
        }
      ]
    };
    assert.match(pendingCoordinatorMessageHtml(), /Inspecting request/);
    assert.match(pendingCoordinatorMessageHtml(), /Checking git state/);

    shellState.conversation.session.activeRunId = "run_live_status";
    shellState.workspaceByRunId.run_live_status = {
      run: { id: "run_live_status", status: "running", workflowTemplateId: "single-agent-coding" },
      summary: { latestModelCall: { status: "running", promptKind: "coding-implementation" } },
      progress: { taskSessions: { completed: 0, total: 1 } },
      taskSessions: []
    };
    assert.match(pendingCoordinatorMessageHtml(), /Drafting code changes/);
    assert.doesNotMatch(pendingCoordinatorMessageHtml(), /Inspecting request/);

    shellState.commandCenter = {
      activeRuns: [{
        run: { id: "run_live_status", status: "running" },
        humanFeedback: {
          status: "running",
          title: "Run in progress",
          summary: "Command-center contract detail.",
          nextAction: "",
          statusEvent: {
            schemaVersion: "aegis.runtime-status.v1",
            source: "workflow",
            phase: "run",
            state: "started",
            label: "Coordinating run",
            detail: "Command-center contract detail.",
            runId: "run_live_status"
          },
          artifactLinks: [],
          taskSessionIds: []
        }
      }]
    };
    shellState.workspaceByRunId.run_live_status.summary.latestModelCall.status = "completed";
    assert.match(pendingCoordinatorMessageHtml(), /Coordinating run/);
    assert.match(pendingCoordinatorMessageHtml(), /Command-center contract detail/);
    assert.doesNotMatch(pendingCoordinatorMessageHtml(), /Agent is working/);
    assert.doesNotMatch(pendingCoordinatorMessageHtml(), /Inspecting request/);

    shellState.workspaceByRunId.run_live_status.run.status = "waiting_for_approval";
    shellState.workspaceByRunId.run_live_status.approvals = [{ id: "approval-live-status", status: "pending", runId: "run_live_status" }];
    shellState.commandCenter.activeRuns[0].humanFeedback.status = "needs-approval";
    shellState.commandCenter.activeRuns[0].humanFeedback.statusEvent = {
      schemaVersion: "aegis.runtime-status.v1",
      source: "approval",
      phase: "approval",
      state: "blocked",
      label: "Waiting for approval",
      detail: "Review the requested file changes before this run can continue.",
      runId: "run_live_status"
    };
    assert.match(pendingCoordinatorMessageHtml(), /Waiting for approval/);
    assert.match(pendingCoordinatorMessageHtml(), /Review the requested file changes/);

    shellState.workspaceByRunId.run_live_status.run.status = "completed";
    shellState.workspaceByRunId.run_live_status.approvals = [];
    shellState.commandCenter.activeRuns = [];
    shellState.runtimeEventsByConversationId["conv-live-status"].records.push({
      cursor: 2,
      event: {
        id: "legacy-finalize-status",
        conversationId: "conv-live-status",
        runId: "run_live_status",
        kind: "job.started",
        status: "started",
        title: "Started finalize job",
        summary: "Attempt 1 is running.",
        payload: {
          sourceEventId: "user-live-status",
          payload: { stage: "finalize", attempt: 1 },
          statusEvent: {
            schemaVersion: "aegis.runtime-status.v1",
            source: "workflow",
            phase: "job",
            state: "started",
            label: "Worker job started",
            detail: "Attempt 1 is running.",
            runId: "run_live_status",
            rawKind: "job.started"
          }
        },
        createdAt
      }
    });
    const applyingHtml = pendingCoordinatorMessageHtml();
    assert.match(applyingHtml, /Applying approved patch/);
    assert.doesNotMatch(applyingHtml, /Applying the approved patch/);
    assert.doesNotMatch(applyingHtml, /Attempt 1 is running/);
    shellState.conversation.events.push({
      id: "run-link-live-status",
      source: "coordinator",
      type: "run-link",
      runId: "run_live_status",
      createdAt
    });
    const staleAfterRunCardTimelineHtml = conversationRuntimeTimelineHtml("conv-live-status", latestUserTurnBoundary(shellState.conversation.events));
    assert.doesNotMatch(staleAfterRunCardTimelineHtml, /Applying approved patch/);
    assert.doesNotMatch(staleAfterRunCardTimelineHtml, /Attempt 1 is running/);
    const completedHandoffPendingHtml = pendingCoordinatorMessageHtml();
    assert.doesNotMatch(completedHandoffPendingHtml, /Applying approved patch/);
    assert.doesNotMatch(completedHandoffPendingHtml, /Attempt 1 is running/);
    shellState.missingRunIds = ["run_live_status"];
    shellState.coordinatorTurnsByConversationId["conv-live-status"] = [];
    const missingRunTimelineHtml = conversationRuntimeTimelineHtml("conv-live-status", latestUserTurnBoundary(shellState.conversation.events));
    assert.doesNotMatch(missingRunTimelineHtml, /Applying approved patch/);
    assert.doesNotMatch(missingRunTimelineHtml, /Attempt 1 is running/);
    const missingRunPendingHtml = pendingCoordinatorMessageHtml();
    assert.doesNotMatch(missingRunPendingHtml, /Applying approved patch/);
    assert.doesNotMatch(missingRunPendingHtml, /Attempt 1 is running/);
    shellState.missingRunIds = [];

    shellState.workspaceByRunId.run_live_status.run.status = "completed";
    shellState.workspaceByRunId.run_live_status.approvals = [];
    shellState.runtimeEventsByConversationId["conv-live-status"].records.push({
      cursor: 3,
      event: {
        id: "handoff-completed",
        conversationId: "conv-live-status",
        runId: "run_live_status",
        kind: "coordinator.handoff.completed",
        status: "completed",
        title: "Run summary ready",
        summary: "Final summary is ready.",
        payload: { sourceEventId: "user-live-status" },
        createdAt
      }
    });
    assert.equal(pendingCoordinatorMessageHtml(), "");
  `).runInNewContext(context);
});

test("shell composer footer shows active run token usage with file counts", () => {
  const elements: Record<string, any> = {
    "composer-git-status": {
      hidden: true,
      innerHTML: ""
    }
  };
  const context: Record<string, any> = {
    assert,
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      },
      getElementById(id: string) {
        return elements[id] || null;
      }
    },
    window: {
      setTimeout,
      clearTimeout
    }
  };

  new vm.Script(`${SHELL_JS}
    shellState.conversationId = "conv-token-footer";
    shellState.conversation = {
      session: {
        id: "conv-token-footer",
        activeRunId: "run_token_footer"
      },
      events: []
    };
    shellState.chat.gitStatus = {
      isGit: true,
      branch: "main",
      changedFiles: 2,
      additions: 108,
      deletions: 34
    };
    shellState.workspaceByRunId.run_token_footer = {
      run: { id: "run_token_footer", status: "running" },
      runtimeEvidence: {
        modelSessions: {
          usage: {
            knownCalls: 2,
            unknownCalls: 1,
            inputTokens: 1200,
            outputTokens: 345,
            cachedInputTokens: 100,
            totalTokens: 1545
          }
        }
      }
    };
    renderComposerGitStatus();
    const target = document.getElementById("composer-git-status");
    assert.equal(target.hidden, false);
    assert.match(target.innerHTML, /2 files/);
    assert.match(target.innerHTML, /\\+108/);
    assert.match(target.innerHTML, /-34/);
    assert.match(target.innerHTML, /Tokens used 1,545/);
    assert.match(target.innerHTML, /1,200 input/);
    assert.match(target.innerHTML, /345 output/);
    assert.match(target.innerHTML, /1 unknown call/);
    shellState.conversation.session.activeRunId = "run_unknown_token_footer";
    shellState.workspaceByRunId.run_unknown_token_footer = {
      run: { id: "run_unknown_token_footer", status: "running" },
      runtimeEvidence: {
        modelSessions: {
          usage: {
            knownCalls: 0,
            unknownCalls: 2
          }
        }
      }
    };
    renderComposerGitStatus();
    assert.match(target.innerHTML, /Calculating Tokens/);
    assert.match(target.innerHTML, /2 unknown calls/);
    assert.doesNotMatch(target.innerHTML, /Tokens used 0/);
    shellState.workspaceByRunId.run_unknown_token_footer.run.status = "canceled";
    renderComposerGitStatus();
    assert.match(target.innerHTML, /Token usage unavailable/);
    assert.doesNotMatch(target.innerHTML, /Calculating Tokens/);
    assert.doesNotMatch(target.innerHTML, /Tokens unknown/);
  `).runInNewContext(context);
});

test("shell run DOM refresh keeps completed turn cards suppressed", () => {
  const body = {
    innerHTML: ""
  };
  const log = {
    querySelector(selector: string) {
      return selector.includes("data-run-message-body-id") ? body : null;
    },
    querySelectorAll() {
      return [];
    },
    contains() {
      return false;
    }
  };
  const context: Record<string, any> = {
    assert,
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      addEventListener() {},
      getElementById(id: string) {
        return id === "chat-log" ? log : null;
      },
      body: {
        addEventListener() {}
      }
    },
      window: {
      getSelection() {
        return null;
      }
    }
  };

  new vm.Script(`${SHELL_JS}
    shellState.conversationId = "conv-patch";
    shellState.conversation = {
      session: {},
      events: [{
        id: "evt-run",
        source: "coordinator",
        type: "run-link",
        runId: "run-patch",
        content: "Finished the run.",
        metadata: { coordinatorTurnTranscriptId: "turn-patch" }
      }]
    };
    shellState.coordinatorTurnsByConversationId["conv-patch"] = [{
      id: "turn-patch",
      status: "completed",
      actionPlan: { actions: [] },
      toolCalls: [],
      toolResults: [],
      validationErrors: [],
      gitOperations: []
    }];
    shellState.commandCenter = {
      activeRuns: [{
        run: { id: "run-patch" },
        humanFeedback: {
          status: "completed",
          summary: "Run completed.",
          nextAction: "No next action.",
          artifactLinks: []
        }
      }]
    };
    shellState.primaryResultByRunId["run-patch"] = {
      path: "work/result.md",
      label: "work/result.md",
      content: "# Done"
    };
    patchRunDom("run-patch");
  `).runInNewContext(context);
  assert.match(body.innerHTML, /Done/);
  assert.doesNotMatch(body.innerHTML, /coordinator-turn-card/);
});

test("shell run DOM refresh does not duplicate active file change cards", () => {
  const body = {
    innerHTML: ""
  };
  const log = {
    querySelector(selector: string) {
      return selector.includes("data-run-message-body-id") ? body : null;
    },
    querySelectorAll() {
      return [];
    },
    contains() {
      return false;
    }
  };
  const context: Record<string, any> = {
    assert,
    body,
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      addEventListener() {},
      getElementById(id: string) {
        return id === "chat-log" ? log : null;
      },
      body: {
        addEventListener() {}
      }
    },
    window: {
      getSelection() {
        return null;
      }
    }
  };

  new vm.Script(`${SHELL_JS}
    shellState.conversationId = "conv-active-patch";
    shellState.conversation = {
      session: {},
      events: [{
        id: "evt-active-patch",
        source: "coordinator",
        type: "run-link",
        runId: "run-active-patch",
        content: "1 agent running."
      }]
    };
    shellState.workspaceByRunId["run-active-patch"] = {
      run: { id: "run-active-patch", status: "running", workflowTemplateId: "single-agent-coding" },
      runtimeEvidence: {
        worktree: {
          fileChanges: [
            { path: "README.md", additions: 4, deletions: 0, status: "proposed" },
            { path: "src/ticket-prioritizer.js", additions: 8, deletions: 0, status: "proposed" }
          ]
        }
      },
      artifacts: { index: [{ path: "work/proposed-diff.patch", label: "Proposed Diff", purpose: "approval-bundle" }] },
      progress: { taskSessions: {} },
      taskSessions: [{
        session: { id: "coding-active-patch", runId: "run-active-patch", taskId: "task-coding", role: "coding-agent", status: "running", objective: "Edit files", artifactPaths: [] },
        eventStream: [{ type: "model.called", payload: { promptKind: "coding-implementation-branch", provider: "codex", model: "gpt-5.4-mini" } }],
        modelCalls: []
      }]
    };
    shellState.commandCenter = {
      activeRuns: [{
        run: { id: "run-active-patch", status: "running" },
        humanFeedback: {
          status: "running",
          summary: "1 agent running.",
          nextAction: "",
          artifactLinks: []
        }
      }]
    };
    const existingOuterChangeCard = runFileChangesCardHtml(aggregateRunFileChanges("run-active-patch", {}), "run-active-patch");
    patchRunDom("run-active-patch");
    assert.doesNotMatch(body.innerHTML, /Changed 2 files/);
    assert.equal(((body.innerHTML + existingOuterChangeCard).match(/Changed 2 files/g) || []).length, 1);
  `).runInNewContext(context);
});

test("shell run DOM refresh removes stale active file card when approval renders", () => {
  const context: Record<string, any> = {
    assert,
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      }
    }
  };

  new vm.Script(`${SHELL_JS}
    const staleCard = {
      removed: false,
      classList: {
        contains(name) {
          return name === "run-file-changes" || name === "compact-work-summary";
        }
      },
      remove() {
        this.removed = true;
      }
    };
    const approvalBodyChild = {
      removed: false,
      classList: {
        contains(name) {
          return name === "run-file-changes" || name === "approval-review-file-links";
        }
      },
      remove() {
        this.removed = true;
      }
    };
    const article = {
      children: [approvalBodyChild, staleCard]
    };
    removeStaleRunMessageChangeCards(article);
    assert.equal(staleCard.removed, true);
    assert.equal(approvalBodyChild.removed, false);
  `).runInNewContext(context);
});

test("shell approvals inspector renders inline approval decisions", () => {
  const context: Record<string, any> = {
    assert,
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      }
    },
    window: {
      setTimeout,
      clearTimeout
    }
  };

  new vm.Script(`${SHELL_JS}
    const approval = {
      id: "approval-inline",
      runId: "run-inline",
      actionType: "repo-write",
      actionClass: "write-to-workspace",
      riskLevel: "high",
      reason: "Review patch before applying.",
      status: "pending",
      timestamps: { requestedAt: "2026-05-21T10:00:00.000Z" },
      evidence: {
        fileCount: 2,
        patchBundleHash: "abcdef1234567890",
        patchArtifact: "work/proposed-diff.patch",
        scopeReportArtifact: "evals/repo-write-scope.json",
        files: [
          { path: "src/app.ts", operation: "modify" },
          { path: "README.md", operation: "modify" }
        ]
      }
    };
    const entries = inspectorApprovalEntries("run-inline", {
      run: { id: "run-inline", displayName: "Inline approval run" }
    }, [approval], []);
    const html = inspectorApprovalPanelBodyHtml(entries);
    assert.match(html, /data-approval-decision='approve'/);
    assert.match(html, /data-approval-decision='reject'/);
    assert.match(html, /data-file-change-run-id='run-inline'/);
    assert.match(html, /data-file-change-path='src\\/app\\.ts'/);
    assert.match(html, /src\\/app\\.ts/);
    assert.match(html, /README\\.md/);
    assert.match(html, /work\\/proposed-diff\\.patch/);
    assert.match(html, /View full diff/);
    assert.doesNotMatch(html, />Review</);
    assert.doesNotMatch(html, />Scope</);
    assert.doesNotMatch(html, /data-open-shell-view='notifications'/);

    shellState.workspaceByRunId = {};
    shellState.conversation = {
      events: [{ runId: "run-old" }, { runId: "run-later" }],
      session: {}
    };
    shellState.approvalQueue = {
      pending: [{
        approval: { ...approval, id: "approval-later", runId: "run-later" },
        run: { id: "run-later", displayName: "Later pending approval run" }
      }]
    };
    assert.equal(currentInspectorApprovalRunId("run-old"), "run-later");
    const laterEntries = inspectorApprovalEntries(currentInspectorApprovalRunId("run-old"), null, [], shellState.approvalQueue.pending);
    assert.equal(laterEntries.length, 1);
    assert.equal(laterEntries[0].runId, "run-later");

    shellState.conversation = {
      events: [{ runId: "run-canceled" }],
      session: {}
    };
    shellState.approvalQueue = {
      pending: [{
        approval: { ...approval, id: "approval-canceled", runId: "run-canceled" },
        run: { id: "run-canceled", status: "canceled", displayName: "Canceled approval run" }
      }]
    };
    assert.equal(currentInspectorApprovalRunId("run-canceled"), "run-canceled");
    const canceledEntries = inspectorApprovalEntries("run-canceled", {
      run: { id: "run-canceled", status: "canceled", displayName: "Canceled approval run" }
    }, [{ ...approval, id: "approval-canceled", runId: "run-canceled" }], shellState.approvalQueue.pending);
    assert.equal(canceledEntries.length, 0);
    assert.match(inspectorEmptyStateHtml("No approval needed", "No active request."), /inspector-empty-state/);
    assert.match(inspectorEmptyStateHtml("No approval needed", "No active request."), /No approval needed/);

    const elements = {};
    ["artifact-panel-tabs", "artifact-panel-title", "artifact-panel-meta", "artifact-panel-content", "panel-kicker"].forEach(function(id) {
      elements[id] = {
        hidden: false,
        innerHTML: "",
        textContent: ""
      };
    });
    document.getElementById = function(id) {
      return elements[id] || null;
    };
    document.querySelector = function(selector) {
      if (selector === ".panel-kicker") {
        return elements["panel-kicker"];
      }
      return null;
    };
    shellState.artifactPanel.tabs = [
      {
        key: "approvals::run-later",
        kind: "approvals",
        runId: "run-later",
        path: "approvals",
        label: "Approvals",
        meta: "1 pending",
        bodyHtml: "<p>Approval body</p>"
      },
      {
        key: "run-later::work/proposed-diff.patch",
        runId: "run-later",
        path: "work/proposed-diff.patch",
        label: "proposed-diff.patch",
        content: "--- a/README.md\\n+++ b/README.md",
        metadata: { previewType: "patch", purpose: "patch" }
      }
    ];
    shellState.artifactPanel.activeTabKey = "run-later::work/proposed-diff.patch";
    selectArtifactTab("approvals::run-later");
    assert.equal(shellState.artifactPanel.activeTabKey, "approvals::run-later");
    assert.equal(elements["artifact-panel-title"].textContent, "Approvals");
    assert.equal(elements["artifact-panel-meta"].textContent, "1 pending");
    assert.match(elements["artifact-panel-content"].innerHTML, /Approval body/);
  `).runInNewContext(context);
});

test("shell assets inspector groups and prioritizes run files", () => {
  const context: Record<string, any> = {
    assert,
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      }
    },
    window: {}
  };

  new vm.Script(`${SHELL_JS}
    const artifacts = [
      { path: "evals/repo-write-scope.json", label: "Repo Write Scope", purpose: "approval-bundle", previewType: "json" },
      { path: "evals/repo-write-validation.json", label: "Repo Write Validation", purpose: "approval-bundle", previewType: "json" },
      { path: "evals/single-agent-verification.json", label: "Single Agent Verification", purpose: "evaluation", previewType: "json" },
      { path: "evals/verifier.txt", label: "Verifier", purpose: "evaluation", previewType: "text" },
      { path: "final/report-section.json", label: "Report Section", purpose: "final", previewType: "json" },
      { path: "final/report-section.md", label: "Report Section", purpose: "final", previewType: "markdown" },
      { path: "final/summary.md", label: "Summary", purpose: "final", previewType: "markdown" },
      { path: "goal.md", label: "Goal", purpose: "run-metadata", previewType: "markdown" },
      { path: "manifest.json", label: "Manifest", purpose: "run-metadata", previewType: "json" },
      { path: "policy/trusted-repo-write.json", label: "Trusted Repo Write", purpose: "other", previewType: "json" },
      { path: "work/applied-diff.patch", label: "Applied Diff", purpose: "approval-bundle", previewType: "patch" },
      { path: "work/branch-diff.patch", label: "Branch Diff", purpose: "approval-bundle", previewType: "patch" },
      { path: "work/branch-summary.md", label: "Branch Summary", purpose: "work", previewType: "markdown" },
      { path: "work/branch-worktree.json", label: "Branch Worktree", purpose: "work", previewType: "json" },
      { path: "work/editable-scope.json", label: "Editable Scope", purpose: "work", previewType: "json" },
      ...Array.from({ length: 17 }, function(_, index) {
        return { path: "work/extra-" + index + ".json", label: "Extra " + index, purpose: "work", previewType: "json" };
      })
    ];
    const html = inspectorAssetsGroupedListHtml("run-assets", artifacts);
    assert.match(html, /<summary><span>Key outputs<\\/span><strong>3<\\/strong>/);
    assert.match(html, /<summary><span>Review evidence<\\/span><strong>6<\\/strong>/);
    assert.match(html, /<summary><span>Work files<\\/span><strong>20<\\/strong>/);
    assert.match(html, /<summary><span>Run metadata<\\/span><strong>3<\\/strong>/);
    assert.doesNotMatch(html, /<span>All files<\\/span>/);
    assert.ok(html.indexOf("final/summary.md") < html.indexOf("final/report-section.md"));
    assert.ok(html.indexOf("final/summary.md") < html.indexOf("evals/repo-write-scope.json"));
    assert.ok(html.indexOf("work/applied-diff.patch") < html.indexOf("work/branch-diff.patch"));
    assert.match(html, /data-artifact-path='work\\/extra-16\\.json'/);
    assert.doesNotMatch(html, /more files? in this group/);
  `).runInNewContext(context);
});

test("shell approval handoff conversation hides artifact ids and renders file buttons", () => {
  const context: Record<string, any> = {
    assert,
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      }
    },
    window: {}
  };

  new vm.Script(`${SHELL_JS}
    const approvalEvent = {
      id: "event-approval",
      source: "coordinator",
      type: "message",
      runId: "run-approval",
      content: [
        "## Goal",
        "Run workflow single-agent-coding to write the requested README update.",
        "",
        "I prepared the repo changes and need your approval before I write them into the repository.",
        "",
        "Files pending approval:",
        "- README.md (modify)",
        "",
        "This is one approval for the prepared patch bundle, not one approval per file.",
        "Review artifact: work/result.md",
        "Patch: work/proposed-diff.patch",
        "Approval checkpoint: approval_123"
      ].join("\\n"),
      metadata: {
        action: "coordinator-handoff",
        handoffKind: "approval-required",
        files: [{ path: "README.md", operation: "modify" }]
      }
    };
    const approvalHtml = renderConversationBodyHtml(approvalEvent);
    assert.match(approvalHtml, /data-file-change-run-id='run-approval'/);
    assert.match(approvalHtml, /data-file-change-path='README\\.md'/);
    assert.match(approvalHtml, /Files pending approval/);
    assert.match(approvalHtml, /I prepared the repo changes/);
    assert.doesNotMatch(approvalHtml, /## Goal|single-agent-coding/);
    assert.doesNotMatch(approvalHtml, /work\\/result\\.md/);
    assert.doesNotMatch(approvalHtml, /work\\/proposed-diff\\.patch/);
    assert.doesNotMatch(approvalHtml, /approval_123/);

    const appliedEvent = {
      id: "event-applied",
      source: "coordinator",
      type: "message",
      runId: "run-approval",
      content: "Applied: 1 file - approved by user at 2026-05-21T04:24:16.306Z",
      metadata: {
        action: "coordinator-handoff",
        approvalState: "applied",
        appliedFiles: ["README.md"],
        approvedBy: "user",
        approvalTimestamp: "2026-05-21T04:24:16.306Z"
      }
    };
    const appliedHtml = renderConversationBodyHtml(appliedEvent);
    assert.match(appliedHtml, /compact-work-summary/);
    assert.match(appliedHtml, /Edited 1 file/);
    assert.doesNotMatch(appliedHtml, /Applied 1 file/);
    assert.match(appliedHtml, /Applied by user at 2026-05-21T04:24:16\\.306Z/);
    assert.match(appliedHtml, /data-file-change-run-id='run-approval'/);
    assert.match(appliedHtml, /data-file-change-path='README\\.md'/);
    assert.match(appliedHtml, /compact-work-summary-review/);
    assert.match(appliedHtml, /data-open-inspector-run-id='run-approval'/);
    assert.match(appliedHtml, /compact-work-summary-undo/);
    assert.match(appliedHtml, /data-artifact-path='work\\/applied-diff\\.patch'/);
    shellState.conversation = { events: [approvalEvent, appliedEvent] };
    const resolvedApprovalHtml = renderConversationBodyHtml(approvalEvent);
    assert.match(resolvedApprovalHtml, /Approved files/);
    assert.match(resolvedApprovalHtml, /Approved by user at 2026-05-21T04:24:16\\.306Z/);
    assert.doesNotMatch(resolvedApprovalHtml, /Files pending approval/);

    const legacyCompletedHtml = renderConversationBodyHtml({
      id: "event-legacy-completed",
      source: "coordinator",
      type: "message",
      runId: "run-legacy",
      content: [
        "Done. I completed the run.",
        "",
        "Updated files in the repo:",
        "- src/api/shell-js.ts",
        "- tests/shell-ui-api.test.ts",
        "",
        "Summary:",
        "Cleaned up the dashboard completion summary.",
        "",
        "Artifacts",
        "",
        "- coordinator/delegation-plan.json",
        "- evals/repo-write-validation.json",
        "- repo-worktree/apps/ios/Phigure/Views/OnboardingCards.swift",
        "",
        "Debug artifacts:",
        "- work/applied-diff.patch",
        "- final/summary.md"
      ].join("\\n"),
      metadata: {
        action: "coordinator-handoff",
        handoffKind: "completed",
        appliedFiles: ["src/api/shell-js.ts", "tests/shell-ui-api.test.ts"],
        finalSummaryArtifact: "final/summary.md",
        appliedDiffArtifact: "work/applied-diff.patch",
        contentFormat: "markdown"
      }
    });
    assert.match(legacyCompletedHtml, /compact-work-summary/);
    assert.match(legacyCompletedHtml, /Edited 2 files/);
    assert.match(legacyCompletedHtml, /Cleaned up the dashboard completion summary/);
    assert.doesNotMatch(legacyCompletedHtml, /Updated files in the repo/);
    assert.doesNotMatch(legacyCompletedHtml, /coordinator\\/delegation-plan\\.json/);
    assert.doesNotMatch(legacyCompletedHtml, /repo-worktree\\/apps\\/ios\\/Phigure\\/Views\\/OnboardingCards\\.swift/);
    assert.doesNotMatch(legacyCompletedHtml, />- final\\/summary\\.md</);
    assert.doesNotMatch(legacyCompletedHtml, /Agent artifacts/);
    assert.doesNotMatch(legacyCompletedHtml, /run-artifact-links/);
    assert.match(legacyCompletedHtml, /data-file-change-path='src\\/api\\/shell-js\\.ts'/);
    assert.match(legacyCompletedHtml, /data-open-inspector-run-id='run-legacy'/);

    const contentOnlyCompletedHtml = renderConversationBodyHtml({
      id: "event-content-only-completed",
      source: "coordinator",
      type: "message",
      runId: "run-content-only",
      content: [
        "Done. I completed the run.",
        "",
        "Updated files in the repo:",
        "- README.md",
        "",
        "Summary:",
        "Updated the readme copy."
      ].join("\\n"),
      metadata: {
        action: "coordinator-handoff",
        handoffKind: "completed",
        contentFormat: "markdown"
      }
    });
    assert.match(contentOnlyCompletedHtml, /compact-work-summary/);
    assert.match(contentOnlyCompletedHtml, /Edited 1 file/);
    assert.match(contentOnlyCompletedHtml, /data-file-change-path='README\\.md'/);
    assert.doesNotMatch(contentOnlyCompletedHtml, /Updated files in the repo/);

    const artifactOnlySummaryHtml = renderConversationBodyHtml({
      id: "event-artifact-summary",
      source: "coordinator",
      type: "message",
      content: [
        "Done. I completed the run.",
        "",
        "## Updated Files",
        "- README.md",
        "- src/server.ts",
        "",
        "## Artifacts",
        "- coordinator/delegation-plan.json",
        "- repo-worktree/apps/ios/Phigure/Views/LaunchView.swift",
        "",
        "_Excerpt shown. Open the result file for the full output._"
      ].join("\\n"),
      metadata: { contentFormat: "markdown" }
    });
    assert.match(artifactOnlySummaryHtml, /Done\\. I completed the run/);
    assert.doesNotMatch(artifactOnlySummaryHtml, /Updated Files/);
    assert.doesNotMatch(artifactOnlySummaryHtml, /README\\.md/);
    assert.doesNotMatch(artifactOnlySummaryHtml, /src\\/server\\.ts/);
    assert.doesNotMatch(artifactOnlySummaryHtml, /Artifacts/);
    assert.doesNotMatch(artifactOnlySummaryHtml, /coordinator\\/delegation-plan\\.json/);
    assert.doesNotMatch(artifactOnlySummaryHtml, /repo-worktree\\/apps\\/ios\\/Phigure\\/Views\\/LaunchView\\.swift/);
  `).runInNewContext(context);
});

test("shell file change panel defaults to rendered file with diff switch", async () => {
  const context: Record<string, any> = {
    assert,
    fetch: async (path: string) => {
      if (path.includes("work%2Fproposed-edits.json")) {
        return {
          ok: true,
          async json() {
            return {
              content: JSON.stringify({
                edits: [
                  {
                    path: "README.md",
                    content: "# Updated README\n\nRendered body."
                  }
                ]
              })
            };
          }
        };
      }
      if (path.includes("work%2Fproposed-diff.patch")) {
        return {
          ok: true,
          async json() {
            return {
              content: [
                "diff --git a/README.md b/README.md",
                "--- a/README.md",
                "+++ b/README.md",
                "@@ -1 +1 @@",
                "-# Old",
                "+# Updated README"
              ].join("\\n")
            };
          }
        };
      }
      throw new Error("Unexpected fetch path: " + path);
    },
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      }
    },
    window: {}
  };

  const result = await new vm.Script(`${SHELL_JS}
    (async () => {
      const fileHtml = await fileChangeFileContentHtml("run-file", "README.md", "pending-approval", "work/proposed-diff.patch");
      const diffHtml = await fileChangeDiffContentHtml("run-file", "README.md", "work/proposed-diff.patch");
      const tabsHtml = fileChangeViewTabsHtml("run-file", "README.md", "pending-approval", "file", "work/proposed-diff.patch");
      return { fileHtml, diffHtml, tabsHtml };
    })()
  `).runInNewContext(context);

  assert.match(result.fileHtml, /artifact-rendered/);
  assert.match(result.fileHtml, /<h1>Updated README<\/h1>/);
  assert.match(result.diffHtml, /language-diff/);
  assert.match(result.tabsHtml, /data-file-change-view='file'/);
  assert.match(result.tabsHtml, /data-file-change-view='diff'/);
  assert.match(result.tabsHtml, /work\/proposed-diff\.patch/);
});

test("shell coordinator messages render markdown bodies", () => {
  const context: Record<string, any> = {
    assert,
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      }
    },
    window: {}
  };

  new vm.Script(`${SHELL_JS}
    const markdownHtml = messageHtml({
      id: "event_markdown",
      source: "coordinator",
      type: "message",
      content: "# Final Summary\\n\\n- Fixed markdown rendering.",
      metadata: { contentFormat: "markdown" }
    });
    assert.match(markdownHtml, /run-answer/);
    assert.match(markdownHtml, /<h1>Final Summary<\\/h1>/);
    assert.match(markdownHtml, /<li>Fixed markdown rendering\\.<\\/li>/);
    assert.doesNotMatch(markdownHtml, /# Final Summary/);
  `).runInNewContext(context);
});

test("shell coordinator messages keep project context provenance out of message body", () => {
  const context: Record<string, any> = {
    assert,
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      }
    },
    window: {}
  };

  new vm.Script(`${SHELL_JS}
    const contextHtml = messageHtml({
      id: "event_context",
      source: "coordinator",
      type: "message",
      content: "Pinned context is available.",
      metadata: {
        context: {
          projectContextDocuments: [
            {
              id: "pctx_fixture",
              title: "Fixture coordinator rule",
              includeMode: "pinned",
              tags: ["CONTEXT-ALPHA"]
            }
          ]
        }
      }
    });
    assert.doesNotMatch(contextHtml, /Used context/);
    assert.doesNotMatch(contextHtml, /Fixture coordinator rule/);
    assert.doesNotMatch(contextHtml, /CONTEXT-ALPHA/);
    assert.doesNotMatch(contextHtml, /coordinator-context-used-chip/);

    shellState.conversationId = "conv-context-fallback";
    shellState.conversation = {
      events: [
        { id: "user-context", source: "user", createdAt: "2026-05-21T10:00:00.000Z" },
        { id: "coordinator-context", source: "coordinator", type: "message", content: "I used the loaded context.", metadata: {}, createdAt: "2026-05-21T10:00:02.000Z" }
      ]
    };
    shellState.runtimeEventsByConversationId["conv-context-fallback"] = {
      cursor: 1,
      records: [
        {
          cursor: 1,
          event: {
            id: "context-loaded",
            conversationId: "conv-context-fallback",
            kind: "coordinator.context.loaded",
            status: "completed",
            title: "Context loaded",
            summary: "Loaded 1 project context doc.",
            payload: {
              sourceEventId: "user-context",
              projectContextDocuments: [
                { id: "pctx_runtime", title: "Runtime context rule", includeMode: "pinned", tags: ["CONTEXT-ALPHA"] }
              ]
            },
            createdAt: "2026-05-21T10:00:01.000Z"
          }
        }
      ]
    };
    const fallbackContextHtml = messageHtml(shellState.conversation.events[1]);
    assert.doesNotMatch(fallbackContextHtml, /Used context/);
    assert.doesNotMatch(fallbackContextHtml, /Runtime context rule/);
    assert.doesNotMatch(fallbackContextHtml, /CONTEXT-ALPHA/);
    const timelineHtml = conversationRuntimeTimelineHtml("conv-context-fallback", userTurnBoundaryForConversationEvent(shellState.conversation.events[1]));
    assert.match(timelineHtml, /Coordinator progress/);
    assert.match(timelineHtml, /Context loaded/);
    assert.match(timelineHtml, /Loaded 1 project context doc/);
  `).runInNewContext(context);
});

test("shell project context rail dot clears after viewing context", () => {
  const storage: Record<string, string> = {};
  const elements: Record<string, any> = {};
  ["artifact-rail-open", "artifact-rail-context-count", "artifact-rail-agent-count", "artifact-rail-assets-count", "artifact-rail-approvals-count", "artifact-panel-tabs", "artifact-panel-title", "artifact-panel-meta", "artifact-panel-content", "panel-kicker", "shell"].forEach(function(id) {
    const classes = new Set<string>();
    elements[id] = {
      hidden: false,
      innerHTML: "",
      textContent: "",
      title: "",
      attributes: {} as Record<string, string>,
      dataset: {},
      style: {
        setProperty() {}
      },
      classList: {
        toggle(name: string, enabled: boolean) {
          if (enabled) {
            classes.add(name);
          } else {
            classes.delete(name);
          }
        },
        contains(name: string) {
          return classes.has(name);
        },
        add(name: string) {
          classes.add(name);
        },
        remove(name: string) {
          classes.delete(name);
        }
      },
      setAttribute(name: string, value: string) {
        this.attributes[name] = value;
      },
      addEventListener() {},
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      }
    };
  });
  const contextButton = { title: "" };
  const context: Record<string, any> = {
    assert,
    contextButton,
    localStorage: {
      getItem(name: string) {
        return storage[name] || "";
      },
      setItem(name: string, value: string) {
        storage[name] = value;
      }
    },
    document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      },
      getElementById(id: string) {
        return elements[id] || null;
      },
      querySelector(selector: string) {
        if (selector === "[data-artifact-rail-mode='context']") {
          return contextButton;
        }
        if (selector === ".panel-kicker" || selector === ".artifact-panel-head .panel-kicker") {
          return elements["panel-kicker"];
        }
        if (selector === ".shell") {
          return elements.shell;
        }
        return null;
      },
      querySelectorAll() {
        return [];
      }
    },
    window: {
      setTimeout,
      clearTimeout
    }
  };

  new vm.Script(`${SHELL_JS}
    shellState.conversation = {
      session: {
        id: "conv-context-dot",
        projectPath: "/tmp/context-dot",
        projectKind: "standard"
      }
    };
    shellState.conversationId = "conv-context-dot";
    shellState.projectContextByPath["/tmp/context-dot"] = [
      { id: "doc-1", title: "Coordinator rule", documentType: "note", includeMode: "pinned", updatedAt: "2026-06-25T10:00:00.000Z" }
    ];
    renderArtifactPanelRail();
    assert.equal(document.getElementById("artifact-rail-context-count").hidden, false);
    assert.equal(document.getElementById("artifact-rail-context-count").classList.contains("dot"), true);
    assert.match(contextButton.title, /updated/);

    openProjectContextInspectorPanel();
    assert.equal(document.getElementById("artifact-rail-context-count").hidden, true);
    assert.doesNotMatch(contextButton.title, /updated/);
    assert.match(localStorage.getItem("agentHarnessSeenProjectContextKeys"), /doc-1/);

    shellState.projectContextByPath["/tmp/context-dot"][0].updatedAt = "2026-06-25T10:05:00.000Z";
    renderArtifactPanelRail();
    assert.equal(document.getElementById("artifact-rail-context-count").hidden, false);
    assert.match(contextButton.title, /updated/);
  `).runInNewContext(context);
});

test("shell coordinator handoff status clears after final status update", () => {
  const context: Record<string, any> = {
    assert,
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      }
    },
    window: {}
  };

  new vm.Script(`${SHELL_JS}
    shellState.conversationId = "conv_status";
    shellState.conversation = {
      events: [
        {
          id: "handoff_start",
          source: "coordinator",
          type: "status",
          runId: "run_handoff",
          content: "Reviewer finished its work. I’m inspecting the freeform report and artifacts before moving to the next step.",
          metadata: { action: "coordinator-handoff-continuation-start" }
        }
      ]
    };
    shellState.workspaceByRunId.run_handoff = { run: { id: "run_handoff", status: "running" } };
    assert.equal(currentCoordinatorActivityLabel(), "Inspecting agent results");

    shellState.workspaceByRunId.run_handoff.run.status = "completed";
    assert.equal(currentCoordinatorActivityLabel(), "");
    assert.equal(pendingCoordinatorMessageHtml(), "");
    assert.equal(messageHtml(shellState.conversation.events[0]), "");

    shellState.workspaceByRunId.run_handoff.run.status = "running";
    shellState.conversation.events.push({
      id: "handoff_done",
      source: "coordinator",
      type: "status",
      content: "The replacement run completed after approval and the next task is ready.",
      metadata: { action: "model-backed-coordinator" }
    });
    assert.equal(currentCoordinatorActivityLabel(), "");
    assert.equal(pendingCoordinatorMessageHtml(), "");
  `).runInNewContext(context);
});

test("shell hides completed recovery explanation after final handoff", () => {
  const context: Record<string, any> = {
    assert,
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      }
    },
    window: {}
  };

  new vm.Script(`${SHELL_JS}
    shellState.conversationId = "conv_recovery_done";
    shellState.conversation = {
      events: [
        {
          id: "recovery_explanation",
          source: "coordinator",
          type: "message",
          runId: "run_failed_source",
          content: "Recovered failed run run_failed_source by queueing replacement run run_recovered_final. The retry keeps the same workflow.",
          metadata: { action: "model-backed-coordinator" }
        },
        {
          id: "recovery_handoff",
          source: "coordinator",
          type: "message",
          runId: "run_recovered_final",
          content: "Applied: 2 files - approved by policy.",
          metadata: {
            action: "coordinator-handoff",
            approvalState: "applied",
            appliedFileChanges: [
              { path: "README.md", additions: 10, deletions: 2, status: "applied" },
              { path: "src/app.js", additions: 4, deletions: 1, status: "applied" }
            ]
          }
        }
      ]
    };
    assert.equal(messageHtml(shellState.conversation.events[0]), "");
    const handoffHtml = messageHtml(shellState.conversation.events[1]);
    assert.match(handoffHtml, /Edited 2 files/);
    assert.match(handoffHtml, /\\+14/);
    assert.match(handoffHtml, /-3/);

    const runLinkEvent = {
      id: "recovery_run_link",
      source: "coordinator",
      type: "run-link",
      runId: "run_recovered_final",
      content: "Recovered run completed."
    };
    shellState.conversation.events = [
      shellState.conversation.events[0],
      runLinkEvent,
      shellState.conversation.events[1]
    ];
    shellState.workspaceByRunId.run_recovered_final = {
      run: { id: "run_recovered_final", status: "completed" },
      summary: { latestModelCall: { promptKind: "coding-implementation", status: "completed" } },
      progress: { taskSessions: { completed: 1, total: 1 } },
      artifacts: { index: [{ path: "final/summary.md", label: "final/summary.md", purpose: "final" }] },
      taskSessions: []
    };
    shellState.primaryResultByRunId.run_recovered_final = {
      path: "final/summary.md",
      label: "Final summary",
      content: "Implemented the recovered change."
    };
    shellState.commandCenter = {
      activeRuns: [
        {
          run: { id: "run_recovered_final", status: "completed" },
          humanFeedback: { status: "completed", summary: "Done.", nextAction: "Review final summary.", artifactLinks: [] }
        }
      ]
    };
    const runLinkHtml = messageHtml(runLinkEvent);
    assert.match(runLinkHtml, /Run completed/);
    assert.match(runLinkHtml, /Applied by policy/);
    assert.match(runLinkHtml, /Implemented the recovered change/);
    assert.match(runLinkHtml, /\\+14/);
    assert.match(runLinkHtml, /-3/);
    assert.equal(messageHtml(shellState.conversation.events[2]), "");
  `).runInNewContext(context);
});

test("shell ignores stale coordinator-only activity when deciding composer busy state", () => {
  const context: Record<string, any> = {
    assert,
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      }
    },
    window: {}
  };

  new vm.Script(`${SHELL_JS}
    shellState.conversationId = "conv_stale_activity";
    const staleTime = new Date(Date.now() - (3 * 60 * 1000)).toISOString();
    shellState.conversation = {
      events: [
        {
          id: "stale_status",
          source: "coordinator",
          type: "status",
          content: "Reviewer finished its work. I’m inspecting the freeform report and artifacts before moving to the next step.",
          createdAt: staleTime,
          metadata: { action: "coordinator-handoff-continuation-start" }
        }
      ]
    };
    shellState.coordinatorTurnsByConversationId.conv_stale_activity = [
      { id: "turn_stale", status: "running", createdAt: staleTime, updatedAt: staleTime, toolCalls: [] }
    ];

    assert.equal(currentCoordinatorActivityLabel(), "");
    assert.equal(currentConversationHasRunningCoordinatorTurn(), false);
  `).runInNewContext(context);
});

test("shell agent workstream only renders active model-backed agent sessions", () => {
  class FixedDate extends Date {
    constructor(value?: string | number | Date) {
      super(value ?? "2026-05-21T10:05:00.000Z");
    }

    static now() {
      return Date.parse("2026-05-21T10:05:00.000Z");
    }
  }

  const context = {
    assert,
    Date: FixedDate,
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      }
    }
  };

  new vm.Script(`${SHELL_JS}
    shellState.workspaceByRunId.run_visible = {
      run: {
        id: "run_visible",
        status: "running",
        workflowTemplateId: "self-development",
        workerProvider: "ollama",
        workerModel: "qwen3-coder:480b-cloud",
        createdAt: "2026-05-21T10:00:00.000Z",
        updatedAt: "2026-05-21T10:05:00.000Z"
      },
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      taskSessions: [
        {
          session: { id: "planned", runId: "run_visible", role: "reviewer", status: "planned", objective: "Planned review", artifactPaths: [] },
          eventStream: [{ type: "model.output", payload: { text: "shared tail must not render" } }],
          modelCalls: []
        },
        {
          session: { id: "verifier", runId: "run_visible", taskId: "task_verifier", role: "verifier", status: "completed", objective: "Run verifier", summary: "Verifier passed", artifactPaths: ["evals/verifier.txt"] },
          eventStream: [{ type: "tool.completed", payload: { tool: "workspace.write-artifact", target: "evals/verifier.txt" } }],
          modelCalls: []
        },
        {
          session: { id: "planner", runId: "run_visible", taskId: "task_planner", role: "planner", status: "completed", objective: "Plan the change", summary: "Planner produced a plan.", artifactPaths: ["plan.md"], createdAt: "2026-05-21T10:01:00.000Z", updatedAt: "2026-05-21T10:02:30.000Z" },
          eventStream: [{ type: "model.output", payload: { text: "planner tail" } }],
          modelCalls: [{ provider: "ollama", model: "qwen3-coder:480b", status: "completed", durationMs: 3000 }]
        },
        {
          session: { id: "implementer", runId: "run_visible", taskId: "task_implementer", role: "implementer", status: "running", objective: "Implement the change", artifactPaths: [] },
          eventStream: [{ type: "task_session.started", payload: { taskSessionId: "implementer" } }],
          modelCalls: [],
          toolUses: [{ tool: "repo.read-text", actionType: "repo-read", target: "src/api/shell-js.ts", status: "completed", detail: "1200 char(s)", timestamp: "2026-05-05T14:00:02.000Z" }],
          fileChanges: [{ path: "src/api/shell-js.ts", additions: 4, deletions: 2, status: "proposed", operation: "modify" }]
        }
      ]
    };
    const html = agentWorkstreamHtml("run_visible");
    assert.match(html, /Planner/);
    assert.match(html, /Patch Author/);
    assert.match(html, /class='agent-row running'/);
    assert.doesNotMatch(html, />Implementer</);
    assert.match(html, /planner tail/);
    assert.doesNotMatch(html, /Reviewer/);
    assert.doesNotMatch(html, /Verifier/);
    assert.doesNotMatch(html, /shared tail must not render/);
    assert.match(html, /Agent work · 1\\/2 complete/);
    assert.match(html, /Run 5m 00s/);
    assert.match(html, /Model 3s/);
    assert.match(html, /Duration 1m 30s/);
    assert.match(html, /Editing shell-js\\.ts/);
    assert.doesNotMatch(html, /Proposed shell-js\\.ts/);
    assert.match(html, /Inspected file src\\/api\\/shell-js\\.ts/);
    assert.doesNotMatch(html, /agent-row-changes/);
    assert.equal(
      assignedSessionModelLabel(shellState.workspaceByRunId.run_visible.taskSessions[2], shellState.workspaceByRunId.run_visible),
      "ollama / qwen3-coder:480b-cloud"
    );
    assert.equal(agentWorkstreamHtml("run_without_workspace"), "");
    shellState.missingRunIds = ["run_missing_workspace"];
    shellState.workspaceByRunId.run_missing_workspace = {
      run: { id: "run_missing_workspace", status: "running", workflowTemplateId: "single-agent-coding" },
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      taskSessions: []
    };
    assert.equal(agentWorkstreamHtml("run_missing_workspace"), "");
    shellState.workspaceByRunId.run_missing_probe = {
      run: { id: "run_missing_probe", status: "running", workflowTemplateId: "single-agent-coding" },
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      taskSessions: [
        {
          session: { id: "planner-missing", runId: "run_missing_probe", taskId: "task_planner_missing", role: "planner", status: "running", objective: "Plan the fixture change", artifactPaths: [] },
          eventStream: [
            { type: "model.called", payload: { provider: "codex", model: "gpt-5.4-mini", promptKind: "coding-plan" } },
            { type: "tool.failed", payload: { tool: "repo.read-text", actionType: "repo-read", target: "tsconfig.json", error: "ENOENT: no such file or directory" } }
          ],
          modelCalls: []
        }
      ]
    };
    const missingProbeHtml = agentWorkstreamHtml("run_missing_probe");
    assert.match(missingProbeHtml, /File not found: tsconfig\\.json/);
    assert.doesNotMatch(missingProbeHtml, /Failed to read tsconfig\\.json/);
    shellState.workspaceByRunId.run_missing_discovery_probe = {
      run: { id: "run_missing_discovery_probe", status: "running", workflowTemplateId: "single-agent-coding" },
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      taskSessions: [
        {
          session: { id: "planner-missing-discovery", runId: "run_missing_discovery_probe", taskId: "task_planner_missing_discovery", role: "planner", status: "running", objective: "Discover fixture layout", artifactPaths: [] },
          eventStream: [
            { type: "tool.failed", payload: { tool: "repo.list-files", actionType: "repo-read", target: "packages/web", error: "ENOENT: no such file or directory" } }
          ],
          modelCalls: []
        }
      ]
    };
    const missingDiscoveryProbeHtml = agentWorkstreamHtml("run_missing_discovery_probe");
    assert.match(missingDiscoveryProbeHtml, /File not found: packages\\/web/);
    assert.doesNotMatch(missingDiscoveryProbeHtml, /Failed to inspect file tree/);
    shellState.workspaceByRunId.run_missing_artifact_probe = {
      run: { id: "run_missing_artifact_probe", status: "running", workflowTemplateId: "single-agent-coding" },
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      taskSessions: [
        {
          session: { id: "planner-missing-artifact", runId: "run_missing_artifact_probe", taskId: "task_planner_missing_artifact", role: "planner", status: "running", objective: "Inspect optional artifact", artifactPaths: [] },
          eventStream: [
            { type: "tool.failed", payload: { tool: "workspace.read-artifact", target: "work/optional-report.json", error: "ENOENT: no such file or directory" } }
          ],
          modelCalls: []
        }
      ]
    };
    const missingArtifactProbeHtml = agentWorkstreamHtml("run_missing_artifact_probe");
    assert.match(missingArtifactProbeHtml, /File not found: work\\/optional-report\\.json/);
    assert.doesNotMatch(missingArtifactProbeHtml, /Failed to read artifact/);
    shellState.workspaceByRunId.run_stale_artifact_tail = {
      run: { id: "run_stale_artifact_tail", status: "running", workflowTemplateId: "single-agent-coding" },
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      taskSessions: [
        {
          session: { id: "coding-stale-artifact", runId: "run_stale_artifact_tail", taskId: "task_coding_stale_artifact", role: "coding-agent", status: "running", objective: "Verify runtime behavior", artifactPaths: [] },
          eventStream: [
            { type: "tool.completed", payload: { tool: "workspace.read-artifact", target: "work/proposed-edits.json" } },
            { type: "model.output", payload: { text: "Starting runtime verification and checking the health endpoint." } }
          ],
          modelCalls: []
        }
      ]
    };
    const staleArtifactTailHtml = agentWorkstreamHtml("run_stale_artifact_tail");
    assert.match(staleArtifactTailHtml, /Starting runtime verification and checking the health endpoint/);
    assert.doesNotMatch(staleArtifactTailHtml, /Read artifact/);
    assert.doesNotMatch(staleArtifactTailHtml, /work\\/proposed-edits\\.json/);
    shellState.workspaceByRunId.run_runtime_tool_tail = {
      run: { id: "run_runtime_tool_tail", status: "running", workflowTemplateId: "single-agent-coding" },
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      taskSessions: [
        {
          session: { id: "coding-runtime-tool", runId: "run_runtime_tool_tail", taskId: "task_runtime_tool", role: "coding-agent", status: "running", objective: "Verify local runtime", artifactPaths: [] },
          eventStream: [
            { type: "tool.called", payload: { tool: "runtime.verify-local-app", target: "http://127.0.0.1:4329/health" } }
          ],
          modelCalls: []
        }
      ]
    };
    const runtimeToolTailHtml = agentWorkstreamHtml("run_runtime_tool_tail");
    assert.match(runtimeToolTailHtml, /Verifying local runtime/);
    assert.doesNotMatch(runtimeToolTailHtml, /runtime\\.verify-local-app/);
    shellState.workspaceByRunId.run_browser_tool_tail = {
      run: { id: "run_browser_tool_tail", status: "running", workflowTemplateId: "browser-qa" },
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      taskSessions: [
        {
          session: { id: "browser-tool", runId: "run_browser_tool_tail", taskId: "task_browser_tool", role: "qa-browser", status: "running", objective: "Capture browser evidence", artifactPaths: [] },
          eventStream: [
            { type: "tool.failed", payload: { tool: "browser.capture-page", target: "http://127.0.0.1:4329/", error: "Chrome exited unexpectedly" } }
          ],
          modelCalls: []
        }
      ]
    };
    const browserToolTailHtml = agentWorkstreamHtml("run_browser_tool_tail");
    assert.match(browserToolTailHtml, /Browser inspection failed/);
    assert.doesNotMatch(browserToolTailHtml, /browser\\.capture-page/);
    shellState.workspaceByRunId.run_workspace_tool_tail = {
      run: { id: "run_workspace_tool_tail", status: "running", workflowTemplateId: "single-agent-coding" },
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      taskSessions: [
        {
          session: { id: "workspace-tool", runId: "run_workspace_tool_tail", taskId: "task_workspace_tool", role: "coding-agent", status: "running", objective: "Inspect workspace changes", artifactPaths: [] },
          eventStream: [
            { type: "tool.completed", payload: { tool: "workspace.gitDiff", target: "working tree" } }
          ],
          modelCalls: []
        }
      ]
    };
    const workspaceToolTailHtml = agentWorkstreamHtml("run_workspace_tool_tail");
    assert.match(workspaceToolTailHtml, /Checked workspace changes/);
    assert.doesNotMatch(workspaceToolTailHtml, /workspace\\.gitDiff|Using workspace/);
    shellState.workspaceByRunId.run_worktree_active = {
      run: { id: "run_worktree_active", status: "running", workflowTemplateId: "single-agent-coding" },
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      runtimeEvidence: {
        worktree: {
          fileChanges: [
            { path: "README.md", additions: 47, deletions: 2, status: "proposed" },
            { path: "src/ticket-prioritizer.js", additions: 213, deletions: 102, status: "proposed" }
          ]
        }
      },
      taskSessions: [
        {
          session: { id: "coding", runId: "run_worktree_active", taskId: "task_coding", role: "coding-agent", status: "running", objective: "Update the triage report API", artifactPaths: [] },
          eventStream: [
            { type: "model.called", payload: { provider: "codex", model: "gpt-5.4-mini" } },
            { type: "model.output", payload: { text: "Model call still active after 300s; extending idle watchdog because output was received in the previous 300s." } }
          ],
          modelCalls: []
        }
      ]
    };
    const worktreeActiveHtml = agentWorkstreamHtml("run_worktree_active");
    assert.match(worktreeActiveHtml, /Agent work · 0\\/1 complete/);
    assert.match(worktreeActiveHtml, /Coding Agent/);
    assert.match(worktreeActiveHtml, /Editing README\\.md/);
    assert.doesNotMatch(worktreeActiveHtml, /Proposed README\\.md/);
    assert.doesNotMatch(worktreeActiveHtml, /agent-row-changes/);
    assert.match(worktreeActiveHtml, /Waiting on model finalization/);
    assert.doesNotMatch(worktreeActiveHtml, /idle watchdog/);
    assert.doesNotMatch(worktreeActiveHtml, /codex \\/ gpt-5\\.4-mini/);
    shellState.workspaceByRunId.run_requeued = {
      run: { id: "run_requeued", status: "running", workflowTemplateId: "single-agent-coding" },
      summary: {
        activeJob: { id: "job_execute", stage: "execute", status: "pending", attempts: 2 },
        latestModelCall: {
          provider: "codex",
          model: "gpt-5.4-mini",
          status: "running",
          promptKind: "coding-implementation-branch",
          taskId: "task_coding"
        }
      },
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      taskSessions: [
        {
          session: { id: "coding-requeued", runId: "run_requeued", taskId: "task_coding", role: "coding-agent", status: "running", objective: "Update the triage report API", artifactPaths: [] },
          eventStream: [
            { type: "model.called", payload: { provider: "codex", model: "gpt-5.4-mini" } }
          ],
          modelCalls: []
        }
      ]
    };
    const requeuedHtml = agentWorkstreamHtml("run_requeued");
    assert.match(requeuedHtml, /Waiting for worker slot/);
    assert.match(requeuedHtml, /queued/);
    assert.doesNotMatch(requeuedHtml, /Calling codex/);
    shellState.workspaceByRunId.run_requeued_completed_session = {
      run: { id: "run_requeued_completed_session", status: "running", workflowTemplateId: "single-agent-coding" },
      summary: {
        activeJob: { id: "job_execute", stage: "execute", status: "pending", attempts: 2 }
      },
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      taskSessions: [
        {
          session: { id: "coding-complete", runId: "run_requeued_completed_session", taskId: "task_done", role: "coding-agent", status: "completed", objective: "Update the triage report API", summary: "Implemented report helper.", artifactPaths: [] },
          eventStream: [
            { type: "model.completed", payload: { provider: "codex", model: "gpt-5.4-mini", summary: "Implemented report helper." } },
            { type: "task_session.completed", payload: { summary: "Implemented report helper." } }
          ],
          modelCalls: []
        },
        {
          session: { id: "coding-waiting", runId: "run_requeued_completed_session", taskId: "task_waiting", role: "coding-agent", status: "running", objective: "Verify the triage report API", artifactPaths: [] },
          eventStream: [
            { type: "model.called", payload: { provider: "codex", model: "gpt-5.4-mini" } }
          ],
          modelCalls: []
        }
      ]
    };
    const requeuedMixedHtml = agentWorkstreamHtml("run_requeued_completed_session");
    assert.match(requeuedMixedHtml, /Implemented report helper/);
    assert.match(requeuedMixedHtml, /completed/);
    assert.match(requeuedMixedHtml, /Waiting for worker slot/);
    shellState.workspaceByRunId.run_duplicate_attempts = {
      run: { id: "run_duplicate_attempts", status: "completed", workflowTemplateId: "single-agent-coding" },
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      taskSessions: [
        {
          session: { id: "stale-attempt-1", runId: "run_duplicate_attempts", taskId: "task_stale_1", role: "coding-agent", status: "running", objective: "Implement the report helper", artifactPaths: [] },
          eventStream: [],
          modelCalls: [],
          fileChanges: []
        },
	        {
	          session: { id: "stale-attempt-2", runId: "run_duplicate_attempts", taskId: "task_stale_2", role: "coding-agent", status: "running", objective: "Implement the report helper", artifactPaths: [] },
	          eventStream: [],
	          modelCalls: [],
	          fileChanges: []
	        },
	        {
	          session: { id: "interrupted-recovery-attempt", runId: "run_duplicate_attempts", taskId: "task_interrupted", role: "implementer", status: "canceled", objective: "Implement the report helper", summary: "Interrupted Patch Author attempt for task card brief-helper; starting a replacement.", artifactPaths: [] },
	          eventStream: [
	            { type: "model.called", payload: { provider: "codex", model: "gpt-5.4-mini" } }
	          ],
	          modelCalls: []
	        },
	        {
	          session: { id: "completed-attempt", runId: "run_duplicate_attempts", taskId: "task_done", role: "coding-agent", status: "completed", objective: "Implement the report helper", summary: "Prepared the report helper.", artifactPaths: [] },
	          eventStream: [
            { type: "model.completed", payload: { provider: "codex", model: "gpt-5.4-mini", summary: "Prepared the report helper." } }
          ],
          modelCalls: []
        }
      ]
    };
    const duplicateAttemptHtml = agentWorkstreamHtml("run_duplicate_attempts");
    assert.match(duplicateAttemptHtml, /Prepared the report helper/);
    assert.match(duplicateAttemptHtml, /2 inactive attempts hidden/);
	    assert.match(duplicateAttemptHtml, /completed-attempt/);
	    assert.doesNotMatch(duplicateAttemptHtml, /stale-attempt-1/);
	    assert.doesNotMatch(duplicateAttemptHtml, /stale-attempt-2/);
	    assert.doesNotMatch(duplicateAttemptHtml, /interrupted-recovery-attempt/);
    assert.equal(
      runningSessionLabel({ role: "implementer", objective: "Prepare a patch-bundle-only implementation proposal for Aegis." }),
      "Prepare a patch-bundle-only implementation proposal for Aegis."
    );
    shellState.workspaceByRunId.run_pending = {
      run: { id: "run_pending", status: "queued", workflowTemplateId: "single-agent-coding" },
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      taskSessions: []
    };
    const pendingHtml = agentWorkstreamHtml("run_pending");
    assert.match(pendingHtml, /Agent work/);
    assert.match(pendingHtml, /Preparing workspace/);
    assert.doesNotMatch(pendingHtml, /Thinking|Starting agent/);
    assert.doesNotMatch(pendingHtml, /thinking-indicator/);
    assert.doesNotMatch(pendingHtml, /model pending|codex|gpt-5/);
    assert.match(pendingHtml, /Waiting for the first agent event/);
    shellState.workspaceByRunId.run_pending_contract = {
      run: { id: "run_pending_contract", status: "running", workflowTemplateId: "single-agent-coding" },
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      taskSessions: []
    };
    shellState.commandCenter = {
      activeRuns: [{
        run: { id: "run_pending_contract", status: "running" },
        humanFeedback: {
          status: "running",
          summary: "Fallback summary should not render.",
          statusEvent: {
            schemaVersion: "aegis.runtime-status.v1",
            source: "workflow",
            phase: "summary",
            state: "running",
            label: "Finalizing summary",
            detail: "Writing the final outcome.",
            runId: "run_pending_contract"
          }
        }
      }]
    };
    const pendingContractHtml = agentWorkstreamHtml("run_pending_contract");
    assert.match(pendingContractHtml, /Finalizing summary/);
    assert.match(pendingContractHtml, /Writing the final outcome/);
    assert.doesNotMatch(pendingContractHtml, /Preparing workspace/);
    shellState.workspaceByRunId.run_pending_model = {
      run: { id: "run_pending_model", status: "running", workflowTemplateId: "single-agent-coding" },
      summary: {
        latestModelCall: {
          provider: "codex",
          model: "gpt-5.4-mini",
          status: "running",
          promptKind: "coding-implementation-branch",
          taskId: "task_pending_model"
        }
      },
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      taskSessions: [],
      tasks: []
    };
    const pendingModelHtml = agentWorkstreamHtml("run_pending_model");
    assert.match(pendingModelHtml, /Drafting code changes/);
    assert.match(pendingModelHtml, /Waiting on model response/);
    assert.doesNotMatch(pendingModelHtml, /Preparing workspace/);
    assert.doesNotMatch(pendingModelHtml, /codex|gpt-5/);

    shellState.workspaceByRunId.run_event_stream_model = {
      run: { id: "run_event_stream_model", status: "running", workflowTemplateId: "single-agent-coding" },
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      taskSessions: [
        {
          session: { id: "event-model", runId: "run_event_stream_model", role: "coding-agent", status: "running", objective: "Handle a delegated coding task", artifactPaths: [] },
          eventStream: [{ type: "model.called", payload: { promptKind: "coding-implementation-branch", provider: "codex", model: "gpt-5.4-mini" } }],
          modelCalls: []
        }
      ]
    };
    shellState.commandCenter = { activeRuns: [] };
    const eventStreamModelHtml = agentWorkstreamHtml("run_event_stream_model");
    assert.match(eventStreamModelHtml, /Drafting code changes/);
    assert.match(eventStreamModelHtml, /Waiting on model response/);
    assert.doesNotMatch(eventStreamModelHtml, /Working on task|Preparing workspace|Calling codex/);

    shellState.workspaceByRunId.run_task_output = {
      run: { id: "run_task_output", status: "completed", workflowTemplateId: "single-agent-coding", workerProvider: "codex", workerModel: "gpt-5.4-mini" },
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      taskSessions: [],
      tasks: [
        {
          id: "task_output",
          runId: "run_task_output",
          role: "coding-agent",
          status: "completed",
          objective: "Deliver the requested code change",
          output: {
            summary: "Proposed the minimal change needed.",
            artifacts: ["work/result.json", "work/result.md"],
            modelCalls: [{ provider: "codex", model: "gpt-5.4-mini", status: "completed" }],
            toolUses: [
              { tool: "workspace.write-artifact", actionType: "workspace-write", target: "work/result.json", status: "completed" },
              { tool: "workspace.write-artifact", actionType: "workspace-write", target: "work/result.md", status: "completed" }
            ]
          }
        }
      ]
    };
    const taskOutputHtml = agentWorkstreamHtml("run_task_output");
    assert.match(taskOutputHtml, /Coding Agent/);
    assert.match(taskOutputHtml, /Proposed the minimal change needed\\./);
    assert.match(taskOutputHtml, /Wrote artifact work\\/result\\.md/);
    assert.match(taskOutputHtml, /result\\.json \\+1/);

    shellState.workspaceByRunId.run_task_running = {
      run: { id: "run_task_running", status: "running", workflowTemplateId: "single-agent-coding", workerProvider: "codex", workerModel: "gpt-5.4-mini" },
      summary: {
        latestModelCall: {
          provider: "codex",
          model: "gpt-5.4-mini",
          status: "running",
          promptKind: "coding-implementation-branch",
          taskId: "task_running"
        }
      },
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      taskSessions: [],
      tasks: [
        {
          id: "task_running",
          runId: "run_task_running",
          role: "coding-agent",
          status: "running",
          objective: "Prepare branch-backed repo edits",
          output: null
        }
      ]
    };
    const runningTaskOutputHtml = agentWorkstreamHtml("run_task_running");
    assert.match(runningTaskOutputHtml, /Drafting code changes/);
    assert.doesNotMatch(runningTaskOutputHtml, /Calling codex/);

    shellState.workspaceByRunId.run_contract_verifier = {
      run: { id: "run_contract_verifier", status: "running", workflowTemplateId: "single-agent-coding" },
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      taskSessions: [
        {
          session: { id: "verifier-contract", runId: "run_contract_verifier", taskId: "task_verifier", role: "verifier", status: "running", objective: "Verify proposed edits", artifactPaths: [] },
          eventStream: [{ type: "model.called", payload: { promptKind: "coding-implementation-branch", provider: "codex", model: "gpt-5.4-mini" } }],
          modelCalls: []
        }
      ]
    };
    shellState.commandCenter = {
      activeRuns: [{
        run: { id: "run_contract_verifier", status: "running" },
        humanFeedback: {
          status: "running",
          summary: "Fallback summary should not render.",
          statusEvent: {
            schemaVersion: "aegis.runtime-status.v1",
            source: "verifier",
            phase: "verification",
            state: "running",
            label: "Running verifier",
            detail: "npm run verify is checking the patch.",
            runId: "run_contract_verifier",
            taskSessionId: "verifier-contract"
          }
        }
      }]
    };
    const contractVerifierHtml = agentWorkstreamHtml("run_contract_verifier");
    assert.match(contractVerifierHtml, /Running verifier/);
    assert.match(contractVerifierHtml, /npm run verify is checking the patch/);
    assert.doesNotMatch(contractVerifierHtml, /Drafting code changes/);

    shellState.workspaceByRunId.run_contract_approval = {
      run: { id: "run_contract_approval", status: "waiting_for_approval", workflowTemplateId: "single-agent-coding" },
      runtimeEvidence: {
        worktree: {
          fileChanges: [{ path: "README.md", additions: 1, deletions: 0, status: "proposed" }]
        }
      },
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      taskSessions: [
        {
          session: { id: "approval-contract", runId: "run_contract_approval", taskId: "task_coding", role: "coding-agent", status: "running", objective: "Apply README edit", artifactPaths: [] },
          eventStream: [{ type: "model.called", payload: { promptKind: "coding-implementation-branch", provider: "codex", model: "gpt-5.4-mini" } }],
          modelCalls: []
        }
      ]
    };
    shellState.commandCenter = {
      activeRuns: [{
        run: { id: "run_contract_approval", status: "waiting_for_approval" },
        humanFeedback: {
          status: "needs-approval",
          summary: "Fallback summary should not render.",
          statusEvent: {
            schemaVersion: "aegis.runtime-status.v1",
            source: "approval",
            phase: "approval",
            state: "blocked",
            label: "Waiting for approval",
            detail: "Review the requested file changes before this run can continue.",
            runId: "run_contract_approval"
          }
        }
      }]
    };
    const contractApprovalHtml = agentWorkstreamHtml("run_contract_approval");
    assert.match(contractApprovalHtml, /Waiting for approval/);
    assert.match(contractApprovalHtml, /Review the requested file changes/);
    assert.match(contractApprovalHtml, /blocked/);
    assert.doesNotMatch(contractApprovalHtml, /Editing README\\.md/);

    shellState.workspaceByRunId.run_recovered_approval = {
      run: { id: "run_recovered_approval", status: "waiting_for_approval", workflowTemplateId: "coding-implementation" },
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      taskSessions: [
        {
          session: { id: "patch-empty", runId: "run_recovered_approval", taskId: "task_empty", role: "implementer", status: "completed", objective: "Create README", summary: "Patch author did not produce concrete repo edits.", artifactPaths: ["work/proposed-edits.json"], createdAt: "2026-05-21T10:00:00.000Z", updatedAt: "2026-05-21T10:00:10.000Z" },
          task: { id: "task_empty", output: { proposedEditCount: 0 } },
          modelCalls: [{ provider: "ollama", model: "qwen3-coder:480b", status: "completed", durationMs: 10000 }]
        },
        {
          session: { id: "verify-failed", runId: "run_recovered_approval", taskId: "task_verify_failed", role: "verifier", status: "failed", parentSessionId: "verify-parent", objective: "Verify proposed edits", summary: "Verifier command or artifact-quality checks failed.", artifactPaths: ["evals/verifier.txt"], createdAt: "2026-05-21T10:00:11.000Z", updatedAt: "2026-05-21T10:00:12.000Z" },
          task: { id: "task_verify_failed", output: { commandStatus: "passed", fileChanges: [] } },
          modelCalls: []
        },
        {
          session: { id: "patch-fixed", runId: "run_recovered_approval", taskId: "task_fixed", role: "implementer", status: "completed", parentSessionId: "patch-empty", objective: "Create README", summary: "Builder applied architect repair guidance to produce concrete repo edit proposals.", artifactPaths: ["work/proposed-edits.json"], createdAt: "2026-05-21T10:00:13.000Z", updatedAt: "2026-05-21T10:00:20.000Z" },
          task: { id: "task_fixed", output: { proposedEditCount: 1 } },
          modelCalls: [{ provider: "ollama", model: "qwen3-coder:480b", status: "completed", durationMs: 7000 }]
        },
        {
          session: { id: "verify-passed", runId: "run_recovered_approval", taskId: "task_verify_passed", role: "verifier", status: "completed", parentSessionId: "verify-failed", objective: "Verify proposed edits", summary: "Verifier command and artifact-quality checks passed.", artifactPaths: ["evals/verifier.txt"], createdAt: "2026-05-21T10:00:21.000Z", updatedAt: "2026-05-21T10:00:22.000Z" },
          task: { id: "task_verify_passed", output: { commandStatus: "passed", fileChanges: [{ path: "README.md", additions: 3, deletions: 0, status: "proposed" }] } },
          modelCalls: [],
          toolUses: [{ tool: "workspace.write-artifact", target: "evals/verifier.txt", status: "completed" }]
        }
      ]
    };
    const recoveredApprovalHtml = agentWorkstreamHtml("run_recovered_approval");
    assert.match(recoveredApprovalHtml, /Builder applied architect repair guidance/);
    assert.match(recoveredApprovalHtml, /Verifier command and artifact-quality checks passed/);
    assert.doesNotMatch(recoveredApprovalHtml, /Patch author did not produce concrete repo edits/);
    assert.doesNotMatch(recoveredApprovalHtml, /Verifier command or artifact-quality checks failed/);

    shellState.workspaceByRunId.run_task_failed_terminal = {
      run: { id: "run_task_failed_terminal", status: "failed", workflowTemplateId: "coding-implementation" },
      summary: {},
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      taskSessions: [],
      tasks: [
        {
          id: "task_failed_terminal",
          runId: "run_task_failed_terminal",
          role: "verifier",
          status: "failed",
          objective: "Verify proposed edits",
          output: {
            summary: "Verifier command or artifact-quality checks failed.",
            artifacts: ["evals/coding-verification.json"],
            toolUses: [
              { tool: "workspace.read-artifact", target: "work/proposed-edits.json", status: "running" }
            ]
          }
        }
      ]
    };
    const failedTerminalHtml = agentWorkstreamHtml("run_task_failed_terminal");
    assert.match(failedTerminalHtml, /Verifier command or artifact-quality checks failed/);
    assert.match(failedTerminalHtml, /failed/);
    assert.doesNotMatch(failedTerminalHtml, /Reading artifact/);
    assert.doesNotMatch(failedTerminalHtml, /work\\/proposed-edits\\.json/);

    const runningChat = agentChatOverlayHtml({
      session: { id: "implementer", runId: "run_visible", taskId: "task_implementer", role: "implementer", status: "running", objective: "Implement the change", artifactPaths: [] },
      dispatch: {},
      eventStream: [
        { type: "task_session.started", timestamp: "2026-05-05T14:00:00.000Z", actor: "implementer", payload: { taskSessionId: "implementer" } },
        { type: "model.output", timestamp: "2026-05-05T14:00:01.000Z", actor: "implementer", payload: { text: "Editing the implementation path." } }
      ],
      modelCalls: []
    });
    assert.match(runningChat, /agent-chat-form/);
    assert.match(runningChat, /Editing the implementation path/);
    assert.doesNotMatch(runningChat, /No queued steering messages/);
    assert.doesNotMatch(runningChat, /agent-chat-queue/);
    assert.match(runningChat, /Stop agent/);

    shellState.agentChat.sessionId = "implementer";
    shellState.agentChat.queue = [{ id: "queued_1", sessionId: "implementer", text: "Use the smaller patch path." }];
    shellState.agentChat.draft = "Check the verifier output first.";
    const queuedChat = agentChatOverlayHtml({
      session: { id: "implementer", runId: "run_visible", taskId: "task_implementer", role: "implementer", status: "running", objective: "Implement the change", artifactPaths: [] },
      dispatch: {},
      eventStream: [],
      modelCalls: []
    });
    assert.match(queuedChat, /Use the smaller patch path/);
    assert.match(queuedChat, /chat-queue-item/);
    assert.match(queuedChat, /data-agent-chat-steer-id/);
    assert.doesNotMatch(queuedChat, /data-agent-chat-edit-id/);
    assert.match(queuedChat, /data-agent-chat-delete-id/);
    assert.match(queuedChat, /Check the verifier output first/);
    assert.match(queuedChat, /Queue message/);

    const completedChat = agentChatOverlayHtml({
      session: { id: "planner", runId: "run_visible", taskId: "task_planner", role: "planner", status: "completed", objective: "Plan the change", summary: "Planner produced a plan.", artifactPaths: ["plan.md"] },
      dispatch: {},
      eventStream: [],
      modelCalls: []
    });
    assert.doesNotMatch(completedChat, /agent-chat-form/);
    assert.match(completedChat, /completed; use the side panel/);

    const tabsHtml = artifactPanelTabsHtml([
      { key: "run_visible::work/implementation.md", runId: "run_visible", path: "work/implementation.md", label: "implementation.md" }
    ], "run_visible::work/implementation.md");
    assert.match(tabsHtml, /artifact-tab active/);
    assert.match(tabsHtml, /data-artifact-tab-key/);
    assert.match(tabsHtml, /data-artifact-tab-close/);

    const changeCard = runFileChangesCardHtml([
      { path: "src/api/shell-js.ts", additions: 4, deletions: 2, status: "applied" },
      { path: "src/api/shell-css.ts", additions: 1, deletions: 0, status: "applied" },
      { path: "src/api/server.ts", additions: 2, deletions: 1, status: "applied" },
      { path: "tests/shell-ui-api.test.ts", additions: 8, deletions: 3, status: "applied" }
    ], "run_visible");
    assert.match(changeCard, /Edited 4 files/);
    assert.match(changeCard, /src\\/api\\/shell-js\\.ts/);
    assert.match(changeCard, /Show 1 more file/);
    assert.match(changeCard, /Collapse Files/);
    assert.match(changeCard, /compact-work-summary-hidden-files/);
    assert.match(changeCard, /fa-chevron-down/);
    assert.match(changeCard, /fa-chevron-up/);
    assert.match(changeCard, /compact-work-summary-review/);
    assert.match(changeCard, /data-open-inspector-run-id='run_visible'/);
    assert.match(changeCard, /compact-work-summary-undo/);
    assert.match(changeCard, /data-artifact-path='work\\/applied-diff\\.patch'/);
    assert.match(changeCard, /data-file-change-run-id='run_visible'/);
    assert.match(changeCard, /data-file-change-path='src\\/api\\/shell-js\\.ts'/);

    shellState.conversation = { events: [] };
    shellState.workspaceByRunId.run_worktree_only = {
      run: { id: "run_worktree_only", status: "completed", workflowTemplateId: "single-agent-coding" },
      summary: {
        currentCheckpoint: "completed",
        latestModelCall: { promptKind: "coding-implementation-branch", status: "completed" }
      },
      runtimeEvidence: {
        worktree: {
          available: true,
          changedFiles: ["src/api/routes/runs.ts", "tests/coordinator-api.test.ts"],
          fileChanges: [
            { path: "src/api/routes/runs.ts", additions: 72, deletions: 0, status: "applied" },
            { path: "tests/coordinator-api.test.ts", additions: 36, deletions: 0, status: "applied" }
          ]
        }
      },
      artifacts: { index: [{ path: "work/applied-diff.patch", label: "Applied Diff", purpose: "approval-bundle", previewType: "patch" }] },
      progress: { taskSessions: {} },
      taskSessions: []
    };
    shellState.primaryResultByRunId.run_worktree_only = {
      path: "final/summary.md",
      label: "Final summary",
      content: "Linked direct coordinator runs back to their project sessions."
    };
    const worktreeOnlyHtml = runFeedbackBodyHtml("run_worktree_only", {
      status: "completed",
      summary: "Done.",
      nextAction: "Review final summary.",
      artifactLinks: []
    }, { metadata: { finalSummaryArtifact: "final/summary.md" } });
    assert.match(worktreeOnlyHtml, /Edited 2 files/);
    assert.match(worktreeOnlyHtml, /\\+108/);
    assert.match(worktreeOnlyHtml, /-0/);
    assert.match(worktreeOnlyHtml, /src\\/api\\/routes\\/runs\\.ts/);
    assert.match(worktreeOnlyHtml, /\\+72/);
    assert.doesNotMatch(worktreeOnlyHtml, /changed in worktree/);
    assert.match(worktreeOnlyHtml, /compact-work-summary-undo/);
    assert.match(worktreeOnlyHtml, /data-artifact-path='work\\/applied-diff\\.patch'/);

    shellState.workspaceByRunId.run_completed_proposed = {
      run: { id: "run_completed_proposed", status: "completed", workflowTemplateId: "coding-implementation" },
      summary: { currentCheckpoint: "completed" },
      runtimeEvidence: {
        worktree: {
          fileChanges: [
            { path: "README.md", additions: 28, deletions: 0, status: "proposed" },
            { path: "src/readiness.js", additions: 56, deletions: 2, status: "proposed" }
          ]
        }
      },
      artifacts: { index: [{ path: "work/proposed-diff.patch", label: "Proposed Diff", purpose: "approval-bundle", previewType: "patch" }] },
      progress: { taskSessions: {} },
      taskSessions: []
    };
    shellState.primaryResultByRunId.run_completed_proposed = {
      path: "final/summary.md",
      label: "Final summary",
      content: [
        "# Final Summary",
        "",
        "## Outcome",
        "- I completed the durable coding workflow.",
        "- No changed files were recorded.",
        "- Deterministic verifier and artifact-quality checks passed.",
        "",
        "## Implementation Summary",
        "Applied repository edits captured from the isolated worktree."
      ].join("\\n")
    };
    const completedProposedHtml = runFeedbackBodyHtml("run_completed_proposed", {
      status: "completed",
      summary: "Done.",
      nextAction: "Review final summary.",
      artifactLinks: []
    }, { metadata: { finalSummaryArtifact: "final/summary.md" } });
    assert.match(completedProposedHtml, /2 files proposed, not applied/);
    assert.match(completedProposedHtml, /Proposed 2 files/);
    assert.match(completedProposedHtml, /Not applied to the project checkout/);
    assert.match(completedProposedHtml, /\\+84/);
    assert.match(completedProposedHtml, /Prepared repository edit proposals captured from the workflow artifacts/);
    assert.doesNotMatch(completedProposedHtml, /Changed 2 files|Edited 2 files/);
    assert.doesNotMatch(completedProposedHtml, /No changed files were recorded/);
    assert.doesNotMatch(completedProposedHtml, /Applied repository edits captured from the isolated worktree/);

    shellState.workspaceByRunId.run_failed_structured_output = {
      run: {
        id: "run_failed_structured_output",
        status: "failed",
        workflowTemplateId: "single-agent-coding",
        createdAt: "2026-05-21T10:00:00.000Z",
        updatedAt: "2026-05-21T10:03:30.000Z"
      },
      summary: {
        currentCheckpoint: "failed",
        lastFailure: {
          reason: 'Structured JSON output for coding-implementation failed validation after 2 attempt(s): [ { "code": "invalid_type", "expected": "string", "received": "array", "path": [ "edits", 0, "rationale" ], "message": "Expected string, received array" } ]'
        }
      },
      runtimeEvidence: { worktree: { fileChanges: [] } },
      artifacts: { index: [] },
      progress: { taskSessions: {} },
      taskSessions: [
        {
          session: { id: "coding-failed", runId: "run_failed_structured_output", role: "coding-agent", status: "failed", summary: "Structured JSON output failed.", createdAt: "2026-05-21T10:01:00.000Z", updatedAt: "2026-05-21T10:02:00.000Z" },
          modelCalls: [{ provider: "ollama", model: "qwen3-coder:480b-cloud", status: "failed", durationMs: 12000 }],
          eventStream: []
        }
      ]
    };
    shellState.primaryResultByRunId.run_failed_structured_output = {
      path: "final/summary.md",
      label: "Final summary",
      content: [
        "I could not complete the run.",
        "",
        'Reason: Structured JSON output for coding-implementation failed validation after 2 attempt(s): [ { "code": "invalid_type", "expected": "string", "received": "array", "path": [ "edits", 0, "rationale" ], "message": "Expected string, received array" } ]',
        "",
        "Failed task sessions:",
        "coding-agent: Structured JSON output for coding-implementation failed validation after 2 attempt(s): Expected ',' or '}' after property value in JSON at position 1312",
        "coding-agent: Structured JSON output for coding-implementation failed validation after 2 attempt(s): [ { \\\"code\\\": \\\"invalid_type\\\" } ]",
        "",
        "Open the run details for the failing task session, logs, and artifacts."
      ].join("\\n")
    };
    const failedStructuredHtml = runFeedbackBodyHtml("run_failed_structured_output", {
      status: "failed",
      summary: "Run failed.",
      nextAction: "Open run details.",
      artifactLinks: []
    }, { metadata: { finalSummaryArtifact: "final/summary.md" } });
    assert.match(failedStructuredHtml, /model returned structured output that did not match the coding contract/i);
    assert.match(failedStructuredHtml, /Run time 3m 30s/);
    assert.match(failedStructuredHtml, /Agent task time 1m 00s/);
    assert.match(failedStructuredHtml, /Model time 12s/);
    assert.doesNotMatch(failedStructuredHtml, /invalid_type/);
    assert.doesNotMatch(failedStructuredHtml, /Failed task sessions/);
    assert.doesNotMatch(failedStructuredHtml, /Expected string, received array/);

    shellState.workspaceByRunId.run_active_order = {
      run: { id: "run_active_order", status: "running", workflowTemplateId: "single-agent-coding" },
      runtimeEvidence: {
        worktree: {
          fileChanges: [
            { path: "README.md", additions: 49, deletions: 0, status: "proposed" },
            { path: "src/ticket-prioritizer.js", additions: 116, deletions: 0, status: "proposed" }
          ]
        }
      },
      artifacts: { index: [{ path: "work/proposed-diff.patch", label: "Proposed Diff", purpose: "approval-bundle" }] },
      progress: { taskSessions: {} },
      taskSessions: [
        {
          session: { id: "coding-active", runId: "run_active_order", taskId: "task_coding", role: "coding-agent", status: "running", objective: "Deliver code change", artifactPaths: [] },
          eventStream: [{ type: "model.called", payload: { promptKind: "coding-implementation-branch", provider: "codex", model: "gpt-5.4-mini" } }],
          modelCalls: []
        }
      ]
    };
    const activeOrderHtml = runFeedbackBodyHtml("run_active_order", {
      status: "running",
      summary: "1 agent running.",
      nextAction: "",
      artifactLinks: []
    }, {});
    assert.match(activeOrderHtml, /1 agent running/);
    assert.doesNotMatch(activeOrderHtml, /Agent artifacts/);
    assert.doesNotMatch(activeOrderHtml, /run-artifact-links/);
    assert.match(activeOrderHtml, /Changed 2 files/);
    assert.doesNotMatch(activeOrderHtml, /Monitor progress/);
    shellState.commandCenter = {
      activeRuns: [
        {
          run: { id: "run_active_order", status: "running" },
          humanFeedback: {
            status: "running",
            summary: "1 agent running.",
            nextAction: "",
            artifactLinks: []
          }
        }
      ]
    };
    const activeMessageHtml = messageHtml({
      id: "run-link-active-order",
      source: "coordinator",
      type: "run-link",
      runId: "run_active_order",
      content: "1 agent running."
    });
    assert.equal((activeMessageHtml.match(/Changed 2 files/g) || []).length, 1);
    assert.ok(activeMessageHtml.indexOf("Agent work") < activeMessageHtml.indexOf("Changed 2 files"));
    assert.doesNotMatch(activeMessageHtml, /Proposed README\\.md/);
    shellState.conversation = {
      events: [
        { id: "run-link-active-order", source: "coordinator", type: "run-link", runId: "run_active_order", content: "1 agent running." },
        {
          id: "handoff-active-order",
          source: "coordinator",
          type: "message",
          runId: "run_active_order",
          content: "Patch author prepared 2 repo edit proposal(s).",
          metadata: {
            action: "coordinator-handoff",
            handoffKind: "completed",
            appliedFileChanges: [
              { path: "README.md", additions: 49, deletions: 0, status: "proposed" },
              { path: "src/ticket-prioritizer.js", additions: 116, deletions: 0, status: "proposed" }
            ]
          }
        }
      ]
    };
    const representedHandoffHtml = messageHtml(shellState.conversation.events[1]);
    assert.equal(representedHandoffHtml, "");
    const activeConversationWithHandoffHtml = shellState.conversation.events.map(messageHtml).join("");
    assert.equal((activeConversationWithHandoffHtml.match(/Changed 2 files/g) || []).length, 1);
    shellState.conversation.events[1] = {
      id: "handoff-active-applied",
      source: "agent",
      type: "message",
      runId: "run_active_order",
      content: "Approved by user.\\n\\nApproved files:\\n- README.md\\n- src/ticket-prioritizer.js",
      metadata: {
        approvalState: "applied",
        approvedBy: "user",
        appliedFileChanges: [
          { path: "README.md", additions: 49, deletions: 0, status: "applied" },
          { path: "src/ticket-prioritizer.js", additions: 116, deletions: 0, status: "applied" }
        ]
      }
    };
    assert.equal(messageHtml(shellState.conversation.events[1]), "");
    shellState.workspaceByRunId.run_active_order.approvals = [
      {
        id: "approval_active_order",
        actionType: "repo-write",
        status: "pending",
        evidence: {
          fileCount: 2,
          files: [
            { path: "README.md", additions: 49, deletions: 0, status: "pending-approval" },
            { path: "src/ticket-prioritizer.js", additions: 116, deletions: 0, status: "pending-approval" }
          ]
        }
      }
    ];
    shellState.conversation.events[1] = {
      id: "handoff-active-approval",
      source: "coordinator",
      type: "message",
      runId: "run_active_order",
      content: "I prepared the repo changes and need your approval before I write them into the repository.\\n\\nFiles pending approval:\\n- README.md\\n- src/ticket-prioritizer.js",
      metadata: {
        action: "coordinator-handoff",
        handoffKind: "approval-required",
        files: [
          { path: "README.md", operation: "modify" },
          { path: "src/ticket-prioritizer.js", operation: "modify" }
        ]
      }
    };
    assert.equal(messageHtml(shellState.conversation.events[1]), "");
    shellState.workspaceByRunId.run_active_order.approvals = [];
    shellState.conversation.events = [
      { id: "run-link-active-order", source: "coordinator", type: "run-link", runId: "run_active_order", content: "Run completed." },
      {
        id: "handoff-active-approval-stale",
        source: "coordinator",
        type: "message",
        runId: "run_active_order",
        content: "I prepared the repo changes and need your approval before I write them into the repository.\\n\\nFiles pending approval:\\n- README.md\\n- src/ticket-prioritizer.js",
        metadata: {
          action: "coordinator-handoff",
          handoffKind: "approval-required",
          files: [
            { path: "README.md", operation: "modify" },
            { path: "src/ticket-prioritizer.js", operation: "modify" }
          ]
        }
      },
      {
        id: "handoff-active-completed",
        source: "coordinator",
        type: "message",
        runId: "run_active_order",
        content: "Applied approved file changes.",
        metadata: {
          action: "coordinator-handoff",
          handoffKind: "completed",
          approvalState: "applied",
          appliedFileChanges: [
            { path: "README.md", additions: 49, deletions: 0, status: "applied" },
            { path: "src/ticket-prioritizer.js", additions: 116, deletions: 0, status: "applied" }
          ]
        }
      }
    ];
    assert.equal(messageHtml(shellState.conversation.events[1]), "");
    shellState.workspaceByRunId.run_active_order.approvals = [
      {
        id: "approval_active_order",
        actionType: "repo-write",
        status: "pending",
        evidence: {
          fileCount: 2,
          files: [
            { path: "README.md", additions: 49, deletions: 0, status: "pending-approval" },
            { path: "src/ticket-prioritizer.js", additions: 116, deletions: 0, status: "pending-approval" }
          ]
        }
      }
    ];
    shellState.conversation.events = [
      { id: "run-link-active-order", source: "coordinator", type: "run-link", runId: "run_active_order", content: "1 agent running." },
      {
        id: "handoff-active-approval",
        source: "coordinator",
        type: "message",
        runId: "run_active_order",
        content: "I prepared the repo changes and need your approval before I write them into the repository.\\n\\nFiles pending approval:\\n- README.md\\n- src/ticket-prioritizer.js",
        metadata: {
          action: "coordinator-handoff",
          handoffKind: "approval-required",
          files: [
            { path: "README.md", operation: "modify" },
            { path: "src/ticket-prioritizer.js", operation: "modify" }
          ]
        }
      }
    ];
    const guardedActiveCardHtml = runFeedbackBodyHtml("run_active_order", {
      status: "running",
      summary: "1 agent running.",
      nextAction: "",
      artifactLinks: []
    }, {}, { omitChangeCard: false }) + agentWorkstreamHtml("run_active_order");
    const guardedMessageHtml = "<article>" + guardedActiveCardHtml +
      (guardedActiveCardHtml.indexOf("compact-work-summary") >= 0 ? "" : runFileChangesCardHtml(aggregateRunFileChanges("run_active_order", {}), "run_active_order")) +
      "</article>";
    assert.equal((guardedMessageHtml.match(/Changed 2 files/g) || []).length, 1);
    assert.equal(htmlIncludesRunFileChangesCard("<section class='run-file-changes compact-work-summary'>Changed</section>"), true);
    const orderedConversationHtml = conversationMessagesWithRuntimeTimelineHtml([
      { id: "user-active-order", source: "user", type: "message", content: "Run the task.", createdAt: "2026-05-21T10:30:00.000Z" },
      { id: "run-link-active-order", source: "coordinator", type: "run-link", runId: "run_active_order", content: "1 agent running.", createdAt: "2026-05-21T10:30:01.000Z" }
    ], "<section class='conversation-runtime-timeline-inline'>progress</section>", { id: "user-active-order", createdAt: "2026-05-21T10:30:00.000Z" }, true);
    assert.ok(orderedConversationHtml.indexOf("conversation-runtime-timeline-inline") < orderedConversationHtml.indexOf("Agent work"));

    shellState.workspaceByRunId.run_visible.run.status = "completed";
    shellState.workspaceByRunId.run_visible.summary = {
      currentCheckpoint: "completed",
      latestModelCall: { promptKind: "coding-implementation", status: "completed" }
    };
	    shellState.workspaceByRunId.run_visible.artifacts.index = [
	      { path: "final/summary.md", label: "final/summary.md", purpose: "final" }
	    ];
	    const preferredPrimary = choosePrimaryResultArtifact({
	      artifacts: {
	        index: [
	          { path: "work/implementation.md", label: "Implementation", purpose: "work", previewType: "markdown" },
	          { path: "final/summary.md", label: "Summary", purpose: "final", previewType: "markdown" }
	        ]
	      }
	    });
	    assert.equal(preferredPrimary.path, "final/summary.md");
	    shellState.primaryResultByRunId.run_visible = {
	      path: "final/summary.md",
      label: "Final summary",
      content: "Implemented the dashboard summary.\\n\\n## Changed files\\n- src/api/shell-js.ts: updated the renderer.\\n\\n## Artifacts\\n- coordinator/delegation-plan.json\\n- repo-worktree/.gitignore\\n\\n## Checks\\n- npm run build"
    };
    shellState.conversation = {
      events: [
        {
          id: "handoff-applied-stats",
          source: "coordinator",
          type: "message",
          runId: "run_visible",
          content: "Applied: 2 files - approved by policy.",
          metadata: {
            action: "coordinator-handoff",
            approvalState: "applied",
            appliedFileChanges: [
              { path: "src/api/shell-js.ts", additions: 116, deletions: 33, status: "applied" },
              { path: "tests/shell-ui-api.test.ts", additions: 5, deletions: 1, status: "applied" }
            ]
          }
        }
      ]
    };
    const feedbackHtml = runFeedbackBodyHtml("run_visible", {
      status: "completed",
      summary: "Done.",
      nextAction: "Review final summary.",
      artifactLinks: []
    }, { metadata: { finalSummaryArtifact: "final/summary.md" } });
    assert.match(feedbackHtml, /Run completed/);
    assert.match(feedbackHtml, /Implemented the dashboard summary/);
    assert.doesNotMatch(feedbackHtml, /updated the renderer/);
    assert.doesNotMatch(feedbackHtml, /coordinator\\/delegation-plan\\.json/);
    assert.doesNotMatch(feedbackHtml, /repo-worktree\\/\\.gitignore/);
    assert.match(feedbackHtml, /compact-work-summary/);
    assert.match(feedbackHtml, /Applied by policy/);
    assert.match(feedbackHtml, /\\+121/);
    assert.match(feedbackHtml, /-34/);
    assert.doesNotMatch(feedbackHtml, /run-artifact-links/);
    assert.doesNotMatch(feedbackHtml, /Agent artifacts/);
    assert.doesNotMatch(feedbackHtml, /data-artifact-path='final\\/summary\\.md'/);
    shellState.workspaceByRunId.run_research_final = {
      run: { id: "run_research_final", status: "completed", workflowTemplateId: "research-memo" },
      summary: { currentCheckpoint: "completed" },
      runtimeEvidence: { worktree: { fileChanges: [] } },
      artifacts: { index: [{ path: "research/memo.md", label: "Memo", purpose: "research", previewType: "markdown" }] },
      progress: { taskSessions: {} },
      taskSessions: []
    };
    shellState.primaryResultByRunId.run_research_final = {
      path: "final/summary.md",
      label: "Final summary",
      content: [
        "# Final Summary",
        "",
        "Goal: Queue research-memo workflow for local project analysis",
        "",
        "## Outcome",
        "- Research workflow completed successfully.",
        "",
        "## Artifacts",
        "- coordinator/delegation-plan.json",
        "- research/memo.md",
        "",
        "## Follow-ups",
        "- Memo is ready for local inspection."
      ].join("\\n")
    };
    const researchFinalHtml = runFeedbackBodyHtml("run_research_final", {
      status: "completed",
      summary: "Done.",
      nextAction: "Review final summary.",
      artifactLinks: []
    }, { metadata: { finalSummaryArtifact: "final/summary.md" } });
    assert.match(researchFinalHtml, /Research workflow completed successfully/);
    assert.match(researchFinalHtml, /Memo is ready for local inspection/);
    assert.doesNotMatch(researchFinalHtml, /Goal: Queue research-memo/);
    assert.equal(researchFinalHtml.includes("coordinator/delegation-plan.json"), false);
    assert.equal(researchFinalHtml.includes("research/memo.md"), false);
	    const legacyGoalFirstExcerpt = finalWorkSummaryExcerpt([
	      "# Final Summary",
	      "",
	      "Goal: Run workflow single-agent-coding with a very long delegated coding request that should not dominate the visible summary.",
	      "",
	      "## Outcome",
	      "- I applied the approved patch to the repository checkout.",
	      "",
	      "## Updated Files",
	      "- src/ticket-prioritizer.js (+20/-2)"
	    ].join("\\n"));
	    assert.match(legacyGoalFirstExcerpt, /## Outcome/);
	    assert.doesNotMatch(legacyGoalFirstExcerpt, /Goal: Run workflow/);
	    const headingGoalExcerpt = finalWorkSummaryExcerpt([
	      "# Final Summary",
	      "",
	      "## Goal",
	      "Run a writable single-agent coding workflow in the fixture project.",
	      "",
	      "## Outcome",
	      "- I applied the approved patch to the repository checkout."
	    ].join("\\n"));
	    assert.match(headingGoalExcerpt, /## Outcome/);
	    assert.doesNotMatch(headingGoalExcerpt, /## Goal|fixture project/);

	    shellState.workspaceByRunId.run_visible.run.status = "failed";
    shellState.workspaceByRunId.run_visible.summary = {
      currentCheckpoint: "failed",
      lastFailure: { source: "job", reason: "verifier-failed-after-repair", timestamp: "2026-05-05T14:02:00.000Z" },
      latestModelCall: { promptKind: "coding-implementation", status: "failed" }
    };
    const failedFeedbackHtml = runFeedbackBodyHtml("run_visible", {
      status: "failed",
      summary: "Model call failed.",
      nextAction: "Open the run workspace.",
      artifactLinks: []
    }, { metadata: { finalSummaryArtifact: "final/summary.md" } });
    assert.match(failedFeedbackHtml, /Run failed/);
    assert.match(failedFeedbackHtml, /Verification failed; inspect the verifier output before retrying or promoting the run/);
    assert.match(failedFeedbackHtml, /Implemented the dashboard summary/);
    assert.doesNotMatch(failedFeedbackHtml, /Model call failed/);
    shellState.workspaceByRunId.run_visible.summary.lastFailure.reason = "PORT=4329 npm start failed with listen EPERM on 127.0.0.1:4329";
    const runtimeBlockedFeedbackHtml = runFeedbackBodyHtml("run_visible", {
      status: "failed",
      summary: "Runtime verifier failed.",
      nextAction: "Open the run workspace.",
      artifactLinks: []
    }, { metadata: { finalSummaryArtifact: "final/summary.md" } });
    assert.match(runtimeBlockedFeedbackHtml, /I could not verify the runtime because local service binding was denied/);
    assert.doesNotMatch(runtimeBlockedFeedbackHtml, /listen EPERM/);
    shellState.workspaceByRunId.run_visible.summary.lastFailure.reason = "browser.capture-page failed: Chrome exited unexpectedly";
    const browserFailedFeedbackHtml = runFeedbackBodyHtml("run_visible", {
      status: "failed",
      summary: "Browser capture failed.",
      nextAction: "Open the run workspace.",
      artifactLinks: []
    }, { metadata: { finalSummaryArtifact: "final/summary.md" } });
    assert.match(browserFailedFeedbackHtml, /Browser inspection failed because the browser tooling was unavailable or crashed/);
    assert.doesNotMatch(browserFailedFeedbackHtml, /Chrome exited unexpectedly/);
    shellState.workspaceByRunId.run_visible.summary.lastFailure.reason = "Task stopped by operator.";
    const operatorStoppedFeedbackHtml = runFeedbackBodyHtml("run_visible", {
      status: "failed",
      summary: "Task stopped by operator.",
      nextAction: "Open the run workspace.",
      artifactLinks: []
    }, { metadata: { finalSummaryArtifact: "final/summary.md" } });
    assert.match(operatorStoppedFeedbackHtml, /The run was stopped by the operator/);

    shellState.primaryResultByRunId.run_visible = {
      path: "work/implementation.md",
      label: "Implementation",
      content: "Partial implementation details."
    };
    shellState.workspaceByRunId.run_visible.summary.lastFailure.reason = "Model call failed.";
    const failedPartialHtml = runFeedbackBodyHtml("run_visible", {
      status: "failed",
      summary: "Model call failed.",
      nextAction: "Open the run workspace.",
      artifactLinks: []
    }, { metadata: {} });
    assert.match(failedPartialHtml, /Run failed/);
    assert.match(failedPartialHtml, /Model call failed/);
    assert.doesNotMatch(failedPartialHtml, /Partial implementation details/);

    shellState.conversation = { events: [] };
    shellState.workspaceByRunId.run_visible.run.status = "canceled";
    shellState.workspaceByRunId.run_visible.summary = {
      currentCheckpoint: "canceled",
      latestModelCall: { promptKind: "coding-implementation", status: "failed", error: "Run was canceled before this model call completed." }
    };
    shellState.workspaceByRunId.run_visible.taskSessions = [
      {
        session: { id: "canceled", runId: "run_visible", role: "coding-agent", status: "canceled", summary: "Task stopped by operator.", artifactPaths: [] },
        eventStream: [],
        modelCalls: [],
        toolUses: [],
        fileChanges: []
      }
    ];
    shellState.primaryResultByRunId.run_visible = null;
    const canceledFeedbackHtml = runFeedbackBodyHtml("run_visible", {
      status: "canceled",
      summary: "Canceled.",
      nextAction: "Open run details.",
      artifactLinks: []
    }, { metadata: {} });
    assert.match(canceledFeedbackHtml, /Run canceled/);
    assert.match(canceledFeedbackHtml, /Task stopped by operator/);
    assert.match(canceledFeedbackHtml, /No file changes recorded/);

    shellState.primaryResultByRunId.run_visible = {
      path: "goal.md",
      label: "Goal",
      content: "Implement release readiness cockpit feature"
    };
    const canceledGoalArtifactHtml = runFeedbackBodyHtml("run_visible", {
      status: "canceled",
      summary: "Canceled.",
      nextAction: "Open run details.",
      artifactLinks: []
    }, { metadata: {} });
    assert.match(canceledGoalArtifactHtml, /Run canceled/);
    assert.doesNotMatch(canceledGoalArtifactHtml, /Source: Goal|Implement release readiness cockpit feature/);

    shellState.primaryResultByRunId.run_visible = {
      path: "final/summary.md",
      label: "Final summary",
      content: "Implemented the dashboard summary.\\n\\n## Changed files\\n- src/api/shell-js.ts: updated the renderer.\\n\\n## Artifacts\\n- coordinator/delegation-plan.json\\n- repo-worktree/.gitignore\\n\\n## Checks\\n- npm run build"
    };

    shellState.workspaceByRunId.run_visible.approvals = [
      {
        id: "approval_repo",
        actionType: "repo-write",
        riskLevel: "high",
        reason: "Repository writes require approval.",
        status: "pending",
        evidence: {
          fileCount: 1,
          patchBundleHash: "abc1234567890abcdef",
          requestedArtifact: "reviews/review.md",
          patchBundleArtifact: "work/repo-write-bundle.json",
          patchArtifact: "work/proposed-diff.patch",
          scopeReportArtifact: "evals/repo-write-scope.json",
          inspectionArtifact: "evals/patch-inspection.json",
          files: [{ path: "src/api/shell-js.ts", operation: "modify" }]
        }
      }
    ];
    const runningStatusEvent = {
      schemaVersion: "aegis.runtime-status.v1",
      source: "workflow",
      phase: "summary",
      state: "running",
      label: "Finalizing summary",
      detail: "Writing the final outcome.",
      runId: "run_visible"
    };
    const runningFeedbackHtml = runFeedbackBodyHtml("run_visible", {
      status: "running",
      summary: "Fallback running summary.",
      nextAction: "",
      artifactLinks: [],
      statusEvent: runningStatusEvent
    }, {});
    assert.match(runningFeedbackHtml, /Writing the final outcome/);
    assert.doesNotMatch(runningFeedbackHtml, /Fallback running summary/);

    const approvalStatusEvent = {
      schemaVersion: "aegis.runtime-status.v1",
      source: "approval",
      phase: "approval",
      state: "blocked",
      label: "Waiting for approval",
      detail: "Review the exact patch before applying.",
      runId: "run_visible"
    };
    shellState.commandCenter = {
      activeRuns: [{
        run: { id: "run_visible", status: "waiting_for_approval" },
        humanFeedback: {
          status: "needs-approval",
          summary: "Fallback approval summary should not render.",
          statusEvent: approvalStatusEvent
        }
      }]
    };
    const approvalHtml = runFeedbackBodyHtml("run_visible", {
      status: "needs-approval",
      summary: "Blocked.",
      nextAction: "Review approval.",
      artifactLinks: [],
      statusEvent: approvalStatusEvent
    }, {});
    assert.match(approvalHtml, /run-approval-card/);
    assert.match(approvalHtml, /Waiting for approval/);
    assert.match(approvalHtml, /Repository write/);
    assert.match(approvalHtml, /Review the exact patch before applying/);
    assert.doesNotMatch(approvalHtml, /Blocked\\./);
    assert.match(approvalHtml, /data-approval-decision='approve'/);
    assert.match(approvalHtml, /bundle abc123456789/);
    assert.doesNotMatch(approvalHtml, /work\\/repo-write-bundle\\.json/);
    assert.match(approvalHtml, /src\\/api\\/shell-js\\.ts/);
    assert.match(approvalHtml, /Review before approving/);
    assert.match(approvalHtml, /data-artifact-path='work\\/proposed-diff\\.patch'/);
    assert.match(approvalHtml, /View inspection/);
    assert.match(approvalHtml, /data-artifact-path='evals\\/patch-inspection\\.json'/);

    const gitDiff = [
      "diff --git a/src/api/shell-js.ts b/src/api/shell-js.ts",
      "--- a/src/api/shell-js.ts",
      "+++ b/src/api/shell-js.ts",
      "@@ -1 +1 @@",
      "-old",
      "+new",
      "diff --git a/src/api/shell-css.ts b/src/api/shell-css.ts",
      "--- a/src/api/shell-css.ts",
      "+++ b/src/api/shell-css.ts",
      "@@ -1 +1 @@",
      "-old css",
      "+new css"
    ].join("\\n");
    const focusedGitDiff = extractFileDiff(gitDiff, "src/api/shell-css.ts");
    assert.match(focusedGitDiff, /shell-css/);
    assert.doesNotMatch(focusedGitDiff, /shell-js/);

    const proposedDiff = [
      "--- a/src/api/shell-html.ts",
      "+++ b/src/api/shell-html.ts",
      "@@ -1 +1 @@",
      "-old html",
      "+new html",
      "--- a/src/api/shell-js.ts",
      "+++ b/src/api/shell-js.ts",
      "@@ -1 +1 @@",
      "-old js",
      "+new js"
    ].join("\\n");
    const focusedProposedDiff = extractFileDiff(proposedDiff, "src/api/shell-js.ts");
    assert.match(focusedProposedDiff, /new js/);
    assert.doesNotMatch(focusedProposedDiff, /new html/);
  `).runInNewContext(context);
});

test("shell task session panel refreshes to the terminal snapshot", async () => {
  const elements: Record<string, any> = {};
  for (const id of ["artifact-panel-tabs", "artifact-panel-title", "artifact-panel-meta", "artifact-panel-content", "panel-kicker"]) {
    elements[id] = {
      hidden: false,
      innerHTML: "",
      textContent: "",
      classList: {
        add() {},
        remove() {},
        toggle() {}
      },
      addEventListener() {},
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      }
    };
  }

  const terminalDetails = {
    session: {
      id: "session_terminal",
      runId: "run_terminal",
      role: "implementer",
      status: "failed",
      objective: "Implement the change",
      summary: "Verifier failed after the implementation was applied."
    },
    profileRegistryEntry: {
      provider: "codex",
      model: "gpt-5.4-mini"
    },
    events: [
      {
        type: "task_session.failed",
        actor: "system",
        timestamp: "2026-05-08T19:00:00.000Z",
        payload: {
          summary: "Verifier failed after the implementation was applied."
        }
      }
    ],
    task: {
      objective: "Implement the change"
    },
    evaluations: [],
    trace: [],
    artifacts: ["final/summary.md", "logs/session.log"],
    modelCalls: [],
    toolUses: [],
    contextPackets: [],
    fileChanges: [],
    dispatch: {
      dependencySessionIds: [],
      dependencyStatuses: [],
      dependencyRollup: {
        total: 0,
        completed: 0,
        waiting: 0,
        failed: 0,
        blocked: 0,
        ready: true,
        waitingSessionIds: []
      },
      ready: true,
      expectedArtifactPaths: ["final/summary.md"],
      dispatchReason: "direct-task",
      attempt: 1
    },
    progress: {
      percent: 100,
      statusLabel: "Failed",
      dependencies: {
        total: 0,
        completed: 0,
        waiting: 0,
        failed: 0,
        blocked: 0
      },
      artifacts: {
        expected: 1,
        produced: 2,
        missingExpectedPaths: []
      },
      guidance: {
        total: 0,
        pending: 0,
        consumed: 0
      },
      activity: {
        events: 1,
        traceEvents: 0,
        modelCalls: 0,
        toolUses: 0,
        evaluations: 0
      }
    },
    eventStream: []
  };
  const requestedPaths: string[] = [];
  const context = {
    assert,
    fetch: async (path: string) => {
      requestedPaths.push(path);
      return {
        ok: true,
        async json() {
          return terminalDetails;
        }
      };
    },
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      },
      querySelector(selector: string) {
        return selector === ".panel-kicker" ? elements["panel-kicker"] : null;
      },
      querySelectorAll() {
        return [];
      },
      getElementById(id: string) {
        return elements[id] || null;
      }
    },
    window: {
      clearTimeout,
      setTimeout
    }
  };

  const result = await new vm.Script(`${SHELL_JS}
    (async () => {
      shellState.artifactPanel.open = true;
      shellState.artifactPanel.contextSessionId = "session_terminal";
      shellState.workspaceByRunId.run_terminal = {
        run: {
          id: "run_terminal",
          status: "failed",
          workflowTemplateId: "single-agent-coding"
        },
        artifacts: { index: [] },
        taskSessions: [
          {
            session: {
              id: "session_terminal",
              runId: "run_terminal"
            }
          }
        ]
      };
      shellState.taskSessionDetailsById.session_terminal = {
        session: {
          id: "session_terminal",
          runId: "run_terminal",
          role: "implementer",
          status: "running",
          objective: "Implement the change"
        },
        profileRegistryEntry: {
          provider: "codex",
          model: "gpt-5.4-mini"
        },
        events: [],
        task: {
          objective: "Implement the change"
        },
        evaluations: [],
        trace: [],
        artifacts: [],
        modelCalls: [],
        toolUses: [],
        contextPackets: [],
        fileChanges: [],
        dispatch: {
          dependencySessionIds: [],
          dependencyStatuses: [],
          dependencyRollup: {
            total: 0,
            completed: 0,
            waiting: 0,
            failed: 0,
            blocked: 0,
            ready: true,
            waitingSessionIds: []
          },
          ready: true,
          expectedArtifactPaths: [],
          dispatchReason: "direct-task",
          attempt: 1
        },
        progress: {
          percent: 15,
          statusLabel: "Running",
          dependencies: {
            total: 0,
            completed: 0,
            waiting: 0,
            failed: 0,
            blocked: 0
          },
          artifacts: {
            expected: 1,
            produced: 0,
            missingExpectedPaths: ["final/summary.md"]
          },
          guidance: {
            total: 0,
            pending: 0,
            consumed: 0
          },
          activity: {
            events: 0,
            traceEvents: 0,
            modelCalls: 0,
            toolUses: 0,
            evaluations: 0
          }
        },
        eventStream: []
      };
      await refreshOpenTaskSessionPanel("run_terminal");
      return {
        status: shellState.taskSessionDetailsById.session_terminal.session.status,
        html: document.getElementById("artifact-panel-content").innerHTML
      };
    })()
  `).runInNewContext(context);

  assert.deepEqual(requestedPaths, ["/task-sessions/session_terminal"]);
  assert.equal(result.status, "failed");
  assert.match(result.html, /final\/summary\.md/);
  assert.match(result.html, /logs\/session\.log/);
  assert.doesNotMatch(result.html, /data-agent-chat-session-id/);
});

test("shell run refresh preserves artifact panel while the user is interacting with it", async () => {
  const elements: Record<string, any> = {};
  for (const id of ["artifact-panel-tabs", "artifact-panel-title", "artifact-panel-meta", "artifact-panel-content", "panel-kicker", "artifact-panel"]) {
    elements[id] = {
      hidden: false,
      innerHTML: id === "artifact-panel-content" ? "keep current artifact list" : "",
      textContent: "",
      classList: {
        add() {},
        remove() {},
        toggle() {}
      },
      addEventListener() {},
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      },
      contains() {
        return true;
      }
    };
  }

  const requestedPaths: string[] = [];
  const context = {
    assert,
    fetch: async (path: string) => {
      requestedPaths.push(path);
      throw new Error("refresh should be skipped while artifact panel is in use");
    },
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      activeElement: null,
      addEventListener() {},
      body: {
        addEventListener() {}
      },
      querySelector(selector: string) {
        return selector === ".panel-kicker" ? elements["panel-kicker"] : null;
      },
      querySelectorAll() {
        return [];
      },
      getElementById(id: string) {
        return elements[id] || null;
      }
    },
    window: {
      clearTimeout,
      setTimeout
    }
  };

  const result = await new vm.Script(`${SHELL_JS}
    (async () => {
      shellState.artifactPanel.open = true;
      shellState.artifactPanel.hovered = true;
      shellState.artifactPanel.contextSessionId = "session_running";
      shellState.workspaceByRunId.run_running = {
        run: {
          id: "run_running",
          status: "running"
        },
        taskSessions: [
          {
            session: {
              id: "session_running",
              runId: "run_running"
            }
          }
        ]
      };
      await refreshOpenTaskSessionPanel("run_running");
      return document.getElementById("artifact-panel-content").innerHTML;
    })()
  `).runInNewContext(context);

  assert.deepEqual(requestedPaths, []);
  assert.equal(result, "keep current artifact list");
});

test("shell task session panel opens live agent sessions as agent chat", async () => {
  const elements: Record<string, any> = {};
  for (const id of ["artifact-panel-tabs", "artifact-panel-title", "artifact-panel-meta", "artifact-panel-content", "panel-kicker"]) {
    elements[id] = {
      hidden: false,
      innerHTML: "",
      textContent: "",
      classList: {
        add() {},
        remove() {},
        toggle() {}
      },
      addEventListener() {},
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      }
    };
  }

  const context = {
    assert,
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      },
      querySelector(selector: string) {
        return selector === ".panel-kicker" ? elements["panel-kicker"] : null;
      },
      querySelectorAll() {
        return [];
      },
      getElementById(id: string) {
        return elements[id] || null;
      }
    },
    window: {
      clearTimeout,
      setTimeout
    }
  };

  const html = await new vm.Script(`${SHELL_JS}
    (() => {
      shellState.workspaceByRunId.run_live = {
        run: {
          id: "run_live",
          status: "running"
        }
      };
      renderTaskSessionDetailsContent({
        session: {
          id: "session_live",
          runId: "run_live",
          role: "coding-agent",
          status: "running"
        },
        profileRegistryEntry: {
          provider: "codex",
          model: "gpt-5.4-mini"
        },
        events: [],
        task: {
          objective: "Patch the project."
        },
        artifacts: []
      }, shellState.workspaceByRunId.run_live, "run_live");
      return document.getElementById("artifact-panel-content").innerHTML;
    })()
  `).runInNewContext(context);

  assert.match(html, /data-agent-chat-session-id='session_live'/);
  assert.match(html, /Agent Chat/);
  assert.doesNotMatch(html, /data-agent-session-log-tab-id/);
});

test("shell agent chat treats missing file probes as informational", () => {
  const context: Record<string, any> = {
    assert,
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      }
    },
    window: {}
  };

  new vm.Script(`${SHELL_JS}
    const missingArtifactHtml = agentChatEventHtml({
      type: "tool.failed",
      timestamp: "2026-05-21T14:00:00.000Z",
      payload: {
        tool: "workspace.read-artifact",
        target: "work/optional-report.json",
        error: "ENOENT: no such file or directory"
      }
    });
    assert.match(missingArtifactHtml, /agent-chat-message system/);
    assert.match(missingArtifactHtml, /File not found: work\\/optional-report\\.json/);
    assert.doesNotMatch(missingArtifactHtml, /Tool failed/);
    assert.doesNotMatch(missingArtifactHtml, /agent-chat-message blocked/);

    const missingFilesystemReadHtml = agentChatEventHtml({
      type: "tool.failed",
      timestamp: "2026-05-21T14:00:30.000Z",
      payload: {
        tool: "filesystem.read",
        target: "AGENTS.local.md",
        error: "ENOENT: no such file or directory"
      }
    });
    assert.match(missingFilesystemReadHtml, /agent-chat-message system/);
    assert.match(missingFilesystemReadHtml, /File not found: AGENTS\\.local\\.md/);
    assert.doesNotMatch(missingFilesystemReadHtml, /agent-chat-message blocked/);

    const shellDiscoveryHtml = agentChatEventHtml({
      type: "tool.failed",
      timestamp: "2026-05-21T14:00:45.000Z",
      payload: {
        tool: "repo.run-check",
        target: "test -f package-lock.json",
        error: "package-lock.json: No such file or directory"
      }
    });
    assert.match(shellDiscoveryHtml, /agent-chat-message system/);
    assert.match(shellDiscoveryHtml, /File not found: package-lock\\.json/);
    assert.doesNotMatch(shellDiscoveryHtml, /Command failed/);

    const camelCaseReadHtml = agentChatEventHtml({
      type: "tool.failed",
      timestamp: "2026-05-21T14:00:50.000Z",
      payload: {
        tool: "repo.readFile",
        target: "pnpm-workspace.yaml",
        error: "ENOENT: no such file or directory"
      }
    });
    assert.match(camelCaseReadHtml, /agent-chat-message system/);
    assert.match(camelCaseReadHtml, /File not found: pnpm-workspace\\.yaml/);
    assert.doesNotMatch(camelCaseReadHtml, /Tool failed/);

    const globDiscoveryHtml = agentChatEventHtml({
      type: "tool.failed",
      timestamp: "2026-05-21T14:00:55.000Z",
      payload: {
        tool: "workspace.glob",
        actionType: "discovery",
        target: "apps/*/package.json",
        error: "No such file or directory"
      }
    });
    assert.match(globDiscoveryHtml, /agent-chat-message system/);
    assert.match(globDiscoveryHtml, /File not found: apps\\/\\*\\/package\\.json/);
    assert.doesNotMatch(globDiscoveryHtml, /Tool failed/);

    const rgDiscoveryHtml = agentChatEventHtml({
      type: "tool.failed",
      timestamp: "2026-05-21T14:00:58.000Z",
      payload: {
        tool: "shell.run",
        target: "rg package-lock.json .",
        error: "package-lock.json: No such file or directory"
      }
    });
    assert.match(rgDiscoveryHtml, /agent-chat-message system/);
    assert.match(rgDiscoveryHtml, /File not found: package-lock\\.json/);
    assert.doesNotMatch(rgDiscoveryHtml, /Command failed/);

    const nodeExistsProbeHtml = agentChatEventHtml({
      type: "tool.failed",
      timestamp: "2026-05-21T14:00:59.000Z",
      payload: {
        tool: "shell.run",
        target: "node -e \\"require('fs').accessSync('AGENTS.local.md')\\"",
        error: "ENOENT: no such file or directory, access 'AGENTS.local.md'"
      }
    });
    assert.match(nodeExistsProbeHtml, /agent-chat-message system/);
    assert.match(nodeExistsProbeHtml, /File not found: AGENTS\\.local\\.md/);
    assert.doesNotMatch(nodeExistsProbeHtml, /Command failed/);

    const verifierFailureHtml = agentChatEventHtml({
      type: "tool.failed",
      timestamp: "2026-05-21T14:01:00.000Z",
      payload: {
        tool: "repo.run-check",
        target: "npm test",
        error: "exit 1"
      }
    });
    assert.match(verifierFailureHtml, /agent-chat-message blocked/);
    assert.match(verifierFailureHtml, /Command failed npm test/);
  `).runInNewContext(context);
});

test("shell task session details group work activity and metadata", () => {
  const { context } = createShellPanelVmContext({
    assert,
    setTimeout,
    clearTimeout
  });

  const html = new vm.Script(`${SHELL_JS}
    (() => {
      shellState.workspaceByRunId.run_grouped_session = {
        run: {
          id: "run_grouped_session",
          status: "completed"
        }
      };
      renderTaskSessionDetailsContent({
        session: {
          id: "session_grouped",
          runId: "run_grouped_session",
          role: "coding-agent",
          status: "completed",
          summary: "Implemented the requested change."
        },
        profileRegistryEntry: {
          provider: "codex",
          model: "gpt-5.4-mini"
        },
        eventStream: [
          {
            type: "tool.called",
            timestamp: "2026-05-21T10:00:00.000Z",
            payload: { tool: "repo.read-text", target: "src/api/shell-js.ts" }
          },
          {
            type: "tool.completed",
            timestamp: "2026-05-21T10:00:01.000Z",
            payload: { tool: "workspace.write-artifact", target: "work/result.md" }
          },
          {
            type: "tool.failed",
            timestamp: "2026-05-21T10:00:02.000Z",
            payload: { tool: "workspace.read-artifact", target: "work/optional-report.json", error: "ENOENT: no such file or directory" }
          },
          {
            type: "tool.failed",
            timestamp: "2026-05-21T10:00:03.000Z",
            payload: { tool: "filesystem.read", target: "AGENTS.local.md", error: "ENOENT: no such file or directory" }
          }
        ],
        task: {
          objective: "Make the session inspector easier to read."
        },
        artifacts: [
          { path: "final/summary.md" }
        ]
      }, shellState.workspaceByRunId.run_grouped_session, "run_grouped_session");
      return document.getElementById("artifact-panel-content").innerHTML;
    })()
  `).runInNewContext(context);

  assert.match(html, /Current work/);
  assert.match(html, /Linked files/);
  assert.match(html, /Recent activity/);
  assert.match(html, /Tool completed/);
  assert.match(html, new RegExp("Wrote artifact work/result\\.md"));
  assert.match(html, /File not found/);
  assert.match(html, new RegExp("File not found: work/optional-report\\.json"));
  assert.match(html, new RegExp("File not found: AGENTS\\.local\\.md"));
  assert.doesNotMatch(html, new RegExp("Failed to read artifact work/optional-report\\.json"));
  assert.match(html, /Session metadata/);
  assert.doesNotMatch(html, /Recent events/);
});

test("shell agent session details render tool events without missing helpers", () => {
  const { context } = createShellPanelVmContext({
    assert,
    setTimeout,
    clearTimeout
  });

  new vm.Script(`${SHELL_JS}
    shellState.agentChat.readOnly = true;
    const html = agentChatOverlayHtml({
      session: {
        id: "session_tool_events",
        runId: "run_tool_events",
        role: "coding-agent",
        status: "completed"
      },
      eventStream: [
        {
          type: "tool.called",
          timestamp: "2026-05-21T10:00:00.000Z",
          payload: { tool: "repo.read-text", target: "src/api/shell-js.ts" }
        },
        {
          type: "tool.completed",
          timestamp: "2026-05-21T10:00:01.000Z",
          payload: { tool: "workspace.write-artifact", target: "work/result.md" }
        }
      ]
    });
    assert.match(html, /Inspecting file src\\/api\\/shell-js\\.ts/);
    assert.match(html, /Wrote artifact work\\/result\\.md/);
    assert.doesNotMatch(html, /formatTargetSuffix/);
  `).runInNewContext(context);
});

test("shell task session log tab renders cached details while refresh is pending", () => {
  const { elements, context } = createShellPanelVmContext({
    assert,
    setTimeout,
    clearTimeout
  });

  new vm.Script(`${SHELL_JS}
    shellRequest = function() {
      return new Promise(function() {});
    };
    shellState.artifactPanel.contextRunId = "run_cached_log";
    shellState.workspaceByRunId.run_cached_log = {
      run: { id: "run_cached_log", status: "completed" },
      taskSessions: []
    };
    shellState.taskSessionDetailsById.session_cached_log = {
      session: {
        id: "session_cached_log",
        runId: "run_cached_log",
        role: "coding-agent",
        status: "completed",
        summary: "Cached session summary."
      },
      eventStream: [
        {
          type: "tool.completed",
          timestamp: "2026-05-21T10:00:01.000Z",
          payload: { tool: "workspace.write-artifact", target: "work/result.md" }
        }
      ]
    };
    void openTaskSessionLogTab("session_cached_log", "run_cached_log");
    assert.equal(document.getElementById("artifact-panel-title").textContent, "Coding Agent");
    assert.doesNotMatch(document.getElementById("artifact-panel-content").innerHTML, /Loading/);
    assert.match(document.getElementById("artifact-panel-content").innerHTML, /Cached session summary|Wrote artifact work\\/result\\.md/);
  `).runInNewContext(context);
  assert.match(elements["artifact-panel-content"].innerHTML, /agent-chat-messages/);
});

function createShellPanelVmContext(extraContext: Record<string, any> = {}) {
  const elements: Record<string, any> = {};
  for (const id of ["artifact-panel-tabs", "artifact-panel-title", "artifact-panel-meta", "artifact-panel-content", "panel-kicker", "shell"]) {
    elements[id] = {
      hidden: false,
      innerHTML: "",
      textContent: "",
      dataset: {},
      style: {
        setProperty() {}
      },
      classList: {
        add() {},
        remove() {},
        toggle() {}
      },
      addEventListener() {},
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      }
    };
  }
  const artifactPanes: any = {
    children: [] as any[],
    querySelectorAll(selector: string) {
      return selector === ".artifact-tab-pane" ? this.children : [];
    },
    appendChild(child: any) {
      this.children.push(child);
      child.remove = () => {
        this.children = this.children.filter((candidate: any) => candidate !== child);
      };
      return child;
    }
  };
  elements["artifact-panel-content"].querySelector = function(selector: string) {
    return selector === ".artifact-tab-panes" ? artifactPanes : null;
  };
  return {
    elements,
    context: {
      localStorage: {
        getItem() {
          return "";
        },
        setItem() {}
      },
      document: {
        addEventListener() {},
        body: {
          addEventListener() {}
        },
        querySelector(selector: string) {
          if (selector === ".panel-kicker") {
            return elements["panel-kicker"];
          }
          if (selector === ".shell") {
            return elements.shell;
          }
          return null;
        },
        querySelectorAll() {
          return [];
        },
        createElement() {
          return {
            className: "",
            dataset: {},
            hidden: false,
            innerHTML: "",
            remove() {}
          };
        },
        getElementById(id: string) {
          return elements[id] || null;
        }
      },
      window: {
        clearTimeout,
        setTimeout
      },
      ...extraContext
    }
  };
}

test("shell task session panel paints cached agent detail before refresh resolves", async () => {
  const { elements, context } = createShellPanelVmContext();

  const result = await new vm.Script(`${SHELL_JS}
    (async () => {
      let resolveRequest;
      shellRequest = function(path) {
        return new Promise(function(resolve) {
          resolveRequest = resolve;
        });
      };
      shellState.workspaceByRunId.run_cached = {
        run: { id: "run_cached", status: "running" },
        taskSessions: [
          {
            session: {
              id: "session_cached",
              runId: "run_cached",
              role: "coding-agent",
              status: "running",
              summary: "Cached summary"
            },
            task: {
              objective: "Use cached detail immediately."
            },
            events: []
          }
        ]
      };
      const pending = openTaskSessionPanel("session_cached", { tabbed: true, runId: "run_cached" });
      const immediate = {
        title: document.getElementById("artifact-panel-title").textContent,
        meta: document.getElementById("artifact-panel-meta").textContent,
        html: document.getElementById("artifact-panel-content").innerHTML
      };
      resolveRequest({
        session: {
          id: "session_cached",
          runId: "run_cached",
          role: "coding-agent",
          status: "completed",
          summary: "Fresh summary"
        },
        task: {
          objective: "Fresh detail."
        },
        events: [],
        artifacts: []
      });
      await pending;
      return {
        immediate,
        finalMeta: document.getElementById("artifact-panel-meta").textContent,
        finalHtml: document.getElementById("artifact-panel-content").innerHTML
      };
    })()
  `).runInNewContext(context);

  assert.equal(result.immediate.title, "Coding Agent");
  assert.match(result.immediate.meta, /running/);
  assert.match(result.immediate.html, /Use cached detail immediately/);
  assert.doesNotMatch(result.immediate.html, /Loading/);
  assert.match(result.finalMeta, /completed/);
  assert.match(result.finalHtml, /Fresh detail/);
});

test("shell run panel paints cached workflow before refresh resolves", async () => {
  const requestedPaths: string[] = [];
  const { context } = createShellPanelVmContext({
    fetch(path: string) {
      requestedPaths.push(path);
      if (path.endsWith("/workspace")) {
        return new Promise((resolve) => {
          setTimeout(() => resolve({
            ok: true,
            async json() {
              return {
                run: {
                  id: "run_cached",
                  status: "completed",
                  goal: "Fresh workflow"
                },
                taskSessions: []
              };
            }
          }), 5);
        });
      }
      if (path.endsWith("/artifact-index")) {
        return Promise.resolve({
          ok: true,
          async json() {
            return { index: [] };
          }
        });
      }
      if (path.endsWith("/audit-view")) {
        return Promise.resolve({
          ok: true,
          async json() {
            return {};
          }
        });
      }
      return Promise.resolve({
        ok: true,
        async json() {
          return {};
        }
      });
    }
  });

  const result = await new vm.Script(`${SHELL_JS}
    (async () => {
      shellState.workspaceByRunId.run_cached = {
        run: {
          id: "run_cached",
          status: "running",
          goal: "Cached workflow"
        },
        taskSessions: []
      };
      shellState.commandCenter = {
        activeRuns: [{
          run: {
            id: "run_cached",
            status: "running"
          },
          humanFeedback: {
            status: "running",
            summary: "Fallback summary should not render.",
            statusEvent: {
              schemaVersion: "aegis.runtime-status.v1",
              source: "workflow",
              phase: "summary",
              state: "running",
              label: "Finalizing summary",
              detail: "Writing final outcome for the run.",
              runId: "run_cached"
            }
          }
        }]
      };
      const pending = openRunPanel("run_cached");
      const immediate = {
        title: document.getElementById("artifact-panel-title").textContent,
        meta: document.getElementById("artifact-panel-meta").textContent,
        html: document.getElementById("artifact-panel-content").innerHTML
      };
      await pending;
      return { immediate };
    })()
  `).runInNewContext(context);

  assert.deepEqual(requestedPaths, [
    "/runs/run_cached/workspace",
    "/runs/run_cached/artifact-index",
    "/runs/run_cached/audit-view"
  ]);
  assert.equal(result.immediate.title, "Cached workflow");
  assert.match(result.immediate.meta, /running/);
  assert.match(result.immediate.html, /Cached workflow/);
  assert.match(result.immediate.html, /Run decisions/);
  assert.match(result.immediate.html, /Finalizing summary/);
  assert.match(result.immediate.html, /Writing final outcome for the run/);
  assert.match(result.immediate.html, /Run metadata/);
  assert.doesNotMatch(result.immediate.html, /GC decisions/);
  assert.doesNotMatch(result.immediate.html, /No queued task state recorded/);
  assert.doesNotMatch(result.immediate.html, /Loading/);
});

test("shell artifact panel skips full artifact fetch when cached metadata validates a reopened file", async () => {
  const requestedPaths: string[] = [];
  const { context } = createShellPanelVmContext({
    fetch(path: string) {
      requestedPaths.push(path);
      return Promise.resolve({
        ok: false,
        status: 500,
        async json() {
          return { error: "unexpected request" };
        }
      });
    }
  });

  const result = await new vm.Script(`${SHELL_JS}
    (async () => {
      const metadata = {
        path: "final/summary.md",
        label: "Final summary",
        previewType: "markdown",
        purpose: "final",
        updatedAt: "2026-06-25T10:00:00.000Z",
        size: 18
      };
      shellState.artifactIndexByRunId.run_cached = { artifacts: [metadata] };
      rememberRunArtifactContent("run_cached", "final/summary.md", metadata, "# Cached summary");
      await openArtifactPanel("run_cached", "final/summary.md", { replace: true });
      return {
        title: document.getElementById("artifact-panel-title").textContent,
        meta: document.getElementById("artifact-panel-meta").textContent,
        html: document.getElementById("artifact-panel-content").innerHTML
      };
    })()
  `).runInNewContext(context);

  assert.deepEqual(requestedPaths, []);
  assert.equal(result.title, "Final summary");
  assert.match(result.meta, /final/);
  assert.match(result.html, /Cached summary/);
  assert.doesNotMatch(result.html, /Loading/);
});

test("shell multi-tab artifact open skips full fetches for validated cached artifacts", async () => {
  const requestedPaths: string[] = [];
  const { context } = createShellPanelVmContext({
    fetch(path: string) {
      requestedPaths.push(path);
      return Promise.resolve({
        ok: false,
        status: 500,
        async json() {
          return { error: "unexpected request" };
        }
      });
    }
  });

  const result = await new vm.Script(`${SHELL_JS}
    (async () => {
      const summary = {
        path: "final/summary.md",
        label: "Final summary",
        previewType: "markdown",
        purpose: "final",
        sha256: "summary-hash",
        bytes: 18
      };
      const notes = {
        path: "work/notes.md",
        label: "Notes",
        previewType: "markdown",
        purpose: "task",
        sha256: "notes-hash",
        bytes: 14
      };
      shellState.artifactIndexByRunId.run_cached = { artifacts: [summary, notes] };
      rememberRunArtifactContent("run_cached", "final/summary.md", summary, "# Cached summary");
      rememberRunArtifactContent("run_cached", "work/notes.md", notes, "# Cached notes");
      await openArtifactsPanelTabs("run_cached", ["final/summary.md", "work/notes.md"]);
      const panes = Array.from(document.getElementById("artifact-panel-content").querySelector(".artifact-tab-panes").querySelectorAll(".artifact-tab-pane"));
      return {
        tabCount: shellState.artifactPanel.tabs.length,
        tabs: shellState.artifactPanel.tabs.map(function(tab) {
          return {
            path: tab.path,
            loading: tab.loading,
            content: tab.content,
            error: tab.error || ""
          };
        }),
        activePanes: panes.map(function(pane) {
          return {
            key: pane.dataset.artifactPaneKey || "",
            hidden: pane.hidden,
            html: pane.innerHTML
          };
        })
      };
    })()
  `).runInNewContext(context);

  assert.deepEqual(requestedPaths, []);
  assert.equal(result.tabCount, 2);
  assert.deepEqual(Array.from(result.tabs, (tab: any) => tab.loading), [false, false]);
  assert.deepEqual(Array.from(result.tabs, (tab: any) => tab.error), ["", ""]);
  assert.deepEqual(Array.from(result.tabs, (tab: any) => tab.content), ["# Cached summary", "# Cached notes"]);
  const activePane = Array.from(result.activePanes as any[], (pane: any) => pane).find((pane: { hidden: boolean }) => !pane.hidden);
  assert.match(activePane.html, /Cached summary/);
  assert.doesNotMatch(activePane.html, /Loading/);
});

test("shell chat refresh preserves manual scroll position unless pinned to latest", () => {
  function createLog(scrollTop: number, scrollHeight: number, clientHeight: number, nextScrollHeight: number) {
    const log: Record<string, unknown> = {
      scrollTop,
      scrollHeight,
      clientHeight,
      classList: {
        toggle() {}
      }
    };
    Object.defineProperty(log, "innerHTML", {
      get() {
        return "";
      },
      set() {
        log.scrollHeight = nextScrollHeight;
      }
    });
    return log;
  }

  const scheduledFrames: Array<() => void> = [];
  const scheduledTimers: Array<() => void> = [];
  const context = {
    assert,
    scheduledFrames,
    scheduledTimers,
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      log: createLog(200, 1000, 400, 1300),
      addEventListener() {},
      getElementById(id: string) {
        return id === "chat-log" ? this.log : null;
      },
      body: {
        addEventListener() {}
      }
    },
    window: {
      requestAnimationFrame(callback: () => void) {
        scheduledFrames.push(callback);
        return scheduledFrames.length;
      },
      setTimeout(callback: () => void) {
        scheduledTimers.push(callback);
        return scheduledTimers.length;
      }
    }
  };

  new vm.Script(`${SHELL_JS}
    shellState.conversation = {
      events: [
        { source: "user", type: "message", content: "Older message" },
        { source: "coordinator", type: "message", content: "Latest message" }
      ]
    };
    renderChat();
    assert.equal(document.log.scrollTop, 500);

    document.log = (${createLog.toString()})(560, 1000, 400, 1300);
    renderChat();
    assert.equal(document.log.scrollTop, 1300);

    document.log = (${createLog.toString()})(560, 1000, 400, 700);
    renderChat();
    assert.equal(document.log.scrollTop, 700);

    scheduledFrames.length = 0;
    scheduledTimers.length = 0;
    scrollElementToBottom(document.log);
    document.log.scrollHeight = 900;
    document.log.scrollTop = 420;
    const firstFrame = scheduledFrames.shift();
    assert.equal(typeof firstFrame, "function");
    firstFrame();
    assert.equal(document.log.scrollTop, 900);
    document.log.scrollHeight = 940;
    document.log.scrollTop = 460;
    const secondFrame = scheduledFrames.shift();
    assert.equal(typeof secondFrame, "function");
    secondFrame();
    assert.equal(document.log.scrollTop, 940);
    document.log.scrollHeight = 980;
    document.log.scrollTop = 500;
    const delayedPin = scheduledTimers.shift();
    assert.equal(typeof delayedPin, "function");
    delayedPin();
    assert.equal(document.log.scrollTop, 980);
  `).runInNewContext(context);
});

test("shell chat submit pending outbound scrolls into view immediately", () => {
  function createLog(scrollTop: number, scrollHeight: number, clientHeight: number, nextScrollHeight: number) {
    const log: Record<string, unknown> = {
      scrollTop,
      scrollHeight,
      clientHeight,
      classList: {
        toggle() {}
      }
    };
    Object.defineProperty(log, "innerHTML", {
      get() {
        return "";
      },
      set() {
        log.scrollHeight = nextScrollHeight;
      }
    });
    return log;
  }

  const context = {
    assert,
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      log: createLog(200, 1000, 400, 1300),
      addEventListener() {},
      getElementById(id: string) {
        return id === "chat-log" ? this.log : null;
      },
      body: {
        addEventListener() {}
      }
    },
    window: {}
  };

  new vm.Script(`${SHELL_JS}
    shellState.sending = true;
    shellState.chat.pendingOutbound = {
      id: "pending-user-test",
      conversationId: "",
      content: "Retry the blocked plan delegation.",
      createdAt: new Date().toISOString(),
      forceScrollLatest: true
    };
    shellState.conversation = {
      events: [
        { source: "coordinator", type: "message", content: "Older message" }
      ]
    };
    renderChat();
    assert.equal(document.log.scrollTop, 1300);
    assert.equal(shellState.chat.pendingOutbound.forceScrollLatest, false);
    assert.equal(shellState.chat.pendingLatest, false);
  `).runInNewContext(context);
});

test("shell chat keeps duplicate pending outbound visible until the coordinator replies", () => {
  const context = {
    assert,
    localStorage: {
      getItem() {
        return "";
      },
      setItem() {}
    },
    document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      }
    },
    window: {}
  };

  new vm.Script(`${SHELL_JS}
    shellState.sending = true;
    shellState.conversationId = "conv-test";
    shellState.chat.pendingOutbound = {
      id: "pending-user-duplicate",
      conversationId: "conv-test",
      content: "Repeat this request.",
      createdAt: "2026-05-21T10:00:00.000Z",
      forceScrollLatest: true
    };
    const messages = withPendingConversationMessages([
      {
        id: "cevt-old",
        source: "user",
        type: "message",
        content: "Repeat this request.",
        createdAt: "2026-05-21T09:00:00.000Z",
        metadata: {}
      }
    ]);
    assert.equal(messages.length, 2);
    assert.equal(messages[1].id, "pending-user-duplicate");

    const echoed = withPendingConversationMessages([
      {
        id: "cevt-new",
        source: "user",
        type: "message",
        content: "Repeat this request.",
        createdAt: "2026-05-21T10:00:01.000Z",
        metadata: {}
      }
    ]);
    assert.equal(echoed.length, 1);
    assert.equal(echoed[0].id, "cevt-new");

    const researchEchoed = withPendingConversationMessages([
      {
        id: "cevt-research",
        source: "user",
        type: "message",
        content: "Repeat this request.\\n\\n---\\nResearch response requirements:\\n- Internal instruction.",
        createdAt: "2026-05-21T10:00:01.000Z",
        metadata: {}
      }
    ]);
    assert.equal(researchEchoed.length, 1);
    assert.equal(researchEchoed[0].id, "cevt-research");
  `).runInNewContext(context);
});

test("shell submit recovers when optimistic project session creation fails", async () => {
  const requests: Array<{ path: string; body: unknown }> = [];
  const context: Record<string, any> = {
    assert,
    fetch: async (path: string, options: { body?: string } = {}) => {
      requests.push({
        path,
        body: options.body ? JSON.parse(options.body) : null
      });
      return {
        ok: true,
        status: 201,
        async json() {
          return {
            session: {
              id: "conv-recovered",
              title: "Untitled session",
              status: "active",
              origin: "dashboard",
              projectPath: "/tmp/aegis-fixture",
              projectName: "Aegis Fixture Coding Project",
              projectKind: "standard"
            },
            events: [],
            plans: [],
            designDocs: [],
            executionGraphs: []
          };
        }
      };
    },
    localStorage: {
      values: new Map<string, string>(),
      getItem(name: string) {
        return this.values.get(name) || "";
      },
      setItem(name: string, value: string) {
        this.values.set(name, value);
      },
      removeItem(name: string) {
        this.values.delete(name);
      }
    },
    document: {
      addEventListener() {},
      body: {
        addEventListener() {}
      }
    },
    window: {
      setTimeout,
      clearTimeout
    }
  };

  const recoveryPromise = new vm.Script(`${SHELL_JS}
    renderSessionList = function() {};
    renderSystemMessage = function() {};
    upsertConversationSession = function(session) {
      shellState.conversations = [session];
    };
    activeProjectSessionPayload = function() {
      return {
        projectPath: "/tmp/aegis-fixture",
        projectName: "Aegis Fixture Coding Project",
        projectKind: "standard"
      };
    };

    const key = "standard|/tmp/aegis-fixture|standard";
    shellState.activeSessionCreateKey = key;
    shellState.sessionCreateInFlightByKey[key] = Promise.reject(new Error("stale optimistic create"));

    ensureShellConversation("Run the triage revamp.").then(function(conversationId) {
      assert.equal(conversationId, "conv-recovered");
      assert.equal(shellState.conversationId, "conv-recovered");
      assert.equal(shellState.activeSessionCreateKey, "");
      assert.equal(shellState.sessionCreateInFlightByKey[key], undefined);
    });
  `).runInNewContext(context) as Promise<void>;
  await recoveryPromise;
  assert.equal(requests.length, 1);
  assert.equal(requests[0].path, "/coordinator/conversations");
  assert.deepEqual(requests[0].body, {
    title: "Untitled session",
    origin: "dashboard",
    createInitialEvent: false,
    projectPath: "/tmp/aegis-fixture",
    projectName: "Aegis Fixture Coding Project",
    projectKind: "standard"
  });
});

test("local API serves the UI shell and artifact preview route", async () => {
  const baseDir = await createTestBaseDir();
  const { server, service } = await createApiServer(baseDir);

  try {
    const created = await service.createRun({
      workflowTemplateId: "research-memo",
      goal: "Serve UI and research artifact previews",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    const baseUrl = await listen(server);

    const htmlResponse = await fetch(baseUrl);
    const html = await htmlResponse.text();
    assert.equal(htmlResponse.status, 200);
    assert.match(html, /Aegis/);
    assert.match(html, /chat-form/);
    assert.match(html, /chat-log/);
    assert.match(html, /Ask Aegis/);
    assert.match(html, /Settings/);
    assert.doesNotMatch(html, /Full inspector/);
    assert.match(html, /artifact-panel/);
    assert.match(html, /artifact-resizer/);
    assert.match(html, /artifact-panel-tabs/);
    assert.doesNotMatch(html, /artifact-close/);
    assert.match(html, /coordinator-provider-select/);
    assert.match(html, /coordinator-model-select/);
    assert.match(html, /coordinator-model-caret/);
    assert.match(html, /session-list/);
    assert.doesNotMatch(html, /Command Center/);

    const shellJsResponse = await fetch(`${baseUrl}/dashboard/app.js`);
    assert.equal(shellJsResponse.status, 200);
    const shellJs = await shellJsResponse.text();
    assert.match(shellJs, /handleChatSubmit/);
    assert.match(shellJs, /openArtifactPanel/);
    assert.match(shellJs, /renderArtifactContent/);
    assert.match(shellJs, /artifact-image-preview/);
    assert.match(shellJs, /agentWorkstreamHtml/);
    assert.match(shellJs, /coordinatorRunLinkBodyHtml/);
    assert.match(shellJs, /conversationEventDisplayContent/);
    assert.match(shellJs, /handleCoordinatorProviderChange/);
    assert.match(shellJs, /handleCoordinatorModelChange/);
    assert.match(shellJs, /loadCoordinatorModelControl/);
    assert.match(shellJs, /openAgentChatOverlay/);
    assert.match(shellJs, /agentChatOverlayHtml/);
    assert.match(shellJs, /createInitialEvent: false/);
    assert.doesNotMatch(shellJs, /title: "New session"/);
    assert.ok(shellJs.includes('pathname === "coordinator/delegation-plan.md"'));
    assert.ok(shellJs.includes('event.type === "message" || event.type === "run-link" || event.type === "status" || event.type === "guidance"'));
    assert.equal(shellJs.includes('event.type === "pre-run-checklist"'), false);
    assert.match(shellJs, /openTaskSessionPanel/);
    assert.match(shellJs, /artifactPanelTabsHtml/);
    assert.match(shellJs, /closeArtifactTab/);
    assert.match(shellJs, /returnToWorkflowOperations/);
    assert.match(shellJs, /openAgentSettingsOverlay/);
    assert.match(shellJs, /agent-profiles\/settings/);
    assert.match(shellJs, /workflow-primitives/);
    assert.equal(shellJs.includes("createRun: true"), false);
    assert.ok(shellJs.includes("coordinator/conversations"));

    const inspectorResponse = await fetch(`${baseUrl}/inspector`);
    assert.equal(inspectorResponse.status, 404);

    const appJsResponse = await fetch(`${baseUrl}/ui/app.js`);
    assert.equal(appJsResponse.status, 404);

    const workflowTemplatesResponse = await fetch(`${baseUrl}/workflow-templates`);
    assert.equal(workflowTemplatesResponse.status, 200);
    const workflowTemplates = (await workflowTemplatesResponse.json()) as Array<{ id: string; taskTemplates: unknown[] }>;
    assert.ok(workflowTemplates.some((template) => template.id === "research-memo" && template.taskTemplates.length > 0));
    assert.ok(workflowTemplates.some((template) => template.id === "coding-implementation"));

    const workflowPrimitivesResponse = await fetch(`${baseUrl}/workflow-primitives`);
    assert.equal(workflowPrimitivesResponse.status, 200);
    const workflowPrimitives = (await workflowPrimitivesResponse.json()) as Array<{ id: string; group: string; settings?: Array<{ name: string; type: string }> }>;
    workflowPrimitiveSchema.array().parse(workflowPrimitives);
    assert.ok(workflowPrimitives.some((primitive) => primitive.id === "flow.branch" && primitive.group === "Flow controls"));
    assert.ok(workflowPrimitives.some((primitive) => primitive.id === "http.request"));
    assert.ok(workflowPrimitives.some((primitive) => primitive.id === "agent.qa-browser"));
    assert.ok(workflowPrimitives.some((primitive) => primitive.id === "ux.app-map" && primitive.group === "UX usability"));
    assert.ok(workflowPrimitives.some((primitive) => primitive.id === "ux.heuristic-eval" && primitive.group === "UX usability"));
    assert.ok(workflowPrimitives.some((primitive) => primitive.id === "ux.screenshot-policy" && primitive.group === "UX usability"));
    assert.ok(workflowPrimitives.find((primitive) => primitive.id === "http.request")?.settings?.some((setting) => setting.name === "method" && setting.type === "select"));
    assert.ok(workflowPrimitives.find((primitive) => primitive.id === "data.template")?.settings?.some((setting) => setting.name === "template" && setting.type === "textarea"));
    assert.ok(workflowPrimitives.find((primitive) => primitive.id === "data.template")?.settings?.some((setting) => setting.name === "outputType" && setting.type === "select"));

    const automationResponse = await fetch(`${baseUrl}/automations`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        name: "Manual provider smoke",
        status: "disabled",
        mode: "coordinator-run",
        trigger: {
          type: "manual",
          config: {}
        },
        workflowTemplateId: "provider-smoke",
        request: "Run provider smoke from saved automation.",
        repoPath: path.join(baseDir, "repo"),
        verifierCommand: ["node", "-e", "process.exit(0)"],
        approvalPolicyClass: "read-only"
      })
    });
    assert.equal(automationResponse.status, 201);
    const automationDetails = (await automationResponse.json()) as { automation: { id: string; status: string }; events: Array<{ type: string }> };
    automationDetailsSchema.parse(automationDetails);
    assert.equal(automationDetails.automation.status, "disabled");
    assert.ok(automationDetails.events.some((event) => event.type === "created"));

    const automationPreviewResponse = await fetch(`${baseUrl}/automations/${automationDetails.automation.id}/preview`);
    assert.equal(automationPreviewResponse.status, 200);
    const automationPreview = (await automationPreviewResponse.json()) as { statusWarnings: string[]; runHistoryCount: number };
    automationPreviewSchema.parse(automationPreview);
    assert.ok(automationPreview.statusWarnings.some((warning) => warning.includes("disabled")));
    assert.equal(automationPreview.runHistoryCount, 0);

    const enableAutomationResponse = await fetch(`${baseUrl}/automations/${automationDetails.automation.id}/enable`, {
      method: "POST"
    });
    assert.equal(enableAutomationResponse.status, 200);
    automationDetailsSchema.parse(await enableAutomationResponse.json());

    const triggerAutomationResponse = await fetch(`${baseUrl}/automations/${automationDetails.automation.id}/trigger`, {
      method: "POST"
    });
    assert.equal(triggerAutomationResponse.status, 201);
    const triggeredAutomation = (await triggerAutomationResponse.json()) as { run: { id: string; status: string }; runLink: { runId: string } };
    assert.equal(triggeredAutomation.run.status, "queued");
    assert.equal(triggeredAutomation.runLink.runId, triggeredAutomation.run.id);

    const automationsResponse = await fetch(`${baseUrl}/automations`);
    assert.equal(automationsResponse.status, 200);
    const automations = (await automationsResponse.json()) as Array<{ id: string }>;
    automationDefinitionSchema.array().parse(automations);
    assert.ok(automations.some((automation) => automation.id === automationDetails.automation.id));

    const fetchedAutomationResponse = await fetch(`${baseUrl}/automations/${automationDetails.automation.id}`);
    assert.equal(fetchedAutomationResponse.status, 200);
    const fetchedAutomation = (await fetchedAutomationResponse.json()) as { runs: Array<{ runId: string }> };
    automationDetailsSchema.parse(fetchedAutomation);
    assert.ok(fetchedAutomation.runs.some((run) => run.runId === triggeredAutomation.run.id));

    const deleteAutomationResponse = await fetch(`${baseUrl}/automations/${automationDetails.automation.id}`, {
      method: "DELETE"
    });
    assert.equal(deleteAutomationResponse.status, 200);
    const deleteAutomationResult = (await deleteAutomationResponse.json()) as { id: string; deleted: boolean };
    assert.equal(deleteAutomationResult.id, automationDetails.automation.id);
    assert.equal(deleteAutomationResult.deleted, true);

    const deletedAutomationResponse = await fetch(`${baseUrl}/automations/${automationDetails.automation.id}`);
    assert.equal(deletedAutomationResponse.status, 404);

    const webhookSecret = await service.setSecret({
      name: "Automation webhook secret",
      kind: "webhook-secret",
      value: "webhook-test-secret"
    });
    const webhookAutomationResponse = await fetch(`${baseUrl}/automations`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        name: "Webhook provider smoke",
        status: "enabled",
        mode: "coordinator-run",
        trigger: {
          type: "webhook",
          config: {
            path: "provider-smoke-hook",
            secretId: webhookSecret.id
          }
        },
        workflowTemplateId: "provider-smoke",
        request: "Run provider smoke from webhook automation.",
        repoPath: path.join(baseDir, "repo"),
        verifierCommand: ["node", "-e", "process.exit(0)"],
        approvalPolicyClass: "read-only"
      })
    });
    assert.equal(webhookAutomationResponse.status, 201);
    const webhookAutomation = (await webhookAutomationResponse.json()) as { automation: { id: string } };
    automationDetailsSchema.parse(webhookAutomation);

    const rejectedWebhookResponse = await fetch(`${baseUrl}/automation-webhooks/provider-smoke-hook`, {
      method: "POST"
    });
    assert.equal(rejectedWebhookResponse.status, 202);
    const rejectedWebhook = (await rejectedWebhookResponse.json()) as { matched: number; triggered: unknown[]; skipped: Array<{ reason: string }> };
    assert.equal(rejectedWebhook.matched, 1);
    assert.equal(rejectedWebhook.triggered.length, 0);
    assert.equal(rejectedWebhook.skipped[0].reason, "missing-webhook-secret");

    const acceptedWebhookResponse = await fetch(`${baseUrl}/automation-webhooks/provider-smoke-hook`, {
      method: "POST",
      headers: {
        "x-agent-harness-webhook-secret": "webhook-test-secret"
      }
    });
    assert.equal(acceptedWebhookResponse.status, 202);
    const acceptedWebhook = (await acceptedWebhookResponse.json()) as { matched: number; triggered: Array<{ automationId: string; runId: string }> };
    assert.equal(acceptedWebhook.matched, 1);
    assert.equal(acceptedWebhook.triggered[0].automationId, webhookAutomation.automation.id);
    assert.ok(acceptedWebhook.triggered[0].runId);

    const agentProfilesResponse = await fetch(`${baseUrl}/agent-profiles`);
    assert.equal(agentProfilesResponse.status, 200);
    const agentProfiles = (await agentProfilesResponse.json()) as Array<{ id: string; role: string; workflowTemplateId?: string }>;
    agentProfileRecordSchema.array().parse(agentProfiles);
    assert.ok(agentProfiles.some((profile) => profile.id === "profile_builtin_coordinator"));
    assert.ok(agentProfiles.some((profile) => profile.workflowTemplateId === "research-memo" && profile.role === "researcher"));
    assert.ok(agentProfiles.some((profile) => profile.workflowTemplateId === "coding-implementation" && profile.role === "architect"));

    const profileResponse = await fetch(`${baseUrl}/agent-profiles/profile_builtin_coordinator`);
    assert.equal(profileResponse.status, 200);
    const coordinatorProfile = await profileResponse.json();
    agentProfileRecordSchema.parse(coordinatorProfile);

    const directProfileSettingsResponse = await fetch(`${baseUrl}/agent-profiles/settings`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        targetProfileId: "profile_builtin_coordinator",
        profile: {
          id: "profile_user_dashboard_coordinator",
          role: "coordinator",
          label: "Dashboard Coordinator",
          provider: "codex",
          model: "gpt-5.4-mini",
          promptProfile: "coordinator",
          toolAllowlist: ["run:queue"],
          skillIds: [],
          allowedPolicyClasses: ["read-only"]
        }
      })
    });
    assert.equal(directProfileSettingsResponse.status, 200);
    const directProfileSettings = await directProfileSettingsResponse.json();
    agentProfileRecordSchema.parse(directProfileSettings);
    assert.equal(directProfileSettings.source, "user");
    assert.equal(directProfileSettings.metadata.appliedBy, "human-dashboard");

    const invalidToolProfileChangeResponse = await fetch(`${baseUrl}/agent-profile-changes`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        reason: "Invalid tool token should not enter the pending profile queue.",
        proposedProfile: {
          id: "profile_user_invalid_tool",
          role: "automation-planner",
          label: "Invalid Tool Planner",
          toolAllowlist: ["workflow:plan", "device:mutate"],
          approvalPolicyClass: "read-only",
          skillIds: [],
          allowedPolicyClasses: ["read-only"]
        }
      })
    });
    assert.equal(invalidToolProfileChangeResponse.status, 400);

    const invalidSkillProfileChangeResponse = await fetch(`${baseUrl}/agent-profile-changes`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        reason: "Unknown skills should not be activated silently.",
        proposedProfile: {
          id: "profile_user_invalid_skill",
          role: "automation-planner",
          label: "Invalid Skill Planner",
          toolAllowlist: ["workflow:plan"],
          approvalPolicyClass: "read-only",
          skillIds: ["missing-skill"],
          allowedPolicyClasses: ["read-only"]
        }
      })
    });
    assert.equal(invalidSkillProfileChangeResponse.status, 400);

    const mismatchedPolicyProfileChangeResponse = await fetch(`${baseUrl}/agent-profile-changes`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        reason: "Approval policy class must be part of allowed boundaries.",
        proposedProfile: {
          id: "profile_user_policy_mismatch",
          role: "automation-planner",
          label: "Policy Mismatch Planner",
          toolAllowlist: ["workflow:plan"],
          approvalPolicyClass: "repo-write-requires-approval",
          skillIds: [],
          allowedPolicyClasses: ["read-only", "write-to-workspace"]
        }
      })
    });
    assert.equal(mismatchedPolicyProfileChangeResponse.status, 400);

    const profileChangeResponse = await fetch(`${baseUrl}/agent-profile-changes`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        reason: "Create a reviewed automation planner specialist profile.",
        proposedProfile: {
          id: "profile_user_automation_planner",
          role: "automation-planner",
          label: "Automation Planner",
          description: "Plans repeatable local automations without high-risk approval authority.",
          provider: "ollama",
          model: "qwen3:32b",
          promptProfile: "force",
          toolAllowlist: ["workflow:plan", "run:queue"],
          approvalPolicyClass: "read-only",
          skillIds: ["automation-authoring"],
          allowedPolicyClasses: ["read-only", "write-to-workspace"],
          metadata: {
            dashboardVisible: true
          }
        }
      })
    });
    assert.equal(profileChangeResponse.status, 201);
    const profileChange = (await profileChangeResponse.json()) as {
      id: string;
      status: string;
      proposedProfile: {
        id: string;
        metadata: {
          permissionReview?: {
            toolAllowlist: string[];
            allowedPolicyClasses: string[];
            validatedAt: string;
            capabilityDiagnostics?: {
              skillCompatibility?: {
                incompatibleSkillIds?: string[];
              };
            };
          };
        };
      };
    };
    agentProfileChangeRequestSchema.parse(profileChange);
    assert.equal(profileChange.status, "pending");
    assert.ok(profileChange.proposedProfile.metadata.permissionReview);
    assert.ok(profileChange.proposedProfile.metadata.permissionReview.toolAllowlist.includes("workflow:plan"));
    assert.ok(profileChange.proposedProfile.metadata.permissionReview.allowedPolicyClasses.includes("write-to-workspace"));
    assert.ok(profileChange.proposedProfile.metadata.permissionReview.capabilityDiagnostics?.skillCompatibility?.incompatibleSkillIds?.includes("automation-authoring"));

    const profilesBeforeApprovalResponse = await fetch(`${baseUrl}/agent-profiles`);
    assert.equal(profilesBeforeApprovalResponse.status, 200);
    const profilesBeforeApproval = (await profilesBeforeApprovalResponse.json()) as Array<{ id: string }>;
    agentProfileRecordSchema.array().parse(profilesBeforeApproval);
    assert.ok(!profilesBeforeApproval.some((profile) => profile.id === profileChange.proposedProfile.id));

    const approveProfileChangeResponse = await fetch(`${baseUrl}/agent-profile-changes/${profileChange.id}/approve`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        reviewerNote: "Profile is bounded to read/workspace planning."
      })
    });
    assert.equal(approveProfileChangeResponse.status, 200);
    const approvedProfileChange = (await approveProfileChangeResponse.json()) as { status: string; timestamps: { reviewedAt?: string } };
    agentProfileChangeRequestSchema.parse(approvedProfileChange);
    assert.equal(approvedProfileChange.status, "approved");
    assert.ok(approvedProfileChange.timestamps.reviewedAt);

    const activatedProfileResponse = await fetch(`${baseUrl}/agent-profiles/${profileChange.proposedProfile.id}`);
    assert.equal(activatedProfileResponse.status, 200);
    const activatedProfile = await activatedProfileResponse.json();
    agentProfileRecordSchema.parse(activatedProfile);
    assert.equal(activatedProfile.source, "user");

    const profileChangesResponse = await fetch(`${baseUrl}/agent-profile-changes?status=approved`);
    assert.equal(profileChangesResponse.status, 200);
    const profileChanges = (await profileChangesResponse.json()) as Array<{ id: string }>;
    agentProfileChangeRequestSchema.array().parse(profileChanges);
    assert.ok(profileChanges.some((change) => change.id === profileChange.id));

    const backupManifestResponse = await fetch(`${baseUrl}/control-plane/backup-manifest`);
    assert.equal(backupManifestResponse.status, 200);
    const backupManifest = await backupManifestResponse.json();
    backupManifestSchema.parse(backupManifest);
    assert.ok(backupManifest.runs.some((run: { id: string }) => run.id === created.run.id));

    const codexModelsResponse = await fetch(`${baseUrl}/models?provider=codex`);
    assert.equal(codexModelsResponse.status, 200);
    const codexModels = (await codexModelsResponse.json()) as string[];
    assert.ok(codexModels.includes("gpt-5.4-mini"));
    assert.ok(codexModels.length > 1);

    const openCodeModelsResponse = await fetch(`${baseUrl}/models?provider=opencode-zen`);
    assert.equal(openCodeModelsResponse.status, 200);
    const openCodeModels = (await openCodeModelsResponse.json()) as string[];
    assert.ok(openCodeModels.length > 1);
    assert.ok(openCodeModels.some((model) => model.includes("/")));

    const modelCatalogResponse = await fetch(`${baseUrl}/model-catalog`);
    assert.equal(modelCatalogResponse.status, 200);
    const modelCatalog = (await modelCatalogResponse.json()) as Array<{ provider: string; model: string; capabilities: string[] }>;
    modelCatalogEntrySchema.array().parse(modelCatalog);
    assert.ok(modelCatalog.some((entry) => entry.provider === "ollama" && entry.capabilities.includes("local-execution")));
    assert.ok(modelCatalog.some((entry) => entry.provider === "codex" && entry.capabilities.includes("structured-output")));

    const routingPreviewResponse = await fetch(`${baseUrl}/model-routing/preview`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        taskKind: "research",
        privacy: "local-only",
        requiresStructuredOutput: true
      })
    });
    assert.equal(routingPreviewResponse.status, 200);
    const routingPreview = (await routingPreviewResponse.json()) as { selected: { provider: string }; rationale: string[]; warnings: string[] };
    modelRoutingPreviewSchema.parse(routingPreview);
    assert.equal(routingPreview.selected.provider, "ollama");
    assert.ok(routingPreview.rationale.some((item) => item.includes("Role resolved")));

    const createPolicyResponse = await fetch(`${baseUrl}/model-routing/policies`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        role: "researcher",
        taskKind: "research",
        privacy: "remote-allowed",
        preferredProvider: "codex",
        preferredModel: "gpt-5.4-mini",
        fallbackProviders: ["ollama"],
        requiresApprovalForRemote: true,
        rationale: "Use Codex for remote-allowed research synthesis until local evals beat it."
      })
    });
    assert.equal(createPolicyResponse.status, 201);
    const routingPolicy = (await createPolicyResponse.json()) as { id: string; preferredProvider: string };
    modelRoutingPolicySchema.parse(routingPolicy);
    assert.equal(routingPolicy.preferredProvider, "codex");

    const policyPreviewResponse = await fetch(`${baseUrl}/model-routing/preview`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        role: "researcher",
        taskKind: "research",
        privacy: "remote-allowed"
      })
    });
    assert.equal(policyPreviewResponse.status, 200);
    const policyPreview = (await policyPreviewResponse.json()) as { policyId?: string; selected: { provider: string }; warnings: string[] };
    modelRoutingPreviewSchema.parse(policyPreview);
    assert.equal(policyPreview.policyId, routingPolicy.id);
    assert.equal(policyPreview.selected.provider, "codex");
    assert.ok(policyPreview.warnings.some((item) => item.includes("requires approval")));
    assert.ok(policyPreview.warnings.some((item) => item.includes("No local secret registry entry")));

    const listPoliciesResponse = await fetch(`${baseUrl}/model-routing/policies?status=active`);
    assert.equal(listPoliciesResponse.status, 200);
    const policies = (await listPoliciesResponse.json()) as Array<{ id: string }>;
    modelRoutingPolicySchema.array().parse(policies);
    assert.ok(policies.some((policy) => policy.id === routingPolicy.id));

    const artifactResponse = await fetch(
      `${baseUrl}/runs/${created.run.id}/artifact?path=${encodeURIComponent("research/memo.md")}`
    );
    assert.equal(artifactResponse.status, 200);
    const artifactPayload = (await artifactResponse.json()) as { path: string; content: string };
    assert.equal(artifactPayload.path, "research/memo.md");
    assert.match(artifactPayload.content, /Research Memo/);
  } finally {
    await closeServer(server);
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
