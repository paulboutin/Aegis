export const SHELL_WORKFLOW_CANVAS_JS = `
function workflowNodesFromTemplate(template, options) {
  if (!template) {
    return [];
  }
  const managedRuntimeTemplate = Boolean(options && options.managedRuntimeTemplate);
  if (managedRuntimeTemplate) {
    return workflowManagedRuntimeTemplateNodes(template);
  }
  const taskNodes = (template.taskTemplates || []).map(function(task, index) {
    const profile = (template.agentProfiles || []).find(function(item) {
      return item.role === task.role;
    }) || {};
    return {
      id: "node-" + slug(task.role || "task") + "-" + String(index + 1),
      type: managedRuntimeTemplate ? "agent" : "task",
      role: managedRuntimeTemplate ? "agent.delegate" : task.role,
      label: titleCase(task.role || "Task"),
      objective: task.objective || "",
      promptProfile: profile.promptProfile || "",
      provider: profile.provider || "",
      model: profile.model || "",
      approvalPolicyClass: profile.approvalPolicyClass || "",
      toolAllowlist: profile.toolAllowlist || [],
      memory: managedRuntimeTemplate ? "None" : "",
      tools: managedRuntimeTemplate ? workflowRuntimeTemplateNodeTools(template, profile) : "",
      outputFormatter: managedRuntimeTemplate ? "Structured JSON" : "",
      config: managedRuntimeTemplate ? {
        agentRole: task.role || "workflow-agent",
        managedRuntimeTemplate: true,
        runtimeTemplateId: template.id || "",
        runtimeTemplateVersion: template.version || "",
        runtimeStage: Array.isArray(template.stages) ? template.stages[index + 1] || template.stages[index] || "" : "",
        skillIds: Array.isArray(profile.skillIds) ? profile.skillIds : [],
        systemToolAllowlist: Array.isArray(template.allowedTools) ? template.allowedTools : [],
        lockedPolicyClass: profile.approvalPolicyClass || "",
        lockedRuntimeSettings: true
      } : {},
      x: 80 + index * 210,
      y: index % 2 === 0 ? 92 : 238
    };
  });
  const noteNodes = managedRuntimeTemplate ? workflowRuntimeTemplateNoteNodes(template, taskNodes) : [];
  return [{
    id: "node-start",
    type: "trigger",
    role: "trigger",
    label: "Start",
    objective: "Workflow intake and request context.",
    x: 24,
    y: 168
  }].concat(taskNodes, noteNodes, [{
    id: "node-final",
    type: "final",
    role: "finalize",
    label: "Finalize",
    objective: "Collect outputs, approvals, and final artifacts.",
    x: 120 + taskNodes.length * 210,
    y: 168
  }]);
}

function workflowManagedRuntimeTemplateNodes(template) {
  const runtimeTasks = workflowManagedRuntimeTaskTemplates(template);
  const taskNodes = runtimeTasks.map(function(task, index) {
    const profile = (template.agentProfiles || []).find(function(item) {
      return item.role === task.role;
    }) || {};
    return workflowManagedRuntimeTemplateAgentNode(template, task, profile, index);
  });
  const verifierIndex = taskNodes.findIndex(function(node) {
    return workflowManagedRuntimeNodeAgentRole(node).indexOf("verifier") >= 0 || workflowManagedRuntimeNodeAgentRole(node).indexOf("qa") >= 0;
  });
  const finalX = Math.max(760, 120 + Math.max(taskNodes.length, 1) * 230);
  const controlX = verifierIndex >= 0
    ? Number(taskNodes[verifierIndex].x || finalX - 240) + 230
    : finalX - 220;
  const controlNodes = [];
  if (template && template.verifierConfig && Object.keys(template.verifierConfig).length > 0) {
    controlNodes.push(workflowManagedRuntimeControlNode(template, "verifier-branch", "flow.branch", "Verifier result", "Route the verifier result into success or repair.", controlX, 92, {
      conditionPath: "previous.status",
      operator: "equals",
      value: "passed",
      branchId: "verified",
      defaultBranch: "needs-repair",
      managedRuntimeTemplate: true
    }));
  }
  if (template && template.repairPolicy) {
    const repair = template.repairPolicy || {};
    controlNodes.push(workflowManagedRuntimeControlNode(template, "repair-retry", "flow.retry", "Repair retry loop", workflowRuntimeTemplateRepairNote(template), controlX, 282, {
      maxAttempts: repair.maxAttempts || 1,
      retryOn: Array.isArray(repair.retryOn) ? repair.retryOn : [],
      repairStages: Array.isArray(repair.repairStages) ? repair.repairStages : [],
      backoffMs: 0,
      managedRuntimeTemplate: true
    }));
  }
  if (template && Array.isArray(template.approvalRules) && template.approvalRules.length > 0) {
    controlNodes.push(workflowManagedRuntimeControlNode(template, "approval-gate", "flow.manual-approval", "Approval checkpoint", workflowRuntimeTemplateApprovalNote(template), finalX - 210, 282, {
      title: "Project approval checkpoint",
      summary: workflowRuntimeTemplateApprovalNote(template),
      approvalType: "button",
      managedRuntimeTemplate: true
    }));
  }
  const noteNodes = workflowRuntimeTemplateNoteNodes(template, taskNodes, finalX + 80);
  const finalNodes = [{
    id: "node-final",
    type: "final",
    role: "finalize",
    label: "Report to coordinator",
    objective: "Publish agent reports, artifacts, approvals, verifier evidence, and final status back to the coordinator.",
    x: finalX,
    y: 92,
    config: {
      managedRuntimeTemplate: true,
      runtimeTemplateId: template.id || "",
      reportTarget: "coordinator"
    }
  }];
  if (template && template.verifierConfig && Object.keys(template.verifierConfig).length > 0 && !template.repairPolicy) {
    finalNodes.push(workflowManagedRuntimeFailureReportTemplateNode(template, finalX));
  }
  return [workflowManagedRuntimeTriggerNode(template)].concat(taskNodes, controlNodes, finalNodes, noteNodes);
}

function workflowManagedRuntimeTaskTemplates(template) {
  const baseTasks = Array.isArray(template && template.taskTemplates) ? template.taskTemplates.slice() : [];
  const knownRoles = {};
  baseTasks.forEach(function(task) {
    if (task && task.role) {
      knownRoles[String(task.role)] = true;
    }
  });
  const runtimeRoles = [];
  (Array.isArray(template && template.roles) ? template.roles : []).forEach(function(role) {
    if (role && runtimeRoles.indexOf(String(role)) < 0) {
      runtimeRoles.push(String(role));
    }
  });
  (Array.isArray(template && template.agentProfiles) ? template.agentProfiles : []).forEach(function(profile) {
    if (profile && profile.role && runtimeRoles.indexOf(String(profile.role)) < 0) {
      runtimeRoles.push(String(profile.role));
    }
  });
  const supplementalTasks = runtimeRoles.filter(function(role) {
    return !knownRoles[role] && workflowManagedRuntimeSupplementalAgentRole(role);
  }).map(function(role) {
    return {
      role,
      objective: workflowManagedRuntimeSupplementalAgentObjective(role)
    };
  });
  if (supplementalTasks.length === 0) {
    return baseTasks;
  }
  const verifierIndex = baseTasks.findIndex(function(task) {
    return workflowManagedRuntimeAgentRoleToken(task && task.role).indexOf("verifier") >= 0 || workflowManagedRuntimeAgentRoleToken(task && task.role).indexOf("qa") >= 0;
  });
  const insertIndex = verifierIndex >= 0 ? verifierIndex + 1 : baseTasks.length;
  return baseTasks.slice(0, insertIndex).concat(supplementalTasks, baseTasks.slice(insertIndex));
}

function workflowManagedRuntimeSupplementalAgentRole(role) {
  const token = workflowManagedRuntimeAgentRoleToken(role);
  return token.indexOf("architect") >= 0 || token.indexOf("repair") >= 0;
}

function workflowManagedRuntimeSupplementalAgentObjective(role) {
  const token = workflowManagedRuntimeAgentRoleToken(role);
  if (token.indexOf("architect") >= 0) {
    return "Diagnose verifier failure and provide corrected repair guidance before the implementation retry.";
  }
  if (token.indexOf("repair") >= 0) {
    return "Repair failed workflow artifacts using verifier findings before retrying validation.";
  }
  return "Handle the project repair path for this managed workflow.";
}

function workflowManagedRuntimeTemplateAgentNode(template, task, profile, index) {
  const repairOnly = workflowManagedRuntimeRepairOnlyAgentRole(task && task.role);
  return {
    id: "node-" + slug(task.role || "task") + "-" + String(index + 1),
    type: "agent",
    role: "agent.delegate",
    label: titleCase(task.role || "Task"),
    objective: task.objective || "",
    promptProfile: profile.promptProfile || "",
    provider: profile.provider || "",
    model: profile.model || "",
    approvalPolicyClass: profile.approvalPolicyClass || "",
    toolAllowlist: profile.toolAllowlist || [],
    memory: "Project memory",
    tools: workflowRuntimeTemplateNodeTools(template, profile),
    outputFormatter: "Agent report",
    config: {
      agentRole: task.role || "workflow-agent",
      managedRuntimeTemplate: true,
      runtimeTemplateId: template.id || "",
      runtimeTemplateVersion: template.version || "",
      runtimeStage: Array.isArray(template.stages) ? template.stages[index + 1] || template.stages[index] || "" : "",
      skillIds: Array.isArray(profile.skillIds) ? profile.skillIds : [],
      systemToolAllowlist: Array.isArray(template.allowedTools) ? template.allowedTools : [],
      lockedPolicyClass: profile.approvalPolicyClass || "",
      lockedRuntimeSettings: true,
      sharedProjectContext: true,
      projectContextRequired: true,
      workspaceScope: "active-project",
      reportToCoordinator: true
    },
    x: 80 + index * 230,
    y: repairOnly ? 430 : (index % 2 === 0 ? 92 : 282)
  };
}

function workflowManagedRuntimeTriggerNode(template) {
  return {
    id: "node-start",
    type: "trigger",
    role: "trigger.manual-chat",
    label: "Coordinator chat",
    objective: "Start from coordinator chat with the active project, conversation, plan, artifacts, repo status, approvals, and task-session context.",
    x: 24,
    y: 92,
    config: {
      source: "coordinator.chat",
      managedRuntimeTemplate: true,
      runtimeTemplateId: template.id || "",
      sharedProjectContext: true
    }
  };
}

function workflowManagedRuntimeControlNode(template, key, role, label, objective, x, y, config) {
  return {
    id: "node-runtime-" + slug(template.id || "workflow") + "-" + key,
    type: "action",
    role,
    label,
    objective,
    x,
    y,
    config: Object.assign({
      runtimeTemplateId: template.id || "",
      lockedRuntimeSettings: true
    }, config || {})
  };
}

function workflowManagedRuntimeFailureReportTemplateNode(template, finalX) {
  return {
    id: "node-runtime-" + slug(template.id || "workflow") + "-failure-report",
    type: "final",
    role: "finalize",
    label: "Report failure",
    objective: "Publish verifier failure evidence and terminal status back to the coordinator when no repair path is configured.",
    x: finalX,
    y: 282,
    config: {
      managedRuntimeTemplate: true,
      runtimeTemplateId: template.id || "",
      reportTarget: "coordinator",
      reportStatus: "failed"
    }
  };
}

function workflowManagedRuntimeNodeAgentRole(node) {
  const config = node && node.config ? node.config : {};
  return workflowManagedRuntimeAgentRoleToken(config.agentRole || node && node.role || "");
}

function workflowManagedRuntimeAgentRoleToken(role) {
  return String(role || "").toLowerCase();
}

function workflowManagedRuntimeRepairOnlyAgentRole(role) {
  return workflowManagedRuntimeSupplementalAgentRole(role);
}

function workflowRuntimeTemplateNodeTools(template, profile) {
  const profileTools = Array.isArray(profile.toolAllowlist) ? profile.toolAllowlist : [];
  if (profileTools.length > 0) {
    return workflowRuntimeTemplateVisibleToolIds(profileTools);
  }
  const templateTools = template && Array.isArray(template.allowedTools) ? template.allowedTools : [];
  return workflowRuntimeTemplateVisibleToolIds(templateTools);
}

function workflowRuntimeTemplateVisibleToolIds(tools) {
  return (Array.isArray(tools) ? tools : []).filter(function(tool) {
    return String(tool || "") !== "model:generate";
  });
}

function workflowRuntimeTemplateNoteNodes(template, taskNodes, xOverride) {
  const startX = Number(xOverride || 0) || 120 + taskNodes.length * 210;
  const links = [
    { label: "Agent profiles", target: "settings:agents" },
    { label: "Approvals", target: "settings:approvals" },
    { label: "Models", target: "settings:models" }
  ];
  const notes = [];
  if (template && template.verifierConfig && Object.keys(template.verifierConfig).length > 0) {
    notes.push(workflowRuntimeTemplateNoteNode(template, "verifier", "Verifier contract", workflowRuntimeTemplateVerifierNote(template), "info", links, startX, 350));
  }
  if (template && template.repairPolicy) {
    notes.push(workflowRuntimeTemplateNoteNode(template, "repair", "Repair policy", workflowRuntimeTemplateRepairNote(template), "warning", links, startX, 486));
  }
  if (template && Array.isArray(template.approvalRules) && template.approvalRules.length > 0) {
    notes.push(workflowRuntimeTemplateNoteNode(template, "approvals", "Approval gates", workflowRuntimeTemplateApprovalNote(template), "warning", links, startX, 622));
  }
  if (template && Array.isArray(template.allowedTools) && template.allowedTools.length > 0) {
    notes.push(workflowRuntimeTemplateNoteNode(template, "tools", "Tool boundary", workflowRuntimeTemplateToolsNote(template), "info", links, startX, 758));
  }
  return notes;
}

function workflowRuntimeTemplateNoteNode(template, key, label, body, tone, links, x, y) {
  return {
    id: "node-runtime-note-" + slug(template.id || "workflow") + "-" + key,
    type: "note",
    role: "workflow.note",
    label,
    objective: body,
    x,
    y,
    width: 300,
    height: 116,
    config: {
      body,
      tone,
      links,
      runtimeTemplateId: template.id || "",
      lockedRuntimeSettings: true
    }
  };
}

function workflowRuntimeTemplateVerifierNote(template) {
  const type = template.verifierConfig && template.verifierConfig.type ? String(template.verifierConfig.type) : "configured verifier";
  return "Verifier: " + type + ". The verifier is configured in project settings and remains locked in this designer projection.";
}

function workflowRuntimeTemplateRepairNote(template) {
  const repair = template.repairPolicy || {};
  const stages = Array.isArray(repair.repairStages) ? repair.repairStages.join(", ") : "configured stages";
  const retryOn = Array.isArray(repair.retryOn) ? repair.retryOn.join(", ") : "configured failures";
  return "Repair attempts: " + String(repair.maxAttempts || 0) + ". Repair stages: " + stages + ". Retry on: " + retryOn + ".";
}

function workflowRuntimeTemplateApprovalNote(template) {
  return "Approval gates: " + template.approvalRules.map(function(rule) {
    return rule.actionType + (rule.required ? " required" : " optional");
  }).join(", ") + ". Approval policy is managed outside the graph.";
}

function workflowRuntimeTemplateToolsNote(template) {
  const visibleTools = workflowRuntimeTemplateVisibleToolIds(template.allowedTools);
  const toolSummary = visibleTools.length ? visibleTools.join(", ") : "no external tools";
  return "Template external tool allowlist: " + toolSummary + ". Model access is configured by each agent node; policy still enforces the final boundary.";
}

function workflowNodeIsCoordinatorHandoff(node) {
  const role = String(node && node.role || "");
  return role === "coordinator.queue-from-request" || role.indexOf("coordinator.") === 0;
}

function workflowConnectorsFromNodes(nodes) {
  return (nodes || []).slice(0, -1).map(function(node, index) {
    const next = nodes[index + 1];
    return {
      from: node.id,
      to: next.id,
      label: workflowConnectorDefaultLabel(node, next)
    };
  });
}

function workflowConnectorDefaultLabel(fromNode, toNode) {
  if (!fromNode || !toNode) {
    return "";
  }
  if (String(fromNode.role || "").indexOf("flow.branch") === 0) {
    return "true";
  }
  if (String(fromNode.role || "").indexOf("flow.loop") === 0) {
    return "items";
  }
  if (String(toNode.role || "").indexOf("notify.") === 0) {
    return "done";
  }
  return "";
}

function workflowConnectorsHtml(nodes, connectors) {
  const byId = {};
  nodes.forEach(function(node) {
    byId[node.id] = node;
  });
  const renderedConnectors = (connectors || []).map(function(connector, index) {
    const from = byId[connector.from];
    const to = byId[connector.to];
    if (!from || !to) {
      return { line: "", arrow: "" };
    }
    const ports = workflowNearestConnectorPorts(from, to);
    const start = ports.start;
    const end = ports.end;
    const startX = start.x;
    const startY = start.y;
    const endX = end.x;
    const endY = end.y;
    const selected = String(index) === String(shellState.settings.workflowBuilder.selectedConnectorIndex) ? " selected" : "";
    const routeClass = workflowConnectorRouteClass(connector, from, to);
    const labelText = workflowConnectorVisibleLabel(connector);
    const label = labelText ? "<text x='" + ((startX + endX) / 2 + 8) + "' y='" + ((startY + endY) / 2 - 8) + "'>" + escapeHtml(labelText) + "</text>" : "";
    const path = workflowConnectorPath(start, end);
    const lineAttrs = " class='workflow-connector-line" + selected + routeClass + "' data-workflow-connector-index='" + escapeAttr(String(index)) + "' tabindex='0' aria-label='Connection from " + escapeAttr(from.label || from.id) + " to " + escapeAttr(to.label || to.id) + "'";
    const arrowAttrs = " class='workflow-connector-arrow-path" + selected + routeClass + "'" + (workflowConnectorIsAnnotation(connector, from, to) ? "" : " marker-end='url(#workflow-connector-arrow)'");
    return {
      line: "<path" + lineAttrs + " d='" + path + "'><title>" + escapeHtml(connector.from + " to " + connector.to) + "</title></path>" + label,
      arrow: "<path" + arrowAttrs + " d='" + path + "'></path>"
    };
  });
  return "<svg class='workflow-connectors workflow-connector-lines' aria-label='Workflow connections'>" + renderedConnectors.map(function(item) { return item.line; }).join("") + workflowAgentAttachmentConnectorsHtml(nodes) + "</svg>" +
    "<svg class='workflow-connectors workflow-connector-arrows' aria-hidden='true'>" + workflowConnectorArrowDefsHtml() + renderedConnectors.map(function(item) { return item.arrow; }).join("") + "</svg>";
}

function workflowConnectorArrowDefsHtml() {
  return "<defs><marker id='workflow-connector-arrow' class='workflow-connector-arrow' viewBox='0 0 10 10' refX='8.5' refY='5' markerWidth='7' markerHeight='7' orient='auto-start-reverse'><path d='M 0 0 L 10 5 L 0 10 z'></path></marker></defs>";
}

function workflowConnectorVisibleLabel(connector) {
  const route = workflowConnectorRoute(connector);
  if (route && route !== "success") {
    return workflowConnectorRouteLabel(route);
  }
  const label = String(connector && connector.label || "");
  if (["", "result", "done", "output"].indexOf(label) >= 0) {
    return "";
  }
  return connector && connector.showLabel === true ? label : "";
}

function workflowConnectorRoute(connector) {
  const value = String(connector && connector.route || connector && connector.status || "").trim();
  return workflowConnectorRouteValues().indexOf(value) >= 0 ? value : "success";
}

function workflowConnectorRouteValues() {
  return ["success", "failure", "approval_required", "retry", "always"];
}

function workflowConnectorRouteLabel(route) {
  const labels = {
    success: "Success",
    failure: "Failure",
    approval_required: "Approval required",
    retry: "Retry",
    always: "Always"
  };
  return labels[route] || "Success";
}

function workflowConnectorRouteClass(connector, fromNode, toNode) {
  if (workflowConnectorIsAnnotation(connector, fromNode, toNode)) {
    return " annotation";
  }
  const route = workflowConnectorRoute(connector);
  return route === "success" ? "" : " route-" + route;
}

function workflowConnectorIsAnnotation(connector, fromNode, toNode) {
  const label = normalizeWorkflowConnectorToken(String(connector && connector.label || ""));
  return workflowNodeIsDocumentation(fromNode) || workflowNodeIsDocumentation(toNode) || ["note", "notes", "explains", "documents", "annotation"].indexOf(label) >= 0;
}

function normalizeWorkflowConnectorToken(value) {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function workflowNodePortPoint(node, port) {
  const width = workflowNodeVisualWidth(node);
  const height = workflowNodeVisualHeight(node);
  const x = Number(node.x || 0);
  const y = Number(node.y || 0);
  if (workflowNodeIsTriggerVisual(node)) {
    if (port === "top") {
      return { x: x + 76, y: y, side: "top" };
    }
    if (port === "bottom") {
      return { x: x + 76, y: y + height, side: "bottom" };
    }
    return { x: x + 129, y: y + 48, side: "right" };
  }
  if (workflowNodeIsLogicGateVisual(node)) {
    if (port === "left" || port === "input") {
      return { x: x + 26, y: y + 58, side: "left" };
    }
    if (port === "top") {
      return { x: x + 84, y: y, side: "top" };
    }
    if (port === "bottom") {
      return { x: x + 84, y: y + 116, side: "bottom" };
    }
    return { x: x + 142, y: y + 58, side: "right" };
  }
  if (workflowNodeIsDelayVisual(node)) {
    if (port === "left" || port === "input") {
      return { x: x + 16, y: y + 48, side: "left" };
    }
    if (port === "top") {
      return { x: x + 94, y: y, side: "top" };
    }
    if (port === "bottom") {
      return { x: x + 94, y: y + 96, side: "bottom" };
    }
    return { x: x + 172, y: y + 48, side: "right" };
  }
  if (port === "left" || port === "input") {
    return { x: x, y: y + height / 2, side: "left" };
  }
  if (port === "top") {
    return { x: x + width / 2, y: y, side: "top" };
  }
  if (port === "bottom") {
    return { x: x + width / 2, y: y + height, side: "bottom" };
  }
  return { x: x + width, y: y + height / 2, side: "right" };
}

function workflowNodeVisualWidth(node) {
  if (workflowNodeIsDocumentation(node)) {
    return Math.max(180, Math.min(520, Number(node && node.width || 220)));
  }
  if (workflowNodeIsTriggerVisual(node)) {
    return 124;
  }
  if (workflowNodeIsLogicGateVisual(node)) {
    return 168;
  }
  if (workflowNodeIsDelayVisual(node)) {
    return 188;
  }
  return 280;
}

function workflowNodeVisualHeight(node) {
  if (workflowNodeIsDocumentation(node)) {
    return Math.max(92, Math.min(420, Number(node && node.height || 118)));
  }
  if (workflowNodeIsTriggerVisual(node)) {
    return 96;
  }
  if (workflowNodeIsLogicGateVisual(node)) {
    return 154;
  }
  if (workflowNodeIsDelayVisual(node)) {
    return 136;
  }
  return node && node.type === "agent" && !workflowNodeIsCoordinatorHandoff(node) ? 132 : 104;
}

function workflowNodeConnectorPorts(node) {
  if (workflowNodeIsTriggerVisual(node)) {
    return ["right", "top", "bottom"].map(function(side) {
      return workflowNodePortPoint(node, side);
    });
  }
  return ["left", "right", "top", "bottom"].map(function(side) {
    return workflowNodePortPoint(node, side);
  });
}

function workflowNearestConnectorPorts(fromNode, toNode) {
  const fromPorts = workflowNodeConnectorPorts(fromNode);
  const toPorts = workflowNodeConnectorPorts(toNode);
  let best = { start: fromPorts[1], end: toPorts[0], distance: Number.POSITIVE_INFINITY };
  fromPorts.forEach(function(start) {
    toPorts.forEach(function(end) {
      const distance = Math.pow(start.x - end.x, 2) + Math.pow(start.y - end.y, 2);
      if (distance < best.distance) {
        best = { start, end, distance };
      }
    });
  });
  return best;
}

function workflowConnectorSideVector(side) {
  if (side === "left") return { x: -1, y: 0 };
  if (side === "top") return { x: 0, y: -1 };
  if (side === "bottom") return { x: 0, y: 1 };
  return { x: 1, y: 0 };
}

function workflowConnectorPath(start, end) {
  const curve = workflowConnectorCurve(start, end);
  return "M " + start.x + " " + start.y + " C " + curve.c1x + " " + curve.c1y + ", " + curve.c2x + " " + curve.c2y + ", " + end.x + " " + end.y;
}

function workflowConnectorCurve(start, end) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const distance = Math.sqrt(dx * dx + dy * dy);
  const handle = Math.max(38, Math.min(150, distance * 0.42));
  const startVector = workflowConnectorSideVector(start.side);
  const endVector = workflowConnectorSideVector(end.side);
  const c1x = start.x + startVector.x * handle;
  const c1y = start.y + startVector.y * handle;
  const c2x = end.x + endVector.x * handle;
  const c2y = end.y + endVector.y * handle;
  return { c1x, c1y, c2x, c2y };
}

function workflowConnectorPointAt(start, end, t) {
  const curve = workflowConnectorCurve(start, end);
  const inverse = 1 - t;
  return {
    x: inverse * inverse * inverse * start.x + 3 * inverse * inverse * t * curve.c1x + 3 * inverse * t * t * curve.c2x + t * t * t * end.x,
    y: inverse * inverse * inverse * start.y + 3 * inverse * inverse * t * curve.c1y + 3 * inverse * t * t * curve.c2y + t * t * t * end.y
  };
}

function workflowAgentPortAnchorPoint(node, port) {
  const width = workflowNodeVisualWidth(node);
  const x = Number(node.x || 0);
  const y = Number(node.y || 0) + workflowNodeVisualHeight(node);
  const offsets = {
    model: 0.125,
    memory: 0.375,
    tools: 0.625,
    output: 0.875
  };
  return {
    x: x + width * (offsets[port] || offsets.tools),
    y
  };
}

function workflowAgentAttachmentConnectorsHtml(nodes) {
  return workflowAgentAttachmentItems(nodes).map(function(item) {
    const start = workflowAgentPortAnchorPoint(item.node, item.port);
    const end = {
      x: item.x + 52,
      y: item.y
    };
    const controlY = start.y + Math.max(46, (end.y - start.y) * 0.52);
    return "<path class='workflow-agent-attachment-line " + escapeAttr(item.port) + "' d='M " + start.x + " " + start.y + " C " + start.x + " " + controlY + ", " + end.x + " " + (controlY - 10) + ", " + end.x + " " + end.y + "'><title>" + escapeHtml(item.node.label + " " + item.port + " to " + item.label) + "</title></path>";
  }).join("");
}

function workflowAddStepButtonsHtml(nodes, connectors) {
  if (!nodes || nodes.length === 0) {
    return "<button class='workflow-empty-entry trigger' type='button' data-workflow-add-step-after='' aria-label='Add trigger'" + workflowTooltipAttrs("Add Step") + ">Trigger</button>" +
      "<button class='workflow-empty-entry action' type='button' data-workflow-add-step-after='' aria-label='Add action'" + workflowTooltipAttrs("Add Step") + ">Action</button>";
  }
  const byId = {};
  (nodes || []).forEach(function(node) {
    byId[node.id] = node;
  });
  const buttons = [];
  (connectors || []).forEach(function(connector, index) {
    const from = byId[connector.from];
    const to = byId[connector.to];
    if (!from || !to) {
      return;
    }
    const ports = workflowNearestConnectorPorts(from, to);
    const fromPoint = ports.start;
    const toPoint = ports.end;
    const addPoint = workflowConnectorPointAt(fromPoint, toPoint, 0.5);
    const x = addPoint.x;
    const y = addPoint.y;
    buttons.push("<button class='workflow-add-step-button connection' type='button' style='left:" + x + "px; top:" + y + "px;' data-workflow-add-step-connector-index='" + escapeAttr(String(index)) + "' data-workflow-add-step-after='" + escapeAttr(from.id) + "' data-workflow-add-step-before='" + escapeAttr(to.id) + "' aria-label='Add step'" + workflowTooltipAttrs("Add Step") + "><span class='workflow-add-step-plus' aria-hidden='true'></span></button>");
  });
  (nodes || []).forEach(function(node) {
    const hasOutgoing = (connectors || []).some(function(connector) {
      return connector.from === node.id;
    });
    if (hasOutgoing) {
      return;
    }
    const point = workflowNodePortPoint(node, "output");
    const x = point.x + 33;
    const y = point.y;
    buttons.push("<button class='workflow-add-step-button terminal' type='button' style='left:" + x + "px; top:" + y + "px;' data-workflow-add-step-after='" + escapeAttr(node.id) + "' aria-label='Add step'" + workflowTooltipAttrs("Add Step") + "><span class='workflow-add-step-plus' aria-hidden='true'></span></button>");
  });
  return buttons.join("");
}

function workflowConnectorEndpointControlsHtml(nodes, connectors) {
  const selectedIndex = shellState.settings.workflowBuilder.selectedConnectorIndex;
  if (selectedIndex === "" || !Array.isArray(connectors)) {
    return "";
  }
  const connectorIndex = Number(selectedIndex);
  if (!Number.isInteger(connectorIndex) || connectorIndex < 0 || connectorIndex >= connectors.length) {
    return "";
  }
  const byId = {};
  (nodes || []).forEach(function(node) {
    byId[node.id] = node;
  });
  const connector = connectors[connectorIndex];
  const from = byId[connector.from];
  const to = byId[connector.to];
  if (!from || !to) {
    return "";
  }
  const ports = workflowNearestConnectorPorts(from, to);
  const source = ports.start;
  const target = ports.end;
  return "<button class='workflow-connector-end-handle source' type='button' style='left:" + (source.x - 7) + "px; top:" + (source.y - 7) + "px;' data-workflow-connector-end-index='" + escapeAttr(String(connectorIndex)) + "' data-workflow-connector-end='from' aria-label='Move connection source'" + workflowTooltipAttrs("Move Connection Source") + "></button>" +
    "<button class='workflow-connector-end-handle target' type='button' style='left:" + (target.x - 7) + "px; top:" + (target.y - 7) + "px;' data-workflow-connector-end-index='" + escapeAttr(String(connectorIndex)) + "' data-workflow-connector-end='to' aria-label='Move connection target'" + workflowTooltipAttrs("Move Connection Target") + "></button>";
}

function workflowNodeHtml(node) {
  const active = workflowNodeIsSelected(node.id) ? " active" : "";
  const state = workflowNodeState(node);
  const pending = shellState.settings.workflowBuilder.pendingConnectorFromNodeId === node.id ? " connecting" : "";
  const title = node.label || node.role || "Task";
  return "<article class='workflow-node " + escapeAttr(workflowNodeVisualClass(node)) + " " + escapeAttr(state.statusClass) + active + pending + "' tabindex='0' style='" + workflowNodeInlineStyle(node) + "' data-workflow-node-id='" + escapeAttr(node.id) + "'>" +
    workflowNodeHandlesHtml(node) +
    "<header>" + workflowTriggerNodeRunButtonHtml(node) + "<button class='workflow-node-icon-button' type='button' data-workflow-node-kind-picker='" + escapeAttr(node.id) + "' aria-label='Change " + escapeAttr(node.label || "node") + " type'" + workflowTooltipAttrs(workflowNodeTypeTooltip(node)) + ">" + workflowIconHtml(workflowNodeIconSpec(node)) + "</button><span class='workflow-node-title-button'>" + escapeHtml(title) + "</span>" + workflowNodeHeaderActionsHtml(node) + "</header>" +
    "<div class='workflow-node-body'>" + workflowNodeStatusIconHtml(node, state) + "<small>" + escapeHtml(workflowNodeSummary(node, state)) + "</small></div>" +
    workflowNodePortsHtml(node) +
    workflowNodeResizeHandleHtml(node) +
  "</article>";
}

function workflowNodeInlineStyle(node) {
  const parts = [
    "left:" + Number(node.x || 0) + "px",
    "top:" + Number(node.y || 0) + "px"
  ];
  if (workflowNodeIsDocumentation(node)) {
    parts.push("width:" + workflowNodeVisualWidth(node) + "px");
    parts.push("height:" + workflowNodeVisualHeight(node) + "px");
  }
  return parts.join(";") + ";";
}

function workflowNodeResizeHandleHtml(node) {
  if (!workflowNodeIsDocumentation(node)) {
    return "";
  }
  return "<button class='workflow-node-resize-handle' type='button' data-workflow-node-resize='" + escapeAttr(node.id) + "' aria-label='Resize note'" + workflowTooltipAttrs("Resize Note") + "></button>";
}

function workflowTooltipAttrs(text) {
  const value = escapeAttr(text || "");
  return " data-workflow-tooltip='" + value + "'";
}

function workflowTriggerNodeRunButtonHtml(node) {
  if (!workflowNodeIsTriggerVisual(node)) {
    return "";
  }
  if (workflowDraftIsManagedRuntimeTemplate(shellState.settings.draft)) {
    return "<button class='workflow-trigger-run-button' type='button' disabled aria-label='Project workflows run from coordinator project runs'" + workflowTooltipAttrs("Coordinator Project Run") + "><i class='fa-solid fa-diagram-project' aria-hidden='true'></i></button>";
  }
  const running = Boolean(shellState.settings.workflowBuilder.manualRunRunning);
  return "<button class='workflow-trigger-run-button" + (running ? " is-running" : "") + "' type='button' data-workflow-run-manual aria-label='Run workflow now'" + workflowTooltipAttrs("Run Workflow") + (running ? " disabled" : "") + "><i class='fa-solid " + (running ? "fa-circle-notch workflow-spin" : "fa-bolt") + "' aria-hidden='true'></i></button>";
}

function workflowNodeHeaderActionsHtml(node) {
  const settingsButton = "<button type='button' data-workflow-node-settings='" + escapeAttr(node.id) + "' aria-label='Open node settings'" + workflowTooltipAttrs("Settings") + "><i class='fa-solid fa-gear' aria-hidden='true'></i></button>";
  if (workflowNodeIsTriggerVisual(node)) {
    return "<div>" + settingsButton + "</div>";
  }
  if (workflowDraftIsManagedRuntimeTemplate(shellState.settings.draft)) {
    return "<div>" + settingsButton + "</div>";
  }
  return "<div>" + settingsButton + "<button type='button' data-workflow-remove-node='" + escapeAttr(node.id) + "' aria-label='Remove node'" + workflowTooltipAttrs("Remove Node") + "><i class='fa-solid fa-xmark' aria-hidden='true'></i></button></div>";
}

function workflowNodeVisualClass(node) {
  const classes = [node && node.type ? node.type : "task"];
  if (workflowNodeIsDocumentation(node)) {
    classes.push("note");
    classes.push("note-tone-" + workflowNoteTone(node));
  }
  if (workflowNodeIsTriggerVisual(node)) {
    classes.push("trigger");
  }
  if (workflowNodeIsLogicGateVisual(node)) {
    classes.push("logic-gate");
  }
  if (workflowNodeIsDelayVisual(node)) {
    classes.push("delay");
  }
  return classes.join(" ");
}

function workflowNodeIsTriggerVisual(node) {
  const role = String(node && node.role || "");
  return Boolean(node && node.type === "trigger") || role.indexOf("trigger.") === 0 || role.indexOf("trigger:") === 0;
}

function workflowNodeIsLogicGateVisual(node) {
  const role = String(node && node.role || "");
  return role === "flow.branch" || role === "flow.filter" || role === "flow.merge";
}

function workflowNodeIsDelayVisual(node) {
  return String(node && node.role || "") === "flow.delay";
}

function workflowNodeIsDocumentation(node) {
  return Boolean(node && (node.type === "note" || node.role === "workflow.note"));
}

function workflowNoteTone(node) {
  const tone = String(node && node.config && node.config.tone || "info").trim().toLowerCase();
  return ["info", "warning", "success"].indexOf(tone) >= 0 ? tone : "info";
}

function workflowNodeHandlesHtml(node) {
  if (workflowNodeIsDocumentation(node)) {
    return "";
  }
  const label = escapeAttr(node.label || "node");
  const sides = workflowNodeIsTriggerVisual(node) ? ["right", "top", "bottom"] : ["left", "right", "top", "bottom"];
  const connectionRoles = workflowNodeHandleConnectionRoles(node);
  return sides.map(function(side) {
    const kind = side === "left" || side === "top" ? "input" : "output";
    const roleClass = connectionRoles[side] ? " " + connectionRoles[side] : "";
    return "<button class='workflow-node-handle " + side + " " + kind + roleClass + "' type='button' data-workflow-node-port='" + escapeAttr(node.id) + "' data-workflow-node-port-kind='" + kind + "' data-workflow-node-port-side='" + escapeAttr(side) + "' aria-label='" + (kind === "input" ? "Connect into " : "Connect from ") + label + "'></button>";
  }).join("");
}

function workflowNodeHandleConnectionRoles(node) {
  const roles = {};
  const builder = shellState.settings && shellState.settings.workflowBuilder ? shellState.settings.workflowBuilder : {};
  const nodes = Array.isArray(builder.nodes) ? builder.nodes : [];
  const connectors = Array.isArray(builder.connectors) ? builder.connectors : [];
  const byId = {};
  nodes.forEach(function(candidate) {
    byId[candidate.id] = candidate;
  });
  connectors.forEach(function(connector) {
    const from = byId[connector.from];
    const to = byId[connector.to];
    if (!from || !to) {
      return;
    }
    const ports = workflowNearestConnectorPorts(from, to);
    if (from.id === node.id && ports.start && ports.start.side) {
      roles[ports.start.side] = "connected-source";
    }
    if (to.id === node.id && ports.end && ports.end.side) {
      roles[ports.end.side] = "connected-target";
    }
  });
  return roles;
}

function workflowNodeStatusIconHtml(node, state) {
  if (["configured", "passed", "draft", "documentation"].indexOf(state.statusClass) >= 0) {
    return "<span class='workflow-node-status-spacer' aria-hidden='true'></span>";
  }
  const setupKind = workflowNodeSetupKind(node, state.detail);
  const icon = workflowNodeStatusIconClass(state.statusClass);
  const label = state.detail || state.label || "Node status";
  const content = "<i class='" + escapeAttr(icon) + "' aria-hidden='true'></i>";
  if (setupKind) {
    return "<button class='workflow-node-status-icon " + escapeAttr(state.statusClass) + "' type='button' data-workflow-node-setup='" + escapeAttr(setupKind) + "' data-workflow-node-setup-id='" + escapeAttr(node.id) + "' aria-label='" + escapeAttr(label) + "'" + workflowTooltipAttrs(label) + ">" + content + "</button>";
  }
  return "<span class='workflow-node-status-icon " + escapeAttr(state.statusClass) + "' role='img' aria-label='" + escapeAttr(label) + "'" + workflowTooltipAttrs(label) + ">" + content + "</span>";
}

function workflowNodeStatusIconClass(statusClass) {
  if (statusClass === "failed") return "fa-solid fa-triangle-exclamation";
  if (statusClass === "needs-setup") return "fa-solid fa-circle-exclamation";
  if (statusClass === "running") return "fa-solid fa-circle-notch workflow-spin";
  if (statusClass === "stale") return "fa-solid fa-clock-rotate-left";
  return "fa-regular fa-circle";
}

function workflowNodeBadgeDetailHtml(node, detail) {
  if (!detail) {
    return "";
  }
  const setupKind = workflowNodeSetupKind(node, detail);
  if (!setupKind) {
    return "<em>" + escapeHtml(detail) + "</em>";
  }
  return "<button class='workflow-node-setup-link' type='button' data-workflow-node-setup='" + escapeAttr(setupKind) + "' data-workflow-node-setup-id='" + escapeAttr(node.id) + "' aria-label='" + escapeAttr(detail + " for " + (node.label || node.role || "node")) + "'>" + escapeHtml(detail) + "</button>";
}

function workflowNodeSetupKind(node, detail) {
  const text = String(detail || "");
  const gmailSetupDetails = [
    "Configure Gmail app",
    "Connect Gmail account",
    "Select Gmail account",
    "Add selected Gmail scopes to app",
    "Reconnect Gmail with selected scopes"
  ];
  const connectorId = workflowOAuthConnectorIdForNode(node);
  const connectorName = connectorId && typeof workflowOAuthConnectorMeta === "function" ? workflowOAuthConnectorMeta(connectorId).name : "";
  const oauthSetupDetails = connectorName ? [
    "Configure " + connectorName + " app",
    "Connect " + connectorName + " account",
    "Select " + connectorName + " account",
    "Add selected " + connectorName + " scopes to app",
    "Reconnect " + connectorName + " with selected scopes"
  ] : [];
  if (gmailSetupDetails.indexOf(text) < 0 && oauthSetupDetails.indexOf(text) < 0) {
    return "";
  }
  if (node && node.type === "agent" && !workflowNodeIsCoordinatorHandoff(node) && workflowAgentUsesGmail(node)) {
    return "agent-gmail";
  }
  if (node && node.role && String(node.role).indexOf("gmail.") === 0) {
    return "gmail";
  }
  if (connectorId) {
    return connectorId;
  }
  return "";
}

function workflowOAuthConnectorIdForNode(node) {
  const connectorId = String(node && node.role || "").split(".")[0];
  return typeof workflowOAuthConnectorIds === "function" && workflowOAuthConnectorIds().indexOf(connectorId) >= 0 && connectorId !== "gmail" ? connectorId : "";
}

function workflowNodeIconClass(node) {
  const role = String(node && node.role || "");
  if (workflowNodeIsDocumentation(node)) return "fa-regular fa-note-sticky";
  if (role.indexOf("gmail.") === 0) return "fa-solid fa-envelope";
  if (role.indexOf("github.") === 0) return "fa-brands fa-github";
  if (role.indexOf("gitlab.") === 0) return "fa-brands fa-gitlab";
  if (role.indexOf("calendly.") === 0) return "fa-regular fa-calendar-check";
  const oauthConnectorId = workflowOAuthConnectorIdForNode(node);
  if (oauthConnectorId && typeof workflowOAuthConnectorMeta === "function") {
    return workflowOAuthConnectorMeta(oauthConnectorId).icon || "fa-solid fa-plug";
  }
  if (role === "trigger.manual") return "fa-solid fa-play";
  if (role === "trigger.schedule") return "fa-solid fa-calendar-days";
  if (role === "trigger.webhook") return "fa-solid fa-link";
  if (role.indexOf("trigger.") === 0 || node.type === "trigger") return "fa-solid fa-bolt";
  if (role === "workflow.run-saved" || role.indexOf("workflow.") === 0 || node.type === "workflow") return "fa-solid fa-diagram-project";
  if (role === "coordinator.queue-from-request" || role.indexOf("coordinator.") === 0) return "fa-solid fa-route";
  if (role.indexOf("agent.") === 0 || node.type === "agent") return "fa-solid fa-robot";
  if (role === "flow.merge") return "fa-solid fa-code-merge";
  if (role === "flow.filter") return "fa-solid fa-filter";
  if (role === "flow.branch") return "fa-solid fa-diamond";
  if (role === "flow.delay") return "fa-solid fa-hourglass-half";
  if (role === "flow.loop") return "fa-solid fa-repeat";
  if (role === "flow.retry") return "fa-solid fa-rotate-right";
  if (role === "flow.manual-approval") return "fa-solid fa-thumbs-up";
  if (role.indexOf("flow.") === 0) return "fa-solid fa-code-branch";
  if (role.indexOf("store.") === 0) return "fa-solid fa-database";
  if (role.indexOf("notify.") === 0) return "fa-solid fa-bell";
  if (role.indexOf("http.") === 0 || role.indexOf("webhook.") === 0) return "fa-solid fa-arrow-right-arrow-left";
  if (role.indexOf("code.") === 0) return "fa-solid fa-code";
  if (role.indexOf("data.") === 0 || role.indexOf("email.") === 0) return "fa-solid fa-table";
  return "fa-solid fa-puzzle-piece";
}

function workflowNodeIconSpec(node) {
  const connectorId = workflowConnectorIdForPrimitiveId(node && node.role);
  if (connectorId) {
    return workflowConnectorIconSpec(connectorId, workflowNodeIconClass(node));
  }
  return { icon: workflowNodeIconClass(node) };
}

function workflowNodeTypeTooltip(node) {
  if (workflowNodeIsDocumentation(node)) {
    return "Edit note";
  }
  if (workflowNodeIsTriggerVisual(node)) {
    return "Choose trigger";
  }
  if (node && node.type === "agent" && !workflowNodeIsCoordinatorHandoff(node)) {
    return "Choose agent";
  }
  if (node && node.type === "final") {
    return "Choose target";
  }
  return "Choose action";
}

function workflowNodePortsHtml(node) {
  if (workflowNodeIsDocumentation(node) || workflowNodeIsCoordinatorHandoff(node) || node.type !== "agent") {
    return "";
  }
  return "<div class='workflow-agent-ports'>" +
    workflowAgentPortButtonHtml(node, "agent", "Agent", "fa-solid fa-robot") +
    workflowAgentPortButtonHtml(node, "memory", "Memory", "fa-solid fa-brain") +
    workflowAgentPortButtonHtml(node, "tools", "Access", "fa-solid fa-screwdriver-wrench") +
    workflowAgentPortButtonHtml(node, "output", "Output", "fa-solid fa-file-export") +
  "</div>";
}

function workflowAgentPortButtonHtml(node, port, label, icon) {
  if (port === "agent") {
    return "<button type='button' data-workflow-agent-attachment-node='" + escapeAttr(node.id) + "' data-workflow-agent-attachment='' aria-label='Open agent settings for " + escapeAttr(node.label || "agent") + "'" + workflowTooltipAttrs("Agent settings") + ">" +
      "<i class='" + escapeAttr(icon) + "' aria-hidden='true'></i><span>" + escapeHtml(label) + "</span>" +
    "</button>";
  }
  const helpByPort = {
    memory: "Add memory",
    tools: "Add access and tools",
    output: "Add output"
  };
  return "<button type='button' data-workflow-agent-port-node='" + escapeAttr(node.id) + "' data-workflow-agent-port='" + escapeAttr(port) + "' aria-label='Choose " + escapeAttr(label.toLowerCase()) + " for " + escapeAttr(node.label || "agent") + "'" + workflowTooltipAttrs(helpByPort[port] || ("Configure " + label.toLowerCase())) + ">" +
    "<i class='" + escapeAttr(icon) + "' aria-hidden='true'></i><span>" + escapeHtml(label) + "</span>" +
  "</button>";
}

function workflowAgentAttachmentsHtml(nodes) {
  return workflowAgentAttachmentItems(nodes).map(function(item) {
    return "<button class='workflow-agent-attachment " + escapeAttr(item.port) + "' type='button' style='left:" + item.x + "px; top:" + item.y + "px;' data-workflow-agent-attachment-node='" + escapeAttr(item.node.id) + "' data-workflow-agent-attachment='" + escapeAttr(item.id) + "' aria-label='Configure " + escapeAttr(item.label) + " for " + escapeAttr(item.node.label || "agent") + "'" + workflowTooltipAttrs(workflowAgentAttachmentTooltip(item)) + ">" +
      workflowIconHtml(item) + "<b>" + escapeHtml(item.label) + "</b>" +
    "</button>";
  }).join("");
}

function workflowAgentAttachmentTooltip(item) {
  if (!item) {
    return "Settings";
  }
  if (item.port === "memory") {
    return "Memory settings";
  }
  if (item.port === "output") {
    return "Output settings";
  }
  return (item.label || "Tool") + " settings";
}

function workflowAgentAttachmentItems(nodes) {
  const items = [];
  (nodes || []).forEach(function(node) {
    if (!node || node.type !== "agent" || workflowNodeIsCoordinatorHandoff(node)) {
      return;
    }
    const memory = workflowAgentMemoryAttachment(node);
    if (memory) {
      items.push(memory);
    }
    workflowAgentToolAttachments(node).forEach(function(tool) {
      items.push(tool);
    });
    items.push(workflowAgentOutputAttachment(node));
  });
  return items;
}

function workflowAgentMemoryAttachment(node) {
  const memory = workflowNormalizedAgentMemory(node.memory);
  if (!memory || memory === "None") {
    return null;
  }
  const anchor = workflowAgentPortAnchorPoint(node, "memory");
  return {
    node,
    port: "memory",
    id: "memory",
    label: memory,
    detail: "Agent memory",
    icon: memory === "Project memory" ? "fa-solid fa-brain" : "fa-solid fa-window-maximize",
    x: Math.round(anchor.x - 52),
    y: Math.round(Number(node.y || 0) + workflowNodeVisualHeight(node) + 46)
  };
}

function workflowAgentToolAttachments(node) {
  const products = workflowAgentToolProducts(node);
  const anchor = workflowAgentPortAnchorPoint(node, "tools");
  return products.map(function(product, index) {
    const offset = (index - (products.length - 1) / 2) * 120;
    return Object.assign({}, product, {
      node,
      port: "tools",
      x: Math.round(anchor.x - 52 + offset),
      y: Math.round(Number(node.y || 0) + workflowNodeVisualHeight(node) + 118)
    });
  });
}

function workflowAgentOutputAttachment(node) {
  const anchor = workflowAgentPortAnchorPoint(node, "output");
  const output = String(node.outputFormatter || "Structured JSON");
  return {
    node,
    port: "output",
    id: "output",
    label: workflowOutputFormatterLabel(output),
    detail: "Agent output",
    icon: output === "Markdown" ? "fa-brands fa-markdown" : output === "Plain text" ? "fa-solid fa-align-left" : "fa-solid fa-file-export",
    x: Math.round(anchor.x - 52),
    y: Math.round(Number(node.y || 0) + workflowNodeVisualHeight(node) + 46)
  };
}

function workflowAgentToolProducts(node) {
  const tools = Array.isArray(node.tools) ? node.tools : String(node.tools || "").split(/[,\\s]+/).filter(Boolean);
  const products = [];
  function include(id, matcher, label, icon, detail) {
    if (products.some(function(product) { return product.id === id; })) {
      return;
    }
    if (tools.some(matcher)) {
      const connectorId = workflowConnectorIdForToolProductId(id);
      const iconSpec = connectorId ? workflowConnectorIconSpec(connectorId, icon) : { icon: icon };
      products.push(Object.assign({ id, label, detail }, iconSpec));
    }
  }
  const connectorIds = typeof workflowOAuthConnectorIds === "function" ? workflowOAuthConnectorIds() : ["gmail"];
  connectorIds.forEach(function(connectorId) {
    const meta = typeof workflowOAuthConnectorMeta === "function" ? workflowOAuthConnectorMeta(connectorId) : { name: connectorId, icon: "fa-solid fa-plug" };
    include("tool." + connectorId, function(tool) { return String(tool || "").indexOf(connectorId + ".") === 0; }, meta.name, meta.icon || "fa-solid fa-plug", "Connected app");
  });
  include("tool.email-parser", function(tool) { return String(tool || "") === "email.parse-work-request"; }, "Email parser", "fa-solid fa-file-lines", "Work request format");
  include("tool.coordinator", function(tool) { return String(tool || "").indexOf("coordinator.") === 0; }, "Coordinator", "fa-solid fa-route", "Work handoff");
  include("tool.storage", function(tool) { return String(tool || "").indexOf("store.") === 0; }, "Storage", "fa-solid fa-database", "Workflow state");
  include("tool.http", function(tool) { return String(tool || "").indexOf("http.") === 0 || String(tool || "").indexOf("webhook.") === 0; }, "HTTP", "fa-solid fa-arrow-right-arrow-left", "API access");
  include("tool.code", function(tool) { return String(tool || "").indexOf("code.") === 0 || String(tool || "").indexOf("repo.") === 0 || String(tool || "").indexOf("repo:") === 0; }, "Developer actions", "fa-solid fa-code", "Patch and command actions");
  include("tool.filesystem", function(tool) { const id = String(tool || ""); return id === "filesystem:read" || id === "repo.list-files" || id === "repo.read-text" || id === "repo.diff"; }, "Project files", "fa-solid fa-folder-tree", "Repository read access");
  include("tool.workspace", function(tool) { const id = String(tool || ""); return id === "workspace-write" || id === "filesystem:workspace-write" || id === "artifact.write" || id === "artifact.append" || id === "code.generate-patch"; }, "Run workspace", "fa-solid fa-pen-to-square", "Artifacts and proposed changes");
  include("tool.verifier", function(tool) { const id = String(tool || ""); return id === "verifier:command" || id === "repo.run-check" || id === "code.run-js" || id === "code.run-python" || id === "code.format" || id === "code.lint" || id === "code.security-scan"; }, "Checks", "fa-solid fa-vial-circle-check", "Build, test, lint, and scan");
  include("tool.browser", function(tool) { const id = String(tool || ""); return id.indexOf("browser:") === 0 || id === "browser.capture-page"; }, "Browser", "fa-solid fa-window-maximize", "Browser QA");
  include("tool.vision", function(tool) { const id = String(tool || ""); return id === "vision:analyze" || id === "research.analyze-visual"; }, "Visual analysis", "fa-solid fa-eye", "Vision-capable model required");
  include("tool.artifacts", function(tool) { return String(tool || "").indexOf("artifact.") === 0; }, "Artifacts", "fa-solid fa-file-lines", "Run files");
  include("tool.notify", function(tool) { return String(tool || "").indexOf("notify.") === 0; }, "Notifications", "fa-solid fa-bell", "Dashboard output");
  return products;
}

function workflowNodeState(node) {
  if (workflowNodeIsDocumentation(node)) {
    return {
      label: "Note",
      statusClass: "documentation",
      detail: ""
    };
  }
  const testNode = workflowTestNodeFor(node.id);
  if (testNode && testNode.status && testNode.status !== "pending") {
    if (shellState.settings.workflowBuilder.testResultStale) {
      return {
        label: "Stale test",
        statusClass: "stale",
        detail: "Graph changed since last test"
      };
    }
    return {
      label: testNode.status,
      statusClass: testNode.status,
      detail: testNode.error || ""
    };
  }
  const issues = workflowNodeIssues(node);
  if (issues.length > 0) {
    return {
      label: "Needs setup",
      statusClass: "needs-setup",
      detail: issues[0]
    };
  }
  if (workflowNodeIsConfigured(node)) {
    return {
      label: "Configured",
      statusClass: "configured",
      detail: ""
    };
  }
  return {
    label: "Draft",
    statusClass: "draft",
    detail: ""
  };
}

function workflowTestNodeFor(nodeId) {
  const result = shellState.settings.workflowBuilder.testResult;
  const nodes = result && Array.isArray(result.nodes) ? result.nodes : [];
  return nodes.find(function(node) {
    return node.nodeId === nodeId;
  }) || null;
}

function workflowNodeIssues(node) {
  const issues = [];
  if (workflowNodeIsDocumentation(node)) {
    return issues;
  }
  if (node.type !== "trigger" && shellState.settings.draft && Array.isArray(shellState.settings.draft.nodes) && shellState.settings.draft.nodes.length > 1) {
    const connectors = Array.isArray(shellState.settings.draft.connectors) ? shellState.settings.draft.connectors : [];
    const hasIncoming = connectors.some(function(connector) {
      return connector.to === node.id;
    });
    if (!hasIncoming) {
      issues.push("Connect upstream data");
    }
  }
  if (!workflowNodeIsConfigured(node)) {
    issues.push(node.type === "trigger" ? "Choose trigger event" : "Choose action");
  }
  if (node.type === "agent" && !workflowNodeIsCoordinatorHandoff(node) && !workflowAgentConfiguredRole(node)) {
    issues.push("Choose agent role");
  }
  if (node.type === "agent" && node.config && node.config.managedRuntimeTemplate === true) {
    if (node.config.sharedProjectContext !== true || node.config.projectContextRequired !== true) {
      issues.push("Require project context");
    }
    if (node.config.reportToCoordinator !== true) {
      issues.push("Report to coordinator");
    }
    if (String(node.memory || "") !== "Project memory") {
      issues.push("Use project memory");
    }
  }
  if (node.type === "agent" && !workflowNodeIsCoordinatorHandoff(node) && workflowAgentUsesGmail(node)) {
    const config = shellState.settingsCatalogs.oauthAppConfigs && shellState.settingsCatalogs.oauthAppConfigs.gmail;
    const accounts = workflowConnectedOAuthConnectorAccounts(Array.isArray(shellState.settingsCatalogs.oauthAccounts) ? shellState.settingsCatalogs.oauthAccounts : []);
    const selectedAccount = node.config && node.config.accountId ? workflowGmailAccountById(node.config.accountId) : null;
    if (!config || !config.clientSecretConfigured) {
      issues.push("Configure Gmail app");
    } else if (accounts.length === 0) {
      issues.push("Connect Gmail account");
    } else if (!node.config || !node.config.accountId) {
      issues.push("Select Gmail account");
    } else if (!selectedAccount || selectedAccount.status !== "connected") {
      issues.push("Reconnect Gmail account");
    }
  }
  if (typeof workflowNodeMappingIssues === "function") {
    workflowNodeMappingIssues(node).forEach(function(issue) {
      issues.push(issue);
    });
  }
  if (node.type !== "agent" || workflowNodeIsCoordinatorHandoff(node)) {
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
      if (node.role === "notify.dashboard" && setting.name === "title") {
        const configuredTitle = node.config && (node.config.titlePath || node.config.title || "Workflow notification");
        if (String(configuredTitle || "").trim()) {
          return;
        }
      }
      if (node.role === "coordinator.queue-from-request") {
        if (setting.name === "projectPath") {
          return;
        }
        if (setting.name === "request") {
          if (typeof workflowCoordinatorRequestConfigured === "function" && !workflowCoordinatorRequestConfigured(node)) {
            issues.push("Select request source or type a literal request");
          }
          return;
        }
        if (setting.name === "workflowTemplate") {
          if (typeof workflowCoordinatorWorkflowTemplateConfigured === "function" && !workflowCoordinatorWorkflowTemplateConfigured(node)) {
            issues.push("Select workflow template or provide upstream workflowTemplateId");
          }
          return;
        }
      }
      if (value === undefined || value === null || String(value).trim() === "") {
        issues.push("Missing " + (setting.label || setting.name));
      }
    });
  }
  if (node.role && String(node.role).indexOf("gmail.") === 0) {
    const config = shellState.settingsCatalogs.oauthAppConfigs && shellState.settingsCatalogs.oauthAppConfigs.gmail;
    const accounts = workflowConnectedOAuthConnectorAccounts(Array.isArray(shellState.settingsCatalogs.oauthAccounts) ? shellState.settingsCatalogs.oauthAccounts : []);
    const selectedScopes = workflowGmailSelectedScopes(node);
    const appScopes = config && Array.isArray(config.scopes) ? config.scopes : [];
    const selectedAccount = node.config && node.config.accountId ? workflowGmailAccountById(node.config.accountId) : null;
    if (!config || !config.clientSecretConfigured) {
      issues.push("Configure Gmail app");
    } else if (accounts.length === 0) {
      issues.push("Connect Gmail account");
    } else if (!node.config || !node.config.accountId) {
      issues.push("Select Gmail account");
    } else if (!selectedAccount || selectedAccount.status !== "connected") {
      issues.push("Reconnect Gmail account");
    } else if (selectedScopes.some(function(scope) { return typeof workflowValidationScopesCover === "function" ? !workflowValidationScopesCover("gmail", appScopes, scope) : appScopes.indexOf(scope) < 0; })) {
      issues.push("Add selected Gmail scopes to app");
    } else if (selectedAccount && selectedScopes.some(function(scope) { return typeof workflowValidationScopesCover === "function" ? !workflowValidationScopesCover("gmail", selectedAccount.scopes, scope) : !Array.isArray(selectedAccount.scopes) || selectedAccount.scopes.indexOf(scope) < 0; })) {
      issues.push("Reconnect Gmail with selected scopes");
    }
  }
  const oauthConnectorId = workflowOAuthConnectorIdForNode(node);
  if (oauthConnectorId) {
    const meta = typeof workflowOAuthConnectorMeta === "function" ? workflowOAuthConnectorMeta(oauthConnectorId) : { name: oauthConnectorId };
    workflowOAuthConnectorSetupIssues(node, oauthConnectorId, meta.name, issues);
  }
  return issues;
}

function workflowOAuthConnectorSetupIssues(node, connectorId, connectorName, issues) {
    const config = shellState.settingsCatalogs.oauthAppConfigs && shellState.settingsCatalogs.oauthAppConfigs[connectorId];
    const accountsByConnector = shellState.settingsCatalogs.oauthAccountsByConnector || {};
    const accounts = workflowConnectedOAuthConnectorAccounts(Array.isArray(accountsByConnector[connectorId]) ? accountsByConnector[connectorId] : []);
    const selectedScopes = node.config && Array.isArray(node.config.requiredScopes) ? node.config.requiredScopes.filter(Boolean) : [];
    const appScopes = config && Array.isArray(config.scopes) ? config.scopes : [];
    const selectedAccount = node.config && node.config.accountId ? workflowOAuthConnectorAccountById(connectorId, node.config.accountId) : null;
    if (!config || !config.clientSecretConfigured) {
      issues.push("Configure " + connectorName + " app");
    } else if (accounts.length === 0) {
      issues.push("Connect " + connectorName + " account");
    } else if (!node.config || !node.config.accountId) {
      issues.push("Select " + connectorName + " account");
    } else if (!selectedAccount || selectedAccount.status !== "connected") {
      issues.push("Reconnect " + connectorName + " account");
    } else if (selectedScopes.some(function(scope) { return typeof workflowValidationScopesCover === "function" ? !workflowValidationScopesCover(connectorId, appScopes, scope) : appScopes.indexOf(scope) < 0; })) {
      issues.push("Add selected " + connectorName + " scopes to app");
    } else if (selectedAccount && selectedScopes.some(function(scope) { return typeof workflowValidationScopesCover === "function" ? !workflowValidationScopesCover(connectorId, selectedAccount.scopes, scope) : !Array.isArray(selectedAccount.scopes) || selectedAccount.scopes.indexOf(scope) < 0; })) {
      issues.push("Reconnect " + connectorName + " with selected scopes");
    }
}

function workflowNodeSummary(node, state) {
  if (state.statusClass === "failed") {
    return "Test failed";
  }
  if (state.statusClass === "needs-setup") {
    return "Needs setup";
  }
  if (state.detail) {
    return state.detail;
  }
  if (node.role === "trigger.schedule") {
    return workflowScheduleIntervalLabel(workflowScheduleIntervalValue(node.config || {}));
  }
  if (node.role === "trigger.manual") {
    return "Run from workflow screen";
  }
  if (node.role === "trigger.manual-chat") {
    return "Run from chat message";
  }
  if (node.role === "trigger.webhook") {
    return "Inbound webhook";
  }
  if (workflowNodeIsDocumentation(node)) {
    return node.config && node.config.body ? String(node.config.body) : node.objective || "Workflow documentation";
  }
  if (node.role === "flow.delay") {
    return workflowDelaySummary(node.config || {});
  }
  if (node.role && String(node.role).indexOf("gmail.") === 0) {
    const account = workflowGmailAccountById(node.config && node.config.accountId);
    const query = node.config && node.config.query ? " · " + node.config.query : "";
    return (account ? gmailAccountDisplayName(account) : "Gmail account not selected") + query;
  }
  const oauthConnectorId = workflowOAuthConnectorIdForNode(node);
  if (oauthConnectorId) {
    const meta = typeof workflowOAuthConnectorMeta === "function" ? workflowOAuthConnectorMeta(oauthConnectorId) : { name: oauthConnectorId };
    const account = workflowOAuthConnectorAccountById(oauthConnectorId, node.config && node.config.accountId);
    const path = node.config && node.config.path ? " · " + node.config.path : "";
    return (account ? oauthConnectorAccountDisplayName(account, meta.name) : meta.name + " account not selected") + path;
  }
  if (node.type === "agent" && !workflowNodeIsCoordinatorHandoff(node)) {
    const role = workflowAgentConfiguredRole(node);
    return [node.provider, node.model || role].filter(Boolean).join(" · ") || node.objective || "Agent runtime";
  }
  if (node.role === "notify.dashboard") {
    const severity = node.config && node.config.severity ? node.config.severity : "auto";
    const message = node.config && (node.config.messagePath || node.config.titlePath || node.config.title);
    return [severity === "auto" ? "Auto severity" : titleCase(severity), message].filter(Boolean).join(" · ") || "Dashboard notification";
  }
  if (node.role === "coordinator.queue-from-request") {
    return node.config && (node.config.workflowTemplate || node.config.workflowTemplatePath || node.config.projectPath || node.config.projectName) || "Queue coordinator work";
  }
  if (node.role === "email.parse-work-request") {
    return "Parse work request fields";
  }
  const primitive = workflowPrimitiveById(node.role || "");
  return node.config && (node.config.query || node.config.title || node.config.message || node.config.workflowTemplate) || (primitive && primitive.label) || "Workflow step";
}

function workflowDelaySummary(config) {
  const durationMs = Number(config.durationMs || 0);
  const durationSeconds = Number(config.durationSeconds || 0);
  if (durationMs > 0) {
    return workflowDurationLabel(durationMs);
  }
  if (durationSeconds > 0) {
    return workflowDurationLabel(durationSeconds * 1000);
  }
  if (config.until) {
    return "Until " + String(config.until);
  }
  return "Wait step";
}

function workflowDurationLabel(milliseconds) {
  const totalSeconds = Math.max(0, Math.round(Number(milliseconds || 0) / 1000));
  if (totalSeconds < 60) {
    return String(totalSeconds) + " sec";
  }
  const minutes = Math.round(totalSeconds / 60);
  if (minutes < 60) {
    return String(minutes) + " min";
  }
  const hours = Math.round(minutes / 60);
  return String(hours) + " hr";
}

function workflowNodeOutputContract(node) {
  const primitive = workflowPrimitiveById(node.role || "");
  return primitive && primitive.outputContract ? primitive.outputContract : "";
}

function workflowGmailAccountById(accountId) {
  const accounts = Array.isArray(shellState.settingsCatalogs.oauthAccounts) ? shellState.settingsCatalogs.oauthAccounts : [];
  return accounts.find(function(account) {
    return account.id === accountId;
  }) || null;
}

function workflowGitHubAccountById(accountId) {
  return workflowOAuthConnectorAccountById("github", accountId);
}

function workflowOAuthConnectorAccountById(connectorId, accountId) {
  const byConnector = shellState.settingsCatalogs.oauthAccountsByConnector || {};
  const accounts = Array.isArray(byConnector[connectorId]) ? byConnector[connectorId] : [];
  return accounts.find(function(account) {
    return account.id === accountId;
  }) || null;
}
`;
