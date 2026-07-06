import path from "node:path";

import { ReportAssemblyContract, reportAssemblyContractSchema } from "./contracts";

export interface ReportDeliveryDraft {
  schemaVersion: "report.delivery-draft.v1";
  mode: "local" | "gmail-draft";
  status: "draft";
  send: false;
  to: string[];
  cc: string[];
  subject: string;
  bodyText: string;
  attachments: Array<{
    path: string;
    filename: string;
    mimeType: string;
    required: boolean;
  }>;
  sourceOrderArtifact?: string;
  requestId: string;
  createdAt: string;
}

export interface GmailDraftPayload {
  userId: string;
  message: {
    raw: string;
  };
  attachmentPaths: string[];
  send: false;
}

export interface DeliveryVerification {
  status: "passed" | "failed";
  findings: string[];
  checks: Array<{
    name: string;
    status: "passed" | "failed";
    detail?: string;
  }>;
}

export function buildReportDeliveryDraft(input: {
  assembly: unknown;
  bodyText?: string;
  createdAt?: string;
  mode?: "local" | "gmail-draft";
}): ReportDeliveryDraft {
  const assembly = reportAssemblyContractSchema.parse(input.assembly);
  const subject = assembly.delivery.subject ?? `${assembly.profile.label} report for ${assembly.request.subject.name}`;
  return {
    schemaVersion: "report.delivery-draft.v1",
    mode: input.mode ?? (assembly.delivery.mode === "gmail-draft" ? "gmail-draft" : "local"),
    status: "draft",
    send: false,
    to: assembly.delivery.to,
    cc: assembly.delivery.cc,
    subject,
    bodyText: input.bodyText ?? defaultDeliveryBody(assembly),
    attachments: [
      {
        path: assembly.outputs.pdfPath,
        filename: path.basename(assembly.outputs.pdfPath),
        mimeType: "application/pdf",
        required: true
      }
    ],
    sourceOrderArtifact: assembly.request.sourceArtifact,
    requestId: assembly.request.requestId,
    createdAt: input.createdAt ?? new Date().toISOString()
  };
}

export function renderLocalDeliveryDraftArtifact(draft: ReportDeliveryDraft): string {
  return `${JSON.stringify(draft, null, 2)}\n`;
}

export function buildGmailDraftPayload(input: {
  draft: ReportDeliveryDraft;
  attachments: Array<{ path: string; content: Buffer; mimeType?: string; filename?: string }>;
  userId?: string;
  boundary?: string;
}): GmailDraftPayload {
  const mime = buildGmailDraftMime(input);
  return {
    userId: input.userId ?? "me",
    message: {
      raw: encodeBase64Url(mime)
    },
    attachmentPaths: input.attachments.map((attachment) => attachment.path),
    send: false
  };
}

export function buildGmailDraftMime(input: {
  draft: ReportDeliveryDraft;
  attachments: Array<{ path: string; content: Buffer; mimeType?: string; filename?: string }>;
  boundary?: string;
}): string {
  const boundary = input.boundary ?? "aegis-report-boundary";
  const headers = [
    ["To", input.draft.to.join(", ")],
    ...(input.draft.cc.length > 0 ? [["Cc", input.draft.cc.join(", ")]] : []),
    ["Subject", input.draft.subject],
    ["MIME-Version", "1.0"],
    ["Content-Type", `multipart/mixed; boundary="${boundary}"`]
  ];
  const parts = [
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    input.draft.bodyText,
    ...input.attachments.flatMap((attachment) => [
      `--${boundary}`,
      `Content-Type: ${attachment.mimeType ?? "application/octet-stream"}; name="${attachment.filename ?? path.basename(attachment.path)}"`,
      "Content-Transfer-Encoding: base64",
      `Content-Disposition: attachment; filename="${attachment.filename ?? path.basename(attachment.path)}"`,
      "",
      attachment.content.toString("base64")
    ]),
    `--${boundary}--`,
    ""
  ];
  return [
    ...headers.map(([key, value]) => `${key}: ${encodeMimeHeader(value)}`),
    "",
    ...parts
  ].join("\r\n");
}

export function verifyReportDeliveryDraft(input: {
  draft: ReportDeliveryDraft;
  artifactPaths: string[];
  artifactSizes?: Record<string, number>;
}): DeliveryVerification {
  const checks: DeliveryVerification["checks"] = [];
  const pdfAttachment = input.draft.attachments.find((attachment) => attachment.mimeType === "application/pdf");
  checks.push({
    name: "pdf-exists",
    status: pdfAttachment && input.artifactPaths.includes(pdfAttachment.path) && (input.artifactSizes?.[pdfAttachment.path] ?? 1) > 0 ? "passed" : "failed",
    detail: pdfAttachment ? pdfAttachment.path : "No PDF attachment was declared."
  });
  checks.push({
    name: "pdf-attached",
    status: pdfAttachment?.path === "final/report.pdf" || Boolean(pdfAttachment?.path.endsWith(".pdf")) ? "passed" : "failed",
    detail: pdfAttachment?.path
  });
  checks.push({
    name: "recipient",
    status: input.draft.to.length > 0 ? "passed" : "failed"
  });
  checks.push({
    name: "subject",
    status: input.draft.subject.trim().length > 0 ? "passed" : "failed"
  });
  checks.push({
    name: "body",
    status: input.draft.bodyText.trim().length > 0 ? "passed" : "failed"
  });
  checks.push({
    name: "source-order",
    status: input.draft.sourceOrderArtifact ? "passed" : "failed",
    detail: input.draft.sourceOrderArtifact
  });
  checks.push({
    name: "draft-only",
    status: input.draft.send === false && input.draft.status === "draft" ? "passed" : "failed",
    detail: "Delivery artifact must not send by default."
  });

  const findings = checks
    .filter((check) => check.status === "failed")
    .map((check) => `${check.name}: ${check.detail ?? "failed"}`);
  return {
    status: findings.length === 0 ? "passed" : "failed",
    checks,
    findings
  };
}

function defaultDeliveryBody(assembly: ReportAssemblyContract): string {
  return [
    `Attached is the ${assembly.profile.label} report for ${assembly.request.subject.name}.`,
    "",
    `Request ID: ${assembly.request.requestId}`,
    `Report PDF: ${assembly.outputs.pdfPath}`,
    assembly.request.sourceArtifact ? `Source order: ${assembly.request.sourceArtifact}` : undefined,
    "",
    "This draft was created for human review before delivery."
  ].filter((line) => line !== undefined).join("\n");
}

function encodeMimeHeader(value: string): string {
  return /[^\x20-\x7e]/.test(value) ? `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=` : value;
}

function encodeBase64Url(value: string): string {
  return Buffer.from(value, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
