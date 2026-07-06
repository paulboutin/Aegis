import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { createHarnessService } from "../src/orchestrator";

async function createTestBaseDir(): Promise<string> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-plaid-"));
  await fs.mkdir(path.join(baseDir, "workflows"), { recursive: true });
  await fs.cp(path.resolve(process.cwd(), "src", "skills", "manifests"), path.join(baseDir, "src", "skills", "manifests"), { recursive: true });
  return baseDir;
}

test("Plaid app config stores app secret in the secret registry and returns redacted status", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);

  try {
    const initial = service.getPlaidAppConfig();
    assert.equal(initial.id, "plaid");
    assert.equal(initial.environment, "sandbox");
    assert.equal(initial.clientId, "");
    assert.equal(initial.appSecretConfigured, false);
    assert.deepEqual(initial.products, ["transactions"]);
    assert.equal(initial.status, "incomplete");

    const saved = await service.savePlaidAppConfig({
      environment: "development",
      clientId: "plaid-client-id",
      appSecret: "plaid-secret-value",
      products: ["transactions"],
      countryCodes: ["us"],
      language: "en",
      redirectUri: "http://127.0.0.1:4399/plaid/link/callback",
      webhookUrl: "https://example.test/plaid/webhook",
      metadata: {
        owner: "ops"
      }
    });

    assert.equal(saved.environment, "development");
    assert.equal(saved.clientId, "plaid-client-id");
    assert.equal(saved.appSecretConfigured, true);
    assert.deepEqual(saved.countryCodes, ["US"]);
    assert.equal(saved.webhookUrl, "https://example.test/plaid/webhook");
    assert.equal(saved.status, "configured");

    const secrets = service.listSecrets({ kind: "plaid-app-secret", provider: "plaid" });
    assert.equal(secrets.length, 1);
    assert.equal(secrets[0].id, "plaid_app_secret");
    assert.equal(secrets[0].valuePreview, "**************alue");
    assert.equal(secrets[0].metadata.clientId, "plaid-client-id");
    assert.equal(secrets[0].metadata.environment, "development");

    const updated = await service.savePlaidAppConfig({
      environment: "sandbox",
      clientId: "new-client-id",
      products: ["transactions"],
      countryCodes: ["US"],
      language: "en"
    });
    assert.equal(updated.environment, "sandbox");
    assert.equal(updated.clientId, "new-client-id");
    assert.equal(updated.appSecretConfigured, true);
    assert.equal(service.listSecrets({ kind: "plaid-app-secret", provider: "plaid" }).length, 1);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("Plaid app config requires an app secret before metadata-only save", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);

  try {
    await assert.rejects(
      service.savePlaidAppConfig({
        environment: "sandbox",
        clientId: "plaid-client-id",
        products: ["transactions"],
        countryCodes: ["US"],
        language: "en"
      }),
      /Plaid app secret is required/
    );
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("Plaid smoke check creates a sandbox link token and records passing health", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; body: Record<string, unknown> }> = [];

  try {
    await service.savePlaidAppConfig({
      environment: "sandbox",
      clientId: "plaid-client-id",
      appSecret: "plaid-secret-value",
      products: ["transactions"],
      countryCodes: ["US"],
      language: "en",
      webhookUrl: "https://example.test/plaid/webhook"
    });

    globalThis.fetch = async (input, init) => {
      requests.push({
        url: String(input),
        body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
      });
      return new Response(JSON.stringify({ link_token: "link-sandbox-token", request_id: "request-id" }), {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    };

    const checked = await service.runPlaidAppSmokeCheck();
    assert.equal(checked.status, "configured");
    assert.equal(checked.lastSmokeStatus, "passed");
    assert.ok(checked.lastSmokeCheckedAt);
    assert.equal(checked.lastError, undefined);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, "https://sandbox.plaid.com/link/token/create");
    assert.equal(requests[0].body.client_id, "plaid-client-id");
    assert.equal(requests[0].body.secret, "plaid-secret-value");
    assert.deepEqual(requests[0].body.products, ["transactions"]);
    assert.deepEqual(requests[0].body.country_codes, ["US"]);
    assert.equal(requests[0].body.webhook, "https://example.test/plaid/webhook");
  } finally {
    globalThis.fetch = originalFetch;
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("Plaid smoke check records failing health without exposing secret material", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  const originalFetch = globalThis.fetch;

  try {
    await service.savePlaidAppConfig({
      environment: "sandbox",
      clientId: "plaid-client-id",
      appSecret: "plaid-secret-value",
      products: ["transactions"],
      countryCodes: ["US"],
      language: "en"
    });

    globalThis.fetch = async () => new Response(JSON.stringify({
      error_code: "INVALID_API_KEYS",
      error_message: "invalid client_id or secret",
      request_id: "bad-request-id"
    }), {
      status: 400,
      headers: { "content-type": "application/json" }
    });

    const checked = await service.runPlaidAppSmokeCheck();
    assert.equal(checked.status, "error");
    assert.equal(checked.lastSmokeStatus, "failed");
    assert.match(checked.lastError ?? "", /INVALID_API_KEYS/);
    assert.doesNotMatch(checked.lastError ?? "", /plaid-secret-value/);
  } finally {
    globalThis.fetch = originalFetch;
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("Plaid Link token wrapper returns only ephemeral token metadata", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; body: Record<string, unknown> }> = [];

  try {
    await service.savePlaidAppConfig({
      environment: "sandbox",
      clientId: "plaid-client-id",
      appSecret: "plaid-secret-value",
      products: ["transactions"],
      countryCodes: ["US"],
      language: "en"
    });

    globalThis.fetch = async (input, init) => {
      requests.push({
        url: String(input),
        body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
      });
      return new Response(JSON.stringify({
        link_token: "link-token-for-browser",
        expiration: "2026-05-21T22:00:00Z",
        request_id: "link-request-id"
      }), {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    };

    const token = await service.createPlaidLinkToken({
      clientUserId: "operator-user",
      clientName: "Aegis Tests",
      products: ["transactions"],
      countryCodes: ["us"]
    });

    assert.equal(token.linkToken, "link-token-for-browser");
    assert.equal(token.expiration, "2026-05-21T22:00:00Z");
    assert.equal(token.requestId, "link-request-id");
    assert.equal(token.environment, "sandbox");
    assert.deepEqual(token.countryCodes, ["US"]);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, "https://sandbox.plaid.com/link/token/create");
    assert.equal(requests[0].body.client_id, "plaid-client-id");
    assert.equal(requests[0].body.secret, "plaid-secret-value");
    assert.deepEqual(requests[0].body.user, { client_user_id: "operator-user" });
    assert.deepEqual(Object.keys(token).sort(), ["countryCodes", "environment", "expiration", "linkToken", "products", "requestId"].sort());
  } finally {
    globalThis.fetch = originalFetch;
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("Plaid public token exchange stores Item token server-side and persists accounts", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; body: Record<string, unknown> }> = [];

  try {
    await service.savePlaidAppConfig({
      environment: "sandbox",
      clientId: "plaid-client-id",
      appSecret: "plaid-secret-value",
      products: ["transactions"],
      countryCodes: ["US"],
      language: "en",
      webhookUrl: "https://example.test/plaid/webhook"
    });

    globalThis.fetch = async (input, init) => {
      const url = String(input);
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      requests.push({ url, body });
      if (url.endsWith("/item/public_token/exchange")) {
        return new Response(JSON.stringify({
          access_token: "access-sandbox-token",
          item_id: "item-sandbox-id",
          request_id: "exchange-request-id"
        }), {
          status: 200,
          headers: { "content-type": "application/json" }
        });
      }
      return new Response(JSON.stringify({
        accounts: [
          {
            account_id: "account-checking-id",
            name: "Plaid Checking",
            official_name: "Plaid Gold Checking",
            mask: "0000",
            type: "depository",
            subtype: "checking",
            balances: {
              iso_currency_code: "USD",
              unofficial_currency_code: null
            }
          }
        ],
        item: {
          item_id: "item-sandbox-id",
          institution_id: "ins_109508",
          available_products: ["transactions"],
          billed_products: ["transactions"],
          webhook: "https://example.test/plaid/webhook"
        },
        request_id: "accounts-request-id"
      }), {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    };

    const exchanged = await service.exchangePlaidPublicToken({
      publicToken: "public-sandbox-token",
      institutionId: "ins_109508",
      institutionName: "First Example Bank",
      connectionLabel: "Household banking"
    });

    assert.equal(exchanged.connection.label, "Household banking");
    assert.equal(exchanged.item.plaidItemId, "item-sandbox-id");
    assert.equal(exchanged.item.institutionName, "First Example Bank");
    assert.equal(exchanged.item.status, "active");
    assert.equal(exchanged.accounts.length, 1);
    assert.equal(exchanged.accounts[0].name, "Plaid Checking");
    assert.equal(exchanged.accounts[0].workflowEnabled, false);
    assert.equal(exchanged.requestId, "accounts-request-id");
    assert.equal(requests.length, 2);
    assert.equal(requests[0].url, "https://sandbox.plaid.com/item/public_token/exchange");
    assert.equal(requests[0].body.public_token, "public-sandbox-token");
    assert.equal(requests[0].body.secret, "plaid-secret-value");
    assert.equal(requests[1].url, "https://sandbox.plaid.com/accounts/get");
    assert.equal(requests[1].body.access_token, "access-sandbox-token");
    assert.equal(requests[1].body.secret, "plaid-secret-value");

    const itemSecrets = service.listSecrets({ kind: "plaid-item-access-token", provider: "plaid" });
    assert.equal(itemSecrets.length, 1);
    assert.equal(itemSecrets[0].metadata.plaidItemId, "item-sandbox-id");
    assert.equal(itemSecrets[0].metadata.institutionName, "First Example Bank");
    assert.doesNotMatch(JSON.stringify(exchanged), /access-sandbox-token|plaid-secret-value/);

    const hierarchy = service.listPlaidConnections();
    assert.equal(hierarchy.connections.length, 1);
    assert.equal(hierarchy.connections[0].items.length, 1);
    assert.equal(hierarchy.connections[0].items[0].accounts[0].workflowEnabled, false);

    const enabled = service.updatePlaidAccount(exchanged.accounts[0].id, { workflowEnabled: true });
    assert.equal(enabled.workflowEnabled, true);
    assert.equal(service.listPlaidConnections().connections[0].items[0].accounts[0].workflowEnabled, true);

    const deleted = await service.disconnectPlaidItem(exchanged.item.id, {
      removeFromPlaid: false,
      deleteLocalData: true
    });
    assert.equal(deleted.itemId, exchanged.item.id);
    assert.equal(deleted.removedFromPlaid, false);
    assert.equal(deleted.localDataDeleted, true);
    assert.equal(service.listPlaidConnections().connections.length, 0);
    assert.equal(service.listSecrets({ kind: "plaid-item-access-token", provider: "plaid" }).length, 0);
  } finally {
    globalThis.fetch = originalFetch;
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
