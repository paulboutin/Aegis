import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";

import { SHELL_WORKFLOW_ACTIONS_JS } from "../src/api/shell-js-fragments/dashboard/workflow-actions";
import { SHELL_WORKFLOW_CANVAS_JS } from "../src/api/shell-js-fragments/dashboard/workflow-canvas";
import { SHELL_WORKFLOW_LIBRARY_JS } from "../src/api/shell-js-fragments/dashboard/workflow-library";
import { SHELL_WORKFLOW_NODE_SETTINGS_JS } from "../src/api/shell-js-fragments/dashboard/workflow-node-settings";
import { SHELL_SETTINGS_CORE_JS } from "../src/api/shell-js-fragments/dashboard/settings-core";
import { WORKFLOW_PRIMITIVES } from "../src/workflows/primitives";

function workflowActionsContext(node: Record<string, unknown>) {
  const context = {
    shellState: {
      settings: {
        workflowBuilder: {
          selectedNodeId: String(node.id)
        },
        draft: {
          selectedTemplateId: "",
          nodes: [node]
        }
      }
    },
    cssEscapeAttr(value: string) {
      return String(value).replace(/'/g, "\\'");
    },
    updateChecklistSummary() {
      return undefined;
    },
    renderSettingsSaveState() {
      return undefined;
    }
  };
  vm.createContext(context);
  new vm.Script(SHELL_WORKFLOW_ACTIONS_JS, { filename: "workflow-actions.js" }).runInContext(context);
  return context as typeof context & {
    updateWorkflowNodeSettingsDraft(input: Record<string, unknown>, nodeIdOverride?: string): void;
    syncWorkflowScheduleDaysChecklist(input: Record<string, unknown>): void;
    setWorkflowSelectedNodeIds(nodeIds: string[]): void;
    workflowSelectedNodeIds(): string[];
    workflowRectsIntersect(
      first: { left: number; top: number; right: number; bottom: number },
      second: { left: number; top: number; right: number; bottom: number }
    ): boolean;
  };
}

function input(dataset: Record<string, string>, value: unknown, extra: Record<string, unknown> = {}) {
  return Object.assign({
    dataset,
    value,
    type: "text",
    multiple: false
  }, extra);
}

function settingsCoreContext() {
  const context = {
    console,
    shellState: { settings: {} },
    localStorage: { getItem: () => null, setItem: () => undefined },
    document: {
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => []
    },
    window: {}
  };
  vm.createContext(context);
  new vm.Script(SHELL_SETTINGS_CORE_JS, { filename: "settings-core.js" }).runInContext(context);
  return context as typeof context & {
    stableSettingsSnapshot(value: Record<string, unknown>): string;
  };
}

function workflowActionCreationContext() {
  const context = {
    shellState: {
      settings: {
        draft: {
          nodes: []
        },
        workflowBuilder: {}
      }
    },
    uniqueWorkflowNodeId(value: string) {
      return `node-${value.replace(/[^a-z0-9]+/gi, "-")}`;
    },
    titleCase(value: unknown) {
      return String(value ?? "").replace(/\b\w/g, (letter) => letter.toUpperCase());
    },
    workflowPrimitiveCatalog() {
      return [
        {
          id: "coordinator.queue-from-request",
          label: "Queue coordinator work",
          kind: "coordinator",
          group: "AI",
          description: "Hand a structured request to the coordinator queue.",
          settings: []
        },
        {
          id: "agent.delegate",
          label: "Agent",
          kind: "agent",
          group: "AI",
          description: "Run a workflow agent.",
          settings: []
        }
      ];
    },
    workflowGmailDefaultScopesForRole() {
      return [];
    }
  };
  vm.createContext(context);
  new vm.Script(SHELL_WORKFLOW_ACTIONS_JS, { filename: "workflow-actions.js" }).runInContext(context);
  return context as typeof context & {
    workflowActionNode(kind: string, label: string, point: { x: number; y: number }): Record<string, unknown>;
    workflowNodeTypeForActionKind(kind: string, primitive: Record<string, unknown>): string;
  };
}

function workflowLibraryActionsContext() {
  let nodeCounter = 0;
  const context = {
    shellState: {
      coordinatorProfile: { provider: "codex", model: "gpt-5.5" },
      activeProjectPath: "/Users/paulboutin/projects/TestSite",
      view: "workflows",
      settings: {
        activeCardId: "workflows",
        lastSavedAt: "",
        savedSnapshot: "",
        draft: {
          name: "Existing workflow",
          selectedTemplateId: "",
          copilotPrompt: "",
          assistantMessages: [
            { role: "user", content: "old workflow prompt" },
            { role: "assistant", content: "old workflow response" }
          ],
          nodes: [{ id: "node-existing", type: "action", role: "notify.dashboard", label: "Notify", config: {} }],
          connectors: []
        },
        workflowBuilder: {
          activeWorkflowId: "workflow-existing",
          assistWorkflowId: "workflow-existing",
          assistMessages: [
            { role: "user", content: "old workflow prompt" },
            { role: "assistant", content: "old workflow response" }
          ],
          assistRunning: true,
          repairRunningRunId: "run-existing",
          lastAssistBeforeDraft: { name: "Before" },
          lastAssistAfterDraft: { name: "After" },
          selectedNodeIds: [],
          selectedNodeId: ""
        }
      }
    },
    slug(value: unknown) {
      return String(value ?? "workflow").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "workflow";
    },
    uniqueWorkflowNodeId(value: string) {
      nodeCounter += 1;
      return `node-${value}-${nodeCounter}`;
    },
    workflowConnectorsFromNodes(nodes: Array<Record<string, unknown>>) {
      return nodes.slice(0, -1).map((node, index) => ({
        from: String(node.id || ""),
        to: String(nodes[index + 1]?.id || ""),
        label: "done"
      }));
    },
    renderSettingsDetail() {
      return undefined;
    },
    renderSettingsSaveState() {
      return undefined;
    }
  };
  vm.createContext(context);
  new vm.Script(SHELL_WORKFLOW_LIBRARY_JS + SHELL_WORKFLOW_ACTIONS_JS, { filename: "workflow-library-actions.js" }).runInContext(context);
  return context as typeof context & {
    blankWorkflowDraft(): Record<string, unknown>;
    createBlankWorkflow(): void;
    normalizeImportedWorkflowDraft(value: Record<string, unknown>): Record<string, unknown>;
    portableWorkflowDraft(value: Record<string, unknown>): Record<string, unknown>;
  };
}

function workflowNodeSettingsContext() {
  const context = {
    console,
    shellState: {
      settingsCatalogs: {
        secrets: [] as Array<Record<string, unknown>>,
        oauthAccounts: [] as Array<Record<string, unknown>>,
        oauthAppConfigs: {} as Record<string, unknown>,
        modelOptionsByProvider: { codex: ["gpt-5.5"] } as Record<string, string[]>,
        agentProfiles: [
          {
            role: "implementation",
            label: "Implementation",
            status: "active",
            provider: "codex",
            model: "gpt-5.5",
            promptProfile: "coding",
            approvalPolicyClass: "repo-write-requires-approval",
            allowedPolicyClasses: ["read-only", "repo-write-requires-approval"],
            toolAllowlist: ["model:generate", "filesystem:read", "filesystem:workspace-write", "verifier:command"],
            skillIds: ["coding"]
          }
        ] as Array<Record<string, unknown>>
      },
      projectNamesByPath: {} as Record<string, string>,
      activeProjectPath: "/Users/paulboutin/projects/TestSite",
      settings: {
        workflowBuilder: {
          activeWorkflowId: "",
          library: [] as Array<Record<string, unknown>>,
          templates: []
        },
        draft: {
          nodes: [] as Array<Record<string, unknown>>,
          connectors: [] as Array<Record<string, unknown>>
        }
      }
    },
    escapeHtml(value: unknown) {
      return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    },
    escapeAttr(value: unknown) {
      return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    },
    titleCase(value: unknown) {
      return String(value ?? "").replace(/\b\w/g, (letter) => letter.toUpperCase());
    },
    workflowKnownProjectOptions() {
      return [];
    },
    selectedWorkflowTemplate() {
      return { nodes: [] };
    },
    workflowActionCatalog() {
      return [];
    },
    workflowCuratedStepActions() {
      return [];
    },
    promptProfileOptionsHtml(selected: string) {
      return `<option value='coding'${selected === "coding" ? " selected" : ""}>Coding</option>`;
    },
    providerOptionsHtml(selected: string) {
      return `<option value='codex'${selected === "codex" ? " selected" : ""}>Codex</option>`;
    },
    policyClassOptions() {
      return ["read-only", "repo-write-requires-approval"];
    },
    simpleOptionsHtml(options: string[], selected: string) {
      return options.map((option) => `<option value='${option}'${option === selected ? " selected" : ""}>${option || "none"}</option>`).join("");
    },
    compactModelLabel(model: string) {
      return model;
    },
    workflowPrimitiveCatalog() {
      return [
        { id: "gmail.search-messages", label: "Search Gmail" },
        { id: "gmail.read-message", label: "Read Gmail message" },
        { id: "gmail.mark-processed", label: "Mark Gmail processed" },
        { id: "notify.dashboard", label: "Dashboard notification" }
      ];
    },
    workflowPrimitiveById(id: string) {
      return [
        { id: "gmail.search-messages", label: "Search Gmail" },
        { id: "gmail.read-message", label: "Read Gmail message" },
        { id: "gmail.mark-processed", label: "Mark Gmail processed" },
        { id: "notify.dashboard", label: "Dashboard notification" }
      ].find((primitive) => primitive.id === id) || null;
    },
    workflowIconHtml() {
      return "";
    },
    workflowAgentToolProducts() {
      return [
        { id: "tool.notify", label: "Notifications", icon: "fa-solid fa-bell", detail: "Dashboard output" },
        { id: "tool.browser", label: "Browser", icon: "fa-solid fa-window-maximize", detail: "Browser QA" },
        { id: "tool.vision", label: "Visual analysis", icon: "fa-solid fa-eye", detail: "Vision-capable model required" },
        { id: "tool.filesystem", label: "Project files", icon: "fa-solid fa-folder-tree", detail: "Repository read access" },
        { id: "tool.workspace", label: "Run workspace", icon: "fa-solid fa-pen-to-square", detail: "Artifacts and proposed changes" },
        { id: "tool.verifier", label: "Checks", icon: "fa-solid fa-vial-circle-check", detail: "Build, test, lint, and scan" },
        { id: "tool.code", label: "Developer actions", icon: "fa-solid fa-code", detail: "Patch and command actions" }
      ];
    },
    workflowConnectorIconSpec() {
      return {};
    },
    workflowGmailSelectedScopes() {
      return ["https://www.googleapis.com/auth/gmail.modify"];
    },
    workflowGmailSupportedScopes() {
      return [
        {
          value: "https://www.googleapis.com/auth/gmail.modify",
          label: "Modify Gmail",
          description: "Apply processed labels."
        }
      ];
    },
    checklistSummaryText(labels: string[]) {
      return labels.join(", ");
    },
    gmailAccountDisplayName(account: Record<string, unknown>) {
      return String(account.email || account.id || "Gmail");
    },
    gmailAccountMetaText() {
      return "connected";
    },
    projectNameFromPath(pathname: string) {
      return String(pathname || "").split("/").filter(Boolean).pop() || "Project";
    },
    portableWorkflowNode(node: unknown) {
      return node;
    }
  };
  Object.assign(context, {
    workflowLibraryWithLegacyDraft() {
      return context.shellState.settings.workflowBuilder.library || [];
    }
  });
  vm.createContext(context);
  new vm.Script(SHELL_WORKFLOW_NODE_SETTINGS_JS, { filename: "workflow-node-settings.js" }).runInContext(context);
  return context as typeof context & {
    workflowPrimitiveSettingsHtml(node: { id?: string; type: string; role: string; label?: string; config: Record<string, unknown> }): string;
    workflowWebhookSecretSettingsHtml(selected: string): string;
    workflowCoordinatorToolSettingsHtml(
      node: { config: Record<string, unknown> },
      variables: Array<{ path: string; label?: string; detail?: string }>,
      options: Record<string, unknown>
    ): string;
    workflowNodeSettingsHtml(
      node: { id?: string; type: string; role: string; label?: string; config: Record<string, unknown> },
      options?: Record<string, unknown>
    ): string;
    workflowAgentAttachmentSettingsHtml(
      node: { id?: string; type: string; role: string; label?: string; tools?: string[]; outputFormatter?: string; config: Record<string, unknown> },
      attachmentId: string
    ): string;
    workflowOutputVariablesForNode(node: { role: string; config?: Record<string, unknown> }): Array<{ path: string; label?: string; detail?: string }>;
    workflowCoordinatorMappingIssues(
      variables: Array<{ path: string; label?: string; detail?: string }>,
      config: Record<string, unknown>,
      fields: string[]
    ): string[];
    workflowAvailableOutputVariablesForNode(
      node: { id?: string; role: string; config?: Record<string, unknown> },
      options?: Record<string, unknown>
    ): Array<{ path: string; label?: string; detail?: string }>;
  };
}

function workflowValidationContext(nodes: Array<Record<string, unknown>>, connectors: Array<Record<string, unknown>> = []) {
  const context = {
    shellState: {
      settingsCatalogs: {
        oauthAccounts: [] as Array<Record<string, unknown>>,
        oauthAppConfigs: {} as Record<string, unknown>
      },
      settings: {
        draft: {
          nodes,
          connectors
        }
      }
    },
    workflowPrimitiveCatalog() {
      return [
        {
          id: "notify.dashboard",
          label: "Dashboard notification",
          settings: [
            { name: "title", label: "Title", required: true, type: "text" },
            { name: "message", label: "Message", required: false, type: "text" },
            { name: "severity", label: "Severity", required: false, type: "select", defaultValue: "info" }
          ]
        }
      ];
    },
    workflowNodeMappingIssues() {
      return [];
    },
    workflowAgentConfiguredRole() {
      return "";
    },
    workflowAgentUsesGmail() {
      return false;
    },
    workflowOAuthConnectorIdForNode() {
      return "";
    },
    titleCase(value: unknown) {
      return String(value ?? "").replace(/\b\w/g, (letter) => letter.toUpperCase());
    }
  };
  vm.createContext(context);
  new vm.Script(SHELL_WORKFLOW_ACTIONS_JS, { filename: "workflow-actions.js" }).runInContext(context);
  new vm.Script(SHELL_WORKFLOW_CANVAS_JS, { filename: "workflow-canvas.js" }).runInContext(context);
  return context as typeof context & {
    validateWorkflowDraftForTest(draft: Record<string, unknown>): { errors: Array<{ label: string; role: string; message: string }> };
    workflowNodeIssues(node: Record<string, unknown>): string[];
  };
}

function managedRuntimeWorkflowValidationContext() {
  const context = {
    console,
    shellState: {
      coordinatorProfile: {},
      settingsCatalogs: {
        oauthAccounts: [] as Array<Record<string, unknown>>,
        oauthAppConfigs: {} as Record<string, unknown>
      },
      settings: {
        draft: null as Record<string, unknown> | null,
        workflowBuilder: {}
      }
    },
    workflowPrimitiveCatalog() {
      return WORKFLOW_PRIMITIVES;
    },
    workflowAgentUsesGmail() {
      return false;
    },
    workflowOAuthConnectorIdForNode() {
      return "";
    },
    workflowGmailSelectedScopes() {
      return [];
    },
    workflowGmailAccountById() {
      return null;
    },
    workflowGmailSupportedScopes() {
      return [];
    },
    workflowConnectorCatalog() {
      return [];
    },
    workflowConnectorConfigured() {
      return false;
    },
    workflowOAuthConnectorCatalog() {
      return [];
    },
    workflowNonOAuthConnectorCatalog() {
      return [];
    },
    workflowTemplateChooserOptions() {
      return [];
    },
    workflowBrowserTimezone() {
      return "UTC";
    },
    workflowDefaultScheduleStartTime() {
      return "";
    },
    titleCase(value: unknown) {
      return String(value ?? "").replace(/[-_]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
    },
    slug(value: unknown) {
      return String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "node";
    },
    escapeHtml(value: unknown) {
      return String(value ?? "");
    },
    escapeAttr(value: unknown) {
      return String(value ?? "");
    },
    document: {
      querySelectorAll: () => [],
      getElementById: () => null
    },
    window: {
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      setTimeout: () => undefined,
      clearTimeout: () => undefined
    }
  };
  vm.createContext(context);
  new vm.Script(SHELL_WORKFLOW_ACTIONS_JS, { filename: "workflow-actions.js" }).runInContext(context);
  new vm.Script(SHELL_WORKFLOW_CANVAS_JS, { filename: "workflow-canvas.js" }).runInContext(context);
  new vm.Script(SHELL_WORKFLOW_NODE_SETTINGS_JS, { filename: "workflow-node-settings.js" }).runInContext(context);
  new vm.Script(SHELL_WORKFLOW_LIBRARY_JS, { filename: "workflow-library.js" }).runInContext(context);
  return context as typeof context & {
    workflowNodesFromTemplate(template: Record<string, unknown>, options: Record<string, unknown>): Array<Record<string, unknown>>;
    workflowManagedRuntimeTemplateConnectors(nodes: Array<Record<string, unknown>>): Array<Record<string, unknown>>;
    workflowNodeIssues(node: Record<string, unknown>): string[];
  };
}

test("workflow node settings save dashboard notification fields without resetting unchanged role defaults", () => {
  const node = {
    id: "node-notify-dashboard-1",
    type: "action",
    role: "notify.dashboard",
    label: "Dashboard notification",
    config: {
      title: "Old title",
      message: "Old message",
      severity: "info"
    }
  };
  const context = workflowActionsContext(node);
  const update = context.updateWorkflowNodeSettingsDraft;

  update(input({ workflowNodeField: "label" }, "Queued work alert"));
  update(input({ workflowNodeField: "role" }, "notify.dashboard"));
  update(input({ workflowNodeConfigField: "titlePath" }, "previous.projectName"));
  update(input({ workflowNodeConfigField: "messagePath" }, "previous.request"));
  update(input({ workflowNodeConfigField: "severity" }, "critical"));
  update(input({ workflowNodeConfigField: "title" }, "Coordinator queued work"));
  update(input({ workflowNodeConfigField: "message" }, "Work was queued for the selected project."));

  assert.equal(node.role, "notify.dashboard");
  assert.equal(node.label, "Queued work alert");
  assert.deepEqual(JSON.parse(JSON.stringify(node.config)), {
    title: "Coordinator queued work",
    message: "Work was queued for the selected project.",
    severity: "critical",
    titlePath: "previous.projectName",
    messagePath: "previous.request"
  });
});

test("dashboard notification validation accepts title source mappings", () => {
  const trigger = {
    id: "manual",
    type: "trigger",
    role: "trigger.manual",
    label: "Manual",
    config: {}
  };
  const notify = {
    id: "notify",
    type: "action",
    role: "notify.dashboard",
    label: "Dashboard notification",
    config: {
      titlePath: "previous.projectName",
      messagePath: "previous.request"
    }
  };
  const context = workflowValidationContext([trigger, notify], [{ from: "manual", to: "notify" }]);

  assert.deepEqual(Array.from(context.workflowNodeIssues(notify)), []);
});

test("workflow test validation checks selected Gmail account status and scope coverage", () => {
  const searchNode = {
    id: "node-search-1",
    type: "action",
    role: "gmail.search-messages",
    label: "Find recent email",
    config: {
      accountId: "oauth_gmail_1"
    }
  };
  const context = workflowValidationContext([searchNode]);
  context.shellState.settingsCatalogs.oauthAppConfigs = {
    gmail: {
      clientSecretConfigured: true,
      scopes: ["https://www.googleapis.com/auth/gmail.modify"]
    }
  };
  context.shellState.settingsCatalogs.oauthAccounts = [
    {
      id: "oauth_gmail_1",
      provider: "gmail",
      status: "connected",
      scopes: ["https://www.googleapis.com/auth/gmail.modify"]
    }
  ];

  assert.deepEqual(JSON.parse(JSON.stringify(context.validateWorkflowDraftForTest({ nodes: [searchNode] }).errors)), []);

  context.shellState.settingsCatalogs.oauthAccounts = [
    {
      id: "oauth_gmail_1",
      provider: "gmail",
      status: "revoked",
      scopes: ["https://www.googleapis.com/auth/gmail.modify"]
    }
  ];

  assert.deepEqual(JSON.parse(JSON.stringify(context.validateWorkflowDraftForTest({ nodes: [searchNode] }).errors.map((error) => error.message))), [
    "Reconnect Gmail account"
  ]);
});

test("managed runtime workflow projections have connected upstream data", () => {
  const context = managedRuntimeWorkflowValidationContext();
  const failures: Array<{ file: string; nodeId: string; label: string; role: string; issues: string[] }> = [];
  const missingFailureRoutes: Array<{ file: string; branchId: string }> = [];
  const projectReadinessFailures: Array<{ file: string; nodeId: string; field: string }> = [];
  const runtimeTemplateIdFailures: Array<{ file: string; nodeId: string; expected: string; actual: string }> = [];
  const projectTemplates: Record<string, unknown>[] = [
    {
      id: "single-agent-coding",
      version: "0.1.0",
      stages: ["intake", "execute", "verify", "finalize"],
      roles: ["coding-agent"],
      allowedTools: ["filesystem:read", "workspace-write", "filesystem:workspace-write", "model:generate", "repo:read"],
      verifierConfig: { type: "single-agent-output" },
      repairPolicy: { maxAttempts: 3, repairStages: ["execute"], retryOn: ["single-agent-verification-failed"] },
      approvalRules: [],
      taskTemplates: [{ role: "coding-agent", objective: "Patch-author a small scoped coding change or produce a concise repository-inspection answer." }]
    },
    {
      id: "coding-implementation",
      version: "1.1.0",
      stages: ["intake", "plan", "prepare", "execute", "verify", "repair", "review", "finalize"],
      roles: ["planner", "implementer", "verifier", "reviewer"],
      allowedTools: ["filesystem:read", "workspace-write", "filesystem:workspace-write", "verifier:command", "model:generate", "repo:read", "repo:write", "repo:check"],
      verifierConfig: { type: "command" },
      approvalRules: [{ actionType: "repo-write", required: true }],
      repairPolicy: { maxAttempts: 1, repairStages: ["repair"], retryOn: ["verifier-failed"] },
      taskTemplates: [
        { role: "planner", objective: "Produce a bounded implementation plan artifact." },
        { role: "implementer", objective: "Patch-author concrete repo edits and bounded work artifacts." },
        { role: "verifier", objective: "Run deterministic verification and report results." },
        { role: "reviewer", objective: "Summarize results, patch-bundle evidence, and repo-write approval status." }
      ]
    },
    {
      id: "research-memo",
      version: "1.0.0",
      stages: ["intake", "plan", "prepare", "execute", "verify", "repair", "review", "finalize"],
      roles: ["researcher", "synthesizer", "citation-verifier", "repairer", "reviewer"],
      allowedTools: ["filesystem:read", "workspace-write", "filesystem:workspace-write", "search:read", "model:generate", "web:search", "web:fetch", "citation:extract", "repo:read"],
      verifierConfig: { type: "citation-review" },
      approvalRules: [{ actionType: "external-write", required: true }],
      repairPolicy: { maxAttempts: 2, repairStages: ["repair"], retryOn: ["research-verification-failed"] },
      taskTemplates: [
        { role: "researcher", objective: "Collect evidence and write an evidence log." },
        { role: "synthesizer", objective: "Produce a structured memo from collected evidence." },
        { role: "citation-verifier", objective: "Check citations and evidence completeness." },
        { role: "repairer", objective: "Repair memo and evidence artifacts using verifier findings." },
        { role: "reviewer", objective: "Prepare final package for review." }
      ]
    },
    {
      id: "browser-qa",
      version: "0.1.0",
      stages: ["intake", "execute", "verify", "finalize"],
      roles: ["browser-qa"],
      allowedTools: ["model:generate", "filesystem:read", "workspace-write", "filesystem:workspace-write", "browser:control", "browser:screenshot", "browser:dom", "browser:console", "browser:network", "vision:analyze"],
      verifierConfig: { type: "browser-qa-contract" },
      approvalRules: [],
      taskTemplates: [{ role: "browser-qa", objective: "Inspect a browser target using evidence-oriented QA contracts." }]
    },
    {
      id: "ux-audit",
      version: "0.1.0",
      stages: ["intake", "execute", "verify", "finalize"],
      roles: ["ux-auditor"],
      allowedTools: ["model:generate", "filesystem:read", "workspace-write", "filesystem:workspace-write", "browser:control", "browser:screenshot", "browser:dom", "browser:console", "browser:network", "vision:analyze"],
      verifierConfig: { type: "browser-qa-contract" },
      approvalRules: [],
      taskTemplates: [{ role: "ux-auditor", objective: "Run a two-pass UX audit from screen map to trouble spots." }]
    }
  ];
  for (const template of projectTemplates) {
    const templateId = String(template.id || "");
    const file = `${templateId}.designer`;
    const nodes = context.workflowNodesFromTemplate(template, { managedRuntimeTemplate: true });
    const connectors = context.workflowManagedRuntimeTemplateConnectors(nodes);
    context.shellState.settings.draft = { nodes, connectors };
    for (const node of nodes) {
      const issues = context.workflowNodeIssues(node);
      if (issues.length > 0) {
        failures.push({
          file,
          nodeId: String(node.id || ""),
          label: String(node.label || ""),
          role: String(node.role || ""),
          issues
        });
      }
      if (node.type === "agent" && node.config && (node.config as Record<string, unknown>).managedRuntimeTemplate === true) {
        const config = node.config as Record<string, unknown>;
        if (String(config.runtimeTemplateId || "") !== templateId) {
          runtimeTemplateIdFailures.push({ file, nodeId: String(node.id || ""), expected: templateId, actual: String(config.runtimeTemplateId || "") });
        }
        if (node.memory !== "Project memory") {
          projectReadinessFailures.push({ file, nodeId: String(node.id || ""), field: "memory" });
        }
        if (config.sharedProjectContext !== true || config.projectContextRequired !== true) {
          projectReadinessFailures.push({ file, nodeId: String(node.id || ""), field: "projectContext" });
        }
        if (config.reportToCoordinator !== true) {
          projectReadinessFailures.push({ file, nodeId: String(node.id || ""), field: "reportToCoordinator" });
        }
        if (config.workspaceScope !== "active-project") {
          projectReadinessFailures.push({ file, nodeId: String(node.id || ""), field: "workspaceScope" });
        }
      }
    }
    const hasVerifier = template.verifierConfig && Object.keys(template.verifierConfig as Record<string, unknown>).length > 0;
    if (hasVerifier && !template.repairPolicy) {
      const branch = nodes.find((node) => node.role === "flow.branch");
      const failureReport = nodes.find((node) => node.config && (node.config as Record<string, unknown>).reportStatus === "failed");
      const hasFailureRoute = Boolean(branch && connectors.some((connector) => {
        return connector.from === branch.id && connector.route === "failure" && (!failureReport || connector.to === failureReport.id);
      }));
      if (!hasFailureRoute && branch) {
        missingFailureRoutes.push({ file, branchId: String(branch.id || "") });
      }
    }
  }
  assert.deepEqual(failures, []);
  assert.deepEqual(missingFailureRoutes, []);
  assert.deepEqual(projectReadinessFailures, []);
  assert.deepEqual(runtimeTemplateIdFailures, []);
});

test("saving a workflow refreshes the full workflow library", async () => {
  const currentDraft = {
    schemaVersion: 1,
    name: "Current workflow",
    workflowKind: "automation",
    nodes: [{ id: "start", type: "trigger", role: "trigger.manual", label: "Manual", config: {} }],
    connectors: [],
    runtime: { active: false, status: "inactive" }
  };
  const siblingDraft = {
    schemaVersion: 1,
    name: "Sibling workflow",
    workflowKind: "project",
    selectedTemplateId: "browser-qa",
    nodes: [{ id: "agent", type: "agent", role: "agent.delegate", label: "Browser QA", config: { managedRuntimeTemplate: true, runtimeTemplateId: "browser-qa" } }],
    connectors: [],
    runtime: { active: true, status: "active" }
  };
  const context = {
    shellState: {
      settings: {
        activeCardId: "workflows",
        draft: JSON.parse(JSON.stringify(currentDraft)),
        savedSnapshot: "",
        lastSavedAt: "",
        workflowBuilder: {
          view: "editor",
          activeWorkflowId: "workflow-current",
          library: [{
            id: "workflow-current",
            name: "Current workflow",
            workflowKind: "automation",
            updatedAt: "2026-05-29T10:00:00.000Z",
            draft: currentDraft
          }]
        }
      }
    },
    async shellRequest(path: string, options?: { method?: string; body?: string }) {
      if (path === "/saved-workflows" && options?.method === "POST") {
        const body = JSON.parse(options.body || "{}");
        return {
          id: body.id,
          name: body.name,
          workflowKind: body.workflowKind,
          draft: body.draft,
          active: body.active,
          createdAt: "2026-05-29T10:00:00.000Z",
          updatedAt: "2026-05-29T10:01:00.000Z"
        };
      }
      if (path === "/saved-workflows") {
        return [
          {
            id: "workflow-current",
            name: "Current workflow",
            workflowKind: "automation",
            draft: currentDraft,
            active: false,
            createdAt: "2026-05-29T10:00:00.000Z",
            updatedAt: "2026-05-29T10:01:00.000Z"
          },
          {
            id: "runtime-template-browser_qa",
            name: "Browser QA",
            workflowKind: "project",
            draft: siblingDraft,
            active: true,
            createdAt: "2026-05-29T10:00:00.000Z",
            updatedAt: "2026-05-29T10:01:00.000Z"
          }
        ];
      }
      return null;
    },
    stableSettingsSnapshot(value: unknown) {
      return JSON.stringify(value);
    },
    renderSettingsSaveState() {
      return undefined;
    },
    renderSettingsDetail() {
      return undefined;
    },
    renderSystemMessage() {
      return undefined;
    },
    localStorage: {
      removeItem() {
        return undefined;
      }
    },
    document: {
      getElementById: () => null,
      querySelectorAll: () => []
    },
    window: {}
  };
  vm.createContext(context);
  new vm.Script(SHELL_WORKFLOW_LIBRARY_JS, { filename: "workflow-library.js" }).runInContext(context);
  const api = context as typeof context & {
    saveWorkflowLibraryDraftConfirmed(successMessage: string): Promise<unknown>;
  };

  await api.saveWorkflowLibraryDraftConfirmed("");

  assert.deepEqual(
    context.shellState.settings.workflowBuilder.library.map((workflow: { id: string }) => workflow.id),
    ["workflow-current", "runtime-template-browser_qa"]
  );
  assert.equal(context.shellState.settings.workflowBuilder.activeWorkflowId, "workflow-current");
  assert.equal((context.shellState.settings.draft as { name?: string }).name, "Current workflow");
});

test("coordinator queue primitive creates an action node, not an agent node", () => {
  const context = workflowActionCreationContext();

  const node = context.workflowActionNode("coordinator.queue-from-request", "Queue coordinator work", { x: 120, y: 240 });

  assert.equal(node.type, "action");
  assert.equal(node.role, "coordinator.queue-from-request");
  assert.equal(node.provider, "");
  assert.equal(node.model, "");
  assert.equal(node.memory, undefined);
  assert.equal(node.tools, undefined);
  assert.equal(node.outputFormatter, undefined);
  assert.equal(context.workflowNodeTypeForActionKind("coordinator.queue-from-request", { kind: "coordinator" }), "action");
});

test("legacy coordinator nodes saved as agents render specialized handoff settings", () => {
  const context = workflowNodeSettingsContext();
  const node = {
    id: "queue",
    type: "agent",
    role: "coordinator.queue-from-request",
    label: "Queue coordinator work",
    config: {
      projectNamePath: "previous.projectName",
      requestPath: "previous.request",
      workflowTemplate: "single-agent-coding"
    }
  };

  const html = context.workflowNodeSettingsHtml(node, { includeHeader: false });

  assert.match(html, /Coordinator Intake Form/);
  assert.match(html, /Workflow template/);
  assert.doesNotMatch(html, /workflow-agent-settings-tabs/);
  assert.doesNotMatch(html, /<span>Provider<\/span>/);
  assert.doesNotMatch(html, /<span>Model<\/span>/);
  assert.doesNotMatch(html, /<span>Memory<\/span>/);
  assert.doesNotMatch(html, /Output formatter/);
});

test("coordinator intake keeps request editable without upstream mappings", () => {
  const context = workflowNodeSettingsContext();
  const node = {
    config: {}
  };

  const html = context.workflowCoordinatorToolSettingsHtml(node, [], {
    mappingFields: ["projectNamePath", "requestPath"],
    projectNameFallbacks: ["projectName", "fields.projectName"],
    requestFallbacks: ["request", "fields.request"],
    workflowTemplateField: "defaultWorkflowTemplate"
  });

  assert.match(html, /data-workflow-node-config-field='projectNamePath'/);
  assert.match(html, /data-workflow-node-config-field='requestPath'/);
  assert.match(html, /<span>Request<\/span>/);
  assert.match(html, /Request needed/);
});

test("coordinator action node keeps request editable without upstream mappings", () => {
  const context = workflowNodeSettingsContext();
  const node = {
    id: "queue",
    type: "action",
    role: "coordinator.queue-from-request",
    label: "Queue coordinator work",
    config: {}
  };
  context.shellState.settings.draft.nodes = [node];

  const html = context.workflowNodeSettingsHtml(node, { includeHeader: false });

  assert.match(html, /Coordinator Intake Form/);
  assert.match(html, /data-workflow-node-config-field='requestPath'/);
  assert.match(html, /Request needed/);
});

test("dashboard notification agent tool renders configurable settings", () => {
  const context = workflowNodeSettingsContext();
  const node = {
    id: "agent",
    type: "agent",
    role: "agent.delegate",
    label: "Agent",
    tools: ["notify.dashboard"],
    outputFormatter: "json",
    config: {
      outputJsonSample: JSON.stringify({
        statusMessage: "Coordinator run queued.",
        status: "queued"
      })
    }
  };

  const html = context.workflowAgentAttachmentSettingsHtml(node, "tool.notify");

  assert.match(html, /Dashboard notification configuration/);
  assert.match(html, /data-workflow-node-config-field='titlePath'/);
  assert.match(html, /data-workflow-node-config-field='messagePath'/);
  assert.match(html, /Auto from run status/);
  assert.match(html, /statusMessage/);
});

test("developer agent tools render user-facing settings instead of raw tokens", () => {
  const context = workflowNodeSettingsContext();
  const node = {
    id: "agent",
    type: "agent",
    role: "agent.delegate",
    label: "QA Agent",
    provider: "codex",
    model: "gpt-5.5",
    tools: ["browser.capture-page", "research.analyze-visual", "repo.list-files", "artifact.write", "repo.run-check", "code.generate-patch"],
    outputFormatter: "json",
    config: {}
  };

  const browserHtml = context.workflowAgentAttachmentSettingsHtml(node, "tool.browser");
  const filesystemHtml = context.workflowAgentAttachmentSettingsHtml(node, "tool.filesystem");
  const workspaceHtml = context.workflowAgentAttachmentSettingsHtml(node, "tool.workspace");
  const verifierHtml = context.workflowAgentAttachmentSettingsHtml(node, "tool.verifier");
  const codeHtml = context.workflowAgentAttachmentSettingsHtml(node, "tool.code");
  const visionHtml = context.workflowAgentAttachmentSettingsHtml(node, "tool.vision");

  assert.match(browserHtml, /Browser use/);
  assert.match(browserHtml, /Capture page evidence/);
  assert.match(browserHtml, /Start page/);
  assert.match(filesystemHtml, /Project file access/);
  assert.match(filesystemHtml, /Read project files/);
  assert.match(workspaceHtml, /Workspace/);
  assert.match(workspaceHtml, /Isolated per workflow run/);
  assert.match(verifierHtml, /Check plan/);
  assert.match(verifierHtml, /Use project verifier/);
  assert.match(codeHtml, /Code action/);
  assert.match(codeHtml, /Propose patches/);
  assert.match(visionHtml, /Visual input/);
  assert.match(visionHtml, /Review focus/);
  assert.match(browserHtml, /Advanced/);
  assert.ok(browserHtml.indexOf("Browser use") < browserHtml.indexOf("browser.capture-page"));
});

test("agent node settings expose governed role profiles and security context", () => {
  const context = workflowNodeSettingsContext();
  const node = {
    id: "agent",
    type: "agent",
    role: "agent.delegate",
    label: "Implementation",
    provider: "codex",
    model: "gpt-5.5",
    promptProfile: "coding",
    approvalPolicyClass: "repo-write-requires-approval",
    tools: ["model:generate", "filesystem:read", "filesystem:workspace-write", "verifier:command"],
    outputFormatter: "Structured JSON",
    config: {
      agentRole: "implementation"
    }
  };

  const html = context.workflowNodeSettingsHtml(node, { includeHeader: false });

  assert.match(html, /<span>Agent role<\/span><select name='agentRole'/);
  assert.match(html, /<option value='role:implementation' selected>Implementation<\/option>/);
  assert.match(html, /Security profile/);
  assert.match(html, /repo-write-requires-approval/);
  assert.match(html, /Project files, Run workspace, Checks/);
  const securitySection = html.slice(html.indexOf("Security profile"), html.indexOf("Open Agents"));
  assert.doesNotMatch(securitySection, /model:generate/);
  assert.doesNotMatch(securitySection, /filesystem:read/);
});

test("agent role settings surface duplicate profile resolution", () => {
  const context = workflowNodeSettingsContext();
  context.shellState.settingsCatalogs.agentProfiles = [
    {
      id: "profile_coding_implementation_planner",
      role: "planner",
      label: "coding-implementation / planner",
      status: "active",
      source: "workflow-template",
      workflowTemplateId: "coding-implementation",
      provider: "codex",
      model: "gpt-5.4-mini",
      toolAllowlist: ["model:generate"],
      skillIds: []
    },
    {
      id: "profile_user_coding_implementation_planner",
      role: "planner",
      label: "coding-implementation / planner",
      status: "active",
      source: "user",
      workflowTemplateId: "coding-implementation",
      provider: "codex",
      model: "gpt-5.5",
      toolAllowlist: ["model:generate"],
      skillIds: []
    }
  ];
  const node = {
    id: "agent",
    type: "agent",
    role: "agent.delegate",
    label: "Planner",
    config: { agentRole: "planner" }
  };

  const html = context.workflowNodeSettingsHtml(node, { includeHeader: false });

  assert.match(html, /coding-implementation \/ planner \(user · coding-implementation · 2 profiles\)/);
  assert.match(html, /Resolved agent profile/);
  assert.match(html, /gpt-5\.5/);
  assert.match(html, /Also found/);
  assert.match(html, /coding-implementation \/ planner \(workflow\)/);
});

test("coordinator queue settings show active coordinator profile", () => {
  const context = workflowNodeSettingsContext();
  context.shellState.settingsCatalogs.agentProfiles = [
    {
      id: "profile_builtin_coordinator",
      role: "coordinator",
      label: "Coordinator",
      status: "active",
      source: "builtin",
      provider: "codex",
      model: "gpt-5.4-mini",
      toolAllowlist: ["workflow:plan"],
      skillIds: []
    },
    {
      id: "profile_user_dashboard_coordinator",
      role: "coordinator",
      label: "Dashboard Coordinator",
      status: "active",
      source: "user",
      provider: "codex",
      model: "gpt-5.5",
      toolAllowlist: ["workflow:plan"],
      skillIds: []
    }
  ];
  const node = {
    id: "queue",
    type: "action",
    role: "coordinator.queue-from-request",
    label: "Queue coordinator work",
    config: {
      projectNamePath: "Project",
      requestPath: "Do work",
      workflowTemplate: "single-agent-coding"
    }
  };

  const html = context.workflowNodeSettingsHtml(node, { includeHeader: false });

  assert.match(html, /Coordinator profile/);
  assert.match(html, /Dashboard Coordinator · user/);
  assert.match(html, /gpt-5\.5/);
});

test("agent role selection keeps workflow node executable while applying profile defaults", () => {
  const node = {
    id: "agent",
    type: "agent",
    role: "agent.delegate",
    label: "Agent",
    objective: "Run a model-backed agent step.",
    tools: ["model:generate"],
    config: {} as Record<string, unknown>,
    approvalPolicyClass: ""
  } as Record<string, unknown> & { config: Record<string, unknown>; tools: string[] };
  const context = workflowActionsContext(node) as ReturnType<typeof workflowActionsContext> & {
    workflowAgentProfileForRole(role: string): Record<string, unknown> | null;
    workflowNormalizedAgentMemory(value: unknown): string;
  };
  context.workflowAgentProfileForRole = (role: string) => role === "implementation"
    ? {
      role: "implementation",
      label: "Implementation",
      description: "Apply a bounded code change.",
      provider: "codex",
      model: "gpt-5.5",
      promptProfile: "coding",
      approvalPolicyClass: "repo-write-requires-approval",
      toolAllowlist: ["model:generate", "filesystem:read", "verifier:command"]
    }
    : null;
  context.workflowNormalizedAgentMemory = (value: unknown) => String(value || "None");

  context.updateWorkflowNodeSettingsDraft(input({ workflowNodeConfigField: "agentRole" }, "implementation"));

  assert.equal(node.role, "agent.delegate");
  assert.deepEqual(node.config, { agentRole: "implementation" });
  assert.equal(node.label, "Implementation");
  assert.equal(node.approvalPolicyClass, "repo-write-requires-approval");
  assert.deepEqual(node.tools, ["model:generate", "filesystem:read", "verifier:command"]);
});

test("agent JSON schema output exposes coordinator mapping variables", () => {
  const context = workflowNodeSettingsContext();
  const agent = {
    id: "agent",
    type: "agent",
    role: "agent.delegate",
    label: "AI triage",
    outputFormatter: "json",
    config: {
      outputSchema: JSON.stringify({
        type: "object",
        required: ["projectName", "request"],
        properties: {
          projectName: { type: "string" },
          request: { type: "string" },
          priority: { type: "string" }
        }
      })
    }
  };
  const coordinator = {
    id: "queue",
    type: "action",
    role: "coordinator.queue-from-request",
    label: "Queue coordinator work",
    config: {
      projectNamePath: "previous.projectName",
      requestPath: "previous.request",
      workflowTemplate: "single-agent-coding"
    }
  };
  context.shellState.settings.draft.nodes = [agent, coordinator];
  context.shellState.settings.draft.connectors = [{ from: "agent", to: "queue" }];

  const variables = context.workflowAvailableOutputVariablesForNode(coordinator, { includeFallback: false });

  assert.deepEqual(Array.from(variables.map((variable) => variable.path).sort()), [
    "previous.priority",
    "previous.projectName",
    "previous.request"
  ]);
  assert.deepEqual(Array.from(context.workflowCoordinatorMappingIssues(variables, coordinator.config, ["projectNamePath", "requestPath"])), []);
});

test("coordinator output exposes status variables for notifications", () => {
  const context = workflowNodeSettingsContext();
  const coordinator = {
    id: "queue",
    type: "action",
    role: "coordinator.queue-from-request",
    label: "Queue coordinator work",
    config: {}
  };

  const variables = context.workflowOutputVariablesForNode(coordinator);

  assert.ok(variables.some((variable) => variable.path === "status"));
  assert.ok(variables.some((variable) => variable.path === "statusMessage"));
});

test("coordinator settings adopt displayed replacement for stale request mappings", () => {
  const context = workflowNodeSettingsContext();
  const node = {
    config: {
      projectNamePath: "previous.projectName",
      requestPath: "previous.bodyText",
      workflowTemplate: "single-agent-coding"
    }
  };
  const variables = [
    { path: "previous.projectName", label: "Project name" },
    { path: "previous.request", label: "Request" }
  ];

  const html = context.workflowCoordinatorToolSettingsHtml(node, variables, {
    mappingFields: ["projectNamePath", "requestPath"],
    projectNameFallbacks: ["previous.projectName", "projectName"],
    requestFallbacks: ["previous.request", "request", "previous.bodyText", "bodyText"],
    workflowTemplateField: "workflowTemplate"
  });

  assert.equal(node.config.requestPath, "previous.request");
  assert.doesNotMatch(html, /value='previous\./);
  assert.doesNotMatch(html, /<option value='previous\./);
  assert.match(html, /data-workflow-variable-path='previous\.request'/);
  assert.doesNotMatch(html, /Variable mapping issue/);
});

test("email parser exposes request as a friendly downstream variable", () => {
  const context = workflowNodeSettingsContext();
  const parser = {
    id: "node-parse",
    type: "action",
    role: "email.parse-work-request",
    label: "Parse message",
    config: {}
  };
  const queue = {
    id: "node-queue",
    type: "action",
    role: "coordinator.queue-from-request",
    label: "Queue coordinator",
    config: {
      projectNamePath: "previous.projectName",
      requestPath: "previous.request",
      workflowTemplate: "single-agent-coding"
    }
  };
  context.shellState.settings.draft.nodes = [parser, queue];
  context.shellState.settings.draft.connectors = [{ from: "node-parse", to: "node-queue" }];

  const parserVariables = context.workflowOutputVariablesForNode(parser);
  assert.ok(parserVariables.some((variable) => variable.path === "request"));
  const html = context.workflowPrimitiveSettingsHtml(queue);

  assert.doesNotMatch(html, /Variable mapping issue/);
  assert.match(html, /value='request'/);
  assert.match(html, /data-workflow-variable-path='previous\.request'/);
});

test("gmail mark processed settings hide connector internals in advanced", () => {
  const context = workflowNodeSettingsContext();
  context.shellState.settingsCatalogs.oauthAccounts = [
    {
      id: "oauth_test",
      provider: "gmail",
      status: "connected",
      email: "test@example.com",
      scopes: ["https://www.googleapis.com/auth/gmail.modify"]
    }
  ];
  const html = context.workflowPrimitiveSettingsHtml({
    id: "node-mark-processed-1",
    type: "action",
    role: "gmail.mark-processed",
    label: "Mark processed",
    config: {
      accountId: "oauth_test",
      labelName: "agent-intake-processed"
    }
  });

  assert.match(html, /Mark email processed/);
  assert.match(html, /Processed label/);
  assert.match(html, /Uses the Gmail message from the earlier read step automatically/);
  assert.match(html, /Advanced/);
  assert.equal((html.match(/<summary>Advanced<\/summary>/g) || []).length, 1);
  assert.ok(html.indexOf("Processed label") < html.indexOf("Advanced"));
  assert.ok(html.indexOf("Gmail API base URL") > html.indexOf("Advanced"));
  assert.match(html, /Raw node JSON/);
  assert.match(html, /data-workflow-copy-raw-json/);
  assert.match(html, /aria-label='Copy Raw node JSON'/);
  assert.doesNotMatch(html, /required[^>]*data-workflow-node-config-field='apiBaseUrl'/);
});

test("email parser settings use one focused parser form", () => {
  const context = workflowNodeSettingsContext();
  const html = context.workflowNodeSettingsHtml({
    id: "node-parse-1",
    type: "action",
    role: "email.parse-work-request",
    label: "Parse Work Request",
    config: {
      projectNameFields: "Project, Project Name",
      requestFields: "Request, Changes"
    }
  }, { includeHeader: false });

  assert.match(html, /Parse message/);
  assert.match(html, /Request aliases/);
  assert.match(html, /Custom variables/);
  assert.match(html, /Advanced/);
  assert.match(html, /Parser output JSON/);
  assert.match(html, /Parser output variables/);
  assert.ok(html.indexOf("Parser output variables") < html.indexOf("Parser output JSON"));
  assert.match(html, /data-workflow-node-config-field='customFields'/);
  assert.equal((html.match(/Project name aliases/g) || []).length, 1);
  assert.doesNotMatch(html, /Project path aliases/);
  assert.doesNotMatch(html, /Default project path/);
  assert.doesNotMatch(html, /data-workflow-node-config-field='defaultProjectPath'/);
  assert.doesNotMatch(html, /Workflow aliases/);
  assert.doesNotMatch(html, /Default workflow/);
  assert.doesNotMatch(html, /data-workflow-node-config-field='defaultWorkflowTemplate'/);
  assert.doesNotMatch(html, /data-workflow-node-config-field='subject'/);
  assert.doesNotMatch(html, /data-workflow-node-config-field='body'/);
  assert.match(html, /Raw node JSON/);
  assert.match(html, /data-workflow-copy-raw-json/);
});

test("email parser settings expose upstream source variables through flow controls", () => {
  const context = workflowNodeSettingsContext();
  const source = {
    id: "node-source",
    type: "agent",
    role: "agent.delegate",
    label: "Classify email",
    outputFormatter: "json",
    config: {
      outputSchema: JSON.stringify({
        type: "object",
        properties: {
          subject: { type: "string" },
          intakeBody: { type: "string" },
          priority: { type: "string" }
        }
      })
    }
  };
  const branch = {
    id: "node-branch",
    type: "action",
    role: "flow.branch",
    label: "Priority branch",
    config: {
      inputPath: "previous",
      conditionPath: "priority",
      operator: "equals",
      value: "high"
    }
  };
  const parser = {
    id: "node-parse",
    type: "action",
    role: "email.parse-work-request",
    label: "Email Intake",
    config: {
      subjectPath: "previous.subject",
      bodyTextPath: "previous.intakeBody"
    }
  };
  context.shellState.settings.draft.nodes = [source, branch, parser];
  context.shellState.settings.draft.connectors = [
    { from: "node-source", to: "node-branch" },
    { from: "node-branch", to: "node-parse", route: "high" }
  ];

  const branchVariables = context.workflowOutputVariablesForNode(branch);
  assert.ok(branchVariables.some((variable) => variable.path === "subject"));
  assert.ok(branchVariables.some((variable) => variable.path === "intakeBody"));
  assert.ok(branchVariables.some((variable) => variable.path === "branchId"));

  const parserVariables = context.workflowAvailableOutputVariablesForNode(parser, { includeFallback: false });
  assert.ok(parserVariables.some((variable) => variable.path === "previous.subject"));
  assert.ok(parserVariables.some((variable) => variable.path === "previous.intakeBody"));

  const html = context.workflowPrimitiveSettingsHtml(parser);
  assert.match(html, /Subject source/);
  assert.match(html, /Body text source/);
  assert.match(html, /Available upstream variables/);
  assert.match(html, /value='previous\.intakeBody'/);
  assert.match(html, /intakeBody/);
});

test("flow control settings use guided controls for branch, delay, retry, and approval", () => {
  const context = workflowNodeSettingsContext();
  context.shellState.settings.draft.nodes = [
    {
      id: "node-source",
      type: "action",
      role: "email.parse-work-request",
      label: "Parse email",
      config: {}
    }
  ];

  const branchHtml = context.workflowPrimitiveSettingsHtml({
    id: "node-branch",
    type: "action",
    role: "flow.branch",
    label: "Branch",
    config: {}
  });
  assert.match(branchHtml, /Branch configuration/);
  assert.match(branchHtml, /data-workflow-node-config-field='operator'/);
  assert.match(branchHtml, /<option value='equals' selected>Equals<\/option>/);
  assert.match(branchHtml, /data-workflow-node-config-field='defaultBranch'/);

  const delayHtml = context.workflowPrimitiveSettingsHtml({
    id: "node-delay",
    type: "action",
    role: "flow.delay",
    label: "Delay",
    config: { durationMs: 30000 }
  });
  assert.match(delayHtml, /Delay configuration/);
  assert.match(delayHtml, /data-workflow-node-config-field='durationMs' data-workflow-node-config-type='number'/);
  assert.match(delayHtml, /30 seconds/);
  assert.match(delayHtml, /data-workflow-node-config-field='timezone'/);

  const retryHtml = context.workflowPrimitiveSettingsHtml({
    id: "node-retry",
    type: "action",
    role: "flow.retry",
    label: "Retry",
    config: {}
  });
  assert.match(retryHtml, /Retry configuration/);
  assert.match(retryHtml, /data-workflow-node-config-field='maxAttempts' data-workflow-node-config-type='number'/);
  assert.match(retryHtml, /data-workflow-node-config-field='backoffMs' data-workflow-node-config-type='number'/);

  const approvalHtml = context.workflowPrimitiveSettingsHtml({
    id: "node-approval",
    type: "action",
    role: "flow.manual-approval",
    label: "Manual approval",
    config: {}
  });
  assert.match(approvalHtml, /Manual approval configuration/);
  assert.match(approvalHtml, /Approve \/ reject buttons/);
  assert.match(approvalHtml, /data-workflow-node-config-field='timeoutMs' data-workflow-node-config-type='number'/);
});

test("saved workflow trigger settings list configured workflows and parameter controls", () => {
  const context = workflowNodeSettingsContext();
  context.shellState.settings.workflowBuilder.activeWorkflowId = "workflow-parent";
  context.shellState.settings.workflowBuilder.library = [
    { id: "workflow-parent", name: "Parent workflow", workflowKind: "automation", draft: { nodes: [] } },
    { id: "workflow-child-a", name: "Signal Scan Builder", workflowKind: "automation", draft: { nodes: [] } },
    { id: "workflow-child-b", name: "Launch Audit Builder", workflowKind: "automation", draft: { nodes: [] } },
    { id: "runtime-template-coding", name: "Coding Project", workflowKind: "project", draft: { nodes: [] } }
  ];
  const html = context.workflowPrimitiveSettingsHtml({
    id: "node-run-saved",
    type: "workflow",
    role: "workflow.run-saved",
    label: "Run saved workflow",
    config: {
      workflowId: "workflow-child-a",
      inputPath: "previous",
      parameters: "{\"orderType\":\"signal-scan\"}",
      failureBehavior: "fail"
    }
  });

  assert.match(html, /Saved workflow/);
  assert.match(html, /data-workflow-node-config-field='workflowId'/);
  assert.match(html, /value='workflow-child-a' selected/);
  assert.match(html, /Signal Scan Builder \(Automation\)/);
  assert.match(html, /Launch Audit Builder \(Automation\)/);
  assert.doesNotMatch(html, /Parent workflow/);
  assert.doesNotMatch(html, /Coding Project/);
  assert.match(html, /data-workflow-node-config-field='workflowIdPath'/);
  assert.match(html, /data-workflow-node-config-field='inputPath'/);
  assert.match(html, /data-workflow-node-config-field='parameters'/);
  assert.match(html, /data-workflow-node-config-field='failureBehavior'/);
});

test("webhook settings render saved webhook secrets as selectable options", () => {
  const context = workflowNodeSettingsContext();
  context.shellState.settingsCatalogs.secrets = [
    {
      id: "secret_webhook_triage",
      name: "Triage webhook",
      kind: "webhook-secret",
      provider: "generic",
      status: "present"
    },
    {
      id: "secret_provider_key",
      name: "Provider key",
      kind: "provider-api-key",
      provider: "openai",
      status: "present"
    }
  ];

  const html = context.workflowWebhookSecretSettingsHtml("secret_webhook_triage");

  assert.match(html, /Webhook secret/);
  assert.match(html, /data-workflow-node-config-field='secretId'/);
  assert.match(html, /value='secret_webhook_triage' selected/);
  assert.match(html, /Triage webhook/);
  assert.doesNotMatch(html, /Provider key/);
});

test("workflow node settings save text, number, checkbox, and checklist config fields", () => {
  const node = {
    id: "node-gmail-search-1",
    type: "action",
    role: "gmail.search-messages",
    label: "Search Gmail",
    config: {}
  };
  const context = workflowActionsContext(node);
  const update = context.updateWorkflowNodeSettingsDraft;

  update(input({ workflowNodeConfigField: "query" }, "subject:Updates"));
  update(input({ workflowNodeConfigField: "maxResults", workflowNodeConfigType: "number" }, "25"));
  update(input({ workflowNodeConfigField: "requestExternalWrite" }, "", { type: "checkbox", checked: true }));

  const checklistItems = [
    { value: "gmail.search-messages", checked: true },
    { value: "gmail.read-message", checked: false },
    { value: "notify.dashboard", checked: true }
  ];
  const sheet = {
    querySelectorAll() {
      return checklistItems;
    }
  };
  update(input({ workflowNodeConfigListField: "tools" }, "", {
    checked: true,
    closest() {
      return sheet;
    }
  }));

  assert.deepEqual(JSON.parse(JSON.stringify(node.config)), {
    query: "subject:Updates",
    maxResults: 25,
    requestExternalWrite: true,
    tools: ["gmail.search-messages", "notify.dashboard"]
  });
});

test("workflow schedule day checklist compacts all selected days to the default", () => {
  const node = {
    id: "node-schedule-1",
    type: "trigger",
    role: "trigger.schedule",
    label: "Schedule",
    config: { daysOfWeek: ["1", "2", "3", "4", "5", "6"] }
  };
  const context = workflowActionsContext(node);
  const checklistItems = ["1", "2", "3", "4", "5", "6", "0"].map((value) => ({ value, checked: true }));
  const hidden = input({ workflowNodeConfigField: "daysOfWeek" }, "1,2,3,4,5,6");
  const sheet = {
    querySelector(selector: string) {
      if (selector === ".workflow-schedule-days-checklist") return checklist;
      if (selector === "[data-workflow-node-config-field='daysOfWeek']") return hidden;
      return null;
    }
  };
  const checklist = {
    querySelectorAll() {
      return checklistItems;
    }
  };
  const checkbox = {
    closest(selector: string) {
      return selector === ".workflow-schedule-days-control" ? sheet : null;
    }
  };

  context.syncWorkflowScheduleDaysChecklist(checkbox);

  assert.equal(node.config.daysOfWeek, "");
});

test("workflow schedule day checklist preserves unchecked monday explicitly", () => {
  const node = {
    id: "node-schedule-1",
    type: "trigger",
    role: "trigger.schedule",
    label: "Schedule",
    config: {}
  };
  const context = workflowActionsContext(node);
  const checklistItems = ["1", "2", "3", "4", "5", "6", "0"].map((value) => ({ value, checked: value !== "1" }));
  const hidden = input({ workflowNodeConfigField: "daysOfWeek" }, "");
  const control = {
    querySelector(selector: string) {
      if (selector === ".workflow-schedule-days-checklist") return checklist;
      if (selector === "[data-workflow-node-config-field='daysOfWeek']") return hidden;
      return null;
    }
  };
  const checklist = {
    querySelectorAll() {
      return checklistItems;
    }
  };
  const checkbox = {
    closest(selector: string) {
      return selector === ".workflow-schedule-days-control" ? control : null;
    }
  };

  context.syncWorkflowScheduleDaysChecklist(checkbox);

  assert.equal((node.config as { daysOfWeek?: string }).daysOfWeek, "2,3,4,5,6,0");
});

test("workflow schedule settings canonicalize legacy daily interval aliases", () => {
  const context = workflowNodeSettingsContext();
  const node = {
    id: "node-schedule-legacy",
    type: "trigger",
    role: "trigger.schedule",
    label: "Daily schedule",
    config: {
      interval: "1 day",
      intervalMs: 3600000,
      runDays: "Mon,Tue,Wed,Thu,Fri,Sat,Sun"
    } as Record<string, unknown>
  };
  const html = context.workflowPrimitiveSettingsHtml(node);

  assert.match(html, /<option value='86400000' selected>Daily<\/option>/);
  assert.equal(node.config.intervalMs, 86400000);
  assert.equal(node.config.interval, undefined);
  assert.equal(node.config.runDays, undefined);
  assert.equal(node.config.daysOfWeek, "");
});

test("workflow multi-node selection hides single-node settings state", () => {
  const context = workflowActionsContext({
    id: "node-one",
    type: "action",
    role: "notify.dashboard",
    label: "One",
    config: {}
  });
  const builder = context.shellState.settings.workflowBuilder as Record<string, unknown>;
  builder.settingsPanelOpen = true;
  builder.settingsPanelAttachment = "tools";
  builder.activeToolbarPanel = "settings";

  context.setWorkflowSelectedNodeIds(["node-one", "node-two", "node-one"]);

  assert.deepEqual(JSON.parse(JSON.stringify(context.workflowSelectedNodeIds())), ["node-one", "node-two"]);
  assert.equal(builder.selectedNodeId, "");
  assert.equal(builder.settingsPanelOpen, false);
  assert.equal(builder.settingsPanelAttachment, "");
  assert.equal(builder.activeToolbarPanel, "");
});

test("workflow selection rectangles select nodes by intersection", () => {
  const context = workflowActionsContext({
    id: "node-one",
    type: "action",
    role: "notify.dashboard",
    label: "One",
    config: {}
  });

  assert.equal(
    context.workflowRectsIntersect(
      { left: 10, top: 10, right: 40, bottom: 40 },
      { left: 38, top: 38, right: 90, bottom: 90 }
    ),
    true
  );
  assert.equal(
    context.workflowRectsIntersect(
      { left: 10, top: 10, right: 40, bottom: 40 },
      { left: 41, top: 41, right: 90, bottom: 90 }
    ),
    false
  );
});

test("new workflow starts an isolated assistant session", () => {
  const context = workflowLibraryActionsContext();

  context.createBlankWorkflow();

  assert.notEqual(context.shellState.settings.workflowBuilder.activeWorkflowId, "workflow-existing");
  assert.equal(context.shellState.settings.workflowBuilder.assistWorkflowId, context.shellState.settings.workflowBuilder.activeWorkflowId);
  assert.deepEqual(JSON.parse(JSON.stringify(context.shellState.settings.workflowBuilder.assistMessages)), []);
  assert.deepEqual(JSON.parse(JSON.stringify(context.shellState.settings.draft.assistantMessages)), []);
  assert.equal(context.shellState.settings.workflowBuilder.assistRunning, false);
  assert.equal(context.shellState.settings.workflowBuilder.repairRunningRunId, "");
  assert.equal(context.shellState.settings.workflowBuilder.lastAssistBeforeDraft, null);
  assert.equal(context.shellState.settings.workflowBuilder.lastAssistAfterDraft, null);
});

test("workflow drafts preserve assistant messages for their own session", () => {
  const context = workflowLibraryActionsContext();
  const draft = {
    name: "Saved assistant workflow",
    assistantMessages: [
      { role: "user", content: "How should this workflow change?" },
      { role: "assistant", content: "Add a dashboard notification." }
    ],
    nodes: [
      { id: "trigger", type: "trigger", role: "trigger.schedule", label: "Schedule", config: {} },
      { id: "notify", type: "action", role: "notify.dashboard", label: "Notify", config: {} }
    ],
    connectors: [{ from: "trigger", to: "notify", label: "done" }]
  };

  const portable = context.portableWorkflowDraft(draft);
  const normalized = context.normalizeImportedWorkflowDraft(portable);

  assert.deepEqual(JSON.parse(JSON.stringify(portable.assistantMessages)), draft.assistantMessages);
  assert.deepEqual(JSON.parse(JSON.stringify(normalized.assistantMessages)), draft.assistantMessages);
});

test("workflow dirty snapshot ignores panel-open defaults and runtime bookkeeping", () => {
  const context = settingsCoreContext();
  const saved = {
    id: "workflow-1",
    name: "Gmail intake",
    nodes: [
      { id: "schedule", type: "trigger", role: "trigger.schedule", config: {} },
      { id: "notify", type: "action", role: "notify.dashboard", config: {} }
    ]
  };
  const opened = {
    id: "workflow-1",
    name: "Gmail intake",
    workflowProvider: "codex",
    workflowModel: "",
    copilotPrompt: "",
    assistantMessages: [{ role: "user", content: "Can you inspect this workflow?" }],
    updatedAt: "2026-05-15T16:00:00.000Z",
    runtime: { nextRunAt: "2026-05-15T17:00:00.000Z" },
    runHistory: [],
    nodes: [
      { id: "schedule", type: "trigger", role: "trigger.schedule", config: { daysOfWeek: ["1", "2", "3", "4", "5", "6", "0"] } },
      {
        id: "notify",
        type: "action",
        role: "notify.dashboard",
        config: {
          titlePath: "",
          messagePath: "previous.request",
          severity: "auto",
          title: "Workflow notification",
          message: ""
        }
      }
    ]
  };

  assert.equal(context.stableSettingsSnapshot(saved), context.stableSettingsSnapshot(opened));
});
