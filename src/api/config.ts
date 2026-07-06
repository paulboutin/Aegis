import path from "node:path";

export type ControlPlaneWorkerMode = "api-worker" | "api-only";

export interface ControlPlaneConfig {
  host: string;
  port: number;
  dataDir: string;
  workflowDir: string;
  skillDir: string;
  token?: string;
  agentToken?: string;
  authRequired: boolean;
  isLocalHost: boolean;
  workerMode: ControlPlaneWorkerMode;
  maintenanceIntervalMs: number;
  staticUiMode: "local-public" | "authenticated";
}

export interface ResolveControlPlaneConfigOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  overrides?: Partial<
    Pick<ControlPlaneConfig, "host" | "port" | "dataDir" | "workflowDir" | "skillDir" | "token" | "agentToken" | "workerMode">
  >;
}

export function resolveControlPlaneConfig(options: ResolveControlPlaneConfigOptions = {}): ControlPlaneConfig {
  const env = options.env ?? process.env;
  const cwd = options.cwd ?? process.cwd();
  const host = options.overrides?.host ?? env.AGENT_HARNESS_HOST ?? "127.0.0.1";
  const port = options.overrides?.port ?? parsePort(env.AGENT_HARNESS_PORT ?? env.PORT ?? "4317");
  const rawDataDir = options.overrides?.dataDir ?? env.AGENT_HARNESS_DATA_DIR;
  if (!rawDataDir || rawDataDir.trim().length === 0) {
    throw new Error("AGENT_HARNESS_DATA_DIR is required. Run scripts/setup-control-plane-storage.sh to choose the canonical storage location.");
  }
  const dataDir = normalizeControlPlaneDataDir(path.resolve(rawDataDir));
  const workflowDir = path.resolve(options.overrides?.workflowDir ?? env.AGENT_HARNESS_WORKFLOW_DIR ?? path.join(cwd, "workflows"));
  const skillDir = path.resolve(options.overrides?.skillDir ?? env.AGENT_HARNESS_SKILL_DIR ?? path.join(cwd, "src", "skills", "manifests"));
  const rawToken = options.overrides?.token ?? env.AGENT_HARNESS_TOKEN;
  const token = rawToken && rawToken.trim().length > 0 ? rawToken.trim() : undefined;
  const rawAgentToken = options.overrides?.agentToken ?? env.AGENT_HARNESS_AGENT_TOKEN;
  const agentToken = rawAgentToken && rawAgentToken.trim().length > 0 ? rawAgentToken.trim() : undefined;
  const workerMode = parseWorkerMode(options.overrides?.workerMode ?? env.AGENT_HARNESS_WORKER_MODE ?? "api-worker");
  const maintenanceIntervalMs = parseNonNegativeInteger(env.AGENT_HARNESS_MAINTENANCE_INTERVAL_MS ?? "900000", "AGENT_HARNESS_MAINTENANCE_INTERVAL_MS");
  const isLocalHost = isLocalHostBinding(host);

  if (!isLocalHost && !token) {
    throw new Error("AGENT_HARNESS_TOKEN is required when AGENT_HARNESS_HOST binds beyond localhost.");
  }

  if (token && agentToken && token === agentToken) {
    throw new Error("AGENT_HARNESS_AGENT_TOKEN must be different from AGENT_HARNESS_TOKEN.");
  }

  return {
    host,
    port,
    dataDir,
    workflowDir,
    skillDir,
    token,
    agentToken,
    authRequired: token !== undefined || agentToken !== undefined,
    isLocalHost,
    workerMode,
    maintenanceIntervalMs,
    staticUiMode: token === undefined && isLocalHost ? "local-public" : "authenticated"
  };
}

function normalizeControlPlaneDataDir(dataDir: string): string {
  return path.basename(dataDir) === ".agent-harness" ? path.dirname(dataDir) : dataDir;
}

function parsePort(raw: string): number {
  const port = Number(raw);

  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid control-plane port: ${raw}`);
  }

  return port;
}

function parseWorkerMode(raw: string): ControlPlaneWorkerMode {
  if (raw === "api-worker" || raw === "api-only") {
    return raw;
  }

  throw new Error(`Invalid AGENT_HARNESS_WORKER_MODE: ${raw}`);
}

function parseNonNegativeInteger(raw: string, label: string): number {
  const value = Number(raw);

  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`Invalid ${label}: ${raw}`);
  }

  return value;
}

function isLocalHostBinding(host: string): boolean {
  return host === "127.0.0.1" || host === "localhost" || host === "::1";
}
