export const SHELL_USER_DASHBOARD_CALENDAR_JS = `
function userDashboardCalendarHtml(component) {
  const accounts = userDashboardConnectorAccounts("google-calendar", { includeUnavailable: true });
  const view = userDashboardCalendarViewMode(component);
  component.viewMode = view;
  const cache = userDashboardCalendarCacheEntry(component);
  const events = cache.value && Array.isArray(cache.value.events) ? cache.value.events : [];
  const overlays = [];
  const errors = cache.value && Array.isArray(cache.value.errors) ? cache.value.errors : [];
  return "<div class='user-dashboard-calendar-shell " + escapeAttr(view) + "'>" +
    userDashboardCalendarToolbarHtml(cache.windowRange, events, overlays, cache.pending, view) +
    userDashboardCalendarStatusHtml(accounts, cache, errors) +
    userDashboardCalendarEventsHtml(component, view, cache.windowRange, events, overlays) +
  "</div>";
}

function userDashboardCalendarViewMode(component) {
  return component && component.viewMode === "month" ? "month" : "week";
}

function userDashboardCalendarToolbarHtml(windowRange, events, overlays, pending, view) {
  return "<header class='user-dashboard-calendar-toolbar'>" +
    "<div class='user-dashboard-calendar-heading'>" +
      "<div class='user-dashboard-calendar-navline'>" +
        "<b>" + escapeHtml(windowRange.label) + "</b>" +
        "<div class='user-dashboard-calendar-controls' aria-label='Calendar navigation'>" +
          "<button class='quiet-button' type='button' data-dashboard-calendar-nav='today' aria-label='Show today'>Today</button>" +
          "<button class='panel-icon' type='button' data-dashboard-calendar-nav='previous' aria-label='Previous calendar window' title='Previous'><i class='fa-solid fa-chevron-left' aria-hidden='true'></i></button>" +
          "<button class='panel-icon' type='button' data-dashboard-calendar-nav='next' aria-label='Next calendar window' title='Next'><i class='fa-solid fa-chevron-right' aria-hidden='true'></i></button>" +
          "<select data-dashboard-calendar-view aria-label='Calendar view'>" +
            userDashboardOptionHtml("week", "Week", view || "week") +
            userDashboardOptionHtml("month", "Month", view || "week") +
          "</select>" +
        "</div>" +
      "</div>" +
      "<small>" + escapeHtml(userDashboardCalendarCountLabel(events, overlays, pending)) + "</small>" +
    "</div>" +
  "</header>";
}

function userDashboardCalendarCountLabel(events, overlays, pending) {
  const eventLabel = events.length ? String(events.length) + " events" : pending ? "Loading" : "No events";
  const overlayLabel = overlays.length ? String(overlays.length) + " planner" : "";
  return [eventLabel, overlayLabel].filter(Boolean).join(" · ");
}

function userDashboardCalendarStatusHtml(accounts, cache, errors) {
  if (!accounts.length) {
    return userDashboardCalendarAccountNoticeHtml(
      "No Google Calendar accounts found.",
      "Connect Google Calendar to load live events.",
      []
    );
  }
  if (!cache.accounts.length) {
    const expired = accounts.filter(function(account) {
      return account && account.status && account.status !== "connected";
    });
    const detail = expired.length === accounts.length
      ? "All Google Calendar accounts are expired. Reconnect Google Calendar to load live events."
      : "Select a connected Google Calendar account in component settings.";
    return userDashboardCalendarAccountNoticeHtml(
      "No connected Google Calendar account.",
      detail,
      expired
    );
  }
  if (cache.pending && !cache.value) {
    return "<div class='user-dashboard-calendar-status'><i class='fa-solid fa-rotate' aria-hidden='true'></i><span>Loading calendar events...</span></div>";
  }
  if (errors.length) {
    return "<div class='user-dashboard-calendar-status warning'><i class='fa-solid fa-triangle-exclamation' aria-hidden='true'></i><span>" + escapeHtml(errors[0].message || "Unable to load some calendar events.") + "</span></div>";
  }
  return "<div class='user-dashboard-calendar-status-slot' aria-hidden='true'></div>";
}

function userDashboardCalendarAccountNoticeHtml(title, detail, expiredAccounts) {
  const expired = userDashboardExpiredConnectorAccounts("google-calendar", expiredAccounts);
  const actions = expired.length
    ? userDashboardReconnectAccountListHtml("google-calendar", expired, "Google Calendar")
    : "<button class='settings-secondary-button' type='button' data-dashboard-connect-calendar><i class='fa-solid fa-plug' aria-hidden='true'></i> Connect</button>";
  return "<div class='user-dashboard-feature-shell'>" +
    "<span><i class='fa-regular fa-calendar-xmark' aria-hidden='true'></i></span>" +
    "<b>" + escapeHtml(title) + "</b>" +
    "<p>" + escapeHtml(detail) + "</p>" +
    actions +
  "</div>";
}

function userDashboardCalendarEventsHtml(component, view, windowRange, events, overlays) {
  if (view === "month") {
    return userDashboardCalendarMonthHtml(component, windowRange, events, overlays);
  }
  return userDashboardCalendarWeekHtml(component, windowRange, events, overlays);
}

function userDashboardCalendarMergedItems(events, overlays) {
  return events.map(function(event) {
    return { kind: "event", value: event };
  }).concat(overlays.map(function(item) {
    return { kind: "planner", value: item };
  })).sort(function(left, right) {
    return userDashboardCalendarDateFromValue(left.value.start || Date.now()).getTime() - userDashboardCalendarDateFromValue(right.value.start || Date.now()).getTime();
  });
}

function userDashboardCalendarItemsByDay(items, windowRange) {
  const events = items.map(function(item) {
    return Object.assign({}, item.value, { __calendarKind: item.kind });
  });
  return userDashboardCalendarEventsByDay(events, windowRange);
}

function userDashboardCalendarCreateDraftSource() {
  const store = userDashboardPlannerStore();
  return store.calendarCreateDraft || store.calendarCreateOverlay || null;
}

function userDashboardCalendarCreateDraftItem(component, day) {
  const draft = userDashboardCalendarCreateDraftSource();
  if (!draft || draft.allDay) {
    return null;
  }
  if (draft.componentId && component && component.id && draft.componentId !== component.id) {
    return null;
  }
  const start = userDashboardCalendarDateFromValue(draft.start || "");
  if (userDashboardCalendarDateKey(start) !== userDashboardCalendarDateKey(day)) {
    return null;
  }
  return {
    __calendarKind: "planner",
    __calendarCreateDraft: true,
    kind: "calendar-create-draft",
    itemType: draft.itemType || "event",
    start: draft.start || "",
    end: draft.end || draft.start || "",
    summary: draft.title || "(New event)",
    accountId: draft.accountId || "",
    accountLabel: "Draft",
    location: draft.location || "",
    detail: "Draft"
  };
}

function userDashboardCalendarCompactPillHtml(item, options) {
  const kind = item.__calendarKind === "planner" ? "planner-overlay " + escapeAttr(item.kind || "planner") : "";
  const spanClass = item.__calendarSpan && item.__calendarSpan !== "single" ? " multi-day span-" + escapeAttr(item.__calendarSpan) : "";
  const typeClass = " calendar-" + escapeAttr(userDashboardCalendarEventKind(item));
  const showTime = !options || options.showTime !== false;
  const accountColor = userDashboardCalendarAccountColor(item.accountId || "");
  const artifactId = userDashboardCalendarItemPlannerArtifactId(item);
  const fallbackArtifactId = userDashboardCalendarItemPlannerArtifactFallbackId(item);
  const tag = artifactId ? "button" : "span";
  const actionAttrs = artifactId ? " type='button' data-dashboard-planner-open-artifact='" + escapeAttr(artifactId) + "'" + (fallbackArtifactId ? " data-dashboard-planner-open-artifact-fallback='" + escapeAttr(fallbackArtifactId) + "'" : "") : " tabindex='0'";
  return "<" + tag + " class='user-dashboard-calendar-event-pill " + kind + spanClass + typeClass + "' " + actionAttrs + " data-dashboard-calendar-tooltip='" + escapeAttr(userDashboardCalendarEventTooltip(item)) + "' style='--account-color:" + escapeAttr(accountColor) + ";'>" +
    "<span class='user-dashboard-calendar-account-dot' aria-hidden='true'></span>" +
    (showTime ? "<em>" + escapeHtml(userDashboardCalendarEventTimeLabel(item)) + "</em>" : "") +
    "<span>" + escapeHtml(item.summary || "(No title)") + "</span>" +
  "</" + tag + ">";
}

function userDashboardCalendarItemPlannerArtifactId(item) {
  if (!item) {
    return "";
  }
  if (typeof item.plannerArtifactId === "string" && item.plannerArtifactId) {
    return item.plannerArtifactId;
  }
  if (item.__calendarKind === "planner" && item.kind === "planner-time-off" && typeof item.plannerId === "string") {
    return item.plannerId;
  }
  return "";
}

function userDashboardCalendarItemPlannerArtifactFallbackId(item) {
  if (!item || typeof item.plannerArtifactFallbackId !== "string" || !item.plannerArtifactFallbackId) {
    return "";
  }
  return item.plannerArtifactFallbackId === item.plannerArtifactId ? "" : item.plannerArtifactFallbackId;
}

function userDashboardCalendarEventTooltip(item) {
  const kind = userDashboardCalendarEventKind(item);
  const details = [
    item && item.summary || "(No title)",
    userDashboardCalendarEventTimeLabel(item || {}),
    item && (item.accountLabel || userDashboardCalendarAccountLabel(item.accountId || "")) || "",
    kind === "time-off" ? "Time off" : titleCase(kind.replace(/-/g, " ")),
    item && item.location || "",
    item && item.detail || ""
  ].filter(Boolean);
  return details.join("\\n");
}

function userDashboardCalendarEventKind(item) {
  if (item && item.__calendarKind === "planner") {
    if (item.itemType === "appointment") {
      return "appointment";
    }
    if (item.itemType === "event") {
      return "event";
    }
    if (item.kind === "planner-time-off") {
      return "time-off";
    }
    if (item.kind === "planner-task") {
      return "task";
    }
    if (item.kind === "planner-conflict") {
      return "conflict";
    }
  }
  const title = String(item && item.summary || "").toLowerCase();
  if (/\\bbirthday\\b/.test(title)) {
    return "birthday";
  }
  if (/\\b(memorial day|labor day|flag day|juneteenth|father's day|mother's day|independence day|thanksgiving|christmas|new year's day|veterans day|presidents'? day|martin luther king|mlk day|columbus day|halloween|easter)\\b/.test(title)) {
    return "holiday";
  }
  if (/\\b(ooo|out of office|pto|vacation|time off)\\b/.test(title)) {
    return "time-off";
  }
  if (/\\b(appointment|dentist|doctor|cleaning|grooming|reservation|hotel)\\b/.test(title)) {
    return "appointment";
  }
  return "meeting";
}

function userDashboardCalendarHourLabel(hour) {
  const date = new Date(2026, 0, 1, hour, 0, 0);
  return date.toLocaleTimeString([], { hour: "numeric" }).replace(/\\s/g, "");
}

function userDashboardCalendarDayHeadHtml(day) {
  return "<span><em>" + escapeHtml(day.toLocaleDateString([], { weekday: "short" })) + "</em><b>" + escapeHtml(day.toLocaleDateString([], { day: "numeric" })) + "</b></span>";
}

function userDashboardCalendarDayCellItemsHtml(items, limit, options) {
  const visible = items.slice(0, limit);
  const hidden = Math.max(0, items.length - visible.length);
  return visible.map(function(item) {
    return userDashboardCalendarCompactPillHtml(item, options);
  }).join("") + (hidden ? "<small>+" + escapeHtml(String(hidden)) + " more</small>" : "");
}

function userDashboardCalendarDayCellClass(day, visibleMonth) {
  const today = userDashboardCalendarDateKey(new Date()) === userDashboardCalendarDateKey(day) ? " today" : "";
  const outside = typeof visibleMonth === "number" && day.getMonth() !== visibleMonth ? " outside" : "";
  return outside + today;
}

function userDashboardCalendarListHtml(events, overlays) {
  if (!events.length && !overlays.length) {
    return userDashboardEmptyHtml("No events in this window.");
  }
  return "<div class='user-dashboard-calendar-event-list'>" + userDashboardCalendarAgendaItems(events, overlays).map(function(item) {
    return item.kind === "event" ? userDashboardCalendarEventCardHtml(item.value) : userDashboardCalendarPlannerOverlayCardHtml(item.value);
  }).join("") + "</div>";
}

function userDashboardCalendarWeekHtml(component, windowRange, events, overlays) {
  const start = new Date(windowRange.timeMin);
  const days = Array.from({ length: 7 }, function(_item, index) { return userDashboardAddDays(start, index); }).filter(function(day) {
    return userDashboardCalendarDayIsVisible(day, component);
  });
  const itemsByDay = userDashboardCalendarItemsByDay(userDashboardCalendarMergedItems(events, overlays), windowRange);
  const now = new Date();
  const todayKey = userDashboardCalendarDateKey(now);
  const todayIndex = days.findIndex(function(day) {
    return userDashboardCalendarDateKey(day) === todayKey;
  });
  const allTimedItems = days.reduce(function(list, day) {
    const key = userDashboardCalendarDateKey(day);
    const createDraftItem = userDashboardCalendarCreateDraftItem(component, day);
    return list.concat((itemsByDay[key] || []).filter(function(item) { return !item.allDay; })).concat(createDraftItem ? [createDraftItem] : []);
  }, []);
  const scale = userDashboardCalendarTimeScale(component, allTimedItems);
  const header = "<div class='user-dashboard-calendar-week-head user-dashboard-calendar-table-row' style='--calendar-visible-days:" + escapeAttr(String(days.length || 1)) + ";'><span></span>" +
    days.map(function(day) {
      return "<div class='user-dashboard-calendar-day-head" + escapeAttr(userDashboardCalendarDayCellClass(day)) + "'>" + userDashboardCalendarDayHeadHtml(day) + "</div>";
    }).join("") +
  "</div>";
  const allDay = "<div class='user-dashboard-calendar-all-day-row user-dashboard-calendar-table-row' style='--calendar-visible-days:" + escapeAttr(String(days.length || 1)) + ";'><span>All day</span>" +
    days.map(function(day) {
      const key = userDashboardCalendarDateKey(day);
      const items = (itemsByDay[key] || []).filter(function(item) { return item.allDay; });
      return "<div>" + (items.length ? userDashboardCalendarDayCellItemsHtml(items, 2, { showTime: false }) : "") + "</div>";
    }).join("") +
  "</div>";
  const labels = userDashboardCalendarTimeLabelsHtml(scale);
  const lanes = days.map(function(day, dayIndex) {
    const key = userDashboardCalendarDateKey(day);
    const createDraftItem = userDashboardCalendarCreateDraftItem(component, day);
    const items = (itemsByDay[key] || []).filter(function(item) { return !item.allDay; }).concat(createDraftItem ? [createDraftItem] : []);
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const nowLine = todayIndex === dayIndex && nowMinutes >= scale.startMinutes && nowMinutes <= scale.endMinutes
      ? "<div class='user-dashboard-calendar-now-line timed' style='--calendar-now-top:" + escapeAttr(String(userDashboardCalendarMinutePercentForScale(nowMinutes, scale))) + "%;' aria-hidden='true'></div>"
      : "";
    return "<div class='user-dashboard-calendar-day-lane' data-dashboard-calendar-create-lane data-dashboard-component-id='" + escapeAttr(component.id || "") + "' data-dashboard-calendar-create-day='" + escapeAttr(key) + "' data-dashboard-calendar-scale-start='" + escapeAttr(String(scale.startMinutes)) + "' data-dashboard-calendar-scale-end='" + escapeAttr(String(scale.endMinutes)) + "'>" + userDashboardCalendarWorkHoursHtml(scale) + userDashboardCalendarTimedItemsHtml(items, day, "week", scale) + nowLine + "</div>";
  }).join("");
  const scrollKey = "calendar:" + (component && component.id || windowRange.label || "week");
  const focusNow = todayIndex >= 0 ? "true" : "false";
  const focusHour = todayIndex >= 0 ? String(now.getHours() + now.getMinutes() / 60) : String(scale.workStartMinutes / 60);
  return "<div class='user-dashboard-calendar-table week'>" + header + allDay +
    "<div class='user-dashboard-calendar-time-scroll' data-dashboard-calendar-scroll-key='" + escapeAttr(scrollKey) + "' data-dashboard-calendar-focus-now='" + escapeAttr(focusNow) + "' data-dashboard-calendar-focus-hour='" + escapeAttr(focusHour) + "' data-dashboard-calendar-scale-start='" + escapeAttr(String(scale.startMinutes)) + "' data-dashboard-calendar-scale-end='" + escapeAttr(String(scale.endMinutes)) + "'>" +
      "<div class='user-dashboard-calendar-week-timed-grid' style='--calendar-visible-days:" + escapeAttr(String(days.length || 1)) + ";--calendar-scale-hours:" + escapeAttr(String((scale.endMinutes - scale.startMinutes) / 60)) + ";'>" +
        "<div class='user-dashboard-calendar-time-labels'>" + labels + "</div>" +
        lanes +
      "</div>" +
    "</div>" +
  "</div>";
}

function userDashboardCalendarTimedItemsHtml(items, day, density, scale) {
  const layouts = userDashboardCalendarTimedItemLayouts(items, day, scale);
  return layouts.map(function(layout) {
    const item = layout.item;
    const kind = item.__calendarKind === "planner" ? "planner-overlay " + escapeAttr(item.kind || "planner") : "";
    const typeClass = " calendar-" + escapeAttr(userDashboardCalendarEventKind(item));
    const now = Date.now();
    const start = userDashboardCalendarDateFromValue(item.start || now).getTime();
    const end = userDashboardCalendarDateFromValue(item.end || item.start || now).getTime();
    const stateClass = end <= now ? " past" : start <= now && end > now ? " current" : "";
    const title = item.summary || "(No title)";
    const accountColor = userDashboardCalendarAccountColor(item.accountId || "");
    const style = "--event-top:" + escapeAttr(layout.top) + "%;--event-height:" + escapeAttr(layout.height) + "%;--event-left:" + escapeAttr(layout.left) + "%;--event-width:" + escapeAttr(layout.width) + "%;--event-z:" + escapeAttr(String(layout.zIndex)) + ";--account-color:" + escapeAttr(accountColor) + ";";
    const artifactId = userDashboardCalendarItemPlannerArtifactId(item);
    const fallbackArtifactId = userDashboardCalendarItemPlannerArtifactFallbackId(item);
    const openAttrs = artifactId ? " data-dashboard-planner-open-artifact='" + escapeAttr(artifactId) + "'" + (fallbackArtifactId ? " data-dashboard-planner-open-artifact-fallback='" + escapeAttr(fallbackArtifactId) + "'" : "") : "";
    const body = "<b><span class='user-dashboard-calendar-account-dot' aria-hidden='true'></span><span>" + escapeHtml(title) + "</span></b>" +
      (density === "daily" ? "<small>" + escapeHtml(userDashboardCalendarEventTimeLabel(item)) + "</small>" : "");
    if (item.__calendarCreateDraft) {
      const draftBody = "<b><span class='user-dashboard-calendar-account-dot' aria-hidden='true'></span><span>" + escapeHtml(title) + "</span></b>" +
        "<small>" + escapeHtml(userDashboardCalendarEventTimeLabel(item)) + "</small>";
      return "<div class='user-dashboard-calendar-timed-event calendar-create-draft " + kind + typeClass + stateClass + "' tabindex='0' data-dashboard-calendar-create-draft data-dashboard-calendar-event-start='" + escapeAttr(item.start || "") + "' data-dashboard-calendar-event-end='" + escapeAttr(item.end || item.start || "") + "' data-dashboard-calendar-tooltip='" + escapeAttr(userDashboardCalendarEventTimeLabel(item)) + "' style='" + style + "'>" + draftBody + "</div>";
    }
    if (density === "daily" && item.kind === "planner-task" && item.plannerTaskId) {
      const upDisabled = item.plannerTaskCanMoveUp === false;
      const downDisabled = item.plannerTaskCanMoveDown === false;
      const priority = ["high", "medium", "low"].indexOf(item.priority) >= 0 ? item.priority : "medium";
      const taskBody = "<b><span class='planner-schedule-task-priority-dot priority-" + escapeAttr(priority) + "' aria-label='" + escapeAttr(plannerPriorityLabel(priority)) + " priority'></span><span>" + escapeHtml(title) + "</span></b>" +
        "<small>" + escapeHtml(userDashboardCalendarEventTimeLabel(item)) + "</small>";
      return "<div class='user-dashboard-calendar-timed-event has-planner-task-actions " + kind + typeClass + stateClass + "' tabindex='0' data-dashboard-calendar-event-start='" + escapeAttr(item.start || "") + "' data-dashboard-calendar-event-end='" + escapeAttr(item.end || item.start || "") + "' data-dashboard-planner-timed-task='" + escapeAttr(item.plannerTaskId) + "' data-dashboard-calendar-tooltip='" + escapeAttr(userDashboardCalendarEventTooltip(item)) + "' data-dashboard-calendar-tooltip-placement='planner-task' style='" + style + "'>" +
        taskBody +
        "<div class='planner-schedule-task-hover-actions' aria-label='Task schedule actions'>" +
          "<button class='panel-icon' type='button' data-dashboard-planner-timed-task-action='" + escapeAttr(item.plannerTaskId) + "' data-dashboard-planner-timed-task-direction='up' aria-label='Move task earlier' data-dashboard-calendar-tooltip='" + escapeAttr(upDisabled ? "No earlier open slot" : "Move earlier") + "' data-dashboard-calendar-tooltip-placement='planner-task-action'" + (upDisabled ? " disabled" : "") + "><i class='fa-solid fa-arrow-up' aria-hidden='true'></i></button>" +
          "<button class='panel-icon' type='button' data-dashboard-planner-timed-task-action='" + escapeAttr(item.plannerTaskId) + "' data-dashboard-planner-timed-task-direction='down' aria-label='Move task later' data-dashboard-calendar-tooltip='" + escapeAttr(downDisabled ? "No later open slot" : "Move later") + "' data-dashboard-calendar-tooltip-placement='planner-task-action'" + (downDisabled ? " disabled" : "") + "><i class='fa-solid fa-arrow-down' aria-hidden='true'></i></button>" +
          "<button class='panel-icon' type='button' data-dashboard-planner-timed-task-action='" + escapeAttr(item.plannerTaskId) + "' data-dashboard-planner-timed-task-direction='tomorrow' aria-label='Move task to tomorrow' data-dashboard-calendar-tooltip='Move to tomorrow' data-dashboard-calendar-tooltip-placement='planner-task-action'><i class='fa-solid fa-arrow-right' aria-hidden='true'></i></button>" +
          "<button class='panel-icon' type='button' data-dashboard-planner-timed-task-action='" + escapeAttr(item.plannerTaskId) + "' data-dashboard-planner-timed-task-direction='clear' aria-label='Clear task schedule' data-dashboard-calendar-tooltip='Clear schedule' data-dashboard-calendar-tooltip-placement='planner-task-action'><i class='fa-solid fa-calendar-xmark' aria-hidden='true'></i></button>" +
        "</div>" +
      "</div>";
    }
    return "<button class='user-dashboard-calendar-timed-event " + kind + typeClass + stateClass + "' type='button'" + openAttrs + " data-dashboard-calendar-event-start='" + escapeAttr(item.start || "") + "' data-dashboard-calendar-event-end='" + escapeAttr(item.end || item.start || "") + "' data-dashboard-calendar-tooltip='" + escapeAttr(userDashboardCalendarEventTooltip(item)) + "' style='" + style + "'>" + body + "</button>";
  }).join("");
}

function userDashboardCalendarTimedItemLayouts(items, day, scale) {
  const dayStart = userDashboardStartOfDay(day).getTime();
  const timeScale = scale || userDashboardCalendarTimeScale(null, items);
  const scaleStart = dayStart + timeScale.startMinutes * 60000;
  const scaleEnd = dayStart + timeScale.endMinutes * 60000;
  const normalized = items.map(function(item) {
    const start = userDashboardCalendarDateFromValue(item.start || Date.now()).getTime();
    const rawEnd = userDashboardCalendarDateFromValue(item.end || item.start || Date.now()).getTime();
    const end = rawEnd > start ? rawEnd : start + 15 * 60000;
    const clippedStart = Math.max(scaleStart, start);
    const clippedEnd = Math.min(scaleEnd, Math.max(end, clippedStart + 15 * 60000));
    return {
      item,
      start: clippedStart,
      end: clippedEnd,
      durationMinutes: Math.max(15, Math.round((clippedEnd - clippedStart) / 60000))
    };
  }).filter(function(item) {
    return item.end > scaleStart && item.start < scaleEnd;
  }).sort(function(left, right) {
    return left.start - right.start || right.end - left.end;
  });
  const active = [];
  normalized.forEach(function(item) {
    for (let index = active.length - 1; index >= 0; index -= 1) {
      if (active[index].end <= item.start) {
        active.splice(index, 1);
      }
    }
    const used = active.map(function(entry) { return entry.column; });
    let column = 0;
    while (used.indexOf(column) >= 0) {
      column += 1;
    }
    item.column = column;
    active.push(item);
    const groupColumns = Math.max.apply(null, active.map(function(entry) { return entry.column; }).concat([column])) + 1;
    active.forEach(function(entry) {
      entry.columns = Math.max(entry.columns || 1, groupColumns);
    });
  });
  return normalized.map(function(item) {
    const startMinutes = Math.max(timeScale.startMinutes, Math.round((item.start - dayStart) / 60000));
    const endMinutes = Math.min(timeScale.endMinutes, Math.round((item.end - dayStart) / 60000));
    const top = userDashboardCalendarMinutePercentForScale(startMinutes, timeScale);
    const height = Math.max(userDashboardCalendarMinutePercentForScale(timeScale.startMinutes + 15, timeScale), (endMinutes - startMinutes) / Math.max(1, timeScale.endMinutes - timeScale.startMinutes) * 100);
    const columns = Math.max(1, item.columns || 1);
    const gap = columns > 1 ? 1.2 : 0;
    const width = 100 / columns - gap;
    const left = item.column * (100 / columns);
    return {
      item: item.item,
      top: String(top),
      height: String(height),
      left: String(left),
      width: String(width),
      zIndex: Math.max(1, 1000 - item.durationMinutes)
    };
  });
}

function userDashboardCalendarMinutePercent(minutes) {
  return Math.max(0, Math.min(100, minutes / (24 * 60) * 100));
}

function userDashboardCalendarMinutePercentForScale(minutes, scale) {
  return Math.max(0, Math.min(100, (minutes - scale.startMinutes) / Math.max(1, scale.endMinutes - scale.startMinutes) * 100));
}

function userDashboardCalendarTimeScale(component, items) {
  const workingHours = userDashboardWorkingHours(component);
  const workStart = userDashboardMinutesFromTime(workingHours.workStartTime, "09:00");
  const rawWorkEnd = userDashboardMinutesFromTime(workingHours.workEndTime, "17:00");
  const workEnd = rawWorkEnd > workStart ? rawWorkEnd : Math.min(24 * 60, workStart + 8 * 60);
  let startMinutes = Math.max(0, workStart - 60);
  let endMinutes = Math.min(24 * 60, workEnd + 90);
  (Array.isArray(items) ? items : []).forEach(function(item) {
    if (item.allDay) {
      return;
    }
    const start = userDashboardCalendarDateFromValue(item.start || Date.now());
    const end = userDashboardCalendarDateFromValue(item.end || item.start || Date.now());
    const itemStart = start.getHours() * 60 + start.getMinutes();
    const sameDay = userDashboardCalendarDateKey(start) === userDashboardCalendarDateKey(end);
    const itemEnd = sameDay ? Math.max(itemStart + 15, end.getHours() * 60 + end.getMinutes()) : 24 * 60;
    startMinutes = Math.min(startMinutes, Math.max(0, itemStart - 30));
    endMinutes = Math.max(endMinutes, Math.min(24 * 60, itemEnd + 30));
  });
  startMinutes = Math.max(0, Math.floor(startMinutes / 60) * 60);
  endMinutes = Math.min(24 * 60, Math.ceil(endMinutes / 60) * 60);
  if (endMinutes - startMinutes < 4 * 60) {
    endMinutes = Math.min(24 * 60, startMinutes + 4 * 60);
  }
  return { startMinutes, endMinutes, workStartMinutes: workStart, workEndMinutes: workEnd };
}

function userDashboardCalendarTimeLabelsHtml(scale) {
  const startHour = Math.floor(scale.startMinutes / 60);
  const endHour = Math.ceil(scale.endMinutes / 60);
  return Array.from({ length: Math.max(1, endHour - startHour + 1) }, function(_item, index) {
    const hour = startHour + index;
    const minutes = Math.min(24 * 60, hour * 60);
    return "<time style='--calendar-hour-top:" + escapeAttr(String(userDashboardCalendarMinutePercentForScale(minutes, scale))) + "%;'>" + escapeHtml(userDashboardCalendarHourLabel(hour % 24)) + "</time>";
  }).join("");
}

function userDashboardCalendarWorkHoursHtml(scale) {
  const start = userDashboardCalendarMinutePercentForScale(scale.workStartMinutes, scale);
  const end = userDashboardCalendarMinutePercentForScale(scale.workEndMinutes, scale);
  return "<div class='user-dashboard-calendar-work-hours' style='--work-start:" + escapeAttr(String(start)) + "%;--work-height:" + escapeAttr(String(Math.max(0, end - start))) + "%;' aria-hidden='true'></div>";
}

function userDashboardCalendarMonthHtml(component, windowRange, events, overlays) {
  const start = new Date(windowRange.timeMin);
  const end = new Date(windowRange.timeMax);
  const visibleMonth = userDashboardAddDays(start, 7).getMonth();
  const itemsByDay = userDashboardCalendarItemsByDay(userDashboardCalendarMergedItems(events, overlays), windowRange);
  const visibleWeekDays = Array.from({ length: 7 }, function(_item, index) {
    return userDashboardAddDays(start, index);
  }).filter(function(day) {
    return userDashboardCalendarDayIsVisible(day, component);
  });
  const visibleColumns = Math.max(1, visibleWeekDays.length);
  const weekdayHeader = "<div class='user-dashboard-calendar-month-head' style='--calendar-visible-days:" + escapeAttr(String(visibleColumns)) + ";'>" + visibleWeekDays.map(function(day) {
    return "<span>" + escapeHtml(day.toLocaleDateString([], { weekday: "short" })) + "</span>";
  }).join("") + "</div>";
  const days = [];
  for (let day = new Date(start); day < end; day = userDashboardAddDays(day, 1)) {
    if (!userDashboardCalendarDayIsVisible(day, component)) {
      continue;
    }
    const key = userDashboardCalendarDateKey(day);
    const items = itemsByDay[key] || [];
    days.push("<article class='" + escapeAttr(userDashboardCalendarDayCellClass(day, visibleMonth)) + "'><b>" + escapeHtml(day.toLocaleDateString([], { day: "numeric" })) + "</b>" +
      userDashboardCalendarDayCellItemsHtml(items, 3) +
    "</article>");
  }
  const weekCount = Math.max(1, Math.ceil(days.length / visibleColumns));
  return "<div class='user-dashboard-calendar-table month'>" + weekdayHeader + "<div class='user-dashboard-calendar-month-grid' style='--calendar-visible-days:" + escapeAttr(String(visibleColumns)) + ";--calendar-month-weeks:" + escapeAttr(String(weekCount)) + ";'>" + days.join("") + "</div></div>";
}

function userDashboardCalendarEventCardHtml(event) {
  const artifactId = userDashboardCalendarItemPlannerArtifactId(event);
  const fallbackArtifactId = userDashboardCalendarItemPlannerArtifactFallbackId(event);
  const openAttrs = artifactId ? " data-dashboard-planner-open-artifact='" + escapeAttr(artifactId) + "'" + (fallbackArtifactId ? " data-dashboard-planner-open-artifact-fallback='" + escapeAttr(fallbackArtifactId) + "'" : "") : "";
  const title = event.summary || "(No title)";
  return "<article class='user-dashboard-calendar-event-card'>" +
    "<span>" + escapeHtml(userDashboardCalendarEventTimeLabel(event)) + "</span>" +
    (artifactId ? "<button type='button'" + openAttrs + ">" + escapeHtml(title) + "</button>" : "<b>" + escapeHtml(title) + "</b>") +
    "<small>" + escapeHtml([event.location || "", event.accountLabel || ""].filter(Boolean).join(" · ")) + "</small>" +
  "</article>";
}

function userDashboardCalendarEventPillHtml(event) {
  return "<span class='user-dashboard-calendar-event-pill'><em>" + escapeHtml(userDashboardCalendarEventTimeLabel(event)) + "</em>" + escapeHtml(event.summary || "(No title)") + "</span>";
}

function userDashboardCalendarPlannerOverlayPillHtml(item) {
  const artifactId = userDashboardCalendarItemPlannerArtifactId(Object.assign({}, item, { __calendarKind: "planner" }));
  const tag = artifactId ? "button" : "span";
  const actionAttrs = artifactId ? " type='button' data-dashboard-planner-open-artifact='" + escapeAttr(artifactId) + "'" : "";
  return "<" + tag + " class='user-dashboard-calendar-event-pill planner-overlay " + escapeAttr(item.kind || "planner") + "'" + actionAttrs + "><em>" + escapeHtml(userDashboardCalendarPlannerOverlayPrefix(item)) + "</em>" + escapeHtml(item.summary || "Planner item") + "</" + tag + ">";
}

function userDashboardCalendarPlannerOverlayCardHtml(item) {
  const artifactId = userDashboardCalendarItemPlannerArtifactId(Object.assign({}, item, { __calendarKind: "planner" }));
  const title = item.summary || "Planner item";
  return "<article class='user-dashboard-calendar-event-card planner-overlay " + escapeAttr(item.kind || "planner") + "'>" +
    "<span>" + escapeHtml(userDashboardCalendarPlannerOverlayPrefix(item) + " · " + userDashboardCalendarEventTimeLabel(item)) + "</span>" +
    (artifactId ? "<button type='button' data-dashboard-planner-open-artifact='" + escapeAttr(artifactId) + "'>" + escapeHtml(title) + "</button>" : "<b>" + escapeHtml(title) + "</b>") +
    "<small>" + escapeHtml(item.detail || "") + "</small>" +
  "</article>";
}

function userDashboardCalendarPlannerOverlayPrefix(item) {
  if (item.kind === "planner-conflict") {
    return "Conflict";
  }
  if (item.kind === "planner-time-off") {
    return "Time off";
  }
  if (item.kind === "planner-task") {
    return "Task";
  }
  return "Planner";
}

function userDashboardCalendarAgendaItems(events, overlays) {
  return events.map(function(event) {
    return { kind: "event", value: event, startsAt: userDashboardCalendarDateFromValue(event.start || Date.now()).getTime() };
  }).concat(overlays.map(function(item) {
    return { kind: "planner", value: item, startsAt: userDashboardCalendarDateFromValue(item.start || Date.now()).getTime() };
  })).sort(function(left, right) {
    return left.startsAt - right.startsAt;
  });
}

function userDashboardCalendarPlannerOverlays(windowRange) {
  const state = ensureUserDashboardState();
  const store = state.planner || {};
  const items = [];
  const tasks = Array.isArray(store.calendarTasks) ? store.calendarTasks : Array.isArray(store.tasks) ? store.tasks : [];
  tasks.forEach(function(task) {
    if (task.state && task.state !== "open") {
      return;
    }
    const date = task.scheduledDate || task.dueDate || "";
    if (!date) {
      return;
    }
    const scheduledIsTimed = task.scheduledDate && !/^\\d{4}-\\d{2}-\\d{2}$/.test(String(task.scheduledDate));
    const durationMinutes = userDashboardPlannerTaskDurationMinutes(task);
    const startDate = userDashboardCalendarDateFromValue(date);
    const endDate = scheduledIsTimed ? new Date(startDate.getTime() + durationMinutes * 60000) : startDate;
    items.push({
      kind: "planner-task",
      start: scheduledIsTimed ? startDate.toISOString() : date,
      end: scheduledIsTimed ? endDate.toISOString() : date,
      allDay: !scheduledIsTimed,
      summary: task.title || "Planner task",
      detail: [plannerPriorityLabel(task.priority), scheduledIsTimed ? String(durationMinutes) + " min" : "", task.dueDate ? "Due " + compactDateTime(task.dueDate) : ""].filter(Boolean).join(" · "),
      plannerId: task.id || ""
    });
  });
  (Array.isArray(store.timeOff) ? store.timeOff : []).forEach(function(artifact) {
    const start = userDashboardPlannerArtifactStart(artifact);
    if (!start) {
      return;
    }
    const end = userDashboardPlannerArtifactEnd(artifact) || start;
    items.push({
      kind: "planner-time-off",
      start,
      end,
      allDay: userDashboardPlannerArtifactAllDay(artifact),
      summary: artifact.title || "Time off",
      detail: userDashboardPlannerAccountLabel(artifact),
      plannerId: artifact.id || ""
    });
  });
  (Array.isArray(store.conflicts) ? store.conflicts : []).forEach(function(conflict) {
    if (conflict.status && conflict.status !== "open") {
      return;
    }
    items.push({
      kind: "planner-conflict",
      start: conflict.startsAt,
      end: conflict.endsAt || conflict.startsAt,
      allDay: Boolean(conflict.metadata && conflict.metadata.allDayOverlap),
      summary: userDashboardPlannerConflictOverlayTitle(conflict),
      detail: [userDashboardPlannerConflictImpactLabel(conflict.impact), userDashboardPlannerConflictPolicyLabel(conflict.resolutionPolicy), conflict.reason || ""].filter(Boolean).join(" · "),
      plannerId: conflict.id || ""
    });
  });
  return items.filter(function(item) {
    return userDashboardCalendarItemInWindow(item, windowRange);
  });
}

function userDashboardPlannerTaskDurationMinutes(task) {
  const metadata = task && task.metadata || {};
  const value = Number(metadata.durationMinutes || metadata.scheduledDurationMinutes || 30);
  return Number.isFinite(value) && value > 0 ? Math.min(480, Math.max(5, Math.round(value))) : 30;
}

function userDashboardPlannerArtifactStart(artifact) {
  return artifact && artifact.sourceData && typeof artifact.sourceData.startTime === "string" ? artifact.sourceData.startTime : artifact && artifact.receivedAt || "";
}

function userDashboardPlannerArtifactEnd(artifact) {
  return artifact && artifact.sourceData && typeof artifact.sourceData.endTime === "string" ? artifact.sourceData.endTime : "";
}

function userDashboardPlannerArtifactAllDay(artifact) {
  const sourceData = artifact && artifact.sourceData || {};
  return sourceData.allDay === true || /^\\d{4}-\\d{2}-\\d{2}$/.test(String(sourceData.startTime || "")) || /^\\d{4}-\\d{2}-\\d{2}$/.test(String(sourceData.endTime || ""));
}

function userDashboardPlannerConflictOverlayTitle(conflict) {
  const artifacts = Array.isArray(conflict.artifacts) ? conflict.artifacts : [];
  return artifacts.map(function(artifact) {
    return artifact.title || "Planner event";
  }).filter(Boolean).slice(0, 2).join(" / ") || "Planner conflict";
}

function userDashboardCalendarItemInWindow(item, windowRange) {
  const windowStart = new Date(windowRange.timeMin).getTime();
  const windowEnd = new Date(windowRange.timeMax).getTime();
  const start = userDashboardCalendarDateFromValue(item.start || Date.now()).getTime();
  const rawEnd = userDashboardCalendarDateFromValue(item.end || item.start || Date.now()).getTime();
  const end = rawEnd > start ? rawEnd : start + 24 * 60 * 60 * 1000;
  return end > windowStart && start < windowEnd;
}

function userDashboardCalendarEventsByDay(events, windowRange) {
  const windowStart = userDashboardStartOfDay(new Date(windowRange.timeMin));
  const windowEnd = userDashboardStartOfDay(new Date(windowRange.timeMax));
  return events.reduce(function(groups, event) {
    const start = userDashboardCalendarDateFromValue(event.start);
    const rawEnd = userDashboardCalendarDateFromValue(event.end || event.start);
    const end = event.allDay && rawEnd > start ? userDashboardAddDays(rawEnd, -1) : rawEnd;
    const first = start < windowStart ? windowStart : start;
    const last = end >= windowEnd ? userDashboardAddDays(windowEnd, -1) : end;
    for (let day = userDashboardStartOfDay(first); day <= userDashboardStartOfDay(last); day = userDashboardAddDays(day, 1)) {
      const key = userDashboardCalendarDateKey(day);
      const startKey = userDashboardCalendarDateKey(userDashboardStartOfDay(first));
      const endKey = userDashboardCalendarDateKey(userDashboardStartOfDay(last));
      const span = startKey === endKey ? "single" : key === startKey ? "start" : key === endKey ? "end" : "middle";
      groups[key] = groups[key] || [];
      groups[key].push(Object.assign({}, event, { __calendarSpan: span }));
    }
    return groups;
  }, {});
}

function userDashboardCalendarEventDateKey(event) {
  if (event.allDay && event.start && /^\\d{4}-\\d{2}-\\d{2}/.test(event.start)) {
    return event.start.slice(0, 10);
  }
  return userDashboardCalendarDateKey(userDashboardCalendarDateFromValue(event.start || Date.now()));
}

function userDashboardCalendarDateFromValue(value) {
  if (typeof value === "string" && /^\\d{4}-\\d{2}-\\d{2}$/.test(value)) {
    const parts = value.split("-").map(function(part) { return Number(part); });
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }
  const date = new Date(value || Date.now());
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

function userDashboardCalendarDateKey(value) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
}

function userDashboardCalendarEventTimeLabel(event) {
  if (event.allDay) {
    return "All day";
  }
  const start = new Date(event.start || Date.now());
  const end = new Date(event.end || event.start || Date.now());
  const startLabel = start.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const endLabel = end.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return startLabel + (end.getTime() > start.getTime() ? "-" + endLabel : "");
}

`;
