export const SHELL_MEMORY_SETTINGS_JS = `
function memorySettingsHtml(values) {
  return "<form class='settings-detail-form memory-settings-form'>" +
    "<section class='memory-settings-intro'>" +
      "<span class='settings-category-icon' aria-hidden='true'><i class='fa-solid fa-brain'></i></span>" +
      "<div><h4>Long-term memory control</h4><p>Memory records, candidates, context packets, and review reports are stored in the local Aegis database. Retrieval can also use a vector index for larger knowledge surfaces. Dreaming uses the existing maintenance path to summarize chats, review candidates, and optionally promote high-confidence memories on a schedule.</p></div>" +
    "</section>" +
    settingsFormHtml("memory", values) +
    memoryRecordManagementHtml() +
    memoryCandidateReviewHtml() +
  "</form>";
}

async function initializeMemoryRecordSettings(force) {
  const state = memoryRecordSettingsState();
  if (!force && Array.isArray(state.records)) {
    renderSettingsDetail();
    return;
  }
  try {
    const result = await Promise.all([
      shellRequest("/memory").catch(function() {
        return [];
      }),
      shellRequest("/memory/candidates?status=candidate").catch(function() {
        return [];
      })
    ]);
    state.records = Array.isArray(result[0]) ? result[0] : [];
    state.candidates = Array.isArray(result[1]) ? result[1] : [];
    renderSettingsDetail();
  } catch (error) {
    state.statusMessage = error.message || "Unable to load memory records.";
    renderSettingsDetail();
  }
}

function memoryRecordSettingsState() {
  if (!shellState.settings.memoryRecords) {
    shellState.settings.memoryRecords = { records: null, candidates: null, statusFilter: "active", candidateFilter: "planner", statusMessage: "" };
  }
  return shellState.settings.memoryRecords;
}

function memoryRecordManagementHtml() {
  const state = memoryRecordSettingsState();
  const records = Array.isArray(state.records) ? state.records : [];
  const filter = state.statusFilter || "active";
  const filtered = records.filter(function(record) {
    return filter === "all" || String(record.status || "active") === filter;
  }).slice(0, 20);
  return "<section class='memory-record-management'>" +
    "<header><div><h4>Memory records</h4><p>Review, add, and archive durable records stored by Aegis.</p></div>" +
    "<button class='settings-secondary-button' type='button' data-memory-record-refresh><i class='fa-solid fa-rotate' aria-hidden='true'></i> Refresh</button></header>" +
    (state.statusMessage ? "<div class='settings-error'>" + escapeHtml(state.statusMessage) + "</div>" : "") +
    "<div class='memory-record-toolbar'>" +
      "<label><span>Status</span><select data-memory-record-filter><option value='active'" + (filter === "active" ? " selected" : "") + ">Active</option><option value='archived'" + (filter === "archived" ? " selected" : "") + ">Archived</option><option value='all'" + (filter === "all" ? " selected" : "") + ">All records</option></select></label>" +
      "<span>" + escapeHtml(String(filtered.length) + " shown · " + String(records.length) + " total") + "</span>" +
    "</div>" +
    memoryRecordEditorHtml() +
    "<div class='memory-record-list'>" + (filtered.length ? filtered.map(memoryRecordCardHtml).join("") : "<div class='memory-record-empty'>No memory records match this filter.</div>") + "</div>" +
  "</section>";
}

function memoryCandidateReviewHtml() {
  const state = memoryRecordSettingsState();
  const candidates = Array.isArray(state.candidates) ? state.candidates : [];
  const filter = state.candidateFilter || "planner";
  const filtered = candidates.filter(function(candidate) {
    const tags = Array.isArray(candidate.tags) ? candidate.tags : [];
    return filter === "all" || tags.indexOf("planner-source") >= 0 || candidate.metadata && candidate.metadata.plannerArtifactId;
  }).slice(0, 20);
  return "<section class='memory-record-management memory-candidate-review'>" +
    "<header><div><h4>Memory candidates</h4><p>Planner source candidates stay in the existing review flow until promoted or rejected.</p></div>" +
    "<button class='settings-secondary-button' type='button' data-memory-record-refresh><i class='fa-solid fa-rotate' aria-hidden='true'></i> Refresh</button></header>" +
    "<div class='memory-record-toolbar'>" +
      "<label><span>Source</span><select data-memory-candidate-filter><option value='planner'" + (filter === "planner" ? " selected" : "") + ">Planner candidates</option><option value='all'" + (filter === "all" ? " selected" : "") + ">All candidates</option></select></label>" +
      "<span>" + escapeHtml(String(filtered.length) + " shown · " + String(candidates.length) + " total") + "</span>" +
    "</div>" +
    "<div class='memory-record-list'>" + (filtered.length ? filtered.map(memoryCandidateCardHtml).join("") : "<div class='memory-record-empty'>No memory candidates match this filter.</div>") + "</div>" +
  "</section>";
}

function memoryCandidateCardHtml(candidate) {
  const tags = Array.isArray(candidate.tags) ? candidate.tags.slice(0, 5) : [];
  const metadata = candidate.metadata || {};
  const artifactId = metadata.plannerArtifactId || "";
  const provenance = [metadata.source || "planner-source", metadata.sourceId || "", metadata.accountId || "", metadata.knowledgeDocumentId || ""].filter(Boolean).join(" · ");
  return "<article class='memory-record-card candidate'>" +
    "<div><b>" + escapeHtml(candidate.type || "memory candidate") + "</b><small>" + escapeHtml([candidate.scope || "", candidate.source || "", candidate.confidence != null ? "confidence " + String(candidate.confidence) : "", candidate.updatedAt ? compactDateTime(candidate.updatedAt) : ""].filter(Boolean).join(" · ")) + "</small></div>" +
    "<p>" + escapeHtml(candidate.content || "") + "</p>" +
    (provenance ? "<p><small>" + escapeHtml(provenance) + "</small></p>" : "") +
    "<footer>" +
      "<span>" + tags.map(function(tag) { return "#" + tag; }).join(" ") + "</span>" +
      "<div>" +
        (artifactId ? "<button class='quiet-button' type='button' data-memory-candidate-open-artifact='" + escapeAttr(String(artifactId)) + "'>Open artifact</button>" : "") +
        "<button class='quiet-button' type='button' data-memory-candidate-promote='" + escapeAttr(candidate.id || "") + "'>Promote</button>" +
        "<button class='quiet-button danger' type='button' data-memory-candidate-reject='" + escapeAttr(candidate.id || "") + "'>Reject</button>" +
      "</div>" +
    "</footer>" +
  "</article>";
}

function memoryRecordEditorHtml() {
  return "<div class='memory-record-editor'>" +
    "<label><span>Type</span><select data-memory-record-type><option value='user-preference'>User preference</option><option value='project-fact'>Project fact</option><option value='decision'>Decision</option><option value='codebase-convention'>Codebase convention</option><option value='follow-up'>Follow-up</option></select></label>" +
    "<label><span>Scope</span><select data-memory-record-scope><option value='project'>Project</option><option value='conversation'>Conversation</option><option value='user'>User</option><option value='global'>Global</option></select></label>" +
    "<label class='wide'><span>Content</span><textarea data-memory-record-content rows='3' placeholder='Add a durable memory record...'></textarea></label>" +
    "<label><span>Tags</span><input data-memory-record-tags placeholder='comma separated'></label>" +
    "<button class='settings-save-button' type='button' data-memory-record-save><i class='fa-solid fa-plus' aria-hidden='true'></i> Add memory</button>" +
  "</div>";
}

function memoryRecordCardHtml(record) {
  const tags = Array.isArray(record.tags) ? record.tags.slice(0, 5) : [];
  return "<article class='memory-record-card " + escapeAttr(record.status || "active") + "'>" +
    "<div><b>" + escapeHtml(record.type || "memory") + "</b><small>" + escapeHtml([record.scope || "", record.source || "", record.confidence != null ? "confidence " + String(record.confidence) : "", record.updatedAt ? compactDateTime(record.updatedAt) : ""].filter(Boolean).join(" · ")) + "</small></div>" +
    "<p>" + escapeHtml(record.content || "") + "</p>" +
    "<footer>" +
      "<span>" + tags.map(function(tag) { return "#" + tag; }).join(" ") + "</span>" +
      "<div>" +
        (record.runId ? "<button class='quiet-button' type='button' data-open-inspector-run-id='" + escapeAttr(record.runId) + "'>Open run</button>" : "") +
        (record.status === "archived" ? "" : "<button class='quiet-button danger' type='button' data-memory-record-archive='" + escapeAttr(record.id || "") + "'>Archive</button>") +
      "</div>" +
    "</footer>" +
  "</article>";
}

function setMemoryRecordFilter(value) {
  memoryRecordSettingsState().statusFilter = value || "active";
  renderSettingsDetail();
}

function setMemoryCandidateFilter(value) {
  memoryRecordSettingsState().candidateFilter = value || "planner";
  renderSettingsDetail();
}

async function createMemoryRecordFromSettings() {
  const state = memoryRecordSettingsState();
  const root = document.querySelector(".memory-record-editor");
  if (!root) {
    return;
  }
  const content = String(root.querySelector("[data-memory-record-content]").value || "").trim();
  if (!content) {
    state.statusMessage = "Memory content is required.";
    renderSettingsDetail();
    return;
  }
  const tags = String(root.querySelector("[data-memory-record-tags]").value || "").split(",").map(function(tag) {
    return tag.trim();
  }).filter(Boolean);
  try {
    await shellRequest("/memory", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        type: root.querySelector("[data-memory-record-type]").value || "user-preference",
        scope: root.querySelector("[data-memory-record-scope]").value || "project",
        source: "user",
        content,
        conversationId: shellState.conversationId || undefined,
        tags
      })
    });
    state.statusMessage = "Memory record added.";
    await initializeMemoryRecordSettings(true);
  } catch (error) {
    state.statusMessage = error.message || "Unable to add memory record.";
    renderSettingsDetail();
  }
}

async function archiveMemoryRecordFromSettings(memoryId) {
  if (!memoryId) {
    return;
  }
  const state = memoryRecordSettingsState();
  try {
    await shellRequest("/memory/" + encodeURIComponent(memoryId) + "/archive", { method: "POST" });
    state.statusMessage = "Memory record archived.";
    await initializeMemoryRecordSettings(true);
  } catch (error) {
    state.statusMessage = error.message || "Unable to archive memory record.";
    renderSettingsDetail();
  }
}

async function promoteMemoryCandidateFromSettings(candidateId) {
  if (!candidateId) {
    return;
  }
  const state = memoryRecordSettingsState();
  try {
    await shellRequest("/memory/candidates/" + encodeURIComponent(candidateId) + "/promote", { method: "POST" });
    state.statusMessage = "Memory candidate promoted.";
    await initializeMemoryRecordSettings(true);
  } catch (error) {
    state.statusMessage = error.message || "Unable to promote memory candidate.";
    renderSettingsDetail();
  }
}

async function rejectMemoryCandidateFromSettings(candidateId) {
  if (!candidateId) {
    return;
  }
  const state = memoryRecordSettingsState();
  try {
    await shellRequest("/memory/candidates/" + encodeURIComponent(candidateId) + "/reject", { method: "POST" });
    state.statusMessage = "Memory candidate rejected.";
    await initializeMemoryRecordSettings(true);
  } catch (error) {
    state.statusMessage = error.message || "Unable to reject memory candidate.";
    renderSettingsDetail();
  }
}

async function openPlannerArtifactFromMemorySettings(artifactId) {
  if (!artifactId) {
    return;
  }
  const state = memoryRecordSettingsState();
  try {
    const artifact = await shellRequest("/planner/artifacts/" + encodeURIComponent(artifactId));
    openEmptyInspectorPane(
      "Planner artifact",
      artifact.title || artifact.id || "Planner artifact",
      [artifact.source || "", artifact.accountId || "", artifact.receivedAt ? compactDateTime(artifact.receivedAt) : ""].filter(Boolean).join(" · "),
      renderArtifactContent((artifact.title || "planner-artifact") + ".json", "json", JSON.stringify(artifact, null, 2), "")
    );
  } catch (error) {
    state.statusMessage = error.message || "Unable to open Planner artifact.";
    renderSettingsDetail();
  }
}

function memoryRuleBlock(lines) {
  return lines.map(function(line) {
    return "- " + line;
  }).join("\\n");
}

function memoryRuleHint(text) {
  return text + " Format: one rule per line, each starting with '- '.";
}

function memoryBrowserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch (_error) {
    return "UTC";
  }
}

function memoryActiveDataDir() {
  const server = shellState.controlPlaneStatus && shellState.controlPlaneStatus.server ? shellState.controlPlaneStatus.server : {};
  return String(server.dataDir || ".").replace(/\\/+$/, "") || ".";
}

function memoryDefaultStoragePath(segment) {
  const base = memoryActiveDataDir();
  const root = base.endsWith("/.agent-harness") ? base : base + "/.agent-harness";
  return root + "/" + String(segment || "").replace(/^\\/+/, "");
}

function memoryStructuredRuleFields() {
  return [
    "memorySaveRules",
    "memoryExclusionRules",
    "dreamingPromotionRules"
  ];
}

function memoryStoragePathFields() {
  return [
    { name: "workspaceRunsPath", label: "Workspaces and runs" },
    { name: "assetStoragePath", label: "Assets" },
    { name: "projectStoragePath", label: "Projects" },
    { name: "uploadStoragePath", label: "Uploads" }
  ];
}

function memoryRequiredTextFields(draft) {
  const fields = [];
  if (String(draft.memoryStoreBackend || "").indexOf("sqlite") >= 0) {
    fields.push({ name: "sqlitePath", label: "SQLite database path" });
  }
  if (["qdrant", "lancedb", "sqlite-vector"].indexOf(String(draft.memoryStoreBackend || "")) >= 0) {
    fields.push({ name: "vectorCollection", label: "Vector collection" });
  }
  if (String(draft.embeddingProvider || "") === "ollama") {
    fields.push({ name: "embeddingModel", label: "Embedding model" });
  }
  memoryStoragePathFields().forEach(function(field) {
    fields.push(field);
  });
  return fields;
}

function validateMemoryStoragePaths(draft) {
  const errors = [];
  const seen = {};
  memoryStoragePathFields().forEach(function(field) {
    const value = String(draft[field.name] || "").trim();
    if (!value) {
      return;
    }
    if (!/^(\\/|~\\/|\\.\\.?\\/)/.test(value)) {
      errors.push(field.label + " must be an absolute path or start with ./, ../, or ~/.");
    }
    const normalized = value.replace(/\\/+$/, "");
    if (seen[normalized]) {
      errors.push(field.label + " must use a different path than " + seen[normalized] + ".");
    } else {
      seen[normalized] = field.label;
    }
  });
  return errors;
}

function memoryValidateRuleBlock(label, value) {
  if (typeof qaValidateStructuredRuleBlock === "function") {
    return qaValidateStructuredRuleBlock(label, value);
  }
  const lines = String(value || "").split(/\\r?\\n/).map(function(line) {
    return line.trim();
  }).filter(Boolean);
  if (!lines.length) {
    return label + " needs at least one rule.";
  }
  const badLine = lines.find(function(line) {
    return !/^-\\s+\\S.{7,}$/.test(line);
  });
  return badLine ? label + " has an invalid rule: " + badLine + ". Use '- ' followed by at least 8 characters." : "";
}

function validateMemorySettingsDraft(draft) {
  const errors = [];
  memoryRequiredTextFields(draft).forEach(function(field) {
    if (!String(draft[field.name] || "").trim()) {
      const storageField = memoryStoragePathFields().some(function(item) {
        return item.name === field.name;
      });
      errors.push(field.label + (storageField ? " storage path is required." : " is required for the selected memory backend."));
    }
  });
  validateMemoryStoragePaths(draft).forEach(function(error) {
    errors.push(error);
  });
  if (draft.dreamingEnabled) {
    const time = String(draft.dreamingRunTime || "").trim();
    const match = time.match(/^(\\d{2}):(\\d{2})$/);
    if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) {
      errors.push("Dreaming run time must be a valid 24-hour time, such as 02:30.");
    }
    if (!String(draft.dreamingTimezone || "").trim()) {
      errors.push("Dreaming timezone is required when dreaming is enabled.");
    }
    if (Number(draft.dreamingMaxSessionsPerRun) < 1) {
      errors.push("Max sessions per dreaming run must be at least 1.");
    }
    if (Number(draft.dreamingMinConversationAgeHours) < 1) {
      errors.push("Minimum conversation age must be at least 1 hour.");
    }
  }
  const labels = {
    memorySaveRules: "Memory save rules",
    memoryExclusionRules: "Memory exclusion rules",
    dreamingPromotionRules: "Dreaming promotion rules"
  };
  memoryStructuredRuleFields().forEach(function(name) {
    const error = memoryValidateRuleBlock(labels[name] || name, draft[name]);
    if (error) {
      errors.push(error);
    }
  });
  return errors;
}

function showMemorySettingsValidation(errors) {
  const form = document.querySelector(".memory-settings-form");
  if (!form) {
    renderSystemMessage(errors.join(" "));
    return;
  }
  const existing = form.querySelector(".memory-settings-validation");
  if (existing) {
    existing.remove();
  }
  Array.from(form.querySelectorAll(".invalid")).forEach(function(input) {
    input.classList.remove("invalid");
  });
  if (!errors.length) {
    return;
  }
  form.insertAdjacentHTML("afterbegin", "<section class='memory-settings-validation'><b>Fix memory settings before saving</b><ul>" + errors.map(function(error) {
    return "<li>" + escapeHtml(error) + "</li>";
  }).join("") + "</ul></section>");
  memoryStructuredRuleFields().forEach(function(name) {
    const input = form.elements[name];
    if (input && memoryValidateRuleBlock(name, input.value)) {
      input.classList.add("invalid");
    }
  });
  memoryRequiredTextFields(shellState.settings.draft || {}).forEach(function(field) {
    const input = form.elements[field.name];
    if (input && !String(input.value || "").trim()) {
      input.classList.add("invalid");
    }
  });
  ["dreamingRunTime", "dreamingTimezone", "dreamingMaxSessionsPerRun", "dreamingMinConversationAgeHours"].forEach(function(name) {
    const input = form.elements[name];
    if (input && errors.some(function(error) { return error.toLowerCase().indexOf(name.replace(/([A-Z])/g, " $1").toLowerCase().split(" ")[0]) >= 0; })) {
      input.classList.add("invalid");
    }
  });
}
`;
