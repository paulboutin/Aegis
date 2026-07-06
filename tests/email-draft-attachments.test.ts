import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import {
  buildGmailDraftMime,
  buildGmailDraftPayload,
  buildReportDeliveryDraft,
  renderLocalDeliveryDraftArtifact,
  verifyReportDeliveryDraft
} from "../src/report-automation";

const fixtureDir = path.join(process.cwd(), "tests", "fixtures", "report-automation");

async function readFixture(name: string): Promise<unknown> {
  return JSON.parse(await fs.readFile(path.join(fixtureDir, name), "utf8"));
}

test("completed report creates a reviewable local draft artifact with PDF attached", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const draft = buildReportDeliveryDraft({
    assembly,
    createdAt: "2026-06-07T18:00:00.000Z",
    mode: "local"
  });
  const artifact = renderLocalDeliveryDraftArtifact(draft);
  const verification = verifyReportDeliveryDraft({
    draft,
    artifactPaths: ["orders/REPORTOPS-2026-0001/order.json", "final/report.pdf"],
    artifactSizes: {
      "final/report.pdf": 2048
    }
  });

  assert.equal(draft.status, "draft");
  assert.equal(draft.send, false);
  assert.deepEqual(draft.to, ["jordan@example.com"]);
  assert.equal(draft.attachments[0]?.path, "final/report.pdf");
  assert.match(artifact, /"status": "draft"/);
  assert.equal(verification.status, "passed");
});

test("Gmail draft payload includes report PDF attachment and remains draft-only", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const draft = buildReportDeliveryDraft({
    assembly,
    createdAt: "2026-06-07T18:00:00.000Z",
    mode: "gmail-draft"
  });
  const pdf = Buffer.from("%PDF-1.7\nreport\n%%EOF\n", "utf8");
  const mime = buildGmailDraftMime({
    draft,
    boundary: "test-boundary",
    attachments: [
      {
        path: "final/report.pdf",
        filename: "report.pdf",
        mimeType: "application/pdf",
        content: pdf
      }
    ]
  });
  const payload = buildGmailDraftPayload({
    draft,
    boundary: "test-boundary",
    userId: "me",
    attachments: [
      {
        path: "final/report.pdf",
        filename: "report.pdf",
        mimeType: "application/pdf",
        content: pdf
      }
    ]
  });

  assert.equal(payload.userId, "me");
  assert.equal(payload.send, false);
  assert.deepEqual(payload.attachmentPaths, ["final/report.pdf"]);
  assert.match(mime, /Content-Type: multipart\/mixed; boundary="test-boundary"/);
  assert.match(mime, /Content-Type: application\/pdf; name="report.pdf"/);
  assert.match(mime, /Content-Disposition: attachment; filename="report.pdf"/);
  assert.equal(Buffer.from(payload.message.raw.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"), mime);
});

test("delivery verifier fails when required delivery fields or PDF are missing", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const draft = {
    ...buildReportDeliveryDraft({
      assembly,
      createdAt: "2026-06-07T18:00:00.000Z"
    }),
    to: [],
    subject: "",
    bodyText: "",
    sourceOrderArtifact: undefined
  };

  const verification = verifyReportDeliveryDraft({
    draft,
    artifactPaths: [],
    artifactSizes: {}
  });

  assert.equal(verification.status, "failed");
  assert.match(verification.findings.join("\n"), /pdf-exists/);
  assert.match(verification.findings.join("\n"), /recipient/);
  assert.match(verification.findings.join("\n"), /subject/);
  assert.match(verification.findings.join("\n"), /body/);
  assert.match(verification.findings.join("\n"), /source-order/);
});
