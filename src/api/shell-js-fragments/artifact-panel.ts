export const SHELL_ARTIFACT_PANEL_JS = `
const SHELL_ARTIFACT_CONTENT_CACHE_LIMIT = 48;

async function openArtifactPanel(runId, artifactPath, options) {
  if (!runId || !artifactPath) {
    return;
  }
  const pageNumber = options && options.pageNumber ? Number(options.pageNumber) : 0;
  const displayTitle = options && options.displayTitle ? String(options.displayTitle) : "";
  const panelKicker = options && options.panelKicker != null ? String(options.panelKicker || "") : "File viewer";
  const hideMeta = Boolean(options && options.hideMeta);
  const useArtifactTabs = !(options && options.replace === true);
  const returnOnLastClose = options && options.returnOnLastClose === "run" ? "run" : "close";
  const returnToWorkflowOperations = Boolean(options && options.returnToWorkflowOperations) ||
    Boolean(options && options.taskSessionTabs && shellState.artifactPanel.returnToWorkflowOperations);
  shellState.artifactPanel.open = true;
  shellState.artifactPanel.view = shellState.view;
  shellState.artifactPanel.workflowRunContext = null;
  shellState.artifactPanel.returnToWorkflowOperations = returnToWorkflowOperations;
  applyPanelState();
  const cachedArtifact = cachedRunArtifactContent(runId, artifactPath);

  if (useArtifactTabs) {
    if (!shellState.artifactPanel.contextSessionId) {
      shellState.artifactPanel.contextRunId = runId;
    }
    const tabKey = artifactTabKey(runId, artifactPath);
    upsertArtifactTab({
      key: tabKey,
      runId,
      path: artifactPath,
      label: displayTitle || artifactPath.split("/").pop() || artifactPath,
      displayTitle,
      panelKicker,
      hideMeta,
      pageNumber,
      returnOnLastClose,
      metadata: cachedArtifact ? cachedArtifact.metadata : undefined,
      content: cachedArtifact ? cachedArtifact.content : undefined,
      loading: !cachedArtifact
    });
    shellState.artifactPanel.activeTabKey = tabKey;
    renderArtifactPanelTabs();
    if (!shellState.artifactPanel.contextSessionId) {
      document.querySelector(".panel-kicker").textContent = panelKicker;
      document.getElementById("artifact-panel-title").textContent = displayTitle || "Run files";
    }
    if (cachedArtifact) {
      renderTaskSessionArtifactTab(findActiveArtifactTab());
    } else {
      document.getElementById("artifact-panel-meta").textContent = hideMeta ? "" : "Loading artifact.";
      document.getElementById("artifact-panel-content").innerHTML = "<p class='muted'>Loading...</p>";
    }
  } else {
    shellState.artifactPanel.contextSessionId = "";
    shellState.artifactPanel.contextRunId = runId;
    shellState.artifactPanel.tabs = [];
    shellState.artifactPanel.activeTabKey = "";
    renderArtifactPanelTabs();
    document.querySelector(".panel-kicker").textContent = panelKicker;
    document.getElementById("artifact-panel-title").textContent = displayTitle || artifactPanelDisplayTitle({ path: artifactPath, label: artifactPath }, artifactPath);
    if (cachedArtifact) {
      renderArtifactPanel(cachedArtifact.metadata, cachedArtifact.path || artifactPath, cachedArtifact.content || "", {
        pageNumber,
        displayTitle,
        panelKicker,
        hideMeta
      });
    } else {
      document.getElementById("artifact-panel-meta").textContent = hideMeta ? "" : "Loading artifact.";
      document.getElementById("artifact-panel-content").innerHTML = "<p class='muted'>Loading...</p>";
    }
  }

  try {
    const metadata = await findArtifactMetadata(runId, artifactPath);
    metadata.runId = runId;
    const validatedCachedArtifact = cachedArtifactContentUnchanged(runId, artifactPath, cachedArtifact, metadata)
      ? rememberRunArtifactContent(runId, cachedArtifact.path || artifactPath, metadata, cachedArtifact.content || "")
      : null;
    if (validatedCachedArtifact) {
      if (useArtifactTabs) {
        const tab = {
          key: artifactTabKey(runId, validatedCachedArtifact.path || artifactPath),
          runId,
          path: validatedCachedArtifact.path || artifactPath,
          label: displayTitle || metadata.label || (validatedCachedArtifact.path || artifactPath).split("/").pop() || artifactPath,
          metadata,
          content: validatedCachedArtifact.content || "",
          displayTitle,
          panelKicker,
          hideMeta,
          pageNumber,
          returnOnLastClose,
          loading: false
        };
        upsertArtifactTab(tab);
        shellState.artifactPanel.activeTabKey = tab.key;
      }
      return;
    }
    const artifact = await shellRequest("/runs/" + encodeURIComponent(runId) + "/artifact?path=" + encodeURIComponent(artifactPath));
    const cachedAfterFetch = rememberRunArtifactContent(runId, artifact.path || artifactPath, metadata, artifact.content || "");
    const contentChanged = !cachedArtifact ||
      cachedArtifact.cacheKey !== cachedAfterFetch.cacheKey ||
      cachedArtifact.content !== cachedAfterFetch.content ||
      cachedArtifact.path !== cachedAfterFetch.path;
    if (useArtifactTabs) {
      const tab = {
        key: artifactTabKey(runId, artifact.path || artifactPath),
        runId,
        path: artifact.path || artifactPath,
        label: displayTitle || metadata.label || (artifact.path || artifactPath).split("/").pop() || artifactPath,
        metadata,
        content: artifact.content || "",
        displayTitle,
        panelKicker,
        hideMeta,
        pageNumber,
        returnOnLastClose,
        loading: false
      };
      upsertArtifactTab(tab);
      shellState.artifactPanel.activeTabKey = tab.key;
      if (contentChanged) {
        renderTaskSessionArtifactTab(tab);
      }
      return;
    }
    if (contentChanged) {
      renderArtifactPanel(metadata, artifact.path || artifactPath, artifact.content || "", {
        pageNumber,
        displayTitle,
        panelKicker,
        hideMeta
      });
    }
  } catch (error) {
    if (useArtifactTabs) {
      const tab = (shellState.artifactPanel.tabs || []).find(function(candidate) {
        return candidate.key === artifactTabKey(runId, artifactPath);
      }) || findActiveArtifactTab();
      if (tab) {
        tab.loading = false;
        tab.error = error.message || "Artifact load failed.";
        renderTaskSessionArtifactTab(tab);
        return;
      }
      renderArtifactPanelTabs();
      return;
    }
    document.getElementById("artifact-panel-meta").textContent = hideMeta ? "" : "Unable to load artifact.";
    document.getElementById("artifact-panel-content").innerHTML = "<p class='muted'>" + escapeHtml(error.message || "Artifact load failed.") + "</p>";
  }
}

function cachedRunArtifactContent(runId, artifactPath) {
  const metadata = findCachedArtifactMetadata(runId, artifactPath);
  const cacheKey = artifactContentCacheKey(runId, artifactPath, metadata);
  const entry = cacheKey ? shellState.artifactContentCacheByKey[cacheKey] : null;
  if (!entry) {
    return null;
  }
  touchBoundedCacheKey(shellState.artifactContentCacheOrder, cacheKey, SHELL_ARTIFACT_CONTENT_CACHE_LIMIT, function(expiredKey) {
    delete shellState.artifactContentCacheByKey[expiredKey];
  });
  return entry;
}

function rememberRunArtifactContent(runId, artifactPath, metadata, content) {
  const cacheKey = artifactContentCacheKey(runId, artifactPath, metadata);
  const entry = {
    cacheKey,
    runId,
    path: artifactPath,
    metadata,
    content: String(content || ""),
    cachedAt: Date.now()
  };
  shellState.artifactContentCacheByKey[cacheKey] = entry;
  touchBoundedCacheKey(shellState.artifactContentCacheOrder, cacheKey, SHELL_ARTIFACT_CONTENT_CACHE_LIMIT, function(expiredKey) {
    delete shellState.artifactContentCacheByKey[expiredKey];
  });
  return entry;
}

function invalidateArtifactContentCacheForRun(runId) {
  const prefix = String(runId || "") + "::";
  if (!prefix.trim()) {
    return;
  }
  Object.keys(shellState.artifactContentCacheByKey || {}).forEach(function(cacheKey) {
    if (cacheKey.indexOf(prefix) === 0) {
      delete shellState.artifactContentCacheByKey[cacheKey];
    }
  });
  shellState.artifactContentCacheOrder = (shellState.artifactContentCacheOrder || []).filter(function(cacheKey) {
    return cacheKey.indexOf(prefix) !== 0;
  });
}

function artifactContentCacheKey(runId, artifactPath, metadata) {
  return [runId, artifactPath, artifactMetadataSignature(metadata || {})].map(function(part) {
    return String(part || "");
  }).join("::");
}

function artifactMetadataSignature(metadata) {
  const fields = [
    metadata && metadata.path,
    metadata && metadata.hash,
    metadata && metadata.contentHash,
    metadata && metadata.sha256,
    metadata && metadata.updatedAt,
    metadata && metadata.size,
    metadata && metadata.bytes
  ].filter(function(value) {
    return value !== undefined && value !== null && String(value) !== "";
  });
  return fields.length ? fields.join("|") : "metadata-unversioned";
}

function cachedArtifactContentUnchanged(runId, artifactPath, cachedArtifact, metadata) {
  if (!cachedArtifact || !artifactMetadataCanValidateContent(metadata)) {
    return false;
  }
  const resolvedPath = metadata && metadata.path ? metadata.path : artifactPath;
  return cachedArtifact.cacheKey === artifactContentCacheKey(runId, resolvedPath, metadata) &&
    cachedArtifact.path === resolvedPath;
}

function artifactMetadataCanValidateContent(metadata) {
  return Boolean(metadata && [
    metadata.hash,
    metadata.contentHash,
    metadata.sha256,
    metadata.updatedAt,
    metadata.size,
    metadata.bytes
  ].some(function(value) {
    return value !== undefined && value !== null && String(value) !== "";
  }));
}

function findCachedArtifactMetadata(runId, artifactPath) {
  const cached = shellState.artifactIndexByRunId && shellState.artifactIndexByRunId[runId] ? shellState.artifactIndexByRunId[runId] : {};
  const artifacts = Array.isArray(cached.artifacts) ? cached.artifacts : Array.isArray(cached.index) ? cached.index : [];
  return artifacts.find(function(artifact) {
    return artifact.path === artifactPath;
  }) || {
    path: artifactPath,
    label: artifactPath.split("/").pop() || artifactPath,
    previewType: inferPreviewType(artifactPath),
    purpose: "artifact"
  };
}

async function openConversationArtifactPanel(artifactPath) {
  if (!shellState.conversationId || !artifactPath) {
    return;
  }
  shellState.artifactPanel.open = true;
  shellState.artifactPanel.view = shellState.view;
  shellState.artifactPanel.contextSessionId = shellState.conversationId;
  shellState.artifactPanel.contextRunId = "";
  shellState.artifactPanel.workflowRunContext = null;
  shellState.artifactPanel.tabs = [];
  shellState.artifactPanel.activeTabKey = "";
  applyPanelState();
  renderArtifactPanelTabs();
  document.querySelector(".panel-kicker").textContent = "Conversation file";
  document.getElementById("artifact-panel-title").textContent = artifactPath.split("/").pop() || artifactPath;
  document.getElementById("artifact-panel-meta").textContent = "Loading file.";
  document.getElementById("artifact-panel-content").innerHTML = "<p class='muted'>Loading...</p>";
  try {
    const artifact = await shellRequest("/coordinator/conversations/" + encodeURIComponent(shellState.conversationId) + "/artifact?path=" + encodeURIComponent(artifactPath));
    const pathname = artifact.path || artifactPath;
    const metadata = {
      path: pathname,
      label: pathname.split("/").pop() || pathname,
      previewType: inferPreviewType(pathname),
      purpose: "conversation",
      status: "draft"
    };
    renderArtifactPanel(metadata, pathname, artifact.content || "");
    document.querySelector(".panel-kicker").textContent = "Conversation file";
  } catch (error) {
    document.getElementById("artifact-panel-meta").textContent = "Unable to load file.";
    document.getElementById("artifact-panel-content").innerHTML = "<p class='muted'>" + escapeHtml(error.message || "File load failed.") + "</p>";
  }
}

async function findArtifactMetadata(runId, artifactPath) {
  if (!shellState.artifactIndexByRunId[runId]) {
    shellState.artifactIndexByRunId[runId] = await shellRequest("/runs/" + encodeURIComponent(runId) + "/artifact-index");
  }
  const cached = shellState.artifactIndexByRunId[runId] || {};
  const artifacts = Array.isArray(cached.artifacts) ? cached.artifacts : Array.isArray(cached.index) ? cached.index : [];
  return artifacts.find(function(artifact) {
    return artifact.path === artifactPath;
  }) || {
    path: artifactPath,
    label: artifactPath,
    previewType: inferPreviewType(artifactPath),
    purpose: "artifact"
  };
}

async function openRunPanel(runId) {
  if (!runId) {
    return;
  }
  markKnownTerminalRunStatusSeen(runId);
  const requestToken = nextArtifactPanelRequestToken("run", runId);
  shellState.artifactPanel.open = true;
  shellState.artifactPanel.view = shellState.view;
  shellState.artifactPanel.workflowRunContext = null;
  shellState.artifactPanel.contextSessionId = "";
  shellState.artifactPanel.contextRunId = runId;
  shellState.artifactPanel.tabs = [];
  shellState.artifactPanel.activeTabKey = "";
  applyPanelState();
  renderArtifactPanelTabs();
  const cachedWorkspace = shellState.workspaceByRunId && shellState.workspaceByRunId[runId] ? shellState.workspaceByRunId[runId] : null;
  if (cachedWorkspace) {
    renderRunPanel(runId, cachedWorkspace, shellState.artifactIndexByRunId[runId] || cachedWorkspace.artifacts || {}, {}, null, null, null, []);
  } else {
    document.querySelector(".panel-kicker").textContent = "Run";
    document.getElementById("artifact-panel-title").textContent = runId;
    document.getElementById("artifact-panel-meta").textContent = "Loading run.";
    document.getElementById("artifact-panel-content").innerHTML = "<p class='muted'>Loading...</p>";
  }

  try {
    const results = await Promise.all([
      shellRequest("/runs/" + encodeURIComponent(runId) + "/workspace"),
      shellRequest("/runs/" + encodeURIComponent(runId) + "/artifact-index").catch(function() { return null; }),
      shellRequest("/runs/" + encodeURIComponent(runId) + "/audit-view").catch(function() { return null; })
    ]);
    const workspace = results[0] || {};
    const artifactIndex = results[1] || workspace.artifacts || {};
    const auditView = results[2] || {};
    const run = workspace.run || (auditView && auditView.run) || { id: runId };
    markTerminalRunStatusSeen(runId, run);
    shellState.workspaceByRunId[runId] = workspace;
    if (artifactIndex) {
      shellState.artifactIndexByRunId[runId] = artifactIndex;
    }
    if (!artifactPanelRequestIsCurrent(requestToken, "run", runId)) {
      return;
    }
    const taskQueue = await fetchRunPanelTaskQueue(runId, artifactIndex);
    const taskLedger = await fetchRunPanelTaskLedger(runId, artifactIndex);
    const architectHandoff = await fetchRunPanelArchitectHandoff(runId, artifactIndex);
    const gitOperations = await fetchRunPanelGitOperations(runId, run);
    if (!artifactPanelRequestIsCurrent(requestToken, "run", runId)) {
      return;
    }
    renderRunPanel(runId, workspace, artifactIndex, auditView, taskQueue, taskLedger, architectHandoff, gitOperations);
    focusRunPanelRetrySection();
    scheduleActiveRunRefresh();
  } catch (error) {
    if (!artifactPanelRequestIsCurrent(requestToken, "run", runId)) {
      return;
    }
    document.getElementById("artifact-panel-meta").textContent = "Unable to load run.";
    document.getElementById("artifact-panel-content").innerHTML = "<p class='muted'>" + escapeHtml(error.message || "Run load failed.") + "</p>";
  }
}

async function openArtifactsPanelTabs(runId, artifactPaths) {
  const paths = Array.isArray(artifactPaths)
    ? artifactPaths.filter(Boolean)
    : String(artifactPaths || "").split(",").map(function(pathname) { return pathname.trim(); }).filter(Boolean);
  const uniquePaths = Array.from(new Set(paths));
  if (!runId || uniquePaths.length === 0) {
    return;
  }
  shellState.artifactPanel.open = true;
  shellState.artifactPanel.view = shellState.view;
  shellState.artifactPanel.workflowRunContext = null;
  shellState.artifactPanel.contextSessionId = "";
  shellState.artifactPanel.contextRunId = runId;
  shellState.artifactPanel.tabs = uniquePaths.map(function(pathname) {
    const cachedArtifact = cachedRunArtifactContent(runId, pathname);
    return {
      key: artifactTabKey(runId, pathname),
      runId,
      path: pathname,
      label: pathname.split("/").pop() || pathname,
      metadata: cachedArtifact ? cachedArtifact.metadata : undefined,
      content: cachedArtifact ? cachedArtifact.content : undefined,
      loading: !cachedArtifact
    };
  });
  shellState.artifactPanel.activeTabKey = shellState.artifactPanel.tabs[0] ? shellState.artifactPanel.tabs[0].key : "";
  applyPanelState();
  renderArtifactPanelTabs();
  document.querySelector(".panel-kicker").textContent = "Output assets";
  document.getElementById("artifact-panel-title").textContent = "Run outputs";
  document.getElementById("artifact-panel-meta").textContent = String(uniquePaths.length) + " file" + (uniquePaths.length === 1 ? "" : "s");
  document.getElementById("artifact-panel-content").innerHTML = "<p class='muted'>Loading...</p>";

  await Promise.all(shellState.artifactPanel.tabs.map(async function(tab) {
    try {
      const metadata = await findArtifactMetadata(runId, tab.path);
      metadata.runId = runId;
      const cachedArtifact = cachedRunArtifactContent(runId, tab.path);
      const validatedCachedArtifact = cachedArtifactContentUnchanged(runId, tab.path, cachedArtifact, metadata)
        ? rememberRunArtifactContent(runId, cachedArtifact.path || tab.path, metadata, cachedArtifact.content || "")
        : null;
      if (validatedCachedArtifact) {
        tab.metadata = metadata;
        tab.label = metadata.label || tab.path.split("/").pop() || tab.path;
        tab.content = validatedCachedArtifact.content || "";
        tab.loading = false;
        return;
      }
      const artifact = await shellRequest("/runs/" + encodeURIComponent(runId) + "/artifact?path=" + encodeURIComponent(tab.path));
      rememberRunArtifactContent(runId, artifact.path || tab.path, metadata, artifact.content || "");
      tab.metadata = metadata;
      tab.label = metadata.label || tab.path.split("/").pop() || tab.path;
      tab.content = artifact.content || "";
      tab.loading = false;
    } catch (error) {
      tab.loading = false;
      tab.error = error.message || "Artifact load failed.";
    }
  }));
  renderArtifactPanelTabs();
  const active = findActiveArtifactTab() || shellState.artifactPanel.tabs[0];
  if (active) {
    renderTaskSessionArtifactTab(active);
  }
}

async function fetchRunPanelTaskQueue(runId, artifactIndex) {
  if (!runId || !runPanelHasArtifactPath(artifactIndex, "tasks/task-cards.json")) {
    return null;
  }
  try {
    const artifact = await shellRequest("/runs/" + encodeURIComponent(runId) + "/artifact?path=" + encodeURIComponent("tasks/task-cards.json"));
    const parsed = JSON.parse(artifact && artifact.content ? artifact.content : "{}");
    const cards = Array.isArray(parsed && parsed.cards)
      ? parsed.cards
      : Array.isArray(parsed)
        ? parsed
        : [];
    return Object.assign({}, parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {}, { cards: cards });
  } catch (error) {
    return { cards: [], error: error && error.message ? error.message : "Unable to load task queue." };
  }
}

function runPanelHasArtifactPath(artifactIndex, pathname) {
  return runPanelArtifactItems(artifactIndex).some(function(artifact) {
    return artifact && artifact.path === pathname;
  });
}

async function fetchRunPanelTaskLedger(runId, artifactIndex) {
  if (!runId || !runPanelHasArtifactPath(artifactIndex, "tasks/task-ledger.json")) {
    return null;
  }
  try {
    const artifact = await shellRequest("/runs/" + encodeURIComponent(runId) + "/artifact?path=" + encodeURIComponent("tasks/task-ledger.json"));
    const parsed = JSON.parse(artifact && artifact.content ? artifact.content : "{}");
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch (error) {
    return { error: error && error.message ? error.message : "Unable to load task ledger." };
  }
}

async function fetchRunPanelArchitectHandoff(runId, artifactIndex) {
  const hasGuidance = runPanelHasArtifactPath(artifactIndex, "work/architect-guidance.json");
  const hasDiagnosis = runPanelHasArtifactPath(artifactIndex, "work/architect-diagnosis.md");
  if (!runId || (!hasGuidance && !hasDiagnosis)) {
    return null;
  }
  try {
    const results = await Promise.all([
      hasGuidance
        ? shellRequest("/runs/" + encodeURIComponent(runId) + "/artifact?path=" + encodeURIComponent("work/architect-guidance.json")).catch(function(error) {
            return { error: error && error.message ? error.message : "Unable to load architect guidance." };
          })
        : null,
      hasDiagnosis
        ? shellRequest("/runs/" + encodeURIComponent(runId) + "/artifact?path=" + encodeURIComponent("work/architect-diagnosis.md")).catch(function(error) {
            return { error: error && error.message ? error.message : "Unable to load architect diagnosis." };
          })
        : null
    ]);
    const guidanceArtifact = results[0];
    const diagnosisArtifact = results[1];
    let guidance = null;
    if (guidanceArtifact && guidanceArtifact.content) {
      try {
        guidance = JSON.parse(guidanceArtifact.content);
      } catch {
        guidance = { summary: String(guidanceArtifact.content || "").trim() };
      }
    }
    return {
      guidance,
      diagnosis: diagnosisArtifact && diagnosisArtifact.content ? String(diagnosisArtifact.content || "") : "",
      guidanceError: guidanceArtifact && guidanceArtifact.error ? guidanceArtifact.error : "",
      diagnosisError: diagnosisArtifact && diagnosisArtifact.error ? diagnosisArtifact.error : "",
      hasGuidance,
      hasDiagnosis
    };
  } catch (error) {
    return { error: error && error.message ? error.message : "Unable to load architect handoff." };
  }
}

async function fetchRunPanelGitOperations(runId, run) {
  const conversationId = shellState.conversationId || "";
  if (!conversationId) {
    return [];
  }
  try {
    const turns = await shellRequest("/coordinator/conversations/" + encodeURIComponent(conversationId) + "/turns");
    return (Array.isArray(turns) ? turns : []).flatMap(function(turn) {
      const referencedRunIds = turn && turn.actionPlan && turn.actionPlan.references && Array.isArray(turn.actionPlan.references.runIds)
        ? turn.actionPlan.references.runIds
        : [];
      const operations = Array.isArray(turn && turn.gitOperations) ? turn.gitOperations : [];
      return operations.filter(function(operation) {
        if (!operation) {
          return false;
        }
        if (referencedRunIds.includes(runId)) {
          return true;
        }
        return run && run.repoPath && operation.repoPath === run.repoPath;
      }).map(function(operation) {
        return Object.assign({}, operation, {
          turnId: turn.id || "",
          turnUpdatedAt: turn.updatedAt || turn.createdAt || ""
        });
      });
    });
  } catch {
    return [];
  }
}

function renderRunPanel(runId, workspace, artifactIndex, auditView, taskQueue, taskLedger, architectHandoff, gitOperations) {
  const run = workspace.run || (auditView && auditView.run) || { id: runId };
  const summary = workspace.summary || (auditView && auditView.summary) || {};
  const latestModel = summary.latestModelCall || {};
  const openDetails = captureArtifactPanelOpenDetails();
  document.querySelector(".panel-kicker").textContent = "Run";
  document.getElementById("artifact-panel-title").textContent = run.displayName || run.goal || run.id || runId;
  document.getElementById("artifact-panel-meta").textContent = [
    run.status || "unknown",
    run.currentStage || summary.currentCheckpoint || "",
    run.workerProvider && run.workerModel ? run.workerProvider + " / " + run.workerModel : run.workerProvider || "",
    run.updatedAt ? compactDateTime(run.updatedAt) : ""
  ].filter(Boolean).join(" · ");
  document.getElementById("artifact-panel-content").innerHTML =
    "<div class='session-detail run-panel-detail'>" +
      detailRowHtml("Goal", run.goal || run.displayName || "No goal recorded.") +
      runPanelControlsHtml(runId, run, workspace.taskSessions || []) +
      runApprovalCardHtml(runId) +
      runPanelDecisionTrailHtml(runId, run, summary, workspace, artifactIndex || workspace.artifacts || {}, taskQueue) +
      runPanelArchitectHandoffHtml(runId, architectHandoff) +
      runPanelLedgerHtml(runId, taskLedger, artifactIndex || workspace.artifacts || {}) +
      runPanelGitOperationsHtml(gitOperations) +
      runPanelResearchArtifactsHtml(runId, artifactIndex || workspace.artifacts || {}) +
      runPanelArtifactsHtml(runId, artifactIndex || workspace.artifacts || {}) +
      runApprovalHistoryHtml(runId, workspace.approvals || []) +
      runApprovalResumeStatusHtml(run, summary, workspace.approvals || []) +
      runRetryNoticeHtml(run) +
      runRetryCorrectionHtml(run, summary, workspace.approvals || [], workspace.delegationPlan) +
      runPanelExecutionDetailsHtml(runId, run, taskQueue, workspace, artifactIndex || workspace.artifacts || {}) +
      runPanelMetadataHtml(run, summary, latestModel, auditView) +
    "</div>";
  restoreArtifactPanelOpenDetails(openDetails);
}

function runPanelControlsHtml(runId, run, sessions) {
  const status = run && run.status ? String(run.status) : "";
  const terminal = isTerminalRunStatus(status);
  const controls = [];
  if (status === "paused") {
    controls.push(runPanelControlButtonHtml(runId, "resume", "fa-solid fa-play", "Resume", ""));
  } else if (!terminal) {
    controls.push(runPanelControlButtonHtml(runId, "pause", "fa-solid fa-pause", "Pause", ""));
  }
  if (!terminal) {
    controls.push(runPanelControlButtonHtml(runId, "cancel", "fa-solid fa-ban", "Cancel", "danger"));
  }
  const runningSessions = (Array.isArray(sessions) ? sessions : []).filter(function(item) {
    const session = item && item.session ? item.session : item;
    const sessionStatus = session && session.status ? String(session.status) : "";
    return session && session.id && (sessionStatus === "running" || sessionStatus === "blocked");
  });
  runningSessions.slice(0, 3).forEach(function(item) {
    const session = item && item.session ? item.session : item;
    controls.push(
      "<button class='quiet-button compact danger' type='button' data-task-session-stop-id='" + escapeAttr(session.id || "") + "' data-task-session-stop-run-id='" + escapeAttr(runId) + "'>" +
        "<i class='fa-solid fa-stop' aria-hidden='true'></i> Stop " + escapeHtml(titleCase(session.role || "agent")) +
      "</button>"
    );
  });
  if (controls.length === 0) {
    return "";
  }
  return "<div class='panel-action-row run-control-row' aria-label='Run controls'>" + controls.join("") + "</div>";
}

function runPanelControlButtonHtml(runId, action, iconClass, label, tone) {
  return "<button class='quiet-button compact" + (tone ? " " + escapeAttr(tone) : "") + "' type='button' data-run-control-action='" + escapeAttr(action) + "' data-run-control-run-id='" + escapeAttr(runId) + "'>" +
    "<i class='" + escapeAttr(iconClass) + "' aria-hidden='true'></i> " + escapeHtml(label) +
  "</button>";
}

function runPanelExecutionDetailsHtml(runId, run, taskQueue, workspace, artifactIndex) {
  const sections = [
    runPanelTaskQueueHtml(runId, run, taskQueue, artifactIndex),
    runPanelSessionsHtml(runId, run, workspace.taskSessions || [])
  ].filter(Boolean).join("");
  if (!sections) {
    return "";
  }
  const active = run && run.status && !isTerminalRunStatus(String(run.status));
  return runPanelCollapsibleSectionHtml({
    title: "Execution details",
    description: "task cards and agent sessions",
    content: sections,
    open: active
  });
}

function runPanelMetadataHtml(run, summary, latestModel, auditView) {
  const sections = [
    detailRowHtml("Repository", run.repoPath || "No repository path recorded."),
    detailRowHtml("Model", run.workerProvider || run.workerModel ? [run.workerProvider || "", run.workerModel || ""].filter(Boolean).join(" / ") : "No model recorded."),
    latestModel.provider || latestModel.model || latestModel.status
      ? detailRowHtml("Latest model call", [latestModel.status || "", latestModel.provider || "", latestModel.model || "", latestModel.durationMs ? formatDuration(Number(latestModel.durationMs)) : ""].filter(Boolean).join(" · "))
      : "",
    runPanelQueueHtml(summary.queueCounts || {}),
    runPanelAuditHtml(auditView)
  ].filter(Boolean).join("");
  if (!sections) {
    return "";
  }
  return runPanelCollapsibleSectionHtml({
    title: "Run metadata",
    description: "repository, model, queue, and audit trail",
    content: sections,
    open: false
  });
}

function runPanelCollapsibleSectionHtml(options) {
  return "<details class='run-panel-section' " + (options.open ? "open" : "") + ">" +
    "<summary><span>" + escapeHtml(options.title || "Details") + "</span><small>" + escapeHtml(options.description || "") + "</small></summary>" +
    "<div class='run-panel-section-body'>" + (options.content || "") + "</div>" +
  "</details>";
}

function runRetryNoticeHtml(run) {
  if (shouldSuppressRunRetryContent(run)) {
    return "";
  }
  const runId = run && run.id ? String(run.id) : "";
  const notice = runId && shellState.artifactPanel.retryNoticesByRunId
    ? shellState.artifactPanel.retryNoticesByRunId[runId]
    : null;
  if (!notice) {
    return "";
  }
  if (notice.returnToRunId) {
    return "<section class='detail-row'><span>Retry link</span><div class='run-retry-status queued'>" +
      "<b>Source run</b>" +
      "<p>" + escapeHtml("This run has a retry request open: " + notice.returnToRunId) + "</p>" +
      "<button class='quiet-button primary' type='button' data-open-inspector-run-id='" + escapeAttr(notice.returnToRunId) + "'>Return to retry run</button>" +
    "</div></section>";
  }
  const status = run && run.status ? String(run.status) : "queued";
  const sourceRunId = notice.sourceRunId || "";
  const createdAt = notice.createdAt ? compactDateTime(notice.createdAt) : "";
  const active = !isTerminalRunStatus(status);
  return "<section class='detail-row'><span>Retry status</span><div class='run-retry-status " + escapeAttr(status) + "'>" +
    "<b>" + escapeHtml(active ? "Retry is running" : "Retry finished") + "</b>" +
    "<p>" + escapeHtml([
      sourceRunId ? "Created from " + sourceRunId : "",
      createdAt,
      "Status: " + titleCase(status)
    ].filter(Boolean).join(" · ")) + "</p>" +
    "<small>" + escapeHtml(active ? "This panel refreshes while the retry is active. Approval requests will appear in this run panel and Notifications." : "Review the output, approvals, and artifacts below.") + "</small>" +
    (sourceRunId ? "<button class='quiet-button' type='button' data-open-inspector-run-id='" + escapeAttr(sourceRunId) + "'>Open source run</button>" : "") +
  "</div></section>";
}

function runApprovalHistoryHtml(runId, approvals) {
  const items = Array.isArray(approvals) ? approvals : [];
  const decided = items.filter(function(approval) {
    return approval && approval.status && approval.status !== "pending";
  });
  if (!decided.length) {
    return "";
  }
  return "<section class='detail-row'><span>Approval history</span><div class='run-approval-history'>" + decided.map(function(approval) {
    const status = String(approval.status || "");
    const note = approvalReviewerNote(approval.reviewerDecision || "");
    const decidedAt = approval.timestamps && approval.timestamps.decidedAt ? compactDateTime(approval.timestamps.decidedAt) : "";
    return "<article class='run-approval-history-item " + escapeAttr(status) + "'>" +
      "<b>" + escapeHtml(titleCase(status) + " " + (approval.actionType || "approval")) + "</b>" +
      "<small>" + escapeHtml([approval.actionClass || "", decidedAt].filter(Boolean).join(" · ")) + "</small>" +
      (note ? "<p>" + escapeHtml(note) + "</p>" : "<p>No reviewer note recorded.</p>") +
    "</article>";
  }).join("") + "</div></section>";
}

function runApprovalResumeStatusHtml(run, summary, approvals) {
  const approved = latestApprovedRunApproval(approvals);
  if (!approved) {
    return "";
  }
  const reason = runFailureReason(run, summary);
  if (isApprovedBundleMismatchReason(reason)) {
    return "<section class='detail-row'><span>Approval</span><div class='run-approval-status failed'>" +
      "<b>Approved patch could not be applied</b>" +
      "<p>The reviewed patch no longer matches the current files, so Aegis stopped before writing to the project.</p>" +
      "<small>Review the latest patch, then retry the request so a fresh approval is created for the current file state.</small>" +
    "</div></section>";
  }
  if (isTerminalRunStatus(run && run.status ? String(run.status) : "")) {
    return "";
  }
  const decidedAt = approved.timestamps && approved.timestamps.decidedAt ? compactDateTime(approved.timestamps.decidedAt) : "";
  return "<section class='detail-row'><span>Approval</span><div class='run-approval-status approved'>" +
    "<b>Approval received</b>" +
    "<p>The approved action is now resuming. The agent is completing the remaining work.</p>" +
    (decidedAt ? "<small>Approved " + escapeHtml(decidedAt) + "</small>" : "") +
  "</div></section>";
}

function latestApprovedRunApproval(approvals) {
  const approved = (Array.isArray(approvals) ? approvals : []).filter(function(approval) {
    return approval && approval.status === "approved";
  });
  return approved.sort(function(left, right) {
    const leftTime = Date.parse(left.timestamps && left.timestamps.decidedAt ? left.timestamps.decidedAt : left.timestamps && left.timestamps.requestedAt ? left.timestamps.requestedAt : "");
    const rightTime = Date.parse(right.timestamps && right.timestamps.decidedAt ? right.timestamps.decidedAt : right.timestamps && right.timestamps.requestedAt ? right.timestamps.requestedAt : "");
    return (Number.isFinite(rightTime) ? rightTime : 0) - (Number.isFinite(leftTime) ? leftTime : 0);
  })[0] || null;
}

function approvalReviewerNote(value) {
  const text = String(value || "").trim();
  if (!text) {
    return "";
  }
  const parts = text.split(/;\\s*/);
  return parts.length > 1 ? parts.slice(1).join("; ").trim() : "";
}

function runRetryCorrectionHtml(run, summary, approvals, delegationPlan) {
  if (shouldSuppressRunRetryContent(run)) {
    return "";
  }
  if (!run || (run.status !== "canceled" && run.status !== "failed")) {
    return "";
  }
  const retryRequest = runRetryRequestText(run, delegationPlan);
  return "<section class='detail-row run-retry-section' data-run-retry-section><span>Retry</span><form class='run-retry-correction' data-run-retry-correction='" + escapeAttr(run.id || "") + "'>" +
    "<label>Correct request<textarea name='goal'>" + escapeHtml(retryRequest) + "</textarea></label>" +
    "<button class='quiet-button primary' type='submit'>Send retry</button>" +
  "</form></section>";
}

function shouldSuppressRunRetryContent(run) {
  if (!run || shellState.view !== "chat") {
    return false;
  }
  const session = shellState.conversation && shellState.conversation.session
    ? shellState.conversation.session
    : typeof findConversationSession === "function"
      ? findConversationSession(shellState.conversationId)
      : null;
  if (!session) {
    return false;
  }
  const kind = typeof conversationProjectKind === "function" ? conversationProjectKind(session) : session.projectKind || "standard";
  if (kind !== "standard") {
    return false;
  }
  return typeof isGeneralConversationSession === "function" ? !isGeneralConversationSession(session) : Boolean(session.projectPath);
}

function captureArtifactPanelOpenDetails() {
  const content = document.getElementById("artifact-panel-content");
  if (!content) {
    return [];
  }
  return Array.from(content.querySelectorAll("details[open] summary")).map(function(summary) {
    return String(summary.textContent || "").trim();
  }).filter(Boolean);
}

function restoreArtifactPanelOpenDetails(keys) {
  if (!keys || keys.length === 0) {
    return;
  }
  const content = document.getElementById("artifact-panel-content");
  if (!content) {
    return;
  }
  content.querySelectorAll("details summary").forEach(function(summary) {
    const label = String(summary.textContent || "").trim();
    if (keys.indexOf(label) >= 0 && summary.parentElement) {
      summary.parentElement.open = true;
    }
  });
}

function runRetryRequestText(run, delegationPlan) {
  const userRequest = delegationPlan && delegationPlan.userRequest ? String(delegationPlan.userRequest).trim() : "";
  const conversationRequest = runOriginalConversationRequest(run);
  if (conversationRequest) {
    return conversationRequest;
  }
  if (userRequest && !looksLikeCoordinatorExpandedRunRequest(userRequest)) {
    return userRequest;
  }
  return String(run && (run.goal || run.displayName) || "");
}

function runOriginalConversationRequest(run) {
  if (!run || !run.id || !shellState.conversation || !Array.isArray(shellState.conversation.events)) {
    return "";
  }
  const events = shellState.conversation.events;
  const runLink = events.find(function(event) {
    return event && event.type === "run-link" && event.runId === run.id;
  });
  const referencedIds = runLink && runLink.metadata && runLink.metadata.coordinatorActionPlan && runLink.metadata.coordinatorActionPlan.references
    ? runLink.metadata.coordinatorActionPlan.references.conversationEventIds || []
    : runLink && runLink.metadata && runLink.metadata.context
      ? runLink.metadata.context.recentEventIds || []
      : [];
  for (const eventId of referencedIds) {
    const event = events.find(function(candidate) {
      return candidate && candidate.id === eventId && candidate.source === "user" && candidate.type === "message";
    });
    const request = cleanRetryRequestText(event && event.content);
    if (request) {
      return request;
    }
  }
  const runLinkIndex = events.findIndex(function(event) {
    return event && event.id === (runLink && runLink.id);
  });
  for (let index = (runLinkIndex >= 0 ? runLinkIndex : events.length) - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (event && event.source === "user" && event.type === "message") {
      const request = cleanRetryRequestText(event.content);
      if (request) {
        return request;
      }
    }
  }
  return "";
}

function cleanRetryRequestText(value) {
  return String(value || "")
    .split("\\n\\n---\\nResearch response requirements:")[0]
    .trim();
}

function looksLikeCoordinatorExpandedRunRequest(value) {
  return /^Use workflow-template:/i.test(String(value || "").trim());
}

function focusRunPanelRetrySection() {
  if (!shellState.artifactPanel.focusRetrySection) {
    return;
  }
  shellState.artifactPanel.focusRetrySection = false;
  window.requestAnimationFrame(function() {
    const section = document.querySelector("[data-run-retry-section]");
    if (!section) {
      return;
    }
    section.classList.add("focused");
    section.scrollIntoView({ block: "center", behavior: "smooth" });
    const field = section.querySelector("textarea[name='goal']");
    if (field) {
      field.focus({ preventScroll: true });
      field.setSelectionRange(field.value.length, field.value.length);
    }
    window.setTimeout(function() {
      section.classList.remove("focused");
    }, 2200);
  });
}

function runFailureReason(run, summary) {
  return String(
    summary && summary.lastFailure && summary.lastFailure.reason
      ? summary.lastFailure.reason
      : run && (run.error || run.failureReason || run.summary)
        ? run.error || run.failureReason || run.summary
        : ""
  );
}

function isApprovedBundleMismatchReason(reason) {
  return /approved-repo-write-bundle-mismatch|write-bundle-mismatch|patch bundle.*mismatch|approved.*bundle.*mismatch/i.test(String(reason || ""));
}

function runPanelQueueHtml(queueCounts) {
  const keys = Object.keys(queueCounts || {}).filter(function(key) {
    return Number(queueCounts[key] || 0) > 0;
  }).sort();
  if (!keys.length) {
    return "";
  }
  return "<section class='detail-row'><span>Queue</span><div class='run-panel-chip-row'>" + keys.map(function(key) {
    return "<em class='run-panel-chip " + escapeAttr(key) + "'><b>" + escapeHtml(String(queueCounts[key])) + "</b>" + escapeHtml(titleCase(key)) + "</em>";
  }).join("") + "</div></section>";
}

function runPanelDecisionTrailHtml(runId, run, summary, workspace, artifactIndex, taskQueue) {
  const cards = Array.isArray(taskQueue && taskQueue.cards) ? taskQueue.cards : [];
  const activeCard = runPanelActiveTaskCard(taskQueue);
  const approvals = Array.isArray(workspace && workspace.approvals) ? workspace.approvals : [];
  const pendingApprovals = approvals.filter(function(approval) {
    return approval && approval.status === "pending";
  });
  const latestApproval = runPanelLatestApproval(approvals);
  const evaluations = Array.isArray(workspace && workspace.evaluations) ? workspace.evaluations : [];
  const latestEvaluation = evaluations.slice().sort(function(left, right) {
    return String(right.timestamp || "").localeCompare(String(left.timestamp || ""));
  })[0] || null;
  const sessions = Array.isArray(workspace && workspace.taskSessions) ? workspace.taskSessions : [];
  const architectSessions = sessions.filter(function(item) {
    const session = item && item.session ? item.session : item;
    return session && session.role === "architect";
  });
  const failedSessions = sessions.filter(function(item) {
    const session = item && item.session ? item.session : item;
    return session && session.status === "failed";
  });
  const decisionCards = [
    runPanelCheckpointDecisionHtml(run, summary, activeCard, cards),
    runPanelApprovalDecisionHtml(runId, pendingApprovals, latestApproval),
    runPanelPatchScopeDecisionHtml(runId, latestApproval, activeCard, artifactIndex),
    runPanelVerificationDecisionHtml(runId, latestEvaluation, activeCard, artifactIndex),
    runPanelRetryEscalationDecisionHtml(runId, run, summary, architectSessions, failedSessions, artifactIndex)
  ].filter(Boolean).join("");
  if (!decisionCards) {
    return "";
  }
  return "<section class='detail-row run-decision-trail'><span>Run decisions</span><div class='run-decision-grid'>" + decisionCards + "</div></section>";
}

function runPanelCheckpointDecisionHtml(run, summary, activeCard, cards) {
  const runId = run && run.id ? String(run.id) : "";
  const commandRow = typeof findCommandCenterRun === "function" ? findCommandCenterRun(runId) : null;
  const runtimeStatus = typeof commandCenterRuntimeStatus === "function" ? commandCenterRuntimeStatus(commandRow, runId) : null;
  const checkpoint = runtimeStatus && runtimeStatus.label ? runtimeStatus.label : summary && summary.currentCheckpoint ? String(summary.currentCheckpoint) : run && run.status ? String(run.status) : "unknown";
  const activeJob = summary && summary.activeJob ? summary.activeJob : null;
  const blockedReason = summary && (summary.blockedReason || summary.lastFailure && summary.lastFailure.reason)
    ? summary.blockedReason || summary.lastFailure.reason
    : "";
  const statusDetail = [
    runtimeStatus && runtimeStatus.detail ? runtimeStatus.detail : "",
    run && run.currentStage ? "Stage: " + run.currentStage : "",
    activeJob && activeJob.stage ? "Job: " + activeJob.stage + " attempt " + String(activeJob.attempts || 0) : "",
    activeCard && activeCard.id ? "Task: " + activeCard.id : ""
  ].filter(Boolean).join(" · ");
  const statusState = runtimeStatus && runtimeStatus.state ? runtimeStatus.state : String(checkpoint || "").toLowerCase();
  const tone = statusState === "failed" || statusState === "canceled" ? "danger" : statusState === "blocked" || statusState === "approval" || statusState === "paused" ? "attention" : statusState === "completed" ? "ready" : "neutral";
  return runPanelDecisionCardHtml({
    tone,
    icon: runtimeStatus ? runtimeStatusIcon(runtimeStatus, run) : "fa-solid fa-route",
    title: "Current checkpoint",
    meta: runtimeStatus && runtimeStatus.label ? runtimeStatus.label : titleCase(checkpoint),
    body: statusDetail || (cards.length ? "Task queue loaded; waiting for the next GC decision." : "No active task-card queue is attached to this run."),
    note: blockedReason ? "Reason: " + blockedReason : ""
  });
}

function runPanelApprovalDecisionHtml(runId, pendingApprovals, latestApproval) {
  if (pendingApprovals.length > 0) {
    return runPanelDecisionCardHtml({
      tone: "attention",
      icon: "fa-solid fa-user-check",
      title: "Approval checkpoint",
      meta: String(pendingApprovals.length) + " pending",
      body: pendingApprovals.map(function(approval) {
        return [approval.actionType || "approval", approval.actionClass || "", approval.reason || ""].filter(Boolean).join(" · ");
      }).join("\\n"),
      note: "Approve or reject from the approval card above. The GC stays paused until the decision is recorded."
    });
  }
  if (latestApproval) {
    const status = latestApproval.status || "decided";
    const decidedAt = latestApproval.timestamps && latestApproval.timestamps.decidedAt ? compactDateTime(latestApproval.timestamps.decidedAt) : "";
    return runPanelDecisionCardHtml({
      tone: status === "approved" ? "ready" : status === "rejected" ? "danger" : "neutral",
      icon: status === "approved" ? "fa-solid fa-circle-check" : "fa-solid fa-user-check",
      title: "Approval checkpoint",
      meta: [titleCase(status), decidedAt].filter(Boolean).join(" · "),
      body: [latestApproval.actionType || "approval", latestApproval.actionClass || ""].filter(Boolean).join(" · ") || "Approval decision recorded.",
      note: approvalReviewerNote(latestApproval.reviewerDecision || "")
    });
  }
  return runPanelDecisionCardHtml({
    tone: "neutral",
    icon: "fa-solid fa-lock-open",
    title: "Approval checkpoint",
    meta: "No pending approval",
    body: "No approval decision is currently blocking this run.",
    note: ""
  });
}

function runPanelPatchScopeDecisionHtml(runId, latestApproval, activeCard, artifactIndex) {
  const evidence = latestApproval && latestApproval.evidence ? latestApproval.evidence : {};
  const files = Array.isArray(evidence.files) ? evidence.files : [];
  const cardId = activeCard && activeCard.id ? String(activeCard.id) : "";
  const cardProposalPath = cardId ? "tasks/task-cards/" + cardId + "/proposed-edits.json" : "";
  const links = [
    evidence.patchArtifact ? { label: "Patch", path: evidence.patchArtifact } : null,
    evidence.patchBundleArtifact ? { label: "Bundle", path: evidence.patchBundleArtifact } : null,
    evidence.scopeReportArtifact ? { label: "Scope", path: evidence.scopeReportArtifact } : null,
    evidence.inspectionArtifact ? { label: "Inspection", path: evidence.inspectionArtifact } : null,
    cardProposalPath && runPanelHasArtifactPath(artifactIndex, cardProposalPath) ? { label: "Task proposal", path: cardProposalPath } : null
  ].filter(Boolean);
  if (!files.length && !links.length && !activeCard) {
    return "";
  }
  return runPanelDecisionCardHtml({
    tone: files.length ? "attention" : "neutral",
    icon: "fa-solid fa-code-branch",
    title: "Patch scope",
    meta: files.length ? String(files.length) + " file" + (files.length === 1 ? "" : "s") : "Task scoped",
    body: files.length
      ? files.slice(0, 5).map(function(file) {
          return [file.path || "unknown file", file.operation || "change"].filter(Boolean).join(" · ");
        }).join("\\n")
      : activeCard && activeCard.filesAllowed && activeCard.filesAllowed.length
        ? "Allowed files: " + activeCard.filesAllowed.join(", ")
        : "Patch evidence has not been generated yet.",
    note: files.length > 5 ? String(files.length - 5) + " more file(s) in the approval evidence." : "",
    links: runPanelDecisionLinksHtml(runId, links)
  });
}

function runPanelVerificationDecisionHtml(runId, latestEvaluation, activeCard, artifactIndex) {
  const cardId = activeCard && activeCard.id ? String(activeCard.id) : "";
  const cardVerifierPath = cardId ? "tasks/task-cards/" + cardId + "/verifier.txt" : "";
  const cardVerificationPath = cardId ? "tasks/task-cards/" + cardId + "/verification.json" : "";
  const aggregatePath = runPanelHasArtifactPath(artifactIndex, "evals/coding-verification.json")
    ? "evals/coding-verification.json"
    : runPanelHasArtifactPath(artifactIndex, "evals/verifier.txt")
      ? "evals/verifier.txt"
      : "";
  const links = [
    cardVerifierPath && runPanelHasArtifactPath(artifactIndex, cardVerifierPath) ? { label: "Task verifier", path: cardVerifierPath } : null,
    cardVerificationPath && runPanelHasArtifactPath(artifactIndex, cardVerificationPath) ? { label: "Task JSON", path: cardVerificationPath } : null,
    aggregatePath ? { label: "Aggregate", path: aggregatePath } : null
  ].filter(Boolean);
  if (!latestEvaluation && !links.length && !activeCard) {
    return "";
  }
  const status = latestEvaluation && latestEvaluation.status ? String(latestEvaluation.status) : links.length ? "recorded" : "not run";
  return runPanelDecisionCardHtml({
    tone: status === "passed" ? "ready" : status === "failed" ? "danger" : "neutral",
    icon: "fa-solid fa-vial-circle-check",
    title: "Verification",
    meta: titleCase(status),
    body: latestEvaluation && latestEvaluation.findings && latestEvaluation.findings.length
      ? latestEvaluation.findings.slice(0, 4).join("\\n")
      : activeCard && activeCard.verification && activeCard.verification.length
        ? activeCard.verification.join("\\n")
        : "The GC will verify before marking the task passed.",
    note: latestEvaluation && latestEvaluation.timestamp ? "Updated " + compactDateTime(latestEvaluation.timestamp) : "",
    links: runPanelDecisionLinksHtml(runId, links)
  });
}

function runPanelRetryEscalationDecisionHtml(runId, run, summary, architectSessions, failedSessions, artifactIndex) {
  const repairCount = Number(run && run.repairCount || 0);
  const lastFailure = summary && summary.lastFailure ? summary.lastFailure : null;
  const hasArchitectGuidance = runPanelHasArtifactPath(artifactIndex, "work/architect-guidance.json");
  const hasArchitectDiagnosis = runPanelHasArtifactPath(artifactIndex, "work/architect-diagnosis.md");
  const hasRepair = runPanelHasArtifactPath(artifactIndex, "work/repair.md") || runPanelHasArtifactPath(artifactIndex, "work/repair-request.json");
  if (!repairCount && !architectSessions.length && !failedSessions.length && !lastFailure && !hasArchitectGuidance && !hasRepair) {
    return "";
  }
  const links = [
    hasArchitectDiagnosis ? { label: "Diagnosis", path: "work/architect-diagnosis.md" } : null,
    hasArchitectGuidance ? { label: "Guidance", path: "work/architect-guidance.json" } : null,
    hasRepair && runPanelHasArtifactPath(artifactIndex, "work/repair.md") ? { label: "Repair note", path: "work/repair.md" } : null,
    hasRepair && runPanelHasArtifactPath(artifactIndex, "work/repair-request.json") ? { label: "Repair request", path: "work/repair-request.json" } : null
  ].filter(Boolean);
  return runPanelDecisionCardHtml({
    tone: lastFailure ? "attention" : "ready",
    icon: "fa-solid fa-screwdriver-wrench",
    title: "Retry and escalation",
    meta: [
      repairCount ? String(repairCount) + " repair attempt" + (repairCount === 1 ? "" : "s") : "",
      architectSessions.length ? String(architectSessions.length) + " architect session" + (architectSessions.length === 1 ? "" : "s") : ""
    ].filter(Boolean).join(" · ") || "No escalation",
    body: lastFailure ? "Last failure: " + String(lastFailure.reason || "unknown") : "No unresolved retry or escalation decision is recorded.",
    note: failedSessions.length ? String(failedSessions.length) + " failed agent session(s) are available in the session list." : "",
    links: runPanelDecisionLinksHtml(runId, links)
  });
}

function runPanelDecisionCardHtml(options) {
  return "<article class='run-decision-card " + escapeAttr(options.tone || "neutral") + "'>" +
    "<header><i class='" + escapeAttr(options.icon || "fa-solid fa-circle-info") + "' aria-hidden='true'></i><div><b>" + escapeHtml(options.title || "Decision") + "</b><small>" + escapeHtml(options.meta || "") + "</small></div></header>" +
    (options.body ? "<p>" + escapeHtml(options.body) + "</p>" : "") +
    (options.note ? "<small class='run-decision-note'>" + escapeHtml(options.note) + "</small>" : "") +
    (options.links || "") +
  "</article>";
}

function runPanelDecisionLinksHtml(runId, links) {
  const items = Array.isArray(links) ? links.filter(function(link) { return link && link.path; }) : [];
  if (!items.length) {
    return "";
  }
  return "<div class='run-decision-links'>" + items.map(function(link) {
    return "<button class='quiet-button' type='button' data-artifact-run-id='" + escapeAttr(runId) + "' data-artifact-path='" + escapeAttr(link.path) + "'>" + escapeHtml(link.label || link.path) + "</button>";
  }).join("") + "</div>";
}

function runPanelActiveTaskCard(taskQueue) {
  const cards = Array.isArray(taskQueue && taskQueue.cards) ? taskQueue.cards : [];
  const activeId = String(taskQueue && taskQueue.activeTaskId || "");
  if (activeId) {
    const match = cards.find(function(card) {
      return card && String(card.id || "") === activeId;
    });
    if (match) {
      return match;
    }
  }
  return cards.find(function(card) {
    const status = String(card && card.status || "");
    return ["in_progress", "needs_review", "failed", "blocked", "escalated"].includes(status);
  }) || cards.find(function(card) {
    return card && String(card.status || "pending") === "pending";
  }) || cards[cards.length - 1] || null;
}

function runPanelLatestApproval(approvals) {
  return (Array.isArray(approvals) ? approvals : []).slice().sort(function(left, right) {
    const leftTime = left && left.timestamps ? left.timestamps.decidedAt || left.timestamps.requestedAt || "" : "";
    const rightTime = right && right.timestamps ? right.timestamps.decidedAt || right.timestamps.requestedAt || "" : "";
    return String(rightTime).localeCompare(String(leftTime));
  })[0] || null;
}

function runPanelArchitectHandoffHtml(runId, handoff) {
  if (!handoff) {
    return "";
  }
  if (handoff.error) {
    return detailRowHtml("Architect", handoff.error);
  }
  const guidance = handoff.guidance || {};
  const summary = String(guidance.summary || firstMeaningfulArchitectLine(handoff.diagnosis) || "Architect repair guidance was recorded.");
  const failureAnalysis = arrayOfDisplayStrings(guidance.failureAnalysis);
  const correctedInstructions = arrayOfDisplayStrings(guidance.correctedInstructions);
  const builderWarnings = arrayOfDisplayStrings(guidance.builderWarnings);
  const verificationFocus = arrayOfDisplayStrings(guidance.verificationFocus);
  const links = [
    handoff.hasDiagnosis ? { label: "Diagnosis", path: "work/architect-diagnosis.md" } : null,
    handoff.hasGuidance ? { label: "Guidance JSON", path: "work/architect-guidance.json" } : null
  ].filter(Boolean);
  return "<section class='detail-row run-architect-handoff'><span>Architect handoff</span><article class='run-architect-card'>" +
    "<header><i class='fa-solid fa-compass-drafting' aria-hidden='true'></i><div><b>Repair guidance</b><small>" + escapeHtml(summary) + "</small></div></header>" +
    runArchitectBlockHtml("Failure analysis", failureAnalysis.length ? failureAnalysis : compactArchitectDiagnosisLines(handoff.diagnosis)) +
    runArchitectBlockHtml("Corrected builder instruction", correctedInstructions) +
    runArchitectBlockHtml("Builder warnings", builderWarnings) +
    runArchitectBlockHtml("Verification focus", verificationFocus) +
    (handoff.guidanceError || handoff.diagnosisError ? "<small class='run-architect-note'>" + escapeHtml([handoff.guidanceError, handoff.diagnosisError].filter(Boolean).join(" · ")) + "</small>" : "") +
    runPanelDecisionLinksHtml(runId, links) +
  "</article></section>";
}

function runArchitectBlockHtml(label, values) {
  const items = Array.isArray(values) ? values.filter(Boolean).slice(0, 4) : [];
  if (!items.length) {
    return "";
  }
  return "<div class='run-architect-block'><span>" + escapeHtml(label) + "</span><ul>" + items.map(function(item) {
    return "<li>" + escapeHtml(item) + "</li>";
  }).join("") + "</ul></div>";
}

function firstMeaningfulArchitectLine(value) {
  return compactArchitectDiagnosisLines(value)[0] || "";
}

function compactArchitectDiagnosisLines(value) {
  return String(value || "")
    .split("\\n")
    .map(function(line) {
      return line.replace(/^#+\\s*/, "").replace(/^[-*]\\s*/, "").trim();
    })
    .filter(function(line) {
      return line.length > 0 && !/^architect repair/i.test(line);
    })
    .slice(0, 4);
}

function runPanelLedgerHtml(runId, ledger, artifactIndex) {
  if (!ledger) {
    return "";
  }
  if (ledger.error) {
    return detailRowHtml("Ledger", ledger.error);
  }
  const taskCards = Array.isArray(ledger.taskCards) ? ledger.taskCards : [];
  const repoWrite = ledger.repoWrite || {};
  const approvals = Array.isArray(ledger.approvals) ? ledger.approvals : [];
  const evaluations = Array.isArray(ledger.evaluations) ? ledger.evaluations : [];
  const completed = taskCards.filter(function(card) {
    return card && (card.status === "complete" || card.status === "passed");
  }).length;
  const failed = taskCards.filter(function(card) {
    return card && (card.status === "failed" || card.status === "blocked" || card.status === "escalated");
  }).length;
  const appliedFiles = Array.isArray(repoWrite.files) ? repoWrite.files : [];
  const links = [
    runPanelHasArtifactPath(artifactIndex, "tasks/task-ledger.json") ? { label: "Ledger JSON", path: "tasks/task-ledger.json" } : null,
    ledger.summaryArtifact && runPanelHasArtifactPath(artifactIndex, ledger.summaryArtifact) ? { label: "Summary", path: ledger.summaryArtifact } : null,
    repoWrite.appliedDiffArtifact ? { label: "Applied diff", path: repoWrite.appliedDiffArtifact } : null,
    repoWrite.appliedRecordArtifact ? { label: "Applied record", path: repoWrite.appliedRecordArtifact } : null
  ].filter(Boolean);
  return "<section class='detail-row run-ledger'><span>Ledger</span><div class='run-ledger-card'>" +
    "<header><div><b>Run ledger</b><small>" + escapeHtml([ledger.status ? titleCase(ledger.status) : "", ledger.generatedAt ? compactDateTime(ledger.generatedAt) : ""].filter(Boolean).join(" · ")) + "</small></div></header>" +
    "<div class='run-ledger-metrics'>" +
      runLedgerMetricHtml("Tasks", String(completed) + "/" + String(taskCards.length), failed ? String(failed) + " need attention" : "complete or pending") +
      runLedgerMetricHtml("Approvals", String(approvals.filter(function(approval) { return approval.status === "approved"; }).length) + "/" + String(approvals.length), approvals.some(function(approval) { return approval.status === "pending"; }) ? "pending" : "decided") +
      runLedgerMetricHtml("Verification", String(evaluations.filter(function(evaluation) { return evaluation.status === "passed"; }).length) + "/" + String(evaluations.length), evaluations.some(function(evaluation) { return evaluation.status === "failed"; }) ? "failed checks" : "recorded") +
      runLedgerMetricHtml("Repo write", repoWrite.applied ? "applied" : repoWrite.requested ? "requested" : "none", appliedFiles.length ? String(appliedFiles.length) + " file" + (appliedFiles.length === 1 ? "" : "s") : "no applied files") +
    "</div>" +
    (appliedFiles.length ? "<div class='run-ledger-files'>" + appliedFiles.slice(0, 6).map(function(file) { return "<span>" + escapeHtml(file) + "</span>"; }).join("") + (appliedFiles.length > 6 ? "<small>" + escapeHtml(String(appliedFiles.length - 6) + " more") + "</small>" : "") + "</div>" : "") +
    runPanelDecisionLinksHtml(runId, links) +
  "</div></section>";
}

function runLedgerMetricHtml(label, value, detail) {
  return "<div class='run-ledger-metric'><span>" + escapeHtml(label) + "</span><b>" + escapeHtml(value) + "</b><small>" + escapeHtml(detail || "") + "</small></div>";
}

function runPanelGitOperationsHtml(operations) {
  const items = Array.isArray(operations) ? operations : [];
  if (!items.length) {
    return "";
  }
  return "<section class='detail-row run-git-ledger'><span>Git ledger</span><div class='run-git-ledger-list'>" + items.slice(-6).reverse().map(runPanelGitOperationHtml).join("") + "</div></section>";
}

function runPanelGitOperationHtml(operation) {
  const actionType = operation && operation.actionType ? String(operation.actionType) : "git";
  const status = operation && operation.status ? String(operation.status) : "unknown";
  const details = runPanelGitOperationDetails(operation);
  const files = Array.isArray(operation && operation.committedFiles) && operation.committedFiles.length > 0
    ? operation.committedFiles
    : Array.isArray(operation && operation.wouldCommitFiles) && operation.wouldCommitFiles.length > 0
      ? operation.wouldCommitFiles
      : [];
  return "<article class='run-git-ledger-item " + escapeAttr(status) + "'>" +
    "<header><i class='" + escapeAttr(runPanelGitOperationIcon(actionType)) + "' aria-hidden='true'></i><div><b>" + escapeHtml(runPanelGitOperationLabel(actionType)) + "</b><small>" + escapeHtml([titleCase(status), operation.turnUpdatedAt ? compactDateTime(operation.turnUpdatedAt) : ""].filter(Boolean).join(" · ")) + "</small></div></header>" +
    "<p>" + escapeHtml(details || "No git operation details recorded.") + "</p>" +
    (files.length ? "<div class='run-git-ledger-files'>" + files.slice(0, 6).map(function(pathname) {
      return "<span>" + escapeHtml(pathname) + "</span>";
    }).join("") + (files.length > 6 ? "<small>" + escapeHtml(String(files.length - 6) + " more") + "</small>" : "") + "</div>" : "") +
    (operation.prUrl ? "<a class='quiet-button' href='" + escapeAttr(operation.prUrl) + "' target='_blank' rel='noreferrer'>Open PR</a>" : "") +
  "</article>";
}

function runPanelGitOperationDetails(operation) {
  const actionType = operation && operation.actionType ? String(operation.actionType) : "git";
  const afterStatus = operation && operation.afterStatus ? operation.afterStatus : null;
  const cleanLabel = afterStatus ? (afterStatus.clean ? "worktree clean" : String((afterStatus.changedFiles || []).length) + " remaining change(s)") : "";
  if (actionType === "git-init") {
    return [operation.repoPath || "", operation.branch || operation.initialBranch || "", cleanLabel].filter(Boolean).join(" · ");
  }
  if (actionType === "git-remote-add") {
    return [operation.remote || "", operation.remoteUrl || "", operation.branch || "", cleanLabel].filter(Boolean).join(" · ");
  }
  if (actionType === "git-commit") {
    return [operation.commit ? "commit " + operation.commit : "", operation.branch || "", operation.message || "", cleanLabel].filter(Boolean).join(" · ");
  }
  if (actionType === "git-push") {
    return [operation.pushedRef || "", operation.remote || "", operation.branch || "", cleanLabel].filter(Boolean).join(" · ");
  }
  if (actionType === "git-branch") {
    return [operation.branch || "", operation.mode || "", operation.previousBranch ? "from " + operation.previousBranch : "", cleanLabel].filter(Boolean).join(" · ");
  }
  if (actionType === "git-pr-create") {
    return [operation.prUrl || "", operation.title || "", operation.head || "", operation.base ? "base " + operation.base : "", operation.prAlreadyExisted ? "existing PR" : ""].filter(Boolean).join(" · ");
  }
  return [operation.planHash ? "plan " + String(operation.planHash).slice(0, 12) : "", operation.planSummary || "", Array.isArray(operation.plannedActions) ? String(operation.plannedActions.length) + " action(s)" : "", cleanLabel].filter(Boolean).join(" · ");
}

function runPanelGitOperationLabel(actionType) {
  if (actionType === "git-init") return "Git init";
  if (actionType === "git-remote-add") return "Remote";
  if (actionType === "git-commit") return "Commit";
  if (actionType === "git-push") return "Push";
  if (actionType === "git-branch") return "Branch";
  if (actionType === "git-pr-create") return "Pull request";
  if (actionType === "git-plan") return "Git plan";
  return "Git operation";
}

function runPanelGitOperationIcon(actionType) {
  if (actionType === "git-init") return "fa-brands fa-git-alt";
  if (actionType === "git-remote-add") return "fa-solid fa-link";
  if (actionType === "git-commit") return "fa-solid fa-code-commit";
  if (actionType === "git-push") return "fa-solid fa-upload";
  if (actionType === "git-branch") return "fa-solid fa-code-branch";
  if (actionType === "git-pr-create") return "fa-solid fa-code-pull-request";
  return "fa-brands fa-git-alt";
}

function runPanelTaskQueueHtml(runId, run, taskQueue, artifactIndex) {
  if (!taskQueue) {
    return "";
  }
  if (taskQueue.error) {
    return detailRowHtml("Task cards", taskQueue.error);
  }
  const cards = Array.isArray(taskQueue.cards) ? taskQueue.cards : [];
  if (!cards.length) {
    return detailRowHtml("Task cards", "No task cards were recorded.");
  }
  const counts = cards.reduce(function(accumulator, card) {
    const status = String(card && card.status || "pending");
    accumulator[status] = (accumulator[status] || 0) + 1;
    return accumulator;
  }, {});
  const activeId = String(taskQueue.activeTaskId || "");
  const ordered = cards.slice().sort(function(left, right) {
    const leftActive = activeId && String(left && left.id || "") === activeId;
    const rightActive = activeId && String(right && right.id || "") === activeId;
    if (leftActive !== rightActive) {
      return leftActive ? -1 : 1;
    }
    return 0;
  });
  return "<section class='detail-row run-task-queue'><span>Task cards</span>" +
    "<div class='run-task-queue-head'>" +
      "<div class='run-panel-chip-row'>" + Object.keys(counts).sort().map(function(status) {
        return "<em class='run-panel-chip " + escapeAttr(status) + "'><b>" + escapeHtml(String(counts[status])) + "</b>" + escapeHtml(titleCase(status)) + "</em>";
      }).join("") + "</div>" +
      "<button class='quiet-button' type='button' data-artifact-run-id='" + escapeAttr(runId) + "' data-artifact-path='tasks/task-cards.json'>Open JSON</button>" +
    "</div>" +
    "<div class='run-task-card-list'>" + ordered.map(function(card) {
      return runPanelTaskCardHtml(runId, run, card, activeId, artifactIndex);
    }).join("") + "</div>" +
  "</section>";
}

function runPanelTaskCardHtml(runId, run, card, activeId, artifactIndex) {
  const id = String(card && card.id || "task");
  const status = String(card && card.status || "pending");
  const active = activeId && id === activeId;
  const title = String(card && (card.title || card.objective || card.instructions) || id);
  const dependencies = arrayOfDisplayStrings(card && card.dependencies);
  const filesAllowed = arrayOfDisplayStrings(card && (card.filesAllowed || card.files_allowed));
  const definitionOfDone = arrayOfDisplayStrings(card && (card.definitionOfDone || card.definition_of_done));
  const verification = arrayOfDisplayStrings(card && card.verification);
  return "<article class='run-task-card " + escapeAttr(status) + (active ? " active" : "") + "'>" +
    "<header><div><b>" + escapeHtml(title) + "</b><small>" + escapeHtml([id, titleCase(status), active ? "active" : ""].filter(Boolean).join(" · ")) + "</small></div></header>" +
    runPanelTaskFieldHtml("Depends on", dependencies) +
    runPanelTaskFieldHtml("Allowed files", filesAllowed) +
    runPanelTaskFieldHtml("Definition of done", definitionOfDone) +
    runPanelTaskFieldHtml("Verification", verification) +
    runPanelTaskArtifactsHtml(runId, id, artifactIndex) +
    runPanelTaskCardActionsHtml(runId, run, id, status) +
  "</article>";
}

function runPanelTaskCardActionsHtml(runId, run, taskCardId, status) {
  const runStatus = run && run.status ? String(run.status) : "";
  if (runStatus === "completed" || runStatus === "canceled" || status === "complete" || status === "passed") {
    return "";
  }
  const blockedByApproval = runStatus === "waiting_for_approval";
  const canRetry = !blockedByApproval && ["failed", "blocked", "escalated", "needs_review"].includes(status);
  const canEscalate = !blockedByApproval && ["failed", "blocked", "needs_review"].includes(status);
  const canBlock = runStatus !== "paused" && ["pending", "in_progress", "needs_review", "failed", "escalated"].includes(status);
  const buttons = [
    canRetry ? runPanelTaskCardActionButton("Retry", "retry", runId, taskCardId, "fa-solid fa-rotate-right") : "",
    canEscalate ? runPanelTaskCardActionButton("Escalate", "escalate", runId, taskCardId, "fa-solid fa-screwdriver-wrench") : "",
    canBlock ? runPanelTaskCardActionButton("Block", "block", runId, taskCardId, "fa-solid fa-ban") : ""
  ].filter(Boolean).join("");
  if (!buttons) {
    return "";
  }
  return "<div class='run-task-card-actions'>" + buttons + "</div>";
}

function runPanelTaskCardActionButton(label, action, runId, taskCardId, iconClass) {
  return "<button class='quiet-button compact' type='button' data-run-task-card-action='" + escapeAttr(action) + "' data-run-task-card-run-id='" + escapeAttr(runId) + "' data-run-task-card-id='" + escapeAttr(taskCardId) + "'><i class='" + escapeAttr(iconClass) + "' aria-hidden='true'></i> " + escapeHtml(label) + "</button>";
}

function runPanelTaskFieldHtml(label, values) {
  const items = Array.isArray(values) ? values.filter(Boolean) : [];
  if (!items.length) {
    return "";
  }
  return "<div class='run-task-card-field'><span>" + escapeHtml(label) + "</span><ul>" + items.map(function(item) {
    return "<li>" + escapeHtml(item) + "</li>";
  }).join("") + "</ul></div>";
}

function runPanelTaskArtifactsHtml(runId, taskId, artifactIndex) {
  const basePath = "tasks/task-cards/" + taskId + "/";
  const paths = ["implementation.md", "proposed-edits.json", "verifier.txt", "verification.json"].map(function(name) {
    return basePath + name;
  }).filter(function(pathname) {
    return runPanelHasArtifactPath(artifactIndex, pathname);
  });
  if (!paths.length) {
    return "";
  }
  return "<div class='run-task-card-artifacts'>" + paths.map(function(pathname) {
    return "<button class='quiet-button' type='button' data-artifact-run-id='" + escapeAttr(runId) + "' data-artifact-path='" + escapeAttr(pathname) + "'>" + escapeHtml(pathname.split("/").pop() || pathname) + "</button>";
  }).join("") + "</div>";
}

function arrayOfDisplayStrings(value) {
  return Array.isArray(value)
    ? value.map(function(item) { return String(item || "").trim(); }).filter(Boolean)
    : String(value || "").trim()
      ? [String(value || "").trim()]
      : [];
}

function runPanelSessionsHtml(runId, run, taskSessions) {
  const terminal = isTerminalRunStatus(run && run.status ? String(run.status) : "");
  const items = (Array.isArray(taskSessions) ? taskSessions : []).filter(function(item) {
    const session = item.session || item;
    if (!terminal) {
      return true;
    }
    return session.status !== "planned" || Boolean(session.taskId);
  });
  if (!items.length) {
    return detailRowHtml("Agent sessions", "No agent sessions recorded.");
  }
  return "<section class='detail-row'><span>Agent sessions</span><div class='panel-file-list'>" + items.map(function(item) {
    const session = item.session || item;
    const role = titleCase(session.role || "agent");
    const status = session.status || "";
    const timestamp = session.updatedAt || session.finishedAt || session.startedAt || session.createdAt || "";
    const summary = [status, session.summary || ""].filter(Boolean).join(" · ");
    return "<button class='panel-file-button' type='button' data-task-session-id='" + escapeAttr(session.id || "") + "' data-task-session-run-id='" + escapeAttr(runId || "") + "'>" +
      "<span class='panel-file-button-head'><strong>" + escapeHtml(role) + "</strong>" +
        "<time datetime='" + escapeAttr(timestamp) + "'>" + escapeHtml(timestamp ? compactDateTime(timestamp) : "") + "</time></span>" +
      "<small>" + escapeHtml(summary || "No session summary recorded.") + "</small>" +
    "</button>";
  }).join("") + "</div></section>";
}

function runPanelArtifactsHtml(runId, artifactIndex) {
  const artifacts = runPanelArtifactItems(artifactIndex);
  const visible = artifacts.filter(function(artifact) {
    return artifact && artifact.path && (
      artifact.purpose === "final" ||
      artifact.purpose === "coordinator" ||
      artifact.path === "final/summary.md" ||
      artifact.path === "quality/report.md" ||
      artifact.path === "security/report.md" ||
      artifact.path === "work/proposed-diff.patch" ||
      artifact.path === "work/applied-diff.patch"
    );
  }).slice(0, 12);
  if (!visible.length) {
    return detailRowHtml("Outputs", "No key outputs indexed for this run.");
  }
  return "<section class='detail-row'><span>Outputs</span><div class='panel-file-list'>" + visible.map(function(artifact) {
    const path = artifact.path || "";
    return "<button class='panel-file-button' type='button' data-artifact-run-id='" + escapeAttr(runId) + "' data-artifact-path='" + escapeAttr(path) + "'>" +
      "<strong>" + escapeHtml(artifact.label || path.split("/").pop() || path) + "</strong>" +
      "<small>" + escapeHtml([path, artifact.purpose || ""].filter(Boolean).join(" · ")) + "</small>" +
    "</button>";
  }).join("") + "</div></section>";
}

function runPanelResearchArtifactsHtml(runId, artifactIndex) {
  const artifacts = runPanelArtifactItems(artifactIndex).filter(isRunPanelResearchArtifact);
  if (!artifacts.length) {
    return "";
  }
  const evidence = artifacts.filter(function(artifact) {
    return artifact.purpose === "research-evidence" || artifact.path.indexOf("evidence") >= 0;
  });
  const memos = artifacts.filter(function(artifact) {
    return artifact.path.indexOf("memo") >= 0;
  });
  const checks = artifacts.filter(function(artifact) {
    return artifact.path.indexOf("citation") >= 0 || artifact.path.indexOf("research-verification") >= 0 || artifact.path.indexOf("research-grounding") >= 0;
  });
  const grouped = [
    runPanelResearchArtifactGroupHtml(runId, "Evidence", evidence, "source logs and cited material"),
    runPanelResearchArtifactGroupHtml(runId, "Memos", memos, "draft and final synthesis"),
    runPanelResearchArtifactGroupHtml(runId, "Citation checks", checks, "grounding and verifier outputs")
  ].filter(Boolean).join("");
  return "<section class='detail-row run-panel-research-artifacts'><span>Research artifacts</span><div class='run-panel-research-grid'>" + grouped + "</div></section>";
}

function runPanelArtifactItems(artifactIndex) {
  return Array.isArray(artifactIndex && artifactIndex.artifacts)
    ? artifactIndex.artifacts
    : Array.isArray(artifactIndex && artifactIndex.index)
      ? artifactIndex.index
      : Array.isArray(artifactIndex && artifactIndex.all)
        ? artifactIndex.all.map(function(pathname) { return { path: pathname }; })
        : [];
}

function isRunPanelResearchArtifact(artifact) {
  const path = artifact && artifact.path ? String(artifact.path) : "";
  const purpose = artifact && artifact.purpose ? String(artifact.purpose) : "";
  const normalized = path.toLowerCase();
  const previewType = artifact && artifact.previewType ? String(artifact.previewType).toLowerCase() : "";
  if (previewType === "json" || normalized.endsWith(".json") || normalized.endsWith(".ndjson") || normalized.endsWith(".jsonl")) {
    return false;
  }
  return Boolean(path) && (
    purpose === "research-evidence" ||
    path.indexOf("research/") === 0 ||
    path.indexOf("memo") >= 0 ||
    path.indexOf("citation") >= 0 ||
    path.indexOf("research-verification") >= 0 ||
    path.indexOf("research-grounding") >= 0
  );
}

function runPanelResearchArtifactGroupHtml(runId, title, artifacts, summary) {
  const rows = (artifacts || []).slice(0, 8);
  if (!rows.length) {
    return "";
  }
  return "<article class='run-panel-research-group'>" +
    "<header><b>" + escapeHtml(title) + "</b><small>" + escapeHtml(summary) + "</small></header>" +
    "<div class='panel-file-list'>" + rows.map(function(artifact) {
      const path = artifact.path || "";
      return "<button class='panel-file-button' type='button' data-artifact-run-id='" + escapeAttr(runId) + "' data-artifact-path='" + escapeAttr(path) + "'>" +
        "<strong>" + escapeHtml(artifact.label || path.split("/").pop() || path) + "</strong>" +
        "<small>" + escapeHtml([path, artifact.previewType || "", artifact.purpose || ""].filter(Boolean).join(" · ")) + "</small>" +
      "</button>";
    }).join("") + "</div>" +
  "</article>";
}

function runPanelAuditHtml(auditView) {
  const events = auditView && Array.isArray(auditView.events) ? auditView.events.slice(-6) : [];
  if (!events.length) {
    return "";
  }
  return detailRowHtml("Audit", events.map(function(event) {
    return [event.timestamp ? compactDateTime(event.timestamp) : "", event.type || event.source || "event", event.summary || event.message || event.status || ""].filter(Boolean).join(" · ");
  }).join("\\n"));
}

async function openFileChangePanel(runId, filePath, status, view) {
  if (!runId || !filePath) {
    return;
  }
  const activeView = view === "diff" ? "diff" : "file";
  shellState.artifactPanel.open = true;
  shellState.artifactPanel.view = shellState.view;
  shellState.artifactPanel.contextSessionId = "";
  shellState.artifactPanel.tabs = [];
  shellState.artifactPanel.activeTabKey = "";
  applyPanelState();
  renderArtifactPanelTabs();
  document.querySelector(".panel-kicker").textContent = "File change";
  document.getElementById("artifact-panel-title").textContent = filePath;
  document.getElementById("artifact-panel-meta").textContent = activeView === "diff" ? "Loading diff." : "Loading file.";
  document.getElementById("artifact-panel-content").innerHTML = "<p class='muted'>Loading...</p>";

  const artifactPath = fileChangeDiffArtifactPath(status);
  try {
    document.getElementById("artifact-panel-meta").textContent = fileChangeStatusLabel(status);
    document.getElementById("artifact-panel-content").innerHTML = fileChangeViewTabsHtml(runId, filePath, status, activeView, artifactPath) +
      (activeView === "diff"
        ? await fileChangeDiffContentHtml(runId, filePath, artifactPath)
        : await fileChangeFileContentHtml(runId, filePath, status, artifactPath));
  } catch (error) {
    document.getElementById("artifact-panel-meta").textContent = activeView === "diff" ? "Unable to load diff." : "Unable to load file.";
    document.getElementById("artifact-panel-content").innerHTML = fileChangeViewTabsHtml(runId, filePath, status, activeView, artifactPath) +
      "<p class='muted'>" + escapeHtml(error.message || "File change load failed.") + "</p>";
  }
}

function fileChangeViewTabsHtml(runId, filePath, status, activeView, artifactPath) {
  return "<div class='file-change-view-tabs' role='tablist' aria-label='File change views'>" +
    fileChangeViewTabHtml(runId, filePath, status, "file", filePath, activeView === "file") +
    fileChangeViewTabHtml(runId, filePath, status, "diff", artifactPath, activeView === "diff") +
  "</div>";
}

function fileChangeViewTabHtml(runId, filePath, status, view, label, active) {
  return "<button class='file-change-view-tab" + (active ? " active" : "") + "' type='button' role='tab' aria-selected='" + (active ? "true" : "false") + "' data-file-change-view='" + escapeAttr(view) + "' data-file-change-run-id='" + escapeAttr(runId || "") + "' data-file-change-path='" + escapeAttr(filePath || "") + "' data-file-change-status='" + escapeAttr(status || "proposed") + "'>" +
    escapeHtml(label || view) +
  "</button>";
}

async function fileChangeFileContentHtml(runId, filePath, status, artifactPath) {
  const proposed = await readProposedFileChangeContent(runId, filePath);
  if (proposed.found) {
    return renderArtifactContent(filePath, inferPreviewType(filePath), proposed.content, runId);
  }
  return "<p class='muted'>No rendered file content was found for " + escapeHtml(filePath) + ". Open the patch view to inspect the focused diff.</p>" +
    "<button class='quiet-button' type='button' data-file-change-view='diff' data-file-change-run-id='" + escapeAttr(runId || "") + "' data-file-change-path='" + escapeAttr(filePath || "") + "' data-file-change-status='" + escapeAttr(status || "proposed") + "'>" +
      "Open " + escapeHtml(artifactPath) +
    "</button>";
}

async function fileChangeDiffContentHtml(runId, filePath, artifactPath) {
  const artifact = await shellRequest("/runs/" + encodeURIComponent(runId) + "/artifact?path=" + encodeURIComponent(artifactPath));
  const focusedDiff = extractFileDiff(artifact.content || "", filePath);
  return focusedDiff
    ? renderArtifactContent(filePath + ".diff", "patch", focusedDiff, runId)
    : "<p class='muted'>No focused diff was found for this file in " + escapeHtml(artifactPath) + ".</p>";
}

async function readProposedFileChangeContent(runId, filePath) {
  try {
    const artifact = await shellRequest("/runs/" + encodeURIComponent(runId) + "/artifact?path=" + encodeURIComponent("work/proposed-edits.json"));
    const payload = JSON.parse(artifact.content || "{}");
    const edits = Array.isArray(payload.edits) ? payload.edits : [];
    const normalizedPath = normalizeDiffPanelPath(filePath);
    const match = edits.find(function(edit) {
      return normalizeDiffPanelPath(edit && edit.path ? edit.path : "") === normalizedPath;
    });
    if (match && typeof match.content === "string") {
      return {
        found: true,
        content: match.content
      };
    }
  } catch {
    // Fall back to the diff view prompt below.
  }
  return {
    found: false,
    content: ""
  };
}

function fileChangeDiffArtifactPath(status) {
  return status === "applied" ? "work/applied-diff.patch" : "work/proposed-diff.patch";
}

function fileChangeStatusLabel(status) {
  if (status === "applied") {
    return "Applied";
  }
  if (status === "pending-approval") {
    return "Pending approval";
  }
  return "Proposed";
}

function extractFileDiff(diffContent, filePath) {
  const diff = String(diffContent || "");
  if (!diff.trim() || !filePath) {
    return "";
  }
  const gitBlocks = splitGitDiffBlocks(diff);
  if (gitBlocks.length > 0) {
    const match = gitBlocks.find(function(block) {
      return diffBlockMatchesPath(block, filePath);
    });
    return match ? match.trimEnd() : "";
  }
  const unifiedBlocks = splitUnifiedDiffBlocks(diff);
  const match = unifiedBlocks.find(function(block) {
    return diffBlockMatchesPath(block, filePath);
  });
  return match ? match.trimEnd() : "";
}

function splitGitDiffBlocks(diff) {
  return splitDiffBlocks(diff, /^diff --git /);
}

function splitUnifiedDiffBlocks(diff) {
  return splitDiffBlocks(diff, /^--- /);
}

function splitDiffBlocks(diff, markerPattern) {
  const blocks = [];
  let current = [];
  let sawMarker = false;
  diff.split("\\n").forEach(function(line) {
    if (markerPattern.test(line) && current.length > 0) {
      blocks.push(current.join("\\n"));
      current = [];
    }
    if (markerPattern.test(line)) {
      sawMarker = true;
    }
    current.push(line);
  });
  if (current.length > 0) {
    blocks.push(current.join("\\n"));
  }
  if (!sawMarker) {
    return [];
  }
  return blocks.filter(function(block) {
    return block.trim().length > 0;
  });
}

function diffBlockMatchesPath(block, filePath) {
  const normalizedTarget = normalizeDiffPanelPath(filePath);
  return block.split("\\n").some(function(line) {
    if (line.startsWith("diff --git ")) {
      const parts = line.trim().split(/\\s+/);
      return normalizeDiffPanelPath(parts[2] || "") === normalizedTarget || normalizeDiffPanelPath(parts[3] || "") === normalizedTarget;
    }
    if (line.startsWith("--- ") || line.startsWith("+++ ")) {
      return normalizeDiffPanelPath(line.slice(4).trim()) === normalizedTarget;
    }
    return false;
  });
}

function normalizeDiffPanelPath(pathname) {
  return String(pathname || "").replace(/^"|"$/g, "").replace(/^[ab]\\//, "");
}

function renderArtifactPanel(metadata, pathname, content, options) {
  const previewType = metadata.previewType || inferPreviewType(pathname);
  const isConversationFile = metadata.purpose === "conversation";
  const panelKicker = options && options.panelKicker != null ? String(options.panelKicker || "") : isConversationFile ? "Draft file" : "File viewer";
  const displayTitle = options && options.displayTitle ? String(options.displayTitle) : artifactPanelDisplayTitle(metadata, pathname);
  const hideMeta = Boolean(options && options.hideMeta);
  document.querySelector(".panel-kicker").textContent = panelKicker;
  document.getElementById("artifact-panel-title").textContent = displayTitle;
  renderArtifactPanelTabs();
  document.getElementById("artifact-panel-meta").textContent = hideMeta ? "" : (isConversationFile
    ? [metadata.status || "session draft", "not in repo", previewType]
    : [metadata.purpose, previewType]
  ).filter(Boolean).join(" · ");
  document.getElementById("artifact-panel-content").innerHTML = (isConversationFile
    ? "<p class='conversation-file-note'>This is a session draft. It has not been written to the project repo.</p>"
    : "") + renderArtifactContent(pathname, previewType, content, metadata.runId || "", options || {});
}

function artifactPanelDisplayTitle(metadata, pathname) {
  const label = String(metadata && metadata.label || "").trim();
  const path = String(pathname || metadata && metadata.path || "");
  if (label && label !== path) {
    return label;
  }
  return path.split("/").pop() || path || "Document";
}

async function openTaskSessionPanel(sessionId, options) {
  if (!sessionId) {
    return;
  }
  const tabbed = Boolean(options && options.tabbed);
  const sourceRunId = options && options.runId ? options.runId : shellState.artifactPanel.contextRunId || "";
  const cachedDetails = cachedTaskSessionDetails(sessionId, sourceRunId);
  const requestToken = nextArtifactPanelRequestToken("task-session", sessionId);
  if (tabbed && sourceRunId) {
    shellState.artifactPanel.open = true;
    shellState.artifactPanel.view = shellState.view;
    shellState.artifactPanel.contextRunId = sourceRunId;
    shellState.artifactPanel.contextSessionId = "";
    applyPanelState();
    const tabKey = taskSessionTabKey(sessionId);
    upsertArtifactTab({
      key: tabKey,
      kind: "task-session",
      runId: sourceRunId,
      sessionId,
      path: sessionId,
      label: cachedDetails && cachedDetails.session ? titleCase(cachedDetails.session.role || "agent") : "Agent work",
      loading: !cachedDetails,
      details: cachedDetails || null
    });
    shellState.artifactPanel.activeTabKey = tabKey;
    renderTaskSessionInspectorTab(artifactTabByKey(tabKey) || findActiveArtifactTab());
    try {
      const details = await shellRequest("/task-sessions/" + encodeURIComponent(sessionId));
      shellState.taskSessionDetailsById[sessionId] = details;
      const session = details.session || {};
      const tab = artifactTabByKey(tabKey);
      if (tab) {
        tab.loading = false;
        tab.details = details;
        tab.label = titleCase(session.role || "agent");
        if (artifactPanelRequestIsCurrent(requestToken, "task-session", sessionId) && findActiveArtifactTab() === tab) {
          renderTaskSessionInspectorTab(tab);
        }
      }
    } catch (error) {
      const tab = artifactTabByKey(tabKey);
      if (tab && artifactPanelRequestIsCurrent(requestToken, "task-session", sessionId)) {
        tab.loading = false;
        tab.error = error.message || "Task session load failed.";
        if (findActiveArtifactTab() === tab) {
          renderTaskSessionInspectorTab(tab);
        }
      }
    }
    return;
  }
  if (shellState.artifactPanel.contextSessionId !== sessionId) {
    shellState.artifactPanel.tabs = [];
    shellState.artifactPanel.activeTabKey = "";
  }
  shellState.artifactPanel.contextSessionId = sessionId;
  shellState.artifactPanel.contextRunId = "";
  shellState.artifactPanel.open = true;
  shellState.artifactPanel.view = shellState.view;
  applyPanelState();
  document.querySelector(".panel-kicker").textContent = "Task session";
  document.getElementById("artifact-panel-title").textContent = "Agent work";
  renderArtifactPanelTabs();
  if (cachedDetails) {
    renderTaskSessionPanel(cachedDetails);
  } else {
    document.getElementById("artifact-panel-meta").textContent = "Loading session.";
    document.getElementById("artifact-panel-content").innerHTML = "<p class='muted'>Loading...</p>";
  }

  try {
    const details = await shellRequest("/task-sessions/" + encodeURIComponent(sessionId));
    shellState.taskSessionDetailsById[sessionId] = details;
    if (!artifactPanelRequestIsCurrent(requestToken, "task-session", sessionId)) {
      return;
    }
    renderTaskSessionPanel(details);
  } catch (error) {
    if (!artifactPanelRequestIsCurrent(requestToken, "task-session", sessionId)) {
      return;
    }
    document.getElementById("artifact-panel-meta").textContent = "Unable to load task session.";
    document.getElementById("artifact-panel-content").innerHTML = "<p class='muted'>" + escapeHtml(error.message || "Task session load failed.") + "</p>";
  }
}

function renderTaskSessionPanel(details) {
  const session = details.session || {};
  const role = titleCase(session.role || "agent");
  const workspace = findWorkspaceForTaskSession(session.id || "");
  shellState.artifactPanel.contextSessionId = session.id || shellState.artifactPanel.contextSessionId || "";
  document.querySelector(".panel-kicker").textContent = "Task session";
  document.getElementById("artifact-panel-title").innerHTML = "<button class='agent-title-button' type='button' data-agent-settings-session-id='" + escapeAttr(session.id || "") + "' title='Edit agent settings'>" + escapeHtml(role) + "</button>";
  renderArtifactPanelTabs();
  const activeTab = findActiveArtifactTab();
  if (activeTab && activeTab.content != null) {
    const metadata = activeTab.metadata || {};
    document.getElementById("artifact-panel-meta").textContent = [
      activeTab.path,
      metadata.purpose,
      metadata.previewType || inferPreviewType(activeTab.path)
    ].filter(Boolean).join(" · ");
    return;
  }
  document.getElementById("artifact-panel-meta").textContent = [session.status, sessionElapsedLabel(session), session.id].filter(Boolean).join(" · ");
  renderTaskSessionDetailsContent(details, workspace);
}

function renderTaskSessionInspectorTab(tab) {
  renderArtifactPanelTabs();
  document.querySelector(".panel-kicker").textContent = "Run";
  document.getElementById("artifact-panel-title").textContent = tab.label || "Agent work";
  if (tab.error) {
    document.getElementById("artifact-panel-meta").textContent = "Unable to load task session.";
    document.getElementById("artifact-panel-content").innerHTML = "<p class='muted'>" + escapeHtml(tab.error) + "</p>";
    return;
  }
  if (tab.loading || !tab.details) {
    document.getElementById("artifact-panel-meta").textContent = "Loading session.";
    document.getElementById("artifact-panel-content").innerHTML = "<p class='muted'>Loading...</p>";
    return;
  }
  const details = tab.details || {};
  const session = details.session || {};
  const workspace = findWorkspaceForTaskSession(session.id || "") || (tab.runId && shellState.workspaceByRunId ? shellState.workspaceByRunId[tab.runId] : null);
  document.getElementById("artifact-panel-meta").textContent = [session.status, sessionElapsedLabel(session), session.id].filter(Boolean).join(" · ");
  renderTaskSessionDetailsContent(details, workspace, tab.runId || "");
}

function renderTaskSessionDetailsContent(details, workspace, returnRunId) {
  const session = details.session || {};
  const artifactPaths = Array.isArray(details.artifacts) ? details.artifacts.map(function(artifact) {
    return artifact.path || artifact;
  }).filter(Boolean) : session.artifactPaths || [];
  const modelLabel = assignedSessionModelLabel(details, workspace);
  const runId = workspace && workspace.run ? workspace.run.id : session.runId || "";
  const canChat = artifactTaskSessionCanChat(session);
  const actions = [
    returnRunId || runId
      ? "<button class='file-button' type='button' data-open-inspector-run-id='" + escapeAttr(returnRunId || runId) + "'><i class='fa-solid fa-arrow-left' aria-hidden='true'></i> " + escapeHtml(returnRunId ? "Back to run" : "Run details") + "</button>"
      : "",
    session.id && canChat
      ? "<button class='file-button danger' type='button' data-task-session-stop-id='" + escapeAttr(session.id || "") + "' data-task-session-stop-run-id='" + escapeAttr(returnRunId || runId || "") + "'><i class='fa-solid fa-stop' aria-hidden='true'></i> Stop agent</button>"
      : "",
    session.id
      ? canChat
        ? "<button class='file-button' type='button' data-agent-chat-session-id='" + escapeAttr(session.id || "") + "'>Agent Chat</button>"
        : returnRunId
        ? "<button class='file-button' type='button' data-agent-session-log-tab-id='" + escapeAttr(session.id || "") + "' data-agent-session-log-run-id='" + escapeAttr(returnRunId || runId || "") + "'>Session details</button>"
        : "<button class='file-button' type='button' data-agent-session-details-id='" + escapeAttr(session.id || "") + "'>Session details</button>"
      : ""
  ].filter(Boolean).join("");
  document.getElementById("artifact-panel-content").innerHTML =
    "<div class='session-detail agent-session-detail'>" +
      (actions ? "<div class='panel-action-row session-actions'>" + actions + "</div>" : "") +
      taskSessionCurrentWorkHtml(details, workspace) +
      artifactListHtml(runId, artifactPaths, { label: "Linked files", emptyLabel: "No linked files recorded yet." }) +
      taskSessionRecentActivityHtml(details, session) +
      taskSessionMetadataHtml(details, session, modelLabel, runId) +
  "</div>";
}

function taskSessionCurrentWorkHtml(details, workspace) {
  const session = details.session || {};
  const objective = details.task && details.task.objective ? String(details.task.objective) : "";
  const summary = session.summary ? String(session.summary) : "";
  const action = currentSessionAction(details, workspace);
  const liveTail = typeof currentSessionLiveTail === "function" ? currentSessionLiveTail(details) : "";
  const rows = [
    objective ? taskSessionFieldHtml("Task", objective) : "",
    summary && summary !== action ? taskSessionFieldHtml("Summary", summary) : "",
    liveTail && liveTail !== action ? taskSessionFieldHtml("Latest update", liveTail) : ""
  ].filter(Boolean).join("");
  return "<section class='agent-session-card agent-session-current'>" +
    "<header><span>Current work</span><strong>" + escapeHtml(action || "Working through assigned task") + "</strong></header>" +
    (rows ? "<div class='agent-session-fields'>" + rows + "</div>" : "") +
  "</section>";
}

function taskSessionFieldHtml(label, value) {
  return "<div class='agent-session-field'><span>" + escapeHtml(label) + "</span><p>" + escapeHtml(value) + "</p></div>";
}

function taskSessionRecentActivityHtml(details, session) {
  const events = taskSessionRecentEvents(details).slice(-8);
  if (events.length === 0) {
    return "";
  }
  const active = session && session.status && !isTerminalRunStatus(String(session.status));
  const failed = session && (session.status === "failed" || session.status === "blocked");
  return runPanelCollapsibleSectionHtml({
    title: "Recent activity",
    description: events.length + " event" + (events.length === 1 ? "" : "s"),
    content: "<div class='session-event-list'>" + events.map(taskSessionActivityEventHtml).join("") + "</div>",
    open: Boolean(active || failed)
  });
}

function taskSessionRecentEvents(details) {
  if (Array.isArray(details.eventStream) && details.eventStream.length > 0) {
    return details.eventStream;
  }
  if (Array.isArray(details.events) && details.events.length > 0) {
    return details.events;
  }
  return [];
}

function taskSessionActivityEventHtml(event) {
  const type = event && event.type ? String(event.type) : "event";
  const timestamp = event && event.timestamp ? compactDateTime(event.timestamp) : "";
  const content = taskSessionActivityEventText(event);
  const tone = (type.indexOf("failed") >= 0 && !taskSessionActivityEventIsNonBlockingMiss(event)) || type.indexOf("blocked") >= 0 ? " blocked" : "";
  return "<article class='session-event-item" + tone + "'>" +
    "<i aria-hidden='true'></i>" +
    "<div><header><strong>" + escapeHtml(taskSessionActivityEventLabel(event)) + "</strong>" +
      (timestamp ? "<time>" + escapeHtml(timestamp) + "</time>" : "") +
    "</header>" +
    (content ? "<p>" + escapeHtml(content) + "</p>" : "") +
    "</div>" +
  "</article>";
}

function taskSessionActivityEventLabel(event) {
  const type = event && event.type ? String(event.type) : "";
  if (type === "tool.called") {
    return "Tool started";
  }
  if (type === "tool.completed") {
    return "Tool completed";
  }
  if (type === "tool.failed") {
    if (taskSessionActivityEventIsNonBlockingMiss(event)) {
      return "File not found";
    }
    return "Tool failed";
  }
  if (type === "tool.blocked") {
    return "Waiting for approval";
  }
  if (type === "model.called") {
    return "Model started";
  }
  if (type === "model.completed") {
    return "Model completed";
  }
  if (type === "model.failed") {
    return "Model failed";
  }
  if (type === "task_session.started") {
    return "Session started";
  }
  if (type === "task_session.completed") {
    return "Session completed";
  }
  if (type === "task_session.failed") {
    return "Session failed";
  }
  return titleCase(type.replace(/[._-]+/g, " ") || "event");
}

function taskSessionActivityEventText(event) {
  const payload = event && event.payload ? event.payload : {};
  const type = event && event.type ? String(event.type) : "";
  if (type === "tool.called" || type === "tool.completed") {
    return toolUseActivityLabel({
      tool: payload.tool,
      target: payload.target,
      status: type === "tool.completed" ? "completed" : "running",
      actionType: payload.actionType,
      detail: payload.detail
    });
  }
  if (type === "tool.failed") {
    if (taskSessionActivityEventIsNonBlockingMiss(event)) {
      return toolUseActivityLabel({
        tool: payload.tool,
        target: payload.target,
        status: "failed",
        actionType: payload.actionType,
        detail: payload.detail || payload.error
      });
    }
    return String(payload.detail || payload.error || payload.tool || "Tool failed.");
  }
  if (type === "tool.blocked") {
    return String(payload.reason || payload.tool || "Approval required.");
  }
  if (type === "model.called") {
    return userFacingTaskModelActivity(payload);
  }
  if (type === "model.completed") {
    return String(payload.summary || payload.promptKind || "Response ready.");
  }
  if (type === "model.failed") {
    return String(payload.error || payload.summary || "Model request failed.");
  }
  if (type === "task_session.completed" || type === "task_session.failed") {
    return String(payload.summary || event.summary || "");
  }
  return String(event && (event.content || event.summary || event.message || event.status) || "");
}

function taskSessionActivityEventIsNonBlockingMiss(event) {
  const payload = event && event.payload ? event.payload : {};
  return Boolean(missingFileProbeInfo({
    tool: payload.tool,
    target: payload.target,
    actionType: payload.actionType,
    detail: payload.detail || payload.error || event.summary
  }));
}

function userFacingTaskModelActivity(payload) {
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

function taskSessionMetadataHtml(details, session, modelLabel, runId) {
  const task = details.task || {};
  const rows = [
    detailRowHtml("Model", modelLabel || "No model recorded."),
    session.status ? detailRowHtml("Status", session.status) : "",
    session.id ? detailRowHtml("Session", session.id) : "",
    runId ? detailRowHtml("Run", runId) : "",
    session.taskId || task.id ? detailRowHtml("Task id", session.taskId || task.id) : ""
  ].filter(Boolean).join("");
  if (!rows) {
    return "";
  }
  return runPanelCollapsibleSectionHtml({
    title: "Session metadata",
    description: "model, status, and ids",
    content: rows,
    open: false
  });
}

function artifactTaskSessionCanChat(session) {
  const status = session && session.status ? String(session.status) : "";
  return status === "running" || status === "blocked";
}

async function openTaskSessionLogTab(sessionId, runId) {
  if (!sessionId) {
    return;
  }
  const sourceRunId = runId || shellState.artifactPanel.contextRunId || "";
  const cachedDetails = cachedTaskSessionDetails(sessionId, sourceRunId);
  shellState.artifactPanel.open = true;
  shellState.artifactPanel.view = shellState.view;
  shellState.artifactPanel.contextRunId = sourceRunId;
  shellState.artifactPanel.contextSessionId = "";
  applyPanelState();
  const tabKey = taskSessionLogTabKey(sessionId);
  upsertArtifactTab({
    key: tabKey,
    kind: "task-session-log",
    runId: sourceRunId,
    sessionId,
    path: sessionId + ":events",
    label: "Session details",
    loading: !cachedDetails,
    details: cachedDetails || null
  });
  shellState.artifactPanel.activeTabKey = tabKey;
  renderTaskSessionLogTab(artifactTabByKey(tabKey) || findActiveArtifactTab());
  try {
    const details = await shellRequest("/task-sessions/" + encodeURIComponent(sessionId));
    shellState.taskSessionDetailsById[sessionId] = details;
    const tab = findActiveArtifactTab();
    if (tab && tab.key === tabKey) {
      tab.loading = false;
      tab.details = details;
      const session = details.session || {};
      tab.label = "Session details";
      tab.path = session.id || sessionId;
      renderTaskSessionLogTab(tab);
    }
  } catch (error) {
    if (cachedDetails) {
      return;
    }
    const tab = findActiveArtifactTab();
    if (tab && tab.key === tabKey) {
      tab.loading = false;
      tab.error = error.message || "Task session load failed.";
      renderTaskSessionLogTab(tab);
    }
  }
}

function renderTaskSessionLogTab(tab) {
  renderArtifactPanelTabs();
  document.querySelector(".panel-kicker").textContent = "Session details";
  if (tab.error) {
    document.getElementById("artifact-panel-title").textContent = "Unable to load session";
    document.getElementById("artifact-panel-meta").textContent = tab.sessionId || "";
    document.getElementById("artifact-panel-content").innerHTML = "<p class='muted'>" + escapeHtml(tab.error) + "</p>";
    return;
  }
  if (tab.loading || !tab.details) {
    document.getElementById("artifact-panel-title").textContent = "Loading agent session";
    document.getElementById("artifact-panel-meta").textContent = tab.sessionId || "";
    document.getElementById("artifact-panel-content").innerHTML = "<p class='muted'>Loading...</p>";
    return;
  }
  const details = tab.details || {};
  const session = details.session || {};
  const role = titleCase(session.role || "agent");
  const workspace = findWorkspaceForTaskSession(session.id || "") || (tab.runId && shellState.workspaceByRunId ? shellState.workspaceByRunId[tab.runId] : null);
  const modelLabel = assignedSessionModelLabel(details, workspace);
  const currentTail = currentSessionLiveTail(details);
  document.getElementById("artifact-panel-title").textContent = role;
  document.getElementById("artifact-panel-meta").textContent = [session.status, modelLabel, session.id].filter(Boolean).join(" · ");
  document.getElementById("artifact-panel-content").innerHTML =
    "<div class='session-detail session-log-detail'>" +
      "<div class='panel-action-row session-actions'>" +
        (tab.runId ? "<button class='file-button' type='button' data-open-inspector-run-id='" + escapeAttr(tab.runId) + "'><i class='fa-solid fa-arrow-left' aria-hidden='true'></i> Back to run</button>" : "") +
      "</div>" +
      "<div class='agent-chat-context'><strong>" + escapeHtml(currentSessionAction(details)) + "</strong>" +
        (currentTail ? "<span>" + escapeHtml(currentTail) + "</span>" : "") +
      "</div>" +
      "<div class='agent-chat-messages static'>" + agentChatMessagesHtml(details) + "</div>" +
    "</div>";
}

function renderTaskSessionArtifactTab(tab) {
  const metadata = tab.metadata || {
    path: tab.path,
    label: tab.label || tab.path,
    previewType: inferPreviewType(tab.path),
    purpose: "artifact"
  };
  const previewType = metadata.previewType || inferPreviewType(tab.path);
  if (!shellState.artifactPanel.contextSessionId) {
    const panelKicker = tab.panelKicker != null ? String(tab.panelKicker || "") : "File viewer";
    document.querySelector(".panel-kicker").textContent = panelKicker;
    document.getElementById("artifact-panel-title").textContent = tab.displayTitle || tab.label || tab.path;
  }
  renderArtifactPanelTabs();
  document.getElementById("artifact-panel-meta").textContent = tab.hideMeta ? "" : [tab.path, metadata.purpose, previewType].filter(Boolean).join(" · ");
  if (tab.error) {
    renderArtifactTabPane(tab, "<p class='muted'>" + escapeHtml(tab.error) + "</p>", "error");
    return;
  }
  if (tab.loading || tab.content == null) {
    renderArtifactTabPane(tab, "<p class='muted'>Loading...</p>", "loading");
    return;
  }
  renderArtifactTabPane(
    tab,
    renderArtifactContent(tab.path, previewType, tab.content || "", tab.runId || metadata.runId || "", { pageNumber: tab.pageNumber || 0 }),
    "ready::" + String(tab.pageNumber || 0)
  );
}

function inlineFileViewerTabKey(tab) {
  if (tab && tab.key) {
    return tab.key;
  }
  return "file-viewer::" + [tab && tab.runId || "", tab && tab.path || "", tab && tab.label || ""].join("::");
}

function openInlineFileViewerTab(tab) {
  if (!tab) {
    return;
  }
  const key = inlineFileViewerTabKey(tab);
  shellState.artifactPanel.open = true;
  shellState.artifactPanel.view = shellState.view;
  shellState.artifactPanel.workflowRunContext = null;
  shellState.artifactPanel.contextSessionId = "";
  shellState.artifactPanel.contextRunId = tab.runId || "";
  shellState.artifactPanel.returnToWorkflowOperations = false;
  applyPanelState();
  upsertArtifactTab(Object.assign({}, tab, {
    key,
    kind: "file-viewer-inline",
    label: tab.label || tab.displayTitle || (tab.path ? String(tab.path).split("/").pop() : "") || "File"
  }));
  shellState.artifactPanel.activeTabKey = key;
  renderInlineFileViewerTab(findActiveArtifactTab());
}

function renderInlineFileViewerTab(tab) {
  if (!tab) {
    return;
  }
  const panelKicker = tab.panelKicker != null ? String(tab.panelKicker || "") : "File viewer";
  document.querySelector(".panel-kicker").textContent = panelKicker;
  document.getElementById("artifact-panel-title").textContent = tab.displayTitle || tab.label || tab.path || "File";
  renderArtifactPanelTabs();
  document.getElementById("artifact-panel-meta").textContent = tab.hideMeta ? "" : String(tab.metaText || "");
  if (tab.error) {
    renderArtifactTabPane(tab, "<p class='muted'>" + escapeHtml(tab.error) + "</p>", "error");
    return;
  }
  if (tab.loading) {
    renderArtifactTabPane(tab, "<p class='muted'>" + escapeHtml(tab.loadingText || "Loading...") + "</p>", "loading");
    return;
  }
  if (tab.bodyHtml != null) {
    renderArtifactTabPane(tab, tab.bodyHtml, tab.renderState || "ready");
    return;
  }
  renderArtifactTabPane(
    tab,
    renderArtifactContent(tab.path || tab.label || "file.txt", tab.previewType || inferPreviewType(tab.path || tab.label || ""), tab.content || "", tab.runId || "", { pageNumber: tab.pageNumber || 0 }),
    "ready::" + String(tab.pageNumber || 0)
  );
}

function renderArtifactTabPane(tab, html, state) {
  const content = document.getElementById("artifact-panel-content");
  if (!content || !tab || !tab.key) {
    return;
  }
  let panes = content.querySelector(".artifact-tab-panes");
  if (!panes) {
    content.innerHTML = "<div class='artifact-tab-panes'></div>";
    panes = content.querySelector(".artifact-tab-panes");
  }
  Array.from(panes.querySelectorAll(".artifact-tab-pane")).forEach(function(pane) {
    pane.hidden = true;
  });
  let pane = Array.from(panes.querySelectorAll(".artifact-tab-pane")).find(function(candidate) {
    return candidate.dataset.artifactPaneKey === tab.key;
  });
  if (!pane) {
    pane = document.createElement("div");
    pane.className = "artifact-tab-pane";
    pane.dataset.artifactPaneKey = tab.key;
    panes.appendChild(pane);
  }
  const nextState = String(state || "ready");
  if (pane.dataset.artifactPaneState !== nextState) {
    pane.innerHTML = html;
    pane.dataset.artifactPaneState = nextState;
  }
  pane.hidden = false;
  if (typeof scheduleArtifactDocumentPreviewResize === "function") {
    scheduleArtifactDocumentPreviewResize();
  }
}

function removeArtifactTabPane(tabKey) {
  const content = document.getElementById("artifact-panel-content");
  const panes = content ? content.querySelector(".artifact-tab-panes") : null;
  if (!panes) {
    return;
  }
  Array.from(panes.querySelectorAll(".artifact-tab-pane")).forEach(function(pane) {
    if (pane.dataset.artifactPaneKey === tabKey) {
      pane.remove();
    }
  });
}

function artifactTabKey(runId, artifactPath) {
  return runId + "::" + artifactPath;
}

function taskSessionTabKey(sessionId) {
  return "task-session::" + sessionId;
}

function taskSessionLogTabKey(sessionId) {
  return "task-session-log::" + sessionId;
}

function upsertArtifactTab(tab) {
  const tabs = shellState.artifactPanel.tabs || [];
  const index = tabs.findIndex(function(candidate) {
    return candidate.key === tab.key;
  });
  if (index >= 0) {
    tabs[index] = Object.assign({}, tabs[index], tab);
  } else {
    tabs.push(tab);
  }
  shellState.artifactPanel.tabs = tabs;
}

function findActiveArtifactTab() {
  const activeKey = shellState.artifactPanel.activeTabKey || "";
  return (shellState.artifactPanel.tabs || []).find(function(tab) {
    return tab.key === activeKey;
  }) || null;
}

function renderArtifactPanelTabs() {
  const tabsElement = document.getElementById("artifact-panel-tabs");
  if (!tabsElement) {
    return;
  }
  const tabs = shellState.artifactPanel.tabs || [];
  tabsElement.hidden = tabs.length === 0;
  tabsElement.innerHTML = artifactPanelTabsHtml(tabs, shellState.artifactPanel.activeTabKey || "");
}

function artifactPanelTabsHtml(tabs, activeKey) {
  if (!Array.isArray(tabs) || tabs.length === 0) {
    return "";
  }
  return tabs.map(function(tab) {
    const pathname = String(tab.path || "");
    const label = tab.label || pathname.split("/").pop() || pathname || "File";
    const activeClass = tab.key === activeKey ? " active" : "";
    return "<span class='artifact-tab" + activeClass + "' title='" + escapeAttr(pathname || label) + "'>" +
      "<button class='artifact-tab-main' type='button' data-artifact-tab-key='" + escapeAttr(tab.key) + "'>" + escapeHtml(label) + "</button>" +
      "<button class='artifact-tab-close' type='button' data-artifact-tab-close='" + escapeAttr(tab.key) + "' aria-label='Close " + escapeAttr(label) + "'>&times;</button>" +
    "</span>";
  }).join("");
}

function selectArtifactTab(tabKey) {
  const tab = (shellState.artifactPanel.tabs || []).find(function(candidate) {
    return candidate.key === tabKey;
  });
  if (!tab) {
    return;
  }
  shellState.artifactPanel.activeTabKey = tab.key;
  if (tab.kind === "task-session-log") {
    renderTaskSessionLogTab(tab);
    return;
  }
  if (tab.kind === "task-session") {
    renderTaskSessionInspectorTab(tab);
    return;
  }
  if (tab.kind === "approvals" && typeof renderInspectorApprovalsTab === "function") {
    renderInspectorApprovalsTab(tab);
    return;
  }
  if (tab.kind === "file-viewer-inline") {
    renderInlineFileViewerTab(tab);
    return;
  }
  renderTaskSessionArtifactTab(tab);
}

function closeArtifactTab(tabKey) {
  const tabs = shellState.artifactPanel.tabs || [];
  const closedIndex = tabs.findIndex(function(tab) {
    return tab.key === tabKey;
  });
  if (closedIndex < 0) {
    return;
  }
  const closedTab = tabs[closedIndex];
  const wasActive = shellState.artifactPanel.activeTabKey === tabKey;
  tabs.splice(closedIndex, 1);
  shellState.artifactPanel.tabs = tabs;
  removeArtifactTabPane(tabKey);
  if (wasActive) {
    const nextTab = tabs[Math.max(0, closedIndex - 1)] || tabs[0];
    shellState.artifactPanel.activeTabKey = nextTab ? nextTab.key : "";
    if (nextTab) {
      if (nextTab.kind === "task-session-log") {
        renderTaskSessionLogTab(nextTab);
        return;
      }
      if (nextTab.kind === "task-session") {
        renderTaskSessionInspectorTab(nextTab);
        return;
      }
      if (nextTab.kind === "approvals" && typeof renderInspectorApprovalsTab === "function") {
        renderInspectorApprovalsTab(nextTab);
        return;
      }
      if (nextTab.kind === "file-viewer-inline") {
        renderInlineFileViewerTab(nextTab);
        return;
      }
      renderTaskSessionArtifactTab(nextTab);
      return;
    }
    if (!shellState.artifactPanel.contextSessionId) {
      if (shellState.artifactPanel.returnToWorkflowOperations) {
        closeArtifactPanel();
        return;
      }
      if (closedTab && closedTab.returnOnLastClose === "run" && shellState.artifactPanel.contextRunId) {
        void openRunPanel(shellState.artifactPanel.contextRunId);
      } else if (closedTab && closedTab.returnOnLastClose === "project-context" && typeof openProjectContextInspectorPanel === "function") {
        openProjectContextInspectorPanel();
      } else {
        closeArtifactPanel();
      }
      return;
    }
    const details = shellState.taskSessionDetailsById[shellState.artifactPanel.contextSessionId];
    if (details) {
      renderTaskSessionPanel(details);
      return;
    }
  }
  renderArtifactPanelTabs();
}

function findWorkspaceForTaskSession(sessionId) {
  const workspaces = Object.values(shellState.workspaceByRunId || {});
  return workspaces.find(function(workspace) {
    return workspace && Array.isArray(workspace.taskSessions) && workspace.taskSessions.some(function(item) {
      return item.session && item.session.id === sessionId;
    });
  }) || null;
}

function nextArtifactPanelRequestToken(kind, id) {
  shellState.artifactPanel.requestSequence = Number(shellState.artifactPanel.requestSequence || 0) + 1;
  const token = String(kind || "panel") + ":" + String(id || "") + ":" + String(shellState.artifactPanel.requestSequence);
  shellState.artifactPanel.activeRequestToken = token;
  return token;
}

function artifactPanelRequestIsCurrent(token, kind, id) {
  if (shellState.artifactPanel.activeRequestToken !== token) {
    return false;
  }
  if (kind === "run") {
    return shellState.artifactPanel.contextRunId === id && !shellState.artifactPanel.contextSessionId;
  }
  if (kind === "task-session") {
    const activeTab = findActiveArtifactTab();
    return shellState.artifactPanel.contextSessionId === id ||
      Boolean(activeTab && activeTab.kind === "task-session" && activeTab.sessionId === id);
  }
  return true;
}

function artifactTabByKey(tabKey) {
  return (shellState.artifactPanel.tabs || []).find(function(candidate) {
    return candidate.key === tabKey;
  }) || null;
}

function findTaskSessionWorkItem(sessionId, preferredRunId) {
  const preferredWorkspace = preferredRunId && shellState.workspaceByRunId ? shellState.workspaceByRunId[preferredRunId] : null;
  const workspaces = preferredWorkspace
    ? [preferredWorkspace].concat(Object.values(shellState.workspaceByRunId || {}).filter(function(workspace) {
        return workspace !== preferredWorkspace;
      }))
    : Object.values(shellState.workspaceByRunId || {});
  for (const workspace of workspaces) {
    const sessions = workspace && Array.isArray(workspace.taskSessions) ? workspace.taskSessions : [];
    const item = sessions.find(function(candidate) {
      const session = candidate && candidate.session ? candidate.session : candidate;
      return session && session.id === sessionId;
    });
    if (item) {
      return item;
    }
  }
  return null;
}

function cachedTaskSessionDetails(sessionId, preferredRunId) {
  const cached = shellState.taskSessionDetailsById && shellState.taskSessionDetailsById[sessionId] ? shellState.taskSessionDetailsById[sessionId] : null;
  if (cached) {
    return cached;
  }
  const item = findTaskSessionWorkItem(sessionId, preferredRunId);
  if (!item) {
    return null;
  }
  const session = item.session || item;
  return Object.assign({}, item, {
    session,
    task: item.task || (session.objective ? { objective: session.objective } : null),
    events: Array.isArray(item.events) ? item.events : [],
    eventStream: Array.isArray(item.eventStream) ? item.eventStream : [],
    artifacts: Array.isArray(item.artifacts) ? item.artifacts : session.artifactPaths || [],
    progress: item.progress || {}
  });
}

async function handlePanelSubmit(event) {
  const runRetryForm = event.target.closest("[data-run-retry-correction]");
  if (runRetryForm) {
    event.preventDefault();
    await retryRunWithCorrection(runRetryForm);
    return;
  }
  const userMessageEditForm = event.target.closest("[data-user-message-edit-form]");
  if (userMessageEditForm) {
    event.preventDefault();
    submitUserMessageEditForm(userMessageEditForm);
    return;
  }

  const researchSourceForm = event.target.closest("[data-research-source-form]");
  if (researchSourceForm) {
    event.preventDefault();
    submitResearchSourceForm(researchSourceForm);
    return;
  }

  const agentChatForm = event.target.closest(".agent-chat-form");
  if (agentChatForm) {
    event.preventDefault();
    queueAgentChatDraft(agentChatForm);
    return;
  }

  const form = event.target.closest(".profile-settings-form");
  if (!form) {
    return;
  }
  event.preventDefault();
  await submitAgentProfileSettings(form);
}

async function retryRunWithCorrection(form) {
  if (form.dataset.retrySubmitting === "1") {
    return;
  }
  const runId = form.dataset.runRetryCorrection || "";
  const field = form.querySelector("textarea[name='goal']");
  const goal = field && typeof field.value === "string" ? field.value.trim() : "";
  if (!runId || !goal) {
    renderSystemMessage("Add a corrected request before retrying.");
    return;
  }
  form.dataset.retrySubmitting = "1";
  const button = form.querySelector("button");
  if (button) {
    button.disabled = true;
    button.textContent = "Sending...";
  }
  try {
    const created = await shellRequest("/runs/" + encodeURIComponent(runId) + "/retry", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        goal,
        conversationId: shellState.conversationId || undefined,
        replaceConversationRunLinkEventId: retryConversationRunLinkEventId(runId) || undefined
      })
    });
    const nextRunId = created && created.run && created.run.id ? created.run.id : "";
    if (nextRunId) {
      shellState.artifactPanel.retryNoticesByRunId = shellState.artifactPanel.retryNoticesByRunId || {};
      shellState.artifactPanel.retryNoticesByRunId[nextRunId] = {
        sourceRunId: runId,
        createdAt: new Date().toISOString(),
        correctedGoal: goal
      };
      shellState.artifactPanel.retryNoticesByRunId[runId] = Object.assign({}, shellState.artifactPanel.retryNoticesByRunId[runId] || {}, {
        returnToRunId: nextRunId,
        updatedAt: new Date().toISOString()
      });
      const activeSession = shellState.conversation && shellState.conversation.session ? shellState.conversation.session : null;
      if (activeSession && activeSession.activeRunId === runId) {
        activeSession.activeRunId = nextRunId;
      }
      const cachedSession = typeof findConversationSession === "function" ? findConversationSession(shellState.conversationId) : null;
      if (cachedSession && cachedSession.activeRunId === runId) {
        cachedSession.activeRunId = nextRunId;
      }
      if (typeof renderChat === "function") {
        renderChat();
      }
      closeArtifactPanel();
      if (typeof scheduleRunDomRefresh === "function") {
        scheduleRunDomRefresh(nextRunId, 1000);
      }
    } else {
      form.innerHTML = "<div class='run-retry-status queued'><b>Retry queued</b><small>Open the newest run from Activity or Notifications to monitor progress.</small></div>";
    }
  } catch (error) {
    renderSystemMessage(error.message || "Unable to retry run.");
    if (button) {
      button.disabled = false;
      button.textContent = "Send retry";
    }
    delete form.dataset.retrySubmitting;
  }
}

async function applyRunTaskCardAction(runId, taskCardId, action, sourceElement) {
  if (!runId || !taskCardId || !["retry", "escalate", "block"].includes(action)) {
    return;
  }
  let reason = "";
  if (action === "block" || action === "escalate") {
    const input = await openShellTextOverlay({
      title: action === "block" ? "Block task" : "Escalate to architect",
      message: action === "block" ? "Add the reason this task cannot continue." : "Add the reason this task needs architectural review.",
      label: "Reason",
      multiline: true,
      required: false,
      confirmLabel: action === "block" ? "Block task" : "Escalate"
    });
    if (input === null) {
      return;
    }
    reason = input.trim();
  }
  const buttons = sourceElement ? Array.from(sourceElement.closest(".run-task-card")?.querySelectorAll("[data-run-task-card-action]") || []) : [];
  buttons.forEach(function(button) {
    button.disabled = true;
  });
  try {
    await shellRequest("/runs/" + encodeURIComponent(runId) + "/task-cards/" + encodeURIComponent(taskCardId) + "/" + encodeURIComponent(action), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ reason })
    });
    await refreshShellState();
    await openRunPanel(runId);
  } catch (error) {
    buttons.forEach(function(button) {
      button.disabled = false;
    });
    renderSystemMessage(error.message || "Unable to update task card.");
  }
}

async function applyRunControlAction(runId, action, sourceElement) {
  if (!runId || !["pause", "resume", "cancel"].includes(action)) {
    return;
  }
  if (action === "cancel") {
    const confirmed = await openShellConfirmOverlay({
      title: "Cancel run",
      message: "Active agent work for this run will be stopped.",
      confirmLabel: "Cancel run",
      danger: true
    });
    if (!confirmed) {
      return;
    }
  }
  const buttons = sourceElement ? Array.from(sourceElement.closest(".run-control-row")?.querySelectorAll("button") || [sourceElement]) : [];
  buttons.forEach(function(button) {
    button.disabled = true;
  });
  try {
    await shellRequest("/runs/" + encodeURIComponent(runId) + "/" + encodeURIComponent(action), {
      method: "POST"
    });
    await refreshShellState();
    await openRunPanel(runId);
  } catch (error) {
    buttons.forEach(function(button) {
      button.disabled = false;
    });
    renderSystemMessage(error.message || "Unable to update run.");
  }
}

async function stopTaskSessionFromPanel(sessionId, runId, sourceElement) {
  if (!sessionId) {
    return;
  }
  const confirmed = await openShellConfirmOverlay({
    title: "Stop agent session",
    message: "The active agent process for this session will be stopped.",
    confirmLabel: "Stop session",
    danger: true
  });
  if (!confirmed) {
    return;
  }
  if (sourceElement) {
    sourceElement.disabled = true;
  }
  try {
    await shellRequest("/task-sessions/" + encodeURIComponent(sessionId) + "/stop", {
      method: "POST"
    });
    await refreshShellState();
    if (runId) {
      await openRunPanel(runId);
    } else {
      await openTaskSessionPanel(sessionId);
    }
  } catch (error) {
    if (sourceElement) {
      sourceElement.disabled = false;
    }
    renderSystemMessage(error.message || "Unable to stop agent session.");
  }
}

function retryConversationRunLinkEventId(runId) {
  const events = shellState.conversation && Array.isArray(shellState.conversation.events)
    ? shellState.conversation.events
    : [];
  const event = events.find(function(candidate) {
    return candidate && candidate.type === "run-link" && candidate.runId === runId && candidate.id;
  });
  return event && event.id ? event.id : "";
}

async function handleShellBodyClick(event) {
  if (event.defaultPrevented) {
    return;
  }
  if (typeof closeUserDashboardContextMenu === "function" && !event.target.closest("[data-dashboard-context-menu]")) {
    closeUserDashboardContextMenu(event.target.closest("#dashboard-screen") ? true : false);
  }
  const checklist = event.target.closest(".settings-checklist");
  if (checklist) {
    if (event.target.closest("summary")) {
      closeOpenSettingsChecklists(checklist);
    }
    return;
  }
  closeOpenSettingsChecklists();
  const projectMenu = event.target.closest(".project-menu");
  if (projectMenu) {
    if (event.target.closest("summary")) {
      closeOpenProjectMenus(projectMenu);
    }
    return;
  }
  closeOpenProjectMenus();

  const settingsButton = event.target.closest("[data-agent-settings-session-id]");
  if (settingsButton) {
    await openAgentSettingsOverlay(settingsButton.dataset.agentSettingsSessionId || "");
    return;
  }
  const researchProjectContextDoc = event.target.closest("[data-research-project-context-doc]");
  if (researchProjectContextDoc) {
    event.preventDefault();
    void openResearchProjectContextDocumentPanel(researchProjectContextDoc.dataset.researchProjectContextDoc || "");
    return;
  }
  const projectContextNew = event.target.closest("[data-project-context-new]");
  if (projectContextNew) {
    event.preventDefault();
    openProjectContextNoteOverlay();
    return;
  }
  const projectContextUpload = event.target.closest("[data-project-context-upload]");
  if (projectContextUpload) {
    event.preventDefault();
    openProjectContextUploadOverlay();
    return;
  }
  const projectContextEdit = event.target.closest("[data-project-context-edit]");
  if (projectContextEdit) {
    event.preventDefault();
    void openProjectContextEditOverlay(projectContextEdit.dataset.projectContextEdit || "");
    return;
  }
  if (event.target.closest("[data-settings-overlay-close]")) {
    closeAgentSettingsOverlay();
  }
  const agentChatButton = event.target.closest("[data-agent-chat-session-id]");
  if (agentChatButton) {
    await openAgentChatOverlay(agentChatButton.dataset.agentChatSessionId || "");
    return;
  }
  const agentSessionLogTabButton = event.target.closest("[data-agent-session-log-tab-id]");
  if (agentSessionLogTabButton) {
    await openTaskSessionLogTab(agentSessionLogTabButton.dataset.agentSessionLogTabId || "", agentSessionLogTabButton.dataset.agentSessionLogRunId || "");
    return;
  }
  const agentSessionDetailsButton = event.target.closest("[data-agent-session-details-id]");
  if (agentSessionDetailsButton) {
    await openAgentSessionDetailsOverlay(agentSessionDetailsButton.dataset.agentSessionDetailsId || "");
    return;
  }
  const taskSessionButton = event.target.closest("[data-task-session-id]");
  if (taskSessionButton) {
    void openTaskSessionPanel(taskSessionButton.dataset.taskSessionId || "", {
      tabbed: Boolean(taskSessionButton.dataset.taskSessionRunId),
      runId: taskSessionButton.dataset.taskSessionRunId || ""
    });
    return;
  }
  if (event.target.closest("[data-agent-chat-close]")) {
    closeAgentChatOverlay();
    return;
  }
  if (event.target.closest("[data-workflow-run-overlay-close]")) {
    closeWorkflowRunOverlay();
    return;
  }
  const workflowRepairRun = event.target.closest("[data-workflow-repair-run-id]");
  if (workflowRepairRun) {
    event.preventDefault();
    void repairWorkflowFromRun(workflowRepairRun.dataset.workflowRepairRunId || "");
    return;
  }
  const taskCardAction = event.target.closest("[data-run-task-card-action]");
  if (taskCardAction) {
    event.preventDefault();
    void applyRunTaskCardAction(
      taskCardAction.dataset.runTaskCardRunId || "",
      taskCardAction.dataset.runTaskCardId || "",
      taskCardAction.dataset.runTaskCardAction || "",
      taskCardAction
    );
    return;
  }
  const fileChangeButton = event.target.closest("[data-file-change-run-id]");
  if (fileChangeButton) {
    event.preventDefault();
    void openFileChangePanel(
      fileChangeButton.dataset.fileChangeRunId || "",
      fileChangeButton.dataset.fileChangePath || "",
      fileChangeButton.dataset.fileChangeStatus || "proposed",
      fileChangeButton.dataset.fileChangeView || "file"
    );
    return;
  }
  const runControl = event.target.closest("[data-run-control-action]");
  if (runControl) {
    event.preventDefault();
    void applyRunControlAction(
      runControl.dataset.runControlRunId || "",
      runControl.dataset.runControlAction || "",
      runControl
    );
    return;
  }
  const stopTaskSession = event.target.closest("[data-task-session-stop-id]");
  if (stopTaskSession) {
    event.preventDefault();
    void stopTaskSessionFromPanel(
      stopTaskSession.dataset.taskSessionStopId || "",
      stopTaskSession.dataset.taskSessionStopRunId || "",
      stopTaskSession
    );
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
  const researchSourceAccept = event.target.closest("[data-research-source-accept]");
  if (researchSourceAccept) {
    event.preventDefault();
    acceptResearchSourceCandidate(researchSourceAccept.dataset.researchSourceAccept || "");
    return;
  }
  if (event.target.closest("[data-agent-chat-jump-latest]")) {
    scrollAgentChatToLatest();
    return;
  }
  const agentChatPrimary = event.target.closest("[data-agent-chat-primary]");
  if (agentChatPrimary) {
    await handleAgentChatPrimary(agentChatPrimary);
    return;
  }
  const agentChatMic = event.target.closest("[data-agent-chat-mic]");
  if (agentChatMic) {
    toggleAgentChatDictation(agentChatMic.dataset.sessionId || shellState.agentChat.sessionId);
    return;
  }
  const queueSteer = event.target.closest("[data-agent-chat-steer-id]");
  if (queueSteer) {
    await steerQueuedAgentChatMessage(queueSteer.dataset.agentChatSteerId || "");
    return;
  }
  const queueDelete = event.target.closest("[data-agent-chat-delete-id]");
  if (queueDelete) {
    deleteQueuedAgentChatMessage(queueDelete.dataset.agentChatDeleteId || "");
    return;
  }
  const tabClose = event.target.closest("[data-artifact-tab-close]");
  if (tabClose) {
    closeArtifactTab(tabClose.dataset.artifactTabClose || "");
    return;
  }
  const tabSelect = event.target.closest("[data-artifact-tab-key]");
  if (tabSelect) {
    selectArtifactTab(tabSelect.dataset.artifactTabKey || "");
    return;
  }
  const artifactButton = event.target.closest("[data-artifact-run-id]");
  if (artifactButton) {
    const fromArtifactPanel = Boolean(artifactButton.closest("#artifact-panel"));
    const fromWorkflowOperations = Boolean(
      artifactButton.closest(".workflow-run-artifact-row") ||
      artifactButton.closest("[data-workflow-toolbar-panel='operations']")
    );
    const useArtifactTabs = Boolean(
      fromArtifactPanel ||
      fromWorkflowOperations
    );
    void openArtifactPanel(artifactButton.dataset.artifactRunId || "", artifactButton.dataset.artifactPath || "", {
      tabbed: useArtifactTabs,
      displayTitle: artifactButton.dataset.artifactDisplayTitle || "",
      returnOnLastClose: fromArtifactPanel && !fromWorkflowOperations ? "run" : "close",
      returnToWorkflowOperations: fromWorkflowOperations
    });
    return;
  }
  const conversationArtifactButton = event.target.closest("[data-conversation-artifact-path]");
  if (conversationArtifactButton) {
    void openConversationArtifactPanel(conversationArtifactButton.dataset.conversationArtifactPath || "");
    return;
  }
  const runButton = event.target.closest("[data-open-inspector-run-id]");
  if (runButton) {
    if (runButton.closest("#workflow-run-overlay")) {
      closeWorkflowRunOverlay();
    }
    void openRunPanel(runButton.dataset.openInspectorRunId || "");
    return;
  }
  const shellViewButton = event.target.closest("[data-open-shell-view]");
  if (shellViewButton) {
    switchShellView(shellViewButton.dataset.openShellView || "activity");
    return;
  }
}

function handleShellBodyPointerDown(event) {
  const workflowRunDragHandle = event.target.closest("[data-workflow-run-drag-handle]");
  if (workflowRunDragHandle) {
    startWorkflowRunOverlayDrag(event);
    return;
  }
  if (event.target.closest("[data-agent-chat-drag-handle]")) {
    startFloatingOverlayDrag(event, "#agent-chat-overlay");
    return;
  }
  if (event.target.closest("[data-settings-overlay-drag-handle]")) {
    startFloatingOverlayDrag(event, "#agent-settings-overlay");
    return;
  }
  const workflowToolbarResize = event.target.closest("[data-workflow-toolbar-resize]");
  if (workflowToolbarResize) {
    startWorkflowToolbarPanelResize(event);
    return;
  }
  const researchResizeHandle = event.target.closest("[data-research-resize]");
  if (researchResizeHandle) {
    startResearchPanelResize(event, researchResizeHandle.dataset.researchResize || "");
    return;
  }
  if (event.target.closest("#chat-log")) {
    protectChatSelectionGesture();
  }
  if (event.target.closest(".agent-chat-messages")) {
    protectAgentChatSelectionGesture();
  }
}

function startFloatingOverlayDrag(event, overlaySelector) {
  if (event.target.closest("button, a, input, textarea, select")) {
    return;
  }
  const overlay = document.querySelector(overlaySelector);
  if (!overlay || overlay.hidden) {
    return;
  }
  event.preventDefault();
  const rect = overlay.getBoundingClientRect();
  const startX = event.clientX;
  const startY = event.clientY;
  const startLeft = rect.left;
  const startTop = rect.top;
  overlay.style.width = Math.round(rect.width) + "px";
  overlay.style.inset = "auto";
  overlay.style.right = "auto";
  overlay.style.bottom = "auto";
  overlay.style.left = Math.round(startLeft) + "px";
  overlay.style.top = Math.round(startTop) + "px";
  const onMove = function(moveEvent) {
    const maxLeft = Math.max(12, window.innerWidth - rect.width - 12);
    const maxTop = Math.max(12, window.innerHeight - rect.height - 12);
    const x = Math.max(12, Math.min(maxLeft, startLeft + moveEvent.clientX - startX));
    const y = Math.max(12, Math.min(maxTop, startTop + moveEvent.clientY - startY));
    overlay.style.left = Math.round(x) + "px";
    overlay.style.top = Math.round(y) + "px";
  };
  const onUp = function() {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
}

function handleShellBodySelectStart(event) {
  const target = eventTargetElement(event);
  if (!target) {
    return;
  }
  if (target.closest("#chat-log")) {
    protectChatSelectionGesture();
  }
  if (target.closest(".agent-chat-messages")) {
    protectAgentChatSelectionGesture();
  }
}

function eventTargetElement(event) {
  const target = event && event.target ? event.target : null;
  if (!target) {
    return null;
  }
  if (target.nodeType === 1 && typeof target.closest === "function") {
    return target;
  }
  const parent = target.parentElement;
  return parent && typeof parent.closest === "function" ? parent : null;
}

async function handleShellBodyChange(event) {
  const checklistInput = event.target.closest(".settings-checklist input[type='checkbox']");
  if (checklistInput) {
    if (checklistInput.closest(".workflow-schedule-days-checklist") && checklistInput.closest("[data-workflow-schedule-day]") && typeof syncWorkflowScheduleDaysChecklist === "function") {
      syncWorkflowScheduleDaysChecklist(checklistInput);
      return;
    }
    const checklist = checklistInput.closest(".settings-checklist");
    if (checklist) {
      updateChecklistSummary(checklist);
    }
    return;
  }

  const providerSelect = event.target.closest(".profile-settings-form select[name='provider']");
  if (!providerSelect) {
    return;
  }
  const form = providerSelect.closest(".profile-settings-form");
  if (form) {
    await fillModelSelect(form, providerSelect.value, "");
  }
}

function handleShellBodyInput(event) {
  const planningTextarea = event.target.closest("[data-planning-composer-text]");
  if (planningTextarea) {
    if (shellState.chat.planningWriteIn) {
      shellState.chat.planningWriteIn.draft = planningTextarea.value;
    }
    return;
  }

  const userEditTextarea = event.target.closest("[data-user-message-edit-form] textarea[name='message']");
  if (userEditTextarea) {
    shellState.chat.editingDraft = userEditTextarea.value;
    return;
  }

  const textarea = event.target.closest(".agent-chat-form textarea[name='instruction']");
  if (!textarea) {
    return;
  }
  shellState.agentChat.draft = textarea.value;
  const form = textarea.closest(".agent-chat-form");
  if (form) {
    updateAgentChatComposerState(form);
  }
}
`;
