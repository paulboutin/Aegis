export const SHELL_USER_DASHBOARD_PLANNER_REVIEW_ACTIONS_JS = `
function openPlannerDashboardArtifact(artifactId, fallbackArtifactId) {
  if (!artifactId) {
    return;
  }
  const store = userDashboardPlannerStore();
  store.calendarActionOverlay = null;
  store.selectedArtifactId = artifactId;
  const existingArtifact = userDashboardFindPlannerArtifact(artifactId);
  const existing = Boolean(existingArtifact);
  if (existing) {
    store.artifactOverlay = { pending: false, artifactId: artifactId, artifact: existingArtifact };
    renderUserDashboard();
    return;
  }
  store.artifactOverlay = { pending: true, artifactId: artifactId };
  renderUserDashboard();
  shellRequest("/planner/artifacts/" + encodeURIComponent(artifactId)).then(function(artifact) {
    store.artifacts = [artifact].concat(Array.isArray(store.artifacts) ? store.artifacts : []);
    store.artifactOverlay = { pending: false, artifactId: artifactId, artifact: artifact };
    renderUserDashboard();
  }).catch(function(error) {
    if (fallbackArtifactId && fallbackArtifactId !== artifactId) {
      openPlannerDashboardArtifact(fallbackArtifactId, "");
      return;
    }
    store.artifactOverlay = { pending: false, artifactId: artifactId, error: error.message || "Unable to open planner artifact." };
    renderUserDashboard();
  });
}

function userDashboardFindPlannerArtifact(artifactId) {
  const store = userDashboardPlannerStore();
  const buckets = [store.artifacts, store.emailArtifacts, store.meetings, store.timeOff];
  for (let index = 0; index < buckets.length; index += 1) {
    const match = (Array.isArray(buckets[index]) ? buckets[index] : []).find(function(artifact) {
      return artifact && artifact.id === artifactId;
    });
    if (match) {
      return match;
    }
  }
  return null;
}

function userDashboardFindPlannerTask(taskId) {
  const store = userDashboardPlannerStore();
  const buckets = [store.tasks, store.calendarTasks];
  for (let index = 0; index < buckets.length; index += 1) {
    const match = (Array.isArray(buckets[index]) ? buckets[index] : []).find(function(task) {
      return task && task.id === taskId;
    });
    if (match) {
      return match;
    }
  }
  return {};
}

function replacePlannerDashboardTask(taskId, nextTask) {
  if (!taskId || !nextTask || !nextTask.id) {
    return;
  }
  const store = userDashboardPlannerStore();
  ["tasks", "calendarTasks"].forEach(function(key) {
    const tasks = Array.isArray(store[key]) ? store[key] : [];
    store[key] = tasks.map(function(task) {
      return task && task.id === taskId ? nextTask : task;
    });
  });
  renderUserDashboard();
}

function classifyPlannerDashboardArtifact(artifactId, itemType) {
  if (!artifactId || ["meeting", "appointment", "event", "vacation", "task", "informational", "discard"].indexOf(itemType) < 0) {
    return;
  }
  shellRequest("/planner/artifacts/" + encodeURIComponent(artifactId) + "/classify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ itemType: itemType })
  }).then(updatePlannerDashboardArtifact).catch(function(error) {
    const store = userDashboardPlannerStore();
    store.error = error.message || "Unable to classify planner artifact.";
    renderUserDashboard();
  });
}

function reassessPlannerDashboardArtifact(artifactId) {
  if (!artifactId) {
    return;
  }
  shellRequest("/planner/artifacts/" + encodeURIComponent(artifactId) + "/rescrape", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}"
  }).then(updatePlannerDashboardArtifact).catch(function(error) {
    const store = userDashboardPlannerStore();
    store.error = error.message || "Unable to rerun planner assessment.";
    renderUserDashboard();
  });
}

function updatePlannerDashboardArtifact(artifact) {
  const store = userDashboardPlannerStore();
  store.selectedArtifactId = artifact && artifact.id ? artifact.id : store.selectedArtifactId;
  const artifacts = Array.isArray(store.artifacts) ? store.artifacts.slice() : [];
  const index = artifacts.findIndex(function(item) { return item.id === store.selectedArtifactId; });
  if (index >= 0) {
    artifacts[index] = artifact;
  } else if (artifact) {
    artifacts.unshift(artifact);
  }
  store.artifacts = artifacts;
  if (store.artifactOverlay && artifact && store.artifactOverlay.artifactId === artifact.id) {
    store.artifactOverlay = Object.assign({}, store.artifactOverlay, {
      pending: false,
      artifact: artifact,
      error: ""
    });
  }
  store.loadedAt = "";
  loadUserDashboardPlannerData(true);
  renderUserDashboard();
}

function suppressPlannerDashboardConflict(conflictId) {
  if (!conflictId) {
    return;
  }
  const store = userDashboardPlannerStore();
  store.error = "";
  shellRequest("/planner/conflicts/" + encodeURIComponent(conflictId) + "/suppress", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ reason: "Accepted from Planner dashboard." })
  }).then(function() {
    reloadUserDashboardPlannerAndCalendarData();
  }).catch(function(error) {
    store.error = error.message || "Unable to suppress planner conflict.";
    renderUserDashboard();
  });
}

function suppressPlannerDashboardConflictGroup(conflictIds) {
  const ids = String(conflictIds || "").split(",").map(function(id) { return id.trim(); }).filter(Boolean);
  if (!ids.length) {
    return;
  }
  const store = userDashboardPlannerStore();
  store.error = "";
  Promise.all(ids.map(function(id) {
    return shellRequest("/planner/conflicts/" + encodeURIComponent(id) + "/suppress", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ reason: "Accepted grouped overlap from Planner dashboard." })
    });
  })).then(function() {
    reloadUserDashboardPlannerAndCalendarData();
  }).catch(function(error) {
    store.error = error.message || "Unable to suppress planner overlap group.";
    renderUserDashboard();
  });
}

function suppressPlannerDashboardConflictsByArtifact(artifactId) {
  if (!artifactId) {
    return;
  }
  const store = userDashboardPlannerStore();
  store.error = "";
  shellRequest("/planner/conflicts/by-artifact/" + encodeURIComponent(artifactId) + "/suppress", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ reason: "Accepted all overlaps with this Planner dashboard event." })
  }).then(function() {
    reloadUserDashboardPlannerAndCalendarData();
  }).catch(function(error) {
    store.error = error.message || "Unable to accept planner overlaps.";
    renderUserDashboard();
  });
}

function unsuppressPlannerDashboardConflictGroup(conflictIds) {
  const ids = String(conflictIds || "").split(",").map(function(id) { return id.trim(); }).filter(Boolean);
  if (!ids.length) {
    return;
  }
  const store = userDashboardPlannerStore();
  store.error = "";
  Promise.all(ids.map(function(id) {
    return shellRequest("/planner/conflicts/" + encodeURIComponent(id) + "/unsuppress", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}"
    });
  })).then(function() {
    reloadUserDashboardPlannerAndCalendarData();
  }).catch(function(error) {
    store.error = error.message || "Unable to reinstate planner overlap group.";
    renderUserDashboard();
  });
}

function unsuppressPlannerDashboardConflict(conflictId) {
  if (!conflictId) {
    return;
  }
  const store = userDashboardPlannerStore();
  store.error = "";
  shellRequest("/planner/conflicts/" + encodeURIComponent(conflictId) + "/unsuppress", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}"
  }).then(function() {
    reloadUserDashboardPlannerAndCalendarData();
  }).catch(function(error) {
    store.error = error.message || "Unable to reinstate planner conflict.";
    renderUserDashboard();
  });
}

`;
