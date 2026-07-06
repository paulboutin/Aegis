import assert from "node:assert/strict";
import test from "node:test";

import {
  inferToolRuntimeIsolation,
  validateToolRegistryRuntimeIsolation,
  validateToolRuntimeIsolationPolicy
} from "../src/tools/runtime-isolation-policy";
import { createToolRegistry } from "../src/tools";

test("built-in tool registry satisfies runtime isolation policy", () => {
  const violations = validateToolRegistryRuntimeIsolation(createToolRegistry().list());

  assert.deepEqual(violations, []);
});

test("runtime isolation inference classifies representative tool manifests", () => {
  assert.deepEqual(
    inferToolRuntimeIsolation({
      id: "repo.write-text",
      actionType: "repo-write",
      requiredAllowlist: ["repo:write"]
    }),
    {
      boundary: "workspace",
      networkEgress: "none",
      filesystem: "repo-write",
      secrets: "none",
      subprocess: "none"
    }
  );

  const browserIsolation = inferToolRuntimeIsolation({
    id: "browser.capture-page",
    actionType: "browser-read",
    requiredAllowlist: ["browser:control", "browser:network"]
  });
  assert.equal(browserIsolation.boundary, "network");
  assert.equal(browserIsolation.networkEgress, "operator-configured");
  assert.ok(browserIsolation.notes?.some((note) => /operator-provided target URLs/.test(note)));

  const connectorIsolation = inferToolRuntimeIsolation({
    id: "github.api-request",
    actionType: "external-write",
    requiredAllowlist: ["github:request", "external-write"],
    safety: {
      genericConnectorRequest: true,
      requiresApprovalPreview: true
    }
  });
  assert.equal(connectorIsolation.boundary, "external-service");
  assert.equal(connectorIsolation.networkEgress, "connector-api");
  assert.equal(connectorIsolation.secrets, "oauth-token");
  assert.ok(connectorIsolation.notes?.some((note) => /approval preview/.test(note)));
});

test("connector runtime isolation requires external intent and connector-specific token", () => {
  const violations = validateToolRuntimeIsolationPolicy({
    id: "bad.connector",
    requiredAllowlist: ["filesystem:workspace-write"],
    runtimeIsolation: {
      boundary: "external-service",
      networkEgress: "connector-api",
      filesystem: "workspace-artifacts",
      secrets: "oauth-token",
      subprocess: "none"
    }
  });

  assert.deepEqual(violations.map((violation) => violation.code), [
    "connector-missing-external-intent",
    "connector-missing-specific-token",
    "network-missing-boundary-token"
  ]);
});

test("connector runtime isolation rejects generic scoped tokens as connector-specific", () => {
  const violations = validateToolRuntimeIsolationPolicy({
    id: "bad.connector-generic-scope",
    requiredAllowlist: ["external-write", "filesystem:workspace-write"],
    runtimeIsolation: {
      boundary: "external-service",
      networkEgress: "connector-api",
      filesystem: "workspace-artifacts",
      secrets: "oauth-token",
      subprocess: "none"
    }
  });

  assert.deepEqual(violations.map((violation) => violation.code), ["connector-missing-specific-token"]);
});

test("operator-configured network egress requires an explicit network boundary token", () => {
  const violations = validateToolRuntimeIsolationPolicy({
    id: "bad.network",
    requiredAllowlist: ["search:read"],
    runtimeIsolation: {
      boundary: "network",
      networkEgress: "operator-configured",
      filesystem: "none",
      secrets: "none",
      subprocess: "none"
    }
  });

  assert.deepEqual(violations.map((violation) => violation.code), ["network-missing-boundary-token"]);
});
