export const SHELL_CAPABILITIES_SETTINGS_JS = `
async function initializeCapabilitySettings(force) {
  try {
    if (force || !shellState.settingsCatalogs.tools) {
      shellState.settingsCatalogs.tools = await shellRequest("/tools").catch(function() {
        return [];
      });
    }
    if (force || !shellState.settingsCatalogs.skills) {
      shellState.settingsCatalogs.skills = await shellRequest("/skills").catch(function() {
        return [];
      });
    }
    if (force || !shellState.settingsCatalogs.capabilities) {
      shellState.settingsCatalogs.capabilities = await shellRequest("/capabilities").catch(function() {
        return [];
      });
    }
    if (!shellState.settings.capabilities) {
      shellState.settings.capabilities = { activeTab: "tools", selectedIds: {}, search: "", filters: {} };
    }
    const tab = shellState.settings.capabilities.activeTab || "tools";
    const items = capabilitySettingsItems(tab);
    if (!shellState.settings.capabilities.selectedIds[tab] && items[0]) {
      shellState.settings.capabilities.selectedIds[tab] = capabilitySettingsItemId(items[0], tab);
    }
    renderSettingsDetail();
  } catch (error) {
    renderSystemMessage(error.message || "Unable to load capability catalogs.");
  }
}

function capabilitySettingsState() {
  if (!shellState.settings.capabilities) {
    shellState.settings.capabilities = { activeTab: "tools", selectedIds: {}, search: "", filters: {} };
  }
  if (!shellState.settings.capabilities.filters) {
    shellState.settings.capabilities.filters = {};
  }
  return shellState.settings.capabilities;
}

function capabilitySettingsSkillBuilderState() {
  const state = capabilitySettingsState();
  if (!state.skillBuilder) {
    state.skillBuilder = { open: false, validation: null, busy: false };
  }
  return state.skillBuilder;
}

function capabilitiesSettingsHtml() {
  const state = capabilitySettingsState();
  const tab = state.activeTab || "tools";
  const allItems = capabilitySettingsItems(tab);
  const filters = capabilitySettingsFilters(tab);
  const items = capabilitySettingsFilteredItems(allItems, state.search || "", tab, filters);
  const selectedId = capabilitySettingsResolveSelectedId(items, state.selectedIds[tab], tab);
  state.selectedIds[tab] = selectedId;
  const selected = items.find(function(item) {
    return capabilitySettingsItemId(item, tab) === selectedId;
  }) || items[0] || null;
  return "<div class='capability-settings'>" +
    "<section class='capability-settings-toolbar'>" +
      "<div class='capability-settings-tabs'>" +
        capabilitySettingsTabButton("tools", "Tools", "fa-solid fa-screwdriver-wrench", capabilitySettingsItems("tools").length) +
        capabilitySettingsTabButton("skills", "Skills", "fa-solid fa-layer-group", capabilitySettingsItems("skills").length) +
        capabilitySettingsTabButton("capabilities", "Inventory", "fa-solid fa-database", capabilitySettingsItems("capabilities").length) +
      "</div>" +
      "<div class='capability-settings-actions'>" +
        (tab === "skills" ? "<button class='settings-secondary-button' type='button' data-skill-builder-open='new'><i class='fa-solid fa-plus' aria-hidden='true'></i> New skill</button>" : "") +
        "<button class='settings-secondary-button' type='button' data-capability-refresh><i class='fa-solid fa-rotate' aria-hidden='true'></i> Refresh</button>" +
      "</div>" +
    "</section>" +
    capabilitySettingsContextHtml(tab) +
    capabilitySettingsSkillBuilderHtml(tab) +
    "<section class='capability-settings-layout'>" +
      "<aside class='capability-settings-list'>" +
        capabilitySettingsListControlsHtml(allItems, items, selectedId, tab, filters, state.search || "") +
        "<div class='capability-settings-list-results'>" + capabilitySettingsListHtml(items, selectedId, tab) + "</div>" +
      "</aside>" +
      "<article class='capability-settings-detail'>" + capabilitySettingsDetailHtml(selected, tab) + "</article>" +
    "</section>" +
  "</div>";
}

function capabilitySettingsContextHtml(tab) {
  const text = tab === "tools"
    ? "Tools are executable actions grouped by their namespace, such as agent, browser, repo, Gmail, and artifacts."
    : tab === "skills"
      ? "Skills are broader work packages that combine tools, prompting behavior, artifacts, and risk boundaries."
      : "Inventory is the normalized backend capability view used for diagnostics and policy checks.";
  return "<p class='capability-settings-context'>" + escapeHtml(text) + "</p>";
}

function capabilitySettingsTabButton(id, label, icon, count) {
  const active = capabilitySettingsState().activeTab === id;
  return "<button class='" + (active ? "active" : "") + "' type='button' data-capability-tab='" + escapeAttr(id) + "'>" +
    "<i class='" + escapeAttr(icon) + "' aria-hidden='true'></i><span>" + escapeHtml(label) + "</span><em>" + escapeHtml(String(count)) + "</em>" +
  "</button>";
}

function capabilitySettingsItems(tab) {
  if (tab === "skills") {
    return Array.isArray(shellState.settingsCatalogs.skills) ? shellState.settingsCatalogs.skills : [];
  }
  if (tab === "capabilities") {
    return Array.isArray(shellState.settingsCatalogs.capabilities) ? shellState.settingsCatalogs.capabilities : [];
  }
  return Array.isArray(shellState.settingsCatalogs.tools) ? shellState.settingsCatalogs.tools : [];
}

function capabilitySettingsFilters(tab) {
  const state = capabilitySettingsState();
  if (!state.filters[tab]) {
    state.filters[tab] = {};
  }
  return state.filters[tab];
}

function capabilitySettingsFilteredItems(items, search, tab, filters) {
  const query = String(search || "").trim().toLowerCase();
  const activeFilters = filters || {};
  return items.filter(function(item) {
    if (query && capabilitySettingsSearchText(item, tab).toLowerCase().indexOf(query) < 0) {
      return false;
    }
    return Object.keys(activeFilters).every(function(key) {
      const selected = String(activeFilters[key] || "");
      return !selected || capabilitySettingsFilterValue(item, tab, key) === selected;
    });
  });
}

function capabilitySettingsResolveSelectedId(items, selectedId, tab) {
  const current = String(selectedId || "");
  if (current && items.some(function(item) { return capabilitySettingsItemId(item, tab) === current; })) {
    return current;
  }
  return items[0] ? capabilitySettingsItemId(items[0], tab) : "";
}

function capabilitySettingsListControlsHtml(allItems, items, selectedId, tab, filters, search) {
  const filterConfigs = capabilitySettingsFilterConfigs(allItems, tab);
  return "<div class='capability-settings-list-tools'>" +
    "<label class='capability-settings-search'><i class='fa-solid fa-magnifying-glass' aria-hidden='true'></i><input data-capability-search value='" + escapeAttr(search || "") + "' placeholder='Search " + escapeAttr(capabilitySettingsTabLabel(tab)) + "...'></label>" +
    "<div class='capability-settings-filters'>" +
      filterConfigs.map(function(config) {
        return capabilitySettingsFilterSelectHtml(config, filters[config.key] || "");
      }).join("") +
      "<button class='capability-settings-filter-reset' type='button' data-capability-filter-reset title='Clear search and filters'><i class='fa-solid fa-filter-circle-xmark' aria-hidden='true'></i></button>" +
    "</div>" +
    "<p class='capability-settings-count' data-capability-result-count>" + capabilitySettingsResultCountText(items.length, allItems.length, selectedId) + "</p>" +
  "</div>";
}

function capabilitySettingsTabLabel(tab) {
  if (tab === "skills") return "skills";
  if (tab === "capabilities") return "inventory";
  return "tools";
}

function capabilitySettingsFilterConfigs(items, tab) {
  const configs = [
    {
      key: "group",
      label: "Group",
      allLabel: "All groups",
      options: capabilitySettingsGroupedItems(items, tab).map(function(group) {
        return { value: group.id, label: group.label };
      })
    }
  ];
  const typeOptions = capabilitySettingsUniqueFilterOptions(items, tab, "type");
  if (typeOptions.length > 1) {
    configs.push({
      key: "type",
      label: tab === "tools" ? "Action" : tab === "skills" ? "Risk" : "Kind",
      allLabel: tab === "tools" ? "All actions" : tab === "skills" ? "All risk" : "All kinds",
      options: typeOptions
    });
  }
  const sourceOptions = capabilitySettingsUniqueFilterOptions(items, tab, "source");
  if (sourceOptions.length > 1) {
    configs.push({
      key: "source",
      label: tab === "capabilities" ? "State" : "Source",
      allLabel: tab === "capabilities" ? "All states" : "All sources",
      options: sourceOptions
    });
  }
  return configs;
}

function capabilitySettingsUniqueFilterOptions(items, tab, key) {
  const seen = new Map();
  items.forEach(function(item) {
    const value = capabilitySettingsFilterValue(item, tab, key);
    if (!value || seen.has(value)) {
      return;
    }
    seen.set(value, capabilitySettingsFilterLabel(value, tab, key));
  });
  return Array.from(seen.entries()).map(function(entry) {
    return { value: entry[0], label: entry[1] };
  }).sort(function(a, b) {
    return a.label.localeCompare(b.label);
  });
}

function capabilitySettingsFilterValue(item, tab, key) {
  if (key === "group") {
    return capabilitySettingsGroupForItem(item, tab).id;
  }
  if (key === "type") {
    if (tab === "tools") return String(item.actionType || "tool");
    if (tab === "skills") return String(item.risk && item.risk.level ? item.risk.level : "normal");
    return String(item.kind || "capability");
  }
  if (key === "source") {
    return String(item.state || item.source || item.owner || "");
  }
  return "";
}

function capabilitySettingsFilterLabel(value, tab, key) {
  if (key === "type" && tab === "tools") {
    return capabilitySettingsFriendlyName(value);
  }
  return titleCase(String(value || "").replace(/[_-]+/g, " "));
}

function capabilitySettingsFilterSelectHtml(config, selected) {
  return "<label class='capability-settings-filter'><span>" + escapeHtml(config.label) + "</span><select data-capability-filter='" + escapeAttr(config.key) + "'>" +
    "<option value=''>" + escapeHtml(config.allLabel) + "</option>" +
    config.options.map(function(option) {
      return "<option value='" + escapeAttr(option.value) + "'" + (option.value === selected ? " selected" : "") + ">" + escapeHtml(option.label) + "</option>";
    }).join("") +
  "</select></label>";
}

function capabilitySettingsResultCountText(visible, total, selectedId) {
  const base = "Showing " + String(visible) + " of " + String(total);
  return selectedId ? base : base + " · no selection";
}

function capabilitySettingsSearchText(item, tab) {
  if (!item) {
    return "";
  }
  return [
    capabilitySettingsItemId(item, tab),
    item.name,
    item.id,
    item.description,
    item.actionType,
    item.kind,
    item.source,
    item.state,
    item.owner,
    item.promptProfile,
    Array.isArray(item.operatingRules) ? item.operatingRules.join(" ") : "",
    item.metadata && Array.isArray(item.metadata.operatingRules) ? item.metadata.operatingRules.join(" ") : "",
    Array.isArray(item.requiredAllowlist) ? item.requiredAllowlist.join(" ") : "",
    Array.isArray(item.toolAllowlist) ? item.toolAllowlist.join(" ") : "",
    Array.isArray(item.tools) ? item.tools.join(" ") : "",
    Array.isArray(item.policyClasses) ? item.policyClasses.join(" ") : ""
  ].filter(Boolean).join(" ");
}

function capabilitySettingsListHtml(items, selectedId, tab) {
  if (!items.length) {
    return "<div class='capability-settings-empty'><i class='fa-regular fa-folder-open' aria-hidden='true'></i><div><b>No matching records</b><p>Clear search or refresh the catalog.</p></div></div>";
  }
  return "<div class='capability-settings-list-inner'>" + capabilitySettingsGroupedItems(items, tab).map(function(group) {
    return "<section class='capability-settings-group'>" +
      "<header><span>" + escapeHtml(group.label) + "</span><em>" + escapeHtml(String(group.items.length)) + "</em></header>" +
      group.items.map(function(item) {
        return capabilitySettingsListItemHtml(item, selectedId, tab);
      }).join("") +
    "</section>";
  }).join("") + "</div>";
}

function capabilitySettingsGroupedItems(items, tab) {
  const groups = new Map();
  items.forEach(function(item) {
    const group = capabilitySettingsGroupForItem(item, tab);
    if (!groups.has(group.id)) {
      groups.set(group.id, { id: group.id, label: group.label, sort: group.sort, items: [] });
    }
    groups.get(group.id).items.push(item);
  });
  return Array.from(groups.values()).sort(function(a, b) {
    return a.sort === b.sort ? a.label.localeCompare(b.label) : a.sort - b.sort;
  });
}

function capabilitySettingsGroupForItem(item, tab) {
  if (tab === "skills") {
    return capabilitySettingsSkillGroup(item);
  }
  if (tab === "capabilities") {
    return capabilitySettingsInventoryGroup(item);
  }
  return capabilitySettingsToolGroup(item);
}

function capabilitySettingsToolGroup(item) {
  const id = String(item.id || item.name || "");
  const prefix = id.indexOf(".") >= 0 ? id.split(".")[0] : id.indexOf(":") >= 0 ? id.split(":")[0] : "other";
  const labels = {
    agent: ["agent", "Agent orchestration", 10],
    artifact: ["artifact", "Artifacts", 20],
    browser: ["browser", "Browser and visual QA", 30],
    citation: ["citation", "Citations", 40],
    code: ["code", "Code utilities", 50],
    coordinator: ["coordinator", "Coordinator handoff", 60],
    data: ["data", "Data transforms", 70],
    email: ["email", "Email processing", 80],
    flow: ["flow", "Flow control", 90],
    form: ["form", "Forms", 95],
    git: ["git", "Git and repository", 100],
    gmail: ["gmail", "Gmail", 110],
    http: ["http", "HTTP and webhooks", 120],
    knowledge: ["knowledge", "Knowledge store", 130],
    market: ["market", "Market data", 140],
    memory: ["memory", "Memory", 150],
    notify: ["notify", "Notifications", 160],
    repo: ["repo", "Repository", 170],
    run: ["run", "Runs and jobs", 180],
    store: ["store", "Storage", 190],
    trigger: ["trigger", "Triggers", 195],
    url: ["url", "URL utilities", 198],
    verifier: ["verifier", "Verification", 200],
    web: ["web", "Web research", 210],
    webhook: ["webhook", "Webhooks", 220]
  };
  const match = labels[prefix] || [prefix || "other", titleCase(prefix || "other"), 900];
  return { id: match[0], label: match[1], sort: match[2] };
}

function capabilitySettingsSkillGroup(item) {
  const id = String(item.id || item.name || "");
  if (id.indexOf("research") >= 0) {
    return { id: "research", label: "Research", sort: 20 };
  }
  if (id.indexOf("dashboard") >= 0 || id.indexOf("browser") >= 0 || id.indexOf("qa") >= 0 || id.indexOf("triage") >= 0) {
    return { id: "qa", label: "QA and diagnostics", sort: 30 };
  }
  if (id.indexOf("provider") >= 0 || id.indexOf("automation") >= 0) {
    return { id: "operations", label: "Operations", sort: 40 };
  }
  if (id.indexOf("repo") >= 0 || id.indexOf("code") >= 0 || id.indexOf("editing") >= 0) {
    return { id: "repo", label: "Repository work", sort: 10 };
  }
  return { id: "general", label: "General skills", sort: 90 };
}

function capabilitySettingsInventoryGroup(item) {
  const kind = String(item.kind || "capability");
  if (kind === "tool") return { id: "tool", label: "Tool records", sort: 10 };
  if (kind === "skill") return { id: "skill", label: "Skill records", sort: 20 };
  if (kind === "workflow-template") return { id: "workflow", label: "Workflow templates", sort: 30 };
  return { id: kind, label: titleCase(kind), sort: 90 };
}

function capabilitySettingsListItemHtml(item, selectedId, tab) {
  const id = capabilitySettingsItemId(item, tab);
  const selected = id === selectedId;
  const title = capabilitySettingsTitle(item, tab);
  const description = item.description || capabilitySettingsSubtitle(item, tab);
  const meta = capabilitySettingsMeta(item, tab).join(" · ");
  const badges = capabilitySettingsListBadges(item, tab);
  return "<button class='capability-settings-item" + (selected ? " active" : "") + "' type='button' data-capability-select='" + escapeAttr(id) + "'>" +
    "<span class='capability-settings-icon'><i class='" + escapeAttr(capabilitySettingsIcon(item, tab)) + "' aria-hidden='true'></i></span>" +
    "<span class='capability-settings-copy'><b>" + escapeHtml(title) + "</b><small>" + escapeHtml(description || "No description") + "</small><em>" + escapeHtml(meta) + "</em>" + (badges.length ? "<span class='capability-settings-badges'>" + badges.map(function(badge) { return "<span>" + escapeHtml(badge) + "</span>"; }).join("") + "</span>" : "") + "</span>" +
  "</button>";
}

function capabilitySettingsListBadges(item, tab) {
  if (tab === "tools") {
    return [item.actionType, String((item.requiredAllowlist || []).length) + " tokens"].filter(Boolean);
  }
  if (tab === "skills") {
    return [
      item.promptProfile ? "prompt: " + item.promptProfile : "",
      item.risk && item.risk.level ? item.risk.level + " risk" : "",
      String((item.tools || []).length) + " tools"
    ].filter(Boolean);
  }
  return [item.kind, item.state, item.requiresReview ? "review" : ""].filter(Boolean);
}

function capabilitySettingsDetailHtml(item, tab) {
  if (!item) {
    return "<div class='capability-settings-empty detail'><i class='fa-regular fa-folder-open' aria-hidden='true'></i><div><b>Select a record</b><p>Choose a tool, skill, or capability from the list.</p></div></div>";
  }
  const title = capabilitySettingsTitle(item, tab);
  const actions = tab === "skills"
    ? "<div class='capability-detail-actions'><button class='settings-secondary-button' type='button' data-skill-builder-open='" + escapeAttr(capabilitySettingsItemId(item, tab)) + "'><i class='fa-solid fa-pen-to-square' aria-hidden='true'></i> Edit skill</button></div>"
    : "";
  return "<div class='capability-detail-body'>" +
    "<header class='capability-detail-head'>" +
      "<span class='capability-settings-icon large'><i class='" + escapeAttr(capabilitySettingsIcon(item, tab)) + "' aria-hidden='true'></i></span>" +
      "<div><p>" + escapeHtml(capabilitySettingsKindLabel(item, tab)) + "</p><h4>" + escapeHtml(title) + "</h4><span>" + escapeHtml(item.description || capabilitySettingsSubtitle(item, tab) || "") + "</span></div>" +
      actions +
    "</header>" +
    "<div class='capability-detail-metrics'>" + capabilitySettingsMetricHtml("State", item.state || "registered") + capabilitySettingsMetricHtml("Source", item.source || item.owner || "registry") + capabilitySettingsMetricHtml("Risk", capabilitySettingsRiskLabel(item, tab)) + "</div>" +
    capabilitySettingsTokenSection("Tool tokens", capabilitySettingsToolTokens(item, tab)) +
    capabilitySettingsTokenSection("Policy classes", capabilitySettingsPolicyClasses(item, tab)) +
    capabilitySettingsTokenSection("Required inputs", capabilitySettingsRequiredInputs(item, tab)) +
    capabilitySettingsTokenSection("Artifacts", Array.isArray(item.artifacts) ? item.artifacts : item.metadata && Array.isArray(item.metadata.artifacts) ? item.metadata.artifacts : []) +
    capabilitySettingsTokenSection("Operating rules", capabilitySettingsOperatingRules(item, tab)) +
    capabilitySettingsReachabilitySection(item, tab) +
    capabilitySettingsNotesSection(item, tab) +
  "</div>";
}

function capabilitySettingsSkillBuilderHtml(tab) {
  const state = capabilitySettingsSkillBuilderState();
  if (tab !== "skills" || !state.open) {
    return "";
  }
  const draft = state.draft || capabilitySettingsDefaultSkillDraft();
  const validation = state.validation;
  const editing = state.mode === "edit";
  return "<section class='skill-builder-panel' role='dialog' aria-modal='true' aria-label='" + escapeAttr(editing ? "Edit skill" : "Create skill") + "'>" +
    "<form data-skill-builder-form>" +
      "<header class='skill-builder-head'>" +
        "<div><p>Skill builder</p><h4>" + escapeHtml(editing ? "Edit agent skill" : "Create an agent skill") + "</h4><span>Start with a purpose, pick tools, and add a few concrete rules. Advanced fields can stay on defaults.</span></div>" +
        "<button class='settings-secondary-button' type='button' data-skill-builder-cancel><i class='fa-solid fa-xmark' aria-hidden='true'></i> Close</button>" +
      "</header>" +
      (validation ? skillBuilderValidationHtml(validation) : "") +
      "<div class='agent-settings-field-grid'>" +
        settingsFieldHtml("Skill ID", editing ? "Manifest ID. Create a new skill if you need a different ID." : "Lowercase ID used in profiles and prompts.", "<input name='id' value='" + escapeAttr(draft.id || "") + "' placeholder='browser-release-qa'" + (editing ? " readonly" : "") + ">") +
        settingsFieldHtml("Prompt profile", "How firmly this skill should steer the agent.", "<select name='promptProfile'>" + simpleOptionsHtml(["balanced", "critic", "force"], draft.promptProfile || "force") + "</select>") +
        settingsFieldHtml("Description", "One sentence describing when the skill should be used.", "<textarea name='description' rows='3' placeholder='Run browser QA before release handoff.'>" + escapeHtml(draft.description || "") + "</textarea>", "wide") +
        checklistFieldHtml("Tools", "Capabilities this skill expects; profile allowlists still enforce access.", "tools", capabilitySettingsSkillToolOptions(), draft.tools || [], "wide") +
        checklistFieldHtml("Policy classes", "Risk boundaries for this skill.", "policyClasses", policyClassOptions(), draft.risk && draft.risk.policyClasses ? draft.risk.policyClasses : ["read-only"]) +
        settingsFieldHtml("Risk", "Default risk shown to operators.", "<select name='riskLevel'>" + simpleOptionsHtml(["low", "medium", "high", "critical"], draft.risk && draft.risk.level || "low") + "</select>") +
        settingsFieldHtml("Operating rules", "One rule per line. Keep these concrete.", "<textarea name='operatingRules' rows='5' placeholder='Start with available evidence.&#10;Keep findings actionable.'>" + escapeHtml((draft.operatingRules || []).join("\\n")) + "</textarea>", "wide") +
        settingsFieldHtml("Artifacts", "Optional expected outputs, one per line.", "<textarea name='artifacts' rows='3' placeholder='analysis/report.md'>" + escapeHtml((draft.artifacts || []).join("\\n")) + "</textarea>", "wide") +
      "</div>" +
      "<details class='skill-builder-advanced'><summary>Advanced options</summary>" +
        "<div class='agent-settings-field-grid'>" +
          settingsFieldHtml("Version", "Semantic version for this skill.", "<input name='version' value='" + escapeAttr(draft.version || "1.0.0") + "'>") +
          settingsFieldHtml("Owner", "Optional team or user owner.", "<input name='owner' value='" + escapeAttr(draft.owner || "") + "'>") +
          settingsFieldHtml("Required inputs", "One input key per line.", "<textarea name='requiredInputs' rows='3'>" + escapeHtml((draft.requiredInputs || ["goal"]).join("\\n")) + "</textarea>") +
          settingsFieldHtml("Smoke description", "How to test this skill after import.", "<textarea name='smokeDescription' rows='3'>" + escapeHtml(draft.smoke && draft.smoke.description || "Preview this skill against a sample task before attaching it to production profiles.") + "</textarea>") +
          settingsFieldHtml("Examples", "Optional examples, one per line.", "<textarea name='examples' rows='3'>" + escapeHtml((draft.examples || []).join("\\n")) + "</textarea>", "wide") +
          settingsFieldHtml("Failure modes", "Optional failure modes, one per line.", "<textarea name='failureModes' rows='3'>" + escapeHtml((draft.failureModes || []).join("\\n")) + "</textarea>", "wide") +
          settingsFieldHtml("Import JSON", "Paste a skill manifest to prefill this form.", "<textarea name='importJson' rows='6' placeholder='{&quot;id&quot;:&quot;my-skill&quot;,...}'></textarea><button class='settings-secondary-button' type='button' data-skill-builder-load-json><i class='fa-solid fa-file-import' aria-hidden='true'></i> Load JSON</button>", "wide") +
        "</div>" +
      "</details>" +
      "<div class='agent-settings-editor-actions'>" +
        "<button class='settings-secondary-button' type='button' data-skill-builder-validate><i class='fa-solid fa-check' aria-hidden='true'></i> Validate</button>" +
        "<button class='settings-save-button' type='button' data-skill-builder-import><i class='fa-solid " + (editing ? "fa-floppy-disk" : "fa-download") + "' aria-hidden='true'></i> " + escapeHtml(editing ? "Save skill" : "Import skill") + "</button>" +
      "</div>" +
    "</form>" +
  "</section>";
}

function capabilitySettingsDefaultSkillDraft() {
  return {
    id: "",
    version: "1.0.0",
    description: "",
    tools: [],
    promptProfile: "force",
    artifacts: [],
    requiredInputs: ["goal"],
    operatingRules: [],
    examples: [],
    failureModes: [],
    lifecycle: { defaultState: "enabled", requiresReview: false, reviewStatus: "not-required", notes: [] },
    risk: { level: "low", policyClasses: ["read-only"], externalSideEffects: false, requiresHumanReview: false },
    smoke: { description: "Preview this skill against a sample task before attaching it to production profiles." }
  };
}

function capabilitySettingsSkillToolOptions() {
  return capabilitySettingsItems("tools").map(function(tool) {
    return {
      value: tool.id,
      label: capabilitySettingsFriendlyName(tool.id || tool.name || ""),
      description: [tool.actionType || "tool", Array.isArray(tool.requiredAllowlist) ? tool.requiredAllowlist.join(", ") : ""].filter(Boolean).join(" · ")
    };
  }).sort(function(left, right) {
    return left.label.localeCompare(right.label);
  });
}

function skillBuilderValidationHtml(validation) {
  const valid = validation && validation.valid;
  const messages = [];
  if (validation && Array.isArray(validation.errors)) {
    validation.errors.forEach(function(error) {
      messages.push((error.path ? error.path + ": " : "") + error.message);
    });
  }
  if (validation && Array.isArray(validation.warnings)) {
    validation.warnings.forEach(function(warning) {
      messages.push(warning);
    });
  }
  return "<div class='agent-settings-usage-note " + (valid ? "active" : "warning") + "'><i class='fa-solid " + (valid ? "fa-circle-check" : "fa-triangle-exclamation") + "' aria-hidden='true'></i><span><b>" + escapeHtml(valid ? "Skill is valid" : "Skill needs attention") + "</b><small>" + escapeHtml(messages.join(" · ") || "Ready to import.") + "</small></span></div>";
}

function openSkillBuilder(skillId) {
  const state = capabilitySettingsSkillBuilderState();
  state.open = true;
  state.validation = null;
  const id = String(skillId || "");
  if (id && id !== "new") {
    const skill = capabilitySettingsItems("skills").find(function(item) {
      return capabilitySettingsItemId(item, "skills") === id;
    });
    state.mode = "edit";
    state.originalId = id;
    state.draft = skill ? capabilitySettingsSkillDraftFromManifest(skill) : capabilitySettingsDefaultSkillDraft();
  } else {
    state.mode = "new";
    state.originalId = "";
    state.draft = capabilitySettingsDefaultSkillDraft();
  }
  setCapabilitySettingsTab("skills");
}

function closeSkillBuilder() {
  const state = capabilitySettingsSkillBuilderState();
  state.open = false;
  state.mode = "new";
  state.originalId = "";
  state.validation = null;
  renderSettingsDetail();
}

function capabilitySettingsSkillDraftFromManifest(skill) {
  const draft = Object.assign(capabilitySettingsDefaultSkillDraft(), JSON.parse(JSON.stringify(skill || {})));
  draft.risk = Object.assign({ level: "low", policyClasses: ["read-only"], externalSideEffects: false, requiresHumanReview: false }, draft.risk || {});
  draft.lifecycle = Object.assign({ defaultState: "enabled", requiresReview: false, reviewStatus: "not-required", notes: [] }, draft.lifecycle || {});
  draft.smoke = Object.assign({ description: "Preview this skill against a sample task before attaching it to production profiles." }, draft.smoke || {});
  return draft;
}

function readSkillBuilderManifest() {
  const form = document.querySelector("[data-skill-builder-form]");
  if (!form) {
    return capabilitySettingsDefaultSkillDraft();
  }
  const data = new FormData(form);
  return {
    id: String(data.get("id") || "").trim(),
    version: String(data.get("version") || "1.0.0").trim(),
    description: String(data.get("description") || "").trim(),
    tools: selectedValues(form, "tools"),
    promptProfile: String(data.get("promptProfile") || "force"),
    artifacts: skillBuilderLines(data.get("artifacts")),
    owner: optionalValue(data.get("owner")),
    requiredInputs: skillBuilderLines(data.get("requiredInputs")),
    operatingRules: skillBuilderLines(data.get("operatingRules")),
    examples: skillBuilderLines(data.get("examples")),
    failureModes: skillBuilderLines(data.get("failureModes")),
    lifecycle: { defaultState: "enabled", requiresReview: false, reviewStatus: "not-required", notes: [] },
    risk: {
      level: String(data.get("riskLevel") || "low"),
      policyClasses: selectedValues(form, "policyClasses"),
      externalSideEffects: false,
      requiresHumanReview: false
    },
    smoke: { description: String(data.get("smokeDescription") || "").trim() }
  };
}

function skillBuilderLines(value) {
  return String(value || "").split(/\\r?\\n/).map(function(line) {
    return line.trim();
  }).filter(Boolean);
}

async function validateSkillBuilderFromSettings() {
  const state = capabilitySettingsSkillBuilderState();
  state.draft = readSkillBuilderManifest();
  state.validation = await shellRequest("/skills/validate", {
    method: "POST",
    body: JSON.stringify({ manifest: state.draft })
  }).catch(function(error) {
    return { valid: false, errors: [{ path: "request", message: error.message || "Validation failed" }], warnings: [], diagnostics: {} };
  });
  renderSettingsDetail();
}

async function importSkillBuilderFromSettings() {
  const state = capabilitySettingsSkillBuilderState();
  state.draft = readSkillBuilderManifest();
  const result = await shellRequest("/skills/import", {
    method: "POST",
    body: JSON.stringify({ manifest: state.draft, overwrite: state.mode === "edit" })
  }).catch(function(error) {
    state.validation = { valid: false, errors: [{ path: "import", message: error.message || "Import failed" }], warnings: [], diagnostics: {} };
    renderSettingsDetail();
    return null;
  });
  if (!result) {
    return;
  }
  const wasEditing = state.mode === "edit";
  shellState.settingsCatalogs.skills = await shellRequest("/skills").catch(function() { return []; });
  shellState.settingsCatalogs.capabilities = await shellRequest("/capabilities").catch(function() { return []; });
  state.open = false;
  state.validation = null;
  state.mode = "new";
  state.originalId = "";
  state.draft = capabilitySettingsDefaultSkillDraft();
  if (result.skill && result.skill.id) {
    capabilitySettingsState().selectedIds.skills = result.skill.id;
  }
  renderSettingsDetail();
  renderSystemMessage((wasEditing ? "Skill saved: " : "Skill imported: ") + (result.skill && result.skill.id ? result.skill.id : "new skill"));
}

function loadSkillBuilderJson() {
  const form = document.querySelector("[data-skill-builder-form]");
  const textarea = form ? form.querySelector("textarea[name='importJson']") : null;
  if (!textarea || !textarea.value.trim()) {
    return;
  }
  try {
    const parsed = JSON.parse(textarea.value);
    const builderState = capabilitySettingsSkillBuilderState();
    builderState.draft = capabilitySettingsSkillDraftFromManifest(parsed);
    if (builderState.mode === "edit" && builderState.originalId) {
      builderState.draft.id = builderState.originalId;
    }
    builderState.mode = builderState.mode === "edit" ? "edit" : "new";
    capabilitySettingsSkillBuilderState().validation = null;
    renderSettingsDetail();
  } catch (error) {
    capabilitySettingsSkillBuilderState().validation = { valid: false, errors: [{ path: "importJson", message: error.message || "Invalid JSON" }], warnings: [], diagnostics: {} };
    renderSettingsDetail();
  }
}

function capabilitySettingsMetricHtml(label, value) {
  return "<span><small>" + escapeHtml(label) + "</small><b>" + escapeHtml(value || "none") + "</b></span>";
}

function capabilitySettingsTokenSection(title, values) {
  const items = Array.from(new Set((values || []).filter(Boolean)));
  return "<section class='capability-detail-section'><h5>" + escapeHtml(title) + "</h5>" +
    (items.length ? "<div class='capability-token-list'>" + items.map(function(value) {
      return "<span>" + escapeHtml(value) + "</span>";
    }).join("") + "</div>" : "<p>No records.</p>") +
  "</section>";
}

function capabilitySettingsNotesSection(item, tab) {
  const notes = [];
  if (item.lifecycle && item.lifecycle.notes) {
    notes.push.apply(notes, item.lifecycle.notes);
  }
  if (Array.isArray(item.reviewNotes)) {
    notes.push.apply(notes, item.reviewNotes);
  }
  if (item.smoke && item.smoke.description) {
    notes.push(item.smoke.description);
  }
  if (item.smokeStatus) {
    notes.push("Smoke status: " + item.smokeStatus);
  }
  if (item.isolationBoundary) {
    notes.push("Isolation boundary: " + item.isolationBoundary);
  }
  return "<section class='capability-detail-section'><h5>Notes</h5>" +
    (notes.length ? "<ul>" + notes.map(function(note) { return "<li>" + escapeHtml(note) + "</li>"; }).join("") + "</ul>" : "<p>No notes.</p>") +
  "</section>";
}

function capabilitySettingsReachabilitySection(item, tab) {
  const diagnostics = capabilitySettingsCompatibilityDiagnostics(item, tab);
  if (!diagnostics) {
    return "";
  }
  const requiredTokens = Array.isArray(diagnostics.requiredToolTokens) ? diagnostics.requiredToolTokens : [];
  const compatible = Array.isArray(diagnostics.compatibleProfileIds) ? diagnostics.compatibleProfileIds : [];
  const incompatible = Array.isArray(diagnostics.incompatibleProfileIds) ? diagnostics.incompatibleProfileIds : [];
  const rows = Array.isArray(diagnostics.profileDiagnostics) ? diagnostics.profileDiagnostics : [];
  return "<section class='capability-detail-section capability-reachability-section'><h5>Profile reachability</h5>" +
    "<div class='capability-detail-metrics compact'>" +
      capabilitySettingsMetricHtml("Compatible profiles", String(compatible.length)) +
      capabilitySettingsMetricHtml("Warnings", String(incompatible.length)) +
      capabilitySettingsMetricHtml("Required tokens", String(requiredTokens.length)) +
    "</div>" +
    (requiredTokens.length ? "<div class='capability-token-list'>" + requiredTokens.map(function(token) { return "<span>" + escapeHtml(token) + "</span>"; }).join("") + "</div>" : "<p>No tool token requirements.</p>") +
    (rows.length ? "<ul>" + rows.map(function(row) {
      const missing = Array.isArray(row.missingToolTokens) && row.missingToolTokens.length ? " missing " + row.missingToolTokens.join(", ") : "";
      return "<li><b>" + escapeHtml(row.profileId || "profile") + "</b>: " + escapeHtml(row.status || "unknown") + escapeHtml(missing) + "</li>";
    }).join("") + "</ul>" : "<p>No profiles currently select this skill.</p>") +
  "</section>";
}

function capabilitySettingsCompatibilityDiagnostics(item, tab) {
  if (!item) {
    return null;
  }
  if (item.metadata && item.metadata.compatibilityDiagnostics) {
    return item.metadata.compatibilityDiagnostics;
  }
  if (tab === "skills" && item.id) {
    const capability = capabilitySettingsItems("capabilities").find(function(candidate) {
      return candidate && candidate.id === "skill:" + item.id;
    });
    return capability && capability.metadata ? capability.metadata.compatibilityDiagnostics : null;
  }
  return null;
}

function capabilitySettingsItemId(item, tab) {
  return String(item && item.id ? item.id : item && item.name ? item.name : tab);
}

function capabilitySettingsTitle(item, tab) {
  const raw = String(item.name || item.id || tab);
  if (tab === "tools") {
    return capabilitySettingsFriendlyName(raw);
  }
  if (tab === "skills") {
    return capabilitySettingsFriendlyName(raw);
  }
  if (tab === "capabilities" && item.kind === "tool") {
    return capabilitySettingsFriendlyName(raw.replace(/^tool:/, ""));
  }
  if (tab === "capabilities" && item.kind === "skill") {
    return capabilitySettingsFriendlyName(raw.replace(/^skill:/, ""));
  }
  return capabilitySettingsFriendlyName(raw.replace(/^[a-z-]+:/, ""));
}

function capabilitySettingsFriendlyName(value) {
  const text = String(value || "")
    .replace(/^[^.]+\\./, "")
    .replace(/[_-]+/g, " ")
    .trim();
  return titleCase(text || value);
}

function capabilitySettingsSubtitle(item, tab) {
  if (tab === "tools") {
    return item.actionType || "registered tool";
  }
  if (tab === "skills") {
    return item.promptProfile ? "Prompt profile: " + item.promptProfile : "installed skill";
  }
  return [item.kind, item.state].filter(Boolean).join(" · ");
}

function capabilitySettingsMeta(item, tab) {
  if (tab === "tools") {
    return [item.actionType || "tool", String((item.requiredAllowlist || []).length) + " tokens"];
  }
  if (tab === "skills") {
    return [item.owner || "skill", item.risk && item.risk.level ? item.risk.level + " risk" : "", String((item.tools || []).length) + " tools"].filter(Boolean);
  }
  return [item.kind || "capability", item.state || "state unknown", item.requiresReview ? "review required" : "no review"].filter(Boolean);
}

function capabilitySettingsKindLabel(item, tab) {
  if (tab === "tools") return "Tool registry";
  if (tab === "skills") return "Skill manifest";
  return titleCase(item.kind || "capability") + " capability";
}

function capabilitySettingsIcon(item, tab) {
  const text = [item.id, item.name, item.actionType, item.kind].filter(Boolean).join(" ");
  if (tab === "skills" && text.indexOf("research") >= 0) return "fa-solid fa-magnifying-glass-chart";
  if (tab === "skills") return "fa-solid fa-layer-group";
  if (text.indexOf("gmail") >= 0 || text.indexOf("email") >= 0) return "fa-solid fa-envelope";
  if (text.indexOf("browser") >= 0 || text.indexOf("web") >= 0) return "fa-solid fa-globe";
  if (text.indexOf("repo") >= 0 || text.indexOf("git") >= 0 || text.indexOf("code") >= 0) return "fa-solid fa-code";
  if (text.indexOf("knowledge") >= 0 || text.indexOf("memory") >= 0) return "fa-solid fa-brain";
  if (text.indexOf("approval") >= 0 || text.indexOf("security") >= 0 || text.indexOf("policy") >= 0) return "fa-solid fa-shield-halved";
  if (text.indexOf("notify") >= 0) return "fa-solid fa-bell";
  if (tab === "capabilities") return "fa-solid fa-shield-halved";
  return "fa-solid fa-screwdriver-wrench";
}

function capabilitySettingsRiskLabel(item, tab) {
  if (item.risk && item.risk.level) {
    return item.risk.level;
  }
  if (item.requiresReview) {
    return "review required";
  }
  if (item.actionType) {
    return item.actionType;
  }
  return "normal";
}

function capabilitySettingsToolTokens(item, tab) {
  if (tab === "tools") {
    return item.requiredAllowlist || [];
  }
  if (tab === "skills") {
    return item.tools || [];
  }
  return item.toolAllowlist || item.metadata && item.metadata.requiredAllowlist || [];
}

function capabilitySettingsPolicyClasses(item, tab) {
  if (item.risk && Array.isArray(item.risk.policyClasses)) {
    return item.risk.policyClasses;
  }
  return item.policyClasses || [];
}

function capabilitySettingsRequiredInputs(item, tab) {
  return item.requiredInputs || [];
}

function capabilitySettingsOperatingRules(item, tab) {
  if (Array.isArray(item.operatingRules)) {
    return item.operatingRules;
  }
  if (item.metadata && Array.isArray(item.metadata.operatingRules)) {
    return item.metadata.operatingRules;
  }
  return [];
}

function setCapabilitySettingsTab(tab) {
  const state = capabilitySettingsState();
  state.activeTab = tab || "tools";
  const items = capabilitySettingsFilteredItems(capabilitySettingsItems(state.activeTab), state.search || "", state.activeTab, capabilitySettingsFilters(state.activeTab));
  state.selectedIds[state.activeTab] = capabilitySettingsResolveSelectedId(items, state.selectedIds[state.activeTab], state.activeTab);
  renderSettingsDetail();
}

function setCapabilitySettingsFilter(key, value) {
  const state = capabilitySettingsState();
  const tab = state.activeTab || "tools";
  const filters = capabilitySettingsFilters(tab);
  filters[key] = value || "";
  refreshCapabilitySettingsList();
}

function resetCapabilitySettingsFilters() {
  const state = capabilitySettingsState();
  const tab = state.activeTab || "tools";
  state.search = "";
  state.filters[tab] = {};
  renderSettingsDetail();
}

function refreshCapabilitySettingsList() {
  const state = capabilitySettingsState();
  const tab = state.activeTab || "tools";
  const allItems = capabilitySettingsItems(tab);
  const filters = capabilitySettingsFilters(tab);
  const items = capabilitySettingsFilteredItems(allItems, state.search || "", tab, filters);
  const selectedId = capabilitySettingsResolveSelectedId(items, state.selectedIds[tab], tab);
  state.selectedIds[tab] = selectedId;
  const selected = items.find(function(item) {
    return capabilitySettingsItemId(item, tab) === selectedId;
  }) || null;
  const list = document.querySelector(".capability-settings-list-results");
  const detail = document.querySelector(".capability-settings-detail");
  const count = document.querySelector("[data-capability-result-count]");
  const listScrollTop = list ? list.scrollTop : 0;
  const detailScrollTop = detail ? detail.scrollTop : 0;
  if (list) {
    list.innerHTML = capabilitySettingsListHtml(items, selectedId, tab);
    list.scrollTop = listScrollTop;
  }
  if (detail) {
    detail.innerHTML = capabilitySettingsDetailHtml(selected, tab);
    detail.scrollTop = detailScrollTop;
  }
  if (count) {
    count.textContent = capabilitySettingsResultCountText(items.length, allItems.length, selectedId);
  }
  if (!list || !detail) {
    renderSettingsDetail();
  }
}

function capabilitySettingsCaptureScrollState() {
  const state = capabilitySettingsState();
  state.scroll = {
    list: document.querySelector(".capability-settings-list-results")?.scrollTop || 0,
    detail: document.querySelector(".capability-settings-detail")?.scrollTop || 0
  };
}

function capabilitySettingsRestoreScrollState() {
  const scroll = capabilitySettingsState().scroll || {};
  const list = document.querySelector(".capability-settings-list-results");
  const detail = document.querySelector(".capability-settings-detail");
  if (list) {
    list.scrollTop = Number(scroll.list || 0);
  }
  if (detail) {
    detail.scrollTop = Number(scroll.detail || 0);
  }
}

function selectCapabilitySettingsItem(id) {
  const state = capabilitySettingsState();
  const tab = state.activeTab || "tools";
  state.selectedIds[tab] = id || "";
  const detail = document.querySelector(".capability-settings-detail");
  const selected = capabilitySettingsItems(tab).find(function(item) {
    return capabilitySettingsItemId(item, tab) === id;
  }) || null;
  document.querySelectorAll(".capability-settings-item.active").forEach(function(item) {
    item.classList.remove("active");
  });
  const active = document.querySelector("[data-capability-select='" + cssEscapeAttr(id || "") + "']");
  if (active) {
    active.classList.add("active");
  }
  if (detail) {
    detail.innerHTML = capabilitySettingsDetailHtml(selected, tab);
    return;
  }
  renderSettingsDetail();
}
`;
