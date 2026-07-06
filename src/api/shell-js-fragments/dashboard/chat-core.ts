export const SHELL_CHAT_CORE_JS = `
var COORDINATOR_ATTACHMENT_MAX_BYTES = 25 * 1024 * 1024;
var SHELL_CONVERSATION_CREATE_TIMEOUT_MS = 10000;
var attachmentThumbnailUrls = new WeakMap();

async function handleChatSubmit(event) {
  event.preventDefault();
  const input = document.getElementById("chat-input");
  const submitActiveElement = document.activeElement;
  const content = input.value.trim();
  const pendingAttachments = shellState.pendingAttachments.slice();
  const messageContent = content || (pendingAttachments.length > 0 ? "Please review the attached file(s)." : "");
  if (!messageContent || shellState.sending) {
    if (!content && currentCoordinatorActivityLabel()) {
      await stopCoordinatorFromComposer();
    }
    return;
  }
  if (currentCoordinatorActivityLabel()) {
    queueCoordinatorChatMessage(messageContent, pendingAttachments);
    input.value = "";
    clearPendingAttachmentPreviews(shellState.pendingAttachments);
    shellState.pendingAttachments = [];
    renderAttachmentTray();
    autosizeInput({ target: input });
    renderChat();
    return;
  }
  await sendCoordinatorChatMessage(messageContent, pendingAttachments, submitActiveElement, {});
}

async function sendCoordinatorChatMessage(messageContent, pendingAttachments, submitActiveElement, options) {
  const input = document.getElementById("chat-input");
  const sendOptions = options || {};
  shellState.sending = true;
  clearAttachmentDropActive();
  shellState.chat.pendingOutbound = {
    id: "pending-user-" + Date.now(),
    conversationId: shellState.conversationId || "",
    content: messageContent,
    createdAt: new Date().toISOString(),
    forceScrollLatest: true,
    eventType: sendOptions.eventType || "message",
    attachments: pendingAttachments.map(function(file) {
      return {
        name: file.name,
        size: file.size
      };
    })
  };
  renderSessionList();
  document.getElementById("send-button").disabled = true;
  if (!sendOptions.preserveComposer) {
    input.value = "";
    clearPendingAttachmentPreviews(shellState.pendingAttachments);
    shellState.pendingAttachments = [];
    renderAttachmentTray();
    autosizeInput({ target: input });
  }
  renderChat();

  try {
    const conversationId = await ensureShellConversation(messageContent);
    if (shellState.chat.pendingOutbound) {
      shellState.chat.pendingOutbound.conversationId = conversationId;
      renderChat();
    }
    const uploadedAttachments = pendingAttachments.length > 0
      ? await uploadConversationAttachments(conversationId, pendingAttachments)
      : [];
    const outboundContent = researchOutboundMessageContent(messageContent);
    const createRunPreference = typeof researchMessageCreateRunPreference === "function"
      ? researchMessageCreateRunPreference(messageContent)
      : undefined;
    const workflowTemplatePreference = typeof researchMessageWorkflowTemplatePreference === "function"
      ? researchMessageWorkflowTemplatePreference(messageContent, createRunPreference)
      : undefined;
    const researchContext = typeof researchCoordinatorMessageContext === "function"
      ? researchCoordinatorMessageContext(messageContent, "chat-with-sources")
      : undefined;
    const result = await shellRequest("/coordinator/conversations/" + encodeURIComponent(conversationId) + "/messages", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        content: outboundContent,
        eventType: sendOptions.eventType || "message",
        attachmentIds: uploadedAttachments.map(function(attachment) {
          return attachment.id;
        }),
        repoPath: activeConversationProjectPath(),
        verifier: {
          command: ["node", "-e", "process.exit(0)"]
        },
        createRun: createRunPreference,
        workflowTemplateId: workflowTemplatePreference,
        worker: coordinatorWorkerOverrideForRequest(),
        researchContext,
        permissionOverride: coordinatorPermissionOverrideForRequest()
      })
    });
    shellState.chat.pendingOutbound = null;
    shellState.conversation = result.conversation;
    if (typeof rememberConversationDetails === "function") {
      rememberConversationDetails(result.conversation);
    }
    upsertConversationSession(result.conversation && result.conversation.session);
    await refreshCoordinatorTurns(conversationId);
    shellState.sending = false;
    clearPendingCoordinatorMessage();
    renderChat();
    await refreshShellState();
  } catch (error) {
    shellState.chat.pendingOutbound = null;
    shellState.sending = false;
    clearPendingCoordinatorMessage();
    renderSystemMessage(error.message || "Message failed.");
  } finally {
    renderSessionList();
    const currentSession = shellState.conversation && shellState.conversation.session
      ? shellState.conversation.session
      : findConversationSession(shellState.conversationId);
    updateChatInputPlaceholder(typeof isResearchProjectSession === "function" && isResearchProjectSession(currentSession));
    restoreComposerFocus(submitActiveElement);
    if (!currentCoordinatorActivityLabel()) {
      flushQueuedCoordinatorChatMessage();
    }
  }
}

function queueCoordinatorChatMessage(content, attachments) {
  const queue = shellState.chat.queue || [];
  queue.push({
    id: "chat_queue_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8),
    content,
    attachments: (attachments || []).slice(),
    createdAt: new Date().toISOString()
  });
  shellState.chat.queue = queue.slice(-8);
  renderChatQueueTray();
}

function renderChatQueueTray() {
  const tray = document.getElementById("chat-queue-tray");
  if (!tray) {
    return;
  }
  const queue = shellState.chat.queue || [];
  tray.hidden = queue.length === 0;
  tray.innerHTML = queue.map(function(item) {
    const attachmentLabel = item.attachments && item.attachments.length ? " · " + String(item.attachments.length) + " file" + (item.attachments.length === 1 ? "" : "s") : "";
    return "<div class='chat-queue-item'>" +
      "<span title='" + escapeAttr(item.content || "") + "'>" + escapeHtml(item.content || "Queued message") + escapeHtml(attachmentLabel) + "</span>" +
      "<button type='button' data-chat-queue-steer-id='" + escapeAttr(item.id) + "' title='Steer this message now' aria-label='Steer this message now'>↳</button>" +
      "<button type='button' data-chat-queue-delete-id='" + escapeAttr(item.id) + "' title='Delete queued message' aria-label='Delete queued message'>×</button>" +
    "</div>";
  }).join("");
}

async function steerQueuedCoordinatorChatMessage(messageId) {
  const queue = shellState.chat.queue || [];
  const index = queue.findIndex(function(item) {
    return item.id === messageId;
  });
  if (index < 0) {
    return;
  }
  const item = queue[index];
  shellState.chat.queue = queue.filter(function(candidate) {
    return candidate.id !== messageId;
  });
  renderChatQueueTray();
  await sendCoordinatorChatMessage(item.content, item.attachments || [], document.activeElement, { eventType: "guidance", preserveComposer: true });
}

function deleteQueuedCoordinatorChatMessage(messageId) {
  shellState.chat.queue = (shellState.chat.queue || []).filter(function(item) {
    return item.id !== messageId;
  });
  renderChatQueueTray();
}

function flushQueuedCoordinatorChatMessage() {
  const queue = shellState.chat.queue || [];
  if (shellState.sending || currentCoordinatorActivityLabel() || queue.length === 0) {
    return;
  }
  const next = queue[0];
  shellState.chat.queue = queue.slice(1);
  renderChatQueueTray();
  void sendCoordinatorChatMessage(next.content, next.attachments || [], document.activeElement, { eventType: "message", preserveComposer: true });
}

function handleAttachmentInput(event) {
  addPendingFiles(event.target.files || []);
  event.target.value = "";
}

function handleAttachmentDragOver(event) {
  if (event.dataTransfer && Array.from(event.dataTransfer.types || []).includes("Files")) {
    if (handleResearchSourceDragOver(event)) {
      return;
    }
    event.preventDefault();
    setAttachmentDropActive(true);
  }
}

function handleAttachmentDragLeave(event) {
  if (handleResearchSourceDragLeave(event)) {
    return;
  }
  const form = document.getElementById("chat-form");
  if (!form || !event.relatedTarget || !form.contains(event.relatedTarget)) {
    clearAttachmentDropActive();
  }
}

function setAttachmentDropActive(active) {
  const form = document.getElementById("chat-form");
  if (form) {
    form.classList.toggle("drag-active", Boolean(active));
  }
}

function clearAttachmentDropActive() {
  setAttachmentDropActive(false);
  document.querySelectorAll(".research-source-dropzone.drag-active").forEach(function(dropzone) {
    dropzone.classList.remove("drag-active");
  });
}

function handleAttachmentDrop(event) {
  if (!event.dataTransfer || !event.dataTransfer.files || event.dataTransfer.files.length === 0) {
    return;
  }
  if (handleResearchSourceDrop(event)) {
    return;
  }
  event.preventDefault();
  clearAttachmentDropActive();
  addPendingFiles(event.dataTransfer.files);
}

function handleResearchSourceDragOver(event) {
  const dropzone = researchSourceDropzoneFromEvent(event);
  if (!dropzone) {
    return false;
  }
  event.preventDefault();
  event.stopPropagation();
  clearAttachmentDropActive();
  dropzone.classList.add("drag-active");
  return true;
}

function handleResearchSourceDragLeave(event) {
  const dropzone = researchSourceDropzoneFromEvent(event);
  if (!dropzone) {
    return false;
  }
  if (!event.relatedTarget || !dropzone.contains(event.relatedTarget)) {
    dropzone.classList.remove("drag-active");
  }
  event.stopPropagation();
  return true;
}

function handleResearchSourceDrop(event) {
  const dropzone = researchSourceDropzoneFromEvent(event);
  if (!dropzone || !event.dataTransfer || !event.dataTransfer.files || event.dataTransfer.files.length === 0) {
    return false;
  }
  event.preventDefault();
  event.stopPropagation();
  clearAttachmentDropActive();
  dropzone.classList.remove("drag-active");
  addResearchSourceFiles(event.dataTransfer.files);
  return true;
}

function researchSourceDropzoneFromEvent(event) {
  const target = event && event.target && event.target.closest ? event.target.closest("[data-research-source-form]") : null;
  if (!target) {
    return null;
  }
  const session = shellState.conversation && shellState.conversation.session
    ? shellState.conversation.session
    : findConversationSession(shellState.conversationId);
  return typeof isResearchProjectSession === "function" && isResearchProjectSession(session) ? target : null;
}

function addPendingFiles(fileList) {
  const files = Array.from(fileList || []);
  const session = shellState.conversation && shellState.conversation.session
    ? shellState.conversation.session
    : findConversationSession(shellState.conversationId);
  if (typeof isResearchProjectSession === "function" && isResearchProjectSession(session)) {
    addResearchSourceFiles(files);
    return;
  }
  const accepted = files.filter(function(file) {
    return file.size <= COORDINATOR_ATTACHMENT_MAX_BYTES;
  });
  const rejected = files.filter(function(file) {
    return file.size > COORDINATOR_ATTACHMENT_MAX_BYTES;
  });
  shellState.pendingAttachments = shellState.pendingAttachments.concat(accepted).slice(0, 8);
  renderAttachmentTray();
  if (rejected.length > 0) {
    renderSystemMessage("Skipped " + String(rejected.length) + " attachment(s). Each file must be 25 MiB or smaller.");
  }
}

function handleAttachmentTrayClick(event) {
  const button = event.target.closest("[data-remove-attachment-index]");
  if (button) {
    const index = Number(button.dataset.removeAttachmentIndex || "-1");
    if (Number.isInteger(index) && index >= 0) {
      revokeAttachmentThumbnail(shellState.pendingAttachments[index]);
      shellState.pendingAttachments.splice(index, 1);
      closeAttachmentPreview();
      renderAttachmentTray();
    }
    return;
  }
  const previewButton = event.target.closest("[data-preview-attachment-index]");
  if (previewButton) {
    const index = Number(previewButton.dataset.previewAttachmentIndex || "-1");
    if (Number.isInteger(index) && index >= 0) {
      void openAttachmentPreview(index);
    }
  }
}

function attachmentPreviewKind(file) {
  const type = String(file.type || "").toLowerCase();
  const name = String(file.name || "").toLowerCase();
  if (type.startsWith("image/")) {
    return "image";
  }
  if (type.startsWith("video/")) {
    return "video";
  }
  if (type.startsWith("audio/")) {
    return "audio";
  }
  if (type === "application/pdf" || name.endsWith(".pdf")) {
    return "pdf";
  }
  if (
    type.startsWith("text/") ||
    /\\.(c|cc|cpp|cs|css|csv|go|h|hpp|html|java|js|json|jsx|log|md|mjs|py|rb|rs|sh|sql|ts|tsx|txt|xml|yaml|yml)$/i.test(name)
  ) {
    return "text";
  }
  return "binary";
}

function attachmentPreviewIcon(file) {
  const kind = attachmentPreviewKind(file);
  if (kind === "image") {
    return "fa-regular fa-image";
  }
  if (kind === "video") {
    return "fa-solid fa-film";
  }
  if (kind === "audio") {
    return "fa-solid fa-wave-square";
  }
  if (kind === "pdf") {
    return "fa-regular fa-file-pdf";
  }
  if (kind === "text") {
    return "fa-regular fa-file-lines";
  }
  return "fa-regular fa-file";
}

function attachmentPreviewLabel(file) {
  const type = file.type ? file.type : attachmentPreviewKind(file) === "text" ? "Text file" : "File";
  return type + " · " + formatBytes(file.size);
}

function attachmentThumbnailUrl(file) {
  if (!file || attachmentPreviewKind(file) !== "image") {
    return "";
  }
  const existing = attachmentThumbnailUrls.get(file);
  if (existing) {
    return existing;
  }
  const created = URL.createObjectURL(file);
  attachmentThumbnailUrls.set(file, created);
  return created;
}

function revokeAttachmentThumbnail(file) {
  if (!file) {
    return;
  }
  const url = attachmentThumbnailUrls.get(file);
  if (url) {
    URL.revokeObjectURL(url);
    attachmentThumbnailUrls.delete(file);
  }
}

function clearPendingAttachmentPreviews(files) {
  Array.from(files || []).forEach(revokeAttachmentThumbnail);
  closeAttachmentPreview();
}

async function openAttachmentPreview(index) {
  const file = (shellState.pendingAttachments || [])[index];
  if (!file) {
    return;
  }
  closeAttachmentPreview();
  const overlay = document.createElement("div");
  overlay.className = "attachment-preview-overlay";
  overlay.innerHTML =
    "<section class='attachment-preview-window' role='dialog' aria-modal='true' aria-label='Attachment preview'>" +
      "<header>" +
        "<span><i class='" + escapeAttr(attachmentPreviewIcon(file)) + "' aria-hidden='true'></i><b>" + escapeHtml(file.name || "Attachment") + "</b></span>" +
        "<button type='button' data-close-attachment-preview='true' aria-label='Close attachment preview'>&times;</button>" +
      "</header>" +
      "<div class='attachment-preview-meta'>" + escapeHtml(attachmentPreviewLabel(file)) + "</div>" +
      "<div class='attachment-preview-body' data-attachment-preview-body='true'><p>Loading preview...</p></div>" +
    "</section>";
  overlay.addEventListener("click", function(event) {
    if (event.target === overlay || event.target.closest("[data-close-attachment-preview]")) {
      closeAttachmentPreview();
    }
  });
  document.body.appendChild(overlay);
  document.addEventListener("keydown", handleAttachmentPreviewKeydown);

  const body = overlay.querySelector("[data-attachment-preview-body]");
  if (!body) {
    return;
  }
  const kind = attachmentPreviewKind(file);
  try {
    if (kind === "image" || kind === "video" || kind === "audio" || kind === "pdf") {
      const url = URL.createObjectURL(file);
      overlay.dataset.objectUrl = url;
      if (kind === "image") {
        body.innerHTML = "<img src='" + escapeAttr(url) + "' alt='" + escapeAttr(file.name || "Attachment preview") + "'>";
      } else if (kind === "video") {
        body.innerHTML = "<video src='" + escapeAttr(url) + "' controls></video>";
      } else if (kind === "audio") {
        body.innerHTML = "<audio src='" + escapeAttr(url) + "' controls></audio>";
      } else {
        body.innerHTML = "<iframe src='" + escapeAttr(url) + "' title='" + escapeAttr(file.name || "Attachment preview") + "'></iframe>";
      }
      return;
    }
    if (kind === "text") {
      body.innerHTML = "<pre>" + escapeHtml(await readAttachmentPreviewText(file)) + "</pre>";
      return;
    }
    body.innerHTML = "<p>No inline preview is available for this file type.</p>";
  } catch (error) {
    body.innerHTML = "<p>" + escapeHtml(error.message || "Unable to preview attachment.") + "</p>";
  }
}

async function readAttachmentPreviewText(file) {
  const maxPreviewBytes = 256 * 1024;
  const text = await file.slice(0, maxPreviewBytes).text();
  return file.size > maxPreviewBytes
    ? text + "\\n\\n[Preview truncated at 256 KiB.]"
    : text;
}

function closeAttachmentPreview() {
  const overlay = document.querySelector(".attachment-preview-overlay");
  if (!overlay) {
    return;
  }
  if (overlay.dataset.objectUrl) {
    URL.revokeObjectURL(overlay.dataset.objectUrl);
  }
  overlay.remove();
  document.removeEventListener("keydown", handleAttachmentPreviewKeydown);
}

function handleAttachmentPreviewKeydown(event) {
  if (event.key === "Escape") {
    closeAttachmentPreview();
  }
}

function renderAttachmentTray() {
  const tray = document.getElementById("attachment-tray");
  const attachments = shellState.pendingAttachments || [];
  tray.hidden = attachments.length === 0;
  tray.innerHTML = attachments.map(function(file, index) {
    const kind = attachmentPreviewKind(file);
    const thumbnail = kind === "image"
      ? "<img src='" + escapeAttr(attachmentThumbnailUrl(file)) + "' alt=''>"
      : "<span class='attachment-preview-file-icon'><i class='" + escapeAttr(attachmentPreviewIcon(file)) + "' aria-hidden='true'></i></span>";
    const name = kind === "image" ? "" : "<span class='attachment-preview-name'>" + escapeHtml(file.name) + "</span>";
    return "<span class='attachment-chip attachment-preview-chip" + (kind === "image" ? " attachment-preview-chip-image" : "") + "'>" +
      "<button type='button' class='attachment-preview-trigger' data-preview-attachment-index='" + String(index) + "' aria-label='Preview attachment " + escapeAttr(file.name) + "' title='Preview attachment'>" +
        "<span class='attachment-preview-thumb'>" + thumbnail + "</span>" +
        name +
      "</button>" +
      "<button type='button' class='attachment-remove-button' data-remove-attachment-index='" + String(index) + "' aria-label='Remove attachment'>&times;</button>" +
    "</span>";
  }).join("");
  updateComposerActionButton();
}

async function uploadConversationAttachments(conversationId, files) {
  const formData = new FormData();
  files.forEach(function(file) {
    formData.append("files", file, file.name);
  });
  return shellRequest("/coordinator/conversations/" + encodeURIComponent(conversationId) + "/attachments", {
    method: "POST",
    body: formData
  });
}

function coordinatorPermissionOverrideForRequest() {
  const select = document.getElementById("coordinator-permission-select") ||
    document.querySelector("[data-dashboard-planner-chat-runtime='access']") ||
    document.querySelector(".coordinator-permission-select");
  const value = select ? String(select.value || "default") : "default";
  return value === "auto" || value === "full" ? value : undefined;
}

function coordinatorWorkerOverrideForRequest() {
  const providerSelect = document.getElementById("coordinator-provider-select") ||
    document.querySelector("[data-dashboard-planner-chat-runtime='provider']") ||
    document.querySelector(".coordinator-provider-select");
  const modelSelect = document.getElementById("coordinator-model-select") ||
    document.querySelector("[data-dashboard-planner-chat-runtime='model']") ||
    document.querySelector(".coordinator-model-select");
  const provider = providerSelect ? String(providerSelect.value || "").trim() : "";
  const model = modelSelect ? String(modelSelect.value || "").trim() : "";
  const coordinatorProfile = typeof shellState === "object" && shellState && shellState.coordinatorProfile
    ? shellState.coordinatorProfile
    : {};
  const defaultProvider = String(coordinatorProfile.provider || "codex").trim();
  const defaultModel = String(coordinatorProfile.model || "").trim();
  if (!provider) {
    return undefined;
  }
  if (provider === defaultProvider && (!model || model === defaultModel)) {
    return undefined;
  }
  const worker = { provider };
  if (model) {
    worker.model = model;
  }
  return worker;
}

async function stopCoordinatorFromComposer() {
  if (shellState.chat && shellState.chat.stopping) {
    return;
  }
  shellState.chat.stopping = true;
  updateComposerActionButton();
  renderSessionList();
  try {
    const session = shellState.conversation && shellState.conversation.session
      ? shellState.conversation.session
      : findConversationSession(shellState.conversationId);
    const runId = session && session.activeRunId ? session.activeRunId : "";
    if (!runId) {
      renderSystemMessage("No active work to stop.");
      return;
    }
    let workspace = shellState.workspaceByRunId && shellState.workspaceByRunId[runId] ? shellState.workspaceByRunId[runId] : null;
    if (!workspace || !workspace.run) {
      workspace = await refreshRunWorkspace(runId);
    }
    const taskSessions = workspace && Array.isArray(workspace.taskSessions) ? workspace.taskSessions : [];
    const activeTaskSession = taskSessions.map(function(item) {
      return item && item.session ? item.session : item;
    }).find(function(item) {
      const status = item && item.status ? String(item.status) : "";
      return item && item.id && (status === "running" || status === "blocked");
    });
    if (activeTaskSession) {
      await shellRequest("/task-sessions/" + encodeURIComponent(activeTaskSession.id) + "/stop", { method: "POST" });
    } else if (workspace && workspace.run && !isTerminalRunStatus(workspace.run.status)) {
      await shellRequest("/runs/" + encodeURIComponent(runId) + "/cancel", { method: "POST" });
    } else {
      renderSystemMessage("No active work to stop.");
      return;
    }
    await refreshShellState();
  } catch (error) {
    renderSystemMessage(error.message || "Unable to stop work.");
  } finally {
    shellState.chat.stopping = false;
    updateComposerActionButton();
    renderSessionList();
  }
}

async function refreshComposerGitStatus() {
  const projectPath = activeConversationProjectPath();
  if (!projectPath || projectPath === ".") {
    shellState.chat.gitStatus = null;
    shellState.chat.gitStatusPath = projectPath || "";
    renderComposerGitStatus();
    return;
  }
  if (shellState.chat.gitStatusLoading && shellState.chat.gitStatusPath === projectPath) {
    return;
  }
  shellState.chat.gitStatusLoading = true;
  shellState.chat.gitStatusPath = projectPath;
  try {
    const status = await shellRequest("/shell/git-status?path=" + encodeURIComponent(projectPath));
    if (shellState.chat.gitStatusPath === projectPath) {
      shellState.chat.gitStatus = status && status.isGit ? status : null;
    }
  } catch {
    if (shellState.chat.gitStatusPath === projectPath) {
      shellState.chat.gitStatus = null;
    }
  } finally {
    shellState.chat.gitStatusLoading = false;
    renderComposerGitStatus();
  }
}

function renderComposerGitStatus() {
  const target = document.getElementById("composer-git-status");
  if (!target) {
    return;
  }
  const status = shellState.chat ? shellState.chat.gitStatus : null;
  const tokenUsage = composerRunTokenUsage();
  if ((!status || !status.isGit) && !tokenUsage) {
    target.hidden = true;
    target.innerHTML = "";
    return;
  }
  const branch = status && status.isGit ? status.branch || "detached" : "";
  const files = status && status.isGit ? Number(status.changedFiles || 0) : 0;
  const additions = status && status.isGit ? Number(status.additions || 0) : 0;
  const deletions = status && status.isGit ? Number(status.deletions || 0) : 0;
  const gitHtml = status && status.isGit
    ? "<span class='composer-git-branch'><i class='fa-solid fa-code-branch' aria-hidden='true'></i> " + escapeHtml(branch) + "</span>"
    : "<span></span>";
  const countHtml = status && status.isGit
    ? "<span class='composer-git-counts'>" +
        (files ? "<span>" + String(files) + " files</span>" : "<span>clean</span>") +
        (additions ? "<span class='git-additions'>+" + String(additions) + "</span>" : "") +
        (deletions ? "<span class='git-deletions'>-" + String(deletions) + "</span>" : "") +
      "</span>"
    : "";
  target.hidden = false;
  target.innerHTML =
    gitHtml +
    "<span class='composer-git-metrics'>" +
      countHtml +
      (tokenUsage ? composerRunTokenUsageHtml(tokenUsage) : "") +
    "</span>";
}

function composerRunTokenUsage() {
  const session = shellState.conversation && shellState.conversation.session
    ? shellState.conversation.session
    : typeof findConversationSession === "function"
      ? findConversationSession(shellState.conversationId)
      : null;
  const runId = session && session.activeRunId ? conversationDisplayRunId(session.activeRunId) : "";
  const workspace = runId && shellState.workspaceByRunId ? shellState.workspaceByRunId[runId] : null;
  const run = linkedRunById(runId) || workspace && workspace.run || null;
  const status = run && run.status ? String(run.status) : "";
  const modelSessions = workspace && workspace.runtimeEvidence && workspace.runtimeEvidence.modelSessions
    ? workspace.runtimeEvidence.modelSessions
    : null;
  const usage = modelSessions && modelSessions.usage ? modelSessions.usage : null;
  if (!usage) {
    return null;
  }
  const input = optionalTokenNumber(usage.inputTokens);
  const output = optionalTokenNumber(usage.outputTokens);
  const cached = optionalTokenNumber(usage.cachedInputTokens);
  const total = optionalTokenNumber(usage.totalTokens);
  const knownCalls = optionalTokenNumber(usage.knownCalls);
  const unknownCalls = optionalTokenNumber(usage.unknownCalls);
  const fallbackTotal = total == null && (input != null || output != null)
    ? Number(input || 0) + Number(output || 0)
    : total;
  if (fallbackTotal == null && knownCalls == null && unknownCalls == null) {
    return null;
  }
  return {
    runId,
    status,
    total: fallbackTotal,
    input,
    output,
    cached,
    knownCalls,
    unknownCalls
  };
}

function optionalTokenNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function composerRunTokenUsageHtml(usage) {
  const details = [
    usage.input != null ? formatTokenCount(usage.input) + " input" : "",
    usage.output != null ? formatTokenCount(usage.output) + " output" : "",
    usage.cached != null ? formatTokenCount(usage.cached) + " cached input" : "",
    usage.knownCalls != null ? formatTokenCount(usage.knownCalls) + " known call" + (usage.knownCalls === 1 ? "" : "s") : "",
    usage.unknownCalls ? formatTokenCount(usage.unknownCalls) + " unknown call" + (usage.unknownCalls === 1 ? "" : "s") : ""
  ].filter(Boolean).join(" · ");
  const title = ["Token use for this run", details].filter(Boolean).join(": ");
  const terminalWithoutTotal = usage.total == null && usage.status && isTerminalRunStatus(usage.status);
  return "<span class='composer-run-tokens' title='" + escapeAttr(title) + "'>" +
    "<i class='fa-solid fa-coins' aria-hidden='true'></i> " +
    (usage.total == null
      ? terminalWithoutTotal ? "Token usage unavailable" : "Calculating Tokens"
      : "Tokens used " + escapeHtml(formatTokenCount(usage.total))) +
  "</span>";
}

function formatTokenCount(value) {
  const number = Number(value || 0);
  return Math.round(number).toLocaleString();
}

async function ensureShellConversation(seed) {
  if (shellState.conversationId) {
    return shellState.conversationId;
  }
  const pendingConversationId = await waitForActiveSessionCreate();
  if (pendingConversationId) {
    return pendingConversationId;
  }
  const created = await createConversationSessionRequest(activeProjectSessionPayload());
  shellState.conversationId = created.session.id;
  localStorage.setItem("agentHarnessShellConversationId", shellState.conversationId);
  shellState.conversation = created;
  if (typeof rememberConversationDetails === "function") {
    rememberConversationDetails(created);
  }
  upsertConversationSession(created.session);
  return shellState.conversationId;
}

async function createNewSession(options) {
  const payload = options && options.general
    ? {}
    : options && options.projectPath
      ? {
          projectPath: options.projectPath,
          projectName: options.projectName || shellState.projectNamesByPath[options.projectPath] || projectNameFromPath(options.projectPath),
          projectKind: options.projectKind || projectKindForPath(options.projectPath)
        }
      : activeProjectSessionPayload();
  const sessionKey = conversationSessionCreateKey(payload);
  shellState.sessionCreateInFlightByKey = shellState.sessionCreateInFlightByKey || {};
  if (shellState.sessionCreateInFlightByKey[sessionKey]) {
    try {
      await shellState.sessionCreateInFlightByKey[sessionKey];
    } catch (error) {
      renderSystemMessage(error.message || "Unable to create the session.");
    }
    focusComposerWithoutScrolling();
    return;
  }
  beginPendingSessionCreate(sessionKey, payload);
  const createPromise = createNewSessionForPayload(payload);
  shellState.sessionCreateInFlightByKey[sessionKey] = createPromise;
  renderSessionList();
  try {
    await createPromise;
  } catch (error) {
    renderSystemMessage(error.message || "Unable to create the session.");
  } finally {
    delete shellState.sessionCreateInFlightByKey[sessionKey];
    if (shellState.activeSessionCreateKey === sessionKey) {
      shellState.activeSessionCreateKey = "";
    }
    renderSessionList();
  }
}

async function createNewSessionForPayload(payload) {
  const reusable = await findReusableEmptySession(payload);
  if (reusable) {
    await selectConversationSession(reusable.id);
    focusComposerWithoutScrolling();
    return;
  }
  const created = await createConversationSessionRequest(payload);
  shellState.conversationId = created.session.id;
  shellState.conversation = created;
  if (typeof rememberConversationDetails === "function") {
    rememberConversationDetails(created);
  }
  upsertConversationSession(created.session);
  if (typeof resetArtifactPanelContext === "function") {
    resetArtifactPanelContext();
  }
  if (payload.projectPath) {
    setActiveProject(payload.projectPath, payload.projectName || projectNameFromPath(payload.projectPath));
  }
  localStorage.setItem("agentHarnessShellConversationId", shellState.conversationId);
  await refreshShellState();
  focusComposerWithoutScrolling();
}

function beginPendingSessionCreate(sessionKey, payload) {
  shellState.activeSessionCreateKey = sessionKey;
  if (payload && payload.projectPath) {
    setActiveProject(payload.projectPath, payload.projectName || projectNameFromPath(payload.projectPath));
  }
  shellState.conversationId = "";
  shellState.conversation = {
    session: Object.assign({
      id: "",
      title: "Untitled session",
      status: "active",
      origin: "dashboard"
    }, payload || {}),
    events: [],
    plans: [],
    designDocs: [],
    executionGraphs: []
  };
  shellState.chat.lastRenderedMessageKey = "";
  localStorage.removeItem("agentHarnessShellConversationId");
  switchShellView("chat");
  renderSessionList();
  renderChat();
}

async function waitForActiveSessionCreate() {
  const key = shellState.activeSessionCreateKey || "";
  const map = shellState.sessionCreateInFlightByKey || {};
  const pending = key ? map[key] : null;
  if (!pending) {
    return "";
  }
  try {
    await pending;
  } catch {
    delete map[key];
    if (shellState.activeSessionCreateKey === key) {
      shellState.activeSessionCreateKey = "";
    }
    renderSessionList();
    return "";
  }
  return shellState.conversationId || "";
}

async function createConversationSessionRequest(payload) {
  return shellRequestWithTimeout("/coordinator/conversations", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(Object.assign({
      title: "Untitled session",
      origin: "dashboard",
      createInitialEvent: false
    }, payload || {}))
  }, SHELL_CONVERSATION_CREATE_TIMEOUT_MS, "Creating the chat session");
}

async function shellRequestWithTimeout(path, options, timeoutMs, label) {
  let timeoutId = null;
  try {
    return await Promise.race([
      shellRequest(path, options),
      new Promise(function(_resolve, reject) {
        timeoutId = window.setTimeout(function() {
          reject(new Error((label || "Request") + " timed out. Try again."));
        }, timeoutMs);
      })
    ]);
  } finally {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
    }
  }
}

function conversationSessionCreateKey(payload) {
  const conversationType = payload && payload.conversationType ? String(payload.conversationType) : "standard";
  const projectPath = payload && payload.projectPath ? String(payload.projectPath) : "";
  const projectKind = payload && payload.projectKind ? String(payload.projectKind) : "standard";
  return [conversationType, projectPath || "general", projectKind].join("|");
}

async function createGeneralSession() {
  await createNewSession({ general: true });
}

async function createLiveAudioChatSession() {
  const audio = liveAudioConversationDefaults();
  if (!audio.provider || !audio.model) {
    renderSystemMessage("Audio provider and model are required before starting a live audio chat.");
    return;
  }
  switchShellView("chat");
  const created = await shellRequest("/coordinator/conversations", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      title: "Live audio chat",
      origin: "audio",
      conversationType: "live-audio",
      audioProvider: audio.provider,
      audioModel: audio.model,
      audioVoice: audio.voice || undefined
    })
  });
  shellState.conversationId = created.session.id;
  shellState.conversation = created;
  if (typeof rememberConversationDetails === "function") {
    rememberConversationDetails(created);
  }
  upsertConversationSession(created.session);
  shellState.activeProjectPath = "";
  localStorage.setItem("agentHarnessShellConversationId", shellState.conversationId);
  localStorage.removeItem("agentHarnessShellProjectPath");
  let audioWarning = "";
  try {
    await shellRequest("/audio-sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        conversationId: shellState.conversationId,
        mode: "realtime-audio",
        provider: audio.provider,
        model: audio.model,
        voice: audio.voice || undefined
      })
    });
  } catch (error) {
    audioWarning = error.message || "Unable to start the live audio session.";
  }
  await refreshShellState();
  if (audioWarning) {
    renderSystemMessage("Live audio chat was created, but audio startup failed: " + audioWarning);
  }
  focusComposerWithoutScrolling();
}

function liveAudioConversationDefaults() {
  const values = shellState.settings && shellState.settings.activeCardId === "voice" && shellState.settings.draft
    ? shellState.settings.draft
    : typeof settingsValuesForCard === "function"
      ? settingsValuesForCard("voice")
      : {};
  const resolved = typeof audioResolvedSettings === "function"
    ? audioResolvedSettings(values)
    : {
        provider: values.audioProvider || "openai-realtime",
        model: values.audioModel || "gpt-realtime",
        voice: values.audioVoice || "alloy"
      };
  return {
    provider: String(resolved.provider || values.audioProvider || "openai-realtime").trim(),
    model: String(resolved.model || values.audioModel || "gpt-realtime").trim(),
    voice: String(resolved.voice || values.audioVoice || "").trim()
  };
}

async function createNewProject(projectKind) {
  if (shellState.projectPickerOpen) {
    return;
  }
  const kind = projectKind === "research-corpus" ? "research-corpus" : "standard";
  const action = kind === "research-corpus" ? "new-research-corpus" : "new";
  shellState.projectPickerOpen = true;
  shellState.projectPickerAction = action;
  renderSessionList();
  try {
    const selected = await selectProjectDirectoryWithManualFallback(kind);
    const normalizedPath = String(selected.path || "").trim();
    if (!normalizedPath) {
      return;
    }
    const projectName = String(selected.name || "").trim() || projectNameFromPath(normalizedPath);
    shellState.hiddenProjectPaths = shellState.hiddenProjectPaths.filter(function(path) {
      return path !== normalizedPath;
    });
    rememberProjectPath(normalizedPath, projectName, kind);
    persistProjectNavState();
    setActiveProject(normalizedPath, projectName, kind);
    expandProject(normalizedPath);
    await createNewSession({ projectPath: normalizedPath, projectName, projectKind: kind });
  } catch (error) {
    renderSystemMessage(error.message || "Unable to choose a project folder.");
  } finally {
    shellState.projectPickerOpen = false;
    shellState.projectPickerAction = "";
    renderSessionList();
  }
}

async function selectProjectDirectoryWithManualFallback(projectKind) {
  try {
    const selected = await shellRequest("/shell/select-directory", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({})
    });
    if (selected && selected.path) {
      return selected;
    }
  } catch (error) {
    renderSystemMessage((error && error.message ? error.message : "Folder picker was unavailable.") + " Paste a local project path instead.");
  }
  const label = projectKind === "research-corpus" ? "research corpus folder" : "project folder";
  const typedPath = await requestManualProjectPath(label);
  const normalizedPath = String(typedPath || "").trim().replace(/\\/+$/, "") || "";
  if (!normalizedPath) {
    return { path: "", name: "" };
  }
  return {
    path: normalizedPath,
    name: projectNameFromPath(normalizedPath)
  };
}

function requestManualProjectPath(label) {
  return new Promise(function(resolve) {
    const overlay = typeof ensureShellDialogOverlay === "function" ? ensureShellDialogOverlay() : null;
    if (!overlay) {
      resolve("");
      return;
    }
    const defaultPath = shellState.activeProjectPath || "/Users/paulboutin/projects/";
    overlay.innerHTML = "<form class='shell-dialog-card project-context-note-dialog' role='dialog' aria-modal='true' aria-label='Add local project path' data-project-path-form>" +
      "<header><div><p>Project folder</p><h3>Add local path</h3><span>" + escapeHtml(label || "project folder") + "</span></div><button class='panel-icon' type='button' data-project-path-cancel aria-label='Close'>&times;</button></header>" +
      "<p class='shell-dialog-message'>Paste the folder path to add it to the project list.</p>" +
      "<label class='shell-dialog-field'><span>Path</span><input name='path' value='" + escapeAttr(defaultPath) + "' placeholder='/Users/you/projects/app' required></label>" +
      "<footer><button type='button' data-project-path-cancel>Cancel</button><button type='submit' class='primary-button'>Add project</button></footer>" +
    "</form>";
    overlay.hidden = false;
    const close = function(value) {
      overlay.hidden = true;
      overlay.innerHTML = "";
      resolve(value || "");
    };
    overlay.querySelectorAll("[data-project-path-cancel]").forEach(function(button) {
      button.addEventListener("click", function() {
        close("");
      });
    });
    const form = overlay.querySelector("[data-project-path-form]");
    if (form) {
      form.addEventListener("submit", function(event) {
        event.preventDefault();
        const input = form.querySelector("input[name='path']");
        close(input ? input.value : "");
      });
    }
    const input = overlay.querySelector("input[name='path']");
    if (input && typeof input.focus === "function") {
      input.focus();
      if (typeof input.select === "function") {
        input.select();
      }
    }
  });
}

function handleSessionClick(event) {
  const renameSaveButton = event.target.closest("[data-project-rename-save]");
  if (renameSaveButton) {
    event.preventDefault();
    void finishProjectRename(renameSaveButton.dataset.projectRenameSave || "");
    return;
  }
  const renameCancelButton = event.target.closest("[data-project-rename-cancel]");
  if (renameCancelButton) {
    event.preventDefault();
    cancelProjectRename();
    return;
  }
  const actionButton = event.target.closest("[data-project-action]");
  if (actionButton) {
    event.preventDefault();
    closeOpenProjectMenus();
    void handleProjectAction(actionButton.dataset.projectAction || "", actionButton.dataset.projectPath || "", actionButton.dataset.projectName || "");
    return;
  }
  const sessionActionButton = event.target.closest("[data-session-action]");
  if (sessionActionButton) {
    event.preventDefault();
    void handleSessionAction(sessionActionButton.dataset.sessionAction || "", sessionActionButton.dataset.conversationId || "");
    return;
  }
  const projectSessionButton = event.target.closest("[data-project-new-session]");
  if (projectSessionButton) {
    event.preventDefault();
    if (projectSessionButton.disabled) {
      return;
    }
    closeOpenProjectMenus();
    expandProject(projectSessionButton.dataset.projectNewSession || "");
    void createNewSession({
      projectPath: projectSessionButton.dataset.projectNewSession || "",
      projectName: projectSessionButton.dataset.projectName || "",
      projectKind: projectKindForPath(projectSessionButton.dataset.projectNewSession || "") || projectSessionButton.dataset.projectKind || "standard"
    });
    return;
  }
  const projectButton = event.target.closest("[data-project-path]");
  if (projectButton && !event.target.closest("[data-conversation-id]")) {
    const projectPath = projectButton.dataset.projectPath || "";
    shellState.openProjectMenuPath = "";
    setActiveProject(projectPath, projectButton.dataset.projectName || "");
    toggleProjectCollapsed(projectPath);
    renderSessionList();
    return;
  }
  const sessionButton = event.target.closest("[data-conversation-id]");
  if (!sessionButton) {
    return;
  }
  event.preventDefault();
  void selectConversationSession(sessionButton.dataset.conversationId || "");
}

function handleSessionKeydown(event) {
  const input = event.target.closest("[data-project-rename-input]");
  if (!input) {
    return;
  }
  if (event.key === "Enter") {
    event.preventDefault();
    void finishProjectRename(input.dataset.projectRenameInput || "");
  }
  if (event.key === "Escape") {
    event.preventDefault();
    cancelProjectRename();
  }
}

function renderSessionList() {
  rememberOpenProjectMenu();
  const list = document.getElementById("session-list");
  const sessions = visibleConversationSessions(shellState.conversations || []);
  const projects = groupedConversationProjects(sessions);
  const generalSessions = groupedGeneralConversationSessions(sessions);
  if (sessions.length === 0 && projects.length === 0) {
    list.innerHTML =
      "<section class='nav-session-section'>" +
        projectSectionHeaderHtml() +
      "</section>" +
      "<section class='nav-session-section'>" +
        generalSessionHeaderHtml() +
      "</section>";
    if (typeof renderArtifactPanelRail === "function") {
      renderArtifactPanelRail();
    }
    return;
  }
  list.innerHTML =
    "<section class='nav-session-section'>" +
      projectSectionHeaderHtml() +
      (projects.length ? projects.map(projectGroupHtml).join("") : "") +
    "</section>" +
    "<section class='nav-session-section'>" +
      generalSessionHeaderHtml() +
      (generalSessions.length ? "<div class='general-session-list'>" + generalSessions.map(sessionButtonHtml).join("") + "</div>" : "") +
    "</section>";
  if (typeof renderArtifactPanelRail === "function") {
    renderArtifactPanelRail();
  }
}

function projectSectionHeaderHtml() {
  const busyAction = shellState.projectPickerOpen ? (shellState.projectPickerAction || "new") : "";
  return "<header><span>Projects</span><span class='nav-header-actions'>" +
    projectHeaderActionButtonHtml("new", "Add project", "Project folder picker is open", "fa-folder-plus", busyAction) +
    projectHeaderActionButtonHtml("new-research-corpus", "New research corpus", "Research corpus folder picker is open", "fa-book-open", busyAction) +
  "</span></header>";
}

function projectHeaderActionButtonHtml(action, label, busyLabel, icon, busyAction) {
  const busy = busyAction === action;
  return "<button class='panel-icon tiny-icon" + (busy ? " nav-action-busy" : "") + "' type='button' data-project-action='" + escapeAttr(action) + "' aria-label='" + escapeAttr(busy ? busyLabel : label) + "' title='" + escapeAttr(busy ? busyLabel : label) + "'" + (busy ? " aria-busy='true'" : "") + "><i class='fa-solid " + escapeAttr(busy ? "fa-circle-notch workflow-spin" : icon) + "' aria-hidden='true'></i></button>";
}

function generalSessionHeaderHtml() {
  return "<header><span>Chats</span><span class='nav-header-actions'><button class='panel-icon tiny-icon' type='button' data-session-action='new-live-audio' aria-label='New live audio chat' title='New live audio chat'><i class='fa-solid fa-headphones' aria-hidden='true'></i></button><button class='panel-icon tiny-icon' type='button' data-session-action='new-general' aria-label='New general chat' title='New general chat'><i class='fa-regular fa-pen-to-square' aria-hidden='true'></i></button></span></header>";
}

function groupedConversationProjects(sessions) {
  const groupsByPath = {};
  knownProjectPaths(sessions).forEach(function(path) {
    if (shellState.hiddenProjectPaths.indexOf(path) >= 0) {
      return;
    }
    if (!groupsByPath[path]) {
      groupsByPath[path] = {
        path,
        name: shellState.projectNamesByPath[path] || projectNameFromPath(path),
        kind: projectKindForPath(path),
        sessions: []
      };
    }
  });
  sessions.forEach(function(session) {
    if (isGeneralConversationSession(session)) {
      return;
    }
    const path = conversationProjectPath(session);
    if (shellState.hiddenProjectPaths.indexOf(path) >= 0) {
      return;
    }
    if (!groupsByPath[path]) {
      groupsByPath[path] = {
        path,
        name: conversationProjectName(session),
        kind: conversationProjectKind(session),
        sessions: []
      };
    }
    groupsByPath[path].name = shellState.projectNamesByPath[path] || conversationProjectName(session);
    groupsByPath[path].sessions.push(session);
  });
  const groups = Object.values(groupsByPath).map(function(group) {
    const sessionKinds = Array.from(new Set(group.sessions.map(conversationProjectKind)));
    const researchKinds = sessionKinds.filter(function(kind) {
      return kind !== "standard";
    });
    return Object.assign({}, group, {
      kind: shellState.projectKindsByPath[group.path] || researchKinds[0] || projectKindForPath(group.path)
    });
  });
  const projectOrder = knownProjectPaths(sessions);
  return groups.sort(function(left, right) {
    const leftPinned = shellState.pinnedProjectPaths.indexOf(left.path) >= 0 ? 0 : 1;
    const rightPinned = shellState.pinnedProjectPaths.indexOf(right.path) >= 0 ? 0 : 1;
    if (leftPinned !== rightPinned) {
      return leftPinned - rightPinned;
    }
    const leftIndex = projectOrder.indexOf(left.path);
    const rightIndex = projectOrder.indexOf(right.path);
    if (leftIndex !== rightIndex) {
      return (leftIndex < 0 ? Number.MAX_SAFE_INTEGER : leftIndex) - (rightIndex < 0 ? Number.MAX_SAFE_INTEGER : rightIndex);
    }
    return String(left.name || left.path).localeCompare(String(right.name || right.path));
  });
}

function groupedGeneralConversationSessions(sessions) {
  return sessions.filter(isGeneralConversationSession).sort(compareConversationSessionsForNav);
}

function projectGroupHtml(project) {
  const activeProject = shellState.view === "chat" && project.path === shellState.activeProjectPath ? " active" : "";
  const pinned = shellState.pinnedProjectPaths.indexOf(project.path) >= 0;
  const collapsed = shellState.collapsedProjectPaths.indexOf(project.path) >= 0;
  const folderIcon = pinned ? "fa-solid fa-thumbtack" : projectKindIcon(project.kind, !collapsed);
  const sessions = project.sessions.slice().sort(compareConversationSessionsForNav).slice(0, 12);
  const renaming = shellState.projectRename && shellState.projectRename.path === project.path;
  const menuOpen = shellState.openProjectMenuPath === project.path;
  const sessionCreateBusy = isProjectSessionCreateInFlight(project.path, project.kind);
  const sessionCreateIcon = sessionCreateBusy ? "fa-solid fa-circle-notch workflow-spin" : "fa-regular fa-pen-to-square";
  if (renaming) {
    return "<section class='project-group" + activeProject + (collapsed ? " collapsed" : "") + "'>" +
      "<div class='project-row renaming'>" +
        "<span class='project-icon' aria-hidden='true'><i class='fa-regular fa-folder-open'></i></span>" +
        "<input class='project-rename-input' data-project-rename-input='" + escapeAttr(project.path) + "' value='" + escapeAttr(shellState.projectRename.draft || project.name) + "' aria-label='Project name'>" +
        "<button class='project-row-action always' type='button' data-project-rename-save='" + escapeAttr(project.path) + "' aria-label='Save project name' title='Save'><i class='fa-solid fa-check' aria-hidden='true'></i></button>" +
        "<button class='project-row-action always' type='button' data-project-rename-cancel='" + escapeAttr(project.path) + "' aria-label='Cancel project rename' title='Cancel'><i class='fa-solid fa-xmark' aria-hidden='true'></i></button>" +
      "</div>" +
      (collapsed ? "" : "<div class='project-session-list'>" + sessions.map(sessionButtonHtml).join("") + "</div>") +
    "</section>";
  }
  return "<section class='project-group" + activeProject + (collapsed ? " collapsed" : "") + "'>" +
    "<div class='project-row'>" +
      "<button class='project-button" + activeProject + "' type='button' data-project-path='" + escapeAttr(project.path) + "' data-project-name='" + escapeAttr(project.name) + "' title='" + escapeAttr(project.path) + "' aria-expanded='" + escapeAttr(collapsed ? "false" : "true") + "'>" +
        "<span class='project-icon' aria-hidden='true'><i class='" + escapeAttr(folderIcon) + "'></i></span>" +
        "<span class='project-copy'><b>" + escapeHtml(project.name) + "</b></span>" +
      "</button>" +
      "<button class='project-row-action' type='button' data-project-new-session='" + escapeAttr(project.path) + "' data-project-name='" + escapeAttr(project.name) + "' data-project-kind='" + escapeAttr(project.kind || "standard") + "' aria-label='" + escapeAttr(sessionCreateBusy ? "Creating session in " + project.name : "New session in " + project.name) + "' title='" + escapeAttr(sessionCreateBusy ? "Creating session" : "New session") + "'" + (sessionCreateBusy ? " disabled aria-busy='true'" : "") + "><i class='" + escapeAttr(sessionCreateIcon) + "' aria-hidden='true'></i></button>" +
      "<details class='project-menu' data-project-menu-path='" + escapeAttr(project.path) + "'" + (menuOpen ? " open" : "") + "><summary aria-label='Project actions' title='Project actions'><i class='fa-solid fa-ellipsis' aria-hidden='true'></i></summary>" +
        "<div class='project-menu-popover'>" +
          projectMenuItemHtml(pinned ? "unpin" : "pin", project, "fa-solid fa-thumbtack", pinned ? "Unpin project" : "Pin project") +
          projectMenuItemHtml("open-finder", project, "fa-regular fa-folder-open", "Open in Finder") +
          projectMenuItemHtml("rename", project, "fa-regular fa-pen-to-square", "Rename project") +
          projectMenuItemHtml("archive-chats", project, "fa-solid fa-box-archive", "Archive chats") +
          projectMenuItemHtml("remove", project, "fa-solid fa-xmark", "Remove") +
        "</div>" +
      "</details>" +
    "</div>" +
    (collapsed ? "" : "<div class='project-session-list'>" + sessions.map(sessionButtonHtml).join("") + "</div>") +
  "</section>";
}

function isProjectSessionCreateInFlight(projectPath, projectKind) {
  const map = shellState.sessionCreateInFlightByKey || {};
  const key = conversationSessionCreateKey({
    projectPath,
    projectKind: projectKind || projectKindForPath(projectPath)
  });
  return Boolean(map[key]);
}

function rememberOpenProjectMenu() {
  const openMenu = document.querySelector(".project-menu[open][data-project-menu-path]");
  shellState.openProjectMenuPath = openMenu ? openMenu.dataset.projectMenuPath || "" : "";
}

function projectMenuItemHtml(action, project, icon, label) {
  return "<button type='button' data-project-action='" + escapeAttr(action) + "' data-project-path='" + escapeAttr(project.path) + "' data-project-name='" + escapeAttr(project.name) + "'>" +
    "<i class='" + escapeAttr(icon) + "' aria-hidden='true'></i><span>" + escapeHtml(label) + "</span>" +
  "</button>";
}

function sessionButtonHtml(session) {
  const title = session.title || session.id || "Session";
  const active = shellState.view === "chat" && session.id === shellState.conversationId ? " active" : "";
  const pinned = shellState.pinnedConversationIds.indexOf(session.id) >= 0;
  const liveAudio = isLiveAudioConversationSession(session);
  const iconsHtml = sessionKindIconsHtml(session);
  const updated = session.updatedAt ? compactDateTime(session.updatedAt) : "";
  const activityHtml = sessionTimestampHtml(session, updated);
  return "<div class='session-row" + active + (pinned ? " pinned" : "") + (liveAudio ? " live-audio" : "") + "'>" +
    "<button class='session-button" + active + (iconsHtml ? " has-kind-icon" : "") + "' type='button' data-conversation-id='" + escapeAttr(session.id) + "' title='" + escapeAttr(title) + "'>" +
      iconsHtml +
      "<span class='session-title'>" + escapeHtml(title) + "</span>" +
      activityHtml +
    "</button>" +
    "<div class='session-row-actions'>" +
      "<button class='session-pin-action' type='button' data-session-action='" + escapeAttr(pinned ? "unpin" : "pin") + "' data-conversation-id='" + escapeAttr(session.id) + "' aria-label='" + escapeAttr(pinned ? "Unpin session" : "Pin session") + "' title='" + escapeAttr(pinned ? "Unpin session" : "Pin session") + "'><i class='fa-solid fa-thumbtack' aria-hidden='true'></i></button>" +
      "<button class='session-archive-action' type='button' data-session-action='archive' data-conversation-id='" + escapeAttr(session.id) + "' aria-label='Archive session' title='Archive session'><i class='fa-solid fa-box-archive' aria-hidden='true'></i></button>" +
    "</div>" +
  "</div>";
}

function sessionKindIconsHtml(session) {
  const icons = [];
  if (isLiveAudioConversationSession(session)) {
    icons.push("<span class='session-kind-icon audio' aria-hidden='true' title='Live audio chat'><i class='fa-solid fa-headphones'></i></span>");
  }
  if (session && session.activeRunId) {
    icons.push(sessionRunStatusIconHtml(session));
  }
  const visibleIcons = icons.filter(Boolean);
  return visibleIcons.length ? "<span class='session-kind-icons'>" + visibleIcons.join("") + "</span>" : "";
}

function sessionTimestampHtml(session, updated) {
  if (sessionIsWorking(session)) {
    return "<small class='session-activity' title='Working'><i class='fa-solid fa-circle-notch workflow-spin' aria-hidden='true'></i></small>";
  }
  return updated ? "<small>" + escapeHtml(updated) + "</small>" : "";
}

function sessionIsWorking(session) {
  if (!session) {
    return false;
  }
  if (sessionHasRunningActiveRun(session)) {
    return true;
  }
  const runningCoordinatorTurn = typeof runningCoordinatorTurnForConversation === "function"
    ? runningCoordinatorTurnForConversation(session.id)
    : null;
  return Boolean(session.id === shellState.conversationId && (shellState.sending || runningCoordinatorTurn));
}

function sessionHasRunningActiveRun(session) {
  if (!session || !session.activeRunId) {
    return false;
  }
  const run = linkedRunForSession(session);
  return runHasRunningStatus(run);
}

function sessionRunStatusIconHtml(session) {
  const run = linkedRunForSession(session);
  const runId = session && session.activeRunId ? session.activeRunId : "";
  const status = run && run.status ? run.status : "";
  const attention = isAttentionRunStatus(status);
  const running = status && !isTerminalRunStatus(status) && !attention;
  const tone = status || "linked";
  const label = status ? "Linked run " + status : "Linked run";
  if (running) {
    return "";
  }
  if (attention || status === "completed" || status === "failed" || status === "canceled") {
    if (session && session.id === shellState.conversationId) {
      rememberTerminalRunStatusSeen(runId);
      return "";
    }
    if (isTerminalRunStatusSeen(runId)) {
      return "";
    }
    return "<span class='session-kind-icon run-dot " + escapeAttr(status) + "' aria-hidden='true' title='" + escapeAttr(label) + "'></span>";
  }
  if (!status) {
    return "";
  }
  return "<span class='session-kind-icon run " + escapeAttr(tone) + "' aria-hidden='true' title='" + escapeAttr(label) + "'><i class='fa-regular fa-circle'></i></span>";
}

function isTerminalRunStatusSeen(runId) {
  return Boolean(runId && shellState.seenTerminalRunIds && shellState.seenTerminalRunIds.indexOf(runId) >= 0);
}

function isAttentionRunStatus(status) {
  return status === "paused" || status === "blocked" || status === "waiting_for_approval";
}

function rememberTerminalRunStatusSeen(runId) {
  const id = String(runId || "").trim();
  if (!id || isTerminalRunStatusSeen(id)) {
    return false;
  }
  shellState.seenTerminalRunIds = uniqueStringList([id].concat(shellState.seenTerminalRunIds || [])).slice(0, 500);
  localStorage.setItem("agentHarnessSeenTerminalRuns", JSON.stringify(shellState.seenTerminalRunIds));
  return true;
}

function markTerminalRunStatusSeen(runId, run) {
  const id = String(runId || (run && (run.id || run.runId)) || "").trim();
  const status = run && run.status ? String(run.status) : "";
  if (!id || (!isTerminalRunStatus(status) && !isAttentionRunStatus(status)) || isTerminalRunStatusSeen(id)) {
    return false;
  }
  rememberTerminalRunStatusSeen(id);
  renderSessionList();
  return true;
}

function markKnownTerminalRunStatusSeen(runId) {
  const run = linkedRunById(runId);
  return markTerminalRunStatusSeen(runId, run);
}

function linkedRunForSession(session) {
  const runId = session && session.activeRunId ? session.activeRunId : "";
  return linkedRunById(runId);
}

function linkedRunById(runId) {
  const id = String(runId || "").trim();
  if (!id) {
    return null;
  }
  if (shellState.missingRunIds && shellState.missingRunIds.indexOf(id) >= 0) {
    return null;
  }
  const snapshotRun = linkedRunStatusSnapshotById(id);
  const workspace = shellState.workspaceByRunId && shellState.workspaceByRunId[id];
  if (snapshotRun && snapshotRun.status) {
    const workspaceRun = workspace && workspace.run ? workspace.run : {};
    return Object.assign({}, workspaceRun, snapshotRun);
  }
  if (workspace && workspace.run) {
    return workspace.run;
  }
  return snapshotRun;
}

function linkedRunStatusSnapshotById(runId) {
  const id = String(runId || "").trim();
  if (!id) {
    return null;
  }
  const statusRuns = shellState.controlPlaneStatus && shellState.controlPlaneStatus.runs && Array.isArray(shellState.controlPlaneStatus.runs.activeRuns)
    ? shellState.controlPlaneStatus.runs.activeRuns
    : [];
  const commandRuns = shellState.commandCenter && Array.isArray(shellState.commandCenter.activeRuns)
    ? shellState.commandCenter.activeRuns.map(function(row) { return row && row.run ? row.run : row; })
    : [];
  const run = commandRuns.concat(statusRuns).find(function(item) {
    return item && (item.id === id || item.runId === id);
  }) || null;
  if (!run || run.id) {
    return run;
  }
  return Object.assign({ id: run.runId }, run);
}

function runHasRunningStatus(run) {
  const status = run && run.status ? String(run.status) : "";
  return Boolean(status && !isTerminalRunStatus(status) && !isAttentionRunStatus(status));
}

function syncActiveProjectFromConversation() {
  const current = shellState.conversation && shellState.conversation.session ? shellState.conversation.session : findConversationSession(shellState.conversationId);
  if (current) {
    if (isGeneralConversationSession(current)) {
      shellState.activeProjectPath = "";
      localStorage.removeItem("agentHarnessShellProjectPath");
      return;
    }
    setActiveProject(conversationProjectPath(current), conversationProjectName(current));
    return;
  }
  const projectSessions = visibleConversationSessions(shellState.conversations || []).filter(function(session) {
    return !isGeneralConversationSession(session);
  });
  if (!shellState.activeProjectPath && projectSessions.length > 0) {
    const first = projectSessions[0];
    setActiveProject(conversationProjectPath(first), conversationProjectName(first));
  }
}

function activeProjectSessionPayload() {
  const projectPath = shellState.activeProjectPath || ".";
  return {
    projectPath,
    projectName: shellState.projectNamesByPath[projectPath] || projectNameFromPath(projectPath),
    projectKind: projectKindForPath(projectPath)
  };
}

function projectKindForPath(projectPath) {
  const path = String(projectPath || "").trim() || ".";
  const stored = shellState.projectKindsByPath && shellState.projectKindsByPath[path];
  const projectSessions = (shellState.conversations || []).filter(function(session) {
    return !isGeneralConversationSession(session) && conversationProjectPath(session) === path;
  });
  const explicitKinds = Array.from(new Set(projectSessions.filter(function(session) {
    return Boolean(session && session.projectKind);
  }).map(rawConversationProjectKind)));
  if (explicitKinds.indexOf("standard") >= 0) {
    return "standard";
  }
  if (stored === "research-corpus") {
    return "research-corpus";
  }
  const kinds = explicitKinds.length > 0
    ? explicitKinds
    : Array.from(new Set(projectSessions.map(rawConversationProjectKind)));
  return kinds.length === 1 && kinds[0] === "research-corpus" ? "research-corpus" : "standard";
}

function activeConversationProjectPath() {
  const current = shellState.conversation && shellState.conversation.session ? shellState.conversation.session : findConversationSession(shellState.conversationId);
  return conversationProjectPath(current || activeProjectSessionPayload());
}

function conversationProjectPath(session) {
  const path = session && session.projectPath ? String(session.projectPath) : ".";
  return path.trim() || ".";
}

function conversationProjectName(session) {
  const path = conversationProjectPath(session);
  const explicit = session && session.projectName ? String(session.projectName).trim() : "";
  return explicit || shellState.projectNamesByPath[path] || projectNameFromPath(path);
}

function conversationProjectKind(session) {
  const explicitKind = session && session.projectKind ? String(session.projectKind) : "";
  if (explicitKind) {
    return rawConversationProjectKind(session);
  }
  if (session && session.projectPath) {
    const inferred = projectKindForPath(conversationProjectPath(session));
    if (inferred === "research-corpus") {
      return inferred;
    }
  }
  return "standard";
}

function rawConversationProjectKind(session) {
  const kind = session && session.projectKind ? String(session.projectKind) : "standard";
  return kind === "research-corpus" ? "research-corpus" : "standard";
}

function projectKindIcon(kind, open) {
  if (kind === "research-corpus") {
    return "fa-solid fa-book-open";
  }
  return open ? "fa-regular fa-folder-open" : "fa-regular fa-folder";
}

function projectKindLabel(kind) {
  if (kind === "research-corpus") {
    return "Research corpus";
  }
  return "Project";
}

function projectNameFromPath(pathname) {
  const trimmed = String(pathname || ".").replace(/\\/+$/, "");
  if (!trimmed || trimmed === ".") {
    return "Current workspace";
  }
  const parts = trimmed.split("/");
  return parts[parts.length - 1] || trimmed;
}

function setActiveProject(projectPath, projectName, projectKind) {
  const path = String(projectPath || ".").trim() || ".";
  const name = String(projectName || "").trim() || projectNameFromPath(path);
  shellState.activeProjectPath = path;
  shellState.projectNamesByPath[path] = name;
  rememberProjectPath(path, name, projectKind);
  localStorage.setItem("agentHarnessShellProjectPath", path);
  localStorage.setItem("agentHarnessShellProjectNames", JSON.stringify(shellState.projectNamesByPath));
}

async function handleProjectAction(action, projectPath, projectName) {
  if (action === "new") {
    await createNewProject("standard");
    return;
  }
  if (action === "new-research-corpus") {
    await createNewProject("research-corpus");
    return;
  }
  const path = String(projectPath || "").trim();
  if (!path) {
    return;
  }
  if (action === "pin" || action === "unpin") {
    shellState.pinnedProjectPaths = action === "pin"
      ? uniqueStringList([path].concat(shellState.pinnedProjectPaths))
      : shellState.pinnedProjectPaths.filter(function(item) { return item !== path; });
    persistProjectNavState();
    renderSessionList();
    return;
  }
  if (action === "open-finder") {
    await shellRequest("/shell/open-path", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path })
    });
    return;
  }
  if (action === "rename") {
    startProjectRename(path, projectName || shellState.projectNamesByPath[path] || projectNameFromPath(path));
    return;
  }
  if (action === "archive-chats") {
    const sessions = visibleConversationSessions(shellState.conversations || []).filter(function(session) {
      return !isGeneralConversationSession(session) && conversationProjectPath(session) === path;
    });
    await Promise.all(sessions.map(function(session) {
      return archiveConversationSession(session.id);
    }));
    await refreshShellState();
    return;
  }
  if (action === "remove") {
    shellState.hiddenProjectPaths = uniqueStringList(shellState.hiddenProjectPaths.concat([path]));
    shellState.projectPaths = shellState.projectPaths.filter(function(item) { return item !== path; });
    shellState.pinnedProjectPaths = shellState.pinnedProjectPaths.filter(function(item) { return item !== path; });
    shellState.collapsedProjectPaths = shellState.collapsedProjectPaths.filter(function(item) { return item !== path; });
    if (shellState.activeProjectPath === path) {
      shellState.activeProjectPath = "";
      localStorage.removeItem("agentHarnessShellProjectPath");
    }
    persistProjectNavState();
    renderSessionList();
  }
}

function startProjectRename(projectPath, projectName) {
  shellState.projectRename = {
    path: String(projectPath || "").trim(),
    draft: String(projectName || "").trim()
  };
  renderSessionList();
  window.requestAnimationFrame(function() {
    const input = document.querySelector("[data-project-rename-input='" + cssEscapeAttr(shellState.projectRename.path) + "']");
    if (input) {
      input.focus();
      input.select();
    }
  });
}

function cancelProjectRename() {
  shellState.projectRename = { path: "", draft: "" };
  renderSessionList();
}

async function finishProjectRename(projectPath) {
  const path = String(projectPath || shellState.projectRename.path || "").trim();
  if (!path) {
    cancelProjectRename();
    return;
  }
  const input = document.querySelector("[data-project-rename-input='" + cssEscapeAttr(path) + "']");
  const nextName = String(input ? input.value : shellState.projectRename.draft || "").trim();
  if (!nextName) {
    renderSystemMessage("Project name is required.");
    return;
  }
  shellState.projectNamesByPath[path] = nextName;
  localStorage.setItem("agentHarnessShellProjectNames", JSON.stringify(shellState.projectNamesByPath));
  const sessions = (shellState.conversations || []).filter(function(session) {
    return !isGeneralConversationSession(session) && conversationProjectPath(session) === path;
  });
  await Promise.all(sessions.map(function(session) {
    return shellRequest("/coordinator/conversations/" + encodeURIComponent(session.id), {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ projectName: nextName })
    });
  }));
  shellState.projectRename = { path: "", draft: "" };
  await refreshShellState();
}

async function handleSessionAction(action, conversationId) {
  if (action === "new-general") {
    await createGeneralSession();
    return;
  }
  if (action === "new-live-audio") {
    await createLiveAudioChatSession();
    return;
  }
  const id = String(conversationId || "").trim();
  if (!id) {
    return;
  }
  if (action === "pin" || action === "unpin") {
    shellState.pinnedConversationIds = action === "pin"
      ? uniqueStringList([id].concat(shellState.pinnedConversationIds))
      : shellState.pinnedConversationIds.filter(function(item) { return item !== id; });
    persistProjectNavState();
    renderSessionList();
    return;
  }
  if (action === "archive") {
    await archiveConversationSession(id);
    if (shellState.conversationId === id) {
      shellState.conversationId = "";
      shellState.conversation = null;
      if (typeof forgetCachedConversationDetails === "function") {
        forgetCachedConversationDetails(id);
      }
      localStorage.removeItem("agentHarnessShellConversationId");
    }
    await refreshShellState();
  }
}

async function archiveConversationSession(conversationId) {
  return shellRequest("/coordinator/conversations/" + encodeURIComponent(conversationId), {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ status: "archived" })
  });
}

async function findReusableEmptySession(payload) {
  const candidates = visibleConversationSessions(shellState.conversations || []).filter(function(session) {
    return session.title === "Untitled session" && conversationSessionMatchesPayload(session, payload);
  }).sort(compareConversationSessionsForNav);
  for (const session of candidates) {
    if (await isEmptyConversationSession(session)) {
      return session;
    }
  }
  return null;
}

function conversationSessionMatchesPayload(session, payload) {
  const projectPath = payload && payload.projectPath ? String(payload.projectPath) : "";
  const requestedType = payload && payload.conversationType ? String(payload.conversationType) : "standard";
  const requestedKind = payload && payload.projectKind ? String(payload.projectKind) : "standard";
  if (conversationSessionType(session) !== requestedType) {
    return false;
  }
  if (!projectPath) {
    return isGeneralConversationSession(session);
  }
  return !isGeneralConversationSession(session) && conversationProjectPath(session) === projectPath && conversationProjectKind(session) === requestedKind;
}

async function isEmptyConversationSession(session) {
  if (!session || session.activeRunId) {
    return false;
  }
  if (shellState.conversationId === session.id && shellState.conversation && Array.isArray(shellState.conversation.events)) {
    return shellState.conversation.events.length === 0;
  }
  try {
    const details = await shellRequest("/coordinator/conversations/" + encodeURIComponent(session.id));
    return details && Array.isArray(details.events) && details.events.length === 0;
  } catch {
    return false;
  }
}

async function selectConversationSession(conversationId) {
  const id = String(conversationId || "").trim();
  if (!id) {
    return;
  }
  switchShellView("chat");
  shellState.conversationId = id;
  localStorage.setItem("agentHarnessShellConversationId", shellState.conversationId);
  const session = findConversationSession(shellState.conversationId);
  if (session) {
    if (isGeneralConversationSession(session)) {
      shellState.activeProjectPath = "";
      localStorage.removeItem("agentHarnessShellProjectPath");
    } else {
      setActiveProject(conversationProjectPath(session), conversationProjectName(session));
    }
  }
  const cachedConversation = typeof cachedConversationDetails === "function" ? cachedConversationDetails(id) : null;
  shellState.conversation = cachedConversation && cachedConversation.details ? cachedConversation.details : null;
  shellState.chat.lastRenderedMessageKey = "";
  renderSessionList();
  renderChat();
  await refreshShellState();
  if (shellState.conversationId !== id) {
    return;
  }
  const selected = shellState.conversation && shellState.conversation.session ? shellState.conversation.session : findConversationSession(shellState.conversationId);
  if (selected && !selected.activeRunId && conversationRunIdsForSession(shellState.conversation).length === 0 && typeof resetArtifactPanelContext === "function") {
    resetArtifactPanelContext();
  }
  if (selected && selected.activeRunId) {
    markKnownTerminalRunStatusSeen(selected.activeRunId);
  }
  if (typeof applyPanelState === "function") {
    applyPanelState();
  }
}

function conversationRunIdsForSession(conversation) {
  const events = conversation && Array.isArray(conversation.events) ? conversation.events : [];
  return Array.from(new Set(events.map(function(event) {
    return event && event.runId ? event.runId : "";
  }).filter(Boolean)));
}

function findConversationSession(conversationId) {
  return (shellState.conversations || []).find(function(session) {
    return session.id === conversationId;
  }) || null;
}

function upsertConversationSession(session) {
  if (!session || !session.id) {
    return;
  }
  const conversations = Array.isArray(shellState.conversations) ? shellState.conversations : [];
  let replaced = false;
  shellState.conversations = conversations.map(function(item) {
    if (item && item.id === session.id) {
      replaced = true;
      return session;
    }
    return item;
  });
  if (!replaced) {
    shellState.conversations = [session].concat(shellState.conversations || []);
  }
}

function visibleConversationSessions(sessions) {
  return (sessions || []).filter(function(session) {
    return !session.status || session.status === "active";
  });
}

function isGeneralConversationSession(session) {
  return !session || !String(session.projectPath || "").trim();
}

function conversationSessionType(session) {
  if (!session) {
    return "standard";
  }
  if (session.conversationType) {
    return String(session.conversationType);
  }
  return session.origin === "audio" || session.audioProvider || session.audioModel || session.audioVoice ? "live-audio" : "standard";
}

function isLiveAudioConversationSession(session) {
  return conversationSessionType(session) === "live-audio";
}

function compareConversationSessionsForNav(left, right) {
  const leftPinned = shellState.pinnedConversationIds.indexOf(left.id) >= 0 ? 0 : 1;
  const rightPinned = shellState.pinnedConversationIds.indexOf(right.id) >= 0 ? 0 : 1;
  if (leftPinned !== rightPinned) {
    return leftPinned - rightPinned;
  }
  return String(right.createdAt || right.updatedAt || "").localeCompare(String(left.createdAt || left.updatedAt || ""));
}

function persistProjectNavState() {
  localStorage.setItem("agentHarnessProjects", JSON.stringify(shellState.projectPaths));
  localStorage.setItem("agentHarnessPinnedProjects", JSON.stringify(shellState.pinnedProjectPaths));
  localStorage.setItem("agentHarnessHiddenProjects", JSON.stringify(shellState.hiddenProjectPaths));
  localStorage.setItem("agentHarnessCollapsedProjects", JSON.stringify(shellState.collapsedProjectPaths));
  localStorage.setItem("agentHarnessPinnedConversations", JSON.stringify(shellState.pinnedConversationIds));
}

function rememberProjectPath(projectPath, projectName, projectKind) {
  const path = String(projectPath || "").trim();
  if (!path) {
    return;
  }
  shellState.projectPaths = uniqueStringList(shellState.projectPaths.concat([path]));
  localStorage.setItem("agentHarnessProjects", JSON.stringify(shellState.projectPaths));
  if (projectKind === "research-corpus") {
    shellState.projectKindsByPath[path] = "research-corpus";
    localStorage.setItem("agentHarnessShellProjectKinds", JSON.stringify(shellState.projectKindsByPath));
  } else if (projectKind === "standard" && shellState.projectKindsByPath[path]) {
    delete shellState.projectKindsByPath[path];
    localStorage.setItem("agentHarnessShellProjectKinds", JSON.stringify(shellState.projectKindsByPath));
  }
  if (projectName) {
    shellState.projectNamesByPath[path] = String(projectName).trim() || projectNameFromPath(path);
    localStorage.setItem("agentHarnessShellProjectNames", JSON.stringify(shellState.projectNamesByPath));
  }
}

function knownProjectPaths(sessions) {
  const sessionPaths = (sessions || []).filter(function(session) {
    return !isGeneralConversationSession(session);
  }).map(conversationProjectPath);
  return uniqueStringList([]
    .concat(shellState.projectPaths || [])
    .concat(Object.keys(shellState.projectNamesByPath || {}))
    .concat(shellState.activeProjectPath ? [shellState.activeProjectPath] : [])
    .concat(sessionPaths));
}

function reconcileConversationProjectsFromKnownPaths() {
  const projectPaths = knownProjectPaths([]).filter(function(projectPath) {
    return projectPath && projectPath !== ".";
  }).sort(function(left, right) {
    return projectNameFromPath(right).length - projectNameFromPath(left).length;
  });
  if (!projectPaths.length) {
    return;
  }
  if (!shellState.projectAssociationRepairs) {
    shellState.projectAssociationRepairs = {};
  }
  shellState.conversations = (shellState.conversations || []).map(function(session) {
    if (!session || session.projectPath || isLiveAudioConversationSession(session)) {
      return session;
    }
    const projectPath = inferConversationProjectPathFromKnownPaths(session, projectPaths);
    if (!projectPath) {
      return session;
    }
    const projectName = shellState.projectNamesByPath[projectPath] || projectNameFromPath(projectPath);
    const patched = Object.assign({}, session, {
      projectPath,
      projectName
    });
    if (!shellState.projectAssociationRepairs[session.id]) {
      shellState.projectAssociationRepairs[session.id] = true;
      void shellRequest("/coordinator/conversations/" + encodeURIComponent(session.id), {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ projectPath, projectName })
      }).catch(function() {
        delete shellState.projectAssociationRepairs[session.id];
      });
    }
    return patched;
  });
}

function inferConversationProjectPathFromKnownPaths(session, projectPaths) {
  const haystack = normalizeProjectMatchText([session.title || "", session.projectName || ""].join(" "));
  if (!haystack) {
    return "";
  }
  return projectPaths.find(function(projectPath) {
    const labels = [projectNameFromPath(projectPath), shellState.projectNamesByPath[projectPath] || ""]
      .map(normalizeProjectMatchText)
      .filter(function(label, index, labels) {
        return label.length >= 4 && labels.indexOf(label) === index;
      });
    return labels.some(function(label) {
      return haystack.indexOf(label) >= 0;
    });
  }) || "";
}

function normalizeProjectMatchText(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function toggleProjectCollapsed(projectPath) {
  const path = String(projectPath || "").trim();
  if (!path) {
    return;
  }
  shellState.collapsedProjectPaths = shellState.collapsedProjectPaths.indexOf(path) >= 0
    ? shellState.collapsedProjectPaths.filter(function(item) { return item !== path; })
    : uniqueStringList(shellState.collapsedProjectPaths.concat([path]));
  persistProjectNavState();
}

function expandProject(projectPath) {
  const path = String(projectPath || "").trim();
  if (!path) {
    return;
  }
  if (shellState.collapsedProjectPaths.indexOf(path) < 0) {
    return;
  }
  shellState.collapsedProjectPaths = shellState.collapsedProjectPaths.filter(function(item) {
    return item !== path;
  });
  persistProjectNavState();
  renderSessionList();
}

function uniqueStringList(values) {
  return Array.from(new Set((values || []).map(function(value) {
    return String(value || "").trim();
  }).filter(Boolean)));
}

function loadStoredProjectNames() {
  try {
    const parsed = JSON.parse(localStorage.getItem("agentHarnessShellProjectNames") || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function loadStoredProjectKinds() {
  try {
    const parsed = JSON.parse(localStorage.getItem("agentHarnessShellProjectKinds") || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    Object.keys(parsed).forEach(function(path) {
      const kind = parsed[path];
      if (kind !== "research-corpus") {
        delete parsed[path];
      }
    });
    return parsed;
  } catch {
    return {};
  }
}

function loadStoredStringList(key) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? uniqueStringList(parsed) : [];
  } catch {
    return [];
  }
}

function compactDateTime(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return "";
  }
  const now = Date.now();
  const elapsed = Math.max(0, now - date.getTime());
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (elapsed < hour) {
    return Math.max(1, Math.floor(elapsed / minute)) + "m";
  }
  if (elapsed < 12 * hour) {
    return Math.floor(elapsed / hour) + "h";
  }
  if (elapsed < 7 * day) {
    return Math.max(1, Math.floor(elapsed / day)) + "d";
  }
  if (elapsed < 14 * day) {
    return "1w";
  }
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric"
  });
}
`;
