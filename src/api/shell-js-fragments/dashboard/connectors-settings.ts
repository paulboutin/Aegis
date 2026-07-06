export const SHELL_CONNECTORS_SETTINGS_JS = `
async function initializeConnectorSettings() {
  const connectorIds = workflowOAuthConnectorIds();
  const configs = await Promise.all(connectorIds.map(function(connectorId) {
    return loadOAuthAppConfig(connectorId, true);
  }));
  const draft = settingsValuesForCard("connectors");
  connectorIds.forEach(function(connectorId, index) {
    const config = configs[index] || {};
    const defaultScopes = workflowDefaultScopesForConnector(connectorId);
    draft[connectorId + "ClientId"] = config.clientId || "";
    draft[connectorId + "ClientSecret"] = "";
    draft[connectorId + "RedirectUri"] = config.redirectUri || window.location.origin + "/oauth/callback";
    draft[connectorId + "Scopes"] = (Array.isArray(config.scopes) ? config.scopes : defaultScopes).join(" ");
    draft[connectorId + "Configured"] = Boolean(config.clientSecretConfigured);
    draft[connectorId + "UpdatedAt"] = config.updatedAt || "";
  });
  const telegramConfig = await loadConnectorSecretConfig("telegram", true);
  draft.telegramBotToken = "";
  draft.telegramConfigured = Boolean(telegramConfig && telegramConfig.status === "present");
  draft.telegramUpdatedAt = telegramConfig && telegramConfig.updatedAt ? telegramConfig.updatedAt : "";
  const appleDeveloperConfig = await loadAppleDeveloperAppConfig(true);
  draft.appleDeveloperKeyId = appleDeveloperConfig.keyId || "";
  draft.appleDeveloperIssuerId = appleDeveloperConfig.issuerId || "";
  draft.appleDeveloperTeamId = appleDeveloperConfig.teamId || "";
  draft.appleDeveloperTeamName = appleDeveloperConfig.teamName || "";
  draft.appleDeveloperAppAppleId = appleDeveloperConfig.appAppleId || "";
  draft.appleDeveloperBundleIds = (Array.isArray(appleDeveloperConfig.bundleIds) ? appleDeveloperConfig.bundleIds : []).join("\\n");
  draft.appleDeveloperApiBaseUrl = appleDeveloperConfig.apiBaseUrl || "https://api.appstoreconnect.apple.com";
  draft.appleDeveloperPrivateKey = "";
  draft.appleDeveloperConfigured = Boolean(appleDeveloperConfig.privateKeyConfigured);
  draft.appleDeveloperStatus = appleDeveloperConfig.status || "incomplete";
  draft.appleDeveloperLastSmokeStatus = appleDeveloperConfig.lastSmokeStatus || "";
  draft.appleDeveloperLastSmokeCheckedAt = appleDeveloperConfig.lastSmokeCheckedAt || "";
  draft.appleDeveloperLastError = appleDeveloperConfig.lastError || "";
  draft.appleDeveloperUpdatedAt = appleDeveloperConfig.updatedAt || "";
  const plaidConfig = await loadPlaidAppConfig(true);
  draft.plaidEnvironment = plaidConfig.environment || "sandbox";
  draft.plaidClientId = plaidConfig.clientId || "";
  draft.plaidAppSecret = "";
  draft.plaidProducts = (Array.isArray(plaidConfig.products) ? plaidConfig.products : workflowPlaidDefaultProducts()).join(" ");
  draft.plaidCountryCodes = (Array.isArray(plaidConfig.countryCodes) ? plaidConfig.countryCodes : ["US"]).join(" ");
  draft.plaidLanguage = plaidConfig.language || "en";
  draft.plaidRedirectUri = plaidConfig.redirectUri || "";
  draft.plaidWebhookUrl = plaidConfig.webhookUrl || "";
  draft.plaidConfigured = Boolean(plaidConfig.appSecretConfigured);
  draft.plaidStatus = plaidConfig.status || "incomplete";
  draft.plaidLastSmokeStatus = plaidConfig.lastSmokeStatus || "";
  draft.plaidLastSmokeCheckedAt = plaidConfig.lastSmokeCheckedAt || "";
  draft.plaidLastError = plaidConfig.lastError || "";
  draft.plaidUpdatedAt = plaidConfig.updatedAt || "";
  await loadPlaidConnections(true);
  shellState.settings.draft = draft;
  await loadWorkflowOAuthAccounts(true);
  await Promise.all(connectorIds.filter(function(connectorId) { return connectorId !== "gmail"; }).map(function(connectorId) {
    return loadWorkflowOAuthAccountsForConnector(connectorId, true);
  }));
  shellState.settings.savedSnapshot = stableSettingsSnapshot(shellState.settings.draft);
  renderSettingsDetail();
}

async function loadOAuthAppConfig(connectorId, force) {
  shellState.settingsCatalogs.oauthAppConfigs = shellState.settingsCatalogs.oauthAppConfigs || {};
  if (force || !shellState.settingsCatalogs.oauthAppConfigs[connectorId]) {
    shellState.settingsCatalogs.oauthAppConfigs[connectorId] = await shellRequest("/oauth/apps/" + encodeURIComponent(connectorId)).catch(function() {
      return {
        provider: workflowOAuthConnectorProvider(connectorId),
        connectorId: connectorId,
        clientId: "",
        clientSecretConfigured: false,
        redirectUri: window.location.origin + "/oauth/callback",
        scopes: workflowDefaultScopesForConnector(connectorId),
        authorizationEndpoint: workflowOAuthAuthorizationEndpoint(connectorId),
        tokenEndpoint: workflowOAuthTokenEndpoint(connectorId)
      };
    });
    if (!shellState.settingsCatalogs.oauthAppConfigs[connectorId].clientId && !shellState.settingsCatalogs.oauthAppConfigs[connectorId].clientSecretConfigured) {
      shellState.settingsCatalogs.oauthAppConfigs[connectorId].redirectUri = window.location.origin + "/oauth/callback";
    }
  }
  return shellState.settingsCatalogs.oauthAppConfigs[connectorId];
}

async function loadConnectorSecretConfig(connectorId, force) {
  shellState.settingsCatalogs.connectorSecretConfigs = shellState.settingsCatalogs.connectorSecretConfigs || {};
  if (force || !shellState.settingsCatalogs.connectorSecretConfigs[connectorId]) {
    const secrets = await shellRequest("/secrets?kind=provider-api-key&provider=" + encodeURIComponent(connectorId)).catch(function() {
      return [];
    });
    shellState.settingsCatalogs.connectorSecretConfigs[connectorId] = (Array.isArray(secrets) ? secrets : []).find(function(secret) {
      return secret && secret.status === "present" && secret.metadata && secret.metadata.connectorId === connectorId;
    }) || (Array.isArray(secrets) ? secrets : [])[0] || null;
  }
  return shellState.settingsCatalogs.connectorSecretConfigs[connectorId];
}

async function loadPlaidAppConfig(force) {
  shellState.settingsCatalogs.plaidAppConfig = shellState.settingsCatalogs.plaidAppConfig || null;
  if (force || !shellState.settingsCatalogs.plaidAppConfig) {
    shellState.settingsCatalogs.plaidAppConfig = await shellRequest("/plaid/app").catch(function() {
      return {
        id: "plaid",
        environment: "sandbox",
        clientId: "",
        appSecretConfigured: false,
        products: workflowPlaidDefaultProducts(),
        countryCodes: ["US"],
        language: "en",
        status: "incomplete"
      };
    });
  }
  return shellState.settingsCatalogs.plaidAppConfig;
}

async function loadAppleDeveloperAppConfig(force) {
  shellState.settingsCatalogs.appleDeveloperAppConfig = shellState.settingsCatalogs.appleDeveloperAppConfig || null;
  if (force || !shellState.settingsCatalogs.appleDeveloperAppConfig) {
    shellState.settingsCatalogs.appleDeveloperAppConfig = await shellRequest("/apple-developer/app").catch(function() {
      return {
        id: "apple-developer",
        keyId: "",
        issuerId: "",
        teamId: "",
        bundleIds: [],
        apiBaseUrl: "https://api.appstoreconnect.apple.com",
        privateKeyConfigured: false,
        status: "incomplete"
      };
    });
  }
  return shellState.settingsCatalogs.appleDeveloperAppConfig;
}

async function loadPlaidConnections(force) {
  shellState.settingsCatalogs.plaidConnections = shellState.settingsCatalogs.plaidConnections || { connections: [] };
  if (force || !shellState.settingsCatalogs.plaidConnections) {
    shellState.settingsCatalogs.plaidConnections = await shellRequest("/plaid/connections").catch(function() {
      return { connections: [] };
    });
  }
  return shellState.settingsCatalogs.plaidConnections;
}

function connectorsSettingsHtml(values) {
  const activeConnectorId = shellState.settings.connectors && shellState.settings.connectors.activeConnectorId
    ? shellState.settings.connectors.activeConnectorId
    : "";
  if (!activeConnectorId) {
    return connectorCatalogHtml(values);
  }
  if (activeConnectorId === "gmail") {
    return gmailConnectorSettingsHtml(values);
  }
  if (activeConnectorId === "telegram") {
    return telegramConnectorSettingsHtml(values);
  }
  if (activeConnectorId === "apple-developer") {
    return appleDeveloperConnectorSettingsHtml(values);
  }
  if (activeConnectorId === "plaid") {
    return plaidConnectorSettingsHtml(values);
  }
  if (workflowOAuthConnectorIds().indexOf(activeConnectorId) >= 0) {
    return standardOAuthConnectorSettingsHtml(activeConnectorId, values);
  }
  return connectorPlaceholderSettingsHtml(activeConnectorId);
}

function connectorCatalogHtml(values) {
  const connectors = connectorCatalogEntries(values);
  const configured = connectors.filter(function(connector) { return connector.configured; });
  const remainingAll = connectors.filter(function(connector) { return !connector.configured; });
  const remaining = connectorCatalogFilteredConnectors(remainingAll);
  return "<section class='connector-catalog'>" +
    connectorCatalogSectionHtml("Configured connectors", configured, "Configured connectors appear first and are the only connector apps available inside workflow setup.", { kind: "configured" }) +
    connectorCatalogSectionHtml("Available connectors", remaining, "Connectors added here can be configured for Aegis workflows as we add their setup screens.", { kind: "available", allConnectors: remainingAll }) +
  "</section>";
}

function connectorCatalogSectionHtml(title, connectors, emptyText, options) {
  const sectionKind = options && options.kind ? options.kind : "";
  const allConnectors = options && Array.isArray(options.allConnectors) ? options.allConnectors : connectors;
  return "<section class='connector-catalog-section' data-connector-catalog-section='" + escapeAttr(sectionKind) + "'>" +
    "<header class='connector-catalog-section-head'><div><h4>" + escapeHtml(title) + "</h4><p>" + escapeHtml(emptyText) + "</p></div>" +
      (sectionKind === "available" ? connectorCatalogControlsHtml(allConnectors, connectors.length) : "") +
    "</header>" +
    "<div data-connector-catalog-results>" + connectorCatalogResultsHtml(connectors, sectionKind, allConnectors.length) + "</div>" +
  "</section>";
}

function connectorCatalogResultsHtml(connectors, sectionKind, totalCount) {
  if (connectors.length === 0) {
    const state = connectorCatalogState();
    const filtered = sectionKind === "available" && (state.search || state.category && state.category !== "all");
    const emptyText = sectionKind === "configured"
      ? "No connectors configured yet."
      : filtered
        ? "No connectors match the current filters."
        : totalCount === 0
          ? "No connectors available."
          : "No connectors match the current filters.";
    return "<div class='connector-catalog-empty'>" + escapeHtml(emptyText) + "</div>";
  }
  return "<div class='connector-catalog-grid'>" + connectors.map(connectorCatalogItemHtml).join("") + "</div>";
}

function connectorCatalogControlsHtml(connectors, visibleCount) {
  const state = connectorCatalogState();
  const category = state.category || "all";
  const hasFilters = Boolean(state.search || category !== "all");
  return "<div class='connector-catalog-tools'>" +
    "<label class='connector-catalog-search'><i class='fa-solid fa-magnifying-glass' aria-hidden='true'></i><input data-connector-catalog-search value='" + escapeAttr(state.search || "") + "' placeholder='Search connectors'></label>" +
    "<select data-connector-catalog-category aria-label='Filter available connectors by category'>" + connectorCatalogCategoryOptionsHtml(connectors, category) + "</select>" +
    "<button class='connector-catalog-filter-reset' type='button' data-connector-catalog-clear title='Clear connector filters'" + (hasFilters ? "" : " disabled") + "><i class='fa-solid fa-filter-circle-xmark' aria-hidden='true'></i></button>" +
    "<span class='connector-catalog-count' data-connector-catalog-count>" + escapeHtml(connectorCatalogCountText(visibleCount, connectors.length)) + "</span>" +
  "</div>";
}

function connectorCatalogCategoryOptionsHtml(connectors, selected) {
  const categories = connectorCatalogCategories(connectors);
  const selectedValue = selected || "all";
  return [{ value: "all", label: "All categories" }].concat(categories).map(function(category) {
    return "<option value='" + escapeAttr(category.value) + "'" + (category.value === selectedValue ? " selected" : "") + ">" + escapeHtml(category.label) + "</option>";
  }).join("");
}

function connectorCatalogCategories(connectors) {
  const order = ["communication", "developer", "productivity", "storage", "scheduling", "data", "analytics", "financial", "marketing", "payments", "commerce", "social", "media", "fitness"];
  const seen = new Set();
  connectors.forEach(function(connector) {
    if (connector.category) {
      seen.add(connector.category);
    }
  });
  return Array.from(seen).sort(function(left, right) {
    const leftIndex = order.indexOf(left);
    const rightIndex = order.indexOf(right);
    if (leftIndex >= 0 || rightIndex >= 0) {
      return (leftIndex >= 0 ? leftIndex : 999) - (rightIndex >= 0 ? rightIndex : 999);
    }
    return left.localeCompare(right);
  }).map(function(value) {
    return { value: value, label: connectorCatalogCategoryLabel(value) };
  });
}

function connectorCatalogCategoryLabel(category) {
  const labels = {
    communication: "Communication",
    developer: "Developer",
    productivity: "Productivity",
    storage: "Storage",
    scheduling: "Scheduling",
    data: "Data",
    analytics: "Analytics",
    financial: "Financial",
    marketing: "Marketing",
    payments: "Payments",
    commerce: "Commerce",
    social: "Social",
    media: "Media",
    fitness: "Fitness"
  };
  return labels[category] || titleCase(category);
}

function connectorCatalogState() {
  shellState.settings.connectors = shellState.settings.connectors || {};
  shellState.settings.connectors.catalog = shellState.settings.connectors.catalog || { search: "", category: "all" };
  return shellState.settings.connectors.catalog;
}

function connectorCatalogFilteredConnectors(connectors) {
  const state = connectorCatalogState();
  const search = String(state.search || "").trim().toLowerCase();
  const category = state.category || "all";
  return connectors.filter(function(connector) {
    if (category !== "all" && connector.category !== category) {
      return false;
    }
    if (!search) {
      return true;
    }
    return connectorCatalogSearchText(connector).indexOf(search) >= 0;
  });
}

function connectorCatalogSearchText(connector) {
  return [
    connector.id,
    connector.name,
    connector.description,
    connector.category,
    connectorCatalogCategoryLabel(connector.category || "")
  ].filter(Boolean).join(" ").toLowerCase();
}

function connectorCatalogCountText(visibleCount, totalCount) {
  if (totalCount === 0) {
    return "0 connectors";
  }
  if (visibleCount === totalCount) {
    return String(totalCount) + " connector" + (totalCount === 1 ? "" : "s");
  }
  return String(visibleCount) + " of " + String(totalCount);
}

function setConnectorCatalogSearch(value) {
  const state = connectorCatalogState();
  state.search = value || "";
  refreshConnectorCatalogAvailable();
}

function setConnectorCatalogCategory(value) {
  const state = connectorCatalogState();
  state.category = value || "all";
  refreshConnectorCatalogAvailable();
}

function clearConnectorCatalogFilters() {
  const state = connectorCatalogState();
  state.search = "";
  state.category = "all";
  renderSettingsDetail();
}

function refreshConnectorCatalogAvailable() {
  const section = document.querySelector("[data-connector-catalog-section='available']");
  if (!section) {
    renderSettingsDetail();
    return;
  }
  const connectors = connectorCatalogEntries(shellState.settings.draft || {}).filter(function(connector) { return !connector.configured; });
  const visible = connectorCatalogFilteredConnectors(connectors);
  const results = section.querySelector("[data-connector-catalog-results]");
  const count = section.querySelector("[data-connector-catalog-count]");
  const reset = section.querySelector("[data-connector-catalog-clear]");
  if (results) {
    results.innerHTML = connectorCatalogResultsHtml(visible, "available", connectors.length);
  }
  if (count) {
    count.textContent = connectorCatalogCountText(visible.length, connectors.length);
  }
  if (reset) {
    const state = connectorCatalogState();
    reset.disabled = !(state.search || state.category && state.category !== "all");
  }
}

function connectorCatalogItemHtml(connector) {
  const clickable = workflowOAuthConnectorIds().indexOf(connector.id) >= 0 || connector.id === "telegram" || connector.id === "plaid" || connector.id === "apple-developer";
  return "<button class='connector-catalog-item" + (connector.configured ? " configured" : "") + (clickable ? "" : " disabled") + "' type='button' data-connector-open='" + escapeAttr(connector.id) + "'" + (clickable ? "" : " disabled") + ">" +
    connectorProductMarkHtml(connector) +
    "<span class='connector-catalog-copy'><b>" + escapeHtml(connector.name) + "</b><small>" + escapeHtml(connector.description) + "</small></span>" +
    "<span class='connector-status-pill " + (connector.configured ? "is-ready" : "is-needed") + "'>" + escapeHtml(connector.configured ? "Configured" : connector.statusLabel || "Not configured") + "</span>" +
  "</button>";
}

function connectorProductMarkHtml(connector) {
  const className = "connector-product-mark " + escapeAttr(connector.brandClass || "");
  if (connector.iconSrc) {
    return "<span class='" + className + "'><img src='" + escapeAttr(connector.iconSrc) + "' alt='' aria-hidden='true'></span>";
  }
  return "<span class='" + className + "'><i class='" + escapeAttr(connector.icon) + "' aria-hidden='true'></i></span>";
}

function connectorCatalogEntries(values) {
  const gmailConfigured = connectorCatalogConfigured(values, "gmail");
  return [
    { id: "gmail", name: "Gmail", category: "communication", icon: "fa-brands fa-google", iconSrc: "/assets/connectors/gmail.svg", brandClass: "gmail", configured: gmailConfigured, statusLabel: "Set up", description: "Read, parse, draft, and process Gmail messages in workflows." },
    { id: "plaid", name: "Plaid", category: "financial", icon: "fa-solid fa-building-columns", iconSrc: "/assets/connectors/plaid.svg", brandClass: "plaid", configured: connectorCatalogConfigured(values, "plaid"), statusLabel: "Set up", description: "Connect financial accounts for transaction and balance workflows." },
    { id: "bitly", name: "Bitly", category: "marketing", icon: "fa-solid fa-link", iconSrc: "/assets/connectors/bitly.svg", brandClass: "bitly", configured: connectorCatalogConfigured(values, "bitly"), statusLabel: "Set up", description: "Shorten, expand, and track campaign links." },
    { id: "google-drive", name: "Google Drive", category: "storage", icon: "fa-brands fa-google-drive", iconSrc: "/assets/connectors/google-drive.svg", brandClass: "google-drive", configured: connectorCatalogConfigured(values, "google-drive"), statusLabel: "Set up", description: "Read and write files, folders, and shared workspace documents." },
    { id: "google-analytics", name: "Google Analytics", category: "analytics", icon: "fa-brands fa-google", iconSrc: "/assets/connectors/google-analytics.svg", brandClass: "google-analytics", configured: connectorCatalogConfigured(values, "google-analytics"), statusLabel: "Set up", description: "Query traffic, events, conversions, and audience reporting data." },
    { id: "google-calendar", name: "Google Calendar", category: "scheduling", icon: "fa-regular fa-calendar", iconSrc: "/assets/connectors/google-calendar.svg", brandClass: "google-calendar", configured: connectorCatalogConfigured(values, "google-calendar"), statusLabel: "Set up", description: "Read and create calendar events, attendees, and scheduling workflows." },
    { id: "google-chat", name: "Google Chat", category: "communication", icon: "fa-brands fa-google", iconSrc: "/assets/connectors/google-chat.svg", brandClass: "google-chat", configured: connectorCatalogConfigured(values, "google-chat"), statusLabel: "Set up", description: "Send messages and coordinate Google Workspace conversations." },
    { id: "google-meet", name: "Google Meet", category: "communication", icon: "fa-solid fa-video", iconSrc: "/assets/connectors/google-meet-color.png", brandClass: "google-meet", configured: connectorCatalogConfigured(values, "google-meet"), statusLabel: "Set up", description: "Create meeting spaces, read conference records, and fetch Meet artifacts." },
    { id: "google-docs", name: "Google Docs", category: "productivity", icon: "fa-regular fa-file-lines", iconSrc: "/assets/connectors/google-docs.svg", brandClass: "google-docs", configured: connectorCatalogConfigured(values, "google-docs"), statusLabel: "Set up", description: "Read, draft, and update Google documents." },
    { id: "google-sheets", name: "Google Sheets", category: "data", icon: "fa-solid fa-table-cells", iconSrc: "/assets/connectors/google-sheets-trigger.svg", brandClass: "google-sheets", configured: connectorCatalogConfigured(values, "google-sheets"), statusLabel: "Set up", description: "Read, update, and trigger workflows from spreadsheets." },
    { id: "google-slides", name: "Google Slides", category: "productivity", icon: "fa-regular fa-window-maximize", iconSrc: "/assets/connectors/google-slides.svg", brandClass: "google-slides", configured: connectorCatalogConfigured(values, "google-slides"), statusLabel: "Set up", description: "Create and update presentations from workflow outputs." },
    { id: "slack", name: "Slack", category: "communication", icon: "fa-brands fa-slack", iconSrc: "/assets/connectors/slack.svg", brandClass: "slack", configured: connectorCatalogConfigured(values, "slack"), statusLabel: "Set up", description: "Watch channels, send messages, and route team notifications." },
    { id: "github", name: "GitHub", category: "developer", icon: "fa-brands fa-github", iconSrc: "/assets/connectors/github.svg", brandClass: "github", configured: connectorCatalogConfigured(values, "github"), statusLabel: "Set up", description: "Connect repo access for issues, pull requests, code search, and webhook-driven workflows." },
    { id: "gitlab", name: "GitLab", category: "developer", icon: "fa-brands fa-gitlab", iconSrc: "/assets/connectors/gitlab.svg", brandClass: "gitlab", configured: connectorCatalogConfigured(values, "gitlab"), statusLabel: "Set up", description: "Connect GitLab projects, merge requests, issues, and API-backed workflows." },
    { id: "apple-developer", name: "Apple Developer", category: "developer", icon: "fa-brands fa-apple", iconSrc: "/assets/connectors/apple-developer.svg", brandClass: "apple-developer", configured: connectorCatalogConfigured(values, "apple-developer"), statusLabel: "Set up", description: "Store App Store Connect API keys for deployment automation." },
    { id: "jira", name: "Jira", category: "productivity", icon: "fa-brands fa-jira", iconSrc: "/assets/connectors/jira-software.svg", brandClass: "jira", configured: connectorCatalogConfigured(values, "jira"), statusLabel: "Set up", description: "Create and update issues, projects, and workflow tickets." },
    { id: "linkedin", name: "LinkedIn", category: "social", icon: "fa-brands fa-linkedin", iconSrc: "/assets/connectors/linkedin-social.svg", brandClass: "linkedin", configured: connectorCatalogConfigured(values, "linkedin"), statusLabel: "Set up", description: "Manage professional social posts, leads, and company activity." },
    { id: "mailchimp", name: "Mailchimp", category: "marketing", icon: "fa-solid fa-envelope-open-text", iconSrc: "/assets/connectors/mailchimp.svg", brandClass: "mailchimp", configured: connectorCatalogConfigured(values, "mailchimp"), statusLabel: "Set up", description: "Coordinate campaigns, audiences, and marketing automations." },
    { id: "microsoft-teams", name: "Microsoft Teams", category: "communication", icon: "fa-brands fa-microsoft", brandClass: "microsoft", configured: connectorCatalogConfigured(values, "microsoft-teams"), statusLabel: "Set up", description: "Send messages and coordinate Microsoft 365 workstreams." },
    { id: "notion", name: "Notion", category: "productivity", icon: "fa-solid fa-n", iconSrc: "/assets/connectors/notion.svg", brandClass: "notion", configured: connectorCatalogConfigured(values, "notion"), statusLabel: "Set up", description: "Read and update pages, databases, and structured workspace notes." },
    { id: "microsoft-excel", name: "Microsoft Excel", category: "data", icon: "fa-solid fa-table", iconSrc: "/assets/connectors/microsoft-excel.svg", brandClass: "excel", configured: connectorCatalogConfigured(values, "microsoft-excel"), statusLabel: "Set up", description: "Read and update workbooks, sheets, tables, and reporting data." },
    { id: "calendly", name: "Calendly", category: "scheduling", icon: "fa-regular fa-calendar-check", iconSrc: "/assets/connectors/calendly_ef9e093425.svg", brandClass: "calendly", configured: connectorCatalogConfigured(values, "calendly"), statusLabel: "Set up", description: "Read scheduling data, event types, invitees, and webhook-backed scheduling workflows." },
    { id: "paypal", name: "PayPal", category: "payments", icon: "fa-brands fa-paypal", iconSrc: "/assets/connectors/paypal-trigger.svg", brandClass: "paypal", configured: connectorCatalogConfigured(values, "paypal"), statusLabel: "Set up", description: "React to payments, invoices, subscriptions, and commerce events." },
    { id: "shopify", name: "Shopify", category: "commerce", icon: "fa-brands fa-shopify", iconSrc: "/assets/connectors/shopify.svg", brandClass: "shopify", configured: connectorCatalogConfigured(values, "shopify"), statusLabel: "Set up", description: "Work with orders, products, customers, and storefront workflows." },
    { id: "spotify", name: "Spotify", category: "media", icon: "fa-brands fa-spotify", iconSrc: "/assets/connectors/spotify.svg", brandClass: "spotify", configured: connectorCatalogConfigured(values, "spotify"), statusLabel: "Set up", description: "Read playlists, tracks, artists, and playback metadata." },
    { id: "strava", name: "Strava", category: "fitness", icon: "fa-solid fa-person-running", iconSrc: "/assets/connectors/strava-trigger.svg", brandClass: "strava", configured: connectorCatalogConfigured(values, "strava"), statusLabel: "Set up", description: "Process activities, athlete data, routes, and webhook events." },
    { id: "stripe", name: "Stripe", category: "payments", icon: "fa-brands fa-stripe", iconSrc: "/assets/connectors/stripe-trigger.svg", brandClass: "stripe", configured: connectorCatalogConfigured(values, "stripe"), statusLabel: "Set up", description: "React to charges, subscriptions, customers, and billing events." },
    { id: "telegram", name: "Telegram", category: "communication", icon: "fa-brands fa-telegram", iconSrc: "/assets/connectors/telegram-trigger.svg", brandClass: "telegram", configured: connectorCatalogConfigured(values, "telegram"), statusLabel: "Set up", description: "Trigger workflows from Telegram messages and send bot replies." },
    { id: "whatsapp", name: "WhatsApp", category: "communication", icon: "fa-brands fa-whatsapp", iconSrc: "/assets/connectors/whatsapp-business-cloud.svg", brandClass: "whatsapp", configured: connectorCatalogConfigured(values, "whatsapp"), statusLabel: "Set up", description: "Send and receive WhatsApp Business Cloud messages." },
    { id: "facebook", name: "Facebook", category: "social", icon: "fa-brands fa-facebook", iconSrc: "/assets/connectors/facebook.svg", brandClass: "facebook", configured: connectorCatalogConfigured(values, "facebook"), statusLabel: "Set up", description: "Coordinate pages, posts, leads, and social workflow events." },
    { id: "instagram", name: "Instagram", category: "social", icon: "fa-brands fa-instagram", iconSrc: "/assets/connectors/instagram.svg", brandClass: "instagram", configured: connectorCatalogConfigured(values, "instagram"), statusLabel: "Set up", description: "Coordinate media, comments, insights, and creator workflows." },
    { id: "youtube", name: "YouTube", category: "media", icon: "fa-brands fa-youtube", iconSrc: "/assets/connectors/youtube.svg", brandClass: "youtube", configured: connectorCatalogConfigured(values, "youtube"), statusLabel: "Set up", description: "Work with channels, videos, comments, and publishing workflows." },
    { id: "twitter-x", name: "Twitter / X", category: "social", icon: "fa-brands fa-x-twitter", iconSrc: "/assets/connectors/twitter-x.svg", brandClass: "twitter-x", configured: connectorCatalogConfigured(values, "twitter-x"), statusLabel: "Set up", description: "Coordinate posts, replies, mentions, and social monitoring." },
    { id: "discord", name: "Discord", category: "communication", icon: "fa-brands fa-discord", iconSrc: "/assets/connectors/discord.svg", brandClass: "discord", configured: connectorCatalogConfigured(values, "discord"), statusLabel: "Set up", description: "Listen to channels, post messages, and coordinate community workflows." },
    { id: "linear", name: "Linear", category: "developer", icon: "fa-solid fa-diamond", iconSrc: "/assets/connectors/linear.svg", brandClass: "linear", configured: connectorCatalogConfigured(values, "linear"), statusLabel: "Set up", description: "Track issues, projects, cycles, and product engineering workflows." },
    { id: "zoom", name: "Zoom", category: "communication", icon: "fa-solid fa-video", iconSrc: "/assets/connectors/zoom.svg", brandClass: "zoom", configured: connectorCatalogConfigured(values, "zoom"), statusLabel: "Set up", description: "Coordinate meetings, webinars, recordings, and meeting workflows." }
  ];
}

function connectorCatalogConfigured(values, connectorId) {
  if (values && Boolean(values[connectorId + "Configured"])) {
    return true;
  }
  if (connectorId === "telegram") {
    const secret = shellState.settingsCatalogs.connectorSecretConfigs && shellState.settingsCatalogs.connectorSecretConfigs.telegram;
    return Boolean(secret && secret.status === "present");
  }
  if (connectorId === "plaid") {
    const config = shellState.settingsCatalogs.plaidAppConfig || {};
    return Boolean(config.appSecretConfigured);
  }
  if (connectorId === "apple-developer") {
    const config = shellState.settingsCatalogs.appleDeveloperAppConfig || {};
    return Boolean(config.privateKeyConfigured);
  }
  const config = shellState.settingsCatalogs.oauthAppConfigs && shellState.settingsCatalogs.oauthAppConfigs[connectorId] ? shellState.settingsCatalogs.oauthAppConfigs[connectorId] : null;
  return Boolean(config && config.clientSecretConfigured);
}

function openConnectorConfig(connectorId) {
  if (workflowOAuthConnectorIds().indexOf(connectorId) < 0 && connectorId !== "telegram" && connectorId !== "plaid" && connectorId !== "apple-developer") {
    return;
  }
  shellState.settings.connectors = shellState.settings.connectors || {};
  shellState.settings.connectors.activeConnectorId = connectorId;
  renderSettingsDetail();
}

function connectorPlaceholderSettingsHtml(connectorId) {
  const connector = connectorCatalogEntries(shellState.settings.draft || {}).find(function(item) { return item.id === connectorId; });
  return "<section class='connector-placeholder'>" +
    "<div class='connector-empty-state'><i class='" + escapeAttr(connector ? connector.icon : "fa-solid fa-plug") + "' aria-hidden='true'></i><div><b>" + escapeHtml(connector ? connector.name : "Connector") + "</b><p>Configuration for this connector has not been added yet.</p></div></div>" +
  "</section>";
}

function gmailConnectorSettingsHtml(values) {
  const configured = values.gmailConfigured ? "Configured" : "Not configured";
  const accounts = workflowVisibleOAuthConnectorAccounts(Array.isArray(shellState.settingsCatalogs.oauthAccounts) ? shellState.settingsCatalogs.oauthAccounts : []);
  const defaultScopes = workflowGmailSupportedScopes().map(function(scope) { return scope.value; });
  const scopes = String(values.gmailScopes || defaultScopes.join(" ")).split(/\\s+/).filter(Boolean);
  const redirectUri = values.gmailRedirectUri || window.location.origin + "/oauth/callback";
  return "<form class='settings-detail-form connectors-settings-form'>" +
    "<section class='settings-field-group connector-settings-card'>" +
      "<header class='connector-settings-header'>" +
        "<div class='connector-product-mark gmail'><img src='/assets/connectors/gmail.svg' alt='' aria-hidden='true'></div>" +
        "<div><h4>Gmail OAuth app</h4><p>Configure the Google OAuth client once. Workflow nodes only ask users to connect or choose an account.</p></div>" +
        "<span class='connector-status-pill " + (values.gmailConfigured ? "is-ready" : "is-needed") + "'><i class='fa-solid " + (values.gmailConfigured ? "fa-circle-check" : "fa-triangle-exclamation") + "' aria-hidden='true'></i>" + configured + "</span>" +
      "</header>" +
      connectorAppSummaryHtml("gmail", values) +
      "<div class='connector-credential-grid'>" +
        googleCredentialSourceFieldHtml("gmail", values) +
        settingsPreferenceFieldHtml({ type: "text", name: "gmailClientId", label: "OAuth client ID", defaultValue: values.gmailClientId || "", hint: configured, helpId: "gmail-help-client-id" }, values) +
        settingsPreferenceFieldHtml({ type: "password", name: "gmailClientSecret", label: "OAuth client secret", defaultValue: "", hint: values.gmailConfigured ? "Enter only when rotating it." : "Required before Gmail accounts can sign in.", helpId: "gmail-help-client-secret" }, values) +
      "</div>" +
      "<div class='connector-authorization-grid'>" +
        connectorReadonlyFieldHtml({ name: "gmailRedirectUri", label: "Redirect URI", value: redirectUri, hint: "Register this exact callback URL in the Google Cloud OAuth client.", helpId: "gmail-help-redirect-uri" }) +
        connectorScopesChecklistHtml(scopes) +
      "</div>" +
      connectorSaveActionHtml("Gmail", values.gmailConfigured) +
      "<div class='connector-account-list'><div class='connector-account-list-head'><h4>Connected Gmail Accounts</h4><button class='connector-account-add-button' type='button' data-workflow-gmail-connect" + (values.gmailConfigured ? "" : " disabled") + " aria-label='Connect Gmail account' data-workflow-tooltip='Connect Gmail account'><i class='fa-solid fa-plus' aria-hidden='true'></i></button></div>" +
        (accounts.length === 0 ? "<div class='connector-empty-state'><i class='fa-regular fa-circle-user' aria-hidden='true'></i><div><b>No accounts connected</b><p>Save the app, then connect the Gmail account this workflow should read.</p></div></div>" : accounts.map(function(account) {
          const confirmRevoke = shellState.settings.connectors && shellState.settings.connectors.pendingRevokeAccountId === account.id;
          const needsReconnect = account.status && account.status !== "connected" && account.status !== "authorization-pending";
          return "<article class='connector-account-card'>" +
            "<div><b>" + escapeHtml(gmailAccountDisplayName(account)) + "</b><small>" + escapeHtml(gmailAccountMetaText(account)) + "</small></div>" +
            "<div class='connector-account-actions'>" +
              (needsReconnect ? "<button class='connector-account-icon-button' type='button' data-workflow-oauth-reconnect-account='" + escapeAttr(account.id || "") + "' data-workflow-oauth-reconnect-connector='gmail' aria-label='Reconnect " + escapeAttr(gmailAccountDisplayName(account)) + "' data-workflow-tooltip='Reconnect'><i class='fa-solid fa-plug' aria-hidden='true'></i></button>" : "<button class='connector-account-icon-button' type='button' data-workflow-refresh-gmail-accounts aria-label='Refresh Gmail account' data-workflow-tooltip='Refresh'><i class='fa-solid fa-rotate' aria-hidden='true'></i></button>") +
              "<button class='connector-account-icon-button' type='button' data-workflow-revoke-gmail-account='" + escapeAttr(account.id) + "' aria-label='" + escapeAttr(confirmRevoke ? "Confirm revoke" : "Revoke") + "' data-workflow-tooltip='" + escapeAttr(confirmRevoke ? "Confirm revoke" : "Revoke") + "'><i class='fa-solid " + (confirmRevoke ? "fa-circle-check" : "fa-plug-circle-xmark") + "' aria-hidden='true'></i></button></div>" +
          "</article>";
        }).join("")) +
      "</div>" +
    "</section>" +
    gmailConnectorGuideHtml(values, scopes) +
  "</form>";
}

function telegramConnectorSettingsHtml(values) {
  const configured = values.telegramConfigured ? "Configured" : "Not configured";
  return "<form class='settings-detail-form connectors-settings-form'>" +
    "<section class='settings-field-group connector-settings-card'>" +
      "<header class='connector-settings-header'>" +
        connectorProductMarkHtml({ icon: "fa-brands fa-telegram", iconSrc: "/assets/connectors/telegram-trigger.svg", brandClass: "telegram" }) +
        "<div><h4>Telegram bot token</h4><p>Store one bot token for Telegram workflow triggers and bot API actions.</p></div>" +
        "<span class='connector-status-pill " + (values.telegramConfigured ? "is-ready" : "is-needed") + "'><i class='fa-solid " + (values.telegramConfigured ? "fa-circle-check" : "fa-triangle-exclamation") + "' aria-hidden='true'></i>" + configured + "</span>" +
      "</header>" +
      "<div class='connector-credential-grid'>" +
        settingsPreferenceFieldHtml({ type: "password", name: "telegramBotToken", label: "Bot token", defaultValue: "", hint: values.telegramConfigured ? "Enter only when rotating it." : "Create a bot with BotFather, then paste its token.", helpId: "telegram-help-bot-token" }, values) +
      "</div>" +
      "<div class='connector-action-row'><button class='settings-save-button' type='button' data-connectors-save><i class='fa-solid fa-floppy-disk' aria-hidden='true'></i> Save Telegram token</button></div>" +
    "</section>" +
    "<aside class='connector-guide-panel' aria-label='Telegram connector setup guide'>" +
      "<header id='telegram-help-overview'><span><i class='fa-brands fa-telegram' aria-hidden='true'></i></span><div><h4>Telegram setup guide</h4><p>Create a bot, then save the generated token here.</p></div></header>" +
      "<nav aria-label='Telegram setup sections'><a href='#telegram-help-bot-token'>Bot token</a><a href='#telegram-help-docs'>Bot API</a></nav>" +
      "<section id='telegram-help-bot-token' class='connector-guide-section'><h5>1. Create a bot</h5><p>Use BotFather in Telegram to create a bot and copy the token.</p></section>" +
      "<section id='telegram-help-docs' class='connector-guide-section'><h5>2. Use Bot API methods</h5><p>The token is stored locally as a provider API key for Telegram workflow actions.</p><div class='connector-guide-links'><a href='https://core.telegram.org/bots/api' target='_blank' rel='noreferrer'>Telegram Bot API docs</a></div></section>" +
    "</aside>" +
  "</form>";
}

function appleDeveloperConnectorSettingsHtml(values) {
  const configured = values.appleDeveloperConfigured ? "Configured" : "Not configured";
  const bundleIds = String(values.appleDeveloperBundleIds || "").split(/[\\n,]+/).map(function(value) { return value.trim(); }).filter(Boolean);
  const check = appleDeveloperCheckState();
  const checking = check.status === "running";
  return "<form class='settings-detail-form connectors-settings-form'>" +
    "<section class='settings-field-group connector-settings-card'>" +
      "<header class='connector-settings-header'>" +
        connectorProductMarkHtml({ icon: "fa-brands fa-apple", iconSrc: "/assets/connectors/apple-developer.svg", brandClass: "apple-developer" }) +
        "<div><h4>Apple Developer API key</h4><p>Store one App Store Connect API key for deployment workflows.</p></div>" +
        "<span class='connector-status-pill " + (values.appleDeveloperConfigured ? "is-ready" : "is-needed") + "'><i class='fa-solid " + (values.appleDeveloperConfigured ? "fa-circle-check" : "fa-triangle-exclamation") + "' aria-hidden='true'></i>" + configured + "</span>" +
      "</header>" +
      appleDeveloperAppSummaryHtml(values, bundleIds) +
      "<div class='connector-credential-grid'>" +
        settingsPreferenceFieldHtml({ type: "text", name: "appleDeveloperKeyId", label: "Key ID", defaultValue: values.appleDeveloperKeyId || "", hint: "App Store Connect API key identifier.", helpId: "apple-developer-help-key-id" }, values) +
        settingsPreferenceFieldHtml({ type: "text", name: "appleDeveloperIssuerId", label: "Issuer ID", defaultValue: values.appleDeveloperIssuerId || "", hint: "Issuer UUID from Users and Access > Integrations.", helpId: "apple-developer-help-issuer-id" }, values) +
        settingsPreferenceFieldHtml({ type: "text", name: "appleDeveloperTeamId", label: "Team ID", defaultValue: values.appleDeveloperTeamId || "", hint: "Apple Developer team used by signing and deployment workflows.", helpId: "apple-developer-help-team-id" }, values) +
        settingsPreferenceFieldHtml({ type: "text", name: "appleDeveloperTeamName", label: "Team name", defaultValue: values.appleDeveloperTeamName || "", hint: "Optional display name for workflow prompts." }, values) +
        settingsPreferenceFieldHtml({ type: "text", name: "appleDeveloperAppAppleId", label: "App Apple ID", defaultValue: values.appleDeveloperAppAppleId || "", hint: "Optional numeric App Store Connect app ID." }, values) +
        settingsPreferenceFieldHtml({ type: "text", name: "appleDeveloperApiBaseUrl", label: "API base URL", defaultValue: values.appleDeveloperApiBaseUrl || "https://api.appstoreconnect.apple.com", hint: "Leave as the App Store Connect API base URL." }, values) +
        settingsPreferenceFieldHtml({ type: "textarea", name: "appleDeveloperPrivateKey", label: ".p8 private key", defaultValue: "", hint: values.appleDeveloperConfigured ? "Enter only when rotating the key." : "Paste the full private key downloaded from App Store Connect.", helpId: "apple-developer-help-private-key" }, values) +
        settingsPreferenceFieldHtml({ type: "textarea", name: "appleDeveloperBundleIds", label: "Bundle IDs", defaultValue: values.appleDeveloperBundleIds || "", hint: "One bundle identifier per line for workflow targeting." }, values) +
      "</div>" +
      "<div class='connector-action-row'><button class='settings-save-button' type='button' data-connectors-save><i class='fa-solid fa-floppy-disk' aria-hidden='true'></i> Save Apple Developer key</button><button class='settings-secondary-button' type='button' data-apple-developer-smoke-check" + (values.appleDeveloperConfigured && !checking ? "" : " disabled") + "><i class='fa-solid " + (checking ? "fa-spinner fa-spin" : "fa-vial-circle-check") + "' aria-hidden='true'></i> " + (checking ? "Checking" : "Run check") + "</button></div>" +
    "</section>" +
    appleDeveloperConnectorGuideHtml(values, bundleIds) +
    appleDeveloperCheckOverlayHtml() +
  "</form>";
}

function plaidConnectorSettingsHtml(values) {
  const configured = values.plaidConfigured ? "Configured" : "Not configured";
  const products = workflowPlaidNormalizeProducts(String(values.plaidProducts || workflowPlaidDefaultProducts().join(" ")).split(/\\s+/).filter(Boolean));
  const environment = workflowPlaidNormalizeEnvironment(values.plaidEnvironment);
  const health = plaidHealthText(values);
  return "<form class='settings-detail-form connectors-settings-form'>" +
    "<section class='settings-field-group connector-settings-card'>" +
      "<header class='connector-settings-header'>" +
        connectorProductMarkHtml({ icon: "fa-solid fa-building-columns", iconSrc: "/assets/connectors/plaid.svg", brandClass: "plaid" }) +
        "<div><h4>Plaid app</h4><p>Configure Plaid credentials for financial account linking, webhook intake, and scoped workflow access.</p></div>" +
        "<span class='connector-status-pill " + (values.plaidConfigured ? "is-ready" : "is-needed") + "'><i class='fa-solid " + (values.plaidConfigured ? "fa-circle-check" : "fa-triangle-exclamation") + "' aria-hidden='true'></i>" + configured + "</span>" +
      "</header>" +
      "<div class='connector-diagnostics'>" +
        "<span><b>Status</b><code>" + escapeHtml(health) + "</code></span>" +
        "<span><b>Environment</b><code>" + escapeHtml(environment) + "</code></span>" +
        "<span><b>Products</b><code>" + escapeHtml(products.join(", ")) + "</code></span>" +
        "<span><b>Last check</b><code>" + escapeHtml(plaidLastSmokeText(values)) + "</code></span>" +
      "</div>" +
      "<div class='connector-credential-grid'>" +
        connectorSelectFieldHtml({ name: "plaidEnvironment", label: "Environment", value: environment, options: workflowPlaidEnvironments(), hint: "Sandbox for local development; production credentials are operator-owned.", helpId: "plaid-help-environment" }) +
        settingsPreferenceFieldHtml({ type: "text", name: "plaidClientId", label: "Client ID", defaultValue: values.plaidClientId || "", hint: configured, helpId: "plaid-help-client-id" }, values) +
        plaidAppSecretFieldHtml(values) +
        settingsPreferenceFieldHtml({ type: "text", name: "plaidCountryCodes", label: "Country codes", defaultValue: values.plaidCountryCodes || "US", hint: "Space-separated ISO country codes.", helpId: "plaid-help-country-codes" }, values) +
      "</div>" +
      "<div class='connector-authorization-grid'>" +
        plaidUrlFieldHtml({ name: "plaidWebhookUrl", label: "Webhook URL", value: values.plaidWebhookUrl || "", hint: "Optional until webhook intake is exposed publicly.", helpId: "plaid-help-webhook-url", action: "webhook", actionLabel: "prefill URL" }) +
        plaidUrlFieldHtml({ name: "plaidRedirectUri", label: "Redirect URI", value: values.plaidRedirectUri || "", hint: "Optional for OAuth-style institution flows.", helpId: "plaid-help-redirect-uri", action: "redirect", actionLabel: "prefill URI" }) +
        settingsPreferenceFieldHtml({ type: "text", name: "plaidLanguage", label: "Language", defaultValue: values.plaidLanguage || "en", hint: "Plaid Link language code.", helpId: "plaid-help-language" }, values) +
        plaidProductsChecklistHtml(products) +
      "</div>" +
      (values.plaidLastError ? "<div class='connector-error-note'><i class='fa-solid fa-triangle-exclamation' aria-hidden='true'></i><span>" + escapeHtml(values.plaidLastError) + "</span></div>" : "") +
      "<div class='connector-action-row'><button class='settings-save-button' type='button' data-connectors-save><i class='fa-solid fa-floppy-disk' aria-hidden='true'></i> Save Plaid app</button><button class='settings-secondary-button' type='button' data-plaid-smoke-check" + (values.plaidConfigured ? "" : " disabled") + "><i class='fa-solid fa-vial-circle-check' aria-hidden='true'></i> Run check</button></div>" +
      plaidConnectionHierarchyHtml(values) +
    "</section>" +
    plaidConnectorGuideHtml(values, products) +
  "</form>";
}

function plaidAppSecretFieldHtml(values) {
  const hint = values.plaidConfigured ? "Plaid app secret is stored locally. Enter a new value only when rotating it." : "Paste the Plaid app secret from your Plaid dashboard before Link tokens can be created.";
  const help = "<a class='settings-help-link' href='#plaid-help-secret' aria-label='Show help for App secret'><i class='fa-solid fa-circle-info' aria-hidden='true'></i></a>";
  return "<label class='settings-field-row'><span><b>App secret" + help + "</b><small>" + escapeHtml(hint) + "</small></span>" +
    "<input type='password' name='plaidAppSecret' value='' autocomplete='new-password'>" +
    "<small class='settings-secret-helper'>This is the app secret issued by Plaid for this client ID.</small></label>";
}

function plaidUrlFieldHtml(field) {
  const help = field.helpId ? "<a class='settings-help-link' href='#" + escapeAttr(field.helpId) + "' aria-label='Show help for " + escapeAttr(field.label) + "'><i class='fa-solid fa-circle-info' aria-hidden='true'></i></a>" : "";
  return "<label class='settings-field-row'><span><b>" + escapeHtml(field.label) + help + "</b><small>" + escapeHtml(field.hint || "") + "</small></span>" +
    "<input type='text' name='" + escapeAttr(field.name) + "' value='" + escapeAttr(field.value || "") + "'>" +
    "<small class='settings-secret-helper'><a class='settings-inline-link-button' href='#' data-plaid-prefill-url='" + escapeAttr(field.action || "") + "'>" + escapeHtml(field.actionLabel || "prefill") + "</a></small></label>";
}

function plaidConnectionHierarchyHtml(values) {
  const hierarchy = shellState.settingsCatalogs.plaidConnections || { connections: [] };
  const connections = Array.isArray(hierarchy.connections) ? hierarchy.connections : [];
  return "<div class='connector-account-list plaid-account-hierarchy'><div class='connector-account-list-head'><h4>Linked institutions</h4><button class='connector-account-add-button' type='button' data-plaid-link-start" + (values.plaidConfigured ? "" : " disabled") + " aria-label='Connect Plaid institution' title='Connect Plaid institution'><i class='fa-solid fa-plus' aria-hidden='true'></i></button></div>" +
    (connections.length === 0
      ? "<div class='connector-empty-state'><i class='fa-solid fa-building-columns' aria-hidden='true'></i><div><b>" + escapeHtml(plaidLastLinkTitle(values)) + "</b><p>" + escapeHtml(plaidLastLinkText(values)) + "</p></div></div>"
      : connections.map(plaidConnectionCardHtml).join("")) +
  "</div>";
}

function plaidConnectionCardHtml(entry) {
  const connection = entry && entry.connection ? entry.connection : {};
  const items = entry && Array.isArray(entry.items) ? entry.items : [];
  return "<article class='plaid-connection-card'>" +
    "<header><div><h5>" + escapeHtml(connection.label || "Plaid connection") + "</h5><p>" + escapeHtml(connection.ownerScope || "user") + " · " + escapeHtml(connection.updatedAt || "Linked") + "</p></div><span class='connector-status-pill is-ready'><i class='fa-solid fa-circle-check' aria-hidden='true'></i>Active</span></header>" +
    "<div class='plaid-item-list'>" + (items.length ? items.map(plaidItemCardHtml).join("") : "<div class='connector-empty-state'><i class='fa-solid fa-building-columns' aria-hidden='true'></i><div><b>No active Items</b><p>Use the plus button to connect another institution.</p></div></div>") + "</div>" +
  "</article>";
}

function plaidItemCardHtml(entry) {
  const item = entry && entry.item ? entry.item : {};
  const accounts = entry && Array.isArray(entry.accounts) ? entry.accounts : [];
  const deletePending = plaidConnectorState().pendingLocalDeleteItemId === item.id;
  return "<section class='plaid-item-card'>" +
    "<header><div><h6>" + escapeHtml(item.institutionName || item.plaidItemId || "Plaid Item") + "</h6><p>" + escapeHtml((Array.isArray(item.availableProducts) ? item.availableProducts : []).join(", ") || "metadata") + "</p></div>" +
      "<span class='connector-status-pill " + escapeAttr(plaidItemStatusClass(item.status)) + "'><i class='fa-solid " + escapeAttr(plaidItemStatusIcon(item.status)) + "' aria-hidden='true'></i>" + escapeHtml(plaidItemStatusLabel(item.status)) + "</span></header>" +
    "<div class='plaid-account-grid'>" + (accounts.length ? accounts.map(plaidAccountCardHtml).join("") : "<div class='connector-empty-state'><i class='fa-solid fa-credit-card' aria-hidden='true'></i><div><b>No accounts found</b><p>Reconnect the Item if Plaid did not return accounts.</p></div></div>") + "</div>" +
    "<footer><button class='settings-secondary-button' type='button' data-plaid-item-disconnect='" + escapeAttr(item.id || "") + "'><i class='fa-solid fa-link-slash' aria-hidden='true'></i> Disconnect</button><button class='settings-secondary-button danger' type='button' data-plaid-item-delete-local='" + escapeAttr(item.id || "") + "'><i class='fa-regular " + (deletePending ? "fa-circle-check" : "fa-trash-can") + "' aria-hidden='true'></i> " + escapeHtml(deletePending ? "Confirm delete" : "Delete local data") + "</button></footer>" +
  "</section>";
}

function plaidAccountCardHtml(account) {
  const name = account.name || account.officialName || "Plaid account";
  const mask = account.mask ? "..." + account.mask : account.subtype || account.type || "account";
  return "<article class='plaid-account-card'>" +
    "<div><b>" + escapeHtml(name) + "</b><small>" + escapeHtml([mask, account.type, account.subtype].filter(Boolean).join(" · ")) + "</small></div>" +
    "<label class='plaid-account-toggle'><span>Workflow access</span><input type='checkbox' data-plaid-account-workflow-toggle='" + escapeAttr(account.id || "") + "'" + (account.workflowEnabled ? " checked" : "") + "></label>" +
  "</article>";
}

function connectorSelectFieldHtml(field) {
  return "<label class='settings-field-row'><span><b>" + escapeHtml(field.label) + "<a class='settings-help-link' href='#" + escapeAttr(field.helpId) + "' aria-label='Show help for " + escapeAttr(field.label) + "'><i class='fa-solid fa-circle-info' aria-hidden='true'></i></a></b><small>" + escapeHtml(field.hint || "") + "</small></span>" +
    "<select name='" + escapeAttr(field.name) + "'>" + field.options.map(function(option) {
      return "<option value='" + escapeAttr(option.value) + "'" + (option.value === field.value ? " selected" : "") + ">" + escapeHtml(option.label) + "</option>";
    }).join("") + "</select></label>";
}

function plaidProductsChecklistHtml(selectedProducts) {
  const selected = workflowPlaidNormalizeProducts(Array.isArray(selectedProducts) ? selectedProducts : []);
  return "<section class='settings-field-row connector-scopes-field'>" +
    "<span><b>Plaid products<a class='settings-help-link' href='#plaid-help-products' aria-label='Show help for Plaid products'><i class='fa-solid fa-circle-info' aria-hidden='true'></i></a></b><small>Initial workflows use metadata, balances, and transaction access.</small></span>" +
    "<input type='hidden' name='plaidProducts' value='" + escapeAttr(selected.join(" ")) + "'>" +
    "<details class='settings-checklist connector-scope-checklist'><summary>" + escapeHtml(checklistSummaryText(selected.map(workflowPlaidProductLabel))) + "</summary><div>" +
      workflowPlaidSupportedProducts().map(function(product) {
        return "<label><input type='checkbox' data-connector-scope-field='plaidProducts' data-checklist-label='" + escapeAttr(product.label) + "' value='" + escapeAttr(product.value) + "'" + (selected.indexOf(product.value) >= 0 ? " checked" : "") + ">" +
          "<span><b><i class='" + escapeAttr(product.icon) + "' aria-hidden='true'></i>" + escapeHtml(product.label) + "</b><small>" + escapeHtml(product.description) + "</small></span></label>";
      }).join("") +
    "</div></details>" +
  "</section>";
}

function googleCredentialSourceFieldHtml(connectorId, values) {
  if (!workflowOAuthConnectorUsesGoogleCredentials(connectorId)) {
    return "";
  }
  const options = googleCredentialSourceOptions(connectorId);
  if (options.length === 0) {
    return "";
  }
  const selected = values[connectorId + "CredentialSource"] || "";
  return "<label class='settings-field-row connector-credential-source-field'><span><b>Saved Google credentials<a class='settings-help-link' href='#" + escapeAttr(connectorId) + "-help-client-id' aria-label='Show help for saved Google credentials'><i class='fa-solid fa-circle-info' aria-hidden='true'></i></a></b><small>Reuse a Google Cloud OAuth client ID and secret already saved for another Google connector.</small></span>" +
    "<select name='" + escapeAttr(connectorId + "CredentialSource") + "' data-google-credential-source='" + escapeAttr(connectorId) + "'>" +
      "<option value=''>Enter credentials manually</option>" +
      options.map(function(option) {
        return "<option value='" + escapeAttr(option.connectorId) + "'" + (option.connectorId === selected ? " selected" : "") + ">" + escapeHtml(option.label) + "</option>";
      }).join("") +
    "</select><small class='settings-secret-helper'>Selecting one fills the client ID and copies the saved client secret on save.</small></label>";
}

function googleCredentialSourceOptions(connectorId) {
  const configs = shellState.settingsCatalogs.oauthAppConfigs || {};
  return workflowOAuthConnectorIds().filter(function(candidateId) {
    if (candidateId === connectorId || !workflowOAuthConnectorUsesGoogleCredentials(candidateId)) {
      return false;
    }
    const config = configs[candidateId] || {};
    return Boolean(config.clientId && config.clientSecretConfigured);
  }).map(function(candidateId) {
    const config = configs[candidateId] || {};
    const meta = workflowOAuthConnectorMeta(candidateId);
    return {
      connectorId: candidateId,
      label: meta.name + " · " + compactCredentialClientId(config.clientId)
    };
  });
}

function compactCredentialClientId(clientId) {
  const text = String(clientId || "");
  if (text.length <= 24) {
    return text;
  }
  return text.slice(0, 10) + "..." + text.slice(-10);
}

function connectorAppSummaryHtml(connectorId, values) {
  const configured = Boolean(values[connectorId + "Configured"]);
  if (!configured) {
    return "";
  }
  const config = shellState.settingsCatalogs.oauthAppConfigs && shellState.settingsCatalogs.oauthAppConfigs[connectorId] ? shellState.settingsCatalogs.oauthAppConfigs[connectorId] : {};
  const meta = workflowOAuthConnectorMeta(connectorId);
  const sourceLabel = connectorCredentialSourceLabel(connectorId, config, values);
  const scopes = workflowNormalizeScopesForConnector(connectorId, String(values[connectorId + "Scopes"] || (Array.isArray(config.scopes) ? config.scopes.join(" ") : "")).split(/\\s+/).filter(Boolean));
  const rows = [
    { label: "OAuth client", value: compactCredentialClientId(values[connectorId + "ClientId"] || config.clientId || "") },
    { label: "Secret", value: sourceLabel || "Stored locally" },
    { label: "Redirect", value: values[connectorId + "RedirectUri"] || config.redirectUri || window.location.origin + "/oauth/callback" },
    { label: "Scopes", value: connectorScopeSummaryText(connectorId, scopes) }
  ];
  if (values[connectorId + "UpdatedAt"] || config.updatedAt) {
    rows.push({ label: "Saved", value: compactDateTime(values[connectorId + "UpdatedAt"] || config.updatedAt) });
  }
  return "<section class='connector-app-summary' aria-label='" + escapeAttr(meta.name) + " configured app'>" +
    "<header><i class='fa-solid fa-circle-check' aria-hidden='true'></i><div><b>Configured app</b><small>One " + escapeHtml(meta.name) + " OAuth app is active for this connector. Edit the fields below only when changing the app or rotating the secret.</small></div></header>" +
    "<div>" + rows.map(function(row) {
      return "<span><b>" + escapeHtml(row.label) + "</b><small>" + escapeHtml(row.value || "Not set") + "</small></span>";
    }).join("") + "</div>" +
  "</section>";
}

function connectorCredentialSourceLabel(connectorId, config, values) {
  if (config.sourceConnectorId) {
    return "Copied from " + workflowOAuthConnectorMeta(config.sourceConnectorId).name;
  }
  const clientId = values[connectorId + "ClientId"] || config.clientId || "";
  if (!clientId || !workflowOAuthConnectorUsesGoogleCredentials(connectorId)) {
    return "";
  }
  const configs = shellState.settingsCatalogs.oauthAppConfigs || {};
  const match = workflowOAuthConnectorIds().find(function(candidateId) {
    if (candidateId === connectorId || !workflowOAuthConnectorUsesGoogleCredentials(candidateId)) {
      return false;
    }
    const candidate = configs[candidateId] || {};
    return candidate.clientSecretConfigured && candidate.clientId === clientId;
  });
  return match ? "Shared with " + workflowOAuthConnectorMeta(match).name : "";
}

function appleDeveloperAppSummaryHtml(values, bundleIds) {
  if (!values.appleDeveloperConfigured) {
    return "";
  }
  const rows = [
    { label: "Key ID", value: values.appleDeveloperKeyId || "Not set" },
    { label: "Issuer", value: compactCredentialClientId(values.appleDeveloperIssuerId || "") },
    { label: "Team", value: [values.appleDeveloperTeamName, values.appleDeveloperTeamId].filter(Boolean).join(" · ") || "Not set" },
    { label: "Bundles", value: bundleIds.length ? bundleIds.join(", ") : "Not set" }
  ];
  if (values.appleDeveloperLastSmokeStatus) {
    rows.push({ label: "Check", value: values.appleDeveloperLastSmokeStatus === "passed" ? "Passed" : "Failed" });
  }
  if (values.appleDeveloperUpdatedAt) {
    rows.push({ label: "Saved", value: compactDateTime(values.appleDeveloperUpdatedAt) });
  }
  return "<section class='connector-app-summary' aria-label='Apple Developer configured key'>" +
    "<header><i class='fa-solid fa-circle-check' aria-hidden='true'></i><div><b>Configured API key</b><small>Deployment workflows can use this App Store Connect API key for authenticated Apple API requests.</small></div></header>" +
    "<div>" + rows.map(function(row) {
      return "<span><b>" + escapeHtml(row.label) + "</b><small>" + escapeHtml(row.value || "Not set") + "</small></span>";
    }).join("") + "</div>" +
    (values.appleDeveloperLastError ? "<p class='settings-error-text'>" + escapeHtml(values.appleDeveloperLastError) + "</p>" : "") +
  "</section>";
}

function appleDeveloperCheckState() {
  shellState.settings.connectors = shellState.settings.connectors || {};
  shellState.settings.connectors.appleDeveloperCheck = shellState.settings.connectors.appleDeveloperCheck || {
    open: false,
    status: "idle",
    title: "",
    message: "",
    detail: ""
  };
  return shellState.settings.connectors.appleDeveloperCheck;
}

function appleDeveloperCheckOverlayHtml() {
  const check = appleDeveloperCheckState();
  if (!check.open) {
    return "";
  }
  const status = check.status || "running";
  const statusLabel = status === "passed" ? "Passed" : status === "failed" ? "Failed" : "Running";
  const icon = status === "passed" ? "fa-circle-check" : status === "failed" ? "fa-triangle-exclamation" : "fa-spinner fa-spin";
  const title = check.title || (status === "running" ? "Testing Apple Developer" : "Apple Developer check");
  const message = check.message || "Signing an App Store Connect JWT and calling the Apple Developer API.";
  return "<div class='connector-check-overlay' role='dialog' aria-modal='true' aria-label='Apple Developer connection check'>" +
    "<section class='connector-check-dialog " + escapeAttr(status) + "'>" +
      "<header><span class='connector-check-status " + escapeAttr(status) + "'><i class='fa-solid " + escapeAttr(icon) + "' aria-hidden='true'></i>" + escapeHtml(statusLabel) + "</span><button class='settings-back-button' type='button' data-apple-developer-check-close aria-label='Close Apple Developer check'>×</button></header>" +
      "<div class='connector-check-copy'><h4>" + escapeHtml(title) + "</h4><p>" + escapeHtml(message) + "</p></div>" +
      "<ol class='connector-check-steps'>" +
        appleDeveloperCheckStepHtml("Sign App Store Connect JWT", status === "failed" ? "checked" : status === "passed" ? "passed" : "running") +
        appleDeveloperCheckStepHtml("Call GET /v1/apps?limit=1", status) +
      "</ol>" +
      (check.detail ? "<pre class='connector-check-detail'>" + escapeHtml(check.detail) + "</pre>" : "") +
      "<footer><button class='settings-secondary-button' type='button' data-apple-developer-check-close" + (status === "running" ? " disabled" : "") + ">Close</button></footer>" +
    "</section>" +
  "</div>";
}

function appleDeveloperCheckStepHtml(label, status) {
  const icon = status === "passed" || status === "checked"
    ? "fa-circle-check"
    : status === "failed"
      ? "fa-circle-xmark"
      : "fa-spinner fa-spin";
  const text = status === "passed" || status === "checked" ? "Done" : status === "failed" ? "Failed" : "Running";
  return "<li class='" + escapeAttr(status) + "'><i class='fa-solid " + escapeAttr(icon) + "' aria-hidden='true'></i><span><b>" + escapeHtml(label) + "</b><small>" + escapeHtml(text) + "</small></span></li>";
}

function closeAppleDeveloperCheckOverlay() {
  const check = appleDeveloperCheckState();
  if (check.status === "running") {
    return;
  }
  check.open = false;
  renderSettingsDetail();
}

function connectorSaveActionHtml(connectorName, configured) {
  const dirty = settingsDraftIsDirty();
  const label = configured ? "Save changes" : "Save " + connectorName + " app";
  return "<div class='connector-action-row'><button class='settings-save-button' type='button' data-connectors-save" + (dirty ? "" : " disabled") + "><i class='fa-solid fa-floppy-disk' aria-hidden='true'></i> " + escapeHtml(label) + "</button>" +
    (configured && !dirty ? "<span class='connector-save-hint'>No unsaved changes</span>" : "") +
  "</div>";
}

function applyGoogleCredentialSourceSelection(select) {
  const connectorId = select && select.dataset ? select.dataset.googleCredentialSource || "" : "";
  const sourceConnectorId = select ? select.value || "" : "";
  if (!connectorId || !sourceConnectorId) {
    updateSettingsDraftFromForm();
    return;
  }
  const sourceConfig = shellState.settingsCatalogs.oauthAppConfigs && shellState.settingsCatalogs.oauthAppConfigs[sourceConnectorId] ? shellState.settingsCatalogs.oauthAppConfigs[sourceConnectorId] : null;
  if (!sourceConfig) {
    updateSettingsDraftFromForm();
    return;
  }
  const form = select.closest("form");
  if (!form) {
    updateSettingsDraftFromForm();
    return;
  }
  const clientIdInput = form.elements[connectorId + "ClientId"];
  if (clientIdInput) {
    clientIdInput.value = sourceConfig.clientId || "";
  }
  const redirectUriInput = form.elements[connectorId + "RedirectUri"];
  if (redirectUriInput) {
    redirectUriInput.value = sourceConfig.redirectUri || window.location.origin + "/oauth/callback";
  }
  const secretInput = form.elements[connectorId + "ClientSecret"];
  if (secretInput) {
    secretInput.value = "";
  }
  updateSettingsDraftFromForm();
}

function connectorReadonlyFieldHtml(field) {
  return "<label class='settings-field-row connector-readonly-field'><span><b>" + escapeHtml(field.label) + "<a class='settings-help-link' href='#" + escapeAttr(field.helpId) + "' aria-label='Show help for " + escapeAttr(field.label) + "'><i class='fa-solid fa-circle-info' aria-hidden='true'></i></a></b><small>" + escapeHtml(field.hint || "") + "</small></span>" +
    "<div class='connector-copy-row'><input type='text' name='" + escapeAttr(field.name) + "' value='" + escapeAttr(field.value || "") + "' readonly><button type='button' data-copy-value='" + escapeAttr(field.value || "") + "' aria-label='Copy " + escapeAttr(field.label) + "' title='Copy " + escapeAttr(field.label) + "'><i class='fa-regular fa-copy' aria-hidden='true'></i></button></div>" +
  "</label>";
}

function connectorScopesChecklistHtml(selectedScopes) {
  const selected = workflowGmailNormalizeScopes(Array.isArray(selectedScopes) ? selectedScopes : []);
  const effectiveSelected = workflowEffectiveSelectedScopes("gmail", selected);
  const supportedScopes = workflowOrderedSupportedScopesForConnector("gmail");
  return "<section class='settings-field-row connector-scopes-field'>" +
    "<span><b>Allowed Gmail scopes<a class='settings-help-link' href='#gmail-help-scopes' aria-label='Show help for Gmail scopes'><i class='fa-solid fa-circle-info' aria-hidden='true'></i></a></b><small>Maximum app-level access. Workflow steps still request the smallest needed subset.</small></span>" +
    "<input type='hidden' name='gmailScopes' value='" + escapeAttr(effectiveSelected.join(" ")) + "'>" +
    "<details class='settings-checklist connector-scope-checklist'><summary>" + escapeHtml(connectorScopeSummaryText("gmail", effectiveSelected)) + "</summary><div>" +
      supportedScopes.map(function(scope) {
        const state = workflowScopeInputState("gmail", selected, scope.value);
        return "<label><input type='checkbox' data-connector-scope-field='gmailScopes' data-checklist-label='" + escapeAttr(scope.label) + "' value='" + escapeAttr(scope.value) + "'" + (state.checked ? " checked" : "") + (state.disabled ? " disabled" : "") + ">" +
          "<span><b><i class='" + escapeAttr(scope.icon) + "' aria-hidden='true'></i>" + escapeHtml(scope.label) + "</b><small>" + escapeHtml(scope.description) + "</small></span></label>";
      }).join("") +
    "</div></details>" +
  "</section>";
}

function githubConnectorSettingsHtml(values) {
  const configured = values.githubConfigured ? "Configured" : "Not configured";
  const accountsByConnector = shellState.settingsCatalogs.oauthAccountsByConnector || {};
  const accounts = workflowVisibleOAuthConnectorAccounts(Array.isArray(accountsByConnector.github) ? accountsByConnector.github : []);
  const defaultScopes = workflowGitHubSupportedScopes().map(function(scope) { return scope.value; });
  const scopes = workflowGitHubNormalizeScopes(String(values.githubScopes || defaultScopes.join(" ")).split(/\\s+/).filter(Boolean));
  const redirectUri = values.githubRedirectUri || window.location.origin + "/oauth/callback";
  return "<form class='settings-detail-form connectors-settings-form'>" +
    "<section class='settings-field-group connector-settings-card'>" +
      "<header class='connector-settings-header'>" +
        "<div class='connector-product-mark github'><img src='/assets/connectors/github.svg' alt='' aria-hidden='true'></div>" +
        "<div><h4>GitHub OAuth app</h4><p>Configure one OAuth client for workflow GitHub API nodes and account connections.</p></div>" +
        "<span class='connector-status-pill " + (values.githubConfigured ? "is-ready" : "is-needed") + "'><i class='fa-solid " + (values.githubConfigured ? "fa-circle-check" : "fa-triangle-exclamation") + "' aria-hidden='true'></i>" + configured + "</span>" +
      "</header>" +
      connectorAppSummaryHtml("github", values) +
      "<div class='connector-credential-grid'>" +
        settingsPreferenceFieldHtml({ type: "text", name: "githubClientId", label: "OAuth client ID", defaultValue: values.githubClientId || "", hint: configured, helpId: "github-help-client-id" }, values) +
        settingsPreferenceFieldHtml({ type: "password", name: "githubClientSecret", label: "OAuth client secret", defaultValue: "", hint: values.githubConfigured ? "Enter only when rotating it." : "Required before GitHub accounts can sign in.", helpId: "github-help-client-secret" }, values) +
      "</div>" +
      "<div class='connector-authorization-grid'>" +
        connectorReadonlyFieldHtml({ name: "githubRedirectUri", label: "Redirect URI", value: redirectUri, hint: "Register this exact callback URL in the GitHub OAuth app.", helpId: "github-help-redirect-uri" }) +
        githubConnectorScopesChecklistHtml(scopes) +
      "</div>" +
      connectorSaveActionHtml("GitHub", values.githubConfigured) +
      "<div class='connector-account-list'><div class='connector-account-list-head'><h4>Connected GitHub Accounts</h4><button class='connector-account-add-button' type='button' data-workflow-github-connect" + (values.githubConfigured ? "" : " disabled") + " aria-label='Connect GitHub account' data-workflow-tooltip='Connect GitHub account'><i class='fa-solid fa-plus' aria-hidden='true'></i></button></div>" +
        (accounts.length === 0 ? "<div class='connector-empty-state'><i class='fa-regular fa-circle-user' aria-hidden='true'></i><div><b>No accounts connected</b><p>Save the app, then connect the GitHub account this workflow should use.</p></div></div>" : accounts.map(function(account) {
          const confirmRevoke = shellState.settings.connectors && shellState.settings.connectors.pendingRevokeAccountId === account.id;
          const needsReconnect = account.status && account.status !== "connected" && account.status !== "authorization-pending";
          return "<article class='connector-account-card'>" +
            "<div><b>" + escapeHtml(githubAccountDisplayName(account)) + "</b><small>" + escapeHtml(githubAccountMetaText(account)) + "</small></div>" +
            "<div class='connector-account-actions'>" +
              (needsReconnect ? "<button class='connector-account-icon-button' type='button' data-workflow-oauth-reconnect-account='" + escapeAttr(account.id || "") + "' data-workflow-oauth-reconnect-connector='github' aria-label='Reconnect " + escapeAttr(githubAccountDisplayName(account)) + "' data-workflow-tooltip='Reconnect'><i class='fa-solid fa-plug' aria-hidden='true'></i></button>" : "<button class='connector-account-icon-button' type='button' data-workflow-refresh-github-accounts aria-label='Refresh GitHub account' data-workflow-tooltip='Refresh'><i class='fa-solid fa-rotate' aria-hidden='true'></i></button>") +
              "<button class='connector-account-icon-button' type='button' data-workflow-revoke-github-account='" + escapeAttr(account.id) + "' aria-label='" + escapeAttr(confirmRevoke ? "Confirm revoke" : "Revoke") + "' data-workflow-tooltip='" + escapeAttr(confirmRevoke ? "Confirm revoke" : "Revoke") + "'><i class='fa-solid " + (confirmRevoke ? "fa-circle-check" : "fa-plug-circle-xmark") + "' aria-hidden='true'></i></button></div>" +
          "</article>";
        }).join("")) +
      "</div>" +
    "</section>" +
    githubConnectorGuideHtml(values, scopes) +
  "</form>";
}

function githubConnectorScopesChecklistHtml(selectedScopes) {
  const selected = workflowGitHubNormalizeScopes(Array.isArray(selectedScopes) ? selectedScopes : []);
  const effectiveSelected = workflowEffectiveSelectedScopes("github", selected);
  const supportedScopes = workflowOrderedSupportedScopesForConnector("github");
  return "<section class='settings-field-row connector-scopes-field'>" +
    "<span><b>Allowed GitHub scopes<a class='settings-help-link' href='#github-help-scopes' aria-label='Show help for GitHub scopes'><i class='fa-solid fa-circle-info' aria-hidden='true'></i></a></b><small>Maximum app-level access. Prefer read-only identity scopes unless private repository API access is required.</small></span>" +
    "<input type='hidden' name='githubScopes' value='" + escapeAttr(effectiveSelected.join(" ")) + "'>" +
    "<details class='settings-checklist connector-scope-checklist'><summary>" + escapeHtml(connectorScopeSummaryText("github", effectiveSelected)) + "</summary><div>" +
      supportedScopes.map(function(scope) {
        const state = workflowScopeInputState("github", selected, scope.value);
        return "<label><input type='checkbox' data-connector-scope-field='githubScopes' data-checklist-label='" + escapeAttr(scope.label) + "' value='" + escapeAttr(scope.value) + "'" + (state.checked ? " checked" : "") + (state.disabled ? " disabled" : "") + ">" +
          "<span><b><i class='" + escapeAttr(scope.icon) + "' aria-hidden='true'></i>" + escapeHtml(scope.label) + "</b><small>" + escapeHtml(scope.description) + "</small></span></label>";
      }).join("") +
    "</div></details>" +
  "</section>";
}

function standardOAuthConnectorSettingsHtml(connectorId, values) {
  const meta = workflowOAuthConnectorMeta(connectorId);
  const configured = values[connectorId + "Configured"] ? "Configured" : "Not configured";
  const appTokenConnector = workflowOAuthConnectorUsesAppToken(connectorId);
  const accountsByConnector = shellState.settingsCatalogs.oauthAccountsByConnector || {};
  const accounts = workflowVisibleOAuthConnectorAccounts(Array.isArray(accountsByConnector[connectorId]) ? accountsByConnector[connectorId] : []);
  const defaultScopes = workflowSupportedScopesForConnector(connectorId).map(function(scope) { return scope.value; });
  const scopes = workflowNormalizeScopesForConnector(connectorId, String(values[connectorId + "Scopes"] || defaultScopes.join(" ")).split(/\\s+/).filter(Boolean));
  const redirectUri = values[connectorId + "RedirectUri"] || window.location.origin + "/oauth/callback";
  return "<form class='settings-detail-form connectors-settings-form'>" +
    "<section class='settings-field-group connector-settings-card'>" +
      "<header class='connector-settings-header'>" +
        connectorProductMarkHtml({ icon: meta.icon, iconSrc: meta.iconSrc, brandClass: meta.brandClass }) +
        "<div><h4>" + escapeHtml(meta.name) + " OAuth app</h4><p>" + escapeHtml(meta.setupCopy) + "</p></div>" +
        "<span class='connector-status-pill " + (values[connectorId + "Configured"] ? "is-ready" : "is-needed") + "'><i class='fa-solid " + (values[connectorId + "Configured"] ? "fa-circle-check" : "fa-triangle-exclamation") + "' aria-hidden='true'></i>" + configured + "</span>" +
      "</header>" +
      connectorAppSummaryHtml(connectorId, values) +
      "<div class='connector-credential-grid'>" +
        googleCredentialSourceFieldHtml(connectorId, values) +
        settingsPreferenceFieldHtml({ type: "text", name: connectorId + "ClientId", label: "OAuth client ID", defaultValue: values[connectorId + "ClientId"] || "", hint: configured, helpId: connectorId + "-help-client-id" }, values) +
        settingsPreferenceFieldHtml({ type: "password", name: connectorId + "ClientSecret", label: "OAuth client secret", defaultValue: "", hint: values[connectorId + "Configured"] ? "Enter only when rotating it." : appTokenConnector ? "Required before " + meta.name + " API calls can run." : "Required before " + meta.name + " accounts can sign in.", helpId: connectorId + "-help-client-secret" }, values) +
      "</div>" +
      "<div class='connector-authorization-grid'>" +
        (appTokenConnector ? "" : connectorReadonlyFieldHtml({ name: connectorId + "RedirectUri", label: "Redirect URI", value: redirectUri, hint: "Register this exact callback URL in the " + meta.name + " OAuth app.", helpId: connectorId + "-help-redirect-uri" })) +
        standardOAuthConnectorScopesChecklistHtml(connectorId, scopes) +
      "</div>" +
      connectorSaveActionHtml(meta.name, values[connectorId + "Configured"]) +
      (appTokenConnector ? "<div class='connector-account-list'><div class='connector-empty-state'><i class='fa-solid fa-key' aria-hidden='true'></i><div><b>App-token connector</b><p>Workflow API calls use the saved " + escapeHtml(meta.name) + " client credentials directly. No separate account sign-in is required.</p></div></div></div>" : "<div class='connector-account-list'><div class='connector-account-list-head'><h4>Connected " + escapeHtml(meta.name) + " Accounts</h4><button class='connector-account-add-button' type='button' data-workflow-oauth-connect='" + escapeAttr(connectorId) + "'" + (values[connectorId + "Configured"] ? "" : " disabled") + " aria-label='Connect " + escapeAttr(meta.name) + " account' data-workflow-tooltip='Connect " + escapeAttr(meta.name) + " account'><i class='fa-solid fa-plus' aria-hidden='true'></i></button></div>" +
        (accounts.length === 0 ? "<div class='connector-empty-state'><i class='fa-regular fa-circle-user' aria-hidden='true'></i><div><b>No accounts connected</b><p>Save the app, then connect the " + escapeHtml(meta.name) + " account this workflow should use.</p></div></div>" : accounts.map(function(account) {
          const confirmRevoke = shellState.settings.connectors && shellState.settings.connectors.pendingRevokeAccountId === account.id;
          const needsReconnect = account.status && account.status !== "connected" && account.status !== "authorization-pending";
          return "<article class='connector-account-card'>" +
            "<div><b>" + escapeHtml(oauthConnectorAccountDisplayName(account, meta.name)) + "</b><small>" + escapeHtml(oauthConnectorAccountMetaText(account, meta.name)) + "</small></div>" +
            "<div class='connector-account-actions'>" +
              (needsReconnect ? "<button class='connector-account-icon-button' type='button' data-workflow-oauth-reconnect-account='" + escapeAttr(account.id || "") + "' data-workflow-oauth-reconnect-connector='" + escapeAttr(connectorId) + "' aria-label='Reconnect " + escapeAttr(oauthConnectorAccountDisplayName(account, meta.name)) + "' data-workflow-tooltip='Reconnect'><i class='fa-solid fa-plug' aria-hidden='true'></i></button>" : "<button class='connector-account-icon-button' type='button' data-workflow-refresh-oauth-accounts='" + escapeAttr(connectorId) + "' aria-label='Refresh " + escapeAttr(meta.name) + " account' data-workflow-tooltip='Refresh'><i class='fa-solid fa-rotate' aria-hidden='true'></i></button>") +
              "<button class='connector-account-icon-button' type='button' data-workflow-revoke-oauth-account='" + escapeAttr(account.id) + "' data-workflow-revoke-oauth-connector='" + escapeAttr(connectorId) + "' aria-label='" + escapeAttr(confirmRevoke ? "Confirm revoke" : "Revoke") + "' data-workflow-tooltip='" + escapeAttr(confirmRevoke ? "Confirm revoke" : "Revoke") + "'><i class='fa-solid " + (confirmRevoke ? "fa-circle-check" : "fa-plug-circle-xmark") + "' aria-hidden='true'></i></button></div>" +
          "</article>";
        }).join("")) +
      "</div>") +
    "</section>" +
    standardOAuthConnectorGuideHtml(connectorId, values, scopes) +
  "</form>";
}

function standardOAuthConnectorScopesChecklistHtml(connectorId, selectedScopes) {
  const meta = workflowOAuthConnectorMeta(connectorId);
  const selected = workflowNormalizeScopesForConnector(connectorId, Array.isArray(selectedScopes) ? selectedScopes : []);
  const supportedScopes = workflowSupportedScopesForConnector(connectorId);
  if (supportedScopes.length === 0) {
    return "<section class='settings-field-row connector-scopes-field'>" +
      "<span><b>" + escapeHtml(meta.name) + " permissions<a class='settings-help-link' href='#" + escapeAttr(connectorId) + "-help-scopes' aria-label='Show help for " + escapeAttr(meta.name) + " permissions'><i class='fa-solid fa-circle-info' aria-hidden='true'></i></a></b><small>This provider manages permissions in its developer app instead of OAuth scope strings.</small></span>" +
      "<input type='hidden' name='" + escapeAttr(connectorId + "Scopes") + "' value=''>" +
      "<div class='connector-empty-state'><i class='fa-solid fa-shield-halved' aria-hidden='true'></i><div><b>No app-level scopes</b><p>Set the integration capabilities in " + escapeHtml(meta.name) + ", then save the OAuth credentials here.</p></div></div>" +
    "</section>";
  }
  const effectiveSelected = workflowEffectiveSelectedScopes(connectorId, selected);
  const orderedScopes = workflowOrderedSupportedScopesForConnector(connectorId);
  return "<section class='settings-field-row connector-scopes-field'>" +
    "<span><b>Allowed " + escapeHtml(meta.name) + " scopes<a class='settings-help-link' href='#" + escapeAttr(connectorId) + "-help-scopes' aria-label='Show help for " + escapeAttr(meta.name) + " scopes'><i class='fa-solid fa-circle-info' aria-hidden='true'></i></a></b><small>Maximum app-level access. Prefer read-only scopes unless write-side workflow actions are required.</small></span>" +
    "<input type='hidden' name='" + escapeAttr(connectorId + "Scopes") + "' value='" + escapeAttr(effectiveSelected.join(" ")) + "'>" +
    "<details class='settings-checklist connector-scope-checklist'><summary>" + escapeHtml(connectorScopeSummaryText(connectorId, effectiveSelected)) + "</summary><div>" +
      orderedScopes.map(function(scope) {
        const state = workflowScopeInputState(connectorId, selected, scope.value);
        return "<label><input type='checkbox' data-connector-scope-field='" + escapeAttr(connectorId + "Scopes") + "' data-checklist-label='" + escapeAttr(scope.label) + "' value='" + escapeAttr(scope.value) + "'" + (state.checked ? " checked" : "") + (state.disabled ? " disabled" : "") + ">" +
          "<span><b><i class='" + escapeAttr(scope.icon) + "' aria-hidden='true'></i>" + escapeHtml(scope.label) + "</b><small>" + escapeHtml(scope.description) + "</small></span></label>";
      }).join("") +
    "</div></details>" +
  "</section>";
}

function connectorScopeSummaryText(connectorId, selectedScopes) {
  const selected = Array.isArray(selectedScopes) ? selectedScopes : [];
  const supported = workflowSupportedScopesForConnector(connectorId);
  const labels = selected.map(function(scopeValue) {
    const match = supported.find(function(scope) {
      return scope.value === scopeValue;
    });
    return match && match.label ? match.label : scopeValue;
  });
  return checklistSummaryText(labels);
}

function workflowOrderedSupportedScopesForConnector(connectorId) {
  const supported = workflowSupportedScopesForConnector(connectorId);
  const fullScope = workflowFullAccessScopeForConnector(connectorId);
  if (!fullScope) {
    return supported;
  }
  const full = supported.find(function(scope) {
    return scope.value === fullScope;
  });
  if (!full) {
    return supported;
  }
  return [full].concat(supported.filter(function(scope) {
    return scope.value !== fullScope;
  }));
}

function workflowFullAccessScopeForConnector(connectorId) {
  const fullScopes = {
    gmail: workflowGmailGlobalScope(),
    github: "repo",
    gitlab: "api",
    "google-drive": "https://www.googleapis.com/auth/drive",
    "google-calendar": "https://www.googleapis.com/auth/calendar",
    stripe: "read_write"
  };
  const fullScope = fullScopes[connectorId] || "";
  return workflowSupportedScopesForConnector(connectorId).some(function(scope) {
    return scope.value === fullScope;
  }) ? fullScope : "";
}

function workflowEffectiveSelectedScopes(connectorId, selectedScopes) {
  const selected = Array.from(new Set((Array.isArray(selectedScopes) ? selectedScopes : []).filter(Boolean)));
  const fullScope = workflowFullAccessScopeForConnector(connectorId);
  if (fullScope && selected.indexOf(fullScope) >= 0) {
    return workflowOrderedSupportedScopesForConnector(connectorId).map(function(scope) {
      return scope.value;
    });
  }
  if (connectorId === "gmail" && selected.indexOf(workflowGmailReadWriteScope()) >= 0) {
    return Array.from(new Set(selected.concat(workflowGmailReadWriteCoveredScopes())));
  }
  return selected;
}

function workflowScopeInputState(connectorId, selectedScopes, scopeValue) {
  const selected = Array.isArray(selectedScopes) ? selectedScopes : [];
  const fullScope = workflowFullAccessScopeForConnector(connectorId);
  const fullSelected = Boolean(fullScope && selected.indexOf(fullScope) >= 0);
  const coveredByFull = fullSelected && scopeValue !== fullScope;
  const readWriteSelected = connectorId === "gmail" && !fullSelected && selected.indexOf(workflowGmailReadWriteScope()) >= 0;
  const coveredByReadWrite = readWriteSelected && workflowGmailReadWriteCoveredScopes().indexOf(scopeValue) >= 0 && scopeValue !== workflowGmailReadWriteScope();
  return {
    checked: selected.indexOf(scopeValue) >= 0 || coveredByFull || coveredByReadWrite,
    disabled: coveredByFull || coveredByReadWrite
  };
}

function gmailConnectorGuideHtml(values, scopes) {
  const redirectUri = values.gmailRedirectUri || window.location.origin + "/oauth/callback";
  return "<aside class='connector-guide-panel' aria-label='Gmail connector setup guide'>" +
    "<header id='gmail-help-overview'><span><i class='fa-brands fa-google' aria-hidden='true'></i></span><div><h4>Gmail setup guide</h4><p>Create a Google OAuth web client, then paste its credentials here.</p></div></header>" +
    "<nav aria-label='Gmail setup sections'>" +
      "<a href='#gmail-help-client-id'>Client ID</a>" +
      "<a href='#gmail-help-client-secret'>Secret</a>" +
      "<a href='#gmail-help-redirect-uri'>Redirect URI</a>" +
      "<a href='#gmail-help-localhost'>Localhost</a>" +
      "<a href='#gmail-help-scopes'>Scopes</a>" +
    "</nav>" +
    "<section id='gmail-help-client-id' class='connector-guide-section'>" +
      "<h5>1. Create the OAuth client</h5>" +
      "<p>Enable Gmail API, configure consent, then create a <b>Web application</b> OAuth client.</p>" +
      "<div class='connector-guide-links'>" +
        "<a href='https://console.cloud.google.com/apis/library/gmail.googleapis.com' target='_blank' rel='noreferrer'>Enable Gmail API</a>" +
        "<a href='https://console.cloud.google.com/apis/credentials' target='_blank' rel='noreferrer'>Open credentials</a>" +
        "<a href='https://developers.google.com/workspace/guides/create-credentials' target='_blank' rel='noreferrer'>Google credential guide</a>" +
      "</div>" +
    "</section>" +
    "<section id='gmail-help-client-secret' class='connector-guide-section'>" +
      "<h5>2. Copy the client secret</h5>" +
      "<p>Paste the client ID and secret. When rotating later, enter only the new secret.</p>" +
    "</section>" +
    "<section id='gmail-help-redirect-uri' class='connector-guide-section'>" +
      "<h5>3. Add the redirect URI</h5>" +
      "<p>Add this exact value under <b>Authorized redirect URIs</b>.</p>" +
      "<code>" + escapeHtml(redirectUri) + "</code>" +
    "</section>" +
    "<section id='gmail-help-localhost' class='connector-guide-section'>" +
      "<h5>Localhost during development</h5>" +
      "<p>Google allows <b>127.0.0.1</b>, <b>localhost</b>, and <b>[::1]</b>, but the registered URI must match this screen exactly.</p>" +
      "<p>Use the deployed HTTPS callback for production.</p>" +
      "<div class='connector-guide-links'><a href='https://developers.google.com/identity/protocols/oauth2/resources/loopback-migration' target='_blank' rel='noreferrer'>Google loopback guidance</a><a href='https://developers.google.com/identity/protocols/oauth2/web-server' target='_blank' rel='noreferrer'>OAuth web server guide</a></div>" +
    "</section>" +
    "<section id='gmail-help-scopes' class='connector-guide-section'>" +
      "<h5>4. Choose allowed scopes</h5>" +
      "<p>Use the scope dropdown to choose the maximum Gmail access this app may request. <b>Full Gmail access</b> covers the narrower mail scopes; uncheck it to choose a smaller set.</p>" +
      "<p>Workflow nodes still request only the specific access they need.</p>" +
      "<div class='connector-guide-links'><a href='https://developers.google.com/workspace/gmail/api/auth/scopes' target='_blank' rel='noreferrer'>Google Gmail scope reference</a></div>" +
    "</section>" +
    "<section id='gmail-help-test' class='connector-guide-section'>" +
      "<h5>5. Save and connect</h5>" +
      "<p>Save, then use <b>Connect account</b> to sign in.</p>" +
    "</section>" +
  "</aside>";
}

function workflowGmailSupportedScopes() {
  return [
    {
      value: "https://mail.google.com/",
      label: "Full Gmail access",
      description: "Read, compose, send, and permanently delete Gmail mail.",
      icon: "fa-solid fa-key"
    },
    {
      value: "https://www.googleapis.com/auth/gmail.modify",
      label: "Read and modify",
      description: "Read, compose, send, archive, label, and modify messages.",
      icon: "fa-solid fa-pen"
    },
    {
      value: "https://www.googleapis.com/auth/gmail.readonly",
      label: "Read Gmail",
      description: "View Gmail messages and settings.",
      icon: "fa-solid fa-inbox"
    },
    {
      value: "https://www.googleapis.com/auth/gmail.metadata",
      label: "Read metadata",
      description: "View message labels, headers, and metadata without bodies.",
      icon: "fa-solid fa-tags"
    },
    {
      value: "https://www.googleapis.com/auth/gmail.compose",
      label: "Create drafts",
      description: "Manage drafts and send email.",
      icon: "fa-solid fa-pen-to-square"
    },
    {
      value: "https://www.googleapis.com/auth/gmail.send",
      label: "Send email",
      description: "Send email on behalf of the signed-in account.",
      icon: "fa-solid fa-paper-plane"
    },
    {
      value: "https://www.googleapis.com/auth/gmail.insert",
      label: "Insert mail",
      description: "Add messages directly into the Gmail mailbox.",
      icon: "fa-solid fa-file-import"
    },
    {
      value: "https://www.googleapis.com/auth/gmail.labels",
      label: "Manage labels",
      description: "See, create, and edit Gmail labels.",
      icon: "fa-solid fa-tag"
    },
    {
      value: "https://www.googleapis.com/auth/gmail.settings.basic",
      label: "Basic settings",
      description: "See and edit Gmail settings and filters.",
      icon: "fa-solid fa-sliders"
    },
    {
      value: "https://www.googleapis.com/auth/gmail.settings.sharing",
      label: "Sharing settings",
      description: "Manage sensitive mail settings for Workspace domains.",
      icon: "fa-solid fa-user-shield"
    },
    {
      value: "https://www.googleapis.com/auth/gmail.addons.current.action.compose",
      label: "Add-on compose",
      description: "Manage drafts and sends from a Gmail add-on action.",
      icon: "fa-solid fa-puzzle-piece"
    },
    {
      value: "https://www.googleapis.com/auth/gmail.addons.current.message.action",
      label: "Add-on message action",
      description: "View messages when interacting with a Gmail add-on.",
      icon: "fa-regular fa-envelope-open"
    },
    {
      value: "https://www.googleapis.com/auth/gmail.addons.current.message.metadata",
      label: "Add-on metadata",
      description: "View message metadata while a Gmail add-on is running.",
      icon: "fa-solid fa-circle-info"
    },
    {
      value: "https://www.googleapis.com/auth/gmail.addons.current.message.readonly",
      label: "Add-on read",
      description: "View messages while a Gmail add-on is running.",
      icon: "fa-regular fa-envelope"
    }
  ];
}

function workflowGmailGlobalScope() {
  return "https://mail.google.com/";
}

function workflowGmailReadWriteScope() {
  return "https://www.googleapis.com/auth/gmail.modify";
}

function workflowGmailReadWriteCoveredScopes() {
  return [
    "https://www.googleapis.com/auth/gmail.readonly",
    "https://www.googleapis.com/auth/gmail.compose",
    "https://www.googleapis.com/auth/gmail.send",
    "https://www.googleapis.com/auth/gmail.insert",
    "https://www.googleapis.com/auth/gmail.labels"
  ];
}

function workflowGmailNormalizeScopes(scopes) {
  const unique = Array.from(new Set((Array.isArray(scopes) ? scopes : []).filter(Boolean)));
  const hasQueryCapableReadScope = unique.indexOf(workflowGmailGlobalScope()) >= 0 ||
    unique.indexOf(workflowGmailReadWriteScope()) >= 0 ||
    unique.indexOf("https://www.googleapis.com/auth/gmail.readonly") >= 0;
  if (!hasQueryCapableReadScope) {
    return unique;
  }
  return unique.filter(function(scope) {
    return scope !== "https://www.googleapis.com/auth/gmail.metadata";
  });
}

function workflowGmailDefaultScopesForRole(role) {
  if (role === "gmail.create-draft") {
    return ["https://www.googleapis.com/auth/gmail.compose"];
  }
  if (role === "gmail.mark-processed") {
    return ["https://www.googleapis.com/auth/gmail.modify"];
  }
  if (role === "gmail.check-processed") {
    return [];
  }
  if (String(role || "").indexOf("gmail.") === 0) {
    return ["https://www.googleapis.com/auth/gmail.readonly"];
  }
  return [];
}

function gmailAccountDisplayName(account) {
  return account && account.accountEmail ? account.accountEmail : "Email not available";
}

function gmailAccountMetaText(account) {
  if (!account) {
    return "";
  }
  const status = account.status || "";
  const label = account.label && account.label !== account.accountEmail ? account.label : "Gmail connection";
  const missingEmail = account.accountEmail ? "" : "Reconnect to capture email";
  return [status, missingEmail || label].filter(Boolean).join(" · ");
}

function workflowGmailSelectedScopes(node) {
  const configured = node && node.config && Array.isArray(node.config.scopes)
    ? node.config.scopes.filter(Boolean)
    : [];
  return configured.length > 0 ? configured : workflowGmailDefaultScopesForRole(node && node.role);
}

function workflowGitHubSupportedScopes() {
  return [
    {
      value: "read:user",
      label: "Read profile",
      description: "Read the signed-in user's public profile data.",
      icon: "fa-regular fa-circle-user"
    },
    {
      value: "user:email",
      label: "Read email",
      description: "Read private email addresses for account identification.",
      icon: "fa-regular fa-envelope"
    },
    {
      value: "read:org",
      label: "Read orgs",
      description: "Read organization membership and teams visible to the user.",
      icon: "fa-solid fa-building"
    },
    {
      value: "public_repo",
      label: "Public repositories",
      description: "Access public repositories, statuses, collaborators, and webhooks.",
      icon: "fa-brands fa-github"
    },
    {
      value: "repo",
      label: "Full repository access",
      description: "Access public and private repositories. Use only for workflows that need private repo API access.",
      icon: "fa-solid fa-code-branch"
    },
    {
      value: "read:repo_hook",
      label: "Read repo hooks",
      description: "Read repository webhook configuration visible to the user.",
      icon: "fa-solid fa-link"
    },
    {
      value: "write:repo_hook",
      label: "Write repo hooks",
      description: "Create and edit repository webhooks. Requires approval for write-side workflow actions.",
      icon: "fa-solid fa-pen"
    }
  ];
}

function workflowGitHubNormalizeScopes(scopes) {
  return Array.from(new Set((Array.isArray(scopes) ? scopes : []).filter(Boolean)));
}

function workflowGitLabSupportedScopes() {
  return [
    { value: "read_user", label: "Read user", description: "Read the authenticated GitLab user's profile.", icon: "fa-regular fa-circle-user" },
    { value: "read_api", label: "Read API", description: "Read GitLab API resources visible to the user.", icon: "fa-solid fa-code" },
    { value: "read_repository", label: "Read repository", description: "Read repository data over Git and API-backed workflows.", icon: "fa-solid fa-code-branch" },
    { value: "write_repository", label: "Write repository", description: "Write repository data. Requires approval for write-side workflow actions.", icon: "fa-solid fa-pen" },
    { value: "api", label: "Full API", description: "Full read/write GitLab API access. Use only when a workflow needs broad write access.", icon: "fa-solid fa-key" }
  ];
}

function workflowCalendlySupportedScopes() {
  return [
    { value: "users:read", label: "Read users", description: "Read Calendly user profile data.", icon: "fa-regular fa-circle-user" },
    { value: "event_types:read", label: "Read event types", description: "Read event type details and available times.", icon: "fa-regular fa-calendar" },
    { value: "scheduled_events:read", label: "Read scheduled events", description: "Read scheduled events and invitees.", icon: "fa-regular fa-calendar-check" },
    { value: "availability:read", label: "Read availability", description: "Read user and event-type availability.", icon: "fa-solid fa-clock" },
    { value: "webhooks:read", label: "Read webhooks", description: "Read webhook subscriptions and sample payloads.", icon: "fa-solid fa-link" },
    { value: "webhooks:write", label: "Write webhooks", description: "Create and delete webhook subscriptions. Requires approval for write-side actions.", icon: "fa-solid fa-pen" },
    { value: "scheduling_links:write", label: "Write scheduling links", description: "Create single-use scheduling links.", icon: "fa-solid fa-link" }
  ];
}

function workflowGoogleDriveSupportedScopes() {
  return [
    { value: "https://www.googleapis.com/auth/userinfo.email", label: "Read account email", description: "Read the signed-in Google account email for connector labels.", icon: "fa-regular fa-envelope" },
    { value: "https://www.googleapis.com/auth/drive.metadata.readonly", label: "Read metadata", description: "View Drive file and folder metadata.", icon: "fa-solid fa-tags" },
    { value: "https://www.googleapis.com/auth/drive.readonly", label: "Read files", description: "View and download Drive files.", icon: "fa-regular fa-file" },
    { value: "https://www.googleapis.com/auth/drive.file", label: "App-created files", description: "View and manage files created or opened by this app.", icon: "fa-solid fa-file-pen" },
    { value: "https://www.googleapis.com/auth/drive", label: "Full Drive access", description: "View and manage all Drive files. Use only for workflows that require broad file writes.", icon: "fa-solid fa-key" }
  ];
}

function workflowGoogleCalendarSupportedScopes() {
  return [
    { value: "https://www.googleapis.com/auth/userinfo.email", label: "Read account email", description: "Read the signed-in Google account email for connector labels.", icon: "fa-regular fa-envelope" },
    { value: "https://www.googleapis.com/auth/calendar.readonly", label: "Read calendars", description: "View calendars and events.", icon: "fa-regular fa-calendar" },
    { value: "https://www.googleapis.com/auth/calendar.events.readonly", label: "Read events", description: "View calendar events.", icon: "fa-regular fa-calendar-check" },
    { value: "https://www.googleapis.com/auth/calendar.events", label: "Write events", description: "Create and update calendar events. Requires approval for write-side actions.", icon: "fa-solid fa-calendar-plus" },
    { value: "https://www.googleapis.com/auth/calendar", label: "Full calendar access", description: "View and manage calendars. Use only when workflows need broad calendar writes.", icon: "fa-solid fa-key" }
  ];
}

function workflowGoogleChatSupportedScopes() {
  return [
    { value: "https://www.googleapis.com/auth/userinfo.email", label: "Read account email", description: "Read the signed-in Google account email for connector labels.", icon: "fa-regular fa-envelope" },
    { value: "https://www.googleapis.com/auth/chat.spaces.readonly", label: "Read spaces", description: "View Google Chat spaces visible to the user.", icon: "fa-regular fa-comments" },
    { value: "https://www.googleapis.com/auth/chat.messages.readonly", label: "Read messages", description: "View Google Chat messages.", icon: "fa-regular fa-message" },
    { value: "https://www.googleapis.com/auth/chat.messages", label: "Send messages", description: "Create and update Google Chat messages. Requires approval for write-side actions.", icon: "fa-solid fa-paper-plane" }
  ];
}

function workflowGoogleMeetSupportedScopes() {
  return [
    { value: "https://www.googleapis.com/auth/userinfo.email", label: "Read account email", description: "Read the signed-in Google account email for connector labels.", icon: "fa-regular fa-envelope" },
    { value: "https://www.googleapis.com/auth/meetings.space.readonly", label: "Read meeting spaces", description: "Read metadata for Meet spaces the user can access.", icon: "fa-solid fa-video" },
    { value: "https://www.googleapis.com/auth/meetings.space.created", label: "App-created spaces", description: "Create, modify, and read meeting spaces created by this app.", icon: "fa-solid fa-plus" },
    { value: "https://www.googleapis.com/auth/meetings.space.settings", label: "Meeting settings", description: "View and edit settings for the user's Google Meet calls.", icon: "fa-solid fa-sliders" },
    { value: "https://www.googleapis.com/auth/drive.meet.readonly", label: "Read Meet Drive files", description: "View Drive files created or edited by Google Meet.", icon: "fa-brands fa-google-drive" }
  ];
}

function workflowGoogleDocsSupportedScopes() {
  return [
    { value: "https://www.googleapis.com/auth/userinfo.email", label: "Read account email", description: "Read the signed-in Google account email for connector labels.", icon: "fa-regular fa-envelope" },
    { value: "https://www.googleapis.com/auth/documents.readonly", label: "Read documents", description: "View Google Docs documents.", icon: "fa-regular fa-file-lines" },
    { value: "https://www.googleapis.com/auth/documents", label: "Write documents", description: "Create and update Google Docs documents. Requires approval for write-side actions.", icon: "fa-solid fa-file-pen" },
    { value: "https://www.googleapis.com/auth/drive.file", label: "App-created files", description: "View and manage Drive files created or opened by this app.", icon: "fa-solid fa-folder-plus" }
  ];
}

function workflowGoogleSheetsSupportedScopes() {
  return [
    { value: "https://www.googleapis.com/auth/userinfo.email", label: "Read account email", description: "Read the signed-in Google account email for connector labels.", icon: "fa-regular fa-envelope" },
    { value: "https://www.googleapis.com/auth/spreadsheets.readonly", label: "Read sheets", description: "View Google Sheets spreadsheet data.", icon: "fa-solid fa-table-cells" },
    { value: "https://www.googleapis.com/auth/spreadsheets", label: "Write sheets", description: "Create and update spreadsheet data. Requires approval for write-side actions.", icon: "fa-solid fa-table-cells-large" },
    { value: "https://www.googleapis.com/auth/drive.file", label: "App-created files", description: "View and manage Drive files created or opened by this app.", icon: "fa-solid fa-folder-plus" }
  ];
}

function workflowGoogleSlidesSupportedScopes() {
  return [
    { value: "https://www.googleapis.com/auth/userinfo.email", label: "Read account email", description: "Read the signed-in Google account email for connector labels.", icon: "fa-regular fa-envelope" },
    { value: "https://www.googleapis.com/auth/presentations.readonly", label: "Read presentations", description: "View Google Slides presentations.", icon: "fa-regular fa-window-maximize" },
    { value: "https://www.googleapis.com/auth/presentations", label: "Write presentations", description: "Create and update presentations. Requires approval for write-side actions.", icon: "fa-solid fa-pen-to-square" },
    { value: "https://www.googleapis.com/auth/drive.file", label: "App-created files", description: "View and manage Drive files created or opened by this app.", icon: "fa-solid fa-folder-plus" }
  ];
}

function workflowGoogleAnalyticsSupportedScopes() {
  return [
    { value: "https://www.googleapis.com/auth/userinfo.email", label: "Read account email", description: "Read the signed-in Google account email for connector labels.", icon: "fa-regular fa-envelope" },
    { value: "https://www.googleapis.com/auth/analytics.readonly", label: "Read analytics", description: "View Google Analytics reports and configuration.", icon: "fa-solid fa-chart-line" },
    { value: "https://www.googleapis.com/auth/analytics.edit", label: "Edit analytics", description: "Edit Google Analytics management entities. Requires approval for write-side actions.", icon: "fa-solid fa-pen" }
  ];
}

function workflowYouTubeSupportedScopes() {
  return [
    { value: "https://www.googleapis.com/auth/userinfo.email", label: "Read account email", description: "Read the signed-in Google account email for connector labels.", icon: "fa-regular fa-envelope" },
    { value: "https://www.googleapis.com/auth/youtube.readonly", label: "Read YouTube", description: "View YouTube account, channel, and video data.", icon: "fa-brands fa-youtube" },
    { value: "https://www.googleapis.com/auth/youtube.force-ssl", label: "Manage YouTube", description: "Manage YouTube account data over secure API calls. Requires approval for write-side actions.", icon: "fa-solid fa-shield-halved" },
    { value: "https://www.googleapis.com/auth/youtube.upload", label: "Upload videos", description: "Upload YouTube videos. Requires approval for write-side actions.", icon: "fa-solid fa-upload" }
  ];
}

function workflowSlackSupportedScopes() {
  return [
    { value: "channels:read", label: "Read channels", description: "View basic public channel information.", icon: "fa-solid fa-hashtag" },
    { value: "channels:history", label: "Read channel history", description: "Read messages from public channels.", icon: "fa-regular fa-message" },
    { value: "chat:write", label: "Send messages", description: "Send messages as the app.", icon: "fa-solid fa-paper-plane" },
    { value: "users:read", label: "Read users", description: "View people in the workspace.", icon: "fa-regular fa-circle-user" },
    { value: "commands", label: "Slash commands", description: "Receive slash command payloads.", icon: "fa-solid fa-terminal" }
  ];
}

function workflowJiraSupportedScopes() {
  return [
    { value: "read:jira-user", label: "Read users", description: "Read Jira user profile information.", icon: "fa-regular fa-circle-user" },
    { value: "read:jira-work", label: "Read work", description: "Read Jira projects, issues, boards, and work data.", icon: "fa-solid fa-list-check" },
    { value: "write:jira-work", label: "Write work", description: "Create and update Jira work items. Requires approval for write-side actions.", icon: "fa-solid fa-pen" },
    { value: "manage:jira-project", label: "Manage projects", description: "Administer Jira project configuration.", icon: "fa-solid fa-diagram-project" },
    { value: "offline_access", label: "Offline access", description: "Issue refresh tokens for long-running workflow access.", icon: "fa-solid fa-rotate" }
  ];
}

function workflowMicrosoftTeamsSupportedScopes() {
  return [
    { value: "offline_access", label: "Offline access", description: "Issue refresh tokens for long-running workflow access.", icon: "fa-solid fa-rotate" },
    { value: "User.Read", label: "Read profile", description: "Read the signed-in Microsoft account profile.", icon: "fa-regular fa-circle-user" },
    { value: "Team.ReadBasic.All", label: "Read teams", description: "Read names and descriptions of joined teams.", icon: "fa-brands fa-microsoft" },
    { value: "ChannelMessage.Read.All", label: "Read channel messages", description: "Read Teams channel messages.", icon: "fa-regular fa-message" },
    { value: "ChannelMessage.Send", label: "Send channel messages", description: "Send messages to Teams channels. Requires approval for write-side actions.", icon: "fa-solid fa-paper-plane" }
  ];
}

function workflowNotionSupportedScopes() {
  return [];
}

function workflowMicrosoftExcelSupportedScopes() {
  return [
    { value: "offline_access", label: "Offline access", description: "Issue refresh tokens for long-running workflow access.", icon: "fa-solid fa-rotate" },
    { value: "User.Read", label: "Read profile", description: "Read the signed-in Microsoft account profile.", icon: "fa-regular fa-circle-user" },
    { value: "Files.Read", label: "Read files", description: "Read files the user can access.", icon: "fa-regular fa-file" },
    { value: "Files.ReadWrite", label: "Write files", description: "Read and write files the user can access.", icon: "fa-solid fa-file-pen" },
    { value: "Sites.Read.All", label: "Read sites", description: "Read SharePoint site files used by workbooks.", icon: "fa-solid fa-building" }
  ];
}

function workflowDiscordSupportedScopes() {
  return [
    { value: "identify", label: "Read identity", description: "Read the signed-in Discord user identity.", icon: "fa-regular fa-circle-user" },
    { value: "email", label: "Read email", description: "Read the signed-in Discord user email.", icon: "fa-regular fa-envelope" },
    { value: "guilds", label: "Read servers", description: "Read servers visible to the signed-in user.", icon: "fa-brands fa-discord" },
    { value: "webhook.incoming", label: "Incoming webhook", description: "Create an incoming webhook during authorization.", icon: "fa-solid fa-link" }
  ];
}

function workflowLinearSupportedScopes() {
  return [
    { value: "read", label: "Read workspace", description: "Read Linear workspace data visible to the user.", icon: "fa-solid fa-list-check" },
    { value: "issues:create", label: "Create issues", description: "Create Linear issues. Requires approval for write-side actions.", icon: "fa-solid fa-plus" },
    { value: "comments:create", label: "Create comments", description: "Create Linear comments. Requires approval for write-side actions.", icon: "fa-regular fa-comment" },
    { value: "write", label: "Write workspace", description: "Broad Linear write access. Use only when needed.", icon: "fa-solid fa-pen" }
  ];
}

function workflowStripeSupportedScopes() {
  return [
    { value: "read_write", label: "Read and write", description: "Connect Standard accounts with read/write platform access. Requires approval for write-side actions.", icon: "fa-solid fa-pen" },
    { value: "read_only", label: "Read only", description: "Read-only Stripe Connect access where supported by the app type.", icon: "fa-regular fa-eye" }
  ];
}

function workflowZoomSupportedScopes() {
  return [
    { value: "user:read:user", label: "Read users", description: "Read Zoom user profile data.", icon: "fa-regular fa-circle-user" },
    { value: "meeting:read:meeting", label: "Read meetings", description: "Read Zoom meeting metadata.", icon: "fa-solid fa-video" },
    { value: "meeting:write:meeting", label: "Write meetings", description: "Create and update Zoom meetings. Requires approval for write-side actions.", icon: "fa-solid fa-video-slash" },
    { value: "recording:read:recording", label: "Read recordings", description: "Read Zoom cloud recording metadata.", icon: "fa-solid fa-record-vinyl" }
  ];
}

function workflowSpotifySupportedScopes() {
  return [
    { value: "user-read-private", label: "Read profile", description: "Read private profile details such as country and product type.", icon: "fa-regular fa-circle-user" },
    { value: "user-read-email", label: "Read email", description: "Read the signed-in Spotify account email for connector labels.", icon: "fa-regular fa-envelope" },
    { value: "playlist-read-private", label: "Read private playlists", description: "Read private playlists visible to the user.", icon: "fa-solid fa-list" },
    { value: "playlist-modify-public", label: "Write public playlists", description: "Create and update public playlists. Requires approval for write-side actions.", icon: "fa-solid fa-music" },
    { value: "playlist-modify-private", label: "Write private playlists", description: "Create and update private playlists. Requires approval for write-side actions.", icon: "fa-solid fa-lock" }
  ];
}

function workflowStravaSupportedScopes() {
  return [
    { value: "read", label: "Read public data", description: "Read public profile, route, and segment data.", icon: "fa-regular fa-eye" },
    { value: "profile:read_all", label: "Read profile", description: "Read full athlete profile data.", icon: "fa-regular fa-circle-user" },
    { value: "activity:read", label: "Read activities", description: "Read public activities visible to the athlete.", icon: "fa-solid fa-person-running" },
    { value: "activity:read_all", label: "Read all activities", description: "Read private activities visible to the athlete.", icon: "fa-solid fa-lock-open" },
    { value: "activity:write", label: "Write activities", description: "Create and update activities. Requires approval for write-side actions.", icon: "fa-solid fa-pen" }
  ];
}

function workflowMailchimpSupportedScopes() {
  return [];
}

function workflowBitlySupportedScopes() {
  return [];
}

function workflowPayPalSupportedScopes() {
  return [];
}

function workflowShopifySupportedScopes() {
  return [
    { value: "read_products", label: "Read products", description: "Read Shopify product catalog data.", icon: "fa-solid fa-box" },
    { value: "write_products", label: "Write products", description: "Create and update Shopify products. Requires approval for write-side actions.", icon: "fa-solid fa-pen" },
    { value: "read_orders", label: "Read orders", description: "Read Shopify order data.", icon: "fa-solid fa-receipt" },
    { value: "write_orders", label: "Write orders", description: "Create and update Shopify orders. Requires approval for write-side actions.", icon: "fa-solid fa-cart-shopping" },
    { value: "read_customers", label: "Read customers", description: "Read Shopify customer records.", icon: "fa-regular fa-circle-user" },
    { value: "write_customers", label: "Write customers", description: "Create and update Shopify customers. Requires approval for write-side actions.", icon: "fa-solid fa-user-pen" },
    { value: "read_inventory", label: "Read inventory", description: "Read Shopify inventory levels and items.", icon: "fa-solid fa-boxes-stacked" },
    { value: "write_inventory", label: "Write inventory", description: "Update Shopify inventory levels. Requires approval for write-side actions.", icon: "fa-solid fa-warehouse" }
  ];
}

function workflowLinkedInSupportedScopes() {
  return [
    { value: "openid", label: "OpenID identity", description: "Identify the signed-in LinkedIn member.", icon: "fa-regular fa-id-card" },
    { value: "profile", label: "Read profile", description: "Read profile details available to the app.", icon: "fa-regular fa-circle-user" },
    { value: "email", label: "Read email", description: "Read the signed-in member email for connector labels.", icon: "fa-regular fa-envelope" },
    { value: "w_member_social", label: "Post as member", description: "Create member social posts. Requires LinkedIn product access and approval.", icon: "fa-solid fa-share-nodes" },
    { value: "r_organization_social", label: "Read organization social", description: "Read organization social activity when the app has access.", icon: "fa-solid fa-building" },
    { value: "w_organization_social", label: "Post as organization", description: "Create organization social posts. Requires approval for write-side actions.", icon: "fa-solid fa-pen" }
  ];
}

function workflowFacebookSupportedScopes() {
  return [
    { value: "public_profile", label: "Public profile", description: "Read the signed-in Facebook profile basics.", icon: "fa-regular fa-circle-user" },
    { value: "email", label: "Read email", description: "Read the account email where available.", icon: "fa-regular fa-envelope" },
    { value: "pages_show_list", label: "List pages", description: "List Facebook Pages managed by the signed-in account.", icon: "fa-solid fa-list" },
    { value: "pages_read_engagement", label: "Read page engagement", description: "Read Page content and engagement metadata.", icon: "fa-regular fa-eye" },
    { value: "pages_manage_posts", label: "Manage page posts", description: "Create and update Page posts. Requires approval for write-side actions.", icon: "fa-solid fa-pen" },
    { value: "leads_retrieval", label: "Read leads", description: "Read lead ads data when the app has approved access.", icon: "fa-solid fa-filter-circle-dollar" }
  ];
}

function workflowInstagramSupportedScopes() {
  return [
    { value: "instagram_basic", label: "Read profile and media", description: "Read basic Instagram account profile and media data.", icon: "fa-regular fa-circle-user" },
    { value: "instagram_manage_insights", label: "Read insights", description: "Read Instagram business and creator insights.", icon: "fa-solid fa-chart-line" },
    { value: "instagram_content_publish", label: "Publish content", description: "Publish Instagram media. Requires approval for write-side actions.", icon: "fa-solid fa-upload" },
    { value: "instagram_manage_comments", label: "Manage comments", description: "Read and manage comments for connected Instagram accounts.", icon: "fa-regular fa-comments" },
    { value: "pages_show_list", label: "List linked pages", description: "Find Facebook Pages linked to Instagram business accounts.", icon: "fa-solid fa-list" },
    { value: "pages_read_engagement", label: "Read linked pages", description: "Read Page metadata needed by Instagram Graph API flows.", icon: "fa-regular fa-eye" }
  ];
}

function workflowWhatsAppSupportedScopes() {
  return [
    { value: "whatsapp_business_management", label: "Manage business account", description: "Read and manage WhatsApp Business account assets.", icon: "fa-solid fa-briefcase" },
    { value: "whatsapp_business_messaging", label: "Send messages", description: "Send WhatsApp Business Cloud API messages. Requires approval for write-side actions.", icon: "fa-regular fa-message" },
    { value: "business_management", label: "Business management", description: "Manage business assets when required by the Meta app setup.", icon: "fa-solid fa-building" }
  ];
}

function workflowTwitterXSupportedScopes() {
  return [
    { value: "tweet.read", label: "Read posts", description: "Read X posts visible to the signed-in user.", icon: "fa-regular fa-eye" },
    { value: "users.read", label: "Read users", description: "Read X user profile information.", icon: "fa-regular fa-circle-user" },
    { value: "offline.access", label: "Stay connected", description: "Issue refresh tokens so workflows can continue after the access token expires.", icon: "fa-solid fa-rotate" },
    { value: "tweet.write", label: "Write posts", description: "Create posts. Requires approval for write-side actions.", icon: "fa-solid fa-pen" },
    { value: "like.read", label: "Read likes", description: "Read likes visible to the signed-in user.", icon: "fa-regular fa-heart" },
    { value: "follows.read", label: "Read follows", description: "Read following and follower relationships.", icon: "fa-solid fa-user-group" }
  ];
}

function workflowPlaidEnvironments() {
  return [
    { value: "sandbox", label: "Sandbox" },
    { value: "development", label: "Development" },
    { value: "production", label: "Production" }
  ];
}

function workflowPlaidNormalizeEnvironment(value) {
  const normalized = String(value || "sandbox").toLowerCase();
  return workflowPlaidEnvironments().some(function(environment) {
    return environment.value === normalized;
  }) ? normalized : "sandbox";
}

function workflowPlaidDefaultProducts() {
  return ["transactions"];
}

function workflowPlaidSupportedProducts() {
  return [
    { value: "transactions", label: "Transactions", description: "Sync account transactions for workflow triggers and bounded reads.", icon: "fa-solid fa-receipt" },
    { value: "auth", label: "Auth", description: "High-sensitivity account and routing data. Keep disabled until approval-gated tools exist.", icon: "fa-solid fa-lock" },
    { value: "identity", label: "Identity", description: "High-sensitivity identity data. Keep disabled until approval-gated tools exist.", icon: "fa-regular fa-id-card" },
    { value: "assets", label: "Assets", description: "Asset reports and financial snapshots for future approval-gated workflows.", icon: "fa-solid fa-chart-pie" },
    { value: "investments", label: "Investments", description: "Investment holdings and transactions for future scoped workflows.", icon: "fa-solid fa-chart-line" },
    { value: "liabilities", label: "Liabilities", description: "Loan and liability data for future scoped workflows.", icon: "fa-solid fa-scale-balanced" },
    { value: "recurring_transactions", label: "Recurring transactions", description: "Recurring income and payment streams for future workflow triggers.", icon: "fa-solid fa-rotate" }
  ];
}

function workflowPlaidNormalizeProducts(products) {
  const supported = workflowPlaidSupportedProducts().map(function(product) { return product.value; });
  const selected = Array.from(new Set((Array.isArray(products) ? products : []).filter(function(product) {
    return supported.indexOf(product) >= 0;
  })));
  return selected.length > 0 ? selected : workflowPlaidDefaultProducts();
}

function workflowPlaidProductLabel(value) {
  const match = workflowPlaidSupportedProducts().find(function(product) {
    return product.value === value;
  });
  return match ? match.label : value;
}

function plaidHealthText(values) {
  if (values.plaidLastSmokeStatus === "passed") {
    return "Smoke check passed";
  }
  if (values.plaidLastSmokeStatus === "failed" || values.plaidStatus === "error") {
    return "Smoke check failed";
  }
  return values.plaidStatus === "configured" && values.plaidConfigured ? "Ready for smoke check" : "Configuration needed";
}

function plaidLastSmokeText(values) {
  if (!values.plaidLastSmokeCheckedAt) {
    return "Not run";
  }
  return [values.plaidLastSmokeStatus || "checked", values.plaidLastSmokeCheckedAt].filter(Boolean).join(" · ");
}

function plaidLastLinkTitle(values) {
  return values.plaidLastLinkInstitution ? values.plaidLastLinkInstitution : "No institutions linked";
}

function plaidLastLinkText(values) {
  if (values.plaidLastLinkInstitution) {
    return [values.plaidLastLinkAccountCount ? String(values.plaidLastLinkAccountCount) + " account" + (Number(values.plaidLastLinkAccountCount) === 1 ? "" : "s") : "", values.plaidLastLinkAt ? "linked " + values.plaidLastLinkAt : ""].filter(Boolean).join(" · ") || "Plaid Link completed. Token exchange and Item persistence are next.";
  }
  return values.plaidConfigured ? "Use the plus button to launch Plaid Link and add another institution." : "Save the Plaid app before launching Plaid Link.";
}

function plaidConnectorState() {
  shellState.settings.connectors = shellState.settings.connectors || {};
  shellState.settings.connectors.plaid = shellState.settings.connectors.plaid || {};
  return shellState.settings.connectors.plaid;
}

function plaidItemStatusLabel(status) {
  const labels = {
    active: "Active",
    pending: "Pending",
    "login-required": "Login required",
    "consent-expired": "Consent expired",
    error: "Error",
    disconnected: "Disconnected"
  };
  return labels[status] || "Unknown";
}

function plaidItemStatusClass(status) {
  if (status === "active") {
    return "is-ready";
  }
  if (status === "pending") {
    return "is-pending";
  }
  return "is-needed";
}

function plaidItemStatusIcon(status) {
  if (status === "active") {
    return "fa-circle-check";
  }
  if (status === "pending") {
    return "fa-clock";
  }
  return "fa-triangle-exclamation";
}

function workflowOAuthConnectorIds() {
  return ["gmail", "google-drive", "google-calendar", "google-chat", "google-meet", "google-docs", "google-sheets", "google-slides", "google-analytics", "youtube", "slack", "github", "gitlab", "jira", "microsoft-teams", "notion", "microsoft-excel", "calendly", "discord", "linear", "stripe", "zoom", "spotify", "strava", "mailchimp", "bitly", "paypal", "shopify", "linkedin", "facebook", "instagram", "whatsapp", "twitter-x"];
}

function workflowOAuthConnectorUsesAppToken(connectorId) {
  return connectorId === "paypal";
}

function workflowOAuthConnectorUsesGoogleCredentials(connectorId) {
  return workflowOAuthConnectorProvider(connectorId) === "google";
}

function workflowDefaultScopesForConnector(connectorId) {
  if (connectorId === "github") {
    return workflowGitHubSupportedScopes().slice(0, 3).map(function(scope) { return scope.value; });
  }
  if (connectorId === "google-drive") {
    return ["https://www.googleapis.com/auth/userinfo.email", "https://www.googleapis.com/auth/drive.metadata.readonly", "https://www.googleapis.com/auth/drive.file"];
  }
  if (connectorId === "google-calendar") {
    return ["https://www.googleapis.com/auth/userinfo.email", "https://www.googleapis.com/auth/calendar.readonly", "https://www.googleapis.com/auth/calendar.events"];
  }
  if (connectorId === "google-chat") {
    return ["https://www.googleapis.com/auth/userinfo.email", "https://www.googleapis.com/auth/chat.spaces.readonly", "https://www.googleapis.com/auth/chat.messages"];
  }
  if (connectorId === "google-meet") {
    return ["https://www.googleapis.com/auth/userinfo.email", "https://www.googleapis.com/auth/meetings.space.readonly", "https://www.googleapis.com/auth/meetings.space.created", "https://www.googleapis.com/auth/meetings.space.settings"];
  }
  if (connectorId === "google-docs") {
    return ["https://www.googleapis.com/auth/userinfo.email", "https://www.googleapis.com/auth/documents.readonly", "https://www.googleapis.com/auth/documents"];
  }
  if (connectorId === "google-sheets") {
    return ["https://www.googleapis.com/auth/userinfo.email", "https://www.googleapis.com/auth/spreadsheets.readonly", "https://www.googleapis.com/auth/spreadsheets"];
  }
  if (connectorId === "google-slides") {
    return ["https://www.googleapis.com/auth/userinfo.email", "https://www.googleapis.com/auth/presentations.readonly", "https://www.googleapis.com/auth/presentations"];
  }
  if (connectorId === "google-analytics") {
    return ["https://www.googleapis.com/auth/userinfo.email", "https://www.googleapis.com/auth/analytics.readonly"];
  }
  if (connectorId === "youtube") {
    return ["https://www.googleapis.com/auth/userinfo.email", "https://www.googleapis.com/auth/youtube.readonly"];
  }
  if (connectorId === "slack") {
    return ["channels:read", "channels:history", "chat:write", "users:read"];
  }
  if (connectorId === "gitlab") {
    return workflowGitLabSupportedScopes().slice(0, 2).map(function(scope) { return scope.value; });
  }
  if (connectorId === "jira") {
    return ["read:jira-user", "read:jira-work", "write:jira-work", "offline_access"];
  }
  if (connectorId === "microsoft-teams") {
    return ["offline_access", "User.Read", "Team.ReadBasic.All", "ChannelMessage.Send"];
  }
  if (connectorId === "notion") {
    return [];
  }
  if (connectorId === "microsoft-excel") {
    return ["offline_access", "User.Read", "Files.ReadWrite", "Sites.Read.All"];
  }
  if (connectorId === "calendly") {
    return workflowCalendlySupportedScopes().slice(0, 3).map(function(scope) { return scope.value; });
  }
  if (connectorId === "discord") {
    return ["identify", "email", "guilds"];
  }
  if (connectorId === "linear") {
    return ["read", "issues:create", "comments:create"];
  }
  if (connectorId === "stripe") {
    return ["read_write"];
  }
  if (connectorId === "zoom") {
    return ["user:read:user", "meeting:read:meeting", "meeting:write:meeting"];
  }
  if (connectorId === "spotify") {
    return ["user-read-private", "user-read-email", "playlist-read-private"];
  }
  if (connectorId === "strava") {
    return ["read", "profile:read_all", "activity:read"];
  }
  if (connectorId === "mailchimp" || connectorId === "bitly" || connectorId === "paypal") {
    return [];
  }
  if (connectorId === "shopify") {
    return ["read_products", "read_orders", "write_orders"];
  }
  if (connectorId === "linkedin") {
    return ["openid", "profile", "email", "w_member_social"];
  }
  if (connectorId === "facebook") {
    return ["public_profile", "email", "pages_show_list", "pages_read_engagement"];
  }
  if (connectorId === "instagram") {
    return ["instagram_basic", "instagram_manage_insights", "pages_show_list", "pages_read_engagement"];
  }
  if (connectorId === "whatsapp") {
    return ["whatsapp_business_management", "whatsapp_business_messaging"];
  }
  if (connectorId === "twitter-x") {
    return ["tweet.read", "users.read", "offline.access"];
  }
  return workflowGmailSupportedScopes().map(function(scope) { return scope.value; });
}

function workflowSupportedScopesForConnector(connectorId) {
  if (connectorId === "github") return workflowGitHubSupportedScopes();
  if (connectorId === "google-drive") return workflowGoogleDriveSupportedScopes();
  if (connectorId === "google-calendar") return workflowGoogleCalendarSupportedScopes();
  if (connectorId === "google-chat") return workflowGoogleChatSupportedScopes();
  if (connectorId === "google-meet") return workflowGoogleMeetSupportedScopes();
  if (connectorId === "google-docs") return workflowGoogleDocsSupportedScopes();
  if (connectorId === "google-sheets") return workflowGoogleSheetsSupportedScopes();
  if (connectorId === "google-slides") return workflowGoogleSlidesSupportedScopes();
  if (connectorId === "google-analytics") return workflowGoogleAnalyticsSupportedScopes();
  if (connectorId === "youtube") return workflowYouTubeSupportedScopes();
  if (connectorId === "slack") return workflowSlackSupportedScopes();
  if (connectorId === "gitlab") return workflowGitLabSupportedScopes();
  if (connectorId === "jira") return workflowJiraSupportedScopes();
  if (connectorId === "microsoft-teams") return workflowMicrosoftTeamsSupportedScopes();
  if (connectorId === "notion") return workflowNotionSupportedScopes();
  if (connectorId === "microsoft-excel") return workflowMicrosoftExcelSupportedScopes();
  if (connectorId === "calendly") return workflowCalendlySupportedScopes();
  if (connectorId === "discord") return workflowDiscordSupportedScopes();
  if (connectorId === "linear") return workflowLinearSupportedScopes();
  if (connectorId === "stripe") return workflowStripeSupportedScopes();
  if (connectorId === "zoom") return workflowZoomSupportedScopes();
  if (connectorId === "spotify") return workflowSpotifySupportedScopes();
  if (connectorId === "strava") return workflowStravaSupportedScopes();
  if (connectorId === "mailchimp") return workflowMailchimpSupportedScopes();
  if (connectorId === "bitly") return workflowBitlySupportedScopes();
  if (connectorId === "paypal") return workflowPayPalSupportedScopes();
  if (connectorId === "shopify") return workflowShopifySupportedScopes();
  if (connectorId === "linkedin") return workflowLinkedInSupportedScopes();
  if (connectorId === "facebook") return workflowFacebookSupportedScopes();
  if (connectorId === "instagram") return workflowInstagramSupportedScopes();
  if (connectorId === "whatsapp") return workflowWhatsAppSupportedScopes();
  if (connectorId === "twitter-x") return workflowTwitterXSupportedScopes();
  return workflowGmailSupportedScopes();
}

function workflowNormalizeScopesForConnector(connectorId, scopes) {
  if (connectorId === "gmail") return workflowGmailNormalizeScopes(scopes);
  return workflowGitHubNormalizeScopes(scopes);
}

function workflowOAuthConnectorMeta(connectorId) {
  const map = {
    gmail: { name: "Gmail", brandClass: "gmail", icon: "fa-brands fa-google", iconSrc: "/assets/connectors/gmail.svg", setupCopy: "Configure the Google OAuth client once. Workflow nodes only ask users to connect or choose an account.", docsUrl: "https://developers.google.com/workspace/guides/create-credentials", scopesUrl: "https://developers.google.com/workspace/gmail/api/auth/scopes" },
    "google-drive": { name: "Google Drive", brandClass: "google-drive", icon: "fa-brands fa-google-drive", iconSrc: "/assets/connectors/google-drive.svg", setupCopy: "Configure one OAuth client for workflow Google Drive API nodes and account connections.", docsUrl: "https://developers.google.com/identity/protocols/oauth2/web-server", scopesUrl: "https://developers.google.com/identity/protocols/oauth2/scopes#drive" },
    "google-calendar": { name: "Google Calendar", brandClass: "google-calendar", icon: "fa-regular fa-calendar", iconSrc: "/assets/connectors/google-calendar.svg", setupCopy: "Configure one Google OAuth client for Calendar event API nodes and account connections.", docsUrl: "https://developers.google.com/identity/protocols/oauth2/web-server", scopesUrl: "https://developers.google.com/identity/protocols/oauth2/scopes#calendar" },
    "google-chat": { name: "Google Chat", brandClass: "google-chat", icon: "fa-brands fa-google", iconSrc: "/assets/connectors/google-chat.svg", setupCopy: "Configure one Google OAuth client for Chat message API nodes and account connections.", docsUrl: "https://developers.google.com/identity/protocols/oauth2/web-server", scopesUrl: "https://developers.google.com/workspace/chat/authenticate-authorize" },
    "google-meet": { name: "Google Meet", brandClass: "google-meet", icon: "fa-solid fa-video", iconSrc: "/assets/connectors/google-meet-color.png", setupCopy: "Configure one Google OAuth client for Meet REST API nodes and account connections.", docsUrl: "https://developers.google.com/identity/protocols/oauth2/web-server", scopesUrl: "https://developers.google.com/workspace/meet/api/guides/authenticate-authorize" },
    "google-docs": { name: "Google Docs", brandClass: "google-docs", icon: "fa-regular fa-file-lines", iconSrc: "/assets/connectors/google-docs.svg", setupCopy: "Configure one Google OAuth client for Docs API nodes and account connections.", docsUrl: "https://developers.google.com/identity/protocols/oauth2/web-server", scopesUrl: "https://developers.google.com/docs/api/auth" },
    "google-sheets": { name: "Google Sheets", brandClass: "google-sheets", icon: "fa-solid fa-table-cells", iconSrc: "/assets/connectors/google-sheets-trigger.svg", setupCopy: "Configure one Google OAuth client for Sheets API nodes and account connections.", docsUrl: "https://developers.google.com/identity/protocols/oauth2/web-server", scopesUrl: "https://developers.google.com/sheets/api/scopes" },
    "google-slides": { name: "Google Slides", brandClass: "google-slides", icon: "fa-regular fa-window-maximize", iconSrc: "/assets/connectors/google-slides.svg", setupCopy: "Configure one Google OAuth client for Slides API nodes and account connections.", docsUrl: "https://developers.google.com/identity/protocols/oauth2/web-server", scopesUrl: "https://developers.google.com/slides/api/scopes" },
    "google-analytics": { name: "Google Analytics", brandClass: "google-analytics", icon: "fa-solid fa-chart-line", iconSrc: "/assets/connectors/google-analytics.svg", setupCopy: "Configure one Google OAuth client for Analytics Data API nodes and account connections.", docsUrl: "https://developers.google.com/identity/protocols/oauth2/web-server", scopesUrl: "https://developers.google.com/analytics/devguides/reporting/data/v1/authorization" },
    youtube: { name: "YouTube", brandClass: "youtube", icon: "fa-brands fa-youtube", iconSrc: "/assets/connectors/youtube.svg", setupCopy: "Configure one Google OAuth client for YouTube Data API nodes and account connections.", docsUrl: "https://developers.google.com/identity/protocols/oauth2/web-server", scopesUrl: "https://developers.google.com/youtube/v3/guides/auth/installed-apps" },
    slack: { name: "Slack", brandClass: "slack", icon: "fa-brands fa-slack", iconSrc: "/assets/connectors/slack.svg", setupCopy: "Configure one Slack OAuth app for workspace API nodes and account connections.", docsUrl: "https://api.slack.com/authentication/oauth-v2", scopesUrl: "https://api.slack.com/scopes" },
    github: { name: "GitHub", brandClass: "github", icon: "fa-brands fa-github", iconSrc: "/assets/connectors/github.svg", setupCopy: "Configure one OAuth client for workflow GitHub API nodes and account connections.", docsUrl: "https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app", scopesUrl: "https://docs.github.com/en/developers/apps/scopes-for-oauth-apps" },
    gitlab: { name: "GitLab", brandClass: "gitlab", icon: "fa-brands fa-gitlab", iconSrc: "/assets/connectors/gitlab.svg", setupCopy: "Configure one OAuth client for workflow GitLab API nodes and account connections.", docsUrl: "https://docs.gitlab.com/integration/oauth_provider/", scopesUrl: "https://docs.gitlab.com/integration/oauth_provider/" },
    jira: { name: "Jira", brandClass: "jira", icon: "fa-brands fa-jira", iconSrc: "/assets/connectors/jira-software.svg", setupCopy: "Configure one Atlassian OAuth app for Jira API nodes and account connections.", docsUrl: "https://developer.atlassian.com/cloud/jira/platform/oauth-2-3lo-apps/", scopesUrl: "https://developer.atlassian.com/cloud/jira/platform/scopes-for-oauth-2-3LO-and-forge-apps/" },
    "microsoft-teams": { name: "Microsoft Teams", brandClass: "microsoft", icon: "fa-brands fa-microsoft", iconSrc: "", setupCopy: "Configure one Microsoft identity app for Teams Graph API nodes and account connections.", docsUrl: "https://learn.microsoft.com/graph/auth-v2-user", scopesUrl: "https://learn.microsoft.com/graph/permissions-reference" },
    notion: { name: "Notion", brandClass: "notion", icon: "fa-solid fa-n", iconSrc: "/assets/connectors/notion.svg", setupCopy: "Configure one Notion OAuth integration for workspace API nodes and account connections.", docsUrl: "https://developers.notion.com/docs/authorization", scopesUrl: "https://developers.notion.com/docs/authorization" },
    "microsoft-excel": { name: "Microsoft Excel", brandClass: "excel", icon: "fa-solid fa-table", iconSrc: "/assets/connectors/microsoft-excel.svg", setupCopy: "Configure one Microsoft identity app for Excel and workbook Graph API nodes.", docsUrl: "https://learn.microsoft.com/graph/auth-v2-user", scopesUrl: "https://learn.microsoft.com/graph/permissions-reference" },
    calendly: { name: "Calendly", brandClass: "calendly", icon: "fa-regular fa-calendar-check", iconSrc: "/assets/connectors/calendly_ef9e093425.svg", setupCopy: "Configure one OAuth client for workflow Calendly scheduling API nodes and account connections.", docsUrl: "https://developer.calendly.com/creating-an-oauth-app", scopesUrl: "https://developer.calendly.com/scopes" },
    discord: { name: "Discord", brandClass: "discord", icon: "fa-brands fa-discord", iconSrc: "/assets/connectors/discord.svg", setupCopy: "Configure one Discord OAuth app for Discord API nodes and account connections.", docsUrl: "https://discord.com/developers/docs/topics/oauth2", scopesUrl: "https://discord.com/developers/docs/topics/oauth2#shared-resources-oauth2-scopes" },
    linear: { name: "Linear", brandClass: "linear", icon: "fa-solid fa-diamond", iconSrc: "/assets/connectors/linear.svg", setupCopy: "Configure one Linear OAuth app for Linear API nodes and account connections.", docsUrl: "https://developers.linear.app/docs/oauth/authentication", scopesUrl: "https://developers.linear.app/docs/oauth/authentication" },
    stripe: { name: "Stripe", brandClass: "stripe", icon: "fa-brands fa-stripe", iconSrc: "/assets/connectors/stripe-trigger.svg", setupCopy: "Configure one Stripe Connect OAuth client for Stripe API nodes and account connections.", docsUrl: "https://docs.stripe.com/connect/oauth-reference", scopesUrl: "https://docs.stripe.com/connect/oauth-reference" },
    zoom: { name: "Zoom", brandClass: "zoom", icon: "fa-solid fa-video", iconSrc: "/assets/connectors/zoom.svg", setupCopy: "Configure one Zoom OAuth app for meetings, recordings, and user API nodes.", docsUrl: "https://developers.zoom.us/docs/integrations/oauth/", scopesUrl: "https://developers.zoom.us/docs/integrations/oauth-scopes/" },
    spotify: { name: "Spotify", brandClass: "spotify", icon: "fa-brands fa-spotify", iconSrc: "/assets/connectors/spotify.svg", setupCopy: "Configure one Spotify OAuth app for playlist, track, artist, and playback metadata API nodes.", docsUrl: "https://developer.spotify.com/documentation/web-api/tutorials/code-flow", scopesUrl: "https://developer.spotify.com/documentation/web-api/concepts/scopes" },
    strava: { name: "Strava", brandClass: "strava", icon: "fa-solid fa-person-running", iconSrc: "/assets/connectors/strava-trigger.svg", setupCopy: "Configure one Strava OAuth app for activity, route, athlete, and webhook-backed API nodes.", docsUrl: "https://developers.strava.com/docs/authentication/", scopesUrl: "https://developers.strava.com/docs/authentication/" },
    mailchimp: { name: "Mailchimp", brandClass: "mailchimp", icon: "fa-solid fa-envelope-open-text", iconSrc: "/assets/connectors/mailchimp.svg", setupCopy: "Configure one Mailchimp OAuth app for audience, campaign, automation, and reporting API nodes.", docsUrl: "https://mailchimp.com/developer/marketing/guides/access-user-data-oauth-2/", scopesUrl: "https://mailchimp.com/developer/marketing/guides/access-user-data-oauth-2/" },
    bitly: { name: "Bitly", brandClass: "bitly", icon: "fa-solid fa-link", iconSrc: "/assets/connectors/bitly.svg", setupCopy: "Configure one Bitly OAuth app for link shortening, groups, campaigns, and click reporting API nodes.", docsUrl: "https://dev.bitly.com/docs/getting-started/authentication/", scopesUrl: "https://dev.bitly.com/docs/getting-started/authentication/" },
    paypal: { name: "PayPal", brandClass: "paypal", icon: "fa-brands fa-paypal", iconSrc: "/assets/connectors/paypal-trigger.svg", setupCopy: "Configure one PayPal REST app for app-token checkout, payments, invoice, subscription, and webhook API nodes.", docsUrl: "https://developer.paypal.com/api/rest/authentication/", scopesUrl: "https://developer.paypal.com/api/rest/authentication/" },
    shopify: { name: "Shopify", brandClass: "shopify", icon: "fa-brands fa-shopify", iconSrc: "/assets/connectors/shopify.svg", setupCopy: "Configure one Shopify app. Each connected account prompts for a shop domain before OAuth starts.", docsUrl: "https://shopify.dev/docs/apps/auth/oauth/getting-started", scopesUrl: "https://shopify.dev/docs/api/usage/access-scopes" },
    linkedin: { name: "LinkedIn", brandClass: "linkedin", icon: "fa-brands fa-linkedin", iconSrc: "/assets/connectors/linkedin-social.svg", setupCopy: "Configure one LinkedIn OAuth app for profile, social posting, organization, and lead workflows.", docsUrl: "https://learn.microsoft.com/linkedin/shared/authentication/authorization-code-flow", scopesUrl: "https://learn.microsoft.com/linkedin/shared/authentication/authorization-code-flow" },
    facebook: { name: "Facebook", brandClass: "facebook", icon: "fa-brands fa-facebook", iconSrc: "/assets/connectors/facebook.svg", setupCopy: "Configure one Meta OAuth app for Facebook Graph API page, post, lead, and engagement workflows.", docsUrl: "https://developers.facebook.com/docs/facebook-login/guides/advanced/manual-flow/", scopesUrl: "https://developers.facebook.com/docs/permissions/reference/" },
    instagram: { name: "Instagram", brandClass: "instagram", icon: "fa-brands fa-instagram", iconSrc: "/assets/connectors/instagram.svg", setupCopy: "Configure one Meta OAuth app for Instagram Graph API media, comment, publishing, and insights workflows.", docsUrl: "https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/", scopesUrl: "https://developers.facebook.com/docs/permissions/reference/" },
    whatsapp: { name: "WhatsApp", brandClass: "whatsapp", icon: "fa-brands fa-whatsapp", iconSrc: "/assets/connectors/whatsapp-business-cloud.svg", setupCopy: "Configure one Meta OAuth app for WhatsApp Business Cloud API messaging and business account workflows.", docsUrl: "https://developers.facebook.com/docs/whatsapp/cloud-api/get-started/", scopesUrl: "https://developers.facebook.com/docs/permissions/reference/" },
    "twitter-x": { name: "Twitter / X", brandClass: "twitter-x", icon: "fa-brands fa-x-twitter", iconSrc: "/assets/connectors/twitter-x.svg", setupCopy: "Configure one X OAuth 2.0 app. The reusable OAuth flow handles PKCE for account connections.", docsUrl: "https://docs.x.com/fundamentals/authentication/oauth-2-0/authorization-code", scopesUrl: "https://docs.x.com/fundamentals/authentication/oauth-2-0/authorization-code" }
  };
  return map[connectorId] || { name: connectorId, brandClass: connectorId, iconSrc: "", setupCopy: "Configure this OAuth connector.", docsUrl: "", scopesUrl: "" };
}

function workflowOAuthConnectorProvider(connectorId) {
  if (connectorId === "github" || connectorId === "gitlab" || connectorId === "calendly") return connectorId;
  if (connectorId === "slack" || connectorId === "notion" || connectorId === "discord" || connectorId === "linear") return connectorId;
  if (connectorId === "stripe" || connectorId === "zoom" || connectorId === "spotify" || connectorId === "strava") return connectorId;
  if (connectorId === "mailchimp" || connectorId === "bitly") return connectorId;
  if (connectorId === "paypal") return connectorId;
  if (connectorId === "shopify") return connectorId;
  if (connectorId === "linkedin" || connectorId === "facebook" || connectorId === "instagram" || connectorId === "whatsapp" || connectorId === "twitter-x") return connectorId;
  if (connectorId === "jira") return "atlassian";
  if (connectorId === "microsoft-teams" || connectorId === "microsoft-excel") return "microsoft";
  return "google";
}

function workflowOAuthAuthorizationEndpoint(connectorId) {
  if (connectorId === "github") return "https://github.com/login/oauth/authorize";
  if (connectorId === "slack") return "https://slack.com/oauth/v2/authorize";
  if (connectorId === "gitlab") return "https://gitlab.com/oauth/authorize";
  if (connectorId === "jira") return "https://auth.atlassian.com/authorize";
  if (connectorId === "microsoft-teams" || connectorId === "microsoft-excel") return "https://login.microsoftonline.com/common/oauth2/v2.0/authorize";
  if (connectorId === "notion") return "https://api.notion.com/v1/oauth/authorize";
  if (connectorId === "calendly") return "https://auth.calendly.com/oauth/authorize";
  if (connectorId === "discord") return "https://discord.com/oauth2/authorize";
  if (connectorId === "linear") return "https://linear.app/oauth/authorize";
  if (connectorId === "stripe") return "https://connect.stripe.com/oauth/authorize";
  if (connectorId === "zoom") return "https://zoom.us/oauth/authorize";
  if (connectorId === "spotify") return "https://accounts.spotify.com/authorize";
  if (connectorId === "strava") return "https://www.strava.com/oauth/authorize";
  if (connectorId === "mailchimp") return "https://login.mailchimp.com/oauth2/authorize";
  if (connectorId === "bitly") return "https://bitly.com/oauth/authorize";
  if (connectorId === "paypal") return "https://www.paypal.com/signin/authorize";
  if (connectorId === "shopify") return "https://shop.myshopify.com/admin/oauth/authorize";
  if (connectorId === "linkedin") return "https://www.linkedin.com/oauth/v2/authorization";
  if (connectorId === "facebook" || connectorId === "instagram" || connectorId === "whatsapp") return "https://www.facebook.com/v25.0/dialog/oauth";
  if (connectorId === "twitter-x") return "https://x.com/i/oauth2/authorize";
  return "https://accounts.google.com/o/oauth2/v2/auth";
}

function workflowOAuthTokenEndpoint(connectorId) {
  if (connectorId === "github") return "https://github.com/login/oauth/access_token";
  if (connectorId === "slack") return "https://slack.com/api/oauth.v2.access";
  if (connectorId === "gitlab") return "https://gitlab.com/oauth/token";
  if (connectorId === "jira") return "https://auth.atlassian.com/oauth/token";
  if (connectorId === "microsoft-teams" || connectorId === "microsoft-excel") return "https://login.microsoftonline.com/common/oauth2/v2.0/token";
  if (connectorId === "notion") return "https://api.notion.com/v1/oauth/token";
  if (connectorId === "calendly") return "https://auth.calendly.com/oauth/token";
  if (connectorId === "discord") return "https://discord.com/api/oauth2/token";
  if (connectorId === "linear") return "https://api.linear.app/oauth/token";
  if (connectorId === "stripe") return "https://connect.stripe.com/oauth/token";
  if (connectorId === "zoom") return "https://zoom.us/oauth/token";
  if (connectorId === "spotify") return "https://accounts.spotify.com/api/token";
  if (connectorId === "strava") return "https://www.strava.com/oauth/token";
  if (connectorId === "mailchimp") return "https://login.mailchimp.com/oauth2/token";
  if (connectorId === "bitly") return "https://api-ssl.bitly.com/oauth/access_token";
  if (connectorId === "paypal") return "https://api-m.paypal.com/v1/oauth2/token";
  if (connectorId === "shopify") return "https://shop.myshopify.com/admin/oauth/access_token";
  if (connectorId === "linkedin") return "https://www.linkedin.com/oauth/v2/accessToken";
  if (connectorId === "facebook" || connectorId === "instagram" || connectorId === "whatsapp") return "https://graph.facebook.com/v25.0/oauth/access_token";
  if (connectorId === "twitter-x") return "https://api.x.com/2/oauth2/token";
  return "https://oauth2.googleapis.com/token";
}

function githubAccountDisplayName(account) {
  return account && account.accountEmail ? account.accountEmail : "GitHub user not available";
}

function githubAccountMetaText(account) {
  if (!account) {
    return "";
  }
  const status = account.status || "";
  const label = account.label && account.label !== account.accountEmail ? account.label : "GitHub connection";
  return [status, label].filter(Boolean).join(" · ");
}

function oauthConnectorAccountDisplayName(account, connectorName) {
  return account && account.accountEmail ? account.accountEmail : connectorName + " user not available";
}

function oauthConnectorAccountMetaText(account, connectorName) {
  if (!account) {
    return "";
  }
  const status = account.status || "";
  const label = account.label && account.label !== account.accountEmail ? account.label : connectorName + " connection";
  return [status, label].filter(Boolean).join(" · ");
}

function workflowVisibleOAuthConnectorAccounts(accounts) {
  const connectedEmails = {};
  (Array.isArray(accounts) ? accounts : []).forEach(function(account) {
    if (account && account.status === "connected") {
      const key = workflowOAuthAccountEmailKey(account);
      if (key) {
        connectedEmails[key] = true;
      }
    }
  });
  return (Array.isArray(accounts) ? accounts : []).filter(function(account) {
    if (!account || account.status === "connected") {
      return Boolean(account);
    }
    const key = workflowOAuthAccountEmailKey(account);
    return !key || !connectedEmails[key];
  });
}

function workflowOAuthAccountEmailKey(account) {
  const email = String(account && account.accountEmail || "").trim().toLowerCase();
  return email ? String(account.connectorId || "") + ":" + email : "";
}

function standardOAuthConnectorGuideHtml(connectorId, values, scopes) {
  const meta = workflowOAuthConnectorMeta(connectorId);
  const redirectUri = values[connectorId + "RedirectUri"] || window.location.origin + "/oauth/callback";
  return "<aside class='connector-guide-panel' aria-label='" + escapeAttr(meta.name) + " connector setup guide'>" +
    "<header id='" + escapeAttr(connectorId) + "-help-overview'><span><i class='" + escapeAttr(meta.icon || "fa-solid fa-plug") + "' aria-hidden='true'></i></span><div><h4>" + escapeHtml(meta.name) + " setup guide</h4><p>Create an OAuth app, then paste its credentials here.</p></div></header>" +
    "<nav aria-label='" + escapeAttr(meta.name) + " setup sections'>" +
      "<a href='#" + escapeAttr(connectorId) + "-help-client-id'>Client ID</a>" +
      "<a href='#" + escapeAttr(connectorId) + "-help-client-secret'>Secret</a>" +
      "<a href='#" + escapeAttr(connectorId) + "-help-redirect-uri'>Redirect URI</a>" +
      "<a href='#" + escapeAttr(connectorId) + "-help-scopes'>Scopes</a>" +
    "</nav>" +
    "<section id='" + escapeAttr(connectorId) + "-help-client-id' class='connector-guide-section'>" +
      "<h5>1. Create the OAuth app</h5>" +
      "<p>Create an OAuth app in " + escapeHtml(meta.name) + " and register this dashboard callback URL.</p>" +
      "<div class='connector-guide-links'>" + (meta.docsUrl ? "<a href='" + escapeAttr(meta.docsUrl) + "' target='_blank' rel='noreferrer'>" + escapeHtml(meta.name) + " OAuth docs</a>" : "") + "</div>" +
    "</section>" +
    "<section id='" + escapeAttr(connectorId) + "-help-client-secret' class='connector-guide-section'><h5>2. Copy the client secret</h5><p>Paste the client ID and secret. When rotating later, enter only the new secret.</p></section>" +
    "<section id='" + escapeAttr(connectorId) + "-help-redirect-uri' class='connector-guide-section'><h5>3. Add the callback URL</h5><p>Add this exact redirect URI to the OAuth app.</p><code>" + escapeHtml(redirectUri) + "</code></section>" +
    "<section id='" + escapeAttr(connectorId) + "-help-scopes' class='connector-guide-section'><h5>4. Choose allowed scopes</h5><p>Use the smallest set needed by the workflows you plan to run.</p><div class='connector-guide-links'>" + (meta.scopesUrl ? "<a href='" + escapeAttr(meta.scopesUrl) + "' target='_blank' rel='noreferrer'>" + escapeHtml(meta.name) + " scope reference</a>" : "") + "</div></section>" +
  "</aside>";
}

function githubConnectorGuideHtml(values, scopes) {
  const redirectUri = values.githubRedirectUri || window.location.origin + "/oauth/callback";
  return "<aside class='connector-guide-panel' aria-label='GitHub connector setup guide'>" +
    "<header id='github-help-overview'><span><i class='fa-brands fa-github' aria-hidden='true'></i></span><div><h4>GitHub setup guide</h4><p>Create a GitHub OAuth app, then paste its credentials here.</p></div></header>" +
    "<nav aria-label='GitHub setup sections'>" +
      "<a href='#github-help-client-id'>Client ID</a>" +
      "<a href='#github-help-client-secret'>Secret</a>" +
      "<a href='#github-help-redirect-uri'>Redirect URI</a>" +
      "<a href='#github-help-scopes'>Scopes</a>" +
    "</nav>" +
    "<section id='github-help-client-id' class='connector-guide-section'>" +
      "<h5>1. Create the OAuth app</h5>" +
      "<p>Create an OAuth app in GitHub Developer settings. Use the dashboard origin for the homepage URL.</p>" +
      "<div class='connector-guide-links'>" +
        "<a href='https://github.com/settings/developers' target='_blank' rel='noreferrer'>Developer settings</a>" +
        "<a href='https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app' target='_blank' rel='noreferrer'>Create OAuth app</a>" +
      "</div>" +
    "</section>" +
    "<section id='github-help-client-secret' class='connector-guide-section'>" +
      "<h5>2. Copy the client secret</h5>" +
      "<p>Paste the client ID and generated client secret. When rotating later, enter only the new secret.</p>" +
    "</section>" +
    "<section id='github-help-redirect-uri' class='connector-guide-section'>" +
      "<h5>3. Add the callback URL</h5>" +
      "<p>Add this exact value as the GitHub OAuth app <b>Authorization callback URL</b>.</p>" +
      "<code>" + escapeHtml(redirectUri) + "</code>" +
    "</section>" +
    "<section id='github-help-scopes' class='connector-guide-section'>" +
      "<h5>4. Choose allowed scopes</h5>" +
      "<p>The default scopes identify the user and org context. Add repository scopes only when a workflow needs authenticated repository API access.</p>" +
      "<div class='connector-guide-links'><a href='https://docs.github.com/en/developers/apps/scopes-for-oauth-apps' target='_blank' rel='noreferrer'>GitHub scope reference</a></div>" +
    "</section>" +
  "</aside>";
}

function appleDeveloperConnectorGuideHtml(values, bundleIds) {
  return "<aside class='connector-guide-panel' aria-label='Apple Developer connector setup guide'>" +
    "<header id='apple-developer-help-overview'><span><i class='fa-brands fa-apple' aria-hidden='true'></i></span><div><h4>Apple Developer setup guide</h4><p>Create an App Store Connect API key for CI and deployment automation.</p></div></header>" +
    "<nav aria-label='Apple Developer setup sections'>" +
      "<a href='#apple-developer-help-key-id'>Key ID</a>" +
      "<a href='#apple-developer-help-issuer-id'>Issuer ID</a>" +
      "<a href='#apple-developer-help-private-key'>Private key</a>" +
      "<a href='#apple-developer-help-bundle-ids'>Bundle IDs</a>" +
    "</nav>" +
    "<section id='apple-developer-help-key-id' class='connector-guide-section'>" +
      "<h5>1. Create an App Store Connect API key</h5>" +
      "<p>In App Store Connect, create an API key under <b>Users and Access</b> with the minimum role your deployment workflow needs.</p>" +
      "<div class='connector-guide-links'><a href='https://developer.apple.com/documentation/appstoreconnectapi/creating-api-keys-for-app-store-connect-api' target='_blank' rel='noreferrer'>Create API keys</a><a href='https://developer.apple.com/documentation/appstoreconnectapi' target='_blank' rel='noreferrer'>App Store Connect API</a></div>" +
    "</section>" +
    "<section id='apple-developer-help-issuer-id' class='connector-guide-section'><h5>2. Copy issuer, key, and team IDs</h5><p>Use the Issuer ID and Key ID shown with the API key. The Team ID comes from the Apple Developer account used by the workflow.</p></section>" +
    "<section id='apple-developer-help-private-key' class='connector-guide-section'><h5>3. Store the .p8 key once</h5><p>Paste the downloaded private key here. Apple only allows the key file to be downloaded once, so rotate the key if it is lost.</p></section>" +
    "<section id='apple-developer-help-bundle-ids' class='connector-guide-section'><h5>4. Target apps</h5><p>Add bundle identifiers for the apps this connector should expose to workflow setup and deployment actions.</p><code>" + escapeHtml(bundleIds.length ? bundleIds.join(", ") : "No bundle IDs") + "</code></section>" +
  "</aside>";
}

function plaidConnectorGuideHtml(values, products) {
  return "<aside class='connector-guide-panel' aria-label='Plaid connector setup guide'>" +
    "<header id='plaid-help-overview'><span><i class='fa-solid fa-building-columns' aria-hidden='true'></i></span><div><h4>Plaid setup guide</h4><p>Create or select a Plaid app in the Plaid Dashboard, then copy its backend credentials and Link settings here.</p></div></header>" +
    "<nav aria-label='Plaid setup sections'>" +
      "<a href='#plaid-help-environment'>Environment</a>" +
      "<a href='#plaid-help-client-id'>Client ID</a>" +
      "<a href='#plaid-help-secret'>Secret</a>" +
      "<a href='#plaid-help-country-codes'>Countries</a>" +
      "<a href='#plaid-help-language'>Language</a>" +
      "<a href='#plaid-help-products'>Products</a>" +
      "<a href='#plaid-help-webhook-url'>Webhook URL</a>" +
      "<a href='#plaid-help-redirect-uri'>Redirect URI</a>" +
    "</nav>" +
    "<section id='plaid-help-environment' class='connector-guide-section'><h5>1. Choose environment</h5><p>Use the environment that matches the Plaid keys you are copying: sandbox for local test Items, development for approved live-institution testing, and production only after Plaid has approved the app.</p><div class='connector-guide-links'><a href='https://plaid.com/docs/api/' target='_blank' rel='noreferrer'>Plaid API access</a><a href='https://dashboard.plaid.com/team/keys' target='_blank' rel='noreferrer'>Dashboard API keys</a></div></section>" +
    "<section id='plaid-help-client-id' class='connector-guide-section'><h5>2. Copy client ID</h5><p>Find the <b>client_id</b> in the Plaid Dashboard API keys page. Copy the value for the same environment selected above; Plaid API calls require this ID with its matching secret.</p><div class='connector-guide-links'><a href='https://dashboard.plaid.com/team/keys' target='_blank' rel='noreferrer'>Dashboard API keys</a><a href='https://plaid.com/docs/api/' target='_blank' rel='noreferrer'>Authentication fields</a></div></section>" +
    "<section id='plaid-help-secret' class='connector-guide-section'><h5>3. Store app secret</h5><p>Find or rotate the Plaid <b>secret</b> on the same Dashboard API keys page as the client ID. The app secret is stored through the local secret registry and never returned to dashboard JavaScript after save.</p><div class='connector-guide-links'><a href='https://dashboard.plaid.com/team/keys' target='_blank' rel='noreferrer'>Dashboard API keys</a><a href='https://plaid.com/docs/api/' target='_blank' rel='noreferrer'>Plaid API credentials</a></div></section>" +
    "<section id='plaid-help-country-codes' class='connector-guide-section'><h5>4. Set country codes</h5><p>Enter space-separated ISO country codes such as US, CA, or GB. Match these to the countries your Plaid app and selected products are enabled for; production access is limited to approved countries.</p><div class='connector-guide-links'><a href='https://plaid.com/docs/api/link/' target='_blank' rel='noreferrer'>Link token fields</a><a href='https://plaid.com/global/' target='_blank' rel='noreferrer'>Supported countries</a></div></section>" +
    "<section id='plaid-help-language' class='connector-guide-section'><h5>5. Set language</h5><p>Use the language code Plaid Link should display, such as en, es, or fr. If you use a Plaid Link customization, keep the customization language aligned with this value.</p><div class='connector-guide-links'><a href='https://plaid.com/docs/api/link/' target='_blank' rel='noreferrer'>Link language parameter</a><a href='https://plaid.com/docs/link/customization/' target='_blank' rel='noreferrer'>Link customization</a></div></section>" +
    "<section id='plaid-help-products' class='connector-guide-section'><h5>6. Choose products</h5><p>Select the Plaid products this connector should request when creating Link tokens. Transactions is the first supported workflow product; only enable additional products after the app is approved for them in Plaid.</p><div class='connector-guide-links'><a href='https://plaid.com/docs/link/initializing-products/' target='_blank' rel='noreferrer'>Choosing products</a><a href='https://plaid.com/docs/api/link/' target='_blank' rel='noreferrer'>Link token products</a></div><code>" + escapeHtml((Array.isArray(products) ? products : []).join(", ")) + "</code></section>" +
    "<section id='plaid-help-webhook-url' class='connector-guide-section'><h5>7. Add webhook URL</h5><p>Use an HTTPS endpoint that Plaid can reach. Plaid webhooks are usually configured with the <b>webhook</b> value in /link/token/create; some product-specific webhooks are managed in the Dashboard.</p><div class='connector-guide-links'><a href='https://plaid.com/docs/api/webhooks/' target='_blank' rel='noreferrer'>Webhook docs</a><a href='https://plaid.com/docs/transactions/webhooks/' target='_blank' rel='noreferrer'>Transactions webhooks</a></div><code>" + escapeHtml(values.plaidWebhookUrl || "Not set") + "</code></section>" +
    "<section id='plaid-help-redirect-uri' class='connector-guide-section'><h5>8. Add redirect URI</h5><p>Most initial web Link flows can leave this blank. Add a redirect URI when supporting OAuth institutions, then register the exact URI in the Plaid Dashboard allowed redirect URI list.</p><div class='connector-guide-links'><a href='https://plaid.com/docs/link/oauth/' target='_blank' rel='noreferrer'>OAuth redirect guide</a><a href='https://plaid.com/docs/api/link/' target='_blank' rel='noreferrer'>redirect_uri field</a></div></section>" +
  "</aside>";
}

async function saveConnectorSettings() {
  const previousDraft = Object.assign({}, shellState.settings.draft || {});
  updateSettingsDraftFromForm();
  const draft = Object.assign({}, previousDraft, shellState.settings.draft || {});
  const requestedConnectorId = shellState.settings.connectors && shellState.settings.connectors.activeConnectorId ? shellState.settings.connectors.activeConnectorId : "gmail";
  if (requestedConnectorId === "telegram") {
    await saveTelegramConnectorSettings(draft);
    return;
  }
  if (requestedConnectorId === "apple-developer") {
    await saveAppleDeveloperConnectorSettings(draft);
    return;
  }
  if (requestedConnectorId === "plaid") {
    await savePlaidConnectorSettings(draft);
    return;
  }
  const connectorId = workflowOAuthConnectorIds().indexOf(requestedConnectorId) >= 0 ? requestedConnectorId : "gmail";
  const prefix = connectorId;
  const name = workflowOAuthConnectorMeta(connectorId).name;
  const existingConfig = shellState.settingsCatalogs.oauthAppConfigs && shellState.settingsCatalogs.oauthAppConfigs[connectorId] ? shellState.settingsCatalogs.oauthAppConfigs[connectorId] : {};
  const configured = Boolean(existingConfig.clientSecretConfigured || draft[prefix + "Configured"]);
  const sourceConnectorId = workflowOAuthConnectorUsesGoogleCredentials(connectorId) ? draft[prefix + "CredentialSource"] || "" : "";
  const scopes = workflowNormalizeScopesForConnector(connectorId, String(draft[prefix + "Scopes"] || workflowDefaultScopesForConnector(connectorId).join(" ")).split(/\\s+/).filter(Boolean));
  if (!draft[prefix + "ClientId"] || (!configured && !draft[prefix + "ClientSecret"] && !sourceConnectorId)) {
    renderSystemMessage(name + " OAuth client ID and client secret are required before the app can be saved.");
    return;
  }
  const config = await shellRequest("/oauth/apps/" + connectorId, {
    method: "POST",
    body: JSON.stringify({
      provider: workflowOAuthConnectorProvider(connectorId),
      clientId: draft[prefix + "ClientId"],
      clientSecret: draft[prefix + "ClientSecret"] || undefined,
      sourceConnectorId: sourceConnectorId || undefined,
      redirectUri: draft[prefix + "RedirectUri"] || window.location.origin + "/oauth/callback",
      scopes: scopes,
      authorizationEndpoint: workflowOAuthAuthorizationEndpoint(connectorId),
      tokenEndpoint: workflowOAuthTokenEndpoint(connectorId)
    })
  });
  shellState.settingsCatalogs.oauthAppConfigs[connectorId] = config;
  const updatedDraft = Object.assign({}, draft);
  updatedDraft[prefix + "ClientSecret"] = "";
  updatedDraft[prefix + "CredentialSource"] = "";
  updatedDraft[prefix + "Configured"] = true;
  updatedDraft[prefix + "UpdatedAt"] = config.updatedAt || new Date().toISOString();
  shellState.settings.draft = updatedDraft;
  shellState.settings.savedSnapshot = stableSettingsSnapshot(shellState.settings.draft);
  shellState.settings.lastSavedAt = new Date().toISOString();
  renderSettingsDetail();
  renderSettingsSaveState();
  renderSystemMessage(name + " OAuth app saved.");
}

async function saveTelegramConnectorSettings(draft) {
  const existingConfig = shellState.settingsCatalogs.connectorSecretConfigs && shellState.settingsCatalogs.connectorSecretConfigs.telegram ? shellState.settingsCatalogs.connectorSecretConfigs.telegram : {};
  const configured = Boolean(existingConfig && existingConfig.status === "present" || draft.telegramConfigured);
  if (!configured && !draft.telegramBotToken) {
    renderSystemMessage("Telegram bot token is required before the connector can be saved.");
    return;
  }
  if (!draft.telegramBotToken) {
    renderSystemMessage("Telegram token is already configured. Enter a new token only when rotating it.");
    return;
  }
  const secret = await shellRequest("/secrets", {
    method: "POST",
    body: JSON.stringify({
      id: "connector_telegram_bot_token",
      name: "Telegram bot token",
      kind: "provider-api-key",
      provider: "telegram",
      description: "Telegram connector bot token for workflow actions.",
      value: draft.telegramBotToken,
      metadata: { connectorId: "telegram" }
    })
  });
  shellState.settingsCatalogs.connectorSecretConfigs = shellState.settingsCatalogs.connectorSecretConfigs || {};
  shellState.settingsCatalogs.connectorSecretConfigs.telegram = secret;
  const updatedDraft = Object.assign({}, draft);
  updatedDraft.telegramBotToken = "";
  updatedDraft.telegramConfigured = true;
  updatedDraft.telegramUpdatedAt = secret.updatedAt || new Date().toISOString();
  shellState.settings.draft = updatedDraft;
  shellState.settings.savedSnapshot = stableSettingsSnapshot(shellState.settings.draft);
  shellState.settings.lastSavedAt = new Date().toISOString();
  renderSettingsDetail();
  renderSettingsSaveState();
}

async function saveAppleDeveloperConnectorSettings(draft) {
  const existingConfig = shellState.settingsCatalogs.appleDeveloperAppConfig || {};
  const configured = Boolean(existingConfig.privateKeyConfigured || draft.appleDeveloperConfigured);
  if (!draft.appleDeveloperKeyId || !draft.appleDeveloperIssuerId || !draft.appleDeveloperTeamId || (!configured && !draft.appleDeveloperPrivateKey)) {
    renderSystemMessage("Apple Developer key ID, issuer ID, team ID, and .p8 private key are required before the connector can be saved.");
    return;
  }
  const bundleIds = String(draft.appleDeveloperBundleIds || "").split(/[\\n,]+/).map(function(value) { return value.trim(); }).filter(Boolean);
  const config = await shellRequest("/apple-developer/app", {
    method: "POST",
    body: JSON.stringify({
      keyId: draft.appleDeveloperKeyId,
      issuerId: draft.appleDeveloperIssuerId,
      teamId: draft.appleDeveloperTeamId,
      teamName: draft.appleDeveloperTeamName || undefined,
      appAppleId: draft.appleDeveloperAppAppleId || undefined,
      bundleIds: bundleIds,
      apiBaseUrl: draft.appleDeveloperApiBaseUrl || "https://api.appstoreconnect.apple.com",
      privateKey: draft.appleDeveloperPrivateKey || undefined
    })
  });
  shellState.settingsCatalogs.appleDeveloperAppConfig = config;
  const updatedDraft = Object.assign({}, draft);
  updatedDraft.appleDeveloperPrivateKey = "";
  updatedDraft.appleDeveloperConfigured = true;
  updatedDraft.appleDeveloperStatus = config.status || "configured";
  updatedDraft.appleDeveloperLastSmokeStatus = config.lastSmokeStatus || "";
  updatedDraft.appleDeveloperLastSmokeCheckedAt = config.lastSmokeCheckedAt || "";
  updatedDraft.appleDeveloperLastError = config.lastError || "";
  updatedDraft.appleDeveloperUpdatedAt = config.updatedAt || new Date().toISOString();
  shellState.settings.draft = updatedDraft;
  shellState.settings.savedSnapshot = stableSettingsSnapshot(shellState.settings.draft);
  shellState.settings.lastSavedAt = new Date().toISOString();
  renderSettingsDetail();
  renderSettingsSaveState();
  renderSystemMessage("Apple Developer connector saved.");
}

async function savePlaidConnectorSettings(draft) {
  const existingConfig = shellState.settingsCatalogs.plaidAppConfig || {};
  const configured = Boolean(existingConfig.appSecretConfigured || draft.plaidConfigured);
  const products = workflowPlaidNormalizeProducts(String(draft.plaidProducts || workflowPlaidDefaultProducts().join(" ")).split(/\\s+/).filter(Boolean));
  const countryCodes = String(draft.plaidCountryCodes || "US").split(/\\s+/).map(function(countryCode) {
    return countryCode.trim().toUpperCase();
  }).filter(Boolean);
  if (!draft.plaidClientId || (!configured && !draft.plaidAppSecret)) {
    renderSystemMessage("Plaid client ID and app secret are required before the app can be saved.");
    return;
  }
  if (countryCodes.length === 0) {
    renderSystemMessage("At least one Plaid country code is required.");
    return;
  }
  const config = await shellRequest("/plaid/app", {
    method: "POST",
    body: JSON.stringify({
      environment: workflowPlaidNormalizeEnvironment(draft.plaidEnvironment),
      clientId: draft.plaidClientId,
      appSecret: draft.plaidAppSecret || undefined,
      products: products,
      countryCodes: countryCodes,
      language: draft.plaidLanguage || "en",
      redirectUri: draft.plaidRedirectUri || undefined,
      webhookUrl: draft.plaidWebhookUrl || undefined
    })
  });
  shellState.settingsCatalogs.plaidAppConfig = config;
  const updatedDraft = Object.assign({}, draft);
  updatedDraft.plaidEnvironment = config.environment || workflowPlaidNormalizeEnvironment(draft.plaidEnvironment);
  updatedDraft.plaidClientId = config.clientId || draft.plaidClientId;
  updatedDraft.plaidAppSecret = "";
  updatedDraft.plaidProducts = (Array.isArray(config.products) ? config.products : products).join(" ");
  updatedDraft.plaidCountryCodes = (Array.isArray(config.countryCodes) ? config.countryCodes : countryCodes).join(" ");
  updatedDraft.plaidLanguage = config.language || draft.plaidLanguage || "en";
  updatedDraft.plaidRedirectUri = config.redirectUri || "";
  updatedDraft.plaidWebhookUrl = config.webhookUrl || "";
  updatedDraft.plaidConfigured = true;
  updatedDraft.plaidStatus = config.status || "configured";
  updatedDraft.plaidLastSmokeStatus = config.lastSmokeStatus || "";
  updatedDraft.plaidLastSmokeCheckedAt = config.lastSmokeCheckedAt || "";
  updatedDraft.plaidLastError = config.lastError || "";
  updatedDraft.plaidUpdatedAt = config.updatedAt || new Date().toISOString();
  shellState.settings.draft = updatedDraft;
  shellState.settings.savedSnapshot = stableSettingsSnapshot(shellState.settings.draft);
  shellState.settings.lastSavedAt = new Date().toISOString();
  renderSettingsDetail();
  renderSettingsSaveState();
}

async function runAppleDeveloperSmokeCheck() {
  updateSettingsDraftFromForm();
  const draft = shellState.settings.draft || {};
  const check = appleDeveloperCheckState();
  if (!draft.appleDeveloperConfigured) {
    Object.assign(check, {
      open: true,
      status: "failed",
      title: "Apple Developer key is not saved",
      message: "Save the connector before running the App Store Connect API check.",
      detail: ""
    });
    renderSettingsDetail();
    return;
  }
  Object.assign(check, {
    open: true,
    status: "running",
    title: "Testing Apple Developer",
    message: "Signing an App Store Connect JWT and calling GET /v1/apps?limit=1.",
    detail: ""
  });
  renderSettingsDetail();
  renderSettingsSaveState();
  try {
    const config = await shellRequest("/apple-developer/app/smoke-check", { method: "POST" });
    shellState.settingsCatalogs.appleDeveloperAppConfig = config;
    shellState.settings.draft = Object.assign({}, draft, {
      appleDeveloperConfigured: Boolean(config.privateKeyConfigured),
      appleDeveloperStatus: config.status || draft.appleDeveloperStatus,
      appleDeveloperLastSmokeStatus: config.lastSmokeStatus || "",
      appleDeveloperLastSmokeCheckedAt: config.lastSmokeCheckedAt || "",
      appleDeveloperLastError: config.lastError || "",
      appleDeveloperUpdatedAt: config.updatedAt || new Date().toISOString()
    });
    const passed = config.lastSmokeStatus === "passed";
    Object.assign(check, {
      open: true,
      status: passed ? "passed" : "failed",
      title: passed ? "Apple Developer connection verified" : "Apple Developer check failed",
      message: passed ? "The saved key signed a JWT and App Store Connect accepted the API request." : "App Store Connect did not accept the saved key or the request failed.",
      detail: passed ? "" : config.lastError || "No error details were returned."
    });
    shellState.settings.savedSnapshot = stableSettingsSnapshot(shellState.settings.draft);
    renderSettingsDetail();
    renderSettingsSaveState();
    renderSystemMessage(passed ? "Apple Developer API key check passed." : "Apple Developer API key check failed. Review the connector details.");
  } catch (error) {
    Object.assign(check, {
      open: true,
      status: "failed",
      title: "Apple Developer check failed",
      message: "The local service could not complete the App Store Connect API check.",
      detail: error instanceof Error ? error.message : String(error)
    });
    renderSettingsDetail();
    renderSystemMessage("Apple Developer API key check failed. Review the connector details.");
  }
}

async function runPlaidSmokeCheck() {
  updateSettingsDraftFromForm();
  const draft = shellState.settings.draft || {};
  if (!draft.plaidConfigured) {
    renderSystemMessage("Save the Plaid app before running the smoke check.");
    return;
  }
  const config = await shellRequest("/plaid/app/smoke-check", { method: "POST" });
  shellState.settingsCatalogs.plaidAppConfig = config;
  shellState.settings.draft = Object.assign({}, draft, {
    plaidConfigured: Boolean(config.appSecretConfigured),
    plaidStatus: config.status || "",
    plaidLastSmokeStatus: config.lastSmokeStatus || "",
    plaidLastSmokeCheckedAt: config.lastSmokeCheckedAt || "",
    plaidLastError: config.lastError || "",
    plaidUpdatedAt: config.updatedAt || new Date().toISOString()
  });
  shellState.settings.savedSnapshot = stableSettingsSnapshot(shellState.settings.draft);
  renderSettingsDetail();
  renderSettingsSaveState();
  renderSystemMessage(config.lastSmokeStatus === "passed" ? "Plaid smoke check passed." : "Plaid smoke check failed. Review the connector health details.");
}

async function startPlaidLinkFlow() {
  updateSettingsDraftFromForm();
  const draft = shellState.settings.draft || {};
  if (!draft.plaidConfigured) {
    renderSystemMessage("Save the Plaid app before launching Plaid Link.");
    return;
  }
  try {
    const products = workflowPlaidNormalizeProducts(String(draft.plaidProducts || workflowPlaidDefaultProducts().join(" ")).split(/\\s+/).filter(Boolean));
    const countryCodes = String(draft.plaidCountryCodes || "US").split(/\\s+/).map(function(countryCode) {
      return countryCode.trim().toUpperCase();
    }).filter(Boolean);
    const linkToken = await shellRequest("/plaid/link/token/create", {
      method: "POST",
      body: JSON.stringify({
        clientName: "Aegis",
        products: products,
        countryCodes: countryCodes.length > 0 ? countryCodes : ["US"],
        language: draft.plaidLanguage || "en",
        redirectUri: draft.plaidRedirectUri || undefined,
        webhookUrl: draft.plaidWebhookUrl || undefined
      })
    });
    await loadPlaidLinkScript();
    if (!window.Plaid || typeof window.Plaid.create !== "function") {
      throw new Error("Plaid Link did not initialize.");
    }
    const handler = window.Plaid.create({
      token: linkToken.linkToken,
      onSuccess: function(publicToken, metadata) {
        void handlePlaidLinkSuccess(publicToken, metadata);
      },
      onExit: function(error) {
        if (error && error.error_message) {
          renderSystemMessage("Plaid Link exited: " + error.error_message);
          return;
        }
        renderSystemMessage("Plaid Link was closed.");
      },
      onEvent: function() {}
    });
    handler.open();
  } catch (error) {
    renderSystemMessage("Unable to launch Plaid Link: " + (error && error.message ? error.message : String(error)));
  }
}

function loadPlaidLinkScript() {
  if (window.Plaid && typeof window.Plaid.create === "function") {
    return Promise.resolve();
  }
  return new Promise(function(resolve, reject) {
    const existingScript = document.querySelector("script[data-plaid-link-script]");
    const script = existingScript || document.createElement("script");
    const timeout = window.setTimeout(function() {
      reject(new Error("Plaid Link script timed out."));
    }, 10000);
    function finish() {
      window.clearTimeout(timeout);
      script.dataset.loaded = "true";
      resolve();
    }
    function fail() {
      window.clearTimeout(timeout);
      reject(new Error("Plaid Link script failed to load."));
    }
    script.addEventListener("load", finish, { once: true });
    script.addEventListener("error", fail, { once: true });
    if (existingScript) {
      if (existingScript.dataset.loaded === "true") {
        finish();
      }
      return;
    }
    script.src = "https://cdn.plaid.com/link/v2/stable/link-initialize.js";
    script.async = true;
    script.dataset.plaidLinkScript = "true";
    document.head.appendChild(script);
  });
}

async function handlePlaidLinkSuccess(publicToken, metadata) {
  const institution = metadata && metadata.institution ? metadata.institution : {};
  try {
    const result = await shellRequest("/plaid/link/token/exchange", {
      method: "POST",
      body: JSON.stringify({
        publicToken: publicToken,
        institutionId: institution.institution_id || undefined,
        institutionName: institution.name || undefined
      })
    });
    const item = result && result.item ? result.item : {};
    const accounts = result && Array.isArray(result.accounts) ? result.accounts : [];
    const draft = shellState.settings.draft || {};
    shellState.settings.draft = Object.assign({}, draft, {
      plaidLastLinkInstitution: item.institutionName || institution.name || "Plaid institution",
      plaidLastLinkAccountCount: accounts.length,
      plaidLastLinkAt: new Date().toISOString()
    });
    await loadPlaidConnections(true);
    renderSettingsDetail();
    renderSettingsSaveState();
    renderSystemMessage("Plaid institution linked. Item token is stored server-side.");
  } catch (error) {
    renderSystemMessage("Plaid Link completed, but token exchange failed: " + (error && error.message ? error.message : String(error)));
  }
}

async function updatePlaidAccountWorkflowEnabled(accountId, workflowEnabled) {
  if (!accountId) {
    return;
  }
  try {
    await shellRequest("/plaid/accounts/" + encodeURIComponent(accountId) + "/settings", {
      method: "POST",
      body: JSON.stringify({ workflowEnabled: Boolean(workflowEnabled) })
    });
    await loadPlaidConnections(true);
    renderSettingsDetail();
    renderSystemMessage(workflowEnabled ? "Plaid account enabled for workflows." : "Plaid account disabled for workflows.");
  } catch (error) {
    await loadPlaidConnections(true);
    renderSettingsDetail();
    renderSystemMessage("Unable to update Plaid account access: " + (error && error.message ? error.message : String(error)));
  }
}

async function disconnectPlaidItemFromSettings(itemId, deleteLocalData) {
  if (!itemId) {
    return;
  }
  const state = plaidConnectorState();
  if (deleteLocalData && state.pendingLocalDeleteItemId !== itemId) {
    state.pendingLocalDeleteItemId = itemId;
    renderSettingsDetail();
    return;
  }
  try {
    await shellRequest("/plaid/items/" + encodeURIComponent(itemId) + "/disconnect", {
      method: "POST",
      body: JSON.stringify({
        removeFromPlaid: !deleteLocalData,
        deleteLocalData: Boolean(deleteLocalData)
      })
    });
    state.pendingLocalDeleteItemId = "";
    await loadPlaidConnections(true);
    renderSettingsDetail();
    renderSystemMessage(deleteLocalData ? "Plaid local data deleted." : "Plaid Item disconnected.");
  } catch (error) {
    renderSystemMessage("Unable to update Plaid Item: " + (error && error.message ? error.message : String(error)));
  }
}

function prefillPlaidConnectorUrl(kind) {
  const origin = window.location.origin;
  const fieldName = kind === "redirect" ? "plaidRedirectUri" : "plaidWebhookUrl";
  const value = kind === "redirect" ? origin + "/plaid/link/callback" : origin + "/plaid/webhook";
  const input = document.querySelector(".settings-detail-form [name='" + cssEscapeAttr(fieldName) + "']");
  if (!input) {
    return;
  }
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  updateSettingsDraftFromForm();
  renderSystemMessage(kind === "redirect" ? "Plaid redirect URI prefilled." : "Plaid webhook URL prefilled.");
}

async function copyConnectorValue(button) {
  const value = button.dataset.copyValue || "";
  if (!value) {
    return;
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(value).catch(function() {});
  }
  const original = button.innerHTML;
  button.innerHTML = "<i class='fa-solid fa-check' aria-hidden='true'></i>";
  button.classList.add("copied");
  window.setTimeout(function() {
    button.innerHTML = original;
    button.classList.remove("copied");
  }, 1200);
}
`;
