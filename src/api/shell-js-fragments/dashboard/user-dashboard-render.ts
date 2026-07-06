export const SHELL_USER_DASHBOARD_RENDER_JS = `
function activeUserDashboard() {
  const state = ensureUserDashboardState();
  return state.dashboards.find(function(item) {
    return item.id === state.activeDashboardId;
  }) || state.dashboards[0];
}

function userDashboardById(id) {
  const state = ensureUserDashboardState();
  return state.dashboards.find(function(item) {
    return item.id === id;
  }) || null;
}

function userDashboardComponentRegistry() {
  return [
    { id: "summary", label: "Activity summary", icon: "fa-solid fa-gauge-high", description: "Workflow, output, failure, and session totals.", width: 520, height: 260 },
    { id: "serviceHealth", label: "Service health", icon: "fa-solid fa-heart-pulse", description: "Worker, run queue, approvals, and recent failures.", width: 520, height: 300 },
    { id: "workflowRuns", label: "Workflow runs", icon: "fa-solid fa-diagram-project", description: "Recent workflow and automation results.", width: 520, height: 360 },
    { id: "activeRuns", label: "Active system work", icon: "fa-solid fa-circle-nodes", description: "Queued or running coordinator work.", width: 420, height: 320 },
    { id: "outputsIssues", label: "Outputs and issues", icon: "fa-solid fa-file-circle-exclamation", description: "Today artifacts, failures, and queue/provider events.", width: 520, height: 320 },
    { id: "automations", label: "Automations", icon: "fa-solid fa-clock-rotate-left", description: "Automation queue and saved automations.", width: 420, height: 300 },
    { id: "notifications", label: "Notifications", icon: "fa-regular fa-bell", description: "Dashboard notifications and generated outputs.", width: 420, height: 320 },
    { id: "sessions", label: "Sessions", icon: "fa-regular fa-message", description: "Recent coordinator conversations.", width: 420, height: 320 },
    { id: "calendar", label: "Calendar", icon: "fa-regular fa-calendar", description: "Calendar management component shell.", width: 440, height: 330 },
    { id: "email", label: "Email", icon: "fa-regular fa-envelope", description: "Email management component shell.", width: 420, height: 300 },
    { id: "plannerSources", label: "Planner sources", icon: "fa-solid fa-plug-circle-check", description: "Connector-backed planner ingestion status.", width: 500, height: 320 },
    { id: "plannerTasks", label: "Planner tasks", icon: "fa-solid fa-list-check", description: "Open tasks projected from planner artifacts.", width: 500, height: 360 },
    { id: "plannerArtifacts", label: "Planner artifacts", icon: "fa-solid fa-inbox", description: "Recent source artifacts and assessment details.", width: 520, height: 380 },
    { id: "plannerSchedule", label: "Meetings and time off", icon: "fa-regular fa-calendar-check", description: "Planner meetings, vacations, and availability signals.", width: 500, height: 320 },
    { id: "plannerConflicts", label: "Planner conflicts", icon: "fa-solid fa-triangle-exclamation", description: "Calendar overlaps and accepted Planner conflict checks.", width: 500, height: 320 },
    { id: "plannerChat", label: "Planner chat", icon: "fa-regular fa-comments", description: "Grounded planner corpus Q&A with artifact citations.", width: 620, height: 360 },
    { id: "finance", label: "Finance", icon: "fa-solid fa-chart-simple", description: "Finance management component shell.", width: 420, height: 300 },
    { id: "note", label: "Note", icon: "fa-regular fa-note-sticky", description: "Pinned task context or operating notes.", width: 360, height: 240 }
  ];
}

function userDashboardComponentMeta(type) {
  return userDashboardComponentRegistry().find(function(item) {
    return item.id === type;
  }) || userDashboardComponentRegistry()[0];
}

function renderUserDashboard(options) {
  const root = document.getElementById("dashboard-screen");
  if (!root) {
    return;
  }
  saveUserDashboardCalendarScrollPositions();
  const state = ensureUserDashboardState();
  const dashboard = activeUserDashboard();
  refreshUserDashboardConnectorAccounts(dashboard);
  refreshUserDashboardCalendarComponents(dashboard);
  refreshUserDashboardPlannerComponents(dashboard);
  const tabClass = state.tabSide === "right" ? " tabs-right" : " tabs-left";
  const layoutKey = userDashboardLayoutKey(dashboard);
  if (!(options && options.full === true) && patchUserDashboard(root, dashboard, state, tabClass, layoutKey)) {
    restoreUserDashboardCalendarScrollPositions();
    userDashboardRefreshActivityWorkflowLibraryIfNeeded();
    return;
  }
  root.innerHTML = "<section class='user-dashboard-shell" + tabClass + (dashboard.locked ? " locked" : "") + "' data-dashboard-shell data-dashboard-id='" + escapeAttr(dashboard.id || "") + "' data-dashboard-layout-key='" + escapeAttr(layoutKey) + "'>" +
    userDashboardTabsHtml(state, dashboard) +
    "<div class='user-dashboard-main'>" +
      userDashboardHeaderHtml(dashboard, state) +
      userDashboardWorksurfaceHtml(dashboard, state) +
      userDashboardOverlaysHtml(state) +
    "</div>" +
  "</section>";
  restoreUserDashboardCalendarScrollPositions();
  userDashboardRefreshActivityWorkflowLibraryIfNeeded();
}

function userDashboardRefreshActivityWorkflowLibraryIfNeeded() {
  if (typeof systemActivityModel === "function" && typeof activityNeedsWorkflowRefresh === "function" && typeof refreshActivityWorkflowLibrary === "function") {
    const activityModel = systemActivityModel();
    if (activityNeedsWorkflowRefresh(activityModel)) {
      void refreshActivityWorkflowLibrary();
    }
  }
}

function patchUserDashboard(root, dashboard, state, tabClass, layoutKey) {
  const shell = root.querySelector("[data-dashboard-shell]");
  const main = shell ? shell.querySelector(".user-dashboard-main") : null;
  const canvas = shell ? shell.querySelector("[data-dashboard-canvas]") : null;
  if (!shell || !main || !canvas || shell.dataset.dashboardId !== String(dashboard.id || "") || shell.dataset.dashboardLayoutKey !== layoutKey) {
    return false;
  }
  shell.className = "user-dashboard-shell" + tabClass + (dashboard.locked ? " locked" : "");
  shell.dataset.dashboardId = String(dashboard.id || "");
  shell.dataset.dashboardLayoutKey = layoutKey;
  const tabs = shell.querySelector("[data-dashboard-tab-bar]");
  if (tabs) {
    tabs.outerHTML = userDashboardTabsHtml(state, dashboard);
  }
  const header = main.querySelector("[data-dashboard-header]");
  if (header) {
    header.outerHTML = userDashboardHeaderHtml(dashboard, state);
  }
  const bounds = userDashboardCanvasBounds(dashboard);
  canvas.style.width = String(bounds.width) + "px";
  canvas.style.height = String(bounds.height) + "px";
  const components = Array.isArray(dashboard.components) ? dashboard.components : [];
  for (const component of components) {
    const element = userDashboardComponentElement(canvas, component.id || "");
    if (!element) {
      return false;
    }
    patchUserDashboardComponent(element, component);
  }
  const overlays = main.querySelector("[data-dashboard-overlays]");
  if (overlays) {
    overlays.innerHTML = userDashboardOverlaysInnerHtml(state);
  }
  return true;
}

function userDashboardComponentElement(canvas, componentId) {
  return Array.from(canvas.querySelectorAll("[data-dashboard-component-id]")).find(function(element) {
    return element.dataset.dashboardComponentId === String(componentId || "");
  }) || null;
}

function patchUserDashboardComponent(element, component) {
  const meta = userDashboardComponentMeta(component.type);
  element.className = "user-dashboard-component";
  element.setAttribute("style", userDashboardComponentStyle(component));
  const headerInnerHtml = userDashboardComponentHeaderInnerHtml(component, meta);
  const headerKey = userDashboardPatchHash(headerInnerHtml);
  const header = element.querySelector(".user-dashboard-component-header");
  if (header && header.dataset.dashboardComponentHeaderKey !== headerKey) {
    header.outerHTML = userDashboardComponentHeaderHtml(component, meta);
  }
  const bodyHtml = userDashboardComponentBodyHtml(component, meta);
  const bodyKey = userDashboardPatchHash(bodyHtml);
  const body = element.querySelector("[data-dashboard-component-body]");
  if (body && body.dataset.dashboardComponentBodyKey !== bodyKey) {
    body.outerHTML = "<div " + userDashboardComponentBodyAttrs(component, bodyKey) + ">" + bodyHtml + "</div>";
  }
}

function userDashboardOverlaysHtml(state) {
  return "<div data-dashboard-overlays>" + userDashboardOverlaysInnerHtml(state) + "</div>";
}

function userDashboardOverlaysInnerHtml(state) {
  return userDashboardContextMenuHtml(state) +
    userDashboardPlannerCalendarActionOverlayHtml() +
    userDashboardPlannerCalendarCreateOverlayHtml() +
    userDashboardPlannerArtifactOverlayHtml();
}

function userDashboardLayoutKey(dashboard) {
  const components = Array.isArray(dashboard.components) ? dashboard.components : [];
  return [
    dashboard.id || "",
    dashboard.category || "",
    components.map(function(component) {
      return [component.id || "", component.type || ""].join(":");
    }).join("|")
  ].join("::");
}

function userDashboardPatchHash(value) {
  if (typeof shellCacheHash === "function") {
    return shellCacheHash(value);
  }
  const text = String(value || "");
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return String(hash >>> 0) + ":" + String(text.length);
}

function userDashboardHeaderHtml(dashboard, state) {
  const meta = userDashboardCategoryMeta(dashboard.category);
  return "<header class='user-dashboard-header' data-dashboard-header data-dashboard-id='" + escapeAttr(dashboard.id) + "'>" +
    "<div class='user-dashboard-title-group'>" +
      "<p class='panel-kicker'>Dashboard</p>" +
      "<span class='user-dashboard-title-row'>" +
        "<i class='" + escapeAttr(meta.icon) + "' aria-hidden='true'></i>" +
        "<input data-dashboard-name-input oncontextmenu='openUserDashboardMenuFromInline(event); return false;' value='" + escapeAttr(dashboard.name) + "' aria-label='Dashboard name'" + (dashboard.locked ? " disabled" : "") + ">" +
      "</span>" +
    "</div>" +
    "<div class='user-dashboard-save-state' title='" + escapeAttr(userDashboardSavedLabel(state, dashboard)) + "'>" +
      "<i class='fa-regular fa-circle-check' aria-hidden='true'></i><span>" + escapeHtml(userDashboardSavedLabel(state, dashboard)) + "</span>" +
    "</div>" +
  "</header>";
}

function userDashboardSavedLabel(state, dashboard) {
  const value = state.lastSavedAt || dashboard.updatedAt || dashboard.createdAt || "";
  return value ? "Saved " + compactDateTime(value) : "Autosaved";
}

function userDashboardTabsHtml(state, activeDashboard) {
  return "<aside class='user-dashboard-tabs' data-dashboard-tab-bar aria-label='Saved dashboards'>" +
    state.dashboards.map(function(dashboard) {
      const meta = userDashboardCategoryMeta(dashboard.category);
      return "<button type='button' class='user-dashboard-tab" + (dashboard.id === activeDashboard.id ? " active" : "") + "' data-dashboard-tab-id='" + escapeAttr(dashboard.id) + "' title='" + escapeAttr(dashboard.name) + "'>" +
        "<i class='" + escapeAttr(meta.icon) + "' aria-hidden='true'></i><span>" + escapeHtml(dashboard.name) + "</span>" +
      "</button>";
    }).join("") +
    "<button type='button' class='user-dashboard-tab add' data-dashboard-new title='New dashboard'><i class='fa-solid fa-plus' aria-hidden='true'></i><span>New</span></button>" +
  "</aside>";
}

function userDashboardWorksurfaceHtml(dashboard, state) {
  const bounds = userDashboardCanvasBounds(dashboard);
  return "<div class='user-dashboard-worksurface' data-dashboard-worksurface>" +
    "<div class='user-dashboard-canvas' data-dashboard-canvas style='width:" + escapeAttr(String(bounds.width)) + "px; height:" + escapeAttr(String(bounds.height)) + "px;'>" +
      "<div class='user-dashboard-grid-lines' aria-hidden='true'></div>" +
      dashboard.components.map(userDashboardComponentHtml).join("") +
    "</div>" +
  "</div>";
}

function userDashboardCanvasBounds(dashboard) {
  const components = Array.isArray(dashboard.components) ? dashboard.components : [];
  return components.reduce(function(bounds, component) {
    return {
      width: Math.max(bounds.width, Number(component.x || 0) + Number(component.width || 0) + 160),
      height: Math.max(bounds.height, Number(component.y || 0) + Number(component.height || 0) + 160)
    };
  }, { width: 1280, height: 820 });
}

function userDashboardComponentHtml(component) {
  const meta = userDashboardComponentMeta(component.type);
  const collapsed = false;
  const bodyHtml = userDashboardComponentBodyHtml(component, meta);
  return "<article class='user-dashboard-component" + (collapsed ? " collapsed" : "") + "' data-dashboard-component-id='" + escapeAttr(component.id) + "' style='" + userDashboardComponentStyle(component) + "'>" +
    userDashboardComponentHeaderHtml(component, meta) +
    "<div " + userDashboardComponentBodyAttrs(component, userDashboardPatchHash(bodyHtml)) + ">" + bodyHtml + "</div>" +
    "<div class='user-dashboard-resize-handle user-dashboard-unlocked-control' data-dashboard-resize-handle role='separator' aria-label='Resize component'></div>" +
  "</article>";
}

function userDashboardComponentStyle(component) {
  return "left:" + escapeAttr(String(component.x)) + "px;top:" + escapeAttr(String(component.y)) + "px;width:" + escapeAttr(String(component.width)) + "px;height:" + escapeAttr(String(component.height)) + "px;";
}

function userDashboardComponentHeaderHtml(component, meta) {
  const html = userDashboardComponentHeaderInnerHtml(component, meta);
  return "<header class='user-dashboard-component-header' data-dashboard-component-header-key='" + escapeAttr(userDashboardPatchHash(html)) + "'>" + html + "</header>";
}

function userDashboardComponentHeaderInnerHtml(component, meta) {
  return "<span class='user-dashboard-component-drag user-dashboard-unlocked-control' data-dashboard-drag-handle title='Drag component'><i class='fa-solid fa-grip-vertical' aria-hidden='true'></i></span>" +
    "<span class='user-dashboard-component-icon'><i class='" + escapeAttr(meta.icon) + "' aria-hidden='true'></i></span>" +
    "<div class='user-dashboard-component-title'><b>" + escapeHtml(component.title || meta.label) + "</b><small>" + escapeHtml(userDashboardComponentSubhead(component, meta)) + "</small></div>" +
    userDashboardComponentHeaderActionsHtml(component) +
    "<button class='panel-icon user-dashboard-unlocked-control' type='button' data-dashboard-component-settings aria-label='Component settings' title='Settings'><i class='fa-solid fa-gear' aria-hidden='true'></i></button>";
}

function userDashboardComponentBodyAttrs(component, bodyKey) {
  const bodyClass = "user-dashboard-component-body" +
    (component.type === "calendar" ? " calendar-body" : "") +
    (component.type === "plannerSchedule" ? " planner-schedule-body" : "");
  const scrollAttr = component.type === "plannerConflicts"
    ? " data-dashboard-calendar-scroll-key='planner-conflicts:" + escapeAttr(component.id || "default") + "'"
    : "";
  return "class='" + escapeAttr(bodyClass) + "' data-dashboard-component-body data-dashboard-component-body-key='" + escapeAttr(bodyKey || "") + "'" + scrollAttr;
}

function userDashboardComponentHeaderActionsHtml(component) {
  const type = String(component.type || "");
  const actions = [];
  const store = userDashboardPlannerStore();
  if (type === "calendar") {
    actions.push(userDashboardConnectorReconnectChipHtml("google-calendar"));
    actions.push(userDashboardCalendarRefreshActionHtml());
  }
  if (type === "email" || (type.indexOf("planner") === 0 && type !== "plannerChat")) {
    if (type === "plannerSchedule") {
      actions.push(userDashboardConnectorReconnectChipHtml("google-calendar"));
    }
    actions.push(userDashboardPlannerRefreshActionHtml(store));
  }
  if (type === "plannerTasks") {
    actions.push("<button class='panel-icon user-dashboard-component-action' type='button' data-dashboard-planner-task-clear-done aria-label='Clear completed tasks' title='Clear completed tasks'><i class='fa-solid fa-broom' aria-hidden='true'></i></button>");
    actions.push("<button class='panel-icon user-dashboard-component-action' type='button' data-dashboard-planner-task-filter-menu aria-label='Task filters' title='Task filters'><i class='fa-solid fa-filter' aria-hidden='true'></i></button>");
  }
  if (type === "plannerSchedule") {
    actions.push("<button class='panel-icon user-dashboard-component-action' type='button' data-dashboard-planner-schedule-filter-menu aria-label='Schedule filters' title='Schedule filters'><i class='fa-solid fa-filter' aria-hidden='true'></i></button>");
  }
  if (type === "plannerChat") {
    actions.push("<button class='panel-icon user-dashboard-component-action' type='button' data-dashboard-planner-chat-reset aria-label='New Planner chat' title='New chat'><i class='fa-solid fa-arrow-rotate-left' aria-hidden='true'></i></button>");
    actions.push("<button class='panel-icon user-dashboard-component-action' type='button' data-dashboard-planner-chat-filter-menu aria-label='Chat filters' title='Chat filters'><i class='fa-solid fa-filter' aria-hidden='true'></i></button>");
  }
  return "<div class='user-dashboard-component-actions'>" + actions.join("") + "</div>";
}

function userDashboardPlannerRefreshActionHtml(store) {
  const timestamp = store.loadedAt ? compactDateTime(store.loadedAt) : "";
  const title = ["Refresh planner data", timestamp ? "Updated " + timestamp : ""].filter(Boolean).join("\\n");
  return "<span class='user-dashboard-component-refresh'>" +
    "<button class='panel-icon user-dashboard-component-action' type='button' data-dashboard-planner-refresh aria-label='Refresh planner data' title='" + escapeAttr(title) + "'" + (store.refreshing ? " disabled" : "") + "><i class='fa-solid fa-rotate' aria-hidden='true'></i></button>" +
  "</span>";
}

function userDashboardCalendarRefreshActionHtml() {
  return "<button class='panel-icon user-dashboard-component-action' type='button' data-dashboard-calendar-refresh aria-label='Refresh calendar events' title='Refresh calendar events'><i class='fa-solid fa-rotate' aria-hidden='true'></i></button>";
}

function userDashboardConnectorReconnectChipHtml(connectorId) {
  const expired = userDashboardExpiredConnectorAccounts(connectorId);
  if (!expired.length) {
    return "";
  }
  const label = expired.length > 1 ? "Reconnect " + expired.length : "Reconnect";
  const connectorName = connectorId === "google-calendar" ? "Google Calendar" : titleCase(connectorId || "connector");
  return "<button class='user-dashboard-reconnect-chip' type='button' data-dashboard-open-component-settings='reconnect' data-dashboard-reconnect-connector='" + escapeAttr(connectorId) + "' title='" + escapeAttr(String(expired.length) + " " + connectorName + " account" + (expired.length === 1 ? " needs" : "s need") + " reconnect") + "'><i class='fa-solid fa-triangle-exclamation' aria-hidden='true'></i><span>" + escapeHtml(label) + "</span></button>";
}

function userDashboardComponentSubhead(component, meta) {
  if (component.type === "calendar") {
    return [titleCase(component.viewMode || "week") + " view", userDashboardSelectedAccountsLabel(component, "google-calendar", "calendar")].filter(Boolean).join(" · ");
  }
  if (component.type === "email") {
    return userDashboardSelectedAccountsLabel(component, "gmail", "email") || meta.label;
  }
  if (component.type === "finance") {
    return userDashboardSelectedAccountsLabel(component, component.type === "email" ? "gmail" : "plaid", component.type) || meta.label;
  }
  if (component.type === "plannerTasks") {
    return userDashboardPlannerTasksSummary().join(" · ");
  }
  if (component.type === "plannerConflicts") {
    return userDashboardPlannerConflictsSummary().join(" · ");
  }
  if (component.type === "plannerChat") {
    return userDashboardPlannerChatSummary().join(" · ");
  }
  if (String(component.type || "").indexOf("planner") === 0) {
    return meta.label;
  }
  return meta.label;
}

function userDashboardComponentBodyHtml(component, meta) {
  if (component.type === "summary") {
    return userDashboardSummaryHtml();
  }
  if (component.type === "serviceHealth") {
    return userDashboardServiceHealthHtml();
  }
  if (component.type === "workflowRuns") {
    return userDashboardWorkflowRunsHtml();
  }
  if (component.type === "activeRuns") {
    return userDashboardActiveRunsHtml();
  }
  if (component.type === "outputsIssues") {
    return userDashboardOutputsIssuesHtml();
  }
  if (component.type === "automations") {
    return userDashboardAutomationsHtml();
  }
  if (component.type === "notifications") {
    return userDashboardNotificationsHtml();
  }
  if (component.type === "sessions") {
    return userDashboardSessionsHtml();
  }
  if (component.type === "calendar") {
    return userDashboardCalendarHtml(component);
  }
  if (component.type === "email") {
    return userDashboardEmailHtml(component, meta);
  }
  if (component.type === "plannerSources") {
    return userDashboardPlannerSourcesHtml();
  }
  if (component.type === "plannerTasks") {
    return userDashboardPlannerTasksHtml();
  }
  if (component.type === "plannerArtifacts") {
    return userDashboardPlannerArtifactsHtml();
  }
  if (component.type === "plannerSchedule") {
    return userDashboardPlannerScheduleHtml(component);
  }
  if (component.type === "plannerConflicts") {
    return userDashboardPlannerConflictsHtml();
  }
  if (component.type === "plannerChat") {
    return userDashboardPlannerChatHtml();
  }
  if (component.type === "note") {
    return "<textarea data-dashboard-component-note placeholder='Add task context...'>" + escapeHtml(component.note || "") + "</textarea>";
  }
  return userDashboardConnectorPlaceholderHtml(component, meta);
}

`;
