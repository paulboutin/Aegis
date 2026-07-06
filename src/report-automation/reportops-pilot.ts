import {
  buildGmailDraftPayload,
  buildPentestLiteReportSection,
  buildReportArtifactBundle,
  buildReportDeliveryDraft,
  ReportProfileDefinition,
  resolveReportProfile,
  verifyReportDeliveryDraft,
  type ReportArtifactBundle,
  type ReportDeliveryDraft
} from "./index";
import { SourceManifest } from "../source-intake";
import { SandboxRunResult } from "../sandbox-runner";

export interface ReportOpsSignalScanPilotResult {
  schemaVersion: "reportops.signal-scan-pilot.v1";
  status: "ready" | "blocked";
  report: ReportArtifactBundle;
  deliveryDraft: ReportDeliveryDraft;
  gmailDraftPayload: ReturnType<typeof buildGmailDraftPayload>;
  artifactPaths: string[];
}

export function buildReportOpsSignalScanPilot(input: {
  order: unknown;
  profile: ReportProfileDefinition;
  sourceManifest: SourceManifest;
  sandboxResult: SandboxRunResult;
  generatedAt?: string;
  pdf: Buffer;
}): ReportOpsSignalScanPilotResult {
  const assembly = resolveReportProfile({ order: input.order, profiles: [input.profile] });
  const section = buildPentestLiteReportSection(
    {
      id: input.sandboxResult.resultPath,
      workflowTemplateId: "security-pentest-lite",
      goal: `Signal Scan source files: ${input.sourceManifest.fileCount}; sandbox status: ${input.sandboxResult.status}.`
    },
    [],
    [
      {
        path: "source/source-manifest.json",
        kind: "source-manifest",
        description: "Source manifest produced during intake."
      },
      {
        path: input.sandboxResult.resultPath,
        kind: "sandbox-result",
        description: "Docker sandbox build/test result."
      }
    ],
    {
      sectionId: assembly.sections[0]?.id ?? "security-pentest-lite",
      title: assembly.sections[0]?.title ?? "Security Pentest Lite"
    }
  );
  const report = buildReportArtifactBundle(assembly, [section], {
    generatedAt: input.generatedAt
  });
  const deliveryDraft = buildReportDeliveryDraft({
    assembly,
    createdAt: input.generatedAt,
    mode: "gmail-draft"
  });
  const artifactPaths = [
    "source/source-manifest.json",
    input.sandboxResult.resultPath,
    assembly.outputs.reportDataPath,
    assembly.outputs.htmlPath,
    assembly.outputs.pdfPath,
    assembly.outputs.summaryPath,
    "delivery/draft.json"
  ];
  const verification = verifyReportDeliveryDraft({
    draft: deliveryDraft,
    artifactPaths,
    artifactSizes: {
      [assembly.outputs.pdfPath]: input.pdf.length
    }
  });
  const gmailDraftPayload = buildGmailDraftPayload({
    draft: deliveryDraft,
    attachments: [
      {
        path: assembly.outputs.pdfPath,
        filename: "report.pdf",
        mimeType: "application/pdf",
        content: input.pdf
      }
    ]
  });

  return {
    schemaVersion: "reportops.signal-scan-pilot.v1",
    status: report.verification.status === "passed" && verification.status === "passed" ? "ready" : "blocked",
    report,
    deliveryDraft,
    gmailDraftPayload,
    artifactPaths
  };
}
