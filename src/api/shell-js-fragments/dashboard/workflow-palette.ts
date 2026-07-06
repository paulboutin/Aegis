export const SHELL_WORKFLOW_PALETTE_JS = `
async function copySelectedWorkflowNode() {
  const node = workflowNodeById(shellState.settings.workflowBuilder.selectedNodeId);
  if (!node) {
    return;
  }
  const payload = {
    schemaVersion: 1,
    kind: "agent-harness.workflow-node",
    node: portableWorkflowNode(node)
  };
  shellState.settings.workflowBuilder.nodeClipboard = payload;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(JSON.stringify(payload, null, 2)).catch(function() {});
  }
}

async function pasteWorkflowNode() {
  let payload = shellState.settings.workflowBuilder.nodeClipboard;
  if (navigator.clipboard && navigator.clipboard.readText) {
    const text = await navigator.clipboard.readText().catch(function() { return ""; });
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch (_error) {
        payload = shellState.settings.workflowBuilder.nodeClipboard;
      }
    }
  }
  if (!payload || !payload.node) {
    renderSystemMessage("No workflow node is available to paste.");
    return;
  }
  insertCopiedWorkflowNode(payload.node);
}

async function pasteWorkflowNodeAtPoint(point) {
  let payload = shellState.settings.workflowBuilder.nodeClipboard;
  if (navigator.clipboard && navigator.clipboard.readText) {
    const text = await navigator.clipboard.readText().catch(function() { return ""; });
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch (_error) {
        payload = shellState.settings.workflowBuilder.nodeClipboard;
      }
    }
  }
  if (!payload || !payload.node) {
    renderSystemMessage("No workflow node is available to paste.");
    return;
  }
  insertCopiedWorkflowNode(payload.node, point);
}

function duplicateSelectedWorkflowNode(point) {
  const node = workflowNodeById(shellState.settings.workflowBuilder.selectedNodeId);
  if (!node) {
    return;
  }
  insertCopiedWorkflowNode(node, point);
}

function insertCopiedWorkflowNode(source, point) {
  if (!shellState.settings.draft) {
    shellState.settings.draft = blankWorkflowDraft();
  }
  const nodes = Array.isArray(shellState.settings.draft.nodes) ? shellState.settings.draft.nodes : [];
  const selectedIndex = Math.max(0, nodes.findIndex(function(node) {
    return node.id === shellState.settings.workflowBuilder.selectedNodeId;
  }));
  const base = portableWorkflowNode(source);
  const node = Object.assign({}, base, {
    id: uniqueWorkflowNodeId(base.role || base.type || "node"),
    label: base.label + " copy",
    x: point ? Math.max(24, Math.round(Number(point.x || 420))) : Number(base.x || 420) + 34,
    y: point ? Math.max(24, Math.round(Number(point.y || 240))) : Number(base.y || 240) + 34,
    config: Object.assign({}, base.config || {})
  });
  nodes.splice(selectedIndex + 1, 0, node);
  shellState.settings.draft.nodes = nodes;
  shellState.settings.draft.connectors = Array.isArray(shellState.settings.draft.connectors)
    ? shellState.settings.draft.connectors
    : workflowConnectorsFromNodes(nodes);
  setWorkflowSelectedNodeIds([node.id]);
  shellState.settings.workflowBuilder.settingsPanelOpen = false;
  shellState.settings.workflowBuilder.settingsPanelAttachment = "";
  if (shellState.settings.workflowBuilder.activeToolbarPanel === "settings") {
    shellState.settings.workflowBuilder.activeToolbarPanel = "";
  }
  renderSettingsDetail();
  renderSettingsSaveState();
}

function uniqueWorkflowNodeId(kind) {
  shellState.settings.workflowBuilder.nextNodeOrdinal += 1;
  return "node-" + slug(kind || "step") + "-" + String(shellState.settings.workflowBuilder.nextNodeOrdinal);
}

function workflowCopilotHtml(values, options) {
  options = options || {};
  const provider = values.workflowProvider || (shellState.coordinatorProfile && shellState.coordinatorProfile.provider) || "codex";
  const model = values.workflowModel || "";
  const emptyClass = (shellState.settings.workflowBuilder.assistMessages || []).length === 0 ? " workflow-composer-empty" : "";
  const className = (options.className ? " " + escapeAttr(options.className) : "") + emptyClass;
  return "<section class='workflow-composer" + className + "'>" +
    workflowAssistMessagesHtml(options.emptyThreadHtml) +
    "<textarea data-workflow-copilot-prompt rows='1' aria-label='Message Workflow Assistant' placeholder='Ask about or describe workflow changes'>" + escapeHtml(values.copilotPrompt || "") + "</textarea>" +
    "<div class='workflow-composer-bar' aria-label='Workflow creation controls'>" +
      "<span class='coordinator-provider-control'>" +
        "<select class='coordinator-provider-select workflow-provider-select' data-workflow-provider-select aria-label='Workflow provider' title='Workflow provider'>" + providerOptionsHtml(provider) + "</select>" +
      "<span class='coordinator-select-caret' aria-hidden='true'></span>" +
      "</span>" +
      "<span class='coordinator-model-control'>" +
        "<select class='coordinator-model-select workflow-model-select' data-workflow-model-select aria-label='Workflow model' title='Workflow model'>" + workflowModelOptionsHtml(provider, model) + "</select>" +
        "<span class='coordinator-select-caret coordinator-model-caret' aria-hidden='true'></span>" +
      "</span>" +
      "<button class='mic-button' type='button' data-workflow-dictation aria-label='Start workflow dictation' title='Start dictation'>" +
        "<svg aria-hidden='true' viewBox='0 0 24 24'><path d='M12 14a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3Z'/><path d='M19 11a7 7 0 0 1-14 0'/><path d='M12 18v3'/><path d='M8 21h8'/></svg>" +
      "</button>" +
      "<button class='send-button' type='button' data-workflow-copilot-build aria-label='Send to Workflow Assistant'" + (shellState.settings.workflowBuilder.assistRunning ? " disabled" : "") + ">↑</button>" +
    "</div>" +
  "</section>";
}

function workflowAssistMessagesHtml(emptyThreadHtml) {
  const messages = shellState.settings.workflowBuilder.assistMessages || [];
  if (messages.length === 0) {
    return emptyThreadHtml || "";
  }
  return "<div class='workflow-assist-thread'>" + messages.map(function(message, index) {
    const previous = index > 0 ? messages[index - 1] : null;
    const divider = (message.role || "assistant") === "assistant" && previous && previous.role === "user"
      ? workflowAssistTurnDividerHtml(message)
      : "";
    return "<article class='workflow-assist-message " + escapeAttr(message.role || "assistant") + "'>" +
      divider +
      workflowAssistMessageContentHtml(message, index === messages.length - 1) +
    "</article>";
  }).join("") + workflowAssistDecisionHtml() + "</div>";
}

function workflowAssistTurnDividerHtml(message) {
  const text = workflowAssistTurnDurationText(message);
  return "<div class='workflow-assist-turn-divider'><span></span><small>" + escapeHtml(text) + "</small></div>";
}

function workflowAssistTurnDurationText(message) {
  const startedAt = Number(message && message.startedAt ? message.startedAt : 0);
  const durationMs = Number(message && message.durationMs ? message.durationMs : 0);
  if (durationMs > 0) {
    return "Completed in " + workflowAssistDurationLabel(durationMs);
  }
  if (startedAt > 0 && message && message.status === "running") {
    return "Working for " + workflowAssistDurationLabel(Date.now() - startedAt);
  }
  return "Workflow Assistant";
}

function workflowAssistDurationLabel(durationMs) {
  const seconds = Math.max(0, Math.round(Number(durationMs || 0) / 1000));
  if (seconds < 60) {
    return String(seconds) + "s";
  }
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return String(minutes) + "m " + String(remainder).padStart(2, "0") + "s";
}

function workflowAssistMessageContentHtml(message, isLast) {
  if ((message.role || "assistant") === "user") {
    return "<p>" + escapeHtml(message.content || "") + "</p>";
  }
  if (workflowAssistMessageIsWorking(message, isLast)) {
    return workflowAssistWorkingMessageHtml(message);
  }
  return "<div class='workflow-assist-message-body'>" + renderMarkdown(workflowAssistMessageMarkdown(message.content || "")) + "</div>";
}

function workflowAssistMessageIsWorking(message, isLast) {
  return Boolean(isLast && shellState.settings.workflowBuilder.assistRunning && message && message.role === "assistant" && message.status === "running");
}

function workflowAssistWorkingMessageHtml(message) {
  return "<div class='workflow-assist-working' data-workflow-assist-working aria-live='polite'>" +
    workflowAssistWorkingMessageInnerHtml(message) +
  "</div>";
}

function workflowAssistWorkingMessageInnerHtml(message) {
  const startedAt = Number(message.startedAt || Date.now());
  const elapsed = Date.now() - startedAt;
  const steps = workflowAssistWorkingSteps(elapsed);
  return "<div class='workflow-assist-working-head'><i class='fa-solid fa-circle-notch workflow-spin' aria-hidden='true'></i><span>" + escapeHtml(message.content || "I'm working on it...") + "</span><small>" + escapeHtml(workflowAssistDurationLabel(elapsed)) + "</small></div>" +
    "<ol>" + steps.map(function(step) {
      return "<li class='" + escapeAttr(step.active ? "active" : "done") + "'><i class='fa-solid " + escapeAttr(step.active ? "fa-circle" : "fa-check") + "' aria-hidden='true'></i><span>" + escapeHtml(step.label) + "</span></li>";
    }).join("") + "</ol>";
}

function workflowAssistWorkingSteps(elapsedMs) {
  const stages = [
    { at: 0, label: "Reading the workflow draft and selected context" },
    { at: 2500, label: "Inspecting recent run details and errors" },
    { at: 6500, label: "Comparing the safest workflow changes" },
    { at: 12000, label: "Preparing the response and draft update" },
    { at: 22000, label: "Waiting for the model response to finish" }
  ];
  const activeIndex = stages.reduce(function(index, stage, candidateIndex) {
    return elapsedMs >= stage.at ? candidateIndex : index;
  }, 0);
  return stages.slice(0, Math.min(stages.length, activeIndex + 2)).map(function(stage, index) {
    return { label: stage.label, active: index === activeIndex };
  });
}

function workflowAssistMessageMarkdown(content) {
  const sectionLabels = ["Changes", "Questions", "Notes", "Warnings", "Assumptions", "Recommended fix", "Next steps"];
  return String(content || "").trim().split("\\n").map(function(line) {
    const trimmed = line.trim();
    const section = sectionLabels.find(function(label) {
      return trimmed === label + ":";
    });
    return section ? "**" + section + "**" : line;
  }).join("\\n");
}

function workflowAssistDecisionHtml() {
  if (!shellState.settings.workflowBuilder.lastAssistBeforeDraft || !shellState.settings.workflowBuilder.lastAssistAfterDraft) {
    return "";
  }
  return "<div class='workflow-assist-actions'><button type='button' data-workflow-assist-keep>Keep changes</button><button type='button' data-workflow-assist-discard>Discard changes</button></div>";
}

function workflowModelOptionsHtml(provider, selectedModel) {
  const models = shellState.settingsCatalogs.modelOptionsByProvider[provider] || [];
  const values = Array.from(new Set([selectedModel].concat(models || []).filter(Boolean)));
  const placeholder = "<option value=''" + (selectedModel ? "" : " selected") + ">Model</option>";
  return placeholder + values.map(function(model) {
    return "<option value='" + escapeAttr(model) + "'" + (model === selectedModel ? " selected" : "") + ">" + escapeHtml(compactModelLabel(model)) + "</option>";
  }).join("");
}

function workflowActionCatalog(template) {
  const primitiveActions = workflowPrimitiveCatalog().map(function(primitive) {
    return {
      id: primitive.id,
      label: primitive.label,
      kind: primitive.kind,
      group: workflowActionPickerGroup(primitive),
      description: primitive.description,
      status: primitive.status,
      settings: primitive.settings || []
    };
  });
  const templateTools = workflowPaletteTools(template).map(function(tool) {
    return {
      id: tool.id,
      label: tool.label,
      kind: "tool",
      group: "Tools",
      description: "Workflow template tool."
    };
  }).filter(function(tool) {
    return !primitiveActions.some(function(action) {
      return action.id === tool.id;
    });
  });
  return primitiveActions.concat(templateTools);
}

function workflowActionCatalogWithRecent(actions) {
  const recentIds = Array.isArray(shellState.settings.workflowBuilder.recentActionIds) ? shellState.settings.workflowBuilder.recentActionIds : [];
  const recent = recentIds.map(function(id) {
    const action = actions.find(function(item) {
      return item.id === id;
    });
    return action ? Object.assign({}, action, { group: "Recent" }) : null;
  }).filter(Boolean);
  return recent.concat(actions);
}

function workflowActionPickerGroup(action) {
  if (String(action.id || "").indexOf("trigger.") === 0 || action.kind === "trigger") {
    return "Triggers";
  }
  if (String(action.id || "").indexOf("gmail.") === 0 || action.group === "Gmail" || action.kind === "connector") {
    return "Apps";
  }
  if (action.kind === "agent") {
    return "AI";
  }
  if (action.kind === "flow" || action.kind === "approval") {
    return "Flow Control";
  }
  if (action.kind === "workflow") {
    return "Workflows";
  }
  if (action.kind === "data" || action.kind === "storage") {
    return "Data";
  }
  if (action.kind === "code" || action.kind === "http") {
    return "Code";
  }
  if (action.kind === "notification") {
    return "Notifications";
  }
  return action.group || "Advanced";
}

function workflowPrimitiveCatalog() {
  const primitives = Array.isArray(shellState.settingsCatalogs.workflowPrimitives)
    ? shellState.settingsCatalogs.workflowPrimitives
    : [];
  return primitives.length > 0 ? primitives : workflowPrimitiveFallbackCatalog();
}

function workflowPrimitiveFallbackCatalog() {
  return [
    { id: "workflow.note", label: "Note", kind: "documentation", group: "Documentation", description: "Add a non-running workflow callout.", status: "authoring" },
    { id: "trigger.manual", label: "Manual", kind: "trigger", group: "Triggers", description: "Run only when clicked from the workflow screen.", status: "authoring" },
    { id: "trigger.manual-chat", label: "Chat message", kind: "trigger", group: "Triggers", description: "Start a workflow from chat.", status: "authoring" },
    { id: "trigger.schedule", label: "Schedule", kind: "trigger", group: "Triggers", description: "Start a workflow on a cadence.", status: "authoring" },
    { id: "trigger.webhook", label: "Webhook", kind: "trigger", group: "Triggers", description: "Start a workflow from HTTP.", status: "authoring" },
    { id: "flow.branch", label: "Branch", kind: "flow", group: "Flow controls", description: "Route execution by condition.", status: "authoring" },
    { id: "flow.filter", label: "Filter", kind: "flow", group: "Flow controls", description: "Continue or stop by predicate.", status: "authoring" },
    { id: "flow.merge", label: "Merge", kind: "flow", group: "Flow controls", description: "Join incoming paths into one output.", status: "authoring" },
    { id: "flow.delay", label: "Delay", kind: "flow", group: "Flow controls", description: "Pause for a bounded duration.", status: "authoring" },
    { id: "flow.loop", label: "Loop", kind: "flow", group: "Flow controls", description: "Iterate over a bounded list.", status: "authoring" },
    { id: "flow.retry", label: "Retry", kind: "flow", group: "Flow controls", description: "Evaluate retry attempts after a failure.", status: "authoring" },
    { id: "flow.manual-approval", label: "Manual approval", kind: "approval", group: "Approval", description: "Pause for a decision.", status: "authoring" },
    { id: "workflow.run-saved", label: "Run saved workflow", kind: "workflow", group: "Workflows", description: "Trigger another saved workflow.", status: "authoring" },
    { id: "coordinator.queue-from-request", label: "Queue coordinator work", kind: "coordinator", group: "AI", description: "Hand a structured request to the coordinator queue.", status: "authoring" },
    { id: "data.template", label: "Template", kind: "data", group: "Data transforms", description: "Render text or JSON from variables.", status: "authoring" },
    { id: "http.request", label: "HTTP request", kind: "http", group: "HTTP", description: "Send a bounded HTTP request.", status: "planned" },
    { id: "code.run-js", label: "Run JavaScript", kind: "code", group: "Code", description: "Run sandboxed JavaScript.", status: "planned" },
    { id: "store.get", label: "Store get", kind: "storage", group: "Storage", description: "Read local workflow storage.", status: "planned" },
    { id: "notify.dashboard", label: "Dashboard notification", kind: "notification", group: "Notifications", description: "Create an in-app notification.", status: "authoring" },
    { id: "agent.delegate", label: "Agent", kind: "agent", group: "AI", description: "Run a generic workflow agent with selected model, tools, memory, and output.", status: "authoring" },
    { id: "agent.classifier", label: "Classifier", kind: "agent", group: "AI", description: "Classify input with a model.", status: "authoring" },
    { id: "agent.extractor", label: "Extractor", kind: "agent", group: "AI", description: "Extract structured fields.", status: "authoring" },
    { id: "agent.summarizer", label: "Summarizer", kind: "agent", group: "AI", description: "Summarize upstream content.", status: "authoring" },
    { id: "agent.researcher", label: "Researcher", kind: "agent", group: "AI", description: "Run a research agent.", status: "authoring" },
    { id: "agent.coordinator-handoff", label: "Coordinator handoff", kind: "agent", group: "AI", description: "Prepare coordinator work handoff.", status: "authoring" }
  ];
}

function workflowActionPickerHtml(actions) {
  if (shellState.settings.workflowBuilder.actionPickerMode && shellState.settings.workflowBuilder.actionPickerMode !== "step") {
    return workflowAgentPortPickerHtml(shellState.settings.workflowBuilder.actionPickerMode);
  }
  const search = (shellState.settings.workflowBuilder.actionPickerSearch || "").trim().toLowerCase();
  const pickerActions = workflowCuratedStepActions(workflowActionCatalogWithRecent(actions));
  const filteredActions = search
    ? pickerActions.filter(function(action) {
      return [action.label, action.id, action.description, action.group, action.kind].some(function(value) {
        return String(value || "").toLowerCase().indexOf(search) >= 0;
      });
    })
    : pickerActions;
  const groups = [];
  const preferredOrder = ["Recent", "Triggers", "Apps", "AI", "Flow Control", "Workflows", "Data", "Code", "Notifications", "Documentation", "Advanced", "Tools"];
  filteredActions.forEach(function(action) {
    let group = groups.find(function(item) {
      return item.name === action.group;
    });
    if (!group) {
      group = { name: action.group, actions: [] };
      groups.push(group);
    }
    group.actions.push(action);
  });
  groups.sort(function(left, right) {
    const leftIndex = preferredOrder.indexOf(left.name);
    const rightIndex = preferredOrder.indexOf(right.name);
    return (leftIndex < 0 ? 999 : leftIndex) - (rightIndex < 0 ? 999 : rightIndex) || left.name.localeCompare(right.name);
  });
  return "<section class='workflow-action-panel' data-workflow-action-picker-panel" + workflowActionPickerStyleAttr() + ">" +
    "<header data-workflow-action-picker-drag><h4>Add step</h4><button type='button' data-workflow-action-picker-close aria-label='Close action picker'>×</button></header>" +
    "<div class='workflow-action-search'><span>⌕</span><input data-workflow-action-search-input value='" + escapeAttr(shellState.settings.workflowBuilder.actionPickerSearch || "") + "' placeholder='Search apps and tools...'></div>" +
    "<p class='workflow-action-picker-note'>Configured connectors appear as one App. Choose the trigger event or operation, account, and scopes after adding it.</p>" +
    "<div class='workflow-action-groups'>" + (groups.length === 0 ? "<p class='workflow-action-empty'>No matching tools.</p>" : groups.map(function(group) {
      return "<section><h5>" + escapeHtml(group.name) + "</h5>" + group.actions.map(function(action) {
        return "<button type='button' data-workflow-action-kind='" + escapeAttr(action.id) + "' data-workflow-action-label='" + escapeAttr(action.label) + "'>" +
          workflowIconHtml(workflowActionIconSpec(action)) + "<b>" + escapeHtml(action.label) + "</b><small>" + escapeHtml(action.description || action.kind) + "</small>" +
        "</button>";
      }).join("") + "</section>";
    }).join("")) + "</div>" +
  "</section>";
}

function workflowAgentPortPickerHtml(mode) {
  const title = mode === "tools" ? "Choose access and tools" : mode === "memory" ? "Choose memory" : mode === "model" ? "Choose model" : "Choose output";
  const options = workflowAgentPortOptions(mode);
  const node = workflowActionPickerNode();
  const search = (shellState.settings.workflowBuilder.actionPickerSearch || "").trim().toLowerCase();
  const filtered = search
    ? options.filter(function(option) {
      return [option.label, option.description, option.group].some(function(value) {
        return String(value || "").toLowerCase().indexOf(search) >= 0;
      });
    })
    : options;
  const groups = [];
  filtered.forEach(function(option) {
    let group = groups.find(function(item) { return item.name === option.group; });
    if (!group) {
      group = { name: option.group, actions: [] };
      groups.push(group);
    }
    group.actions.push(option);
  });
  const modeClass = mode === "tools" ? "workflow-action-panel-tools" : mode === "memory" ? "workflow-action-panel-memory" : mode === "output" ? "workflow-action-panel-output" : "workflow-action-panel-model";
  return "<section class='workflow-action-panel workflow-action-panel-port " + modeClass + "' data-workflow-action-picker-panel" + workflowActionPickerStyleAttr() + ">" +
    "<header data-workflow-action-picker-drag><div><h4>" + escapeHtml(title) + "</h4><p>" + escapeHtml(workflowAgentPortPickerSubtitle(mode)) + "</p></div><button type='button' data-workflow-action-picker-close aria-label='Close action picker'>×</button></header>" +
    "<div class='workflow-action-search'><span><i class='fa-solid fa-magnifying-glass' aria-hidden='true'></i></span><input data-workflow-action-search-input value='" + escapeAttr(shellState.settings.workflowBuilder.actionPickerSearch || "") + "' placeholder='Search " + escapeAttr(title.toLowerCase()) + "...'></div>" +
    (mode === "tools" ? "<p class='workflow-action-picker-note'>Choose capabilities the agent can use. Access and policy still resolve from the selected agent profile; concrete tool settings appear after selection.</p>" : "") +
    "<div class='workflow-action-groups workflow-action-cards'>" + (groups.length === 0 ? "<p class='workflow-action-empty'>No matching options.</p>" : groups.map(function(group) {
      return "<section><h5>" + escapeHtml(group.name) + "</h5>" + group.actions.map(function(option) {
        const selected = workflowAgentPortOptionSelected(mode, node, option.id);
        return "<button type='button' class='" + (selected ? "selected" : "") + "' data-workflow-action-kind='" + escapeAttr(option.id) + "' data-workflow-action-label='" + escapeAttr(option.label) + "' aria-pressed='" + (selected ? "true" : "false") + "'>" +
          workflowIconHtml(option) + "<b>" + escapeHtml(option.label) + "</b><small>" + escapeHtml(option.description) + "</small>" +
          "<i class='workflow-option-check workflow-tool-check fa-solid " + (selected ? "fa-square-check" : "fa-square") + "' aria-hidden='true'></i>" +
        "</button>";
      }).join("") + "</section>";
    }).join("")) + "</div>" +
  "</section>";
}

function workflowActionPickerNode() {
  return workflowNodeById(shellState.settings.workflowBuilder.actionPickerNodeId || shellState.settings.workflowBuilder.selectedNodeId);
}

function workflowActionPickerNodeTools() {
  const node = workflowActionPickerNode();
  return node ? node.tools : [];
}

function workflowAgentPortOptionSelected(mode, node, optionId) {
  if (!node) {
    return false;
  }
  if (mode === "tools") {
    return workflowToolPresetSelected(node.tools, optionId);
  }
  if (mode === "memory") {
    return workflowMemoryPresetValue(optionId) === workflowNormalizedAgentMemory(node.memory);
  }
  if (mode === "output") {
    return workflowOutputPresetValue(optionId) === (node.outputFormatter || "Structured JSON");
  }
  return false;
}

function workflowAgentPortPickerSubtitle(mode) {
  if (mode === "tools") {
    return "Pick user-facing access and callable tools. Defaults work for standard workflows; advanced settings are optional.";
  }
  if (mode === "memory") {
    return "Choose the memory context this agent can use.";
  }
  if (mode === "model") {
    return "Choose a model profile for this agent.";
  }
  return "Choose how this agent should format its output.";
}

function workflowAgentPortOptions(mode) {
  if (mode === "tools") {
    return workflowConfiguredConnectorToolOptions().concat([
      { id: "tool.coordinator", label: "Coordinator", group: "Work", icon: "fa-solid fa-route", description: "Queue project coordinator work from agent output." },
      { id: "tool.email-parser", label: "Email parser", group: "Data", icon: "fa-solid fa-file-lines", description: "Parse structured email bodies into work requests." },
      { id: "tool.storage", label: "Storage", group: "Data", icon: "fa-solid fa-database", description: "Read and write workflow state." },
      { id: "tool.http", label: "HTTP", group: "Network", icon: "fa-solid fa-arrow-right-arrow-left", description: "Call APIs with bounded requests." },
      { id: "tool.code", label: "Developer actions", group: "Developer", icon: "fa-solid fa-code", description: "Generate patches and run bounded code commands." },
      { id: "tool.filesystem", label: "Project files", group: "Developer", icon: "fa-solid fa-folder-tree", description: "Let the agent list, read, and compare project files." },
      { id: "tool.workspace", label: "Run workspace", group: "Developer", icon: "fa-solid fa-pen-to-square", description: "Let the agent write run artifacts and proposed changes." },
      { id: "tool.verifier", label: "Checks", group: "Developer", icon: "fa-solid fa-vial-circle-check", description: "Run build, test, lint, security, or configured verifier checks." },
      { id: "tool.browser", label: "Browser", group: "Quality", icon: "fa-solid fa-window-maximize", description: "Capture pages and browser QA evidence." },
      { id: "tool.vision", label: "Visual analysis", group: "Quality", icon: "fa-solid fa-eye", description: "Analyze screenshots or image artifacts with a vision-capable model." },
      { id: "tool.artifacts", label: "Artifacts", group: "Files", icon: "fa-solid fa-file-lines", description: "Read and write workflow artifacts." },
      { id: "tool.notify", label: "Notifications", group: "Apps", icon: "fa-solid fa-bell", description: "Create dashboard notifications." }
    ]).filter(Boolean);
  }
  if (mode === "memory") {
    return [
      { id: "memory.window", label: "Window buffer", group: "Memory", icon: "fa-solid fa-window-maximize", description: "Use recent context from this workflow run." },
      { id: "memory.conversation", label: "Conversation memory", group: "Memory", icon: "fa-solid fa-comments", description: "Use conversation context from the current workspace." },
      { id: "memory.project", label: "Project memory", group: "Memory", icon: "fa-solid fa-brain", description: "Use reviewed memory for the active project." },
      { id: "memory.vector", label: "Vector retrieval", group: "Memory", icon: "fa-solid fa-magnifying-glass-chart", description: "Retrieve relevant stored context by similarity search." },
      { id: "memory.none", label: "None", group: "Memory", icon: "fa-solid fa-ban", description: "Run without durable or conversational memory." }
    ];
  }
  if (mode === "model") {
    return [
      { id: "model.default", label: "Default model", group: "Models", icon: "fa-solid fa-microchip", description: "Use the dashboard coordinator default." },
      { id: "model.fast", label: "Fast coding model", group: "Models", icon: "fa-solid fa-bolt", description: "Prefer a smaller fast Codex model." },
      { id: "model.deep", label: "Deeper reasoning", group: "Models", icon: "fa-solid fa-layer-group", description: "Use a stronger Codex model for complex work." }
    ];
  }
  return [
    { id: "output.structured", label: "JSON", group: "Output", icon: "fa-solid fa-code", description: "Return machine-readable JSON data." },
    { id: "output.markdown", label: "Markdown", group: "Output", icon: "fa-brands fa-markdown", description: "Return readable markdown." },
    { id: "output.text", label: "Plain text", group: "Output", icon: "fa-solid fa-align-left", description: "Return simple text." },
    { id: "output.checklist", label: "Checklist", group: "Output", icon: "fa-solid fa-list-check", description: "Return a checklist of steps or findings." },
    { id: "output.patch", label: "Patch bundle", group: "Output", icon: "fa-solid fa-code-compare", description: "Return a bounded patch bundle." },
    { id: "output.artifacts", label: "Artifact bundle", group: "Output", icon: "fa-solid fa-box-archive", description: "Return generated artifact references." }
  ];
}

function workflowConfiguredConnectorToolOptions() {
  const connectorIds = typeof workflowOAuthConnectorIds === "function" ? workflowOAuthConnectorIds() : ["gmail"];
  return connectorIds.filter(function(connectorId) {
    return workflowConnectorConfigured(connectorId);
  }).map(function(connectorId) {
    const meta = typeof workflowOAuthConnectorMeta === "function" ? workflowOAuthConnectorMeta(connectorId) : { name: titleCase(connectorId), icon: "fa-solid fa-plug" };
    return workflowToolProductSpec(
      "tool." + connectorId,
      meta.name,
      "Apps",
      meta.icon || "fa-solid fa-plug",
      workflowConnectorToolDescription(connectorId, meta.name)
    );
  });
}

function workflowConnectorToolDescription(connectorId, name) {
  if (connectorId === "gmail") {
    return "Read Gmail and process email-driven work.";
  }
  return "Use configured " + name + " API tools in this agent.";
}

function workflowCuratedStepActions(actions) {
  const curated = [];
  const used = new Set();
  function add(id, override) {
    if (id.indexOf("gmail.") === 0 && !workflowConnectorConfigured("gmail")) {
      return;
    }
    const action = actions.find(function(item) { return item.id === id; });
    if (!action || used.has(id)) {
      return;
    }
    used.add(id);
    curated.push(Object.assign({}, action, override || {}));
  }
  [
    "trigger.manual",
    "trigger.manual-chat",
    "trigger.schedule",
    "trigger.webhook",
    "email.parse-work-request",
    "coordinator.queue-from-request",
    "agent.delegate",
    "flow.branch",
    "flow.filter",
    "flow.merge",
    "flow.delay",
    "flow.loop",
    "flow.retry",
    "flow.manual-approval",
    "workflow.run-saved",
    "workflow.note",
    "data.extract-json",
    "data.template",
    "http.request",
    "code.run-js",
    "runtime.verify-local-app",
    "browser.capture-page",
    "store.get",
    "notify.dashboard"
  ].forEach(function(id) {
    if (id === "email.parse-work-request") {
      add(id, { label: "Parse email", group: "Data", description: "Extract default and custom variables from email subject and body text." });
      return;
    }
    if (id === "coordinator.queue-from-request") {
      add(id, { label: "Queue coordinator work", group: "AI", description: "Delegate a parsed work request to the project coordinator." });
      return;
    }
    if (id === "trigger.schedule") {
      add(id, { label: "Schedule", description: "Run on an interval, timestamp, or calendar-like cadence." });
      return;
    }
    if (id === "workflow.note") {
      add(id, { label: "Note", group: "Documentation", description: "Add a non-running callout for workflow context or operator guidance." });
      return;
    }
    add(id);
  });
  workflowConfiguredConnectorStepActions(actions).forEach(function(action) {
    add(action.id, action);
  });
  return curated;
}

function workflowConfiguredConnectorStepActions(actions) {
  const connectorIds = typeof workflowOAuthConnectorIds === "function" ? workflowOAuthConnectorIds() : ["gmail"];
  return connectorIds.filter(function(connectorId) {
    return workflowConnectorConfigured(connectorId);
  }).map(function(connectorId) {
    const defaultRole = workflowDefaultConnectorStepRole(connectorId, actions);
    const action = actions.find(function(item) {
      return item.id === defaultRole;
    });
    if (!action) {
      return null;
    }
    const meta = typeof workflowOAuthConnectorMeta === "function" ? workflowOAuthConnectorMeta(connectorId) : { name: titleCase(connectorId) };
    return Object.assign({}, action, {
      label: meta.name,
      group: "Apps",
      description: workflowConnectorStepDescription(connectorId, meta.name, actions)
    });
  }).filter(Boolean);
}

function workflowDefaultConnectorStepRole(connectorId, actions) {
  const preferredRole = connectorId === "gmail" ? "gmail.search-messages" : connectorId + ".api-read";
  if (!Array.isArray(actions) || actions.some(function(action) { return action.id === preferredRole; })) {
    return preferredRole;
  }
  const connectorAction = actions.find(function(action) {
    return String(action.id || "").indexOf(connectorId + ".") === 0;
  });
  return connectorAction ? connectorAction.id : preferredRole;
}

function workflowConnectorStepDescription(connectorId, name, actions) {
  if (connectorId === "gmail") {
    return "Use Gmail in this workflow. Choose search, read, draft, or processed-state behavior in step settings.";
  }
  const hasTrigger = Array.isArray(actions) && actions.some(function(action) {
    return String(action.id || "").indexOf(connectorId + ".") === 0 && action.kind === "trigger";
  });
  return "Use " + name + " in this workflow. Choose " + (hasTrigger ? "a trigger event, read, or request behavior" : "read or request behavior") + " in step settings.";
}

function workflowConnectorConfigured(connectorId) {
  if (typeof workflowOAuthConnectorIds === "function" && workflowOAuthConnectorIds().indexOf(connectorId) >= 0) {
    const config = shellState.settingsCatalogs.oauthAppConfigs && shellState.settingsCatalogs.oauthAppConfigs[connectorId];
    return Boolean(config && config.clientSecretConfigured);
  }
  if (connectorId === "plaid") {
    const config = shellState.settingsCatalogs.plaidAppConfig || {};
    return Boolean(config.appSecretConfigured);
  }
  if (connectorId === "telegram") {
    const config = shellState.settingsCatalogs.connectorSecretConfigs && shellState.settingsCatalogs.connectorSecretConfigs.telegram;
    return Boolean(config && config.status === "present");
  }
  return false;
}

function workflowActionIcon(kind) {
  if (kind === "agent") return "◇";
  if (kind === "trigger") return "↯";
  if (kind === "flow") return "⇄";
  if (kind === "http") return "⇢";
  if (kind === "data") return "⌘";
  if (kind === "code") return "{}";
  if (kind === "storage") return "▣";
  if (kind === "notification") return "◌";
  if (kind === "approval") return "✓";
  return "◈";
}

function workflowActionIconClass(action) {
  const id = String(action.id || "");
  if (id.indexOf("gmail.") === 0) return "fa-solid fa-envelope";
  if (id.indexOf("github.") === 0) return "fa-brands fa-github";
  if (id.indexOf("gitlab.") === 0) return "fa-brands fa-gitlab";
  if (id.indexOf("calendly.") === 0) return "fa-regular fa-calendar-check";
  if (typeof workflowOAuthConnectorIds === "function") {
    const connectorId = String(id || "").split(".")[0];
    if (workflowOAuthConnectorIds().indexOf(connectorId) >= 0) {
      const meta = workflowOAuthConnectorMeta(connectorId);
      return meta.icon || "fa-solid fa-plug";
    }
  }
  if (id === "coordinator.queue-from-request") return "fa-solid fa-route";
  if (id === "trigger.manual") return "fa-solid fa-play";
  if (id === "trigger.schedule") return "fa-solid fa-calendar-days";
  if (id === "trigger.webhook") return "fa-solid fa-link";
  if (id.indexOf("trigger.") === 0) return "fa-solid fa-bolt";
  if (id.indexOf("agent.") === 0 || action.kind === "agent") return "fa-solid fa-robot";
  if (id === "flow.merge") return "fa-solid fa-code-merge";
  if (id === "flow.filter") return "fa-solid fa-filter";
  if (id === "flow.branch") return "fa-solid fa-diamond";
  if (id === "flow.delay") return "fa-solid fa-hourglass-half";
  if (id === "flow.loop") return "fa-solid fa-repeat";
  if (id === "flow.retry") return "fa-solid fa-rotate-right";
  if (id === "flow.manual-approval") return "fa-solid fa-thumbs-up";
  if (id.indexOf("flow.") === 0 || action.kind === "flow") return "fa-solid fa-code-branch";
  if (id === "workflow.note" || action.kind === "documentation") return "fa-regular fa-note-sticky";
  if (action.kind === "approval") return "fa-solid fa-thumbs-up";
  if (action.kind === "http") return "fa-solid fa-arrow-right-arrow-left";
  if (action.kind === "code") return "fa-solid fa-code";
  if (action.kind === "storage") return "fa-solid fa-database";
  if (action.kind === "workflow") return "fa-solid fa-diagram-project";
  if (action.kind === "notification") return "fa-solid fa-bell";
  if (action.kind === "data") return "fa-solid fa-table";
  return "fa-solid fa-puzzle-piece";
}

function workflowActionIconSpec(action) {
  const connectorId = workflowConnectorIdForPrimitiveId(action && action.id);
  if (connectorId) {
    return workflowConnectorIconSpec(connectorId, workflowActionIconClass(action));
  }
  return { icon: workflowActionIconClass(action) };
}

function workflowToolProductSpec(id, label, group, icon, description, detail) {
  const connectorId = workflowConnectorIdForToolProductId(id);
  const spec = connectorId ? workflowConnectorIconSpec(connectorId, icon) : { icon: icon };
  return Object.assign(spec, {
    id: id,
    label: label,
    group: group,
    description: description,
    detail: detail || description || ""
  });
}

function workflowConnectorIdForToolProductId(id) {
  const value = String(id || "");
  if (value.indexOf("tool.") === 0 && typeof workflowOAuthConnectorIds === "function") {
    const connectorId = value.slice(5);
    if (workflowOAuthConnectorIds().indexOf(connectorId) >= 0) {
      return connectorId;
    }
  }
  const map = {
    "tool.gmail": "gmail",
    "tool.google-drive": "google-drive",
    "tool.google-meet": "google-meet",
    "tool.slack": "slack",
    "tool.github": "github",
    "tool.gitlab": "gitlab",
    "tool.calendly": "calendly",
    "tool.jira": "jira",
    "tool.notion": "notion",
    "tool.microsoft-excel": "microsoft-excel",
    "tool.telegram": "telegram",
    "tool.discord": "discord",
    "tool.linear": "linear",
    "tool.microsoft-teams": "microsoft-teams"
  };
  return map[value] || "";
}

function workflowConnectorIdForPrimitiveId(id) {
  const namespace = String(id || "").split(".")[0];
  if (typeof workflowOAuthConnectorIds === "function" && workflowOAuthConnectorIds().indexOf(namespace) >= 0) {
    return namespace;
  }
  const map = {
    gmail: "gmail",
    slack: "slack",
    github: "github",
    gitlab: "gitlab",
    calendly: "calendly",
    "google-drive": "google-drive",
    "google-meet": "google-meet",
    "microsoft-teams": "microsoft-teams",
    "microsoft-excel": "microsoft-excel",
    jira: "jira",
    notion: "notion",
    telegram: "telegram",
    discord: "discord",
    linear: "linear"
  };
  return map[namespace] || "";
}

function workflowConnectorIconSpec(connectorId, fallbackIcon) {
  const entries = typeof connectorCatalogEntries === "function" ? connectorCatalogEntries(shellState.settings.draft || {}) : [];
  const connector = entries.find(function(item) { return item.id === connectorId; }) || {};
  return {
    icon: connector.icon || fallbackIcon || "fa-solid fa-plug",
    iconSrc: connector.iconSrc || "",
    brandClass: connector.brandClass || connectorId || ""
  };
}

function workflowIconHtml(item) {
  const className = "workflow-tool-icon " + escapeAttr(item && item.brandClass ? item.brandClass : "");
  if (item && item.iconSrc) {
    return "<span class='" + className + "'><img src='" + escapeAttr(item.iconSrc) + "' alt='' aria-hidden='true'></span>";
  }
  return "<span class='" + className + "'><i class='" + escapeAttr(item && item.icon ? item.icon : "fa-solid fa-puzzle-piece") + "' aria-hidden='true'></i></span>";
}
`;
