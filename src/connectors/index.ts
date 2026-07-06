import { CapabilityRecord, CapabilityState, PolicyRiskLevel, WorkflowPrimitiveSetting } from "../shared/types";
export { OAUTH_CONNECTOR_CATALOG, getOAuthConnectorCatalogEntry, normalizeOAuthScopesForConnector } from "./catalog";

export type ConnectorAuthType = "none" | "api-key" | "oauth2" | "webhook-secret";
export type ConnectorToolKind = "trigger" | "action" | "search" | "notification" | "utility";

export interface ConnectorAuthDefinition {
  type: ConnectorAuthType;
  scopes?: string[];
  secretKind?: string;
  authorizationUrl?: string;
  tokenUrl?: string;
}

export interface ConnectorToolDefinition {
  id: string;
  label: string;
  kind: ConnectorToolKind;
  description: string;
  toolAllowlist: string[];
  requiredScopes?: string[];
  configuration?: WorkflowPrimitiveSetting[];
  outputContract: string;
  riskLevel: PolicyRiskLevel;
}

export interface ConnectorDefinition {
  id: string;
  label: string;
  provider: string;
  version: string;
  description: string;
  auth: ConnectorAuthDefinition;
  categories: string[];
  tools: ConnectorToolDefinition[];
  defaultState?: CapabilityState;
}

export function validateConnectorDefinition(connector: ConnectorDefinition): void {
  const seenToolIds = new Set<string>();
  if (!connector.id.trim()) {
    throw new Error("Connector id is required.");
  }
  if (!connector.tools.length) {
    throw new Error(`Connector ${connector.id} must declare at least one tool.`);
  }
  for (const tool of connector.tools) {
    if (seenToolIds.has(tool.id)) {
      throw new Error(`Duplicate connector tool id: ${tool.id}`);
    }
    seenToolIds.add(tool.id);
    if (!tool.id.startsWith(`${connector.id}.`)) {
      throw new Error(`Connector tool id must be namespaced with ${connector.id}: ${tool.id}`);
    }
    if (!tool.toolAllowlist.length) {
      throw new Error(`Connector tool ${tool.id} must declare allowlist tokens.`);
    }
    if (connector.auth.type === "oauth2" && tool.requiredScopes?.some((scope) => !(connector.auth.scopes ?? []).includes(scope))) {
      throw new Error(`Connector tool ${tool.id} requires an undeclared OAuth scope.`);
    }
  }
}

export function connectorCapabilities(connector: ConnectorDefinition): CapabilityRecord[] {
  validateConnectorDefinition(connector);
  return connector.tools.map((tool) => ({
    id: `connector:${tool.id}`,
    kind: "connector",
    name: `${connector.label}: ${tool.label}`,
    description: tool.description,
    version: connector.version,
    state: connector.defaultState ?? "draft",
    source: "connector",
    policyClasses: [],
    profileIds: [],
    toolAllowlist: tool.toolAllowlist,
    riskLevel: tool.riskLevel,
    requiresReview: tool.riskLevel === "high" || tool.riskLevel === "critical",
    reviewNotes: [],
    requiredInputs: [],
    smokeStatus: "unknown",
    isolationBoundary: tool.riskLevel === "high" || tool.riskLevel === "critical" ? "external-service" : "none",
    metadata: {
      connectorId: connector.id,
      provider: connector.provider,
      version: connector.version,
      authType: connector.auth.type,
      requiredScopes: tool.requiredScopes ?? []
    },
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString()
  }));
}
