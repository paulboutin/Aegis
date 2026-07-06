export const SHELL_WORKFLOW_NODE_SETTINGS_JS = `
function workflowNodeSettingsHtml(node, options) {
  if (!node) {
    return "<div class='workflow-empty-settings'><h4>Node settings</h4><p>Select a node on the canvas to configure it.</p></div>";
  }
  const includeHeader = !options || options.includeHeader !== false;
  const attachmentId = shellState.settings.workflowBuilder.settingsPanelAttachment || "";
  if (attachmentId && !workflowNodeIsCoordinatorHandoff(node)) {
    return workflowAgentAttachmentSettingsHtml(node, attachmentId);
  }
  const managedRuntimeNode = workflowNodeIsManagedRuntimeTemplateNode(node);
  const agentTabs = node.type === "agent" && !workflowNodeIsCoordinatorHandoff(node) && !managedRuntimeNode ? workflowAgentSettingsTabsHtml(node, "") : "";
  if (node.type === "note" || node.role === "workflow.note") {
    const header = includeHeader
      ? "<header><div><h4>" + escapeHtml(node.label || "Note") + "</h4><p>workflow note</p></div><button type='button' data-workflow-close-settings aria-label='Close node settings'>×</button></header>"
      : "";
    return header + workflowNoteSettingsHtml(node);
  }
  const primitiveFields = workflowPrimitiveSettingsHtml(node);
  const internals = workflowNodeInternalsHtml(node);
  const advanced = workflowNodeAdvancedSettingsHtml(node);
  const validationGuidance = workflowNodeValidationGuidanceHtml(node);
  const connectorOperationNode = workflowNodeUsesConnectorOperationSettings(node);
  const commonFields = node.type === "agent" && !workflowNodeIsCoordinatorHandoff(node)
    ? "<label><span>Name</span><input name='label' data-workflow-node-field='label' value='" + escapeAttr(node.label || "") + "'></label>" +
      "<label><span>Agent role</span><select name='agentRole' data-workflow-node-config-field='agentRole'>" + workflowNodeRoleOptionsHtml(node) + "</select></label>"
    : node.role === "notify.dashboard"
      ? "<label><span>Label</span><input name='label' data-workflow-node-field='label' value='" + escapeAttr(node.label || "") + "'></label>"
    : connectorOperationNode
      ? "<label><span>Label</span><input name='label' data-workflow-node-field='label' value='" + escapeAttr(node.label || "") + "'></label>"
    : "<label><span>Label</span><input name='label' data-workflow-node-field='label' value='" + escapeAttr(node.label || "") + "'></label>" +
      "<label><span>" + (node.type === "trigger" ? "Trigger event" : "Action") + "</span><select name='role' data-workflow-node-field='role'>" + workflowNodeRoleOptionsHtml(node) + "</select></label>";
  const agentRuntimeFields = node.type === "agent" && !workflowNodeIsCoordinatorHandoff(node)
    ? workflowAgentRoleResolutionNoticeHtml(node) +
      "<label><span>Objective</span><textarea data-workflow-node-field='objective' rows='5'>" + escapeHtml(node.objective || "") + "</textarea></label>" +
      "<label><span>Prompt profile</span><select name='promptProfile' data-workflow-node-field='promptProfile'>" + promptProfileOptionsHtml(node.promptProfile || "") + "</select></label>" +
      "<label><span>Provider</span><select name='provider' data-workflow-node-field='provider'>" + providerOptionsHtml(node.provider || "codex") + "</select></label>" +
      "<label><span>Model</span><select name='model' data-workflow-node-field='model'>" + workflowNodeModelOptionsHtml(node.provider || "codex", node.model || "") + "</select></label>" +
      workflowAgentSecuritySettingsHtml(node, managedRuntimeNode)
    : "";
  const testButton = !managedRuntimeNode && workflowNodeCanTestAlone(node)
    ? "<button class='workflow-test-button' type='button' data-workflow-test-selected-node='" + escapeAttr(node.id) + "'" + (shellState.settings.workflowBuilder.testRunning ? " disabled" : "") + ">Test node</button>"
    : "";
  const header = includeHeader
    ? "<header><div><h4>" + escapeHtml(node.label || "Node") + "</h4><p>" + escapeHtml(node.type || "task") + " settings</p></div><button type='button' data-workflow-close-settings aria-label='Close node settings'>×</button></header>"
    : "";
  return header +
    agentTabs +
    "<div data-workflow-node-validation-guidance>" + validationGuidance + "</div>" +
    commonFields +
    agentRuntimeFields +
    primitiveFields +
    internals +
    advanced +
    "<div class='workflow-node-settings-actions'>" + testButton + (workflowNodeSettingsDraftIsManagedRuntimeTemplate() ? "" : "<button class='workflow-remove-button' type='button' data-workflow-remove-node='" + escapeAttr(node.id) + "'>Remove node</button>") + "</div>";
}

function workflowNodeIsCoordinatorHandoff(node) {
  const role = String(node && node.role || "");
  return role === "coordinator.queue-from-request" || role.indexOf("coordinator.") === 0;
}

function workflowNodeIsManagedRuntimeTemplateNode(node) {
  const config = node && node.config ? node.config : {};
  return workflowNodeSettingsDraftIsManagedRuntimeTemplate() || config.managedRuntimeTemplate === true;
}

function workflowNodeSettingsDraftIsManagedRuntimeTemplate() {
  return typeof workflowDraftIsManagedRuntimeTemplate === "function" && workflowDraftIsManagedRuntimeTemplate(shellState.settings.draft);
}

function workflowManagedRuntimeTemplateNodeNoticeHtml(node) {
  const config = node && node.config ? node.config : {};
  const role = config.agentRole || node.role || "agent";
  const stage = config.runtimeStage ? String(config.runtimeStage) : "";
  const tools = workflowManagedRuntimeVisibleToolIds(Array.isArray(node && node.tools) ? node.tools : []);
  const skills = Array.isArray(config.skillIds) ? config.skillIds : [];
  const systemTools = workflowManagedRuntimeVisibleToolIds(Array.isArray(config.systemToolAllowlist) ? config.systemToolAllowlist : []);
  const policy = config.lockedPolicyClass || node.approvalPolicyClass || "current project settings";
  return "<section class='workflow-agent-settings workflow-runtime-template-note'>" +
    "<h4>Project workflow role</h4>" +
    "<p>" + escapeHtml(role + (stage ? " · " + stage : "")) + "</p>" +
    "<dl class='workflow-runtime-template-facts'>" +
      "<div><dt>Access</dt><dd>" + escapeHtml(workflowFriendlyToolListLabel(tools)) + "</dd></div>" +
      "<div><dt>Skills</dt><dd>" + escapeHtml(workflowManagedRuntimeTemplateListLabel(skills)) + "</dd></div>" +
      "<div><dt>Policy</dt><dd>" + escapeHtml(policy) + "</dd></div>" +
      (systemTools.length ? "<div><dt>Boundary</dt><dd>" + escapeHtml(workflowFriendlyToolListLabel(systemTools)) + "</dd></div>" : "") +
    "</dl>" +
    "<small>Editable fields save on this project workflow template for new coordinator runs. Security, approval, verifier, and repo-write gates stay read-only here and resolve from project settings.</small>" +
  "</section>";
}

function workflowAgentSecuritySettingsHtml(node, managedRuntimeNode) {
  if (managedRuntimeNode) {
    return workflowManagedRuntimeTemplateNodeNoticeHtml(node);
  }
  const role = workflowAgentConfiguredRole(node);
  const config = node && node.config ? node.config : {};
  const profile = workflowAgentProfileById(config.agentProfileId) || workflowAgentProfileForRole(role);
  if (!profile) {
    return "<label><span>Approval policy</span><select name='approvalPolicyClass' data-workflow-node-field='approvalPolicyClass'>" + simpleOptionsHtml([""].concat(policyClassOptions()), node.approvalPolicyClass || "", "none") + "</select></label>";
  }
  const tools = workflowManagedRuntimeVisibleToolIds(Array.isArray(profile.toolAllowlist) ? profile.toolAllowlist : []);
  const skills = Array.isArray(profile.skillIds) ? profile.skillIds : [];
  const allowedPolicies = Array.isArray(profile.allowedPolicyClasses) ? profile.allowedPolicyClasses : [];
  return "<section class='workflow-agent-settings workflow-runtime-template-note workflow-agent-security-profile'>" +
    "<h4>Security profile</h4>" +
    "<p>" + escapeHtml(profile.label || titleCase(role || "Agent")) + "</p>" +
    "<dl class='workflow-runtime-template-facts'>" +
      "<div><dt>Policy</dt><dd>" + escapeHtml(profile.approvalPolicyClass || node.approvalPolicyClass || "current project settings") + "</dd></div>" +
      "<div><dt>Allowed</dt><dd>" + escapeHtml(workflowManagedRuntimeTemplateListLabel(allowedPolicies)) + "</dd></div>" +
      "<div><dt>Access</dt><dd>" + escapeHtml(workflowFriendlyToolListLabel(tools)) + "</dd></div>" +
      "<div><dt>Skills</dt><dd>" + escapeHtml(workflowManagedRuntimeTemplateListLabel(skills)) + "</dd></div>" +
    "</dl>" +
    "<button type='button' class='workflow-note-link' data-settings-card-id='agents'>Open Agents</button>" +
  "</section>";
}

function workflowManagedRuntimeTemplateListLabel(values) {
  const list = (Array.isArray(values) ? values : []).map(function(value) {
    return String(value || "").trim();
  }).filter(Boolean);
  return list.length ? list.join(", ") : "none";
}

function workflowManagedRuntimeVisibleToolIds(values) {
  return (Array.isArray(values) ? values : []).filter(function(value) {
    return String(value || "") !== "model:generate";
  });
}

function workflowFriendlyToolListLabel(values) {
  const tools = workflowManagedRuntimeVisibleToolIds(Array.isArray(values) ? values : []);
  const groups = [];
  function add(label, matcher) {
    if (groups.indexOf(label) >= 0) {
      return;
    }
    if (tools.some(matcher)) {
      groups.push(label);
    }
  }
  add("Project files", function(tool) {
    const id = String(tool || "");
    return id === "filesystem:read" || id === "repo.list-files" || id === "repo.read-text" || id === "repo.diff" || id === "repo:read";
  });
  add("Run workspace", function(tool) {
    const id = String(tool || "");
    return id === "workspace-write" || id === "filesystem:workspace-write" || id === "artifact.write" || id === "artifact.append";
  });
  add("Checks", function(tool) {
    const id = String(tool || "");
    return id === "verifier:command" || id === "repo.run-check" || id === "repo:check" || id === "code.lint" || id === "code.security-scan" || id === "code.format";
  });
  add("Developer actions", function(tool) {
    const id = String(tool || "");
    return id.indexOf("code.") === 0 || id === "repo.write" || id === "repo:write" || id === "code.generate-patch";
  });
  add("Browser", function(tool) {
    const id = String(tool || "");
    return id.indexOf("browser:") === 0 || id === "browser.capture-page";
  });
  add("Visual analysis", function(tool) {
    const id = String(tool || "");
    return id === "vision:analyze" || id === "research.analyze-visual";
  });
  add("Notifications", function(tool) {
    return String(tool || "").indexOf("notify.") === 0;
  });
  add("Coordinator handoff", function(tool) {
    return String(tool || "").indexOf("coordinator.") === 0;
  });
  add("Apps", function(tool) {
    const id = String(tool || "");
    return id.indexOf("gmail.") === 0 || id.indexOf(".api-") > 0;
  });
  if (groups.length > 0) {
    return groups.join(", ");
  }
  return tools.length ? tools.map(workflowFriendlyToolTokenLabel).join(", ") : "none";
}

function workflowFriendlyToolTokenLabel(value) {
  return titleCase(String(value || "").replace(/^[a-z]+[:.]/, "").replace(/[-_.:]+/g, " "));
}

function workflowNodeUsesConnectorOperationSettings(node) {
  const role = String(node && node.role || "");
  return role.indexOf("gmail.") === 0 || Boolean(typeof workflowOAuthApiConnectorIdForRole === "function" && workflowOAuthApiConnectorIdForRole(role));
}

function workflowAgentAttachmentSettingsHtml(node, attachmentId) {
  if (!node || node.type !== "agent") {
    return "<section class='workflow-agent-settings'><h4>Settings</h4><p>Select an agent attachment to configure it.</p></section>";
  }
  const tabs = workflowAgentSettingsTabsHtml(node, attachmentId);
  if (attachmentId === "tools") {
    return tabs + workflowAgentToolsMenuHtml(node);
  }
  if (attachmentId === "memory") {
    return tabs + "<section class='workflow-agent-settings'>" +
        "<label><span>Memory</span><select data-workflow-node-field='memory'>" + simpleOptionsHtml(workflowMemoryOptions(), workflowNormalizedAgentMemory(node.memory)) + "</select></label>" +
      "</section>";
  }
  if (attachmentId === "output") {
    return tabs + workflowAgentOutputSubpanelHeaderHtml(node) + "<section class='workflow-agent-settings'>" +
        "<label><span>Output formatter</span><select data-workflow-node-field='outputFormatter'>" + workflowOutputFormatterOptionsHtml(node.outputFormatter || "Structured JSON") + "</select></label>" +
        workflowAgentStructuredOutputSettingsHtml(node) +
      "</section>";
  }
  const product = workflowAgentToolProductById(node, attachmentId);
  if (!product) {
    return tabs + "<section class='workflow-agent-settings'><h4>Tool not available</h4><p>Add this tool from the Tools connector before configuring it.</p></section>" +
      "<div class='workflow-node-settings-actions'><button class='settings-secondary-button' type='button' data-workflow-agent-port-node='" + escapeAttr(node.id) + "' data-workflow-agent-port='tools'><i class='fa-solid fa-screwdriver-wrench' aria-hidden='true'></i> Choose tool</button></div>";
  }
  if (attachmentId === "tool.gmail") {
    return tabs + workflowAgentToolSubpanelHeaderHtml(node, product) + workflowAgentGmailToolSettingsHtml(node);
  }
  const oauthToolConnectorId = workflowOAuthToolConnectorIdForAttachment(attachmentId);
  if (oauthToolConnectorId) {
    return tabs + workflowAgentToolSubpanelHeaderHtml(node, product) + workflowAgentOAuthToolSettingsHtml(node, oauthToolConnectorId);
  }
  if (attachmentId === "tool.email-parser") {
    return tabs + workflowAgentToolSubpanelHeaderHtml(node, product) + workflowEmailWorkRequestFormatSettingsHtml(node);
  }
  if (attachmentId === "tool.coordinator") {
    return tabs + workflowAgentToolSubpanelHeaderHtml(node, product) + workflowAgentCoordinatorToolSettingsHtml(node);
  }
  if (attachmentId === "tool.notify") {
    return tabs + workflowAgentToolSubpanelHeaderHtml(node, product) + workflowAgentNotificationToolSettingsHtml(node);
  }
  if (attachmentId === "tool.browser") {
    return tabs + workflowAgentToolSubpanelHeaderHtml(node, product) + workflowAgentBrowserToolSettingsHtml(node);
  }
  if (attachmentId === "tool.vision") {
    return tabs + workflowAgentToolSubpanelHeaderHtml(node, product) + workflowAgentVisionToolSettingsHtml(node);
  }
  if (attachmentId === "tool.filesystem") {
    return tabs + workflowAgentToolSubpanelHeaderHtml(node, product) + workflowAgentFilesystemToolSettingsHtml(node);
  }
  if (attachmentId === "tool.workspace") {
    return tabs + workflowAgentToolSubpanelHeaderHtml(node, product) + workflowAgentWorkspaceToolSettingsHtml(node);
  }
  if (attachmentId === "tool.verifier") {
    return tabs + workflowAgentToolSubpanelHeaderHtml(node, product) + workflowAgentVerifierToolSettingsHtml(node);
  }
  if (attachmentId === "tool.code") {
    return tabs + workflowAgentToolSubpanelHeaderHtml(node, product) + workflowAgentCodeToolSettingsHtml(node);
  }
  return tabs + workflowAgentToolSubpanelHeaderHtml(node, product) + "<section class='workflow-agent-settings'>" +
      "<p>" + escapeHtml(product.detail || "Configured for this workflow agent.") + "</p>" +
    "</section>";
}

function workflowAgentSettingsTabsHtml(node, activeAttachmentId) {
  const products = workflowAgentToolProducts(node);
  const toolsActive = activeAttachmentId === "tools" || String(activeAttachmentId || "").indexOf("tool.") === 0;
  const items = [
    { id: "", label: "Agent", icon: "fa-solid fa-robot", action: "attachment" },
    { id: "memory", label: "Memory", icon: "fa-solid fa-brain", action: "attachment" },
    { id: "tools", label: "Access", icon: "fa-solid fa-screwdriver-wrench", action: "attachment" },
    { id: "output", label: "Output", icon: "fa-solid fa-file-export", action: "attachment" }
  ];
  const buttons = items.map(function(item) {
    const active = item.id === "tools" ? toolsActive : activeAttachmentId === item.id || (!activeAttachmentId && item.id === "");
    const attrs = "data-workflow-agent-attachment-node='" + escapeAttr(node.id) + "' data-workflow-agent-attachment='" + escapeAttr(item.id) + "'";
    const toolsClass = item.id === "tools" ? " workflow-agent-tools-trigger" : "";
    return "<button type='button' class='" + (active ? "active" : "") + toolsClass + "' role='tab' aria-selected='" + (active ? "true" : "false") + "' " + attrs + " title='" + escapeAttr(item.label) + "'><i class='" + escapeAttr(item.icon) + "' aria-hidden='true'></i><span>" + escapeHtml(item.label) + "</span></button>";
  }).join("");
  return "<div class='workflow-agent-settings-tabs" + (activeAttachmentId === "tools" ? " tools-open" : "") + "' role='tablist' aria-label='Agent settings sections'>" +
    buttons +
    workflowAgentToolsDropdownHtml(node, products) +
  "</div>";
}

function workflowAgentToolsMenuHtml(node) {
  return "<section class='workflow-agent-settings workflow-agent-tools-menu'>" +
      "<h4>Access & Tools</h4>" +
      "<p class='workflow-action-empty'>Choose a capability or tool, then configure its behavior here. Standard defaults are prefilled.</p>" +
    "</section>" +
    "<div class='workflow-node-settings-actions'><button class='settings-secondary-button' type='button' data-workflow-agent-port-node='" + escapeAttr(node.id) + "' data-workflow-agent-port='tools'><i class='fa-solid fa-screwdriver-wrench' aria-hidden='true'></i> Change access</button></div>";
}

function workflowAgentToolsDropdownHtml(node, products) {
  const rows = products.length
    ? products.map(function(product) {
      return "<button type='button' data-workflow-agent-attachment-node='" + escapeAttr(node.id) + "' data-workflow-agent-attachment='" + escapeAttr(product.id) + "'>" +
        workflowIconHtml(product) + "<b>" + escapeHtml(product.label) + "</b>" +
      "</button>";
    }).join("")
    : "<button type='button' class='add' data-workflow-agent-port-node='" + escapeAttr(node.id) + "' data-workflow-agent-port='tools'><span><i class='fa-solid fa-plus' aria-hidden='true'></i></span><b>Add</b></button>";
  return "<div class='workflow-agent-tool-menu-popover' role='menu'><div class='workflow-agent-tool-menu-list'>" + rows + "</div></div>";
}

function workflowAgentToolSubpanelHeaderHtml(node, product) {
  return "<header class='workflow-agent-tool-subheader'>" +
    workflowIconHtml(product || { icon: "fa-solid fa-screwdriver-wrench" }) +
    "<div><h4>" + escapeHtml(product.label || "Tool") + "</h4><p>" + escapeHtml(product.detail || "Tool settings") + "</p></div>" +
    "<button class='settings-secondary-button workflow-agent-tool-change-button' type='button' data-workflow-agent-port-node='" + escapeAttr(node.id) + "' data-workflow-agent-port='tools'><i class='fa-solid fa-screwdriver-wrench' aria-hidden='true'></i> Change</button>" +
  "</header>";
}

function workflowAgentOutputSubpanelHeaderHtml(node) {
  const formatterLabel = workflowOutputFormatterLabel(node.outputFormatter || "Structured JSON");
  return "<header class='workflow-agent-tool-subheader workflow-agent-output-subheader'>" +
    "<span class='workflow-tool-icon'><i class='fa-solid fa-file-export' aria-hidden='true'></i></span>" +
    "<div><h4>" + escapeHtml(formatterLabel) + "</h4></div>" +
  "</header>";
}

function workflowAgentToolProductById(node, productId) {
  return workflowAgentToolProducts(node).find(function(product) {
    return product.id === productId;
  }) || null;
}

function workflowAgentConfiguredRole(node) {
  const config = node && node.config ? node.config : {};
  return config.agentRole || (node && node.role && node.role !== "agent.delegate" ? String(node.role).replace(/^agent\\./, "") : "workflow-agent");
}

function workflowAgentStructuredOutputSettingsHtml(node) {
  const config = node.config || {};
  if (!workflowAgentUsesStructuredOutput(node)) {
    return "<label><span>Output contract</span><textarea readonly rows='4'>" + escapeHtml(workflowNodeOutputContract(node) || "No fixed output contract for this generic agent.") + "</textarea></label>";
  }
  const sample = workflowAgentOutputJsonSampleValue(config);
  return "<label><span>Expected JSON object</span><textarea data-workflow-node-config-field='outputJsonSample' rows='8' placeholder='{&quot;projectName&quot;:&quot;Project name&quot;,&quot;bodyText&quot;:&quot;Full email body&quot;}'>" + escapeHtml(sample) + "</textarea><small>These fields become selectable variables for downstream mapping. The agent should return this JSON shape.</small></label>" +
    workflowOutputVariablesListHtml(workflowOutputVariablesForNode(node), "Available output variables");
}

function workflowAgentCoordinatorToolSettingsHtml(node) {
  return workflowCoordinatorToolSettingsHtml(node, workflowOutputVariablesForNode(node), {
    mappingFields: ["projectNamePath", "requestPath"],
    projectNameFallbacks: ["projectName", "fields.projectName"],
    requestFallbacks: ["request", "fields.request"],
    workflowTemplateField: "defaultWorkflowTemplate",
    workflowTemplateHint: "Default coordinator workflow if the email or agent output does not provide workflowTemplateId.",
    variablesLabel: "Available variables"
  });
}

function workflowAgentNotificationToolSettingsHtml(node) {
  return workflowDashboardNotificationSettingsHtml(node, {
    heading: "Dashboard notification",
    description: "Defaults used when this agent creates dashboard notifications.",
    variables: workflowOutputVariablesForNode(node),
    variablesLabel: "Available agent output variables"
  });
}

function workflowAgentBrowserToolSettingsHtml(node) {
  const config = node.config || {};
  return "<section class='workflow-agent-settings workflow-agent-browser-tool-settings'>" +
    "<label><span>Browser use</span><select data-workflow-node-config-field='browserUse'>" + workflowPrimitiveSettingOptionsHtml([
      { value: "capture-evidence", label: "Capture page evidence" },
      { value: "interactive-qa", label: "Interactive QA checks" },
      { value: "inspect-only", label: "Inspect without interaction" }
    ], config.browserUse || "capture-evidence") + "</select><small>Capture page evidence is enough for most QA workflows.</small></label>" +
    "<label><span>Start page</span><input data-workflow-node-config-field='browserStartUrl' value='" + escapeAttr(config.browserStartUrl || "") + "' placeholder='Use request or upstream URL'><small>Leave blank when the coordinator or upstream step provides the URL.</small></label>" +
    "<label><span>Viewport</span><select data-workflow-node-config-field='browserViewport'>" + workflowPrimitiveSettingOptionsHtml([
      { value: "desktop", label: "Desktop" },
      { value: "mobile", label: "Mobile" },
      { value: "desktop-and-mobile", label: "Desktop and mobile" }
    ], config.browserViewport || "desktop") + "</select></label>" +
    "<label class='settings-toggle-row'><span><strong>Save screenshots as evidence</strong><small>Recommended when browser output will be reviewed by another agent.</small></span><input type='checkbox' data-workflow-node-config-field='browserCaptureScreenshots'" + (config.browserCaptureScreenshots === false ? "" : " checked") + "></label>" +
    workflowAdvancedSettingsDetailsHtml(
      "<label><span>Network evidence</span><select data-workflow-node-config-field='browserNetworkEvidence'>" + workflowPrimitiveSettingOptionsHtml([
        { value: "errors-only", label: "Errors only" },
        { value: "summary", label: "Summary" },
        { value: "off", label: "Off" }
      ], config.browserNetworkEvidence || "errors-only") + "</select></label>" +
      "<label><span>Timeout</span><select data-workflow-node-config-field='browserTimeoutSeconds'>" + workflowPrimitiveSettingOptionsHtml([
        { value: "30", label: "30 seconds" },
        { value: "60", label: "1 minute" },
        { value: "120", label: "2 minutes" }
      ], config.browserTimeoutSeconds || "60") + "</select></label>" +
      workflowRawToolTokensHtml(node, "Browser tokens", workflowToolPresetIdsForSettings("tool.browser"))
    ) +
  "</section>";
}

function workflowAgentVisionToolSettingsHtml(node) {
  const config = node.config || {};
  const modelWarning = workflowModelLooksVisionCapable(node.provider || "codex", node.model || "")
    ? ""
    : "<div class='workflow-settings-note workflow-mapping-warning'><strong>Vision-capable model needed</strong><small>Use a model profile that can inspect images when this tool analyzes screenshots or image artifacts.</small></div>";
  return "<section class='workflow-agent-settings workflow-agent-vision-tool-settings'>" +
    modelWarning +
    "<label><span>Visual input</span><select data-workflow-node-config-field='visionInputSource'>" + workflowPrimitiveSettingOptionsHtml([
      { value: "screenshots-and-images", label: "Screenshots and image artifacts" },
      { value: "screenshots", label: "Screenshots only" },
      { value: "image-artifacts", label: "Image artifacts only" }
    ], config.visionInputSource || "screenshots-and-images") + "</select></label>" +
    "<label><span>Review focus</span><select data-workflow-node-config-field='visionReviewFocus'>" + workflowPrimitiveSettingOptionsHtml([
      { value: "ui-quality", label: "UI quality" },
      { value: "visual-regression", label: "Visual regression" },
      { value: "accessibility", label: "Accessibility" },
      { value: "general", label: "General visual review" }
    ], config.visionReviewFocus || "ui-quality") + "</select></label>" +
    workflowAdvancedSettingsDetailsHtml(
      "<label><span>Max images</span><select data-workflow-node-config-field='visionMaxImages'>" + workflowPrimitiveSettingOptionsHtml([
        { value: "4", label: "4 images" },
        { value: "8", label: "8 images" },
        { value: "12", label: "12 images" }
      ], config.visionMaxImages || "8") + "</select></label>" +
      workflowRawToolTokensHtml(node, "Visual analysis tokens", workflowToolPresetIdsForSettings("tool.vision"))
    ) +
  "</section>";
}

function workflowAgentFilesystemToolSettingsHtml(node) {
  const config = node.config || {};
  return "<section class='workflow-agent-settings workflow-agent-filesystem-tool-settings'>" +
    "<label><span>Project file access</span><select data-workflow-node-config-field='projectFileAccess'>" + workflowPrimitiveSettingOptionsHtml([
      { value: "read-project", label: "Read project files" },
      { value: "read-selected", label: "Read selected paths" },
      { value: "none", label: "No project file access" }
    ], config.projectFileAccess || "read-project") + "</select><small>This controls what file-reading tools are intended to inspect; role policy still enforces final access.</small></label>" +
    "<label><span>File search scope</span><select data-workflow-node-config-field='projectFileScope'>" + workflowPrimitiveSettingOptionsHtml([
      { value: "relevant", label: "Relevant project files" },
      { value: "entire-project", label: "Entire project" },
      { value: "selected-paths", label: "Selected paths only" }
    ], config.projectFileScope || "relevant") + "</select></label>" +
    workflowAdvancedSettingsDetailsHtml(
      "<label><span>Include paths</span><textarea data-workflow-node-config-field='projectFileIncludePaths' rows='3' placeholder='src, tests'>" + escapeHtml(config.projectFileIncludePaths || "") + "</textarea><small>Optional comma- or line-separated paths.</small></label>" +
      "<label><span>Exclude paths</span><textarea data-workflow-node-config-field='projectFileExcludePaths' rows='3' placeholder='node_modules, dist'>" + escapeHtml(config.projectFileExcludePaths || "") + "</textarea></label>" +
      workflowRawToolTokensHtml(node, "Project file tokens", workflowToolPresetIdsForSettings("tool.filesystem"))
    ) +
  "</section>";
}

function workflowAgentWorkspaceToolSettingsHtml(node) {
  const config = node.config || {};
  return "<section class='workflow-agent-settings workflow-agent-workspace-tool-settings'>" +
    "<label><span>Workspace</span><select data-workflow-node-config-field='workspaceMode'>" + workflowPrimitiveSettingOptionsHtml([
      { value: "isolated-run", label: "Isolated per workflow run" },
      { value: "project-session", label: "Project session workspace" }
    ], config.workspaceMode || "isolated-run") + "</select><small>Every workflow run has a workspace; this setting controls how the agent writes outputs into it.</small></label>" +
    "<label><span>Allowed outputs</span><select data-workflow-node-config-field='workspaceOutputMode'>" + workflowPrimitiveSettingOptionsHtml([
      { value: "reports-and-proposals", label: "Reports and proposed changes" },
      { value: "reports-only", label: "Reports only" },
      { value: "artifacts", label: "Artifacts only" }
    ], config.workspaceOutputMode || "reports-and-proposals") + "</select></label>" +
    "<label class='settings-toggle-row'><span><strong>Require concrete evidence</strong><small>Agent must produce artifacts or patch evidence before it can mark work complete.</small></span><input type='checkbox' data-workflow-node-config-field='workspaceRequireEvidence'" + (config.workspaceRequireEvidence === false ? "" : " checked") + "></label>" +
    workflowAdvancedSettingsDetailsHtml(
      "<label><span>Artifact folder</span><input data-workflow-node-config-field='workspaceArtifactFolder' value='" + escapeAttr(config.workspaceArtifactFolder || "") + "' placeholder='Auto by role'></label>" +
      workflowRawToolTokensHtml(node, "Workspace tokens", workflowToolPresetIdsForSettings("tool.workspace"))
    ) +
  "</section>";
}

function workflowAgentVerifierToolSettingsHtml(node) {
  const config = node.config || {};
  return "<section class='workflow-agent-settings workflow-agent-verifier-tool-settings'>" +
    "<label><span>Check plan</span><select data-workflow-node-config-field='verificationPlan'>" + workflowPrimitiveSettingOptionsHtml([
      { value: "project-default", label: "Use project verifier" },
      { value: "build-and-tests", label: "Build and tests" },
      { value: "lint-and-types", label: "Lint and type checks" },
      { value: "security-scan", label: "Security scan" },
      { value: "custom-command", label: "Custom command" }
    ], config.verificationPlan || "project-default") + "</select></label>" +
    "<label><span>Failure handling</span><select data-workflow-node-config-field='verificationFailureMode'>" + workflowPrimitiveSettingOptionsHtml([
      { value: "route-to-repair", label: "Route to repair" },
      { value: "fail-workflow", label: "Fail workflow" },
      { value: "warn-only", label: "Warn only" }
    ], config.verificationFailureMode || "route-to-repair") + "</select></label>" +
    "<label class='settings-toggle-row'><span><strong>Attach command output</strong><small>Keep verifier evidence available to downstream agents and the coordinator.</small></span><input type='checkbox' data-workflow-node-config-field='verificationAttachOutput'" + (config.verificationAttachOutput === false ? "" : " checked") + "></label>" +
    workflowAdvancedSettingsDetailsHtml(
      "<label><span>Custom command</span><input data-workflow-node-config-field='verificationCommand' value='" + escapeAttr(config.verificationCommand || "") + "' placeholder='npm test'><small>Only used when Check plan is Custom command or project settings allow overrides.</small></label>" +
      "<label><span>Working directory</span><input data-workflow-node-config-field='verificationCwd' value='" + escapeAttr(config.verificationCwd || "") + "' placeholder='Project root'></label>" +
      workflowRawToolTokensHtml(node, "Check tokens", workflowToolPresetIdsForSettings("tool.verifier"))
    ) +
  "</section>";
}

function workflowAgentCodeToolSettingsHtml(node) {
  const config = node.config || {};
  return "<section class='workflow-agent-settings workflow-agent-code-tool-settings'>" +
    "<label><span>Code action</span><select data-workflow-node-config-field='codeActionMode'>" + workflowPrimitiveSettingOptionsHtml([
      { value: "propose-patches", label: "Propose patches" },
      { value: "inspect-and-check", label: "Inspect and run checks" },
      { value: "scripts-in-sandbox", label: "Run scripts in sandbox" }
    ], config.codeActionMode || "propose-patches") + "</select></label>" +
    "<label><span>Patch handling</span><select data-workflow-node-config-field='patchHandling'>" + workflowPrimitiveSettingOptionsHtml([
      { value: "proposal-only", label: "Proposal only" },
      { value: "request-approval", label: "Request approval before apply" },
      { value: "disabled", label: "No patches" }
    ], config.patchHandling || "proposal-only") + "</select></label>" +
    "<label class='settings-toggle-row'><span><strong>Validate generated patches</strong><small>Run available checks before repo-write approval is requested.</small></span><input type='checkbox' data-workflow-node-config-field='patchValidationRequired'" + (config.patchValidationRequired === false ? "" : " checked") + "></label>" +
    workflowAdvancedSettingsDetailsHtml(
      "<label><span>Preferred language</span><select data-workflow-node-config-field='codeLanguageHint'>" + workflowPrimitiveSettingOptionsHtml([
        { value: "", label: "Auto" },
        { value: "javascript", label: "JavaScript / TypeScript" },
        { value: "python", label: "Python" },
        { value: "shell", label: "Shell" }
      ], config.codeLanguageHint || "") + "</select></label>" +
      workflowRawToolTokensHtml(node, "Developer action tokens", workflowToolPresetIdsForSettings("tool.code"))
    ) +
  "</section>";
}

function workflowRawToolTokensHtml(node, label, tokens) {
  const selected = Array.isArray(node && node.tools) ? node.tools : String(node && node.tools || "").split(/[,\\s]+/).filter(Boolean);
  const relevant = selected.filter(function(tool) {
    return (tokens || []).indexOf(tool) >= 0;
  });
  return "<label><span>" + escapeHtml(label || "Tool tokens") + "</span><textarea readonly rows='3'>" + escapeHtml(relevant.length ? relevant.join("\\n") : (tokens || []).join("\\n")) + "</textarea><small>Backend allowlist tokens are shown for diagnostics only.</small></label>";
}

function workflowToolPresetIdsForSettings(optionId) {
  const presets = {
    "tool.code": ["code.run-js", "repo.run-check", "code.generate-patch"],
    "tool.filesystem": ["repo.list-files", "repo.read-text", "repo.diff", "artifact.read"],
    "tool.workspace": ["artifact.write", "artifact.append", "code.generate-patch"],
    "tool.verifier": ["repo.run-check", "code.run-js", "code.run-python", "code.format", "code.lint", "code.security-scan"],
    "tool.browser": ["browser.capture-page"],
    "tool.vision": ["research.analyze-visual"]
  };
  return presets[optionId] || [];
}

function workflowModelLooksVisionCapable(provider, model) {
  const text = String(provider || "") + " " + String(model || "");
  const normalized = text.toLowerCase();
  if (!String(model || "").trim()) {
    return false;
  }
  return normalized.indexOf("vision") >= 0 || normalized.indexOf("gpt-4o") >= 0 || normalized.indexOf("gpt-5") >= 0 || normalized.indexOf("gemini") >= 0 || normalized.indexOf("claude") >= 0;
}

function workflowCoordinatorToolSettingsHtml(node, variables, options) {
  node.config = node.config || {};
  const config = node.config;
  const settings = options || {};
  const projectVariables = workflowCoordinatorProjectOptions(variables);
  const projectNamePath = workflowPreferredMappingPath(variables, config.projectNamePath, settings.projectNameFallbacks || ["projectName", "fields.projectName"], "");
  const requestPath = workflowPreferredMappingPath(variables, config.requestPath, settings.requestFallbacks || ["request", "bodyText", "fields.request"], "");
  workflowAdoptPreferredMappingPath(config, "projectNamePath", projectNamePath, projectVariables);
  workflowAdoptPreferredMappingPath(config, "requestPath", requestPath, variables);
  const mappingFields = settings.mappingFields || ["projectNamePath", "requestPath"];
  const workflowTemplateField = settings.workflowTemplateField || "workflowTemplate";
  const workflowTemplateValue = config[workflowTemplateField] || (workflowTemplateField === "workflowTemplate" ? config.defaultWorkflowTemplate : config.workflowTemplate) || "";
  const workflowTemplateHint = settings.workflowTemplateHint || "Coordinator workflow to queue. Leave blank only when upstream output provides workflowTemplateId.";
  const variablesLabel = settings.variablesLabel || "Available variables";
  return "<section class='workflow-agent-settings workflow-coordinator-queue-settings'>" +
    "<div class='workflow-coordinator-intake-form'><h4>Coordinator Intake Form</h4>" +
      workflowMappingWarningsHtml(workflowCoordinatorMappingIssues(variables, config, mappingFields)) +
      workflowVariableComboFieldHtml("Project name", "projectNamePath", config.projectNamePath || projectNamePath, projectVariables, "Choose an output variable or type a literal project name.") +
      workflowCoordinatorMappingFieldGuidanceHtml("Project name", config.projectNamePath || projectNamePath, projectVariables, { required: false, dynamic: "Project name will come from the selected upstream value.", literal: "Project name will use this literal value.", missing: "Project name is optional, but adding one makes queued coordinator work easier to identify." }) +
      workflowVariableComboFieldHtml("Request", "requestPath", config.requestPath || requestPath, variables, "Choose an output variable or type a literal work request.") +
      workflowCoordinatorMappingFieldGuidanceHtml("Request", config.requestPath || requestPath, variables, { required: true, dynamic: "Request will come from the selected upstream value.", literal: "Request will use this literal value.", missing: "Choose an upstream request field or type a literal request for the coordinator." }) +
      workflowTemplateSelectFieldHtml("Workflow template", workflowTemplateField, workflowTemplateValue, workflowTemplateHint) +
      workflowCoordinatorTemplateGuidanceHtml(workflowTemplateValue, variables) +
      workflowActiveCoordinatorProfileHtml() +
      workflowOutputVariablesListHtml(variables, variablesLabel) +
    "</div>" +
    "<label class='settings-toggle-row'><span><strong>Request repo-write approval</strong><small>Coordinator work can ask for write approval when needed.</small></span><input type='checkbox' data-workflow-node-config-field='requestExternalWrite'" + (config.requestExternalWrite ? " checked" : "") + "></label>" +
    workflowAdvancedSettingsDetailsHtml(
      "<label class='settings-toggle-row'><span><strong>Auto-apply trusted repo writes</strong><small>Only auto-approve repo-write requests when the email sender is explicitly mapped to the requested project.</small></span><input type='checkbox' data-workflow-node-config-field='autoApplyRepoWrite'" + (config.autoApplyRepoWrite ? " checked" : "") + "></label>" +
      workflowTrustedRepoWriteAccessEditorHtml(node, config) +
      "<label><span>" + workflowInlineHelpLabelHtml("Max auto-applied files", "Auto-apply safety limits", "Caps the number of files that can be approved automatically. If a trusted request exceeds this limit, it still queues normally but waits for manual approval.") + "</span><input type='number' min='1' data-workflow-node-config-field='maxAutoApplyFiles' value='" + escapeAttr(config.maxAutoApplyFiles || "5") + "'></label>" +
      "<label><span>" + workflowInlineHelpLabelHtml("Max auto-applied bytes", "Auto-apply safety limits", "Caps total changed content size for automatic approval. If a trusted request exceeds this limit, it still queues normally but waits for manual approval.") + "</span><input type='number' min='1' data-workflow-node-config-field='maxAutoApplyBytes' value='" + escapeAttr(config.maxAutoApplyBytes || "50000") + "'></label>" +
      workflowRawNodeJsonFieldHtml(node)
    ) +
  "</section>";
}

function workflowAdoptPreferredMappingPath(config, field, preferred, variables) {
  if (!config || !field) {
    return;
  }
  const current = String(config[field] || "").trim();
  const replacement = String(preferred || "").trim();
  if (!current || !replacement || current === replacement) {
    return;
  }
  const paths = workflowUniqueVariables(Array.isArray(variables) ? variables : []).map(function(variable) {
    return variable.path;
  });
  if (paths.indexOf(current) >= 0 || paths.indexOf(replacement) < 0) {
    return;
  }
  if (workflowMappingValueIsVariableLike(current)) {
    config[field] = replacement;
  }
}

function workflowInlineHelpLabelHtml(label, title, body) {
  return escapeHtml(label) + " <button class='workflow-info-button' type='button' data-workflow-help-title='" + escapeAttr(title) + "' data-workflow-help-body='" + escapeAttr(body) + "' aria-label='About " + escapeAttr(label) + "'><i class='fa-solid fa-info' aria-hidden='true'></i></button>";
}

function workflowTrustedRepoWriteAccessEditorHtml(node, config) {
  const value = workflowTrustedRepoWriteAccessValue(config);
  const rows = workflowTrustedRepoWriteAccessRows(value);
  return "<div class='workflow-trusted-access-control'>" +
    "<label><span>" + workflowInlineHelpLabelHtml("Trusted sender/project access", "Trusted sender/project access", "Map each approved sender to the project names they are allowed to request repo writes for. The sender must match the Gmail From address and the requested project must be selected on that sender row.") + "</span>" +
      "<input type='hidden' data-workflow-node-config-field='trustedRepoWriteAccess' value='" + escapeAttr(value) + "'>" +
    "</label>" +
    "<div class='workflow-trusted-access-preview'>" + (rows.length ? rows.map(workflowTrustedAccessPreviewRowHtml).join("") : "<p>No trusted sender access configured.</p>") + "</div>" +
    "<button class='settings-secondary-button' type='button' data-workflow-trusted-access-open='" + escapeAttr(node.id) + "'><i class='fa-solid fa-user-shield' aria-hidden='true'></i> Edit access</button>" +
  "</div>";
}

function workflowTrustedAccessPreviewRowHtml(row) {
  const projects = workflowTrustedAccessProjectNames(row.projects || []);
  const title = (row.sender || "") + " -> " + projects.join(" · ");
  return "<span title='" + escapeAttr(title) + "'><b>" + escapeHtml(row.sender) + "</b><i class='fa-solid fa-arrow-right' aria-hidden='true'></i><em>" + escapeHtml(projects.join(" · ")) + "</em></span>";
}

function workflowTrustedAccessProjectNames(projects) {
  const options = typeof workflowKnownProjectOptions === "function" ? workflowKnownProjectOptions() : [];
  return (projects || []).map(function(project) {
    const value = String(project || "").trim();
    const match = options.find(function(option) {
      return option.name === value || option.path === value;
    });
    return match ? match.name : projectNameFromPath(value);
  }).filter(Boolean);
}

function workflowTrustedRepoWriteAccessValue(config) {
  if (config.trustedRepoWriteAccess) {
    if (Array.isArray(config.trustedRepoWriteAccess)) {
      try {
        return JSON.stringify(config.trustedRepoWriteAccess);
      } catch (_error) {
        return "";
      }
    }
    return String(config.trustedRepoWriteAccess);
  }
  const senders = workflowConfigListValue(config.trustedSenderAllowlist || config.trustedSenders || config.senderAllowlist);
  const projects = workflowConfigListValue(config.trustedProjectNames || config.trustedProjects || config.trustedProjectPaths || config.trustedProjectAllowlist || config.projectPathAllowlist || config.projectName || config.defaultProjectName);
  if (!senders || !projects) {
    return "";
  }
  return senders.split("\\n").map(function(sender) {
    return sender + " => " + projects.replace(/\\n/g, ", ");
  }).join("\\n");
}

function workflowConfigListValue(value) {
  if (Array.isArray(value)) {
    return value.filter(Boolean).join("\\n");
  }
  return String(value || "").split(/[\\n,]+/).map(function(item) { return item.trim(); }).filter(Boolean).join("\\n");
}

function workflowTrustedRepoWriteAccessRows(value) {
  const raw = String(value || "").trim();
  if (!raw) {
    return [];
  }
  if (raw.charAt(0) === "[") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map(function(row) {
          const sender = row && (row.sender || row.email) ? String(row.sender || row.email).trim() : "";
          const projects = workflowConfigListValue((row && (row.projects || row.projectNames || row.projectName)) || "").split("\\n");
          const projectPaths = workflowConfigListValue((row && (row.projectPaths || row.projectPath)) || "").split("\\n");
          return sender && (projects.length || projectPaths.length) ? { sender: sender, projects: projects.length ? projects : projectPaths, projectPaths: projectPaths } : null;
        }).filter(Boolean);
      }
    } catch (_error) {}
  }
  return raw.split(/\\r?\\n/).map(function(line) {
    const trimmed = line.trim();
    if (!trimmed) {
      return null;
    }
    const delimiter = trimmed.indexOf("=>") >= 0 ? "=>" : trimmed.indexOf("|") >= 0 ? "|" : "";
    if (!delimiter) {
      return null;
    }
    const parts = trimmed.split(delimiter);
    const sender = parts.shift().trim();
    const projects = parts.join(delimiter).split(/[;,]/).map(function(item) { return item.trim(); }).filter(Boolean);
    return sender && projects.length ? { sender: sender, projects: projects } : null;
  }).filter(Boolean);
}

function workflowAgentGmailToolSettingsHtml(node) {
  const accounts = workflowConnectedOAuthConnectorAccounts(Array.isArray(shellState.settingsCatalogs.oauthAccounts) ? shellState.settingsCatalogs.oauthAccounts : []);
  const config = node.config || {};
  const selected = config.accountId || "";
  const selectedScopes = workflowGmailSelectedScopes({ role: "gmail.search-messages", config: config });
  const searchEnabled = workflowAgentHasTool(node, "gmail.search-messages");
  const readEnabled = workflowAgentHasTool(node, "gmail.read-message");
  const processedEnabled = workflowAgentHasTool(node, "gmail.check-processed") || workflowAgentHasTool(node, "gmail.mark-processed");
  return "<section class='workflow-agent-settings workflow-agent-gmail-tool-settings'>" +
    "<label><span>Account</span><div class='workflow-gmail-account-row'><select data-workflow-node-config-field='accountId'>" +
      "<option value=''>Connect Gmail</option>" +
      accounts.map(function(account) {
        const label = gmailAccountDisplayName(account) + " · " + gmailAccountMetaText(account);
        return "<option value='" + escapeAttr(account.id) + "'" + (account.id === selected ? " selected" : "") + ">" + escapeHtml(label) + "</option>";
      }).join("") +
    "</select><button type='button' data-workflow-refresh-gmail-accounts title='Refresh Gmail accounts'><i class='fa-solid fa-rotate' aria-hidden='true'></i></button></div><small>Add or reconnect Gmail accounts in Connector settings.</small></label>" +
    workflowGmailScopesChecklistHtml(selectedScopes, "Gmail access", true) +
    (searchEnabled ? workflowAgentGmailSearchSettingsHtml(config) : "") +
    (readEnabled ? "<label><span>Read format</span><select data-workflow-node-config-field='gmailFormat'>" + workflowPrimitiveSettingOptionsHtml([{ value: "full", label: "Full message" }, { value: "metadata", label: "Metadata only" }, { value: "raw", label: "Raw message" }], config.gmailFormat || "full") + "</select><small>Full message is required when the agent needs to parse email body text.</small></label>" : "") +
    workflowAdvancedSettingsDetailsHtml(
      (processedEnabled ? "<label><span>Processed namespace</span><input data-workflow-node-config-field='namespace' value='" + escapeAttr(config.namespace || "email-intake") + "' placeholder='workflow namespace'><small>Used by check processed and mark processed tools.</small></label>" : "") +
      workflowAgentGmailDraftSettingsHtml(node)
    ) +
  "</section>";
}

function workflowOAuthToolConnectorIdForAttachment(attachmentId) {
  const connectorId = String(attachmentId || "").indexOf("tool.") === 0 ? String(attachmentId || "").slice(5) : "";
  return connectorId && connectorId !== "gmail" && typeof workflowOAuthConnectorIds === "function" && workflowOAuthConnectorIds().indexOf(connectorId) >= 0 ? connectorId : "";
}

function workflowAgentOAuthToolSettingsHtml(node, connectorId) {
  const meta = workflowOAuthConnectorMeta(connectorId);
  const config = node.config || {};
  const accountsByConnector = shellState.settingsCatalogs.oauthAccountsByConnector || {};
  const accounts = workflowConnectedOAuthConnectorAccounts(Array.isArray(accountsByConnector[connectorId]) ? accountsByConnector[connectorId] : []);
  const selected = config.accountId || "";
  const selectedScopes = Array.isArray(config.requiredScopes) ? config.requiredScopes.filter(Boolean) : [];
  const appTokenConnector = typeof workflowOAuthConnectorUsesAppToken === "function" && workflowOAuthConnectorUsesAppToken(connectorId);
  const requestEnabled = workflowAgentHasTool(node, connectorId + ".api-request");
  return "<section class='workflow-agent-settings workflow-agent-oauth-tool-settings'>" +
    (appTokenConnector ? "<div class='connector-empty-state'><i class='fa-solid fa-key' aria-hidden='true'></i><div><b>App-token access</b><p>This agent uses the configured " + escapeHtml(meta.name) + " app credentials.</p></div></div>" : "<label><span>Account</span><div class='workflow-gmail-account-row'><select data-workflow-node-config-field='accountId'>" +
      "<option value=''>Connect " + escapeHtml(meta.name) + "</option>" +
      accounts.map(function(account) {
        const label = oauthConnectorAccountDisplayName(account, meta.name) + " · " + oauthConnectorAccountMetaText(account, meta.name);
        return "<option value='" + escapeAttr(account.id) + "'" + (account.id === selected ? " selected" : "") + ">" + escapeHtml(label) + "</option>";
      }).join("") +
    "</select><button type='button' data-workflow-refresh-oauth-accounts='" + escapeAttr(connectorId) + "' title='Refresh " + escapeAttr(meta.name) + " accounts'><i class='fa-solid fa-rotate' aria-hidden='true'></i></button></div><small>Add or reconnect " + escapeHtml(meta.name) + " accounts in Connector settings.</small></label>") +
    workflowOAuthApiScopesChecklistHtml(connectorId, selectedScopes, meta.name + " access") +
    workflowAdvancedSettingsDetailsHtml(
      "<label><span>Default API base URL</span><input data-workflow-node-config-field='apiBaseUrl' value='" + escapeAttr(config.apiBaseUrl || "") + "' placeholder='" + escapeAttr(meta.apiBaseUrl || "") + "'><small>Optional override when the connector supports multiple API hosts.</small></label>" +
      "<label><span>Default path</span><input data-workflow-node-config-field='path' value='" + escapeAttr(config.path || "") + "' placeholder='/v1/resource'><small>Used when the agent does not provide a path in the tool call.</small></label>" +
      "<label><span>Default query JSON</span><textarea data-workflow-node-config-field='query' rows='4' placeholder='{&quot;limit&quot;:10}'>" + escapeHtml(workflowFlowJsonValue(config.query)) + "</textarea></label>" +
      (requestEnabled ? "<label><span>Default headers JSON</span><textarea data-workflow-node-config-field='headers' rows='4' placeholder='{&quot;Content-Type&quot;:&quot;application/json&quot;}'>" + escapeHtml(workflowFlowJsonValue(config.headers)) + "</textarea></label>" : "") +
      "<label><span>Timeout ms</span><input type='number' min='1000' data-workflow-node-config-field='timeoutMs' value='" + escapeAttr(config.timeoutMs || "") + "' placeholder='30000'></label>"
    ) +
  "</section>";
}

function workflowAgentGmailSearchSettingsHtml(config) {
  return workflowGmailSearchFieldsHtml(config);
}

function workflowGmailSearchMessagesSettingsHtml(node) {
  const config = node.config || {};
  return "<section class='workflow-agent-settings workflow-gmail-search-settings'>" +
    "<h4>Search Gmail</h4>" +
    workflowGmailSetupHtml(node) +
    workflowGmailSearchFieldsHtml(config) +
  "</section>";
}

function workflowGmailSearchFieldsHtml(config) {
  return "<label><span>Search query</span><input data-workflow-node-config-field='query' list='workflow-gmail-query-examples' value='" + escapeAttr(config.query || config.queryHint || "") + "' placeholder='from:client@example.com newer_than:7d'><datalist id='workflow-gmail-query-examples'>" + workflowGmailSearchQueryExamplesHtml() + "</datalist><small>Use Gmail operators such as from:, newer_than:, has:attachment, label:, or quoted phrases. <a class='settings-inline-help-link' href='https://support.google.com/mail/answer/7190?hl=en' target='_blank' rel='noopener noreferrer'>Gmail search operators</a></small></label>" +
    "<label><span>Exact subject</span><input data-workflow-node-config-field='exactSubject' value='" + escapeAttr(config.exactSubject || "") + "' placeholder='Updates'><small>Optional app-side filter. When set, only messages whose full subject equals this text continue.</small></label>" +
    "<label><span>Labels</span><input data-workflow-node-config-field='labelIds' list='workflow-gmail-label-examples' value='" + escapeAttr(workflowGmailLabelIdsValue(config.labelIds)) + "' placeholder='INBOX'><datalist id='workflow-gmail-label-examples'>" + workflowGmailLabelExamplesHtml() + "</datalist><small>Comma-separated Gmail label ids. Common system labels include INBOX, UNREAD, STARRED, IMPORTANT, SENT, and CATEGORY_PRIMARY.</small></label>" +
    "<label><span>Max results</span><input type='number' min='1' max='50' data-workflow-node-config-field='maxResults' value='" + escapeAttr(config.maxResults || "10") + "'></label>";
}

function workflowGmailSearchQueryExamplesHtml() {
  return [
    "from:client@example.com newer_than:7d",
    "subject:(invoice OR receipt) newer_than:30d",
    "label:INBOX is:unread",
    "has:attachment filename:pdf",
    "from:(client@example.com OR partner@example.com) -label:processed"
  ].map(function(value) {
    return "<option value='" + escapeAttr(value) + "'></option>";
  }).join("");
}

function workflowGmailLabelExamplesHtml() {
  return ["INBOX", "UNREAD", "STARRED", "IMPORTANT", "SENT", "CATEGORY_PRIMARY", "CATEGORY_UPDATES", "CATEGORY_PROMOTIONS"].map(function(value) {
    return "<option value='" + escapeAttr(value) + "'></option>";
  }).join("");
}

function workflowAgentHasTool(node, toolId) {
  const tools = Array.isArray(node && node.tools) ? node.tools : String(node && node.tools || "").split(/[,\\s]+/).filter(Boolean);
  return tools.indexOf(toolId) >= 0;
}

function workflowAgentGmailDraftSettingsHtml(node) {
  if (!workflowAgentHasTool(node, "gmail.create-draft")) {
    return "";
  }
  const config = node.config || {};
  const variables = workflowAvailableOutputVariablesForNode(node, { includeFallback: true });
  return workflowVariableInputFieldHtml("Draft to source", "toPath", config.toPath || "previous.to", variables, "Email address or upstream variable used as the draft recipient.") +
    workflowVariableInputFieldHtml("Draft subject source", "subjectPath", config.subjectPath || "previous.subject", variables, "Subject text or upstream variable used as the draft subject.") +
    workflowVariableInputFieldHtml("Draft body text source", "bodyTextPath", config.bodyTextPath || "previous.bodyText", variables, "Body text or upstream variable used as the plain-text draft body.");
}

function workflowAdvancedSettingsDetailsHtml(content, summary) {
  if (!content) {
    return "";
  }
  const open = shellState.settings && shellState.settings.workflowBuilder && shellState.settings.workflowBuilder.advancedOpen ? " open" : "";
  return "<details class='workflow-mapping-fallbacks workflow-advanced-details'" + open + "><summary>" + escapeHtml(summary || "Advanced") + "</summary>" + content + "</details>";
}

function workflowGmailLabelIdsValue(value) {
  if (Array.isArray(value)) {
    return value.join(", ");
  }
  return value || "INBOX";
}

function workflowDefaultAgentOutputJsonSample(config) {
  return JSON.stringify(workflowParserOutputSampleObject(config || {}), null, 2);
}

function workflowAgentOutputJsonSampleValue(config) {
  const sample = config && config.outputJsonSample ? String(config.outputJsonSample) : "";
  return sample && !workflowOutputJsonSampleIsLegacyDefault(sample) ? sample : workflowDefaultAgentOutputJsonSample(config || {});
}

function workflowOutputJsonSampleIsLegacyDefault(value) {
  const parsed = workflowParseJsonObject(value);
  if (!parsed) {
    return false;
  }
  const keys = Object.keys(parsed).sort().join(",");
  return keys === ["projectName", "projectPath", "request", "workflowTemplateId"].join(",");
}

function workflowParserOutputSampleObject(config) {
  const rows = workflowEmailParserFieldRows(workflowEmailParserFieldsValue(config || {}));
  const fields = {};
  rows.forEach(function(row) {
    if (row.name) {
      fields[row.name] = "Matched value from: " + (row.aliases || row.name);
    }
  });
  return {
    projectName: "Matched project name",
    subject: "Email subject",
    bodyText: "Full plain text email body",
    fields: fields
  };
}

function workflowNodeAdvancedSettingsHtml(node) {
  if (node && (node.role === "trigger.schedule" || node.role === "notify.dashboard" || node.role === "coordinator.queue-from-request" || node.role === "email.parse-work-request" || node.role === "gmail.mark-processed")) {
    return "";
  }
  return "<details class='workflow-agent-settings workflow-advanced-settings'>" +
    "<summary>Advanced</summary>" +
    workflowRawNodeJsonFieldHtml(node) +
  "</details>";
}

function workflowRawNodeJsonFieldHtml(node) {
  return workflowRawJsonFieldHtml("Raw node JSON", JSON.stringify(portableWorkflowNode(node), null, 2));
}

function workflowRawJsonFieldHtml(label, value) {
  return "<label class='workflow-raw-json-field'>" +
    "<span class='workflow-raw-json-header'><span>" + escapeHtml(label) + "</span><button class='workflow-raw-json-copy' type='button' data-workflow-copy-raw-json aria-label='Copy " + escapeAttr(label) + "' title='Copy " + escapeAttr(label) + "'><i class='fa-regular fa-copy' aria-hidden='true'></i></button></span>" +
    "<textarea readonly rows='8'>" + escapeHtml(value || "") + "</textarea>" +
  "</label>";
}

function workflowNodeInternalsHtml(node) {
  const plan = workflowNodeInternalPlan(node);
  if (plan.length === 0) {
    return "";
  }
  const expanded = shellState.settings.workflowBuilder.expandedInternalNodeId === node.id;
  return "<section class='workflow-agent-settings workflow-internals'>" +
    "<header><h4>Internal plan</h4><button type='button' data-workflow-toggle-internals='" + escapeAttr(node.id) + "'>" + (expanded ? "Hide" : "Expand") + "</button></header>" +
    (expanded
      ? "<ol>" + plan.map(function(step) { return "<li>" + escapeHtml(step) + "</li>"; }).join("") + "</ol>"
      : "<p>" + escapeHtml(String(plan.length)) + " internal steps owned by this high-level node.</p>") +
  "</section>";
}

function workflowNodeInternalPlan(node) {
  return [];
}

function toggleWorkflowNodeInternals(nodeId) {
  shellState.settings.workflowBuilder.expandedInternalNodeId = shellState.settings.workflowBuilder.expandedInternalNodeId === nodeId ? "" : nodeId;
  renderSettingsDetail();
}

function workflowNodeCanTestAlone(node) {
  const role = node && node.role ? String(node.role) : "";
  if (!role || role === "trigger" || role === "action" || (node.type === "agent" && !workflowNodeIsCoordinatorHandoff(node))) {
    return false;
  }
  return [
    "gmail.search-messages",
    "gmail.read-message",
    "gmail.check-processed",
    "email.parse-work-request",
    "coordinator.queue-from-request",
    "data.extract-json",
    "data.json-path",
    "data.jq",
    "data.map",
    "data.template",
    "data.validate-schema",
    "data.dedupe",
    "data.sort-filter",
    "store.get",
    "store.list",
    "artifact.read",
    "webhook.verify-signature",
    "url.parse",
    "form.encode"
  ].indexOf(role) >= 0;
}

function workflowNoteSettingsHtml(node) {
  const config = node.config || {};
  const links = Array.isArray(config.links) ? config.links.filter(function(link) { return link && typeof link === "object"; }) : [];
  return "<section class='workflow-agent-settings workflow-note-settings'>" +
    "<h4>Note</h4>" +
    "<label><span>Title</span><input name='label' data-workflow-node-field='label' value='" + escapeAttr(node.label || "Note") + "'></label>" +
    "<label><span>Body</span><textarea data-workflow-node-config-field='body' rows='5' placeholder='Explain this part of the workflow'>" + escapeHtml(config.body || node.objective || "") + "</textarea><small>Documentation nodes do not run and do not need upstream data.</small></label>" +
    (links.length ? "<div class='workflow-note-links'><span>Links</span>" + links.map(workflowNoteLinkHtml).join("") + "</div>" : "") +
    "<label><span>Tone</span><select data-workflow-node-config-field='tone'>" + workflowPrimitiveSettingOptionsHtml([{ value: "info", label: "Info" }, { value: "warning", label: "Warning" }, { value: "success", label: "Success" }], config.tone || "info") + "</select></label>" +
  "</section>";
}

function workflowNoteLinkHtml(link) {
  const label = String(link.label || link.target || "Open").trim();
  const target = String(link.target || link.href || "").trim();
  if (!target) {
    return "";
  }
  if (target.indexOf("settings:") === 0) {
    const cardId = target.slice("settings:".length);
    return "<button type='button' class='workflow-note-link' data-settings-card-id='" + escapeAttr(cardId) + "'>" + escapeHtml(label) + "</button>";
  }
  return "<a class='workflow-note-link' href='" + escapeAttr(target) + "' target='_blank' rel='noreferrer'>" + escapeHtml(label) + "</a>";
}

function workflowPrimitiveSettingsHtml(node) {
  if (node.type === "agent" && !workflowNodeIsCoordinatorHandoff(node)) {
    return "";
  }
  if (node.role === "trigger.schedule") {
    return workflowScheduleSettingsHtml(node);
  }
  if (node.role === "trigger.webhook") {
    return workflowWebhookTriggerSettingsHtml(node);
  }
  if (node.role === "trigger.manual") {
    return workflowManualTriggerSettingsHtml(node);
  }
  if (node.role === "trigger.manual-chat") {
    return workflowChatMessageTriggerSettingsHtml(node);
  }
  if (node.role === "email.parse-work-request") {
    return workflowEmailWorkRequestPrimitiveSettingsHtml(node);
  }
  if (node.role === "coordinator.queue-from-request") {
    return workflowCoordinatorQueueSettingsHtml(node);
  }
  if (node.role === "workflow.run-saved") {
    return workflowRunSavedSettingsHtml(node);
  }
  if (node.role === "gmail.mark-processed") {
    return workflowGmailMarkProcessedSettingsHtml(node);
  }
  if (node.role === "gmail.search-messages") {
    return workflowGmailSearchMessagesSettingsHtml(node);
  }
  if (node.role === "notify.dashboard") {
    return workflowDashboardNotificationSettingsHtml(node);
  }
  if (String(node.role || "").indexOf("flow.") === 0) {
    return workflowFlowControlSettingsHtml(node);
  }
  const primitive = workflowPrimitiveById(node.role || "");
  const settings = primitive && Array.isArray(primitive.settings) ? primitive.settings : [];
  const gmailSetup = node.role && String(node.role).indexOf("gmail.") === 0 ? workflowGmailSetupHtml(node) : "";
  const oauthSetupConnectorId = workflowOAuthApiConnectorIdForRole(node.role || "");
  const oauthSetup = oauthSetupConnectorId ? workflowOAuthApiSetupHtml(node, oauthSetupConnectorId) : "";
  if (settings.length === 0 && !gmailSetup && !oauthSetup) {
    return "";
  }
  return "<section class='workflow-agent-settings'>" +
    "<h4>" + escapeHtml(primitive.label || "Step") + " configuration</h4>" +
    gmailSetup +
    oauthSetup +
    settings.map(function(setting) {
      if ((gmailSetup || oauthSetup) && setting.name === "accountId") {
        return "";
      }
      if (oauthSetup && setting.name === "requiredScopes") {
        return "";
      }
      return workflowPrimitiveSettingFieldHtml(node, setting);
    }).join("") +
  "</section>";
}

function workflowFlowControlSettingsHtml(node) {
  if (node.role === "flow.branch") {
    return workflowBranchSettingsHtml(node);
  }
  if (node.role === "flow.filter") {
    return workflowFilterSettingsHtml(node);
  }
  if (node.role === "flow.merge") {
    return workflowMergeSettingsHtml(node);
  }
  if (node.role === "flow.loop") {
    return workflowLoopSettingsHtml(node);
  }
  if (node.role === "flow.delay") {
    return workflowDelaySettingsHtml(node);
  }
  if (node.role === "flow.retry") {
    return workflowRetrySettingsHtml(node);
  }
  if (node.role === "flow.manual-approval") {
    return workflowManualApprovalSettingsHtml(node);
  }
  return "";
}

function workflowRunSavedSettingsHtml(node) {
  const config = node.config || {};
  const variables = workflowAvailableOutputVariablesForNode(node);
  return "<section class='workflow-agent-settings workflow-run-saved-settings'>" +
    "<h4>Saved workflow</h4>" +
    workflowSavedWorkflowSelectFieldHtml("Workflow", "workflowId", config.workflowId || "", "Choose the saved automation workflow this node should run.") +
    workflowVariableInputFieldHtml("Dynamic workflow id", "workflowIdPath", config.workflowIdPath || "", variables, "Optional. Use an upstream value to select the saved workflow id at runtime.") +
    workflowVariableInputFieldHtml("Input source", "inputPath", config.inputPath || "previous", variables, "Object passed to the child workflow as input.") +
    "<label><span>Parameters JSON</span><textarea data-workflow-node-config-field='parameters' rows='6' placeholder='{&quot;reportPlan&quot;:&quot;signal-scan&quot;}'>" + escapeHtml(workflowFlowJsonValue(config.parameters)) + "</textarea><small>Literal JSON object merged into the child workflow input. Values here override matching fields from Input source.</small></label>" +
    "<label><span>Failure behavior</span><select data-workflow-node-config-field='failureBehavior'>" + workflowPrimitiveSettingOptionsHtml([{ value: "fail", label: "Fail parent workflow" }, { value: "continue", label: "Continue with failed child result" }], config.failureBehavior || "fail") + "</select><small>Child workflow output is available to downstream nodes either way.</small></label>" +
    workflowOutputVariablesListHtml(variables, "Available upstream variables") +
  "</section>";
}

function workflowSavedWorkflowSelectFieldHtml(label, field, selected, hint) {
  const options = [{ value: "", label: "Choose saved workflow" }].concat(workflowSavedWorkflowChooserOptions());
  return workflowSelectConfigFieldHtml(label, field, selected, options, hint);
}

function workflowSavedWorkflowChooserOptions() {
  const currentId = shellState.settings && shellState.settings.workflowBuilder ? shellState.settings.workflowBuilder.activeWorkflowId || "" : "";
  const workflows = typeof workflowLibraryWithLegacyDraft === "function" ? workflowLibraryWithLegacyDraft() : [];
  return (Array.isArray(workflows) ? workflows : [])
    .filter(function(workflow) {
      return workflow && workflow.id && workflow.id !== currentId && workflow.workflowKind !== "project";
    })
    .map(function(workflow) {
      return {
        value: workflow.id,
        label: (workflow.name || workflow.id) + " (Automation)"
      };
    })
    .sort(function(left, right) {
      return left.label.localeCompare(right.label);
    });
}

function workflowBranchSettingsHtml(node) {
  const config = node.config || {};
  const variables = workflowAvailableOutputVariablesForNode(node);
  return "<section class='workflow-agent-settings workflow-flow-settings workflow-branch-settings'>" +
    "<h4>Branch configuration</h4>" +
    workflowVariableInputFieldHtml("Input source", "inputPath", config.inputPath || "previous", variables, "Choose the upstream object this branch should inspect.") +
    workflowVariableInputFieldHtml("Condition field", "conditionPath", config.conditionPath || config.path || "", workflowFlowConditionVariableOptions(variables), "Field inside the input source to evaluate.") +
    workflowSelectConfigFieldHtml("Condition", "operator", config.operator || "equals", workflowFlowConditionOperatorOptions(), "Choose how the field should be compared.") +
    "<label><span>Compare value</span><input data-workflow-node-config-field='value' value='" + escapeAttr(config.value === undefined ? "" : config.value) + "' placeholder='Value to match'><small>Leave blank for exists / not exists checks.</small></label>" +
    "<label><span>Matching route</span><input data-workflow-node-config-field='branchId' value='" + escapeAttr(config.branchId || "match") + "' placeholder='match'><small>Use this same value as the outgoing connector label or route.</small></label>" +
    "<label><span>Fallback route</span><input data-workflow-node-config-field='defaultBranch' value='" + escapeAttr(config.defaultBranch || "default") + "' placeholder='default'><small>Connector route used when the condition does not match.</small></label>" +
    workflowOutputVariablesListHtml(variables, "Available upstream variables") +
    workflowAdvancedSettingsDetailsHtml(
      "<label><span>Branches JSON</span><textarea data-workflow-node-config-field='branches' rows='6' placeholder='[{&quot;id&quot;:&quot;high&quot;,&quot;condition&quot;:{&quot;path&quot;:&quot;priority&quot;,&quot;operator&quot;:&quot;equals&quot;,&quot;value&quot;:&quot;high&quot;}}]'>" + escapeHtml(workflowFlowJsonValue(config.branches)) + "</textarea><small>Optional. Use when this branch needs multiple named routes.</small></label>"
    ) +
  "</section>";
}

function workflowFilterSettingsHtml(node) {
  const config = node.config || {};
  const variables = workflowAvailableOutputVariablesForNode(node);
  return "<section class='workflow-agent-settings workflow-flow-settings workflow-filter-settings'>" +
    "<h4>Filter configuration</h4>" +
    workflowVariableInputFieldHtml("Input source", "inputPath", config.inputPath || "previous", variables, "Choose the upstream object this filter should inspect.") +
    workflowVariableInputFieldHtml("Filter field", "conditionPath", config.conditionPath || config.path || "", workflowFlowConditionVariableOptions(variables), "Field inside the input source to evaluate.") +
    workflowSelectConfigFieldHtml("Condition", "operator", config.operator || "equals", workflowFlowConditionOperatorOptions(), "Choose how the field should be compared.") +
    "<label><span>Compare value</span><input data-workflow-node-config-field='value' value='" + escapeAttr(config.value === undefined ? "" : config.value) + "' placeholder='Value to match'><small>Leave blank for exists / not exists checks.</small></label>" +
    "<label><span>When matched</span><select data-workflow-node-config-field='passedRoute'>" + workflowPrimitiveSettingOptionsHtml([{ value: "success", label: "Follow success connector" }, { value: "always", label: "Follow always connector" }], config.passedRoute || "success") + "</select><small>Connector routing still lives on the connector; this labels the intended path.</small></label>" +
    workflowOutputVariablesListHtml(variables, "Available upstream variables") +
  "</section>";
}

function workflowMergeSettingsHtml(node) {
  const config = node.config || {};
  return "<section class='workflow-agent-settings workflow-flow-settings workflow-merge-settings'>" +
    "<h4>Merge configuration</h4>" +
    workflowSelectConfigFieldHtml("Merge strategy", "strategy", config.strategy || "object", [
      { value: "object", label: "Merge objects" },
      { value: "array", label: "Keep each incoming output" }
    ], "Choose whether incoming branches are combined into one object or kept as separate entries.") +
    workflowSelectConfigFieldHtml("Conflict behavior", "conflictBehavior", config.conflictBehavior || "last-write-wins", [
      { value: "last-write-wins", label: "Later branch wins" },
      { value: "first-write-wins", label: "First branch wins" },
      { value: "error", label: "Stop on conflict" }
    ], "Used when multiple incoming branches provide the same object field.") +
  "</section>";
}

function workflowLoopSettingsHtml(node) {
  const config = node.config || {};
  const variables = workflowAvailableOutputVariablesForNode(node);
  return "<section class='workflow-agent-settings workflow-flow-settings workflow-loop-settings'>" +
    "<h4>Loop configuration</h4>" +
    workflowVariableInputFieldHtml("Items source", "itemsPath", config.itemsPath || "previous.items", variables, "Choose the upstream array to iterate over.") +
    workflowSelectConfigFieldHtml("Max iterations", "maxIterations", config.maxIterations || "10", [
      { value: "1", label: "1 item" },
      { value: "5", label: "5 items" },
      { value: "10", label: "10 items" },
      { value: "25", label: "25 items" },
      { value: "50", label: "50 items" }
    ], "Caps loop work so a bad input cannot run forever.", "number") +
    workflowOutputVariablesListHtml(variables, "Available upstream variables") +
    workflowAdvancedSettingsDetailsHtml(
      "<label><span>Literal items JSON</span><textarea data-workflow-node-config-field='items' rows='5' placeholder='[&quot;first&quot;,&quot;second&quot;]'>" + escapeHtml(workflowFlowJsonValue(config.items)) + "</textarea><small>Optional fallback when there is no upstream items array.</small></label>"
    ) +
  "</section>";
}

function workflowDelaySettingsHtml(node) {
  const config = node.config || {};
  const durationMs = config.durationMs !== undefined && config.durationMs !== "" ? config.durationMs : "30000";
  const maxDurationMs = config.maxDurationMs !== undefined && config.maxDurationMs !== "" ? config.maxDurationMs : "30000";
  const timezone = config.timezone || workflowBrowserTimezone();
  return "<section class='workflow-agent-settings workflow-flow-settings workflow-delay-settings'>" +
    "<h4>Delay configuration</h4>" +
    workflowSelectConfigFieldHtml("Wait duration", "durationMs", durationMs, workflowDurationOptions(), "Pick a common bounded wait duration.", "number") +
    "<label><span>Or wait until</span><input type='datetime-local' data-workflow-node-config-field='until' value='" + escapeAttr(config.until || "") + "'><small>Optional. If set, the node waits until this local time, capped below.</small></label>" +
    workflowSelectConfigFieldHtml("Maximum wait", "maxDurationMs", maxDurationMs, workflowDurationOptions(), "Safety cap for tests and local runs.", "number") +
    workflowAdvancedSettingsDetailsHtml(
      "<label><span>Timezone</span><select data-workflow-node-config-field='timezone'>" + workflowTimezoneOptionsHtml(timezone) + "</select><small>Used for readable scheduling. Detected from this browser: " + escapeHtml(workflowBrowserTimezone()) + ".</small></label>"
    ) +
  "</section>";
}

function workflowRetrySettingsHtml(node) {
  const config = node.config || {};
  const variables = workflowAvailableOutputVariablesForNode(node);
  return "<section class='workflow-agent-settings workflow-flow-settings workflow-retry-settings'>" +
    "<h4>Retry configuration</h4>" +
    workflowSelectConfigFieldHtml("Current attempt", "attempt", config.attempt || "1", workflowAttemptOptions(10), "Usually starts at 1.", "number") +
    workflowSelectConfigFieldHtml("Max attempts", "maxAttempts", config.maxAttempts || "3", workflowAttemptOptions(10), "Stop retrying after this many attempts.", "number") +
    workflowSelectConfigFieldHtml("Backoff", "backoffMs", config.backoffMs || "5000", workflowBackoffOptions(), "Delay to apply before the next retry.", "number") +
    workflowVariableInputFieldHtml("Error source", "errorPath", config.errorPath || "previous.error", variables, "Optional upstream error string to match.") +
    "<label><span>Retryable error text</span><textarea data-workflow-node-config-field='retryableErrors' rows='3' placeholder='rate limit, timeout'>" + escapeHtml(workflowCommaListValue(config.retryableErrors)) + "</textarea><small>Comma-separated phrases. Leave blank to retry any error until max attempts.</small></label>" +
  "</section>";
}

function workflowManualApprovalSettingsHtml(node) {
  const config = node.config || {};
  const variables = workflowAvailableOutputVariablesForNode(node);
  return "<section class='workflow-agent-settings workflow-flow-settings workflow-manual-approval-settings'>" +
    "<h4>Manual approval configuration</h4>" +
    "<label><span>Approval title</span><input data-workflow-node-config-field='title' value='" + escapeAttr(config.title || "Manual approval needed") + "' placeholder='Approval title'></label>" +
    "<label><span>Summary</span><textarea data-workflow-node-config-field='summary' rows='4' placeholder='Explain what needs approval'>" + escapeHtml(config.summary || "") + "</textarea></label>" +
    workflowSelectConfigFieldHtml("Approval style", "approvalType", config.approvalType || "button", [
      { value: "button", label: "Approve / reject buttons" },
      { value: "conversation", label: "Conversation decision" },
      { value: "verified-artifact", label: "Verified artifact review" }
    ], "Choose how the approval should be presented.") +
    workflowSelectConfigFieldHtml("Timeout", "timeoutMs", config.timeoutMs || "", [
      { value: "", label: "No timeout" },
      { value: "300000", label: "5 minutes" },
      { value: "900000", label: "15 minutes" },
      { value: "3600000", label: "1 hour" },
      { value: "86400000", label: "1 day" }
    ], "Optional time limit for the approval request.", "number") +
    workflowVariableInputFieldHtml("Evidence source", "evidencePath", config.evidencePath || "", variables, "Optional upstream object to attach as approval evidence.") +
    workflowOutputVariablesListHtml(variables, "Available upstream variables") +
  "</section>";
}

function workflowFlowConditionVariableOptions(variables) {
  return workflowUniqueVariables((Array.isArray(variables) ? variables : []).map(function(variable) {
    const path = String(variable.path || "").replace(/^previous\\./, "");
    return {
      path,
      label: variable.label || path,
      detail: variable.detail
    };
  }));
}

function workflowFlowConditionOperatorOptions() {
  return [
    { value: "exists", label: "Exists" },
    { value: "not-exists", label: "Does not exist" },
    { value: "equals", label: "Equals" },
    { value: "not-equals", label: "Does not equal" },
    { value: "contains", label: "Contains" },
    { value: "greater-than", label: "Greater than" },
    { value: "less-than", label: "Less than" }
  ];
}

function workflowDurationOptions() {
  return [
    { value: "0", label: "No wait" },
    { value: "1000", label: "1 second" },
    { value: "5000", label: "5 seconds" },
    { value: "15000", label: "15 seconds" },
    { value: "30000", label: "30 seconds" },
    { value: "60000", label: "1 minute" },
    { value: "300000", label: "5 minutes" },
    { value: "900000", label: "15 minutes" },
    { value: "3600000", label: "1 hour" }
  ];
}

function workflowAttemptOptions(max) {
  const count = Math.max(1, Number(max || 10));
  return Array.from({ length: count }).map(function(_item, index) {
    return { value: String(index + 1), label: String(index + 1) };
  });
}

function workflowBackoffOptions() {
  return [
    { value: "0", label: "No backoff" },
    { value: "1000", label: "1 second" },
    { value: "5000", label: "5 seconds" },
    { value: "15000", label: "15 seconds" },
    { value: "30000", label: "30 seconds" },
    { value: "60000", label: "1 minute" },
    { value: "300000", label: "5 minutes" }
  ];
}

function workflowSelectConfigFieldHtml(label, field, selected, options, hint, configType) {
  return "<label><span>" + escapeHtml(label) + "</span><select data-workflow-node-config-field='" + escapeAttr(field) + "'" + (configType ? " data-workflow-node-config-type='" + escapeAttr(configType) + "'" : "") + ">" +
    workflowSelectOptionsHtml(options || [], selected) +
    "</select><small>" + escapeHtml(hint || "") + "</small></label>";
}

function workflowSelectOptionsHtml(options, selected) {
  const selectedValue = selected === undefined || selected === null ? "" : String(selected);
  const normalized = (options || []).map(function(option) {
    return {
      value: option.value === undefined || option.value === null ? "" : String(option.value),
      label: option.label || option.value || "None"
    };
  });
  if (selectedValue && !normalized.some(function(option) { return option.value === selectedValue; })) {
    normalized.unshift({ value: selectedValue, label: selectedValue + " (current)" });
  }
  return normalized.map(function(option) {
    return "<option value='" + escapeAttr(option.value) + "'" + (option.value === selectedValue ? " selected" : "") + ">" + escapeHtml(option.label) + "</option>";
  }).join("");
}

function workflowFlowJsonValue(value) {
  if (value === undefined || value === null || value === "") {
    return "";
  }
  if (typeof value === "string") {
    return value;
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch (_error) {
    return String(value);
  }
}

function workflowCommaListValue(value) {
  return Array.isArray(value) ? value.join(", ") : String(value || "");
}

function workflowChatMessageTriggerSettingsHtml(node) {
  const config = node.config || {};
  return "<section class='workflow-agent-settings workflow-chat-message-trigger-settings'>" +
    "<h4>Chat message configuration</h4>" +
    "<div class='workflow-trigger-instructions'><b>How to use this workflow from chat</b><p>Ask the agent to run this workflow by name. For example: Use the " + escapeHtml((shellState.settings.draft && shellState.settings.draft.name) || "selected") + " workflow for this request.</p><p>The agent will match this trigger when the request is made from an allowed project.</p></div>" +
    "<div class='workflow-settings-field workflow-chat-project-control'><span>Projects</span>" + workflowChatMessageProjectChecklistHtml(config.projectNames || config.projects || []) + "<small>No selected projects means every project is allowed, including projects added later.</small></div>" +
  "</section>";
}

function workflowManualTriggerSettingsHtml(node) {
  return "<section class='workflow-agent-settings workflow-manual-trigger-settings'>" +
    "<h4>Manual trigger</h4>" +
    "<div class='workflow-trigger-instructions'><b>Run from the workflow screen</b><p>This workflow starts only when you click the Run button in the workflow header.</p><p>No trigger configuration is required.</p></div>" +
  "</section>";
}

function workflowChatMessageProjectChecklistHtml(selectedProjects) {
  const selected = (Array.isArray(selectedProjects) ? selectedProjects : String(selectedProjects || "").split(/[,\\n]+/)).map(function(item) { return String(item).trim(); }).filter(Boolean);
  const projects = workflowKnownProjectOptionsForSettings();
  const selectedLabels = projects.filter(function(project) {
    return selected.indexOf(project.name) >= 0 || selected.indexOf(project.path) >= 0;
  }).map(function(project) { return project.name; });
  return "<details class='settings-checklist workflow-chat-project-checklist'><summary>" + escapeHtml(workflowChatProjectSummaryText(selectedLabels)) + "</summary><div>" +
    projects.map(function(project) {
      const isSelected = selected.indexOf(project.name) >= 0 || selected.indexOf(project.path) >= 0;
      return "<label title='" + escapeAttr(project.path || project.name) + "'><input type='checkbox' value='" + escapeAttr(project.name) + "' data-checklist-label='" + escapeAttr(project.name) + "' data-workflow-node-config-list-field='projectNames'" + (isSelected ? " checked" : "") + "><span>" + escapeHtml(project.name) + "</span></label>";
    }).join("") +
  "</div></details>";
}

function workflowKnownProjectOptionsForSettings() {
  const projects = typeof workflowKnownProjectOptions === "function" ? workflowKnownProjectOptions() : [];
  if (projects.length) {
    return projects;
  }
  const path = shellState.activeProjectPath || ".";
  const projectNames = shellState.projectNamesByPath || {};
  return [{ name: projectNames[path] || projectNameFromPath(path), path: path }];
}

function workflowProjectPathInputFieldHtml(label, field, selected, hint) {
  const projects = workflowKnownProjectOptionsForSettings();
  const datalistId = "workflow-project-path-options-" + field;
  return "<label><span>" + escapeHtml(label) + "</span><input data-workflow-node-config-field='" + escapeAttr(field) + "' list='" + escapeAttr(datalistId) + "' value='" + escapeAttr(selected || "") + "' placeholder='/path/to/project'><datalist id='" + escapeAttr(datalistId) + "'>" +
    projects.map(function(project) {
      return "<option value='" + escapeAttr(project.path || project.name) + "'>" + escapeHtml(project.name || project.path || "Project") + "</option>";
    }).join("") +
    "</datalist><small>" + escapeHtml(hint || "") + "</small></label>";
}

function workflowChatProjectSummaryText(labels) {
  if (!labels || labels.length === 0) {
    return "Every project";
  }
  return checklistSummaryText(labels);
}

function workflowWebhookTriggerSettingsHtml(node) {
  const primitive = workflowPrimitiveById(node.role || "") || { label: "Webhook", settings: [] };
  const settings = Array.isArray(primitive.settings) ? primitive.settings : [];
  const config = node.config || {};
  const origin = workflowWebhookBaseUrl();
  const pathValue = config.path || "";
  const fullUrl = origin + workflowWebhookNormalizedPath(pathValue || "/webhooks/workflow-name");
  return "<section class='workflow-agent-settings workflow-webhook-trigger-settings'>" +
    "<h4>Webhook configuration</h4>" +
    "<label><span>Webhook URL path</span><div class='workflow-url-path-control'><span>" + escapeHtml(origin) + "</span><input data-workflow-node-config-field='path' value='" + escapeAttr(pathValue) + "' placeholder='/webhooks/workflow-name' required></div><small>Store only the path in this field. Full local URL: " + escapeHtml(fullUrl) + "</small></label>" +
    workflowWebhookSecretSettingsHtml(config.secretId || "") +
    settings.map(function(setting) {
      if (setting.name === "path" || setting.name === "secretId") {
        return "";
      }
      return workflowPrimitiveSettingFieldHtml(node, setting);
    }).join("") +
  "</section>";
}

function workflowWebhookSecretSettingsHtml(selected) {
  const records = typeof secretCatalogRecords === "function" ? secretCatalogRecords("webhook-secret") : workflowSecretCatalogRecords("webhook-secret");
  const options = typeof secretSelectOptionsHtml === "function"
    ? secretSelectOptionsHtml("webhook-secret", selected, "No shared secret")
    : workflowSecretSelectOptionsHtml("webhook-secret", selected, "No shared secret");
  const helper = records.length
    ? "Choose a saved webhook secret, or "
    : "No webhook secrets saved yet. ";
  const link = typeof secretSettingsNewButtonHtml === "function"
    ? secretSettingsNewButtonHtml("webhook-secret", "generic", "workflows", "save a new secret", {
        workflowName: shellState.settings && shellState.settings.draft ? shellState.settings.draft.name || "" : "",
        context: "Workflow webhook"
      })
    : "";
  return "<label><span>Webhook secret</span><select data-workflow-node-config-field='secretId'>" + options + "</select><small class='workflow-secret-helper'>" + escapeHtml(helper) + link + "</small></label>";
}

function workflowGmailMarkProcessedSettingsHtml(node) {
  const config = node.config || {};
  const labelName = config.labelName || (config.namespace && config.namespace !== "gmail-processed" ? config.namespace : "") || "agent-intake-processed";
  return "<section class='workflow-agent-settings workflow-gmail-mark-processed-settings'>" +
    "<h4>Mark email processed</h4>" +
    workflowGmailSetupHtml(node) +
    "<label><span>Processed label</span><input data-workflow-node-config-field='labelName' value='" + escapeAttr(labelName) + "' placeholder='agent-intake-processed'><small>Applied to the Gmail message after the coordinator handoff is complete.</small></label>" +
    "<div class='workflow-settings-note'><strong>Message</strong><small>Uses the Gmail message from the earlier read step automatically.</small></div>" +
    workflowAdvancedSettingsDetailsHtml(
      "<label><span>Message id override</span><input data-workflow-node-config-field='messageId' value='" + escapeAttr(config.messageId || "") + "' placeholder='Leave blank for the Gmail read message'><small>Only use this if a custom step supplies a message id.</small></label>" +
      "<label><span>Local processed state</span><input data-workflow-node-config-field='namespace' value='" + escapeAttr(config.namespace || "") + "' placeholder='Defaults to processed label'><small>Optional local state bucket used to avoid repeat processing.</small></label>" +
      "<label><span>Gmail API base URL</span><input data-workflow-node-config-field='apiBaseUrl' value='" + escapeAttr(config.apiBaseUrl || "") + "' placeholder='https://gmail.googleapis.com'><small>Optional testing override. Normal Gmail connectors do not need this.</small></label>" +
      "<label><span>Metadata</span><textarea data-workflow-node-config-field='metadata' rows='3' placeholder='Optional note'>" + escapeHtml(config.metadata || "") + "</textarea></label>" +
      workflowRawNodeJsonFieldHtml(node)
    ) +
  "</section>";
}

function workflowSecretCatalogRecords(kind) {
  const catalog = shellState.settingsCatalogs && Array.isArray(shellState.settingsCatalogs.secrets)
    ? shellState.settingsCatalogs.secrets
    : shellState.settings && shellState.settings.secrets && Array.isArray(shellState.settings.secrets.records)
      ? shellState.settings.secrets.records
      : [];
  return catalog.filter(function(record) {
    if (!record || record.status === "deleted") {
      return false;
    }
    return !kind || record.kind === kind;
  });
}

function workflowSecretSelectOptionsHtml(kind, selected, emptyLabel) {
  const selectedValue = selected === undefined || selected === null ? "" : String(selected);
  const records = workflowSecretCatalogRecords(kind);
  const options = ["<option value=''>" + escapeHtml(emptyLabel || "No saved secret") + "</option>"].concat(records.map(function(record) {
    return "<option value='" + escapeAttr(record.id || "") + "'" + (record.id === selectedValue ? " selected" : "") + ">" + escapeHtml([record.name || record.id || "Secret", record.provider || "generic"].filter(Boolean).join(" · ")) + "</option>";
  }));
  if (selectedValue && !records.some(function(record) { return record.id === selectedValue; })) {
    options.splice(1, 0, "<option value='" + escapeAttr(selectedValue) + "' selected>" + escapeHtml(selectedValue + " (current)") + "</option>");
  }
  return options.join("");
}

function workflowWebhookBaseUrl() {
  if (typeof window !== "undefined" && window.location && window.location.origin) {
    return window.location.origin;
  }
  return "http://127.0.0.1:4317";
}

function workflowWebhookNormalizedPath(value) {
  const path = String(value || "").trim();
  return path.indexOf("/") === 0 ? path : "/" + path;
}

function workflowEmailWorkRequestPrimitiveSettingsHtml(node) {
  const variables = workflowAvailableOutputVariablesForNode(node, { includeFallback: false });
  return "<section class='workflow-agent-settings workflow-email-parser-settings'>" +
    "<h4>Parse message</h4>" +
    workflowEmailParserInputSourceSettingsHtml(node, variables) +
    workflowEmailWorkRequestFormatSettingsHtml(node, { showHeader: false, showOutputPreview: false }) +
    workflowEmailParserAdvancedSettingsHtml(node) +
  "</section>";
}

function workflowEmailParserInputSourceSettingsHtml(node, variables) {
  const config = node.config || {};
  const sourceVariables = Array.isArray(variables) ? variables : [];
  if (sourceVariables.length === 0) {
    return "";
  }
  return "<div class='workflow-email-parser-source-fields'>" +
    workflowVariableInputFieldHtml("Subject source", "subjectPath", config.subjectPath || workflowPreferredVariablePath(sourceVariables, ["previous.subject", "previous.headers.subject"], ""), sourceVariables, "Optional upstream subject field.") +
    workflowVariableInputFieldHtml("Body text source", "bodyTextPath", config.bodyTextPath || config.bodyPath || workflowPreferredVariablePath(sourceVariables, ["previous.bodyText", "previous.request", "previous.message", "previous.output"], ""), sourceVariables, "Upstream plain text field to parse.") +
    workflowVariableInputFieldHtml("Body HTML source", "bodyHtmlPath", config.bodyHtmlPath || workflowPreferredVariablePath(sourceVariables, ["previous.bodyHtml"], ""), sourceVariables, "Optional upstream HTML field to parse when no text body is available.") +
    workflowOutputVariablesListHtml(sourceVariables, "Available upstream variables") +
  "</div>";
}

function workflowCoordinatorQueueSettingsHtml(node) {
  const variables = workflowAvailableOutputVariablesForNode(node, { includeFallback: false });
  return workflowCoordinatorToolSettingsHtml(node, variables, {
    mappingFields: ["projectNamePath", "requestPath"],
    projectNameFallbacks: ["previous.projectName", "projectName", "previous.fields.projectName"],
    requestFallbacks: ["previous.request", "request", "previous.fields.request", "fields.request"],
    workflowTemplateField: "workflowTemplate",
    workflowTemplateHint: "Coordinator workflow to queue. Leave blank only when upstream output provides workflowTemplateId.",
    variablesLabel: "Available variables"
  });
}

function workflowDashboardNotificationSettingsHtml(node, options) {
  const settings = options || {};
  const primitive = workflowPrimitiveById("notify.dashboard") || workflowPrimitiveById(node.role || "") || { label: "Dashboard notification" };
  const config = node.config || {};
  const variables = Array.isArray(settings.variables) ? settings.variables : workflowAvailableOutputVariablesForNode(node);
  const description = settings.description ? "<p>" + escapeHtml(settings.description) + "</p>" : "";
  return "<section class='workflow-agent-settings workflow-dashboard-notification-settings'>" +
    "<h4>" + escapeHtml(settings.heading || primitive.label || "Dashboard notification") + " configuration</h4>" +
    description +
    workflowVariableSelectFieldHtml("Title source", "titlePath", config.titlePath || "", variables, "Optional upstream field for the notification title.") +
    workflowVariableSelectFieldHtml("Message source", "messagePath", config.messagePath || workflowPreferredNotificationMessagePath(variables), variables, "Choose the upstream field that should become the notification message.") +
    "<label><span>Severity</span><select data-workflow-node-config-field='severity'>" + workflowPrimitiveSettingOptionsHtml([{ value: "auto", label: "Auto from run status" }, { value: "info", label: "Info" }, { value: "warning", label: "Warning" }, { value: "critical", label: "Critical" }], config.severity === "all" ? "auto" : config.severity || "auto") + "</select><small>Auto maps successful runs to info, warnings to warning, and failures to critical.</small></label>" +
    workflowOutputVariablesListHtml(variables, settings.variablesLabel || "Available upstream variables") +
    workflowAdvancedSettingsDetailsHtml(
      "<label><span>Title fallback</span><input data-workflow-node-config-field='title' value='" + escapeAttr(config.title || "Workflow notification") + "' placeholder='Workflow notification'></label>" +
      "<label><span>Message fallback</span><textarea data-workflow-node-config-field='message' rows='3' placeholder='Describe the workflow result'>" + escapeHtml(config.message || "") + "</textarea></label>" +
      workflowRawJsonFieldHtml("Raw notification JSON", JSON.stringify(portableWorkflowNode(node), null, 2))
    ) +
  "</section>";
}

function workflowPreferredNotificationMessagePath(variables) {
  const preferred = ["previous.statusMessage", "previous.request", "previous.message", "previous.status", "previous.projectPath", "previous.runId", "previous.output"];
  for (let index = 0; index < preferred.length; index += 1) {
    if ((variables || []).some(function(variable) { return variable.path === preferred[index]; })) {
      return preferred[index];
    }
  }
  return variables && variables[0] ? variables[0].path : "";
}

function workflowVariableSelectFieldHtml(label, field, selected, variables, hint) {
  const values = Array.isArray(variables) ? variables.slice() : [];
  if (!selected) {
    values.unshift({ path: "", label: "No mapping", detail: "Use fallback value" });
  }
  if (selected && !values.some(function(variable) { return variable.path === selected; })) {
    values.unshift({ path: selected, label: selected, detail: "Current value" });
  }
  const options = values.length
    ? values.map(function(variable) {
      return "<option value='" + escapeAttr(variable.path) + "'" + (variable.path === selected ? " selected" : "") + ">" + escapeHtml(workflowVariableOptionLabel(variable)) + "</option>";
    }).join("")
    : "<option value='" + escapeAttr(selected || "") + "' selected>" + escapeHtml(selected || "No upstream variables") + "</option>";
  return "<label><span>" + escapeHtml(label) + "</span><select data-workflow-node-config-field='" + escapeAttr(field) + "'>" + options + "</select><small>" + escapeHtml(hint || "") + "</small></label>";
}

function workflowVariableInputFieldHtml(label, field, selected, variables, hint) {
  const values = workflowUniqueVariables(Array.isArray(variables) ? variables : []);
  const datalistId = "workflow-variable-options-" + field;
  return "<label><span>" + escapeHtml(label) + "</span><input data-workflow-node-config-field='" + escapeAttr(field) + "' list='" + escapeAttr(datalistId) + "' value='" + escapeAttr(selected || "") + "' placeholder='Choose a variable or type a value'><datalist id='" + escapeAttr(datalistId) + "'>" +
    values.map(function(variable) {
      return "<option value='" + escapeAttr(variable.path) + "'>" + escapeHtml(workflowVariableOptionLabel(variable)) + "</option>";
    }).join("") +
    "</datalist><small>" + escapeHtml(hint || "") + "</small></label>";
}

function workflowVariableComboFieldHtml(label, field, selected, variables, hint) {
  const values = workflowUniqueVariables(Array.isArray(variables) ? variables : []);
  const datalistId = "workflow-variable-combo-options-" + field;
  const displayValue = workflowVariableComboDisplayValue(selected, values);
  return "<label><span>" + escapeHtml(label) + "</span><input data-workflow-node-config-field='" + escapeAttr(field) + "' data-workflow-variable-value-map='true' list='" + escapeAttr(datalistId) + "' value='" + escapeAttr(displayValue) + "' placeholder='Choose a variable or type text'><datalist id='" + escapeAttr(datalistId) + "'>" +
    values.map(function(variable) {
      const display = workflowVariableDisplayPath(variable.path);
      return "<option value='" + escapeAttr(display) + "' data-workflow-variable-path='" + escapeAttr(variable.path) + "'>" + escapeHtml(variable.detail || variable.label || variable.path) + "</option>";
    }).join("") +
    "</datalist><small>" + escapeHtml(hint || "") + "</small></label>";
}

function workflowVariableComboDisplayValue(selected, variables) {
  const value = String(selected || "").trim();
  if (!value) {
    return "";
  }
  const match = workflowUniqueVariables(Array.isArray(variables) ? variables : []).find(function(variable) {
    return variable.path === value;
  });
  return match ? workflowVariableDisplayPath(match.path) : workflowVariableDisplayPath(value);
}

function workflowTemplateInputFieldHtml(label, field, selected, variables, hint) {
  const templateOptions = workflowTemplateChooserOptions();
  const values = workflowUniqueVariables((Array.isArray(variables) ? variables : []).concat(templateOptions));
  const datalistId = "workflow-template-options-" + field;
  return "<label><span>" + escapeHtml(label) + "</span><input data-workflow-node-config-field='" + escapeAttr(field) + "' list='" + escapeAttr(datalistId) + "' value='" + escapeAttr(selected || "") + "' placeholder='Choose a workflow template or variable'><datalist id='" + escapeAttr(datalistId) + "'>" +
    values.map(function(variable) {
      return "<option value='" + escapeAttr(variable.path) + "'>" + escapeHtml(variable.label || variable.detail || variable.path) + "</option>";
    }).join("") +
    "</datalist><small>" + escapeHtml(hint || "") + "</small></label>";
}

function workflowTemplateSelectFieldHtml(label, field, selected, hint) {
  const options = [{ value: "", label: "Use upstream workflowTemplateId" }].concat(workflowTemplateChooserOptions().map(function(option) {
    return { value: option.path, label: option.label || option.path };
  }));
  return "<label><span>" + escapeHtml(label) + "</span><select data-workflow-node-config-field='" + escapeAttr(field) + "'>" + workflowPrimitiveSettingOptionsHtml(options, selected || "") + "</select><small>" + escapeHtml(hint || "") + "</small></label>";
}

function workflowCoordinatorTemplateGuidanceHtml(selected, variables) {
  const value = String(selected || "").trim();
  if (value) {
    return "";
  }
  const templatePath = workflowCoordinatorTemplateVariablePath(variables);
  if (templatePath) {
    return "";
  }
  return "<div class='workflow-settings-note workflow-mapping-warning workflow-template-guidance'><strong>Workflow template needed</strong><small>Use upstream workflowTemplateId is only valid when the previous step returns workflowTemplateId. Choose Single agent coding for project work, or update the upstream output schema to include workflowTemplateId.</small></div>";
}

function workflowCoordinatorMappingFieldGuidanceHtml(label, selected, variables, options) {
  const settings = options || {};
  const value = String(selected || "").trim();
  const paths = workflowUniqueVariables(Array.isArray(variables) ? variables : []).map(function(variable) {
    return variable.path;
  });
  if (!value) {
    return settings.required
      ? "<div class='workflow-settings-note workflow-mapping-warning workflow-field-guidance'><strong>" + escapeHtml(label) + " needed</strong><small>" + escapeHtml(settings.missing || "Choose an upstream value or type a literal value.") + "</small></div>"
      : "";
  }
  if (paths.indexOf(value) >= 0) {
    return "";
  }
  if (workflowMappingValueIsVariableLike(value)) {
    return "<div class='workflow-settings-note workflow-mapping-warning workflow-field-guidance'><strong>" + escapeHtml(label) + " mapping unavailable</strong><small>The selected value " + escapeHtml(value) + " is not available from the previous step. Choose one of the listed upstream values or type a literal value.</small></div>";
  }
  return "";
}

function workflowCoordinatorTemplateVariablePath(variables) {
  const matches = workflowUniqueVariables(Array.isArray(variables) ? variables : []).filter(function(variable) {
    return workflowVariablePathIsTemplateId(variable && variable.path);
  });
  return matches.length ? matches[0].path : "";
}

function workflowTemplateOptionDisplayName(value) {
  const match = workflowTemplateChooserOptions().find(function(option) {
    return option.path === value;
  });
  return match && match.label ? match.label : value;
}

function workflowTemplateChooserOptions() {
  const templates = shellState.settings && shellState.settings.workflowBuilder && Array.isArray(shellState.settings.workflowBuilder.templates)
    ? shellState.settings.workflowBuilder.templates
    : [];
  const fromServer = templates.map(function(template) {
    return {
      path: template.id,
      label: workflowTemplateLabel(template),
      detail: "Workflow template"
    };
  }).filter(function(option) {
    return option.path;
  });
  const fallback = [
    { path: "single-agent-coding", label: "Single agent coding", detail: "Workflow template" },
    { path: "coding-implementation", label: "Full coordinator workflow", detail: "Workflow template" },
    { path: "research-memo", label: "Research memo", detail: "Workflow template" },
    { path: "browser-qa", label: "Browser QA", detail: "Workflow template" }
  ];
  return workflowUniqueVariables(fromServer.length ? fromServer.concat(fallback) : fallback);
}

function workflowTemplateLabel(template) {
  if (!template || !template.id) {
    return "Workflow template";
  }
  const labels = {
    "single-agent-coding": "Single agent coding",
    "coding-implementation": "Full coordinator workflow",
    "research-memo": "Research memo",
    "browser-qa": "Browser QA"
  };
  return labels[template.id] || titleCase(String(template.id).replace(/[._-]+/g, " "));
}

function workflowAvailableOutputVariablesForNode(node, options) {
  const includeFallback = !options || options.includeFallback !== false;
  const draft = shellState.settings.draft || {};
  const nodes = Array.isArray(draft.nodes) ? draft.nodes : [];
  const connectors = Array.isArray(draft.connectors) ? draft.connectors : workflowConnectorsFromNodes(nodes);
  const upstreamIds = connectors.filter(function(connector) {
    return connector && connector.to === node.id;
  }).map(function(connector) {
    return connector.from;
  });
  const upstreamNodes = nodes.filter(function(candidate) {
    return upstreamIds.indexOf(candidate.id) >= 0;
  });
  const sourceNodes = upstreamNodes.length ? upstreamNodes : nodes.slice(0, Math.max(0, nodes.findIndex(function(candidate) { return candidate.id === node.id; })));
  const variables = [];
  sourceNodes.forEach(function(source) {
    workflowOutputVariablesForNode(source).forEach(function(variable) {
      variables.push({
        path: "previous." + variable.path,
        label: (source.label || source.role || "Previous step") + " · " + variable.label,
        detail: variable.detail
      });
    });
  });
  return workflowUniqueVariables(variables.length || !includeFallback ? variables : workflowDefaultCoordinatorVariables());
}

function workflowDefaultCoordinatorVariables() {
  return [
    { path: "previous.projectName", label: "Previous output · projectName", detail: "Project name" },
    { path: "previous.projectPath", label: "Previous output · projectPath", detail: "Project path" },
    { path: "previous.request", label: "Previous output · request", detail: "Coordinator request" },
    { path: "previous.workflowTemplateId", label: "Previous output · workflowTemplateId", detail: "Workflow template" }
  ];
}

function workflowPreferredVariablePath(variables, preferredPaths, fallback) {
  const paths = workflowUniqueVariables(Array.isArray(variables) ? variables : []).map(function(variable) {
    return variable.path;
  });
  for (let index = 0; index < preferredPaths.length; index += 1) {
    if (paths.indexOf(preferredPaths[index]) >= 0) {
      return preferredPaths[index];
    }
  }
  return fallback || "";
}

function workflowPreferredMappingPath(variables, configured, preferredPaths, fallback) {
  const configuredValue = String(configured || "").trim();
  const paths = workflowUniqueVariables(Array.isArray(variables) ? variables : []).map(function(variable) {
    return variable.path;
  });
  if (configuredValue && paths.indexOf(configuredValue) >= 0) {
    return configuredValue;
  }
  const preferred = workflowPreferredVariablePath(variables, preferredPaths, fallback);
  if (!configuredValue) {
    return preferred;
  }
  const staleVariableNames = [
    "projectName", "projectPath", "request", "workflowTemplateId", "subject", "bodyText",
    "previous.projectName", "previous.projectPath", "previous.request", "previous.workflowTemplateId", "previous.subject", "previous.bodyText",
    "fields.projectName", "fields.projectPath", "fields.request", "fields.workflowTemplateId",
    "previous.fields.projectName", "previous.fields.projectPath", "previous.fields.request", "previous.fields.workflowTemplateId"
  ];
  if (staleVariableNames.indexOf(configuredValue) >= 0 || configuredValue.indexOf("previous.") === 0 || configuredValue.indexOf("fields.") === 0) {
    return preferred;
  }
  return configuredValue;
}

function workflowCoordinatorMappingIssues(variables, config, fields) {
  const paths = workflowUniqueVariables(Array.isArray(variables) ? variables : []).map(function(variable) {
    return variable.path;
  });
  const labels = {
    projectNamePath: "Project name",
    projectPathPath: "Project path",
    requestPath: "Request",
    workflowTemplatePath: "Workflow template"
  };
  return (fields || []).map(function(field) {
    const value = String(config && config[field] || "").trim();
    if (field === "workflowTemplatePath" && String(config && (config.workflowTemplate || config.defaultWorkflowTemplate) || "").trim()) {
      return null;
    }
    if (!value || paths.indexOf(value) >= 0 || !workflowMappingValueIsVariableLike(value)) {
      return null;
    }
    return (labels[field] || field) + " mapping '" + workflowVariableDisplayPath(value) + "' is not available from the selected output.";
  }).filter(Boolean);
}

function workflowNodeMappingIssues(node) {
  if (!node) {
    return [];
  }
  if (node.type === "agent" && !workflowNodeIsCoordinatorHandoff(node) && workflowAgentHasTool(node, "coordinator.queue-from-request")) {
    return workflowCoordinatorMappingIssues(workflowOutputVariablesForNode(node), node.config || {}, ["projectNamePath", "requestPath", "workflowTemplatePath"]);
  }
  if (node.role === "coordinator.queue-from-request") {
    return workflowCoordinatorMappingIssues(workflowAvailableOutputVariablesForNode(node, { includeFallback: false }), node.config || {}, ["projectNamePath", "requestPath", "workflowTemplatePath"]);
  }
  return [];
}

function workflowCoordinatorWorkflowTemplateConfigured(node) {
  if (!node) {
    return false;
  }
  const config = node.config || {};
  if (String(config.workflowTemplate || config.defaultWorkflowTemplate || "").trim()) {
    return true;
  }
  const variables = node.type === "agent" && !workflowNodeIsCoordinatorHandoff(node)
    ? workflowOutputVariablesForNode(node)
    : workflowAvailableOutputVariablesForNode(node, { includeFallback: false });
  return workflowVariablesIncludeTemplateId(variables);
}

function workflowCoordinatorRequestConfigured(node) {
  if (!node) {
    return false;
  }
  const config = node.config || {};
  if (String(config.request || "").trim()) {
    return true;
  }
  const variables = node.type === "agent" && !workflowNodeIsCoordinatorHandoff(node)
    ? workflowOutputVariablesForNode(node)
    : workflowAvailableOutputVariablesForNode(node, { includeFallback: false });
  return workflowCoordinatorMappingValueConfigured(config.requestPath, variables);
}

function workflowCoordinatorMappingValueConfigured(value, variables) {
  const text = String(value || "").trim();
  if (!text) {
    return false;
  }
  const paths = workflowUniqueVariables(Array.isArray(variables) ? variables : []).map(function(variable) {
    return variable.path;
  });
  return paths.indexOf(text) >= 0 || !workflowMappingValueIsVariableLike(text);
}

function workflowVariablesIncludeTemplateId(variables) {
  return workflowUniqueVariables(Array.isArray(variables) ? variables : []).some(function(variable) {
    return workflowVariablePathIsTemplateId(variable && variable.path);
  });
}

function workflowVariablePathIsTemplateId(path) {
  const value = String(path || "");
  return value === "workflowTemplateId" ||
    value === "previous.workflowTemplateId" ||
    value === "fields.workflowTemplateId" ||
    value === "previous.fields.workflowTemplateId";
}

function workflowMappingValueIsVariableLike(value) {
  const text = String(value || "").trim();
  if (!text) {
    return false;
  }
  const known = [
    "projectName", "projectPath", "request", "workflowTemplateId", "subject", "bodyText", "fields",
    "output", "runId", "message", "title"
  ];
  if (known.indexOf(text) >= 0) {
    return true;
  }
  return text.indexOf("previous.") === 0 || text.indexOf("fields.") === 0;
}

function workflowMappingWarningsHtml(issues) {
  if (!issues || !issues.length) {
    return "";
  }
  return "<div class='workflow-settings-note workflow-mapping-warning'><strong>Variable mapping issue</strong>" +
    issues.map(function(issue) {
      return "<small>" + escapeHtml(issue) + "</small>";
    }).join("") +
  "</div>";
}

function workflowNodeValidationGuidanceHtml(node) {
  if (!node || typeof workflowNodeIssues !== "function") {
    return "";
  }
  const issues = workflowNodeIssues(node);
  if (!issues.length) {
    return "";
  }
  return "<div class='workflow-settings-note workflow-mapping-warning workflow-validation-guidance'><strong>Setup needed</strong>" +
    issues.map(function(issue) {
      return "<small>" + escapeHtml(workflowNodeIssueGuidance(issue, node)) + "</small>";
    }).join("") +
  "</div>";
}

function workflowNodeIssueGuidance(issue, node) {
  const text = String(issue || "");
  if (/workflow template|workflowTemplateId/i.test(text)) {
    return "Workflow template: choose Single agent coding for project work, or keep upstream selection only when the previous step returns workflowTemplateId.";
  }
  if (/request/i.test(text)) {
    return "Request: choose an upstream request field or type the exact work request to send to the coordinator.";
  }
  if (/project path/i.test(text)) {
    return "Project path: use an upstream projectPath when available; otherwise the coordinator uses the workflow run workspace.";
  }
  if (/project name/i.test(text)) {
    return "Project name: choose an upstream projectName or type a literal project name.";
  }
  if (/mapping .*not available|mapping unavailable/i.test(text)) {
    return text + " Choose one of the available variables listed in this panel, or type a literal value.";
  }
  return text;
}

function workflowOutputVariablesForNode(node) {
  if (!node) {
    return [];
  }
  if (node.role === "email.parse-work-request") {
    const customFields = workflowEmailParserFieldRows(workflowEmailParserFieldsValue(node.config || {})).map(function(row) {
      return { path: "fields." + row.name, label: "fields." + row.name, detail: "Custom parsed email variable" };
    });
    return workflowUniqueVariables([
      { path: "projectName", label: "projectName", detail: "Parsed project name" },
      { path: "request", label: "request", detail: "Parsed work request" },
      { path: "subject", label: "subject", detail: "Email subject" },
      { path: "bodyText", label: "bodyText", detail: "Full plain text email body" },
      { path: "fields", label: "fields", detail: "All parsed custom variables" },
      { path: "valid", label: "valid", detail: "Whether required fields were parsed" },
      { path: "errors", label: "errors", detail: "Parser validation errors" },
      { path: "rawFields", label: "rawFields", detail: "All keyed email fields" }
    ].concat(customFields));
  }
  if (node.role === "coordinator.queue-from-request") {
    return [
      { path: "runId", label: "runId", detail: "Queued coordinator run id" },
      { path: "workflowTemplateId", label: "workflowTemplateId", detail: "Queued workflow template" },
      { path: "projectPath", label: "projectPath", detail: "Queued project path" },
      { path: "projectName", label: "projectName", detail: "Queued project name" },
      { path: "request", label: "request", detail: "Queued work request" },
      { path: "status", label: "status", detail: "Queued run status" },
      { path: "statusMessage", label: "statusMessage", detail: "Readable queued run status" }
    ];
  }
  if (node.role === "flow.branch" || node.role === "flow.filter") {
    const passthroughVariables = workflowAvailableOutputVariablesForNode(node, { includeFallback: false }).map(function(variable) {
      const path = String(variable.path || "").replace(/^previous\\./, "");
      return {
        path,
        label: path,
        detail: variable.detail || "Passed through upstream value"
      };
    }).filter(function(variable) {
      return variable.path;
    });
    const controlVariables = node.role === "flow.branch"
      ? [
        { path: "branchId", label: "branchId", detail: "Selected branch id" },
        { path: "branchLabel", label: "branchLabel", detail: "Selected branch label" },
        { path: "matched", label: "matched", detail: "Whether a branch matched" },
        { path: "input", label: "input", detail: "Original branch input" }
      ]
      : [
        { path: "passed", label: "passed", detail: "Whether the filter passed" },
        { path: "output", label: "output", detail: "Filtered output" }
      ];
    return workflowUniqueVariables(passthroughVariables.concat(controlVariables));
  }
  if (node.type === "agent" && !workflowNodeIsCoordinatorHandoff(node) && workflowAgentUsesStructuredOutput(node)) {
    const config = node.config || {};
    if (config.outputSchema && typeof config.outputSchema === "object" && !Array.isArray(config.outputSchema)) {
      return workflowVariablesFromObject(config.outputSchema);
    }
    if (typeof config.outputSchema === "string") {
      const schemaVariables = workflowVariablesFromOutputSchemaText(config.outputSchema);
      if (schemaVariables.length) {
        return schemaVariables;
      }
    }
    const parsed = workflowParseJsonObject(workflowAgentOutputJsonSampleValue(config));
    const variables = parsed ? workflowVariablesFromObject(parsed) : [];
    return variables.length ? variables : [];
  }
  if (node.role === "data.template") {
    return [{ path: "output", label: "output", detail: "Rendered template output" }];
  }
  const contract = workflowNodeOutputContract(node);
  return contract ? [{ path: "output", label: "output", detail: contract }] : [];
}

function workflowVariablesFromOutputSchemaText(value) {
  const parsed = workflowParseJsonObject(value);
  if (!parsed) {
    return [];
  }
  return workflowVariablesFromJsonSchema(parsed);
}

function workflowVariablesFromJsonSchema(schema, prefix) {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) {
    return [];
  }
  const properties = schema.properties && typeof schema.properties === "object" && !Array.isArray(schema.properties)
    ? schema.properties
    : null;
  if (!properties) {
    return workflowVariablesFromObject(schema, prefix);
  }
  const variables = [];
  Object.keys(properties).forEach(function(key) {
    const path = prefix ? prefix + "." + key : key;
    const property = properties[key] || {};
    const nested = property && typeof property === "object" && !Array.isArray(property) ? property : {};
    if (nested.properties && typeof nested.properties === "object" && !Array.isArray(nested.properties)) {
      variables.push.apply(variables, workflowVariablesFromJsonSchema(nested, path));
    } else {
      variables.push({ path, label: path, detail: workflowJsonSchemaTypeLabel(nested) });
    }
  });
  return variables;
}

function workflowJsonSchemaTypeLabel(schema) {
  const type = schema && schema.type !== undefined ? schema.type : "value";
  return Array.isArray(type) ? type.join(" | ") : String(type || "value");
}

function workflowAgentUsesStructuredOutput(node) {
  const formatter = String(node && node.outputFormatter || "Structured JSON").trim().toLowerCase();
  return formatter === "structured json" || formatter === "json" || formatter === "structured-json";
}

function workflowParseJsonObject(value) {
  if (!value || typeof value !== "string") {
    return null;
  }
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch (_error) {
    return null;
  }
}

function workflowVariablesFromObject(value, prefix) {
  const variables = [];
  Object.keys(value || {}).forEach(function(key) {
    const path = prefix ? prefix + "." + key : key;
    const child = value[key];
    if (child && typeof child === "object" && !Array.isArray(child)) {
      variables.push.apply(variables, workflowVariablesFromObject(child, path));
    } else {
      variables.push({ path, label: path, detail: workflowVariableTypeLabel(child) });
    }
  });
  return variables;
}

function workflowVariableTypeLabel(value) {
  if (Array.isArray(value)) return "array";
  if (value === null) return "value";
  return typeof value === "string" ? "text" : typeof value;
}

function workflowUniqueVariables(variables) {
  const seen = new Set();
  return (variables || []).filter(function(variable) {
    if (!variable || !variable.path || seen.has(variable.path)) {
      return false;
    }
    seen.add(variable.path);
    return true;
  });
}

function workflowOutputVariablesListHtml(variables, title) {
  const values = workflowUniqueVariables(variables || []);
  if (!values.length) {
    return "";
  }
  return "<div class='workflow-output-variables'><b>" + escapeHtml(title || "Available variables") + "</b><div>" + values.map(function(variable) {
    return "<code title='" + escapeAttr(variable.detail || variable.path) + "'>" + escapeHtml(workflowVariableDisplayPath(variable.path)) + "</code>";
  }).join("") + "</div></div>";
}

function workflowVariableOptionLabel(variable) {
  const label = variable && variable.label ? variable.label : variable && variable.path ? variable.path : "";
  return workflowVariableDisplayPath(label || variable.detail || "");
}

function workflowVariableDisplayPath(path) {
  return String(path || "").replace(/^Previous output · /, "").replace(/^previous\\./, "");
}

function workflowCoordinatorProjectOptions(variables) {
  const projects = typeof workflowKnownProjectOptions === "function" ? workflowKnownProjectOptions() : [];
  return workflowUniqueVariables((Array.isArray(variables) ? variables : []).concat(projects.map(function(project) {
    return { path: project.name, label: project.name, detail: project.path || "Project" };
  })));
}

function workflowScheduleSettingsHtml(node) {
  const config = node.config || {};
  normalizeWorkflowScheduleConfigForUi(config);
  const intervalMs = workflowScheduleIntervalValue(config);
  const timezone = config.timezone || workflowBrowserTimezone();
  const startTime = config.startTime || workflowDefaultScheduleStartTime();
  const duplicateWindow = config.duplicateRunWindow || config.duplicateRunWindowMinutes || "30m";
  return "<section class='workflow-agent-settings workflow-schedule-settings'>" +
    "<h4>Schedule Trigger</h4>" +
    "<label><span>Run every</span><select data-workflow-node-config-field='intervalMs' data-workflow-node-config-type='number'>" + workflowScheduleIntervalOptionsHtml(intervalMs) + "</select><small>Pick the cadence for this workflow. The first run uses the start time below.</small></label>" +
    workflowScheduleDaysChecklistHtml(config.daysOfWeek) +
    "<div class='workflow-schedule-window-row'>" +
      "<label><span>Window start</span><input type='time' data-workflow-node-config-field='activeStartTime' value='" + escapeAttr(config.activeStartTime || "") + "'><small>Optional local start time.</small></label>" +
      "<label><span>Window end</span><input type='time' data-workflow-node-config-field='activeEndTime' value='" + escapeAttr(config.activeEndTime || "") + "'><small>Optional local end time.</small></label>" +
    "</div>" +
    "<label><span>Start time</span><input type='datetime-local' data-workflow-node-config-field='startTime' value='" + escapeAttr(startTime) + "'><small>Defaults to the next hour in the selected timezone.</small></label>" +
    workflowAdvancedSettingsDetailsHtml(
      "<label><span>Timezone</span><select data-workflow-node-config-field='timezone'>" + workflowTimezoneOptionsHtml(timezone) + "</select><small>Detected from this browser: " + escapeHtml(workflowBrowserTimezone()) + ".</small></label>" +
      "<label><span>Duplicate-run window</span><select data-workflow-node-config-field='duplicateRunWindow'>" + workflowScheduleDuplicateWindowOptionsHtml(duplicateWindow) + "</select><small>Prevents accidental duplicate runs when a schedule fires again quickly.</small></label>" +
      workflowRawJsonFieldHtml("Raw trigger JSON", JSON.stringify(portableWorkflowNode(node), null, 2))
    ) +
  "</section>";
}

function workflowScheduleDaysChecklistHtml(selectedDays) {
  const days = [
    ["1", "Mon"],
    ["2", "Tue"],
    ["3", "Wed"],
    ["4", "Thu"],
    ["5", "Fri"],
    ["6", "Sat"],
    ["0", "Sun"]
  ];
  const selected = selectedDays === undefined || selectedDays === null || String(selectedDays || "").trim() === ""
    ? days.map(function(day) { return day[0]; })
    : Array.isArray(selectedDays) ? selectedDays.map(String) : String(selectedDays || "").split(/[,\\s]+/).filter(Boolean);
  const checkedLabels = days.filter(function(day) { return selected.indexOf(day[0]) >= 0; }).map(function(day) { return day[1]; });
  const summary = workflowScheduleDaysSummaryText(checkedLabels);
  const value = checkedLabels.length === days.length ? "" : selected.join(",");
  return "<div class='workflow-schedule-days-control'><span>Run days</span><input type='hidden' data-workflow-node-config-field='daysOfWeek' value='" + escapeAttr(value) + "'><details class='settings-checklist workflow-schedule-days-checklist'><summary>" + escapeHtml(summary) + "</summary><div>" +
    days.map(function(day) {
      return "<label><input type='checkbox' value='" + escapeAttr(day[0]) + "' data-checklist-label='" + escapeAttr(day[1]) + "' data-workflow-schedule-day" + (selected.indexOf(day[0]) >= 0 ? " checked" : "") + "><span>" + escapeHtml(day[1]) + "</span></label>";
    }).join("") +
  "</div></details><small>Choose the days this schedule is allowed to run.</small></div>";
}

function workflowScheduleDaysSummaryText(labels) {
  const orderedDays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const selected = Array.isArray(labels) ? labels : [];
  const ordered = orderedDays.filter(function(day) {
    return selected.indexOf(day) >= 0;
  });
  if (ordered.length === orderedDays.length) {
    return "Every Day";
  }
  if (ordered.length === 0) {
    return "No days";
  }
  return ordered.join(", ");
}

function workflowScheduleIntervalValue(config) {
  const interval = workflowScheduleIntervalTextValue(config && config.interval);
  const raw = config && config.intervalMs !== undefined && config.intervalMs !== "" ? Number(config.intervalMs) : undefined;
  if (interval && (raw === undefined || (raw === 3600000 && interval !== 3600000))) {
    return interval;
  }
  if (config && config.intervalMs !== undefined && config.intervalMs !== "") {
    return Number(config.intervalMs) || 3600000;
  }
  return interval || 3600000;
}

function workflowScheduleIntervalTextValue(value) {
  const interval = String(value || "").trim().toLowerCase();
  const named = {
    "15m": 900000,
    "30m": 1800000,
    "1h": 3600000,
    "2h": 7200000,
    "6h": 21600000,
    "12h": 43200000,
    "1d": 86400000,
    "1w": 604800000,
    hourly: 3600000,
    daily: 86400000,
    weekly: 604800000
  };
  if (named[interval]) {
    return named[interval];
  }
  const minutes = interval.match(/^(\\d+)\\s*(m|min|minute|minutes)$/);
  if (minutes) {
    return Number(minutes[1]) * 60000;
  }
  const hours = interval.match(/^(\\d+)\\s*(h|hr|hour|hours)$/);
  if (hours) {
    return Number(hours[1]) * 3600000;
  }
  const days = interval.match(/^(\\d+)\\s*(d|day|days)$/);
  if (days) {
    return Number(days[1]) * 86400000;
  }
  const weeks = interval.match(/^(\\d+)\\s*(w|week|weeks)$/);
  if (weeks) {
    return Number(weeks[1]) * 604800000;
  }
  return 0;
}

function normalizeWorkflowScheduleConfigForUi(config) {
  if (!config) {
    return;
  }
  const interval = workflowScheduleIntervalTextValue(config.interval);
  const raw = config.intervalMs !== undefined && config.intervalMs !== "" ? Number(config.intervalMs) : undefined;
  if (interval && (raw === undefined || (raw === 3600000 && interval !== 3600000))) {
    config.intervalMs = interval;
    delete config.interval;
  }
  if ((config.daysOfWeek === undefined || config.daysOfWeek === "") && config.runDays) {
    const days = workflowScheduleRunDaysValue(config.runDays);
    if (days.length > 0 && days.length < 7) {
      config.daysOfWeek = days;
    } else if (days.length === 7) {
      config.daysOfWeek = "";
    }
    delete config.runDays;
  }
}

function workflowScheduleRunDaysValue(value) {
  const dayMap = {
    sun: "0",
    sunday: "0",
    mon: "1",
    monday: "1",
    tue: "2",
    tues: "2",
    tuesday: "2",
    wed: "3",
    wednesday: "3",
    thu: "4",
    thur: "4",
    thurs: "4",
    thursday: "4",
    fri: "5",
    friday: "5",
    sat: "6",
    saturday: "6"
  };
  return String(value || "").split(/[,;\\s]+/).map(function(item) {
    const key = item.trim().toLowerCase();
    if (/^[0-6]$/.test(key)) {
      return key;
    }
    return dayMap[key] || "";
  }).filter(Boolean);
}

function workflowScheduleIntervalOptionsHtml(selected) {
  const options = [
    { value: 900000, label: "Every 15 minutes" },
    { value: 1800000, label: "Every 30 minutes" },
    { value: 3600000, label: "Hourly" },
    { value: 7200000, label: "Every 2 hours" },
    { value: 21600000, label: "Every 6 hours" },
    { value: 43200000, label: "Every 12 hours" },
    { value: 86400000, label: "Daily" },
    { value: 604800000, label: "Weekly" }
  ];
  const selectedValue = String(selected || 3600000);
  return options.map(function(option) {
    return "<option value='" + escapeAttr(option.value) + "'" + (String(option.value) === selectedValue ? " selected" : "") + ">" + escapeHtml(option.label) + "</option>";
  }).join("");
}

function workflowBrowserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch (_error) {
    return "UTC";
  }
}

function workflowTimezoneOptionsHtml(selected) {
  const detected = workflowBrowserTimezone();
  const values = [
    detected,
    "UTC",
    "America/Los_Angeles",
    "America/Denver",
    "America/Chicago",
    "America/New_York",
    "Europe/London",
    "Europe/Paris",
    "Asia/Tokyo",
    "Australia/Sydney"
  ].filter(function(value, index, array) {
    return value && array.indexOf(value) === index;
  });
  const selectedValue = selected || detected || "UTC";
  if (values.indexOf(selectedValue) < 0) {
    values.unshift(selectedValue);
  }
  return values.map(function(value) {
    const label = value === detected ? value + " (detected)" : value;
    return "<option value='" + escapeAttr(value) + "'" + (value === selectedValue ? " selected" : "") + ">" + escapeHtml(label) + "</option>";
  }).join("");
}

function workflowDefaultScheduleStartTime() {
  const date = new Date();
  date.setMinutes(0, 0, 0);
  date.setHours(date.getHours() + 1);
  return workflowDatetimeLocalValue(date);
}

function workflowDatetimeLocalValue(date) {
  const pad = function(value) {
    return String(value).padStart(2, "0");
  };
  return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate()) + "T" + pad(date.getHours()) + ":" + pad(date.getMinutes());
}

function workflowScheduleDuplicateWindowOptionsHtml(selected) {
  const options = [
    { value: "none", label: "No duplicate protection" },
    { value: "5m", label: "5 minutes" },
    { value: "15m", label: "15 minutes" },
    { value: "30m", label: "30 minutes" },
    { value: "1h", label: "1 hour" },
    { value: "6h", label: "6 hours" }
  ];
  const selectedValue = String(selected || "30m");
  return options.map(function(option) {
    return "<option value='" + escapeAttr(option.value) + "'" + (option.value === selectedValue ? " selected" : "") + ">" + escapeHtml(option.label) + "</option>";
  }).join("");
}

function workflowGmailSetupHtml(node) {
  const accounts = workflowConnectedOAuthConnectorAccounts(Array.isArray(shellState.settingsCatalogs.oauthAccounts) ? shellState.settingsCatalogs.oauthAccounts : []);
  const config = node.config || {};
  const selected = config.accountId || "";
  const selectedScopes = workflowGmailSelectedScopes(node);
  const gmailEvents = workflowPrimitiveCatalog().filter(function(primitive) {
    return String(primitive.id || "").indexOf("gmail.") === 0;
  });
  return "<section class='workflow-gmail-setup'>" +
    "<div class='workflow-gmail-app'><span>App</span><b>" + workflowIconHtml(workflowConnectorIconSpec("gmail", "fa-solid fa-envelope")) + " Gmail</b></div>" +
    "<label><span>" + (node.type === "trigger" ? "Trigger event" : "Operation") + "</span><select data-workflow-node-field='role'>" +
      gmailEvents.map(function(event) {
        return "<option value='" + escapeAttr(event.id) + "'" + (event.id === node.role ? " selected" : "") + ">" + escapeHtml(workflowGmailOperationLabel(event)) + "</option>";
      }).join("") +
    "</select></label>" +
    "<label><span>Account</span><div class='workflow-gmail-account-row'><select data-workflow-node-config-field='accountId'>" +
      "<option value=''>Connect Gmail</option>" +
      accounts.map(function(account) {
        const label = gmailAccountDisplayName(account) + " · " + gmailAccountMetaText(account);
        return "<option value='" + escapeAttr(account.id) + "'" + (account.id === selected ? " selected" : "") + ">" + escapeHtml(label) + "</option>";
      }).join("") +
    "</select><button type='button' data-workflow-gmail-connect><i class='fa-brands fa-google' aria-hidden='true'></i> Sign in</button><button type='button' data-workflow-refresh-gmail-accounts title='Refresh Gmail accounts'><i class='fa-solid fa-rotate' aria-hidden='true'></i></button></div></label>" +
    workflowGmailScopesChecklistHtml(selectedScopes, "Access needed for this step") +
    "<p>Connect the app with all supported Gmail scopes once. Each workflow step should keep only the access it actually needs.</p>" +
  "</section>";
}

function workflowGmailOperationLabel(event) {
  const labels = {
    "gmail.search-messages": "Search Gmail",
    "gmail.read-message": "Read Gmail message",
    "gmail.check-processed": "Check processed email",
    "gmail.create-draft": "Create Gmail draft",
    "gmail.mark-processed": "Mark email processed"
  };
  return labels[event.id] || event.label || event.id;
}

function workflowOAuthApiConnectorIdForRole(role) {
  const connectorId = String(role || "").split(".")[0];
  return typeof workflowOAuthConnectorIds === "function" && workflowOAuthConnectorIds().indexOf(connectorId) >= 0 && connectorId !== "gmail" ? connectorId : "";
}

function workflowOAuthApiSetupHtml(node, connectorId) {
  const meta = workflowOAuthConnectorMeta(connectorId);
  const appTokenConnector = typeof workflowOAuthConnectorUsesAppToken === "function" && workflowOAuthConnectorUsesAppToken(connectorId);
  const accountsByConnector = shellState.settingsCatalogs.oauthAccountsByConnector || {};
  const accounts = workflowConnectedOAuthConnectorAccounts(Array.isArray(accountsByConnector[connectorId]) ? accountsByConnector[connectorId] : []);
  const config = node.config || {};
  const selected = config.accountId || "";
  const selectedScopes = Array.isArray(config.requiredScopes) ? config.requiredScopes.filter(Boolean) : [];
  const connectorEvents = workflowPrimitiveCatalog().filter(function(primitive) {
    return String(primitive.id || "").indexOf(connectorId + ".") === 0;
  });
  return "<section class='workflow-gmail-setup'>" +
    "<div class='workflow-gmail-app'><span>App</span><b>" + workflowIconHtml(workflowConnectorIconSpec(connectorId, meta.icon || "fa-solid fa-plug")) + " " + escapeHtml(meta.name) + "</b></div>" +
    "<label><span>" + (node.type === "trigger" ? "Trigger event" : "Operation") + "</span><select data-workflow-node-field='role'>" +
      connectorEvents.map(function(event) {
        return "<option value='" + escapeAttr(event.id) + "'" + (event.id === node.role ? " selected" : "") + ">" + escapeHtml(event.label || event.id) + "</option>";
      }).join("") +
    "</select></label>" +
    (appTokenConnector ? "<div class='connector-empty-state'><i class='fa-solid fa-key' aria-hidden='true'></i><div><b>App-token access</b><p>This step uses the configured " + escapeHtml(meta.name) + " app credentials. No account selection is required.</p></div></div>" : "<label><span>Account</span><div class='workflow-gmail-account-row'><select data-workflow-node-config-field='accountId'>" +
      "<option value=''>Connect " + escapeHtml(meta.name) + "</option>" +
      accounts.map(function(account) {
        const label = oauthConnectorAccountDisplayName(account, meta.name) + " · " + oauthConnectorAccountMetaText(account, meta.name);
        return "<option value='" + escapeAttr(account.id) + "'" + (account.id === selected ? " selected" : "") + ">" + escapeHtml(label) + "</option>";
      }).join("") +
    "</select><button type='button' data-workflow-oauth-connect='" + escapeAttr(connectorId) + "'><i class='" + escapeAttr(meta.icon || "fa-solid fa-plug") + "' aria-hidden='true'></i> Sign in</button><button type='button' data-workflow-refresh-oauth-accounts='" + escapeAttr(connectorId) + "' title='Refresh " + escapeAttr(meta.name) + " accounts'><i class='fa-solid fa-rotate' aria-hidden='true'></i></button></div></label>") +
    workflowOAuthApiScopesChecklistHtml(connectorId, selectedScopes, "Access needed for this step") +
    "<p>Keep write scopes out of the app unless this workflow needs approved write-side API access.</p>" +
  "</section>";
}

function workflowConnectedOAuthConnectorAccounts(accounts) {
  const visibleAccounts = typeof workflowVisibleOAuthConnectorAccounts === "function"
    ? workflowVisibleOAuthConnectorAccounts(accounts)
    : (Array.isArray(accounts) ? accounts : []);
  return visibleAccounts.filter(function(account) {
    return account && account.status === "connected";
  });
}

function workflowPrimitiveSettingFieldHtml(node, setting) {
  const config = node.config || {};
  const value = config[setting.name] !== undefined ? config[setting.name] : setting.defaultValue;
  const required = setting.required ? " required" : "";
  const hint = setting.hint ? "<small>" + escapeHtml(setting.hint) + "</small>" : "";
  let control = "";
  if (setting.type === "select") {
    control = "<select data-workflow-node-config-field='" + escapeAttr(setting.name) + "'" + required + ">" +
      workflowPrimitiveSettingOptionsHtml(setting.options || [], value) +
    "</select>";
  } else if (setting.type === "textarea") {
    control = "<textarea data-workflow-node-config-field='" + escapeAttr(setting.name) + "' rows='4' placeholder='" + escapeAttr(setting.placeholder || "") + "'" + required + ">" + escapeHtml(value === undefined ? "" : String(value)) + "</textarea>";
  } else if (setting.type === "checkbox") {
    control = "<input type='checkbox' data-workflow-node-config-field='" + escapeAttr(setting.name) + "'" + (value ? " checked" : "") + ">";
  } else {
    const datalistId = workflowPrimitiveSettingDatalistId(setting);
    const datalist = workflowPrimitiveSettingOptionsDatalistHtml(setting, datalistId);
    control = "<input type='" + (setting.type === "number" ? "number" : "text") + "' data-workflow-node-config-field='" + escapeAttr(setting.name) + "'" + (datalist ? " list='" + escapeAttr(datalistId) + "'" : "") + " value='" + escapeAttr(value === undefined ? "" : String(value)) + "' placeholder='" + escapeAttr(setting.placeholder || "") + "'" + required + ">" + datalist;
  }
  return "<label><span>" + escapeHtml(setting.label || setting.name) + "</span>" + control + hint + "</label>";
}

function workflowPrimitiveSettingDatalistId(setting) {
  return "workflow-setting-options-" + String(setting && setting.name || "field").replace(/[^a-z0-9_-]+/gi, "-");
}

function workflowPrimitiveSettingOptionsDatalistHtml(setting, datalistId) {
  if (!setting || !Array.isArray(setting.options) || setting.options.length === 0 || setting.type === "select") {
    return "";
  }
  return "<datalist id='" + escapeAttr(datalistId) + "'>" + setting.options.map(function(option) {
    return "<option value='" + escapeAttr(option.value) + "'>" + escapeHtml(option.label || option.value) + "</option>";
  }).join("") + "</datalist>";
}

function workflowPrimitiveSettingOptionsHtml(options, selected) {
  const selectedValue = selected === undefined ? "" : String(selected);
  const placeholder = selectedValue ? "" : "<option value=''>Select</option>";
  return placeholder + (options || []).map(function(option) {
    return "<option value='" + escapeAttr(option.value) + "'" + (option.value === selectedValue ? " selected" : "") + ">" + escapeHtml(option.label || option.value) + "</option>";
  }).join("");
}

function workflowEmailWorkRequestFormatSettingsHtml(node, options) {
  const config = node.config || {};
  const settings = options || {};
  return "<div class='workflow-agent-tool-config workflow-gmail-format-config'>" +
    (settings.showHeader === false ? "" : "<header><span><i class='fa-solid fa-file-lines' aria-hidden='true'></i> Email parser</span></header>") +
    workflowEmailParserAliasSettingsHtml(config) +
    (settings.showCustomFields === false ? "" : workflowEmailParserFieldsBuilderHtml(node, config)) +
    (settings.showOutputPreview === false ? "" : workflowEmailParserOutputPreviewHtml(config)) +
  "</div>";
}

function workflowEmailParserAliasSettingsHtml(config) {
  return "<div class='workflow-email-parser-main-fields'>" +
    "<label><span>Project name aliases</span><input data-workflow-node-config-field='projectNameFields' value='" + escapeAttr(config.projectNameFields || "Project, Project Name") + "' required><small>Required. Names that identify the project in the email body.</small></label>" +
    "<label><span>Request aliases</span><input data-workflow-node-config-field='requestFields' value='" + escapeAttr(config.requestFields || "Request, Changes, Change, Task, Instructions") + "'><small>Names that identify the actual work request.</small></label>" +
  "</div>";
}

function workflowEmailParserDefaultProjectHtml(config) {
  const parsedDefaults = workflowParseJsonObject(String(config.defaults || ""));
  const defaultProjectName = config.defaultProjectName || (parsedDefaults && parsedDefaults.projectName) || "";
  return "<label><span>Default project name</span><input data-workflow-node-config-field='defaultProjectName' value='" + escapeAttr(defaultProjectName) + "' placeholder='Optional project name'><small>Used only when the email does not include a project name.</small></label>";
}

function workflowEmailParserAdvancedSettingsHtml(node) {
  return workflowAdvancedSettingsDetailsHtml(
    workflowEmailParserDefaultProjectHtml(node.config || {}) +
    workflowOutputVariablesListHtml(workflowOutputVariablesForNode(node), "Parser output variables") +
    workflowEmailParserOutputPreviewHtml(node.config || {}) +
    workflowRawNodeJsonFieldHtml(node)
  );
}

function workflowEmailParserFieldsBuilderHtml(node, config) {
  const value = workflowEmailParserFieldsValue(config);
  const rows = workflowEmailParserFieldRows(value);
  return "<div class='workflow-email-parser-fields-control'>" +
    "<input type='hidden' data-workflow-node-config-field='customFields' value='" + escapeAttr(value) + "'>" +
    "<div class='workflow-email-parser-fields-head'><span>Custom variables</span><div class='workflow-email-parser-field-toolbar'><button type='button' data-workflow-email-parser-field-add='" + escapeAttr(node.id) + "' aria-label='Add parser field'>+</button><button type='button' data-workflow-email-parser-field-remove='" + escapeAttr(node.id) + "' aria-label='Remove selected parser field'>-</button></div></div>" +
    "<div class='workflow-email-parser-field-rows'>" + (rows.length ? rows.map(workflowEmailParserFieldRowHtml).join("") : workflowEmailParserFieldRowHtml({ name: "", aliases: "" })) + "</div>" +
    "<small>Add variables the agent or downstream nodes can use. Parse names are comma-separated labels to match in structured email bodies.</small>" +
  "</div>";
}

function workflowEmailParserFieldsValue(config) {
  const raw = config.customFields || config.emailParserFields || config.parserFields || "";
  if (Array.isArray(raw)) {
    try {
      return JSON.stringify(raw);
    } catch (_error) {
      return "";
    }
  }
  return String(raw || "");
}

function workflowEmailParserFieldRows(value) {
  const raw = String(value || "").trim();
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map(function(row) {
        const aliases = Array.isArray(row.aliases) ? row.aliases.join(", ") : String(row.aliases || row.parseNames || "");
        return { name: String(row.name || row.variableName || row.variable || ""), aliases: aliases };
      }).filter(function(row) { return row.name || row.aliases; });
    }
  } catch (_error) {}
  return raw.split(/\\r?\\n/).map(function(line) {
    const parts = line.split("=>");
    return { name: (parts[0] || "").trim(), aliases: (parts[1] || "").trim() };
  }).filter(function(row) { return row.name || row.aliases; });
}

function workflowEmailParserFieldRowHtml(row) {
  return "<div class='workflow-email-parser-field-row' data-workflow-email-parser-field-row>" +
    "<button class='workflow-email-parser-field-select' type='button' data-workflow-email-parser-field-select aria-label='Select parser field'><i class='fa-solid fa-check' aria-hidden='true'></i></button>" +
    "<label><span>Variable name</span><input data-workflow-email-parser-field-name value='" + escapeAttr(row.name || "") + "' placeholder='todayTasks'></label>" +
    "<label><span>Text parse names</span><input data-workflow-email-parser-field-aliases value='" + escapeAttr(row.aliases || "") + "' placeholder='Tasks, Action items, To do'></label>" +
  "</div>";
}

function workflowEmailParserOutputPreviewHtml(config) {
  return "<label class='workflow-email-parser-output-preview'><span>Parser output JSON</span><textarea readonly rows='8' data-workflow-email-parser-output-preview>" + escapeHtml(workflowEmailParserOutputPreviewJson(config)) + "</textarea><small>Sample shape downstream nodes receive from this parser.</small></label>";
}

function workflowEmailParserOutputPreviewJson(config) {
  return JSON.stringify(workflowParserOutputSampleObject(config || {}), null, 2);
}

function workflowEmailWorkRequestSample(node) {
  const config = node.config || {};
  const projectNameField = workflowFirstConfiguredField(config.projectNameFields, "Project");
  const requestField = workflowFirstConfiguredField(config.requestFields, "Request");
  return [
    projectNameField + ": Project name",
    requestField + ":",
    "Describe the coordinator work to run."
  ].join("\\n");
}

function workflowFirstConfiguredField(value, fallback) {
  const first = String(value || "").split(/[,;\\n]+/).map(function(item) { return item.trim(); }).filter(Boolean)[0];
  return first || fallback;
}

async function copyWorkflowEmailWorkRequestFormat(nodeId, button) {
  syncWorkflowBuilderDraftFromDom();
  const node = workflowNodeById(nodeId);
  if (!node) {
    return;
  }
  const sample = workflowEmailWorkRequestSample(node);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(sample).catch(function() {});
  } else {
    const textarea = document.createElement("textarea");
    textarea.value = sample;
    textarea.setAttribute("readonly", "readonly");
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
  }
  if (button) {
    const original = button.innerHTML;
    button.innerHTML = "<i class='fa-solid fa-check' aria-hidden='true'></i> Copied";
    button.classList.add("copied");
    window.setTimeout(function() {
      button.innerHTML = original;
      button.classList.remove("copied");
    }, 1200);
  }
}

async function copyWorkflowRawJson(button) {
  const field = button && button.closest ? button.closest(".workflow-raw-json-field") : null;
  const textarea = field && field.querySelector ? field.querySelector("textarea") : null;
  const value = textarea ? textarea.value : "";
  if (!value) {
    return;
  }
  let copied = false;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    copied = await navigator.clipboard.writeText(value).then(function() { return true; }).catch(function() { return false; });
  }
  if (!copied) {
    const scratch = document.createElement("textarea");
    scratch.value = value;
    scratch.setAttribute("readonly", "readonly");
    scratch.style.position = "fixed";
    scratch.style.left = "-9999px";
    document.body.appendChild(scratch);
    scratch.select();
    copied = document.execCommand("copy");
    scratch.remove();
  }
  if (button) {
    const original = button.innerHTML;
    button.innerHTML = "<i class='fa-solid fa-check' aria-hidden='true'></i>";
    button.classList.add("copied");
    window.setTimeout(function() {
      button.innerHTML = original;
      button.classList.remove("copied");
    }, 1200);
  }
}

function workflowAgentUsesGmail(node) {
  const tools = Array.isArray(node.tools) ? node.tools : String(node.tools || "").split(/[,\\s]+/).filter(Boolean);
  return tools.some(function(tool) {
    return String(tool || "").indexOf("gmail.") === 0;
  });
}

function workflowGmailScopesChecklistHtml(selectedScopes, label, compact) {
  const selected = Array.isArray(selectedScopes) ? selectedScopes : [];
  const selectedLabels = workflowGmailSupportedScopes().filter(function(scope) {
    return selected.indexOf(scope.value) >= 0;
  }).map(function(scope) {
    return scope.label;
  });
  return "<div class='workflow-gmail-scope-field" + (compact ? " compact" : "") + "'><span>" + escapeHtml(label || "Gmail access") + "</span>" +
    "<details class='settings-checklist workflow-gmail-scope-checklist'><summary>" + escapeHtml(checklistSummaryText(selectedLabels)) + "</summary><div>" +
      workflowGmailSupportedScopes().map(function(scope) {
        const checked = selected.indexOf(scope.value) >= 0;
        return "<label><input type='checkbox' data-workflow-node-config-list-field='scopes' data-checklist-label='" + escapeAttr(scope.label) + "' value='" + escapeAttr(scope.value) + "'" + (checked ? " checked" : "") + ">" +
          "<span><b><i class='" + escapeAttr(scope.icon) + "' aria-hidden='true'></i>" + escapeHtml(scope.label) + "</b><small>" + escapeHtml(scope.description) + "</small></span></label>";
      }).join("") +
    "</div></details>" +
  "</div>";
}

function workflowOAuthApiScopesChecklistHtml(connectorId, selectedScopes, label) {
  const meta = workflowOAuthConnectorMeta(connectorId);
  const selected = Array.isArray(selectedScopes) ? selectedScopes : [];
  const supportedScopes = workflowSupportedScopesForConnector(connectorId);
  if (supportedScopes.length === 0) {
    return "<div class='workflow-gmail-scope-field'><span>" + escapeHtml(label || meta.name + " access") + "</span><input type='hidden' data-workflow-node-config-list-field='requiredScopes' value=''><small>Permissions are managed in the " + escapeHtml(meta.name) + " OAuth app.</small></div>";
  }
  const selectedLabels = supportedScopes.filter(function(scope) {
    return selected.indexOf(scope.value) >= 0;
  }).map(function(scope) {
    return scope.label;
  });
  return "<div class='workflow-gmail-scope-field'><span>" + escapeHtml(label || meta.name + " access") + "</span>" +
    "<details class='settings-checklist workflow-gmail-scope-checklist'><summary>" + escapeHtml(checklistSummaryText(selectedLabels)) + "</summary><div>" +
      supportedScopes.map(function(scope) {
        const checked = selected.indexOf(scope.value) >= 0;
        return "<label><input type='checkbox' data-workflow-node-config-list-field='requiredScopes' data-checklist-label='" + escapeAttr(scope.label) + "' value='" + escapeAttr(scope.value) + "'" + (checked ? " checked" : "") + ">" +
          "<span><b><i class='" + escapeAttr(scope.icon) + "' aria-hidden='true'></i>" + escapeHtml(scope.label) + "</b><small>" + escapeHtml(scope.description) + "</small></span></label>";
      }).join("") +
    "</div></details>" +
  "</div>";
}

function workflowNodeRoleOptionsHtml(node) {
  if (node.type === "agent" && !workflowNodeIsCoordinatorHandoff(node)) {
    const selected = workflowAgentConfiguredProfileToken(node);
    const profiles = workflowAgentRoleProfiles();
    const options = profiles.map(function(profile) {
      return {
        id: workflowAgentProfileOptionToken(profile),
        label: workflowAgentRoleOptionLabel(profile)
      };
    });
    const fallbackRole = workflowAgentConfiguredRole(node);
    if (fallbackRole && fallbackRole !== "agent" && !options.some(function(option) { return option.id === selected; })) {
      options.unshift({ id: selected, label: node.label || titleCase(fallbackRole) });
    }
    const placeholder = options.length === 0 || fallbackRole === "agent"
      ? "<option value='agent'" + (fallbackRole === "agent" ? " selected" : "") + ">Select agent role</option>"
      : "";
    return placeholder + options.map(function(option) {
      return "<option value='" + escapeAttr(option.id) + "'" + (option.id === selected ? " selected" : "") + ">" + escapeHtml(option.label || option.id) + "</option>";
    }).join("");
  }
  const selected = node.role || "";
  const template = selectedWorkflowTemplate(shellState.settings.draft ? shellState.settings.draft.selectedTemplateId : "");
  const actions = workflowCuratedStepActions(workflowActionCatalog(template));
  const filtered = actions.filter(function(action) {
    if (node.type === "trigger") {
      return action.kind === "trigger";
    }
    return action.kind !== "trigger";
  });
  if (selected && !filtered.some(function(action) { return action.id === selected; })) {
    filtered.unshift({ id: selected, label: node.label || selected, kind: node.type || "task" });
  }
  return filtered.map(function(action) {
    return "<option value='" + escapeAttr(action.id) + "'" + (action.id === selected ? " selected" : "") + ">" + escapeHtml(action.label || action.id) + "</option>";
  }).join("");
}

function workflowAgentRoleProfiles() {
  const profiles = Array.isArray(shellState.settingsCatalogs.agentProfiles)
    ? shellState.settingsCatalogs.agentProfiles
    : [];
  const byRole = new Map();
  profiles.forEach(function(profile) {
    if (!profile || !profile.role || profile.status !== "active" || profile.role === "coordinator") {
      return;
    }
    const existing = byRole.get(profile.role);
    if (!existing || workflowAgentProfilePreferredForRole(profile, existing)) {
      byRole.set(profile.role, profile);
    }
  });
  return Array.from(byRole.values()).sort(function(left, right) {
    return String(left.label || left.role).localeCompare(String(right.label || right.role));
  });
}

function workflowAgentProfileForRole(role) {
  return workflowAgentRoleProfiles().find(function(profile) {
    return profile.role === role;
  }) || null;
}

function workflowAgentProfileById(profileId) {
  const id = String(profileId || "");
  if (!id) {
    return null;
  }
  const profiles = Array.isArray(shellState.settingsCatalogs.agentProfiles)
    ? shellState.settingsCatalogs.agentProfiles
    : [];
  return profiles.find(function(profile) {
    return profile && profile.id === id && profile.status === "active";
  }) || null;
}

function workflowAgentProfileOptionToken(profile) {
  return profile && profile.id ? "profile:" + profile.id : "role:" + (profile && profile.role ? profile.role : "agent");
}

function workflowAgentConfiguredProfileToken(node) {
  const config = node && node.config ? node.config : {};
  if (config.agentProfileId) {
    return "profile:" + String(config.agentProfileId);
  }
  const role = workflowAgentConfiguredRole(node);
  const profile = workflowAgentProfileForRole(role);
  return profile ? workflowAgentProfileOptionToken(profile) : "role:" + role;
}

function workflowAgentRoleResolutionNoticeHtml(node) {
  const role = workflowAgentConfiguredRole(node);
  const config = node && node.config ? node.config : {};
  const profile = workflowAgentProfileById(config.agentProfileId) || workflowAgentProfileForRole(role);
  if (!profile) {
    return "";
  }
  const duplicates = workflowAgentProfilesForRole(role).filter(function(item) {
    return item.id !== profile.id;
  });
  const model = [profile.provider, profile.model].filter(Boolean).join(" / ") || "Provider default";
  return "<section class='workflow-agent-settings workflow-runtime-template-note workflow-agent-role-resolution'>" +
    "<h4>Resolved agent profile</h4>" +
    "<p>" + escapeHtml(profile.label || titleCase(role || "Agent")) + " · " + escapeHtml(profile.source === "user" ? "user" : profile.source === "workflow-template" ? "workflow" : profile.source || "profile") + "</p>" +
    "<dl class='workflow-runtime-template-facts'>" +
      "<div><dt>Model</dt><dd>" + escapeHtml(model) + "</dd></div>" +
      "<div><dt>Profile ID</dt><dd>" + escapeHtml(profile.id || "") + "</dd></div>" +
      (duplicates.length ? "<div><dt>Also found</dt><dd>" + escapeHtml(duplicates.map(function(item) { return (item.label || item.id || item.role) + " (" + (item.source === "workflow-template" ? "workflow" : item.source || "profile") + ")"; }).join(", ")) + "</dd></div>" : "") +
    "</dl>" +
  "</section>";
}

function workflowAgentProfilePreferredForRole(candidate, existing) {
  if (!existing) {
    return true;
  }
  const candidateSpecific = candidate.workflowTemplateId ? 1 : 0;
  const existingSpecific = existing.workflowTemplateId ? 1 : 0;
  if (candidateSpecific !== existingSpecific) {
    return candidateSpecific > existingSpecific;
  }
  const candidateUser = candidate.source === "user" ? 1 : 0;
  const existingUser = existing.source === "user" ? 1 : 0;
  if (candidateUser !== existingUser) {
    return candidateUser > existingUser;
  }
  return String(candidate.id || "").localeCompare(String(existing.id || "")) < 0;
}

function workflowAgentRoleOptionLabel(profile) {
  const label = profile.label || titleCase(profile.role || "Agent");
  const bits = [];
  if (profile.source === "user") {
    bits.push("user");
  } else if (profile.source === "workflow-template") {
    bits.push("workflow");
  } else if (profile.source === "builtin") {
    bits.push("built-in");
  }
  if (profile.workflowTemplateId) {
    bits.push(profile.workflowTemplateId);
  }
  const duplicateCount = workflowAgentProfilesForRole(profile.role).length;
  if (duplicateCount > 1) {
    bits.push(String(duplicateCount) + " profiles");
  }
  return bits.length ? label + " (" + bits.join(" · ") + ")" : label;
}

function workflowAgentProfilesForRole(role) {
  const profiles = Array.isArray(shellState.settingsCatalogs.agentProfiles)
    ? shellState.settingsCatalogs.agentProfiles
    : [];
  return profiles.filter(function(profile) {
    return profile && profile.role === role && profile.status === "active";
  });
}

function workflowActiveCoordinatorProfileHtml() {
  const profile = workflowActiveCoordinatorProfile();
  if (!profile) {
    return "";
  }
  const model = [profile.provider, profile.model].filter(Boolean).join(" / ") || "Provider default";
  return "<section class='workflow-agent-settings workflow-runtime-template-note workflow-coordinator-profile-note'>" +
    "<h4>Coordinator profile</h4>" +
    "<p>" + escapeHtml(profile.label || "Coordinator") + " · " + escapeHtml(profile.source === "user" ? "user" : profile.source === "builtin" ? "built-in" : profile.source || "profile") + "</p>" +
    "<dl class='workflow-runtime-template-facts'>" +
      "<div><dt>Model</dt><dd>" + escapeHtml(model) + "</dd></div>" +
      "<div><dt>Profile ID</dt><dd>" + escapeHtml(profile.id || "") + "</dd></div>" +
    "</dl>" +
    "<small>Queue Coordinator work uses the active coordinator profile. Manage duplicate or user-created coordinator profiles in Settings > Agents.</small>" +
  "</section>";
}

function workflowActiveCoordinatorProfile() {
  const profiles = Array.isArray(shellState.settingsCatalogs.agentProfiles)
    ? shellState.settingsCatalogs.agentProfiles
    : [];
  const active = profiles.filter(function(profile) {
    return profile && profile.role === "coordinator" && !profile.workflowTemplateId && profile.status === "active";
  });
  return active.find(function(profile) { return profile.source === "user"; }) ||
    active.find(function(profile) { return profile.id === "profile_builtin_coordinator"; }) ||
    active[0] || null;
}

function workflowNodeModelOptionsHtml(provider, selectedModel) {
  const models = shellState.settingsCatalogs.modelOptionsByProvider[provider] || [];
  const values = Array.from(new Set([selectedModel].concat(models || []).filter(Boolean)));
  const placeholder = "<option value=''" + (selectedModel ? "" : " selected") + ">Default</option>";
  return placeholder + values.map(function(model) {
    return "<option value='" + escapeAttr(model) + "'" + (model === selectedModel ? " selected" : "") + ">" + escapeHtml(compactModelLabel(model)) + "</option>";
  }).join("");
}

function workflowMemoryOptions() {
  return ["None", "Window buffer", "Conversation memory", "Project memory", "Vector retrieval"];
}

function workflowOutputFormatterOptions() {
  return ["Structured JSON", "Plain text", "Markdown", "Checklist", "Patch bundle", "Artifact bundle"];
}

function workflowOutputFormatterLabel(value) {
  return String(value || "") === "Structured JSON" ? "JSON" : String(value || "");
}

function workflowOutputFormatterOptionsHtml(selected) {
  const selectedValue = selected || "Structured JSON";
  return workflowOutputFormatterOptions().map(function(value) {
    return "<option value='" + escapeAttr(value) + "'" + (value === selectedValue ? " selected" : "") + ">" + escapeHtml(workflowOutputFormatterLabel(value)) + "</option>";
  }).join("");
}

`;
