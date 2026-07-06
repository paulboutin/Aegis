import assert from "node:assert/strict";
import test from "node:test";

import { assertAuthenticatedApiRequestMethod, sendAuthenticatedApiRequest } from "../src/shared/authenticated-api-request";

test("authenticated API request helper builds relative URLs, headers, JSON body, and parsed response", async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl = "";
  let requestedMethod = "";
  let requestedHeaders: Headers | undefined;
  let requestedBody = "";
  try {
    globalThis.fetch = async (input, init) => {
      requestedUrl = String(input);
      requestedMethod = String(init?.method);
      requestedHeaders = init?.headers as Headers;
      requestedBody = String(init?.body);
      return new Response(JSON.stringify({ ok: true }), {
        status: 201,
        statusText: "Created",
        headers: { "x-request-id": "req_123" }
      });
    };

    const result = await sendAuthenticatedApiRequest({
      label: "Example",
      method: "POST",
      baseUrl: "https://api.example.test/root/",
      path: "/v1/items",
      query: { limit: 10, includeArchived: false, omitted: undefined },
      body: { name: "demo" },
      configureHeaders: (headers) => {
        headers.set("authorization", "Bearer token");
        headers.set("accept", "application/json");
      }
    });

    assert.equal(requestedUrl, "https://api.example.test/root/v1/items?limit=10&includeArchived=false");
    assert.equal(requestedMethod, "POST");
    assert.equal(requestedHeaders?.get("authorization"), "Bearer token");
    assert.equal(requestedHeaders?.get("accept"), "application/json");
    assert.equal(requestedHeaders?.get("content-type"), "application/json");
    assert.equal(requestedHeaders?.get("user-agent"), "Aegis/1.0");
    assert.equal(requestedBody, JSON.stringify({ name: "demo" }));
    assert.equal(result.status, 201);
    assert.deepEqual(result.body, { ok: true });
    assert.equal(result.headers["x-request-id"], "req_123");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("authenticated API request helper rejects absolute paths and unsupported methods", async () => {
  await assert.rejects(
    () => sendAuthenticatedApiRequest({
      label: "Example",
      baseUrl: "https://api.example.test",
      path: "https://evil.example.test/v1/items"
    }),
    /Example API path must be relative/
  );

  assert.throws(
    () => assertAuthenticatedApiRequestMethod("Example", "TRACE"),
    /Unsupported Example API method: TRACE/
  );
});
