export const SHELL_SETTINGS_CORE_JS = `
function renderSettingsCategories() {
  const grid = document.getElementById("settings-category-grid");
  if (!grid) {
    return;
  }
  if (shellState.view !== "settings") {
    return;
  }
  if (settingsInteractiveSurfaceOpen()) {
    return;
  }
  if (shellState.settings.activeCardId) {
    if (settingsDetailAutoRefreshBlocked()) {
      return;
    }
    renderSettingsDetail();
    return;
  }
  grid.innerHTML = settingsCategorySections().map(settingsCategorySectionHtml).join("");
}

function settingsInteractiveSurfaceOpen() {
  const builder = shellState.settings && shellState.settings.workflowBuilder ? shellState.settings.workflowBuilder : {};
  if (builder.settingsPanelOpen || builder.actionPickerOpen || builder.activeToolbarPanel || builder.testDetailsOpen || builder.testRunning || builder.assistRunning) {
    return true;
  }
  return Boolean(
    document.querySelector("#workflow-help-overlay:not([hidden])") ||
    document.querySelector("#workflow-trusted-access-overlay:not([hidden])") ||
    document.querySelector("#workflow-run-overlay:not([hidden])") ||
    document.querySelector(".connector-check-overlay") ||
    document.querySelector(".workflow-action-picker") ||
    document.querySelector(".workflow-node-settings-sheet") ||
    document.querySelector(".workflow-test-dialog")
  );
}

function settingsDetailAutoRefreshBlocked() {
  if (shellState.settings.activeCardId === "appearance" && document.querySelector(".appearance-settings")) {
    return true;
  }
  if (shellState.settings && shellState.settings.activeCardId === "agents" && document.querySelector(".agent-settings-screen")) {
    return true;
  }
  if (document.querySelector(".settings-detail-panel details[open]")) {
    return true;
  }
  return settingsDetailInputIsActive();
}

function settingsDetailInputIsActive() {
  const active = document.activeElement;
  return Boolean(active && active.closest && active.closest(".settings-detail-panel") && active.matches("input, textarea, select, [contenteditable='true'], [contenteditable='']"));
}

function settingsCategorySections() {
  const pendingApprovalCount = shellState.approvalQueue && Number.isFinite(shellState.approvalQueue.pendingCount)
    ? shellState.approvalQueue.pendingCount
    : 0;
  const providerCount = shellState.commandCenter && shellState.commandCenter.providers
    ? Object.keys(shellState.commandCenter.providers).length
    : 4;
  const capabilityCount = Array.isArray(shellState.settingsCatalogs.capabilities)
    ? shellState.settingsCatalogs.capabilities.length
    : "";
  return [
    {
      title: "Personalization",
      categories: [{
        id: "appearance",
        icon: "fa-solid fa-palette",
        title: "Appearance",
        description: "Choose a theme, customize the colors and wallpaper.",
        meta: "This browser"
      }]
    },
    {
      title: "Intelligence",
      description: "Model routing, agent roles, memory, skills, and workflow behavior.",
      categories: [
        {
          id: "models",
          icon: "fa-solid fa-microchip",
          title: "Models",
          description: "Provider catalogs, model defaults, capability limits, and routing fallbacks.",
          meta: String(providerCount) + " provider" + (providerCount === 1 ? "" : "s")
        },
        {
          id: "agents",
          icon: "fa-solid fa-robot",
          title: "Agents",
          description: "Coordinator and specialist roles, profiles, tools, skills, and policy classes.",
          meta: shellState.coordinatorProfile ? "Coordinator profile loaded" : "Profiles"
        },
        {
          id: "memory",
          icon: "fa-solid fa-brain",
          title: "Memory",
          description: "Conversation summaries, context packets, memory review, retention, and personalization.",
          meta: "Context"
        },
        {
          id: "planner",
          icon: "fa-solid fa-list-check",
          title: "Planner",
          description: "Source refresh windows, priority overrides, retrieval backend, and planner memory review.",
          meta: "Sources"
        },
        {
          id: "capabilities",
          icon: "fa-solid fa-screwdriver-wrench",
          title: "Capabilities",
          description: "Tool registry, skill inventory, smoke diagnostics, isolation boundaries, and role prerequisites.",
          meta: capabilityCount === "" ? "Registry" : String(capabilityCount) + " records"
        }
      ]
    },
    {
      title: "Quality & Safety",
      description: "Standards, approvals, credentials, and review boundaries.",
      categories: [
        {
          id: "qa",
          icon: "fa-solid fa-shield-halved",
          title: "QA Standards",
          description: "Linting, tests, accessibility, browser screenshots, security checks, and code-smell preferences.",
          meta: "Quality gates"
        },
        {
          id: "approvals",
          icon: "fa-solid fa-user-check",
          title: "Approvals",
          description: "Approval decisions, patch application boundaries, repo-write rules, and audit evidence requirements.",
          meta: String(pendingApprovalCount) + " pending"
        },
        {
          id: "secrets",
          icon: "fa-solid fa-key",
          title: "Secrets",
          description: "Local credential registry, provider aliases, health checks, and redacted status previews.",
          meta: "Local only"
        },
        {
          id: "connectors",
          icon: "fa-solid fa-plug",
          title: "Connectors",
          description: "Application-level OAuth setup and connected accounts for tools such as Gmail.",
          meta: "OAuth apps"
        }
      ]
    },
    {
      title: "Operations",
      description: "Recurring work, voice input, and app integrations.",
      categories: [
        {
          id: "voice",
          icon: "fa-solid fa-microphone-lines",
          title: "Audio",
          description: "Voice providers, models, live audio chat, transcription, and speech output defaults.",
          meta: "Audio"
        }
      ]
    }
  ];
}

function settingsCategorySectionHtml(section) {
  return "<section class='settings-category-section'>" +
    "<header class='settings-category-section-head'>" +
      "<h3>" + escapeHtml(section.title) + "</h3>" +
      (section.description ? "<p>" + escapeHtml(section.description) + "</p>" : "") +
    "</header>" +
    "<div class='settings-category-cards'>" + section.categories.map(settingsCategoryCardHtml).join("") + "</div>" +
  "</section>";
}

function settingsCategoryCardHtml(category) {
  return "<article class='settings-category-card' role='button' tabindex='0' data-settings-card-id='" + escapeAttr(category.id) + "' aria-label='" + escapeAttr(category.title) + "'>" +
    "<span class='settings-category-icon' aria-hidden='true'><i class='" + escapeAttr(category.icon || "fa-solid fa-gear") + "'></i></span>" +
    "<span class='settings-category-copy'>" +
      "<b>" + escapeHtml(category.title) + "</b>" +
      "<small>" + escapeHtml(category.description) + "</small>" +
      "<em>" + escapeHtml(category.meta) + "</em>" +
    "</span>" +
  "</article>";
}

function flattenedSettingsCategories() {
  return settingsCategorySections().flatMap(function(section) {
    return section.categories.map(function(category) {
      return Object.assign({ sectionTitle: section.title }, category);
    });
  });
}

function findSettingsCategory(cardId) {
  return flattenedSettingsCategories().find(function(category) {
    return category.id === cardId;
  }) || null;
}

function handleSettingsClick(event) {
  if (event.target.closest(".appearance-settings")) {
    void handleAppearanceClick(event.target);
    return;
  }
  const workflowAdvancedSummary = event.target.closest(".workflow-advanced-details > summary, .workflow-advanced-settings > summary");
  if (workflowAdvancedSummary && shellState.settings && shellState.settings.workflowBuilder) {
    window.setTimeout(function() {
      shellState.settings.workflowBuilder.advancedOpen = !!workflowAdvancedSummary.parentElement.open;
    }, 0);
  }
  if (shellState.settings && shellState.settings.workflowBuilder && shellState.settings.workflowBuilder.suppressWorkflowClick) {
    shellState.settings.workflowBuilder.suppressWorkflowClick = false;
    event.preventDefault();
    return;
  }
  const workflowContextAction = event.target.closest("[data-workflow-context-action]");
  if (workflowContextAction) {
    event.preventDefault();
    executeWorkflowContextMenuAction(workflowContextAction.dataset.workflowContextAction || "");
    return;
  }
  const workflowCanvasZoomButton = event.target.closest("[data-workflow-canvas-zoom]");
  if (workflowCanvasZoomButton) {
    event.preventDefault();
    handleWorkflowCanvasZoomAction(workflowCanvasZoomButton.dataset.workflowCanvasZoom || "");
    return;
  }
  if (shellState.settings && shellState.settings.workflowBuilder && shellState.settings.workflowBuilder.workflowContextMenu && !event.target.closest("[data-workflow-context-menu]")) {
    event.preventDefault();
    closeWorkflowContextMenu();
    return;
  }

  const saveButton = event.target.closest("[data-settings-save]");
  if (saveButton) {
    event.preventDefault();
    saveSettingsDetail();
    return;
  }

  const agentProfileButton = event.target.closest("[data-agent-profile-select]");
  if (agentProfileButton) {
    event.preventDefault();
    selectAgentProfile(agentProfileButton.dataset.agentProfileSelect || "");
    return;
  }

  const agentProfileNewButton = event.target.closest("[data-agent-profile-new]");
  if (agentProfileNewButton) {
    event.preventDefault();
    createAgentProfileFromSettings();
    return;
  }

  const agentProfileRefreshButton = event.target.closest("[data-agent-profile-refresh]");
  if (agentProfileRefreshButton) {
    event.preventDefault();
    void initializeAgentSettings(true);
    return;
  }

  const agentProfileSaveButton = event.target.closest("[data-agent-profile-save]");
  if (agentProfileSaveButton) {
    event.preventDefault();
    void saveAgentProfileFromSettings();
    return;
  }

  const agentProfileDeleteButton = event.target.closest("[data-agent-profile-delete]");
  if (agentProfileDeleteButton) {
    event.preventDefault();
    openAgentProfileDeleteDialog(agentProfileDeleteButton.dataset.agentProfileDelete || "");
    return;
  }

  const agentProfileDeleteCloseButton = event.target.closest("[data-agent-profile-delete-close]");
  if (agentProfileDeleteCloseButton) {
    event.preventDefault();
    closeAgentProfileDeleteDialog();
    return;
  }

  const agentProfileDeleteConfirmButton = event.target.closest("[data-agent-profile-delete-confirm]");
  if (agentProfileDeleteConfirmButton) {
    event.preventDefault();
    void deleteAgentProfileFromSettings(agentProfileDeleteConfirmButton.dataset.agentProfileDeleteConfirm || "");
    return;
  }

  const modelProviderRegisterButton = event.target.closest("[data-model-provider-register]");
  if (modelProviderRegisterButton) {
    event.preventDefault();
    registerCustomProviderFromSettings();
    return;
  }

  const modelLocalRegisterButton = event.target.closest("[data-model-local-register]");
  if (modelLocalRegisterButton) {
    event.preventDefault();
    registerLocalModelFromSettings();
    return;
  }

  const agentProfileFilterResetButton = event.target.closest("[data-agent-profile-filter-reset]");
  if (agentProfileFilterResetButton) {
    event.preventDefault();
    resetAgentSettingsFilters();
    return;
  }

  const capabilityTabButton = event.target.closest("[data-capability-tab]");
  if (capabilityTabButton) {
    event.preventDefault();
    setCapabilitySettingsTab(capabilityTabButton.dataset.capabilityTab || "tools");
    return;
  }

  const capabilitySelectButton = event.target.closest("[data-capability-select]");
  if (capabilitySelectButton) {
    event.preventDefault();
    selectCapabilitySettingsItem(capabilitySelectButton.dataset.capabilitySelect || "");
    return;
  }

  const capabilityRefreshButton = event.target.closest("[data-capability-refresh]");
  if (capabilityRefreshButton) {
    event.preventDefault();
    void initializeCapabilitySettings(true);
    return;
  }

  const capabilityFilterResetButton = event.target.closest("[data-capability-filter-reset]");
  if (capabilityFilterResetButton) {
    event.preventDefault();
    resetCapabilitySettingsFilters();
    return;
  }

  const skillBuilderOpenButton = event.target.closest("[data-skill-builder-open]");
  if (skillBuilderOpenButton) {
    event.preventDefault();
    openSkillBuilder(skillBuilderOpenButton.dataset.skillBuilderOpen || "new");
    return;
  }

  const skillBuilderCancelButton = event.target.closest("[data-skill-builder-cancel]");
  if (skillBuilderCancelButton) {
    event.preventDefault();
    closeSkillBuilder();
    return;
  }

  const skillBuilderValidateButton = event.target.closest("[data-skill-builder-validate]");
  if (skillBuilderValidateButton) {
    event.preventDefault();
    void validateSkillBuilderFromSettings();
    return;
  }

  const skillBuilderImportButton = event.target.closest("[data-skill-builder-import]");
  if (skillBuilderImportButton) {
    event.preventDefault();
    void importSkillBuilderFromSettings();
    return;
  }

  const skillBuilderLoadJsonButton = event.target.closest("[data-skill-builder-load-json]");
  if (skillBuilderLoadJsonButton) {
    event.preventDefault();
    loadSkillBuilderJson();
    return;
  }

  const approvalButton = event.target.closest("[data-approval-decision]");
  if (approvalButton) {
    event.preventDefault();
    if (approvalButton.disabled || approvalButton.dataset.approvalProcessing === "true") {
      return;
    }
    void decideInlineApproval(
      approvalButton.dataset.approvalId || "",
      approvalButton.dataset.approvalDecision || "",
      approvalButton
    );
    return;
  }

  const approvalProcessAddButton = event.target.closest("[data-approval-process-add]");
  if (approvalProcessAddButton) {
    event.preventDefault();
    addApprovalProcessFromSettings();
    return;
  }

  const approvalProcessRemoveButton = event.target.closest("[data-approval-process-remove]");
  if (approvalProcessRemoveButton) {
    event.preventDefault();
    removeApprovalProcessFromSettings(approvalProcessRemoveButton.dataset.approvalProcessRemove || "");
    return;
  }

  const secretSaveButton = event.target.closest("[data-secret-save]");
  if (secretSaveButton) {
    event.preventDefault();
    void saveSecretFromSettings();
    return;
  }

  const secretSettingsNewLink = event.target.closest("[data-settings-open-secret-new]");
  if (secretSettingsNewLink) {
    event.preventDefault();
    openSecretEditorFromSettingsLink(secretSettingsNewLink);
    return;
  }

  const secretGenerateValueButton = event.target.closest("[data-secret-generate-value]");
  if (secretGenerateValueButton) {
    event.preventDefault();
    generateSecretValueFromSettings(secretGenerateValueButton);
    return;
  }

  const secretNewButton = event.target.closest("[data-secret-new]");
  if (secretNewButton) {
    event.preventDefault();
    secretsSettingsState().editorDefaults = {};
    editSecretFromSettings("");
    return;
  }

  const secretEditButton = event.target.closest("[data-secret-edit]");
  if (secretEditButton) {
    event.preventDefault();
    editSecretFromSettings(secretEditButton.dataset.secretEdit || "");
    return;
  }

  const secretCheckButton = event.target.closest("[data-secret-check]");
  if (secretCheckButton) {
    event.preventDefault();
    void checkSecretFromSettings(secretCheckButton.dataset.secretCheck || "");
    return;
  }

  const secretDeleteButton = event.target.closest("[data-secret-delete]");
  if (secretDeleteButton) {
    event.preventDefault();
    void deleteSecretFromSettings(secretDeleteButton.dataset.secretDelete || "");
    return;
  }

  const secretRefreshButton = event.target.closest("[data-secret-refresh]");
  if (secretRefreshButton) {
    event.preventDefault();
    void initializeSecretsSettings(true);
    return;
  }

  const secretCheckAllButton = event.target.closest("[data-secret-check-all]");
  if (secretCheckAllButton) {
    event.preventDefault();
    void checkAllSecretsFromSettings();
    return;
  }

  const audioProviderButton = event.target.closest("[data-audio-provider-select]");
  if (audioProviderButton) {
    event.preventDefault();
    updateAudioProviderDefaults(audioProviderButton.dataset.audioProviderSelect || "");
    return;
  }

  const audioAddProviderButton = event.target.closest("[data-audio-add-provider]");
  if (audioAddProviderButton) {
    event.preventDefault();
    addAudioProviderFromSettings();
    return;
  }

  const audioStartButton = event.target.closest("[data-audio-start-session]");
  if (audioStartButton) {
    event.preventDefault();
    void startAudioSessionFromSettings();
    return;
  }

  const audioRefreshButton = event.target.closest("[data-audio-refresh]");
  if (audioRefreshButton) {
    event.preventDefault();
    void initializeAudioSettings(true);
    return;
  }

  const audioEndButton = event.target.closest("[data-audio-end-session]");
  if (audioEndButton) {
    event.preventDefault();
    void endAudioSessionFromSettings(audioEndButton.dataset.audioEndSession || "");
    return;
  }

  const automationSaveButton = event.target.closest("[data-automation-save]");
  if (automationSaveButton) {
    event.preventDefault();
    void saveAutomationFromSettings();
    return;
  }

  const automationNewButton = event.target.closest("[data-automation-new]");
  if (automationNewButton) {
    event.preventDefault();
    closeAutomationEditor();
    return;
  }

  const automationCustomTemplateButton = event.target.closest("[data-automation-custom-template]");
  if (automationCustomTemplateButton) {
    event.preventDefault();
    openCustomAutomationTemplateEditor();
    return;
  }

  const automationCreateFromTemplateButton = event.target.closest("[data-automation-create-from-template]");
  if (automationCreateFromTemplateButton) {
    event.preventDefault();
    void createAutomationFromTemplate();
    return;
  }

  const automationEditButton = event.target.closest("[data-automation-edit]");
  if (automationEditButton) {
    event.preventDefault();
    editAutomationFromSettings(automationEditButton.dataset.automationEdit || "");
    return;
  }

  const automationPreviewButton = event.target.closest("[data-automation-preview]");
  if (automationPreviewButton) {
    event.preventDefault();
    void previewAutomationFromSettings(automationPreviewButton.dataset.automationPreview || "");
    return;
  }

  const automationTriggerButton = event.target.closest("[data-automation-trigger]");
  if (automationTriggerButton) {
    event.preventDefault();
    void triggerAutomationFromSettings(automationTriggerButton.dataset.automationTrigger || "");
    return;
  }

  const automationStatusButton = event.target.closest("[data-automation-status-action]");
  if (automationStatusButton) {
    event.preventDefault();
    void changeAutomationStatus(automationStatusButton.dataset.automationId || "", automationStatusButton.dataset.automationStatusAction || "");
    return;
  }

  const automationDeleteButton = event.target.closest("[data-automation-delete]");
  if (automationDeleteButton) {
    event.preventDefault();
    void deleteAutomationFromSettings(automationDeleteButton.dataset.automationDelete || "");
    return;
  }

  const automationRefreshButton = event.target.closest("[data-automation-refresh]");
  if (automationRefreshButton) {
    event.preventDefault();
    void initializeAutomationsSettings(true);
    return;
  }

  const automationTemplateButton = event.target.closest("[data-automation-template-id]");
  if (automationTemplateButton) {
    event.preventDefault();
    applyAutomationTemplate(automationTemplateButton.dataset.automationTemplateId || "");
    return;
  }

  const automationTemplateCategoryButton = event.target.closest("[data-automation-template-category]");
  if (automationTemplateCategoryButton) {
    event.preventDefault();
    setAutomationTemplateCategory(automationTemplateCategoryButton.dataset.automationTemplateCategory || "");
    return;
  }

  const memoryRecordRefreshButton = event.target.closest("[data-memory-record-refresh]");
  if (memoryRecordRefreshButton) {
    event.preventDefault();
    void initializeMemoryRecordSettings(true);
    return;
  }

  const memoryRecordSaveButton = event.target.closest("[data-memory-record-save]");
  if (memoryRecordSaveButton) {
    event.preventDefault();
    void createMemoryRecordFromSettings();
    return;
  }

  const memoryRecordArchiveButton = event.target.closest("[data-memory-record-archive]");
  if (memoryRecordArchiveButton) {
    event.preventDefault();
    void archiveMemoryRecordFromSettings(memoryRecordArchiveButton.dataset.memoryRecordArchive || "");
    return;
  }

  const memoryCandidatePromoteButton = event.target.closest("[data-memory-candidate-promote]");
  if (memoryCandidatePromoteButton) {
    event.preventDefault();
    void promoteMemoryCandidateFromSettings(memoryCandidatePromoteButton.dataset.memoryCandidatePromote || "");
    return;
  }

  const memoryCandidateRejectButton = event.target.closest("[data-memory-candidate-reject]");
  if (memoryCandidateRejectButton) {
    event.preventDefault();
    void rejectMemoryCandidateFromSettings(memoryCandidateRejectButton.dataset.memoryCandidateReject || "");
    return;
  }

  const memoryCandidateArtifactButton = event.target.closest("[data-memory-candidate-open-artifact]");
  if (memoryCandidateArtifactButton) {
    event.preventDefault();
    void openPlannerArtifactFromMemorySettings(memoryCandidateArtifactButton.dataset.memoryCandidateOpenArtifact || "");
    return;
  }

  const plannerRefreshButton = event.target.closest("[data-planner-settings-refresh]");
  if (plannerRefreshButton) {
    event.preventDefault();
    void initializePlannerSettings(true);
    return;
  }

  const plannerReindexButton = event.target.closest("[data-planner-settings-reindex]");
  if (plannerReindexButton) {
    event.preventDefault();
    void reindexPlannerFromSettings();
    return;
  }

  const inspectorButton = event.target.closest("[data-open-inspector-run-id]");
  if (inspectorButton) {
    event.preventDefault();
    void openRunPanel(inspectorButton.dataset.openInspectorRunId || "");
    return;
  }

  const workflowNameButton = event.target.closest("[data-workflow-name-display]");
  if (workflowNameButton) {
    event.preventDefault();
    startWorkflowNameRename();
    return;
  }

  const backButton = event.target.closest("[data-settings-back]");
  if (backButton) {
    event.preventDefault();
    void closeSettingsDetail();
    return;
  }

  const card = event.target.closest("[data-settings-card-id]");
  if (card) {
    event.preventDefault();
    openSettingsDetail(card.dataset.settingsCardId || "");
    return;
  }

  const workflowScreenBack = event.target.closest("[data-workflow-screen-back]");
  if (workflowScreenBack) {
    event.preventDefault();
    closeWorkflowScreen();
    return;
  }

  const templateSelectButton = event.target.closest("[data-workflow-template-id]");
  if (templateSelectButton) {
    event.preventDefault();
    selectWorkflowTemplate(templateSelectButton.dataset.workflowTemplateId || "");
    return;
  }

  const newWorkflowButton = event.target.closest("[data-workflow-new]");
  if (newWorkflowButton) {
    event.preventDefault();
    createBlankWorkflow();
    return;
  }

  const newProjectWorkflowButton = event.target.closest("[data-workflow-new-project]");
  if (newProjectWorkflowButton) {
    event.preventDefault();
    focusProjectWorkflowTemplates();
    return;
  }

  const workflowLibraryBackButton = event.target.closest("[data-workflow-library-back]");
  if (workflowLibraryBackButton) {
    event.preventDefault();
    showWorkflowLibrary();
    return;
  }

  const workflowOpenButton = event.target.closest("[data-workflow-open-id]");
  if (workflowOpenButton) {
    event.preventDefault();
    openWorkflowFromLibrary(workflowOpenButton.dataset.workflowOpenId || "");
    return;
  }

  const workflowLibraryRunButton = event.target.closest("[data-workflow-run-library-id]");
  if (workflowLibraryRunButton) {
    event.preventDefault();
    void runWorkflowFromLibrary(workflowLibraryRunButton.dataset.workflowRunLibraryId || "");
    return;
  }

  const workflowDeleteButton = event.target.closest("[data-workflow-delete-id]");
  if (workflowDeleteButton) {
    event.preventDefault();
    deleteWorkflowFromLibrary(workflowDeleteButton.dataset.workflowDeleteId || "");
    return;
  }

  const workflowLibraryActiveToggle = event.target.closest("[data-workflow-active-toggle-id]");
  if (workflowLibraryActiveToggle) {
    event.preventDefault();
    toggleWorkflowLibraryActiveState(workflowLibraryActiveToggle.dataset.workflowActiveToggleId || "");
    return;
  }

  const workflowToolbarOpen = event.target.closest("[data-workflow-toolbar-open]");
  if (workflowToolbarOpen) {
    event.preventDefault();
    toggleWorkflowToolbarPanel(workflowToolbarOpen.dataset.workflowToolbarOpen || "");
    return;
  }

  const workflowHelperIntroDismiss = event.target.closest("[data-workflow-helper-intro-dismiss]");
  if (workflowHelperIntroDismiss) {
    event.preventDefault();
    dismissWorkflowCanvasHelperIntro();
    return;
  }

  const workflowToolbarToggle = event.target.closest("[data-workflow-toolbar-toggle]");
  if (workflowToolbarToggle) {
    event.preventDefault();
    toggleWorkflowToolbarPanelOpen();
    return;
  }

  const workflowToolbarPin = event.target.closest("[data-workflow-toolbar-pin]");
  if (workflowToolbarPin) {
    event.preventDefault();
    toggleWorkflowToolbarPanelPinned();
    return;
  }

  const workflowToolbarClose = event.target.closest("[data-workflow-toolbar-close]");
  if (workflowToolbarClose) {
    event.preventDefault();
    closeWorkflowToolbarPanel();
    return;
  }

  const workflowActiveToggle = event.target.closest("[data-workflow-active-toggle]");
  if (workflowActiveToggle) {
    event.preventDefault();
    toggleWorkflowActiveState();
    return;
  }

  const workflowTemplateButton = event.target.closest("[data-workflow-apply-built-in-template]");
  if (workflowTemplateButton) {
    event.preventDefault();
    applyBuiltInWorkflowTemplate(workflowTemplateButton.dataset.workflowApplyBuiltInTemplate || "gmail-intake");
    return;
  }

  const workflowRuntimeTemplateButton = event.target.closest("[data-workflow-open-runtime-template]");
  if (workflowRuntimeTemplateButton) {
    event.preventDefault();
    openRuntimeWorkflowTemplate(workflowRuntimeTemplateButton.dataset.workflowOpenRuntimeTemplate || "");
    return;
  }

  const workflowExportButton = event.target.closest("[data-workflow-export]");
  if (workflowExportButton) {
    event.preventDefault();
    exportWorkflowDraft();
    return;
  }

  const workflowImportButton = event.target.closest("[data-workflow-import]");
  if (workflowImportButton) {
    event.preventDefault();
    startWorkflowImport();
    return;
  }

  const workflowCopyButton = event.target.closest("[data-workflow-copy-node]");
  if (workflowCopyButton) {
    event.preventDefault();
    void copySelectedWorkflowNode();
    return;
  }

  const workflowPasteButton = event.target.closest("[data-workflow-paste-node]");
  if (workflowPasteButton) {
    event.preventDefault();
    void pasteWorkflowNode();
    return;
  }

  const workflowDuplicateButton = event.target.closest("[data-workflow-duplicate-node]");
  if (workflowDuplicateButton) {
    event.preventDefault();
    duplicateSelectedWorkflowNode();
    return;
  }

  const copilotBuildButton = event.target.closest("[data-workflow-copilot-build]");
  if (copilotBuildButton) {
    event.preventDefault();
    void buildWorkflowFromCopilotPrompt();
    return;
  }

  const assistKeepButton = event.target.closest("[data-workflow-assist-keep]");
  if (assistKeepButton) {
    event.preventDefault();
    keepWorkflowAssistChanges();
    return;
  }

  const assistDiscardButton = event.target.closest("[data-workflow-assist-discard]");
  if (assistDiscardButton) {
    event.preventDefault();
    discardWorkflowAssistChanges();
    return;
  }

  const workflowTestButton = event.target.closest("[data-workflow-test]");
  if (workflowTestButton) {
    event.preventDefault();
    void testWorkflowDraft();
    return;
  }

  const workflowManualRunButton = event.target.closest("[data-workflow-run-manual]");
  if (workflowManualRunButton) {
    event.preventDefault();
    void runWorkflowManually();
    return;
  }

  const workflowTestSelectedNodeButton = event.target.closest("[data-workflow-test-selected-node]");
  if (workflowTestSelectedNodeButton) {
    event.preventDefault();
    void testWorkflowDraft(workflowTestSelectedNodeButton.dataset.workflowTestSelectedNode || "");
    return;
  }

  const workflowInternalsButton = event.target.closest("[data-workflow-toggle-internals]");
  if (workflowInternalsButton) {
    event.preventDefault();
    toggleWorkflowNodeInternals(workflowInternalsButton.dataset.workflowToggleInternals || "");
    return;
  }

  const workflowTestViewButton = event.target.closest("[data-workflow-test-view]");
  if (workflowTestViewButton) {
    event.preventDefault();
    setWorkflowTestRunView(workflowTestViewButton.dataset.workflowTestView || "graph");
    return;
  }

  const workflowOpenTestDetailsButton = event.target.closest("[data-workflow-open-test-details]");
  if (workflowOpenTestDetailsButton) {
    event.preventDefault();
    openWorkflowTestDetails();
    return;
  }

  const workflowCloseTestDetailsButton = event.target.closest("[data-workflow-close-test-details]");
  if (workflowCloseTestDetailsButton) {
    event.preventDefault();
    closeWorkflowTestDetails();
    return;
  }

  const workflowTestNodeButton = event.target.closest("[data-workflow-test-node-id]");
  if (workflowTestNodeButton) {
    event.preventDefault();
    selectWorkflowTestNode(workflowTestNodeButton.dataset.workflowTestNodeId || "");
    return;
  }

  const workflowRunLogRow = event.target.closest("[data-workflow-run-log-id]");
  if (workflowRunLogRow) {
    event.preventDefault();
    openWorkflowRunPanel(workflowRunLogRow.dataset.workflowRunLogId || "");
    return;
  }

  const workflowCloseRunDetailsButton = event.target.closest("[data-workflow-close-run-details]");
  if (workflowCloseRunDetailsButton) {
    event.preventDefault();
    closeWorkflowRunDetailsPanel();
    return;
  }

  const workflowRunOverlayClose = event.target.closest("[data-workflow-run-overlay-close]");
  if (workflowRunOverlayClose) {
    event.preventDefault();
    closeWorkflowRunOverlay();
    return;
  }

  const workflowRepairRun = event.target.closest("[data-workflow-repair-run-id]");
  if (workflowRepairRun) {
    event.preventDefault();
    event.stopPropagation();
    void repairWorkflowFromRun(workflowRepairRun.dataset.workflowRepairRunId || "");
    return;
  }

  const workflowHelpButton = event.target.closest("[data-workflow-help-title]");
  if (workflowHelpButton) {
    event.preventDefault();
    openWorkflowHelpOverlay(workflowHelpButton.dataset.workflowHelpTitle || "Help", workflowHelpButton.dataset.workflowHelpBody || "");
    return;
  }

  if (event.target.closest("[data-workflow-help-close]") || event.target.matches("[data-workflow-help-overlay]")) {
    event.preventDefault();
    closeWorkflowHelpOverlay();
    return;
  }

  const workflowTrustedAccessOpen = event.target.closest("[data-workflow-trusted-access-open]");
  if (workflowTrustedAccessOpen) {
    event.preventDefault();
    openWorkflowTrustedAccessOverlay(workflowTrustedAccessOpen.dataset.workflowTrustedAccessOpen || "");
    return;
  }

  if (event.target.closest("[data-workflow-trusted-access-close]") || event.target.matches("[data-workflow-trusted-access-overlay]")) {
    event.preventDefault();
    closeWorkflowTrustedAccessOverlay();
    return;
  }

  if (event.target.closest("[data-workflow-trusted-access-add]")) {
    event.preventDefault();
    addWorkflowTrustedAccessRow();
    return;
  }

  if (event.target.closest("[data-workflow-trusted-access-remove-selected]")) {
    event.preventDefault();
    removeSelectedWorkflowTrustedAccessRows();
    return;
  }

  const workflowTrustedAccessRowSelect = event.target.closest("[data-workflow-trusted-access-row-select]");
  if (workflowTrustedAccessRowSelect) {
    event.preventDefault();
    const row = workflowTrustedAccessRowSelect.closest("[data-workflow-trusted-access-row]");
    if (row) {
      selectWorkflowTrustedAccessRow(row, event.metaKey || event.ctrlKey || event.shiftKey);
    }
    return;
  }

  const workflowTrustedAccessRow = event.target.closest("[data-workflow-trusted-access-row]");
  if (workflowTrustedAccessRow && !event.target.closest("input, button, details, summary")) {
    event.preventDefault();
    selectWorkflowTrustedAccessRow(workflowTrustedAccessRow, event.metaKey || event.ctrlKey || event.shiftKey);
    return;
  }

  if (event.target.closest("[data-workflow-trusted-access-save]")) {
    event.preventDefault();
    saveWorkflowTrustedAccessOverlay();
    return;
  }

  const workflowEmailParserFieldAdd = event.target.closest("[data-workflow-email-parser-field-add]");
  if (workflowEmailParserFieldAdd) {
    event.preventDefault();
    addWorkflowEmailParserFieldRow(workflowEmailParserFieldAdd);
    return;
  }

  const workflowEmailParserFieldRemove = event.target.closest("[data-workflow-email-parser-field-remove]");
  if (workflowEmailParserFieldRemove) {
    event.preventDefault();
    removeSelectedWorkflowEmailParserFieldRows(workflowEmailParserFieldRemove);
    return;
  }

  const workflowEmailParserFieldSelect = event.target.closest("[data-workflow-email-parser-field-select]");
  if (workflowEmailParserFieldSelect) {
    event.preventDefault();
    const row = workflowEmailParserFieldSelect.closest("[data-workflow-email-parser-field-row]");
    if (row) {
      selectWorkflowEmailParserFieldRow(row, event.metaKey || event.ctrlKey || event.shiftKey);
    }
    return;
  }

  const workflowDictationButton = event.target.closest("[data-workflow-dictation]");
  if (workflowDictationButton) {
    event.preventDefault();
    toggleWorkflowDictation();
    return;
  }

  const gmailConnectButton = event.target.closest("[data-workflow-gmail-connect]");
  if (gmailConnectButton) {
    event.preventDefault();
    void connectWorkflowGmailAccount();
    return;
  }

  const githubConnectButton = event.target.closest("[data-workflow-github-connect]");
  if (githubConnectButton) {
    event.preventDefault();
    void connectWorkflowGitHubAccount();
    return;
  }

  const oauthConnectButton = event.target.closest("[data-workflow-oauth-connect]");
  if (oauthConnectButton) {
    event.preventDefault();
    void connectWorkflowOAuthAccount(oauthConnectButton.dataset.workflowOauthConnect || "");
    return;
  }

  const oauthReconnectButton = event.target.closest("[data-workflow-oauth-reconnect-account]");
  if (oauthReconnectButton) {
    event.preventDefault();
    void connectWorkflowOAuthAccount(oauthReconnectButton.dataset.workflowOauthReconnectConnector || "", {
      reconnectAccountId: oauthReconnectButton.dataset.workflowOauthReconnectAccount || ""
    });
    return;
  }

  const connectorsSaveButton = event.target.closest("[data-connectors-save]");
  if (connectorsSaveButton) {
    event.preventDefault();
    void saveConnectorSettings();
    return;
  }

  const plaidSmokeCheckButton = event.target.closest("[data-plaid-smoke-check]");
  if (plaidSmokeCheckButton) {
    event.preventDefault();
    void runPlaidSmokeCheck();
    return;
  }

  const appleDeveloperSmokeCheckButton = event.target.closest("[data-apple-developer-smoke-check]");
  if (appleDeveloperSmokeCheckButton) {
    event.preventDefault();
    void runAppleDeveloperSmokeCheck();
    return;
  }

  const appleDeveloperCheckCloseButton = event.target.closest("[data-apple-developer-check-close]");
  if (appleDeveloperCheckCloseButton) {
    event.preventDefault();
    closeAppleDeveloperCheckOverlay();
    return;
  }

  const plaidLinkStartButton = event.target.closest("[data-plaid-link-start]");
  if (plaidLinkStartButton) {
    event.preventDefault();
    void startPlaidLinkFlow();
    return;
  }

  const plaidPrefillUrlButton = event.target.closest("[data-plaid-prefill-url]");
  if (plaidPrefillUrlButton) {
    event.preventDefault();
    prefillPlaidConnectorUrl(plaidPrefillUrlButton.dataset.plaidPrefillUrl || "");
    return;
  }

  const plaidItemDisconnectButton = event.target.closest("[data-plaid-item-disconnect]");
  if (plaidItemDisconnectButton) {
    event.preventDefault();
    void disconnectPlaidItemFromSettings(plaidItemDisconnectButton.dataset.plaidItemDisconnect || "", false);
    return;
  }

  const plaidItemDeleteLocalButton = event.target.closest("[data-plaid-item-delete-local]");
  if (plaidItemDeleteLocalButton) {
    event.preventDefault();
    void disconnectPlaidItemFromSettings(plaidItemDeleteLocalButton.dataset.plaidItemDeleteLocal || "", true);
    return;
  }

  const copyValueButton = event.target.closest("[data-copy-value]");
  if (copyValueButton) {
    event.preventDefault();
    void copyConnectorValue(copyValueButton);
    return;
  }

  const connectorCatalogClearButton = event.target.closest("[data-connector-catalog-clear]");
  if (connectorCatalogClearButton) {
    event.preventDefault();
    clearConnectorCatalogFilters();
    return;
  }

  const workflowCopyEmailFormatButton = event.target.closest("[data-workflow-copy-email-format]");
  if (workflowCopyEmailFormatButton) {
    event.preventDefault();
    void copyWorkflowEmailWorkRequestFormat(workflowCopyEmailFormatButton.dataset.workflowCopyEmailFormat || "", workflowCopyEmailFormatButton);
    return;
  }

  const workflowCopyRawJsonButton = event.target.closest("[data-workflow-copy-raw-json]");
  if (workflowCopyRawJsonButton) {
    event.preventDefault();
    void copyWorkflowRawJson(workflowCopyRawJsonButton);
    return;
  }

  const refreshGmailAccountsButton = event.target.closest("[data-workflow-refresh-gmail-accounts]");
  if (refreshGmailAccountsButton) {
    event.preventDefault();
    void refreshWorkflowGmailAccounts();
    return;
  }

  const refreshGitHubAccountsButton = event.target.closest("[data-workflow-refresh-github-accounts]");
  if (refreshGitHubAccountsButton) {
    event.preventDefault();
    void refreshWorkflowGitHubAccounts();
    return;
  }

  const refreshOAuthAccountsButton = event.target.closest("[data-workflow-refresh-oauth-accounts]");
  if (refreshOAuthAccountsButton) {
    event.preventDefault();
    void refreshWorkflowOAuthAccounts(refreshOAuthAccountsButton.dataset.workflowRefreshOauthAccounts || "");
    return;
  }

  const revokeGmailAccountButton = event.target.closest("[data-workflow-revoke-gmail-account]");
  if (revokeGmailAccountButton) {
    event.preventDefault();
    void revokeWorkflowGmailAccount(revokeGmailAccountButton.dataset.workflowRevokeGmailAccount || "");
    return;
  }

  const revokeGitHubAccountButton = event.target.closest("[data-workflow-revoke-github-account]");
  if (revokeGitHubAccountButton) {
    event.preventDefault();
    void revokeWorkflowGitHubAccount(revokeGitHubAccountButton.dataset.workflowRevokeGithubAccount || "");
    return;
  }

  const revokeOAuthAccountButton = event.target.closest("[data-workflow-revoke-oauth-account]");
  if (revokeOAuthAccountButton) {
    event.preventDefault();
    void revokeWorkflowOAuthAccount(revokeOAuthAccountButton.dataset.workflowRevokeOauthAccount || "", revokeOAuthAccountButton.dataset.workflowRevokeOauthConnector || "");
    return;
  }

  const connectorOpenButton = event.target.closest("[data-connector-open]");
  if (connectorOpenButton) {
    event.preventDefault();
    openConnectorConfig(connectorOpenButton.dataset.connectorOpen || "");
    return;
  }

  const connectorListBackButton = event.target.closest("[data-connector-list-back]");
  if (connectorListBackButton) {
    event.preventDefault();
    if (shellState.settings.connectors) {
      shellState.settings.connectors.activeConnectorId = "";
    }
    renderSettingsDetail();
    return;
  }

  const addStepButton = event.target.closest("[data-workflow-add-step-after]");
  if (addStepButton) {
    event.preventDefault();
    if (addStepButton.dataset.workflowNodePortKind === "output") {
      shellState.settings.workflowBuilder.pendingConnectorFromNodeId = addStepButton.dataset.workflowNodePort || "";
      shellState.settings.workflowBuilder.pendingConnectorFromPortSide = addStepButton.dataset.workflowNodePortSide || "";
    }
    openWorkflowActionPicker(addStepButton.dataset.workflowAddStepAfter || "", addStepButton.dataset.workflowAddStepBefore || "");
    return;
  }

  const nodePortButton = event.target.closest("[data-workflow-node-port]");
  if (nodePortButton) {
    event.preventDefault();
    handleWorkflowNodePortClick(
      nodePortButton.dataset.workflowNodePort || "",
      nodePortButton.dataset.workflowNodePortKind || "",
      nodePortButton.dataset.workflowNodePortRole || "",
      nodePortButton.dataset.workflowNodePortSide || ""
    );
    return;
  }

  const agentAttachmentButton = event.target.closest("[data-workflow-agent-attachment]");
  if (agentAttachmentButton) {
    event.preventDefault();
    openWorkflowAgentAttachmentSettings(
      agentAttachmentButton.dataset.workflowAgentAttachmentNode || "",
      agentAttachmentButton.dataset.workflowAgentAttachment || ""
    );
    return;
  }

  const agentPortButton = event.target.closest("[data-workflow-agent-port]");
  if (agentPortButton) {
    event.preventDefault();
    openWorkflowAgentPortPicker(
      agentPortButton.dataset.workflowAgentPortNode || "",
      agentPortButton.dataset.workflowAgentPort || ""
    );
    return;
  }

  const nodeSetupButton = event.target.closest("[data-workflow-node-setup]");
  if (nodeSetupButton) {
    event.preventDefault();
    openWorkflowNodeSetup(
      nodeSetupButton.dataset.workflowNodeSetupId || "",
      nodeSetupButton.dataset.workflowNodeSetup || ""
    );
    return;
  }

  const nodeKindButton = event.target.closest("[data-workflow-node-kind-picker]");
  if (nodeKindButton) {
    event.preventDefault();
    openWorkflowNodeKindPicker(nodeKindButton.dataset.workflowNodeKindPicker || "");
    return;
  }

  const actionOptionButton = event.target.closest("[data-workflow-action-kind]");
  if (actionOptionButton) {
    event.preventDefault();
    chooseWorkflowAction(actionOptionButton.dataset.workflowActionKind || "", actionOptionButton.dataset.workflowActionLabel || "");
    return;
  }

  const actionPickerClose = event.target.closest("[data-workflow-action-picker-close]");
  if (actionPickerClose) {
    event.preventDefault();
    closeWorkflowActionPicker();
    return;
  }

  const connectorLine = event.target.closest("[data-workflow-connector-index]");
  if (connectorLine) {
    event.preventDefault();
    if (event.detail >= 2) {
      removeWorkflowConnector(Number(connectorLine.dataset.workflowConnectorIndex));
      return;
    }
    selectWorkflowConnector(connectorLine.dataset.workflowConnectorIndex || "");
    return;
  }

  const removeNodeButton = event.target.closest("[data-workflow-remove-node]");
  if (removeNodeButton) {
    event.preventDefault();
    removeWorkflowNode(removeNodeButton.dataset.workflowRemoveNode || shellState.settings.workflowBuilder.selectedNodeId);
    return;
  }

  const nodeSettingsButton = event.target.closest("[data-workflow-node-settings]");
  if (nodeSettingsButton) {
    event.preventDefault();
    openWorkflowNodeSettings(nodeSettingsButton.dataset.workflowNodeSettings || "");
    return;
  }

  const nodeSettingsClose = event.target.closest("[data-workflow-close-settings]");
  if (nodeSettingsClose) {
    event.preventDefault();
    closeWorkflowNodeSettings();
    return;
  }

  const node = event.target.closest("[data-workflow-node-id]");
  if (node) {
    event.preventDefault();
    selectWorkflowNode(node.dataset.workflowNodeId || "");
    return;
  }

  const addToolButton = event.target.closest("[data-workflow-add-tool]");
  if (addToolButton) {
    event.preventDefault();
    addWorkflowToolNode(addToolButton.dataset.workflowAddTool || "");
    return;
  }
}

function handleSettingsContextMenu(event) {
  const canvas = event.target.closest("[data-workflow-canvas]");
  if (shellState.settings.activeCardId !== "workflows" || !canvas) {
    return;
  }
  if (event.target.closest("input, textarea, select, [contenteditable='true'], [data-workflow-action-picker-panel], [data-workflow-context-menu]")) {
    return;
  }
  event.preventDefault();
  openWorkflowContextMenu(event, canvas);
}

function handleSettingsDoubleClick(event) {
  const connectorLine = event.target.closest("[data-workflow-connector-index]");
  if (connectorLine) {
    event.preventDefault();
    removeWorkflowConnector(Number(connectorLine.dataset.workflowConnectorIndex));
  }
}

function handleSettingsKeydown(event) {
  if (workflowSpacePanShortcutAllowed(event)) {
    event.preventDefault();
    if (!event.repeat) {
      setWorkflowSpacePanActive(true);
    }
    return;
  }
  if (shellState.settings.activeCardId === "workflows" && event.key === "Escape" && shellState.settings.workflowBuilder.workflowContextMenu) {
    event.preventDefault();
    closeWorkflowContextMenu();
    return;
  }
  const workflowRunLogRow = event.target.closest("[data-workflow-run-log-id]");
  if (workflowRunLogRow && (event.key === "Enter" || event.key === " ")) {
    event.preventDefault();
    openWorkflowRunPanel(workflowRunLogRow.dataset.workflowRunLogId || "");
    return;
  }
  if (event.target.closest("[data-workflow-name-input]") && (event.key === "Enter" || event.key === "Escape")) {
    event.preventDefault();
    finishWorkflowNameRename();
    return;
  }
  if (shellState.settings.activeCardId === "workflows" && event.key === "Escape" && shellState.settings.workflowBuilder.pendingConnectorFromNodeId) {
    event.preventDefault();
    shellState.settings.workflowBuilder.pendingConnectorFromNodeId = "";
    shellState.settings.workflowBuilder.pendingConnectorFromPortSide = "";
    clearWorkflowConnectorDragPreview();
    renderSettingsDetail();
    return;
  }
  if (shellState.settings.activeCardId === "workflows" && (event.key === "Delete" || event.key === "Backspace")) {
    const editable = event.target.closest("input, textarea, select");
    if (!editable && shellState.settings.workflowBuilder.selectedConnectorIndex !== "") {
      event.preventDefault();
      removeWorkflowConnector(Number(shellState.settings.workflowBuilder.selectedConnectorIndex));
      return;
    }
    if (!editable && shellState.settings.workflowBuilder.selectedNodeId) {
      event.preventDefault();
      removeWorkflowNode(shellState.settings.workflowBuilder.selectedNodeId);
      return;
    }
  }
  const card = event.target.closest("[data-settings-card-id]");
  if (!card || (event.key !== "Enter" && event.key !== " ")) {
    return;
  }
  event.preventDefault();
  openSettingsDetail(card.dataset.settingsCardId || "");
}

function handleSettingsKeyup(event) {
  if (workflowSpacePanShortcutAllowed(event)) {
    event.preventDefault();
    setWorkflowSpacePanActive(false);
  }
}

function handleWorkflowSpacePanDocumentKeydown(event) {
  if (event.defaultPrevented || !workflowSpacePanShortcutAllowed(event)) {
    return;
  }
  event.preventDefault();
  if (!event.repeat) {
    setWorkflowSpacePanActive(true);
  }
}

function handleWorkflowSpacePanDocumentKeyup(event) {
  if (event.defaultPrevented) {
    return;
  }
  if (workflowSpacePanShortcutAllowed(event) || shellState.settings.workflowBuilder.spacePanActive && workflowEventIsSpaceKey(event)) {
    event.preventDefault();
    setWorkflowSpacePanActive(false);
  }
}

function handleWorkflowSpacePanWindowBlur() {
  if (shellState.settings.workflowBuilder.spacePanActive) {
    setWorkflowSpacePanActive(false);
  }
}

function workflowSpacePanShortcutAllowed(event) {
  return shellState.settings.activeCardId === "workflows" &&
    workflowEventIsSpaceKey(event) &&
    !workflowEventTargetIsEditable(event);
}

function workflowEventIsSpaceKey(event) {
  return event && (event.key === " " || event.key === "Spacebar" || event.code === "Space");
}

function workflowEventTargetIsEditable(event) {
  const target = event && event.target;
  return Boolean(target && target.closest && target.closest("input, textarea, select, [contenteditable='true']"));
}

function workflowNodeSettingsChangeShouldRefreshValidation(event, input) {
  if (!input) {
    return false;
  }
  if (event.type === "change") {
    return true;
  }
  const tagName = String(input.tagName || "").toLowerCase();
  const type = String(input.type || "").toLowerCase();
  if (event.type === "input" && workflowNodeSettingsInputMatchesValidationOption(input)) {
    return true;
  }
  return tagName === "select" || type === "checkbox" || type === "radio";
}

function workflowNodeSettingsInputMatchesValidationOption(input) {
  const configField = input && input.dataset ? input.dataset.workflowNodeConfigField || "" : "";
  if (["projectNamePath", "projectPathPath", "requestPath", "workflowTemplatePath", "titlePath", "title"].indexOf(configField) < 0) {
    return false;
  }
  const value = String(input.value || "").trim();
  if (!value) {
    return true;
  }
  const listId = input.getAttribute ? input.getAttribute("list") : "";
  const list = listId ? document.getElementById(listId) : null;
  if (!list) {
    return false;
  }
  return Array.from(list.querySelectorAll("option")).some(function(option) {
    return String(option.value || "").trim() === value || String(option.dataset.workflowVariablePath || "").trim() === value;
  });
}

function refreshWorkflowNodeValidationGuidance() {
  if (typeof workflowNodeValidationGuidanceHtml !== "function") {
    return;
  }
  const builder = shellState.settings && shellState.settings.workflowBuilder ? shellState.settings.workflowBuilder : {};
  const nodeId = builder.selectedNodeId || "";
  const node = typeof workflowNodeById === "function"
    ? workflowNodeById(nodeId)
    : (shellState.settings.draft && Array.isArray(shellState.settings.draft.nodes)
      ? shellState.settings.draft.nodes.find(function(item) { return item.id === nodeId; }) || null
      : null);
  if (!node) {
    return;
  }
  document.querySelectorAll("[data-workflow-node-validation-guidance]").forEach(function(container) {
    container.innerHTML = workflowNodeValidationGuidanceHtml(node);
  });
}

function refreshWorkflowSelectedNodeCard() {
  if (typeof workflowNodeById !== "function" || typeof workflowNodeHtml !== "function") {
    return;
  }
  const builder = shellState.settings && shellState.settings.workflowBuilder ? shellState.settings.workflowBuilder : {};
  const node = workflowNodeById(builder.selectedNodeId || "");
  if (!node) {
    return;
  }
  document.querySelectorAll("[data-workflow-node-id]").forEach(function(element) {
    if (element.dataset.workflowNodeId === node.id) {
      element.outerHTML = workflowNodeHtml(node);
    }
  });
}

function handleSettingsInput(event) {
  if (event.target.closest("[data-workflow-import-file]")) {
    void importWorkflowFile(event.target.files && event.target.files[0], event.target);
    return;
  }
  const workflowScheduleDayInput = event.target.closest("[data-workflow-schedule-day]");
  if (workflowScheduleDayInput) {
    if (event.type === "input") {
      return;
    }
    syncWorkflowScheduleDaysChecklist(workflowScheduleDayInput);
    return;
  }
  if (event.target.closest("[data-workflow-trusted-access-project]")) {
    updateChecklistSummary(event.target.closest(".settings-checklist"));
    return;
  }
  const emailParserFieldInput = event.target.closest("[data-workflow-email-parser-field-name], [data-workflow-email-parser-field-aliases]");
  if (emailParserFieldInput) {
    syncWorkflowEmailParserFieldsControl(emailParserFieldInput.closest(".workflow-email-parser-fields-control"));
    return;
  }
  const workflowConnectorSettingInput = event.target.closest("[data-workflow-connector-config-field], [data-workflow-connector-mapping-field]");
  if (workflowConnectorSettingInput && workflowConnectorSettingInput.closest(".workflow-node-settings-sheet, .workflow-node-settings-surface")) {
    updateWorkflowConnectorSettingsDraft(workflowConnectorSettingInput);
    if (workflowConnectorSettingInput.closest("[data-workflow-connector-config-field='route']")) {
      renderSettingsDetail();
    }
    renderSettingsSaveState();
    return;
  }
  if (event.target.closest(".workflow-node-settings-sheet, .workflow-node-settings-surface")) {
    const workflowNodeSettingInput = event.target.closest("[data-workflow-node-field], [data-workflow-node-config-field], [data-workflow-node-config-list-field]");
    updateWorkflowNodeSettingsDraft(event.target);
    if (workflowNodeSettingInput && workflowNodeSettingInput.closest("[data-workflow-node-config-list-field]")) {
      updateChecklistSummary(event.target.closest(".settings-checklist"));
    }
    if (workflowNodeSettingInput) {
      refreshWorkflowSelectedNodeCard();
    }
    refreshWorkflowNodeValidationGuidance();
    if (workflowNodeSettingInput && workflowNodeSettingInput.closest("[data-workflow-node-field='provider']")) {
      void refreshWorkflowNodeModels(event.target.value || "codex");
    }
    if (workflowNodeSettingInput && (
      workflowNodeSettingInput.closest("[data-workflow-node-field='role'], [data-workflow-node-field='outputFormatter']") ||
      workflowNodeSettingsChangeShouldRefreshValidation(event, workflowNodeSettingInput)
    )) {
      renderSettingsDetail();
    }
    renderSettingsSaveState();
    return;
  }
  if (event.target.closest("[data-workflow-builder-field]")) {
    updateWorkflowBuilderDraft();
    if (event.target.closest("[data-workflow-provider-select]")) {
      void refreshWorkflowComposerModels(event.target.value || "codex");
    }
    if (event.target.closest("[data-workflow-action-search-input]")) {
      shellState.settings.workflowBuilder.actionPickerSearch = event.target.value || "";
      renderSettingsDetail();
      return;
    }
    renderSettingsSaveState();
    return;
  }
  if (event.target.closest("[data-agent-profile-form]")) {
    if (event.target.closest("[data-agent-profile-provider]")) {
      void hydrateAgentSettingsModelSelect();
    }
    if (event.target.closest(".settings-checklist input[type='checkbox']")) {
      updateChecklistSummary(event.target.closest(".settings-checklist"));
    }
    return;
  }
  if (event.target.closest("[data-skill-builder-form]")) {
    if (event.target.closest(".settings-checklist input[type='checkbox']")) {
      updateChecklistSummary(event.target.closest(".settings-checklist"));
    }
    return;
  }
  if (event.target.closest("[data-agent-profile-search]")) {
    const state = agentSettingsState();
    state.search = event.target.value || "";
    refreshAgentSettingsList();
    return;
  }
  if (event.target.closest("[data-agent-profile-filter]")) {
    const filter = event.target.closest("[data-agent-profile-filter]");
    setAgentSettingsFilter(filter.dataset.agentProfileFilter || "", filter.value || "");
    return;
  }
  if (event.target.closest("[data-capability-search]")) {
    const state = capabilitySettingsState();
    state.search = event.target.value || "";
    refreshCapabilitySettingsList();
    return;
  }
  if (event.target.closest("[data-capability-filter]")) {
    const filter = event.target.closest("[data-capability-filter]");
    setCapabilitySettingsFilter(filter.dataset.capabilityFilter || "", filter.value || "");
    return;
  }
  if (event.target.closest("[data-connector-catalog-search]")) {
    setConnectorCatalogSearch(event.target.value || "");
    return;
  }
  if (event.target.closest("[data-connector-catalog-category]")) {
    setConnectorCatalogCategory(event.target.value || "all");
    return;
  }
  const googleCredentialSource = event.target.closest("[data-google-credential-source]");
  if (googleCredentialSource) {
    applyGoogleCredentialSourceSelection(googleCredentialSource);
    return;
  }
  const plaidAccountWorkflowToggle = event.target.closest("[data-plaid-account-workflow-toggle]");
  if (plaidAccountWorkflowToggle) {
    void updatePlaidAccountWorkflowEnabled(plaidAccountWorkflowToggle.dataset.plaidAccountWorkflowToggle || "", Boolean(plaidAccountWorkflowToggle.checked));
    return;
  }
  if (event.target.closest("[data-secret-kind-filter]")) {
    setSecretFilter("kind", event.target.value || "all");
    return;
  }
  if (event.target.closest("[data-secret-provider-filter]")) {
    setSecretFilter("provider", event.target.value || "all");
    return;
  }
  if (event.target.closest("[data-automation-status-filter]")) {
    setAutomationStatusFilter(event.target.value || "all");
    return;
  }
  if (event.target.closest("[data-memory-record-filter]")) {
    setMemoryRecordFilter(event.target.value || "active");
    return;
  }
  if (event.target.closest("[data-memory-candidate-filter]")) {
    setMemoryCandidateFilter(event.target.value || "planner");
    return;
  }
  if (!event.target.closest(".settings-detail-form")) {
    return;
  }
  if (event.target.closest("[data-connector-scope-field]")) {
    syncConnectorScopeHierarchy(event.target.closest(".connector-scope-checklist"));
  }
  if (event.target.closest("[data-audio-provider]")) {
    updateAudioProviderDefaults(event.target.value || "");
    return;
  }
  if (shellState.settings.activeCardId === "qa") {
    showQaSettingsValidation([]);
  }
  if (shellState.settings.activeCardId === "memory") {
    showMemorySettingsValidation([]);
  }
  updateSettingsDraftFromForm();
}

function handleSettingsFocusOut(event) {
  if (event.target.closest("[data-workflow-name-input]") && shellState.settings.workflowBuilder.renamingWorkflowName) {
    finishWorkflowNameRename();
  }
}

function openSettingsDetail(cardId) {
  const category = findSettingsCategory(cardId);
  if (!category) {
    return;
  }
  if (cardId !== "workflows" && typeof parkWorkflowDraftForSettings === "function") {
    parkWorkflowDraftForSettings();
  }
  shellState.settings.activeCardId = cardId;
  shellState.settings.draft = settingsValuesForCard(cardId);
  shellState.settings.savedSnapshot = stableSettingsSnapshot(shellState.settings.draft);
  shellState.settings.lastSavedAt = "";
  shellState.settings.loadingCardId = settingsDetailLoadsStoredContent(cardId) ? cardId : "";
  if (cardId === "workflows") {
    shellState.settings.workflowBuilder.view = "list";
    shellState.settings.workflowBuilder.activeWorkflowId = "";
    setWorkflowSelectedNodeIds([]);
    shellState.settings.workflowBuilder.selectedConnectorIndex = "";
    shellState.settings.workflowBuilder.actionPickerOpen = false;
    shellState.settings.workflowBuilder.settingsPanelOpen = false;
    shellState.settings.workflowBuilder.settingsPanelAttachment = "";
    shellState.settings.workflowBuilder.activeToolbarPanel = "";
    shellState.settings.workflowBuilder.testResult = null;
  }
  renderSettingsDetail();
  if (cardId === "workflows") {
    void initializeWorkflowBuilder();
  }
  if (cardId === "agents") {
    trackSettingsDetailLoad(cardId, initializeAgentSettings(true));
  }
  if (cardId === "models" && typeof loadSecretsCatalog === "function") {
    void loadSecretsCatalog().then(function() {
      if (shellState.settings.activeCardId === "models") {
        renderSettingsDetail();
      }
    });
  }
  if (cardId === "capabilities") {
    trackSettingsDetailLoad(cardId, initializeCapabilitySettings(true));
  }
  if (cardId === "connectors") {
    trackSettingsDetailLoad(cardId, initializeConnectorSettings());
  }
  if (cardId === "memory") {
    void initializeMemoryRecordSettings();
  }
  if (cardId === "planner") {
    void initializePlannerSettings(true);
  }
  if (cardId === "secrets") {
    void initializeSecretsSettings();
  }
  if (cardId === "automations") {
    void initializeAutomationsSettings();
  }
  if (cardId === "voice") {
    void initializeAudioSettings();
  }
}

function settingsDetailLoadsStoredContent(cardId) {
  return cardId === "agents" || cardId === "capabilities" || cardId === "connectors";
}

function trackSettingsDetailLoad(cardId, promise) {
  Promise.resolve(promise).catch(function(error) {
    renderSystemMessage(error.message || "Unable to load settings.");
  }).then(function() {
    if (shellState.settings.activeCardId === cardId && shellState.settings.loadingCardId === cardId) {
      shellState.settings.loadingCardId = "";
      renderSettingsDetail();
    }
  });
}

async function closeSettingsDetail() {
  if (shellState.settings.activeCardId === "appearance") {
    endAppearancePreview();
  }
  if (shellState.settings.activeCardId === "connectors" && shellState.settings.connectors && shellState.settings.connectors.activeConnectorId) {
    updateSettingsDraftFromForm();
    shellState.settings.connectors.activeConnectorId = "";
    renderSettingsDetail();
    return;
  }
  if (shellState.settings.activeCardId === "connectors") {
    shellState.settings.activeCardId = "";
    if (shellState.settings.connectors) {
      shellState.settings.connectors.activeConnectorId = "";
    }
    shellState.settings.draft = null;
    shellState.settings.savedSnapshot = "";
    renderSettingsCategories();
    return;
  }
  if (settingsDraftIsDirty()) {
    saveSettingsDetail();
    if (settingsDraftIsDirty()) {
      return;
    }
  }
  shellState.settings.activeCardId = "";
  if (shellState.settings.connectors) {
    shellState.settings.connectors.activeConnectorId = "";
  }
  shellState.settings.draft = null;
  shellState.settings.savedSnapshot = "";
  renderSettingsCategories();
}

function renderSettingsDetail() {
  if (shellState.settings.activeCardId === "workflows") {
    if (shellState.view !== "workflows") {
      openWorkflowScreen();
      return;
    }
    renderWorkflowScreen();
    return;
  }
  if (shellState.settings.activeCardId === "automations" && shellState.view === "automations") {
    renderAutomationsScreen();
    return;
  }
  const grid = document.getElementById("settings-category-grid");
  const category = findSettingsCategory(shellState.settings.activeCardId);
  if (!grid || !category) {
    return;
  }
  if (category.id === "capabilities" && typeof capabilitySettingsCaptureScrollState === "function") {
    capabilitySettingsCaptureScrollState();
  }
  const draft = shellState.settings.draft || settingsValuesForCard(category.id);
  const dirty = settingsDraftIsDirty();
  const saveDisabled = dirty ? "" : " disabled";
  const saved = shellState.settings.lastSavedAt
    ? "<span class='settings-save-status'>Saved " + escapeHtml(compactDateTime(shellState.settings.lastSavedAt)) + "</span>"
    : "";
  const actions = category.id === "workflows" || category.id === "connectors" || category.id === "agents" || category.id === "capabilities" || category.id === "automations" || category.id === "models" || category.id === "appearance"
    ? ""
    : "<div class='settings-detail-actions'>" +
        saved +
        "<button class='settings-save-button' type='button' data-settings-save" + saveDisabled + ">Save</button>" +
      "</div>";
  const detailHeader = "<header class='settings-detail-head'>" +
        "<button class='settings-back-button' type='button' data-settings-back aria-label='Back to settings'>‹</button>" +
        "<div class='settings-detail-title'>" +
          "<p>" + escapeHtml(category.sectionTitle) + "</p>" +
          "<h3>" + escapeHtml(category.title) + "</h3>" +
          "<span>" + escapeHtml(category.description) + "</span>" +
        "</div>" +
        actions +
      "</header>";
  const bodyHtml = shellState.settings.loadingCardId === category.id
    ? settingsDetailLoadingHtml(category)
    : (category.id === "appearance"
      ? appearanceSettingsHtml()
      : category.id === "workflows"
      ? workflowBuilderHtml(draft)
      : category.id === "connectors"
        ? connectorsSettingsHtml(draft)
        : category.id === "memory"
          ? memorySettingsHtml(draft)
        : category.id === "planner"
          ? plannerSettingsHtml(draft)
        : category.id === "models"
          ? modelsSettingsHtml(draft)
        : category.id === "agents"
        ? agentsSettingsHtml(draft)
        : category.id === "capabilities"
          ? capabilitiesSettingsHtml(draft)
          : category.id === "approvals"
            ? approvalsSettingsHtml(draft)
            : category.id === "secrets"
              ? secretsSettingsHtml(draft)
              : category.id === "automations"
                ? automationsSettingsHtml(draft)
                : category.id === "voice"
                  ? audioSettingsHtml(draft)
            : category.id === "qa"
              ? qaSettingsHtml(draft)
          : "<form class='settings-detail-form'>" + settingsFormHtml(category.id, draft) + "</form>");
  grid.innerHTML = "<section class='settings-detail-panel'>" +
    detailHeader +
    bodyHtml +
  "</section>";
  if (typeof hydrateWorkflowScheduleDaySummaries === "function") {
    hydrateWorkflowScheduleDaySummaries(grid);
  }
  if (category.id === "capabilities" && typeof capabilitySettingsRestoreScrollState === "function") {
    capabilitySettingsRestoreScrollState();
  }
}

function settingsDetailLoadingHtml(category) {
  return "<section class='settings-loading-panel' aria-live='polite'>" +
    "<span class='settings-category-icon' aria-hidden='true'><i class='fa-solid fa-circle-notch workflow-spin'></i></span>" +
    "<div><h4>Loading " + escapeHtml(category.title) + "</h4><p>Refreshing stored settings.</p></div>" +
  "</section>";
}

function qaSettingsHtml(values) {
  return "<form class='settings-detail-form qa-settings-form'>" +
    "<section class='qa-settings-intro'>" +
      "<span class='settings-category-icon' aria-hidden='true'><i class='fa-solid fa-shield-halved'></i></span>" +
      "<div><h4>Agent quality rules</h4><p>These preferences are saved with dashboard settings so agents can use the same linting, accessibility, security, and code-review standards when planning or checking their work. Custom rule blocks must use one rule per line, starting with '- '.</p></div>" +
    "</section>" +
    settingsFormHtml("qa", values) +
  "</form>";
}

function qaRuleBlock(lines) {
  return lines.map(function(line) {
    return "- " + line;
  }).join("\\n");
}

function qaRuleHint(text) {
  return text + " Format: one rule per line, each starting with '- '.";
}

function qaStructuredRuleFields() {
  return [
    "customVerificationRules",
    "customLintRules",
    "customAccessibilityStandards",
    "customSecurityChecks",
    "customCodeSmells"
  ];
}

function qaValidateStructuredRuleBlock(label, value) {
  const lines = String(value || "").split(/\\r?\\n/).map(function(line) {
    return line.trim();
  }).filter(Boolean);
  if (lines.length === 0) {
    return label + " needs at least one rule.";
  }
  const badLine = lines.find(function(line) {
    return !/^-\\s+\\S.{7,}$/.test(line);
  });
  if (badLine) {
    return label + " has an invalid rule: " + badLine + ". Use '- ' followed by at least 8 characters.";
  }
  return "";
}

function validateQaSettingsDraft(draft) {
  const labels = {
    customVerificationRules: "Custom verification rules",
    customLintRules: "Custom linting rules",
    customAccessibilityStandards: "Custom accessibility standards",
    customSecurityChecks: "Custom security checks",
    customCodeSmells: "Custom code-smell rules"
  };
  const errors = qaStructuredRuleFields().map(function(name) {
    return qaValidateStructuredRuleBlock(labels[name] || name, draft[name]);
  }).filter(Boolean);
  return errors;
}

function showQaSettingsValidation(errors) {
  const form = document.querySelector(".qa-settings-form");
  if (!form) {
    renderSystemMessage(errors.join(" "));
    return;
  }
  const existing = form.querySelector(".qa-settings-validation");
  if (existing) {
    existing.remove();
  }
  qaStructuredRuleFields().forEach(function(name) {
    const input = form.elements[name];
    if (input) {
      input.classList.remove("invalid");
    }
  });
  if (!errors.length) {
    return;
  }
  form.insertAdjacentHTML("afterbegin", "<section class='qa-settings-validation'><b>Fix QA rule format before saving</b><ul>" + errors.map(function(error) {
    return "<li>" + escapeHtml(error) + "</li>";
  }).join("") + "</ul></section>");
  qaStructuredRuleFields().forEach(function(name) {
    const input = form.elements[name];
    if (input && qaValidateStructuredRuleBlock(name, input.value)) {
      input.classList.add("invalid");
    }
  });
}

function settingsFormHtml(cardId, values) {
  const fields = settingsFieldCatalog()[cardId] || [];
  return fields.map(function(field) {
    if (field.type === "group") {
      return "<section class='settings-field-group'><h4>" + escapeHtml(field.label) + "</h4><div>" + field.fields.map(function(item) {
        return settingsPreferenceFieldHtml(item, values);
      }).join("") + "</div></section>";
    }
    return settingsPreferenceFieldHtml(field, values);
  }).join("");
}

function settingsPreferenceFieldHtml(field, values) {
  const value = values[field.name] !== undefined ? values[field.name] : field.defaultValue;
  const hint = field.hint ? "<small>" + escapeHtml(field.hint) + "</small>" : "";
  const help = field.helpId ? "<a class='settings-help-link' href='#" + escapeAttr(field.helpId) + "' aria-label='Show help for " + escapeAttr(field.label) + "'><i class='fa-solid fa-circle-info' aria-hidden='true'></i></a>" : "";
  if (field.type === "checkbox") {
    return "<label class='settings-toggle-row'>" +
      "<span><b>" + escapeHtml(field.label) + help + "</b>" + hint + "</span>" +
      "<input type='checkbox' name='" + escapeAttr(field.name) + "'" + (value ? " checked" : "") + ">" +
    "</label>";
  }
  if (field.type === "textarea") {
    return "<label class='settings-field-row'><span><b>" + escapeHtml(field.label) + help + "</b>" + hint + "</span>" +
      "<textarea name='" + escapeAttr(field.name) + "' rows='4'>" + escapeHtml(String(value ?? "")) + "</textarea></label>";
  }
  if (field.type === "hidden") {
    return "<input type='hidden' name='" + escapeAttr(field.name) + "' value='" + escapeAttr(String(value ?? "")) + "'>";
  }
  if (field.type === "select") {
    return "<label class='settings-field-row'><span><b>" + escapeHtml(field.label) + help + "</b>" + hint + "</span>" +
      "<select name='" + escapeAttr(field.name) + "'>" + field.options.map(function(option) {
        const optionValue = typeof option === "string" ? option : option.value;
        const label = typeof option === "string" ? option : option.label;
        return "<option value='" + escapeAttr(optionValue) + "'" + (String(optionValue) === String(value) ? " selected" : "") + ">" + escapeHtml(label) + "</option>";
      }).join("") + "</select></label>";
  }
  return "<label class='settings-field-row'><span><b>" + escapeHtml(field.label) + help + "</b>" + hint + "</span>" +
    "<input type='" + escapeAttr(field.type || "text") + "' name='" + escapeAttr(field.name) + "' value='" + escapeAttr(String(value ?? "")) + "'" +
      (field.min !== undefined ? " min='" + escapeAttr(String(field.min)) + "'" : "") +
      (field.max !== undefined ? " max='" + escapeAttr(String(field.max)) + "'" : "") +
    "></label>";
}

function settingsFieldCatalog() {
  return {
    projects: [
      { type: "text", name: "defaultProjectName", label: "Default project name", defaultValue: conversationProjectName(activeProjectSessionPayload()), hint: "Used for new dashboard sessions." },
      { type: "text", name: "defaultProjectPath", label: "Default project directory", defaultValue: shellState.activeProjectPath || ".", hint: "Coordinator messages use this as repoPath for new sessions." },
      { type: "select", name: "sessionNaming", label: "Session naming", defaultValue: "smart", options: [{ value: "smart", label: "Smart titles from first request" }, { value: "manual", label: "Manual titles" }] },
      { type: "checkbox", name: "rememberLastProject", label: "Remember last active project", defaultValue: true, hint: "Restores the selected project after dashboard reload." }
    ],
    dashboard: [
      { type: "number", name: "artifactPanelWidth", label: "Artifact panel width", defaultValue: shellState.artifactPanel.width, min: 300, max: 900 },
      { type: "select", name: "defaultView", label: "Default view", defaultValue: "chat", options: ["chat", "settings"] },
      { type: "select", name: "refreshCadence", label: "Refresh cadence", defaultValue: "live", options: [{ value: "live", label: "Live events" }, { value: "slow", label: "Slow polling" }, { value: "manual", label: "Manual" }] },
      { type: "checkbox", name: "compactProjectNav", label: "Prefer compact project navigation", defaultValue: false }
    ],
    memory: [
      { type: "group", label: "Memory storage", fields: [
        { type: "select", name: "memoryStoreBackend", label: "Storage backend", defaultValue: "sqlite", options: [{ value: "sqlite", label: "SQLite records" }, { value: "sqlite-vector", label: "SQLite + local vector index" }, { value: "qdrant", label: "Qdrant vector DB" }, { value: "lancedb", label: "LanceDB vector DB" }], hint: "Durable memories, candidates, context packets, and review reports use SQLite today. Vector backends support larger retrieval surfaces." },
        { type: "text", name: "sqlitePath", label: "SQLite database path", defaultValue: ".agent-harness/agent-harness.db", hint: "Local durable memory store used by Aegis." },
        { type: "select", name: "embeddingProvider", label: "Embedding provider", defaultValue: "local-hashing", options: [{ value: "local-hashing", label: "Local hashing" }, { value: "ollama", label: "Ollama embeddings" }], hint: "Local hashing is always available; Ollama improves semantic recall when a local embedding model is running." },
        { type: "text", name: "embeddingModel", label: "Embedding model", defaultValue: "nomic-embed-text", hint: "Used when the embedding provider needs a model name." },
        { type: "text", name: "vectorCollection", label: "Vector collection", defaultValue: "agent_harness_memory", hint: "Collection/table name for Qdrant, LanceDB, or local vector indexes." },
        { type: "number", name: "similarityThreshold", label: "Recall threshold", defaultValue: 72, min: 1, max: 100, hint: "Minimum retrieval match score. Higher values recall fewer but more relevant memories." }
      ] },
      { type: "group", label: "Local storage locations", fields: [
        { type: "text", name: "workspaceRunsPath", label: "Workspaces and runs", defaultValue: memoryDefaultStoragePath("runs"), hint: "Run workspaces, traces, plans, and generated run artifacts. Runtime writes currently use this active data-dir convention." },
        { type: "text", name: "assetStoragePath", label: "Assets", defaultValue: memoryDefaultStoragePath("assets"), hint: "Shared generated assets, reusable media, and future artifact-library files." },
        { type: "text", name: "projectStoragePath", label: "Projects", defaultValue: memoryDefaultStoragePath("projects"), hint: "Project-level research sources, project metadata, and project-scoped generated materials." },
        { type: "text", name: "uploadStoragePath", label: "Uploads", defaultValue: memoryDefaultStoragePath("uploads"), hint: "User-uploaded documents, images, spreadsheets, and other source files before indexing." }
      ] },
      { type: "group", label: "What gets saved", fields: [
        { type: "checkbox", name: "summarizeConversations", label: "Summarize conversations", defaultValue: true, hint: "Create auditable conversation summary memory records." },
        { type: "checkbox", name: "saveDecisions", label: "Decisions", defaultValue: true, hint: "Persist durable decisions and project direction." },
        { type: "checkbox", name: "saveUserPreferences", label: "User preferences", defaultValue: true, hint: "Persist recurring style, workflow, and collaboration preferences." },
        { type: "checkbox", name: "saveProjectFacts", label: "Project facts", defaultValue: true, hint: "Persist stable facts about projects, repos, connectors, and workflows." },
        { type: "checkbox", name: "saveCodebaseConventions", label: "Codebase conventions", defaultValue: true, hint: "Persist naming, folder, testing, and architecture conventions." },
        { type: "checkbox", name: "saveFollowUps", label: "Follow-ups and open questions", defaultValue: true, hint: "Capture unresolved items that should survive a session." },
        { type: "checkbox", name: "saveFailurePatterns", label: "Failure patterns", defaultValue: true, hint: "Remember recurring blockers, flaky commands, and repair notes." },
        { type: "checkbox", name: "excludeSecrets", label: "Never save secrets or credentials", defaultValue: true, hint: "Filter API keys, OAuth tokens, passwords, and secret values from long-term memory." },
        { type: "textarea", name: "memorySaveRules", label: "Memory save rules", defaultValue: memoryRuleBlock(["Save stable decisions, recurring user preferences, project facts, and conventions that will help future work.", "Prefer short factual memories with clear source context over broad session transcripts.", "Record enough evidence to audit why a memory was created or promoted."]), hint: memoryRuleHint("Rules the memory curator should follow when creating candidates.") },
        { type: "textarea", name: "memoryExclusionRules", label: "Memory exclusion rules", defaultValue: memoryRuleBlock(["Do not save OAuth tokens, API keys, passwords, private credentials, or raw secret values.", "Do not save temporary debugging chatter, transient command output, or facts that are only true for a single failed attempt.", "Do not promote uncertain claims without evidence from the conversation, run trace, or user confirmation."]), hint: memoryRuleHint("Content the curator should leave out of long-term memory.") }
      ] },
      { type: "group", label: "Recall and personalization", fields: [
        { type: "select", name: "personalizationMode", label: "Personalization", defaultValue: "reviewed", options: [{ value: "off", label: "Off" }, { value: "reviewed", label: "Reviewed memory only" }, { value: "active", label: "Active memory and candidates" }], hint: "Controls how aggressively agents use saved memory during planning." },
        { type: "number", name: "retentionDays", label: "Memory review window", defaultValue: 90, min: 1, max: 365, hint: "Age window used when reviewing stale or duplicate records." },
        { type: "number", name: "maxMemoryItems", label: "Max recalled memories", defaultValue: 12, min: 1, max: 50, hint: "Caps how many memories can be inserted into a working context packet." },
        { type: "checkbox", name: "includeCandidateMemory", label: "Include candidates in preview", defaultValue: false, hint: "Let previews show unpromoted memory candidates for inspection." },
        { type: "textarea", name: "notes", label: "Personal context notes", defaultValue: "", hint: "Optional manual guidance appended to memory policy." }
      ] },
      { type: "group", label: "Dreaming", fields: [
        { type: "checkbox", name: "dreamingEnabled", label: "Enable dreaming", defaultValue: false, hint: "Runs memory maintenance across chats/sessions to consolidate durable long-term context." },
        { type: "select", name: "dreamingSchedule", label: "Cadence", defaultValue: "nightly", options: [{ value: "nightly", label: "Nightly" }, { value: "weeknights", label: "Weeknights" }, { value: "weekly", label: "Weekly" }, { value: "manual", label: "Manual only" }] },
        { type: "time", name: "dreamingRunTime", label: "Run time", defaultValue: "02:30", hint: "Local 24-hour time when the consolidation job should run." },
        { type: "text", name: "dreamingTimezone", label: "Timezone", defaultValue: memoryBrowserTimezone(), hint: "Defaults to this browser timezone." },
        { type: "select", name: "dreamingScope", label: "Scope", defaultValue: "all-chats", options: [{ value: "all-chats", label: "All chats and sessions" }, { value: "active-projects", label: "Active projects only" }, { value: "current-project", label: "Current project only" }] },
        { type: "select", name: "dreamingWriteMode", label: "Write mode", defaultValue: "review-first", options: [{ value: "review-first", label: "Create candidates for review" }, { value: "auto-promote-high-confidence", label: "Auto-promote high-confidence" }, { value: "dry-run", label: "Dry run only" }], hint: "Maps to memory review and candidate promotion behavior." },
        { type: "number", name: "dreamingMinConversationAgeHours", label: "Minimum conversation age", defaultValue: 12, min: 1, max: 720, hint: "Avoid summarizing very fresh sessions that may still be active." },
        { type: "number", name: "dreamingMaxSessionsPerRun", label: "Max sessions per run", defaultValue: 25, min: 1, max: 500, hint: "Bounds nightly work for large chat histories." },
        { type: "checkbox", name: "dreamingArchiveStale", label: "Archive stale memories", defaultValue: false, hint: "Allow the maintenance run to archive stale duplicate records." },
        { type: "textarea", name: "dreamingPromotionRules", label: "Dreaming promotion rules", defaultValue: memoryRuleBlock(["Promote only high-confidence candidates with clear evidence and durable future value.", "Keep ambiguous, conflicting, or sensitive candidates in review instead of promoting automatically.", "Prefer project-scoped memories for repo conventions and user-scoped memories for stable collaboration preferences."]), hint: memoryRuleHint("Rules for nightly consolidation and candidate promotion.") }
      ] }
    ],
    planner: [
      { type: "group", label: "Sources", fields: [
        { type: "checkbox", name: "gmailEnabled", label: "Gmail enabled", defaultValue: true, hint: "Allow default Planner refreshes to ingest connected Gmail accounts." },
        { type: "checkbox", name: "calendarEnabled", label: "Google Calendar enabled", defaultValue: true, hint: "Allow default Planner refreshes to ingest connected Google Calendar accounts." },
        { type: "checkbox", name: "slackEnabled", label: "Slack enabled", defaultValue: false, hint: "Allow default Planner refreshes to ingest connected Slack channel messages." },
        { type: "number", name: "gmailLookbackDays", label: "Gmail lookback days", defaultValue: 14, min: 1, max: 365, hint: "Default Gmail refresh window when no explicit start date is supplied." },
        { type: "number", name: "calendarDaysBack", label: "Calendar days back", defaultValue: 7, min: 0, max: 365, hint: "Default calendar refresh history when no explicit start date is supplied." },
        { type: "number", name: "calendarDaysAhead", label: "Calendar days ahead", defaultValue: 90, min: 1, max: 730, hint: "Default calendar future window when no explicit end date is supplied." }
      ] },
      { type: "group", label: "Priority overrides", fields: [
        { type: "textarea", name: "highPriorityCalendarIds", label: "High-priority calendars", defaultValue: "", hint: "One calendar id per line or comma separated." },
        { type: "textarea", name: "mediumPriorityCalendarIds", label: "Medium-priority calendars", defaultValue: "", hint: "One calendar id per line or comma separated." },
        { type: "textarea", name: "highPriorityContacts", label: "High-priority contacts", defaultValue: "", hint: "One organizer email per line or comma separated." }
      ] },
      { type: "group", label: "Conflict handling", fields: [
        { type: "select", name: "conflictResolutionPolicy", label: "Resolution policy", defaultValue: "suggest", options: [{ value: "manual", label: "Manual review only" }, { value: "suggest", label: "Suggest resolution" }, { value: "agent_draft", label: "Agent drafts changes" }, { value: "auto_tasks_only", label: "Auto-move tasks only" }, { value: "auto_low_risk", label: "Auto low-risk items" }], hint: "Caps how far Planner can go when a lower-priority item conflicts with a higher-priority item." }
      ] },
      { type: "group", label: "Assessment and retrieval", fields: [
        { type: "select", name: "assessmentFallbackMode", label: "Assessment fallback", defaultValue: "disabled", options: [{ value: "disabled", label: "Model required" }, { value: "heuristic", label: "Heuristic fallback" }], hint: "Controls whether source assessment can fall back to deterministic local heuristics." },
        { type: "select", name: "retrievalBackend", label: "Retrieval backend", defaultValue: "local", options: [{ value: "local", label: "Local hybrid search" }, { value: "elasticsearch", label: "Elasticsearch" }, { value: "hybrid", label: "Hybrid ES + local" }], hint: "Saving an ES backend starts the configured ES CLI action when needed, then queues Planner indexing." }
      ] }
    ],
    models: [
      { type: "select", name: "defaultProvider", label: "Default provider", defaultValue: "codex", options: typeof registeredModelProviders === "function" ? registeredModelProviders() : ["codex", "ollama", "opencode-zen", "opencode-go"] },
      { type: "text", name: "defaultModel", label: "Default model", defaultValue: shellState.coordinatorProfile && shellState.coordinatorProfile.model ? shellState.coordinatorProfile.model : "" },
      { type: "checkbox", name: "requireCapabilityMatch", label: "Require capability match", defaultValue: true, hint: "Vision and browser roles should only route to capable models." },
      { type: "checkbox", name: "preferLocalModels", label: "Prefer local models when capable", defaultValue: false }
    ],
    agents: [
      { type: "select", name: "coordinatorPromptProfile", label: "Coordinator prompt profile", defaultValue: "force", options: ["force", "balanced", "minimal"] },
      { type: "number", name: "defaultSpecialistBudget", label: "Default specialist budget", defaultValue: 2, min: 1, max: 8 },
      { type: "checkbox", name: "allowParallelSpecialists", label: "Allow parallel specialists", defaultValue: true },
      { type: "select", name: "escalationStyle", label: "Escalation style", defaultValue: "evidence", options: [{ value: "evidence", label: "Evidence first" }, { value: "concise", label: "Concise" }, { value: "verbose", label: "Verbose" }] }
    ],
    workflows: [
      { type: "text", name: "defaultVerifierCommand", label: "Default verifier command", defaultValue: 'node -e "process.exit(0)"' },
      { type: "number", name: "repairAttempts", label: "Repair attempts", defaultValue: 2, min: 0, max: 5 },
      { type: "checkbox", name: "createPlanArtifacts", label: "Create plan artifacts", defaultValue: true },
      { type: "select", name: "workflowMode", label: "Workflow mode", defaultValue: "adaptive", options: ["adaptive", "single-agent", "full-workflow"] }
    ],
    capabilities: [
      { type: "checkbox", name: "smokeCheckOnStartup", label: "Run smoke diagnostics", defaultValue: false },
      { type: "checkbox", name: "requireRolePrerequisites", label: "Require role prerequisites", defaultValue: true },
      { type: "checkbox", name: "showUnavailableTools", label: "Show unavailable tools", defaultValue: true },
      { type: "textarea", name: "capabilityNotes", label: "Capability notes", defaultValue: "" }
    ],
    qa: [
      { type: "group", label: "Commands agents should run", fields: [
        { type: "text", name: "lintCommand", label: "Lint command", defaultValue: "npm run lint", hint: "Primary lint command agents should run before calling work complete." },
        { type: "text", name: "testCommand", label: "Test command", defaultValue: "npm test", hint: "Default verification command when no task-specific test is known." },
        { type: "text", name: "typecheckCommand", label: "Typecheck command", defaultValue: "npm run build", hint: "Use this for TypeScript or compile-time checks." },
        { type: "text", name: "formatCommand", label: "Format command", defaultValue: "", hint: "Optional formatter command, such as npm run format." },
        { type: "textarea", name: "customVerificationRules", label: "Custom verification rules", defaultValue: qaRuleBlock(["Run the lint, typecheck, and targeted test commands before marking implementation work complete.", "Prefer focused tests for changed modules, then broaden coverage when shared behavior changes.", "When a command cannot run, record the exact command, failure reason, and remaining risk."]), hint: qaRuleHint("Project-specific commands, paths, or evidence agents should collect.") }
      ] },
      { type: "group", label: "Linting rules", fields: [
        { type: "checkbox", name: "lintNoUnusedCode", label: "Flag unused code", defaultValue: true },
        { type: "checkbox", name: "lintNoImplicitAny", label: "Avoid implicit any or weak typing", defaultValue: true },
        { type: "checkbox", name: "lintImportOrder", label: "Keep imports organized", defaultValue: true },
        { type: "checkbox", name: "lintNoConsoleLogs", label: "Flag leftover console/debug logs", defaultValue: true },
        { type: "checkbox", name: "lintNoDeadBranches", label: "Flag dead branches and unreachable code", defaultValue: true },
        { type: "textarea", name: "customLintRules", label: "Custom linting rules", defaultValue: qaRuleBlock(["Use existing project patterns before adding new abstractions or dependencies.", "Keep imports, exports, and file boundaries consistent with neighboring modules.", "Remove temporary logging, unused variables, dead branches, and placeholder code before handoff."]), hint: qaRuleHint("House style, naming, folder, dependency, or framework-specific lint expectations.") }
      ] },
      { type: "group", label: "Accessibility standards", fields: [
        { type: "checkbox", name: "a11yKeyboardNavigation", label: "Keyboard navigation", defaultValue: true },
        { type: "checkbox", name: "a11yVisibleFocus", label: "Visible focus states", defaultValue: true },
        { type: "checkbox", name: "a11yColorContrast", label: "WCAG AA color contrast", defaultValue: true },
        { type: "checkbox", name: "a11yFormLabels", label: "Labels for form controls", defaultValue: true },
        { type: "checkbox", name: "a11yAriaOnlyWhenNeeded", label: "ARIA only when needed", defaultValue: true },
        { type: "checkbox", name: "a11ySemanticHtml", label: "Semantic HTML landmarks and headings", defaultValue: true },
        { type: "checkbox", name: "a11yReducedMotion", label: "Reduced motion support", defaultValue: true },
        { type: "textarea", name: "customAccessibilityStandards", label: "Custom accessibility standards", defaultValue: qaRuleBlock(["Every interactive control must have a durable accessible name and visible focus state.", "Forms must use labels, helpful defaults, and validation messages that explain how to recover.", "Layouts must remain readable at mobile and desktop widths without clipped text or overlapping controls."]), hint: qaRuleHint("Product-specific accessibility requirements agents should check.") }
      ] },
      { type: "group", label: "Security checks", fields: [
        { type: "checkbox", name: "securitySecrets", label: "No secrets or tokens in code", defaultValue: true },
        { type: "checkbox", name: "securityInputValidation", label: "Input validation and parsing", defaultValue: true },
        { type: "checkbox", name: "securityInjection", label: "Injection risks", defaultValue: true },
        { type: "checkbox", name: "securityAuthz", label: "Auth and permission boundaries", defaultValue: true },
        { type: "checkbox", name: "securityDependencyRisk", label: "Dependency risk", defaultValue: true },
        { type: "checkbox", name: "securityUnsafeFileAccess", label: "Unsafe file or path access", defaultValue: true },
        { type: "checkbox", name: "securityExternalRequests", label: "External request safety", defaultValue: true },
        { type: "textarea", name: "customSecurityChecks", label: "Custom security checks", defaultValue: qaRuleBlock(["Never persist OAuth secrets, API keys, tokens, or personal data in browser-visible state unless explicitly designed for it.", "Validate and normalize external input before using it in file paths, shell commands, requests, or persisted workflow data.", "Treat connector actions, webhooks, and external writes as permissioned operations with clear account and scope boundaries."]), hint: qaRuleHint("Threat-model notes, sensitive files, or project-specific security concerns.") }
      ] },
      { type: "group", label: "Code smells", fields: [
        { type: "checkbox", name: "smellDuplication", label: "Duplication", defaultValue: true },
        { type: "checkbox", name: "smellLargeFunctions", label: "Large functions or components", defaultValue: true },
        { type: "checkbox", name: "smellHighComplexity", label: "High branching complexity", defaultValue: true },
        { type: "checkbox", name: "smellTightCoupling", label: "Tight coupling and hidden dependencies", defaultValue: true },
        { type: "checkbox", name: "smellPoorNames", label: "Unclear naming", defaultValue: true },
        { type: "checkbox", name: "smellWeakErrors", label: "Weak error handling", defaultValue: true },
        { type: "checkbox", name: "smellMissingTests", label: "Missing or shallow tests", defaultValue: true },
        { type: "textarea", name: "customCodeSmells", label: "Custom code-smell rules", defaultValue: qaRuleBlock(["Avoid adding UI state that is not persisted, derived, or reset through an existing lifecycle.", "Prefer small targeted helpers over large mixed-responsibility functions when behavior branches grow.", "Call out duplicated workflow, connector, or settings logic when a shared pattern already exists."]), hint: qaRuleHint("Patterns your agents should avoid or call out during review.") }
      ] }
    ],
    approvals: [
      { type: "hidden", name: "approvalWorkflowsJson", label: "Approval workflows", defaultValue: defaultApprovalWorkflowsJson() },
      { type: "group", label: "Permissions and approval triggers", fields: [
        { type: "select", name: "defaultApprovalMode", label: "Default decision mode", defaultValue: "human-gated", options: [{ value: "human-gated", label: "Approval gated" }, { value: "inspect-first", label: "Inspect before approve" }, { value: "audit-only", label: "Audit only for low risk" }], hint: "Baseline behavior when a specific process does not override a policy class." },
        { type: "select", name: "repoWriteApproval", label: "Repo-write approval", defaultValue: "verified-bundle", options: [{ value: "verified-bundle", label: "Verified patch bundle" }, { value: "conversation", label: "Conversation approval" }, { value: "blocked", label: "Blocked unless process exists" }], hint: "Repository mutation should stay tied to exact evidence and hashes." },
        { type: "checkbox", name: "externalWriteApproval", label: "External writes require approval", defaultValue: true, hint: "Email, OAuth connector, webhook, and account mutations pause for review." },
        { type: "checkbox", name: "selfExtensionApproval", label: "Self-extension requires approval", defaultValue: true, hint: "Plugin, skill, tool, and harness self-development changes stay reviewed." },
        { type: "checkbox", name: "automationApprovalInheritance", label: "Automations inherit approval rules", defaultValue: true, hint: "Scheduled and webhook runs still hit runtime approval checkpoints." }
      ] },
      { type: "group", label: "Evidence and audit settings", fields: [
        { type: "checkbox", name: "requirePatchEvidence", label: "Require patch evidence", defaultValue: true },
        { type: "checkbox", name: "requireHashReview", label: "Require hash review", defaultValue: true, hint: "Reviewer must acknowledge bundle hashes before approval." },
        { type: "checkbox", name: "requirePolicyReview", label: "Require policy class review", defaultValue: true, hint: "Reviewer must see why the action was gated." },
        { type: "number", name: "staleApprovalMinutes", label: "Stale approval window", defaultValue: 30, min: 1, max: 240 },
        { type: "number", name: "approvalAuditRetentionDays", label: "Audit retention", defaultValue: 90, min: 1, max: 365 }
      ] }
    ],
    secrets: [
      { type: "group", label: "Registry behavior", fields: [
        { type: "checkbox", name: "providerHealthChecks", label: "Provider health checks", defaultValue: true, hint: "Check whether local secret material exists for configured provider records." },
        { type: "checkbox", name: "redactedSecretPreviews", label: "Redacted previews", defaultValue: true, hint: "Only show masked previews and hashes, never raw values." },
        { type: "select", name: "credentialAliasMode", label: "Credential alias mode", defaultValue: "provider", options: [{ value: "provider", label: "Provider aliases" }, { value: "strict", label: "Strict provider ids" }] },
        { type: "checkbox", name: "showDeletedSecrets", label: "Show deleted records", defaultValue: true, hint: "Keep deleted registry records visible for audit while material is removed." }
      ] }
    ],
    connectors: [
      { type: "text", name: "gmailClientId", label: "OAuth client ID", defaultValue: "" },
      { type: "password", name: "gmailClientSecret", label: "OAuth client secret", defaultValue: "" },
      { type: "text", name: "gmailRedirectUri", label: "Redirect URI", defaultValue: window.location.origin + "/oauth/callback" },
      { type: "text", name: "gmailScopes", label: "Scopes", defaultValue: workflowGmailSupportedScopes().map(function(scope) { return scope.value; }).join(" ") },
      { type: "text", name: "githubClientId", label: "GitHub OAuth client ID", defaultValue: "" },
      { type: "password", name: "githubClientSecret", label: "GitHub OAuth client secret", defaultValue: "" },
      { type: "text", name: "githubRedirectUri", label: "GitHub redirect URI", defaultValue: window.location.origin + "/oauth/callback" },
      { type: "text", name: "githubScopes", label: "GitHub scopes", defaultValue: workflowGitHubSupportedScopes().map(function(scope) { return scope.value; }).join(" ") },
      { type: "text", name: "gitlabClientId", label: "GitLab OAuth client ID", defaultValue: "" },
      { type: "password", name: "gitlabClientSecret", label: "GitLab OAuth client secret", defaultValue: "" },
      { type: "text", name: "gitlabRedirectUri", label: "GitLab redirect URI", defaultValue: window.location.origin + "/oauth/callback" },
      { type: "text", name: "gitlabScopes", label: "GitLab scopes", defaultValue: workflowGitLabSupportedScopes().map(function(scope) { return scope.value; }).join(" ") },
      { type: "text", name: "calendlyClientId", label: "Calendly OAuth client ID", defaultValue: "" },
      { type: "password", name: "calendlyClientSecret", label: "Calendly OAuth client secret", defaultValue: "" },
      { type: "text", name: "calendlyRedirectUri", label: "Calendly redirect URI", defaultValue: window.location.origin + "/oauth/callback" },
      { type: "text", name: "calendlyScopes", label: "Calendly scopes", defaultValue: workflowCalendlySupportedScopes().map(function(scope) { return scope.value; }).join(" ") }
    ],
    automations: [],
    voice: [
      { type: "select", name: "audioProvider", label: "Audio provider", defaultValue: "openai-realtime", options: [{ value: "openai-realtime", label: "OpenAI Realtime" }, { value: "google-gemini", label: "Google Gemini" }, { value: "whisper", label: "Whisper" }, { value: "local", label: "Local" }] },
      { type: "text", name: "audioModel", label: "Audio model", defaultValue: "gpt-realtime" },
      { type: "text", name: "audioVoice", label: "Voice", defaultValue: "alloy" },
      { type: "select", name: "audioSessionMode", label: "Session type", defaultValue: "transcription", options: [{ value: "transcription", label: "Transcription" }, { value: "realtime-audio", label: "Live audio chat" }] },
      { type: "text", name: "audioConversationId", label: "Conversation", defaultValue: "" },
      { type: "text", name: "customAudioProvidersJson", label: "Custom audio providers", defaultValue: "[]" },
      { type: "text", name: "dictationLanguage", label: "Dictation language", defaultValue: navigator.language || "en-US" },
      { type: "checkbox", name: "audioUseTts", label: "Text to speech", defaultValue: true },
      { type: "checkbox", name: "audioUseStt", label: "Speech to text", defaultValue: true },
      { type: "checkbox", name: "audioUseLiveConversation", label: "Live audio chat", defaultValue: false },
      { type: "checkbox", name: "autoTranscribe", label: "Auto-transcribe audio sessions", defaultValue: true },
      { type: "select", name: "transcriptionProvider", label: "Transcription provider", defaultValue: "model", options: [{ value: "model", label: "Model-backed" }, { value: "browser", label: "Browser" }] },
      { type: "text", name: "newAudioProviderId", label: "New provider id", defaultValue: "" },
      { type: "text", name: "newAudioProviderLabel", label: "New provider label", defaultValue: "" },
      { type: "text", name: "newAudioProviderModel", label: "New provider model", defaultValue: "" },
      { type: "text", name: "newAudioProviderVoices", label: "New provider voices", defaultValue: "" }
    ]
  };
}

async function initializePlannerSettings(force) {
  if (!shellState.settings.planner) {
    shellState.settings.planner = { settings: null, statuses: [], retrievalStatus: null, statusMessage: "", statusKind: "", reindexing: false };
  }
  const state = shellState.settings.planner;
  if (!force && state.settings) {
    shellState.settings.draft = plannerSettingsFormValues(state.settings);
    shellState.settings.savedSnapshot = stableSettingsSnapshot(shellState.settings.draft);
    renderSettingsDetail();
    return;
  }
  try {
    const result = await Promise.all([
      shellRequest("/planner/settings"),
      shellRequest("/planner/retrieval/status").catch(function() {
        return null;
      }),
      shellRequest("/planner/sources/status").catch(function() {
        return [];
      })
    ]);
    state.settings = result[0];
    state.retrievalStatus = result[1];
    state.statuses = Array.isArray(result[2]) ? result[2] : [];
    state.statusMessage = "";
    state.statusKind = "";
    if (shellState.settings.activeCardId === "planner") {
      shellState.settings.draft = plannerSettingsFormValues(state.settings);
      shellState.settings.savedSnapshot = stableSettingsSnapshot(shellState.settings.draft);
      shellState.settings.lastSavedAt = state.settings.updatedAt || "";
    }
  } catch (error) {
    state.statusMessage = error.message || "Unable to load planner settings.";
    state.statusKind = "error";
  }
  renderSettingsDetail();
}

function plannerSettingsHtml(values) {
  const state = shellState.settings.planner || { settings: null, statuses: [], retrievalStatus: null, statusMessage: "", statusKind: "", reindexing: false };
  return "<form class='settings-detail-form planner-settings-form'>" +
    "<section class='memory-settings-intro'>" +
      "<span class='settings-category-icon' aria-hidden='true'><i class='fa-solid fa-list-check'></i></span>" +
      "<div><h4>Planner source control</h4><p>Planner settings are stored in the local Aegis database because refresh windows, priority overrides, and retrieval defaults affect backend source ingestion.</p></div>" +
    "</section>" +
    plannerSettingsStatusMessageHtml(state) +
    plannerSettingsSourceStatusHtml(state) +
    settingsFormHtml("planner", values) +
    plannerSettingsActionsHtml(state) +
  "</form>";
}

function plannerSettingsStatusMessageHtml(state) {
  if (!state.statusMessage) {
    return "";
  }
  const isError = state.statusKind === "error";
  return "<div class='" + escapeAttr(isError ? "settings-error" : "settings-notice planner-settings-status") + "'>" + escapeHtml(state.statusMessage) + "</div>";
}

function plannerSettingsSourceStatusHtml(state) {
  const statuses = plannerSettingsVisibleSourceStatuses(Array.isArray(state.statuses) ? state.statuses : []);
  const groups = plannerSettingsSourceStatusGroups(statuses);
  return "<section class='memory-record-management planner-settings-sources'>" +
    "<header><div><h4>Connected sources</h4><p>Current OAuth account state and Planner pending counts.</p></div>" +
    "<button class='settings-secondary-button' type='button' data-planner-settings-refresh><i class='fa-solid fa-rotate' aria-hidden='true'></i> Refresh</button></header>" +
    "<div class='memory-record-list planner-source-account-list'>" + (groups.length ? groups.map(plannerSettingsSourceGroupHtml).join("") : "<div class='memory-record-empty'>No connected Planner sources found.</div>") + "</div>" +
  "</section>";
}

function plannerSettingsSourceStatusGroups(statuses) {
  const groupsByKey = {};
  const groups = [];
  (Array.isArray(statuses) ? statuses : []).forEach(function(status) {
    if (!status) {
      return;
    }
    const email = String(status.accountEmail || status.label || status.accountId || "").trim();
    const key = email ? email.toLowerCase() : String(status.source || "source") + ":" + String(status.accountId || groups.length);
    if (!groupsByKey[key]) {
      groupsByKey[key] = {
        label: email || "Planner source",
        statuses: []
      };
      groups.push(groupsByKey[key]);
    }
    groupsByKey[key].statuses.push(status);
  });
  return groups;
}

function plannerSettingsSourceGroupHtml(group) {
  const statuses = Array.isArray(group.statuses) ? group.statuses : [];
  const needsReconnect = statuses.filter(function(status) { return status && !status.connected; }).length;
  const pendingTotal = statuses.reduce(function(total, status) {
    return total + (typeof status.pendingCount === "number" ? status.pendingCount : 0);
  }, 0);
  const summaryParts = [
    statuses.length === 1 ? "1 source" : String(statuses.length) + " sources",
    needsReconnect ? String(needsReconnect) + " needs reconnect" : "connected",
    pendingTotal ? String(pendingTotal) + " pending" : ""
  ].filter(Boolean);
  return "<article class='memory-record-card planner-source-account-card'>" +
    "<header><div><b>" + escapeHtml(group.label || "Planner source") + "</b><small>" + escapeHtml(summaryParts.join(" · ")) + "</small></div></header>" +
    "<div class='planner-source-row-list'>" + statuses.map(plannerSettingsSourceRowHtml).join("") + "</div>" +
  "</article>";
}

function plannerSettingsSourceRowHtml(status) {
  const stateText = status.connected ? "connected" : "needs reconnect";
  const pendingText = status.connected && status.pendingCount != null ? String(status.pendingCount) + " pending" : "";
  const statusText = status.connected ? pendingText : "token expired";
  const detail = plannerSettingsSourceRefreshText(status);
  return "<div class='planner-source-row " + escapeAttr(status.connected ? "connected" : "needs-reconnect") + "'>" +
    "<span class='planner-source-row-icon' aria-hidden='true'><i class='" + escapeAttr(plannerSettingsSourceIcon(status.source)) + "'></i></span>" +
    "<div><b>" + escapeHtml(plannerSettingsSourceLabel(status.source)) + "</b><small>" + escapeHtml([stateText, statusText].filter(Boolean).join(" · ")) + "</small>" + (detail ? "<p>" + escapeHtml(detail) + "</p>" : "") + plannerSettingsSourceMetadataHtml(status) + "</div>" +
    plannerSettingsSourceActionHtml(status) +
  "</div>";
}

function plannerSettingsSourceRefreshText(status) {
  if (!status || !status.connected) {
    return "";
  }
  const value = status.lastSuccessfulRefresh || status.lastRefreshRun || "";
  const timestamp = plannerSettingsSourceRefreshTimestamp(value);
  const label = timestamp ? plannerSettingsSourceRefreshTimestampLabel(timestamp) : "";
  return label ? "Last refreshed " + label : "No successful refresh recorded.";
}

function plannerSettingsSourceRefreshTimestamp(value) {
  if (!value) {
    return "";
  }
  if (typeof value === "string" || typeof value === "number") {
    return value;
  }
  if (typeof value === "object") {
    return value.completedAt || value.startedAt || value.updatedAt || value.createdAt || value.timestamp || "";
  }
  return "";
}

function plannerSettingsSourceRefreshTimestampLabel(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return "";
  }
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
}

function plannerSettingsVisibleSourceStatuses(statuses) {
  const connectedEmails = {};
  (Array.isArray(statuses) ? statuses : []).forEach(function(status) {
    if (status && status.connected) {
      const key = plannerSettingsSourceStatusEmailKey(status);
      if (key) {
        connectedEmails[key] = true;
      }
    }
  });
  return (Array.isArray(statuses) ? statuses : []).filter(function(status) {
    if (!status || status.connected) {
      return Boolean(status);
    }
    const key = plannerSettingsSourceStatusEmailKey(status);
    return !key || !connectedEmails[key];
  });
}

function plannerSettingsSourceStatusEmailKey(status) {
  const email = String(status && status.accountEmail || "").trim().toLowerCase();
  return email ? String(status.source || "") + ":" + email : "";
}

function plannerSettingsSourceActionHtml(status) {
  if (!status || status.connected || !status.accountId) {
    return "";
  }
  const reconnectableSources = ["gmail", "google-calendar", "slack"];
  if (reconnectableSources.indexOf(status.source) >= 0) {
    const label = "Reconnect " + plannerSettingsSourceLabel(status.source);
    return "<button class='settings-icon-button planner-source-action' type='button' data-workflow-oauth-reconnect-account='" + escapeAttr(status.accountId) + "' data-workflow-oauth-reconnect-connector='" + escapeAttr(status.source) + "' aria-label='" + escapeAttr(label) + "' data-workflow-tooltip='" + escapeAttr(label) + "'><i class='fa-solid fa-plug' aria-hidden='true'></i></button>";
  }
  return "";
}

function plannerSettingsSourceIcon(source) {
  if (source === "gmail") {
    return "fa-solid fa-envelope";
  }
  if (source === "google-calendar") {
    return "fa-solid fa-calendar-days";
  }
  if (source === "slack") {
    return "fa-brands fa-slack";
  }
  return "fa-solid fa-plug";
}

function plannerSettingsSourceMetadataHtml(status) {
  const metadata = status && status.metadata && typeof status.metadata === "object" ? status.metadata : {};
  const chips = [];
  if (status.source === "slack") {
    const channelIds = Array.isArray(metadata.channelIds) ? metadata.channelIds : [];
    const userIds = Array.isArray(metadata.userIds) ? metadata.userIds : [];
    const highChannels = Array.isArray(metadata.highPriorityChannelIds) ? metadata.highPriorityChannelIds : [];
    const highUsers = Array.isArray(metadata.highPriorityUserIds) ? metadata.highPriorityUserIds : [];
    chips.push(channelIds.length ? "Channels " + channelIds.slice(0, 3).join(", ") + (channelIds.length > 3 ? " +" + (channelIds.length - 3) : "") : "All configured channels");
    chips.push(userIds.length ? "Users " + userIds.slice(0, 3).join(", ") + (userIds.length > 3 ? " +" + (userIds.length - 3) : "") : "All users");
    chips.push(metadata.includeThreadReplies === false ? "Thread replies off" : "Thread replies on");
    if (highChannels.length) chips.push("High-priority channels " + highChannels.length);
    if (highUsers.length) chips.push("High-priority users " + highUsers.length);
  } else if (status.source === "google-calendar") {
    chips.push(metadata.writeScopeEnabled ? "Calendar writes enabled" : "Read-only calendar");
  }
  if (metadata.apiBaseUrlConfigured) {
    chips.push("Custom API base");
  }
  return chips.length
    ? "<div class='planner-source-metadata-chips'>" + chips.map(function(chip) { return "<span>" + escapeHtml(chip) + "</span>"; }).join("") + "</div>"
    : "";
}

function plannerSettingsActionsHtml(state) {
  const settings = state.settings || {};
  const retrieval = state.retrievalStatus && state.retrievalStatus.elasticsearch ? state.retrievalStatus : null;
  const es = retrieval ? retrieval.elasticsearch : null;
  return "<section class='memory-record-management planner-settings-actions'>" +
    "<header><div><h4>Knowledge maintenance</h4><p>Force a source refresh to rebuild Planner artifact knowledge with current settings.</p></div>" +
    "<button class='settings-secondary-button' type='button' data-planner-settings-reindex" + (state.reindexing ? " disabled" : "") + "><i class='fa-solid fa-arrows-rotate' aria-hidden='true'></i> " + escapeHtml(state.reindexing ? "Refreshing" : "Force refresh") + "</button></header>" +
    "<div class='memory-record-toolbar'><span>Retrieval backend: " + escapeHtml(plannerSettingsRetrievalLabel(settings.retrievalBackend || "local")) + "</span><span>Updated " + escapeHtml(settings.updatedAt ? compactDateTime(settings.updatedAt) : "never") + "</span></div>" +
    (es ? "<div class='planner-retrieval-state " + escapeAttr(es.state || "unknown") + "'>" +
      "<span><i class='fa-solid " + escapeAttr(plannerSettingsRetrievalIcon(es.state)) + "' aria-hidden='true'></i> " + escapeHtml(plannerSettingsRetrievalStateLabel(es.state)) + "</span>" +
      "<p>" + escapeHtml(es.message || "") + (es.url ? " · " + escapeHtml(es.url) : "") + "</p>" +
      (retrieval.indexingQueuedAt ? "<small>Indexing queued " + escapeHtml(compactDateTime(retrieval.indexingQueuedAt)) + "</small>" : "") +
    "</div>" : "") +
  "</section>";
}

function plannerSettingsRetrievalIcon(state) {
  if (state === "running") return "fa-circle-check";
  if (state === "starting") return "fa-spinner";
  if (state === "unreachable" || state === "unconfigured") return "fa-triangle-exclamation";
  if (state === "disabled") return "fa-database";
  return "fa-circle-info";
}

function plannerSettingsRetrievalStateLabel(state) {
  if (state === "running") return "Elasticsearch running";
  if (state === "starting") return "Elasticsearch starting";
  if (state === "unreachable") return "Elasticsearch unreachable";
  if (state === "unconfigured") return "Elasticsearch not configured";
  if (state === "disabled") return "Local retrieval active";
  return "Retrieval status unknown";
}

function plannerSettingsFormValues(settings) {
  const enabled = Array.isArray(settings.enabledSources) ? settings.enabledSources : ["gmail", "google-calendar"];
  return {
    gmailEnabled: enabled.indexOf("gmail") >= 0,
    calendarEnabled: enabled.indexOf("google-calendar") >= 0,
    slackEnabled: enabled.indexOf("slack") >= 0,
    gmailLookbackDays: settings.gmailLookbackDays ?? 14,
    calendarDaysBack: settings.calendarDaysBack ?? 7,
    calendarDaysAhead: settings.calendarDaysAhead ?? 90,
    highPriorityCalendarIds: plannerSettingsListText(settings.highPriorityCalendarIds),
    mediumPriorityCalendarIds: plannerSettingsListText(settings.mediumPriorityCalendarIds),
    highPriorityContacts: plannerSettingsListText(settings.highPriorityContacts),
    conflictResolutionPolicy: settings.conflictResolutionPolicy || "suggest",
    assessmentFallbackMode: settings.assessmentFallbackMode || "disabled",
    retrievalBackend: settings.retrievalBackend || "local"
  };
}

function plannerSettingsPayloadFromDraft(draft) {
  const enabledSources = [];
  if (draft.gmailEnabled) {
    enabledSources.push("gmail");
  }
  if (draft.calendarEnabled) {
    enabledSources.push("google-calendar");
  }
  if (draft.slackEnabled) {
    enabledSources.push("slack");
  }
  return {
    enabledSources,
    gmailLookbackDays: Number(draft.gmailLookbackDays || 14),
    calendarDaysBack: Number(draft.calendarDaysBack || 7),
    calendarDaysAhead: Number(draft.calendarDaysAhead || 90),
    highPriorityCalendarIds: plannerSettingsListValues(draft.highPriorityCalendarIds),
    mediumPriorityCalendarIds: plannerSettingsListValues(draft.mediumPriorityCalendarIds),
    highPriorityContacts: plannerSettingsListValues(draft.highPriorityContacts),
    conflictResolutionPolicy: draft.conflictResolutionPolicy || "suggest",
    assessmentFallbackMode: draft.assessmentFallbackMode || "disabled",
    retrievalBackend: draft.retrievalBackend || "local"
  };
}

function savePlannerSettingsFromDraft(draft) {
  const state = shellState.settings.planner || (shellState.settings.planner = { settings: null, statuses: [], retrievalStatus: null, statusMessage: "", statusKind: "", reindexing: false });
  const previousBackend = state.settings && state.settings.retrievalBackend ? state.settings.retrievalBackend : "local";
  state.statusMessage = "Saving Planner settings...";
  state.statusKind = "info";
  renderSettingsDetail();
  shellRequest("/planner/settings", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(plannerSettingsPayloadFromDraft(draft || {}))
  }).then(async function(settings) {
    state.settings = settings;
    state.statusMessage = "";
    state.statusKind = "";
    shellState.settings.draft = plannerSettingsFormValues(settings);
    shellState.settings.savedSnapshot = stableSettingsSnapshot(shellState.settings.draft);
    shellState.settings.lastSavedAt = settings.updatedAt || new Date().toISOString();
    state.retrievalStatus = await shellRequest("/planner/retrieval/status").catch(function() {
      return state.retrievalStatus;
    });
    const backendChanged = previousBackend !== (settings.retrievalBackend || "local");
    const esEnabled = settings.retrievalBackend === "elasticsearch" || settings.retrievalBackend === "hybrid";
    if (backendChanged && esEnabled) {
      await plannerSettingsStartRetrievalAndIndex(state, settings.retrievalBackend);
    } else if (backendChanged) {
      state.statusMessage = "Planner retrieval switched to local search.";
      state.statusKind = "info";
    }
    renderSettingsDetail();
  }).catch(function(error) {
    state.statusMessage = error.message || "Unable to save planner settings.";
    state.statusKind = "error";
    renderSettingsDetail();
  });
}

async function reindexPlannerFromSettings() {
  const state = shellState.settings.planner || (shellState.settings.planner = { settings: null, statuses: [], retrievalStatus: null, statusMessage: "", statusKind: "", reindexing: false });
  state.reindexing = true;
  state.statusMessage = "Refreshing Planner sources and rebuilding search indexes...";
  state.statusKind = "info";
  renderSettingsDetail();
  try {
    await shellRequest("/planner/refresh", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ force: true })
    });
    state.statusMessage = "Planner refresh queued. Search indexes will update as source refreshes finish.";
    state.statusKind = "info";
    state.retrievalStatus = await shellRequest("/planner/retrieval/status").catch(function() {
      return state.retrievalStatus;
    });
    state.statuses = await shellRequest("/planner/sources/status").catch(function() {
      return state.statuses || [];
    });
  } catch (error) {
    state.statusMessage = error.message || "Unable to refresh Planner sources.";
    state.statusKind = "error";
  } finally {
    state.reindexing = false;
    renderSettingsDetail();
  }
}

async function plannerSettingsStartRetrievalAndIndex(state, backend) {
  state.reindexing = true;
  state.statusMessage = plannerSettingsRetrievalLabel(backend) + " enabled. Checking Elasticsearch service...";
  state.statusKind = "info";
  renderSettingsDetail();
  try {
    let status = await shellRequest("/planner/retrieval/status");
    if (status && status.elasticsearch && status.elasticsearch.enabled && status.elasticsearch.state !== "running") {
      if (status.elasticsearch.startCommandConfigured) {
        state.statusMessage = "Starting Elasticsearch from the configured CLI action...";
        renderSettingsDetail();
        status = await shellRequest("/planner/retrieval/start", { method: "POST" });
      } else {
        state.statusMessage = "Elasticsearch is selected, but no ES start CLI action is configured. Start ES manually or configure AGENT_HARNESS_ELASTICSEARCH_START_COMMAND.";
        state.statusKind = "error";
        state.retrievalStatus = status;
        state.reindexing = false;
        return;
      }
    }
    state.retrievalStatus = status;
    state.statusMessage = "Queuing Planner refresh so Elasticsearch indexes can update...";
    renderSettingsDetail();
    await shellRequest("/planner/refresh", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ force: true })
    });
    state.retrievalStatus = await shellRequest("/planner/retrieval/status").catch(function() {
      return state.retrievalStatus;
    });
    state.statuses = await shellRequest("/planner/sources/status").catch(function() {
      return state.statuses || [];
    });
    state.statusMessage = plannerSettingsRetrievalLabel(backend) + " enabled. Planner refresh queued; ES indexes will update as sources finish.";
    state.statusKind = "info";
  } catch (error) {
    state.statusMessage = error.message || "Unable to start Elasticsearch or queue indexing.";
    state.statusKind = "error";
  } finally {
    state.reindexing = false;
  }
}

function plannerSettingsListText(values) {
  return Array.isArray(values) ? values.join("\\n") : "";
}

function plannerSettingsListValues(value) {
  return String(value || "").split(/[\\n,]/).map(function(item) {
    return item.trim();
  }).filter(Boolean);
}

function plannerSettingsSourceLabel(source) {
  return source === "google-calendar" ? "Google Calendar" : source === "gmail" ? "Gmail" : source === "slack" ? "Slack" : source || "Planner";
}

function plannerSettingsRetrievalLabel(value) {
  if (value === "elasticsearch") {
    return "Elasticsearch";
  }
  if (value === "hybrid") {
    return "Hybrid ES + local";
  }
  return "Local hybrid search";
}

function settingsValuesForCard(cardId) {
  const values = {};
  (settingsFieldCatalog()[cardId] || []).forEach(function(field) {
    if (field.type === "group") {
      field.fields.forEach(function(item) {
        values[item.name] = item.defaultValue;
      });
      return;
    }
    values[field.name] = field.defaultValue;
  });
  const saved = Object.assign({}, shellState.settings.preferences[cardId] || {});
  if (cardId === "qa") {
    qaStructuredRuleFields().forEach(function(name) {
      if (saved[name] !== undefined && !String(saved[name] || "").trim()) {
        delete saved[name];
      }
    });
  }
  if (cardId === "memory") {
    memoryStructuredRuleFields().forEach(function(name) {
      if (saved[name] !== undefined && !String(saved[name] || "").trim()) {
        delete saved[name];
      }
    });
  }
  if (cardId === "planner") {
    const loaded = shellState.settings.planner && shellState.settings.planner.settings;
    if (loaded) {
      return plannerSettingsFormValues(loaded);
    }
  }
  return Object.assign(values, saved);
}

function updateSettingsDraftFromForm() {
  const form = document.querySelector(".settings-detail-form");
  if (!form || !shellState.settings.activeCardId) {
    return;
  }
  form.querySelectorAll("[data-connector-scope-field]").forEach(function(input) {
    const fieldName = input.dataset.connectorScopeField || "";
    if (!fieldName) {
      return;
    }
    const hidden = form.querySelector("input[type='hidden'][name='" + cssEscapeAttr(fieldName) + "']");
    if (hidden) {
      hidden.value = Array.from(form.querySelectorAll("[data-connector-scope-field='" + cssEscapeAttr(fieldName) + "']")).filter(function(item) {
        return item.checked;
      }).map(function(item) {
        return item.value;
      }).join(" ");
    }
  });
  const draft = {};
  const fields = settingsFieldCatalog()[shellState.settings.activeCardId] || [];
  fields.flatMap(function(field) {
    return field.type === "group" ? field.fields : [field];
  }).forEach(function(field) {
    const input = form.elements[field.name];
    if (!input) {
      return;
    }
    if (field.type === "checkbox") {
      draft[field.name] = Boolean(input.checked);
    } else if (field.type === "number") {
      draft[field.name] = Number(input.value);
    } else {
      draft[field.name] = input.value;
    }
  });
  Array.from(form.elements).forEach(function(input) {
    if (!input || !input.name || draft[input.name] !== undefined || input.type === "button" || input.type === "submit") {
      return;
    }
    if (input.type === "checkbox") {
      draft[input.name] = Boolean(input.checked);
    } else if (input.type === "number") {
      draft[input.name] = Number(input.value);
    } else {
      draft[input.name] = input.value;
    }
  });
  shellState.settings.draft = shellState.settings.activeCardId === "connectors"
    ? Object.assign({}, shellState.settings.draft || {}, draft)
    : draft;
  renderSettingsSaveState();
}

function syncConnectorScopeHierarchy(checklist) {
  if (!checklist) {
    return;
  }
  const inputs = Array.from(checklist.querySelectorAll("[data-connector-scope-field]"));
  const firstInput = inputs[0];
  const fieldName = firstInput && firstInput.dataset ? firstInput.dataset.connectorScopeField || "" : "";
  const connectorId = fieldName.replace(/Scopes$/, "");
  const fullScope = typeof workflowFullAccessScopeForConnector === "function" ? workflowFullAccessScopeForConnector(connectorId) : "";
  const fullInput = fullScope ? inputs.find(function(input) { return input.value === fullScope; }) : null;
  const fullSelected = !!(fullInput && fullInput.checked);
  const readWriteInput = connectorId === "gmail" ? inputs.find(function(input) { return input.value === workflowGmailReadWriteScope(); }) : null;
  const readWriteCoveredScopes = connectorId === "gmail" ? workflowGmailReadWriteCoveredScopes() : [];
  const readWriteSelected = !fullSelected && !!(readWriteInput && readWriteInput.checked);
  inputs.forEach(function(input) {
    if (input === fullInput || input === readWriteInput) {
      input.disabled = false;
      return;
    }
    if (fullSelected) {
      input.checked = true;
      input.disabled = true;
      return;
    }
    if (readWriteSelected && readWriteCoveredScopes.indexOf(input.value) >= 0) {
      input.checked = true;
      input.disabled = true;
      return;
    }
    input.disabled = false;
  });
  updateChecklistSummary(checklist);
}

function renderSettingsSaveState() {
  if (shellState.settings.activeCardId === "workflows" && shellState.settings.workflowBuilder.testResult && !shellState.settings.workflowBuilder.testRunning) {
    shellState.settings.workflowBuilder.testResultStale = true;
  }
  const dirty = settingsDraftIsDirty();
  const button = document.querySelector("[data-settings-save]");
  if (button) {
    if (shellState.settings.activeCardId === "workflows") {
      button.disabled = shellState.settings.workflowBuilder.saveState === "saving";
      return;
    }
    button.disabled = !dirty;
  }
  document.querySelectorAll("[data-connectors-save]").forEach(function(connectorButton) {
    connectorButton.disabled = !dirty;
  });
  document.querySelectorAll(".connector-save-hint").forEach(function(hint) {
    hint.hidden = dirty;
  });
}

function saveSettingsDetail() {
  if (shellState.settings.activeCardId === "workflows") {
    syncWorkflowBuilderDraftFromDom();
    shellState.settings.workflowBuilder.saveState = "saving";
    renderWorkflowScreen();
    renderSettingsSaveState();
    void saveWorkflowLibraryDraftConfirmed("Workflow saved").catch(function() {});
    return;
  }
  updateSettingsDraftFromForm();
  const cardId = shellState.settings.activeCardId;
  if (!cardId || !shellState.settings.draft) {
    return;
  }
  if (cardId === "qa") {
    const qaErrors = validateQaSettingsDraft(shellState.settings.draft);
    showQaSettingsValidation(qaErrors);
    if (qaErrors.length > 0) {
      return;
    }
  }
  if (cardId === "memory") {
    const memoryErrors = validateMemorySettingsDraft(shellState.settings.draft);
    showMemorySettingsValidation(memoryErrors);
    if (memoryErrors.length > 0) {
      return;
    }
  }
  if (cardId === "planner") {
    savePlannerSettingsFromDraft(shellState.settings.draft);
    return;
  }
  shellState.settings.preferences[cardId] = Object.assign({}, shellState.settings.draft);
  localStorage.setItem("agentHarnessSettingsPreferences", JSON.stringify(shellState.settings.preferences));
  applySavedSettings(cardId, shellState.settings.draft);
  shellState.settings.savedSnapshot = stableSettingsSnapshot(shellState.settings.draft);
  shellState.settings.lastSavedAt = new Date().toISOString();
  renderSettingsDetail();
}

function applySavedSettings(cardId, values) {
  if (cardId === "projects") {
    setActiveProject(values.defaultProjectPath || ".", values.defaultProjectName || projectNameFromPath(values.defaultProjectPath || "."));
    renderSessionList();
  }
  if (cardId === "dashboard" && Number.isFinite(Number(values.artifactPanelWidth))) {
    shellState.artifactPanel.width = Math.max(300, Math.min(900, Number(values.artifactPanelWidth)));
    localStorage.setItem("agentHarnessArtifactPanelWidth", String(shellState.artifactPanel.width));
    applyPanelState();
  }
}

function settingsDraftIsDirty() {
  return stableSettingsSnapshot(shellState.settings.draft || {}) !== shellState.settings.savedSnapshot;
}

function stableSettingsSnapshot(value) {
  return JSON.stringify(stableSettingsNormalizedValue(value));
}

function stableSettingsNormalizedValue(value) {
  if (Array.isArray(value)) {
    return value.map(stableSettingsNormalizedValue);
  }
  if (!value || typeof value !== "object") {
    return value;
  }
  const normalized = {};
  Object.keys(value || {}).sort().forEach(function(key) {
    const child = stableSettingsNormalizedValue(value[key]);
    if ((key === "runtime" || key === "runHistory" || key === "lastRunAt" || key === "nextRunAt" || key === "updatedAt") && (child === "" || child || Array.isArray(child))) {
      return;
    }
    if (key === "assistantMessages") {
      return;
    }
    if ((key === "copilotPrompt" || key === "workflowModel" || key === "model" || key === "promptProfile" || key === "approvalPolicyClass") && child === "") {
      return;
    }
    if ((key === "workflowProvider" || key === "provider") && child === "codex") {
      return;
    }
    if (key === "outputFormatter" && child === "Structured JSON") {
      return;
    }
    if (key === "memory" && (child === "None" || child === "")) {
      return;
    }
    if (key === "config" && child && typeof child === "object" && !Array.isArray(child)) {
      const config = stableWorkflowNodeConfigSnapshot(child);
      if (Object.keys(config).length) {
        normalized[key] = config;
      }
      return;
    }
    normalized[key] = child;
  });
  return normalized;
}

function stableWorkflowNodeConfigSnapshot(config) {
  const defaults = {
    projectNamePath: "projectName",
    projectPathPath: "projectPath",
    requestPath: "request",
    workflowTemplatePath: "workflowTemplateId",
    projectName: "",
    projectPath: "",
    request: "",
    workflowTemplate: "",
    titlePath: "",
    messagePath: "",
    title: "Workflow notification",
    message: "",
    severity: "auto",
    trustedRepoWriteAccess: "",
    customFields: "",
    projectNameFields: "Project, Project Name",
    daysOfWeek: "1,2,3,4,5,6,0",
    maxAutoApplyFiles: 5,
    maxAutoApplyBytes: 50000,
    requestExternalWrite: false,
    autoApplyRepoWrite: false
  };
  const normalized = {};
  Object.keys(config || {}).sort().forEach(function(key) {
    const value = config[key];
    const defaultValue = defaults[key];
    if (key === "agentRole" && String(value || "") === "workflow-agent") {
      return;
    }
    if (key === "accountId" && String(value || "") === "") {
      return;
    }
    if (key === "gmailFormat" && String(value || "") === "full") {
      return;
    }
    if (key === "labelIds" && stableStringList(value).join(",") === "INBOX") {
      return;
    }
    if (key === "maxResults" && String(value) === "10") {
      return;
    }
    if (key === "namespace" && String(value || "") === "email-intake") {
      return;
    }
    if (key === "scopes" && stableStringList(value).join(",") === "https://www.googleapis.com/auth/gmail.readonly") {
      return;
    }
    if (key === "outputJsonSample" && stableWorkflowOutputJsonSampleIsDefault(value)) {
      return;
    }
    if (key === "daysOfWeek") {
      const values = Array.isArray(value) ? value.map(String) : String(value || "").split(/[,\\s]+/).filter(Boolean);
      if (values.length === 0 || values.slice().sort().join(",") === ["0", "1", "2", "3", "4", "5", "6"].join(",")) {
        return;
      }
    }
    if (key === "projectNamePath" && ["projectName", "previous.projectName", "fields.projectName", "previous.fields.projectName"].indexOf(String(value)) >= 0) {
      return;
    }
    if (key === "projectPathPath" && ["projectPath", "previous.projectPath"].indexOf(String(value)) >= 0) {
      return;
    }
    if (key === "requestPath" && ["request", "bodyText", "previous.request", "previous.bodyText", "fields.request", "previous.fields.request"].indexOf(String(value)) >= 0) {
      return;
    }
    if (key === "subjectPath" && ["subject", "previous.subject", "headers.subject", "previous.headers.subject"].indexOf(String(value)) >= 0) {
      return;
    }
    if (key === "bodyTextPath" && ["bodyText", "request", "message", "previous.bodyText", "previous.request", "previous.message", "previous.output"].indexOf(String(value)) >= 0) {
      return;
    }
    if (key === "bodyHtmlPath" && ["bodyHtml", "previous.bodyHtml"].indexOf(String(value)) >= 0) {
      return;
    }
    if (key === "workflowTemplatePath" && ["workflowTemplateId", "previous.workflowTemplateId", "fields.workflowTemplateId", "previous.fields.workflowTemplateId"].indexOf(String(value)) >= 0) {
      return;
    }
    if (key === "messagePath" && ["previous.request", "previous.message", "previous.projectPath", "previous.runId", "previous.output", "previous.bodyText"].indexOf(String(value)) >= 0) {
      return;
    }
    if (defaultValue !== undefined && String(value) === String(defaultValue)) {
      return;
    }
    normalized[key] = value;
  });
  return normalized;
}

function stableStringList(value) {
  if (Array.isArray(value)) {
    return value.map(String).filter(Boolean);
  }
  return String(value || "").split(/[,\\s]+/).map(function(item) {
    return item.trim();
  }).filter(Boolean);
}

function stableWorkflowOutputJsonSampleIsDefault(value) {
  const parsed = stableParseJsonObject(value);
  if (!parsed) {
    return false;
  }
  const keys = Object.keys(parsed).sort();
  const parserDefaultKeys = ["bodyText", "fields", "projectName", "subject"];
  const coordinatorDefaultKeys = ["projectName", "projectPath", "request", "workflowTemplateId"];
  if (
    keys.join(",") === parserDefaultKeys.join(",") &&
    parsed.projectName === "Matched project name" &&
    parsed.subject === "Email subject" &&
    parsed.bodyText === "Full plain text email body" &&
    parsed.fields &&
    typeof parsed.fields === "object" &&
    !Array.isArray(parsed.fields)
  ) {
    return true;
  }
  return keys.join(",") === coordinatorDefaultKeys.join(",");
}

function stableParseJsonObject(value) {
  try {
    const parsed = typeof value === "string" ? JSON.parse(value) : value;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch (_error) {
    return null;
  }
}

function loadStoredSettingsPreferences() {
  try {
    const parsed = JSON.parse(localStorage.getItem("agentHarnessSettingsPreferences") || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}
`;
