export const SHELL_SECRETS_SETTINGS_JS = `
async function initializeSecretsSettings(force) {
  shellState.settingsCatalogs = shellState.settingsCatalogs || {};
  const state = secretsSettingsState();
  if (!force && Array.isArray(state.records) && Array.isArray(state.statuses)) {
    shellState.settingsCatalogs.secrets = state.records;
    renderSettingsDetail();
    return;
  }
  state.statusMessage = "Loading secrets...";
  renderSettingsDetail();
  try {
    const result = await Promise.all([
      shellRequest("/secrets"),
      shellRequest("/secrets/status")
    ]);
    state.records = result[0] || [];
    state.statuses = result[1] || [];
    shellState.settingsCatalogs.secrets = state.records;
    state.statusMessage = "";
  } catch (error) {
    state.records = state.records || [];
    state.statuses = state.statuses || [];
    shellState.settingsCatalogs.secrets = state.records;
    state.statusMessage = error.message || "Unable to load secrets.";
  }
  renderSettingsDetail();
}

async function loadSecretsCatalog(force) {
  shellState.settingsCatalogs = shellState.settingsCatalogs || {};
  if (force || !Array.isArray(shellState.settingsCatalogs.secrets)) {
    shellState.settingsCatalogs.secrets = await shellRequest("/secrets").catch(function() {
      const state = shellState.settings && shellState.settings.secrets ? shellState.settings.secrets : {};
      return Array.isArray(state.records) ? state.records : [];
    });
  }
  return shellState.settingsCatalogs.secrets || [];
}

function secretsSettingsState() {
  if (!shellState.settings.secrets) {
    shellState.settings.secrets = {
      records: null,
      statuses: null,
      kindFilter: "all",
      providerFilter: "all",
      editingSecretId: "",
      pendingDeleteSecretId: "",
      statusMessage: ""
    };
  }
  return shellState.settings.secrets;
}

function secretsSettingsHtml(values) {
  const state = secretsSettingsState();
  const records = Array.isArray(state.records) ? state.records : [];
  const statuses = Array.isArray(state.statuses) ? state.statuses : [];
  const visible = filteredSecretRecords(records, state);
  const statusById = new Map(statuses.map(function(status) { return [status.id, status]; }));
  return "<form class='settings-detail-form secrets-settings-form'>" +
    "<section class='secrets-settings-intro'>" +
      "<span class='settings-category-icon' aria-hidden='true'><i class='fa-solid fa-key'></i></span>" +
      "<div><h4>Local secret registry</h4><p>Secret values are write-only. The dashboard shows redacted previews, health status, provider, and usage metadata while updates replace the local material on disk.</p></div>" +
    "</section>" +
    settingsFormHtml("secrets", values) +
    secretEditorHtml(secretRecordById(records, state.editingSecretId)) +
    secretsInventoryHtml(records, visible, statusById, state) +
  "</form>";
}

function secretEditorHtml(record) {
  const isEditing = !!record;
  const state = secretsSettingsState();
  const defaults = !isEditing && state.editorDefaults ? state.editorDefaults : {};
  const metadata = record && record.metadata ? record.metadata : {};
  const area = isEditing ? secretArea(record) : defaults.area || "";
  const nameValue = record ? record.name || "" : defaults.name || "";
  const envVarValue = record ? typeof metadata.envVar === "string" ? metadata.envVar : "" : defaults.envVar || "";
  const descriptionValue = record ? record.description || "" : defaults.description || "";
  return "<section class='secret-editor-panel'>" +
    "<header><div><h4>" + escapeHtml(isEditing ? "Update secret" : "Add secret") + "</h4><p>" + escapeHtml(isEditing ? "Enter a new value to replace the stored material. Existing values cannot be displayed." : "Create a local write-only secret record for providers, OAuth, webhooks, or other integrations.") + "</p></div>" +
      (isEditing ? "<button class='settings-secondary-button' type='button' data-secret-new><i class='fa-solid fa-plus' aria-hidden='true'></i> New secret</button>" : "") +
    "</header>" +
    "<div class='secret-editor-grid'>" +
      "<input type='hidden' data-secret-id value='" + escapeAttr(record ? record.id || "" : "") + "'>" +
      "<label><span>Name</span><input data-secret-name value='" + escapeAttr(nameValue) + "' placeholder='OpenAI API key'></label>" +
      "<label><span>Kind</span><select data-secret-kind>" + secretKindOptionsHtml(record ? record.kind : defaults.kind || "provider-api-key") + "</select></label>" +
      "<label><span>Provider</span><select data-secret-provider>" + secretProviderOptionsHtml(record ? record.provider || "generic" : defaults.provider || "generic") + "</select></label>" +
      "<label><span>Area used</span><input data-secret-area value='" + escapeAttr(area) + "' placeholder='models, gmail, automations'></label>" +
      "<label><span>Environment variable</span><input data-secret-env-var value='" + escapeAttr(envVarValue) + "' placeholder='OPENAI_API_KEY'></label>" +
      "<label class='wide'><span>Description</span><textarea data-secret-description rows='3' placeholder='Where this credential is used and when to rotate it.'>" + escapeHtml(descriptionValue) + "</textarea></label>" +
      "<label class='wide'><span>New secret value</span><div class='secret-value-control'><input data-secret-value type='password' autocomplete='new-password' placeholder='" + escapeAttr(isEditing ? "Required to update stored material" : "Required") + "'><button class='settings-secondary-button' type='button' data-secret-generate-value><i class='fa-solid fa-wand-magic-sparkles' aria-hidden='true'></i> Generate</button></div><small>Generates a local random value in this browser. The value is write-only after saving.</small></label>" +
    "</div>" +
    "<div class='secret-editor-actions'>" +
      "<button class='settings-save-button' type='button' data-secret-save><i class='fa-solid fa-floppy-disk' aria-hidden='true'></i> " + escapeHtml(isEditing ? "Update secret" : "Save secret") + "</button>" +
      (isEditing ? "<span class='secret-redacted-preview' title='" + escapeAttr(record.valuePreview || "redacted") + "'>Current preview: " + escapeHtml(truncateSecretDisplay(record.valuePreview || "redacted")) + "</span>" : "") +
    "</div>" +
  "</section>";
}

function secretsInventoryHtml(records, visible, statusById, state) {
  return "<section class='secrets-inventory-panel'>" +
    "<header><div><h4>Configured secrets</h4><p>Grouped by type and area used. Deleted records stay visible for audit until filtered out.</p></div>" +
      "<div class='secret-inventory-actions'>" +
        "<button class='settings-secondary-button' type='button' data-secret-refresh><i class='fa-solid fa-rotate' aria-hidden='true'></i> Refresh</button>" +
        "<button class='settings-secondary-button' type='button' data-secret-check-all><i class='fa-solid fa-stethoscope' aria-hidden='true'></i> Check all</button>" +
      "</div></header>" +
    secretFilterBarHtml(records, state) +
    (state.statusMessage ? "<div class='secret-status-message'>" + escapeHtml(state.statusMessage) + "</div>" : "") +
    (visible.length
      ? "<div class='secret-group-list'>" + groupedSecretRecords(visible).map(function(group) {
          return "<section class='secret-group'>" +
            "<header><div><h5>" + escapeHtml(group.label) + "</h5><p>" + escapeHtml(group.description) + "</p></div><strong>" + escapeHtml(String(group.records.length)) + "</strong></header>" +
            "<div class='secret-record-list'>" + group.records.map(function(record) { return secretRecordCardHtml(record, statusById.get(record.id), state); }).join("") + "</div>" +
          "</section>";
        }).join("") + "</div>"
      : "<div class='secret-empty'><i class='fa-solid fa-key' aria-hidden='true'></i><h4>No matching secrets</h4><p>Add a secret or clear the filters to show existing records.</p></div>") +
  "</section>";
}

function secretFilterBarHtml(records, state) {
  return "<div class='secret-filter-bar'>" +
    "<select data-secret-kind-filter aria-label='Filter secrets by kind'>" + secretFilterOptionsHtml(["all"].concat(uniqueSecretValues(records, "kind")), state.kindFilter || "all", "All kinds") + "</select>" +
    "<select data-secret-provider-filter aria-label='Filter secrets by provider'>" + secretFilterOptionsHtml(["all"].concat(uniqueSecretValues(records, "provider")), state.providerFilter || "all", "All providers") + "</select>" +
    "<span class='notification-summary-pill " + (records.some(function(record) { return record.status === "present"; }) ? "ready" : "") + "'><b>" + escapeHtml(String(records.filter(function(record) { return record.status === "present"; }).length)) + "</b>Present</span>" +
    "<span class='notification-summary-pill'><b>" + escapeHtml(String(records.length)) + "</b>Total</span>" +
  "</div>";
}

function secretRecordCardHtml(record, status, state) {
  const checked = status || record;
  const isPendingDelete = state.pendingDeleteSecretId === record.id;
  const presentLabel = checked.present === false || checked.status === "missing"
    ? "material missing"
    : checked.status === "deleted"
      ? "deleted"
      : "material present";
  return "<article class='secret-record-card " + escapeAttr(record.status || "") + "'>" +
    "<div class='secret-record-main'>" +
      "<span class='secret-record-icon'><i class='" + escapeAttr(secretKindIcon(record.kind)) + "' aria-hidden='true'></i></span>" +
      "<div><b>" + escapeHtml(record.name || record.id || "Secret") + "</b>" +
        "<small>" + escapeHtml([record.provider || "generic", record.kind || "secret", secretArea(record), record.updatedAt ? compactDateTime(record.updatedAt) : ""].filter(Boolean).join(" · ")) + "</small>" +
        "<p>" + escapeHtml(record.description || "Write-only secret material stored locally.") + "</p>" +
      "</div>" +
    "</div>" +
    "<div class='secret-record-meta'>" +
      "<span class='secret-preview-chip' title='" + escapeAttr(record.valuePreview || "redacted") + "'>" + escapeHtml(truncateSecretDisplay(record.valuePreview || "redacted")) + "</span>" +
      "<span>" + escapeHtml(presentLabel) + "</span>" +
      (record.metadata && record.metadata.envVar ? "<span title='" + escapeAttr(String(record.metadata.envVar)) + "'>" + escapeHtml(truncateSecretDisplay(String(record.metadata.envVar), 36)) + "</span>" : "") +
    "</div>" +
    "<div class='secret-record-actions'>" +
      "<button class='quiet-button' type='button' data-secret-edit='" + escapeAttr(record.id || "") + "'>Update</button>" +
      "<button class='quiet-button' type='button' data-secret-check='" + escapeAttr(record.id || "") + "'>Check</button>" +
      "<button class='quiet-button danger' type='button' data-secret-delete='" + escapeAttr(record.id || "") + "'>" + escapeHtml(isPendingDelete ? "Confirm remove" : "Remove") + "</button>" +
    "</div>" +
  "</article>";
}

async function saveSecretFromSettings() {
  const form = document.querySelector(".secrets-settings-form");
  if (!form) {
    return;
  }
  const id = stringValueFromElement(form.querySelector("[data-secret-id]")).trim();
  const name = stringValueFromElement(form.querySelector("[data-secret-name]")).trim();
  const value = stringValueFromElement(form.querySelector("[data-secret-value]"));
  if (!name || !value) {
    secretsSettingsState().statusMessage = "Secret name and new value are required.";
    renderSettingsDetail();
    return;
  }
  const area = stringValueFromElement(form.querySelector("[data-secret-area]")).trim();
  const envVar = stringValueFromElement(form.querySelector("[data-secret-env-var]")).trim();
  const body = {
    id: id || secretGeneratedId(
      stringValueFromElement(form.querySelector("[data-secret-kind]")) || "provider-api-key",
      stringValueFromElement(form.querySelector("[data-secret-provider]")) || "generic",
      name
    ),
    name,
    kind: stringValueFromElement(form.querySelector("[data-secret-kind]")) || "provider-api-key",
    provider: stringValueFromElement(form.querySelector("[data-secret-provider]")) || "generic",
    description: stringValueFromElement(form.querySelector("[data-secret-description]")).trim() || undefined,
    value,
    metadata: {
      source: "settings-secrets",
      area: area || undefined,
      envVar: envVar || undefined
    }
  };
  const state = secretsSettingsState();
  state.statusMessage = id ? "Updating secret..." : "Saving secret...";
  renderSettingsDetail();
  try {
    await shellRequest("/secrets", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    state.editingSecretId = "";
    state.editorDefaults = {};
    state.pendingDeleteSecretId = "";
    state.statusMessage = id ? "Secret updated." : "Secret saved.";
    await initializeSecretsSettings(true);
  } catch (error) {
    state.statusMessage = error.message || "Unable to save secret.";
    renderSettingsDetail();
  }
}

async function checkSecretFromSettings(secretId) {
  if (!secretId) {
    return;
  }
  const state = secretsSettingsState();
  state.statusMessage = "Checking secret...";
  renderSettingsDetail();
  try {
    const status = await shellRequest("/secrets/" + encodeURIComponent(secretId) + "/status");
    state.statuses = (state.statuses || []).filter(function(item) { return item.id !== secretId; }).concat([status]);
    state.statusMessage = status.present ? "Secret material is present." : "Secret material is missing.";
  } catch (error) {
    state.statusMessage = error.message || "Unable to check secret.";
  }
  renderSettingsDetail();
}

async function checkAllSecretsFromSettings() {
  const state = secretsSettingsState();
  state.statusMessage = "Checking all secrets...";
  renderSettingsDetail();
  try {
    state.statuses = await shellRequest("/secrets/status");
    state.statusMessage = "Secret checks complete.";
  } catch (error) {
    state.statusMessage = error.message || "Unable to check secrets.";
  }
  renderSettingsDetail();
}

async function deleteSecretFromSettings(secretId) {
  const state = secretsSettingsState();
  if (!secretId) {
    return;
  }
  if (state.pendingDeleteSecretId !== secretId) {
    state.pendingDeleteSecretId = secretId;
    state.statusMessage = "Click Confirm remove to delete local secret material.";
    renderSettingsDetail();
    return;
  }
  state.statusMessage = "Removing secret...";
  renderSettingsDetail();
  try {
    await shellRequest("/secrets/" + encodeURIComponent(secretId) + "/delete", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({})
    });
    state.pendingDeleteSecretId = "";
    if (state.editingSecretId === secretId) {
      state.editingSecretId = "";
    }
    state.statusMessage = "Secret removed.";
    await initializeSecretsSettings(true);
  } catch (error) {
    state.statusMessage = error.message || "Unable to remove secret.";
    renderSettingsDetail();
  }
}

function editSecretFromSettings(secretId) {
  const state = secretsSettingsState();
  state.editingSecretId = secretId || "";
  if (secretId) {
    state.editorDefaults = {};
  }
  state.pendingDeleteSecretId = "";
  state.statusMessage = "";
  renderSettingsDetail();
}

function openSecretEditorFromSettingsLink(button) {
  const kind = button && button.dataset ? button.dataset.secretKind || "provider-api-key" : "provider-api-key";
  const provider = button && button.dataset ? button.dataset.secretProvider || "generic" : "generic";
  const area = button && button.dataset ? button.dataset.secretArea || "" : "";
  const workflowName = button && button.dataset ? button.dataset.workflowName || "" : "";
  const context = button && button.dataset ? button.dataset.secretContext || "" : "";
  openSettingsDetail("secrets");
  if (shellState.view !== "settings" && typeof switchShellView === "function") {
    switchShellView("settings", { persist: false });
  }
  const state = secretsSettingsState();
  state.editorDefaults = secretEditorDefaults(kind, provider, area, workflowName, context);
  state.kindFilter = kind || "all";
  state.providerFilter = "all";
  state.editingSecretId = "";
  state.pendingDeleteSecretId = "";
  state.statusMessage = "";
  renderSettingsDetail();
  void initializeSecretsSettings();
}

function secretEditorDefaults(kind, provider, area, workflowName, context) {
  const normalizedKind = kind || "provider-api-key";
  const normalizedProvider = provider || "generic";
  const normalizedArea = area || "";
  const label = secretDefaultContextLabel(workflowName, normalizedArea, context);
  const suffix = normalizedKind === "webhook-secret" ? "Webhook Secret" : normalizedKind === "provider-api-key" ? "API Key" : "Secret";
  return {
    kind: normalizedKind,
    provider: normalizedProvider,
    area: normalizedArea,
    name: label ? label + " " + suffix : suffix,
    envVar: secretDefaultEnvVar(label || normalizedArea || normalizedKind, normalizedKind),
    description: secretDefaultDescription(normalizedKind, label, normalizedArea, context)
  };
}

function secretDefaultContextLabel(workflowName, area, context) {
  const text = String(workflowName || context || area || "").trim();
  if (!text || text === "workflows" || text === "automations" || text === "models") {
    return "";
  }
  return text;
}

function secretDefaultEnvVar(label, kind) {
  const prefix = String(label || "secret")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48) || "SECRET";
  const suffix = kind === "webhook-secret" ? "WEBHOOK_SECRET" : kind === "provider-api-key" ? "API_KEY" : "SECRET";
  return prefix.indexOf(suffix) >= 0 ? prefix : prefix + "_" + suffix;
}

function secretDefaultDescription(kind, label, area, context) {
  if (kind === "webhook-secret") {
    return "Shared secret used to verify inbound webhook calls" + (label ? " for the " + label + " workflow" : area ? " for " + area : "") + ".";
  }
  if (kind === "provider-api-key") {
    return "Provider API key" + (context ? " for " + context : area ? " used by " + area : "") + ".";
  }
  return "Local write-only secret" + (context || label ? " for " + (context || label) : "") + ".";
}

function generateSecretValueFromSettings(button) {
  const form = button && button.closest ? button.closest(".secrets-settings-form") : document.querySelector(".secrets-settings-form");
  if (!form) {
    return;
  }
  const input = form.querySelector("[data-secret-value]");
  if (!input) {
    return;
  }
  input.value = generatedSecretValue();
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.focus();
  input.select();
}

function generatedSecretValue() {
  const bytes = new Uint8Array(32);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  return "whsec_" + Array.from(bytes).map(function(byte) {
    return byte.toString(16).padStart(2, "0");
  }).join("");
}

function secretCatalogRecords(kind) {
  const catalog = shellState.settingsCatalogs && Array.isArray(shellState.settingsCatalogs.secrets)
    ? shellState.settingsCatalogs.secrets
    : shellState.settings && shellState.settings.secrets && Array.isArray(shellState.settings.secrets.records)
      ? shellState.settings.secrets.records
      : [];
  return catalog.filter(function(record) {
    if (!record || record.status === "deleted") {
      return false;
    }
    return !kind || record.kind === kind;
  });
}

function secretSelectOptionsHtml(kind, selected, emptyLabel) {
  const selectedValue = selected === undefined || selected === null ? "" : String(selected);
  const records = secretCatalogRecords(kind);
  const options = ["<option value=''>" + escapeHtml(emptyLabel || "No saved secret") + "</option>"].concat(records.map(function(record) {
    return "<option value='" + escapeAttr(record.id || "") + "'" + (record.id === selectedValue ? " selected" : "") + ">" + escapeHtml(secretOptionLabel(record)) + "</option>";
  }));
  if (selectedValue && !records.some(function(record) { return record.id === selectedValue; })) {
    options.splice(1, 0, "<option value='" + escapeAttr(selectedValue) + "' selected>" + escapeHtml(selectedValue + " (current)") + "</option>");
  }
  return options.join("");
}

function secretOptionLabel(record) {
  return [record.name || record.id || "Secret", record.provider || "generic", record.status === "missing" ? "missing material" : ""].filter(Boolean).join(" · ");
}

function secretSettingsNewButtonHtml(kind, provider, area, label, options) {
  const settings = options || {};
  return "<a class='settings-inline-link-button' href='#' data-settings-open-secret-new data-secret-kind='" + escapeAttr(kind || "provider-api-key") + "' data-secret-provider='" + escapeAttr(provider || "generic") + "' data-secret-area='" + escapeAttr(area || "") + "' data-workflow-name='" + escapeAttr(settings.workflowName || "") + "' data-secret-context='" + escapeAttr(settings.context || "") + "'>" + escapeHtml(label || "Save a new secret") + "</a>";
}

function setSecretFilter(kind, value) {
  const state = secretsSettingsState();
  state.pendingDeleteSecretId = "";
  if (kind === "kind") {
    state.kindFilter = value || "all";
  }
  if (kind === "provider") {
    state.providerFilter = value || "all";
  }
  renderSettingsDetail();
}

function filteredSecretRecords(records, state) {
  return (records || []).filter(function(record) {
    if (state.kindFilter && state.kindFilter !== "all" && record.kind !== state.kindFilter) {
      return false;
    }
    if (state.providerFilter && state.providerFilter !== "all" && (record.provider || "generic") !== state.providerFilter) {
      return false;
    }
    return true;
  });
}

function groupedSecretRecords(records) {
  const groups = {};
  (records || []).forEach(function(record) {
    const key = (record.kind || "other") + ":" + secretArea(record);
    if (!groups[key]) {
      groups[key] = {
        label: secretKindLabel(record.kind || "other") + " · " + secretArea(record),
        description: secretGroupDescription(record),
        records: []
      };
    }
    groups[key].records.push(record);
  });
  return Object.values(groups).sort(function(left, right) {
    return left.label.localeCompare(right.label);
  });
}

function secretRecordById(records, secretId) {
  return (records || []).find(function(record) {
    return record.id === secretId;
  }) || null;
}

function secretArea(record) {
  const metadata = record && record.metadata ? record.metadata : {};
  if (typeof metadata.area === "string" && metadata.area.trim()) {
    return metadata.area.trim();
  }
  if (typeof metadata.connectorId === "string" && metadata.connectorId.trim()) {
    return metadata.connectorId.trim();
  }
  if (typeof metadata.accountId === "string" && metadata.accountId.trim()) {
    return "connected account";
  }
  if (record && record.provider) {
    return String(record.provider);
  }
  return "general";
}

function secretGroupDescription(record) {
  if (record.kind === "provider-api-key") return "Model and provider credentials.";
  if (record.kind === "oauth-client-secret") return "Application-level OAuth client secrets.";
  if (record.kind === "oauth-token") return "Connected account token material.";
  if (record.kind === "webhook-secret") return "Webhook verification secrets for automations.";
  if (record.kind === "cli-credential") return "CLI and local tool credentials.";
  if (record.kind === "control-plane-token") return "Control-plane authentication material.";
  return "Other local secret records.";
}

function secretKindOptionsHtml(selected) {
  return secretFilterOptionsHtml(secretKindValues(), selected || "provider-api-key", "");
}

function secretProviderOptionsHtml(selected) {
  return secretFilterOptionsHtml(secretProviderValues(), selected || "generic", "");
}

function secretFilterOptionsHtml(values, selected, allLabel) {
  return (values || []).map(function(value) {
    const label = value === "all" ? allLabel || "All" : secretKindLabel(value);
    return "<option value='" + escapeAttr(value) + "'" + (value === selected ? " selected" : "") + ">" + escapeHtml(label) + "</option>";
  }).join("");
}

function secretKindValues() {
  return ["provider-api-key", "control-plane-token", "cli-credential", "webhook-secret", "oauth-client-secret", "oauth-token", "plaid-app-secret", "plaid-item-access-token", "other"];
}

function secretProviderValues() {
  return ["codex", "ollama", "opencode-zen", "opencode-go", "openai", "anthropic", "github", "google", "gmail", "plaid", "generic"];
}

function uniqueSecretValues(records, field) {
  const values = (records || []).map(function(record) {
    return field === "provider" ? record.provider || "generic" : record[field] || "";
  }).filter(Boolean);
  return Array.from(new Set(values)).sort();
}

function secretKindLabel(value) {
  return titleCase(String(value || "secret"));
}

function secretKindIcon(kind) {
  if (kind === "provider-api-key") return "fa-solid fa-microchip";
  if (kind === "oauth-client-secret" || kind === "oauth-token") return "fa-solid fa-plug";
  if (kind === "webhook-secret") return "fa-solid fa-link";
  if (kind === "cli-credential") return "fa-solid fa-terminal";
  if (kind === "control-plane-token") return "fa-solid fa-server";
  return "fa-solid fa-key";
}

function truncateSecretDisplay(value, maxLength) {
  const text = String(value || "");
  const limit = Number.isFinite(Number(maxLength)) ? Number(maxLength) : 42;
  if (text.length <= limit) {
    return text;
  }
  const headLength = Math.max(8, Math.floor(limit * 0.55));
  const tailLength = Math.max(6, limit - headLength - 3);
  return text.slice(0, headLength) + "..." + text.slice(-tailLength);
}

function secretGeneratedId(kind, provider, name) {
  const slug = [kind, provider, name].map(function(part) {
    return String(part || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
  }).filter(Boolean).join("_").slice(0, 80) || "secret";
  return "secret_" + slug + "_" + Date.now().toString(36);
}

function stringValueFromElement(element) {
  return element && element.value !== undefined ? String(element.value) : "";
}
`;
