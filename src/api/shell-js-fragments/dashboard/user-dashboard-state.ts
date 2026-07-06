export const SHELL_USER_DASHBOARD_STATE_JS = `
const USER_DASHBOARD_STORAGE_KEY = "agentHarnessUserDashboards";
const USER_DASHBOARD_AUTOSAVE_DELAY_MS = 650;
const USER_DASHBOARD_REMOTE_DATA_TTL_MS = 5 * 60 * 1000;
const USER_DASHBOARD_ACCOUNT_COLOR_PALETTE = [
  { value: "#3b82f6", label: "Blue" },
  { value: "#22c55e", label: "Green" },
  { value: "#f59e0b", label: "Amber" },
  { value: "#ec4899", label: "Pink" },
  { value: "#8b5cf6", label: "Violet" },
  { value: "#06b6d4", label: "Cyan" },
  { value: "#ef4444", label: "Red" },
  { value: "#84cc16", label: "Lime" },
  { value: "#f97316", label: "Orange" },
  { value: "#14b8a6", label: "Teal" }
];
const USER_DASHBOARD_PLANNER_CUSTOM_DURATION_MINUTES = 90;
const USER_DASHBOARD_PLANNER_DURATION_OPTIONS = [5, 10, 15, 20, 30, 45, 60, USER_DASHBOARD_PLANNER_CUSTOM_DURATION_MINUTES];
const USER_DASHBOARD_PLANNER_DURATION_CUSTOM_INDEX = USER_DASHBOARD_PLANNER_DURATION_OPTIONS.length - 1;
const USER_DASHBOARD_PLANNER_CUSTOM_DURATION_HOURS = [1, 2, 3, 4, 5, 6, 7, 8];
const USER_DASHBOARD_PLANNER_CUSTOM_DURATION_MINUTE_STEPS = [0, 15, 30, 45];
const USER_DASHBOARD_PLANNER_PRIORITIES = [
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" }
];
const USER_DASHBOARD_PLANNER_EVENT_CLASSIFICATIONS = [
  { value: "task", label: "Task" },
  { value: "meeting", label: "Meeting" },
  { value: "appointment", label: "Appointment" },
  { value: "event", label: "Event" },
  { value: "vacation", label: "Time off" },
  { value: "informational", label: "Info" },
  { value: "discard", label: "Exclude" }
];
const USER_DASHBOARD_PLANNER_TASK_SCHEDULE_OPTIONS = [
  { value: "smart", label: "Automatic", icon: "fa-solid fa-wand-magic-sparkles" },
  { value: "smart-before-next-meeting", label: "Before next meeting", icon: "fa-regular fa-calendar-minus" },
  { value: "today", label: "Today", icon: "fa-regular fa-sun" },
  { value: "tomorrow", label: "Tomorrow", icon: "fa-regular fa-moon" },
  { value: "next-week", label: "Next week", icon: "fa-regular fa-calendar-plus" }
];
const USER_DASHBOARD_RRULE_WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const USER_DASHBOARD_RRULE_WEEKDAY_LABELS = ["S", "M", "T", "W", "T", "F", "S"];

function defaultUserDashboardState() {
  return normalizeUserDashboardState({
    activeDashboardId: "ops",
    tabSide: "left",
    accountColors: {},
    workingHours: {
      workStartTime: "09:00",
      workEndTime: "17:00"
    },
    dashboards: [
      {
        id: "ops",
        name: "Operations",
        category: "operations",
        locked: false,
        components: [
          userDashboardComponent("activity-summary", "summary", "Activity summary", 24, 24, 520, 260),
          userDashboardComponent("service-health", "serviceHealth", "Service health", 568, 24, 520, 300),
          userDashboardComponent("workflow-runs", "workflowRuns", "Workflow runs", 24, 308, 520, 360),
          userDashboardComponent("active-runs", "activeRuns", "Active system work", 568, 348, 520, 320),
          userDashboardComponent("outputs-issues", "outputsIssues", "Outputs and issues", 24, 692, 520, 320),
          userDashboardComponent("notifications", "notifications", "Notifications", 568, 692, 520, 320),
          userDashboardComponent("sessions", "sessions", "Sessions", 24, 1036, 520, 320),
          userDashboardComponent("automations", "automations", "Automations", 568, 1036, 520, 300)
        ]
      },
      {
        id: "personal",
        name: "Personal",
        category: "personal",
        locked: false,
        components: [
          userDashboardComponent("calendar", "calendar", "Calendar", 24, 24, 420, 330),
          userDashboardComponent("email", "email", "Email", 468, 24, 420, 300),
          userDashboardComponent("finance", "finance", "Finance", 24, 384, 420, 300)
        ]
      },
      {
        id: "planner",
        name: "Planner",
        category: "planner",
        locked: false,
        components: [
          userDashboardComponent("planner-calendar", "calendar", "Planner calendar", 24, 24, 500, 360),
          userDashboardComponent("planner-tasks", "plannerTasks", "Planner tasks", 548, 24, 500, 360),
          userDashboardComponent("planner-sources", "plannerSources", "Planner sources", 24, 416, 500, 300),
          userDashboardComponent("planner-schedule", "plannerSchedule", "Meetings and time off", 548, 416, 500, 320),
          userDashboardComponent("planner-conflicts", "plannerConflicts", "Planner conflicts", 24, 740, 500, 320),
          userDashboardComponent("planner-artifacts", "plannerArtifacts", "Planner artifacts", 548, 760, 500, 360),
          userDashboardComponent("planner-chat", "plannerChat", "Planner chat", 24, 1084, 500, 400)
        ]
      }
    ]
  });
}

function userDashboardComponent(id, type, title, x, y, width, height) {
  return {
    id,
    type,
    title,
    x,
    y,
    width,
    height,
    collapsed: false,
    source: "",
    note: "",
    accountId: "",
    accountIds: [],
    viewMode: type === "calendar" ? "week" : "",
    weekStart: "monday",
    calendarStartDate: "",
    scopeMode: "read",
    workStartTime: "09:00",
    workEndTime: "17:00",
    visibleDays: "all",
    scheduleRangeDays: type === "plannerSchedule" ? 30 : 14,
    scheduleType: "all",
    scheduleStartDate: ""
  };
}

function userDashboardCategories() {
  return [
    { id: "operations", label: "Operations", icon: "fa-solid fa-gauge-high", description: "Workflow, automation, and system activity dashboards." },
    { id: "calendar", label: "Calendar", icon: "fa-regular fa-calendar", description: "Scheduling, meetings, and calendar management." },
    { id: "email", label: "Email", icon: "fa-regular fa-envelope", description: "Inbox triage, replies, and message queues." },
    { id: "planner", label: "Planner", icon: "fa-solid fa-list-check", description: "Personal planning, source triage, and source-backed tasks." },
    { id: "finance", label: "Finance", icon: "fa-solid fa-chart-simple", description: "Balances, transactions, and financial review." },
    { id: "personal", label: "Personal", icon: "fa-regular fa-user", description: "Personal command surfaces and mixed task boards." },
    { id: "custom", label: "Custom", icon: "fa-solid fa-shapes", description: "User-defined dashboards with manually selected components." }
  ];
}

function userDashboardCategoryMeta(categoryId) {
  return userDashboardCategories().find(function(item) {
    return item.id === categoryId;
  }) || userDashboardCategories()[0];
}

function loadStoredUserDashboardState() {
  try {
    const raw = localStorage.getItem(USER_DASHBOARD_STORAGE_KEY);
    return normalizeUserDashboardState(raw ? JSON.parse(raw) : null);
  } catch (_error) {
    return defaultUserDashboardState();
  }
}

function normalizeUserDashboardState(value) {
  const fallback = value ? null : {
    activeDashboardId: "ops",
    tabSide: "left",
    accountColors: {},
    dashboards: [
      {
        id: "ops",
        name: "Operations",
        category: "operations",
        locked: false,
        components: [
          userDashboardComponent("activity-summary", "summary", "Activity summary", 24, 24, 520, 260),
          userDashboardComponent("service-health", "serviceHealth", "Service health", 568, 24, 520, 300),
          userDashboardComponent("workflow-runs", "workflowRuns", "Workflow runs", 24, 308, 520, 360),
          userDashboardComponent("active-runs", "activeRuns", "Active system work", 568, 348, 520, 320),
          userDashboardComponent("outputs-issues", "outputsIssues", "Outputs and issues", 24, 692, 520, 320),
          userDashboardComponent("notifications", "notifications", "Notifications", 568, 692, 520, 320),
          userDashboardComponent("sessions", "sessions", "Sessions", 24, 1036, 520, 320),
          userDashboardComponent("automations", "automations", "Automations", 568, 1036, 520, 300)
        ]
      },
      {
        id: "planner",
        name: "Planner",
        category: "planner",
        locked: false,
        components: [
          userDashboardComponent("planner-calendar", "calendar", "Planner calendar", 24, 24, 500, 360),
          userDashboardComponent("planner-tasks", "plannerTasks", "Planner tasks", 548, 24, 500, 360),
          userDashboardComponent("planner-sources", "plannerSources", "Planner sources", 24, 416, 500, 300),
          userDashboardComponent("planner-schedule", "plannerSchedule", "Meetings and time off", 548, 416, 500, 320),
          userDashboardComponent("planner-conflicts", "plannerConflicts", "Planner conflicts", 24, 740, 500, 320),
          userDashboardComponent("planner-artifacts", "plannerArtifacts", "Planner artifacts", 548, 760, 500, 360),
          userDashboardComponent("planner-chat", "plannerChat", "Planner chat", 24, 1084, 500, 400)
        ]
      }
    ]
  };
  const state = value && typeof value === "object" ? value : fallback;
  const dashboards = Array.isArray(state.dashboards) && state.dashboards.length ? state.dashboards : fallback.dashboards;
  const normalizedDashboards = dashboards.map(function(dashboard, index) {
    const category = userDashboardCategories().some(function(item) { return item.id === dashboard.category; }) ? dashboard.category : dashboard.id === "personal" ? "personal" : "operations";
    const components = (Array.isArray(dashboard.components) ? dashboard.components : []).map(normalizeUserDashboardComponent);
    if (category === "planner" && !components.some(function(component) { return component.type === "calendar"; })) {
      components.unshift(userDashboardComponent("planner-calendar", "calendar", "Planner calendar", 24, 24, 500, 360));
    }
    return {
      id: String(dashboard.id || uniqueUserDashboardId("dashboard")),
      name: String(dashboard.name || userDashboardCategoryMeta(category).label || ("Dashboard " + String(index + 1))),
      category,
      locked: dashboard.locked === true,
      createdAt: String(dashboard.createdAt || new Date().toISOString()),
      updatedAt: String(dashboard.updatedAt || ""),
      components
    };
  });
  const activeDashboardId = normalizedDashboards.some(function(item) { return item.id === state.activeDashboardId; })
    ? state.activeDashboardId
    : normalizedDashboards[0].id;
  return {
    activeDashboardId,
    tabSide: state.tabSide === "right" ? "right" : "left",
    interaction: null,
    contextMenu: null,
    saveTimer: null,
    lastSavedAt: String(state.lastSavedAt || ""),
    accountColors: normalizeUserDashboardAccountColors(state.accountColors),
    workingHours: normalizeUserDashboardWorkingHours(state.workingHours || userDashboardWorkingHoursFromDashboards(dashboards)),
    dashboards: normalizedDashboards
  };
}

function normalizeUserDashboardAccountColors(value) {
  const colors = {};
  const input = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  Object.keys(input).forEach(function(accountId) {
    const color = userDashboardValidAccountColor(input[accountId]);
    if (accountId && color) {
      colors[String(accountId)] = color;
    }
  });
  return colors;
}

function normalizeUserDashboardComponent(component) {
  const registry = userDashboardComponentRegistry();
  const type = registry.some(function(item) { return item.id === component.type; }) ? component.type : "summary";
  const meta = userDashboardComponentMeta(type);
  return {
    id: String(component.id || uniqueUserDashboardId("component")),
    type,
    title: String(component.title || meta.label || "Component"),
    x: clampUserDashboardNumber(component.x, 0, 2400, 24),
    y: clampUserDashboardNumber(component.y, 0, 2400, 24),
    width: clampUserDashboardNumber(component.width, 240, 900, meta.width || 360),
    height: clampUserDashboardNumber(component.height, 140, 720, meta.height || 260),
    collapsed: false,
    source: String(component.source || ""),
    note: String(component.note || ""),
    accountId: String(component.accountId || ""),
    accountIds: Array.isArray(component.accountIds) ? component.accountIds.map(function(value) { return String(value || ""); }).filter(Boolean) : component.accountId ? [String(component.accountId)] : [],
    viewMode: String(component.viewMode || (type === "calendar" ? "week" : "")),
    weekStart: component.weekStart === "sunday" ? "sunday" : "monday",
    calendarStartDate: /^\\d{4}-\\d{2}-\\d{2}$/.test(String(component.calendarStartDate || "")) ? String(component.calendarStartDate) : "",
    scopeMode: String(component.scopeMode || "read"),
    workStartTime: userDashboardTimeValue(component.workStartTime, "09:00"),
    workEndTime: userDashboardTimeValue(component.workEndTime, "17:00"),
    visibleDays: userDashboardVisibleDaysValue(component.visibleDays),
    scheduleRangeDays: userDashboardPlannerScheduleRangeDays(component),
    scheduleType: userDashboardPlannerScheduleTypeFilter(component),
    scheduleStartDate: /^\\d{4}-\\d{2}-\\d{2}$/.test(String(component.scheduleStartDate || "")) ? String(component.scheduleStartDate) : ""
  };
}

function userDashboardTimeValue(value, fallback) {
  const text = String(value || "");
  return /^([01]\\d|2[0-3]):[0-5]\\d$/.test(text) ? text : fallback;
}

function userDashboardMinutesFromTime(value, fallback) {
  const text = userDashboardTimeValue(value, fallback);
  const parts = text.split(":");
  return Number(parts[0]) * 60 + Number(parts[1]);
}

function normalizeUserDashboardWorkingHours(value) {
  const input = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const workStartTime = userDashboardTimeValue(input.workStartTime, "09:00");
  const rawWorkEndTime = userDashboardTimeValue(input.workEndTime, "17:00");
  const workStart = userDashboardMinutesFromTime(workStartTime, "09:00");
  const rawWorkEnd = userDashboardMinutesFromTime(rawWorkEndTime, "17:00");
  return {
    workStartTime,
    workEndTime: rawWorkEnd > workStart ? rawWorkEndTime : "17:00"
  };
}

function userDashboardWorkingHoursFromDashboards(dashboards) {
  const components = [];
  (Array.isArray(dashboards) ? dashboards : []).forEach(function(dashboard) {
    (Array.isArray(dashboard.components) ? dashboard.components : []).forEach(function(component) {
      if (component && (component.type === "plannerSchedule" || component.type === "calendar")) {
        components.push(component);
      }
    });
  });
  const preferred = components.find(function(component) { return component.type === "plannerSchedule"; }) || components[0] || {};
  return {
    workStartTime: preferred.workStartTime,
    workEndTime: preferred.workEndTime
  };
}

function userDashboardWorkingHours(component) {
  const state = ensureUserDashboardState();
  return normalizeUserDashboardWorkingHours(state.workingHours || component || {});
}

function userDashboardVisibleDaysValue(value) {
  const text = String(value || "all");
  return ["all", "weekdays", "mon-thu"].indexOf(text) >= 0 ? text : "all";
}

function userDashboardCalendarDayIsVisible(day, component) {
  const mode = userDashboardVisibleDaysValue(component && component.visibleDays);
  const weekday = day.getDay();
  if (mode === "weekdays") {
    return weekday >= 1 && weekday <= 5;
  }
  if (mode === "mon-thu") {
    return weekday >= 1 && weekday <= 4;
  }
  return true;
}

function clampUserDashboardNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, Math.round(number)));
}

function ensureUserDashboardState() {
  if (!shellState.userDashboard) {
    shellState.userDashboard = loadStoredUserDashboardState();
  }
  return shellState.userDashboard;
}

function queueUserDashboardSave() {
  const state = ensureUserDashboardState();
  if (state.saveTimer) {
    window.clearTimeout(state.saveTimer);
  }
  state.saveTimer = window.setTimeout(function() {
    state.saveTimer = null;
    saveUserDashboardState();
  }, USER_DASHBOARD_AUTOSAVE_DELAY_MS);
}

function renderUserDashboardOrDefer() {
  const state = ensureUserDashboardState();
  if (userDashboardHasActiveTextEntry()) {
    state.deferredRender = true;
    return false;
  }
  state.deferredRender = false;
  renderUserDashboard();
  return true;
}

function userDashboardHasActiveTextEntry() {
  const active = document.activeElement;
  if (!active || !active.matches || !active.closest || !active.closest("#dashboard-screen")) {
    return false;
  }
  return active.matches("select, textarea, input:not([type='button']):not([type='submit']):not([type='reset']):not([type='checkbox']):not([type='radio']):not([type='range']):not([type='file']), [contenteditable='true']");
}

function handleUserDashboardFocusOut() {
  hideUserDashboardCalendarTooltip();
  const state = ensureUserDashboardState();
  if (!state.deferredRender) {
    return;
  }
  window.setTimeout(function() {
    if (!state.deferredRender || shellState.view !== "dashboard" || userDashboardHasActiveTextEntry()) {
      return;
    }
    state.deferredRender = false;
    renderUserDashboard();
  }, 0);
}

let userDashboardCalendarTooltipElement = null;
let userDashboardCalendarTooltipTarget = null;

function userDashboardCalendarTooltipFromTarget(target) {
  return target && target.closest ? target.closest("[data-dashboard-calendar-tooltip]") : null;
}

function showUserDashboardCalendarTooltip(target, event) {
  const tooltipText = target && target.dataset ? target.dataset.dashboardCalendarTooltip || "" : "";
  if (!tooltipText) {
    hideUserDashboardCalendarTooltip();
    return;
  }
  if (!userDashboardCalendarTooltipElement) {
    userDashboardCalendarTooltipElement = document.createElement("div");
    userDashboardCalendarTooltipElement.className = "user-dashboard-calendar-tooltip";
    userDashboardCalendarTooltipElement.setAttribute("role", "tooltip");
    document.body.appendChild(userDashboardCalendarTooltipElement);
  }
  userDashboardCalendarTooltipTarget = target;
  userDashboardCalendarTooltipElement.textContent = tooltipText;
  userDashboardCalendarTooltipElement.classList.add("visible");
  positionUserDashboardCalendarTooltip(event, target);
}

function positionUserDashboardCalendarTooltip(event, target) {
  if (!userDashboardCalendarTooltipElement) {
    return;
  }
  const rect = target && target.getBoundingClientRect ? target.getBoundingClientRect() : null;
  const placement = target && target.dataset ? target.dataset.dashboardCalendarTooltipPlacement || "" : "";
  const sourceX = event && typeof event.clientX === "number" ? event.clientX : rect ? rect.left + rect.width / 2 : 0;
  const sourceY = event && typeof event.clientY === "number" ? event.clientY : rect ? rect.bottom : 0;
  const tooltipRect = userDashboardCalendarTooltipElement.getBoundingClientRect();
  const margin = 10;
  let left = sourceX + 12;
  let top = sourceY + 12;
  if (placement === "planner-task" && rect) {
    left = rect.left + 6;
    top = rect.bottom + 8;
  }
  if (placement === "planner-task-action" && rect) {
    left = rect.left + (rect.width / 2) - (tooltipRect.width / 2);
    top = rect.top - tooltipRect.height - 8;
  }
  if (left + tooltipRect.width + margin > window.innerWidth) {
    left = Math.max(margin, placement === "planner-task" && rect ? rect.right - tooltipRect.width - 6 : sourceX - tooltipRect.width - 12);
  }
  if (top + tooltipRect.height + margin > window.innerHeight) {
    top = Math.max(margin, placement === "planner-task" && rect ? rect.top - tooltipRect.height - 8 : placement === "planner-task-action" && rect ? rect.bottom + 8 : sourceY - tooltipRect.height - 12);
  }
  userDashboardCalendarTooltipElement.style.left = String(Math.round(left)) + "px";
  userDashboardCalendarTooltipElement.style.top = String(Math.round(top)) + "px";
}

function hideUserDashboardCalendarTooltip() {
  if (userDashboardCalendarTooltipElement) {
    userDashboardCalendarTooltipElement.classList.remove("visible");
  }
  userDashboardCalendarTooltipTarget = null;
}

function saveUserDashboardCalendarScrollPositions() {
  const state = ensureUserDashboardState();
  state.calendarScroll = state.calendarScroll || {};
  document.querySelectorAll("[data-dashboard-calendar-scroll-key]").forEach(function(element) {
    const key = element.dataset.dashboardCalendarScrollKey || "";
    if (key) {
      state.calendarScroll[key] = element.scrollTop || 0;
    }
  });
}

function restoreUserDashboardCalendarScrollPositions() {
  const state = ensureUserDashboardState();
  const saved = state.calendarScroll || {};
  document.querySelectorAll("[data-dashboard-calendar-scroll-key]").forEach(function(element) {
    const key = element.dataset.dashboardCalendarScrollKey || "";
    const hasSaved = Object.prototype.hasOwnProperty.call(saved, key);
    if (hasSaved) {
      element.scrollTop = Number(saved[key]) || 0;
      return;
    }
    if (element.dataset.dashboardCalendarFocusNow === "true" && focusUserDashboardCalendarScrollElement(element)) {
      return;
    }
  });
}

function focusUserDashboardCalendarScrollElement(element) {
  const focusSelector = element.dataset.dashboardCalendarFocusSelector || "";
  if (focusSelector) {
    const focusTarget = element.querySelector(focusSelector) || element.querySelector(element.dataset.dashboardCalendarFocusFallbackSelector || "");
    if (focusTarget) {
      const elementRect = element.getBoundingClientRect();
      const targetRect = focusTarget.getBoundingClientRect();
      const target = Math.max(0, targetRect.top - elementRect.top + element.scrollTop - element.clientHeight * 0.35);
      element.scrollTop = target;
      return true;
    }
  }
  const hour = Number(element.dataset.dashboardCalendarFocusHour || "8");
  const scaleStart = Number(element.dataset.dashboardCalendarScaleStart || "0");
  const scaleEnd = Number(element.dataset.dashboardCalendarScaleEnd || "1440");
  const focusMinutes = hour * 60;
  const percent = Number.isFinite(scaleStart) && Number.isFinite(scaleEnd) && scaleEnd > scaleStart
    ? Math.max(0, Math.min(1, (focusMinutes - scaleStart) / (scaleEnd - scaleStart)))
    : hour / 24;
  const target = Math.max(0, element.scrollHeight * percent - element.clientHeight * 0.35);
  element.scrollTop = target;
  return true;
}

function handleUserDashboardTooltipPointerOver(event) {
  const target = userDashboardCalendarTooltipFromTarget(event.target);
  if (!target || target === userDashboardCalendarTooltipTarget) {
    return;
  }
  showUserDashboardCalendarTooltip(target, event);
}

function handleUserDashboardTooltipPointerOut(event) {
  const target = userDashboardCalendarTooltipFromTarget(event.target);
  if (!target || target !== userDashboardCalendarTooltipTarget) {
    return;
  }
  if (event.relatedTarget && target.contains(event.relatedTarget)) {
    return;
  }
  hideUserDashboardCalendarTooltip();
}

function handleUserDashboardTooltipPointerMove(event) {
  if (!userDashboardCalendarTooltipTarget) {
    return;
  }
  const target = userDashboardCalendarTooltipFromTarget(event.target);
  if (!target || target !== userDashboardCalendarTooltipTarget || !document.body.contains(userDashboardCalendarTooltipTarget)) {
    hideUserDashboardCalendarTooltip();
    return;
  }
  positionUserDashboardCalendarTooltip(event, userDashboardCalendarTooltipTarget);
}

function handleUserDashboardTooltipFocusIn(event) {
  const target = userDashboardCalendarTooltipFromTarget(event.target);
  if (target) {
    showUserDashboardCalendarTooltip(target, null);
  }
}

function saveUserDashboardState() {
  const state = ensureUserDashboardState();
  const now = new Date().toISOString();
  state.lastSavedAt = now;
  const snapshot = {
    activeDashboardId: state.activeDashboardId,
    tabSide: state.tabSide,
    lastSavedAt: state.lastSavedAt,
    accountColors: normalizeUserDashboardAccountColors(state.accountColors),
    workingHours: normalizeUserDashboardWorkingHours(state.workingHours),
    dashboards: state.dashboards.map(function(dashboard) {
      return {
        id: dashboard.id,
        name: dashboard.name,
        category: dashboard.category || "operations",
        locked: dashboard.locked === true,
        createdAt: dashboard.createdAt || now,
        updatedAt: dashboard.updatedAt || now,
        components: dashboard.components.map(function(component) {
          return {
            id: component.id,
            type: component.type,
            title: component.title,
            x: component.x,
            y: component.y,
            width: component.width,
            height: component.height,
            collapsed: false,
            source: component.source || "",
            note: component.note || "",
            accountId: component.accountId || "",
            accountIds: userDashboardSelectedAccountIds(component),
            viewMode: component.viewMode || "",
            weekStart: component.weekStart === "sunday" ? "sunday" : "monday",
            calendarStartDate: /^\\d{4}-\\d{2}-\\d{2}$/.test(String(component.calendarStartDate || "")) ? String(component.calendarStartDate) : "",
            scopeMode: component.scopeMode || "read",
            workStartTime: userDashboardWorkingHours(component).workStartTime,
            workEndTime: userDashboardWorkingHours(component).workEndTime,
            visibleDays: userDashboardVisibleDaysValue(component.visibleDays),
            scheduleRangeDays: userDashboardPlannerScheduleRangeDays(component),
            scheduleType: userDashboardPlannerScheduleTypeFilter(component),
            scheduleStartDate: /^\\d{4}-\\d{2}-\\d{2}$/.test(String(component.scheduleStartDate || "")) ? String(component.scheduleStartDate) : ""
          };
        })
      };
    })
  };
  localStorage.setItem(USER_DASHBOARD_STORAGE_KEY, JSON.stringify(snapshot));
}

function markUserDashboardChanged(dashboard) {
  const target = dashboard || activeUserDashboard();
  if (target) {
    target.updatedAt = new Date().toISOString();
  }
  queueUserDashboardSave();
}

`;
