export const SHELL_AGENT_OVERLAYS_JS = `
async function openAgentSettingsOverlay(sessionId) {
  if (!sessionId) {
    return;
  }
  const details = shellState.taskSessionDetailsById[sessionId] || await shellRequest("/task-sessions/" + encodeURIComponent(sessionId));
  shellState.taskSessionDetailsById[sessionId] = details;
  const workspace = findWorkspaceForTaskSession(sessionId);
  await ensureAgentSettingsCatalogs();
  const overlay = ensureAgentSettingsOverlay();
  overlay.innerHTML = agentSettingsOverlayHtml(details, workspace);
  overlay.hidden = false;
  const form = overlay.querySelector(".profile-settings-form");
  if (form) {
    const provider = form.querySelector("select[name='provider']");
    const model = form.dataset.model || "";
    await fillModelSelect(form, provider ? provider.value : "", model);
  }
}

function closeAgentSettingsOverlay() {
  const overlay = document.getElementById("agent-settings-overlay");
  if (overlay) {
    overlay.hidden = true;
    overlay.innerHTML = "";
  }
}

function ensureAgentSettingsOverlay() {
  let overlay = document.getElementById("agent-settings-overlay");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "agent-settings-overlay";
    overlay.className = "settings-overlay";
    overlay.hidden = true;
    document.body.appendChild(overlay);
  }
  return overlay;
}

async function openAgentChatOverlay(sessionId) {
  if (!sessionId) {
    return;
  }
  shellState.agentChat.sessionId = sessionId;
  shellState.agentChat.readOnly = false;
  const overlay = ensureAgentChatOverlay();
  overlay.hidden = false;
  overlay.innerHTML = "<div class='agent-chat-dialog'><div class='settings-dialog-head' data-agent-chat-drag-handle><div><p>Agent chat</p><h3>Loading agent session</h3><span>" + escapeHtml(sessionId) + "</span></div><button class='panel-icon' type='button' data-agent-chat-close='true' aria-label='Close agent chat'>&times;</button></div><div class='agent-chat-body'><p class='muted'>Loading...</p></div></div>";
  await refreshAgentChatOverlay(true);
}

async function openAgentSessionDetailsOverlay(sessionId) {
  if (!sessionId) {
    return;
  }
  shellState.agentChat.sessionId = sessionId;
  shellState.agentChat.readOnly = true;
  shellState.agentChat.draft = "";
  stopAgentChatRecognition();
  const overlay = ensureAgentChatOverlay();
  overlay.hidden = false;
  overlay.innerHTML = "<div class='agent-chat-dialog'><div class='settings-dialog-head' data-agent-chat-drag-handle><div><p>Session details</p><h3>Loading agent session</h3><span>" + escapeHtml(sessionId) + "</span></div><button class='panel-icon' type='button' data-agent-chat-close='true' aria-label='Close session details'>&times;</button></div><div class='agent-chat-body'><p class='muted'>Loading...</p></div></div>";
  await refreshAgentChatOverlay(true);
}

async function refreshAgentChatOverlay(forceScroll) {
  const sessionId = shellState.agentChat.sessionId;
  if (!sessionId) {
    return;
  }
  const overlay = document.getElementById("agent-chat-overlay");
  if (!overlay || overlay.hidden) {
    return;
  }
  try {
    const details = await shellRequest("/task-sessions/" + encodeURIComponent(sessionId));
    shellState.taskSessionDetailsById[sessionId] = details;
    const previousMessages = overlay.querySelector(".agent-chat-messages");
    if (isAgentChatSelectionProtected(previousMessages)) {
      shellState.agentChat.pendingLatest = true;
      updateAgentChatJumpLatest(true);
      return;
    }
    const scrollSnapshot = forceScroll
      ? { stickToBottom: true, distanceFromBottom: 0 }
      : captureScrollableSnapshot(previousMessages);
    const previousRenderKey = shellState.agentChat.lastRenderedEventKey;
    const nextRenderKey = agentChatDetailsRenderKey(details);
    const focusedTextarea = overlay.querySelector(".agent-chat-form textarea[name='instruction']:focus");
    const textareaSelection = focusedTextarea
      ? {
          start: focusedTextarea.selectionStart,
          end: focusedTextarea.selectionEnd
        }
      : null;
    overlay.innerHTML = agentChatOverlayHtml(details);
    const body = overlay.querySelector(".agent-chat-messages");
    if (body) {
      body.addEventListener("scroll", handleAgentChatScroll);
    }
    restoreScrollableSnapshot(body, scrollSnapshot);
    shellState.agentChat.lastRenderedEventKey = nextRenderKey;
    shellState.agentChat.pendingLatest = nextRenderKey !== previousRenderKey && !scrollSnapshot.stickToBottom;
    updateAgentChatJumpLatest(shellState.agentChat.pendingLatest || !isScrollableNearBottom(body));
    if (textareaSelection) {
      const nextTextarea = overlay.querySelector(".agent-chat-form textarea[name='instruction']");
      if (nextTextarea) {
        nextTextarea.focus({ preventScroll: true });
        nextTextarea.selectionStart = textareaSelection.start;
        nextTextarea.selectionEnd = textareaSelection.end;
      }
    }
  } catch (error) {
    overlay.innerHTML = "<div class='agent-chat-dialog'><div class='settings-dialog-head' data-agent-chat-drag-handle><div><p>Agent chat</p><h3>Unable to load session</h3><span>" + escapeHtml(sessionId) + "</span></div><button class='panel-icon' type='button' data-agent-chat-close='true' aria-label='Close agent chat'>&times;</button></div><div class='settings-error'>" + escapeHtml(error.message || "Agent session load failed.") + "</div></div>";
  }
}

function closeAgentChatOverlay() {
  shellState.agentChat.sessionId = "";
  shellState.agentChat.draft = "";
  shellState.agentChat.readOnly = false;
  stopAgentChatRecognition();
  const overlay = document.getElementById("agent-chat-overlay");
  if (overlay) {
    overlay.hidden = true;
    overlay.innerHTML = "";
  }
}

function ensureAgentChatOverlay() {
  let overlay = document.getElementById("agent-chat-overlay");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "agent-chat-overlay";
    overlay.className = "agent-chat-overlay";
    overlay.hidden = true;
    document.body.appendChild(overlay);
  }
  return overlay;
}

function agentChatOverlayHtml(details) {
  const session = details.session || {};
  const role = titleCase(session.role || "agent");
  const readOnly = Boolean(shellState.agentChat.readOnly);
  const canChat = !readOnly && canOpenAgentChatSession(session);
  const isRunning = session.status === "running";
  const isStopping = shellState.agentChat.stoppingSessionIds.has(session.id || "");
  const status = session.status || "unknown";
  const modelLabel = assignedSessionModelLabel(details, findWorkspaceForTaskSession(session.id || ""));
  const currentTail = currentSessionLiveTail(details);
  const messages = agentChatMessagesHtml(details);
  const block = agentChatBlockerHtml(details);
  const draft = agentChatDraftForSession(session.id || "");
  const queued = readOnly ? "" : agentChatQueueHtml(session.id || "");
  const form = readOnly
    ? ""
    : canChat
    ? queued + "<form class='agent-chat-form' data-session-id='" + escapeAttr(session.id || "") + "' data-run-id='" + escapeAttr(session.runId || "") + "' data-running='" + escapeAttr(isRunning ? "true" : "false") + "' data-stopping='" + escapeAttr(isStopping ? "true" : "false") + "'><textarea name='instruction' rows='3' placeholder='Queue steering guidance for this agent'>" + escapeHtml(draft) + "</textarea><div><button class='agent-chat-mic' type='button' data-agent-chat-mic='true' data-session-id='" + escapeAttr(session.id || "") + "' title='Dictate steering guidance' aria-label='Dictate steering guidance'>◌</button><button class='agent-chat-primary' type='button' data-agent-chat-primary='true' data-session-id='" + escapeAttr(session.id || "") + "' data-run-id='" + escapeAttr(session.runId || "") + "' data-running='" + escapeAttr(isRunning ? "true" : "false") + "' data-stopping='" + escapeAttr(isStopping ? "true" : "false") + "' title='" + escapeAttr(draft.trim() ? "Queue message" : isStopping ? "Stopping agent" : isRunning ? "Stop agent" : "Type guidance to queue") + "'>" + (draft.trim() ? "↑" : isStopping ? "…" : "■") + "</button></div></form>"
    : "<div class='agent-chat-closed'>This worker has completed; use the side panel to inspect its output.</div>";
  const headerLabel = readOnly ? "Session details" : "Agent steering";
  const closeLabel = readOnly ? "Close session details" : "Close agent steering";
  return "<div class='agent-chat-dialog'>" +
    "<div class='settings-dialog-head' data-agent-chat-drag-handle><div><p>" + escapeHtml(headerLabel) + "</p><h3>" + escapeHtml(role) + "</h3><span>" + escapeHtml([status, modelLabel, session.id].filter(Boolean).join(" · ")) + "</span></div><button class='panel-icon' type='button' data-agent-chat-close='true' aria-label='" + escapeAttr(closeLabel) + "'>&times;</button></div>" +
    "<div class='agent-chat-context'>" +
      "<strong>" + escapeHtml(currentSessionAction(details)) + "</strong>" +
      (currentTail ? "<span>" + escapeHtml(currentTail) + "</span>" : "") +
    "</div>" +
    block +
    "<div class='agent-chat-messages' aria-live='polite'>" + messages + "</div>" +
    "<button class='scroll-latest-button agent-chat-jump-latest' type='button' data-agent-chat-jump-latest='true' hidden aria-label='Jump to latest agent event' title='Jump to latest'>↓</button>" +
    form +
  "</div>";
}

function agentChatDetailsRenderKey(details) {
  const session = details.session || {};
  const events = Array.isArray(details.eventStream) ? details.eventStream : [];
  const last = events[events.length - 1] || {};
  return [session.id || "", session.status || "", events.length, last.id || "", last.type || "", last.timestamp || "", JSON.stringify(last.payload || {}).length].join(":");
}

function canOpenAgentChatSession(session) {
  const status = session && session.status ? session.status : "";
  return status === "running" || status === "blocked";
}

function agentChatDraftForSession(sessionId) {
  return shellState.agentChat.sessionId === sessionId ? shellState.agentChat.draft || "" : "";
}

function agentChatQueueForSession(sessionId) {
  return (shellState.agentChat.queue || []).filter(function(item) {
    return item.sessionId === sessionId;
  });
}

function agentChatQueueHtml(sessionId) {
  const queue = agentChatQueueForSession(sessionId);
  if (queue.length === 0) {
    return "";
  }
  return "<div class='chat-queue-tray agent-chat-queue' aria-label='Queued steering messages'>" +
    queue.map(function(item) {
      return "<div class='chat-queue-item agent-chat-queue-item'>" +
        "<span title='" + escapeAttr(item.text || "") + "'>" + escapeHtml(item.text || "Queued guidance") + "</span>" +
        "<button type='button' data-agent-chat-steer-id='" + escapeAttr(item.id) + "' title='Steer this message now' aria-label='Steer this message now'>↳</button>" +
        "<button type='button' data-agent-chat-delete-id='" + escapeAttr(item.id) + "' title='Delete queued message' aria-label='Delete queued message'>×</button>" +
      "</div>";
    }).join("") +
  "</div>";
}

function agentChatBlockerHtml(details) {
  const session = details.session || {};
  const blocker = details.dispatch && details.dispatch.blocker ? details.dispatch.blocker : "";
  if (session.status !== "blocked" && session.status !== "failed") {
    return "";
  }
  const label = session.status === "failed" ? "Failure" : "Blocked";
  const detail = blocker || currentSessionLiveTail(details) || session.summary || "Inspect the event stream and add guidance if the next attempt should change course.";
  return "<div class='agent-chat-blocker'><strong>" + escapeHtml(label) + "</strong><span>" + escapeHtml(detail) + "</span></div>";
}

function agentChatMessagesHtml(details) {
  const events = Array.isArray(details.eventStream) ? details.eventStream.slice(-80) : [];
  const messages = events.map(agentChatEventHtml).filter(Boolean);
  if (messages.length === 0) {
    return "<article class='agent-chat-message system'><span>No live events have been recorded for this agent yet.</span></article>";
  }
  return messages.join("");
}

function agentChatEventHtml(event) {
  const payload = event && event.payload ? event.payload : {};
  const timestamp = event && event.timestamp ? formatTimeOfDay(event.timestamp) : "";
  const type = event && event.type ? event.type : "event";
  let tone = "system";
  let content = "";
  if (type === "model.output" && typeof payload.text === "string") {
    tone = "agent";
    content = payload.text;
  } else if (type === "guidance.added") {
    tone = "user";
    content = payload.instruction || "Guidance added.";
  } else if (type === "guidance.consumed") {
    tone = "system";
    content = "Guidance consumed: " + String(payload.instruction || payload.steeringEventId || "");
  } else if (type === "tool.called") {
    content = toolUseActivityLabel({ tool: payload.tool, target: payload.target, status: "running", actionType: payload.actionType, detail: payload.detail });
  } else if (type === "tool.completed") {
    content = toolUseActivityLabel({ tool: payload.tool, target: payload.target, status: "completed", actionType: payload.actionType, detail: payload.detail });
  } else if (type === "tool.blocked") {
    tone = "blocked";
    content = "Waiting for approval: " + String(payload.reason || payload.tool || "blocked tool");
  } else if (type === "tool.failed") {
    const toolUse = { tool: payload.tool, target: payload.target, status: "failed", actionType: payload.actionType, detail: payload.detail || payload.error };
    tone = isNonBlockingMissingToolUse(toolUse) ? "system" : "blocked";
    content = toolUseActivityLabel(toolUse);
  } else if (type === "model.called") {
    content = userFacingAgentModelActivity(payload);
  } else if (type === "model.completed") {
    content = "Model completed: " + String(payload.summary || payload.promptKind || "response ready");
  } else if (type === "model.failed") {
    tone = "blocked";
    content = "Model failed: " + String(payload.error || payload.summary || "request failed");
  } else if (type === "task_session.started") {
    content = "Started this agent session.";
  } else if (type === "task_session.completed") {
    content = "Completed: " + String(payload.summary || "session finished");
  } else if (type === "task_session.failed") {
    tone = "blocked";
    content = "Failed: " + String(payload.summary || "session failed");
  }
  if (!String(content || "").trim()) {
    return "";
  }
  return "<article class='agent-chat-message " + escapeAttr(tone) + "'>" +
    "<span>" + escapeHtml(timestamp || type) + "</span>" +
    "<p>" + escapeHtml(content) + "</p>" +
  "</article>";
}

function userFacingAgentModelActivity(payload) {
  const promptKind = String(payload && payload.promptKind || "").toLowerCase();
  if (promptKind.indexOf("plan") >= 0) {
    return "Planning work";
  }
  if (promptKind.indexOf("inspect") >= 0 || promptKind.indexOf("review") >= 0) {
    return "Reviewing changes";
  }
  if (promptKind.indexOf("verify") >= 0 || promptKind.indexOf("validation") >= 0) {
    return "Checking changes";
  }
  if (promptKind.indexOf("coding") >= 0 || promptKind.indexOf("implementation") >= 0) {
    return "Drafting code changes";
  }
  return "Waiting on model response";
}

function queueAgentChatDraft(form) {
  const sessionId = form.dataset.sessionId || shellState.agentChat.sessionId;
  const textarea = form.querySelector("textarea[name='instruction']");
  const text = textarea ? String(textarea.value || "").trim() : "";
  if (!sessionId || !text) {
    return;
  }
  shellState.agentChat.queue.push({
    id: "steer_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8),
    sessionId,
    text,
    createdAt: new Date().toISOString()
  });
  shellState.agentChat.queue = shellState.agentChat.queue.slice(-8);
  shellState.agentChat.draft = "";
  if (textarea) {
    textarea.value = "";
  }
  rerenderAgentChatOverlayFromCache();
}

async function handleAgentChatPrimary(button) {
  const form = button.closest(".agent-chat-form");
  const textarea = form ? form.querySelector("textarea[name='instruction']") : null;
  const draft = textarea ? String(textarea.value || "").trim() : "";
  if (draft) {
    queueAgentChatDraft(form);
    return;
  }
  if (button.dataset.running === "true" && button.dataset.sessionId) {
    await stopAgentChatSession(button.dataset.sessionId);
  }
}

async function stopAgentChatSession(sessionId) {
  shellState.agentChat.stoppingSessionIds.add(sessionId);
  rerenderAgentChatOverlayFromCache();
  try {
    await shellRequest("/task-sessions/" + encodeURIComponent(sessionId) + "/stop", {
      method: "POST"
    });
    await refreshShellState();
    await refreshAgentChatOverlay(false);
  } finally {
    shellState.agentChat.stoppingSessionIds.delete(sessionId);
    rerenderAgentChatOverlayFromCache();
  }
}

async function steerQueuedAgentChatMessage(messageId) {
  const item = (shellState.agentChat.queue || []).find(function(candidate) {
    return candidate.id === messageId;
  });
  if (!item) {
    return;
  }
  try {
    const details = await shellRequest("/task-sessions/" + encodeURIComponent(item.sessionId) + "/guidance", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ instruction: item.text, source: "user" })
    });
    shellState.agentChat.queue = shellState.agentChat.queue.filter(function(candidate) {
      return candidate.id !== messageId;
    });
    shellState.taskSessionDetailsById[item.sessionId] = details;
    shellState.agentChat.sessionId = item.sessionId;
    shellState.agentChat.draft = "";
    rerenderAgentChatOverlayFromCache();
    await refreshShellState();
  } catch (error) {
    showAgentChatError(error.message || "Unable to steer queued message.");
  }
}

function deleteQueuedAgentChatMessage(messageId) {
  shellState.agentChat.queue = shellState.agentChat.queue.filter(function(candidate) {
    return candidate.id !== messageId;
  });
  rerenderAgentChatOverlayFromCache();
}

function rerenderAgentChatOverlayFromCache() {
  const sessionId = shellState.agentChat.sessionId;
  const details = shellState.taskSessionDetailsById[sessionId];
  const overlay = document.getElementById("agent-chat-overlay");
  if (!details || !overlay || overlay.hidden) {
    return;
  }
  overlay.innerHTML = agentChatOverlayHtml(details);
  const body = overlay.querySelector(".agent-chat-messages");
  if (body) {
    body.addEventListener("scroll", handleAgentChatScroll);
  }
  updateAgentChatJumpLatest(false);
  const textarea = overlay.querySelector(".agent-chat-form textarea[name='instruction']");
  if (textarea) {
    textarea.focus();
    textarea.selectionStart = textarea.value.length;
    textarea.selectionEnd = textarea.value.length;
  }
}

function showAgentChatError(message) {
  const overlay = document.getElementById("agent-chat-overlay");
  const dialog = overlay ? overlay.querySelector(".agent-chat-dialog") : null;
  if (dialog) {
    dialog.insertAdjacentHTML("afterbegin", "<div class='settings-error'>" + escapeHtml(message) + "</div>");
  } else {
    renderSystemMessage(message);
  }
}

function updateAgentChatComposerState(form) {
  const textarea = form.querySelector("textarea[name='instruction']");
  const button = form.querySelector("[data-agent-chat-primary]");
  if (!button) {
    return;
  }
  const hasDraft = textarea && String(textarea.value || "").trim().length > 0;
  const isRunning = button.dataset.running === "true";
  const isStopping = button.dataset.stopping === "true";
  button.textContent = hasDraft ? "↑" : isStopping ? "…" : "■";
  button.title = hasDraft ? "Queue message" : isStopping ? "Stopping agent" : isRunning ? "Stop agent" : "Type guidance to queue";
  button.classList.toggle("ready", Boolean(hasDraft));
  button.disabled = (!hasDraft && !isRunning) || isStopping;
}

function toggleAgentChatDictation(sessionId) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition || !sessionId) {
    return;
  }
  if (shellState.agentChat.recognition) {
    stopAgentChatRecognition();
    return;
  }
  const recognition = new SpeechRecognition();
  shellState.agentChat.recognition = recognition;
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.onresult = function(event) {
    const text = Array.from(event.results).map(function(result) {
      return result[0] ? result[0].transcript : "";
    }).join(" ").trim();
    const overlay = document.getElementById("agent-chat-overlay");
    const textarea = overlay ? overlay.querySelector(".agent-chat-form textarea[name='instruction']") : null;
    if (textarea && text) {
      textarea.value = mergeDictationText(shellState.agentChat.draft || "", text);
      shellState.agentChat.draft = textarea.value;
      const form = textarea.closest(".agent-chat-form");
      if (form) {
        updateAgentChatComposerState(form);
      }
    }
  };
  recognition.onend = function() {
    shellState.agentChat.recognition = null;
  };
  recognition.start();
}

function stopAgentChatRecognition() {
  if (shellState.agentChat.recognition) {
    shellState.agentChat.recognition.stop();
    shellState.agentChat.recognition = null;
  }
}

async function submitAgentChatGuidance(form) {
  const sessionId = form.dataset.sessionId || shellState.agentChat.sessionId;
  const textarea = form.querySelector("textarea[name='instruction']");
  const instruction = textarea ? String(textarea.value || "").trim() : "";
  const submit = form.querySelector("button[type='submit']");
  if (!sessionId || !instruction) {
    return;
  }
  if (submit) {
    submit.disabled = true;
    submit.textContent = "Sending...";
  }
  try {
    const details = await shellRequest("/task-sessions/" + encodeURIComponent(sessionId) + "/guidance", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ instruction, source: "user" })
    });
    shellState.taskSessionDetailsById[sessionId] = details;
    if (textarea) {
      textarea.value = "";
    }
    const overlay = document.getElementById("agent-chat-overlay");
    if (overlay && !overlay.hidden) {
      overlay.innerHTML = agentChatOverlayHtml(details);
      const body = overlay.querySelector(".agent-chat-messages");
      if (body) {
        body.addEventListener("scroll", handleAgentChatScroll);
        body.scrollTop = body.scrollHeight;
      }
      updateAgentChatJumpLatest(false);
    }
    await refreshShellState();
  } catch (error) {
    form.insertAdjacentHTML("beforebegin", "<div class='settings-error'>" + escapeHtml(error.message || "Unable to send guidance.") + "</div>");
  } finally {
    if (submit) {
      submit.disabled = false;
      submit.textContent = "Send";
    }
  }
}

function agentSettingsOverlayHtml(details, workspace) {
  const session = details.session || {};
  const profile = details.profileRegistryEntry || {};
  const role = profile.role || session.role || "agent";
  const title = titleCase(role);
  const assigned = assignedSessionModelParts(details, workspace);
  const provider = profile.provider || assigned.provider || "codex";
  const model = profile.model || assigned.model || "";
  const promptProfile = profile.promptProfile || "";
  const approvalPolicyClass = profile.approvalPolicyClass || "";
  const allowedPolicyClasses = profile.allowedPolicyClasses && profile.allowedPolicyClasses.length > 0 ? profile.allowedPolicyClasses : ["read-only"];
  const toolAllowlist = profile.toolAllowlist || [];
  const skillIds = profile.skillIds || [];
  const profileLine = profile.id
    ? profile.id + " · " + (profile.source || "profile") + (profile.workflowTemplateId ? " · " + profile.workflowTemplateId : "")
    : "No profile record found; saving creates a user profile for this role.";
  return "<div class='settings-dialog' role='dialog' aria-modal='false' aria-label='Agent settings'>" +
    "<header class='settings-dialog-head' data-settings-overlay-drag-handle>" +
      "<div><p>Agent settings</p><h3>" + escapeHtml(title) + "</h3><span>" + escapeHtml(profileLine) + "</span></div>" +
      "<button class='panel-icon' type='button' data-settings-overlay-close='true' aria-label='Close agent settings'>&times;</button>" +
    "</header>" +
    "<form class='profile-settings-form' data-session-id='" + escapeAttr(session.id || "") + "' data-profile-id='" + escapeAttr(profile.id || "") + "' data-profile-source='" + escapeAttr(profile.source || "") + "' data-role='" + escapeAttr(role) + "' data-label='" + escapeAttr(profile.label || title) + "' data-workflow-template-id='" + escapeAttr(profile.workflowTemplateId || "") + "' data-version='" + escapeAttr(profile.version || "1.0") + "' data-model='" + escapeAttr(model) + "'>" +
      settingsFieldHtml("Provider", "Provider catalog", "<select name='provider'>" + providerOptionsHtml(provider) + "</select>") +
      settingsFieldHtml("Model", "Available models for selected provider", "<select name='model'><option value='" + escapeAttr(model) + "'>" + escapeHtml(model || "Loading models") + "</option></select>") +
      settingsFieldHtml("Prompt profile", "Preset behavior for this role.", "<select name='promptProfile'>" + promptProfileOptionsHtml(promptProfile) + "</select>") +
      checklistFieldHtml("Allowed policy classes", "Runtime authority boundaries", "allowedPolicyClasses", policyClassOptions(), allowedPolicyClasses) +
      settingsFieldHtml("Approval policy class", "Approval checkpoint", "<select name='approvalPolicyClass'>" + simpleOptionsHtml([""].concat(policyClassOptions()), approvalPolicyClass, "none") + "</select>") +
      checklistFieldHtml("Skills", "Installed skill manifests", "skillIds", mergeOptionValues(skillIds, skillOptions()), skillIds) +
      checklistFieldHtml("Tools", "Registered tool allowlist tokens", "toolAllowlist", mergeOptionValues(toolAllowlist, toolOptions()), toolAllowlist, "wide") +
      "<div class='settings-actions'><button class='quiet-button' type='button' data-settings-overlay-close='true'>Cancel</button><button class='file-button settings-submit' type='submit'>Save settings</button></div>" +
    "</form>" +
  "</div>";
}

function settingsFieldHtml(label, helper, control, className) {
  return "<section class='settings-field " + escapeAttr(className || "") + "'>" +
    fieldHeadHtml(label, helper) +
    control +
  "</section>";
}

function fieldHeadHtml(label, helper) {
  return "<div class='settings-field-head'><div><span>" + escapeHtml(label) + "</span><small>" + escapeHtml(helper) + "</small></div></div>";
}

function checklistFieldHtml(label, helper, name, values, selected, className) {
  const selectedValues = selected || [];
  const selectedSet = new Set(selectedValues);
  const options = (values || []).map(normalizeChecklistOption).filter(function(option) {
    return option.value;
  });
  const optionByValue = new Map();
  options.forEach(function(option) {
    optionByValue.set(option.value, option);
  });
  const summary = checklistSummaryText(selectedValues.map(function(value) {
    const option = optionByValue.get(value);
    return option ? option.label : value;
  }));
  return "<section class='settings-field " + escapeAttr(className || "") + "'>" +
    fieldHeadHtml(label, helper) +
    "<details class='settings-checklist'><summary>" + escapeHtml(summary) + "</summary><div>" +
      options.map(function(option) {
        return "<label title='" + escapeAttr(option.description || option.label) + "'><input type='checkbox' name='" + escapeAttr(name) + "' value='" + escapeAttr(option.value) + "' data-checklist-label='" + escapeAttr(option.label) + "'" + (selectedSet.has(option.value) ? " checked" : "") + "> <span class='settings-checklist-copy'><b>" + escapeHtml(option.label) + "</b>" + (option.description ? "<small>" + escapeHtml(option.description) + "</small>" : "") + "</span></label>";
      }).join("") +
    "</div></details>" +
  "</section>";
}

function normalizeChecklistOption(option) {
  if (option && typeof option === "object") {
    const value = String(option.value || option.id || "");
    return {
      value,
      label: String(option.label || option.name || value),
      description: String(option.description || "")
    };
  }
  const value = String(option || "");
  return { value, label: value, description: "" };
}

function closeOpenSettingsChecklists(except) {
  document.querySelectorAll(".settings-checklist[open]").forEach(function(checklist) {
    if (checklist !== except) {
      checklist.removeAttribute("open");
    }
  });
}

function updateChecklistSummary(checklist) {
  const summary = checklist.querySelector("summary");
  if (!summary) {
    return;
  }
  if (checklist.classList && checklist.classList.contains("workflow-schedule-days-checklist")) {
    summary.textContent = scheduleDaysChecklistSummaryText(checklist);
    return;
  }
  const values = Array.from(checklist.querySelectorAll("input[type='checkbox']:checked")).map(function(input) {
    return input.dataset.checklistLabel || input.value;
  }).filter(Boolean);
  if (checklist.classList && checklist.classList.contains("workflow-chat-project-checklist")) {
    summary.textContent = values.length ? checklistSummaryText(values) : "Every project";
    return;
  }
  summary.textContent = checklistSummaryText(values);
}

function hydrateWorkflowScheduleDaySummaries(root) {
  const scope = root && root.querySelectorAll ? root : document;
  scope.querySelectorAll(".workflow-schedule-days-checklist").forEach(function(checklist) {
    updateChecklistSummary(checklist);
  });
}

function scheduleDaysChecklistSummaryText(checklist) {
  const orderedDays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const selected = Array.from(checklist.querySelectorAll("input[type='checkbox']:checked")).map(function(input) {
    return input.dataset.checklistLabel || input.value;
  }).filter(Boolean);
  const ordered = orderedDays.filter(function(day) {
    return selected.indexOf(day) >= 0;
  });
  if (ordered.length === orderedDays.length) {
    return "Every Day";
  }
  if (ordered.length === 0) {
    return "No days";
  }
  return ordered.join(", ");
}

function checklistSummaryText(values) {
  if (!values || values.length === 0) {
    return "None selected";
  }
  if (values.length > 3) {
    return String(values.length) + " selected";
  }
  return values.join(", ");
}

function providerOptionsHtml(selected) {
  const providers = typeof registeredModelProviders === "function"
    ? registeredModelProviders()
    : ["codex", "ollama", "opencode-zen", "opencode-go"];
  return providers.map(function(provider) {
    return "<option value='" + escapeAttr(provider) + "'" + (provider === selected ? " selected" : "") + ">" + escapeHtml(provider) + "</option>";
  }).join("");
}

async function fillModelSelect(form, provider, selectedModel) {
  const select = form.querySelector("select[name='model']");
  if (!select) {
    return;
  }
  select.innerHTML = "<option>Loading models</option>";
  if (!shellState.settingsCatalogs.modelOptionsByProvider[provider]) {
    shellState.settingsCatalogs.modelOptionsByProvider[provider] = await shellRequest("/models?provider=" + encodeURIComponent(provider)).catch(function() {
      return [];
    });
  }
  const models = shellState.settingsCatalogs.modelOptionsByProvider[provider] || [];
  const values = Array.from(new Set([selectedModel].concat(models).filter(Boolean)));
  select.innerHTML = values.length > 0
    ? values.map(function(model) {
      return "<option value='" + escapeAttr(model) + "'" + (model === selectedModel ? " selected" : "") + ">" + escapeHtml(model) + "</option>";
    }).join("")
    : "<option value='default'>default</option>";
}

function simpleOptionsHtml(values, selected, emptyLabel) {
  const selectedValues = Array.isArray(selected) ? selected : [selected].filter(Boolean);
  return values.map(function(value) {
    const label = value || emptyLabel || value;
    return "<option value='" + escapeAttr(value) + "'" + (selectedValues.includes(value) ? " selected" : "") + ">" + escapeHtml(label) + "</option>";
  }).join("");
}

function promptProfileOptionsHtml(selected) {
  const options = [
    ["", "Default - normal role behavior"],
    ["force", "Force - stricter structure"],
    ["research", "Research - evidence focused"],
    ["coding", "Coding - patches and tests"],
    ["review", "Review - risks and regressions"],
    ["coordinator", "Coordinator - planning and delegation"]
  ];
  return options.map(function(option) {
    return "<option value='" + escapeAttr(option[0]) + "'" + (option[0] === selected ? " selected" : "") + ">" + escapeHtml(option[1]) + "</option>";
  }).join("");
}

function skillOptions() {
  const skills = shellState.settingsCatalogs.skills || [];
  return skills.map(function(skill) {
    return {
      value: skill.id,
      label: titleCase(String(skill.id || "").replace(/[_-]+/g, " ")),
      description: [skill.promptProfile ? "prompt: " + skill.promptProfile : "", skill.risk && skill.risk.level ? skill.risk.level + " risk" : "", skill.description || ""].filter(Boolean).join(" · ")
    };
  }).filter(Boolean);
}

function toolOptions() {
  const capabilities = shellState.settingsCatalogs.capabilities || [];
  const tokens = [];
  capabilities.forEach(function(capability) {
    if (capability.kind === "tool" && Array.isArray(capability.toolAllowlist)) {
      capability.toolAllowlist.forEach(function(token) {
        tokens.push(token);
      });
    }
  });
  return Array.from(new Set(tokens)).sort();
}

function mergeOptionValues(primary, catalog) {
  const options = new Map();
  (catalog || []).forEach(function(option) {
    const normalized = normalizeChecklistOption(option);
    if (normalized.value) {
      options.set(normalized.value, option);
    }
  });
  (primary || []).forEach(function(value) {
    const normalized = normalizeChecklistOption(value);
    if (normalized.value && !options.has(normalized.value)) {
      options.set(normalized.value, normalized);
    }
  });
  return Array.from(options.values()).sort(function(left, right) {
    return normalizeChecklistOption(left).label.localeCompare(normalizeChecklistOption(right).label);
  });
}

function policyClassOptions() {
  return [
    "read-only",
    "write-to-workspace",
    "external-write-requires-approval",
    "repo-write-requires-approval",
    "network-device-requires-approval",
    "purchase-requires-approval",
    "trade-requires-approval",
    "tax-advice-requires-approval",
    "self-extension-requires-approval",
    "forbidden"
  ];
}

async function submitAgentProfileSettings(form) {
  const submit = form.querySelector("button[type='submit']");
  const sessionId = form.dataset.sessionId || "";
  if (submit) {
    submit.disabled = true;
    submit.textContent = "Saving...";
  }
  try {
    const data = new FormData(form);
    const targetProfileId = form.dataset.profileId || undefined;
    const profileSource = form.dataset.profileSource || "";
    const role = form.dataset.role || "agent";
    const proposedProfile = {
      id: proposedAgentProfileId(targetProfileId, profileSource, role, form.dataset.workflowTemplateId || ""),
      role,
      label: form.dataset.label || role,
      status: "active",
      version: form.dataset.version || "1.0",
      workflowTemplateId: form.dataset.workflowTemplateId || undefined,
      provider: optionalValue(data.get("provider")),
      model: optionalValue(data.get("model")),
      promptProfile: optionalValue(data.get("promptProfile")),
      toolAllowlist: selectedValues(form, "toolAllowlist"),
      approvalPolicyClass: optionalValue(data.get("approvalPolicyClass")),
      skillIds: selectedValues(form, "skillIds"),
      allowedPolicyClasses: selectedValues(form, "allowedPolicyClasses"),
      metadata: {
        editedFrom: "task-session-panel",
        editedFromTaskSessionId: sessionId
      }
    };
    if (proposedProfile.allowedPolicyClasses.length === 0) {
      proposedProfile.allowedPolicyClasses = ["read-only"];
    }
    const profile = await shellRequest("/agent-profiles/settings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        targetProfileId,
        profile: proposedProfile
      })
    });
    closeAgentSettingsOverlay();
    const details = shellState.taskSessionDetailsById[sessionId];
    if (details) {
      details.profileRegistryEntry = profile;
      renderTaskSessionPanel(details);
    }
  } catch (error) {
    const notice = form.parentElement ? form.parentElement.querySelector(".settings-error") : null;
    if (notice) {
      notice.textContent = error.message || "Unable to create profile change.";
    } else {
      form.insertAdjacentHTML("beforebegin", "<div class='settings-error'>" + escapeHtml(error.message || "Unable to create profile change.") + "</div>");
    }
  } finally {
    if (submit) {
      submit.disabled = false;
      submit.textContent = "Save settings";
    }
  }
}

function selectedValues(form, name) {
  const checkedBoxes = Array.from(form.querySelectorAll("input[type='checkbox'][name='" + name + "']:checked")).map(function(input) {
    return input.value;
  });
  if (checkedBoxes.length > 0 || form.querySelector("input[type='checkbox'][name='" + name + "']")) {
    return checkedBoxes.filter(Boolean);
  }
  return Array.from(form.querySelectorAll("[name='" + name + "'] option:checked")).map(function(option) {
    return option.value;
  }).filter(Boolean);
}

function proposedAgentProfileId(targetProfileId, source, role, workflowTemplateId) {
  if (targetProfileId && source === "user") {
    return targetProfileId;
  }
  return "profile_user_" + slug([workflowTemplateId, role].filter(Boolean).join("_") || role) + "_" + Date.now();
}

function optionalValue(value) {
  const text = String(value || "").trim();
  return text.length > 0 ? text : undefined;
}

function slug(value) {
  return String(value || "agent")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64) || "agent";
}
`;
