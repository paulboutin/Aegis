export const SHELL_USER_DASHBOARD_CALENDAR_CONTROLS_JS = `
function updateUserDashboardCalendarNavigation(button) {
  const componentElement = button.closest("[data-dashboard-component-id]");
  const component = componentElement ? userDashboardComponentById(componentElement.dataset.dashboardComponentId || "") : null;
  const dashboard = activeUserDashboard();
  if (!component || component.type !== "calendar") {
    return;
  }
  const action = button.dataset.dashboardCalendarNav || "today";
  const view = userDashboardCalendarViewMode(component);
  const currentStart = userDashboardCalendarStartDate(component);
  let nextStart = userDashboardStartOfDay(new Date());
  if (action !== "today") {
    const delta = action === "previous" ? -1 : 1;
    if (view === "day") {
      nextStart = userDashboardAddDays(currentStart, delta);
    } else if (view === "month") {
      nextStart = new Date(currentStart.getFullYear(), currentStart.getMonth() + delta, 1);
    } else if (view === "cards") {
      nextStart = userDashboardAddDays(currentStart, delta * 14);
    } else {
      nextStart = userDashboardAddDays(currentStart, delta * 7);
    }
  }
  component.calendarStartDate = userDashboardCalendarDateKey(nextStart);
  markUserDashboardChanged(dashboard);
  renderUserDashboard();
}

function refreshUserDashboardCalendarComponent(button) {
  const componentElement = button.closest("[data-dashboard-component-id]");
  const component = componentElement ? userDashboardComponentById(componentElement.dataset.dashboardComponentId || "") : null;
  if (!component || component.type !== "calendar") {
    return;
  }
  const cache = userDashboardCalendarCacheEntry(component);
  const store = userDashboardCalendarEventStore();
  if (store.cache[cache.key]) {
    store.cache[cache.key].loadedAt = "";
  }
  delete store.pending[cache.key];
  loadUserDashboardCalendarEvents(component);
  refreshUserDashboardPlannerCalendarSource(component);
}

function updateUserDashboardCalendarView(input) {
  const componentElement = input.closest("[data-dashboard-component-id]");
  const component = componentElement ? userDashboardComponentById(componentElement.dataset.dashboardComponentId || "") : null;
  const dashboard = activeUserDashboard();
  if (!component || component.type !== "calendar") {
    return;
  }
  component.viewMode = input.value === "month" ? "month" : "week";
  if (!component.calendarStartDate) {
    component.calendarStartDate = userDashboardCalendarDateKey(userDashboardStartOfDay(new Date()));
  }
  markUserDashboardChanged(dashboard);
  renderUserDashboard();
}

function updateUserDashboardPlannerScheduleNavigation(button) {
  const componentElement = button.closest("[data-dashboard-component-id]");
  const component = componentElement ? userDashboardComponentById(componentElement.dataset.dashboardComponentId || "") : null;
  const dashboard = activeUserDashboard();
  if (!component || component.type !== "plannerSchedule") {
    return;
  }
  const action = button.dataset.dashboardPlannerScheduleNav || "today";
  const rangeDays = userDashboardPlannerScheduleRangeDays(component);
  const currentStart = userDashboardPlannerScheduleStartDate(component);
  let nextStart = userDashboardStartOfDay(new Date());
  if (action === "today") {
    const range = userDashboardPlannerScheduleRange(component);
    if (nextStart >= range.start && nextStart < range.end) {
      scrollUserDashboardPlannerScheduleToDay(component.id, userDashboardCalendarDateKey(nextStart));
      return;
    }
  } else if (action === "previous") {
    nextStart = userDashboardAddDays(currentStart, -rangeDays);
  } else if (action === "next") {
    nextStart = userDashboardAddDays(currentStart, rangeDays);
  }
  component.scheduleStartDate = userDashboardCalendarDateKey(nextStart);
  markUserDashboardChanged(dashboard);
  renderUserDashboard();
  if (action === "today") {
    scrollUserDashboardPlannerScheduleToDay(component.id, userDashboardCalendarDateKey(nextStart));
  }
}

function scrollUserDashboardPlannerScheduleToDay(componentId, dayKey) {
  const state = ensureUserDashboardState();
  const component = userDashboardComponentById(componentId || "");
  const key = userDashboardPlannerScheduleScrollKey(component);
  if (state.calendarScroll && key) {
    delete state.calendarScroll[key];
  }
  const componentElement = Array.from(document.querySelectorAll("[data-dashboard-component-id]")).find(function(element) {
    return element.dataset.dashboardComponentId === componentId;
  });
  const timeline = componentElement ? componentElement.querySelector(".planner-schedule-timeline") : null;
  const section = timeline ? Array.from(timeline.querySelectorAll("[data-dashboard-planner-schedule-day]")).find(function(element) {
    return element.dataset.dashboardPlannerScheduleDay === dayKey;
  }) : null;
  if (!timeline || !section) {
    return;
  }
  const target = Math.max(0, section.offsetTop - timeline.offsetTop);
  timeline.scrollTop = target;
  state.calendarScroll = state.calendarScroll || {};
  state.calendarScroll[key] = target;
}

function updateUserDashboardPlannerScheduleField(input) {
  const componentElement = input.closest("[data-dashboard-component-id]");
  const component = componentElement ? userDashboardComponentById(componentElement.dataset.dashboardComponentId || "") : null;
  const dashboard = activeUserDashboard();
  if (!component || component.type !== "plannerSchedule") {
    return;
  }
  const field = input.dataset.dashboardPlannerScheduleField || "";
  if (field === "scheduleRangeDays") {
    component.scheduleRangeDays = userDashboardPlannerScheduleRangeDays({ scheduleRangeDays: Number(input.value) });
  } else if (field === "scheduleType") {
    component.scheduleType = userDashboardPlannerScheduleTypeFilter({ scheduleType: input.value });
  }
  if (!component.scheduleStartDate) {
    component.scheduleStartDate = userDashboardCalendarDateKey(userDashboardStartOfDay(new Date()));
  }
  markUserDashboardChanged(dashboard);
  renderUserDashboard();
}

function updateUserDashboardPlannerScheduleMenuField(input) {
  const state = ensureUserDashboardState();
  const component = userDashboardComponentById((state.contextMenu || {}).componentId || "");
  const dashboard = activeUserDashboard();
  if (!component || component.type !== "plannerSchedule") {
    return;
  }
  const field = input.dataset.dashboardPlannerScheduleMenuField || "";
  if (field === "scheduleType") {
    component.scheduleType = userDashboardPlannerScheduleTypeFilter({ scheduleType: input.value });
  }
  markUserDashboardChanged(dashboard);
  renderUserDashboard();
}

`;
