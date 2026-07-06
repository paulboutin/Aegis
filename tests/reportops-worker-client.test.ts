import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import http from "node:http";
import test from "node:test";

import { buildReportOpsWorkerSignedRequest, sendReportOpsWorkerRequest } from "../src/reportops-worker-client";
import { createToolRegistry, ReportOpsWorkerToolInput, ReportOpsWorkerToolOutput } from "../src/tools";

test("ReportOps worker client signs canonical requests", () => {
  const now = new Date("2026-06-17T20:00:00.000Z");
  const request = buildReportOpsWorkerSignedRequest(
    {
      baseUrl: "https://api.reportops.example",
      workerId: "worker-local-main",
      token: "worker-token",
      hmacSecret: "hmac-secret",
      keyId: "worker-main-2026-06"
    },
    {
      action: "heartbeat",
      jobId: "job_01J",
      body: {
        status: "running",
        stage: "security_review"
      }
    },
    now
  );

  const bodyHash = createHash("sha256").update(request.body).digest("hex");
  const canonical = [
    now.toISOString(),
    "POST",
    "/api/worker/jobs/job_01J/heartbeat",
    bodyHash
  ].join("\n");
  const expectedSignature = createHmac("sha256", "hmac-secret").update(canonical).digest("hex");

  assert.equal(request.method, "POST");
  assert.equal(request.pathAndQuery, "/api/worker/jobs/job_01J/heartbeat");
  assert.equal(request.headers.authorization, "Bearer worker-token");
  assert.equal(request.headers["x-automation-worker-id"], "worker-local-main");
  assert.equal(request.headers["x-key-id"], "worker-main-2026-06");
  assert.equal(request.headers["x-body-sha256"], bodyHash);
  assert.equal(request.headers["x-signature"], `v1=${expectedSignature}`);
});

test("ReportOps worker client polls a local fake API and validates claimed jobs", async () => {
  const seen: Array<{ method?: string; url?: string; authorization?: string; workerId?: string }> = [];
  const fixture = await createFakeReportOpsApi((request, response) => {
    seen.push({
      method: request.method,
      url: request.url,
      authorization: request.headers.authorization,
      workerId: String(request.headers["x-automation-worker-id"] ?? "")
    });
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({
      job: {
        jobId: "job_01J",
        orderId: "REPORTOPS-2026-0001",
        attempt: 1,
        leaseExpiresAt: "2026-06-17T20:15:00.000Z",
        payload: {
          schemaVersion: "reportops.order.v1",
          type: "reportops.order.created",
          orderId: "REPORTOPS-2026-0001",
          review: {
            reportProfile: "reportops-scale-diligence-v1"
          }
        },
        artifacts: []
      }
    }));
  });

  try {
    const result = await sendReportOpsWorkerRequest(
      {
        baseUrl: fixture.baseUrl,
        workerId: "worker-local-main",
        token: "worker-token"
      },
      {
        action: "claim-next",
        capability: "reportops-scale-diligence-v1"
      }
    );

    assert.equal(result.ok, true);
    assert.deepEqual(seen[0], {
      method: "GET",
      url: "/api/worker/jobs/next?capability=reportops-scale-diligence-v1",
      authorization: "Bearer worker-token",
      workerId: "worker-local-main"
    });
    assert.equal((result.json as { job?: { jobId?: string } }).job?.jobId, "job_01J");
  } finally {
    await fixture.close();
  }
});

test("ReportOps worker primitive reads secrets and redacts signed URLs", async () => {
  const fixture = await createFakeReportOpsApi((_request, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({
      artifactId: "artifact_01J",
      url: "https://storage.example.com/private-signed-url",
      expiresAt: "2026-06-17T20:05:00.000Z"
    }));
  });
  const secrets = new Map([
    ["reportops-api-base-url", fixture.baseUrl],
    ["reportops-worker-token", "worker-token"]
  ]);

  try {
    const registry = createToolRegistry();
    const tool = registry.get<ReportOpsWorkerToolInput, ReportOpsWorkerToolOutput>("reportops.worker-request");
    const result = await tool.handler({
      action: "download-url",
      baseUrlSecretId: "reportops-api-base-url",
      workerId: "worker-local-main",
      tokenSecretId: "reportops-worker-token",
      artifactId: "artifact_01J",
      body: {
        jobId: "job_01J",
        purpose: "source_download"
      }
    }, {
      secrets: {
        readSecret: async (id: string) => {
          const value = secrets.get(id);
          if (!value) {
            throw new Error(`Missing secret ${id}`);
          }
          return value;
        }
      }
    } as never);

    assert.equal(result.status, 200);
    assert.equal((result.json as { url?: string }).url, "[signed-url-redacted]");
    assert.equal((result.json as { artifactId?: string }).artifactId, "artifact_01J");
  } finally {
    await fixture.close();
  }
});

async function createFakeReportOpsApi(
  handler: (request: http.IncomingMessage, response: http.ServerResponse) => void
): Promise<{ baseUrl: string; close(): Promise<void> }> {
  const server = http.createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    })
  };
}
