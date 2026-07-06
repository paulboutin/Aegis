import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import {
  extractJsonFromEmailAttachment,
  extractJsonFromEmailBody,
  extractJsonFromEmailMessage,
  processReportOrderEmail,
  writeReportEmailIntakeArtifacts,
  type QueueReportRunInput,
  type ReportProfileDefinition
} from "../src/report-automation";

const fixtureDir = path.join(process.cwd(), "tests", "fixtures", "report-automation");

async function readFixture(name: string): Promise<unknown> {
  return JSON.parse(await fs.readFile(path.join(fixtureDir, name), "utf8"));
}

test("email JSON extractor handles raw and fenced JSON bodies", () => {
  assert.deepEqual(extractJsonFromEmailBody("{\"ok\":true}"), { ok: true });
  assert.deepEqual(extractJsonFromEmailBody("Please process:\n```json\n{\"ok\":true}\n```"), { ok: true });
  assert.throws(() => extractJsonFromEmailBody("not json"), /could not be parsed/);
});

test("email JSON extractor handles JSON attachments", () => {
  assert.deepEqual(
    extractJsonFromEmailAttachment({
      filename: "order.json",
      mimeType: "application/json",
      content: "{\"ok\":true}"
    }),
    { ok: true }
  );
  assert.deepEqual(
    extractJsonFromEmailMessage({
      messageId: "gmail-msg-attachment",
      body: "Order attached.",
      attachments: [
        {
          filename: "notes.txt",
          mimeType: "text/plain",
          content: "ignore me"
        },
        {
          filename: "order.json",
          attachmentId: "att-1",
          mimeType: "application/json",
          encoding: "base64",
          content: Buffer.from("{\"ok\":true}", "utf8").toString("base64")
        }
      ]
    }),
    {
      payload: { ok: true },
      source: {
        kind: "attachment",
        filename: "order.json",
        attachmentId: "att-1"
      }
    }
  );
  assert.throws(
    () => extractJsonFromEmailAttachment({ filename: "order.txt", mimeType: "text/plain", content: "{}" }),
    /not a JSON candidate/
  );
});

test("valid report order email queues one report run and stores email/order artifacts", async () => {
  const order = await readFixture("reportops-order-signal-scan.json");
  const queuedInputs: QueueReportRunInput[] = [];
  const result = await processReportOrderEmail({
    message: {
      messageId: "gmail-msg-1",
      threadId: "gmail-thread-1",
      from: "orders@reportops.example",
      subject: "New ReportOps order",
      receivedAt: "2026-06-07T17:02:00.000Z",
      body: `\`\`\`json\n${JSON.stringify(order)}\n\`\`\``
    },
    profiles: [signalScanProfile()],
    processedOrderIds: [],
    queueRun: async (input) => {
      queuedInputs.push(input);
      return { runId: "run_report_1" };
    }
  });
  const written = new Map<string, string>();
  await writeReportEmailIntakeArtifacts(result.artifactWrites, async (artifactPath, content) => {
    written.set(artifactPath, content);
  });

  assert.equal(result.status, "queued");
  assert.equal(result.markProcessed, true);
  assert.equal(queuedInputs.length, 1);
  assert.equal(queuedInputs[0]?.orderId, "REPORTOPS-2026-0001");
  assert.equal(queuedInputs[0]?.assembly.profile.id, "reportops-signal-scan-v1");
  assert.ok(written.has("orders/REPORTOPS-2026-0001/email.json"));
  assert.ok(written.has("orders/REPORTOPS-2026-0001/order.json"));
  assert.ok(written.has("orders/REPORTOPS-2026-0001/queue-receipt.json"));
});

test("valid report order email can read order JSON from an attachment", async () => {
  const order = await readFixture("reportops-order-signal-scan.json");
  const queuedInputs: QueueReportRunInput[] = [];
  const result = await processReportOrderEmail({
    message: {
      messageId: "gmail-msg-attachment-order",
      threadId: "gmail-thread-attachment-order",
      from: "orders@reportops.example",
      subject: "New ReportOps order attached",
      receivedAt: "2026-06-07T17:03:00.000Z",
      body: "Order JSON attached.",
      attachments: [
        {
          filename: "reportops-order.json",
          mimeType: "application/json",
          attachmentId: "gmail-att-1",
          content: JSON.stringify(order)
        }
      ]
    },
    profiles: [signalScanProfile()],
    processedOrderIds: [],
    queueRun: async (input) => {
      queuedInputs.push(input);
      return { runId: "run_report_attachment" };
    }
  });
  const written = new Map<string, string>();
  await writeReportEmailIntakeArtifacts(result.artifactWrites, async (artifactPath, content) => {
    written.set(artifactPath, content);
  });

  assert.equal(result.status, "queued");
  assert.equal(queuedInputs[0]?.orderId, "REPORTOPS-2026-0001");
  const emailArtifact = JSON.parse(written.get("orders/REPORTOPS-2026-0001/email.json") ?? "{}");
  assert.deepEqual(emailArtifact.jsonSource, {
    kind: "attachment",
    filename: "reportops-order.json",
    attachmentId: "gmail-att-1"
  });
  assert.deepEqual(emailArtifact.attachments, [
    {
      filename: "reportops-order.json",
      mimeType: "application/json",
      attachmentId: "gmail-att-1",
      sizeBytes: Buffer.byteLength(JSON.stringify(order), "utf8")
    }
  ]);
});

test("duplicate report order email does not queue another run", async () => {
  const order = await readFixture("reportops-order-signal-scan.json");
  let queueCount = 0;
  const result = await processReportOrderEmail({
    message: {
      messageId: "gmail-msg-duplicate",
      body: JSON.stringify(order)
    },
    profiles: [signalScanProfile()],
    processedOrderIds: ["REPORTOPS-2026-0001"],
    queueRun: async () => {
      queueCount += 1;
      return { runId: "should-not-queue" };
    }
  });

  assert.equal(result.status, "duplicate");
  assert.equal(result.markProcessed, true);
  assert.equal(queueCount, 0);
  assert.equal(result.artifactWrites.some((artifact) => artifact.path === "orders/REPORTOPS-2026-0001/order.json"), true);
});

test("invalid report order email creates failure artifact and notification", async () => {
  let queueCount = 0;
  const result = await processReportOrderEmail({
    message: {
      messageId: "gmail msg invalid",
      subject: "Bad order",
      body: JSON.stringify({ orderId: "REPORTOPS-bad" })
    },
    profiles: [signalScanProfile()],
    processedOrderIds: [],
    queueRun: async () => {
      queueCount += 1;
      return { runId: "should-not-queue" };
    }
  });

  assert.equal(result.status, "failed");
  assert.equal(result.markProcessed, false);
  assert.equal(queueCount, 0);
  assert.match(result.reason, /review\.reportProfile/);
  assert.equal(result.notification.title, "Report order email could not be processed");
  assert.equal(result.artifactWrites[0]?.path, "orders/failed/gmail_msg_invalid.json");
});

function signalScanProfile(): ReportProfileDefinition {
  return {
    id: "reportops-signal-scan-v1",
    label: "ReportOps Signal Scan",
    template: {
      renderer: "html-to-pdf",
      templateId: "reportops-report-v1"
    },
    sections: [
      {
        id: "security-pentest-lite",
        title: "Security Pentest Lite",
        required: true,
        dependsOn: [],
        producer: {
          mode: "workflow-run",
          workflowTemplateId: "security-pentest-lite",
          inputArtifacts: []
        },
        outputContract: {
          sectionJsonPath: "final/report-section.json",
          sectionMarkdownPath: "final/report-section.md"
        }
      }
    ],
    delivery: {
      mode: "gmail-draft"
    }
  };
}
