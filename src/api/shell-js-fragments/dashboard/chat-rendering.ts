export const SHELL_CHAT_RENDERING_JS = `
var COORDINATOR_AWAITING_RESPONSE_WINDOW_MS = 10 * 60 * 1000;
var COORDINATOR_ACTIVE_TURN_WINDOW_MS = 2 * 60 * 1000;

function removeGeneratedArtifactSectionsFromShellSummary(value) {
  const original = removeLeadingGoalBlockFromShellSummary(value);
  const lines = original.split("\\n");
  const kept = [];
  let skippingArtifactSection = false;
  let removedArtifactSection = false;
  lines.forEach(function(line) {
    const trimmed = line.trim();
    const isArtifactSection = /^(?:#{1,6}\\s+)?(?:agent\\s+artifacts|debug\\s+artifacts|key\\s+artifacts|artifacts|changed\\s+files?|files\\s+changed|modified\\s+files?|updated\\s+files?|updated\\s+files\\s+in\\s+the\\s+repo)\\s*:?$/i.test(trimmed);
    const isNonArtifactSection = /^(?:#{1,6}\\s+\\S|[A-Z][A-Za-z0-9 &/()_-]{1,60}:$)/.test(trimmed);
    if (isArtifactSection) {
      skippingArtifactSection = true;
      removedArtifactSection = true;
      return;
    }
    if (skippingArtifactSection) {
      if (trimmed && isNonArtifactSection && !isArtifactSection) {
        skippingArtifactSection = false;
      } else {
        return;
      }
    }
    kept.push(line);
  });
  return removedArtifactSection ? kept.join("\\n").replace(/\\n{3,}/g, "\\n\\n").trim() : original;
}

function removeLeadingGoalBlockFromShellSummary(value) {
  const original = String(value || "");
  const lines = original.split("\\n");
  let index = 0;
  const prefix = [];
  while (index < lines.length && !String(lines[index] || "").trim()) {
    prefix.push(lines[index]);
    index += 1;
  }
  if (/^#\\s+Final Summary\\s*$/i.test(String(lines[index] || "").trim())) {
    prefix.push(lines[index]);
    index += 1;
    while (index < lines.length && !String(lines[index] || "").trim()) {
      prefix.push(lines[index]);
      index += 1;
    }
  }
  const first = String(lines[index] || "").trim();
  const startsGoalBlock = /^Goal:\\s+/i.test(first) || /^#{1,6}\\s+Goal\\b/i.test(first) || /^Goal:?$/i.test(first);
  if (!startsGoalBlock) {
    return original;
  }
  let afterGoal = index + 1;
  const isInlineGoal = /^Goal:\\s+\\S/i.test(first);
  if (!isInlineGoal) {
    while (afterGoal < lines.length) {
      const trimmed = String(lines[afterGoal] || "").trim();
      if (!trimmed) {
        afterGoal += 1;
        break;
      }
      if (afterGoal > index + 1 && /^#{1,6}\\s+/.test(trimmed)) {
        break;
      }
      afterGoal += 1;
    }
  }
  while (afterGoal < lines.length && !String(lines[afterGoal] || "").trim()) {
    afterGoal += 1;
  }
  return prefix.concat(lines.slice(afterGoal)).join("\\n").replace(/\\n{3,}/g, "\\n\\n").trim();
}

function userFacingCoordinatorText(value) {
  let text = String(value || "");
  if (!text) {
    return "";
  }
  return text
    .replace(/\\b[Tt]he coordinator is\\b/g, "I'm")
    .replace(/\\b[Tt]he coordinator model\\b/g, "I")
    .replace(/\\b[Rr]ead-only planning-context inspection should stay in the coordinator\\b/g, "Read-only planning-context inspection should stay here")
    .replace(/\\bAction plan\\b/g, "Plan")
    .replace(/\\baction plan\\b/g, "plan")
    .replace(/\\b[Cc]oordinator action plan\\b/g, "Plan")
    .replace(/\\b[Cc]oordinator plan\\b/g, "Plan")
    .replace(/\\b[Cc]oordinator turn\\b/g, "Turn")
    .replace(/\\b[Cc]oordinator timeline\\b/g, "Timeline")
    .replace(/\\b[Cc]oordinator event\\b/g, "Update")
    .replace(/\\b[Cc]oordinator report\\b/g, "Report")
    .replace(/\\b[Cc]oordinator model\\b/g, "I")
    .replace(/\\bUser message appears\\b/g, "Your message appears")
    .replace(/\\buser message appears\\b/g, "your message appears")
    .replace(/\\bcoordinator-plan-create\\b/g, "plan-create")
    .replace(/\\bcoordinator-plan-update\\b/g, "plan-update")
    .replace(/\\bcoordinator-plan-delegate\\b/g, "plan-delegate")
    .replace(/\\b[Tt]he coordinator\\b/g, "I")
    .replace(/\\b[Cc]oordinator\\b(?=\\s+(?:is|am|was|will|can|should|found|checked|inspected|created|queued|reported|completed|failed|needs|has|had)\\b)/g, "I")
    .replace(/\\b[Rr]ead-only planning-context inspection should stay in I\\b/g, "Read-only planning-context inspection should stay here")
    .replace(/\\bcoordinator action plan\\b/g, "plan")
    .replace(/\\bcoordinator planning\\b/g, "planning")
    .replace(/\\bcoordinator error\\b/g, "planning error");
}

function coordinatorTurnToolResultLabel(result) {
  const name = String((result && (result.name || result.tool)) || "tool");
  const status = String((result && result.status) || "");
  const summary = String((result && result.summary) || "");
  const diagnostic = [
    summary,
    result && result.error,
    result && result.output,
    result && result.content ? JSON.stringify(result.content) : ""
  ].map(function(value) {
    return String(value || "");
  }).join("\\n");
  if ((name === "workspace.gitStatus" || name === "workspace.gitDiff") && /not a git repository/i.test(diagnostic)) {
    return {
      status: "info",
      summary: name === "workspace.gitStatus"
        ? "Git status is not applicable for this non-git project."
        : "Workspace diff is not applicable for this non-git project."
    };
  }
  return {
    status,
    summary: userFacingCoordinatorText(summary)
  };
}

async function refreshRunWorkspacesForConversation() {
  const events = shellState.conversation && shellState.conversation.events ? shellState.conversation.events : [];
  const session = shellState.conversation && shellState.conversation.session ? shellState.conversation.session : null;
  const runIds = Array.from(new Set(events.map(function(event) {
    return event.runId || "";
  }).concat(session && session.activeRunId ? [session.activeRunId] : []).filter(Boolean)));
  await Promise.all(runIds.map(refreshRunWorkspace));
}

async function refreshRunWorkspace(runId) {
  try {
    const workspace = await shellRequest("/runs/" + encodeURIComponent(runId) + "/workspace");
    markRunWorkspaceAvailable(runId);
    shellState.workspaceByRunId[runId] = workspace;
    await refreshPrimaryResultForRun(runId, workspace);
    return workspace;
  } catch {
    markRunWorkspaceMissing(runId);
    // Keep the conversation usable even if a run was deleted or has stale state.
    return null;
  }
}

function markRunWorkspaceAvailable(runId) {
  const id = String(runId || "").trim();
  if (!id) {
    return;
  }
  shellState.missingRunIds = (shellState.missingRunIds || []).filter(function(candidate) {
    return candidate !== id;
  });
}

function markRunWorkspaceMissing(runId) {
  const id = String(runId || "").trim();
  if (!id) {
    return;
  }
  if (shellState.workspaceByRunId) {
    delete shellState.workspaceByRunId[id];
  }
  if (shellState.primaryResultByRunId) {
    delete shellState.primaryResultByRunId[id];
  }
  shellState.missingRunIds = uniqueStringList([id].concat(shellState.missingRunIds || [])).slice(0, 500);
}

function scheduleRunDomRefresh(runId, delay) {
  if (!runId) {
    return;
  }
  const timers = shellState.eventStream.runRefreshTimers;
  if (timers[runId]) {
    window.clearTimeout(timers[runId]);
  }
  timers[runId] = window.setTimeout(function() {
    delete timers[runId];
    void refreshRunDom(runId);
  }, delay);
}

async function refreshActiveRunDom() {
  const workspaces = Object.values(shellState.workspaceByRunId || {});
  const runIds = workspaces.map(function(workspace) {
    return workspace && workspace.run ? workspace.run.id : "";
  }).filter(function(runId) {
    const run = linkedRunById(runId);
    const status = run && run.status ? run.status : "";
    return runId && status && !isTerminalRunStatus(status);
  });
  await Promise.all(Array.from(new Set(runIds)).map(refreshRunDom));
  scheduleActiveRunRefresh();
}

async function refreshRunDom(runId) {
  if (!runId) {
    return;
  }
  if (isChatSelectionProtected(document.getElementById("chat-log")) && !chatHasPendingOutboundMessage()) {
    shellState.chat.pendingLatest = true;
    updateChatJumpLatest(true);
    return;
  }
  const previousStatus = shellState.workspaceByRunId[runId] && shellState.workspaceByRunId[runId].run
    ? shellState.workspaceByRunId[runId].run.status
    : "";
  await Promise.all([
    refreshRunWorkspace(runId),
    refreshCommandCenterSnapshot(),
    refreshApprovalQueue()
  ]);
  await refreshOpenTaskSessionPanel(runId);
  patchRunDom(runId);
  if (shellState.agentChat.sessionId && taskSessionBelongsToRun(shellState.agentChat.sessionId, runId)) {
    await refreshAgentChatOverlay(false);
  }
  const nextStatus = shellState.workspaceByRunId[runId] && shellState.workspaceByRunId[runId].run
    ? shellState.workspaceByRunId[runId].run.status
    : "";
  if (previousStatus !== nextStatus && isTerminalRunStatus(nextStatus)) {
    void refreshShellState();
  }
  scheduleActiveRunRefresh();
}

async function refreshOpenTaskSessionPanel(runId) {
  const sessionId = shellState.artifactPanel.contextSessionId;
  if (!shellState.artifactPanel.open || !runId) {
    return;
  }
  if (!sessionId && shellState.artifactPanel.contextRunId === runId) {
    if (typeof refreshOpenApprovalPanel === "function" && refreshOpenApprovalPanel(runId)) {
      return;
    }
    const activeTab = typeof findActiveArtifactTab === "function" ? findActiveArtifactTab() : null;
    if (activeTab) {
      return;
    }
    if (artifactPanelIsInteractionProtected()) {
      return;
    }
    const workspace = shellState.workspaceByRunId && shellState.workspaceByRunId[runId] ? shellState.workspaceByRunId[runId] : null;
    if (workspace && typeof renderRunPanel === "function") {
      renderRunPanel(runId, workspace, shellState.artifactIndexByRunId[runId] || workspace.artifacts || {}, {});
    }
    return;
  }
  if (!sessionId || !taskSessionBelongsToRun(sessionId, runId)) {
    return;
  }
  const activeTab = typeof findActiveArtifactTab === "function" ? findActiveArtifactTab() : null;
  if (activeTab) {
    return;
  }
  if (artifactPanelIsInteractionProtected()) {
    return;
  }
  try {
    const details = await shellRequest("/task-sessions/" + encodeURIComponent(sessionId));
    shellState.taskSessionDetailsById[sessionId] = details;
    renderTaskSessionPanel(details);
  } catch {
    // Keep the existing panel content if the session refresh fails.
  }
}

function artifactPanelHasInteractiveFocus() {
  const panel = document.getElementById("artifact-panel");
  const active = document.activeElement;
  if (!panel || !active || !panel.contains(active)) {
    return false;
  }
  return Boolean(active.closest("input, textarea, select, button, [contenteditable='true']"));
}

function artifactPanelIsInteractionProtected() {
  const panelState = shellState.artifactPanel || {};
  if (panelState.hovered) {
    return true;
  }
  const lastInteractionAt = Number(panelState.lastInteractionAt || 0);
  if (lastInteractionAt && Date.now() - lastInteractionAt < 5000) {
    return true;
  }
  return artifactPanelHasInteractiveFocus();
}

async function refreshCommandCenterSnapshot() {
  try {
    shellState.commandCenter = await shellRequest("/coordinator/command-center");
    indexCommandCenterRunWorkspaces();
  } catch {
    // Run cards can still update from workspace data without the command-center rollup.
  }
}

function indexCommandCenterRunWorkspaces() {
  const rows = shellState.commandCenter && Array.isArray(shellState.commandCenter.activeRuns)
    ? shellState.commandCenter.activeRuns
    : [];
  rows.forEach(function(row) {
    const run = row && row.run ? row.run : row;
    if (!run || !run.id) {
      return;
    }
    const existing = shellState.workspaceByRunId && shellState.workspaceByRunId[run.id] ? shellState.workspaceByRunId[run.id] : {};
    shellState.workspaceByRunId[run.id] = Object.assign({}, existing, {
      run,
      jobs: Array.isArray(row && row.jobs) ? row.jobs : existing.jobs || [],
      approvals: Array.isArray(row && row.approvals) ? row.approvals : existing.approvals || [],
      artifacts: Array.isArray(row && row.artifacts) ? row.artifacts : existing.artifacts || []
    });
  });
}

async function refreshApprovalQueue() {
  try {
    shellState.approvalQueue = await shellRequest("/approvals/queue");
  } catch {
    shellState.approvalQueue = shellState.approvalQueue || { pending: [], pendingCount: 0 };
  }
}

async function refreshNotificationInbox() {
  try {
    const results = await Promise.all([
      shellRequest("/notifications"),
      typeof loadWorkflowLibraryFromServer === "function"
        ? loadWorkflowLibraryFromServer().catch(function() { return null; })
        : Promise.resolve(null)
    ]);
    shellState.notificationInbox = results[0];
    if (Array.isArray(results[1])) {
      shellState.settings.workflowBuilder.library = results[1];
    }
  } catch {
    shellState.notificationInbox = shellState.notificationInbox || { unreadCount: 0, criticalCount: 0, notifications: [] };
  }
}

async function refreshConversationSummaryOnly() {
  if (!shellState.conversationId) {
    return;
  }
  try {
    const conversations = await shellRequest("/coordinator/conversations");
    shellState.conversations = conversations;
    renderSessionList();
  } catch {
    // Session list freshness is non-critical during active run rendering.
  }
}

async function refreshCoordinatorTurns(conversationId) {
  if (!conversationId) {
    return;
  }
  try {
    shellState.coordinatorTurnsByConversationId[conversationId] = await shellRequest("/coordinator/conversations/" + encodeURIComponent(conversationId) + "/turns");
  } catch {
    shellState.coordinatorTurnsByConversationId[conversationId] = shellState.coordinatorTurnsByConversationId[conversationId] || [];
  }
}

function taskSessionBelongsToRun(sessionId, runId) {
  const details = shellState.taskSessionDetailsById[sessionId];
  if (details && details.session && details.session.runId === runId) {
    return true;
  }
  const workspace = shellState.workspaceByRunId[runId];
  const sessions = workspace && Array.isArray(workspace.taskSessions) ? workspace.taskSessions : [];
  return sessions.some(function(item) {
    return item.session && item.session.id === sessionId;
  });
}

function runIsKnownMissing(runId) {
  const id = String(runId || "").trim();
  return Boolean(id && shellState.missingRunIds && shellState.missingRunIds.indexOf(id) >= 0);
}

function patchRunDom(runId) {
  const log = document.getElementById("chat-log");
  if (!log || hasTextSelectionInside(log)) {
    return;
  }
  const session = shellState.conversation && shellState.conversation.session
    ? shellState.conversation.session
    : findConversationSession(shellState.conversationId);
  if (isResearchProjectSession(session)) {
    renderChat();
    return;
  }
  const events = shellState.conversation && shellState.conversation.events ? shellState.conversation.events : [];
  events.filter(function(event) {
    return event.type === "run-link" && (event.runId === runId || conversationDisplayRunId(event.runId) === runId);
  }).forEach(function(event) {
    const displayRunId = conversationDisplayRunId(event.runId);
    const body = log.querySelector("[data-run-message-body-id='" + cssEscapeAttr(event.id || "") + "']");
    const feedback = findRunFeedback(displayRunId);
    if (body && feedback) {
      const turnHtml = shouldSuppressCoordinatorTurnCard(event) ? "" : coordinatorTurnHtml(event);
      const hasFinalSummary = runHasFullSummary(displayRunId);
      const hasWorkstream = !hasFinalSummary && Boolean(agentWorkstreamHtml(displayRunId));
      const omitChangeCard = hasWorkstream || isActiveRunFeedbackStatus(feedback.status);
      body.innerHTML = coordinatorRunLinkBodyHtml(event, displayRunId, feedback, { omitChangeCard }) + turnHtml;
      if (htmlIncludesRunFileChangesCard(body.innerHTML) || feedback.status === "needs-approval") {
        removeStaleRunMessageChangeCards(body.closest ? body.closest("article.message") : null);
      }
    }
  });
  log.querySelectorAll("[data-agent-workstream-run-id='" + cssEscapeAttr(runId) + "']").forEach(function(node) {
    node.outerHTML = agentWorkstreamHtml(runId);
  });
}

function removeStaleRunMessageChangeCards(article) {
  if (!article || !article.children) {
    return;
  }
  Array.from(article.children).forEach(function(child) {
    if (
      child &&
      child.classList &&
      child.classList.contains("run-file-changes") &&
      child.classList.contains("compact-work-summary") &&
      typeof child.remove === "function"
    ) {
      child.remove();
    }
  });
}

async function refreshPrimaryResultForRun(runId, workspace) {
  const artifact = choosePrimaryResultArtifact(workspace);
  if (!artifact || !artifact.path) {
    return;
  }
  const cached = shellState.primaryResultByRunId[runId];
  if (cached && cached.path === artifact.path) {
    return;
  }
  try {
    const result = await shellRequest("/runs/" + encodeURIComponent(runId) + "/artifact?path=" + encodeURIComponent(artifact.path));
    shellState.primaryResultByRunId[runId] = {
      path: artifact.path,
      label: artifact.label || artifact.path,
      content: result.content || ""
    };
  } catch {
    // Artifact previews are a UI enhancement; the run remains inspectable without them.
  }
}

function choosePrimaryResultArtifact(workspace) {
  const artifacts = workspace && workspace.artifacts && Array.isArray(workspace.artifacts.index) ? workspace.artifacts.index : [];
  const markdownArtifacts = artifacts.filter(function(artifact) {
    const path = String(artifact.path || "");
    return !isOperationalArtifactPath(path) && (artifact.previewType === "markdown" || path.endsWith(".md") || path.endsWith(".markdown"));
  });
  if (markdownArtifacts.length === 0) {
    return null;
  }
  return markdownArtifacts.slice().sort(function(left, right) {
    return primaryArtifactScore(right) - primaryArtifactScore(left);
  })[0];
}

function isOperationalArtifactPath(pathname) {
  const normalized = String(pathname || "").toLowerCase();
  return normalized === "coordinator/delegation-plan.md" ||
    normalized === "coordinator/delegation-plan.json" ||
    normalized === "goal.md" ||
    normalized === "workflow.json" ||
    normalized === "manifest.json";
}

function primaryArtifactScore(artifact) {
  const pathname = String(artifact.path || "").toLowerCase();
  const label = String(artifact.label || "").toLowerCase();
  let score = 0;
  if (pathname.indexOf("research/") === 0) {
    score += 180;
  }
  if (pathname.indexOf("memo") >= 0) {
    score += 170;
  }
  if (artifact.purpose === "research-evidence") {
    score += 130;
  }
  if (pathname.indexOf("citation") >= 0 || pathname.indexOf("grounding") >= 0) {
    score += 80;
  }
  if (pathname === "coordinator/delegation-plan.md" || pathname === "coordinator/delegation-plan.json") {
    return -1000;
  }
	  if (pathname.endsWith("implementation.md")) {
	    score += 120;
	  }
  if (pathname.endsWith("reviews/review.md") || pathname.endsWith("/review.md")) {
    score += 230;
  }
  if (pathname === "security/report.md" || pathname === "quality/report.md") {
    score += 245;
  }
  if (artifact.purpose === "security-evidence" || artifact.purpose === "quality-evidence") {
    score += 120;
  }
	  if (artifact.purpose === "final") {
	    score += 260;
	  }
	  if (pathname === "final/summary.md" || pathname.endsWith("/summary.md")) {
	    score += 260;
	  }
  if (pathname.endsWith("/final.md") || pathname.endsWith("final.md") || label.includes("final")) {
    score += 90;
  }
  if (pathname.endsWith("plan.md")) {
    score += 40;
  }
  if (artifact.purpose === "coordinator") {
    score += 40;
  }
  return score;
}

function renderChat() {
  const log = document.getElementById("chat-log");
  if (isChatSelectionProtected(log) && !chatHasPendingOutboundMessage()) {
    shellState.chat.pendingLatest = true;
    updateChatJumpLatest(true);
    return;
  }
  rememberOpenConversationDetails();
  const scrollSnapshot = captureChatScrollSnapshot(log);
  const events = shellState.conversation && shellState.conversation.events ? shellState.conversation.events : [];
  const messages = withPendingConversationMessages(events.filter(isRenderableConversationEvent));
  const forcePendingOutboundLatest = chatShouldForcePendingOutboundLatest();
  const approvalItems = conversationApprovalQueueItems(messages);
  const session = shellState.conversation && shellState.conversation.session
    ? shellState.conversation.session
    : findConversationSession(shellState.conversationId);
  const isResearch = isResearchProjectSession(session);
  updateChatInputPlaceholder(isResearch);
  const chatView = document.getElementById("shell-view-chat");
  if (chatView) {
    chatView.classList.toggle("research-chat-view", Boolean(isResearch));
    chatView.classList.toggle("research-sources-collapsed", Boolean(isResearch && shellState.researchWorkspace.sourcesCollapsed));
    chatView.classList.toggle("research-studio-collapsed", Boolean(isResearch && shellState.researchWorkspace.studioCollapsed));
    if (isResearch && typeof applyResearchWorkspaceSizing === "function") {
      applyResearchWorkspaceSizing();
    }
  }
  log.classList.toggle("research-chat-log", Boolean(isResearch));
  if (isResearch) {
    const researchScrollElement = log.querySelector(".research-center-scroll");
    const researchScrollSnapshot = researchScrollElement
      ? captureScrollableSnapshot(researchScrollElement)
      : scrollSnapshot;
    const renderKey = researchProjectRenderKey(session, messages, approvalItems);
    const hasNewContent = renderKey !== shellState.chat.lastRenderedMessageKey;
    if (!hasNewContent) {
      if (forcePendingOutboundLatest && researchScrollElement) {
        researchScrollElement.scrollTop = researchScrollElement.scrollHeight;
        clearPendingOutboundForceScroll();
      }
      shellState.chat.pendingLatest = false;
      updateChatJumpLatest(!isScrollableNearBottom(researchScrollElement || log));
      renderPlanningInterviewComposer();
      renderChatQueueTray();
      updateComposerActionButton();
      renderComposerGitStatus();
      return;
    }
    log.innerHTML = researchProjectWorkspaceHtml(session, messages, approvalItems);
    shellState.chat.lastRenderedMessageKey = renderKey;
    const nextResearchScrollElement = log.querySelector(".research-center-scroll");
    if (forcePendingOutboundLatest && nextResearchScrollElement) {
      nextResearchScrollElement.scrollTop = nextResearchScrollElement.scrollHeight;
      clearPendingOutboundForceScroll();
    } else if (nextResearchScrollElement) {
      restoreScrollableSnapshot(nextResearchScrollElement, researchScrollSnapshot);
    } else if (forcePendingOutboundLatest) {
      scrollChatToLatest();
      clearPendingOutboundForceScroll();
    } else {
      restoreChatScrollSnapshot(log, scrollSnapshot);
    }
    shellState.chat.pendingLatest = forcePendingOutboundLatest ? false : hasNewContent && !researchScrollSnapshot.stickToBottom;
    updateChatJumpLatest(shellState.chat.pendingLatest || !isScrollableNearBottom(nextResearchScrollElement || log));
    renderPlanningInterviewComposer();
    renderChatQueueTray();
    updateComposerActionButton();
    renderComposerGitStatus();
    return;
  }
  const runtimeBoundary = latestUserTurnBoundary(messages);
  const liveRuntimeProgress = conversationHasInlineRuntimeProgress(shellState.conversationId, runtimeBoundary);
  const preserveRuntimeTimeline = liveRuntimeProgress || conversationRuntimeTimelineHasContextProvenance(shellState.conversationId, runtimeBoundary);
  const collapseCoordinatorContextNoise = shouldCollapseCoordinatorContextNoise(messages) && !preserveRuntimeTimeline;
  const runtimeTimelineHtml = collapseCoordinatorContextNoise ? "" : conversationRuntimeTimelineHtml(shellState.conversationId, runtimeBoundary);
  const pendingCoordinatorHtml = liveRuntimeProgress ? "" : pendingCoordinatorMessageHtml();
  const renderKey = conversationMessagesRenderKey(messages) + ":" + projectContextRenderKey(session) + ":" + conversationArtifactsRenderKey() + ":" + coordinatorTurnsRenderKey(shellState.conversationId) + ":" + conversationRuntimeEventsRenderKey(shellState.conversationId, runtimeBoundary) + ":" + conversationRuntimeTimelineVisibilityRenderKey(shellState.conversationId, runtimeBoundary) + ":" + pendingCoordinatorRenderKey() + ":" + approvalQueueRenderKey(approvalItems) + ":" + (collapseCoordinatorContextNoise ? "clean" : "timeline");
  const hasNewContent = renderKey !== shellState.chat.lastRenderedMessageKey;
  if (messages.length === 0 && approvalItems.length === 0 && !pendingCoordinatorHtml && !runtimeTimelineHtml) {
    log.innerHTML = emptyConversationStateHtml();
    shellState.chat.lastRenderedMessageKey = "empty:" + (shellState.conversationId || "");
    shellState.chat.pendingLatest = false;
    updateChatJumpLatest(false);
    renderPlanningInterviewComposer();
    renderChatQueueTray();
    updateComposerActionButton();
    renderComposerGitStatus();
    return;
  }
  log.innerHTML = conversationMessagesWithRuntimeTimelineHtml(messages, runtimeTimelineHtml, runtimeBoundary, liveRuntimeProgress) +
    pendingCoordinatorHtml +
    approvalItems.map(approvalQueueMessageHtml).join("");
  shellState.chat.lastRenderedMessageKey = renderKey;
  if (forcePendingOutboundLatest) {
    scrollChatToLatest();
    clearPendingOutboundForceScroll();
  } else {
    restoreChatScrollSnapshot(log, scrollSnapshot);
  }
  shellState.chat.pendingLatest = forcePendingOutboundLatest ? false : hasNewContent && !scrollSnapshot.stickToBottom;
  updateChatJumpLatest(shellState.chat.pendingLatest || !isChatScrolledNearBottom(log));
  renderPlanningInterviewComposer();
  renderChatQueueTray();
  updateComposerActionButton();
  renderComposerGitStatus();
}

function conversationMessagesWithRuntimeTimelineHtml(messages, runtimeTimelineHtml, runtimeBoundary, preferBeforeActiveRun) {
  const items = Array.isArray(messages) ? messages : [];
  if (!runtimeTimelineHtml) {
    return items.map(messageHtml).join("");
  }
  let inserted = false;
  const html = items.map(function(event) {
    const before = !inserted && preferBeforeActiveRun && conversationEventShouldFollowRuntimeTimeline(event, runtimeBoundary)
      ? runtimeTimelineHtml
      : "";
    if (before) {
      inserted = true;
    }
    return before + messageHtml(event);
  }).join("");
  return inserted ? html : html + runtimeTimelineHtml;
}

function conversationEventShouldFollowRuntimeTimeline(event, runtimeBoundary) {
  if (!event || event.type !== "run-link" || !event.runId || !conversationEventBelongsToRuntimeBoundary(event, runtimeBoundary)) {
    return false;
  }
  return conversationRunIsActive(conversationDisplayRunId(event.runId));
}

function projectContextPanelSession() {
  return shellState.conversation && shellState.conversation.session
    ? shellState.conversation.session
    : findConversationSession(shellState.conversationId);
}

function projectContextDocumentsForSession(session) {
  if (!session || isGeneralConversationSession(session) || isResearchProjectSession(session)) {
    return [];
  }
  const projectPath = conversationProjectPath(session);
  const docs = projectPath && shellState.projectContextByPath ? shellState.projectContextByPath[projectPath] : [];
  return (Array.isArray(docs) ? docs : []).filter(function(doc) {
    return doc && doc.status !== "archived";
  });
}

function projectContextRenderKey(session) {
  return projectContextDocumentsForSession(session).map(function(doc) {
    return [doc.id || "", doc.title || "", doc.documentType || "", doc.includeMode || "", doc.updatedAt || ""].join("|");
  }).join(";");
}

function projectContextDocumentMetaLabel(doc) {
  if (!doc) {
    return "";
  }
  return [
    doc.documentType || "note",
    doc.includeMode || "",
    doc.updatedAt ? "edited " + compactDateTime(doc.updatedAt) : ""
  ].filter(Boolean).join(" · ");
}

function projectContextTrayHtml(session) {
  if (!session || isGeneralConversationSession(session) || isResearchProjectSession(session)) {
    return "";
  }
  const docs = projectContextDocumentsForSession(session);
  return "<section class='project-context-tray' aria-label='Project context'>" +
    "<header><div><strong>Project context</strong><small>" + escapeHtml(docs.length ? String(docs.length) + " shared doc" + (docs.length === 1 ? "" : "s") : "No shared docs yet") + "</small></div><button type='button' class='project-context-new' data-project-context-new title='New project note' aria-label='New project note'><i class='fa-solid fa-plus' aria-hidden='true'></i></button></header>" +
    (docs.length ? "<div class='project-context-items'>" + docs.slice(0, 6).map(function(doc) {
      const label = doc.title || "Project context";
      const meta = projectContextDocumentMetaLabel(doc);
      return "<button type='button' class='project-context-item' data-research-project-context-doc='" + escapeAttr(doc.id || "") + "' title='" + escapeAttr(label) + "'>" +
        "<i class='fa-regular fa-file-lines' aria-hidden='true'></i><span><strong>" + escapeHtml(label) + "</strong><small>" + escapeHtml(meta) + "</small></span></button>";
    }).join("") + "</div>" : "") +
  "</section>";
}

function projectContextPanelDocumentCount() {
  return projectContextDocumentsForSession(projectContextPanelSession()).length;
}

function projectContextPanelUnseenDocumentCount() {
  const session = projectContextPanelSession();
  const docs = projectContextDocumentsForSession(session);
  if (!docs.length || projectContextSeenKeyForSession(session) === projectContextRenderKey(session)) {
    return 0;
  }
  return docs.length;
}

function projectContextSeenKeyForSession(session) {
  const projectPath = session ? conversationProjectPath(session) : "";
  return projectPath && shellState.seenProjectContextKeysByPath ? String(shellState.seenProjectContextKeysByPath[projectPath] || "") : "";
}

function markProjectContextPanelSeen(session) {
  const projectPath = session ? conversationProjectPath(session) : "";
  if (!projectPath) {
    return;
  }
  shellState.seenProjectContextKeysByPath = shellState.seenProjectContextKeysByPath || {};
  shellState.seenProjectContextKeysByPath[projectPath] = projectContextRenderKey(session);
  try {
    localStorage.setItem("agentHarnessSeenProjectContextKeys", JSON.stringify(shellState.seenProjectContextKeysByPath));
  } catch (_error) {
    // Seen state is cosmetic; leave the in-memory value in place if persistence fails.
  }
}

function projectContextInspectorPanelBodyHtml(session) {
  if (!session || isGeneralConversationSession(session) || isResearchProjectSession(session)) {
    return "<p class='muted'>Project context is available for project sessions.</p>";
  }
  const docs = projectContextDocumentsForSession(session);
  const actions = "<div class='panel-action-row project-context-panel-actions'>" +
    "<button class='quiet-button' type='button' data-project-context-new><i class='fa-solid fa-plus' aria-hidden='true'></i><span>New note</span></button>" +
    "<button class='quiet-button' type='button' data-project-context-upload><i class='fa-solid fa-upload' aria-hidden='true'></i><span>Upload file</span></button>" +
  "</div>";
  if (!docs.length) {
    return actions + detailRowHtml("Shared docs", "No shared docs yet.");
  }
  return actions + "<section class='detail-row'><span>Shared docs</span><div class='panel-file-list'>" +
    docs.slice(0, 30).map(function(doc) {
      const label = doc.title || "Project context";
      const meta = projectContextDocumentMetaLabel(doc);
      return "<button class='panel-file-button' type='button' data-research-project-context-doc='" + escapeAttr(doc.id || "") + "' title='" + escapeAttr(label) + "'>" +
        "<strong>" + escapeHtml(label) + "</strong><small>" + escapeHtml(meta) + "</small></button>";
    }).join("") +
  "</div></section>";
}

function openProjectContextInspectorPanel() {
  const session = projectContextPanelSession();
  const docs = projectContextDocumentsForSession(session);
  markProjectContextPanelSeen(session);
  shellState.artifactPanel.open = true;
  shellState.artifactPanel.view = shellState.view;
  shellState.artifactPanel.workflowRunContext = null;
  shellState.artifactPanel.contextSessionId = session && session.id ? session.id : shellState.conversationId || "";
  shellState.artifactPanel.contextRunId = "";
  shellState.artifactPanel.tabs = [];
  shellState.artifactPanel.activeTabKey = "";
  applyPanelState();
  renderArtifactPanelTabs();
  const panelKicker = document.querySelector(".artifact-panel-head .panel-kicker") || document.querySelector(".panel-kicker");
  if (panelKicker) {
    panelKicker.textContent = "Project";
  }
  document.getElementById("artifact-panel-title").textContent = "Project context";
  document.getElementById("artifact-panel-meta").textContent = docs.length ? String(docs.length) + " shared doc" + (docs.length === 1 ? "" : "s") : "No shared docs yet.";
  document.getElementById("artifact-panel-content").innerHTML = projectContextInspectorPanelBodyHtml(session);
  renderArtifactPanelRail();
}

function rerenderProjectContextInspectorPanelIfOpen() {
  const title = document.getElementById("artifact-panel-title");
  if (!shellState.artifactPanel || !shellState.artifactPanel.open || !title || title.textContent !== "Project context") {
    return;
  }
  openProjectContextInspectorPanel();
}

function openProjectContextNoteOverlay() {
  const session = shellState.conversation && shellState.conversation.session
    ? shellState.conversation.session
    : findConversationSession(shellState.conversationId);
  if (!session || !session.projectPath) {
    return;
  }
  const overlay = ensureShellDialogOverlay();
  overlay.innerHTML = "<form class='shell-dialog-card project-context-note-dialog' role='dialog' aria-modal='true' aria-label='New project context note' data-project-context-note-form>" +
    "<header><div><p>Project context</p><h3>New shared note</h3><span>" + escapeHtml(conversationProjectName(session)) + "</span></div><button class='panel-icon' type='button' data-project-context-note-cancel aria-label='Close'>&times;</button></header>" +
    "<p class='shell-dialog-message'>Save project-level context for future sessions and coordinator retrieval.</p>" +
    "<label class='shell-dialog-field'><span>Title</span><input name='title' placeholder='Decision, plan, requirement, or note' required></label>" +
    "<label class='shell-dialog-field'><span>Type</span><select name='documentType'>" + projectContextDocumentTypeOptionsHtml("note") + "</select></label>" +
    "<label class='shell-dialog-field'><span>Include</span><select name='includeMode'>" + projectContextIncludeModeOptionsHtml("retrieval") + "</select></label>" +
    "<label class='shell-dialog-field'><span>Note</span><textarea name='content' rows='7' placeholder='Write the context the project should remember.' required></textarea></label>" +
    "<footer><button type='button' data-project-context-note-cancel>Cancel</button><button type='submit' class='primary-button'>Save note</button></footer>" +
  "</form>";
  overlay.hidden = false;
  const close = function() {
    overlay.hidden = true;
    overlay.innerHTML = "";
  };
  overlay.querySelectorAll("[data-project-context-note-cancel]").forEach(function(button) {
    button.addEventListener("click", close);
  });
  const form = overlay.querySelector("[data-project-context-note-form]");
  if (form) {
    form.addEventListener("submit", function(event) {
      event.preventDefault();
      void saveProjectContextNoteFromOverlay(form, session);
    });
  }
  const title = overlay.querySelector("input[name='title']");
  if (title && typeof title.focus === "function") {
    title.focus();
  }
}

function openProjectContextUploadOverlay() {
  const session = shellState.conversation && shellState.conversation.session
    ? shellState.conversation.session
    : findConversationSession(shellState.conversationId);
  if (!session || !session.projectPath) {
    return;
  }
  const overlay = ensureShellDialogOverlay();
  overlay.innerHTML = "<form class='shell-dialog-card project-context-note-dialog' role='dialog' aria-modal='true' aria-label='Upload project context file' data-project-context-upload-form>" +
    "<header><div><p>Project context</p><h3>Upload shared file</h3><span>" + escapeHtml(conversationProjectName(session)) + "</span></div><button class='panel-icon' type='button' data-project-context-upload-cancel aria-label='Close'>&times;</button></header>" +
    "<p class='shell-dialog-message'>Upload files into project-level context for future sessions and coordinator retrieval.</p>" +
    "<label class='shell-dialog-field'><span>Display title</span><input name='title' placeholder='Optional title for a single file'></label>" +
    "<label class='shell-dialog-field'><span>Type</span><select name='documentType'>" + projectContextDocumentTypeOptionsHtml("upload") + "</select></label>" +
    "<label class='shell-dialog-field'><span>Include</span><select name='includeMode'>" + projectContextIncludeModeOptionsHtml("retrieval") + "</select></label>" +
    "<label class='shell-dialog-field'><span>Files</span><input name='files' type='file' multiple required></label>" +
    "<footer><button type='button' data-project-context-upload-cancel>Cancel</button><button type='submit' class='primary-button'>Upload</button></footer>" +
  "</form>";
  overlay.hidden = false;
  const close = function() {
    overlay.hidden = true;
    overlay.innerHTML = "";
  };
  overlay.querySelectorAll("[data-project-context-upload-cancel]").forEach(function(button) {
    button.addEventListener("click", close);
  });
  const form = overlay.querySelector("[data-project-context-upload-form]");
  if (form) {
    form.addEventListener("submit", function(event) {
      event.preventDefault();
      void saveProjectContextUploadFromOverlay(form, session);
    });
  }
  const fileInput = overlay.querySelector("input[type='file']");
  if (fileInput && typeof fileInput.focus === "function") {
    fileInput.focus();
  }
}

function projectContextDocumentTypeOptionsHtml(selected) {
  return [
    ["note", "Note"],
    ["guidance", "Guidance"],
    ["spec", "Spec"],
    ["plan", "Plan"],
    ["decision", "Decision"],
    ["upload", "Upload"]
  ].map(function(option) {
    return "<option value='" + escapeAttr(option[0]) + "'" + (option[0] === selected ? " selected" : "") + ">" + escapeHtml(option[1]) + "</option>";
  }).join("");
}

function projectContextIncludeModeOptionsHtml(selected) {
  return [
    ["retrieval", "Retrieval"],
    ["pinned", "Pinned"],
    ["manual", "Manual"]
  ].map(function(option) {
    return "<option value='" + escapeAttr(option[0]) + "'" + (option[0] === selected ? " selected" : "") + ">" + escapeHtml(option[1]) + "</option>";
  }).join("");
}

async function saveProjectContextNoteFromOverlay(form, session) {
  const titleField = form.querySelector("input[name='title']");
  const contentField = form.querySelector("textarea[name='content']");
  const documentTypeField = form.querySelector("select[name='documentType']");
  const includeModeField = form.querySelector("select[name='includeMode']");
  const title = titleField ? String(titleField.value || "").trim() : "";
  const content = contentField ? String(contentField.value || "").trim() : "";
  const documentType = documentTypeField ? String(documentTypeField.value || "note") : "note";
  const includeMode = includeModeField ? String(includeModeField.value || "retrieval") : "retrieval";
  if (!title) {
    if (titleField && typeof titleField.focus === "function") titleField.focus();
    return;
  }
  if (!content) {
    if (contentField && typeof contentField.focus === "function") contentField.focus();
    return;
  }
  const submit = form.querySelector("button[type='submit']");
  if (submit) {
    submit.disabled = true;
    submit.textContent = "Saving...";
  }
  try {
    await shellRequest("/projects/context", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        projectPath: conversationProjectPath(session),
        projectName: conversationProjectName(session),
        projectKind: conversationProjectKind(session),
        title,
        documentType,
        includeMode,
        content,
        conversationId: shellState.conversationId,
        tags: ["dashboard-note"]
      })
    });
    const overlay = document.getElementById("shell-dialog-overlay");
    if (overlay) {
      overlay.hidden = true;
      overlay.innerHTML = "";
    }
    await refreshProjectContextForActiveProject();
    rerenderProjectContextInspectorPanelIfOpen();
    renderChat();
  } catch (error) {
    if (submit) {
      submit.disabled = false;
      submit.textContent = "Save note";
    }
    renderSystemMessage(error.message || "Unable to save project context.");
  }
}

async function saveProjectContextUploadFromOverlay(form, session) {
  const fileInput = form.querySelector("input[type='file']");
  const titleField = form.querySelector("input[name='title']");
  const documentTypeField = form.querySelector("select[name='documentType']");
  const includeModeField = form.querySelector("select[name='includeMode']");
  const files = fileInput && fileInput.files ? Array.prototype.slice.call(fileInput.files) : [];
  if (!files.length) {
    if (fileInput && typeof fileInput.focus === "function") fileInput.focus();
    return;
  }
  const submit = form.querySelector("button[type='submit']");
  if (submit) {
    submit.disabled = true;
    submit.textContent = "Uploading...";
  }
  const formData = new FormData();
  formData.append("projectPath", conversationProjectPath(session));
  formData.append("projectName", conversationProjectName(session));
  const projectKind = conversationProjectKind(session);
  if (projectKind) {
    formData.append("projectKind", projectKind);
  }
  if (shellState.conversationId) {
    formData.append("conversationId", shellState.conversationId);
  }
  const title = titleField ? String(titleField.value || "").trim() : "";
  if (title) {
    formData.append("title", title);
  }
  formData.append("documentType", documentTypeField ? String(documentTypeField.value || "upload") : "upload");
  formData.append("includeMode", includeModeField ? String(includeModeField.value || "retrieval") : "retrieval");
  files.forEach(function(file) {
    formData.append("files", file, file.name);
  });
  try {
    await shellRequest("/projects/context/upload", {
      method: "POST",
      body: formData
    });
    const overlay = document.getElementById("shell-dialog-overlay");
    if (overlay) {
      overlay.hidden = true;
      overlay.innerHTML = "";
    }
    await refreshProjectContextForActiveProject();
    rerenderProjectContextInspectorPanelIfOpen();
    renderChat();
  } catch (error) {
    if (submit) {
      submit.disabled = false;
      submit.textContent = "Upload";
    }
    renderSystemMessage(error.message || "Unable to upload project context.");
  }
}

function updateChatInputPlaceholder(isResearch) {
  const input = document.getElementById("chat-input");
  if (!input) {
    return;
  }
  input.placeholder = isResearch
    ? "Ask about processed sources, or ask me to find sources..."
    : "Ask your agent to research, code, inspect, or plan something...";
  input.disabled = false;
  updateComposerActionButton();
}

function updateComposerActionButton() {
  const input = document.getElementById("chat-input");
  const sendButton = document.getElementById("send-button");
  if (!sendButton) {
    return;
  }
  const busyLabel = currentCoordinatorActivityLabel();
  const hasDraft = Boolean(input && input.value.trim()) || Boolean((shellState.pendingAttachments || []).length);
  const stopMode = Boolean(busyLabel && !hasDraft);
  sendButton.classList.toggle("stop-mode", stopMode);
  sendButton.disabled = Boolean(shellState.chat && shellState.chat.stopping);
  sendButton.title = stopMode ? "Stop (Esc)" : busyLabel ? "Queue message" : "Send message";
  sendButton.setAttribute("aria-label", sendButton.title);
  sendButton.innerHTML = stopMode
    ? "<i class='fa-solid fa-stop' aria-hidden='true'></i>"
    : "<i class='fa-solid fa-arrow-up' aria-hidden='true'></i>";
}

function emptyConversationStateHtml() {
  const session = shellState.conversation && shellState.conversation.session
    ? shellState.conversation.session
    : findConversationSession(shellState.conversationId);
  if (!session) {
    return "";
  }
  const title = session.title || "Untitled session";
  const meta = isGeneralConversationSession(session)
    ? isLiveAudioConversationSession(session)
      ? "Live audio chat"
      : "General chat"
    : conversationProjectName(session);
  const icon = isLiveAudioConversationSession(session)
    ? "fa-solid fa-headphones"
    : projectKindIcon(conversationProjectKind(session), true);
  return "<section class='chat-empty-state'>" +
    "<span class='chat-empty-icon'><i class='" + escapeAttr(icon) + "' aria-hidden='true'></i></span>" +
    "<div><h2>" + escapeHtml(title) + "</h2>" +
      (meta ? "<p>" + escapeHtml(meta) + "</p>" : "") +
      researchProjectEmptyActionsHtml(session) +
    "</div>" +
  "</section>";
}

function conversationMessagesRenderKey(messages) {
  if (!messages || messages.length === 0) {
    return "";
  }
  const last = messages[messages.length - 1] || {};
  return [messages.length, last.id || "", last.runId || "", last.type || "", last.source || "", last.createdAt || "", String(last.content || "").length].join(":");
}

function conversationArtifactsRenderKey() {
  const conversation = shellState.conversation || {};
  const parts = [];
  ["plans", "designDocs", "executionGraphs"].forEach(function(key) {
    const items = Array.isArray(conversation[key]) ? conversation[key] : [];
    parts.push(key + ":" + items.length + ":" + items.map(function(item) {
      const paths = item && item.references && Array.isArray(item.references.conversationArtifactPaths)
        ? item.references.conversationArtifactPaths.join(",")
        : "";
      return [item && item.id || "", item && item.status || "", item && item.updatedAt || "", paths].join("/");
    }).join("|"));
  });
  return parts.join(":");
}

function withPendingConversationMessages(messages) {
  if (!chatHasPendingOutboundMessage()) {
    return messages;
  }
  const pending = shellState.chat.pendingOutbound;
  if (pending.conversationId && shellState.conversationId && pending.conversationId !== shellState.conversationId) {
    return messages;
  }
  const pendingCreatedAt = new Date(pending.createdAt || "").getTime();
  const alreadyRendered = messages.some(function(message) {
    if (message.source !== "user" || pendingComparableMessageContent(message) !== pendingComparableMessageContent(pending)) {
      return false;
    }
    const messageCreatedAt = new Date(message.createdAt || "").getTime();
    if (!Number.isFinite(pendingCreatedAt) || !Number.isFinite(messageCreatedAt)) {
      return false;
    }
    return messageCreatedAt >= pendingCreatedAt;
  });
  if (alreadyRendered) {
    return messages;
  }
  return messages.concat([{
    id: pending.id || "pending-user",
    source: "user",
    type: pending.eventType || "message",
    content: pending.content,
    createdAt: pending.createdAt || new Date().toISOString(),
    metadata: {
      pending: true,
      steered: pending.eventType === "guidance",
      pendingAttachments: pending.attachments || []
    }
  }]);
}

function pendingComparableMessageContent(message) {
  if (!message) {
    return "";
  }
  if (typeof conversationEventDisplayContent === "function") {
    return conversationEventDisplayContent(message);
  }
  return normalizeMessageContent(String(message.content || ""));
}

function chatHasPendingOutboundMessage() {
  const pending = shellState.chat && shellState.chat.pendingOutbound ? shellState.chat.pendingOutbound : null;
  return Boolean(shellState.sending && pending && pending.content);
}

function chatShouldForcePendingOutboundLatest() {
  const pending = shellState.chat && shellState.chat.pendingOutbound ? shellState.chat.pendingOutbound : null;
  return Boolean(chatHasPendingOutboundMessage() && pending.forceScrollLatest);
}

function clearPendingOutboundForceScroll() {
  if (shellState.chat && shellState.chat.pendingOutbound) {
    shellState.chat.pendingOutbound.forceScrollLatest = false;
  }
}

function pendingCoordinatorMessageHtml(label) {
  const boundary = latestUserTurnBoundary(shellState.conversation && shellState.conversation.events ? shellState.conversation.events : []);
  if (!label && conversationLatestRuntimeEventIsTerminal(shellState.conversationId, boundary)) {
    return "";
  }
  const liveStatus = label ? { label, detail: "" } : conversationLiveStatusSnapshot(shellState.conversationId, boundary);
  const activityLabel = liveStatus && liveStatus.label ? liveStatus.label : currentCoordinatorActivityLabel();
  const rawDetail = liveStatus && liveStatus.detail ? liveStatus.detail : "";
  const detail = liveStatusDetailRepeatsLabel(activityLabel, rawDetail) ? "" : rawDetail;
  return activityLabel
    ? "<article class='message agent system pending' data-pending-coordinator='true'><div class='message-body pending-status-body'>" + thinkingDotsHtml(activityLabel) + (detail ? "<p class='pending-status-detail'>" + escapeHtml(detail) + "</p>" : "") + "</div></article>"
    : "";
}

function liveStatusDetailRepeatsLabel(label, detail) {
  const normalizedLabel = comparableLiveStatusText(label);
  const normalizedDetail = comparableLiveStatusText(detail);
  return Boolean(normalizedLabel && normalizedDetail && (
    normalizedLabel === normalizedDetail ||
    normalizedDetail.indexOf(normalizedLabel) === 0 ||
    normalizedLabel.indexOf(normalizedDetail) === 0
  ));
}

function comparableLiveStatusText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\\b(the|a|an)\\b/g, " ")
    .replace(/[.。…!?,:;]+/g, " ")
    .replace(/\\s+/g, " ")
    .trim();
}

function pendingCoordinatorRenderKey() {
  const turn = currentRunningCoordinatorTurn();
  const statusEvent = latestPendingCoordinatorStatusEvent();
  const awaiting = latestUserTurnAwaitingCoordinatorResponse();
  const boundary = latestUserTurnBoundary(shellState.conversation && shellState.conversation.events ? shellState.conversation.events : []);
  return [
    "pending",
    shellState.sending ? "sending" : "",
    awaiting ? awaiting.id || "" : "",
    turn ? turn.id || "" : "",
    turn ? turn.status || "" : "",
    turn ? turn.updatedAt || "" : "",
    statusEvent ? statusEvent.id || "" : "",
    conversationLiveStatusRenderKey(shellState.conversationId, boundary)
  ].join(":");
}

function conversationLiveStatusRenderKey(conversationId, boundary) {
  const status = conversationLiveStatusSnapshot(conversationId, boundary);
  if (!status) {
    return "live-status:none";
  }
  return [
    "live-status",
    status.source || "",
    status.label || "",
    status.detail || "",
    status.state || "",
    status.eventId || "",
    status.runId || "",
    status.taskSessionId || ""
  ].join(":");
}

function conversationLiveStatusSnapshot(conversationId, boundary) {
  if (shellState.chat && shellState.chat.stopping) {
    return { source: "chat", state: "running", label: "Stopping", detail: "" };
  }
  if (shellState.sending) {
    return { source: "chat", state: "running", label: "Thinking", detail: "" };
  }
  const runStatus = conversationLiveRunStatus(conversationId, boundary);
  if (runStatus && runStatus.state === "blocked") {
    return runStatus;
  }
  if (runStatus && (runStatus.source === "model" || runStatus.source === "task-session")) {
    return runStatus;
  }
  if (runStatus) {
    return runStatus;
  }
  const runtimeStatus = conversationLiveRuntimeStatus(conversationId, boundary);
  if (runtimeStatus) {
    return runtimeStatus;
  }
  const coordinatorStatus = conversationLiveCoordinatorStatus();
  if (coordinatorStatus) {
    return coordinatorStatus;
  }
  if (conversationLatestRuntimeProgressIsStaleAfterRunCard(conversationId, boundary)) {
    return null;
  }
  if (conversationLatestRuntimeEventIsTerminal(conversationId, boundary)) {
    return null;
  }
  if (latestUserTurnAwaitingCoordinatorResponse()) {
    return { source: "coordinator", state: "running", label: "Thinking", detail: "" };
  }
  return null;
}

function conversationLiveRuntimeStatus(conversationId, boundary) {
  if (conversationLatestRuntimeProgressIsStaleAfterRunCard(conversationId, boundary)) {
    return null;
  }
  const events = conversationRuntimeTimelineEvents(conversationId, boundary);
  const event = events.length > 0 ? events[events.length - 1] : null;
  if (!isActiveRuntimeProgressEvent(event)) {
    return null;
  }
  return {
    source: "runtime",
    state: normalizedRuntimeEventStatus(event.status || ""),
    label: userFacingCoordinatorRuntimeTitle(event),
    detail: userFacingCoordinatorRuntimeSummary(event),
    eventId: event.id || "",
    runId: event.runId || "",
    taskSessionId: event.taskSessionId || ""
  };
}

function conversationLiveRunStatus(conversationId, boundary) {
  const activeRunIds = conversationActiveLinkedRunIds(conversationId, boundary);
  for (let index = activeRunIds.length - 1; index >= 0; index -= 1) {
    const runId = activeRunIds[index];
    const status = liveStatusForRun(runId);
    if (status) {
      return status;
    }
  }
  return null;
}

function liveStatusForRun(runId) {
  const displayRunId = conversationDisplayRunId(runId || "");
  const workspace = shellState.workspaceByRunId && shellState.workspaceByRunId[displayRunId] ? shellState.workspaceByRunId[displayRunId] : null;
  const row = findCommandCenterRun(displayRunId);
  const run = workspace && workspace.run ? workspace.run : row && row.run ? row.run : typeof linkedRunById === "function" ? linkedRunById(displayRunId) : null;
  const rawStatus = String(run && run.status || "").toLowerCase();
  if (!displayRunId || !rawStatus || isTerminalRunStatus(rawStatus)) {
    return null;
  }
  const commandCenterStatus = commandCenterFeedbackLiveStatus(row, displayRunId);
  if (runStatusNeedsApproval(rawStatus) || runHasPendingApproval(displayRunId, workspace)) {
    return commandCenterStatus || {
      source: "run",
      state: "blocked",
      label: "Waiting for approval",
      detail: "Review the requested file changes before this run can continue.",
      runId: displayRunId
    };
  }
  const sessionStatus = liveStatusForRunSession(displayRunId, workspace);
  if (sessionStatus) {
    return sessionStatus;
  }
  const summary = workspace && workspace.summary ? workspace.summary : {};
  const latestModelCall = summary.latestModelCall && typeof summary.latestModelCall === "object" ? summary.latestModelCall : null;
  if (latestModelCall && String(latestModelCall.status || "") === "running") {
    return {
      source: "model",
      state: "running",
      label: modelCallActivityLabel(latestModelCall, {}),
      detail: "Waiting on model response.",
      runId: displayRunId
    };
  }
  if (commandCenterStatus) {
    return commandCenterStatus;
  }
  const activeJob = summary.activeJob && typeof summary.activeJob === "object" ? summary.activeJob : null;
  if (activeJob && String(activeJob.status || "") === "pending") {
    return {
      source: "run",
      state: "queued",
      label: "Waiting for worker slot",
      detail: "The run is queued for the next available worker.",
      runId: displayRunId
    };
  }
  if (rawStatus === "queued" || rawStatus === "created" || rawStatus === "pending") {
    return {
      source: "run",
      state: "queued",
      label: "Run queued",
      detail: "Waiting for the run worker to start.",
      runId: displayRunId
    };
  }
  return {
    source: "run",
    state: "running",
    label: "Agent is working",
    detail: "Waiting for the next agent event.",
    runId: displayRunId
  };
}

function commandCenterFeedbackLiveStatus(row, runId) {
  return commandCenterRuntimeStatus(row, runId);
}

function liveStatusForRunSession(runId, workspace) {
  const sessions = agentWorkstreamItems(workspace).filter(shouldShowAgentWorkstreamSession);
  for (let index = sessions.length - 1; index >= 0; index -= 1) {
    const item = sessions[index];
    const session = item && item.session ? item.session : {};
    if (!session || sessionIsTerminal(session)) {
      continue;
    }
    const latestModelCall = latestSessionModelCall(item);
    const modelIsRunning = latestModelCall && String(latestModelCall.status || "") === "running";
    const action = modelIsRunning ? modelCallActivityLabel(latestModelCall, item) : currentSessionAction(item, workspace);
    return {
      source: modelIsRunning ? "model" : "task-session",
      state: session.status === "blocked" ? "blocked" : session.status === "planned" ? "queued" : "running",
      label: action || runningSessionLabel(session),
      detail: currentSessionLiveTail(item, workspace),
      runId,
      taskSessionId: session.id || ""
    };
  }
  return null;
}

function runStatusNeedsApproval(status) {
  return status === "needs-approval" ||
    status === "needs_approval" ||
    status === "waiting-for-approval" ||
    status === "waiting_for_approval" ||
    status === "approval-required" ||
    status === "approval_required";
}

function runHasPendingApproval(runId, workspace) {
  const approvals = workspace && Array.isArray(workspace.approvals) ? workspace.approvals : [];
  if (approvals.some(function(approval) { return approval && approval.status === "pending"; })) {
    return true;
  }
  const pending = shellState.approvalQueue && Array.isArray(shellState.approvalQueue.pending) ? shellState.approvalQueue.pending : [];
  return pending.some(function(item) {
    const approval = item && item.approval ? item.approval : {};
    return approval && approval.status === "pending" && conversationDisplayRunId(approval.runId || "") === runId;
  });
}

function conversationLiveCoordinatorStatus() {
  const statusEvent = latestPendingCoordinatorStatusEvent();
  const statusLabel = coordinatorStatusEventActivityLabel(statusEvent);
  if (statusLabel) {
    return {
      source: "coordinator",
      state: "running",
      label: statusLabel,
      detail: "",
      eventId: statusEvent && statusEvent.id ? statusEvent.id : ""
    };
  }
  const turn = currentRunningCoordinatorTurn();
  if (!turn) {
    return null;
  }
  const toolCalls = Array.isArray(turn.toolCalls) ? turn.toolCalls : [];
  const lastCall = toolCalls.length ? toolCalls[toolCalls.length - 1] : null;
  const toolName = lastCall && lastCall.name ? String(lastCall.name) : "";
  if (toolName === "runs.getWorkspace") {
    return { source: "coordinator", state: "running", label: "Inspecting agent results", detail: "", eventId: turn.id || "" };
  }
  if (toolName.indexOf("workspace.") === 0) {
    return { source: "coordinator", state: "running", label: "Inspecting project context", detail: "", eventId: turn.id || "" };
  }
  return { source: "coordinator", state: "running", label: "Thinking", detail: "", eventId: turn.id || "" };
}

function latestUserTurnAwaitingCoordinatorResponse() {
  if (shellState.sending) {
    return null;
  }
  const events = shellState.conversation && Array.isArray(shellState.conversation.events)
    ? shellState.conversation.events.filter(isRenderableConversationEvent)
    : [];
  if (events.length === 0) {
    return null;
  }
  const latest = events[events.length - 1];
  if (!latest || (latest.source !== "user" && latest.source !== "audio")) {
    return null;
  }
  const createdAt = new Date(latest.createdAt || "").getTime();
  if (Number.isFinite(createdAt) && Date.now() - createdAt > COORDINATOR_AWAITING_RESPONSE_WINDOW_MS) {
    return null;
  }
  const boundary = {
    id: latest.id || "",
    createdAt: latest.createdAt || ""
  };
  const rawRuntimeEvents = conversationRuntimeEventsForBoundary(shellState.conversationId, boundary);
  const latestRawRuntimeEvent = rawRuntimeEvents.length > 0 ? rawRuntimeEvents[rawRuntimeEvents.length - 1] : null;
  if (isCoordinatorTerminalRuntimeEvent(latestRawRuntimeEvent) || isStaleActiveRuntimeEventAfterRunCard(latestRawRuntimeEvent)) {
    return null;
  }
  const runtimeEvents = conversationRuntimeTimelineEvents(shellState.conversationId, boundary);
  if (runtimeEvents.length > 0) {
    const latestRuntimeEvent = runtimeEvents[runtimeEvents.length - 1];
    if (isActiveRuntimeProgressEvent(latestRuntimeEvent) || isCoordinatorTerminalRuntimeEvent(latestRuntimeEvent)) {
      return null;
    }
  }
  return latest;
}

function conversationRuntimeEvents(conversationId) {
  const state = conversationId && shellState.runtimeEventsByConversationId
    ? shellState.runtimeEventsByConversationId[conversationId]
    : null;
  const records = state && Array.isArray(state.records) ? state.records : [];
  return records.map(function(record) {
    return record && record.event ? record.event : null;
  }).filter(Boolean);
}

function conversationRuntimeEventsRenderKey(conversationId, boundary) {
  const events = conversationRuntimeTimelineEvents(conversationId, boundary);
  if (events.length === 0) {
    return "";
  }
  const last = events[events.length - 1] || {};
  return [events.length, last.id || "", last.kind || "", last.status || "", last.createdAt || ""].join(":");
}

function conversationRuntimeTimelineHtml(conversationId, boundary) {
  if (conversationLatestRuntimeProgressIsStaleAfterRunCard(conversationId, boundary)) {
    return "";
  }
  const events = conversationRuntimeTimelineEvents(conversationId, boundary);
  if (conversationHasFullSummaryRunTimeline(conversationId, boundary, events)) {
    return "";
  }
  if (conversationHasTerminalCoordinatorTurnCard(conversationId, boundary)) {
    return "";
  }
  if (conversationHasInlineRuntimeProgress(conversationId, boundary)) {
    return conversationRuntimeTimelineInlineHtml("", events);
  }
  return conversationRuntimeTimelineDisclosureHtml("conversation-runtime-timeline:" + String(conversationId || ""), "Coordinator progress", events, false);
}

function conversationLatestRuntimeProgressIsStaleAfterRunCard(conversationId, boundary) {
  const events = conversationRuntimeEventsForBoundary(conversationId, boundary);
  const latest = events.length > 0 ? events[events.length - 1] : null;
  return isStaleActiveRuntimeEventAfterRunCard(latest);
}

function conversationLatestRuntimeEventIsTerminal(conversationId, boundary) {
  const events = conversationRuntimeEventsForBoundary(conversationId, boundary);
  const latest = events.length > 0 ? events[events.length - 1] : null;
  if (!latest) {
    return false;
  }
  return isCoordinatorTerminalRuntimeEvent(latest);
}

function conversationHasFullSummaryRunTimeline(conversationId, boundary, events) {
  if (!events || events.length === 0 || !shellState.conversation || shellState.conversationId !== conversationId) {
    return false;
  }
  const messages = Array.isArray(shellState.conversation.events) ? shellState.conversation.events : [];
  return messages.some(function(event) {
    if (!event || event.type !== "run-link" || !event.runId || !conversationEventBelongsToRuntimeBoundary(event, boundary)) {
      return false;
    }
    const runId = conversationDisplayRunId(event.runId);
    if (!runHasFullSummary(runId)) {
      return false;
    }
    return events.some(function(runtimeEvent) {
      return runtimeEvent && (runtimeEvent.runId === runId || (!runtimeEvent.runId && !runtimeEvent.taskSessionId));
    });
  });
}

function conversationHasTerminalCoordinatorTurnCard(conversationId, boundary) {
  if (!shellState.conversation || shellState.conversationId !== conversationId) {
    return false;
  }
  const messages = Array.isArray(shellState.conversation.events) ? shellState.conversation.events : [];
  return messages.some(function(event) {
    if (!event || event.source !== "coordinator" || !conversationEventBelongsToRuntimeBoundary(event, boundary)) {
      return false;
    }
    const metadata = event.metadata && typeof event.metadata === "object" ? event.metadata : {};
    const transcriptId = metadata.coordinatorTurnTranscriptId || "";
    const turn = transcriptId ? findCoordinatorTurn(transcriptId) : null;
    return Boolean(turn && (turn.status === "blocked" || turn.status === "failed"));
  });
}

function runRuntimeTimelineHtml(runId, boundary) {
  const resolvedBoundary = boundary || latestUserTurnBoundary(shellState.conversation && shellState.conversation.events ? shellState.conversation.events : []);
  const events = compactConversationRuntimeEvents(conversationRuntimeEvents(shellState.conversationId).filter(function(event) {
    return runtimeEventHasExplicitUserTurnMatch(event, resolvedBoundary);
  })).filter(function(event) {
    return event && (event.runId === runId || (!event.runId && !event.taskSessionId));
  });
  return conversationRuntimeTimelineDisclosureHtml("run-runtime-timeline:" + String(runId || ""), "Run timeline", events);
}

function conversationRuntimeTimelineInlineHtml(label, events) {
  if (events.length === 0) {
    return "";
  }
  const visible = events.slice(-12);
  return "<section class='conversation-runtime-timeline-inline' aria-label='" + escapeAttr(label || "Run timeline") + "'>" +
    "<div class='conversation-runtime-timeline'>" +
      visible.map(function(event) { return conversationRuntimeEventHtml(event, { showDetails: false }); }).join("") +
    "</div>" +
  "</section>";
}

function conversationRuntimeTimelineDisclosureHtml(detailId, label, events, defaultOpen) {
  if (events.length === 0) {
    return "";
  }
  const visible = events.slice(-12);
  const isCoordinatorProgress = String(label || "") === "Coordinator progress";
  const shellClass = "conversation-runtime-timeline-shell" + (isCoordinatorProgress ? " coordinator-progress-timeline" : "");
  return "<details class='" + shellClass + "' data-conversation-detail-id='" + escapeAttr(detailId || "conversation-runtime-timeline") + "'" + conversationRuntimeTimelineOpenAttr(detailId || "conversation-runtime-timeline", Boolean(defaultOpen)) + ">" +
    "<summary><span>" + escapeHtml(label || "Run timeline") + "</span><strong>" + escapeHtml(String(visible.length)) + "</strong></summary>" +
    "<section class='conversation-runtime-timeline' aria-label='" + escapeAttr(label || "Run timeline") + "'>" +
      visible.map(conversationRuntimeEventHtml).join("") +
    "</section>" +
  "</details>";
}

function conversationRuntimeTimelineOpenAttr(detailId, defaultOpen) {
  return conversationDetailOpenAttr(detailId, defaultOpen);
}

function conversationRuntimeTimelineVisibilityRenderKey(conversationId, boundary) {
  const activeRunIds = conversationActiveLinkedRunIds(conversationId, boundary);
  if (conversationHasInlineRuntimeProgress(conversationId, boundary)) {
    return "timeline-inline:" + (activeRunIds.join(",") || "runtime");
  }
  return "timeline-collapsed";
}

function conversationHasActiveLinkedRun(conversationId, boundary) {
  return conversationActiveLinkedRunIds(conversationId, boundary).length > 0;
}

function conversationHasInlineRuntimeProgress(conversationId, boundary) {
  if (conversationHasActiveLinkedRun(conversationId, boundary) || conversationHasLiveRuntimeProgress(conversationId, boundary)) {
    return true;
  }
  return conversationLatestUserTurnHasRuntimeProgress(conversationId, boundary);
}

function conversationHasActiveRuntimeProgress(conversationId, boundary) {
  if (conversationHasActiveLinkedRun(conversationId, boundary)) {
    return true;
  }
  if (!conversationId || !runningCoordinatorTurnForConversation(conversationId)) {
    return false;
  }
  const events = conversationRuntimeTimelineEvents(conversationId, boundary);
  const latest = events.length > 0 ? events[events.length - 1] : null;
  return isActiveRuntimeProgressEvent(latest);
}

function isActiveRuntimeProgressEvent(event) {
  if (!event || isCoordinatorTerminalRuntimeEvent(event)) {
    return false;
  }
  const rawStatus = String(event.status || "").toLowerCase();
  if (rawStatus === "complete" || rawStatus === "completed" || rawStatus === "passed" || rawStatus === "success" || rawStatus === "succeeded" || rawStatus === "failed" || rawStatus === "error" || rawStatus === "errored") {
    return false;
  }
  const status = normalizedRuntimeEventStatus(event.status || "");
  return status === "started" || status === "running" || status === "pending" || status === "queued";
}

function conversationHasLiveRuntimeProgress(conversationId, boundary) {
  if (!conversationId || !runningCoordinatorTurnForConversation(conversationId)) {
    return false;
  }
  return conversationRuntimeTimelineEvents(conversationId, boundary).length > 0;
}

function conversationLatestUserTurnHasRuntimeProgress(conversationId, boundary) {
  if (!conversationId || !boundary || !boundary.id) {
    return false;
  }
  const conversation = shellState.conversationId === conversationId && shellState.conversation
    ? shellState.conversation
    : null;
  const events = conversation && Array.isArray(conversation.events) ? conversation.events : [];
  const latest = events.length > 0 ? events[events.length - 1] : null;
  if (!latest || latest.id !== boundary.id || (latest.source !== "user" && latest.source !== "audio")) {
    return false;
  }
  return conversationRuntimeTimelineEvents(conversationId, boundary).length > 0;
}

function conversationActiveLinkedRunIds(conversationId, boundary) {
  const conversation = shellState.conversationId === conversationId && shellState.conversation
    ? shellState.conversation
    : null;
  const events = conversation && Array.isArray(conversation.events) ? conversation.events : [];
  const runIds = [];
  events.forEach(function(event) {
    if (!event || event.type !== "run-link" || !event.runId || !conversationEventBelongsToRuntimeBoundary(event, boundary)) {
      return;
    }
    runIds.push(conversationDisplayRunId(event.runId));
  });
  const session = conversation && conversation.session ? conversation.session : null;
  if (session && session.activeRunId) {
    runIds.push(conversationDisplayRunId(session.activeRunId));
  }
  return Array.from(new Set(runIds.filter(Boolean))).filter(conversationRunIsActive);
}

function conversationEventBelongsToRuntimeBoundary(event, boundary) {
  if (!boundary) {
    return true;
  }
  if (boundary.id && event.id === boundary.id) {
    return true;
  }
  if (!boundary.createdAt || !event.createdAt) {
    return true;
  }
  return new Date(event.createdAt).getTime() >= new Date(boundary.createdAt).getTime();
}

function conversationRunIsActive(runId) {
  if (!runId) {
    return false;
  }
  const workspace = shellState.workspaceByRunId && shellState.workspaceByRunId[runId]
    ? shellState.workspaceByRunId[runId]
    : null;
  const run = typeof linkedRunById === "function" ? linkedRunById(runId) : workspace && workspace.run;
  const status = run && run.status ? String(run.status) : workspace && workspace.run && workspace.run.status ? String(workspace.run.status) : "";
  return Boolean(status && !isTerminalRunStatus(status));
}

function conversationRuntimeTimelineEvents(conversationId, boundary) {
  return compactConversationRuntimeEvents(conversationRuntimeEventsForBoundary(conversationId, boundary));
}

function conversationRuntimeTimelineHasContextProvenance(conversationId, boundary) {
  return conversationRuntimeTimelineEvents(conversationId, boundary).some(function(event) {
    return event && event.kind === "coordinator.context.loaded";
  });
}

function compactConversationRuntimeEvents(events) {
  const compacted = [];
  let rollingEvent = null;
  (Array.isArray(events) ? events : []).forEach(function(event) {
    if (!event) {
      return;
    }
    const displayEvent = displayRuntimeEvent(event);
    if (!displayEvent) {
      return;
    }
    if (isDurableConversationRuntimeEvent(displayEvent)) {
      rollingEvent = null;
      compacted.push(displayEvent);
      return;
    }
    rollingEvent = displayEvent;
  });
  if (rollingEvent) {
    compacted.push(rollingEvent);
  }
  return removeSupersededCoordinatorProgressRuntimeEvents(removeSupersededFailureRuntimeEvents(compacted));
}

function displayRuntimeEvent(event) {
  if (isExpectedRuntimeArtifactMiss(event)) {
    return null;
  }
  if (isStaleActiveRuntimeEventAfterRunCard(event)) {
    return null;
  }
  if (isNonBlockingMissingFileRuntimeEvent(event)) {
    const payload = event && event.payload && typeof event.payload === "object" ? event.payload : {};
    const toolPayload = payload.payload && typeof payload.payload === "object" ? payload.payload : payload;
    const target = String(toolPayload.target || "");
    const displayPayload = Object.assign({}, payload);
    delete displayPayload.statusEvent;
    return Object.assign({}, event, {
      status: "info",
      title: target ? "File not found: " + target : "File not found",
      summary: "I checked for this file and it is not present. I will continue with the available project context.",
      payload: displayPayload
    });
  }
  return event;
}

function isStaleActiveRuntimeEventAfterRunCard(event) {
  if (!event || !event.runId || !isActiveRuntimeProgressEvent(event)) {
    return false;
  }
  const runId = conversationDisplayRunId(event.runId);
  if (!runId || findCommandCenterRun(runId)) {
    return false;
  }
  const workspace = shellState.workspaceByRunId && shellState.workspaceByRunId[runId] ? shellState.workspaceByRunId[runId] : null;
  const run = workspace && workspace.run ? workspace.run : typeof linkedRunById === "function" ? linkedRunById(runId) : null;
  const status = String(run && run.status || "").toLowerCase();
  if (!status || !isTerminalRunStatus(status) || runHasPendingApproval(runId, workspace)) {
    return false;
  }
  return conversationHasRunCardForRun(runId);
}

function conversationHasRunCardForRun(runId) {
  const conversation = shellState.conversation || {};
  const messages = Array.isArray(conversation.events) ? conversation.events : [];
  return messages.some(function(message) {
    return message && message.type === "run-link" && conversationDisplayRunId(message.runId || "") === runId;
  });
}

function isExpectedRuntimeArtifactMiss(event) {
  if (String(event && event.kind || "") !== "tool.failed" || String(event && event.status || "") !== "failed") {
    return false;
  }
  const payload = event && event.payload && typeof event.payload === "object" ? event.payload : {};
  const toolPayload = payload.payload && typeof payload.payload === "object" ? payload.payload : payload;
  const tool = String(toolPayload.tool || "");
  const target = String(toolPayload.target || "");
  const detail = String(toolPayload.error || event.summary || "");
  return tool === "workspace.read-artifact" &&
    target.toLowerCase() === "work/proposed-edits.json" &&
    /\\b(no such file|enoent)\\b/i.test(detail);
}

function isNonBlockingMissingFileRuntimeEvent(event) {
  if (String(event && event.kind || "") !== "tool.failed" || String(event && event.status || "") !== "failed") {
    return false;
  }
  const payload = event && event.payload && typeof event.payload === "object" ? event.payload : {};
  const toolPayload = payload.payload && typeof payload.payload === "object" ? payload.payload : payload;
  return Boolean(missingFileProbeInfo({
    tool: toolPayload.tool,
    actionType: toolPayload.actionType,
    target: toolPayload.target || toolPayload.path,
    detail: [toolPayload.detail, toolPayload.error, event.summary].map(function(value) { return String(value || ""); }).join(" ")
  }));
}

function removeSupersededFailureRuntimeEvents(events) {
  return (Array.isArray(events) ? events : []).filter(function(event, index, list) {
    if (!isFailureRuntimeEvent(event)) {
      return true;
    }
    const next = list.slice(index + 1).find(function(candidate) {
      return candidate && runtimeEventsShareWorkScope(event, candidate) && isCorrectiveRuntimeEvent(candidate);
    });
    return !next;
  });
}

function isFailureRuntimeEvent(event) {
  const status = String(event && event.status || "");
  return status === "failed" || status === "blocked";
}

function isCorrectiveRuntimeEvent(event) {
  if (!event) {
    return false;
  }
  const text = [event.kind, event.title, event.summary].map(function(value) {
    return String(value || "").toLowerCase();
  }).join(" ");
  return /\\b(repair|repaired|adjust|adjusted|correct|corrected|recover|recovered|retry|replan|replanned|passed|complete|completed|prepared|approval)\\b/.test(text);
}

function runtimeEventsShareWorkScope(left, right) {
  if (!left || !right) {
    return false;
  }
  if (left.coordinatorTurnId && right.coordinatorTurnId && left.coordinatorTurnId === right.coordinatorTurnId) {
    return true;
  }
  if (left.runId && right.runId && left.runId === right.runId) {
    return true;
  }
  if (left.taskSessionId && right.taskSessionId && left.taskSessionId === right.taskSessionId) {
    return true;
  }
  return !left.coordinatorTurnId && !left.runId && !left.taskSessionId;
}

function removeSupersededCoordinatorProgressRuntimeEvents(events) {
  return (Array.isArray(events) ? events : []).filter(function(event, index, list) {
    if (!isCoordinatorProgressRuntimeEvent(event)) {
      return true;
    }
    const next = list.slice(index + 1).find(function(candidate) {
      return candidate && runtimeEventsShareExplicitWorkScope(event, candidate);
    });
    return !(isCoordinatorProgressRuntimeEvent(next) || isCoordinatorTerminalRuntimeEvent(next));
  });
}

function runtimeEventsShareExplicitWorkScope(left, right) {
  if (!left || !right) {
    return false;
  }
  if (left.coordinatorTurnId && right.coordinatorTurnId && left.coordinatorTurnId === right.coordinatorTurnId) {
    return true;
  }
  if (left.runId && right.runId && left.runId === right.runId) {
    return true;
  }
  if (left.taskSessionId && right.taskSessionId && left.taskSessionId === right.taskSessionId) {
    return true;
  }
  return false;
}

function isCoordinatorProgressRuntimeEvent(event) {
  const kind = String(event && event.kind ? event.kind : "");
  return kind === "coordinator.action_plan.created" ||
    kind === "coordinator.action_plan.normalized" ||
    kind === "coordinator.validation.failed" ||
    kind === "coordinator.repair.started" ||
    kind === "coordinator.repair.completed" ||
    kind === "coordinator.repair.failed" ||
    kind === "coordinator.validation.started" ||
    kind === "coordinator.tool_plan.completed" ||
    kind === "coordinator.tool.started" ||
    kind === "coordinator.tool.completed";
}

function isCoordinatorTerminalRuntimeEvent(event) {
  const kind = String(event && event.kind ? event.kind : "");
  return kind === "coordinator.turn.completed" ||
    kind === "coordinator.turn.failed" ||
    kind.indexOf("coordinator.handoff.") === 0;
}

function isDurableConversationRuntimeEvent(event) {
  const kind = String(event && event.kind ? event.kind : "");
  const status = String(event && event.status ? event.status : "");
  if (status === "failed" || status === "blocked") {
    return true;
  }
  return kind === "run.queued" ||
    kind === "coordinator.context.loaded" ||
    kind === "coordinator.action_plan.created" ||
    kind === "coordinator.action_plan.normalized" ||
    kind === "coordinator.repair.completed" ||
    kind === "coordinator.turn.completed" ||
    kind === "coordinator.turn.failed" ||
    kind.indexOf("coordinator.handoff.") === 0;
}

function conversationRuntimeEventsForBoundary(conversationId, boundary) {
  const events = conversationRuntimeEvents(conversationId).filter(function(event) {
    return !(event && event.runId && runIsKnownMissing(conversationDisplayRunId(event.runId)));
  });
  if (!boundary) {
    return events;
  }
  return events.filter(function(event) {
    return runtimeEventBelongsToUserTurn(event, boundary);
  });
}

function latestUserTurnBoundary(messages) {
  const items = Array.isArray(messages) ? messages : [];
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const message = items[index];
    if (message && (message.source === "user" || message.source === "audio")) {
      return {
        id: message.id || "",
        createdAt: message.createdAt || ""
      };
    }
  }
  return null;
}

function userTurnBoundaryForConversationEvent(event) {
  const items = shellState.conversation && Array.isArray(shellState.conversation.events)
    ? shellState.conversation.events
    : [];
  const eventId = event && event.id ? event.id : "";
  const eventIndex = eventId
    ? items.findIndex(function(item) { return item && item.id === eventId; })
    : -1;
  const boundaryItems = eventIndex >= 0 ? items.slice(0, eventIndex + 1) : items;
  return latestUserTurnBoundary(boundaryItems);
}

function runtimeEventBelongsToUserTurn(event, boundary) {
  if (!event || !boundary) {
    return true;
  }
  const payload = event.payload && typeof event.payload === "object" ? event.payload : {};
  if (boundary.id && payload.sourceEventId === boundary.id) {
    return true;
  }
  const turnId = event.coordinatorTurnId || "";
  if (boundary.id && turnId && coordinatorTurnSourceEventId(turnId) === boundary.id) {
    return true;
  }
  if (!boundary.createdAt || !event.createdAt) {
    return false;
  }
  return new Date(event.createdAt).getTime() >= new Date(boundary.createdAt).getTime();
}

function runtimeEventHasExplicitUserTurnMatch(event, boundary) {
  if (!event || !boundary) {
    return true;
  }
  const payload = event.payload && typeof event.payload === "object" ? event.payload : {};
  if (boundary.id && payload.sourceEventId === boundary.id) {
    return true;
  }
  const turnId = event.coordinatorTurnId || "";
  return Boolean(boundary.id && turnId && coordinatorTurnSourceEventId(turnId) === boundary.id);
}

function coordinatorTurnSourceEventId(transcriptId) {
  const turn = findCoordinatorTurn(transcriptId);
  return turn && turn.sourceEventId ? turn.sourceEventId : "";
}

function conversationRuntimeEventHtml(event, options) {
  const contract = runtimeStatusContract(event);
  const status = runtimeEventEffectiveStatus(event, contract);
  const icon = status === "failed"
    ? "fa-solid fa-triangle-exclamation"
    : status === "completed"
      ? "fa-solid fa-circle-check"
      : status === "started"
        ? "fa-regular fa-clock"
        : "fa-solid fa-circle-info";
  const meta = [titleCase(String(status).replace(/-/g, " ")), event.createdAt ? compactDateTime(event.createdAt) : ""]
    .filter(Boolean)
    .join(" · ");
  const title = userFacingCoordinatorRuntimeTitle(event);
  const summary = userFacingCoordinatorRuntimeSummary(event);
  return "<article class='runtime-event " + escapeAttr(status) + "' data-runtime-event-id='" + escapeAttr(event.id || "") + "'>" +
    "<div class='message-body'>" +
      "<header class='runtime-event-header'><i class='" + escapeAttr(icon) + "' aria-hidden='true'></i><strong>" + escapeHtml(title) + "</strong><span>" + escapeHtml(meta) + "</span></header>" +
      (summary ? "<p>" + escapeHtml(summary) + "</p>" : "") +
      (!options || options.showDetails !== false ? conversationRuntimeEventDetailHtml(event) : "") +
    "</div>" +
  "</article>";
}

function runtimeEventEffectiveStatus(event, contract) {
  if (contract && contract.state) {
    return normalizedRuntimeEventStatus(contract.state);
  }
  const toolName = runtimeEventToolName(event);
  if (toolName === "runtime.verify-local-app" || toolName === "browser.capture-page") {
    const resultStatus = runtimeEventToolResultStatus(event);
    if (resultStatus) {
      return normalizedRuntimeEventStatus(resultStatus);
    }
  }
  return normalizedRuntimeEventStatus(event && event.status || "info");
}

function runtimeEventToolResultStatus(event) {
  const payload = event && event.payload && typeof event.payload === "object" ? event.payload : {};
  const nestedPayload = payload.payload && typeof payload.payload === "object" ? payload.payload : payload;
  return typeof nestedPayload.resultStatus === "string" ? nestedPayload.resultStatus : "";
}

function runtimeStatusContract(event) {
  const payload = event && event.payload && typeof event.payload === "object" ? event.payload : {};
  const statusEvent = payload.statusEvent && typeof payload.statusEvent === "object" ? payload.statusEvent : null;
  if (!isRuntimeStatusContract(statusEvent)) {
    return null;
  }
  return statusEvent;
}

function runtimeEventJobStage(event) {
  if (!event || event.kind !== "job.started") {
    return "";
  }
  const payload = event.payload && typeof event.payload === "object" ? event.payload : {};
  const nestedPayload = payload.payload && typeof payload.payload === "object" ? payload.payload : payload;
  return typeof nestedPayload.stage === "string" ? nestedPayload.stage.toLowerCase() : "";
}

function userFacingJobStartedTitle(event) {
  const stage = runtimeEventJobStage(event);
  if (stage === "finalize") {
    return "Applying approved patch";
  }
  if (stage === "verify") {
    return "Checking changes";
  }
  if (stage === "execute") {
    return "Drafting changes";
  }
  if (stage === "repair") {
    return "Repairing changes";
  }
  if (stage === "intake") {
    return "Preparing run";
  }
  return "";
}

function userFacingJobStartedSummary(event) {
  const stage = runtimeEventJobStage(event);
  if (stage === "finalize") {
    return "Applying the approved patch.";
  }
  if (stage === "verify") {
    return "Checking the proposed changes.";
  }
  if (stage === "execute") {
    return "Drafting the requested changes.";
  }
  if (stage === "repair") {
    return "Repairing the proposed changes.";
  }
  if (stage === "intake") {
    return "Preparing the run.";
  }
  return "";
}

function userFacingCoordinatorRuntimeTitle(event) {
  if (!event) {
    return "Update";
  }
  const jobTitle = userFacingJobStartedTitle(event);
  if (jobTitle) {
    return jobTitle;
  }
  const contract = runtimeStatusContract(event);
  if (contract && typeof contract.label === "string" && contract.label.trim()) {
    return userFacingRuntimeContractLabel(contract.label.trim(), event);
  }
  const payload = event.payload && typeof event.payload === "object" ? event.payload : {};
  const kind = String(event.kind || "");
  const title = String(event.title || event.kind || "Update");
  if (runtimeEventToolName(event) === "runtime.verify-local-app") {
    const status = runtimeEventEffectiveStatus(event, contract);
    if (status === "failed") {
      return "Runtime verification failed";
    }
    if (status === "blocked") {
      return "Runtime verification blocked";
    }
    if (status === "completed") {
      return "Runtime verification complete";
    }
    return "Verifying local runtime";
  }
  if (runtimeEventToolName(event) === "browser.capture-page") {
    const status = runtimeEventEffectiveStatus(event, contract);
    if (status === "failed") {
      return "Browser inspection failed";
    }
    if (status === "blocked") {
      return "Browser inspection blocked";
    }
    if (status === "completed") {
      return "Browser inspection complete";
    }
    return "Inspecting browser page";
  }
  if (kind === "model.call.started" || kind === "coordinator.model.started" || /^model call started\\b/i.test(title)) {
    return userFacingModelStepTitle(payload.promptKind || title);
  }
  if (kind === "run.queued" || kind === "coordinator.run.queued" || /^run queued\\b/i.test(title)) {
    return "Run queued";
  }
  const workspaceTitle = userFacingWorkspaceRuntimeTitle(kind, runtimeEventEffectiveStatus(event, contract));
  if (workspaceTitle) {
    return workspaceTitle;
  }
  if (/^file not found:/i.test(title)) {
    return title;
  }
  return userFacingRuntimeText(title);
}

function userFacingRuntimeContractLabel(label, event) {
  const jobTitle = userFacingJobStartedTitle(event);
  if (jobTitle) {
    return jobTitle;
  }
  const toolName = runtimeEventToolName(event);
  const status = runtimeEventEffectiveStatus(event, runtimeStatusContract(event));
  if (toolName === "workspace.gitStatus") {
    if (status === "failed") return "Could not check git status";
    if (status === "blocked") return "Git status check blocked";
    if (status === "completed") return "Checked git status";
    return "Checking git status";
  }
  if (toolName === "workspace.gitDiff") {
    if (status === "failed") return "Could not inspect workspace changes";
    if (status === "blocked") return "Workspace change inspection blocked";
    if (status === "completed") return "Checked workspace changes";
    return "Checking workspace changes";
  }
  if (toolName === "workspace.readFile") {
    if (status === "failed") return "Could not read file";
    if (status === "blocked") return "File read blocked";
    if (status === "completed") return "Read file";
    return "Reading file";
  }
  if (toolName === "project.context.read") {
    if (status === "failed") return "Could not load project context";
    if (status === "blocked") return "Project context blocked";
    if (status === "completed") return "Loaded project context";
    return "Loading project context";
  }
  if (toolName === "workspace.gitPlan") {
    if (status === "failed") return "Could not prepare git plan";
    if (status === "blocked") return "Git planning blocked";
    if (status === "completed") return "Prepared git plan";
    return "Preparing git plan";
  }
  return label;
}

function userFacingWorkspaceRuntimeTitle(kind, status) {
  if (String(kind || "").indexOf("workspace.gitStatus") === 0) {
    if (status === "failed") return "Could not check git status";
    if (status === "blocked") return "Git status check blocked";
    if (status === "completed") return "Checked git status";
    return "Checking git status";
  }
  if (String(kind || "").indexOf("workspace.gitDiff") === 0) {
    if (status === "failed") return "Could not inspect workspace changes";
    if (status === "blocked") return "Workspace change inspection blocked";
    if (status === "completed") return "Checked workspace changes";
    return "Checking workspace changes";
  }
  if (String(kind || "").indexOf("workspace.readFile") === 0) {
    if (status === "failed") return "Could not read file";
    if (status === "blocked") return "File read blocked";
    if (status === "completed") return "Read file";
    return "Reading file";
  }
  if (String(kind || "").indexOf("workspace.gitPlan") === 0) {
    if (status === "failed") return "Could not prepare git plan";
    if (status === "blocked") return "Git planning blocked";
    if (status === "completed") return "Prepared git plan";
    return "Preparing git plan";
  }
  return "";
}

function runtimeEventToolName(event) {
  const payload = event && event.payload && typeof event.payload === "object" ? event.payload : {};
  if (payload.toolCall && typeof payload.toolCall === "object" && payload.toolCall.name) {
    return String(payload.toolCall.name || "");
  }
  if (payload.name) {
    return String(payload.name || "");
  }
  const nestedPayload = payload.payload && typeof payload.payload === "object" ? payload.payload : payload;
  if (nestedPayload.tool) {
    return String(nestedPayload.tool || "");
  }
  return "";
}

function userFacingRuntimeText(value) {
  const text = userFacingCoordinatorText(value);
  const spaced = text
    .replace(/\\b([a-z][a-z0-9_-]*)\\.([a-z][a-z0-9_-]*)\\b/gi, function(_, left, right) {
      return left + " " + right.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
    })
    .replace(/[_-]+/g, " ")
    .replace(/\\s+/g, " ")
    .trim();
  if (!spaced) {
    return "";
  }
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function userFacingModelStepTitle(promptKind) {
  const value = String(promptKind || "").toLowerCase();
  if (value.indexOf("coding") >= 0 || value.indexOf("implementation") >= 0) {
    return "Drafting code changes";
  }
  if (value.indexOf("verify") >= 0 || value.indexOf("validation") >= 0) {
    return "Checking changes";
  }
  if (value.indexOf("review") >= 0 || value.indexOf("inspect") >= 0) {
    return "Reviewing changes";
  }
  if (value.indexOf("plan") >= 0) {
    return "Planning";
  }
  return "Working";
}

function userFacingCoordinatorRuntimeSummary(event) {
  if (!event) {
    return "";
  }
  const jobSummary = userFacingJobStartedSummary(event);
  if (jobSummary) {
    return jobSummary;
  }
  const payload = event.payload && typeof event.payload === "object" ? event.payload : {};
  const kind = String(event.kind || "");
  const title = String(event.title || "");
  const rawSummary = String(event.summary || "");
  if (kind === "run.queued" || kind === "coordinator.run.queued" || /\brun queued\b/i.test(title)) {
    const workflowTemplateId = typeof payload.workflowTemplateId === "string" ? payload.workflowTemplateId.trim() : "";
    return workflowTemplateId ? "A " + workflowTemplateId + " workflow run was queued." : "A workflow run was queued.";
  }
  const contract = runtimeStatusContract(event);
  if (contract && typeof contract.detail === "string" && contract.detail.trim()) {
    return contract.detail.trim();
  }
  if (runtimeEventToolName(event) === "runtime.verify-local-app") {
    return userFacingRuntimeVerifierSummary(rawSummary);
  }
  if (runtimeEventToolName(event) === "browser.capture-page") {
    return userFacingBrowserInspectionSummary(rawSummary);
  }
  if (kind === "model.call.started" || kind === "coordinator.model.started" || /\bmodel call started\b/i.test(title)) {
    return userFacingModelStepLabel(payload.promptKind || rawSummary || title);
  }
  if (/^[a-z0-9_-]+ \\/ [a-z0-9_.-]+$/i.test(rawSummary.trim())) {
    return userFacingModelStepLabel(payload.promptKind || title);
  }
  return rawSummary ? userFacingCoordinatorText(rawSummary) : "";
}

function userFacingRuntimeVerifierSummary(rawSummary) {
  const text = String(rawSummary || "").trim();
  if (!text || /runtime\.verify-local-app/i.test(text)) {
    return "Checking local service startup, loopback health probes, and cleanup.";
  }
  return userFacingCoordinatorText(text);
}

function userFacingBrowserInspectionSummary(rawSummary) {
  const text = String(rawSummary || "").trim();
  if (!text || /browser\.capture-page/i.test(text)) {
    return "Opening the page and collecting browser evidence.";
  }
  return userFacingCoordinatorText(text);
}

function userFacingModelStepLabel(promptKind) {
  const value = String(promptKind || "").toLowerCase();
  if (value.indexOf("coding") >= 0 || value.indexOf("implementation") >= 0) {
    return "Drafting code changes.";
  }
  if (value.indexOf("verify") >= 0 || value.indexOf("validation") >= 0) {
    return "Checking changes.";
  }
  if (value.indexOf("review") >= 0 || value.indexOf("inspect") >= 0) {
    return "Reviewing changes.";
  }
  if (value.indexOf("plan") >= 0) {
    return "Planning the next step.";
  }
  return "Working on the next step.";
}

function conversationRuntimeEventDetailHtml(event) {
  const sanitizedDetails = sanitizedRuntimeEventDetailHtml(event);
  if (sanitizedDetails) {
    return sanitizedDetails;
  }
  if (!event || !runtimeEventShouldExposeInlineDetails(event)) {
    return "";
  }
  const openIds = shellState.chat && Array.isArray(shellState.chat.openRuntimeEventDetailIds)
    ? shellState.chat.openRuntimeEventDetailIds
    : [];
  const conversationDetailId = event && event.id ? "runtime-event:" + event.id : "";
  const openAttr = event && event.id && (openIds.indexOf(event.id) >= 0 || conversationDetailIsOpen(conversationDetailId)) ? " open" : "";
  const detail = {
    id: event.id,
    kind: event.kind,
    status: event.status,
    runId: event.runId,
    taskSessionId: event.taskSessionId,
    coordinatorTurnId: event.coordinatorTurnId,
    payload: event.payload || {}
  };
  let formatted = "";
  try {
    formatted = JSON.stringify(detail, null, 2);
  } catch {
    formatted = String(event.kind || event.id || "runtime event");
  }
  return "<details class='runtime-event-detail'" + openAttr + " data-runtime-event-detail-id='" + escapeAttr(event.id || "") + "' data-conversation-detail-id='" + escapeAttr(conversationDetailId) + "'><summary>Details</summary><pre>" + escapeHtml(formatted) + "</pre></details>";
}

function sanitizedRuntimeEventDetailHtml(event) {
  const payload = event && event.payload && typeof event.payload === "object" ? event.payload : {};
  const documents = Array.isArray(payload.projectContextDocuments) ? payload.projectContextDocuments : [];
  if (!documents.length) {
    return "";
  }
  const rows = documents.slice(0, 5).map(function(doc) {
    const tags = Array.isArray(doc && doc.tags) ? doc.tags.filter(Boolean).join(", ") : "";
    const meta = [doc && doc.includeMode ? String(doc.includeMode) : "", tags].filter(Boolean).join(" · ");
    return "<li><strong>" + escapeHtml(doc && doc.title ? String(doc.title) : "Project context") + "</strong>" +
      (meta ? "<span>" + escapeHtml(meta) + "</span>" : "") +
      "</li>";
  }).join("");
  return "<ul class='runtime-event-context-docs'>" + rows + "</ul>";
}

function runtimeEventShouldExposeInlineDetails(event) {
  const status = runtimeEventEffectiveStatus(event, runtimeStatusContract(event));
  if (status !== "failed" && status !== "blocked") {
    return false;
  }
  const payload = event && event.payload && typeof event.payload === "object" ? event.payload : {};
  const nestedPayload = payload.payload && typeof payload.payload === "object" ? payload.payload : payload;
  const detail = String(nestedPayload.error || nestedPayload.reason || payload.error || payload.reason || "");
  return Boolean(detail && detail.length <= 400 && !looksLikeJsonPayload(detail));
}

function looksLikeJsonPayload(value) {
  const text = String(value || "").trim();
  return /^[[{]/.test(text) || /"code"\\s*:\\s*"invalid_|"path"\\s*:\\s*\\[|"message"\\s*:/.test(text);
}

function rememberOpenRuntimeEventDetails() {
  const openIds = Array.from(document.querySelectorAll(".runtime-event-detail[open][data-runtime-event-detail-id]")).map(function(node) {
    return node.dataset.runtimeEventDetailId || "";
  }).filter(Boolean);
  if (!shellState.chat) {
    shellState.chat = {};
  }
  shellState.chat.openRuntimeEventDetailIds = uniqueStringList(openIds).slice(0, 50);
}

function rememberOpenConversationDetails() {
  const log = document.getElementById("chat-log");
  if (!log || typeof log.querySelectorAll !== "function") {
    return;
  }
  const openIds = Array.from(log.querySelectorAll("details[open][data-conversation-detail-id]")).map(function(node) {
    return node.dataset.conversationDetailId || "";
  }).filter(Boolean);
  if (!shellState.chat) {
    shellState.chat = {};
  }
  shellState.chat.openConversationDetailIds = uniqueStringList(openIds).slice(0, 100);
}

function conversationDetailIsOpen(detailId) {
  const openIds = shellState.chat && Array.isArray(shellState.chat.openConversationDetailIds)
    ? shellState.chat.openConversationDetailIds
    : [];
  return Boolean(detailId && openIds.indexOf(detailId) >= 0);
}

function conversationDetailOpenAttr(detailId, defaultOpen) {
  if (conversationDetailIsOpen(detailId)) {
    return " open";
  }
  return defaultOpen ? " open" : "";
}

function currentCoordinatorActivityLabel() {
  if (shellState.chat && shellState.chat.stopping) {
    return "Stopping";
  }
  if (shellState.sending) {
    return "Thinking";
  }
  const boundary = latestUserTurnBoundary(shellState.conversation && shellState.conversation.events ? shellState.conversation.events : []);
  if (conversationLatestRuntimeProgressIsStaleAfterRunCard(shellState.conversationId, boundary)) {
    return "";
  }
  if (conversationLatestRuntimeEventIsTerminal(shellState.conversationId, boundary)) {
    return "";
  }
  if (latestUserTurnAwaitingCoordinatorResponse()) {
    return "Thinking";
  }
  const statusEvent = latestPendingCoordinatorStatusEvent();
  const turn = currentRunningCoordinatorTurn();
  if (!statusEvent && !turn) {
    return "";
  }
  const label = coordinatorStatusEventActivityLabel(statusEvent);
  if (label) {
    return label;
  }
  if (turn) {
    const toolCalls = Array.isArray(turn.toolCalls) ? turn.toolCalls : [];
    const lastCall = toolCalls.length ? toolCalls[toolCalls.length - 1] : null;
    const toolName = lastCall && lastCall.name ? String(lastCall.name) : "";
    if (toolName === "runs.getWorkspace") {
      return "Inspecting agent results";
    }
    if (toolName.indexOf("workspace.") === 0) {
      return "Inspecting project context";
    }
  }
  return "Thinking";
}

function coordinatorStatusEventActivityLabel(event) {
  const metadata = event && event.metadata && typeof event.metadata === "object" ? event.metadata : {};
  if (metadata.action === "coordinator-handoff-continuation-start") {
    const runId = conversationDisplayRunId(event && event.runId || "");
    if (runId && !conversationRunIsActive(runId)) {
      return "";
    }
    return "Inspecting agent results";
  }
  return "";
}

function latestPendingCoordinatorStatusEvent() {
  const events = shellState.conversation && Array.isArray(shellState.conversation.events)
    ? shellState.conversation.events.filter(isRenderableConversationEvent)
    : [];
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (!event) {
      continue;
    }
    if (event.source === "user" || event.source === "audio") {
      return null;
    }
    if (event.source === "coordinator" && event.type !== "status") {
      return null;
    }
    const label = coordinatorStatusEventActivityLabel(event);
    if (label) {
      return coordinatorActivityTimestampIsFresh(event.createdAt) ? event : null;
    }
    if (event.source === "coordinator" && event.type === "status") {
      return null;
    }
  }
  return null;
}

function currentRunningCoordinatorTurn() {
  return runningCoordinatorTurnForConversation(shellState.conversationId || "");
}

function currentConversationHasRunningCoordinatorTurn() {
  return Boolean(currentRunningCoordinatorTurn());
}

function runningCoordinatorTurnForConversation(conversationId) {
  const turns = shellState.coordinatorTurnsByConversationId[conversationId || ""] || [];
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    const turn = turns[index];
    if (coordinatorTurnIsCurrentlyRunning(turn)) {
      return turn;
    }
  }
  return null;
}

function coordinatorTurnIsCurrentlyRunning(turn) {
  if (!turn || turn.status !== "running") {
    return false;
  }
  return coordinatorActivityTimestampIsFresh(turn.updatedAt || turn.createdAt);
}

function coordinatorActivityTimestampIsFresh(value) {
  const timestamp = Date.parse(value || "");
  if (!Number.isFinite(timestamp)) {
    return true;
  }
  return Date.now() - timestamp < COORDINATOR_ACTIVE_TURN_WINDOW_MS;
}

function coordinatorTurnsRenderKey(conversationId) {
  const turns = shellState.coordinatorTurnsByConversationId[conversationId || ""] || [];
  if (turns.length === 0) {
    return "turns:0";
  }
  const last = turns[turns.length - 1] || {};
  return ["turns", turns.length, last.id || "", last.status || "", last.updatedAt || "", (last.executedActionIds || []).length, (last.gitOperations || []).length, (last.validationErrors || []).length].join(":");
}

function approvalQueueRenderKey(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return "approvals:0";
  }
  const last = items[items.length - 1] || {};
  const approval = last.approval || {};
  return ["approvals", items.length, approval.id || "", approval.status || "", approval.timestamps ? approval.timestamps.requestedAt || "" : ""].join(":");
}

function conversationApprovalQueueItems(messages) {
  const queue = shellState.approvalQueue || { pending: [] };
  const pending = Array.isArray(queue.pending) ? queue.pending : [];
  if (pending.length === 0) {
    return [];
  }
  const conversation = shellState.conversation || {};
  const session = conversation.session || {};
  const conversationEvents = Array.isArray(conversation.events) ? conversation.events : [];
  const conversationRunIds = new Set();
  conversationEvents.map(function(event) {
    return event.runId || "";
  }).filter(Boolean).forEach(function(runId) {
    conversationRunIds.add(runId);
    conversationRunIds.add(conversationDisplayRunId(runId));
  });
  if (session.activeRunId) {
    conversationRunIds.add(session.activeRunId);
    conversationRunIds.add(conversationDisplayRunId(session.activeRunId));
  }
  if (conversationRunIds.size === 0) {
    return [];
  }
  const messageRunIds = new Set((messages || []).map(function(message) {
    return message.runId || "";
  }).filter(Boolean));
  return pending.filter(function(item) {
    const approval = item && item.approval ? item.approval : {};
    const runId = approval.runId || (item.run && item.run.id) || "";
    return runId && conversationRunIds.has(runId) && !messageRunIds.has(runId);
  }).sort(function(left, right) {
    const leftDate = left.approval && left.approval.timestamps ? left.approval.timestamps.requestedAt || "" : "";
    const rightDate = right.approval && right.approval.timestamps ? right.approval.timestamps.requestedAt || "" : "";
    return leftDate.localeCompare(rightDate);
  });
}

function isRenderableConversationEvent(event) {
  const allowedType = event.type === "message" || event.type === "run-link" || event.type === "status" || event.type === "guidance";
  const content = conversationEventRawContent(event);
  return allowedType && event.type !== "pre-run-checklist" && !isInternalResearchSourceProcessingEvent(event) && content.length > 0;
}

function isInternalResearchSourceProcessingEvent(event) {
  if (!event || event.source !== "user" || event.type !== "message") {
    return false;
  }
  const metadata = event.metadata && typeof event.metadata === "object" ? event.metadata : {};
  const researchContext = metadata.researchContext && typeof metadata.researchContext === "object" ? metadata.researchContext : {};
  return researchContext.sourceAction === "process-selected-sources";
}

function conversationEventRawContent(event) {
  const content = String(event && event.content || "").trim();
  if (content) {
    return content;
  }
  const metadata = event && event.metadata && typeof event.metadata === "object" ? event.metadata : {};
  const candidates = [
    metadata.request,
    metadata.userRequest,
    metadata.originalRequest,
    metadata.pendingPlan && metadata.pendingPlan.request,
    metadata.coordinatorActionPlan && metadata.coordinatorActionPlan.userRequest,
    metadata.context && metadata.context.userRequest
  ];
  const fallback = candidates.find(function(value) {
    return typeof value === "string" && value.trim();
  });
  return fallback ? String(fallback).trim() : "";
}

function approvalQueueMessageHtml(item) {
  const approval = item && item.approval ? item.approval : {};
  const run = item && item.run ? item.run : {};
  const runId = approval.runId || run.id || "";
  const runLabel = run.displayName || run.goal || run.id || "Run";
  const artifactLinks = Array.isArray(item && item.evidenceArtifacts) ? item.evidenceArtifacts.map(function(artifact) {
    return {
      path: artifact.path || "",
      label: artifact.label || artifact.path || "Artifact"
    };
  }).filter(function(link) {
    return link.path;
  }) : [];
  return runSeparatorHtml(runId) +
    "<article class='message agent approval-message' data-message-run-id='" + escapeAttr(runId) + "'>" +
      "<div class='message-body'>" +
        "<div class='coordinator-voice'>" + escapeHtml(runLabel) + "</div>" +
        runArtifactLinksHtml(runId, artifactLinks) +
        approvalDecisionCardHtml(approval, runId) +
      "</div>" +
    "</article>";
}

function renderConversationMarkdownBlock(content, className) {
  return "<div class='" + className + " run-answer' style='white-space: normal; overflow-wrap: anywhere;'>" + renderMarkdown(content) + "</div>";
}

function renderConversationBodyHtml(event) {
  const metadata = event && event.metadata && typeof event.metadata === "object" ? event.metadata : {};
  if (metadata.action === "coordinator-handoff" && metadata.handoffKind === "approval-required") {
    return approvalRequiredHandoffHtml(event);
  }
  if (metadata.action === "coordinator-handoff" && metadata.handoffKind === "completed") {
    return completedHandoffHtml(event);
  }
  if (metadata.approvalState === "applied" || metadata.approvalState === "approved") {
    return compactApprovalHandoffHtml(event);
  }
  if (metadata.planningInterview && typeof metadata.planningInterview === "object") {
    return coordinatorPlanningInterviewHtml(event);
  }
  const displayContent = conversationEventDisplayContent(event);
  const body = shouldRenderConversationMarkdown(event, displayContent)
    ? renderConversationMarkdownBlock(displayContent, "coordinator-voice")
    : escapeHtml(displayContent);
  return body +
    coordinatorDraftArtifactsHtml(coordinatorPlansForConversationEvent(event), coordinatorDesignDocsForConversationEvent(event)) +
    coordinatorExecutionGraphsHtml(metadata.coordinatorExecutionGraphs) +
    coordinatorPlanningInterviewHtml(event);
}

function approvalRequiredHandoffHtml(event) {
  const metadata = event && event.metadata && typeof event.metadata === "object" ? event.metadata : {};
  const resolvedHandoff = latestCompletedHandoffEventForRun(event && event.runId ? event.runId : "");
  if (resolvedHandoff) {
    return resolvedApprovalRequiredHandoffHtml(event, resolvedHandoff);
  }
  const content = conversationEventDisplayContent(event);
  const lines = content.split("\\n").map(function(line) {
    return line.trim();
  }).filter(Boolean);
  const intro = approvalRequiredHandoffIntro(lines);
  const files = Array.isArray(metadata.files) ? metadata.files.filter(function(file) {
    return file && file.path;
  }) : [];
  if (!files.length) {
    return escapeHtml(content);
  }
  const runId = event && event.runId ? event.runId : "";
  return "<div class='approval-handoff-clean'>" +
    "<p>" + escapeHtml(intro) + "</p>" +
    "<strong>Files pending approval:</strong>" +
    "<div class='run-file-changes approval-handoff-files'>" +
      files.map(function(file) {
        const path = String(file.path || "");
        const operation = String(file.operation || "change");
        return fileChangeRowButtonHtml(runId, path, "pending-approval", file, operation);
      }).join("") +
    "</div>" +
  "</div>";
}

function approvalRequiredHandoffIntro(lines) {
  const intro = (Array.isArray(lines) ? lines : []).find(function(line) {
    const trimmed = String(line || "").trim();
    return trimmed &&
      !/^files pending approval:?$/i.test(trimmed) &&
      !/^[-*]\\s+/.test(trimmed) &&
      !/^(review artifact|patch|approval checkpoint):/i.test(trimmed);
  });
  return intro || "I need your approval before this run can continue.";
}

function resolvedApprovalRequiredHandoffHtml(event, resolvedHandoff) {
  const runId = event && event.runId ? event.runId : "";
  const metadata = resolvedHandoff && resolvedHandoff.metadata && typeof resolvedHandoff.metadata === "object" ? resolvedHandoff.metadata : {};
  const files = completedHandoffFileChanges(resolvedHandoff);
  const fallbackFiles = event && event.metadata && Array.isArray(event.metadata.files)
    ? event.metadata.files.map(function(file) {
      return {
        path: String(file && file.path || ""),
        operation: String(file && file.operation || "change"),
        status: "applied"
      };
    }).filter(function(file) { return file.path; })
    : [];
  const appliedFiles = files.length ? files : fallbackFiles;
  if (!appliedFiles.length) {
    return compactApprovalHandoffHtml(resolvedHandoff);
  }
  const approvedBy = metadata.approvedBy ? String(metadata.approvedBy) : "user";
  const approvedAt = metadata.approvalTimestamp ? String(metadata.approvalTimestamp) : "";
  const summary = "Approved by " + approvedBy + (approvedAt ? " at " + approvedAt : "");
  return "<div class='approval-handoff-clean approval-handoff-resolved'>" +
    "<p>" + escapeHtml(summary) + "</p>" +
    "<strong>Approved files:</strong>" +
    "<div class='run-file-changes approval-handoff-files'>" +
      appliedFiles.map(function(file) {
        const path = String(file.path || "");
        const operation = String(file.operation || "change");
        return fileChangeRowButtonHtml(runId, path, "applied", Object.assign({}, file, { status: "applied" }), operation);
      }).join("") +
    "</div>" +
  "</div>";
}

function compactApprovalHandoffHtml(event) {
  const metadata = event && event.metadata && typeof event.metadata === "object" ? event.metadata : {};
  const runId = event && event.runId ? event.runId : "";
  const appliedFiles = completedHandoffFileChanges(event);
  const fileCount = appliedFiles.length;
  const approvedBy = metadata.approvedBy ? String(metadata.approvedBy) : "user";
  const approvedAt = metadata.approvalTimestamp ? String(metadata.approvalTimestamp) : "";
  const action = metadata.approvalState === "approved" ? "Approved" : "Applied";
  const titleAction = metadata.approvalState === "approved" ? "Approved" : "Edited";
  const summary = action + " by " + approvedBy + (approvedAt ? " at " + approvedAt : "");
  const changeCard = runFileChangesCardHtml(appliedFiles, runId, {
    title: titleAction + " " + String(fileCount) + " file" + (fileCount === 1 ? "" : "s"),
    subtitle: summary,
    status: "applied",
    reviewLabel: "Review"
  });
  return changeCard || "<p class='run-answer-meta compact-approval-status'>" + escapeHtml(summary) + "</p>";
}

function completedHandoffHtml(event) {
  const metadata = event && event.metadata && typeof event.metadata === "object" ? event.metadata : {};
  if (metadata.approvalState === "applied" || metadata.approvalState === "approved") {
    return compactApprovalHandoffHtml(event);
  }
  const runId = event && event.runId ? event.runId : "";
  const changes = completedHandoffFileChanges(event);
  const changeCard = runFileChangesCardHtml(changes, runId, {
    status: "applied",
    reviewLabel: "Review"
  });
  const content = completedHandoffSummaryExcerpt(conversationEventDisplayContent(event));
  const body = shouldRenderConversationMarkdown(event, content)
    ? renderConversationMarkdownBlock(content, "coordinator-voice")
    : content ? "<div class='coordinator-voice'>" + escapeHtml(content) + "</div>" : "";
  return body + changeCard + coordinatorCompletionArtifactLinksHtml(event);
}

function completedHandoffFileChanges(event) {
  const metadata = event && event.metadata && typeof event.metadata === "object" ? event.metadata : {};
  const metadataChanges = normalizedFileChanges(metadata.appliedFileChanges);
  if (metadataChanges.length) {
    return metadataChanges;
  }
  const appliedFiles = Array.isArray(metadata.appliedFiles)
    ? metadata.appliedFiles.map(function(path) {
      return { path: String(path || ""), status: "applied", additions: 0, deletions: 0, hasLineCounts: false };
    }).filter(function(file) { return file.path; })
    : [];
  if (appliedFiles.length) {
    return appliedFiles;
  }
  return completedHandoffFilesFromContent(normalizeMessageContent(conversationEventRawContent(event))).map(function(path) {
    return { path, status: "applied", additions: 0, deletions: 0, hasLineCounts: false };
  });
}

function completedHandoffFilesFromContent(content) {
  const lines = String(content || "").split("\\n");
  const files = [];
  let inFiles = false;
  lines.forEach(function(line) {
    const trimmed = line.trim();
    if (/^(updated files in the repo|changed files?|files changed|modified files?):?$/i.test(trimmed)) {
      inFiles = true;
      return;
    }
    if (inFiles && !trimmed) {
      inFiles = false;
      return;
    }
    if (!inFiles) {
      return;
    }
    const match = trimmed.match(/^[-*]\\s+(.+?)\\s*$/);
    if (match && looksLikeProjectFilePath(match[1])) {
      files.push(stripPathCodeTicks(match[1]));
    }
  });
  return Array.from(new Set(files));
}

function completedHandoffSummaryExcerpt(content) {
  return finalWorkSummaryExcerpt(content)
    .split("\\n")
    .filter(function(line) {
      return !/^(updated files in the repo|debug artifacts|agent artifacts|artifacts|changed files?|files changed|modified files?|checks?|tests?|verification):?$/i.test(line.trim());
    })
    .join("\\n")
    .replace(/\\n{3,}/g, "\\n\\n")
    .trim();
}

function looksLikeProjectFilePath(value) {
  const text = stripPathCodeTicks(value);
  return /^[\\w./@-]+\\.[A-Za-z0-9]+$/.test(text) || /^[\\w./@-]+\\/[\\w./@-]+$/.test(text);
}

function stripPathCodeTicks(value) {
  const tick = String.fromCharCode(96);
  const text = String(value || "").trim();
  return text.startsWith(tick) && text.endsWith(tick) ? text.slice(1, -1) : text;
}

function coordinatorCompletionArtifactLinksHtml(event) {
  const metadata = event && event.metadata && typeof event.metadata === "object" ? event.metadata : {};
  const runId = event && event.runId ? event.runId : "";
  const links = [];
  ["finalSummaryArtifact", "appliedDiffArtifact"].forEach(function(key) {
    if (typeof metadata[key] === "string" && metadata[key]) {
      links.push({ path: metadata[key], label: metadata[key] });
    }
  });
  return runArtifactLinksHtml(runId, links);
}

function coordinatorPlansForConversationEvent(event) {
  const metadata = event && event.metadata && typeof event.metadata === "object" ? event.metadata : {};
  if (Array.isArray(metadata.coordinatorPlans) && metadata.coordinatorPlans.length) {
    return metadata.coordinatorPlans;
  }
  if (!event || event.source !== "coordinator") {
    return [];
  }
  const sourceEventId = previousUserConversationEventId(event.id || "");
  const plans = shellState.conversation && Array.isArray(shellState.conversation.plans)
    ? shellState.conversation.plans
    : [];
  return sourceEventId ? plans.filter(function(plan) {
    return plan && plan.sourceEventId === sourceEventId;
  }) : [];
}

function coordinatorDesignDocsForConversationEvent(event) {
  const metadata = event && event.metadata && typeof event.metadata === "object" ? event.metadata : {};
  if (Array.isArray(metadata.coordinatorDesignDocs) && metadata.coordinatorDesignDocs.length) {
    return metadata.coordinatorDesignDocs;
  }
  if (!event || event.source !== "coordinator") {
    return [];
  }
  const sourceEventId = previousUserConversationEventId(event.id || "");
  const docs = shellState.conversation && Array.isArray(shellState.conversation.designDocs)
    ? shellState.conversation.designDocs
    : [];
  return sourceEventId ? docs.filter(function(doc) {
    return doc && doc.sourceEventId === sourceEventId;
  }) : [];
}

function previousUserConversationEventId(eventId) {
  const events = shellState.conversation && Array.isArray(shellState.conversation.events)
    ? shellState.conversation.events
    : [];
  const index = events.findIndex(function(candidate) {
    return candidate && candidate.id === eventId;
  });
  if (index <= 0) {
    return "";
  }
  for (let i = index - 1; i >= 0; i -= 1) {
    const candidate = events[i];
    if (candidate && candidate.source === "user") {
      return candidate.id || "";
    }
  }
  return "";
}

function coordinatorDraftArtifactsHtml(plans, designDocs) {
  const artifacts = [];
  (Array.isArray(designDocs) ? designDocs : []).forEach(function(doc) {
    conversationDraftArtifactItems(doc, "draft").forEach(function(item) {
      artifacts.push(item);
    });
  });
  (Array.isArray(plans) ? plans : []).forEach(function(plan) {
    conversationDraftArtifactItems(plan, "draft").forEach(function(item) {
      artifacts.push(item);
    });
  });
  const seen = new Set();
  const unique = artifacts.filter(function(item) {
    if (!item.path || seen.has(item.path)) {
      return false;
    }
    seen.add(item.path);
    return true;
  });
  if (!unique.length) {
    return "";
  }
  return "<div class='approval-handoff-clean conversation-draft-summary'>" +
    "<strong>Session drafts - not in repo:</strong>" +
    "<div class='run-file-changes approval-handoff-files'>" +
      unique.map(function(item) {
        return "<button class='run-file-change-row conversation-draft-file-row' type='button' data-conversation-artifact-path='" + escapeAttr(item.path) + "'>" +
          "<span>" + escapeHtml(item.label) + "</span><small>not in repo</small>" +
        "</button>";
      }).join("") +
    "</div>" +
  "</div>";
}

function conversationDraftArtifactItems(record, status) {
  const paths = record && record.references && Array.isArray(record.references.conversationArtifactPaths)
    ? record.references.conversationArtifactPaths
    : [];
  return paths.filter(function(path) {
    return typeof path === "string" && path && !path.endsWith(".json");
  }).map(function(path) {
    return {
      path,
      label: path.split("/").pop() || path,
      status: status || record && record.status || "draft"
    };
  });
}

function coordinatorExecutionGraphsHtml(graphs) {
  if (!Array.isArray(graphs) || graphs.length === 0) {
    return "";
  }
  return "<div class='coordinator-execution-graphs'>" + graphs.map(function(graph) {
    const title = userFacingCoordinatorText(graph && graph.title ? graph.title : "Execution graph");
    const status = graph && graph.status ? graph.status : "ready";
    const nodes = Array.isArray(graph && graph.nodes) ? graph.nodes : [];
    return "<details class='coordinator-turn-card coordinator-execution-graph-card' open>" +
      "<summary><span>" + escapeHtml(title) + "</span><span class='coordinator-turn-summary'><span class='coordinator-turn-chip ok'>" + escapeHtml(status) + "</span><span>" + String(nodes.length) + " node" + (nodes.length === 1 ? "" : "s") + "</span></span></summary>" +
      "<div class='coordinator-turn-body'><div class='coordinator-turn-section'><h4>Checklist</h4>" +
        nodes.map(function(node) {
          const nodeStatus = node && node.status ? node.status : "pending";
          const nodeType = node && node.nodeType ? node.nodeType : "direct-coding";
          return "<div class='coordinator-turn-row'><span>" + escapeHtml(userFacingCoordinatorText((node.id || "") + " · " + (node.title || "Node"))) + "</span><small>" + escapeHtml(userFacingCoordinatorText(nodeStatus + " · " + nodeType + " · " + (node.objective || ""))) + "</small></div>";
        }).join("") +
      "</div></div></details>";
  }).join("") + "</div>";
}

function shouldRenderConversationMarkdown(event, content) {
  if (!event || event.source !== "coordinator") {
    return false;
  }
  const text = String(content || "").trim();
  if (!text) {
    return false;
  }
  const metadata = event.metadata && typeof event.metadata === "object" ? event.metadata : {};
  if (metadata.contentFormat === "markdown" || metadata.renderAs === "markdown") {
    return true;
  }
  const tick = String.fromCharCode(96);
  return text.indexOf("# ") === 0 ||
    text.indexOf("## ") === 0 ||
    text.indexOf("### ") === 0 ||
    text.indexOf("\\n# ") !== -1 ||
    text.indexOf("\\n## ") !== -1 ||
    text.indexOf("\\n### ") !== -1 ||
    text.indexOf("\\n- ") !== -1 ||
    text.indexOf("\\n* ") !== -1 ||
    text.indexOf("\\n> ") !== -1 ||
    text.indexOf(tick + tick + tick) !== -1 ||
    text.indexOf("**") !== -1 ||
    text.indexOf(tick) !== -1 ||
    (text.indexOf("[") !== -1 && text.indexOf("](") !== -1);
}

function coordinatorPlanningInterviewHtml(event) {
  if (isActivePlanningInterviewEvent(event)) {
    return "<section class='planning-interview-card planning-interview-card-compact'>" +
      "<header><span><i class='fa-solid fa-list-check' aria-hidden='true'></i> Planning interview</span><strong>Question ready below</strong><p>Answer in the composer so I can decide the next question from your response.</p></header>" +
    "</section>";
  }
  const metadata = event && event.metadata && typeof event.metadata === "object" ? event.metadata : {};
  const interview = metadata.planningInterview && typeof metadata.planningInterview === "object" ? metadata.planningInterview : null;
  const questions = interview && Array.isArray(interview.questions) ? interview.questions : [];
  if (!interview || questions.length === 0) {
    return "";
  }
  return "<section class='planning-interview-card'>" +
    "<header><span><i class='fa-solid fa-list-check' aria-hidden='true'></i> Planning interview</span><strong>" + escapeHtml(interview.title || "Planning interview") + "</strong><p>" + escapeHtml(interview.intro || "Choose a direction before I queue coding work.") + "</p></header>" +
    questions.slice(0, 1).map(function(question, index) {
      return coordinatorPlanningInterviewQuestionHtml(question, index);
    }).join("") +
  "</section>";
}

function coordinatorPlanningInterviewQuestionHtml(question, index) {
  const options = Array.isArray(question.options) ? question.options : [];
  const header = question.header || ("Question " + (index + 1));
  const prompt = question.question || "Which direction should I use?";
  return "<article class='planning-interview-question'>" +
    "<div><b>" + escapeHtml(header) + "</b><p>" + escapeHtml(prompt) + "</p></div>" +
    "<div class='planning-interview-options'>" +
      options.slice(0, 4).map(function(option) {
        const label = String(option && option.label || "");
        const description = String(option && option.description || label);
        const response = "Planning answer - " + header + ": " + label + (description && description !== label ? " (" + description + ")" : "");
        return "<button type='button' data-planning-interview-choice='" + escapeAttr(response) + "'>" +
          "<span><b>" + escapeHtml(label) + "</b>" + (option && option.recommended ? "<em>Recommended</em>" : "") + "</span>" +
          "<small>" + escapeHtml(description) + "</small>" +
        "</button>";
      }).join("") +
      (question.allowWriteIn !== false ? "<button class='planning-interview-write-in' type='button' data-planning-interview-write-in='" + escapeAttr("Planning answer - " + header + ": ") + "'><span><b>Write in answer</b></span><small>Type a custom direction for this question.</small></button>" : "") +
    "</div>" +
  "</article>";
}

function activePlanningInterviewEvent() {
  if (shellState.sending) {
    return null;
  }
  const events = shellState.conversation && Array.isArray(shellState.conversation.events)
    ? shellState.conversation.events.filter(isRenderableConversationEvent)
    : [];
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (event.source === "user" || event.source === "audio") {
      return null;
    }
    const metadata = event && event.metadata && typeof event.metadata === "object" ? event.metadata : {};
    const interview = metadata.planningInterview && typeof metadata.planningInterview === "object" ? metadata.planningInterview : null;
    if (event.source === "coordinator" && interview && Array.isArray(interview.questions) && interview.questions.length > 0) {
      return event;
    }
  }
  return null;
}

function isActivePlanningInterviewEvent(event) {
  const active = activePlanningInterviewEvent();
  return Boolean(active && event && active.id && event.id === active.id);
}

function renderPlanningInterviewComposer() {
  const form = document.getElementById("chat-form");
  const target = document.getElementById("planning-interview-composer");
  if (!form || !target) {
    return;
  }
  const event = activePlanningInterviewEvent();
  if (!event) {
    form.classList.remove("planning-mode");
    target.hidden = true;
    target.innerHTML = "";
    shellState.chat.planningWriteIn = null;
    return;
  }
  const metadata = event.metadata && typeof event.metadata === "object" ? event.metadata : {};
  const interview = metadata.planningInterview && typeof metadata.planningInterview === "object" ? metadata.planningInterview : {};
  const question = Array.isArray(interview.questions) ? interview.questions[0] : null;
  if (!question) {
    form.classList.remove("planning-mode");
    target.hidden = true;
    target.innerHTML = "";
    shellState.chat.planningWriteIn = null;
    return;
  }
  form.classList.add("planning-mode");
  target.hidden = false;
  const writeIn = activePlanningWriteInState(event, question);
  if (writeIn) {
    target.innerHTML = planningInterviewWriteInHtml(writeIn.header, writeIn.draft);
    return;
  }
  target.innerHTML = planningInterviewComposerHtml(event, interview, question);
}

function activePlanningWriteInState(event, question) {
  const writeIn = shellState.chat && shellState.chat.planningWriteIn ? shellState.chat.planningWriteIn : null;
  const header = question && question.header ? String(question.header) : "Planning choice";
  if (!writeIn || writeIn.conversationId !== shellState.conversationId || writeIn.eventId !== event.id || writeIn.header !== header) {
    if (writeIn && writeIn.conversationId === shellState.conversationId) {
      shellState.chat.planningWriteIn = null;
    }
    return null;
  }
  return writeIn;
}

function planningInterviewComposerHtml(event, interview, question) {
  const options = Array.isArray(question.options) ? question.options : [];
  const header = question.header || "Planning choice";
  const prompt = question.question || "Which direction should I use?";
  return "<header><span>Planning interview</span><strong>" + escapeHtml(header) + "</strong><p>" + escapeHtml(prompt) + "</p></header>" +
    "<div class='planning-interview-answer-grid'>" +
      options.slice(0, 4).map(function(option) {
        const label = String(option && option.label || "");
        const description = String(option && option.description || label);
        const response = planningInterviewResponseText(header, label, description);
        return "<button type='button' data-planning-composer-choice='" + escapeAttr(response) + "'>" +
          "<span><b>" + escapeHtml(label) + "</b>" + (option && option.recommended ? "<em>Recommended</em>" : "") + "</span>" +
          "<small>" + escapeHtml(description) + "</small>" +
        "</button>";
      }).join("") +
      (question.allowWriteIn !== false ? "<button type='button' data-planning-composer-write-in='" + escapeAttr(header) + "'><span><b>Write in answer</b></span><small>Type a custom response for this question.</small></button>" : "") +
    "</div>" +
    "<small>" + escapeHtml(interview.intro || "Your answer will shape the next planning question.") + "</small>";
}

function planningInterviewResponseText(header, label, description) {
  return "Planning answer - " + header + ": " + label + (description && description !== label ? " (" + description + ")" : "");
}

function messageHtml(event) {
  if (shouldSuppressCompletedRecoveryExplanation(event)) {
    return "";
  }
  if (shouldSuppressTerminalHandoffContinuationStart(event)) {
    return "";
  }
  if (shouldSuppressRepresentedTerminalHandoff(event)) {
    return "";
  }
  const isStartedByUser = isConversationStartEvent(event);
  const isUserAuthoredMessage = event.source === "user" || event.source === "audio" || isStartedByUser;
  const sourceClass = isUserAuthoredMessage ? "user" : event.source === "system" ? "agent system" : "agent";
  const canEditUserMessage = isUserAuthoredMessage && (event.type === "message" || event.type === "guidance") && event.id;
  const isEditing = canEditUserMessage && shellState.chat.editingEventId === event.id;
  const resolvedRunId = event.runId && event.type === "run-link" ? conversationDisplayRunId(event.runId) : event.runId || "";
  const displayRunId = runIsKnownMissing(resolvedRunId) ? "" : resolvedRunId;
  const feedback = displayRunId ? findRunFeedback(displayRunId) : null;
  const hasFinalSummary = displayRunId && event.type === "run-link" && runHasFullSummary(displayRunId);
  const workstream = displayRunId && event.type === "run-link" && !hasFinalSummary ? agentWorkstreamHtml(displayRunId) : "";
  const bodyHtml = isEditing
    ? editableUserMessageHtml(event)
    : feedback && event.type === "run-link"
    ? coordinatorRunLinkBodyHtml(event, displayRunId, feedback, { omitChangeCard: Boolean(workstream) || isActiveRunFeedbackStatus(feedback.status) })
    : renderConversationBodyHtml(event);
  const pendingAttachments = pendingUserAttachmentHtml(event);
  const userActions = canEditUserMessage && !isEditing ? userMessageActionsHtml(event) : "";
  const bodyHasChangeCard = htmlIncludesRunFileChangesCard(bodyHtml);
  const activeChangeCard = displayRunId && event.type === "run-link" && !hasFinalSummary && workstream && !bodyHasChangeCard
    ? runFileChangesCardHtml(aggregateRunFileChanges(displayRunId, event), displayRunId)
    : "";
  const separator = displayRunId && event.type === "run-link" && !hasFinalSummary ? runSeparatorHtml(displayRunId) : "";
  const coordinatorTurn = shouldSuppressCoordinatorTurnCard(event) ? "" : coordinatorTurnHtml(event);
  const runAction = displayRunId
    ? "<button class='panel-icon inspector-button' type='button' data-open-inspector-run-id='" + escapeAttr(displayRunId) + "' aria-label='Open run panel' title='Open run panel'>⧉</button>"
    : "";
  return separator + "<article class='message " + sourceClass + (event.type === "guidance" ? " steered" : "") + "'" +
    (displayRunId ? " data-message-run-id='" + escapeAttr(displayRunId) + "'" : "") +
    (event.id ? " data-message-event-id='" + escapeAttr(event.id) + "'" : "") +
    ">" +
    "<div class='message-body'" + (displayRunId && event.id ? " data-run-message-body-id='" + escapeAttr(event.id) + "'" : "") + ">" + bodyHtml + coordinatorTurn + "</div>" +
    pendingAttachments +
    userActions +
    workstream +
    activeChangeCard +
    (runAction ? "<div class='message-actions'><div class='inspector-action-row'>" + runAction + "</div></div>" : "") +
  "</article>";
}

function htmlIncludesRunFileChangesCard(html) {
  return /class=['"][^'"]*(?:compact-work-summary|run-file-changes|run-file-changes-card)/.test(String(html || ""));
}

function isActiveRunFeedbackStatus(status) {
  return status === "queued" || status === "running" || status === "needs-approval";
}

function shouldSuppressCompletedRecoveryExplanation(event) {
  if (!event || event.source !== "coordinator" || event.type === "run-link") {
    return false;
  }
  const metadata = event.metadata && typeof event.metadata === "object" ? event.metadata : {};
  if (metadata.action !== "model-backed-coordinator") {
    return false;
  }
  const content = conversationEventRawContent(event);
  const recoveredRunId = recoveredRunIdFromText(content);
  if (!recoveredRunId) {
    return false;
  }
  const items = shellState.conversation && Array.isArray(shellState.conversation.events)
    ? shellState.conversation.events
    : [];
  return items.some(function(candidate) {
    const candidateMetadata = candidate && candidate.metadata && typeof candidate.metadata === "object" ? candidate.metadata : {};
    return candidate &&
      candidate.source === "coordinator" &&
      candidate.runId === recoveredRunId &&
      candidateMetadata.action === "coordinator-handoff" &&
      (candidateMetadata.handoffKind === "completed" || candidateMetadata.approvalState === "applied" || candidateMetadata.approvalState === "approved");
  });
}

function recoveredRunIdFromText(value) {
  const match = String(value || "").match(/\\breplacement run\\s+([a-z][a-z0-9_-]*)/i);
  return match ? match[1] : "";
}

function shouldSuppressTerminalHandoffContinuationStart(event) {
  if (!event || !event.runId || event.source !== "coordinator" || event.type !== "status") {
    return false;
  }
  const metadata = event.metadata && typeof event.metadata === "object" ? event.metadata : {};
  if (metadata.action !== "coordinator-handoff-continuation-start") {
    return false;
  }
  return !conversationRunIsActive(conversationDisplayRunId(event.runId));
}

function shouldSuppressRepresentedTerminalHandoff(event) {
  if (!event || !event.runId) {
    return false;
  }
  const metadata = event.metadata && typeof event.metadata === "object" ? event.metadata : {};
  const isApprovalAppliedHandoff = metadata.approvalState === "applied" || metadata.approvalState === "approved";
  if (event.source !== "coordinator" && !isApprovalAppliedHandoff) {
    return false;
  }
  if (metadata.action !== "coordinator-handoff" && !isApprovalAppliedHandoff) {
    return false;
  }
  const runId = conversationDisplayRunId(event.runId);
  if (!runId) {
    return false;
  }
  const events = shellState.conversation && Array.isArray(shellState.conversation.events)
    ? shellState.conversation.events
    : [];
  const hasRunLink = events.some(function(candidate) {
    return candidate &&
      candidate.type === "run-link" &&
      conversationDisplayRunId(candidate.runId) === runId;
  });
  if (!hasRunLink) {
    return false;
  }
  if (metadata.handoffKind === "approval-required") {
    if (runHasPendingApprovalCard(runId)) {
      return true;
    }
    const resolvedHandoff = latestCompletedHandoffEventForRun(runId);
    return Boolean(resolvedHandoff) && (
      runHasFullSummary(runId) ||
      runHasVisibleAgentWork(runId) ||
      aggregateRunFileChanges(runId, resolvedHandoff).length > 0
    );
  }
  const isTerminalHandoff = metadata.handoffKind === "completed" || isApprovalAppliedHandoff;
  if (!isTerminalHandoff) {
    return false;
  }
  return runHasFullSummary(runId) ||
    runHasVisibleAgentWork(runId) ||
    aggregateRunFileChanges(runId, event).length > 0;
}

function runHasPendingApprovalCard(runId) {
  const workspace = shellState.workspaceByRunId && shellState.workspaceByRunId[runId] ? shellState.workspaceByRunId[runId] : null;
  const approvals = workspace && Array.isArray(workspace.approvals) ? workspace.approvals : [];
  return approvals.some(function(approval) {
    return approval && approval.status === "pending";
  });
}

function pendingUserAttachmentHtml(event) {
  const metadata = event && event.metadata && typeof event.metadata === "object" ? event.metadata : {};
  const attachments = Array.isArray(metadata.pendingAttachments) ? metadata.pendingAttachments : [];
  if (attachments.length === 0) {
    return "";
  }
  return "<div class='message-attachments'>" + attachments.map(function(file) {
    return "<span>" + escapeHtml(file.name || "Attachment") + (Number.isFinite(file.size) ? " · " + escapeHtml(formatBytes(file.size)) : "") + "</span>";
  }).join("") + "</div>";
}

function userMessageActionsHtml(event) {
  const content = conversationEventDisplayContent(event);
  const timestamp = messageTimeLabel(event.createdAt || "");
  return "<div class='user-message-actions'>" +
    (timestamp ? "<span>" + escapeHtml(timestamp) + "</span>" : "") +
    "<button type='button' data-user-message-copy='" + escapeAttr(event.id || "") + "' aria-label='Copy message' title='Copy'><i class='fa-regular fa-copy' aria-hidden='true'></i></button>" +
    "<button type='button' data-user-message-edit='" + escapeAttr(event.id || "") + "' aria-label='Edit and resend message' title='Edit'><i class='fa-regular fa-pen-to-square' aria-hidden='true'></i></button>" +
    "<textarea hidden data-user-message-content='" + escapeAttr(event.id || "") + "'>" + escapeHtml(content) + "</textarea>" +
  "</div>";
}

function editableUserMessageHtml(event) {
  const draft = shellState.chat.editingEventId === event.id
    ? shellState.chat.editingDraft
    : conversationEventDisplayContent(event);
  return "<form class='user-message-edit-form' data-user-message-edit-form='" + escapeAttr(event.id || "") + "'>" +
    "<textarea name='message' rows='3'>" + escapeHtml(draft) + "</textarea>" +
    "<div class='user-message-edit-actions'>" +
      "<button type='button' data-user-message-edit-cancel='" + escapeAttr(event.id || "") + "'>Cancel</button>" +
      "<button type='submit'>Send</button>" +
    "</div>" +
  "</form>";
}

function messageTimeLabel(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return "";
  }
  return date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit"
  });
}

function coordinatorRunLinkBodyHtml(event, runId, feedback, options) {
  const voice = conversationEventDisplayContent(event);
  const feedbackHtml = runFeedbackBodyHtml(runId, feedback, event, options);
  const timelineHtml = runHasFullSummary(runId) ? runRuntimeTimelineHtml(runId, userTurnBoundaryForConversationEvent(event)) : "";
  if (runHasFullSummary(runId)) {
    return timelineHtml + feedbackHtml;
  }
  if (!voice) {
    return feedbackHtml;
  }
  const voiceHtml = shouldRenderConversationMarkdown(event, voice)
    ? renderConversationMarkdownBlock(voice, "coordinator-voice")
    : "<div class='coordinator-voice'>" + escapeHtml(voice) + "</div>";
  return voiceHtml +
    "<div class='run-feedback-note'>" + feedbackHtml + "</div>";
}

function coordinatorTurnHtml(event) {
  if (!event || event.source !== "coordinator") {
    return "";
  }
  const metadata = event.metadata || {};
  const transcriptId = metadata.coordinatorTurnTranscriptId || "";
  if (!transcriptId) {
    return "";
  }
  const detailId = "coordinator-turn:" + transcriptId;
  const turn = findCoordinatorTurn(transcriptId);
  if (!turn) {
    return "<details class='coordinator-turn-card'" + conversationDetailOpenAttr(detailId, false) + " data-conversation-detail-id='" + escapeAttr(detailId) + "'><summary>Turn · loading</summary></details>";
  }
  const actionPlan = turn.actionPlan || {};
  const actions = Array.isArray(actionPlan.actions) ? actionPlan.actions : [];
  const delegateActions = actions.filter(function(action) {
    return action && action.type === "delegate-task";
  });
  const toolCalls = Array.isArray(turn.toolCalls) ? turn.toolCalls : [];
  const toolResults = Array.isArray(turn.toolResults) ? turn.toolResults : [];
  const validationErrors = Array.isArray(turn.validationErrors) ? turn.validationErrors : [];
  const gitOperations = Array.isArray(turn.gitOperations) ? turn.gitOperations : [];
  const statusClassName = turn.status === "completed" ? "ok" : turn.status === "blocked" || turn.status === "failed" ? "warn" : "";
  const summaryBits = [
    "<span class='coordinator-turn-chip " + statusClassName + "'>" + escapeHtml(turn.status || "unknown") + "</span>",
    "<span>" + String(toolCalls.length) + " tool" + (toolCalls.length === 1 ? "" : "s") + "</span>",
    "<span>" + String(actions.length) + " action" + (actions.length === 1 ? "" : "s") + "</span>" +
      (gitOperations.length > 0 ? "<span>" + String(gitOperations.length) + " git</span>" : "")
  ].join("");
  const toolRows = toolResults.length > 0
    ? "<div class='coordinator-turn-section'><h4>Tools</h4>" + toolResults.map(function(result) {
      const label = coordinatorTurnToolResultLabel(result);
      return "<div class='coordinator-turn-row'><span>" + escapeHtml(result.name || "tool") + "</span><small>" + escapeHtml(label.status || "") + " · " + escapeHtml(label.summary || "") + "</small></div>";
    }).join("") + "</div>"
    : toolCalls.length > 0
      ? "<div class='coordinator-turn-section'><h4>Tools</h4>" + toolCalls.map(function(call) {
        return "<div class='coordinator-turn-row'><span>" + escapeHtml(call.name || "tool") + "</span><small>" + escapeHtml(userFacingCoordinatorText(call.reason || "")) + "</small></div>";
      }).join("") + "</div>"
      : "";
  const actionRows = actions.length > 0
    ? "<div class='coordinator-turn-section'><h4>Plan</h4><p>" + escapeHtml(userFacingCoordinatorText(actionPlan.summary || "No summary.")) + "</p>" + actions.map(function(action) {
      return "<div class='coordinator-turn-row'><span>" + escapeHtml(action.type || "action") + "</span><small>" + escapeHtml(userFacingCoordinatorText(action.summary || action.rationale || "")) + "</small></div>";
    }).join("") + "</div>"
    : "";
  const delegateRows = delegateActions.length > 0
    ? "<div class='coordinator-turn-section'><h4>Delegated tasks</h4>" + delegateActions.map(function(action) {
      const dependencies = Array.isArray(action.dependencyActionIds) && action.dependencyActionIds.length > 0
        ? " after " + action.dependencyActionIds.join(", ")
        : "";
      return "<div class='coordinator-turn-row'><span>" + escapeHtml(action.role || "specialist") + "</span><small>" + escapeHtml(userFacingCoordinatorText((action.objective || "") + dependencies)) + "</small></div>";
    }).join("") + "</div>"
    : "";
  const gitRows = gitOperations.length > 0
    ? "<div class='coordinator-turn-section'><h4>Git operations</h4>" + gitOperations.map(coordinatorGitOperationRowHtml).join("") + "</div>"
    : "";
  const errorRows = validationErrors.length > 0
    ? "<div class='coordinator-turn-section warn'><h4>Validation</h4>" + validationErrors.map(function(error) {
      return "<div class='coordinator-turn-row'><span>blocked</span><small>" + escapeHtml(userFacingCoordinatorText(error)) + "</small></div>";
    }).join("") + "</div>"
    : "";
  const referenceRows = coordinatorTurnReferenceHtml(turn, event);
  return "<details class='coordinator-turn-card'" + conversationDetailOpenAttr(detailId, false) + " data-conversation-detail-id='" + escapeAttr(detailId) + "'><summary><span>Turn</span><span class='coordinator-turn-summary'>" + summaryBits + "</span></summary>" +
    "<div class='coordinator-turn-body'>" +
      referenceRows +
      toolRows +
      actionRows +
      delegateRows +
      gitRows +
      errorRows +
    "</div></details>";
}

function shouldSuppressCoordinatorTurnCard(event) {
  if (!event || event.source !== "coordinator") {
    return false;
  }
  if (event.runId && event.type === "run-link" && runHasVisibleAgentWork(conversationDisplayRunId(event.runId))) {
    return true;
  }
  const metadata = event.metadata || {};
  const transcriptId = metadata.coordinatorTurnTranscriptId || "";
  const turn = transcriptId ? findCoordinatorTurn(transcriptId) : null;
  return Boolean(turn && turn.status === "completed" && conversationEventRawContent(event));
}

function shouldCollapseCoordinatorContextNoise(messages) {
  const items = Array.isArray(messages) ? messages : [];
  let lastUserIndex = -1;
  items.forEach(function(message, index) {
    if (message && (message.source === "user" || message.source === "audio")) {
      lastUserIndex = index;
    }
  });
  const coordinatorAfterUser = items.slice(lastUserIndex + 1).filter(function(message) {
    return message && message.source === "coordinator";
  });
  if (coordinatorAfterUser.length === 0) {
    return false;
  }
  return coordinatorAfterUser.some(function(message) {
    if (message.runId && message.type === "run-link" && runHasVisibleAgentWork(conversationDisplayRunId(message.runId))) {
      return true;
    }
    const metadata = message.metadata || {};
    const transcriptId = metadata.coordinatorTurnTranscriptId || "";
    const turn = transcriptId ? findCoordinatorTurn(transcriptId) : null;
    return Boolean(turn && turn.status === "completed" && conversationEventRawContent(message));
  });
}

function runHasVisibleAgentWork(runId) {
  return runHasFullSummary(runId) || runHasAgentWorkStarted(runId);
}

function runHasAgentWorkStarted(runId) {
  const displayRunId = conversationDisplayRunId(runId || "");
  if (!displayRunId) {
    return false;
  }
  const workspace = shellState.workspaceByRunId && shellState.workspaceByRunId[displayRunId] ? shellState.workspaceByRunId[displayRunId] : null;
  const workItems = agentWorkstreamItems(workspace);
  if (workItems.length > 0) {
    return true;
  }
  const run = workspace && workspace.run ? workspace.run : linkedRunById(displayRunId);
  const status = run && run.status ? String(run.status) : "";
  return Boolean(status && status !== "queued" && status !== "created" && !isTerminalRunStatus(status));
}

function runHasFullSummary(runId) {
  const displayRunId = conversationDisplayRunId(runId || "");
  const primaryResult = shellState.primaryResultByRunId && shellState.primaryResultByRunId[displayRunId]
    ? shellState.primaryResultByRunId[displayRunId]
    : null;
  if (!primaryResult || !primaryResult.content) {
    return false;
  }
  const workspace = shellState.workspaceByRunId && shellState.workspaceByRunId[displayRunId] ? shellState.workspaceByRunId[displayRunId] : null;
  const run = workspace && workspace.run ? workspace.run : linkedRunById(displayRunId);
  const status = run && run.status ? String(run.status) : "";
  return status ? isTerminalRunStatus(status) : true;
}

function coordinatorGitOperationRowHtml(operation) {
  const actionType = operation && operation.actionType ? operation.actionType : "git";
  const status = operation && operation.status ? operation.status : "unknown";
  const statusClass = status === "completed" ? "ok" : status === "failed" ? "warn" : "";
  const afterStatus = operation && operation.afterStatus ? operation.afterStatus : null;
  const cleanLabel = afterStatus ? (afterStatus.clean ? "clean" : String((afterStatus.changedFiles || []).length) + " remaining change(s)") : "";
  const primary = actionType === "git-commit"
    ? [operation.commit || "", operation.branch || "", Array.isArray(operation.committedFiles) ? String(operation.committedFiles.length) + " file(s)" : ""].filter(Boolean).join(" · ")
    : actionType === "git-init"
      ? [operation.repoPath || "", operation.branch || operation.initialBranch || ""].filter(Boolean).join(" · ")
      : actionType === "git-remote-add"
        ? [operation.remote || "", operation.remoteUrl || "", operation.branch || ""].filter(Boolean).join(" · ")
    : actionType === "git-pr-create"
      ? [operation.prUrl || "", operation.head || operation.branch || "", operation.base ? "base " + operation.base : ""].filter(Boolean).join(" · ")
      : actionType === "git-branch"
        ? [operation.branch || "", operation.previousBranch ? "from " + operation.previousBranch : "", operation.mode || ""].filter(Boolean).join(" · ")
        : actionType === "git-plan"
          ? [operation.planHash ? "hash " + operation.planHash.slice(0, 12) : "", Array.isArray(operation.plannedActions) ? String(operation.plannedActions.length) + " action(s)" : "", Array.isArray(operation.wouldCommitFiles) ? String(operation.wouldCommitFiles.length) + " file(s)" : ""].filter(Boolean).join(" · ")
          : [operation.pushedRef || "", operation.remote || "", operation.branch || ""].filter(Boolean).join(" · ");
  const details = [
    primary,
    cleanLabel,
    operation.planSummary ? "plan: " + operation.planSummary : "",
    operation.message ? "message: " + operation.message : "",
    operation.title ? "title: " + operation.title : "",
    operation.error ? "error: " + operation.error : ""
  ].filter(Boolean).join(" · ");
  const visibleFiles = Array.isArray(operation.committedFiles) && operation.committedFiles.length > 0
    ? operation.committedFiles
    : Array.isArray(operation.wouldCommitFiles) && operation.wouldCommitFiles.length > 0
      ? operation.wouldCommitFiles
      : [];
  const files = visibleFiles.length > 0
    ? "<div class='coordinator-turn-git-files'>" + visibleFiles.slice(0, 8).map(function(pathname) {
      return "<span>" + escapeHtml(pathname) + "</span>";
    }).join("") + (visibleFiles.length > 8 ? "<span>+" + String(visibleFiles.length - 8) + " more</span>" : "") + "</div>"
    : "";
  const outputDetailId = "coordinator-git-output:" + (operation.id || operation.actionType || operation.status || "") + ":" + String(operation.startedAt || operation.completedAt || operation.target || "");
  const output = operation.output || operation.error
    ? "<details class='coordinator-turn-git-output'" + conversationDetailOpenAttr(outputDetailId, false) + " data-conversation-detail-id='" + escapeAttr(outputDetailId) + "'><summary>Output</summary><pre>" + escapeHtml(operation.output || operation.error || "") + "</pre></details>"
    : "";
  return "<div class='coordinator-turn-row'><span>" + escapeHtml(actionType) + " <b class='coordinator-turn-chip " + statusClass + "'>" + escapeHtml(status) + "</b></span><small>" + escapeHtml(details || "No details recorded.") + files + output + "</small></div>";
}

function coordinatorTurnReferenceHtml(turn, event) {
  const references = collectCoordinatorTurnReferences(turn, event);
  const buttons = [];
  references.runIds.forEach(function(runId) {
    buttons.push("<button class='coordinator-turn-ref' type='button' data-open-inspector-run-id='" + escapeAttr(runId) + "'>Run " + escapeHtml(runId) + "</button>");
  });
  references.taskSessionIds.forEach(function(taskSessionId) {
    buttons.push("<button class='coordinator-turn-ref' type='button' data-task-session-id='" + escapeAttr(taskSessionId) + "'>Session " + escapeHtml(taskSessionId) + "</button>");
  });
  const artifactRunId = references.runIds[0] || (event && event.runId) || "";
  if (artifactRunId) {
    references.artifactPaths.forEach(function(pathname) {
      buttons.push("<button class='coordinator-turn-ref' type='button' data-artifact-run-id='" + escapeAttr(artifactRunId) + "' data-artifact-path='" + escapeAttr(pathname) + "'>Artifact " + escapeHtml(pathname) + "</button>");
    });
  }
  if (buttons.length === 0) {
    return "";
  }
  return "<div class='coordinator-turn-section'><h4>References</h4><div class='coordinator-turn-ref-list'>" + buttons.join("") + "</div></div>";
}

function collectCoordinatorTurnReferences(turn, event) {
  const references = {
    runIds: new Set(),
    taskSessionIds: new Set(),
    artifactPaths: new Set()
  };
  const addReferenceSet = function(partial) {
    if (!partial) {
      return;
    }
    addReferenceValues(references.runIds, partial.runIds);
    addReferenceValues(references.taskSessionIds, partial.taskSessionIds);
    addReferenceValues(references.artifactPaths, partial.artifactPaths);
  };
  const actionPlan = turn && turn.actionPlan ? turn.actionPlan : {};
  const actions = Array.isArray(actionPlan.actions) ? actionPlan.actions : [];
  const toolCalls = turn && Array.isArray(turn.toolCalls) ? turn.toolCalls : [];
  const toolResults = turn && Array.isArray(turn.toolResults) ? turn.toolResults : [];
  addReferenceSet(actionPlan.references);
  toolCalls.forEach(function(call) {
    addReferenceSet(call && call.references);
  });
  toolResults.forEach(function(result) {
    addReferenceSet(result && result.references);
  });
  actions.forEach(function(action) {
    if (!action) {
      return;
    }
    addReferenceSet(action.references);
    addReferenceValues(references.runIds, [action.runId]);
    addReferenceValues(references.taskSessionIds, [action.taskSessionId]);
    addReferenceValues(references.taskSessionIds, action.dependencyTaskSessionIds);
  });
  if (event) {
    addReferenceValues(references.runIds, [event.runId]);
    addReferenceValues(references.taskSessionIds, [event.taskSessionId]);
  }
  return {
    runIds: Array.from(references.runIds),
    taskSessionIds: Array.from(references.taskSessionIds),
    artifactPaths: Array.from(references.artifactPaths)
  };
}

function addReferenceValues(target, values) {
  if (!Array.isArray(values)) {
    return;
  }
  values.forEach(function(value) {
    if (typeof value === "string" && value.trim()) {
      target.add(value);
    }
  });
}

function findCoordinatorTurn(transcriptId) {
  const turns = shellState.coordinatorTurnsByConversationId[shellState.conversationId || ""] || [];
  return turns.find(function(turn) {
    return turn && turn.id === transcriptId;
  });
}

function conversationEventDisplayContent(event) {
  const metadata = event && event.metadata ? event.metadata : {};
  const intent = metadata.coordinatorIntent && typeof metadata.coordinatorIntent === "object" ? metadata.coordinatorIntent : {};
  const coordinatorResponse = event && event.source === "coordinator"
    ? String(metadata.coordinatorResponse || intent.response || "").trim()
    : "";
  const content = normalizeMessageContent(coordinatorResponse || conversationEventRawContent(event));
  if (event && event.source === "coordinator") {
    return userFacingCoordinatorText(sanitizeFailedFinalSummary(removeGeneratedArtifactSectionsFromShellSummary(content)));
  }
  return event && event.source === "user" && event.type === "guidance" ? "Steered: " + content : content;
}

function runFeedbackBodyHtml(runId, feedback, event, options) {
  const opts = options || {};
  const fileChanges = aggregateRunFileChanges(runId, event);
  const changeCard = opts.omitChangeCard ? "" : runFileChangesCardHtml(fileChanges, runId, runFileChangesCardOptions(runId, feedback, fileChanges));
  const terminalCard = runTerminalSummaryCardHtml(runId, feedback, fileChanges);
  const artifactLinks = runFeedbackArtifactLinks(runId, feedback, event);
  const artifactCard = runArtifactLinksHtml(runId, artifactLinks);
  const approvalCard = runApprovalCardHtml(runId);
  const workspace = shellState.workspaceByRunId && shellState.workspaceByRunId[runId] ? shellState.workspaceByRunId[runId] : null;
  const runtimeStatus = typeof runtimeStatusFromFeedback === "function" ? runtimeStatusFromFeedback(feedback, workspace && workspace.run ? workspace.run : {}, runId) : null;
  if (feedback.status === "queued" || feedback.status === "running") {
    const statusText = [runtimeStatus && runtimeStatus.detail ? runtimeStatus.detail : feedback.summary, feedback.nextAction].filter(function(item) {
      return String(item || "").trim().length > 0;
    }).join("\\n\\n");
    return (statusText ? escapeHtml(statusText) : "") + artifactCard + approvalCard + changeCard;
  }
  const primaryResult = shellState.primaryResultByRunId[runId];
  const feedbackStatus = String(feedback && feedback.status || "");
  if (primaryResult && primaryResult.content && feedbackStatus !== "canceled" && (feedbackStatus !== "failed" || isFinalPrimaryResult(primaryResult))) {
    const summaryContent = changeCard
      ? finalWorkSummaryExcerpt(primaryResult.content)
      : isFinalPrimaryResult(primaryResult)
        ? removeGeneratedArtifactSectionsFromShellSummary(primaryResult.content)
        : primaryResult.content;
    let displaySummaryContent = runCompletedWithOnlyProposedChanges(runId, feedback, fileChanges)
      ? sanitizeUnappliedFinalSummary(summaryContent)
      : summaryContent;
    if (feedbackStatus === "failed") {
      displaySummaryContent = sanitizeFailedFinalSummary(displaySummaryContent);
    }
    return terminalCard +
      (displaySummaryContent ? "<div class='run-answer'>" + renderMarkdown(excerptMarkdown(displaySummaryContent, 1600)) + "</div>" : "") +
      changeCard +
      "<p class='run-answer-meta'>Source: " + escapeHtml(primaryResult.label || primaryResult.path || "result artifact") + "</p>" +
      artifactCard +
      approvalCard;
  }
  if (feedback.status === "failed") {
    const failedSummary = userFacingTerminalFailureReason(feedback.summary);
    const failedText = [terminalCard ? "" : failedSummary, feedback.nextAction].filter(function(item) {
      return String(item || "").trim().length > 0;
    }).join("\\n\\n");
    return terminalCard + escapeHtml(failedText) + changeCard + artifactCard + approvalCard;
  }
  if (feedback.status === "canceled") {
    return terminalCard + changeCard + artifactCard + approvalCard;
  }
  if (feedback.status === "needs-approval") {
    return escapeHtml(runtimeStatus && runtimeStatus.detail ? runtimeStatus.detail : "I need your approval before this can continue.") +
      changeCard +
      artifactCard +
      approvalCard;
  }
  return terminalCard + escapeHtml(feedback.summary + "\\n\\n" + feedback.nextAction) + changeCard + artifactCard + approvalCard;
}

function runTerminalSummaryCardHtml(runId, feedback, fileChanges) {
  const workspace = shellState.workspaceByRunId && shellState.workspaceByRunId[runId] ? shellState.workspaceByRunId[runId] : null;
  const run = workspace && workspace.run ? workspace.run : {};
  const summary = workspace && workspace.summary ? workspace.summary : {};
  const runtimeStatus = typeof runtimeStatusFromFeedback === "function" ? runtimeStatusFromFeedback(feedback, run, runId) : null;
  const runStatus = String(run.status || "");
  const feedbackStatus = String(feedback && feedback.status || "");
  const status = isTerminalRunStatus(runStatus) ? runStatus : feedbackStatus;
  if (status !== "failed" && status !== "canceled" && status !== "completed") {
    return "";
  }
  const changes = normalizedFileChanges(fileChanges);
  const taskSummary = latestTerminalTaskSessionSummary(workspace);
  const reason = terminalRunReason(status, summary, taskSummary, feedback);
  const evidence = workspace && workspace.runtimeEvidence ? workspace.runtimeEvidence : {};
  const worktree = evidence.worktree || {};
  const handoffFact = terminalHandoffFact(latestCompletedHandoffEventForRun(runId));
  const changedCount = changes.length || Number(worktree.changedFileCount || 0);
  const appliedChangeCount = changes.filter(function(change) { return change.status === "applied"; }).length;
  const proposedOnlyCount = changes.length > 0 && appliedChangeCount === 0 ? changes.length : 0;
  const title = runtimeStatus && runtimeStatus.label ? runtimeStatus.label : status === "canceled" ? "Run canceled" : status === "failed" ? "Run failed" : "Run completed";
  const tone = status === "completed" ? "ready" : "failed";
  const displayReason = status === "failed"
    ? userFacingTerminalFailureReason(runtimeStatus && runtimeStatus.detail ? runtimeStatus.detail : reason)
    : runtimeStatus && runtimeStatus.detail ? runtimeStatus.detail : reason;
  const displayTaskSummary = status === "failed" ? userFacingTerminalFailureReason(taskSummary) : taskSummary;
  const facts = [
    displayTaskSummary && displayTaskSummary !== displayReason ? displayTaskSummary : "",
    handoffFact,
    terminalTimingFacts(workspace),
    proposedOnlyCount > 0 && status === "completed"
      ? String(proposedOnlyCount) + " file" + (proposedOnlyCount === 1 ? "" : "s") + " proposed, not applied"
      : changedCount > 0 ? String(changedCount) + " file" + (changedCount === 1 ? "" : "s") + " changed" : "No file changes recorded",
    terminalCompletionWarningFact(evidence)
  ].filter(Boolean);
  return "<section class='run-terminal-summary " + escapeAttr(tone) + "' aria-label='Run outcome'>" +
    "<div class='run-terminal-summary-head'>" +
      "<span><i class='" + escapeAttr(status === "completed" ? "fa-regular fa-circle-check" : status === "canceled" ? "fa-regular fa-circle-stop" : "fa-solid fa-triangle-exclamation") + "' aria-hidden='true'></i></span>" +
      "<div><strong>" + escapeHtml(title) + "</strong><p>" + escapeHtml(displayReason) + "</p></div>" +
    "</div>" +
    (facts.length ? "<ul>" + facts.slice(0, 4).map(function(fact) { return "<li>" + escapeHtml(truncateMiddle(fact, 180)) + "</li>"; }).join("") + "</ul>" : "") +
  "</section>";
}

function terminalTimingFacts(workspace) {
  if (!workspace) {
    return "";
  }
  const facts = [];
  const runLabel = runTimingLabel(workspace.run || {});
  if (runLabel) {
    facts.push("Run time " + runLabel);
  }
  const taskDuration = agentWorkstreamTaskDurationMs(workspace);
  if (taskDuration > 0) {
    facts.push("Agent task time " + formatDuration(taskDuration));
  }
  const modelDuration = agentWorkstreamModelDurationMs(workspace);
  if (modelDuration > 0) {
    facts.push("Model time " + formatDuration(modelDuration));
  }
  return facts.join(" · ");
}

function terminalCompletionWarningFact(evidence) {
  const warning = Array.isArray(evidence && evidence.completionWarnings) && evidence.completionWarnings.length > 0
    ? String(evidence.completionWarnings[0] || "")
    : "";
  if (!warning || /Structured (?:JSON )?output .*failed validation|invalid_type|Expected string, received array/i.test(warning)) {
    return "";
  }
  return warning;
}

function agentWorkstreamTaskDurationMs(workspace) {
  return agentWorkstreamItems(workspace).reduce(function(total, item) {
    const session = item && item.session ? item.session : {};
    const startedAt = sessionStartedAt(session, item);
    if (!startedAt) {
      return total;
    }
    const endedAt = session.status === "running"
      ? new Date().toISOString()
      : session.updatedAt || session.completedAt || "";
    const duration = timeBetween(startedAt, endedAt);
    return total + (duration > 0 ? duration : 0);
  }, 0);
}

function latestTerminalTaskSessionSummary(workspace) {
  const sessions = workspace && Array.isArray(workspace.taskSessions) ? workspace.taskSessions : [];
  for (let index = sessions.length - 1; index >= 0; index -= 1) {
    const session = sessions[index] && sessions[index].session ? sessions[index].session : sessions[index];
    if (session && (session.status === "failed" || session.status === "canceled" || session.status === "completed") && session.summary) {
      return String(session.summary);
    }
  }
  return "";
}

function terminalRunReason(status, summary, taskSummary, feedback) {
  if (status === "canceled") {
    return taskSummary || "User canceled the run.";
  }
  if (status === "failed") {
    return userFacingTerminalFailureReason(
      String(summary && summary.lastFailure && summary.lastFailure.reason || taskSummary || feedback && feedback.summary || "The run failed before completion.")
    );
  }
  return completedRunReason(taskSummary || String(feedback && feedback.summary || "The run completed."));
}

function completedRunReason(reason) {
  const text = String(reason || "").trim();
  if (!text) {
    return "The run completed.";
  }
  if (/^\\d+\\/\\d+\\s+task sessions completed\\./i.test(text)) {
    return text.replace(/^\\d+\\/\\d+\\s+task sessions completed\\./i, "Run completed.");
  }
  return text;
}

function userFacingTerminalFailureReason(reason) {
  const raw = String(reason || "").trim();
  if (!raw) {
    return "The run failed before completion.";
  }
  if (/\\blisten\\s+EPERM\\b|\\bEACCES\\b|\\bbind\\b.*\\bdenied\\b|\\blocal service binding\\b|\\bpermission denied\\b/i.test(raw)) {
    return "I could not verify the runtime because local service binding was denied.";
  }
  if (/\\bbrowser\\b.*\\b(unavailable|not available|missing|crash|crashed|exited)\\b|\\bchrome\\b.*\\b(crash|crashed|exited|unavailable)\\b/i.test(raw)) {
    return "Browser inspection failed because the browser tooling was unavailable or crashed.";
  }
  if (/\\bverifier\\b|\\bverification\\b|\\bnpm (?:run )?(?:test|verify|build)\\b|\\btest failed\\b/i.test(raw)) {
    return "Verification failed; inspect the verifier output before retrying or promoting the run.";
  }
  if (/\\bapproval\\b|\\bpolicy denied\\b|\\boutside active profile allowlist\\b|\\brequires approval\\b/i.test(raw)) {
    return "The run stopped at an approval or policy gate.";
  }
  if (/\\bmodel-provider-unavailable\\b|\\bmodel\\b.*\\b(capacity|unavailable|timeout|timed out)\\b/i.test(raw)) {
    return "The selected model provider was unavailable before the run could finish.";
  }
  if (/Structured JSON output .* failed validation after/i.test(raw)) {
    const prompt = raw.match(/Structured JSON output for ([^\\s]+) failed validation/i);
    if (/Expected ',' or '}'|Unexpected token|JSON at position|malformed JSON/i.test(raw)) {
      return "The model returned malformed structured output" + (prompt ? " for " + prompt[1] : "") + ", so Aegis stopped before applying changes.";
    }
    const fieldMatches = Array.from(raw.matchAll(/"path"\\s*:\\s*\\[([^\\]]+)\\][\\s\\S]{0,160}?"message"\\s*:\\s*"([^"]+)"/g)).slice(0, 3);
    const fields = fieldMatches.map(function(match) {
      const path = match[1].replace(/["\\s]/g, "").replace(/,/g, ".");
      return path || "one field";
    });
    return "The model returned structured output that did not match the coding contract" +
      (prompt ? " for " + prompt[1] : "") +
      (fields.length ? ": " + fields.join("; ") : "") +
      ". Aegis stopped before applying changes.";
  }
  if (/\\boperator\\b.*\\b(cancel|canceled|cancelled|stop|stopped)\\b|\\bstopped by operator\\b|\\btask stopped\\b/i.test(raw)) {
    return "The run was stopped by the operator.";
  }
  return raw;
}

function terminalHandoffFact(event) {
  if (!event) {
    return "";
  }
  const metadata = event.metadata && typeof event.metadata === "object" ? event.metadata : {};
  if (metadata.approvalState === "applied" || metadata.approvalState === "approved") {
    const action = metadata.approvalState === "approved" ? "Approved" : "Applied";
    const approvedBy = terminalHandoffApprovedBy(event);
    return approvedBy ? action + " by " + approvedBy : action;
  }
  if (metadata.handoffKind === "completed") {
    return "Coordinator handoff completed";
  }
  return "";
}

function terminalHandoffApprovedBy(event) {
  const metadata = event && event.metadata && typeof event.metadata === "object" ? event.metadata : {};
  if (metadata.approvedBy) {
    return String(metadata.approvedBy);
  }
  const content = conversationEventRawContent(event);
  const match = String(content || "").match(/approved by\\s+([^\\.\\n]+)/i);
  return match ? match[1].trim() : "";
}

function isFinalPrimaryResult(primaryResult) {
  const pathname = String(primaryResult && primaryResult.path ? primaryResult.path : "").toLowerCase();
  const label = String(primaryResult && primaryResult.label ? primaryResult.label : "").toLowerCase();
  return pathname === "final/summary.md" ||
    pathname.indexOf("final/") === 0 ||
    pathname.endsWith("/final.md") ||
    pathname.endsWith("final.md") ||
    label.indexOf("final") >= 0;
}

function runFeedbackArtifactLinks(runId, feedback, event) {
  const links = [];
  const metadataSources = [];
  if (event && event.metadata) {
    metadataSources.push(event.metadata);
  }
  const handoffEvent = latestCompletedHandoffEventForRun(runId);
  if (handoffEvent && handoffEvent.metadata) {
    metadataSources.push(handoffEvent.metadata);
  }
  metadataSources.forEach(function(metadata) {
    ["finalSummaryArtifact", "appliedDiffArtifact", "reviewArtifact", "patchArtifact"].forEach(function(key) {
      if (typeof metadata[key] === "string" && metadata[key]) {
        links.push({
          path: metadata[key],
          label: metadata[key]
        });
      }
    });
  });
  (Array.isArray(feedback.artifactLinks) ? feedback.artifactLinks : []).forEach(function(link) {
    if (link && link.path) {
      links.push({
        path: link.path,
        label: link.label || link.path
      });
    }
  });
  const workspace = shellState.workspaceByRunId[runId];
  const artifactIndex = workspace && workspace.artifacts && Array.isArray(workspace.artifacts.index) ? workspace.artifacts.index : [];
  artifactIndex.forEach(function(artifact) {
    if (
      artifact.path === "final/summary.md" ||
      artifact.path === "work/applied-diff.patch" ||
      artifact.path === "work/proposed-diff.patch" ||
      artifact.path === "security/report.md" ||
      artifact.path === "quality/report.md" ||
      artifact.path === "handoffs/security-reviewer.json" ||
      artifact.path === "handoffs/dependency-risk-reviewer.json" ||
      artifact.path === "handoffs/code-quality-reviewer.json"
    ) {
      links.push({
        path: artifact.path,
        label: artifact.label || artifact.path
      });
    }
  });
  const seen = new Set();
  return links.filter(function(link) {
    if (!link.path || seen.has(link.path)) {
      return false;
    }
    seen.add(link.path);
    return true;
  }).slice(0, 6);
}

function runArtifactLinksHtml(runId, links) {
  return "";
}

function preRunChecklistHtml(checklist) {
  if (!checklist || !Array.isArray(checklist.checklistItems)) {
    return "";
  }
  const meta = [
    checklist.workflowTemplateId,
    String(checklist.expectedTaskCount || 0) + " task" + (checklist.expectedTaskCount === 1 ? "" : "s"),
    (checklist.specialistRoles || []).join(", ")
  ].filter(Boolean).join(" · ");
  return "<div class='pre-run-checklist'>" +
    "<div class='pre-run-checklist-meta'>" + escapeHtml(meta) + "</div>" +
    checklist.checklistItems.map(function(item) {
      return "<div class='pre-run-checklist-item " + escapeAttr(item.status || "ready") + "'>" +
        "<span>" + escapeHtml(item.label || item.id || "Check") + "</span>" +
        "<strong>" + escapeHtml(item.status || "ready") + "</strong>" +
        "<p>" + escapeHtml(item.detail || "") + "</p>" +
      "</div>";
    }).join("") +
  "</div>";
}

function runSeparatorHtml(runId) {
  if (runIsKnownMissing(runId)) {
    return "";
  }
  const run = findCommandCenterRun(runId);
  const workspace = shellState.workspaceByRunId[runId];
  const label = run ? runTimingLabel(run.run || run) : workspace && workspace.run ? runTimingLabel(workspace.run) : "";
  return "<div class='run-separator' aria-label='Run duration'><span>" + escapeHtml(label ? "Run time " + label : "Run") + "</span></div>";
}

function runTimingLabel(run) {
  if (!run || !run.createdAt) {
    return "";
  }
  return runDurationLabel(run);
}

function agentWorkstreamHtml(runId) {
  if (runIsKnownMissing(runId)) {
    return "";
  }
  const workspace = shellState.workspaceByRunId[runId];
  const allSessions = activeAgentWorkstreamItems(agentWorkstreamItems(workspace));
  const visibleSessions = allSessions.filter(shouldShowAgentWorkstreamSession);
  const sessions = sortAgentWorkstreamSessions(collapseDuplicateAgentWorkstreamSessions(visibleSessions));
  const hiddenInactiveAttempts = Math.max(0, visibleSessions.length - sessions.length);
  const runStatus = workspace && workspace.run ? workspace.run.status : "";
  const isActive = Boolean(workspace && runStatus && runStatus !== "completed" && runStatus !== "failed" && runStatus !== "canceled");
  if (!isActive && runHasFullSummary(runId)) {
    return "";
  }
  if (sessions.length === 0) {
    return isActive ? pendingAgentWorkstreamHtml(runId, runStatus, workspace) : "";
  }
  const visibleCompleted = sessions.filter(function(item) {
    return item.session && item.session.status === "completed";
  }).length;
  const summary = "Agent work · " + String(visibleCompleted) + "/" + String(sessions.length) + " complete" +
    agentWorkstreamTimingSummary(workspace) +
    (hiddenInactiveAttempts > 0 ? " · " + String(hiddenInactiveAttempts) + " inactive attempt" + (hiddenInactiveAttempts === 1 ? "" : "s") + " hidden" : "");
  const detailId = "agent-workstream:" + String(runId || "");
  return "<details class='agent-workstream' data-agent-workstream-run-id='" + escapeAttr(runId || "") + "' data-conversation-detail-id='" + escapeAttr(detailId) + "' aria-label='Agent workstream'" + conversationDetailOpenAttr(detailId, isActive) + ">" +
    "<summary>" + escapeHtml(summary) + "</summary>" +
    "<div class='agent-workstream-rows'>" + sessions.map(function(item) {
    const session = item.session || {};
    const role = sessionRoleLabel(session.role, workspace);
    const elapsed = sessionElapsedLabel(session, item);
    const status = sessionDisplayStatus(item, workspace);
    const action = currentSessionAction(item, workspace);
    const liveTail = currentSessionLiveTail(item, workspace);
    const fileLabel = sessionFilesLabel(session);
    return "<button class='agent-row " + escapeAttr(status) + "' type='button' data-task-session-id='" + escapeAttr(session.id || "") + "'>" +
      "<span class='agent-row-identity'><strong>" + escapeHtml(role) + "</strong></span>" +
      "<span class='agent-row-time'>" + escapeHtml(elapsed ? "Duration " + elapsed : "") + "</span>" +
      "<span class='agent-row-work'><span class='agent-row-action'>" + escapeHtml(action) + "</span>" +
        (liveTail ? "<span class='agent-row-tail'>" + escapeHtml(liveTail) + "</span>" : "") + "</span>" +
      "<span class='agent-row-files'>" + escapeHtml(fileLabel) + "</span>" +
      "<span class='agent-row-status'>" + escapeHtml(status) + "</span>" +
    "</button>";
  }).join("") + "</div></details>";
}

function activeAgentWorkstreamItems(items) {
  const entries = Array.isArray(items) ? items : [];
  const byId = new Map();
  entries.forEach(function(item) {
    const session = item && item.session ? item.session : {};
    if (session.id) {
      byId.set(session.id, item);
    }
  });
  const supersededIds = new Set();
  entries.forEach(function(item) {
    const session = item && item.session ? item.session : {};
    if (!agentWorkstreamSessionCanSupersede(session)) {
      return;
    }
    let parentId = session.parentSessionId || "";
    while (parentId) {
      const parent = byId.get(parentId);
      if (!parent || !parent.session) {
        break;
      }
      if (agentWorkstreamSessionIsSupersededByChild(parent, item)) {
        supersededIds.add(parent.session.id);
      }
      parentId = parent.session.parentSessionId || "";
    }
  });
  return entries.filter(function(item) {
    const session = item && item.session ? item.session : {};
    return !session.id || !supersededIds.has(session.id);
  });
}

function agentWorkstreamSessionCanSupersede(session) {
  const status = String(session && session.status || "");
  return status === "completed" || status === "running" || status === "blocked";
}

function agentWorkstreamSessionIsSupersededByChild(parent, child) {
  const parentSession = parent && parent.session ? parent.session : {};
  const childSession = child && child.session ? child.session : {};
  const parentStatus = String(parentSession.status || "");
  if (parentStatus === "failed" || parentStatus === "blocked" || parentStatus === "canceled") {
    return true;
  }
  if (String(parentSession.role || "") !== String(childSession.role || "")) {
    return false;
  }
  return !agentWorkstreamSessionHasConcreteProgress(parent) && agentWorkstreamSessionHasConcreteProgress(child);
}

function agentWorkstreamSessionHasConcreteProgress(item) {
  const task = item && item.task ? item.task : {};
  const output = task && task.output && typeof task.output === "object" ? task.output : {};
  if (Number(output.proposedEditCount || 0) > 0) {
    return true;
  }
  if (Array.isArray(output.fileChanges) && output.fileChanges.length > 0) {
    return true;
  }
  if (Array.isArray(item && item.fileChanges) && item.fileChanges.length > 0) {
    return true;
  }
  const summary = String(item && item.session && item.session.summary || "");
  if (/did not produce concrete repo edits/i.test(summary)) {
    return false;
  }
  return false;
}

function sortAgentWorkstreamSessions(items) {
  return (Array.isArray(items) ? items : []).slice().sort(function(left, right) {
    const leftSession = left && left.session ? left.session : {};
    const rightSession = right && right.session ? right.session : {};
    const leftTime = Date.parse(leftSession.updatedAt || leftSession.createdAt || "") || 0;
    const rightTime = Date.parse(rightSession.updatedAt || rightSession.createdAt || "") || 0;
    if (leftTime !== rightTime) {
      return leftTime - rightTime;
    }
    return String(leftSession.id || "").localeCompare(String(rightSession.id || ""));
  });
}

function agentWorkstreamTimingSummary(workspace) {
  if (!workspace) {
    return "";
  }
  const parts = [];
  const run = workspace.run || {};
  const runLabel = runTimingLabel(run);
  if (runLabel) {
    parts.push("Run " + runLabel);
  }
  const modelDuration = agentWorkstreamModelDurationMs(workspace);
  if (modelDuration > 0) {
    parts.push("Model " + formatDuration(modelDuration));
  }
  return parts.length > 0 ? " · " + parts.join(" · ") : "";
}

function agentWorkstreamModelDurationMs(workspace) {
  return agentWorkstreamItems(workspace).reduce(function(total, item) {
    const calls = Array.isArray(item && item.modelCalls) ? item.modelCalls : [];
    return total + calls.reduce(function(callTotal, call) {
      const duration = Number(call && call.durationMs);
      return callTotal + (Number.isFinite(duration) && duration > 0 ? duration : 0);
    }, 0);
  }, 0);
}

function collapseDuplicateAgentWorkstreamSessions(sessions) {
  const groups = new Map();
  sessions.forEach(function(item, index) {
    const key = agentWorkstreamSessionDuplicateKey(item);
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key).push({ item, index });
  });
  const keepIndexes = new Set();
  groups.forEach(function(group) {
    if (group.length <= 1) {
      keepIndexes.add(group[0].index);
      return;
    }
    const informative = group.filter(function(entry) {
      return agentWorkstreamSessionHasUsefulProgress(entry.item);
    });
    const entriesToKeep = informative.length > 0 ? informative : group.slice(-1);
    entriesToKeep.forEach(function(entry) {
      keepIndexes.add(entry.index);
    });
  });
  return sessions.filter(function(_item, index) {
    return keepIndexes.has(index);
  });
}

function agentWorkstreamSessionDuplicateKey(item) {
  const session = item && item.session ? item.session : {};
  return [
    String(session.role || "").trim().toLowerCase(),
    String(session.objective || "").replace(/\s+/g, " ").trim().toLowerCase()
  ].join(":");
}

function agentWorkstreamSessionHasUsefulProgress(item) {
  const session = item && item.session ? item.session : {};
  const status = String(session.status || "");
  if (status === "completed" || status === "failed" || status === "blocked" || status === "canceled") {
    return true;
  }
  if (hasModelBackedSessionActivity(item)) {
    return true;
  }
  if (Array.isArray(item && item.fileChanges) && item.fileChanges.length > 0) {
    return true;
  }
  return Array.isArray(session.artifactPaths) && session.artifactPaths.length > 0;
}

function pendingAgentWorkstreamHtml(runId, status, workspace) {
  const detailId = "agent-workstream:" + String(runId || "");
  const pending = pendingAgentWorkstreamState(workspace);
  return "<details class='agent-workstream pending' data-agent-workstream-run-id='" + escapeAttr(runId || "") + "' data-conversation-detail-id='" + escapeAttr(detailId) + "' aria-label='Agent workstream'" + conversationDetailOpenAttr(detailId, true) + ">" +
    "<summary>Agent work</summary>" +
    "<div class='agent-workstream-rows'>" +
      "<div class='agent-row pending' role='status'>" +
        "<span class='agent-row-identity'><strong>Agent</strong></span>" +
        "<span class='agent-row-time'></span>" +
        "<span class='agent-row-work'><span class='agent-row-action'>" + escapeHtml(pending.action) + "</span><span class='agent-row-tail'>" + escapeHtml(pending.tail) + "</span></span>" +
        "<span class='agent-row-files'></span>" +
        "<span class='agent-row-status'>" + escapeHtml(status || "queued") + "</span>" +
      "</div>" +
    "</div></details>";
}

function pendingAgentWorkstreamState(workspace) {
  const runtimeStatus = agentWorkstreamRuntimeStatusForRun(workspace);
  if (runtimeStatus) {
    return {
      action: runtimeStatus.label || "Run in progress",
      tail: runtimeStatus.detail || ""
    };
  }
  const summary = workspace && workspace.summary ? workspace.summary : {};
  const latestModelCall = summary.latestModelCall && typeof summary.latestModelCall === "object" ? summary.latestModelCall : null;
  if (latestModelCall && String(latestModelCall.status || "") === "running") {
    return {
      action: modelCallActivityLabel(latestModelCall, {}),
      tail: "Waiting on model response."
    };
  }
  const activeJob = summary.activeJob && typeof summary.activeJob === "object" ? summary.activeJob : null;
  if (activeJob && String(activeJob.status || "") === "pending") {
    return {
      action: "Waiting for worker slot",
      tail: "The run is queued for the next available worker."
    };
  }
  return {
    action: "Preparing workspace",
    tail: "Waiting for the first agent event."
  };
}

function agentWorkstreamItems(workspace) {
  if (!workspace) {
    return [];
  }
  const taskSessions = Array.isArray(workspace.taskSessions) ? workspace.taskSessions : [];
  if (taskSessions.length > 0) {
    return taskSessions;
  }
  const tasks = Array.isArray(workspace.tasks) ? workspace.tasks : [];
  const latestModelCall = workspace.summary && workspace.summary.latestModelCall ? workspace.summary.latestModelCall : null;
  return tasks.map(function(task) {
    const output = task && task.output && typeof task.output === "object" ? task.output : {};
    const artifacts = Array.isArray(output.artifacts) ? output.artifacts.filter(Boolean) : [];
    const outputModelCalls = Array.isArray(output.modelCalls) ? output.modelCalls : [];
    const modelCalls = outputModelCalls.length > 0
      ? outputModelCalls
      : latestModelCall && latestModelCall.taskId === task.id
        ? [latestModelCall]
        : [];
    const toolUses = Array.isArray(output.toolUses) ? output.toolUses : [];
    return {
      session: {
        id: "task-output:" + String(task && task.id || ""),
        runId: task && task.runId || workspace.run && workspace.run.id || "",
        taskId: task && task.id || "",
        role: task && task.role || "agent",
        status: task && task.status || "completed",
        objective: task && task.objective || "",
        summary: output.summary || "",
        artifactPaths: artifacts,
        createdAt: task && task.createdAt || "",
        updatedAt: task && task.updatedAt || ""
      },
      task,
      modelCalls,
      toolUses,
      eventStream: []
    };
  });
}

function runApprovalCardHtml(runId) {
  const workspace = shellState.workspaceByRunId[runId];
  const approvals = workspace && Array.isArray(workspace.approvals) ? workspace.approvals : [];
  const pending = approvals.filter(function(approval) {
    return approval && approval.status === "pending";
  });
  if (pending.length === 0) {
    return "";
  }
  return "<div class='run-approval-card'>" +
    pending.map(function(approval) {
      const artifactLinks = approvalArtifactLinks(approval);
      return runArtifactLinksHtml(runId, artifactLinks) + approvalDecisionCardHtml(approval, runId);
    }).join("") +
  "</div>";
}

function approvalDecisionCardHtml(approval, runId) {
  const evidence = approval.evidence || {};
  const evidenceFiles = Array.isArray(evidence.files) ? evidence.files : [];
  const fileCount = Number(evidence.fileCount || evidenceFiles.length || 0);
  const isRepoWrite = approval.actionType === "repo-write";
  const canApprove = !isRepoWrite || fileCount > 0;
  const approvalRunId = runId || approval.runId || "";
  const runtimeStatus = typeof commandCenterRuntimeStatus === "function" ? commandCenterRuntimeStatus(findCommandCenterRun(approvalRunId), approvalRunId) : null;
  const approvalLabel = userFacingApprovalLabel(approval.actionClass || approval.actionType || "Approval required");
  const statusLabel = runtimeStatus && runtimeStatus.phase === "approval" && runtimeStatus.label ? runtimeStatus.label : approvalLabel;
  const statusDetail = runtimeStatus && runtimeStatus.phase === "approval" && runtimeStatus.detail ? runtimeStatus.detail : approval.reason || "";
  const label = isRepoWrite && fileCount > 0
    ? "Approve " + String(fileCount) + " file" + (fileCount === 1 ? "" : "s")
    : "Approve";
  return "<div class='run-approval-inline' data-approval-id='" + escapeAttr(approval.id || "") + "' data-approval-run-id='" + escapeAttr(approvalRunId) + "'>" +
    "<span>" + escapeHtml(statusLabel) + (approvalLabel && approvalLabel !== statusLabel ? "<small>" + escapeHtml(approvalLabel) + "</small>" : "") + "</span>" +
    (statusDetail ? "<p class='approval-runtime-status'>" + escapeHtml(statusDetail) + "</p>" : "") +
    approvalReviewSummaryHtml(approval, runId) +
    "<textarea class='approval-note-input' data-approval-note placeholder='Optional note for approval or rejection'></textarea>" +
    "<button class='quiet-button danger' type='button' data-approval-decision='reject' data-approval-id='" + escapeAttr(approval.id || "") + "'>Reject</button>" +
    "<button class='quiet-button primary' type='button' data-approval-decision='approve' data-approval-id='" + escapeAttr(approval.id || "") + "'" + (canApprove ? "" : " disabled") + ">" + escapeHtml(label) + "</button>" +
  "</div>";
}

function approvalReviewSummaryHtml(approval, runId) {
  const evidence = approval && approval.evidence ? approval.evidence : {};
  const files = Array.isArray(evidence.files) ? evidence.files : [];
  const fileRows = files.length
      ? "<div class='run-file-changes approval-review-file-links'>" + files.map(function(file) {
        const path = file && file.path ? String(file.path) : "unknown file";
        const operation = file && file.operation ? String(file.operation) : "change";
        return fileChangeRowButtonHtml(runId || approval.runId || "", path, "pending-approval", file, operation);
      }).join("") + "</div>"
    : "<p class='approval-review-warning'>No changed files were recorded for this approval.</p>";
  const links = approvalArtifactLinks(approval);
  const primary = links.filter(function(link) {
    return link.key === "patchArtifact" || link.key === "inspectionArtifact";
  });
  const hash = typeof evidence.patchBundleHash === "string" && evidence.patchBundleHash.length > 0
    ? evidence.patchBundleHash.slice(0, 12)
    : "";
  return "<div class='approval-review-summary'>" +
    "<div><strong>Review before approving</strong><small>" + escapeHtml([
      files.length ? String(files.length) + " changed file" + (files.length === 1 ? "" : "s") : "",
      hash ? "bundle " + hash : ""
    ].filter(Boolean).join(" · ")) + "</small></div>" +
    fileRows +
    (files.length ? "<p class='approval-review-warning'>One approval covers the prepared patch bundle, not each file individually.</p>" : "") +
    (primary.length ? "<div class='approval-review-links'>" + primary.map(function(link) {
      const label = link.key === "inspectionArtifact" ? "View inspection" : "View full diff";
      return "<button class='quiet-button' type='button' data-artifact-run-id='" + escapeAttr(runId || approval.runId || "") + "' data-artifact-path='" + escapeAttr(link.path) + "'>" + escapeHtml(label) + "</button>";
    }).join("") + "</div>" : "") +
  "</div>";
}

function approvalArtifactLinks(approval) {
  const evidence = approval && approval.evidence ? approval.evidence : {};
  return [
    { key: "requestedArtifact", label: "Review", path: evidence.requestedArtifact },
    { key: "patchBundleArtifact", label: "Bundle", path: evidence.patchBundleArtifact },
    { key: "patchArtifact", label: "Patch", path: evidence.patchArtifact },
    { key: "scopeReportArtifact", label: "Scope", path: evidence.scopeReportArtifact },
    { key: "inspectionArtifact", label: "Inspection", path: evidence.inspectionArtifact }
  ].filter(function(link) {
    return typeof link.path === "string" && link.path.length > 0;
  });
}

function agentFileChangeActivityHtml(item, workspace) {
  const directChanges = normalizedFileChanges(item && item.fileChanges);
  const changes = directChanges.length > 0 ? directChanges : workspaceWorktreeFileChanges(workspace);
  if (changes.length === 0) {
    return "";
  }
  return "<span class='agent-row-changes'>" + changes.slice(0, 3).map(function(change) {
    return "<span>" + escapeHtml(fileChangeVerb(change) + " " + compactPathName(change.path)) + " " + fileChangeDeltaHtml(change) + "</span>";
  }).join("") + "</span>";
}

function workspaceWorktreeFileChanges(workspace) {
  return workspace && workspace.runtimeEvidence && workspace.runtimeEvidence.worktree && Array.isArray(workspace.runtimeEvidence.worktree.fileChanges)
    ? normalizedFileChanges(workspace.runtimeEvidence.worktree.fileChanges)
    : [];
}

function countWorkspaceWorktreeChanges(workspace) {
  const fileChanges = workspaceWorktreeFileChanges(workspace);
  if (fileChanges.length > 0) {
    return fileChanges.length;
  }
  return workspace && workspace.runtimeEvidence && workspace.runtimeEvidence.worktree && Array.isArray(workspace.runtimeEvidence.worktree.changedFiles)
    ? workspace.runtimeEvidence.worktree.changedFiles.filter(Boolean).length
    : 0;
}

function aggregateRunFileChanges(runId, event) {
  const metadataChanges = event && event.metadata ? normalizedFileChanges(event.metadata.appliedFileChanges) : [];
  if (metadataChanges.length > 0) {
    return metadataChanges;
  }
  const handoffChanges = event ? completedHandoffFileChanges(event) : [];
  if (handoffChanges.length > 0) {
    return handoffChanges;
  }
  const latestHandoffChanges = latestCompletedHandoffFileChangesForRun(runId);
  if (latestHandoffChanges.length > 0) {
    return latestHandoffChanges;
  }
  const workspace = shellState.workspaceByRunId[runId];
  const taskSessions = workspace && Array.isArray(workspace.taskSessions) ? workspace.taskSessions : [];
  const byPath = new Map();
  taskSessions.forEach(function(item) {
    normalizedFileChanges(item.fileChanges).forEach(function(change) {
      const existing = byPath.get(change.path);
      if (!existing || fileChangeStatusRank(change.status) >= fileChangeStatusRank(existing.status)) {
        byPath.set(change.path, change);
      }
    });
  });
  const worktreeFiles = workspace && workspace.runtimeEvidence && workspace.runtimeEvidence.worktree && Array.isArray(workspace.runtimeEvidence.worktree.changedFiles)
    ? workspace.runtimeEvidence.worktree.changedFiles
    : [];
  const worktreeFileChanges = workspace && workspace.runtimeEvidence && workspace.runtimeEvidence.worktree && Array.isArray(workspace.runtimeEvidence.worktree.fileChanges)
    ? normalizedFileChanges(workspace.runtimeEvidence.worktree.fileChanges)
    : [];
  worktreeFileChanges.forEach(function(change) {
    const existing = byPath.get(change.path);
    if (!existing || fileChangeStatusRank(change.status) >= fileChangeStatusRank(existing.status)) {
      byPath.set(change.path, change);
    }
  });
  const worktreeStatus = workspaceRunFileChangeStatus(workspace);
  worktreeFiles.forEach(function(pathname) {
    const path = String(pathname || "");
    if (path && !byPath.has(path)) {
      byPath.set(path, { path, status: worktreeStatus, additions: 0, deletions: 0, operation: "", hasLineCounts: false });
    }
  });
  return Array.from(byPath.values()).sort(function(left, right) {
    return left.path.localeCompare(right.path);
  });
}

function runFileChangesCardOptions(runId, feedback, fileChanges) {
  const normalized = normalizedFileChanges(fileChanges);
  if (normalized.length === 0) {
    return {};
  }
  const workspace = shellState.workspaceByRunId[runId];
  const run = workspace && workspace.run ? workspace.run : {};
  const runStatus = String(run.status || "");
  const feedbackStatus = String(feedback && feedback.status || "");
  const status = isTerminalRunStatus(runStatus) ? runStatus : feedbackStatus;
  const applied = normalized.some(function(change) {
    return change.status === "applied";
  });
  if (status === "completed" && !applied) {
    const count = normalized.length;
    return {
      status: "proposed",
      title: "Proposed " + String(count) + " file" + (count === 1 ? "" : "s"),
      subtitle: "Not applied to the project checkout.",
      reviewLabel: "Review diff"
    };
  }
  return {};
}

function runCompletedWithOnlyProposedChanges(runId, feedback, fileChanges) {
  const normalized = normalizedFileChanges(fileChanges);
  if (normalized.length === 0 || normalized.some(function(change) { return change.status === "applied"; })) {
    return false;
  }
  const workspace = shellState.workspaceByRunId[runId];
  const run = workspace && workspace.run ? workspace.run : {};
  const runStatus = String(run.status || "");
  const feedbackStatus = String(feedback && feedback.status || "");
  const status = isTerminalRunStatus(runStatus) ? runStatus : feedbackStatus;
  return status === "completed";
}

function sanitizeUnappliedFinalSummary(content) {
  return String(content || "").replace(
    /^Applied repository edits captured from (?:the isolated worktree|the workflow artifacts)\.?$/gim,
    "Prepared repository edit proposals captured from the workflow artifacts."
  );
}

function sanitizeFailedFinalSummary(content) {
  const lines = String(content || "").split("\\n");
  const sanitized = [];
  let skippingFailedSessions = false;
  let skippingStructuredValidationBlock = false;
  lines.forEach(function(line) {
    const trimmed = line.trim();
    if (skippingStructuredValidationBlock) {
      if (!trimmed) {
        skippingStructuredValidationBlock = false;
        sanitized.push(line);
      }
      return;
    }
    if (/^Failed task sessions:?$/i.test(trimmed)) {
      skippingFailedSessions = true;
      return;
    }
    if (skippingFailedSessions) {
      if (/^#{1,4}\\s+/.test(trimmed) || /^Open the run details/i.test(trimmed)) {
        skippingFailedSessions = false;
      } else {
        return;
      }
    }
    if (/^Reason:\\s*/i.test(trimmed)) {
      const reason = trimmed.replace(/^Reason:\\s*/i, "");
      sanitized.push("Reason: " + userFacingTerminalFailureReason(reason));
      if (/Structured JSON output .*failed validation/i.test(reason) && /[[{]\\s*$|\\[\\s*\\{/.test(reason)) {
        skippingStructuredValidationBlock = true;
      }
      return;
    }
    if (/^Structured JSON output .*failed validation/i.test(trimmed)) {
      const friendly = userFacingTerminalFailureReason(trimmed);
      if (!sanitized.some(function(existing) { return existing.indexOf(friendly) >= 0; })) {
        sanitized.push(friendly);
      }
      if (/[[{]\\s*$|\\[\\s*\\{/.test(trimmed)) {
        skippingStructuredValidationBlock = true;
      }
      return;
    }
    sanitized.push(line);
  });
  return sanitized.join("\\n").replace(/\\n{3,}/g, "\\n\\n").trim();
}

function workspaceRunFileChangeStatus(workspace) {
  const status = workspace && workspace.run ? String(workspace.run.status || "") : "";
  if (status === "completed") {
    return "applied";
  }
  if (status === "failed") {
    return "failed";
  }
  return "proposed";
}

function latestCompletedHandoffFileChangesForRun(runId) {
  const events = completedHandoffEventsForRun(runId);
  for (let index = 0; index < events.length; index += 1) {
    const changes = completedHandoffFileChanges(events[index]);
    if (changes.length > 0) {
      return changes;
    }
  }
  return [];
}

function latestCompletedHandoffEventForRun(runId) {
  const events = completedHandoffEventsForRun(runId);
  return events.length > 0 ? events[0] : null;
}

function completedHandoffEventsForRun(runId) {
  if (!runId || !shellState.conversation || !Array.isArray(shellState.conversation.events)) {
    return [];
  }
  const events = [];
  for (let index = shellState.conversation.events.length - 1; index >= 0; index -= 1) {
    const event = shellState.conversation.events[index];
    const metadata = event && event.metadata && typeof event.metadata === "object" ? event.metadata : {};
    if (
      event &&
      event.runId === runId &&
      event.source === "coordinator" &&
      metadata.action === "coordinator-handoff" &&
      (metadata.handoffKind === "completed" || metadata.approvalState === "applied" || metadata.approvalState === "approved")
    ) {
      events.push(event);
    }
  }
  return events;
}

function runFileChangesCardHtml(changes, runId, options) {
  const normalized = normalizedFileChanges(changes);
  if (normalized.length === 0) {
    return "";
  }
  const opts = options || {};
  const totals = normalized.reduce(function(accumulator, change) {
    accumulator.additions += change.additions;
    accumulator.deletions += change.deletions;
    accumulator.hasLineCounts = accumulator.hasLineCounts || change.hasLineCounts === true;
    return accumulator;
  }, { additions: 0, deletions: 0, hasLineCounts: false });
  const visibleLimit = Number.isFinite(Number(opts.visibleLimit)) ? Math.max(1, Number(opts.visibleLimit)) : 3;
  const visible = normalized.slice(0, visibleLimit);
  const hidden = normalized.slice(visibleLimit);
  const status = opts.status || (normalized.find(function(change) { return change.status === "applied"; }) || normalized[0] || {}).status || "proposed";
  const title = opts.title || fileChangeSummaryVerb(status) + " " + String(normalized.length) + " file" + (normalized.length === 1 ? "" : "s");
  const subtitle = opts.subtitle || "";
  const reviewLabel = opts.reviewLabel || "Review";
  const diffArtifactPath = fileChangeDiffArtifactPath(status);
  const canOpenDiff = Boolean(runId && diffArtifactPath && status === "applied");
  return "<section class='run-file-changes compact-work-summary' aria-label='Work summary'>" +
    "<div class='run-file-changes-head compact-work-summary-head'>" +
      "<span class='compact-work-summary-icon'><i class='fa-regular fa-square-plus' aria-hidden='true'></i></span>" +
      "<span class='compact-work-summary-title'><strong>" + escapeHtml(title) + "</strong>" + fileChangeDeltaHtml(totals) + (subtitle ? "<small>" + escapeHtml(subtitle) + "</small>" : "") + "</span>" +
      "<span class='compact-work-summary-actions'>" +
        (canOpenDiff ? "<button class='quiet-button compact-work-summary-undo' type='button' data-artifact-run-id='" + escapeAttr(runId || "") + "' data-artifact-path='" + escapeAttr(diffArtifactPath) + "' title='Open the applied diff for rollback review'>Undo</button>" : "") +
        "<button class='quiet-button primary compact-work-summary-review' type='button' data-open-inspector-run-id='" + escapeAttr(runId || "") + "'>" + escapeHtml(reviewLabel) + "</button>" +
      "</span>" +
    "</div>" +
    "<div class='compact-work-summary-files'>" +
      visible.map(function(change) {
        return fileChangeRowButtonHtml(runId || "", change.path, change.status || status, change, "");
      }).join("") +
      (hidden.length ? "<details class='compact-work-summary-more' data-conversation-detail-id='" + escapeAttr("work-summary-files:" + String(runId || "") + ":" + normalized.length) + "'" + conversationDetailOpenAttr("work-summary-files:" + String(runId || "") + ":" + normalized.length, false) + ">" +
        "<summary><span class='compact-work-summary-more-label'>Show " + escapeHtml(String(hidden.length)) + " more file" + (hidden.length === 1 ? "" : "s") + "</span><span class='compact-work-summary-collapse-label'>Collapse Files</span><i class='fa-solid fa-chevron-down compact-work-summary-expand-icon' aria-hidden='true'></i><i class='fa-solid fa-chevron-up compact-work-summary-collapse-icon' aria-hidden='true'></i></summary>" +
        "<div class='compact-work-summary-hidden-files'>" +
          hidden.map(function(change) {
            return fileChangeRowButtonHtml(runId || "", change.path, change.status || status, change, "");
          }).join("") +
        "</div>" +
      "</details>" : "") +
    "</div>" +
  "</section>";
}

function finalWorkSummaryExcerpt(content) {
  const lines = dropLeadingGoalBlockFromFinalSummary(String(content || "").split("\\n"));
  const kept = [];
  const tick = String.fromCharCode(96);
  const fileBulletPattern = new RegExp("^-\\\\s+" + tick + "?[^" + tick + "\\\\s]+\\\\.[A-Za-z0-9]+" + tick + "?\\\\s*[:\\\\-]");
  const fileDeltaPattern = new RegExp("^[-*]\\\\s+[" + tick + "\\\\w./-]+\\\\s+\\\\+\\\\d+\\\\s+-\\\\d+");
  let skipping = false;
  let skippingGoal = false;
  lines.forEach(function(line) {
    const trimmed = line.trim();
    const isHeading = /^#{1,4}\\s+/.test(trimmed);
    const startsGoalSection = /^#{1,4}\\s+goal\\b/i.test(trimmed) || /^goal:?$/i.test(trimmed);
    const startsLaundrySection = /^#{1,4}\\s+(agent artifacts|artifacts|changed files?|files changed|modified files?|updated files?|checks?|tests?|verification|files)$/i.test(trimmed);
    const startsColonLaundrySection = /^(updated files in the repo|debug artifacts|agent artifacts|artifacts|changed files?|files changed|modified files?|updated files?|files|checks?|tests?|verification):$/i.test(trimmed);
    const startsPlainLaundrySection = /^(agent artifacts|artifacts|changed files?|files changed|modified files?|updated files?|checks?|tests?|verification|files)$/i.test(trimmed);
    if (/^goal:\\s+/i.test(trimmed) || startsGoalSection) {
      skippingGoal = true;
      return;
    }
    if (skippingGoal && isHeading) {
      skippingGoal = false;
    }
    if (skippingGoal) {
      return;
    }
    if (startsLaundrySection || startsColonLaundrySection || startsPlainLaundrySection) {
      skipping = true;
      return;
    }
    if (skipping && (isHeading || /^summary:?$/i.test(trimmed))) {
      skipping = false;
      if (/^summary:?$/i.test(trimmed)) {
        return;
      }
    }
    if (skipping) {
      return;
    }
    if (/^[-*]\\s+No (?:changed|updated) files were recorded\\.?$/i.test(trimmed)) {
      return;
    }
    if (fileBulletPattern.test(trimmed) || fileDeltaPattern.test(trimmed)) {
      return;
    }
    kept.push(line);
  });
  return kept.join("\\n").trim();
}

function dropLeadingGoalBlockFromFinalSummary(lines) {
  const items = Array.isArray(lines) ? lines : [];
  const titleIndex = items.findIndex(function(line) {
    return /^#\\s+Final Summary\\s*$/i.test(String(line || "").trim());
  });
  const startIndex = titleIndex >= 0 && titleIndex <= 2 ? titleIndex + 1 : 0;
  let firstContentIndex = startIndex;
  while (firstContentIndex < items.length && !String(items[firstContentIndex] || "").trim()) {
    firstContentIndex += 1;
  }
  const firstContent = String(items[firstContentIndex] || "").trim();
  const startsWithGoal = /^Goal:\\s+/i.test(firstContent) || /^#{1,4}\\s+Goal\\b/i.test(firstContent) || /^Goal:?$/i.test(firstContent);
  if (!startsWithGoal) {
    return items;
  }
  const firstUsefulHeading = items.findIndex(function(line, index) {
    return index > firstContentIndex && /^#{1,4}\\s+(Outcome|Summary|Completion Contract|Updated Files|Changed Files|Verification|Inspection|Implementation Summary|Unmet Completion Requirements)\\b/i.test(String(line || "").trim());
  });
  if (firstUsefulHeading < 0) {
    return titleIndex >= 0 && titleIndex <= 2 ? items.slice(0, titleIndex + 1) : [];
  }
  return titleIndex >= 0 && titleIndex <= 2
    ? items.slice(0, titleIndex + 1).concat([""], items.slice(firstUsefulHeading))
    : items.slice(firstUsefulHeading);
}

function fileChangeSummaryVerb(status) {
  if (status === "applied") {
    return "Edited";
  }
  if (status === "pending-approval") {
    return "Pending";
  }
  return "Changed";
}

function fileChangeRowButtonHtml(runId, path, status, changeLike, fallbackMeta) {
  const change = normalizedSingleFileChange(changeLike, path, status);
  const meta = fileChangeRowMetaHtml(runId, path, change, fallbackMeta);
  return "<button class='run-file-change-row' type='button' data-file-change-run-id='" + escapeAttr(runId || "") + "' data-file-change-path='" + escapeAttr(path || "") + "' data-file-change-status='" + escapeAttr(status || change.status || "proposed") + "'>" +
    "<span>" + escapeHtml(path || "unknown file") + "</span>" + meta +
  "</button>";
}

function fileChangeRowMetaHtml(runId, path, change, fallbackMeta) {
  const resolved = fileChangeWithKnownCounts(runId, path, change);
  if (fileChangeHasLineCounts(resolved)) {
    return fileChangeDeltaHtml(resolved);
  }
  return "<small>" + escapeHtml(fallbackMeta || resolved.operation || resolved.status || "change") + "</small>";
}

function fileChangeWithKnownCounts(runId, path, change) {
  if (fileChangeHasLineCounts(change)) {
    return change;
  }
  const existing = runId && path ? aggregateRunFileChanges(runId, null).find(function(candidate) {
    return candidate.path === path;
  }) : null;
  return existing || change;
}

function normalizedSingleFileChange(value, path, status) {
  const normalized = normalizedFileChanges([Object.assign({}, value || {}, {
    path: path || value && value.path || "",
    status: status || value && value.status || "proposed"
  })]);
  return normalized[0] || { path: path || "", additions: 0, deletions: 0, status: status || "proposed", operation: "" };
}

function fileChangeHasLineCounts(change) {
  return Boolean(change && (Number(change.additions) > 0 || Number(change.deletions) > 0));
}

function normalizedFileChanges(value) {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map(function(item) {
    const hasAdditions = item && item.additions !== undefined && item.additions !== null;
    const hasDeletions = item && item.deletions !== undefined && item.deletions !== null;
    return {
      path: String(item && item.path || ""),
      additions: Math.max(0, Math.trunc(Number(item && item.additions) || 0)),
      deletions: Math.max(0, Math.trunc(Number(item && item.deletions) || 0)),
      status: String(item && item.status || "proposed"),
      operation: item && item.operation ? String(item.operation) : "",
      hasLineCounts: hasAdditions || hasDeletions
    };
  }).filter(function(item) {
    return item.path.length > 0;
  });
}

function fileChangeVerb(change) {
  if (change.status === "applied") {
    return "Edited";
  }
  if (change.status === "pending-approval") {
    return "Pending";
  }
  return "Proposed";
}

function fileChangeDeltaHtml(change) {
  if (!fileChangeHasLineCounts(change)) {
    return "";
  }
  return "<span class='file-change-delta'><span class='additions'>+" + escapeHtml(String(change.additions || 0)) + "</span> <span class='deletions'>-" + escapeHtml(String(change.deletions || 0)) + "</span></span>";
}

function fileChangeStatusRank(status) {
  if (status === "applied") {
    return 3;
  }
  if (status === "pending-approval") {
    return 2;
  }
  if (status === "failed") {
    return 1;
  }
  return 0;
}

function compactPathName(pathname) {
  const parts = String(pathname || "").split("/");
  return parts[parts.length - 1] || pathname;
}

function shouldShowAgentWorkstreamSession(item) {
  const session = item.session || {};
  if (!session.id) {
    return false;
  }
  if (isInterruptedRecoverySession(session)) {
    return false;
  }
  if (session.status === "planned" && !session.taskId) {
    return false;
  }
  if (hasModelBackedSessionActivity(item)) {
    return true;
  }
  return Boolean(session.taskId) && (session.status === "running" || session.status === "blocked" || session.status === "failed");
}

function isInterruptedRecoverySession(session) {
  return /Interrupted Patch Author attempt\\b.*\\bstarting a replacement\\b/i.test(String(session && session.summary || ""));
}

function hasModelBackedSessionActivity(item) {
  if (Array.isArray(item.modelCalls) && item.modelCalls.length > 0) {
    return true;
  }
  if (Array.isArray(item.toolUses) && item.toolUses.length > 0) {
    return true;
  }
  const events = Array.isArray(item.eventStream) ? item.eventStream : [];
  return events.some(function(event) {
    return event && (event.type === "model.called" || event.type === "model.output" || event.type === "model.completed" || event.type === "model.failed");
  });
}

function currentSessionAction(item, workspace) {
  const session = item.session || {};
  const runtimeStatus = agentWorkstreamRuntimeStatusForItem(item, workspace);
  if (runtimeStatus && runtimeStatus.label) {
    return runtimeStatus.label;
  }
  if (session.status === "running") {
    const activeFile = currentSessionActiveFileLabel(item, workspace);
    if (activeFile) {
      return activeFile;
    }
    const latestModelCall = latestSessionModelCall(item);
    if (latestModelCall && String(latestModelCall.status || "") === "running") {
      return modelCallActivityLabel(latestModelCall, item);
    }
    const latestToolUse = latestSessionToolUse(item);
    if (latestToolUse && String(latestToolUse.status || "") === "running") {
      return toolUseActivityLabel(latestToolUse);
    }
    return runningSessionLabel(session);
  }
  if (session.status === "completed" && session.summary) {
    return sessionSummaryLabel(session.summary, workspace);
  }
  if (session.summary) {
    return sessionSummaryLabel(session.summary, workspace);
  }
  if (item.task && item.task.objective) {
    return item.task.objective;
  }
  return "Working through assigned task";
}

function currentSessionActiveFileLabel(item, workspace) {
  const changes = normalizedFileChanges(item && item.fileChanges);
  const worktreeChanges = changes.length > 0 ? changes : workspaceWorktreeFileChanges(workspace);
  if (worktreeChanges.length === 0) {
    return "";
  }
  const latest = worktreeChanges[0];
  if (!latest || !latest.path) {
    return "";
  }
  const prefix = latest.status === "applied" ? "Finalized" : latest.status === "failed" ? "Reviewing" : "Editing";
  return prefix + " " + compactPathName(latest.path);
}

function sessionRoleLabel(role, workspace) {
  if (role === "implementer" && isPatchAuthorWorkflow(workspace)) {
    return "Patch Author";
  }
  return titleCase(role || "agent");
}

function sessionSummaryLabel(summary, workspace) {
  const text = String(summary || "");
  if (!isPatchAuthorWorkflow(workspace)) {
    return text;
  }
  return text
    .replace(/^Implementer produced bounded implementation notes and concrete repo edit proposals\\.?/i, "Patch author produced concrete repo edit proposals.")
    .replace(/^Implementer produced bounded implementation notes without concrete repo edits\\.?/i, "Patch author did not produce concrete repo edits.")
    .replace(/^Implementer\\b/i, "Patch author");
}

function isPatchAuthorWorkflow(workspace) {
  const templateId = workspace && workspace.run ? workspace.run.workflowTemplateId : "";
  return templateId === "self-development" || templateId === "coding-implementation" || templateId === "single-agent-coding";
}

function runningSessionLabel(session) {
  const objective = String(session.objective || "").trim();
  if (objective && /^(plan|planning|prepare|preparing|implement|implementing|verify|verifying|review|reviewing|run|running|summari[sz]e|summari[sz]ing)\\b/i.test(objective)) {
    return truncateMiddle(objective, 88);
  }
  const lead = session.role === "planner"
    ? "Planning"
    : session.role === "implementer" || session.role === "repairer"
      ? "Patch-authoring"
      : session.role === "verifier"
        ? "Verifying"
        : session.role === "reviewer"
          ? "Reviewing"
          : "Working";
  return objective ? lead + " " + truncateMiddle(objective, 72) : lead;
}

function currentSessionLiveTail(item, workspace) {
  const session = item && item.session ? item.session : {};
  if (session.status === "failed" || session.status === "blocked" || session.status === "canceled") {
    return "";
  }
  const runtimeStatus = agentWorkstreamRuntimeStatusForItem(item, workspace);
  if (runtimeStatus && runtimeStatus.detail) {
    return runtimeStatus.detail;
  }
  const queueLabel = workspaceQueuedActiveJobLabel(workspace, item && item.session);
  if (queueLabel) {
    return queueLabel;
  }
  const eventTail = latestSessionEventTail(item, workspace);
  if (eventTail) {
    return eventTail;
  }
  const latestModelCall = latestSessionModelCall(item);
  if (latestModelCall) {
    const status = String(latestModelCall.status || "");
    if (status === "running") {
      return modelCallActivityLabel(latestModelCall, item);
    }
    if (status === "failed") {
      return "Agent step failed" + (latestModelCall.error ? ": " + truncateMiddle(latestModelCall.error, 96) : "");
    }
    if (status === "completed" && latestModelCall.summary) {
      return String(latestModelCall.summary);
    }
  }
  const latestToolUse = latestSessionToolUse(item);
  if (latestToolUse) {
    return toolUseActivityLabel(latestToolUse);
  }
  return "";
}

function latestSessionEventTail(item, workspace) {
  const events = Array.isArray(item.eventStream) ? item.eventStream : [];
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index] || {};
    const payload = event.payload || {};
    if (event.type === "model.output" && typeof payload.text === "string" && payload.text.trim()) {
      if (/Model call still active after \\d+s; extending idle watchdog/i.test(payload.text)) {
        return countWorkspaceWorktreeChanges(workspace) > 0
          ? "Waiting on model finalization"
          : "Model call is still active";
      }
      return payload.text.trim();
    }
    if (event.type === "tool.called") {
      return toolUseActivityLabel({ tool: payload.tool, target: payload.target, status: "running", actionType: payload.actionType, detail: payload.detail });
    }
    if (event.type === "tool.completed") {
      return toolUseActivityLabel({ tool: payload.tool, target: payload.target, status: "completed", actionType: payload.actionType, detail: payload.detail });
    }
    if (event.type === "tool.failed") {
      return toolUseActivityLabel({ tool: payload.tool, target: payload.target, status: "failed", actionType: payload.actionType, detail: payload.detail || payload.error });
    }
    if (event.type === "tool.blocked") {
      return "Waiting for approval: " + String(payload.reason || payload.tool || "blocked tool");
    }
    if (event.type === "model.called") {
      return "Waiting on model response.";
    }
    if (event.type === "model.completed" && typeof payload.summary === "string") {
      return payload.summary;
    }
  }
  return "";
}

function modelCallActivityLabel(modelCall, item) {
  const promptKind = String(modelCall && modelCall.promptKind || "").toLowerCase();
  const session = item && item.session ? item.session : {};
  const role = String(session.role || "").toLowerCase();
  if (promptKind.indexOf("plan") >= 0 || role === "planner") {
    return "Planning work";
  }
  if (promptKind.indexOf("inspect") >= 0 || promptKind.indexOf("review") >= 0 || role === "reviewer") {
    return "Reviewing changes";
  }
  if (promptKind.indexOf("verify") >= 0 || promptKind.indexOf("verification") >= 0 || role === "verifier") {
    return "Checking changes";
  }
  if (promptKind.indexOf("coding") >= 0 || promptKind.indexOf("implementation") >= 0 || role === "coding-agent" || role === "implementer" || role === "repairer") {
    return "Drafting code changes";
  }
  return "Waiting on model response";
}

function sessionDisplayStatus(item, workspace) {
  const session = item && item.session ? item.session : {};
  const runtimeStatus = agentWorkstreamRuntimeStatusForItem(item, workspace);
  if (runtimeStatus && runtimeStatus.state) {
    if (runtimeStatus.state === "started") {
      return "running";
    }
    return runtimeStatus.state;
  }
  const queued = workspaceQueuedActiveJobLabel(workspace, session);
  if (queued) {
    return "queued";
  }
  return session.status || (item && item.progress && item.progress.statusLabel) || "queued";
}

function agentWorkstreamRuntimeStatusForRun(workspace) {
  const runId = workspace && workspace.run ? workspace.run.id || "" : "";
  if (!runId) {
    return null;
  }
  return commandCenterRuntimeStatus(findCommandCenterRun(runId), runId);
}

function agentWorkstreamRuntimeStatusForItem(item, workspace) {
  const session = item && item.session ? item.session : {};
  const runId = workspace && workspace.run ? workspace.run.id || "" : session.runId || "";
  const runtimeStatus = runId ? commandCenterRuntimeStatus(findCommandCenterRun(runId), runId) : null;
  if (!runtimeStatus) {
    return null;
  }
  if (runtimeStatus.taskSessionId) {
    return runtimeStatus.taskSessionId === session.id ? runtimeStatus : null;
  }
  if (sessionIsTerminal(session)) {
    return null;
  }
  const activeSessions = agentWorkstreamItems(workspace).filter(shouldShowAgentWorkstreamSession).filter(function(entry) {
    const entrySession = entry && entry.session ? entry.session : {};
    return !sessionIsTerminal(entrySession);
  });
  return activeSessions.length <= 1 ? runtimeStatus : null;
}

function workspaceQueuedActiveJobLabel(workspace, session) {
  if (sessionIsTerminal(session)) {
    return "";
  }
  const activeJob = workspace && workspace.summary ? workspace.summary.activeJob : null;
  const status = String(activeJob && activeJob.status || "");
  if (status === "pending") {
    return "Waiting for worker slot";
  }
  if (status === "retry_scheduled") {
    return "Waiting for retry";
  }
  return "";
}

function sessionIsTerminal(session) {
  const status = String(session && session.status || "");
  return status === "completed" || status === "failed" || status === "blocked" || status === "canceled";
}

function latestSessionToolUse(item) {
  const direct = Array.isArray(item && item.toolUses) ? item.toolUses : [];
  if (direct.length > 0) {
    return direct[direct.length - 1];
  }
  const events = Array.isArray(item && item.eventStream) ? item.eventStream : [];
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index] || {};
    const payload = event.payload || {};
    if (event.type === "tool.called" || event.type === "tool.completed" || event.type === "tool.failed") {
      const status = event.type === "tool.called" ? "running" : event.type === "tool.completed" ? "completed" : "failed";
      const toolUse = {
        tool: payload.tool,
        target: payload.target,
        status,
        actionType: payload.actionType,
        detail: payload.detail || payload.error
      };
      if (!isNoisySessionToolUse(toolUse)) {
        return toolUse;
      }
    }
    const toolUses = Array.isArray(payload.toolUses) ? payload.toolUses : [];
    if (toolUses.length > 0) {
      const toolUse = toolUses[toolUses.length - 1];
      if (!isNoisySessionToolUse(toolUse)) {
        return toolUse;
      }
    }
  }
  return null;
}

function isNoisySessionToolUse(toolUse) {
  const tool = String(toolUse && toolUse.tool || "");
  const target = String(toolUse && toolUse.target || "");
  if (tool === "workspace.read-artifact" && target.toLowerCase() === "work/proposed-edits.json") {
    return true;
  }
  return false;
}

function isNonBlockingMissingToolUse(toolUse) {
  return Boolean(missingFileProbeInfo(toolUse));
}

function missingFileProbeInfo(toolUse) {
  const tool = String(toolUse && toolUse.tool || "");
  const actionType = String(toolUse && toolUse.actionType || "");
  const target = String(toolUse && toolUse.target || "");
  const detail = String(toolUse && (toolUse.detail || toolUse.error) || "");
  if (!/\\b(no such file|enoent|not found|cannot find|could not find)\\b/i.test(detail)) {
    return null;
  }
  if (
    !isExpectedMissingFileProbeTool(tool, actionType) &&
    !isShellMissingFileProbe(tool, target) &&
    !isDiscoveryFallbackMissingFileProbe(toolUse)
  ) {
    return null;
  }
  return {
    target: shellMissingFileProbeTarget(target) || target || "requested file"
  };
}

function isExpectedMissingFileProbeTool(tool, actionType) {
  const normalizedTool = String(tool || "").toLowerCase();
  const toolWords = missingProbeToolWords(tool);
  const normalizedAction = String(actionType || "").toLowerCase();
  const directReadTools = [
    "artifact.read",
    "artifact.list",
    "artifact.exists",
    "file.exists",
    "filesystem.read",
    "filesystem.list",
    "filesystem.glob",
    "filesystem.stat",
    "filesystem:read",
    "filesystem:list",
    "filesystem:glob",
    "filesystem:stat",
    "file.read",
    "fs.exists",
    "fs.glob",
    "fs.list",
    "fs.read",
    "fs.stat",
    "path.exists",
    "path.stat",
    "repo.exists",
    "repo.glob",
    "repo.list",
    "repo.list-files",
    "repo.listfiles",
    "repo.read",
    "repo.read-file",
    "repo.read-text",
    "repo.readfile",
    "repo.readtext",
    "repo.search",
    "workspace.exists",
    "workspace.glob",
    "workspace.list-artifacts",
    "workspace.list-files",
    "workspace.listfiles",
    "workspace.read",
    "workspace.read-artifact",
    "workspace.read-file",
    "workspace.readfile",
    "workspace.readtext",
    "workspace.search",
    "workspace.stat"
  ];
  if (directReadTools.indexOf(normalizedTool) >= 0) {
    return true;
  }
  if (/\\b(read|list|inspect|discover|probe|exists|stat|glob|search)\\b/.test(normalizedAction)) {
    return true;
  }
  return /\\b(read|list|inspect|discover|probe|exists|stat|glob|search)\\b/.test(toolWords) &&
    /\\b(repo|workspace|artifact|file|files|filesystem|fs|path|directory|dir|tree)\\b/.test(toolWords);
}

function missingProbeToolWords(tool) {
  return String(tool || "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[.:_/-]+/g, " ")
    .toLowerCase();
}

function isDiscoveryFallbackMissingFileProbe(toolUse) {
  const tool = String(toolUse && toolUse.tool || "");
  const actionType = String(toolUse && toolUse.actionType || "");
  const target = String(toolUse && toolUse.target || "");
  const detail = String(toolUse && (toolUse.detail || toolUse.error) || "");
  const text = [tool, actionType, target, detail].join(" ").toLowerCase();
  if (!/\\b(discover|discovery|probe|optional|fallback|candidate|best-effort|best effort|if present|when present)\\b/.test(text)) {
    return false;
  }
  return isExpectedMissingFileProbeTool(tool, actionType) || isShellMissingFileProbe(tool, target);
}

function isShellMissingFileProbe(tool, target) {
  const normalizedTool = String(tool || "").toLowerCase();
  const command = String(target || "").trim();
  const shellTools = [
    "bash.exec",
    "command.run",
    "process.run",
    "repo.run-check",
    "runtime.exec",
    "shell.exec",
    "shell.run",
    "terminal.exec",
    "terminal.run"
  ];
  if (!command || shellTools.indexOf(normalizedTool) < 0) {
    return false;
  }
  if (/^(test\\s+-[efsrd]\\b|ls\\b|cat\\b|stat\\b|find\\b|fd\\b|rg\\b|grep\\b)/i.test(command)) {
    return true;
  }
  return /^(node|python3?|ruby)\\s+(?:-[ec]|--eval)\\b/i.test(command) &&
    /\\b(existsSync|accessSync|statSync|readFileSync|os\\.path\\.exists|Path\\(|File\\.exist\\?)\\b/.test(command);
}

function shellMissingFileProbeTarget(target) {
  const command = String(target || "").trim();
  if (!command) {
    return "";
  }
  const directMatch = command.match(/^(?:test\\s+-[efsrd]|ls|cat|stat|find|fd|rg|grep)\\s+(?:--\\s+)?(?:"([^"]+)"|'([^']+)'|([^\\s;&|]+))/i);
  if (directMatch) {
    return directMatch[1] || directMatch[2] || directMatch[3] || "";
  }
  const quotedPath = command.match(/["']([^"']+\\.[A-Za-z0-9_-]+)["']/);
  if (quotedPath) {
    return quotedPath[1] || "";
  }
  return "";
}

function toolUseActivityLabel(toolUse) {
  const tool = String(toolUse && toolUse.tool || "tool");
  const target = String(toolUse && toolUse.target || "");
  const detail = String(toolUse && toolUse.detail || "");
  const status = String(toolUse && toolUse.status || "");
  const suffix = target ? " " + compactToolTarget(target) : detail ? " " + detail : "";
  const done = status === "completed";
  const failed = status === "failed";
  const missingFileProbe = failed ? missingFileProbeInfo(toolUse) : null;
  if (missingFileProbe) {
    return "File not found: " + compactToolTarget(missingFileProbe.target);
  }
  if (tool === "repo.run-check" || tool.indexOf("code.run-") === 0 || tool === "code.lint" || tool === "code.format" || tool === "code.security-scan") {
    return (failed ? "Command failed" : done ? "Ran command" : "Running command") + suffix;
  }
  if (tool === "repo.read-text") {
    return (failed ? "Failed to read" : done ? "Inspected file" : "Inspecting file") + suffix;
  }
  if (tool === "repo.list-files") {
    return failed ? "Failed to inspect file tree" : done ? "Inspected file tree" : "Inspecting file tree";
  }
  if (tool === "workspace.gitStatus") {
    return failed ? "Could not check git status" : done ? "Checked git status" : "Checking git status";
  }
  if (tool === "workspace.gitDiff") {
    return failed ? "Could not inspect workspace changes" : done ? "Checked workspace changes" : "Checking workspace changes";
  }
  if (tool === "workspace.gitPlan") {
    return failed ? "Could not prepare git plan" : done ? "Prepared git plan" : "Preparing git plan";
  }
  if (tool === "workspace.readFile") {
    return (failed ? "Could not read file" : done ? "Read file" : "Reading file") + suffix;
  }
  if (tool === "repo.write-text") {
    return (failed ? "Failed to edit file" : done ? "Edited file" : "Editing file") + suffix;
  }
  if (tool === "workspace.write-artifact" || tool === "artifact.write" || tool === "artifact.append") {
    return (failed ? "Failed to write artifact" : done ? "Wrote artifact" : "Writing artifact") + suffix;
  }
  if (tool === "workspace.read-artifact") {
    return (failed ? "Failed to read artifact" : done ? "Read artifact" : "Reading artifact") + suffix;
  }
  if (tool === "artifact.read") {
    return (failed ? "Failed to read artifact" : done ? "Read artifact" : "Reading artifact") + suffix;
  }
  if (tool === "runtime.verify-local-app") {
    return failed ? "Runtime verification failed" : done ? "Runtime verification completed" : "Verifying local runtime";
  }
  if (tool === "browser.capture-page") {
    return failed ? "Browser inspection failed" : done ? "Browser inspection completed" : "Inspecting browser page";
  }
  if (tool === "code.generate-patch") {
    return failed ? "Patch preparation failed" : done ? "Prepared patch" : "Preparing patch";
  }
  return (failed ? "Failed " : done ? "Finished " : "Using ") + tool + (target ? " on " + compactToolTarget(target) : "");
}

function compactToolTarget(target) {
  const value = String(target || "");
  if (!value) {
    return "";
  }
  if (value.length <= 72) {
    return value;
  }
  const parts = value.split("/");
  return parts.length > 1 ? ".../" + parts.slice(-2).join("/") : truncateMiddle(value, 72);
}

function truncateMiddle(value, maxLength) {
  const text = String(value || "");
  if (text.length <= maxLength) {
    return text;
  }
  return text.slice(0, Math.max(0, maxLength - 1)).trimEnd() + "...";
}

function assignedSessionModelLabel(item, workspace) {
  const assigned = assignedSessionModelParts(item, workspace);
  if (assigned.provider && assigned.model) {
    return assigned.provider + " / " + assigned.model;
  }
  return assigned.model || assigned.provider || "model pending";
}

function assignedSessionModelParts(item, workspace) {
  const latestModelCall = latestSessionModelCall(item);
  const profile = item.profileRegistryEntry || {};
  const run = workspace && workspace.run ? workspace.run : {};
  const provider = latestModelCall && latestModelCall.provider
    ? latestModelCall.provider
    : profile.provider || run.workerProvider || "";
  const model = latestModelCall && latestModelCall.model
    ? displaySessionModelForRun(run, provider, latestModelCall.model)
    : profile.model || run.workerModel || "";
  return { provider, model };
}

function displaySessionModelForRun(run, provider, model) {
  const configuredModel = String(run && run.workerModel || "").trim();
  const observedModel = String(model || "").trim();
  if (
    configuredModel &&
    String(run && run.workerProvider || "") === String(provider || "") &&
    sessionModelLabelsEquivalent(configuredModel, observedModel)
  ) {
    return configuredModel;
  }
  return observedModel;
}

function sessionModelLabelsEquivalent(left, right) {
  if (left === right) {
    return true;
  }
  const leftBase = left.endsWith("-cloud") ? left.slice(0, -"-cloud".length) : left;
  const rightBase = right.endsWith("-cloud") ? right.slice(0, -"-cloud".length) : right;
  return leftBase === rightBase;
}

function latestSessionModelCall(item) {
  if (Array.isArray(item.modelCalls) && item.modelCalls.length > 0) {
    return item.modelCalls[item.modelCalls.length - 1];
  }
  const events = Array.isArray(item && item.eventStream) ? item.eventStream : [];
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index] || {};
    const payload = event.payload || {};
    if (event.type === "model.called") {
      return Object.assign({}, payload, { status: "running" });
    }
    if (event.type === "model.completed") {
      return Object.assign({}, payload, { status: "completed" });
    }
    if (event.type === "model.failed") {
      return Object.assign({}, payload, { status: "failed" });
    }
  }
  return null;
}

function sessionFilesLabel(session) {
  const paths = Array.isArray(session.artifactPaths) ? session.artifactPaths.filter(Boolean) : [];
  if (paths.length === 0) {
    return "";
  }
  const first = paths[0].split("/").pop() || paths[0];
  return paths.length === 1 ? first : first + " +" + String(paths.length - 1);
}

function countAgentSessionFiles(sessions) {
  const paths = new Set();
  sessions.forEach(function(item) {
    const session = item.session || {};
    (Array.isArray(session.artifactPaths) ? session.artifactPaths : []).forEach(function(pathname) {
      if (pathname) {
        paths.add(pathname);
      }
    });
  });
  return paths.size;
}

function handleChatClick(event) {
  const conversationDetailSummary = event.target.closest("#chat-log details[data-conversation-detail-id] > summary");
  if (conversationDetailSummary) {
    window.setTimeout(function() {
      rememberOpenConversationDetails();
      rememberOpenRuntimeEventDetails();
    }, 0);
  }
  const runtimeDetail = event.target.closest(".runtime-event-detail summary");
  if (runtimeDetail) {
    window.setTimeout(function() {
      rememberOpenRuntimeEventDetails();
    }, 0);
    return;
  }
  const queueSteer = event.target.closest("[data-chat-queue-steer-id]");
  if (queueSteer) {
    void steerQueuedCoordinatorChatMessage(queueSteer.dataset.chatQueueSteerId || "");
    return;
  }
  const queueDelete = event.target.closest("[data-chat-queue-delete-id]");
  if (queueDelete) {
    deleteQueuedCoordinatorChatMessage(queueDelete.dataset.chatQueueDeleteId || "");
    return;
  }
  const planningComposerChoice = event.target.closest("[data-planning-composer-choice]");
  if (planningComposerChoice) {
    shellState.chat.planningWriteIn = null;
    submitPlanningInterviewChoice(planningComposerChoice.dataset.planningComposerChoice || "");
    return;
  }
  const planningComposerWriteIn = event.target.closest("[data-planning-composer-write-in]");
  if (planningComposerWriteIn) {
    showPlanningComposerWriteIn(planningComposerWriteIn.dataset.planningComposerWriteIn || "Planning choice");
    return;
  }
  const planningComposerSubmit = event.target.closest("[data-planning-composer-submit]");
  if (planningComposerSubmit) {
    submitPlanningComposerWriteIn(planningComposerSubmit.dataset.planningComposerSubmit || "Planning choice");
    return;
  }
  const planningComposerCancel = event.target.closest("[data-planning-composer-cancel]");
  if (planningComposerCancel) {
    shellState.chat.planningWriteIn = null;
    renderPlanningInterviewComposer();
    return;
  }
  const planningChoice = event.target.closest("[data-planning-interview-choice]");
  if (planningChoice) {
    submitPlanningInterviewChoice(planningChoice.dataset.planningInterviewChoice || "");
    return;
  }
  const planningWriteIn = event.target.closest("[data-planning-interview-write-in]");
  if (planningWriteIn) {
    fillPlanningInterviewWriteIn(planningWriteIn.dataset.planningInterviewWriteIn || "");
    return;
  }
  const userCopyButton = event.target.closest("[data-user-message-copy]");
  if (userCopyButton) {
    void copyUserMessage(userCopyButton.dataset.userMessageCopy || "", userCopyButton);
    return;
  }
  const userEditButton = event.target.closest("[data-user-message-edit]");
  if (userEditButton) {
    startUserMessageEdit(userEditButton.dataset.userMessageEdit || "");
    return;
  }
  const userEditCancel = event.target.closest("[data-user-message-edit-cancel]");
  if (userEditCancel) {
    cancelUserMessageEdit();
    return;
  }
  const researchPanelToggle = event.target.closest("[data-research-panel-toggle]");
  if (researchPanelToggle) {
    toggleResearchPanel(researchPanelToggle.dataset.researchPanelToggle || "");
    return;
  }
  const researchAddSourcesButton = event.target.closest("[data-research-add-sources]");
  if (researchAddSourcesButton) {
    const fileInput = document.getElementById("chat-file-input");
    if (fileInput) {
      fileInput.click();
    }
    return;
  }
  const researchQuestionButton = event.target.closest("[data-research-question]");
  if (researchQuestionButton) {
    const input = document.getElementById("chat-input");
    const form = document.getElementById("chat-form");
    if (input) {
      input.value = researchQuestionButton.dataset.researchQuestion || "";
      autosizeInput({ target: input });
      input.focus();
      if (form && input.value.trim()) {
        form.requestSubmit();
      }
    }
    return;
  }
  const researchSourceSelect = event.target.closest("[data-research-source-select]");
  if (researchSourceSelect) {
    setResearchSourceSelected(researchSourceSelect.dataset.researchSourceSelect || "", researchSourceSelect.checked);
    renderChat();
    return;
  }
  const researchSourceRemove = event.target.closest("[data-research-source-remove]");
  if (researchSourceRemove) {
    removeResearchSource(researchSourceRemove.dataset.researchSourceRemove || "");
    return;
  }
  const researchSourceAccept = event.target.closest("[data-research-source-accept]");
  if (researchSourceAccept) {
    acceptResearchSourceCandidate(researchSourceAccept.dataset.researchSourceAccept || "");
    return;
  }
  const researchSourceDismiss = event.target.closest("[data-research-source-dismiss]");
  if (researchSourceDismiss) {
    dismissResearchSourceCandidate(researchSourceDismiss.dataset.researchSourceDismiss || "");
    return;
  }
  const researchSourcePreview = event.target.closest("[data-research-source-preview]");
  if (researchSourcePreview) {
    void openResearchSourceCandidate(researchSourcePreview.dataset.researchSourcePreview || "");
    return;
  }
  const researchSourceOpen = event.target.closest("[data-research-source-open]");
  if (researchSourceOpen) {
    event.preventDefault();
    event.stopPropagation();
    void openQueuedResearchSource(researchSourceOpen.dataset.researchSourceOpen || "");
    return;
  }
  if (event.target.closest(".research-source-check")) {
    return;
  }
  const researchSourceCandidate = event.target.closest("[data-research-source-candidate-id]");
  if (researchSourceCandidate) {
    void openResearchSourceCandidate(researchSourceCandidate.dataset.researchSourceCandidateId || "");
    return;
  }
  const researchQueuedSource = event.target.closest("[data-research-source-id]");
  if (researchQueuedSource) {
    void openQueuedResearchSource(researchQueuedSource.dataset.researchSourceId || "");
    return;
  }
  const researchProcessSources = event.target.closest("[data-research-process-sources]");
  if (researchProcessSources) {
    if (researchProcessSources.disabled) {
      return;
    }
    void processSelectedResearchSources(researchProcessSources);
    return;
  }
  const researchStudioTool = event.target.closest("[data-research-studio-tool]");
  if (researchStudioTool) {
    void createResearchStudioAsset(researchStudioTool.dataset.researchStudioTool || "", researchStudioTool);
    return;
  }
  const researchSaveNote = event.target.closest("[data-research-save-note]");
  if (researchSaveNote) {
    void saveResearchNoteFromDraft(researchSaveNote.dataset.researchSaveNote || "", researchSaveNote);
    return;
  }
  const researchConversationNote = event.target.closest("[data-research-conversation-note]");
  if (researchConversationNote) {
    openResearchConversationNotePanel(researchConversationNote.dataset.researchConversationNote || "");
    return;
  }
  const researchCitation = event.target.closest("a[href^='artifact:']");
  if (researchCitation) {
    event.preventDefault();
    const session = shellState.conversation && shellState.conversation.session ? shellState.conversation.session : findConversationSession(shellState.conversationId);
    const artifactHref = researchCitation.getAttribute("href") || "";
    const artifactPath = researchArtifactPathFromHref(artifactHref);
    const pageNumber = researchArtifactPageFromHref(artifactHref);
    const message = researchCitation.closest("[data-message-event-id]");
    const runId = resolveArtifactLinkRunId(message ? message.dataset.messageEventId || "" : "", artifactPath) || researchProjectRunId(session);
    void openArtifactPanel(runId, artifactPath, { pageNumber });
    return;
  }
  const researchStartButton = event.target.closest("[data-research-project-start]");
  if (researchStartButton) {
    void startResearchProjectRun(researchStartButton.dataset.researchProjectStart || "");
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
  const fileChangeButton = event.target.closest("[data-file-change-run-id]");
  if (fileChangeButton) {
    event.preventDefault();
    event.stopPropagation();
    void openFileChangePanel(
      fileChangeButton.dataset.fileChangeRunId || "",
      fileChangeButton.dataset.fileChangePath || "",
      fileChangeButton.dataset.fileChangeStatus || "proposed",
      fileChangeButton.dataset.fileChangeView || "file"
    );
    return;
  }
  const taskSessionButton = event.target.closest("[data-task-session-id]");
  if (taskSessionButton) {
    void openTaskSessionPanel(taskSessionButton.dataset.taskSessionId || "");
    return;
  }
  const artifactButton = event.target.closest("[data-artifact-run-id]");
  if (artifactButton) {
    void openArtifactPanel(artifactButton.dataset.artifactRunId || "", artifactButton.dataset.artifactPath || "", {
      displayTitle: artifactButton.dataset.artifactDisplayTitle || ""
    });
    return;
  }
  const conversationArtifactButton = event.target.closest("[data-conversation-artifact-path]");
  if (conversationArtifactButton) {
    void openConversationArtifactPanel(conversationArtifactButton.dataset.conversationArtifactPath || "");
    return;
  }
  const inspectorButton = event.target.closest("[data-open-inspector-run-id]");
  if (inspectorButton) {
    void openRunPanel(inspectorButton.dataset.openInspectorRunId || "");
  }
}

function submitPlanningInterviewChoice(content) {
  const input = document.getElementById("chat-input");
  const form = document.getElementById("chat-form");
  if (!input || !form || !content) {
    return;
  }
  shellState.chat.planningWriteIn = null;
  input.value = content;
  autosizeInput({ target: input });
  form.requestSubmit();
}

function resolveArtifactLinkRunId(eventId, artifactPath) {
  if (!artifactPath) {
    return "";
  }
  const events = shellState.conversation && Array.isArray(shellState.conversation.events) ? shellState.conversation.events : [];
  const event = events.find(function(candidate) {
    return candidate && candidate.id === eventId;
  });
  const metadata = event && event.metadata && typeof event.metadata === "object" ? event.metadata : {};
  const plan = metadata.coordinatorActionPlan && typeof metadata.coordinatorActionPlan === "object" ? metadata.coordinatorActionPlan : {};
  const references = plan.references && typeof plan.references === "object" ? plan.references : {};
  const candidateRunIds = [];
  if (Array.isArray(references.runIds)) {
    references.runIds.forEach(function(runId) {
      if (typeof runId === "string" && runId) {
        candidateRunIds.push(runId);
      }
    });
  }
  if (event && event.runId) {
    candidateRunIds.push(event.runId);
    candidateRunIds.push(conversationDisplayRunId(event.runId));
  }
  conversationRunIdsForSession(shellState.conversation).forEach(function(runId) {
    candidateRunIds.push(runId);
    candidateRunIds.push(conversationDisplayRunId(runId));
  });
  const session = shellState.conversation && shellState.conversation.session ? shellState.conversation.session : null;
  if (session && session.activeRunId) {
    candidateRunIds.push(session.activeRunId);
    candidateRunIds.push(conversationDisplayRunId(session.activeRunId));
  }
  const uniqueRunIds = Array.from(new Set(candidateRunIds.filter(Boolean)));
  const matchingRunId = uniqueRunIds.find(function(runId) {
    const workspace = shellState.workspaceByRunId[runId];
    const index = workspace && workspace.artifacts && Array.isArray(workspace.artifacts.index) ? workspace.artifacts.index : [];
    return index.some(function(artifact) {
      return artifact && artifact.path === artifactPath;
    });
  });
  return matchingRunId || uniqueRunIds[0] || "";
}

function showPlanningComposerWriteIn(header) {
  const event = activePlanningInterviewEvent();
  if (!event) {
    return;
  }
  const normalizedHeader = header || "Planning choice";
  shellState.chat.planningWriteIn = {
    conversationId: shellState.conversationId || "",
    eventId: event.id || "",
    header: normalizedHeader,
    draft: ""
  };
  renderPlanningInterviewComposer();
  const textarea = document.querySelector("#planning-interview-composer [data-planning-composer-text]");
  if (textarea) {
    textarea.focus();
  }
}

function planningInterviewWriteInHtml(header, draft) {
  return "<div class='planning-interview-write-in-panel'>" +
    "<header><span>Planning interview</span><strong>" + escapeHtml(header || "Planning choice") + "</strong><p>Type a custom answer for this question.</p></header>" +
    "<textarea data-planning-composer-text rows='3' placeholder='Write your answer...'>" + escapeHtml(draft || "") + "</textarea>" +
    "<div class='planning-interview-write-in-actions'>" +
      "<button type='button' data-planning-composer-cancel='true'>Back</button>" +
      "<button type='button' data-planning-composer-submit='" + escapeAttr(header || "Planning choice") + "'>Send answer</button>" +
    "</div>" +
  "</div>";
}

function submitPlanningComposerWriteIn(header) {
  const target = document.getElementById("planning-interview-composer");
  const textarea = target ? target.querySelector("[data-planning-composer-text]") : null;
  const value = textarea ? String(textarea.value || "").trim() : "";
  if (!value) {
    if (textarea) {
      textarea.focus();
    }
    return;
  }
  shellState.chat.planningWriteIn = null;
  submitPlanningInterviewChoice("Planning answer - " + (header || "Planning choice") + ": " + value);
}

function fillPlanningInterviewWriteIn(prefix) {
  const input = document.getElementById("chat-input");
  if (!input) {
    return;
  }
  input.value = prefix || "";
  autosizeInput({ target: input });
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
}

function userMessageContentForEvent(eventId) {
  const inline = document.querySelector("[data-user-message-content='" + cssEscapeAttr(eventId || "") + "']");
  if (inline) {
    return String(inline.value || inline.textContent || "");
  }
  const events = shellState.conversation && Array.isArray(shellState.conversation.events) ? shellState.conversation.events : [];
  const event = events.find(function(item) {
    return item && item.id === eventId;
  });
  return event ? conversationEventDisplayContent(event) : "";
}

async function copyUserMessage(eventId, button) {
  const content = userMessageContentForEvent(eventId);
  if (!content) {
    return;
  }
  let copied = false;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    copied = await navigator.clipboard.writeText(content).then(function() {
      return true;
    }).catch(function() {
      return false;
    });
  }
  if (!copied) {
    const textarea = document.createElement("textarea");
    textarea.value = content;
    textarea.setAttribute("readonly", "true");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    copied = document.execCommand("copy");
    textarea.remove();
  }
  if (copied && button) {
    showUserMessageCopyFeedback(button);
  }
}

function showUserMessageCopyFeedback(button) {
  if (button.copyFeedbackTimer) {
    window.clearTimeout(button.copyFeedbackTimer);
    button.copyFeedbackTimer = null;
  }
  const restore = function() {
    button.classList.remove("copied");
    button.setAttribute("aria-label", "Copy message");
    button.title = "Copy";
    if (button.copyFeedbackTimer) {
      window.clearTimeout(button.copyFeedbackTimer);
      button.copyFeedbackTimer = null;
    }
  };
  button.classList.remove("copied");
  void button.offsetWidth;
  button.classList.add("copied");
  button.setAttribute("aria-label", "Copied message");
  button.title = "Copied";
  button.addEventListener("animationend", restore, { once: true });
  button.copyFeedbackTimer = window.setTimeout(restore, 900);
}

function startUserMessageEdit(eventId) {
  const content = userMessageContentForEvent(eventId);
  if (!eventId || !content) {
    return;
  }
  shellState.chat.editingEventId = "";
  shellState.chat.editingDraft = "";
  const input = document.getElementById("chat-input");
  if (input) {
    input.value = content;
    autosizeInput({ target: input });
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }
}

function cancelUserMessageEdit() {
  shellState.chat.editingEventId = "";
  shellState.chat.editingDraft = "";
  renderChat();
}

function submitUserMessageEditForm(form) {
  const textarea = form ? form.querySelector("textarea[name='message']") : null;
  const content = textarea ? String(textarea.value || "").trim() : "";
  if (!content) {
    return;
  }
  shellState.chat.editingEventId = "";
  shellState.chat.editingDraft = "";
  const input = document.getElementById("chat-input");
  const chatForm = document.getElementById("chat-form");
  if (input && chatForm) {
    input.value = content;
    autosizeInput({ target: input });
    chatForm.requestSubmit();
  }
}

async function startResearchProjectRun(kind) {
  const session = shellState.conversation && shellState.conversation.session
    ? shellState.conversation.session
    : findConversationSession(shellState.conversationId);
  if (!session || !shellState.conversationId) {
    return;
  }
  const projectPath = conversationProjectPath(session);
  const projectName = conversationProjectName(session);
  const requestKind = "research-corpus";
  const goal = "Create an initial cited research memo for " + projectName + ". Summarize the available project material, list source gaps, and preserve citations to the evidence artifacts. Every factual claim must include inline markdown citations to readable artifacts using artifact: links, for example [source](artifact:research/evidence.md). Include three grounded follow-up questions a user can click to continue.";
  try {
    const created = await shellRequest("/runs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        workflowTemplateId: "research-memo",
        goal,
        repoPath: projectPath,
        verifier: {
          command: ["node", "-e", "process.exit(0)"]
        },
        requestExternalWrite: false
      })
    });
    const run = created && created.run ? created.run : created;
    const runId = run && run.id ? run.id : "";
    if (!runId) {
      throw new Error("Research run was created without a run id.");
    }
    await shellRequest("/coordinator/conversations/" + encodeURIComponent(shellState.conversationId), {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ activeRunId: runId })
    });
    await shellRequest("/coordinator/conversations/" + encodeURIComponent(shellState.conversationId) + "/events", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        source: "coordinator",
        type: "run-link",
        content: "Starting the initial cited research memo.",
        runId,
        metadata: {
          action: "research-project-start",
          projectKind: requestKind
        }
      })
    });
    await refreshShellState();
  } catch (error) {
    renderSystemMessage(error.message || "Unable to start the research run.");
  }
}

async function decideInlineApproval(approvalId, decision, sourceElement) {
  if (!approvalId || (decision !== "approve" && decision !== "reject")) {
    return;
  }
  const inFlightKey = approvalId + ":" + decision;
  if (shellState.approvalDecisionsInFlight.has(inFlightKey)) {
    return;
  }
  shellState.approvalDecisionsInFlight.add(inFlightKey);
  const approvalCard = sourceElement ? sourceElement.closest(".run-approval-inline[data-approval-run-id]") : null;
  const buttons = approvalCard ? Array.from(approvalCard.querySelectorAll("[data-approval-decision]")) : [];
  buttons.forEach(function(button) {
    button.disabled = true;
    button.dataset.approvalProcessing = "true";
  });
  renderPendingCoordinatorMessage(decision === "approve" ? "Processing approval" : "Processing rejection");
  try {
    const noteInput = approvalCard ? approvalCard.querySelector("[data-approval-note]") : null;
    const reviewerNote = noteInput && typeof noteInput.value === "string" && noteInput.value.trim()
      ? noteInput.value.trim()
      : decision === "approve"
        ? "Approved from conversation."
        : "Rejected from conversation.";
    const body = decision === "approve"
      ? {
          actorType: "human",
          reviewedEvidence: true,
          reviewedHashes: true,
          reviewedPolicyClass: true,
          reviewerNote
        }
      : {
          actorType: "human",
          reviewerNote
        };
    await shellRequest("/approvals/" + encodeURIComponent(approvalId) + "/" + decision, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    if (approvalCard) {
      approvalCard.innerHTML = "<span>" + escapeHtml(decision === "approve" ? "Approval received" : "Rejection submitted") + "</span><p class='muted'>" + escapeHtml(decision === "approve" ? "The approved action is resuming now. The agent will continue completing the run." : "Refreshing the run and loading retry options.") + "</p>";
    }
    await refreshShellState();
    const runId = approvalCard ? approvalCard.dataset.approvalRunId || "" : "";
    if (sourceElement && sourceElement.closest("#artifact-panel") && runId) {
      await openRunPanel(runId);
    }
    if (sourceElement && sourceElement.closest("#notifications-feed")) {
      renderNotificationsView();
    }
    if (sourceElement && sourceElement.closest("#workflow-run-overlay")) {
      await syncActiveWorkflowRuntimeFromServer();
      refreshOpenWorkflowRunOverlay();
      renderSettingsDetail();
    }
  } catch (error) {
    const message = error.message || "Approval decision failed.";
    if (/already been decided as approved/i.test(message) && decision === "approve") {
      await refreshShellState();
      const runId = approvalCard ? approvalCard.dataset.approvalRunId || "" : "";
      if (sourceElement && sourceElement.closest("#artifact-panel") && runId) {
        await openRunPanel(runId);
      }
      if (sourceElement && sourceElement.closest("#notifications-feed")) {
        renderNotificationsView();
      }
      return;
    }
    if (/already been decided as rejected/i.test(message) && decision === "reject") {
      await refreshShellState();
      const runId = approvalCard ? approvalCard.dataset.approvalRunId || "" : "";
      if (sourceElement && sourceElement.closest("#artifact-panel") && runId) {
        await openRunPanel(runId);
      }
      if (sourceElement && sourceElement.closest("#notifications-feed")) {
        renderNotificationsView();
      }
      return;
    }
    clearPendingCoordinatorMessage();
    buttons.forEach(function(button) {
      button.disabled = false;
      delete button.dataset.approvalProcessing;
    });
    renderSystemMessage(message);
  } finally {
    shellState.approvalDecisionsInFlight.delete(inFlightKey);
  }
}

function findRunFeedback(runId) {
  const row = findCommandCenterRun(runId);
  if (row) {
    return row.humanFeedback;
  }
  const workspace = shellState.workspaceByRunId[runId];
  if (!workspace) {
    return null;
  }
  const progress = workspace.progress && workspace.progress.taskSessions ? workspace.progress.taskSessions : {};
  const report = workspace.latestCoordinatorReport || {};
  const linkedArtifacts = workspace.artifacts && Array.isArray(workspace.artifacts.index) ? workspace.artifacts.index : [];
  const artifactSummary = linkedArtifacts.length > 0
    ? " Produced " + String(linkedArtifacts.length) + " agent artifact" + (linkedArtifacts.length === 1 ? "" : "s") + "."
    : "";
  return {
    summary: workspace.run && workspace.run.status === "completed"
      ? "Run completed." + artifactSummary
      : String(progress.completed || 0) + "/" + String(progress.total || 0) + " task sessions " + (workspace.run && workspace.run.status || "tracked") + "." + artifactSummary,
    nextAction: report.recommendedNextAction || "Open the run workspace for full trace detail.",
    artifactLinks: linkedArtifacts.filter(function(artifact) {
      return artifact.purpose === "final" || artifact.purpose === "coordinator" || artifact.path === "work/proposed-edits.json";
    }).slice(0, 5)
  };
}

function findCommandCenterRun(runId) {
  const rows = shellState.commandCenter && shellState.commandCenter.activeRuns ? shellState.commandCenter.activeRuns : [];
  return rows.find(function(item) {
    return item.run && item.run.id === runId;
  });
}

function renderOptimisticUserMessage(content, attachments) {
  const log = document.getElementById("chat-log");
  const target = log ? log.querySelector(".research-center-scroll") || log : null;
  if (!target) {
    return;
  }
  const attachmentHtml = attachments && attachments.length > 0
    ? "<div class='message-attachments'>" + attachments.map(function(file) {
      return "<span>" + escapeHtml(file.name) + " · " + escapeHtml(formatBytes(file.size)) + "</span>";
    }).join("") + "</div>"
    : "";
  target.insertAdjacentHTML("beforeend", "<article class='message user'><div class='message-body'>" + escapeHtml(content) + "</div>" + attachmentHtml + "</article>");
  target.scrollTop = target.scrollHeight;
}

function renderPendingCoordinatorMessage(label) {
  clearPendingCoordinatorMessage();
  const log = document.getElementById("chat-log");
  if (!log) {
    return;
  }
  const target = log.querySelector(".research-center-scroll") || log;
  target.insertAdjacentHTML("beforeend", "<article class='message agent system pending' data-pending-coordinator='true'><div class='message-body'>" + thinkingDotsHtml(label || "Thinking") + "</div></article>");
  target.scrollTop = target.scrollHeight;
}

function clearPendingCoordinatorMessage() {
  const log = document.getElementById("chat-log");
  if (!log) {
    return;
  }
  log.querySelectorAll("[data-pending-coordinator]").forEach(function(node) {
    node.remove();
  });
}

function thinkingDotsHtml(label) {
  return "<span class='thinking-indicator'><span>" + escapeHtml(label) + "</span><i></i><i></i><i></i></span>";
}

function renderSystemMessage(content) {
  const log = document.getElementById("chat-log");
  const target = log ? log.querySelector(".research-center-scroll") || log : null;
  if (!target) {
    return;
  }
  if (target !== log && target.classList.contains("research-center-scroll")) {
    renderTransientSystemNotice(content);
    return;
  }
  const shouldStickToBottom = target === log ? isChatScrolledNearBottom(log) : isScrollableNearBottom(target);
  target.insertAdjacentHTML("beforeend", "<article class='message agent system'><div class='message-body'>" + escapeHtml(content) + "</div></article>");
  if (shouldStickToBottom) {
    target.scrollTop = target.scrollHeight;
  }
}

function renderTransientSystemNotice(content) {
  let stack = document.getElementById("dashboard-system-notices");
  if (!stack) {
    stack = document.createElement("div");
    stack.id = "dashboard-system-notices";
    stack.className = "dashboard-system-notices";
    stack.setAttribute("role", "status");
    stack.setAttribute("aria-live", "polite");
    document.body.appendChild(stack);
  }
  const notice = document.createElement("div");
  notice.className = "dashboard-system-notice";
  notice.textContent = String(content || "");
  stack.appendChild(notice);
  window.setTimeout(function() {
    notice.classList.add("closing");
    window.setTimeout(function() {
      notice.remove();
      if (stack && stack.children.length === 0) {
        stack.remove();
      }
    }, 180);
  }, 5200);
}
`;
