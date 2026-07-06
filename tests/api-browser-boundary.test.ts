import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { resolveControlPlaneConfig } from "../src/api/config";
import { createApiServer } from "../src/api/server";
import { LOCAL_UI_MUTATION_HEADER } from "../src/api/server-helpers";
import { HarnessService } from "../src/orchestrator";
import { closeServer, listen } from "./http-server-fixture";

async function createTestBaseDir(): Promise<string> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-api-browser-"));
  await fs.mkdir(path.join(baseDir, "repo"), { recursive: true });
  await fs.mkdir(path.join(baseDir, "workflows"), { recursive: true });
  await fs.cp(path.resolve(process.cwd(), "src", "skills", "manifests"), path.join(baseDir, "src", "skills", "manifests"), { recursive: true });
  return baseDir;
}

async function createApiFixture(options: { token?: string } = {}): Promise<{
  baseDir: string;
  baseUrl: string;
  server: http.Server;
  service: HarnessService;
}> {
  const baseDir = await createTestBaseDir();
  const { server, service } = await createApiServer(baseDir, {
    config: resolveControlPlaneConfig({
      cwd: baseDir,
      env: {
        AGENT_HARNESS_DATA_DIR: baseDir,
        AGENT_HARNESS_WORKER_MODE: "api-only",
        ...(options.token ? { AGENT_HARNESS_TOKEN: options.token } : {})
      }
    }),
    validateContracts: true
  });
  const baseUrl = await listen(server);
  return { baseDir, baseUrl, server, service };
}

async function closeApiFixture(fixture: { baseDir: string; server: http.Server; service: HarnessService }): Promise<void> {
  await closeServer(fixture.server);
  fixture.service.close();
  await fs.rm(fixture.baseDir, { recursive: true, force: true });
}

function conversationBody(title: string): string {
  return JSON.stringify({
    title,
    origin: "dashboard"
  });
}

test("shell routes own host selection, open path, and git status endpoints", async () => {
  const routeSource = await fs.readFile(path.resolve(process.cwd(), "src/api/routes/shell.ts"), "utf8");

  assert.match(routeSource, /segments\[1\] === "select-directory"/);
  assert.match(routeSource, /segments\[1\] === "open-path"/);
  assert.match(routeSource, /segments\[1\] === "git-status"/);
});

async function postConversationWithHeaders(
  baseUrl: string,
  headers: Record<string, string>,
  body: string
): Promise<{ status: number; payload: unknown }> {
  const target = new URL("/coordinator/conversations", baseUrl);
  const response = await new Promise<{ status: number; body: string }>((resolve, reject) => {
    const request = http.request(
      {
        hostname: target.hostname,
        port: target.port,
        path: target.pathname,
        method: "POST",
        headers
      },
      (incoming) => {
        let responseBody = "";
        incoming.setEncoding("utf8");
        incoming.on("data", (chunk) => {
          responseBody += chunk;
        });
        incoming.on("end", () => {
          resolve({ status: incoming.statusCode ?? 0, body: responseBody });
        });
      }
    );
    request.on("error", reject);
    request.end(body);
  });

  return { status: response.status, payload: JSON.parse(response.body) };
}

test("local API blocks browser-originated mutations without same-origin UI proof", async () => {
  const fixture = await createApiFixture();

  try {
    const sameOriginMissingHeader = await fetch(`${fixture.baseUrl}/coordinator/conversations`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: fixture.baseUrl
      },
      body: conversationBody("Missing UI header")
    });
    assert.equal(sameOriginMissingHeader.status, 403);
    assert.deepEqual(await sameOriginMissingHeader.json(), {
      error: "Browser-originated mutation requires the Aegis local UI header."
    });

    const crossOriginWithHeader = await fetch(`${fixture.baseUrl}/coordinator/conversations`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://evil.example",
        [LOCAL_UI_MUTATION_HEADER]: "1"
      },
      body: conversationBody("Cross origin")
    });
    assert.equal(crossOriginWithHeader.status, 403);
    assert.deepEqual(await crossOriginWithHeader.json(), {
      error: "Cross-origin browser mutation blocked."
    });

    const port = new URL(fixture.baseUrl).port;
    const rebindingLikeHost = await postConversationWithHeaders(
      fixture.baseUrl,
      {
        host: `attacker.test:${port}`,
        "content-type": "application/json",
        origin: `http://attacker.test:${port}`,
        [LOCAL_UI_MUTATION_HEADER]: "1"
      },
      conversationBody("Rebinding host")
    );
    assert.equal(rebindingLikeHost.status, 403);
    assert.deepEqual(rebindingLikeHost.payload, {
      error: "Browser-originated mutation requires a localhost Host header."
    });

    const crossSiteFetchMetadata = await fetch(`${fixture.baseUrl}/coordinator/conversations`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "sec-fetch-site": "cross-site"
      },
      body: conversationBody("Cross-site fetch metadata")
    });
    assert.equal(crossSiteFetchMetadata.status, 403);
    assert.deepEqual(await crossSiteFetchMetadata.json(), {
      error: "Cross-origin browser mutation blocked."
    });

    const sameOriginUiRequest = await fetch(`${fixture.baseUrl}/coordinator/conversations`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: fixture.baseUrl,
        [LOCAL_UI_MUTATION_HEADER]: "1"
      },
      body: conversationBody("Same-origin dashboard")
    });
    assert.equal(sameOriginUiRequest.status, 201);
  } finally {
    await closeApiFixture(fixture);
  }
});

test("local API keeps non-browser and bearer-token mutation clients working", async () => {
  const localFixture = await createApiFixture();

  try {
    const nonBrowserLocal = await fetch(`${localFixture.baseUrl}/coordinator/conversations`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: conversationBody("Non-browser local client")
    });
    assert.equal(nonBrowserLocal.status, 201);
  } finally {
    await closeApiFixture(localFixture);
  }

  const authenticatedFixture = await createApiFixture({ token: "operator-secret" });

  try {
    const bearerClient = await fetch(`${authenticatedFixture.baseUrl}/coordinator/conversations`, {
      method: "POST",
      headers: {
        authorization: "Bearer operator-secret",
        "content-type": "application/json",
        origin: "https://automation.example"
      },
      body: conversationBody("Bearer client")
    });
    assert.equal(bearerClient.status, 201);
  } finally {
    await closeApiFixture(authenticatedFixture);
  }
});
