export const SHELL_NOTIFICATIONS_INBOX_JS = `
function renderNotificationBadge() {
  const badge = document.getElementById("notification-count");
  if (!badge) {
    return;
  }
  const unreadCount = notificationUnreadBadgeCount();
  badge.hidden = unreadCount === 0;
  badge.textContent = unreadCount > 99 ? "99+" : String(unreadCount);
  badge.title = unreadCount === 1 ? "1 unread notification" : String(unreadCount) + " unread notifications";
}

function notificationUnreadBadgeCount() {
  try {
    return notificationGroups().reduce(function(total, group) {
      return total + (group.items || []).filter(notificationVisualItemUnread).length;
    }, 0);
  } catch (_error) {
    const inbox = shellState.notificationInbox || {};
    const notifications = Array.isArray(inbox.notifications) ? inbox.notifications : [];
    return notifications.filter(function(item) {
      return item && item.status === "unread" && !notificationStatusIsHidden(item.status);
    }).length;
  }
}

function notificationVisualItemUnread(item) {
  if (!item) {
    return false;
  }
  const ids = Array.isArray(item.notificationIds) ? item.notificationIds.filter(Boolean) : [];
  if (ids.length > 0) {
    return ids.some(notificationItemUnreadById);
  }
  return notificationSyntheticUnread(item.syntheticKey || item.key || "") || Boolean(item.unread);
}

function renderNotificationsView() {
  const feed = document.getElementById("notifications-feed");
  const summaryNode = document.getElementById("notifications-summary");
  if (!feed || !summaryNode) {
    return;
  }
  const groups = notificationGroups();
  const summary = notificationSummary(groups);
  const activeFilter = notificationActiveFilter(groups);
  const visibleGroups = notificationGroupsForFilter(groups, activeFilter);
  summaryNode.innerHTML = notificationSummaryPillsHtml(summary, activeFilter);
  feed.innerHTML = visibleGroups.some(function(group) { return group.items.length > 0; })
    ? visibleGroups.map(notificationGroupHtml).join("")
    : notificationEmptyHtml();
}

function notificationSummary(groups) {
  const sourceGroups = groups || notificationGroups();
  const approvals = notificationGroupCount(sourceGroups, "approvals");
  const failures = notificationGroupCount(sourceGroups, "failures");
  const outputs = notificationGroupCount(sourceGroups, "outputs");
  return {
    approvals,
    failures,
    outputs,
    total: approvals + failures + outputs
  };
}

function notificationGroupCount(groups, id) {
  const group = (groups || []).find(function(item) {
    return item.id === id;
  });
  return group ? group.items.length : 0;
}

function notificationSummaryLabel(summary) {
  return [
    summary.approvals ? String(summary.approvals) + " approval" + (summary.approvals === 1 ? "" : "s") : "",
    summary.failures ? String(summary.failures) + " failure" + (summary.failures === 1 ? "" : "s") : "",
    summary.outputs ? String(summary.outputs) + " output" + (summary.outputs === 1 ? "" : "s") : ""
  ].filter(Boolean).join(", ") || "No notifications";
}

function notificationSummaryPillsHtml(summary, activeFilter) {
  return [
    { id: "all", label: "All", value: summary.total, kind: summary.total ? "ready" : "" },
    { id: "approvals", label: "Approvals", value: summary.approvals, kind: summary.approvals ? "attention" : "" },
    { id: "failures", label: "Failures", value: summary.failures, kind: summary.failures ? "danger" : "" },
    { id: "outputs", label: "Outputs", value: summary.outputs, kind: summary.outputs ? "ready" : "" }
  ].map(function(item) {
    return "<button class='notification-summary-pill " + escapeAttr(item.kind) + (activeFilter === item.id ? " active" : "") + "' type='button' data-notification-filter='" + escapeAttr(item.id) + "'><b>" + escapeHtml(String(item.value)) + "</b>" + escapeHtml(item.label) + "</button>";
  }).join("");
}

function notificationActiveFilter(groups) {
  const active = shellState.notifications && shellState.notifications.activeFilter
    ? shellState.notifications.activeFilter
    : "all";
  if (active === "all" || (groups || []).some(function(group) { return group.id === active; })) {
    return active;
  }
  return "all";
}

function notificationGroupsForFilter(groups, activeFilter) {
  if (activeFilter === "all") {
    return groups;
  }
  return groups.filter(function(group) {
    return group.id === activeFilter;
  });
}

function notificationGroups() {
  return [
    {
      id: "approvals",
      icon: "fa-solid fa-user-check",
      title: "Approvals",
      description: "Approval decisions and history.",
      items: notificationVisibleItems(pendingApprovalNotificationItems())
    },
    {
      id: "failures",
      icon: "fa-solid fa-triangle-exclamation",
      title: "Failures",
      description: "Runs and workflow tests that need attention.",
      items: notificationVisibleItems(failureNotificationItems())
    },
    {
      id: "outputs",
      icon: "fa-solid fa-file-lines",
      title: "Outputs",
      description: "Successful run deliverables and generated files.",
      items: notificationVisibleItems(outputNotificationItems())
    }
  ];
}

function notificationVisibleItems(items) {
  const hidden = new Set(shellState.notifications && Array.isArray(shellState.notifications.hiddenKeys) ? shellState.notifications.hiddenKeys : []);
  return (items || []).filter(function(item) {
    return !hidden.has(item.key || "") && notificationBelongsToCurrentRunContext(item);
  });
}

function notificationBelongsToCurrentRunContext(item) {
  const scopedRunIds = currentNotificationRunScope();
  if (scopedRunIds.size === 0) {
    return true;
  }
  const runId = item && item.runId ? notificationDisplayRunId(item.runId) : "";
  if (!runId) {
    return true;
  }
  return scopedRunIds.has(runId);
}

function currentNotificationRunScope() {
  const runIds = [];
  const conversation = shellState.conversation || {};
  const session = conversation.session || {};
  if (session.activeRunId) {
    runIds.push(notificationDisplayRunId(session.activeRunId));
  }
  (Array.isArray(conversation.events) ? conversation.events : []).forEach(function(event) {
    if (event && event.runId) {
      runIds.push(notificationDisplayRunId(event.runId));
    }
  });
  return new Set(runIds.filter(Boolean));
}

function notificationDisplayRunId(runId) {
  return typeof conversationDisplayRunId === "function" ? conversationDisplayRunId(runId) : String(runId || "");
}

function notificationGroupHtml(group) {
  if (!group.items.length) {
    return "";
  }
  return "<section class='notification-group " + escapeAttr(group.id) + "'>" +
    "<header>" +
      "<span class='notification-group-icon'><i class='" + escapeAttr(group.icon) + "' aria-hidden='true'></i></span>" +
      "<div><h3>" + escapeHtml(group.title) + "</h3><p>" + escapeHtml(group.description) + "</p></div>" +
      "<strong>" + escapeHtml(String(group.items.length)) + "</strong>" +
    "</header>" +
    "<div class='notification-items'>" + group.items.map(notificationItemHtml).join("") + "</div>" +
  "</section>";
}

function notificationItemHtml(item) {
  const key = item.key || item.relatedId || item.title || "";
  const expanded = key && shellState.notifications.expandedKeys.indexOf(key) >= 0;
  const expandable = Boolean(item.detailsHtml || item.filesHtml);
  const ids = Array.isArray(item.notificationIds) ? item.notificationIds.filter(Boolean) : [];
  const syntheticKey = ids.length ? "" : key;
  const unread = ids.length ? ids.some(notificationItemUnreadById) : notificationSyntheticUnread(syntheticKey) || Boolean(item.unread);
  const mainTag = expandable || item.runId || item.workflowId ? "button" : "div";
  const mainAttrs = expandable
    ? " type='button' data-notification-toggle='" + escapeAttr(key) + "' aria-expanded='" + escapeAttr(expanded ? "true" : "false") + "'"
    : item.runId
      ? " type='button' data-open-inspector-run-id='" + escapeAttr(item.runId) + "'"
      : item.workflowId
        ? " type='button' data-notification-workflow-id='" + escapeAttr(item.workflowId) + "'"
        : "";
  return "<article class='notification-item " + escapeAttr(item.kind || "") + (expanded ? " expanded" : "") + (unread ? " unread" : " read") + "' data-notification-item-read-ids='" + escapeAttr(ids.join(",")) + "'" + (syntheticKey ? " data-notification-synthetic-key='" + escapeAttr(syntheticKey) + "'" : "") + ">" +
    "<" + mainTag + " class='notification-item-main'" + mainAttrs + ">" +
      "<span class='notification-item-icon'><i class='" + escapeAttr(item.icon || "fa-regular fa-circle") + "' aria-hidden='true'></i></span>" +
      "<div><b>" + escapeHtml(item.title || "Notification") + "</b>" +
        notificationMetaHtml(item.meta || "", unread, item.grouped) +
      "</div>" +
      notificationTimestampHtml(item.timestampAt || item.sortDate || item.createdAt || "") +
    "</" + mainTag + ">" +
    (item.description ? "<p class='notification-description'>" + escapeHtml(item.description) + "</p>" : "") +
    (expanded ? (item.detailsHtml || "") + (item.filesHtml || "") : "") +
    (item.bodyHtml || "") +
    "<div class='notification-actions'>" + notificationActionButtons(Object.assign({}, item, {
      expandKey: expandable ? key : "",
      expanded,
      syntheticKey
    })) + "</div>" +
  "</article>";
}

function notificationMetaHtml(meta, unread, grouped) {
  const value = String(meta || "");
  if (!value) {
    return "";
  }
  if (!unread) {
    return "<small>" + escapeHtml(value) + "</small>";
  }
  if (!grouped) {
    return "<small class='notification-meta-unread'>" + escapeHtml(value) + "</small>";
  }
  const parts = value.split(" · ");
  return "<small>" + parts.map(function(part) {
    const highlight = /^(latest\\b|unread$)/i.test(part.trim()) || /\\bunread\\b/i.test(part);
    return highlight ? "<span class='notification-meta-unread'>" + escapeHtml(part) + "</span>" : escapeHtml(part);
  }).join(" · ") + "</small>";
}

function notificationTimestampHtml(value) {
  const label = notificationTimestampLabel(value);
  if (!label) {
    return "<span class='notification-timestamp'></span>";
  }
  return "<time class='notification-timestamp' datetime='" + escapeAttr(String(value || "")) + "' data-notification-tooltip='" + escapeAttr(notificationExactTimestamp(value)) + "' tabindex='0'>" + escapeHtml(label) + "</time>";
}

function notificationTimestampLabel(value) {
  const date = new Date(value || "");
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const dayDiff = Math.round((today - day) / 86400000);
  if (dayDiff <= 0) {
    return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }
  if (dayDiff === 1) {
    return "1 day";
  }
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function notificationExactTimestamp(value) {
  const date = new Date(value || "");
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short"
  });
}

function notificationActionButtons(options) {
  const ids = Array.isArray(options.notificationIds) ? options.notificationIds.filter(Boolean) : [];
  const syntheticKey = options.syntheticKey || "";
  const unread = ids.length ? ids.some(notificationItemUnreadById) : syntheticKey ? notificationSyntheticUnread(syntheticKey) || Boolean(options.unread) : Boolean(options.unread);
  const lifecycleDisabled = ids.length === 0;
  const retryRunId = options.retryRunId || "";
  return [
    options.expandKey ? notificationExpandButton(options) : "",
    retryRunId ? notificationIconButton("Correct and retry", "fa-solid fa-backward", "data-notification-retry-run-id='" + escapeAttr(retryRunId) + "'", false) : "",
    ids.length && unread
      ? notificationLifecycleButton("Mark read", "read", "fa-regular fa-envelope-open", ids, lifecycleDisabled)
      : ids.length
        ? notificationLifecycleButton("Mark unread", "unread", "fa-regular fa-envelope", ids, lifecycleDisabled)
        : syntheticKey
          ? notificationSyntheticLifecycleButton(unread ? "Mark read" : "Mark unread", unread ? "read" : "unread", unread ? "fa-regular fa-envelope-open" : "fa-regular fa-envelope", syntheticKey)
        : "",
    ids.length ? notificationLifecycleButton("Archive", "archive", "fa-solid fa-box-archive", ids, lifecycleDisabled) : syntheticKey ? notificationSyntheticButton("Archive", "archive", "fa-solid fa-box-archive", syntheticKey) : "",
    ids.length ? notificationLifecycleButton("Delete", "delete", "fa-regular fa-trash-can", ids, lifecycleDisabled, "danger") : syntheticKey ? notificationSyntheticButton("Delete", "delete", "fa-regular fa-trash-can", syntheticKey, "danger") : "",
    options.extraActionsHtml || ""
  ].filter(Boolean).join("");
}

function notificationSyntheticLifecycleButton(label, action, iconClass, key) {
  const attr = action === "read" ? "data-notification-synthetic-read-key" : "data-notification-synthetic-unread-key";
  return notificationIconButton(label, iconClass, attr + "='" + escapeAttr(key || "") + "'", false);
}

function notificationSyntheticButton(label, action, iconClass, key, extraClass) {
  const attr = action === "archive" ? "data-notification-synthetic-archive-key" : "data-notification-synthetic-delete-key";
  return notificationIconButton(label, iconClass, attr + "='" + escapeAttr(key || "") + "'", false, extraClass);
}

function notificationExpandButton(options) {
  return notificationIconButton(options.expanded ? "Collapse thread" : "Expand thread", "fa-solid fa-chevron-down", "data-notification-toggle='" + escapeAttr(options.expandKey) + "' aria-expanded='" + escapeAttr(options.expanded ? "true" : "false") + "'", false, options.expanded ? "expanded" : "");
}

function notificationLifecycleButton(label, action, iconClass, ids, disabled, extraClass) {
  const attr = action === "read"
    ? "data-notification-read-ids"
    : action === "unread"
      ? "data-notification-unread-ids"
    : action === "archive"
      ? "data-notification-archive-ids"
      : "data-notification-delete-ids";
  return notificationIconButton(label, iconClass, attr + "='" + escapeAttr((ids || []).join(",")) + "'", disabled, extraClass);
}

function notificationIconButton(label, iconClass, attrs, disabled, extraClass) {
  const classes = ["notification-icon-button"].concat(extraClass ? [extraClass] : []).join(" ");
  return "<button class='" + escapeAttr(classes) + "' type='button' aria-label='" + escapeAttr(label) + "' data-notification-tooltip='" + escapeAttr(label) + "' " + (attrs || "") + (disabled ? " disabled aria-disabled='true'" : "") + "><i class='" + escapeAttr(iconClass) + "' aria-hidden='true'></i></button>";
}

function pendingApprovalNotificationItems() {
  const queue = shellState.approvalQueue || { pending: [] };
  const pending = Array.isArray(queue.pending) ? queue.pending : [];
  const inlineApprovals = pending.map(function(item) {
    const approval = item && item.approval ? item.approval : {};
    const run = item && item.run ? item.run : {};
    const runId = approval.runId || run.id || "";
    const commandRow = findCommandCenterRow(runId);
    const runtimeStatus = commandCenterRuntimeStatus(commandRow, runId);
    const runLabel = run.displayName || run.goal || run.id || "Run";
    const artifactLinks = Array.isArray(item && item.evidenceArtifacts)
      ? item.evidenceArtifacts.map(function(artifact) {
          return { path: artifact.path || "", label: artifact.label || artifact.path || "Artifact" };
        }).filter(function(link) { return link.path; })
      : approvalArtifactLinks(approval);
    return {
      key: "approval:" + (approval.id || runId),
      kind: "attention",
      icon: "fa-solid fa-user-check",
      title: runtimeStatus && runtimeStatus.label ? runtimeStatus.label : "Approval required: " + userFacingApprovalLabel(approval.actionClass || approval.actionType),
      meta: [runLabel, runtimeStatus && runtimeStatus.phase ? titleCase(runtimeStatus.phase) : "", notificationRunAttemptLabel(run)].filter(Boolean).join(" · "),
      description: runtimeStatus && runtimeStatus.detail ? runtimeStatus.detail : approval.reason || approval.summary || "Review the evidence and decide whether this action can continue.",
      timestampAt: approval.timestamps && approval.timestamps.requestedAt ? approval.timestamps.requestedAt : "",
      sortDate: approval.timestamps && approval.timestamps.requestedAt ? approval.timestamps.requestedAt : "",
      bodyHtml: runArtifactLinksHtml(runId, artifactLinks) + approvalDecisionCardHtml(approval, runId),
      runId,
      notificationIds: approval.id ? ["approval:" + approval.id] : [],
      unread: true,
      actionsHtml: notificationActionButtons({ runId, notificationIds: approval.id ? ["approval:" + approval.id] : [], unread: true })
    };
  });
  const inlineApprovalIds = new Set(pending.map(function(item) {
    return item && item.approval ? item.approval.id || "" : "";
  }).filter(Boolean));
  const inboxApprovals = inboxNotificationItems(["approval"]).filter(function(item) {
    return !inlineApprovalIds.has(item.relatedId || "");
  });
  return inlineApprovals.concat(inboxApprovals).slice(0, 12);
}

function failureNotificationItems() {
  const inboxFailures = inboxNotificationItems(["failure", "queue", "provider"]).filter(notificationStillNeedsFailureAttention);
  const activeRunItems = activeRunNotificationItems();
  const primaryFailureItems = inboxFailures.concat(activeRunItems);
  const primaryFailureRunIds = new Set(primaryFailureItems.map(function(item) {
    return item && item.runId ? item.runId : "";
  }).filter(Boolean));
  const workflowFailures = workflowFailureNotificationItems().filter(function(item) {
    return (!item.runId || !primaryFailureRunIds.has(item.runId)) &&
      !primaryFailureItems.some(function(primaryItem) {
        return notificationFailureItemsOverlap(primaryItem, item);
      });
  });
  const resolvedCutoffs = notificationResolvedFailureThreadCutoffs(activeRunItems);
  const runFailures = activeRunItems.filter(function(item) {
    return item.kind === "danger";
  });
  const failures = dedupeFailureNotificationItems(inboxFailures.concat(runFailures).concat(workflowFailures)).filter(function(item) {
    const key = notificationFailureThreadKey(item);
    const resolvedAt = key ? resolvedCutoffs.get(key) : "";
    const failedAt = notificationItemSortDate(item);
    return !resolvedAt || !failedAt || String(failedAt) > String(resolvedAt);
  });
  return threadFailureNotificationItems(failures).slice(0, 12);
}

function dedupeFailureNotificationItems(items) {
  const byKey = new Map();
  (items || []).forEach(function(item) {
    if (!item) {
      return;
    }
    const key = item.runId
      ? "run:" + item.runId
      : item.workflowRunId
        ? "workflow-run:" + item.workflowRunId
        : "";
    if (!key) {
      byKey.set("item:" + String(item.key || byKey.size), item);
      return;
    }
    const existing = byKey.get(key);
    if (!existing || notificationFailureItemRank(item) > notificationFailureItemRank(existing)) {
      byKey.set(key, mergeFailureNotificationItem(item, existing));
      return;
    }
    byKey.set(key, mergeFailureNotificationItem(existing, item));
  });
  return dedupeRepeatedFailureNotificationItems(Array.from(byKey.values()));
}

function notificationFailureItemRank(item) {
  const ids = notificationIdsForItems([item]);
  if (ids.length > 0 && item.category === "failure") {
    return 40;
  }
  if (ids.length > 0) {
    return 30;
  }
  if (item.kind === "danger") {
    return 20;
  }
  return 10;
}

function dedupeRepeatedFailureNotificationItems(items) {
  const byKey = new Map();
  (items || []).forEach(function(item) {
    if (!item) {
      return;
    }
    const key = notificationRepeatedFailureItemKey(item);
    if (!key) {
      byKey.set("item:" + String(item.key || byKey.size), item);
      return;
    }
    const existing = byKey.get(key);
    if (!existing || notificationFailureItemRank(item) > notificationFailureItemRank(existing) || (
      notificationFailureItemRank(item) === notificationFailureItemRank(existing) &&
      String(notificationItemSortDate(item) || "").localeCompare(String(notificationItemSortDate(existing) || "")) > 0
    )) {
      byKey.set(key, mergeFailureNotificationItem(item, existing));
      return;
    }
    byKey.set(key, mergeFailureNotificationItem(existing, item));
  });
  return Array.from(byKey.values());
}

function notificationRepeatedFailureItemKey(item) {
  if (!item || item.kind !== "danger") {
    return "";
  }
  if (item.runId) {
    return "failure-run:" + String(item.runId);
  }
  const title = compactNotificationSignatureText(item.title || "");
  const description = compactNotificationSignatureText(item.description || "");
  if (!title || !description) {
    return "";
  }
  if (notificationIdsForItems([item]).length === 0 && (item.workflowId || item.workflowRunId || item.rerunWorkflowId)) {
    return "workflow-failure:" + title;
  }
  return "failure:" + title + ":" + description;
}

function compactNotificationSignatureText(value) {
  return String(value || "").replace(/\\s+/g, " ").trim().toLowerCase();
}

function notificationFailureItemsOverlap(primary, candidate) {
  if (!primary || !candidate) {
    return false;
  }
  const primaryTitle = notificationComparableFailureTitle(primary.title || "");
  const candidateTitle = notificationComparableFailureTitle(candidate.title || "");
  const primaryDescription = compactNotificationSignatureText(primary.description || "");
  const candidateDescription = compactNotificationSignatureText(candidate.description || "");
  if (!primaryTitle || !candidateTitle || !primaryDescription || !candidateDescription) {
    return false;
  }
  const titleMatches = primaryTitle === candidateTitle || primaryTitle.indexOf(candidateTitle) >= 0 || candidateTitle.indexOf(primaryTitle) >= 0;
  const descriptionMatches = primaryDescription.indexOf(candidateDescription) >= 0 || candidateDescription.indexOf(primaryDescription) >= 0;
  return titleMatches && descriptionMatches;
}

function notificationComparableFailureTitle(value) {
  return compactNotificationSignatureText(value).replace(/^run failed:\\s*/, "");
}

function mergeFailureNotificationItem(primary, secondary) {
  if (!secondary) {
    return primary;
  }
  return Object.assign({}, primary, {
    workflowId: primary.workflowId || secondary.workflowId || "",
    workflowRunId: primary.workflowRunId || secondary.workflowRunId || "",
    rerunWorkflowId: primary.rerunWorkflowId || secondary.rerunWorkflowId || "",
    retryRunId: primary.retryRunId || secondary.retryRunId || "",
    openLabel: primary.openLabel || secondary.openLabel || ""
  });
}

function notificationStillNeedsFailureAttention(item) {
  if (!item || item.category !== "failure" || !item.runId) {
    return true;
  }
  const run = findNotificationRun(item.runId);
  if (!run) {
    return true;
  }
  const status = String(run.status || "");
  if (status && !isTerminalRunStatus(status)) {
    return false;
  }
  return true;
}

function activeRunNotificationItems() {
  const commandRows = shellState.commandCenter && Array.isArray(shellState.commandCenter.activeRuns)
    ? shellState.commandCenter.activeRuns
    : [];
  const workspaceRows = Object.values(shellState.workspaceByRunId || {}).map(function(workspace) {
    return { run: workspace && workspace.run ? workspace.run : null, workspace };
  });
  const byRunId = new Map();
  commandRows.concat(workspaceRows).forEach(function(row) {
    const run = row && row.run ? row.run : {};
    const runId = run.id || "";
    if (!runId || byRunId.has(runId)) {
      return;
    }
    const status = run.status || "";
    const runtimeStatus = commandCenterRuntimeStatus(row, runId);
    const runtimeKind = runtimeStatusNotificationKind(runtimeStatus, run);
    const failed = status === "failed";
    const canceled = status === "canceled";
    byRunId.set(runId, {
      key: "run:" + runId,
      runId,
      status,
      kind: failed ? "danger" : runtimeKind,
      icon: failed ? "fa-solid fa-triangle-exclamation" : canceled ? "fa-solid fa-ban" : runtimeStatusIcon(runtimeStatus, run),
      title: runtimeStatus && runtimeStatus.label ? runtimeStatus.label : run.displayName || run.goal || runId,
      meta: [runtimeStatus && runtimeStatus.phase ? titleCase(runtimeStatus.phase) : status || "run", notificationRunAttemptLabel(run)].filter(Boolean).join(" · "),
      description: runtimeStatus && runtimeStatus.detail ? runtimeStatus.detail : run.error || run.failureReason || run.summary || "",
      sortDate: run.updatedAt || run.startedAt || "",
      timestampAt: run.updatedAt || run.startedAt || "",
      retryRunId: failed ? runId : "",
      actionsHtml: notificationActionButtons({ runId, retryRunId: failed ? runId : "" })
    });
  });
  return Array.from(byRunId.values());
}

function threadFailureNotificationItems(items) {
  const groups = new Map();
  (items || []).forEach(function(item) {
    const key = notificationFailureThreadKey(item);
    if (!key) {
      return;
    }
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key).push(item);
  });
  const threaded = [];
  groups.forEach(function(groupItems) {
    const sorted = groupItems.slice().sort(function(left, right) {
      return String(notificationItemSortDate(right)).localeCompare(String(notificationItemSortDate(left)));
    });
    threaded.push(sorted.length > 1 ? notificationFailureThreadItem(sorted) : sorted[0]);
  });
  return threaded.sort(function(left, right) {
    return String(notificationItemSortDate(right)).localeCompare(String(notificationItemSortDate(left)));
  });
}

function notificationResolvedFailureThreadCutoffs(items) {
  const cutoffs = new Map();
  (items || []).forEach(function(item) {
    if (!item || item.kind !== "ready") {
      return;
    }
    const run = findNotificationRun(item.runId || "");
    if (!run || String(run.status || "") !== "completed") {
      return;
    }
    const key = notificationFailureThreadKey(item);
    const timestamp = notificationItemSortDate(item);
    if (key && timestamp && (!cutoffs.has(key) || String(timestamp) > String(cutoffs.get(key)))) {
      cutoffs.set(key, timestamp);
    }
  });
  return cutoffs;
}

function notificationFailureThreadKey(item) {
  if (!item) {
    return "";
  }
  if (String(item.key || "").indexOf("workflow:") === 0) {
    return item.key;
  }
  const run = findNotificationRun(item.runId || "");
  const context = run
    ? [run.workflowTemplateId || "", run.repoPath || "", normalizeNotificationText(notificationRunRequestText(run) || item.title || "")]
    : [item.category || "failure", normalizeNotificationText(item.title || ""), normalizeNotificationText(item.description || "")];
  const key = context.filter(Boolean).join(":");
  return key || String(item.key || "");
}

function notificationRunRequestText(run) {
  return String(run && (run.goal || run.displayName || "") || "")
    .replace(/^Project:\\s*[^\\n]+\\n+/i, "")
    .replace(/^Source:\\s*[^\\n]+\\n+/i, "")
    .trim();
}

function normalizeNotificationText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\\brun_[a-z0-9-]+\\b/g, "run")
    .replace(/\\b[0-9a-f]{8}-[0-9a-f-]{27,}\\b/g, "id")
    .replace(/\\s+/g, " ")
    .trim()
    .slice(0, 180);
}

function notificationItemSortDate(item) {
  return item && (item.sortDate || item.createdAt || notificationDateFromMeta(item.meta) || "");
}

function notificationDateFromMeta(meta) {
  const text = String(meta || "");
  const parts = text.split(" · ");
  return parts.length ? parts[parts.length - 1] : "";
}

function notificationFailureThreadItem(items) {
  const latest = items[0] || {};
  const ids = notificationIdsForItems(items);
  const unreadIds = ids.filter(function(id) {
    return notificationItemUnreadById(id);
  });
  const syntheticUnread = items.some(function(item, index) {
    return notificationSyntheticUnread(notificationThreadRowSyntheticKey(item, index));
  });
  const latestWorkflowId = latest.workflowId || notificationWorkflowIdForRunId(latest.runId || "");
  const attemptRows = items.map(function(item, index) {
    const runId = item.runId || "";
    const workflowId = item.workflowId || notificationWorkflowIdForRunId(runId);
    const workflowRunId = item.workflowRunId || "";
    const rowNotificationIds = notificationIdsForItems([item]);
    const rowSyntheticKey = rowNotificationIds.length ? "" : notificationThreadRowSyntheticKey(item, index);
    const rowUnread = rowNotificationIds.length ? rowNotificationIds.some(notificationItemUnreadById) : notificationSyntheticUnread(rowSyntheticKey) || Boolean(item.unread);
    const openAttrs = workflowRunId
      ? " data-notification-workflow-run-id='" + escapeAttr(workflowRunId) + "' data-notification-workflow-id='" + escapeAttr(workflowId) + "'"
      : runId
        ? " data-open-inspector-run-id='" + escapeAttr(runId) + "'"
        : workflowId
          ? " data-notification-workflow-id='" + escapeAttr(workflowId) + "'"
          : "";
    const actionable = Boolean(openAttrs);
    const rowActions = notificationThreadRowActionsHtml({
      runId,
      workflowId,
      workflowRunId,
      notificationIds: rowNotificationIds,
      unread: rowUnread,
      syntheticKey: rowSyntheticKey,
      retryRunId: notificationItemCanRetry(item) ? runId : "",
      rerunWorkflowId: workflowId
    });
    return "<div class='notification-thread-row " + (rowUnread ? "unread" : "read") + (actionable ? " actionable" : "") + "' data-notification-item-read-ids='" + escapeAttr(rowNotificationIds.join(",")) + "'" + (rowSyntheticKey ? " data-notification-synthetic-key='" + escapeAttr(rowSyntheticKey) + "'" : "") + (actionable ? " role='button' tabindex='0'" : "") + openAttrs + ">" +
      "<span>" + escapeHtml(index === 0 ? "Latest" : "Previous") + "</span>" +
      "<div><b>" + escapeHtml(item.title || "Failure") + "</b>" + notificationMetaHtml(item.meta || "", rowUnread, false) + "<p>" + escapeHtml(item.description || "") + "</p></div>" +
      rowActions +
    "</div>";
  }).join("");
  return {
    key: "failure-thread:" + notificationFailureThreadKey(latest),
    category: "failure",
    runId: latest.runId || "",
    workflowId: latestWorkflowId,
    rerunWorkflowId: latestWorkflowId,
    kind: items.some(function(item) { return item.kind === "danger"; }) ? "danger" : "attention",
    icon: latest.icon || "fa-solid fa-triangle-exclamation",
    title: latest.title || "Run failed",
    meta: String(items.length) + " related attempt" + (items.length === 1 ? "" : "s") + " · " + (unreadIds.length > 0 || syntheticUnread ? "unread" : "read") + " · Latest " + (latest.meta || ""),
    description: latest.description || "",
    sortDate: notificationItemSortDate(latest),
    timestampAt: notificationItemSortDate(latest),
    detailsHtml: "<div class='notification-details notification-thread-details'><p>" + escapeHtml("Retry history for this request. Each row opens the exact run attempt.") + "</p>" + attemptRows + "</div>",
    notificationIds: ids,
    unread: unreadIds.length > 0 || syntheticUnread,
    grouped: true,
    openLabel: "Open latest",
    retryRunId: notificationItemCanRetry(latest) ? latest.runId || "" : "",
    actionsHtml: notificationActionButtons({ runId: latest.runId || "", workflowId: latestWorkflowId, rerunWorkflowId: latestWorkflowId, retryRunId: notificationItemCanRetry(latest) ? latest.runId || "" : "", notificationIds: ids, unread: unreadIds.length > 0, openLabel: "Open latest", syntheticKey: ids.length ? "" : "failure-thread:" + notificationFailureThreadKey(latest) })
  };
}

function notificationThreadRowSyntheticKey(item, index) {
  return String(item && (item.key || item.workflowRunId || item.runId || item.workflowId || item.title || "thread-row")) + ":" + String(index);
}

function notificationItemCanRetry(item) {
  if (!item || !item.runId) {
    return false;
  }
  const run = findNotificationRun(item.runId || "");
  const status = String(run && run.status ? run.status : item.status || "");
  return status === "failed";
}

function notificationThreadRowActionsHtml(options) {
  const html = notificationActionButtons(Object.assign({}, options, {
    expandKey: "",
    suppressRerun: false
  }));
  return html ? "<div class='notification-thread-actions'>" + html + "</div>" : "<div class='notification-thread-actions'></div>";
}

function notificationIdsForItems(items) {
  const ids = [];
  (items || []).forEach(function(item) {
    const itemIds = Array.isArray(item.notificationIds)
      ? item.notificationIds
      : notificationItemKeyIsInboxId(item && item.key) ? [item.key] : [];
    itemIds.forEach(function(id) {
      if (id && ids.indexOf(id) < 0) {
        ids.push(id);
      }
    });
  });
  return ids;
}

function notificationWorkflowIdForRunId(runId) {
  if (!runId || typeof workflowLibraryWithLegacyDraft !== "function" || typeof workflowRunHistory !== "function") {
    return "";
  }
  const workflows = workflowLibraryWithLegacyDraft() || [];
  for (let workflowIndex = 0; workflowIndex < workflows.length; workflowIndex += 1) {
    const workflow = workflows[workflowIndex] || {};
    const runs = workflowRunHistory(workflow) || [];
    for (let runIndex = 0; runIndex < runs.length; runIndex += 1) {
      const run = runs[runIndex] || {};
      if (String(run.id || "") === String(runId || "") || (Array.isArray(run.queuedRunIds) && run.queuedRunIds.indexOf(runId) >= 0)) {
        return workflow.id || "";
      }
    }
  }
  return "";
}

function notificationItemKeyIsInboxId(key) {
  const value = String(key || "");
  return value.indexOf("trace:") === 0 || value.indexOf("approval:") === 0;
}

function notificationItemUnreadById(id) {
  const inbox = shellState.notificationInbox || { notifications: [] };
  const notifications = Array.isArray(inbox.notifications) ? inbox.notifications : [];
  const notification = notifications.find(function(item) {
    return item && item.id === id;
  });
  return !notification || notification.status === "unread";
}

function notificationRunAttemptLabel(run) {
  if (!run) {
    return "";
  }
  const repairCount = Number(run && run.repairCount);
  if (!Number.isFinite(repairCount) || repairCount <= 0) {
    return "";
  }
  return "Retry " + String(repairCount);
}

function workflowFailureNotificationItems() {
  return recentWorkflowRunNotifications().filter(function(item) {
    return item.kind === "danger";
  });
}

function outputNotificationItems() {
  const inboxGroups = groupedArtifactInboxNotificationItems();
  const inboxRunIds = new Set(inboxGroups.map(function(item) { return item.runId || ""; }).filter(Boolean));
  const runOutputs = runOutputNotificationItems().filter(function(item) {
    return !item.runId || !inboxRunIds.has(item.runId);
  });
  return inboxGroups.concat(runOutputs).slice(0, 12);
}

function inboxNotificationItems(categories) {
  const inbox = shellState.notificationInbox || { notifications: [] };
  const notifications = Array.isArray(inbox.notifications) ? inbox.notifications : [];
  const accepted = new Set(categories || []);
  return notifications.filter(function(notification) {
    return accepted.has(notification.category) && !notificationStatusIsHidden(notification.status);
  }).map(inboxNotificationItemHtmlModel);
}

function inboxNotificationItemHtmlModel(notification) {
  if (notification.category === "approval") {
    const approval = notificationApprovalState(notification);
    if (approval && approval.status && approval.status !== "pending") {
      const status = String(approval.status || "");
      const decidedAt = approval.timestamps && approval.timestamps.decidedAt ? approval.timestamps.decidedAt : "";
      const note = typeof approvalReviewerNote === "function" ? approvalReviewerNote(approval.reviewerDecision || "") : "";
      return {
        key: notification.id,
        category: notification.category || "",
        runId: notification.runId || "",
        kind: status === "rejected" ? "danger" : "ready",
        icon: status === "rejected" ? "fa-solid fa-user-xmark" : "fa-solid fa-user-check",
        title: "Approval " + status + ": " + userFacingApprovalLabel(approval.actionClass || approval.actionType),
        meta: ["approval", status, notificationRunAttemptLabel(findNotificationRun(notification.runId || ""))].filter(Boolean).join(" · "),
        description: note || (status === "rejected" ? "The requested change was rejected. Open the run to correct the request and retry." : "The requested change was approved."),
        relatedId: notification.relatedId || approval.id || "",
        sortDate: notification.createdAt || "",
        timestampAt: decidedAt || notification.createdAt || "",
        notificationIds: [notification.id],
        unread: notification.status === "unread",
        actionsHtml: notificationActionButtons({ runId: notification.runId || "", notificationIds: [notification.id], unread: notification.status === "unread" })
      };
    }
    const inferred = inferredApprovalDecisionState(notification);
    if (inferred) {
      return {
        key: notification.id,
        category: notification.category || "",
        runId: notification.runId || "",
        kind: inferred.status === "rejected" ? "danger" : "ready",
        icon: inferred.status === "rejected" ? "fa-solid fa-user-xmark" : "fa-solid fa-user-check",
        title: "Approval " + inferred.status + ": " + userFacingApprovalLabel(inferred.actionClass || "approval"),
        meta: ["approval", inferred.status, notificationRunAttemptLabel(findNotificationRun(notification.runId || ""))].filter(Boolean).join(" · "),
        description: inferred.status === "rejected"
          ? "The requested change was rejected. Open the run to correct the request and retry."
          : "The requested change is no longer waiting for review.",
        relatedId: notification.relatedId || "",
        sortDate: notification.createdAt || "",
        timestampAt: inferred.updatedAt || notification.createdAt || "",
        notificationIds: [notification.id],
        unread: notification.status === "unread",
        actionsHtml: notificationActionButtons({ runId: notification.runId || "", notificationIds: [notification.id], unread: notification.status === "unread" })
      };
    }
  }
  const kind = notification.severity === "critical"
    ? "danger"
    : notification.severity === "warning" || notification.category === "approval"
      ? "attention"
      : "ready";
  const inspectArtifact = notification.category === "artifact" && notification.runId && notification.relatedId
    ? notificationIconButton("Inspect output", "fa-regular fa-file-lines", "data-artifact-run-id='" + escapeAttr(notification.runId) + "' data-artifact-path='" + escapeAttr(notification.relatedId) + "'", false, "primary")
    : "";
  return {
    key: notification.id,
    category: notification.category || "",
    runId: notification.runId || "",
    kind,
    icon: notificationIcon(notification),
    title: notification.title || "Notification",
    meta: [notification.category || "", notification.status || "", notificationRunAttemptLabel(findNotificationRun(notification.runId || ""))].filter(Boolean).join(" · "),
    description: notificationFriendlyDescription(notification.detail || ""),
    relatedId: notification.relatedId || "",
    sortDate: notification.createdAt || "",
    timestampAt: notification.createdAt || "",
    notificationIds: [notification.id],
    unread: notification.status === "unread",
    retryRunId: notification.category === "failure" && notification.runId ? notification.runId : "",
    extraActionsHtml: inspectArtifact,
    actionsHtml: notificationActionButtons({ runId: notification.runId || "", retryRunId: notification.category === "failure" && notification.runId ? notification.runId : "", notificationIds: [notification.id], unread: notification.status === "unread", extraActionsHtml: inspectArtifact })
  };
}

function notificationStatusIsHidden(status) {
  return status === "dismissed" || status === "archived" || status === "deleted";
}

function notificationFriendlyDescription(detail) {
  const text = String(detail || "");
  if (/approved.*repo.*write.*bundle.*mismatch|write.*bundle.*mismatch|approved.*patch.*mismatch|approved.*bundle.*mismatch/i.test(text)) {
    return "The approved patch no longer matches the current project files, so Aegis stopped before writing anything. Review the latest diff and retry to create a fresh approval.";
  }
  return typeof workflowFriendlyErrorMessage === "function" ? workflowFriendlyErrorMessage(text) : text;
}

function notificationApprovalState(notification) {
  const approvalId = notification.relatedId || "";
  const runId = notification.runId || "";
  if (!approvalId) {
    return null;
  }
  const workspace = runId && shellState.workspaceByRunId ? shellState.workspaceByRunId[runId] : null;
  const workspaceApprovals = workspace && Array.isArray(workspace.approvals) ? workspace.approvals : [];
  const match = workspaceApprovals.find(function(approval) {
    return approval && approval.id === approvalId;
  });
  if (match) {
    return match;
  }
  const pending = shellState.approvalQueue && Array.isArray(shellState.approvalQueue.pending)
    ? shellState.approvalQueue.pending
    : [];
  const pendingMatch = pending.map(function(item) {
    return item && item.approval ? item.approval : null;
  }).find(function(approval) {
    return approval && approval.id === approvalId;
  });
  return pendingMatch || null;
}

function inferredApprovalDecisionState(notification) {
  const approvalId = notification.relatedId || "";
  const runId = notification.runId || "";
  if (!approvalId) {
    return null;
  }
  const pending = shellState.approvalQueue && Array.isArray(shellState.approvalQueue.pending)
    ? shellState.approvalQueue.pending
    : [];
  const stillPending = pending.some(function(item) {
    return item && item.approval && item.approval.id === approvalId;
  });
  if (stillPending) {
    return null;
  }
  const run = findNotificationRun(runId);
  if (!run) {
    return null;
  }
  const status = String(run.status || "");
  if (status === "canceled" || status === "rejected") {
    return {
      status: "rejected",
      actionClass: String(notification.title || "").replace(/^Approval (?:requested|required):\s*/i, "") || "approval",
      updatedAt: run.updatedAt || ""
    };
  }
  if (status === "completed") {
    return {
      status: "approved",
      actionClass: String(notification.title || "").replace(/^Approval (?:requested|required):\s*/i, "") || "approval",
      updatedAt: run.updatedAt || ""
    };
  }
  return null;
}

function groupedArtifactInboxNotificationItems() {
  const inbox = shellState.notificationInbox || { notifications: [] };
  const notifications = Array.isArray(inbox.notifications) ? inbox.notifications : [];
  const artifactNotifications = notifications.filter(function(notification) {
    return notification.category === "artifact" &&
      !notificationStatusIsHidden(notification.status) &&
      !notificationRunHasFailureAttention(notification.runId || "");
  });
  const groups = new Map();
  artifactNotifications.forEach(function(notification) {
    const runId = notification.runId || "";
    const key = runId ? "artifact-run:" + runId : "artifact:" + (notification.relatedId || notification.id);
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        runId,
        notifications: [],
        latestCreatedAt: "",
        statusEvent: null,
        statusEventCreatedAt: "",
        unread: false,
        severity: "info"
      });
    }
    const group = groups.get(key);
    group.notifications.push(notification);
    if (!group.latestCreatedAt || String(notification.createdAt || "").localeCompare(group.latestCreatedAt) > 0) {
      group.latestCreatedAt = notification.createdAt || "";
    }
    group.unread = group.unread || notification.status === "unread";
    if (notification.severity === "critical" || group.severity !== "critical" && notification.severity === "warning") {
      group.severity = notification.severity;
    }
    if (typeof isRuntimeStatusContract === "function" && isRuntimeStatusContract(notification.statusEvent)) {
      const createdAt = String(notification.createdAt || "");
      if (!group.statusEvent || createdAt.localeCompare(group.statusEventCreatedAt || "") >= 0) {
        group.statusEvent = notification.statusEvent;
        group.statusEventCreatedAt = createdAt;
      }
    }
  });
  return Array.from(groups.values()).map(groupedArtifactInboxItemHtmlModel).filter(Boolean).sort(function(left, right) {
    return String(right.sortDate || "").localeCompare(String(left.sortDate || ""));
  });
}

function groupedArtifactInboxItemHtmlModel(group) {
  const run = findNotificationRun(group.runId);
  if (run && (!notificationRunStatusIsSuccessful(run.status || "") || notificationRunIsArchived(run))) {
    return null;
  }
  const allFiles = group.notifications.map(function(notification) {
    return {
      id: notification.id || "",
      path: notification.relatedId || notification.detail || "",
      label: notification.relatedId || notification.detail || "Output",
      createdAt: notification.createdAt || ""
    };
  }).filter(function(file) {
    return file.path;
  });
  const files = allFiles.filter(function(file) {
    return isReadableNotificationArtifactPath(file.path);
  });
  const hiddenCount = Math.max(0, allFiles.length - files.length);
  const ids = group.notifications.map(function(notification) { return notification.id || ""; }).filter(Boolean);
  const status = group.unread ? "unread" : "read";
  const runtimeStatus = group.statusEvent && typeof runtimeStatusFromNotificationItem === "function"
    ? runtimeStatusFromNotificationItem({
      category: "artifact",
      severity: group.severity,
      runId: group.runId || "",
      statusEvent: group.statusEvent
    })
    : null;
  const title = runtimeStatus && runtimeStatus.label ? runtimeStatus.label : run
    ? notificationRunDisplayTitle(run)
    : group.runId
      ? "Run outputs ready"
      : "Output ready";
  const description = runtimeStatus && runtimeStatus.detail ? runtimeStatus.detail : files.length
      ? String(files.length) + " readable asset" + (files.length === 1 ? "" : "s") + " from one run" + (hiddenCount ? " · " + String(hiddenCount) + " machine file" + (hiddenCount === 1 ? "" : "s") + " hidden" : "")
      : "Run completed with machine-readable artifacts only";
  const paths = files.map(function(file) { return file.path; });
  return {
    key: group.key,
    runId: group.runId,
    sortDate: group.latestCreatedAt,
    kind: runtimeStatus && runtimeStatus.state === "failed" ? "danger" : runtimeStatus && runtimeStatus.state === "blocked" ? "attention" : group.severity === "critical" ? "danger" : group.severity === "warning" ? "attention" : "ready",
    icon: "fa-solid fa-file-lines",
    title,
    meta: ["Output", status].filter(Boolean).join(" · "),
    description,
    detailsHtml: notificationDetailsHtml(group, run, allFiles, files, hiddenCount),
    timestampAt: group.latestCreatedAt || "",
    filesHtml: notificationFilesHtml(group.runId, files),
    statusEvent: group.statusEvent || null,
    notificationIds: ids,
    unread: group.unread,
    suppressRerun: true,
    extraActionsHtml: group.runId && paths.length ? notificationIconButton("View outputs", "fa-regular fa-clone", "data-notification-open-all-run-id='" + escapeAttr(group.runId) + "' data-notification-artifact-paths='" + escapeAttr(paths.join(",")) + "'", false, "primary") : "",
    actionsHtml: notificationActionButtons({
      runId: group.runId || "",
      notificationIds: ids,
      unread: group.unread,
      suppressRerun: true,
      extraActionsHtml: group.runId && paths.length ? notificationIconButton("View outputs", "fa-regular fa-clone", "data-notification-open-all-run-id='" + escapeAttr(group.runId) + "' data-notification-artifact-paths='" + escapeAttr(paths.join(",")) + "'", false, "primary") : ""
    })
  };
}

function notificationRunHasFailureAttention(runId) {
  if (!runId) {
    return false;
  }
  const inbox = shellState.notificationInbox || { notifications: [] };
  const notifications = Array.isArray(inbox.notifications) ? inbox.notifications : [];
  if (notifications.some(function(notification) {
    return notification && notification.runId === runId && notification.category === "failure" && !notificationStatusIsHidden(notification.status);
  })) {
    return true;
  }
  const run = findNotificationRun(runId);
  return !!(run && !notificationRunStatusIsSuccessful(run.status || ""));
}

function notificationRunStatusIsSuccessful(status) {
  const value = String(status || "").toLowerCase();
  return value === "completed" || value === "passed" || value === "success" || value === "succeeded";
}

function isReadableNotificationArtifactPath(pathname) {
  const normalized = String(pathname || "").toLowerCase();
  if (!normalized || isInternalNotificationArtifactPath(normalized)) {
    return false;
  }
  return normalized.endsWith(".md") ||
    normalized.endsWith(".markdown") ||
    normalized.endsWith(".txt") ||
    normalized.endsWith(".html") ||
    normalized.endsWith(".csv") ||
    normalized.endsWith(".tsv") ||
    normalized.endsWith(".pdf") ||
    normalized.endsWith(".png") ||
    normalized.endsWith(".jpg") ||
    normalized.endsWith(".jpeg") ||
    normalized.endsWith(".webp") ||
    normalized.endsWith(".svg") ||
    normalized.endsWith(".patch") ||
    normalized.endsWith(".diff");
}

function isInternalNotificationArtifactPath(normalizedPathname) {
  const pathname = String(normalizedPathname || "").replace(/^\\/+/, "");
  const allowedWorkFiles = new Set(["work/proposed-diff.patch", "work/applied-diff.patch"]);
  if (allowedWorkFiles.has(pathname)) {
    return false;
  }
  if (pathname === "manifest.json" || pathname === "workflow.json" || pathname === "run.json" || pathname === "artifact-index.json") {
    return true;
  }
  return [
    "agents/",
    "coordinator/",
    "evals/",
    "evaluations/",
    "handoffs/",
    "logs/",
    "manifest/",
    "repairs/",
    "state/",
    "task-sessions/",
    "tasks/",
    "trace/",
    "traces/",
    "work/"
  ].some(function(prefix) {
    return pathname.indexOf(prefix) === 0;
  });
}

function findNotificationRun(runId) {
  if (!runId) {
    return null;
  }
  const workspace = shellState.workspaceByRunId && shellState.workspaceByRunId[runId];
  if (workspace && workspace.run) {
    return workspace.run;
  }
  const rows = shellState.commandCenter && Array.isArray(shellState.commandCenter.activeRuns)
    ? shellState.commandCenter.activeRuns
    : [];
  const commandRow = rows.find(function(row) {
    const run = row && row.run ? row.run : {};
    return run.id === runId;
  });
  return commandRow && commandRow.run ? commandRow.run : null;
}

function findCommandCenterRow(runId) {
  if (!runId) {
    return null;
  }
  const rows = shellState.commandCenter && Array.isArray(shellState.commandCenter.activeRuns)
    ? shellState.commandCenter.activeRuns
    : [];
  return rows.find(function(row) {
    const run = row && row.run ? row.run : {};
    return run.id === runId;
  }) || null;
}

function notificationDetailsHtml(group, run, allFiles, visibleFiles, hiddenCount) {
  return "<div class='notification-details'>" +
    "<p>" + escapeHtml([
      run && run.status ? "Status: " + run.status : "",
      group.runId ? "Run: " + group.runId : "",
      group.latestCreatedAt ? "Updated " + compactDateTime(group.latestCreatedAt) : ""
    ].filter(Boolean).join(" · ")) + "</p>" +
    (hiddenCount ? "<p>" + escapeHtml(String(hiddenCount) + " machine-readable artifact" + (hiddenCount === 1 ? " is" : "s are") + " hidden from the inbox list.") + "</p>" : "") +
    "<p>" + escapeHtml("Total artifact events: " + String(allFiles.length) + ". Visible assets: " + String(visibleFiles.length) + ".") + "</p>" +
  "</div>";
}

function notificationFilesHtml(runId, files) {
  if (!files.length) {
    return "";
  }
  return "<div class='notification-file-list'>" + files.map(function(file) {
    return "<button class='notification-file-row' type='button' data-artifact-run-id='" + escapeAttr(runId || "") + "' data-artifact-path='" + escapeAttr(file.path) + "'>" +
      "<span><i class='fa-regular fa-file-lines' aria-hidden='true'></i></span>" +
      "<div><b>" + escapeHtml(notificationArtifactLabel(file.path)) + "</b><small>" + escapeHtml([file.path, file.createdAt ? compactDateTime(file.createdAt) : ""].filter(Boolean).join(" · ")) + "</small></div>" +
    "</button>";
  }).join("") + "</div>";
}

function notificationArtifactLabel(pathname) {
  const base = String(pathname || "").split("/").pop() || pathname || "Output";
  return titleCase(base.replace(/\\.[^.]+$/, "").replace(/[-_]+/g, " "));
}

function notificationIcon(notification) {
  if (notification.category === "approval") return "fa-solid fa-user-check";
  if (notification.category === "artifact") return "fa-solid fa-file-lines";
  if (notification.category === "provider") return "fa-solid fa-microchip";
  if (notification.category === "queue") return "fa-solid fa-clock";
  if (notification.category === "failure") return "fa-solid fa-triangle-exclamation";
  return "fa-regular fa-bell";
}

function runOutputNotificationItems() {
  return Object.values(shellState.workspaceByRunId || {}).map(function(workspace) {
    const run = workspace && workspace.run ? workspace.run : {};
    const runId = run.id || "";
    const links = notificationArtifactLinksForWorkspace(workspace);
    if (!runId || links.length === 0 || !notificationRunStatusIsSuccessful(run.status || "") || notificationRunIsArchived(run)) {
      return null;
    }
    const paths = links.map(function(link) { return link.path; });
    return {
      key: "workspace-output:" + runId,
      runId,
      kind: "ready",
      icon: "fa-solid fa-file-lines",
      title: notificationRunDisplayTitle(run),
      meta: ["Output", run.status || ""].filter(Boolean).join(" · "),
      description: String(links.length) + " asset" + (links.length === 1 ? "" : "s") + " available.",
      sortDate: run.updatedAt || "",
      timestampAt: run.updatedAt || "",
      filesHtml: notificationFilesHtml(runId, links.map(function(link) { return { path: link.path, createdAt: "" }; })),
      suppressRerun: true,
      extraActionsHtml: notificationIconButton("View outputs", "fa-regular fa-clone", "data-notification-open-all-run-id='" + escapeAttr(runId) + "' data-notification-artifact-paths='" + escapeAttr(paths.join(",")) + "'", false, "primary"),
      actionsHtml: notificationActionButtons({
        runId,
        suppressRerun: true,
        extraActionsHtml: notificationIconButton("View outputs", "fa-regular fa-clone", "data-notification-open-all-run-id='" + escapeAttr(runId) + "' data-notification-artifact-paths='" + escapeAttr(paths.join(",")) + "'", false, "primary")
      })
    };
  }).filter(Boolean).slice(0, 10);
}

function notificationRunDisplayTitle(run) {
  if (!run) {
    return "Run outputs ready";
  }
  const displayName = String(run.displayName || "").trim();
  if (displayName && displayName !== "_archived") {
    return displayName;
  }
  return String(run.goal || "").trim() || "Run outputs ready";
}

function notificationRunIsArchived(run) {
  return String(run && run.displayName || "").trim() === "_archived";
}

function notificationArtifactLinksForWorkspace(workspace) {
  const artifacts = workspace && workspace.artifacts && Array.isArray(workspace.artifacts.index)
    ? workspace.artifacts.index
    : [];
  const visible = artifacts.filter(function(artifact) {
    const path = String(artifact && artifact.path || "");
    if (path === "final/summary.md") {
      return false;
    }
    return artifact && path && isReadableNotificationArtifactPath(path) && (
      artifact.purpose === "final" ||
      artifact.purpose === "coordinator" ||
      artifact.purpose === "research-evidence" ||
      path.indexOf("research/") === 0 ||
      path.indexOf("reviews/") === 0 ||
      path === "quality/report.md" ||
      path === "security/report.md" ||
      path === "work/proposed-diff.patch" ||
      path === "work/applied-diff.patch"
    );
  });
  const seen = new Set();
  return visible.filter(function(artifact) {
    const path = artifact.path || "";
    if (!path || seen.has(path)) {
      return false;
    }
    seen.add(path);
    return true;
  }).map(function(artifact) {
    return { path: artifact.path || "", label: artifact.label || artifact.path || "Output" };
  });
}

function recentWorkflowRunNotifications() {
  const workflows = typeof workflowLibraryWithLegacyDraft === "function" ? workflowLibraryWithLegacyDraft() : [];
  return workflows.flatMap(function(workflow) {
    const runs = typeof workflowRunHistory === "function" ? workflowRunHistory(workflow) : Array.isArray(workflow.runHistory) ? workflow.runHistory : [];
    return runs.slice(0, 3).filter(notificationWorkflowRunIsRecent).map(function(run) {
      const failed = run.status === "failed" || Number(run.failedItems || 0) > 0;
      const timestampAt = run.finishedAt || run.startedAt || "";
      const queuedDetails = Array.isArray(run.queuedRunDetails) ? run.queuedRunDetails : [];
      const failedQueuedRun = queuedDetails.find(function(detail) {
        return detail && (detail.status === "failed" || detail.status === "canceled");
      }) || queuedDetails[0] || null;
      const queuedRunIds = Array.isArray(run.queuedRunIds) ? run.queuedRunIds : [];
      const queuedRunId = failedQueuedRun && failedQueuedRun.id ? failedQueuedRun.id : queuedRunIds.length ? queuedRunIds[0] : "";
      const runId = queuedRunId || run.id || "";
      return {
        key: "workflow:" + (workflow.id || workflow.name || "") + ":" + (run.startedAt || run.finishedAt || ""),
        kind: failed ? "danger" : "ready",
        icon: failed ? "fa-solid fa-triangle-exclamation" : "fa-solid fa-diagram-project",
        title: workflow.name || "Workflow run",
        meta: [run.trigger || "Workflow run", run.status || ""].filter(Boolean).join(" · "),
        description: failed ? workflowFriendlyErrorMessage(run.error || run.summary || "Workflow run failed.") : run.summary || "Workflow run completed.",
        sortDate: timestampAt,
        timestampAt,
        runId,
        workflowRunId: run.id || "",
        workflowId: workflow.id || "",
        rerunWorkflowId: workflow.id || "",
        openLabel: "Open workflow",
        retryRunId: failed && queuedRunId ? queuedRunId : "",
        actionsHtml: notificationActionButtons({ runId, workflowId: workflow.id || "", rerunWorkflowId: workflow.id || "", retryRunId: failed && queuedRunId ? queuedRunId : "", openLabel: "Open workflow" })
      };
    });
  }).sort(function(left, right) {
    return String(right.sortDate || "").localeCompare(String(left.sortDate || ""));
  }).slice(0, 12);
}

function notificationWorkflowRunIsRecent(run) {
  const timestamp = run && (run.finishedAt || run.startedAt || "");
  if (!timestamp) {
    return false;
  }
  const time = Date.parse(timestamp);
  if (!Number.isFinite(time)) {
    return false;
  }
  return Date.now() - time <= 7 * 24 * 60 * 60 * 1000;
}

function notificationEmptyHtml() {
  return "<section class='notifications-empty'>" +
    "<i class='fa-regular fa-bell' aria-hidden='true'></i>" +
    "<h3>No notifications</h3>" +
    "<p>Approvals, workflow failures, automation issues, and generated outputs will appear here when there is something to review.</p>" +
  "</section>";
}

function handleNotificationsClick(event) {
  const filterButton = event.target.closest("[data-notification-filter]");
  if (filterButton) {
    const filter = filterButton.dataset.notificationFilter || "all";
    shellState.notifications.activeFilter = filter;
    localStorage.setItem("agentHarnessNotificationFilter", filter);
    renderNotificationsView();
    return;
  }
  const approvalButton = event.target.closest("[data-approval-decision]");
  if (approvalButton) {
    if (approvalButton.disabled || approvalButton.dataset.approvalProcessing === "true") {
      return;
    }
    void decideInlineApproval(
      approvalButton.dataset.approvalId || "",
      approvalButton.dataset.approvalDecision || "",
      approvalButton
    );
    return;
  }
  const toggleButton = event.target.closest("[data-notification-toggle]");
  if (toggleButton) {
    toggleNotificationDetails(toggleButton.dataset.notificationToggle || "");
    return;
  }
  const openAll = event.target.closest("[data-notification-open-all-run-id]");
  if (openAll) {
    markNotificationItemsReadFromElement(openAll);
    void openArtifactsPanelTabs(openAll.dataset.notificationOpenAllRunId || "", (openAll.dataset.notificationArtifactPaths || "").split(","));
    return;
  }
  const artifactButton = event.target.closest("[data-artifact-run-id]");
  if (artifactButton) {
    markNotificationItemsReadFromElement(artifactButton);
    void openArtifactPanel(artifactButton.dataset.artifactRunId || "", artifactButton.dataset.artifactPath || "");
    return;
  }
  const inspectorButton = event.target.closest("[data-open-inspector-run-id]");
  if (inspectorButton) {
    markNotificationItemsReadFromElement(inspectorButton);
    void openRunPanel(inspectorButton.dataset.openInspectorRunId || "");
    return;
  }
  const workflowRunButton = event.target.closest("[data-notification-workflow-run-id]");
  if (workflowRunButton) {
    markNotificationItemsReadFromElement(workflowRunButton);
    openWorkflowRunFromNotification(workflowRunButton.dataset.notificationWorkflowRunId || "", workflowRunButton.dataset.notificationWorkflowId || "");
    return;
  }
  const workflowButton = event.target.closest("[data-notification-workflow-id]");
  if (workflowButton) {
    markNotificationItemsReadFromElement(workflowButton);
    switchShellView("workflows");
    openWorkflowFromLibrary(workflowButton.dataset.notificationWorkflowId || "");
    return;
  }
  const rerunWorkflowButton = event.target.closest("[data-notification-rerun-workflow-id]");
  if (rerunWorkflowButton) {
    event.preventDefault();
    void rerunWorkflowFromNotification(rerunWorkflowButton.dataset.notificationRerunWorkflowId || "", rerunWorkflowButton);
    return;
  }
  const retryRunButton = event.target.closest("[data-notification-retry-run-id]");
  if (retryRunButton) {
    event.preventDefault();
    markNotificationItemsReadFromElement(retryRunButton);
    void openRunRetryFromNotification(retryRunButton.dataset.notificationRetryRunId || "");
    return;
  }
  const syntheticReadButton = event.target.closest("[data-notification-synthetic-read-key]");
  if (syntheticReadButton) {
    setSyntheticNotificationUnread(syntheticReadButton.dataset.notificationSyntheticReadKey || "", false);
    return;
  }
  const syntheticUnreadButton = event.target.closest("[data-notification-synthetic-unread-key]");
  if (syntheticUnreadButton) {
    setSyntheticNotificationUnread(syntheticUnreadButton.dataset.notificationSyntheticUnreadKey || "", true);
    return;
  }
  const readButton = event.target.closest("[data-notification-read-ids]");
  if (readButton) {
    void updateNotificationStates(readButton.dataset.notificationReadIds || "", "read");
    return;
  }
  const unreadButton = event.target.closest("[data-notification-unread-ids]");
  if (unreadButton) {
    void updateNotificationStates(unreadButton.dataset.notificationUnreadIds || "", "unread");
    return;
  }
  const archiveButton = event.target.closest("[data-notification-archive-ids]");
  if (archiveButton) {
    void updateNotificationStates(archiveButton.dataset.notificationArchiveIds || "", "archive");
    return;
  }
  const deleteButton = event.target.closest("[data-notification-delete-ids]");
  if (deleteButton) {
    void updateNotificationStates(deleteButton.dataset.notificationDeleteIds || "", "delete");
    return;
  }
  const syntheticArchiveButton = event.target.closest("[data-notification-synthetic-archive-key]");
  if (syntheticArchiveButton) {
    hideSyntheticNotification(syntheticArchiveButton.dataset.notificationSyntheticArchiveKey || "");
    return;
  }
  const syntheticDeleteButton = event.target.closest("[data-notification-synthetic-delete-key]");
  if (syntheticDeleteButton) {
    hideSyntheticNotification(syntheticDeleteButton.dataset.notificationSyntheticDeleteKey || "");
    return;
  }
}

async function rerunWorkflowFromNotification(workflowId, button) {
  if (!workflowId || (button && button.dataset.notificationRerunProcessing === "true")) {
    return;
  }
  if (button) {
    button.dataset.notificationRerunProcessing = "true";
    button.disabled = true;
  }
  try {
    if (typeof runWorkflowFromLibrary === "function") {
      await runWorkflowFromLibrary(workflowId);
    } else {
      await shellRequest("/saved-workflows/" + encodeURIComponent(workflowId) + "/run", { method: "POST" });
    }
    await refreshNotificationInbox();
    renderNotificationBadge();
    renderNotificationsView();
  } catch (error) {
    renderSystemMessage(error.message || "Unable to rerun workflow.");
  } finally {
    if (button) {
      button.dataset.notificationRerunProcessing = "false";
      button.disabled = false;
    }
  }
}

async function openRunRetryFromNotification(runId) {
  if (!runId) {
    return;
  }
  shellState.artifactPanel.focusRetrySection = true;
  await openRunPanel(runId);
  renderSystemMessage("Opened the failed run. Use Correct request, then Send retry.");
}

function hideSyntheticNotification(key) {
  if (!key) {
    return;
  }
  shellState.notifications.hiddenKeys = uniqueStringList([key].concat(shellState.notifications.hiddenKeys || []));
  localStorage.setItem("agentHarnessHiddenNotifications", JSON.stringify(shellState.notifications.hiddenKeys));
  renderNotificationBadge();
  renderNotificationsView();
}

function notificationSyntheticUnread(key) {
  if (!key) {
    return false;
  }
  const unread = shellState.notifications && Array.isArray(shellState.notifications.syntheticUnreadKeys)
    ? shellState.notifications.syntheticUnreadKeys
    : [];
  return unread.indexOf(key) >= 0;
}

function setSyntheticNotificationUnread(key, unread) {
  if (!key) {
    return;
  }
  const current = shellState.notifications && Array.isArray(shellState.notifications.syntheticUnreadKeys)
    ? shellState.notifications.syntheticUnreadKeys
    : [];
  shellState.notifications.syntheticUnreadKeys = unread
    ? uniqueStringList([key].concat(current))
    : current.filter(function(item) { return item !== key; });
  localStorage.setItem("agentHarnessUnreadSyntheticNotifications", JSON.stringify(shellState.notifications.syntheticUnreadKeys));
  renderNotificationBadge();
  renderNotificationsView();
}

function openWorkflowRunFromNotification(workflowRunId, workflowId) {
  if (!workflowRunId || typeof openWorkflowRunPanel !== "function") {
    return;
  }
  openWorkflowRunPanel(workflowRunId, workflowId || "");
}

function markNotificationItemsReadFromElement(element) {
  const container = element && element.closest ? element.closest("[data-notification-item-read-ids]") : null;
  const ids = container ? container.dataset.notificationItemReadIds || "" : "";
  if (ids) {
    void updateNotificationStates(ids, "read");
  }
  const syntheticContainer = element && element.closest ? element.closest("[data-notification-synthetic-key]") : null;
  const syntheticKey = syntheticContainer ? syntheticContainer.dataset.notificationSyntheticKey || "" : "";
  if (syntheticKey) {
    setSyntheticNotificationUnread(syntheticKey, false);
  }
}

function toggleNotificationDetails(key) {
  if (!key) {
    return;
  }
  const expanded = shellState.notifications.expandedKeys || [];
  shellState.notifications.expandedKeys = expanded.indexOf(key) >= 0
    ? expanded.filter(function(item) { return item !== key; })
    : uniqueStringList([key].concat(expanded));
  localStorage.setItem("agentHarnessExpandedNotifications", JSON.stringify(shellState.notifications.expandedKeys));
  renderNotificationsView();
}

async function updateNotificationStates(notificationIds, action) {
  const ids = Array.isArray(notificationIds)
    ? notificationIds
    : String(notificationIds || "").split(",").map(function(id) { return id.trim(); });
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  if (uniqueIds.length === 0 || (action !== "read" && action !== "unread" && action !== "archive" && action !== "delete")) {
    return;
  }
  try {
    await Promise.all(uniqueIds.map(function(notificationId) {
      return shellRequest("/notifications/" + encodeURIComponent(notificationId) + "/" + action, {
        method: "POST"
      });
    }));
    await refreshNotificationInbox();
    renderNotificationBadge();
    renderNotificationsView();
  } catch (error) {
    renderSystemMessage(error.message || "Unable to update notification.");
  }
}

async function updateNotificationState(notificationId, action) {
  await updateNotificationStates(notificationId, action);
}
`;
