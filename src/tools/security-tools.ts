import fs from "node:fs/promises";

import { collectRepoFiles, resolveWithinRepoRoot as resolveWithin } from "./repo-boundary";
import type { ToolHandlerContext, ToolManifest } from "./index";

interface ToolRegistryLike {
  register<Input, Output>(tool: ToolManifest<Input, Output>): void;
}

export interface SecurityScopeValidateInput {
  targetUrls?: string[];
  authorizedHosts?: string[];
  excludedPaths?: string[];
  requireHttps?: boolean;
  requireExplicitAuthorization?: boolean;
  maxRequests?: number;
  maxConcurrency?: number;
  rateLimitPerMinute?: number;
  outputPath?: string;
}

export interface SecurityScopeValidateOutput {
  status: "ready" | "blocked";
  targetUrls: Array<{
    url: string;
    hostname: string;
    authorized: boolean;
    excluded: boolean;
    reason?: string;
  }>;
  authorizedHosts: string[];
  excludedPaths: string[];
  limits: {
    maxRequests: number;
    maxConcurrency: number;
    rateLimitPerMinute: number;
  };
  findings: string[];
  artifactPath: string;
}

export interface SecurityHttpProbeInput {
  url: string;
  authorizedHosts: string[];
  method?: "GET" | "HEAD";
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxBodyBytes?: number;
  outputPath?: string;
}

export interface SecurityHttpProbeOutput {
  url: string;
  method: "GET" | "HEAD";
  authorized: boolean;
  status: number;
  statusText: string;
  headers: Record<string, string>;
  bodySample: string;
  artifactPath: string;
}

export interface SecurityHeaderCheckInput {
  url: string;
  authorizedHosts: string[];
  timeoutMs?: number;
  outputPath?: string;
}

export interface SecurityHeaderCheckOutput {
  url: string;
  status: number;
  headers: Record<string, string>;
  findings: Array<{
    id: string;
    severity: "info" | "low" | "medium" | "high";
    summary: string;
    recommendation: string;
  }>;
  artifactPath: string;
}

export interface SecurityCorsCheckInput {
  url: string;
  authorizedHosts: string[];
  origin?: string;
  timeoutMs?: number;
  outputPath?: string;
}

export interface SecurityCorsCheckOutput {
  url: string;
  origin: string;
  status: number;
  headers: Record<string, string>;
  findings: Array<{
    id: string;
    severity: "info" | "low" | "medium" | "high";
    summary: string;
    recommendation: string;
  }>;
  artifactPath: string;
}

export interface SecuritySecretScanInput {
  paths?: string[];
  maxBytesPerFile?: number;
  outputPath?: string;
}

export interface SecuritySecretScanOutput {
  scannedFiles: number;
  findings: Array<{
    id: string;
    severity: "low" | "medium" | "high" | "critical";
    path: string;
    line: number;
    ruleId: string;
    summary: string;
    redactedPreview: string;
  }>;
  artifactPath: string;
}

export function registerSecurityTools(registry: ToolRegistryLike): void {
  registry.register<SecurityScopeValidateInput, SecurityScopeValidateOutput>({
    id: "security.scope-validate",
    actionType: "external-read",
    requiredAllowlist: ["security:scope", "external-read", "filesystem:workspace-write"],
    description: "Normalize and validate authorized security assessment target scope.",
    target: (input) => (input.targetUrls ?? []).join(", ") || (input.authorizedHosts ?? []).join(", ") || "security scope",
    describeResult: (result) => result.status,
    handler: async (input, context) => validateSecurityScope(input, context)
  });

  registry.register<SecurityHttpProbeInput, SecurityHttpProbeOutput>({
    id: "security.http-probe",
    actionType: "external-read",
    requiredAllowlist: ["security:http-probe", "external-read", "filesystem:workspace-write"],
    description: "Send a bounded low-rate GET or HEAD probe to an authorized target.",
    target: (input) => `${input.method ?? "GET"} ${input.url}`,
    describeResult: (result) => `${result.status} ${result.statusText}`,
    handler: async (input, context) => securityHttpProbe(input, context)
  });

  registry.register<SecurityHeaderCheckInput, SecurityHeaderCheckOutput>({
    id: "security.header-check",
    actionType: "external-read",
    requiredAllowlist: ["security:header-check", "external-read", "filesystem:workspace-write"],
    description: "Check common HTTP response security headers for an authorized target.",
    target: (input) => input.url,
    describeResult: (result) => `${result.findings.length} finding(s)`,
    handler: async (input, context) => securityHeaderCheck(input, context)
  });

  registry.register<SecurityCorsCheckInput, SecurityCorsCheckOutput>({
    id: "security.cors-check",
    actionType: "external-read",
    requiredAllowlist: ["security:cors-check", "external-read", "filesystem:workspace-write"],
    description: "Check conservative CORS policy signals for an authorized target.",
    target: (input) => input.url,
    describeResult: (result) => `${result.findings.length} finding(s)`,
    handler: async (input, context) => securityCorsCheck(input, context)
  });

  registry.register<SecuritySecretScanInput, SecuritySecretScanOutput>({
    id: "security.secret-scan",
    actionType: "repo-read",
    requiredAllowlist: ["security:secret-scan", "repo:read", "filesystem:workspace-write"],
    description: "Run a lightweight local secret-pattern scan over selected repository files.",
    target: (input) => (input.paths ?? ["."]).join(", "),
    describeResult: (result) => `${result.findings.length} finding(s)`,
    handler: async (input, context) => securitySecretScan(input, context)
  });
}

async function validateSecurityScope(
  input: SecurityScopeValidateInput,
  context: ToolHandlerContext
): Promise<SecurityScopeValidateOutput> {
  const findings: string[] = [];
  const targetUrls = (input.targetUrls ?? []).map((url) => normalizeSecurityTargetUrl(url));
  const explicitHosts = normalizeAuthorizedHosts(input.authorizedHosts ?? []);
  const requireExplicitAuthorization = input.requireExplicitAuthorization ?? true;
  const inferredHosts = explicitHosts.length === 0 && !requireExplicitAuthorization
    ? normalizeAuthorizedHosts(targetUrls.map((url) => url.hostname))
    : [];
  const authorizedHosts = explicitHosts.length > 0 ? explicitHosts : inferredHosts;
  const excludedPaths = normalizeExcludedPaths(input.excludedPaths ?? []);
  if (targetUrls.length === 0) {
    findings.push("At least one target URL is required.");
  }
  if (authorizedHosts.length === 0) {
    findings.push("At least one explicit authorized host is required.");
  }
  const scopedTargets = targetUrls.map((url) => {
    const authorized = authorizedHosts.some((host) => securityHostMatches(url.hostname, host));
    const excluded = excludedPaths.some((excludedPath) => url.pathname.startsWith(excludedPath));
    const httpsBlocked = input.requireHttps === true && url.protocol !== "https:";
    return {
      url: url.toString(),
      hostname: url.hostname,
      authorized: authorized && !httpsBlocked,
      excluded,
      reason: !authorized
        ? "Target hostname is outside authorizedHosts."
        : httpsBlocked
          ? "Target URL is not HTTPS."
          : excluded
            ? "Target URL matches an excluded path."
            : undefined
    };
  });
  for (const target of scopedTargets) {
    if (!target.authorized) {
      findings.push(`${target.url} is not authorized: ${target.reason}`);
    }
  }
  const output: SecurityScopeValidateOutput = {
    status: findings.length === 0 ? "ready" : "blocked",
    targetUrls: scopedTargets,
    authorizedHosts,
    excludedPaths,
    limits: {
      maxRequests: clampInteger(input.maxRequests, 1, 500, 50),
      maxConcurrency: clampInteger(input.maxConcurrency, 1, 10, 2),
      rateLimitPerMinute: clampInteger(input.rateLimitPerMinute, 1, 120, 30)
    },
    findings,
    artifactPath: input.outputPath ?? "pentest/scope.json"
  };
  await context.workspace.writeArtifact(context.run, output.artifactPath, `${JSON.stringify(output, null, 2)}\n`);
  return output;
}

async function securityHttpProbe(
  input: SecurityHttpProbeInput,
  context: ToolHandlerContext
): Promise<SecurityHttpProbeOutput> {
  const url = normalizeSecurityTargetUrl(input.url);
  const method = input.method ?? "GET";
  assertSecurityAuthorizedUrl(url, input.authorizedHosts);
  const headers = new Headers(input.headers ?? {});
  if (!headers.has("user-agent")) {
    headers.set("user-agent", "Aegis-SecurityProbe/1.0");
  }
  const response = await fetchWithTimeout(url.toString(), {
    method,
    headers,
    timeoutMs: input.timeoutMs,
    signal: context.signal
  });
  const maxBodyBytes = clampInteger(input.maxBodyBytes, 0, 128_000, 16_000);
  const bodyText = method === "HEAD" ? "" : await response.text();
  const output: SecurityHttpProbeOutput = {
    url: url.toString(),
    method,
    authorized: true,
    status: response.status,
    statusText: response.statusText,
    headers: Object.fromEntries(response.headers.entries()),
    bodySample: bodyText.slice(0, maxBodyBytes),
    artifactPath: input.outputPath ?? `pentest/evidence/http-probe-${Date.now()}-${sanitizeArtifactSegment(url.hostname, 1)}.json`
  };
  await context.workspace.writeArtifact(context.run, output.artifactPath, `${JSON.stringify(output, null, 2)}\n`);
  return output;
}

async function securityHeaderCheck(
  input: SecurityHeaderCheckInput,
  context: ToolHandlerContext
): Promise<SecurityHeaderCheckOutput> {
  const url = normalizeSecurityTargetUrl(input.url);
  assertSecurityAuthorizedUrl(url, input.authorizedHosts);
  const response = await fetchWithTimeout(url.toString(), {
    method: "HEAD",
    headers: new Headers({ "user-agent": "Aegis-SecurityProbe/1.0" }),
    timeoutMs: input.timeoutMs,
    signal: context.signal
  });
  const headers = Object.fromEntries(response.headers.entries());
  const findings = securityHeaderFindings(url, headers);
  const output: SecurityHeaderCheckOutput = {
    url: url.toString(),
    status: response.status,
    headers,
    findings,
    artifactPath: input.outputPath ?? `pentest/evidence/header-check-${Date.now()}-${sanitizeArtifactSegment(url.hostname, 1)}.json`
  };
  await context.workspace.writeArtifact(context.run, output.artifactPath, `${JSON.stringify(output, null, 2)}\n`);
  return output;
}

async function securityCorsCheck(
  input: SecurityCorsCheckInput,
  context: ToolHandlerContext
): Promise<SecurityCorsCheckOutput> {
  const url = normalizeSecurityTargetUrl(input.url);
  assertSecurityAuthorizedUrl(url, input.authorizedHosts);
  const origin = input.origin ?? "https://aegis-security-probe.invalid";
  const response = await fetchWithTimeout(url.toString(), {
    method: "OPTIONS",
    headers: new Headers({
      "access-control-request-method": "GET",
      origin,
      "user-agent": "Aegis-SecurityProbe/1.0"
    }),
    timeoutMs: input.timeoutMs,
    signal: context.signal
  });
  const headers = Object.fromEntries(response.headers.entries());
  const findings = securityCorsFindings(headers);
  const output: SecurityCorsCheckOutput = {
    url: url.toString(),
    origin,
    status: response.status,
    headers,
    findings,
    artifactPath: input.outputPath ?? `pentest/evidence/cors-check-${Date.now()}-${sanitizeArtifactSegment(url.hostname, 1)}.json`
  };
  await context.workspace.writeArtifact(context.run, output.artifactPath, `${JSON.stringify(output, null, 2)}\n`);
  return output;
}

async function securitySecretScan(
  input: SecuritySecretScanInput,
  context: ToolHandlerContext
): Promise<SecuritySecretScanOutput> {
  const maxBytesPerFile = clampInteger(input.maxBytesPerFile, 1_000, 512_000, 96_000);
  const candidatePaths = input.paths?.length
    ? input.paths
    : (await collectRepoFiles(context.run.repoPath, context.run.repoPath, true))
        .filter((file) => securitySecretScanCandidatePath(file))
        .slice(0, 240);
  const findings: SecuritySecretScanOutput["findings"] = [];
  let scannedFiles = 0;
  for (const relativePath of candidatePaths) {
    const resolved = await resolveWithin(context.run.repoPath, relativePath);
    const stat = await fs.stat(resolved).catch(() => undefined);
    if (!stat?.isFile() || stat.size > maxBytesPerFile) {
      continue;
    }
    const content = await fs.readFile(resolved, "utf8").catch(() => "");
    if (!content) {
      continue;
    }
    scannedFiles += 1;
    const lines = content.split(/\r?\n/);
    lines.forEach((line, index) => {
      for (const rule of SECURITY_SECRET_SCAN_RULES) {
        const match = line.match(rule.pattern);
        if (!match) {
          continue;
        }
        findings.push({
          id: `secret-${findings.length + 1}`,
          severity: rule.severity,
          path: relativePath,
          line: index + 1,
          ruleId: rule.id,
          summary: rule.summary,
          redactedPreview: redactSecretPreview(match[0])
        });
      }
    });
  }
  const output: SecuritySecretScanOutput = {
    scannedFiles,
    findings,
    artifactPath: input.outputPath ?? "security/evidence/secret-scan.json"
  };
  await context.workspace.writeArtifact(context.run, output.artifactPath, `${JSON.stringify(output, null, 2)}\n`);
  return output;
}

function normalizeSecurityTargetUrl(value: string): URL {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error("Security target URL is required.");
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Unsupported security target protocol: ${parsed.protocol}`);
  }
  if (parsed.username || parsed.password) {
    throw new Error("Security target URLs must not include credentials.");
  }
  parsed.hash = "";
  return parsed;
}

function normalizeAuthorizedHosts(values: string[]): string[] {
  return Array.from(new Set(values.flatMap((value) => {
    const trimmed = value.trim().toLowerCase();
    if (!trimmed) {
      return [];
    }
    if (/^https?:\/\//i.test(trimmed)) {
      return [new URL(trimmed).hostname.toLowerCase()];
    }
    return [trimmed.replace(/^\*\./, "").replace(/\/.*$/, "")];
  })));
}

function normalizeExcludedPaths(values: string[]): string[] {
  return Array.from(new Set(values.flatMap((value) => {
    const trimmed = value.trim();
    if (!trimmed) {
      return [];
    }
    return [trimmed.startsWith("/") ? trimmed : `/${trimmed}`];
  })));
}

function assertSecurityAuthorizedUrl(url: URL, authorizedHosts: string[]): void {
  const normalizedHosts = normalizeAuthorizedHosts(authorizedHosts);
  if (normalizedHosts.length === 0 || !normalizedHosts.some((host) => securityHostMatches(url.hostname, host))) {
    throw new Error(`Security target is outside authorized scope: ${url.hostname}`);
  }
}

function securityHostMatches(hostname: string, authorizedHost: string): boolean {
  const normalizedHostname = hostname.toLowerCase();
  const normalizedAuthorizedHost = authorizedHost.toLowerCase();
  return normalizedHostname === normalizedAuthorizedHost || normalizedHostname.endsWith(`.${normalizedAuthorizedHost}`);
}

async function fetchWithTimeout(
  url: string,
  options: { method: string; headers: Headers; timeoutMs?: number; signal?: AbortSignal }
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.max(1, Math.min(options.timeoutMs ?? 10_000, 30_000)));
  try {
    return await fetch(url, {
      method: options.method,
      headers: options.headers,
      signal: signalAny([options.signal, controller.signal])
    });
  } finally {
    clearTimeout(timeout);
  }
}

function securityHeaderFindings(
  url: URL,
  headers: Record<string, string>
): SecurityHeaderCheckOutput["findings"] {
  const findings: SecurityHeaderCheckOutput["findings"] = [];
  const has = (name: string) => Object.prototype.hasOwnProperty.call(headers, name.toLowerCase());
  if (url.protocol === "https:" && !has("strict-transport-security")) {
    findings.push({
      id: "missing-hsts",
      severity: "medium",
      summary: "Strict-Transport-Security header is missing.",
      recommendation: "Set an HSTS policy on HTTPS responses after confirming all subdomains support HTTPS."
    });
  }
  if (!has("content-security-policy")) {
    findings.push({
      id: "missing-csp",
      severity: "low",
      summary: "Content-Security-Policy header is missing.",
      recommendation: "Define a CSP appropriate for the application to reduce script injection impact."
    });
  }
  if (!has("x-content-type-options")) {
    findings.push({
      id: "missing-nosniff",
      severity: "low",
      summary: "X-Content-Type-Options header is missing.",
      recommendation: "Set X-Content-Type-Options: nosniff on HTML and API responses."
    });
  }
  if (!has("referrer-policy")) {
    findings.push({
      id: "missing-referrer-policy",
      severity: "info",
      summary: "Referrer-Policy header is missing.",
      recommendation: "Set a Referrer-Policy that avoids leaking sensitive URL data to external origins."
    });
  }
  return findings;
}

function securityCorsFindings(headers: Record<string, string>): SecurityCorsCheckOutput["findings"] {
  const findings: SecurityCorsCheckOutput["findings"] = [];
  const allowOrigin = headers["access-control-allow-origin"];
  const allowCredentials = headers["access-control-allow-credentials"];
  if (allowOrigin === "*" && allowCredentials?.toLowerCase() === "true") {
    findings.push({
      id: "cors-wildcard-credentials",
      severity: "high",
      summary: "CORS allows wildcard origin with credentials.",
      recommendation: "Return specific allowed origins when credentials are enabled."
    });
  } else if (allowOrigin === "*") {
    findings.push({
      id: "cors-wildcard-origin",
      severity: "low",
      summary: "CORS allows any origin.",
      recommendation: "Confirm public cross-origin access is intentional or restrict allowed origins."
    });
  }
  if (!allowOrigin) {
    findings.push({
      id: "cors-no-allow-origin",
      severity: "info",
      summary: "No Access-Control-Allow-Origin header was returned.",
      recommendation: "No action is needed unless this endpoint is expected to support browser cross-origin callers."
    });
  }
  return findings;
}

const SECURITY_SECRET_SCAN_RULES: Array<{
  id: string;
  severity: SecuritySecretScanOutput["findings"][number]["severity"];
  summary: string;
  pattern: RegExp;
}> = [
  {
    id: "generic-api-key-assignment",
    severity: "high",
    summary: "Potential API key assignment found.",
    pattern: /\b(api[_-]?key|secret|token|password)\b\s*[:=]\s*["']?[A-Za-z0-9_\-./+=]{20,}/i
  },
  {
    id: "aws-access-key",
    severity: "critical",
    summary: "Potential AWS access key found.",
    pattern: /\bAKIA[0-9A-Z]{16}\b/
  },
  {
    id: "private-key-block",
    severity: "critical",
    summary: "Potential private key block found.",
    pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/
  }
];

function securitySecretScanCandidatePath(file: string): boolean {
  if (/(^|\/)(node_modules|dist|build|coverage|\.git)\//.test(file)) {
    return false;
  }
  return /\.(env|json|ya?ml|toml|ini|ts|tsx|js|jsx|mjs|cjs|py|rb|go|rs|java|php|cs|swift|kt|md|txt)$/i.test(file) ||
    /(^|\/)(Dockerfile|Makefile|package-lock\.json|package\.json)$/.test(file);
}

function redactSecretPreview(value: string): string {
  if (value.length <= 12) {
    return "[redacted]";
  }
  return `${value.slice(0, 6)}...[redacted]...${value.slice(-4)}`;
}

function signalAny(signals: Array<AbortSignal | undefined>): AbortSignal | undefined {
  const activeSignals = signals.filter(Boolean) as AbortSignal[];
  if (activeSignals.length === 0) {
    return undefined;
  }
  if (activeSignals.length === 1) {
    return activeSignals[0];
  }
  const controller = new AbortController();
  const abort = () => controller.abort();
  for (const signal of activeSignals) {
    if (signal.aborted) {
      controller.abort();
      break;
    }
    signal.addEventListener("abort", abort, { once: true });
  }
  return controller.signal;
}

function sanitizeArtifactSegment(value: string, fallbackIndex: number): string {
  const sanitized = value.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  return sanitized || `viewport-${fallbackIndex}`;
}

function clampInteger(value: number | undefined, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, value));
}
