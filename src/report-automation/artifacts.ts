import { RunRecord } from "../shared/types";
import { WorkspaceManager } from "../workspace";
import { reportAssemblyContractSchema } from "./contracts";
import {
  buildReportArtifactBundle,
  printReportHtmlToPdfWithDiagnostics,
  verifyReportArtifacts,
  type ReportArtifactVerification,
  type ReportData
} from "./render";
import type { ReportPublicData } from "./public-data";

export interface WrittenReportArtifacts {
  reportData: ReportData;
  publicData: ReportPublicData;
  verification: ReportArtifactVerification;
  paths: {
    reportDataPath: string;
    publicDataPath: string;
    htmlPath: string;
    pdfPath?: string;
    pdfTextPath?: string;
    summaryPath: string;
    verificationPath: string;
  };
}

export interface WriteReportArtifactsOptions {
  generatedAt?: string;
  includePdf?: boolean;
  pdfTimeoutMs?: number;
  templateFetchTimeoutMs?: number;
  maxTemplateBytes?: number;
  measurementPlan?: unknown;
}

export async function writeReportArtifacts(
  workspace: WorkspaceManager,
  run: RunRecord,
  assemblyInput: unknown,
  sectionInputs: unknown[],
  options: WriteReportArtifactsOptions = {}
): Promise<WrittenReportArtifacts> {
  const assembly = reportAssemblyContractSchema.parse(assemblyInput);
  const resolvedTemplate = await resolveReportTemplateHtml(workspace, run, assembly.profile.template, options);
  const bundle = buildReportArtifactBundle(assembly, sectionInputs, {
    generatedAt: options.generatedAt,
    templateHtml: resolvedTemplate?.html,
    templateBaseUrl: resolvedTemplate?.baseUrl,
    measurementPlan: options.measurementPlan
  });
  const preflightVerification = bundle.verification;
  const shouldPrintPdf = options.includePdf && preflightVerification.status === "passed";
  const printResult = shouldPrintPdf
    ? await printReportHtmlToPdfWithDiagnostics(bundle.html, { timeoutMs: options.pdfTimeoutMs })
    : undefined;
  const pdf = printResult?.pdf;
  const verification = shouldPrintPdf
    ? verifyReportArtifacts(bundle.reportData, bundle.html, {
      pdf,
      pdfText: printResult?.pdfText,
      imageLoadFailures: printResult?.imageLoadFailures,
      requirePdf: options.includePdf,
      measurementPlan: options.measurementPlan
    })
    : preflightVerification;
  const verificationPath = "report/verification.json";
  const publicDataPath = "report/public-report-data.json";
  const pdfTextPath = pdf ? "report/pdf-text.txt" : undefined;

  await workspace.writeArtifact(
    run,
    assembly.outputs.reportDataPath,
    `${JSON.stringify(bundle.reportData, null, 2)}\n`
  );
  await workspace.writeArtifact(
    run,
    publicDataPath,
    `${JSON.stringify(bundle.publicData, null, 2)}\n`
  );
  await workspace.writeArtifact(run, assembly.outputs.htmlPath, bundle.html);
  await workspace.writeArtifact(run, assembly.outputs.summaryPath, bundle.summaryMarkdown);
  await workspace.writeArtifact(run, verificationPath, `${JSON.stringify(verification, null, 2)}\n`);

  if (pdf) {
    await workspace.writeBinaryArtifact(run, assembly.outputs.pdfPath, pdf);
  }
  if (pdfTextPath && printResult) {
    await workspace.writeArtifact(run, pdfTextPath, `${printResult.pdfText.trimEnd()}\n`);
  }

  return {
    reportData: bundle.reportData,
    publicData: bundle.publicData,
    verification,
    paths: {
      reportDataPath: assembly.outputs.reportDataPath,
      publicDataPath,
      htmlPath: assembly.outputs.htmlPath,
      pdfPath: pdf ? assembly.outputs.pdfPath : undefined,
      pdfTextPath,
      summaryPath: assembly.outputs.summaryPath,
      verificationPath
    }
  };
}

async function resolveReportTemplateHtml(
  workspace: WorkspaceManager,
  run: RunRecord,
  template: { templateArtifact?: string; templateUrl?: string },
  options: WriteReportArtifactsOptions
): Promise<{ html: string; baseUrl?: string } | undefined> {
  if (template.templateArtifact) {
    const artifact = await workspace.readArtifact(run, template.templateArtifact).catch(() => undefined);
    if (artifact && artifact.trim().length > 0) {
      return { html: artifact };
    }
  }
  if (!template.templateUrl) {
    return undefined;
  }
  return {
    html: await fetchReportTemplateHtml(template.templateUrl, {
      timeoutMs: options.templateFetchTimeoutMs,
      maxBytes: options.maxTemplateBytes
    }),
    baseUrl: template.templateUrl
  };
}

async function fetchReportTemplateHtml(
  templateUrl: string,
  options: { timeoutMs?: number; maxBytes?: number } = {}
): Promise<string> {
  const url = new URL(templateUrl);
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error(`Unsupported report template URL protocol: ${url.protocol}`);
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`Report template URL returned ${response.status}.`);
    }
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType && !/text\/html|text\/plain|application\/octet-stream/i.test(contentType)) {
      throw new Error(`Report template URL returned unsupported content type: ${contentType}.`);
    }
    const text = await response.text();
    const maxBytes = options.maxBytes ?? 1_048_576;
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      throw new Error(`Report template URL exceeded ${maxBytes} bytes.`);
    }
    return text;
  } finally {
    clearTimeout(timeout);
  }
}
