import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import { promisify } from "node:util";

import {
  sendReportOpsWorkerRequest,
  validateReportOpsClaimedJob,
  type ReportOpsWorkerAction,
  type ReportOpsWorkerRequestInput,
  type ReportOpsWorkerRequestOutput
} from "../reportops-worker-client";
import type { ToolHandlerContext, ToolManifest } from "./index";
import { resolveWithinRepoRoot as resolveWithin } from "./repo-boundary";

const execFileAsync = promisify(execFile);

interface ToolRegistryLike {
  register<Input, Output>(tool: ToolManifest<Input, Output>): void;
}

export interface TriggerManualChatInput {
  message: string;
  projectId?: string;
  sessionId?: string;
  metadata?: Record<string, unknown>;
}

export interface TriggerManualChatOutput {
  eventType: "manual-chat";
  message: string;
  projectId?: string;
  sessionId?: string;
  metadata: Record<string, unknown>;
}

export interface TriggerManualRunInput {
  requestedBy?: string;
  metadata?: Record<string, unknown>;
}

export interface TriggerManualRunOutput {
  eventType: "manual";
  requestedBy?: string;
  metadata: Record<string, unknown>;
}

export interface TriggerScheduleInput {
  intervalMs?: number;
  timezone?: string;
  startTime?: string;
}

export interface TriggerScheduleOutput {
  eventType: "schedule";
  nextRunAt: string;
  timezone: string;
}

export interface TriggerWebhookInput {
  path: string;
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
}

export interface TriggerWebhookOutput {
  eventType: "webhook";
  path: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

export interface TriggerFileWatchInput {
  path: string;
  eventTypes?: string[];
}

export interface TriggerFileWatchOutput {
  eventType: "file-watch";
  path: string;
  exists: boolean;
  isDirectory: boolean;
  size?: number;
  modifiedAt?: string;
  watchedEvents: string[];
}

export interface TriggerGitChangeInput {
  scope?: "status" | "diff";
}

export interface TriggerGitChangeOutput {
  eventType: "git-change";
  scope: "status" | "diff";
  output: string;
}

export interface TriggerProviderHealthInput {
  provider: string;
  state: "healthy" | "degraded" | "down";
  details?: string;
}

export interface TriggerProviderHealthOutput {
  eventType: "provider-health";
  provider: string;
  state: "healthy" | "degraded" | "down";
  details?: string;
}

export interface ReportOpsWorkerToolInput extends Omit<ReportOpsWorkerRequestInput, "action"> {
  action?: ReportOpsWorkerAction;
  baseUrl?: string;
  baseUrlSecretId?: string;
  workerId?: string;
  workerIdSecretId?: string;
  tokenSecretId: string;
  hmacSecretId?: string;
  keyId?: string;
  keyIdSecretId?: string;
}

export interface ReportOpsWorkerToolOutput extends ReportOpsWorkerRequestOutput {
  claimValid?: boolean;
  claimInvalidReason?: string;
  job?: unknown;
  pollAfterSeconds?: unknown;
  error?: unknown;
}

export function registerTriggerReportOpsTools(registry: ToolRegistryLike): void {
  registry.register<TriggerManualRunInput, TriggerManualRunOutput>({
    id: "trigger.manual",
    actionType: "workflow-control",
    requiredAllowlist: ["workflow:trigger"],
    description: "Normalize a workflow screen manual run into a trigger event.",
    target: (input) => input.requestedBy ?? "workflow-screen",
    describeResult: (result) => result.eventType,
    handler: async (input) => ({
      eventType: "manual",
      requestedBy: input.requestedBy,
      metadata: input.metadata ?? {}
    })
  });

  registry.register<TriggerManualChatInput, TriggerManualChatOutput>({
    id: "trigger.manual-chat",
    actionType: "workflow-control",
    requiredAllowlist: ["workflow:trigger"],
    description: "Normalize a manual chat request into a workflow trigger event.",
    target: (input) => input.sessionId ?? input.projectId ?? "manual-chat",
    describeResult: (result) => result.eventType,
    handler: async (input) => ({
      eventType: "manual-chat",
      message: input.message,
      projectId: input.projectId,
      sessionId: input.sessionId,
      metadata: input.metadata ?? {}
    })
  });

  registry.register<TriggerScheduleInput, TriggerScheduleOutput>({
    id: "trigger.schedule",
    actionType: "workflow-control",
    requiredAllowlist: ["schedule:read", "schedule:write"],
    description: "Calculate the next scheduled workflow trigger time.",
    target: (input) => input.startTime ?? `${input.intervalMs ?? 0}ms`,
    describeResult: (result) => result.nextRunAt,
    handler: async (input) => {
      const timezone = input.timezone ?? "UTC";
      const startAt = input.startTime ? Date.parse(input.startTime) : Date.now();
      const intervalMs = Math.max(0, input.intervalMs ?? 0);
      const nextRunAt = new Date(Math.max(Date.now(), startAt) + intervalMs).toISOString();
      return { eventType: "schedule", nextRunAt, timezone };
    }
  });

  registry.register<ReportOpsWorkerToolInput, ReportOpsWorkerToolOutput>({
    id: "trigger.reportops-worker-poll",
    actionType: "external-write",
    requiredAllowlist: ["reportops:worker", "external-write"],
    description: "Poll the ReportOps worker API for the next queued report job using secret-backed worker credentials.",
    target: (input) => `${input.baseUrl ?? input.baseUrlSecretId ?? "reportops-api"} /api/worker/jobs/next`,
    describeResult: (result) => result.job ? `claimed ${String((result.job as Record<string, unknown>).jobId ?? "job")}` : "no job",
    handler: async (input, context) => reportopsWorkerRequestPrimitive({ ...input, action: "claim-next" }, context)
  });

  registry.register<TriggerWebhookInput, TriggerWebhookOutput>({
    id: "trigger.webhook",
    actionType: "workflow-control",
    requiredAllowlist: ["webhook:receive"],
    description: "Normalize an inbound webhook event payload.",
    target: (input) => `${input.method ?? "POST"} ${input.path}`,
    describeResult: (result) => result.eventType,
    handler: async (input) => ({
      eventType: "webhook",
      path: input.path,
      method: input.method ?? "POST",
      headers: input.headers ?? {},
      body: input.body ?? null
    })
  });

  registry.register<TriggerFileWatchInput, TriggerFileWatchOutput>({
    id: "trigger.file-watch",
    actionType: "filesystem-read",
    requiredAllowlist: ["filesystem:watch", "filesystem:read"],
    description: "Inspect a local file-watch target and return a normalized watch event seed.",
    target: (input) => input.path,
    describeResult: (result) => result.exists ? "exists" : "missing",
    handler: async (input, context) => inspectFileWatchTarget(input, context)
  });

  registry.register<TriggerGitChangeInput, TriggerGitChangeOutput>({
    id: "trigger.git-change",
    actionType: "repo-read",
    requiredAllowlist: ["repo:read"],
    description: "Read repository status or diff as a normalized git-change trigger event.",
    target: (input) => input.scope ?? "status",
    describeResult: (result) => `${result.scope} (${result.output.length} char(s))`,
    handler: async (input, context) => inspectGitChange(input, context)
  });

  registry.register<TriggerProviderHealthInput, TriggerProviderHealthOutput>({
    id: "trigger.provider-health",
    actionType: "workflow-control",
    requiredAllowlist: ["provider:health-read"],
    description: "Normalize a provider health state change into a workflow trigger event.",
    target: (input) => `${input.provider}:${input.state}`,
    describeResult: (result) => result.state,
    handler: async (input) => ({
      eventType: "provider-health",
      provider: input.provider,
      state: input.state,
      details: input.details
    })
  });
}

export function registerReportOpsWorkerTools(registry: ToolRegistryLike): void {
  registry.register<ReportOpsWorkerToolInput, ReportOpsWorkerToolOutput>({
    id: "reportops.worker-request",
    actionType: "external-write",
    requiredAllowlist: ["reportops:worker", "external-write"],
    description: "Send a signed ReportOps worker API request for heartbeat, events, artifact URL negotiation, or terminal job status.",
    target: (input) => `${input.action} ${input.jobId ?? input.artifactId ?? input.capability ?? "reportops-worker"}`,
    describeResult: (result) => `${result.status} ${result.statusText}`,
    handler: async (input, context) => reportopsWorkerRequestPrimitive(input, context)
  });
}

async function reportopsWorkerRequestPrimitive(input: ReportOpsWorkerToolInput, context: ToolHandlerContext): Promise<ReportOpsWorkerToolOutput> {
  const action = input.action;
  if (!action) {
    throw new Error("ReportOps worker action is required.");
  }
  const credentials = {
    baseUrl: input.baseUrl ?? await readToolSecret(context, input.baseUrlSecretId, "ReportOps API base URL"),
    workerId: input.workerId ?? await readToolSecret(context, input.workerIdSecretId, "ReportOps worker id"),
    token: await readToolSecret(context, input.tokenSecretId, "ReportOps worker API token"),
    hmacSecret: input.hmacSecretId ? await readToolSecret(context, input.hmacSecretId, "ReportOps worker HMAC secret") : undefined,
    keyId: input.keyId ?? (input.keyIdSecretId ? await readToolSecret(context, input.keyIdSecretId, "ReportOps worker key id") : undefined)
  };
  const requestInput: ReportOpsWorkerRequestInput = { ...input, action };
  const output = await sendReportOpsWorkerRequest(credentials, requestInput, { signal: context.signal });
  const merged: ReportOpsWorkerToolOutput = {
    ...output,
    ...(isPlainObject(output.json) ? output.json : {})
  };
  if (action === "claim-next" && output.json !== undefined) {
    const validation = validateReportOpsClaimedJob(output.json);
    merged.claimValid = validation.valid;
    if (!validation.valid) {
      merged.claimInvalidReason = validation.reason;
    }
  }
  return merged;
}

async function readToolSecret(context: ToolHandlerContext, secretId: string | undefined, label: string): Promise<string> {
  if (!secretId) {
    throw new Error(`${label} secret id is required.`);
  }
  if (!context.secrets) {
    throw new Error("Secret runtime is not available for this tool execution.");
  }
  return context.secrets.readSecret(secretId);
}

async function inspectFileWatchTarget(
  input: TriggerFileWatchInput,
  context: ToolHandlerContext
): Promise<TriggerFileWatchOutput> {
  const targetPath = await resolveWithin(context.run.repoPath, input.path);
  try {
    const stats = await fs.stat(targetPath);
    return {
      eventType: "file-watch",
      path: input.path,
      exists: true,
      isDirectory: stats.isDirectory(),
      size: stats.size,
      modifiedAt: stats.mtime.toISOString(),
      watchedEvents: input.eventTypes ?? ["all"]
    };
  } catch (error) {
    if (isNodeError(error, "ENOENT")) {
      return {
        eventType: "file-watch",
        path: input.path,
        exists: false,
        isDirectory: false,
        watchedEvents: input.eventTypes ?? ["all"]
      };
    }
    throw error;
  }
}

async function inspectGitChange(
  input: TriggerGitChangeInput,
  context: ToolHandlerContext
): Promise<TriggerGitChangeOutput> {
  const scope = input.scope ?? "status";
  const args = scope === "diff" ? ["diff", "--"] : ["status", "--short"];
  const { stdout } = await execFileAsync("git", args, {
    cwd: context.run.repoPath,
    timeout: 10_000,
    maxBuffer: 1024 * 1024
  });
  return {
    eventType: "git-change",
    scope,
    output: stdout
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isNodeError(error: unknown, code: string): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && (error as NodeJS.ErrnoException).code === code;
}
