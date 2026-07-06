export const SHELL_USER_DASHBOARD_COMPONENT_LAYOUT_JS = `
function updateUserDashboardComponentElement(component) {
  const element = document.querySelector("[data-dashboard-component-id='" + cssEscapeValue(component.id) + "']");
  if (!element) {
    return;
  }
  element.style.left = String(component.x) + "px";
  element.style.top = String(component.y) + "px";
  element.style.width = String(component.width) + "px";
  element.style.height = String(component.height) + "px";
}

function cssEscapeValue(value) {
  if (window.CSS && CSS.escape) {
    return CSS.escape(String(value));
  }
  return String(value).replace(/'/g, "\\\\'");
}

function snapUserDashboardValue(value, step, min, max) {
  const snapped = Math.round(Number(value || 0) / step) * step;
  return Math.max(min, Math.min(max, snapped));
}

function addUserDashboardComponent(type, point) {
  const dashboard = activeUserDashboard();
  const meta = userDashboardComponentMeta(type);
  const hasPoint = point && Number.isFinite(Number(point.canvasX)) && Number.isFinite(Number(point.canvasY));
  const placement = hasPoint
    ? {
        x: snapUserDashboardValue(point.canvasX, 12, 0, 2400),
        y: snapUserDashboardValue(point.canvasY, 12, 0, 2400)
      }
    : nextUserDashboardComponentPoint(dashboard, meta);
  dashboard.components.push(userDashboardComponent(uniqueUserDashboardId("component"), meta.id, meta.label, placement.x, placement.y, meta.width || 360, meta.height || 260));
}

function createUserDashboardFromCategory(categoryId) {
  const state = ensureUserDashboardState();
  const category = userDashboardCategoryMeta(categoryId);
  const dashboard = {
    id: uniqueUserDashboardId("dashboard"),
    name: nextUserDashboardName(category.label),
    category: category.id,
    locked: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    components: defaultComponentsForDashboardCategory(category.id)
  };
  state.dashboards.push(dashboard);
  state.activeDashboardId = dashboard.id;
}

function nextUserDashboardName(base) {
  const state = ensureUserDashboardState();
  const existing = state.dashboards.map(function(item) { return item.name; });
  if (existing.indexOf(base) < 0) {
    return base;
  }
  let index = 2;
  while (existing.indexOf(base + " " + String(index)) >= 0) {
    index += 1;
  }
  return base + " " + String(index);
}

function defaultComponentsForDashboardCategory(categoryId) {
  if (categoryId === "calendar") {
    return [userDashboardComponent(uniqueUserDashboardId("component"), "calendar", "Calendar", 24, 24, 500, 360)];
  }
  if (categoryId === "email") {
    return [userDashboardComponent(uniqueUserDashboardId("component"), "email", "Email", 24, 24, 460, 320)];
  }
  if (categoryId === "planner") {
    return [
      userDashboardComponent(uniqueUserDashboardId("component"), "calendar", "Planner calendar", 24, 24, 500, 360),
      userDashboardComponent(uniqueUserDashboardId("component"), "plannerTasks", "Planner tasks", 548, 24, 500, 360),
      userDashboardComponent(uniqueUserDashboardId("component"), "plannerSources", "Planner sources", 24, 416, 500, 300),
      userDashboardComponent(uniqueUserDashboardId("component"), "plannerSchedule", "Meetings and time off", 548, 416, 500, 320),
      userDashboardComponent(uniqueUserDashboardId("component"), "plannerConflicts", "Planner conflicts", 24, 740, 500, 320),
      userDashboardComponent(uniqueUserDashboardId("component"), "plannerArtifacts", "Planner artifacts", 548, 760, 500, 360),
      userDashboardComponent(uniqueUserDashboardId("component"), "plannerChat", "Planner chat", 24, 1084, 500, 400)
    ];
  }
  if (categoryId === "finance") {
    return [userDashboardComponent(uniqueUserDashboardId("component"), "finance", "Finance", 24, 24, 460, 320)];
  }
  if (categoryId === "personal") {
    return [
      userDashboardComponent(uniqueUserDashboardId("component"), "calendar", "Calendar", 24, 24, 440, 320),
      userDashboardComponent(uniqueUserDashboardId("component"), "email", "Email", 488, 24, 420, 300),
      userDashboardComponent(uniqueUserDashboardId("component"), "note", "Notes", 24, 368, 420, 240)
    ];
  }
  if (categoryId === "custom") {
    return [userDashboardComponent(uniqueUserDashboardId("component"), "note", "Notes", 24, 24, 360, 240)];
  }
  return [
    userDashboardComponent(uniqueUserDashboardId("component"), "summary", "Activity summary", 24, 24, 520, 260),
    userDashboardComponent(uniqueUserDashboardId("component"), "serviceHealth", "Service health", 568, 24, 520, 300),
    userDashboardComponent(uniqueUserDashboardId("component"), "workflowRuns", "Workflow runs", 24, 308, 520, 360),
    userDashboardComponent(uniqueUserDashboardId("component"), "activeRuns", "Active system work", 568, 348, 520, 320),
    userDashboardComponent(uniqueUserDashboardId("component"), "outputsIssues", "Outputs and issues", 24, 692, 520, 320),
    userDashboardComponent(uniqueUserDashboardId("component"), "notifications", "Notifications", 568, 692, 520, 320),
    userDashboardComponent(uniqueUserDashboardId("component"), "sessions", "Sessions", 24, 1036, 520, 320),
    userDashboardComponent(uniqueUserDashboardId("component"), "automations", "Automations", 568, 1036, 520, 300)
  ];
}

function nextUserDashboardComponentPoint(dashboard, meta) {
  const width = Number(meta.width || 360);
  const height = Number(meta.height || 260);
  const components = Array.isArray(dashboard.components) ? dashboard.components : [];
  for (let y = 24; y <= 1320; y += 48) {
    for (let x = 24; x <= 1104; x += 48) {
      const candidate = { x, y, width, height };
      const collision = components.some(function(component) {
        return userDashboardRectsOverlap(candidate, component);
      });
      if (!collision) {
        return { x, y };
      }
    }
  }
  const bottom = components.reduce(function(max, component) {
    return Math.max(max, Number(component.y || 0) + Number(component.height || 0));
  }, 0);
  return { x: 24, y: snapUserDashboardValue(bottom + 48, 12, 24, 2400) };
}

function userDashboardRectsOverlap(left, right) {
  const gutter = 16;
  const leftRight = Number(left.x || 0) + Number(left.width || 0) + gutter;
  const rightRight = Number(right.x || 0) + Number(right.width || 0) + gutter;
  const leftBottom = Number(left.y || 0) + Number(left.height || 0) + gutter;
  const rightBottom = Number(right.y || 0) + Number(right.height || 0) + gutter;
  return Number(left.x || 0) < rightRight &&
    leftRight > Number(right.x || 0) &&
    Number(left.y || 0) < rightBottom &&
    leftBottom > Number(right.y || 0);
}

function userDashboardComponentById(id) {
  const dashboard = activeUserDashboard();
  return (dashboard.components || []).find(function(component) {
    return component.id === id;
  }) || null;
}

function uniqueUserDashboardId(prefix) {
  return prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
}`;
