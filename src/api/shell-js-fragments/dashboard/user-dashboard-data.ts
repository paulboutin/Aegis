export const SHELL_USER_DASHBOARD_DATA_JS = `
function refreshUserDashboardConnectorAccounts(dashboard) {
  const catalogs = shellState.settingsCatalogs || {};
  if (catalogs.userDashboardConnectorRefreshPending) {
    return;
  }
  const components = dashboard && Array.isArray(dashboard.components) ? dashboard.components : [];
  const visibleTypes = components.filter(function(component) {
    return component.collapsed !== true;
  }).map(function(component) {
    return component.type;
  });
  const now = Date.now();
  const lastRefreshAt = Number(catalogs.userDashboardConnectorRefreshAt || 0);
  const canPollVisibleConnectors = !lastRefreshAt || now - lastRefreshAt > 30000;
  const calendarVisible = visibleTypes.indexOf("calendar") >= 0 || visibleTypes.some(function(type) {
    return String(type || "").indexOf("planner") === 0;
  });
  const gmailAccounts = (catalogs.oauthAccountsByConnector || {}).gmail;
  const calendarAccounts = (catalogs.oauthAccountsByConnector || {})["google-calendar"];
  const googleMeetAccounts = (catalogs.oauthAccountsByConnector || {})["google-meet"];
  const zoomAccounts = (catalogs.oauthAccountsByConnector || {}).zoom;
  const needsGmail = !Array.isArray(gmailAccounts) && !Array.isArray(catalogs.oauthAccounts);
  const needsCalendar = !Array.isArray(calendarAccounts);
  const needsGoogleMeet = !Array.isArray(googleMeetAccounts) || (calendarVisible && canPollVisibleConnectors && !googleMeetAccounts.length);
  const needsZoom = !Array.isArray(zoomAccounts) || (calendarVisible && canPollVisibleConnectors && !zoomAccounts.length);
  const needsPlaid = !catalogs.plaidConnections;
  if (!needsGmail && !needsCalendar && !needsGoogleMeet && !needsZoom && !needsPlaid) {
    return;
  }
  catalogs.userDashboardConnectorRefreshPending = true;
  catalogs.userDashboardConnectorRefreshAt = now;
  Promise.all([
    needsGmail && typeof loadWorkflowOAuthAccountsForConnector === "function" ? loadWorkflowOAuthAccountsForConnector("gmail", visibleTypes.indexOf("email") >= 0 || calendarVisible) : Promise.resolve([]),
    needsCalendar && typeof loadWorkflowOAuthAccountsForConnector === "function" ? loadWorkflowOAuthAccountsForConnector("google-calendar", calendarVisible) : Promise.resolve([]),
    needsGoogleMeet && typeof loadWorkflowOAuthAccountsForConnector === "function" ? loadWorkflowOAuthAccountsForConnector("google-meet", calendarVisible) : Promise.resolve([]),
    needsZoom && typeof loadWorkflowOAuthAccountsForConnector === "function" ? loadWorkflowOAuthAccountsForConnector("zoom", calendarVisible) : Promise.resolve([]),
    needsPlaid && typeof loadPlaidConnections === "function" ? loadPlaidConnections(true) : Promise.resolve(null)
  ]).then(function() {
    if (shellState.view === "dashboard") {
      renderUserDashboardOrDefer();
    }
  }).finally(function() {
    catalogs.userDashboardConnectorRefreshPending = false;
  });
}

function userDashboardHasConnectedAccounts(connectorId) {
  return userDashboardConnectorAccounts(connectorId).some(function(account) {
    return account && account.status === "connected";
  });
}

function refreshUserDashboardCalendarComponents(dashboard) {
  const components = dashboard && Array.isArray(dashboard.components) ? dashboard.components : [];
  components.filter(function(component) {
    return component.type === "calendar" && component.collapsed !== true;
  }).forEach(function(component) {
    loadUserDashboardCalendarEvents(component);
  });
}

function refreshUserDashboardCalendarViews() {
  const store = userDashboardCalendarEventStore();
  Object.keys(store.cache || {}).forEach(function(key) {
    if (store.cache[key]) {
      store.cache[key].loadedAt = "";
    }
  });
  store.pending = {};
  refreshUserDashboardCalendarComponents(activeUserDashboard());
}

function refreshUserDashboardPlannerComponents(dashboard) {
  const components = dashboard && Array.isArray(dashboard.components) ? dashboard.components : [];
  const visible = components.some(function(component) {
    const type = String(component.type || "");
    return (type === "email" || type === "calendar" || type.indexOf("planner") === 0) && component.collapsed !== true;
  });
  if (visible) {
    loadUserDashboardPlannerData(false);
  }
}

function userDashboardRemoteDataIsFresh(loadedAt) {
  const timestamp = Date.parse(String(loadedAt || ""));
  return Number.isFinite(timestamp) && Date.now() - timestamp < USER_DASHBOARD_REMOTE_DATA_TTL_MS;
}

function userDashboardHasVisiblePlannerComponents(dashboard) {
  const components = dashboard && Array.isArray(dashboard.components) ? dashboard.components : [];
  return components.some(function(component) {
    const type = String(component.type || "");
    return type.indexOf("planner") === 0 && component.collapsed !== true;
  });
}

function userDashboardPlannerStore() {
  const state = ensureUserDashboardState();
  if (!state.planner) {
    state.planner = {
      pending: false,
      refreshing: false,
      loadedAt: "",
      error: "",
      statuses: [],
      tasks: [],
      calendarTasks: [],
      emailArtifacts: [],
      artifacts: [],
      meetings: [],
      timeOff: [],
      conflicts: [],
      artifactOverlay: null,
      calendarActionOverlay: null,
      calendarCreateOverlay: null,
      calendarCreateDraft: null,
      selectedArtifactId: "",
      chatPending: false,
      chatDraft: "",
      chatError: "",
      chatMessages: [],
      chatRuntime: {
        access: typeof savedCoordinatorPermission === "function" ? savedCoordinatorPermission(shellState.coordinatorProfile) : "default",
        provider: shellState.coordinatorProfile && shellState.coordinatorProfile.provider || "codex",
        model: shellState.coordinatorProfile && shellState.coordinatorProfile.model || ""
      },
      chatFilters: {
        source: "",
        itemType: "",
        from: "",
        to: ""
      },
      taskFilters: {
        source: "",
        priority: "",
        state: "",
        scheduled: ""
      },
      taskDraft: userDashboardPlannerEmptyTaskDraft()
    };
  }
  if (!state.planner.taskFilters) {
    state.planner.taskFilters = {
      source: "",
      priority: "",
      state: "",
      scheduled: ""
    };
  }
  if (!state.planner.taskFiltersOpenDoneDefaultV1) {
    if (state.planner.taskFilters.state === "open") {
      state.planner.taskFilters.state = "";
    }
    state.planner.taskFiltersOpenDoneDefaultV1 = true;
  }
  if (!state.planner.taskDraft) {
    state.planner.taskDraft = userDashboardPlannerEmptyTaskDraft();
  }
  if (!state.planner.chatFilters) {
    state.planner.chatFilters = {
      source: "",
      itemType: "",
      from: "",
      to: ""
    };
  }
  if (!Array.isArray(state.planner.chatMessages)) {
    state.planner.chatMessages = [];
  }
  if (typeof state.planner.chatDraft !== "string") {
    state.planner.chatDraft = "";
  }
  if (!state.planner.chatRuntime) {
    state.planner.chatRuntime = {
      access: typeof savedCoordinatorPermission === "function" ? savedCoordinatorPermission(shellState.coordinatorProfile) : "default",
      provider: shellState.coordinatorProfile && shellState.coordinatorProfile.provider || "codex",
      model: shellState.coordinatorProfile && shellState.coordinatorProfile.model || ""
    };
  }
  return state.planner;
}

function loadUserDashboardPlannerData(force) {
  const store = userDashboardPlannerStore();
  if (store.pending || (!force && userDashboardRemoteDataIsFresh(store.loadedAt))) {
    return;
  }
  store.pending = true;
  store.error = "";
  Promise.all([
    shellRequest("/planner/sources/status").catch(function(error) {
      store.error = error.message || "Unable to load planner source status.";
      return null;
    }),
    shellRequest(userDashboardPlannerTaskQueryPath()).catch(function(error) {
      store.error = error.message || "Unable to load planner tasks.";
      return null;
    }),
    shellRequest("/planner/tasks?state=open&limit=100").catch(function(error) {
      store.error = error.message || "Unable to load planner calendar tasks.";
      return null;
    }),
    shellRequest("/planner/artifacts?status=active&limit=8").catch(function(error) {
      store.error = error.message || "Unable to load planner artifacts.";
      return null;
    }),
    shellRequest("/planner/artifacts?source=gmail&status=active&limit=8").catch(function(error) {
      store.error = error.message || "Unable to load planner email artifacts.";
      return null;
    }),
    shellRequest("/planner/meetings?status=active&limit=200").catch(function(error) {
      store.error = error.message || "Unable to load planner meetings.";
      return null;
    }),
    shellRequest("/planner/time-off?status=active&limit=200").catch(function(error) {
      store.error = error.message || "Unable to load planner time off.";
      return null;
    }),
    shellRequest("/planner/conflicts?limit=100&includeAllowed=true").catch(function(error) {
      store.error = error.message || "Unable to load planner conflicts.";
      return null;
    }),
    shellRequest("/planner/conflicts?limit=100&includeAllowed=true&status=suppressed").catch(function(error) {
      store.error = error.message || "Unable to load accepted planner overlaps.";
      return null;
    })
  ]).then(function(results) {
    if (Array.isArray(results[0])) {
      store.statuses = results[0];
    }
    if (Array.isArray(results[1])) {
      store.tasks = results[1].filter(function(task) {
        return (store.taskFilters || {}).state || task.state !== "archived";
      });
    }
    if (Array.isArray(results[2])) {
      store.calendarTasks = results[2];
    }
    if (Array.isArray(results[3])) {
      store.artifacts = results[3];
    }
    if (Array.isArray(results[4])) {
      store.emailArtifacts = results[4];
    }
    if (Array.isArray(results[5])) {
      store.meetings = results[5];
    }
    if (Array.isArray(results[6])) {
      store.timeOff = results[6];
    }
    if (Array.isArray(results[7]) || Array.isArray(results[8])) {
      store.conflicts = userDashboardUniquePlannerConflicts([].concat(
        Array.isArray(results[7]) ? results[7] : Array.isArray(store.conflicts) ? store.conflicts : [],
        Array.isArray(results[8]) ? results[8] : []
      ));
    }
    if (!store.selectedArtifactId && store.artifacts.length) {
      store.selectedArtifactId = store.artifacts[0].id || "";
    }
    store.loadedAt = new Date().toISOString();
  }).finally(function() {
    store.pending = false;
    if (shellState.view === "dashboard") {
      renderUserDashboardOrDefer();
    }
  });
}

function userDashboardUniquePlannerConflicts(conflicts) {
  const seen = {};
  return (Array.isArray(conflicts) ? conflicts : []).filter(function(conflict) {
    const id = conflict && conflict.id ? String(conflict.id) : "";
    if (!id || seen[id]) {
      return false;
    }
    seen[id] = true;
    return true;
  });
}

function userDashboardPlannerTaskQueryPath() {
  const filters = userDashboardPlannerStore().taskFilters || {};
  const params = new URLSearchParams();
  params.set("limit", "12");
  if (filters.source) {
    params.set("source", filters.source);
  }
  if (filters.priority) {
    params.set("priority", filters.priority);
  }
  if (filters.state) {
    params.set("state", filters.state);
  }
  if (filters.scheduled === "unscheduled") {
    params.set("scheduledDate", "null");
  } else if (filters.scheduled === "today") {
    params.set("scheduledDate", userDashboardPlannerDateOffset(0));
  } else if (filters.scheduled === "tomorrow") {
    params.set("scheduledDate", userDashboardPlannerDateOffset(1));
  } else if (filters.scheduled === "next-week") {
    params.set("scheduledDate", userDashboardPlannerDateOffset(7));
  }
  return "/planner/tasks?" + params.toString();
}

function userDashboardPlannerEmptyTaskDraft() {
  return {
    title: "",
    priority: "medium",
    dueDate: "",
    durationMinutes: 30
  };
}

function userDashboardPlannerDateOffset(days) {
  const date = new Date();
  date.setDate(date.getDate() + Number(days || 0));
  return date.toISOString().slice(0, 10);
}

function reloadUserDashboardPlannerAndCalendarData() {
  const store = userDashboardPlannerStore();
  store.loadedAt = "";
  loadUserDashboardPlannerData(true);
  refreshUserDashboardCalendarViews();
}

function refreshUserDashboardGoogleCalendarAfterReconnect() {
  const store = userDashboardPlannerStore();
  refreshUserDashboardCalendarViews();
  if (store.refreshing) {
    loadUserDashboardPlannerData(true);
    return;
  }
  store.refreshing = true;
  store.error = "";
  shellRequest("/planner/refresh", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sources: ["google-calendar"] })
  }).then(function() {
    reloadUserDashboardPlannerAndCalendarData();
  }).catch(function(error) {
    store.error = error.message || "Planner calendar refresh failed.";
    loadUserDashboardPlannerData(true);
  }).finally(function() {
    store.refreshing = false;
    if (shellState.view === "dashboard") {
      renderUserDashboardOrDefer();
    }
  });
}

function refreshPlannerDashboardData() {
  const store = userDashboardPlannerStore();
  if (store.refreshing) {
    return;
  }
  store.refreshing = true;
  store.error = "";
  if (typeof loadWorkflowOAuthAccountsForConnector === "function") {
    void Promise.all([
      loadWorkflowOAuthAccountsForConnector("gmail", true),
      loadWorkflowOAuthAccountsForConnector("google-calendar", true),
      loadWorkflowOAuthAccountsForConnector("google-meet", true),
      loadWorkflowOAuthAccountsForConnector("zoom", true),
      loadWorkflowOAuthAccountsForConnector("slack", true)
    ]).then(function() {
      if (shellState.view === "dashboard") {
        renderUserDashboardOrDefer();
      }
    });
  }
  shellRequest("/planner/refresh", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({})
  }).then(function() {
    store.taskDraft = userDashboardPlannerEmptyTaskDraft();
    reloadUserDashboardPlannerAndCalendarData();
  }).catch(function(error) {
    store.error = error.message || "Planner refresh failed.";
  }).finally(function() {
    store.refreshing = false;
    if (shellState.view === "dashboard") {
      renderUserDashboardOrDefer();
    }
  });
}

function refreshUserDashboardPlannerCalendarSource(component) {
  const dashboard = activeUserDashboard();
  if (!userDashboardHasVisiblePlannerComponents(dashboard)) {
    return;
  }
  const accounts = userDashboardEffectiveCalendarAccounts(component);
  if (!accounts.length) {
    return;
  }
  const store = userDashboardPlannerStore();
  if (store.refreshing) {
    return;
  }
  const windowRange = userDashboardCalendarWindow(component);
  const accountIds = accounts.map(function(account) { return account.id || ""; }).filter(Boolean);
  const body = {
    sources: ["google-calendar"],
    startDate: windowRange.timeMin,
    endDate: windowRange.timeMax
  };
  if (accountIds.length === 1) {
    body.accountId = accountIds[0];
  }
  store.refreshing = true;
  store.error = "";
  shellRequest("/planner/refresh", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  }).then(function() {
    reloadUserDashboardPlannerAndCalendarData();
  }).catch(function(error) {
    store.error = error.message || "Planner calendar refresh failed.";
  }).finally(function() {
    store.refreshing = false;
    if (shellState.view === "dashboard") {
      renderUserDashboardOrDefer();
    }
  });
}

function userDashboardCalendarEventStore() {
  const state = ensureUserDashboardState();
  if (!state.calendarEvents) {
    state.calendarEvents = { cache: {}, pending: {} };
  }
  if (!state.calendarEvents.cache) {
    state.calendarEvents.cache = {};
  }
  if (!state.calendarEvents.pending) {
    state.calendarEvents.pending = {};
  }
  return state.calendarEvents;
}

function clearUserDashboardPlannerScheduleScroll() {
  const state = ensureUserDashboardState();
  const dashboard = activeUserDashboard();
  state.calendarScroll = state.calendarScroll || {};
  (dashboard && Array.isArray(dashboard.components) ? dashboard.components : []).forEach(function(component) {
    if (component && component.type === "plannerSchedule") {
      delete state.calendarScroll[userDashboardPlannerScheduleScrollKey(component)];
    }
  });
}

function loadUserDashboardCalendarEvents(component) {
  const accounts = userDashboardEffectiveCalendarAccounts(component);
  if (!accounts.length) {
    return;
  }
  const windowRange = userDashboardCalendarWindow(component);
  const accountIds = accounts.map(function(account) { return account.id || ""; }).filter(Boolean);
  const key = userDashboardCalendarCacheKey(component, windowRange, accountIds);
  const store = userDashboardCalendarEventStore();
  if (store.cache[key] && userDashboardRemoteDataIsFresh(store.cache[key].loadedAt)) {
    return;
  }
  if (store.pending[key]) {
    return;
  }
  const previous = store.cache[key] || null;
  store.pending[key] = true;
  shellRequest("/dashboard/calendar/events", {
    method: "POST",
    body: JSON.stringify({
      accountIds,
      timeMin: windowRange.timeMin,
      timeMax: windowRange.timeMax,
      maxResults: userDashboardCalendarMaxResults(component.viewMode || "week", accountIds.length)
    })
  }).then(function(result) {
    store.cache[key] = Object.assign({ events: [], errors: [] }, result || {}, {
      loadedAt: new Date().toISOString()
    });
  }).catch(function(error) {
    store.cache[key] = Object.assign({}, previous || {}, {
      generatedAt: new Date().toISOString(),
      timeMin: windowRange.timeMin,
      timeMax: windowRange.timeMax,
      accounts: accounts.map(function(account) {
        return { id: account.id || "", label: userDashboardAccountLabel(account, "Google Calendar") };
      }),
      events: previous && Array.isArray(previous.events) ? previous.events : [],
      errors: [{ accountId: "", message: error.message || "Unable to load calendar events." }],
      loadedAt: new Date().toISOString()
    });
  }).finally(function() {
    delete store.pending[key];
    if (shellState.view === "dashboard") {
      renderUserDashboardOrDefer();
    }
  });
}

function userDashboardEffectiveCalendarAccounts(component) {
  return userDashboardSelectedAccounts(component, "google-calendar").filter(function(account) {
    return account && account.id && account.status === "connected";
  });
}

function userDashboardCalendarCacheEntry(component) {
  const accounts = userDashboardEffectiveCalendarAccounts(component);
  const windowRange = userDashboardCalendarWindow(component);
  const accountIds = accounts.map(function(account) { return account.id || ""; }).filter(Boolean);
  const key = userDashboardCalendarCacheKey(component, windowRange, accountIds);
  const store = userDashboardCalendarEventStore();
  return {
    key,
    pending: Boolean(store.pending[key]),
    value: store.cache[key] || null,
    accounts,
    windowRange
  };
}

function userDashboardCalendarCacheKey(component, windowRange, accountIds) {
  return [
    component.id || "calendar",
    component.viewMode || "week",
    userDashboardCalendarWeekStart(component),
    accountIds.join(","),
    windowRange.timeMin,
    windowRange.timeMax
  ].join("|");
}

function userDashboardCalendarMaxResults(viewMode, accountCount) {
  const perView = viewMode === "day" ? 40 : viewMode === "month" ? 160 : viewMode === "cards" ? 80 : 100;
  return Math.max(20, Math.min(250, perView * Math.max(1, accountCount || 1)));
}

function userDashboardCalendarWindow(component) {
  const anchor = userDashboardCalendarStartDate(component);
  const view = userDashboardCalendarViewMode(component);
  const weekStart = userDashboardCalendarWeekStart(component);
  if (view === "day") {
    const start = userDashboardStartOfDay(anchor);
    const end = userDashboardAddDays(start, 1);
    return { view, weekStart, timeMin: start.toISOString(), timeMax: end.toISOString(), label: start.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }) };
  }
  if (view === "month") {
    const monthStart = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const monthEnd = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 1);
    const start = userDashboardStartOfWeek(monthStart, weekStart);
    const end = userDashboardAddDays(userDashboardStartOfWeek(userDashboardAddDays(monthEnd, -1), weekStart), 7);
    return { view, weekStart, timeMin: start.toISOString(), timeMax: end.toISOString(), label: monthStart.toLocaleDateString([], { month: "long", year: "numeric" }) };
  }
  if (view === "cards") {
    const start = userDashboardStartOfDay(anchor);
    const end = userDashboardAddDays(start, 14);
    return { view, weekStart, timeMin: start.toISOString(), timeMax: end.toISOString(), label: start.toLocaleDateString([], { month: "short", day: "numeric" }) + " - " + userDashboardAddDays(end, -1).toLocaleDateString([], { month: "short", day: "numeric" }) };
  }
  const start = userDashboardStartOfWeek(anchor, weekStart);
  const end = userDashboardAddDays(start, 7);
  return { view, weekStart, timeMin: start.toISOString(), timeMax: end.toISOString(), label: "Week of " + start.toLocaleDateString([], { month: "short", day: "numeric" }) };
}

function userDashboardCalendarWeekStart(component) {
  return component && component.weekStart === "sunday" ? "sunday" : "monday";
}

function userDashboardCalendarStartDate(component) {
  const value = component && /^\\d{4}-\\d{2}-\\d{2}$/.test(String(component.calendarStartDate || "")) ? String(component.calendarStartDate) : "";
  if (value) {
    return userDashboardCalendarDateFromValue(value);
  }
  return userDashboardStartOfDay(new Date());
}

function userDashboardStartOfDay(value) {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate());
}

function userDashboardStartOfWeek(value, weekStart) {
  const start = userDashboardStartOfDay(value);
  const day = start.getDay();
  const offset = weekStart === "sunday" ? -day : day === 0 ? -6 : 1 - day;
  return userDashboardAddDays(start, offset);
}

function userDashboardAddDays(value, days) {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate() + days);
}

`;
