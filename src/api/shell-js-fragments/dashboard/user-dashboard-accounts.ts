export const SHELL_USER_DASHBOARD_ACCOUNTS_JS = `
function userDashboardConnectorPlaceholderHtml(component, meta) {
  const connectorId = component.type === "email" ? "gmail" : component.type === "finance" ? "plaid" : "";
  const accounts = connectorId ? userDashboardConnectorAccounts(connectorId) : [];
  const selectedAccounts = connectorId ? userDashboardSelectedAccounts(component, connectorId) : [];
  const accountLabel = selectedAccounts.length
    ? selectedAccounts.map(function(account) { return userDashboardAccountLabel(account, connectorId === "gmail" ? "Gmail" : "Plaid"); }).join(", ")
    : accounts.length ? "Auto-select connected accounts" : "";
  const connectorLabels = {
    email: accountLabel ? "Ready to use " + accountLabel + " for inbox triage and email actions." : "Choose connected Gmail accounts in component settings.",
    finance: accountLabel ? "Ready to use " + accountLabel + " for balances and transaction review." : "Choose connected finance accounts when Plaid account data is available."
  };
  return "<div class='user-dashboard-feature-shell'>" +
    "<span><i class='" + escapeAttr(meta.icon) + "' aria-hidden='true'></i></span>" +
    "<b>" + escapeHtml(meta.label) + "</b>" +
    "<p>" + escapeHtml(connectorLabels[component.type] || meta.description || "Feature component shell.") + "</p>" +
    "<button class='settings-secondary-button' type='button' data-dashboard-open-connectors>Connectors</button>" +
  "</div>";
}

function userDashboardConnectorSettingsFieldsHtml(component) {
  if (component.type === "calendar") {
    const workingHours = userDashboardWorkingHours(component);
    return userDashboardAccountSelectHtml(component, "google-calendar", "Calendar account", "Google Calendar") +
      "<label><span>View</span><select data-dashboard-menu-component-field='viewMode'>" +
        userDashboardOptionHtml("week", "Weekly", component.viewMode || "week") +
        userDashboardOptionHtml("month", "Monthly", component.viewMode) +
      "</select></label>" +
      "<label><span>Week starts</span><select data-dashboard-menu-component-field='weekStart'>" +
        userDashboardOptionHtml("monday", "Monday", component.weekStart || "monday") +
        userDashboardOptionHtml("sunday", "Sunday", component.weekStart) +
      "</select></label>" +
      "<label><span>Visible days</span><select data-dashboard-menu-component-field='visibleDays'>" +
        userDashboardOptionHtml("all", "All days", userDashboardVisibleDaysValue(component.visibleDays)) +
        userDashboardOptionHtml("weekdays", "Mon-Fri", userDashboardVisibleDaysValue(component.visibleDays)) +
        userDashboardOptionHtml("mon-thu", "Mon-Thu", userDashboardVisibleDaysValue(component.visibleDays)) +
      "</select></label>" +
      "<label><span>Working hours</span><div class='user-dashboard-menu-time-range'>" +
        "<input type='time' data-dashboard-menu-component-field='workStartTime' value='" + escapeAttr(workingHours.workStartTime) + "' aria-label='Working day starts'>" +
        "<input type='time' data-dashboard-menu-component-field='workEndTime' value='" + escapeAttr(workingHours.workEndTime) + "' aria-label='Working day ends'>" +
      "</div><small>Shared by Calendar and Daily Planner. The scale still shows events outside this range.</small></label>" +
      "<label><span>Access</span><select data-dashboard-menu-component-field='scopeMode'>" +
        userDashboardOptionHtml("read", "Read events", component.scopeMode || "read") +
        userDashboardOptionHtml("write", "Create/update events", component.scopeMode) +
        userDashboardOptionHtml("full", "Full calendar access", component.scopeMode) +
      "</select><small>" + escapeHtml(userDashboardCalendarScopeSummary(component.scopeMode || "read")) + "</small></label>";
  }
  if (component.type === "email") {
    return userDashboardAccountSelectHtml(component, "gmail", "Gmail account", "Gmail") +
      "<label><span>Access</span><select data-dashboard-menu-component-field='scopeMode'>" +
        userDashboardOptionHtml("read", "Read inbox", component.scopeMode || "read") +
        userDashboardOptionHtml("draft", "Create drafts", component.scopeMode) +
        userDashboardOptionHtml("send", "Send mail", component.scopeMode) +
      "</select></label>";
  }
  if (component.type === "finance") {
    return userDashboardAccountSelectHtml(component, "plaid", "Finance account", "Plaid") +
      "<label><span>View</span><select data-dashboard-menu-component-field='viewMode'>" +
        userDashboardOptionHtml("balances", "Balances", component.viewMode || "balances") +
        userDashboardOptionHtml("transactions", "Transactions", component.viewMode) +
        userDashboardOptionHtml("cashflow", "Cashflow", component.viewMode) +
      "</select></label>";
  }
  if (component.type === "plannerSchedule") {
    const workingHours = userDashboardWorkingHours(component);
    return userDashboardAccountSelectHtml(component, "google-calendar", "Calendar account", "Google Calendar") +
      "<label><span>View duration</span><select data-dashboard-menu-component-field='scheduleRangeDays'>" +
        userDashboardOptionHtml("7", "7 days", String(userDashboardPlannerScheduleRangeDays(component))) +
        userDashboardOptionHtml("14", "14 days", String(userDashboardPlannerScheduleRangeDays(component))) +
        userDashboardOptionHtml("30", "30 days", String(userDashboardPlannerScheduleRangeDays(component))) +
        userDashboardOptionHtml("90", "90 days", String(userDashboardPlannerScheduleRangeDays(component))) +
      "</select></label>" +
      "<label><span>Event types</span><select data-dashboard-menu-component-field='scheduleType'>" +
        userDashboardOptionHtml("all", "All types", userDashboardPlannerScheduleTypeFilter(component)) +
        userDashboardOptionHtml("meeting", "Meetings", userDashboardPlannerScheduleTypeFilter(component)) +
        userDashboardOptionHtml("appointment", "Appointments", userDashboardPlannerScheduleTypeFilter(component)) +
        userDashboardOptionHtml("event", "Events", userDashboardPlannerScheduleTypeFilter(component)) +
        userDashboardOptionHtml("task", "Tasks", userDashboardPlannerScheduleTypeFilter(component)) +
        userDashboardOptionHtml("time-off", "Time off", userDashboardPlannerScheduleTypeFilter(component)) +
        userDashboardOptionHtml("holiday", "Holidays", userDashboardPlannerScheduleTypeFilter(component)) +
        userDashboardOptionHtml("birthday", "Birthdays", userDashboardPlannerScheduleTypeFilter(component)) +
      "</select></label>" +
      "<label><span>Working hours</span><div class='user-dashboard-menu-time-range'>" +
        "<input type='time' data-dashboard-menu-component-field='workStartTime' value='" + escapeAttr(workingHours.workStartTime) + "' aria-label='Working day starts'>" +
        "<input type='time' data-dashboard-menu-component-field='workEndTime' value='" + escapeAttr(workingHours.workEndTime) + "' aria-label='Working day ends'>" +
      "</div><small>Shared by Calendar and Daily Planner. Used to focus the scale and schedule AI work inside preferred hours.</small></label>";
  }
  return "";
}

function userDashboardAccountSelectHtml(component, connectorId, label, fallbackName) {
  const accounts = userDashboardConnectorAccounts(connectorId, { includeUnavailable: true });
  if (!accounts.length) {
    return "<label><span>" + escapeHtml(label) + "</span><select data-dashboard-menu-component-field='accountIds' multiple size='3'><option value=''>No connected accounts</option></select><small>Connect " + escapeHtml(fallbackName) + " in connector settings.</small></label>";
  }
  const connectedAccounts = accounts.filter(function(account) {
    return account && account.status === "connected";
  });
  const expiredAccounts = userDashboardExpiredConnectorAccounts(connectorId, accounts);
  const selectedIds = userDashboardSelectedAccountIds(component);
  const selectedConnectedIds = selectedIds.filter(function(id) {
    return connectedAccounts.some(function(account) { return String(account.id || "") === id; });
  });
  const size = Math.max(3, Math.min(6, connectedAccounts.length + 1));
  return "<label><span>" + escapeHtml(label) + "</span><select data-dashboard-menu-component-field='accountIds' multiple size='" + escapeAttr(String(size)) + "'><option value=''" + (selectedConnectedIds.length ? "" : " selected") + ">Auto-select all connected</option>" +
    connectedAccounts.map(function(account) {
      const labelText = userDashboardAccountLabel(account, fallbackName);
      return "<option value='" + escapeAttr(account.id || "") + "'" + (selectedConnectedIds.indexOf(account.id || "") >= 0 ? " selected" : "") + ">" + escapeHtml(labelText) + "</option>";
    }).join("") +
    "</select><small>Leave Auto selected to merge all connected accounts.</small></label>" +
    userDashboardReconnectAccountListHtml(connectorId, expiredAccounts, fallbackName) +
    (connectorId === "google-calendar" ? userDashboardAccountColorSettingsHtml(connectedAccounts, fallbackName) : "");
}

function userDashboardExpiredConnectorAccounts(connectorId, accounts) {
  const source = Array.isArray(accounts) ? accounts : userDashboardConnectorAccounts(connectorId, { includeUnavailable: true });
  return source.filter(function(account) {
    return account && account.id && account.status && account.status !== "connected" && account.status !== "authorization-pending";
  });
}

function userDashboardReconnectAccountListHtml(connectorId, accounts, fallbackName) {
  const expired = userDashboardExpiredConnectorAccounts(connectorId, accounts);
  if (!expired.length) {
    return "";
  }
  return "<div class='user-dashboard-reconnect-list'><b>Reconnect required</b>" +
    expired.map(function(account) {
      return "<article><span>" + escapeHtml(userDashboardAccountLabel(account, fallbackName)) + "<small>" + escapeHtml(account.status || "expired") + "</small></span><button class='settings-secondary-button' type='button' data-dashboard-reconnect-oauth-account='" + escapeAttr(account.id || "") + "' data-dashboard-reconnect-oauth-connector='" + escapeAttr(connectorId) + "'><i class='fa-solid fa-plug' aria-hidden='true'></i> Reconnect</button></article>";
    }).join("") +
  "</div>";
}

function userDashboardAccountColorSettingsHtml(accounts, fallbackName) {
  const visibleAccounts = (Array.isArray(accounts) ? accounts : []).filter(function(account) {
    return account && account.id;
  });
  if (!visibleAccounts.length) {
    return "";
  }
  const assignments = userDashboardAccountColorAssignments(visibleAccounts);
  const usedColors = {};
  visibleAccounts.forEach(function(account) {
    const color = assignments[account.id || ""];
    if (color) {
      usedColors[color] = account.id || "";
    }
  });
  return "<fieldset class='user-dashboard-account-colors'><legend>Account colors</legend>" +
    visibleAccounts.map(function(account) {
      const accountId = account.id || "";
      const selected = assignments[accountId] || userDashboardDefaultAccountColor(accountId);
      return "<label class='user-dashboard-account-color-row'>" +
        "<span><i class='user-dashboard-calendar-account-dot' style='--account-color:" + escapeAttr(selected) + ";' aria-hidden='true'></i>" + escapeHtml(userDashboardAccountLabel(account, fallbackName)) + "</span>" +
        "<select data-dashboard-account-color data-dashboard-account-id='" + escapeAttr(accountId) + "' aria-label='Color for " + escapeAttr(userDashboardAccountLabel(account, fallbackName)) + "'>" +
          USER_DASHBOARD_ACCOUNT_COLOR_PALETTE.map(function(color) {
            const owner = usedColors[color.value] || "";
            const disabled = owner && owner !== accountId ? " disabled" : "";
            return "<option value='" + escapeAttr(color.value) + "'" + (color.value === selected ? " selected" : "") + disabled + ">" + escapeHtml(color.label) + "</option>";
          }).join("") +
        "</select>" +
      "</label>";
    }).join("") +
    "<small>Calendar colors are global. A color can only be assigned to one calendar account.</small>" +
  "</fieldset>";
}

function userDashboardOptionHtml(value, label, selected) {
  return "<option value='" + escapeAttr(value) + "'" + (value === selected ? " selected" : "") + ">" + escapeHtml(label) + "</option>";
}

function userDashboardCalendarScopeSummary(scopeMode) {
  if (scopeMode === "full") {
    return "Requests calendar scope for broad calendar management.";
  }
  if (scopeMode === "write") {
    return "Requests event write scope; write actions should still require approval.";
  }
  return "Uses read-only calendar/event scopes when available.";
}

function userDashboardConnectorAccounts(connectorId, options) {
  const includeUnavailable = Boolean(options && options.includeUnavailable);
  const catalogs = shellState.settingsCatalogs || {};
  if (connectorId === "plaid") {
    const plaid = catalogs.plaidConnections || {};
    const connections = Array.isArray(plaid.connections) ? plaid.connections : [];
    const accounts = connections.flatMap(function(connection) {
      return Array.isArray(connection.accounts) ? connection.accounts.map(function(account) {
        return Object.assign({}, account, {
          id: account.id || account.accountId || account.plaidAccountId || connection.id,
          label: account.name || account.officialName || connection.institutionName || connection.name || "Plaid account"
        });
      }) : [];
    });
    return accounts.length ? accounts : connections;
  }
  const accountsByConnector = catalogs.oauthAccountsByConnector || {};
  if (Array.isArray(accountsByConnector[connectorId])) {
    const accounts = accountsByConnector[connectorId].filter(function(account) {
      return account && (includeUnavailable || account.status === "connected");
    });
    return includeUnavailable ? userDashboardWithoutSupersededOAuthAccounts(accounts) : accounts;
  }
  if (connectorId === "gmail" && Array.isArray(catalogs.oauthAccounts)) {
    const accounts = catalogs.oauthAccounts.filter(function(account) {
      return account && (includeUnavailable || account.status === "connected");
    });
    return includeUnavailable ? userDashboardWithoutSupersededOAuthAccounts(accounts) : accounts;
  }
  return [];
}

function userDashboardWithoutSupersededOAuthAccounts(accounts) {
  const connectedEmails = {};
  (Array.isArray(accounts) ? accounts : []).forEach(function(account) {
    if (account && account.status === "connected") {
      const key = userDashboardOAuthAccountEmailKey(account);
      if (key) {
        connectedEmails[key] = true;
      }
    }
  });
  return (Array.isArray(accounts) ? accounts : []).filter(function(account) {
    if (!account || account.status === "connected") {
      return Boolean(account);
    }
    const key = userDashboardOAuthAccountEmailKey(account);
    return !key || !connectedEmails[key];
  });
}

function userDashboardOAuthAccountEmailKey(account) {
  const email = String(account && account.accountEmail || "").trim().toLowerCase();
  return email ? String(account.connectorId || "") + ":" + email : "";
}

function userDashboardSelectedAccountIds(component) {
  if (Array.isArray(component.accountIds)) {
    return component.accountIds.map(function(value) { return String(value || ""); }).filter(Boolean);
  }
  return component.accountId ? [String(component.accountId)] : [];
}

function userDashboardSelectedAccounts(component, connectorId) {
  const ids = userDashboardSelectedAccountIds(component);
  const accounts = userDashboardConnectorAccounts(connectorId);
  if (!ids.length) {
    return accounts;
  }
  const selected = accounts.filter(function(account) {
    return ids.indexOf(String(account.id || "")) >= 0;
  });
  return selected.length ? selected : accounts;
}

function userDashboardSelectedAccountsLabel(component, connectorId, fallbackKind) {
  const accounts = userDashboardConnectorAccounts(connectorId);
  const selectedIds = userDashboardSelectedAccountIds(component);
  if (!accounts.length) {
    return "";
  }
  if (!selectedIds.length) {
    return "All " + fallbackKind + " accounts";
  }
  if (selectedIds.length === 1) {
    const account = accounts.find(function(item) { return String(item.id || "") === selectedIds[0]; });
    return account ? userDashboardAccountLabel(account, "Connected account") : "1 account";
  }
  return String(selectedIds.length) + " accounts";
}

function userDashboardAccountLabel(account, fallbackName) {
  return account.accountEmail || account.email || account.name || account.label || account.displayName || account.officialName || fallbackName || "Connected account";
}

function userDashboardValidAccountColor(value) {
  const color = String(value || "").toLowerCase();
  return USER_DASHBOARD_ACCOUNT_COLOR_PALETTE.some(function(item) { return item.value === color; }) ? color : "";
}

function userDashboardDefaultAccountColor(accountId) {
  const text = String(accountId || "");
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash * 31 + text.charCodeAt(index)) >>> 0;
  }
  return USER_DASHBOARD_ACCOUNT_COLOR_PALETTE[hash % USER_DASHBOARD_ACCOUNT_COLOR_PALETTE.length].value;
}

function userDashboardAccountColorAssignments(accounts) {
  const state = ensureUserDashboardState();
  const saved = normalizeUserDashboardAccountColors(state.accountColors);
  const used = {};
  const assignments = {};
  const list = (Array.isArray(accounts) ? accounts : []).filter(function(account) {
    return account && account.id;
  });
  list.forEach(function(account) {
    const accountId = account && account.id ? String(account.id) : "";
    const color = saved[accountId] || "";
    if (color && !used[color]) {
      assignments[accountId] = color;
      used[color] = accountId;
    }
  });
  list.forEach(function(account) {
    const accountId = String(account.id || "");
    if (assignments[accountId]) {
      return;
    }
    const color = (USER_DASHBOARD_ACCOUNT_COLOR_PALETTE.find(function(item) {
      return !used[item.value];
    }) || USER_DASHBOARD_ACCOUNT_COLOR_PALETTE[0]).value;
    assignments[accountId] = color;
    used[color] = accountId;
  });
  return assignments;
}

function userDashboardCalendarAccountColor(accountId) {
  const state = ensureUserDashboardState();
  const saved = normalizeUserDashboardAccountColors(state.accountColors);
  const id = String(accountId || "");
  if (saved[id]) {
    return saved[id];
  }
  const assignments = userDashboardAccountColorAssignments(userDashboardConnectorAccounts("google-calendar"));
  return assignments[id] || userDashboardDefaultAccountColor(id);
}

function userDashboardCalendarAccountLabel(accountId) {
  const id = String(accountId || "");
  if (!id) {
    return "";
  }
  const account = userDashboardConnectorAccounts("google-calendar").find(function(item) {
    return String(item.id || "") === id;
  });
  return account ? userDashboardAccountLabel(account, "Google Calendar") : "";
}

`;
