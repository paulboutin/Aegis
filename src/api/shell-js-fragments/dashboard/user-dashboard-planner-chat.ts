export const SHELL_USER_DASHBOARD_PLANNER_CHAT_JS = `
function userDashboardPlannerChatHtml() {
  const store = userDashboardPlannerStore();
  const messages = Array.isArray(store.chatMessages) ? store.chatMessages : [];
  const runtime = userDashboardPlannerChatRuntime();
  const draft = typeof store.chatDraft === "string" ? store.chatDraft : "";
  ensurePlannerDashboardChatModelOptions(runtime.provider);
  const statusHtml = store.chatError ? "<div class='user-dashboard-calendar-status warning'><i class='fa-solid fa-triangle-exclamation' aria-hidden='true'></i><span>" + escapeHtml(store.chatError) + "</span></div>" : "<div class='planner-chat-status-slot' aria-hidden='true'></div>";
  return "<div class='user-dashboard-planner-shell planner-chat-shell'>" +
    statusHtml +
    "<div class='planner-chat-transcript'>" + (messages.length ? messages.map(userDashboardPlannerChatMessageHtml).join("") : userDashboardEmptyHtml("Start a conversation")) + "</div>" +
    "<div class='planner-chat-composer'>" +
      "<textarea data-dashboard-planner-chat-query rows='1' placeholder='Ask about schedule' aria-label='Planner question'>" + escapeHtml(draft) + "</textarea>" +
      "<div class='planner-chat-composer-bar composer-bar'>" +
        "<button class='attach-button planner-chat-context-button' type='button' aria-label='Planner chat uses current planner context' title='Planner chat uses current planner context'>+</button>" +
        "<div class='planner-chat-runtime-controls' aria-label='Planner chat runtime controls'>" +
          "<span class='coordinator-permission-control'>" +
            "<select class='coordinator-permission-select' data-dashboard-planner-chat-runtime='access' aria-label='Planner access' title='Planner access' data-permission-tone='" + escapeAttr(runtime.access || "default") + "'>" +
              userDashboardOptionHtml("default", "Default permissions", runtime.access || "default") +
              userDashboardOptionHtml("auto", "Auto-Approval", runtime.access) +
              userDashboardOptionHtml("full", "Full Grant", runtime.access) +
            "</select><span class='coordinator-select-caret coordinator-permission-caret' aria-hidden='true'></span>" +
          "</span>" +
          "<span class='planner-chat-runtime-spacer' aria-hidden='true'></span>" +
          "<span class='coordinator-provider-control'>" +
            "<select class='coordinator-provider-select' data-dashboard-planner-chat-runtime='provider' aria-label='Planner provider' title='Planner provider'>" + providerOptionsHtml(runtime.provider || "codex") + "</select>" +
            "<span class='coordinator-select-caret' aria-hidden='true'></span>" +
          "</span>" +
          "<span class='coordinator-model-control'>" +
            "<select class='coordinator-model-select' data-dashboard-planner-chat-runtime='model' aria-label='Planner model' title='Planner model'>" + workflowModelOptionsHtml(runtime.provider || "codex", runtime.model || "") + "</select>" +
            "<span class='coordinator-select-caret coordinator-model-caret' aria-hidden='true'></span>" +
          "</span>" +
        "</div>" +
        "<div class='planner-chat-composer-actions composer-actions'>" +
          "<button class='mic-button' type='button' data-dashboard-planner-chat-dictation aria-label='Start Planner dictation' title='Start dictation'>" +
            "<svg aria-hidden='true' viewBox='0 0 24 24'><path d='M12 14a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3Z'/><path d='M19 11a7 7 0 0 1-14 0'/><path d='M12 18v3'/><path d='M8 21h8'/></svg>" +
          "</button>" +
          "<button class='send-button' type='button' data-dashboard-planner-chat-submit aria-label='Send Planner question' title='Send'" + (store.chatPending ? " disabled" : "") + ">" + escapeHtml(store.chatPending ? "..." : "\u2191") + "</button>" +
        "</div>" +
      "</div>" +
    "</div>" +
  "</div>";
}

function userDashboardPlannerChatRuntime() {
  const store = userDashboardPlannerStore();
  const runtime = store.chatRuntime || {};
  const provider = runtime.provider || shellState.coordinatorProfile && shellState.coordinatorProfile.provider || "codex";
  const fallbackAccess = typeof savedCoordinatorPermission === "function" ? savedCoordinatorPermission(shellState.coordinatorProfile) : "default";
  const access = runtime.accessCustomized === true
    ? runtime.access
    : fallbackAccess;
  return {
    access: access === "auto" || access === "full" || access === "default" ? access : fallbackAccess,
    provider,
    model: runtime.model || shellState.coordinatorProfile && shellState.coordinatorProfile.model || ""
  };
}

function userDashboardPlannerChatFiltersHtml(filters) {
  return "<div class='user-dashboard-menu-form planner-chat-filters'>" +
    "<label><span>Source</span><select data-dashboard-planner-chat-filter='source' aria-label='Chat source'>" +
      userDashboardOptionHtml("", "All sources", filters.source || "") +
      userDashboardOptionHtml("gmail", "Gmail", filters.source) +
      userDashboardOptionHtml("google-calendar", "Calendar", filters.source) +
      userDashboardOptionHtml("slack", "Slack", filters.source) +
    "</select></label>" +
    "<label><span>Item type</span><select data-dashboard-planner-chat-filter='itemType' aria-label='Chat item type'>" +
      userDashboardOptionHtml("", "All item types", filters.itemType || "") +
      userDashboardOptionHtml("task", "Tasks", filters.itemType) +
      userDashboardOptionHtml("meeting", "Meetings", filters.itemType) +
      userDashboardOptionHtml("appointment", "Appointments", filters.itemType) +
      userDashboardOptionHtml("event", "Events", filters.itemType) +
      userDashboardOptionHtml("vacation", "Time off", filters.itemType) +
      userDashboardOptionHtml("informational", "Info", filters.itemType) +
    "</select></label>" +
    "<label><span>From</span><input type='date' data-dashboard-planner-chat-filter='from' value='" + escapeAttr(filters.from || "") + "' aria-label='Chat from date'></label>" +
    "<label><span>To</span><input type='date' data-dashboard-planner-chat-filter='to' value='" + escapeAttr(filters.to || "") + "' aria-label='Chat to date'></label>" +
  "</div>";
}

function userDashboardPlannerChatMessageHtml(message) {
  const role = message.role === "assistant" ? "assistant" : "user";
  const citations = Array.isArray(message.citations) ? message.citations : [];
  return "<article class='planner-chat-message " + escapeAttr(role) + (message.pending ? " pending" : "") + "'>" +
    "<div>" +
      userDashboardPlannerChatContentHtml(message) +
      (citations.length ? "<div class='planner-chat-citations' aria-label='Planner response sources'>" + citations.map(userDashboardPlannerChatCitationHtml).join("") + "</div>" : "") +
    "</div>" +
  "</article>";
}

function userDashboardPlannerChatContentHtml(message) {
  const content = userDashboardPlannerChatDisplayContent(message && message.content || "");
  if (message && message.pending) {
    return "<div class='planner-chat-markdown markdown-body planner-chat-pending'>" + (typeof thinkingDotsHtml === "function" ? thinkingDotsHtml(content || "Searching") : escapeHtml(content || "Searching...")) + "</div>";
  }
  if (message && message.role === "assistant" && typeof renderMarkdown === "function") {
    return "<div class='planner-chat-markdown markdown-body'>" + renderMarkdown(content) + "</div>";
  }
  return "<p>" + escapeHtml(content) + "</p>";
}

function userDashboardPlannerChatDisplayContent(content) {
  return String(content || "").replace(/\\b\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{3})?Z\\b/g, function(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return value;
    }
    return date.toLocaleString([], {
      month: "short",
      day: "numeric",
      year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
      hour: "numeric",
      minute: "2-digit"
    });
  });
}

function userDashboardPlannerChatCitationHtml(citation, index) {
  return "<button type='button' data-dashboard-planner-open-artifact='" + escapeAttr(citation.artifactId || "") + "' title='" + escapeAttr(citation.title || "Open cited artifact") + "'>" +
    "<i class='" + escapeAttr(userDashboardPlannerChatSourceIcon(citation && citation.source || citation && citation.label || "")) + "' aria-hidden='true'></i>" +
    "<span>" + escapeHtml(citation.label || citation.title || ("Citation " + String(index + 1))) + "</span>" +
  "</button>";
}

function userDashboardPlannerChatSourceIcon(source) {
  const value = String(source || "").toLowerCase();
  if (value.indexOf("gmail") >= 0 || value.indexOf("email") >= 0) {
    return "fa-regular fa-envelope";
  }
  if (value.indexOf("calendar") >= 0 || value.indexOf("meeting") >= 0 || value.indexOf("appointment") >= 0) {
    return "fa-regular fa-calendar-check";
  }
  if (value.indexOf("task") >= 0 || value.indexOf("todo") >= 0) {
    return "fa-solid fa-list-check";
  }
  if (value.indexOf("note") >= 0 || value.indexOf("memory") >= 0) {
    return "fa-regular fa-note-sticky";
  }
  if (value.indexOf("slack") >= 0) {
    return "fa-brands fa-slack";
  }
  return "fa-solid fa-link";
}

function submitPlannerDashboardQuestion(button) {
  const store = userDashboardPlannerStore();
  const component = button.closest("[data-dashboard-component-id]");
  const textarea = component ? component.querySelector("[data-dashboard-planner-chat-query]") : null;
  const domQuestion = textarea ? textarea.value : "";
  const draftQuestion = typeof store.chatDraft === "string" ? store.chatDraft : "";
  const question = String(domQuestion || draftQuestion || "").trim();
  if (!question || store.chatPending) {
    return;
  }
  const filters = store.chatFilters || {};
  const messages = Array.isArray(store.chatMessages) ? store.chatMessages.slice() : [];
  messages.push({ role: "user", content: question });
  const pendingMessage = { role: "assistant", content: "Searching", pending: true };
  store.chatMessages = messages.concat([pendingMessage]);
  store.chatPending = true;
  store.chatDraft = "";
  store.chatError = "";
  if (textarea) {
    textarea.value = "";
  }
  renderUserDashboard();
  scrollPlannerDashboardChatTranscript();
  shellRequest("/planner/ask", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      messages: messages.map(function(message) {
        return { role: message.role, content: message.content };
      }).filter(function(message) {
        return message.role === "user" || message.role === "assistant";
      }),
      sources: filters.source ? [filters.source] : [],
      itemTypes: filters.itemType ? [filters.itemType] : [],
      from: filters.from || undefined,
      to: filters.to || undefined,
      k: 6
    })
  }).then(function(result) {
    store.chatMessages = messages.concat([{
      role: "assistant",
      content: result && result.answer ? result.answer : "No answer returned.",
      citations: result && Array.isArray(result.citations) ? result.citations : [],
      noContext: Boolean(result && result.metadata && result.metadata.noContext)
    }]);
  }).catch(function(error) {
    store.chatMessages = messages;
    store.chatError = error.message || "Unable to ask planner.";
  }).finally(function() {
    store.chatPending = false;
    renderUserDashboard();
    scrollPlannerDashboardChatTranscript();
  });
}

function resetPlannerDashboardChat() {
  const store = userDashboardPlannerStore();
  store.chatMessages = [];
  store.chatError = "";
  store.chatPending = false;
  store.chatDraft = "";
  renderUserDashboard();
}

function scrollPlannerDashboardChatTranscript() {
  requestAnimationFrame(function() {
    const transcript = document.querySelector("[data-dashboard-component-id] .planner-chat-transcript");
    if (transcript) {
      transcript.scrollTop = transcript.scrollHeight;
    }
  });
}

function togglePlannerDashboardChatDictation(button) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const component = button && button.closest ? button.closest("[data-dashboard-component-id]") : null;
  const input = component ? component.querySelector("[data-dashboard-planner-chat-query]") : null;
  if (!SpeechRecognition || !input) {
    renderSystemMessage("Planner dictation is not available in this browser.");
    return;
  }
  const store = userDashboardPlannerStore();
  if (store.chatRecognition) {
    store.chatRecognition.stop();
    store.chatRecognition = null;
    button.classList.remove("recording");
    button.setAttribute("aria-label", "Start Planner dictation");
    button.title = "Start dictation";
    return;
  }
  const recognition = new SpeechRecognition();
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.lang = navigator.language || "en-US";
  const baseText = input.value || "";
  recognition.onresult = function(event) {
    let transcript = "";
    for (let index = event.resultIndex; index < event.results.length; index += 1) {
      transcript += event.results[index][0] && event.results[index][0].transcript ? event.results[index][0].transcript : "";
    }
    input.value = [baseText, transcript.trim()].filter(Boolean).join(" ").trim();
  };
  recognition.onerror = function(event) {
    store.chatError = event.error ? "Planner dictation stopped: " + event.error + "." : "Planner dictation stopped.";
    renderUserDashboard();
  };
  recognition.onend = function() {
    store.chatRecognition = null;
    button.classList.remove("recording");
    button.setAttribute("aria-label", "Start Planner dictation");
    button.title = "Start dictation";
  };
  store.chatRecognition = recognition;
  button.classList.add("recording");
  button.setAttribute("aria-label", "Stop Planner dictation");
  button.title = "Stop dictation";
  recognition.start();
}

function updateUserDashboardPlannerChatRuntime(input) {
  const store = userDashboardPlannerStore();
  const field = input.dataset.dashboardPlannerChatRuntime || "";
  store.chatRuntime = store.chatRuntime || {};
  store.chatRuntime[field] = String(input.value || "");
  if (field === "access") {
    store.chatRuntime.accessCustomized = true;
  }
  if (field === "provider") {
    store.chatRuntime.model = "";
    void loadPlannerDashboardChatModels(store.chatRuntime.provider || "codex").then(function() {
      if (shellState.view === "dashboard") {
        renderUserDashboardOrDefer();
      }
    });
  }
  if (field === "access") {
    input.dataset.permissionTone = store.chatRuntime.access || "default";
    input.title = typeof coordinatorPermissionTitle === "function" ? coordinatorPermissionTitle(store.chatRuntime.access || "default") : "Planner access";
  }
  renderUserDashboard();
}

async function loadPlannerDashboardChatModels(provider) {
  shellState.settingsCatalogs.modelOptionsByProvider = shellState.settingsCatalogs.modelOptionsByProvider || {};
  if (!shellState.settingsCatalogs.modelOptionsByProvider[provider]) {
    shellState.settingsCatalogs.modelOptionsByProvider[provider] = await shellRequest("/models?provider=" + encodeURIComponent(provider)).catch(function() {
      return [];
    });
  }
  return shellState.settingsCatalogs.modelOptionsByProvider[provider] || [];
}

function ensurePlannerDashboardChatModelOptions(provider) {
  shellState.settingsCatalogs.modelOptionsByProvider = shellState.settingsCatalogs.modelOptionsByProvider || {};
  shellState.settingsCatalogs.plannerChatModelOptionsPending = shellState.settingsCatalogs.plannerChatModelOptionsPending || {};
  if (shellState.settingsCatalogs.modelOptionsByProvider[provider] || shellState.settingsCatalogs.plannerChatModelOptionsPending[provider]) {
    return;
  }
  shellState.settingsCatalogs.plannerChatModelOptionsPending[provider] = true;
  void loadPlannerDashboardChatModels(provider).finally(function() {
    shellState.settingsCatalogs.plannerChatModelOptionsPending[provider] = false;
    if (shellState.view === "dashboard") {
      renderUserDashboardOrDefer();
    }
  });
}
`;
