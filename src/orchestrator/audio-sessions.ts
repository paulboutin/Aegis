import path from "node:path";

import type { HarnessDatabase } from "../db/database";
import {
  appendAudioEventInputSchema,
  audioTranscriptionInputSchema,
  createAudioSessionInputSchema
} from "../shared/contracts";
import { makeId } from "../shared/id";
import { nowIso } from "../shared/time";
import type {
  AudioEvent,
  AudioSession,
  AudioSessionDetails,
  AudioTranscriptionResult
} from "../shared/types";

export interface CreateAudioSessionInput {
  conversationId?: string;
  mode?: AudioSession["mode"];
  provider?: AudioSession["provider"];
  model?: string;
  voice?: string;
}

export interface AppendAudioEventInput {
  type?: AudioEvent["type"];
  source?: AudioEvent["source"];
  content: string;
  metadata?: Record<string, unknown>;
}

interface AudioConversationEventInput {
  source: "audio" | "coordinator" | "system";
  type: "transcript";
  content: string;
  metadata: Record<string, unknown>;
}

interface AudioSessionServiceDependencies {
  database: HarnessDatabase;
  appendConversationEvent: (id: string, input: AudioConversationEventInput) => void;
}

export class AudioSessionService {
  public constructor(private readonly dependencies: AudioSessionServiceDependencies) {}

  public createAudioSession(input: CreateAudioSessionInput = {}): AudioSessionDetails {
    const parsed = createAudioSessionInputSchema.parse(input);
    if (parsed.conversationId && !this.dependencies.database.getConversationSession(parsed.conversationId)) {
      throw new Error(`Conversation session not found: ${parsed.conversationId}`);
    }

    const timestamp = nowIso();
    const session: AudioSession = {
      id: makeId("audio"),
      conversationId: parsed.conversationId,
      status: "created",
      mode: parsed.mode,
      provider: parsed.provider,
      model: parsed.model,
      voice: parsed.voice,
      createdAt: timestamp,
      updatedAt: timestamp
    };
    this.dependencies.database.createAudioSession(session);
    return this.appendAudioEvent(session.id, {
      type: "session-started",
      source: "system",
      content: `Audio session created for ${session.provider}.`,
      metadata: {
        mode: session.mode,
        model: session.model,
        voice: session.voice
      }
    });
  }

  public listAudioSessions(): AudioSession[] {
    return this.dependencies.database.listAudioSessions();
  }

  public getAudioSession(id: string): AudioSessionDetails {
    const session = this.dependencies.database.getAudioSession(id);

    if (!session) {
      throw new Error(`Audio session not found: ${id}`);
    }

    return {
      session,
      events: this.dependencies.database.listAudioEvents(id)
    };
  }

  public appendAudioEvent(id: string, input: AppendAudioEventInput): AudioSessionDetails {
    const session = this.dependencies.database.getAudioSession(id);

    if (!session) {
      throw new Error(`Audio session not found: ${id}`);
    }

    const parsed = appendAudioEventInputSchema.parse(input);
    const timestamp = nowIso();
    const event: AudioEvent = {
      id: makeId("aevt"),
      audioSessionId: id,
      type: parsed.type,
      source: parsed.source,
      content: parsed.content,
      metadata: parsed.metadata,
      createdAt: timestamp
    };
    this.dependencies.database.createAudioEvent(event);
    session.updatedAt = timestamp;
    if (session.status === "created" && parsed.type === "session-started") {
      session.status = "active";
    }
    if (parsed.type === "error") {
      session.status = "failed";
      session.endedAt = timestamp;
    }
    this.dependencies.database.updateAudioSession(session);

    if (session.conversationId && (parsed.type === "input-transcript" || parsed.type === "output-transcript")) {
      this.dependencies.appendConversationEvent(session.conversationId, {
        source: parsed.source === "user" ? "audio" : parsed.source,
        type: "transcript",
        content: parsed.content,
        metadata: {
          audioSessionId: session.id,
          audioEventId: event.id,
          transcriptType: parsed.type
        }
      });
    }

    return this.getAudioSession(id);
  }

  public createAudioTranscription(id: string, input: Record<string, unknown>): AudioTranscriptionResult {
    const session = this.dependencies.database.getAudioSession(id);
    if (!session) {
      throw new Error(`Audio session not found: ${id}`);
    }

    const parsed = audioTranscriptionInputSchema.parse(input);
    if (!parsed.audioPath && !parsed.transcript) {
      throw new Error("Audio transcription requires audioPath or transcript.");
    }

    const provider = parsed.provider ?? session.provider;
    const model = session.model;
    const requested = this.appendAudioEvent(id, {
      type: "transcription-requested",
      source: "system",
      content: parsed.audioPath
        ? `Transcription requested for ${path.basename(parsed.audioPath)}.`
        : "Transcript imported without an audio file.",
      metadata: {
        ...parsed.metadata,
        audioPath: parsed.audioPath,
        provider,
        model,
        language: parsed.language,
        mode: "speech-to-text"
      }
    });
    const requestEvent = requested.events[requested.events.length - 1];

    if (!parsed.transcript) {
      return {
        session: requested.session,
        requestEvent,
        status: "pending",
        provider,
        model,
        audioPath: parsed.audioPath,
        language: parsed.language,
        message: "Transcription request recorded. Local Whisper execution is a later adapter."
      };
    }

    const withTranscript = this.appendAudioEvent(id, {
      type: "input-transcript",
      source: "user",
      content: parsed.transcript,
      metadata: {
        ...parsed.metadata,
        audioPath: parsed.audioPath,
        provider,
        model,
        language: parsed.language,
        requestEventId: requestEvent.id,
        mode: "speech-to-text"
      }
    });
    const transcriptEvent = withTranscript.events[withTranscript.events.length - 1];

    return {
      session: withTranscript.session,
      requestEvent,
      transcriptEvent,
      status: "recorded",
      provider,
      model,
      audioPath: parsed.audioPath,
      language: parsed.language,
      message: "Transcript recorded and linked to the audio session."
    };
  }

  public endAudioSession(id: string): AudioSessionDetails {
    const session = this.dependencies.database.getAudioSession(id);

    if (!session) {
      throw new Error(`Audio session not found: ${id}`);
    }

    const timestamp = nowIso();
    session.status = "ended";
    session.updatedAt = timestamp;
    session.endedAt = timestamp;
    this.dependencies.database.updateAudioSession(session);
    this.dependencies.database.createAudioEvent({
      id: makeId("aevt"),
      audioSessionId: id,
      type: "status",
      source: "system",
      content: "Audio session ended.",
      metadata: {},
      createdAt: timestamp
    });
    return this.getAudioSession(id);
  }
}
