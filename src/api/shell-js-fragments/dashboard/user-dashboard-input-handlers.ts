export const SHELL_USER_DASHBOARD_INPUT_HANDLERS_JS = `
function handleUserDashboardKeydown(event) {
  if (event.key === "Escape" && userDashboardPlannerStore().calendarActionOverlay) {
    userDashboardPlannerStore().calendarActionOverlay = null;
    renderUserDashboard();
    return;
  }
  if (event.key === "Escape" && userDashboardPlannerStore().calendarCreateOverlay) {
    userDashboardPlannerStore().calendarCreateOverlay = null;
    userDashboardPlannerStore().calendarCreateDraft = null;
    renderUserDashboard();
    return;
  }
  if (event.key === "Escape" && userDashboardPlannerStore().artifactOverlay) {
    userDashboardPlannerStore().artifactOverlay = null;
    renderUserDashboard();
    return;
  }
  const textarea = event.target && event.target.closest ? event.target.closest("[data-dashboard-planner-chat-query]") : null;
  if (!textarea || event.key !== "Enter" || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey || event.isComposing) {
    return;
  }
  event.preventDefault();
  const component = textarea.closest("[data-dashboard-component-id]");
  const submitButton = component ? component.querySelector("[data-dashboard-planner-chat-submit]") : null;
  if (submitButton) {
    submitPlannerDashboardQuestion(submitButton);
  }
}

function handleUserDashboardInput(event) {
  const root = document.getElementById("dashboard-screen");
  if (!root || !root.contains(event.target)) {
    return;
  }
  const dashboard = activeUserDashboard();
  if (event.target.matches("[data-dashboard-planner-task-filter]")) {
    updateUserDashboardPlannerTaskFilter(event.target);
    return;
  }
  if (event.target.matches("[data-dashboard-planner-calendar-action-custom-field]")) {
    updatePlannerDashboardCalendarActionCustomField(event.target);
    return;
  }
  if (event.target.matches("[data-dashboard-planner-calendar-action-proposal-field]")) {
    updatePlannerDashboardCalendarActionProposalField(event.target);
    return;
  }
  if (event.target.matches("[data-dashboard-planner-calendar-action-note]")) {
    updatePlannerDashboardCalendarActionNote(event.target);
    return;
  }
  if (event.target.matches("[data-dashboard-planner-calendar-email-body]")) {
    updatePlannerDashboardCalendarEmailBody(event.target);
    return;
  }
  if (event.target.matches("[data-dashboard-planner-calendar-create-field]")) {
    const field = event.target.dataset.dashboardPlannerCalendarCreateField || "";
    updatePlannerDashboardCalendarCreateField(
      field,
      event.target.type === "checkbox" ? event.target.checked : String(event.target.value || ""),
      field === "allDay"
    );
    return;
  }
  if (event.target.matches("[data-dashboard-planner-task-title], [data-dashboard-planner-task-due]")) {
    syncPlannerDashboardCreateDraftFromDom(event.target.closest(".planner-task-create"));
    return;
  }
  if (event.target.matches("[data-dashboard-planner-task-duration]")) {
    if (event.type === "change") {
      updatePlannerDashboardTaskDuration(event.target);
    } else {
      updatePlannerDashboardTaskDurationPreview(event.target);
    }
    return;
  }
  if (event.target.matches("[data-dashboard-planner-date-picker-native]")) {
    syncPlannerDashboardDatePicker(event.target);
    return;
  }
  if (event.target.matches("[data-dashboard-planner-chat-filter]")) {
    updateUserDashboardPlannerChatFilter(event.target);
    return;
  }
  if (event.target.matches("[data-dashboard-planner-chat-query]")) {
    userDashboardPlannerStore().chatDraft = String(event.target.value || "");
    return;
  }
  if (event.target.matches("[data-dashboard-planner-chat-runtime]")) {
    updateUserDashboardPlannerChatRuntime(event.target);
    return;
  }
  if (event.target.matches("[data-dashboard-planner-schedule-field]")) {
    updateUserDashboardPlannerScheduleField(event.target);
    return;
  }
  if (event.target.matches("[data-dashboard-planner-schedule-menu-field]")) {
    updateUserDashboardPlannerScheduleMenuField(event.target);
    return;
  }
  if (event.target.matches("[data-dashboard-calendar-view]")) {
    updateUserDashboardCalendarView(event.target);
    return;
  }
  if (dashboard.locked) {
    return;
  }
  if (event.target.matches("[data-dashboard-account-color]")) {
    updateUserDashboardAccountColor(event.target);
    return;
  }
  if (event.target.matches("[data-dashboard-name-input]")) {
    dashboard.name = String(event.target.value || "Dashboard").trim() || "Dashboard";
    markUserDashboardChanged(dashboard);
    renderUserDashboardTabsOnly();
    return;
  }
  if (event.target.matches("[data-dashboard-menu-component-field]")) {
    updateUserDashboardComponentFromMenu(event.target);
    return;
  }
  const componentElement = event.target.closest("[data-dashboard-component-id]");
  const component = componentElement ? userDashboardComponentById(componentElement.dataset.dashboardComponentId || "") : null;
  if (component && event.target.matches("[data-dashboard-component-note]")) {
    component.note = String(event.target.value || "");
    markUserDashboardChanged(dashboard);
  }
}

function updateUserDashboardAccountColor(input) {
  const accountId = String(input.dataset.dashboardAccountId || "");
  const color = userDashboardValidAccountColor(input.value);
  if (!accountId || !color) {
    return;
  }
  const state = ensureUserDashboardState();
  const accounts = userDashboardConnectorAccounts("google-calendar");
  const duplicate = accounts.some(function(account) {
    const otherId = String(account.id || "");
    return otherId && otherId !== accountId && userDashboardCalendarAccountColor(otherId) === color;
  });
  if (duplicate) {
    renderUserDashboard();
    return;
  }
  state.accountColors = normalizeUserDashboardAccountColors(state.accountColors);
  state.accountColors[accountId] = color;
  markUserDashboardChanged(activeUserDashboard());
  renderUserDashboard();
}

function updateUserDashboardPlannerTaskFilter(input) {
  const store = userDashboardPlannerStore();
  const field = input.dataset.dashboardPlannerTaskFilter || "";
  store.taskFilters = store.taskFilters || {};
  store.taskFilters[field] = String(input.value || "");
  store.loadedAt = "";
  loadUserDashboardPlannerData(true);
  renderUserDashboard();
}

function updateUserDashboardPlannerChatFilter(input) {
  const store = userDashboardPlannerStore();
  const field = input.dataset.dashboardPlannerChatFilter || "";
  store.chatFilters = store.chatFilters || {};
  store.chatFilters[field] = String(input.value || "");
  renderUserDashboard();
}

function renderUserDashboardTabsOnly() {
  const root = document.getElementById("dashboard-screen");
  const tabs = root ? root.querySelector(".user-dashboard-tabs") : null;
  const state = ensureUserDashboardState();
  const dashboard = activeUserDashboard();
  if (tabs) {
    tabs.outerHTML = userDashboardTabsHtml(state, dashboard);
  }
}
`;
