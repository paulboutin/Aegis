import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";

import {
  SLACK_PLANNER_READ_SCOPES,
  SlackPlannerSourcePlugin,
  slackMessageToPlannerArtifact
} from "../src/planner";
import { closeServer, listen } from "./http-server-fixture";

test("slack planner source paginates channels and maps messages", async () => {
  const sentTs = String(Date.parse("2026-05-20T17:00:00.000Z") / 1000);
  const calls: Array<{ path: string; query: URLSearchParams; authorization?: string }> = [];
  const server = http.createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    calls.push({ path: url.pathname, query: url.searchParams, authorization: request.headers.authorization });
    response.setHeader("content-type", "application/json");
    if (url.pathname === "/conversations.list") {
      assert.equal(url.searchParams.get("types"), "public_channel");
      response.end(JSON.stringify({
        ok: true,
        channels: [{
          id: "C123",
          name: "launch",
          is_archived: false,
          num_members: 5,
          topic: { value: "Launch work" }
        }]
      }));
      return;
    }
    if (url.pathname === "/conversations.history") {
      assert.equal(url.searchParams.get("channel"), "C123");
      assert.equal(url.searchParams.get("oldest"), "1778803200.000000");
      response.end(JSON.stringify({
        ok: true,
        messages: [{
          type: "message",
          ts: sentTs,
          user: "U123",
          text: "Can you review the launch plan by Friday?",
          thread_ts: sentTs,
          reply_count: 2,
          reactions: [{ name: "eyes", count: 1 }]
        }, {
          type: "message",
          subtype: "channel_join",
          ts: String(Number(sentTs) + 1),
          user: "U456",
          text: "joined the channel"
        }]
      }));
      return;
    }
    if (url.pathname === "/users.info") {
      assert.equal(url.searchParams.get("user"), "U123");
      response.end(JSON.stringify({
        ok: true,
        user: {
          id: "U123",
          name: "teammate",
          profile: {
            display_name: "Teammate",
            real_name: "Taylor Teammate",
            email: "teammate@example.com"
          }
        }
      }));
      return;
    }
    if (url.pathname === "/conversations.replies") {
      assert.equal(url.searchParams.get("channel"), "C123");
      assert.equal(url.searchParams.get("ts"), sentTs);
      response.end(JSON.stringify({
        ok: true,
        messages: [{
          type: "message",
          ts: sentTs,
          user: "U123",
          text: "Can you review the launch plan by Friday?",
          thread_ts: sentTs
        }, {
          type: "message",
          ts: String(Number(sentTs) + 1),
          user: "U123",
          text: "The customer note is in <https://example.com|the brief>."
        }]
      }));
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ ok: false, error: "not_found" }));
  });
  const baseUrl = await listen(server);
  const requestedScopes: string[][] = [];
  try {
    const plugin = new SlackPlannerSourcePlugin({
      apiBaseUrl: baseUrl,
      oauth: {
        getAccessToken: async (_accountId, scopes) => {
          requestedScopes.push(scopes ?? []);
          return "slack-token";
        }
      }
    });
    const artifacts = [];
    for await (const artifact of plugin.iterArtifacts({
      accountId: "acct_slack",
      startDate: "2026-05-15T00:00:00.000Z"
    })) {
      artifacts.push(artifact);
    }

    assert.deepEqual(requestedScopes, [[...SLACK_PLANNER_READ_SCOPES]]);
    assert.ok(calls.every((call) => call.authorization === "Bearer slack-token"));
    assert.equal(artifacts.length, 1);
    assert.equal(artifacts[0]?.source, "slack");
    assert.equal(artifacts[0]?.sourceId, `C123:${sentTs}`);
    assert.equal(artifacts[0]?.title, "#launch: Can you review the launch plan by Friday?");
    assert.equal(artifacts[0]?.sender, "Teammate");
    assert.equal(artifacts[0]?.receivedAt, "2026-05-20T17:00:00.000Z");
    assert.equal(artifacts[0]?.rawData.email, "teammate@example.com");
    assert.match(artifacts[0]?.body ?? "", /Thread replies:/);
    assert.match(plugin.searchableText(artifacts[0]!), /Channel: #launch/);
    assert.match(plugin.searchableText(artifacts[0]!), /Email: teammate@example.com/);
    assert.match(plugin.searchableText(artifacts[0]!), /Reactions: eyes x1/);
  } finally {
    await closeServer(server);
  }
});

test("slack planner source counts pending messages and normalizes Slack text", async () => {
  const server = http.createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    response.setHeader("content-type", "application/json");
    if (url.pathname === "/conversations.list") {
      response.end(JSON.stringify({
        ok: true,
        channels: [{ id: "C123", name: "team", is_archived: false }]
      }));
      return;
    }
    if (url.pathname === "/conversations.history") {
      response.end(JSON.stringify({
        ok: true,
        messages: [{
          type: "message",
          ts: "1779296400.000000",
          user: "U123",
          text: "Please check <https://example.com/doc|the doc> &amp; ping <@U456>."
        }]
      }));
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ ok: false, error: "not_found" }));
  });
  const baseUrl = await listen(server);
  try {
    const plugin = new SlackPlannerSourcePlugin({
      apiBaseUrl: baseUrl,
      oauth: {
        getAccessToken: async () => "slack-token"
      }
    });
    assert.equal(await plugin.countPending({ accountId: "acct_slack" }), 1);
    const artifact = slackMessageToPlannerArtifact({
      type: "message",
      ts: "1779296400.000000",
      user: "U123",
      text: "Please check <https://example.com/doc|the doc> &amp; ping <@U456>."
    }, {
      id: "C123",
      name: "team"
    }, "acct_slack");
    assert.equal(artifact?.body, "Please check the doc (example.com/doc) & ping @U456.");
  } finally {
    await closeServer(server);
  }
});

test("slack planner source supports selected channels and users", async () => {
  const calls: string[] = [];
  const server = http.createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    calls.push(url.pathname);
    response.setHeader("content-type", "application/json");
    if (url.pathname === "/conversations.info") {
      assert.equal(url.searchParams.get("channel"), "C999");
      response.end(JSON.stringify({
        ok: true,
        channel: { id: "C999", name: "priority", is_archived: false }
      }));
      return;
    }
    if (url.pathname === "/conversations.history") {
      response.end(JSON.stringify({
        ok: true,
        messages: [{
          type: "message",
          ts: "1779296400.000000",
          user: "U999",
          text: "Can you prep the partner agenda?"
        }, {
          type: "message",
          ts: "1779296500.000000",
          user: "U123",
          text: "Noise from another user."
        }]
      }));
      return;
    }
    if (url.pathname === "/users.info") {
      assert.equal(url.searchParams.get("user"), "U999");
      response.end(JSON.stringify({
        ok: true,
        user: { id: "U999", name: "owner", profile: { display_name: "Owner" } }
      }));
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ ok: false, error: "not_found" }));
  });
  const baseUrl = await listen(server);
  try {
    const plugin = new SlackPlannerSourcePlugin({
      apiBaseUrl: baseUrl,
      channelIds: ["C999"],
      userIds: ["U999"],
      includeThreadReplies: false,
      oauth: {
        getAccessToken: async () => "slack-token"
      }
    });
    const artifacts = [];
    for await (const artifact of plugin.iterArtifacts({ accountId: "acct_slack" })) {
      artifacts.push(artifact);
    }
    assert.deepEqual(artifacts.map((artifact) => artifact.sourceId), ["C999:1779296400.000000"]);
    assert.equal(plugin.postAssessPriority(artifacts[0]!, { priority: "low" }), "low");
    assert.equal(calls.includes("/conversations.list"), false);
  } finally {
    await closeServer(server);
  }
});

test("slack planner source applies channel and user priority overrides", () => {
  const highChannelPlugin = new SlackPlannerSourcePlugin({
    highPriorityChannelIds: ["C123"],
    oauth: { getAccessToken: async () => "slack-token" }
  });
  const mediumUserPlugin = new SlackPlannerSourcePlugin({
    mediumPriorityUserIds: ["U123"],
    oauth: { getAccessToken: async () => "slack-token" }
  });
  const artifact = slackMessageToPlannerArtifact({
    type: "message",
    ts: "1779296400.000000",
    user: "U123",
    text: "Please review this."
  }, {
    id: "C123",
    name: "exec"
  }, "acct_slack");
  assert.ok(artifact);
  assert.equal(highChannelPlugin.postAssessPriority(artifact, { priority: "low" }), "high");
  assert.equal(mediumUserPlugin.postAssessPriority(artifact, { priority: "low" }), "medium");
  assert.equal(mediumUserPlugin.postAssessPriority(artifact, { priority: "high" }), "high");
});
