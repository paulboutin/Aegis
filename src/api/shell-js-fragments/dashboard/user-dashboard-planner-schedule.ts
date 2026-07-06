export const SHELL_USER_DASHBOARD_PLANNER_SCHEDULE_JS = `
function userDashboardPlannerScheduleHtml(component) {
  const store = userDashboardPlannerStore();
  const meetings = Array.isArray(store.meetings) ? store.meetings : [];
  const timeOff = Array.isArray(store.timeOff) ? store.timeOff : [];
  const scheduledTasks = userDashboardPlannerScheduledTasks();
  const range = userDashboardPlannerScheduleRange(component);
  const typeFilter = userDashboardPlannerScheduleTypeFilter(component);
  const rows = userDashboardPlannerScheduleRows(meetings, timeOff, scheduledTasks, range, typeFilter);
  return "<div class='user-dashboard-planner-shell planner-schedule-shell'>" +
    userDashboardPlannerScheduleToolbarHtml(component, rows, meetings.length, timeOff.length, scheduledTasks.length, range, typeFilter) +
    userDashboardPlannerStatusHtml(store) +
    userDashboardPlannerScheduleTimelineHtml(component, rows, range, store) +
  "</div>";
}

function userDashboardPlannerScheduledTasks() {
  const store = userDashboardPlannerStore();
  const tasks = Array.isArray(store.calendarTasks) ? store.calendarTasks : Array.isArray(store.tasks) ? store.tasks : [];
  return tasks.filter(function(task) {
    return (!task.state || task.state === "open") && Boolean(task.scheduledDate);
  });
}

function userDashboardPlannerScheduleToolbarHtml(component, rows, meetingCount, timeOffCount, taskCount, range, typeFilter) {
  return "<header class='user-dashboard-planner-toolbar planner-schedule-toolbar'>" +
    "<div class='planner-schedule-summary'>" +
      "<div class='planner-schedule-navline'><b>" + escapeHtml(userDashboardPlannerScheduleRangeLabel(range)) + "</b>" + userDashboardPlannerScheduleControlsHtml(component) + "</div>" +
      "<small>" + escapeHtml(rows.length + " items · " + meetingCount + " meetings · " + timeOffCount + " time off · " + taskCount + " tasks" + (typeFilter === "all" ? "" : " · " + titleCase(typeFilter.replace(/-/g, " ")))) + "</small>" +
    "</div>" +
  "</header>";
}

function userDashboardPlannerScheduleControlsHtml(component) {
  return "<div class='planner-schedule-controls' aria-label='Schedule controls'>" +
    "<button class='quiet-button' type='button' data-dashboard-planner-schedule-nav='today' aria-label='Show today'>Today</button>" +
    "<button class='panel-icon' type='button' data-dashboard-planner-schedule-nav='previous' aria-label='Previous schedule window' title='Previous'><i class='fa-solid fa-chevron-left' aria-hidden='true'></i></button>" +
    "<button class='panel-icon' type='button' data-dashboard-planner-schedule-nav='next' aria-label='Next schedule window' title='Next'><i class='fa-solid fa-chevron-right' aria-hidden='true'></i></button>" +
    "<select data-dashboard-planner-schedule-field='scheduleRangeDays' aria-label='Schedule duration'>" +
      userDashboardOptionHtml("7", "7 days", String(userDashboardPlannerScheduleRangeDays(component))) +
      userDashboardOptionHtml("14", "14 days", String(userDashboardPlannerScheduleRangeDays(component))) +
      userDashboardOptionHtml("30", "30 days", String(userDashboardPlannerScheduleRangeDays(component))) +
      userDashboardOptionHtml("90", "90 days", String(userDashboardPlannerScheduleRangeDays(component))) +
    "</select>" +
  "</div>";
}

function userDashboardPlannerScheduleTimelineHtml(component, rows, range, store) {
  const todayKey = userDashboardCalendarDateKey(new Date());
  if (!rows.length && store.pending) {
    return userDashboardEmptyHtml(store.pending ? "Loading planner schedule." : "No planner events in this window.");
  }
  if (!rows.length && (todayKey < userDashboardCalendarDateKey(range.start) || todayKey >= userDashboardCalendarDateKey(range.end))) {
    return userDashboardEmptyHtml("No planner events in this window.");
  }
  const groups = rows.reduce(function(map, row) {
    const key = userDashboardCalendarDateKey(row.day);
    map[key] = map[key] || { day: row.day, rows: [] };
    map[key].rows.push(row);
    return map;
  }, {});
  const sections = [];
  for (let day = new Date(range.start); day < range.end; day = userDashboardAddDays(day, 1)) {
    const key = userDashboardCalendarDateKey(day);
    const group = groups[key];
    if (!group && key !== todayKey) {
      continue;
    }
    sections.push(userDashboardPlannerScheduleDayHtml(component, group || { day, rows: [] }, range));
  }
  const focusHour = String(new Date().getHours() + new Date().getMinutes() / 60);
  const focusScale = userDashboardCalendarTimeScale(component, []);
  return "<div class='planner-schedule-timeline' data-dashboard-calendar-scroll-key='" + escapeAttr(userDashboardPlannerScheduleScrollKey(component)) + "' data-dashboard-calendar-focus-now='true' data-dashboard-calendar-prefer-focus='true' data-dashboard-calendar-focus-selector='.planner-schedule-day.today .planner-schedule-now-line.timed' data-dashboard-calendar-focus-fallback-selector='.planner-schedule-day.today header' data-dashboard-calendar-focus-hour='" + escapeAttr(focusHour) + "' data-dashboard-calendar-scale-start='" + escapeAttr(String(focusScale.startMinutes)) + "' data-dashboard-calendar-scale-end='" + escapeAttr(String(focusScale.endMinutes)) + "'>" + sections.join("") + "</div>";
}

function userDashboardPlannerScheduleDayHtml(component, group, range) {
  const now = new Date();
  const todayKey = userDashboardCalendarDateKey(now);
  const dayKey = userDashboardCalendarDateKey(group.day);
  const rows = group.rows || [];
  const allDayRows = rows.filter(function(row) { return row.allDay; });
  const timedRows = rows.filter(function(row) { return !row.allDay; });
  const timedItems = timedRows.map(function(row) {
    const artifact = row.artifact || {};
    const taskId = row.type === "task" && artifact.task && artifact.task.id ? artifact.task.id : "";
    return {
      __calendarKind: "planner",
      accountId: artifact.accountId || "",
      accountLabel: artifact.accountEmail || userDashboardPlannerAccountLabel(artifact),
      kind: row.type === "task" ? "planner-task" : row.type,
      plannerArtifactId: row.type === "task" ? "" : artifact.id || "",
      start: new Date(row.startsAt).toISOString(),
      end: new Date(row.endsAt).toISOString(),
      summary: row.artifact.title || row.label,
      itemType: row.type,
      detail: row.timeLabel,
      location: row.artifact.sourceData && typeof row.artifact.sourceData.location === "string" ? row.artifact.sourceData.location : "",
      priority: artifact.priority || "",
      plannerTaskId: taskId,
      plannerTaskCanMoveUp: taskId ? Boolean(userDashboardPlannerTaskAdjacentSlot(artifact.task, "up", component)) : true,
      plannerTaskCanMoveDown: taskId ? Boolean(userDashboardPlannerTaskAdjacentSlot(artifact.task, "down", component)) : true
    };
  });
  const createDraftItem = userDashboardCalendarCreateDraftItem(component, group.day);
  const visibleTimedItems = createDraftItem ? timedItems.concat([createDraftItem]) : timedItems;
  const scale = userDashboardCalendarTimeScale(component, visibleTimedItems);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const nowLine = dayKey === todayKey && now >= range.start && now < range.end && nowMinutes >= scale.startMinutes && nowMinutes <= scale.endMinutes
    ? "<div class='planner-schedule-now-line timed' style='--schedule-now-top:" + escapeAttr(String(userDashboardCalendarMinutePercentForScale(nowMinutes, scale))) + "%;' aria-hidden='true'></div>"
    : "";
  const labels = userDashboardCalendarTimeLabelsHtml(scale);
  return "<section class='planner-schedule-day" + (dayKey === todayKey ? " today" : "") + "' data-dashboard-planner-schedule-day='" + escapeAttr(dayKey) + "'>" +
    "<header><b>" + escapeHtml(userDashboardPlannerScheduleDayNumber(group.day)) + "</b><span>" + escapeHtml(userDashboardPlannerScheduleDayLabel(group.day)) + "</span></header>" +
    "<div class='planner-schedule-day-events'>" +
      (allDayRows.length ? "<div class='planner-schedule-all-day'>" + allDayRows.map(userDashboardPlannerScheduleRowHtml).join("") + "</div>" : "") +
      "<div class='planner-schedule-time-grid' style='--calendar-scale-hours:" + escapeAttr(String((scale.endMinutes - scale.startMinutes) / 60)) + ";'>" +
        "<div class='user-dashboard-calendar-time-labels'>" + labels + "</div>" +
        "<div class='planner-schedule-day-lane' data-dashboard-calendar-create-lane data-dashboard-component-id='" + escapeAttr(component.id || "") + "' data-dashboard-calendar-create-day='" + escapeAttr(dayKey) + "' data-dashboard-calendar-scale-start='" + escapeAttr(String(scale.startMinutes)) + "' data-dashboard-calendar-scale-end='" + escapeAttr(String(scale.endMinutes)) + "'>" + userDashboardCalendarWorkHoursHtml(scale) + userDashboardCalendarTimedItemsHtml(visibleTimedItems, group.day, "daily", scale) + nowLine + "</div>" +
      "</div>" +
      (!rows.length && dayKey === todayKey ? "<div class='planner-schedule-open'>No events remaining today.</div>" : "") +
    "</div>" +
  "</section>";
}

function userDashboardPlannerScheduleScrollKey(component) {
  return "planner-schedule:" + (component && component.id || "default");
}

function userDashboardPlannerScheduleRowHtml(row) {
  const artifact = row.artifact;
  const sourceData = artifact.sourceData || {};
  const accountColor = userDashboardCalendarAccountColor(artifact.accountId || "");
  const meta = [
    row.timeLabel,
    typeof sourceData.location === "string" ? sourceData.location : "",
    plannerPriorityLabel(artifact.priority)
  ].filter(Boolean).join(" · ");
  const title = artifact.title || row.label;
  const titleHtml = artifact.id && row.type !== "task"
    ? "<button class='planner-schedule-event-title' type='button' data-dashboard-planner-open-artifact='" + escapeAttr(artifact.id || "") + "'><span class='user-dashboard-calendar-account-dot' aria-hidden='true'></span><span>" + escapeHtml(title) + "</span></button>"
    : "<b><span class='user-dashboard-calendar-account-dot' aria-hidden='true'></span><span>" + escapeHtml(title) + "</span></b>";
  return "<article class='" + escapeAttr(row.past ? "past" : row.current ? "current" : "") + "' style='--account-color:" + escapeAttr(accountColor) + ";'>" +
    "<span><i class='" + escapeAttr(userDashboardPlannerScheduleTypeIcon(row.type)) + "' aria-hidden='true'></i></span>" +
    "<div>" + titleHtml + "<small>" + escapeHtml(meta) + "</small></div>" +
    "<em class='planner-state-chip " + escapeAttr(row.type) + "'>" + escapeHtml(row.label) + "</em>" +
  "</article>";
}

function userDashboardPlannerScheduleRows(meetings, timeOff, scheduledTasks, range, typeFilter) {
  return meetings.map(function(artifact) {
    return Object.assign({ plannerScheduleKind: "meeting" }, artifact);
  }).concat(timeOff.map(function(artifact) {
    return Object.assign({ plannerScheduleKind: "time-off" }, artifact);
  })).concat(scheduledTasks.map(function(task) {
    return userDashboardPlannerScheduleTaskArtifact(task);
  })).map(function(artifact) {
    return userDashboardPlannerScheduleRowModel(artifact);
  }).filter(function(row) {
    return row && row.endsAt > range.start.getTime() && row.startsAt < range.end.getTime();
  }).filter(function(row) {
    return typeFilter === "all" || row.type === typeFilter;
  }).sort(function(left, right) {
    return left.startsAt - right.startsAt;
  });
}

function userDashboardPlannerScheduleTaskArtifact(task) {
  const scheduledDate = String(task && task.scheduledDate || "");
  const scheduledIsTimed = scheduledDate && !/^\\d{4}-\\d{2}-\\d{2}$/.test(scheduledDate);
  const durationMinutes = userDashboardPlannerTaskDurationMinutes(task);
  const start = scheduledDate;
  const end = scheduledIsTimed
    ? new Date(userDashboardCalendarDateFromValue(scheduledDate).getTime() + durationMinutes * 60000).toISOString()
    : scheduledDate;
  return {
    id: task.id || "",
    title: task.title || "Planner task",
    priority: task.priority || "medium",
    accountId: "",
    accountEmail: "",
    plannerScheduleKind: "task",
    sourceData: {
      startTime: start,
      endTime: end,
      allDay: !scheduledIsTimed,
      durationMinutes: durationMinutes,
      dueDate: task.dueDate || ""
    },
    metadata: task.metadata || {},
    task
  };
}

function userDashboardPlannerScheduleRowModel(artifact) {
  const startValue = userDashboardPlannerArtifactStart(artifact) || artifact.receivedAt || artifact.updatedAt || "";
  if (!startValue) {
    return null;
  }
  const endValue = userDashboardPlannerArtifactEnd(artifact) || startValue;
  const allDay = userDashboardPlannerArtifactAllDay(artifact);
  const start = userDashboardCalendarDateFromValue(startValue);
  const rawEnd = userDashboardCalendarDateFromValue(endValue);
  const end = rawEnd.getTime() > start.getTime()
    ? rawEnd
    : allDay ? userDashboardAddDays(start, 1) : new Date(start.getTime() + 60 * 60 * 1000);
  const now = new Date();
  const type = userDashboardPlannerScheduleType(artifact);
  return {
    artifact,
    type,
    label: userDashboardPlannerScheduleTypeLabel(type),
    startsAt: start.getTime(),
    endsAt: end.getTime(),
    day: userDashboardStartOfDay(start),
    allDay,
    timeLabel: userDashboardPlannerScheduleTimeLabel(start, end, allDay),
    past: end.getTime() <= now.getTime(),
    current: start.getTime() <= now.getTime() && end.getTime() > now.getTime()
  };
}

function userDashboardPlannerScheduleSortTime(artifact) {
  const sourceData = artifact && artifact.sourceData || {};
  const date = userDashboardCalendarDateFromValue(sourceData.startTime || artifact.receivedAt || artifact.updatedAt || Date.now());
  return date.getTime();
}

function userDashboardPlannerScheduleDateLabel(artifact) {
  const sourceData = artifact && artifact.sourceData || {};
  const startValue = sourceData.startTime || artifact.receivedAt || "";
  if (!startValue) {
    return "";
  }
  const endValue = sourceData.endTime || "";
  const allDay = sourceData.allDay === true || /^\\d{4}-\\d{2}-\\d{2}$/.test(String(startValue)) || /^\\d{4}-\\d{2}-\\d{2}$/.test(String(endValue));
  const start = userDashboardCalendarDateFromValue(startValue);
  const end = endValue ? userDashboardCalendarDateFromValue(endValue) : null;
  const startDate = userDashboardPlannerScheduleDateText(start);
  if (allDay) {
    if (end && userDashboardCalendarDateKey(end) !== userDashboardCalendarDateKey(start)) {
      return startDate + " - " + userDashboardPlannerScheduleDateText(userDashboardAddDays(end, -1)) + " all day";
    }
    return startDate + " all day";
  }
  const startTime = start.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const endTime = end && end.getTime() > start.getTime()
    ? end.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : "";
  return startDate + " " + startTime + (endTime ? "-" + endTime : "");
}

function userDashboardPlannerScheduleDateText(date) {
  const options = date.getFullYear() === new Date().getFullYear()
    ? { month: "short", day: "numeric" }
    : { month: "short", day: "numeric", year: "numeric" };
  return date.toLocaleDateString([], options);
}

function userDashboardPlannerScheduleRange(component) {
  const start = userDashboardPlannerScheduleStartDate(component);
  return {
    start,
    end: userDashboardAddDays(start, userDashboardPlannerScheduleRangeDays(component))
  };
}

function userDashboardPlannerScheduleStartDate(component) {
  const value = component && /^\\d{4}-\\d{2}-\\d{2}$/.test(String(component.scheduleStartDate || "")) ? component.scheduleStartDate : "";
  return value ? userDashboardCalendarDateFromValue(value) : userDashboardStartOfDay(new Date());
}

function userDashboardPlannerScheduleRangeDays(component) {
  const value = Number(component && component.scheduleRangeDays);
  return [7, 14, 30, 90].indexOf(value) >= 0 ? value : 30;
}

function userDashboardPlannerScheduleTypeFilter(component) {
  const value = String(component && component.scheduleType || "all");
  return ["all", "meeting", "appointment", "event", "task", "time-off", "holiday", "birthday"].indexOf(value) >= 0 ? value : "all";
}

function userDashboardPlannerScheduleRangeLabel(range) {
  const end = userDashboardAddDays(range.end, -1);
  return userDashboardPlannerScheduleDateText(range.start) + " - " + userDashboardPlannerScheduleDateText(end);
}

function userDashboardPlannerScheduleDayNumber(date) {
  return date.toLocaleDateString([], { day: "numeric" });
}

function userDashboardPlannerScheduleDayLabel(date) {
  const month = date.toLocaleDateString([], { month: "short" }).toUpperCase();
  const weekday = date.toLocaleDateString([], { weekday: "short" }).toUpperCase();
  return month + ", " + weekday;
}

function userDashboardPlannerScheduleTimeLabel(start, end, allDay) {
  if (allDay) {
    return "All day";
  }
  const startTime = start.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const endTime = end && end.getTime() > start.getTime()
    ? end.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : "";
  return startTime + (endTime ? " - " + endTime : "");
}

function userDashboardPlannerScheduleType(artifact) {
  const sourceData = artifact && artifact.sourceData || {};
  const classification = userDashboardPlannerArtifactClassification(artifact);
  const title = String(artifact && artifact.title || "").toLowerCase();
  const eventType = String(sourceData.eventType || "").toLowerCase();
  if (artifact && artifact.plannerScheduleKind === "task") {
    return "task";
  }
  if (classification === "appointment") {
    return "appointment";
  }
  if (classification === "event") {
    return "event";
  }
  if (classification === "vacation") {
    return "time-off";
  }
  if (eventType === "birthday" || /\\bbirthday\\b/.test(title)) {
    return "birthday";
  }
  if (/\\bholiday\\b/.test(title) || /holiday/.test(String(sourceData.calendarId || "").toLowerCase())) {
    return "holiday";
  }
  if (eventType === "outofoffice" || /\\b(ooo|out of office|pto|vacation|time off)\\b/.test(title)) {
    return "time-off";
  }
  if (/\\b(appointment|dentist|doctor|cleaning|grooming|reservation|hotel)\\b/.test(title)) {
    return "appointment";
  }
  if (artifact && artifact.plannerScheduleKind === "time-off") {
    return "time-off";
  }
  return "meeting";
}

function userDashboardPlannerScheduleTypeLabel(type) {
  if (type === "task") {
    return "Task";
  }
  if (type === "time-off") {
    return "Time off";
  }
  if (type === "birthday") {
    return "Birthday";
  }
  if (type === "holiday") {
    return "Holiday";
  }
  if (type === "appointment") {
    return "Appointment";
  }
  if (type === "event") {
    return "Event";
  }
  return "Meeting";
}

function userDashboardPlannerScheduleTypeIcon(type) {
  if (type === "task") {
    return "fa-solid fa-list-check";
  }
  if (type === "time-off") {
    return "fa-solid fa-plane-departure";
  }
  if (type === "birthday") {
    return "fa-solid fa-cake-candles";
  }
  if (type === "holiday") {
    return "fa-regular fa-calendar-days";
  }
  if (type === "appointment") {
    return "fa-regular fa-calendar-check";
  }
  if (type === "event") {
    return "fa-regular fa-calendar-days";
  }
  return "fa-regular fa-calendar";
}

`;
