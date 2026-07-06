export const SHELL_USER_DASHBOARD_PLANNER_CALENDAR_CREATE_JS = `
function openPlannerDashboardCalendarCreate(lane, event) {
  const slot = userDashboardCalendarCreateSlotFromClick(lane, event);
  const store = userDashboardPlannerStore();
  store.artifactOverlay = null;
  store.calendarActionOverlay = null;
  store.calendarCreateDraft = null;
  store.calendarCreateOverlay = userDashboardPlannerCalendarCreateDraftForSlot(lane, slot, {
    overlaySide: userDashboardCalendarCreateOverlaySide(lane, event)
  });
  renderUserDashboard();
}

function userDashboardPlannerCalendarCreateDraftForSlot(lane, slot, options) {
  const account = userDashboardConnectorAccounts("google-calendar").find(function(item) {
    return item && item.status === "connected";
  }) || {};
  const start = slot && slot.start instanceof Date ? slot.start : userDashboardCalendarDateFromValue(slot && slot.start || Date.now());
  const end = slot && slot.end instanceof Date ? slot.end : new Date(start.getTime() + 60 * 60000);
  return {
    title: "",
    itemType: "event",
    accountId: account.id || "",
    calendarId: "primary",
    componentId: lane && lane.dataset ? lane.dataset.dashboardComponentId || "" : "",
    overlaySide: options && options.overlaySide || "right",
    start: userDashboardDateTimeLocalValue(start.toISOString()),
    end: userDashboardDateTimeLocalValue(end.toISOString()),
    timeZone: userDashboardCalendarCreateTimeZone(),
    allDay: false,
    repeat: "none",
    customRecurrence: userDashboardPlannerCalendarCreateDefaultCustomRecurrence(start),
    conferenceProvider: "none",
    conferenceAccountId: "",
    invitees: "",
    location: "",
    description: "",
    visibility: "default",
    saving: false,
    error: ""
  };
}

function userDashboardCalendarCreateSlotFromClick(lane, event) {
  const point = userDashboardCalendarCreatePointFromClientY(lane, event.clientY);
  const startMinutes = Math.max(point.scaleStart, Math.min(point.scaleEnd - 15, point.minutes));
  const endMinutes = Math.min(point.scaleEnd, startMinutes + 60);
  return userDashboardCalendarCreateSlotFromMinutes(point.day, startMinutes, endMinutes);
}

function userDashboardCalendarCreatePointFromClientY(lane, clientY) {
  const rect = lane.getBoundingClientRect();
  const scaleStart = Number(lane.dataset.dashboardCalendarScaleStart || "480");
  const scaleEnd = Number(lane.dataset.dashboardCalendarScaleEnd || "1080");
  const day = userDashboardCalendarDateFromValue(lane.dataset.dashboardCalendarCreateDay || userDashboardCalendarDateKey(new Date()));
  const percent = rect.height > 0 ? Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)) : 0;
  const rawMinutes = scaleStart + percent * Math.max(15, scaleEnd - scaleStart);
  const snappedMinutes = Math.round(rawMinutes / 15) * 15;
  return {
    day,
    scaleStart,
    scaleEnd,
    minutes: Math.max(scaleStart, Math.min(scaleEnd - 15, snappedMinutes))
  };
}

function userDashboardCalendarCreateSlotFromMinutes(day, startMinutes, endMinutes) {
  const safeStart = Math.max(0, Math.min(24 * 60 - 15, Math.round(Number(startMinutes || 0) / 15) * 15));
  const safeEnd = Math.max(safeStart + 15, Math.min(24 * 60, Math.round(Number(endMinutes || safeStart + 15) / 15) * 15));
  const start = new Date(day);
  start.setHours(0, safeStart, 0, 0);
  const end = new Date(day);
  end.setHours(0, safeEnd, 0, 0);
  return { start, end };
}

function userDashboardCalendarCreateOverlaySide(lane, event) {
  const rect = lane && lane.getBoundingClientRect ? lane.getBoundingClientRect() : null;
  const x = event && typeof event.clientX === "number" ? event.clientX : rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
  return x > window.innerWidth / 2 ? "left" : "right";
}

function userDashboardCalendarCreateLaneForInteraction(interaction) {
  if (!interaction || !interaction.componentId || !interaction.dayKey) {
    return null;
  }
  return document.querySelector("[data-dashboard-calendar-create-lane][data-dashboard-component-id='" + cssEscapeValue(interaction.componentId) + "'][data-dashboard-calendar-create-day='" + cssEscapeValue(interaction.dayKey) + "']");
}

function userDashboardCalendarCreateLaneAtPoint(event, fallback) {
  if (!event || typeof document.elementsFromPoint !== "function") {
    return fallback || null;
  }
  const lanes = document.elementsFromPoint(event.clientX, event.clientY).filter(function(element) {
    return element && element.matches && element.matches("[data-dashboard-calendar-create-lane]");
  });
  return lanes[0] || fallback || null;
}

function beginPlannerDashboardCalendarCreateSelection(lane, event) {
  const point = userDashboardCalendarCreatePointFromClientY(lane, event.clientY);
  const slot = userDashboardCalendarCreateSlotFromMinutes(point.day, point.minutes, Math.min(point.scaleEnd, point.minutes + 15));
  const store = userDashboardPlannerStore();
  store.artifactOverlay = null;
  store.calendarActionOverlay = null;
  store.calendarCreateOverlay = null;
  store.calendarCreateDraft = userDashboardPlannerCalendarCreateDraftForSlot(lane, slot, {
    overlaySide: userDashboardCalendarCreateOverlaySide(lane, event)
  });
  const state = ensureUserDashboardState();
  state.suppressNextCalendarCreateClick = true;
  state.interaction = {
    mode: "calendar-create-select",
    componentId: lane.dataset.dashboardComponentId || "",
    dayKey: lane.dataset.dashboardCalendarCreateDay || "",
    startClientY: event.clientY,
    anchorMinutes: point.minutes,
    scaleStart: point.scaleStart,
    scaleEnd: point.scaleEnd,
    hasDragged: false
  };
  renderUserDashboard();
}

function updatePlannerDashboardCalendarCreateSelection(event) {
  const state = ensureUserDashboardState();
  const interaction = state.interaction || {};
  const lane = userDashboardCalendarCreateLaneForInteraction(interaction);
  if (!lane) {
    state.interaction = null;
    userDashboardPlannerStore().calendarCreateDraft = null;
    renderUserDashboard();
    return;
  }
  const point = userDashboardCalendarCreatePointFromClientY(lane, event.clientY);
  const anchor = Math.max(point.scaleStart, Math.min(point.scaleEnd - 15, Number(interaction.anchorMinutes || point.minutes)));
  const dragged = Math.abs(event.clientY - Number(interaction.startClientY || event.clientY)) >= 4;
  interaction.hasDragged = interaction.hasDragged || dragged;
  let startMinutes = anchor;
  let endMinutes = Math.min(point.scaleEnd, anchor + 15);
  if (interaction.hasDragged && point.minutes >= anchor) {
    startMinutes = anchor;
    endMinutes = Math.min(point.scaleEnd, Math.max(anchor + 60, point.minutes));
  } else if (interaction.hasDragged && point.minutes < anchor) {
    endMinutes = anchor;
    startMinutes = Math.max(point.scaleStart, Math.min(point.minutes, anchor - 15));
  }
  const slot = userDashboardCalendarCreateSlotFromMinutes(point.day, startMinutes, endMinutes);
  const store = userDashboardPlannerStore();
  store.calendarCreateDraft = Object.assign({}, store.calendarCreateDraft || userDashboardPlannerCalendarCreateDraftForSlot(lane, slot, {
    overlaySide: userDashboardCalendarCreateOverlaySide(lane, event)
  }), {
    start: userDashboardDateTimeLocalValue(slot.start.toISOString()),
    end: userDashboardDateTimeLocalValue(slot.end.toISOString())
  });
  renderUserDashboard();
}

function finishPlannerDashboardCalendarCreateSelection() {
  const state = ensureUserDashboardState();
  const interaction = state.interaction || {};
  const store = userDashboardPlannerStore();
  let draft = store.calendarCreateDraft || null;
  if (draft && !interaction.hasDragged) {
    const lane = userDashboardCalendarCreateLaneForInteraction(interaction);
    if (lane) {
      const day = userDashboardCalendarDateFromValue(lane.dataset.dashboardCalendarCreateDay || userDashboardCalendarDateKey(new Date()));
      const startMinutes = Number(interaction.anchorMinutes || 0);
      const scaleEnd = Number(interaction.scaleEnd || 24 * 60);
      const slot = userDashboardCalendarCreateSlotFromMinutes(day, startMinutes, Math.min(scaleEnd, startMinutes + 60));
      draft = Object.assign({}, draft, {
        start: userDashboardDateTimeLocalValue(slot.start.toISOString()),
        end: userDashboardDateTimeLocalValue(slot.end.toISOString())
      });
    }
  }
  if (draft) {
    store.calendarCreateOverlay = Object.assign({}, draft, {
      customRecurrence: userDashboardPlannerCalendarCreateDefaultCustomRecurrence(draft.start),
      saving: false,
      error: ""
    });
    store.calendarCreateDraft = null;
    renderUserDashboard();
  }
}

function beginPlannerDashboardCalendarCreateDraftMove(draftElement, event) {
  const store = userDashboardPlannerStore();
  const overlay = store.calendarCreateOverlay || null;
  const lane = draftElement.closest("[data-dashboard-calendar-create-lane]");
  if (!overlay || !lane) {
    return false;
  }
  const start = userDashboardCalendarDateFromValue(overlay.start || "");
  const end = userDashboardCalendarDateFromValue(overlay.end || overlay.start || "");
  const durationMinutes = Math.max(15, Math.round((end.getTime() - start.getTime()) / 60000));
  const point = userDashboardCalendarCreatePointFromClientY(lane, event.clientY);
  const startMinutes = start.getHours() * 60 + start.getMinutes();
  ensureUserDashboardState().interaction = {
    mode: "calendar-create-draft-move",
    componentId: lane.dataset.dashboardComponentId || "",
    dayKey: lane.dataset.dashboardCalendarCreateDay || "",
    durationMinutes,
    offsetMinutes: Math.max(0, Math.min(durationMinutes - 15, point.minutes - startMinutes))
  };
  return true;
}

function updatePlannerDashboardCalendarCreateDraftMove(event) {
  const state = ensureUserDashboardState();
  const interaction = state.interaction || {};
  const fallbackLane = userDashboardCalendarCreateLaneForInteraction(interaction);
  const lane = userDashboardCalendarCreateLaneAtPoint(event, fallbackLane);
  const store = userDashboardPlannerStore();
  const overlay = store.calendarCreateOverlay || null;
  if (!lane || !overlay) {
    state.interaction = null;
    return;
  }
  const point = userDashboardCalendarCreatePointFromClientY(lane, event.clientY);
  const durationMinutes = Math.max(15, Number(interaction.durationMinutes || 60));
  const maxStart = Math.max(point.scaleStart, point.scaleEnd - durationMinutes);
  const rawStart = Math.round((point.minutes - Number(interaction.offsetMinutes || 0)) / 15) * 15;
  const startMinutes = Math.max(point.scaleStart, Math.min(maxStart, rawStart));
  const slot = userDashboardCalendarCreateSlotFromMinutes(point.day, startMinutes, startMinutes + durationMinutes);
  state.interaction.componentId = lane.dataset.dashboardComponentId || interaction.componentId || "";
  state.interaction.dayKey = lane.dataset.dashboardCalendarCreateDay || interaction.dayKey || "";
  store.calendarCreateOverlay = Object.assign({}, overlay, {
    componentId: state.interaction.componentId,
    overlaySide: userDashboardCalendarCreateOverlaySide(lane, event),
    start: userDashboardDateTimeLocalValue(slot.start.toISOString()),
    end: userDashboardDateTimeLocalValue(slot.end.toISOString()),
    customRecurrence: userDashboardPlannerCalendarCreateCustomRecurrence(Object.assign({}, overlay, {
      start: userDashboardDateTimeLocalValue(slot.start.toISOString()),
      end: userDashboardDateTimeLocalValue(slot.end.toISOString())
    })),
    error: ""
  });
  renderUserDashboard();
}

function updatePlannerDashboardCalendarCreateField(field, value, render) {
  const store = userDashboardPlannerStore();
  const overlay = store.calendarCreateOverlay || null;
  if (!overlay) {
    return;
  }
  const next = Object.assign({}, overlay, { error: "" });
  if (field === "date") {
    const date = userDashboardPlannerCalendarCreateSafeDateValue(value);
    const startTime = userDashboardPlannerCalendarCreateTimeValue(next.start || "") || "09:00";
    const endTime = userDashboardPlannerCalendarCreateTimeValue(next.end || "") || userDashboardPlannerCalendarCreateDefaultEndTime(startTime);
    next.start = userDashboardPlannerCalendarCreateDateTimeValue(date, startTime);
    next.end = userDashboardPlannerCalendarCreateDateTimeValue(date, endTime);
    next.customRecurrence = userDashboardPlannerCalendarCreateCustomRecurrence(next);
    render = true;
  } else if (field === "startTime") {
    const date = userDashboardPlannerCalendarCreateDateValue(next);
    const startTime = userDashboardPlannerCalendarCreateSafeTimeValue(value, "09:00");
    next.start = userDashboardPlannerCalendarCreateDateTimeValue(date, startTime);
    if (new Date(next.end || "").getTime() <= new Date(next.start || "").getTime()) {
      next.end = userDashboardPlannerCalendarCreateDateTimeValue(date, userDashboardPlannerCalendarCreateDefaultEndTime(startTime));
      render = true;
    }
  } else if (field === "endTime") {
    next.end = userDashboardPlannerCalendarCreateDateTimeValue(
      userDashboardPlannerCalendarCreateDateValue(next),
      userDashboardPlannerCalendarCreateSafeTimeValue(value, userDashboardPlannerCalendarCreateDefaultEndTime(userDashboardPlannerCalendarCreateTimeValue(next.start || "") || "09:00"))
    );
  } else if (field === "repeat") {
    next.repeat = String(value || "none");
    next.customRecurrence = userDashboardPlannerCalendarCreateCustomRecurrence(next);
    render = true;
  } else if (field === "itemType") {
    next.itemType = ["event", "appointment", "vacation"].indexOf(String(value || "")) >= 0 ? String(value) : "event";
    if (next.itemType === "vacation") {
      next.conferenceProvider = "none";
      next.conferenceAccountId = "";
    }
    render = true;
  } else if (field === "conferenceSelection") {
    const text = String(value || "none");
    if (text === "none") {
      next.conferenceProvider = "none";
      next.conferenceAccountId = "";
    } else {
      const parts = text.split("|");
      next.conferenceProvider = parts[0] || "none";
      next.conferenceAccountId = parts.slice(1).join("|");
    }
    render = true;
  } else if (field === "customInterval") {
    next.customRecurrence = Object.assign({}, userDashboardPlannerCalendarCreateCustomRecurrence(next), {
      interval: Math.max(1, Math.min(99, Number(value) || 1))
    });
  } else if (field === "customUnit") {
    next.customRecurrence = Object.assign({}, userDashboardPlannerCalendarCreateCustomRecurrence(next), {
      unit: ["day", "week", "month", "year"].indexOf(String(value || "")) >= 0 ? String(value) : "week"
    });
    render = true;
  } else if (field === "customEndMode") {
    next.customRecurrence = Object.assign({}, userDashboardPlannerCalendarCreateCustomRecurrence(next), {
      endMode: ["never", "on", "after"].indexOf(String(value || "")) >= 0 ? String(value) : "never"
    });
    render = true;
  } else if (field === "customEndDate") {
    next.customRecurrence = Object.assign({}, userDashboardPlannerCalendarCreateCustomRecurrence(next), {
      endDate: userDashboardPlannerCalendarCreateSafeDateValue(value)
    });
  } else if (field === "customCount") {
    next.customRecurrence = Object.assign({}, userDashboardPlannerCalendarCreateCustomRecurrence(next), {
      count: Math.max(1, Math.min(999, Number(value) || 13))
    });
  } else {
    next[field] = value;
  }
  store.calendarCreateOverlay = next;
  if (render) {
    renderUserDashboard();
  }
}

function userDashboardPlannerCalendarCreateDateValue(overlay) {
  const value = overlay && overlay.start ? String(overlay.start) : "";
  return userDashboardPlannerCalendarCreateSafeDateValue(value.slice(0, 10));
}

function userDashboardPlannerCalendarCreateSafeDateValue(value) {
  const text = String(value || "");
  if (/^\\d{4}-\\d{2}-\\d{2}$/.test(text)) {
    return text;
  }
  return userDashboardCalendarDateKey(new Date());
}

function userDashboardPlannerCalendarCreateTimeValue(value) {
  const match = String(value || "").match(/T(\\d{2}:\\d{2})/);
  return match ? match[1] : "";
}

function userDashboardPlannerCalendarCreateDefaultCustomRecurrence(start) {
  const date = start instanceof Date ? start : userDashboardCalendarDateFromValue(start || Date.now());
  const endDate = new Date(date);
  endDate.setMonth(endDate.getMonth() + 3);
  return {
    interval: 1,
    unit: "week",
    weekdays: [USER_DASHBOARD_RRULE_WEEKDAYS[date.getDay()] || "MO"],
    endMode: "never",
    endDate: userDashboardCalendarDateKey(endDate),
    count: 13
  };
}

function userDashboardCalendarCreateTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  } catch (_error) {
    return "";
  }
}

function userDashboardPlannerCalendarCreateCustomRecurrence(overlay) {
  const fallback = userDashboardPlannerCalendarCreateDefaultCustomRecurrence(userDashboardPlannerCalendarCreateDateValue(overlay));
  const custom = overlay && overlay.customRecurrence && typeof overlay.customRecurrence === "object" ? overlay.customRecurrence : {};
  const unit = ["day", "week", "month", "year"].indexOf(String(custom.unit || "")) >= 0 ? String(custom.unit) : fallback.unit;
  const weekdays = Array.isArray(custom.weekdays)
    ? custom.weekdays.filter(function(day) { return USER_DASHBOARD_RRULE_WEEKDAYS.indexOf(String(day || "")) >= 0; })
    : fallback.weekdays;
  return {
    interval: Math.max(1, Math.min(99, Number(custom.interval) || fallback.interval)),
    unit,
    weekdays: weekdays.length ? weekdays : fallback.weekdays,
    endMode: ["never", "on", "after"].indexOf(String(custom.endMode || "")) >= 0 ? String(custom.endMode) : fallback.endMode,
    endDate: userDashboardPlannerCalendarCreateSafeDateValue(custom.endDate || fallback.endDate),
    count: Math.max(1, Math.min(999, Number(custom.count) || fallback.count))
  };
}

function togglePlannerDashboardCalendarCreateWeekday(day) {
  if (USER_DASHBOARD_RRULE_WEEKDAYS.indexOf(day) < 0) {
    return;
  }
  const store = userDashboardPlannerStore();
  const overlay = store.calendarCreateOverlay || null;
  if (!overlay) {
    return;
  }
  const custom = userDashboardPlannerCalendarCreateCustomRecurrence(overlay);
  const weekdays = custom.weekdays.slice();
  const index = weekdays.indexOf(day);
  if (index >= 0 && weekdays.length > 1) {
    weekdays.splice(index, 1);
  } else if (index < 0) {
    weekdays.push(day);
    weekdays.sort(function(left, right) {
      return USER_DASHBOARD_RRULE_WEEKDAYS.indexOf(left) - USER_DASHBOARD_RRULE_WEEKDAYS.indexOf(right);
    });
  }
  store.calendarCreateOverlay = Object.assign({}, overlay, {
    customRecurrence: Object.assign({}, custom, { weekdays }),
    error: ""
  });
  renderUserDashboard();
}

function userDashboardPlannerCalendarCreateSafeTimeValue(value, fallback) {
  const text = String(value || "");
  return /^\\d{2}:\\d{2}$/.test(text) ? text : fallback;
}

function userDashboardPlannerCalendarCreateDateTimeValue(date, time) {
  return userDashboardPlannerCalendarCreateSafeDateValue(date) + "T" + userDashboardPlannerCalendarCreateSafeTimeValue(time, "09:00");
}

function userDashboardPlannerCalendarCreateDefaultEndTime(startTime) {
  const parts = userDashboardPlannerCalendarCreateSafeTimeValue(startTime, "09:00").split(":").map(function(part) { return Number(part); });
  const totalMinutes = Math.min(23 * 60 + 45, parts[0] * 60 + parts[1] + 60);
  const hours = String(Math.floor(totalMinutes / 60)).padStart(2, "0");
  const minutes = String(totalMinutes % 60).padStart(2, "0");
  return hours + ":" + minutes;
}

function userDashboardPlannerCalendarCreateNextDateValue(date) {
  const parsed = userDashboardCalendarDateFromValue(date);
  parsed.setDate(parsed.getDate() + 1);
  return userDashboardCalendarDateKey(parsed);
}

function userDashboardPlannerCalendarCreateRecurrenceRule(overlay) {
  const repeat = String(overlay && overlay.repeat || "none");
  if (repeat === "none") {
    return "";
  }
  const date = userDashboardCalendarDateFromValue(userDashboardPlannerCalendarCreateDateValue(overlay));
  const weekday = USER_DASHBOARD_RRULE_WEEKDAYS[date.getDay()] || "MO";
  if (repeat === "daily") {
    return "FREQ=DAILY";
  }
  if (repeat === "weekly") {
    return "FREQ=WEEKLY;BYDAY=" + weekday;
  }
  if (repeat === "monthly-nth") {
    return "FREQ=MONTHLY;BYDAY=" + userDashboardPlannerCalendarCreateWeekOfMonth(date) + weekday;
  }
  if (repeat === "monthly-last") {
    return "FREQ=MONTHLY;BYDAY=-1" + weekday;
  }
  if (repeat === "yearly") {
    return "FREQ=YEARLY";
  }
  if (repeat === "weekdays") {
    return "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR";
  }
  if (repeat !== "custom") {
    return "";
  }
  const custom = userDashboardPlannerCalendarCreateCustomRecurrence(overlay);
  const freqByUnit = { day: "DAILY", week: "WEEKLY", month: "MONTHLY", year: "YEARLY" };
  const parts = ["FREQ=" + (freqByUnit[custom.unit] || "WEEKLY"), "INTERVAL=" + String(custom.interval)];
  if (custom.unit === "week") {
    parts.push("BYDAY=" + custom.weekdays.join(","));
  }
  if (custom.endMode === "on") {
    parts.push("UNTIL=" + String(custom.endDate || "").replace(/-/g, "") + "T235959Z");
  } else if (custom.endMode === "after") {
    parts.push("COUNT=" + String(custom.count));
  }
  return parts.join(";");
}

function savePlannerDashboardCalendarCreate() {
  const store = userDashboardPlannerStore();
  const overlay = store.calendarCreateOverlay || null;
  if (!overlay || overlay.saving) {
    return;
  }
  const title = String(overlay.title || "").trim();
  const allDay = overlay.allDay === true || overlay.allDay === "true";
  const start = allDay ? userDashboardPlannerCalendarCreateDateValue(overlay) : userDashboardIsoFromDateTimeLocal(overlay.start || "");
  const end = allDay ? userDashboardPlannerCalendarCreateNextDateValue(userDashboardPlannerCalendarCreateDateValue(overlay)) : userDashboardIsoFromDateTimeLocal(overlay.end || "");
  const recurrenceRule = userDashboardPlannerCalendarCreateRecurrenceRule(overlay);
  const conferenceProvider = overlay.itemType === "vacation" ? "none" : String(overlay.conferenceProvider || "none");
  const attendees = userDashboardPlannerCalendarParseInvitees(overlay.invitees || "");
  if (!title || !start || !end) {
    store.calendarCreateOverlay = Object.assign({}, overlay, { error: "Add a title, start time, and end time." });
    renderUserDashboard();
    return;
  }
  store.calendarCreateOverlay = Object.assign({}, overlay, { saving: true, error: "" });
  renderUserDashboard();
  shellRequest("/planner/calendar-events/create", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      accountId: overlay.accountId || undefined,
      calendarId: overlay.calendarId || "primary",
      itemType: overlay.itemType || "event",
      title: title,
      start: start,
      end: end,
      timeZone: overlay.timeZone || userDashboardCalendarCreateTimeZone() || undefined,
      allDay: allDay,
      recurrenceRule: recurrenceRule || undefined,
      attendees: attendees,
      description: overlay.description || "",
      location: overlay.location || "",
      conferenceProvider: conferenceProvider,
      conferenceAccountId: conferenceProvider === "none" ? undefined : overlay.conferenceAccountId || undefined,
      visibility: overlay.visibility || "default",
      sendUpdates: attendees.length ? "all" : "none"
    })
  }).then(function() {
    store.calendarCreateOverlay = null;
    store.calendarCreateDraft = null;
    reloadUserDashboardPlannerAndCalendarData();
    renderUserDashboard();
  }).catch(function(error) {
    store.calendarCreateOverlay = Object.assign({}, store.calendarCreateOverlay || overlay, {
      saving: false,
      error: error.message || "Unable to create calendar event."
    });
    renderUserDashboard();
  });
}
`;
