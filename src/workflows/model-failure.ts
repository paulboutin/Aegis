const MAX_MODEL_FAILURE_SUMMARY_CHARS = 500;

const PROVIDER_UNAVAILABLE_PATTERNS = [
  /\bselected model is at capacity\b/i,
  /\btry a different model\b/i,
  /\bmodel is overloaded\b/i,
  /\btemporarily unavailable\b/i,
  /\brate limit(?:ed)?\b/i,
  /\bhttp\s*429\b/i,
  /\bquota exceeded\b/i
];

export function isProviderAvailabilityFailure(message: string | undefined): boolean {
  if (!message) {
    return false;
  }
  return PROVIDER_UNAVAILABLE_PATTERNS.some((pattern) => pattern.test(message));
}

export function summarizeModelFailure(message: string | undefined): string {
  if (!message) {
    return "model call failed";
  }
  const cleaned = stripAnsi(message).replace(/\r/g, "\n");
  const directCapacity = cleaned.match(/Selected model is at capacity\. Please try a different model\./i)?.[0];
  if (directCapacity) {
    return directCapacity;
  }
  const jsonMessage = extractJsonModelFailureMessage(cleaned);
  if (jsonMessage) {
    return truncateFailureSummary(jsonMessage);
  }
  const informativeLine = cleaned
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith("+") && !line.startsWith("-"));
  return truncateFailureSummary(informativeLine ?? "model call failed");
}

export function formatProviderAvailabilityFailure(message: string | undefined): string {
  return `model-provider-unavailable: ${summarizeModelFailure(message)}`;
}

function extractJsonModelFailureMessage(message: string): string | undefined {
  for (const line of message.split("\n").reverse()) {
    const start = line.indexOf("{");
    if (start < 0) {
      continue;
    }
    try {
      const parsed = JSON.parse(line.slice(start)) as unknown;
      const extracted = extractMessageFromJsonValue(parsed);
      if (extracted) {
        return extracted;
      }
    } catch {
      continue;
    }
  }
  return undefined;
}

function extractMessageFromJsonValue(value: unknown): string | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.message === "string" && record.message.trim()) {
    return record.message.trim();
  }
  if (typeof record.error === "object" && record.error !== null) {
    const nested = record.error as Record<string, unknown>;
    if (typeof nested.message === "string" && nested.message.trim()) {
      return nested.message.trim();
    }
  }
  return undefined;
}

function truncateFailureSummary(message: string): string {
  const normalized = message.replace(/\s+/g, " ").trim();
  if (normalized.length <= MAX_MODEL_FAILURE_SUMMARY_CHARS) {
    return normalized;
  }
  return `${normalized.slice(0, MAX_MODEL_FAILURE_SUMMARY_CHARS - 3)}...`;
}

function stripAnsi(message: string): string {
  return message.replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, "");
}
