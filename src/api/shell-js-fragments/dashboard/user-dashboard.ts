export const SHELL_USER_DASHBOARD_JS = `
function userDashboardSelectedPlannerArtifact(artifacts) {
  const store = userDashboardPlannerStore();
  return artifacts.find(function(artifact) {
    return artifact.id === store.selectedArtifactId;
  }) || artifacts[0] || null;
}

function userDashboardPlannerSourceLabel(value) {
  const source = value && value.source ? value.source : "";
  if (source === "google-calendar") {
    return "Google Calendar";
  }
  if (source === "gmail") {
    return "Gmail";
  }
  if (source === "slack") {
    return "Slack";
  }
  return source || "Planner";
}

function userDashboardPlannerSourceIcon(source) {
  if (source === "google-calendar") {
    return "fa-regular fa-calendar";
  }
  if (source === "slack") {
    return "fa-brands fa-slack";
  }
  return "fa-regular fa-envelope";
}

function userDashboardPlannerArtifactTypeLabel(artifact) {
  const classification = userDashboardPlannerArtifactClassification(artifact);
  const item = USER_DASHBOARD_PLANNER_EVENT_CLASSIFICATIONS.find(function(option) {
    return option.value === classification;
  });
  return item ? item.label : titleCase(classification || "artifact");
}

function userDashboardPlannerAccountLabel(artifact) {
  return artifact && (artifact.accountEmail || artifact.sender || "") || "";
}

function userDashboardPlannerProvenanceChipHtml(artifact) {
  const label = [userDashboardPlannerSourceLabel(artifact), userDashboardPlannerAccountLabel(artifact), compactDateTime(artifact.receivedAt || "")].filter(Boolean).join(" · ");
  return "<span><i class='fa-solid fa-link' aria-hidden='true'></i>" + escapeHtml(label || "Planner provenance") + "</span>";
}

function userDashboardPlannerPrioritySummary(tasks) {
  const high = tasks.filter(function(task) { return task.priority === "high"; }).length;
  const medium = tasks.filter(function(task) { return task.priority === "medium"; }).length;
  return [high ? String(high) + " high" : "", medium ? String(medium) + " medium" : ""].filter(Boolean).join(" · ") || "No priority flags";
}

function plannerPriorityLabel(value) {
  return titleCase(value || "medium");
}

function userDashboardEmptyHtml(message) {
  return "<div class='user-dashboard-empty'>" + escapeHtml(message) + "</div>";
}



`;
