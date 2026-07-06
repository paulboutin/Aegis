export const SHELL_RESEARCH_WORKSPACE_JS = `
function researchProjectEmptyActionsHtml(session) {
  const kind = conversationProjectKind(session);
  if (kind !== "research-corpus") {
    return "";
  }
  return "";
}

function isResearchProjectSession(session) {
  const kind = conversationProjectKind(session || {});
  return kind === "research-corpus";
}

function researchProjectRenderKey(session, messages, approvalItems) {
  const runId = researchProjectRunId(session);
  const runIds = researchProjectRunIds(session);
  const workspace = runId ? shellState.workspaceByRunId[runId] : null;
  const run = workspace && workspace.run ? workspace.run : {};
  const progress = workspace && workspace.progress && workspace.progress.taskSessions ? workspace.progress.taskSessions : {};
  const artifacts = researchArtifactItemsForRuns(runIds);
  const primaryResult = runId ? shellState.primaryResultByRunId[runId] : null;
  return [
    "research",
    shellState.conversationId || "",
    conversationProjectKind(session),
    runId || "",
    run.status || "",
    progress.completed || 0,
    progress.total || 0,
    artifacts.length,
    shellState.researchWorkspace.sourcesCollapsed ? "sources-collapsed" : "sources-open",
    shellState.researchWorkspace.studioCollapsed ? "studio-collapsed" : "studio-open",
    researchSourceQueueRenderKey(),
    researchSourceDiscoveryRenderKey(),
    primaryResult ? primaryResult.path || "" : "",
    primaryResult ? String(primaryResult.content || "").length : 0,
    shellState.sending ? "sending" : "idle",
    conversationMessagesRenderKey(messages),
    approvalQueueRenderKey(approvalItems)
  ].join(":");
}

function researchProjectWorkspaceHtml(session, messages, approvalItems) {
  shellState.researchWorkspace.noteDrafts = {};
  const kind = conversationProjectKind(session);
  const runId = researchProjectRunId(session);
  const runIds = researchProjectRunIds(session);
  const workspace = runId ? shellState.workspaceByRunId[runId] : null;
  const run = workspace && workspace.run ? workspace.run : null;
  const artifacts = researchArtifactItemsForRuns(runIds);
  const evidence = researchEvidenceArtifacts(artifacts);
  const outputs = researchOutputArtifacts(artifacts).concat(researchConversationNoteItems()).concat(researchProjectContextAssetItems());
  const checks = researchCheckArtifacts(artifacts);
  const title = conversationProjectName(session) || session.title || "Research project";
  const collapsedClass = (shellState.researchWorkspace.sourcesCollapsed ? " sources-collapsed" : "") +
    (shellState.researchWorkspace.studioCollapsed ? " studio-collapsed" : "");
  return "<section class='research-workspace" + collapsedClass + "' data-research-kind='" + escapeAttr(kind) + "' style='" + researchWorkspaceStyleAttr() + "'>" +
    researchSourcesPanelHtml(title, evidence, runId) +
    researchResizeHandleHtml("sources", "Resize sources") +
    researchCenterPanelHtml(session, messages, approvalItems, runId, workspace, run, artifacts, evidence, outputs, checks) +
    researchResizeHandleHtml("studio", "Resize studio") +
    researchStudioPanelHtml(kind, outputs, checks, runId) +
  "</section>";
}

function researchWorkspaceStyleAttr() {
  return "--research-sources-width:" + escapeAttr(String(researchPanelWidth("sources"))) + "px;--research-studio-width:" + escapeAttr(String(researchPanelWidth("studio"))) + "px";
}

function researchPanelWidth(panel) {
  const value = panel === "studio" ? shellState.researchWorkspace.studioWidth : shellState.researchWorkspace.sourcesWidth;
  const fallback = panel === "studio" ? 320 : 300;
  return Math.max(220, Math.min(460, Number(value) || fallback));
}

function researchResizeHandleHtml(panel, label) {
  return "<div class='workspace-resize-handle research-resize-handle " + escapeAttr(panel) + "' role='separator' aria-orientation='vertical' aria-label='" + escapeAttr(label) + "' data-research-resize='" + escapeAttr(panel) + "'></div>";
}

function applyResearchWorkspaceSizing() {
  const chatView = document.getElementById("shell-view-chat");
  if (!chatView) {
    return;
  }
  chatView.style.setProperty("--research-sources-width", String(researchPanelWidth("sources")) + "px");
  chatView.style.setProperty("--research-studio-width", String(researchPanelWidth("studio")) + "px");
}

function startResearchPanelResize(event, panel) {
  const targetPanel = panel === "studio" ? "studio" : "sources";
  if (targetPanel === "sources" && shellState.researchWorkspace.sourcesCollapsed || targetPanel === "studio" && shellState.researchWorkspace.studioCollapsed) {
    return;
  }
  event.preventDefault();
  const startX = event.clientX;
  const startWidth = researchPanelWidth(targetPanel);
  const storageKey = targetPanel === "studio" ? "agentHarnessResearchStudioWidth" : "agentHarnessResearchSourcesWidth";
  const onMove = function(moveEvent) {
    const delta = targetPanel === "studio" ? startX - moveEvent.clientX : moveEvent.clientX - startX;
    const nextWidth = Math.max(220, Math.min(460, startWidth + delta));
    if (targetPanel === "studio") {
      shellState.researchWorkspace.studioWidth = nextWidth;
    } else {
      shellState.researchWorkspace.sourcesWidth = nextWidth;
    }
    localStorage.setItem(storageKey, String(nextWidth));
    applyResearchWorkspaceSizing();
    document.querySelectorAll(".research-workspace").forEach(function(workspace) {
      workspace.style.setProperty(targetPanel === "studio" ? "--research-studio-width" : "--research-sources-width", String(nextWidth) + "px");
    });
  };
  const onUp = function() {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
}

function researchProjectRunId(session) {
  if (session && session.activeRunId) {
    return conversationDisplayRunId(session.activeRunId);
  }
  const events = shellState.conversation && Array.isArray(shellState.conversation.events) ? shellState.conversation.events : [];
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index] || {};
    if (event.runId && event.type === "run-link") {
      return conversationDisplayRunId(event.runId);
    }
  }
  return "";
}

function researchProjectRunIds(session) {
  const ids = [];
  if (session && session.activeRunId) {
    ids.push(session.activeRunId);
  }
  conversationRunIdsForSession(shellState.conversation).forEach(function(runId) {
    ids.push(runId);
  });
  researchSourceQueue().forEach(function(source) {
    if (source.processingRunId && source.processingRunId !== "pending") {
      ids.push(source.processingRunId);
    }
    if (source.processedRunId) {
      ids.push(source.processedRunId);
    }
  });
  return Array.from(new Set(ids.map(function(runId) {
    return conversationDisplayRunId(runId || "");
  }).filter(Boolean)));
}

function researchArtifactItemsForRuns(runIds) {
  const seen = new Set();
  return (runIds || []).flatMap(function(runId) {
    return researchArtifactItemsForRun(runId);
  }).filter(function(artifact) {
    const key = [artifact.runId || "", artifact.path || ""].join("::");
    if (!artifact.path || seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  }).sort(function(left, right) {
    return researchArtifactSortKey(left).localeCompare(researchArtifactSortKey(right));
  });
}

function researchArtifactItemsForRun(runId) {
  if (!runId) {
    return [];
  }
  const workspace = shellState.workspaceByRunId[runId] || {};
  const index = shellState.artifactIndexByRunId[runId] || workspace.artifacts || {};
  const artifacts = Array.isArray(index.artifacts)
    ? index.artifacts
    : Array.isArray(index.index)
      ? index.index
      : Array.isArray(index.all)
        ? index.all.map(function(pathname) { return { path: pathname }; })
        : [];
  const seen = new Set();
  return artifacts.filter(function(artifact) {
    const path = artifact && artifact.path ? String(artifact.path) : "";
    if (!path || seen.has(path) || !isResearchWorkspaceArtifact(artifact)) {
      return false;
    }
    seen.add(path);
    return true;
  }).map(function(artifact) {
    return Object.assign({}, artifact, { runId });
  }).sort(function(left, right) {
    return researchArtifactSortKey(left).localeCompare(researchArtifactSortKey(right));
  });
}

function isResearchWorkspaceArtifact(artifact) {
  const path = artifact && artifact.path ? String(artifact.path) : "";
  const normalized = path.toLowerCase();
  const purpose = artifact && artifact.purpose ? String(artifact.purpose).toLowerCase() : "";
  if (!path || isResearchOperationalArtifactPath(normalized) || isMachineReadableResearchArtifact(artifact)) {
    return false;
  }
  return purpose === "research-evidence" ||
    purpose === "final" ||
    normalized === "final/summary.md" ||
    normalized.indexOf("notes/") === 0 ||
    normalized.indexOf("briefs/") === 0 ||
    normalized.indexOf("qa/") === 0 ||
    normalized.indexOf("guides/") === 0 ||
    normalized.indexOf("pdf/") === 0 ||
    normalized.indexOf("decks/") === 0 ||
    normalized.indexOf("infographics/") === 0 ||
    normalized.indexOf("articles/") === 0 ||
    normalized.indexOf("research/") === 0 ||
    normalized.indexOf("memo") >= 0 ||
    normalized.indexOf("citation") >= 0 ||
    normalized.indexOf("research-verification") >= 0 ||
    normalized.indexOf("research-grounding") >= 0 ||
    normalized.indexOf("evidence") >= 0;
}

function isMachineReadableResearchArtifact(artifact) {
  const path = String(artifact && artifact.path || "").toLowerCase();
  const previewType = String(artifact && artifact.previewType || "").toLowerCase();
  return previewType === "json" ||
    path.endsWith(".json") ||
    path.endsWith(".ndjson") ||
    path.endsWith(".jsonl");
}

function isResearchOperationalArtifactPath(normalizedPath) {
  return normalizedPath.indexOf("coordinator/") === 0 ||
    normalizedPath.indexOf("tasks/") === 0 ||
    normalizedPath.indexOf("task-sessions/") === 0 ||
    normalizedPath.indexOf("sessions/") === 0 ||
    normalizedPath.indexOf("handoffs/") === 0 ||
    normalizedPath.indexOf("logs/") === 0 ||
    normalizedPath.indexOf("repairs/") === 0 ||
    normalizedPath === "workflow.json" ||
    normalizedPath === "manifest.json";
}

function researchArtifactSortKey(artifact) {
  const path = String(artifact && artifact.path || "");
  const group = researchArtifactGroup(artifact);
  const order = group === "memo" ? "1" : group === "studio" ? "2" : group === "note" ? "3" : group === "evidence" ? "4" : group === "check" ? "5" : "6";
  return order + ":" + path;
}

function researchArtifactGroup(artifact) {
  const path = String(artifact && artifact.path || "").toLowerCase();
  const purpose = String(artifact && artifact.purpose || "").toLowerCase();
  if (isResearchUploadedSourceArtifactPath(path)) {
    return "source";
  }
  if (path.indexOf("notes/") === 0) {
    return "note";
  }
  if (path.indexOf("briefs/") === 0 || path.indexOf("qa/") === 0 || path.indexOf("guides/") === 0 || path.indexOf("pdf/") === 0 || path.indexOf("decks/") === 0 || path.indexOf("infographics/") === 0 || path.indexOf("articles/") === 0) {
    return "studio";
  }
  if (path.indexOf("citation") >= 0 || path.indexOf("research-verification") >= 0 || path.indexOf("research-grounding") >= 0) {
    return "check";
  }
  if (purpose === "final" || path === "final/summary.md" || path.indexOf("memo") >= 0) {
    return "memo";
  }
  if (purpose === "research-evidence" || path.indexOf("evidence") >= 0) {
    return "evidence";
  }
  return "output";
}

function isResearchUploadedSourceArtifactPath(pathname) {
  return String(pathname || "").toLowerCase().indexOf("research/uploads/") === 0;
}

function researchEvidenceArtifacts(artifacts) {
  return (artifacts || []).filter(function(artifact) {
    return researchArtifactGroup(artifact) === "evidence";
  }).sort(function(left, right) {
    return researchEvidenceArtifactSortTime(right) - researchEvidenceArtifactSortTime(left) ||
      String(right && right.path || "").localeCompare(String(left && left.path || ""));
  });
}

function researchEvidenceArtifactSortTime(artifact) {
  const date = researchArtifactTimestampDate(artifact);
  return date ? date.getTime() : 0;
}

function researchCheckArtifacts(artifacts) {
  return (artifacts || []).filter(function(artifact) {
    return researchArtifactGroup(artifact) === "check";
  });
}

function researchOutputArtifacts(artifacts) {
  return (artifacts || []).filter(function(artifact) {
    const group = researchArtifactGroup(artifact);
    return group === "note" || group === "studio";
  });
}

function researchConversationNoteItems() {
  const events = shellState.conversation && Array.isArray(shellState.conversation.events)
    ? shellState.conversation.events
    : [];
  return events.filter(function(event) {
    return isResearchSavedNoteEvent(event) || isResearchStudioAssetEvent(event);
  }).map(function(event) {
    const metadata = event.metadata || {};
    const isAsset = isResearchStudioAssetEvent(event);
    const title = String(metadata.title || (isAsset ? "Research Studio asset" : "Saved research note"));
    const assetPath = String(metadata.path || "");
    return {
      conversationNote: true,
      conversationAsset: isAsset,
      eventId: event.id || "",
      path: assetPath || (isAsset ? "studio/" : "notes/") + (event.id || "conversation-note") + ".md",
      label: title,
      purpose: isAsset ? "research-studio-asset" : "note",
      previewType: String(metadata.previewType || "markdown"),
      content: String(metadata.content || ""),
      type: String(metadata.type || ""),
      storagePath: String(metadata.storagePath || ""),
      summary: title
    };
  });
}

function researchProjectContextAssetItems() {
  return researchProjectContextDocuments("research-asset").map(function(doc) {
    return {
      projectContextDocument: true,
      projectContextDocumentId: doc.id || "",
      path: doc.contentPath || "project-context/" + (doc.id || "research-asset") + ".md",
      label: doc.title || "Research Studio asset",
      purpose: "research-studio-asset",
      previewType: doc.previewType || "markdown",
      content: "",
      type: doc.metadata && doc.metadata.type ? String(doc.metadata.type) : "",
      storagePath: doc.contentPath || "",
      summary: doc.summary || doc.title || "Research Studio asset",
      updatedAt: doc.updatedAt || ""
    };
  });
}

function researchSourcesPanelHtml(title, evidence, runId) {
  const collapsed = Boolean(shellState.researchWorkspace.sourcesCollapsed);
  const queuedSources = researchSourceQueue();
  const discoveredSources = researchSourceDiscoveryQueue();
  const sourceCount = evidence.length + queuedSources.length;
  const queuedRows = queuedSources.length
    ? queuedSources.map(researchQueuedSourceRowHtml).join("")
    : "";
  const discoveredRows = discoveredSources.length
    ? "<div class='research-source-section-label'>Suggested sources</div>" + discoveredSources.map(researchDiscoveredSourceRowHtml).join("")
    : "";
  const evidenceRows = evidence.length > 0
    ? "<div class='research-source-section-label evidence-log'>Evidence Log</div>" + evidence.map(function(artifact) {
      return researchArtifactButtonHtml(runId, artifact, "research-source-row");
    }).join("")
    : "";
  const rows = discoveredRows || queuedRows || evidenceRows
    ? discoveredRows + (queuedRows ? "<div class='research-source-section-label'>Accepted sources</div>" + queuedRows : "") + evidenceRows
    : "<div class='research-empty-note'><i class='fa-regular fa-file-lines' aria-hidden='true'></i><p>Queue links and files here, then process the selected sources.</p></div>";
  const selectedSources = researchSelectedSourceQueue();
  const selectedCount = selectedSources.length;
  const processBlockedReason = researchProcessSelectedBlockedReason(selectedSources, { includeSending: false });
  const canProcessSelected = selectedCount > 0 && !processBlockedReason;
  const processTitle = processBlockedReason || (selectedCount ? "Process selected sources" : "Select at least one source to process");
  return "<aside class='research-panel research-sources-panel" + (collapsed ? " collapsed" : "") + "' data-source-count='" + escapeAttr(String(sourceCount)) + "'>" +
    "<header data-source-count='" + escapeAttr(String(sourceCount)) + "'><div><h2>Sources</h2><p>" + escapeHtml(String(sourceCount) + " source" + (sourceCount === 1 ? "" : "s")) + "</p></div><button class='panel-icon' type='button' data-research-panel-toggle='sources' aria-label='" + escapeAttr(collapsed ? "Expand sources" : "Collapse sources") + "' title='" + escapeAttr(collapsed ? "Expand sources" : "Collapse sources") + "'><i class='fa-solid fa-columns' aria-hidden='true'></i></button></header>" +
    "<form class='research-source-form research-source-dropzone' data-research-source-form>" +
      "<div class='research-drop-hint'><i class='fa-regular fa-file-lines' aria-hidden='true'></i><span>Drop PDFs, docs, images, or data files here</span></div>" +
      "<label><span>Add source</span><div class='research-source-combo'><input type='text' name='sourceUrl' inputmode='url' autocomplete='url' placeholder='Paste a web link' aria-label='Web source link'><button type='submit' aria-label='Queue web source' title='Queue web source'><i class='fa-solid fa-plus' aria-hidden='true'></i></button></div></label>" +
      "<label><span>Find web sources</span><div class='research-source-combo'><input type='search' name='sourceSearch' autocomplete='off' placeholder='Search for source data' aria-label='Search for web sources'><button type='submit' data-research-source-search aria-label='Search web sources' title='Search web sources'><i class='fa-solid fa-magnifying-glass' aria-hidden='true'></i></button></div></label>" +
      "<button class='research-add-button' type='button' data-research-add-sources><i class='fa-solid fa-upload' aria-hidden='true'></i>Upload files</button>" +
      "<button class='research-add-button primary' type='button' data-research-process-sources " + (canProcessSelected ? "" : "disabled") + " title='" + escapeAttr(processTitle) + "'><i class='fa-solid fa-wand-magic-sparkles' aria-hidden='true'></i>Process selected</button>" +
    "</form>" +
    "<div class='research-source-list' aria-label='Research sources for " + escapeAttr(title) + "'>" + rows + "</div>" +
  "</aside>";
}

function researchSourceQueue() {
  const key = shellState.conversationId || "draft";
  const map = shellState.researchWorkspace.sourceQueueByConversationId || {};
  if (!Array.isArray(map[key])) {
    map[key] = [];
  }
  shellState.researchWorkspace.sourceQueueByConversationId = map;
  hydrateResearchSourceQueueFromConversation(map[key]);
  hydrateResearchSourceQueueFromProjectContext(map[key]);
  return map[key];
}

function hydrateResearchSourceQueueFromProjectContext(queue) {
  const docs = researchProjectContextDocuments("research-source");
  docs.forEach(function(doc) {
    const source = researchSourceFromProjectContextDocument(doc);
    if (!source || queue.some(function(item) { return item.projectContextDocumentId === doc.id || item.id === source.id; })) {
      return;
    }
    queue.push(source);
  });
}

function researchProjectContextDocuments(documentType) {
  const session = shellState.conversation && shellState.conversation.session
    ? shellState.conversation.session
    : findConversationSession(shellState.conversationId);
  const projectPath = session && session.projectPath ? String(session.projectPath) : shellState.activeProjectPath || "";
  const docs = projectPath && shellState.projectContextByPath ? shellState.projectContextByPath[projectPath] : [];
  return (Array.isArray(docs) ? docs : []).filter(function(doc) {
    return doc && doc.status !== "archived" && (!documentType || doc.documentType === documentType);
  });
}

function researchSourceFromProjectContextDocument(doc) {
  const metadata = doc && doc.metadata && typeof doc.metadata === "object" ? doc.metadata : {};
  const raw = metadata.source && typeof metadata.source === "object" ? metadata.source : {};
  const source = normalizePersistedResearchSource(Object.assign({}, raw, {
    id: raw.id || doc.id,
    title: raw.title || doc.title,
    url: raw.url || doc.sourceUri || "",
    selected: raw.selected === false ? false : true
  }));
  if (!source) {
    return null;
  }
  source.projectContextDocumentId = doc.id;
  source.persisted = true;
  source.hydratedFromProjectContext = true;
  return source;
}

function researchSourceDiscoveryQueue() {
  const key = shellState.conversationId || "draft";
  const map = shellState.researchWorkspace.sourceDiscoveryByConversationId || {};
  if (!Array.isArray(map[key])) {
    map[key] = [];
  }
  shellState.researchWorkspace.sourceDiscoveryByConversationId = map;
  return map[key];
}

function researchSourceDiscoveryRenderKey() {
  return researchSourceDiscoveryQueue().map(function(source) {
    return [
      source.id || "",
      source.url || "",
      source.title || "",
      source.previewLoading ? "previewing" : "",
      source.searchQuery || ""
    ].join("|");
  }).join(",");
}

function hydrateResearchSourceQueueFromConversation(queue) {
  if (!Array.isArray(queue) || queue.some(function(source) { return source && source.hydratedFromConversation; })) {
    return;
  }
  researchPersistedSourcesFromConversation().forEach(function(persistedSource) {
    if (queue.some(function(source) { return source.id === persistedSource.id || source.url && source.url === persistedSource.url || source.attachmentId && source.attachmentId === persistedSource.attachmentId; })) {
      return;
    }
    queue.push(Object.assign({}, persistedSource, {
      hydratedFromConversation: true
    }));
  });
}

function researchPersistedSourcesFromConversation() {
  const events = shellState.conversation && Array.isArray(shellState.conversation.events)
    ? shellState.conversation.events
    : [];
  const byId = new Map();
  events.forEach(function(event) {
    const metadata = event && event.metadata ? event.metadata : {};
    const action = String(metadata.action || "");
    if (action === "research-source-added" && metadata.source) {
      const source = normalizePersistedResearchSource(metadata.source);
      if (source && source.id) {
        byId.set(source.id, source);
      }
      return;
    }
    if (action === "research-source-updated") {
      const sourceId = String(metadata.sourceId || "");
      if (!sourceId || !byId.has(sourceId)) {
        return;
      }
      byId.set(sourceId, Object.assign({}, byId.get(sourceId), metadata.patch || {}));
      return;
    }
    if (action === "research-source-removed") {
      byId.delete(String(metadata.sourceId || ""));
    }
  });
  return Array.from(byId.values());
}

function normalizePersistedResearchSource(raw) {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const type = raw.type === "file" ? "file" : raw.type === "url" ? "url" : "";
  if (!type) {
    return null;
  }
  return {
    id: String(raw.id || "source_" + Math.abs(hashResearchSourceId(raw.url || raw.name || raw.attachmentId || "source"))),
    type,
    url: raw.url ? String(raw.url) : "",
    title: raw.title ? String(raw.title) : "",
    name: raw.name ? String(raw.name) : "",
    size: Number(raw.size || raw.sizeBytes || 0) || 0,
    mimeType: raw.mimeType ? String(raw.mimeType) : "",
    selected: raw.selected === false ? false : true,
    attachmentId: raw.attachmentId ? String(raw.attachmentId) : "",
    attachmentPath: raw.attachmentPath ? String(raw.attachmentPath) : "",
    conversationId: raw.conversationId ? String(raw.conversationId) : "",
    contentPreview: raw.contentPreview ? String(raw.contentPreview) : "",
    processingRunId: raw.processingRunId ? String(raw.processingRunId) : "",
    processingStartedAt: raw.processingStartedAt ? String(raw.processingStartedAt) : "",
    processedRunId: raw.processedRunId ? String(raw.processedRunId) : "",
    processedAt: raw.processedAt ? String(raw.processedAt) : "",
    persisted: true,
    titleLoading: false
  };
}

function serializableResearchSource(source) {
  return {
    id: String(source.id || ""),
    type: source.type === "file" ? "file" : "url",
    url: source.url ? String(source.url) : undefined,
    title: source.title ? String(source.title) : undefined,
    name: source.name ? String(source.name) : undefined,
    size: Number(source.size || 0) || undefined,
    mimeType: source.mimeType ? String(source.mimeType) : undefined,
    selected: source.selected === false ? false : true,
    attachmentId: source.attachmentId ? String(source.attachmentId) : undefined,
    attachmentPath: source.attachmentPath ? String(source.attachmentPath) : undefined,
    conversationId: source.conversationId ? String(source.conversationId) : undefined,
    contentPreview: source.contentPreview ? String(source.contentPreview) : undefined,
    processingRunId: source.processingRunId ? String(source.processingRunId) : undefined,
    processingStartedAt: source.processingStartedAt ? String(source.processingStartedAt) : undefined,
    processedRunId: source.processedRunId ? String(source.processedRunId) : undefined,
    processedAt: source.processedAt ? String(source.processedAt) : undefined
  };
}

async function appendResearchSourceQueueEvent(action, payload, targetConversationId) {
  const conversationId = targetConversationId || await ensureActiveResearchConversation("Research sources");
  const result = await shellRequest("/coordinator/conversations/" + encodeURIComponent(conversationId) + "/events", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      source: "system",
      type: "status",
      content: researchSourceQueueEventContent(action, payload),
      metadata: Object.assign({ action }, payload || {})
    })
  });
  if (researchConversationBecameStale(conversationId)) {
    return result;
  }
  shellState.conversation = result;
  if (typeof rememberConversationDetails === "function") {
    rememberConversationDetails(result);
  }
  return result;
}

async function ensureActiveResearchConversation(seed) {
  const existingConversationId = shellState.conversationId || "";
  if (existingConversationId) {
    const session = researchConversationSessionForId(existingConversationId);
    if (!isResearchProjectSession(session)) {
      throw new Error("Select a research project before updating sources.");
    }
    return existingConversationId;
  }
  const payload = activeProjectSessionPayload();
  if (payload.projectKind !== "research-corpus") {
    throw new Error("Select a research project before updating sources.");
  }
  const pendingConversationId = await waitForActiveSessionCreate();
  if (pendingConversationId) {
    const session = researchConversationSessionForId(pendingConversationId);
    if (!isResearchProjectSession(session)) {
      throw new Error("Select a research project before updating sources.");
    }
    return pendingConversationId;
  }
  const created = await shellRequest("/coordinator/conversations", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(Object.assign({
      title: "Untitled session",
      origin: "dashboard",
      createInitialEvent: false
    }, payload))
  });
  shellState.conversationId = created.session.id;
  localStorage.setItem("agentHarnessShellConversationId", shellState.conversationId);
  shellState.conversation = created;
  if (typeof rememberConversationDetails === "function") {
    rememberConversationDetails(created);
  }
  upsertConversationSession(created.session);
  return shellState.conversationId;
}

function researchConversationSessionForId(conversationId) {
  const id = String(conversationId || "");
  if (shellState.conversation && shellState.conversation.session && shellState.conversation.session.id === id) {
    return shellState.conversation.session;
  }
  return findConversationSession(id);
}

function researchConversationBecameStale(targetConversationId) {
  return Boolean(targetConversationId) && String(targetConversationId) !== String(shellState.conversationId || "");
}

function researchSourceQueueEventContent(action, payload) {
  const source = payload && payload.source ? payload.source : {};
  if (action === "research-source-added") {
    return "Queued research source: " + String(source.title || source.name || source.url || "source");
  }
  if (action === "research-source-removed") {
    return "Removed research source.";
  }
  if (action === "research-source-updated") {
    return "Updated research source.";
  }
  return "Updated research sources.";
}

function extractResearchPromptSourceUrls(content) {
  const text = String(content || "").split("\\n\\n---\\nResearch response requirements:")[0];
  const matches = text.match(/https?:\\/\\/[^\\s)]+/gi) || [];
  return Array.from(new Set(matches.map(function(url) {
    return url.replace(/[.,;]+$/, "");
  }).filter(function(url) {
    return !isResearchInstructionExampleUrl(url);
  })));
}

function extractResearchPromptSourceFiles(content) {
  const text = String(content || "");
  const filesSection = text.split("Selected files:\\n")[1] || "";
  return filesSection.split("\\n").map(function(line) {
    return line.replace(/^[-*]\\s+/, "").trim();
  }).filter(function(line) {
    return line && line.indexOf("http://") !== 0 && line.indexOf("https://") !== 0;
  });
}

function hashResearchSourceId(value) {
  let hash = 0;
  String(value || "").split("").forEach(function(character) {
    hash = ((hash << 5) - hash) + character.charCodeAt(0);
    hash |= 0;
  });
  return hash;
}

function researchSelectedSourceQueue() {
  return researchSourceQueue().filter(function(source) {
    return source && source.selected !== false;
  });
}

function researchProcessSelectedBlockedReason(selectedSources, options) {
  const includeSending = !options || options.includeSending !== false;
  const selected = selectedSources || [];
  if (!selected.length) {
    return "Select at least one source to process.";
  }
  if (includeSending && shellState.sending) {
    return "Waiting for the current message to finish.";
  }
  if (selected.some(function(source) { return source.uploading; })) {
    return "Wait for source uploads to finish.";
  }
  if (selected.some(function(source) { return researchSourceIsProcessing(source); })) {
    return "Selected sources are already being processed.";
  }
  if (!selected.some(function(source) { return researchSourceNeedsProcessing(source); })) {
    return "Selected sources have already been processed. Add or select new sources to process more.";
  }
  return "";
}

function researchProcessingRequestDraft() {
  const input = document.getElementById("chat-input");
  const draft = input ? input.value.trim() : "";
  if (draft) {
    return draft;
  }
  return latestResearchUserRequestFromConversation();
}

function latestResearchUserRequestFromConversation() {
  const events = shellState.conversation && Array.isArray(shellState.conversation.events)
    ? shellState.conversation.events
    : [];
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (!event || event.source !== "user" || event.type !== "message") {
      continue;
    }
    const content = typeof conversationEventDisplayContent === "function"
      ? conversationEventDisplayContent(event)
      : normalizeMessageContent(event.content || "");
    const request = String(content || "").trim();
    if (request && !researchMessageIsProcessSelectedTemplate(request)) {
      return request;
    }
  }
  return "";
}

function researchMessageIsProcessSelectedTemplate(content) {
  const text = String(content || "").trim().toLowerCase();
  return text.indexOf("inspect the selected research sources") === 0 ||
    text.indexOf("process the selected research sources") === 0;
}

function researchSourceNeedsProcessing(source) {
  return !!(source && !researchSourceIsProcessing(source) && !researchSourceIsProcessed(source));
}

function researchSourceIsProcessing(source) {
  if (!source || !source.processingRunId) {
    return false;
  }
  const run = linkedRunById(source.processingRunId);
  return !run || !run.status || !isTerminalRunStatus(run.status);
}

function researchSourceIsProcessed(source) {
  if (!source) {
    return false;
  }
  if (source.processedRunId) {
    return true;
  }
  if (source.processingRunId) {
    const run = linkedRunById(source.processingRunId);
    return !!(run && run.status && isTerminalRunStatus(run.status));
  }
  return false;
}

function researchSourceQueueRenderKey() {
  return researchSourceQueue().map(function(source) {
    return [
      source.id || "",
      source.type || "",
      source.url || source.name || "",
      source.title || "",
      source.titleLoading ? "loading" : "",
      source.selected === false ? "0" : "1",
      source.processingRunId || "",
      source.processedRunId || "",
      researchSourceIsProcessing(source) ? "processing" : researchSourceIsProcessed(source) ? "processed" : "new"
    ].join("|");
  }).join(",");
}

function researchQueuedSourceRowHtml(source) {
  const processing = researchSourceIsProcessing(source);
  const processed = researchSourceIsProcessed(source);
  const icon = processing ? "fa-solid fa-circle-notch workflow-spin" : processed ? "fa-solid fa-check" : source.type === "url" ? "fa-solid fa-link" : researchFileIcon(source.name || "");
  const label = source.type === "url" ? (source.title || source.url) : source.name;
  const sourceMeta = source.type === "url"
    ? [source.titleLoading ? "Loading title..." : "Web link", source.url].filter(Boolean).join(" · ")
    : [source.uploading ? "Uploading..." : source.uploadError ? "Upload failed" : source.mimeType || "File", source.size ? formatBytes(source.size) : ""].filter(Boolean).join(" · ");
  const meta = [processing ? "Processing..." : processed ? "Processed" : "", sourceMeta].filter(Boolean).join(" · ");
  return "<div class='research-source-row queued" + (source.uploading ? " uploading" : "") + (source.uploadError ? " error" : "") + (processing ? " processing" : "") + (processed ? " processed" : "") + "' data-research-source-id='" + escapeAttr(source.id || "") + "'>" +
    "<label class='research-source-check'><input type='checkbox' data-research-source-select='" + escapeAttr(source.id || "") + "' " + (source.selected === false ? "" : "checked") + " aria-label='Include " + escapeAttr(label || "source") + "' " + (processing ? "disabled" : "") + "></label>" +
    "<span class='research-artifact-icon'><i class='" + escapeAttr(icon) + "' aria-hidden='true'></i></span>" +
    "<span class='research-source-copy' title='" + escapeAttr(source.url || source.name || "") + "'><button class='research-source-title-link' type='button' data-research-source-open='" + escapeAttr(source.id || "") + "'>" + escapeHtml(label || "Queued source") + "</button><small>" + escapeHtml(meta) + "</small></span>" +
    "<button type='button' class='research-source-remove' data-research-source-remove='" + escapeAttr(source.id || "") + "' aria-label='Remove source' title='Remove source'><i class='fa-solid fa-xmark' aria-hidden='true'></i></button>" +
  "</div>";
}

function researchDiscoveredSourceRowHtml(source) {
  const label = source.title || source.url || "Suggested source";
  const url = source.url || "";
  const meta = [source.previewLoading ? "Loading preview..." : researchSourceHost(url), source.snippet || ""].filter(Boolean).join(" · ");
  return "<div class='research-source-row discovered" + (source.previewLoading ? " loading" : "") + "' data-research-source-candidate-id='" + escapeAttr(source.id || "") + "'>" +
    "<span class='research-artifact-icon'><i class='fa-solid fa-magnifying-glass' aria-hidden='true'></i></span>" +
    "<span class='research-source-copy' title='" + escapeAttr(url) + "'><strong>" + escapeHtml(label) + "</strong><small>" + escapeHtml(meta) + "</small></span>" +
    "<span class='research-source-actions'>" +
      "<button type='button' data-research-source-preview='" + escapeAttr(source.id || "") + "' aria-label='View source before accepting' title='View source'><i class='fa-regular fa-eye' aria-hidden='true'></i></button>" +
      "<button type='button' data-research-source-dismiss='" + escapeAttr(source.id || "") + "' aria-label='Dismiss source' title='Dismiss source'><i class='fa-solid fa-xmark' aria-hidden='true'></i></button>" +
    "</span>" +
  "</div>";
}

function researchSourceHost(sourceUrl) {
  try {
    return new URL(sourceUrl).hostname;
  } catch {
    return "";
  }
}

function researchFileIcon(name) {
  const normalized = String(name || "").toLowerCase();
  if (/\\.pdf$/.test(normalized)) return "fa-regular fa-file-pdf";
  if (/\\.(png|jpe?g|gif|webp|svg)$/.test(normalized)) return "fa-regular fa-file-image";
  if (/\\.(csv|tsv|xls|xlsx)$/.test(normalized)) return "fa-regular fa-file-excel";
  if (/\\.(ppt|pptx)$/.test(normalized)) return "fa-regular fa-file-powerpoint";
  if (/\\.(doc|docx|md|txt|html)$/.test(normalized)) return "fa-regular fa-file-lines";
  return "fa-regular fa-file";
}

function researchCenterPanelHtml(session, messages, approvalItems, runId, workspace, run, artifacts, evidence, outputs, checks) {
  const kind = conversationProjectKind(session);
  const status = run && run.status ? String(run.status) : "";
  const hasRun = Boolean(runId);
  const isActive = hasRun && status && !isTerminalRunStatus(status);
  const isFailed = status === "failed" || status === "canceled";
  const primaryResult = runId ? shellState.primaryResultByRunId[runId] : null;
  const headerMeta = [
    "Research corpus",
    evidence.length ? String(evidence.length) + " sources" : "",
    status ? titleCase(status) : ""
  ].filter(Boolean).join(" · ");
  const visibleMessages = researchDisplayMessages(messages);
  const body = !hasRun
    ? visibleMessages.length || shellState.sending
      ? ""
      : researchBlankCanvasHtml(session)
    : isActive
      ? researchProgressHtml(runId, workspace, outputs, checks)
      : isFailed
        ? researchFailedHtml(runId, run)
        : researchCompletedSummaryHtml(runId, primaryResult, artifacts, evidence, outputs, checks);
  const citationArtifacts = researchCitationArtifacts(artifacts, outputs);
  const visibleThread = researchConversationMessagesHtml(visibleMessages, approvalItems, runId, citationArtifacts);
  return "<section class='research-center-panel'>" +
    "<header class='research-center-header'><div><h1>" + escapeHtml(session.title || conversationProjectName(session) || "Research project") + "</h1><p>" + escapeHtml(headerMeta) + "</p></div>" +
      (hasRun ? "<button class='quiet-button' type='button' data-open-inspector-run-id='" + escapeAttr(runId) + "'>Run details</button>" : "") +
    "</header>" +
    "<div class='research-center-scroll'>" + body + visibleThread + "</div>" +
  "</section>";
}

function researchBlankCanvasHtml(session) {
  const selectedToProcess = researchSelectedSourceQueue().filter(researchSourceNeedsProcessing);
  if (selectedToProcess.length) {
    const sourceLabel = String(selectedToProcess.length) + " selected source" + (selectedToProcess.length === 1 ? "" : "s");
    return "<div class='research-blank-canvas'>" +
      "<article class='message agent research-start-message'>" +
        "<div class='message-body'>" +
          "<div class='chat-text markdown-body'>" +
            "<h2>Sources are ready.</h2>" +
            "<p>" + escapeHtml(sourceLabel) + " are selected in the Sources panel. Send a note about what you want to learn, then confirm processing so I can read them with that goal in mind.</p>" +
          "</div>" +
        "</div>" +
      "</article>" +
    "</div>";
  }
  return "<div class='research-blank-canvas'>" +
    "<article class='message agent research-start-message'>" +
      "<div class='message-body'>" +
        "<div class='chat-text markdown-body'>" +
          "<h2>Start by finding sources.</h2>" +
          "<p>Search for source data, review suggested results, then accept the sources you want in the corpus. You can also paste links or upload files before processing the selected source set.</p>" +
        "</div>" +
      "</div>" +
    "</article>" +
  "</div>";
}

function researchProgressHtml(runId, workspace, outputs, checks) {
  const sessions = workspace && Array.isArray(workspace.taskSessions) ? workspace.taskSessions : [];
  const progress = workspace && workspace.progress && workspace.progress.taskSessions ? workspace.progress.taskSessions : {};
  const rows = sessions.filter(shouldShowAgentWorkstreamSession).slice(0, 5).map(function(item) {
    const session = item.session || {};
    const status = session.status || (item.progress && item.progress.statusLabel) || "queued";
    const action = currentSessionAction(item, workspace);
    return "<div class='research-progress-row'>" +
      "<span class='research-status-dot " + escapeAttr(status) + "'></span>" +
      "<div><strong>" + escapeHtml(sessionRoleLabel(session.role, workspace)) + "</strong><p>" + escapeHtml(truncateMiddle(action, 112)) + "</p></div>" +
      "<small>" + escapeHtml(status) + "</small>" +
    "</div>";
  }).join("");
  return "<div class='research-progress-card'>" +
    "<div class='research-card-kicker'>" + thinkingDotsHtml("Building research brief") + "</div>" +
    "<h2>Processing the project material</h2>" +
    "<p>The main workspace will update with the cited brief and source artifacts as soon as they are produced.</p>" +
    "<div class='research-progress-meter'><span style='width: " + escapeAttr(researchProgressPercent(progress)) + "%'></span></div>" +
    "<div class='research-progress-meta'>" +
      "<span>" + escapeHtml(String(progress.completed || 0) + "/" + String(progress.total || 0) + " tasks complete") + "</span>" +
      "<span>" + escapeHtml(String(outputs.length) + " outputs") + "</span>" +
      "<span>" + escapeHtml(String(checks.length) + " checks") + "</span>" +
    "</div>" +
    (rows ? "<div class='research-progress-list'>" + rows + "</div>" : "<p class='muted'>Waiting for the first research task to report progress.</p>") +
    "<button class='quiet-button' type='button' data-open-inspector-run-id='" + escapeAttr(runId) + "'>Inspect agent work</button>" +
  "</div>";
}

function researchProgressPercent(progress) {
  const total = Math.max(1, Number(progress && progress.total) || 0);
  const completed = Math.max(0, Number(progress && progress.completed) || 0);
  return String(Math.max(6, Math.min(100, Math.round((completed / total) * 100))));
}

function researchFailedHtml(runId, run) {
  return "<div class='research-progress-card failed'>" +
    "<div class='research-card-kicker'>Research run stopped</div>" +
    "<h2>The brief did not complete.</h2>" +
    "<p>" + escapeHtml(run && run.error ? run.error : "Open the run details to inspect the failure and decide whether to retry.") + "</p>" +
    "<button class='quiet-button' type='button' data-open-inspector-run-id='" + escapeAttr(runId) + "'>Open run details</button>" +
  "</div>";
}

function researchCompletedSummaryHtml(runId, primaryResult, artifacts, evidence, outputs, checks) {
  const summaryContent = primaryResult && primaryResult.content ? excerptMarkdown(primaryResult.content, 3600) : "";
  const citationArtifacts = researchCitationArtifacts(artifacts, outputs);
  const summary = primaryResult && primaryResult.content
    ? "<div class='research-summary-content run-answer'>" + renderResearchMarkdown(summaryContent, runId, citationArtifacts) + "</div>" +
      researchResponseActionsHtml(runId, "Initial research summary", primaryResult.content, primaryResult.path || "")
    : "<p class='muted'>The research run completed, but no chat summary is available yet.</p>";
  return "<div class='research-summary-card'>" +
    summary +
    researchQuestionSuggestionsHtml(summaryContent, citationArtifacts) +
  "</div>";
}

function researchCitationArtifacts(artifacts, extraArtifacts) {
  const seen = new Set();
  return (artifacts || []).concat(extraArtifacts || []).filter(function(artifact) {
    const key = artifact && artifact.path ? artifact.path : artifact && artifact.eventId ? "event:" + artifact.eventId : "";
    if (!key || seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function researchQuestionSuggestionsHtml(summaryContent, artifacts) {
  const questions = buildResearchQuestionSuggestions(summaryContent, artifacts);
  return "<div class='research-question-suggestions'>" + questions.map(function(question) {
    return "<button type='button' data-research-question='" + escapeAttr(question) + "'>" + escapeHtml(question) + "</button>";
  }).join("") + "</div>";
}

function buildResearchQuestionSuggestions(summaryContent, artifacts) {
  const text = String(summaryContent || "").replace(/[#*_\`>\\[\\]()]/g, " ");
  const questions = [
    "What are the strongest findings in this source set?",
    /gap|missing|weak|unclear/i.test(text) ? "Which source gaps should I fill first?" : "Which claims need stronger support?",
    "What follow-up questions are most important to answer next?"
  ];
  return Array.from(new Set(questions)).slice(0, 3);
}

function researchDisplayMessages(messages) {
  return (messages || []).filter(function(message) {
    return !isResearchProcessPromptMessage(message) && !isResearchSavedNoteEvent(message) && !isResearchStudioAssetEvent(message) && !isResearchSourceQueueEvent(message) && !isResearchStatusEvent(message);
  });
}

function isResearchStatusEvent(message) {
  return Boolean(message && message.type === "status");
}

function isResearchSavedNoteEvent(message) {
  return Boolean(message && message.metadata && message.metadata.action === "research-note-saved");
}

function isResearchStudioAssetEvent(message) {
  return Boolean(message && message.metadata && message.metadata.action === "research-studio-asset-saved");
}

function isResearchSourceQueueEvent(message) {
  const action = message && message.metadata ? String(message.metadata.action || "") : "";
  return action === "research-source-added" || action === "research-source-updated" || action === "research-source-removed";
}

function isResearchProcessPromptMessage(message) {
  if (!message || message.source !== "user" || message.type !== "message") {
    return false;
  }
  if (message.metadata && message.metadata.researchContext && message.metadata.researchContext.sourceAction === "process-selected-sources") {
    return true;
  }
  const content = String(message.content || "");
  return content.indexOf("Inspect the selected research sources and write a concise, polished summary of the content.") === 0 &&
    (content.indexOf("Selected web links:") >= 0 || content.indexOf("Selected files:") >= 0);
}

function isInitialProcessedResearchSummaryMessage(event) {
  const events = shellState.conversation && Array.isArray(shellState.conversation.events)
    ? shellState.conversation.events
    : [];
  let waitingForSummary = false;
  let sawSummaryAfterProcess = false;
  for (const item of events) {
    if (isResearchProcessPromptMessage(item)) {
      waitingForSummary = true;
      sawSummaryAfterProcess = false;
      continue;
    }
    if (!item || item.source !== "coordinator" || item.type !== "message" || isResearchStudioAssetEvent(item) || isResearchSavedNoteEvent(item)) {
      continue;
    }
    if (item.id && event && event.id && item.id === event.id) {
      return waitingForSummary && !sawSummaryAfterProcess;
    }
    if (waitingForSummary) {
      sawSummaryAfterProcess = true;
    }
  }
  return false;
}

function researchConversationMessagesHtml(messages, approvalItems, runId, citationArtifacts) {
  const chatMessages = (messages || []).filter(function(message) {
    if (message.type === "run-link") {
      return false;
    }
    if (message.runId && message.source !== "user" && message.source !== "audio") {
      return false;
    }
    return true;
  });
  const pendingHtml = shellState.sending
    ? "<article class='message agent system pending' data-pending-coordinator='true'><div class='message-body'>" + thinkingDotsHtml("Thinking") + "</div></article>"
    : "";
  const html = chatMessages.map(function(message) {
    return researchMessageHtml(message, runId, citationArtifacts || []);
  }).join("") + pendingHtml + (approvalItems || []).map(approvalQueueMessageHtml).join("");
  return html ? "<div class='research-chat-thread'>" + html + "</div>" : "";
}

function researchMessageHtml(event, runId, citationArtifacts) {
  if (!event || event.source !== "coordinator" || event.type !== "message") {
    return messageHtml(event);
  }
  const content = sanitizeResearchResponseContent(conversationEventDisplayContent(event));
  const title = firstResearchHeading(content) || "Saved research response";
  const suggestions = isInitialProcessedResearchSummaryMessage(event)
    ? researchQuestionSuggestionsHtml(content, citationArtifacts || [])
    : "";
  return "<article class='message agent research-message' data-message-event-id='" + escapeAttr(event.id || "") + "'>" +
    "<div class='message-body'>" +
      "<div class='chat-text markdown-body'>" + renderResearchMarkdown(content, runId, citationArtifacts || []) + "</div>" +
      researchResponseActionsHtml(runId, title, content, event.id || "") +
      suggestions +
    "</div>" +
  "</article>";
}

function renderResearchMarkdown(content, runId, citationArtifacts) {
  const artifacts = citationArtifacts || [];
  return renderMarkdown(rewriteResearchCitationMarkdown(addFallbackResearchCitations(sanitizeResearchResponseContent(content), artifacts), runId, artifacts));
}

function sanitizeResearchResponseContent(content) {
  const cleaned = [];
  let skippingInstructionBlock = false;
  String(content || "").split("\\n").forEach(function(line) {
    const trimmed = line.trim();
    const normalized = trimmed.toLowerCase();
    if (/^#{1,6}\\s/.test(trimmed)) {
      skippingInstructionBlock = false;
    }
    if (isResearchInstructionLine(trimmed)) {
      skippingInstructionBlock = true;
      return;
    }
    if (skippingInstructionBlock) {
      if (/^#{1,6}\\s/.test(trimmed)) {
        cleaned.push(line);
      }
      return;
    }
    if (normalized.indexOf("citations to include in final user-facing response") === 0 ||
      normalized.indexOf("final user-facing response should") === 0 ||
      normalized.indexOf("do not include this instruction") === 0) {
      return;
    }
    cleaned.push(line);
  });
  return cleaned.join("\\n").trim();
}

function rewriteResearchCitationMarkdown(content, runId, citationArtifacts) {
  let markdown = String(content || "");
  const artifactByLabel = researchCitationArtifactMap(citationArtifacts || []);
  const protectedArtifactLinks = [];
  markdown = markdown.replace(/\\[[^\\]]{1,120}\\]\\(artifact:[^)]+\\)/g, function(match) {
    const token = "%%RESEARCH_ARTIFACT_LINK_" + String(protectedArtifactLinks.length) + "%%";
    protectedArtifactLinks.push(match);
    return token;
  });
  markdown = markdown.replace(/\\[([^\\]]{1,100})\\]\\((?!artifact:)([^)]+)\\)/g, function(match) {
    return match;
  });
  markdown = markdown.replace(/\\[([^\\]]{1,80})\\](?!\\()/g, function(match, label) {
    const normalized = normalizeResearchCitationLabel(label);
    const directArtifact = findResearchCitationArtifact(artifactByLabel, normalized, label);
    const artifact = directArtifact || (looksLikeGenericCitationLabel(label) ? artifactByLabel.source || artifactByLabel.evidence || artifactByLabel.memo : null);
    if (!artifact || !artifact.path || !looksLikeCitationLabel(label, artifact)) {
      return match;
    }
    const pageNumber = researchCitationPageNumber(label);
    return "[" + label + "](artifact:" + artifact.path + (pageNumber ? "#page=" + String(pageNumber) : "") + ")";
  });
  markdown = markdown.replace(/\\[[^\\]]{1,120}\\]\\(artifact:[^)]+\\)/g, function(match) {
    const token = "%%RESEARCH_ARTIFACT_LINK_" + String(protectedArtifactLinks.length) + "%%";
    protectedArtifactLinks.push(match);
    return token;
  });
  markdown = markdown.replace(/\\b((?:research|final|notes)\\/[^\\s)\\]]+\\.(?:md|txt|csv))\\b/g, function(match, pathname) {
    return "[" + pathname + "](artifact:" + pathname + ")";
  });
  protectedArtifactLinks.forEach(function(link, index) {
    markdown = markdown.replace("%%RESEARCH_ARTIFACT_LINK_" + String(index) + "%%", link);
  });
  return normalizeResearchCitationSpacing(markdown);
}

function normalizeResearchCitationSpacing(markdown) {
  return String(markdown || "").replace(/([^\\s([{])((?:\\[[^\\]]{1,120}\\]\\(artifact:[^)]+\\)))/g, "$1 $2");
}

function researchArtifactPathFromHref(href) {
  let value = decodeURIComponent(String(href || "")).replace(/#.*/, "");
  while (/^artifact:/i.test(value)) {
    value = value.replace(/^artifact:/i, "");
  }
  const nestedArtifact = value.match(/\\(artifact:([^)]+)\\)/i);
  if (nestedArtifact && nestedArtifact[1]) {
    value = nestedArtifact[1];
    while (/^artifact:/i.test(value)) {
      value = value.replace(/^artifact:/i, "");
    }
  }
  return value;
}

function researchArtifactPageFromHref(href) {
  const value = decodeURIComponent(String(href || ""));
  const match = value.match(/#page=(\\d+)/i);
  return match ? Number(match[1]) : 0;
}

function addFallbackResearchCitations(content, artifacts) {
  const markdown = String(content || "");
  if (/\\]\\(artifact:/i.test(markdown) || /\\[(?:\\d+|o\\d+|source|evidence|memo|summary)\\]/i.test(markdown)) {
    return markdown;
  }
  const originalSources = researchOriginalSourceReferences();
  if (originalSources.length > 0) {
    return appendFallbackCitationToResearchLines(markdown, function(index) {
      return originalResearchSourceCitation(originalSources[index % originalSources.length]);
    });
  }
  const fallback = (artifacts || []).find(function(artifact) {
    return researchArtifactGroup(artifact) === "evidence";
  }) || (artifacts || []).find(function(artifact) {
    return artifact && artifact.path;
  });
  if (!fallback || !fallback.path) {
    return markdown;
  }
  return appendFallbackCitationToResearchLines(markdown, function() {
    return " [source](artifact:" + fallback.path + ")";
  });
}

function appendFallbackCitationToResearchLines(markdown, citationForIndex) {
  let citationIndex = 0;
  return String(markdown || "").split("\\n").map(function(line) {
    const trimmed = line.trim();
    if (!trimmed || isResearchInstructionLine(trimmed) || /^#{1,6}\\s/.test(trimmed) || line.indexOf(String.fromCharCode(96) + String.fromCharCode(96) + String.fromCharCode(96)) === 0 || /\\]\\(/.test(line)) {
      return line;
    }
    const citation = citationForIndex(citationIndex);
    citationIndex += 1;
    if (line.indexOf("- ") === 0) {
      return line + citation;
    }
    return line + citation;
  }).join("\\n");
}

function isResearchInstructionLine(line) {
  const normalized = String(line || "").trim().toLowerCase();
  return normalized === "requirements:" ||
    normalized === "selected web links:" ||
    normalized === "selected files:" ||
    normalized.indexOf("research response requirements:") === 0 ||
    normalized.indexOf("attached files provided by the user:") === 0 ||
    normalized.indexOf("current readable research artifacts:") === 0 ||
    normalized.indexOf("original research sources available for citation:") === 0 ||
    normalized.indexOf("- write the answer directly in this chat") === 0 ||
    normalized.indexOf("- include inline citations") === 0 ||
    normalized.indexOf("- cite web links") === 0 ||
    normalized.indexOf("- cite web sources") === 0 ||
    normalized.indexOf("- cite uploaded files") === 0 ||
    normalized.indexOf("- if a sentence or bullet combines multiple sources") === 0 ||
    normalized.indexOf("- if a claim combines multiple sources") === 0 ||
    normalized.indexOf("- do not show workflow plans") === 0 ||
    normalized.indexOf("- do not include notes to yourself") === 0 ||
    normalized.indexOf("- never include internal instructions") === 0;
}

function researchOriginalSourceReferences() {
  const references = [];
  const seen = new Set();
  researchSourceQueue().forEach(function(source) {
    if (!source || !researchSourceIsProcessed(source)) {
      return;
    }
    const key = source.type === "url" ? source.url : source.name;
    if (!key || seen.has(key)) {
      return;
    }
    seen.add(key);
    references.push(source);
  });
  return references;
}

function isResearchInstructionExampleUrl(url) {
  try {
    const parsed = new URL(String(url || ""));
    return /(^|\\.)example\\.(com|org|net)$/i.test(parsed.hostname);
  } catch (_error) {
    return /https?:\\/\\/example\\.(com|org|net)\\b/i.test(String(url || ""));
  }
}

function originalResearchSourceCitation(source) {
  if (source && source.type === "url" && source.url) {
    const label = source.title && !source.titleLoading ? source.title : researchSourceFallbackTitle(source.url);
    return " [" + escapeMarkdownLinkText(label || "source") + "](" + source.url + ")";
  }
  if (source && source.name) {
    return " [" + escapeMarkdownLinkText(source.name) + "]";
  }
  return " [source]";
}

function escapeMarkdownLinkText(value) {
  return String(value || "source").replace(/[\\[\\]]/g, "").trim() || "source";
}

function researchCitationArtifactMap(artifacts) {
  const map = {};
  (artifacts || []).forEach(function(artifact, index) {
    if (!artifact || !artifact.path) {
      return;
    }
    const group = researchArtifactGroup(artifact);
    if (!map[String(index + 1)]) {
      map[String(index + 1)] = artifact;
    }
    if (!map[group]) {
      map[group] = artifact;
    }
    if (artifact.label) {
      map[normalizeResearchCitationLabel(artifact.label)] = artifact;
    }
    map[normalizeResearchCitationLabel(artifact.path)] = artifact;
    researchArtifactCitationLabels(artifact).forEach(function(label) {
      const normalized = normalizeResearchCitationLabel(label);
      if (normalized && !map[normalized]) {
        map[normalized] = artifact;
      }
    });
  });
  return map;
}

function normalizeResearchCitationLabel(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\\s+(?:p|page)\\.?\\s*\\d+\\s*$/i, "")
    .replace(/\\.[a-z0-9]+$/i, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function researchArtifactCitationLabels(artifact) {
  const path = String(artifact && artifact.path || "");
  const basename = path.split("/").pop() || path;
  const withoutSelectedPrefix = basename.replace(/^selected_\\d+_[^-]+-/i, "");
  const readable = withoutSelectedPrefix.replace(/[_-]+/g, " ").replace(/\\s+\\./g, ".");
  return [basename, withoutSelectedPrefix, readable];
}

function findResearchCitationArtifact(map, normalized, label) {
  if (map[normalized]) {
    return map[normalized];
  }
  const citationText = normalizeResearchCitationLabel(String(label || "").replace(/\\s+(?:p|page)\\.?\\s*\\d+\\s*$/i, ""));
  if (map[citationText]) {
    return map[citationText];
  }
  const keys = Object.keys(map || {});
  return keys.reduce(function(found, key) {
    if (found) {
      return found;
    }
    const artifact = map[key];
    if (!artifact || !artifact.path || !/\\.(pdf|docx?|pptx?|xlsx?|csv|tsv|txt|md)$/i.test(artifact.path)) {
      return null;
    }
    if (citationText && (key.indexOf(citationText) >= 0 || citationText.indexOf(key) >= 0)) {
      return artifact;
    }
    return null;
  }, null);
}

function researchCitationPageNumber(label) {
  const match = String(label || "").match(/\\b(?:p|page)\\.?\\s*(\\d+)\\b/i);
  return match ? Number(match[1]) : 0;
}

function looksLikeCitationLabel(label, artifact) {
  const text = String(label || "").trim();
  const artifactPath = String(artifact && artifact.path || "");
  return /^\\d+$/.test(text) ||
    /^o\\d+$/i.test(text) ||
    /\\.(pdf|docx?|pptx?|xlsx?|csv|tsv|txt|md)(?:\\s+(?:p|page)\\.?\\s*\\d+)?$/i.test(text) ||
    /\\.(pdf|docx?|pptx?|xlsx?|csv|tsv|txt|md)$/i.test(artifactPath) ||
    /^(source|sources|evidence|memo|summary|citation|grounding|verification)$/i.test(text);
}

function looksLikeGenericCitationLabel(label) {
  const text = String(label || "").trim();
  return /^\\d+$/.test(text) ||
    /^o\\d+$/i.test(text) ||
    /^(source|sources|evidence|memo|summary|citation|grounding|verification)$/i.test(text);
}

function researchResponseActionsHtml(runId, title, content, sourceEventId) {
  if (!content) {
    return "";
  }
  const draftId = rememberResearchNoteDraft(runId, title, content, sourceEventId || "");
  return "<div class='research-response-actions'>" +
    "<button class='quiet-button research-save-note-button' type='button' data-research-save-note='" + escapeAttr(draftId) + "'><i class='fa-regular fa-note-sticky' aria-hidden='true'></i>Save Note</button>" +
  "</div>";
}

function rememberResearchNoteDraft(runId, title, content, sourceEventId) {
  const draftId = "note_" + String(Object.keys(shellState.researchWorkspace.noteDrafts || {}).length + 1);
  shellState.researchWorkspace.noteDrafts[draftId] = {
    runId,
    title,
    content,
    sourceEventId
  };
  return draftId;
}

async function saveResearchNoteFromDraft(draftId, button) {
  const draft = shellState.researchWorkspace.noteDrafts ? shellState.researchWorkspace.noteDrafts[draftId] : null;
  if (!draft || !draft.content) {
    renderSystemMessage("Unable to save this note because the response is no longer available.");
    return;
  }
  if (button) {
    button.disabled = true;
    button.dataset.saving = "true";
  }
  try {
    if (!draft.runId) {
      const result = await shellRequest("/coordinator/conversations/" + encodeURIComponent(shellState.conversationId || "") + "/events", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          source: "system",
          type: "status",
          content: "Saved research note: " + (draft.title || "Research note"),
          metadata: {
            action: "research-note-saved",
            title: draft.title || "Saved research note",
            content: draft.content,
            sourceEventId: draft.sourceEventId || "",
            savedAt: new Date().toISOString()
          }
        })
      });
      shellState.conversation = result;
      if (typeof rememberConversationDetails === "function") {
        rememberConversationDetails(result);
      }
      renderChat();
      return;
    }
    await shellRequest("/runs/" + encodeURIComponent(draft.runId) + "/research-notes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: draft.title || "Saved research note",
        content: draft.content,
        conversationId: shellState.conversationId || undefined,
        sourceEventId: draft.sourceEventId || undefined
      })
    });
    delete shellState.artifactIndexByRunId[draft.runId];
    if (typeof invalidateArtifactContentCacheForRun === "function") {
      invalidateArtifactContentCacheForRun(draft.runId);
    }
    const results = await Promise.all([
      shellRequest("/runs/" + encodeURIComponent(draft.runId) + "/workspace").catch(function() { return null; }),
      shellRequest("/runs/" + encodeURIComponent(draft.runId) + "/artifact-index").catch(function() { return null; })
    ]);
    if (results[0]) {
      shellState.workspaceByRunId[draft.runId] = results[0];
    }
    if (results[1]) {
      shellState.artifactIndexByRunId[draft.runId] = results[1];
    }
    renderChat();
  } catch (error) {
    renderSystemMessage(error.message || "Unable to save note.");
  } finally {
    if (button) {
      button.disabled = false;
      delete button.dataset.saving;
    }
  }
}

async function createResearchStudioAsset(assetType, button) {
  const allowed = ["brief", "pdf-brief", "qa-sheet", "study-guide", "slide-outline", "infographic", "draft-article"];
  const type = allowed.indexOf(assetType) >= 0 ? assetType : "";
  const session = shellState.conversation && shellState.conversation.session
    ? shellState.conversation.session
    : findConversationSession(shellState.conversationId);
  const runId = researchProjectRunId(session);
  if (!type) {
    renderSystemMessage("That Studio asset type is not available yet.");
    return;
  }
  if (!runId) {
    if (type === "infographic" || type === "slide-outline" || type === "pdf-brief") {
      renderSystemMessage(type === "infographic"
        ? "Infographic generation needs a configured image-generation provider and a run-backed research workspace."
        : type === "slide-outline"
          ? "Slide Deck generation needs a configured presentation-generation provider and a run-backed research workspace."
          : "PDF Brief creation needs a run-backed research workspace.");
      return;
    }
    void createConversationResearchStudioAsset(type, button);
    return;
  }
  if (button) {
    setResearchStudioButtonBusy(button, true);
  }
  try {
    const asset = await shellRequest("/runs/" + encodeURIComponent(runId) + "/research-assets", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        type,
        request: researchStudioAssetRequest(type)
      })
    });
    delete shellState.artifactIndexByRunId[runId];
    if (typeof invalidateArtifactContentCacheForRun === "function") {
      invalidateArtifactContentCacheForRun(runId);
    }
    const results = await Promise.all([
      shellRequest("/runs/" + encodeURIComponent(runId) + "/workspace").catch(function() { return null; }),
      shellRequest("/runs/" + encodeURIComponent(runId) + "/artifact-index").catch(function() { return null; })
    ]);
    if (results[0]) {
      shellState.workspaceByRunId[runId] = results[0];
    }
    if (results[1]) {
      shellState.artifactIndexByRunId[runId] = results[1];
    }
    renderChat();
    if (asset && asset.path) {
      void openArtifactPanel(runId, asset.path);
    }
  } catch (error) {
    renderSystemMessage(error.message || "Unable to create Studio asset.");
  } finally {
    if (button) {
      setResearchStudioButtonBusy(button, false);
    }
  }
}

async function createConversationResearchStudioAsset(type, button) {
  if (!shellState.conversationId) {
    renderSystemMessage("Add sources before creating Studio assets.");
    return;
  }
  if (button) {
    setResearchStudioButtonBusy(button, true);
  }
  try {
    const asset = buildConversationResearchStudioAsset(type);
    const result = await shellRequest("/coordinator/conversations/" + encodeURIComponent(shellState.conversationId) + "/research-assets", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: asset.title,
        path: asset.path,
        previewType: asset.previewType,
        type,
        content: asset.content
      })
    });
    shellState.conversation = result;
    if (typeof rememberConversationDetails === "function") {
      rememberConversationDetails(result);
    }
    renderChat();
    const created = researchConversationNoteItems().find(function(item) {
      return item.path === asset.path;
    });
    if (created) {
      openResearchConversationNotePanel(created.eventId);
    }
  } catch (error) {
    renderSystemMessage(error.message || "Unable to create Studio asset.");
  } finally {
    if (button) {
      setResearchStudioButtonBusy(button, false);
    }
  }
}

function setResearchStudioButtonBusy(button, busy) {
  if (!button) {
    return;
  }
  const label = button.querySelector("span");
  if (busy) {
    if (label && !button.dataset.originalLabel) {
      button.dataset.originalLabel = label.textContent || "";
    }
    if (label) {
      label.textContent = "Creating...";
    }
    button.disabled = true;
    button.dataset.saving = "true";
    return;
  }
  if (label && button.dataset.originalLabel) {
    label.textContent = button.dataset.originalLabel;
  }
  button.disabled = false;
  delete button.dataset.saving;
  delete button.dataset.originalLabel;
}

function researchStudioAssetRequest(type) {
  if (type === "qa-sheet") {
    return "Create a cited Q&A sheet from the current processed corpus.";
  }
  if (type === "study-guide") {
    return "Create a cited study guide from the current processed corpus.";
  }
  if (type === "pdf-brief") {
    return "Create a cited PDF brief from the current processed corpus.";
  }
  if (type === "slide-outline") {
    return "Create an editable cited PowerPoint deck from the current processed corpus.";
  }
  if (type === "infographic") {
    return "Create a cited visual infographic image from the current processed corpus.";
  }
  if (type === "draft-article") {
    return "Create a cited draft article or post from the current processed corpus.";
  }
  return "Create a cited research brief from the current processed corpus.";
}

function buildConversationResearchStudioAsset(type) {
  const title = researchConversationAssetTitle(type);
  const directory = researchConversationAssetDirectory(type);
  const generatedAt = new Date().toISOString();
  const sources = researchOriginalSourceReferences();
  const latestResponse = latestResearchConversationResponse();
  if (!latestResponse && sources.length === 0) {
    throw new Error("Add and process sources before creating Studio assets.");
  }
  const sourceList = sources.length
    ? sources.map(function(source) { return "- " + originalResearchSourceCitation(source).trim(); }).join("\\n")
    : "- Source context came from the current conversation.";
  const body = conversationResearchAssetBody(type, latestResponse, sources);
  const content = [
    "# " + title,
    "",
    "Generated: " + generatedAt,
    "Conversation: " + (shellState.conversationId || "current research session"),
    "",
    body,
    "",
    "## Sources",
    sourceList,
    ""
  ].join("\\n");
  const slug = generatedAt.replace(/[:.]/g, "-") + "-" + slugResearchAssetName(title);
  return {
    title,
    path: directory + "/" + slug + ".md",
    previewType: "markdown",
    content
  };
}

function conversationResearchAssetBody(type, latestResponse, sources) {
  const citation = sources.length ? originalResearchSourceCitation(sources[0]) : "";
  const findings = conversationResearchFindingLines(latestResponse);
  if (type === "draft-article") {
    const lead = findings[0] || "The available research sources provide the foundation for this draft, but the corpus should be reviewed before publication.";
    const body = findings.slice(1, 5);
    return addFallbackResearchCitations([
      "## Suggested Headline",
      conversationResearchHeadline(lead),
      "",
      "## Draft Article",
      "",
      lead + citation,
      "",
      ...(body.length ? body.flatMap(function(line) { return [line, ""]; }) : ["The strongest usable material is currently concentrated in the processed research summary. Expand this draft after adding more source material." + citation, ""]),
      "## Editorial Notes",
      "- Keep all factual claims tied to the cited sources.",
      "- Review the source material before publishing or sharing externally.",
      "- Add examples, quotes, or data points if the final article needs more specificity."
    ].join("\\n"), []);
  }
  if (type === "qa-sheet") {
    return addFallbackResearchCitations([
      "## Q&A",
      "",
      "### 1. What is the main takeaway?",
      findings[0] || "The current source set needs more processed content before a strong answer can be drafted.",
      "",
      "### 2. Which claims need support?",
      findings[1] || "Any unsupported or broad claims should be checked against the original sources.",
      "",
      "### 3. What should be asked next?",
      findings[2] || "Ask for source gaps, contradictions, and concrete evidence before relying on the findings."
    ].join("\\n"), []);
  }
  if (type === "study-guide") {
    return addFallbackResearchCitations([
      "## Key Ideas",
      ...(findings.slice(0, 5).length ? findings.slice(0, 5).map(function(line) { return "- " + line; }) : ["- Review the current source set and identify the strongest supported points."]),
      "",
      "## Review Questions",
      "- What claims are directly supported by the sources?",
      "- What claims still need stronger evidence?",
      "- Which source should be inspected first for the central argument?"
    ].join("\\n"), []);
  }
  if (type === "slide-outline") {
    return addFallbackResearchCitations([
      "## Slide 1: Research Overview",
      "- Frame the source set and the main question.",
      "",
      "## Slide 2: Strongest Findings",
      ...(findings.slice(0, 3).length ? findings.slice(0, 3).map(function(line) { return "- " + line; }) : ["- Add more processed findings before building the final deck."]),
      "",
      "## Slide 3: Open Questions",
      "- Identify evidence gaps, risks, and claims that need verification."
    ].join("\\n"), []);
  }
  if (type === "infographic") {
    return addFallbackResearchCitations([
      "## Infographic Content Plan",
      "",
      "### Panel 1: Core Takeaway",
      "- " + (findings[0] || "Summarize the strongest supported source finding."),
      "",
      "### Panel 2: Evidence",
      "- " + (findings[1] || "Show the source evidence behind the takeaway."),
      "",
      "### Panel 3: What To Verify",
      "- " + (findings[2] || "Call out gaps before the content is used externally.")
    ].join("\\n"), []);
  }
  return addFallbackResearchCitations([
    "## Brief",
    "",
    ...(findings.slice(0, 6).length ? findings.slice(0, 6).map(function(line) { return "- " + line; }) : ["- The current source set needs more processed content before a strong brief can be generated."])
  ].join("\\n"), []);
}

function latestResearchConversationResponse() {
  const events = shellState.conversation && Array.isArray(shellState.conversation.events)
    ? shellState.conversation.events
    : [];
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index] || {};
    if (event.source === "coordinator" && event.type === "message" && !isResearchStudioAssetEvent(event) && !isResearchSavedNoteEvent(event)) {
      const content = sanitizeResearchResponseContent(conversationEventDisplayContent(event));
      if (content) {
        return content;
      }
    }
  }
  return "";
}

function conversationResearchFindingLines(content) {
  const lines = String(content || "").split("\\n").map(function(line) {
    return line.replace(/^#{1,6}\\s+/, "").replace(/^[-*]\\s+/, "").replace(/^\\d+\\.\\s+/, "").trim();
  }).filter(function(line) {
    return line.length > 32 &&
      !/^sources?$/i.test(line) &&
      !/^citations?/i.test(line) &&
      !/^suggested headline/i.test(line);
  });
  return Array.from(new Set(lines)).slice(0, 8);
}

function conversationResearchHeadline(text) {
  const cleaned = String(text || "").replace(/\\[[^\\]]+\\]\\([^)]+\\)/g, "").replace(/\\s+/g, " ").trim();
  return cleaned.length > 96 ? cleaned.slice(0, 92).trim() + "..." : cleaned || "Draft Article";
}

function researchConversationAssetTitle(type) {
  if (type === "qa-sheet") return "Research Q&A Sheet";
  if (type === "study-guide") return "Research Study Guide";
  if (type === "pdf-brief") return "Research PDF Brief";
  if (type === "slide-outline") return "Research Slide Deck";
  if (type === "infographic") return "Research Infographic";
  if (type === "draft-article") return "Draft Article";
  return "Research Brief";
}

function researchConversationAssetDirectory(type) {
  if (type === "qa-sheet") return "qa";
  if (type === "study-guide") return "guides";
  if (type === "pdf-brief") return "pdf";
  if (type === "slide-outline") return "decks";
  if (type === "infographic") return "infographics";
  if (type === "draft-article") return "articles";
  return "briefs";
}

function slugResearchAssetName(value) {
  return String(value || "research-asset").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "research-asset";
}

function firstResearchHeading(content) {
  const heading = String(content || "").split("\\n").find(function(line) {
    return /^#{1,3}\\s+\\S/.test(line);
  });
  return heading ? heading.replace(/^#{1,3}\\s+/, "").trim().slice(0, 120) : "";
}

function researchStudioPanelHtml(kind, outputs, checks, runId) {
  const collapsed = Boolean(shellState.researchWorkspace.studioCollapsed);
  const tools = [
    ["fa-solid fa-file-lines", "Brief", "brief"],
    ["fa-regular fa-file-pdf", "PDF Brief", "pdf-brief"],
    ["fa-solid fa-table-list", "Q&A Sheet", "qa-sheet"],
    ["fa-solid fa-graduation-cap", "Study Guide", "study-guide"],
    ["fa-solid fa-table-columns", "Slide Deck", "slide-outline"],
    ["fa-solid fa-chart-simple", "Infographic", "infographic"],
    ["fa-solid fa-newspaper", "Draft Article", "draft-article"]
  ];
  const saved = outputs.slice().sort(function(left, right) {
    const leftIsNote = researchArtifactGroup(left) === "note";
    const rightIsNote = researchArtifactGroup(right) === "note";
    if (leftIsNote !== rightIsNote) {
      return leftIsNote ? 1 : -1;
    }
    return researchArtifactSortKey(left).localeCompare(researchArtifactSortKey(right));
  });
  const savedHtml = saved.length
    ? saved.slice(0, 8).map(function(artifact) {
      if (artifact && artifact.projectContextDocument) {
        return researchProjectContextAssetButtonHtml(artifact, "research-studio-output");
      }
      if (artifact && artifact.conversationNote) {
        return researchConversationNoteButtonHtml(artifact, "research-studio-output");
      }
      return researchArtifactButtonHtml(runId, artifact, "research-studio-output");
    }).join("")
    : "<div class='research-empty-note studio'><i class='fa-solid fa-wand-magic-sparkles' aria-hidden='true'></i><p>Generated research assets will be saved here.</p></div>";
  return "<aside class='research-panel research-studio-panel" + (collapsed ? " collapsed" : "") + "'>" +
    "<header><div><h2>Studio</h2><p>Generate assets from the source set</p></div><button class='panel-icon' type='button' data-research-panel-toggle='studio' aria-label='" + escapeAttr(collapsed ? "Expand studio" : "Collapse studio") + "' title='" + escapeAttr(collapsed ? "Expand studio" : "Collapse studio") + "'><i class='fa-solid fa-columns' aria-hidden='true'></i></button></header>" +
    "<div class='research-studio-grid'>" + tools.map(function(tool) {
      return "<button class='research-studio-tool' type='button' data-research-studio-tool='" + escapeAttr(tool[2]) + "' aria-label='" + escapeAttr(tool[1]) + "' title='" + escapeAttr(tool[1]) + "'><i class='" + escapeAttr(tool[0]) + "' aria-hidden='true'></i><span>" + escapeHtml(tool[1]) + "</span><i class='fa-solid fa-plus research-studio-plus' aria-hidden='true'></i><i class='fa-solid fa-chevron-right research-studio-chevron' aria-hidden='true'></i></button>";
    }).join("") + "</div>" +
    "<div class='research-studio-saved'><h3>Saved outputs</h3>" + savedHtml + "</div>" +
  "</aside>";
}

function researchProjectContextAssetButtonHtml(note, className) {
  const label = researchArtifactLabel(note);
  const meta = [note.path || "", "project asset"].filter(Boolean).join(" · ");
  return "<button class='" + escapeAttr(className || "research-artifact-button") + "' type='button' data-research-project-context-doc='" + escapeAttr(note.projectContextDocumentId || "") + "' aria-label='" + escapeAttr(label) + "' title='" + escapeAttr(label) + "'>" +
    "<span class='research-artifact-icon'><i class='" + escapeAttr(researchArtifactIcon(note)) + "' aria-hidden='true'></i></span>" +
    "<span><strong>" + escapeHtml(label) + "</strong><small>" + escapeHtml(meta) + "</small></span>" +
  "</button>";
}

function researchConversationNoteButtonHtml(note, className) {
  const label = researchArtifactLabel(note);
  const meta = [note.path || "", note.conversationAsset ? "asset" : "note"].filter(Boolean).join(" · ");
  return "<button class='" + escapeAttr(className || "research-artifact-button") + "' type='button' data-research-conversation-note='" + escapeAttr(note.eventId || "") + "' aria-label='" + escapeAttr(label) + "' title='" + escapeAttr(label) + "'>" +
    "<span class='research-artifact-icon'><i class='" + escapeAttr(note.conversationAsset ? researchArtifactIcon(note) : "fa-regular fa-note-sticky") + "' aria-hidden='true'></i></span>" +
    "<span><strong>" + escapeHtml(label) + "</strong><small>" + escapeHtml(meta) + "</small></span>" +
  "</button>";
}

function researchArtifactButtonHtml(runId, artifact, className) {
  const path = artifact && artifact.path ? artifact.path : "";
  const artifactRunId = artifact && artifact.runId ? artifact.runId : runId || "";
  const sourcePanelEvidence = String(className || "").indexOf("research-source-row") >= 0 && researchArtifactGroup(artifact) === "evidence";
  const meta = sourcePanelEvidence ? "" : researchArtifactMeta(artifact);
  const label = sourcePanelEvidence ? researchArtifactReadableTimestampLabel(artifact) || researchArtifactLabel(artifact) : researchArtifactLabel(artifact);
  const title = [label, meta].filter(Boolean).join(" · ");
  return "<button class='" + escapeAttr(className || "research-artifact-button") + "' type='button' data-artifact-run-id='" + escapeAttr(artifactRunId) + "' data-artifact-path='" + escapeAttr(path) + "' data-artifact-display-title='" + escapeAttr(label) + "' aria-label='" + escapeAttr(label) + "' title='" + escapeAttr(title) + "'>" +
    "<span class='research-artifact-icon'><i class='" + escapeAttr(researchArtifactIcon(artifact)) + "' aria-hidden='true'></i></span>" +
    "<span><strong>" + escapeHtml(label) + "</strong>" + (meta ? "<small>" + escapeHtml(meta) + "</small>" : "") + "</span>" +
  "</button>";
}

function researchArtifactMeta(artifact) {
  const path = artifact && artifact.path ? String(artifact.path) : "";
  const purpose = artifact && artifact.purpose ? String(artifact.purpose) : "";
  const timestamp = researchArtifactTimestampLabel(artifact);
  return [timestamp, purpose, path].filter(Boolean).join(" · ");
}

function researchArtifactTimestampLabel(artifact) {
  const date = researchArtifactTimestampDate(artifact);
  if (!date) {
    return "";
  }
  const today = new Date();
  const sameDay = date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate();
  const time = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (sameDay) {
    return "Today " + time;
  }
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" }) + " " + time;
}

function researchArtifactReadableTimestampLabel(artifact) {
  const date = researchArtifactTimestampDate(artifact);
  if (!date) {
    return "";
  }
  const month = String(date.getMonth() + 1);
  const day = String(date.getDate());
  const year = String(date.getFullYear()).slice(-2);
  const time = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return month + "-" + day + "-" + year + " " + time;
}

function researchArtifactTimestampDate(artifact) {
  const runId = artifact && artifact.runId ? String(artifact.runId) : "";
  const run = runId ? linkedRunById(runId) : null;
  const value = String(
    artifact && (artifact.updatedAt || artifact.createdAt || artifact.timestamp) ||
    run && (run.updatedAt || run.finishedAt || run.completedAt || run.startedAt || run.createdAt) ||
    ""
  );
  if (!value) {
    return null;
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return null;
  }
  return date;
}

function researchArtifactLabel(artifact) {
  const label = String(artifact && artifact.label || "").trim();
  const path = String(artifact && artifact.path || "");
  const normalized = path.toLowerCase();
  if (label && label !== path) {
    return label;
  }
  if (normalized === "final/summary.md") {
    return "Research summary";
  }
  if (normalized.indexOf("notes/") === 0) {
    return "Saved note";
  }
  if (normalized.indexOf("briefs/") === 0) {
    return "Research brief";
  }
  if (normalized.indexOf("qa/") === 0) {
    return "Q&A sheet";
  }
  if (normalized.indexOf("guides/") === 0) {
    return "Study guide";
  }
  if (normalized.indexOf("pdf/") === 0) {
    return "PDF brief";
  }
  if (normalized.indexOf("decks/") === 0) {
    return "Slide deck";
  }
  if (normalized.indexOf("infographics/") === 0) {
    return "Infographic";
  }
  if (normalized.indexOf("articles/") === 0) {
    return "Draft article";
  }
  if (normalized.indexOf("citation") >= 0) {
    return "Citation review";
  }
  if (normalized.indexOf("grounding") >= 0 || normalized.indexOf("verification") >= 0) {
    return "Grounding check";
  }
  if (normalized.indexOf("memo") >= 0) {
    return "Research memo";
  }
  if (normalized.indexOf("evidence") >= 0) {
    return "Evidence bundle";
  }
  const basename = path.split("/").pop() || path || "Research artifact";
  return titleCase(basename.replace(/\\.[^.]+$/, "").replace(/[-_]+/g, " "));
}

function researchArtifactIcon(artifact) {
  const group = researchArtifactGroup(artifact);
  if (group === "evidence") {
    return "fa-regular fa-file-lines";
  }
  if (group === "check") {
    return "fa-solid fa-shield-check";
  }
  if (group === "memo") {
    return "fa-solid fa-file-pen";
  }
  if (group === "note") {
    return "fa-regular fa-note-sticky";
  }
  if (group === "studio") {
    const path = String(artifact && artifact.path || "").toLowerCase();
    if (path.indexOf("qa/") === 0) {
      return "fa-solid fa-table-list";
    }
    if (path.indexOf("guides/") === 0) {
      return "fa-solid fa-graduation-cap";
    }
    if (path.indexOf("decks/") === 0) {
      return "fa-solid fa-table-columns";
    }
    if (path.indexOf("infographics/") === 0) {
      return "fa-solid fa-chart-simple";
    }
    if (path.indexOf("articles/") === 0) {
      return "fa-solid fa-newspaper";
    }
    return "fa-solid fa-file-lines";
  }
  return "fa-solid fa-chart-simple";
}

function toggleResearchPanel(panel) {
  if (panel === "sources") {
    shellState.researchWorkspace.sourcesCollapsed = !shellState.researchWorkspace.sourcesCollapsed;
    localStorage.setItem("agentHarnessResearchSourcesCollapsed", shellState.researchWorkspace.sourcesCollapsed ? "1" : "0");
    shellState.chat.selectionGuardUntil = 0;
    renderChat();
    return;
  }
  if (panel === "studio") {
    shellState.researchWorkspace.studioCollapsed = !shellState.researchWorkspace.studioCollapsed;
    localStorage.setItem("agentHarnessResearchStudioCollapsed", shellState.researchWorkspace.studioCollapsed ? "1" : "0");
    shellState.chat.selectionGuardUntil = 0;
    renderChat();
  }
}

function submitResearchSourceForm(form) {
  const input = form ? form.querySelector("input[name='sourceUrl']") : null;
  const rawValue = input ? String(input.value || "").trim() : "";
  const searchInput = form ? form.querySelector("input[name='sourceSearch']") : null;
  const rawSearch = searchInput ? String(searchInput.value || "").trim() : "";
  const sourceUrl = normalizeResearchSourceUrl(rawValue);
  if (!sourceUrl) {
    if (rawSearch) {
      void searchResearchSources(rawSearch, searchInput);
      return;
    }
    renderSystemMessage("Enter a web link to add as a research source.");
    return;
  }
  addResearchSourceUrl(sourceUrl);
  if (input) {
    input.value = "";
  }
  shellState.chat.selectionGuardUntil = 0;
  renderChat();
}

async function searchResearchSources(query, input) {
  if (!query) {
    return;
  }
  if (input) {
    input.disabled = true;
  }
  try {
    const payload = await shellRequest("/research/source-search", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query, limit: 6 })
    });
    const results = Array.isArray(payload && payload.results) ? payload.results : [];
    const queue = researchSourceDiscoveryQueue();
    const acceptedUrls = new Set(researchSourceQueue().filter(function(source) {
      return source && source.type === "url" && source.url;
    }).map(function(source) {
      return source.url;
    }));
    results.forEach(function(result, index) {
      const url = String(result && result.url || "");
      if (!url || acceptedUrls.has(url) || queue.some(function(source) { return source.url === url; })) {
        return;
      }
      queue.push({
        id: "candidate_" + String(Date.now()) + "_" + String(index) + "_" + String(Math.random()).slice(2),
        type: "url-candidate",
        title: String(result.title || researchSourceFallbackTitle(url)),
        url,
        snippet: String(result.snippet || ""),
        searchQuery: query
      });
    });
    if (input) {
      input.value = "";
    }
    if (!results.length) {
      renderSystemMessage("No source candidates found for that search.");
    }
  } catch (error) {
    renderSystemMessage(error.message || "Unable to search for source candidates.");
  } finally {
    if (input) {
      input.disabled = false;
    }
    shellState.chat.selectionGuardUntil = 0;
    renderChat();
  }
}

function addResearchSourceUrl(sourceUrl) {
  const conversationId = shellState.conversationId || "";
  const session = conversationId ? researchConversationSessionForId(conversationId) : activeProjectSessionPayload();
  if (!isResearchProjectSession(session)) {
    renderSystemMessage("Select a research project before updating sources.");
    return;
  }
  const queue = researchSourceQueue();
  if (queue.some(function(source) { return source.type === "url" && source.url === sourceUrl; })) {
    return;
  }
  const source = {
    id: "source_" + String(Date.now()) + "_" + String(Math.random()).slice(2),
    type: "url",
    url: sourceUrl,
    title: "",
    titleLoading: true,
    selected: true
  };
  queue.push(source);
  const persistSource = appendResearchSourceQueueEvent("research-source-added", {
    source: serializableResearchSource(source)
  }, conversationId).then(function(result) {
    const persistedConversationId = result && result.session && result.session.id ? result.session.id : shellState.conversationId || conversationId;
    source.conversationId = persistedConversationId || "";
    return source.conversationId;
  }).catch(function(error) {
    renderSystemMessage(error.message || "Unable to persist research source.");
    return conversationId;
  });
  void persistSource.then(function(persistedConversationId) {
    return resolveResearchSourceTitle(source.id, sourceUrl, persistedConversationId);
  });
}

async function resolveResearchSourceTitle(sourceId, sourceUrl, targetConversationId) {
  try {
    const metadata = await shellRequest("/research/source-metadata", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: sourceUrl })
    });
    if (targetConversationId && researchConversationBecameStale(targetConversationId)) {
      return;
    }
    researchSourceQueue().forEach(function(source) {
      if (source.id === sourceId) {
        source.title = metadata && metadata.title ? String(metadata.title) : "";
        source.titleLoading = false;
      }
    });
  } catch {
    if (targetConversationId && researchConversationBecameStale(targetConversationId)) {
      return;
    }
    researchSourceQueue().forEach(function(source) {
      if (source.id === sourceId) {
        source.title = researchSourceFallbackTitle(source.url || sourceUrl);
        source.titleLoading = false;
      }
    });
  }
  const updated = researchSourceQueue().find(function(source) {
    return source.id === sourceId;
  });
  if (updated) {
    void appendResearchSourceQueueEvent("research-source-updated", {
      sourceId,
      patch: {
        title: updated.title || researchSourceFallbackTitle(sourceUrl),
        titleLoading: false
      }
    }, targetConversationId).catch(function(error) {
      renderSystemMessage(error.message || "Unable to persist research source title.");
    });
  }
  shellState.chat.selectionGuardUntil = 0;
  renderChat();
}

function researchSourceFallbackTitle(sourceUrl) {
  try {
    const url = new URL(sourceUrl);
    const pathname = url.pathname && url.pathname !== "/" ? url.pathname.replace(/^\\/+/, "").replace(/[-_]+/g, " ") : "";
    return pathname ? url.hostname + " / " + pathname : url.hostname;
  } catch {
    return sourceUrl;
  }
}

async function addResearchSourceFiles(files) {
  const startingConversationId = shellState.conversationId || "";
  const startingSession = startingConversationId ? researchConversationSessionForId(startingConversationId) : activeProjectSessionPayload();
  if (!isResearchProjectSession(startingSession)) {
    renderSystemMessage("Select a research project before updating sources.");
    return;
  }
  const maxAttachmentBytes = typeof COORDINATOR_ATTACHMENT_MAX_BYTES === "number"
    ? COORDINATOR_ATTACHMENT_MAX_BYTES
    : 25 * 1024 * 1024;
  const accepted = Array.from(files || []).filter(function(file) {
    return file.size <= maxAttachmentBytes;
  });
  const rejected = Array.from(files || []).filter(function(file) {
    return file.size > maxAttachmentBytes;
  });
  const queue = researchSourceQueue();
  const localSources = [];
  accepted.forEach(function(file) {
    const source = {
      id: "source_" + String(Date.now()) + "_" + String(Math.random()).slice(2),
      type: "file",
      name: file.name,
      size: file.size,
      mimeType: file.type || "",
      selected: true,
      file,
      uploading: true
    };
    localSources.push(source);
    queue.push(source);
  });
  if (rejected.length > 0) {
    renderSystemMessage("Skipped " + String(rejected.length) + " source file(s). Each file must be 25 MiB or smaller.");
  }
  shellState.chat.selectionGuardUntil = 0;
  renderChat();
  if (!localSources.length) {
    return;
  }
  try {
    const conversationId = await ensureActiveResearchConversation("Research sources");
    if (researchConversationBecameStale(conversationId)) {
      return;
    }
    const attachments = await uploadConversationAttachments(conversationId, accepted);
    if (researchConversationBecameStale(conversationId)) {
      return;
    }
    localSources.forEach(function(source, index) {
      const attachment = attachments[index] || {};
      source.uploading = false;
      source.persisted = true;
      source.attachmentId = attachment.id || "";
      source.attachmentPath = attachment.path || "";
      source.conversationId = attachment.conversationId || conversationId;
      source.contentPreview = attachment.contentPreview || "";
      void appendResearchSourceQueueEvent("research-source-added", {
        source: serializableResearchSource(source)
      }, conversationId).catch(function(error) {
        renderSystemMessage(error.message || "Unable to persist uploaded research source.");
      });
    });
  } catch (error) {
    localSources.forEach(function(source) {
      source.uploading = false;
      source.uploadError = true;
    });
    renderSystemMessage(error.message || "Unable to upload research source files.");
  }
  shellState.chat.selectionGuardUntil = 0;
  renderChat();
}

function setResearchSourceSelected(sourceId, selected) {
  const conversationId = shellState.conversationId || "";
  const session = conversationId ? researchConversationSessionForId(conversationId) : activeProjectSessionPayload();
  if (!isResearchProjectSession(session)) {
    renderSystemMessage("Select a research project before updating sources.");
    return;
  }
  researchSourceQueue().forEach(function(source) {
    if (source.id === sourceId) {
      source.selected = selected;
    }
  });
  void appendResearchSourceQueueEvent("research-source-updated", {
    sourceId,
    patch: {
      selected: selected === false ? false : true
    }
  }, conversationId).catch(function(error) {
    renderSystemMessage(error.message || "Unable to persist research source selection.");
  });
  shellState.chat.selectionGuardUntil = 0;
}

function removeResearchSource(sourceId) {
  const conversationId = shellState.conversationId || "";
  const session = conversationId ? researchConversationSessionForId(conversationId) : activeProjectSessionPayload();
  if (!isResearchProjectSession(session)) {
    renderSystemMessage("Select a research project before updating sources.");
    return;
  }
  const queue = researchSourceQueue();
  const index = queue.findIndex(function(source) {
    return source.id === sourceId;
  });
  if (index >= 0) {
    queue.splice(index, 1);
  }
  void appendResearchSourceQueueEvent("research-source-removed", {
    sourceId
  }, conversationId).catch(function(error) {
    renderSystemMessage(error.message || "Unable to persist research source removal.");
  });
  shellState.chat.selectionGuardUntil = 0;
  renderChat();
}

function dismissResearchSourceCandidate(candidateId) {
  const queue = researchSourceDiscoveryQueue();
  const index = queue.findIndex(function(source) {
    return source.id === candidateId;
  });
  if (index >= 0) {
    queue.splice(index, 1);
  }
  shellState.chat.selectionGuardUntil = 0;
  renderChat();
}

function acceptResearchSourceCandidate(candidateId) {
  const candidate = researchSourceDiscoveryQueue().find(function(source) {
    return source && source.id === candidateId;
  });
  if (!candidate || !candidate.url) {
    return;
  }
  addResearchSourceUrl(candidate.url);
  dismissResearchSourceCandidate(candidateId);
}

async function openResearchSourceCandidate(candidateId) {
  const candidate = researchSourceDiscoveryQueue().find(function(source) {
    return source && source.id === candidateId;
  });
  if (!candidate || !candidate.url) {
    return;
  }
  shellState.artifactPanel.open = true;
  shellState.artifactPanel.view = shellState.view;
  shellState.artifactPanel.contextSessionId = "";
  shellState.artifactPanel.tabs = [];
  shellState.artifactPanel.activeTabKey = "";
  applyPanelState();
  renderArtifactPanelTabs();
  document.querySelector(".panel-kicker").textContent = "Suggested research source";
  document.getElementById("artifact-panel-title").textContent = candidate.title || researchSourceFallbackTitle(candidate.url);
  document.getElementById("artifact-panel-meta").textContent = [researchSourceHost(candidate.url), candidate.url].filter(Boolean).join(" · ");
  document.getElementById("artifact-panel-content").innerHTML = researchSourceCandidatePreviewShellHtml(candidate);
  candidate.previewLoading = true;
  renderChat();
  try {
    const preview = await shellRequest("/research/source-preview", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: candidate.url })
    });
    candidate.previewLoading = false;
    candidate.preview = preview;
    candidate.title = preview && preview.title ? String(preview.title) : candidate.title;
    document.querySelector(".panel-kicker").textContent = "Suggested research source";
    document.getElementById("artifact-panel-title").textContent = candidate.title || researchSourceFallbackTitle(candidate.url);
    document.getElementById("artifact-panel-meta").textContent = [preview && preview.contentType ? preview.contentType : researchSourceHost(candidate.url), candidate.url].filter(Boolean).join(" · ");
    document.getElementById("artifact-panel-content").innerHTML = researchSourceCandidatePreviewHtml(candidate);
  } catch (error) {
    candidate.previewLoading = false;
    document.getElementById("artifact-panel-meta").textContent = "Unable to preview source.";
    document.getElementById("artifact-panel-content").innerHTML =
      researchSourceCandidateActionsHtml(candidate) +
      "<p class='muted'>" + escapeHtml(error.message || "Source preview failed.") + "</p>";
  }
  renderChat();
}

function researchSourceCandidatePreviewShellHtml(candidate) {
  return researchSourceCandidateActionsHtml(candidate) +
    "<p class='muted'>Loading source preview...</p>";
}

function researchSourceCandidatePreviewHtml(candidate) {
  const preview = candidate && candidate.preview ? candidate.preview : {};
  const content = String(preview.content || candidate.snippet || "");
  return researchSourceCandidateActionsHtml(candidate) +
    (preview.excerpt ? "<blockquote>" + escapeHtml(preview.excerpt) + "</blockquote>" : "") +
    renderArtifactContent((candidate.title || "suggested-source") + ".txt", "text", content, "");
}

function researchSourceCandidateActionsHtml(candidate) {
  return "<div class='research-source-preview-actions'>" +
    "<button class='primary-action' type='button' data-research-source-accept='" + escapeAttr(candidate.id || "") + "'><i class='fa-solid fa-plus' aria-hidden='true'></i>Accept source</button>" +
    "<a class='quiet-button' href='" + escapeAttr(candidate.url || "#") + "' target='_blank' rel='noopener noreferrer'><i class='fa-solid fa-arrow-up-right-from-square' aria-hidden='true'></i>Open original</a>" +
  "</div>";
}

async function openQueuedResearchSource(sourceId) {
  const source = researchSourceQueue().find(function(item) {
    return item && item.id === sourceId;
  });
  if (!source) {
    return;
  }
  if (source.type === "url" && source.url) {
    window.open(source.url, "_blank", "noopener,noreferrer");
    return;
  }
  const processedArtifact = researchProcessedSourceArtifact(source);
  if (processedArtifact) {
    await openArtifactPanel(processedArtifact.runId || researchProjectRunId(), processedArtifact.path || "", {
      tabbed: true,
      displayTitle: researchSourceDisplayLabel(source),
      panelKicker: "",
      hideMeta: true
    });
    return;
  }
  if (source.type === "file" && source.file) {
    await openQueuedResearchFilePanel(source);
    return;
  }
  if (source.type === "file") {
    openPersistedResearchFilePanel(source);
  }
}

function openPersistedResearchFilePanel(source) {
  const preview = isResearchPdfSource(source) && source.attachmentId
    ? renderConversationAttachmentPdfPreview(source)
    : source.contentPreview
    ? renderArtifactContent(source.name || "uploaded-source.txt", inferResearchQueuedFilePreviewType({ type: source.mimeType || "" }, source.name || ""), source.contentPreview, "")
    : "<p class='muted'>This source is stored with the conversation and will be included when selected. Full source preview will be expanded in the source overlay work.</p>";
  openInlineFileViewerTab({
    key: "research-source::" + String(source.id || source.attachmentId || source.name || ""),
    label: source.name || "Uploaded source",
    displayTitle: source.name || "Uploaded source",
    path: source.name || source.attachmentPath || "uploaded-source",
    panelKicker: "",
    metaText: [source.mimeType || "File", source.size ? formatBytes(source.size) : ""].filter(Boolean).join(" · "),
    bodyHtml: preview
  });
}

function researchProcessedSourceArtifact(source) {
  if (!source || source.type !== "file") {
    return null;
  }
  const ids = [source.processedRunId || "", source.processingRunId || ""].filter(function(runId) {
    if (!runId || runId === "pending") {
      return false;
    }
    const run = linkedRunById(runId);
    return !run || !run.status || isTerminalRunStatus(run.status);
  });
  const sourceId = String(source.id || "");
  const sourceName = normalizeResearchArtifactMatchName(source.name || source.attachmentPath || "");
  for (const runId of ids) {
    const artifact = researchArtifactItemsForRun(runId).find(function(item) {
      const pathname = String(item && item.path || "");
      const basename = normalizeResearchArtifactMatchName(pathname.split("/").pop() || pathname);
      return pathname.indexOf("research/uploads/") === 0 &&
        ((sourceId && pathname.indexOf(sourceId + "-") >= 0) || (sourceName && basename.indexOf(sourceName) >= 0));
    });
    if (artifact) {
      return artifact;
    }
  }
  return null;
}

function normalizeResearchArtifactMatchName(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/^attach_[a-z0-9-]+-/i, "")
    .replace(/[^a-z0-9.]+/g, "");
}

function isResearchPdfSource(source) {
  const mimeType = String(source && source.mimeType || "").toLowerCase();
  const name = String(source && (source.name || source.attachmentPath) || "").toLowerCase();
  return mimeType === "application/pdf" || name.endsWith(".pdf");
}

function renderConversationAttachmentPdfPreview(source) {
  const session = shellState.conversation && shellState.conversation.session
    ? shellState.conversation.session
    : findConversationSession(shellState.conversationId);
  const conversationId = source.conversationId || shellState.conversationId || session && session.id || "";
  const filename = source.name || "uploaded-source.pdf";
  const href = conversationId && source.attachmentId
    ? "/coordinator/conversations/" + encodeURIComponent(conversationId) + "/attachments/" + encodeURIComponent(source.attachmentId) + "/file?disposition=inline#page=1&zoom=page-width&navpanes=0&pagemode=none"
    : "";
  return href
    ? "<div class='artifact-document-actions'><a href='" + escapeAttr(href) + "' target='_blank' rel='noopener'>Open PDF in new tab</a></div><div class='artifact-document-frame'><iframe class='artifact-document-preview' src='" + escapeAttr(href) + "' title='" + escapeAttr(filename) + "'></iframe></div>"
    : "<p class='muted'>This PDF source is stored with the conversation and will be available after processing.</p>";
}

async function openQueuedResearchFilePanel(source) {
  const file = source.file;
  if (!file) {
    return;
  }
  const key = "queued-research-source::" + String(source.id || source.name || file.name || "");
  const title = source.name || file.name || "Uploaded source";
  openInlineFileViewerTab({
    key,
    label: title,
    displayTitle: title,
    path: title,
    panelKicker: "",
    metaText: [file.type || "File", file.size ? formatBytes(file.size) : ""].filter(Boolean).join(" · "),
    loading: true,
    loadingText: "Loading preview..."
  });

  try {
    const pathname = title || "uploaded-source";
    const previewType = inferResearchQueuedFilePreviewType(file, pathname);
    let bodyHtml = "";
    if (previewType === "image") {
      bodyHtml = renderArtifactContent(pathname, "image", researchQueuedFileObjectUrl(source), "");
    } else if (previewType === "pdf") {
      const href = researchQueuedFileObjectUrl(source) + "#page=1&zoom=page-width&navpanes=0&pagemode=none";
      bodyHtml = "<div class='artifact-document-actions'><a href='" + escapeAttr(href) + "' target='_blank' rel='noopener'>Open PDF in new tab</a></div><div class='artifact-document-frame'><iframe class='artifact-document-preview' src='" + escapeAttr(href) + "' title='" + escapeAttr(pathname) + "'></iframe></div>";
    } else if (previewType === "binary") {
      const href = researchQueuedFileObjectUrl(source);
      bodyHtml =
        "<div class='artifact-download-preview'><i class='fa-regular fa-file' aria-hidden='true'></i><h3>" + escapeHtml(pathname) + "</h3><p>This source can be downloaded or processed with the selected source set.</p>" +
        "<a class='primary-action' href='" + escapeAttr(href) + "' download='" + escapeAttr(pathname) + "'>Download</a></div>";
    } else {
      const content = await file.text();
      bodyHtml = renderArtifactContent(pathname, previewType, content, "");
    }
    openInlineFileViewerTab({
      key,
      label: title,
      displayTitle: title,
      path: pathname,
      panelKicker: "",
      metaText: [file.type || "File", file.size ? formatBytes(file.size) : ""].filter(Boolean).join(" · "),
      bodyHtml
    });
  } catch (error) {
    openInlineFileViewerTab({
      key,
      label: title,
      displayTitle: title,
      path: title,
      panelKicker: "",
      metaText: "Unable to preview source.",
      error: error.message || "Source preview failed."
    });
  }
}

function inferResearchQueuedFilePreviewType(file, pathname) {
  const name = String(pathname || "").toLowerCase();
  const mimeType = String(file && file.type || "").toLowerCase();
  if (mimeType.indexOf("image/") === 0 || isImageArtifactPath(name)) {
    return "image";
  }
  if (mimeType === "application/pdf" || name.endsWith(".pdf")) {
    return "pdf";
  }
  if (mimeType.indexOf("text/") === 0 || /\\.(md|markdown|txt|csv|tsv|html|css|js|ts|json|xml|yaml|yml)$/i.test(name)) {
    return inferPreviewType(name);
  }
  return "binary";
}

function researchSourceDisplayLabel(source) {
  if (!source) {
    return "Research source";
  }
  if (source.type === "url") {
    return source.title || source.url || "Web source";
  }
  return source.name || source.attachmentPath && source.attachmentPath.split("/").pop() || "Uploaded source";
}

function researchQueuedFileObjectUrl(source) {
  if (!source.objectUrl) {
    source.objectUrl = URL.createObjectURL(source.file);
  }
  return source.objectUrl;
}

function openResearchConversationNotePanel(eventId) {
  const note = researchConversationNoteItems().find(function(item) {
    return item.eventId === eventId;
  });
  if (!note) {
    return;
  }
  openInlineFileViewerTab({
    key: "research-note::" + String(note.eventId || note.path || ""),
    label: note.label || (note.conversationAsset ? "Research Studio asset" : "Saved research note"),
    displayTitle: note.label || (note.conversationAsset ? "Research Studio asset" : "Saved research note"),
    path: note.path || "",
    panelKicker: note.conversationAsset ? "Studio asset" : "Research note",
    metaText: [note.path, note.storagePath || "", note.conversationAsset ? "conversation asset" : "conversation note"].filter(Boolean).join(" · "),
    bodyHtml: conversationResearchAssetDownloadHtml(note) +
      renderArtifactContent(note.path, note.previewType || "markdown", note.content || "", "")
  });
}

function projectContextOriginalHref(doc, inline) {
  if (!doc || !doc.id || !doc.originalPath) {
    return "";
  }
  return "/projects/context/" + encodeURIComponent(doc.id) + "/original" + (inline ? "?disposition=inline" : "");
}

function projectContextTextDownloadHref(content, mimeType) {
  return "data:" + (mimeType || "text/markdown") + ";charset=utf-8," + encodeURIComponent(String(content || ""));
}

function projectContextDocumentPropertiesLabel(doc) {
  return [
    doc && doc.documentType ? doc.documentType : "note",
    doc && doc.includeMode ? doc.includeMode : "",
    doc && doc.updatedAt ? "edited " + compactDateTime(doc.updatedAt) : ""
  ].filter(Boolean).join(" · ");
}

function projectContextDocumentActionsHtml(doc, downloadHref, downloadName) {
  if (!doc || !doc.id) {
    return "";
  }
  return "<div class='project-context-document-toolbar'>" +
    "<span>" + escapeHtml(doc.updatedAt ? "Edited " + compactDateTime(doc.updatedAt) : "Not edited") + "</span>" +
    "<div>" +
      "<button class='panel-icon' type='button' data-project-context-edit='" + escapeAttr(doc.id) + "' title='Edit' aria-label='Edit project context'><i class='fa-regular fa-pen-to-square' aria-hidden='true'></i></button>" +
      (downloadHref ? "<a class='panel-icon' href='" + escapeAttr(downloadHref) + "' download='" + escapeAttr(downloadName || doc.title || "project-context.md") + "' title='Download' aria-label='Download project context'><i class='fa-solid fa-download' aria-hidden='true'></i></a>" : "") +
    "</div>" +
  "</div>";
}

function projectContextDocumentBodyHtml(doc, content) {
  const text = String(content || "");
  const path = doc.contentPath || doc.originalPath || doc.title || "project-context.md";
  const previewType = doc.previewType || (text ? "markdown" : "");
  const downloadHref = projectContextOriginalHref(doc, false);
  const inlineHref = projectContextOriginalHref(doc, true);
  const filename = String(doc.originalPath || doc.title || "project-context").split("/").pop() || "project-context";
  if (text) {
    const textFilename = doc.title || String(path || "project-context.md").split("/").pop() || "project-context.md";
    const textMimeType = previewType === "markdown" ? "text/markdown" : "text/plain";
    return projectContextDocumentActionsHtml(doc, projectContextTextDownloadHref(text, textMimeType), textFilename) +
      renderArtifactContent(path, previewType || "markdown", text, "");
  }
  if (!downloadHref) {
    return projectContextDocumentActionsHtml(doc, "", filename) + "<p class='muted'>No preview is available for this project context file.</p>";
  }
  if (previewType === "image") {
    return projectContextDocumentActionsHtml(doc, downloadHref, filename) +
      "<figure class='artifact-image-preview'><img src='" + escapeAttr(inlineHref) + "' alt='" + escapeAttr(doc.title || filename) + "' loading='lazy'><figcaption>" + escapeHtml(filename) + "</figcaption></figure>";
  }
  if (previewType === "pdf") {
    return projectContextDocumentActionsHtml(doc, downloadHref, filename) +
      "<div class='artifact-document-actions'><a href='" + escapeAttr(inlineHref) + "' target='_blank' rel='noopener'>Open PDF in new tab</a></div>" +
      "<div class='artifact-document-frame'><iframe class='artifact-document-preview' src='" + escapeAttr(inlineHref) + "' title='" + escapeAttr(filename) + "'></iframe></div>";
  }
  return projectContextDocumentActionsHtml(doc, downloadHref, filename) +
    "<div class='artifact-download-preview'><i class='fa-regular fa-file-lines' aria-hidden='true'></i><h3>" + escapeHtml(filename) + "</h3><p>This project context file is available as an original upload.</p></div>";
}

function projectContextEditDocumentTypeOptionsHtml(selected) {
  return [
    ["note", "Note"],
    ["guidance", "Guidance"],
    ["spec", "Spec"],
    ["plan", "Plan"],
    ["decision", "Decision"],
    ["upload", "Upload"]
  ].map(function(option) {
    return "<option value='" + escapeAttr(option[0]) + "'" + (option[0] === selected ? " selected" : "") + ">" + escapeHtml(option[1]) + "</option>";
  }).join("");
}

function projectContextEditIncludeModeOptionsHtml(selected) {
  return [
    ["retrieval", "Retrieval"],
    ["pinned", "Pinned"],
    ["manual", "Manual"]
  ].map(function(option) {
    return "<option value='" + escapeAttr(option[0]) + "'" + (option[0] === selected ? " selected" : "") + ">" + escapeHtml(option[1]) + "</option>";
  }).join("");
}

function projectContextCanEditContent(doc, content) {
  return !doc || !doc.originalPath || Boolean(doc.contentPath) || typeof content === "string";
}

async function openProjectContextEditOverlay(documentId) {
  const id = String(documentId || "").trim();
  if (!id) {
    return;
  }
  try {
    const result = await shellRequest("/projects/context/" + encodeURIComponent(id));
    const doc = result && result.document ? result.document : null;
    if (!doc) {
      return;
    }
    const content = typeof result.content === "string" ? result.content : "";
    const canEditContent = projectContextCanEditContent(doc, result.content);
    const overlay = ensureShellDialogOverlay();
    overlay.innerHTML = "<form class='shell-dialog-card project-context-note-dialog' role='dialog' aria-modal='true' aria-label='Edit project context' data-project-context-edit-form data-project-context-edit-id='" + escapeAttr(id) + "'>" +
      "<header><div><p>Project context</p><h3>Edit shared context</h3><span>" + escapeHtml(doc.title || id) + "</span></div><button class='panel-icon' type='button' data-project-context-edit-cancel aria-label='Close'>&times;</button></header>" +
      "<label class='shell-dialog-field'><span>Title</span><input name='title' value='" + escapeAttr(doc.title || "") + "' required></label>" +
      "<label class='shell-dialog-field'><span>Type</span><select name='documentType'>" + projectContextEditDocumentTypeOptionsHtml(doc.documentType || "note") + "</select></label>" +
      "<label class='shell-dialog-field'><span>Include</span><select name='includeMode'>" + projectContextEditIncludeModeOptionsHtml(doc.includeMode || "retrieval") + "</select></label>" +
      (canEditContent
        ? "<label class='shell-dialog-field'><span>Content</span><textarea name='content' rows='10'>" + escapeHtml(content) + "</textarea></label>"
        : "<p class='shell-dialog-message'>This file has no editable text content. Its title, type, and include mode can still be updated.</p>") +
      "<footer><button class='quiet-button' type='button' data-project-context-edit-cancel>Cancel</button><button type='submit' class='quiet-button primary'>Save changes</button></footer>" +
    "</form>";
    overlay.hidden = false;
    const close = function() {
      overlay.hidden = true;
      overlay.innerHTML = "";
    };
    overlay.querySelectorAll("[data-project-context-edit-cancel]").forEach(function(button) {
      button.addEventListener("click", close);
    });
    const form = overlay.querySelector("[data-project-context-edit-form]");
    if (form) {
      form.addEventListener("submit", function(event) {
        event.preventDefault();
        void saveProjectContextEditFromOverlay(form, doc, canEditContent);
      });
    }
    const title = overlay.querySelector("input[name='title']");
    if (title && typeof title.focus === "function") {
      title.focus();
      if (typeof title.select === "function") {
        title.select();
      }
    }
  } catch (error) {
    renderSystemMessage(error.message || "Unable to edit project context.");
  }
}

async function saveProjectContextEditFromOverlay(form, doc, canEditContent) {
  const id = String(form && form.dataset ? form.dataset.projectContextEditId || "" : "").trim();
  if (!id) {
    return;
  }
  const titleField = form.querySelector("input[name='title']");
  const documentTypeField = form.querySelector("select[name='documentType']");
  const includeModeField = form.querySelector("select[name='includeMode']");
  const contentField = form.querySelector("textarea[name='content']");
  const title = titleField ? String(titleField.value || "").trim() : "";
  if (!title) {
    if (titleField && typeof titleField.focus === "function") titleField.focus();
    return;
  }
  const payload = {
    title,
    documentType: documentTypeField ? String(documentTypeField.value || doc.documentType || "note") : doc.documentType || "note",
    includeMode: includeModeField ? String(includeModeField.value || doc.includeMode || "retrieval") : doc.includeMode || "retrieval"
  };
  if (canEditContent && contentField) {
    payload.content = String(contentField.value || "");
  }
  const submit = form.querySelector("button[type='submit']");
  if (submit) {
    submit.disabled = true;
    submit.textContent = "Saving...";
  }
  try {
    await shellRequest("/projects/context/" + encodeURIComponent(id), {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    const overlay = document.getElementById("shell-dialog-overlay");
    if (overlay) {
      overlay.hidden = true;
      overlay.innerHTML = "";
    }
    await refreshProjectContextForActiveProject();
    openResearchProjectContextDocumentPanel(id);
    rerenderProjectContextInspectorPanelIfOpen();
    renderChat();
  } catch (error) {
    if (submit) {
      submit.disabled = false;
      submit.textContent = "Save changes";
    }
    renderSystemMessage(error.message || "Unable to update project context.");
  }
}

async function openResearchProjectContextDocumentPanel(documentId) {
  const id = String(documentId || "").trim();
  if (!id) {
    return;
  }
  try {
    const result = await shellRequest("/projects/context/" + encodeURIComponent(id));
    const doc = result && result.document ? result.document : null;
    if (!doc) {
      return;
    }
    openInlineFileViewerTab({
      key: "project-context::" + id,
      label: doc.title || "Project context",
      displayTitle: doc.title || "Project context",
      path: doc.contentPath || doc.originalPath || doc.title || "project-context.md",
      panelKicker: doc.documentType === "research-asset" ? "Project Studio asset" : "Project context",
      metaText: projectContextDocumentPropertiesLabel(doc),
      returnOnLastClose: "project-context",
      renderState: "project-context::" + id + "::" + String(doc.updatedAt || "") + "::" + String(result.content || "").length,
      bodyHtml: projectContextDocumentBodyHtml(doc, result.content || "")
    });
  } catch (error) {
    renderSystemMessage(error.message || "Unable to open project context document.");
  }
}

function conversationResearchAssetDownloadHtml(note) {
  if (!note || !note.content) {
    return "";
  }
  const filename = String(note.path || "research-asset.md").split("/").pop() || "research-asset.md";
  const mimeType = note.previewType === "markdown" ? "text/markdown" : "text/plain";
  const href = "data:" + mimeType + ";charset=utf-8," + encodeURIComponent(note.content);
  return "<div class='conversation-asset-download'><a class='primary-action' href='" + escapeAttr(href) + "' download='" + escapeAttr(filename) + "'>Download</a></div>";
}

async function processSelectedResearchSources(button) {
  const startingConversationId = shellState.conversationId || "";
  const startingSession = startingConversationId ? researchConversationSessionForId(startingConversationId) : activeProjectSessionPayload();
  if (!isResearchProjectSession(startingSession)) {
    renderSystemMessage("Select a research project before processing sources.");
    return;
  }
  const selected = researchSelectedSourceQueue();
  const blockedReason = researchProcessSelectedBlockedReason(selected);
  if (blockedReason) {
    renderSystemMessage(blockedReason);
    return;
  }
  const sourcesToProcess = selected.filter(researchSourceNeedsProcessing);
  const sourcesForRequest = researchSelectedCorpusSourcesForProcessing(selected);
  const urls = sourcesForRequest.filter(function(source) { return source.type === "url" && source.url; });
  const fileSources = sourcesForRequest.filter(function(source) { return source.type === "file"; });
  const localFileSources = sourcesToProcess.filter(function(source) { return source.type === "file" && source.file && !source.attachmentId; });
  const userResearchRequest = researchProcessingRequestDraft();

  shellState.sending = true;
  shellState.chat.selectionGuardUntil = 0;
  markResearchSourcesProcessing(sourcesToProcess, "pending");
  if (button) {
    button.disabled = true;
  }
  renderSessionList();
  renderChat();
  try {
    const conversationId = await ensureActiveResearchConversation(userResearchRequest || "Research sources");
    if (researchConversationBecameStale(conversationId)) {
      return;
    }
    await renameResearchConversationFromSources(conversationId, sourcesToProcess);
    if (researchConversationBecameStale(conversationId)) {
      return;
    }
    const uploadedAttachments = localFileSources.length > 0
      ? await uploadConversationAttachments(conversationId, localFileSources.map(function(source) { return source.file; }))
      : [];
    if (researchConversationBecameStale(conversationId)) {
      return;
    }
    uploadedAttachments.forEach(function(attachment, index) {
      const source = localFileSources[index];
      if (source) {
        source.attachmentId = attachment.id || "";
        source.attachmentPath = attachment.path || "";
        source.conversationId = attachment.conversationId || conversationId;
        source.contentPreview = attachment.contentPreview || "";
      }
    });
    for (const source of localFileSources) {
      await appendResearchSourceQueueEvent("research-source-updated", {
        sourceId: source.id || "",
        patch: {
          attachmentId: source.attachmentId || "",
          attachmentPath: source.attachmentPath || "",
          conversationId: source.conversationId || conversationId,
          contentPreview: source.contentPreview || ""
        }
      }, conversationId);
    }
    const attachmentIds = Array.from(new Set(
      fileSources.map(function(source) { return source.attachmentId || ""; })
        .concat(uploadedAttachments.map(function(attachment) { return attachment.id || ""; }))
        .filter(Boolean)
    ));
    const message = researchSelectedSourcesProcessMessage(userResearchRequest, urls, fileSources);
    const researchContext = researchCoordinatorMessageContext(userResearchRequest, "process-selected-sources", sourcesForRequest);
    if (researchConversationBecameStale(conversationId)) {
      return;
    }
    const result = await shellRequest("/coordinator/conversations/" + encodeURIComponent(conversationId) + "/messages", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        content: message,
        attachmentIds,
        repoPath: activeConversationProjectPath(),
        workflowTemplateId: "research-memo",
        researchContext,
        createRun: false
      })
    });
    if (researchConversationBecameStale(conversationId)) {
      return;
    }
    shellState.conversation = result.conversation;
    if (typeof rememberConversationDetails === "function") {
      rememberConversationDetails(result.conversation);
    }
    if (userResearchRequest) {
      const input = document.getElementById("chat-input");
      if (input) {
        input.value = "";
        autosizeInput({ target: input });
      }
    }
    const runId = researchRunIdFromProcessResult(result);
    markResearchSourcesProcessing(sourcesToProcess, runId || "pending");
    await persistResearchSourcesPatch(sourcesToProcess, {
      processingRunId: runId || "pending",
      processingStartedAt: sourcesToProcess[0] && sourcesToProcess[0].processingStartedAt || new Date().toISOString(),
      processedRunId: "",
      processedAt: ""
    }, conversationId);
    if (researchConversationBecameStale(conversationId)) {
      return;
    }
    await refreshCoordinatorTurns(conversationId);
    if (researchConversationBecameStale(conversationId)) {
      return;
    }
    clearPendingCoordinatorMessage();
    renderChat();
    await refreshShellState();
  } catch (error) {
    clearResearchSourcesProcessing(sourcesToProcess);
    clearPendingCoordinatorMessage();
    renderSystemMessage(error.message || "Unable to process selected sources.");
  } finally {
    shellState.sending = false;
    renderSessionList();
    renderChat();
  }
}

function researchSelectedCorpusSourcesForProcessing(selectedSources) {
  return (selectedSources || []).filter(function(source) {
    return source && source.selected !== false && (researchSourceNeedsProcessing(source) || researchSourceIsProcessed(source));
  });
}

function researchSelectedSourcesProcessMessage(userResearchRequest, urls, fileSources) {
  return [
    userResearchRequest
      ? "Process the selected research sources to answer this user research request:\\n" + userResearchRequest
      : "Inspect the selected research sources and write a concise, polished summary of the content.",
    "",
    "Requirements:",
    userResearchRequest
      ? "- Write the answer directly in this chat as rendered markdown, focused on the user research request."
      : "- Write the answer directly in this chat as rendered markdown.",
    "- Include inline citations for every factual claim, every bullet, and every numbered item.",
    "- Cite web links as normal markdown links to the original URL.",
    "- Cite uploaded files inline by file name.",
    "- If a sentence or bullet combines multiple sources, cite each source on that same sentence or bullet.",
    "- Do not show workflow plans, artifact lists, proposed artifact content, or internal implementation notes.",
    "- Do not include notes to yourself, citation instructions, or phrases like 'citations to include in final user-facing response'.",
    "",
    urls.length ? "Selected web links:\\n" + urls.map(function(source) { return "- " + source.url; }).join("\\n") : "",
    fileSources.length ? "Selected files:\\n" + fileSources.map(researchSelectedFileSourceLine).join("\\n") : ""
  ].filter(Boolean).join("\\n");
}

function researchSelectedFileSourceLine(source) {
  const name = source.name || source.attachmentPath || "uploaded-source";
  const details = [
    source.mimeType ? "mime: " + source.mimeType : "",
    source.attachmentId ? "attachment id: " + source.attachmentId : "",
    source.attachmentPath ? "local path: " + source.attachmentPath : ""
  ].filter(Boolean);
  return "- " + name + (details.length ? " (" + details.join("; ") + ")" : "");
}

function researchCoordinatorMessageContext(userRequest, sourceAction, sourceOverride) {
  const session = shellState.conversation && shellState.conversation.session
    ? shellState.conversation.session
    : findConversationSession(shellState.conversationId);
  if (!isResearchProjectSession(session)) {
    return undefined;
  }
  const runId = researchProjectRunId(session);
  const runIds = researchProjectRunIds(session);
  const isProcessSelected = sourceAction === "process-selected-sources";
  const processedArtifacts = !isProcessSelected ? researchArtifactItemsForRuns(runIds).filter(function(artifact) {
    return artifact && artifact.path && !isMachineReadableResearchArtifact(artifact);
  }) : [];
  const sources = Array.isArray(sourceOverride) ? sourceOverride : researchSourceQueue();
  const queuedSources = sources.filter(function(source) {
    return source && researchSourceNeedsProcessing(source);
  });
  const selectedSources = sources.filter(function(source) {
    return source && source.selected !== false;
  });
  return {
    sourceAction: sourceAction || "chat-with-sources",
    userRequest: String(userRequest || "").trim(),
    selectedSourceCount: selectedSources.length,
    queuedSourceCount: queuedSources.length,
    processedArtifactCount: processedArtifacts.length,
    sources: sources.slice(0, 24).map(researchCoordinatorSourceContext)
  };
}

function researchCoordinatorSourceContext(source) {
  if (source.type === "url") {
    return {
      id: source.id || "",
      type: "url",
      title: source.title || "",
      url: source.url || "",
      processingRunId: source.processingRunId || "",
      processedRunId: source.processedRunId || ""
    };
  }
  return {
    id: source.id || "",
    type: "file",
    name: source.name || "",
    mimeType: source.mimeType || "",
    size: Number(source.size || 0) || undefined,
    attachmentId: source.attachmentId || "",
    attachmentPath: source.attachmentPath || "",
    processingRunId: source.processingRunId || "",
    processedRunId: source.processedRunId || ""
  };
}

function markResearchSourcesProcessing(sources, runId) {
  const now = new Date().toISOString();
  (sources || []).forEach(function(source) {
    source.processingRunId = runId || "pending";
    source.processingStartedAt = source.processingStartedAt || now;
    source.processedRunId = "";
    source.processedAt = "";
  });
}

function clearResearchSourcesProcessing(sources) {
  (sources || []).forEach(function(source) {
    source.processingRunId = "";
    source.processingStartedAt = "";
  });
}

function researchRunIdFromProcessResult(result) {
  if (result && result.run && result.run.id) {
    return String(result.run.id);
  }
  const session = result && result.conversation && result.conversation.session ? result.conversation.session : null;
  return researchProjectRunId(session);
}

async function persistResearchSourcesPatch(sources, patch, targetConversationId) {
  for (const source of sources || []) {
    await appendResearchSourceQueueEvent("research-source-updated", {
      sourceId: source.id || "",
      patch
    }, targetConversationId);
  }
}

async function renameResearchConversationFromSources(conversationId, sources) {
  const title = researchConversationTitleFromSources(sources);
  if (!conversationId || !title) {
    return;
  }
  const session = shellState.conversation && shellState.conversation.session
    ? shellState.conversation.session
    : findConversationSession(conversationId);
  const currentTitle = String(session && session.title || "").trim();
  if (!shouldReplaceResearchConversationTitle(currentTitle)) {
    return;
  }
  try {
    const result = await shellRequest("/coordinator/conversations/" + encodeURIComponent(conversationId), {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title })
    });
    if (researchConversationBecameStale(conversationId)) {
      return;
    }
    shellState.conversation = result;
    if (typeof rememberConversationDetails === "function") {
      rememberConversationDetails(result);
    }
    shellState.conversations = (shellState.conversations || []).map(function(item) {
      return item.id === conversationId ? result.session : item;
    });
    renderSessionList();
  } catch {
    // The coordinator can still process the sources if the cosmetic rename fails.
  }
}

function shouldReplaceResearchConversationTitle(title) {
  const normalized = String(title || "").trim().toLowerCase();
  return !normalized ||
    normalized === "untitled session" ||
    normalized === "coordinator conversation" ||
    normalized.indexOf("inspect the selected research sources") === 0 ||
    normalized.indexOf("process selected research source") === 0;
}

function researchConversationTitleFromSources(sources) {
  const labels = (sources || []).map(researchSourceTitleForConversation).filter(Boolean);
  const primary = labels[0] || conversationProjectName(shellState.conversation && shellState.conversation.session || findConversationSession(shellState.conversationId) || activeProjectSessionPayload());
  const suffix = labels.length > 1 ? " +" + String(labels.length - 1) + " source" + (labels.length - 1 === 1 ? "" : "s") : "";
  return truncateMiddle("Research: " + primary + suffix, 72);
}

function researchSourceTitleForConversation(source) {
  if (!source) {
    return "";
  }
  if (source.type === "url") {
    const title = String(source.title || "").trim();
    if (title && !source.titleLoading) {
      return cleanResearchConversationTitle(title);
    }
    return cleanResearchConversationTitle(researchSourceFallbackTitle(source.url || ""));
  }
  const name = String(source.name || "").trim();
  return cleanResearchConversationTitle(name.replace(/\\.[a-z0-9]{1,8}$/i, ""));
}

function cleanResearchConversationTitle(value) {
  return String(value || "")
    .replace(/\\s+[|·-]\\s+[^|·-]{1,30}$/g, "")
    .replace(/\\s+/g, " ")
    .trim();
}

function normalizeResearchSourceUrl(value) {
  const text = String(value || "").trim();
  if (!text) {
    return "";
  }
  const candidate = /^https?:\\/\\//i.test(text) ? text : "https://" + text;
  try {
    const url = new URL(candidate);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

function researchOutboundMessageContent(content) {
  const session = shellState.conversation && shellState.conversation.session
    ? shellState.conversation.session
    : findConversationSession(shellState.conversationId);
  if (!isResearchProjectSession(session)) {
    return content;
  }
  const runId = researchProjectRunId(session);
  const runIds = researchProjectRunIds(session);
  const artifacts = researchArtifactItemsForRuns(runIds)
    .filter(function(artifact) {
      return artifact && artifact.path && !isMachineReadableResearchArtifact(artifact);
    })
    .slice(0, 30);
  const originalSources = researchOriginalSourceReferences();
  const queuedSources = researchSourceQueue().filter(function(source) {
    return source && researchSourceNeedsProcessing(source);
  });
  const originalSourceList = originalSources.length
    ? originalSources.map(function(source) {
      if (source.type === "url") {
        const label = source.title && !source.titleLoading ? source.title : researchSourceFallbackTitle(source.url || "");
        return "- Web: " + label + " " + source.url;
      }
      return "- File: " + (source.name || "uploaded source");
    }).join("\\n")
    : "";
  const queuedSourceList = queuedSources.length
    ? queuedSources.slice(0, 12).map(function(source) {
      if (source.type === "url") {
        const label = source.title && !source.titleLoading ? source.title : researchSourceFallbackTitle(source.url || "");
        return "- Queued web source, not processed: " + label + " " + source.url;
      }
      return "- Queued file, not processed: " + (source.name || "uploaded source");
    }).join("\\n")
    : "";
  const sourceList = artifacts.length
    ? artifacts.map(function(artifact) { return "- " + artifact.path + " (" + researchArtifactLabel(artifact) + ")"; }).join("\\n")
    : "- No processed source artifacts are loaded yet.";
  const primaryResult = runId ? shellState.primaryResultByRunId[runId] : null;
  const researchContext = [
    primaryResult && primaryResult.content ? "Primary research summary:\\n" + researchContextExcerptMarkdown(primaryResult.content, 5000) : "",
    artifacts.map(function(artifact) {
      return artifact && artifact.summary
        ? "- " + artifact.path + ": " + artifact.summary
        : "";
    }).filter(Boolean).join("\\n")
  ].filter(Boolean).join("\\n\\n");
  return String(content || "").trim() +
    "\\n\\n---\\nResearch response requirements:" +
    "\\n- Answer only from processed research artifacts and saved research outputs." +
    "\\n- Queued sources in the Sources panel are not citation-ready; do not fetch, process, summarize, or cite queued sources unless the user explicitly asks to process selected sources." +
    "\\n- If no processed artifacts are available but queued sources are listed, respond conversationally by confirming the user's objective and asking them to process the selected sources before you answer from those sources." +
    "\\n- Inline citations are mandatory for every factual claim, every bullet, and every numbered item." +
    "\\n- Cite web sources as markdown links to the original URL using the format [source title](URL)." +
    "\\n- Cite uploaded files inline by file name, for example [source.pdf]." +
    "\\n- If a claim combines multiple sources, include multiple inline citations on that same sentence or bullet." +
    "\\n- If the sources do not support an answer, say what is missing instead of guessing." +
    "\\n- Never include internal instructions, note-to-self text, or citation planning text in the answer." +
    "\\n- When creating assets, preserve citations and make the result readable by a non-technical user." +
    (originalSourceList ? "\\nProcessed original sources available for citation:\\n" + originalSourceList : "") +
    (queuedSourceList ? "\\nQueued sources awaiting explicit processing:\\n" + queuedSourceList : "") +
    "\\nCurrent readable research artifacts:\\n" + sourceList +
    (researchContext ? "\\n\\nCurrent processed research context:\\n" + researchContext : "");
}

function researchContextExcerptMarkdown(content, limit) {
  const normalized = String(content || "").trim();
  if (normalized.length <= limit) {
    return normalized;
  }
  const excerpt = normalized.slice(0, limit);
  const lastBreak = Math.max(excerpt.lastIndexOf("\\n## "), excerpt.lastIndexOf("\\n- "), excerpt.lastIndexOf("\\n\\n"));
  return excerpt.slice(0, lastBreak > 800 ? lastBreak : limit).trim();
}

function researchMessageCreateRunPreference(content) {
  const session = shellState.conversation && shellState.conversation.session
    ? shellState.conversation.session
    : findConversationSession(shellState.conversationId);
  if (!isResearchProjectSession(session)) {
    return undefined;
  }
  const text = String(content || "").trim().toLowerCase();
  if (/^(add|fetch|import)\\s+(this\\s+)?(web\\s+)?source\\b/.test(text) || /^create\\s+(a|an|the)\\s+/.test(text) || /^generate\\s+/.test(text) || /^build\\s+/.test(text)) {
    return undefined;
  }
  if (/\\b(search|find|gather|discover|retrieve|look\\s+up|web|transcript|youtube|yt|url|link)\\b/.test(text)) {
    return true;
  }
  return false;
}

function researchMessageWorkflowTemplatePreference(content, createRunPreference) {
  const session = shellState.conversation && shellState.conversation.session
    ? shellState.conversation.session
    : findConversationSession(shellState.conversationId);
  if (!isResearchProjectSession(session) || createRunPreference === false) {
    return undefined;
  }
  return "research-memo";
}
`;
