export const SHELL_USER_DASHBOARD_CONTEXT_MENU_JS = `
function userDashboardContextMenuHtml(state) {
  const menu = state.contextMenu;
  if (!menu) {
    return "";
  }
  const position = userDashboardMenuPosition(menu);
  const isPlannerFilterMenu = menu.kind === "planner-task-filters" || menu.kind === "planner-schedule-filters" || menu.kind === "planner-chat-filters";
  const label = menu.kind === "component-settings" ? "Component" : menu.kind === "planner-task-filters" ? "Tasks" : menu.kind === "planner-schedule-filters" ? "Schedule" : menu.kind === "planner-chat-filters" ? "Chat" : menu.kind === "new-dashboard" ? "New dashboard" : menu.kind === "dashboard" || menu.kind === "tabbar" ? "Dashboard" : "Worksurface";
  const hint = menu.kind === "component-settings" ? "Settings" : isPlannerFilterMenu ? "Filters" : menu.kind === "new-dashboard" ? "Choose a category" : menu.kind === "dashboard" || menu.kind === "tabbar" ? userDashboardSavedMenuLabel() : "Add a component here";
  return "<div class='user-dashboard-context-menu workflow-context-menu " + escapeAttr(menu.kind || "canvas") + "' data-dashboard-context-menu style='left:" + escapeAttr(String(Math.round(position.x))) + "px;top:" + escapeAttr(String(Math.round(position.y))) + "px;max-height:" + escapeAttr(String(Math.round(position.maxHeight))) + "px;' role='menu' aria-label='Dashboard menu'>" +
    "<header class='workflow-context-menu-head'><b>" + escapeHtml(label) + "</b><span>" + escapeHtml(hint) + "</span></header>" +
    userDashboardContextMenuContentHtml(menu) +
  "</div>";
}

function userDashboardMenuPosition(menu) {
  const root = document.querySelector(".user-dashboard-main") || document.getElementById("dashboard-screen");
  const rootHeight = root ? root.clientHeight : window.innerHeight;
  const width = menu.kind === "component-settings" || menu.kind === "planner-task-filters" || menu.kind === "planner-schedule-filters" || menu.kind === "planner-chat-filters" ? 360 : 286;
  const height = menu.kind === "component-settings" ? 520 : menu.kind === "planner-task-filters" ? 330 : menu.kind === "planner-schedule-filters" ? 230 : menu.kind === "planner-chat-filters" ? 360 : menu.kind === "dashboard" || menu.kind === "tabbar" ? 430 : 330;
  const maxX = Math.max(8, (root ? root.clientWidth : window.innerWidth) - width - 12);
  const maxY = Math.max(8, (root ? root.clientHeight : window.innerHeight) - height - 12);
  const y = clampUserDashboardNumber(menu.y, 8, maxY, 8);
  return {
    x: clampUserDashboardNumber(menu.x, 8, maxX, 8),
    y,
    maxHeight: Math.max(180, rootHeight - y - 12)
  };
}

function userDashboardContextMenuContentHtml(menu) {
  if (menu.kind === "dashboard" || menu.kind === "tabbar") {
    return userDashboardSettingsMenuHtml(menu);
  }
  if (menu.kind === "new-dashboard") {
    return userDashboardNewMenuHtml();
  }
  if (menu.kind === "component-settings") {
    return userDashboardComponentMenuHtml(menu);
  }
  if (menu.kind === "planner-task-filters") {
    return userDashboardPlannerTaskFilterMenuHtml();
  }
  if (menu.kind === "planner-schedule-filters") {
    return userDashboardPlannerScheduleFilterMenuHtml();
  }
  if (menu.kind === "planner-chat-filters") {
    return userDashboardPlannerChatFilterMenuHtml();
  }
  return "<div class='workflow-context-menu-section'>" + userDashboardComponentRegistry().map(function(item) {
    return "<button type='button' data-dashboard-add-component-type='" + escapeAttr(item.id) + "'><i class='" + escapeAttr(item.icon) + "' aria-hidden='true'></i><span>" + escapeHtml(item.label) + "</span></button>";
  }).join("") + "</div>";
}

function userDashboardSettingsMenuHtml(menu) {
  const state = ensureUserDashboardState();
  const dashboard = userDashboardById(menu.dashboardId || state.activeDashboardId) || activeUserDashboard();
  const sideLabel = state.tabSide === "left" ? "Move tabs right" : "Move tabs left";
  const lockLabel = dashboard.locked ? "Unlock dashboard" : "Lock dashboard";
  return "<div class='workflow-context-menu-section'>" +
    "<button type='button' data-dashboard-menu-action='toggle-lock' data-dashboard-menu-id='" + escapeAttr(dashboard.id) + "'><i class='fa-solid " + (dashboard.locked ? "fa-lock-open" : "fa-lock") + "' aria-hidden='true'></i><span>" + escapeHtml(lockLabel) + "</span></button>" +
    "<button type='button' data-dashboard-menu-action='move-tabs'><i class='fa-solid fa-table-columns' aria-hidden='true'></i><span>" + escapeHtml(sideLabel) + "</span></button>" +
  "</div>" +
  "<div class='workflow-context-menu-section'>" +
    userDashboardCategories().map(function(category) {
      return "<button type='button' data-dashboard-create-category='" + escapeAttr(category.id) + "'><i class='" + escapeAttr(category.icon) + "' aria-hidden='true'></i><span>New " + escapeHtml(category.label) + "</span></button>";
    }).join("") +
  "</div>" +
  "<div class='workflow-context-menu-section'>" +
    "<button type='button' data-dashboard-menu-action='delete' data-dashboard-menu-id='" + escapeAttr(dashboard.id) + "'" + (state.dashboards.length <= 1 ? " disabled" : "") + "><i class='fa-regular fa-trash-can' aria-hidden='true'></i><span>Delete dashboard</span></button>" +
  "</div>";
}

function userDashboardNewMenuHtml() {
  return "<div class='workflow-context-menu-section'>" + userDashboardCategories().map(function(category) {
    return "<button type='button' data-dashboard-create-category='" + escapeAttr(category.id) + "'><i class='" + escapeAttr(category.icon) + "' aria-hidden='true'></i><span>" + escapeHtml(category.label) + "</span></button>";
  }).join("") + "</div>";
}

function userDashboardComponentMenuHtml(menu) {
  const component = userDashboardComponentById(menu.componentId || "");
  if (!component) {
    return "";
  }
  const meta = userDashboardComponentMeta(component.type);
  const options = userDashboardComponentRegistry().map(function(item) {
    return "<option value='" + escapeAttr(item.id) + "'" + (item.id === component.type ? " selected" : "") + ">" + escapeHtml(item.label) + "</option>";
  }).join("");
  return "<div class='user-dashboard-menu-form'>" +
    "<label><span>Title</span><input data-dashboard-menu-component-field='title' value='" + escapeAttr(component.title || meta.label) + "'></label>" +
    "<label><span>Component</span><select data-dashboard-menu-component-field='type'>" + options + "</select></label>" +
    userDashboardConnectorSettingsFieldsHtml(component) +
    "<label><span>Data source</span><input data-dashboard-menu-component-field='source' value='" + escapeAttr(component.source || "") + "' placeholder='workflow, automation, or connector id'></label>" +
  "</div>" +
  "<div class='workflow-context-menu-section'>" +
    "<button type='button' data-dashboard-menu-component-action='remove'><i class='fa-regular fa-trash-can' aria-hidden='true'></i><span>Remove component</span></button>" +
  "</div>";
}

function userDashboardPlannerTaskFilterMenuHtml() {
  const store = userDashboardPlannerStore();
  const filters = store.taskFilters || {};
  return userDashboardPlannerTaskFiltersHtml(filters) +
  "<div class='workflow-context-menu-section'>" +
    "<button type='button' data-dashboard-planner-clear-task-filters><i class='fa-solid fa-filter-circle-xmark' aria-hidden='true'></i><span>Clear filters</span></button>" +
  "</div>";
}

function userDashboardPlannerScheduleFilterMenuHtml() {
  const state = ensureUserDashboardState();
  const component = userDashboardComponentById((state.contextMenu || {}).componentId || "");
  const typeFilter = component && component.type === "plannerSchedule" ? userDashboardPlannerScheduleTypeFilter(component) : "all";
  return "<div class='user-dashboard-menu-form planner-schedule-filters'>" +
    "<label><span>Event types</span><select data-dashboard-planner-schedule-menu-field='scheduleType'>" +
      userDashboardOptionHtml("all", "All types", typeFilter) +
      userDashboardOptionHtml("meeting", "Meetings", typeFilter) +
      userDashboardOptionHtml("appointment", "Appointments", typeFilter) +
      userDashboardOptionHtml("event", "Events", typeFilter) +
      userDashboardOptionHtml("task", "Tasks", typeFilter) +
      userDashboardOptionHtml("time-off", "Time off", typeFilter) +
      userDashboardOptionHtml("holiday", "Holidays", typeFilter) +
      userDashboardOptionHtml("birthday", "Birthdays", typeFilter) +
    "</select></label>" +
  "</div>" +
  "<div class='workflow-context-menu-section'>" +
    "<button type='button' data-dashboard-planner-clear-schedule-filters><i class='fa-solid fa-filter-circle-xmark' aria-hidden='true'></i><span>Clear filters</span></button>" +
  "</div>";
}

function userDashboardPlannerChatFilterMenuHtml() {
  const store = userDashboardPlannerStore();
  const filters = store.chatFilters || {};
  return userDashboardPlannerChatFiltersHtml(filters) +
  "<div class='workflow-context-menu-section'>" +
    "<button type='button' data-dashboard-planner-clear-chat-filters><i class='fa-solid fa-filter-circle-xmark' aria-hidden='true'></i><span>Clear filters</span></button>" +
  "</div>";
}

function userDashboardSavedMenuLabel() {
  const state = ensureUserDashboardState();
  const dashboard = activeUserDashboard();
  return userDashboardSavedLabel(state, dashboard);
}

function closeUserDashboardContextMenu(render) {
  const state = ensureUserDashboardState();
  const menu = document.querySelector("[data-dashboard-context-menu]");
  if (!state.contextMenu && !menu) {
    return false;
  }
  state.contextMenu = null;
  if (render !== false && shellState.view === "dashboard") {
    renderUserDashboard();
  } else {
    if (menu) {
      menu.remove();
    }
  }
  return true;
}

function handleUserDashboardContextMenu(event) {
  const root = document.getElementById("dashboard-screen");
  if (!root || !root.contains(event.target) || event.target.closest("[data-dashboard-context-menu]")) {
    return;
  }
  const state = ensureUserDashboardState();
  const dashboard = activeUserDashboard();
  const main = document.querySelector(".user-dashboard-main") || root;
  const mainRect = main.getBoundingClientRect();
  const tab = event.target.closest("[data-dashboard-tab-id]");
  const header = event.target.closest("[data-dashboard-header]");
  const tabBar = event.target.closest("[data-dashboard-tab-bar]");
  const componentElement = event.target.closest("[data-dashboard-component-id]");
  if (tab || header || tabBar) {
    event.preventDefault();
    const dashboardId = tab ? tab.dataset.dashboardTabId || state.activeDashboardId : dashboard.id;
    state.contextMenu = {
      kind: tabBar && !tab && !header ? "tabbar" : "dashboard",
      dashboardId,
      x: event.clientX - mainRect.left,
      y: event.clientY - mainRect.top
    };
    renderUserDashboard();
    return;
  }
  if (componentElement) {
    const component = userDashboardComponentById(componentElement.dataset.dashboardComponentId || "");
    if (component && !dashboard.locked) {
      event.preventDefault();
      openUserDashboardComponentMenu(event, component.id, componentElement);
    }
    return;
  }
  const canvas = event.target.closest("[data-dashboard-canvas]");
  if (event.target.closest("input, textarea, select")) {
    return;
  }
  if (!canvas || dashboard.locked) {
    return;
  }
  event.preventDefault();
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - mainRect.left;
  const y = event.clientY - mainRect.top;
  const canvasX = clampUserDashboardNumber(event.clientX - rect.left, 0, rect.width - 250, 24);
  const canvasY = clampUserDashboardNumber(event.clientY - rect.top, 0, rect.height - 280, 24);
  state.contextMenu = { kind: "canvas", x, y, canvasX, canvasY };
  renderUserDashboard();
}

function openUserDashboardComponentMenu(event, componentId, componentElement) {
  const main = document.querySelector(".user-dashboard-main") || document.getElementById("dashboard-screen");
  if (!main) {
    return;
  }
  const rect = componentElement.getBoundingClientRect();
  const mainRect = main.getBoundingClientRect();
  const trigger = event.target && event.target.closest ? event.target.closest("[data-dashboard-component-settings], [data-dashboard-open-component-settings]") : null;
  const anchor = trigger ? trigger.getBoundingClientRect() : rect;
  ensureUserDashboardState().contextMenu = {
    kind: "component-settings",
    componentId,
    x: anchor.left - mainRect.left,
    y: anchor.bottom - mainRect.top + 6
  };
  renderUserDashboard();
}

function openUserDashboardPlannerFilterMenu(event, kind, componentElement) {
  const main = document.querySelector(".user-dashboard-main") || document.getElementById("dashboard-screen");
  if (!main) {
    return;
  }
  const rect = componentElement.getBoundingClientRect();
  const mainRect = main.getBoundingClientRect();
  const button = event.target && event.target.closest ? event.target.closest("[data-dashboard-planner-task-filter-menu], [data-dashboard-planner-schedule-filter-menu], [data-dashboard-planner-chat-filter-menu]") : null;
  const anchor = button ? button.getBoundingClientRect() : rect;
  ensureUserDashboardState().contextMenu = {
    kind,
    componentId: componentElement.dataset.dashboardComponentId || "",
    x: anchor.left - mainRect.left,
    y: anchor.bottom - mainRect.top + 6
  };
  renderUserDashboard();
}

function executeUserDashboardMenuAction(action, dashboardId) {
  const state = ensureUserDashboardState();
  const dashboard = userDashboardById(dashboardId || state.activeDashboardId) || activeUserDashboard();
  if (action === "toggle-lock") {
    dashboard.locked = !dashboard.locked;
    state.contextMenu = null;
    markUserDashboardChanged(dashboard);
    renderUserDashboard();
    return;
  }
  if (action === "move-tabs") {
    state.tabSide = state.tabSide === "left" ? "right" : "left";
    state.contextMenu = null;
    saveUserDashboardState();
    renderUserDashboard();
    return;
  }
  if (action === "delete" && state.dashboards.length > 1) {
    state.dashboards = state.dashboards.filter(function(item) {
      return item.id !== dashboard.id;
    });
    if (state.activeDashboardId === dashboard.id) {
      state.activeDashboardId = state.dashboards[0].id;
    }
    state.contextMenu = null;
    saveUserDashboardState();
    renderUserDashboard();
  }
}

function executeUserDashboardComponentMenuAction(action) {
  const state = ensureUserDashboardState();
  const menu = state.contextMenu || {};
  const dashboard = activeUserDashboard();
  const component = userDashboardComponentById(menu.componentId || "");
  if (!component || dashboard.locked) {
    return;
  }
  if (action === "remove") {
    dashboard.components = dashboard.components.filter(function(item) {
      return item.id !== component.id;
    });
    state.contextMenu = null;
    markUserDashboardChanged(dashboard);
    renderUserDashboard();
  }
}

function clearUserDashboardPlannerTaskFilters() {
  const state = ensureUserDashboardState();
  const store = userDashboardPlannerStore();
  store.taskFilters = {
    source: "",
    priority: "",
    state: "",
    scheduled: ""
  };
  store.loadedAt = "";
  state.contextMenu = null;
  loadUserDashboardPlannerData(true);
  renderUserDashboard();
}

function clearUserDashboardPlannerChatFilters() {
  const state = ensureUserDashboardState();
  const store = userDashboardPlannerStore();
  store.chatFilters = {
    source: "",
    itemType: "",
    from: "",
    to: ""
  };
  state.contextMenu = null;
  renderUserDashboard();
}

function clearUserDashboardPlannerScheduleFilters() {
  const state = ensureUserDashboardState();
  const dashboard = activeUserDashboard();
  const component = userDashboardComponentById((state.contextMenu || {}).componentId || "");
  if (component && component.type === "plannerSchedule") {
    component.scheduleType = "all";
    markUserDashboardChanged(dashboard);
  }
  state.contextMenu = null;
  renderUserDashboard();
}

function updateUserDashboardComponentFromMenu(input) {
  const state = ensureUserDashboardState();
  const dashboard = activeUserDashboard();
  const menu = state.contextMenu || {};
  const component = userDashboardComponentById(menu.componentId || "");
  if (!component || dashboard.locked) {
    return;
  }
  const field = input.dataset.dashboardMenuComponentField || "";
  let shouldRender = true;
  if (field === "title") {
    component.title = String(input.value || "").trim() || userDashboardComponentMeta(component.type).label;
    shouldRender = false;
  } else if (field === "type") {
    const meta = userDashboardComponentMeta(input.value || "summary");
    component.type = meta.id;
    component.title = component.title || meta.label;
    component.width = Math.max(component.width, Math.min(900, meta.width || component.width));
    component.height = Math.max(component.height, Math.min(720, meta.height || component.height));
  } else if (field === "source") {
    component.source = String(input.value || "");
    shouldRender = false;
  } else if (field === "accountIds") {
    const selected = Array.from(input.selectedOptions || []).map(function(option) {
      return String(option.value || "");
    }).filter(Boolean);
    component.accountIds = selected;
    component.accountId = selected[0] || "";
    if (component.type === "plannerSchedule") {
      refreshUserDashboardPlannerCalendarSource(component);
    }
  } else if (field === "viewMode") {
    component.viewMode = component.type === "calendar" ? input.value === "month" ? "month" : "week" : String(input.value || "");
  } else if (field === "weekStart") {
    component.weekStart = input.value === "sunday" ? "sunday" : "monday";
  } else if (field === "visibleDays") {
    component.visibleDays = userDashboardVisibleDaysValue(input.value);
  } else if (field === "workStartTime") {
    const currentHours = userDashboardWorkingHours(component);
    state.workingHours = normalizeUserDashboardWorkingHours(Object.assign({}, currentHours, {
      workStartTime: userDashboardTimeValue(input.value, "09:00")
    }));
    component.workStartTime = state.workingHours.workStartTime;
    component.workEndTime = state.workingHours.workEndTime;
    shouldRender = false;
    state.deferredRender = true;
  } else if (field === "workEndTime") {
    const currentHours = userDashboardWorkingHours(component);
    state.workingHours = normalizeUserDashboardWorkingHours(Object.assign({}, currentHours, {
      workEndTime: userDashboardTimeValue(input.value, "17:00")
    }));
    component.workStartTime = state.workingHours.workStartTime;
    component.workEndTime = state.workingHours.workEndTime;
    shouldRender = false;
    state.deferredRender = true;
  } else if (field === "scopeMode") {
    component.scopeMode = String(input.value || "read");
  } else if (field === "scheduleRangeDays") {
    component.scheduleRangeDays = userDashboardPlannerScheduleRangeDays({ scheduleRangeDays: Number(input.value) });
  } else if (field === "scheduleType") {
    component.scheduleType = userDashboardPlannerScheduleTypeFilter({ scheduleType: input.value });
  }
  markUserDashboardChanged(dashboard);
  if (shouldRender) {
    renderUserDashboard();
  }
}

function openUserDashboardMenuAtEvent(event, target) {
  const main = document.querySelector(".user-dashboard-main") || document.getElementById("dashboard-screen");
  if (!main) {
    return;
  }
  const state = ensureUserDashboardState();
  const mainRect = main.getBoundingClientRect();
  const tab = target.closest("[data-dashboard-tab-id]");
  state.contextMenu = {
    kind: target.closest("[data-dashboard-tab-bar]") && !tab && !target.closest("[data-dashboard-header]") ? "tabbar" : "dashboard",
    dashboardId: tab ? tab.dataset.dashboardTabId || state.activeDashboardId : state.activeDashboardId,
    x: event.clientX - mainRect.left,
    y: event.clientY - mainRect.top
  };
  renderUserDashboard();
}

function openUserDashboardMenuFromInline(event) {
  const target = event && event.target ? event.target.closest("[data-dashboard-header]") || event.target : null;
  if (!event || !target) {
    return false;
  }
  event.preventDefault();
  openUserDashboardMenuAtEvent(event, target);
  return false;
}

`;
