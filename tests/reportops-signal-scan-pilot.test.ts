import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import zlib from "node:zlib";

import {
  buildReportOpsSignalScanPilot,
  printReportHtmlToPdf,
  type ReportProfileDefinition
} from "../src/report-automation";
import { checkDockerReadiness, planSandboxRun, runSandbox } from "../src/sandbox-runner";
import { acquireLocalZipSource } from "../src/source-intake";

const execFileAsync = promisify(execFile);
const fixtureDir = path.join(process.cwd(), "tests", "fixtures", "report-automation");
const nodeImage = "node:26-alpine";

test("ReportOps Signal Scan pilot produces report PDF and Gmail draft payload from fixtures", async (t) => {
  if (!(await dockerImageAvailable(nodeImage))) {
    t.diagnostic(`Skipping Signal Scan pilot because ${nodeImage} is not available locally or Docker is unavailable.`);
    return;
  }
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-reportops-pilot-"));
  const archivePath = path.join(baseDir, "source.zip");
  const sourceDir = path.join(baseDir, "source");
  const sandboxOutput = path.join(baseDir, "sandbox");
  const order = JSON.parse(await fs.readFile(path.join(fixtureDir, "reportops-order-signal-scan.json"), "utf8"));
  await fs.writeFile(archivePath, makeZip([
    {
      name: "package.json",
      data: JSON.stringify({ scripts: { build: "node scripts/build.js" } })
    },
    {
      name: "scripts/build.js",
      data: "const fs = require('fs'); fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/result.txt', 'ok\\n');\n"
    }
  ]));

  const source = await acquireLocalZipSource({ archivePath, destinationDir: sourceDir });
  const sandboxPlan = planSandboxRun({
    manifest: source.manifest,
    image: nodeImage,
    artifactPaths: ["dist"],
    commands: ["npm install --ignore-scripts --no-audit --fund=false", "npm run build"]
  });
  const sandbox = await runSandbox({
    sourceDir,
    outputDir: sandboxOutput,
    plan: sandboxPlan
  });
  assert.equal(sandbox.status, "completed");

  const profile = signalScanProfile();
  const preliminaryPilot = buildReportOpsSignalScanPilot({
    order,
    profile,
    sourceManifest: source.manifest,
    sandboxResult: sandbox,
    generatedAt: "2026-06-07T18:00:00.000Z",
    pdf: Buffer.from("%PDF-1.7\nplaceholder\n")
  });
  const pdf = await printReportHtmlToPdf(preliminaryPilot.report.html, { timeoutMs: 10000 });
  const pilot = buildReportOpsSignalScanPilot({
    order,
    profile,
    sourceManifest: source.manifest,
    sandboxResult: sandbox,
    generatedAt: "2026-06-07T18:00:00.000Z",
    pdf
  });

  assert.equal(pilot.status, "ready");
  assert.equal(pilot.report.reportData.status, "ready");
  assert.equal(pdf.subarray(0, 4).toString("utf8"), "%PDF");
  assert.equal(pilot.deliveryDraft.mode, "gmail-draft");
  assert.equal(pilot.gmailDraftPayload.send, false);
  assert.deepEqual(pilot.gmailDraftPayload.attachmentPaths, ["final/report.pdf"]);
  assert.ok(pilot.artifactPaths.includes("source/source-manifest.json"));
  assert.ok(pilot.artifactPaths.includes("final/report.pdf"));
});

function signalScanProfile(): ReportProfileDefinition {
  return {
    id: "reportops-signal-scan-v1",
    label: "ReportOps Signal Scan",
    template: {
      renderer: "html-to-pdf",
      templateId: "reportops-report-v1",
      brand: {
        name: "ReportOps",
        primaryColor: "#007a72"
      }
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
          inputArtifacts: ["source/source-manifest.json"]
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

async function dockerImageAvailable(image: string): Promise<boolean> {
  const readiness = await checkDockerReadiness();
  if (!readiness.ok) {
    return false;
  }
  try {
    await execFileAsync(readiness.command, ["image", "inspect", image], { timeout: 10000, maxBuffer: 128 * 1024 });
    return true;
  } catch {
    // A ready Docker daemon can fetch the pinned runtime image on demand.
  }
  try {
    await execFileAsync(readiness.command, ["pull", image], { timeout: 120000, maxBuffer: 1024 * 1024 });
    await execFileAsync(readiness.command, ["image", "inspect", image], { timeout: 10000, maxBuffer: 128 * 1024 });
    return true;
  } catch {
    return false;
  }
}

function makeZip(entries: Array<{ name: string; data: string }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const filename = Buffer.from(entry.name);
    const data = Buffer.from(entry.data);
    const compressed = zlib.deflateRawSync(data);
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt32LE(0, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(filename.length, 26);
    localHeader.writeUInt16LE(0, 28);
    localParts.push(localHeader, filename, compressed);
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(0x0314, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt32LE(0, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(filename.length, 28);
    centralHeader.writeUInt32LE((0o100644 * 0x10000) >>> 0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    centralParts.push(centralHeader, filename);
    offset += localHeader.length + filename.length + compressed.length;
  }
  const localData = Buffer.concat(localParts);
  const centralDirectory = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirectory.length, 12);
  eocd.writeUInt32LE(localData.length, 16);
  return Buffer.concat([localData, centralDirectory, eocd]);
}
