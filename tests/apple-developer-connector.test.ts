import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { createAppleDeveloperApiToken } from "../src/connectors/apple-developer";
import { createHarnessService } from "../src/orchestrator";
import {
  createToolRegistry,
  GitHubApiRequestInput,
  GitHubApiRequestOutput,
  ToolHandlerContext
} from "../src/tools";

function createP8PrivateKey(): string {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  return privateKey.export({ type: "pkcs8", format: "pem" }).toString();
}

async function createTestBaseDir(): Promise<string> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-apple-developer-"));
  await fs.mkdir(path.join(baseDir, "workflows"), { recursive: true });
  await fs.cp(path.resolve(process.cwd(), "src", "skills", "manifests"), path.join(baseDir, "src", "skills", "manifests"), { recursive: true });
  return baseDir;
}

test("Apple Developer API key config stores deployment metadata and validates JWT signing", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  try {
    const config = await service.saveAppleDeveloperAppConfig({
      keyId: "ABC123DEFG",
      issuerId: "11111111-2222-3333-4444-555555555555",
      teamId: "TEAM123456",
      teamName: "Example Apps",
      appAppleId: "1234567890",
      bundleIds: ["com.example.app", "com.example.app.watch"],
      privateKey: createP8PrivateKey()
    });

    assert.equal(config.id, "apple-developer");
    assert.equal(config.privateKeyConfigured, true);
    assert.equal(config.status, "configured");
    assert.deepEqual(config.bundleIds, ["com.example.app", "com.example.app.watch"]);

    const secrets = service.listSecrets({ provider: "apple-developer" });
    assert.equal(secrets.length, 1);
    assert.equal(secrets[0].kind, "provider-api-key");
    assert.equal(secrets[0].metadata.keyId, "ABC123DEFG");

    const originalFetch = globalThis.fetch;
    let smokeCheckUrl = "";
    let smokeCheckAuthorization = "";
    try {
      globalThis.fetch = async (input, init) => {
        smokeCheckUrl = String(input);
        smokeCheckAuthorization = String((init?.headers as Record<string, string>).authorization);
        return new Response(JSON.stringify({ data: [] }), {
          status: 200,
          statusText: "OK",
          headers: { "content-type": "application/json", "x-request-id": "apple-smoke-check" }
        });
      };
      const checked = await service.runAppleDeveloperAppSmokeCheck();
      assert.equal(checked.lastSmokeStatus, "passed");
      assert.equal(checked.lastError, undefined);
      assert.equal(smokeCheckUrl, "https://api.appstoreconnect.apple.com/v1/apps?limit=1");
      assert.match(smokeCheckAuthorization, /^Bearer /);
    } finally {
      globalThis.fetch = originalFetch;
    }
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("Apple Developer API token uses App Store Connect JWT shape", () => {
  const token = createAppleDeveloperApiToken({
    keyId: "ABC123DEFG",
    issuerId: "11111111-2222-3333-4444-555555555555",
    privateKey: createP8PrivateKey()
  });
  const parts = token.token.split(".");
  assert.equal(parts.length, 3);
  const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  assert.equal(header.alg, "ES256");
  assert.equal(header.kid, "ABC123DEFG");
  assert.equal(payload.iss, "11111111-2222-3333-4444-555555555555");
  assert.equal(payload.aud, "appstoreconnect-v1");
  assert.ok(Date.parse(token.expiresAt) > Date.parse(token.issuedAt));
});

test("apple-developer.api-read signs App Store Connect API requests with saved runtime token", async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl = "";
  let requestedAuthorization = "";
  try {
    globalThis.fetch = async (input, init) => {
      requestedUrl = String(input);
      requestedAuthorization = String((init?.headers as Headers).get("authorization"));
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        statusText: "OK",
        headers: { "content-type": "application/json" }
      });
    };
    const tool = createToolRegistry().get<GitHubApiRequestInput, GitHubApiRequestOutput>("apple-developer.api-read");
    const result = await tool.handler({
      path: "/v1/apps",
      query: { "filter[bundleId]": "com.example.app" }
    }, {
      appleDeveloper: {
        getAccessToken: async () => "apple-jwt",
        getMetadata: async () => ({ apiBaseUrl: "https://api.appstoreconnect.apple.com" })
      }
    } as unknown as ToolHandlerContext);

    assert.equal(result.status, 200);
    assert.equal(requestedAuthorization, "Bearer apple-jwt");
    assert.equal(requestedUrl, "https://api.appstoreconnect.apple.com/v1/apps?filter%5BbundleId%5D=com.example.app");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
