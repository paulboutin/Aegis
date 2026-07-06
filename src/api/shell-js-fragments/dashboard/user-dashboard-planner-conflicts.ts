export const SHELL_USER_DASHBOARD_PLANNER_CONFLICTS_JS = `
function userDashboardPlannerConflictsHtml() {
  const store = userDashboardPlannerStore();
  const conflicts = userDashboardFuturePlannerConflicts();
  const open = conflicts.filter(function(conflict) { return conflict.status !== "suppressed"; });
  const accepted = conflicts.filter(function(conflict) { return conflict.status === "suppressed"; });
  const bulkTargets = userDashboardPlannerConflictBulkTargets(open);
  const openGroups = userDashboardPlannerConflictGroups(open);
  const acceptedGroups = userDashboardPlannerConflictGroups(accepted);
  return "<div class='user-dashboard-planner-shell'>" +
    userDashboardPlannerStatusHtml(store) +
    (conflicts.length ? "<div class='user-dashboard-row-list planner-conflict-list'>" + openGroups.map(function(group) {
      return userDashboardPlannerConflictGroupHtml(group, bulkTargets);
    }).join("") + (acceptedGroups.length ? "<div class='planner-conflict-bucket-label'>Accepted overlaps</div>" + acceptedGroups.map(function(group) {
      return userDashboardPlannerConflictGroupHtml(group, {});
    }).join("") : "") + "</div>" : userDashboardEmptyHtml(store.pending ? "Loading planner conflicts." : "No planner conflicts or allowed overlaps.")) +
  "</div>";
}

function userDashboardPlannerConflictBulkTargets(conflicts) {
  const counts = {};
  (Array.isArray(conflicts) ? conflicts : []).forEach(function(conflict) {
    if (conflict.status === "suppressed") {
      return;
    }
    (Array.isArray(conflict.artifacts) ? conflict.artifacts : []).forEach(function(artifact) {
      const id = artifact && artifact.artifactId ? String(artifact.artifactId) : "";
      if (id) {
        counts[id] = (counts[id] || 0) + 1;
      }
    });
  });
  return counts;
}

function userDashboardPlannerConflictImpactLabel(value) {
  if (value === "critical") return "Critical impact";
  if (value === "high") return "High impact";
  if (value === "medium") return "Medium impact";
  if (value === "low") return "Low impact";
  if (value === "informational") return "Informational";
  return "";
}

function userDashboardPlannerConflictPolicyLabel(value) {
  if (value === "manual") return "Manual review";
  if (value === "suggest") return "Suggested move";
  if (value === "agent_draft") return "Agent can draft";
  if (value === "auto_tasks_only") return "Auto-move tasks";
  if (value === "auto_low_risk") return "Auto low-risk";
  return "";
}

function userDashboardPlannerConflictGroups(conflicts) {
  const groups = [];
  (Array.isArray(conflicts) ? conflicts : []).forEach(function(conflict) {
    const artifactIds = userDashboardPlannerConflictArtifactIds(conflict);
    const dayKey = userDashboardPlannerConflictDayKey(conflict);
    const matching = groups.filter(function(group) {
      return group.dayKey === dayKey && artifactIds.some(function(id) { return group.artifactIds[id]; });
    });
    let group = matching[0];
    if (!group) {
      group = userDashboardPlannerConflictGroup(dayKey);
      groups.push(group);
    }
    matching.slice(1).forEach(function(extra) {
      extra.conflicts.forEach(function(item) { group.conflicts.push(item); });
      Object.keys(extra.artifactIds).forEach(function(id) { group.artifactIds[id] = true; });
      Object.keys(extra.artifactsById).forEach(function(id) { group.artifactsById[id] = extra.artifactsById[id]; });
      groups.splice(groups.indexOf(extra), 1);
    });
    group.conflicts.push(conflict);
    artifactIds.forEach(function(id) { group.artifactIds[id] = true; });
    (Array.isArray(conflict.artifacts) ? conflict.artifacts : []).forEach(function(artifact) {
      const id = artifact && artifact.artifactId ? String(artifact.artifactId) : "";
      if (!id || group.artifactsById[id]) {
        return;
      }
      group.artifactsById[id] = artifact;
    });
  });
  groups.forEach(userDashboardPlannerFinalizeConflictGroup);
  return groups.sort(function(left, right) {
    return left.startsAtMs - right.startsAtMs || right.conflicts.length - left.conflicts.length;
  });
}

function userDashboardPlannerConflictGroup(dayKey) {
  const bounds = userDashboardPlannerConflictDayBounds(dayKey);
  return { conflicts: [], artifactIds: {}, artifactsById: {}, artifacts: [], dayKey: dayKey || "", dayStartMs: bounds.startMs, dayEndMs: bounds.endMs, startsAtMs: 0, endsAtMs: 0 };
}

function userDashboardPlannerConflictArtifactIds(conflict) {
  return (Array.isArray(conflict && conflict.artifacts) ? conflict.artifacts : []).map(function(artifact) {
    return artifact && artifact.artifactId ? String(artifact.artifactId) : "";
  }).filter(Boolean);
}

function userDashboardPlannerFinalizeConflictGroup(group) {
  group.artifacts = Object.keys(group.artifactsById).map(function(id) {
    return group.artifactsById[id];
  }).sort(function(left, right) {
    return userDashboardPlannerConflictArtifactDisplayStartMs(left, group) - userDashboardPlannerConflictArtifactDisplayStartMs(right, group);
  });
  const starts = [];
  const ends = [];
  group.conflicts.forEach(function(conflict) {
    starts.push(userDashboardPlannerConflictTimeMs(conflict.startsAt));
    ends.push(userDashboardPlannerConflictTimeMs(conflict.endsAt || conflict.startsAt));
  });
  group.artifacts.forEach(function(artifact) {
    starts.push(userDashboardPlannerConflictArtifactDisplayStartMs(artifact, group));
    ends.push(userDashboardPlannerConflictArtifactDisplayEndMs(artifact, group));
  });
  group.startsAtMs = Math.min.apply(null, starts.filter(Number.isFinite));
  group.endsAtMs = Math.max.apply(null, ends.filter(Number.isFinite));
  if (!Number.isFinite(group.startsAtMs)) {
    group.startsAtMs = Date.now();
  }
  if (!Number.isFinite(group.endsAtMs) || group.endsAtMs <= group.startsAtMs) {
    group.endsAtMs = group.startsAtMs + 60 * 60 * 1000;
  }
  group.status = group.conflicts.every(function(conflict) { return conflict.status === "suppressed"; }) ? "suppressed" : "open";
  group.severity = group.conflicts.some(function(conflict) { return conflict.severity === "hard"; }) ? "hard" : "allowed";
}

function userDashboardPlannerConflictGroupHtml(group, bulkTargets) {
  const suppressed = group.status === "suppressed";
  const rowClass = "planner-conflict-" + (suppressed ? "suppressed" : group.severity === "allowed" ? "allowed" : "hard");
  const recommendedId = userDashboardPlannerConflictRecommendedArtifactId(group);
  return "<article class='planner-conflict-card " + escapeAttr(rowClass) + "'>" +
    "<div class='planner-conflict-day-label'>" + escapeHtml(userDashboardPlannerConflictDayLabel(group.startsAtMs)) + "</div>" +
    "<div class='planner-conflict-timeline' style='--planner-conflict-count:" + escapeAttr(String(Math.max(1, group.artifacts.length))) + ";'>" +
      group.artifacts.map(function(artifact, index) {
        return userDashboardPlannerConflictEventHtml(artifact, group, bulkTargets, recommendedId, suppressed, index);
      }).join("") +
      group.conflicts.map(function(conflict) {
        return userDashboardPlannerConflictSegmentHtml(conflict, group);
      }).join("") +
    "</div>" +
  "</article>";
}

function userDashboardPlannerConflictEventHtml(artifact, group, bulkTargets, recommendedId, suppressed, index) {
  const id = artifact && artifact.artifactId ? String(artifact.artifactId) : "";
  const startMs = userDashboardPlannerConflictArtifactDisplayStartMs(artifact, group);
  const endMs = userDashboardPlannerConflictArtifactDisplayEndMs(artifact, group);
  const totalMs = Math.max(1, group.endsAtMs - group.startsAtMs);
  const left = Math.max(0, Math.min(100, ((startMs - group.startsAtMs) / totalMs) * 100));
  const width = Math.max(8, Math.min(100 - left, ((Math.max(endMs, startMs + 5 * 60 * 1000) - startMs) / totalMs) * 100));
  const bulkCount = id && bulkTargets ? Number(bulkTargets[id] || 0) : 0;
  const recommended = id && id === recommendedId;
  const type = userDashboardPlannerConflictArtifactType(artifact);
  const position = index <= 0 ? "first" : index >= group.artifacts.length - 1 ? "last" : "middle";
  const reduced = group.artifacts.length === 2 ? index === 1 : index > 0 && index < group.artifacts.length - 1;
  const zIndex = userDashboardPlannerConflictArtifactZIndex(group, index);
  const eventClass = "planner-conflict-event " + type + " event-position-" + position + (reduced ? " event-reduced" : "") + (recommended ? " recommended" : "");
  const timeLabel = artifact && artifact.allDay ? "All day" : userDashboardPlannerConflictTimeRangeLabel(startMs, endMs);
  return "<div class='" + escapeAttr(eventClass) + "' style='--conflict-left:" + escapeAttr(left.toFixed(2)) + "%;--conflict-width:" + escapeAttr(width.toFixed(2)) + "%;--conflict-z-index:" + escapeAttr(String(zIndex)) + ";'>" +
    "<button class='planner-conflict-event-title' type='button' data-dashboard-planner-open-artifact='" + escapeAttr(id) + "' data-dashboard-calendar-tooltip='" + escapeAttr(userDashboardPlannerConflictEventTooltip(artifact, recommended)) + "'>" +
      "<b>" + escapeHtml(artifact.title || "Planner event") + "</b>" +
    "</button>" +
    "<small>" + escapeHtml(timeLabel) + "</small>" +
    "<div class='planner-conflict-event-actions'>" +
      "<button class='panel-icon' type='button' data-dashboard-planner-calendar-action='" + escapeAttr(id) + "' aria-label='Review reschedule options' data-dashboard-calendar-tooltip='Review reschedule options' data-dashboard-calendar-tooltip-placement='planner-task-action'><i class='fa-solid fa-calendar-plus' aria-hidden='true'></i></button>" +
      (!suppressed && bulkCount >= 2 ? "<button class='panel-icon' type='button' data-dashboard-planner-conflict-suppress-artifact='" + escapeAttr(id) + "' aria-label='Allow all overlaps with " + escapeAttr(artifact.title || "this event") + "' data-dashboard-calendar-tooltip='Allow all overlaps with this event' data-dashboard-calendar-tooltip-placement='planner-task-action'><i class='fa-solid fa-layer-group' aria-hidden='true'></i></button>" : "") +
    "</div>" +
  "</div>";
}

function userDashboardPlannerConflictArtifactZIndex(group, index) {
  const ranked = (Array.isArray(group.artifacts) ? group.artifacts : []).map(function(item, itemIndex) {
    const start = userDashboardPlannerConflictArtifactDisplayStartMs(item, group);
    const end = userDashboardPlannerConflictArtifactDisplayEndMs(item, group);
    return {
      index: itemIndex,
      durationMs: Math.max(0, (Number.isFinite(end) ? end : start) - start)
    };
  }).sort(function(left, right) {
    if (left.durationMs !== right.durationMs) {
      return right.durationMs - left.durationMs;
    }
    return right.index - left.index;
  });
  const rank = ranked.findIndex(function(item) { return item.index === index; });
  return 2 + Math.max(0, rank);
}

function userDashboardPlannerConflictSegmentHtml(conflict, group) {
  const startMs = userDashboardPlannerConflictTimeMs(conflict.startsAt);
  const endMs = userDashboardPlannerConflictTimeMs(conflict.endsAt || conflict.startsAt);
  const totalMs = Math.max(1, group.endsAtMs - group.startsAtMs);
  const left = Math.max(0, Math.min(100, ((startMs - group.startsAtMs) / totalMs) * 100));
  const width = Math.max(8, Math.min(100 - left, ((Math.max(endMs, startMs + 5 * 60 * 1000) - startMs) / totalMs) * 100));
  const accepted = conflict.status === "suppressed";
  const label = userDashboardPlannerConflictDurationLabel(startMs, endMs);
  return "<div class='planner-conflict-overlap " + escapeAttr(conflict.impact || "medium") + "' style='--conflict-left:" + escapeAttr(left.toFixed(2)) + "%;--conflict-width:" + escapeAttr(width.toFixed(2)) + "%;' data-dashboard-calendar-tooltip='" + escapeAttr([userDashboardPlannerConflictImpactLabel(conflict.impact), userDashboardPlannerConflictTimeRangeLabel(startMs, endMs)].filter(Boolean).join(" · ")) + "'>" +
    "<span>" + escapeHtml(label) + "</span>" +
    (accepted
      ? "<button class='panel-icon' type='button' data-dashboard-planner-conflict-unsuppress='" + escapeAttr(conflict.id || "") + "' aria-label='Reinstate overlap' data-dashboard-calendar-tooltip='Reinstate overlap' data-dashboard-calendar-tooltip-placement='planner-task-action'><i class='fa-solid fa-arrow-rotate-left' aria-hidden='true'></i></button>"
      : "<button class='panel-icon' type='button' data-dashboard-planner-conflict-suppress='" + escapeAttr(conflict.id || "") + "' aria-label='Accept overlap' data-dashboard-calendar-tooltip='Accept this overlap' data-dashboard-calendar-tooltip-placement='planner-task-action'><i class='fa-regular fa-circle-check' aria-hidden='true'></i></button>") +
  "</div>";
}

function userDashboardPlannerConflictRecommendedArtifactId(group) {
  const counts = {};
  group.conflicts.forEach(function(conflict) {
    const loser = conflict && conflict.resolution && conflict.resolution.loserArtifactId ? String(conflict.resolution.loserArtifactId) : "";
    if (loser) {
      counts[loser] = (counts[loser] || 0) + 2;
    }
    userDashboardPlannerConflictArtifactIds(conflict).forEach(function(id) {
      counts[id] = (counts[id] || 0) + 1;
    });
  });
  return Object.keys(counts).sort(function(left, right) {
    return counts[right] - counts[left];
  })[0] || "";
}

function userDashboardPlannerConflictTimeMs(value) {
  const date = new Date(value || "");
  return date.getTime();
}

function userDashboardPlannerConflictDayKey(conflict) {
  const startMs = userDashboardPlannerConflictTimeMs(conflict && conflict.startsAt);
  if (Number.isFinite(startMs)) {
    return userDashboardCalendarDateKey(new Date(startMs));
  }
  const artifact = Array.isArray(conflict && conflict.artifacts) ? conflict.artifacts[0] : null;
  const artifactStartMs = userDashboardPlannerConflictTimeMs(artifact && artifact.startsAt);
  return Number.isFinite(artifactStartMs) ? userDashboardCalendarDateKey(new Date(artifactStartMs)) : "";
}

function userDashboardPlannerConflictDayBounds(dayKey) {
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(String(dayKey || ""))) {
    return { startMs: Number.NaN, endMs: Number.NaN };
  }
  const start = userDashboardCalendarDateFromValue(dayKey);
  const end = userDashboardAddDays(start, 1);
  return { startMs: start.getTime(), endMs: end.getTime() };
}

function userDashboardPlannerConflictArtifactDisplayStartMs(artifact, group) {
  const startMs = userDashboardPlannerConflictTimeMs(artifact && artifact.startsAt);
  const endMs = userDashboardPlannerConflictTimeMs(artifact && (artifact.endsAt || artifact.startsAt));
  if (userDashboardPlannerConflictArtifactSpansGroupDay(startMs, endMs, group)) {
    return Math.max(startMs, group.dayStartMs);
  }
  return startMs;
}

function userDashboardPlannerConflictArtifactDisplayEndMs(artifact, group) {
  const startMs = userDashboardPlannerConflictTimeMs(artifact && artifact.startsAt);
  const endMs = userDashboardPlannerConflictTimeMs(artifact && (artifact.endsAt || artifact.startsAt));
  if (userDashboardPlannerConflictArtifactSpansGroupDay(startMs, endMs, group)) {
    return Math.min(endMs, group.dayEndMs);
  }
  return endMs;
}

function userDashboardPlannerConflictArtifactSpansGroupDay(startMs, endMs, group) {
  return Number.isFinite(startMs) &&
    Number.isFinite(endMs) &&
    Number.isFinite(group && group.dayStartMs) &&
    Number.isFinite(group && group.dayEndMs) &&
    endMs > group.dayStartMs &&
    startMs < group.dayEndMs &&
    userDashboardCalendarDateKey(new Date(startMs)) !== userDashboardCalendarDateKey(new Date(Math.max(startMs, endMs - 1)));
}

function userDashboardPlannerConflictRangeLabel(startMs, endMs) {
  const start = new Date(startMs);
  const end = new Date(endMs);
  if (!Number.isFinite(start.getTime())) {
    return "";
  }
  const sameDay = Number.isFinite(end.getTime()) && start.toDateString() === end.toDateString();
  const startDate = start.toLocaleDateString([], { month: "short", day: "numeric" });
  const startTime = start.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const endTime = Number.isFinite(end.getTime()) ? end.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
  return startDate + " " + startTime + (endTime ? (sameDay ? "-" : " - ") + endTime : "");
}

function userDashboardPlannerConflictTimeRangeLabel(startMs, endMs) {
  const start = new Date(startMs);
  const end = new Date(endMs);
  if (!Number.isFinite(start.getTime())) {
    return "";
  }
  const startTime = start.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const endTime = Number.isFinite(end.getTime()) ? end.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
  return startTime + (endTime ? "-" + endTime : "");
}

function userDashboardPlannerConflictDayLabel(startMs) {
  const start = new Date(startMs);
  if (!Number.isFinite(start.getTime())) {
    return "";
  }
  return start.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
}

function userDashboardPlannerConflictDurationLabel(startMs, endMs) {
  const minutes = Math.max(1, Math.round((endMs - startMs) / 60000));
  return minutes >= 60 && minutes % 60 === 0 ? String(minutes / 60) + "h" : String(minutes) + "m";
}

function userDashboardPlannerConflictArtifactType(artifact) {
  const title = String(artifact && artifact.title || "").toLowerCase();
  const itemType = String(artifact && artifact.itemType || "");
  if (itemType === "appointment") {
    return "appointment";
  }
  if (itemType === "event") {
    return "event";
  }
  if (itemType === "vacation" || /\b(ooo|out of office|pto|vacation|time off)\b/.test(title)) {
    return "time-off";
  }
  if (/\bbirthday\b/.test(title)) {
    return "birthday";
  }
  if (/\b(memorial day|labor day|flag day|juneteenth|father's day|mother's day|independence day|thanksgiving|christmas|new year's day|veterans day|presidents'? day|martin luther king|mlk day|holiday)\b/.test(title)) {
    return "holiday";
  }
  if (/\b(appointment|dentist|doctor|cleaning|grooming|reservation|hotel)\b/.test(title)) {
    return "appointment";
  }
  return "meeting";
}

function userDashboardPlannerConflictEventTooltip(artifact, recommended) {
  return [artifact.title || "Planner event", userDashboardPlannerConflictRangeLabel(userDashboardPlannerConflictTimeMs(artifact.startsAt), userDashboardPlannerConflictTimeMs(artifact.endsAt || artifact.startsAt)), recommended ? "Recommended move candidate" : ""].filter(Boolean).join(" · ");
}

`;
