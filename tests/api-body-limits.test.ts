import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { resolveControlPlaneConfig } from "../src/api/config";
import { createApiServer } from "../src/api/server";
import { HarnessService } from "../src/orchestrator";
import { conversationAttachmentSchema, conversationDetailsSchema } from "../src/shared/contracts";
import { closeServer, listen } from "./http-server-fixture";

async function createTestBaseDir(): Promise<string> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-api-body-"));
  await fs.mkdir(path.join(baseDir, "repo"), { recursive: true });
  await fs.mkdir(path.join(baseDir, "workflows"), { recursive: true });
  await fs.cp(path.resolve(process.cwd(), "src", "skills", "manifests"), path.join(baseDir, "src", "skills", "manifests"), { recursive: true });
  return baseDir;
}

async function createApiFixture(): Promise<{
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
        AGENT_HARNESS_WORKER_MODE: "api-only"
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

test("api returns 400 for malformed JSON request bodies", async () => {
  const fixture = await createApiFixture();

  try {
    const response = await fetch(`${fixture.baseUrl}/runs`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: '{"workflowTemplateId":'
    });

    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), {
      error: "Malformed JSON request body."
    });
  } finally {
    await closeApiFixture(fixture);
  }
});

test("api returns 413 for JSON request bodies over the default limit", async () => {
  const fixture = await createApiFixture();

  try {
    const response = await fetch(`${fixture.baseUrl}/runs`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({ goal: "x".repeat(1024 * 1024) })
    });

    assert.equal(response.status, 413);
    assert.deepEqual(await response.json(), {
      error: "JSON request body exceeds 1048576 byte limit."
    });
  } finally {
    await closeApiFixture(fixture);
  }
});

test("conversation attachments accept multipart file uploads", async () => {
  const fixture = await createApiFixture();

  try {
    const conversationResponse = await fetch(`${fixture.baseUrl}/coordinator/conversations`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        title: "Multipart attachment conversation",
        origin: "dashboard"
      })
    });
    assert.equal(conversationResponse.status, 201);
    const conversation = conversationDetailsSchema.parse(await conversationResponse.json());

    const formData = new FormData();
    formData.append(
      "files",
      new Blob(["# Multipart notes\nUse multipart upload transport.\n"], { type: "text/markdown" }),
      "multipart-notes.md"
    );

    const attachmentResponse = await fetch(
      `${fixture.baseUrl}/coordinator/conversations/${conversation.session.id}/attachments`,
      {
        method: "POST",
        body: formData
      }
    );

    assert.equal(attachmentResponse.status, 201);
    const attachments = conversationAttachmentSchema.array().parse(await attachmentResponse.json());
    assert.equal(attachments.length, 1);
    assert.equal(attachments[0].name, "multipart-notes.md");
    assert.equal(attachments[0].mimeType, "text/markdown");
    assert.equal(attachments[0].sizeBytes, 50);
    assert.ok(attachments[0].contentPreview);
    assert.match(attachments[0].contentPreview, /Multipart notes/);
    assert.ok(attachments[0].path.includes("conversations"));
  } finally {
    await closeApiFixture(fixture);
  }
});
