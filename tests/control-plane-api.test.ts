import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";

import { resolveControlPlaneConfig } from "../src/api/config";
import { createApiServer } from "../src/api/server";
import {
  controlPlaneStatusSchema,
  headlessAgentClientContractSchema,
  notificationInboxSnapshotSchema,
  providerHealthSchema,
  runReplayPacketSchema,
  secretRecordSchema,
  secretStatusSchema
} from "../src/shared/contracts";
import {
  createCodingEditGateway,
  createTestBaseDir,
  waitFor
} from "../test-helpers/coordinator-fixtures";
import { closeServer, listen } from "./http-server-fixture";

const execFileAsync = promisify(execFile);

test("control-plane config requires an explicit data directory", () => {
  assert.throws(() => {
    resolveControlPlaneConfig({
      cwd: path.join(os.tmpdir(), "agent-harness-config-default"),
      env: {}
    });
  }, /AGENT_HARNESS_DATA_DIR/);
});

test("launchd control-plane runner execs the node server directly", async () => {
  const source = await fs.readFile(path.resolve(process.cwd(), "scripts/run-control-plane.sh"), "utf8");
  assert.match(source, /exec "\$\{NODE_BIN\}" dist\/src\/api\/server\.js/);
  assert.doesNotMatch(source, /exec "\$\{NPM_BIN\}" run start:control-plane/);
});

test("control-plane config defaults to localhost api-worker mode", () => {
  const cwd = path.join(os.tmpdir(), "agent-harness-config-default");
  const config = resolveControlPlaneConfig({
    cwd,
    env: {
      AGENT_HARNESS_DATA_DIR: cwd
    }
  });

  assert.equal(config.host, "127.0.0.1");
  assert.equal(config.port, 4317);
  assert.equal(config.dataDir, cwd);
  assert.equal(config.workflowDir, path.join(cwd, "workflows"));
  assert.equal(config.skillDir, path.join(cwd, "src", "skills", "manifests"));
  assert.equal(config.authRequired, false);
  assert.equal(config.workerMode, "api-worker");
  assert.equal(config.staticUiMode, "local-public");
});

test("control-plane config normalizes accidental nested harness data directory", () => {
  const projectDir = path.join(os.tmpdir(), "agent-harness-config-project");
  const config = resolveControlPlaneConfig({
    cwd: projectDir,
    env: {
      AGENT_HARNESS_DATA_DIR: path.join(projectDir, ".agent-harness")
    }
  });

  assert.equal(config.dataDir, projectDir);
});

test("control-plane config requires a token beyond localhost", () => {
  assert.throws(() => {
    resolveControlPlaneConfig({
      cwd: os.tmpdir(),
      env: {
        AGENT_HARNESS_DATA_DIR: os.tmpdir(),
        AGENT_HARNESS_HOST: "0.0.0.0"
      }
    });
  }, /AGENT_HARNESS_TOKEN/);

  const config = resolveControlPlaneConfig({
    cwd: os.tmpdir(),
    env: {
      AGENT_HARNESS_DATA_DIR: os.tmpdir(),
      AGENT_HARNESS_HOST: "0.0.0.0",
      AGENT_HARNESS_TOKEN: "secret",
      AGENT_HARNESS_AGENT_TOKEN: "agent-secret",
      AGENT_HARNESS_WORKER_MODE: "api-only"
    }
  });

  assert.equal(config.authRequired, true);
  assert.equal(config.agentToken, "agent-secret");
  assert.equal(config.staticUiMode, "authenticated");
  assert.equal(config.workerMode, "api-only");
  assert.throws(
    () =>
      resolveControlPlaneConfig({
        cwd: os.tmpdir(),
        env: {
          AGENT_HARNESS_DATA_DIR: os.tmpdir(),
          AGENT_HARNESS_TOKEN: "same-token",
          AGENT_HARNESS_AGENT_TOKEN: "same-token"
        }
      }),
    /AGENT_HARNESS_AGENT_TOKEN/
  );
});

test("headless agent client contract separates readable steering and human-only operations", async () => {
  const routeSource = await fs.readFile(path.resolve(process.cwd(), "src/api/routes/agent-client.ts"), "utf8");
  assert.match(routeSource, /GET \/agent-client\/contract/);

  const baseDir = await createTestBaseDir();
  const { server, service } = await createApiServer(baseDir, {
    config: resolveControlPlaneConfig({
      cwd: baseDir,
      env: {
        AGENT_HARNESS_DATA_DIR: baseDir,
        AGENT_HARNESS_WORKER_MODE: "api-only"
      }
    }),
    validateContracts: true
  });

  try {
    const contract = service.getHeadlessAgentClientContract();
    headlessAgentClientContractSchema.parse(contract);
    const byId = new Map(contract.operations.map((operation) => [operation.id, operation]));
    assert.equal(byId.get("command-center")?.operationClass, "agent-readable");
    assert.equal(byId.get("create-coordinator-run")?.operationClass, "agent-steering");
    assert.equal(byId.get("approval-queue")?.operationClass, "agent-readable");
    assert.equal(byId.get("notification-inbox")?.operationClass, "agent-readable");
    assert.equal(byId.get("mark-notification-read")?.operationClass, "operator-only");
    assert.equal(byId.get("dismiss-notification")?.operationClass, "operator-only");
    assert.equal(byId.get("approve-checkpoint")?.operationClass, "human-only");
    assert.equal(byId.get("reject-checkpoint")?.operationClass, "human-only");
    assert.equal(byId.get("secret-mutation")?.operationClass, "operator-only");
    assert.equal(byId.get("destructive-run-cleanup")?.operationClass, "blocked");
    assert.ok(contract.boundarySummary.some((item) => item.includes("headless agent token")));
    assert.ok(contract.recommendedHeadlessFlow.some((item) => item.includes("wait for a human")));

    const baseUrl = await listen(server);
    const response = await fetch(`${baseUrl}/agent-client/contract`);
    assert.equal(response.status, 200);
    const payload = await response.json();
    headlessAgentClientContractSchema.parse(payload);
  } finally {
    await closeServer(server);
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("authenticated control-plane endpoints reject missing tokens and accept bearer tokens", async () => {
  const routeSource = await fs.readFile(path.resolve(process.cwd(), "src/api/routes/control-plane.ts"), "utf8");
  assert.match(routeSource, /GET \/control-plane\/status/);
  assert.match(routeSource, /segments\[0\] === "events"/);
  assert.match(routeSource, /segments\[1\] === "logs"/);
  assert.match(routeSource, /GET \/control-plane\/backup-manifest/);
  assert.match(routeSource, /POST \/control-plane\/restore-verification/);

  const baseDir = await createTestBaseDir();
  await fs.writeFile(path.join(baseDir, "repo", "README.md"), "# Original\n", "utf8");
  const config = resolveControlPlaneConfig({
    cwd: baseDir,
    env: {
      AGENT_HARNESS_HOST: "0.0.0.0",
      AGENT_HARNESS_DATA_DIR: baseDir,
      AGENT_HARNESS_TOKEN: "secret",
      AGENT_HARNESS_AGENT_TOKEN: "agent-secret",
      AGENT_HARNESS_WORKER_MODE: "api-only"
    }
  });
  const { server, service } = await createApiServer(baseDir, {
    config,
    liveModels: true,
    modelGateway: createCodingEditGateway("# Authenticated Approval Test\n"),
    validateContracts: true
  });

  try {
    const baseUrl = await listen(server);

    const healthResponse = await fetch(`${baseUrl}/health`);
    assert.equal(healthResponse.status, 200);

    const unauthenticatedRuns = await fetch(`${baseUrl}/runs`);
    assert.equal(unauthenticatedRuns.status, 401);

    const authenticatedRuns = await fetch(`${baseUrl}/runs`, {
      headers: {
        authorization: "Bearer secret"
      }
    });
    assert.equal(authenticatedRuns.status, 200);

    const agentContractResponse = await fetch(`${baseUrl}/agent-client/contract`, {
      headers: {
        authorization: "Bearer agent-secret"
      }
    });
    assert.equal(agentContractResponse.status, 200);
    headlessAgentClientContractSchema.parse(await agentContractResponse.json());

    const agentCreatedRunResponse = await fetch(`${baseUrl}/runs`, {
      method: "POST",
      headers: {
        authorization: "Bearer agent-secret",
        "content-type": "application/json"
      },
      body: JSON.stringify({
        workflowTemplateId: "provider-smoke",
        goal: "Agent scoped token can queue safe steering work.",
        repoPath: path.join(baseDir, "repo"),
        verifier: {
          command: ["node", "-e", "process.exit(0)"]
        }
      })
    });
    assert.equal(agentCreatedRunResponse.status, 201);

    const agentLogsResponse = await fetch(`${baseUrl}/control-plane/logs?stream=stderr`, {
      headers: {
        authorization: "Bearer agent-secret"
      }
    });
    assert.equal(agentLogsResponse.status, 403);

    const agentSecretMutation = await fetch(`${baseUrl}/secrets`, {
      method: "POST",
      headers: {
        authorization: "Bearer agent-secret",
        "content-type": "application/json"
      },
      body: JSON.stringify({
        name: "Agent secret attempt",
        kind: "provider-api-key",
        provider: "openai",
        value: "sk-agent-denied"
      })
    });
    assert.equal(agentSecretMutation.status, 403);

    const agentSecretList = await fetch(`${baseUrl}/secrets`, {
      headers: {
        authorization: "Bearer agent-secret"
      }
    });
    assert.equal(agentSecretList.status, 403);

    const agentSecretStatus = await fetch(`${baseUrl}/secrets/status`, {
      headers: {
        authorization: "Bearer agent-secret"
      }
    });
    assert.equal(agentSecretStatus.status, 403);

    const statusResponse = await fetch(`${baseUrl}/control-plane/status`, {
      headers: {
        authorization: "Bearer secret"
      }
    });
    assert.equal(statusResponse.status, 200);
    const status = (await statusResponse.json()) as {
      mode: string;
      server: { authRequired: boolean; uptimeMs: number; logs: { stderrPath: string; stderrTailUrl: string; tailBytes: number } };
      worker: { state: string };
      providers: {
        codex: { catalogSource: string; modelCount: number; credential: { status: string; secretIds: string[]; detail: string } };
        ollama: { execution: string };
      };
      riskBoundary: { classes: Array<{ actionType: string; enforcement: string }>; summary: { futureCapabilitiesBlocked: string[] } };
      queue: { totals: { pending: number; running: number; retryScheduled: number; blocked: number }; byRun: unknown[] };
      runs: { recentFailures: unknown[] };
    };
    controlPlaneStatusSchema.parse(status);
    assert.equal(status.mode, "local-personal-automation-control-plane");
    assert.equal(status.server.authRequired, true);
    assert.equal(typeof status.server.uptimeMs, "number");
    assert.match(status.server.logs.stderrPath, /control-plane\.err\.log/);
    assert.equal(status.server.logs.stderrTailUrl, "/control-plane/logs?stream=stderr");
    assert.equal(status.server.logs.tailBytes, 12000);
    assert.equal(status.worker.state, "disabled");
    assert.ok(["live", "fallback", "unavailable"].includes(status.providers.codex.catalogSource));
    assert.equal(typeof status.providers.codex.modelCount, "number");
    assert.equal(status.providers.ollama.execution, "http-local");
    assert.ok(status.riskBoundary.classes.some((item) => item.actionType === "repo-write" && item.enforcement === "verified-patch-bundle-approval-required"));
    assert.ok(status.riskBoundary.classes.some((item) => item.actionType === "self-development" && item.enforcement === "human-start-approval-required"));
    assert.ok(status.riskBoundary.classes.some((item) => item.actionType === "purchase" && item.enforcement === "blocked-until-connector-policy"));
    assert.ok(status.riskBoundary.summary.futureCapabilitiesBlocked.includes("purchase-requires-approval"));
    assert.equal(typeof status.queue.totals.pending, "number");
    assert.ok(Array.isArray(status.queue.byRun));
    assert.deepEqual(status.runs.recentFailures, []);

    const providerHealthCheckResponse = await fetch(`${baseUrl}/providers/codex/health-check`, {
      method: "POST",
      headers: {
        authorization: "Bearer secret"
      }
    });
    assert.equal(providerHealthCheckResponse.status, 200);
    providerHealthSchema.parse(await providerHealthCheckResponse.json());

    const unknownProviderHealthCheckResponse = await fetch(`${baseUrl}/providers/not-real/health-check`, {
      method: "POST",
      headers: {
        authorization: "Bearer secret"
      }
    });
    assert.equal(unknownProviderHealthCheckResponse.status, 404);

    const logsResponse = await fetch(`${baseUrl}/control-plane/logs?stream=stderr`, {
      headers: {
        authorization: "Bearer secret"
      }
    });
    assert.equal(logsResponse.status, 200);
    const logs = (await logsResponse.json()) as { stream: string; path: string; content: string };
    assert.equal(logs.stream, "stderr");
    assert.equal(typeof logs.content, "string");

    const unauthenticatedSecret = await fetch(`${baseUrl}/secrets`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        name: "Unauthenticated secret",
        kind: "provider-api-key",
        provider: "openai",
        value: "sk-test-unauthed"
      })
    });
    assert.equal(unauthenticatedSecret.status, 401);

    const secretResponse = await fetch(`${baseUrl}/secrets`, {
      method: "POST",
      headers: {
        authorization: "Bearer secret",
        "content-type": "application/json"
      },
      body: JSON.stringify({
        name: "OpenAI API test key",
        kind: "provider-api-key",
        provider: "openai",
        value: "sk-test-api-secret-value"
      })
    });
    assert.equal(secretResponse.status, 201);
    const apiSecret = (await secretResponse.json()) as { id: string; valuePreview: string };
    secretRecordSchema.parse(apiSecret);
    assert.equal(JSON.stringify(apiSecret).includes("sk-test-api-secret-value"), false);

    const secretStatusResponse = await fetch(`${baseUrl}/secrets/${apiSecret.id}/status`, {
      headers: {
        authorization: "Bearer secret"
      }
    });
    assert.equal(secretStatusResponse.status, 200);
    const apiSecretStatus = await secretStatusResponse.json();
    secretStatusSchema.parse(apiSecretStatus);
    assert.equal(JSON.stringify(apiSecretStatus).includes("sk-test-api-secret-value"), false);

    const providerHealthResponse = await fetch(`${baseUrl}/providers/health`, {
      headers: {
        authorization: "Bearer secret"
      }
    });
    assert.equal(providerHealthResponse.status, 200);
    const providerHealth = (await providerHealthResponse.json()) as {
      codex: { credential: { status: string; secretIds: string[] }; readiness: string; executionAvailable: boolean };
    };
    assert.equal(providerHealth.codex.credential.status, "present");
    assert.ok(providerHealth.codex.credential.secretIds.includes(apiSecret.id));
    assert.ok(["ready", "degraded", "unavailable"].includes(providerHealth.codex.readiness));
    assert.equal(typeof providerHealth.codex.executionAvailable, "boolean");

    const agentProviderHealthResponse = await fetch(`${baseUrl}/providers/health`, {
      headers: {
        authorization: "Bearer agent-secret"
      }
    });
    assert.equal(agentProviderHealthResponse.status, 200);
    const agentProviderHealth = (await agentProviderHealthResponse.json()) as {
      codex: { credential: { status: string; secretIds: string[]; detail: string } };
    };
    providerHealthSchema.parse(agentProviderHealth.codex);
    assert.equal(agentProviderHealth.codex.credential.status, "redacted");
    assert.deepEqual(agentProviderHealth.codex.credential.secretIds, []);
    assert.match(agentProviderHealth.codex.credential.detail, /operator-only/);

    const agentStatusResponse = await fetch(`${baseUrl}/control-plane/status`, {
      headers: {
        authorization: "Bearer agent-secret"
      }
    });
    assert.equal(agentStatusResponse.status, 200);
    const agentStatus = (await agentStatusResponse.json()) as {
      providers: { codex: { credential: { status: string; secretIds: string[]; detail: string } } };
    };
    controlPlaneStatusSchema.parse(agentStatus);
    assert.equal(agentStatus.providers.codex.credential.status, "redacted");
    assert.deepEqual(agentStatus.providers.codex.credential.secretIds, []);
    assert.match(agentStatus.providers.codex.credential.detail, /operator-only/);

    const created = await service.createRun({
      workflowTemplateId: "self-development",
      goal: "Require authenticated approval control.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    const notificationsResponse = await fetch(`${baseUrl}/notifications`, {
      headers: {
        authorization: "Bearer secret"
      }
    });
    assert.equal(notificationsResponse.status, 200);
    const notifications = (await notificationsResponse.json()) as {
      unreadCount: number;
      readCount: number;
      dismissedCount: number;
      criticalCount: number;
      notifications: Array<{ id: string; category: string; relatedId?: string; runId?: string; status: string }>;
    };
    notificationInboxSnapshotSchema.parse(notifications);
    assert.ok(notifications.unreadCount > 0);
    assert.ok(notifications.criticalCount > 0);
    const approvalNotification = notifications.notifications.find(
      (notification) =>
        notification.category === "approval" &&
        notification.relatedId === created.approvals[0].id &&
        notification.runId === created.run.id
    );
    assert.ok(approvalNotification);
    assert.ok(
      notifications.notifications.some((notification) => notification.id === approvalNotification.id && notification.status === "unread")
    );

    const scopedNotificationRead = await fetch(`${baseUrl}/notifications/${encodeURIComponent(approvalNotification.id)}/read`, {
      method: "POST",
      headers: {
        authorization: "Bearer agent-secret"
      }
    });
    assert.equal(scopedNotificationRead.status, 403);

    const readNotificationResponse = await fetch(`${baseUrl}/notifications/${encodeURIComponent(approvalNotification.id)}/read`, {
      method: "POST",
      headers: {
        authorization: "Bearer secret"
      }
    });
    assert.equal(readNotificationResponse.status, 200);
    const readNotifications = (await readNotificationResponse.json()) as {
      unreadCount: number;
      readCount: number;
      notifications: Array<{ id: string; status: string; readAt?: string }>;
    };
    notificationInboxSnapshotSchema.parse(readNotifications);
    assert.ok(readNotifications.readCount > 0);
    assert.ok(readNotifications.notifications.some((notification) => notification.id === approvalNotification.id && notification.status === "read"));

    const dismissNotificationResponse = await fetch(`${baseUrl}/notifications/${encodeURIComponent(approvalNotification.id)}/dismiss`, {
      method: "POST",
      headers: {
        authorization: "Bearer secret"
      }
    });
    assert.equal(dismissNotificationResponse.status, 200);
    const dismissedNotifications = (await dismissNotificationResponse.json()) as {
      dismissedCount: number;
      notifications: Array<{ id: string }>;
    };
    notificationInboxSnapshotSchema.parse(dismissedNotifications);
    assert.ok(dismissedNotifications.dismissedCount > 0);
    assert.equal(dismissedNotifications.notifications.some((notification) => notification.id === approvalNotification.id), false);

    const archiveNotificationResponse = await fetch(`${baseUrl}/notifications/${encodeURIComponent(approvalNotification.id)}/archive`, {
      method: "POST",
      headers: {
        authorization: "Bearer secret"
      }
    });
    assert.equal(archiveNotificationResponse.status, 200);
    notificationInboxSnapshotSchema.parse(await archiveNotificationResponse.json());

    const deleteNotificationResponse = await fetch(`${baseUrl}/notifications/${encodeURIComponent(approvalNotification.id)}/delete`, {
      method: "POST",
      headers: {
        authorization: "Bearer secret"
      }
    });
    assert.equal(deleteNotificationResponse.status, 200);
    notificationInboxSnapshotSchema.parse(await deleteNotificationResponse.json());

    const eventsAbort = new AbortController();
    const eventsResponse = await fetch(`${baseUrl}/events`, {
      headers: {
        authorization: "Bearer secret"
      },
      signal: eventsAbort.signal
    });
    assert.equal(eventsResponse.status, 200);
    assert.match(eventsResponse.headers.get("content-type") ?? "", /text\/event-stream/);
    const eventReader = eventsResponse.body?.getReader();
    assert.ok(eventReader);
    let eventStreamText = "";
    for (let attempt = 0; attempt < 5 && !eventStreamText.includes("event: notification-inbox"); attempt += 1) {
      const eventChunk = await eventReader.read();
      if (eventChunk.done) {
        break;
      }
      eventStreamText += new TextDecoder().decode(eventChunk.value);
    }
    eventsAbort.abort();
    assert.ok(eventStreamText.includes("event: notification-inbox"));

    const unauthenticatedApproval = await fetch(`${baseUrl}/approvals/${created.approvals[0].id}/approve`, {
      method: "POST"
    });
    assert.equal(unauthenticatedApproval.status, 401);

    const scopedTokenApproval = await fetch(`${baseUrl}/approvals/${created.approvals[0].id}/approve`, {
      method: "POST",
      headers: {
        authorization: "Bearer agent-secret",
        "content-type": "application/json"
      },
      body: JSON.stringify({
        actorType: "human",
        reviewedEvidence: true,
        reviewedHashes: true,
        reviewedPolicyClass: true,
        reviewerNote: "Scoped agent token attempted approval."
      })
    });
    assert.equal(scopedTokenApproval.status, 403);

    const agentApproval = await fetch(`${baseUrl}/approvals/${created.approvals[0].id}/approve`, {
      method: "POST",
      headers: {
        authorization: "Bearer secret",
        "content-type": "application/json"
      },
      body: JSON.stringify({
        actorType: "agent",
        reviewedEvidence: true,
        reviewedHashes: true,
        reviewedPolicyClass: true,
        reviewerNote: "Agent attempted to approve."
      })
    });
    assert.equal(agentApproval.status, 403);

    const missingReviewApproval = await fetch(`${baseUrl}/approvals/${created.approvals[0].id}/approve`, {
      method: "POST",
      headers: {
        authorization: "Bearer secret",
        "content-type": "application/json"
      },
      body: JSON.stringify({
        actorType: "human",
        reviewerNote: "Reviewer skipped evidence flags."
      })
    });
    assert.equal(missingReviewApproval.status, 400);

    const authenticatedApproval = await fetch(`${baseUrl}/approvals/${created.approvals[0].id}/approve`, {
      method: "POST",
      headers: {
        authorization: "Bearer secret",
        "content-type": "application/json"
      },
      body: JSON.stringify({
        actorType: "human",
        reviewedEvidence: true,
        reviewedHashes: true,
        reviewedPolicyClass: true,
        reviewerNote: "Evidence, hashes, and policy class reviewed."
      })
    });
    assert.equal(authenticatedApproval.status, 200);
    const approvalPayload = (await authenticatedApproval.json()) as { approvals: Array<{ id: string; reviewerDecision?: string }> };
    const approved = approvalPayload.approvals.find((approval) => approval.id === created.approvals[0].id);
    assert.match(approved?.reviewerDecision ?? "", /Evidence, hashes, and policy class reviewed/);

    const auditResponse = await fetch(`${baseUrl}/runs/${created.run.id}/audit`, {
      headers: {
        authorization: "Bearer secret"
      }
    });
    assert.equal(auditResponse.status, 200);
    const audit = (await auditResponse.json()) as { run: { id: string }; artifacts: Array<{ sha256: string }> };
    assert.equal(audit.run.id, created.run.id);
    assert.ok(audit.artifacts.every((artifact) => artifact.sha256.length === 64));
  } finally {
    await closeServer(server);
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("api-worker control plane processes queued API runs in the background", async () => {
  const baseDir = await createTestBaseDir();
  const config = resolveControlPlaneConfig({
    cwd: baseDir,
    env: {
      AGENT_HARNESS_DATA_DIR: path.join(baseDir, "control-data"),
      AGENT_HARNESS_WORKER_MODE: "api-worker"
    }
  });
  const { server, service, worker } = await createApiServer(baseDir, {
    config,
    workerPollIntervalMs: 60_000,
    validateContracts: true
  });

  try {
    const baseUrl = await listen(server);
    await waitFor(
      async () => worker?.getStatus(),
      (status) => Boolean(status?.lastCycleAt),
      { timeoutMs: 2000, intervalMs: 10 }
    );

    const createResponse = await fetch(`${baseUrl}/runs`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        workflowTemplateId: "coding-implementation",
        goal: "Process queued work from the control-plane worker.",
        repoPath: path.join(baseDir, "repo"),
        verifier: {
          command: ["node", "-e", "process.exit(0)"]
        }
      })
    });
    assert.equal(createResponse.status, 201);
    const created = (await createResponse.json()) as { run: { id: string; status: string } };
    assert.equal(created.run.status, "queued");

    const finished = await waitFor(
      async () => {
        const response = await fetch(`${baseUrl}/runs/${created.run.id}`);
        return (await response.json()) as { run: { status: string }; summary: { currentCheckpoint: string } };
      },
      (detail) => detail.run.status === "completed",
      { timeoutMs: 15000 }
    );

    assert.equal(finished.summary.currentCheckpoint, "completed");
    assert.match(service.getRun(created.run.id).run.workspacePath, /control-data/);

    type ControlPlaneStatusResponse = {
      server: { dataDir: string; workflowDir: string; skillDir: string };
      worker: { totalProcessed: number; state: string };
      queue: { totals: { pending: number; running: number; retryScheduled: number; blocked: number }; byRun: Array<{ runId: string }> };
      runs: { byStatus: Record<string, number>; activeRuns: Array<{ runId: string; currentCheckpoint: string }> };
    };
    const status = await waitFor(
      async () => {
        const statusResponse = await fetch(`${baseUrl}/control-plane/status`);
        return (await statusResponse.json()) as ControlPlaneStatusResponse;
      },
      (detail) => detail.worker.totalProcessed > 0 && detail.runs.byStatus.completed === 1,
      { timeoutMs: 15000 }
    );
    controlPlaneStatusSchema.parse(status);
    assert.equal(status.server.dataDir, path.join(baseDir, "control-data"));
    assert.equal(status.server.workflowDir, path.join(baseDir, "workflows"));
    assert.equal(status.server.skillDir, path.join(baseDir, "src", "skills", "manifests"));
    assert.ok(status.worker.totalProcessed > 0);
    assert.ok(["idle", "running"].includes(status.worker.state));
    assert.equal(status.runs.byStatus.completed, 1);
    assert.equal(status.queue.totals.pending, 0);
    assert.ok(status.runs.activeRuns.some((run) => run.runId === created.run.id && run.currentCheckpoint === "completed"));
    assert.ok(status.queue.byRun.some((run) => run.runId === created.run.id));
  } finally {
    await closeServer(server);
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("api-worker wakes for coordinator-created queued runs", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n", "utf8");
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["add", "README.md"], { cwd: repoPath });
  await execFileAsync("git", ["-c", "user.name=Aegis Test", "-c", "user.email=aegis@example.test", "commit", "-m", "Initial fixture"], { cwd: repoPath });
  const codingGateway = createCodingEditGateway("# Updated By Coordinator Worker Wake\n");
  const config = resolveControlPlaneConfig({
    cwd: baseDir,
    env: {
      AGENT_HARNESS_DATA_DIR: path.join(baseDir, "control-data"),
      AGENT_HARNESS_WORKER_MODE: "api-worker"
    }
  });
  const { server, service, worker } = await createApiServer(baseDir, {
    config,
    workerPollIntervalMs: 60_000,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind !== "coordinator-tool-plan") {
          return codingGateway.generate(request);
        }
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            toolCalls: [],
            actionPlan: {
              version: "1.0",
              summary: "Queue a focused implementation run.",
              rationale: "The user asked for a concrete coding task.",
              references: {},
              actions: [
                {
                  type: "queue-run",
                  summary: "Queue the focused implementation run.",
                  rationale: "A delegated coding run should do the work.",
                  request: "Update the fixture README with a short note.",
                  workflowTemplateId: "single-agent-coding",
                  repoPath,
                  requestExternalWrite: true
                }
              ],
              risk: {
                requiresApproval: false
              }
            }
          })
        };
      }
    },
    validateContracts: true
  });

  try {
    const baseUrl = await listen(server);
    await waitFor(
      async () => worker?.getStatus(),
      (status) => Boolean(status?.lastCycleAt),
      { timeoutMs: 2000, intervalMs: 10 }
    );

    const conversationResponse = await fetch(`${baseUrl}/coordinator/conversations`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        title: "Coordinator worker wake",
        origin: "dashboard",
        createInitialEvent: false
      })
    });
    assert.equal(conversationResponse.status, 201);
    const conversation = (await conversationResponse.json()) as { session: { id: string } };

    const messageResponse = await fetch(`${baseUrl}/coordinator/conversations/${conversation.session.id}/messages`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        content: "Queue a focused implementation run.",
        repoPath
      })
    });
    assert.equal(messageResponse.status, 201);
    const queued = (await messageResponse.json()) as { action: { type: string; runId?: string }; run?: { id: string; status: string } };
    assert.equal(queued.action.type, "queued-run");
    const runId = queued.action.runId ?? queued.run?.id ?? "";
    assert.ok(runId);
    assert.equal(queued.run?.status, "queued");

    const started = await waitFor(
      async () => {
        const response = await fetch(`${baseUrl}/runs/${runId}`);
        return (await response.json()) as { run: { status: string }; summary: { currentCheckpoint: string } };
      },
      (detail) => detail.run.status === "waiting_for_approval",
      { timeoutMs: 15000 }
    );
    assert.equal(started.summary.currentCheckpoint, "approval");
    await waitFor(
      async () => worker?.getStatus(),
      (status) => (status?.totalProcessed ?? 0) > 0,
      { timeoutMs: 5000, intervalMs: 10 }
    );
  } finally {
    await closeServer(server);
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("runtime operator contract validation rejects invalid endpoint payloads when enabled", async () => {
  const baseDir = await createTestBaseDir();
  const { server, service } = await createApiServer(baseDir, {
    config: resolveControlPlaneConfig({
      cwd: baseDir,
      env: {
        AGENT_HARNESS_DATA_DIR: baseDir,
        AGENT_HARNESS_WORKER_MODE: "api-only"
      }
    }),
    validateContracts: true
  });

  try {
    const baseUrl = await listen(server);
    (service as unknown as { getCommandCenter: () => unknown }).getCommandCenter = () => ({
      generatedAt: new Date().toISOString()
    });

    const response = await fetch(`${baseUrl}/coordinator/command-center`);
    assert.equal(response.status, 500);
    const payload = (await response.json()) as { error: string };
    assert.match(payload.error, /Response contract validation failed for GET \/coordinator\/command-center/);
  } finally {
    await closeServer(server);
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("failed runs expose last failure and can be retried as a new queued run", async () => {
  const baseDir = await createTestBaseDir();
  const { server, service } = await createApiServer(baseDir, {
    config: resolveControlPlaneConfig({
      cwd: baseDir,
      env: {
        AGENT_HARNESS_DATA_DIR: baseDir,
        AGENT_HARNESS_WORKER_MODE: "api-only"
      }
    })
  });

  try {
    const failed = await service.createRun({
      workflowTemplateId: "coding-implementation",
      goal: "Create a retryable failed run.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(1)"]
      }
    });
    assert.equal(failed.run.status, "failed");
    assert.ok(failed.summary.lastFailure);
    const replayPacket = await service.createRunReplayPacket(failed.run.id);
    runReplayPacketSchema.parse(replayPacket);
    assert.equal(replayPacket.run.id, failed.run.id);
    assert.equal(replayPacket.capturedInput.goal, failed.run.goal);
    assert.equal(replayPacket.capturedInput.workflowTemplateId, "coding-implementation");
    assert.ok(replayPacket.workflowSnapshot);
    assert.equal(replayPacket.workflowSnapshot.id, "coding-implementation");
    assert.ok(replayPacket.taskInputs.some((task) => task.role === "verifier"));
    assert.equal(replayPacket.artifactManifest.length, replayPacket.artifactHashes.length);
    assert.equal(replayPacket.replayPlan.mode, "dry-run-only");
    assert.equal(replayPacket.replayPlan.canReplayAutomatically, false);
    assert.ok(replayPacket.replayPlan.steps.some((step) => step.includes("replay-from-packet")));
    assert.ok(replayPacket.reproduction.notes.some((note) => note.includes("Latest failure")));
    assert.ok(replayPacket.traceTail.some((event) => event.type === "run.failed" || event.type === "job.failed"));

    const baseUrl = await listen(server);
    const replayResponse = await fetch(`${baseUrl}/runs/${failed.run.id}/replay-packet`);
    assert.equal(replayResponse.status, 200);
    runReplayPacketSchema.parse(await replayResponse.json());

    const conversation = service.createConversationSession({
      title: "Retry conversation",
      origin: "dashboard",
      activeRunId: failed.run.id
    });
    const linkedConversation = service.appendConversationEvent(conversation.session.id, {
      source: "coordinator",
      type: "run-link",
      content: "Open failed run.",
      runId: failed.run.id
    });
    const runLinkEventId = linkedConversation.events.find((event) => event.type === "run-link" && event.runId === failed.run.id)?.id ?? "";
    assert.ok(runLinkEventId);

    const retryRequest = {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        conversationId: conversation.session.id,
        replaceConversationRunLinkEventId: runLinkEventId
      })
    };
    const [retryResponse, duplicateRetryResponse] = await Promise.all([
      fetch(`${baseUrl}/runs/${failed.run.id}/retry`, retryRequest),
      fetch(`${baseUrl}/runs/${failed.run.id}/retry`, retryRequest)
    ]);
    assert.equal(retryResponse.status, 201);
    assert.equal(duplicateRetryResponse.status, 201);
    const retried = (await retryResponse.json()) as { run: { id: string; status: string; goal: string } };
    const duplicateRetry = (await duplicateRetryResponse.json()) as { run: { id: string; status: string; goal: string } };
    assert.notEqual(retried.run.id, failed.run.id);
    assert.equal(duplicateRetry.run.id, retried.run.id);
    assert.equal(retried.run.status, "queued");
    assert.equal(retried.run.goal, failed.run.goal);
    const conversationAfterRetry = service.getConversationSession(conversation.session.id);
    assert.equal(conversationAfterRetry.session.activeRunId, retried.run.id);
    assert.equal(conversationAfterRetry.events.find((event) => event.id === runLinkEventId)?.runId, retried.run.id);
    assert.equal(service.listRuns().filter((run) => run.goal === failed.run.goal && run.id !== failed.run.id).length, 1);
  } finally {
    await closeServer(server);
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
