import { WorkflowPrimitive, WorkflowPrimitiveSetting } from "../shared/types";

const SELECT_PRESETS: Record<string, Array<{ value: string; label: string }>> = {
  "algorithm": [
    { value: "hmac-sha256", label: "HMAC SHA-256" },
    { value: "hmac-sha1", label: "HMAC SHA-1" },
    { value: "header-token", label: "Header token" }
  ],
  "approval type": [
    { value: "conversation", label: "Conversation approval" },
    { value: "button", label: "Button approval" },
    { value: "verified-artifact", label: "Verified artifact approval" }
  ],
  "body": [
    { value: "json", label: "JSON" },
    { value: "text", label: "Text" },
    { value: "form", label: "Form data" },
    { value: "none", label: "None" }
  ],
  "duplicate-run window": [
    { value: "none", label: "None" },
    { value: "5m", label: "5 minutes" },
    { value: "15m", label: "15 minutes" },
    { value: "30m", label: "30 minutes" },
    { value: "1h", label: "1 hour" }
  ],
  "empty-result behavior": [
    { value: "stop", label: "Stop workflow" },
    { value: "continue-empty", label: "Continue with empty output" },
    { value: "fail", label: "Fail step" }
  ],
  "encoding": [
    { value: "json", label: "JSON" },
    { value: "form-urlencoded", label: "x-www-form-urlencoded" },
    { value: "multipart", label: "Multipart form data" }
  ],
  "event types": [
    { value: "create", label: "Created" },
    { value: "modify", label: "Modified" },
    { value: "delete", label: "Deleted" },
    { value: "all", label: "All changes" }
  ],
  "failure behavior": [
    { value: "fail", label: "Fail workflow" },
    { value: "continue", label: "Continue" },
    { value: "collect-errors", label: "Collect errors" }
  ],
  "format": [
    { value: "text", label: "Text" },
    { value: "json", label: "JSON" },
    { value: "markdown", label: "Markdown" },
    { value: "binary", label: "Binary" }
  ],
  "image format": [
    { value: "png", label: "PNG" },
    { value: "jpeg", label: "JPEG" },
    { value: "webp", label: "WebP" }
  ],
  "gmail format": [
    { value: "metadata", label: "Metadata" },
    { value: "full", label: "Full message" }
  ],
  "github method": [
    { value: "GET", label: "GET" },
    { value: "POST", label: "POST" },
    { value: "PUT", label: "PUT" },
    { value: "PATCH", label: "PATCH" },
    { value: "DELETE", label: "DELETE" }
  ],
  "gitlab method": [
    { value: "GET", label: "GET" },
    { value: "POST", label: "POST" },
    { value: "PUT", label: "PUT" },
    { value: "PATCH", label: "PATCH" },
    { value: "DELETE", label: "DELETE" }
  ],
  "calendly method": [
    { value: "GET", label: "GET" },
    { value: "POST", label: "POST" },
    { value: "PUT", label: "PUT" },
    { value: "PATCH", label: "PATCH" },
    { value: "DELETE", label: "DELETE" }
  ],
  "method": [
    { value: "GET", label: "GET" },
    { value: "POST", label: "POST" },
    { value: "PUT", label: "PUT" },
    { value: "PATCH", label: "PATCH" },
    { value: "DELETE", label: "DELETE" }
  ],
  "security probe method": [
    { value: "GET", label: "GET" },
    { value: "HEAD", label: "HEAD" }
  ],
  "memory type": [
    { value: "project", label: "Project" },
    { value: "user-preference", label: "User preference" },
    { value: "decision", label: "Decision" },
    { value: "guidance", label: "Guidance" }
  ],
  "method webhook": [
    { value: "POST", label: "POST" },
    { value: "GET", label: "GET" },
    { value: "PUT", label: "PUT" }
  ],
  "normalization": [
    { value: "none", label: "None" },
    { value: "origin", label: "Origin only" },
    { value: "canonical", label: "Canonical URL" }
  ],
  "output type": [
    { value: "text", label: "Text" },
    { value: "json", label: "JSON" },
    { value: "markdown", label: "Markdown" }
  ],
  "reviewer role": [
    { value: "reviewer", label: "Reviewer" },
    { value: "security-reviewer", label: "Security reviewer" },
    { value: "code-quality-reviewer", label: "Code quality reviewer" }
  ],
  "scanner": [
    { value: "configured", label: "Configured scanner" },
    { value: "npm-audit", label: "npm audit" },
    { value: "semgrep", label: "Semgrep" }
  ],
  "severity": [
    { value: "auto", label: "Auto from run status" },
    { value: "info", label: "Info" },
    { value: "warning", label: "Warning" },
    { value: "critical", label: "Critical" }
  ],
  "severity threshold": [
    { value: "low", label: "Low" },
    { value: "medium", label: "Medium" },
    { value: "high", label: "High" },
    { value: "critical", label: "Critical" }
  ],
  "signature header": [
    { value: "x-agent-harness-signature", label: "x-agent-harness-signature" },
    { value: "x-hub-signature-256", label: "x-hub-signature-256" },
    { value: "x-signature", label: "x-signature" }
  ],
  "reportops worker action": [
    { value: "heartbeat", label: "Heartbeat" },
    { value: "event", label: "Event" },
    { value: "download-url", label: "Download URL" },
    { value: "upload-url", label: "Upload URL" },
    { value: "complete", label: "Complete" },
    { value: "wait", label: "Wait" },
    { value: "fail", label: "Fail" }
  ],
  "status code": [
    { value: "200", label: "200 OK" },
    { value: "202", label: "202 Accepted" },
    { value: "204", label: "204 No Content" },
    { value: "400", label: "400 Bad Request" }
  ],
  "source kind": [
    { value: "web", label: "Web page" },
    { value: "pdf", label: "PDF" },
    { value: "docx", label: "Word document" },
    { value: "pptx", label: "PowerPoint deck" },
    { value: "spreadsheet", label: "Spreadsheet" },
    { value: "html", label: "HTML" },
    { value: "markdown", label: "Markdown" },
    { value: "text", label: "Text" },
    { value: "image", label: "Image" },
    { value: "uploaded-file", label: "Uploaded file" }
  ],
  "source provider": [
    { value: "local-archive", label: "Local archive" },
    { value: "generic-git", label: "Generic Git" },
    { value: "github", label: "GitHub" },
    { value: "gitlab", label: "GitLab" },
    { value: "bitbucket", label: "Bitbucket" },
    { value: "dropbox", label: "Dropbox" },
    { value: "google-drive", label: "Google Drive" }
  ],
  "sandbox network policy": [
    { value: "disabled", label: "Disabled" },
    { value: "dependency-install", label: "Dependency install" },
    { value: "approved-targets", label: "Approved targets" }
  ],
  "report profile": [
    { value: "reportops-signal-scan-v1", label: "ReportOps Signal Scan" },
    { value: "reportops-launch-audit-v1", label: "ReportOps Launch Audit" },
    { value: "reportops-scale-diligence-v1", label: "ReportOps Scale Diligence" }
  ],
  "summary style": [
    { value: "short", label: "Short" },
    { value: "detailed", label: "Detailed" },
    { value: "action-items", label: "Action items" }
  ],
  "urgency": [
    { value: "normal", label: "Normal" },
    { value: "low", label: "Low" },
    { value: "critical", label: "Critical" }
  ],
  "write mode": [
    { value: "report-only", label: "Report only" },
    { value: "workspace-artifact", label: "Workspace artifact" },
    { value: "patch-bundle", label: "Patch bundle" }
  ],
  "workflow template": [
    { value: "single-agent-coding", label: "Single agent coding" },
    { value: "coding-implementation", label: "Full coding implementation" },
    { value: "research-memo", label: "Research memo" },
    { value: "browser-qa", label: "Browser QA" },
    { value: "ux-audit", label: "UX Audit" }
  ]
};

function oauthApiConnectorPrimitives(connectorId: string, label: string): WorkflowPrimitive[] {
  return [
    {
      id: `${connectorId}.api-read`,
      label: `Read ${label} API`,
      kind: "connector",
      group: label,
      description: `Call a ${label} API GET endpoint with a connected OAuth account.`,
      status: "authoring",
      toolAllowlist: [`${connectorId}:read`, "external-read"],
      configuration: ["account id", "path", "query", "required scopes", "api base url", "timeout"],
      outputContract: `${label} API response`,
      riskLevel: "medium"
    },
    {
      id: `${connectorId}.api-request`,
      label: `Advanced ${label} API request`,
      kind: "connector",
      group: label,
      description: `Advanced escape hatch for calling a ${label} API endpoint with a connected OAuth account. Prefer typed ${label} operations when available; unsafe methods require an approval preview.`,
      status: "authoring",
      toolAllowlist: [`${connectorId}:request`, "external-write"],
      configuration: ["account id", "method", "path", "query", "headers", "body", "approval preview", "required scopes", "api base url", "timeout"],
      outputContract: `${label} API response`,
      riskLevel: "high"
    }
  ];
}

export const WORKFLOW_PRIMITIVES: WorkflowPrimitive[] = [
  {
    id: "workflow.note",
    label: "Note",
    kind: "documentation",
    group: "Documentation",
    description: "Add a non-executing workflow callout for documentation or operator guidance.",
    status: "authoring",
    toolAllowlist: ["workflow:document"],
    configuration: ["body", "tone"],
    settings: [
      {
        name: "body",
        label: "Body",
        type: "textarea",
        required: false,
        placeholder: "Explain this part of the workflow."
      },
      {
        name: "tone",
        label: "Tone",
        type: "select",
        required: false,
        defaultValue: "info",
        options: [
          { value: "info", label: "Info" },
          { value: "warning", label: "Warning" },
          { value: "success", label: "Success" }
        ]
      }
    ],
    outputContract: "documentation only",
    riskLevel: "low"
  },
  {
    id: "trigger.manual",
    label: "Manual",
    kind: "trigger",
    group: "Triggers",
    description: "Start a workflow only when Run is clicked from the workflow screen.",
    status: "authoring",
    toolAllowlist: ["workflow:trigger"],
    configuration: [],
    settings: [],
    outputContract: "manual run event",
    riskLevel: "low"
  },
  {
    id: "trigger.manual-chat",
    label: "Chat message",
    kind: "trigger",
    group: "Triggers",
    description: "Start a workflow from an operator or coordinator chat request.",
    status: "authoring",
    toolAllowlist: ["workflow:trigger"],
    configuration: ["project scope"],
    outputContract: "request context",
    riskLevel: "low"
  },
  {
    id: "trigger.security-pentest",
    label: "Security pentest",
    kind: "trigger",
    group: "Triggers",
    description: "Start a scoped security assessment from coordinator chat or a repeatable target-scope form.",
    status: "authoring",
    toolAllowlist: ["workflow:trigger", "security:scope"],
    configuration: ["target urls", "authorized hosts", "excluded paths", "rate limit", "test accounts", "report profile"],
    settings: [
      {
        name: "targetUrls",
        label: "Target URLs",
        type: "textarea",
        required: true,
        placeholder: "https://staging.example.com\nhttps://api.staging.example.com/health"
      },
      {
        name: "authorizedHosts",
        label: "Authorized hosts",
        type: "textarea",
        required: true,
        placeholder: "staging.example.com\napi.staging.example.com"
      },
      {
        name: "excludedPaths",
        label: "Excluded paths",
        type: "textarea",
        placeholder: "/admin/destructive\n/billing/live"
      },
      {
        name: "rateLimitPerMinute",
        label: "Rate limit per minute",
        type: "number",
        defaultValue: 30,
        hint: "Allowed range: 1-120."
      },
      {
        name: "testAccounts",
        label: "Test accounts",
        type: "textarea",
        placeholder: "Stored secret or test-account reference only"
      },
      {
        name: "reportProfile",
        label: "Report profile",
        type: "select",
        defaultValue: "engineering",
        options: [
          { value: "engineering", label: "Engineering" },
          { value: "executive", label: "Executive" },
          { value: "audit", label: "Audit" }
        ]
      }
    ],
    outputContract: "authorized security assessment scope",
    riskLevel: "medium"
  },
  {
    id: "trigger.schedule",
    label: "Schedule",
    kind: "trigger",
    group: "Triggers",
    description: "Start a workflow on an interval, timestamp, or calendar-like cadence.",
    status: "authoring",
    toolAllowlist: ["schedule:read", "schedule:write"],
    configuration: ["interval", "timezone", "start time", "run days", "active time window", "duplicate-run window"],
    outputContract: "schedule event",
    riskLevel: "medium"
  },
  {
    id: "trigger.reportops-worker-poll",
    label: "ReportOps worker poll",
    kind: "trigger",
    group: "Triggers",
    description: "Poll the ReportOps worker API for the next queued report job with secret-backed bearer/HMAC credentials.",
    status: "authoring",
    toolAllowlist: ["reportops:worker", "external-write"],
    configuration: ["api base url", "worker id", "token secret", "hmac secret", "capability"],
    settings: [
      {
        name: "baseUrl",
        label: "API base URL",
        type: "text",
        required: false,
        placeholder: "https://api.reportops.example",
        hint: "Use the ReportOps API service URL, not the static site URL."
      },
      {
        name: "baseUrlSecretId",
        label: "API base URL secret",
        type: "text",
        required: false,
        placeholder: "reportops_api_base_url"
      },
      {
        name: "workerId",
        label: "Worker ID",
        type: "text",
        required: false,
        placeholder: "worker-local-main"
      },
      {
        name: "workerIdSecretId",
        label: "Worker ID secret",
        type: "text",
        required: false,
        placeholder: "reportops_worker_id"
      },
      {
        name: "tokenSecretId",
        label: "Token secret",
        type: "text",
        required: true,
        placeholder: "reportops_worker_api_token"
      },
      {
        name: "hmacSecretId",
        label: "HMAC secret",
        type: "text",
        required: false,
        placeholder: "reportops_worker_hmac_secret"
      },
      {
        name: "keyId",
        label: "Key ID",
        type: "text",
        required: false,
        placeholder: "worker-main-2026-06"
      },
      {
        name: "capability",
        label: "Capability",
        type: "select",
        required: false,
        options: SELECT_PRESETS["report profile"]
      }
    ],
    outputContract: "claimed ReportOps job or no-op",
    riskLevel: "high"
  },
  {
    id: "trigger.webhook",
    label: "Webhook",
    kind: "trigger",
    group: "Triggers",
    description: "Start a workflow from an inbound HTTP event with optional secret verification.",
    status: "authoring",
    toolAllowlist: ["webhook:receive"],
    configuration: ["path", "secret", "method", "payload schema"],
    settings: [
      {
        name: "path",
        label: "Webhook path",
        type: "text",
        required: true,
        placeholder: "/webhooks/workflow-name",
        hint: "Inbound URL path for this workflow trigger."
      },
      {
        name: "secret",
        label: "Webhook secret",
        type: "text",
        placeholder: "Stored secret id",
        hint: "Optional stored secret reference; do not paste raw credentials."
      },
      {
        name: "method",
        label: "Method",
        type: "select",
        defaultValue: "POST",
        options: SELECT_PRESETS.method
      },
      {
        name: "payloadSchema",
        label: "Payload schema",
        type: "textarea",
        placeholder: "{ \"type\": \"object\" }",
        hint: "Optional JSON schema-compatible structure for the inbound payload."
      }
    ],
    outputContract: "webhook payload",
    riskLevel: "medium"
  },
  {
    id: "trigger.file-watch",
    label: "File watch",
    kind: "trigger",
    group: "Triggers",
    description: "Start a workflow when a local file or directory changes.",
    status: "authoring",
    toolAllowlist: ["filesystem:watch"],
    configuration: ["path", "event types", "ignore patterns"],
    outputContract: "file event",
    riskLevel: "medium"
  },
  {
    id: "trigger.git-change",
    label: "Git change",
    kind: "trigger",
    group: "Triggers",
    description: "Start a workflow from a branch, commit, or diff event.",
    status: "authoring",
    toolAllowlist: ["repo:read"],
    configuration: ["repo path", "branch pattern", "diff scope"],
    outputContract: "git event",
    riskLevel: "low"
  },
  {
    id: "trigger.provider-health",
    label: "Provider health",
    kind: "trigger",
    group: "Triggers",
    description: "Start a workflow when provider health fails, recovers, or changes state.",
    status: "authoring",
    toolAllowlist: ["provider:health-read"],
    configuration: ["provider", "state filter", "lookback window"],
    outputContract: "provider health event",
    riskLevel: "low"
  },
  {
    id: "flow.branch",
    label: "Branch",
    kind: "flow",
    group: "Flow controls",
    description: "Route execution into one of several branches from structured conditions.",
    status: "authoring",
    toolAllowlist: ["flow:branch"],
    configuration: ["conditions", "default branch"],
    outputContract: "selected branch",
    riskLevel: "low"
  },
  {
    id: "flow.filter",
    label: "Filter",
    kind: "flow",
    group: "Flow controls",
    description: "Continue or stop a workflow based on a predicate.",
    status: "authoring",
    toolAllowlist: ["flow:filter"],
    configuration: ["predicate", "empty-result behavior"],
    outputContract: "filtered input",
    riskLevel: "low"
  },
  {
    id: "flow.merge",
    label: "Merge",
    kind: "flow",
    group: "Flow controls",
    description: "Combine outputs from multiple branches into one payload.",
    status: "authoring",
    toolAllowlist: ["flow:merge"],
    configuration: ["merge strategy", "conflict behavior"],
    outputContract: "merged payload",
    riskLevel: "low"
  },
  {
    id: "flow.loop",
    label: "Loop",
    kind: "flow",
    group: "Flow controls",
    description: "Run child steps for each item in a bounded list.",
    status: "authoring",
    toolAllowlist: ["flow:loop"],
    configuration: ["items path", "max iterations", "failure behavior"],
    outputContract: "iteration results",
    riskLevel: "medium"
  },
  {
    id: "flow.delay",
    label: "Delay",
    kind: "flow",
    group: "Flow controls",
    description: "Pause for a duration or until a timestamp.",
    status: "authoring",
    toolAllowlist: ["flow:delay"],
    configuration: ["duration", "until", "timezone"],
    outputContract: "delay completion",
    riskLevel: "low"
  },
  {
    id: "flow.retry",
    label: "Retry",
    kind: "flow",
    group: "Flow controls",
    description: "Retry a failed step with bounded attempts and backoff.",
    status: "authoring",
    toolAllowlist: ["flow:retry"],
    configuration: ["max attempts", "backoff", "retryable errors"],
    outputContract: "retry result",
    riskLevel: "medium"
  },
  {
    id: "flow.manual-approval",
    label: "Manual approval",
    kind: "approval",
    group: "Approvals",
    description: "Pause until an operator approves, rejects, or requests changes.",
    status: "authoring",
    toolAllowlist: ["approval:request"],
    configuration: ["approval type", "evidence", "timeout"],
    outputContract: "approval decision",
    riskLevel: "high"
  },
  {
    id: "workflow.run-saved",
    label: "Run saved workflow",
    kind: "workflow",
    group: "Workflows",
    description: "Trigger another saved automation workflow and pass structured parameters into its run context.",
    status: "authoring",
    toolAllowlist: ["workflow:trigger", "workflow:read"],
    configuration: ["saved workflow", "input parameters", "failure behavior"],
    settings: [
      {
        name: "workflowId",
        label: "Saved workflow",
        type: "text",
        required: true,
        placeholder: "workflow-id",
        hint: "Choose a saved automation workflow in the node settings."
      },
      {
        name: "inputPath",
        label: "Input path",
        type: "text",
        required: false,
        defaultValue: "previous",
        placeholder: "previous",
        hint: "Optional upstream object to pass into the child workflow."
      },
      {
        name: "parameters",
        label: "Parameters JSON",
        type: "textarea",
        required: false,
        placeholder: "{\"orderType\":\"signal-scan\"}",
        hint: "Optional literal JSON object merged into the child workflow input."
      },
      {
        name: "failureBehavior",
        label: "Failure behavior",
        type: "select",
        required: false,
        defaultValue: "fail",
        options: [
          { value: "fail", label: "Fail this workflow" },
          { value: "continue", label: "Continue with failed child result" }
        ]
      }
    ],
    outputContract: "saved workflow run result",
    riskLevel: "medium"
  },
  {
    id: "flow.format-output",
    label: "Format output",
    kind: "data",
    group: "Flow controls",
    description: "Normalize a step result into a selected output schema.",
    status: "authoring",
    toolAllowlist: ["data:format"],
    configuration: ["schema", "fallback behavior"],
    outputContract: "formatted output",
    riskLevel: "low"
  },
  {
    id: "http.request",
    label: "HTTP request",
    kind: "http",
    group: "HTTP",
    description: "Send a bounded HTTP request with configured method, headers, and body.",
    status: "authoring",
    toolAllowlist: ["http:request", "external-write"],
    configuration: ["method", "url", "headers", "body", "timeout"],
    outputContract: "HTTP response",
    riskLevel: "high"
  },
  {
    id: "reportops.worker-request",
    label: "ReportOps worker request",
    kind: "http",
    group: "HTTP",
    description: "Send a signed ReportOps worker API heartbeat, event, artifact URL, complete, wait, or fail request.",
    status: "authoring",
    toolAllowlist: ["reportops:worker", "external-write"],
    configuration: ["action", "api base url", "worker id", "token secret", "job id", "body"],
    settings: [
      {
        name: "action",
        label: "Action",
        type: "select",
        required: true,
        defaultValue: "heartbeat",
        options: SELECT_PRESETS["reportops worker action"]
      },
      {
        name: "baseUrl",
        label: "API base URL",
        type: "text",
        required: false,
        placeholder: "https://api.reportops.example"
      },
      {
        name: "baseUrlSecretId",
        label: "API base URL secret",
        type: "text",
        required: false,
        placeholder: "reportops_api_base_url"
      },
      {
        name: "workerId",
        label: "Worker ID",
        type: "text",
        required: false,
        placeholder: "worker-local-main"
      },
      {
        name: "workerIdSecretId",
        label: "Worker ID secret",
        type: "text",
        required: false,
        placeholder: "reportops_worker_id"
      },
      {
        name: "tokenSecretId",
        label: "Token secret",
        type: "text",
        required: true,
        placeholder: "reportops_worker_api_token"
      },
      {
        name: "hmacSecretId",
        label: "HMAC secret",
        type: "text",
        required: false,
        placeholder: "reportops_worker_hmac_secret"
      },
      {
        name: "keyId",
        label: "Key ID",
        type: "text",
        required: false,
        placeholder: "worker-main-2026-06"
      },
      {
        name: "jobId",
        label: "Job ID",
        type: "text",
        required: false,
        placeholder: "job_01J..."
      },
      {
        name: "artifactId",
        label: "Artifact ID",
        type: "text",
        required: false,
        placeholder: "artifact_01J..."
      },
      {
        name: "body",
        label: "Body",
        type: "textarea",
        required: false,
        placeholder: "{ \"status\": \"running\" }"
      }
    ],
    outputContract: "ReportOps worker API response",
    riskLevel: "high"
  },
  {
    id: "webhook.respond",
    label: "Webhook response",
    kind: "http",
    group: "HTTP",
    description: "Return a structured response to the inbound webhook caller.",
    status: "authoring",
    toolAllowlist: ["webhook:respond"],
    configuration: ["status code", "headers", "body template"],
    outputContract: "webhook response",
    riskLevel: "medium"
  },
  {
    id: "webhook.verify-signature",
    label: "Verify signature",
    kind: "http",
    group: "HTTP",
    description: "Validate HMAC or header-based webhook signatures before processing.",
    status: "authoring",
    toolAllowlist: ["webhook:verify"],
    configuration: ["secret", "signature header", "algorithm"],
    outputContract: "verification result",
    riskLevel: "medium"
  },
  {
    id: "url.parse",
    label: "Parse URL",
    kind: "http",
    group: "HTTP",
    description: "Parse, normalize, and extract URL components.",
    status: "authoring",
    toolAllowlist: ["url:parse"],
    configuration: ["url field", "normalization"],
    outputContract: "URL parts",
    riskLevel: "low"
  },
  {
    id: "form.encode",
    label: "Encode form",
    kind: "http",
    group: "HTTP",
    description: "Build form-data or x-www-form-urlencoded request bodies.",
    status: "authoring",
    toolAllowlist: ["form:encode"],
    configuration: ["encoding", "fields"],
    outputContract: "encoded form",
    riskLevel: "low"
  },
  {
    id: "gmail.search-messages",
    label: "Search Gmail",
    kind: "connector",
    group: "Gmail",
    description: "Search Gmail messages with a connected read-only OAuth account.",
    status: "authoring",
    toolAllowlist: ["gmail:read", "external-read"],
    configuration: ["account id", "query", "exact subject", "label ids", "max results"],
    outputContract: "message summaries",
    riskLevel: "medium"
  },
  {
    id: "gmail.read-message",
    label: "Read Gmail message",
    kind: "connector",
    group: "Gmail",
    description: "Read Gmail message metadata and body content with a connected read-only OAuth account.",
    status: "authoring",
    toolAllowlist: ["gmail:read", "external-read"],
    configuration: ["account id", "message id", "gmail format"],
    outputContract: "message content",
    riskLevel: "medium"
  },
  {
    id: "gmail.check-processed",
    label: "Check Gmail processed",
    kind: "connector",
    group: "Gmail",
    description: "Skip Gmail messages that were already processed by this workflow.",
    status: "authoring",
    toolAllowlist: ["gmail:state", "store:read"],
    configuration: ["account id", "message id", "namespace"],
    outputContract: "processed state",
    riskLevel: "low"
  },
  {
    id: "gmail.mark-processed",
    label: "Mark Gmail processed",
    kind: "connector",
    group: "Gmail",
    description: "Mark a Gmail message id after successful workflow handoff, optionally by applying a Gmail label.",
    status: "authoring",
    toolAllowlist: ["gmail:state", "store:write", "external-write"],
    configuration: ["account id", "label name", "message id", "namespace", "metadata", "api base url"],
    settings: [
      {
        name: "accountId",
        label: "Account",
        type: "text",
        required: true,
        hint: "Connected Gmail account."
      },
      {
        name: "labelName",
        label: "Processed label",
        type: "text",
        defaultValue: "agent-intake-processed",
        hint: "Gmail label applied after processing."
      },
      {
        name: "messageId",
        label: "Message id override",
        type: "text",
        hint: "Optional. Leave blank to use the earlier Gmail read message."
      },
      {
        name: "namespace",
        label: "Local processed state",
        type: "text",
        hint: "Optional local state bucket for repeat-processing checks."
      },
      {
        name: "metadata",
        label: "Metadata",
        type: "textarea",
        hint: "Optional receipt metadata."
      },
      {
        name: "apiBaseUrl",
        label: "Gmail API base URL",
        type: "text",
        hint: "Optional testing override. Normal Gmail connectors do not need this."
      }
    ],
    outputContract: "processed receipt",
    riskLevel: "medium"
  },
  {
    id: "email.parse-work-request",
    label: "Parse email",
    kind: "data",
    group: "Gmail",
    description: "Extract default and custom variables from email subject and body text.",
    status: "authoring",
    toolAllowlist: ["email:parse", "data:read"],
    configuration: ["project name aliases", "request aliases", "fallbacks", "custom variables"],
    settings: [
      {
        name: "projectNameFields",
        label: "Project name aliases",
        type: "text",
        required: true,
        defaultValue: "Project, Project Name",
        hint: "Names that identify the project in the email body."
      },
      {
        name: "requestFields",
        label: "Request aliases",
        type: "text",
        defaultValue: "Request, Changes, Change, Task, Instructions",
        hint: "Names that identify the actual work request."
      },
      {
        name: "defaultProjectName",
        label: "Default project name",
        type: "text",
        hint: "Used only when the email does not include a project name."
      },
      {
        name: "customFields",
        label: "Custom variables",
        type: "textarea",
        hint: "JSON array of additional extracted variables and their aliases."
      }
    ],
    outputContract: "email parser output",
    riskLevel: "low"
  },
  {
    id: "github.api-read",
    label: "Read GitHub API",
    kind: "connector",
    group: "GitHub",
    description: "Call a GitHub REST API GET endpoint with a connected OAuth account.",
    status: "authoring",
    toolAllowlist: ["github:read", "external-read"],
    configuration: ["account id", "path", "query", "required scopes", "api base url", "timeout"],
    outputContract: "GitHub API response",
    riskLevel: "medium"
  },
  {
    id: "github.api-request",
    label: "Advanced GitHub API request",
    kind: "connector",
    group: "GitHub",
    description: "Advanced escape hatch for calling a GitHub REST API endpoint with a connected OAuth account. Prefer typed GitHub operations when available; unsafe methods require an approval preview.",
    status: "authoring",
    toolAllowlist: ["github:request", "external-write"],
    configuration: ["account id", "github method", "path", "query", "headers", "body", "approval preview", "required scopes", "api base url", "timeout"],
    outputContract: "GitHub API response",
    riskLevel: "high"
  },
  {
    id: "gitlab.api-read",
    label: "Read GitLab API",
    kind: "connector",
    group: "GitLab",
    description: "Call a GitLab REST API GET endpoint with a connected OAuth account.",
    status: "authoring",
    toolAllowlist: ["gitlab:read", "external-read"],
    configuration: ["account id", "path", "query", "required scopes", "api base url", "timeout"],
    outputContract: "GitLab API response",
    riskLevel: "medium"
  },
  {
    id: "gitlab.api-request",
    label: "Advanced GitLab API request",
    kind: "connector",
    group: "GitLab",
    description: "Advanced escape hatch for calling a GitLab REST API endpoint with a connected OAuth account. Prefer typed GitLab operations when available; unsafe methods require an approval preview.",
    status: "authoring",
    toolAllowlist: ["gitlab:request", "external-write"],
    configuration: ["account id", "gitlab method", "path", "query", "headers", "body", "approval preview", "required scopes", "api base url", "timeout"],
    outputContract: "GitLab API response",
    riskLevel: "high"
  },
  {
    id: "calendly.api-read",
    label: "Read Calendly API",
    kind: "connector",
    group: "Calendly",
    description: "Call a Calendly REST API GET endpoint with a connected OAuth account.",
    status: "authoring",
    toolAllowlist: ["calendly:read", "external-read"],
    configuration: ["account id", "path", "query", "required scopes", "api base url", "timeout"],
    outputContract: "Calendly API response",
    riskLevel: "medium"
  },
  {
    id: "calendly.api-request",
    label: "Advanced Calendly API request",
    kind: "connector",
    group: "Calendly",
    description: "Advanced escape hatch for calling a Calendly REST API endpoint with a connected OAuth account. Prefer typed Calendly operations when available; unsafe methods require an approval preview.",
    status: "authoring",
    toolAllowlist: ["calendly:request", "external-write"],
    configuration: ["account id", "calendly method", "path", "query", "headers", "body", "approval preview", "required scopes", "api base url", "timeout"],
    outputContract: "Calendly API response",
    riskLevel: "high"
  },
  ...oauthApiConnectorPrimitives("google-drive", "Google Drive"),
  ...oauthApiConnectorPrimitives("google-calendar", "Google Calendar"),
  ...oauthApiConnectorPrimitives("google-chat", "Google Chat"),
  ...oauthApiConnectorPrimitives("google-meet", "Google Meet"),
  ...oauthApiConnectorPrimitives("google-docs", "Google Docs"),
  ...oauthApiConnectorPrimitives("google-sheets", "Google Sheets"),
  ...oauthApiConnectorPrimitives("google-slides", "Google Slides"),
  ...oauthApiConnectorPrimitives("google-analytics", "Google Analytics"),
  ...oauthApiConnectorPrimitives("youtube", "YouTube"),
  ...oauthApiConnectorPrimitives("slack", "Slack"),
  ...oauthApiConnectorPrimitives("jira", "Jira"),
  ...oauthApiConnectorPrimitives("microsoft-teams", "Microsoft Teams"),
  ...oauthApiConnectorPrimitives("notion", "Notion"),
  ...oauthApiConnectorPrimitives("microsoft-excel", "Microsoft Excel"),
  ...oauthApiConnectorPrimitives("discord", "Discord"),
  ...oauthApiConnectorPrimitives("linear", "Linear"),
  ...oauthApiConnectorPrimitives("stripe", "Stripe"),
  ...oauthApiConnectorPrimitives("zoom", "Zoom"),
  ...oauthApiConnectorPrimitives("spotify", "Spotify"),
  ...oauthApiConnectorPrimitives("strava", "Strava"),
  ...oauthApiConnectorPrimitives("mailchimp", "Mailchimp"),
  ...oauthApiConnectorPrimitives("bitly", "Bitly"),
  ...oauthApiConnectorPrimitives("paypal", "PayPal"),
  ...oauthApiConnectorPrimitives("shopify", "Shopify"),
  ...oauthApiConnectorPrimitives("linkedin", "LinkedIn"),
  ...oauthApiConnectorPrimitives("facebook", "Facebook"),
  ...oauthApiConnectorPrimitives("instagram", "Instagram"),
  ...oauthApiConnectorPrimitives("whatsapp", "WhatsApp"),
  ...oauthApiConnectorPrimitives("twitter-x", "Twitter / X"),
  {
    id: "apple-developer.api-read",
    label: "Read App Store Connect API",
    kind: "connector",
    group: "Apple Developer",
    description: "Call an App Store Connect API GET endpoint with the saved Apple Developer API key.",
    status: "authoring",
    toolAllowlist: ["apple-developer:read", "external-read"],
    configuration: ["path", "query", "api base url", "timeout"],
    outputContract: "App Store Connect API response",
    riskLevel: "medium"
  },
  {
    id: "apple-developer.api-request",
    label: "App Store Connect API request",
    kind: "connector",
    group: "Apple Developer",
    description: "Call an App Store Connect API endpoint with the saved Apple Developer API key.",
    status: "authoring",
    toolAllowlist: ["apple-developer:request", "external-write"],
    configuration: ["method", "path", "query", "headers", "body", "api base url", "timeout"],
    outputContract: "App Store Connect API response",
    riskLevel: "high"
  },
  {
    id: "data.json-path",
    label: "JSON path",
    kind: "data",
    group: "Data transforms",
    description: "Extract values from JSON payloads by path.",
    status: "authoring",
    toolAllowlist: ["data:read"],
    configuration: ["source", "path", "missing behavior"],
    outputContract: "extracted value",
    riskLevel: "low"
  },
  {
    id: "data.jq",
    label: "JQ transform",
    kind: "data",
    group: "Data transforms",
    description: "Apply a structured JSON transform expression.",
    status: "authoring",
    toolAllowlist: ["data:transform"],
    configuration: ["expression", "input field"],
    outputContract: "transformed JSON",
    riskLevel: "medium"
  },
  {
    id: "data.map",
    label: "Map fields",
    kind: "data",
    group: "Data transforms",
    description: "Map fields from one schema to another.",
    status: "authoring",
    toolAllowlist: ["data:map"],
    configuration: ["field mapping", "defaults"],
    outputContract: "mapped object",
    riskLevel: "low"
  },
  {
    id: "data.template",
    label: "Template",
    kind: "data",
    group: "Data transforms",
    description: "Render text or JSON from variables.",
    status: "authoring",
    toolAllowlist: ["data:template"],
    configuration: ["template", "variables", "output type"],
    outputContract: "rendered output",
    riskLevel: "low"
  },
  {
    id: "data.extract-json",
    label: "Extract JSON",
    kind: "data",
    group: "Data transforms",
    description: "Parse raw JSON or a fenced JSON block from upstream text into structured workflow data.",
    status: "authoring",
    toolAllowlist: ["data:read"],
    configuration: ["input path", "literal input"],
    settings: [
      {
        name: "inputPath",
        label: "Input path",
        type: "text",
        defaultValue: "previous.bodyText",
        placeholder: "previous.bodyText",
        hint: "Upstream text or object to parse. Gmail body workflows usually use previous.bodyText."
      },
      {
        name: "input",
        label: "Literal JSON",
        type: "textarea",
        required: false,
        placeholder: "{\"orderId\":\"ORDER-001\"}",
        hint: "Optional fallback when no input path is available."
      }
    ],
    outputContract: "parsed JSON payload",
    riskLevel: "low"
  },
  {
    id: "data.validate-schema",
    label: "Validate schema",
    kind: "data",
    group: "Data transforms",
    description: "Validate payloads against a configured JSON schema.",
    status: "authoring",
    toolAllowlist: ["data:validate"],
    configuration: ["schema", "input field", "failure behavior"],
    outputContract: "validation result",
    riskLevel: "low"
  },
  {
    id: "data.dedupe",
    label: "Dedupe",
    kind: "data",
    group: "Data transforms",
    description: "Remove duplicate list items by a configured key.",
    status: "authoring",
    toolAllowlist: ["data:dedupe"],
    configuration: ["items path", "key path"],
    outputContract: "deduped list",
    riskLevel: "low"
  },
  {
    id: "data.sort-filter",
    label: "Sort/filter",
    kind: "data",
    group: "Data transforms",
    description: "Sort and filter list or table-like data.",
    status: "authoring",
    toolAllowlist: ["data:sort-filter"],
    configuration: ["sort keys", "filters"],
    outputContract: "sorted filtered list",
    riskLevel: "low"
  },
  {
    id: "source.acquire",
    label: "Acquire source",
    kind: "tool",
    group: "Source intake",
    description: "Acquire a local archive, Git repository, or cloud-shared package into quarantine and normalize the receipt.",
    status: "authoring",
    toolAllowlist: ["source:acquire", "external-read", "filesystem:workspace-write"],
    configuration: ["source provider", "source uri", "credential reference", "max download size"],
    outputContract: "source acquisition receipt",
    riskLevel: "medium"
  },
  {
    id: "source.quarantine-inspect",
    label: "Quarantine inspect",
    kind: "tool",
    group: "Source intake",
    description: "Inspect untrusted source for archive safety, size limits, nested content, binary-heavy packages, and early quality signals before trusting it.",
    status: "authoring",
    toolAllowlist: ["source:quarantine", "filesystem:read", "filesystem:workspace-write"],
    configuration: ["source path", "max extracted size", "max file count", "max path depth", "malware scanner"],
    outputContract: "source quarantine report",
    riskLevel: "medium"
  },
  {
    id: "source.manifest",
    label: "Source manifest",
    kind: "tool",
    group: "Source intake",
    description: "Build the reusable source manifest with file counts, byte totals, languages, manifests, candidate roots, and candidate commands.",
    status: "authoring",
    toolAllowlist: ["source:manifest", "filesystem:read", "filesystem:workspace-write"],
    configuration: ["source path", "ignore patterns", "max bytes per file"],
    outputContract: "source/source-manifest.json",
    riskLevel: "low"
  },
  {
    id: "quality.preflight-inspect",
    label: "Quality preflight",
    kind: "tool",
    group: "Code",
    description: "Summarize documentation, test, lint/type, package, CI, and code-smell signals from quarantine artifacts for downstream reviewers.",
    status: "authoring",
    toolAllowlist: ["quality:preflight", "filesystem:read", "filesystem:workspace-write"],
    configuration: ["source/source-manifest.json", "source/quarantine-report.json", "sandbox/sandbox-summary.json"],
    outputContract: "quality/preflight-summary.json",
    riskLevel: "low"
  },
  {
    id: "sandbox.plan",
    label: "Sandbox plan",
    kind: "tool",
    group: "Sandbox",
    description: "Create a disposable Docker execution plan with image, mounts, commands, network policy, and resource limits.",
    status: "authoring",
    toolAllowlist: ["sandbox:plan", "filesystem:read", "filesystem:workspace-write"],
    configuration: ["source/source-manifest.json", "image", "commands", "sandbox network policy", "resource limits"],
    outputContract: "sandbox/sandbox-plan.json",
    riskLevel: "medium"
  },
  {
    id: "sandbox.run",
    label: "Run sandbox",
    kind: "tool",
    group: "Sandbox",
    description: "Run dependency install, build, test, and scan commands in a disposable Docker container with isolated writable output.",
    status: "authoring",
    toolAllowlist: ["sandbox:run", "filesystem:read", "filesystem:workspace-write"],
    configuration: ["sandbox/sandbox-plan.json", "allowed artifacts", "timeout"],
    outputContract: "sandbox/sandbox-summary.json",
    riskLevel: "high"
  },
  {
    id: "database.intake-review",
    label: "Database intake",
    kind: "tool",
    group: "Database",
    description: "Normalize database access fields and determine whether schema-only, sanitized export, staging read-only, or production approval is required.",
    status: "authoring",
    toolAllowlist: ["database:intake-review", "filesystem:workspace-write"],
    configuration: ["database access request", "approval policy"],
    outputContract: "database/access-request.json",
    riskLevel: "medium"
  },
  {
    id: "database.schema-inspect",
    label: "Schema inspect",
    kind: "tool",
    group: "Database",
    description: "Inspect schema exports or approved read-only database metadata and produce table inventory and risk notes.",
    status: "authoring",
    toolAllowlist: ["database:schema-inspect", "filesystem:read", "filesystem:workspace-write"],
    configuration: ["database/access-request.json", "schema artifact", "connection reference"],
    outputContract: "database/schema-summary.json",
    riskLevel: "high"
  },
  {
    id: "report.resolve-profile",
    label: "Resolve report profile",
    kind: "tool",
    group: "Report assembly",
    description: "Map a product order into a generic report assembly contract using a configurable profile.",
    status: "authoring",
    toolAllowlist: ["report:resolve-profile", "filesystem:read", "filesystem:workspace-write"],
    configuration: ["order artifact", "report profile"],
    settings: [
      {
        name: "orderArtifactPath",
        label: "Order artifact path",
        type: "text",
        required: true,
        defaultValue: "orders/order.json",
        placeholder: "orders/order.json"
      },
      {
        name: "profileId",
        label: "Report profile",
        type: "select",
        required: true,
        defaultValue: "reportops-signal-scan-v1",
        options: SELECT_PRESETS["report profile"]
      },
      {
        name: "templateId",
        label: "Template ID",
        type: "text",
        required: false,
        placeholder: "standard-report-v1"
      },
      {
        name: "templateArtifact",
        label: "Template artifact",
        type: "text",
        required: false,
        placeholder: "templates/report.html",
        hint: "Optional workspace artifact path for an HTML template."
      },
      {
        name: "templateUrl",
        label: "Template URL",
        type: "text",
        required: false,
        placeholder: "https://example.com/report-template.html",
        hint: "Optional HTTP(S) HTML template URL. A local template artifact takes precedence."
      },
      {
        name: "assemblyPath",
        label: "Assembly output path",
        type: "text",
        required: true,
        defaultValue: "report/assembly.json",
        placeholder: "report/assembly.json"
      }
    ],
    outputContract: "report.assembly.v1",
    riskLevel: "low"
  },
  {
    id: "report.queue-sections",
    label: "Queue report sections",
    kind: "tool",
    group: "Report assembly",
    description: "Queue standalone child workflows for each profile section and persist the child run manifest.",
    status: "authoring",
    toolAllowlist: ["report:queue-sections", "coordinator:queue", "filesystem:workspace-write"],
    configuration: ["report.assembly.v1", "input artifacts", "failure behavior"],
    outputContract: "report/child-runs.json",
    riskLevel: "medium"
  },
  {
    id: "report.collect-sections",
    label: "Collect report sections",
    kind: "tool",
    group: "Report assembly",
    description: "Wait for child workflows, collect report.section.v1 artifacts, and normalize optional blocked sections.",
    status: "authoring",
    toolAllowlist: ["report:collect-sections", "filesystem:read", "filesystem:workspace-write"],
    configuration: ["report/child-runs.json", "required sections", "timeout"],
    outputContract: "report/section-index.json",
    riskLevel: "medium"
  },
  {
    id: "report.render",
    label: "Render report",
    kind: "tool",
    group: "Report assembly",
    description: "Render section artifacts into branded HTML, PDF, summary, and verification outputs.",
    status: "authoring",
    toolAllowlist: ["report:render-html", "report:print-pdf", "report:verify", "filesystem:read", "filesystem:workspace-write"],
    configuration: ["report.assembly.v1", "report/section-index.json", "template"],
    settings: [
      {
        name: "assemblyPath",
        label: "Assembly path",
        type: "text",
        required: true,
        defaultValue: "report/assembly.json",
        placeholder: "report/assembly.json"
      },
      {
        name: "sectionIndexPath",
        label: "Section index path",
        type: "text",
        required: true,
        defaultValue: "report/section-index.json",
        placeholder: "report/section-index.json"
      },
      {
        name: "templateArtifact",
        label: "Template artifact",
        type: "text",
        required: false,
        placeholder: "templates/report.html",
        hint: "Optional workspace artifact path for an HTML template."
      },
      {
        name: "templateUrl",
        label: "Template URL",
        type: "text",
        required: false,
        placeholder: "https://example.com/report-template.html",
        hint: "Optional HTTP(S) HTML template URL. A local template artifact takes precedence."
      },
      {
        name: "htmlPath",
        label: "HTML output path",
        type: "text",
        required: true,
        defaultValue: "report/report.html",
        placeholder: "report/report.html"
      },
      {
        name: "pdfPath",
        label: "PDF output path",
        type: "text",
        required: true,
        defaultValue: "final/report.pdf",
        placeholder: "final/report.pdf"
      },
      {
        name: "summaryPath",
        label: "Summary output path",
        type: "text",
        required: true,
        defaultValue: "final/summary.md",
        placeholder: "final/summary.md"
      },
      {
        name: "includePdf",
        label: "Generate PDF",
        type: "checkbox",
        required: false,
        defaultValue: true
      },
      {
        name: "templateFetchTimeoutMs",
        label: "Template fetch timeout",
        type: "number",
        required: false,
        defaultValue: 15000
      }
    ],
    outputContract: "final/report.pdf",
    riskLevel: "low"
  },
  {
    id: "report.delivery-draft",
    label: "Delivery draft",
    kind: "tool",
    group: "Report assembly",
    description: "Create a local or Gmail draft with the generated PDF attached while leaving send approval human-controlled.",
    status: "authoring",
    toolAllowlist: ["report:delivery-draft", "filesystem:workspace-write"],
    configuration: ["delivery mode", "recipient", "subject", "attachment paths"],
    outputContract: "delivery/draft.json",
    riskLevel: "medium"
  },
  {
    id: "report.reportops-measurement-router",
    label: "ReportOps measurement router",
    kind: "tool",
    group: "Report assembly",
    description: "Select ReportOps measurements for the requested plan and attach them to section workflow requests without duplicating upstream scans.",
    status: "authoring",
    toolAllowlist: ["report:measurement-router", "filesystem:read", "filesystem:workspace-write"],
    configuration: ["report profile", "order artifact", "available artifacts"],
    settings: [
      {
        name: "profileId",
        label: "Report profile",
        type: "select",
        required: true,
        defaultValue: "reportops-signal-scan-v1",
        options: SELECT_PRESETS["report profile"]
      },
      {
        name: "orderArtifactPath",
        label: "Order artifact path",
        type: "text",
        required: true,
        defaultValue: "orders/order.json",
        placeholder: "orders/order.json"
      },
      {
        name: "availableArtifactsPath",
        label: "Available artifacts path",
        type: "text",
        required: false,
        placeholder: "report/artifact-index.json"
      },
      {
        name: "outputPath",
        label: "Measurement plan output path",
        type: "text",
        required: true,
        defaultValue: "report/measurement-plan.json",
        placeholder: "report/measurement-plan.json"
      }
    ],
    outputContract: "report/measurement-plan.json",
    riskLevel: "low"
  },
  {
    id: "ux.app-map",
    label: "UX app map",
    kind: "tool",
    group: "UX usability",
    description: "Generate a durable app map of reachable screens, states, controls, transitions, and task entry points before UX scoring.",
    status: "authoring",
    toolAllowlist: ["ux:app-map", "browser:control", "browser:dom", "browser:screenshot", "filesystem:workspace-write"],
    configuration: ["url", "viewports", "task paths", "auth state"],
    settings: [
      { name: "targetUrl", label: "Target URL", type: "text", required: true, placeholder: "https://example.com" },
      { name: "viewports", label: "Viewports", type: "text", required: false, defaultValue: "desktop,mobile", placeholder: "desktop,mobile" },
      { name: "taskPaths", label: "Task paths", type: "textarea", required: false, placeholder: "One task path per line" },
      { name: "outputPath", label: "App map output path", type: "text", required: true, defaultValue: "ux/app-map.json", placeholder: "ux/app-map.json" }
    ],
    outputContract: "ux/app-map.json",
    riskLevel: "low"
  },
  {
    id: "ux.task-run",
    label: "UX task run",
    kind: "tool",
    group: "UX usability",
    description: "Walk requested task paths from the app map and record completion, blockers, sticky spots, and evidence references.",
    status: "authoring",
    toolAllowlist: ["ux:task-run", "browser:control", "browser:dom", "browser:screenshot", "filesystem:workspace-write"],
    configuration: ["app map", "task paths", "interaction budget"],
    settings: [
      { name: "appMapPath", label: "App map path", type: "text", required: true, defaultValue: "ux/app-map.json", placeholder: "ux/app-map.json" },
      { name: "taskPathsPath", label: "Task paths path", type: "text", required: true, defaultValue: "ux/task-paths.json", placeholder: "ux/task-paths.json" },
      { name: "outputPath", label: "Task run output path", type: "text", required: true, defaultValue: "ux/task-runs.json", placeholder: "ux/task-runs.json" }
    ],
    outputContract: "ux/task-runs.json",
    riskLevel: "low"
  },
  {
    id: "ux.heuristic-eval",
    label: "UX heuristic evaluation",
    kind: "tool",
    group: "UX usability",
    description: "Score mapped task paths against usability heuristics, task-completion criteria, form recovery, content clarity, trust, and mobile usability.",
    status: "authoring",
    toolAllowlist: ["ux:heuristic-eval", "model:generate", "filesystem:read", "filesystem:workspace-write"],
    configuration: ["app map", "task run evidence", "heuristic matrix"],
    settings: [
      { name: "appMapPath", label: "App map path", type: "text", required: true, defaultValue: "ux/app-map.json", placeholder: "ux/app-map.json" },
      { name: "taskRunsPath", label: "Task runs path", type: "text", required: true, defaultValue: "ux/task-runs.json", placeholder: "ux/task-runs.json" },
      { name: "matrixOutputPath", label: "Matrix output path", type: "text", required: true, defaultValue: "ux/usability-matrix.json", placeholder: "ux/usability-matrix.json" }
    ],
    outputContract: "ux/usability-matrix.json",
    riskLevel: "low"
  },
  {
    id: "ux.accessibility-pass",
    label: "UX accessibility pass",
    kind: "tool",
    group: "UX usability",
    description: "Run WCAG-oriented operability checks against mapped task paths, including names/roles, keyboard path, focus order, and mobile/touch concerns.",
    status: "authoring",
    toolAllowlist: ["ux:accessibility", "browser:dom", "browser:control", "filesystem:read", "filesystem:workspace-write"],
    configuration: ["app map", "task run evidence", "WCAG level"],
    settings: [
      { name: "appMapPath", label: "App map path", type: "text", required: true, defaultValue: "ux/app-map.json", placeholder: "ux/app-map.json" },
      { name: "taskRunsPath", label: "Task runs path", type: "text", required: true, defaultValue: "ux/task-runs.json", placeholder: "ux/task-runs.json" },
      { name: "wcagLevel", label: "WCAG level", type: "select", required: true, defaultValue: "AA", options: [{ value: "A", label: "A" }, { value: "AA", label: "AA" }] },
      { name: "outputPath", label: "Accessibility output path", type: "text", required: true, defaultValue: "ux/accessibility-checks.json", placeholder: "ux/accessibility-checks.json" }
    ],
    outputContract: "ux/accessibility-checks.json",
    riskLevel: "low"
  },
  {
    id: "ux.screenshot-policy",
    label: "UX screenshot policy",
    kind: "tool",
    group: "UX usability",
    description: "Validate that UX screenshots are attached only to recommendations, sticky spots, blocked states, visible usability issues, or accessibility/form evidence.",
    status: "authoring",
    toolAllowlist: ["ux:screenshot-policy", "filesystem:read", "filesystem:workspace-write"],
    configuration: ["app map", "findings", "screenshot manifest"],
    settings: [
      { name: "findingsPath", label: "UX findings path", type: "text", required: true, defaultValue: "qa/findings.json", placeholder: "qa/findings.json" },
      { name: "screenshotManifestPath", label: "Screenshot manifest path", type: "text", required: false, defaultValue: "qa/evidence-manifest.json", placeholder: "qa/evidence-manifest.json" },
      { name: "outputPath", label: "Policy output path", type: "text", required: true, defaultValue: "ux/screenshot-policy.json", placeholder: "ux/screenshot-policy.json" }
    ],
    outputContract: "ux/screenshot-policy.json",
    riskLevel: "low"
  },
  {
    id: "runtime.verify-local-app",
    label: "Verify local runtime",
    kind: "tool",
    group: "Code",
    description: "Run bounded local service checks and loopback-only health probes, then store a structured runtime verification artifact.",
    status: "authoring",
    toolAllowlist: ["runtime:verify-local", "verifier:command", "filesystem:workspace-write"],
    configuration: ["start commands", "health probes", "check commands", "cleanup commands", "output path"],
    settings: [
      { name: "healthUrl", label: "Health URL", type: "text", required: false, placeholder: "http://127.0.0.1:4317/health" },
      { name: "expectedText", label: "Expected text", type: "text", required: false, placeholder: "ok" },
      { name: "outputPath", label: "Output path", type: "text", required: true, defaultValue: "runtime/verification.json", placeholder: "runtime/verification.json" }
    ],
    outputContract: "runtime/verification.json",
    riskLevel: "medium"
  },
  {
    id: "browser.capture-page",
    label: "Capture browser evidence",
    kind: "tool",
    group: "UX usability",
    description: "Capture screenshots, DOM, console, network, and accessibility evidence for a browser target after runtime health is known.",
    status: "authoring",
    toolAllowlist: ["browser:control", "browser:screenshot", "browser:dom", "browser:console", "browser:network"],
    configuration: ["target URL", "wait milliseconds", "viewports", "interactions"],
    settings: [
      { name: "targetUrl", label: "Target URL", type: "text", required: true, placeholder: "http://127.0.0.1:4317/" },
      { name: "waitMs", label: "Wait milliseconds", type: "number", required: false, defaultValue: "1000", placeholder: "1000" },
      { name: "viewports", label: "Viewports JSON", type: "textarea", required: false, placeholder: "[{\"label\":\"desktop\",\"width\":1280,\"height\":720}]" },
      { name: "interactions", label: "Interactions JSON", type: "textarea", required: false, placeholder: "[{\"action\":\"click\",\"selector\":\"button\"}]" }
    ],
    outputContract: "qa/browser-capture.json",
    riskLevel: "medium"
  },
  {
    id: "code.run-js",
    label: "Run JavaScript",
    kind: "code",
    group: "Code",
    description: "Run sandboxed JavaScript for local transforms.",
    status: "authoring",
    toolAllowlist: ["code:run-js"],
    configuration: ["source", "timeout", "input bindings"],
    outputContract: "script result",
    riskLevel: "high"
  },
  {
    id: "code.run-python",
    label: "Run Python",
    kind: "code",
    group: "Code",
    description: "Run sandboxed Python for local transforms.",
    status: "authoring",
    toolAllowlist: ["code:run-python"],
    configuration: ["source", "timeout", "input bindings"],
    outputContract: "script result",
    riskLevel: "high"
  },
  {
    id: "code.format",
    label: "Format code",
    kind: "code",
    group: "Code",
    description: "Format code with configured project formatters.",
    status: "authoring",
    toolAllowlist: ["code:format"],
    configuration: ["formatter", "paths", "write mode"],
    outputContract: "format report",
    riskLevel: "medium"
  },
  {
    id: "code.lint",
    label: "Lint code",
    kind: "code",
    group: "Code",
    description: "Run configured lint checks and return structured findings.",
    status: "authoring",
    toolAllowlist: ["code:lint"],
    configuration: ["command", "paths", "severity threshold"],
    outputContract: "lint findings",
    riskLevel: "low"
  },
  {
    id: "code.security-scan",
    label: "Security scan",
    kind: "code",
    group: "Code",
    description: "Run configured security checks and summarize findings.",
    status: "authoring",
    toolAllowlist: ["code:security-scan"],
    configuration: ["scanner", "paths", "severity threshold"],
    outputContract: "security findings",
    riskLevel: "medium"
  },
  {
    id: "security.scope-validate",
    label: "Validate scope",
    kind: "tool",
    group: "Security",
    description: "Normalize authorized hosts, target URLs, exclusions, and safety limits before any probing starts.",
    status: "authoring",
    toolAllowlist: ["security:scope", "external-read", "filesystem:workspace-write"],
    configuration: ["target urls", "authorized hosts", "excluded paths", "require https", "max requests", "max concurrency", "rate limit"],
    outputContract: "pentest scope artifact",
    riskLevel: "medium"
  },
  {
    id: "security.http-probe",
    label: "HTTP probe",
    kind: "tool",
    group: "Security",
    description: "Send a bounded GET or HEAD request to an authorized target and save response evidence.",
    status: "authoring",
    toolAllowlist: ["security:http-probe", "external-read", "filesystem:workspace-write"],
    configuration: ["url", "authorized hosts", "security probe method", "headers", "timeout"],
    outputContract: "HTTP probe evidence",
    riskLevel: "medium"
  },
  {
    id: "security.header-check",
    label: "Header check",
    kind: "tool",
    group: "Security",
    description: "Check common response security headers on an authorized target.",
    status: "authoring",
    toolAllowlist: ["security:header-check", "external-read", "filesystem:workspace-write"],
    configuration: ["url", "authorized hosts", "timeout"],
    outputContract: "security header findings",
    riskLevel: "medium"
  },
  {
    id: "security.cors-check",
    label: "CORS check",
    kind: "tool",
    group: "Security",
    description: "Check conservative CORS policy signals on an authorized target.",
    status: "authoring",
    toolAllowlist: ["security:cors-check", "external-read", "filesystem:workspace-write"],
    configuration: ["url", "authorized hosts", "origin", "timeout"],
    outputContract: "CORS findings",
    riskLevel: "medium"
  },
  {
    id: "security.secret-scan",
    label: "Secret scan",
    kind: "tool",
    group: "Security",
    description: "Run a lightweight local secret-pattern scan over selected repository files.",
    status: "authoring",
    toolAllowlist: ["security:secret-scan", "repo:read", "filesystem:workspace-write"],
    configuration: ["paths", "max bytes per file"],
    outputContract: "secret scan findings",
    riskLevel: "medium"
  },
  {
    id: "code.generate-patch",
    label: "Generate patch",
    kind: "code",
    group: "Code",
    description: "Produce a patch bundle artifact without directly mutating the repository.",
    status: "authoring",
    toolAllowlist: ["code:generate-patch", "repo:read"],
    configuration: ["scope", "output path", "verifier"],
    outputContract: "patch bundle artifact",
    riskLevel: "medium"
  },
  {
    id: "store.get",
    label: "Store get",
    kind: "storage",
    group: "Storage",
    description: "Read a namespaced value from local workflow storage.",
    status: "authoring",
    toolAllowlist: ["store:read"],
    configuration: ["namespace", "key"],
    outputContract: "stored value",
    riskLevel: "low"
  },
  {
    id: "store.set",
    label: "Store set",
    kind: "storage",
    group: "Storage",
    description: "Write a namespaced value to local workflow storage.",
    status: "authoring",
    toolAllowlist: ["store:write"],
    configuration: ["namespace", "key", "value", "ttl"],
    outputContract: "write receipt",
    riskLevel: "medium"
  },
  {
    id: "store.delete",
    label: "Store delete",
    kind: "storage",
    group: "Storage",
    description: "Delete a namespaced value from local workflow storage.",
    status: "authoring",
    toolAllowlist: ["store:write"],
    configuration: ["namespace", "key"],
    outputContract: "delete receipt",
    riskLevel: "medium"
  },
  {
    id: "store.list",
    label: "Store list",
    kind: "storage",
    group: "Storage",
    description: "List keys from local workflow storage.",
    status: "authoring",
    toolAllowlist: ["store:read"],
    configuration: ["namespace", "prefix"],
    outputContract: "key list",
    riskLevel: "low"
  },
  {
    id: "artifact.read",
    label: "Read artifact",
    kind: "storage",
    group: "Storage",
    description: "Read a workflow artifact from the run workspace.",
    status: "authoring",
    toolAllowlist: ["filesystem:read"],
    configuration: ["path", "format"],
    outputContract: "artifact content",
    riskLevel: "low"
  },
  {
    id: "artifact.write",
    label: "Write artifact",
    kind: "storage",
    group: "Storage",
    description: "Write a workflow artifact into the run workspace.",
    status: "authoring",
    toolAllowlist: ["filesystem:workspace-write"],
    configuration: ["path", "content", "format"],
    outputContract: "artifact path",
    riskLevel: "medium"
  },
  {
    id: "artifact.append",
    label: "Append artifact",
    kind: "storage",
    group: "Storage",
    description: "Append content to a workflow artifact.",
    status: "authoring",
    toolAllowlist: ["filesystem:workspace-write"],
    configuration: ["path", "content"],
    outputContract: "artifact path",
    riskLevel: "medium"
  },
  {
    id: "artifact.convert",
    label: "Convert artifact",
    kind: "storage",
    group: "Storage",
    description: "Convert artifacts between supported formats.",
    status: "authoring",
    toolAllowlist: ["artifact:convert"],
    configuration: ["input path", "output format", "output path"],
    outputContract: "converted artifact path",
    riskLevel: "medium"
  },
  {
    id: "media.generate-image",
    label: "Generate image",
    kind: "tool",
    group: "Media",
    description: "Generate a real raster image asset through a configured image-generation provider/model adapter.",
    status: "authoring",
    toolAllowlist: ["model:image-generate", "filesystem:workspace-write"],
    configuration: ["prompt", "provider", "model", "size", "format", "output path"],
    settings: [
      {
        name: "prompt",
        label: "Prompt",
        type: "textarea",
        required: true,
        placeholder: "Describe the image to generate."
      },
      {
        name: "provider",
        label: "Provider",
        type: "text",
        required: false,
        placeholder: "openai, google, stability, local, etc.",
        hint: "Choose a configured image provider when available.",
        options: [
          { value: "openai", label: "OpenAI" },
          { value: "google", label: "Google" },
          { value: "stability", label: "Stability" },
          { value: "local", label: "Local" }
        ]
      },
      {
        name: "model",
        label: "Model",
        type: "text",
        required: false,
        placeholder: "Provider-specific image model.",
        options: [
          { value: "gpt-image-1", label: "OpenAI image generation" },
          { value: "imagen-4", label: "Google Imagen" },
          { value: "stable-diffusion-xl", label: "Stable Diffusion XL" },
          { value: "local-image", label: "Local image model" }
        ]
      },
      {
        name: "size",
        label: "Size",
        type: "text",
        required: false,
        placeholder: "1024x1024",
        options: [
          { value: "1024x1024", label: "Square" },
          { value: "1536x1024", label: "Landscape" },
          { value: "1024x1536", label: "Portrait" }
        ]
      },
      {
        name: "format",
        label: "Format",
        type: "select",
        required: false,
        defaultValue: "png",
        options: SELECT_PRESETS["image format"]
      },
      {
        name: "outputPath",
        label: "Output Path",
        type: "text",
        required: false,
        placeholder: "infographics/generated.png"
      }
    ],
    outputContract: "generated image artifact",
    riskLevel: "medium"
  },
  {
    id: "media.generate-presentation",
    label: "Generate presentation",
    kind: "tool",
    group: "Media",
    description: "Generate a real editable PPTX deck through a configured presentation-generation provider/model adapter.",
    status: "authoring",
    toolAllowlist: ["model:presentation-generate", "filesystem:workspace-write"],
    configuration: ["prompt", "provider", "model", "slide count", "theme", "output path"],
    settings: [
      {
        name: "prompt",
        label: "Prompt",
        type: "textarea",
        required: true,
        placeholder: "Describe the deck to generate."
      },
      {
        name: "provider",
        label: "Provider",
        type: "text",
        required: false,
        placeholder: "openai, google, microsoft, local, etc.",
        options: [
          { value: "openai", label: "OpenAI" },
          { value: "google", label: "Google" },
          { value: "microsoft", label: "Microsoft" },
          { value: "local", label: "Local" }
        ]
      },
      {
        name: "model",
        label: "Model",
        type: "text",
        required: false,
        placeholder: "Provider-specific presentation model or workflow.",
        options: [
          { value: "presentation-agent", label: "Default presentation agent" },
          { value: "gpt-5.4", label: "GPT-5.4" },
          { value: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
          { value: "local-presentation", label: "Local presentation workflow" }
        ]
      },
      {
        name: "slideCount",
        label: "Slide Count",
        type: "number",
        required: false,
        defaultValue: 8
      },
      {
        name: "theme",
        label: "Theme",
        type: "text",
        required: false,
        placeholder: "Executive, research, product, etc.",
        options: [
          { value: "Executive", label: "Executive" },
          { value: "Research", label: "Research" },
          { value: "Product", label: "Product" },
          { value: "Technical", label: "Technical" }
        ]
      },
      {
        name: "outputPath",
        label: "Output Path",
        type: "text",
        required: false,
        placeholder: "decks/generated.pptx"
      }
    ],
    outputContract: "generated PPTX artifact",
    riskLevel: "medium"
  },
  {
    id: "research.ingest-source",
    label: "Ingest research source",
    kind: "storage",
    group: "Research",
    description: "Turn a URL, upload, image, or existing artifact into a structured research source bundle with citation targets.",
    status: "authoring",
    toolAllowlist: ["research:ingest", "external-read", "filesystem:read", "filesystem:workspace-write"],
    configuration: ["source kind", "title", "URI or path", "content", "output path"],
    settings: [
      {
        name: "kind",
        label: "Source Kind",
        type: "select",
        required: false,
        options: SELECT_PRESETS["source kind"]
      },
      {
        name: "title",
        label: "Title",
        type: "text",
        required: false,
        placeholder: "Optional readable source title."
      },
      {
        name: "uri",
        label: "URL",
        type: "text",
        required: false,
        placeholder: "https://example.com/source"
      },
      {
        name: "path",
        label: "Artifact Path",
        type: "text",
        required: false,
        placeholder: "uploads/source.pdf"
      },
      {
        name: "content",
        label: "Content",
        type: "textarea",
        required: false,
        placeholder: "Optional direct text content."
      },
      {
        name: "outputPath",
        label: "Output Path",
        type: "text",
        required: false,
        placeholder: "research/sources/source.bundle.json"
      }
    ],
    outputContract: "research source bundle",
    riskLevel: "medium"
  },
  {
    id: "research.extract-visuals",
    label: "Extract research visuals",
    kind: "storage",
    group: "Research",
    description: "Extract visual evidence records from a research source bundle and write a visual manifest.",
    status: "authoring",
    toolAllowlist: ["research:extract-visuals", "filesystem:read", "filesystem:workspace-write"],
    configuration: ["bundle path", "output path"],
    settings: [
      {
        name: "bundlePath",
        label: "Bundle Path",
        type: "text",
        required: true,
        placeholder: "research/sources/source.bundle.json"
      },
      {
        name: "outputPath",
        label: "Output Path",
        type: "text",
        required: false,
        placeholder: "research/sources/source.visuals.json"
      }
    ],
    outputContract: "visual evidence manifest",
    riskLevel: "medium"
  },
  {
    id: "research.classify-visual",
    label: "Classify research visual",
    kind: "data",
    group: "Research",
    description: "Classify source visuals as evidence, context, or noise so agents use useful figures and ignore decoration.",
    status: "authoring",
    toolAllowlist: ["research:classify-visual", "filesystem:read", "filesystem:workspace-write"],
    configuration: ["bundle path", "minimum evidence score", "output path"],
    settings: [
      {
        name: "bundlePath",
        label: "Bundle Path",
        type: "text",
        required: false,
        placeholder: "research/sources/source.bundle.json"
      },
      {
        name: "minEvidenceScore",
        label: "Minimum Evidence Score",
        type: "number",
        required: false,
        defaultValue: 0.7
      },
      {
        name: "outputPath",
        label: "Output Path",
        type: "text",
        required: false,
        placeholder: "research/visuals/classified.json"
      }
    ],
    outputContract: "classified visual evidence",
    riskLevel: "low"
  },
  {
    id: "research.analyze-visual",
    label: "Analyze research visual",
    kind: "tool",
    group: "Research",
    description: "Analyze one source visual and return a citation-ready visual evidence summary.",
    status: "authoring",
    toolAllowlist: ["research:analyze-visual", "vision:analyze", "filesystem:read", "filesystem:workspace-write"],
    configuration: ["bundle path", "visual id", "prompt", "output path"],
    settings: [
      {
        name: "bundlePath",
        label: "Bundle Path",
        type: "text",
        required: false,
        placeholder: "research/sources/source.bundle.json"
      },
      {
        name: "visualId",
        label: "Visual ID",
        type: "text",
        required: false,
        placeholder: "source_visual_1"
      },
      {
        name: "prompt",
        label: "Prompt",
        type: "textarea",
        required: false,
        placeholder: "Optional visual analysis instructions."
      },
      {
        name: "outputPath",
        label: "Output Path",
        type: "text",
        required: false,
        placeholder: "research/visual-analysis/visual.json"
      }
    ],
    outputContract: "visual analysis with citation target",
    riskLevel: "medium"
  },
  {
    id: "research.create-asset",
    label: "Create research asset",
    kind: "storage",
    group: "Research",
    description: "Create a cited research brief, PDF brief, Q&A sheet, study guide, editable slide deck, visual infographic, or draft article from run artifacts.",
    status: "authoring",
    toolAllowlist: ["workspace-write"],
    configuration: ["type", "request", "source paths", "output path"],
    settings: [
      {
        name: "type",
        label: "Type",
        type: "select",
        required: true,
        defaultValue: "brief",
        options: [
          { value: "brief", label: "Brief" },
          { value: "pdf-brief", label: "PDF Brief" },
          { value: "qa-sheet", label: "Q&A Sheet" },
          { value: "study-guide", label: "Study Guide" },
          { value: "slide-outline", label: "Slide Deck" },
          { value: "infographic", label: "Infographic" },
          { value: "draft-article", label: "Draft Article" }
        ]
      },
      {
        name: "request",
        label: "Request",
        type: "textarea",
        required: false,
        placeholder: "Optional instructions for shaping the asset."
      },
      {
        name: "sourcePaths",
        label: "Source Paths",
        type: "textarea",
        required: false,
        placeholder: "Optional artifact paths, one per line."
      },
      {
        name: "outputPath",
        label: "Output Path",
        type: "text",
        required: false,
        placeholder: "Optional custom artifact path."
      }
    ],
    outputContract: "research asset artifact",
    riskLevel: "medium"
  },
  {
    id: "notify.dashboard",
    label: "Dashboard notification",
    kind: "notification",
    group: "Notifications",
    description: "Create an in-app dashboard notification.",
    status: "authoring",
    toolAllowlist: ["notify:dashboard"],
    configuration: ["title", "message", "severity"],
    outputContract: "notification receipt",
    riskLevel: "low"
  },
  {
    id: "gmail.create-draft",
    label: "Create Gmail draft",
    kind: "connector",
    group: "Gmail",
    description: "Create a Gmail draft through a connected OAuth account without sending it.",
    status: "authoring",
    toolAllowlist: ["gmail:draft", "external-write"],
    configuration: ["account id", "to", "subject", "body text", "body html"],
    outputContract: "gmail draft receipt",
    riskLevel: "high"
  },
  {
    id: "notify.email-draft",
    label: "Email draft",
    kind: "notification",
    group: "Notifications",
    description: "Create an email draft without sending it.",
    status: "authoring",
    toolAllowlist: ["notify:email-draft"],
    configuration: ["to", "subject", "body", "attachments"],
    outputContract: "draft reference",
    riskLevel: "high"
  },
  {
    id: "notify.webhook",
    label: "Outbound webhook",
    kind: "notification",
    group: "Notifications",
    description: "Send a structured outbound webhook notification.",
    status: "authoring",
    toolAllowlist: ["notify:webhook", "external-write"],
    configuration: ["url", "headers", "payload"],
    outputContract: "delivery result",
    riskLevel: "high"
  },
  {
    id: "notify.system",
    label: "System notification",
    kind: "notification",
    group: "Notifications",
    description: "Create a local system notification.",
    status: "authoring",
    toolAllowlist: ["notify:system"],
    configuration: ["title", "message", "urgency"],
    outputContract: "notification receipt",
    riskLevel: "low"
  },
  {
    id: "notify.summary",
    label: "Summary notification",
    kind: "notification",
    group: "Notifications",
    description: "Summarize workflow results into a notification payload.",
    status: "authoring",
    toolAllowlist: ["notify:summary", "model:generate"],
    configuration: ["summary style", "input artifacts", "destination"],
    outputContract: "summary payload",
    riskLevel: "medium"
  },
  {
    id: "agent.delegate",
    label: "Agent",
    kind: "agent",
    group: "AI",
    description: "Run a generic workflow agent with selected role, model, tools, memory, and output.",
    status: "authoring",
    toolAllowlist: ["run:queue"],
    configuration: ["role", "objective", "inputs", "dependencies"],
    outputContract: "agent result",
    riskLevel: "medium"
  },
  {
    id: "coordinator.queue-from-request",
    label: "Queue coordinator work",
    kind: "coordinator",
    group: "AI",
    description: "Hand a structured workflow request to the coordinator so it can queue agent work.",
    status: "authoring",
    toolAllowlist: ["run:queue", "coordinator:queue"],
    configuration: ["project name", "project path", "request", "workflow template"],
    outputContract: "queued run reference",
    riskLevel: "medium"
  },
  {
    id: "agent.ask",
    label: "Ask agent",
    kind: "agent",
    group: "AI",
    description: "Ask a model-backed agent for structured output.",
    status: "authoring",
    toolAllowlist: ["model:generate"],
    configuration: ["provider", "model", "prompt", "output schema"],
    outputContract: "model response",
    riskLevel: "medium"
  },
  {
    id: "agent.classifier",
    label: "Classifier",
    kind: "agent",
    group: "AI",
    description: "Classify structured input into configured labels using a selected model.",
    status: "authoring",
    toolAllowlist: ["model:generate"],
    configuration: ["provider", "model", "labels", "input field"],
    outputContract: "classification result",
    riskLevel: "low"
  },
  {
    id: "agent.extractor",
    label: "Extractor",
    kind: "agent",
    group: "AI",
    description: "Extract structured fields from text or documents.",
    status: "authoring",
    toolAllowlist: ["model:generate", "data:read"],
    configuration: ["provider", "model", "schema", "input field"],
    outputContract: "structured extraction",
    riskLevel: "low"
  },
  {
    id: "agent.summarizer",
    label: "Summarizer",
    kind: "agent",
    group: "AI",
    description: "Summarize upstream content into text, markdown, or structured JSON.",
    status: "authoring",
    toolAllowlist: ["model:generate"],
    configuration: ["provider", "model", "summary style", "input artifacts"],
    outputContract: "summary payload",
    riskLevel: "low"
  },
  {
    id: "agent.researcher",
    label: "Researcher",
    kind: "agent",
    group: "AI",
    description: "Run a research-oriented agent with web, memory, and citation tooling.",
    status: "authoring",
    toolAllowlist: ["model:generate", "web:search", "web:fetch", "citation:extract", "memory:search", "research:ingest", "external-read", "filesystem:read", "filesystem:workspace-write"],
    configuration: ["provider", "model", "topic", "citation style"],
    outputContract: "research memo",
    riskLevel: "medium"
  },
  {
    id: "agent.coordinator-handoff",
    label: "Coordinator handoff",
    kind: "agent",
    group: "AI",
    description: "Prepare a structured handoff for the coordinator from upstream workflow output.",
    status: "authoring",
    toolAllowlist: ["coordinator:queue", "run:queue"],
    configuration: ["project name", "project path", "request", "workflow template"],
    outputContract: "coordinator handoff request",
    riskLevel: "medium"
  },
  {
    id: "agent.review",
    label: "Agent review",
    kind: "agent",
    group: "AI",
    description: "Run a reviewer profile over workflow artifacts.",
    status: "authoring",
    toolAllowlist: ["model:generate", "filesystem:read"],
    configuration: ["reviewer role", "artifact paths", "rubric"],
    outputContract: "review findings",
    riskLevel: "medium"
  },
  {
    id: "agent.qa-browser",
    label: "Browser QA agent",
    kind: "agent",
    group: "AI",
    description: "Run browser capture and visual QA analysis through a capable agent profile.",
    status: "authoring",
    toolAllowlist: ["browser:control", "browser:screenshot", "browser:dom", "browser:console", "browser:network", "vision:analyze"],
    configuration: ["url", "viewports", "interactions", "role"],
    outputContract: "browser QA report",
    riskLevel: "medium"
  },
  {
    id: "agent.qa-security",
    label: "Security QA agent",
    kind: "agent",
    group: "AI",
    description: "Run security and best-practices review through a QA agent profile.",
    status: "authoring",
    toolAllowlist: ["repo:read", "repo:check", "verifier:command", "model:generate"],
    configuration: ["scope", "standards", "severity threshold"],
    outputContract: "security QA report",
    riskLevel: "medium"
  },
  {
    id: "agent.memory-write",
    label: "Write memory",
    kind: "agent",
    group: "AI",
    description: "Write selected durable memory with policy and review boundaries.",
    status: "authoring",
    toolAllowlist: ["memory:write"],
    configuration: ["memory type", "scope", "content", "confidence"],
    outputContract: "memory record",
    riskLevel: "medium"
  }
];

export function listWorkflowPrimitives(): WorkflowPrimitive[] {
  return WORKFLOW_PRIMITIVES.map((primitive) => ({
    ...primitive,
    toolAllowlist: [...primitive.toolAllowlist],
    configuration: [...primitive.configuration],
    settings: primitive.settings ? cloneSettings(primitive.settings) : primitive.configuration.map(configurationSetting)
  }));
}

function cloneSettings(settings: WorkflowPrimitiveSetting[]): WorkflowPrimitiveSetting[] {
  return settings.map((setting) => ({
    ...setting,
    options: setting.options ? setting.options.map((option) => ({ ...option })) : undefined
  }));
}

function configurationSetting(label: string): WorkflowPrimitiveSetting {
  const name = settingName(label);
  const options = selectOptionsFor(label);
  const type = options ? "select" : settingType(label);
  return {
    name,
    label: titleCase(label),
    type,
    required: requiredSetting(label),
    defaultValue: defaultValueFor(label, type, options),
    options,
    placeholder: placeholderFor(label),
    hint: hintFor(label)
  };
}

function settingName(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+(.)/g, (_match, char: string) => char.toUpperCase())
    .replace(/[^a-zA-Z0-9]/g, "");
}

function titleCase(value: string): string {
  return value.replace(/\b\w/g, (char) => char.toUpperCase());
}

function selectOptionsFor(label: string): Array<{ value: string; label: string }> | undefined {
  const normalized = label.toLowerCase();
  if (normalized === "method") {
    return SELECT_PRESETS.method;
  }
  if (normalized === "severity") {
    return SELECT_PRESETS.severity;
  }
  return SELECT_PRESETS[normalized];
}

function settingType(label: string): WorkflowPrimitiveSetting["type"] {
  const normalized = label.toLowerCase();
  if (
    normalized.includes("body") ||
    normalized.includes("content") ||
    normalized.includes("expression") ||
    normalized.includes("headers") ||
    normalized.includes("interactions") ||
    normalized.includes("mapping") ||
    normalized.includes("payload") ||
    normalized.includes("schema") ||
    normalized.includes("source") ||
    normalized.includes("standards") ||
    normalized.includes("template") ||
    normalized.includes("variables")
  ) {
    return "textarea";
  }
  if (
    normalized.includes("attempts") ||
    normalized.includes("confidence") ||
    normalized.includes("iterations") ||
    normalized.includes("timeout") ||
    normalized.includes("ttl")
  ) {
    return "number";
  }
  return "text";
}

function requiredSetting(label: string): boolean {
  const normalized = label.toLowerCase();
  return [
    "body",
    "content",
    "conversation",
    "key",
    "method",
    "namespace",
    "path",
    "predicate",
    "prompt",
    "role",
    "source",
    "template",
    "title",
    "url"
  ].some((token) => normalized === token || normalized.includes(token));
}

function defaultValueFor(
  label: string,
  type: WorkflowPrimitiveSetting["type"],
  options?: Array<{ value: string; label: string }>
): string | number | boolean | undefined {
  const normalized = label.toLowerCase();
  if (type === "select") {
    return options?.[0]?.value;
  }
  if (type === "number") {
    if (normalized.includes("timeout")) return 30000;
    if (normalized.includes("attempts")) return 3;
    if (normalized.includes("iterations")) return 100;
    if (normalized.includes("confidence")) return 0.8;
    if (normalized.includes("ttl")) return 0;
  }
  return undefined;
}

function placeholderFor(label: string): string | undefined {
  const normalized = label.toLowerCase();
  if (normalized.includes("url")) return "https://example.com";
  if (normalized.includes("path")) return "payload.items";
  if (normalized.includes("template")) return "Hello {{name}}";
  if (normalized.includes("predicate")) return "status == 'ready'";
  if (normalized.includes("schema")) return "{ \"type\": \"object\" }";
  if (normalized.includes("headers")) return "{ \"content-type\": \"application/json\" }";
  if (normalized.includes("body")) return "{ \"ok\": true }";
  return undefined;
}

function hintFor(label: string): string | undefined {
  const normalized = label.toLowerCase();
  if (normalized.includes("schema")) return "Use JSON schema-compatible structure.";
  if (normalized.includes("secret")) return "Reference a stored secret; do not paste raw credentials.";
  if (normalized.includes("timeout")) return "Milliseconds.";
  if (normalized.includes("ttl")) return "Seconds; 0 means no expiration.";
  return undefined;
}
