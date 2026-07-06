export const SHELL_USER_DASHBOARD_OVERVIEW_JS = `
function userDashboardSummaryHtml() {
  const model = typeof systemActivityModel === "function" ? systemActivityModel() : { totals: {} };
  const totals = model.totals || {};
  const cards = [
    { label: "Workflow runs", value: totals.workflowRuns || 0, icon: "fa-solid fa-diagram-project" },
    { label: "Outputs", value: totals.outputs || 0, icon: "fa-solid fa-file-lines" },
    { label: "Active runs", value: totals.activeRuns || 0, icon: "fa-solid fa-circle-play" },
    { label: "Failures", value: Number(totals.failed || 0) + Number((model.failures || []).length), icon: "fa-solid fa-triangle-exclamation" }
  ];
  return "<div class='user-dashboard-stat-grid'>" + cards.map(function(card) {
    return "<article><span><i class='" + escapeAttr(card.icon) + "' aria-hidden='true'></i></span><b>" + escapeHtml(String(card.value)) + "</b><small>" + escapeHtml(card.label) + "</small></article>";
  }).join("") + "</div>";
}

function userDashboardServiceHealthHtml() {
  const health = typeof activityHealthSummary === "function" ? activityHealthSummary() : {};
  const queue = health.queue || {};
  const queueKeys = Object.keys(queue).sort();
  const failures = Array.isArray(health.failures) ? health.failures.slice(0, 3) : [];
  const queuedTotal = queueKeys.reduce(function(total, key) {
    return total + Number(queue[key] || 0);
  }, 0);
  const cards = [
    { label: health.generatedAt ? "Checked " + compactDateTime(health.generatedAt) : "Worker status", value: health.worker || "worker unknown", icon: "fa-solid fa-gears" },
    { label: "Pending approvals", value: String(health.pendingApprovals || 0), icon: "fa-regular fa-circle-check" },
    { label: "Run statuses", value: String(queuedTotal), icon: "fa-solid fa-list-check" },
    { label: "Recent failures", value: String(failures.length), icon: "fa-solid fa-triangle-exclamation" }
  ];
  const queueRows = queueKeys.map(function(key) {
    return "<article><span><i class='fa-solid fa-code-branch' aria-hidden='true'></i></span><div><b>" + escapeHtml(titleCase(key)) + "</b><small>" + escapeHtml(String(queue[key] || 0) + " run" + (Number(queue[key] || 0) === 1 ? "" : "s")) + "</small></div></article>";
  }).join("");
  const failureRows = failures.map(function(failure) {
    return "<article><span><i class='fa-solid fa-triangle-exclamation' aria-hidden='true'></i></span><div><b>" + escapeHtml(failure.displayName || failure.runId || "Run failure") + "</b><small>" + escapeHtml(compactDateTime(failure.timestamp || "")) + "</small><p>" + escapeHtml(failure.reason || "No failure detail recorded.") + "</p></div>" +
      (failure.runId ? "<button class='quiet-button' type='button' data-open-inspector-run-id='" + escapeAttr(failure.runId) + "'>Open</button>" : "") + "</article>";
  }).join("");
  return "<div class='user-dashboard-activity-stack'>" +
    "<div class='user-dashboard-stat-grid'>" + cards.map(function(card) {
      return "<article><span><i class='" + escapeAttr(card.icon) + "' aria-hidden='true'></i></span><b>" + escapeHtml(String(card.value)) + "</b><small>" + escapeHtml(card.label) + "</small></article>";
    }).join("") + "</div>" +
    "<div class='user-dashboard-meta-line'>" + escapeHtml([health.endpoint || "", health.uptime || "", health.dataDir || ""].filter(Boolean).join(" · ")) + "</div>" +
    (queueRows || failureRows ? "<div class='user-dashboard-row-list'>" + queueRows + failureRows + "</div>" : userDashboardEmptyHtml("No run queue data yet.")) +
  "</div>";
}

function userDashboardWorkflowRunsHtml() {
  const model = typeof systemActivityModel === "function" ? systemActivityModel() : { workflows: [] };
  const workflows = (model.workflows || []).slice(0, 5);
  if (!workflows.length) {
    return userDashboardEmptyHtml("No workflow runs recorded today.");
  }
  return "<div class='user-dashboard-row-list'>" + workflows.map(function(item) {
    return "<article><span><i class='fa-solid fa-diagram-project' aria-hidden='true'></i></span><div><b>" + escapeHtml(item.name || "Workflow") + "</b><small>" + escapeHtml(String(item.runsToday || 0) + " runs today · " + String(item.processedToday || 0) + " processed") + "</small></div><button class='quiet-button' type='button' data-dashboard-open-workflow='" + escapeAttr(item.id || "") + "'>Open</button></article>";
  }).join("") + "</div>";
}

function userDashboardActiveRunsHtml() {
  const runs = typeof activityActiveRuns === "function" ? activityActiveRuns() : [];
  if (!runs.length) {
    return userDashboardEmptyHtml("No active runs right now.");
  }
  return "<div class='user-dashboard-row-list'>" + runs.map(function(run) {
    const status = run.activityStatusLabel || run.status || "running";
    const icon = run.activityIcon || "fa-solid fa-circle-nodes";
    const detail = run.activityStatusDetail || "";
    return "<article><span><i class='" + escapeAttr(icon) + "' aria-hidden='true'></i></span><div><b>" + escapeHtml(run.displayName || run.goal || run.id || "Run") + "</b><small>" + escapeHtml(status + (run.updatedAt ? " · " + compactDateTime(run.updatedAt) : "")) + "</small>" + (detail ? "<p>" + escapeHtml(detail) + "</p>" : "") + "</div><button class='quiet-button' type='button' data-open-inspector-run-id='" + escapeAttr(run.id || "") + "'>Open</button></article>";
  }).join("") + "</div>";
}

function userDashboardOutputsIssuesHtml() {
  const model = typeof systemActivityModel === "function" ? systemActivityModel() : { outputs: [], failures: [] };
  const outputs = Array.isArray(model.outputs) ? model.outputs.slice(0, 5) : [];
  const failures = Array.isArray(model.failures) ? model.failures.slice(0, 5) : [];
  const rows = outputs.concat(failures).slice(0, 8);
  if (!rows.length) {
    return userDashboardEmptyHtml("No outputs or issues recorded today.");
  }
  return "<div class='user-dashboard-activity-stack'>" +
    "<div class='user-dashboard-row-list'>" + rows.map(userDashboardOutputIssueRowHtml).join("") + "</div>" +
    "<button class='settings-secondary-button' type='button' data-dashboard-open-notifications><i class='fa-regular fa-bell' aria-hidden='true'></i> Inbox</button>" +
  "</div>";
}

function userDashboardOutputIssueRowHtml(item) {
  const runtimeStatus = typeof runtimeStatusFromNotificationItem === "function" ? runtimeStatusFromNotificationItem(item) : null;
  const icon = runtimeStatus ? runtimeStatusIcon(runtimeStatus, { status: item.status || item.severity || "" }) : typeof notificationIcon === "function" ? notificationIcon(item) : item.category === "artifact" ? "fa-solid fa-file-lines" : "fa-solid fa-triangle-exclamation";
  const title = runtimeStatus && runtimeStatus.label ? runtimeStatus.label : item.title || "Activity";
  const detail = runtimeStatus && runtimeStatus.detail ? runtimeStatus.detail : item.detail || "";
  const runId = runtimeStatus && runtimeStatus.runId ? runtimeStatus.runId : item.runId || "";
  const inspectButton = item.category === "artifact" && runId && item.relatedId
    ? "<button class='quiet-button primary' type='button' data-artifact-run-id='" + escapeAttr(runId) + "' data-artifact-path='" + escapeAttr(item.relatedId) + "'>Inspect</button>"
    : runId ? "<button class='quiet-button' type='button' data-open-inspector-run-id='" + escapeAttr(runId) + "'>Open</button>" : "";
  return "<article><span><i class='" + escapeAttr(icon) + "' aria-hidden='true'></i></span><div><b>" + escapeHtml(title) + "</b><small>" + escapeHtml([runtimeStatus && runtimeStatus.phase ? titleCase(runtimeStatus.phase) : item.category || "", compactDateTime(item.createdAt || "")].filter(Boolean).join(" · ")) + "</small><p>" + escapeHtml(detail) + "</p></div>" + inspectButton + "</article>";
}

function userDashboardAutomationsHtml() {
  const records = shellState.settings && shellState.settings.automations && Array.isArray(shellState.settings.automations.records)
    ? shellState.settings.automations.records
    : [];
  if (!records.length) {
    return userDashboardEmptyHtml("No automations loaded yet.");
  }
  return "<div class='user-dashboard-row-list'>" + records.slice(0, 6).map(function(record) {
    return "<article><span><i class='fa-solid fa-clock-rotate-left' aria-hidden='true'></i></span><div><b>" + escapeHtml(record.name || "Automation") + "</b><small>" + escapeHtml([record.status || "", record.kind || ""].filter(Boolean).join(" · ")) + "</small></div></article>";
  }).join("") + "</div>";
}

function userDashboardNotificationsHtml() {
  const notifications = shellState.notificationInbox && Array.isArray(shellState.notificationInbox.notifications)
    ? shellState.notificationInbox.notifications
    : [];
  const rows = notifications.filter(function(item) {
    return item.status !== "dismissed" && item.status !== "archived" && item.status !== "deleted";
  }).slice(0, 6);
  if (!rows.length) {
    return userDashboardEmptyHtml("No current notifications.");
  }
  return "<div class='user-dashboard-row-list'>" + rows.map(function(item) {
    return "<article><span><i class='fa-regular fa-bell' aria-hidden='true'></i></span><div><b>" + escapeHtml(item.title || "Notification") + "</b><small>" + escapeHtml([item.category || "", compactDateTime(item.createdAt || "")].filter(Boolean).join(" · ")) + "</small></div></article>";
  }).join("") + "</div>";
}

function userDashboardSessionsHtml() {
  const sessions = typeof activityRecentSessions === "function" ? activityRecentSessions() : [];
  if (!sessions.length) {
    return userDashboardEmptyHtml("No recent sessions.");
  }
  return "<div class='user-dashboard-row-list'>" + sessions.map(function(session) {
    return "<article><span><i class='fa-regular fa-message' aria-hidden='true'></i></span><div><b>" + escapeHtml(session.title || "Untitled session") + "</b><small>" + escapeHtml(compactDateTime(session.updatedAt || session.createdAt || "")) + "</small></div><button class='quiet-button' type='button' data-dashboard-open-session='" + escapeAttr(session.id || "") + "'>Open</button></article>";
  }).join("") + "</div>";
}

function userDashboardEmailHtml(component, meta) {
  const accounts = userDashboardConnectorAccounts("gmail");
  const selectedAccounts = userDashboardSelectedAccounts(component, "gmail");
  const store = userDashboardPlannerStore();
  const artifacts = Array.isArray(store.emailArtifacts) ? store.emailArtifacts : [];
  const statuses = (Array.isArray(store.statuses) ? store.statuses : []).filter(function(status) {
    return status.source === "gmail";
  });
  const pending = statuses.reduce(function(total, status) {
    return total + (Number.isFinite(Number(status.pendingCount)) ? Number(status.pendingCount) : 0);
  }, 0);
  const accountLabel = selectedAccounts.length
    ? selectedAccounts.map(function(account) { return userDashboardAccountLabel(account, "Gmail"); }).join(", ")
    : accounts.length ? "Auto-select connected Gmail" : "Connect Gmail";
  if (!accounts.length) {
    return "<div class='user-dashboard-feature-shell'>" +
      "<span><i class='" + escapeAttr(meta.icon) + "' aria-hidden='true'></i></span>" +
      "<b>" + escapeHtml(meta.label) + "</b>" +
      "<p>Connect Gmail to feed Planner source triage, task extraction, and grounded email search.</p>" +
      "<button class='settings-secondary-button' type='button' data-dashboard-open-connectors>Connectors</button>" +
    "</div>";
  }
  return "<div class='user-dashboard-planner-shell user-dashboard-email-shell'>" +
    userDashboardPlannerToolbarHtml(artifacts.length + " recent emails", pending ? String(pending) + " pending" : accountLabel) +
    userDashboardPlannerStatusHtml(store) +
    (artifacts.length ? "<div class='user-dashboard-row-list planner-email-list'>" + artifacts.map(userDashboardEmailArtifactRowHtml).join("") + "</div>" : userDashboardEmptyHtml(store.pending ? "Loading Gmail planner items." : "No Gmail planner artifacts yet.")) +
  "</div>";
}

function userDashboardEmailArtifactRowHtml(artifact) {
  const assessment = artifact.assessment || {};
  const meta = [
    artifact.sender ? "From " + artifact.sender : "",
    compactDateTime(artifact.receivedAt || artifact.updatedAt || ""),
    assessment.itemType ? titleCase(String(assessment.itemType)) : "",
    plannerPriorityLabel(assessment.priority || artifact.priority)
  ].filter(Boolean).join(" · ");
  return "<article>" +
    "<span><i class='fa-regular fa-envelope' aria-hidden='true'></i></span>" +
    "<div><b>" + escapeHtml(artifact.title || "Gmail item") + "</b><small>" + escapeHtml(meta || "Gmail") + "</small></div>" +
    "<button class='panel-icon' type='button' data-dashboard-planner-open-artifact='" + escapeAttr(artifact.id || "") + "' aria-label='Open email artifact' title='Open artifact'><i class='fa-solid fa-link' aria-hidden='true'></i></button>" +
  "</article>";
}

function userDashboardPlannerSourcesHtml() {
  const store = userDashboardPlannerStore();
  const statuses = userDashboardVisiblePlannerSourceStatuses(Array.isArray(store.statuses) ? store.statuses : []);
  const groups = userDashboardPlannerSourceGroups(statuses);
  const connected = statuses.filter(function(status) { return status.connected; }).length;
  const attention = statuses.filter(function(status) { return !status.connected; }).length;
  const pending = statuses.reduce(function(total, status) {
    return total + (Number.isFinite(Number(status.pendingCount)) ? Number(status.pendingCount) : 0);
  }, 0);
  const secondary = [attention ? String(attention) + " need attention" : "", pending + " pending"].filter(Boolean).join(" · ");
  return "<div class='user-dashboard-planner-shell'>" +
    userDashboardPlannerToolbarHtml(connected + " live sources", secondary) +
    userDashboardPlannerStatusHtml(store) +
    (groups.length ? "<div class='user-dashboard-row-list planner-source-list'>" + groups.map(userDashboardPlannerSourceGroupHtml).join("") + "</div>" : userDashboardEmptyHtml(store.pending ? "Loading planner sources." : "No connected planner sources.")) +
  "</div>";
}

function userDashboardPlannerToolbarHtml(primary, secondary) {
  return "<header class='user-dashboard-planner-toolbar'>" +
    "<div><b>" + escapeHtml(primary || "Planner") + "</b><small>" + escapeHtml(secondary || "") + "</small></div>" +
  "</header>";
}

function userDashboardPlannerTasksSummary() {
  const store = userDashboardPlannerStore();
  const tasks = Array.isArray(store.tasks) ? store.tasks : [];
  const filters = store.taskFilters || {};
  const stateLabel = filters.state ? titleCase(filters.state) : "Open";
  return [tasks.length + " " + stateLabel.toLowerCase() + " tasks", userDashboardPlannerPrioritySummary(tasks)];
}

function userDashboardPlannerConflictsSummary() {
  const conflicts = userDashboardFuturePlannerConflicts();
  const open = conflicts.filter(function(conflict) { return conflict.status !== "suppressed"; });
  const accepted = conflicts.filter(function(conflict) { return conflict.status === "suppressed"; });
  const hard = open.filter(function(conflict) { return conflict.severity === "hard"; }).length;
  const critical = open.filter(function(conflict) { return conflict.impact === "critical"; }).length;
  const high = open.filter(function(conflict) { return conflict.impact === "high"; }).length;
  const allowed = open.filter(function(conflict) { return conflict.severity === "allowed"; }).length;
  return [
    critical ? String(critical) + " critical" : high ? String(high) + " high impact" : String(hard) + " needs review",
    allowed ? String(allowed) + " allowed overlaps" : accepted.length ? String(accepted.length) + " accepted" : "Calendar clear"
  ];
}

function userDashboardFuturePlannerConflicts() {
  const store = userDashboardPlannerStore();
  const now = Date.now();
  return (Array.isArray(store.conflicts) ? store.conflicts : []).filter(function(conflict) {
    const endMs = userDashboardPlannerConflictTimeMs(conflict && (conflict.endsAt || conflict.startsAt));
    return Number.isFinite(endMs) && endMs >= now;
  });
}

function userDashboardPlannerChatSummary() {
  const store = userDashboardPlannerStore();
  const messages = Array.isArray(store.chatMessages) ? store.chatMessages : [];
  const lastAssistant = messages.slice().reverse().find(function(message) {
    return message.role === "assistant";
  }) || null;
  const citationCount = lastAssistant && Array.isArray(lastAssistant.citations) ? lastAssistant.citations.length : 0;
  return [messages.length ? String(messages.length) + " turns" : "Grounded answers", citationCount ? String(citationCount) + " citations" : ""].filter(Boolean);
}

function userDashboardPlannerStatusHtml(store) {
  if (store.error) {
    return "<div class='user-dashboard-calendar-status warning'><i class='fa-solid fa-triangle-exclamation' aria-hidden='true'></i><span>" + escapeHtml(store.error) + "</span></div>";
  }
  if (store.pending && !store.loadedAt) {
    return "<div class='user-dashboard-calendar-status'><i class='fa-solid fa-rotate' aria-hidden='true'></i><span>Loading planner data...</span></div>";
  }
  return "";
}

function userDashboardVisiblePlannerSourceStatuses(statuses) {
  const connectedEmails = {};
  (Array.isArray(statuses) ? statuses : []).forEach(function(status) {
    if (status && status.connected) {
      const key = userDashboardPlannerStatusEmailKey(status);
      if (key) {
        connectedEmails[key] = true;
      }
    }
  });
  return (Array.isArray(statuses) ? statuses : []).filter(function(status) {
    if (!status || status.connected) {
      return Boolean(status);
    }
    const key = userDashboardPlannerStatusEmailKey(status);
    return !key || !connectedEmails[key];
  });
}

function userDashboardPlannerStatusEmailKey(status) {
  const email = String(status && status.accountEmail || "").trim().toLowerCase();
  return email ? String(status.source || "") + ":" + email : "";
}

function userDashboardPlannerSourceGroups(statuses) {
  const groupsByKey = {};
  const groups = [];
  (Array.isArray(statuses) ? statuses : []).forEach(function(status) {
    if (!status) {
      return;
    }
    const label = String(status.accountEmail || status.label || status.accountId || "").trim();
    const key = label ? label.toLowerCase() : String(status.source || "source") + ":" + String(status.accountId || groups.length);
    if (!groupsByKey[key]) {
      groupsByKey[key] = { label: label || "Planner source", statuses: [] };
      groups.push(groupsByKey[key]);
    }
    groupsByKey[key].statuses.push(status);
  });
  return groups;
}

function userDashboardPlannerSourceGroupHtml(group) {
  const statuses = Array.isArray(group.statuses) ? group.statuses : [];
  const attention = statuses.filter(function(status) { return status && !status.connected; }).length;
  const pending = statuses.reduce(function(total, status) {
    return total + (Number.isFinite(Number(status.pendingCount)) ? Number(status.pendingCount) : 0);
  }, 0);
  const summary = [statuses.length === 1 ? "1 source" : String(statuses.length) + " sources", attention ? String(attention) + " needs attention" : "connected", pending ? String(pending) + " pending" : ""].filter(Boolean).join(" · ");
  return "<article class='planner-source-group-card'>" +
    "<span><i class='fa-solid fa-user-check' aria-hidden='true'></i></span>" +
    "<div><b>" + escapeHtml(group.label || "Planner source") + "</b><small>" + escapeHtml(summary) + "</small><div class='planner-source-group-rows'>" + statuses.map(userDashboardPlannerSourceRowHtml).join("") + "</div></div>" +
  "</article>";
}

function userDashboardPlannerSourceRowHtml(status) {
  const icon = status.source === "google-calendar" ? "fa-regular fa-calendar-check" : status.source === "slack" ? "fa-brands fa-slack" : "fa-regular fa-envelope";
  const pending = status.pendingCount === null || typeof status.pendingCount === "undefined" ? "Pending unknown" : String(status.pendingCount || 0) + " pending";
  const lastRefresh = status.lastSuccessfulRefresh || status.lastRefreshRun && (status.lastRefreshRun.completedAt || status.lastRefreshRun.startedAt) || "";
  const meta = [status.oauthStatus || "", pending, lastRefresh ? "Last " + compactDateTime(lastRefresh) : "", status.error || ""].filter(Boolean).join(" · ");
  return "<div class='planner-source-group-row'>" +
    "<span><i class='" + escapeAttr(icon) + "' aria-hidden='true'></i></span>" +
    "<div><b>" + escapeHtml(userDashboardPlannerSourceLabel(status)) + "</b><small>" + escapeHtml(meta) + "</small></div>" +
    "<em class='planner-state-chip " + escapeAttr(status.connected ? "connected" : "warning") + "'>" + escapeHtml(status.connected ? "Connected" : "Needs attention") + "</em>" +
  "</div>";
}

function userDashboardPlannerSourceHealthNoticeHtml(source, label) {
  const store = userDashboardPlannerStore();
  const statuses = userDashboardVisiblePlannerSourceStatuses(Array.isArray(store.statuses) ? store.statuses : []).filter(function(status) {
    return status.source === source;
  });
  if (!statuses.length) {
    return "";
  }
  const connected = statuses.filter(function(status) { return status.connected; });
  const needsAttention = statuses.filter(function(status) { return !status.connected; });
  if (!needsAttention.length) {
    return "";
  }
  const sourceLabel = source === "google-calendar" ? "Google Calendar" : source === "gmail" ? "Gmail" : titleCase(source || "Planner source");
  const message = connected.length
    ? "Some " + sourceLabel + " accounts need reconnect. " + label + " may be incomplete."
    : sourceLabel + " is not live. " + label + " is showing cached Planner data from the last successful refresh.";
  const action = source === "google-calendar"
    ? "<button class='settings-secondary-button' type='button' data-dashboard-connect-calendar><i class='fa-solid fa-plug' aria-hidden='true'></i> Reconnect</button>"
    : "";
  return "<div class='user-dashboard-calendar-status warning planner-source-health-notice'><i class='fa-solid fa-triangle-exclamation' aria-hidden='true'></i><span>" + escapeHtml(message) + "</span>" + action + "</div>";
}

`;
