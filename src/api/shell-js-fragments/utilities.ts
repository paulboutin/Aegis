export const SHELL_UTILITIES_JS = `
function detailRowHtml(label, value) {
  return "<section class='detail-row'><span>" + escapeHtml(label) + "</span><p>" + escapeHtml(value) + "</p></section>";
}

function inspectorEmptyStateHtml(title, body) {
  return "<section class='inspector-empty-state'>" +
    "<i class='fa-regular fa-circle-check' aria-hidden='true'></i>" +
    "<h3>" + escapeHtml(title || "Nothing needs attention") + "</h3>" +
    "<p>" + escapeHtml(body || "There is no action to take right now.") + "</p>" +
  "</section>";
}

function artifactListHtml(runId, paths, options) {
  const label = options && options.label ? options.label : "Files";
  const emptyLabel = options && options.emptyLabel ? options.emptyLabel : "No files linked yet.";
  if (!Array.isArray(paths) || paths.length === 0) {
    return detailRowHtml(label, emptyLabel);
  }
  return "<section class='detail-row'><span>" + escapeHtml(label) + "</span><div class='panel-file-list'>" +
    paths.map(function(pathname) {
      return "<button class='panel-file-button' type='button' data-artifact-run-id='" + escapeAttr(runId) + "' data-artifact-path='" + escapeAttr(pathname) + "'>" +
        "<strong>" + escapeHtml(pathname.split("/").pop() || pathname) + "</strong>" +
        "<small>" + escapeHtml(pathname) + "</small>" +
      "</button>";
    }).join("") +
  "</div></section>";
}

function describeSessionEvent(event) {
  const parts = [event.type || event.source || "event", event.content || event.summary || event.status || ""].filter(Boolean);
  return parts.join(": ");
}

function renderArtifactContent(pathname, previewType, content, runId, options) {
  const pageNumber = options && options.pageNumber ? Number(options.pageNumber) : 0;
  if (isPdfArtifactPath(pathname)) {
    const hash = pageNumber > 0
      ? "#page=" + encodeURIComponent(String(pageNumber)) + "&zoom=page-width&navpanes=0&pagemode=none"
      : "#page=1&zoom=page-width&navpanes=0&pagemode=none";
    const href = runId ? "/runs/" + encodeURIComponent(runId) + "/artifact-file?path=" + encodeURIComponent(pathname) + "&disposition=inline" + hash : "";
    const filename = pathname.split("/").pop() || pathname;
    return href
      ? "<div class='artifact-document-actions'><a href='" + escapeAttr(href) + "' target='_blank' rel='noopener'>Open PDF in new tab</a></div><div class='artifact-document-frame'><iframe class='artifact-document-preview' src='" + escapeAttr(href) + "' title='" + escapeAttr(filename) + "'></iframe></div>"
      : "<div class='artifact-download-preview'><i class='fa-regular fa-file-pdf' aria-hidden='true'></i><h3>" + escapeHtml(filename) + "</h3><p>This PDF is available after the run artifact is loaded.</p></div>";
  }
  if (previewType === "binary" || isDownloadOnlyArtifactPath(pathname)) {
    const href = runId ? "/runs/" + encodeURIComponent(runId) + "/artifact-file?path=" + encodeURIComponent(pathname) : "";
    const filename = pathname.split("/").pop() || pathname;
    return "<div class='artifact-download-preview'><i class='fa-regular fa-file-powerpoint' aria-hidden='true'></i><h3>" + escapeHtml(filename) + "</h3><p>This asset is ready to download and edit in its native app.</p>" +
      (href ? "<a class='primary-action' href='" + escapeAttr(href) + "' download='" + escapeAttr(filename) + "'>Download</a>" : "") +
      "</div>";
  }
  if (previewType === "image" || isImageArtifactPath(pathname)) {
    return "<figure class='artifact-image-preview'><img src='" + escapeAttr(content) + "' alt='" + escapeAttr(pathname) + "' loading='lazy'><figcaption>" + escapeHtml(pathname) + "</figcaption></figure>";
  }
  if (previewType === "markdown" || pathname.endsWith(".md")) {
    return "<div class='artifact-rendered'>" + renderMarkdown(content) + "</div>";
  }
  if (previewType === "json" || pathname.endsWith(".json")) {
    return "<pre class='code-block language-json'>" + highlightJson(prettyJson(content)) + "</pre>";
  }
  if (previewType === "patch" || pathname.endsWith(".patch") || pathname.endsWith(".diff")) {
    return renderDiff(content);
  }
  return "<pre class='code-block " + escapeAttr(languageClass(pathname)) + "'>" + highlightCode(content, pathname) + "</pre>";
}

var artifactDocumentPreviewResizeTimer = null;
var artifactDocumentPreviewResizeObserver = null;
var artifactDocumentPreviewMutationObserver = null;
var artifactDocumentPreviewWindowResizeBound = false;

function initializeArtifactDocumentPreviewSizing() {
  const content = document.getElementById("artifact-panel-content");
  if (!content) {
    return;
  }
  if (!artifactDocumentPreviewMutationObserver && typeof MutationObserver === "function") {
    artifactDocumentPreviewMutationObserver = new MutationObserver(scheduleArtifactDocumentPreviewResize);
    artifactDocumentPreviewMutationObserver.observe(content, { childList: true, subtree: true });
  }
  if (!artifactDocumentPreviewResizeObserver && typeof ResizeObserver === "function") {
    artifactDocumentPreviewResizeObserver = new ResizeObserver(scheduleArtifactDocumentPreviewResize);
    artifactDocumentPreviewResizeObserver.observe(content);
    const panel = document.getElementById("artifact-panel");
    if (panel) {
      artifactDocumentPreviewResizeObserver.observe(panel);
    }
  }
  if (!artifactDocumentPreviewWindowResizeBound) {
    artifactDocumentPreviewWindowResizeBound = true;
    window.addEventListener("resize", scheduleArtifactDocumentPreviewResize);
  }
  scheduleArtifactDocumentPreviewResize();
}

function scheduleArtifactDocumentPreviewResize() {
  if (artifactDocumentPreviewResizeTimer) {
    if (typeof window.cancelAnimationFrame === "function") {
      window.cancelAnimationFrame(artifactDocumentPreviewResizeTimer);
    } else {
      window.clearTimeout(artifactDocumentPreviewResizeTimer);
    }
  }
  const schedule = typeof window.requestAnimationFrame === "function"
    ? window.requestAnimationFrame.bind(window)
    : function(callback) { return window.setTimeout(callback, 16); };
  artifactDocumentPreviewResizeTimer = schedule(function() {
    artifactDocumentPreviewResizeTimer = null;
    sizeArtifactDocumentPreviews();
  });
}

function sizeArtifactDocumentPreviews() {
  const content = document.getElementById("artifact-panel-content");
  if (!content) {
    return;
  }
  const frames = Array.from(content.querySelectorAll(".artifact-document-frame"));
  if (frames.length === 0) {
    return;
  }
  const panel = document.getElementById("artifact-panel");
  const boundaryRect = panel ? panel.getBoundingClientRect() : content.getBoundingClientRect();
  const contentStyle = window.getComputedStyle(content);
  const paddingBottom = Number.parseFloat(contentStyle.paddingBottom || "0") || 0;
  frames.forEach(function(frame) {
    const frameRect = frame.getBoundingClientRect();
    const availableHeight = Math.floor(boundaryRect.bottom - frameRect.top - paddingBottom);
    const nextHeight = Math.max(240, availableHeight);
    frame.style.height = nextHeight + "px";
    frame.style.minHeight = nextHeight + "px";
    frame.querySelectorAll("iframe").forEach(function(iframe) {
      iframe.style.height = "100%";
      iframe.style.minHeight = "100%";
    });
  });
}

function closeArtifactPanel() {
  shellState.artifactPanel.open = false;
  shellState.artifactPanel.view = "";
  shellState.artifactPanel.hovered = false;
  shellState.artifactPanel.workflowRunContext = null;
  shellState.artifactPanel.returnToWorkflowOperations = false;
  applyPanelState();
}

function resetArtifactPanelContext() {
  shellState.artifactPanel.open = false;
  shellState.artifactPanel.view = "";
  shellState.artifactPanel.contextSessionId = "";
  shellState.artifactPanel.contextRunId = "";
  shellState.artifactPanel.tabs = [];
  shellState.artifactPanel.activeTabKey = "";
  shellState.artifactPanel.workflowRunContext = null;
  shellState.artifactPanel.returnToWorkflowOperations = false;
  shellState.artifactPanel.hovered = false;
  applyPanelState();
  const title = document.getElementById("artifact-panel-title");
  const meta = document.getElementById("artifact-panel-meta");
  const content = document.getElementById("artifact-panel-content");
  if (title) {
    title.textContent = "Inspector";
  }
  if (meta) {
    meta.textContent = "No run selected.";
  }
  if (content) {
    content.innerHTML = "";
  }
  if (typeof renderArtifactPanelTabs === "function") {
    renderArtifactPanelTabs();
  }
}

function markArtifactPanelInteraction() {
  shellState.artifactPanel.lastInteractionAt = Date.now();
}

function toggleArtifactPanelPinned() {
  shellState.artifactPanel.pinned = !shellState.artifactPanel.pinned;
  localStorage.setItem("agentHarnessArtifactPanelPinned", shellState.artifactPanel.pinned ? "1" : "0");
  applyPanelState();
}

function toggleNav() {
  shellState.navCollapsed = !shellState.navCollapsed;
  localStorage.setItem("agentHarnessShellNavCollapsed", shellState.navCollapsed ? "1" : "0");
  applyNavState();
}

function applyNavState() {
  const shell = document.querySelector(".shell");
  if (!shell) {
    return;
  }
  shell.classList.toggle("nav-collapsed", shellState.navCollapsed);
  const toggle = document.getElementById("nav-toggle");
  if (!toggle) {
    return;
  }
  const collapsed = shellState.navCollapsed;
  toggle.innerHTML = collapsed ? "<i class='fa-solid fa-chevron-right' aria-hidden='true'></i>" : "<i class='fa-solid fa-chevron-left' aria-hidden='true'></i>";
  toggle.setAttribute("aria-label", collapsed ? "Expand navigation" : "Collapse navigation");
  toggle.title = collapsed ? "Expand navigation" : "Collapse navigation";
}

function applyPanelState() {
  const shell = document.querySelector(".shell");
  const inspectorAvailable = isArtifactInspectorAvailable();
  const panelVisible = Boolean(shellState.artifactPanel.open && (!shellState.artifactPanel.view || shellState.artifactPanel.view === shellState.view));
  shell.dataset.view = shellState.view || "dashboard";
  shell.classList.toggle("inspector-available", inspectorAvailable);
  shell.classList.toggle("inspector-open", panelVisible);
  shell.classList.toggle("inspector-pinned", panelVisible && shellState.artifactPanel.pinned);
  shell.style.setProperty("--artifact-width", Math.max(300, Math.min(900, shellState.artifactPanel.width)) + "px");
  scheduleArtifactDocumentPreviewResize();
  renderArtifactPanelRail();
  const pinButton = document.getElementById("artifact-pin");
  if (pinButton) {
    pinButton.classList.toggle("active", Boolean(shellState.artifactPanel.pinned));
    pinButton.setAttribute("aria-label", shellState.artifactPanel.pinned ? "Unpin artifact panel" : "Pin artifact panel");
    pinButton.title = shellState.artifactPanel.pinned ? "Unpin panel" : "Pin panel";
  }
  const collapseButton = document.getElementById("artifact-collapse");
  if (collapseButton) {
    collapseButton.innerHTML = "<i class='fa-solid fa-columns' aria-hidden='true'></i>";
    collapseButton.setAttribute("aria-label", "Collapse artifact panel");
    collapseButton.title = "Collapse panel";
  }
}

function isArtifactInspectorAvailable() {
  if (shellState.view !== "chat") {
    return false;
  }
  const session = shellState.conversation && shellState.conversation.session
    ? shellState.conversation.session
    : typeof findConversationSession === "function"
      ? findConversationSession(shellState.conversationId)
      : null;
  if (!session) {
    return false;
  }
  if (typeof isGeneralConversationSession === "function" && isGeneralConversationSession(session)) {
    return false;
  }
  if (typeof isResearchProjectSession === "function" && isResearchProjectSession(session)) {
    return false;
  }
  const kind = typeof conversationProjectKind === "function" ? conversationProjectKind(session) : session.projectKind || "standard";
  return kind === "standard";
}

function renderArtifactPanelRail() {
  const button = document.getElementById("artifact-rail-open");
  if (!button) {
    return;
  }
  const runIds = visibleInspectorRunIds();
  const activeCount = runIds.filter(function(runId) {
    const workspace = shellState.workspaceByRunId && shellState.workspaceByRunId[runId] ? shellState.workspaceByRunId[runId] : null;
    const run = workspace && workspace.run ? workspace.run : linkedRunById(runId);
    const status = run && run.status ? run.status : "";
    return status && !isTerminalRunStatus(status);
  }).length;
  button.title = activeCount > 0 ? "Open inspector (" + activeCount + " active)" : "Open inspector";
  const agentButton = document.querySelector("[data-artifact-rail-mode='agent']");
  if (agentButton) {
    const runId = currentInspectorRunId();
    const session = runId ? latestInspectorTaskSession(runId) : null;
    agentButton.title = session ? "Open latest agent work" : "Agent work";
  }
  const contextButton = document.querySelector("[data-artifact-rail-mode='context']");
  if (contextButton) {
    const session = typeof projectContextPanelSession === "function" ? projectContextPanelSession() : null;
    const docs = typeof projectContextDocumentsForSession === "function" ? projectContextDocumentsForSession(session) : [];
    const unseen = typeof projectContextPanelUnseenDocumentCount === "function" ? projectContextPanelUnseenDocumentCount() : docs.length;
    contextButton.title = unseen > 0
      ? "Project context updated (" + unseen + ")"
      : docs.length
        ? "Project context (" + docs.length + ")"
        : "Project context";
  }
  setArtifactRailBadge("artifact-rail-context-count", typeof projectContextPanelUnseenDocumentCount === "function" ? projectContextPanelUnseenDocumentCount() : 0);
  setArtifactRailBadge("artifact-rail-agent-count", artifactRailNotificationCount(["failure", "queue", "provider", "system"], { requireAgentSession: true }));
  setArtifactRailBadge("artifact-rail-assets-count", artifactRailNotificationCount(["artifact"], { requireArtifactTarget: true }));
  setArtifactRailBadge("artifact-rail-approvals-count", artifactRailApprovalNotificationCount());
}

function setArtifactRailBadge(id, count) {
  const badge = document.getElementById(id);
  const value = Number(count || 0);
  if (!badge) {
    return;
  }
  badge.hidden = value <= 0;
  badge.classList.toggle("dot", value === 1);
  badge.textContent = value > 1 ? String(Math.min(value, 99)) : "";
}

function artifactRailNotificationCount(categories, options) {
  const accepted = new Set(categories || []);
  const inbox = shellState.notificationInbox || {};
  const notifications = Array.isArray(inbox.notifications) ? inbox.notifications : [];
  const visibleRunIds = new Set(visibleInspectorRunIds());
  const requireArtifactTarget = Boolean(options && options.requireArtifactTarget);
  const requireAgentSession = Boolean(options && options.requireAgentSession);
  return notifications.filter(function(notification) {
    return notification &&
      accepted.has(notification.category || "") &&
      notification.status === "unread" &&
      artifactRailNotificationIsViewable(notification, visibleRunIds, {
        requireArtifactTarget,
        requireAgentSession
      }) &&
      !artifactRailNotificationStatusHidden(notification.status);
  }).length;
}

function artifactRailApprovalNotificationCount() {
  const visibleRunIds = new Set(visibleInspectorRunIds());
  const workspaceApprovals = visibleInspectorRunIds().flatMap(function(runId) {
    const workspace = shellState.workspaceByRunId && shellState.workspaceByRunId[runId] ? shellState.workspaceByRunId[runId] : null;
    return workspace && !approvalRunIsTerminal(workspace.run) && Array.isArray(workspace.approvals) ? workspace.approvals : [];
  }).filter(function(item) {
    const status = String(item && item.status || "").toLowerCase();
    return status === "pending" || status === "requested" || status === "queued";
  });
  const queue = Array.isArray(shellState.approvalQueue && shellState.approvalQueue.pending)
    ? shellState.approvalQueue.pending
    : [];
  const queueApprovals = queue.filter(function(item) {
    const runId = approvalQueueItemRunId(item);
    return visibleRunIds.size > 0 && runId && visibleRunIds.has(runId) && !approvalRunIsTerminal(item && item.run);
  });
  return Math.max(workspaceApprovals.length, queueApprovals.length);
}

function approvalRunIsTerminal(run) {
  const status = String(run && run.status || "").toLowerCase();
  return status === "completed" || status === "failed" || status === "canceled";
}

function approvalQueueItemRunId(item) {
  return String(
    item && item.approval && item.approval.runId ||
    item && item.run && item.run.id ||
    item && item.runId ||
    ""
  ).trim();
}

function visiblePendingApprovalRunIds() {
  const visibleRunIds = new Set(visibleInspectorRunIds());
  const ids = [];
  const add = function(runId) {
    const id = String(runId || "").trim();
    if (id && visibleRunIds.has(id) && ids.indexOf(id) < 0) {
      ids.push(id);
    }
  };
  visibleRunIds.forEach(function(runId) {
    const workspace = shellState.workspaceByRunId && shellState.workspaceByRunId[runId] ? shellState.workspaceByRunId[runId] : null;
    if (workspace && approvalRunIsTerminal(workspace.run)) {
      return;
    }
    const approvals = workspace && Array.isArray(workspace.approvals) ? workspace.approvals : [];
    if (approvals.some(function(approval) {
      return String(approval && approval.status || "").toLowerCase() === "pending";
    })) {
      add(runId);
    }
  });
  const queue = Array.isArray(shellState.approvalQueue && shellState.approvalQueue.pending)
    ? shellState.approvalQueue.pending
    : [];
  queue.forEach(function(item) {
    const approval = item && item.approval ? item.approval : item;
    if (String(approval && approval.status || "").toLowerCase() === "pending" && !approvalRunIsTerminal(item && item.run)) {
      add(approvalQueueItemRunId(item));
    }
  });
  return ids;
}

function currentInspectorApprovalRunId(preferredRunId) {
  const preferred = String(preferredRunId || "").trim();
  const pendingRunIds = visiblePendingApprovalRunIds();
  if (preferred && pendingRunIds.indexOf(preferred) >= 0) {
    return preferred;
  }
  return pendingRunIds[0] || preferred || currentInspectorRunId();
}

function artifactRailNotificationIsViewable(notification, visibleRunIds, options) {
  const runId = String(notification && notification.runId || "").trim();
  if (!runId || visibleRunIds.size === 0 || !visibleRunIds.has(runId)) {
    return false;
  }
  if (options && options.requireAgentSession && !latestInspectorTaskSession(runId)) {
    return false;
  }
  if (options && options.requireArtifactTarget) {
    const artifactPath = String(notification.relatedId || "").trim();
    return Boolean(artifactPath) && artifactRailRunHasArtifactTarget(runId, artifactPath);
  }
  return true;
}

function artifactRailRunHasArtifactTarget(runId, artifactPath) {
  const artifactIndex = shellState.artifactIndexByRunId && shellState.artifactIndexByRunId[runId] ? shellState.artifactIndexByRunId[runId] : null;
  if (!artifactIndex) {
    return Boolean(artifactPath);
  }
  const artifacts = typeof runPanelArtifactItems === "function" ? runPanelArtifactItems(artifactIndex) : [];
  return artifacts.some(function(artifact) {
    return String(artifact && artifact.path || "") === artifactPath;
  });
}

function artifactRailNotificationStatusHidden(status) {
  if (typeof notificationStatusIsHidden === "function") {
    return notificationStatusIsHidden(status);
  }
  return status === "dismissed" || status === "archived" || status === "deleted";
}

function visibleInspectorRunIds() {
  const ids = [];
  const add = function(runId) {
    const id = String(runId || "").trim();
    if (id && ids.indexOf(id) < 0) {
      ids.push(id);
    }
  };
  const conversationRunIds = activeConversationRunIds();
  if (shellState.artifactPanel.contextRunId && conversationRunIds.has(shellState.artifactPanel.contextRunId)) {
    add(shellState.artifactPanel.contextRunId);
  }
  conversationRunIds.forEach(add);
  return ids;
}

function currentInspectorRunId() {
  const runIds = visibleInspectorRunIds();
  return runIds[0] || "";
}

function currentInspectorWorkspace(runId) {
  const id = runId || currentInspectorRunId();
  return id && shellState.workspaceByRunId && shellState.workspaceByRunId[id] ? shellState.workspaceByRunId[id] : null;
}

function latestInspectorTaskSession(runId) {
  const workspace = currentInspectorWorkspace(runId);
  const sessions = workspace && Array.isArray(workspace.taskSessions) ? workspace.taskSessions : [];
  const normalized = sessions.map(function(item) {
    return item && item.session ? item.session : item;
  }).filter(function(session) {
    return session && session.id;
  });
  if (!normalized.length) {
    return null;
  }
  const active = normalized.filter(function(session) {
    return session.status && !isTerminalRunStatus(session.status);
  });
  const candidates = active.length ? active : normalized;
  return candidates.sort(function(left, right) {
    return new Date(right.updatedAt || right.finishedAt || right.startedAt || right.createdAt || 0).getTime() -
      new Date(left.updatedAt || left.finishedAt || left.startedAt || left.createdAt || 0).getTime();
  })[0] || null;
}

function openEmptyInspectorPane(kicker, title, meta, bodyHtml) {
  shellState.artifactPanel.open = true;
  shellState.artifactPanel.view = shellState.view;
  applyPanelState();
  document.querySelector(".panel-kicker").textContent = kicker;
  document.getElementById("artifact-panel-title").textContent = title;
  renderArtifactPanelTabs();
  document.getElementById("artifact-panel-meta").textContent = meta;
  document.getElementById("artifact-panel-content").innerHTML = bodyHtml;
}

async function openCollapsedArtifactPanel(mode) {
  const requestedMode = mode || "run";
  const runId = currentInspectorRunId();
  if (requestedMode === "context") {
    if (typeof openProjectContextInspectorPanel === "function") {
      openProjectContextInspectorPanel();
      return;
    }
    openEmptyInspectorPane(
      "Project",
      "Project context",
      "Context is unavailable.",
      "<p class='muted'>Project context could not be loaded for this session.</p>"
    );
    return;
  }
  if (requestedMode === "agent") {
    const session = runId ? latestInspectorTaskSession(runId) : null;
    if (session && typeof openTaskSessionPanel === "function") {
      void openTaskSessionPanel(session.id, { tabbed: true, runId: runId });
      return;
    }
    openEmptyInspectorPane(
      "Agent work",
      "Agent work",
      "No agent session selected.",
      "<p class='muted'>This session does not have agent work yet. When a coordinator delegates work, it will appear here.</p>"
    );
    return;
  }
  if (requestedMode === "assets") {
    await openInspectorAssetsPanel(runId);
    return;
  }
  if (requestedMode === "approvals") {
    await openInspectorApprovalsPanel(currentInspectorApprovalRunId(runId));
    return;
  }
  if (runId && typeof openRunPanel === "function") {
    void openRunPanel(runId);
    return;
  }
  openEmptyInspectorPane(
    "Run",
    "Inspector",
    "No active run selected.",
    "<p class='muted'>This session has no run artifacts yet. When agent work starts, it will appear here.</p>"
  );
}

async function openInspectorAssetsPanel(runId) {
  if (!runId) {
    const conversationArtifacts = conversationArtifactItems();
    const body = conversationArtifacts.length
      ? "<section class='detail-row'><span>Session drafts</span><p>These files have not been written to the project repo.</p><div class='panel-file-list'>" + conversationArtifacts.map(function(artifact) {
          return "<button class='panel-file-button' type='button' data-conversation-artifact-path='" + escapeAttr(artifact.path) + "'>" +
            "<strong>" + escapeHtml(artifact.label) + "</strong>" +
            "<small>" + escapeHtml([artifact.kind, "not in repo"].filter(Boolean).join(" · ")) + "</small>" +
          "</button>";
        }).join("") + "</div></section>"
      : "<p class='muted'>This session has no assets yet.</p>";
    openEmptyInspectorPane(
      "Assets",
      conversationArtifacts.length ? "Session drafts" : "Run assets",
      conversationArtifacts.length ? String(conversationArtifacts.length) + " draft file" + (conversationArtifacts.length === 1 ? "" : "s") + " - not in repo" : "No run selected.",
      body
    );
    return;
  }
  shellState.artifactPanel.open = true;
  shellState.artifactPanel.view = shellState.view;
  shellState.artifactPanel.contextSessionId = "";
  shellState.artifactPanel.contextRunId = runId;
  shellState.artifactPanel.tabs = [];
  shellState.artifactPanel.activeTabKey = "";
  applyPanelState();
  renderArtifactPanelTabs();
  document.querySelector(".panel-kicker").textContent = "Assets";
  document.getElementById("artifact-panel-title").textContent = "Run assets";
  document.getElementById("artifact-panel-meta").textContent = "Loading assets.";
  document.getElementById("artifact-panel-content").innerHTML = "<p class='muted'>Loading...</p>";
  try {
    const artifactIndex = shellState.artifactIndexByRunId[runId] || await shellRequest("/runs/" + encodeURIComponent(runId) + "/artifact-index");
    shellState.artifactIndexByRunId[runId] = artifactIndex;
    const artifacts = typeof runPanelArtifactItems === "function" ? runPanelArtifactItems(artifactIndex) : [];
    const conversationArtifacts = conversationArtifactItems();
    const groupedList = artifacts.length ? inspectorAssetsGroupedListHtml(runId, artifacts) : "";
    const conversationList = conversationArtifacts.length
      ? "<section class='detail-row'><span>Session drafts</span><p>These files have not been written to the project repo.</p><div class='panel-file-list'>" + conversationArtifacts.map(function(artifact) {
          return "<button class='panel-file-button' type='button' data-conversation-artifact-path='" + escapeAttr(artifact.path) + "'>" +
            "<strong>" + escapeHtml(artifact.label) + "</strong>" +
            "<small>" + escapeHtml([artifact.kind, "not in repo"].filter(Boolean).join(" · ")) + "</small>" +
          "</button>";
        }).join("") + "</div></section>"
      : "";
    document.getElementById("artifact-panel-meta").textContent = artifacts.length || conversationArtifacts.length
      ? String(artifacts.length + conversationArtifacts.length) + " indexed file" + (artifacts.length + conversationArtifacts.length === 1 ? "" : "s")
      : "No assets indexed.";
    document.getElementById("artifact-panel-content").innerHTML = groupedList || conversationList ? groupedList + conversationList : detailRowHtml("Files", "No assets indexed for this session.");
    renderArtifactPanelRail();
  } catch (error) {
    document.getElementById("artifact-panel-meta").textContent = "Unable to load assets.";
    document.getElementById("artifact-panel-content").innerHTML = "<p class='muted'>" + escapeHtml(error.message || "Asset load failed.") + "</p>";
    renderArtifactPanelRail();
  }
}

function inspectorAssetsGroupedListHtml(runId, artifacts) {
  const groups = inspectorAssetGroups(artifacts);
  return groups.map(function(group, index) {
    if (!group.items.length) {
      return "";
    }
    const open = index === 0 ? " open" : "";
    return "<details class='asset-file-group'" + open + ">" +
      "<summary><span>" + escapeHtml(group.title) + "</span><strong>" + String(group.items.length) + "</strong><small>" + escapeHtml(group.description) + "</small></summary>" +
      "<div class='panel-file-list'>" + group.items.map(function(artifact) {
        return inspectorAssetFileButtonHtml(runId, artifact);
      }).join("") + "</div>" +
    "</details>";
  }).join("");
}

function inspectorAssetGroups(artifacts) {
  const groups = [
    { key: "outputs", title: "Key outputs", description: "final summaries and reviewable deliverables", items: [] },
    { key: "review", title: "Review evidence", description: "diffs, approvals, validation, and verifier output", items: [] },
    { key: "work", title: "Work files", description: "intermediate agent work and branch context", items: [] },
    { key: "metadata", title: "Run metadata", description: "goal, manifest, policy, and machine-readable run state", items: [] },
    { key: "other", title: "Other files", description: "additional indexed assets", items: [] }
  ];
  const byKey = groups.reduce(function(map, group) {
    map[group.key] = group;
    return map;
  }, {});
  (Array.isArray(artifacts) ? artifacts : []).forEach(function(artifact) {
    byKey[inspectorAssetGroupKey(artifact)].items.push(artifact);
  });
  groups.forEach(function(group) {
    group.items.sort(inspectorAssetPriorityCompare);
  });
  return groups.filter(function(group) {
    return group.items.length > 0;
  });
}

function inspectorAssetGroupKey(artifact) {
  const path = String(artifact && artifact.path || "").toLowerCase();
  const purpose = String(artifact && artifact.purpose || "").toLowerCase();
  const previewType = String(artifact && artifact.previewType || "").toLowerCase();
  if (purpose === "final" && (previewType === "markdown" || path.endsWith(".md") || path.indexOf("summary") >= 0 || path.indexOf("report") >= 0)) {
    return "outputs";
  }
  if (purpose === "approval-bundle" || purpose === "evaluation" || path.indexOf("diff") >= 0 || path.indexOf("validation") >= 0 || path.indexOf("verifier") >= 0 || path.indexOf("evals/") === 0) {
    return "review";
  }
  if (purpose === "run-metadata" || path === "goal.md" || path === "manifest.json" || path.indexOf("policy/") === 0 || path.indexOf("coordinator/") === 0 || path.indexOf("tasks/") === 0) {
    return "metadata";
  }
  if (purpose === "work" || path.indexOf("work/") === 0 || path.indexOf("handoffs/") === 0) {
    return "work";
  }
  if (purpose === "final") {
    return "outputs";
  }
  return "other";
}

function inspectorAssetPriorityCompare(left, right) {
  const leftScore = inspectorAssetPriorityScore(left);
  const rightScore = inspectorAssetPriorityScore(right);
  if (leftScore !== rightScore) {
    return leftScore - rightScore;
  }
  return String(left && left.path || "").localeCompare(String(right && right.path || ""));
}

function inspectorAssetPriorityScore(artifact) {
  const path = String(artifact && artifact.path || "").toLowerCase();
  const purpose = String(artifact && artifact.purpose || "").toLowerCase();
  if (path === "final/summary.md" || path.endsWith("/summary.md")) {
    return 0;
  }
  if (purpose === "final" && path.endsWith(".md")) {
    return 1;
  }
  if (path.indexOf("applied-diff") >= 0) {
    return 2;
  }
  if (path.indexOf("branch-diff") >= 0) {
    return 3;
  }
  if (path.indexOf("validation") >= 0 || path.indexOf("verifier") >= 0) {
    return 4;
  }
  if (path.endsWith(".md")) {
    return 5;
  }
  if (path.endsWith(".patch")) {
    return 6;
  }
  if (path.endsWith(".json")) {
    return 8;
  }
  return 10;
}

function inspectorAssetFileButtonHtml(runId, artifact) {
  const path = artifact && artifact.path ? String(artifact.path) : "";
  return "<button class='panel-file-button' type='button' data-artifact-run-id='" + escapeAttr(runId) + "' data-artifact-path='" + escapeAttr(path) + "'>" +
    "<strong>" + escapeHtml(artifact.label || path.split("/").pop() || path) + "</strong>" +
    "<small>" + escapeHtml([path, artifact.purpose || artifact.previewType || ""].filter(Boolean).join(" · ")) + "</small>" +
  "</button>";
}

function conversationArtifactItems() {
  const conversation = shellState.conversation || {};
  const groups = [
    { items: Array.isArray(conversation.plans) ? conversation.plans : [], kind: "plan" },
    { items: Array.isArray(conversation.designDocs) ? conversation.designDocs : [], kind: "design doc" },
    { items: Array.isArray(conversation.executionGraphs) ? conversation.executionGraphs : [], kind: "execution graph" }
  ];
  const seen = new Set();
  const artifacts = [];
  groups.forEach(function(group) {
    group.items.forEach(function(item) {
      const paths = item && item.references && Array.isArray(item.references.conversationArtifactPaths)
        ? item.references.conversationArtifactPaths
        : [];
      paths.forEach(function(pathname) {
        if (!pathname || pathname.endsWith(".json") || seen.has(pathname)) {
          return;
        }
        seen.add(pathname);
        artifacts.push({
          path: pathname,
          label: pathname.split("/").pop() || pathname,
          kind: group.kind
        });
      });
    });
  });
  return artifacts;
}

async function openInspectorApprovalsPanel(runId) {
  const visibleRunIds = visibleInspectorRunIds();
  const initialRunId = String(runId || "").trim();
  shellState.artifactPanel.open = true;
  shellState.artifactPanel.view = shellState.view;
  shellState.artifactPanel.contextRunId = initialRunId || shellState.artifactPanel.contextRunId || "";
  shellState.artifactPanel.contextSessionId = "";
  const loadingTabKey = approvalPanelTabKey(shellState.artifactPanel.contextRunId || initialRunId || currentInspectorRunId());
  upsertArtifactTab({
    key: loadingTabKey,
    kind: "approvals",
    runId: shellState.artifactPanel.contextRunId || initialRunId || currentInspectorRunId(),
    path: "approvals",
    label: "Approvals",
    loading: true,
    meta: "Loading approvals.",
    bodyHtml: "<p class='muted'>Loading approvals...</p>"
  });
  shellState.artifactPanel.activeTabKey = loadingTabKey;
  openEmptyInspectorPane("Approvals", "Approvals", "Loading approvals.", "<p class='muted'>Loading approvals...</p>");
  try {
    if (typeof refreshApprovalQueue === "function") {
      await refreshApprovalQueue();
    }
    if (typeof refreshRunWorkspace === "function") {
      await Promise.all(visibleRunIds.map(function(id) {
        return refreshRunWorkspace(id);
      }));
    }
  } catch {
    // Render whatever approval state is already available locally.
  }
  const resolvedRunId = currentInspectorApprovalRunId(initialRunId);
  shellState.artifactPanel.contextRunId = resolvedRunId || initialRunId || shellState.artifactPanel.contextRunId || "";
  const workspace = currentInspectorWorkspace(resolvedRunId);
  const workspaceApprovals = workspace && Array.isArray(workspace.approvals) ? workspace.approvals : [];
  const queue = shellState.approvalQueue && Array.isArray(shellState.approvalQueue.pending) ? shellState.approvalQueue.pending : [];
  let approvals = inspectorApprovalEntries(resolvedRunId, workspace, workspaceApprovals, queue);
  if (!approvals.length && resolvedRunId) {
    approvals = inspectorApprovalEntries("", workspace, workspaceApprovals, queue);
  }
  const body = approvals.length
    ? inspectorApprovalPanelBodyHtml(approvals)
    : inspectorEmptyStateHtml("No approval needed", "This session has no active approval request. If an agent asks to write files or perform a reviewed action, it will appear here.");
  const tab = {
    key: approvalPanelTabKey(resolvedRunId || initialRunId || currentInspectorRunId()),
    kind: "approvals",
    runId: resolvedRunId || initialRunId || currentInspectorRunId(),
    path: "approvals",
    label: "Approvals",
    loading: false,
    meta: approvals.length ? String(approvals.length) + " pending" : "No pending approvals.",
    bodyHtml: body
  };
  if (loadingTabKey !== tab.key) {
    shellState.artifactPanel.tabs = (shellState.artifactPanel.tabs || []).filter(function(candidate) {
      return candidate && candidate.key !== loadingTabKey;
    });
  }
  upsertArtifactTab(tab);
  shellState.artifactPanel.activeTabKey = tab.key;
  renderInspectorApprovalsTab(tab);
  renderArtifactPanelRail();
}

function approvalPanelTabKey(runId) {
  return "approvals::" + String(runId || "session");
}

function renderInspectorApprovalsTab(tab) {
  renderArtifactPanelTabs();
  document.querySelector(".panel-kicker").textContent = "Approvals";
  document.getElementById("artifact-panel-title").textContent = "Approvals";
  document.getElementById("artifact-panel-meta").textContent = tab && tab.meta ? tab.meta : "No pending approvals.";
  document.getElementById("artifact-panel-content").innerHTML = tab && tab.bodyHtml
    ? tab.bodyHtml
    : inspectorEmptyStateHtml("No approval needed", "This session has no active approval request.");
}

function refreshOpenApprovalPanel(runId) {
  if (!shellState.artifactPanel.open) {
    return false;
  }
  const tabs = shellState.artifactPanel.tabs || [];
  const activeTab = typeof findActiveArtifactTab === "function" ? findActiveArtifactTab() : null;
  const matchingTabs = tabs.filter(function(tab) {
    return tab && tab.kind === "approvals" && (!runId || tab.runId === runId);
  });
  if (!matchingTabs.length) {
    return activeTab && activeTab.kind === "approvals";
  }
  const queue = shellState.approvalQueue && Array.isArray(shellState.approvalQueue.pending) ? shellState.approvalQueue.pending : [];
  matchingTabs.forEach(function(tab) {
    const workspace = currentInspectorWorkspace(tab.runId);
    const workspaceApprovals = workspace && Array.isArray(workspace.approvals) ? workspace.approvals : [];
    const approvals = inspectorApprovalEntries(tab.runId, workspace, workspaceApprovals, queue);
    tab.meta = approvals.length ? String(approvals.length) + " pending" : "No pending approvals.";
    tab.bodyHtml = approvals.length
      ? inspectorApprovalPanelBodyHtml(approvals)
      : inspectorEmptyStateHtml("No approval needed", "This session has no active approval request. If a reviewed action appears later, this panel will update.");
    tab.loading = false;
  });
  if (activeTab && activeTab.kind === "approvals") {
    const updated = matchingTabs.find(function(tab) {
      return tab.key === activeTab.key;
    }) || activeTab;
    renderInspectorApprovalsTab(updated);
    return true;
  }
  return false;
}

function inspectorApprovalEntries(runId, workspace, workspaceApprovals, queue) {
  const seen = new Set();
  const requestedRunId = String(runId || "").trim();
  const entries = [];
  function addEntry(approval, item) {
    if (!approval || approval.status !== "pending") {
      return;
    }
    const approvalRunId = String(approval.runId || item && item.run && item.run.id || requestedRunId || "").trim();
    if (requestedRunId && approvalRunId && approvalRunId !== requestedRunId) {
      return;
    }
    const entryRun = item && item.run ? item.run : workspace && workspace.run ? workspace.run : null;
    if (approvalRunIsTerminal(entryRun)) {
      return;
    }
    const key = approval.id || approvalRunId + ":" + (approval.actionType || "approval");
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    entries.push({
      approval,
      item,
      run: entryRun,
      runId: approvalRunId
    });
  }
  (Array.isArray(workspaceApprovals) ? workspaceApprovals : []).forEach(function(approval) {
    addEntry(approval, null);
  });
  (Array.isArray(queue) ? queue : []).forEach(function(item) {
    addEntry(item && item.approval ? item.approval : item, item && item.approval ? item : null);
  });
  return entries;
}

function inspectorApprovalPanelBodyHtml(entries) {
  return "<section class='detail-row inspector-approval-panel'><span>Pending</span><div class='inspector-approval-list'>" +
    entries.map(function(entry) {
      const approval = entry.approval || {};
      const run = entry.run || {};
      const runId = entry.runId || approval.runId || run.id || "";
      const runLabel = run.displayName || run.goal || run.id || runId || "Run";
      return "<article class='inspector-approval-item'>" +
        "<header><strong>" + escapeHtml(runLabel) + "</strong><small>" + escapeHtml([approval.actionType || "approval", approval.actionClass || "", approval.reason || ""].filter(Boolean).join(" · ")) + "</small></header>" +
        approvalDecisionCardHtml(approval, runId) +
      "</article>";
    }).join("") +
  "</div></section>";
}

function startArtifactResize(event) {
  event.preventDefault();
  const startX = event.clientX;
  const startWidth = shellState.artifactPanel.width;
  const onMove = function(moveEvent) {
    shellState.artifactPanel.width = Math.max(300, Math.min(900, startWidth + startX - moveEvent.clientX));
    localStorage.setItem("agentHarnessArtifactPanelWidth", String(shellState.artifactPanel.width));
    applyPanelState();
    scheduleArtifactDocumentPreviewResize();
  };
  const onUp = function() {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
}

function runDurationLabel(run) {
  const active = run && (run.status === "running" || run.status === "pending" || run.status === "waiting-for-approval");
  const endAt = active ? new Date().toISOString() : run.updatedAt || run.completedAt || run.finishedAt || new Date().toISOString();
  return formatDuration(timeBetween(run.createdAt, endAt));
}

function sessionElapsedLabel(session, item) {
  const startedAt = sessionStartedAt(session, item);
  if (!startedAt) {
    return "";
  }
  const endAt = session.status === "running"
    ? new Date().toISOString()
    : session.updatedAt || session.completedAt || new Date().toISOString();
  return formatDuration(timeBetween(startedAt, endAt));
}

function sessionStartedAt(session, item) {
  const events = Array.isArray(item && item.eventStream) ? item.eventStream : [];
  const started = events.find(function(event) {
    return event.type === "task_session.started" || event.type === "task.dispatched";
  });
  if (started && started.timestamp) {
    return started.timestamp;
  }
  if (session.status === "planned") {
    return "";
  }
  return session.createdAt || session.updatedAt || "";
}

function timeBetween(start, end) {
  const startTime = Date.parse(start || "");
  const endTime = Date.parse(end || "");
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime < startTime) {
    return 0;
  }
  return endTime - startTime;
}

function formatDuration(milliseconds) {
  const totalSeconds = Math.max(0, Math.round(milliseconds / 1000));
  const totalMinutes = Math.floor(totalSeconds / 60);
  const totalHours = Math.floor(totalMinutes / 60);
  const totalDays = Math.floor(totalHours / 24);
  if (totalDays > 0) {
    return String(totalDays) + "d " + String(totalHours % 24) + "h";
  }
  if (totalHours > 0) {
    return String(totalHours) + "h " + String(totalMinutes % 60) + "m";
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes <= 0) {
    return seconds + "s";
  }
  return minutes + "m " + String(seconds).padStart(2, "0") + "s";
}

function formatTimeOfDay(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });
}

function titleCase(value) {
  return String(value || "")
    .replace(/[-_]+/g, " ")
    .replace(/\\b\\w/g, function(match) {
      return match.toUpperCase();
    });
}

function normalizeMessageContent(content) {
  return String(content)
    .replace(/\\n\\n---\\nResearch response requirements:[\\s\\S]*$/i, "")
    .replace(/^Conversation started:\\s*/i, "")
    .trim();
}

function isConversationStartEvent(event) {
  return String(event.content || "").trim().startsWith("Conversation started:");
}

function autosizeInput(event) {
  const input = event.target;
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 180) + "px";
}

function isChatScrolledNearBottom(log) {
  if (!log) {
    return true;
  }
  return log.scrollHeight - log.scrollTop - log.clientHeight < 96;
}

function isScrollableNearBottom(element) {
  if (!element) {
    return true;
  }
  return element.scrollHeight - element.scrollTop - element.clientHeight < 96;
}

function captureChatScrollSnapshot(log) {
  return captureScrollableSnapshot(log);
}

function captureScrollableSnapshot(element) {
  if (!element) {
    return {
      stickToBottom: true,
      distanceFromBottom: 0
    };
  }
  return {
    stickToBottom: isScrollableNearBottom(element),
    distanceFromBottom: Math.max(0, element.scrollHeight - element.scrollTop - element.clientHeight)
  };
}

function restoreChatScrollSnapshot(log, snapshot) {
  restoreScrollableSnapshot(log, snapshot);
}

function restoreScrollableSnapshot(element, snapshot) {
  if (!element || !snapshot) {
    return;
  }
  if (snapshot.stickToBottom) {
    scrollElementToBottom(element);
    return;
  }
  element.scrollTop = Math.max(0, element.scrollHeight - element.clientHeight - snapshot.distanceFromBottom);
}

function scrollElementToBottom(element) {
  if (!element) {
    return;
  }
  element.scrollTop = element.scrollHeight;
  scheduleScrollElementToBottom(element, 2);
  if (typeof window !== "undefined" && window.setTimeout) {
    window.setTimeout(function() {
      element.scrollTop = element.scrollHeight;
    }, 80);
  }
}

function scheduleScrollElementToBottom(element, remainingFrames) {
  const schedule = typeof window !== "undefined" && window.requestAnimationFrame
    ? window.requestAnimationFrame.bind(window)
    : typeof window !== "undefined" && window.setTimeout
      ? function(callback) { return window.setTimeout(callback, 0); }
      : null;
  if (!schedule || !remainingFrames) {
    return;
  }
  schedule(function() {
    element.scrollTop = element.scrollHeight;
    scheduleScrollElementToBottom(element, remainingFrames - 1);
  });
}

function hasTextSelectionInside(element) {
  if (!element || !window.getSelection) {
    return false;
  }
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
    return false;
  }
  const anchor = selection.anchorNode;
  const focus = selection.focusNode;
  return Boolean((anchor && element.contains(anchor)) || (focus && element.contains(focus)));
}

function isChatSelectionProtected(log) {
  return Date.now() < shellState.chat.selectionGuardUntil || hasTextSelectionInside(log);
}

function isAgentChatSelectionProtected(element) {
  return Date.now() < shellState.agentChat.selectionGuardUntil || hasTextSelectionInside(element);
}

function protectChatSelectionGesture() {
  shellState.chat.selectionGuardUntil = Date.now() + 1200;
  window.setTimeout(function() {
    if (Date.now() >= shellState.chat.selectionGuardUntil && !hasTextSelectionInside(document.getElementById("chat-log"))) {
      shellState.chat.selectionGuardUntil = 0;
    }
  }, 1250);
}

function protectAgentChatSelectionGesture() {
  shellState.agentChat.selectionGuardUntil = Date.now() + 1200;
  window.setTimeout(function() {
    const overlay = document.getElementById("agent-chat-overlay");
    const body = overlay ? overlay.querySelector(".agent-chat-messages") : null;
    if (Date.now() >= shellState.agentChat.selectionGuardUntil && !hasTextSelectionInside(body)) {
      shellState.agentChat.selectionGuardUntil = 0;
    }
  }, 1250);
}

function handleChatScroll() {
  const log = document.getElementById("chat-log");
  if (isChatScrolledNearBottom(log)) {
    shellState.chat.pendingLatest = false;
    updateChatJumpLatest(false);
  }
}

function handleAgentChatScroll(event) {
  if (isScrollableNearBottom(event.currentTarget)) {
    shellState.agentChat.pendingLatest = false;
    updateAgentChatJumpLatest(false);
  }
}

function updateChatJumpLatest(visible) {
  const button = document.getElementById("chat-jump-latest");
  if (button) {
    button.hidden = !visible;
  }
}

function scrollChatToLatest() {
  const log = document.getElementById("chat-log");
  if (log) {
    log.scrollTop = log.scrollHeight;
  }
  shellState.chat.selectionGuardUntil = 0;
  shellState.chat.pendingLatest = false;
  updateChatJumpLatest(false);
}

function updateAgentChatJumpLatest(visible) {
  const overlay = document.getElementById("agent-chat-overlay");
  const button = overlay ? overlay.querySelector("[data-agent-chat-jump-latest]") : null;
  if (button) {
    button.hidden = !visible;
  }
}

function scrollAgentChatToLatest() {
  const overlay = document.getElementById("agent-chat-overlay");
  const body = overlay ? overlay.querySelector(".agent-chat-messages") : null;
  if (body) {
    body.scrollTop = body.scrollHeight;
  }
  shellState.agentChat.selectionGuardUntil = 0;
  shellState.agentChat.pendingLatest = false;
  updateAgentChatJumpLatest(false);
}

function focusComposerWithoutScrolling() {
  const input = document.getElementById("chat-input");
  if (!input) {
    return;
  }
  try {
    input.focus({ preventScroll: true });
  } catch {
    input.focus();
  }
}

function restoreComposerFocus(previousActiveElement) {
  const input = document.getElementById("chat-input");
  const sendButton = document.getElementById("send-button");
  const currentActiveElement = document.activeElement;
  const focusIsStillInComposer = currentActiveElement === input || currentActiveElement === sendButton || currentActiveElement === document.body;
  if ((previousActiveElement === input || previousActiveElement === sendButton) && focusIsStillInComposer) {
    focusComposerWithoutScrolling();
  }
}

function excerptMarkdown(content, limit) {
  const normalized = String(content || "").trim();
  if (normalized.length <= limit) {
    return normalized;
  }
  const excerpt = normalized.slice(0, limit);
  const lastBreak = Math.max(excerpt.lastIndexOf("\\n## "), excerpt.lastIndexOf("\\n- "), excerpt.lastIndexOf("\\n\\n"));
  const trimmed = excerpt.slice(0, lastBreak > 800 ? lastBreak : limit).trim();
  return trimmed + "\\n\\n_Excerpt shown. Open the result file for the full output._";
}

function renderMarkdown(content) {
  const lines = content.split("\\n");
  const fence = String.fromCharCode(96) + String.fromCharCode(96) + String.fromCharCode(96);
  const html = [];
  let inList = false;
  let inCode = false;
  let codeLines = [];
  lines.forEach(function(line) {
    if (line.trim().indexOf(fence) === 0) {
      if (inCode) {
        html.push("<pre class='code-block'>" + escapeHtml(codeLines.join("\\n")) + "</pre>");
        codeLines = [];
        inCode = false;
      } else {
        if (inList) {
          html.push("</ul>");
          inList = false;
        }
        inCode = true;
      }
      return;
    }
    if (inCode) {
      codeLines.push(line);
      return;
    }
    if (line.indexOf("### ") === 0) {
      if (inList) { html.push("</ul>"); inList = false; }
      html.push("<h3>" + inlineMarkdown(line.slice(4)) + "</h3>");
    } else if (line.indexOf("## ") === 0) {
      if (inList) { html.push("</ul>"); inList = false; }
      html.push("<h2>" + inlineMarkdown(line.slice(3)) + "</h2>");
    } else if (line.indexOf("# ") === 0) {
      if (inList) { html.push("</ul>"); inList = false; }
      html.push("<h1>" + inlineMarkdown(line.slice(2)) + "</h1>");
    } else if (line.indexOf("- ") === 0) {
      if (!inList) {
        html.push("<ul>");
        inList = true;
      }
      html.push("<li>" + inlineMarkdown(line.slice(2)) + "</li>");
    } else if (line.trim().length === 0) {
      if (inList) {
        html.push("</ul>");
        inList = false;
      }
    } else {
      if (inList) { html.push("</ul>"); inList = false; }
      html.push("<p>" + inlineMarkdown(line) + "</p>");
    }
  });
  if (inCode) {
    html.push("<pre class='code-block'>" + escapeHtml(codeLines.join("\\n")) + "</pre>");
  }
  if (inList) {
    html.push("</ul>");
  }
  return html.join("");
}

function inlineMarkdown(value) {
  const tick = String.fromCharCode(96);
  return escapeHtml(value)
    .replace(/\\[([^\\]]{1,160})\\]\\(([^\\s)]+(?:\\s+&quot;[^&]*&quot;)?)\\)/g, function(match, label, hrefValue) {
      const href = String(hrefValue || "").replace(/&amp;/g, "&").replace(/&quot;.*$/, "").trim();
      if (!isSafeMarkdownLink(href)) {
        return label;
      }
      const target = href.indexOf("http://") === 0 || href.indexOf("https://") === 0 ? " target='_blank' rel='noreferrer'" : "";
      return "<a href='" + escapeAttr(href) + "'" + target + ">" + label + "</a>";
    })
    .replace(/\\*\\*([^*]+)\\*\\*/g, "<strong>$1</strong>")
    .replace(new RegExp(tick + "([^" + tick + "]+)" + tick, "g"), "<code>$1</code>");
}

function isSafeMarkdownLink(href) {
  return /^https?:\\/\\//i.test(href) || /^mailto:/i.test(href) || /^artifact:/i.test(href) || /^#/i.test(href);
}

function prettyJson(content) {
  try {
    return JSON.stringify(JSON.parse(content), null, 2);
  } catch {
    return content;
  }
}

function renderDiff(content) {
  let oldLine = "";
  let newLine = "";
  const rows = content.split("\\n").map(function(line) {
    const hunk = line.match(/^@@\\s+-(\\d+)(?:,\\d+)?\\s+\\+(\\d+)(?:,\\d+)?\\s+@@/);
    if (hunk) {
      oldLine = Number(hunk[1]);
      newLine = Number(hunk[2]);
      return diffRowHtml("hunk", "", "", line);
    }
    if (line.indexOf("diff --git") === 0 || line.indexOf("---") === 0 || line.indexOf("+++") === 0) {
      return diffRowHtml("meta", "", "", line);
    }
    if (line.indexOf("+") === 0) {
      const row = diffRowHtml("added", "", newLine, line);
      if (newLine !== "") {
        newLine += 1;
      }
      return row;
    }
    if (line.indexOf("-") === 0) {
      const row = diffRowHtml("removed", oldLine, "", line);
      if (oldLine !== "") {
        oldLine += 1;
      }
      return row;
    }
    const row = diffRowHtml("context", oldLine, newLine, line);
    if (oldLine !== "") {
      oldLine += 1;
    }
    if (newLine !== "") {
      newLine += 1;
    }
    return row;
  }).join("");
  return "<div class='code-block language-diff visual-diff' role='table'>" + rows + "</div>";
}

function diffRowHtml(kind, oldLine, newLine, line) {
  return "<div class='diff-row " + escapeAttr(kind) + "' role='row'>" +
    "<span class='diff-line-no old' role='cell'>" + escapeHtml(oldLine === "" ? "" : String(oldLine)) + "</span>" +
    "<span class='diff-line-no new' role='cell'>" + escapeHtml(newLine === "" ? "" : String(newLine)) + "</span>" +
    "<code role='cell'>" + escapeHtml(line || " ") + "</code>" +
  "</div>";
}

function highlightJson(content) {
  return escapeHtml(content)
    .replace(/(&quot;[^&]*?&quot;)(\\s*:)/g, "<span class='syntax-keyword'>$1</span>$2")
    .replace(/(:\\s*)(&quot;[^&]*?&quot;)/g, "$1<span class='syntax-string'>$2</span>")
    .replace(/\\b(-?\\d+(?:\\.\\d+)?)\\b/g, "<span class='syntax-number'>$1</span>");
}

function highlightCode(content, pathname) {
  const escaped = escapeHtml(content);
  if (/\\.(ts|tsx|js|jsx|mjs|cjs|html|css)$/.test(pathname)) {
    const tick = String.fromCharCode(96);
    return escaped
      .replace(/(\\/\\/.*)$/gm, "<span class='syntax-comment'>$1</span>")
      .replace(new RegExp("(&quot;.*?&quot;|'.*?'|" + tick + ".*?" + tick + ")", "g"), "<span class='syntax-string'>$1</span>")
      .replace(/\\b(const|let|var|function|return|if|else|for|while|class|interface|type|import|export|from|async|await|try|catch|new)\\b/g, "<span class='syntax-keyword'>$1</span>");
  }
  return escaped;
}

function inferPreviewType(pathname) {
  if (isImageArtifactPath(pathname)) {
    return "image";
  }
  if (isDownloadOnlyArtifactPath(pathname)) {
    return "binary";
  }
  if (pathname.endsWith(".md") || pathname.endsWith(".markdown")) {
    return "markdown";
  }
  if (pathname.endsWith(".json")) {
    return "json";
  }
  if (pathname.endsWith(".patch") || pathname.endsWith(".diff")) {
    return "patch";
  }
  return "text";
}

function isImageArtifactPath(pathname) {
  return /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(pathname || "");
}

function isDownloadOnlyArtifactPath(pathname) {
  return /\.(pptx|docx|xlsx|pdf|zip)$/i.test(pathname || "");
}

function isPdfArtifactPath(pathname) {
  return /\.pdf$/i.test(pathname || "");
}

function languageClass(pathname) {
  const extension = pathname.split(".").pop() || "text";
  return "language-" + extension.replace(/[^a-z0-9_-]/gi, "").toLowerCase();
}

function closeOpenProjectMenus(except) {
  document.querySelectorAll(".project-menu[open]").forEach(function(menu) {
    if (!except || menu !== except) {
      menu.removeAttribute("open");
    }
  });
  if (typeof shellState !== "undefined") {
    shellState.openProjectMenuPath = except && except.dataset ? except.dataset.projectMenuPath || "" : "";
  }
}

async function shellRequest(path, options) {
  const headers = Object.assign({}, options && options.headers ? options.headers : {});
  const method = String(options && options.method ? options.method : "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    headers["x-aegis-local-ui"] = "1";
  }
  if (shellState.authToken) {
    headers.authorization = "Bearer " + shellState.authToken;
  }
  const response = await fetch(path, Object.assign({}, options || {}, { headers }));
  if (!response.ok) {
    let message = "Request failed with status " + response.status;
    try {
      const payload = await response.json();
      message = payload.error || message;
    } catch {
      // Keep status fallback.
    }
    throw new Error(message);
  }
  return response.json();
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/'/g, "&#39;");
}

function cssEscapeAttr(value) {
  const raw = String(value || "");
  if (window.CSS && typeof window.CSS.escape === "function") {
    return window.CSS.escape(raw);
  }
  return raw.replace(/[^a-zA-Z0-9_-]/g, "\\\\$&");
}

function openShellConfirmOverlay(options) {
  return new Promise(function(resolve) {
    const overlay = ensureShellDialogOverlay();
    const title = options && options.title ? String(options.title) : "Confirm action";
    const message = options && options.message ? String(options.message) : "";
    const confirmLabel = options && options.confirmLabel ? String(options.confirmLabel) : "Confirm";
    const cancelLabel = options && options.cancelLabel ? String(options.cancelLabel) : "Cancel";
    const danger = Boolean(options && options.danger);
    const settingsStyle = Boolean(options && options.settingsStyle);
    overlay.innerHTML = "<section class='shell-dialog-card" + (settingsStyle ? " settings-text-dialog" : "") +
      "' role='dialog' aria-modal='true' aria-label='" + escapeAttr(title) + "'>" +
      "<header><div>" + (settingsStyle ? "" : "<p>Confirmation</p>") + "<h3>" + escapeHtml(title) + "</h3></div><button class='panel-icon' type='button' data-shell-dialog-cancel aria-label='Close'>&times;</button></header>" +
      (message ? "<p class='shell-dialog-message'>" + escapeHtml(message) + "</p>" : "") +
      "<footer><button type='button'" + (settingsStyle ? " class='settings-secondary-button'" : "") + " data-shell-dialog-cancel>" +
      escapeHtml(cancelLabel) + "</button><button type='button' class='" + (settingsStyle ? "settings-save-button" : "primary-button") +
      (danger ? " danger" : "") + "' data-shell-dialog-confirm>" + escapeHtml(confirmLabel) + "</button></footer>" +
    "</section>";
    openShellDialogOverlay(overlay, resolve, options?.confirmValue === true);
  });
}

function openShellTextOverlay(options) {
  return new Promise(function(resolve) {
    const overlay = ensureShellDialogOverlay();
    const title = options && options.title ? String(options.title) : "Add details";
    const message = options && options.message ? String(options.message) : "";
    const label = options && options.label ? String(options.label) : "Details";
    const placeholder = options && options.placeholder ? String(options.placeholder) : "";
    const defaultValue = options && options.defaultValue ? String(options.defaultValue) : "";
    const confirmLabel = options && options.confirmLabel ? String(options.confirmLabel) : "Continue";
    const cancelLabel = options && options.cancelLabel ? String(options.cancelLabel) : "Cancel";
    const required = options && options.required !== false;
    const multiline = Boolean(options && options.multiline);
    const settingsStyle = Boolean(options && options.settingsStyle);
    const control = multiline
      ? "<textarea name='value' rows='4' placeholder='" + escapeAttr(placeholder) + "'" + (required ? " required" : "") + ">" + escapeHtml(defaultValue) + "</textarea>"
      : "<input name='value' value='" + escapeAttr(defaultValue) + "' placeholder='" + escapeAttr(placeholder) + "'" + (required ? " required" : "") + ">";
    overlay.innerHTML = "<form class='shell-dialog-card" + (settingsStyle ? " settings-text-dialog" : "") +
      "' role='dialog' aria-modal='true' aria-label='" + escapeAttr(title) + "' data-shell-dialog-text-form>" +
      "<header><div>" + (settingsStyle ? "" : "<p>Input required</p>") + "<h3>" + escapeHtml(title) + "</h3></div><button class='panel-icon' type='button' data-shell-dialog-cancel aria-label='Close'>&times;</button></header>" +
      (message ? "<p class='shell-dialog-message'>" + escapeHtml(message) + "</p>" : "") +
      "<label class='shell-dialog-field'><span>" + escapeHtml(label) + "</span>" + control + "</label>" +
      "<footer><button type='button'" + (settingsStyle ? " class='settings-secondary-button'" : "") + " data-shell-dialog-cancel>" +
      escapeHtml(cancelLabel) + "</button><button type='submit' class='" + (settingsStyle ? "settings-save-button" : "primary-button") +
      "'>" + escapeHtml(confirmLabel) + "</button></footer>" +
    "</form>";
    openShellDialogOverlay(overlay, function(value) {
      resolve(value);
    }, null);
  });
}

function ensureShellDialogOverlay() {
  let overlay = document.getElementById("shell-dialog-overlay");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "shell-dialog-overlay";
    overlay.className = "shell-dialog-overlay";
    overlay.hidden = true;
    document.body.appendChild(overlay);
  }
  return overlay;
}

function openShellDialogOverlay(overlay, resolve, confirmValue) {
  let resolved = false;
  function finish(value) {
    if (resolved) {
      return;
    }
    resolved = true;
    overlay.hidden = true;
    overlay.innerHTML = "";
    resolve(value);
  }
  overlay.hidden = false;
  const cancelButtons = overlay.querySelectorAll("[data-shell-dialog-cancel]");
  cancelButtons.forEach(function(button) {
    button.addEventListener("click", function() {
      finish(confirmValue === null ? null : false);
    });
  });
  const confirmButton = overlay.querySelector("[data-shell-dialog-confirm]");
  if (confirmButton) {
    confirmButton.addEventListener("click", function() {
      finish(confirmValue);
    });
  }
  const form = overlay.querySelector("[data-shell-dialog-text-form]");
  if (form) {
    form.addEventListener("submit", function(event) {
      event.preventDefault();
      const field = form.querySelector("[name='value']");
      const value = field ? String(field.value || "").trim() : "";
      if (!value && field && field.hasAttribute("required")) {
        field.focus();
        return;
      }
      finish(value);
    });
  }
  overlay.addEventListener("click", function(event) {
    if (event.target === overlay) {
      finish(confirmValue === null ? null : false);
    }
  }, { once: true });
  const focusTarget = overlay.querySelector("textarea, input, [data-shell-dialog-confirm], [data-shell-dialog-cancel]");
  if (focusTarget && typeof focusTarget.focus === "function") {
    focusTarget.focus();
  }
}

function formatBytes(value) {
  const bytes = Number(value || 0);
  if (bytes < 1024) {
    return String(bytes) + " B";
  }
  if (bytes < 1024 * 1024) {
    return (bytes / 1024).toFixed(1) + " KB";
  }
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}`;
