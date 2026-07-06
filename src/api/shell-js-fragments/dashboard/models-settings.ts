export const SHELL_MODELS_SETTINGS_JS = `
function modelsSettingsState() {
  if (!shellState.settings.models) {
    shellState.settings.models = loadStoredModelSettings();
  }
  if (!Array.isArray(shellState.settings.models.customProviders)) {
    shellState.settings.models.customProviders = [];
  }
  if (!Array.isArray(shellState.settings.models.customModels)) {
    shellState.settings.models.customModels = [];
  }
  return shellState.settings.models;
}

function loadStoredModelSettings() {
  try {
    const parsed = JSON.parse(localStorage.getItem("agentHarnessModelSettings") || "{}");
    return {
      customProviders: Array.isArray(parsed.customProviders) ? parsed.customProviders : [],
      customModels: Array.isArray(parsed.customModels) ? parsed.customModels : []
    };
  } catch (_error) {
    return { customProviders: [], customModels: [] };
  }
}

function saveStoredModelSettings() {
  const state = modelsSettingsState();
  localStorage.setItem("agentHarnessModelSettings", JSON.stringify({
    customProviders: state.customProviders,
    customModels: state.customModels
  }));
  refreshRegisteredModelCatalog();
}

function builtinModelProviders() {
  return ["codex", "ollama", "opencode-zen", "opencode-go"];
}

function registeredModelProviders() {
  const custom = modelsSettingsState().customProviders.map(function(provider) {
    return provider.id;
  }).filter(Boolean);
  return Array.from(new Set(builtinModelProviders().concat(custom)));
}

function customModelsForProvider(provider) {
  return modelsSettingsState().customModels
    .filter(function(model) { return model.provider === provider && model.model; })
    .map(function(model) { return model.model; });
}

function refreshRegisteredModelCatalog() {
  const state = modelsSettingsState();
  state.customModels.forEach(function(item) {
    if (!item.provider || !item.model) {
      return;
    }
    const current = shellState.settingsCatalogs.modelOptionsByProvider[item.provider] || [];
    shellState.settingsCatalogs.modelOptionsByProvider[item.provider] = Array.from(new Set([item.model].concat(current)));
  });
}

function modelsSettingsHtml(values) {
  const state = modelsSettingsState();
  const routingSaveDisabled = typeof settingsDraftIsDirty === "function" && settingsDraftIsDirty() ? "" : " disabled";
  refreshRegisteredModelCatalog();
  return "<div class='models-settings'>" +
    "<section class='models-settings-grid'>" +
      "<article class='models-settings-card models-current-card'>" +
        "<header><div><h4>Registered providers</h4><p>Providers available to coordinator, agent, and workflow model selectors.</p></div></header>" +
        modelsProviderListHtml() +
      "</article>" +
      "<article class='models-settings-card'>" +
        "<header><div><h4>Connect provider</h4><p>Add a provider endpoint or adapter entry to the dashboard catalog.</p></div></header>" +
        modelsProviderFormHtml() +
      "</article>" +
      "<article class='models-settings-card'>" +
        "<header><div><h4>Register local LLM</h4><p>Add a model served by a local or self-hosted runtime. Hosted providers should supply their own model catalog.</p></div></header>" +
        modelsLocalModelFormHtml() +
      "</article>" +
      "<article class='models-settings-card models-current-card'>" +
        "<header><div><h4>Routing defaults</h4><p>Default provider behavior used by new agents and workflows.</p></div></header>" +
        "<form class='settings-detail-form models-routing-form'>" +
          settingsFormHtml("models", values) +
          "<div class='models-routing-actions'><button class='settings-save-button' type='button' data-settings-save" + routingSaveDisabled + ">Save routing defaults</button></div>" +
        "</form>" +
      "</article>" +
    "</section>" +
  "</div>";
}

function modelsProviderListHtml() {
  const providers = registeredModelProviders();
  return "<div class='models-provider-list'>" + providers.map(function(providerId) {
    const customProvider = modelsSettingsState().customProviders.find(function(provider) { return provider.id === providerId; });
    const models = Array.from(new Set((shellState.settingsCatalogs.modelOptionsByProvider[providerId] || []).concat(customModelsForProvider(providerId))));
    const builtin = builtinModelProviders().indexOf(providerId) >= 0;
    return "<article class='models-provider-row'>" +
      "<span class='models-provider-icon'><i class='" + escapeAttr(providerId === "ollama" ? "fa-solid fa-house-laptop" : builtin ? "fa-solid fa-cloud" : "fa-solid fa-plug-circle-plus") + "' aria-hidden='true'></i></span>" +
      "<div><b>" + escapeHtml(customProvider && customProvider.name ? customProvider.name : providerId) + "</b><small>" + escapeHtml(providerId) + (customProvider && customProvider.baseUrl ? " · " + escapeHtml(customProvider.baseUrl) : "") + "</small><em>" + escapeHtml(models.length ? String(models.length) + " registered model" + (models.length === 1 ? "" : "s") : "No models cached yet") + "</em></div>" +
      "<span class='models-provider-status " + escapeAttr(builtin ? "ready" : "custom") + "'>" + escapeHtml(builtin ? "Built in" : "Custom") + "</span>" +
    "</article>";
  }).join("") + "</div>";
}

function modelsProviderFormHtml() {
  return "<form class='models-registration-form' data-model-provider-form>" +
    "<label><span>Provider name</span><input name='name' placeholder='Local vLLM'></label>" +
    "<label><span>Provider ID</span><input name='id' placeholder='local-vllm'></label>" +
    "<label><span>Endpoint URL</span><input name='baseUrl' placeholder='http://127.0.0.1:8000/v1'></label>" +
    "<label><span>API key secret</span>" + modelApiKeyAliasFieldHtml() + "</label>" +
    "<label><span>Provider type</span><select name='type'><option value='hosted'>Hosted provider catalog</option><option value='openai-compatible-local'>Local OpenAI-compatible</option><option value='ollama'>Ollama-compatible</option><option value='custom-local'>Custom local adapter</option></select></label>" +
    "<p class='models-registration-note'>Hosted providers should publish their own model list. Manual model registration is only for local or self-hosted runtimes that do not provide a catalog.</p>" +
    "<button class='settings-save-button' type='button' data-model-provider-register><i class='fa-solid fa-plug-circle-plus' aria-hidden='true'></i> Connect provider</button>" +
  "</form>";
}

function modelApiKeyAliasFieldHtml() {
  const options = typeof secretSelectOptionsHtml === "function"
    ? secretSelectOptionsHtml("provider-api-key", "", "No saved API key")
    : "<option value=''>" + escapeHtml("No saved API key") + "</option>";
  const link = typeof secretSettingsNewButtonHtml === "function"
    ? secretSettingsNewButtonHtml("provider-api-key", "generic", "models", "save a new API key", {
        context: "Model provider"
      })
    : "";
  return "<select name='apiKeyAlias'>" + options + "</select><small>Choose a saved provider API key, or " + link + "</small>";
}

function modelsLocalModelFormHtml() {
  return "<form class='models-registration-form' data-model-local-form>" +
    "<label><span>Local runtime</span><select name='provider'>" + localModelProviderOptionsHtml("ollama") + "</select></label>" +
    "<label><span>Local model name</span><input name='model' placeholder='llama3.2:latest'></label>" +
    "<label><span>Display name</span><input name='label' placeholder='Llama 3.2 local'></label>" +
    "<label><span>Capabilities</span><select name='capability'><option value='text'>Text</option><option value='code'>Code</option><option value='vision'>Vision</option><option value='embedding'>Embedding</option></select></label>" +
    "<label><span>Context window</span><input name='contextWindow' type='number' min='0' placeholder='8192'></label>" +
    "<p class='models-registration-note'>Use this for Ollama, LM Studio, vLLM, llama.cpp, LocalAI, or other local/self-hosted model runtimes.</p>" +
    "<button class='settings-save-button' type='button' data-model-local-register><i class='fa-solid fa-microchip' aria-hidden='true'></i> Register local LLM</button>" +
  "</form>";
}

function localModelProviderOptionsHtml(selected) {
  const providers = registeredModelProviders().filter(function(providerId) {
    return modelProviderAcceptsManualModels(providerId);
  });
  const values = providers.length ? providers : ["ollama"];
  return values.map(function(provider) {
    return "<option value='" + escapeAttr(provider) + "'" + (provider === selected ? " selected" : "") + ">" + escapeHtml(provider) + "</option>";
  }).join("");
}

function modelProviderAcceptsManualModels(providerId) {
  if (providerId === "ollama") {
    return true;
  }
  const custom = modelsSettingsState().customProviders.find(function(provider) {
    return provider.id === providerId;
  });
  if (!custom) {
    return false;
  }
  const type = String(custom.type || "");
  return type.indexOf("local") >= 0 || type === "ollama";
}

function registerCustomProviderFromSettings() {
  const form = document.querySelector("[data-model-provider-form]");
  if (!form) {
    return;
  }
  const data = new FormData(form);
  const name = optionalValue(data.get("name"));
  const id = slug(optionalValue(data.get("id")) || name || "");
  if (!id) {
    renderSystemMessage("Enter a provider name or ID before connecting it.");
    return;
  }
  const state = modelsSettingsState();
  const provider = {
    id,
    name: name || id,
    baseUrl: optionalValue(data.get("baseUrl")),
    apiKeyAlias: optionalValue(data.get("apiKeyAlias")),
    type: optionalValue(data.get("type")) || "openai-compatible",
    connectedAt: new Date().toISOString()
  };
  state.customProviders = [provider].concat(state.customProviders.filter(function(item) { return item.id !== id; })).slice(0, 50);
  saveStoredModelSettings();
  shellState.settings.lastSavedAt = new Date().toISOString();
  renderSettingsDetail();
}

function registerLocalModelFromSettings() {
  const form = document.querySelector("[data-model-local-form]");
  if (!form) {
    return;
  }
  const data = new FormData(form);
  const provider = optionalValue(data.get("provider")) || "ollama";
  const model = optionalValue(data.get("model"));
  if (!model) {
    renderSystemMessage("Enter a local model name before registering it.");
    return;
  }
  if (!modelProviderAcceptsManualModels(provider)) {
    renderSystemMessage("Manual model registration is only available for local or self-hosted runtimes.");
    return;
  }
  const state = modelsSettingsState();
  const item = {
    id: provider + ":" + model,
    provider,
    model,
    label: optionalValue(data.get("label")) || model,
    capability: optionalValue(data.get("capability")) || "text",
    contextWindow: Number(optionalValue(data.get("contextWindow")) || 0),
    registeredAt: new Date().toISOString()
  };
  state.customModels = [item].concat(state.customModels.filter(function(existing) {
    return !(existing.provider === provider && existing.model === model);
  })).slice(0, 200);
  saveStoredModelSettings();
  shellState.settings.lastSavedAt = new Date().toISOString();
  renderSettingsDetail();
}
`;
