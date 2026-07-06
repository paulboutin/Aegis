export const SHELL_USER_DASHBOARD_PLANNER_CALENDAR_ACTIONS_JS = `
function openPlannerDashboardCalendarAction(artifactId) {
  if (!artifactId) {
    return;
  }
  const store = userDashboardPlannerStore();
  store.artifactOverlay = null;
  store.calendarActionOverlay = {
    pending: true,
    artifactId: artifactId,
    action: "propose-reschedule"
  };
  renderUserDashboard();
  shellRequest("/planner/calendar-actions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      artifactId: artifactId,
      action: "propose-reschedule",
      dryRun: true
    })
  }).then(function(result) {
    const firstSlot = result && Array.isArray(result.proposedSlots) ? result.proposedSlots[0] || {} : {};
    const proposalMode = result && result.metadata && result.metadata.actionMode === "proposal-draft";
    const proposalSlots = userDashboardPlannerCalendarActionSelectedSlots({
      result: result,
      selectedSlotStart: firstSlot.start || "",
      selectedSlotEnd: firstSlot.end || ""
    });
    store.calendarActionOverlay = {
      pending: false,
      artifactId: artifactId,
      action: "propose-reschedule",
      result: result,
      selectedSlotStart: firstSlot.start || "",
      selectedSlotEnd: firstSlot.end || "",
      proposalSlots: proposalSlots,
      step: proposalMode ? "note" : "select",
      message: userDashboardPlannerCalendarActionDefaultMessage(result, { start: firstSlot.start || "", end: firstSlot.end || "" }, proposalSlots)
    };
    renderUserDashboard();
  }).catch(function(error) {
    store.calendarActionOverlay = {
      pending: false,
      artifactId: artifactId,
      action: "propose-reschedule",
      error: error.message || "Unable to load reschedule options."
    };
    renderUserDashboard();
  });
}

function openPlannerDashboardCalendarCancelEvent(artifactId) {
  if (!artifactId) {
    return;
  }
  const store = userDashboardPlannerStore();
  store.artifactOverlay = null;
  store.calendarActionOverlay = {
    pending: true,
    artifactId: artifactId,
    action: "cancel-event",
    step: "cancel-event"
  };
  renderUserDashboard();
  shellRequest("/planner/calendar-actions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      artifactId: artifactId,
      action: "cancel-event",
      dryRun: true
    })
  }).then(function(result) {
    store.calendarActionOverlay = {
      pending: false,
      artifactId: artifactId,
      action: "cancel-event",
      result: result,
      step: "cancel-event",
      message: userDashboardPlannerCalendarCancelDefaultMessage(result)
    };
    renderUserDashboard();
  }).catch(function(error) {
    store.calendarActionOverlay = {
      pending: false,
      artifactId: artifactId,
      action: "cancel-event",
      step: "cancel-event",
      error: error.message || "Unable to load cancellation options."
    };
    renderUserDashboard();
  });
}

function startPlannerDashboardCalendarCancelEvent() {
  const store = userDashboardPlannerStore();
  const overlay = store.calendarActionOverlay || null;
  if (!overlay || overlay.executing || overlay.sending || overlay.deleting) {
    return;
  }
  store.calendarActionOverlay = Object.assign({}, overlay, {
    step: "cancel-event",
    customOpen: false,
    message: overlay.messageEdited ? overlay.message : userDashboardPlannerCalendarCancelDefaultMessage(overlay.result),
    error: ""
  });
  renderUserDashboard();
}

function executePlannerDashboardCalendarAction(button) {
  const store = userDashboardPlannerStore();
  const overlay = store.calendarActionOverlay || {};
  const artifactId = button && button.dataset ? button.dataset.dashboardPlannerCalendarActionExecute || overlay.artifactId || "" : overlay.artifactId || "";
  if (!artifactId || overlay.executing) {
    return;
  }
  const selectedRange = userDashboardPlannerCalendarActionSelectedRange(overlay);
  const selectedSlotStart = button.dataset.dashboardCalendarSlotStart || selectedRange.start || "";
  const selectedSlotEnd = button.dataset.dashboardCalendarSlotEnd || selectedRange.end || "";
  if (!selectedSlotStart || !selectedSlotEnd) {
    store.calendarActionOverlay = Object.assign({}, overlay, { error: "Choose a valid start and end time." });
    renderUserDashboard();
    return;
  }
  if (new Date(selectedSlotEnd).getTime() <= new Date(selectedSlotStart).getTime()) {
    store.calendarActionOverlay = Object.assign({}, overlay, { error: "Choose an end time after the start time." });
    renderUserDashboard();
    return;
  }
  const attendeeCount = overlay.result && overlay.result.draft && overlay.result.draft.emailDraft && Array.isArray(overlay.result.draft.emailDraft.to)
    ? overlay.result.draft.emailDraft.to.length
    : 0;
  const needsNote = userDashboardPlannerCalendarActionNeedsNote(overlay);
  store.calendarActionOverlay = Object.assign({}, overlay, { executing: true, error: "" });
  renderUserDashboard();
  shellRequest("/planner/calendar-actions/execute", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      artifactId: artifactId,
      action: "propose-reschedule",
      confirm: true,
      selectedSlotStart: selectedSlotStart,
      selectedSlotEnd: selectedSlotEnd,
      message: needsNote ? String(overlay.message || "") : "",
      sendUpdates: attendeeCount ? "all" : "none"
    })
  }).then(function(result) {
    if (result && result.metadata && result.metadata.actionMode === "proposal-draft") {
      store.calendarActionOverlay = Object.assign({}, store.calendarActionOverlay || overlay, {
        executing: false,
        error: "",
        result: result,
        step: "note",
        message: result.draft && result.draft.emailDraft ? result.draft.emailDraft.body || overlay.message || "" : overlay.message || ""
      });
      renderUserDashboard();
      return;
    }
    store.calendarActionOverlay = null;
    reloadUserDashboardPlannerAndCalendarData();
    renderUserDashboard();
  }).catch(function(error) {
    store.calendarActionOverlay = Object.assign({}, store.calendarActionOverlay || overlay, {
      executing: false,
      error: error.message || "Unable to update calendar event."
    });
    renderUserDashboard();
  });
}

function executePlannerDashboardCalendarCancelEvent(button) {
  const store = userDashboardPlannerStore();
  const overlay = store.calendarActionOverlay || {};
  const artifactId = button && button.dataset ? button.dataset.dashboardPlannerCalendarCancelEventConfirm || overlay.artifactId || "" : overlay.artifactId || "";
  if (!artifactId || overlay.executing) {
    return;
  }
  const result = overlay.result || {};
  const draft = result.draft && result.draft.emailDraft || {};
  const attendeeCount = Array.isArray(draft.to) ? draft.to.length : 0;
  store.calendarActionOverlay = Object.assign({}, overlay, { executing: true, error: "" });
  renderUserDashboard();
  shellRequest("/planner/calendar-actions/execute", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      artifactId: artifactId,
      action: "cancel-event",
      confirm: true,
      message: String(overlay.message || userDashboardPlannerCalendarCancelDefaultMessage(result)),
      sendUpdates: attendeeCount ? "all" : "none"
    })
  }).then(function(result) {
    if (result && result.metadata && result.metadata.actionMode === "proposal-draft") {
      store.calendarActionOverlay = Object.assign({}, store.calendarActionOverlay || overlay, {
        executing: false,
        error: "",
        result: result,
        step: "note",
        message: result.draft && result.draft.emailDraft ? result.draft.emailDraft.body || overlay.message || "" : overlay.message || ""
      });
      renderUserDashboard();
      return;
    }
    store.calendarActionOverlay = null;
    reloadUserDashboardPlannerAndCalendarData();
    renderUserDashboard();
  }).catch(function(error) {
    store.calendarActionOverlay = Object.assign({}, store.calendarActionOverlay || overlay, {
      executing: false,
      error: error.message || "Unable to cancel calendar event."
    });
    renderUserDashboard();
  });
}

function sendPlannerDashboardCalendarDraft() {
  const store = userDashboardPlannerStore();
  const overlay = store.calendarActionOverlay || null;
  const metadata = overlay && overlay.result && overlay.result.metadata && typeof overlay.result.metadata === "object" ? overlay.result.metadata : {};
  const gmailAccountId = String(metadata.gmailAccountId || "");
  const gmailDraftId = String(metadata.gmailDraftId || "");
  if (!overlay || overlay.sending || !gmailAccountId || !gmailDraftId) {
    return;
  }
  const emailDraft = overlay.result && overlay.result.draft && overlay.result.draft.emailDraft || {};
  store.calendarActionOverlay = Object.assign({}, overlay, { sending: true, error: "" });
  renderUserDashboard();
  shellRequest("/planner/calendar-actions/drafts/send", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      gmailAccountId,
      gmailDraftId,
      to: Array.isArray(emailDraft.to) ? emailDraft.to : [],
      cc: Array.isArray(emailDraft.cc) ? emailDraft.cc : [],
      subject: String(emailDraft.subject || ""),
      body: overlay.emailBody !== undefined ? String(overlay.emailBody || "") : String(emailDraft.body || ""),
      confirm: true
    })
  }).then(function(result) {
    store.calendarActionOverlay = Object.assign({}, store.calendarActionOverlay || overlay, {
      sending: false,
      emailSent: true,
      sendResult: result,
      error: ""
    });
    renderUserDashboard();
  }).catch(function(error) {
    store.calendarActionOverlay = Object.assign({}, store.calendarActionOverlay || overlay, {
      sending: false,
      error: error.message || "Unable to send Gmail draft."
    });
    renderUserDashboard();
  });
}

function deletePlannerDashboardCalendarDraft() {
  const store = userDashboardPlannerStore();
  const overlay = store.calendarActionOverlay || null;
  const metadata = overlay && overlay.result && overlay.result.metadata && typeof overlay.result.metadata === "object" ? overlay.result.metadata : {};
  const gmailAccountId = String(metadata.gmailAccountId || "");
  const gmailDraftId = String(metadata.gmailDraftId || "");
  if (!overlay || overlay.deleting || !gmailAccountId || !gmailDraftId) {
    return;
  }
  store.calendarActionOverlay = Object.assign({}, overlay, { deleting: true, error: "" });
  renderUserDashboard();
  shellRequest("/planner/calendar-actions/drafts/delete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      gmailAccountId,
      gmailDraftId,
      confirm: true
    })
  }).then(function() {
    store.calendarActionOverlay = null;
    renderUserDashboard();
  }).catch(function(error) {
    store.calendarActionOverlay = Object.assign({}, store.calendarActionOverlay || overlay, {
      deleting: false,
      error: error.message || "Unable to delete Gmail draft."
    });
    renderUserDashboard();
  });
}

function togglePlannerDashboardCalendarActionCustom() {
  const store = userDashboardPlannerStore();
  const overlay = store.calendarActionOverlay || null;
  if (!overlay) {
    return;
  }
  const customRange = userDashboardPlannerCalendarActionCustomRange(overlay);
  store.calendarActionOverlay = Object.assign({}, overlay, {
    customOpen: !overlay.customOpen,
    customStart: overlay.customStart || customRange.start,
    customEnd: overlay.customEnd || customRange.end
  });
  renderUserDashboard();
}

function selectPlannerDashboardCalendarActionSlot(button) {
  const store = userDashboardPlannerStore();
  const overlay = store.calendarActionOverlay || null;
  if (!overlay || overlay.executing) {
    return;
  }
  const next = Object.assign({}, overlay, {
    selectedSlotStart: button.dataset.dashboardCalendarSlotStart || "",
    selectedSlotEnd: button.dataset.dashboardCalendarSlotEnd || "",
    customOpen: false,
    error: ""
  });
  next.message = userDashboardPlannerCalendarActionDefaultMessage(next.result, {
    start: next.selectedSlotStart,
    end: next.selectedSlotEnd
  }, next.proposalSlots);
  next.step = userDashboardPlannerCalendarActionNeedsNote(next) ? "note" : "select";
  store.calendarActionOverlay = next;
  renderUserDashboard();
}

function selectPlannerDashboardCalendarActionCustom() {
  const store = userDashboardPlannerStore();
  const overlay = store.calendarActionOverlay || null;
  if (!overlay || overlay.executing) {
    return;
  }
  const customRange = userDashboardPlannerCalendarActionCustomRange(overlay);
  const selectedSlotStart = userDashboardIsoFromDateTimeLocal(customRange.start || "");
  const selectedSlotEnd = userDashboardIsoFromDateTimeLocal(customRange.end || "");
  if (!selectedSlotStart || !selectedSlotEnd) {
    store.calendarActionOverlay = Object.assign({}, overlay, { error: "Choose a valid start and end time." });
    renderUserDashboard();
    return;
  }
  if (new Date(selectedSlotEnd).getTime() <= new Date(selectedSlotStart).getTime()) {
    store.calendarActionOverlay = Object.assign({}, overlay, { error: "Choose an end time after the start time." });
    renderUserDashboard();
    return;
  }
  const next = Object.assign({}, overlay, {
    selectedSlotStart,
    selectedSlotEnd,
    customStart: customRange.start,
    customEnd: customRange.end,
    customOpen: false,
    error: ""
  });
  next.message = userDashboardPlannerCalendarActionDefaultMessage(next.result, {
    start: next.selectedSlotStart,
    end: next.selectedSlotEnd
  }, next.proposalSlots);
  if (userDashboardPlannerCalendarActionNeedsNote(next)) {
    next.step = "note";
    store.calendarActionOverlay = next;
    renderUserDashboard();
  } else {
    store.calendarActionOverlay = next;
    executePlannerDashboardCalendarAction({
      dataset: {
        dashboardPlannerCalendarActionExecute: overlay.artifactId || next.result && next.result.artifactId || "",
        dashboardCalendarSlotStart: selectedSlotStart,
        dashboardCalendarSlotEnd: selectedSlotEnd
      }
    });
  }
}

function cancelPlannerDashboardCalendarAction() {
  const store = userDashboardPlannerStore();
  const overlay = store.calendarActionOverlay || null;
  if (!overlay || overlay.executing || overlay.sending || overlay.deleting) {
    return;
  }
  if (overlay.result && overlay.result.status === "executed" && overlay.result.metadata && overlay.result.metadata.actionMode === "proposal-draft" && !overlay.emailSent) {
    setPlannerDashboardCalendarDraftDeleteConfirm(true);
    return;
  }
  if (overlay.result && overlay.result.status === "executed" && overlay.result.metadata && overlay.result.metadata.actionMode === "proposal-draft") {
    store.calendarActionOverlay = null;
    renderUserDashboard();
    return;
  }
  if (overlay.step === "cancel-event") {
    store.calendarActionOverlay = Object.assign({}, overlay, {
      step: userDashboardPlannerCalendarActionNeedsNote(overlay) ? "note" : "select",
      message: undefined,
      messageEdited: false,
      error: ""
    });
    renderUserDashboard();
    return;
  }
  store.calendarActionOverlay = Object.assign({}, overlay, {
    step: "select",
    error: ""
  });
  renderUserDashboard();
}

function setPlannerDashboardCalendarDraftDeleteConfirm(confirming) {
  const store = userDashboardPlannerStore();
  const overlay = store.calendarActionOverlay || null;
  if (!overlay) {
    return;
  }
  store.calendarActionOverlay = Object.assign({}, overlay, {
    confirmDeleteDraft: confirming === true,
    error: ""
  });
  renderUserDashboard();
}

function updatePlannerDashboardCalendarActionCustomField(input) {
  const store = userDashboardPlannerStore();
  const overlay = store.calendarActionOverlay || null;
  if (!overlay) {
    return;
  }
  const field = input.dataset.dashboardPlannerCalendarActionCustomField || "";
  const customRange = userDashboardPlannerCalendarActionCustomRange(overlay);
  let nextStart = customRange.start;
  let nextEnd = customRange.end;
  if (field === "date") {
    const date = userDashboardPlannerCalendarCreateSafeDateValue(input.value);
    nextStart = userDashboardPlannerCalendarCreateDateTimeValue(date, userDashboardPlannerCalendarCreateTimeValue(nextStart) || "09:00");
    nextEnd = userDashboardPlannerCalendarCreateDateTimeValue(date, userDashboardPlannerCalendarCreateTimeValue(nextEnd) || userDashboardPlannerCalendarCreateDefaultEndTime(userDashboardPlannerCalendarCreateTimeValue(nextStart) || "09:00"));
  } else if (field === "startTime") {
    const date = userDashboardPlannerCalendarCreateDateValue({ start: nextStart });
    const startTime = userDashboardPlannerCalendarCreateSafeTimeValue(input.value, "09:00");
    nextStart = userDashboardPlannerCalendarCreateDateTimeValue(date, startTime);
    if (new Date(nextEnd || "").getTime() <= new Date(nextStart || "").getTime()) {
      nextEnd = userDashboardPlannerCalendarCreateDateTimeValue(date, userDashboardPlannerCalendarCreateDefaultEndTime(startTime));
    }
  } else if (field === "endTime") {
    nextEnd = userDashboardPlannerCalendarCreateDateTimeValue(
      userDashboardPlannerCalendarCreateDateValue({ start: nextStart }),
      userDashboardPlannerCalendarCreateSafeTimeValue(input.value, userDashboardPlannerCalendarCreateDefaultEndTime(userDashboardPlannerCalendarCreateTimeValue(nextStart) || "09:00"))
    );
  } else {
    return;
  }
  store.calendarActionOverlay = Object.assign({}, overlay, {
    customStart: nextStart,
    customEnd: nextEnd,
    error: ""
  });
}

function updatePlannerDashboardCalendarActionProposalField(input) {
  const store = userDashboardPlannerStore();
  const overlay = store.calendarActionOverlay || null;
  if (!overlay) {
    return;
  }
  const slots = userDashboardPlannerCalendarActionProposalSlots(overlay).map(function(slot) {
    return Object.assign({}, slot);
  });
  const index = Math.max(0, Math.min(slots.length - 1, Number(input.dataset.dashboardPlannerCalendarActionProposalIndex) || 0));
  const field = input.dataset.dashboardPlannerCalendarActionProposalField || "";
  const slot = slots[index] || {};
  const currentStart = userDashboardDateTimeLocalValue(slot.start || "");
  const currentEnd = userDashboardDateTimeLocalValue(slot.end || "");
  let nextStart = currentStart;
  let nextEnd = currentEnd;
  if (field === "date") {
    const date = userDashboardPlannerCalendarCreateSafeDateValue(input.value);
    nextStart = userDashboardPlannerCalendarCreateDateTimeValue(date, userDashboardPlannerCalendarCreateTimeValue(currentStart) || "09:00");
    nextEnd = userDashboardPlannerCalendarCreateDateTimeValue(date, userDashboardPlannerCalendarCreateTimeValue(currentEnd) || userDashboardPlannerCalendarCreateDefaultEndTime(userDashboardPlannerCalendarCreateTimeValue(nextStart) || "09:00"));
  } else if (field === "startTime") {
    const date = userDashboardPlannerCalendarCreateDateValue({ start: currentStart });
    const startTime = userDashboardPlannerCalendarCreateSafeTimeValue(input.value, "09:00");
    nextStart = userDashboardPlannerCalendarCreateDateTimeValue(date, startTime);
    if (new Date(nextEnd || "").getTime() <= new Date(nextStart || "").getTime()) {
      nextEnd = userDashboardPlannerCalendarCreateDateTimeValue(date, userDashboardPlannerCalendarCreateDefaultEndTime(startTime));
    }
  } else if (field === "endTime") {
    nextEnd = userDashboardPlannerCalendarCreateDateTimeValue(
      userDashboardPlannerCalendarCreateDateValue({ start: currentStart }),
      userDashboardPlannerCalendarCreateSafeTimeValue(input.value, userDashboardPlannerCalendarCreateDefaultEndTime(userDashboardPlannerCalendarCreateTimeValue(currentStart) || "09:00"))
    );
  } else {
    return;
  }
  slots[index] = Object.assign({}, slot, {
    start: userDashboardIsoFromDateTimeLocal(nextStart),
    end: userDashboardIsoFromDateTimeLocal(nextEnd),
    durationMinutes: Math.max(1, Math.round((new Date(userDashboardIsoFromDateTimeLocal(nextEnd)).getTime() - new Date(userDashboardIsoFromDateTimeLocal(nextStart)).getTime()) / 60000)) || slot.durationMinutes || 60
  });
  const next = Object.assign({}, overlay, {
    proposalSlots: slots,
    selectedSlotStart: index === 0 ? slots[0].start : overlay.selectedSlotStart,
    selectedSlotEnd: index === 0 ? slots[0].end : overlay.selectedSlotEnd,
    error: ""
  });
  if (!overlay.messageEdited) {
    next.message = userDashboardPlannerCalendarActionDefaultMessage(next.result, {
      start: next.selectedSlotStart,
      end: next.selectedSlotEnd
    }, slots);
  }
  store.calendarActionOverlay = next;
  renderUserDashboard();
}

function updatePlannerDashboardCalendarActionNote(input) {
  const store = userDashboardPlannerStore();
  const overlay = store.calendarActionOverlay || null;
  if (!overlay) {
    return;
  }
  store.calendarActionOverlay = Object.assign({}, overlay, {
    message: String(input.value || ""),
    messageEdited: true,
    error: ""
  });
}

function updatePlannerDashboardCalendarEmailBody(input) {
  const store = userDashboardPlannerStore();
  const overlay = store.calendarActionOverlay || null;
  if (!overlay) {
    return;
  }
  const nextResult = Object.assign({}, overlay.result || {});
  const nextDraft = Object.assign({}, nextResult.draft || {});
  nextDraft.emailDraft = Object.assign({}, nextDraft.emailDraft || {}, {
    body: String(input.value || "")
  });
  nextResult.draft = nextDraft;
  store.calendarActionOverlay = Object.assign({}, overlay, {
    result: nextResult,
    emailBody: String(input.value || ""),
    error: ""
  });
}
`;
