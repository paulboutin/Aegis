import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

import { SHELL_AGENT_OVERLAYS_CSS } from "../src/api/shell-css-fragments/agent-overlays";
import { SHELL_AGENT_WORKSTREAM_CSS } from "../src/api/shell-css-fragments/agent-workstream";
import { SHELL_APPEARANCE_CSS } from "../src/api/shell-css-fragments/appearance";
import { SHELL_ARTIFACT_PANEL_CSS } from "../src/api/shell-css-fragments/artifact-panel";
import { SHELL_BASE_NAV_CSS } from "../src/api/shell-css-fragments/base-nav";
import { SHELL_CHAT_RUNS_CSS } from "../src/api/shell-css-fragments/chat-runs";
import { SHELL_COMPOSER_RESPONSIVE_CSS } from "../src/api/shell-css-fragments/composer-responsive";
import { SHELL_DASHBOARD_WORKSPACE_CSS } from "../src/api/shell-css-fragments/dashboard-workspace";
import { SHELL_USER_DASHBOARD_CSS } from "../src/api/shell-css-fragments/user-dashboard";
import { SHELL_USER_DASHBOARD_PLANNER_CALENDAR_CSS } from "../src/api/shell-css-fragments/user-dashboard-planner-calendar";
import { SHELL_WORKFLOW_CSS } from "../src/api/shell-css-fragments/workflows";
import { SHELL_ARTIFACT_PANEL_JS } from "../src/api/shell-js-fragments/artifact-panel";
import { SHELL_AGENT_OVERLAYS_JS } from "../src/api/shell-js-fragments/agent-overlays";
import { SHELL_CHAT_RUNS_JS } from "../src/api/shell-js-fragments/chat-runs";
import { SHELL_ACTIVITY_DASHBOARD_JS } from "../src/api/shell-js-fragments/dashboard/activity-dashboard";
import { SHELL_AGENTS_SETTINGS_JS } from "../src/api/shell-js-fragments/dashboard/agents-settings";
import { SHELL_APPEARANCE_SETTINGS_JS } from "../src/api/shell-js-fragments/dashboard/appearance-settings";
import { SHELL_APPROVALS_SETTINGS_JS } from "../src/api/shell-js-fragments/dashboard/approvals-settings";
import { SHELL_AUTOMATIONS_SETTINGS_JS } from "../src/api/shell-js-fragments/dashboard/automations-settings";
import { SHELL_AUDIO_SETTINGS_JS } from "../src/api/shell-js-fragments/dashboard/audio-settings";
import { SHELL_DASHBOARD_JS } from "../src/api/shell-js-fragments/dashboard/bundle";
import { SHELL_CHAT_CORE_JS } from "../src/api/shell-js-fragments/dashboard/chat-core";
import { SHELL_CHAT_RENDERING_JS } from "../src/api/shell-js-fragments/dashboard/chat-rendering";
import { SHELL_CAPABILITIES_SETTINGS_JS } from "../src/api/shell-js-fragments/dashboard/capabilities-settings";
import { SHELL_CONNECTORS_SETTINGS_JS } from "../src/api/shell-js-fragments/dashboard/connectors-settings";
import { SHELL_MEMORY_SETTINGS_JS } from "../src/api/shell-js-fragments/dashboard/memory-settings";
import { SHELL_MODELS_SETTINGS_JS } from "../src/api/shell-js-fragments/dashboard/models-settings";
import { SHELL_NOTIFICATIONS_INBOX_JS } from "../src/api/shell-js-fragments/dashboard/notifications-inbox";
import { SHELL_RESEARCH_WORKSPACE_JS } from "../src/api/shell-js-fragments/dashboard/research-workspace";
import { SHELL_SECRETS_SETTINGS_JS } from "../src/api/shell-js-fragments/dashboard/secrets-settings";
import { SHELL_SETTINGS_CORE_JS } from "../src/api/shell-js-fragments/dashboard/settings-core";
import { SHELL_USER_DASHBOARD_STATE_JS } from "../src/api/shell-js-fragments/dashboard/user-dashboard-state";
import { SHELL_USER_DASHBOARD_ACCOUNTS_JS } from "../src/api/shell-js-fragments/dashboard/user-dashboard-accounts";
import { SHELL_USER_DASHBOARD_DATA_JS } from "../src/api/shell-js-fragments/dashboard/user-dashboard-data";
import { SHELL_USER_DASHBOARD_RENDER_JS } from "../src/api/shell-js-fragments/dashboard/user-dashboard-render";
import { SHELL_USER_DASHBOARD_OVERVIEW_JS } from "../src/api/shell-js-fragments/dashboard/user-dashboard-overview";
import { SHELL_USER_DASHBOARD_CALENDAR_JS } from "../src/api/shell-js-fragments/dashboard/user-dashboard-calendar";
import { SHELL_USER_DASHBOARD_CALENDAR_CONTROLS_JS } from "../src/api/shell-js-fragments/dashboard/user-dashboard-calendar-controls";
import { SHELL_USER_DASHBOARD_PLANNER_DATES_JS } from "../src/api/shell-js-fragments/dashboard/user-dashboard-planner-dates";
import { SHELL_USER_DASHBOARD_PLANNER_TASKS_JS } from "../src/api/shell-js-fragments/dashboard/user-dashboard-planner-tasks";
import { SHELL_USER_DASHBOARD_PLANNER_ARTIFACTS_JS } from "../src/api/shell-js-fragments/dashboard/user-dashboard-planner-artifacts";
import { SHELL_USER_DASHBOARD_PLANNER_CONFLICTS_JS } from "../src/api/shell-js-fragments/dashboard/user-dashboard-planner-conflicts";
import { SHELL_USER_DASHBOARD_PLANNER_CALENDAR_ACTIONS_JS } from "../src/api/shell-js-fragments/dashboard/user-dashboard-planner-calendar-actions";
import { SHELL_USER_DASHBOARD_PLANNER_CALENDAR_CREATE_JS } from "../src/api/shell-js-fragments/dashboard/user-dashboard-planner-calendar-create";
import { SHELL_USER_DASHBOARD_PLANNER_SCHEDULE_JS } from "../src/api/shell-js-fragments/dashboard/user-dashboard-planner-schedule";
import { SHELL_USER_DASHBOARD_PLANNER_CHAT_JS } from "../src/api/shell-js-fragments/dashboard/user-dashboard-planner-chat";
import { SHELL_USER_DASHBOARD_PLANNER_REVIEW_ACTIONS_JS } from "../src/api/shell-js-fragments/dashboard/user-dashboard-planner-review-actions";
import { SHELL_USER_DASHBOARD_PLANNER_TASK_ACTIONS_JS } from "../src/api/shell-js-fragments/dashboard/user-dashboard-planner-task-actions";
import { SHELL_USER_DASHBOARD_CONTEXT_MENU_JS } from "../src/api/shell-js-fragments/dashboard/user-dashboard-context-menu";
import { SHELL_USER_DASHBOARD_INTERACTIONS_JS } from "../src/api/shell-js-fragments/dashboard/user-dashboard-interactions";
import { SHELL_USER_DASHBOARD_COMPONENT_LAYOUT_JS } from "../src/api/shell-js-fragments/dashboard/user-dashboard-component-layout";
import { SHELL_USER_DASHBOARD_INPUT_HANDLERS_JS } from "../src/api/shell-js-fragments/dashboard/user-dashboard-input-handlers";
import { SHELL_USER_DASHBOARD_CLICK_HANDLERS_JS } from "../src/api/shell-js-fragments/dashboard/user-dashboard-click-handlers";
import { SHELL_USER_DASHBOARD_JS as SHELL_USER_DASHBOARD_BODY_JS } from "../src/api/shell-js-fragments/dashboard/user-dashboard";
import { SHELL_WORKFLOW_ACTIONS_JS } from "../src/api/shell-js-fragments/dashboard/workflow-actions";
import { SHELL_WORKFLOW_CANVAS_JS } from "../src/api/shell-js-fragments/dashboard/workflow-canvas";
import { SHELL_WORKFLOW_LIBRARY_JS } from "../src/api/shell-js-fragments/dashboard/workflow-library";
import { SHELL_WORKFLOW_NODE_SETTINGS_JS } from "../src/api/shell-js-fragments/dashboard/workflow-node-settings";
import { SHELL_WORKFLOW_PALETTE_JS } from "../src/api/shell-js-fragments/dashboard/workflow-palette";
import { SHELL_RUNTIME_STATUS_JS } from "../src/api/shell-js-fragments/dashboard/runtime-status";
import { SHELL_STATE_BOOTSTRAP_JS } from "../src/api/shell-js-fragments/state-bootstrap";
import { SHELL_UTILITIES_JS } from "../src/api/shell-js-fragments/utilities";
import { SHELL_CSS, SHELL_HTML, SHELL_JS } from "../src/api/ui";

const SHELL_USER_DASHBOARD_JS = SHELL_USER_DASHBOARD_STATE_JS + SHELL_USER_DASHBOARD_ACCOUNTS_JS + SHELL_USER_DASHBOARD_DATA_JS + SHELL_USER_DASHBOARD_RENDER_JS + SHELL_USER_DASHBOARD_OVERVIEW_JS + SHELL_USER_DASHBOARD_CALENDAR_JS + SHELL_USER_DASHBOARD_CALENDAR_CONTROLS_JS + SHELL_USER_DASHBOARD_PLANNER_DATES_JS + SHELL_USER_DASHBOARD_PLANNER_TASKS_JS + SHELL_USER_DASHBOARD_PLANNER_ARTIFACTS_JS + SHELL_USER_DASHBOARD_PLANNER_CONFLICTS_JS + SHELL_USER_DASHBOARD_PLANNER_CALENDAR_ACTIONS_JS + SHELL_USER_DASHBOARD_PLANNER_CALENDAR_CREATE_JS + SHELL_USER_DASHBOARD_PLANNER_SCHEDULE_JS + SHELL_USER_DASHBOARD_PLANNER_CHAT_JS + SHELL_USER_DASHBOARD_PLANNER_REVIEW_ACTIONS_JS + SHELL_USER_DASHBOARD_PLANNER_TASK_ACTIONS_JS + SHELL_USER_DASHBOARD_CONTEXT_MENU_JS + SHELL_USER_DASHBOARD_INTERACTIONS_JS + SHELL_USER_DASHBOARD_COMPONENT_LAYOUT_JS + SHELL_USER_DASHBOARD_INPUT_HANDLERS_JS + SHELL_USER_DASHBOARD_CLICK_HANDLERS_JS + SHELL_USER_DASHBOARD_BODY_JS;

async function flushDashboardPromises() {
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
}

test("dashboard JavaScript bundles remain syntactically valid after fragment assembly", () => {
  assert.doesNotThrow(() => new vm.Script(SHELL_JS, { filename: "dashboard/app.js" }));
});

test("dashboard interactions use in-app overlays instead of browser dialogs", () => {
  assert.doesNotMatch(SHELL_JS, /\bwindow\.(?:prompt|confirm|alert)\s*\(/);
  assert.doesNotMatch(SHELL_JS, /\b(?:prompt|confirm|alert)\s*\(/);
  assert.match(SHELL_JS, /function openShellConfirmOverlay/);
  assert.match(SHELL_JS, /function openShellTextOverlay/);
  assert.match(SHELL_JS, /data-project-context-note-form/);
  assert.match(SHELL_JS, /data-project-context-upload-form/);
  assert.match(SHELL_JS, /data-project-context-edit-form/);
  assert.match(SHELL_JS, /data-project-context-edit=/);
  assert.match(SHELL_JS, /project-context-document-toolbar/);
  assert.match(SHELL_JS, /projectContextDocumentPropertiesLabel/);
  assert.match(SHELL_JS, /returnOnLastClose: "project-context"/);
  assert.match(SHELL_JS, /openProjectContextInspectorPanel/);
  assert.match(SHELL_JS, /method: "PATCH"/);
  assert.match(SHELL_JS, /\/projects\/context\/upload/);
  assert.match(SHELL_JS, /select name='documentType'/);
  assert.match(SHELL_JS, /select name='includeMode'/);
  assert.match(SHELL_JS, /Guidance/);
  assert.match(SHELL_JS, /Pinned/);
});

test("project context is an inspector rail mode instead of chat stream chrome", () => {
  assert.match(SHELL_HTML, /data-artifact-rail-mode="context"/);
  assert.match(SHELL_HTML, /fa-solid fa-brain/);
  assert.doesNotMatch(SHELL_HTML, /id="project-context-panel-slot"/);
  assert.match(SHELL_JS, /function openProjectContextInspectorPanel/);
  assert.match(SHELL_JS, /requestedMode === "context"/);
  assert.doesNotMatch(SHELL_JS, /log\.innerHTML = projectContextHtml \+/);
});

test("runtime event icons preserve Font Awesome weights", () => {
  assert.match(SHELL_CHAT_RENDERING_JS, /fa-solid fa-circle-check/);
  assert.doesNotMatch(SHELL_CHAT_RENDERING_JS, /fa-solid fa-check/);
  assert.doesNotMatch(
    SHELL_CHAT_RUNS_CSS,
    /\.runtime-event \.runtime-event-header i\s*\{[^}]*font-weight:\s*400/s
  );
});

test("workflow add-step chooser includes saved workflow trigger node", () => {
  assert.match(SHELL_WORKFLOW_PALETTE_JS, /"workflow\.run-saved"/);
  assert.match(SHELL_WORKFLOW_PALETTE_JS, /if \(action\.kind === "workflow"\)/);
  assert.match(SHELL_WORKFLOW_PALETTE_JS, /"Flow Control", "Workflows", "Data"/);
});

test("dashboard asset wrappers assemble all fragments in order", () => {
  assert.equal(
    SHELL_DASHBOARD_JS,
    [
      SHELL_CHAT_CORE_JS,
      SHELL_SETTINGS_CORE_JS,
      SHELL_APPEARANCE_SETTINGS_JS,
      SHELL_MEMORY_SETTINGS_JS,
      SHELL_MODELS_SETTINGS_JS,
      SHELL_AGENTS_SETTINGS_JS,
      SHELL_APPROVALS_SETTINGS_JS,
      SHELL_SECRETS_SETTINGS_JS,
      SHELL_AUTOMATIONS_SETTINGS_JS,
      SHELL_AUDIO_SETTINGS_JS,
      SHELL_CONNECTORS_SETTINGS_JS,
      SHELL_CAPABILITIES_SETTINGS_JS,
      SHELL_WORKFLOW_LIBRARY_JS,
      SHELL_WORKFLOW_PALETTE_JS,
      SHELL_WORKFLOW_CANVAS_JS,
      SHELL_WORKFLOW_NODE_SETTINGS_JS,
      SHELL_WORKFLOW_ACTIONS_JS,
      SHELL_RUNTIME_STATUS_JS,
      SHELL_NOTIFICATIONS_INBOX_JS,
      SHELL_ACTIVITY_DASHBOARD_JS,
      SHELL_USER_DASHBOARD_STATE_JS,
      SHELL_USER_DASHBOARD_ACCOUNTS_JS,
      SHELL_USER_DASHBOARD_DATA_JS,
      SHELL_USER_DASHBOARD_RENDER_JS,
      SHELL_USER_DASHBOARD_OVERVIEW_JS,
      SHELL_USER_DASHBOARD_CALENDAR_JS,
      SHELL_USER_DASHBOARD_CALENDAR_CONTROLS_JS,
      SHELL_USER_DASHBOARD_PLANNER_DATES_JS,
      SHELL_USER_DASHBOARD_PLANNER_TASKS_JS,
      SHELL_USER_DASHBOARD_PLANNER_ARTIFACTS_JS,
      SHELL_USER_DASHBOARD_PLANNER_CONFLICTS_JS,
      SHELL_USER_DASHBOARD_PLANNER_CALENDAR_ACTIONS_JS,
      SHELL_USER_DASHBOARD_PLANNER_CALENDAR_CREATE_JS,
      SHELL_USER_DASHBOARD_PLANNER_SCHEDULE_JS,
      SHELL_USER_DASHBOARD_PLANNER_CHAT_JS,
      SHELL_USER_DASHBOARD_PLANNER_REVIEW_ACTIONS_JS,
      SHELL_USER_DASHBOARD_PLANNER_TASK_ACTIONS_JS,
      SHELL_USER_DASHBOARD_CONTEXT_MENU_JS,
      SHELL_USER_DASHBOARD_INTERACTIONS_JS,
      SHELL_USER_DASHBOARD_COMPONENT_LAYOUT_JS,
      SHELL_USER_DASHBOARD_INPUT_HANDLERS_JS,
      SHELL_USER_DASHBOARD_CLICK_HANDLERS_JS,
      SHELL_USER_DASHBOARD_BODY_JS,
      SHELL_RESEARCH_WORKSPACE_JS,
      SHELL_CHAT_RENDERING_JS
    ].join("")
  );
  assert.equal(SHELL_CHAT_RUNS_JS, SHELL_DASHBOARD_JS);
  assert.equal(
    SHELL_DASHBOARD_WORKSPACE_CSS,
    [
      SHELL_USER_DASHBOARD_CSS,
      SHELL_WORKFLOW_CSS
    ].join("")
  );
  assert.ok(SHELL_USER_DASHBOARD_CSS.includes(SHELL_USER_DASHBOARD_PLANNER_CALENDAR_CSS.trim().slice(0, 120)));
  assert.equal(
    SHELL_JS,
    [
      SHELL_STATE_BOOTSTRAP_JS,
      SHELL_CHAT_RUNS_JS,
      SHELL_ARTIFACT_PANEL_JS,
      SHELL_AGENT_OVERLAYS_JS,
      SHELL_UTILITIES_JS
    ].join("") + "\n"
  );
  assert.equal(
    SHELL_CSS,
    [
      SHELL_BASE_NAV_CSS,
      SHELL_DASHBOARD_WORKSPACE_CSS,
      SHELL_CHAT_RUNS_CSS,
      SHELL_AGENT_WORKSTREAM_CSS,
      SHELL_ARTIFACT_PANEL_CSS,
      SHELL_AGENT_OVERLAYS_CSS,
      SHELL_COMPOSER_RESPONSIVE_CSS,
      SHELL_APPEARANCE_CSS
    ].join("") + "\n"
  );
});

test("notification failures collapse duplicate inbox and run rows for the same run", () => {
  const context = {
    shellState: {
      notificationInbox: {
        notifications: [
          {
            id: "trace:latest",
            category: "failure",
            severity: "critical",
            title: "Run failed",
            detail: "OAuth connector account not found: oauth_missing",
            runId: "wfrun_latest",
            createdAt: "2026-05-24T18:09:25.827Z",
            status: "unread"
          },
          {
            id: "trace:previous",
            category: "failure",
            severity: "critical",
            title: "Run failed",
            detail: "OAuth connector account not found: oauth_missing",
            runId: "wfrun_previous",
            createdAt: "2026-05-24T17:09:25.827Z",
            status: "read"
          }
        ]
      },
      commandCenter: {
        activeRuns: [
          {
            run: {
              id: "wfrun_latest",
              status: "failed",
              displayName: "Scheduled workflow run · Email Intake",
              goal: "Scheduled workflow run: Email Intake",
              workflowTemplateId: "saved-workflow",
              repoPath: "/tmp/repo",
              updatedAt: "2026-05-24T18:09:25.824Z"
            }
          },
          {
            run: {
              id: "wfrun_previous",
              status: "failed",
              displayName: "Scheduled workflow run · Email Intake",
              goal: "Scheduled workflow run: Email Intake",
              workflowTemplateId: "saved-workflow",
              repoPath: "/tmp/repo",
              updatedAt: "2026-05-24T17:09:25.824Z"
            }
          }
        ]
      },
      workspaceByRunId: {},
      notifications: {
        hiddenKeys: [],
        syntheticUnreadKeys: [],
        expandedKeys: []
      }
    },
    workflowLibraryWithLegacyDraft() {
      return [
        {
          id: "workflow-email-intake",
          name: "Email Intake",
          runHistory: [
            {
              id: "wfrun_latest",
              status: "failed",
              trigger: "Scheduled workflow",
              startedAt: "2026-05-24T18:09:25.799Z",
              finishedAt: "2026-05-24T18:09:25.824Z",
              failedItems: 1,
              error: "OAuth connector account not found: oauth_missing",
              summary: "Scheduled workflow failed."
            }
          ]
        }
      ];
    },
    workflowRunHistory(workflow: { runHistory?: unknown[] }) {
      return Array.isArray(workflow.runHistory) ? workflow.runHistory : [];
    },
    workflowFriendlyErrorMessage(value: string) {
      return value;
    },
    isTerminalRunStatus(status: string) {
      return ["completed", "failed", "canceled"].includes(status);
    },
    escapeHtml(value: unknown) {
      return String(value ?? "");
    },
    escapeAttr(value: unknown) {
      return String(value ?? "");
    }
  };
  vm.createContext(context);
  new vm.Script(
    SHELL_RUNTIME_STATUS_JS + SHELL_NOTIFICATIONS_INBOX_JS + "\nglobalThis.__notificationTest = { failureNotificationItems };",
    { filename: "notifications-inbox.js" }
  ).runInContext(context);

  const testApi = (context as typeof context & {
    __notificationTest: { failureNotificationItems(): Array<{ meta: string; detailsHtml: string }> };
  }).__notificationTest;
  const failures = testApi.failureNotificationItems();

  assert.equal(failures.length, 1);
  assert.match(failures[0].meta, /^2 related attempts/);
  assert.equal((failures[0].detailsHtml.match(/notification-thread-row/g) ?? []).length, 2);
  assert.doesNotMatch(failures[0].detailsHtml, /Scheduled workflow run · Email Intake/);
});

test("notifications and activity surfaces consume command-center runtime status contracts", () => {
  const today = new Date().toISOString();
  const context = {
    shellState: {
      notificationInbox: {
        notifications: [
          {
            id: "artifact-contract",
            category: "artifact",
            severity: "info",
            title: "Fallback artifact title",
            detail: "Fallback artifact detail.",
            runId: "run_contract_output",
            relatedId: "final/summary.md",
            createdAt: today,
            status: "unread",
            statusEvent: {
              schemaVersion: "aegis.runtime-status.v1",
              source: "workflow",
              phase: "summary",
              state: "completed",
              label: "Summary ready",
              detail: "Final report is ready.",
              runId: "run_contract_output"
            }
          }
        ]
      },
      commandCenter: {
        activeRuns: [
          {
            run: {
              id: "run_contract_verifier",
              status: "running",
              displayName: "Fixture verifier",
              goal: "Verify fixture workflow",
              updatedAt: "2026-07-01T12:00:00.000Z"
            },
            humanFeedback: {
              status: "running",
              summary: "Fallback summary should not render.",
              statusEvent: {
                schemaVersion: "aegis.runtime-status.v1",
                source: "verifier",
                phase: "verification",
                state: "running",
                label: "Running verifier",
                detail: "npm run verify is checking the fixture.",
                runId: "run_contract_verifier"
              }
            },
            summary: { queueCounts: { running: 1 } },
            taskSessionProgress: { running: 1 }
          },
          {
            run: {
              id: "run_contract_canceled",
              status: "canceled",
              displayName: "Canceled fixture",
              updatedAt: "2026-07-01T12:01:00.000Z"
            },
            humanFeedback: {
              status: "canceled",
              summary: "Canceled fallback should not render.",
              statusEvent: {
                schemaVersion: "aegis.runtime-status.v1",
                source: "workflow",
                phase: "summary",
                state: "info",
                label: "Canceled fixture still finalizing",
                detail: "This canceled run should not appear as active.",
                runId: "run_contract_canceled"
              }
            },
            summary: { queueCounts: { running: 1 } },
            taskSessionProgress: { running: 1 }
          }
        ]
      },
      workspaceByRunId: {},
      notifications: {
        hiddenKeys: [],
        syntheticUnreadKeys: [],
        expandedKeys: []
      }
    },
    workflowLibraryWithLegacyDraft() {
      return [];
    },
    workflowRunHistory() {
      return [];
    },
    compactDateTime(value: string) {
      return value ? "Jul 1" : "";
    },
    titleCase(value: string) {
      return String(value || "").replace(/\b\w/g, (letter) => letter.toUpperCase());
    },
    isTerminalRunStatus(status: string) {
      return ["completed", "failed", "canceled"].includes(status);
    },
    escapeHtml(value: unknown) {
      return String(value ?? "");
    },
    escapeAttr(value: unknown) {
      return String(value ?? "");
    },
    notificationActionButtons() {
      return "";
    },
    workflowFailureNotificationItems() {
      return [];
    },
    inboxNotificationItems() {
      return [];
    },
    groupedArtifactInboxNotificationItems() {
      return [];
    },
    visibleConversationSessions() {
      return [];
    },
    window: {
      location: {
        hostname: "127.0.0.1",
        port: "4317"
      }
    },
    userDashboardEmptyHtml(value: string) {
      return "<p>" + value + "</p>";
    }
  };
  vm.createContext(context);
  new vm.Script(
    SHELL_RUNTIME_STATUS_JS +
      SHELL_NOTIFICATIONS_INBOX_JS +
      SHELL_ACTIVITY_DASHBOARD_JS +
      SHELL_USER_DASHBOARD_OVERVIEW_JS +
      "\nglobalThis.__contractStatusTest = { activeRunNotificationItems, activityActiveRuns, userDashboardActiveRunsHtml, userDashboardOutputsIssuesHtml };",
    { filename: "runtime-status-surfaces.js" }
  ).runInContext(context);

  const testApi = (context as typeof context & {
    __contractStatusTest: {
      activeRunNotificationItems(): Array<{ title: string; meta: string; description: string; icon: string }>;
      activityActiveRuns(): Array<{ activityStatusLabel: string; activityStatusDetail: string; activityIcon: string }>;
      userDashboardActiveRunsHtml(): string;
      userDashboardOutputsIssuesHtml(): string;
    };
  }).__contractStatusTest;
  const notifications = testApi.activeRunNotificationItems();
  assert.equal(notifications[0].title, "Running verifier");
  assert.match(notifications[0].meta, /Verification/);
  assert.equal(notifications[0].description, "npm run verify is checking the fixture.");
  assert.equal(notifications[0].icon, "fa-solid fa-vial-circle-check");

  const activeRuns = testApi.activityActiveRuns();
  assert.equal(activeRuns.length, 1);
  assert.equal(activeRuns[0].activityStatusLabel, "Running verifier");
  assert.equal(activeRuns[0].activityStatusDetail, "npm run verify is checking the fixture.");
  assert.equal(activeRuns[0].activityIcon, "fa-solid fa-vial-circle-check");

  const html = testApi.userDashboardActiveRunsHtml();
  assert.match(html, /Running verifier/);
  assert.match(html, /npm run verify is checking the fixture/);
  assert.doesNotMatch(html, /Canceled fixture/);

  const outputHtml = testApi.userDashboardOutputsIssuesHtml();
  assert.match(outputHtml, /Summary ready/);
  assert.match(outputHtml, /Final report is ready/);
  assert.match(outputHtml, /Summary/);
  assert.doesNotMatch(outputHtml, /Fallback artifact/);
});

test("approval notification surfaces use user-facing approval labels", () => {
  const context = {
    shellState: {
      approvalQueue: {
        pending: [
          {
            approval: {
              id: "approval_repo_write",
              runId: "run_repo_write",
              actionType: "repo-write",
              actionClass: "repo-write-requires-approval",
              status: "pending",
              reason: "Review repository edits.",
              evidence: { fileCount: 0, files: [] },
              timestamps: { requestedAt: "2026-07-01T12:00:00.000Z" }
            },
            run: {
              id: "run_repo_write",
              displayName: "Fixture edit",
              status: "waiting_for_approval"
            },
            evidenceArtifacts: []
          }
        ]
      },
      commandCenter: { activeRuns: [] },
      notificationInbox: { notifications: [] },
      notifications: { hiddenKeys: [], syntheticUnreadKeys: [], expandedKeys: [] }
    },
    titleCase(value: string) {
      return String(value || "").replace(/\b\w/g, (letter) => letter.toUpperCase());
    },
    escapeHtml(value: unknown) {
      return String(value ?? "");
    },
    escapeAttr(value: unknown) {
      return String(value ?? "");
    },
    notificationActionButtons() {
      return "";
    },
    runArtifactLinksHtml() {
      return "";
    },
    approvalArtifactLinks() {
      return [];
    },
    approvalReviewSummaryHtml() {
      return "";
    },
    findCommandCenterRow() {
      return null;
    },
    findNotificationRun(runId: string) {
      return { id: runId, displayName: "Fixture edit", status: "waiting_for_approval" };
    },
    notificationStatusIsHidden() {
      return false;
    },
    notificationRunAttemptLabel() {
      return "";
    }
  };
  vm.createContext(context);
  new vm.Script(
    SHELL_RUNTIME_STATUS_JS +
      SHELL_NOTIFICATIONS_INBOX_JS +
      SHELL_CHAT_RENDERING_JS +
      "\nglobalThis.__approvalLabelTest = { pendingApprovalNotificationItems, approvalDecisionCardHtml };",
    { filename: "approval-label-surfaces.js" }
  ).runInContext(context);

  const testApi = (context as typeof context & {
    __approvalLabelTest: {
      pendingApprovalNotificationItems(): Array<{ title: string; bodyHtml: string }>;
      approvalDecisionCardHtml(approval: Record<string, unknown>, runId: string): string;
    };
  }).__approvalLabelTest;
  const items = testApi.pendingApprovalNotificationItems();
  assert.equal(items[0]?.title, "Approval required: Repository write approval");
  assert.match(items[0]?.bodyHtml ?? "", /Repository write approval/);
  assert.doesNotMatch(JSON.stringify(items), /repo-write-requires-approval/);
});

test("settings forms expose catalog-backed helpers for templates and secrets", () => {
  assert.match(SHELL_AGENTS_SETTINGS_JS, /agentWorkflowTemplateScopeHtml/);
  assert.match(SHELL_AGENTS_SETTINGS_JS, /Default reusable agent/);
  assert.doesNotMatch(SHELL_AGENTS_SETTINGS_JS, /agent-workflow-template-options/);
  assert.match(SHELL_AGENTS_SETTINGS_JS, /loadWorkflowTemplatesCatalog/);
  assert.match(SHELL_MODELS_SETTINGS_JS, /modelApiKeyAliasFieldHtml/);
  assert.match(SHELL_MODELS_SETTINGS_JS, /Save routing defaults/);
  assert.match(SHELL_MODELS_SETTINGS_JS, /provider-api-key/);
  assert.match(SHELL_SETTINGS_CORE_JS, /cardId === "models"/);
  assert.match(SHELL_SETTINGS_CORE_JS, /category\.id === "models"/);
  assert.match(SHELL_SETTINGS_CORE_JS, /id: "planner"/);
  assert.match(SHELL_SETTINGS_CORE_JS, /\/planner\/settings/);
  assert.match(SHELL_SETTINGS_CORE_JS, /data-planner-settings-reindex/);
  assert.match(SHELL_SETTINGS_CORE_JS, /function plannerSettingsSourceMetadataHtml/);
  assert.match(SHELL_SETTINGS_CORE_JS, /Thread replies on/);
  assert.match(SHELL_BASE_NAV_CSS, /\.planner-source-metadata-chips/);
  assert.match(SHELL_MEMORY_SETTINGS_JS, /\/memory\/candidates\?status=candidate/);
  assert.match(SHELL_MEMORY_SETTINGS_JS, /data-memory-candidate-promote/);
  assert.match(SHELL_MEMORY_SETTINGS_JS, /data-memory-candidate-reject/);
  assert.match(SHELL_MEMORY_SETTINGS_JS, /data-memory-candidate-open-artifact/);
  assert.match(SHELL_AUDIO_SETTINGS_JS, /audioProviderIconHtml/);
  assert.match(SHELL_AUDIO_SETTINGS_JS, /\/assets\/audio\/google-gemini\.svg/);
  assert.match(SHELL_AUDIO_SETTINGS_JS, /\/assets\/audio\/openai-whisper\.svg/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /Apple Developer API key/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /\/apple-developer\/app\/smoke-check/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /\/assets\/connectors\/apple-developer\.svg/);
  assert.match(SHELL_BASE_NAV_CSS, /\.models-routing-actions\s*\{[^}]*justify-content: flex-end/s);
  assert.match(SHELL_BASE_NAV_CSS, /\.audio-provider-card img\s*\{[^}]*object-fit: contain/s);
  assert.match(SHELL_BASE_NAV_CSS, /\.agent-settings-filters\s*\{[^}]*flex-wrap: wrap/s);
  assert.match(SHELL_BASE_NAV_CSS, /\.capability-settings-filters\s*\{[^}]*flex-wrap: wrap/s);
  assert.match(SHELL_BASE_NAV_CSS, /\.agent-settings-profile-copy b,\s*\.agent-settings-profile-copy small,[^{]+\{[^}]*white-space: normal/s);
  assert.match(SHELL_BASE_NAV_CSS, /\.capability-settings-copy b,\s*\.capability-settings-copy small,[^{]+\{[^}]*white-space: normal/s);
  assert.match(SHELL_BASE_NAV_CSS, /\.connector-authorization-grid,\s*\.connector-credential-grid\s*\{[^}]*align-items: stretch/s);
  assert.match(SHELL_BASE_NAV_CSS, /\.connector-authorization-grid \.settings-field-row,[^{]+\{[^}]*grid-template-rows: minmax\(72px, auto\) 38px minmax\(0, auto\)/s);
  assert.match(SHELL_BASE_NAV_CSS, /\.connector-credential-source-field\s*\{[^}]*grid-column: 1 \/ -1/s);
  assert.match(SHELL_BASE_NAV_CSS, /\.settings-field-row > \.settings-secret-helper \.settings-inline-link-button\s*\{[^}]*font-size: inherit[^}]*text-decoration: underline/s);
  assert.match(SHELL_BASE_NAV_CSS, /@supports \(grid-template-rows: subgrid\)\s*\{[^]+grid-template-rows: subgrid/s);
});

test("user dashboard exposes modular planner components", () => {
  const routeSource = fs.readFileSync(path.resolve(process.cwd(), "src/api/routes/dashboard.ts"), "utf8");
  assert.match(routeSource, /segments\[0\] === "dashboard"/);
  assert.match(routeSource, /segments\[2\] === "events"/);
  assert.match(routeSource, /listDashboardCalendarEvents/);

  assert.match(SHELL_USER_DASHBOARD_JS, /plannerSources/);
  assert.match(SHELL_USER_DASHBOARD_JS, /plannerTasks/);
  assert.match(SHELL_USER_DASHBOARD_JS, /plannerArtifacts/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardEmailHtml/);
  assert.match(SHELL_USER_DASHBOARD_JS, /emailArtifacts/);
  assert.match(SHELL_USER_DASHBOARD_JS, /plannerSchedule/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerScheduleDateLabel/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerScheduleType/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerScheduledTasks/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerScheduleTaskArtifact/);
  assert.match(SHELL_USER_DASHBOARD_JS, /row\.type === "task" \? "planner-task" : row\.type/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerAccountLabel\(artifact\) \{\s*return artifact && \(artifact\.accountEmail \|\| artifact\.sender \|\| ""\) \|\| "";\s*\}/);
  assert.doesNotMatch(SHELL_USER_DASHBOARD_JS, /artifact\.accountEmail \|\| artifact\.accountId \|\| artifact\.sender/);
  assert.match(SHELL_USER_DASHBOARD_JS, /plannerConflicts/);
  assert.match(SHELL_USER_DASHBOARD_JS, /plannerChat/);
  assert.match(SHELL_USER_DASHBOARD_JS, /Planner calendar/);
  assert.match(SHELL_USER_DASHBOARD_JS, /calendarTasks/);
  assert.match(SHELL_USER_DASHBOARD_JS, /\/planner\/sources\/status/);
  assert.match(SHELL_USER_DASHBOARD_JS, /USER_DASHBOARD_REMOTE_DATA_TTL_MS/);
  assert.match(SHELL_USER_DASHBOARD_JS, /userDashboardRemoteDataIsFresh\(store\.loadedAt\)/);
  assert.match(SHELL_USER_DASHBOARD_JS, /userDashboardRemoteDataIsFresh\(store\.cache\[key\]\.loadedAt\)/);
  assert.match(SHELL_USER_DASHBOARD_JS, /store\.cache\[key\]\.loadedAt = ""/);
  assert.doesNotMatch(SHELL_USER_DASHBOARD_JS, /delete store\.cache\[key\]/);
  assert.match(SHELL_USER_DASHBOARD_JS, /return null;\s*\}\),\s*shellRequest\(userDashboardPlannerTaskQueryPath\(\)\)/);
  assert.match(SHELL_USER_DASHBOARD_JS, /if \(Array\.isArray\(results\[5\]\)\) \{\s*store\.meetings = results\[5\];\s*\}/);
  assert.match(SHELL_USER_DASHBOARD_JS, /loadWorkflowOAuthAccountsForConnector\("slack"/);
  assert.match(SHELL_USER_DASHBOARD_JS, /\/planner\/refresh/);
  assert.match(SHELL_USER_DASHBOARD_JS, /\/planner\/conflicts/);
  assert.match(SHELL_USER_DASHBOARD_JS, /\/planner\/ask/);
  assert.doesNotMatch(SHELL_USER_DASHBOARD_JS, /force:\s*true/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-refresh/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-schedule-nav/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-schedule-field/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function scrollUserDashboardPlannerScheduleToDay/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-schedule-day/);
  assert.match(SHELL_USER_DASHBOARD_JS, /userDashboardPlannerScheduleScrollKey/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-task-filter-menu/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-chat-filter-menu/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-chat-reset/);
  assert.match(SHELL_USER_DASHBOARD_JS, /type !== "plannerChat"/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-task-filter/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-task-toggle/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function updatePlannerDashboardTaskState/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function updatePlannerDashboardTaskCardDom/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-task-schedule/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-task-duration/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-task-priority-set/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-task-priority-create/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-task-duration-create-set/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function handleUserDashboardWheel/);
  assert.match(SHELL_USER_DASHBOARD_JS, /placeholder='Task name'/);
  assert.match(SHELL_USER_DASHBOARD_JS, /All done! 🎉/);
  assert.match(SHELL_USER_DASHBOARD_JS, /Start a conversation/);
  assert.match(SHELL_USER_DASHBOARD_JS, /placeholder='Ask about schedule'/);
  assert.match(SHELL_USER_DASHBOARD_JS, /placeholder='mm\/dd'/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerDateControlHtml/);
  assert.match(SHELL_USER_DASHBOARD_JS, /store\.taskDraft = userDashboardPlannerEmptyTaskDraft\(\)/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-date-picker-button/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-date-picker-native/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function openPlannerDashboardDatePicker/);
  assert.match(SHELL_USER_DASHBOARD_JS, /showPicker/);
  assert.match(SHELL_USER_DASHBOARD_JS, /smart-before-next-meeting/);
  assert.match(SHELL_USER_DASHBOARD_JS, /before-next-meeting/);
  assert.match(SHELL_USER_DASHBOARD_JS, /userDashboardPlannerScheduleRows\(meetings, timeOff, scheduledTasks/);
  assert.match(SHELL_USER_DASHBOARD_JS, /userDashboardOptionHtml\("task", "Tasks"/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-task-create/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-task-edit/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-task-save/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-task-delete/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-task-drag/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-task-clear-done/);
  assert.doesNotMatch(SHELL_USER_DASHBOARD_JS, /window\.confirm\("Clear completed planner tasks\?"/);
  assert.doesNotMatch(SHELL_USER_DASHBOARD_JS, /window\.confirm\("Archive this planner task\?"/);
  assert.match(SHELL_USER_DASHBOARD_JS, /mode: "planner-task-drag"/);
  assert.match(SHELL_USER_DASHBOARD_JS, /\/planner\/tasks\/reorder/);
  assert.match(SHELL_USER_DASHBOARD_JS, /USER_DASHBOARD_PLANNER_TASK_SCHEDULE_OPTIONS/);
  assert.match(SHELL_USER_DASHBOARD_JS, /value: "smart", label: "Automatic"/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-task-move/);
  assert.doesNotMatch(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-task-edit-scheduled/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-timed-task-action/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-calendar-tooltip-placement='planner-task'/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-timed-task-direction='up'[^]+data-dashboard-planner-timed-task-direction='down'[^]+data-dashboard-planner-timed-task-direction='tomorrow'[^]+data-dashboard-planner-timed-task-direction='clear'/);
  assert.doesNotMatch(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-timed-task-direction='(?:up|down|tomorrow|clear)'[^>]+title=/);
  assert.match(SHELL_USER_DASHBOARD_JS, /planner-schedule-task-priority-dot priority-/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerTaskAdjacentSlot/);
  assert.match(SHELL_USER_DASHBOARD_JS, /No earlier open slot found today/);
  assert.match(SHELL_USER_DASHBOARD_JS, /method: "PATCH"/);
  assert.match(SHELL_USER_DASHBOARD_JS, /method: "DELETE"/);
  assert.match(SHELL_USER_DASHBOARD_JS, /\/planner\/tasks\/reorder/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-artifact-select/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerArtifactSourceMetadataHtml/);
  assert.match(SHELL_USER_DASHBOARD_JS, /Thread replies/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-classify-artifact/);
  assert.match(SHELL_USER_DASHBOARD_JS, /\{ value: "appointment", label: "Appointment" \}/);
  assert.match(SHELL_USER_DASHBOARD_JS, /\{ value: "event", label: "Event" \}/);
  assert.match(SHELL_USER_DASHBOARD_JS, /userDashboardOptionHtml\("event", "Events"/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-reassess-artifact/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-conflict-suppress/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-conflict-suppress-group/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-conflict-suppress-artifact/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-conflict-unsuppress/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-conflict-unsuppress-group/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerConflictGroups/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerConflictDayKey/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerConflictArtifactDisplayStartMs/);
  assert.match(SHELL_USER_DASHBOARD_JS, /group\.dayKey === dayKey/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardFuturePlannerConflicts/);
  assert.match(SHELL_USER_DASHBOARD_JS, /includeAllowed=true/);
  assert.match(SHELL_USER_DASHBOARD_JS, /status=suppressed/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerArtifactOverlayHtml/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerArtifactMeetingDetailsHtml/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerLinkifyDescription/);
  assert.match(SHELL_USER_DASHBOARD_JS, /target='_blank' rel='noopener noreferrer'/);
  assert.match(SHELL_USER_DASHBOARD_JS, /planner-artifact-overlay-content/);
  assert.match(SHELL_USER_DASHBOARD_JS, /planner-artifact-description/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-artifact-overlay-content/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-artifact-description p/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-artifact-description a/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-artifact-overlay-close/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerCalendarActionOverlayHtml/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-calendar-action/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-calendar-cancel-action/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function openPlannerDashboardCalendarCancelEvent/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-calendar-create-lane/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function openPlannerDashboardCalendarCreate/);
  assert.match(SHELL_USER_DASHBOARD_JS, /\/planner\/calendar-events\/create/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-calendar-create-type/);
  assert.match(SHELL_USER_DASHBOARD_JS, /planner-calendar-create-time-row/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-calendar-create-field='date'/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-calendar-create-field='startTime'/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-calendar-create-field='endTime'/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-calendar-create-field='repeat'/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-calendar-create-field='invitees'/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerCalendarInviteeEmails/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerCalendarParseInvitees/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-calendar-create-field='conferenceSelection'/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerCalendarConferenceOptions/);
  assert.match(SHELL_USER_DASHBOARD_JS, /loadWorkflowOAuthAccountsForConnector\("google-meet", true\)/);
  assert.match(SHELL_USER_DASHBOARD_JS, /loadWorkflowOAuthAccountsForConnector\("zoom", true\)/);
  assert.match(SHELL_USER_DASHBOARD_JS, /conferenceProvider: conferenceProvider/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerCalendarCreateRecurrenceRule/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-calendar-create-weekday/);
  assert.match(SHELL_USER_DASHBOARD_JS, /\/planner\/calendar-actions/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-calendar-tooltip='Review reschedule options'/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-chat-filter/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-chat-submit/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-chat-runtime/);
  assert.match(SHELL_USER_DASHBOARD_JS, /chatDraft/);
  assert.match(SHELL_USER_DASHBOARD_JS, /escapeHtml\(draft\)/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-chat-dictation/);
  assert.doesNotMatch(SHELL_USER_DASHBOARD_JS, /data-dashboard-component-collapse/);
  assert.match(SHELL_USER_DASHBOARD_JS, /planner-chat-context-button/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerChatContentHtml/);
  assert.match(SHELL_USER_DASHBOARD_JS, /thinkingDotsHtml\(content \|\| "Searching"\)/);
  assert.match(SHELL_USER_DASHBOARD_JS, /pendingMessage = \{ role: "assistant", content: "Searching", pending: true \}/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerChatSourceIcon/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerTasksSummary/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerConflictsSummary/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerChatSummary/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function resetPlannerDashboardChat/);
  assert.match(SHELL_USER_DASHBOARD_JS, /fa-broom/);
  assert.match(SHELL_USER_DASHBOARD_JS, /Auto-Approval/);
  assert.match(SHELL_USER_DASHBOARD_JS, /user-dashboard-component-title/);
  assert.match(SHELL_USER_DASHBOARD_JS, /planner-schedule-body/);
  assert.match(SHELL_USER_DASHBOARD_JS, /planner-schedule-shell/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerChatRuntime/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardCalendarPlannerOverlays/);
  assert.match(SHELL_USER_DASHBOARD_JS, /const overlays = \[\];/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardCalendarRefreshActionHtml/);
  assert.match(SHELL_USER_DASHBOARD_JS, /calendar-body/);
  assert.match(SHELL_USER_DASHBOARD_JS, /--calendar-month-weeks:/);
  assert.match(SHELL_USER_DASHBOARD_JS, /workStartTime: "09:00"/);
  assert.match(SHELL_USER_DASHBOARD_JS, /workEndTime: "17:00"/);
  assert.match(SHELL_USER_DASHBOARD_JS, /workingHours: normalizeUserDashboardWorkingHours/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardWorkingHours/);
  assert.match(SHELL_USER_DASHBOARD_JS, /Shared by Calendar and Daily Planner/);
  assert.match(SHELL_USER_DASHBOARD_JS, /visibleDays: "all"/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardCalendarDayIsVisible/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardCalendarCompactPillHtml\(item, options\)/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardCalendarItemPlannerArtifactId/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardCalendarItemPlannerArtifactFallbackId/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-open-artifact-fallback/);
  assert.match(SHELL_USER_DASHBOARD_JS, /plannerArtifactId/);
  assert.match(SHELL_USER_DASHBOARD_JS, /planner-schedule-event-title/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-open-artifact/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardCalendarEventKind/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardCalendarEventTooltip/);
  assert.match(SHELL_USER_DASHBOARD_JS, /USER_DASHBOARD_ACCOUNT_COLOR_PALETTE/);
  assert.match(SHELL_USER_DASHBOARD_JS, /accountColors: normalizeUserDashboardAccountColors/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-account-color/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardAccountColorAssignments/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function updateUserDashboardAccountColor/);
  assert.match(SHELL_USER_DASHBOARD_JS, /account\.status === "connected"/);
  assert.match(SHELL_USER_DASHBOARD_JS, /Updated " \+ timestamp/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-calendar-tooltip='\s*" \+ escapeAttr\(userDashboardCalendarEventTooltip\(item\)\)/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function showUserDashboardCalendarTooltip/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function handleUserDashboardTooltipPointerMove/);
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /document\.addEventListener\("scroll", hideUserDashboardCalendarTooltip, true\)/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function handleUserDashboardKeydown/);
  assert.match(SHELL_USER_DASHBOARD_JS, /calendar-/);
  assert.doesNotMatch(SHELL_USER_DASHBOARD_JS, /userDashboardCalendarToolbarHtml\(cache\.windowRange, events, overlays, cache\.pending, accountLabel, view\)/);
  assert.match(SHELL_USER_DASHBOARD_JS, /showTime: false/);
  assert.match(SHELL_USER_DASHBOARD_JS, /user-dashboard-calendar-now-line/);
  assert.match(SHELL_USER_DASHBOARD_JS, /__calendarSpan/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function saveUserDashboardCalendarScrollPositions/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function restoreUserDashboardCalendarScrollPositions/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function focusUserDashboardCalendarScrollElement/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-calendar-prefer-focus='true'/);
  assert.match(SHELL_USER_DASHBOARD_JS, /clearUserDashboardPlannerScheduleScroll/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-calendar-scroll-key/);
  assert.match(SHELL_USER_DASHBOARD_JS, /if \(hasSaved\) \{\s*element\.scrollTop = Number\(saved\[key\]\) \|\| 0;/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-calendar-focus-selector/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-calendar-focus-fallback-selector/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-calendar-focus-now/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardCalendarTimedItemsHtml/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardCalendarTimedItemLayouts/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardCalendarMinutePercent/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardCalendarTimeScale/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardCalendarWorkHoursHtml/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-calendar-scale-start/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function renderUserDashboardOrDefer/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardHasActiveTextEntry/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function handleUserDashboardFocusOut/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function patchUserDashboard\(root, dashboard, state, tabClass, layoutKey\) \{/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-shell data-dashboard-id=/);
  assert.match(SHELL_USER_DASHBOARD_JS, /shell\.dataset\.dashboardLayoutKey !== layoutKey/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-component-body-key/);
  assert.match(SHELL_USER_DASHBOARD_JS, /body\.outerHTML = "<div " \+ userDashboardComponentBodyAttrs\(component, bodyKey\) \+ ">"/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardOverlaysHtml\(state\) \{/);
  assert.match(SHELL_USER_DASHBOARD_JS, /state\.deferredRender = true/);
  assert.match(SHELL_USER_DASHBOARD_JS, /let shouldRender = true/);
  assert.match(SHELL_USER_DASHBOARD_JS, /shouldRender = false/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function bringUserDashboardComponentToFront/);
  assert.match(SHELL_USER_DASHBOARD_JS, /bringUserDashboardComponentToFront\(dashboard, component\.id\)/);
  assert.match(SHELL_USER_DASHBOARD_JS, /max-height:/);
  assert.match(SHELL_USER_DASHBOARD_JS, /maxHeight: Math\.max\(180, rootHeight - y - 12\)/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-planner-shell/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-component-body\.calendar-body\s*\{[^}]*grid-template-rows: minmax\(0, 1fr\)/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-component-body\.planner-schedule-body\s*\{[^}]*overflow: hidden/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-shell\s*\{[^}]*grid-template-rows: auto auto minmax\(0, 1fr\)/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-event-pill\.planner-overlay/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-event-pill\.calendar-meeting/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-event-pill\.calendar-appointment/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-event-pill\.calendar-event/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-event-pill\.calendar-birthday/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-event-pill\.calendar-holiday/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-event-pill\.calendar-time-off/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-event-pill\.multi-day/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-event-pill\s*\{[^}]*font-size: 0\.58rem[^}]*line-height: 1\.15/s);
  assert.doesNotMatch(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-event-pill\s*\{[^}]*font: inherit/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-tooltip/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-tooltip\s*\{[^}]*padding: 4px 7px/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-status-slot/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-now-line\s*\{[^}]*#60a5fa/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-shell\s*\{[^}]*height: 100%/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-shell\s*\{[^}]*gap: 8px/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-table\s*\{[^}]*height: 100%/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-menu-time-range/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-account-colors/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-account-dot/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-navline\s*\{[^}]*grid-template-columns: minmax\(76px, 1fr\) auto/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-controls\s*\{[^}]*grid-template-columns: minmax\(82px, 96px\) 24px 24px minmax\(82px, 96px\)/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-controls select,\s*\.planner-schedule-controls select\s*\{[^}]*height: 26px/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-table\.week\s*\{[^}]*grid-template-rows: auto auto minmax\(0, 1fr\)/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-table\.month\s*\{[^}]*grid-template-rows: auto minmax\(0, 1fr\)/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-time-scroll\s*\{[^}]*height: 100%/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-time-scroll\s*\{[^}]*--calendar-hour-height: 56px/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-week-timed-grid/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /repeat\(var\(--calendar-visible-days, 7\), minmax\(44px, 1fr\)\)/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /var\(--calendar-scale-hours, 24\) \* var\(--calendar-hour-height\)/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-work-hours/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-day-lane/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-timed-event/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-timed-event\s*\{[^}]*font-size: 0\.58rem[^}]*font-weight: 760/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-timed-event b\s*\{[^}]*font-size: inherit[^}]*font-weight: 800/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-timed-event\.calendar-meeting/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-resize-handle\s*\{[^}]*z-index: 3;/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-day-lane \.user-dashboard-calendar-timed-event\.planner-task/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-task-hover-actions/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /padding-right: 58px/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-task-hover-actions \.panel-icon\s*\{[^}]*width: 16px[^}]*min-height: 18px[^}]*border: 0[^}]*color: #64748b[^}]*background: transparent/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-task-hover-actions \.panel-icon:hover\s*\{[^}]*border: 0[^}]*color: #475569[^}]*background: transparent/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-task-priority-dot\.priority-low\s*\{[^}]*background: #3b82f6/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-task-list article\.planner-task-card\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\)/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-task-actions\s*,\s*\n\.planner-artifact-actions\s*\{[^}]*flex-wrap: nowrap/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-priority-selector\.priority-low \.planner-priority-current span/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-priority-current\s*\{[^}]*box-sizing: border-box[^}]*padding: 0/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-priority-current span\s*,\s*\n\.planner-priority-choice span\s*\{[^}]*flex: 0 0 9px/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-priority-menu\s*\{[^}]*position: absolute/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-component:has\(\.planner-priority-selector:hover\)/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-component:has\(\.planner-duration-picker:hover\)[\s\S]*?\{\s*[^}]*overflow: visible/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-priority-menu\s*\{[^}]*z-index: 500/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-duration-menu\s*\{[^}]*z-index: 500/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-task-duration-control span\s*\{[^}]*left: var\(--duration-position, 50%\)/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-duration-picker/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-task-schedule-grid/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-task-schedule-grid\s*\{[^}]*grid-template-columns: repeat\(3, 18px\)/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-task-sort-handle\.panel-icon\s*\{[^}]*position: absolute[^}]*right: 0[^}]*border-left/s);
  assert.match(SHELL_USER_DASHBOARD_JS, /fa-regular fa-calendar-check", userDashboardPlannerTaskDateLabel/);
  assert.doesNotMatch(SHELL_USER_DASHBOARD_CSS, /\.planner-task-schedule-menu/);
  assert.match(SHELL_USER_DASHBOARD_JS, /planner-task-action/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-task-edit-overlay/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-task-list article\.planner-task-card\.dragging/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /@keyframes plannerTaskStrike/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-task-card\.done \.planner-task-toggle \.planner-task-toggle-done/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-date-compact/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-date-picker-button/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-date-native\s*\{[^}]*opacity: 0/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-day-lane \.user-dashboard-calendar-timed-event\.planner-task:focus-visible/);
  assert.doesNotMatch(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-day-lane \.user-dashboard-calendar-timed-event\.planner-task:focus,/);
  assert.doesNotMatch(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-day-lane \.user-dashboard-calendar-timed-event\.planner-task:focus-within/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /background: rgba\(253, 224, 71, 0\.74\)/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /z-index: 5000 !important/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-month-grid\s*\{[^}]*grid-template-rows: repeat\(var\(--calendar-month-weeks, 6\), minmax\(0, 1fr\)\)/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-shell\.locked \.user-dashboard-component-header/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-component\.interacting\s*\{[^}]*z-index: 20/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-context-menu\s*\{[^}]*z-index: 20000/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-context-menu\.workflow-context-menu\s*\{[^}]*z-index: 20000/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-context-menu\.workflow-context-menu\s*\{[^}]*overflow-y: auto/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-context-menu\.workflow-context-menu\s*\{[^}]*overscroll-behavior: contain/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-component-actions/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-email-list/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-controls/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-summary/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-controls\s*\{[^}]*grid-template-columns/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-now-line/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-now-line\s*\{[^}]*#60a5fa/s);
  assert.doesNotMatch(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-now-line::before/);
  assert.doesNotMatch(SHELL_USER_DASHBOARD_JS, /planner-schedule-now-line timed[^"]*<span>/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-time-grid/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-day header\s*\{[^}]*position: sticky/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-day header\s*\{[^}]*z-index: 1400/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-day header\s*\{[^}]*background: #0f1218/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-day\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\)/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-time-grid\s*\{[^}]*border: 0/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-day-lane/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-day-events article\.past/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-artifact-split/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-artifact-overlay-details/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-calendar-action-overlay/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-calendar-action-slots/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-calendar-cancel-confirm/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-calendar-action-danger-toggle/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-artifact-header-actions \.panel-icon\.danger/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-calendar-create-form/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-calendar-create-time-row/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-calendar-create-custom-recurrence/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-artifact-header-actions/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-artifact-title-link/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-artifact-title-icon-link/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-artifact-classification-row/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-artifact-classification-row > span\s*\{[^}]*min-height: 28px/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-classification-selector/);
  assert.match(SHELL_USER_DASHBOARD_JS, /Classification/);
  assert.doesNotMatch(SHELL_USER_DASHBOARD_JS, /Event classification/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-overlay-drag-handle/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-overlay-card/);
  assert.match(SHELL_USER_DASHBOARD_JS, /Exclude/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-artifact-source-metadata/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-conflict-list/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-conflict-timeline/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-conflict-list \.planner-conflict-timeline\s*\{[^}]*border: 0/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-conflict-list \.planner-conflict-timeline\s*\{[^}]*background: transparent/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-conflict-event-title/);
  assert.match(SHELL_USER_DASHBOARD_JS, /event-position-/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-conflict-event\.event-position-last\s*\{[^}]*text-align: right/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-conflict-event\.event\s*\{/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-conflict-event\.event-position-last \.planner-conflict-event-actions\s*\{[^}]*justify-self: end/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-conflict-overlap/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-task-filters/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-task-editor/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-chat-transcript/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-chat-citations/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-chat-message\.user/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-chat-message\.user\s*\{[^}]*justify-self: end/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-chat-message\.user > div\s*\{[^}]*border: 1px solid/s);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-chat-message\.assistant/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-chat-markdown/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-chat-runtime-controls/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-chat-message\.assistant\.pending/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-chat-pending/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-chat-context-button/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-chat-status-slot/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-chat-composer:focus-within \.planner-chat-runtime-controls/);
  assert.doesNotMatch(SHELL_USER_DASHBOARD_JS, /fa-sparkles/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-component-title/);
});

test("Plaid connector settings expose the Link launch flow", () => {
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /data-plaid-link-start/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /\/plaid\/link\/token\/create/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /\/plaid\/link\/token\/exchange/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /\/plaid\/connections/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /data-plaid-account-workflow-toggle/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /data-plaid-item-disconnect/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /data-plaid-prefill-url/);
  assert.doesNotMatch(SHELL_CONNECTORS_SETTINGS_JS, /Saving this form stores it in the local Secrets manager/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /https:\/\/dashboard\.plaid\.com\/team\/keys/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /https:\/\/plaid\.com\/docs\/api\/link\//);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /https:\/\/plaid\.com\/docs\/api\/webhooks\//);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /https:\/\/plaid\.com\/docs\/link\/oauth\//);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /https:\/\/plaid\.com\/docs\/link\/initializing-products\//);
  assert.doesNotMatch(SHELL_CONNECTORS_SETTINGS_JS, /connector-scope-checklist' open><summary>/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /https:\/\/cdn\.plaid\.com\/link\/v2\/stable\/link-initialize\.js/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /Plaid\.create/);
  assert.match(SHELL_SETTINGS_CORE_JS, /startPlaidLinkFlow/);
  assert.match(SHELL_SETTINGS_CORE_JS, /prefillPlaidConnectorUrl/);
});

test("Google connector settings can reuse saved Google OAuth credentials", () => {
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /googleCredentialSourceFieldHtml/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /data-google-credential-source/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /sourceConnectorId: sourceConnectorId \|\| undefined/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /Selecting one fills the client ID and copies the saved client secret on save/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /connectorAppSummaryHtml/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /Copied from /);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /Shared with /);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /connectorSaveActionHtml/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /<\/header>" \+\s+connectorAppSummaryHtml\("github", values\) \+\s+"<div class='connector-credential-grid'>/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /<\/header>" \+\s+connectorAppSummaryHtml\(connectorId, values\) \+\s+"<div class='connector-credential-grid'>/);
  assert.match(SHELL_SETTINGS_CORE_JS, /applyGoogleCredentialSourceSelection/);
  assert.doesNotMatch(SHELL_CONNECTORS_SETTINGS_JS, /data-oauth-client-secret-source/);
});

test("OAuth account authorization uses a popup completion refresh", () => {
  assert.match(SHELL_WORKFLOW_ACTIONS_JS, /openOAuthAuthorizationPopup/);
  assert.match(SHELL_WORKFLOW_ACTIONS_JS, /aegis-oauth-/);
  assert.match(SHELL_WORKFLOW_ACTIONS_JS, /handleOAuthCallbackMessage/);
  assert.match(SHELL_WORKFLOW_ACTIONS_JS, /refreshOAuthAccountsAfterConnection/);
  assert.match(SHELL_WORKFLOW_ACTIONS_JS, /renderSettingsDetail/);
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /window\.addEventListener\("message", handleOAuthCallbackMessage\)/);
});

test("connector detail form updates preserve the full connector catalog draft", () => {
  assert.match(SHELL_SETTINGS_CORE_JS, /cardId !== "workflows" && typeof parkWorkflowDraftForSettings === "function"/);
  assert.match(SHELL_SETTINGS_CORE_JS, /shellState\.settings\.activeCardId === "connectors"\s*\?\s*Object\.assign\(\{\}, shellState\.settings\.draft \|\| \{\}, draft\)\s*:\s*draft/s);
  assert.match(SHELL_SETTINGS_CORE_JS, /if \(shellState\.settings\.activeCardId === "connectors" && shellState\.settings\.connectors && shellState\.settings\.connectors\.activeConnectorId\) \{[^]+updateSettingsDraftFromForm\(\);[^]+activeConnectorId = "";/s);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /function connectorCatalogConfigured/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /oauthAppConfigs\[connectorId\]/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /configured: connectorCatalogConfigured\(values, "google-chat"\)/);
});

test("settings detail screens render content and reference existing connector assets", async () => {
  const writes: Record<string, string> = {};
  const context = {
    shellState: {
      view: "settings",
      conversation: null,
      conversationId: "",
      activeProjectPath: ".",
      projectNamesByPath: {},
      projectKindsByPath: {},
      projectPaths: [],
      settingsCatalogs: {
        agentProfiles: [
          {
            id: "profile_builtin_coordinator",
            role: "coordinator",
            label: "Coordinator",
            description: "Coordinates work.",
            status: "active",
            source: "builtin",
            provider: "codex",
            model: "gpt-test",
            toolAllowlist: ["model:generate"],
            skillIds: ["repo-editing"],
            allowedPolicyClasses: ["read-only"]
          }
        ],
        skills: [{ id: "repo-editing", name: "Repo editing", description: "Edit repositories." }],
        tools: [{ id: "model:generate", name: "Generate", description: "Generate model output." }],
        capabilities: [{ id: "tool:model.generate", kind: "tool", name: "Model generate", state: "active", source: "tool-registry" }],
        agentProfileChanges: [],
        modelRoutingPolicies: [],
        oauthAccounts: [],
        oauthAccountsByConnector: {},
        oauthAppConfigs: {},
        connectorSecretConfigs: {},
        plaidAppConfig: {},
        appleDeveloperAppConfig: {},
        modelOptionsByProvider: {}
      },
      settings: {
        activeCardId: "",
        preferences: {},
        draft: null,
        savedSnapshot: "",
        lastSavedAt: "",
        workflowBuilder: {},
        connectors: { activeConnectorId: "" },
        secrets: {
          records: [{ id: "openai_api_key", name: "OpenAI API key", kind: "provider-api-key", provider: "openai", status: "present", metadata: {}, valuePreview: "********" }],
          statuses: [{ id: "openai_api_key", status: "present", present: true }],
          kindFilter: "all",
          providerFilter: "all",
          editingSecretId: "",
          pendingDeleteSecretId: "",
          statusMessage: ""
        },
        agents: { selectedProfileId: "profile_builtin_coordinator", creatingNew: false, search: "", filters: {} },
        capabilities: { activeTab: "tools", selectedIds: {}, search: "", filters: {} }
      },
      artifactPanel: { width: 440, pinned: false },
      navCollapsed: false
    },
    document: {
      addEventListener() {},
      getElementById(id: string) {
        if (id !== "settings-category-grid") {
          return null;
        }
        return {
          set innerHTML(value: string) {
            writes.settingsCategoryGrid = value;
          },
          get innerHTML() {
            return writes.settingsCategoryGrid ?? "";
          }
        };
      },
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      }
    },
    window: {
      location: { origin: "http://127.0.0.1:4317" },
      setTimeout() {
        return 0;
      }
    },
    localStorage: {
      getItem() {
        return null;
      },
      setItem() {}
    },
    navigator: { language: "en-US" },
    MutationObserver: undefined,
    ResizeObserver: undefined,
    CSS: { escape: (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, "\\$&") },
    titleCase(value: unknown) {
      return String(value ?? "").replace(/(^|[-_ ])([a-z])/g, (_match, prefix: string, letter: string) => `${prefix}${letter.toUpperCase()}`);
    },
    conversationProjectName() {
      return "Test Project";
    },
    findConversationSession() {
      return null;
    },
    activeProjectSessionPayload() {
      return { projectName: "Test Project", projectPath: "/tmp/test-project", projectKind: "coding" };
    },
    compactDateTime(value: unknown) {
      return String(value ?? "");
    },
    renderSettingsSaveState() {},
    renderSystemMessage(message: string) {
      throw new Error(message);
    },
    applyPanelState() {},
    renderWorkflowScreen() {},
    openWorkflowScreen() {},
    renderAutomationsScreen() {},
    hydrateWorkflowScheduleDaySummaries() {},
    capabilitySettingsCaptureScrollState() {},
    capabilitySettingsRestoreScrollState() {},
    loadWorkflowTemplatesCatalog() {
      return Promise.resolve([]);
    },
    ensureAgentSettingsCatalogs() {
      return Promise.resolve();
    },
    hydrateAgentSettingsModelSelect() {
      return Promise.resolve();
    },
    shellRequest() {
      return Promise.resolve([]);
    }
  };
  vm.createContext(context);
  new vm.Script(
    SHELL_JS,
    { filename: "settings-render-regression.js" }
  ).runInContext(context);

  const api = context as typeof context & {
    openSettingsDetail(cardId: string): void;
  };
  for (const cardId of ["agents", "connectors", "secrets", "capabilities"]) {
    assert.doesNotThrow(() => api.openSettingsDetail(cardId), cardId);
    const html = writes.settingsCategoryGrid ?? "";
    assert.match(html, /settings-detail-panel/, cardId);
    assert.doesNotMatch(html, /^<section class='settings-detail-panel'><header[^]+<\/header><\/section>$/, cardId);
    if (cardId === "agents" || cardId === "connectors" || cardId === "capabilities") {
      assert.match(html, /settings-loading-panel/, cardId);
      await flushDashboardPromises();
    }
  }
  assert.match(writes.settingsCategoryGrid ?? "", /capability-settings/);

  const connectorAssetPaths = Array.from(new Set([...SHELL_CONNECTORS_SETTINGS_JS.matchAll(/\/assets\/connectors\/[^'"\\)]+/g)].map((match) => match[0])));
  assert.ok(connectorAssetPaths.length > 0);
  for (const assetPath of connectorAssetPaths) {
    assert.ok(fs.existsSync(path.join(process.cwd(), "static", assetPath.replace(/^\/assets\//, ""))), assetPath);
  }
});

test("OAuth connector scope dropdowns promote full-access grants", () => {
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /workflowOrderedSupportedScopesForConnector/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /workflowFullAccessScopeForConnector/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /workflowEffectiveSelectedScopes/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /workflowScopeInputState/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /github: "repo"/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /"google-calendar": "https:\/\/www\.googleapis\.com\/auth\/calendar"/);
  assert.match(SHELL_CONNECTORS_SETTINGS_JS, /stripe: "read_write"/);
  assert.match(SHELL_SETTINGS_CORE_JS, /syncConnectorScopeHierarchy/);
  assert.doesNotMatch(SHELL_SETTINGS_CORE_JS, /syncGmailConnectorScopeHierarchy/);
});

test("secret creation link switches from workflow screen into settings", () => {
  const calls: string[] = [];
  const context = {
    shellState: {
      view: "workflows",
      settingsCatalogs: {},
      settings: {}
    },
    openSettingsDetail(cardId: string) {
      calls.push(`open:${cardId}`);
      (context.shellState.settings as { activeCardId?: string }).activeCardId = cardId;
    },
    switchShellView(view: string, options?: { persist?: boolean }) {
      calls.push(`switch:${view}:${String(options && options.persist)}`);
      context.shellState.view = view;
    },
    renderSettingsDetail() {
      calls.push("render");
    },
    shellRequest() {
      return Promise.resolve([]);
    },
    escapeHtml(value: unknown) {
      return String(value ?? "");
    },
    escapeAttr(value: unknown) {
      return String(value ?? "");
    },
    titleCase(value: unknown) {
      return String(value ?? "");
    }
  };
  vm.createContext(context);
  new vm.Script(SHELL_SECRETS_SETTINGS_JS, { filename: "secrets-settings.js" }).runInContext(context);
  (context as typeof context & { openSecretEditorFromSettingsLink(button: { dataset: Record<string, string> }): void }).openSecretEditorFromSettingsLink({
    dataset: {
      secretKind: "webhook-secret",
      secretProvider: "generic",
      secretArea: "workflows",
      workflowName: "Priority Client Inbox Triage",
      secretContext: "Workflow webhook"
    }
  });

  assert.deepEqual(calls.slice(0, 2), ["open:secrets", "switch:settings:false"]);
  assert.equal(context.shellState.view, "settings");
  assert.deepEqual(JSON.parse(JSON.stringify((context.shellState.settings as { secrets: { editorDefaults: Record<string, string> } }).secrets.editorDefaults)), {
    kind: "webhook-secret",
    provider: "generic",
    area: "workflows",
    name: "Priority Client Inbox Triage Webhook Secret",
    envVar: "PRIORITY_CLIENT_INBOX_TRIAGE_WEBHOOK_SECRET",
    description: "Shared secret used to verify inbound webhook calls for the Priority Client Inbox Triage workflow."
  });
});

test("secret editor renders generated value control and smart defaults", () => {
  const context = {
    shellState: {
      settingsCatalogs: {},
      settings: {
        secrets: {
          editorDefaults: {
            kind: "webhook-secret",
            provider: "generic",
            area: "workflows",
            name: "Priority Client Inbox Triage Webhook Secret",
            envVar: "PRIORITY_CLIENT_INBOX_TRIAGE_WEBHOOK_SECRET",
            description: "Shared secret used to verify inbound webhook calls for the Priority Client Inbox Triage workflow."
          }
        }
      }
    },
    escapeHtml(value: unknown) {
      return String(value ?? "");
    },
    escapeAttr(value: unknown) {
      return String(value ?? "");
    },
    titleCase(value: unknown) {
      return String(value ?? "");
    }
  };
  vm.createContext(context);
  new vm.Script(SHELL_SECRETS_SETTINGS_JS, { filename: "secrets-settings.js" }).runInContext(context);
  const html = (context as typeof context & { secretEditorHtml(record: null): string }).secretEditorHtml(null);

  assert.match(html, /Priority Client Inbox Triage Webhook Secret/);
  assert.match(html, /PRIORITY_CLIENT_INBOX_TRIAGE_WEBHOOK_SECRET/);
  assert.match(html, /data-secret-generate-value/);
  assert.match(html, /secret-value-control/);
});

test("research markdown separates inline citations from claim text", () => {
  const context = {
    window: { location: { hostname: "127.0.0.1", port: "4317" } },
    document: {},
    localStorage: { getItem: () => null, setItem: () => undefined },
    shellState: {},
    setTimeout: () => 0,
    clearTimeout: () => undefined
  };
  vm.createContext(context);
  new vm.Script(SHELL_UTILITIES_JS + SHELL_RESEARCH_WORKSPACE_JS, { filename: "research-markdown.js" }).runInContext(context);
  const html = (context as typeof context & {
    renderResearchMarkdown(content: string, runId: string, citationArtifacts: Array<{ path: string; title: string }>): string;
  }).renderResearchMarkdown("This claim[source]", "run_1", [{ path: "research/evidence.md", title: "Source" }]);

  assert.match(html, /This claim <a href='artifact:research\/evidence\.md'>source<\/a>/);
  assert.doesNotMatch(html, /claim<a href/);
});

test("dashboard shells load local Font Awesome assets", () => {
  assert.match(SHELL_HTML, /\/assets\/vendor\/fontawesome\/css\/all\.min\.css/);
  assert.match(SHELL_CHAT_RENDERING_JS, /status === "started"[\s\S]*\? "fa-regular fa-clock"/);
  assert.doesNotMatch(SHELL_CHAT_RENDERING_JS, /status === "started"[\s\S]*\? "fa-solid fa-spinner"/);
  const scriptRevision = SHELL_HTML.match(/\/dashboard\/app\.js\?v=([a-z0-9-]+)"/)?.[1];
  const styleRevision = SHELL_HTML.match(/\/dashboard\/styles\.css\?v=([a-z0-9-]+)"/)?.[1];
  assert.ok(scriptRevision);
  assert.equal(styleRevision, scriptRevision);
  assert.match(SHELL_USER_DASHBOARD_JS, /\/dashboard\/calendar\/events/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardCalendarWindow/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardCalendarStartDate/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardCalendarViewMode/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-calendar-refresh/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function refreshUserDashboardCalendarComponent/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function refreshUserDashboardPlannerCalendarSource/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function reloadUserDashboardPlannerAndCalendarData/);
  assert.match(SHELL_USER_DASHBOARD_JS, /sources: \["google-calendar"\]/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-calendar-action-custom-field='date'/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-calendar-action-slot-select/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-calendar-action-note/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-calendar-cancel-event/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-calendar-cancel-event-confirm/);
  assert.match(SHELL_USER_DASHBOARD_JS, /action: "cancel-event"/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerCalendarCancelEventHtml/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function executePlannerDashboardCalendarCancelEvent/);
  assert.match(SHELL_USER_DASHBOARD_JS, /Draft proposal/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardPlannerArtifactHeaderActionsHtml/);
  assert.match(SHELL_USER_DASHBOARD_JS, /select, textarea/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-calendar-nav='today'/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-calendar-view/);
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /dashboardScreen\.addEventListener\("focusout", handleUserDashboardFocusOut\)/);
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /dashboardScreen\.addEventListener\("keydown", handleUserDashboardKeydown\)/);
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /dashboardScreen\.addEventListener\("pointerover", handleUserDashboardTooltipPointerOver\)/);
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /openProjectMenuPath: ""/);
  assert.match(SHELL_CHAT_CORE_JS, /function rememberOpenProjectMenu/);
  assert.match(SHELL_CHAT_CORE_JS, /data-project-menu-path/);
  assert.match(SHELL_UTILITIES_JS, /shellState\.openProjectMenuPath/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-schedule-filter-menu/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-planner-schedule-menu-field='scheduleType'/);
  assert.match(SHELL_USER_DASHBOARD_JS, /data-dashboard-menu-component-field='weekStart'/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardCalendarWeekStart/);
  assert.match(SHELL_USER_DASHBOARD_JS, /function userDashboardCalendarEventCardHtml/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-component-refresh/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-component-refresh\s*\{[^}]*inline-flex/s);
  assert.doesNotMatch(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-component-refresh small/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-controls/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-table/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-week-head/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-month-grid/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-navline/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.planner-schedule-event-title/);
  assert.match(SHELL_USER_DASHBOARD_CSS, /\.user-dashboard-calendar-event-card/);
  assert.doesNotMatch(SHELL_HTML, /aegis-nav-citations/);
  assert.match(SHELL_HTML, /rel="icon" href="\/assets\/favicon\.ico" sizes="any"/);
  assert.match(SHELL_HTML, /rel="icon" type="image\/svg\+xml" href="\/assets\/aegis-mark\.svg"/);
  assert.match(SHELL_HTML, /rel="icon" type="image\/png" sizes="32x32" href="\/assets\/favicon-32x32\.png"/);
  assert.match(SHELL_HTML, /rel="apple-touch-icon" sizes="180x180" href="\/assets\/apple-touch-icon\.png"/);
  assert.match(SHELL_HTML, /rel="manifest" href="\/assets\/site\.webmanifest"/);
  assert.match(SHELL_HTML, /<meta name="theme-color" content="#090a0c">/);
  assert.match(SHELL_HTML, /\/assets\/aegis-mark\.svg/);
  assert.match(SHELL_HTML, /<h1>AEGIS<\/h1>/);
  assert.match(SHELL_HTML, /id="server-chip" class="nav-server-chip"/);
  assert.match(SHELL_HTML, /id="server-uptime-chip" class="nav-uptime-chip"/);
  assert.match(SHELL_HTML, /server-chip-collapsed-label/);
  assert.match(SHELL_CSS, /--ink: #d7dee8;/);
  assert.match(SHELL_CSS, /--ink-strong: #f1f4f8;/);
  assert.match(SHELL_CSS, /--success: #3ddc97;/);
  assert.match(SHELL_CHAT_RUNS_CSS, /\.runtime-event\.completed \.runtime-event-header i\s*\{[^}]*color: var\(--success\)/s);
  assert.match(SHELL_CSS, /b,\s*strong\s*\{[^}]*color: var\(--ink-strong\)/s);
  assert.match(SHELL_CHAT_RUNS_CSS, /\.message\.agent \.message-body\s*\{[^}]*color: var\(--ink\)/s);
  assert.match(SHELL_CHAT_RUNS_CSS, /\.message\.agent \.message-body b,\s*\.message\.agent \.message-body strong,[^{]+\{[^}]*color: var\(--ink-strong\)/s);
  assert.match(SHELL_CHAT_RUNS_CSS, /\.research-summary-content,\s*\.research-chat-thread \.markdown-body\s*\{[^}]*line-height: 1\.58/s);
  assert.match(SHELL_CHAT_RUNS_CSS, /\.research-chat-thread \.markdown-body p \+ p,[^{]+\{[^}]*margin-top: 12px/s);
  assert.match(SHELL_CHAT_RUNS_CSS, /\.planning-interview-card\s*\{/);
  assert.match(SHELL_CHAT_RUNS_CSS, /\.planning-interview-options button:hover/s);
  assert.match(SHELL_COMPOSER_RESPONSIVE_CSS, /\.composer\.planning-mode > textarea/);
  assert.match(SHELL_JS, /function coordinatorPlanningInterviewHtml/);
  assert.match(SHELL_JS, /data-planning-interview-choice/);
  assert.match(SHELL_JS, /function submitPlanningInterviewChoice/);
  assert.match(SHELL_JS, /planningWriteIn/);
  assert.match(SHELL_JS, /function planningInterviewWriteInHtml/);
  assert.match(SHELL_JS, /function eventTargetElement/);
  assert.match(SHELL_CSS, /\.shell-nav\s*\{[^}]*gap: 14px;[^}]*padding: 14px;/s);
  assert.match(SHELL_CSS, /\.shell\.nav-collapsed \.shell-nav\s*\{[^}]*gap: 14px;[^}]*padding: 14px;/s);
  assert.match(SHELL_RESEARCH_WORKSPACE_JS, /function normalizeResearchCitationSpacing/);
  assert.match(SHELL_RESEARCH_WORKSPACE_JS, /normalizeResearchCitationSpacing\(markdown\)/);
  assert.match(SHELL_HTML, /class="brand-emblem"/);
  assert.match(SHELL_CSS, /\.brand-emblem\s*\{[^}]*background: var\(--accent\);[^}]*mask: url\("\/assets\/aegis-mark\.svg"\)/s);
  assert.match(SHELL_CSS, /\.brand-copy h1\s*\{[^}]*color: var\(--accent\)/s);
  assert.match(SHELL_CSS, /\.brand-status-row\s*\{/);
  assert.match(SHELL_CSS, /\.nav-server-chip\s*\{/);
  assert.doesNotMatch(SHELL_CSS, /\.nav-server-chip\.online\s*\{\s*color: var\(--accent\)/s);
  assert.match(SHELL_CSS, /\.shell\.nav-collapsed \.nav-server-chip\.online\s*\{/);
  assert.match(SHELL_CSS, /\.shell\.nav-collapsed \.nav-server-chip\.offline\s*\{/);
  assert.match(SHELL_CSS, /\.shell\.nav-collapsed \.nav-uptime-chip\s*\{[^}]*display: none/s);
  assert.match(SHELL_CSS, /\.shell\.nav-collapsed \.server-chip-collapsed-label\s*\{/);
  assert.match(SHELL_JS, /function setServerChip/);
  assert.match(SHELL_JS, /function setServerUptimeChip/);
  assert.match(SHELL_JS, /"up " \+ formatDuration\(Number\(server\.uptimeMs\)\)/);
  assert.match(SHELL_JS, /chip\.classList\.toggle\("online", !offline\)/);
  assert.match(SHELL_JS, /collapsedLabel\.textContent = offline \? "offline" : "online"/);
  assert.match(SHELL_JS, /server\.host \+ ":" \+ String\(server\.port\)/);
  assert.match(SHELL_HTML, /fa-regular fa-bell/);
  assert.doesNotMatch(SHELL_HTML, /fa-solid fa-chart-line/);
  assert.match(SHELL_HTML, /fa-solid fa-gear/);
  assert.doesNotMatch(SHELL_HTML, /shell-view-activity/);
  assert.match(SHELL_HTML, /shell-view-notifications/);
  assert.match(SHELL_HTML, /shell-view-workflows/);
  assert.match(SHELL_HTML, /shell-view-automations/);
  assert.match(SHELL_HTML, /data-shell-view="workflows"/);
  assert.match(SHELL_HTML, /data-shell-view="automations"/);
  assert.doesNotMatch(SHELL_HTML, /id="chat-nav-button"/);
  assert.match(SHELL_JS, /agentHarnessShellView/);
  assert.match(SHELL_JS, /view === "workflows"/);
  assert.match(SHELL_JS, /view === "automations"/);
  assert.match(SHELL_JS, /agentHarnessShellNavCollapsed/);
  assert.match(SHELL_JS, /function applyNavState/);
  assert.doesNotMatch(SHELL_HTML, /Full inspector/);
  assert.doesNotMatch(SHELL_HTML, /href="\/inspector"/);
  assert.doesNotMatch(SHELL_CSS, /chat-nav-button/);
  assert.match(SHELL_CSS, /\.shell\.nav-collapsed \.nav-button span/);
  assert.match(SHELL_CSS, /\.brand-copy/);
});

test("run workspace refresh includes the active session run id", async () => {
  const requested: string[] = [];
  const context = {
    shellState: {
      conversation: {
        session: { activeRunId: "run_active" },
        events: []
      },
      workspaceByRunId: {}
    },
    shellRequest: async (route: string) => {
      requested.push(route);
      return { run: { id: "run_active", status: "completed" } };
    },
    refreshPrimaryResultForRun: async () => {}
  };
  vm.runInNewContext(SHELL_CHAT_RENDERING_JS, context);
  await (context as typeof context & { refreshRunWorkspacesForConversation(): Promise<void> }).refreshRunWorkspacesForConversation();
  assert.deepEqual(requested, ["/runs/run_active/workspace"]);
});

test("sidebar project kind inference keeps mixed coding and research sessions standard by default", () => {
  const context = {
    shellState: {
      conversations: [
        {
          id: "coding",
          projectPath: "/tmp/harness",
          projectKind: "standard"
        },
        {
          id: "research",
          projectPath: "/tmp/harness",
          projectKind: "research-corpus"
        }
      ],
      projectKindsByPath: {
        "/tmp/harness": "research-corpus"
      }
    },
    isGeneralConversationSession: () => false
  };
  vm.runInNewContext(SHELL_CHAT_CORE_JS, context);
  const evaluated = context as typeof context & {
    projectKindForPath(path: string): string;
    conversationProjectKind(session: { projectPath: string; projectKind?: string }): string;
  };

  assert.equal(evaluated.projectKindForPath("/tmp/harness"), "standard");
  assert.equal(evaluated.conversationProjectKind({ projectPath: "/tmp/harness", projectKind: "standard" }), "standard");
  assert.equal(evaluated.conversationProjectKind({ projectPath: "/tmp/harness", projectKind: "research-corpus" }), "research-corpus");
});

test("remembering a standard project clears a stale stored research marker", () => {
  const stored: Record<string, string> = {};
  const context = {
    shellState: {
      projectPaths: [],
      projectKindsByPath: {
        "/tmp/harness": "research-corpus"
      },
      projectNamesByPath: {}
    },
    localStorage: {
      setItem: (key: string, value: string) => {
        stored[key] = value;
      }
    },
    uniqueStringList: (values: string[]) => Array.from(new Set(values))
  };
  vm.runInNewContext(SHELL_CHAT_CORE_JS, context);
  const evaluated = context as typeof context & {
    shellState: { projectKindsByPath: Record<string, string | undefined> };
    rememberProjectPath(path: string, name: string, kind: string): void;
  };

  evaluated.rememberProjectPath("/tmp/harness", "Harness", "standard");

  assert.equal(evaluated.shellState.projectKindsByPath["/tmp/harness"], undefined);
  assert.equal(stored.agentHarnessShellProjectKinds, "{}");
});

test("chat composer sends selected provider and model as worker override", () => {
  const elements: Record<string, { value: string }> = {
    "coordinator-provider-select": { value: "opencode-zen" },
    "coordinator-model-select": { value: "zen-coder" }
  };
  const context = {
    shellState: {
      coordinatorProfile: {
        provider: "codex",
        model: "gpt-5.4-mini"
      }
    },
    document: {
      getElementById: (id: string) => elements[id] ?? null,
      querySelector: () => null
    }
  };
  vm.runInNewContext(SHELL_CHAT_CORE_JS, context);
  const evaluated = context as typeof context & {
    coordinatorWorkerOverrideForRequest(): { provider: string; model?: string } | undefined;
  };

  assert.deepEqual(JSON.parse(JSON.stringify(evaluated.coordinatorWorkerOverrideForRequest())), {
    provider: "opencode-zen",
    model: "zen-coder"
  });

  elements["coordinator-model-select"].value = "";
  assert.deepEqual(JSON.parse(JSON.stringify(evaluated.coordinatorWorkerOverrideForRequest())), {
    provider: "opencode-zen"
  });

  elements["coordinator-provider-select"].value = "codex";
  elements["coordinator-model-select"].value = "";
  assert.equal(evaluated.coordinatorWorkerOverrideForRequest(), undefined);

  elements["coordinator-model-select"].value = "gpt-5.4-mini";
  assert.equal(evaluated.coordinatorWorkerOverrideForRequest(), undefined);

  elements["coordinator-model-select"].value = "gpt-5.4";
  assert.deepEqual(JSON.parse(JSON.stringify(evaluated.coordinatorWorkerOverrideForRequest())), {
    provider: "codex",
    model: "gpt-5.4"
  });
});

test("sidebar does not show a linked run ring when active run status is unresolved", () => {
  const context = {
    shellState: {
      commandCenter: {},
      controlPlaneStatus: {},
      workspaceByRunId: {},
      seenTerminalRunIds: []
    },
    escapeAttr: (value: unknown) => String(value ?? ""),
    isTerminalRunStatus: (status: string) => status === "completed" || status === "failed" || status === "canceled",
    localStorage: {
      setItem: () => {}
    }
  };
  vm.runInNewContext(SHELL_CHAT_CORE_JS, context);
  const evaluated = context as typeof context & {
    sessionRunStatusIconHtml(session: { id: string; activeRunId: string }): string;
  };

  assert.equal(evaluated.sessionRunStatusIconHtml({ id: "conv", activeRunId: "run_missing" }), "");
});

test("research workspace does not render processing for an unresolved run status", () => {
  const context = {
    shellState: {
      primaryResultByRunId: {},
      researchWorkspace: {}
    },
    conversationProjectKind: () => "research-corpus",
    escapeHtml: (value: unknown) => String(value ?? ""),
    escapeAttr: (value: unknown) => String(value ?? ""),
    titleCase: (value: unknown) => String(value ?? ""),
    researchDisplayMessages: () => [],
    researchConversationMessagesHtml: () => "",
    isTerminalRunStatus: (status: string) => status === "completed" || status === "failed" || status === "canceled",
    researchCompletedSummaryHtml: () => "<completed></completed>"
  };
  vm.runInNewContext(
    `${SHELL_RESEARCH_WORKSPACE_JS}
researchConversationMessagesHtml = function() { return ""; };
researchCompletedSummaryHtml = function() { return "<completed></completed>"; };`,
    context
  );
  const html = (context as typeof context & {
    researchCenterPanelHtml(
      session: Record<string, unknown>,
      messages: unknown[],
      approvalItems: unknown[],
      runId: string,
      workspace: unknown,
      run: unknown,
      artifacts: unknown[],
      evidence: unknown[],
      outputs: unknown[],
      checks: unknown[]
    ): string;
  }).researchCenterPanelHtml({ title: "Stored research" }, [], [], "run_missing", null, null, [], [], [], []);
  assert.doesNotMatch(html, /Processing the project material/);
  assert.match(html, /<completed><\/completed>/);
});

test("shell refresh renders conversation before slower support read models settle", () => {
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /const bootStatusRefresh = refreshControlPlaneStatus\(\);/);
  assert.doesNotMatch(SHELL_STATE_BOOTSTRAP_JS, /await refreshControlPlaneStatus\(\);/);
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /await refreshShellState\(\);\s*void bootStatusRefresh\.then/);
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /supportRefresh = refreshShellSupportStateOnce\(\);/);
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /await refreshRunWorkspacesForConversation\(\);/);
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /renderChat\(\);/);
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /void supportRefresh\.then\(function\(\) \{/);
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /Promise\.allSettled\(\[/);
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /if \(shellState\.supportRefreshInFlight\) \{\s*return shellState\.supportRefreshInFlight;\s*\}/);
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /shellState\.supportRefreshInFlight = refreshShellSupportState\(\)\.finally\(function\(\) \{/);
  assert.doesNotMatch(SHELL_STATE_BOOTSTRAP_JS, /await Promise\.all\(\[\s*refreshControlPlaneStatus\(\),\s*refreshCommandCenterSnapshot\(\),\s*refreshApprovalQueue\(\),\s*refreshNotificationInbox\(\)\s*\]\);/);
});

test("shell refresh falls back to an active conversation before clearing selection", () => {
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /if \(!selectedConversationExists && activeConversations\.length > 0\) \{/);
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /\} else if \(shellState\.conversationId && !selectedConversationExists\) \{/);
  assert.doesNotMatch(SHELL_STATE_BOOTSTRAP_JS, /if \(\(!shellState\.conversationId \|\| !selectedConversationExists\) && activeConversations\.length > 0\) \{/);
});

test("session selection paints cached details before async refresh when available", () => {
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /conversationCacheById: \{\},\s*conversationCacheOrder: \[\],/);
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /function cachedConversationDetails\(conversationId\) \{/);
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /function rememberConversationDetails\(conversation\) \{/);
  assert.match(SHELL_CHAT_CORE_JS, /const cachedConversation = typeof cachedConversationDetails === "function" \? cachedConversationDetails\(id\) : null;/);
  assert.match(SHELL_CHAT_CORE_JS, /shellState\.conversation = cachedConversation && cachedConversation\.details \? cachedConversation\.details : null;\s*shellState\.chat\.lastRenderedMessageKey = "";\s*renderSessionList\(\);\s*renderChat\(\);\s*await refreshShellState\(\);/);
});

test("session selection reapplies inspector availability after refresh", () => {
  assert.match(SHELL_CHAT_CORE_JS, /await refreshShellState\(\);\s*if \(shellState\.conversationId !== id\) \{\s*return;\s*\}/);
  assert.match(SHELL_CHAT_CORE_JS, /if \(selected && selected\.activeRunId\) \{\s*markKnownTerminalRunStatusSeen\(selected\.activeRunId\);\s*\}\s*if \(typeof applyPanelState === "function"\) \{\s*applyPanelState\(\);\s*\}/);
});

test("shell refresh ignores stale conversation loads after rapid session switching", () => {
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /const targetConversationId = shellState\.conversationId \|\| "";/);
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /const nextCachedConversation = rememberConversationDetails\(conversation\);/);
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /cachedConversation\.signature !== nextCachedConversation\.signature/);
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /function shellRefreshConversationBecameStale\(targetConversationId\) \{/);
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /shellState\.refreshQueued = true;\s*return true;/);
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /await refreshRunWorkspacesForConversation\(\);\s*if \(shellRefreshConversationBecameStale\(targetConversationId\)\) \{\s*return;\s*\}/);
  assert.match(SHELL_CHAT_CORE_JS, /await refreshShellState\(\);\s*if \(shellState\.conversationId !== id\) \{\s*return;\s*\}/);
});

test("artifact panel caches run artifact content and invalidates by affected run", () => {
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /artifactContentCacheByKey: \{\},\s*artifactContentCacheOrder: \[\],/);
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /if \(runId && typeof invalidateArtifactContentCacheForRun === "function"\) \{\s*invalidateArtifactContentCacheForRun\(runId\);\s*\}/);
  assert.match(SHELL_ARTIFACT_PANEL_JS, /const cachedArtifact = cachedRunArtifactContent\(runId, artifactPath\);/);
  assert.match(SHELL_ARTIFACT_PANEL_JS, /function cachedRunArtifactContent\(runId, artifactPath\) \{/);
  assert.match(SHELL_ARTIFACT_PANEL_JS, /function rememberRunArtifactContent\(runId, artifactPath, metadata, content\) \{/);
  assert.match(SHELL_ARTIFACT_PANEL_JS, /function invalidateArtifactContentCacheForRun\(runId\) \{/);
  assert.match(SHELL_ARTIFACT_PANEL_JS, /const contentChanged = !cachedArtifact \|\|/);
});

test("research source processing stays bound to the selected research conversation", () => {
  assert.match(SHELL_RESEARCH_WORKSPACE_JS, /async function ensureActiveResearchConversation\(seed\) \{/);
  assert.match(SHELL_RESEARCH_WORKSPACE_JS, /throw new Error\("Select a research project before updating sources\."\);/);
  assert.match(SHELL_RESEARCH_WORKSPACE_JS, /function researchConversationBecameStale\(targetConversationId\) \{/);
  assert.match(SHELL_RESEARCH_WORKSPACE_JS, /const conversationId = await ensureActiveResearchConversation\(userResearchRequest \|\| "Research sources"\);/);
  assert.match(SHELL_RESEARCH_WORKSPACE_JS, /if \(researchConversationBecameStale\(conversationId\)\) \{\s*return;\s*\}\s*const result = await shellRequest\("\/coordinator\/conversations\/" \+ encodeURIComponent\(conversationId\) \+ "\/messages"/);
  assert.match(SHELL_RESEARCH_WORKSPACE_JS, /await persistResearchSourcesPatch\(sourcesToProcess, \{[\s\S]*processedAt: ""[\s\S]*\}, conversationId\);/);
  assert.doesNotMatch(SHELL_RESEARCH_WORKSPACE_JS, /ensureShellConversation\(userResearchRequest \|\| "Research sources"\)/);
});

test("new project session creation detaches composer from prior conversation while pending", () => {
  assert.match(SHELL_STATE_BOOTSTRAP_JS, /activeSessionCreateKey: "",\s*sessionCreateInFlightByKey: \{\},/);
  assert.match(SHELL_CHAT_CORE_JS, /beginPendingSessionCreate\(sessionKey, payload\);\s*const createPromise = createNewSessionForPayload\(payload\);/);
  assert.match(SHELL_CHAT_CORE_JS, /shellState\.conversationId = "";\s*shellState\.conversation = \{/);
  assert.match(SHELL_CHAT_CORE_JS, /localStorage\.removeItem\("agentHarnessShellConversationId"\);\s*switchShellView\("chat"\);\s*renderSessionList\(\);\s*renderChat\(\);/);
});

test("message submit waits for pending session creation before creating or using a conversation", () => {
  assert.match(SHELL_CHAT_CORE_JS, /SHELL_CONVERSATION_CREATE_TIMEOUT_MS = 10000/);
  assert.match(SHELL_CHAT_CORE_JS, /function shellRequestWithTimeout\(path, options, timeoutMs, label\) \{/);
  assert.match(SHELL_CHAT_CORE_JS, /function createConversationSessionRequest\(payload\) \{/);
  assert.match(SHELL_CHAT_CORE_JS, /const pendingConversationId = await waitForActiveSessionCreate\(\);\s*if \(pendingConversationId\) \{\s*return pendingConversationId;\s*\}/);
  assert.match(SHELL_CHAT_CORE_JS, /async function waitForActiveSessionCreate\(\) \{/);
  assert.match(SHELL_CHAT_CORE_JS, /const pending = key \? map\[key\] : null;/);
  assert.match(SHELL_CHAT_CORE_JS, /await pending;[\s\S]*catch \{[\s\S]*return "";[\s\S]*return shellState\.conversationId \|\| "";/);
});

test("message and creation responses immediately refresh conversation session titles", () => {
  assert.match(SHELL_CHAT_CORE_JS, /shellState\.conversation = result\.conversation;\s*if \(typeof rememberConversationDetails === "function"\) \{\s*rememberConversationDetails\(result\.conversation\);\s*\}\s*upsertConversationSession\(result\.conversation && result\.conversation\.session\);/);
  assert.match(SHELL_CHAT_CORE_JS, /shellState\.conversation = created;\s*if \(typeof rememberConversationDetails === "function"\) \{\s*rememberConversationDetails\(created\);\s*\}\s*upsertConversationSession\(created\.session\);/);
  assert.match(SHELL_CHAT_CORE_JS, /function upsertConversationSession\(session\) \{/);
  assert.match(SHELL_CHAT_CORE_JS, /shellState\.conversations = \[session\]\.concat\(shellState\.conversations \|\| \[\]\);/);
});

test("settings navigation clears first-class workflow and automation view state", () => {
  const calls: string[] = [];
  const storage = new Map<string, string>();
  const context = {
    window: {
      location: { hostname: "127.0.0.1", port: "4317" },
      clearTimeout() {},
      setTimeout() {
        return 0;
      }
    },
    document: {
      addEventListener() {},
      querySelectorAll() {
        return [] as unknown[];
      }
    },
    localStorage: {
      getItem(key: string) {
        return storage.get(key) ?? null;
      },
      setItem(key: string, value: string) {
        storage.set(key, value);
      }
    },
    loadStoredProjectNames() {
      return {};
    },
    loadStoredProjectKinds() {
      return {};
    },
    loadStoredStringList() {
      return [];
    },
    loadStoredSettingsPreferences() {
      return {};
    },
    applyPanelState() {
      calls.push("panel");
    },
    renderSettingsCategories() {
      calls.push("settings");
    },
    openWorkflowScreen() {
      calls.push("workflow");
    },
    openAutomationsScreen() {
      calls.push("automations");
    },
    renderNotificationsView() {}
  };
  vm.createContext(context);
  new vm.Script(
    SHELL_STATE_BOOTSTRAP_JS + "\nglobalThis.__stateTest = { shellState, switchShellView };",
    { filename: "state-bootstrap.js" }
  ).runInContext(context);
  const testApi = (context as typeof context & {
    __stateTest: {
      shellState: { settings: { activeCardId: string; draft: unknown; savedSnapshot: string; workflowBuilder: { activeToolbarPanel?: string; settingsPanelOpen?: boolean; actionPickerOpen?: boolean; testDetailsOpen?: boolean; parkedWorkflowDraft?: unknown; parkedWorkflowSavedSnapshot?: string } } };
      switchShellView(view: string): void;
    };
  }).__stateTest;

  testApi.shellState.settings.activeCardId = "workflows";
  testApi.shellState.settings.draft = { name: "stale workflow draft", nodes: [{ id: "node-1" }] };
  testApi.shellState.settings.savedSnapshot = "stale";
  testApi.shellState.settings.workflowBuilder.activeToolbarPanel = "helper";
  testApi.shellState.settings.workflowBuilder.settingsPanelOpen = true;
  testApi.shellState.settings.workflowBuilder.actionPickerOpen = true;
  testApi.shellState.settings.workflowBuilder.testDetailsOpen = true;
  testApi.switchShellView("settings");

  assert.equal(testApi.shellState.settings.activeCardId, "");
  assert.equal(testApi.shellState.settings.draft, null);
  assert.equal(testApi.shellState.settings.savedSnapshot, "");
  assert.equal(
    JSON.stringify(testApi.shellState.settings.workflowBuilder.parkedWorkflowDraft),
    JSON.stringify({ name: "stale workflow draft", nodes: [{ id: "node-1" }] })
  );
  assert.equal(testApi.shellState.settings.workflowBuilder.parkedWorkflowSavedSnapshot, "stale");
  assert.equal(testApi.shellState.settings.workflowBuilder.activeToolbarPanel, "");
  assert.equal(testApi.shellState.settings.workflowBuilder.settingsPanelOpen, false);
  assert.equal(testApi.shellState.settings.workflowBuilder.actionPickerOpen, false);
  assert.equal(testApi.shellState.settings.workflowBuilder.testDetailsOpen, false);
  assert.deepEqual(calls, ["panel", "settings"]);

  calls.length = 0;
  testApi.shellState.settings.activeCardId = "automations";
  testApi.shellState.settings.draft = { name: "stale automation draft" };
  testApi.shellState.settings.savedSnapshot = "stale";
  testApi.switchShellView("settings");

  assert.equal(testApi.shellState.settings.activeCardId, "");
  assert.equal(testApi.shellState.settings.draft, null);
  assert.equal(testApi.shellState.settings.savedSnapshot, "");
  assert.deepEqual(calls, ["panel", "settings"]);

  calls.length = 0;
  testApi.shellState.settings.activeCardId = "connectors";
  testApi.shellState.settings.draft = { connector: true };
  testApi.shellState.settings.savedSnapshot = "connectors";
  testApi.switchShellView("settings");

  assert.equal(testApi.shellState.settings.activeCardId, "connectors");
  assert.deepEqual(calls, ["panel", "settings"]);
});

test("project nav active state is scoped to the chat view", () => {
  assert.match(SHELL_CHAT_CORE_JS, /const activeProject = shellState\.view === "chat" && project\.path === shellState\.activeProjectPath \? " active" : "";/);
  assert.match(SHELL_CHAT_CORE_JS, /const active = shellState\.view === "chat" && session\.id === shellState\.conversationId \? " active" : "";/);
});
