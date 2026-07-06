import {
  appendAudioEventInputSchema,
  audioSessionDetailsSchema,
  audioSessionSchema,
  audioTranscriptionInputSchema,
  audioTranscriptionResultSchema,
  createAudioSessionInputSchema
} from "../../shared/contracts";
import { contractJson, readBody } from "../server-helpers";
import { ApiRouteContext } from "./types";

export async function handleAudioSessionRoutes(context: ApiRouteContext): Promise<boolean> {
  const { method, request, response, segments, service, validateContracts } = context;

  if (method === "GET" && segments.length === 1 && segments[0] === "audio-sessions") {
    contractJson(
      response,
      200,
      service.listAudioSessions(),
      audioSessionSchema.array(),
      "GET /audio-sessions",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 1 && segments[0] === "audio-sessions") {
    const body = createAudioSessionInputSchema.parse(await readBody(request));
    contractJson(
      response,
      201,
      service.createAudioSession(body),
      audioSessionDetailsSchema,
      "POST /audio-sessions",
      validateContracts
    );
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "audio-sessions") {
    contractJson(
      response,
      200,
      service.getAudioSession(segments[1]),
      audioSessionDetailsSchema,
      "GET /audio-sessions/:id",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "audio-sessions" && segments[2] === "events") {
    const body = appendAudioEventInputSchema.parse(await readBody(request));
    contractJson(
      response,
      201,
      service.appendAudioEvent(segments[1], body),
      audioSessionDetailsSchema,
      "POST /audio-sessions/:id/events",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "audio-sessions" && segments[2] === "transcriptions") {
    const body = audioTranscriptionInputSchema.parse(await readBody(request));
    contractJson(
      response,
      201,
      service.createAudioTranscription(segments[1], body),
      audioTranscriptionResultSchema,
      "POST /audio-sessions/:id/transcriptions",
      validateContracts
    );
    return true;
  }

  if (method === "POST" && segments.length === 3 && segments[0] === "audio-sessions" && segments[2] === "end") {
    contractJson(
      response,
      200,
      service.endAudioSession(segments[1]),
      audioSessionDetailsSchema,
      "POST /audio-sessions/:id/end",
      validateContracts
    );
    return true;
  }

  return false;
}
