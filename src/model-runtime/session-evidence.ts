import { ModelTokenUsage } from "../shared/types";

export interface ModelGatewaySessionEvidence {
  providerSessionId?: string;
  hostSessionArtifactPath?: string;
  importedSessionArtifactRef?: string;
  usage?: ModelTokenUsage;
  completionReason?: string;
}

export function extractCodexSessionEvidence(output: string): ModelGatewaySessionEvidence | undefined {
  const evidence: ModelGatewaySessionEvidence = {};

  for (const line of output.split(/\r?\n/)) {
    const event = parseJsonLine(line);
    if (!event || typeof event !== "object") {
      continue;
    }

    evidence.providerSessionId ??= readSessionId(event);
    evidence.completionReason ??= readCompletionReason(event);
    evidence.usage ??= readUsage(event);
  }

  return hasSessionEvidence(evidence) ? evidence : undefined;
}

export function hasCodexLogicalCompletionEvent(output: string): boolean {
  for (const line of output.split(/\r?\n/)) {
    const event = parseJsonLine(line);
    const record = asRecord(event);
    if (!record) {
      continue;
    }

    const type = typeof record.type === "string" ? record.type : "";
    if (type === "turn.completed" || type === "response.completed" || type === "agent.completed") {
      return true;
    }
    if (readCompletionReason(record)) {
      return true;
    }
  }

  return false;
}

export function createCodexLogicalCompletionLineBuffer(): (chunk: string) => boolean {
  let bufferedLine = "";

  return (chunk: string): boolean => {
    const combined = bufferedLine + chunk;
    const lines = combined.split(/\r?\n/);
    bufferedLine = (lines.pop() ?? "").slice(-20000);

    return lines.some((line) => hasCodexLogicalCompletionEvent(line));
  };
}

function parseJsonLine(line: string): unknown {
  const trimmed = line.trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) {
    return undefined;
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    return undefined;
  }
}

function readSessionId(value: unknown): string | undefined {
  const record = asRecord(value);
  if (!record) {
    return undefined;
  }

  for (const key of ["session_id", "sessionId", "thread_id", "threadId", "conversation_id", "conversationId"]) {
    const candidate = record[key];
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      return candidate;
    }
  }

  for (const key of ["session", "thread", "conversation"]) {
    const nested = readSessionId(record[key]);
    if (nested) {
      return nested;
    }
  }

  return undefined;
}

function readCompletionReason(value: unknown): string | undefined {
  const record = asRecord(value);
  if (!record) {
    return undefined;
  }

  for (const key of ["completion_reason", "completionReason", "finish_reason", "finishReason", "stop_reason", "stopReason"]) {
    const candidate = record[key];
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      return candidate;
    }
  }

  for (const key of ["turn", "message", "response"]) {
    const nested = readCompletionReason(record[key]);
    if (nested) {
      return nested;
    }
  }

  return undefined;
}

function readUsage(value: unknown): ModelTokenUsage | undefined {
  const found = findUsageCandidate(value, 0);
  if (!found) {
    return undefined;
  }

  const usage = normalizeUsage(found);
  return hasUsage(usage) ? usage : undefined;
}

function findUsageCandidate(value: unknown, depth: number): Record<string, unknown> | undefined {
  if (depth > 5) {
    return undefined;
  }

  const record = asRecord(value);
  if (!record) {
    return undefined;
  }

  for (const key of ["usage", "token_usage", "tokenUsage", "tokens"]) {
    const nested = asRecord(record[key]);
    if (nested && hasUsage(normalizeUsage(nested))) {
      return nested;
    }
  }

  if (hasUsage(normalizeUsage(record))) {
    return record;
  }

  for (const item of Object.values(record)) {
    if (Array.isArray(item)) {
      for (const entry of item) {
        const nested = findUsageCandidate(entry, depth + 1);
        if (nested) {
          return nested;
        }
      }
    } else {
      const nested = findUsageCandidate(item, depth + 1);
      if (nested) {
        return nested;
      }
    }
  }

  return undefined;
}

function normalizeUsage(record: Record<string, unknown>): ModelTokenUsage {
  const inputTokens = readTokenCount(record, ["input_tokens", "inputTokens", "prompt_tokens", "promptTokens", "prompt_eval_count", "promptEvalCount"]);
  const outputTokens = readTokenCount(record, ["output_tokens", "outputTokens", "completion_tokens", "completionTokens", "eval_count", "evalCount"]);
  const cachedInputTokens = readTokenCount(record, [
    "cached_input_tokens",
    "cachedInputTokens",
    "cache_read_input_tokens",
    "cacheReadInputTokens"
  ]);
  const explicitTotal = readTokenCount(record, ["total_tokens", "totalTokens"]);
  const totalTokens = explicitTotal ?? (inputTokens !== undefined && outputTokens !== undefined ? inputTokens + outputTokens : undefined);

  return {
    inputTokens,
    outputTokens,
    cachedInputTokens,
    totalTokens
  };
}

function readTokenCount(record: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
      return Math.trunc(value);
    }
  }

  return undefined;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function hasUsage(value: ModelTokenUsage): boolean {
  return Object.values(value).some((item) => typeof item === "number");
}

function hasSessionEvidence(value: ModelGatewaySessionEvidence): boolean {
  return Boolean(
    value.providerSessionId ||
      value.hostSessionArtifactPath ||
      value.importedSessionArtifactRef ||
      value.completionReason ||
      value.usage
  );
}
