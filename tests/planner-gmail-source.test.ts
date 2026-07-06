import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { HarnessDatabase } from "../src/db/database";
import { createLocalKnowledgeStore } from "../src/knowledge";
import {
  GMAIL_PLANNER_READ_SCOPE,
  GmailPlannerSourcePlugin,
  PlannerService,
  gmailMessageToPlannerArtifact,
  gmailSearchQuery
} from "../src/planner";
import { closeServer, listen } from "./http-server-fixture";

test("gmail planner source paginates messages and maps full payloads", async () => {
  const calls: Array<{ path: string; query: URLSearchParams; authorization?: string }> = [];
  const server = http.createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    calls.push({ path: url.pathname, query: url.searchParams, authorization: request.headers.authorization });
    response.setHeader("content-type", "application/json");
    if (url.pathname === "/gmail/v1/users/me/messages") {
      assert.equal(url.searchParams.get("q"), "after:2026/05/01 before:2026/05/24");
      assert.equal(url.searchParams.get("maxResults"), "1");
      if (!url.searchParams.get("pageToken")) {
        response.end(JSON.stringify({
          messages: [{ id: "msg-1", threadId: "thread-1" }],
          nextPageToken: "page-2",
          resultSizeEstimate: 2
        }));
        return;
      }
      response.end(JSON.stringify({
        messages: [{ id: "msg-2", threadId: "thread-2" }],
        resultSizeEstimate: 2
      }));
      return;
    }
    if (url.pathname === "/gmail/v1/users/me/messages/msg-1") {
      assert.equal(url.searchParams.get("format"), "full");
      response.end(JSON.stringify(gmailMessageFixture({
        id: "msg-1",
        threadId: "thread-1",
        subject: "Proposal review",
        bodyText: "Please review the launch proposal.",
        internalDate: "1778792064000"
      })));
      return;
    }
    if (url.pathname === "/gmail/v1/users/me/messages/msg-2") {
      response.end(JSON.stringify(gmailMessageFixture({
        id: "msg-2",
        threadId: "thread-2",
        subject: "Second item",
        bodyText: "Second message body."
      })));
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ error: "not found" }));
  });
  const baseUrl = await listen(server);
  const requestedScopes: string[][] = [];
  try {
    const plugin = new GmailPlannerSourcePlugin({
      apiBaseUrl: baseUrl,
      pageSize: 1,
      maxResults: 2,
      oauth: {
        getAccessToken: async (_accountId, scopes) => {
          requestedScopes.push(scopes ?? []);
          return "gmail-token";
        }
      }
    });
    const artifacts = [];
    for await (const artifact of plugin.iterArtifacts({
      accountId: "acct_google",
      startDate: "2026-05-01T00:00:00.000Z",
      endDate: "2026-05-24T00:00:00.000Z"
    })) {
      artifacts.push(artifact);
    }

    assert.deepEqual(requestedScopes, [[GMAIL_PLANNER_READ_SCOPE]]);
    assert.ok(calls.every((call) => call.authorization === "Bearer gmail-token"));
    assert.deepEqual(artifacts.map((artifact) => artifact.sourceId), ["msg-1", "msg-2"]);
    assert.equal(artifacts[0]?.title, "Proposal review");
    assert.equal(artifacts[0]?.receivedAt, "2026-05-14T20:54:24.000Z");
    assert.equal(artifacts[0]?.rawData.threadId, "thread-1");
    assert.match(plugin.searchableText(artifacts[0]!), /From: Sender <sender@example.com>/);
  } finally {
    await closeServer(server);
  }
});

test("gmail planner source counts pending messages and validates bounded query dates", async () => {
  const server = http.createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    response.setHeader("content-type", "application/json");
    assert.equal(url.pathname, "/gmail/v1/users/me/messages");
    assert.equal(url.searchParams.get("maxResults"), "1");
    response.end(JSON.stringify({ messages: [], resultSizeEstimate: 12 }));
  });
  const baseUrl = await listen(server);
  try {
    const plugin = new GmailPlannerSourcePlugin({
      apiBaseUrl: baseUrl,
      oauth: {
        getAccessToken: async () => "gmail-token"
      }
    });
    assert.equal(await plugin.countPending({ accountId: "acct_google" }), 12);
    assert.equal(gmailSearchQuery({
      startDate: "2026-05-01T00:00:00.000Z",
      endDate: "2026-05-24T00:00:00.000Z"
    }), "after:2026/05/01 before:2026/05/24");
    assert.throws(() => gmailSearchQuery({ startDate: "not-a-date" }), /Invalid Gmail planner date/);
  } finally {
    await closeServer(server);
  }
});

test("gmail planner mapping handles html fallback, missing headers, and body truncation", () => {
  const artifact = gmailMessageToPlannerArtifact({
    id: "msg-html",
    threadId: "thread-html",
    snippet: "Fallback snippet",
    payload: {
      mimeType: "text/html",
      headers: [],
      body: {
        data: encodeBase64Url("<p>HTML <strong>fallback</strong> body with extra text.</p>")
      }
    }
  }, "acct_google", 18);

  assert.equal(artifact.title, "(no subject)");
  assert.equal(artifact.sender, "");
  assert.equal(artifact.body, "HTML fallback body");
  assert.equal(artifact.rawData.bodyTruncated, true);
});

test("planner service refreshes Gmail source with dedupe, force refresh, and source state", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-planner-gmail-refresh-"));
  const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "agent-harness.db"));
  const knowledgeStore = createLocalKnowledgeStore(path.join(baseDir, "knowledge"));
  let tick = 0;
  const service = new PlannerService({
    database,
    knowledgeStore,
    now: () => `2026-05-24T12:${String(tick++).padStart(2, "0")}:00.000Z`
  });
  const server = http.createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    response.setHeader("content-type", "application/json");
    if (url.pathname === "/gmail/v1/users/me/messages") {
      response.end(JSON.stringify({
        messages: [{ id: "msg-1", threadId: "thread-1" }],
        resultSizeEstimate: 1
      }));
      return;
    }
    if (url.pathname === "/gmail/v1/users/me/messages/msg-1") {
      response.end(JSON.stringify(gmailMessageFixture({
        id: "msg-1",
        threadId: "thread-1",
        subject: "Refresh me",
        bodyText: "Refresh source writes knowledge."
      })));
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ error: "not found" }));
  });
  const baseUrl = await listen(server);
  try {
    const plugin = new GmailPlannerSourcePlugin({
      apiBaseUrl: baseUrl,
      oauth: {
        getAccessToken: async () => "gmail-token"
      }
    });

    const first = await service.refreshSource({ plugin, accountId: "acct_google" });
    const second = await service.refreshSource({ plugin, accountId: "acct_google" });
    const forced = await service.refreshSource({ plugin, accountId: "acct_google", force: true });

    assert.equal(first.processedCount, 1);
    assert.equal(first.skippedCount, 0);
    assert.equal(second.processedCount, 0);
    assert.equal(second.skippedCount, 1);
    assert.equal(forced.processedCount, 1);
    assert.equal(forced.skippedCount, 0);
    assert.equal(database.listPlannerArtifacts({ source: "gmail", accountId: "acct_google" }).length, 1);
    const state = database.getPlannerSourceState("gmail", "acct_google", "lastSuccessfulRefresh");
    assert.deepEqual(state?.value, {
      completedAt: "2026-05-24T12:07:00.000Z",
      force: true
    });
  } finally {
    database.close();
    await closeServer(server);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner service records failed Gmail refresh when OAuth token refresh fails", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-planner-gmail-failed-refresh-"));
  const database = new HarnessDatabase(path.join(baseDir, ".agent-harness", "agent-harness.db"));
  const knowledgeStore = createLocalKnowledgeStore(path.join(baseDir, "knowledge"));
  let tick = 0;
  const service = new PlannerService({
    database,
    knowledgeStore,
    now: () => `2026-05-24T13:${String(tick++).padStart(2, "0")}:00.000Z`
  });
  try {
    const plugin = new GmailPlannerSourcePlugin({
      oauth: {
        getAccessToken: async () => {
          throw new Error("OAuth account acct_google has no refresh token.");
        }
      }
    });

    const failed = await service.refreshSource({ plugin, accountId: "acct_google" });

    assert.equal(failed.status, "failed");
    assert.equal(failed.processedCount, 0);
    assert.equal(failed.errorCount, 1);
    assert.equal(failed.metadata.error, "OAuth account acct_google has no refresh token.");
    assert.equal(database.getPlannerSourceState("gmail", "acct_google", "lastSuccessfulRefresh"), undefined);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

function gmailMessageFixture(input: {
  id: string;
  threadId: string;
  subject: string;
  bodyText: string;
  internalDate?: string;
}): unknown {
  return {
    id: input.id,
    threadId: input.threadId,
    labelIds: ["INBOX"],
    internalDate: input.internalDate,
    historyId: "hist-1",
    snippet: input.bodyText,
    payload: {
      mimeType: "multipart/alternative",
      headers: [
        { name: "From", value: "Sender <sender@example.com>" },
        { name: "To", value: "agent@example.com" },
        { name: "Cc", value: "copy@example.com" },
        { name: "Date", value: "Thu, 14 May 2026 13:54:24 -0700" },
        { name: "Subject", value: input.subject }
      ],
      parts: [{
        mimeType: "text/plain",
        body: {
          data: encodeBase64Url(input.bodyText)
        }
      }]
    }
  };
}

function encodeBase64Url(value: string): string {
  return Buffer.from(value, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
