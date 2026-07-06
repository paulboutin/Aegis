export const SHELL_AUTOMATIONS_SETTINGS_JS = `
async function initializeAutomationsSettings(force) {
  const state = automationsSettingsState();
  if (!force && Array.isArray(state.records)) {
    renderAutomationsSurface();
    return;
  }
  state.statusMessage = "Loading automations...";
  renderAutomationsSurface();
  try {
    state.records = await shellRequest("/automations");
    await loadSecretsCatalog();
    await refreshAutomationDetails(state.records);
    state.statusMessage = "";
  } catch (error) {
    state.records = state.records || [];
    state.statusMessage = error.message || "Unable to load automations.";
  }
  renderAutomationsSurface();
}

async function refreshAutomationDetails(records) {
  const state = automationsSettingsState();
  const details = {};
  await Promise.all((records || []).map(async function(record) {
    try {
      details[record.id] = await shellRequest("/automations/" + encodeURIComponent(record.id));
    } catch (error) {
      details[record.id] = state.detailsById ? state.detailsById[record.id] : undefined;
    }
  }));
  state.detailsById = details;
}

function automationsSettingsState() {
  if (!shellState.settings.automations) {
    shellState.settings.automations = {};
  }
  const state = shellState.settings.automations;
  if (!Array.isArray(state.records) && state.records !== null) state.records = null;
  state.detailsById = state.detailsById || {};
  state.previewsById = state.previewsById || {};
  state.selectedAutomationId = state.selectedAutomationId || "";
  state.selectedTemplateId = state.selectedTemplateId || "daily-git-standup";
  state.statusFilter = state.statusFilter || "all";
  state.templateCategory = state.templateCategory || "status";
  state.customEditorOpen = Boolean(state.customEditorOpen);
  state.statusMessage = state.statusMessage || "";
  return state;
}

function openAutomationsScreen(options) {
  shellState.settings.activeCardId = "automations";
  if (!shellState.settings.draft) {
    shellState.settings.draft = settingsValuesForCard("automations");
    shellState.settings.savedSnapshot = stableSettingsSnapshot(shellState.settings.draft);
    shellState.settings.lastSavedAt = "";
  }
  if (shellState.view !== "automations" && (!options || options.preserveView !== true)) {
    switchShellView("automations", { persist: false });
    return;
  }
  renderAutomationsScreen();
  void initializeAutomationsSettings();
}

function renderAutomationsSurface() {
  if (shellState.view === "automations") {
    renderAutomationsScreen();
    return;
  }
  renderSettingsDetail();
}

function renderAutomationsScreen() {
  const root = document.getElementById("automation-screen");
  if (!root) {
    return;
  }
  shellState.settings.activeCardId = "automations";
  const draft = shellState.settings.draft || settingsValuesForCard("automations");
  root.innerHTML = "<section class='settings-detail-panel automations-screen-panel'>" +
    "<header class='settings-detail-head'>" +
      "<div class='settings-detail-title'><p>Operations</p><h3>Automations</h3><span>Template-based recurring work, active schedules, and run history.</span></div>" +
    "</header>" +
    automationsSettingsHtml(draft) +
  "</section>";
}

function automationsSettingsHtml(values) {
  const state = automationsSettingsState();
  const records = Array.isArray(state.records) ? state.records : [];
  const visible = filteredAutomationRecords(records, state);
  const selected = automationById(records, state.selectedAutomationId);
  return "<form class='settings-detail-form automations-settings-form'>" +
    automationInventoryHtml(records, visible, state) +
    automationTemplateLauncherHtml(state) +
    automationEditorHtml(selected, state) +
  "</form>";
}

function automationTemplateLauncherHtml(state) {
  const groups = automationTemplateGroups();
  const active = state.templateCategory || groups[0].id;
  const group = groups.find(function(item) { return item.id === active; }) || groups[0];
  const selected = automationTemplateById(state.selectedTemplateId) || group.templates[0] || groups[0].templates[0];
  return "<section class='automation-template-gallery'>" +
    "<header><div><h4>Start from template</h4><p>Choose a template, adjust the request, and schedule it for the current project.</p></div>" +
      "<button class='settings-secondary-button' type='button' data-automation-custom-template><i class='fa-solid fa-plus' aria-hidden='true'></i> New template</button></header>" +
    "<div class='automation-template-tabs'>" + groups.map(function(item) {
      return "<button class='quiet-button" + (item.id === group.id ? " primary" : "") + "' type='button' data-automation-template-category='" + escapeAttr(item.id) + "'>" + escapeHtml(item.label) + "</button>";
    }).join("") + "</div>" +
    "<div class='automation-launcher-grid'>" +
      "<div class='automation-template-grid'>" + group.templates.map(function(template) { return automationTemplateCardHtml(template, selected); }).join("") + "</div>" +
      automationTemplateScheduleHtml(selected) +
    "</div>" +
  "</section>";
}

function automationTemplateCardHtml(template, selected) {
  const isSelected = selected && selected.id === template.id;
  return "<button class='automation-template-card" + (isSelected ? " selected" : "") + "' type='button' data-automation-template-id='" + escapeAttr(template.id) + "'>" +
    "<span class='automation-template-icon'><i class='" + escapeAttr(template.icon) + "' aria-hidden='true'></i></span>" +
    "<b>" + escapeHtml(template.title) + "</b>" +
    "<small>" + escapeHtml(template.request) + "</small>" +
  "</button>";
}

function automationTemplateScheduleHtml(template) {
  const schedule = template.triggerType === "schedule" ? automationScheduleValueFromMinutes(template.everyMinutes) : "manual";
  return "<div class='automation-template-schedule-panel'>" +
    "<input type='hidden' data-template-selected-id value='" + escapeAttr(template.id) + "'>" +
    "<header><span class='automation-template-icon'><i class='" + escapeAttr(template.icon) + "' aria-hidden='true'></i></span><div><h4>" + escapeHtml(template.title) + "</h4><p>" + escapeHtml(template.description || template.request) + "</p></div></header>" +
    "<div class='automation-schedule-grid'>" +
      automationFieldHtml("Project", "<input data-template-project value='" + escapeAttr(shellState.activeProjectPath || ".") + "' placeholder='/path/to/project'>") +
      automationFieldHtml("Schedule", "<select data-template-schedule>" + automationOptionsHtml([["manual", "Manual"], ["hourly", "Hourly"], ["daily", "Daily"], ["weekdays", "Weekdays"], ["weekly", "Weekly"]], schedule) + "</select>") +
      automationFieldHtml("Time", "<input data-template-time type='time' value='09:30'>") +
      automationFieldHtml("Provider", "<select data-template-provider required>" + automationOptionsHtml(automationProviderOptions(), template.provider || "codex") + "</select>") +
      automationFieldHtml("Model", "<input data-template-model required value='" + escapeAttr(template.model || automationDefaultModel(template.provider || "codex")) + "' placeholder='required model' list='automation-template-model-options'>") +
      "<datalist id='automation-template-model-options'>" + automationModelOptionTags(template.model) + "</datalist>" +
      automationFieldHtml("Request", "<textarea data-template-request rows='7'>" + escapeHtml(template.request) + "</textarea>", "wide") +
    "</div>" +
    "<div class='automation-editor-actions'><button class='settings-save-button' type='button' data-automation-create-from-template><i class='fa-solid fa-play' aria-hidden='true'></i> Create active automation</button></div>" +
  "</div>";
}

function automationEditorHtml(record, state) {
  const isEditing = !!record;
  if (!isEditing && !state.customEditorOpen) {
    return "";
  }
  const trigger = record && record.trigger ? record.trigger : { type: "manual", config: {} };
  const config = trigger.config || {};
  const verifierCommand = Array.isArray(record && record.verifierCommand) ? record.verifierCommand.join(" ") : "node -e process.exit(0)";
  const worker = record && record.worker ? record.worker : {};
  return "<section class='automation-editor-panel'>" +
    "<header><div><h4>" + escapeHtml(isEditing ? "Edit active automation" : "Create automation template") + "</h4><p>" + escapeHtml(isEditing ? "Update the saved trigger, request, and run defaults." : "Define a custom automation request when the starter templates do not fit.") + "</p></div>" +
      "<button class='settings-secondary-button' type='button' data-automation-new><i class='fa-solid fa-xmark' aria-hidden='true'></i> Close</button>" +
    "</header>" +
    "<div class='automation-editor-grid'>" +
      "<input type='hidden' data-automation-id value='" + escapeAttr(record ? record.id || "" : "") + "'>" +
      automationFieldHtml("Name", "<input data-automation-name value='" + escapeAttr(record ? record.name || "" : "") + "' placeholder='Daily standup summary'>") +
      automationFieldHtml("Status", "<select data-automation-status>" + automationOptionsHtml([["disabled", "Disabled"], ["enabled", "Enabled"], ["paused", "Paused"]], record ? record.status : "disabled") + "</select>") +
      automationFieldHtml("Trigger", "<select data-automation-trigger-type>" + automationOptionsHtml([["manual", "Manual"], ["schedule", "Schedule"], ["webhook", "Webhook"], ["file-watch", "File watch"]], trigger.type || "manual") + "</select>") +
      automationFieldHtml("Every minutes", "<input data-automation-every-minutes type='number' min='1' value='" + escapeAttr(String(config.everyMinutes || intervalMsToMinutes(config.intervalMs) || "")) + "' placeholder='1440'>") +
      automationFieldHtml("Next run", "<input data-automation-next-run-at value='" + escapeAttr(config.nextRunAt || "") + "' placeholder='2026-05-13T09:00:00.000Z'>") +
      automationFieldHtml("Webhook path", "<input data-automation-webhook-path value='" + escapeAttr(config.path || "") + "' placeholder='daily-standup'>") +
      automationFieldHtml("Webhook secret", automationWebhookSecretFieldHtml(config.secretId || "")) +
      automationFieldHtml("File path", "<input data-automation-file-path value='" + escapeAttr(config.path || "") + "' placeholder='/path/to/watch'>") +
      automationFieldHtml("File pattern", "<input data-automation-file-pattern value='" + escapeAttr(config.pattern || "") + "' placeholder='*.md'>") +
      automationFieldHtml("Workflow template", "<input data-automation-workflow-template value='" + escapeAttr(record ? record.workflowTemplateId || "provider-smoke" : "provider-smoke") + "'>") +
      automationFieldHtml("Repository path", "<input data-automation-repo-path value='" + escapeAttr(record ? record.repoPath || shellState.activeProjectPath || "." : shellState.activeProjectPath || ".") + "'>") +
      automationFieldHtml("Worker provider", "<select data-automation-worker-provider required>" + automationOptionsHtml(automationProviderOptions(), worker.provider || "codex") + "</select>") +
      automationFieldHtml("Worker model", "<input data-automation-worker-model required value='" + escapeAttr(worker.model || automationDefaultModel(worker.provider || "codex")) + "' placeholder='required model' list='automation-editor-model-options'>") +
      "<datalist id='automation-editor-model-options'>" + automationModelOptionTags(worker.model) + "</datalist>" +
      automationFieldHtml("Approval policy", "<select data-automation-approval-policy>" + automationOptionsHtml(policyClassOptions().map(function(item) { return [item, item]; }), record ? record.approvalPolicyClass || "read-only" : "read-only") + "</select>") +
      automationFieldHtml("Verifier command", "<input data-automation-verifier-command value='" + escapeAttr(verifierCommand) + "'>") +
      automationFieldHtml("Description", "<textarea data-automation-description rows='3' placeholder='What this automation is for.'>" + escapeHtml(record ? record.description || "" : "") + "</textarea>", "wide") +
      automationFieldHtml("Request", "<textarea data-automation-request rows='5' placeholder='Ask the coordinator what to do when this runs.'>" + escapeHtml(record ? record.request || "" : "") + "</textarea>", "wide") +
      "<label class='automation-check-row'><span><b>External write</b><small>Mark if this automation may write to external systems.</small></span><input data-automation-external-write type='checkbox'" + (record && record.requestExternalWrite ? " checked" : "") + "></label>" +
    "</div>" +
    "<div class='automation-editor-actions'>" +
      "<button class='settings-save-button' type='button' data-automation-save><i class='fa-solid fa-floppy-disk' aria-hidden='true'></i> " + escapeHtml(isEditing ? "Update automation" : "Save custom automation") + "</button>" +
      (isEditing ? "<button class='settings-secondary-button' type='button' data-automation-preview='" + escapeAttr(record.id || "") + "'><i class='fa-solid fa-eye' aria-hidden='true'></i> Preview</button>" : "") +
    "</div>" +
  "</section>";
}

function automationInventoryHtml(records, visible, state) {
  return "<section class='automation-inventory-panel active-automation-panel'>" +
    "<header><div><h4>Active automations</h4><p>Monitor schedules, recent runs, skipped triggers, and failures for saved automations.</p></div>" +
      "<div class='automation-inventory-actions'>" + automationFilterBarHtml(records, state) + "<button class='settings-secondary-button' type='button' data-automation-refresh><i class='fa-solid fa-rotate' aria-hidden='true'></i> Refresh</button></div></header>" +
    (state.statusMessage ? "<div class='automation-status-message'>" + escapeHtml(state.statusMessage) + "</div>" : "") +
    (visible.length
      ? "<div class='automation-record-list'>" + visible.map(function(record) { return automationRecordCardHtml(record, state); }).join("") + "</div>"
      : "<div class='automation-empty'><i class='fa-solid fa-clock-rotate-left' aria-hidden='true'></i><h4>No active automations</h4><p>Create one from a template below.</p></div>") +
  "</section>";
}

function automationRecordCardHtml(record, state) {
  const details = state.detailsById && state.detailsById[record.id] ? state.detailsById[record.id] : null;
  const preview = state.previewsById && state.previewsById[record.id] ? state.previewsById[record.id] : null;
  const triggerLabel = automationTriggerLabel(record.trigger);
  const canTrigger = record.status === "enabled" && record.trigger && record.trigger.type === "manual";
  const runs = details && Array.isArray(details.runs) ? details.runs : [];
  const events = details && Array.isArray(details.events) ? details.events : [];
  const lastRun = runs[0];
  const lastEvent = events.length ? events[events.length - 1] : null;
  const failures = events.filter(automationEventLooksLikeFailure);
  return "<article class='automation-record-card " + escapeAttr(record.status || "") + "'>" +
    "<div class='automation-record-main'>" +
      "<span class='automation-record-icon'><i class='" + escapeAttr(automationTriggerIcon(record.trigger && record.trigger.type)) + "' aria-hidden='true'></i></span>" +
      "<div><b>" + escapeHtml(record.name || "Automation") + "</b>" +
        "<small>" + escapeHtml([record.status || "", triggerLabel, record.worker && record.worker.model ? record.worker.model : record.worker && record.worker.provider ? record.worker.provider : "default model"].filter(Boolean).join(" · ")) + "</small>" +
        "<p>" + escapeHtml(record.description || record.request || "Saved automation.") + "</p>" +
      "</div>" +
    "</div>" +
    "<div class='automation-record-meta'>" +
      "<span>" + escapeHtml(compactPathLabel(record.repoPath || ".")) + "</span>" +
      "<span>" + escapeHtml(lastRun ? "Last run " + compactDateTime(lastRun.createdAt) : "No runs yet") + "</span>" +
      "<span class='" + escapeAttr(failures.length ? "danger" : "ready") + "'>" + escapeHtml(failures.length ? String(failures.length) + " issue" + (failures.length === 1 ? "" : "s") : "No failures") + "</span>" +
      "<span>" + escapeHtml(lastEvent ? "Last event: " + lastEvent.type : "No events") + "</span>" +
    "</div>" +
    (preview ? automationPreviewHtml(preview) : "") +
    "<div class='automation-record-actions'>" +
      "<button class='quiet-button' type='button' data-automation-edit='" + escapeAttr(record.id || "") + "'>Edit</button>" +
      "<button class='quiet-button' type='button' data-automation-preview='" + escapeAttr(record.id || "") + "'>Preview</button>" +
      "<button class='quiet-button' type='button' data-automation-status-action='" + escapeAttr(record.status === "enabled" ? "pause" : "enable") + "' data-automation-id='" + escapeAttr(record.id || "") + "'>" + escapeHtml(record.status === "enabled" ? "Pause" : "Enable") + "</button>" +
      (record.status !== "disabled" ? "<button class='quiet-button' type='button' data-automation-status-action='disable' data-automation-id='" + escapeAttr(record.id || "") + "'>Disable</button>" : "") +
      "<button class='quiet-button primary' type='button' data-automation-trigger='" + escapeAttr(record.id || "") + "'" + (canTrigger ? "" : " disabled") + ">Run now</button>" +
      "<button class='quiet-button danger' type='button' data-automation-delete='" + escapeAttr(record.id || "") + "'>Delete</button>" +
    "</div>" +
  "</article>";
}

function automationPreviewHtml(preview) {
  const warnings = (preview.statusWarnings || []).concat(preview.policyWarnings || []);
  return "<div class='automation-preview-panel'>" +
    "<b>Preview</b>" +
    "<p>" + escapeHtml([preview.wouldCreate.workflowTemplateId, compactPathLabel(preview.wouldCreate.repoPath)].filter(Boolean).join(" · ")) + "</p>" +
    "<small>" + escapeHtml("Run history: " + String(preview.runHistoryCount || 0)) + "</small>" +
    (warnings.length ? "<ul>" + warnings.map(function(warning) { return "<li>" + escapeHtml(warning) + "</li>"; }).join("") + "</ul>" : "") +
  "</div>";
}

function automationFilterBarHtml(records, state) {
  return "<div class='automation-filter-bar'>" +
    "<select data-automation-status-filter aria-label='Filter automations by status'>" + automationOptionsHtml([["all", "All statuses"], ["enabled", "Enabled"], ["disabled", "Disabled"], ["paused", "Paused"]], state.statusFilter || "all") + "</select>" +
    "<span class='notification-summary-pill ready'><b>" + escapeHtml(String(records.filter(function(record) { return record.status === "enabled"; }).length)) + "</b>Enabled</span>" +
    "<span class='notification-summary-pill'><b>" + escapeHtml(String(records.length)) + "</b>Total</span>" +
  "</div>";
}

function automationFieldHtml(label, controlHtml, className) {
  return "<label class='automation-field " + escapeAttr(className || "") + "'><span>" + escapeHtml(label) + "</span>" + controlHtml + "</label>";
}

function automationWebhookSecretFieldHtml(selected) {
  const records = typeof secretCatalogRecords === "function" ? secretCatalogRecords("webhook-secret") : [];
  const options = typeof secretSelectOptionsHtml === "function"
    ? secretSelectOptionsHtml("webhook-secret", selected, "No shared secret")
    : "<option value=''>" + escapeHtml("No shared secret") + "</option>";
  const helper = records.length
    ? "Choose a saved webhook secret, or "
    : "No webhook secrets saved yet. ";
  const link = typeof secretSettingsNewButtonHtml === "function"
    ? secretSettingsNewButtonHtml("webhook-secret", "generic", "automations", "save a new secret", {
        context: "Automation webhook"
      })
    : "";
  return "<select data-automation-webhook-secret>" + options + "</select><small class='settings-secret-helper'>" + escapeHtml(helper) + link + "</small>";
}

async function saveAutomationFromSettings() {
  const form = document.querySelector(".automations-settings-form");
  if (!form) return;
  const name = automationElementValue(form, "[data-automation-name]").trim();
  const request = automationElementValue(form, "[data-automation-request]").trim();
  if (!name || !request) {
    automationsSettingsState().statusMessage = "Automation name and request are required.";
    renderAutomationsSurface();
    return;
  }
  const id = automationElementValue(form, "[data-automation-id]").trim();
  const trigger = automationTriggerFromForm(form);
  const workerProvider = automationElementValue(form, "[data-automation-worker-provider]");
  const workerModel = automationElementValue(form, "[data-automation-worker-model]").trim();
  if (!workerProvider || !workerModel) {
    automationsSettingsState().statusMessage = "Automation provider and model are required.";
    renderAutomationsSurface();
    return;
  }
  const body = {
    name,
    description: automationElementValue(form, "[data-automation-description]").trim() || undefined,
    status: automationElementValue(form, "[data-automation-status]") || "disabled",
    mode: "coordinator-run",
    trigger,
    workflowTemplateId: automationElementValue(form, "[data-automation-workflow-template]").trim() || "provider-smoke",
    request,
    repoPath: automationElementValue(form, "[data-automation-repo-path]").trim() || ".",
    verifierCommand: automationCommandParts(automationElementValue(form, "[data-automation-verifier-command]")),
    requestExternalWrite: Boolean(form.querySelector("[data-automation-external-write]") && form.querySelector("[data-automation-external-write]").checked),
    approvalPolicyClass: automationElementValue(form, "[data-automation-approval-policy]") || "read-only"
  };
  if (id) body.id = id;
  body.worker = { provider: workerProvider, model: workerModel };
  await persistAutomationFromSettings(body, id ? "Updating automation..." : "Saving automation.", id ? "Automation updated." : "Automation saved.");
}

async function createAutomationFromTemplate() {
  const form = document.querySelector(".automations-settings-form");
  if (!form) return;
  const template = automationTemplateById(automationElementValue(form, "[data-template-selected-id]")) || automationTemplateGroups()[0].templates[0];
  const schedule = automationElementValue(form, "[data-template-schedule]") || "manual";
  const provider = automationElementValue(form, "[data-template-provider]");
  const model = automationElementValue(form, "[data-template-model]").trim();
  if (!provider || !model) {
    automationsSettingsState().statusMessage = "Choose a provider and model for this automation.";
    renderAutomationsSurface();
    return;
  }
  const body = {
    name: template.title,
    description: template.description,
    status: "enabled",
    mode: "coordinator-run",
    trigger: automationTriggerFromTemplateSchedule(schedule, automationElementValue(form, "[data-template-time]")),
    workflowTemplateId: template.workflowTemplateId || "provider-smoke",
    request: automationElementValue(form, "[data-template-request]").trim() || template.request,
    repoPath: automationElementValue(form, "[data-template-project]").trim() || shellState.activeProjectPath || ".",
    verifierCommand: ["node", "-e", "process.exit(0)"],
    requestExternalWrite: false,
    approvalPolicyClass: "read-only"
  };
  body.worker = { provider, model };
  await persistAutomationFromSettings(body, "Creating active automation...", "Active automation created.");
}

async function persistAutomationFromSettings(body, loadingMessage, successMessage) {
  const state = automationsSettingsState();
  state.statusMessage = loadingMessage;
  renderAutomationsSurface();
  try {
    const details = await shellRequest("/automations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    state.selectedAutomationId = "";
    state.customEditorOpen = false;
    state.statusMessage = successMessage;
    if (details && details.automation) {
      state.detailsById[details.automation.id] = details;
    }
    await initializeAutomationsSettings(true);
  } catch (error) {
    state.statusMessage = error.message || "Unable to save automation.";
    renderAutomationsSurface();
  }
}

async function changeAutomationStatus(automationId, action) {
  if (!automationId || ["enable", "disable", "pause"].indexOf(action) < 0) return;
  const state = automationsSettingsState();
  state.statusMessage = "Updating automation status...";
  renderAutomationsSurface();
  try {
    await shellRequest("/automations/" + encodeURIComponent(automationId) + "/" + action, { method: "POST" });
    state.statusMessage = "Automation " + (action === "enable" ? "enabled" : action === "pause" ? "paused" : "disabled") + ".";
    await initializeAutomationsSettings(true);
  } catch (error) {
    state.statusMessage = error.message || "Unable to update automation status.";
    renderAutomationsSurface();
  }
}

async function deleteAutomationFromSettings(automationId) {
  if (!automationId) return;
  const confirmed = await openShellConfirmOverlay({
    title: "Delete automation",
    message: "This removes the saved automation and its previews from the local dashboard.",
    confirmLabel: "Delete automation",
    danger: true
  });
  if (!confirmed) return;
  const state = automationsSettingsState();
  state.statusMessage = "Deleting automation...";
  renderAutomationsSurface();
  try {
    await shellRequest("/automations/" + encodeURIComponent(automationId), { method: "DELETE" });
    if (state.selectedAutomationId === automationId) state.selectedAutomationId = "";
    delete state.detailsById[automationId];
    delete state.previewsById[automationId];
    state.statusMessage = "Automation deleted.";
    await initializeAutomationsSettings(true);
  } catch (error) {
    state.statusMessage = error.message || "Unable to delete automation.";
    renderAutomationsSurface();
  }
}

async function previewAutomationFromSettings(automationId) {
  if (!automationId) return;
  const state = automationsSettingsState();
  state.statusMessage = "Loading automation preview...";
  renderAutomationsSurface();
  try {
    const preview = await shellRequest("/automations/" + encodeURIComponent(automationId) + "/preview");
    state.previewsById[automationId] = preview;
    state.statusMessage = "";
  } catch (error) {
    state.statusMessage = error.message || "Unable to preview automation.";
  }
  renderAutomationsSurface();
}

async function triggerAutomationFromSettings(automationId) {
  if (!automationId) return;
  const state = automationsSettingsState();
  state.statusMessage = "Triggering automation...";
  renderAutomationsSurface();
  try {
    const result = await shellRequest("/automations/" + encodeURIComponent(automationId) + "/trigger", { method: "POST" });
    state.statusMessage = result && result.run ? "Automation queued run " + result.run.id + "." : "Automation triggered.";
    await initializeAutomationsSettings(true);
  } catch (error) {
    state.statusMessage = error.message || "Unable to trigger automation.";
    renderAutomationsSurface();
  }
}

function editAutomationFromSettings(automationId) {
  const state = automationsSettingsState();
  state.selectedAutomationId = automationId || "";
  state.customEditorOpen = Boolean(automationId);
  state.statusMessage = "";
  renderAutomationsSurface();
}

function openCustomAutomationTemplateEditor() {
  const state = automationsSettingsState();
  state.selectedAutomationId = "";
  state.customEditorOpen = true;
  state.statusMessage = "";
  renderAutomationsSurface();
}

function closeAutomationEditor() {
  const state = automationsSettingsState();
  state.selectedAutomationId = "";
  state.customEditorOpen = false;
  state.statusMessage = "";
  renderAutomationsSurface();
}

function applyAutomationTemplate(templateId) {
  const template = automationTemplateById(templateId);
  if (!template) return;
  const state = automationsSettingsState();
  state.selectedTemplateId = template.id;
  state.statusMessage = "";
  renderAutomationsSurface();
}

function setAutomationTemplateCategory(categoryId) {
  const state = automationsSettingsState();
  state.templateCategory = categoryId || "status";
  const group = automationTemplateGroups().find(function(item) { return item.id === state.templateCategory; });
  if (group && !group.templates.some(function(template) { return template.id === state.selectedTemplateId; })) {
    state.selectedTemplateId = group.templates[0] ? group.templates[0].id : "";
  }
  renderAutomationsSurface();
}

function setAutomationStatusFilter(value) {
  automationsSettingsState().statusFilter = value || "all";
  renderAutomationsSurface();
}

function automationTriggerFromForm(form) {
  const type = automationElementValue(form, "[data-automation-trigger-type]") || "manual";
  if (type === "schedule") {
    const everyMinutes = Number(automationElementValue(form, "[data-automation-every-minutes]"));
    const nextRunAt = automationElementValue(form, "[data-automation-next-run-at]").trim();
    return { type, config: Object.assign({}, Number.isFinite(everyMinutes) && everyMinutes > 0 ? { everyMinutes } : {}, nextRunAt ? { nextRunAt } : {}) };
  }
  if (type === "webhook") {
    return { type, config: Object.assign({}, automationElementValue(form, "[data-automation-webhook-path]").trim() ? { path: automationElementValue(form, "[data-automation-webhook-path]").trim() } : {}, automationElementValue(form, "[data-automation-webhook-secret]").trim() ? { secretId: automationElementValue(form, "[data-automation-webhook-secret]").trim() } : {}, { method: "POST" }) };
  }
  if (type === "file-watch") {
    return { type, config: { path: automationElementValue(form, "[data-automation-file-path]").trim() || ".", pattern: automationElementValue(form, "[data-automation-file-pattern]").trim() || undefined } };
  }
  return { type: "manual", config: {} };
}

function automationTriggerFromTemplateSchedule(schedule, time) {
  if (schedule === "manual") return { type: "manual", config: {} };
  const everyMinutes = schedule === "hourly" ? 60 : schedule === "weekly" ? 10080 : 1440;
  return {
    type: "schedule",
    config: {
      cadence: schedule,
      time: time || "09:30",
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "local",
      everyMinutes,
      nextRunAt: nextTemplateRunAt(schedule, time || "09:30")
    }
  };
}

function nextTemplateRunAt(schedule, time) {
  const now = new Date();
  if (schedule === "hourly") return new Date(now.getTime() + 60 * 60 * 1000).toISOString();
  const parts = String(time || "09:30").split(":");
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);
  const next = new Date(now);
  next.setHours(Number.isFinite(hours) ? hours : 9, Number.isFinite(minutes) ? minutes : 30, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  if (schedule === "weekly") {
    while (next.getDay() !== 1) next.setDate(next.getDate() + 1);
  }
  if (schedule === "weekdays") {
    while (next.getDay() === 0 || next.getDay() === 6) next.setDate(next.getDate() + 1);
  }
  return next.toISOString();
}

function filteredAutomationRecords(records, state) {
  return (records || []).filter(function(record) {
    return !state.statusFilter || state.statusFilter === "all" || record.status === state.statusFilter;
  });
}

function automationById(records, automationId) {
  return (records || []).find(function(record) { return record.id === automationId; }) || null;
}

function automationTemplateById(templateId) {
  return automationTemplateGroups().flatMap(function(group) { return group.templates; }).find(function(item) { return item.id === templateId; }) || null;
}

function automationTriggerLabel(trigger) {
  if (!trigger || !trigger.type || trigger.type === "manual") return "manual";
  const config = trigger.config || {};
  if (trigger.type === "schedule") {
    if (config.cadence && config.time) return config.cadence + " at " + config.time;
    return config.everyMinutes ? "every " + config.everyMinutes + "m" : config.everyHours ? "every " + config.everyHours + "h" : "schedule";
  }
  if (trigger.type === "webhook") return "webhook " + (config.path || "");
  if (trigger.type === "file-watch") return "watch " + (config.path || "");
  return trigger.type;
}

function automationTriggerIcon(type) {
  if (type === "schedule") return "fa-solid fa-calendar-days";
  if (type === "webhook") return "fa-solid fa-link";
  if (type === "file-watch") return "fa-regular fa-folder-open";
  return "fa-solid fa-play";
}

function automationEventLooksLikeFailure(event) {
  const text = String((event && event.type) || "") + " " + String((event && event.message) || "");
  return /failed|failure|invalid|missing|skipped|error/i.test(text);
}

function automationScheduleValueFromMinutes(minutes) {
  if (minutes === 60) return "hourly";
  if (minutes === 10080) return "weekly";
  if (minutes === 1440) return "daily";
  return "manual";
}

function automationProviderOptions() {
  return [["codex", "Codex"], ["ollama", "Ollama"], ["opencode-zen", "OpenCode Zen"], ["opencode-go", "OpenCode Go"]];
}

function automationDefaultModel(provider) {
  if (provider === "ollama") return "qwen3-coder:480b-cloud";
  if (provider === "opencode-zen") return "opencode/gpt-5.4";
  if (provider === "opencode-go") return "alibaba-coding-plan/qwen3-coder-plus";
  return "gpt-5.4-mini";
}

function automationModelOptionTags(selectedModel) {
  const models = ["gpt-5.4-mini", "gpt-5.4", "gpt-5.3-codex", "qwen3-coder:480b-cloud", "opencode/gpt-5.4", "alibaba-coding-plan/qwen3-coder-plus"];
  const allModels = selectedModel && models.indexOf(selectedModel) < 0 ? [selectedModel].concat(models) : models;
  return allModels.map(function(model) { return "<option value='" + escapeAttr(model) + "'></option>"; }).join("");
}

function automationCommandParts(value) {
  const text = String(value || "").trim();
  return text ? text.split(/\\s+/) : ["node", "-e", "process.exit(0)"];
}

function automationOptionsHtml(options, selected) {
  return options.map(function(option) {
    const value = Array.isArray(option) ? option[0] : option;
    const label = Array.isArray(option) ? option[1] : option;
    return "<option value='" + escapeAttr(value) + "'" + (value === selected ? " selected" : "") + ">" + escapeHtml(label) + "</option>";
  }).join("");
}

function automationElementValue(form, selector) {
  const element = form.querySelector(selector);
  return element && element.value !== undefined ? String(element.value) : "";
}

function intervalMsToMinutes(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.round(number / 60000) : "";
}

function compactPathLabel(pathname) {
  const text = String(pathname || ".");
  return text.length <= 54 ? text : "..." + text.slice(-51);
}

function automationTemplateGroups() {
  return [
    {
      id: "status",
      label: "Status reports",
      templates: [
        { id: "daily-git-standup", icon: "fa-solid fa-comments", title: "Daily git standup", description: "Summarize yesterday's repository activity.", request: "Summarize yesterday's git activity for standup.", triggerType: "schedule", everyMinutes: 1440, provider: "codex", model: "gpt-5.4-mini" },
        { id: "weekly-pr-update", icon: "fa-solid fa-file-lines", title: "Weekly PR update", description: "Synthesize pull requests and review activity.", request: "Synthesize this week's PRs, rollouts, incidents, and reviews into a weekly update.", triggerType: "schedule", everyMinutes: 10080, provider: "codex", model: "gpt-5.4" },
        { id: "team-pr-themes", icon: "fa-solid fa-table-list", title: "PR themes by teammate", description: "Group recent work by owner and theme.", request: "Summarize last week's PRs by teammate and theme; highlight risks.", triggerType: "schedule", everyMinutes: 10080, provider: "codex", model: "gpt-5.4" }
      ]
    },
    {
      id: "release",
      label: "Release prep",
      templates: [
        { id: "release-notes", icon: "fa-solid fa-book-open", title: "Release notes draft", description: "Draft notes from merged pull requests.", request: "Draft weekly release notes from merged PRs, including links when available.", triggerType: "manual", provider: "codex", model: "gpt-5.4" },
        { id: "pre-tag-check", icon: "fa-solid fa-circle-check", title: "Before tagging check", description: "Verify release readiness before tagging.", request: "Before tagging, verify changelog, migrations, feature flags, and tests.", triggerType: "manual", provider: "codex", model: "gpt-5.3-codex" },
        { id: "changelog-update", icon: "fa-solid fa-pencil", title: "Changelog update", description: "Prepare changelog highlights.", request: "Update the changelog with this week's highlights and key PR links.", triggerType: "manual", provider: "codex", model: "gpt-5.3-codex" }
      ]
    },
    {
      id: "triage",
      label: "Incidents & triage",
      templates: [
        { id: "ci-failure-triage", icon: "fa-solid fa-power-off", title: "CI failure triage", description: "Summarize CI failures and likely causes.", request: "Summarize CI failures and flaky tests from the last CI window; suggest top fixes.", triggerType: "schedule", everyMinutes: 720, provider: "codex", model: "gpt-5.3-codex" },
        { id: "ci-minimal-fixes", icon: "fa-solid fa-terminal", title: "Minimal CI fixes", description: "Group failures and suggest smallest fixes.", request: "Check CI failures; group by likely root cause and suggest minimal fixes.", triggerType: "manual", provider: "codex", model: "gpt-5.3-codex" },
        { id: "issue-triage", icon: "fa-solid fa-circle-exclamation", title: "Issue triage", description: "Suggest ownership and labels.", request: "Triage new issues; suggest owner, priority, and labels.", triggerType: "schedule", everyMinutes: 1440, provider: "codex", model: "gpt-5.4-mini" }
      ]
    },
    {
      id: "quality",
      label: "Code quality",
      templates: [
        { id: "dependency-risk", icon: "fa-solid fa-shield-halved", title: "Dependency risk scan", description: "Review dependency and security risk.", request: "Review recent dependency changes and call out security, compatibility, or maintenance risks.", triggerType: "schedule", everyMinutes: 10080, provider: "codex", model: "gpt-5.4" },
        { id: "stale-tests", icon: "fa-solid fa-vial-circle-check", title: "Stale test review", description: "Find weak or stale test coverage.", request: "Inspect recent code changes and identify missing, stale, or shallow test coverage.", triggerType: "manual", provider: "codex", model: "gpt-5.3-codex" }
      ]
    }
  ];
}
`;
