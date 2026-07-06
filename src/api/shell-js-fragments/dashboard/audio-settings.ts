export const SHELL_AUDIO_SETTINGS_JS = `
async function initializeAudioSettings(force) {
  const state = audioSettingsState();
  if (!force && Array.isArray(state.sessions)) {
    renderSettingsDetail();
    return;
  }
  state.statusMessage = "Loading audio sessions...";
  renderSettingsDetail();
  try {
    state.sessions = await shellRequest("/audio-sessions");
    state.statusMessage = "";
  } catch (error) {
    state.sessions = state.sessions || [];
    state.statusMessage = error.message || "Unable to load audio sessions.";
  }
  renderSettingsDetail();
}

function audioSettingsState() {
  if (!shellState.settings.audio) {
    shellState.settings.audio = {
      sessions: null,
      selectedProviderId: "openai-realtime",
      statusMessage: ""
    };
  }
  return shellState.settings.audio;
}

function audioSettingsHtml(values) {
  const state = audioSettingsState();
  const resolved = audioResolvedSettings(values);
  const providers = audioProviderCatalog(values);
  const selectedProvider = providers.find(function(provider) { return provider.id === resolved.provider; }) || providers[0];
  return "<form class='settings-detail-form audio-settings-form'>" +
    "<input type='hidden' name='customAudioProvidersJson' value='" + escapeAttr(values.customAudioProvidersJson || "[]") + "'>" +
    "<section class='audio-control-panel'>" +
      "<header><div><h4>Audio defaults</h4><p>Provider, model, and voice used when starting audio sessions.</p></div>" +
        "<button class='settings-secondary-button' type='button' data-audio-start-session><i class='fa-solid fa-play' aria-hidden='true'></i> Start session</button></header>" +
      "<div class='audio-provider-grid'>" + providers.map(function(provider) { return audioProviderCardHtml(provider, resolved.provider); }).join("") + "</div>" +
      "<div class='audio-settings-grid'>" +
        audioFieldHtml("Provider", "<select name='audioProvider' data-audio-provider>" + audioOptionsHtml(providers.map(function(provider) { return [provider.id, provider.label]; }), resolved.provider) + "</select>") +
        audioFieldHtml("Model", "<input name='audioModel' data-audio-model value='" + escapeAttr(resolved.model) + "' list='audio-model-options' required>") +
        "<datalist id='audio-model-options'>" + audioDatalistOptions(selectedProvider.models, resolved.model) + "</datalist>" +
        audioFieldHtml("Voice", "<select name='audioVoice' data-audio-voice>" + audioOptionsHtml(selectedProvider.voices.map(function(voice) { return [voice, voice]; }), resolved.voice) + "</select>") +
        audioFieldHtml("Language", "<input name='dictationLanguage' value='" + escapeAttr(resolved.language) + "'>") +
        audioFieldHtml("Session type", "<select name='audioSessionMode' data-audio-session-mode>" + audioOptionsHtml([["transcription", "Transcription"], ["realtime-audio", "Live audio chat"]], resolved.mode) + "</select>") +
        audioFieldHtml("Conversation", "<select name='audioConversationId' data-audio-conversation-id>" + audioConversationOptionsHtml(values.audioConversationId || "") + "</select>") +
      "</div>" +
    "</section>" +
    "<section class='audio-usage-panel'>" +
      "<header><div><h4>Where audio is used</h4><p>Live audio uses dedicated audio sessions; project coordinator chats stay text-first.</p></div></header>" +
      "<div class='audio-usage-grid'>" +
        audioToggleHtml("audioUseTts", "Text to speech", values.audioUseTts !== false) +
        audioToggleHtml("audioUseStt", "Speech to text", values.audioUseStt !== false) +
        audioToggleHtml("audioUseLiveConversation", "Live audio chat", values.audioUseLiveConversation === true) +
        audioToggleHtml("autoTranscribe", "Auto transcribe", values.autoTranscribe !== false) +
      "</div>" +
    "</section>" +
    "<section class='audio-provider-builder'>" +
      "<header><div><h4>Add provider</h4><p>Register provider defaults for audio sessions.</p></div><button class='settings-secondary-button' type='button' data-audio-add-provider><i class='fa-solid fa-plus' aria-hidden='true'></i> Add provider</button></header>" +
      "<div class='audio-settings-grid'>" +
        audioFieldHtml("Provider id", "<input name='newAudioProviderId' data-audio-new-provider-id placeholder='provider-id'>") +
        audioFieldHtml("Label", "<input name='newAudioProviderLabel' data-audio-new-provider-label placeholder='Provider label'>") +
        audioFieldHtml("Default model", "<input name='newAudioProviderModel' data-audio-new-provider-model placeholder='model-name'>") +
        audioFieldHtml("Voices", "<input name='newAudioProviderVoices' data-audio-new-provider-voices placeholder='voice-a, voice-b'>") +
      "</div>" +
    "</section>" +
    audioSessionListHtml(state) +
  "</form>";
}

function audioResolvedSettings(values) {
  const providers = audioProviderCatalog(values);
  const provider = values.audioProvider || "openai-realtime";
  const selected = providers.find(function(item) { return item.id === provider; }) || providers[0];
  return {
    provider: selected.id,
    model: values.audioModel || selected.models[0] || "",
    voice: values.audioVoice || selected.voices[0] || "",
    language: values.dictationLanguage || navigator.language || "en-US",
    mode: values.audioSessionMode || "transcription"
  };
}

function audioProviderCatalog(values) {
  const builtins = [
    { id: "openai-realtime", label: "OpenAI Realtime", models: ["gpt-realtime", "gpt-4o-realtime-preview"], voices: ["alloy", "ash", "ballad", "coral", "echo", "sage", "shimmer", "verse"] },
    { id: "google-gemini", label: "Google Gemini", models: ["gemini-2.5-flash-native-audio", "gemini-live-2.5-flash-preview"], voices: ["Puck", "Charon", "Kore", "Fenrir", "Aoede"] },
    { id: "whisper", label: "Whisper", models: ["whisper-1", "gpt-4o-mini-transcribe"], voices: ["none"] },
    { id: "local", label: "Local", models: ["whisper.cpp/local", "system-speech"], voices: ["system-default"] }
  ];
  return builtins.concat(parseCustomAudioProviders(values.customAudioProvidersJson));
}

function parseCustomAudioProviders(json) {
  try {
    const parsed = JSON.parse(json || "[]");
    return Array.isArray(parsed)
      ? parsed.filter(function(item) { return item && item.id && item.label; }).map(function(item) {
          return {
            id: String(item.id),
            label: String(item.label),
            models: Array.isArray(item.models) && item.models.length ? item.models.map(String) : [String(item.model || "default")],
            voices: Array.isArray(item.voices) && item.voices.length ? item.voices.map(String) : ["default"]
          };
        })
      : [];
  } catch (error) {
    return [];
  }
}

function audioProviderCardHtml(provider, selectedId) {
  return "<button class='audio-provider-card" + (provider.id === selectedId ? " selected" : "") + "' type='button' data-audio-provider-select='" + escapeAttr(provider.id) + "'>" +
    "<span>" + audioProviderIconHtml(provider.id) + "</span>" +
    "<b>" + escapeHtml(provider.label) + "</b>" +
    "<small>" + escapeHtml(provider.models[0] || "model") + " · " + escapeHtml(provider.voices[0] || "voice") + "</small>" +
  "</button>";
}

function audioProviderIconHtml(providerId) {
  if (providerId === "google-gemini") return "<img src='/assets/audio/google-gemini.svg' alt='' aria-hidden='true'>";
  if (providerId === "whisper" || providerId === "openai-realtime") return "<img src='/assets/audio/openai-whisper.svg' alt='' aria-hidden='true'>";
  return "<i class='" + escapeAttr(providerId === "local" ? "fa-solid fa-computer" : "fa-solid fa-microphone-lines") + "' aria-hidden='true'></i>";
}

function audioSessionListHtml(state) {
  const sessions = Array.isArray(state.sessions) ? state.sessions : [];
  return "<section class='audio-sessions-panel'>" +
    "<header><div><h4>Audio sessions</h4><p>Recent transcription and live audio session state.</p></div>" +
      "<button class='settings-secondary-button' type='button' data-audio-refresh><i class='fa-solid fa-rotate' aria-hidden='true'></i> Refresh</button></header>" +
    (state.statusMessage ? "<div class='audio-status-message'>" + escapeHtml(state.statusMessage) + "</div>" : "") +
    (sessions.length ? "<div class='audio-session-list'>" + sessions.map(audioSessionCardHtml).join("") + "</div>" : "<div class='audio-empty'><i class='fa-solid fa-microphone-lines' aria-hidden='true'></i><h4>No audio sessions</h4><p>Start a transcription or live audio chat session.</p></div>") +
  "</section>";
}

function audioSessionCardHtml(session) {
  const active = session.status === "created" || session.status === "active";
  return "<article class='audio-session-card " + escapeAttr(session.status || "") + "'>" +
    "<div><b>" + escapeHtml(session.provider || "audio") + "</b><small>" + escapeHtml([session.model || "", session.voice || "no voice", session.mode || "", compactDateTime(session.updatedAt)].filter(Boolean).join(" · ")) + "</small></div>" +
    "<span class='notification-summary-pill " + escapeAttr(session.status === "failed" ? "danger" : active ? "ready" : "") + "'>" + escapeHtml(session.status || "unknown") + "</span>" +
    (active ? "<button class='quiet-button' type='button' data-audio-end-session='" + escapeAttr(session.id || "") + "'>End</button>" : "") +
  "</article>";
}

function audioToggleHtml(name, label, checked) {
  return "<label class='audio-toggle-row'><span>" + escapeHtml(label) + "</span><input type='checkbox' name='" + escapeAttr(name) + "'" + (checked ? " checked" : "") + "></label>";
}

function audioFieldHtml(label, controlHtml) {
  return "<label class='audio-field'><span>" + escapeHtml(label) + "</span>" + controlHtml + "</label>";
}

function audioOptionsHtml(options, selected) {
  return options.map(function(option) {
    const value = Array.isArray(option) ? option[0] : option;
    const label = Array.isArray(option) ? option[1] : option;
    return "<option value='" + escapeAttr(value) + "'" + (String(value) === String(selected) ? " selected" : "") + ">" + escapeHtml(label) + "</option>";
  }).join("");
}

function audioDatalistOptions(options, selected) {
  const values = selected && options.indexOf(selected) < 0 ? [selected].concat(options) : options;
  return values.map(function(value) { return "<option value='" + escapeAttr(value) + "'></option>"; }).join("");
}

function audioConversationOptionsHtml(selectedId) {
  return "<option value=''>Standalone audio chat</option>" + (shellState.conversations || []).map(function(item) {
    return "<option value='" + escapeAttr(item.id) + "'" + (item.id === selectedId ? " selected" : "") + ">" + escapeHtml(item.title || item.id) + "</option>";
  }).join("");
}

function updateAudioProviderDefaults(providerId) {
  const form = document.querySelector(".audio-settings-form");
  if (!form) return;
  const values = shellState.settings.draft || settingsValuesForCard("voice");
  const provider = audioProviderCatalog(values).find(function(item) { return item.id === providerId; });
  if (!provider) return;
  const providerInput = form.elements.audioProvider;
  const modelInput = form.elements.audioModel;
  const voiceInput = form.elements.audioVoice;
  if (providerInput) providerInput.value = provider.id;
  if (modelInput) modelInput.value = provider.models[0] || "";
  if (voiceInput) {
    voiceInput.innerHTML = audioOptionsHtml(provider.voices.map(function(voice) { return [voice, voice]; }), provider.voices[0] || "");
    voiceInput.value = provider.voices[0] || "";
  }
  updateSettingsDraftFromForm();
  renderSettingsDetail();
}

function addAudioProviderFromSettings() {
  const form = document.querySelector(".audio-settings-form");
  if (!form) return;
  const id = String(form.elements.newAudioProviderId ? form.elements.newAudioProviderId.value : "").trim();
  const label = String(form.elements.newAudioProviderLabel ? form.elements.newAudioProviderLabel.value : "").trim();
  const model = String(form.elements.newAudioProviderModel ? form.elements.newAudioProviderModel.value : "").trim();
  const voices = String(form.elements.newAudioProviderVoices ? form.elements.newAudioProviderVoices.value : "").split(",").map(function(item) { return item.trim(); }).filter(Boolean);
  if (!id || !label || !model) {
    audioSettingsState().statusMessage = "Provider id, label, and model are required.";
    renderSettingsDetail();
    return;
  }
  const hidden = form.elements.customAudioProvidersJson;
  const current = parseCustomAudioProviders(hidden ? hidden.value : "[]").filter(function(item) { return item.id !== id; });
  current.push({ id, label, models: [model], voices: voices.length ? voices : ["default"] });
  if (hidden) hidden.value = JSON.stringify(current);
  updateSettingsDraftFromForm();
  audioSettingsState().statusMessage = "Provider added. Save settings to keep it.";
  renderSettingsDetail();
}

async function startAudioSessionFromSettings() {
  const form = document.querySelector(".audio-settings-form");
  if (!form) return;
  updateSettingsDraftFromForm();
  const values = shellState.settings.draft || settingsValuesForCard("voice");
  if (!values.audioProvider || !values.audioModel) {
    audioSettingsState().statusMessage = "Audio provider and model are required.";
    renderSettingsDetail();
    return;
  }
  audioSettingsState().statusMessage = "Starting audio session...";
  renderSettingsDetail();
  try {
    await shellRequest("/audio-sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        conversationId: values.audioConversationId || undefined,
        mode: values.audioSessionMode || "transcription",
        provider: values.audioProvider,
        model: values.audioModel,
        voice: values.audioVoice || undefined
      })
    });
    audioSettingsState().statusMessage = "Audio session started.";
    await initializeAudioSettings(true);
  } catch (error) {
    audioSettingsState().statusMessage = error.message || "Unable to start audio session.";
    renderSettingsDetail();
  }
}

async function endAudioSessionFromSettings(sessionId) {
  if (!sessionId) return;
  audioSettingsState().statusMessage = "Ending audio session...";
  renderSettingsDetail();
  try {
    await shellRequest("/audio-sessions/" + encodeURIComponent(sessionId) + "/end", { method: "POST" });
    audioSettingsState().statusMessage = "Audio session ended.";
    await initializeAudioSettings(true);
  } catch (error) {
    audioSettingsState().statusMessage = error.message || "Unable to end audio session.";
    renderSettingsDetail();
  }
}
`;
