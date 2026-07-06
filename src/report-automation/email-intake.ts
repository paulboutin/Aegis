import { ReportAssemblyContract } from "./contracts";
import { ReportProfileDefinition, resolveReportProfile } from "./orchestration";

export interface ReportEmailMessage {
  messageId: string;
  threadId?: string;
  from?: string;
  subject?: string;
  receivedAt?: string;
  body: string;
  attachments?: ReportEmailAttachment[];
}

export interface ReportEmailAttachment {
  filename: string;
  mimeType?: string;
  attachmentId?: string;
  sizeBytes?: number;
  encoding?: "utf8" | "base64";
  content: string | Buffer;
}

export interface ReportEmailJsonExtraction {
  payload: unknown;
  source: {
    kind: "body" | "attachment";
    filename?: string;
    attachmentId?: string;
  };
}

export interface ReportEmailIntakeQueued {
  status: "queued";
  orderId: string;
  runId: string;
  assembly: ReportAssemblyContract;
  artifactWrites: ReportEmailIntakeArtifact[];
  markProcessed: true;
}

export interface ReportEmailIntakeDuplicate {
  status: "duplicate";
  orderId: string;
  artifactWrites: ReportEmailIntakeArtifact[];
  markProcessed: true;
}

export interface ReportEmailIntakeFailed {
  status: "failed";
  reason: string;
  artifactWrites: ReportEmailIntakeArtifact[];
  notification: {
    severity: "warning";
    title: string;
    summary: string;
  };
  markProcessed: false;
}

export type ReportEmailIntakeResult = ReportEmailIntakeQueued | ReportEmailIntakeDuplicate | ReportEmailIntakeFailed;

export interface ReportEmailIntakeArtifact {
  path: string;
  content: string;
}

export interface QueueReportRunInput {
  orderId: string;
  messageId: string;
  assembly: ReportAssemblyContract;
  order: Record<string, unknown>;
}

export function extractJsonFromEmailBody(body: string): unknown {
  const fenced = body.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1] ?? body;
  const trimmed = candidate.trim();
  if (trimmed.length === 0) {
    throw new Error("Email body did not contain JSON.");
  }
  try {
    return JSON.parse(trimmed);
  } catch (error) {
    throw new Error(`Email body JSON could not be parsed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function extractJsonFromEmailAttachment(attachment: ReportEmailAttachment): unknown {
  if (!isJsonAttachment(attachment)) {
    throw new Error(`Email attachment is not a JSON candidate: ${attachment.filename}.`);
  }
  const content = attachmentContentText(attachment);
  const trimmed = content.trim();
  if (trimmed.length === 0) {
    throw new Error(`Email attachment JSON was empty: ${attachment.filename}.`);
  }
  try {
    return JSON.parse(trimmed);
  } catch (error) {
    throw new Error(`Email attachment JSON could not be parsed (${attachment.filename}): ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function extractJsonFromEmailMessage(message: ReportEmailMessage): ReportEmailJsonExtraction {
  const bodyError = parseError(() => extractJsonFromEmailBody(message.body));
  if (!bodyError.failed) {
    return {
      payload: bodyError.value,
      source: { kind: "body" }
    };
  }

  const attachmentErrors: string[] = [];
  for (const attachment of message.attachments ?? []) {
    if (!isJsonAttachment(attachment)) {
      continue;
    }
    const parsed = parseError(() => extractJsonFromEmailAttachment(attachment));
    if (!parsed.failed) {
      return {
        payload: parsed.value,
        source: {
          kind: "attachment",
          filename: attachment.filename,
          attachmentId: attachment.attachmentId
        }
      };
    }
    attachmentErrors.push(parsed.error.message);
  }

  const details = attachmentErrors.length > 0
    ? `${bodyError.error.message}; ${attachmentErrors.join("; ")}`
    : bodyError.error.message;
  throw new Error(details);
}

export async function processReportOrderEmail(input: {
  message: ReportEmailMessage;
  profiles: ReportProfileDefinition[];
  processedOrderIds: Set<string> | string[];
  queueRun: (input: QueueReportRunInput) => Promise<{ runId: string }>;
}): Promise<ReportEmailIntakeResult> {
  const processedOrderIds = input.processedOrderIds instanceof Set
    ? input.processedOrderIds
    : new Set(input.processedOrderIds);

  try {
    const extracted = extractJsonFromEmailMessage(input.message);
    const order = validateReportOrder(extracted.payload);
    const orderId = order.orderId;
    const artifactBase = `orders/${orderId}`;
    const artifactWrites = [
      jsonArtifact(`${artifactBase}/email.json`, {
        messageId: input.message.messageId,
        threadId: input.message.threadId,
        from: input.message.from,
        subject: input.message.subject,
        receivedAt: input.message.receivedAt,
        body: input.message.body,
        jsonSource: extracted.source,
        attachments: (input.message.attachments ?? []).map((attachment) => ({
          filename: attachment.filename,
          mimeType: attachment.mimeType,
          attachmentId: attachment.attachmentId,
          sizeBytes: attachment.sizeBytes ?? attachmentContentBytes(attachment)
        }))
      }),
      jsonArtifact(`${artifactBase}/order.json`, order)
    ];

    if (processedOrderIds.has(orderId)) {
      return {
        status: "duplicate",
        orderId,
        artifactWrites,
        markProcessed: true
      };
    }

    const assembly = resolveReportProfile({ order, profiles: input.profiles });
    const queued = await input.queueRun({
      orderId,
      messageId: input.message.messageId,
      assembly,
      order
    });

    return {
      status: "queued",
      orderId,
      runId: queued.runId,
      assembly,
      artifactWrites: [
        ...artifactWrites,
        jsonArtifact(`${artifactBase}/queue-receipt.json`, {
          orderId,
          messageId: input.message.messageId,
          runId: queued.runId,
          reportProfile: assembly.profile.id
        })
      ],
      markProcessed: true
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const failurePath = `orders/failed/${safeArtifactSegment(input.message.messageId)}.json`;
    return {
      status: "failed",
      reason,
      artifactWrites: [
        jsonArtifact(failurePath, {
          messageId: input.message.messageId,
          subject: input.message.subject,
          reason
        })
      ],
      notification: {
        severity: "warning",
        title: "Report order email could not be processed",
        summary: reason
      },
      markProcessed: false
    };
  }
}

export function writeReportEmailIntakeArtifacts(
  artifacts: ReportEmailIntakeArtifact[],
  writeArtifact: (path: string, content: string) => void | Promise<void>
): Promise<void> {
  return artifacts.reduce<Promise<void>>(async (previous, artifact) => {
    await previous;
    await writeArtifact(artifact.path, artifact.content);
  }, Promise.resolve());
}

function validateReportOrder(input: unknown): Record<string, unknown> & { orderId: string } {
  if (!isRecord(input)) {
    throw new Error("Report order payload must be a JSON object.");
  }
  if (typeof input.orderId !== "string" || input.orderId.length === 0) {
    throw new Error("Report order payload is missing orderId.");
  }
  if (!isRecord(input.review) || typeof input.review.reportProfile !== "string" || input.review.reportProfile.length === 0) {
    throw new Error("Report order payload is missing review.reportProfile.");
  }
  return input as Record<string, unknown> & { orderId: string };
}

function jsonArtifact(path: string, value: unknown): ReportEmailIntakeArtifact {
  return {
    path,
    content: `${JSON.stringify(value, null, 2)}\n`
  };
}

function isJsonAttachment(attachment: ReportEmailAttachment): boolean {
  return /\.json$/i.test(attachment.filename) || /^(application|text)\/json\b/i.test(attachment.mimeType ?? "");
}

function attachmentContentText(attachment: ReportEmailAttachment): string {
  if (Buffer.isBuffer(attachment.content)) {
    return attachment.content.toString("utf8");
  }
  if (attachment.encoding === "base64") {
    return Buffer.from(attachment.content, "base64").toString("utf8");
  }
  return attachment.content;
}

function attachmentContentBytes(attachment: ReportEmailAttachment): number {
  if (typeof attachment.sizeBytes === "number") {
    return attachment.sizeBytes;
  }
  if (Buffer.isBuffer(attachment.content)) {
    return attachment.content.length;
  }
  if (attachment.encoding === "base64") {
    return Buffer.from(attachment.content, "base64").length;
  }
  return Buffer.byteLength(attachment.content, "utf8");
}

function parseError<T>(fn: () => T): { failed: false; value: T } | { failed: true; error: Error } {
  try {
    return { failed: false, value: fn() };
  } catch (error) {
    return { failed: true, error: error instanceof Error ? error : new Error(String(error)) };
  }
}

function safeArtifactSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9_.-]+/g, "_").slice(0, 80) || "message";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
