export const SHELL_APPROVALS_SETTINGS_JS = `
function approvalsSettingsHtml(values) {
  return "<form class='settings-detail-form approvals-settings-form'>" +
    "<section class='approvals-settings-intro'>" +
      "<span class='settings-category-icon' aria-hidden='true'><i class='fa-solid fa-user-check'></i></span>" +
      "<div><h4>Approval policy</h4><p>Approval settings define which actions pause for review and what evidence reviewers need. Pending approval decisions are handled from Notifications.</p></div>" +
    "</section>" +
    settingsFormHtml("approvals", values) +
    approvalProcessBuilderHtml(values) +
    approvalProcessListHtml(values) +
  "</form>";
}

function approvalProcessBuilderHtml(values) {
  return "<section class='approval-process-builder'>" +
    "<header><div><h4>Create approval process</h4><p>Define a reusable review path for a permission class or workflow checkpoint.</p></div></header>" +
    "<div class='approval-process-builder-grid'>" +
      "<label><span>Name</span><input data-approval-process-name placeholder='Release repo-write review'></label>" +
      "<label><span>Permission class</span><select data-approval-process-policy>" + approvalPolicyOptionsHtml("repo-write-requires-approval") + "</select></label>" +
      "<label><span>Reviewers</span><input data-approval-process-reviewers placeholder='Owner, requester, security'></label>" +
      "<label><span>Decision rule</span><select data-approval-process-decision>" +
        approvalDecisionRuleOptionsHtml("single-human") +
      "</select></label>" +
      "<label class='wide'><span>Evidence checklist</span><textarea data-approval-process-evidence rows='3' placeholder='Patch bundle hash, changed files, verifier output'></textarea></label>" +
    "</div>" +
    "<div class='approval-process-actions'>" +
      "<button class='settings-save-button' type='button' data-approval-process-add><i class='fa-solid fa-plus' aria-hidden='true'></i> Add process</button>" +
    "</div>" +
  "</section>";
}

function approvalProcessListHtml(values) {
  const processes = approvalWorkflowDefinitions(values);
  return "<section class='approval-process-list'>" +
    "<header><div><h4>Approval processes</h4><p>Saved process templates used as policy guidance for approval-gated work.</p></div><strong>" + escapeHtml(String(processes.length)) + "</strong></header>" +
    "<div class='approval-process-cards'>" + processes.map(function(process, index) {
      return "<article class='approval-process-card'>" +
        "<div class='approval-process-card-main'>" +
          "<span class='approval-process-icon'><i class='" + escapeAttr(approvalPolicyIcon(process.policyClass)) + "' aria-hidden='true'></i></span>" +
          "<div><b>" + escapeHtml(process.name || "Approval process") + "</b>" +
            "<small>" + escapeHtml(process.policyClass || "approval") + "</small>" +
            "<p>" + escapeHtml(process.evidence || "Review the request, evidence, and policy class before deciding.") + "</p>" +
          "</div>" +
        "</div>" +
        "<div class='approval-process-meta'>" +
          "<span>" + escapeHtml(process.reviewers || "Reviewer") + "</span>" +
          "<span>" + escapeHtml(approvalDecisionRuleLabel(process.decisionRule)) + "</span>" +
          "<button class='quiet-button danger' type='button' data-approval-process-remove='" + escapeAttr(String(index)) + "'>Remove</button>" +
        "</div>" +
      "</article>";
    }).join("") + "</div>" +
  "</section>";
}

function addApprovalProcessFromSettings() {
  updateSettingsDraftFromForm();
  const form = document.querySelector(".approvals-settings-form");
  if (!form) {
    return;
  }
  const nameInput = form.querySelector("[data-approval-process-name]");
  const policyInput = form.querySelector("[data-approval-process-policy]");
  const reviewersInput = form.querySelector("[data-approval-process-reviewers]");
  const evidenceInput = form.querySelector("[data-approval-process-evidence]");
  const decisionInput = form.querySelector("[data-approval-process-decision]");
  const name = String(nameInput ? nameInput.value : "").trim();
  if (!name) {
    renderSystemMessage("Approval process name is required.");
    return;
  }
  const draft = shellState.settings.draft || settingsValuesForCard("approvals");
  const processes = approvalWorkflowDefinitions(draft);
  processes.push({
    name,
    policyClass: String(policyInput ? policyInput.value : "repo-write-requires-approval"),
    reviewers: String(reviewersInput ? reviewersInput.value : "").trim() || "Reviewer",
    evidence: String(evidenceInput ? evidenceInput.value : "").trim() || "Review request evidence, policy class, and run context.",
    decisionRule: String(decisionInput ? decisionInput.value : "single-human")
  });
  draft.approvalWorkflowsJson = JSON.stringify(processes);
  shellState.settings.draft = draft;
  renderSettingsDetail();
}

function removeApprovalProcessFromSettings(index) {
  updateSettingsDraftFromForm();
  const draft = shellState.settings.draft || settingsValuesForCard("approvals");
  const processes = approvalWorkflowDefinitions(draft);
  const itemIndex = Number(index);
  if (!Number.isInteger(itemIndex) || itemIndex < 0 || itemIndex >= processes.length) {
    return;
  }
  processes.splice(itemIndex, 1);
  draft.approvalWorkflowsJson = JSON.stringify(processes);
  shellState.settings.draft = draft;
  renderSettingsDetail();
}

function approvalWorkflowDefinitions(values) {
  const raw = values && values.approvalWorkflowsJson !== undefined ? values.approvalWorkflowsJson : "";
  if (raw) {
    try {
      const parsed = JSON.parse(String(raw));
      if (Array.isArray(parsed)) {
        return parsed.filter(function(item) { return item && typeof item === "object"; });
      }
    } catch {
      return defaultApprovalWorkflowDefinitions();
    }
  }
  return defaultApprovalWorkflowDefinitions();
}

function defaultApprovalWorkflowDefinitions() {
  return [
    {
      name: "Verified repo-write patch",
      policyClass: "repo-write-requires-approval",
      reviewers: "Requester or project owner",
      evidence: "Patch bundle hash, changed files, verifier output, and rollback context.",
      decisionRule: "single-human"
    },
    {
      name: "External account write",
      policyClass: "external-write-requires-approval",
      reviewers: "Account owner",
      evidence: "Destination account, exact mutation, affected records, and connector scope.",
      decisionRule: "owner-and-requester"
    },
    {
      name: "Self-extension change",
      policyClass: "self-extension-requires-approval",
      reviewers: "Project owner and reviewer",
      evidence: "Plugin, skill, tool, or prompt change plus security and rollback notes.",
      decisionRule: "two-person"
    }
  ];
}

function defaultApprovalWorkflowsJson() {
  return JSON.stringify(defaultApprovalWorkflowDefinitions());
}

function approvalPolicyOptionsHtml(selected) {
  return simpleOptionsHtml(policyClassOptions(), selected || "repo-write-requires-approval");
}

function approvalDecisionRuleOptionsHtml(selected) {
  const options = [
    ["single-human", "One approval"],
    ["owner-and-requester", "Owner and requester"],
    ["two-person", "Two person review"],
    ["security-review", "Security review required"]
  ];
  return options.map(function(option) {
    return "<option value='" + escapeAttr(option[0]) + "'" + (option[0] === selected ? " selected" : "") + ">" + escapeHtml(option[1]) + "</option>";
  }).join("");
}

function approvalPolicyIcon(policyClass) {
  if (String(policyClass || "").indexOf("repo-write") >= 0) return "fa-solid fa-code-branch";
  if (String(policyClass || "").indexOf("external-write") >= 0) return "fa-solid fa-share-from-square";
  if (String(policyClass || "").indexOf("self-extension") >= 0) return "fa-solid fa-puzzle-piece";
  if (String(policyClass || "").indexOf("purchase") >= 0) return "fa-solid fa-credit-card";
  if (String(policyClass || "").indexOf("trade") >= 0) return "fa-solid fa-chart-line";
  return "fa-solid fa-shield-halved";
}

function approvalDecisionRuleLabel(rule) {
  if (rule === "owner-and-requester") return "Owner and requester";
  if (rule === "two-person") return "Two person review";
  if (rule === "security-review") return "Security review required";
  return "One approval";
}

function approvalRecommendationLabel(value) {
  return value === "inspect-first" ? "Inspect evidence before deciding" : "Ready for approve or reject";
}

function shortHash(value) {
  const text = String(value || "");
  return text.length > 18 ? text.slice(0, 10) + "..." + text.slice(-6) : text;
}
`;
