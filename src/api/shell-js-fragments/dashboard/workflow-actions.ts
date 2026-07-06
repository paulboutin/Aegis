export const SHELL_WORKFLOW_ACTIONS_JS = `
function workflowPaletteTools(template) {
  const tools = (template && Array.isArray(template.allowedTools) ? template.allowedTools : ["model:generate", "repo:read", "verifier:command"]).map(function(id) {
    return {
      id,
      kind: id.split(":")[0] || "tool",
      label: titleCase(id.split(":").pop() || id)
    };
  });
  return tools;
}

function selectWorkflowTemplate(templateId) {
  const template = selectedWorkflowTemplate(templateId);
  if (!template || !shellState.settings.draft) {
    return;
  }
  if (typeof clearParkedWorkflowDraftForSettings === "function") {
    clearParkedWorkflowDraftForSettings();
  }
  shellState.settings.draft.selectedTemplateId = template.id;
  shellState.settings.draft.name = template.id;
  shellState.settings.draft.copilotPrompt = "";
  shellState.settings.draft.nodes = workflowNodesFromTemplate(template);
  shellState.settings.draft.connectors = workflowConnectorsFromNodes(shellState.settings.draft.nodes);
  resetWorkflowAssistantSession([], shellState.settings.workflowBuilder.activeWorkflowId || "");
  setWorkflowSelectedNodeIds(shellState.settings.draft.nodes[0] ? [shellState.settings.draft.nodes[0].id] : []);
  shellState.settings.workflowBuilder.actionPickerOpen = false;
  shellState.settings.workflowBuilder.settingsPanelOpen = false;
  shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  shellState.settings.workflowBuilder.activeToolbarPanel = "";
  shellState.settings.workflowBuilder.insertBeforeNodeId = "";
  shellState.settings.workflowBuilder.pendingConnectorFromNodeId = "";
  shellState.settings.workflowBuilder.pendingConnectorFromPortSide = "";
  shellState.settings.workflowBuilder.actionPickerSearch = "";
  renderSettingsDetail();
  renderSettingsSaveState();
}

function createBlankWorkflow() {
  if (typeof clearParkedWorkflowDraftForSettings === "function") {
    clearParkedWorkflowDraftForSettings();
  }
  shellState.settings.draft = blankWorkflowDraft();
  shellState.settings.workflowBuilder.view = "editor";
  shellState.settings.workflowBuilder.activeWorkflowId = uniqueWorkflowId(shellState.settings.draft.name || "workflow");
  resetWorkflowAssistantSession([], shellState.settings.workflowBuilder.activeWorkflowId);
  shellState.settings.lastSavedAt = "";
  setWorkflowSelectedNodeIds(shellState.settings.draft.nodes[0] ? [shellState.settings.draft.nodes[0].id] : []);
  shellState.settings.workflowBuilder.actionPickerOpen = false;
  shellState.settings.workflowBuilder.actionPickerMode = "step";
  shellState.settings.workflowBuilder.actionPickerPort = "";
  shellState.settings.workflowBuilder.actionPickerNodeId = "";
  shellState.settings.workflowBuilder.pendingConnectorFromNodeId = "";
  shellState.settings.workflowBuilder.pendingConnectorFromPortSide = "";
  shellState.settings.workflowBuilder.insertAfterNodeId = "";
  shellState.settings.workflowBuilder.insertBeforeNodeId = "";
  shellState.settings.workflowBuilder.replaceNodeId = "";
  shellState.settings.workflowBuilder.actionPickerSearch = "";
  shellState.settings.workflowBuilder.settingsPanelOpen = false;
  shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  shellState.settings.workflowBuilder.activeToolbarPanel = "";
  renderSettingsDetail();
  renderSettingsSaveState();
}

function workflowSelectedNodeIds() {
  const builder = shellState.settings && shellState.settings.workflowBuilder ? shellState.settings.workflowBuilder : {};
  const selected = Array.isArray(builder.selectedNodeIds) ? builder.selectedNodeIds.filter(Boolean).map(String) : [];
  if (selected.length > 0) {
    return selected;
  }
  return builder.selectedNodeId ? [String(builder.selectedNodeId)] : [];
}

function setWorkflowSelectedNodeIds(nodeIds) {
  const builder = shellState.settings.workflowBuilder;
  const unique = [];
  (nodeIds || []).forEach(function(nodeId) {
    const value = String(nodeId || "");
    if (value && unique.indexOf(value) < 0) {
      unique.push(value);
    }
  });
  builder.selectedNodeIds = unique;
  builder.selectedNodeId = unique.length === 1 ? unique[0] : "";
  if (unique.length !== 1) {
    builder.settingsPanelOpen = false;
    builder.settingsPanelAttachment = "";
    if (builder.activeToolbarPanel === "settings") {
      builder.activeToolbarPanel = "";
    }
  }
}

function workflowNodeIsSelected(nodeId) {
  return workflowSelectedNodeIds().indexOf(String(nodeId || "")) >= 0;
}

function selectWorkflowNode(nodeId) {
  syncWorkflowBuilderDraftFromDom();
  setWorkflowSelectedNodeIds(nodeId ? [nodeId] : []);
  shellState.settings.workflowBuilder.selectedConnectorIndex = "";
  shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  renderSettingsDetail();
}

function selectWorkflowConnector(index) {
  syncWorkflowBuilderDraftFromDom();
  shellState.settings.workflowBuilder.selectedConnectorIndex = index;
  setWorkflowSelectedNodeIds([]);
  shellState.settings.workflowBuilder.settingsPanelOpen = false;
  shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  if (shellState.settings.workflowBuilder.activeToolbarPanel === "settings") {
    shellState.settings.workflowBuilder.activeToolbarPanel = "";
  }
  shellState.settings.workflowBuilder.actionPickerOpen = false;
  renderSettingsDetail();
}

function openWorkflowConnectorSettings(index) {
  syncWorkflowBuilderDraftFromDom();
  const connectorIndex = index === "" || index === null || typeof index === "undefined"
    ? shellState.settings.workflowBuilder.selectedConnectorIndex
    : index;
  if (connectorIndex === "" || connectorIndex === null || typeof connectorIndex === "undefined") {
    return;
  }
  shellState.settings.workflowBuilder.selectedConnectorIndex = connectorIndex;
  setWorkflowSelectedNodeIds([]);
  shellState.settings.workflowBuilder.settingsPanelOpen = true;
  shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  shellState.settings.workflowBuilder.activeToolbarPanel = "settings";
  shellState.settings.workflowBuilder.actionPickerOpen = false;
  renderSettingsDetail();
}

function handleWorkflowNodePortClick(nodeId, kind, role, side) {
  syncWorkflowBuilderDraftFromDom();
  if (!nodeId) {
    return;
  }
  if (kind === "input") {
    const fromNodeId = shellState.settings.workflowBuilder.pendingConnectorFromNodeId || "";
    if (fromNodeId && fromNodeId !== nodeId) {
      connectWorkflowNodes(fromNodeId, nodeId);
      shellState.settings.workflowBuilder.pendingConnectorFromNodeId = "";
      shellState.settings.workflowBuilder.pendingConnectorFromPortSide = "";
      renderSettingsDetail();
      renderSettingsSaveState();
      return;
    }
    selectWorkflowNode(nodeId);
    return;
  }
  shellState.settings.workflowBuilder.pendingConnectorFromNodeId = nodeId;
  shellState.settings.workflowBuilder.pendingConnectorFromPortSide = side || "output";
  setWorkflowSelectedNodeIds(nodeId ? [nodeId] : []);
  shellState.settings.workflowBuilder.selectedConnectorIndex = "";
  shellState.settings.workflowBuilder.actionPickerOpen = false;
  renderSettingsDetail();
}

function connectWorkflowNodes(fromNodeId, toNodeId) {
  if (!shellState.settings.draft) {
    return;
  }
  const connectors = Array.isArray(shellState.settings.draft.connectors) ? shellState.settings.draft.connectors.slice() : [];
  if (!connectors.some(function(connector) { return connector.from === fromNodeId && connector.to === toNodeId; })) {
    connectors.push({ from: fromNodeId, to: toNodeId, label: "" });
  }
  shellState.settings.draft.connectors = connectors;
}

function addWorkflowToolNode(toolId, point) {
  if (point) {
    addWorkflowActionNode(toolId || "tool", titleCase((toolId || "tool").split(":").pop()), point);
    return;
  }
  addWorkflowActionNode(toolId || "tool", titleCase((toolId || "tool").split(":").pop()));
}

function openWorkflowActionPicker(afterNodeId, beforeNodeId) {
  syncWorkflowBuilderDraftFromDom();
  shellState.settings.workflowBuilder.actionPickerOpen = true;
  shellState.settings.workflowBuilder.actionPickerMode = "step";
  shellState.settings.workflowBuilder.actionPickerPort = "";
  shellState.settings.workflowBuilder.actionPickerNodeId = "";
  shellState.settings.workflowBuilder.actionPickerCanvasPoint = null;
  shellState.settings.workflowBuilder.actionPickerLooseNode = false;
  shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  shellState.settings.workflowBuilder.activeToolbarPanel = shellState.settings.workflowBuilder.toolbarPanelPinned ? shellState.settings.workflowBuilder.activeToolbarPanel : "";
  shellState.settings.workflowBuilder.insertAfterNodeId = afterNodeId || shellState.settings.workflowBuilder.selectedNodeId || "";
  shellState.settings.workflowBuilder.insertBeforeNodeId = beforeNodeId || "";
  shellState.settings.workflowBuilder.replaceNodeId = "";
  shellState.settings.workflowBuilder.actionPickerSearch = "";
  renderSettingsDetail();
}

function openWorkflowActionPickerAtCanvasPoint(point, clientPoint) {
  syncWorkflowBuilderDraftFromDom();
  const builder = shellState.settings.workflowBuilder;
  builder.actionPickerOpen = true;
  builder.actionPickerMode = "step";
  builder.actionPickerPort = "";
  builder.actionPickerNodeId = "";
  builder.actionPickerCanvasPoint = point ? { x: Number(point.x || 0), y: Number(point.y || 0) } : null;
  builder.actionPickerLooseNode = true;
  builder.settingsPanelAttachment = "";
  builder.activeToolbarPanel = builder.toolbarPanelPinned ? builder.activeToolbarPanel : "";
  builder.insertAfterNodeId = "";
  builder.insertBeforeNodeId = "";
  builder.replaceNodeId = "";
  builder.actionPickerSearch = "";
  if (clientPoint) {
    builder.actionPickerPosition = {
      x: Math.max(12, Math.min(window.innerWidth - 48, Number(clientPoint.x || 24))),
      y: Math.max(12, Math.min(window.innerHeight - 48, Number(clientPoint.y || 24)))
    };
  }
  renderSettingsDetail();
}

function openWorkflowNodeKindPicker(nodeId) {
  syncWorkflowBuilderDraftFromDom();
  setWorkflowSelectedNodeIds(nodeId ? [nodeId] : []);
  shellState.settings.workflowBuilder.actionPickerOpen = true;
  shellState.settings.workflowBuilder.actionPickerMode = "step";
  shellState.settings.workflowBuilder.actionPickerPort = "";
  shellState.settings.workflowBuilder.actionPickerNodeId = "";
  shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  shellState.settings.workflowBuilder.replaceNodeId = nodeId;
  shellState.settings.workflowBuilder.insertAfterNodeId = "";
  shellState.settings.workflowBuilder.insertBeforeNodeId = "";
  shellState.settings.workflowBuilder.settingsPanelOpen = false;
  shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  shellState.settings.workflowBuilder.actionPickerSearch = "";
  renderSettingsDetail();
}

function openWorkflowAgentAttachmentSettings(nodeId, attachmentId) {
  updateWorkflowBuilderDraft();
  const node = workflowNodeById(nodeId);
  if (!node || node.type !== "agent" || workflowNodeIsCoordinatorHandoff(node)) {
    return;
  }
  setWorkflowSelectedNodeIds(nodeId ? [nodeId] : []);
  shellState.settings.workflowBuilder.selectedConnectorIndex = "";
  shellState.settings.workflowBuilder.settingsPanelOpen = true;
  shellState.settings.workflowBuilder.settingsPanelAttachment = attachmentId || "";
  shellState.settings.workflowBuilder.activeToolbarPanel = "settings";
  shellState.settings.workflowBuilder.actionPickerOpen = false;
  shellState.settings.workflowBuilder.actionPickerMode = "step";
  shellState.settings.workflowBuilder.actionPickerPort = "";
  shellState.settings.workflowBuilder.actionPickerNodeId = "";
  shellState.settings.workflowBuilder.insertAfterNodeId = "";
  shellState.settings.workflowBuilder.insertBeforeNodeId = "";
  shellState.settings.workflowBuilder.replaceNodeId = "";
  shellState.settings.workflowBuilder.actionPickerSearch = "";
  renderSettingsDetail();
}

function openWorkflowNodeSetup(nodeId, setupKind) {
  syncWorkflowBuilderDraftFromDom();
  const node = workflowNodeById(nodeId);
  if (!node) {
    return;
  }
  if (setupKind === "agent-gmail") {
    openWorkflowAgentAttachmentSettings(nodeId, "tool.gmail");
    return;
  }
  openWorkflowNodeSettings(nodeId);
}

function openWorkflowAgentPortPicker(nodeId, port) {
  syncWorkflowBuilderDraftFromDom();
  setWorkflowSelectedNodeIds(nodeId ? [nodeId] : []);
  shellState.settings.workflowBuilder.actionPickerOpen = true;
  shellState.settings.workflowBuilder.actionPickerMode = port || "tools";
  shellState.settings.workflowBuilder.actionPickerPort = port || "tools";
  shellState.settings.workflowBuilder.actionPickerNodeId = nodeId || "";
  shellState.settings.workflowBuilder.insertAfterNodeId = "";
  shellState.settings.workflowBuilder.insertBeforeNodeId = "";
  shellState.settings.workflowBuilder.replaceNodeId = "";
  shellState.settings.workflowBuilder.settingsPanelOpen = false;
  shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  if (shellState.settings.workflowBuilder.activeToolbarPanel === "settings") {
    shellState.settings.workflowBuilder.activeToolbarPanel = "";
  }
  shellState.settings.workflowBuilder.actionPickerSearch = "";
  renderSettingsDetail();
}

function closeWorkflowActionPicker() {
  shellState.settings.workflowBuilder.actionPickerOpen = false;
  shellState.settings.workflowBuilder.insertAfterNodeId = "";
  shellState.settings.workflowBuilder.insertBeforeNodeId = "";
  shellState.settings.workflowBuilder.replaceNodeId = "";
  shellState.settings.workflowBuilder.actionPickerMode = "step";
  shellState.settings.workflowBuilder.actionPickerPort = "";
  shellState.settings.workflowBuilder.actionPickerNodeId = "";
  shellState.settings.workflowBuilder.actionPickerCanvasPoint = null;
  shellState.settings.workflowBuilder.actionPickerLooseNode = false;
  shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  shellState.settings.workflowBuilder.actionPickerSearch = "";
  renderSettingsDetail();
}

function chooseWorkflowAction(actionKind, label) {
  if (shellState.settings.workflowBuilder.actionPickerMode && shellState.settings.workflowBuilder.actionPickerMode !== "step") {
    chooseWorkflowAgentPortOption(actionKind);
    return;
  }
  rememberWorkflowAction(actionKind);
  if (shellState.settings.workflowBuilder.replaceNodeId) {
    replaceWorkflowNodeKind(shellState.settings.workflowBuilder.replaceNodeId, actionKind, label);
    return;
  }
  addWorkflowActionNode(actionKind, label, shellState.settings.workflowBuilder.actionPickerCanvasPoint || null);
}

function chooseWorkflowAgentPortOption(optionId) {
  const node = workflowNodeById(shellState.settings.workflowBuilder.actionPickerNodeId || shellState.settings.workflowBuilder.selectedNodeId);
  const port = shellState.settings.workflowBuilder.actionPickerPort || shellState.settings.workflowBuilder.actionPickerMode || "";
  if (!node) {
    closeWorkflowActionPicker();
    return;
  }
  if (port === "tools") {
    const toolIds = workflowToolPresetIds(optionId);
    node.tools = workflowToolPresetSelected(node.tools, optionId) ? removeWorkflowToolIds(node.tools, toolIds) : mergeWorkflowToolIds(node.tools, toolIds);
    if (optionId === "tool.gmail") {
      node.config = node.config || {};
      node.config.accountId = node.config.accountId || "";
      node.config.scopes = workflowGmailSelectedScopes({ role: "gmail.search-messages", config: node.config });
    }
    shellState.settings.workflowBuilder.actionPickerOpen = true;
    shellState.settings.workflowBuilder.actionPickerMode = "tools";
    shellState.settings.workflowBuilder.actionPickerPort = "tools";
    shellState.settings.workflowBuilder.actionPickerNodeId = node.id;
    setWorkflowSelectedNodeIds([node.id]);
    shellState.settings.workflowBuilder.settingsPanelOpen = false;
    shellState.settings.workflowBuilder.settingsPanelAttachment = "";
    shellState.settings.savedSnapshot = shellState.settings.savedSnapshot || stableSettingsSnapshot(shellState.settings.draft);
    renderSettingsDetail();
    renderSettingsSaveState();
    return;
  } else if (port === "memory") {
    const selectedMemory = workflowMemoryPresetValue(optionId);
    const alreadySelected = selectedMemory && selectedMemory === workflowNormalizedAgentMemory(node.memory);
    node.memory = alreadySelected && selectedMemory !== "None" ? "None" : selectedMemory || node.memory || "None";
  } else if (port === "model") {
    const preset = workflowModelPresetValue(optionId);
    node.provider = preset.provider || node.provider || "codex";
    node.model = preset.model || "";
  } else if (port === "output") {
    node.outputFormatter = workflowOutputPresetValue(optionId) || node.outputFormatter || "Structured JSON";
  }
  shellState.settings.workflowBuilder.actionPickerOpen = false;
  shellState.settings.workflowBuilder.actionPickerMode = "step";
  shellState.settings.workflowBuilder.actionPickerPort = "";
  shellState.settings.workflowBuilder.actionPickerNodeId = "";
  setWorkflowSelectedNodeIds([node.id]);
  shellState.settings.workflowBuilder.settingsPanelOpen = true;
  shellState.settings.workflowBuilder.settingsPanelAttachment = port === "tools" ? "tools" : port === "memory" ? "memory" : port === "output" ? "output" : "";
  shellState.settings.savedSnapshot = shellState.settings.savedSnapshot || stableSettingsSnapshot(shellState.settings.draft);
  renderSettingsDetail();
  renderSettingsSaveState();
}

function workflowToolPresetSelected(existing, optionId) {
  const selected = Array.isArray(existing) ? existing : String(existing || "").split(/[,\\s]+/).filter(Boolean);
  const ids = workflowToolPresetIds(optionId);
  return ids.length > 0 && ids.some(function(toolId) {
    return selected.indexOf(toolId) >= 0;
  });
}

function mergeWorkflowToolIds(existing, additions) {
  const values = Array.isArray(existing) ? existing : String(existing || "model:generate").split(/[,\\s]+/).filter(Boolean);
  (additions || []).forEach(function(toolId) {
    if (toolId && values.indexOf(toolId) < 0) {
      values.push(toolId);
    }
  });
  return values;
}

function removeWorkflowToolIds(existing, removals) {
  const removeSet = new Set(removals || []);
  const values = Array.isArray(existing) ? existing : String(existing || "").split(/[,\\s]+/).filter(Boolean);
  return values.filter(function(toolId) {
    return !removeSet.has(toolId);
  });
}

function workflowToolPresetIds(optionId) {
  const presets = {
    "tool.gmail": ["gmail.search-messages", "gmail.read-message", "gmail.check-processed", "gmail.mark-processed", "gmail.create-draft"],
    "tool.email-parser": ["email.parse-work-request"],
    "tool.coordinator": ["coordinator.queue-from-request"],
    "tool.storage": ["store.get", "store.set", "store.list"],
    "tool.http": ["http.request"],
    "tool.code": ["code.run-js", "repo.run-check", "code.generate-patch"],
    "tool.filesystem": ["repo.list-files", "repo.read-text", "repo.diff", "artifact.read"],
    "tool.workspace": ["artifact.write", "artifact.append", "code.generate-patch"],
    "tool.verifier": ["repo.run-check", "code.run-js", "code.run-python", "code.format", "code.lint", "code.security-scan"],
    "tool.browser": ["browser.capture-page"],
    "tool.vision": ["research.analyze-visual"],
    "tool.notify": ["notify.dashboard"],
    "tool.artifacts": ["artifact.read", "artifact.write"]
  };
  if (String(optionId || "").indexOf("tool.") === 0 && typeof workflowOAuthConnectorIds === "function") {
    const connectorId = String(optionId || "").slice(5);
    if (connectorId !== "gmail" && workflowOAuthConnectorIds().indexOf(connectorId) >= 0) {
      return [connectorId + ".api-read", connectorId + ".api-request"];
    }
  }
  return presets[optionId] || [];
}

function workflowMemoryPresetValue(optionId) {
  const presets = {
    "memory.window": "Window buffer",
    "memory.conversation": "Conversation memory",
    "memory.project": "Project memory",
    "memory.vector": "Vector retrieval",
    "memory.none": "None"
  };
  return presets[optionId] || "";
}

function workflowModelPresetValue(optionId) {
  if (optionId === "model.default") {
    return { provider: shellState.coordinatorProfile && shellState.coordinatorProfile.provider ? shellState.coordinatorProfile.provider : "codex", model: "" };
  }
  if (optionId === "model.fast") {
    return { provider: "codex", model: "gpt-5.4-mini" };
  }
  if (optionId === "model.deep") {
    return { provider: "codex", model: "gpt-5.4" };
  }
  return { provider: "", model: "" };
}

function workflowOutputPresetValue(optionId) {
  const presets = {
    "output.structured": "Structured JSON",
    "output.markdown": "Markdown",
    "output.text": "Plain text",
    "output.checklist": "Checklist",
    "output.patch": "Patch bundle",
    "output.artifacts": "Artifact bundle"
  };
  return presets[optionId] || "";
}

function rememberWorkflowAction(actionKind) {
  if (!actionKind) {
    return;
  }
  const recent = Array.isArray(shellState.settings.workflowBuilder.recentActionIds)
    ? shellState.settings.workflowBuilder.recentActionIds.filter(function(id) { return id !== actionKind; })
    : [];
  recent.unshift(actionKind);
  shellState.settings.workflowBuilder.recentActionIds = recent.slice(0, 6);
}

async function buildWorkflowFromCopilotPrompt() {
  syncWorkflowBuilderDraftFromDom();
  const prompt = shellState.settings.draft && shellState.settings.draft.copilotPrompt ? shellState.settings.draft.copilotPrompt : "";
  if (!prompt.trim()) {
    return;
  }
  appendWorkflowAssistRequest(prompt, "I'm reviewing the workflow...");
  shellState.settings.workflowBuilder.assistWorkflowId = shellState.settings.workflowBuilder.activeWorkflowId || "";
  shellState.settings.workflowBuilder.assistRunning = true;
  shellState.settings.draft.copilotPrompt = "";
  startWorkflowAssistProgressTicker();
  renderSettingsDetail();
  try {
    const result = await shellRequest("/workflow-builder/assist", {
      method: "POST",
      body: JSON.stringify({
        prompt: prompt,
        provider: shellState.settings.draft.workflowProvider || undefined,
        model: shellState.settings.draft.workflowModel || undefined,
        currentDraft: Object.assign({}, shellState.settings.draft, {
          copilotPrompt: prompt,
          assistantMessages: shellState.settings.workflowBuilder.assistMessages || []
        })
      })
    });
    shellState.settings.workflowBuilder.assistRunning = false;
    stopWorkflowAssistProgressTicker();
    applyWorkflowAssistResult(result);
  } catch (error) {
    shellState.settings.workflowBuilder.assistRunning = false;
    stopWorkflowAssistProgressTicker();
    replaceLastWorkflowAssistMessage(workflowAssistVisibleErrorMessage(error), "failed");
    renderSettingsDetail();
  }
}

async function repairWorkflowFromRun(runId) {
  const builder = shellState.settings.workflowBuilder;
  if (builder.assistRunning || builder.repairRunningRunId) {
    return;
  }
  builder.repairRunningRunId = String(runId || "");
  syncWorkflowBuilderDraftFromDom();
  const run = workflowRunHistory(shellState.settings.draft || {}).find(function(item) {
    return String(item.id || "") === String(runId || "");
  });
  if (!run || !shellState.settings.draft) {
    builder.repairRunningRunId = "";
    return;
  }
  closeWorkflowRunOverlay();
  const prompt = workflowRepairPrompt(run);
  const context = workflowRepairContext(run);
  const visiblePrompt = workflowRepairVisiblePrompt(context);
  builder.activeToolbarPanel = "helper";
  builder.lastToolbarPanel = "helper";
  builder.settingsPanelOpen = false;
  appendWorkflowAssistRequest(visiblePrompt, "I'm inspecting the failed run and preparing a workflow repair...");
  builder.assistWorkflowId = builder.activeWorkflowId || "";
  builder.assistRunning = true;
  startWorkflowAssistProgressTicker();
  renderSettingsDetail();
  try {
    const result = await shellRequest("/workflow-builder/assist", {
      method: "POST",
      body: JSON.stringify({
        prompt: prompt,
        provider: shellState.settings.draft.workflowProvider || undefined,
        model: shellState.settings.draft.workflowModel || undefined,
        currentDraft: Object.assign({}, shellState.settings.draft, {
          assistantMessages: builder.assistMessages || [],
          failedRun: context
        })
      })
    });
    builder.assistRunning = false;
    builder.repairRunningRunId = "";
    stopWorkflowAssistProgressTicker();
    applyWorkflowAssistResult(result);
  } catch (error) {
    builder.assistRunning = false;
    builder.repairRunningRunId = "";
    stopWorkflowAssistProgressTicker();
    replaceLastWorkflowAssistMessage(workflowAssistVisibleErrorMessage(error), "failed");
    renderSettingsDetail();
  }
}

function workflowAssistVisibleErrorMessage(error) {
  const message = error && error.message ? String(error.message) : "";
  if (/model|codex|opencode|ollama|provider|json|exited|timed out|response/i.test(message)) {
    return "Workflow Assistant could not complete this request because the authoring model failed before returning a valid draft. Check the selected provider/model and try again.";
  }
  return "Workflow Assistant could not complete this request. Check the selected provider/model and try again.";
}

function appendWorkflowAssistRequest(prompt, workingText) {
  const startedAt = Date.now();
  shellState.settings.workflowBuilder.assistMessages = (shellState.settings.workflowBuilder.assistMessages || []).concat([
    { role: "user", content: prompt, completedAt: startedAt },
    { role: "assistant", content: workingText || "I'm working on it...", status: "running", startedAt: startedAt }
  ]);
}

function startWorkflowAssistProgressTicker() {
  stopWorkflowAssistProgressTicker();
  shellState.settings.workflowBuilder.assistProgressTimer = window.setInterval(function() {
    const builder = shellState.settings.workflowBuilder;
    if (!builder.assistRunning) {
      stopWorkflowAssistProgressTicker();
      return;
    }
    refreshWorkflowAssistWorkingStatus();
  }, 1000);
  refreshWorkflowAssistWorkingStatus();
}

function stopWorkflowAssistProgressTicker() {
  const timer = shellState.settings.workflowBuilder.assistProgressTimer;
  if (timer) {
    window.clearInterval(timer);
    shellState.settings.workflowBuilder.assistProgressTimer = null;
  }
}

function refreshWorkflowAssistWorkingStatus() {
  const builder = shellState.settings.workflowBuilder;
  const messages = builder.assistMessages || [];
  const message = messages.length ? messages[messages.length - 1] : null;
  if (!builder.assistRunning || !workflowAssistMessageIsWorking(message, true)) {
    return;
  }
  const working = document.querySelector("[data-workflow-assist-working]");
  if (!working) {
    return;
  }
  working.innerHTML = workflowAssistWorkingMessageInnerHtml(message);
  const article = working.closest(".workflow-assist-message");
  const duration = article ? article.querySelector(".workflow-assist-turn-divider small") : null;
  if (duration) {
    duration.textContent = workflowAssistTurnDurationText(message);
  }
}

function workflowRepairPrompt(run) {
  const context = workflowRepairContext(run);
  const lines = [
    "Repair this workflow based on the failed run.",
    "Preserve the workflow's intent and make the smallest safe change.",
    "If the failure is a missing connection, account permission, credential, or external setup issue, do not invent secrets or accounts; update the draft only where configuration can be represented safely and ask a clear setup question.",
    "",
    "Failure context:",
    JSON.stringify(context, null, 2)
  ];
  return lines.join("\\n");
}

function workflowRepairVisiblePrompt(context) {
  const failed = context.failedStep || {};
  const lines = ["Repair failed workflow run"];
  if (failed.label || failed.role) {
    lines.push("Step: " + [failed.label, failed.role].filter(Boolean).join(" · "));
  }
  if (failed.error || context.runError) {
    lines.push("Error: " + (failed.error || context.runError));
  }
  lines.push("Use the smallest safe workflow change. Ask if this requires reconnecting an account or changing external credentials.");
  return lines.join("\\n");
}

function workflowRepairContext(run) {
  const nodes = Array.isArray(run.nodes) ? run.nodes : [];
  const failed = nodes.find(function(node) { return node && node.status === "failed"; }) || null;
  return {
    runId: run.id || "",
    trigger: run.trigger || "",
    status: run.status || "",
    startedAt: run.startedAt || "",
    finishedAt: run.finishedAt || "",
    failedStep: failed ? {
      nodeId: failed.nodeId || failed.id || "",
      label: failed.label || "",
      role: failed.role || "",
      error: failed.error ? workflowFriendlyErrorMessage(failed.error) : ""
    } : null,
    runError: run.error ? workflowFriendlyErrorMessage(run.error) : "",
    summary: run.summary || "",
    steps: nodes.map(function(node) {
      return {
        nodeId: node.nodeId || node.id || "",
        label: node.label || "",
        role: node.role || "",
        status: node.status || "",
        error: node.error ? workflowFriendlyErrorMessage(node.error) : ""
      };
    })
  };
}

async function testWorkflowDraft(nodeId) {
  syncWorkflowBuilderDraftFromDom();
  const draft = shellState.settings.draft;
  if (!draft || !Array.isArray(draft.nodes) || draft.nodes.length === 0) {
    return;
  }
  if (workflowDraftIsManagedRuntimeTemplate(draft)) {
    renderSystemMessage("Project workflows run from coordinator project runs. Select this workflow, then launch the matching workflow from the coordinator.");
    return;
  }
  const testNodes = nodeId
    ? draft.nodes.filter(function(node) { return node.id === nodeId; })
    : draft.nodes;
  if (testNodes.length === 0) {
    return;
  }
  const validation = validateWorkflowDraftForTest(Object.assign({}, draft, { nodes: testNodes }));
  if (validation.errors.length > 0) {
    shellState.settings.workflowBuilder.testResult = {
      id: "validation",
      name: draft.name || "Untitled workflow",
      status: "failed",
      nodes: validation.errors.map(function(error, index) {
        return {
          nodeId: "validation-" + String(index + 1),
          label: error.label,
          role: error.role,
          status: "failed",
          error: error.message
        };
      }),
      queuedRunIds: []
    };
    recordWorkflowRunFromTestResult(shellState.settings.workflowBuilder.testResult, nodeId || "");
    shellState.settings.workflowBuilder.testRunView = "graph";
    shellState.settings.workflowBuilder.testDetailsOpen = true;
    renderSettingsDetail();
    return;
  }
  shellState.settings.workflowBuilder.testRunning = true;
  shellState.settings.workflowBuilder.testResultStale = false;
  shellState.settings.workflowBuilder.selectedTestNodeId = nodeId || "";
  shellState.settings.workflowBuilder.testRunView = "graph";
  shellState.settings.workflowBuilder.testDetailsOpen = true;
  const firstRunnableTestNodeIndex = testNodes.findIndex(function(node) {
    return node.role !== "trigger" && node.role !== "action";
  });
  shellState.settings.workflowBuilder.testResult = {
    id: "running",
    name: nodeId ? "Node test" : draft.name || "Untitled workflow",
    status: "running",
    nodes: testNodes.map(function(node, index) {
      return {
        nodeId: node.id,
        label: node.label || node.role || node.id,
        role: node.role || "",
        status: node.role === "trigger" || node.role === "action" ? "skipped" : index === firstRunnableTestNodeIndex ? "running" : "pending"
      };
    }),
    queuedRunIds: []
  };
  renderSettingsDetail();
  try {
    const result = await shellRequest("/workflow-test-runs/run", {
      method: "POST",
      body: JSON.stringify({
        name: nodeId ? "Node test · " + (testNodes[0].label || testNodes[0].role || testNodes[0].id) : draft.name || "Untitled workflow",
        projectPath: shellState.activeProjectPath || "",
        nodes: testNodes.map(function(node) {
          return {
            id: node.id,
            type: node.type,
            role: node.role,
            label: node.label,
            config: Object.assign({}, node.config || {}, {
              provider: node.provider || undefined,
              model: node.model || undefined
            })
          };
        }),
        connectors: nodeId ? [] : (Array.isArray(draft.connectors) ? draft.connectors : workflowConnectorsFromNodes(draft.nodes))
      })
    });
    shellState.settings.workflowBuilder.testResult = result;
    recordWorkflowRunFromTestResult(result, nodeId || "");
    shellState.settings.workflowBuilder.testResultStale = false;
    shellState.settings.workflowBuilder.selectedTestNodeId = result.nodes && result.nodes[0] ? result.nodes[0].nodeId : "";
    shellState.settings.workflowBuilder.testDetailsOpen = true;
  } catch (error) {
    shellState.settings.workflowBuilder.testResult = {
      id: "request-failed",
      name: draft.name || "Untitled workflow",
      status: "failed",
      nodes: [{
        nodeId: "request",
        label: "Test request",
        role: "workflow-test",
        status: "failed",
        error: error.message || "Workflow test failed."
      }],
      queuedRunIds: []
    };
    recordWorkflowRunFromTestResult(shellState.settings.workflowBuilder.testResult, nodeId || "");
    shellState.settings.workflowBuilder.testDetailsOpen = true;
  } finally {
    shellState.settings.workflowBuilder.testRunning = false;
    renderSettingsDetail();
  }
}

async function runWorkflowManually() {
  syncWorkflowBuilderDraftFromDom();
  const draft = shellState.settings.draft;
  let savedWorkflowId = "";
  if (!draft) {
    renderSystemMessage("Open a workflow before running it.");
    return;
  }
  if (workflowDraftIsManagedRuntimeTemplate(draft)) {
    renderSystemMessage("Project workflows run from coordinator project runs. Select this workflow, then launch the matching workflow from the coordinator.");
    return;
  }
  shellState.settings.workflowBuilder.manualRunRunning = true;
  shellState.settings.workflowBuilder.activeToolbarPanel = "operations";
  shellState.settings.workflowBuilder.lastToolbarPanel = "operations";
  shellState.settings.workflowBuilder.settingsPanelOpen = false;
  shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  shellState.settings.workflowBuilder.testResult = null;
  shellState.settings.workflowBuilder.testDetailsOpen = false;
  renderSettingsDetail();
  try {
    const item = await saveWorkflowLibraryDraftConfirmed("");
    if (!item || !item.id) {
      throw new Error("Save the workflow before running it.");
    }
    savedWorkflowId = item.id;
    startManualWorkflowRunPolling(savedWorkflowId);
    const result = await shellRequest("/saved-workflows/" + encodeURIComponent(item.id) + "/run", { method: "POST" });
    await syncActiveWorkflowRuntimeFromServer();
    if (result && result.id) {
      openWorkflowRunPanel(result.id, item.id);
    } else {
      refreshOpenWorkflowRunOverlay();
    }
    renderSystemMessage("Manual workflow run finished with status " + (result.status || "completed") + ".");
  } catch (error) {
    if (savedWorkflowId) {
      await syncActiveWorkflowRuntimeFromServer().catch(function() {});
      const latestRun = workflowRunHistory(shellState.settings.draft || {})[0];
      if (latestRun && latestRun.id) {
        openWorkflowRunPanel(latestRun.id, savedWorkflowId);
      }
    }
    renderSystemMessage("Manual workflow run failed: " + (error.message || "Unable to run workflow."));
  } finally {
    stopManualWorkflowRunPolling();
    shellState.settings.workflowBuilder.manualRunRunning = false;
    renderSettingsDetail();
    renderSettingsSaveState();
  }
}

function startManualWorkflowRunPolling(workflowId) {
  stopManualWorkflowRunPolling();
  const builder = shellState.settings.workflowBuilder;
  const poll = function() {
    if (!builder.manualRunRunning) {
      stopManualWorkflowRunPolling();
      return;
    }
    void syncActiveWorkflowRuntimeFromServer().then(function() {
      const latestRun = workflowRunHistory(shellState.settings.draft || {})[0];
      if (!latestRun || !latestRun.id) {
        return;
      }
      if (!workflowOperationsRunPanelIsOpen()) {
        openWorkflowRunInOperationsPanel(latestRun, workflowId);
        return;
      }
      if (builder.operationsRunId !== latestRun.id && workflowRunStatusIsLive(latestRun.status)) {
        openWorkflowRunInOperationsPanel(latestRun, workflowId);
        return;
      }
      refreshOpenWorkflowRunPanel();
    }).catch(function() {});
  };
  builder.manualRunPollTimer = window.setInterval(poll, 1200);
  window.setTimeout(poll, 250);
}

function stopManualWorkflowRunPolling() {
  const builder = shellState.settings.workflowBuilder || {};
  if (builder.manualRunPollTimer) {
    window.clearInterval(builder.manualRunPollTimer);
    builder.manualRunPollTimer = null;
  }
}

function startWorkflowRunOverlayDrag(event) {
  const handle = event.target.closest("[data-workflow-run-drag-handle]");
  if (!handle || event.target.closest("button, a, input, textarea, select")) {
    return;
  }
  const dialog = handle.closest(".workflow-run-dialog");
  if (!dialog) {
    return;
  }
  event.preventDefault();
  const rect = dialog.getBoundingClientRect();
  const startX = event.clientX;
  const startY = event.clientY;
  const startLeft = rect.left;
  const startTop = rect.top;
  const onMove = function(moveEvent) {
    const maxLeft = Math.max(12, window.innerWidth - rect.width - 12);
    const maxTop = Math.max(12, window.innerHeight - rect.height - 12);
    const x = Math.max(12, Math.min(maxLeft, startLeft + moveEvent.clientX - startX));
    const y = Math.max(12, Math.min(maxTop, startTop + moveEvent.clientY - startY));
    shellState.settings.workflowBuilder.runOverlayPosition = { x, y };
    dialog.style.position = "absolute";
    dialog.style.left = Math.round(x) + "px";
    dialog.style.top = Math.round(y) + "px";
  };
  const onUp = function() {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
}

async function runWorkflowFromLibrary(workflowId) {
  if (!workflowId || shellState.settings.workflowBuilder.manualRunRunning) {
    return;
  }
  const item = workflowLibraryWithLegacyDraft().find(function(workflow) {
    return workflow && workflow.id === workflowId;
  });
  if (item && workflowDraftIsManagedRuntimeTemplate(item.draft)) {
    renderSystemMessage("Project workflows are selected for coordinator project runs, not manual automation runs.");
    return;
  }
  shellState.settings.workflowBuilder.manualRunRunning = true;
  renderSettingsDetail();
  try {
    shellState.settings.workflowBuilder.activeWorkflowId = workflowId;
    startManualWorkflowRunPolling(workflowId);
    const result = await shellRequest("/saved-workflows/" + encodeURIComponent(workflowId) + "/run", { method: "POST" });
    shellState.settings.workflowBuilder.library = await loadWorkflowLibraryFromServer();
    shellState.settings.workflowBuilder.testResult = result;
    if (result && result.id && shellState.settings.workflowBuilder.view === "editor") {
      openWorkflowRunPanel(result.id, workflowId);
    }
    refreshOpenWorkflowRunOverlay();
    renderSystemMessage("Manual workflow run finished with status " + (result.status || "completed") + ".");
  } catch (error) {
    renderSystemMessage("Manual workflow run failed: " + (error.message || "Unable to run workflow."));
  } finally {
    stopManualWorkflowRunPolling();
    shellState.settings.workflowBuilder.manualRunRunning = false;
    renderSettingsDetail();
    renderSettingsSaveState();
  }
}

function validateWorkflowDraftForTest(draft) {
  const errors = [];
  (draft.nodes || []).forEach(function(node) {
    if (node.type === "agent" && !workflowNodeIsCoordinatorHandoff(node)) {
      if (!workflowAgentConfiguredRole(node)) {
        errors.push({
          label: node.label || "Agent",
          role: node.role || "",
          message: "Missing required setting: Role"
        });
      }
      return;
    }
    const primitive = workflowPrimitiveById(node.role || "");
    const settings = primitive && Array.isArray(primitive.settings) ? primitive.settings : [];
    settings.forEach(function(setting) {
      if (!setting.required) {
        return;
      }
      const value = node.config && node.config[setting.name] !== undefined ? node.config[setting.name] : setting.defaultValue;
      if (node.role === "email.parse-work-request" && (setting.name === "subject" || setting.name === "body" || setting.name === "bodyText" || setting.name === "bodyHtml")) {
        return;
      }
      if (node.role === "coordinator.queue-from-request") {
        if (setting.name === "projectPath") {
          return;
        }
        if (setting.name === "request") {
          if (typeof workflowCoordinatorRequestConfigured === "function" && !workflowCoordinatorRequestConfigured(node)) {
            errors.push({
              label: node.label || primitive.label || node.role || "Node",
              role: node.role || "",
              message: "Missing required setting: Request"
            });
          }
          return;
        }
        if (setting.name === "workflowTemplate") {
          if (typeof workflowCoordinatorWorkflowTemplateConfigured === "function" && !workflowCoordinatorWorkflowTemplateConfigured(node)) {
            errors.push({
              label: node.label || primitive.label || node.role || "Node",
              role: node.role || "",
              message: "Missing required setting: Workflow template"
            });
          }
          return;
        }
      }
      if (value === undefined || value === null || String(value).trim() === "") {
        errors.push({
          label: node.label || primitive.label || node.role || "Node",
          role: node.role || "",
          message: "Missing required setting: " + (setting.label || setting.name)
        });
      }
    });
    workflowValidateNodeOAuthForTest(node, errors);
  });
  return { errors: errors };
}

function workflowValidateNodeOAuthForTest(node, errors) {
  const connectorId = workflowValidationOAuthConnectorId(node);
  if (!connectorId) {
    return;
  }
  const connectorName = workflowValidationConnectorName(connectorId);
  const accountId = node.config && node.config.accountId ? String(node.config.accountId) : "";
  const config = shellState.settingsCatalogs && shellState.settingsCatalogs.oauthAppConfigs
    ? shellState.settingsCatalogs.oauthAppConfigs[connectorId]
    : null;
  const requiredScopes = workflowValidationRequiredScopes(node, connectorId);
  const appScopes = config && Array.isArray(config.scopes) ? config.scopes : [];
  const account = accountId ? workflowValidationOAuthAccountById(connectorId, accountId) : null;
  const label = node.label || node.role || "Node";
  if (!config || !config.clientSecretConfigured) {
    errors.push({ label: label, role: node.role || "", message: "Configure " + connectorName + " app" });
    return;
  }
  if (!accountId) {
    errors.push({ label: label, role: node.role || "", message: "Missing required setting: Account" });
    return;
  }
  if (!account) {
    errors.push({ label: label, role: node.role || "", message: "Select a connected " + connectorName + " account" });
    return;
  }
  if (account.status !== "connected") {
    errors.push({ label: label, role: node.role || "", message: "Reconnect " + connectorName + " account" });
    return;
  }
  if (requiredScopes.some(function(scope) { return !workflowValidationScopesCover(connectorId, appScopes, scope); })) {
    errors.push({ label: label, role: node.role || "", message: "Add selected " + connectorName + " scopes to app" });
    return;
  }
  const accountScopes = Array.isArray(account.scopes) ? account.scopes : [];
  if (requiredScopes.some(function(scope) { return !workflowValidationScopesCover(connectorId, accountScopes, scope); })) {
    errors.push({ label: label, role: node.role || "", message: "Reconnect " + connectorName + " with selected scopes" });
  }
}

function workflowValidationOAuthConnectorId(node) {
  if (node && node.role && String(node.role).indexOf("gmail.") === 0) {
    return "gmail";
  }
  if (typeof workflowOAuthConnectorIdForNode === "function") {
    return workflowOAuthConnectorIdForNode(node) || "";
  }
  return "";
}

function workflowValidationConnectorName(connectorId) {
  if (connectorId === "gmail") {
    return "Gmail";
  }
  if (typeof workflowOAuthConnectorMeta === "function") {
    const meta = workflowOAuthConnectorMeta(connectorId);
    if (meta && meta.name) {
      return meta.name;
    }
  }
  return titleCase(connectorId);
}

function workflowValidationOAuthAccountById(connectorId, accountId) {
  if (connectorId === "gmail") {
    const accounts = shellState.settingsCatalogs && Array.isArray(shellState.settingsCatalogs.oauthAccounts) ? shellState.settingsCatalogs.oauthAccounts : [];
    return accounts.find(function(account) { return account.id === accountId; }) || null;
  }
  const byConnector = shellState.settingsCatalogs && shellState.settingsCatalogs.oauthAccountsByConnector ? shellState.settingsCatalogs.oauthAccountsByConnector : {};
  const accounts = Array.isArray(byConnector[connectorId]) ? byConnector[connectorId] : [];
  return accounts.find(function(account) { return account.id === accountId; }) || null;
}

function workflowValidationRequiredScopes(node, connectorId) {
  if (connectorId === "gmail") {
    if (typeof workflowGmailSelectedScopes === "function") {
      return workflowGmailSelectedScopes(node);
    }
    if (typeof workflowGmailDefaultScopesForRole === "function") {
      return workflowGmailDefaultScopesForRole(node.role || "");
    }
    if (node.role === "gmail.create-draft") {
      return ["https://www.googleapis.com/auth/gmail.compose"];
    }
    if (node.role === "gmail.mark-processed") {
      return ["https://www.googleapis.com/auth/gmail.modify"];
    }
    if (String(node.role || "").indexOf("gmail.") === 0) {
      return ["https://www.googleapis.com/auth/gmail.readonly"];
    }
    return [];
  }
  return node.config && Array.isArray(node.config.requiredScopes) ? node.config.requiredScopes.filter(Boolean) : [];
}

function workflowValidationScopesCover(connectorId, grantedScopes, requiredScope) {
  const scopes = Array.isArray(grantedScopes) ? grantedScopes.filter(Boolean) : [];
  if (!requiredScope || scopes.indexOf(requiredScope) >= 0) {
    return true;
  }
  if (connectorId === "gmail" && scopes.indexOf("https://mail.google.com/") >= 0) {
    return true;
  }
  if (connectorId === "gmail" && requiredScope === "https://www.googleapis.com/auth/gmail.readonly") {
    return scopes.indexOf("https://www.googleapis.com/auth/gmail.modify") >= 0;
  }
  if (connectorId === "gmail" && requiredScope === "https://www.googleapis.com/auth/gmail.metadata") {
    return scopes.indexOf("https://www.googleapis.com/auth/gmail.modify") >= 0 ||
      scopes.indexOf("https://www.googleapis.com/auth/gmail.readonly") >= 0;
  }
  return false;
}

async function connectWorkflowGmailAccount(options) {
  const popup = openOAuthAuthorizationPopupPlaceholder("gmail", "Gmail");
  try {
    const body = options && options.reconnectAccountId ? { reconnectAccountId: options.reconnectAccountId } : {};
    const result = await shellRequest("/oauth/apps/gmail/start", {
      method: "POST",
      body: JSON.stringify(body)
    });
    openOAuthAuthorizationPopup(result, "gmail", "Gmail", popup);
  } catch (error) {
    closeOAuthAuthorizationPopup(popup);
    renderSystemMessage((error.message || "Configure the Gmail OAuth app before connecting an account.") + " Open Settings > Connectors to enter the Google OAuth app credentials.");
  }
}

async function connectWorkflowGitHubAccount(options) {
  const popup = openOAuthAuthorizationPopupPlaceholder("github", "GitHub");
  try {
    const body = options && options.reconnectAccountId ? { reconnectAccountId: options.reconnectAccountId } : {};
    const result = await shellRequest("/oauth/apps/github/start", {
      method: "POST",
      body: JSON.stringify(body)
    });
    openOAuthAuthorizationPopup(result, "github", "GitHub", popup);
  } catch (error) {
    closeOAuthAuthorizationPopup(popup);
    renderSystemMessage((error.message || "Configure the GitHub OAuth app before connecting an account.") + " Open Settings > Connectors to enter the GitHub OAuth app credentials.");
  }
}

async function connectWorkflowOAuthAccount(connectorId, options) {
  if (!connectorId) {
    return;
  }
  const meta = typeof workflowOAuthConnectorMeta === "function" ? workflowOAuthConnectorMeta(connectorId) : { name: connectorId };
  const body = await workflowOAuthConnectionStartBody(connectorId);
  if (body === null) {
    return;
  }
  if (options && options.reconnectAccountId) {
    body.reconnectAccountId = options.reconnectAccountId;
  }
  const popup = openOAuthAuthorizationPopupPlaceholder(connectorId, meta.name);
  try {
    const result = await shellRequest("/oauth/apps/" + encodeURIComponent(connectorId) + "/start", {
      method: "POST",
      body: JSON.stringify(body || {})
    });
    openOAuthAuthorizationPopup(result, connectorId, meta.name, popup);
  } catch (error) {
    closeOAuthAuthorizationPopup(popup);
    renderSystemMessage((error.message || "Configure the " + meta.name + " OAuth app before connecting an account.") + " Open Settings > Connectors to enter the " + meta.name + " OAuth app credentials.");
  }
}

function openOAuthAuthorizationPopupPlaceholder(connectorId, connectorName) {
  const popup = window.open("about:blank", "aegis-oauth-" + connectorId, oauthAuthorizationPopupFeatures());
  if (!popup) {
    renderSystemMessage("Popup blocked. Allow popups for this site, then try connecting " + connectorName + " again.");
    return null;
  }
  try {
    popup.document.title = "Connecting " + connectorName;
    popup.document.body.innerHTML = "<p style='font-family: system-ui, sans-serif; padding: 16px;'>Preparing " + escapeHtml(connectorName) + " sign-in...</p>";
  } catch {}
  return popup;
}

function closeOAuthAuthorizationPopup(popup) {
  if (popup && !popup.closed) {
    try {
      popup.close();
    } catch {}
  }
}

function openOAuthAuthorizationPopup(result, connectorId, connectorName, existingPopup) {
  if (!result || !result.authorizationUrl) {
    closeOAuthAuthorizationPopup(existingPopup);
    return;
  }
  const popup = existingPopup || window.open(result.authorizationUrl, "aegis-oauth-" + connectorId, oauthAuthorizationPopupFeatures());
  if (!popup) {
    window.location.href = result.authorizationUrl;
    return;
  }
  if (existingPopup) {
    try {
      popup.location.href = result.authorizationUrl;
    } catch {
      closeOAuthAuthorizationPopup(popup);
      renderSystemMessage("Unable to open " + connectorName + " sign-in. Allow popups for this site, then try again.");
      return;
    }
  }
  beginOAuthAccountCompletionWatch(connectorId, popup, connectorName, result.account && result.account.id ? result.account.id : "");
  renderSystemMessage("Complete " + connectorName + " sign-in in the popup window.");
}

function oauthAuthorizationPopupFeatures() {
  const width = 520;
  const height = 720;
  const left = Math.max(0, Math.round((window.screenX || 0) + ((window.outerWidth || window.innerWidth || width) - width) / 2));
  const top = Math.max(0, Math.round((window.screenY || 0) + ((window.outerHeight || window.innerHeight || height) - height) / 2));
  return "popup=yes,width=" + width + ",height=" + height + ",left=" + left + ",top=" + top + ",resizable=yes,scrollbars=yes";
}

function beginOAuthAccountCompletionWatch(connectorId, popup, connectorName, accountId) {
  const connectorsState = shellState.settings.connectors = shellState.settings.connectors || {};
  if (connectorsState.oauthPopupWatchTimer) {
    window.clearTimeout(connectorsState.oauthPopupWatchTimer);
    connectorsState.oauthPopupWatchTimer = null;
  }
  connectorsState.oauthPopupConnectorId = connectorId;
  connectorsState.oauthPopupAccountId = accountId || "";
  connectorsState.oauthPopupDeadlineAt = Date.now() + 180000;
  const poll = async function() {
    try {
      const account = await refreshOAuthAccountsAfterConnection(connectorId, accountId || "");
      if (account && account.status === "connected") {
        finishOAuthAccountConnection(connectorId, connectorName, popup, account);
        return;
      }
    } catch {}
    if (popup && popup.closed) {
      connectorsState.oauthPopupWatchTimer = null;
      return;
    }
    if (Date.now() > connectorsState.oauthPopupDeadlineAt) {
      connectorsState.oauthPopupWatchTimer = null;
      return;
    }
    connectorsState.oauthPopupWatchTimer = window.setTimeout(poll, 1500);
  };
  connectorsState.oauthPopupWatchTimer = window.setTimeout(poll, 1500);
}

async function refreshOAuthAccountsAfterConnection(connectorId, accountId) {
  const accounts = connectorId === "gmail"
    ? await loadWorkflowOAuthAccounts(true)
    : await loadWorkflowOAuthAccountsForConnector(connectorId, true);
  if (accountId) {
    return (Array.isArray(accounts) ? accounts : []).find(function(account) {
      return account.id === accountId;
    }) || null;
  }
  return (Array.isArray(accounts) ? accounts : []).find(function(account) {
    return account.status === "connected";
  }) || null;
}

function finishOAuthAccountConnection(connectorId, connectorName, popup, account) {
  const connectorsState = shellState.settings.connectors = shellState.settings.connectors || {};
  if (connectorsState.oauthPopupWatchTimer) {
    window.clearTimeout(connectorsState.oauthPopupWatchTimer);
    connectorsState.oauthPopupWatchTimer = null;
  }
  if (popup && !popup.closed) {
    try {
      popup.close();
    } catch {}
  }
  if (shellState.settings.activeCardId === "connectors" && connectorsState.activeConnectorId === connectorId) {
    renderSettingsDetail();
  }
  if (shellState.view === "workflows") {
    renderWorkflowScreen();
  }
  if (shellState.view === "dashboard" && typeof renderUserDashboardOrDefer === "function") {
    if (connectorId === "google-calendar" && typeof refreshUserDashboardGoogleCalendarAfterReconnect === "function") {
      refreshUserDashboardGoogleCalendarAfterReconnect();
    } else if (connectorId === "google-calendar" && typeof refreshUserDashboardCalendarViews === "function") {
      refreshUserDashboardCalendarViews();
    } else if (connectorId === "gmail" && typeof loadUserDashboardPlannerData === "function") {
      loadUserDashboardPlannerData(true);
    } else {
      renderUserDashboardOrDefer();
    }
  }
  renderSystemMessage((connectorName || "OAuth") + " account connected" + (account && account.accountEmail ? ": " + account.accountEmail : "") + ".");
}

function handleOAuthCallbackMessage(event) {
  if (event.origin !== window.location.origin) {
    return;
  }
  const payload = event.data || {};
  if (!payload || payload.type !== "aegis-oauth-connected" || !payload.connectorId) {
    return;
  }
  const connectorId = payload.connectorId || "";
  const meta = typeof workflowOAuthConnectorMeta === "function" ? workflowOAuthConnectorMeta(connectorId) : { name: connectorId || "OAuth" };
  void refreshOAuthAccountsAfterConnection(connectorId, payload.accountId || "").then(function(account) {
    finishOAuthAccountConnection(connectorId, meta.name, null, account || payload);
  });
}

async function workflowOAuthConnectionStartBody(connectorId) {
  if (connectorId !== "shopify") {
    return {};
  }
  const shopDomain = await openShellTextOverlay({
    title: "Connect Shopify",
    message: "Enter the Shopify shop domain for this account connection.",
    label: "Shop domain",
    placeholder: "example.myshopify.com",
    defaultValue: "example.myshopify.com",
    confirmLabel: "Continue"
  });
  if (shopDomain === null) {
    return null;
  }
  const normalized = normalizeShopifyShopDomainForClient(shopDomain);
  if (!normalized) {
    renderSystemMessage("Enter a Shopify shop domain like example.myshopify.com.");
    return null;
  }
  return { shopDomain: normalized, apiVersion: "2026-01" };
}

function normalizeShopifyShopDomainForClient(value) {
  const raw = String(value || "").trim().toLowerCase().replace(/^https?:\\/\\//, "").replace(/\\/.*$/, "");
  if (!raw) {
    return "";
  }
  const domain = raw.indexOf(".") >= 0 ? raw : raw + ".myshopify.com";
  return /^[a-z0-9][a-z0-9-]*\\.myshopify\\.com$/.test(domain) ? domain : "";
}

async function refreshWorkflowGmailAccounts() {
  await loadWorkflowOAuthAccounts(true);
  renderSettingsDetail();
}

async function refreshWorkflowGitHubAccounts() {
  await loadWorkflowOAuthAccountsForConnector("github", true);
  renderSettingsDetail();
}

async function refreshWorkflowOAuthAccounts(connectorId) {
  if (!connectorId) {
    return;
  }
  await loadWorkflowOAuthAccountsForConnector(connectorId, true);
  renderSettingsDetail();
}

async function revokeWorkflowGmailAccount(accountId) {
  if (!accountId) {
    return;
  }
  if (!shellState.settings.connectors) {
    shellState.settings.connectors = { activeConnectorId: "", pendingRevokeAccountId: "" };
  }
  if (shellState.settings.connectors.pendingRevokeAccountId !== accountId) {
    shellState.settings.connectors.pendingRevokeAccountId = accountId;
    renderSettingsDetail();
    return;
  }
  shellState.settings.connectors.pendingRevokeAccountId = "";
  await shellRequest("/oauth/accounts/" + encodeURIComponent(accountId) + "/revoke", { method: "POST" });
  await loadWorkflowOAuthAccounts(true);
  renderSettingsDetail();
}

async function revokeWorkflowGitHubAccount(accountId) {
  if (!accountId) {
    return;
  }
  if (!shellState.settings.connectors) {
    shellState.settings.connectors = { activeConnectorId: "", pendingRevokeAccountId: "" };
  }
  if (shellState.settings.connectors.pendingRevokeAccountId !== accountId) {
    shellState.settings.connectors.pendingRevokeAccountId = accountId;
    renderSettingsDetail();
    return;
  }
  shellState.settings.connectors.pendingRevokeAccountId = "";
  await shellRequest("/oauth/accounts/" + encodeURIComponent(accountId) + "/revoke", { method: "POST" });
  await loadWorkflowOAuthAccountsForConnector("github", true);
  renderSettingsDetail();
}

async function revokeWorkflowOAuthAccount(accountId, connectorId) {
  if (!accountId) {
    return;
  }
  if (!shellState.settings.connectors) {
    shellState.settings.connectors = { activeConnectorId: "", pendingRevokeAccountId: "" };
  }
  if (shellState.settings.connectors.pendingRevokeAccountId !== accountId) {
    shellState.settings.connectors.pendingRevokeAccountId = accountId;
    renderSettingsDetail();
    return;
  }
  shellState.settings.connectors.pendingRevokeAccountId = "";
  await shellRequest("/oauth/accounts/" + encodeURIComponent(accountId) + "/revoke", { method: "POST" });
  if (connectorId) {
    await loadWorkflowOAuthAccountsForConnector(connectorId, true);
  }
  renderSettingsDetail();
}

function applyWorkflowAssistResult(result) {
  if (!shellState.settings.draft) {
    shellState.settings.draft = blankWorkflowDraft();
  }
  const before = portableWorkflowDraft(shellState.settings.draft);
  const draft = result && result.draft ? result.draft : {};
  shellState.settings.draft = Object.assign({}, shellState.settings.draft, draft);
  shellState.settings.draft.copilotPrompt = "";
  if (!Array.isArray(shellState.settings.draft.nodes) || shellState.settings.draft.nodes.length === 0) {
    shellState.settings.draft.nodes = blankWorkflowDraft().nodes;
  }
  shellState.settings.draft.connectors = Array.isArray(shellState.settings.draft.connectors) && shellState.settings.draft.connectors.length > 0
    ? shellState.settings.draft.connectors
    : workflowConnectorsFromNodes(shellState.settings.draft.nodes);
  const after = portableWorkflowDraft(shellState.settings.draft);
  const changed = stableSettingsSnapshot(before) !== stableSettingsSnapshot(after);
  if (!workflowSelectedNodeIds().length && shellState.settings.draft.nodes[0]) {
    setWorkflowSelectedNodeIds([shellState.settings.draft.nodes[0].id]);
  }
  shellState.settings.workflowBuilder.settingsPanelOpen = false;
  shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  shellState.settings.workflowBuilder.activeToolbarPanel = "helper";
  shellState.settings.workflowBuilder.lastToolbarPanel = "helper";
  const questions = Array.isArray(result.questions) ? result.questions : [];
  const notes = Array.isArray(result.notes) ? result.notes : [];
  const warnings = Array.isArray(result.warnings) ? result.warnings : [];
  const summary = changed ? workflowDraftChangeSummary(before, after) : [];
  shellState.settings.workflowBuilder.lastAssistBeforeDraft = changed ? before : null;
  shellState.settings.workflowBuilder.lastAssistAfterDraft = changed ? after : null;
  replaceLastWorkflowAssistMessage(workflowAssistResponseText(result.reply, questions, notes, warnings, summary));
  shellState.settings.draft.assistantMessages = shellState.settings.workflowBuilder.assistMessages || [];
  renderSettingsDetail();
  renderSettingsSaveState();
}

function keepWorkflowAssistChanges() {
  shellState.settings.workflowBuilder.lastAssistBeforeDraft = null;
  shellState.settings.workflowBuilder.lastAssistAfterDraft = null;
  renderSettingsDetail();
}

function discardWorkflowAssistChanges() {
  const before = shellState.settings.workflowBuilder.lastAssistBeforeDraft;
  if (!before) {
    return;
  }
  shellState.settings.draft = normalizeImportedWorkflowDraft(before);
  setWorkflowSelectedNodeIds(shellState.settings.draft.nodes[0] ? [shellState.settings.draft.nodes[0].id] : []);
  shellState.settings.workflowBuilder.lastAssistBeforeDraft = null;
  shellState.settings.workflowBuilder.lastAssistAfterDraft = null;
  replaceLastWorkflowAssistMessage("I discarded the last workflow agent change.");
  renderSettingsDetail();
  renderSettingsSaveState();
}

function replaceLastWorkflowAssistMessage(content, status) {
  const messages = shellState.settings.workflowBuilder.assistMessages || [];
  const completedAt = Date.now();
  if (messages.length === 0 || messages[messages.length - 1].role !== "assistant") {
    messages.push({ role: "assistant", content: content, status: status || "complete", completedAt: completedAt });
  } else {
    const previous = messages[messages.length - 1] || {};
    const startedAt = Number(previous.startedAt || 0);
    messages[messages.length - 1] = Object.assign({}, previous, {
      role: "assistant",
      content: content,
      status: status || "complete",
      completedAt: completedAt
    }, startedAt > 0 ? { durationMs: Math.max(0, completedAt - startedAt) } : {});
  }
  shellState.settings.workflowBuilder.assistMessages = messages;
  shellState.settings.workflowBuilder.assistWorkflowId = shellState.settings.workflowBuilder.activeWorkflowId || "";
  if (shellState.settings.draft) {
    shellState.settings.draft.assistantMessages = messages;
  }
}

function workflowAssistResponseText(reply, questions, notes, warnings, summary) {
  const lines = [reply || "I updated the workflow draft."];
  if (summary && summary.length > 0) {
    lines.push("Changes:");
    summary.forEach(function(item) {
      lines.push("- " + item);
    });
  }
  if (questions.length > 0) {
    lines.push("Questions:");
    questions.forEach(function(question) {
      lines.push("- " + question);
    });
  }
  if (notes.length > 0) {
    lines.push("Notes:");
    notes.forEach(function(note) {
      lines.push("- " + note);
    });
  }
  if (warnings.length > 0) {
    lines.push("Warnings:");
    warnings.forEach(function(warning) {
      lines.push("- " + warning);
    });
  }
  return lines.join("\\n");
}

function workflowDraftChangeSummary(before, after) {
  const lines = [];
  const beforeNodes = Array.isArray(before.nodes) ? before.nodes : [];
  const afterNodes = Array.isArray(after.nodes) ? after.nodes : [];
  if (before.name !== after.name) {
    lines.push("Renamed workflow to " + after.name + ".");
  }
  if (beforeNodes.length !== afterNodes.length) {
    lines.push("Changed visible node count from " + String(beforeNodes.length) + " to " + String(afterNodes.length) + ".");
  }
  const beforeRoles = beforeNodes.map(function(node) { return node.role; }).join(", ");
  const afterRoles = afterNodes.map(function(node) { return node.role; }).join(", ");
  if (beforeRoles !== afterRoles) {
    lines.push("Node roles: " + afterRoles + ".");
  }
  const beforeById = {};
  beforeNodes.forEach(function(node) {
    if (node && node.id) {
      beforeById[node.id] = node;
    }
  });
  afterNodes.forEach(function(node) {
    const beforeNode = node && node.id ? beforeById[node.id] : null;
    if (!beforeNode) {
      return;
    }
    if (stableSettingsSnapshot(beforeNode.config || {}) !== stableSettingsSnapshot(node.config || {})) {
      lines.push("Updated " + (node.label || node.role || node.id) + " configuration.");
    }
  });
  return lines;
}

function addWorkflowActionNode(actionKind, label, point, objectiveOverride) {
  if (!shellState.settings.draft) {
    return;
  }
  const builder = shellState.settings.workflowBuilder;
  const nodes = Array.isArray(shellState.settings.draft.nodes) ? shellState.settings.draft.nodes : [];
  const looseNode = Boolean(builder.actionPickerLooseNode && point);
  const afterId = looseNode ? "" : (builder.insertAfterNodeId || builder.selectedNodeId || (nodes[nodes.length - 1] && nodes[nodes.length - 1].id) || "");
  const beforeId = looseNode ? "" : (builder.insertBeforeNodeId || "");
  const afterIndex = Math.max(0, nodes.findIndex(function(item) {
    return item.id === afterId;
  }));
  const previous = nodes[afterIndex] || nodes[nodes.length - 1] || { x: 420, y: 220 };
  const canvasPoint = point || {
    x: Number(previous.x || 420),
    y: Number(previous.y || 220) + 170
  };
  const kind = actionKind || "action";
  const node = workflowActionNode(kind, label || titleCase(kind.split(":").pop()), canvasPoint, objectiveOverride);
  const nextNodes = nodes.slice();
  if (looseNode || !nodes.length || !afterId) {
    nextNodes.push(node);
  } else {
    nextNodes.splice(afterIndex + 1, 0, node);
    normalizeWorkflowNodeSpacing(nextNodes, afterIndex + 1);
  }
  shellState.settings.draft.nodes = nextNodes;
  if (looseNode || !afterId) {
    shellState.settings.draft.connectors = Array.isArray(shellState.settings.draft.connectors) ? shellState.settings.draft.connectors : [];
  } else {
    shellState.settings.draft.connectors = workflowConnectorsWithInsertedNode(
      Array.isArray(shellState.settings.draft.connectors) ? shellState.settings.draft.connectors : workflowConnectorsFromNodes(nodes),
      afterId,
      node.id,
      beforeId || (nodes[afterIndex + 1] && nodes[afterIndex + 1].id)
    );
  }
  setWorkflowSelectedNodeIds([node.id]);
  shellState.settings.workflowBuilder.selectedConnectorIndex = "";
  shellState.settings.workflowBuilder.actionPickerOpen = false;
  shellState.settings.workflowBuilder.actionPickerCanvasPoint = null;
  shellState.settings.workflowBuilder.actionPickerLooseNode = false;
  shellState.settings.workflowBuilder.insertAfterNodeId = "";
  shellState.settings.workflowBuilder.insertBeforeNodeId = "";
  shellState.settings.workflowBuilder.replaceNodeId = "";
  shellState.settings.workflowBuilder.actionPickerSearch = "";
  shellState.settings.workflowBuilder.settingsPanelOpen = false;
  shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  if (shellState.settings.workflowBuilder.activeToolbarPanel === "settings") {
    shellState.settings.workflowBuilder.activeToolbarPanel = "";
  }
  renderSettingsDetail();
  renderSettingsSaveState();
}

function replaceWorkflowNodeKind(nodeId, actionKind, label) {
  if (!nodeId || !shellState.settings.draft || !Array.isArray(shellState.settings.draft.nodes)) {
    return;
  }
  const node = shellState.settings.draft.nodes.find(function(item) {
    return item.id === nodeId;
  });
  if (!node) {
    return;
  }
  const next = workflowActionNode(actionKind || "action", label || titleCase(actionKind || "Action"), { x: node.x, y: node.y });
  node.type = next.type;
  node.role = next.role;
  node.label = next.label;
  node.objective = next.objective;
  node.provider = next.provider || node.provider || "";
  node.model = next.model || node.model || "";
  node.promptProfile = next.promptProfile || node.promptProfile || "";
  node.approvalPolicyClass = next.approvalPolicyClass || node.approvalPolicyClass || "";
  node.config = next.config || {};
  if (next.type === "agent") {
    node.memory = next.memory;
    node.tools = next.tools;
    node.outputFormatter = next.outputFormatter;
  } else {
    node.memory = "";
    node.tools = "";
    node.outputFormatter = "";
  }
  setWorkflowSelectedNodeIds([node.id]);
  shellState.settings.workflowBuilder.actionPickerOpen = false;
  shellState.settings.workflowBuilder.actionPickerMode = "step";
  shellState.settings.workflowBuilder.actionPickerPort = "";
  shellState.settings.workflowBuilder.actionPickerNodeId = "";
  shellState.settings.workflowBuilder.replaceNodeId = "";
  shellState.settings.workflowBuilder.settingsPanelOpen = false;
  shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  if (shellState.settings.workflowBuilder.activeToolbarPanel === "settings") {
    shellState.settings.workflowBuilder.activeToolbarPanel = "";
  }
  renderSettingsDetail();
  renderSettingsSaveState();
}

function openWorkflowNodeSettings(nodeId) {
  syncWorkflowBuilderDraftFromDom();
  const node = workflowNodeById(nodeId);
  setWorkflowSelectedNodeIds(nodeId ? [nodeId] : []);
  if (!workflowNodeIsConfigured(node)) {
    openWorkflowNodeKindPicker(nodeId);
    return;
  }
  shellState.settings.workflowBuilder.settingsPanelOpen = true;
  shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  shellState.settings.workflowBuilder.activeToolbarPanel = "settings";
  shellState.settings.workflowBuilder.actionPickerOpen = false;
  renderSettingsDetail();
}

function closeWorkflowNodeSettings() {
  syncWorkflowBuilderDraftFromDom();
  shellState.settings.workflowBuilder.settingsPanelOpen = false;
  shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  if (shellState.settings.workflowBuilder.activeToolbarPanel === "settings") {
    shellState.settings.workflowBuilder.activeToolbarPanel = "";
  }
  renderSettingsDetail();
}

function toggleWorkflowToolbarPanel(panelId) {
  const panel = ["operations", "helper", "settings"].indexOf(panelId) >= 0 ? panelId : "operations";
  if (panel === "settings") {
    syncWorkflowBuilderDraftFromDom();
  } else {
    updateWorkflowBuilderDraft();
  }
  if (panel === "settings") {
    const node = workflowNodeById(shellState.settings.workflowBuilder.selectedNodeId);
    const connectorSelected = shellState.settings.workflowBuilder.selectedConnectorIndex !== "";
    if (!node && !connectorSelected) {
      return;
    }
    if (node && !workflowNodeIsConfigured(node)) {
      openWorkflowNodeKindPicker(node.id);
      return;
    }
    shellState.settings.workflowBuilder.settingsPanelOpen = true;
    shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  } else {
    shellState.settings.workflowBuilder.settingsPanelOpen = false;
    shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  }
  const isSame = shellState.settings.workflowBuilder.activeToolbarPanel === panel;
  if (isSame && !shellState.settings.workflowBuilder.toolbarPanelPinned) {
    if (panel === "settings") {
      shellState.settings.workflowBuilder.settingsPanelOpen = false;
      shellState.settings.workflowBuilder.settingsPanelAttachment = "";
    }
    shellState.settings.workflowBuilder.activeToolbarPanel = "";
  } else {
    shellState.settings.workflowBuilder.activeToolbarPanel = panel;
    shellState.settings.workflowBuilder.lastToolbarPanel = panel;
  }
  renderSettingsDetail();
  renderSettingsSaveState();
}

function toggleWorkflowToolbarPanelOpen() {
  const builder = shellState.settings.workflowBuilder;
  if (builder.activeToolbarPanel) {
    closeWorkflowToolbarPanel();
    return;
  }
  toggleWorkflowToolbarPanel(builder.lastToolbarPanel || "operations");
}

function closeWorkflowToolbarPanel() {
  syncWorkflowBuilderDraftFromDom();
  if (shellState.settings.workflowBuilder.activeToolbarPanel === "settings") {
    shellState.settings.workflowBuilder.settingsPanelOpen = false;
    shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  }
  shellState.settings.workflowBuilder.activeToolbarPanel = "";
  renderSettingsDetail();
  renderSettingsSaveState();
}

function dismissWorkflowCanvasHelperIntro() {
  if (!shellState.settings.draft) {
    return;
  }
  const intro = document.querySelector("[data-workflow-helper-intro]");
  const helperButton = document.querySelector("[data-workflow-toolbar-open='helper']");
  shellState.settings.draft.helperIntroDismissed = true;
  if (intro && helperButton) {
    const introRect = intro.getBoundingClientRect();
    const buttonRect = helperButton.getBoundingClientRect();
    intro.style.setProperty("--workflow-helper-land-x", String(buttonRect.left + buttonRect.width / 2 - (introRect.left + introRect.width / 2)) + "px");
    intro.style.setProperty("--workflow-helper-land-y", String(buttonRect.top + buttonRect.height / 2 - (introRect.top + introRect.height / 2)) + "px");
    intro.classList.add("dismissing");
    helperButton.classList.add("workflow-toolbar-button-landing");
    window.setTimeout(function() {
      helperButton.classList.remove("workflow-toolbar-button-landing");
      renderSettingsDetail();
      renderSettingsSaveState();
    }, 520);
    return;
  }
  renderSettingsDetail();
  renderSettingsSaveState();
}

function toggleWorkflowToolbarPanelPinned() {
  const builder = shellState.settings.workflowBuilder;
  builder.toolbarPanelPinned = !builder.toolbarPanelPinned;
  if (builder.toolbarPanelPinned && !builder.activeToolbarPanel) {
    builder.activeToolbarPanel = "operations";
  }
  localStorage.setItem("agentHarnessWorkflowToolbarPinned", builder.toolbarPanelPinned ? "1" : "0");
  renderSettingsDetail();
}

function startWorkflowToolbarPanelResize(event) {
  if (!shellState.settings.workflowBuilder.toolbarPanelPinned) {
    return;
  }
  event.preventDefault();
  const startX = event.clientX;
  const startWidth = workflowToolbarPanelWidth();
  const onMove = function(moveEvent) {
    const nextWidth = Math.max(300, Math.min(560, startWidth + (startX - moveEvent.clientX)));
    shellState.settings.workflowBuilder.toolbarPanelWidth = nextWidth;
    localStorage.setItem("agentHarnessWorkflowToolbarWidth", String(nextWidth));
    document.querySelectorAll(".workflow-builder").forEach(function(builder) {
      builder.style.setProperty("--workflow-toolbar-panel-width", String(nextWidth) + "px");
    });
  };
  const onUp = function() {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
}

function workflowActionPickerStyleAttr() {
  const position = shellState.settings.workflowBuilder.actionPickerPosition;
  if (!position || !Number.isFinite(Number(position.x)) || !Number.isFinite(Number(position.y))) {
    return "";
  }
  return " style='left:" + escapeAttr(String(Math.round(Number(position.x)))) + "px; top:" + escapeAttr(String(Math.round(Number(position.y)))) + "px; right:auto;'";
}

function startWorkflowActionPickerDrag(event) {
  const panel = event.target.closest("[data-workflow-action-picker-panel]");
  if (!panel || event.target.closest("[data-workflow-action-picker-close]")) {
    return;
  }
  event.preventDefault();
  const rect = panel.getBoundingClientRect();
  const startX = event.clientX;
  const startY = event.clientY;
  const startLeft = rect.left;
  const startTop = rect.top;
  const onMove = function(moveEvent) {
    const maxLeft = Math.max(12, window.innerWidth - rect.width - 12);
    const maxTop = Math.max(12, window.innerHeight - rect.height - 12);
    const x = Math.max(12, Math.min(maxLeft, startLeft + moveEvent.clientX - startX));
    const y = Math.max(12, Math.min(maxTop, startTop + moveEvent.clientY - startY));
    shellState.settings.workflowBuilder.actionPickerPosition = { x, y };
    panel.style.left = Math.round(x) + "px";
    panel.style.top = Math.round(y) + "px";
    panel.style.right = "auto";
  };
  const onUp = function() {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
}

function workflowNodeById(nodeId) {
  const nodes = shellState.settings.draft && Array.isArray(shellState.settings.draft.nodes) ? shellState.settings.draft.nodes : [];
  return nodes.find(function(node) {
    return node.id === nodeId;
  }) || null;
}

function workflowNodeIsConfigured(node) {
  if (!node) {
    return false;
  }
  if (node.type === "agent") {
    return true;
  }
  if (node.type === "note" || node.role === "workflow.note") {
    return true;
  }
  if (node.type === "trigger") {
    return node.role && node.role !== "trigger";
  }
  if (node.type === "action") {
    return node.role && node.role !== "action";
  }
  return true;
}

function workflowNodeIsCoordinatorHandoff(node) {
  const role = String(node && node.role || "");
  return role === "coordinator.queue-from-request" || role.indexOf("coordinator.") === 0;
}

function workflowActionNode(kind, label, point, objectiveOverride) {
  const primitive = workflowPrimitiveById(kind);
  const nodeType = workflowNodeTypeForActionKind(kind, primitive);
  const config = workflowDefaultPrimitiveConfig(primitive);
  if (String(kind || "").indexOf("gmail.") === 0) {
    config.scopes = workflowGmailDefaultScopesForRole(kind);
  }
  if (kind === "agent.delegate") {
    config.agentRole = "workflow-agent";
  }
  const node = {
    id: uniqueWorkflowNodeId(kind || "action"),
    type: nodeType,
    role: nodeType === "agent" ? (kind || "agent") : kind || "action",
    label: label || titleCase(kind || "Action"),
    objective: objectiveOverride || (primitive && primitive.description) || "Configure this workflow step.",
    x: Math.max(24, Number(point.x || 420)),
    y: Math.max(24, Number(point.y || 240)),
    provider: "",
    model: "",
    promptProfile: "",
    approvalPolicyClass: "",
    config
  };
  if (nodeType === "agent") {
    node.objective = objectiveOverride || (primitive && primitive.description) || "Run a model-backed agent step.";
    node.provider = "codex";
    node.model = "";
    node.memory = "None";
    node.tools = ["model:generate"];
    node.outputFormatter = "Structured JSON";
  } else if (nodeType === "note") {
    node.objective = objectiveOverride || (primitive && primitive.description) || "Document this workflow section.";
    node.config = Object.assign({
      body: "Explain what this workflow section does.",
      tone: "info"
    }, config || {});
  }
  return node;
}

function workflowNodeTypeForActionKind(kind, primitive) {
  if (primitive && primitive.kind === "documentation") {
    return "note";
  }
  if (primitive && primitive.kind === "coordinator") {
    return "action";
  }
  if (primitive && primitive.kind === "workflow") {
    return "workflow";
  }
  if (primitive && primitive.kind === "agent") {
    return "agent";
  }
  if (primitive && primitive.kind === "trigger") {
    return "trigger";
  }
  return kind === "agent" || kind.indexOf("agent.") === 0 ? "agent" : (kind.indexOf("trigger.") === 0 || kind.indexOf("trigger:") === 0 ? "trigger" : "action");
}

function workflowPrimitiveById(id) {
  return workflowPrimitiveCatalog().find(function(primitive) {
    return primitive.id === id;
  }) || null;
}

function workflowDefaultPrimitiveConfig(primitive) {
  if (primitive && primitive.id === "trigger.schedule") {
    return {
      intervalMs: 3600000,
      timezone: workflowBrowserTimezone(),
      startTime: workflowDefaultScheduleStartTime(),
      duplicateRunWindow: "30m"
    };
  }
  if (primitive && primitive.id === "workflow.note") {
    return {
      body: "",
      tone: "info"
    };
  }
  if (primitive && primitive.id === "flow.branch") {
    return {
      inputPath: "previous",
      conditionPath: "status",
      operator: "equals",
      value: "ready",
      branchId: "match",
      defaultBranch: "default"
    };
  }
  if (primitive && primitive.id === "flow.filter") {
    return {
      inputPath: "previous",
      conditionPath: "status",
      operator: "equals",
      value: "ready",
      passedRoute: "success"
    };
  }
  if (primitive && primitive.id === "flow.merge") {
    return {
      strategy: "object",
      conflictBehavior: "last-write-wins"
    };
  }
  if (primitive && primitive.id === "flow.loop") {
    return {
      itemsPath: "previous.items",
      maxIterations: 10
    };
  }
  if (primitive && primitive.id === "flow.delay") {
    return {
      durationMs: 30000,
      maxDurationMs: 30000,
      timezone: workflowBrowserTimezone()
    };
  }
  if (primitive && primitive.id === "flow.retry") {
    return {
      attempt: 1,
      maxAttempts: 3,
      backoffMs: 5000,
      errorPath: "previous.error"
    };
  }
  if (primitive && primitive.id === "flow.manual-approval") {
    return {
      title: "Manual approval needed",
      summary: "",
      approvalType: "button",
      timeoutMs: ""
    };
  }
  if (primitive && primitive.id === "workflow.run-saved") {
    return {
      workflowId: "",
      workflowIdPath: "",
      inputPath: "previous",
      parameters: "",
      failureBehavior: "fail"
    };
  }
  const config = {};
  const settings = primitive && Array.isArray(primitive.settings) ? primitive.settings : [];
  settings.forEach(function(setting) {
    if (setting.defaultValue !== undefined) {
      config[setting.name] = setting.defaultValue;
    }
  });
  return config;
}

function normalizeWorkflowNodeSpacing(nodes, startIndex) {
  for (let index = startIndex + 1; index < nodes.length; index += 1) {
    const previous = nodes[index - 1];
    const current = nodes[index];
    if (Math.abs(Number(current.y || 0) - Number(previous.y || 0)) < 145 && Math.abs(Number(current.x || 0) - Number(previous.x || 0)) < 90) {
      current.y = Number(previous.y || 0) + 170;
    }
  }
}

function removeWorkflowNode(nodeId) {
  if (!nodeId || !shellState.settings.draft || !Array.isArray(shellState.settings.draft.nodes)) {
    return;
  }
  syncWorkflowBuilderDraftFromDom();
  const nextNodes = shellState.settings.draft.nodes.filter(function(node) {
    return node.id !== nodeId;
  });
  const existingConnectors = Array.isArray(shellState.settings.draft.connectors) ? shellState.settings.draft.connectors : [];
  shellState.settings.draft.nodes = nextNodes;
  shellState.settings.draft.connectors = existingConnectors.filter(function(connector) {
    return connector.from !== nodeId && connector.to !== nodeId;
  });
  setWorkflowSelectedNodeIds(nextNodes[0] ? [nextNodes[0].id] : []);
  shellState.settings.workflowBuilder.selectedConnectorIndex = "";
  shellState.settings.workflowBuilder.actionPickerOpen = false;
  shellState.settings.workflowBuilder.replaceNodeId = "";
  shellState.settings.workflowBuilder.settingsPanelOpen = false;
  shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  renderSettingsDetail();
  renderSettingsSaveState();
}

function removeWorkflowConnector(index) {
  if (!shellState.settings.draft || !Array.isArray(shellState.settings.draft.connectors)) {
    return;
  }
  const connectorIndex = Number(index);
  if (!Number.isInteger(connectorIndex) || connectorIndex < 0 || connectorIndex >= shellState.settings.draft.connectors.length) {
    return;
  }
  shellState.settings.draft.connectors = shellState.settings.draft.connectors.filter(function(_connector, currentIndex) {
    return currentIndex !== connectorIndex;
  });
  shellState.settings.workflowBuilder.selectedConnectorIndex = "";
  renderSettingsDetail();
  renderSettingsSaveState();
}

function removeWorkflowConnectorsForPort(nodeId, kind, side) {
  if (!nodeId || !shellState.settings.draft || !Array.isArray(shellState.settings.draft.connectors)) {
    return;
  }
  syncWorkflowBuilderDraftFromDom();
  const nodes = Array.isArray(shellState.settings.draft.nodes) ? shellState.settings.draft.nodes : [];
  const byId = {};
  nodes.forEach(function(node) {
    byId[node.id] = node;
  });
  const portSide = side || (kind === "input" ? "left" : "right");
  const nextConnectors = shellState.settings.draft.connectors.filter(function(connector) {
    const from = byId[connector.from];
    const to = byId[connector.to];
    if (!from || !to) {
      return true;
    }
    const ports = workflowNearestConnectorPorts(from, to);
    if (kind === "input") {
      return !(connector.to === nodeId && ports.end && ports.end.side === portSide);
    }
    if (kind === "output") {
      return !(connector.from === nodeId && ports.start && ports.start.side === portSide);
    }
    return !((connector.from === nodeId && ports.start && ports.start.side === portSide) || (connector.to === nodeId && ports.end && ports.end.side === portSide));
  });
  if (nextConnectors.length === shellState.settings.draft.connectors.length) {
    return;
  }
  shellState.settings.draft.connectors = nextConnectors;
  shellState.settings.workflowBuilder.pendingConnectorFromNodeId = "";
  shellState.settings.workflowBuilder.pendingConnectorFromPortSide = "";
  shellState.settings.workflowBuilder.selectedConnectorIndex = "";
  setWorkflowSelectedNodeIds([]);
  renderSettingsDetail();
  renderSettingsSaveState();
}

function rewireWorkflowConnector(index, end, nodeId) {
  if (!shellState.settings.draft || !Array.isArray(shellState.settings.draft.connectors) || !nodeId) {
    return;
  }
  const connectorIndex = Number(index);
  if (!Number.isInteger(connectorIndex) || connectorIndex < 0 || connectorIndex >= shellState.settings.draft.connectors.length) {
    return;
  }
  const connectors = shellState.settings.draft.connectors.slice();
  const connector = Object.assign({}, connectors[connectorIndex]);
  if (end === "from") {
    if (connector.to === nodeId) {
      return;
    }
    connector.from = nodeId;
  } else {
    if (connector.from === nodeId) {
      return;
    }
    connector.to = nodeId;
  }
  const duplicate = connectors.some(function(candidate, currentIndex) {
    return currentIndex !== connectorIndex && candidate.from === connector.from && candidate.to === connector.to;
  });
  if (duplicate) {
    return;
  }
  connectors[connectorIndex] = connector;
  shellState.settings.draft.connectors = connectors;
  shellState.settings.workflowBuilder.selectedConnectorIndex = String(connectorIndex);
  setWorkflowSelectedNodeIds([]);
  renderSettingsDetail();
  renderSettingsSaveState();
}

function removeSelectedWorkflowItems() {
  if (!shellState.settings.draft) {
    return;
  }
  if (shellState.settings.workflowBuilder.selectedConnectorIndex !== "") {
    removeWorkflowConnector(Number(shellState.settings.workflowBuilder.selectedConnectorIndex));
    return;
  }
  const selectedIds = workflowSelectedNodeIds();
  if (!selectedIds.length || !Array.isArray(shellState.settings.draft.nodes)) {
    return;
  }
  syncWorkflowBuilderDraftFromDom();
  const selectedLookup = {};
  selectedIds.forEach(function(nodeId) {
    selectedLookup[nodeId] = true;
  });
  shellState.settings.draft.nodes = shellState.settings.draft.nodes.filter(function(node) {
    return !selectedLookup[node.id];
  });
  const connectors = Array.isArray(shellState.settings.draft.connectors) ? shellState.settings.draft.connectors : [];
  shellState.settings.draft.connectors = connectors.filter(function(connector) {
    return !selectedLookup[connector.from] && !selectedLookup[connector.to];
  });
  setWorkflowSelectedNodeIds([]);
  shellState.settings.workflowBuilder.selectedConnectorIndex = "";
  shellState.settings.workflowBuilder.settingsPanelOpen = false;
  shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  renderSettingsDetail();
  renderSettingsSaveState();
}

function addWorkflowLooseNode(actionKind, label, point) {
  const builder = shellState.settings.workflowBuilder;
  builder.actionPickerLooseNode = true;
  builder.actionPickerCanvasPoint = point ? { x: Number(point.x || 0), y: Number(point.y || 0) } : null;
  builder.insertAfterNodeId = "";
  builder.insertBeforeNodeId = "";
  addWorkflowActionNode(actionKind, label, builder.actionPickerCanvasPoint);
}

function workflowConnectorsWithInsertedNode(connectors, afterId, newNodeId, nextId) {
  const existing = Array.isArray(connectors) ? connectors.slice() : [];
  if (!afterId) {
    return existing;
  }
  const connectorIndex = nextId ? existing.findIndex(function(connector) {
    return connector.from === afterId && connector.to === nextId;
  }) : -1;
  if (connectorIndex >= 0) {
    existing.splice(connectorIndex, 1, { from: afterId, to: newNodeId, label: "done" }, { from: newNodeId, to: nextId, label: "done" });
    return existing;
  }
  existing.push({ from: afterId, to: newNodeId, label: "done" });
  return existing;
}

function updateWorkflowBuilderDraft() {
  if (!shellState.settings.draft) {
    return;
  }
  const nameInput = document.querySelector("[data-workflow-builder-name]");
  if (nameInput) {
    shellState.settings.draft.name = nameInput.value;
  }
  const copilotPrompt = document.querySelector("[data-workflow-copilot-prompt]");
  if (copilotPrompt) {
    shellState.settings.draft.copilotPrompt = copilotPrompt.value;
  }
  shellState.settings.draft.assistantMessages = shellState.settings.workflowBuilder.assistMessages || [];
  const providerSelect = document.querySelector("[data-workflow-provider-select]");
  if (providerSelect) {
    shellState.settings.draft.workflowProvider = providerSelect.value || "codex";
  }
  const modelSelect = document.querySelector("[data-workflow-model-select]");
  if (modelSelect) {
    shellState.settings.draft.workflowModel = modelSelect.value || "";
  }
}

function startWorkflowNameRename() {
  shellState.settings.workflowBuilder.renamingWorkflowName = true;
  renderSettingsDetail();
  window.setTimeout(function() {
    const input = document.querySelector("[data-workflow-name-input]");
    if (input) {
      input.focus();
      input.select();
    }
  }, 0);
}

function finishWorkflowNameRename() {
  if (!shellState.settings.workflowBuilder.renamingWorkflowName) {
    return;
  }
  updateWorkflowBuilderDraft();
  updateWorkflowNodeSettingsDraftFromSheet();
  shellState.settings.workflowBuilder.renamingWorkflowName = false;
  renderSettingsDetail();
  renderSettingsSaveState();
}

async function refreshWorkflowComposerModels(provider) {
  if (!provider) {
    return;
  }
  const select = document.querySelector("[data-workflow-model-select]");
  if (select) {
    select.innerHTML = "<option value=''>Loading</option>";
  }
  const models = await loadProviderModels(provider);
  if (!shellState.settings.draft) {
    return;
  }
  shellState.settings.draft.workflowProvider = provider;
  shellState.settings.draft.workflowModel = "";
  const currentSelect = document.querySelector("[data-workflow-model-select]");
  if (currentSelect) {
    currentSelect.innerHTML = workflowModelOptionsHtml(provider, "");
  }
}

function toggleWorkflowDictation() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const prompt = document.querySelector("[data-workflow-copilot-prompt]");
  const button = document.querySelector("[data-workflow-dictation]");
  if (!SpeechRecognition || !prompt) {
    renderSystemMessage("Workflow dictation is not available in this browser.");
    return;
  }
  if (shellState.settings.workflowBuilder.recognition) {
    shellState.settings.workflowBuilder.recognition.stop();
    shellState.settings.workflowBuilder.recognition = null;
    if (button) {
      button.classList.remove("active");
      button.setAttribute("aria-label", "Start workflow dictation");
    }
    return;
  }
  const recognition = new SpeechRecognition();
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.lang = navigator.language || "en-US";
  const baseText = prompt.value || "";
  recognition.onresult = function(event) {
    const transcript = Array.from(event.results).map(function(result) {
      return result[0] && result[0].transcript ? result[0].transcript : "";
    }).join(" ").trim();
    prompt.value = [baseText, transcript].filter(Boolean).join(" ").trim();
    updateWorkflowBuilderDraft();
    renderSettingsSaveState();
  };
  recognition.onend = function() {
    shellState.settings.workflowBuilder.recognition = null;
    if (button) {
      button.classList.remove("active");
      button.setAttribute("aria-label", "Start workflow dictation");
    }
  };
  shellState.settings.workflowBuilder.recognition = recognition;
  if (button) {
    button.classList.add("active");
    button.setAttribute("aria-label", "Stop workflow dictation");
  }
  recognition.start();
}

function syncWorkflowBuilderDraftFromDom() {
  updateWorkflowBuilderDraft();
  updateWorkflowNodeSettingsDraftFromSheet();
}

function updateWorkflowNodeSettingsDraft(input, nodeIdOverride) {
  const nodeId = nodeIdOverride || shellState.settings.workflowBuilder.selectedNodeId;
  if (!nodeId || !shellState.settings.draft || !Array.isArray(shellState.settings.draft.nodes)) {
    return;
  }
  const field = input.dataset.workflowNodeField || "";
  const configField = input.dataset.workflowNodeConfigField || "";
  const configListField = input.dataset.workflowNodeConfigListField || "";
  const node = shellState.settings.draft.nodes.find(function(item) {
    return item.id === nodeId;
  });
  if (!node || (!field && !configField && !configListField)) {
    return;
  }
  if (configListField) {
    node.config = node.config || {};
    const sheet = input.closest(".workflow-node-settings-sheet") || document;
    const selectedValues = Array.from(sheet.querySelectorAll("[data-workflow-node-config-list-field='" + cssEscapeAttr(configListField) + "']")).filter(function(item) {
      return item.checked;
    }).map(function(item) {
      return item.value;
    });
    node.config[configListField] = configListField === "daysOfWeek" && workflowScheduleDayValuesAreAll(selectedValues) ? [] : selectedValues;
    return;
  }
  if (configField) {
    node.config = node.config || {};
    const configType = input.dataset.workflowNodeConfigType || "";
    if (input.type === "checkbox") {
      node.config[configField] = Boolean(input.checked);
    } else if (input.type === "number" || configType === "number") {
      node.config[configField] = input.value === "" ? "" : Number(input.value);
    } else if (input.dataset.workflowVariableValueMap) {
      node.config[configField] = workflowMappedVariableInputValue(input);
    } else {
      node.config[configField] = input.value;
    }
    if (node.role === "trigger.schedule" && configField === "intervalMs") {
      delete node.config.interval;
    }
    if (node.type === "agent" && configField === "agentRole") {
      applyWorkflowRoleSelection(node, node.config.agentRole || input.value);
    }
    return;
  }
  const previousRole = field === "role" ? node.role : "";
  node[field] = input.multiple
    ? Array.from(input.selectedOptions).map(function(option) { return option.value; })
    : input.value;
  if (field === "role" && previousRole !== input.value) {
    applyWorkflowRoleSelection(node, input.value);
  }
  if (field === "provider") {
    node.model = "";
  }
}

function workflowMappedVariableInputValue(input) {
  const value = String(input.value || "").trim();
  if (!value) {
    return "";
  }
  const listId = input.getAttribute ? input.getAttribute("list") : "";
  const list = listId ? document.getElementById(listId) : null;
  if (!list) {
    return value;
  }
  const option = Array.from(list.querySelectorAll("option")).find(function(item) {
    return String(item.value || "").trim() === value;
  });
  return option && option.dataset.workflowVariablePath ? option.dataset.workflowVariablePath : value;
}

function updateWorkflowConnectorSettingsDraft(input) {
  if (!shellState.settings.draft || !Array.isArray(shellState.settings.draft.connectors)) {
    return;
  }
  const field = input.dataset.workflowConnectorConfigField || "";
  const index = Number(input.closest("[data-workflow-connector-settings-for]")?.dataset.workflowConnectorSettingsFor ?? shellState.settings.workflowBuilder.selectedConnectorIndex);
  if (!field || !Number.isInteger(index) || index < 0 || index >= shellState.settings.draft.connectors.length) {
    return;
  }
  const connectors = shellState.settings.draft.connectors.slice();
  const connector = Object.assign({}, connectors[index]);
  const mappingField = input.dataset.workflowConnectorMappingField || "";
  if (mappingField) {
    const sheet = input.closest("[data-workflow-connector-settings-for]") || document;
    connector.payloadMapping = workflowConnectorPayloadMappingsFromSheet(sheet);
  } else if (field === "route") {
    connector.route = workflowConnectorRouteValues().indexOf(input.value) >= 0 ? input.value : "success";
  } else if (input.dataset.workflowConnectorConfigType === "number" || input.type === "number") {
    connector[field] = input.value === "" ? "" : Number(input.value);
  } else {
    connector[field] = input.value;
  }
  connectors[index] = connector;
  shellState.settings.draft.connectors = connectors;
  requestWorkflowCanvasDynamicLayerRefresh();
}

function workflowConnectorPayloadMappingsFromSheet(sheet) {
  const rows = {};
  sheet.querySelectorAll("[data-workflow-connector-mapping-index][data-workflow-connector-mapping-field]").forEach(function(input) {
    const index = String(input.dataset.workflowConnectorMappingIndex || "");
    const field = input.dataset.workflowConnectorMappingField || "";
    if (!field) {
      return;
    }
    rows[index] = rows[index] || { target: "", source: "" };
    rows[index][field] = String(input.value || "").trim();
  });
  return Object.keys(rows).sort(function(a, b) { return Number(a) - Number(b); }).map(function(key) {
    return rows[key];
  }).filter(function(row) {
    return row.target || row.source;
  });
}

function workflowScheduleDayValuesAreAll(values) {
  const selected = (values || []).map(String).sort();
  return selected.join(",") === ["0", "1", "2", "3", "4", "5", "6"].join(",");
}

function syncWorkflowScheduleDaysChecklist(input) {
  const control = input && input.closest ? input.closest(".workflow-schedule-days-control") : null;
  const checklist = control ? control.querySelector(".workflow-schedule-days-checklist") : input && input.closest ? input.closest(".workflow-schedule-days-checklist") : null;
  const hidden = control ? control.querySelector("[data-workflow-node-config-field='daysOfWeek']") : null;
  if (!checklist || !hidden) {
    return;
  }
  const selectedValues = Array.from(checklist.querySelectorAll("[data-workflow-schedule-day]")).filter(function(item) {
    return item.checked;
  }).map(function(item) {
    return item.value;
  });
  hidden.value = workflowScheduleDayValuesAreAll(selectedValues) ? "" : selectedValues.join(",");
  updateWorkflowNodeSettingsDraft(hidden);
  updateChecklistSummary(checklist);
  renderSettingsSaveState();
}

function updateWorkflowNodeSettingsDraftFromSheet() {
  const sheet = document.querySelector(".workflow-node-settings-sheet");
  if (!sheet) {
    return;
  }
  const sheetNodeId = sheet.dataset.workflowNodeSettingsFor || "";
  sheet.querySelectorAll("[data-workflow-node-field], [data-workflow-node-config-field], [data-workflow-node-config-list-field]").forEach(function(input) {
    updateWorkflowNodeSettingsDraft(input, sheetNodeId);
  });
}

function applyWorkflowRoleSelection(node, role) {
  if (node.type === "agent" && !workflowNodeIsCoordinatorHandoff(node)) {
    const selected = String(role || "workflow-agent");
    const profile = selected.indexOf("profile:") === 0 && typeof workflowAgentProfileById === "function"
      ? workflowAgentProfileById(selected.slice("profile:".length))
      : null;
    const agentRole = profile && profile.role
      ? String(profile.role)
      : selected.replace(/^role:/, "") || "workflow-agent";
    const resolvedProfile = profile || (typeof workflowAgentProfileForRole === "function" ? workflowAgentProfileForRole(agentRole) : null);
    node.type = "agent";
    node.role = agentRole.indexOf("agent.") === 0 ? agentRole : "agent.delegate";
    node.config = node.config || {};
    node.config.agentRole = agentRole;
    if (resolvedProfile) {
      if (resolvedProfile.id) {
        node.config.agentProfileId = resolvedProfile.id;
      } else {
        delete node.config.agentProfileId;
      }
      node.label = resolvedProfile.label || titleCase(resolvedProfile.role || "Agent");
      node.objective = node.objective && node.objective !== "Run a model-backed agent step."
        ? node.objective
        : resolvedProfile.description || "Run a model-backed " + titleCase(resolvedProfile.role || "agent") + " step.";
      node.provider = resolvedProfile.provider || node.provider || "codex";
      node.model = resolvedProfile.model || node.model || "";
      node.promptProfile = resolvedProfile.promptProfile || node.promptProfile || "";
      node.approvalPolicyClass = resolvedProfile.approvalPolicyClass || node.approvalPolicyClass || "";
      node.tools = Array.isArray(resolvedProfile.toolAllowlist) && resolvedProfile.toolAllowlist.length > 0 ? resolvedProfile.toolAllowlist : node.tools;
    } else {
      delete node.config.agentProfileId;
      node.label = node.label || titleCase(agentRole || "Agent");
    }
    node.memory = typeof workflowNormalizedAgentMemory === "function" ? workflowNormalizedAgentMemory(node.memory) : (node.memory || "None");
    node.outputFormatter = node.outputFormatter || "Structured JSON";
    return;
  }
  const template = selectedWorkflowTemplate(shellState.settings.draft ? shellState.settings.draft.selectedTemplateId : "");
  const action = workflowCuratedStepActions(workflowActionCatalog(template)).concat(workflowActionCatalog(template)).find(function(item) {
    return item.id === role;
  });
  if (!action) {
    return;
  }
  const previousConfig = Object.assign({}, node.config || {});
  const next = workflowActionNode(action.id, action.label, { x: node.x, y: node.y });
  node.type = next.type;
  node.role = next.role;
  node.label = next.label;
  node.objective = next.objective;
  node.config = workflowMergedConfigForRoleChange(previousConfig, next.config || {}, next.role);
  if (next.type === "agent") {
    node.provider = node.provider || next.provider;
    node.model = node.model || next.model;
    node.memory = workflowNormalizedAgentMemory(node.memory || next.memory);
    node.tools = node.tools || next.tools;
    node.outputFormatter = node.outputFormatter || next.outputFormatter;
  } else {
    node.provider = "";
    node.model = "";
    node.promptProfile = "";
    node.approvalPolicyClass = "";
    node.memory = "";
    node.tools = "";
    node.outputFormatter = "";
  }
}

function workflowMergedConfigForRoleChange(previousConfig, nextConfig, nextRole) {
  const merged = Object.assign({}, nextConfig || {});
  const role = String(nextRole || "");
  if (role.indexOf("gmail.") === 0) {
    ["accountId", "apiBaseUrl", "stateNamespace"].forEach(function(field) {
      if (previousConfig[field] !== undefined) {
        merged[field] = previousConfig[field];
      }
    });
    return merged;
  }
  const connectorId = typeof workflowOAuthApiConnectorIdForRole === "function" ? workflowOAuthApiConnectorIdForRole(role) : "";
  if (connectorId) {
    ["accountId", "apiBaseUrl", "path", "query", "headers", "timeoutMs"].forEach(function(field) {
      if (previousConfig[field] !== undefined) {
        merged[field] = previousConfig[field];
      }
    });
    if (Array.isArray(previousConfig.requiredScopes) && previousConfig.requiredScopes.length > 0) {
      merged.requiredScopes = previousConfig.requiredScopes;
    }
  }
  return merged;
}

async function refreshWorkflowNodeModels(provider) {
  const nodeId = shellState.settings.workflowBuilder.selectedNodeId;
  await loadProviderModels(provider);
  const node = workflowNodeById(nodeId);
  if (node) {
    node.provider = provider;
    node.model = "";
  }
  renderSettingsDetail();
  renderSettingsSaveState();
}

function handleWorkflowBuilderDragStart(event) {
  const toolCard = event.target.closest("[data-workflow-palette-tool]");
  if (!toolCard) {
    return;
  }
  shellState.settings.workflowBuilder.draggingPaletteId = toolCard.dataset.workflowPaletteTool || "";
  if (event.dataTransfer) {
    event.dataTransfer.setData("text/plain", shellState.settings.workflowBuilder.draggingPaletteId);
    event.dataTransfer.effectAllowed = "copy";
  }
}

function handleWorkflowBuilderDragOver(event) {
  if (event.target.closest("[data-workflow-canvas]")) {
    event.preventDefault();
  }
}

function handleWorkflowBuilderDrop(event) {
  const canvas = event.target.closest("[data-workflow-canvas]");
  if (!canvas) {
    return;
  }
  event.preventDefault();
  const toolId = event.dataTransfer ? event.dataTransfer.getData("text/plain") : shellState.settings.workflowBuilder.draggingPaletteId;
  if (!toolId) {
    return;
  }
  addWorkflowToolNode(toolId, workflowCanvasPointerPoint(event, canvas));
  shellState.settings.workflowBuilder.draggingPaletteId = "";
}

function handleWorkflowNodePointerDown(event) {
  if (shellState.settings.activeCardId !== "workflows" || event.button !== 0) {
    return;
  }
  if (shellState.settings.workflowBuilder.workflowContextMenu && !event.target.closest("[data-workflow-context-menu]")) {
    event.preventDefault();
    closeWorkflowContextMenu();
    return;
  }
  const canvas = event.target.closest("[data-workflow-canvas]");
  if (canvas && shellState.settings.workflowBuilder.spacePanActive && !event.target.closest("input, textarea, select, [contenteditable='true'], [data-workflow-context-menu], [data-workflow-action-picker-panel]")) {
    startWorkflowCanvasPan(event, canvas);
    return;
  }
  if (event.target.closest("[data-workflow-action-picker-drag]")) {
    startWorkflowActionPickerDrag(event);
    return;
  }
  const connectorEndButton = event.target.closest("[data-workflow-connector-end-index]");
  if (connectorEndButton) {
    startWorkflowConnectorRewireDrag(event, connectorEndButton);
    return;
  }
  const nodeResizeHandle = event.target.closest("[data-workflow-node-resize]");
  if (nodeResizeHandle) {
    startWorkflowNodeResize(event, nodeResizeHandle);
    return;
  }
  const workflowPortButton = event.target.closest("[data-workflow-node-port]");
  if (workflowPortButton && workflowPortButton.dataset.workflowNodePortKind === "output") {
    startWorkflowConnectorDrag(event, workflowPortButton);
    return;
  }
  if (event.target.closest("button, input, textarea, select")) {
    return;
  }
  if (event.target.closest("[data-workflow-helper-intro-drag]")) {
    startWorkflowCanvasHelperIntroDrag(event);
    return;
  }
  if (!canvas) {
    return;
  }
  const nodeElement = event.target.closest("[data-workflow-node-id]");
  if (!nodeElement) {
    if (event.target.closest("[data-workflow-connector-index], [data-workflow-action-picker-panel], .workflow-agent-attachment, [data-workflow-helper-intro]")) {
      return;
    }
    startWorkflowCanvasSelection(event, canvas);
    return;
  }
  const nodeId = nodeElement.dataset.workflowNodeId || "";
  const selectedIds = workflowSelectedNodeIds();
  const nodeIds = selectedIds.length > 1 && selectedIds.indexOf(nodeId) >= 0 ? selectedIds : [nodeId];
  if (nodeIds.length === 1) {
    setWorkflowSelectedNodeIds([nodeId]);
  } else {
    shellState.settings.workflowBuilder.selectedConnectorIndex = "";
    shellState.settings.workflowBuilder.settingsPanelOpen = false;
    shellState.settings.workflowBuilder.settingsPanelAttachment = "";
    if (shellState.settings.workflowBuilder.activeToolbarPanel === "settings") {
      shellState.settings.workflowBuilder.activeToolbarPanel = "";
    }
  }
  const point = workflowCanvasPointerPoint(event, canvas);
  const nodes = Array.isArray(shellState.settings.draft && shellState.settings.draft.nodes) ? shellState.settings.draft.nodes : [];
  const nodePositions = nodeIds.map(function(selectedId) {
    const node = nodes.find(function(item) { return item.id === selectedId; });
    return node ? { id: selectedId, x: Number(node.x || 0), y: Number(node.y || 0) } : null;
  }).filter(Boolean);
  shellState.settings.workflowBuilder.nodeDrag = {
    nodeId,
    nodeIds,
    pointerId: event.pointerId,
    startX: point.x,
    startY: point.y,
    nodePositions,
    moved: false
  };
  syncWorkflowCanvasNodeSelectionClasses();
  if (nodeElement.setPointerCapture) {
    nodeElement.setPointerCapture(event.pointerId);
  }
}

function handleWorkflowNodePointerMove(event) {
  updateWorkflowAddStepHoverState(event);
  const canvasPan = shellState.settings.workflowBuilder.canvasPan;
  if (canvasPan && canvasPan.pointerId === event.pointerId) {
    updateWorkflowCanvasPan(event);
    return;
  }
  const connectorRewireDrag = shellState.settings.workflowBuilder.connectorRewireDrag;
  if (connectorRewireDrag && connectorRewireDrag.pointerId === event.pointerId) {
    updateWorkflowConnectorRewireDrag(event);
    return;
  }
  const connectorDrag = shellState.settings.workflowBuilder.connectorDrag;
  if (connectorDrag && connectorDrag.pointerId === event.pointerId) {
    updateWorkflowConnectorDrag(event);
    return;
  }
  const helperDrag = shellState.settings.workflowBuilder.helperIntroDrag;
  if (helperDrag && helperDrag.pointerId === event.pointerId) {
    updateWorkflowCanvasHelperIntroDrag(event);
    return;
  }
  const selection = shellState.settings.workflowBuilder.selectionBox;
  if (selection && selection.pointerId === event.pointerId) {
    updateWorkflowCanvasSelection(event);
    return;
  }
  const resize = shellState.settings.workflowBuilder.nodeResize;
  if (resize && resize.pointerId === event.pointerId) {
    updateWorkflowNodeResize(event);
    return;
  }
  const drag = shellState.settings.workflowBuilder.nodeDrag;
  if (!drag || drag.pointerId !== event.pointerId || !shellState.settings.draft || !Array.isArray(shellState.settings.draft.nodes)) {
    return;
  }
  const canvas = document.querySelector("[data-workflow-canvas]");
  const nodeElement = document.querySelector("[data-workflow-node-id='" + cssEscapeAttr(drag.nodeId) + "']");
  if (!canvas || !nodeElement) {
    return;
  }
  event.preventDefault();
  const point = workflowCanvasPointerPoint(event, canvas);
  const positions = Array.isArray(drag.nodePositions) ? drag.nodePositions : [];
  const minStartX = positions.reduce(function(min, item) { return Math.min(min, Number(item.x || 0)); }, Number.POSITIVE_INFINITY);
  const minStartY = positions.reduce(function(min, item) { return Math.min(min, Number(item.y || 0)); }, Number.POSITIVE_INFINITY);
  let dx = point.x - Number(drag.startX || 0);
  let dy = point.y - Number(drag.startY || 0);
  if (Number.isFinite(minStartX)) {
    dx = Math.max(20 - minStartX, dx);
  }
  if (Number.isFinite(minStartY)) {
    dy = Math.max(20 - minStartY, dy);
  }
  positions.forEach(function(position) {
    const x = Math.round(Number(position.x || 0) + dx);
    const y = Math.round(Number(position.y || 0) + dy);
    const node = shellState.settings.draft.nodes.find(function(item) {
      return item.id === position.id;
    });
    if (node) {
      node.x = x;
      node.y = y;
    }
    const element = document.querySelector("[data-workflow-node-id='" + cssEscapeAttr(position.id) + "']");
    if (element) {
      element.style.left = x + "px";
      element.style.top = y + "px";
      element.classList.add("dragging");
    }
  });
  requestWorkflowCanvasDynamicLayerRefresh();
  drag.moved = true;
}

function startWorkflowNodeResize(event, handle) {
  const canvas = handle.closest("[data-workflow-canvas]");
  const nodeId = handle.dataset.workflowNodeResize || "";
  const node = workflowNodeById(nodeId);
  if (!canvas || !node || !workflowNodeIsDocumentation(node)) {
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  setWorkflowSelectedNodeIds([nodeId]);
  shellState.settings.workflowBuilder.selectedConnectorIndex = "";
  shellState.settings.workflowBuilder.nodeResize = {
    nodeId,
    pointerId: event.pointerId,
    startX: workflowCanvasPointerPoint(event, canvas).x,
    startY: workflowCanvasPointerPoint(event, canvas).y,
    startWidth: workflowNodeVisualWidth(node),
    startHeight: workflowNodeVisualHeight(node),
    moved: false
  };
  syncWorkflowCanvasNodeSelectionClasses();
  if (handle.setPointerCapture) {
    handle.setPointerCapture(event.pointerId);
  }
}

function updateWorkflowNodeResize(event) {
  const resize = shellState.settings.workflowBuilder.nodeResize;
  const canvas = document.querySelector("[data-workflow-canvas]");
  const node = workflowNodeById(resize && resize.nodeId);
  const element = document.querySelector("[data-workflow-node-id='" + cssEscapeAttr(resize && resize.nodeId || "") + "']");
  if (!resize || !canvas || !node || !element) {
    return;
  }
  event.preventDefault();
  const point = workflowCanvasPointerPoint(event, canvas);
  const width = Math.max(180, Math.min(520, Math.round(Number(resize.startWidth || 220) + point.x - Number(resize.startX || 0))));
  const height = Math.max(92, Math.min(420, Math.round(Number(resize.startHeight || 118) + point.y - Number(resize.startY || 0))));
  node.width = width;
  node.height = height;
  element.style.width = width + "px";
  element.style.height = height + "px";
  resize.moved = true;
  requestWorkflowCanvasDynamicLayerRefresh();
}

function updateWorkflowAddStepHoverState(event) {
  if (!shellState.settings || shellState.settings.activeCardId !== "workflows") {
    return;
  }
  const builder = shellState.settings.workflowBuilder;
  const target = event.target && event.target.closest ? event.target : null;
  const connectorLine = target ? target.closest("[data-workflow-connector-index]") : null;
  const addStepButton = target ? target.closest("[data-workflow-add-step-connector-index]") : null;
  const index = connectorLine
    ? connectorLine.dataset.workflowConnectorIndex || ""
    : addStepButton
      ? addStepButton.dataset.workflowAddStepConnectorIndex || ""
      : "";
  const canvas = target ? target.closest("[data-workflow-canvas]") : document.querySelector("[data-workflow-canvas]");
  if (!canvas) {
    return;
  }
  if (index) {
    if (builder.addStepHoverClearTimer) {
      window.clearTimeout(builder.addStepHoverClearTimer);
      builder.addStepHoverClearTimer = null;
    }
    builder.hoveredAddStepConnectorIndex = index;
  } else if (builder.hoveredAddStepConnectorIndex && !builder.addStepHoverClearTimer) {
    builder.addStepHoverClearTimer = window.setTimeout(function() {
      builder.hoveredAddStepConnectorIndex = "";
      builder.addStepHoverClearTimer = null;
      const currentCanvas = document.querySelector("[data-workflow-canvas]");
      if (currentCanvas) {
        currentCanvas.querySelectorAll("[data-workflow-add-step-connector-index]").forEach(function(button) {
          button.classList.remove("revealed");
        });
      }
    }, 360);
  }
  const activeIndex = index || builder.hoveredAddStepConnectorIndex || "";
  canvas.querySelectorAll("[data-workflow-add-step-connector-index]").forEach(function(button) {
    button.classList.toggle("revealed", Boolean(activeIndex) && button.dataset.workflowAddStepConnectorIndex === activeIndex);
  });
}

function workflowCanvasPointerPoint(event, canvas) {
  const stage = canvas ? canvas.querySelector("[data-workflow-canvas-stage]") : null;
  const rect = (stage || canvas).getBoundingClientRect();
  const zoom = workflowCanvasZoom();
  return {
    x: (event.clientX - rect.left) / zoom,
    y: (event.clientY - rect.top) / zoom
  };
}

function workflowCanvasVisualPoint(point) {
  const zoom = workflowCanvasZoom();
  return {
    x: Number(point && point.x || 0) * zoom,
    y: Number(point && point.y || 0) * zoom
  };
}

function handleWorkflowCanvasZoomAction(action) {
  const canvas = document.querySelector("[data-workflow-canvas]");
  if (!canvas) {
    return;
  }
  if (action === "fit") {
    fitWorkflowCanvasToScreen();
    return;
  }
  const factor = action === "out" ? 1 / 1.16 : 1.16;
  setWorkflowCanvasZoom(workflowCanvasZoom() * factor, {
    x: canvas.getBoundingClientRect().left + canvas.clientWidth / 2,
    y: canvas.getBoundingClientRect().top + canvas.clientHeight / 2
  });
}

function handleWorkflowCanvasWheel(event) {
  if (shellState.settings.activeCardId !== "workflows") {
    return;
  }
  const canvas = event.target.closest && event.target.closest("[data-workflow-canvas]");
  if (!canvas || event.target.closest("[data-workflow-context-menu], [data-workflow-action-picker-panel], input, textarea, select")) {
    return;
  }
  event.preventDefault();
  closeWorkflowContextMenuWithoutRender();
  const delta = Number(event.deltaY || 0);
  if (!delta) {
    return;
  }
  const factor = delta < 0 ? 1.08 : 1 / 1.08;
  setWorkflowCanvasZoom(workflowCanvasZoom() * factor, { x: event.clientX, y: event.clientY });
}

function setWorkflowCanvasZoom(nextZoom, anchorClientPoint) {
  const canvas = document.querySelector("[data-workflow-canvas]");
  if (!canvas) {
    shellState.settings.workflowBuilder.canvasZoom = Math.max(0.35, Math.min(1.8, Number(nextZoom) || 1));
    return;
  }
  const oldZoom = workflowCanvasZoom();
  const zoom = Math.max(0.35, Math.min(1.8, Number(nextZoom) || 1));
  const rect = canvas.getBoundingClientRect();
  const anchorX = anchorClientPoint ? Number(anchorClientPoint.x || 0) - rect.left : canvas.clientWidth / 2;
  const anchorY = anchorClientPoint ? Number(anchorClientPoint.y || 0) - rect.top : canvas.clientHeight / 2;
  const contentX = (canvas.scrollLeft + anchorX) / oldZoom;
  const contentY = (canvas.scrollTop + anchorY) / oldZoom;
  shellState.settings.workflowBuilder.canvasZoom = zoom;
  canvas.style.setProperty("--workflow-canvas-zoom", String(zoom));
  syncWorkflowCanvasScaledSize(canvas, zoom);
  canvas.scrollLeft = Math.max(0, contentX * zoom - anchorX);
  canvas.scrollTop = Math.max(0, contentY * zoom - anchorY);
  updateWorkflowCanvasZoomLabel(canvas, zoom);
}

function updateWorkflowCanvasZoomLabel(canvas, zoom) {
  const label = canvas.querySelector(".workflow-canvas-zoom-controls span");
  if (label) {
    label.textContent = String(Math.round(zoom * 100)) + "%";
  }
}

function fitWorkflowCanvasToScreen() {
  const canvas = document.querySelector("[data-workflow-canvas]");
  const draft = shellState.settings.draft;
  if (!canvas || !draft) {
    return;
  }
  const bounds = workflowWorkflowBounds(draft.nodes || []);
  const paddedWidth = Math.max(320, bounds.width + 96);
  const paddedHeight = Math.max(220, bounds.height + 96);
  const zoom = Math.max(0.35, Math.min(1.8, Math.min(canvas.clientWidth / paddedWidth, canvas.clientHeight / paddedHeight)));
  shellState.settings.workflowBuilder.canvasZoom = zoom;
  canvas.style.setProperty("--workflow-canvas-zoom", String(zoom));
  syncWorkflowCanvasScaledSize(canvas, zoom);
  canvas.scrollLeft = Math.max(0, (bounds.left - 48) * zoom);
  canvas.scrollTop = Math.max(0, (bounds.top - 48) * zoom);
  updateWorkflowCanvasZoomLabel(canvas, zoom);
}

function syncWorkflowCanvasScaledSize(canvas, zoom) {
  const styles = window.getComputedStyle(canvas);
  const baseWidth = parseFloat(styles.getPropertyValue("--workflow-canvas-base-width")) || 1800;
  const baseHeight = parseFloat(styles.getPropertyValue("--workflow-canvas-base-height")) || 1200;
  canvas.style.setProperty("--workflow-canvas-width", String(Math.round(baseWidth * zoom)) + "px");
  canvas.style.setProperty("--workflow-canvas-height", String(Math.round(baseHeight * zoom)) + "px");
}

function workflowWorkflowBounds(nodes) {
  const items = Array.isArray(nodes) && nodes.length ? nodes : [];
  if (!items.length) {
    return { left: 0, top: 0, right: 900, bottom: 520, width: 900, height: 520 };
  }
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = 0;
  let bottom = 0;
  items.forEach(function(node) {
    const bounds = workflowNodeBounds(node);
    left = Math.min(left, bounds.left);
    top = Math.min(top, bounds.top);
    right = Math.max(right, bounds.right);
    bottom = Math.max(bottom, bounds.bottom);
  });
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

function setWorkflowSpacePanActive(active) {
  shellState.settings.workflowBuilder.spacePanActive = Boolean(active);
  document.querySelectorAll("[data-workflow-canvas]").forEach(function(canvas) {
    canvas.classList.toggle("space-pan-ready", Boolean(active));
    if (!active) {
      canvas.classList.remove("panning");
    }
  });
}

function startWorkflowCanvasPan(event, canvas) {
  event.preventDefault();
  closeWorkflowContextMenuWithoutRender();
  shellState.settings.workflowBuilder.canvasPan = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    scrollLeft: canvas.scrollLeft,
    scrollTop: canvas.scrollTop
  };
  canvas.classList.add("panning");
  if (canvas.setPointerCapture) {
    canvas.setPointerCapture(event.pointerId);
  }
}

function updateWorkflowCanvasPan(event) {
  const pan = shellState.settings.workflowBuilder.canvasPan;
  const canvas = document.querySelector("[data-workflow-canvas]");
  if (!pan || !canvas) {
    return;
  }
  event.preventDefault();
  canvas.scrollLeft = Number(pan.scrollLeft || 0) - (event.clientX - Number(pan.startX || 0));
  canvas.scrollTop = Number(pan.scrollTop || 0) - (event.clientY - Number(pan.startY || 0));
}

function openWorkflowContextMenu(event, canvas) {
  syncWorkflowBuilderDraftFromDom();
  const point = workflowCanvasPointerPoint(event, canvas);
  const nodeElement = event.target.closest("[data-workflow-node-id]");
  const connectorLine = event.target.closest("[data-workflow-connector-index]");
  let targetType = "canvas";
  let targetNodeId = "";
  let targetConnectorIndex = "";
  if (nodeElement) {
    const nodeId = nodeElement.dataset.workflowNodeId || "";
    targetType = "node";
    targetNodeId = nodeId;
    shellState.settings.workflowBuilder.selectedConnectorIndex = "";
    const selectedIds = workflowSelectedNodeIds();
    if (nodeId && selectedIds.indexOf(nodeId) < 0) {
      setWorkflowSelectedNodeIds([nodeId]);
    }
  } else if (connectorLine) {
    targetType = "connector";
    targetConnectorIndex = connectorLine.dataset.workflowConnectorIndex || "";
    shellState.settings.workflowBuilder.selectedConnectorIndex = targetConnectorIndex;
    setWorkflowSelectedNodeIds([]);
  }
  shellState.settings.workflowBuilder.settingsPanelOpen = false;
  shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  if (shellState.settings.workflowBuilder.activeToolbarPanel === "settings") {
    shellState.settings.workflowBuilder.activeToolbarPanel = "";
  }
  const menuWidth = 246;
  const menuHeight = 380;
  const zoom = workflowCanvasZoom();
  const visibleLeft = canvas.scrollLeft / zoom + 8;
  const visibleTop = canvas.scrollTop / zoom + 8;
  const visibleRight = (canvas.scrollLeft + canvas.clientWidth - menuWidth - 8) / zoom;
  const visibleBottom = (canvas.scrollTop + canvas.clientHeight - menuHeight - 8) / zoom;
  shellState.settings.workflowBuilder.workflowContextMenu = {
    x: Math.max(visibleLeft, Math.min(visibleRight, point.x)),
    y: Math.max(visibleTop, Math.min(visibleBottom, point.y)),
    clientX: event.clientX,
    clientY: event.clientY,
    targetType: targetType,
    targetNodeId: targetNodeId,
    targetConnectorIndex: targetConnectorIndex
  };
  renderSettingsDetail();
}

function closeWorkflowContextMenu() {
  if (!shellState.settings.workflowBuilder.workflowContextMenu) {
    return;
  }
  shellState.settings.workflowBuilder.workflowContextMenu = null;
  renderSettingsDetail();
}

function closeWorkflowContextMenuWithoutRender() {
  shellState.settings.workflowBuilder.workflowContextMenu = null;
  const menu = document.querySelector("[data-workflow-context-menu]");
  if (menu) {
    menu.remove();
  }
}

function workflowContextMenuPoint() {
  const menu = shellState.settings.workflowBuilder.workflowContextMenu;
  if (!menu) {
    return null;
  }
  return { x: Number(menu.x || 0), y: Number(menu.y || 0) };
}

function workflowContextMenuClientPoint() {
  const menu = shellState.settings.workflowBuilder.workflowContextMenu;
  if (!menu) {
    return null;
  }
  return { x: Number(menu.clientX || 0), y: Number(menu.clientY || 0) };
}

function executeWorkflowContextMenuAction(action) {
  const point = workflowContextMenuPoint();
  const clientPoint = workflowContextMenuClientPoint();
  shellState.settings.workflowBuilder.workflowContextMenu = null;
  if (action === "add-node") {
    openWorkflowActionPickerAtCanvasPoint(point, clientPoint);
    return;
  }
  if (action === "add-agent") {
    addWorkflowLooseNode("agent.delegate", "Agent", point);
    return;
  }
  if (action === "add-trigger") {
    addWorkflowLooseNode("trigger.manual", "Manual Trigger", point);
    return;
  }
  if (action === "paste") {
    void pasteWorkflowNodeAtPoint(point);
    return;
  }
  if (action === "node-settings") {
    openWorkflowNodeSettings(shellState.settings.workflowBuilder.selectedNodeId || "");
    return;
  }
  if (action === "connector-settings") {
    openWorkflowConnectorSettings(shellState.settings.workflowBuilder.selectedConnectorIndex);
    return;
  }
  if (action === "copy") {
    renderSettingsDetail();
    void copySelectedWorkflowNode();
    return;
  }
  if (action === "duplicate") {
    duplicateSelectedWorkflowNode(point);
    return;
  }
  if (action === "delete") {
    removeSelectedWorkflowItems();
    return;
  }
  if (action === "clear-selection") {
    setWorkflowSelectedNodeIds([]);
    shellState.settings.workflowBuilder.selectedConnectorIndex = "";
    shellState.settings.workflowBuilder.settingsPanelOpen = false;
    shellState.settings.workflowBuilder.settingsPanelAttachment = "";
    renderSettingsDetail();
    return;
  }
  if (action === "helper" || action === "operations") {
    shellState.settings.workflowBuilder.activeToolbarPanel = action;
    shellState.settings.workflowBuilder.lastToolbarPanel = action;
    shellState.settings.workflowBuilder.settingsPanelOpen = false;
    shellState.settings.workflowBuilder.settingsPanelAttachment = "";
    renderSettingsDetail();
    renderSettingsSaveState();
    return;
  }
  if (action === "run") {
    renderSettingsDetail();
    void runWorkflowManually();
  }
}

function startWorkflowConnectorDrag(event, portButton) {
  const canvas = event.target.closest("[data-workflow-canvas]");
  const nodeId = portButton.dataset.workflowNodePort || "";
  const node = workflowNodeById(nodeId);
  if (!canvas || !node) {
    return;
  }
  const point = workflowCanvasPointerPoint(event, canvas);
  shellState.settings.workflowBuilder.connectorDrag = {
    pointerId: event.pointerId,
    nodeId,
    side: portButton.dataset.workflowNodePortSide || "right",
    startX: point.x,
    startY: point.y,
    currentX: point.x,
    currentY: point.y,
    active: false,
    targetNodeId: "",
    targetSide: ""
  };
  if (portButton.setPointerCapture) {
    portButton.setPointerCapture(event.pointerId);
  }
}

function updateWorkflowConnectorDrag(event) {
  const drag = shellState.settings.workflowBuilder.connectorDrag;
  const canvas = document.querySelector("[data-workflow-canvas]");
  if (!drag || !canvas) {
    return;
  }
  const point = workflowCanvasPointerPoint(event, canvas);
  drag.currentX = point.x;
  drag.currentY = point.y;
  const moved = Math.abs(point.x - Number(drag.startX || 0)) > 3 || Math.abs(point.y - Number(drag.startY || 0)) > 3;
  if (!drag.active && !moved) {
    return;
  }
  event.preventDefault();
  if (!drag.active) {
    drag.active = true;
    shellState.settings.workflowBuilder.pendingConnectorFromNodeId = drag.nodeId;
    shellState.settings.workflowBuilder.pendingConnectorFromPortSide = drag.side || "";
    shellState.settings.workflowBuilder.selectedConnectorIndex = "";
    setWorkflowSelectedNodeIds(drag.nodeId ? [drag.nodeId] : []);
    syncWorkflowCanvasNodeSelectionClasses();
  }
  const snap = workflowNearestInputHandleFromPointer(event.clientX, event.clientY, drag.nodeId, 34);
  drag.targetNodeId = snap ? snap.nodeId : "";
  drag.targetSide = snap ? snap.side : "";
  syncWorkflowConnectorDragTarget(snap ? snap.element : null);
  renderWorkflowConnectorDragPreview(canvas, drag, snap);
}

function workflowNearestInputHandleFromPointer(clientX, clientY, sourceNodeId, maxDistance) {
  return workflowNearestPortHandleFromPointer("input", clientX, clientY, sourceNodeId, maxDistance);
}

function workflowNearestPortHandleFromPointer(kind, clientX, clientY, excludedNodeId, maxDistance) {
  let best = null;
  document.querySelectorAll("[data-workflow-node-port-kind='" + cssEscapeAttr(kind) + "']").forEach(function(handle) {
    const nodeId = handle.dataset.workflowNodePort || "";
    if (!nodeId || nodeId === excludedNodeId) {
      return;
    }
    const rect = handle.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const dx = clientX - centerX;
    const dy = clientY - centerY;
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance <= maxDistance && (!best || distance < best.distance)) {
      const node = workflowNodeById(nodeId);
      best = {
        nodeId,
        side: handle.dataset.workflowNodePortSide || "left",
        distance,
        element: handle,
        point: node ? workflowNodePortPoint(node, handle.dataset.workflowNodePortSide || "left") : null
      };
    }
  });
  return best;
}

function syncWorkflowConnectorDragTarget(targetHandle) {
  document.querySelectorAll(".workflow-node-handle.drag-target").forEach(function(handle) {
    handle.classList.toggle("drag-target", handle === targetHandle);
  });
  if (targetHandle) {
    targetHandle.classList.add("drag-target");
  }
}

function renderWorkflowConnectorDragPreview(canvas, drag, snap) {
  const sourceNode = workflowNodeById(drag.nodeId);
  if (!sourceNode) {
    return;
  }
  const stage = canvas.querySelector("[data-workflow-canvas-stage]") || canvas;
  let svg = stage.querySelector("[data-workflow-connector-drag-preview]");
  if (!svg) {
    stage.insertAdjacentHTML("beforeend", "<svg class='workflow-connectors workflow-connector-drag-preview' data-workflow-connector-drag-preview aria-hidden='true'>" + workflowConnectorArrowDefsHtml() + "<path class='workflow-connector-drag-path' marker-end='url(#workflow-connector-arrow)'></path></svg>");
    svg = stage.querySelector("[data-workflow-connector-drag-preview]");
  }
  const start = workflowNodePortPoint(sourceNode, drag.side || "right");
  const end = snap && snap.point ? snap.point : { x: Number(drag.currentX || 0), y: Number(drag.currentY || 0), side: "left" };
  const path = workflowConnectorPath(start, end);
  const pathElement = svg.querySelector(".workflow-connector-drag-path");
  if (pathElement) {
    pathElement.setAttribute("d", path);
  }
}

function startWorkflowConnectorRewireDrag(event, button) {
  const canvas = event.target.closest("[data-workflow-canvas]");
  const connectorIndex = Number(button.dataset.workflowConnectorEndIndex);
  const end = button.dataset.workflowConnectorEnd || "";
  const connectors = Array.isArray(shellState.settings.draft && shellState.settings.draft.connectors) ? shellState.settings.draft.connectors : [];
  const connector = connectors[connectorIndex];
  if (!canvas || !connector || (end !== "from" && end !== "to")) {
    return;
  }
  event.preventDefault();
  const point = workflowCanvasPointerPoint(event, canvas);
  shellState.settings.workflowBuilder.connectorRewireDrag = {
    pointerId: event.pointerId,
    connectorIndex,
    end,
    fixedNodeId: end === "to" ? connector.from : connector.to,
    currentX: point.x,
    currentY: point.y,
    targetNodeId: "",
    active: false
  };
  if (button.setPointerCapture) {
    button.setPointerCapture(event.pointerId);
  }
}

function updateWorkflowConnectorRewireDrag(event) {
  const drag = shellState.settings.workflowBuilder.connectorRewireDrag;
  const canvas = document.querySelector("[data-workflow-canvas]");
  if (!drag || !canvas) {
    return;
  }
  event.preventDefault();
  const point = workflowCanvasPointerPoint(event, canvas);
  drag.currentX = point.x;
  drag.currentY = point.y;
  drag.active = true;
  const targetKind = drag.end === "to" ? "input" : "output";
  const snap = workflowNearestPortHandleFromPointer(targetKind, event.clientX, event.clientY, drag.fixedNodeId, 42);
  drag.targetNodeId = snap ? snap.nodeId : "";
  syncWorkflowConnectorDragTarget(snap ? snap.element : null);
  renderWorkflowConnectorRewirePreview(canvas, drag, snap);
}

function renderWorkflowConnectorRewirePreview(canvas, drag, snap) {
  const fixedNode = workflowNodeById(drag.fixedNodeId);
  if (!fixedNode) {
    return;
  }
  const stage = canvas.querySelector("[data-workflow-canvas-stage]") || canvas;
  let svg = stage.querySelector("[data-workflow-connector-drag-preview]");
  if (!svg) {
    stage.insertAdjacentHTML("beforeend", "<svg class='workflow-connectors workflow-connector-drag-preview' data-workflow-connector-drag-preview aria-hidden='true'>" + workflowConnectorArrowDefsHtml() + "<path class='workflow-connector-drag-path' marker-end='url(#workflow-connector-arrow)'></path></svg>");
    svg = stage.querySelector("[data-workflow-connector-drag-preview]");
  }
  let start;
  let end;
  if (drag.end === "to") {
    start = workflowNodePortPoint(fixedNode, "right");
    end = snap && snap.point ? snap.point : { x: Number(drag.currentX || 0), y: Number(drag.currentY || 0), side: "left" };
  } else {
    start = snap && snap.point ? snap.point : { x: Number(drag.currentX || 0), y: Number(drag.currentY || 0), side: "right" };
    end = workflowNodePortPoint(fixedNode, "left");
  }
  const pathElement = svg.querySelector(".workflow-connector-drag-path");
  if (pathElement) {
    pathElement.setAttribute("d", workflowConnectorPath(start, end));
  }
}

function clearWorkflowConnectorDragPreview() {
  const preview = document.querySelector("[data-workflow-connector-drag-preview]");
  if (preview) {
    preview.remove();
  }
  syncWorkflowConnectorDragTarget(null);
}

function startWorkflowCanvasHelperIntroDrag(event) {
  const intro = event.target.closest("[data-workflow-helper-intro]");
  const canvas = event.target.closest("[data-workflow-canvas]");
  if (!intro || !canvas || !shellState.settings.draft) {
    return;
  }
  event.preventDefault();
  const stage = canvas.querySelector("[data-workflow-canvas-stage]") || canvas;
  const stageRect = stage.getBoundingClientRect();
  const introRect = intro.getBoundingClientRect();
  const point = workflowCanvasPointerPoint(event, canvas);
  const zoom = workflowCanvasZoom();
  shellState.settings.workflowBuilder.helperIntroDrag = {
    pointerId: event.pointerId,
    startX: point.x,
    startY: point.y,
    startLeft: (introRect.left - stageRect.left) / zoom,
    startTop: (introRect.top - stageRect.top) / zoom,
    width: introRect.width / zoom,
    height: introRect.height / zoom,
    moved: false
  };
  intro.classList.add("dragging");
  if (intro.setPointerCapture) {
    intro.setPointerCapture(event.pointerId);
  }
}

function updateWorkflowCanvasHelperIntroDrag(event) {
  const drag = shellState.settings.workflowBuilder.helperIntroDrag;
  const intro = document.querySelector("[data-workflow-helper-intro]");
  const canvas = document.querySelector("[data-workflow-canvas]");
  if (!drag || !intro || !canvas || !shellState.settings.draft) {
    return;
  }
  event.preventDefault();
  const point = workflowCanvasPointerPoint(event, canvas);
  const styles = window.getComputedStyle(canvas);
  const baseWidth = parseFloat(styles.getPropertyValue("--workflow-canvas-base-width")) || canvas.scrollWidth / workflowCanvasZoom();
  const baseHeight = parseFloat(styles.getPropertyValue("--workflow-canvas-base-height")) || canvas.scrollHeight / workflowCanvasZoom();
  const maxX = Math.max(20, baseWidth - Number(drag.width || 0) - 20);
  const maxY = Math.max(20, baseHeight - Number(drag.height || 0) - 20);
  const x = Math.max(20, Math.min(maxX, Math.round(Number(drag.startLeft || 0) + point.x - Number(drag.startX || 0))));
  const y = Math.max(20, Math.min(maxY, Math.round(Number(drag.startTop || 0) + point.y - Number(drag.startY || 0))));
  shellState.settings.draft.helperIntroPosition = { x, y };
  intro.style.left = x + "px";
  intro.style.top = y + "px";
  drag.moved = true;
}

function startWorkflowCanvasSelection(event, canvas) {
  event.preventDefault();
  const point = workflowCanvasPointerPoint(event, canvas);
  shellState.settings.workflowBuilder.selectionBox = {
    pointerId: event.pointerId,
    startX: point.x,
    startY: point.y,
    currentX: point.x,
    currentY: point.y,
    moved: false
  };
  shellState.settings.workflowBuilder.selectedConnectorIndex = "";
  setWorkflowSelectedNodeIds([]);
  syncWorkflowCanvasNodeSelectionClasses();
  const stage = canvas.querySelector("[data-workflow-canvas-stage]") || canvas;
  let box = stage.querySelector("[data-workflow-selection-box]");
  if (!box) {
    box = document.createElement("div");
    box.className = "workflow-selection-box";
    box.setAttribute("data-workflow-selection-box", "true");
    stage.appendChild(box);
  }
  updateWorkflowSelectionBoxElement(box, shellState.settings.workflowBuilder.selectionBox);
  if (canvas.setPointerCapture) {
    canvas.setPointerCapture(event.pointerId);
  }
}

function updateWorkflowCanvasSelection(event) {
  const canvas = document.querySelector("[data-workflow-canvas]");
  const selection = shellState.settings.workflowBuilder.selectionBox;
  if (!canvas || !selection) {
    return;
  }
  event.preventDefault();
  const point = workflowCanvasPointerPoint(event, canvas);
  selection.currentX = point.x;
  selection.currentY = point.y;
  selection.moved = selection.moved || Math.abs(selection.currentX - selection.startX) > 3 || Math.abs(selection.currentY - selection.startY) > 3;
  const stage = canvas.querySelector("[data-workflow-canvas-stage]") || canvas;
  const box = stage.querySelector("[data-workflow-selection-box]");
  if (box) {
    updateWorkflowSelectionBoxElement(box, selection);
  }
  const selectionRect = workflowNormalizedRect(selection.startX, selection.startY, selection.currentX, selection.currentY);
  const nodes = Array.isArray(shellState.settings.draft && shellState.settings.draft.nodes) ? shellState.settings.draft.nodes : [];
  const selectedIds = nodes.filter(function(node) {
    return workflowRectsIntersect(selectionRect, workflowNodeBounds(node));
  }).map(function(node) {
    return node.id;
  });
  setWorkflowSelectedNodeIds(selectedIds);
  syncWorkflowCanvasNodeSelectionClasses();
}

function updateWorkflowSelectionBoxElement(box, selection) {
  const rect = workflowNormalizedRect(selection.startX, selection.startY, selection.currentX, selection.currentY);
  box.style.left = rect.left + "px";
  box.style.top = rect.top + "px";
  box.style.width = rect.width + "px";
  box.style.height = rect.height + "px";
}

function workflowNormalizedRect(startX, startY, currentX, currentY) {
  const left = Math.min(Number(startX || 0), Number(currentX || 0));
  const top = Math.min(Number(startY || 0), Number(currentY || 0));
  const right = Math.max(Number(startX || 0), Number(currentX || 0));
  const bottom = Math.max(Number(startY || 0), Number(currentY || 0));
  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top
  };
}

function workflowNodeBounds(node) {
  const left = Number(node && node.x || 0);
  const top = Number(node && node.y || 0);
  const width = workflowNodeVisualWidth(node);
  const height = workflowNodeVisualHeight(node);
  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height
  };
}

function workflowRectsIntersect(a, b) {
  return a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top;
}

function syncWorkflowCanvasNodeSelectionClasses() {
  const selectedIds = workflowSelectedNodeIds();
  document.querySelectorAll("[data-workflow-node-id]").forEach(function(element) {
    const nodeId = element.dataset.workflowNodeId || "";
    element.classList.toggle("active", selectedIds.indexOf(nodeId) >= 0);
  });
}

function requestWorkflowCanvasDynamicLayerRefresh() {
  const builder = shellState.settings.workflowBuilder;
  if (builder.dynamicLayerFrame) {
    return;
  }
  builder.dynamicLayerFrame = window.requestAnimationFrame(function() {
    builder.dynamicLayerFrame = 0;
    refreshWorkflowCanvasDynamicLayers();
  });
}

function refreshWorkflowCanvasDynamicLayers() {
  const canvas = document.querySelector("[data-workflow-canvas]");
  const draft = shellState.settings.draft;
  if (!canvas || !draft || !Array.isArray(draft.nodes)) {
    return;
  }
  const stage = canvas.querySelector("[data-workflow-canvas-stage]") || canvas;
  const nodes = draft.nodes;
  const connectors = Array.isArray(draft.connectors) ? draft.connectors : workflowConnectorsFromNodes(nodes);
  stage.querySelectorAll(".workflow-connectors, .workflow-add-step-button, .workflow-connector-end-handle, .workflow-agent-attachment").forEach(function(element) {
    element.remove();
  });
  const flowHtml = workflowConnectorsHtml(nodes, connectors) + workflowAddStepButtonsHtml(nodes, connectors) + workflowConnectorEndpointControlsHtml(nodes, connectors);
  const firstNode = stage.querySelector("[data-workflow-node-id]");
  if (firstNode) {
    firstNode.insertAdjacentHTML("beforebegin", flowHtml);
  } else {
    stage.insertAdjacentHTML("afterbegin", flowHtml);
  }
  const attachmentHtml = workflowAgentAttachmentsHtml(nodes);
  stage.insertAdjacentHTML("beforeend", attachmentHtml);
  syncWorkflowNodeHandleConnectionRoles(nodes);
}

function syncWorkflowNodeHandleConnectionRoles(nodes) {
  (nodes || []).forEach(function(node) {
    const nodeElement = document.querySelector("[data-workflow-node-id='" + cssEscapeAttr(node.id) + "']");
    if (!nodeElement) {
      return;
    }
    const roles = workflowNodeHandleConnectionRoles(node);
    nodeElement.querySelectorAll(".workflow-node-handle").forEach(function(handle) {
      handle.classList.remove("connected-source", "connected-target");
      ["left", "right", "top", "bottom"].forEach(function(side) {
        if (handle.classList.contains(side) && roles[side]) {
          handle.classList.add(roles[side]);
        }
      });
    });
  });
}

function openWorkflowHelpOverlay(title, body) {
  let overlay = document.getElementById("workflow-help-overlay");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "workflow-help-overlay";
    overlay.className = "workflow-help-overlay";
    overlay.setAttribute("data-workflow-help-overlay", "true");
    overlay.addEventListener("click", handleSettingsClick);
    document.body.appendChild(overlay);
  }
  overlay.hidden = false;
  overlay.innerHTML = "<section class='workflow-help-dialog' role='dialog' aria-modal='true'>" +
    "<button class='panel-icon' type='button' data-workflow-help-close aria-label='Close help'><i class='fa-solid fa-xmark' aria-hidden='true'></i></button>" +
    "<h4>" + escapeHtml(title || "Help") + "</h4>" +
    "<p>" + escapeHtml(body || "") + "</p>" +
  "</section>";
}

function closeWorkflowHelpOverlay() {
  const overlay = document.getElementById("workflow-help-overlay");
  if (overlay) {
    overlay.hidden = true;
    overlay.innerHTML = "";
  }
}

function openWorkflowTrustedAccessOverlay(nodeId) {
  syncWorkflowBuilderDraftFromDom();
  const node = workflowNodeById(nodeId);
  if (!node) {
    return;
  }
  let overlay = document.getElementById("workflow-trusted-access-overlay");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "workflow-trusted-access-overlay";
    overlay.className = "workflow-help-overlay workflow-trusted-access-overlay";
    overlay.setAttribute("data-workflow-trusted-access-overlay", "true");
    overlay.addEventListener("click", handleSettingsClick);
    overlay.addEventListener("input", handleSettingsInput);
    document.body.appendChild(overlay);
  }
  overlay.hidden = false;
  overlay.innerHTML = workflowTrustedAccessOverlayHtml(node);
}

function closeWorkflowTrustedAccessOverlay() {
  const overlay = document.getElementById("workflow-trusted-access-overlay");
  if (overlay) {
    overlay.hidden = true;
    overlay.innerHTML = "";
  }
}

function workflowTrustedAccessOverlayHtml(node) {
  const value = workflowTrustedRepoWriteAccessValue(node.config || {});
  const rows = workflowTrustedRepoWriteAccessRows(value);
  if (!rows.length) {
    rows.push({ sender: "", projects: [] });
  }
  return "<section class='workflow-trusted-access-dialog' role='dialog' aria-modal='true' data-workflow-trusted-access-node='" + escapeAttr(node.id) + "'>" +
    "<header><div><h4>Trusted sender access</h4><p>Map email senders to projects they can request auto-applied repo writes for.</p></div><button class='panel-icon' type='button' data-workflow-trusted-access-close aria-label='Close trusted access'><i class='fa-solid fa-xmark' aria-hidden='true'></i></button></header>" +
    "<div class='workflow-trusted-access-editor'><div class='workflow-trusted-access-rows'>" + rows.map(workflowTrustedAccessEditorRowHtml).join("") + "</div>" +
      "<div class='workflow-trusted-access-toolbar' aria-label='Trusted sender row controls'><button type='button' data-workflow-trusted-access-add aria-label='Add row'>+</button><button type='button' data-workflow-trusted-access-remove-selected aria-label='Remove selected row'>-</button></div></div>" +
    "<footer><span></span><button class='settings-secondary-button' type='button' data-workflow-trusted-access-close>Cancel</button><button class='settings-save-button workflow-trusted-access-save-button' type='button' data-workflow-trusted-access-save>Save</button></footer>" +
  "</section>";
}

function workflowTrustedAccessEditorRowHtml(row) {
  return "<div class='workflow-trusted-access-row' tabindex='0' data-workflow-trusted-access-row>" +
    "<button class='workflow-trusted-access-row-select' type='button' data-workflow-trusted-access-row-select aria-label='Select trusted access row'><i class='fa-solid fa-check' aria-hidden='true'></i></button>" +
    "<label><span>Senders Email</span><input type='email' autocomplete='off' autocapitalize='none' spellcheck='false' data-workflow-trusted-access-email value='" + escapeAttr(row.sender || "") + "' placeholder='person@example.com'></label>" +
    "<div class='workflow-settings-field workflow-trusted-access-project-control'><span>Allowed projects</span>" + workflowTrustedAccessProjectChecklistHtml(row.projects || []) + "</div>" +
  "</div>";
}

function workflowTrustedAccessProjectChecklistHtml(selectedProjects) {
  const selected = (selectedProjects || []).map(function(item) { return String(item); });
  const projects = workflowKnownProjectOptions();
  if (!projects.length) {
    projects.push({ name: shellState.projectNamesByPath[shellState.activeProjectPath] || projectNameFromPath(shellState.activeProjectPath || "."), path: shellState.activeProjectPath || "." });
  }
  const selectedLabels = projects.filter(function(project) {
    return selected.indexOf(project.name) >= 0 || selected.indexOf(project.path) >= 0;
  }).map(function(project) { return project.name; });
  const summary = checklistSummaryText(selectedLabels);
  return "<details class='settings-checklist workflow-trusted-project-checklist'><summary>" + escapeHtml(summary) + "</summary><div>" +
    workflowTrustedAccessProjectOptionsHtml(selected, projects) +
  "</div></details>";
}

function workflowTrustedAccessProjectOptionsHtml(selectedProjects, projectOptions) {
  const selected = (selectedProjects || []).map(function(item) { return String(item); });
  const projects = projectOptions || workflowKnownProjectOptions();
  return projects.map(function(project) {
    const isSelected = selected.indexOf(project.name) >= 0 || selected.indexOf(project.path) >= 0;
    return "<label title='" + escapeAttr(project.path || project.name) + "'><input type='checkbox' value='" + escapeAttr(project.name) + "' data-project-path='" + escapeAttr(project.path || "") + "' data-checklist-label='" + escapeAttr(project.name) + "' data-workflow-trusted-access-project" + (isSelected ? " checked" : "") + "><span>" + escapeHtml(project.name) + "</span></label>";
  }).join("");
}

function workflowKnownProjectOptions() {
  const paths = typeof knownProjectPaths === "function" ? knownProjectPaths(shellState.conversations || []) : (shellState.projectPaths || []);
  return uniqueStringList(paths || []).filter(function(projectPath) {
    return projectPath && projectPath !== ".";
  }).map(function(projectPath) {
    return {
      path: projectPath,
      name: shellState.projectNamesByPath[projectPath] || projectNameFromPath(projectPath)
    };
  });
}

function addWorkflowTrustedAccessRow() {
  const rows = document.querySelector("#workflow-trusted-access-overlay .workflow-trusted-access-rows");
  if (!rows) {
    return;
  }
  rows.insertAdjacentHTML("beforeend", workflowTrustedAccessEditorRowHtml({ sender: "", projects: [] }));
  const row = rows.lastElementChild;
  if (row) {
    selectWorkflowTrustedAccessRow(row, false);
    const input = row.querySelector("[data-workflow-trusted-access-email]");
    if (input) input.focus();
  }
}

function selectWorkflowTrustedAccessRow(row, additive) {
  const dialog = row && row.closest ? row.closest(".workflow-trusted-access-dialog") : null;
  if (!dialog) {
    return;
  }
  if (!additive) {
    dialog.querySelectorAll(".workflow-trusted-access-row.selected").forEach(function(selectedRow) {
      if (selectedRow !== row) {
        selectedRow.classList.remove("selected");
      }
    });
  }
  row.classList.toggle("selected", additive ? !row.classList.contains("selected") : true);
}

function removeSelectedWorkflowTrustedAccessRows() {
  const rows = document.querySelectorAll("#workflow-trusted-access-overlay .workflow-trusted-access-row.selected");
  rows.forEach(function(row) { row.remove(); });
}

function addWorkflowEmailParserFieldRow(button) {
  const control = button && button.closest ? button.closest(".workflow-email-parser-fields-control") : null;
  const rows = control ? control.querySelector(".workflow-email-parser-field-rows") : null;
  if (!rows) {
    return;
  }
  rows.insertAdjacentHTML("beforeend", workflowEmailParserFieldRowHtml({ name: "", aliases: "" }));
  const row = rows.lastElementChild;
  if (row) {
    selectWorkflowEmailParserFieldRow(row, false);
    const input = row.querySelector("[data-workflow-email-parser-field-name]");
    if (input) input.focus();
  }
  syncWorkflowEmailParserFieldsControl(control);
}

function selectWorkflowEmailParserFieldRow(row, additive) {
  const control = row && row.closest ? row.closest(".workflow-email-parser-fields-control") : null;
  if (!control) {
    return;
  }
  if (!additive) {
    control.querySelectorAll(".workflow-email-parser-field-row.selected").forEach(function(selectedRow) {
      if (selectedRow !== row) {
        selectedRow.classList.remove("selected");
      }
    });
  }
  row.classList.toggle("selected", additive ? !row.classList.contains("selected") : true);
}

function removeSelectedWorkflowEmailParserFieldRows(button) {
  const control = button && button.closest ? button.closest(".workflow-email-parser-fields-control") : null;
  if (!control) {
    return;
  }
  control.querySelectorAll(".workflow-email-parser-field-row.selected").forEach(function(row) {
    row.remove();
  });
  syncWorkflowEmailParserFieldsControl(control);
}

function syncWorkflowEmailParserFieldsControl(control) {
  if (!control) {
    return;
  }
  const rows = Array.from(control.querySelectorAll(".workflow-email-parser-field-row")).map(function(row) {
    const name = row.querySelector("[data-workflow-email-parser-field-name]");
    const aliases = row.querySelector("[data-workflow-email-parser-field-aliases]");
    const variableName = name ? String(name.value || "").trim() : "";
    const parseNames = aliases ? String(aliases.value || "").split(/[,\\n]+/).map(function(item) { return item.trim(); }).filter(Boolean) : [];
    return variableName && parseNames.length ? { name: variableName, aliases: parseNames } : null;
  }).filter(Boolean);
  const hidden = control.querySelector("[data-workflow-node-config-field='customFields']");
  if (hidden) {
    hidden.value = rows.length ? JSON.stringify(rows) : "";
    updateWorkflowNodeSettingsDraft(hidden);
  }
  const preview = control.parentElement ? control.parentElement.querySelector("[data-workflow-email-parser-output-preview]") : null;
  if (preview) {
    const config = Object.assign({}, workflowNodeById(shellState.settings.workflowBuilder.selectedNodeId)?.config || {}, { customFields: hidden ? hidden.value : "" });
    preview.value = workflowEmailParserOutputPreviewJson(config);
  }
  renderSettingsSaveState();
}

function saveWorkflowTrustedAccessOverlay() {
  const dialog = document.querySelector("#workflow-trusted-access-overlay [data-workflow-trusted-access-node]");
  if (!dialog) {
    return;
  }
  const nodeId = dialog.dataset.workflowTrustedAccessNode || "";
  const node = workflowNodeById(nodeId);
  if (!node) {
    return;
  }
  const accessRows = Array.from(dialog.querySelectorAll(".workflow-trusted-access-row")).map(function(row) {
    const email = row.querySelector("[data-workflow-trusted-access-email]");
    const sender = email ? String(email.value || "").trim() : "";
    const checked = Array.from(row.querySelectorAll("[data-workflow-trusted-access-project]:checked"));
    const projects = checked.map(function(input) { return input.value; }).filter(Boolean);
    const projectPaths = checked.map(function(input) { return input.dataset.projectPath || ""; }).filter(Boolean);
    return sender && projects.length ? { sender: sender, projects: projects, projectPaths: projectPaths } : null;
  }).filter(Boolean);
  const value = accessRows.length ? JSON.stringify(accessRows) : "";
  node.config = node.config || {};
  node.config.trustedRepoWriteAccess = value;
  const hidden = document.querySelector("[data-workflow-node-settings-for='" + cssEscapeAttr(nodeId) + "'] [data-workflow-node-config-field='trustedRepoWriteAccess']");
  if (hidden) {
    hidden.value = value;
  }
  if (shellState.settings && shellState.settings.workflowBuilder) {
    shellState.settings.workflowBuilder.advancedOpen = true;
  }
  closeWorkflowTrustedAccessOverlay();
  renderSettingsDetail();
  renderSettingsSaveState();
  void saveWorkflowLibraryDraftConfirmed("Permissions saved");
}

function handleWorkflowNodePointerUp(event) {
  const canvasPan = shellState.settings.workflowBuilder.canvasPan;
  if (canvasPan && canvasPan.pointerId === event.pointerId) {
    const canvas = document.querySelector("[data-workflow-canvas]");
    if (canvas) {
      canvas.classList.remove("panning");
      if (canvas.releasePointerCapture) {
        try {
          canvas.releasePointerCapture(event.pointerId);
        } catch (_error) {}
      }
    }
    shellState.settings.workflowBuilder.canvasPan = null;
    flushDeferredWorkflowScreenRender();
    return;
  }
  const connectorRewireDrag = shellState.settings.workflowBuilder.connectorRewireDrag;
  if (connectorRewireDrag && connectorRewireDrag.pointerId === event.pointerId) {
    const targetKind = connectorRewireDrag.end === "to" ? "input" : "output";
    const target = connectorRewireDrag.active ? workflowNearestPortHandleFromPointer(targetKind, event.clientX, event.clientY, connectorRewireDrag.fixedNodeId, 44) : null;
    shellState.settings.workflowBuilder.connectorRewireDrag = null;
    clearWorkflowConnectorDragPreview();
    syncWorkflowConnectorDragTarget(null);
    if (connectorRewireDrag.active) {
      event.preventDefault();
      shellState.settings.workflowBuilder.suppressWorkflowClick = true;
      if (target && target.nodeId) {
        rewireWorkflowConnector(Number(connectorRewireDrag.connectorIndex), connectorRewireDrag.end, target.nodeId);
      } else {
        renderSettingsDetail();
      }
    }
    flushDeferredWorkflowScreenRender();
    return;
  }
  const connectorDrag = shellState.settings.workflowBuilder.connectorDrag;
  if (connectorDrag && connectorDrag.pointerId === event.pointerId) {
    const target = connectorDrag.active ? workflowNearestInputHandleFromPointer(event.clientX, event.clientY, connectorDrag.nodeId, 40) : null;
    shellState.settings.workflowBuilder.connectorDrag = null;
    clearWorkflowConnectorDragPreview();
    const sourceButton = document.querySelector("[data-workflow-node-port='" + cssEscapeAttr(connectorDrag.nodeId) + "'][data-workflow-node-port-kind='output']");
    if (sourceButton && sourceButton.releasePointerCapture) {
      try {
        sourceButton.releasePointerCapture(event.pointerId);
      } catch (_error) {}
    }
    if (connectorDrag.active) {
      event.preventDefault();
      shellState.settings.workflowBuilder.suppressWorkflowClick = true;
      shellState.settings.workflowBuilder.pendingConnectorFromNodeId = "";
      shellState.settings.workflowBuilder.pendingConnectorFromPortSide = "";
      if (target && target.nodeId && target.nodeId !== connectorDrag.nodeId) {
        connectWorkflowNodes(connectorDrag.nodeId, target.nodeId);
        setWorkflowSelectedNodeIds([connectorDrag.nodeId, target.nodeId]);
        renderSettingsDetail();
        renderSettingsSaveState();
      } else {
        renderSettingsDetail();
      }
    }
    flushDeferredWorkflowScreenRender();
    return;
  }
  const helperDrag = shellState.settings.workflowBuilder.helperIntroDrag;
  if (helperDrag && helperDrag.pointerId === event.pointerId) {
    const intro = document.querySelector("[data-workflow-helper-intro]");
    if (intro) {
      intro.classList.remove("dragging");
      if (intro.releasePointerCapture) {
        try {
          intro.releasePointerCapture(event.pointerId);
        } catch (_error) {}
      }
    }
    shellState.settings.workflowBuilder.helperIntroDrag = null;
    if (helperDrag.moved) {
      renderSettingsSaveState();
    }
    flushDeferredWorkflowScreenRender();
    return;
  }
  const selection = shellState.settings.workflowBuilder.selectionBox;
  if (selection && selection.pointerId === event.pointerId) {
    const canvas = document.querySelector("[data-workflow-canvas]");
    if (canvas && canvas.releasePointerCapture) {
      try {
        canvas.releasePointerCapture(event.pointerId);
      } catch (_error) {}
    }
    const box = document.querySelector("[data-workflow-selection-box]");
    if (box) {
      box.remove();
    }
    shellState.settings.workflowBuilder.selectionBox = null;
    if (!selection.moved) {
      setWorkflowSelectedNodeIds([]);
      syncWorkflowCanvasNodeSelectionClasses();
    }
    renderSettingsDetail();
    flushDeferredWorkflowScreenRender();
    return;
  }
  const resize = shellState.settings.workflowBuilder.nodeResize;
  if (resize && resize.pointerId === event.pointerId) {
    const handle = document.querySelector("[data-workflow-node-resize='" + cssEscapeAttr(resize.nodeId || "") + "']");
    if (handle && handle.releasePointerCapture) {
      try {
        handle.releasePointerCapture(event.pointerId);
      } catch (_error) {}
    }
    shellState.settings.workflowBuilder.nodeResize = null;
    if (resize.moved) {
      renderSettingsDetail();
      renderSettingsSaveState();
    }
    flushDeferredWorkflowScreenRender();
    return;
  }
  const drag = shellState.settings.workflowBuilder.nodeDrag;
  if (!drag || drag.pointerId !== event.pointerId) {
    return;
  }
  const target = document.elementFromPoint(event.clientX, event.clientY);
  const droppedOnRemoveTray = target && target.closest && target.closest("[data-workflow-remove-tray]");
  shellState.settings.workflowBuilder.nodeDrag = null;
  document.querySelectorAll(".workflow-node.dragging").forEach(function(element) {
    element.classList.remove("dragging");
  });
  if (droppedOnRemoveTray) {
    removeWorkflowNode(drag.nodeId);
    flushDeferredWorkflowScreenRender();
    return;
  }
  if (drag.moved) {
    renderSettingsDetail();
    renderSettingsSaveState();
  }
  flushDeferredWorkflowScreenRender();
}
`;
