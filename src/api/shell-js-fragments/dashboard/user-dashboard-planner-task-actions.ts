export const SHELL_USER_DASHBOARD_PLANNER_TASK_ACTIONS_JS = `
function createPlannerDashboardTask(button) {
  const shell = button.closest(".user-dashboard-planner-shell") || document;
  const titleInput = shell.querySelector("[data-dashboard-planner-task-title]");
  const priorityInput = shell.querySelector("[data-dashboard-planner-task-priority]");
  const dueInput = shell.querySelector("[data-dashboard-planner-task-due]");
  const durationInput = shell.querySelector("[data-dashboard-planner-task-duration-create]");
  const title = titleInput ? String(titleInput.value || "").trim() : "";
  if (!title) {
    if (titleInput) {
      titleInput.focus();
    }
    return;
  }
  const store = userDashboardPlannerStore();
  const priority = priorityInput ? String(priorityInput.value || "medium") : "medium";
  const dueDate = dueInput ? normalizeUserDashboardPlannerDateInput(dueInput.value) : null;
  const durationMinutes = durationInput ? userDashboardPlannerTaskDurationFromInput(durationInput) : 30;
  const timestamp = new Date().toISOString();
  const optimisticTask = {
    id: "planner_task_pending_" + String(Date.now()),
    isManual: true,
    title: title,
    description: "",
    priority: priority,
    state: "open",
    dueDate: dueDate || null,
    scheduledDate: null,
    completedAt: null,
    sortOrder: null,
    metadata: { durationMinutes: durationMinutes, manual: true, pending: true },
    createdAt: timestamp,
    updatedAt: timestamp
  };
  const previousTasks = Array.isArray(store.tasks) ? store.tasks.slice() : [];
  const previousDraft = Object.assign({}, store.taskDraft || userDashboardPlannerEmptyTaskDraft());
  store.error = "";
  store.taskDraft = userDashboardPlannerEmptyTaskDraft();
  store.tasks = [optimisticTask].concat(previousTasks);
  renderUserDashboard();
  shellRequest("/planner/tasks", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      title: title,
      priority: priority,
      dueDate: dueDate,
      metadata: { durationMinutes: durationMinutes }
    })
  }).then(function(result) {
    replacePlannerDashboardTask(optimisticTask.id, result);
    store.loadedAt = "";
    loadUserDashboardPlannerData(true);
  }).catch(function(error) {
    store.tasks = previousTasks;
    store.taskDraft = previousDraft;
    store.error = error.message || "Unable to create planner task.";
    renderUserDashboard();
  });
}

function updatePlannerDashboardTask(taskId) {
  if (!taskId) {
    return;
  }
  const row = document.querySelector("[data-dashboard-planner-task-edit-row='" + cssEscapeValue(taskId) + "']");
  if (!row) {
    return;
  }
  const titleInput = row.querySelector("[data-dashboard-planner-task-edit-title]");
  const priorityInput = row.querySelector("[data-dashboard-planner-task-edit-priority]");
  const dueInput = row.querySelector("[data-dashboard-planner-task-edit-due]");
  const durationInput = row.querySelector("[data-dashboard-planner-task-duration-create]");
  const title = titleInput ? String(titleInput.value || "").trim() : "";
  if (!title) {
    if (titleInput) {
      titleInput.focus();
    }
    return;
  }
  const store = userDashboardPlannerStore();
  store.error = "";
  shellRequest("/planner/tasks/" + encodeURIComponent(taskId), {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      title: title,
      priority: priorityInput ? String(priorityInput.value || "medium") : "medium",
      dueDate: dueInput ? normalizeUserDashboardPlannerDateInput(dueInput.value) : null,
      metadata: Object.assign({}, userDashboardFindPlannerTask(taskId).metadata || {}, { durationMinutes: durationInput ? userDashboardPlannerTaskDurationFromInput(durationInput) : 30 })
    })
  }).then(function() {
    store.editingTaskId = "";
    store.loadedAt = "";
    loadUserDashboardPlannerData(true);
  }).catch(function(error) {
    store.error = error.message || "Unable to save planner task.";
    renderUserDashboard();
  });
}

function archivePlannerDashboardTask(taskId) {
  if (!taskId) {
    return;
  }
  const store = userDashboardPlannerStore();
  store.error = "";
  shellRequest("/planner/tasks/" + encodeURIComponent(taskId), {
    method: "DELETE"
  }).then(function() {
    store.loadedAt = "";
    loadUserDashboardPlannerData(true);
  }).catch(function(error) {
    store.error = error.message || "Unable to archive planner task.";
    renderUserDashboard();
  });
}

function clearCompletedPlannerDashboardTasks() {
  const store = userDashboardPlannerStore();
  const tasks = (Array.isArray(store.tasks) ? store.tasks : []).filter(function(task) {
    return task && task.id && task.state === "done";
  });
  if (!tasks.length) {
    return;
  }
  store.error = "";
  Promise.all(tasks.map(function(task) {
    return shellRequest("/planner/tasks/" + encodeURIComponent(task.id), { method: "DELETE" });
  })).then(function() {
    store.loadedAt = "";
    loadUserDashboardPlannerData(true);
  }).catch(function(error) {
    store.error = error.message || "Unable to clear completed planner tasks.";
    renderUserDashboard();
  });
}

function togglePlannerDashboardTask(taskId) {
  if (!taskId) {
    return;
  }
  const store = userDashboardPlannerStore();
  const task = userDashboardFindPlannerTask(taskId);
  const nextState = task.state === "done" ? "open" : "done";
  const previousTasks = Array.isArray(store.tasks) ? store.tasks.slice() : [];
  const previousCalendarTasks = Array.isArray(store.calendarTasks) ? store.calendarTasks.slice() : [];
  store.error = "";
  updatePlannerDashboardTaskState(taskId, nextState);
  updatePlannerDashboardTaskCardDom(taskId, nextState);
  shellRequest("/planner/tasks/" + encodeURIComponent(taskId) + "/toggle", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}"
  }).then(function() {
    store.loadedAt = "";
    loadUserDashboardPlannerData(true);
  }).catch(function(error) {
    store.tasks = previousTasks;
    store.calendarTasks = previousCalendarTasks;
    store.error = error.message || "Unable to update planner task.";
    renderUserDashboard();
  });
}

function updatePlannerDashboardTaskState(taskId, nextState) {
  const store = userDashboardPlannerStore();
  ["tasks", "calendarTasks"].forEach(function(key) {
    const tasks = Array.isArray(store[key]) ? store[key] : [];
    store[key] = tasks.map(function(task) {
      return task && task.id === taskId ? Object.assign({}, task, { state: nextState }) : task;
    });
  });
}

function updatePlannerDashboardTaskCardDom(taskId, nextState) {
  const card = document.querySelector("[data-dashboard-planner-task-card][data-dashboard-planner-task-id='" + cssEscapeValue(taskId) + "']");
  if (!card) {
    return;
  }
  const done = nextState === "done";
  card.classList.toggle("done", done);
  card.classList.toggle("strike-animated", done);
  const toggle = card.querySelector("[data-dashboard-planner-task-toggle]");
  if (toggle) {
    toggle.setAttribute("aria-label", done ? "Mark task open" : "Complete task");
    toggle.setAttribute("title", done ? "Mark open" : "Complete task");
  }
}

function updatePlannerDashboardTaskPriority(taskId, priority) {
  if (!taskId || ["high", "medium", "low"].indexOf(priority) < 0) {
    return;
  }
  const task = userDashboardFindPlannerTask(taskId);
  const store = userDashboardPlannerStore();
  store.error = "";
  shellRequest("/planner/tasks/" + encodeURIComponent(taskId), {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      title: task.title || "Planner task",
      priority: priority,
      metadata: task.metadata || {}
    })
  }).then(function() {
    store.loadedAt = "";
    loadUserDashboardPlannerData(true);
  }).catch(function(error) {
    store.error = error.message || "Unable to update planner task priority.";
    renderUserDashboard();
  });
}

function updatePlannerDashboardCreatePriority(button) {
  const selector = button && button.closest ? button.closest("[data-dashboard-planner-priority-control]") : null;
  if (!selector) {
    return;
  }
  const priority = button.dataset.dashboardPlannerTaskPriorityCreate || "medium";
  updatePlannerDashboardPrioritySelectorDom(selector, priority);
  closePlannerDashboardSelectorAfterChoice(selector);
  syncPlannerDashboardCreateDraftFromDom(selector.closest(".planner-task-create"));
}

function updatePlannerDashboardPrioritySelectorDom(selector, priority) {
  const input = selector.querySelector("[data-dashboard-planner-task-priority]");
  if (input) {
    input.value = priority;
  }
  const editInput = selector.querySelector("[data-dashboard-planner-task-edit-priority]");
  if (editInput) {
    editInput.value = priority;
  }
  selector.dataset.dashboardPlannerPriorityValue = priority;
  selector.classList.remove("priority-high", "priority-medium", "priority-low");
  selector.classList.add("priority-" + priority);
  Array.from(selector.querySelectorAll(".planner-priority-choice")).forEach(function(item) {
    const active = item.dataset.dashboardPlannerTaskPriorityCreate === priority || item.dataset.dashboardPlannerTaskPriorityValue === priority;
    item.classList.toggle("active", active);
    item.setAttribute("aria-pressed", active ? "true" : "false");
  });
  const current = USER_DASHBOARD_PLANNER_PRIORITIES.find(function(item) { return item.value === priority; }) || USER_DASHBOARD_PLANNER_PRIORITIES[1];
  const button = selector.querySelector(".planner-priority-current");
  if (button) {
    button.setAttribute("aria-label", current.label + " priority");
  }
}

function updatePlannerDashboardCreateDuration(button) {
  const picker = button && button.closest ? button.closest("[data-dashboard-planner-duration-picker]") : null;
  if (!picker) {
    return;
  }
  const index = clampUserDashboardNumber(button.dataset.dashboardPlannerTaskDurationCreateSet, 0, USER_DASHBOARD_PLANNER_DURATION_OPTIONS.length - 1, USER_DASHBOARD_PLANNER_DURATION_OPTIONS.indexOf(30));
  const input = picker.querySelector("[data-dashboard-planner-task-duration-create]");
  if (input) {
    input.value = String(index);
  }
  picker.classList.toggle("custom-open", index === USER_DASHBOARD_PLANNER_DURATION_CUSTOM_INDEX);
  const current = picker.querySelector(".planner-duration-current");
  if (current) {
    const hasCustomValue = input && input.dataset && input.dataset.dashboardPlannerCustomDurationSet === "true";
    current.textContent = index === USER_DASHBOARD_PLANNER_DURATION_CUSTOM_INDEX
      ? userDashboardPlannerTaskDurationLabel(userDashboardPlannerTaskDurationFromInput(input), !hasCustomValue)
      : userDashboardPlannerTaskDurationLabel(USER_DASHBOARD_PLANNER_DURATION_OPTIONS[index] || 30);
  }
  Array.from(picker.querySelectorAll("[data-dashboard-planner-task-duration-create-set]")).forEach(function(item) {
    const active = item === button;
    item.classList.toggle("active", active);
    item.setAttribute("aria-pressed", active ? "true" : "false");
  });
  if (index !== USER_DASHBOARD_PLANNER_DURATION_CUSTOM_INDEX) {
    closePlannerDashboardSelectorAfterChoice(picker);
  }
  if (picker.dataset.dashboardPlannerDurationMode === "create") {
    syncPlannerDashboardCreateDraftFromDom(picker.closest(".planner-task-create"));
  }
}

function closePlannerDashboardSelectorAfterChoice(selector) {
  if (!selector || !selector.classList) {
    return;
  }
  selector.classList.add("selection-closed");
  const active = document.activeElement;
  if (active && selector.contains(active) && typeof active.blur === "function") {
    active.blur();
  }
  const reopen = function() {
    selector.classList.remove("selection-closed");
    selector.removeEventListener("mouseleave", reopen);
    selector.removeEventListener("focusout", reopen);
  };
  selector.addEventListener("mouseleave", reopen, { once: true });
  selector.addEventListener("focusout", reopen, { once: true });
}

function updatePlannerDashboardCustomDuration(button) {
  const scope = button && button.closest ? button.closest(".planner-duration-picker, .planner-task-duration-control") : null;
  if (!scope) {
    return;
  }
  const input = scope.querySelector("[data-dashboard-planner-task-duration-create], [data-dashboard-planner-task-duration], [data-dashboard-planner-task-edit-duration]");
  if (!input) {
    return;
  }
  const currentDuration = userDashboardPlannerNormalizeCustomDuration(input.dataset.dashboardPlannerCustomDuration || USER_DASHBOARD_PLANNER_CUSTOM_DURATION_MINUTES);
  let hours = Math.floor(currentDuration / 60);
  let minutes = currentDuration % 60;
  const value = Number(button.dataset.dashboardPlannerDurationCustomValue || 0);
  if (button.dataset.dashboardPlannerDurationCustomSet === "hours") {
    hours = clampUserDashboardNumber(value, 1, 8, 1);
  } else {
    minutes = USER_DASHBOARD_PLANNER_CUSTOM_DURATION_MINUTE_STEPS.indexOf(value) >= 0 ? value : 0;
  }
  const customDuration = clampUserDashboardNumber((hours * 60) + minutes, 60, 8 * 60, USER_DASHBOARD_PLANNER_CUSTOM_DURATION_MINUTES);
  input.value = String(USER_DASHBOARD_PLANNER_DURATION_CUSTOM_INDEX);
  input.dataset.dashboardPlannerCustomDuration = String(customDuration);
  input.dataset.dashboardPlannerCustomDurationSet = "true";
  scope.classList.add("custom-open");
  updatePlannerDashboardDurationWheelDom(scope, customDuration);
  updatePlannerDashboardTaskDurationPreview(input);
  if (scope.classList.contains("planner-duration-picker") && scope.dataset.dashboardPlannerDurationMode === "create") {
    syncPlannerDashboardCreateDraftFromDom(scope.closest(".planner-task-create"));
  }
  if (input.dataset.dashboardPlannerTaskDuration) {
    updatePlannerDashboardTaskDuration(input);
  }
}

function syncPlannerDashboardCreateDraftFromDom(scope) {
  if (!scope) {
    return;
  }
  const titleInput = scope.querySelector("[data-dashboard-planner-task-title]");
  const priorityInput = scope.querySelector("[data-dashboard-planner-task-priority]");
  const dueInput = scope.querySelector("[data-dashboard-planner-task-due]");
  const durationInput = scope.querySelector("[data-dashboard-planner-task-duration-create]");
  userDashboardPlannerStore().taskDraft = {
    title: titleInput ? String(titleInput.value || "") : "",
    priority: priorityInput ? String(priorityInput.value || "medium") : "medium",
    dueDate: dueInput ? normalizeUserDashboardPlannerDateInput(dueInput.value) || "" : "",
    durationMinutes: durationInput ? userDashboardPlannerTaskDurationFromInput(durationInput) : 30
  };
}

function updatePlannerDashboardDurationWheelDom(scope, durationMinutes) {
  const label = userDashboardPlannerTaskDurationLabel(durationMinutes);
  const current = scope.querySelector(".planner-duration-current");
  if (current) {
    current.textContent = label;
  }
  const visibleLabel = scope.querySelector("[data-dashboard-planner-task-duration-label]");
  if (visibleLabel) {
    visibleLabel.textContent = label;
  }
  const hours = Math.floor(durationMinutes / 60);
  const minutes = durationMinutes % 60;
  Array.from(scope.querySelectorAll("[data-dashboard-planner-duration-custom-set]")).forEach(function(item) {
    const type = item.dataset.dashboardPlannerDurationCustomSet || "";
    const value = Number(item.dataset.dashboardPlannerDurationCustomValue || 0);
    const active = type === "hours" ? value === hours : value === minutes;
    item.classList.toggle("active", active);
    item.setAttribute("aria-pressed", active ? "true" : "false");
  });
}

function updatePlannerDashboardTaskDuration(input) {
  const taskId = input && input.dataset ? input.dataset.dashboardPlannerTaskDuration || "" : "";
  if (!taskId) {
    return;
  }
  const index = clampUserDashboardNumber(input && input.value, 0, USER_DASHBOARD_PLANNER_DURATION_OPTIONS.length - 1, USER_DASHBOARD_PLANNER_DURATION_OPTIONS.indexOf(30));
  if (index === USER_DASHBOARD_PLANNER_DURATION_CUSTOM_INDEX && input.dataset.dashboardPlannerCustomDurationSet !== "true") {
    return;
  }
  const task = userDashboardFindPlannerTask(taskId);
  const durationMinutes = userDashboardPlannerTaskDurationFromInput(input);
  const store = userDashboardPlannerStore();
  store.error = "";
  shellRequest("/planner/tasks/" + encodeURIComponent(taskId), {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      title: task.title || "Planner task",
      priority: task.priority || "medium",
      metadata: Object.assign({}, task.metadata || {}, { durationMinutes: durationMinutes })
    })
  }).then(function() {
    store.loadedAt = "";
    loadUserDashboardPlannerData(true);
  }).catch(function(error) {
    store.error = error.message || "Unable to update planner task duration.";
    renderUserDashboard();
  });
}

function updatePlannerDashboardTaskDurationPreview(input) {
  const taskId = input && input.dataset ? input.dataset.dashboardPlannerTaskDuration || input.dataset.dashboardPlannerTaskEditDuration || input.dataset.dashboardPlannerTaskDurationCreate || "" : "";
  const index = clampUserDashboardNumber(input && input.value, 0, USER_DASHBOARD_PLANNER_DURATION_OPTIONS.length - 1, USER_DASHBOARD_PLANNER_DURATION_OPTIONS.indexOf(30));
  const durationMinutes = userDashboardPlannerTaskDurationFromInput(input);
  const customSelected = index === USER_DASHBOARD_PLANNER_DURATION_CUSTOM_INDEX;
  const customHasValue = input && input.dataset && input.dataset.dashboardPlannerCustomDurationSet === "true";
  const label = userDashboardPlannerTaskDurationLabel(durationMinutes, customSelected && !customHasValue);
  const scope = input && input.closest ? input.closest(".planner-task-duration-control") : null;
  const target = scope ? scope.querySelector("[data-dashboard-planner-task-duration-label]") : document.querySelector("[data-dashboard-planner-task-duration-label='" + cssEscapeValue(taskId) + "']");
  if (scope) {
    const max = Math.max(1, USER_DASHBOARD_PLANNER_DURATION_OPTIONS.length - 1);
    scope.style.setProperty("--duration-position", String(Math.round((index / max) * 100)) + "%");
    scope.classList.toggle("custom-open", customSelected);
  }
  if (target) {
    target.textContent = label;
  }
}

function handleUserDashboardWheel(event) {
  const root = document.getElementById("dashboard-screen");
  if (!root || !root.contains(event.target)) {
    return;
  }
  const priorityControl = event.target.closest("[data-dashboard-planner-priority-control]");
  if (!priorityControl) {
    return;
  }
  event.preventDefault();
  const currentValue = priorityControl.dataset.dashboardPlannerPriorityValue || "medium";
  const currentIndex = USER_DASHBOARD_PLANNER_PRIORITIES.findIndex(function(item) { return item.value === currentValue; });
  const direction = event.deltaY > 0 ? 1 : -1;
  const nextIndex = Math.max(0, Math.min(USER_DASHBOARD_PLANNER_PRIORITIES.length - 1, (currentIndex < 0 ? 1 : currentIndex) + direction));
  const next = USER_DASHBOARD_PLANNER_PRIORITIES[nextIndex] || USER_DASHBOARD_PLANNER_PRIORITIES[1];
  if (next.value === currentValue) {
    return;
  }
  if (priorityControl.dataset.dashboardPlannerPriorityMode === "create") {
    updatePlannerDashboardPrioritySelectorDom(priorityControl, next.value);
    return;
  }
  updatePlannerDashboardTaskPriority(priorityControl.dataset.dashboardPlannerPriorityTask || "", next.value);
}

function userDashboardQuarterHourCeil(date) {
  const next = new Date(date);
  next.setSeconds(0, 0);
  const minutes = next.getMinutes();
  const remainder = minutes % 15;
  if (remainder) {
    next.setMinutes(minutes + (15 - remainder), 0, 0);
  }
  return next;
}

function userDashboardQuarterHourFloor(date) {
  const next = new Date(date);
  next.setSeconds(0, 0);
  next.setMinutes(next.getMinutes() - (next.getMinutes() % 15), 0, 0);
  return next;
}

function userDashboardDateAtMinutes(day, minutes) {
  const value = userDashboardStartOfDay(day);
  value.setMinutes(minutes, 0, 0);
  return value;
}

function userDashboardPlannerTaskBusyIntervalsForDay(day, taskId) {
  const store = userDashboardPlannerStore();
  const meetings = Array.isArray(store.meetings) ? store.meetings : [];
  const timeOff = Array.isArray(store.timeOff) ? store.timeOff : [];
  const scheduledTasks = userDashboardPlannerScheduledTasks().filter(function(task) {
    return task && task.id !== taskId;
  });
  const range = { start: userDashboardStartOfDay(day), end: userDashboardAddDays(userDashboardStartOfDay(day), 1) };
  return userDashboardPlannerScheduleRows(meetings, timeOff, scheduledTasks, range, "all").filter(function(row) {
    return !row.allDay || row.type === "time-off";
  }).map(function(row) {
    return {
      start: row.allDay ? range.start.getTime() : row.startsAt,
      end: row.allDay ? range.end.getTime() : row.endsAt
    };
  }).filter(function(interval) {
    return interval.end > range.start.getTime() && interval.start < range.end.getTime();
  }).sort(function(left, right) {
    return left.start - right.start;
  });
}

function userDashboardPlannerTaskAdjacentSlot(task, direction, component) {
  if (!task || !task.id || !task.scheduledDate || /^\\d{4}-\\d{2}-\\d{2}$/.test(String(task.scheduledDate))) {
    return null;
  }
  const durationMinutes = userDashboardPlannerTaskDurationMinutes(task);
  const durationMs = durationMinutes * 60000;
  const start = userDashboardCalendarDateFromValue(task.scheduledDate);
  const end = new Date(start.getTime() + durationMs);
  const now = new Date();
  if (direction === "up" && now.getTime() >= start.getTime() && now.getTime() < end.getTime()) {
    return null;
  }
  const day = userDashboardStartOfDay(start);
  const workingHours = userDashboardWorkingHours(component);
  const workStart = userDashboardMinutesFromTime(workingHours.workStartTime, "09:00");
  const rawWorkEnd = userDashboardMinutesFromTime(workingHours.workEndTime, "17:00");
  const workEnd = rawWorkEnd > workStart ? rawWorkEnd : Math.min(24 * 60, workStart + 8 * 60);
  const windowStart = userDashboardDateAtMinutes(day, workStart).getTime();
  const windowEnd = userDashboardDateAtMinutes(day, workEnd).getTime();
  const busy = userDashboardPlannerTaskBusyIntervalsForDay(day, task.id);
  if (direction === "down") {
    let cursor = Math.max(end.getTime(), windowStart);
    if (userDashboardCalendarDateKey(now) === userDashboardCalendarDateKey(day)) {
      cursor = Math.max(cursor, userDashboardQuarterHourCeil(now).getTime());
    }
    cursor = userDashboardQuarterHourCeil(new Date(cursor)).getTime();
    for (let index = 0; index < busy.length; index += 1) {
      const interval = busy[index];
      if (interval.end <= cursor) {
        continue;
      }
      if (interval.start - cursor >= durationMs && cursor + durationMs <= windowEnd) {
        return new Date(cursor);
      }
      if (interval.start <= cursor && interval.end > cursor) {
        cursor = userDashboardQuarterHourCeil(new Date(interval.end)).getTime();
      }
      if (cursor + durationMs > windowEnd) {
        return null;
      }
    }
    return cursor + durationMs <= windowEnd ? new Date(cursor) : null;
  }
  if (direction === "up") {
    if (now.getTime() >= start.getTime()) {
      return null;
    }
    let cursorEnd = Math.min(start.getTime(), windowEnd);
    cursorEnd = userDashboardQuarterHourFloor(new Date(cursorEnd)).getTime();
    for (let index = busy.length - 1; index >= 0; index -= 1) {
      const interval = busy[index];
      if (interval.start >= cursorEnd) {
        continue;
      }
      const intervalEnd = Math.min(interval.end, cursorEnd);
      if (cursorEnd - intervalEnd >= durationMs) {
        return new Date(cursorEnd - durationMs);
      }
      if (intervalEnd > windowStart) {
        cursorEnd = userDashboardQuarterHourFloor(new Date(Math.max(windowStart, interval.start))).getTime();
      }
      if (cursorEnd - durationMs < windowStart) {
        return null;
      }
    }
    return cursorEnd - durationMs >= windowStart ? new Date(cursorEnd - durationMs) : null;
  }
  return null;
}

function userDashboardPlannerTaskFirstOpenSlotOnDay(task, day, component) {
  const durationMinutes = userDashboardPlannerTaskDurationMinutes(task);
  const durationMs = durationMinutes * 60000;
  const workingHours = userDashboardWorkingHours(component);
  const workStart = userDashboardMinutesFromTime(workingHours.workStartTime, "09:00");
  const rawWorkEnd = userDashboardMinutesFromTime(workingHours.workEndTime, "17:00");
  const workEnd = rawWorkEnd > workStart ? rawWorkEnd : Math.min(24 * 60, workStart + 8 * 60);
  let cursor = userDashboardDateAtMinutes(day, workStart).getTime();
  const windowEnd = userDashboardDateAtMinutes(day, workEnd).getTime();
  const busy = userDashboardPlannerTaskBusyIntervalsForDay(day, task && task.id || "");
  for (let index = 0; index < busy.length; index += 1) {
    const interval = busy[index];
    if (interval.end <= cursor) {
      continue;
    }
    if (interval.start - cursor >= durationMs && cursor + durationMs <= windowEnd) {
      return new Date(cursor);
    }
    if (interval.start <= cursor && interval.end > cursor) {
      cursor = userDashboardQuarterHourCeil(new Date(interval.end)).getTime();
    }
    if (cursor + durationMs > windowEnd) {
      return null;
    }
  }
  return cursor + durationMs <= windowEnd ? new Date(cursor) : null;
}

function schedulePlannerDashboardTaskAt(taskId, slot, errorMessage) {
  const store = userDashboardPlannerStore();
  if (!taskId || !slot) {
    store.error = errorMessage || "No open planner task slot found.";
    renderUserDashboard();
    return;
  }
  store.error = "";
  shellRequest("/planner/tasks/" + encodeURIComponent(taskId) + "/schedule", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ date: slot.toISOString() })
  }).then(function() {
    reloadUserDashboardPlannerAndCalendarData();
  }).catch(function(error) {
    store.error = error.message || "Unable to reschedule planner task.";
    renderUserDashboard();
  });
}

function reschedulePlannerDashboardTimedTask(taskId, direction, component) {
  const task = userDashboardFindPlannerTask(taskId);
  if (!task || !task.id) {
    return;
  }
  if (direction === "tomorrow") {
    const tomorrow = userDashboardAddDays(userDashboardStartOfDay(new Date()), 1);
    schedulePlannerDashboardTaskAt(taskId, userDashboardPlannerTaskFirstOpenSlotOnDay(task, tomorrow, component), "No open slot found tomorrow.");
    return;
  }
  if (direction === "clear") {
    schedulePlannerDashboardTask(taskId, "clear");
    return;
  }
  if (direction === "up" || direction === "down") {
    schedulePlannerDashboardTaskAt(taskId, userDashboardPlannerTaskAdjacentSlot(task, direction, component), direction === "up" ? "No earlier open slot found today." : "No later open slot found today.");
  }
}

function schedulePlannerDashboardTask(taskId, preset) {
  if (!taskId || ["today", "tomorrow", "next-week", "clear", "smart", "smart-before-next-meeting"].indexOf(preset) < 0) {
    return;
  }
  const task = userDashboardFindPlannerTask(taskId);
  const durationMinutes = userDashboardPlannerTaskDurationMinutes(task);
  const smartBeforeMeeting = preset === "smart-before-next-meeting";
  const store = userDashboardPlannerStore();
  store.error = "";
  shellRequest("/planner/tasks/" + encodeURIComponent(taskId) + "/schedule", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(preset === "smart" || smartBeforeMeeting
      ? { preset: "smart", placement: smartBeforeMeeting ? "before-next-meeting" : "open-slot", durationMinutes: durationMinutes }
      : { preset: preset })
  }).then(function() {
    reloadUserDashboardPlannerAndCalendarData();
  }).catch(function(error) {
    store.error = error.message || "Unable to schedule planner task.";
    renderUserDashboard();
  });
}

function movePlannerDashboardTask(taskId, direction) {
  const store = userDashboardPlannerStore();
  const tasks = Array.isArray(store.tasks) ? store.tasks.slice() : [];
  const index = tasks.findIndex(function(task) { return task.id === taskId; });
  const nextIndex = direction === "up" ? index - 1 : index + 1;
  if (index < 0 || nextIndex < 0 || nextIndex >= tasks.length) {
    return;
  }
  const moved = tasks[index];
  tasks[index] = tasks[nextIndex];
  tasks[nextIndex] = moved;
  store.tasks = tasks;
  renderUserDashboard();
  shellRequest("/planner/tasks/reorder", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ taskIds: tasks.map(function(task) { return task.id; }).filter(Boolean) })
  }).then(function(result) {
    store.tasks = Array.isArray(result) ? result : tasks;
    store.loadedAt = "";
    loadUserDashboardPlannerData(true);
  }).catch(function(error) {
    store.error = error.message || "Unable to reorder planner tasks.";
    renderUserDashboard();
  });
}

`;
