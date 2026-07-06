import type { RegisteredTool, RegisteredToolManifest, ToolManifest, ToolRuntimeIsolation } from "./index";

type RuntimeIsolationTool = Pick<
  RegisteredTool | RegisteredToolManifest,
  "id" | "requiredAllowlist" | "runtimeIsolation"
>;

type RuntimeIsolationInferenceTool = Pick<ToolManifest, "id" | "actionType" | "requiredAllowlist" | "safety">;

export interface RuntimeIsolationPolicyViolation {
  toolId: string;
  code:
    | "connector-missing-external-intent"
    | "connector-missing-specific-token"
    | "network-missing-boundary-token";
  message: string;
}

const GENERIC_ALLOWLIST_NAMESPACES = new Set([
  "agent",
  "approval",
  "artifact",
  "code",
  "coordinator",
  "data",
  "database",
  "filesystem",
  "flow",
  "knowledge",
  "market",
  "model",
  "repo",
  "report",
  "secret",
  "store",
  "verifier",
  "vision",
  "workspace"
]);

export function inferToolRuntimeIsolation(tool: RuntimeIsolationInferenceTool): ToolRuntimeIsolation {
  const notes: string[] = [];
  const networkEgress = inferToolNetworkEgress(tool);
  const filesystem = inferToolFilesystemScope(tool);
  const subprocess = inferToolSubprocessIsolation(tool);
  const secrets = inferToolSecretAccess(tool);
  const boundary = inferToolIsolationBoundary(tool, networkEgress, filesystem);

  if (networkEgress === "operator-configured") {
    notes.push("Network access depends on operator-provided target URLs, browser state, or sandbox policy.");
  }
  if (tool.safety?.requiresApprovalPreview) {
    notes.push("Unsafe write methods require a matching approval preview before token lookup or network access.");
  }
  if (subprocess === "bounded-host-command") {
    notes.push("Host subprocess execution must use bounded argv execution, timeout, output caps, and environment allowlists.");
  }

  return {
    boundary,
    networkEgress,
    filesystem,
    secrets,
    subprocess,
    ...(notes.length ? { notes } : {})
  };
}

export function validateToolRuntimeIsolationPolicy(tool: RuntimeIsolationTool): RuntimeIsolationPolicyViolation[] {
  const violations: RuntimeIsolationPolicyViolation[] = [];
  const isolation = tool.runtimeIsolation;

  if (isConnectorRuntime(isolation)) {
    if (!hasExternalIntentToken(tool.requiredAllowlist)) {
      violations.push({
        toolId: tool.id,
        code: "connector-missing-external-intent",
        message: `Tool ${tool.id} declares ${isolation.networkEgress} runtime isolation but lacks external-read or external-write.`
      });
    }
    if (!hasConnectorSpecificAllowlistToken(tool.requiredAllowlist)) {
      violations.push({
        toolId: tool.id,
        code: "connector-missing-specific-token",
        message: `Tool ${tool.id} declares ${isolation.networkEgress} runtime isolation but lacks a connector-specific allowlist token.`
      });
    }
  }

  if (isNetworkEgressRuntime(isolation.networkEgress) && !hasNetworkBoundaryAllowlistToken(tool.requiredAllowlist)) {
    violations.push({
      toolId: tool.id,
      code: "network-missing-boundary-token",
      message: `Tool ${tool.id} declares ${isolation.networkEgress} runtime isolation but lacks a network boundary allowlist token.`
    });
  }

  return violations;
}

export function validateToolRegistryRuntimeIsolation(tools: Iterable<RuntimeIsolationTool>): RuntimeIsolationPolicyViolation[] {
  return Array.from(tools).flatMap((tool) => validateToolRuntimeIsolationPolicy(tool));
}

export function assertToolRuntimeIsolationPolicy(tool: RuntimeIsolationTool): void {
  const violations = validateToolRuntimeIsolationPolicy(tool);
  if (violations.length === 0) {
    return;
  }

  throw new Error(
    `Tool ${tool.id} declares ${tool.runtimeIsolation.networkEgress} runtime isolation but its requiredAllowlist lacks ` +
      `${violations.map((violation) => describeViolationRequirement(violation)).join(", ")}. ` +
      `Required allowlist: ${tool.requiredAllowlist.join(", ")}.`
  );
}

function describeViolationRequirement(violation: RuntimeIsolationPolicyViolation): string {
  switch (violation.code) {
    case "connector-missing-external-intent":
      return "external-read or external-write";
    case "connector-missing-specific-token":
      return "connector-specific allowlist token";
    case "network-missing-boundary-token":
      return "network boundary allowlist token";
  }
}

function isConnectorRuntime(isolation: ToolRuntimeIsolation): boolean {
  return isolation.networkEgress === "connector-api" || isolation.secrets === "oauth-token";
}

function isNetworkEgressRuntime(networkEgress: ToolRuntimeIsolation["networkEgress"]): boolean {
  return networkEgress === "external-service" || networkEgress === "operator-configured" || networkEgress === "connector-api";
}

function hasExternalIntentToken(requiredAllowlist: string[]): boolean {
  return requiredAllowlist.includes("external-read") || requiredAllowlist.includes("external-write");
}

function hasConnectorSpecificAllowlistToken(requiredAllowlist: string[]): boolean {
  return requiredAllowlist.some((token) => {
    if (!token.includes(":")) {
      return false;
    }
    if (token === "external-read" || token === "external-write") {
      return false;
    }
    const [namespace] = token.split(":", 1);
    return !GENERIC_ALLOWLIST_NAMESPACES.has(namespace);
  });
}

function hasNetworkBoundaryAllowlistToken(requiredAllowlist: string[]): boolean {
  return requiredAllowlist.some((token) =>
    token === "external-read" ||
    token === "external-write" ||
    token.startsWith("apple-developer:") ||
    token.startsWith("browser:") ||
    token.startsWith("github:") ||
    token.startsWith("gmail:") ||
    token.startsWith("http:") ||
    token.startsWith("notify:") ||
    token.startsWith("sandbox:") ||
    token.startsWith("security:") ||
    token.startsWith("source:") ||
    token.startsWith("reportops:") ||
    token.startsWith("web:")
  );
}

function inferToolIsolationBoundary(
  tool: RuntimeIsolationInferenceTool,
  networkEgress: ToolRuntimeIsolation["networkEgress"],
  filesystem: ToolRuntimeIsolation["filesystem"]
): ToolRuntimeIsolation["boundary"] {
  if (tool.actionType.includes("external") || networkEgress === "connector-api") {
    return "external-service";
  }
  if (networkEgress === "external-service" || networkEgress === "operator-configured" || tool.actionType.includes("network")) {
    return "network";
  }
  if (
    filesystem !== "none" ||
    tool.requiredAllowlist.some((item) => item.startsWith("repo:") || item.startsWith("filesystem:") || item.startsWith("workspace:"))
  ) {
    return "workspace";
  }
  return "local-process";
}

function inferToolNetworkEgress(tool: RuntimeIsolationInferenceTool): ToolRuntimeIsolation["networkEgress"] {
  if (tool.actionType.includes("external")) {
    return "connector-api";
  }
  if (tool.id.startsWith("web.") || tool.actionType === "web-search" || tool.actionType === "web-fetch") {
    return "external-service";
  }
  if (tool.id === "browser.capture-page" || tool.requiredAllowlist.includes("browser:network")) {
    return "operator-configured";
  }
  if (tool.id.startsWith("security.http-") || tool.id === "security.header-check" || tool.id === "security.cors-check") {
    return "operator-configured";
  }
  if (tool.id === "sandbox.run" || tool.id === "sandbox.plan") {
    return "operator-configured";
  }
  return "none";
}

function inferToolFilesystemScope(tool: RuntimeIsolationInferenceTool): ToolRuntimeIsolation["filesystem"] {
  if (tool.actionType === "repo-write" || tool.requiredAllowlist.includes("repo:write")) {
    return "repo-write";
  }
  if (tool.actionType.startsWith("repo-") || tool.requiredAllowlist.some((item) => item.startsWith("repo:"))) {
    return "repo-read";
  }
  if (tool.actionType === "workspace-write" || tool.requiredAllowlist.some((item) => item.includes("workspace-write") || item.startsWith("workspace:"))) {
    return "workspace-artifacts";
  }
  if (tool.actionType === "filesystem-read" || tool.requiredAllowlist.includes("filesystem:read")) {
    return "repo-read";
  }
  if (tool.id.startsWith("source.") || tool.id.startsWith("sandbox.")) {
    return "source-package";
  }
  return "none";
}

function inferToolSecretAccess(tool: RuntimeIsolationInferenceTool): ToolRuntimeIsolation["secrets"] {
  if (tool.safety?.genericConnectorRequest || tool.actionType.includes("external")) {
    return "oauth-token";
  }
  if (tool.requiredAllowlist.some((item) => item.startsWith("secret:")) || tool.id.includes("secret")) {
    return "secret-registry";
  }
  return "none";
}

function inferToolSubprocessIsolation(tool: RuntimeIsolationInferenceTool): ToolRuntimeIsolation["subprocess"] {
  if (tool.id === "sandbox.run") {
    return "container";
  }
  if (tool.actionType === "repo-check" || tool.actionType === "verifier-command" || tool.requiredAllowlist.includes("verifier:command")) {
    return "bounded-host-command";
  }
  return "none";
}
