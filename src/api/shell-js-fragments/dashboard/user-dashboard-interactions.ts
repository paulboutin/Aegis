export const SHELL_USER_DASHBOARD_INTERACTIONS_JS = `
function handleUserDashboardPointerDown(event) {
  const root = document.getElementById("dashboard-screen");
  if (!root || !root.contains(event.target)) {
    return;
  }
  if (event.button === 2) {
    const dashboardTarget = event.target.closest("[data-dashboard-header], [data-dashboard-tab-id], [data-dashboard-tab-bar]");
    if (dashboardTarget && !event.target.closest("[data-dashboard-context-menu]")) {
      event.preventDefault();
      openUserDashboardMenuAtEvent(event, dashboardTarget);
      return;
    }
  }
  const overlayHandle = event.target.closest("[data-dashboard-overlay-drag-handle]");
  const overlayCard = overlayHandle ? overlayHandle.closest("[data-dashboard-overlay-card]") : null;
  if (overlayCard && event.button === 0 && !event.target.closest("button, a, input, select, textarea, [role='menu']")) {
    event.preventDefault();
    const rect = overlayCard.getBoundingClientRect();
    overlayCard.classList.add("dragging");
    overlayCard.style.position = "fixed";
    overlayCard.style.left = String(rect.left) + "px";
    overlayCard.style.top = String(rect.top) + "px";
    overlayCard.style.margin = "0";
    overlayCard.style.transform = "none";
    ensureUserDashboardState().interaction = {
      mode: "overlay-drag",
      overlayKind: overlayCard.dataset.dashboardOverlayCard || "",
      startClientX: event.clientX,
      startClientY: event.clientY,
      startLeft: rect.left,
      startTop: rect.top,
      width: rect.width,
      height: rect.height
    };
    return;
  }
  const calendarCreateDraft = event.target.closest("[data-dashboard-calendar-create-draft]");
  if (calendarCreateDraft && event.button === 0) {
    if (beginPlannerDashboardCalendarCreateDraftMove(calendarCreateDraft, event)) {
      event.preventDefault();
      event.stopPropagation();
      calendarCreateDraft.classList.add("dragging");
      return;
    }
  }
  const plannerTaskDrag = event.target.closest("[data-dashboard-planner-task-drag]");
  if (plannerTaskDrag && event.button === 0) {
    const card = plannerTaskDrag.closest("[data-dashboard-planner-task-card]");
    const list = plannerTaskDrag.closest(".planner-task-list");
    const taskId = plannerTaskDrag.dataset.dashboardPlannerTaskDrag || card && card.dataset.dashboardPlannerTaskId || "";
    if (card && list && taskId) {
      event.preventDefault();
      card.classList.add("dragging");
      ensureUserDashboardState().interaction = {
        mode: "planner-task-drag",
        taskId: taskId,
        startClientY: event.clientY,
        currentClientY: event.clientY,
        targetIndex: Array.from(list.querySelectorAll("[data-dashboard-planner-task-card]")).indexOf(card)
      };
      return;
    }
  }
  const calendarCreateLane = event.target.closest("[data-dashboard-calendar-create-lane]");
  if (calendarCreateLane && event.button === 0 && !event.target.closest(".user-dashboard-calendar-timed-event, button, input, select, textarea, a")) {
    event.preventDefault();
    event.stopPropagation();
    beginPlannerDashboardCalendarCreateSelection(calendarCreateLane, event);
    return;
  }
  const dashboard = activeUserDashboard();
  if (dashboard.locked || event.button !== 0) {
    return;
  }
  const componentElement = event.target.closest("[data-dashboard-component-id]");
  const component = componentElement ? userDashboardComponentById(componentElement.dataset.dashboardComponentId || "") : null;
  if (!component) {
    return;
  }
  const resizeHandle = event.target.closest("[data-dashboard-resize-handle]");
  const dragHandle = event.target.closest("[data-dashboard-drag-handle]");
  if (!resizeHandle && !dragHandle) {
    return;
  }
  event.preventDefault();
  if (dragHandle) {
    bringUserDashboardComponentToFront(dashboard, component.id);
  }
  ensureUserDashboardState().interaction = {
    mode: resizeHandle ? "resize" : "drag",
    componentId: component.id,
    startClientX: event.clientX,
    startClientY: event.clientY,
    startX: Number(component.x || 0),
    startY: Number(component.y || 0),
    startWidth: Number(component.width || 320),
    startHeight: Number(component.height || 240)
  };
  componentElement.classList.add("interacting");
}

function bringUserDashboardComponentToFront(dashboard, componentId) {
  if (!dashboard || !Array.isArray(dashboard.components) || !componentId) {
    return;
  }
  const index = dashboard.components.findIndex(function(item) {
    return item.id === componentId;
  });
  if (index < 0 || index === dashboard.components.length - 1) {
    return;
  }
  const component = dashboard.components.splice(index, 1)[0];
  dashboard.components.push(component);
}

function handleUserDashboardPointerMove(event) {
  handleUserDashboardTooltipPointerMove(event);
  updateUserDashboardPlannerConflictHover(event);
  const state = ensureUserDashboardState();
  const interaction = state.interaction;
  if (!interaction) {
    return;
  }
  if (interaction.mode === "calendar-create-select") {
    event.preventDefault();
    updatePlannerDashboardCalendarCreateSelection(event);
    return;
  }
  if (interaction.mode === "calendar-create-draft-move") {
    event.preventDefault();
    updatePlannerDashboardCalendarCreateDraftMove(event);
    return;
  }
  if (interaction.mode === "overlay-drag") {
    const overlayCard = document.querySelector("[data-dashboard-overlay-card='" + cssEscapeValue(interaction.overlayKind || "") + "']");
    if (!overlayCard) {
      state.interaction = null;
      return;
    }
    event.preventDefault();
    const dx = event.clientX - interaction.startClientX;
    const dy = event.clientY - interaction.startClientY;
    const maxLeft = Math.max(8, window.innerWidth - Number(interaction.width || 0) - 8);
    const maxTop = Math.max(8, window.innerHeight - Number(interaction.height || 0) - 8);
    overlayCard.style.left = String(Math.max(8, Math.min(maxLeft, Number(interaction.startLeft || 0) + dx))) + "px";
    overlayCard.style.top = String(Math.max(8, Math.min(maxTop, Number(interaction.startTop || 0) + dy))) + "px";
    return;
  }
  if (interaction.mode === "planner-task-drag") {
    event.preventDefault();
    updatePlannerDashboardTaskDrag(event);
    return;
  }
  const component = userDashboardComponentById(interaction.componentId);
  if (!component) {
    state.interaction = null;
    return;
  }
  event.preventDefault();
  const dx = event.clientX - interaction.startClientX;
  const dy = event.clientY - interaction.startClientY;
  if (interaction.mode === "resize") {
    component.width = snapUserDashboardValue(interaction.startWidth + dx, 12, 240, 900);
    component.height = snapUserDashboardValue(interaction.startHeight + dy, 12, 140, 720);
  } else {
    component.x = snapUserDashboardValue(interaction.startX + dx, 12, 0, 2400);
    component.y = snapUserDashboardValue(interaction.startY + dy, 12, 0, 2400);
  }
  updateUserDashboardComponentElement(component);
}

function updateUserDashboardPlannerConflictHover(event) {
  const root = document.getElementById("dashboard-screen");
  const target = event && event.target && event.target.closest ? event.target : null;
  const timeline = target ? target.closest(".planner-conflict-timeline") : null;
  const active = [];
  if (root && timeline && root.contains(timeline)) {
    const rect = timeline.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const conflictAreaBottom = Math.max(0, rect.height - 32);
    if (x >= 0 && x <= rect.width && y >= 0 && y <= conflictAreaBottom) {
      timeline.querySelectorAll(".planner-conflict-overlap").forEach(function(overlap) {
        const styles = overlap.style;
        const leftPercent = Number.parseFloat(styles.getPropertyValue("--conflict-left") || "0");
        const widthPercent = Number.parseFloat(styles.getPropertyValue("--conflict-width") || "0");
        const left = rect.width * (leftPercent / 100) + 1;
        const width = Math.max(0, rect.width * (widthPercent / 100) - 2);
        if (x >= left && x <= left + width) {
          active.push(overlap);
        }
      });
    }
  }
  document.querySelectorAll(".planner-conflict-overlap.hovered").forEach(function(overlap) {
    if (active.indexOf(overlap) < 0) {
      overlap.classList.remove("hovered");
    }
  });
  active.forEach(function(overlap) {
    overlap.classList.add("hovered");
  });
}

function updatePlannerDashboardTaskDrag(event) {
  const state = ensureUserDashboardState();
  const interaction = state.interaction || {};
  const card = document.querySelector("[data-dashboard-planner-task-card][data-dashboard-planner-task-id='" + cssEscapeValue(interaction.taskId || "") + "']");
  const list = card ? card.closest(".planner-task-list") : null;
  if (!card || !list) {
    state.interaction = null;
    return;
  }
  interaction.currentClientY = event.clientY;
  card.style.transform = "translateY(" + String(event.clientY - Number(interaction.startClientY || event.clientY)) + "px)";
  const cards = Array.from(list.querySelectorAll("[data-dashboard-planner-task-card]"));
  const others = cards.filter(function(item) { return item !== card; });
  let targetIndex = others.length;
  for (let index = 0; index < others.length; index += 1) {
    const rect = others[index].getBoundingClientRect();
    if (event.clientY < rect.top + (rect.height / 2)) {
      targetIndex = index;
      break;
    }
  }
  interaction.targetIndex = targetIndex;
  cards.forEach(function(item) {
    item.classList.remove("drop-before", "drop-after");
  });
  const marker = others[targetIndex] || others[others.length - 1];
  if (marker) {
    marker.classList.add(others[targetIndex] ? "drop-before" : "drop-after");
  }
}

function finishPlannerDashboardTaskDrag(interaction) {
  const card = document.querySelector("[data-dashboard-planner-task-card][data-dashboard-planner-task-id='" + cssEscapeValue(interaction.taskId || "") + "']");
  const list = card ? card.closest(".planner-task-list") : null;
  if (!card || !list) {
    return;
  }
  const cards = Array.from(list.querySelectorAll("[data-dashboard-planner-task-card]"));
  cards.forEach(function(item) {
    item.classList.remove("dragging", "drop-before", "drop-after");
    item.style.transform = "";
  });
  const originalIds = cards.map(function(item) { return item.dataset.dashboardPlannerTaskId || ""; }).filter(Boolean);
  const taskId = interaction.taskId || "";
  const nextIds = originalIds.filter(function(id) { return id !== taskId; });
  const targetIndex = Math.max(0, Math.min(nextIds.length, Number(interaction.targetIndex || 0)));
  nextIds.splice(targetIndex, 0, taskId);
  if (!taskId || nextIds.join("|") === originalIds.join("|")) {
    return;
  }
  reorderPlannerDashboardTasks(nextIds);
}

function reorderPlannerDashboardTasks(taskIds) {
  const store = userDashboardPlannerStore();
  const previousTasks = Array.isArray(store.tasks) ? store.tasks.slice() : [];
  const previousCalendarTasks = Array.isArray(store.calendarTasks) ? store.calendarTasks.slice() : [];
  store.error = "";
  applyPlannerDashboardTaskOrder(taskIds);
  renderUserDashboard();
  shellRequest("/planner/tasks/reorder", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ taskIds: taskIds })
  }).then(function(result) {
    if (Array.isArray(result) && result.length) {
      store.tasks = result;
      renderUserDashboard();
    }
    store.loadedAt = "";
    loadUserDashboardPlannerData(true);
  }).catch(function(error) {
    store.tasks = previousTasks;
    store.calendarTasks = previousCalendarTasks;
    store.error = error.message || "Unable to reorder planner tasks.";
    renderUserDashboard();
  });
}

function applyPlannerDashboardTaskOrder(taskIds) {
  const store = userDashboardPlannerStore();
  const order = {};
  (Array.isArray(taskIds) ? taskIds : []).forEach(function(id, index) {
    order[id] = index;
  });
  ["tasks", "calendarTasks"].forEach(function(key) {
    const tasks = Array.isArray(store[key]) ? store[key].slice() : [];
    store[key] = tasks.sort(function(left, right) {
      const leftIndex = Object.prototype.hasOwnProperty.call(order, left && left.id) ? order[left.id] : Number.MAX_SAFE_INTEGER;
      const rightIndex = Object.prototype.hasOwnProperty.call(order, right && right.id) ? order[right.id] : Number.MAX_SAFE_INTEGER;
      return leftIndex - rightIndex;
    });
  });
}

function handleUserDashboardPointerUp(event) {
  const state = ensureUserDashboardState();
  if (!state.interaction) {
    return;
  }
  if (state.interaction.mode === "calendar-create-select") {
    if (event && event.preventDefault) {
      event.preventDefault();
    }
    finishPlannerDashboardCalendarCreateSelection();
    state.interaction = null;
    return;
  }
  if (state.interaction.mode === "calendar-create-draft-move") {
    document.querySelectorAll("[data-dashboard-calendar-create-draft].dragging").forEach(function(item) {
      item.classList.remove("dragging");
    });
    state.interaction = null;
    return;
  }
  if (state.interaction.mode === "overlay-drag") {
    const overlayCard = document.querySelector("[data-dashboard-overlay-card='" + cssEscapeValue(state.interaction.overlayKind || "") + "']");
    if (overlayCard) {
      overlayCard.classList.remove("dragging");
    }
    state.interaction = null;
    return;
  }
  if (state.interaction.mode === "planner-task-drag") {
    finishPlannerDashboardTaskDrag(state.interaction);
    state.interaction = null;
    return;
  }
  state.interaction = null;
  markUserDashboardChanged(activeUserDashboard());
  renderUserDashboard();
}

`;
