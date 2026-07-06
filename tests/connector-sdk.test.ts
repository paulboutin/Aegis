import assert from "node:assert/strict";
import test from "node:test";

import { ConnectorDefinition, connectorCapabilities, validateConnectorDefinition } from "../src/connectors";

const gmailDraftConnector: ConnectorDefinition = {
  id: "gmail",
  label: "Gmail",
  provider: "google",
  version: "0.1.0",
  description: "Draft-first Gmail connector shape.",
  auth: {
    type: "oauth2",
    scopes: ["gmail.compose"]
  },
  categories: ["email", "notification"],
  defaultState: "draft",
  tools: [
    {
      id: "gmail.create-draft",
      label: "Create draft",
      kind: "notification",
      description: "Create a Gmail draft without sending.",
      toolAllowlist: ["gmail:draft", "external-write"],
      requiredScopes: ["gmail.compose"],
      outputContract: "draft receipt",
      riskLevel: "high"
    }
  ]
};

test("connector SDK validates namespaced OAuth tool definitions", () => {
  assert.doesNotThrow(() => validateConnectorDefinition(gmailDraftConnector));
});

test("connector SDK converts connector tools into capability records", () => {
  const capabilities = connectorCapabilities(gmailDraftConnector);
  assert.equal(capabilities.length, 1);
  assert.deepEqual({
    id: capabilities[0]?.id,
    kind: capabilities[0]?.kind,
    name: capabilities[0]?.name,
    source: capabilities[0]?.source,
    state: capabilities[0]?.state,
    toolAllowlist: capabilities[0]?.toolAllowlist,
    requiresReview: capabilities[0]?.requiresReview,
    isolationBoundary: capabilities[0]?.isolationBoundary
  }, {
    id: "connector:gmail.create-draft",
    kind: "connector",
    name: "Gmail: Create draft",
    source: "connector",
    state: "draft",
    toolAllowlist: ["gmail:draft", "external-write"],
    requiresReview: true,
    isolationBoundary: "external-service"
  });
});

test("connector SDK rejects undeclared OAuth scopes", () => {
  assert.throws(() => validateConnectorDefinition({
    ...gmailDraftConnector,
    tools: [{
      ...gmailDraftConnector.tools[0]!,
      requiredScopes: ["gmail.send"]
    }]
  }), /undeclared OAuth scope/);
});
