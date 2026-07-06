export const SHELL_ACTIVITY_DASHBOARD_JS = `
function systemActivityModel() {
  const workflows = typeof workflowLibraryWithLegacyDraft === "function" ? workflowLibraryWithLegacyDraft() : [];
  const workflowRows = workflows.map(activityWorkflowSummary).filter(function(item) {
    return item.runsToday > 0 || item.lastRun;
  }).sort(function(left, right) {
    return String(right.lastRunAt || "").localeCompare(String(left.lastRunAt || ""));
  });
  const notifications = visibleActivityNotifications();
  const outputNotifications = activityOutputItems(notifications);
  const failureNotifications = notifications.filter(function(item) {
    return item.category === "failure" || item.category === "queue" || item.category === "provider";
  });
  const activeRuns = activityActiveRuns();
  const sessions = activityRecentSessions();
  const health = activityHealthSummary();
  const totals = workflowRows.reduce(function(accumulator, item) {
    accumulator.workflowRuns += item.runsToday;
    accumulator.processed += item.processedToday;
    accumulator.failed += item.failedToday;
    return accumulator;
  }, { workflowRuns: 0, processed: 0, failed: 0 });
  return {
    workflows: workflowRows,
    activeRuns,
    notifications,
    health,
    outputs: outputNotifications,
    failures: failureNotifications,
    sessions,
    totals: Object.assign(totals, {
      outputs: outputNotifications.length,
      activeRuns: activeRuns.length,
      sessions: sessions.length
    })
  };
}

function activityWorkflowSummary(workflow) {
  const history = typeof workflowRunHistory === "function" ? workflowRunHistory(workflow) : Array.isArray(workflow.runHistory) ? workflow.runHistory : [];
  const today = history.filter(function(run) {
    return activityIsToday(run.finishedAt || run.startedAt || "");
  });
  const lastRun = history[0] || null;
  const processedToday = today.reduce(function(total, run) {
    return total + Number(run.processedItems || run.completedItems || 0);
  }, 0);
  const failedToday = today.reduce(function(total, run) {
    return total + Number(run.failedItems || (run.status === "failed" ? 1 : 0) || 0);
  }, 0);
  return {
    id: workflow.id || "",
    name: workflow.name || "Workflow",
    description: workflow.description || "",
    active: workflow.active !== false,
    runsToday: today.length,
    processedToday,
    failedToday,
    lastRun,
    lastRunAt: lastRun ? lastRun.finishedAt || lastRun.startedAt || "" : "",
    recentRuns: history.slice(0, 4)
  };
}

function visibleActivityNotifications() {
  const inbox = shellState.notificationInbox || { notifications: [] };
  return (Array.isArray(inbox.notifications) ? inbox.notifications : []).filter(function(item) {
    return item.status !== "dismissed" &&
      item.status !== "archived" &&
      item.status !== "deleted" &&
      activityIsToday(item.createdAt || "") &&
      (typeof notificationBelongsToCurrentRunContext !== "function" || notificationBelongsToCurrentRunContext(item));
  });
}

function activityOutputItems(notifications) {
  if (typeof groupedArtifactInboxNotificationItems === "function") {
    return groupedArtifactInboxNotificationItems().filter(function(item) {
      return activityIsToday(item.timestampAt || item.sortDate || "");
    }).map(function(item) {
      const runtimeStatus = typeof runtimeStatusFromNotificationItem === "function" ? runtimeStatusFromNotificationItem(item) : null;
      return {
        category: "artifact",
        severity: runtimeStatus && runtimeStatus.state === "failed" ? "critical" : runtimeStatus && runtimeStatus.state === "blocked" ? "warning" : item.kind === "danger" ? "critical" : item.kind === "attention" ? "warning" : "info",
        title: runtimeStatus && runtimeStatus.label ? runtimeStatus.label : item.title || "Output ready",
        detail: runtimeStatus && runtimeStatus.detail ? runtimeStatus.detail : item.description || "",
        runId: runtimeStatus && runtimeStatus.runId ? runtimeStatus.runId : item.runId || "",
        relatedId: item.path || item.artifactPath || item.relatedId || "",
        createdAt: item.timestampAt || item.sortDate || "",
        statusEvent: runtimeStatus && runtimeStatus.raw ? runtimeStatus.raw : item.statusEvent
      };
    });
  }
  return (notifications || []).filter(function(item) {
    return item.category === "artifact";
  }).map(function(item) {
    const runtimeStatus = typeof runtimeStatusFromNotificationItem === "function" ? runtimeStatusFromNotificationItem(item) : null;
    if (!runtimeStatus) {
      return item;
    }
    return Object.assign({}, item, {
      title: runtimeStatus.label || item.title,
      detail: runtimeStatus.detail || item.detail,
      runId: runtimeStatus.runId || item.runId,
      severity: runtimeStatus.state === "failed" ? "critical" : runtimeStatus.state === "blocked" ? "warning" : item.severity
    });
  });
}

function activityNeedsWorkflowRefresh(model) {
  const library = shellState.settings && shellState.settings.workflowBuilder && Array.isArray(shellState.settings.workflowBuilder.library)
    ? shellState.settings.workflowBuilder.library
    : [];
  return model.workflows.length === 0 &&
    library.length === 0 &&
    typeof loadWorkflowLibraryFromServer === "function" &&
    shellState.activityWorkflowRefreshPending !== true;
}

async function refreshActivityWorkflowLibrary() {
  shellState.activityWorkflowRefreshPending = true;
  try {
    const library = await loadWorkflowLibraryFromServer();
    if (Array.isArray(library)) {
      shellState.settings = shellState.settings || {};
      shellState.settings.workflowBuilder = shellState.settings.workflowBuilder || {};
      shellState.settings.workflowBuilder.library = library;
      if (shellState.view === "dashboard" && typeof renderUserDashboardOrDefer === "function") {
        renderUserDashboardOrDefer();
      }
    }
  } finally {
    shellState.activityWorkflowRefreshPending = false;
  }
}

function activityActiveRuns() {
  const rows = shellState.commandCenter && Array.isArray(shellState.commandCenter.activeRuns)
    ? shellState.commandCenter.activeRuns
    : [];
  return rows.filter(activityCommandCenterRowHasActiveWork).map(function(row) {
    const run = row && row.run ? row.run : row;
    const runtimeStatus = commandCenterRuntimeStatus(row, run && run.id ? run.id : "");
    return Object.assign({}, run, {
      activityStatusLabel: activityRunStatusLabel(row),
      activityIcon: activityRunIcon(row),
      activityStatusDetail: runtimeStatus && runtimeStatus.detail ? runtimeStatus.detail : ""
    });
  }).filter(function(run) {
    return run && run.id;
  }).slice(0, 8);
}

function activityCommandCenterRowHasActiveWork(row) {
  const run = row && row.run ? row.run : row;
  if (!run || !run.id) {
    return false;
  }
  const status = String(run.status || "");
  if (status === "completed" || status === "failed" || status === "canceled") {
    return false;
  }
  const runtimeStatus = commandCenterRuntimeStatus(row, run.id || "");
  if (runtimeStatus && runtimeStatus.state && runtimeStatus.state !== "completed" && runtimeStatus.state !== "failed") {
    return true;
  }
  if (status === "queued" || status === "waiting_for_approval" || status === "paused") {
    return true;
  }
  const summary = row && row.summary ? row.summary : {};
  const queueCounts = summary.queueCounts || {};
  const progress = row && row.taskSessionProgress ? row.taskSessionProgress : {};
  return Number(queueCounts.pending || 0) > 0 ||
    Number(queueCounts.running || 0) > 0 ||
    Number(queueCounts.retry_scheduled || 0) > 0 ||
    Number(queueCounts.blocked || 0) > 0 ||
    Number(summary.pendingApprovalCount || 0) > 0 ||
    Number(progress.running || 0) > 0 ||
    Number(progress.planned || 0) > 0 ||
    Number(progress.blocked || 0) > 0;
}

function activityRunStatusLabel(row) {
  const run = row && row.run ? row.run : row;
  const runtimeStatus = commandCenterRuntimeStatus(row, run && run.id ? run.id : "");
  if (runtimeStatus && runtimeStatus.label) {
    return runtimeStatus.label;
  }
  const status = String(run && run.status || "running");
  const summary = row && row.summary ? row.summary : {};
  if (summary.blockedReason) {
    return "blocked";
  }
  if (status === "waiting_for_approval") {
    return "needs approval";
  }
  if (status === "queued") {
    return "queued";
  }
  if (status === "paused") {
    return "paused";
  }
  const queueCounts = summary.queueCounts || {};
  if (Number(queueCounts.running || 0) > 0) {
    return "running";
  }
  if (Number(queueCounts.pending || 0) > 0) {
    return "queued";
  }
  return status;
}

function activityRunIcon(row) {
  const run = row && row.run ? row.run : row;
  const runtimeStatus = commandCenterRuntimeStatus(row, run && run.id ? run.id : "");
  if (runtimeStatus) {
    return runtimeStatusIcon(runtimeStatus, run);
  }
  const label = activityRunStatusLabel(row);
  if (label === "blocked" || label === "paused") {
    return "fa-solid fa-circle-pause";
  }
  if (label === "needs approval") {
    return "fa-solid fa-user-check";
  }
  return "fa-solid fa-circle-nodes";
}

function activityRecentSessions() {
  return visibleConversationSessions(shellState.conversations || []).filter(function(session) {
    return session.activeRunId || activityIsToday(session.updatedAt || session.createdAt || "");
  }).sort(function(left, right) {
    return String(right.updatedAt || "").localeCompare(String(left.updatedAt || ""));
  }).slice(0, 8);
}

function activityHealthSummary() {
  const status = shellState.controlPlaneStatus || {};
  const server = status.server || {};
  const worker = status.worker || {};
  const runs = status.runs || {};
  const host = server.host || window.location.hostname || "127.0.0.1";
  const port = server.port || window.location.port || "";
  return {
    endpoint: port ? host + ":" + String(port) : host,
    uptime: Number.isFinite(Number(server.uptimeMs)) ? "up " + formatDuration(Number(server.uptimeMs)) : "",
    worker: worker.state ? "worker " + worker.state : worker.running ? "worker running" : "worker idle",
    dataDir: server.dataDir || "",
    queue: runs.byStatus || {},
    failures: Array.isArray(runs.recentFailures) ? runs.recentFailures : [],
    pendingApprovals: Number(runs.pendingApprovalCount || 0),
    generatedAt: status.generatedAt || ""
  };
}

function activityIsToday(value) {
  const date = new Date(value || "");
  if (!Number.isFinite(date.getTime())) {
    return false;
  }
  const now = new Date();
  return date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
}
`;
