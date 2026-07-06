export const SHELL_WORKFLOW_LIBRARY_JS = `
async function initializeWorkflowBuilder() {
  try {
    await loadWorkflowTemplatesCatalog();
    await loadWorkflowPrimitives();
    await loadWorkflowAgentProfiles();
    await loadWorkflowConnectorCatalog();
    await loadSecretsCatalog();
    shellState.settings.workflowBuilder.library = await loadWorkflowLibraryFromServer();
    if (shellState.settings.workflowBuilder.view !== "editor") {
      renderSettingsDetail();
      return;
    }
    if (!isWorkflowDraftObject(shellState.settings.draft) && typeof restoreParkedWorkflowDraftForWorkflowScreen === "function") {
      restoreParkedWorkflowDraftForWorkflowScreen();
    }
    const draft = isWorkflowDraftObject(shellState.settings.draft) ? shellState.settings.draft : {};
    if (!Array.isArray(draft.nodes) || draft.nodes.length === 0) {
      Object.assign(draft, blankWorkflowDraft());
    }
    if (!Array.isArray(draft.connectors) || draft.connectors.length === 0) {
      draft.connectors = workflowConnectorsFromNodes(draft.nodes);
    }
    if (!draft.name) {
      draft.name = "Untitled workflow";
    }
    if (!draft.workflowProvider) {
      draft.workflowProvider = shellState.coordinatorProfile && shellState.coordinatorProfile.provider ? shellState.coordinatorProfile.provider : "codex";
    }
    if (!draft.workflowModel && shellState.coordinatorProfile && shellState.coordinatorProfile.model) {
      draft.workflowModel = shellState.coordinatorProfile.model;
    }
    normalizeWorkflowOperationsState(draft);
    const activeWorkflowId = shellState.settings.workflowBuilder.activeWorkflowId || "";
    if (shellState.settings.workflowBuilder.assistWorkflowId !== activeWorkflowId || !Array.isArray(shellState.settings.workflowBuilder.assistMessages)) {
      resetWorkflowAssistantSession(workflowAssistantMessagesFromDraft(draft), activeWorkflowId);
    }
    shellState.settings.draft = draft;
    if (!shellState.settings.workflowBuilder.selectedNodeId && draft.nodes.length > 0) {
      setWorkflowSelectedNodeIds([draft.nodes[0].id]);
    }
    renderWorkflowScreen();
  } catch (error) {
    renderSystemMessage(error.message || "Unable to load workflow templates.");
  }
}

function workflowAssistantMessagesFromDraft(draft) {
  const messages = draft && Array.isArray(draft.assistantMessages) ? draft.assistantMessages : [];
  return messages.filter(function(message) {
    return message && typeof message === "object" && (message.role === "user" || message.role === "assistant") && message.content !== undefined;
  }).map(function(message) {
    const normalized = {
      role: message.role === "assistant" ? "assistant" : "user",
      content: String(message.content || "")
    };
    if (message.status === "running" || message.status === "failed" || message.status === "complete") {
      normalized.status = message.status;
    }
    if (Number.isFinite(Number(message.startedAt))) {
      normalized.startedAt = Number(message.startedAt);
    }
    if (Number.isFinite(Number(message.completedAt))) {
      normalized.completedAt = Number(message.completedAt);
    }
    if (Number.isFinite(Number(message.durationMs))) {
      normalized.durationMs = Number(message.durationMs);
    }
    return normalized;
  });
}

function resetWorkflowAssistantSession(messages, workflowId) {
  const builder = shellState.settings.workflowBuilder;
  const normalizedMessages = Array.isArray(messages) ? workflowAssistantMessagesFromDraft({ assistantMessages: messages }) : [];
  builder.assistMessages = normalizedMessages;
  builder.assistWorkflowId = workflowId || builder.activeWorkflowId || "";
  builder.assistRunning = false;
  builder.repairRunningRunId = "";
  builder.lastAssistBeforeDraft = null;
  builder.lastAssistAfterDraft = null;
  if (shellState.settings.draft) {
    shellState.settings.draft.assistantMessages = normalizedMessages;
  }
}

async function loadWorkflowTemplatesCatalog(force) {
  if (force || !shellState.settings.workflowBuilder.templates || shellState.settings.workflowBuilder.templates.length === 0) {
    shellState.settings.workflowBuilder.templates = await shellRequest("/workflow-templates").catch(function() {
      return shellState.settings.workflowBuilder.templates || [];
    });
  }
  return shellState.settings.workflowBuilder.templates || [];
}

function openWorkflowScreen(options) {
  shellState.settings.activeCardId = "workflows";
  if (shellState.view !== "workflows" && (!options || options.preserveView !== true)) {
    switchShellView("workflows", { persist: false });
    return;
  }
  if (!isWorkflowDraftObject(shellState.settings.draft) && typeof restoreParkedWorkflowDraftForWorkflowScreen === "function") {
    restoreParkedWorkflowDraftForWorkflowScreen();
  }
  if (!isWorkflowDraftObject(shellState.settings.draft)) {
    shellState.settings.draft = settingsValuesForCard("workflows");
    shellState.settings.savedSnapshot = stableSettingsSnapshot(shellState.settings.draft);
    shellState.settings.lastSavedAt = "";
  }
  if (!shellState.settings.workflowBuilder.view) {
    shellState.settings.workflowBuilder.view = "list";
  }
  renderWorkflowScreen();
  void initializeWorkflowBuilder();
}

function closeWorkflowScreen() {
  if (shellState.settings.workflowBuilder.view === "editor") {
    showWorkflowLibrary();
    return;
  }
  shellState.settings.activeCardId = "";
  shellState.settings.draft = null;
  shellState.settings.savedSnapshot = "";
  switchShellView("activity");
}

function renderWorkflowScreen() {
  const root = document.getElementById("workflow-screen");
  if (!root) {
    return;
  }
  if (shellState.settings.workflowBuilder.view !== "editor") {
    root.innerHTML = "<section class='workflow-screen-shell workflow-library-shell'>" +
      workflowLibraryHtml() +
    "</section>";
    return;
  }
  if (workflowCanvasInteractionActive()) {
    shellState.settings.workflowBuilder.deferredWorkflowScreenRender = true;
    return;
  }
  const scrollSnapshot = captureWorkflowCanvasScroll(root);
  const assistScrollSnapshot = captureWorkflowAssistThreadScroll(root);
  const draft = shellState.settings.draft || settingsValuesForCard("workflows");
  root.innerHTML = "<section class='workflow-screen-shell'>" +
    workflowDetailHeaderHtml(draft) +
    workflowBuilderHtml(draft) +
  "</section>";
  restoreWorkflowCanvasScroll(root, scrollSnapshot);
  restoreWorkflowAssistThreadScroll(root, assistScrollSnapshot);
  if (typeof hydrateWorkflowScheduleDaySummaries === "function") {
    hydrateWorkflowScheduleDaySummaries(root);
  }
  scheduleWorkflowOperationsPanelRefresh();
}

function workflowCanvasInteractionActive() {
  const builder = shellState.settings && shellState.settings.workflowBuilder ? shellState.settings.workflowBuilder : {};
  return Boolean(
    builder.canvasPan ||
    builder.nodeDrag ||
    builder.connectorDrag ||
    builder.connectorRewireDrag ||
    builder.helperIntroDrag ||
    builder.selectionBox
  );
}

function flushDeferredWorkflowScreenRender() {
  const builder = shellState.settings && shellState.settings.workflowBuilder ? shellState.settings.workflowBuilder : null;
  if (!builder || !builder.deferredWorkflowScreenRender || workflowCanvasInteractionActive()) {
    return;
  }
  builder.deferredWorkflowScreenRender = false;
  renderWorkflowScreen();
}

function captureWorkflowCanvasScroll(root) {
  const canvas = root ? root.querySelector("[data-workflow-canvas]") : null;
  if (!canvas) {
    return null;
  }
  return {
    activeWorkflowId: shellState.settings.workflowBuilder.activeWorkflowId || "",
    scrollLeft: canvas.scrollLeft,
    scrollTop: canvas.scrollTop
  };
}

function restoreWorkflowCanvasScroll(root, snapshot) {
  if (!snapshot || snapshot.activeWorkflowId !== (shellState.settings.workflowBuilder.activeWorkflowId || "")) {
    return;
  }
  const canvas = root ? root.querySelector("[data-workflow-canvas]") : null;
  if (!canvas) {
    return;
  }
  canvas.scrollLeft = Number(snapshot.scrollLeft || 0);
  canvas.scrollTop = Number(snapshot.scrollTop || 0);
}

function captureWorkflowAssistThreadScroll(root) {
  const threads = root ? Array.from(root.querySelectorAll(".workflow-assist-thread")) : [];
  if (threads.length === 0) {
    return null;
  }
  return {
    activeWorkflowId: shellState.settings.workflowBuilder.activeWorkflowId || "",
    threads: threads.map(function(thread) {
      const distanceFromBottom = thread.scrollHeight - thread.scrollTop - thread.clientHeight;
      return {
        scrollTop: thread.scrollTop,
        stickToBottom: distanceFromBottom <= 8
      };
    })
  };
}

function restoreWorkflowAssistThreadScroll(root, snapshot) {
  const threads = root ? Array.from(root.querySelectorAll(".workflow-assist-thread")) : [];
  if (threads.length === 0) {
    return;
  }
  if (!snapshot || snapshot.activeWorkflowId !== (shellState.settings.workflowBuilder.activeWorkflowId || "")) {
    threads.forEach(function(thread) {
      thread.scrollTop = thread.scrollHeight;
    });
    return;
  }
  threads.forEach(function(thread, index) {
    const previous = snapshot.threads[index];
    if (!previous || previous.stickToBottom) {
      thread.scrollTop = thread.scrollHeight;
      return;
    }
    const maxScrollTop = Math.max(0, thread.scrollHeight - thread.clientHeight);
    thread.scrollTop = Math.min(maxScrollTop, Number(previous.scrollTop || 0));
  });
}

function scheduleWorkflowOperationsPanelRefresh() {
  const builder = shellState.settings.workflowBuilder;
  if (builder.operationsRefreshTimer) {
    window.clearTimeout(builder.operationsRefreshTimer);
    builder.operationsRefreshTimer = null;
  }
  if (shellState.view !== "workflows" || builder.view !== "editor" || builder.activeToolbarPanel !== "operations") {
    return;
  }
  const selectedRun = workflowOperationsRunPanelIsOpen() ? findWorkflowRunForOverlay(builder.operationsRunId || "", builder.operationsWorkflowId || "") : null;
  if (selectedRun && !workflowRunStatusIsLive(selectedRun.status)) {
    return;
  }
  builder.operationsRefreshTimer = window.setTimeout(function() {
    builder.operationsRefreshTimer = null;
    if (workflowCanvasInteractionActive()) {
      builder.deferredWorkflowScreenRender = true;
      builder.operationsRefreshTimer = window.setTimeout(function() {
        builder.operationsRefreshTimer = null;
        flushDeferredWorkflowScreenRender();
      }, 250);
      return;
    }
    const now = Date.now();
    const lastPoll = Number(builder.operationsLastPollAt || 0);
    if (builder.activeWorkflowId && now - lastPoll > 5000) {
      builder.operationsLastPollAt = now;
      void syncActiveWorkflowRuntimeFromServer().finally(function() {
        if (workflowRunPanelIsOpen()) {
          refreshOpenWorkflowRunPanel();
          const refreshedRun = workflowOperationsRunPanelIsOpen() ? findWorkflowRunForOverlay(builder.operationsRunId || "", builder.operationsWorkflowId || "") : null;
          if (!refreshedRun || workflowRunStatusIsLive(refreshedRun.status)) {
            scheduleWorkflowOperationsPanelRefresh();
          }
          return;
        }
        if (workflowRunOverlayIsOpen()) {
          refreshOpenWorkflowRunOverlay();
          scheduleWorkflowOperationsPanelRefresh();
          return;
        }
        renderWorkflowScreen();
      });
      return;
    }
    if (workflowRunPanelIsOpen()) {
      scheduleWorkflowOperationsPanelRefresh();
      return;
    }
    renderWorkflowScreen();
  }, 1000);
}

async function syncActiveWorkflowRuntimeFromServer() {
  const workflowId = shellState.settings.workflowBuilder.activeWorkflowId || "";
  if (!workflowId || workflowId.indexOf("legacy-workflow") === 0) {
    return;
  }
  const record = await shellRequest("/saved-workflows/" + encodeURIComponent(workflowId)).catch(function() {
    return null;
  });
  const item = savedWorkflowRecordToLibraryItem(record);
  if (!item || !item.draft || !shellState.settings.draft) {
    return;
  }
  const existing = workflowLibraryWithLegacyDraft().filter(function(workflow) {
    return workflow.id !== item.id && workflow.id !== "legacy-workflow";
  });
  shellState.settings.workflowBuilder.library = [item].concat(existing).slice(0, 100);
  shellState.settings.draft.runtime = Object.assign({}, shellState.settings.draft.runtime || {}, item.draft.runtime || {});
  shellState.settings.draft.runHistory = workflowRunHistory(item.draft);
  shellState.settings.lastSavedAt = item.updatedAt || shellState.settings.lastSavedAt;
}

async function loadWorkflowPrimitives() {
  if (!shellState.settingsCatalogs.workflowPrimitives) {
    shellState.settingsCatalogs.workflowPrimitives = await shellRequest("/workflow-primitives").catch(function() {
      return workflowPrimitiveFallbackCatalog();
    });
  }
  return shellState.settingsCatalogs.workflowPrimitives || [];
}

async function loadWorkflowAgentProfiles() {
  if (!shellState.settingsCatalogs.agentProfiles) {
    shellState.settingsCatalogs.agentProfiles = await shellRequest("/agent-profiles?status=active").catch(function() {
      return [];
    });
  }
  return shellState.settingsCatalogs.agentProfiles || [];
}

async function loadWorkflowOAuthAccounts(force) {
  shellState.settingsCatalogs.oauthAccounts = await loadWorkflowOAuthAccountsForConnector("gmail", force);
  return shellState.settingsCatalogs.oauthAccounts || [];
}

async function loadWorkflowConnectorCatalog(force) {
  await loadWorkflowOAuthConnectorCatalog(force);
  await loadWorkflowNonOAuthConnectorCatalog(force);
}

async function loadWorkflowOAuthConnectorCatalog(force) {
  const connectorIds = typeof workflowOAuthConnectorIds === "function" ? workflowOAuthConnectorIds() : ["gmail"];
  await Promise.all(connectorIds.map(function(connectorId) {
    return loadOAuthAppConfig(connectorId, force).catch(function() {
      return null;
    });
  }));
  await loadWorkflowOAuthAccounts(force);
  const configuredConnectorIds = connectorIds.filter(function(connectorId) {
    return workflowConnectorConfigured(connectorId);
  });
  await Promise.all(configuredConnectorIds.filter(function(connectorId) {
    return connectorId !== "gmail" && !(typeof workflowOAuthConnectorUsesAppToken === "function" && workflowOAuthConnectorUsesAppToken(connectorId));
  }).map(function(connectorId) {
    return loadWorkflowOAuthAccountsForConnector(connectorId, force).catch(function() {
      return [];
    });
  }));
}

async function loadWorkflowNonOAuthConnectorCatalog(force) {
  if (typeof loadPlaidAppConfig === "function") {
    await loadPlaidAppConfig(force).catch(function() { return null; });
  }
  if (typeof loadConnectorSecretConfig === "function") {
    await loadConnectorSecretConfig("telegram", force).catch(function() { return null; });
  }
}

async function loadWorkflowOAuthAccountsForConnector(connectorId, force) {
  shellState.settingsCatalogs.oauthAccountsByConnector = shellState.settingsCatalogs.oauthAccountsByConnector || {};
  if (force || !shellState.settingsCatalogs.oauthAccountsByConnector[connectorId]) {
    shellState.settingsCatalogs.oauthAccountsByConnector[connectorId] = await shellRequest("/oauth/accounts?connectorId=" + encodeURIComponent(connectorId)).catch(function() {
      return [];
    });
  }
  return shellState.settingsCatalogs.oauthAccountsByConnector[connectorId] || [];
}

function workflowBuilderHtml(values) {
  normalizeWorkflowNodeCompatibility(values);
  if (shellState.settings.workflowBuilder.view !== "editor") {
    return workflowLibraryHtml();
  }
  const selectedTemplate = selectedWorkflowTemplate(values.selectedTemplateId);
  const nodes = Array.isArray(values.nodes) ? values.nodes : [];
  const connectors = Array.isArray(values.connectors) ? values.connectors : workflowConnectorsFromNodes(nodes);
  const canvasSize = workflowCanvasContentSize(values);
  const multiSelected = workflowSelectedNodeIds().length > 1;
  const selectedNode = nodes.find(function(node) {
    return node.id === shellState.settings.workflowBuilder.selectedNodeId;
  }) || null;
  const selectedConnector = workflowSelectedConnector(values);
  const actionCatalog = workflowActionCatalog(selectedTemplate);
  const actionPicker = shellState.settings.workflowBuilder.actionPickerOpen ? workflowActionPickerHtml(actionCatalog) : "";
  const contextMenu = workflowContextMenuHtml();
  const showSettings = Boolean(!multiSelected && shellState.settings.workflowBuilder.settingsPanelOpen && (selectedConnector || selectedNode && workflowNodeIsConfigured(selectedNode)));
  const toolbar = workflowToolbarHtml(values, selectedNode, selectedConnector, showSettings);
  const toolbarPinned = shellState.settings.workflowBuilder.toolbarPanelPinned && shellState.settings.workflowBuilder.activeToolbarPanel ? " workflow-toolbar-pinned" : "";
  return "<div class='workflow-builder" + toolbarPinned + "' data-workflow-builder-field style='" + workflowToolbarStyleAttr() + "'>" +
    "<section class='workflow-canvas-panel'>" +
      "<div class='workflow-canvas' data-workflow-canvas tabindex='0' style='" + workflowCanvasStyleAttr(canvasSize) + "'>" +
        workflowCanvasZoomControlsHtml() +
        "<div class='workflow-canvas-content' data-workflow-canvas-content>" +
          "<div class='workflow-canvas-stage' data-workflow-canvas-stage>" +
            workflowConnectorsHtml(nodes, connectors) +
            workflowAddStepButtonsHtml(nodes, connectors) +
            workflowConnectorEndpointControlsHtml(nodes, connectors) +
            workflowCanvasHelperIntroHtml(values) +
            nodes.map(workflowNodeHtml).join("") +
            workflowAgentAttachmentsHtml(nodes) +
          "</div>" +
        "</div>" +
        actionPicker +
        contextMenu +
      "</div>" +
    "</section>" +
    toolbar +
    workflowTestDialogHtml(shellState.settings.workflowBuilder.testResult) +
  "</div>";
}

function workflowSelectedConnector(values) {
  const index = shellState.settings.workflowBuilder.selectedConnectorIndex;
  if (index === "" || index === null || typeof index === "undefined") {
    return null;
  }
  const connectors = Array.isArray(values && values.connectors) ? values.connectors : workflowConnectorsFromNodes(Array.isArray(values && values.nodes) ? values.nodes : []);
  const connector = connectors[Number(index)];
  if (!connector) {
    return null;
  }
  return { index: Number(index), connector: connector };
}

function workflowCanvasStyleAttr(size) {
  const zoom = workflowCanvasZoom();
  return "--workflow-canvas-zoom:" + escapeAttr(String(zoom)) + "; --workflow-canvas-base-width:" + escapeAttr(String(size.width)) + "px; --workflow-canvas-base-height:" + escapeAttr(String(size.height)) + "px; --workflow-canvas-width:" + escapeAttr(String(Math.round(size.width * zoom))) + "px; --workflow-canvas-height:" + escapeAttr(String(Math.round(size.height * zoom))) + "px;";
}

function workflowCanvasZoom() {
  return Math.max(0.35, Math.min(1.8, Number(shellState.settings.workflowBuilder.canvasZoom) || 1));
}

function workflowCanvasContentSize(values) {
  const nodes = Array.isArray(values && values.nodes) ? values.nodes : [];
  let width = 1800;
  let height = 1200;
  nodes.forEach(function(node) {
    width = Math.max(width, Number(node.x || 0) + workflowNodeVisualWidth(node) + 420);
    height = Math.max(height, Number(node.y || 0) + workflowNodeVisualHeight(node) + 360);
  });
  const helperPosition = values && values.helperIntroPosition ? workflowCanvasHelperIntroPosition(values.helperIntroPosition) : null;
  if (helperPosition) {
    width = Math.max(width, Number(helperPosition.x || 0) + 720);
    height = Math.max(height, Number(helperPosition.y || 0) + 480);
  }
  return { width, height };
}

function workflowCanvasZoomControlsHtml() {
  const zoomPercent = Math.round(workflowCanvasZoom() * 100);
  return "<div class='workflow-canvas-zoom-controls' aria-label='Workflow zoom controls'>" +
    "<button type='button' data-workflow-canvas-zoom='out' aria-label='Zoom out' title='Zoom out'><i class='fa-solid fa-minus' aria-hidden='true'></i></button>" +
    "<button type='button' data-workflow-canvas-zoom='fit' aria-label='Fit workflow to screen' title='Fit to screen'><i class='fa-solid fa-expand' aria-hidden='true'></i></button>" +
    "<span>" + escapeHtml(String(zoomPercent)) + "%</span>" +
    "<button type='button' data-workflow-canvas-zoom='in' aria-label='Zoom in' title='Zoom in'><i class='fa-solid fa-plus' aria-hidden='true'></i></button>" +
  "</div>";
}

function workflowContextMenuHtml() {
  const menu = shellState.settings.workflowBuilder.workflowContextMenu;
  if (!menu) {
    return "";
  }
  const selectedIds = workflowSelectedNodeIds();
  const selectedNode = selectedIds.length === 1 ? workflowNodeById(selectedIds[0]) : null;
  const selectedConnector = workflowContextMenuConnector(menu);
  const hasSelection = selectedIds.length > 0 || shellState.settings.workflowBuilder.selectedConnectorIndex !== "";
  const connectorSelected = Boolean(selectedConnector);
  const canPaste = Boolean(shellState.settings.workflowBuilder.nodeClipboard);
  const canCopyNode = Boolean(selectedNode && !connectorSelected);
  const canOpenNodeSettings = Boolean(selectedNode && workflowNodeIsConfigured(selectedNode) && !connectorSelected);
  const contextHeader = workflowContextMenuHeaderHtml(menu, selectedIds, selectedNode, selectedConnector);
  const item = function(action, icon, label, disabled) {
    return "<button type='button' data-workflow-context-action='" + escapeAttr(action) + "'" + (disabled ? " disabled" : "") + "><i class='" + escapeAttr(icon) + "' aria-hidden='true'></i><span>" + escapeHtml(label) + "</span></button>";
  };
  const visual = workflowCanvasVisualPoint(menu);
  return "<div class='workflow-context-menu' data-workflow-context-menu style='left:" + escapeAttr(String(Math.round(Number(visual.x || 0)))) + "px; top:" + escapeAttr(String(Math.round(Number(visual.y || 0)))) + "px;' role='menu' aria-label='Workflow worksurface tools'>" +
    contextHeader +
    (connectorSelected
      ? "<div class='workflow-context-menu-section'>" +
          item("connector-settings", "fa-solid fa-route", "Connection Settings", false) +
          item("delete", "fa-regular fa-trash-can", "Delete Connection", false) +
        "</div>"
      : selectedNode
        ? "<div class='workflow-context-menu-section'>" +
            item("node-settings", "fa-solid fa-sliders", "Node Settings", !canOpenNodeSettings) +
            item("copy", "fa-regular fa-copy", "Copy " + workflowContextMenuNodeLabel(selectedNode), !canCopyNode) +
            item("duplicate", "fa-regular fa-clone", "Duplicate " + workflowContextMenuNodeLabel(selectedNode), !canCopyNode) +
          "</div>"
        : "") +
    "<div class='workflow-context-menu-section'>" +
      item("add-node", "fa-solid fa-plus", "Add Node Here", false) +
      item("add-agent", "fa-solid fa-robot", "Add Agent Here", false) +
      item("add-trigger", "fa-solid fa-bolt", "Add Trigger Here", false) +
      item("paste", "fa-regular fa-clipboard", "Paste Here", !canPaste) +
    "</div>" +
    "<div class='workflow-context-menu-section'>" +
      item("delete", "fa-regular fa-trash-can", "Delete Selected", !hasSelection) +
      item("clear-selection", "fa-regular fa-circle", "Clear Selection", !hasSelection) +
    "</div>" +
    "<div class='workflow-context-menu-section'>" +
      item("helper", "fa-solid fa-wand-magic-sparkles", "Workflow Assistant", false) +
      item("operations", "fa-solid fa-chart-line", "Operations", false) +
      item("run", "fa-solid fa-play", "Run Workflow", false) +
    "</div>" +
  "</div>";
}

function workflowContextMenuHeaderHtml(menu, selectedIds, selectedNode, selectedConnector) {
  const context = menu && menu.targetType ? menu.targetType : "canvas";
  if (selectedConnector) {
    const fromNode = workflowNodeById(selectedConnector.from);
    const toNode = workflowNodeById(selectedConnector.to);
    return "<header class='workflow-context-menu-head'><b>Connection</b><span>" + escapeHtml((fromNode && fromNode.label ? fromNode.label : selectedConnector.from || "Source") + " -> " + (toNode && toNode.label ? toNode.label : selectedConnector.to || "Target")) + "</span></header>";
  }
  if (selectedNode) {
    return "<header class='workflow-context-menu-head'><b>" + escapeHtml(workflowContextMenuNodeLabel(selectedNode)) + "</b><span>" + escapeHtml(workflowNodeKindLabel(selectedNode)) + "</span></header>";
  }
  if (selectedIds && selectedIds.length > 1) {
    return "<header class='workflow-context-menu-head'><b>" + escapeHtml(String(selectedIds.length) + " nodes selected") + "</b><span>Group selection</span></header>";
  }
  return "<header class='workflow-context-menu-head'><b>" + escapeHtml(context === "connector" ? "Connection" : "Worksurface") + "</b><span>Add or paste at this point</span></header>";
}

function workflowContextMenuNodeLabel(node) {
  return String(node && (node.label || node.role || node.id) || "Node");
}

function workflowNodeKindLabel(node) {
  if (!node) {
    return "Node";
  }
  if (node.type === "agent" && !workflowNodeIsCoordinatorHandoff(node)) {
    return "Agent";
  }
  const primitive = workflowPrimitiveById(node.role || "");
  if (primitive && primitive.label) {
    return primitive.label;
  }
  return titleCase(String(node.type || node.role || "Node").replace(/[._:-]+/g, " "));
}

function workflowContextMenuConnector(menu) {
  const index = menu && typeof menu.targetConnectorIndex !== "undefined" ? menu.targetConnectorIndex : shellState.settings.workflowBuilder.selectedConnectorIndex;
  if (index === "" || index === null || typeof index === "undefined") {
    return null;
  }
  const draft = shellState.settings.draft || {};
  const connectors = Array.isArray(draft.connectors) ? draft.connectors : workflowConnectorsFromNodes(Array.isArray(draft.nodes) ? draft.nodes : []);
  return connectors[Number(index)] || null;
}

function workflowCanvasHelperIntroHtml(values) {
  if (!workflowShouldShowCanvasHelperIntro(values)) {
    return "";
  }
  const emptyClass = (shellState.settings.workflowBuilder.assistMessages || []).length === 0 ? " workflow-canvas-helper-empty" : "";
  return "<aside class='workflow-canvas-helper-intro workflow-canvas-helper-chat" + emptyClass + "' data-workflow-helper-intro" + workflowCanvasHelperIntroPositionStyle(values) + ">" +
    "<button class='workflow-canvas-helper-close' type='button' data-workflow-helper-intro-dismiss aria-label='Dismiss helper'><i class='fa-solid fa-xmark' aria-hidden='true'></i></button>" +
    "<header class='workflow-canvas-helper-head' data-workflow-helper-intro-drag>" +
      "<span class='workflow-canvas-helper-icon' aria-hidden='true'><i class='fa-solid fa-wand-magic-sparkles'></i></span>" +
      "<div><b>Workflow Assistant</b><p>Workflow chat</p></div>" +
    "</header>" +
    workflowCopilotHtml(values, {
      className: "workflow-canvas-helper-composer"
    }) +
  "</aside>";
}

function workflowCanvasHelperIntroPositionStyle(values) {
  const position = workflowCanvasHelperIntroPosition(values && values.helperIntroPosition);
  if (!position) {
    return "";
  }
  return " style='left:" + position.x + "px; top:" + position.y + "px;'";
}

function workflowCanvasHelperIntroPosition(position) {
  if (!position || typeof position !== "object") {
    return null;
  }
  const x = Number(position.x);
  const y = Number(position.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }
  return {
    x: Math.max(0, Math.round(x)),
    y: Math.max(0, Math.round(y))
  };
}

function workflowShouldShowCanvasHelperIntro(values) {
  return Boolean(values && values.helperIntroEligible === true && values.helperIntroDismissed !== true && workflowDraftIsBlankStarter(values));
}

function workflowDraftIsBlankStarter(draft) {
  const nodes = Array.isArray(draft && draft.nodes) ? draft.nodes : [];
  if (nodes.length !== 2) {
    return false;
  }
  const first = nodes[0] || {};
  const second = nodes[1] || {};
  return first.type === "trigger" && first.role === "trigger" && second.type === "action" && second.role === "action";
}

function workflowDetailHeaderHtml(values) {
  const isEditor = shellState.settings.workflowBuilder.view === "editor";
  const nodes = Array.isArray(values && values.nodes) ? values.nodes : [];
  const multiSelected = workflowSelectedNodeIds().length > 1;
  const selectedNode = nodes.find(function(node) {
    return node.id === shellState.settings.workflowBuilder.selectedNodeId;
  }) || null;
  const title = isEditor
    ? workflowNameEditorHtml(values.name || "Untitled workflow")
    : "<h3>Workflows</h3>";
  const subtitle = isEditor
    ? workflowEditingStateLabel(values)
    : "Open an existing workflow or start from a template.";
  return "<header class='settings-detail-head workflow-file-head'>" +
    "<button class='settings-back-button' type='button' " + (isEditor ? "data-workflow-library-back aria-label='Back to workflow library'" : "data-workflow-screen-back aria-label='Back to settings'") + ">‹</button>" +
    "<div class='settings-detail-title workflow-file-title'>" +
      "<div class='workflow-file-name-row'>" + title + (isEditor ? workflowSaveStatusHtml() : "") + "</div>" +
      (isEditor ? workflowEditingSubtitleHtml(subtitle) : "<span class='workflow-file-subtitle'>" + escapeHtml(subtitle) + "</span>") +
    "</div>" +
    (isEditor ? workflowEditorActionsHtml(multiSelected ? null : selectedNode, values) : "") +
  "</header>";
}

function workflowEditorActionsHtml(selectedNode, draft) {
  const managedRuntime = workflowDraftIsManagedRuntimeTemplate(draft);
  return "<div class='workflow-editor-actions'>" +
    "<button class='workflow-tool-button' type='button' data-workflow-export><i class='fa-solid fa-file-export' aria-hidden='true'></i> Export</button>" +
    "<button class='workflow-tool-button' type='button' data-workflow-import><i class='fa-solid fa-file-import' aria-hidden='true'></i> Import</button>" +
    "<button class='workflow-tool-button icon' type='button' data-workflow-copy-node" + (selectedNode ? "" : " disabled") + " aria-label='Copy selected node' title='Copy selected node'><i class='fa-regular fa-copy' aria-hidden='true'></i></button>" +
    "<button class='workflow-tool-button icon' type='button' data-workflow-paste-node aria-label='Paste copied node' title='Paste copied node'><i class='fa-regular fa-clipboard' aria-hidden='true'></i></button>" +
    "<button class='workflow-tool-button icon' type='button' data-workflow-duplicate-node" + (selectedNode ? "" : " disabled") + " aria-label='Duplicate selected node' title='Duplicate selected node'><i class='fa-regular fa-clone' aria-hidden='true'></i></button>" +
    (managedRuntime ? "<button class='workflow-test-button' type='button' disabled title='Selected project workflows run from coordinator project runs.'><i class='fa-solid fa-diagram-project' aria-hidden='true'></i><span>Coordinator</span></button>" : workflowTestButtonHtml()) +
    workflowTestResultButtonHtml() +
    "<button class='settings-save-button' type='button' data-settings-save>Save</button>" +
    "<input type='file' accept='application/json,.json' data-workflow-import-file hidden>" +
  "</div>";
}

function workflowManualRunButtonHtml(draft) {
  const running = Boolean(shellState.settings.workflowBuilder.manualRunRunning);
  return "<button class='workflow-test-button workflow-run-button" + (running ? " is-running" : "") + "' type='button' data-workflow-run-manual" + (running ? " disabled" : "") + ">" +
    (running ? "<i class='fa-solid fa-circle-notch workflow-spin' aria-hidden='true'></i><span>Running</span>" : "<i class='fa-solid fa-play' aria-hidden='true'></i><span>Run</span>") +
  "</button>";
}

function workflowDraftHasManualTrigger(draft) {
  const trigger = workflowTriggerSummary(draft);
  return trigger.type === "trigger.manual";
}

function workflowEditingStateLabel(draft) {
  const builder = shellState.settings.workflowBuilder || {};
  if (workflowDraftIsManagedRuntimeTemplate(draft)) {
    return workflowIsActive(draft) ? "Selected project workflow" : "Project workflow";
  }
  if (builder.saveState === "saving") {
    return "Saving workflow";
  }
  if (builder.saveState === "error") {
    return "Save failed";
  }
  if (builder.testRunning) {
    return "Testing workflow";
  }
  if (!shellState.settings.lastSavedAt) {
    return workflowIsActive(draft) ? "Editing active workflow" : "Unsaved workflow";
  }
  return workflowIsActive(draft) ? "Editing active workflow" : "Editing inactive workflow";
}

function workflowEditingSubtitleHtml(label) {
  return "<span class='workflow-file-subtitle editor'>" +
    "<span>" + escapeHtml(label) + "</span>" +
    (workflowDraftHasUnsavedChanges() ? "<strong class='workflow-unsaved-chip'>Unsaved changes</strong>" : "") +
  "</span>";
}

function workflowDraftHasUnsavedChanges() {
  if (!shellState.settings || !shellState.settings.draft || !shellState.settings.savedSnapshot) {
    return false;
  }
  if ((shellState.settings.workflowBuilder || {}).saveState === "saving") {
    return false;
  }
  return stableSettingsSnapshot(shellState.settings.draft || {}) !== shellState.settings.savedSnapshot;
}

function workflowToolbarStyleAttr() {
  return "--workflow-toolbar-panel-width:" + escapeAttr(String(workflowToolbarPanelWidth())) + "px";
}

function workflowToolbarPanelWidth() {
  return Math.max(300, Math.min(560, Number(shellState.settings.workflowBuilder.toolbarPanelWidth) || 360));
}

function workflowToolbarHtml(values, selectedNode, selectedConnector, showSettings) {
  const activePanel = workflowToolbarActivePanel(showSettings);
  const pinned = Boolean(shellState.settings.workflowBuilder.toolbarPanelPinned && activePanel);
  const toggleButton = workflowToolbarButtonHtml({ id: "toggle", icon: "fa-solid fa-columns", label: activePanel ? "Collapse panel" : "Open panel", selected: false, action: "toggle" });
  const buttons = [
    { id: "operations", icon: "fa-solid fa-chart-line", label: "Operations", selected: activePanel === "operations" },
    { id: "helper", icon: "fa-solid fa-wand-magic-sparkles", label: "Workflow Assistant", selected: activePanel === "helper" },
    { id: "settings", icon: "fa-solid fa-sliders", label: selectedConnector ? "Connection settings" : "Node settings", selected: activePanel === "settings", disabled: !selectedNode && !selectedConnector }
  ];
  return "<aside class='workflow-toolbar" + (activePanel ? " open" : "") + (pinned ? " pinned" : "") + "' data-workflow-toolbar>" +
    "<nav class='workflow-toolbar-tray' aria-label='Workflow tools'>" +
      "<div class='workflow-toolbar-toggle-slot'>" + toggleButton + "</div>" +
      "<div class='workflow-toolbar-tool-stack'>" + buttons.map(workflowToolbarButtonHtml).join("") + "</div>" +
    "</nav>" +
    (activePanel ? workflowToolbarPanelHtml(activePanel, values, selectedNode, selectedConnector, showSettings, pinned) : "") +
  "</aside>";
}

function workflowToolbarActivePanel(showSettings) {
  const builder = shellState.settings.workflowBuilder;
  if (builder.settingsPanelOpen && showSettings && !builder.activeToolbarPanel) {
    builder.activeToolbarPanel = "settings";
  }
  const panel = builder.activeToolbarPanel || "";
  if (panel === "settings" && !showSettings) {
    return "";
  }
  return ["operations", "helper", "settings"].indexOf(panel) >= 0 ? panel : "";
}

function workflowToolbarButtonHtml(item) {
  const attrs = item.action === "toggle"
    ? "data-workflow-toolbar-toggle"
    : "data-workflow-toolbar-open='" + escapeAttr(item.id) + "'";
  return "<button class='workflow-toolbar-button panel-icon" + (item.selected ? " active" : "") + "' type='button' " + attrs + (item.disabled ? " disabled" : "") + " aria-label='" + escapeAttr(item.label) + "' title='" + escapeAttr(item.label) + "'>" +
    "<i class='" + escapeAttr(item.icon) + "' aria-hidden='true'></i>" +
  "</button>";
}

function workflowToolbarPanelHtml(panelId, values, selectedNode, selectedConnector, showSettings, pinned) {
  const meta = workflowToolbarPanelMeta(panelId, selectedNode, selectedConnector);
  const content = panelId === "operations"
    ? workflowOperationsPanelHtml(values)
    : panelId === "helper"
      ? workflowCopilotHtml(values)
      : showSettings && selectedConnector
        ? workflowConnectorSettingsHtml(selectedConnector)
        : showSettings && selectedNode
        ? "<div class='workflow-node-settings-surface workflow-node-settings-sheet' data-workflow-node-settings-for='" + escapeAttr(selectedNode.id) + "'>" + workflowNodeSettingsHtml(selectedNode, { includeHeader: false }) + "</div>"
        : "<div class='workflow-empty-settings'><b>No selection</b><p>Select a node or connection to edit its settings.</p></div>";
  return "<section class='workflow-toolbar-panel " + escapeAttr(panelId) + "' data-workflow-toolbar-panel='" + escapeAttr(panelId) + "'>" +
    (pinned ? "<div class='workflow-toolbar-resize-handle' role='separator' aria-orientation='vertical' aria-label='Resize workflow panel' data-workflow-toolbar-resize></div>" : "") +
    "<header class='workflow-toolbar-panel-head'>" +
      "<div><h4>" + escapeHtml(meta.title) + "</h4></div>" +
      "<div class='workflow-toolbar-panel-actions'>" +
        "<button type='button' data-workflow-toolbar-pin aria-pressed='" + (pinned ? "true" : "false") + "' aria-label='" + escapeAttr(pinned ? "Unpin panel" : "Pin panel") + "' title='" + escapeAttr(pinned ? "Unpin panel" : "Pin panel") + "'><i class='fa-solid fa-thumbtack' aria-hidden='true'></i></button>" +
      "</div>" +
    "</header>" +
    "<div class='workflow-toolbar-panel-body'>" + content + "</div>" +
  "</section>";
}

function workflowConnectorSettingsHtml(selection) {
  const connector = selection && selection.connector ? selection.connector : {};
  const fromNode = workflowNodeById(connector.from);
  const toNode = workflowNodeById(connector.to);
  const fromLabel = fromNode && fromNode.label ? fromNode.label : connector.from || "Source";
  const toLabel = toNode && toNode.label ? toNode.label : connector.to || "Target";
  const route = workflowConnectorRoute(connector);
  const sourceVariables = workflowConnectorSourceVariables(fromNode);
  const targetInputs = workflowConnectorTargetInputs(toNode);
  return "<div class='workflow-node-settings-surface workflow-node-settings-sheet workflow-connector-settings-sheet' data-workflow-connector-settings-for='" + escapeAttr(String(selection.index)) + "'>" +
    "<div class='workflow-connector-settings-summary'>" +
      "<span><b>" + escapeHtml(fromLabel) + "</b></span>" +
      "<i class='fa-solid fa-arrow-right-long' aria-hidden='true'></i>" +
      "<span><b>" + escapeHtml(toLabel) + "</b></span>" +
    "</div>" +
    "<label>Route</label>" +
    "<select data-workflow-connector-config-field='route'>" + workflowConnectorRouteOptionsHtml(route) + "</select>" +
    "<p>Success is the default path. Use other routes when the source step can fail, require approval, retry, or always continue.</p>" +
    workflowConnectorRetrySettingsHtml(connector, route) +
    "<h4>Payload mapping</h4>" +
    workflowConnectorPayloadMappingHtml(connector, selection.index, sourceVariables, targetInputs) +
    workflowOutputVariablesListHtml(sourceVariables, "Source outputs") +
  "</div>";
}

function workflowConnectorRouteOptionsHtml(selectedRoute) {
  return workflowConnectorRouteValues().map(function(route) {
    return "<option value='" + escapeAttr(route) + "'" + (route === selectedRoute ? " selected" : "") + ">" + escapeHtml(workflowConnectorRouteLabel(route)) + "</option>";
  }).join("");
}

function workflowConnectorRetrySettingsHtml(connector, route) {
  if (route !== "retry") {
    return "";
  }
  return "<section class='workflow-connector-retry-settings'>" +
    "<h4>Retry bounds</h4>" +
    "<label><span>Max attempts</span><input type='number' min='1' max='10' step='1' data-workflow-connector-config-field='retryMaxAttempts' data-workflow-connector-config-type='number' value='" + escapeAttr(String(connector.retryMaxAttempts || 3)) + "'></label>" +
    "<label><span>Cooldown seconds</span><input type='number' min='0' step='1' data-workflow-connector-config-field='retryCooldownSeconds' data-workflow-connector-config-type='number' value='" + escapeAttr(String(connector.retryCooldownSeconds || 60)) + "'></label>" +
    "<label><span>Stop condition</span><input data-workflow-connector-config-field='retryStopCondition' value='" + escapeAttr(connector.retryStopCondition || "") + "' placeholder='error.type == permanent'></label>" +
    "<p>Retry routes should stay bounded so a workflow cannot loop forever.</p>" +
  "</section>";
}

function workflowConnectorPayloadMappingHtml(connector, index, sourceVariables, targetInputs) {
  const mappings = workflowConnectorPayloadMappings(connector);
  const rows = mappings.concat([{ target: "", source: "" }, { target: "", source: "" }]).slice(0, Math.max(3, mappings.length + 1));
  const sourceListId = "workflow-connector-source-options-" + index;
  const targetListId = "workflow-connector-target-options-" + index;
  return "<div class='workflow-connector-mapping-editor'>" +
    "<div class='workflow-connector-mapping-head'><span>Target input</span><span>Source output</span></div>" +
    rows.map(function(row, rowIndex) {
      return "<div class='workflow-connector-mapping-row'>" +
        "<input data-workflow-connector-mapping-index='" + escapeAttr(String(rowIndex)) + "' data-workflow-connector-mapping-field='target' list='" + escapeAttr(targetListId) + "' value='" + escapeAttr(row.target || "") + "' placeholder='request'>" +
        "<input data-workflow-connector-mapping-index='" + escapeAttr(String(rowIndex)) + "' data-workflow-connector-mapping-field='source' list='" + escapeAttr(sourceListId) + "' value='" + escapeAttr(row.source || "") + "' placeholder='bodyText'>" +
      "</div>";
    }).join("") +
    workflowConnectorDatalistHtml(targetListId, targetInputs) +
    workflowConnectorDatalistHtml(sourceListId, sourceVariables) +
    "<p>Map the upstream output field into the input name the next step expects. Empty rows are ignored.</p>" +
  "</div>";
}

function workflowConnectorDatalistHtml(id, values) {
  return "<datalist id='" + escapeAttr(id) + "'>" + workflowUniqueVariables(values || []).map(function(variable) {
    return "<option value='" + escapeAttr(variable.path) + "' label='" + escapeAttr(variable.detail || variable.label || variable.path) + "'></option>";
  }).join("") + "</datalist>";
}

function workflowConnectorPayloadMappings(connector) {
  const mappings = connector && Array.isArray(connector.payloadMapping) ? connector.payloadMapping : [];
  return mappings.filter(function(mapping) {
    return mapping && (String(mapping.target || "").trim() || String(mapping.source || "").trim());
  }).map(function(mapping) {
    return {
      target: String(mapping.target || "").trim(),
      source: String(mapping.source || "").trim()
    };
  });
}

function workflowConnectorSourceVariables(node) {
  const variables = workflowOutputVariablesForNode(node);
  return variables.length ? variables : [{ path: "output", label: "output", detail: "Source step output" }];
}

function workflowConnectorTargetInputs(node) {
  if (!node) {
    return workflowConnectorDefaultTargetInputs();
  }
  if (node.role === "coordinator.queue-from-request") {
    return [
      { path: "projectName", label: "projectName", detail: "Coordinator project name" },
      { path: "projectPath", label: "projectPath", detail: "Coordinator project path" },
      { path: "request", label: "request", detail: "Coordinator work request" },
      { path: "workflowTemplateId", label: "workflowTemplateId", detail: "Coordinator workflow template" },
      { path: "status", label: "status", detail: "Coordinator run status" },
      { path: "statusMessage", label: "statusMessage", detail: "Readable coordinator run status" }
    ];
  }
  if (node.type === "agent" && !workflowNodeIsCoordinatorHandoff(node)) {
    return [
      { path: "input", label: "input", detail: "Agent input payload" },
      { path: "objective", label: "objective", detail: "Agent objective" },
      { path: "context", label: "context", detail: "Agent context" }
    ];
  }
  if (node.role === "notify.dashboard") {
    return [
      { path: "title", label: "title", detail: "Notification title" },
      { path: "message", label: "message", detail: "Notification message" },
      { path: "severity", label: "severity", detail: "Notification severity" }
    ];
  }
  const primitive = workflowPrimitiveById(node.role || "");
  const settings = primitive && Array.isArray(primitive.settings) ? primitive.settings : [];
  const inputs = settings.map(function(setting) {
    return { path: setting.name, label: setting.label || setting.name, detail: setting.required ? "Required input" : "Optional input" };
  }).filter(function(input) {
    return input.path && input.path !== "accountId";
  });
  return workflowUniqueVariables(inputs.length ? inputs : workflowConnectorDefaultTargetInputs());
}

function workflowConnectorDefaultTargetInputs() {
  return [
    { path: "input", label: "input", detail: "Input payload" },
    { path: "request", label: "request", detail: "Work request" },
    { path: "message", label: "message", detail: "Message body" },
    { path: "payload", label: "payload", detail: "Full payload" }
  ];
}

function workflowToolbarPanelMeta(panelId, selectedNode, selectedConnector) {
  if (panelId === "helper") {
    return { title: "Workflow Assistant", subtitle: "Inspect, explain, or revise this workflow.", icon: "fa-solid fa-wand-magic-sparkles" };
  }
  if (panelId === "settings") {
    if (selectedConnector) {
      return { title: "Connection settings", subtitle: "Configure how this connection routes execution.", icon: "fa-solid fa-route" };
    }
    const attachment = shellState.settings.workflowBuilder.settingsPanelAttachment || "";
    if (attachment === "memory") {
      return { title: "Agent Memory", subtitle: "", icon: "fa-solid fa-brain" };
    }
    if (attachment === "output") {
      return { title: "Agent Output", subtitle: workflowToolbarOutputFormatterLabel(selectedNode), icon: "fa-solid fa-file-export" };
    }
    if (attachment === "tool.gmail") {
      return { title: "Access & Tools", subtitle: selectedNode && selectedNode.label ? selectedNode.label : "Agent tool settings", icon: "fa-solid fa-envelope" };
    }
    if (attachment === "tool.email-parser") {
      return { title: "Access & Tools", subtitle: selectedNode && selectedNode.label ? selectedNode.label : "Agent tool settings", icon: "fa-solid fa-file-lines" };
    }
    if (attachment === "tool.coordinator") {
      return { title: "Access & Tools", subtitle: selectedNode && selectedNode.label ? selectedNode.label : "Agent tool settings", icon: "fa-solid fa-route" };
    }
    if (attachment && String(attachment).indexOf("tool.") === 0) {
      return { title: "Access & Tools", subtitle: selectedNode && selectedNode.label ? selectedNode.label : "Agent tool settings", icon: "fa-solid fa-screwdriver-wrench" };
    }
    if (selectedNode && selectedNode.type === "agent" && !workflowNodeIsCoordinatorHandoff(selectedNode)) {
      return { title: "Agent", subtitle: "", icon: "fa-solid fa-robot" };
    }
    if (selectedNode && (selectedNode.type === "trigger" || String(selectedNode.role || "").indexOf("trigger.") === 0)) {
      return { title: workflowTriggerSettingsTitle(selectedNode), subtitle: "", icon: workflowTriggerSettingsIcon(selectedNode) };
    }
    return { title: selectedNode && selectedNode.label ? selectedNode.label : "Node settings", subtitle: "Configure the selected workflow node.", icon: "fa-solid fa-sliders" };
  }
  return { title: "Operations", subtitle: "Activation, schedule, and run history.", icon: "fa-solid fa-chart-line" };
}

function workflowTriggerSettingsTitle(selectedNode) {
  const role = String(selectedNode && selectedNode.role || "");
  const primitive = workflowPrimitiveById(role);
  const label = primitive && primitive.label
    ? primitive.label
    : selectedNode && selectedNode.label
      ? selectedNode.label
      : titleCase(String(role || "Trigger").replace(/^trigger\\./, "").replace(/[_-]+/g, " "));
  return titleCase(label) + " - Trigger";
}

function workflowTriggerSettingsIcon(selectedNode) {
  const role = String(selectedNode && selectedNode.role || "");
  if (role === "trigger.manual") return "fa-solid fa-play";
  if (role === "trigger.schedule") return "fa-solid fa-calendar-days";
  if (role === "trigger.webhook") return "fa-solid fa-link";
  return "fa-solid fa-bolt";
}

function workflowToolbarOutputFormatterLabel(selectedNode) {
  const formatter = selectedNode && selectedNode.outputFormatter ? selectedNode.outputFormatter : "Structured JSON";
  return String(formatter || "") === "Structured JSON" ? "JSON" : String(formatter || "Output");
}

function workflowTestButtonHtml() {
  const running = shellState.settings.workflowBuilder.testRunning;
  return "<button class='workflow-test-button" + (running ? " is-running" : "") + "' type='button' data-workflow-test" + (running ? " disabled" : "") + ">" +
    (running ? "<i class='fa-solid fa-circle-notch workflow-spin' aria-hidden='true'></i><span>Testing</span>" : "<i class='fa-solid fa-play' aria-hidden='true'></i><span>Test</span>") +
  "</button>";
}

function workflowTestResultButtonHtml() {
  const result = shellState.settings.workflowBuilder.testResult;
  if (!result) {
    return "";
  }
  const status = result.status || "pending";
  return "<button class='workflow-tool-button icon workflow-test-result-button " + escapeAttr(status) + "' type='button' data-workflow-open-test-details aria-label='Open test run details' title='Open test run details'>" +
    workflowTestStatusIconHtml(status) +
  "</button>";
}

function workflowLibraryHtml() {
  const workflows = workflowLibraryWithLegacyDraft();
  const projectWorkflows = workflowLibraryDisplayItems(workflows.filter(workflowLibraryItemIsProject));
  const automationWorkflows = workflowLibraryDisplayItems(workflows.filter(function(item) {
    return !workflowLibraryItemIsProject(item);
  }));
  const templates = workflowStarterTemplates();
  const runtimeTemplates = workflowRuntimeTemplateCards();
  return "<div class='workflow-library'>" +
    "<section class='workflow-library-hero'>" +
      "<div><h4>Workflows</h4><p>Open project workflows for coordinator runs, manage automations separately, or import a workflow JSON file.</p></div>" +
      "<div class='workflow-library-actions'>" +
        "<button class='workflow-tool-button' type='button' data-workflow-import><i class='fa-solid fa-file-import' aria-hidden='true'></i> Import</button>" +
        "<input type='file' accept='application/json,.json' data-workflow-import-file hidden>" +
      "</div>" +
    "</section>" +
    "<section class='workflow-library-section'>" +
      "<header class='workflow-library-section-header'><div><h4>Automation workflows</h4><p>" + (automationWorkflows.length ? String(automationWorkflows.length) + " saved automation " + (automationWorkflows.length === 1 ? "workflow." : "workflows.") : "No saved automation workflows yet.") + "</p></div><button class='workflow-tool-button' type='button' data-workflow-new><i class='fa-solid fa-plus' aria-hidden='true'></i> New automation</button></header>" +
      (automationWorkflows.length ? "<div class='workflow-library-grid'>" + automationWorkflows.map(workflowLibraryCardHtml).join("") + "</div>" : workflowLibraryEmptyHtml("No automations saved", "Create an automation workflow for scheduled, manual, webhook, or inbox-triggered work.")) +
    "</section>" +
    "<section class='workflow-library-section'>" +
      "<header class='workflow-library-section-header'><div><h4>Project workflows</h4><p>" + (projectWorkflows.length ? String(projectWorkflows.length) + " selected or saved for coordinator project runs." : "No saved project workflows yet.") + "</p></div><button class='workflow-tool-button' type='button' data-workflow-new-project><i class='fa-solid fa-diagram-project' aria-hidden='true'></i> New project workflow</button></header>" +
      (projectWorkflows.length ? "<div class='workflow-library-grid'>" + projectWorkflows.map(workflowLibraryCardHtml).join("") + "</div>" : workflowLibraryEmptyHtml("No project workflows saved", "Open a project workflow template below, edit it, then select it for coordinator runs.")) +
    "</section>" +
    "<section class='workflow-library-section'>" +
      "<header><h4>Start from a template</h4><p>Choose a pattern, then adjust nodes, accounts, tools, and schedules.</p></header>" +
      "<div class='workflow-library-grid'>" + templates.map(workflowTemplateCardHtml).join("") + "</div>" +
    "</section>" +
    (runtimeTemplates.length ? "<section class='workflow-library-section' data-workflow-project-template-section>" +
      "<header><h4>Project workflow starters</h4><p>Create editable coordinator project workflows for coding, browser QA, and research.</p></header>" +
      "<div class='workflow-library-grid'>" + runtimeTemplates.map(workflowRuntimeTemplateCardHtml).join("") + "</div>" +
    "</section>" : "") +
  "</div>";
}

function workflowLibraryItemIsProject(item) {
  if (!item) {
    return false;
  }
  if (item.workflowKind === "project") {
    return true;
  }
  return workflowDraftKind(item.draft || {}) === "project";
}

function workflowLibraryDisplayItems(workflows) {
  return (Array.isArray(workflows) ? workflows : []).map(function(item, index) {
    return { item, index };
  }).sort(function(left, right) {
    const leftActive = workflowIsActive(left.item && left.item.draft ? left.item.draft : {});
    const rightActive = workflowIsActive(right.item && right.item.draft ? right.item.draft : {});
    if (leftActive !== rightActive) {
      return leftActive ? -1 : 1;
    }
    return left.index - right.index;
  }).map(function(entry) {
    return entry.item;
  });
}

function workflowLibraryCardHtml(item) {
  const draft = item && item.draft ? item.draft : {};
  const nodes = Array.isArray(draft.nodes) ? draft.nodes : [];
  const connectors = Array.isArray(draft.connectors) ? draft.connectors : workflowConnectorsFromNodes(nodes);
  const updated = item.updatedAt ? compactDateTime(item.updatedAt) : "Not saved";
  const name = draft.name || item.name || "Untitled workflow";
  const confirmDelete = shellState.settings.workflowBuilder.pendingDeleteWorkflowId === item.id;
  const active = workflowIsActive(draft);
  const trigger = workflowTriggerSummary(draft);
  const stats = workflowRunStats(draft);
  const validationIssueCount = workflowLibraryValidationIssueCount(draft);
  const managedRuntime = workflowDraftIsManagedRuntimeTemplate(draft);
  const workflowKind = item.workflowKind || workflowDraftKind(draft);
  const kindLabel = workflowKind === "project" ? "Project workflow" : "Automation workflow";
  const runButton = managedRuntime
    ? "<button class='workflow-library-run' type='button' disabled aria-label='Coordinator project run' title='Project workflows run from the coordinator project view'><i class='fa-solid fa-diagram-project' aria-hidden='true'></i></button>"
    : "<button class='workflow-library-run' type='button' data-workflow-run-library-id='" + escapeAttr(item.id || "") + "' aria-label='Run " + escapeAttr(name) + "' title='Run workflow now'><i class='fa-solid fa-bolt' aria-hidden='true'></i></button>";
  const activeLabel = managedRuntime ? (active ? "Selected" : "Inactive") : (active ? "Active" : "Inactive");
  const activeTitle = managedRuntime ? (active ? "Stop using this project workflow" : "Select this project workflow for coordinator runs") : (active ? "Deactivate workflow" : "Activate workflow");
  return "<article class='workflow-library-card " + (active ? "active" : "inactive") + "'>" +
    "<button class='workflow-library-open' type='button' data-workflow-open-id='" + escapeAttr(item.id || "") + "'>" +
      "<span class='workflow-library-icon'><i class='fa-solid fa-diagram-project' aria-hidden='true'></i></span>" +
      "<span class='workflow-library-copy'><b>" + escapeHtml(name) + "</b><small>" + escapeHtml(managedRuntime ? "Project workflow" : kindLabel + " · " + workflowLibrarySummary(nodes, connectors)) + "</small><em>" + escapeHtml(managedRuntime ? activeLabel + " · Updated " + updated : trigger.label + " · " + String(stats.totalRuns) + " runs · Updated " + updated) + "</em></span>" +
    "</button>" +
    runButton +
    "<button class='workflow-library-status " + (active ? "active" : "inactive") + "' type='button' data-workflow-active-toggle-id='" + escapeAttr(item.id || "") + "' aria-pressed='" + (active ? "true" : "false") + "' title='" + escapeAttr(activeTitle) + "'><i class='fa-solid " + (active ? "fa-toggle-on" : "fa-toggle-off") + "' aria-hidden='true'></i><span>" + escapeHtml(activeLabel) + "</span></button>" +
    "<button class='workflow-library-delete" + (confirmDelete ? " confirm" : "") + "' type='button' data-workflow-delete-id='" + escapeAttr(item.id || "") + "' aria-label='" + escapeAttr(confirmDelete ? "Confirm delete " + name : "Delete " + name) + "' title='" + escapeAttr(confirmDelete ? "Confirm delete" : "Delete workflow") + "'><i class='fa-regular " + (confirmDelete ? "fa-circle-check" : "fa-trash-can") + "' aria-hidden='true'></i></button>" +
    workflowLibraryValidationBadgeHtml(validationIssueCount) +
  "</article>";
}

function workflowLibraryValidationBadgeHtml(issueCount) {
  if (!issueCount) {
    return "";
  }
  const label = String(issueCount);
  const description = String(issueCount) + " validation " + (issueCount === 1 ? "issue" : "issues");
  return "<span class='workflow-library-validation-badge' title='" + escapeAttr(description) + "' aria-label='" + escapeAttr(description) + "'><i class='fa-solid fa-circle-exclamation' aria-hidden='true'></i>" + escapeHtml(label) + "</span>";
}

function workflowLibraryValidationIssueCount(draft) {
  if (!draft || !Array.isArray(draft.nodes) || typeof workflowNodeIssues !== "function") {
    return 0;
  }
  const previousDraft = shellState.settings.draft;
  shellState.settings.draft = draft;
  try {
    return draft.nodes.reduce(function(count, node) {
      return count + workflowNodeIssues(node).length;
    }, 0);
  } catch (_error) {
    return 0;
  } finally {
    shellState.settings.draft = previousDraft;
  }
}

function workflowTemplateCardHtml(template) {
  return "<article class='workflow-library-card template'>" +
    "<button class='workflow-library-open' type='button' data-workflow-apply-built-in-template='" + escapeAttr(template.id) + "'>" +
      "<span class='workflow-library-icon'><i class='" + escapeAttr(template.icon) + "' aria-hidden='true'></i></span>" +
      "<span><b>" + escapeHtml(template.name) + "</b><small>" + escapeHtml(template.description) + "</small><em>" + escapeHtml(template.meta) + "</em></span>" +
    "</button>" +
  "</article>";
}

function workflowRuntimeTemplateCards() {
  const templates = Array.isArray(shellState.settings.workflowBuilder.templates) ? shellState.settings.workflowBuilder.templates : [];
  return templates.filter(function(template) {
    return template && template.id && workflowTemplateIsProjectRuntimeCandidate(template) && Array.isArray(template.taskTemplates) && template.taskTemplates.length > 0;
  }).map(function(template) {
    return {
      id: template.id,
      name: workflowRuntimeTemplateName(template),
      icon: workflowRuntimeTemplateIcon(template),
      description: workflowRuntimeTemplateDescription(template),
      meta: workflowTemplateSummary(template, [])
    };
  });
}

function workflowTemplateIsProjectRuntimeCandidate(template) {
  return [
    "single-agent-coding",
    "coding-implementation",
    "research-memo",
    "browser-qa",
    "security-pentest-lite"
  ].indexOf(String(template && template.id || "")) >= 0;
}

function workflowRuntimeTemplateName(template) {
  const labels = {
    "single-agent-coding": "Single-agent coding",
    "coding-implementation": "Full coding implementation",
    "research-memo": "Research memo",
    "browser-qa": "Browser QA",
    "security-pentest-lite": "Security pentest-lite"
  };
  return labels[template.id] || titleCase(String(template.id || "workflow").replace(/[-_]+/g, " "));
}

function workflowRuntimeTemplateDescription(template) {
  const roles = Array.isArray(template.roles) ? template.roles : [];
  if (template.id === "single-agent-coding") {
    return "Focused coding specialist workflow used by the coordinator for small implementation tasks.";
  }
  if (template.id === "coding-implementation") {
    return "Planner, implementer, verifier, repair, and review workflow for larger coding changes.";
  }
  if (template.id === "research-memo") {
    return "Researcher, synthesizer, citation verifier, repair, and review workflow for cited project research.";
  }
  if (template.id === "security-pentest-lite") {
    return "Scoped web/API security assessment workflow with authorization, probing, evidence validation, and reporting.";
  }
  return roles.length ? "Project agent workflow with roles: " + roles.slice(0, 4).join(", ") + "." : "Project agent workflow starter.";
}

function workflowRuntimeTemplateIcon(template) {
  const id = String(template && template.id || "");
  if (id.indexOf("coding") >= 0 || id.indexOf("code") >= 0 || id.indexOf("development") >= 0) {
    return "fa-solid fa-code";
  }
  if (id.indexOf("research") >= 0) {
    return "fa-solid fa-magnifying-glass-chart";
  }
  if (id.indexOf("qa") >= 0 || id.indexOf("pentest") >= 0 || id.indexOf("security") >= 0) {
    return "fa-solid fa-shield-halved";
  }
  if (id.indexOf("provider") >= 0) {
    return "fa-solid fa-plug-circle-check";
  }
  if (id.indexOf("self") >= 0) {
    return "fa-solid fa-user-shield";
  }
  return "fa-solid fa-robot";
}

function workflowRuntimeTemplateCardHtml(template) {
  return "<article class='workflow-library-card template runtime-template'>" +
    "<button class='workflow-library-open' type='button' data-workflow-open-runtime-template='" + escapeAttr(template.id) + "'>" +
      "<span class='workflow-library-icon'><i class='" + escapeAttr(template.icon) + "' aria-hidden='true'></i></span>" +
      "<span><b>" + escapeHtml(template.name) + "</b><small>" + escapeHtml(template.description) + "</small><em>" + escapeHtml(template.meta) + "</em></span>" +
    "</button>" +
  "</article>";
}

function workflowLibraryEmptyHtml(title, message) {
  return "<div class='workflow-library-empty'><i class='fa-regular fa-folder-open' aria-hidden='true'></i><div><b>" + escapeHtml(title || "No workflows saved") + "</b><p>" + escapeHtml(message || "Create a workflow or import one. Saving from the editor brings it back to this list.") + "</p></div></div>";
}

function focusProjectWorkflowTemplates() {
  const section = document.querySelector("[data-workflow-project-template-section]");
  if (!section) {
    renderSystemMessage("Project workflow starters are still loading.");
    return;
  }
  section.scrollIntoView({ behavior: "smooth", block: "start" });
  const firstTemplate = section.querySelector("[data-workflow-open-runtime-template]");
  if (firstTemplate && firstTemplate.focus) {
    firstTemplate.focus({ preventScroll: true });
  }
}

function workflowStarterTemplates() {
  return [
    { id: "gmail-intake", name: "Gmail coordinator intake", icon: "fa-solid fa-envelope", description: "Read Gmail on a schedule and queue coordinator work from matching messages.", meta: "Gmail · schedule · coordinator" },
    { id: "blank", name: "Blank workflow", icon: "fa-regular fa-square-plus", description: "Start with a trigger and one action, then add exactly what this workflow needs.", meta: "Manual setup" }
  ];
}

function workflowLibrarySummary(nodes, connectors) {
  const agentCount = nodes.filter(function(node) { return node.type === "agent" && !workflowNodeIsCoordinatorHandoff(node); }).length;
  const triggerCount = nodes.filter(function(node) { return node.type === "trigger"; }).length;
  return String(nodes.length) + " nodes · " + String(connectors.length) + " connections" + (agentCount ? " · " + String(agentCount) + " agents" : "") + (triggerCount ? " · " + String(triggerCount) + " triggers" : "");
}

function normalizeWorkflowOperationsState(draft) {
  if (!draft || typeof draft !== "object") {
    return draft;
  }
  normalizeWorkflowNodeCompatibility(draft);
  draft.runtime = Object.assign({ active: false, status: "inactive" }, draft.runtime || {});
  draft.runtime.active = draft.runtime.active === true || draft.runtime.status === "active";
  draft.runtime.status = draft.runtime.active ? "active" : "inactive";
  draft.runHistory = Array.isArray(draft.runHistory) ? draft.runHistory.slice(0, 50) : [];
  return draft;
}

function workflowNodeIsCoordinatorHandoff(node) {
  const role = String(node && node.role || "");
  return role === "coordinator.queue-from-request" || role.indexOf("coordinator.") === 0;
}

function normalizeWorkflowNodeCompatibility(draft) {
  if (!draft || !Array.isArray(draft.nodes)) {
    return draft;
  }
  draft.nodes.forEach(function(node) {
    if (!workflowNodeIsCoordinatorHandoff(node)) {
      return;
    }
    node.type = "action";
    node.provider = "";
    node.model = "";
    node.promptProfile = "";
    node.memory = "";
    node.tools = "";
    node.outputFormatter = "";
  });
  if (shellState.settings && shellState.settings.workflowBuilder) {
    const selectedNode = draft.nodes.find(function(node) {
      return node.id === shellState.settings.workflowBuilder.selectedNodeId;
    });
    if (workflowNodeIsCoordinatorHandoff(selectedNode)) {
      shellState.settings.workflowBuilder.settingsPanelAttachment = "";
    }
  }
  return draft;
}

function workflowIsActive(draft) {
  return !!(draft && draft.runtime && (draft.runtime.active === true || draft.runtime.status === "active"));
}

function workflowTriggerNode(draft) {
  const nodes = Array.isArray(draft && draft.nodes) ? draft.nodes : [];
  return nodes.find(function(node) {
    return node.type === "trigger" || String(node.role || "").indexOf("trigger.") === 0 || String(node.role || "") === "trigger";
  }) || null;
}

function workflowTriggerSummary(draft) {
  const node = workflowTriggerNode(draft);
  if (!node) {
    return { label: "No trigger", type: "none", node: null };
  }
  const role = String(node.role || "trigger");
  const primitive = workflowPrimitiveById(role);
  return {
    label: primitive && primitive.label ? primitive.label : workflowRoleLabel(role),
    type: role,
    node
  };
}

function workflowRoleLabel(role) {
  return titleCase(String(role || "trigger").replace(/^[^.]+\\./, "").replace(/[_-]+/g, " "));
}

function workflowScheduleSummary(draft) {
  const trigger = workflowTriggerSummary(draft);
  if (!trigger.node || trigger.type !== "trigger.schedule") {
    return { label: "Not scheduled", nextRunAt: "", intervalMs: 0 };
  }
  const config = trigger.node.config || {};
  const intervalMs = workflowScheduleIntervalValue(config);
  const runtime = draft && draft.runtime && typeof draft.runtime === "object" ? draft.runtime : {};
  return {
    label: workflowScheduleIntervalLabel(intervalMs),
    nextRunAt: workflowValidDateTime(runtime.nextRunAt) || workflowValidDateTime(config.nextRunAt) || workflowNextScheduleRunAt(config, intervalMs),
    intervalMs
  };
}

function workflowValidDateTime(value) {
  if (!value) {
    return "";
  }
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : "";
}

function workflowFullDateTime(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return "";
  }
  return date.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short"
  });
}

function workflowSaveStatusHtml() {
  const builder = shellState.settings.workflowBuilder || {};
  const state = builder.saveState || "";
  if (state === "saving") {
    return "<span class='settings-save-status pending'>Saving...</span>";
  }
  if (state === "error") {
    return "<span class='settings-save-status danger'>Save failed</span>";
  }
  if (shellState.settings.lastSavedAt) {
    return "<span class='settings-save-status success'>Saved " + escapeHtml(workflowFullDateTime(shellState.settings.lastSavedAt) || compactDateTime(shellState.settings.lastSavedAt)) + "</span>";
  }
  return "";
}

function workflowNextRunLabel(draft, active, schedule) {
  if (!active) {
    return "Paused";
  }
  if (schedule && schedule.nextRunAt) {
    return workflowFullDateTime(schedule.nextRunAt) || compactDateTime(schedule.nextRunAt);
  }
  const trigger = workflowTriggerSummary(draft);
  return trigger.type === "trigger.schedule" ? "Pending schedule" : "On trigger";
}

function workflowNextRunTimeLabel(draft, active, schedule) {
  if (!active) {
    return "Paused";
  }
  if (schedule && schedule.nextRunAt) {
    const date = new Date(schedule.nextRunAt);
    if (Number.isFinite(date.getTime())) {
      return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", timeZoneName: "short" });
    }
  }
  const trigger = workflowTriggerSummary(draft);
  return trigger.type === "trigger.schedule" ? "Pending" : "On trigger";
}

function workflowCountdownLabel(nextRunAt, active) {
  if (!active) {
    return "Paused";
  }
  const date = new Date(nextRunAt || "");
  if (!Number.isFinite(date.getTime())) {
    return "Waiting";
  }
  const remaining = date.getTime() - Date.now();
  if (remaining <= 0) {
    return "Due now";
  }
  const totalSeconds = Math.ceil(remaining / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return String(hours) + "h " + String(minutes) + "m";
  }
  if (minutes > 0) {
    return String(minutes) + "m " + String(seconds).padStart(2, "0") + "s";
  }
  return String(seconds) + "s";
}

function workflowNextScheduleRunAt(config, intervalMs) {
  const interval = Math.max(60000, Number(intervalMs || 3600000));
  const start = config && config.startTime ? new Date(config.startTime) : new Date();
  const startMs = Number.isFinite(start.getTime()) ? start.getTime() : Date.now();
  const now = Date.now();
  let candidate;
  if (startMs > now) {
    candidate = startMs;
  } else {
    const steps = Math.floor((now - startMs) / interval) + 1;
    candidate = startMs + steps * interval;
  }
  for (let attempt = 0; attempt < 10000; attempt += 1) {
    const date = new Date(candidate);
    if (workflowScheduleAllowsDate(config || {}, date)) {
      return date.toISOString();
    }
    candidate += interval;
  }
  return new Date(candidate).toISOString();
}

function workflowScheduleAllowsDate(config, date) {
  const parts = workflowScheduleLocalDateParts(date, config.timezone || workflowBrowserTimezone());
  const days = Array.isArray(config.daysOfWeek) ? config.daysOfWeek.map(String) : String(config.daysOfWeek || "").split(/[,\\s]+/).filter(Boolean);
  if (days.length && days.indexOf(String(parts.weekday)) < 0) {
    return false;
  }
  const start = workflowScheduleTimeMinutes(config.activeStartTime);
  const end = workflowScheduleTimeMinutes(config.activeEndTime);
  if (start === undefined && end === undefined) {
    return true;
  }
  const minuteOfDay = parts.hour * 60 + parts.minute;
  if (start !== undefined && end !== undefined && end < start) {
    return minuteOfDay >= start || minuteOfDay <= end;
  }
  if (start !== undefined && minuteOfDay < start) {
    return false;
  }
  if (end !== undefined && minuteOfDay > end) {
    return false;
  }
  return true;
}

function workflowScheduleLocalDateParts(date, timezone) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: timezone || "UTC", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(date);
  const part = function(type) {
    const match = parts.find(function(item) { return item.type === type; });
    return match ? match.value : "";
  };
  const weekdays = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    weekday: weekdays[part("weekday")] === undefined ? date.getUTCDay() : weekdays[part("weekday")],
    hour: Number(part("hour")) || 0,
    minute: Number(part("minute")) || 0
  };
}

function workflowScheduleTimeMinutes(value) {
  const match = String(value || "").match(/^(\\d{1,2}):(\\d{2})$/);
  if (!match) {
    return undefined;
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59 ? hour * 60 + minute : undefined;
}

function workflowScheduleIntervalLabel(intervalMs) {
  const value = Number(intervalMs || 3600000);
  const labels = {
    900000: "Every 15 minutes",
    1800000: "Every 30 minutes",
    3600000: "Hourly",
    7200000: "Every 2 hours",
    21600000: "Every 6 hours",
    43200000: "Every 12 hours",
    86400000: "Daily",
    604800000: "Weekly"
  };
  return labels[value] || "Every " + String(Math.round(value / 60000)) + " minutes";
}

function workflowRunHistory(draft) {
  const source = draft && draft.draft && Array.isArray(draft.draft.runHistory) ? draft.draft : draft;
  return Array.isArray(source && source.runHistory) ? source.runHistory : [];
}

function workflowRunStats(draft) {
  const history = workflowRunHistory(draft);
  return history.reduce(function(stats, run) {
    stats.totalRuns += 1;
    if (run.status === "failed") {
      stats.failures += 1;
    }
    stats.completed += Number(run.completedItems || run.processedItems || 0) || 0;
    return stats;
  }, { totalRuns: 0, completed: 0, failures: 0 });
}

function workflowOperationsPanelHtml(draft) {
  normalizeWorkflowOperationsState(draft);
  const selectedRun = workflowOperationsSelectedRun(draft);
  if (selectedRun) {
    return "<section class='workflow-ops-panel'>" +
      workflowOperationsTabsHtml(true, selectedRun) +
      workflowOperationsRunDetailsHtml(selectedRun) +
    "</section>";
  }
  const active = workflowIsActive(draft);
  const managedRuntime = workflowDraftIsManagedRuntimeTemplate(draft);
  const running = Boolean(shellState.settings.workflowBuilder.manualRunRunning);
  const trigger = workflowTriggerSummary(draft);
  const schedule = workflowScheduleSummary(draft);
  const stats = workflowRunStats(draft);
  const recent = workflowRunHistory(draft).slice(0, 6);
  return "<section class='workflow-ops-panel'>" +
    workflowOperationsTabsHtml(false, null) +
    "<header>" +
      "<button class='workflow-active-toggle " + (active ? "active" : "inactive") + "' type='button' data-workflow-active-toggle aria-pressed='" + (active ? "true" : "false") + "'><i class='fa-solid " + (active ? "fa-toggle-on" : "fa-toggle-off") + "' aria-hidden='true'></i><span>" + escapeHtml(managedRuntime ? (active ? "Selected" : "Inactive") : (active ? "Active" : "Inactive")) + "</span></button>" +
    "</header>" +
    "<div class='workflow-ops-metrics'>" +
      workflowOpsMetricHtml(managedRuntime ? "Kind" : "Trigger", managedRuntime ? "Project workflow" : trigger.label) +
      workflowOpsMetricHtml(managedRuntime ? "Workflow" : "Schedule", managedRuntime ? String((draft.template && draft.template.id) || draft.selectedTemplateId || "workflow") : schedule.label) +
      workflowOpsMetricHtml(managedRuntime ? "Status" : "Next run", managedRuntime ? (active ? "Selected for coordinator runs" : "Not selected") : workflowNextRunTimeLabel(draft, active, schedule)) +
      workflowOpsMetricHtml(managedRuntime ? "Execution" : "Countdown", managedRuntime ? "Coordinator project run" : workflowCountdownLabel(schedule.nextRunAt, active)) +
      workflowOpsMetricHtml("Runs", String(stats.totalRuns)) +
      workflowOpsMetricHtml("Failures", String(stats.failures), stats.failures ? "danger" : "") +
    "</div>" +
    "<div class='workflow-run-log'>" +
      "<div class='workflow-run-log-head'><div><h5>Run log</h5><p>" + escapeHtml(recent.length ? "Most recent workflow activity." : "No runs recorded yet. Tests and future scheduled runs will appear here.") + "</p></div>" +
        "<button class='workflow-run-again-button" + (running ? " is-running" : "") + "' type='button' data-workflow-run-manual aria-label='" + escapeAttr(running ? "Workflow run in progress" : "Run Workflow") + "' data-workflow-tooltip='" + escapeAttr(running ? "Workflow run in progress" : "Run Workflow") + "'" + (running ? " disabled" : "") + "><i class='fa-solid " + (running ? "fa-circle-notch workflow-spin" : "fa-bolt") + "' aria-hidden='true'></i></button></div>" +
      (recent.length ? recent.map(workflowRunLogRowHtml).join("") : "") +
    "</div>" +
  "</section>";
}

function workflowOperationsTabsHtml(detailsOpen, run) {
  const runLabel = run && (run.trigger || workflowRunDialogTitle(run)) ? String(run.trigger || workflowRunDialogTitle(run)) : "Run details";
  return "<div class='workflow-ops-tabs' role='tablist' aria-label='Operations view'>" +
    "<button type='button' role='tab' data-workflow-close-run-details aria-selected='" + (detailsOpen ? "false" : "true") + "'><i class='fa-solid fa-list' aria-hidden='true'></i><span>Run log</span></button>" +
    (detailsOpen ? "<button class='active' type='button' role='tab' aria-selected='true'><i class='fa-solid fa-bug' aria-hidden='true'></i><span>" + escapeHtml(runLabel) + "</span><i class='fa-solid fa-xmark' aria-hidden='true' data-workflow-close-run-details></i></button>" : "") +
  "</div>";
}

function workflowOperationsSelectedRun(draft) {
  const builder = shellState.settings.workflowBuilder;
  const runId = builder.operationsRunId || "";
  if (!runId) {
    return null;
  }
  const run = findWorkflowRunForOverlay(runId, builder.operationsWorkflowId || "");
  if (run) {
    return run;
  }
  builder.operationsRunId = "";
  builder.operationsWorkflowId = "";
  return null;
}

function workflowOperationsRunDetailsHtml(run) {
  return "<div class='workflow-operations-run-detail' data-workflow-operations-run-id='" + escapeAttr(String(run.id || "")) + "'>" +
    workflowRunPanelSummaryHtml(run) +
    workflowRunPanelLinkedRunsHtml(run) +
    workflowRunPanelMainHtml(run) +
  "</div>";
}

function workflowOpsMetricHtml(label, value, tone) {
  return "<span class='" + escapeAttr(tone || "") + "'><small>" + escapeHtml(label) + "</small><b>" + escapeHtml(value || "none") + "</b></span>";
}

function workflowRunLogRowHtml(run) {
  const status = run.status || "completed";
  const runId = String(run.id || "");
  const meta = workflowRunLogMeta(run);
  return "<article class='workflow-run-log-row " + escapeAttr(status) + "' role='button' tabindex='0' data-workflow-run-log-id='" + escapeAttr(runId) + "'>" +
    "<span>" + workflowRunStatusIconHtml(status) + "</span>" +
    "<div><b>" + escapeHtml(run.trigger || "Manual run") + "</b><small>" + escapeHtml(meta) + "</small>" + (run.error ? "<p>" + escapeHtml(workflowFriendlyErrorMessage(run.error)) + "</p>" : "") + "</div>" +
    "<em>" + escapeHtml(status) + "</em>" +
  "</article>";
}

function workflowRunLogMeta(run) {
  const parts = [];
  const when = workflowRunLogTimestamp(run.startedAt || run.finishedAt || "");
  if (when) {
    parts.push(when);
  }
  if (run.status === "running") {
    parts.push("active work");
  } else if (run.status === "waiting_for_approval") {
    parts.push("approval requested");
  } else if (run.status === "queued") {
    parts.push("queued");
  } else if (run.status === "paused") {
    parts.push("paused");
  } else if (run.durationMs) {
    parts.push(workflowDurationLabel(run.durationMs));
  }
  if (Array.isArray(run.queuedRunIds) && run.queuedRunIds.length > 0) {
    parts.push(String(run.queuedRunIds.length) + " queued");
  }
  return parts.join(" · ");
}

function workflowRunLogTimestamp(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return "";
  }
  const now = new Date();
  const sameDay = date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
  return date.toLocaleString(undefined, sameDay ? {
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short"
  } : {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short"
  });
}

function workflowRunStatusIconHtml(status) {
  if (status === "running") {
    return "<i class='fa-solid fa-circle-notch workflow-spin' aria-hidden='true'></i>";
  }
  if (status === "waiting_for_approval" || status === "queued") {
    return workflowTestStatusIconHtml("running");
  }
  if (status === "failed" || status === "rejected" || status === "canceled") {
    return workflowTestStatusIconHtml("failed");
  }
  return workflowTestStatusIconHtml("passed");
}

function openWorkflowRunPanel(runId, workflowId) {
  const run = findWorkflowRunForOverlay(runId, workflowId || "");
  if (!run) {
    return;
  }
  closeWorkflowRunOverlay();
  if (shellState.view === "workflows" && shellState.settings.workflowBuilder.view === "editor") {
    openWorkflowRunInOperationsPanel(run, workflowId || "");
    return;
  }
  const queuedIds = workflowRunQueuedIds(run);
  if (queuedIds.length === 1 && typeof openRunPanel === "function") {
    shellState.artifactPanel.workflowRunContext = null;
    void openRunPanel(queuedIds[0]);
    return;
  }
  renderWorkflowRunInspectorPanel(run, workflowId || "");
}

function openWorkflowRunInOperationsPanel(run, workflowId) {
  const builder = shellState.settings.workflowBuilder;
  builder.operationsRunId = String(run.id || "");
  builder.operationsWorkflowId = workflowId || builder.activeWorkflowId || "";
  builder.operationsRunSnapshot = JSON.stringify(run || {});
  builder.activeToolbarPanel = "operations";
  builder.lastToolbarPanel = "operations";
  builder.settingsPanelOpen = false;
  builder.settingsPanelAttachment = "";
  if (shellState.artifactPanel) {
    shellState.artifactPanel.workflowRunContext = null;
    shellState.artifactPanel.open = false;
    if (typeof applyPanelState === "function") {
      applyPanelState();
    }
  }
  renderSettingsDetail();
}

function refreshOpenWorkflowRunPanel() {
  if (workflowOperationsRunPanelIsOpen()) {
    const content = document.querySelector("[data-workflow-toolbar-panel='operations'] .workflow-toolbar-panel-body");
    const scrollTop = content ? content.scrollTop : 0;
    const builder = shellState.settings.workflowBuilder;
    const run = findWorkflowRunForOverlay(builder.operationsRunId || "", builder.operationsWorkflowId || "");
    if (!run) {
      closeWorkflowRunDetailsPanel();
      return;
    }
    const snapshot = JSON.stringify(run);
    if (builder.operationsRunSnapshot === snapshot) {
      return;
    }
    builder.operationsRunSnapshot = snapshot;
    const details = document.querySelector("[data-workflow-operations-run-id]");
    if (details) {
      details.outerHTML = workflowOperationsRunDetailsHtml(run);
    } else {
      renderSettingsDetail();
    }
    if (content) {
      content.scrollTop = scrollTop;
    }
    return;
  }
  const context = shellState.artifactPanel && shellState.artifactPanel.workflowRunContext;
  if (!workflowRunPanelIsOpen() || !context || !context.runId) {
    return;
  }
  const run = findWorkflowRunForOverlay(context.runId, context.workflowId || "");
  if (!run) {
    return;
  }
  const content = document.getElementById("artifact-panel-content");
  const scrollTop = content ? content.scrollTop : 0;
  renderWorkflowRunInspectorPanel(run, context.workflowId || "");
  if (content) {
    content.scrollTop = scrollTop;
  }
}

function workflowRunPanelIsOpen() {
  if (workflowOperationsRunPanelIsOpen()) {
    return true;
  }
  const context = shellState.artifactPanel && shellState.artifactPanel.workflowRunContext;
  return Boolean(context && context.runId && shellState.artifactPanel.open && (!shellState.artifactPanel.view || shellState.artifactPanel.view === shellState.view));
}

function workflowOperationsRunPanelIsOpen() {
  const builder = shellState.settings.workflowBuilder || {};
  return Boolean(shellState.view === "workflows" && builder.view === "editor" && builder.activeToolbarPanel === "operations" && builder.operationsRunId);
}

function workflowRunStatusIsLive(status) {
  const value = String(status || "").toLowerCase();
  return value === "running" || value === "queued" || value === "waiting_for_approval" || value === "paused";
}

function closeWorkflowRunDetailsPanel() {
  const builder = shellState.settings.workflowBuilder;
  builder.operationsRunId = "";
  builder.operationsWorkflowId = "";
  builder.operationsRunSnapshot = "";
  if (builder.activeToolbarPanel !== "operations") {
    builder.activeToolbarPanel = "operations";
  }
  renderSettingsDetail();
}

function renderWorkflowRunInspectorPanel(run, workflowId) {
  shellState.artifactPanel.open = true;
  shellState.artifactPanel.view = shellState.view;
  shellState.artifactPanel.contextSessionId = "";
  shellState.artifactPanel.contextRunId = "";
  shellState.artifactPanel.workflowRunContext = { runId: String(run.id || ""), workflowId: workflowId || "" };
  shellState.artifactPanel.tabs = [];
  shellState.artifactPanel.activeTabKey = "";
  applyPanelState();
  renderArtifactPanelTabs();
  document.querySelector(".panel-kicker").textContent = "Workflow run";
  document.getElementById("artifact-panel-title").textContent = run.trigger || workflowRunDialogTitle(run);
  document.getElementById("artifact-panel-meta").textContent = [
    run.status || "unknown",
    workflowRunDialogMeta(run),
    String(run.id || "")
  ].filter(Boolean).join(" · ");
  document.getElementById("artifact-panel-content").innerHTML =
    "<div class='session-detail run-panel-detail workflow-run-panel-detail'>" +
      workflowRunPanelSummaryHtml(run) +
      workflowRunPanelLinkedRunsHtml(run) +
      workflowRunPanelMainHtml(run) +
    "</div>";
}

function workflowRunPanelSummaryHtml(run) {
  const status = run.status || "completed";
  const nodes = Array.isArray(run.nodes) ? run.nodes : [];
  const failure = nodes.find(function(node) { return node && node.status === "failed"; }) || null;
  const runId = workflowRunShortId(run);
  return "<section class='workflow-run-dialog-summary " + escapeAttr(status) + "'>" +
    "<span>" + workflowRunStatusIconHtml(status) + "</span>" +
    "<div><b>" + escapeHtml(titleCase(status)) + "</b>" +
      (runId ? "<small>Run " + escapeHtml(runId) + "</small>" : "") +
      "<p>" + escapeHtml(workflowRunSummary(run, failure)) + "</p></div>" +
  "</section>";
}

function workflowRunShortId(run) {
  const id = String(run && run.id || "");
  if (!id) {
    return "";
  }
  const numeric = id.match(/(\\d{4,})$/);
  if (numeric) {
    return "#" + numeric[1].slice(-6);
  }
  return id.length > 14 ? id.slice(0, 8) + "..." + id.slice(-4) : id;
}

function workflowRunPanelLinkedRunsHtml(run) {
  const ids = workflowRunQueuedIds(run);
  if (!ids.length) {
    return "";
  }
  return "<section class='detail-row workflow-run-linked-runs'><span>Coordinator runs</span><div class='workflow-run-queued-runs'>" +
    ids.map(function(id) {
      const detail = workflowRunQueuedDetail(run, id);
      const status = String(detail.status || "queued");
      const stage = detail.currentStage ? " · " + String(detail.currentStage) : "";
      const template = detail.workflowTemplateId ? String(detail.workflowTemplateId) : "Coordinator run";
      return "<div class='workflow-run-queued-run " + escapeAttr(status) + "'>" +
        "<span>" + workflowRunStatusIconHtml(status) + "</span>" +
        "<div><b>" + escapeHtml(template) + "</b><small>" + escapeHtml(status + stage + " · " + id) + "</small></div>" +
        "<button class='quiet-button' type='button' data-open-inspector-run-id='" + escapeAttr(id) + "'>Open run</button>" +
      "</div>";
    }).join("") +
  "</div></section>";
}

function workflowRunPanelMainHtml(run) {
  const status = run.status || "completed";
  const nodes = Array.isArray(run.nodes) ? run.nodes : [];
  const failure = nodes.find(function(node) { return node && node.status === "failed"; }) || null;
  return (status === "failed" ? workflowRunRecommendationHtml(run, failure) : workflowRunOutputHtml(run, nodes)) +
    "<section class='workflow-run-steps'><h4>Steps</h4>" + (nodes.length ? nodes.map(workflowRunStepHtml).join("") : "<p class='muted'>No step details were recorded for this run.</p>") + "</section>" +
    workflowQueuedRunDetailsHtml(run);
}

function workflowRunQueuedIds(run) {
  return Array.isArray(run && run.queuedRunIds)
    ? Array.from(new Set(run.queuedRunIds.map(function(id) { return String(id || ""); }).filter(Boolean)))
    : [];
}

function workflowRunQueuedDetail(run, runId) {
  const details = Array.isArray(run && run.queuedRunDetails) ? run.queuedRunDetails : [];
  return details.find(function(item) { return item && String(item.id || "") === String(runId || ""); }) || { id: runId };
}

function openWorkflowRunOverlay(runId, workflowId) {
  const run = findWorkflowRunForOverlay(runId, workflowId || "");
  if (!run) {
    return;
  }
  const overlay = ensureWorkflowRunOverlay();
  overlay.dataset.workflowRunOverlayId = String(run.id || "");
  overlay.hidden = false;
  overlay.innerHTML = workflowRunOverlayHtml(run);
}

function findWorkflowRunForOverlay(runId, workflowId) {
  const id = String(runId || "");
  if (!id) {
    return null;
  }
  const current = workflowRunHistory(shellState.settings.draft || {}).find(function(item) {
    return String(item.id || "") === id;
  });
  if (current) {
    return current;
  }
  const workflows = typeof workflowLibraryWithLegacyDraft === "function" ? workflowLibraryWithLegacyDraft() : [];
  const ordered = workflowId
    ? workflows.slice().sort(function(left, right) {
        return String(left.id || "") === String(workflowId || "") ? -1 : String(right.id || "") === String(workflowId || "") ? 1 : 0;
      })
    : workflows;
  for (let index = 0; index < ordered.length; index += 1) {
    const run = workflowRunHistory(ordered[index]).find(function(item) {
      return String(item.id || "") === id;
    });
    if (run) {
      return run;
    }
  }
  return null;
}

function refreshOpenWorkflowRunOverlay() {
  const overlay = document.getElementById("workflow-run-overlay");
  if (!overlay || overlay.hidden) {
    return;
  }
  const history = workflowRunHistory(shellState.settings.draft || {});
  if (!history.length) {
    closeWorkflowRunOverlay();
    return;
  }
  const currentId = overlay.dataset.workflowRunOverlayId || "";
  const current = history.find(function(item) { return String(item.id || "") === String(currentId); });
  const run = current && current.status !== "running" ? current : history[0];
  const scrollSnapshot = captureWorkflowRunOverlayScroll(overlay);
  overlay.dataset.workflowRunOverlayId = String(run.id || "");
  overlay.innerHTML = workflowRunOverlayHtml(run);
  restoreWorkflowRunOverlayScroll(overlay, scrollSnapshot);
}

function workflowRunOverlayIsOpen() {
  const overlay = document.getElementById("workflow-run-overlay");
  return Boolean(overlay && !overlay.hidden);
}

function captureWorkflowRunOverlayScroll(overlay) {
  return Array.from(overlay.querySelectorAll(".workflow-run-recommendation, .workflow-run-output, .workflow-run-steps, .workflow-run-output pre")).map(function(element, index) {
    return {
      index,
      selector: element.className || element.tagName,
      scrollTop: element.scrollTop,
      scrollLeft: element.scrollLeft
    };
  });
}

function restoreWorkflowRunOverlayScroll(overlay, snapshots) {
  const elements = Array.from(overlay.querySelectorAll(".workflow-run-recommendation, .workflow-run-output, .workflow-run-steps, .workflow-run-output pre"));
  (snapshots || []).forEach(function(snapshot) {
    const element = elements[snapshot.index];
    if (!element) {
      return;
    }
    element.scrollTop = Number(snapshot.scrollTop || 0);
    element.scrollLeft = Number(snapshot.scrollLeft || 0);
  });
}

function closeWorkflowRunOverlay() {
  const overlay = document.getElementById("workflow-run-overlay");
  if (overlay) {
    overlay.hidden = true;
    overlay.innerHTML = "";
    overlay.dataset.workflowRunOverlayId = "";
  }
}

function ensureWorkflowRunOverlay() {
  let overlay = document.getElementById("workflow-run-overlay");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "workflow-run-overlay";
    overlay.className = "workflow-run-overlay";
    overlay.hidden = true;
    document.body.appendChild(overlay);
  }
  return overlay;
}

function workflowRunOverlayHtml(run) {
  const status = run.status || "completed";
  const failed = status === "failed";
  const nodes = Array.isArray(run.nodes) ? run.nodes : [];
  const failure = nodes.find(function(node) { return node && node.status === "failed"; }) || null;
  return "<div class='workflow-run-dialog' role='dialog' aria-modal='false' aria-label='Workflow run details'" + workflowRunOverlayStyleAttr() + ">" +
    "<header class='workflow-run-dialog-head' data-workflow-run-drag-handle>" +
      "<div><p>" + escapeHtml(run.trigger || "Workflow run") + "</p><h3>" + escapeHtml(workflowRunDialogTitle(run)) + "</h3><span>" + escapeHtml(workflowRunDialogMeta(run)) + "</span></div>" +
      "<div class='workflow-run-dialog-head-actions'>" +
        "<button class='panel-icon' type='button' data-workflow-run-manual aria-label='Run workflow again' title='Run workflow again'><i class='fa-solid fa-bolt' aria-hidden='true'></i></button>" +
        "<button class='panel-icon' type='button' data-workflow-run-overlay-close aria-label='Close run details'><i class='fa-solid fa-xmark' aria-hidden='true'></i></button>" +
      "</div>" +
    "</header>" +
    "<section class='workflow-run-dialog-summary " + escapeAttr(status) + "'>" +
      "<span>" + workflowRunStatusIconHtml(status) + "</span>" +
      "<div><b>" + escapeHtml(titleCase(status)) + "</b><p>" + escapeHtml(workflowRunSummary(run, failure)) + "</p></div>" +
    "</section>" +
    (failed ? workflowRunRecommendationHtml(run, failure) : workflowRunOutputHtml(run, nodes)) +
    "<section class='workflow-run-steps'><h4>Steps</h4>" + (nodes.length ? nodes.map(workflowRunStepHtml).join("") : "<p class='muted'>No step details were recorded for this run.</p>") + "</section>" +
    workflowQueuedRunDetailsHtml(run) +
  "</div>";
}

function workflowRunOverlayStyleAttr() {
  const position = shellState.settings.workflowBuilder.runOverlayPosition;
  if (!position || !Number.isFinite(Number(position.x)) || !Number.isFinite(Number(position.y))) {
    return "";
  }
  const x = Math.max(12, Math.round(Number(position.x)));
  const y = Math.max(12, Math.round(Number(position.y)));
  return " style='position:absolute; left:" + escapeAttr(String(x)) + "px; top:" + escapeAttr(String(y)) + "px;'";
}

function workflowRunDialogTitle(run) {
  if (run.status === "running") {
    return "Run in progress";
  }
  if (run.status === "waiting_for_approval") {
    return "Approval requested";
  }
  if (run.status === "queued") {
    return "Run queued";
  }
  if (run.status === "paused") {
    return "Run paused";
  }
  if (run.status === "rejected") {
    return "Run rejected";
  }
  if (run.status === "canceled") {
    return "Run canceled";
  }
  return run.status === "failed" ? "Run failed" : "Run completed";
}

function workflowRunDialogMeta(run) {
  const parts = [];
  if (run.startedAt) {
    parts.push("Started " + workflowFullDateTime(run.startedAt));
  }
  if (run.finishedAt) {
    parts.push("Finished " + workflowFullDateTime(run.finishedAt));
  }
  if (run.durationMs) {
    parts.push(workflowDurationLabel(run.durationMs));
  }
  return parts.filter(Boolean).join(" · ");
}

function workflowRunSummary(run, failure) {
  if (run.status === "running") {
    return run.summary || "This scheduled workflow is currently running.";
  }
  if (run.status === "waiting_for_approval") {
    return run.summary || "The linked coordinator run is waiting for approval before it can finish.";
  }
  if (run.status === "queued" || run.status === "paused") {
    return run.summary || "The linked coordinator run has not completed yet.";
  }
  if (run.status === "rejected" || run.status === "canceled") {
    return run.summary || "The linked coordinator run was rejected or canceled.";
  }
  const linkedFailure = workflowRunLinkedFailure(run);
  if (linkedFailure) {
    return workflowFriendlyErrorMessage(linkedFailure.lastFailureReason || run.error || run.summary || "A delegated coordinator run failed.");
  }
  if (failure) {
    return workflowFriendlyErrorMessage(failure.error || run.error || run.summary || "A workflow step failed.");
  }
  if (run.error) {
    return workflowFriendlyErrorMessage(run.error);
  }
  return run.summary || "The workflow finished successfully.";
}

function workflowRunRecommendationHtml(run, failure) {
  if (workflowRunWasRejected(run) || run.status === "canceled") {
    return "<section class='workflow-run-recommendation'><h4>Next step</h4><p>" + escapeHtml(run.recommendedFix || "The request was rejected. Correct the agent request or run instructions, then retry the delegated coordinator run.") + "</p></section>";
  }
  if (run.recommendedFix) {
    return "<section class='workflow-run-recommendation'><h4>Recommended fix</h4><p>" + escapeHtml(String(run.recommendedFix)) + "</p>" +
      workflowRunRepairButtonHtml(run) +
    "</section>";
  }
  const message = workflowFriendlyErrorMessage((failure && failure.error) || run.error || run.summary || "");
  return "<section class='workflow-run-recommendation'><h4>Recommended fix</h4><p>" + escapeHtml(workflowRunRecommendation(message, failure)) + "</p>" +
    workflowRunRepairButtonHtml(run) +
  "</section>";
}

function workflowRunRepairButtonHtml(run) {
  if (workflowRunWasRejected(run) || run.status === "canceled") {
    return "";
  }
  const disabled = shellState.settings.workflowBuilder.assistRunning || shellState.settings.workflowBuilder.repairRunningRunId ? " disabled" : "";
  return (
    "<button class='workflow-repair-button' type='button' data-workflow-repair-run-id='" + escapeAttr(String(run.id || "")) + "'" + disabled + "><i class='fa-solid fa-wand-magic-sparkles' aria-hidden='true'></i> Repair with Assistant</button>" +
    ""
  );
}

function workflowRunWasRejected(run) {
  if (run && run.status === "rejected") {
    return true;
  }
  const details = Array.isArray(run && run.queuedRunDetails) ? run.queuedRunDetails : [];
  return details.some(function(detail) {
    if (!detail) {
      return false;
    }
    if (detail.status === "rejected") {
      return true;
    }
    const approvals = Array.isArray(detail.approvals) ? detail.approvals : [];
    return approvals.some(function(approval) {
      return approval && approval.status === "rejected";
    });
  });
}

function workflowRunLinkedFailure(run) {
  const details = Array.isArray(run.queuedRunDetails) ? run.queuedRunDetails : [];
  return details.find(function(detail) {
    const status = detail && detail.status ? String(detail.status) : "";
    return status === "failed";
  }) || null;
}

function workflowRunRecommendation(message, failure) {
  const text = String(message || "").toLowerCase();
  if (/approved.*repo.*write.*bundle.*mismatch|write.*bundle.*mismatch|approved.*patch.*mismatch|approved.*bundle.*mismatch/.test(text)) {
    return "The reviewed patch no longer matches the current project files. Open the queued run, review the latest diff, then retry so a fresh approval is created from the current file state.";
  }
  if (/missing|required|empty/.test(text)) {
    return "Open the failed step settings and fill in the required field, then test that node again.";
  }
  if (/oauth|account|scope|permission|access/.test(text) || workflowRoleConnectorId(failure && failure.role)) {
    const connector = workflowRoleConnectorId(failure && failure.role);
    return "Check the " + (connector ? connector + " " : "") + "account connection, granted permissions, and selected account for the failed step.";
  }
  if (/json|parse|template/.test(text)) {
    return "Check the template or output format for this step. The next step expects structured data it can parse.";
  }
  return "Open the failed step, review its configuration, then run a node test before reactivating the schedule.";
}

function workflowRoleConnectorId(role) {
  const value = String(role || "");
  const match = value.match(/^([a-z0-9_-]+)\./i);
  if (!match) {
    return "";
  }
  return match[1];
}

function workflowRunOutputHtml(run, nodes) {
  const artifactsHtml = workflowRunOutputArtifactsHtml(run, nodes);
  if (!artifactsHtml) {
    return "<section class='workflow-run-output'><h4>Assets</h4><p class='muted'>No assets were recorded for this run.</p></section>";
  }
  return "<section class='workflow-run-output'><h4>Assets</h4>" + artifactsHtml + "</section>";
}

function workflowRunOutputArtifactsHtml(run, nodes) {
  const artifacts = workflowRunOutputArtifacts(nodes);
  if (!artifacts.length) {
    return "";
  }
  const runId = String(run && run.id || "");
  return "<div class='workflow-run-artifact-list'>" + artifacts.map(function(artifact) {
    return "<button class='workflow-run-artifact-row' type='button' data-artifact-run-id='" + escapeAttr(runId) + "' data-artifact-path='" + escapeAttr(artifact.path) + "'>" +
      "<span><i class='" + escapeAttr(workflowRunArtifactIcon(artifact.path)) + "' aria-hidden='true'></i></span>" +
      "<div><b>" + escapeHtml(workflowRunArtifactLabel(artifact.path)) + "</b></div>" +
    "</button>";
  }).join("") + "</div>";
}

function workflowRunArtifactIcon(artifactPath) {
  return String(artifactPath || "").toLowerCase().endsWith(".json") ? "fa-solid fa-code" : "fa-regular fa-file-lines";
}

function workflowRunArtifactLabel(artifactPath) {
  const value = String(artifactPath || "").toLowerCase();
  if (value.endsWith(".json")) {
    return "summary.json";
  }
  if (value.endsWith(".md") || value.endsWith(".markdown")) {
    return "Summary.md";
  }
  const parts = String(artifactPath || "").split("/");
  return parts[parts.length - 1] || "Output";
}

function workflowRunOutputArtifacts(nodes) {
  const primary = workflowRunPrimaryOutputNode(nodes || []);
  const primaryArtifacts = primary ? workflowRunOutputArtifactsForNode(primary) : [];
  if (primaryArtifacts.length) {
    return primaryArtifacts;
  }
  const seen = new Set();
  const rows = [];
  (nodes || []).forEach(function(node) {
    workflowRunOutputArtifactsForNode(node).forEach(function(item) {
      const artifactPath = String(item.path || "");
      if (!artifactPath || seen.has(artifactPath)) {
        return;
      }
      seen.add(artifactPath);
      rows.push({ path: artifactPath, label: item.label });
    });
  });
  return rows;
}

function workflowRunOutputArtifactsForNode(node) {
  const output = node && node.output && typeof node.output === "object" ? node.output : null;
  if (!output) {
    return [];
  }
  return [
    { path: output.artifactPath },
    { path: output.assetPath },
    { path: output.displayArtifactPath }
  ].filter(function(item) {
    return item.path;
  });
}

function workflowRunPrimaryOutputNode(nodes) {
  const candidates = (nodes || []).filter(function(node) {
    return node && node.output !== undefined && node.output !== null && !workflowRunRoleIsTrigger(node.role);
  });
  return candidates.reverse().find(function(node) {
    const output = node.output || {};
    return output.finalOutput || output.queuedRunId || output.runId || output.request || output.message || output.title || output.kind === "tool-executing-agent";
  }) || candidates[0] || null;
}

function workflowRunDisplayOutput(output) {
  if (output && typeof output === "object" && output.finalOutput && typeof output.finalOutput === "object") {
    return output.finalOutput;
  }
  return output;
}

function workflowRunMetricsHtml(nodes) {
  const metrics = workflowRunMetrics(nodes);
  if (metrics.length === 0) {
    return "";
  }
  return "<div class='workflow-run-metrics'>" + metrics.map(function(item) {
    return "<span><b>" + escapeHtml(String(item.value)) + "</b><small>" + escapeHtml(item.label) + "</small></span>";
  }).join("") + "</div>";
}

function workflowRunMetrics(nodes) {
  const metrics = { matched: 0, read: 0, parsed: 0, queued: 0, marked: 0 };
  (nodes || []).forEach(function(node) {
    const calls = node && node.output && typeof node.output === "object" && Array.isArray(node.output.toolCalls) ? node.output.toolCalls : [];
    calls.forEach(function(call) {
      const name = call && call.name ? String(call.name) : "";
      const output = call && call.output && typeof call.output === "object" ? call.output : {};
      if (name === "gmail.search-messages") {
        const messages = Array.isArray(output.messages) ? output.messages.length : 0;
        const estimate = Number(output.resultSizeEstimate);
        metrics.matched += Number.isFinite(estimate) ? estimate : messages;
      } else if (name === "gmail.read-message") {
        metrics.read += 1;
      } else if (name === "email.parse-work-request" && output.valid !== false) {
        metrics.parsed += 1;
      } else if (name === "coordinator.queue-from-request" && output.runId) {
        metrics.queued += 1;
      } else if (name === "gmail.mark-processed" && output.processed) {
        metrics.marked += 1;
      }
    });
  });
  return [
    { label: "emails matched", value: metrics.matched },
    { label: "emails read", value: metrics.read },
    { label: "requests parsed", value: metrics.parsed },
    { label: "coordinator runs", value: metrics.queued },
    metrics.marked ? { label: "emails marked", value: metrics.marked } : null
  ].filter(function(item) { return item && Number(item.value) > 0; });
}

function workflowQueuedRunDetailsHtml(run) {
  const ids = Array.isArray(run.queuedRunIds) ? run.queuedRunIds.map(function(id) { return String(id || ""); }).filter(Boolean) : [];
  if (!ids.length) {
    return "";
  }
  const details = Array.isArray(run.queuedRunDetails) ? run.queuedRunDetails : [];
  return "<footer class='workflow-run-dialog-actions workflow-run-queued-runs'>" + ids.map(function(id) {
    const detail = details.find(function(item) { return item && String(item.id || "") === id; }) || { id: id };
    const status = String(detail.status || "queued");
    const stage = detail.currentStage ? " · " + String(detail.currentStage) : "";
    const template = detail.workflowTemplateId ? String(detail.workflowTemplateId) : "Coordinator run";
    const reason = detail.lastFailureReason ? workflowFriendlyErrorMessage(detail.lastFailureReason) : "";
    const findings = Array.isArray(detail.failureFindings) ? detail.failureFindings.map(function(item) { return String(item || ""); }).filter(Boolean).slice(0, 3) : [];
    const repair = workflowQueuedRunRepairText(detail);
    const fix = detail.recommendedFix ? String(detail.recommendedFix) : "";
    return "<div class='workflow-run-queued-run " + escapeAttr(status) + "'>" +
      "<span>" + workflowRunStatusIconHtml(status) + "</span>" +
      "<div><b>" + escapeHtml(template) + "</b><small>" + escapeHtml(status + stage + " · " + id) + "</small>" +
        (reason ? "<p>" + escapeHtml(reason) + "</p>" : "") +
        (findings.length ? "<ul>" + findings.map(function(finding) { return "<li>" + escapeHtml(finding) + "</li>"; }).join("") + "</ul>" : "") +
        (repair ? "<em>" + escapeHtml(repair) + "</em>" : "") +
        (fix ? "<p class='workflow-run-queued-fix'>" + escapeHtml(fix) + "</p>" : "") +
        workflowQueuedRunApprovalsHtml(detail, id) +
      "</div>" +
      "<button class='quiet-button' type='button' data-open-inspector-run-id='" + escapeAttr(id) + "'>Open run</button>" +
    "</div>";
  }).join("") + "</footer>";
}

function workflowQueuedRunApprovalsHtml(detail, runId) {
  const approvals = Array.isArray(detail && detail.approvals) ? detail.approvals : [];
  if (!approvals.length) {
    return "";
  }
  return "<div class='workflow-run-approval-actions'>" + approvals.map(function(approval) {
    if (!approval || approval.status !== "pending") {
      const note = typeof approvalReviewerNote === "function" ? approvalReviewerNote(approval && approval.reviewerDecision || "") : "";
      const status = approval && approval.status ? String(approval.status) : "decided";
      return "<article class='workflow-run-approval-history " + escapeAttr(status) + "'>" +
        "<b>" + escapeHtml(titleCase(status) + " " + String(approval && approval.actionType || "approval")) + "</b>" +
        (note ? "<p>" + escapeHtml(note) + "</p>" : "<p>No reviewer note recorded.</p>") +
      "</article>";
    }
    const artifactLinks = typeof approvalArtifactLinks === "function" ? approvalArtifactLinks(approval) : [];
    return (typeof runArtifactLinksHtml === "function" ? runArtifactLinksHtml(runId, artifactLinks) : "") +
      (typeof approvalDecisionCardHtml === "function" ? approvalDecisionCardHtml(approval, runId) : "");
  }).join("") + "</div>";
}

function workflowQueuedRunRepairText(detail) {
  const used = Number(detail && detail.repairAttempts);
  const max = Number(detail && detail.maxRepairAttempts);
  if (Number.isFinite(used) && Number.isFinite(max)) {
    return "Repair retries used: " + String(used) + " of " + String(max);
  }
  if (Number.isFinite(used) && used > 0) {
    return "Repair retries used: " + String(used);
  }
  if (Number.isFinite(max) && max > 0) {
    return "Repair retries allowed: " + String(max);
  }
  return "";
}

function workflowRunRoleIsTrigger(role) {
  const value = String(role || "");
  return value === "trigger" || value.indexOf("trigger.") === 0 || value.indexOf("trigger:") === 0;
}

function workflowRunStepHtml(node) {
  const status = node.status || "pending";
  const details = workflowRunStepDetailsHtml(node);
  return "<article class='workflow-run-step " + escapeAttr(status) + "'>" +
    "<span>" + workflowRunStatusIconHtml(status) + "</span>" +
    "<div><header><b>" + escapeHtml(node.label || node.role || node.nodeId || "Workflow step") + "</b><small>" + escapeHtml(node.role || node.nodeId || "") + "</small></header>" +
      (node.error ? "<p>" + escapeHtml(workflowFriendlyErrorMessage(node.error)) + "</p>" : "") +
      details +
    "</div>" +
  "</article>";
}

function workflowRunStepDetailsHtml(node) {
  if (!node || !node.output || typeof node.output !== "object") {
    return "";
  }
  const output = node.output;
  if (Array.isArray(output.toolCalls) && output.toolCalls.length > 0) {
    return "<div class='workflow-run-tool-calls'>" + output.toolCalls.map(workflowRunToolCallHtml).join("") + "</div>";
  }
  const summary = workflowRunToolSummary(node.role, output);
  return summary ? "<p>" + escapeHtml(summary) + "</p>" : "";
}

function workflowRunToolCallHtml(call) {
  const name = call && call.name ? String(call.name) : "tool";
  const summary = workflowRunToolSummary(name, call && call.output);
  const reason = call && call.reason ? String(call.reason) : "";
  return "<div class='workflow-run-tool-call'>" +
    "<b>" + escapeHtml(workflowToolDisplayName(name)) + "</b>" +
    "<small>" + escapeHtml(summary || reason || name) + "</small>" +
  "</div>";
}

function workflowRunToolSummary(name, output) {
  if (!output || typeof output !== "object") {
    return "";
  }
  const tool = String(name || "");
  if (tool === "gmail.search-messages") {
    const messages = Array.isArray(output.messages) ? output.messages.length : 0;
    const estimate = Number(output.resultSizeEstimate);
    const matched = Number.isFinite(estimate) ? estimate : messages;
    return "Matched " + matched + " email" + (matched === 1 ? "" : "s") + (messages !== matched ? " · loaded " + messages : "");
  }
  if (tool === "gmail.read-message") {
    const headers = output.headers && typeof output.headers === "object" ? output.headers : {};
    const subject = headers.subject || output.subject || output.snippet || output.id || "message";
    return "Read " + String(subject);
  }
  if (tool === "email.parse-work-request") {
    const valid = output.valid === false ? "Invalid" : "Parsed";
    const request = output.request || (output.fields && output.fields.request);
    const errors = Array.isArray(output.errors) && output.errors.length ? " · " + output.errors.join(", ") : "";
    return valid + (request ? " request: " + compactText(String(request), 120) : " email fields") + errors;
  }
  if (tool === "coordinator.queue-from-request") {
    const template = output.workflowTemplateId ? String(output.workflowTemplateId) : "workflow";
    const runId = output.runId ? " · run " + String(output.runId) : "";
    const project = output.projectName || output.repoPath ? " · " + String(output.projectName || output.repoPath) : "";
    return "Queued " + template + project + runId;
  }
  if (tool === "gmail.check-processed") {
    return output.processed ? "Already processed" : "Not processed yet";
  }
  if (tool === "gmail.mark-processed") {
    return output.processed ? "Marked email processed" : "Email not marked processed";
  }
  if (tool === "notify.dashboard") {
    return output.message || output.title ? compactText(String(output.message || output.title), 140) : "Notification sent";
  }
  if (output.runId) {
    return "Queued run " + String(output.runId);
  }
  if (output.message || output.summary) {
    return compactText(String(output.message || output.summary), 140);
  }
  return "";
}

function workflowToolDisplayName(name) {
  const labels = {
    "gmail.search-messages": "Gmail search",
    "gmail.read-message": "Gmail read",
    "gmail.check-processed": "Check processed",
    "gmail.mark-processed": "Mark processed",
    "email.parse-work-request": "Email parser",
    "coordinator.queue-from-request": "Coordinator handoff",
    "notify.dashboard": "Notification"
  };
  return labels[name] || name;
}

function compactText(value, maxLength) {
  const text = String(value || "").replace(/\\s+/g, " ").trim();
  const limit = Number(maxLength || 120);
  return text.length > limit ? text.slice(0, Math.max(0, limit - 1)) + "…" : text;
}

function workflowDurationLabel(durationMs) {
  const ms = Number(durationMs || 0);
  if (!ms) return "";
  if (ms < 1000) return String(ms) + " ms";
  return String(Math.round(ms / 100) / 10) + " s";
}

function recordWorkflowRunFromTestResult(result, nodeId) {
  if (!shellState.settings.draft || !result) {
    return;
  }
  normalizeWorkflowOperationsState(shellState.settings.draft);
  const nodes = Array.isArray(result.nodes) ? result.nodes : [];
  const failed = nodes.filter(function(node) { return node.status === "failed"; });
  const completed = nodes.filter(function(node) { return node.status === "passed" || node.status === "skipped"; });
  const finishedAt = new Date().toISOString();
  const startedAt = result.startedAt || finishedAt;
  const started = new Date(startedAt);
  const finished = new Date(finishedAt);
  const run = {
    id: "run-" + String(Date.now()),
    startedAt,
    finishedAt,
    durationMs: Number.isFinite(started.getTime()) && Number.isFinite(finished.getTime()) ? Math.max(0, finished.getTime() - started.getTime()) : 0,
    status: result.status === "failed" || failed.length > 0 ? "failed" : result.status === "running" ? "running" : "completed",
    trigger: nodeId ? "Manual node test" : "Manual workflow test",
    processedItems: completed.length,
    completedItems: completed.length,
    failedItems: failed.length,
    nodes: nodes,
    queuedRunIds: Array.isArray(result.queuedRunIds) ? result.queuedRunIds : [],
    queuedRunDetails: Array.isArray(result.queuedRunDetails) ? result.queuedRunDetails : [],
    deferredGmailProcessedMarkers: Array.isArray(result.deferredGmailProcessedMarkers) ? result.deferredGmailProcessedMarkers : [],
    error: failed[0] && failed[0].error ? failed[0].error : "",
    summary: workflowTestSummaryText(result)
  };
  shellState.settings.draft.runHistory = [run].concat(workflowRunHistory(shellState.settings.draft)).slice(0, 50);
  void saveWorkflowLibraryDraftConfirmed("");
}

function showWorkflowLibrary() {
  if (shellState.settings.activeCardId === "workflows" && shellState.settings.workflowBuilder.view === "editor") {
    syncWorkflowBuilderDraftFromDom();
    void saveWorkflowLibraryDraftConfirmed("");
    shellState.settings.preferences.workflows = Object.assign({}, shellState.settings.draft);
    localStorage.setItem("agentHarnessSettingsPreferences", JSON.stringify(shellState.settings.preferences));
    shellState.settings.savedSnapshot = stableSettingsSnapshot(shellState.settings.draft);
  }
  shellState.settings.workflowBuilder.view = "list";
  setWorkflowSelectedNodeIds([]);
  shellState.settings.workflowBuilder.selectedConnectorIndex = "";
  shellState.settings.workflowBuilder.actionPickerOpen = false;
  shellState.settings.workflowBuilder.settingsPanelOpen = false;
  shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  shellState.settings.workflowBuilder.activeToolbarPanel = "";
  shellState.settings.workflowBuilder.testResult = null;
  if (shellState.view === "workflows") {
    renderWorkflowScreen();
    return;
  }
  renderSettingsDetail();
}

function openWorkflowFromLibrary(workflowId) {
  const item = workflowLibraryWithLegacyDraft().find(function(workflow) {
    return workflow.id === workflowId;
  });
  if (!item || !item.draft) {
    return;
  }
  const draft = normalizeImportedWorkflowDraft(item.draft);
  if (typeof clearParkedWorkflowDraftForSettings === "function") {
    clearParkedWorkflowDraftForSettings();
  }
  shellState.settings.draft = draft;
  shellState.settings.workflowBuilder.view = "editor";
  shellState.settings.workflowBuilder.activeWorkflowId = item.id === "legacy-workflow" ? uniqueWorkflowId(draft.name || "workflow") : item.id;
  resetWorkflowAssistantSession(workflowAssistantMessagesFromDraft(draft), shellState.settings.workflowBuilder.activeWorkflowId);
  setWorkflowSelectedNodeIds(draft.nodes[0] ? [draft.nodes[0].id] : []);
  shellState.settings.workflowBuilder.selectedConnectorIndex = "";
  shellState.settings.workflowBuilder.actionPickerOpen = false;
  shellState.settings.workflowBuilder.settingsPanelOpen = false;
  shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  shellState.settings.workflowBuilder.testResult = null;
  shellState.settings.savedSnapshot = stableSettingsSnapshot(shellState.settings.draft);
  shellState.settings.lastSavedAt = item.updatedAt || "";
  if (shellState.view !== "workflows") {
    switchShellView("workflows", { persist: false });
  }
  renderSettingsDetail();
  renderSettingsSaveState();
}

async function deleteWorkflowFromLibrary(workflowId) {
  if (!workflowId) {
    return;
  }
  if (shellState.settings.workflowBuilder.pendingDeleteWorkflowId !== workflowId) {
    shellState.settings.workflowBuilder.pendingDeleteWorkflowId = workflowId;
    renderSettingsDetail();
    return;
  }
  shellState.settings.workflowBuilder.pendingDeleteWorkflowId = "";
  try {
    if (workflowId !== "legacy-workflow") {
      await shellRequest("/saved-workflows/" + encodeURIComponent(workflowId), { method: "DELETE" });
    }
    dismissLegacyWorkflowPreference();
    shellState.settings.workflowBuilder.library = await loadWorkflowLibraryFromServer();
    if (shellState.settings.workflowBuilder.activeWorkflowId === workflowId) {
      shellState.settings.workflowBuilder.activeWorkflowId = "";
      shellState.settings.draft = null;
      shellState.settings.savedSnapshot = "";
      shellState.settings.lastSavedAt = "";
    }
  } catch (error) {
    renderSystemMessage("Workflow delete failed: " + (error.message || "Unable to delete workflow on the server."));
    shellState.settings.workflowBuilder.library = await loadWorkflowLibraryFromServer().catch(function() {
      return workflowLibraryWithLegacyDraft();
    });
  }
  renderSettingsDetail();
  renderSettingsSaveState();
}

function toggleWorkflowActiveState() {
  if (!shellState.settings.draft) {
    return;
  }
  syncWorkflowBuilderDraftFromDom();
  normalizeWorkflowOperationsState(shellState.settings.draft);
  const nextActive = !workflowIsActive(shellState.settings.draft);
  shellState.settings.draft.runtime.active = nextActive;
  shellState.settings.draft.runtime.status = nextActive ? "active" : "inactive";
  shellState.settings.workflowBuilder.saveState = "saving";
  shellState.settings.savedSnapshot = stableSettingsSnapshot(shellState.settings.draft);
  renderSettingsDetail();
  renderSettingsSaveState();
  void saveWorkflowLibraryDraftConfirmed("").then(function(item) {
    if (!item || !item.id) {
      return null;
    }
    return shellRequest("/saved-workflows/" + encodeURIComponent(item.id) + "/" + (nextActive ? "activate" : "deactivate"), { method: "POST" })
      .then(function(record) {
        applySavedWorkflowServerRecord(record || null, item);
        const schedule = workflowScheduleSummary(shellState.settings.draft || item.draft);
        const managedRuntime = workflowDraftIsManagedRuntimeTemplate(shellState.settings.draft || item.draft);
        renderSystemMessage(managedRuntime
          ? "Project workflow template " + (nextActive ? "selected" : "disabled") + " at " + workflowFullDateTime(shellState.settings.lastSavedAt) + "."
          : "Workflow " + (nextActive ? "activated" : "deactivated") + " at " + workflowFullDateTime(shellState.settings.lastSavedAt) + (nextActive && schedule.nextRunAt ? ". Next run " + workflowFullDateTime(schedule.nextRunAt) + "." : "."));
        renderSettingsDetail();
        renderSettingsSaveState();
      });
  }).catch(function(error) {
    shellState.settings.workflowBuilder.saveState = "error";
    renderSystemMessage("Workflow activation failed: " + (error.message || "Unable to update workflow activation on the server."));
    renderSettingsDetail();
    renderSettingsSaveState();
  });
}

function toggleWorkflowLibraryActiveState(workflowId) {
  if (!workflowId) {
    return;
  }
  const library = workflowLibraryWithLegacyDraft();
  const item = library.find(function(workflow) {
    return workflow.id === workflowId;
  });
  if (!item || !item.draft) {
    return;
  }
  normalizeWorkflowOperationsState(item.draft);
  const nextActive = !workflowIsActive(item.draft);
  item.draft.runtime.active = nextActive;
  item.draft.runtime.status = nextActive ? "active" : "inactive";
  item.updatedAt = new Date().toISOString();
  item.name = item.draft.name || item.name || "Untitled workflow";
  shellState.settings.workflowBuilder.library = library;
  void persistWorkflowLibraryItem(item)
    .then(function(record) {
      applySavedWorkflowServerRecord(record || null, item);
      return shellRequest("/saved-workflows/" + encodeURIComponent(workflowId) + "/" + (nextActive ? "activate" : "deactivate"), { method: "POST" });
    })
    .then(function(record) {
      applySavedWorkflowServerRecord(record || null, item);
    })
    .catch(function(error) {
      renderSystemMessage("Workflow activation failed: " + (error.message || "Unable to update workflow activation on the server."));
    });
  if (shellState.settings.workflowBuilder.activeWorkflowId === workflowId && shellState.settings.draft) {
    normalizeWorkflowOperationsState(shellState.settings.draft);
    shellState.settings.draft.runtime.active = nextActive;
    shellState.settings.draft.runtime.status = nextActive ? "active" : "inactive";
  }
  renderSettingsDetail();
  renderSettingsSaveState();
}

function saveWorkflowLibraryDraft() {
  if (!shellState.settings.draft) {
    return null;
  }
  const now = new Date().toISOString();
  normalizeWorkflowOperationsState(shellState.settings.draft);
  const draft = portableWorkflowDraft(shellState.settings.draft);
  delete draft.exportedAt;
  const id = shellState.settings.workflowBuilder.activeWorkflowId || uniqueWorkflowId(draft.name || "workflow");
  const item = {
    id,
    name: draft.name || "Untitled workflow",
    updatedAt: now,
    draft
  };
  const existing = workflowLibraryWithLegacyDraft().filter(function(workflow) {
    return workflow.id !== id && workflow.id !== "legacy-workflow";
  });
  shellState.settings.workflowBuilder.activeWorkflowId = id;
  shellState.settings.workflowBuilder.library = [item].concat(existing).slice(0, 100);
  return item;
}

async function saveWorkflowLibraryDraftConfirmed(successMessage) {
  const item = saveWorkflowLibraryDraft();
  if (!item) {
    return null;
  }
  shellState.settings.workflowBuilder.saveState = "saving";
  renderSettingsSaveState();
  try {
    const record = await persistWorkflowLibraryItem(item);
    const savedItem = applySavedWorkflowServerRecord(record || null, item);
    await refreshWorkflowLibraryFromServerAfterSave(savedItem || item);
    shellState.settings.workflowBuilder.saveState = "saved";
    if (successMessage !== "") {
      const savedAt = workflowFullDateTime(shellState.settings.lastSavedAt || item.updatedAt);
      renderSystemMessage((successMessage || "Workflow saved") + (savedAt ? " at " + savedAt + "." : "."));
    }
    renderSettingsDetail();
    renderSettingsSaveState();
    return savedItem || item;
  } catch (error) {
    shellState.settings.workflowBuilder.saveState = "error";
    renderSystemMessage("Workflow save failed: " + (error.message || "Unable to save workflow on the server."));
    renderSettingsDetail();
    renderSettingsSaveState();
    return null;
  }
}

async function refreshWorkflowLibraryFromServerAfterSave(savedItem) {
  const library = await loadWorkflowLibraryFromServer().catch(function() {
    return [];
  });
  if (!Array.isArray(library) || library.length === 0) {
    return;
  }
  shellState.settings.workflowBuilder.library = library;
  if (!savedItem || !savedItem.id) {
    return;
  }
  const refreshedItem = library.find(function(item) {
    return item && item.id === savedItem.id;
  });
  if (!refreshedItem) {
    return;
  }
  shellState.settings.workflowBuilder.activeWorkflowId = refreshedItem.id;
  shellState.settings.lastSavedAt = refreshedItem.updatedAt || shellState.settings.lastSavedAt || "";
  if (shellState.settings.activeCardId === "workflows" && shellState.settings.workflowBuilder.view === "editor") {
    shellState.settings.draft = normalizeImportedWorkflowDraft(refreshedItem.draft);
    normalizeWorkflowOperationsState(shellState.settings.draft);
    shellState.settings.savedSnapshot = stableSettingsSnapshot(shellState.settings.draft);
  }
}

function applySavedWorkflowServerRecord(record, fallbackItem) {
  const item = savedWorkflowRecordToLibraryItem(record) || fallbackItem || null;
  if (!item) {
    return null;
  }
  const existing = workflowLibraryWithLegacyDraft().filter(function(workflow) {
    return workflow.id !== item.id && workflow.id !== "legacy-workflow";
  });
  shellState.settings.workflowBuilder.activeWorkflowId = item.id;
  shellState.settings.workflowBuilder.library = [item].concat(existing).slice(0, 100);
  if (shellState.settings.activeCardId === "workflows" && shellState.settings.workflowBuilder.view === "editor") {
    shellState.settings.draft = normalizeImportedWorkflowDraft(item.draft);
    normalizeWorkflowOperationsState(shellState.settings.draft);
    shellState.settings.savedSnapshot = stableSettingsSnapshot(shellState.settings.draft);
  }
  shellState.settings.lastSavedAt = item.updatedAt || (record && record.updatedAt) || new Date().toISOString();
  return item;
}

function workflowLibraryWithLegacyDraft() {
  const library = workflowFilterDeprecatedLibrary(Array.isArray(shellState.settings.workflowBuilder.library) ? shellState.settings.workflowBuilder.library.slice() : []);
  shellState.settings.workflowBuilder.library = library;
  return library;
}

async function loadWorkflowLibraryFromServer() {
  clearLocalWorkflowLibraryStorage();
  try {
    const records = await shellRequest("/saved-workflows");
    const deprecatedRecords = Array.isArray(records) ? records.filter(function(record) {
      return record && record.id && workflowDraftUsesDeprecatedAgent(record.draft);
    }) : [];
    for (const record of deprecatedRecords) {
      await shellRequest("/saved-workflows/" + encodeURIComponent(record.id), { method: "DELETE" }).catch(function() {});
    }
    const serverLibrary = Array.isArray(records) ? workflowFilterDeprecatedLibrary(records.map(savedWorkflowRecordToLibraryItem).filter(Boolean)) : [];
    return serverLibrary;
  } catch (_error) {
    return [];
  }
}

function savedWorkflowRecordToLibraryItem(record) {
  if (!record || !record.id || !isWorkflowDraftLike(record.draft)) {
    return null;
  }
  const draft = normalizeImportedWorkflowDraft(record.draft);
  draft.workflowKind = record.workflowKind === "project" ? "project" : workflowDraftKind(draft);
  draft.runtime = Object.assign({}, draft.runtime || {}, {
    active: record.active === true,
    status: record.active === true ? "active" : "inactive",
    nextRunAt: record.runtime && record.runtime.nextRunAt ? record.runtime.nextRunAt : draft.runtime && draft.runtime.nextRunAt ? draft.runtime.nextRunAt : ""
  });
  return {
    id: String(record.id),
    name: record.name || draft.name || "Untitled workflow",
    workflowKind: record.workflowKind === "project" ? "project" : workflowDraftKind(draft),
    updatedAt: record.updatedAt || "",
    draft
  };
}

async function persistWorkflowLibraryItem(item) {
  if (!item || !item.id || !isWorkflowDraftLike(item.draft)) {
    return null;
  }
  if (workflowLibraryItemUsesDeprecatedAgent(item)) {
    return null;
  }
  const draft = portableWorkflowDraft(item.draft);
  delete draft.exportedAt;
  delete draft.runHistory;
  const workflowKind = workflowDraftKind(draft);
  return shellRequest("/saved-workflows", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      id: item.id,
      name: item.name || draft.name || "Untitled workflow",
      workflowKind,
      draft,
      active: workflowIsActive(draft)
    })
  });
}

function dismissLegacyWorkflowPreference() {
  clearLocalWorkflowLibraryStorage();
  if (shellState.settings.preferences && shellState.settings.preferences.workflows) {
    delete shellState.settings.preferences.workflows;
    localStorage.setItem("agentHarnessSettingsPreferences", JSON.stringify(shellState.settings.preferences));
  }
}

function loadStoredWorkflowLibrary() {
  clearLocalWorkflowLibraryStorage();
  return [];
}

function clearLocalWorkflowLibraryStorage() {
  localStorage.removeItem("agentHarnessWorkflowLibrary");
  localStorage.removeItem("agentHarnessWorkflowLegacyDismissed");
}

function workflowFilterDeprecatedLibrary(library) {
  return (library || []).filter(function(item) {
    return !workflowLibraryItemUsesDeprecatedAgent(item);
  });
}

function workflowLibraryItemUsesDeprecatedAgent(item) {
  return !!(item && workflowDraftUsesDeprecatedAgent(item.draft));
}

function workflowDraftUsesDeprecatedAgent(draft) {
  const nodes = draft && Array.isArray(draft.nodes) ? draft.nodes : [];
  return nodes.some(function(node) {
    return node && node.role === "agent.gmail-intake";
  });
}

function isWorkflowDraftLike(value) {
  return !!(value && typeof value === "object" && !Array.isArray(value) && Array.isArray(value.nodes) && value.nodes.length > 0);
}

function isWorkflowDraftObject(value) {
  return !!(value && typeof value === "object" && !Array.isArray(value) && Array.isArray(value.nodes));
}

function uniqueWorkflowId(name) {
  return "workflow-" + slug(name || "workflow") + "-" + String(Date.now());
}

function workflowNameEditorHtml(name) {
  if (shellState.settings.workflowBuilder.renamingWorkflowName) {
    return "<input class='workflow-name-input' data-workflow-builder-name data-workflow-name-input value='" + escapeAttr(name || "Untitled workflow") + "' aria-label='Workflow name'>";
  }
  return "<button class='workflow-name-button' type='button' data-workflow-name-display title='Rename'><span>" + escapeHtml(name || "Untitled workflow") + "</span></button>";
}

function selectedWorkflowTemplate(templateId) {
  if (!templateId) {
    return null;
  }
  const templates = shellState.settings.workflowBuilder.templates || [];
  return templates.find(function(template) {
    return template.id === templateId;
  }) || null;
}

function workflowTemplateSummary(template, nodes) {
  if (!template) {
    return String((nodes || []).length) + " nodes · " + workflowEditingStateLabel(shellState.settings.draft || {});
  }
  return String((template.stages || []).length) + " stages · " + String((template.allowedTools || []).length) + " tools · " + String((template.approvalRules || []).length) + " approval rules";
}

function workflowTestWatchHtml(result) {
  if (!result) {
    return "";
  }
  const status = result.status || "running";
  const nodes = Array.isArray(result.nodes) ? result.nodes : [];
  const view = shellState.settings.workflowBuilder.testRunView === "tail" ? "tail" : "graph";
  const selected = nodes.find(function(node) {
    return node.nodeId === shellState.settings.workflowBuilder.selectedTestNodeId;
  }) || nodes.find(function(node) {
    return node.status === "failed";
  }) || nodes[0] || null;
  const stale = shellState.settings.workflowBuilder.testResultStale ? " stale" : "";
  return "<section class='workflow-test-watch " + escapeAttr(status) + stale + "'>" +
    "<header><div><h4>" + workflowTestStatusIconHtml(status) + "Workflow test" + (stale ? " · stale" : "") + "</h4><p>" + escapeHtml(workflowTestSummaryText(result)) + "</p></div>" +
      "<div class='workflow-test-watch-actions'>" +
        "<div class='workflow-test-tabs' role='tablist' aria-label='Test run view'>" +
          "<button type='button' role='tab' data-workflow-test-view='graph' aria-selected='" + (view === "graph" ? "true" : "false") + "'>Graph</button>" +
          "<button type='button' role='tab' data-workflow-test-view='tail' aria-selected='" + (view === "tail" ? "true" : "false") + "'>Tail</button>" +
        "</div>" +
        (Array.isArray(result.queuedRunIds) && result.queuedRunIds.length > 0 ? "<span>" + escapeHtml(String(result.queuedRunIds.length)) + " queued run(s)</span>" : "") +
      "</div>" +
    "</header>" +
    workflowTestRunMetaHtml(result) +
    workflowActiveProjectContextSummaryHtml() +
    (status === "running" ? "<div class='workflow-test-progress' aria-label='Workflow test running'><span></span></div>" : "") +
    (view === "graph" ? workflowTestGraphViewHtml(nodes, selected) : "") +
    (view === "tail" ? "<pre class='workflow-test-tail expanded'>" + escapeHtml(workflowTestTailText(result)) + "</pre>" : "<pre class='workflow-test-tail'>" + escapeHtml(workflowTestTailText(result)) + "</pre>") +
  "</section>";
}

function workflowTestDialogHtml(result) {
  if (!result || !shellState.settings.workflowBuilder.testDetailsOpen) {
    return "";
  }
  return "<div class='workflow-test-dialog-backdrop' role='presentation'>" +
    "<section class='workflow-test-dialog' role='dialog' aria-modal='false' aria-label='Workflow test run details'>" +
      "<button class='workflow-test-dialog-close' type='button' data-workflow-close-test-details aria-label='Close test run details'><i class='fa-solid fa-xmark' aria-hidden='true'></i></button>" +
      workflowTestWatchHtml(result) +
    "</section>" +
  "</div>";
}

function workflowTestSummaryText(result) {
  const status = result.status || "running";
  if (status === "running") {
    return "Running draft validation and node checks...";
  }
  if (status === "passed") {
    const warnings = Array.isArray(result.warnings) ? result.warnings.filter(Boolean) : [];
    if (warnings.length > 0) {
      return String(warnings[0]);
    }
    return "All runnable nodes passed.";
  }
  if (status === "failed") {
    return "One or more nodes need attention.";
  }
  return (result.id || "draft") + " · " + status;
}

function workflowTestRunMetaHtml(result) {
  const counts = workflowTestStatusCounts(result.nodes || []);
  const chips = ["passed", "failed", "running", "pending", "skipped"].filter(function(status) {
    return counts[status] > 0;
  }).map(function(status) {
    return "<span class='" + escapeAttr(status) + "'>" + workflowTestStatusIconHtml(status) + escapeHtml(String(counts[status]) + " " + status) + "</span>";
  }).join("");
  return chips ? "<div class='workflow-test-meta'>" + chips + "</div>" : "";
}

function workflowActiveProjectContextSummaryHtml() {
  const projectPath = shellState.activeProjectPath || "";
  if (!projectPath || projectPath === ".") {
    return "";
  }
  const projectName = shellState.projectNamesByPath && shellState.projectNamesByPath[projectPath]
    ? shellState.projectNamesByPath[projectPath]
    : projectNameFromPath(projectPath);
  const docs = shellState.projectContextByPath && Array.isArray(shellState.projectContextByPath[projectPath])
    ? shellState.projectContextByPath[projectPath].filter(function(doc) { return doc && doc.status !== "archived"; })
    : [];
  const counts = docs.reduce(function(result, doc) {
    const mode = doc && doc.includeMode ? String(doc.includeMode) : "retrieval";
    result[mode] = (result[mode] || 0) + 1;
    return result;
  }, {});
  const contextChips = docs.length
    ? ["pinned", "retrieval", "manual"].filter(function(mode) { return counts[mode] > 0; }).map(function(mode) {
        return "<span class='" + escapeAttr(mode) + "'>" + escapeHtml(String(counts[mode]) + " " + mode) + "</span>";
      }).join("")
    : "<span>No shared context</span>";
  return "<section class='workflow-project-context-meta' aria-label='Project context in scope'>" +
    "<div><strong>Project context in scope</strong><small title='" + escapeAttr(projectPath) + "'>" + escapeHtml(projectName) + " · " + escapeHtml(projectPath) + "</small></div>" +
    "<div>" + contextChips + "</div>" +
  "</section>";
}

function workflowTestStatusCounts(nodes) {
  return (nodes || []).reduce(function(counts, node) {
    const status = node.status || "pending";
    counts[status] = (counts[status] || 0) + 1;
    return counts;
  }, {});
}

function workflowTestStatusIconHtml(status) {
  if (status === "running") {
    return "<i class='fa-solid fa-circle-notch workflow-spin' aria-hidden='true'></i>";
  }
  if (status === "passed") {
    return "<i class='fa-solid fa-circle-check' aria-hidden='true'></i>";
  }
  if (status === "failed") {
    return "<i class='fa-solid fa-circle-exclamation' aria-hidden='true'></i>";
  }
  if (status === "skipped") {
    return "<i class='fa-solid fa-circle-minus' aria-hidden='true'></i>";
  }
  return "<i class='fa-regular fa-circle' aria-hidden='true'></i>";
}

function workflowTestGraphViewHtml(nodes, selected) {
  return "<div class='workflow-test-node-list'>" + nodes.map(function(node) {
    const active = selected && selected.nodeId === node.nodeId ? " active" : "";
    return "<button type='button' class='workflow-test-node " + escapeAttr(node.status || "pending") + active + "' data-workflow-test-node-id='" + escapeAttr(node.nodeId || "") + "'>" +
      "<span>" + workflowTestStatusIconHtml(node.status || "pending") + "</span><div><b>" + escapeHtml(node.label || node.role || node.nodeId) + "</b><small>" + escapeHtml(node.role || "") + "</small></div><strong>" + escapeHtml(node.status || "pending") + "</strong>" +
    "</button>";
  }).join("") + "</div>" + workflowTestNodeDetailHtml(selected);
}

function workflowTestNodeDetailHtml(node) {
  if (!node) {
    return "";
  }
  return "<section class='workflow-test-node-detail'>" +
    "<header><h4>" + escapeHtml(node.label || node.role || node.nodeId) + "</h4><span>" + escapeHtml(node.status || "pending") + "</span></header>" +
    (node.error ? "<p>" + escapeHtml(workflowFriendlyErrorMessage(node.error)) + "</p>" : "") +
    "<div>" +
      "<section><h5>Input</h5><pre>" + escapeHtml(node.input === undefined ? "No input captured." : compactJson(node.input)) + "</pre></section>" +
      "<section><h5>Output</h5><pre>" + escapeHtml(node.output === undefined ? "No output captured." : compactJson(node.output)) + "</pre></section>" +
    "</div>" +
  "</section>";
}

function selectWorkflowTestNode(nodeId) {
  shellState.settings.workflowBuilder.selectedTestNodeId = nodeId;
  shellState.settings.workflowBuilder.testRunView = "graph";
  shellState.settings.workflowBuilder.testDetailsOpen = true;
  renderSettingsDetail();
}

function setWorkflowTestRunView(view) {
  shellState.settings.workflowBuilder.testRunView = view === "tail" ? "tail" : "graph";
  shellState.settings.workflowBuilder.testDetailsOpen = true;
  renderSettingsDetail();
}

function openWorkflowTestDetails() {
  if (!shellState.settings.workflowBuilder.testResult) {
    return;
  }
  shellState.settings.workflowBuilder.testDetailsOpen = true;
  renderSettingsDetail();
}

function closeWorkflowTestDetails() {
  shellState.settings.workflowBuilder.testDetailsOpen = false;
  renderSettingsDetail();
}

function workflowTestTailText(result) {
  const lines = [];
  (result.nodes || []).forEach(function(node) {
    lines.push("[" + (node.status || "pending") + "] " + (node.label || node.role || node.nodeId));
    if (node.error) {
      lines.push("  error: " + workflowFriendlyErrorMessage(node.error));
    }
    if (node.output && node.status === "passed") {
      lines.push("  output: " + compactJson(node.output));
    }
  });
  if (Array.isArray(result.queuedRunIds) && result.queuedRunIds.length > 0) {
    lines.push("queued runs: " + result.queuedRunIds.join(", "));
  }
  return lines.join("\\n");
}

function workflowFriendlyErrorMessage(error) {
  if (error && typeof error === "object") {
    if (Array.isArray(error.issues) && error.issues.length > 0) {
      return error.issues.map(workflowFriendlyIssueMessage).filter(Boolean).join(" ");
    }
    if (Array.isArray(error.errors) && error.errors.length > 0) {
      return error.errors.map(workflowFriendlyIssueMessage).filter(Boolean).join(" ");
    }
    if (error.message) {
      return workflowFriendlyErrorMessage(error.message);
    }
    if (error.error) {
      return workflowFriendlyErrorMessage(error.error);
    }
    try {
      const encoded = JSON.stringify(error);
      if (encoded && encoded !== "{}") {
        return encoded.length > 220 ? encoded.slice(0, 217).trimEnd() + "..." : encoded;
      }
    } catch (_error) {}
    return "This step failed, but no readable error message was returned.";
  }
  const raw = String(error || "").trim();
  if (!raw) {
    return "This step failed, but no error message was returned.";
  }
  const parsed = workflowParseErrorPayload(raw);
  if (parsed) {
    if (Array.isArray(parsed.issues) && parsed.issues.length > 0) {
      return parsed.issues.map(workflowFriendlyIssueMessage).filter(Boolean).join(" ");
    }
    if (Array.isArray(parsed.errors) && parsed.errors.length > 0) {
      return parsed.errors.map(workflowFriendlyIssueMessage).filter(Boolean).join(" ");
    }
    if (parsed.message) {
      return workflowFriendlyErrorMessage(parsed.message);
    }
    if (parsed.error) {
      return workflowFriendlyErrorMessage(parsed.error);
    }
  }
  const withoutPrefix = raw
    .replace(/^Error:\\s*/i, "")
    .replace(/^Workflow test failed:\\s*/i, "")
    .replace(/^Request failed:\\s*/i, "");
  if (/approved.*repo.*write.*bundle.*mismatch|write.*bundle.*mismatch|approved.*patch.*mismatch|approved.*bundle.*mismatch/i.test(withoutPrefix)) {
    return "The approved patch no longer matches the current project files, so Aegis stopped before writing anything. Review the latest diff and retry to create a fresh approval.";
  }
  if (/Unexpected token|JSON\\.parse|invalid json/i.test(withoutPrefix)) {
    return "The step returned data that was not valid JSON. Check the step output or template formatting.";
  }
  return withoutPrefix.length > 220 ? withoutPrefix.slice(0, 217).trimEnd() + "..." : withoutPrefix;
}

function workflowParseErrorPayload(raw) {
  try {
    return JSON.parse(raw);
  } catch (_error) {
    const jsonStart = raw.indexOf("{");
    const jsonEnd = raw.lastIndexOf("}");
    if (jsonStart >= 0 && jsonEnd > jsonStart) {
      try {
        return JSON.parse(raw.slice(jsonStart, jsonEnd + 1));
      } catch (_innerError) {
        return null;
      }
    }
  }
  return null;
}

function workflowFriendlyIssueMessage(issue) {
  if (!issue) {
    return "";
  }
  if (typeof issue === "string") {
    return workflowFriendlyErrorMessage(issue);
  }
  const path = Array.isArray(issue.path) && issue.path.length > 0 ? issue.path.join(".") : issue.field || issue.name || "";
  const message = issue.message || issue.error || "Invalid value.";
  const readable = typeof message === "object" ? workflowFriendlyErrorMessage(message) : String(message);
  return path ? titleCase(String(path).replace(/[._-]+/g, " ")) + ": " + readable : readable;
}

function compactJson(value) {
  try {
    return JSON.stringify(value).slice(0, 500);
  } catch (_error) {
    return String(value);
  }
}

function blankWorkflowDraft() {
  const triggerPosition = workflowDefaultBlankTriggerPosition();
  const actionPosition = workflowDefaultBlankActionPosition();
  const nodes = [
    {
      id: uniqueWorkflowNodeId("trigger"),
      type: "trigger",
      role: "trigger",
      label: "Trigger",
      objective: "Select the event that starts this workflow.",
      x: triggerPosition.x,
      y: triggerPosition.y
    },
    {
      id: uniqueWorkflowNodeId("action"),
      type: "action",
      role: "action",
      label: "Action",
      objective: "Select the first action for this workflow to run.",
      x: actionPosition.x,
      y: actionPosition.y
    }
  ];
  return {
    name: "Untitled workflow",
    workflowKind: "automation",
    selectedTemplateId: "",
    copilotPrompt: "",
    workflowProvider: shellState.coordinatorProfile && shellState.coordinatorProfile.provider ? shellState.coordinatorProfile.provider : "codex",
    workflowModel: shellState.coordinatorProfile && shellState.coordinatorProfile.model ? shellState.coordinatorProfile.model : "",
    nodes,
    connectors: workflowConnectorsFromNodes(nodes),
    assistantMessages: [],
    helperIntroEligible: true,
    helperIntroDismissed: false,
    helperIntroPosition: workflowDefaultBlankHelperIntroPosition(),
    runtime: { active: false, status: "inactive" },
    runHistory: []
  };
}

function workflowDefaultBlankTriggerPosition() {
  return { x: 654, y: 440 };
}

function workflowDefaultBlankActionPosition() {
  return { x: 589, y: 648 };
}

function workflowDefaultBlankHelperIntroPosition() {
  return { x: 449, y: 20 };
}

function workflowDefaultNodeX() {
  return window.innerWidth <= 760 ? 36 : 420;
}

function builtInWorkflowTemplateDraft(templateId) {
  const id = templateId || "gmail-intake";
  if (id !== "gmail-intake") {
    return blankWorkflowDraft();
  }
  const x = workflowDefaultNodeX();
  const trigger = workflowActionNode("trigger.schedule", "Schedule", { x, y: 220 });
  const search = workflowActionNode("gmail.search-messages", "Search Gmail", { x, y: 390 });
  const read = workflowActionNode("gmail.read-message", "Read message", { x, y: 560 });
  const parse = workflowActionNode("email.parse-work-request", "Parse work request", { x, y: 730 });
  const queue = workflowActionNode("coordinator.queue-from-request", "Queue coordinator", { x, y: 900 });
  const mark = workflowActionNode("gmail.mark-processed", "Mark processed", { x, y: 1070 });
  const output = workflowActionNode("notify.dashboard", "Dashboard summary", { x, y: 1240 });
  trigger.config = Object.assign({}, trigger.config || {}, { interval: "15m" });
  search.config = Object.assign({}, search.config || {}, {
    query: "subject:Updates",
    maxResults: 10
  });
  parse.config = Object.assign({}, parse.config || {}, {
    projectNameFields: "Project, Project Name",
    requestFields: "Request, Changes, Change, Task, Instructions"
  });
  queue.config = Object.assign({}, queue.config || {}, {
    projectPath: shellState.activeProjectPath || ".",
    workflowTemplate: "single-agent-coding"
  });
  output.config = Object.assign({}, output.config || {}, {
    title: "Gmail intake completed",
    message: "Gmail intake finished. Open run details for queued work and skipped messages.",
    severity: "info"
  });
  const nodes = [trigger, search, read, parse, queue, mark, output];
  return {
    schemaVersion: 1,
    name: "Gmail coordinator intake",
    workflowKind: "automation",
    selectedTemplateId: "",
    copilotPrompt: "",
    workflowProvider: shellState.coordinatorProfile && shellState.coordinatorProfile.provider ? shellState.coordinatorProfile.provider : "codex",
    workflowModel: shellState.coordinatorProfile && shellState.coordinatorProfile.model ? shellState.coordinatorProfile.model : "",
    nodes,
    connectors: workflowConnectorsFromNodes(nodes),
    assistantMessages: [],
    runtime: { active: false, status: "inactive" },
    runHistory: [],
    template: {
      id,
      version: "1.0.0",
      migratedAt: ""
    }
  };
}

function applyBuiltInWorkflowTemplate(templateId) {
  shellState.settings.draft = builtInWorkflowTemplateDraft(templateId);
  shellState.settings.workflowBuilder.view = "editor";
  shellState.settings.workflowBuilder.activeWorkflowId = uniqueWorkflowId(shellState.settings.draft.name || templateId || "workflow");
  resetWorkflowAssistantSession(workflowAssistantMessagesFromDraft(shellState.settings.draft), shellState.settings.workflowBuilder.activeWorkflowId);
  shellState.settings.lastSavedAt = "";
  setWorkflowSelectedNodeIds(shellState.settings.draft.nodes[0] ? [shellState.settings.draft.nodes[0].id] : []);
  shellState.settings.workflowBuilder.settingsPanelOpen = false;
  shellState.settings.workflowBuilder.testResult = null;
  renderSettingsDetail();
  renderSettingsSaveState();
}

function openRuntimeWorkflowTemplate(templateId) {
  const template = selectedWorkflowTemplate(templateId);
  if (!template) {
    renderSystemMessage("Project workflow template was not found.");
    return;
  }
  if (typeof clearParkedWorkflowDraftForSettings === "function") {
    clearParkedWorkflowDraftForSettings();
  }
  const nodes = workflowNodesFromTemplate(template, { managedRuntimeTemplate: true });
  shellState.settings.draft = {
    schemaVersion: 1,
    name: workflowRuntimeTemplateName(template),
    workflowKind: "project",
    selectedTemplateId: template.id,
    copilotPrompt: "",
    workflowProvider: shellState.coordinatorProfile && shellState.coordinatorProfile.provider ? shellState.coordinatorProfile.provider : "codex",
    workflowModel: shellState.coordinatorProfile && shellState.coordinatorProfile.model ? shellState.coordinatorProfile.model : "",
    nodes,
    connectors: workflowManagedRuntimeTemplateConnectors(nodes),
    assistantMessages: [],
    runtime: { active: false, status: "inactive" },
    runHistory: [],
    template: {
      id: template.id,
      version: template.version || "",
      source: "project-template",
      managed: true,
      executionSupported: false,
      safeEditFields: ["label", "objective", "promptProfile", "provider", "model"]
    }
  };
  shellState.settings.workflowBuilder.view = "editor";
  shellState.settings.workflowBuilder.activeWorkflowId = "runtime-template-" + slug(template.id || "workflow");
  resetWorkflowAssistantSession(workflowAssistantMessagesFromDraft(shellState.settings.draft), shellState.settings.workflowBuilder.activeWorkflowId);
  shellState.settings.lastSavedAt = "";
  shellState.settings.savedSnapshot = stableSettingsSnapshot(shellState.settings.draft);
  setWorkflowSelectedNodeIds(shellState.settings.draft.nodes[0] ? [shellState.settings.draft.nodes[0].id] : []);
  shellState.settings.workflowBuilder.settingsPanelOpen = false;
  shellState.settings.workflowBuilder.testResult = null;
  renderSettingsDetail();
  renderSettingsSaveState();
}

function workflowManagedRuntimeTemplateConnectors(nodes) {
  const allNodes = Array.isArray(nodes) ? nodes : [];
  const connectors = [];
  const start = workflowManagedRuntimeNodeById(allNodes, "node-start");
  const finalNode = workflowManagedRuntimeNodeById(allNodes, "node-final");
  const failureReport = workflowManagedRuntimeFailureReportNode(allNodes);
  const agents = workflowManagedRuntimeAgentNodes(allNodes);
  const branch = workflowManagedRuntimeNodeByRole(allNodes, "flow.branch");
  const retry = workflowManagedRuntimeNodeByRole(allNodes, "flow.retry");
  const approval = workflowManagedRuntimeNodeByRole(allNodes, "flow.manual-approval");
  const verifier = workflowManagedRuntimeVerifierNode(agents);
  const repairPath = workflowManagedRuntimeRepairPathNodes(agents, verifier);
  const mainlineAgents = agents.filter(function(agent) {
    return repairPath.indexOf(agent) < 0;
  });
  const branchSource = branch ? workflowManagedRuntimeBranchSourceNode(mainlineAgents, verifier) : null;
  const firstAgent = mainlineAgents[0] || agents[0];
  if (start && firstAgent) {
    connectors.push(workflowManagedRuntimeConnector(start, firstAgent));
  }
  if (branch && branchSource) {
    workflowManagedRuntimeConnectAgentSequence(connectors, mainlineAgents, branchSource);
    connectors.push(workflowManagedRuntimeConnector(branchSource, branch));
    const successTarget = workflowManagedRuntimeSuccessTarget(mainlineAgents, branchSource, approval, finalNode);
    if (successTarget) {
      connectors.push(workflowManagedRuntimeConnector(branch, successTarget, {
        label: "passed",
        showLabel: true
      }));
      workflowManagedRuntimeConnectPostBranchSequence(connectors, mainlineAgents, successTarget);
    }
    if (retry) {
      connectors.push(workflowManagedRuntimeConnector(branch, retry, {
        route: "failure",
        label: "failed",
        showLabel: true
      }));
      const repairTarget = repairPath[0] || workflowManagedRuntimeFallbackRepairTarget(agents, verifier);
      if (repairTarget) {
        connectors.push(workflowManagedRuntimeConnector(retry, repairTarget, {
          route: "retry",
          label: "repair",
          showLabel: true,
          retryMaxAttempts: workflowManagedRuntimeRetryMaxAttempts(retry)
        }));
        workflowManagedRuntimeConnectRepairPath(connectors, agents, repairPath, repairTarget, branch);
      }
      if (finalNode) {
        connectors.push(workflowManagedRuntimeConnector(retry, finalNode, {
          route: "failure",
          label: "exhausted",
          showLabel: true
        }));
      }
    } else {
      const failureTarget = failureReport || finalNode;
      if (failureTarget) {
        connectors.push(workflowManagedRuntimeConnector(branch, failureTarget, {
          route: "failure",
          label: "failed",
          showLabel: true
        }));
      }
    }
  } else {
    workflowManagedRuntimeConnectAgentSequence(connectors, mainlineAgents.length ? mainlineAgents : agents);
  }
  if (!branch && retry) {
    const retryTarget = repairPath[0] || workflowManagedRuntimeFallbackRepairTarget(agents, verifier);
    if (retryTarget) {
      connectors.push(workflowManagedRuntimeConnector(retry, retryTarget, {
        route: "retry",
        label: "repair",
        showLabel: true,
        retryMaxAttempts: workflowManagedRuntimeRetryMaxAttempts(retry)
      }));
    }
  }
  const lastMainline = workflowManagedRuntimeLastMainlineNode(connectors, allNodes, approval, finalNode);
  if (approval) {
    if (lastMainline && lastMainline.id !== approval.id) {
      connectors.push(workflowManagedRuntimeConnector(lastMainline, approval, {
        route: "approval_required",
        label: "approval",
        showLabel: true
      }));
    }
    if (finalNode) {
      connectors.push(workflowManagedRuntimeConnector(approval, finalNode));
    }
  } else if (finalNode && lastMainline && lastMainline.id !== finalNode.id) {
    connectors.push(workflowManagedRuntimeConnector(lastMainline, finalNode));
  }
  if (connectors.length === 0) {
    const executableNodes = allNodes.filter(function(node) {
      return !workflowNodeIsDocumentation(node);
    });
    workflowConnectorsFromNodes(executableNodes).forEach(function(connector) {
      connectors.push(connector);
    });
  }
  const firstExecutable = firstAgent || start || agents[0] || finalNode;
  allNodes.filter(workflowNodeIsDocumentation).forEach(function(note) {
    if (firstExecutable && note && note.id) {
      connectors.push({
        from: firstExecutable.id,
        to: note.id,
        label: "annotation"
      });
    }
  });
  return workflowManagedRuntimeUniqueConnectors(connectors);
}

function workflowManagedRuntimeNodeById(nodes, id) {
  return (nodes || []).find(function(node) {
    return node && node.id === id;
  }) || null;
}

function workflowManagedRuntimeNodeByRole(nodes, role) {
  return (nodes || []).find(function(node) {
    return String(node && node.role || "") === role;
  }) || null;
}

function workflowManagedRuntimeFailureReportNode(nodes) {
  return (nodes || []).find(function(node) {
    return node && node.config && node.config.reportTarget === "coordinator" && node.config.reportStatus === "failed";
  }) || null;
}

function workflowManagedRuntimeAgentNodes(nodes) {
  return (nodes || []).filter(function(node) {
    return node && node.type === "agent" && node.config && node.config.managedRuntimeTemplate === true;
  });
}

function workflowManagedRuntimeAgentRole(node) {
  const config = node && node.config ? node.config : {};
  return String(config.agentRole || node && node.role || "").toLowerCase();
}

function workflowManagedRuntimeVerifierNode(agents) {
  return (agents || []).find(function(agent) {
    const role = workflowManagedRuntimeAgentRole(agent);
    return role.indexOf("verifier") >= 0 || role.indexOf("qa") >= 0;
  }) || null;
}

function workflowManagedRuntimeBranchSourceNode(mainlineAgents, verifier) {
  if (verifier) {
    return verifier;
  }
  const agents = Array.isArray(mainlineAgents) ? mainlineAgents : [];
  return agents[agents.length - 1] || null;
}

function workflowManagedRuntimeRepairPathNodes(agents, verifier) {
  return (agents || []).filter(function(agent) {
    const role = workflowManagedRuntimeAgentRole(agent);
    if (role.indexOf("architect") >= 0 || role.indexOf("repair") >= 0) {
      return true;
    }
    return false;
  }).sort(function(left, right) {
    return Number(left.x || 0) - Number(right.x || 0);
  });
}

function workflowManagedRuntimeFallbackRepairTarget(agents, verifier) {
  const preferred = (agents || []).find(function(agent) {
    const role = workflowManagedRuntimeAgentRole(agent);
    return role.indexOf("implementer") >= 0 || role.indexOf("coding-agent") >= 0 || role.indexOf("static-analysis") >= 0;
  });
  if (preferred) {
    return preferred;
  }
  return (agents || []).find(function(agent) {
    return !verifier || agent.id !== verifier.id;
  }) || (agents || [])[0] || null;
}

function workflowManagedRuntimeSuccessTarget(mainlineAgents, verifier, approval, finalNode) {
  const verifierIndex = verifier ? mainlineAgents.indexOf(verifier) : -1;
  if (verifierIndex >= 0) {
    const nextAgent = mainlineAgents[verifierIndex + 1];
    if (nextAgent) {
      return nextAgent;
    }
  }
  return approval || finalNode || null;
}

function workflowManagedRuntimeConnectPostBranchSequence(connectors, mainlineAgents, successTarget) {
  if (!successTarget || !Array.isArray(mainlineAgents)) {
    return;
  }
  const startIndex = mainlineAgents.indexOf(successTarget);
  if (startIndex < 0) {
    return;
  }
  workflowManagedRuntimeConnectAgentSequence(connectors, mainlineAgents.slice(startIndex));
}

function workflowManagedRuntimeConnectAgentSequence(connectors, agents, stopNode) {
  const sequence = Array.isArray(agents) ? agents : [];
  const stopIndex = stopNode ? sequence.findIndex(function(agent) {
    return agent && agent.id === stopNode.id;
  }) : -1;
  const effectiveSequence = stopIndex >= 0 ? sequence.slice(0, stopIndex + 1) : sequence;
  effectiveSequence.slice(0, -1).forEach(function(agent, index) {
    const next = effectiveSequence[index + 1];
    if (!agent || !next) {
      return;
    }
    connectors.push(workflowManagedRuntimeConnector(agent, next));
  });
}

function workflowManagedRuntimeConnectRepairPath(connectors, agents, repairPath, repairTarget, verifier) {
  if (!repairTarget || !verifier) {
    return;
  }
  const path = workflowManagedRuntimeExpandedRepairPath(agents, repairPath, repairTarget);
  if (path[0] && path[0].id !== repairTarget.id) {
    path.unshift(repairTarget);
  }
  path.slice(0, -1).forEach(function(agent, index) {
    connectors.push(workflowManagedRuntimeConnector(agent, path[index + 1], {
      route: "retry",
      label: "repair",
      showLabel: true
    }));
  });
  const lastRepairNode = path[path.length - 1];
  if (lastRepairNode && lastRepairNode.id !== verifier.id) {
    connectors.push(workflowManagedRuntimeConnector(lastRepairNode, verifier, {
      route: "retry",
      label: "verify again",
      showLabel: true
    }));
  }
}

function workflowManagedRuntimeExpandedRepairPath(agents, repairPath, repairTarget) {
  const path = repairPath.length > 0 ? repairPath.slice() : [repairTarget];
  const hasArchitect = path.some(function(agent) {
    return workflowManagedRuntimeAgentRole(agent).indexOf("architect") >= 0;
  });
  if (hasArchitect) {
    const implementer = (agents || []).find(function(agent) {
      return workflowManagedRuntimeAgentRole(agent).indexOf("implementer") >= 0;
    });
    if (implementer && path.indexOf(implementer) < 0) {
      path.push(implementer);
    }
  }
  return path;
}

function workflowManagedRuntimeLastMainlineNode(connectors, nodes, approval, finalNode) {
  const executableById = {};
  (nodes || []).filter(function(node) {
    return !workflowNodeIsDocumentation(node);
  }).forEach(function(node) {
    executableById[node.id] = node;
  });
  for (let index = connectors.length - 1; index >= 0; index -= 1) {
    const connector = connectors[index];
    const route = workflowConnectorRoute(connector);
    if (route !== "success") {
      continue;
    }
    const target = executableById[connector.to];
    if (target && (!approval || target.id !== approval.id) && (!finalNode || target.id !== finalNode.id)) {
      return target;
    }
  }
  const agents = workflowManagedRuntimeAgentNodes(nodes);
  return agents[agents.length - 1] || workflowManagedRuntimeNodeById(nodes, "node-start") || null;
}

function workflowManagedRuntimeRetryMaxAttempts(retryNode) {
  const value = retryNode && retryNode.config ? Number(retryNode.config.maxAttempts || 0) : 0;
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

function workflowManagedRuntimeConnector(fromNode, toNode, options) {
  const connector = {
    from: fromNode.id,
    to: toNode.id,
    label: options && options.label !== undefined ? options.label : workflowConnectorDefaultLabel(fromNode, toNode)
  };
  if (options && options.route) {
    connector.route = options.route;
  }
  if (options && options.showLabel === true) {
    connector.showLabel = true;
  }
  if (options && options.retryMaxAttempts !== undefined) {
    connector.retryMaxAttempts = options.retryMaxAttempts;
  }
  return connector;
}

function workflowManagedRuntimeUniqueConnectors(connectors) {
  const seen = {};
  return (connectors || []).filter(function(connector) {
    const key = [
      connector && connector.from || "",
      connector && connector.to || "",
      connector && connector.route || "success",
      connector && connector.label || ""
    ].join("|");
    if (seen[key]) {
      return false;
    }
    seen[key] = true;
    return true;
  });
}

function workflowDraftIsManagedRuntimeTemplate(draft) {
  const template = draft && draft.template ? draft.template : {};
  return (template.source === "embedded-runtime" || template.source === "project-template") && template.managed === true;
}

function workflowDraftKind(draft) {
  const explicit = String(draft && draft.workflowKind || "").trim();
  if (explicit === "project" || explicit === "automation") {
    return explicit;
  }
  const template = draft && draft.template ? draft.template : {};
  const source = String(template && template.source || "").trim();
  return source === "embedded-runtime" || source === "project-template" ? "project" : "automation";
}

function portableWorkflowDraft(draft) {
  const nodes = Array.isArray(draft.nodes) ? draft.nodes : [];
  normalizeWorkflowOperationsState(draft);
  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    name: draft.name || "Untitled workflow",
    workflowKind: workflowDraftKind(draft),
    selectedTemplateId: draft.selectedTemplateId || "",
    workflowProvider: draft.workflowProvider || "codex",
    workflowModel: draft.workflowModel || "",
    assistantMessages: workflowAssistantMessagesFromDraft(draft),
    helperIntroEligible: draft.helperIntroEligible === true ? true : undefined,
    helperIntroDismissed: draft.helperIntroDismissed === true ? true : undefined,
    helperIntroPosition: workflowCanvasHelperIntroPosition(draft.helperIntroPosition) || undefined,
    nodes: nodes.map(portableWorkflowNode),
    connectors: Array.isArray(draft.connectors) ? draft.connectors.map(function(connector) {
      return {
        from: String(connector.from || ""),
        to: String(connector.to || ""),
        label: connector.label ? String(connector.label) : undefined,
        route: connector.route ? String(connector.route) : undefined,
        status: connector.status ? String(connector.status) : undefined,
        showLabel: connector.showLabel === true ? true : undefined,
        retryMaxAttempts: connector.retryMaxAttempts === undefined ? undefined : Number(connector.retryMaxAttempts),
        retryCooldownSeconds: connector.retryCooldownSeconds === undefined ? undefined : Number(connector.retryCooldownSeconds),
        retryStopCondition: connector.retryStopCondition ? String(connector.retryStopCondition) : undefined,
        payloadMapping: Array.isArray(connector.payloadMapping) ? connector.payloadMapping : undefined
      };
    }).filter(function(connector) {
      return connector.from && connector.to;
    }) : workflowConnectorsFromNodes(nodes),
    runtime: {
      active: workflowIsActive(draft),
      status: workflowIsActive(draft) ? "active" : "inactive",
      lastTriggeredAt: draft.runtime && draft.runtime.lastTriggeredAt ? String(draft.runtime.lastTriggeredAt) : "",
      nextRunAt: draft.runtime && draft.runtime.nextRunAt ? String(draft.runtime.nextRunAt) : "",
      lastRunId: draft.runtime && draft.runtime.lastRunId ? String(draft.runtime.lastRunId) : ""
    },
    runHistory: workflowRunHistory(draft).slice(0, 50).map(function(run) {
      return {
        id: String(run.id || uniqueWorkflowId("run")),
        startedAt: String(run.startedAt || ""),
        finishedAt: String(run.finishedAt || ""),
        durationMs: Number(run.durationMs || 0),
        status: String(run.status || "completed"),
        trigger: String(run.trigger || "Manual run"),
        processedItems: Number(run.processedItems || run.completedItems || 0),
        completedItems: Number(run.completedItems || run.processedItems || 0),
        failedItems: Number(run.failedItems || 0),
        nodes: Array.isArray(run.nodes) ? run.nodes.map(portableWorkflowRunNode) : [],
        queuedRunIds: Array.isArray(run.queuedRunIds) ? run.queuedRunIds.map(function(id) { return String(id || ""); }).filter(Boolean) : [],
        queuedRunDetails: Array.isArray(run.queuedRunDetails) ? run.queuedRunDetails : [],
        deferredGmailProcessedMarkers: Array.isArray(run.deferredGmailProcessedMarkers) ? run.deferredGmailProcessedMarkers : [],
        error: run.error ? workflowFriendlyErrorMessage(run.error) : "",
        summary: run.summary ? String(run.summary) : ""
      };
    }),
    template: draft.template || null
  };
}

function portableWorkflowRunNode(node) {
  return {
    nodeId: String(node.nodeId || node.id || ""),
    label: String(node.label || node.role || node.nodeId || "Workflow step"),
    role: String(node.role || ""),
    status: String(node.status || "pending"),
    input: node.input === undefined ? undefined : node.input,
    output: node.output === undefined ? undefined : node.output,
    error: node.error ? workflowFriendlyErrorMessage(node.error) : ""
  };
}

function portableWorkflowNode(node) {
  const type = workflowNodeIsCoordinatorHandoff(node) ? "action" : String(node.type || "action");
  return {
    id: String(node.id || uniqueWorkflowNodeId(node.type || "node")),
    type,
    role: String(node.role || "action"),
    label: String(node.label || node.role || "Action"),
    objective: node.objective || "",
    x: Math.round(Number(node.x || 420)),
    y: Math.round(Number(node.y || 240)),
    width: node.width === undefined ? undefined : Math.round(Number(node.width || 0)),
    height: node.height === undefined ? undefined : Math.round(Number(node.height || 0)),
    provider: node.provider || "",
    model: node.model || "",
    promptProfile: node.promptProfile || "",
    approvalPolicyClass: node.approvalPolicyClass || "",
    memory: type === "agent" ? workflowNormalizedAgentMemory(node.memory) : node.memory || "",
    tools: node.tools || "",
    outputFormatter: node.outputFormatter || "",
    config: Object.assign({}, node.config || {})
  };
}

function workflowNormalizedAgentMemory(memory) {
  const value = String(memory || "").trim();
  const allowed = ["None", "Window buffer", "Conversation memory", "Project memory", "Vector retrieval"];
  return allowed.indexOf(value) >= 0 ? value : "None";
}

function exportWorkflowDraft() {
  syncWorkflowBuilderDraftFromDom();
  const draft = portableWorkflowDraft(shellState.settings.draft || blankWorkflowDraft());
  const blob = new Blob([JSON.stringify(draft, null, 2) + "\\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = slug(draft.name || "workflow") + ".workflow.json";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function startWorkflowImport() {
  const input = document.querySelector("[data-workflow-import-file]");
  if (input) {
    input.click();
  }
}

async function importWorkflowFile(file, input) {
  if (!file) {
    return;
  }
  try {
    const text = await file.text();
    const imported = normalizeImportedWorkflowDraft(JSON.parse(text));
    if (typeof clearParkedWorkflowDraftForSettings === "function") {
      clearParkedWorkflowDraftForSettings();
    }
    shellState.settings.draft = imported;
    shellState.settings.workflowBuilder.view = "editor";
    shellState.settings.workflowBuilder.activeWorkflowId = uniqueWorkflowId(imported.name || "imported-workflow");
    resetWorkflowAssistantSession(workflowAssistantMessagesFromDraft(imported), shellState.settings.workflowBuilder.activeWorkflowId);
    shellState.settings.lastSavedAt = "";
    setWorkflowSelectedNodeIds(imported.nodes[0] ? [imported.nodes[0].id] : []);
    shellState.settings.workflowBuilder.selectedConnectorIndex = "";
    shellState.settings.workflowBuilder.settingsPanelOpen = false;
    shellState.settings.workflowBuilder.testResult = null;
    renderSettingsDetail();
    renderSettingsSaveState();
  } catch (error) {
    renderSystemMessage("Workflow import failed: " + (error.message || "Invalid workflow JSON."));
  } finally {
    if (input) {
      input.value = "";
    }
  }
}

function normalizeImportedWorkflowDraft(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Expected a workflow JSON object.");
  }
  const nodes = Array.isArray(value.nodes) ? value.nodes.map(function(node, index) {
    if (!node || typeof node !== "object") {
      throw new Error("Node " + String(index + 1) + " is not an object.");
    }
    const normalized = portableWorkflowNode(Object.assign({}, node, {
      id: node.id || uniqueWorkflowNodeId(node.type || "node")
    }));
    if (!normalized.role) {
      throw new Error("Node " + String(index + 1) + " is missing a role.");
    }
    return normalized;
  }) : [];
  if (nodes.length === 0) {
    throw new Error("Workflow JSON must contain at least one node.");
  }
  const ids = new Set(nodes.map(function(node) { return node.id; }));
  if (ids.size !== nodes.length) {
    throw new Error("Workflow node IDs must be unique.");
  }
  const connectors = Array.isArray(value.connectors) ? value.connectors.map(function(connector, index) {
    const from = connector && connector.from ? String(connector.from) : "";
    const to = connector && connector.to ? String(connector.to) : "";
    if (!ids.has(from) || !ids.has(to)) {
      throw new Error("Connector " + String(index + 1) + " references an unknown node.");
    }
    return {
      from,
      to,
      label: connector.label ? String(connector.label) : undefined,
      route: connector.route ? String(connector.route) : undefined,
      status: connector.status ? String(connector.status) : undefined,
      showLabel: connector.showLabel === true ? true : undefined,
      retryMaxAttempts: connector.retryMaxAttempts === undefined ? undefined : Number(connector.retryMaxAttempts),
      retryCooldownSeconds: connector.retryCooldownSeconds === undefined ? undefined : Number(connector.retryCooldownSeconds),
      retryStopCondition: connector.retryStopCondition ? String(connector.retryStopCondition) : undefined,
      payloadMapping: Array.isArray(connector.payloadMapping) ? connector.payloadMapping : undefined
    };
  }) : workflowConnectorsFromNodes(nodes);
  const workflowKind = workflowDraftKind(value);
  return normalizeWorkflowOperationsState({
    schemaVersion: 1,
    name: String(value.name || "Imported workflow"),
    workflowKind,
    selectedTemplateId: String(value.selectedTemplateId || ""),
    copilotPrompt: String(value.copilotPrompt || ""),
    workflowProvider: String(value.workflowProvider || "codex"),
    workflowModel: String(value.workflowModel || ""),
    helperIntroEligible: value.helperIntroEligible === true ? true : undefined,
    helperIntroDismissed: value.helperIntroDismissed === true ? true : undefined,
    helperIntroPosition: workflowCanvasHelperIntroPosition(value.helperIntroPosition) || undefined,
    assistantMessages: workflowAssistantMessagesFromDraft(value),
    nodes,
    connectors,
    runtime: Object.assign({ active: false, status: "inactive" }, value.runtime || {}),
    runHistory: Array.isArray(value.runHistory) ? value.runHistory.slice(0, 50) : [],
    template: Object.assign({}, value.template || {}, {
      migratedAt: value.schemaVersion === 1 ? "" : new Date().toISOString()
    })
  });
}
`;
