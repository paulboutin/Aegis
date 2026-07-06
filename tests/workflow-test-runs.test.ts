import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { ModelGateway, ModelGatewayRequest } from "../src/model-runtime";
import { buildWorkflowOAuthApiToolInputForTest, createHarnessService } from "../src/orchestrator";
import { closeServer, listen } from "./http-server-fixture";

async function createTestBaseDir(): Promise<string> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-workflow-test-"));
  await fs.mkdir(path.join(baseDir, "workflows"), { recursive: true });
  await fs.cp(path.resolve(process.cwd(), "src", "skills", "manifests"), path.join(baseDir, "src", "skills", "manifests"), { recursive: true });
  return baseDir;
}

async function readRequestBody(request: http.IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

function encodeBase64Url(value: string): string {
  return Buffer.from(value, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function minimalSourceManifest(rootPath: string): Record<string, unknown> {
  return {
    schemaVersion: "source.manifest.v1",
    rootPath,
    fileCount: 1,
    totalBytes: 64,
    languages: [
      { language: "JSON", fileCount: 1, bytes: 64 }
    ],
    packageManifests: [
      { path: "package.json", kind: "node-package" }
    ],
    candidateRoots: [
      { path: ".", reason: "node-package manifest" }
    ],
    candidateBuildCommands: [
      { command: "npm run build", cwd: ".", reason: "package.json defines a build script." }
    ],
    buildPlan: {
      status: "ready",
      findings: []
    },
    binaryFiles: [],
    nestedArchives: [],
    executableFiles: [],
    contentTypes: [
      { mimeType: "application/json", fileCount: 1, bytes: 64 }
    ]
  };
}

function failedSandboxResult(): Record<string, unknown> {
  return {
    schemaVersion: "sandbox.result.v1",
    status: "failed",
    exitCode: 125,
    image: "node:26-alpine",
    commands: ["npm run build"],
    artifactPaths: ["dist", "build", "coverage"],
    collectedArtifacts: [],
    logPath: "sandbox/logs/sandbox.log",
    resultPath: "sandbox/sandbox-result.json",
    summaryPath: "sandbox/sandbox-summary.json",
    networkPolicy: {
      requested: "none",
      effectiveDockerNetwork: "none",
      staticInspectionNetworkDisabled: true
    },
    resourceLimits: {
      cpus: 1,
      memory: "768m",
      pidsLimit: 256,
      timeoutMs: 120000,
      readOnlyRootFilesystem: true,
      sourceMount: "read-only",
      outputMount: "declared-artifacts-only",
      ephemeralWritableMounts: ["/tmp", "/work"],
      dockerSocketMounted: false,
      secretsInjected: false,
      runAsNonRoot: true
    },
    dockerReadiness: {
      status: "daemon-unavailable",
      ok: false,
      command: "docker",
      detail: "Cannot connect to the Docker daemon."
    },
    durationMs: 10,
    error: "Docker daemon unavailable."
  };
}

test("workflow OAuth API defaults preserve configured approval previews", () => {
  const approvalPreview = {
    connectorId: "github",
    method: "POST",
    path: "/repos/example/repo/issues",
    summary: "Create a GitHub issue in example/repo."
  };

  const toolInput = buildWorkflowOAuthApiToolInputForTest(
    "github",
    "github.api-request",
    {},
    {
      accountId: "acct-github",
      method: "POST",
      path: "/repos/example/repo/issues",
      body: { title: "Follow up" },
      approvalPreview
    }
  );

  assert.deepEqual(toolInput.approvalPreview, approvalPreview);
  assert.equal(toolInput.method, "POST");
  assert.equal(toolInput.path, "/repos/example/repo/issues");
});

test("workflow draft test run executes email parser and coordinator handoff nodes", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const result = await service.testWorkflowDraft({
      name: "Email work request",
      projectPath,
      nodes: [
        {
          id: "node-trigger",
          role: "trigger",
          label: "Trigger"
        },
        {
          id: "node-parse",
          role: "email.parse-work-request",
          label: "Parse email",
          config: {
            subject: "Agent work",
            body: [
              "Project: Aegis",
              `Project Path: ${projectPath}`,
              "Workflow Template: single-agent-coding",
              "Request:",
              "Update the dashboard workflow test UI."
            ].join("\n")
          }
        },
        {
          id: "node-queue",
          role: "coordinator.queue-from-request",
          label: "Queue coordinator"
        }
      ]
    });

    assert.equal(result.status, "passed");
    assert.equal(result.nodes[0].status, "skipped");
    assert.equal(result.nodes[1].status, "passed");
    assert.equal(result.nodes[2].status, "passed");
    assert.equal(result.queuedRunIds.length, 1);
    const queued = service.getRun(result.queuedRunIds[0]).run;
    assert.equal(queued.workflowTemplateId, "single-agent-coding");
    assert.equal(queued.repoPath, projectPath);
    assert.match(queued.goal, /Update the dashboard workflow test UI/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow draft test run maps runtime verifier health settings and gates blockers", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  const runtimeServer = http.createServer((request, response) => {
    if (request.url === "/health") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ ok: true }));
      return;
    }
    response.writeHead(404, { "content-type": "text/plain" });
    response.end("not found");
  });
  const runtimeBaseUrl = await listen(runtimeServer);
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const passed = await service.testWorkflowDraft({
      name: "Runtime verifier pass",
      projectPath,
      nodes: [
        {
          id: "node-runtime",
          role: "runtime.verify-local-app",
          label: "Verify runtime",
          config: {
            healthUrl: `${runtimeBaseUrl}/health`,
            expectedText: "\"ok\":true",
            maxValidationAttempts: 1
          }
        }
      ]
    });
    const runtimeNode = passed.nodes.find((node) => node.nodeId === "node-runtime");
    assert.equal(passed.status, "passed");
    assert.equal(runtimeNode?.status, "passed");
    assert.equal((runtimeNode?.output as { status?: string } | undefined)?.status, "passed");
    assert.ok((runtimeNode?.output as { artifactPaths?: string[] } | undefined)?.artifactPaths?.includes("runtime/verification.json"));

    const blocked = await service.testWorkflowDraft({
      name: "Runtime verifier blocked",
      projectPath,
      nodes: [
        {
          id: "node-runtime",
          role: "runtime.verify-local-app",
          label: "Verify runtime",
          config: {
            healthUrl: "https://example.com/health",
            maxValidationAttempts: 1
          }
        }
      ]
    });
    const blockedNode = blocked.nodes.find((node) => node.nodeId === "node-runtime");
    assert.equal(blocked.status, "failed");
    assert.equal(blockedNode?.status, "failed");
    assert.match(blockedNode?.error ?? "", /runtime\.verify-local-app returned status blocked/i);
    assert.match(blockedNode?.error ?? "", /loopback or localhost/);
  } finally {
    service.close();
    await closeServer(runtimeServer);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow draft test run maps browser capture target settings", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const result = await service.testWorkflowDraft({
      name: "Browser capture mapping",
      projectPath,
      nodes: [
        {
          id: "node-browser",
          role: "browser.capture-page",
          label: "Capture browser",
          config: {
            targetUrl: "ftp://example.com/page",
            waitMs: 250
          }
        }
      ]
    });
    const node = result.nodes.find((item) => item.nodeId === "node-browser");
    assert.equal(result.status, "failed");
    assert.equal(node?.status, "failed");
    assert.deepEqual(node?.input, {
      targetUrl: "ftp://example.com/page",
      waitMs: 250,
      url: "ftp://example.com/page"
    });
    assert.match(node?.error ?? "", /Unsupported browser capture URL protocol: ftp:/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("legacy workflow test artifacts can be opened without a run row", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, { autoRun: false });
  const runId = "wftest_legacy-artifact";
  const artifactPath = "notifications/summary.json";

  try {
    await fs.mkdir(path.join(baseDir, ".agent-harness", "runs", runId, "notifications"), { recursive: true });
    await fs.writeFile(path.join(baseDir, ".agent-harness", "runs", runId, artifactPath), JSON.stringify({ title: "Legacy summary" }, null, 2), "utf8");

    const artifact = await service.readArtifact(runId, artifactPath);
    const index = await service.getArtifactIndex(runId);

    assert.equal(artifact.path, artifactPath);
    assert.match(artifact.content, /Legacy summary/);
    assert.ok(index.artifacts.some((item) => item.path === artifactPath));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow draft run failure notifications include the failed node error", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const result = await service.testWorkflowDraft({
      name: "Missing Gmail connector",
      projectPath: baseDir,
      nodes: [
        {
          id: "node-search",
          role: "gmail.search-messages",
          label: "Search Gmail",
          config: {
            accountId: "oauth_missing",
            query: "in:inbox",
            maxResults: 1
          }
        }
      ]
    });

    assert.equal(result.status, "failed");
    const failedTrace = service
      .listRecentTraceEvents(10)
      .find((event) => event.runId === result.id && event.type === "run.failed");
    assert.equal(failedTrace?.payload.error, "OAuth connector account not found: oauth_missing");
    assert.equal(failedTrace?.payload.failedNodeId, "node-search");
    assert.equal(failedTrace?.payload.failedNodeRole, "gmail.search-messages");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator handoff maps fields from previous structured output", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const result = await service.testWorkflowDraft({
      name: "Mapped coordinator handoff",
      projectPath,
      nodes: [
        {
          id: "node-parse",
          role: "email.parse-work-request",
          label: "Parse email",
          config: {
            subject: "Mapped work",
            body: [
              "Project: Mapped Project",
              `Project Path: ${projectPath}`,
              "Workflow Template: single-agent-coding",
              "Request:",
              "Run the mapped coordinator task."
            ].join("\n")
          }
        },
        {
          id: "node-queue",
          role: "coordinator.queue-from-request",
          label: "Queue coordinator",
          config: {
            projectNamePath: "previous.projectName",
            projectPathPath: "previous.projectPath",
            requestPath: "previous.request",
            workflowTemplatePath: "previous.workflowTemplateId",
            workflowTemplate: "single-agent-analysis"
          }
        }
      ]
    });

    assert.equal(result.status, "passed");
    assert.deepEqual(result.nodes.map((node) => node.status), ["passed", "passed"]);
    assert.equal(result.queuedRunIds.length, 1);
    const queued = service.getRun(result.queuedRunIds[0]).run;
    assert.equal(queued.workflowTemplateId, "single-agent-analysis");
    assert.equal(queued.repoPath, projectPath);
    assert.match(queued.goal, /mapped coordinator task/i);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator handoff skips invalid parsed email instead of queueing raw body text", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const result = await service.testWorkflowDraft({
      name: "Marketing email intake",
      projectPath,
      nodes: [
        {
          id: "node-parse",
          role: "email.parse-work-request",
          label: "Parse email",
          config: {
            subject: "Pueblo Life May Updates !!",
            body: "Thank you all for an incredible weekend. Online Store."
          }
        },
        {
          id: "node-queue",
          role: "coordinator.queue-from-request",
          label: "Queue coordinator",
          config: {
            projectNamePath: "previous.projectName",
            requestPath: "previous.bodyText",
            workflowTemplate: "single-agent-coding",
            requestExternalWrite: true
          }
        },
        {
          id: "node-mark",
          role: "gmail.mark-processed",
          label: "Mark processed",
          config: {
            accountId: "oauth-read",
            messageId: "msg-1",
            labelName: "agent-intake-processed"
          }
        }
      ]
    });

    assert.equal(result.status, "passed");
    assert.equal(result.nodes[0].status, "passed");
    assert.equal((result.nodes[0].output as { valid?: boolean }).valid, false);
    assert.equal(result.nodes[1].status, "skipped");
    assert.match(String((result.nodes[1].output as { reason?: string }).reason ?? ""), /No project name was found/);
    assert.equal(result.nodes[2].status, "skipped");
    assert.equal(result.queuedRunIds.length, 0);
    assert.equal(result.deferredGmailProcessedMarkers?.length ?? 0, 0);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("gmail read resolves message id from previous search output", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, { autoRun: false });
  const tokenServer = http.createServer(async (_request, response) => {
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({ access_token: "gmail-token", token_type: "Bearer", expires_in: 3600 }));
  });
  const gmailServer = http.createServer(async (request, response) => {
    response.setHeader("content-type", "application/json");
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (url.pathname.endsWith("/messages") && request.method === "GET") {
      response.end(JSON.stringify({
        messages: [
          { id: "msg-1", threadId: "thread-1", labelIds: ["INBOX"] },
          { id: "msg-2", threadId: "thread-2", labelIds: ["INBOX"] }
        ],
        resultSizeEstimate: 2
      }));
      return;
    }
    if (url.pathname.endsWith("/messages/msg-1") && request.method === "GET") {
      response.end(JSON.stringify({
        id: "msg-1",
        threadId: "thread-1",
        payload: {
          mimeType: "text/plain",
          headers: [{ name: "Subject", value: "Updates" }],
          body: { data: encodeBase64Url("Project: TestSite\nRequest: Run this intake task.") }
        }
      }));
      return;
    }
    if (url.pathname.endsWith("/messages/msg-2") && request.method === "GET") {
      response.end(JSON.stringify({
        id: "msg-2",
        threadId: "thread-2",
        payload: {
          mimeType: "text/plain",
          headers: [{ name: "Subject", value: "Pueblo Life May Updates !!" }],
          body: { data: encodeBase64Url("Marketing message.") }
        }
      }));
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ error: "not found" }));
  });

  const tokenEndpoint = await listen(tokenServer);
  const gmailBaseUrl = await listen(gmailServer);
  try {
    const start = await service.startOAuthAuthorization({
      connectorId: "gmail",
      clientId: "client-id",
      clientSecret: "client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      authorizationEndpoint: "https://accounts.example.test/oauth",
      tokenEndpoint,
      scopes: ["https://www.googleapis.com/auth/gmail.readonly"]
    });
    const connected = await service.completeOAuthAuthorization({
      state: start.account.state,
      code: "auth-code",
      accountEmail: "agent@example.com"
    });

    const result = await service.testWorkflowDraft({
      name: "Gmail direct intake",
      projectPath: baseDir,
      nodes: [
        {
          id: "node-search",
          role: "gmail.search-messages",
          label: "Search Gmail",
          config: {
            accountId: connected.id,
            query: "subject:Updates",
            exactSubject: "Updates",
            labelIds: "INBOX",
            maxResults: 1,
            apiBaseUrl: gmailBaseUrl
          }
        },
        {
          id: "node-read",
          role: "gmail.read-message",
          label: "Read Gmail",
          config: {
            accountId: connected.id,
            messageId: "previous.messageId",
            gmailFormat: "full",
            apiBaseUrl: gmailBaseUrl
          }
        }
      ]
    });

    assert.equal(result.status, "passed");
    assert.deepEqual(result.nodes.map((node) => node.status), ["passed", "passed"]);
    assert.equal((result.nodes[1].input as { messageId?: string }).messageId, "msg-1");
  } finally {
    service.close();
    await closeServer(tokenServer);
    await closeServer(gmailServer);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("dashboard notification maps message from queued coordinator output", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const result = await service.testWorkflowDraft({
      name: "Mapped notification",
      projectPath,
      nodes: [
        {
          id: "node-parse",
          role: "email.parse-work-request",
          label: "Parse email",
          config: {
            subject: "Mapped notification",
            body: [
              "Project: Notification Project",
              `Project Path: ${projectPath}`,
              "Workflow Template: single-agent-coding",
              "Request:",
              "Notify with the queued coordinator request."
            ].join("\n")
          }
        },
        {
          id: "node-queue",
          role: "coordinator.queue-from-request",
          label: "Queue coordinator",
          config: {
            projectPathPath: "previous.projectPath",
            requestPath: "previous.request"
          }
        },
        {
          id: "node-notify",
          role: "notify.dashboard",
          label: "Dashboard notification",
          config: {
            title: "Coordinator queued",
            messagePath: "previous.request",
            severity: "auto"
          }
        }
      ]
    });

    assert.equal(result.status, "passed");
    assert.deepEqual(result.nodes.map((node) => node.status), ["passed", "passed", "passed"]);
    const notification = result.nodes[2].output as { message?: string; severity?: string; assetPath?: string } | undefined;
    assert.match(notification?.message ?? "", /queued coordinator request/);
    assert.equal(notification?.severity, "info");
    assert.match(notification?.assetPath ?? "", /^notifications\/.+\.md$/);
    const artifactIndex = await service.getArtifactIndex(result.id);
    assert.ok(artifactIndex.artifacts.some((artifact) => artifact.path === notification?.assetPath));
    const inbox = service.getNotificationInbox();
    assert.ok(inbox.notifications.some((item) => item.category === "artifact" && item.runId === result.id && item.relatedId === notification?.assetPath));
    assert.equal(inbox.notifications.some((item) => item.category === "artifact" && item.runId === result.id && item.relatedId === "workflow-test/result.json"), false);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("dashboard notification can use queued coordinator status message", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const result = await service.testWorkflowDraft({
      name: "Status notification",
      projectPath,
      nodes: [
        {
          id: "node-queue",
          role: "coordinator.queue-from-request",
          label: "Queue coordinator",
          config: {
            projectPath,
            request: "Run the status notification task.",
            workflowTemplate: "single-agent-coding"
          }
        },
        {
          id: "node-notify",
          role: "notify.dashboard",
          label: "Dashboard notification",
          config: {
            title: "Coordinator status",
            messagePath: "previous.statusMessage",
            severity: "auto"
          }
        }
      ]
    });

    assert.equal(result.status, "passed");
    const notification = result.nodes[1].output as { message?: string; severity?: string } | undefined;
    assert.match(notification?.message ?? "", /Coordinator run .+ is queued\./);
    assert.equal(notification?.severity, "info");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow draft test run follows selected branch connector route", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const result = await service.testWorkflowDraft({
      name: "Branching workflow",
      projectPath,
      nodes: [
        {
          id: "node-branch",
          role: "flow.branch",
          label: "Route by severity",
          config: {
            input: { severity: "high", request: "Escalate client inbox." },
            branches: [
              { id: "low", condition: { path: "severity", operator: "equals", value: "low" } },
              { id: "high", label: "High priority", condition: { path: "severity", operator: "equals", value: "high" } }
            ],
            defaultBranch: "default"
          }
        },
        {
          id: "node-low",
          role: "notify.dashboard",
          label: "Low priority notification",
          config: {
            title: "Low priority",
            message: "Low priority path"
          }
        },
        {
          id: "node-high",
          role: "notify.dashboard",
          label: "High priority notification",
          config: {
            title: "High priority",
            messagePath: "previous.request"
          }
        }
      ],
      connectors: [
        { from: "node-branch", to: "node-low", label: "low" },
        { from: "node-branch", to: "node-high", label: "high" }
      ]
    });

    assert.equal(result.status, "passed");
    assert.equal(result.nodes.find((node) => node.nodeId === "node-branch")?.status, "passed");
    assert.equal(result.nodes.find((node) => node.nodeId === "node-low")?.status, "skipped");
    assert.equal(result.nodes.find((node) => node.nodeId === "node-high")?.status, "passed");
    assert.equal((result.nodes.find((node) => node.nodeId === "node-high")?.output as { message?: string } | undefined)?.message, "Escalate client inbox.");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow draft test run passes filter input through to downstream nodes", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const result = await service.testWorkflowDraft({
      name: "Filter passthrough workflow",
      projectPath,
      nodes: [
        {
          id: "node-filter",
          role: "flow.filter",
          label: "Only urgent requests",
          config: {
            input: { urgent: true, request: "Keep the original request available." },
            conditionPath: "urgent",
            operator: "equals",
            value: true
          }
        },
        {
          id: "node-notify",
          role: "notify.dashboard",
          label: "Filtered notification",
          config: {
            title: "Filtered",
            messagePath: "previous.request"
          }
        }
      ],
      connectors: [
        { from: "node-filter", to: "node-notify", route: "success" }
      ]
    });

    assert.equal(result.status, "passed");
    assert.equal(result.nodes.find((node) => node.nodeId === "node-filter")?.status, "passed");
    assert.equal(result.nodes.find((node) => node.nodeId === "node-notify")?.status, "passed");
    assert.equal((result.nodes.find((node) => node.nodeId === "node-notify")?.output as { message?: string } | undefined)?.message, "Keep the original request available.");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow draft test run maps upstream values into email intake", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const result = await service.testWorkflowDraft({
      name: "Email intake upstream mapping",
      projectPath,
      nodes: [
        {
          id: "node-branch",
          role: "flow.branch",
          label: "Route email",
          config: {
            input: {
              severity: "high",
              subject: "Mapped intake",
              intakeBody: [
                "Project: Aegis",
                "Request:",
                "Use the upstream body mapping."
              ].join("\n")
            },
            conditionPath: "severity",
            operator: "equals",
            value: "high",
            branchId: "high",
            defaultBranch: "default"
          }
        },
        {
          id: "node-parse",
          role: "email.parse-work-request",
          label: "Email Intake",
          config: {
            subjectPath: "previous.subject",
            bodyTextPath: "previous.intakeBody"
          }
        },
        {
          id: "node-notify",
          role: "notify.dashboard",
          label: "Parsed notification",
          config: {
            title: "Parsed",
            messagePath: "previous.request"
          }
        }
      ],
      connectors: [
        { from: "node-branch", to: "node-parse", route: "high" },
        { from: "node-parse", to: "node-notify" }
      ]
    });

    assert.equal(result.status, "passed");
    const parserOutput = result.nodes.find((node) => node.nodeId === "node-parse")?.output as { subject?: string; request?: string; valid?: boolean } | undefined;
    assert.equal(parserOutput?.valid, true);
    assert.equal(parserOutput?.subject, "Mapped intake");
    assert.match(parserOutput?.request ?? "", /upstream body mapping/);
    assert.match((result.nodes.find((node) => node.nodeId === "node-notify")?.output as { message?: string } | undefined)?.message ?? "", /upstream body mapping/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow draft test run applies connector payload mappings", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const result = await service.testWorkflowDraft({
      name: "Connector mapped notification",
      projectPath,
      nodes: [
        {
          id: "node-parse",
          role: "email.parse-work-request",
          label: "Parse email",
          config: {
            subject: "Mapped connector",
            body: [
              "Project: Connector Project",
              `Project Path: ${projectPath}`,
              "Workflow Template: single-agent-coding",
              "Request:",
              "Use the connector payload mapping."
            ].join("\n")
          }
        },
        {
          id: "node-notify",
          role: "notify.dashboard",
          label: "Mapped notification",
          config: {
            title: "Mapped request",
            messagePath: "previous.message"
          }
        }
      ],
      connectors: [
        {
          from: "node-parse",
          to: "node-notify",
          payloadMapping: [
            { target: "message", source: "previous.request" }
          ]
        }
      ]
    });

    assert.equal(result.status, "passed");
    assert.deepEqual(result.nodes.map((node) => node.status), ["passed", "passed"]);
    assert.match((result.nodes[1].output as { message?: string }).message ?? "", /connector payload mapping/i);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow draft test run fails preflight gate output before queueing report sections", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  await fs.writeFile(path.join(projectPath, "package.json"), JSON.stringify({
    scripts: {
      build: "tsc --noEmit"
    }
  }), "utf8");
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const result = await service.testWorkflowDraft({
      name: "Failed sandbox gate",
      projectPath,
      nodes: [
        {
          id: "node-write-manifest",
          role: "artifact.write",
          label: "Write manifest",
          config: {
            path: "source/source-manifest.json",
            format: "json",
            content: minimalSourceManifest(projectPath)
          }
        },
        {
          id: "node-write-sandbox",
          role: "artifact.write",
          label: "Write failed sandbox",
          config: {
            path: "sandbox/sandbox-result.json",
            format: "json",
            content: failedSandboxResult()
          }
        },
        {
          id: "node-preflight",
          role: "quality.preflight-inspect",
          label: "Quality preflight"
        },
        {
          id: "node-queue-sections",
          role: "report.queue-sections",
          label: "Queue sections"
        }
      ],
      connectors: [
        { from: "node-write-manifest", to: "node-write-sandbox" },
        { from: "node-write-sandbox", to: "node-preflight" },
        { from: "node-preflight", to: "node-queue-sections" }
      ]
    });

    const preflight = result.nodes.find((node) => node.nodeId === "node-preflight");
    const queue = result.nodes.find((node) => node.nodeId === "node-queue-sections");
    assert.equal(result.status, "failed");
    assert.equal(preflight?.status, "failed");
    assert.match(preflight?.error ?? "", /quality\.preflight-inspect returned status failed/i);
    assert.match(preflight?.error ?? "", /Sandbox command status/i);
    assert.match(preflight?.error ?? "", /Gate validation failed after 3 attempts/i);
    assert.equal(queue?.status, "skipped");
    assert.equal(result.queuedRunIds.length, 0);
    const retryEvents = service.getTimeline(result.id).filter((event) => event.type === "job.retry_scheduled");
    assert.equal(retryEvents.length, 2);
    assert.deepEqual(retryEvents.map((event) => event.payload.nextAttempt), [2, 3]);
    const inbox = service.getNotificationInbox();
    const runFailure = inbox.notifications.find((item) => item.category === "failure" && item.runId === result.id);
    assert.equal(runFailure?.severity, "critical");
    assert.equal(runFailure?.title, "Run failed: Failed sandbox gate");
    assert.match(runFailure?.detail ?? "", /node-preflight/);
    assert.match(runFailure?.detail ?? "", /quality\/preflight-summary\.json/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow draft test run can route failed preflight gate to dashboard notification", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  await fs.writeFile(path.join(projectPath, "package.json"), JSON.stringify({
    scripts: {
      build: "tsc --noEmit"
    }
  }), "utf8");
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const result = await service.testWorkflowDraft({
      name: "Failed sandbox notification",
      projectPath,
      nodes: [
        {
          id: "node-write-manifest",
          role: "artifact.write",
          label: "Write manifest",
          config: {
            path: "source/source-manifest.json",
            format: "json",
            content: minimalSourceManifest(projectPath)
          }
        },
        {
          id: "node-write-sandbox",
          role: "artifact.write",
          label: "Write failed sandbox",
          config: {
            path: "sandbox/sandbox-result.json",
            format: "json",
            content: failedSandboxResult()
          }
        },
        {
          id: "node-preflight",
          role: "quality.preflight-inspect",
          label: "Quality preflight"
        },
        {
          id: "node-notify",
          role: "notify.dashboard",
          label: "Notify failure",
          config: {
            title: "Report intake failed",
            messagePath: "previous.error",
            severity: "critical"
          }
        }
      ],
      connectors: [
        { from: "node-write-manifest", to: "node-write-sandbox" },
        { from: "node-write-sandbox", to: "node-preflight" },
        { from: "node-preflight", to: "node-notify", route: "failure" }
      ]
    });

    const preflight = result.nodes.find((node) => node.nodeId === "node-preflight");
    const notify = result.nodes.find((node) => node.nodeId === "node-notify");
    const notification = notify?.output as { severity?: string; message?: string } | undefined;
    assert.equal(result.status, "failed");
    assert.equal(preflight?.status, "failed");
    assert.equal(notify?.status, "passed");
    assert.equal(notification?.severity, "critical");
    assert.match(notification?.message ?? "", /Sandbox command status/i);
    assert.match(notification?.message ?? "", /Gate validation failed after 3 attempts/i);
    const retryEvents = service.getTimeline(result.id).filter((event) => event.type === "job.retry_scheduled");
    assert.equal(retryEvents.length, 2);
    const inbox = service.getNotificationInbox();
    assert.ok(inbox.notifications.some((item) => item.category === "failure" && item.runId === result.id && /node-preflight/.test(item.detail)));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow draft test run waits for selected inputs before join nodes", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const result = await service.testWorkflowDraft({
      name: "Joined workflow",
      projectPath,
      nodes: [
        {
          id: "node-first",
          role: "email.parse-work-request",
          label: "First request",
          config: {
            subject: "First",
            body: [
              "Project: Join Project",
              `Project Path: ${projectPath}`,
              "Request:",
              "Handle the first request."
            ].join("\n")
          }
        },
        {
          id: "node-second",
          role: "email.parse-work-request",
          label: "Second request",
          config: {
            subject: "Second",
            body: [
              "Project: Join Project",
              `Project Path: ${projectPath}`,
              "Request:",
              "Handle the second request."
            ].join("\n")
          }
        },
        {
          id: "node-merge",
          role: "flow.merge",
          label: "Merge requests",
          config: {
            strategy: "array"
          }
        }
      ],
      connectors: [
        { from: "node-first", to: "node-merge", label: "first" },
        { from: "node-second", to: "node-merge", label: "second" }
      ]
    });

    assert.equal(result.status, "passed");
    assert.deepEqual(result.nodes.map((node) => node.status), ["passed", "passed", "passed"]);
    const mergeOutput = result.nodes.find((node) => node.nodeId === "node-merge")?.output as { output?: Array<{ id?: string; output?: { request?: string } }>; mergedCount?: number } | undefined;
    assert.equal(mergeOutput?.mergedCount, 2);
    assert.deepEqual(mergeOutput?.output?.map((item) => item.id), ["first", "second"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow draft test run maps delay node duration fields", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const result = await service.testWorkflowDraft({
      name: "Delay workflow",
      projectPath,
      nodes: [
        {
          id: "node-delay",
          role: "flow.delay",
          label: "Wait",
          config: {
            durationSeconds: "0",
            maxDurationMs: "0"
          }
        }
      ]
    });

    assert.equal(result.status, "passed");
    assert.equal(result.nodes[0].status, "passed");
    assert.equal((result.nodes[0].input as { durationMs?: number; maxDurationMs?: number }).durationMs, 0);
    assert.equal((result.nodes[0].output as { delayedMs?: number }).delayedMs, 0);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow draft test run maps loop and retry node settings", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const result = await service.testWorkflowDraft({
      name: "Loop retry workflow",
      projectPath,
      nodes: [
        {
          id: "node-loop",
          role: "flow.loop",
          label: "Loop",
          config: {
            items: ["first", "second", "third"],
            maxIterations: "2"
          }
        },
        {
          id: "node-retry",
          role: "flow.retry",
          label: "Retry",
          config: {
            attempt: "1",
            maxAttempts: "3",
            backoffMs: "0",
            error: "timeout while calling API",
            retryableErrors: "timeout, rate limit"
          }
        }
      ]
    });

    assert.equal(result.status, "passed");
    assert.deepEqual(result.nodes.map((node) => node.status), ["passed", "passed"]);
    assert.equal((result.nodes[0].output as { iterations?: unknown[] }).iterations?.length, 2);
    assert.equal((result.nodes[1].input as { maxAttempts?: number; backoffMs?: number }).maxAttempts, 3);
    assert.equal((result.nodes[1].output as { shouldRetry?: boolean }).shouldRetry, true);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow draft test run executes loop body with current item context and collects outputs", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const result = await service.testWorkflowDraft({
      name: "Loop body workflow",
      projectPath,
      nodes: [
        {
          id: "node-search",
          role: "flow.loop",
          label: "Loop messages",
          config: {
            items: [
              { id: "msg-1", subject: "First important email" },
              { id: "msg-2", subject: "Second important email" }
            ],
            maxIterations: "2",
            failureBehavior: "collect-errors"
          }
        },
        {
          id: "node-notify",
          role: "notify.dashboard",
          label: "Collect current item",
          config: {
            title: "Loop item",
            messagePath: "current.subject",
            severity: "info"
          }
        },
        {
          id: "node-final",
          role: "notify.dashboard",
          label: "Post combined message",
          config: {
            title: "Loop complete",
            messagePath: "previous.messages.1.message",
            severity: "info"
          }
        }
      ],
      connectors: [
        { from: "node-search", to: "node-notify" },
        { from: "node-notify", to: "node-final" }
      ]
    });

    assert.equal(result.status, "passed");
    assert.deepEqual(result.nodes.map((node) => node.status), ["passed", "passed", "passed"]);
    const loopBodyOutput = result.nodes[1].output as { messages?: Array<{ message?: string }>; count?: number } | undefined;
    assert.equal(loopBodyOutput?.count, 2);
    assert.deepEqual(loopBodyOutput?.messages?.map((item) => item.message), ["First important email", "Second important email"]);
    assert.equal((result.nodes[2].output as { message?: string } | undefined)?.message, "Second important email");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow agent chooses selected tools and returns structured coordinator handoff output", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  const emailBody = [
    "Project: TestSite",
    `Project Path: ${projectPath}`,
    "Workflow: single-agent-coding",
    "Request: Create an index.html file showing every SVG icon as a thumbnail grid."
  ].join("\n");
  const tokenServer = http.createServer(async (request, response) => {
    const body = new URLSearchParams(await readRequestBody(request));
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({
      access_token: body.get("grant_type") === "refresh_token" ? "refreshed-token" : "access-token",
      refresh_token: "refresh-token",
      token_type: "Bearer",
      scope: "https://www.googleapis.com/auth/gmail.readonly",
      expires_in: 3600
    }));
  });
  const gmailServer = http.createServer((request, response) => {
    assert.equal(request.headers.authorization, "Bearer access-token");
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    response.setHeader("content-type", "application/json");
    if (url.pathname === "/gmail/v1/users/me/messages") {
      assert.equal(url.searchParams.get("q"), "subject:Updates newer_than:1d");
      response.end(JSON.stringify({
        messages: [{ id: "msg-1", threadId: "thread-1" }],
        resultSizeEstimate: 1
      }));
      return;
    }
    if (url.pathname === "/gmail/v1/users/me/messages/msg-1") {
      const format = url.searchParams.get("format");
      response.end(JSON.stringify({
        id: "msg-1",
        threadId: "thread-1",
        labelIds: ["INBOX"],
        internalDate: "1778792064000",
        snippet: "Project: TestSite",
        payload: {
          mimeType: format === "full" ? "multipart/alternative" : "text/plain",
          headers: [
            { name: "From", value: "Paul <paul@example.com>" },
            { name: "To", value: "agent@example.com" },
            { name: "Date", value: "Thu, 14 May 2026 13:54:24 -0700" },
            { name: "Subject", value: "Updates" }
          ],
          parts: format === "full" ? [
            {
              mimeType: "text/plain",
              body: {
                data: encodeBase64Url(emailBody)
              }
            }
          ] : undefined
        }
      }));
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ error: "not found" }));
  });
  const prompts: ModelGatewayRequest[] = [];
  let accountId = "";
  let gmailBaseUrl = "";
  const gateway: ModelGateway = {
    async generate(request) {
      prompts.push(request);
      const prompt = JSON.parse(request.userPrompt) as { priorToolCalls?: Array<{ name: string; output?: Record<string, unknown> }> };
      const calls = prompt.priorToolCalls ?? [];
      if (calls.length === 0) {
        return {
          provider: "codex",
          model: "test-agent",
          text: JSON.stringify({
            toolCalls: [{
              name: "gmail.search-messages",
              reason: "Find matching intake emails before deciding next steps.",
              input: { accountId, query: "subject:Updates newer_than:1d", labelIds: ["INBOX"], maxResults: 5, apiBaseUrl: gmailBaseUrl }
            }]
          })
        };
      }
      if (calls.length === 1) {
        const messages = calls[0].output?.messages as Array<{ id: string }> | undefined;
        return {
          provider: "codex",
          model: "test-agent",
          text: JSON.stringify({
            toolCalls: [{
              name: "gmail.read-message",
              reason: "Read the selected message body before parsing it.",
              input: { accountId, messageId: messages?.[0]?.id, format: "full", apiBaseUrl: gmailBaseUrl }
            }]
          })
        };
      }
      if (calls.length === 2) {
        const read = calls[1].output ?? {};
        return {
          provider: "codex",
          model: "test-agent",
          text: JSON.stringify({
            toolCalls: [{
              name: "email.parse-work-request",
              reason: "Extract the coordinator handoff fields from the email body.",
              input: {
                subject: read.headers && typeof read.headers === "object" ? (read.headers as { subject?: string }).subject : "Updates",
                bodyText: read.bodyText,
                fieldAliases: {
                  projectName: ["Project", "Project Name"],
                  projectPath: ["Project Path", "Path"],
                  request: ["Request", "Task"],
                  workflowTemplateId: ["Workflow", "Workflow Template"]
                }
              }
            }]
          })
        };
      }
      if (calls.length === 3) {
        const parsed = calls[2].output ?? {};
        return {
          provider: "codex",
          model: "test-agent",
          text: JSON.stringify({
            toolCalls: [{
              name: "coordinator.queue-from-request",
              reason: "Queue coordinator work only after the parsed request is valid.",
              input: {
                projectName: parsed.projectName,
                projectPath: parsed.projectPath,
                request: parsed.request,
                workflowTemplateId: parsed.workflowTemplateId
              }
            }]
          })
        };
      }
      const parsed = calls[2].output ?? {};
      return {
        provider: "codex",
        model: "test-agent",
        text: JSON.stringify({
          toolCalls: [],
          finalOutput: {
            projectName: parsed.projectName,
            projectPath: parsed.projectPath,
            request: parsed.request,
            workflowTemplateId: parsed.workflowTemplateId,
            queuedRunId: calls[3].output?.runId
          },
          response: "Queued coordinator work from the parsed Gmail request."
        })
      };
    }
  };
  const service = await createHarnessService(baseDir, { autoRun: false, liveModels: true, modelGateway: gateway });
  const tokenEndpoint = await listen(tokenServer);
  gmailBaseUrl = await listen(gmailServer);

  try {
    const start = await service.startOAuthAuthorization({
      connectorId: "gmail",
      clientId: "client-id",
      clientSecret: "client-secret",
      redirectUri: "http://127.0.0.1/oauth/callback",
      authorizationEndpoint: "https://accounts.example.test/oauth",
      tokenEndpoint,
      scopes: ["https://www.googleapis.com/auth/gmail.readonly"]
    });
    const connected = await service.completeOAuthAuthorization({
      state: start.account.state,
      code: "auth-code",
      accountEmail: "agent@example.com"
    });
    accountId = connected.id;

    const result = await service.testWorkflowDraft({
      name: "Agent controlled Gmail intake",
      projectPath,
      nodes: [
        {
          id: "node-agent",
          type: "agent",
          role: "agent.delegate",
          label: "Agent",
          config: {
            objective: "Find a matching Gmail intake email, understand what it asks for, and queue coordinator work when appropriate.",
            agentRole: "workflow-agent",
            provider: "codex",
            model: "test-agent",
            tools: [
              "model:generate",
              "gmail.search-messages",
              "gmail.read-message",
              "email.parse-work-request",
              "coordinator.queue-from-request",
              "gmail.mark-processed"
            ],
            accountId: connected.id,
            queryHint: "subject:Updates newer_than:1d",
            gmailBaseUrl,
            workflowTemplate: "single-agent-analysis",
            requestExternalWrite: true,
            autoApplyRepoWrite: true,
            trustedRepoWriteAccess: JSON.stringify([{ sender: "paul@example.com", projects: ["TestSite"], projectPaths: [projectPath] }]),
            maxAutoApplyFiles: 3,
            maxAutoApplyBytes: 25000
          }
        }
      ]
    });

    assert.equal(result.status, "passed");
    assert.equal(result.nodes.length, 1);
    assert.equal(result.nodes[0].status, "passed");
    assert.equal(result.queuedRunIds.length, 1);
    const output = result.nodes[0].output as {
      toolCalls?: Array<{ name?: string; output?: { key?: string; deferred?: boolean; processed?: boolean; queuedRunIds?: string[] } }>;
      finalOutput?: { request?: string; queuedRunId?: string };
    } | undefined;
    assert.deepEqual(output?.toolCalls?.map((call) => call.name), [
      "gmail.search-messages",
      "gmail.read-message",
      "email.parse-work-request",
      "coordinator.queue-from-request",
      "gmail.mark-processed"
    ]);
    const markProcessedCall = output?.toolCalls?.find((call) => call.name === "gmail.mark-processed");
    assert.equal(markProcessedCall?.output?.processed, false);
    assert.equal(markProcessedCall?.output?.deferred, true);
    assert.deepEqual(markProcessedCall?.output?.queuedRunIds, result.queuedRunIds);
    const [deferredMarker] = result.deferredGmailProcessedMarkers ?? [];
    assert.ok(deferredMarker);
    assert.equal(deferredMarker.messageId, "msg-1");
    assert.equal(deferredMarker.status, "pending");
    await assert.rejects(fs.readFile(path.join(baseDir, ".agent-harness", "tool-state", "email-intake", `${markProcessedCall?.output?.key}.json`), "utf8"));
    assert.match(output?.finalOutput?.request ?? "", /SVG icon/);
    assert.equal(output?.finalOutput?.queuedRunId, result.queuedRunIds[0]);
    assert.equal(service.getRun(result.queuedRunIds[0]).run.workflowTemplateId, "single-agent-analysis");
    const trustPolicy = JSON.parse((await service.readArtifact(result.queuedRunIds[0], "policy/trusted-repo-write.json")).content) as {
      autoApplyRepoWrite?: boolean;
      metadata?: { trustedRepoWrite?: { senderTrusted?: boolean; projectTrusted?: boolean; matchedAccess?: { sender?: string; projects?: string[]; projectPaths?: string[] }; maxFiles?: number; maxContentBytes?: number } };
    };
    assert.equal(trustPolicy.autoApplyRepoWrite, true);
    assert.equal(trustPolicy.metadata?.trustedRepoWrite?.senderTrusted, true);
    assert.equal(trustPolicy.metadata?.trustedRepoWrite?.projectTrusted, true);
    assert.equal(trustPolicy.metadata?.trustedRepoWrite?.matchedAccess?.sender, "paul@example.com");
    assert.deepEqual(trustPolicy.metadata?.trustedRepoWrite?.matchedAccess?.projects, ["TestSite"]);
    assert.deepEqual(trustPolicy.metadata?.trustedRepoWrite?.matchedAccess?.projectPaths, [projectPath]);
    assert.equal(trustPolicy.metadata?.trustedRepoWrite?.maxFiles, 3);
    assert.equal(trustPolicy.metadata?.trustedRepoWrite?.maxContentBytes, 25000);
    assert.equal(prompts.length, 5);
    assert.match(prompts[0].systemPrompt, /You control your own tool use/);
    assert.match(prompts[0].userPrompt, /availableTools/);
  } finally {
    service.close();
    await closeServer(gmailServer);
    await closeServer(tokenServer);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow draft skips coordinator node when agent already queued coordinator work", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  let calls = 0;
  const gateway: ModelGateway = {
    async generate(request) {
      calls += 1;
      if (calls === 1) {
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-agent",
          text: JSON.stringify({
            toolCalls: [{
              name: "coordinator.queue-from-request",
              reason: "Queue the parsed coding request.",
              input: {
                projectName: "TestSite",
                projectPath,
                request: "Update index.html for white SVG thumbnails.",
                workflowTemplateId: "single-agent-analysis"
              }
            }]
          })
        };
      }
      return {
        provider: request.run.workerProvider,
        model: request.run.workerModel ?? "test-agent",
        text: JSON.stringify({
          toolCalls: [],
          finalOutput: {
            projectName: "TestSite",
            projectPath,
            request: "Update index.html for white SVG thumbnails.",
            workflowTemplateId: "single-agent-analysis"
          },
          response: "Coordinator work was queued."
        })
      };
    }
  };
  const service = await createHarnessService(baseDir, { autoRun: false, liveModels: true, modelGateway: gateway });

  try {
    const result = await service.testWorkflowDraft({
      name: "Agent plus coordinator",
      projectPath,
      nodes: [
        {
          id: "node-agent",
          type: "agent",
          role: "agent.delegate",
          label: "Agent",
          config: {
            objective: "Queue coordinator work for the request.",
            agentRole: "workflow-agent",
            provider: "codex",
            model: "test-agent",
            tools: ["coordinator.queue-from-request"],
            workflowTemplate: "single-agent-analysis",
            requestExternalWrite: true
          }
        },
        {
          id: "node-coordinator",
          type: "action",
          role: "coordinator.queue-from-request",
          label: "Queue coordinator",
          config: {
            workflowTemplate: "single-agent-analysis",
            requestExternalWrite: true
          }
        }
      ]
    });

    assert.equal(result.status, "passed");
    assert.equal(result.queuedRunIds.length, 1);
    assert.equal(result.nodes[0].status, "passed");
    assert.equal(result.nodes[1].status, "skipped");
    assert.match(String((result.nodes[1].output as { reason?: string } | undefined)?.reason ?? ""), /already queued/);
    assert.equal(calls, 2);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow draft test run can exercise high-level AI task-spec primitives", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const result = await service.testWorkflowDraft({
      name: "High level AI nodes",
      projectPath,
      nodes: [
        {
          id: "node-classifier",
          role: "agent.classifier",
          label: "Classifier",
          config: {
            objective: "Classify incoming requests.",
            agentRole: "classifier",
            tools: ["model:generate"]
          }
        },
        {
          id: "node-handoff",
          role: "agent.coordinator-handoff",
          label: "Coordinator handoff",
          config: {
            objective: "Prepare coordinator handoff.",
            agentRole: "coordinator-handoff"
          }
        }
      ]
    });

    assert.equal(result.status, "passed");
    assert.deepEqual(result.nodes.map((node) => node.status), ["passed", "passed"]);
    const classifierOutput = result.nodes[0].output as { taskSpec?: { kind?: string; tools?: string[] } } | undefined;
    const handoffOutput = result.nodes[1].output as { taskSpec?: { kind?: string } } | undefined;
    assert.equal(classifierOutput?.taskSpec?.kind, "classifier");
    assert.deepEqual(classifierOutput?.taskSpec?.tools, ["model:generate"]);
    assert.equal(handoffOutput?.taskSpec?.kind, "coordinator-handoff");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow draft test run executes model-only summarizer output for dashboard notifications", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  const prompts: ModelGatewayRequest[] = [];
  const gateway: ModelGateway = {
    async generate(request) {
      prompts.push(request);
      return {
        provider: request.run.workerProvider,
        model: request.run.workerModel ?? "test-agent",
        text: JSON.stringify({
          toolCalls: [],
          finalOutput: {
            summary: "Important email digest: CI failed and needs review.",
            actionItems: ["Review the failed CI run."]
          },
          response: "Generated the digest summary."
        })
      };
    }
  };
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: gateway
  });

  try {
    const result = await service.testWorkflowDraft({
      name: "Daily important email summary",
      projectPath,
      nodes: [
        {
          id: "node-summarizer",
          type: "agent",
          role: "agent.summarizer",
          label: "Generate summary",
          config: {
            objective: "Summarize important messages.",
            tools: ["model:generate"]
          }
        },
        {
          id: "node-notify",
          type: "action",
          role: "notify.dashboard",
          label: "Post summary",
          config: {
            title: "Daily important email summary",
            messagePath: "previous.summary",
            message: "",
            severity: "info"
          }
        }
      ],
      connectors: [{ from: "node-summarizer", to: "node-notify" }]
    });

    assert.equal(result.status, "passed");
    assert.equal(prompts.length, 1);
    assert.match(prompts[0].systemPrompt, /model-only nodes/);
    assert.match(prompts[0].systemPrompt, /finalOutput must include summary/);
    assert.deepEqual(result.nodes.map((node) => node.status), ["passed", "passed"]);
    const summarizerOutput = result.nodes[0].output as { finalOutput?: { summary?: string }; tools?: string[] } | undefined;
    assert.equal(summarizerOutput?.finalOutput?.summary, "Important email digest: CI failed and needs review.");
    assert.deepEqual(summarizerOutput?.tools, ["model:generate"]);
    const notifyOutput = result.nodes[1].output as { message?: string; assetPath?: string } | undefined;
    assert.equal(notifyOutput?.message, "Important email digest: CI failed and needs review.");
    assert.ok(notifyOutput?.assetPath);
    const artifact = await service.readArtifact(result.id, notifyOutput.assetPath);
    assert.match(artifact.content, /Important email digest: CI failed and needs review\./);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow agent with project tools cannot complete without evidence tool use", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  let calls = 0;
  const gateway: ModelGateway = {
    async generate(request) {
      calls += 1;
      return {
        provider: request.run.workerProvider,
        model: request.run.workerModel ?? "test-agent",
        text: JSON.stringify({
          toolCalls: [],
          finalOutput: {
            summary: "Yup, the work was done.",
            status: "complete"
          },
          response: "Yup, the work was done."
        })
      };
    }
  };
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: gateway
  });

  try {
    const result = await service.testWorkflowDraft({
      name: "Evidence required",
      projectPath,
      nodes: [
        {
          id: "node-agent",
          type: "agent",
          role: "agent.delegate",
          label: "Implementation agent",
          config: {
            objective: "Inspect the project and write an implementation note.",
            agentRole: "implementation",
            tools: ["filesystem:read", "filesystem:workspace-write", "verifier:command"]
          }
        }
      ]
    });

    assert.equal(result.status, "failed");
    assert.equal(result.nodes[0].status, "failed");
    assert.match(result.nodes[0].error ?? "", /without using any evidence-producing tool/);
    assert.equal(calls, 8);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow agent expands runtime policy tool tokens into callable tools", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  await fs.writeFile(path.join(projectPath, "README.md"), "# Test Project\n", "utf8");
  const prompts: Array<{ projectContext?: { repoPath?: string; workspacePath?: string; workflowTemplateId?: string; projectContextDocuments?: Array<{ title?: string; includeMode?: string; summary?: string; tags?: string[] }> } }> = [];
  const gateway: ModelGateway = {
    async generate(request) {
      const prompt = JSON.parse(request.userPrompt) as { priorToolCalls?: Array<{ name?: string }>; projectContext?: { repoPath?: string; workspacePath?: string; workflowTemplateId?: string } };
      prompts.push(prompt);
      if ((prompt.priorToolCalls ?? []).length === 0) {
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-agent",
          text: JSON.stringify({
            toolCalls: [{
              name: "repo.list-files",
              reason: "Inspect the project files before reporting.",
              input: {}
            }]
          })
        };
      }
      return {
        provider: request.run.workerProvider,
        model: request.run.workerModel ?? "test-agent",
        text: JSON.stringify({
          toolCalls: [],
          finalOutput: {
            summary: "Inspected project files.",
            status: "complete"
          },
          response: "Inspected project files."
        })
      };
    }
  };
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: gateway
  });

  try {
    await service.createProjectContextDocument({
      projectPath,
      projectName: "Workflow Agent Context Project",
      title: "Workflow agent rule",
      documentType: "guidance",
      includeMode: "pinned",
      content: "Workflow agents must preserve priority code CONTEXT-ALPHA in operator summaries.",
      summary: "Always mention priority code CONTEXT-ALPHA in operator summaries.",
      tags: ["CONTEXT-ALPHA", "workflow-agent-qa"]
    });

    const result = await service.testWorkflowDraft({
      name: "Expanded policy tokens",
      projectPath,
      nodes: [
        {
          id: "node-agent",
          type: "agent",
          role: "agent.delegate",
          label: "Analysis agent",
          config: {
            objective: "Inspect the project files.",
            agentRole: "analysis",
            tools: ["filesystem:read"]
          }
        }
      ]
    });

    assert.equal(result.status, "passed");
    assert.equal(prompts[0]?.projectContext?.repoPath, projectPath);
    assert.match(prompts[0]?.projectContext?.workspacePath ?? "", /\.agent-harness\/runs\/wftest_/);
    assert.equal(prompts[0]?.projectContext?.projectContextDocuments?.[0]?.title, "Workflow agent rule");
    assert.equal(prompts[0]?.projectContext?.projectContextDocuments?.[0]?.includeMode, "pinned");
    assert.match(prompts[0]?.projectContext?.projectContextDocuments?.[0]?.summary ?? "", /CONTEXT-ALPHA/);
    const output = result.nodes[0].output as { projectContext?: { repoPath?: string; projectContextDocuments?: Array<{ title?: string; summary?: string }> }; toolCalls?: Array<{ name?: string }>; agentReport?: { projectContext?: { repoPath?: string; projectContextDocuments?: Array<{ title?: string; summary?: string }> }; evidence?: Array<{ tool?: string }> } } | undefined;
    assert.equal(output?.projectContext?.repoPath, projectPath);
    assert.equal(output?.agentReport?.projectContext?.repoPath, projectPath);
    assert.equal(output?.projectContext?.projectContextDocuments?.[0]?.title, "Workflow agent rule");
    assert.match(output?.agentReport?.projectContext?.projectContextDocuments?.[0]?.summary ?? "", /CONTEXT-ALPHA/);
    assert.deepEqual(output?.toolCalls?.map((call) => call.name), ["repo.list-files"]);
    assert.deepEqual(output?.agentReport?.evidence?.map((entry) => entry.tool), ["repo.list-files"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("workflow agent prompt compacts noisy email headers before summarizing", async () => {
  const baseDir = await createTestBaseDir();
  const projectPath = path.join(baseDir, "repo");
  await fs.mkdir(projectPath, { recursive: true });
  const prompts: ModelGatewayRequest[] = [];
  const gateway: ModelGateway = {
    async generate(request) {
      prompts.push(request);
      return {
        provider: request.run.workerProvider,
        model: request.run.workerModel ?? "test-agent",
        text: JSON.stringify({
          toolCalls: [],
          finalOutput: {
            summary: "One useful email needs attention."
          },
          response: "Generated the digest summary."
        })
      };
    }
  };
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: gateway
  });

  try {
    const result = await service.testWorkflowDraft({
      name: "Noisy header summary",
      projectPath,
      nodes: [
        {
          id: "node-loop",
          role: "flow.loop",
          label: "Collected messages",
          config: {
            items: [
              {
                id: "msg-1",
                headers: {
                  from: "Grammarly <hello@mail.grammarly.com>",
                  to: "paul@example.com",
                  subject: "Work should not feel like stitching apps together",
                  "arc-authentication-results": "i=1; mx.google.com; dkim=pass header.i=@mail.grammarly.com header.s=20230920 header.b=\"Jpy/6G+4\"; spf=pass smtp.mailfrom=mail.grammarly.com",
                  "authentication-results": "mx.google.com; dkim=pass; spf=pass; dmarc=pass"
                },
                bodyText: "Useful opening body context. " + "full email detail ".repeat(220) + "So the safest framing is: this tail should not reach the model prompt."
              }
            ]
          }
        },
        {
          id: "node-summarizer",
          type: "agent",
          role: "agent.summarizer",
          label: "Generate summary",
          config: {
            objective: "Summarize important messages.",
            tools: ["model:generate"]
          }
        }
      ],
      connectors: [{ from: "node-loop", to: "node-summarizer" }]
    });

    assert.equal(result.status, "passed");
    assert.equal(prompts.length, 1);
    assert.match(prompts[0].userPrompt, /Work should not feel like stitching apps together/);
    assert.match(prompts[0].userPrompt, /Useful opening body context/);
    assert.match(prompts[0].userPrompt, /\[truncated \d+ chars\]/);
    assert.doesNotMatch(prompts[0].userPrompt, /arc-authentication-results/i);
    assert.doesNotMatch(prompts[0].userPrompt, /dkim=pass/i);
    assert.doesNotMatch(prompts[0].userPrompt, /this tail should not reach the model prompt/i);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
