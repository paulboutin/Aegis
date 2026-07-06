export const SHELL_USER_DASHBOARD_PLANNER_ARTIFACTS_JS = `
function userDashboardPlannerArtifactsHtml() {
  const store = userDashboardPlannerStore();
  const artifacts = Array.isArray(store.artifacts) ? store.artifacts : [];
  const selected = userDashboardSelectedPlannerArtifact(artifacts);
  return "<div class='user-dashboard-planner-shell artifacts'>" +
    userDashboardPlannerToolbarHtml(artifacts.length + " recent artifacts", selected ? userDashboardPlannerArtifactTypeLabel(selected) : "No selection") +
    userDashboardPlannerStatusHtml(store) +
    (artifacts.length ? "<div class='planner-artifact-split'><div class='user-dashboard-row-list planner-artifact-list'>" + artifacts.map(function(artifact) {
      return userDashboardPlannerArtifactRowHtml(artifact, selected && selected.id === artifact.id);
    }).join("") + "</div>" + userDashboardPlannerArtifactDetailHtml(selected) + "</div>" : userDashboardEmptyHtml(store.pending ? "Loading planner artifacts." : "No planner artifacts indexed yet.")) +
  "</div>";
}

function userDashboardPlannerArtifactRowHtml(artifact, selected) {
  const meta = [userDashboardPlannerSourceLabel(artifact), userDashboardPlannerArtifactTypeLabel(artifact), compactDateTime(artifact.receivedAt || artifact.updatedAt || "")].filter(Boolean).join(" · ");
  return "<button class='planner-artifact-row" + (selected ? " selected" : "") + "' type='button' data-dashboard-planner-artifact-select='" + escapeAttr(artifact.id || "") + "'>" +
    "<span><i class='" + escapeAttr(userDashboardPlannerSourceIcon(artifact.source)) + "' aria-hidden='true'></i></span>" +
    "<div><b>" + escapeHtml(artifact.title || "Planner artifact") + "</b><small>" + escapeHtml(meta) + "</small></div>" +
  "</button>";
}

function userDashboardPlannerArtifactDetailHtml(artifact) {
  if (!artifact) {
    return "<section class='planner-artifact-detail'>" + userDashboardEmptyHtml("Select an artifact.") + "</section>";
  }
  const assessment = artifact.assessment || {};
  const override = artifact.override || {};
  const points = Array.isArray(assessment.keyPoints) ? assessment.keyPoints.slice(0, 4) : [];
  const actions = Array.isArray(assessment.actionItems) ? assessment.actionItems.slice(0, 3) : [];
  const facts = [
    userDashboardPlannerSourceLabel(artifact),
    userDashboardPlannerArtifactTypeLabel(artifact),
    plannerPriorityLabel(assessment.priority || artifact.priority),
    artifact.sender ? "From " + artifact.sender : "",
    artifact.receivedAt ? compactDateTime(artifact.receivedAt) : ""
  ].filter(Boolean);
  const provenance = [
    artifact.knowledgeCollectionId ? "Collection " + artifact.knowledgeCollectionId : "",
    artifact.knowledgeDocumentId ? "Document " + artifact.knowledgeDocumentId : ""
  ].filter(Boolean);
  return "<section class='planner-artifact-detail'>" +
    "<div class='planner-artifact-provenance'>" + userDashboardPlannerProvenanceChipHtml(artifact) + "</div>" +
    "<h3>" + escapeHtml(artifact.title || "Planner artifact") + "</h3>" +
    "<div class='planner-action-strip'>" + facts.map(function(item) { return "<span>" + escapeHtml(item) + "</span>"; }).join("") + "</div>" +
    (override.itemType ? "<div class='planner-action-strip'><span>Override " + escapeHtml(titleCase(String(override.itemType))) + "</span></div>" : "") +
    userDashboardPlannerArtifactActionsHtml(artifact) +
    userDashboardPlannerArtifactSourceMetadataHtml(artifact) +
    "<p>" + escapeHtml(assessment.summary || artifact.bodyPreview || "No assessment summary.") + "</p>" +
    (points.length ? "<ul>" + points.map(function(point) { return "<li>" + escapeHtml(point) + "</li>"; }).join("") + "</ul>" : "") +
    (actions.length ? "<div class='planner-action-strip'>" + actions.map(function(item) { return "<span>" + escapeHtml(item.title || item.description || String(item)) + "</span>"; }).join("") + "</div>" : "") +
    (provenance.length ? "<div class='planner-action-strip'>" + provenance.map(function(item) { return "<span>" + escapeHtml(item) + "</span>"; }).join("") + "</div>" : "") +
  "</section>";
}

function userDashboardPlannerArtifactOverlayHtml() {
  const store = userDashboardPlannerStore();
  const overlay = store.artifactOverlay || null;
  if (!overlay) {
    return "";
  }
  const pending = overlay.pending === true;
  const artifact = overlay.artifact || null;
  const sourceData = artifact && artifact.sourceData || {};
  const link = typeof sourceData.htmlLink === "string" ? sourceData.htmlLink
    : typeof sourceData.link === "string" ? sourceData.link
    : typeof sourceData.url === "string" ? sourceData.url
    : "";
  const dateLabel = artifact ? artifact.source === "google-calendar" ? userDashboardPlannerScheduleDateLabel(artifact) : compactDateTime(artifact.receivedAt || artifact.updatedAt || "") : "";
  const summary = artifact ? userDashboardPlannerArtifactOverlaySummary(artifact) : "";
  return "<div class='planner-artifact-overlay' data-dashboard-planner-artifact-overlay>" +
    "<button class='planner-artifact-overlay-backdrop' type='button' data-dashboard-planner-artifact-overlay-close aria-label='Close event overlay'></button>" +
    "<section class='planner-artifact-overlay-card' role='dialog' aria-modal='true' aria-label='Planner event details' data-dashboard-overlay-card='planner-artifact'>" +
      "<header data-dashboard-overlay-drag-handle>" +
        userDashboardPlannerArtifactTitleHtml(artifact, pending, dateLabel, link) +
        "<div class='planner-artifact-header-actions'>" +
          (artifact ? userDashboardPlannerArtifactHeaderActionsHtml(artifact) : "") +
          "<button class='panel-icon planner-artifact-close' type='button' data-dashboard-planner-artifact-overlay-close aria-label='Close event overlay' title='Close'><i class='fa-solid fa-xmark' aria-hidden='true'></i></button>" +
        "</div>" +
      "</header>" +
      "<div class='planner-artifact-overlay-content'>" +
        (overlay.error ? "<div class='user-dashboard-calendar-status warning'><i class='fa-solid fa-triangle-exclamation' aria-hidden='true'></i><span>" + escapeHtml(overlay.error) + "</span></div>" : "") +
        (pending ? userDashboardEmptyHtml("Loading planner event details.") : "") +
        (artifact ? userDashboardPlannerArtifactOverlayDetailsHtml(artifact) +
        userDashboardPlannerArtifactMeetingDetailsHtml(artifact) +
        (summary ? "<p>" + escapeHtml(summary) + "</p>" : "") : "") +
      "</div>" +
    "</section>" +
  "</div>";
}

function userDashboardPlannerCalendarActionOverlayHtml() {
  const store = userDashboardPlannerStore();
  const overlay = store.calendarActionOverlay || null;
  if (!overlay) {
    return "";
  }
  const pending = overlay.pending === true;
  const result = overlay.result || null;
  const draft = result && result.draft || {};
  const emailDraft = draft.emailDraft || null;
  const slots = result && Array.isArray(result.proposedSlots) ? result.proposedSlots : [];
  const attendeeCount = emailDraft && Array.isArray(emailDraft.to) ? emailDraft.to.length : 0;
  const ccCount = emailDraft && Array.isArray(emailDraft.cc) ? emailDraft.cc.length : 0;
  const recipientCount = attendeeCount + ccCount;
  const metadata = result && result.metadata && typeof result.metadata === "object" ? result.metadata : {};
  const actionMode = String(metadata.actionMode || "update-event");
  const proposalMode = actionMode === "proposal-draft";
  const executed = result && result.status === "executed";
  const sent = overlay.emailSent === true;
  const emailReviewMode = executed && proposalMode;
  const deleteDraftMode = emailReviewMode && overlay.confirmDeleteDraft === true && !sent;
  const cancelEventMode = !emailReviewMode && overlay.step === "cancel-event";
  const selectedRange = userDashboardPlannerCalendarActionSelectedRange(overlay);
  const needsNoteStep = proposalMode || recipientCount > 0;
  const noteStep = needsNoteStep && overlay.step === "note" && !cancelEventMode;
  const proposalSlots = userDashboardPlannerCalendarActionProposalSlots(overlay);
  const note = overlay.message !== undefined
    ? String(overlay.message || "")
    : cancelEventMode
      ? userDashboardPlannerCalendarCancelDefaultMessage(result)
      : userDashboardPlannerCalendarActionDefaultMessage(result, selectedRange, proposalSlots);
  const warnings = result && Array.isArray(result.warnings) ? result.warnings.filter(function(warning) {
    return !/External calendar writes|explicit confirmation|No attendee emails|not the organizer|proposal draft/i.test(String(warning || ""));
  }) : [];
  const customRange = userDashboardPlannerCalendarActionCustomRange(overlay);
  const customDate = userDashboardPlannerCalendarCreateDateValue({ start: customRange.start });
  const customStartTime = userDashboardPlannerCalendarCreateTimeValue(customRange.start || "");
  const customEndTime = userDashboardPlannerCalendarCreateTimeValue(customRange.end || "");
  return "<div class='planner-calendar-action-overlay' data-dashboard-planner-calendar-action-overlay>" +
    "<button class='planner-calendar-action-backdrop' type='button' data-dashboard-planner-calendar-action-close aria-label='Close reschedule options'></button>" +
    "<section class='planner-calendar-action-card' role='dialog' aria-modal='true' aria-label='Review reschedule options' data-dashboard-overlay-card='planner-calendar-action'>" +
      "<header data-dashboard-overlay-drag-handle>" +
        "<div><b>Review reschedule options</b><small>" + escapeHtml(result && result.title || "Planner event") + "</small></div>" +
        "<button class='panel-icon' type='button' data-dashboard-planner-calendar-action-close aria-label='Close reschedule options' data-dashboard-calendar-tooltip='Close' data-dashboard-calendar-tooltip-placement='planner-task-action'><i class='fa-solid fa-xmark' aria-hidden='true'></i></button>" +
      "</header>" +
      (overlay.error ? "<div class='user-dashboard-calendar-status warning'><i class='fa-solid fa-triangle-exclamation' aria-hidden='true'></i><span>" + escapeHtml(overlay.error) + "</span></div>" : "") +
      (pending ? userDashboardEmptyHtml("Finding open calendar slots.") : "") +
      (!pending && result ? "<div class='planner-calendar-action-summary'>" +
        "<span><b>Status</b><small>" + escapeHtml(titleCase(String(overlay.executing ? "updating" : result.status || "draft"))) + "</small></span>" +
        "<span><b>Action</b><small>" + escapeHtml(deleteDraftMode ? "Delete draft" : emailReviewMode ? "Review email" : cancelEventMode ? "Cancel event" : proposalMode ? "Draft proposal" : recipientCount ? "Move and notify guests" : "Move event") + "</small></span>" +
      "</div>" : "") +
      (deleteDraftMode ? userDashboardPlannerCalendarDeleteDraftHtml(overlay) : emailReviewMode ? userDashboardPlannerCalendarActionEmailReviewHtml(overlay) : cancelEventMode ? userDashboardPlannerCalendarCancelEventHtml(overlay, note) : "") +
      (!emailReviewMode && !pending && result && noteStep ? "<div class='planner-calendar-action-selected" + (proposalMode ? " editable" : "") + "'>" +
        "<b>" + escapeHtml(proposalMode ? "Proposed times" : "Selected time") + "</b>" +
        (proposalMode ? userDashboardPlannerCalendarActionProposalSlotsHtml(overlay) : userDashboardPlannerCalendarActionSelectedSlots(overlay).map(function(slot, index) {
          return "<span><em>" + escapeHtml(String(index + 1)) + "</em><small>" + escapeHtml(userDashboardPlannerCalendarActionSlotLabel(slot)) + "</small></span>";
        }).join("")) +
      "</div>" : "") +
      (!emailReviewMode && !cancelEventMode && !pending && slots.length && !noteStep ? "<div class='planner-calendar-action-slots'>" +
        "<b>Open slots</b>" +
        slots.map(function(slot, index) {
          const selected = selectedRange.start === slot.start && selectedRange.end === slot.end;
          return "<button class='planner-calendar-action-slot" + (selected ? " is-selected" : "") + "' type='button' " + (needsNoteStep ? "data-dashboard-planner-calendar-action-slot-select" : "data-dashboard-planner-calendar-action-execute='" + escapeAttr(overlay.artifactId || result.artifactId || "") + "'") + " data-dashboard-calendar-slot-start='" + escapeAttr(slot.start || "") + "' data-dashboard-calendar-slot-end='" + escapeAttr(slot.end || "") + "'" + (overlay.executing ? " disabled" : "") + ">" +
            "<span>" + escapeHtml(String(index + 1)) + "</span>" +
            "<div><b>" + escapeHtml(userDashboardPlannerCalendarActionSlotLabel(slot)) + "</b><small>" + escapeHtml(String(slot.durationMinutes || "") + " min") + "</small></div>" +
          "</button>";
        }).join("") +
        (!overlay.customOpen ? "<button class='planner-calendar-action-custom-toggle' type='button' data-dashboard-planner-calendar-action-custom-toggle" + (overlay.executing ? " disabled" : "") + "><i class='fa-regular fa-clock' aria-hidden='true'></i><span>Propose different time</span></button>" : "") +
      "</div>" : !cancelEventMode && !pending && result && !noteStep ? userDashboardEmptyHtml("No open reschedule slots found.") : "") +
      (!emailReviewMode && !cancelEventMode && !pending && overlay.customOpen ? "<div class='planner-calendar-action-custom planner-calendar-create-form'>" +
        "<div class='planner-calendar-create-time-row'>" +
          "<i class='fa-regular fa-clock' aria-hidden='true'></i>" +
          "<input type='date' data-dashboard-planner-calendar-action-custom-field='date' value='" + escapeAttr(customDate) + "' aria-label='Reschedule date'>" +
          "<input type='time' data-dashboard-planner-calendar-action-custom-field='startTime' value='" + escapeAttr(customStartTime) + "' step='900' aria-label='Reschedule start time'>" +
          "<span aria-hidden='true'>-</span>" +
          "<input type='time' data-dashboard-planner-calendar-action-custom-field='endTime' value='" + escapeAttr(customEndTime) + "' step='900' aria-label='Reschedule end time'>" +
        "</div>" +
        "<div class='planner-calendar-create-actions'>" +
          "<button type='button' data-dashboard-planner-calendar-action-custom-toggle" + (overlay.executing ? " disabled" : "") + ">Cancel</button>" +
          "<button type='button' class='primary-button' data-dashboard-planner-calendar-action-custom-select" + (overlay.executing ? " disabled" : "") + ">Use time</button>" +
        "</div>" +
      "</div>" : "") +
      (!emailReviewMode && !pending && result && noteStep ? "<div class='planner-calendar-action-note'>" +
        "<label><span>" + escapeHtml(proposalMode ? "Proposal draft" : "Attendee note") + "</span><textarea rows='" + escapeAttr(proposalMode ? "7" : "3") + "' data-dashboard-planner-calendar-action-note placeholder='Add a note for the group'>" + escapeHtml(note) + "</textarea></label>" +
      "</div>" : "") +
      (!emailReviewMode && !pending && emailDraft && recipientCount && noteStep ? "<div class='planner-calendar-action-draft'>" +
        "<b>" + escapeHtml(proposalMode ? "Proposal draft" : "Attendee update") + "</b>" +
        "<small>To " + escapeHtml(emailDraft.to.join(", ")) + (ccCount ? " · Cc " + escapeHtml(emailDraft.cc.join(", ")) : "") + "</small>" +
        "<p>" + escapeHtml(emailDraft.subject || "No subject") + "</p>" +
        (proposalMode ? "<small>Creates a Gmail draft only. Nothing is sent.</small>" : "") +
      "</div>" : "") +
      (!pending && result && !emailReviewMode && !cancelEventMode && !noteStep ? "<div class='planner-calendar-action-secondary-actions'>" +
        "<button type='button' class='planner-calendar-action-danger-toggle' data-dashboard-planner-calendar-cancel-event" + (overlay.executing ? " disabled" : "") + "><i class='fa-solid fa-ban' aria-hidden='true'></i><span>Cancel event</span></button>" +
      "</div>" : "") +
      (!pending && result && (noteStep || cancelEventMode) ? "<div class='planner-calendar-create-actions planner-calendar-action-confirm'>" +
        (deleteDraftMode ? "<button type='button' data-dashboard-planner-calendar-delete-cancel" + (overlay.deleting ? " disabled" : "") + ">Keep draft</button>" +
        "<button type='button' class='primary-button' data-dashboard-planner-calendar-draft-delete" + (overlay.deleting ? " disabled" : "") + ">" + escapeHtml(overlay.deleting ? "Deleting..." : "Delete draft") + "</button>" : 
        "<button type='button' data-dashboard-planner-calendar-action-cancel" + (overlay.executing || overlay.sending || overlay.deleting ? " disabled" : "") + ">" + escapeHtml(emailReviewMode ? "Cancel" : "Back") + "</button>" +
        (emailReviewMode && !sent ? "<button type='button' class='primary-button' data-dashboard-planner-calendar-draft-send" + (overlay.sending ? " disabled" : "") + ">" + escapeHtml(overlay.sending ? "Sending..." : "Send email") + "</button>" : "") +
        (cancelEventMode ? "<button type='button' class='primary-button danger' data-dashboard-planner-calendar-cancel-event-confirm='" + escapeAttr(overlay.artifactId || result.artifactId || "") + "'" + (overlay.executing ? " disabled" : "") + ">" + escapeHtml(overlay.executing ? "Cancelling..." : proposalMode ? "Create draft" : "Cancel event") + "</button>" : "") +
        (!cancelEventMode && !executed ? "<button type='button' class='primary-button' data-dashboard-planner-calendar-action-execute='" + escapeAttr(overlay.artifactId || result.artifactId || "") + "'" + (overlay.executing ? " disabled" : "") + ">" + escapeHtml(overlay.executing ? (proposalMode ? "Drafting..." : "Moving...") : proposalMode ? "Create draft" : recipientCount ? "Move & notify" : "Move") + "</button>" : "")) +
      "</div>" : "") +
      (!emailReviewMode && !pending && warnings.length ? "<div class='planner-calendar-action-warnings'>" +
        "<b>Execution notes</b>" +
        warnings.map(function(warning) { return "<span><i class='fa-solid fa-triangle-exclamation' aria-hidden='true'></i>" + escapeHtml(warning) + "</span>"; }).join("") +
      "</div>" : "") +
    "</section>" +
  "</div>";
}

function userDashboardPlannerCalendarActionEmailReviewHtml(overlay) {
  const result = overlay && overlay.result || {};
  const draft = result.draft && result.draft.emailDraft || {};
  const sent = overlay.emailSent === true;
  const body = overlay.emailBody !== undefined ? String(overlay.emailBody || "") : String(draft.body || "");
  return "<div class='planner-calendar-email-review'>" +
    "<div class='planner-calendar-email-field'><b>To</b><span>" + escapeHtml(Array.isArray(draft.to) ? draft.to.join(", ") : "") + "</span></div>" +
    (Array.isArray(draft.cc) && draft.cc.length ? "<div class='planner-calendar-email-field'><b>Cc</b><span>" + escapeHtml(draft.cc.join(", ")) + "</span></div>" : "") +
    "<div class='planner-calendar-email-field'><b>Subject</b><span>" + escapeHtml(draft.subject || "") + "</span></div>" +
    "<label class='planner-calendar-email-body'><b>Body</b><textarea rows='9' data-dashboard-planner-calendar-email-body" + (sent ? " disabled" : "") + ">" + escapeHtml(body) + "</textarea></label>" +
    (sent ? "<small>Email sent.</small>" : "") +
  "</div>";
}

function userDashboardPlannerCalendarCancelEventHtml(overlay, note) {
  const result = overlay && overlay.result || {};
  const metadata = result && result.metadata && typeof result.metadata === "object" ? result.metadata : {};
  const userOwnsEvent = metadata.userOwnsEvent === true || metadata.actionMode === "cancel-event";
  const draft = result.draft && result.draft.emailDraft || {};
  const recipients = Array.isArray(draft.to) ? draft.to : [];
  return "<div class='planner-calendar-cancel-confirm'>" +
    "<div><b>" + escapeHtml(userOwnsEvent ? "Cancel this Google Calendar event" : "Ask the organizer to cancel") + "</b>" +
    "<small>" + escapeHtml(userOwnsEvent
      ? "This removes the event from Google Calendar and can notify attendees."
      : recipients.length ? "This creates a Gmail draft to " + recipients.join(", ") + ". Nothing is sent until you review it." : "This creates a Gmail draft when an organizer can be found.") + "</small></div>" +
    "<label><span>" + escapeHtml(userOwnsEvent ? "Cancellation note" : "Cancellation draft") + "</span><textarea rows='" + escapeAttr(userOwnsEvent ? "3" : "6") + "' data-dashboard-planner-calendar-action-note placeholder='Add a cancellation note'>" + escapeHtml(note || "") + "</textarea></label>" +
  "</div>";
}

function userDashboardPlannerCalendarDeleteDraftHtml(overlay) {
  const result = overlay && overlay.result || {};
  const draft = result.draft && result.draft.emailDraft || {};
  return "<div class='planner-calendar-delete-confirm'>" +
    "<b>Delete this draft?</b>" +
    "<p>Nothing has been sent. Deleting removes the Gmail draft for " + escapeHtml(draft.subject || "this proposal") + " and closes this review.</p>" +
  "</div>";
}

function userDashboardPlannerCalendarCreateOverlayHtml() {
  const store = userDashboardPlannerStore();
  const overlay = store.calendarCreateOverlay || null;
  if (!overlay) {
    return "";
  }
  const accounts = userDashboardConnectorAccounts("google-calendar").filter(function(account) {
    return account && account.status === "connected";
  });
  const itemType = overlay.itemType || "event";
  const dateValue = userDashboardPlannerCalendarCreateDateValue(overlay);
  const startTimeValue = userDashboardPlannerCalendarCreateTimeValue(overlay.start || "");
  const endTimeValue = userDashboardPlannerCalendarCreateTimeValue(overlay.end || "");
  const repeatValue = overlay.repeat || "none";
  const conferenceOptions = userDashboardPlannerCalendarConferenceOptions();
  const showConferenceOptions = itemType !== "vacation" && conferenceOptions.length > 0;
  const inviteeEmails = userDashboardPlannerCalendarInviteeEmails();
  const inviteesValue = userDashboardPlannerCalendarInviteesValue(overlay);
  const overlaySide = overlay.overlaySide === "left" ? "left" : "right";
  return "<div class='planner-calendar-action-overlay planner-calendar-create-overlay overlay-" + escapeAttr(overlaySide) + "' data-dashboard-planner-calendar-create-overlay>" +
    "<button class='planner-calendar-action-backdrop' type='button' data-dashboard-planner-calendar-create-close aria-label='Close create event'></button>" +
    "<section class='planner-calendar-action-card planner-calendar-create-card' role='dialog' aria-modal='true' aria-label='Create calendar event' data-dashboard-overlay-card='planner-calendar-create'>" +
      "<header data-dashboard-overlay-drag-handle><div><b>Create calendar item</b><small>" + escapeHtml(userDashboardPlannerCalendarCreateRangeLabel(overlay)) + "</small></div>" +
        "<button class='panel-icon' type='button' data-dashboard-planner-calendar-create-close aria-label='Close create event' data-dashboard-calendar-tooltip='Close' data-dashboard-calendar-tooltip-placement='planner-task-action'><i class='fa-solid fa-xmark' aria-hidden='true'></i></button>" +
      "</header>" +
      (overlay.error ? "<div class='user-dashboard-calendar-status warning'><i class='fa-solid fa-triangle-exclamation' aria-hidden='true'></i><span>" + escapeHtml(overlay.error) + "</span></div>" : "") +
      "<div class='planner-calendar-create-form'>" +
        "<input class='planner-calendar-create-title' data-dashboard-planner-calendar-create-field='title' value='" + escapeAttr(overlay.title || "") + "' placeholder='Add title' aria-label='Event title'>" +
        "<div class='planner-calendar-create-tabs' role='tablist' aria-label='Calendar item type'>" +
          userDashboardPlannerCalendarCreateTypeButton("event", "Event", itemType) +
          userDashboardPlannerCalendarCreateTypeButton("appointment", "Appointment", itemType) +
          userDashboardPlannerCalendarCreateTypeButton("vacation", "Out of office", itemType) +
        "</div>" +
        "<div class='planner-calendar-create-time-row'>" +
          "<i class='fa-regular fa-clock' aria-hidden='true'></i>" +
          "<input type='date' data-dashboard-planner-calendar-create-field='date' value='" + escapeAttr(dateValue) + "' aria-label='Event date'>" +
          "<input type='time' data-dashboard-planner-calendar-create-field='startTime' value='" + escapeAttr(startTimeValue) + "' step='900' aria-label='Start time'>" +
          "<span aria-hidden='true'>-</span>" +
          "<input type='time' data-dashboard-planner-calendar-create-field='endTime' value='" + escapeAttr(endTimeValue) + "' step='900' aria-label='End time'>" +
        "</div>" +
        "<div class='planner-calendar-create-options-row'>" +
          "<label class='planner-calendar-create-check'><input type='checkbox' data-dashboard-planner-calendar-create-field='allDay'" + (overlay.allDay ? " checked" : "") + "><span>All day</span></label>" +
          "<span class='planner-calendar-create-timezone'>Time zone</span>" +
        "</div>" +
        "<div class='planner-calendar-create-repeat-row'>" +
          "<i class='fa-solid fa-repeat' aria-hidden='true'></i>" +
          "<select data-dashboard-planner-calendar-create-field='repeat' aria-label='Repeat'>" +
            userDashboardPlannerCalendarCreateRepeatOptionsHtml(overlay, repeatValue) +
          "</select>" +
        "</div>" +
        (repeatValue === "custom" ? userDashboardPlannerCalendarCreateCustomRecurrenceHtml(overlay) : "") +
        (showConferenceOptions ? "<div class='planner-calendar-create-repeat-row'>" +
          "<i class='fa-solid fa-video' aria-hidden='true'></i>" +
          "<select data-dashboard-planner-calendar-create-field='conferenceSelection' aria-label='Video conferencing'>" +
            userDashboardPlannerCalendarConferenceOptionsHtml(conferenceOptions, overlay) +
          "</select>" +
        "</div>" : "") +
        "<div class='planner-calendar-create-grid'>" +
          "<label><span>Account</span><select data-dashboard-planner-calendar-create-field='accountId'>" +
            accounts.map(function(account) {
              return userDashboardOptionHtml(account.id || "", account.accountEmail || account.label || "Google Calendar", overlay.accountId || "");
            }).join("") +
          "</select></label>" +
          "<label><span>Visibility</span><select data-dashboard-planner-calendar-create-field='visibility'>" +
            userDashboardOptionHtml("default", "Default", overlay.visibility || "default") +
            userDashboardOptionHtml("public", "Public", overlay.visibility || "default") +
            userDashboardOptionHtml("private", "Private", overlay.visibility || "default") +
          "</select></label>" +
        "</div>" +
        "<label><span>Invitees</span><input data-dashboard-planner-calendar-create-field='invitees' list='planner-calendar-create-invitees' value='" + escapeAttr(inviteesValue) + "' placeholder='Add email addresses'></label>" +
        (inviteeEmails.length ? "<datalist id='planner-calendar-create-invitees'>" + inviteeEmails.map(function(email) {
          return "<option value='" + escapeAttr(email) + "'></option>";
        }).join("") + "</datalist>" : "") +
        "<label><span>Location</span><input data-dashboard-planner-calendar-create-field='location' value='" + escapeAttr(overlay.location || "") + "' placeholder='Add location'></label>" +
        "<label><span>Description</span><textarea data-dashboard-planner-calendar-create-field='description' rows='3' placeholder='Add description'>" + escapeHtml(overlay.description || "") + "</textarea></label>" +
        "<div class='planner-calendar-create-actions'>" +
          "<button type='button' data-dashboard-planner-calendar-create-close>Cancel</button>" +
          "<button type='button' class='primary-button' data-dashboard-planner-calendar-create-save" + (overlay.saving ? " disabled" : "") + ">" + escapeHtml(overlay.saving ? "Saving..." : "Save") + "</button>" +
        "</div>" +
      "</div>" +
    "</section>" +
  "</div>";
}

function userDashboardPlannerCalendarCreateTypeButton(value, label, current) {
  const active = value === current;
  return "<button type='button' class='" + (active ? "active" : "") + "' data-dashboard-planner-calendar-create-type='" + escapeAttr(value) + "' aria-pressed='" + (active ? "true" : "false") + "'>" + escapeHtml(label) + "</button>";
}

function userDashboardPlannerCalendarConferenceOptions() {
  const registry = [
    { provider: "google-meet", label: "Google Meet" },
    { provider: "zoom", label: "Zoom" }
  ];
  return registry.flatMap(function(item) {
    return userDashboardConnectorAccounts(item.provider).map(function(account) {
      return {
        provider: item.provider,
        accountId: account.id || "",
        label: item.label,
        accountLabel: account.accountEmail || account.label || account.name || ""
      };
    }).filter(function(option) {
      return Boolean(option.accountId);
    });
  });
}

function userDashboardPlannerCalendarConferenceOptionsHtml(options, overlay) {
  const current = userDashboardPlannerCalendarConferenceSelectionValue(overlay);
  return "<option value='none'" + (current === "none" ? " selected" : "") + ">No video conferencing</option>" +
    options.map(function(option) {
      const value = option.provider + "|" + option.accountId;
      const label = option.accountLabel ? option.label + " - " + option.accountLabel : option.label;
      return "<option value='" + escapeAttr(value) + "'" + (current === value ? " selected" : "") + ">" + escapeHtml(label) + "</option>";
    }).join("");
}

function userDashboardPlannerCalendarConferenceSelectionValue(overlay) {
  const provider = overlay && overlay.conferenceProvider ? String(overlay.conferenceProvider) : "none";
  if (!provider || provider === "none") {
    return "none";
  }
  return provider + "|" + String(overlay.conferenceAccountId || "");
}

function userDashboardPlannerCalendarInviteeEmails() {
  const seen = {};
  return userDashboardConnectorAccounts("gmail").map(function(account) {
    return String(account.accountEmail || account.email || account.label || "").trim();
  }).filter(function(email) {
    const key = email.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || seen[key]) {
      return false;
    }
    seen[key] = true;
    return true;
  });
}

function userDashboardPlannerCalendarInviteesValue(overlay) {
  if (Array.isArray(overlay && overlay.invitees)) {
    return overlay.invitees.join(", ");
  }
  return String(overlay && overlay.invitees || "");
}

function userDashboardPlannerCalendarParseInvitees(value) {
  const seen = {};
  return String(value || "").split(/[,\\n;]/).map(function(email) {
    return email.trim();
  }).filter(function(email) {
    const key = email.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || seen[key]) {
      return false;
    }
    seen[key] = true;
    return true;
  });
}

function userDashboardPlannerCalendarCreateRepeatOptionsHtml(overlay, current) {
  const start = userDashboardCalendarDateFromValue(userDashboardPlannerCalendarCreateDateValue(overlay));
  const weekdayName = start.toLocaleDateString([], { weekday: "long" });
  const monthDay = start.toLocaleDateString([], { month: "short", day: "numeric" });
  const nth = userDashboardPlannerCalendarCreateWeekOfMonth(start);
  return [
    { value: "none", label: "Does not repeat" },
    { value: "daily", label: "Daily" },
    { value: "weekly", label: "Weekly on " + weekdayName },
    { value: "monthly-nth", label: "Monthly on the " + userDashboardOrdinalWord(nth) + " " + weekdayName },
    { value: "monthly-last", label: "Monthly on the last " + weekdayName },
    { value: "yearly", label: "Annually on " + monthDay },
    { value: "weekdays", label: "Every weekday (Monday to Friday)" },
    { value: "custom", label: "Custom..." }
  ].map(function(option) {
    return userDashboardOptionHtml(option.value, option.label, current);
  }).join("");
}

function userDashboardPlannerCalendarCreateCustomRecurrenceHtml(overlay) {
  const custom = userDashboardPlannerCalendarCreateCustomRecurrence(overlay);
  const weekdays = custom.weekdays;
  const unit = custom.unit || "week";
  const endMode = custom.endMode || "never";
  return "<div class='planner-calendar-create-custom-recurrence'>" +
    "<b>Custom recurrence</b>" +
    "<div class='planner-calendar-create-custom-row'>" +
      "<span>Repeat every</span>" +
      "<input type='number' min='1' max='99' data-dashboard-planner-calendar-create-field='customInterval' value='" + escapeAttr(String(custom.interval || 1)) + "' aria-label='Repeat interval'>" +
      "<select data-dashboard-planner-calendar-create-field='customUnit' aria-label='Repeat unit'>" +
        userDashboardOptionHtml("day", "day", unit) +
        userDashboardOptionHtml("week", "week", unit) +
        userDashboardOptionHtml("month", "month", unit) +
        userDashboardOptionHtml("year", "year", unit) +
      "</select>" +
    "</div>" +
    (unit === "week" ? "<div class='planner-calendar-create-custom-weekdays'><span>Repeat on</span><div>" +
      USER_DASHBOARD_RRULE_WEEKDAYS.map(function(day, index) {
        const active = weekdays.indexOf(day) >= 0;
        return "<button type='button' class='" + (active ? "active" : "") + "' data-dashboard-planner-calendar-create-weekday='" + escapeAttr(day) + "' aria-pressed='" + (active ? "true" : "false") + "'>" + escapeHtml(USER_DASHBOARD_RRULE_WEEKDAY_LABELS[index]) + "</button>";
      }).join("") +
    "</div></div>" : "") +
    "<div class='planner-calendar-create-custom-ends'>" +
      "<span>Ends</span>" +
      "<label><input type='radio' name='planner-calendar-create-custom-end' data-dashboard-planner-calendar-create-field='customEndMode' value='never'" + (endMode === "never" ? " checked" : "") + "><span>Never</span></label>" +
      "<label><input type='radio' name='planner-calendar-create-custom-end' data-dashboard-planner-calendar-create-field='customEndMode' value='on'" + (endMode === "on" ? " checked" : "") + "><span>On</span><input type='date' data-dashboard-planner-calendar-create-field='customEndDate' value='" + escapeAttr(custom.endDate || "") + "'" + (endMode === "on" ? "" : " disabled") + "></label>" +
      "<label><input type='radio' name='planner-calendar-create-custom-end' data-dashboard-planner-calendar-create-field='customEndMode' value='after'" + (endMode === "after" ? " checked" : "") + "><span>After</span><input type='number' min='1' max='999' data-dashboard-planner-calendar-create-field='customCount' value='" + escapeAttr(String(custom.count || 13)) + "'" + (endMode === "after" ? "" : " disabled") + "><small>occurrences</small></label>" +
    "</div>" +
  "</div>";
}

function userDashboardPlannerCalendarCreateRangeLabel(overlay) {
  const start = overlay && overlay.start ? new Date(overlay.start) : null;
  const end = overlay && overlay.end ? new Date(overlay.end) : null;
  if (!start || !end || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return "";
  }
  return start.toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" }) + " · " +
    start.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + "-" +
    end.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function userDashboardPlannerCalendarCreateWeekOfMonth(date) {
  return Math.max(1, Math.ceil(date.getDate() / 7));
}

function userDashboardOrdinalWord(value) {
  return ["first", "second", "third", "fourth", "fifth"][Math.max(0, Math.min(4, Number(value || 1) - 1))] || "first";
}

function userDashboardPlannerCalendarActionSlotLabel(slot) {
  const start = slot && slot.start ? new Date(slot.start) : null;
  const end = slot && slot.end ? new Date(slot.end) : null;
  if (!start || Number.isNaN(start.getTime())) {
    return "Open slot";
  }
  const date = start.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
  const startTime = start.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const endTime = end && !Number.isNaN(end.getTime()) ? end.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
  return [date, [startTime, endTime].filter(Boolean).join("-")].filter(Boolean).join(" · ");
}

function userDashboardPlannerCalendarActionCustomRange(overlay) {
  const result = overlay && overlay.result || {};
  const slots = Array.isArray(result.proposedSlots) ? result.proposedSlots : [];
  const slot = slots[0] || {};
  let start = String(overlay && overlay.customStart || "");
  let end = String(overlay && overlay.customEnd || "");
  if (!start && slot.start) {
    start = userDashboardDateTimeLocalValue(slot.start);
  }
  if (!end && slot.end) {
    end = userDashboardDateTimeLocalValue(slot.end);
  }
  if (!start) {
    start = userDashboardDateTimeLocalValue(new Date().toISOString());
  }
  if (!end || new Date(end).getTime() <= new Date(start).getTime()) {
    end = userDashboardPlannerCalendarCreateDateTimeValue(
      userDashboardPlannerCalendarCreateDateValue({ start }),
      userDashboardPlannerCalendarCreateDefaultEndTime(userDashboardPlannerCalendarCreateTimeValue(start) || "09:00")
    );
  }
  return { start, end };
}

function userDashboardPlannerCalendarActionSelectedRange(overlay) {
  const result = overlay && overlay.result || {};
  const slots = Array.isArray(result.proposedSlots) ? result.proposedSlots : [];
  const slot = slots[0] || {};
  return {
    start: String(overlay && overlay.selectedSlotStart || slot.start || ""),
    end: String(overlay && overlay.selectedSlotEnd || slot.end || "")
  };
}

function userDashboardPlannerCalendarActionSelectedSlots(overlay) {
  const result = overlay && overlay.result || {};
  const slots = Array.isArray(result.proposedSlots) ? result.proposedSlots : [];
  const selected = userDashboardPlannerCalendarActionSelectedRange(overlay);
  const ordered = [];
  const seen = {};
  function add(slot) {
    if (!slot || !slot.start || !slot.end) {
      return;
    }
    const key = String(slot.start) + "|" + String(slot.end);
    if (seen[key]) {
      return;
    }
    seen[key] = true;
    ordered.push(slot);
  }
  add({
    start: selected.start,
    end: selected.end,
    durationMinutes: Math.max(1, Math.round((new Date(selected.end).getTime() - new Date(selected.start).getTime()) / 60000)) || 60
  });
  slots.forEach(add);
  return ordered.slice(0, 3);
}

function userDashboardPlannerCalendarActionProposalSlots(overlay) {
  if (overlay && Array.isArray(overlay.proposalSlots) && overlay.proposalSlots.length) {
    return overlay.proposalSlots.filter(function(slot) {
      return slot && slot.start && slot.end;
    }).slice(0, 3);
  }
  return userDashboardPlannerCalendarActionSelectedSlots(overlay);
}

function userDashboardPlannerCalendarActionProposalSlotsHtml(overlay) {
  return userDashboardPlannerCalendarActionProposalSlots(overlay).map(function(slot, index) {
    const conflict = userDashboardPlannerCalendarActionSlotConflict(slot, overlay && overlay.artifactId || "");
    return "<div class='planner-calendar-action-proposal-row" + (conflict ? " has-conflict" : "") + "'>" +
      "<em>" + escapeHtml(String(index + 1)) + "</em>" +
      "<input type='date' data-dashboard-planner-calendar-action-proposal-field='date' data-dashboard-planner-calendar-action-proposal-index='" + escapeAttr(String(index)) + "' value='" + escapeAttr(userDashboardPlannerCalendarCreateDateValue({ start: userDashboardDateTimeLocalValue(slot.start) })) + "' aria-label='Proposal " + escapeAttr(String(index + 1)) + " date'>" +
      "<input type='time' data-dashboard-planner-calendar-action-proposal-field='startTime' data-dashboard-planner-calendar-action-proposal-index='" + escapeAttr(String(index)) + "' value='" + escapeAttr(userDashboardPlannerCalendarCreateTimeValue(userDashboardDateTimeLocalValue(slot.start))) + "' step='900' aria-label='Proposal " + escapeAttr(String(index + 1)) + " start time'>" +
      "<span aria-hidden='true'>-</span>" +
      "<input type='time' data-dashboard-planner-calendar-action-proposal-field='endTime' data-dashboard-planner-calendar-action-proposal-index='" + escapeAttr(String(index)) + "' value='" + escapeAttr(userDashboardPlannerCalendarCreateTimeValue(userDashboardDateTimeLocalValue(slot.end))) + "' step='900' aria-label='Proposal " + escapeAttr(String(index + 1)) + " end time'>" +
      (conflict ? "<i class='fa-solid fa-circle-info' aria-hidden='true' data-dashboard-calendar-tooltip='" + escapeAttr(conflict) + "' data-dashboard-calendar-tooltip-placement='planner-task-action'></i>" : "<span></span>") +
    "</div>";
  }).join("");
}

function userDashboardPlannerCalendarActionSlotConflict(slot, currentArtifactId) {
  const start = new Date(slot && slot.start || "").getTime();
  const end = new Date(slot && slot.end || "").getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return "Invalid proposed time.";
  }
  const store = userDashboardPlannerStore();
  const artifacts = []
    .concat(Array.isArray(store.meetings) ? store.meetings : [])
    .concat(Array.isArray(store.timeOff) ? store.timeOff : []);
  const conflict = artifacts.find(function(artifact) {
    if (!artifact || artifact.id === currentArtifactId) {
      return false;
    }
    const sourceData = artifact.sourceData || {};
    const artifactStart = new Date(sourceData.startTime || artifact.receivedAt || "").getTime();
    const artifactEnd = new Date(sourceData.endTime || sourceData.startTime || artifact.receivedAt || "").getTime();
    return Number.isFinite(artifactStart) && Number.isFinite(artifactEnd) && artifactEnd > start && artifactStart < end;
  });
  if (!conflict) {
    return "";
  }
  return "Conflicts with " + (conflict.title || "another event") + " · " + userDashboardPlannerScheduleDateLabel(conflict);
}

function userDashboardPlannerCalendarActionNeedsNote(overlay) {
  const result = overlay && overlay.result || {};
  const draft = result && result.draft || {};
  const emailDraft = draft.emailDraft || null;
  const to = emailDraft && Array.isArray(emailDraft.to) ? emailDraft.to.length : 0;
  const cc = emailDraft && Array.isArray(emailDraft.cc) ? emailDraft.cc.length : 0;
  const metadata = result && result.metadata && typeof result.metadata === "object" ? result.metadata : {};
  return String(metadata.actionMode || "update-event") === "proposal-draft" || (to + cc) > 0;
}

function userDashboardPlannerCalendarActionDefaultMessage(result, selectedRange, proposalSlots) {
  const metadata = result && result.metadata && typeof result.metadata === "object" ? result.metadata : {};
  const proposalMode = String(metadata.actionMode || "") === "proposal-draft";
  const slots = [];
  const seen = {};
  function addSlot(slot) {
    if (!slot || !slot.start || !slot.end) {
      return;
    }
    const key = String(slot.start) + "|" + String(slot.end);
    if (seen[key]) {
      return;
    }
    seen[key] = true;
    slots.push(slot);
  }
  addSlot(selectedRange);
  (Array.isArray(proposalSlots) && proposalSlots.length ? proposalSlots : Array.isArray(result && result.proposedSlots) ? result.proposedSlots : []).forEach(addSlot);
  if (proposalMode) {
    return [
      "I have a schedule conflict. Could we move this meeting to one of these open times?",
      "",
      "Open options:",
      slots.slice(0, 3).map(function(slot, index) {
        return String(index + 1) + ". " + userDashboardPlannerCalendarActionSlotLabel(slot);
      }).join("\\n")
    ].filter(function(line) { return line !== undefined; }).join("\\n");
  }
  const selected = slots[0];
  return selected && selected.start && selected.end
    ? "I moved this meeting to " + userDashboardPlannerCalendarActionSlotLabel(selected) + "."
    : "I moved this meeting to a new time.";
}

function userDashboardPlannerCalendarCancelDefaultMessage(result) {
  const title = result && result.title ? String(result.title) : "this meeting";
  const metadata = result && result.metadata && typeof result.metadata === "object" ? result.metadata : {};
  return metadata.userOwnsEvent === true
    ? "I need to cancel " + title + "."
    : "I have a schedule conflict and need to cancel " + title + ".";
}

function userDashboardDateTimeLocalValue(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) {
    return "";
  }
  const pad = function(number) {
    return String(number).padStart(2, "0");
  };
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate())
  ].join("-") + "T" + [pad(date.getHours()), pad(date.getMinutes())].join(":");
}

function userDashboardIsoFromDateTimeLocal(value) {
  if (!value) {
    return "";
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function userDashboardPlannerArtifactTitleHtml(artifact, pending, dateLabel, link) {
  const title = pending ? "Loading event..." : artifact && artifact.title || "Planner event";
  const source = dateLabel || (artifact ? userDashboardPlannerSourceLabel(artifact) : "Planner");
  const iconClass = link ? "fa-solid fa-arrow-up-right-from-square" : artifact ? userDashboardPlannerSourceIcon(artifact.source) : "fa-regular fa-calendar";
  const text = "<span><b>" + escapeHtml(title) + "</b><small>" + escapeHtml(source) + "</small></span>";
  if (link) {
    return "<div class='planner-artifact-title-link'>" +
      "<a class='planner-artifact-title-icon-link' href='" + escapeAttr(link) + "' target='_blank' rel='noopener noreferrer' aria-label='Open source event' data-dashboard-calendar-tooltip='Open source event' data-dashboard-calendar-tooltip-placement='planner-task-action'><i class='" + escapeAttr(iconClass) + "' aria-hidden='true'></i></a>" +
      text +
    "</div>";
  }
  return "<div class='planner-artifact-title-link'><span class='planner-artifact-title-icon'><i class='" + escapeAttr(iconClass) + "' aria-hidden='true'></i></span>" + text + "</div>";
}

function userDashboardPlannerArtifactOverlaySummary(artifact) {
  const assessment = artifact && artifact.assessment || {};
  const summary = String(assessment.summary || artifact && artifact.bodyPreview || "").trim();
  if (!summary) {
    return "";
  }
  const title = String(artifact && artifact.title || "").trim().toLowerCase().replace(/\s+/g, " ");
  const normalized = summary.toLowerCase().replace(/^calendar\s+(meeting|event):\s*/, "").trim().replace(/\s+/g, " ");
  if (title && normalized === title) {
    return "";
  }
  return summary;
}

function userDashboardPlannerArtifactOverlayDetailsHtml(artifact) {
  const sourceData = artifact && artifact.sourceData || {};
  const attendees = Array.isArray(sourceData.attendeeEmails) ? sourceData.attendeeEmails.filter(Boolean) : [];
  const account = userDashboardPlannerAccountLabel(artifact);
  const calendar = sourceData.calendarSummary || sourceData.calendarId || "";
  const organizer = artifact.sender || sourceData.organizerText || sourceData.organizerEmail || "";
  const rows = [
    sourceData.location ? ["fa-solid fa-location-dot", sourceData.location, "", ""] : null,
    attendees.length ? ["fa-solid fa-users", attendees.length + " guest" + (attendees.length === 1 ? "" : "s"), attendees.slice(0, 3).join(", ") + (attendees.length > 3 ? " +" + String(attendees.length - 3) : ""), ""] : null,
    organizer ? ["fa-regular fa-envelope", organizer, "Organizer", "organizer"] : null,
    calendar || account ? ["fa-regular fa-calendar", calendar || account, calendar && account ? account : "", ""] : null,
    ["fa-solid fa-database", userDashboardPlannerSourceLabel(artifact), account && !(calendar || organizer) ? account : "", ""]
  ].filter(Boolean);
  return "<div class='planner-artifact-overlay-details'>" + rows.map(function(row) {
    return "<div class='planner-artifact-detail-row " + escapeAttr(row[3] || "") + "'>" +
      "<span><i class='" + escapeAttr(row[0]) + "' aria-hidden='true'></i></span>" +
      "<div><b>" + escapeHtml(row[1]) + "</b>" + (row[2] ? "<small>" + escapeHtml(row[2]) + "</small>" : "") + "</div>" +
    "</div>";
  }).join("") +
    "<div class='planner-artifact-detail-row planner-artifact-classification-row'>" +
      "<span><i class='fa-solid fa-layer-group' aria-hidden='true'></i></span>" +
      "<div>" + userDashboardPlannerArtifactClassificationControlHtml(artifact) + "<small>Classification" + escapeHtml(plannerPriorityLabel((artifact.assessment || {}).priority || artifact.priority) ? " · " + plannerPriorityLabel((artifact.assessment || {}).priority || artifact.priority) : "") + "</small></div>" +
    "</div>" +
  "</div>";
}

function userDashboardPlannerArtifactMeetingDetailsHtml(artifact) {
  const sourceData = artifact && artifact.sourceData || {};
  const description = userDashboardPlannerArtifactDescriptionText(artifact);
  const links = userDashboardPlannerArtifactConferenceLinks(sourceData);
  if (!description && !links.length) {
    return "";
  }
  return "<div class='planner-artifact-meeting-details'>" +
    (links.length ? "<section class='planner-artifact-video-details'><b>Video</b>" +
      links.map(function(link) {
        const label = link.label || link.href || "Join meeting";
        const code = [link.pin, link.accessCode, link.passcode, link.password, link.meetingCode].filter(Boolean).join(" · ");
        return "<a href='" + escapeAttr(link.href || "#") + "' target='_blank' rel='noopener noreferrer'><i class='fa-solid fa-video' aria-hidden='true'></i><span>" + escapeHtml(label) + (code ? "<small>" + escapeHtml(code) + "</small>" : "") + "</span><i class='fa-solid fa-arrow-up-right-from-square' aria-hidden='true'></i></a>";
      }).join("") +
    "</section>" : "") +
    (description ? "<section class='planner-artifact-description'><b>Meeting details</b><p>" + userDashboardPlannerLinkifyDescription(description) + "</p></section>" : "") +
  "</div>";
}

function userDashboardPlannerArtifactDescriptionText(artifact) {
  const sourceData = artifact && artifact.sourceData || {};
  const raw = typeof sourceData.description === "string" && sourceData.description.trim()
    ? sourceData.description
    : typeof artifact.bodyPreview === "string" ? artifact.bodyPreview : "";
  return userDashboardCalendarDescriptionToText(raw).trim();
}

function userDashboardCalendarDescriptionToText(value) {
  let text = String(value || "");
  if (!text) {
    return "";
  }
  text = text
    .replace(/<br\\s*\\/?>/gi, "\\n")
    .replace(/<\\/p\\s*>/gi, "\\n\\n")
    .replace(/<\\/li\\s*>/gi, "\\n")
    .replace(/<li(?:\\s[^>]*)?>/gi, "- ")
    .replace(/<[^>]+>/g, "");
  if (typeof document !== "undefined" && document.createElement) {
    const textarea = document.createElement("textarea");
    textarea.innerHTML = text;
    text = textarea.value;
  } else {
    text = text
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, "\\\"")
      .replace(/&#39;/g, "'");
  }
  return text.replace(/\\r\\n/g, "\\n").replace(/\\n{3,}/g, "\\n\\n");
}

function userDashboardPlannerArtifactConferenceLinks(sourceData) {
  const links = [];
  const seen = {};
  function add(value) {
    if (!value || !value.href) {
      return;
    }
    const href = userDashboardPlannerSafeConferenceHref(value.href);
    if (!href || seen[href]) {
      return;
    }
    seen[href] = true;
    links.push(Object.assign({}, value, { href: href }));
  }
  add({ href: sourceData && sourceData.hangoutLink, label: "Google Meet" });
  const conferenceData = sourceData && sourceData.conferenceData || {};
  const entryPoints = Array.isArray(sourceData && sourceData.conferenceEntryPoints) ? sourceData.conferenceEntryPoints
    : Array.isArray(conferenceData.entryPoints) ? conferenceData.entryPoints : [];
  entryPoints.forEach(function(entry) {
    if (!entry || !entry.uri) {
      return;
    }
    const type = String(entry.entryPointType || "").toLowerCase();
    add({
      href: entry.uri,
      label: entry.label || (type === "phone" ? "Dial in" : type === "video" ? "Join video" : "Conference"),
      pin: entry.pin,
      accessCode: entry.accessCode,
      passcode: entry.passcode,
      password: entry.password,
      meetingCode: entry.meetingCode
    });
  });
  userDashboardPlannerDescriptionLinks(sourceData && sourceData.description).forEach(function(href) {
    add({ href: href, label: href });
  });
  return links;
}

function userDashboardPlannerDescriptionLinks(description) {
  const matches = String(description || "").match(/https?:\\/\\/[^\\s<>"')]+/g) || [];
  return matches.filter(function(href) {
    return /(?:meet\\.google\\.com|zoom\\.us|teams\\.microsoft\\.com|webex\\.com|gotomeeting\\.com|whereby\\.com)/i.test(href);
  });
}

function userDashboardPlannerLinkifyDescription(description) {
  const text = String(description || "");
  const pattern = /https?:\\/\\/[^\\s<>"']+/gi;
  let cursor = 0;
  let html = "";
  let match;
  while ((match = pattern.exec(text)) !== null) {
    const raw = match[0] || "";
    const href = raw.replace(/[.,;:!?]+$/g, "");
    const suffix = raw.slice(href.length);
    html += escapeHtml(text.slice(cursor, match.index));
    if (/^https?:\\/\\//i.test(href)) {
      html += "<a href='" + escapeAttr(href) + "' target='_blank' rel='noopener noreferrer'>" + escapeHtml(href) + "</a>" + escapeHtml(suffix);
    } else {
      html += escapeHtml(raw);
    }
    cursor = match.index + raw.length;
  }
  return html + escapeHtml(text.slice(cursor));
}

function userDashboardPlannerSafeConferenceHref(value) {
  const href = String(value || "").trim();
  if (/^https?:\\/\\//i.test(href) || /^tel:/i.test(href)) {
    return href;
  }
  return "";
}

function userDashboardPlannerArtifactSourceMetadataHtml(artifact) {
  if (!artifact || artifact.source !== "slack") {
    return "";
  }
  const sourceData = artifact.sourceData || {};
  const threadReplies = Array.isArray(sourceData.threadReplies) ? sourceData.threadReplies : [];
  const reactions = Array.isArray(sourceData.reactions) ? sourceData.reactions : [];
  const rows = [
    sourceData.channelName ? ["Channel", "#" + sourceData.channelName] : null,
    sourceData.channelId ? ["Channel ID", sourceData.channelId] : null,
    sourceData.user ? ["Slack user", sourceData.user] : null,
    sourceData.handle ? ["Handle", "@" + sourceData.handle] : null,
    sourceData.realName || sourceData.displayName ? ["Name", sourceData.realName || sourceData.displayName] : null,
    sourceData.email ? ["Email", sourceData.email] : null,
    sourceData.ts ? ["Message ts", sourceData.ts] : null,
    sourceData.threadTs ? ["Thread", sourceData.threadTs] : null,
    typeof sourceData.replyCount === "number" ? ["Replies", String(sourceData.replyCount)] : null,
    reactions.length ? ["Reactions", reactions.map(function(reaction) {
      return String(reaction.name || "reaction") + (reaction.count ? " " + String(reaction.count) : "");
    }).join(", ")] : null
  ].filter(Boolean);
  if (!rows.length && !threadReplies.length) {
    return "";
  }
  return "<div class='planner-artifact-source-metadata'>" +
    rows.map(function(row) {
      return "<span><b>" + escapeHtml(row[0]) + "</b><small>" + escapeHtml(row[1]) + "</small></span>";
    }).join("") +
    (threadReplies.length ? "<div class='planner-artifact-thread'><b>Thread replies</b>" + threadReplies.slice(0, 3).map(function(reply) {
      return "<small>" + escapeHtml((reply.sender || "Slack") + ": " + (reply.text || "")) + "</small>";
    }).join("") + "</div>" : "") +
  "</div>";
}

function userDashboardPlannerArtifactHeaderActionsHtml(artifact) {
  if (!artifact || artifact.source !== "google-calendar" || !artifact.id) {
    return "";
  }
  const classification = userDashboardPlannerArtifactClassification(artifact);
  if (classification === "vacation" || classification === "discard") {
    return "";
  }
  return "<button class='panel-icon' type='button' data-dashboard-planner-calendar-action='" + escapeAttr(artifact.id || "") + "' aria-label='Review reschedule options' data-dashboard-calendar-tooltip='Review reschedule options' data-dashboard-calendar-tooltip-placement='planner-task-action'><i class='fa-solid fa-calendar-plus' aria-hidden='true'></i></button>" +
    "<button class='panel-icon danger' type='button' data-dashboard-planner-calendar-cancel-action='" + escapeAttr(artifact.id || "") + "' aria-label='Cancel event' data-dashboard-calendar-tooltip='Cancel event' data-dashboard-calendar-tooltip-placement='planner-task-action'><i class='fa-solid fa-ban' aria-hidden='true'></i></button>";
}

function userDashboardPlannerArtifactClassificationControlHtml(artifact) {
  const id = artifact && artifact.id ? artifact.id : "";
  const classification = userDashboardPlannerArtifactClassification(artifact);
  const hasManualClassification = artifact && artifact.override && artifact.override.classificationSource === "manual";
  return "<div class='planner-artifact-classification-control'>" +
    userDashboardPlannerArtifactClassificationSelectorHtml(id, classification) +
    (hasManualClassification ? "<button class='panel-icon' type='button' data-dashboard-planner-reassess-artifact='" + escapeAttr(id) + "' aria-label='Rerun assessment' title='Rerun assessment'><i class='fa-solid fa-rotate' aria-hidden='true'></i></button>" : "") +
  "</div>";
}

function userDashboardPlannerArtifactActionsHtml(artifact, link) {
  const id = artifact && artifact.id ? artifact.id : "";
  const classification = userDashboardPlannerArtifactClassification(artifact);
  const hasManualClassification = artifact && artifact.override && artifact.override.classificationSource === "manual";
  return "<div class='planner-artifact-actions'>" +
    (link ? "<a class='panel-icon' href='" + escapeAttr(link) + "' target='_blank' rel='noopener noreferrer' aria-label='Open source' title='Open source'><i class='fa-solid fa-arrow-up-right-from-square' aria-hidden='true'></i></a>" : "") +
    userDashboardPlannerArtifactClassificationSelectorHtml(id, classification) +
    (hasManualClassification ? "<button class='panel-icon' type='button' data-dashboard-planner-reassess-artifact='" + escapeAttr(id) + "' aria-label='Rerun assessment' title='Rerun assessment'><i class='fa-solid fa-rotate' aria-hidden='true'></i></button>" : "") +
  "</div>";
}

function userDashboardPlannerArtifactClassificationSelectorHtml(artifactId, classification) {
  const current = USER_DASHBOARD_PLANNER_EVENT_CLASSIFICATIONS.find(function(item) {
    return item.value === classification;
  }) || USER_DASHBOARD_PLANNER_EVENT_CLASSIFICATIONS[1];
  const buttons = USER_DASHBOARD_PLANNER_EVENT_CLASSIFICATIONS.map(function(item) {
    const active = item.value === current.value;
    return "<button type='button' class='" + (active ? "active" : "") + "' data-dashboard-planner-classify-artifact='" + escapeAttr(artifactId || "") + "' data-dashboard-planner-item-type='" + escapeAttr(item.value) + "' aria-pressed='" + (active ? "true" : "false") + "' aria-label='Classify as " + escapeAttr(item.label) + "'>" +
      "<i class='" + escapeAttr(userDashboardPlannerItemTypeIcon(item.value)) + "' aria-hidden='true'></i><span>" + escapeHtml(item.label) + "</span>" +
    "</button>";
  }).join("");
  return "<div class='planner-classification-selector' data-dashboard-planner-classification-control>" +
    "<button type='button' class='planner-classification-current' aria-label='Classification: " + escapeAttr(current.label) + "' title='Classification'>" +
      "<i class='" + escapeAttr(userDashboardPlannerItemTypeIcon(current.value)) + "' aria-hidden='true'></i><span>" + escapeHtml(current.label) + "</span>" +
    "</button>" +
    "<div class='planner-classification-menu' role='menu' aria-label='Classification'>" + buttons + "</div>" +
  "</div>";
}

function userDashboardPlannerArtifactClassification(artifact) {
  const override = artifact && artifact.override || {};
  const assessment = artifact && artifact.assessment || {};
  const sourceData = artifact && artifact.sourceData || {};
  const explicit = override.itemType || artifact && artifact.itemType || assessment.itemType || sourceData.itemType;
  if (explicit === "discard") {
    return "discard";
  }
  if (explicit === "vacation" || explicit === "time-off") {
    return "vacation";
  }
  if (explicit === "task" || explicit === "informational" || explicit === "meeting" || explicit === "appointment" || explicit === "event") {
    return explicit;
  }
  const eventType = String(sourceData.eventType || "").toLowerCase();
  if (/outofoffice|out_of_office|vacation|ooo|time.?off/.test(eventType)) {
    return "vacation";
  }
  if (artifact && artifact.source === "google-calendar") {
    return "meeting";
  }
  return "informational";
}

function userDashboardPlannerItemTypeIcon(itemType) {
  if (itemType === "task") {
    return "fa-solid fa-list-check";
  }
  if (itemType === "meeting") {
    return "fa-regular fa-calendar-check";
  }
  if (itemType === "appointment") {
    return "fa-regular fa-calendar-plus";
  }
  if (itemType === "event") {
    return "fa-regular fa-calendar-days";
  }
  if (itemType === "vacation") {
    return "fa-solid fa-plane-departure";
  }
  if (itemType === "discard") {
    return "fa-regular fa-trash-can";
  }
  return "fa-solid fa-circle-info";
}

`;
