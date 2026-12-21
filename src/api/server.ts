import http from "node:http";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { URL } from "node:url";

import { ModelGateway } from "../model-runtime";
import { createHarnessService, HarnessService } from "../orchestrator";
import { ControlPlaneConfig, resolveControlPlaneConfig } from "./config";
import { SHELL_CSS, SHELL_HTML, SHELL_JS } from "./ui";
import {
  buildControlPlaneStatus,
  canServeStaticUi,
  classifyApiOperation,
  CONTROL_PLANE_STATUS_CACHE_MS,
  forbidden,
  isOperationAllowedForAuthContext,
  json,
  localBrowserMutationBoundaryViolation,
  shouldValidateContracts,
  statusCodeForApiError,
  text,
  unauthorized,
  authenticateRequest
} from "./server-helpers";
import { handleAgentClientRoutes } from "./routes/agent-client";
import { handleAgentProfileRoutes } from "./routes/agent-profiles";
import { handleAudioSessionRoutes } from "./routes/audio-sessions";
import { handleAppleDeveloperRoutes } from "./routes/apple-developer";
import { handleAutomationRoutes } from "./routes/automations";
import { handleApprovalNotificationAuditRoutes } from "./routes/approval-notification-audit";
import { handleCapabilitiesRoute } from "./routes/capabilities";
import { handleControlPlaneRoutes } from "./routes/control-plane";
import { handleCoordinatorRoutes } from "./routes/coordinator";
import { handleDashboardRoutes } from "./routes/dashboard";
import { handleMemoryRoutes } from "./routes/memory";
import { handleModelRoutes } from "./routes/models";
import { handleOAuthRoutes } from "./routes/oauth";
import { handlePlannerRoutes } from "./routes/planner";
import { handlePlaidRoutes } from "./routes/plaid";
import { handleProjectContextRoutes } from "./routes/project-context";
import { handleResearchSourceRoutes } from "./routes/research-sources";
import { handleRunRoutes } from "./routes/runs";
import { handleSecretRoutes } from "./routes/secrets";
import { handleShellRoutes } from "./routes/shell";
import { handleSkillsRoute } from "./routes/skills";
import { handleWorkflowRoutes } from "./routes/workflows";
import { ControlPlaneWorker } from "./worker";

const STATIC_ASSET_ROOT = path.resolve(process.cwd(), "static");
const STATIC_ASSET_MIME_TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "application/javascript; charset=utf-8",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8"
};

export interface CreateApiServerOptions {
  config?: ControlPlaneConfig;
  workerPollIntervalMs?: number;
  liveModels?: boolean;
  modelGateway?: ModelGateway;
  validateContracts?: boolean;
}

export async function createApiServer(baseDir = process.cwd(), options: CreateApiServerOptions = {}): Promise<{
  server: http.Server;
  service: HarnessService;
  config: ControlPlaneConfig;
  worker?: ControlPlaneWorker;
}> {
  const config =
    options.config ??
    resolveControlPlaneConfig({
      cwd: baseDir,
      overrides: {
        dataDir: baseDir
      }
    });
  let notifyRunQueueChanged: (() => void) | undefined;
  const service = await createHarnessService(config.dataDir, {
    workflowDir: config.workflowDir,
    skillDir: config.skillDir,
    requireSelectedProjectWorkflow: true,
    liveModels: options.liveModels ?? false,
    modelGateway: options.modelGateway,
    onQueueChanged: () => notifyRunQueueChanged?.()
  });
  const cachedControlPlaneStatus = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>();
  const pendingControlPlaneStatus = new Map<string, Promise<Record<string, unknown>>>();
  let controlPlaneStatusCacheVersion = 0;
  const invalidateControlPlaneStatusCache = () => {
    controlPlaneStatusCacheVersion += 1;
    cachedControlPlaneStatus.clear();
    pendingControlPlaneStatus.clear();
  };
  const worker =
    config.workerMode === "api-worker"
      ? new ControlPlaneWorker(service, {
          pollIntervalMs: options.workerPollIntervalMs,
          maintenanceIntervalMs: config.maintenanceIntervalMs,
          onCycleComplete: invalidateControlPlaneStatusCache
        })
      : undefined;
  const validateContracts = options.validateContracts ?? shouldValidateContracts();
  notifyRunQueueChanged = () => {
    invalidateControlPlaneStatusCache();
    worker?.wake();
  };

  const getControlPlaneStatus = async (options: { includeAllRuns?: boolean; redactProviderCredentials?: boolean } = {}): Promise<Record<string, unknown>> => {
    if (options.redactProviderCredentials) {
      return buildControlPlaneStatus(service, config, worker, options);
    }
    const cacheKey = options.includeAllRuns ? "all" : "dashboard";
    const now = Date.now();
    const cached = cachedControlPlaneStatus.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.payload;
    }
    const pending = pendingControlPlaneStatus.get(cacheKey);
    if (pending) {
      return pending;
    }
    const cacheVersion = controlPlaneStatusCacheVersion;
    const nextPending = buildControlPlaneStatus(service, config, worker, options).then((payload) => {
      if (cacheVersion === controlPlaneStatusCacheVersion) {
        cachedControlPlaneStatus.set(cacheKey, {
          expiresAt: Date.now() + CONTROL_PLANE_STATUS_CACHE_MS,
          payload
        });
      }
      return payload;
    }).finally(() => {
      if (pendingControlPlaneStatus.get(cacheKey) === nextPending) {
        pendingControlPlaneStatus.delete(cacheKey);
      }
    });
    pendingControlPlaneStatus.set(cacheKey, nextPending);
    return nextPending;
  };

  const server = http.createServer(async (request, response) => {
    try {
      const method = request.method ?? "GET";
      const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "127.0.0.1"}`);
      const segments = url.pathname.split("/").filter(Boolean);

      if (method === "GET" && url.pathname === "/health") {
        return json(response, 200, {
          ok: true,
          name: "aegis",
          mode: "control-plane"
        });
      }

      if (method === "GET" && url.pathname.startsWith("/assets/")) {
        if (!canServeStaticUi(request, config)) {
          return unauthorized(response);
        }
        return serveStaticAsset(url.pathname, response);
      }

      if (method === "GET" && url.pathname === "/") {
        if (!canServeStaticUi(request, config)) {
          return unauthorized(response);
        }
        return text(response, 200, SHELL_HTML, "text/html; charset=utf-8");
      }

      if (method === "GET" && url.pathname === "/dashboard/styles.css") {
        if (!canServeStaticUi(request, config)) {
          return unauthorized(response);
        }
        return text(response, 200, SHELL_CSS, "text/css; charset=utf-8");
      }

      if (method === "GET" && url.pathname === "/dashboard/app.js") {
        if (!canServeStaticUi(request, config)) {
          return unauthorized(response);
        }
        return text(response, 200, SHELL_JS, "application/javascript; charset=utf-8");
      }

      if (method === "GET" && url.pathname === "/oauth/callback") {
        const state = url.searchParams.get("state");
        const code = url.searchParams.get("code");
        if (!state || !code) {
          return text(response, 400, "OAuth callback is missing state or code.", "text/plain; charset=utf-8");
        }
        try {
          const account = await service.completeOAuthAuthorization({ state, code });
          return text(
            response,
            200,
            oauthCallbackSuccessHtml(account),
            "text/html; charset=utf-8"
          );
        } catch (error) {
          return text(
            response,
            500,
            `OAuth callback failed: ${error instanceof Error ? error.message : String(error)}`,
            "text/plain; charset=utf-8"
          );
        }
      }

      response.setHeader("content-type", "application/json");

      const authContext = authenticateRequest(request, config);
      if (!authContext) {
        return unauthorized(response);
      }
      if (!isOperationAllowedForAuthContext(authContext, classifyApiOperation(method, segments))) {
        return forbidden(response, "Forbidden for this token scope.");
      }
      const browserMutationBoundaryViolation = localBrowserMutationBoundaryViolation(request, url, authContext, config);
      if (browserMutationBoundaryViolation) {
        return forbidden(response, browserMutationBoundaryViolation);
      }
      const routeContext = {
        request,
        response,
        method,
        url,
        segments,
        service,
        config,
        authContext,
        validateContracts,
        getControlPlaneStatus,
        notifyRunQueueChanged
      };

      if (await handleCapabilitiesRoute(routeContext)) {
        return;
      }

      if (await handleSkillsRoute(routeContext)) {
        return;
      }

      if (await handleAgentProfileRoutes(routeContext)) {
        return;
      }

      if (await handleModelRoutes(routeContext)) {
        return;
      }

      if (await handleWorkflowRoutes(routeContext)) {
        return;
      }

      if (await handleAutomationRoutes(routeContext)) {
        return;
      }

      if (await handleMemoryRoutes(routeContext)) {
        return;
      }

      if (await handleAudioSessionRoutes(routeContext)) {
        return;
      }

      if (await handleSecretRoutes(routeContext)) {
        return;
      }

      if (await handleAppleDeveloperRoutes(routeContext)) {
        return;
      }

      if (await handlePlaidRoutes(routeContext)) {
        return;
      }

      if (await handleOAuthRoutes(routeContext)) {
        return;
      }

      if (await handleProjectContextRoutes(routeContext)) {
        return;
      }

      if (await handleResearchSourceRoutes(routeContext)) {
        return;
      }

      if (await handleShellRoutes(routeContext)) {
        return;
      }

      if (await handleAgentClientRoutes(routeContext)) {
        return;
      }

      if (await handleApprovalNotificationAuditRoutes(routeContext)) {
        return;
      }

      if (await handleControlPlaneRoutes(routeContext)) {
        return;
      }

      if (await handleCoordinatorRoutes(routeContext)) {
        return;
      }

      if (await handleRunRoutes(routeContext)) {
        return;
      }

      if (await handlePlannerRoutes(routeContext)) {
        return;
      }

      if (await handleDashboardRoutes(routeContext)) {
        return;
      }

      return json(response, 404, {
        error: "Not found"
      });
    } catch (error) {
      if (response.headersSent || response.writableEnded || response.destroyed) {
        if (!response.writableEnded && !response.destroyed) {
          response.end();
        }
        return;
      }
      const message = error instanceof Error ? error.message : "Unexpected error";
      return json(response, statusCodeForApiError(error), {
        error: message
      });
    }
  });

  if (worker) {
    worker.start();
    server.once("close", () => worker.stop());
  }

  return {
    server,
    service,
    config,
    worker
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function oauthCallbackSuccessHtml(account: { id: string; connectorId: string; accountEmail?: string | null; label?: string | null }): string {
  const connectorName = oauthCallbackConnectorName(account.connectorId);
  const accountLabel = account.accountEmail || account.label || `${connectorName} account`;
  const payload = JSON.stringify({
    type: "aegis-oauth-connected",
    connectorId: account.connectorId,
    accountId: account.id,
    accountEmail: account.accountEmail || "",
    label: account.label || ""
  }).replace(/</g, "\\u003c");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(connectorName)} connected</title><style>body{font-family:Inter,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;margin:0;min-height:100vh;display:grid;place-items:center;background:#10151f;color:#eef2f7}main{max-width:420px;padding:28px;text-align:center}h1{margin:0 0 10px;font-size:1.25rem}p{margin:0;color:#94a3b8;line-height:1.5}</style></head><body><main><h1>${escapeHtml(connectorName)} connected</h1><p>${escapeHtml(accountLabel)} is connected. This window will close and the account list will refresh.</p></main><script>(function(){var payload=${payload};try{if(window.opener&&!window.opener.closed){window.opener.postMessage(payload,window.location.origin);}}catch(error){}window.setTimeout(function(){window.close();},900);}());</script></body></html>`;
}

function oauthCallbackConnectorName(connectorId: string): string {
  const names: Record<string, string> = {
    gmail: "Gmail",
    "google-drive": "Google Drive",
    "google-calendar": "Google Calendar",
    "google-chat": "Google Chat",
    "google-meet": "Google Meet",
    "google-docs": "Google Docs",
    "google-sheets": "Google Sheets",
    "google-slides": "Google Slides",
    "google-analytics": "Google Analytics",
    youtube: "YouTube",
    github: "GitHub",
    gitlab: "GitLab",
    jira: "Jira",
    slack: "Slack"
  };
  return names[connectorId] || connectorId.split("-").map((part) => part ? part[0].toUpperCase() + part.slice(1) : part).join(" ");
}

function serveStaticAsset(urlPath: string, response: http.ServerResponse): void {
  let relativePath: string;
  try {
    relativePath = decodeURIComponent(urlPath.slice("/assets/".length));
  } catch {
    return text(response, 400, "Invalid asset path.", "text/plain; charset=utf-8");
  }
  if (!relativePath || relativePath.includes("\0")) {
    return text(response, 400, "Invalid asset path.", "text/plain; charset=utf-8");
  }

  const assetPath = path.resolve(STATIC_ASSET_ROOT, relativePath);
  if (assetPath !== STATIC_ASSET_ROOT && !assetPath.startsWith(`${STATIC_ASSET_ROOT}${path.sep}`)) {
    return text(response, 403, "Asset path is outside the static asset root.", "text/plain; charset=utf-8");
  }

  fs.stat(assetPath, (statError, stats) => {
    if (statError || !stats.isFile()) {
      return text(response, 404, "Asset not found.", "text/plain; charset=utf-8");
    }
    response.statusCode = 200;
    response.setHeader("content-type", STATIC_ASSET_MIME_TYPES[path.extname(assetPath)] ?? "application/octet-stream");
    response.setHeader("cache-control", "public, max-age=31536000, immutable");
    fs.createReadStream(assetPath)
      .on("error", () => {
        if (!response.headersSent) {
          return text(response, 500, "Unable to read asset.", "text/plain; charset=utf-8");
        }
        response.destroy();
      })
      .pipe(response);
  });
}

async function main(): Promise<void> {
  const config = resolveControlPlaneConfig();
  const { server, service, worker } = await createApiServer(config.dataDir, {
    config,
    liveModels: true
  });

  server.listen(config.port, config.host, () => {
    process.stdout.write(
      `Aegis control plane listening on http://${config.host}:${config.port} (${config.workerMode})\n`
    );
  });

  const shutdown = () => {
    worker?.stop();
    service.close();
    server.close();
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

if (require.main === module) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  });
}
