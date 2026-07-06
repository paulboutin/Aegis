export const SHELL_USER_DASHBOARD_PLANNER_TASKS_JS = `
function userDashboardPlannerTasksHtml() {
  const store = userDashboardPlannerStore();
  const tasks = Array.isArray(store.tasks) ? store.tasks : [];
  const editingTask = store.editingTaskId ? userDashboardFindPlannerTask(store.editingTaskId) : null;
  return "<div class='user-dashboard-planner-shell'>" +
    userDashboardPlannerStatusHtml(store) +
    userDashboardPlannerTaskCreateHtml() +
    (tasks.length ? "<div class='user-dashboard-row-list planner-task-list'>" + tasks.map(userDashboardPlannerTaskRowHtml).join("") + "</div>" : userDashboardEmptyHtml(store.pending ? "Loading planner tasks." : "All done! 🎉")) +
    (editingTask && editingTask.id ? userDashboardPlannerTaskEditOverlayHtml(editingTask) : "") +
  "</div>";
}

function userDashboardPlannerTaskCreateHtml() {
  const store = userDashboardPlannerStore();
  const draft = store.taskDraft || userDashboardPlannerEmptyTaskDraft();
  return "<div class='planner-task-editor planner-task-create'>" +
    "<input type='text' data-dashboard-planner-task-title placeholder='Task name' aria-label='Task title' value='" + escapeAttr(draft.title || "") + "'>" +
    userDashboardPlannerTaskPrioritySelectorHtml("new", draft.priority || "medium", "create") +
    userDashboardPlannerDateControlHtml("data-dashboard-planner-task-due", draft.dueDate || "", "Task due date") +
    userDashboardPlannerTaskDurationPickerHtml("new", draft.durationMinutes || 30, "create") +
    "<button class='panel-icon' type='button' data-dashboard-planner-task-create aria-label='Add planner task' title='Add task'><i class='fa-solid fa-plus' aria-hidden='true'></i></button>" +
  "</div>";
}

function userDashboardPlannerTaskFiltersHtml(filters) {
  return "<div class='user-dashboard-menu-form planner-task-filters'>" +
    "<label><span>Source</span><select data-dashboard-planner-task-filter='source' aria-label='Task source'>" +
      userDashboardOptionHtml("", "All sources", filters.source || "") +
      userDashboardOptionHtml("gmail", "Gmail", filters.source) +
      userDashboardOptionHtml("google-calendar", "Calendar", filters.source) +
      userDashboardOptionHtml("slack", "Slack", filters.source) +
    "</select></label>" +
    "<label><span>Priority</span><select data-dashboard-planner-task-filter='priority' aria-label='Task priority'>" +
      userDashboardOptionHtml("", "All priorities", filters.priority || "") +
      userDashboardOptionHtml("high", "High", filters.priority) +
      userDashboardOptionHtml("medium", "Medium", filters.priority) +
      userDashboardOptionHtml("low", "Low", filters.priority) +
    "</select></label>" +
    "<label><span>State</span><select data-dashboard-planner-task-filter='state' aria-label='Task state'>" +
      userDashboardOptionHtml("", "Open and done", filters.state || "") +
      userDashboardOptionHtml("open", "Open", filters.state) +
      userDashboardOptionHtml("done", "Done", filters.state) +
      userDashboardOptionHtml("archived", "Archived", filters.state) +
    "</select></label>" +
    "<label><span>Schedule</span><select data-dashboard-planner-task-filter='scheduled' aria-label='Task schedule'>" +
      userDashboardOptionHtml("", "Any schedule", filters.scheduled || "") +
      userDashboardOptionHtml("unscheduled", "Unscheduled", filters.scheduled) +
      userDashboardOptionHtml("today", "Today", filters.scheduled) +
      userDashboardOptionHtml("tomorrow", "Tomorrow", filters.scheduled) +
      userDashboardOptionHtml("next-week", "Next week", filters.scheduled) +
    "</select></label>" +
  "</div>";
}

function userDashboardPlannerTaskRowHtml(task) {
  const durationMinutes = userDashboardPlannerTaskDurationMinutes(task);
  const priority = ["high", "medium", "low"].indexOf(task.priority) >= 0 ? task.priority : "medium";
  const done = task.state === "done";
  return "<article class='planner-task-card priority-" + escapeAttr(priority) + (done ? " done" : "") + "' data-dashboard-planner-task-card data-dashboard-planner-task-id='" + escapeAttr(task.id || "") + "'>" +
    "<div class='planner-task-body'>" +
      "<div class='planner-task-left-rail'>" +
        "<button class='panel-icon planner-task-toggle' type='button' data-dashboard-planner-task-toggle='" + escapeAttr(task.id || "") + "' aria-label='" + escapeAttr(done ? "Mark task open" : "Complete task") + "' title='" + escapeAttr(done ? "Mark open" : "Complete task") + "'>" +
          "<i class='fa-regular fa-circle planner-task-toggle-empty' aria-hidden='true'></i>" +
          "<i class='fa-solid fa-check planner-task-toggle-hover' aria-hidden='true'></i>" +
          "<i class='fa-solid fa-circle-check planner-task-toggle-done' aria-hidden='true'></i>" +
        "</button>" +
        "<button class='panel-icon planner-task-side-action archive' type='button' data-dashboard-planner-task-delete='" + escapeAttr(task.id || "") + "' aria-label='Archive task' title='Archive task'><i class='fa-regular fa-trash-can' aria-hidden='true'></i></button>" +
      "</div>" +
      "<div class='planner-task-main'>" +
        "<div class='planner-task-title-row'>" +
          "<button class='planner-task-title-button' type='button' data-dashboard-planner-task-edit='" + escapeAttr(task.id || "") + "' aria-label='Edit " + escapeAttr(task.title || "planner task") + "'>" +
            "<span class='planner-task-priority-dot priority-" + escapeAttr(priority) + "' aria-hidden='true'></span><span class='planner-task-title-text'>" + escapeHtml(task.title || "Planner task") + "</span>" +
          "</button>" +
        "</div>" +
        userDashboardPlannerTaskMetaHtml(task, durationMinutes) +
      "</div>" +
      userDashboardPlannerTaskScheduleGridHtml(task.id || "") +
      "<button class='panel-icon planner-task-sort-handle' type='button' data-dashboard-planner-task-drag='" + escapeAttr(task.id || "") + "' aria-label='Drag task to reorder' title='Drag to reorder'><i class='fa-solid fa-grip-vertical' aria-hidden='true'></i></button>" +
    "</div>" +
  "</article>";
}

function userDashboardPlannerTaskMetaHtml(task, durationMinutes) {
  const items = [
    ["fa-regular fa-clock", String(durationMinutes || 30) + " min"],
    task.dueDate ? ["fa-regular fa-calendar", "Due " + userDashboardPlannerTaskDateLabel(task.dueDate)] : null,
    task.scheduledDate ? ["fa-regular fa-calendar-check", userDashboardPlannerTaskDateLabel(task.scheduledDate)] : null
  ].filter(Boolean);
  if (!items.length) {
    items.push(["fa-regular fa-circle", plannerPriorityLabel(task.priority || "medium") || "Open"]);
  }
  return "<small class='planner-task-meta'>" + items.map(function(item) {
    return "<span><i class='" + escapeAttr(item[0]) + "' aria-hidden='true'></i>" + escapeHtml(item[1]) + "</span>";
  }).join("") + "</small>";
}

function userDashboardPlannerTaskDateLabel(value) {
  const isoValue = userDashboardPlannerDateInputValue(value || "");
  if (!isoValue) {
    return compactDateTime(value || "");
  }
  const month = Number(isoValue.slice(5, 7));
  const day = Number(isoValue.slice(8, 10));
  return String(month) + "/" + String(day);
}

function userDashboardPlannerTaskScheduleGridHtml(taskId) {
  const optionsByValue = {};
  USER_DASHBOARD_PLANNER_TASK_SCHEDULE_OPTIONS.forEach(function(item) {
    optionsByValue[item.value] = item;
  });
  const cells = [
    "smart-before-next-meeting", "", "next-week",
    "", "smart", "",
    "today", "", "tomorrow"
  ];
  return "<div class='planner-task-schedule-grid' role='group' aria-label='Schedule task actions'>" + cells.map(function(value) {
    if (!value) {
      return "<span aria-hidden='true'></span>";
    }
    const item = optionsByValue[value] || optionsByValue.smart;
    return "<button type='button' data-dashboard-planner-task-schedule='" + escapeAttr(taskId || "") + "' data-dashboard-planner-task-preset='" + escapeAttr(item.value) + "' aria-label='Schedule " + escapeAttr(item.label) + "' data-dashboard-calendar-tooltip='" + escapeAttr(item.label) + "' data-dashboard-calendar-tooltip-placement='planner-task-action'>" +
      "<i class='" + escapeAttr(item.icon) + "' aria-hidden='true'></i>" +
    "</button>";
  }).join("") + "</div>";
}

function userDashboardPlannerTaskEditRowHtml(task) {
  const durationMinutes = userDashboardPlannerTaskDurationMinutes(task);
  return "<article class='planner-task-edit-row' data-dashboard-planner-task-edit-row='" + escapeAttr(task.id || "") + "'>" +
    "<div class='planner-task-editor'>" +
      "<input type='text' data-dashboard-planner-task-edit-title value='" + escapeAttr(task.title || "") + "' aria-label='Task title'>" +
      userDashboardPlannerTaskPrioritySelectorHtml(task.id || "", task.priority || "medium", "edit") +
      userDashboardPlannerDateControlHtml("data-dashboard-planner-task-edit-due", task.dueDate || "", "Due date") +
      userDashboardPlannerTaskDurationPickerHtml(task.id || "", durationMinutes, "edit") +
      "<button class='panel-icon' type='button' data-dashboard-planner-task-save='" + escapeAttr(task.id || "") + "' aria-label='Save task' title='Save task'><i class='fa-solid fa-check' aria-hidden='true'></i></button>" +
    "</div>" +
  "</article>";
}

function userDashboardPlannerTaskEditOverlayHtml(task) {
  return "<div class='planner-task-edit-overlay'>" +
    "<button class='planner-task-edit-backdrop' type='button' data-dashboard-planner-task-cancel-edit aria-label='Close task editor'></button>" +
    "<section class='planner-task-edit-card' role='dialog' aria-modal='true' aria-label='Edit planner task' data-dashboard-overlay-card='planner-task-edit'>" +
      "<header data-dashboard-overlay-drag-handle><div><b>Edit task</b><small>" + escapeHtml(task.title || "Planner task") + "</small></div>" +
        "<button class='panel-icon' type='button' data-dashboard-planner-task-cancel-edit aria-label='Close task editor' title='Close'><i class='fa-solid fa-xmark' aria-hidden='true'></i></button></header>" +
      userDashboardPlannerTaskEditRowHtml(task) +
    "</section>" +
  "</div>";
}

function userDashboardPlannerTaskQuickControlsHtml(task) {
  return "<div class='planner-task-quick-controls'>" +
    userDashboardPlannerTaskPrioritySelectorHtml(task.id || "", task.priority || "medium", "task") +
    userDashboardPlannerTaskDurationControlHtml(task.id || "", userDashboardPlannerTaskDurationMinutes(task), "data-dashboard-planner-task-duration") +
  "</div>";
}

function userDashboardPlannerTaskPrioritySelectorHtml(taskId, priority, mode) {
  const current = USER_DASHBOARD_PLANNER_PRIORITIES.find(function(item) { return item.value === priority; }) || USER_DASHBOARD_PLANNER_PRIORITIES[1];
  const isCreate = mode === "create";
  const buttons = USER_DASHBOARD_PLANNER_PRIORITIES.map(function(item) {
    const active = item.value === current.value;
    const data = isCreate
      ? "data-dashboard-planner-task-priority-create='" + escapeAttr(item.value) + "'"
      : "data-dashboard-planner-task-priority-set='" + escapeAttr(taskId || "") + "' data-dashboard-planner-task-priority-value='" + escapeAttr(item.value) + "'";
    return "<button type='button' class='planner-priority-choice priority-" + escapeAttr(item.value) + (active ? " active" : "") + "' " + data + " aria-pressed='" + (active ? "true" : "false") + "' aria-label='Set " + escapeAttr(item.label) + " priority'><span></span><em>" + escapeHtml(item.label) + "</em></button>";
  }).join("");
  return "<div class='planner-priority-selector priority-" + escapeAttr(current.value) + "' data-dashboard-planner-priority-control data-dashboard-planner-priority-mode='" + escapeAttr(mode || "task") + "' data-dashboard-planner-priority-task='" + escapeAttr(taskId || "") + "' data-dashboard-planner-priority-value='" + escapeAttr(current.value) + "'>" +
    (isCreate ? "<input type='hidden' data-dashboard-planner-task-priority value='" + escapeAttr(current.value) + "'>" : "") +
    (mode === "edit" ? "<input type='hidden' data-dashboard-planner-task-edit-priority value='" + escapeAttr(current.value) + "'>" : "") +
    "<button type='button' class='planner-priority-current' aria-label='" + escapeAttr(current.label) + " priority'><span></span></button>" +
    "<div class='planner-priority-menu' role='menu'>" + buttons + "</div>" +
  "</div>";
}

function userDashboardPlannerTaskDurationPickerHtml(taskId, durationMinutes, mode) {
  const index = userDashboardPlannerTaskDurationIndex(durationMinutes);
  const customDuration = userDashboardPlannerNormalizeCustomDuration(durationMinutes);
  const value = index === USER_DASHBOARD_PLANNER_DURATION_CUSTOM_INDEX ? customDuration : USER_DASHBOARD_PLANNER_DURATION_OPTIONS[index] || 30;
  const label = userDashboardPlannerTaskDurationLabel(value, index === USER_DASHBOARD_PLANNER_DURATION_CUSTOM_INDEX && !(Number(durationMinutes) > 60));
  const pickerOptions = USER_DASHBOARD_PLANNER_DURATION_OPTIONS.map(function(option, optionIndex) {
    return { option: option, optionIndex: optionIndex };
  }).filter(function(item) {
    return item.option <= 60 || item.optionIndex === USER_DASHBOARD_PLANNER_DURATION_CUSTOM_INDEX;
  });
  const buttons = pickerOptions.map(function(item) {
    const isCustom = item.optionIndex === USER_DASHBOARD_PLANNER_DURATION_CUSTOM_INDEX;
    const optionIndex = item.optionIndex;
    const active = optionIndex === index;
    return "<button type='button' class='" + (active ? "active" : "") + "' data-dashboard-planner-task-duration-create-set='" + escapeAttr(String(optionIndex)) + "' aria-pressed='" + (active ? "true" : "false") + "'>" + escapeHtml(isCustom ? "60+" : String(item.option) + " min") + "</button>";
  }).join("");
  return "<div class='planner-duration-picker " + (index === USER_DASHBOARD_PLANNER_DURATION_CUSTOM_INDEX ? "custom-open" : "") + "' data-dashboard-planner-duration-picker data-dashboard-planner-duration-mode='" + escapeAttr(mode || "create") + "'>" +
    "<input type='hidden' data-dashboard-planner-task-duration-create='" + escapeAttr(String(taskId || "")) + "' value='" + escapeAttr(String(index)) + "' data-dashboard-planner-custom-duration='" + escapeAttr(String(customDuration)) + "' data-dashboard-planner-custom-duration-set='" + escapeAttr(Number(durationMinutes) > 60 ? "true" : "") + "'>" +
    "<button type='button' class='planner-duration-current' aria-label='Task duration'>" + escapeHtml(label) + "</button>" +
    "<div class='planner-duration-menu' role='menu'>" + buttons + "</div>" +
    userDashboardPlannerTaskDurationWheelHtml(customDuration) +
  "</div>";
}

function userDashboardPlannerTaskDurationControlHtml(taskId, durationMinutes, dataAttribute) {
  const index = userDashboardPlannerTaskDurationIndex(durationMinutes);
  const customDuration = userDashboardPlannerNormalizeCustomDuration(durationMinutes);
  const value = index === USER_DASHBOARD_PLANNER_DURATION_CUSTOM_INDEX ? customDuration : USER_DASHBOARD_PLANNER_DURATION_OPTIONS[index] || 30;
  const label = userDashboardPlannerTaskDurationLabel(value);
  const max = Math.max(1, USER_DASHBOARD_PLANNER_DURATION_OPTIONS.length - 1);
  const position = String(Math.round((index / max) * 100));
  return "<div class='planner-task-duration-control " + (index === USER_DASHBOARD_PLANNER_DURATION_CUSTOM_INDEX ? "custom-open" : "") + "' style='--duration-position: " + escapeAttr(position) + "%'>" +
    "<span data-dashboard-planner-task-duration-label='" + escapeAttr(String(taskId || "")) + "'>" + escapeHtml(label) + "</span>" +
    "<input type='range' min='0' max='" + escapeAttr(String(USER_DASHBOARD_PLANNER_DURATION_OPTIONS.length - 1)) + "' step='1' value='" + escapeAttr(String(index)) + "' " + dataAttribute + "='" + escapeAttr(String(taskId || "")) + "' data-dashboard-planner-custom-duration='" + escapeAttr(String(customDuration)) + "' data-dashboard-planner-custom-duration-set='" + escapeAttr(Number(durationMinutes) > 60 ? "true" : "") + "' oninput='updatePlannerDashboardTaskDurationPreview(this)' aria-label='Task duration'>" +
    userDashboardPlannerTaskDurationWheelHtml(customDuration) +
  "</div>";
}

function userDashboardPlannerTaskDurationWheelHtml(durationMinutes) {
  const normalized = userDashboardPlannerNormalizeCustomDuration(durationMinutes);
  const selectedHours = Math.max(1, Math.floor(normalized / 60));
  const selectedMinutes = normalized % 60;
  const hourButtons = USER_DASHBOARD_PLANNER_CUSTOM_DURATION_HOURS.map(function(hour) {
    const active = hour === selectedHours;
    return "<button type='button' class='" + (active ? "active" : "") + "' data-dashboard-planner-duration-custom-set='hours' data-dashboard-planner-duration-custom-value='" + escapeAttr(String(hour)) + "' aria-pressed='" + (active ? "true" : "false") + "'>" + escapeHtml(String(hour).padStart(2, "0")) + "</button>";
  }).join("");
  const minuteButtons = USER_DASHBOARD_PLANNER_CUSTOM_DURATION_MINUTE_STEPS.map(function(minute) {
    const active = minute === selectedMinutes;
    return "<button type='button' class='" + (active ? "active" : "") + "' data-dashboard-planner-duration-custom-set='minutes' data-dashboard-planner-duration-custom-value='" + escapeAttr(String(minute)) + "' aria-pressed='" + (active ? "true" : "false") + "'>" + escapeHtml(String(minute).padStart(2, "0")) + "</button>";
  }).join("");
  return "<div class='planner-duration-custom-wheel' data-dashboard-planner-duration-custom-wheel aria-label='Custom task duration'>" +
    "<div class='planner-duration-wheel-column'>" + hourButtons + "</div>" +
    "<div class='planner-duration-wheel-column'>" + minuteButtons + "</div>" +
  "</div>";
}

function userDashboardPlannerTaskDurationLabel(value, placeholder) {
  const minutes = Number(value);
  if (placeholder || !Number.isFinite(minutes)) {
    return "60+";
  }
  if (minutes < 60) {
    return String(Math.max(5, Math.round(minutes))) + " min";
  }
  if (minutes === 60) {
    return "60 min";
  }
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? String(hours) + "h " + String(remainder) + "m" : String(hours) + "h";
}

function userDashboardPlannerNormalizeCustomDuration(value) {
  const duration = Number(value);
  if (!Number.isFinite(duration) || duration <= 60) {
    return USER_DASHBOARD_PLANNER_CUSTOM_DURATION_MINUTES;
  }
  const rounded = Math.round(duration / 15) * 15;
  return clampUserDashboardNumber(rounded, 60, 8 * 60, USER_DASHBOARD_PLANNER_CUSTOM_DURATION_MINUTES);
}

function userDashboardPlannerTaskDurationIndex(durationMinutes) {
  const value = Number(durationMinutes);
  if (!Number.isFinite(value)) {
    return USER_DASHBOARD_PLANNER_DURATION_OPTIONS.indexOf(30);
  }
  if (value > 60) {
    return USER_DASHBOARD_PLANNER_DURATION_CUSTOM_INDEX;
  }
  let closestIndex = 0;
  let closestDelta = Infinity;
  USER_DASHBOARD_PLANNER_DURATION_OPTIONS.forEach(function(option, index) {
    const delta = Math.abs(option - value);
    if (delta < closestDelta) {
      closestDelta = delta;
      closestIndex = index;
    }
  });
  return closestIndex;
}

function userDashboardPlannerTaskDurationFromInput(input) {
  const index = clampUserDashboardNumber(input && input.value, 0, USER_DASHBOARD_PLANNER_DURATION_OPTIONS.length - 1, USER_DASHBOARD_PLANNER_DURATION_OPTIONS.indexOf(30));
  if (index === USER_DASHBOARD_PLANNER_DURATION_CUSTOM_INDEX) {
    return userDashboardPlannerNormalizeCustomDuration(input && input.dataset ? input.dataset.dashboardPlannerCustomDuration : USER_DASHBOARD_PLANNER_CUSTOM_DURATION_MINUTES);
  }
  return USER_DASHBOARD_PLANNER_DURATION_OPTIONS[index] || 30;
}

`;
