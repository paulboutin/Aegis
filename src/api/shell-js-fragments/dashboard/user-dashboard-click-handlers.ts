export const SHELL_USER_DASHBOARD_CLICK_HANDLERS_JS = `
function handleUserDashboardOAuthClick(event) {
  const root = document.getElementById("dashboard-screen");
  if (!root || !root.contains(event.target)) {
    return;
  }
  const reconnectOAuthAccount = event.target.closest("[data-dashboard-reconnect-oauth-account]");
  if (reconnectOAuthAccount) {
    event.preventDefault();
    event.stopPropagation();
    closeUserDashboardContextMenu(false);
    if (typeof connectWorkflowOAuthAccount === "function") {
      void connectWorkflowOAuthAccount(reconnectOAuthAccount.dataset.dashboardReconnectOauthConnector || "google-calendar", {
        reconnectAccountId: reconnectOAuthAccount.dataset.dashboardReconnectOauthAccount || ""
      });
    }
    return;
  }
  if (event.target.closest("[data-dashboard-connect-calendar]")) {
    event.preventDefault();
    event.stopPropagation();
    closeUserDashboardContextMenu(false);
    if (typeof connectWorkflowOAuthAccount === "function") {
      void connectWorkflowOAuthAccount("google-calendar");
    }
  }
}

function handleUserDashboardClick(event) {
  const root = document.getElementById("dashboard-screen");
  if (!root || !root.contains(event.target)) {
    return;
  }
  const reconnectOAuthAccount = event.target.closest("[data-dashboard-reconnect-oauth-account]");
  if (reconnectOAuthAccount) {
    event.preventDefault();
    event.stopPropagation();
    closeUserDashboardContextMenu(false);
    if (typeof connectWorkflowOAuthAccount === "function") {
      void connectWorkflowOAuthAccount(reconnectOAuthAccount.dataset.dashboardReconnectOauthConnector || "google-calendar", {
        reconnectAccountId: reconnectOAuthAccount.dataset.dashboardReconnectOauthAccount || ""
      });
    }
    return;
  }
  if (event.target.closest("[data-dashboard-connect-calendar]")) {
    event.preventDefault();
    event.stopPropagation();
    closeUserDashboardContextMenu(false);
    if (typeof connectWorkflowOAuthAccount === "function") {
      void connectWorkflowOAuthAccount("google-calendar");
    }
    return;
  }
  const state = ensureUserDashboardState();
  const dashboard = activeUserDashboard();
  const plannerOverlayClose = event.target.closest("[data-dashboard-planner-artifact-overlay-close]");
  if (plannerOverlayClose) {
    userDashboardPlannerStore().artifactOverlay = null;
    renderUserDashboard();
    return;
  }
  const plannerCalendarActionClose = event.target.closest("[data-dashboard-planner-calendar-action-close]");
  if (plannerCalendarActionClose) {
    const overlay = userDashboardPlannerStore().calendarActionOverlay || null;
    if (overlay && overlay.result && overlay.result.status === "executed" && overlay.result.metadata && overlay.result.metadata.actionMode === "proposal-draft" && !overlay.emailSent) {
      cancelPlannerDashboardCalendarAction();
    } else {
      userDashboardPlannerStore().calendarActionOverlay = null;
    }
    renderUserDashboard();
    return;
  }
  const plannerCalendarCreateClose = event.target.closest("[data-dashboard-planner-calendar-create-close]");
  if (plannerCalendarCreateClose) {
    userDashboardPlannerStore().calendarCreateOverlay = null;
    userDashboardPlannerStore().calendarCreateDraft = null;
    renderUserDashboard();
    return;
  }
  const addType = event.target.closest("[data-dashboard-add-component-type]");
  if (addType) {
    addUserDashboardComponent(addType.dataset.dashboardAddComponentType || "summary", state.contextMenu);
    state.contextMenu = null;
    markUserDashboardChanged(dashboard);
    renderUserDashboard();
    return;
  }
  const categoryButton = event.target.closest("[data-dashboard-create-category]");
  if (categoryButton) {
    createUserDashboardFromCategory(categoryButton.dataset.dashboardCreateCategory || "custom");
    state.contextMenu = null;
    saveUserDashboardState();
    renderUserDashboard();
    return;
  }
  const menuAction = event.target.closest("[data-dashboard-menu-action]");
  if (menuAction) {
    executeUserDashboardMenuAction(menuAction.dataset.dashboardMenuAction || "", menuAction.dataset.dashboardMenuId || "");
    return;
  }
  const componentAction = event.target.closest("[data-dashboard-menu-component-action]");
  if (componentAction) {
    executeUserDashboardComponentMenuAction(componentAction.dataset.dashboardMenuComponentAction || "");
    return;
  }
  if (event.target.closest("[data-dashboard-planner-clear-task-filters]")) {
    clearUserDashboardPlannerTaskFilters();
    return;
  }
  if (event.target.closest("[data-dashboard-planner-clear-chat-filters]")) {
    clearUserDashboardPlannerChatFilters();
    return;
  }
  if (event.target.closest("[data-dashboard-planner-clear-schedule-filters]")) {
    clearUserDashboardPlannerScheduleFilters();
    return;
  }
  if (event.target.closest("[data-dashboard-context-menu]")) {
    return;
  }
  const tab = event.target.closest("[data-dashboard-tab-id]");
  if (tab) {
    state.contextMenu = null;
    state.activeDashboardId = tab.dataset.dashboardTabId || state.activeDashboardId;
    markUserDashboardChanged(activeUserDashboard());
    renderUserDashboard();
    return;
  }
  const newDashboard = event.target.closest("[data-dashboard-new]");
  if (newDashboard) {
    event.preventDefault();
    event.stopPropagation();
    state.contextMenu = {
      kind: "new-dashboard",
      x: state.tabSide === "right" ? Math.max(12, root.clientWidth - 296) : 68,
      y: Math.max(12, newDashboard.getBoundingClientRect().top - root.getBoundingClientRect().top)
    };
    renderUserDashboard();
    return;
  }
  const componentElement = event.target.closest("[data-dashboard-component-id]");
  const component = componentElement ? userDashboardComponentById(componentElement.dataset.dashboardComponentId || "") : null;
  if (component && event.target.closest("[data-dashboard-open-component-settings]")) {
    event.preventDefault();
    event.stopPropagation();
    openUserDashboardComponentMenu(event, component.id, componentElement);
    return;
  }
  if (component && event.target.closest("[data-dashboard-component-settings]")) {
    if (dashboard.locked) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    openUserDashboardComponentMenu(event, component.id, componentElement);
    return;
  }
  if (component && event.target.closest("[data-dashboard-planner-task-filter-menu]")) {
    event.preventDefault();
    event.stopPropagation();
    openUserDashboardPlannerFilterMenu(event, "planner-task-filters", componentElement);
    return;
  }
  if (component && event.target.closest("[data-dashboard-planner-chat-filter-menu]")) {
    event.preventDefault();
    event.stopPropagation();
    openUserDashboardPlannerFilterMenu(event, "planner-chat-filters", componentElement);
    return;
  }
  if (component && event.target.closest("[data-dashboard-planner-schedule-filter-menu]")) {
    event.preventDefault();
    event.stopPropagation();
    openUserDashboardPlannerFilterMenu(event, "planner-schedule-filters", componentElement);
    return;
  }
  const calendarRefresh = event.target.closest("[data-dashboard-calendar-refresh]");
  if (calendarRefresh) {
    closeUserDashboardContextMenu(false);
    refreshUserDashboardCalendarComponent(calendarRefresh);
    return;
  }
  const calendarNav = event.target.closest("[data-dashboard-calendar-nav]");
  if (calendarNav) {
    closeUserDashboardContextMenu(false);
    updateUserDashboardCalendarNavigation(calendarNav);
    return;
  }
  const plannerScheduleNav = event.target.closest("[data-dashboard-planner-schedule-nav]");
  if (plannerScheduleNav) {
    closeUserDashboardContextMenu(false);
    updateUserDashboardPlannerScheduleNavigation(plannerScheduleNav);
    return;
  }
  if (state.contextMenu || document.querySelector("[data-dashboard-context-menu]")) {
    closeUserDashboardContextMenu(true);
    return;
  }
  const workflowButton = event.target.closest("[data-dashboard-open-workflow]");
  if (workflowButton) {
    closeUserDashboardContextMenu(false);
    switchShellView("workflows");
    openWorkflowFromLibrary(workflowButton.dataset.dashboardOpenWorkflow || "");
    return;
  }
  const sessionButton = event.target.closest("[data-dashboard-open-session]");
  if (sessionButton) {
    closeUserDashboardContextMenu(false);
    void selectConversationSession(sessionButton.dataset.dashboardOpenSession || "");
    return;
  }
  const artifactButton = event.target.closest("[data-artifact-run-id]");
  if (artifactButton) {
    closeUserDashboardContextMenu(false);
    void openArtifactPanel(artifactButton.dataset.artifactRunId || "", artifactButton.dataset.artifactPath || "");
    return;
  }
  const inspectorButton = event.target.closest("[data-open-inspector-run-id]");
  if (inspectorButton) {
    closeUserDashboardContextMenu(false);
    void openRunPanel(inspectorButton.dataset.openInspectorRunId || "");
    return;
  }
  if (event.target.closest("[data-dashboard-open-notifications]")) {
    closeUserDashboardContextMenu(false);
    switchShellView("notifications");
    return;
  }
  if (event.target.closest("[data-dashboard-open-connectors]")) {
    closeUserDashboardContextMenu(false);
    shellState.settings.activeCardId = "connectors";
    switchShellView("settings");
    renderSettingsCategories();
    return;
  }
  const openConnectorSettings = event.target.closest("[data-dashboard-open-connector-settings]");
  if (openConnectorSettings) {
    closeUserDashboardContextMenu(false);
    shellState.settings.activeCardId = "connectors";
    shellState.settings.connectors = shellState.settings.connectors || {};
    shellState.settings.connectors.activeConnectorId = openConnectorSettings.dataset.dashboardOpenConnectorSettings || "google-calendar";
    switchShellView("settings");
    renderSettingsCategories();
    return;
  }
  if (event.target.closest("[data-dashboard-planner-refresh]")) {
    closeUserDashboardContextMenu(false);
    refreshPlannerDashboardData();
    return;
  }
  const plannerTaskCreate = event.target.closest("[data-dashboard-planner-task-create]");
  if (plannerTaskCreate) {
    closeUserDashboardContextMenu(false);
    createPlannerDashboardTask(plannerTaskCreate);
    return;
  }
  const plannerTaskClearDone = event.target.closest("[data-dashboard-planner-task-clear-done]");
  if (plannerTaskClearDone) {
    closeUserDashboardContextMenu(false);
    clearCompletedPlannerDashboardTasks();
    return;
  }
  const plannerDatePickerButton = event.target.closest("[data-dashboard-planner-date-picker-button]");
  if (plannerDatePickerButton) {
    closeUserDashboardContextMenu(false);
    openPlannerDashboardDatePicker(plannerDatePickerButton);
    return;
  }
  const plannerTaskEdit = event.target.closest("[data-dashboard-planner-task-edit]");
  if (plannerTaskEdit) {
    closeUserDashboardContextMenu(false);
    userDashboardPlannerStore().editingTaskId = plannerTaskEdit.dataset.dashboardPlannerTaskEdit || "";
    renderUserDashboard();
    return;
  }
  const plannerTaskSave = event.target.closest("[data-dashboard-planner-task-save]");
  if (plannerTaskSave) {
    closeUserDashboardContextMenu(false);
    updatePlannerDashboardTask(plannerTaskSave.dataset.dashboardPlannerTaskSave || "");
    return;
  }
  if (event.target.closest("[data-dashboard-planner-task-cancel-edit]")) {
    closeUserDashboardContextMenu(false);
    userDashboardPlannerStore().editingTaskId = "";
    renderUserDashboard();
    return;
  }
  const plannerTaskDelete = event.target.closest("[data-dashboard-planner-task-delete]");
  if (plannerTaskDelete) {
    closeUserDashboardContextMenu(false);
    archivePlannerDashboardTask(plannerTaskDelete.dataset.dashboardPlannerTaskDelete || "");
    return;
  }
  const plannerTaskToggle = event.target.closest("[data-dashboard-planner-task-toggle]");
  if (plannerTaskToggle) {
    closeUserDashboardContextMenu(false);
    togglePlannerDashboardTask(plannerTaskToggle.dataset.dashboardPlannerTaskToggle || "");
    return;
  }
  const plannerTaskPriority = event.target.closest("[data-dashboard-planner-task-priority-set]");
  if (plannerTaskPriority) {
    closeUserDashboardContextMenu(false);
    const selector = plannerTaskPriority.closest("[data-dashboard-planner-priority-control]");
    if (selector && selector.dataset.dashboardPlannerPriorityMode === "edit") {
      updatePlannerDashboardPrioritySelectorDom(selector, plannerTaskPriority.dataset.dashboardPlannerTaskPriorityValue || "medium");
      closePlannerDashboardSelectorAfterChoice(selector);
      return;
    }
    updatePlannerDashboardTaskPriority(
      plannerTaskPriority.dataset.dashboardPlannerTaskPrioritySet || "",
      plannerTaskPriority.dataset.dashboardPlannerTaskPriorityValue || ""
    );
    return;
  }
  const plannerTaskCreatePriority = event.target.closest("[data-dashboard-planner-task-priority-create]");
  if (plannerTaskCreatePriority) {
    closeUserDashboardContextMenu(false);
    updatePlannerDashboardCreatePriority(plannerTaskCreatePriority);
    return;
  }
  const plannerTaskCreateDuration = event.target.closest("[data-dashboard-planner-task-duration-create-set]");
  if (plannerTaskCreateDuration) {
    closeUserDashboardContextMenu(false);
    updatePlannerDashboardCreateDuration(plannerTaskCreateDuration);
    return;
  }
  const plannerTaskCustomDuration = event.target.closest("[data-dashboard-planner-duration-custom-set]");
  if (plannerTaskCustomDuration) {
    closeUserDashboardContextMenu(false);
    updatePlannerDashboardCustomDuration(plannerTaskCustomDuration);
    return;
  }
  const plannerTimedTaskAction = event.target.closest("[data-dashboard-planner-timed-task-action]");
  if (plannerTimedTaskAction) {
    closeUserDashboardContextMenu(false);
    reschedulePlannerDashboardTimedTask(
      plannerTimedTaskAction.dataset.dashboardPlannerTimedTaskAction || "",
      plannerTimedTaskAction.dataset.dashboardPlannerTimedTaskDirection || "",
      component
    );
    return;
  }
  const plannerTaskSchedule = event.target.closest("[data-dashboard-planner-task-schedule]");
  if (plannerTaskSchedule) {
    closeUserDashboardContextMenu(false);
    schedulePlannerDashboardTask(
      plannerTaskSchedule.dataset.dashboardPlannerTaskSchedule || "",
      plannerTaskSchedule.dataset.dashboardPlannerTaskPreset || "today"
    );
    return;
  }
  const plannerTaskMove = event.target.closest("[data-dashboard-planner-task-move]");
  if (plannerTaskMove) {
    closeUserDashboardContextMenu(false);
    movePlannerDashboardTask(
      plannerTaskMove.dataset.dashboardPlannerTaskMove || "",
      plannerTaskMove.dataset.dashboardPlannerTaskDirection || "down"
    );
    return;
  }
  const plannerCalendarAction = event.target.closest("[data-dashboard-planner-calendar-action]");
  if (plannerCalendarAction) {
    closeUserDashboardContextMenu(false);
    openPlannerDashboardCalendarAction(plannerCalendarAction.dataset.dashboardPlannerCalendarAction || "");
    return;
  }
  const plannerCalendarCancelAction = event.target.closest("[data-dashboard-planner-calendar-cancel-action]");
  if (plannerCalendarCancelAction) {
    closeUserDashboardContextMenu(false);
    openPlannerDashboardCalendarCancelEvent(plannerCalendarCancelAction.dataset.dashboardPlannerCalendarCancelAction || "");
    return;
  }
  const plannerCalendarActionSlotSelect = event.target.closest("[data-dashboard-planner-calendar-action-slot-select]");
  if (plannerCalendarActionSlotSelect) {
    closeUserDashboardContextMenu(false);
    selectPlannerDashboardCalendarActionSlot(plannerCalendarActionSlotSelect);
    return;
  }
  const plannerCalendarActionCustomSelect = event.target.closest("[data-dashboard-planner-calendar-action-custom-select]");
  if (plannerCalendarActionCustomSelect) {
    closeUserDashboardContextMenu(false);
    selectPlannerDashboardCalendarActionCustom();
    return;
  }
  const plannerCalendarActionCancel = event.target.closest("[data-dashboard-planner-calendar-action-cancel]");
  if (plannerCalendarActionCancel) {
    closeUserDashboardContextMenu(false);
    cancelPlannerDashboardCalendarAction();
    return;
  }
  const plannerCalendarCancelEvent = event.target.closest("[data-dashboard-planner-calendar-cancel-event]");
  if (plannerCalendarCancelEvent) {
    closeUserDashboardContextMenu(false);
    startPlannerDashboardCalendarCancelEvent();
    return;
  }
  const plannerCalendarCancelEventConfirm = event.target.closest("[data-dashboard-planner-calendar-cancel-event-confirm]");
  if (plannerCalendarCancelEventConfirm) {
    closeUserDashboardContextMenu(false);
    executePlannerDashboardCalendarCancelEvent(plannerCalendarCancelEventConfirm);
    return;
  }
  const plannerCalendarActionExecute = event.target.closest("[data-dashboard-planner-calendar-action-execute]");
  if (plannerCalendarActionExecute) {
    closeUserDashboardContextMenu(false);
    executePlannerDashboardCalendarAction(plannerCalendarActionExecute);
    return;
  }
  const plannerCalendarDraftSend = event.target.closest("[data-dashboard-planner-calendar-draft-send]");
  if (plannerCalendarDraftSend) {
    closeUserDashboardContextMenu(false);
    sendPlannerDashboardCalendarDraft();
    return;
  }
  const plannerCalendarDraftDelete = event.target.closest("[data-dashboard-planner-calendar-draft-delete]");
  if (plannerCalendarDraftDelete) {
    closeUserDashboardContextMenu(false);
    deletePlannerDashboardCalendarDraft();
    return;
  }
  const plannerCalendarDeleteCancel = event.target.closest("[data-dashboard-planner-calendar-delete-cancel]");
  if (plannerCalendarDeleteCancel) {
    closeUserDashboardContextMenu(false);
    setPlannerDashboardCalendarDraftDeleteConfirm(false);
    return;
  }
  const plannerCalendarActionCustomToggle = event.target.closest("[data-dashboard-planner-calendar-action-custom-toggle]");
  if (plannerCalendarActionCustomToggle) {
    closeUserDashboardContextMenu(false);
    togglePlannerDashboardCalendarActionCustom();
    return;
  }
  const plannerCalendarCreateType = event.target.closest("[data-dashboard-planner-calendar-create-type]");
  if (plannerCalendarCreateType) {
    updatePlannerDashboardCalendarCreateField("itemType", plannerCalendarCreateType.dataset.dashboardPlannerCalendarCreateType || "event", true);
    return;
  }
  const plannerCalendarCreateWeekday = event.target.closest("[data-dashboard-planner-calendar-create-weekday]");
  if (plannerCalendarCreateWeekday) {
    togglePlannerDashboardCalendarCreateWeekday(plannerCalendarCreateWeekday.dataset.dashboardPlannerCalendarCreateWeekday || "");
    return;
  }
  if (event.target.closest("[data-dashboard-planner-calendar-create-save]")) {
    savePlannerDashboardCalendarCreate();
    return;
  }
  const calendarCreateLane = event.target.closest("[data-dashboard-calendar-create-lane]");
  if (calendarCreateLane && state.suppressNextCalendarCreateClick) {
    state.suppressNextCalendarCreateClick = false;
    return;
  }
  if (calendarCreateLane && !event.target.closest(".user-dashboard-calendar-timed-event, button, input, select, textarea, a")) {
    openPlannerDashboardCalendarCreate(calendarCreateLane, event);
    return;
  }
  const plannerOpenArtifact = event.target.closest("[data-dashboard-planner-open-artifact]");
  if (plannerOpenArtifact) {
    closeUserDashboardContextMenu(false);
    openPlannerDashboardArtifact(
      plannerOpenArtifact.dataset.dashboardPlannerOpenArtifact || "",
      plannerOpenArtifact.dataset.dashboardPlannerOpenArtifactFallback || ""
    );
    return;
  }
  const plannerArtifactSelect = event.target.closest("[data-dashboard-planner-artifact-select]");
  if (plannerArtifactSelect) {
    closeUserDashboardContextMenu(false);
    userDashboardPlannerStore().selectedArtifactId = plannerArtifactSelect.dataset.dashboardPlannerArtifactSelect || "";
    renderUserDashboard();
    return;
  }
  const plannerClassifyArtifact = event.target.closest("[data-dashboard-planner-classify-artifact]");
  if (plannerClassifyArtifact) {
    closeUserDashboardContextMenu(false);
    classifyPlannerDashboardArtifact(
      plannerClassifyArtifact.dataset.dashboardPlannerClassifyArtifact || "",
      plannerClassifyArtifact.dataset.dashboardPlannerItemType || ""
    );
    return;
  }
  const plannerReassessArtifact = event.target.closest("[data-dashboard-planner-reassess-artifact]");
  if (plannerReassessArtifact) {
    closeUserDashboardContextMenu(false);
    reassessPlannerDashboardArtifact(plannerReassessArtifact.dataset.dashboardPlannerReassessArtifact || "");
    return;
  }
  const plannerConflictSuppress = event.target.closest("[data-dashboard-planner-conflict-suppress]");
  if (plannerConflictSuppress) {
    closeUserDashboardContextMenu(false);
    suppressPlannerDashboardConflict(plannerConflictSuppress.dataset.dashboardPlannerConflictSuppress || "");
    return;
  }
  const plannerConflictSuppressGroup = event.target.closest("[data-dashboard-planner-conflict-suppress-group]");
  if (plannerConflictSuppressGroup) {
    closeUserDashboardContextMenu(false);
    suppressPlannerDashboardConflictGroup(plannerConflictSuppressGroup.dataset.dashboardPlannerConflictSuppressGroup || "");
    return;
  }
  const plannerConflictSuppressArtifact = event.target.closest("[data-dashboard-planner-conflict-suppress-artifact]");
  if (plannerConflictSuppressArtifact) {
    closeUserDashboardContextMenu(false);
    suppressPlannerDashboardConflictsByArtifact(plannerConflictSuppressArtifact.dataset.dashboardPlannerConflictSuppressArtifact || "");
    return;
  }
  const plannerConflictUnsuppress = event.target.closest("[data-dashboard-planner-conflict-unsuppress]");
  if (plannerConflictUnsuppress) {
    closeUserDashboardContextMenu(false);
    unsuppressPlannerDashboardConflict(plannerConflictUnsuppress.dataset.dashboardPlannerConflictUnsuppress || "");
    return;
  }
  const plannerConflictUnsuppressGroup = event.target.closest("[data-dashboard-planner-conflict-unsuppress-group]");
  if (plannerConflictUnsuppressGroup) {
    closeUserDashboardContextMenu(false);
    unsuppressPlannerDashboardConflictGroup(plannerConflictUnsuppressGroup.dataset.dashboardPlannerConflictUnsuppressGroup || "");
    return;
  }
  const plannerChatReset = event.target.closest("[data-dashboard-planner-chat-reset]");
  if (plannerChatReset) {
    closeUserDashboardContextMenu(false);
    resetPlannerDashboardChat();
    return;
  }
  const plannerChatSubmit = event.target.closest("[data-dashboard-planner-chat-submit]");
  if (plannerChatSubmit) {
    closeUserDashboardContextMenu(false);
    submitPlannerDashboardQuestion(plannerChatSubmit);
    return;
  }
  const plannerChatDictation = event.target.closest("[data-dashboard-planner-chat-dictation]");
  if (plannerChatDictation) {
    closeUserDashboardContextMenu(false);
    togglePlannerDashboardChatDictation(plannerChatDictation);
    return;
  }
  closeUserDashboardContextMenu(false);
}

`;
