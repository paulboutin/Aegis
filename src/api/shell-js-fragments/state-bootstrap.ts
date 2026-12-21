export const SHELL_STATE_BOOTSTRAP_JS = `
const SHELL_CONVERSATION_CACHE_LIMIT = 24;

const shellState = {
  view: loadStoredShellView(),
  navCollapsed: localStorage.getItem("agentHarnessShellNavCollapsed") === "1",
  authToken: localStorage.getItem("agentHarnessToken") || "",
  conversationId: loadInitialShellConversationId(),
  activeProjectPath: localStorage.getItem("agentHarnessShellProjectPath") || "",
  projectNamesByPath: loadStoredProjectNames(),
  projectKindsByPath: loadStoredProjectKinds(),
  projectPaths: loadStoredStringList("agentHarnessProjects"),
  projectContextByPath: {},
  seenProjectContextKeysByPath: loadStoredStringMap("agentHarnessSeenProjectContextKeys"),
  pinnedProjectPaths: loadStoredStringList("agentHarnessPinnedProjects"),
  hiddenProjectPaths: loadStoredStringList("agentHarnessHiddenProjects"),
  collapsedProjectPaths: loadStoredStringList("agentHarnessCollapsedProjects"),
  pinnedConversationIds: loadStoredStringList("agentHarnessPinnedConversations"),
  seenTerminalRunIds: loadStoredStringList("agentHarnessSeenTerminalRuns"),
  projectRename: {
    path: "",
    draft: ""
  },
  openProjectMenuPath: "",
  conversations: [],
  conversation: null,
  conversationCacheById: {},
  conversationCacheOrder: [],
  activeSessionCreateKey: "",
  sessionCreateInFlightByKey: {},
  coordinatorTurnsByConversationId: {},
  runtimeEventsByConversationId: {},
  commandCenter: null,
  approvalQueue: null,
  notificationInbox: null,
  controlPlaneStatus: null,
  supportRefreshInFlight: null,
  artifactIndexByRunId: {},
  artifactContentCacheByKey: {},
  artifactContentCacheOrder: [],
  workspaceByRunId: {},
  missingRunIds: [],
  primaryResultByRunId: {},
  taskSessionDetailsById: {},
  coordinatorProfile: null,
  projectPickerOpen: false,
  projectPickerAction: "",
  settings: {
    activeCardId: "",
    preferences: loadStoredSettingsPreferences(),
    draft: null,
    savedSnapshot: "",
    lastSavedAt: "",
    workflowBuilder: {
      templates: [],
      library: [],
      view: "list",
      activeWorkflowId: "",
      selectedNodeId: "",
      selectedNodeIds: [],
      draggingPaletteId: "",
      actionPickerOpen: false,
      insertAfterNodeId: "",
      insertBeforeNodeId: "",
      replaceNodeId: "",
      pendingConnectorFromNodeId: "",
      pendingConnectorFromPortSide: "",
      connectorDrag: null,
      suppressWorkflowClick: false,
      workflowContextMenu: null,
      actionPickerCanvasPoint: null,
      actionPickerLooseNode: false,
      canvasZoom: 1,
      canvasPan: null,
      spacePanActive: false,
      connectorRewireDrag: null,
      actionPickerMode: "step",
      actionPickerPort: "",
      actionPickerNodeId: "",
      actionPickerPosition: null,
      actionPickerDrag: null,
      selectedConnectorIndex: "",
      expandedInternalNodeId: "",
      settingsPanelAttachment: "",
      activeToolbarPanel: "",
      lastToolbarPanel: "operations",
      toolbarPanelPinned: localStorage.getItem("agentHarnessWorkflowToolbarPinned") === "1",
      toolbarPanelWidth: Number(localStorage.getItem("agentHarnessWorkflowToolbarWidth") || "360"),
      operationsRefreshTimer: null,
      operationsLastPollAt: 0,
      operationsRunId: "",
      operationsWorkflowId: "",
      operationsRunSnapshot: "",
      runOverlayPosition: null,
      parkedWorkflowDraft: null,
      parkedWorkflowSavedSnapshot: "",
      parkedWorkflowLastSavedAt: "",
      parkedWorkflowActiveWorkflowId: "",
      nodeClipboard: null,
      recentActionIds: [],
      actionPickerSearch: "",
      settingsPanelOpen: false,
      nextNodeOrdinal: 0,
      nodeDrag: null,
      selectionBox: null,
      helperIntroDrag: null,
      pendingDeleteWorkflowId: "",
      testResult: null,
      testRunning: false,
      testResultStale: false,
      selectedTestNodeId: "",
      testRunView: "graph",
      testDetailsOpen: false,
      assistMessages: [],
      assistWorkflowId: "",
      assistRunning: false,
      assistProgressTimer: null,
      repairRunningRunId: "",
      lastAssistBeforeDraft: null,
      lastAssistAfterDraft: null,
      recognition: null,
      renamingWorkflowName: false
    },
    connectors: {
      activeConnectorId: "",
      pendingRevokeAccountId: ""
    },
    secrets: {
      records: null,
      statuses: null,
      kindFilter: "all",
      providerFilter: "all",
      editingSecretId: "",
      pendingDeleteSecretId: "",
      statusMessage: ""
    },
    automations: {
      records: null,
      detailsById: {},
      previewsById: {},
      selectedAutomationId: "",
      selectedTemplateId: "daily-git-standup",
      statusFilter: "all",
      templateCategory: "status",
      customEditorOpen: false,
      statusMessage: ""
    },
    audio: {
      sessions: null,
      selectedProviderId: "openai-realtime",
      statusMessage: ""
    },
    memoryRecords: {
      records: null,
      statusFilter: "active",
      statusMessage: ""
    },
    agents: {
      selectedProfileId: "",
      creatingNew: false,
      search: "",
      filters: {}
    },
    models: null,
    capabilities: {
      activeTab: "tools",
      selectedIds: {},
      search: "",
      filters: {}
    }
  },
  settingsCatalogs: {
    skills: null,
    tools: null,
    capabilities: null,
    agentProfiles: null,
    agentProfileChanges: null,
    modelRoutingPolicies: null,
    workflowPrimitives: null,
    oauthAccounts: null,
    oauthAppConfigs: {},
    modelOptionsByProvider: {}
  },
  artifactPanel: {
    open: false,
    view: "",
    width: Number(localStorage.getItem("agentHarnessArtifactPanelWidth") || "440"),
    pinned: localStorage.getItem("agentHarnessArtifactPanelPinned") === "1",
    contextSessionId: "",
    contextRunId: "",
    tabs: [],
    activeTabKey: "",
    workflowRunContext: null,
    returnToWorkflowOperations: false,
    hovered: false,
    lastInteractionAt: 0,
    retryNoticesByRunId: {}
  },
  researchWorkspace: {
    sourcesCollapsed: false,
    studioCollapsed: localStorage.getItem("agentHarnessResearchStudioCollapsed") === "1",
    sourcesWidth: Number(localStorage.getItem("agentHarnessResearchSourcesWidth") || "300"),
    studioWidth: Number(localStorage.getItem("agentHarnessResearchStudioWidth") || "320"),
    noteDrafts: {},
    sourceQueueByConversationId: {},
    sourceDiscoveryByConversationId: {}
  },
  notifications: {
    expandedKeys: loadStoredStringList("agentHarnessExpandedNotifications"),
    activeFilter: localStorage.getItem("agentHarnessNotificationFilter") || "all",
    hiddenKeys: loadStoredStringList("agentHarnessHiddenNotifications"),
    syntheticUnreadKeys: loadStoredStringList("agentHarnessUnreadSyntheticNotifications")
  },
  userDashboard: null,
  agentChat: {
    sessionId: "",
    readOnly: false,
    draft: "",
    queue: [],
    recognition: null,
    stoppingSessionIds: new Set(),
    pendingLatest: false,
    lastRenderedEventKey: "",
    selectionGuardUntil: 0
  },
  chat: {
    pendingLatest: false,
    lastRenderedMessageKey: "",
    selectionGuardUntil: 0,
    editingEventId: "",
    editingDraft: "",
    planningWriteIn: null,
    pendingOutbound: null,
    openRuntimeEventDetailIds: [],
    queue: [],
    stopping: false,
    gitStatus: null,
    gitStatusPath: "",
    gitStatusLoading: false
  },
  pendingAttachments: [],
  sending: false,
  approvalDecisionsInFlight: new Set(),
  dictation: {
    active: false,
    recognition: null,
    baseText: ""
  },
  eventStream: {
    abort: null,
    cursor: Number(localStorage.getItem("agentHarnessEventCursor") || "0"),
    reconnectTimer: null,
    refreshTimer: null,
    activeRunRefreshTimer: null,
    runRefreshTimers: {},
    runtimeAbort: null,
    runtimeConversationId: "",
    runtimeReconnectTimer: null
  },
  refreshInFlight: false,
  refreshQueued: false,
  pollTimer: null
};

document.addEventListener("DOMContentLoaded", function() {
  initializeAppearance();
  wireShell();
  void bootShell();
});

function wireShell() {
  document.querySelectorAll("[data-shell-view]").forEach(function(button) {
    button.addEventListener("click", function() {
      switchShellView(button.dataset.shellView || "chat");
    });
  });
  document.getElementById("chat-form").addEventListener("submit", handleChatSubmit);
  document.getElementById("chat-form").addEventListener("click", handleChatClick);
  document.getElementById("chat-form").addEventListener("dragleave", handleAttachmentDragLeave);
  document.getElementById("chat-form").addEventListener("dragend", clearAttachmentDropActive);
  document.getElementById("chat-form").addEventListener("dragover", handleAttachmentDragOver);
  document.getElementById("chat-form").addEventListener("drop", handleAttachmentDrop);
  document.getElementById("chat-log").addEventListener("dragover", handleAttachmentDragOver);
  document.getElementById("chat-log").addEventListener("dragleave", handleAttachmentDragLeave);
  document.getElementById("chat-log").addEventListener("drop", handleAttachmentDrop);
  document.getElementById("attach-button").addEventListener("click", function() {
    document.getElementById("chat-file-input").click();
  });
  document.getElementById("coordinator-provider-select").addEventListener("change", handleCoordinatorProviderChange);
  document.getElementById("coordinator-model-select").addEventListener("change", handleCoordinatorModelChange);
  document.getElementById("coordinator-permission-select").addEventListener("change", handleCoordinatorPermissionChange);
  document.getElementById("mic-button").addEventListener("click", toggleDictation);
  document.getElementById("chat-file-input").addEventListener("change", handleAttachmentInput);
  document.getElementById("attachment-tray").addEventListener("click", handleAttachmentTrayClick);
  document.getElementById("chat-log").addEventListener("click", handleChatClick);
  document.getElementById("chat-log").addEventListener("scroll", handleChatScroll);
  document.getElementById("chat-jump-latest").addEventListener("click", scrollChatToLatest);
  document.getElementById("session-list").addEventListener("click", handleSessionClick);
  document.getElementById("session-list").addEventListener("keydown", handleSessionKeydown);
  const dashboardScreen = document.getElementById("dashboard-screen");
  dashboardScreen.addEventListener("click", handleUserDashboardOAuthClick, { capture: true });
  dashboardScreen.addEventListener("click", handleUserDashboardClick);
  dashboardScreen.addEventListener("contextmenu", handleUserDashboardContextMenu);
  dashboardScreen.addEventListener("keydown", handleUserDashboardKeydown);
  dashboardScreen.addEventListener("input", handleUserDashboardInput);
  dashboardScreen.addEventListener("change", handleUserDashboardInput);
  dashboardScreen.addEventListener("wheel", handleUserDashboardWheel, { passive: false });
  dashboardScreen.addEventListener("focusout", handleUserDashboardFocusOut);
  dashboardScreen.addEventListener("focusin", handleUserDashboardTooltipFocusIn);
  dashboardScreen.addEventListener("pointerover", handleUserDashboardTooltipPointerOver);
  dashboardScreen.addEventListener("pointerout", handleUserDashboardTooltipPointerOut);
  dashboardScreen.addEventListener("pointerdown", handleUserDashboardPointerDown);
  document.addEventListener("pointermove", handleUserDashboardPointerMove);
  document.addEventListener("pointerup", handleUserDashboardPointerUp);
  document.addEventListener("pointercancel", handleUserDashboardPointerUp);
  document.addEventListener("scroll", hideUserDashboardCalendarTooltip, true);
  document.getElementById("notifications-feed").addEventListener("click", handleNotificationsClick);
  document.getElementById("settings-category-grid").addEventListener("click", handleSettingsClick);
  document.getElementById("settings-category-grid").addEventListener("contextmenu", handleSettingsContextMenu);
  document.getElementById("settings-category-grid").addEventListener("dblclick", handleSettingsDoubleClick);
  document.getElementById("settings-category-grid").addEventListener("keydown", handleSettingsKeydown);
  document.getElementById("settings-category-grid").addEventListener("keyup", handleSettingsKeyup);
  document.getElementById("settings-category-grid").addEventListener("wheel", handleWorkflowCanvasWheel);
  document.getElementById("settings-category-grid").addEventListener("input", handleSettingsInput);
  document.getElementById("settings-category-grid").addEventListener("change", handleSettingsInput);
  document.getElementById("settings-category-grid").addEventListener("focusout", handleSettingsFocusOut);
  document.getElementById("settings-category-grid").addEventListener("dragstart", handleWorkflowBuilderDragStart);
  document.getElementById("settings-category-grid").addEventListener("dragover", handleWorkflowBuilderDragOver);
  document.getElementById("settings-category-grid").addEventListener("drop", handleWorkflowBuilderDrop);
  document.getElementById("settings-category-grid").addEventListener("pointerdown", handleWorkflowNodePointerDown);
  document.getElementById("settings-category-grid").addEventListener("pointermove", handleWorkflowNodePointerMove);
  document.getElementById("settings-category-grid").addEventListener("pointerup", handleWorkflowNodePointerUp);
  document.getElementById("settings-category-grid").addEventListener("pointercancel", handleWorkflowNodePointerUp);
  document.addEventListener("keydown", handleWorkflowSpacePanDocumentKeydown);
  document.addEventListener("keyup", handleWorkflowSpacePanDocumentKeyup);
  window.addEventListener("blur", handleWorkflowSpacePanWindowBlur);
  window.addEventListener("message", handleOAuthCallbackMessage);
  const workflowScreen = document.getElementById("workflow-screen");
  workflowScreen.addEventListener("click", handleSettingsClick);
  workflowScreen.addEventListener("contextmenu", handleSettingsContextMenu);
  workflowScreen.addEventListener("dblclick", handleSettingsDoubleClick);
  workflowScreen.addEventListener("keydown", handleSettingsKeydown);
  workflowScreen.addEventListener("keyup", handleSettingsKeyup);
  workflowScreen.addEventListener("wheel", handleWorkflowCanvasWheel);
  workflowScreen.addEventListener("input", handleSettingsInput);
  workflowScreen.addEventListener("change", handleSettingsInput);
  workflowScreen.addEventListener("focusout", handleSettingsFocusOut);
  workflowScreen.addEventListener("dragstart", handleWorkflowBuilderDragStart);
  workflowScreen.addEventListener("dragover", handleWorkflowBuilderDragOver);
  workflowScreen.addEventListener("drop", handleWorkflowBuilderDrop);
  workflowScreen.addEventListener("pointerdown", handleWorkflowNodePointerDown);
  workflowScreen.addEventListener("pointermove", handleWorkflowNodePointerMove);
  workflowScreen.addEventListener("pointerup", handleWorkflowNodePointerUp);
  workflowScreen.addEventListener("pointercancel", handleWorkflowNodePointerUp);
  const automationScreen = document.getElementById("automation-screen");
  automationScreen.addEventListener("click", handleSettingsClick);
  automationScreen.addEventListener("input", handleSettingsInput);
  automationScreen.addEventListener("change", handleSettingsInput);
  document.getElementById("nav-toggle").addEventListener("click", toggleNav);
  document.getElementById("artifact-panel-rail").addEventListener("click", function(event) {
    const button = event.target.closest("[data-artifact-rail-mode]");
    if (!button) {
      return;
    }
    void openCollapsedArtifactPanel(button.dataset.artifactRailMode || "run");
  });
  document.getElementById("artifact-pin").addEventListener("click", toggleArtifactPanelPinned);
  document.getElementById("artifact-collapse").addEventListener("click", closeArtifactPanel);
  const artifactPanel = document.getElementById("artifact-panel");
  const artifactPanelContent = document.getElementById("artifact-panel-content");
  artifactPanel.addEventListener("pointerenter", function() {
    shellState.artifactPanel.hovered = true;
    markArtifactPanelInteraction();
  });
  artifactPanel.addEventListener("pointerleave", function() {
    shellState.artifactPanel.hovered = false;
    markArtifactPanelInteraction();
  });
  artifactPanel.addEventListener("pointermove", markArtifactPanelInteraction);
  artifactPanel.addEventListener("pointerdown", markArtifactPanelInteraction);
  artifactPanel.addEventListener("focusin", markArtifactPanelInteraction);
  artifactPanelContent.addEventListener("scroll", markArtifactPanelInteraction, { passive: true });
  artifactPanelContent.addEventListener("submit", handlePanelSubmit);
  initializeArtifactDocumentPreviewSizing();
  document.body.addEventListener("click", handleShellBodyClick);
  document.body.addEventListener("pointerdown", handleShellBodyPointerDown);
  document.body.addEventListener("selectstart", handleShellBodySelectStart);
  document.body.addEventListener("change", handleShellBodyChange);
  document.body.addEventListener("input", handleShellBodyInput);
  document.body.addEventListener("submit", handlePanelSubmit);
  document.getElementById("artifact-resizer").addEventListener("pointerdown", startArtifactResize);
  document.getElementById("chat-input").addEventListener("input", function(event) {
    autosizeInput(event);
    updateComposerActionButton();
  });
  document.getElementById("chat-input").addEventListener("keydown", function(event) {
    if (event.key === "Escape" && currentCoordinatorActivityLabel()) {
      event.preventDefault();
      void stopCoordinatorFromComposer();
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      document.getElementById("chat-form").requestSubmit();
    }
  });
}

function toggleDictation() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const micButton = document.getElementById("mic-button");
  if (!SpeechRecognition) {
    renderSystemMessage("Dictation is not available in this browser yet.");
    return;
  }

  if (shellState.dictation.active && shellState.dictation.recognition) {
    shellState.dictation.recognition.stop();
    return;
  }

  const recognition = new SpeechRecognition();
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.lang = navigator.language || "en-US";
  shellState.dictation.recognition = recognition;
  shellState.dictation.active = true;
  shellState.dictation.baseText = document.getElementById("chat-input").value;
  micButton.classList.add("recording");
  micButton.setAttribute("aria-label", "Stop dictation");
  micButton.title = "Stop dictation";

  let finalTranscript = "";
  recognition.onresult = function(event) {
    let interimTranscript = "";
    for (let index = event.resultIndex; index < event.results.length; index += 1) {
      const transcript = event.results[index][0].transcript;
      if (event.results[index].isFinal) {
        finalTranscript += transcript;
      } else {
        interimTranscript += transcript;
      }
    }
    const input = document.getElementById("chat-input");
    const addition = (finalTranscript + interimTranscript).trim();
    if (addition) {
      input.value = mergeDictationText(shellState.dictation.baseText, addition);
      autosizeInput({ target: input });
    }
  };

  recognition.onerror = function(event) {
    renderSystemMessage(event.error ? "Dictation stopped: " + event.error + "." : "Dictation stopped.");
  };

  recognition.onend = function() {
    shellState.dictation.active = false;
    shellState.dictation.recognition = null;
    shellState.dictation.baseText = document.getElementById("chat-input").value;
    micButton.classList.remove("recording");
    micButton.setAttribute("aria-label", "Start dictation");
    micButton.title = "Start dictation";
    if (document.activeElement === micButton) {
      focusComposerWithoutScrolling();
    }
  };

  recognition.start();
}

function mergeDictationText(currentValue, dictatedValue) {
  const current = currentValue.trimEnd();
  if (!current) {
    return dictatedValue;
  }
  if (current.endsWith(dictatedValue)) {
    return current;
  }
  return current + " " + dictatedValue;
}

function setServerChip(label, title, offline) {
  const chip = document.getElementById("server-chip");
  if (!chip) {
    return;
  }
  const chipLabel = chip.querySelector(".server-chip-expanded-label");
  if (chipLabel) {
    chipLabel.textContent = label;
  } else {
    chip.textContent = label;
  }
  const collapsedLabel = chip.querySelector(".server-chip-collapsed-label");
  if (collapsedLabel) {
    collapsedLabel.textContent = offline ? "offline" : "online";
  }
  chip.title = title || "";
  chip.classList.toggle("offline", Boolean(offline));
  chip.classList.toggle("online", !offline);
}

function setServerUptimeChip(label) {
  const chip = document.getElementById("server-uptime-chip");
  if (!chip) {
    return;
  }
  const chipLabel = chip.querySelector("span");
  if (chipLabel) {
    chipLabel.textContent = label || "";
  }
  chip.hidden = !label;
}

async function bootShell() {
  applyNavState();
  switchShellView(shellState.view, { persist: false });
  const bootStatusRefresh = refreshControlPlaneStatus();
  await refreshShellState();
  void bootStatusRefresh.then(function() {
    renderDashboardIfActive();
    renderSettingsCategories();
  }).catch(function() {
    setServerChip("Offline", "", true);
    setServerUptimeChip("");
  });
  await loadCoordinatorModelControl();
  applyPanelState();
  connectControlPlaneEvents();
  shellState.pollTimer = window.setInterval(function() {
    void refreshShellState();
  }, 60000);
}

async function refreshShellState() {
  if (shellState.refreshInFlight) {
    shellState.refreshQueued = true;
    return;
  }
  shellState.refreshInFlight = true;
  let supportRefresh = Promise.resolve();
  try {
    const conversations = await shellRequest("/coordinator/conversations");
    shellState.conversations = conversations;
    if (typeof reconcileConversationProjectsFromKnownPaths === "function") {
      reconcileConversationProjectsFromKnownPaths();
    }
    const activeConversations = visibleConversationSessions(conversations);
    const selectedConversationExists = activeConversations.some(function(conversation) {
      return conversation.id === shellState.conversationId;
    });
    if (!selectedConversationExists && activeConversations.length > 0) {
      shellState.conversationId = activeConversations[0].id;
      localStorage.setItem("agentHarnessShellConversationId", shellState.conversationId);
    } else if (shellState.conversationId && !selectedConversationExists) {
      shellState.conversationId = "";
      shellState.conversation = null;
      localStorage.removeItem("agentHarnessShellConversationId");
    }
    const targetConversationId = shellState.conversationId || "";
    if (targetConversationId) {
      const cachedConversation = cachedConversationDetails(targetConversationId);
      const conversation = await shellRequest("/coordinator/conversations/" + encodeURIComponent(targetConversationId));
      if (shellRefreshConversationBecameStale(targetConversationId)) {
        return;
      }
      const nextCachedConversation = rememberConversationDetails(conversation);
      if (!cachedConversation || !nextCachedConversation || cachedConversation.signature !== nextCachedConversation.signature) {
        shellState.conversation = conversation;
      } else if (!shellState.conversation || !shellState.conversation.session || shellState.conversation.session.id !== targetConversationId) {
        shellState.conversation = cachedConversation.details;
      }
      await refreshCoordinatorTurns(targetConversationId);
      if (shellRefreshConversationBecameStale(targetConversationId)) {
        return;
      }
      await refreshConversationRuntimeEvents(targetConversationId);
      if (shellRefreshConversationBecameStale(targetConversationId)) {
        return;
      }
      connectConversationRuntimeEvents(targetConversationId);
    }
    supportRefresh = refreshShellSupportStateOnce();
    await refreshRunWorkspacesForConversation();
    if (shellRefreshConversationBecameStale(targetConversationId)) {
      return;
    }
    syncActiveProjectFromConversation();
    await refreshProjectContextForActiveProject();
    if (shellRefreshConversationBecameStale(targetConversationId)) {
      return;
    }
    refreshComposerGitStatus();
    renderSessionList();
    renderDashboardIfActive();
    renderNotificationBadge();
    renderNotificationsView();
    renderSettingsCategories();
    renderChat();
    if (shellState.agentChat.sessionId) {
      await refreshAgentChatOverlay(false);
    }
    scheduleActiveRunRefresh();
    void supportRefresh.then(function() {
      renderNotificationBadge();
      renderNotificationsView();
      renderSettingsCategories();
      renderChat();
      if (shellState.agentChat.sessionId) {
        void refreshAgentChatOverlay(false);
      }
      scheduleActiveRunRefresh();
    });
  } catch (error) {
    renderSystemMessage(error.message || "Unable to load Aegis.");
  } finally {
    shellState.refreshInFlight = false;
    if (shellState.refreshQueued) {
      shellState.refreshQueued = false;
      void refreshShellState();
    }
  }
}

function renderDashboardIfActive() {
  if (shellState.view !== "dashboard") {
    return;
  }
  renderUserDashboardOrDefer();
}

function cachedConversationDetails(conversationId) {
  const id = String(conversationId || "");
  const entry = id ? shellState.conversationCacheById[id] : null;
  if (!entry || !entry.details) {
    return null;
  }
  touchBoundedCacheKey(shellState.conversationCacheOrder, id, SHELL_CONVERSATION_CACHE_LIMIT, function(expiredId) {
    delete shellState.conversationCacheById[expiredId];
  });
  return entry;
}

function rememberConversationDetails(conversation) {
  const id = conversationDetailId(conversation);
  if (!id) {
    return null;
  }
  const entry = {
    details: conversation,
    signature: conversationDetailSignature(conversation),
    cachedAt: Date.now()
  };
  shellState.conversationCacheById[id] = entry;
  touchBoundedCacheKey(shellState.conversationCacheOrder, id, SHELL_CONVERSATION_CACHE_LIMIT, function(expiredId) {
    delete shellState.conversationCacheById[expiredId];
  });
  return entry;
}

function forgetCachedConversationDetails(conversationId) {
  const id = String(conversationId || "");
  if (!id) {
    return;
  }
  delete shellState.conversationCacheById[id];
  shellState.conversationCacheOrder = (shellState.conversationCacheOrder || []).filter(function(candidate) {
    return candidate !== id;
  });
}

function conversationDetailId(conversation) {
  return conversation && conversation.session && conversation.session.id ? String(conversation.session.id) : "";
}

function conversationDetailSignature(conversation) {
  return shellCacheHash(stableShellCacheJson(conversation || {}));
}

function stableShellCacheJson(value) {
  try {
    return JSON.stringify(value || null);
  } catch {
    return "";
  }
}

function shellCacheHash(value) {
  const text = String(value || "");
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return String(hash >>> 0) + ":" + String(text.length);
}

function touchBoundedCacheKey(order, key, limit, onExpired) {
  const list = Array.isArray(order) ? order : [];
  const existingIndex = list.indexOf(key);
  if (existingIndex >= 0) {
    list.splice(existingIndex, 1);
  }
  list.push(key);
  while (list.length > limit) {
    const expired = list.shift();
    if (expired && typeof onExpired === "function") {
      onExpired(expired);
    }
  }
}

function shellRefreshConversationBecameStale(targetConversationId) {
  if ((targetConversationId || "") === (shellState.conversationId || "")) {
    return false;
  }
  shellState.refreshQueued = true;
  return true;
}

async function refreshShellSupportState() {
  await Promise.allSettled([
    refreshControlPlaneStatus(),
    refreshCommandCenterSnapshot(),
    refreshApprovalQueue(),
    refreshNotificationInbox()
  ]);
}

function refreshShellSupportStateOnce() {
  if (shellState.supportRefreshInFlight) {
    return shellState.supportRefreshInFlight;
  }
  shellState.supportRefreshInFlight = refreshShellSupportState().finally(function() {
    shellState.supportRefreshInFlight = null;
  });
  return shellState.supportRefreshInFlight;
}

async function refreshProjectContextForActiveProject() {
  const session = shellState.conversation && shellState.conversation.session ? shellState.conversation.session : null;
  const projectPath = session && session.projectPath ? String(session.projectPath) : shellState.activeProjectPath || "";
  if (!projectPath) {
    return;
  }
  try {
    shellState.projectContextByPath[projectPath] = await shellRequest("/projects/context?projectPath=" + encodeURIComponent(projectPath) + "&limit=200");
  } catch {
    shellState.projectContextByPath[projectPath] = shellState.projectContextByPath[projectPath] || [];
  }
}

async function refreshControlPlaneStatus() {
  try {
    const status = await shellRequest("/control-plane/status");
    shellState.controlPlaneStatus = status;
    const server = status.server || {};
    const endpoint = server.host && server.port
      ? server.host + ":" + String(server.port)
      : (window.location && window.location.host ? window.location.host : "local");
    const mode = server.staticUiMode === "authenticated" ? "authenticated" : "local";
    const uptime = Number.isFinite(Number(server.uptimeMs)) ? "up " + formatDuration(Number(server.uptimeMs)) : "";
    setServerChip(endpoint, [mode, server.dataDir || ""].filter(Boolean).join(" · "), false);
    setServerUptimeChip(uptime);
    return status;
  } catch (error) {
    setServerChip("Offline", "", true);
    setServerUptimeChip("");
    return null;
  }
}

async function loadCoordinatorModelControl() {
  const providerSelect = document.getElementById("coordinator-provider-select");
  const modelSelect = document.getElementById("coordinator-model-select");
  if (!providerSelect || !modelSelect) {
    return;
  }
  setCoordinatorModelControlsBusy(true);
  modelSelect.innerHTML = "<option value=''>Loading</option>";
  try {
    const profiles = await shellRequest("/agent-profiles?role=coordinator&status=active");
    const profile = selectCoordinatorProfile(profiles);
    shellState.coordinatorProfile = profile;
    const provider = profile.provider || "codex";
    const models = await loadProviderModels(provider);
    const selectedModel = savedCoordinatorModel(profile.model, models);
    renderCoordinatorProviderSelect(provider);
    renderCoordinatorModelSelect(provider, selectedModel, models);
    renderCoordinatorPermissionSelect(savedCoordinatorPermission(profile));
  } catch (error) {
    renderCoordinatorProviderSelect("codex");
    modelSelect.innerHTML = "<option value=''>Model</option>";
    modelSelect.title = error && error.message ? error.message : "Coordinator model";
    renderCoordinatorPermissionSelect("default");
    setCoordinatorModelControlsBusy(false);
  }
}

function selectCoordinatorProfile(profiles) {
  const items = Array.isArray(profiles) ? profiles : [];
  return items.find(function(profile) {
    return profile.source === "user" && !profile.workflowTemplateId;
  }) || items.find(function(profile) {
    return profile.id === "profile_builtin_coordinator";
  }) || {
    id: "profile_builtin_coordinator",
    role: "coordinator",
    label: "Coordinator",
    provider: "codex",
    model: "gpt-5.4-mini",
    promptProfile: "force",
    toolAllowlist: ["workflow:plan", "run:queue", "run:model-recover", "report:create", "memory:read"],
    skillIds: ["coordinator-automation-ops"],
    allowedPolicyClasses: ["read-only", "write-to-workspace"],
    metadata: {}
  };
}

async function loadProviderModels(provider) {
  if (!shellState.settingsCatalogs.modelOptionsByProvider[provider]) {
    shellState.settingsCatalogs.modelOptionsByProvider[provider] = await shellRequest("/models?provider=" + encodeURIComponent(provider)).catch(function() {
      return [];
    });
  }
  if (typeof customModelsForProvider === "function") {
    shellState.settingsCatalogs.modelOptionsByProvider[provider] = Array.from(new Set((customModelsForProvider(provider) || []).concat(shellState.settingsCatalogs.modelOptionsByProvider[provider] || [])));
  }
  return shellState.settingsCatalogs.modelOptionsByProvider[provider] || [];
}

function renderCoordinatorModelSelect(provider, selectedModel, models) {
  const select = document.getElementById("coordinator-model-select");
  if (!select) {
    return;
  }
  const values = Array.from(new Set([selectedModel].concat(models || []).filter(Boolean)));
  const placeholder = "<option value=''" + (selectedModel ? "" : " selected") + ">Model</option>";
  select.innerHTML = placeholder + values.map(function(model) {
    return "<option value='" + escapeAttr(model) + "'" + (model === selectedModel ? " selected" : "") + ">" + escapeHtml(compactModelLabel(model)) + "</option>";
  }).join("");
  select.dataset.provider = provider;
  select.disabled = false;
  select.title = selectedModel
    ? "Coordinator model: " + provider + " / " + selectedModel
    : "Coordinator model: choose a model for " + provider;
}

function renderCoordinatorProviderSelect(selectedProvider) {
  const select = document.getElementById("coordinator-provider-select");
  if (!select) {
    return;
  }
  select.innerHTML = providerOptionsHtml(selectedProvider || "codex");
  select.value = selectedProvider || "codex";
  select.disabled = false;
  select.title = "Coordinator provider: " + (selectedProvider || "codex");
}

function renderCoordinatorPermissionSelect(selectedPermission) {
  const select = document.getElementById("coordinator-permission-select");
  if (!select) {
    return;
  }
  const value = selectedPermission === "auto" || selectedPermission === "full" ? selectedPermission : "default";
  select.value = value;
  select.dataset.permissionTone = value;
  select.title = coordinatorPermissionTitle(value);
}

function savedCoordinatorPermission(profile) {
  const stored = localStorage.getItem("agentHarnessCoordinatorPermissionOverride") || "";
  if (stored === "default" || stored === "auto" || stored === "full") {
    return stored;
  }
  const metadata = profile && profile.metadata && typeof profile.metadata === "object" ? profile.metadata : {};
  const value = String(metadata.dashboardPermissionOverride || metadata.permissionOverride || "").trim();
  return value === "auto" || value === "full" ? value : "default";
}

function coordinatorPermissionTitle(value) {
  if (value === "auto") {
    return "Auto-Approval: coordinator may approve boundary-crossing delegated actions after review.";
  }
  if (value === "full") {
    return "Full Grant: delegated agents get elevated file, network, and web permissions for this session.";
  }
  return "Default permissions: use the current approvals settings.";
}

function handleCoordinatorPermissionChange(event) {
  const value = event.currentTarget.value === "auto" || event.currentTarget.value === "full" ? event.currentTarget.value : "default";
  localStorage.setItem("agentHarnessCoordinatorPermissionOverride", value);
  renderCoordinatorPermissionSelect(value);
}

function compactModelLabel(model) {
  const text = String(model || "model");
  return text.length > 24 ? text.slice(0, 23) + "..." : text;
}

function savedCoordinatorModel(preferredModel, models) {
  const availableModels = Array.isArray(models) ? models.filter(Boolean) : [];
  if (preferredModel === "default" && availableModels.length > 0) {
    return "";
  }
  return preferredModel || "";
}

async function handleCoordinatorProviderChange(event) {
  const providerSelect = event.currentTarget;
  const provider = providerSelect.value || "codex";
  const modelSelect = document.getElementById("coordinator-model-select");
  setCoordinatorModelControlsBusy(true);
  if (modelSelect) {
    modelSelect.innerHTML = "<option value=''>Loading</option>";
  }
  try {
    const models = await loadProviderModels(provider);
    renderCoordinatorProviderSelect(provider);
    renderCoordinatorModelSelect(provider, "", models);
  } catch (error) {
    renderSystemMessage(error.message || "Unable to load coordinator provider models.");
    await loadCoordinatorModelControl();
    return;
  } finally {
    setCoordinatorModelControlsBusy(false);
  }
}

async function handleCoordinatorModelChange(event) {
  const select = event.currentTarget;
  const selectedModel = select.value;
  const providerSelect = document.getElementById("coordinator-provider-select");
  const provider = providerSelect ? providerSelect.value || "codex" : select.dataset.provider || "codex";
  if (!selectedModel) {
    return;
  }
  try {
    setCoordinatorModelControlsBusy(true);
    await saveCoordinatorModelChoice(provider, selectedModel);
    select.title = "Coordinator model: " + provider + " / " + selectedModel;
  } catch (error) {
    renderSystemMessage(error.message || "Unable to save coordinator model.");
    await loadCoordinatorModelControl();
    return;
  } finally {
    setCoordinatorModelControlsBusy(false);
  }
}

async function saveCoordinatorModelChoice(provider, selectedModel) {
  const currentProfile = shellState.coordinatorProfile || {};
  const profile = await shellRequest("/agent-profiles/settings", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      targetProfileId: currentProfile.id || "profile_builtin_coordinator",
      profile: {
        id: currentProfile.source === "user" && currentProfile.id ? currentProfile.id : "profile_user_dashboard_coordinator",
        role: "coordinator",
        label: currentProfile.label || "Dashboard Coordinator",
        description: currentProfile.description,
        status: "active",
        version: currentProfile.version || "1.0",
        provider,
        model: selectedModel,
        promptProfile: currentProfile.promptProfile || "force",
        toolAllowlist: currentProfile.toolAllowlist || ["workflow:plan", "run:queue", "report:create", "memory:read"],
        approvalPolicyClass: currentProfile.approvalPolicyClass || "read-only",
        skillIds: currentProfile.skillIds || [],
        allowedPolicyClasses: currentProfile.allowedPolicyClasses || ["read-only", "write-to-workspace"],
        metadata: Object.assign({}, currentProfile.metadata || {}, {
          editedFrom: "chat-toolbar",
          editedAt: new Date().toISOString()
        })
      }
    })
  });
  shellState.coordinatorProfile = profile;
  return profile;
}

function setCoordinatorModelControlsBusy(isBusy) {
  ["coordinator-provider-select", "coordinator-model-select"].forEach(function(id) {
    const select = document.getElementById(id);
    if (select) {
      select.disabled = isBusy;
    }
  });
}

function connectControlPlaneEvents() {
  if (!window.fetch || !window.ReadableStream || !window.AbortController) {
    return;
  }
  if (shellState.eventStream.abort) {
    shellState.eventStream.abort.abort();
  }
  if (shellState.eventStream.reconnectTimer) {
    window.clearTimeout(shellState.eventStream.reconnectTimer);
    shellState.eventStream.reconnectTimer = null;
  }

  const abort = new AbortController();
  shellState.eventStream.abort = abort;
  void readControlPlaneEvents(abort);
}

async function readControlPlaneEvents(abort) {
  const cursor = shellState.eventStream.cursor > 0 ? String(shellState.eventStream.cursor) : "latest";
  const path = "/events?cursor=" + encodeURIComponent(cursor);
  try {
    const headers = {};
    if (shellState.authToken) {
      headers.authorization = "Bearer " + shellState.authToken;
    }
    const response = await fetch(path, {
      headers,
      signal: abort.signal
    });
    if (!response.ok || !response.body) {
      throw new Error("Live event stream unavailable.");
    }
    await consumeSseStream(response.body, abort.signal, handleSseBlock);
    if (!abort.signal.aborted) {
      shellState.eventStream.reconnectTimer = window.setTimeout(connectControlPlaneEvents, 1500);
    }
  } catch (error) {
    if (!abort.signal.aborted) {
      shellState.eventStream.reconnectTimer = window.setTimeout(connectControlPlaneEvents, 1500);
    }
  }
}

async function consumeSseStream(body, signal, blockHandler) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const handleBlock = typeof blockHandler === "function" ? blockHandler : handleSseBlock;
  while (!signal.aborted) {
    const chunk = await reader.read();
    if (chunk.done) {
      break;
    }
    buffer += decoder.decode(chunk.value, { stream: true });
    const parts = buffer.split("\\n\\n");
    buffer = parts.pop() || "";
    parts.forEach(handleBlock);
  }
}

function handleSseBlock(block) {
  if (!block.trim()) {
    return;
  }
  const event = parseSseBlock(block);
  if (event.id) {
    const cursor = Number(event.id);
    if (Number.isFinite(cursor) && cursor > shellState.eventStream.cursor) {
      shellState.eventStream.cursor = cursor;
      localStorage.setItem("agentHarnessEventCursor", String(cursor));
    }
  }
  if (event.name === "notification-inbox" || event.name === "trace") {
    scheduleLiveRefresh(event.payload);
  }
}

async function refreshConversationRuntimeEvents(conversationId) {
  if (!conversationId) {
    return;
  }
  try {
    const state = conversationRuntimeEventState(conversationId);
    const cursor = state.cursor > 0 ? String(state.cursor) : "0";
    const records = await shellRequest("/coordinator/conversations/" + encodeURIComponent(conversationId) + "/runtime-events?cursor=" + encodeURIComponent(cursor) + "&limit=200");
    mergeConversationRuntimeEventRecords(conversationId, records);
  } catch {
    // Runtime timeline is auxiliary; the main conversation should still render.
  }
}

function connectConversationRuntimeEvents(conversationId) {
  if (!window.fetch || !window.ReadableStream || !window.AbortController || !conversationId) {
    return;
  }
  if (shellState.eventStream.runtimeConversationId === conversationId && shellState.eventStream.runtimeAbort) {
    return;
  }
  if (shellState.eventStream.runtimeAbort) {
    shellState.eventStream.runtimeAbort.abort();
  }
  if (shellState.eventStream.runtimeReconnectTimer) {
    window.clearTimeout(shellState.eventStream.runtimeReconnectTimer);
    shellState.eventStream.runtimeReconnectTimer = null;
  }
  shellState.eventStream.runtimeConversationId = conversationId;
  const abort = new AbortController();
  shellState.eventStream.runtimeAbort = abort;
  void readConversationRuntimeEvents(conversationId, abort);
}

async function readConversationRuntimeEvents(conversationId, abort) {
  const state = conversationRuntimeEventState(conversationId);
  const cursor = state.cursor > 0 ? String(state.cursor) : "latest";
  const path = "/coordinator/conversations/" + encodeURIComponent(conversationId) + "/runtime-events/stream?cursor=" + encodeURIComponent(cursor);
  try {
    const headers = {};
    if (shellState.authToken) {
      headers.authorization = "Bearer " + shellState.authToken;
    }
    const response = await fetch(path, {
      headers,
      signal: abort.signal
    });
    if (!response.ok || !response.body) {
      throw new Error("Conversation runtime stream unavailable.");
    }
    await consumeSseStream(response.body, abort.signal, function(block) {
      handleConversationRuntimeSseBlock(conversationId, block);
    });
    if (!abort.signal.aborted) {
      shellState.eventStream.runtimeReconnectTimer = window.setTimeout(function() {
        shellState.eventStream.runtimeAbort = null;
        connectConversationRuntimeEvents(conversationId);
      }, 1500);
    }
  } catch {
    if (!abort.signal.aborted) {
      shellState.eventStream.runtimeReconnectTimer = window.setTimeout(function() {
        shellState.eventStream.runtimeAbort = null;
        connectConversationRuntimeEvents(conversationId);
      }, 1500);
    }
  }
}

function handleConversationRuntimeSseBlock(conversationId, block) {
  if (!block.trim()) {
    return;
  }
  const event = parseSseBlock(block);
  if (event.name !== "conversation-runtime-event" || !event.payload) {
    return;
  }
  const cursor = Number(event.id || event.payload.cursor || 0);
  const runtimeEvent = event.payload.data || event.payload.event || event.payload;
  mergeConversationRuntimeEventRecords(conversationId, [{
    cursor: Number.isFinite(cursor) ? cursor : 0,
    event: runtimeEvent
  }]);
  if (conversationId === shellState.conversationId && typeof renderChat === "function") {
    renderChat();
  }
}

function conversationRuntimeEventState(conversationId) {
  if (!shellState.runtimeEventsByConversationId[conversationId]) {
    shellState.runtimeEventsByConversationId[conversationId] = {
      cursor: 0,
      records: []
    };
  }
  return shellState.runtimeEventsByConversationId[conversationId];
}

function mergeConversationRuntimeEventRecords(conversationId, records) {
  if (!Array.isArray(records) || records.length === 0) {
    return;
  }
  const state = conversationRuntimeEventState(conversationId);
  const byId = {};
  state.records.forEach(function(record) {
    if (record && record.event && record.event.id) {
      byId[record.event.id] = record;
    }
  });
  records.forEach(function(record) {
    const event = record && record.event ? record.event : null;
    if (!event || !event.id) {
      return;
    }
    const cursor = Number(record.cursor || 0);
    byId[event.id] = {
      cursor: Number.isFinite(cursor) ? cursor : 0,
      event
    };
    if (Number.isFinite(cursor) && cursor > state.cursor) {
      state.cursor = cursor;
    }
  });
  state.records = Object.values(byId).sort(function(left, right) {
    return Number(left.cursor || 0) - Number(right.cursor || 0);
  }).slice(-200);
}

function parseSseBlock(block) {
  const event = {
    name: "message",
    id: "",
    payload: null
  };
  const data = [];
  block.split("\\n").forEach(function(line) {
    if (line.indexOf("event:") === 0) {
      event.name = line.slice("event:".length).trim();
    } else if (line.indexOf("id:") === 0) {
      event.id = line.slice("id:".length).trim();
    } else if (line.indexOf("data:") === 0) {
      data.push(line.slice("data:".length).trimStart());
    }
  });
  if (data.length > 0) {
    try {
      event.payload = JSON.parse(data.join("\\n"));
    } catch {
      event.payload = null;
    }
  }
  return event;
}

function scheduleLiveRefresh(payload) {
  if (!isLiveRefreshRelevant(payload)) {
    return;
  }
  const runId = payloadRunId(payload);
  if (runId && typeof invalidateArtifactContentCacheForRun === "function") {
    invalidateArtifactContentCacheForRun(runId);
  }
  if (runId && activeConversationRunIds().has(runId)) {
    scheduleRunDomRefresh(runId, 250);
    return;
  }
  if (shellState.eventStream.refreshTimer) {
    window.clearTimeout(shellState.eventStream.refreshTimer);
  }
  shellState.eventStream.refreshTimer = window.setTimeout(function() {
    shellState.eventStream.refreshTimer = null;
    void refreshShellState();
  }, 250);
}

function isLiveRefreshRelevant(payload) {
  if (!payload) {
    return true;
  }
  if (payload.type === "notification-inbox") {
    return true;
  }
  const runId = payloadRunId(payload);
  if (!runId) {
    return true;
  }
  const activeRunIds = activeConversationRunIds();
  return activeRunIds.size === 0 || activeRunIds.has(runId);
}

function payloadRunId(payload) {
  if (!payload) {
    return "";
  }
  const trace = payload.data || payload;
  return trace.runId || (trace.data && trace.data.runId) || "";
}

function activeConversationRunIds() {
  const events = shellState.conversation && shellState.conversation.events ? shellState.conversation.events : [];
  const ids = new Set(events.map(function(event) {
    return event.runId || "";
  }).filter(Boolean));
  const session = shellState.conversation && shellState.conversation.session ? shellState.conversation.session : null;
  if (session && session.activeRunId) {
    ids.add(session.activeRunId);
  }
  Array.from(ids).forEach(function(runId) {
    const resolved = conversationDisplayRunId(runId);
    if (resolved) {
      ids.add(resolved);
    }
  });
  return ids;
}

function conversationDisplayRunId(runId) {
  let current = runId || "";
  const seen = {};
  for (let depth = 0; current && depth < 6; depth += 1) {
    if (seen[current]) {
      return current;
    }
    seen[current] = true;
    const notices = shellState.artifactPanel && shellState.artifactPanel.retryNoticesByRunId
      ? shellState.artifactPanel.retryNoticesByRunId
      : {};
    const notice = notices[current] || null;
    const nextRunId = notice && notice.returnToRunId ? String(notice.returnToRunId) : "";
    if (!nextRunId) {
      return current;
    }
    current = nextRunId;
  }
  return current;
}

function scheduleActiveRunRefresh() {
  if (shellState.eventStream.activeRunRefreshTimer) {
    window.clearTimeout(shellState.eventStream.activeRunRefreshTimer);
    shellState.eventStream.activeRunRefreshTimer = null;
  }
  const workspaces = Object.values(shellState.workspaceByRunId || {});
  const hasActiveRun = workspaces.some(function(workspace) {
    const runId = workspace && workspace.run ? workspace.run.id : "";
    const run = typeof linkedRunById === "function" ? linkedRunById(runId) : workspace && workspace.run;
    const status = run && run.status ? run.status : "";
    return status && !isTerminalRunStatus(status);
  });
  if (!hasActiveRun) {
    return;
  }
  shellState.eventStream.activeRunRefreshTimer = window.setTimeout(function() {
    shellState.eventStream.activeRunRefreshTimer = null;
    void refreshActiveRunDom();
  }, 1500);
}

function isTerminalRunStatus(status) {
  return status === "completed" || status === "failed" || status === "canceled";
}

function switchShellView(view, options) {
  const nextView = view === "chat" || view === "dashboard" || view === "activity" || view === "notifications" || view === "settings" || view === "workflows" || view === "automations" ? view : "dashboard";
  if (nextView !== "settings" && shellState.view === "settings" && shellState.settings.activeCardId === "appearance") {
    endAppearancePreview();
  }
  shellState.view = nextView;
  if (!options || options.persist !== false) {
    localStorage.setItem("agentHarnessShellView", nextView);
  }
  document.querySelectorAll("[data-shell-view]").forEach(function(button) {
    button.classList.toggle("active", button.dataset.shellView === nextView);
  });
  document.querySelectorAll(".view").forEach(function(section) {
    section.classList.toggle("active-view", section.id === "shell-view-" + nextView);
  });
  applyPanelState();
  if (nextView === "settings") {
    parkFirstClassSettingsViewForSettings();
    renderSettingsCategories();
  }
  if (nextView === "workflows") {
    openWorkflowScreen({ preserveView: true });
  }
  if (nextView === "automations") {
    openAutomationsScreen({ preserveView: true });
  }
  if (nextView === "dashboard") {
    renderUserDashboard();
  }
  if (nextView === "notifications") {
    renderNotificationsView();
  }
}

function parkFirstClassSettingsViewForSettings() {
  if (shellState.settings.activeCardId === "workflows") {
    parkWorkflowDraftForSettings();
    const builder = shellState.settings.workflowBuilder || {};
    builder.actionPickerOpen = false;
    builder.actionPickerMode = "step";
    builder.actionPickerPort = "";
    builder.actionPickerNodeId = "";
    builder.actionPickerCanvasPoint = null;
    builder.actionPickerLooseNode = false;
    builder.workflowContextMenu = null;
    builder.pendingConnectorFromNodeId = "";
    builder.pendingConnectorFromPortSide = "";
    builder.selectedConnectorIndex = "";
    builder.settingsPanelOpen = false;
    builder.settingsPanelAttachment = "";
    builder.activeToolbarPanel = "";
    builder.testDetailsOpen = false;
    shellState.settings.activeCardId = "";
    shellState.settings.draft = null;
    shellState.settings.savedSnapshot = "";
    shellState.settings.lastSavedAt = "";
    return;
  }
  if (shellState.settings.activeCardId === "automations") {
    shellState.settings.activeCardId = "";
    shellState.settings.draft = null;
    shellState.settings.savedSnapshot = "";
  }
}

function parkWorkflowDraftForSettings() {
  const builder = shellState.settings.workflowBuilder || {};
  const draft = shellState.settings && shellState.settings.draft;
  if (!workflowDraftCanBeParked(draft)) {
    return;
  }
  builder.parkedWorkflowDraft = cloneWorkflowDraftForParking(draft);
  builder.parkedWorkflowSavedSnapshot = shellState.settings.savedSnapshot || "";
  builder.parkedWorkflowLastSavedAt = shellState.settings.lastSavedAt || "";
  builder.parkedWorkflowActiveWorkflowId = builder.activeWorkflowId || "";
}

function restoreParkedWorkflowDraftForWorkflowScreen() {
  const builder = shellState.settings.workflowBuilder || {};
  if (!workflowDraftCanBeParked(builder.parkedWorkflowDraft)) {
    return false;
  }
  shellState.settings.draft = cloneWorkflowDraftForParking(builder.parkedWorkflowDraft);
  shellState.settings.savedSnapshot = builder.parkedWorkflowSavedSnapshot || shellState.settings.savedSnapshot || "";
  shellState.settings.lastSavedAt = builder.parkedWorkflowLastSavedAt || shellState.settings.lastSavedAt || "";
  if (builder.parkedWorkflowActiveWorkflowId) {
    builder.activeWorkflowId = builder.parkedWorkflowActiveWorkflowId;
  }
  return true;
}

function restoreParkedWorkflowDraftForSettings() {
  return restoreParkedWorkflowDraftForWorkflowScreen();
}

function clearParkedWorkflowDraftForSettings() {
  const builder = shellState.settings.workflowBuilder || {};
  builder.parkedWorkflowDraft = null;
  builder.parkedWorkflowSavedSnapshot = "";
  builder.parkedWorkflowLastSavedAt = "";
  builder.parkedWorkflowActiveWorkflowId = "";
}

function workflowDraftCanBeParked(value) {
  return !!(value && typeof value === "object" && !Array.isArray(value) && Array.isArray(value.nodes));
}

function cloneWorkflowDraftForParking(value) {
  try {
    return JSON.parse(JSON.stringify(value || null));
  } catch (_error) {
    return value;
  }
}

function loadStoredShellView() {
  if (loadUrlShellConversationId()) {
    return "chat";
  }
  const view = localStorage.getItem("agentHarnessShellView") || "dashboard";
  return view === "chat" || view === "dashboard" || view === "activity" || view === "notifications" || view === "settings" || view === "workflows" || view === "automations" ? view : "dashboard";
}

function loadInitialShellConversationId() {
  return loadUrlShellConversationId() || localStorage.getItem("agentHarnessShellConversationId") || "";
}

function loadStoredStringMap(key) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return Object.keys(parsed).reduce(function(map, itemKey) {
      const value = parsed[itemKey];
      if (typeof value === "string") {
        map[itemKey] = value;
      }
      return map;
    }, {});
  } catch (_error) {
    return {};
  }
}

function loadUrlShellConversationId() {
  try {
    const href = typeof window !== "undefined" && window.location && window.location.href ? window.location.href : "";
    if (!href) {
      return "";
    }
    const parsed = new URL(href);
    return String(parsed.searchParams.get("conversationId") || parsed.searchParams.get("conversation") || "").trim();
  } catch (_error) {
    return "";
  }
}
`;
