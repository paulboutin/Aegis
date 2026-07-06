import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { HarnessDatabase } from "../src/db/database";
import { AudioSessionService } from "../src/orchestrator/audio-sessions";
import { createHarnessPaths } from "../src/shared/fs";
import { makeId } from "../src/shared/id";
import { nowIso } from "../src/shared/time";
import type { ConversationEvent, ConversationSession } from "../src/shared/types";

async function createFixture(): Promise<{
  baseDir: string;
  database: HarnessDatabase;
  service: AudioSessionService;
}> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-audio-sessions-"));
  const paths = createHarnessPaths(baseDir);
  const database = new HarnessDatabase(paths.dbPath);
  const service = new AudioSessionService({
    database,
    appendConversationEvent: (id, input) => {
      const session = database.getConversationSession(id);
      assert.ok(session);
      const event: ConversationEvent = {
        id: makeId("cevt"),
        conversationId: id,
        source: input.source,
        type: input.type,
        content: input.content,
        metadata: input.metadata,
        createdAt: nowIso()
      };
      database.createConversationEvent(event);
    }
  });
  return { baseDir, database, service };
}

test("audio session service creates and ends sessions", async () => {
  const { baseDir, database, service } = await createFixture();
  try {
    const created = service.createAudioSession({
      mode: "realtime-audio",
      provider: "openai-realtime",
      model: "gpt-realtime",
      voice: "alloy"
    });

    assert.equal(created.session.status, "active");
    assert.equal(created.session.provider, "openai-realtime");
    assert.equal(created.events.length, 1);
    assert.equal(created.events[0]?.type, "session-started");

    const ended = service.endAudioSession(created.session.id);

    assert.equal(ended.session.status, "ended");
    assert.equal(ended.events.at(-1)?.content, "Audio session ended.");
    assert.equal(service.listAudioSessions().length, 1);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("audio session service records transcriptions into linked conversations", async () => {
  const { baseDir, database, service } = await createFixture();
  try {
    const conversation = createConversationSession("Live audio chat");
    database.createConversationSession(conversation);

    const audio = service.createAudioSession({
      conversationId: conversation.id,
      mode: "transcription",
      provider: "local-whisper",
      model: "whisper-large-v3"
    });

    const result = service.createAudioTranscription(audio.session.id, {
      audioPath: "/tmp/hello.wav",
      transcript: "Hello from the recorded session.",
      language: "en"
    });

    assert.equal(result.status, "recorded");
    assert.equal(result.requestEvent.type, "transcription-requested");
    assert.equal(result.transcriptEvent?.type, "input-transcript");

    const conversationEvents = database.listConversationEvents(conversation.id);
    assert.equal(conversationEvents.length, 1);
    assert.equal(conversationEvents[0]?.source, "audio");
    assert.equal(conversationEvents[0]?.type, "transcript");
    assert.equal(conversationEvents[0]?.content, "Hello from the recorded session.");
    assert.equal(conversationEvents[0]?.metadata.transcriptType, "input-transcript");
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("audio session service rejects transcription requests without audio or transcript", async () => {
  const { baseDir, database, service } = await createFixture();
  try {
    const audio = service.createAudioSession();

    assert.throws(
      () => service.createAudioTranscription(audio.session.id, {}),
      /Audio transcription requires audioPath or transcript/
    );
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("audio session routes own session and transcription endpoints", async () => {
  const routeSource = await fs.readFile(path.resolve(process.cwd(), "src/api/routes/audio-sessions.ts"), "utf8");

  assert.match(routeSource, /GET \/audio-sessions/);
  assert.match(routeSource, /POST \/audio-sessions/);
  assert.match(routeSource, /GET \/audio-sessions\/:id/);
  assert.match(routeSource, /POST \/audio-sessions\/:id\/events/);
  assert.match(routeSource, /POST \/audio-sessions\/:id\/transcriptions/);
  assert.match(routeSource, /POST \/audio-sessions\/:id\/end/);
});

function createConversationSession(title: string): ConversationSession {
  const timestamp = nowIso();
  return {
    id: makeId("conv"),
    title,
    origin: "audio",
    conversationType: "live-audio",
    status: "active",
    audioProvider: "openai-realtime",
    createdAt: timestamp,
    updatedAt: timestamp
  };
}
