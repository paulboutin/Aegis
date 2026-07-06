export const SHELL_AGENTS_SETTINGS_JS = `
async function ensureAgentSettingsCatalogs() {
  if (!shellState.settingsCatalogs.skills) {
    shellState.settingsCatalogs.skills = await shellRequest("/skills").catch(function() {
      return [];
    });
  }
  if (!shellState.settingsCatalogs.capabilities) {
    shellState.settingsCatalogs.capabilities = await shellRequest("/capabilities").catch(function() {
      return [];
    });
  }
  if (!shellState.settingsCatalogs.tools) {
    shellState.settingsCatalogs.tools = await shellRequest("/tools").catch(function() {
      return [];
    });
  }
  if (!shellState.settingsCatalogs.agentProfileChanges) {
    shellState.settingsCatalogs.agentProfileChanges = await shellRequest("/agent-profile-changes").catch(function() {
      return [];
    });
  }
  if (!shellState.settingsCatalogs.modelRoutingPolicies) {
    shellState.settingsCatalogs.modelRoutingPolicies = await shellRequest("/model-routing/policies").catch(function() {
      return [];
    });
  }
}

async function initializeAgentSettings(force) {
  try {
    await ensureAgentSettingsCatalogs();
    if (typeof loadWorkflowTemplatesCatalog === "function") {
      await loadWorkflowTemplatesCatalog();
    }
    if (force) {
      shellState.settingsCatalogs.agentProfileChanges = await shellRequest("/agent-profile-changes").catch(function() {
        return [];
      });
      shellState.settingsCatalogs.modelRoutingPolicies = await shellRequest("/model-routing/policies").catch(function() {
        return [];
      });
    }
    if (force || !shellState.settingsCatalogs.agentProfiles) {
      shellState.settingsCatalogs.agentProfiles = await shellRequest("/agent-profiles").catch(function() {
        return [];
      });
    }
    const profiles = agentSettingsProfiles();
    if (!shellState.settings.agents) {
      shellState.settings.agents = { selectedProfileId: "", creatingNew: false, search: "", filters: {} };
    }
    if (!shellState.settings.agents.filters) {
      shellState.settings.agents.filters = {};
    }
    if (!shellState.settings.agents.creatingNew && (!shellState.settings.agents.selectedProfileId || !profiles.some(function(profile) { return profile.id === shellState.settings.agents.selectedProfileId; }))) {
      const coordinator = profiles.find(function(profile) {
        return profile.role === "coordinator" && profile.source === "user";
      }) || profiles.find(function(profile) {
        return profile.role === "coordinator";
      }) || profiles[0];
      shellState.settings.agents.selectedProfileId = coordinator ? coordinator.id : "";
    }
    renderSettingsDetail();
    void hydrateAgentSettingsModelSelect();
  } catch (error) {
    renderSystemMessage(error.message || "Unable to load agent profiles.");
  }
}

function agentSettingsProfiles() {
  return Array.isArray(shellState.settingsCatalogs.agentProfiles) ? shellState.settingsCatalogs.agentProfiles : [];
}

function agentSettingsState() {
  if (!shellState.settings.agents) {
    shellState.settings.agents = { selectedProfileId: "", creatingNew: false, search: "", filters: {} };
  }
  if (!shellState.settings.agents.filters) {
    shellState.settings.agents.filters = {};
  }
  return shellState.settings.agents;
}

function agentsSettingsHtml() {
  const profiles = agentSettingsProfiles();
  const state = agentSettingsState();
  const filteredProfiles = agentSettingsFilteredProfiles(profiles, state.search || "", state.filters || {});
  if (!state.creatingNew) {
    state.selectedProfileId = agentSettingsResolveSelectedId(filteredProfiles, state.selectedProfileId);
  }
  const selected = state.creatingNew ? newAgentProfileDraft() : profiles.find(function(profile) {
    return profile.id === state.selectedProfileId;
  }) || filteredProfiles[0] || profiles[0] || newAgentProfileDraft();
  return "<div class='agent-settings-screen'>" +
    agentOperationsPanelHtml() +
    "<div class='agent-settings-layout'>" +
      "<aside class='agent-settings-list-panel'>" +
        "<div class='agent-settings-toolbar'>" +
          "<div><h4>Agent profiles</h4><p>" + escapeHtml(profiles.length ? String(profiles.length) + " configurable profiles" : "No profiles loaded yet") + "</p></div>" +
          "<button class='settings-save-button' type='button' data-agent-profile-new><i class='fa-solid fa-plus' aria-hidden='true'></i> New agent</button>" +
        "</div>" +
        agentSettingsListControlsHtml(profiles, filteredProfiles, selected && selected.id ? selected.id : "", state.search || "", state.filters || {}) +
        "<div class='agent-settings-list-results'>" + agentSettingsProfileListHtml(filteredProfiles, selected && selected.id ? selected.id : "") + "</div>" +
      "</aside>" +
      "<section class='agent-settings-editor-panel'>" + agentSettingsEditorHtml(selected, state.creatingNew) + "</section>" +
    "</div>" +
    agentSettingsDeleteDialogHtml() +
  "</div>";
}

function agentSettingsFilteredProfiles(profiles, search, filters) {
  const query = String(search || "").trim().toLowerCase();
  const activeFilters = filters || {};
  return profiles.filter(function(profile) {
    if (query && agentSettingsSearchText(profile).toLowerCase().indexOf(query) < 0) {
      return false;
    }
    return Object.keys(activeFilters).every(function(key) {
      const selected = String(activeFilters[key] || "");
      return !selected || agentSettingsFilterValue(profile, key) === selected;
    });
  });
}

function agentSettingsSearchText(profile) {
  return [
    profile.id,
    profile.label,
    profile.role,
    profile.description,
    profile.provider,
    profile.model,
    profile.status,
    profile.source,
    profile.workflowTemplateId,
    profile.promptProfile,
    Array.isArray(profile.toolAllowlist) ? profile.toolAllowlist.join(" ") : "",
    Array.isArray(profile.skillIds) ? profile.skillIds.join(" ") : "",
    Array.isArray(profile.allowedPolicyClasses) ? profile.allowedPolicyClasses.join(" ") : ""
  ].filter(Boolean).join(" ");
}

function agentSettingsResolveSelectedId(profiles, selectedId) {
  const current = String(selectedId || "");
  if (current && profiles.some(function(profile) { return profile.id === current; })) {
    return current;
  }
  return profiles[0] ? profiles[0].id : "";
}

function agentSettingsListControlsHtml(allProfiles, visibleProfiles, selectedId, search, filters) {
  const filterConfigs = agentSettingsFilterConfigs(allProfiles);
  return "<div class='agent-settings-list-tools'>" +
    "<label class='agent-settings-search'><i class='fa-solid fa-magnifying-glass' aria-hidden='true'></i><input data-agent-profile-search value='" + escapeAttr(search || "") + "' placeholder='Search agents...'></label>" +
    "<div class='agent-settings-filters'>" +
      filterConfigs.map(function(config) {
        return agentSettingsFilterSelectHtml(config, filters[config.key] || "");
      }).join("") +
      "<button class='agent-settings-filter-reset' type='button' data-agent-profile-filter-reset title='Clear search and filters'><i class='fa-solid fa-filter-circle-xmark' aria-hidden='true'></i></button>" +
    "</div>" +
    "<p class='agent-settings-count' data-agent-profile-result-count>" + agentSettingsResultCountText(visibleProfiles.length, allProfiles.length, selectedId) + "</p>" +
  "</div>";
}

function agentSettingsFilterConfigs(profiles) {
  const configs = [
    {
      key: "group",
      label: "Group",
      allLabel: "All groups",
      options: agentSettingsUniqueFilterOptions(profiles, "group")
    }
  ];
  [
    { key: "role", label: "Role", allLabel: "All roles" },
    { key: "provider", label: "Provider", allLabel: "All providers" },
    { key: "status", label: "Status", allLabel: "All statuses" }
  ].forEach(function(config) {
    const options = agentSettingsUniqueFilterOptions(profiles, config.key);
    if (options.length > 1) {
      configs.push(Object.assign({}, config, { options }));
    }
  });
  return configs;
}

function agentSettingsUniqueFilterOptions(profiles, key) {
  const seen = new Map();
  profiles.forEach(function(profile) {
    const value = agentSettingsFilterValue(profile, key);
    if (!value || seen.has(value)) {
      return;
    }
    seen.set(value, agentSettingsFilterLabel(value, key));
  });
  return Array.from(seen.entries()).map(function(entry) {
    return { value: entry[0], label: entry[1] };
  }).sort(function(a, b) {
    return a.label.localeCompare(b.label);
  });
}

function agentSettingsFilterValue(profile, key) {
  if (key === "group") {
    return profile.workflowTemplateId ? "workflow" : "default";
  }
  if (key === "role") {
    return String(profile.role || "agent");
  }
  if (key === "provider") {
    return String(profile.provider || "provider-default");
  }
  if (key === "status") {
    return String(profile.status || "active");
  }
  return "";
}

function agentSettingsFilterLabel(value, key) {
  if (key === "group") {
    return value === "workflow" ? "Workflow agents" : "Default agents";
  }
  if (key === "provider" && value === "provider-default") {
    return "Provider default";
  }
  return titleCase(String(value || "").replace(/[_-]+/g, " "));
}

function agentSettingsFilterSelectHtml(config, selected) {
  return "<label class='agent-settings-filter'><span>" + escapeHtml(config.label) + "</span><select data-agent-profile-filter='" + escapeAttr(config.key) + "'>" +
    "<option value=''>" + escapeHtml(config.allLabel) + "</option>" +
    config.options.map(function(option) {
      return "<option value='" + escapeAttr(option.value) + "'" + (option.value === selected ? " selected" : "") + ">" + escapeHtml(option.label) + "</option>";
    }).join("") +
  "</select></label>";
}

function agentSettingsResultCountText(visible, total, selectedId) {
  const base = "Showing " + String(visible) + " of " + String(total);
  return selectedId ? base : base + " · no selection";
}

function agentSettingsProfileListHtml(profiles, selectedId) {
  if (!profiles.length) {
    return "<div class='agent-settings-empty'><i class='fa-solid fa-robot' aria-hidden='true'></i><div><b>No matching agents</b><p>Clear search or filters to show more profiles.</p></div></div>";
  }
  const groups = [
    { title: "Default agents", items: profiles.filter(function(profile) { return !profile.workflowTemplateId; }) },
    { title: "Workflow agents", items: profiles.filter(function(profile) { return !!profile.workflowTemplateId; }) }
  ].filter(function(group) { return group.items.length > 0; });
  return "<div class='agent-settings-profile-groups'>" + groups.map(function(group) {
    return "<section><h5>" + escapeHtml(group.title) + "</h5>" + group.items.map(function(profile) {
      return agentSettingsProfileButtonHtml(profile, selectedId);
    }).join("") + "</section>";
  }).join("") + "</div>";
}

function agentSettingsProfileButtonHtml(profile, selectedId) {
  const selected = profile.id === selectedId && !(shellState.settings.agents && shellState.settings.agents.creatingNew);
  const toolCount = Array.isArray(profile.toolAllowlist) ? profile.toolAllowlist.length : 0;
  const skillCount = Array.isArray(profile.skillIds) ? profile.skillIds.length : 0;
  const usage = agentSettingsProfileUsage(profile);
  const meta = [
    profile.provider && profile.model ? profile.provider + " / " + profile.model : profile.provider || "Provider default",
    String(toolCount) + " tools",
    String(skillCount) + " skills"
  ].filter(Boolean).join(" · ");
  return "<button class='agent-settings-profile-card" + (selected ? " active" : "") + "' type='button' data-agent-profile-select='" + escapeAttr(profile.id || "") + "'>" +
    "<span class='agent-settings-avatar'><i class='" + escapeAttr(agentSettingsRoleIcon(profile.role)) + "' aria-hidden='true'></i></span>" +
    "<span class='agent-settings-profile-copy'>" +
      "<b>" + escapeHtml(profile.label || titleCase(profile.role || "Agent")) + "</b>" +
      "<small>" + escapeHtml(profile.description || titleCase(profile.role || "agent") + " profile") + "</small>" +
      "<em>" + escapeHtml(meta) + "</em>" +
      "<em class='agent-settings-usage " + escapeAttr(usage.kind) + "'>" + escapeHtml(usage.label) + "</em>" +
    "</span>" +
    "<span class='agent-settings-source " + escapeAttr(profile.source || "user") + "'>" + escapeHtml(agentSettingsSourceLabel(profile.source || "user")) + "</span>" +
  "</button>";
}

function agentSettingsSourceLabel(source) {
  if (source === "workflow-template") {
    return "workflow";
  }
  if (source === "builtin") {
    return "built-in";
  }
  return source || "user";
}

function agentSettingsEditorHtml(profile, isNew) {
  const item = profile || newAgentProfileDraft();
  const provider = item.provider || "codex";
  const model = item.model || "";
  const selectedPolicies = Array.isArray(item.allowedPolicyClasses) && item.allowedPolicyClasses.length > 0 ? item.allowedPolicyClasses : ["read-only"];
  const selectedSkills = Array.isArray(item.skillIds) ? item.skillIds : [];
  const selectedTools = Array.isArray(item.toolAllowlist) ? item.toolAllowlist : [];
  const canDelete = !isNew && item.id && item.source === "user";
  const profileLine = isNew
    ? "Create a reusable agent profile for workflows and delegation."
    : (item.id || "profile") + " · " + (item.source || "profile") + (item.workflowTemplateId ? " · " + item.workflowTemplateId : "");
  return "<form class='agent-settings-profile-form' data-agent-profile-form data-profile-id='" + escapeAttr(item.id || "") + "' data-profile-source='" + escapeAttr(item.source || "") + "' data-version='" + escapeAttr(item.version || "1.0") + "'>" +
    "<header class='agent-settings-editor-head'>" +
      "<span class='agent-settings-avatar large'><i class='" + escapeAttr(agentSettingsRoleIcon(item.role)) + "' aria-hidden='true'></i></span>" +
      "<div><p>" + escapeHtml(isNew ? "New agent" : "Agent settings") + "</p><h4>" + escapeHtml(item.label || titleCase(item.role || "Agent")) + "</h4><span>" + escapeHtml(profileLine) + "</span></div>" +
    "</header>" +
    agentSettingsUsageNoticeHtml(item, isNew) +
    agentSettingsSkillCompatibilityHtml(item) +
    "<div class='agent-settings-field-grid'>" +
      settingsFieldHtml("Name", "Display name in workflow and profile lists.", "<input name='label' value='" + escapeAttr(item.label || "") + "'>") +
      settingsFieldHtml("Role", "Stable role token used by delegation and workflow templates.", "<input name='role' value='" + escapeAttr(item.role || "agent") + "'>") +
      settingsFieldHtml("Status", "Whether this profile can be selected for new work.", "<select name='status'>" + simpleOptionsHtml(["active", "disabled", "deprecated"], item.status || "active") + "</select>") +
      settingsFieldHtml("Scope", "Resolver scope for this profile.", agentWorkflowTemplateScopeHtml(item, isNew)) +
      settingsFieldHtml("Provider", "Provider catalog", "<select name='provider' data-agent-profile-provider>" + providerOptionsHtml(provider) + "</select>") +
      settingsFieldHtml("Model", "Available models for selected provider", "<select name='model' data-agent-profile-model><option value='" + escapeAttr(model) + "'>" + escapeHtml(model || "Loading models") + "</option></select>") +
      settingsFieldHtml("Prompt profile", "Preset behavior for this role.", "<select name='promptProfile'>" + promptProfileOptionsHtml(item.promptProfile || "") + "</select>") +
      settingsFieldHtml("Approval policy", "Default approval checkpoint.", "<select name='approvalPolicyClass'>" + simpleOptionsHtml([""].concat(policyClassOptions()), item.approvalPolicyClass || "", "none") + "</select>") +
      checklistFieldHtml("Allowed policy classes", "Runtime authority boundaries", "allowedPolicyClasses", policyClassOptions(), selectedPolicies) +
      checklistFieldHtml("Skills", "Installed skill manifests", "skillIds", mergeOptionValues(selectedSkills, skillOptions()), selectedSkills) +
      checklistFieldHtml("Tools", "Registered tool allowlist tokens", "toolAllowlist", mergeOptionValues(selectedTools, toolOptions()), selectedTools, "wide") +
      settingsFieldHtml("Description", "Short note shown when choosing the agent.", "<textarea name='description' rows='4'>" + escapeHtml(item.description || "") + "</textarea>", "wide") +
    "</div>" +
    "<div class='agent-settings-editor-actions'>" +
      "<button class='settings-secondary-button' type='button' data-agent-profile-refresh><i class='fa-solid fa-rotate' aria-hidden='true'></i> Refresh</button>" +
      (canDelete ? "<button class='settings-secondary-button danger' type='button' data-agent-profile-delete='" + escapeAttr(item.id || "") + "'><i class='fa-regular fa-trash-can' aria-hidden='true'></i> " + escapeHtml(item.workflowTemplateId ? "Restore default" : "Delete") + "</button>" : "") +
      "<button class='settings-save-button' type='button' data-agent-profile-save><i class='fa-solid fa-floppy-disk' aria-hidden='true'></i> Save agent</button>" +
    "</div>" +
  "</form>";
}

function agentSettingsDeleteDialogHtml() {
  const state = agentSettingsState();
  const profileId = state.deleteDialogProfileId || "";
  if (!profileId) {
    return "";
  }
  const item = agentSettingsProfiles().find(function(profile) {
    return profile.id === profileId;
  }) || null;
  if (!item) {
    return "";
  }
  const restoring = Boolean(item.workflowTemplateId);
  const title = restoring ? "Used by workflows and automations" : "Delete this user agent?";
  const action = restoring ? "Restore default" : "Delete agent";
  const detail = restoring
    ? "This user-created override is tied to " + String(item.workflowTemplateId || "a workflow template") + " / " + String(item.role || "agent") + ". Workflows and automations using that template currently resolve through this edited profile. Restoring the default removes the override and sends those workflows back to the workflow-template agent."
    : "This removes the user-created agent from the local registry. If any saved workflow or automation explicitly expects this agent, update it to use another agent before deleting or that workflow may fail.";
  return "<div class='agent-delete-overlay' role='dialog' aria-modal='true' aria-label='" + escapeAttr(title) + "'>" +
    "<section class='agent-delete-dialog'>" +
      "<header><span><i class='fa-solid fa-triangle-exclamation' aria-hidden='true'></i></span><div><h4>" + escapeHtml(title) + "</h4><p>" + escapeHtml(item.label || item.id || "Agent profile") + "</p></div></header>" +
      "<p>" + escapeHtml(detail) + "</p>" +
      "<footer><button class='settings-secondary-button' type='button' data-agent-profile-delete-close>Cancel</button><button class='settings-secondary-button danger' type='button' data-agent-profile-delete-confirm='" + escapeAttr(item.id || "") + "'>" + escapeHtml(action) + "</button></footer>" +
    "</section>" +
  "</div>";
}

function agentSettingsUsageNoticeHtml(item, isNew) {
  if (isNew || !item || !item.id) {
    return "";
  }
  const usage = agentSettingsProfileUsage(item);
  const icon = usage.kind === "active" ? "fa-circle-check" : usage.kind === "warning" ? "fa-triangle-exclamation" : "fa-circle-info";
  return "<div class='agent-settings-usage-note " + escapeAttr(usage.kind) + "'><i class='fa-solid " + escapeAttr(icon) + "' aria-hidden='true'></i><span><b>" + escapeHtml(usage.label) + "</b><small>" + escapeHtml(usage.detail) + "</small></span></div>";
}

function agentSettingsSkillCompatibilityHtml(profile) {
  const diagnostics = agentSettingsProfileSkillDiagnostics(profile);
  const incompatible = diagnostics.filter(function(item) {
    return item.status !== "compatible";
  });
  if (!incompatible.length) {
    return "";
  }
  const detail = incompatible.map(function(item) {
    if (item.status === "unknown-skill") {
      return item.skillId + ": skill manifest is not installed";
    }
    if (item.unknownToolIds.length) {
      return item.skillId + ": unknown tools " + item.unknownToolIds.join(", ");
    }
    return item.skillId + ": add " + item.missingToolTokens.join(", ");
  }).join(" · ");
  return "<div class='agent-settings-usage-note warning agent-settings-skill-warning'><i class='fa-solid fa-triangle-exclamation' aria-hidden='true'></i><span><b>Skill/tool mismatch</b><small>" + escapeHtml(detail) + "</small></span></div>";
}

function agentSettingsProfileSkillDiagnostics(profile) {
  const skillIds = Array.isArray(profile && profile.skillIds) ? profile.skillIds : [];
  const toolAllowlist = agentSettingsEffectiveProfileToolAllowlist(profile);
  if (!skillIds.length) {
    return [];
  }
  const skills = Array.isArray(shellState.settingsCatalogs.skills) ? shellState.settingsCatalogs.skills : [];
  const tools = Array.isArray(shellState.settingsCatalogs.tools) ? shellState.settingsCatalogs.tools : [];
  const skillsById = new Map();
  const toolsById = new Map();
  skills.forEach(function(skill) {
    if (skill && skill.id) {
      skillsById.set(skill.id, skill);
    }
  });
  tools.forEach(function(tool) {
    if (tool && tool.id) {
      toolsById.set(tool.id, tool);
    }
  });
  return skillIds.map(function(skillId) {
    const skill = skillsById.get(skillId);
    if (!skill) {
      return { skillId: skillId, status: "unknown-skill", missingToolTokens: [], unknownToolIds: [] };
    }
    const requiredToolTokens = Array.from(new Set((skill.tools || []).flatMap(function(toolId) {
      const tool = toolsById.get(toolId);
      return tool && Array.isArray(tool.requiredAllowlist) ? tool.requiredAllowlist : [];
    }))).sort();
    const unknownToolIds = (skill.tools || []).filter(function(toolId) {
      return !toolsById.has(toolId);
    }).sort();
    const missingToolTokens = requiredToolTokens.filter(function(token) {
      return toolAllowlist.indexOf(token) < 0;
    });
    return {
      skillId: skillId,
      status: unknownToolIds.length ? "unknown-tool-ids" : missingToolTokens.length ? "missing-tool-tokens" : "compatible",
      requiredToolTokens: requiredToolTokens,
      missingToolTokens: missingToolTokens,
      unknownToolIds: unknownToolIds
    };
  });
}

function agentSettingsEffectiveProfileToolAllowlist(profile) {
  const toolAllowlist = Array.isArray(profile && profile.toolAllowlist) ? profile.toolAllowlist.slice() : [];
  const workflowTemplateId = profile && profile.workflowTemplateId ? String(profile.workflowTemplateId) : "";
  if (!workflowTemplateId) {
    return Array.from(new Set(toolAllowlist)).sort();
  }
  const workflowTemplates = shellState.settings && shellState.settings.workflowBuilder && Array.isArray(shellState.settings.workflowBuilder.templates)
    ? shellState.settings.workflowBuilder.templates
    : [];
  const workflowTemplate = workflowTemplates.find(function(template) {
    return template && template.id === workflowTemplateId;
  });
  if (workflowTemplate && Array.isArray(workflowTemplate.allowedTools)) {
    workflowTemplate.allowedTools.forEach(function(token) {
      toolAllowlist.push(token);
    });
    return Array.from(new Set(toolAllowlist)).sort();
  }
  const capabilities = Array.isArray(shellState.settingsCatalogs.capabilities) ? shellState.settingsCatalogs.capabilities : [];
  const templateCapability = capabilities.find(function(capability) {
    return capability && capability.id === "workflow-template:" + workflowTemplateId;
  });
  if (templateCapability && Array.isArray(templateCapability.toolAllowlist)) {
    templateCapability.toolAllowlist.forEach(function(token) {
      toolAllowlist.push(token);
    });
  }
  return Array.from(new Set(toolAllowlist)).sort();
}

function agentSettingsProfileUsage(profile) {
  if (!profile || !profile.id) {
    return { kind: "neutral", label: "Unknown usage", detail: "This profile is not loaded." };
  }
  if (profile.status && profile.status !== "active") {
    return { kind: "neutral", label: "Not active", detail: "Disabled or deprecated profiles are not selected for new workflow runs." };
  }
  if (profile.role === "coordinator" && !profile.workflowTemplateId) {
    const active = agentSettingsActiveCoordinatorProfile();
    if (active && active.id === profile.id) {
      return { kind: "active", label: "Active coordinator", detail: "Chat, planning, and Queue Coordinator work use this coordinator profile." };
    }
    if (profile.source === "user") {
      return { kind: "neutral", label: "User coordinator override not active", detail: active ? "Another user coordinator profile is selected first: " + (active.label || active.id) + "." : "The built-in coordinator is active." };
    }
    return { kind: active && active.source === "user" ? "neutral" : "active", label: active && active.source === "user" ? "Built-in coordinator overridden" : "Default coordinator", detail: active && active.source === "user" ? "A user coordinator profile is active instead." : "This built-in coordinator is active because no user coordinator override exists." };
  }
  if (profile.workflowTemplateId) {
    const effective = agentSettingsEffectiveWorkflowProfile(profile.workflowTemplateId, profile.role);
    if (effective && effective.id === profile.id) {
      return { kind: "active", label: "Active for workflow template", detail: "Workflows and automations using " + profile.workflowTemplateId + " / " + profile.role + " resolve to this profile." };
    }
    return { kind: "neutral", label: "Overridden for workflow template", detail: effective ? "Workflows resolve to " + (effective.label || effective.id) + " instead." : "No active profile currently resolves for this template role." };
  }
  if (profile.source === "user") {
    return { kind: "warning", label: "Standalone user agent", detail: "This profile is only used when a workflow or automation explicitly references this role or no template-specific profile exists." };
  }
  return { kind: "neutral", label: "Available profile", detail: "This profile is available in the agent registry." };
}

function agentSettingsActiveCoordinatorProfile() {
  const profiles = agentSettingsProfiles().filter(function(profile) {
    return profile && profile.role === "coordinator" && !profile.workflowTemplateId && profile.status === "active";
  });
  return profiles.find(function(profile) { return profile.source === "user"; }) ||
    profiles.find(function(profile) { return profile.id === "profile_builtin_coordinator"; }) ||
    profiles[0] || null;
}

function agentSettingsEffectiveWorkflowProfile(workflowTemplateId, role) {
  const templateId = String(workflowTemplateId || "");
  const roleId = String(role || "");
  return agentSettingsProfiles().filter(function(profile) {
    return profile && profile.role === roleId && profile.status === "active" && (profile.workflowTemplateId === templateId || !profile.workflowTemplateId);
  }).sort(agentSettingsProfileResolutionSort)[0] || null;
}

function agentSettingsProfileResolutionSort(left, right) {
  const leftGeneric = left && !left.workflowTemplateId ? 1 : 0;
  const rightGeneric = right && !right.workflowTemplateId ? 1 : 0;
  if (leftGeneric !== rightGeneric) {
    return leftGeneric - rightGeneric;
  }
  const source = String(left.source || "").localeCompare(String(right.source || ""));
  if (source !== 0) {
    return source;
  }
  return String(left.id || "").localeCompare(String(right.id || ""));
}

function openAgentProfileDeleteDialog(profileId) {
  const state = agentSettingsState();
  const id = profileId || state.selectedProfileId || "";
  const profile = agentSettingsProfiles().find(function(item) {
    return item.id === id;
  }) || null;
  if (!profile) {
    return;
  }
  if (profile.source !== "user") {
    renderSystemMessage("Protected agent profiles cannot be deleted.");
    return;
  }
  state.deleteDialogProfileId = id;
  renderSettingsDetail();
}

function closeAgentProfileDeleteDialog() {
  const state = agentSettingsState();
  state.deleteDialogProfileId = "";
  renderSettingsDetail();
}

function agentWorkflowTemplateScopeHtml(item, isNew) {
  const workflowTemplateId = item && item.workflowTemplateId ? String(item.workflowTemplateId) : "";
  const scope = workflowTemplateId ? "Workflow default: " + workflowTemplateId : "Default reusable agent";
  const detail = workflowTemplateId
    ? "Used when new work resolves " + workflowTemplateId + " / " + String(item.role || "agent") + "."
    : "Available by role and by explicit workflow node profile selection.";
  return "<input type='hidden' name='workflowTemplateId' value='" + escapeAttr(isNew ? "" : workflowTemplateId) + "'>" +
    "<div class='agent-settings-readonly-field'><strong>" + escapeHtml(scope) + "</strong><small>" + escapeHtml(detail) + "</small></div>";
}

function newAgentProfileDraft() {
  return {
    id: "",
    role: "agent",
    label: "New Agent",
    description: "",
    status: "active",
    source: "user",
    version: "1.0",
    workflowTemplateId: "",
    provider: "codex",
    model: shellState.coordinatorProfile && shellState.coordinatorProfile.model ? shellState.coordinatorProfile.model : "",
    promptProfile: "",
    toolAllowlist: ["model:generate"],
    approvalPolicyClass: "",
    skillIds: [],
    allowedPolicyClasses: ["read-only"],
    metadata: {},
    createdAt: "",
    updatedAt: ""
  };
}

function agentSettingsRoleIcon(role) {
  const text = String(role || "");
  if (text.indexOf("coordinator") >= 0) return "fa-solid fa-route";
  if (text.indexOf("review") >= 0 || text.indexOf("qa") >= 0) return "fa-solid fa-shield-halved";
  if (text.indexOf("research") >= 0) return "fa-solid fa-magnifying-glass-chart";
  if (text.indexOf("design") >= 0 || text.indexOf("browser") >= 0) return "fa-solid fa-display";
  if (text.indexOf("planner") >= 0) return "fa-solid fa-list-check";
  if (text.indexOf("implement") >= 0 || text.indexOf("coding") >= 0 || text.indexOf("developer") >= 0) return "fa-solid fa-code";
  return "fa-solid fa-robot";
}

function selectAgentProfile(profileId) {
  const state = agentSettingsState();
  shellState.settings.agents.selectedProfileId = profileId || "";
  shellState.settings.agents.creatingNew = false;
  shellState.settings.agents.pendingDeleteProfileId = "";
  const selected = agentSettingsProfiles().find(function(profile) {
    return profile.id === profileId;
  }) || null;
  const editor = document.querySelector(".agent-settings-editor-panel");
  document.querySelectorAll(".agent-settings-profile-card.active").forEach(function(card) {
    card.classList.remove("active");
  });
  const active = document.querySelector("[data-agent-profile-select='" + cssEscapeAttr(profileId || "") + "']");
  if (active) {
    active.classList.add("active");
  }
  if (editor && selected) {
    editor.innerHTML = agentSettingsEditorHtml(selected, false);
  } else {
    renderSettingsDetail();
  }
  void hydrateAgentSettingsModelSelect();
}

function createAgentProfileFromSettings() {
  agentSettingsState();
  shellState.settings.agents.selectedProfileId = "";
  shellState.settings.agents.creatingNew = true;
  shellState.settings.agents.pendingDeleteProfileId = "";
  renderSettingsDetail();
  void hydrateAgentSettingsModelSelect();
}

function setAgentSettingsFilter(key, value) {
  const state = agentSettingsState();
  state.filters[key] = value || "";
  refreshAgentSettingsList();
}

function resetAgentSettingsFilters() {
  const state = agentSettingsState();
  state.search = "";
  state.filters = {};
  renderSettingsDetail();
  void hydrateAgentSettingsModelSelect();
}

function refreshAgentSettingsList() {
  const state = agentSettingsState();
  const allProfiles = agentSettingsProfiles();
  const visibleProfiles = agentSettingsFilteredProfiles(allProfiles, state.search || "", state.filters || {});
  const listScrollTop = agentSettingsListScrollTop();
  const editorProfileId = agentSettingsEditorProfileId();
  if (!state.creatingNew) {
    state.selectedProfileId = agentSettingsResolveSelectedId(visibleProfiles, state.selectedProfileId);
  }
  const selected = state.creatingNew ? newAgentProfileDraft() : allProfiles.find(function(profile) {
    return profile.id === state.selectedProfileId;
  }) || visibleProfiles[0] || null;
  const list = document.querySelector(".agent-settings-list-results");
  const editor = document.querySelector(".agent-settings-editor-panel");
  const count = document.querySelector("[data-agent-profile-result-count]");
  if (list) {
    list.innerHTML = agentSettingsProfileListHtml(visibleProfiles, selected && selected.id ? selected.id : "");
    list.scrollTop = listScrollTop;
  }
  if (editor && (state.creatingNew || editorProfileId !== (selected && selected.id ? selected.id : ""))) {
    editor.innerHTML = agentSettingsEditorHtml(selected || newAgentProfileDraft(), state.creatingNew);
  }
  if (count) {
    count.textContent = agentSettingsResultCountText(visibleProfiles.length, allProfiles.length, selected && selected.id ? selected.id : "");
  }
  if (!list || !editor) {
    renderSettingsDetail();
  }
  void hydrateAgentSettingsModelSelect();
}

function agentSettingsListScrollTop() {
  const list = document.querySelector(".agent-settings-list-results");
  return list ? list.scrollTop : 0;
}

function agentSettingsEditorProfileId() {
  const form = document.querySelector("[data-agent-profile-form]");
  return form && form.dataset ? form.dataset.profileId || "" : "";
}

async function hydrateAgentSettingsModelSelect() {
  const form = document.querySelector("[data-agent-profile-form]");
  if (!form) {
    return;
  }
  const provider = form.elements.provider ? form.elements.provider.value || "codex" : "codex";
  const selectedModel = form.elements.model ? form.elements.model.value || "" : "";
  await fillModelSelect(form, provider, selectedModel);
}

async function saveAgentProfileFromSettings() {
  const form = document.querySelector("[data-agent-profile-form]");
  if (!form) {
    return;
  }
  const submit = form.querySelector("[data-agent-profile-save]");
  if (submit) {
    submit.disabled = true;
    submit.innerHTML = "<i class='fa-solid fa-circle-notch workflow-spin' aria-hidden='true'></i> Saving";
  }
  try {
    const data = new FormData(form);
    const targetProfileId = form.dataset.profileId || undefined;
    const source = form.dataset.profileSource || "";
    const role = optionalValue(data.get("role")) || "agent";
    const workflowTemplateId = optionalValue(data.get("workflowTemplateId")) || "";
    const profile = await shellRequest("/agent-profiles/settings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        targetProfileId,
        profile: {
          id: proposedAgentProfileId(targetProfileId, source, role, workflowTemplateId),
          role,
          label: optionalValue(data.get("label")) || titleCase(role),
          description: optionalValue(data.get("description")),
          status: optionalValue(data.get("status")) || "active",
          version: form.dataset.version || "1.0",
          workflowTemplateId: workflowTemplateId || undefined,
          provider: optionalValue(data.get("provider")),
          model: optionalValue(data.get("model")),
          promptProfile: optionalValue(data.get("promptProfile")),
          toolAllowlist: selectedValues(form, "toolAllowlist"),
          approvalPolicyClass: optionalValue(data.get("approvalPolicyClass")),
          skillIds: selectedValues(form, "skillIds"),
          allowedPolicyClasses: selectedValues(form, "allowedPolicyClasses"),
          metadata: {
            editedFrom: "settings-agents"
          }
        }
      })
    });
    shellState.settingsCatalogs.agentProfiles = await shellRequest("/agent-profiles").catch(function() {
      return [profile].concat(agentSettingsProfiles().filter(function(item) { return item.id !== profile.id; }));
    });
    if (profile.role === "coordinator" && !profile.workflowTemplateId) {
      shellState.coordinatorProfile = profile;
    }
    shellState.settings.agents.selectedProfileId = profile.id;
    shellState.settings.agents.creatingNew = false;
    shellState.settings.agents.pendingDeleteProfileId = "";
    shellState.settings.agents.deleteDialogProfileId = "";
    shellState.settings.lastSavedAt = new Date().toISOString();
    renderSettingsDetail();
    void hydrateAgentSettingsModelSelect();
  } catch (error) {
    const notice = form.querySelector(".settings-error");
    if (notice) {
      notice.textContent = error.message || "Unable to save agent profile.";
    } else {
      form.insertAdjacentHTML("afterbegin", "<div class='settings-error'>" + escapeHtml(error.message || "Unable to save agent profile.") + "</div>");
    }
  } finally {
    if (submit) {
      submit.disabled = false;
      submit.innerHTML = "<i class='fa-solid fa-floppy-disk' aria-hidden='true'></i> Save agent";
    }
  }
}

async function deleteAgentProfileFromSettings(profileId) {
  const state = agentSettingsState();
  const id = profileId || state.selectedProfileId || "";
  if (!id) {
    return;
  }
  const profile = agentSettingsProfiles().find(function(item) {
    return item.id === id;
  }) || null;
  if (!profile || profile.source !== "user") {
    renderSystemMessage("Protected agent profiles cannot be deleted.");
    return;
  }
  await shellRequest("/agent-profiles/" + encodeURIComponent(id), { method: "DELETE" });
  shellState.settingsCatalogs.agentProfiles = await shellRequest("/agent-profiles").catch(function() {
    return agentSettingsProfiles().filter(function(item) { return item.id !== id; });
  });
  const restored = agentSettingsProfiles().find(function(item) { return item.id === id; });
  state.selectedProfileId = restored ? restored.id : "";
  state.creatingNew = false;
  state.pendingDeleteProfileId = "";
  state.deleteDialogProfileId = "";
  renderSettingsDetail();
  void hydrateAgentSettingsModelSelect();
  renderSystemMessage(restored ? "Agent override deleted; workflow default restored." : "Agent deleted.");
}

function agentOperationsPanelHtml() {
  const changes = Array.isArray(shellState.settingsCatalogs.agentProfileChanges) ? shellState.settingsCatalogs.agentProfileChanges : [];
  const routing = Array.isArray(shellState.settingsCatalogs.modelRoutingPolicies) ? shellState.settingsCatalogs.modelRoutingPolicies : [];
  const tools = Array.isArray(shellState.settingsCatalogs.tools) ? shellState.settingsCatalogs.tools : [];
  const capabilities = Array.isArray(shellState.settingsCatalogs.capabilities) ? shellState.settingsCatalogs.capabilities : [];
  const classes = shellState.controlPlaneStatus && shellState.controlPlaneStatus.riskBoundary && Array.isArray(shellState.controlPlaneStatus.riskBoundary.classes)
    ? shellState.controlPlaneStatus.riskBoundary.classes
    : [];
  const pendingChanges = changes.filter(function(change) {
    return change.status === "pending";
  });
  return "<section class='agent-operations-panel'>" +
    "<div class='agent-operations-metrics'>" +
      agentOperationsMetricHtml("Pending profile changes", pendingChanges.length) +
      agentOperationsMetricHtml("Routing policies", routing.length) +
      agentOperationsMetricHtml("Tools", tools.length) +
      agentOperationsMetricHtml("Policy classes", classes.length || capabilities.length) +
    "</div>" +
  "</section>";
}

function agentOperationsMetricHtml(label, value) {
  return "<article><b>" + escapeHtml(String(value || 0)) + "</b><small>" + escapeHtml(label) + "</small></article>";
}

function agentOperationsListHtml(title, items, renderer, emptyMessage) {
  return "<section><h5>" + escapeHtml(title) + "</h5>" +
    (items.length ? items.map(renderer).join("") : "<p class='muted'>" + escapeHtml(emptyMessage) + "</p>") +
  "</section>";
}

function agentProfileChangeRowHtml(change) {
  const proposed = change.proposedProfile || {};
  return "<article class='agent-operations-row'>" +
    "<b>" + escapeHtml(proposed.label || proposed.role || change.id || "Profile change") + "</b>" +
    "<small>" + escapeHtml([change.status || "", change.requestedBy ? "requested by " + change.requestedBy : "", change.timestamps && change.timestamps.requestedAt ? compactDateTime(change.timestamps.requestedAt) : ""].filter(Boolean).join(" · ")) + "</small>" +
  "</article>";
}

function modelRoutingPolicyRowHtml(policy) {
  const scope = [policy.role, policy.workflowTemplateId, policy.taskKind, policy.privacy].filter(Boolean).join(" · ") || "global";
  return "<article class='agent-operations-row'>" +
    "<b>" + escapeHtml(scope) + "</b>" +
    "<small>" + escapeHtml([policy.status || "", policy.preferredProvider || "", policy.preferredModel || ""].filter(Boolean).join(" · ")) + "</small>" +
  "</article>";
}
`;
