import { ReportAssemblyContract, ReportSection, reportAssemblyContractSchema, reportSectionSchema } from "./contracts";
import {
  buildReportPublicData,
  containsInternalReportLanguage,
  containsPublicMarkdownSyntax,
  type PublicReportFinding,
  type PublicReportWorksheetSection,
  type ReportPublicData
} from "./public-data";
import { extractPdfTextFromBuffer } from "./pdf-text";

type ReportSectionResult = NonNullable<ReportSection["result"]>;

export interface ReportRenderedSection {
  id: string;
  title: string;
  required: boolean;
  status: ReportSection["status"] | "missing";
  result: ReportSectionResult;
  summary: string;
  narrative?: string;
  customerNarrative?: string;
  customerNarrativeParagraphs?: string[];
  findings: ReportSection["findings"];
  evidence: ReportSection["evidence"];
  scores: ReportSection["scores"];
  checklist: ReportSection["checklist"];
  metadata?: ReportSection["metadata"];
}

export interface ReportData {
  schemaVersion: "report.data.v1";
  requestId: string;
  sourceSystem: string;
  profileId: string;
  profileLabel: string;
  subjectName: string;
  generatedAt: string;
  template: ReportAssemblyContract["profile"]["template"];
  sections: ReportRenderedSection[];
  findings: ReportSection["findings"];
  findingDedupe: {
    originalCount: number;
    dedupedCount: number;
    duplicateCount: number;
  };
  scores: ReportSection["scores"];
  status: "ready" | "blocked";
  missingRequiredSections: string[];
  incompleteRequiredSections: string[];
  measurementPlan?: unknown;
}

export interface ReportArtifactBundle {
  reportData: ReportData;
  publicData: ReportPublicData;
  html: string;
  summaryMarkdown: string;
  verification: ReportArtifactVerification;
}

export interface ReportArtifactVerification {
  status: "passed" | "failed";
  checks: ReportArtifactVerificationCheck[];
  findings: string[];
}

export interface ReportArtifactVerificationCheck {
  name: string;
  status: "passed" | "failed";
  detail?: string;
}

export interface ReportImageLoadFailure {
  src: string;
  alt?: string;
  currentSrc?: string;
}

export interface ReportPdfPrintResult {
  pdf: Buffer;
  pdfText: string;
  imageLoadFailures: ReportImageLoadFailure[];
}

export interface ReportRenderOptions {
  generatedAt?: string;
  templateHtml?: string;
  templateBaseUrl?: string;
  measurementPlan?: unknown;
}

const printedReportPdfDiagnostics = new WeakMap<Buffer, ReportPdfPrintResult & { renderedText?: string }>();

export function buildReportData(
  assemblyInput: unknown,
  sectionInputs: unknown[],
  options: { generatedAt?: string; measurementPlan?: unknown } = {}
): ReportData {
  const assembly = reportAssemblyContractSchema.parse(assemblyInput);
  const sectionsById = new Map<string, ReportSection>();
  for (const sectionInput of sectionInputs) {
    const section = reportSectionSchema.parse(sectionInput);
    sectionsById.set(section.sectionId, section);
  }

  const renderedSections: ReportRenderedSection[] = assembly.sections.map((sectionRequest) => {
    const section = sectionsById.get(sectionRequest.id);
    if (!section) {
      return {
        id: sectionRequest.id,
        title: sectionRequest.title,
        required: sectionRequest.required,
        status: "missing",
        result: "not_applicable",
        summary: "This section did not produce a report artifact.",
        findings: [],
        evidence: [],
        scores: [],
        checklist: []
      };
    }
    return {
      id: section.sectionId,
      title: section.title,
      required: sectionRequest.required,
      status: section.status,
      result: resolveSectionResult(section),
      summary: section.summary,
      narrative: section.narrative,
      customerNarrative: section.customerNarrative,
      customerNarrativeParagraphs: section.customerNarrativeParagraphs,
      findings: section.findings,
      evidence: section.evidence,
      scores: section.scores,
      checklist: section.checklist,
      metadata: section.metadata
    };
  });
  const missingRequiredSections = renderedSections
    .filter((section) => section.required && section.status === "missing")
    .map((section) => section.id);
  const incompleteRequiredSections = renderedSections
    .filter((section) => section.required && section.status !== "missing" && section.status !== "completed")
    .map((section) => section.id);
  const allFindings = renderedSections.flatMap((section) => section.findings);
  const dedupedFindings = dedupeReportFindings(allFindings);

  return {
    schemaVersion: "report.data.v1",
    requestId: assembly.request.requestId,
    sourceSystem: assembly.request.sourceSystem,
    profileId: assembly.profile.id,
    profileLabel: assembly.profile.label,
    subjectName: assembly.request.subject.name,
    generatedAt: options.generatedAt ?? new Date().toISOString(),
    template: assembly.profile.template,
    sections: renderedSections,
    findings: dedupedFindings,
    findingDedupe: {
      originalCount: allFindings.length,
      dedupedCount: dedupedFindings.length,
      duplicateCount: allFindings.length - dedupedFindings.length
    },
    scores: renderedSections.flatMap((section) => section.scores),
    status: missingRequiredSections.length > 0 || incompleteRequiredSections.length > 0 ? "blocked" : "ready",
    missingRequiredSections,
    incompleteRequiredSections,
    measurementPlan: options.measurementPlan
  };
}

function resolveSectionResult(section: ReportSection): ReportSectionResult {
  const publicStatusText = `${section.summary}\n${section.narrative ?? ""}\n${section.customerNarrative ?? ""}`;
  const explicitResult = /(?:^result:\s*|["']result["']\s*:\s*["'])(pass|fail|watch|not[_ -]?applicable)\b/im.exec(publicStatusText)?.[1];
  if (explicitResult) {
    return explicitResult.replace(/[- ]/g, "_") as ReportSectionResult;
  }
  if (/^status:\s*fail(?:ed)?\b/im.test(publicStatusText)) {
    return "fail";
  }
  if (/^status:\s*watch\b/im.test(publicStatusText)) {
    return "watch";
  }
  if (/^status:\s*(?:not[_ -]?applicable|n\/a)\b/im.test(publicStatusText)) {
    return "not_applicable";
  }
  if (section.status === "failed") {
    return "fail";
  }
  if (section.result) {
    return section.result;
  }
  if (section.status === "blocked") {
    return "not_applicable";
  }
  if (section.findings.some((finding) => finding.severity === "critical" || finding.severity === "high")) {
    return "fail";
  }
  if (section.checklist.some((item) => item.status === "fail")) {
    return "fail";
  }
  if (section.status === "partial" || section.checklist.some((item) => item.status === "warn") || section.findings.some((finding) => finding.severity === "medium")) {
    return "watch";
  }
  return "pass";
}

function dedupeReportFindings(findings: ReportSection["findings"]): ReportSection["findings"] {
  const seen = new Set<string>();
  const deduped: ReportSection["findings"] = [];
  for (const finding of findings) {
    const key = findingDedupeKey(finding);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    deduped.push(finding);
  }
  return deduped;
}

function findingDedupeKey(finding: ReportSection["findings"][number]): string {
  const evidence = [...finding.evidenceRefs].sort().join("|");
  return [
    finding.id.trim().toLowerCase(),
    finding.severity,
    finding.title.trim().toLowerCase(),
    finding.detail.trim().toLowerCase(),
    evidence
  ].join("::");
}

export function buildReportArtifactBundle(
  assemblyInput: unknown,
  sectionInputs: unknown[],
  options: ReportRenderOptions = {}
): ReportArtifactBundle {
  const reportData = buildReportData(assemblyInput, sectionInputs, options);
  const publicData = buildReportPublicData(reportData);
  const html = renderReportHtml(reportData, {
    templateHtml: options.templateHtml,
    templateBaseUrl: options.templateBaseUrl
  });
  const summaryMarkdown = renderReportSummaryMarkdown(reportData);
  const verification = verifyReportArtifacts(reportData, html, {
    measurementPlan: options.measurementPlan
  });
  return {
    reportData,
    publicData,
    html,
    summaryMarkdown,
    verification
  };
}

export function renderReportHtml(reportData: ReportData, options: { templateHtml?: string; templateBaseUrl?: string } = {}): string {
  const publicData = buildReportPublicData(reportData);
  if (options.templateHtml && options.templateHtml.trim().length > 0) {
    return renderReportTemplateHtml(options.templateHtml, reportData, publicData, {
      templateBaseUrl: options.templateBaseUrl
    });
  }
  const brandName = reportData.template.brand?.name ?? reportData.sourceSystem;
  const primaryColor = reportData.template.brand?.primaryColor ?? "#0f766e";
  const scoreAverage = publicData.overallScore?.score;
  const criticalCount = publicData.executiveFindings.filter((finding) => finding.severity === "critical").length;
  const highCount = publicData.executiveFindings.filter((finding) => finding.severity === "high").length;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(publicData.report.title)}</title>
  <style>
    :root { color-scheme: light; --brand: ${escapeHtml(primaryColor)}; --ink: #101413; --muted: #53615a; --line: #d9ded8; --panel: #f6f8f5; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: var(--ink); background: #fff; }
    main { max-width: 980px; margin: 0 auto; padding: 44px 38px 56px; }
    header { display: grid; gap: 18px; padding: 30px; color: #fff; background: #101413; border-radius: 8px; }
    .brand { display: flex; align-items: center; justify-content: space-between; gap: 16px; color: #dce5df; font-size: 0.78rem; letter-spacing: 0.08em; text-transform: uppercase; }
    h1, h2, h3, p { margin: 0; }
    h1 { max-width: 780px; font-size: 2.4rem; line-height: 1.04; letter-spacing: 0; }
    h2 { font-size: 1.25rem; letter-spacing: 0; }
    h3 { font-size: 1rem; letter-spacing: 0; }
    p { color: var(--muted); line-height: 1.55; }
    .hero-grid { display: grid; grid-template-columns: 180px 1fr; gap: 18px; align-items: stretch; }
    .score { display: grid; place-items: center; min-height: 150px; border: 1px solid rgba(255,255,255,0.14); border-radius: 8px; }
    .score b { display: block; color: #fff; font-size: 3.4rem; line-height: 1; }
    .score span { color: #c8d5ce; font-size: 0.8rem; }
    .hero-copy { display: grid; gap: 10px; align-content: center; }
    .meta { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-top: 18px; }
    .meta div, section, .finding, .checklist li { border: 1px solid var(--line); border-radius: 8px; }
    .meta div { padding: 12px; background: rgba(255,255,255,0.06); color: #dce5df; }
    .meta strong { display: block; color: #fff; }
    section { margin-top: 18px; padding: 22px; display: grid; gap: 16px; break-inside: avoid; }
    .section-head { display: flex; align-items: start; justify-content: space-between; gap: 16px; border-bottom: 1px solid var(--line); padding-bottom: 12px; }
    .status { border-radius: 999px; padding: 5px 10px; font-size: 0.76rem; color: #fff; background: var(--brand); white-space: nowrap; }
    .status.fail, .status.blocked, .status.missing, .status.failed { background: #a23b2a; }
    .status.watch, .status.partial { background: #9a6a00; }
    .status.not_applicable { background: #53615a; }
    .finding { padding: 14px; display: grid; gap: 8px; background: var(--panel); }
    .finding small, .evidence, .score-list, .checklist { color: var(--muted); }
    .finding.severity-critical, .finding.severity-high { border-color: #d94f2f; }
    .evidence, .score-list { display: grid; gap: 7px; padding-left: 18px; }
    .screenshots { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    figure { margin: 0; display: grid; gap: 6px; }
    figure img { width: 100%; border: 1px solid var(--line); border-radius: 8px; }
    figcaption { color: var(--muted); font-size: 0.82rem; }
    .screen-map { display: grid; gap: 8px; padding: 0; list-style: none; }
    .screen-map li { display: grid; grid-template-columns: 1fr auto; gap: 12px; border: 1px solid var(--line); padding: 10px 12px; }
    .screen-map small { color: var(--muted); display: block; margin-top: 3px; }
    .screen-issue { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; align-items: start; border: 1px solid var(--line); padding: 14px; }
    .screen-issue + .screen-issue { margin-top: 12px; }
    .score-list span { display: inline-block; width: 44px; font-weight: 700; color: var(--ink); }
    .checklist { display: grid; gap: 8px; padding: 0; list-style: none; }
    .checklist li { padding: 10px 12px; display: grid; grid-template-columns: 62px 1fr; gap: 8px; }
    footer { margin-top: 22px; color: var(--muted); font-size: 0.84rem; }
  </style>
</head>
<body>
  <main>
    <header>
      <div class="brand"><span>${escapeHtml(brandName)}</span><span>${escapeHtml(publicData.report.profileLabel)}</span></div>
      <div class="hero-grid">
        <div class="score"><div><b>${scoreAverage === undefined ? "--" : Math.round(scoreAverage)}</b><span>Average score</span></div></div>
        <div class="hero-copy">
          <h1>${escapeHtml(publicData.report.title)}</h1>
          <p>${escapeHtml(publicData.executiveSummary)}</p>
        </div>
      </div>
      <div class="meta">
        <div><strong>${escapeHtml(publicData.report.shortRequestId ?? publicData.report.requestId)}</strong>Request ID</div>
        <div><strong>${criticalCount}</strong>Critical findings</div>
        <div><strong>${highCount}</strong>High findings</div>
      </div>
    </header>
    ${publicData.worksheetSections.map(renderPublicSectionHtml).join("\n")}
    <footer>Generated ${escapeHtml(publicData.report.generatedAtLabel)} from report review data.</footer>
  </main>
</body>
</html>`;
}

function renderReportTemplateHtml(
  templateHtml: string,
  reportData: ReportData,
  publicData: ReportPublicData,
  options: { templateBaseUrl?: string } = {}
): string {
  const rendered = renderDataTemplate(templateHtml, buildReportTemplateView(reportData, publicData));
  return injectTemplateBaseHref(augmentRenderedTemplateHtml(rendered, publicData), options.templateBaseUrl);
}

function augmentRenderedTemplateHtml(html: string, publicData: ReportPublicData): string {
  const mappedSections = publicData.worksheetSections.filter((section) => section.hasScreenMap);
  if (mappedSections.length === 0) {
    return html;
  }

  let output = injectTemplateUxCoverageStyles(html, mappedSections);
  for (const section of mappedSections) {
    const sectionId = `section-${section.id}`;
    if (!output.includes(`id="${sectionId}"`) || output.includes(`data-ux-screen-coverage="${escapeAttr(section.id)}"`)) {
      continue;
    }
    const sectionStart = output.indexOf(`id="${sectionId}"`);
    const openStart = output.lastIndexOf("<section", sectionStart);
    const closeEnd = output.indexOf("</section>", sectionStart);
    if (openStart < 0 || closeEnd < 0) {
      continue;
    }
    const segmentEnd = closeEnd + "</section>".length;
    const segment = output.slice(openStart, segmentEnd);
    const block = renderTemplateUxCoverageBlock(section);
    const insertion = segment.includes('<div class="section-scorecards">')
      ? segment.replace('<div class="section-scorecards">', `${block}\n\n          <div class="section-scorecards">`)
      : segment.replace("</section>", `${block}\n</section>`);
    output = `${output.slice(0, openStart)}${insertion}${output.slice(segmentEnd)}`;
  }
  return output;
}

function injectTemplateUxCoverageStyles(html: string, sections: PublicReportWorksheetSection[]): string {
  const scopedLegacyHides = sections.map((section) => {
    const selector = `#section-${cssEscape(section.id)}`;
    return [
      `${selector} .section-grid > div:has(> .screenshot-grid)`,
      `${selector} .section-grid > div:has(> .evidence-list)`,
      `${selector} .section-grid > div:has(> .section-findings)`
    ].join(",\n");
  }).join(",\n");
  const style = `<style data-ux-screen-coverage-styles>
    .section-grid > .ux-screen-coverage { grid-column: 1 / -1; }
    .ux-screen-coverage { display: block !important; break-inside: avoid; }
    .ux-screen-map-list { display: grid; gap: 8px; }
    .ux-screen-map-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 12px; align-items: center; padding: 10px 12px; border: 1px solid rgba(17, 24, 39, 0.14); border-radius: 8px; background: #fff; }
    .ux-screen-map-row strong { display: block; }
    .ux-screen-map-row small { display: block; margin-top: 3px; color: #5f6b67; }
    .ux-screen-status { text-transform: uppercase; font-size: 0.72rem; font-weight: 700; letter-spacing: 0; }
    .ux-screen-status.pass { color: #176c4f; }
    .ux-screen-status.warn { color: #9a6a00; }
    .ux-screen-status.fail { color: #a23b2a; }
    .ux-screen-issue-card { display: grid; grid-template-columns: minmax(220px, 0.92fr) minmax(0, 1.08fr); gap: 16px; align-items: start; padding: 14px; border: 1px solid rgba(17, 24, 39, 0.14); border-radius: 8px; background: #fff; break-inside: avoid; }
    .ux-screen-issue-card + .ux-screen-issue-card { margin-top: 12px; }
    .ux-screen-issue-card figure { margin: 0; }
    .ux-screen-issue-card img { display: block; width: 100%; height: auto; border: 1px solid rgba(17, 24, 39, 0.14); border-radius: 8px; }
    .ux-screen-issue-card figcaption { margin-top: 6px; color: #5f6b67; font-size: 0.82rem; }
    .ux-screen-finding { margin-top: 10px; padding-top: 10px; border-top: 1px solid rgba(17, 24, 39, 0.12); }
    .ux-screen-finding h4 { margin: 0 0 6px; font-size: 0.95rem; letter-spacing: 0; }
    .ux-screen-finding p { margin: 0 0 6px; }
    ${scopedLegacyHides} { display: none !important; }
  </style>`;
  if (html.includes("data-ux-screen-coverage-styles")) {
    return html;
  }
  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `${style}\n</head>`);
  }
  return `${style}\n${html}`;
}

function renderTemplateUxCoverageBlock(section: PublicReportWorksheetSection): string {
  const screenRows = section.screenMap.map((screen) => `<div class="ux-screen-map-row">
              <span><strong>${escapeHtml(screen.label)}</strong>${screen.path ? `<small>${escapeHtml(screen.path)}</small>` : ""}${screen.viewportLabel ? `<small>${escapeHtml(screen.viewportLabel)}</small>` : ""}</span>
              <span class="ux-screen-status ${escapeAttr(screen.status)}">${escapeHtml(screen.hasIssue ? "issue" : screen.status)}</span>
            </div>`).join("\n");
  const issues = section.screenIssues.map(renderTemplateUxIssueBlock).join("\n");
  return `<div class="section-full ux-screen-coverage" data-ux-screen-coverage="${escapeAttr(section.id)}">
            <h3>Tested Screen Map</h3>
            <div class="ux-screen-map-list">
              ${screenRows}
            </div>
          </div>
          ${section.screenIssues.length > 0 ? `<div class="section-full ux-screen-coverage">
            <h3>Screens With Potential Issues</h3>
            ${issues}
          </div>` : ""}`;
}

function renderTemplateUxIssueBlock(issue: PublicReportWorksheetSection["screenIssues"][number]): string {
  const findings = issue.findings.map((finding) => `<div class="ux-screen-finding">
                <h4>${escapeHtml(finding.title)}</h4>
                <p>${escapeHtml(finding.whatWeFound)}</p>
                ${finding.recommendedFix ? `<p><strong>Recommended fix:</strong> ${escapeHtml(finding.recommendedFix)}</p>` : ""}
              </div>`).join("");
  return `<article class="ux-screen-issue-card">
              <div>${issue.screenshot ? `<figure><img src="${escapeAttr(issue.screenshot.uri)}" alt="${escapeAttr(issue.screenshot.label)}"><figcaption>${escapeHtml(issue.screenLabel)}</figcaption></figure>` : ""}</div>
              <div>
                <h3>${escapeHtml(issue.screenLabel)}</h3>
                ${issue.summary ? `<p>${escapeHtml(issue.summary)}</p>` : ""}
                ${findings}
              </div>
            </article>`;
}

export function renderReportSummaryMarkdown(reportData: ReportData): string {
  const publicData = buildReportPublicData(reportData);
  const lines = [
    `# ${publicData.report.title}`,
    "",
    `- Request ID: ${publicData.report.requestId}`,
    `- Status: ${publicData.report.status}`,
    `- Generated: ${publicData.report.generatedAtLabel}`,
    `- Sections: ${publicData.report.sectionCount}`,
    `- Findings: ${publicData.report.findingCount}`,
    ""
  ];

  if (reportData.missingRequiredSections.length > 0 || reportData.incompleteRequiredSections.length > 0) {
    lines.push("## Missing Required Sections", "");
    for (const sectionId of reportData.missingRequiredSections) {
      lines.push(`- ${sectionId}`);
    }
    for (const sectionId of reportData.incompleteRequiredSections) {
      lines.push(`- ${sectionId} (incomplete)`);
    }
    lines.push("");
  }

  lines.push("## Section Status", "");
  for (const section of publicData.worksheetSections) {
    lines.push(`- ${section.title}: ${section.result} (workflow ${section.status})${section.required ? " (required)" : ""}`);
  }
  lines.push("");

  if (publicData.executiveFindings.length > 0) {
    lines.push("## Findings", "");
    for (const finding of publicData.executiveFindings) {
      lines.push(`- ${finding.severity.toUpperCase()}: ${finding.title}`);
    }
    lines.push("");
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

export function verifyReportArtifacts(
  reportData: ReportData,
  html: string,
  options: { pdf?: Buffer; pdfText?: string; imageLoadFailures?: ReportImageLoadFailure[]; requirePdf?: boolean; measurementPlan?: unknown } = {}
): ReportArtifactVerification {
  const checks: ReportArtifactVerificationCheck[] = [];

  checks.push({
    name: "required-sections",
    status: reportData.missingRequiredSections.length === 0 && reportData.incompleteRequiredSections.length === 0 ? "passed" : "failed",
    detail: reportData.missingRequiredSections.length === 0 && reportData.incompleteRequiredSections.length === 0
      ? "All required sections are present and completed."
      : [
        reportData.missingRequiredSections.length > 0 ? `Missing required sections: ${reportData.missingRequiredSections.join(", ")}.` : "",
        reportData.incompleteRequiredSections.length > 0 ? `Incomplete required sections: ${reportData.incompleteRequiredSections.join(", ")}.` : ""
      ].filter(Boolean).join(" ")
  });

  const sectionContentFindings = verifySectionContentDepth(reportData.sections);
  checks.push({
    name: "section-content-depth",
    status: sectionContentFindings.length === 0 ? "passed" : "failed",
    detail: sectionContentFindings.length === 0
      ? "Report sections include non-placeholder summaries, narratives, and outcome support."
      : sectionContentFindings.join(" ")
  });

  const measurementCoverage = verifyReportOpsMeasurementCoverage(options.measurementPlan);
  if (measurementCoverage) {
    checks.push(measurementCoverage);
  }

  checks.push({
    name: "html-document",
    status: html.includes("<!doctype html>") && html.includes(reportData.subjectName) ? "passed" : "failed",
    detail: "HTML contains the document shell and report subject."
  });

  const missingAnchors = reportData.sections
    .map((section) => `section-${section.id}`)
    .filter((anchor) => !html.includes(`id="${anchor}"`));
  checks.push({
    name: "section-anchors",
    status: missingAnchors.length === 0 ? "passed" : "failed",
    detail: missingAnchors.length === 0 ? "All section anchors are present." : `Missing anchors: ${missingAnchors.join(", ")}.`
  });

  const publicData = buildReportPublicData(reportData);
  const publicDataHasInternalLanguage = containsInternalReportLanguage(publicData);
  const htmlHasInternalLanguage = containsInternalReportLanguage(html);
  const publicDataHasMarkdownSyntax = containsPublicMarkdownSyntax(publicData);
  const htmlHasMarkdownSyntax = containsPublicMarkdownSyntax(html);
  checks.push({
    name: "public-output",
    status: !publicDataHasInternalLanguage && !htmlHasInternalLanguage && !publicDataHasMarkdownSyntax && !htmlHasMarkdownSyntax ? "passed" : "failed",
    detail: !publicDataHasInternalLanguage && !htmlHasInternalLanguage && !publicDataHasMarkdownSyntax && !htmlHasMarkdownSyntax
      ? "Public data and rendered HTML do not contain internal language, local paths, or raw markdown syntax."
      : "Public data or rendered HTML contains internal language, local paths, source repository links, workflow instructions, or raw markdown syntax."
  });
  const duplicateScorecardIds = duplicateValues(publicData.scorecards.map((scorecard) => scorecard.id));
  checks.push({
    name: "public-scorecards",
    status: duplicateScorecardIds.length === 0 ? "passed" : "failed",
    detail: duplicateScorecardIds.length === 0
      ? "Public scorecards are deduplicated."
      : `Duplicate public scorecards: ${duplicateScorecardIds.join(", ")}.`
  });

  const missingFixGuidance = publicData.executiveFindings
    .filter((finding) => finding.severity !== "info" && (!finding.recommendedFix || finding.fixChecklist.length === 0))
    .map((finding) => finding.id);
  checks.push({
    name: "public-fix-guidance",
    status: missingFixGuidance.length === 0 ? "passed" : "failed",
    detail: missingFixGuidance.length === 0
      ? "Every material public finding includes fix guidance."
      : `Findings missing fix guidance: ${missingFixGuidance.join(", ")}.`
  });

  const hasPublicSummary = publicData.executiveSummary.trim().length > 0 && publicData.worksheetSections.length > 0;
  checks.push({
    name: "public-required-content",
    status: hasPublicSummary ? "passed" : "failed",
    detail: hasPublicSummary
      ? "Public report includes an executive summary and worksheet sections."
      : "Public report is missing an executive summary or worksheet sections."
  });

  const renderedScreenshotCount = (html.match(/<img\b[^>]*\bsrc=["']data:image\//gi) ?? []).length;
  checks.push({
    name: "public-screenshots",
    status: publicData.screenshots.length === 0 || renderedScreenshotCount >= publicData.screenshots.length ? "passed" : "failed",
    detail: publicData.screenshots.length === 0
      ? "No public screenshots were supplied for this report."
      : renderedScreenshotCount >= publicData.screenshots.length
        ? "All supplied public screenshots are rendered as images."
        : `Public data supplied ${publicData.screenshots.length} screenshot(s), but rendered HTML includes ${renderedScreenshotCount}.`
  });

  const missingRenderedScreenMaps = publicData.worksheetSections
    .filter((section) => section.hasScreenMap)
    .filter((section) => !html.includes(`data-ux-screen-coverage="${section.id}"`) && !html.includes("Tested Screen Map"))
    .map((section) => section.id);
  const missingRenderedScreenIssues = publicData.worksheetSections
    .filter((section) => section.hasScreenIssues)
    .filter((section) => !html.includes("Screens With Potential Issues") && !html.includes("Screen Issues"))
    .map((section) => section.id);
  checks.push({
    name: "public-ux-screen-coverage",
    status: missingRenderedScreenMaps.length === 0 && missingRenderedScreenIssues.length === 0 ? "passed" : "failed",
    detail: missingRenderedScreenMaps.length === 0 && missingRenderedScreenIssues.length === 0
      ? "Mapped UX sections render screen maps and issue-screen details."
      : `Mapped UX rendering missing for sections: ${[...missingRenderedScreenMaps, ...missingRenderedScreenIssues].join(", ")}.`
  });

  if (options.requirePdf || options.pdf) {
    const pdf = options.pdf;
    const pdfHeader = pdf?.subarray(0, 4).toString("utf8");
    const plausiblePdf = Boolean(pdf && pdf.length > 1000 && pdfHeader === "%PDF");
    checks.push({
      name: "pdf",
      status: plausiblePdf ? "passed" : "failed",
      detail: plausiblePdf ? `PDF generated with ${pdf?.length ?? 0} bytes.` : "PDF is missing or does not look valid."
    });

    const printedDiagnostics = pdf ? printedReportPdfDiagnostics.get(pdf) : undefined;
    const pdfText = options.pdfText ?? printedDiagnostics?.pdfText ?? (pdf ? extractPdfTextFromBuffer(pdf) : "");
    const hasPdfText = pdfText.trim().length > 0;
    checks.push({
      name: "pdf-text",
      status: hasPdfText ? "passed" : "failed",
      detail: hasPdfText ? `Extracted ${pdfText.trim().length} text characters from PDF.` : "PDF text extraction returned no public text."
    });
    checks.push({
      name: "pdf-public-output",
      status: hasPdfText && !containsInternalReportLanguage(pdfText) && !containsPublicMarkdownSyntax(pdfText) ? "passed" : "failed",
      detail: hasPdfText && !containsInternalReportLanguage(pdfText) && !containsPublicMarkdownSyntax(pdfText)
        ? "Extracted PDF text does not contain internal language, local paths, or raw markdown syntax."
        : "Extracted PDF text contains internal language, local paths, source repository links, workflow instructions, raw markdown syntax, or could not be checked."
    });

    const imageLoadFailures = options.imageLoadFailures ?? printedDiagnostics?.imageLoadFailures ?? [];
    checks.push({
      name: "pdf-images",
      status: imageLoadFailures.length === 0 ? "passed" : "failed",
      detail: imageLoadFailures.length === 0
        ? "No failed image loads were found before PDF generation."
        : `Failed image loads: ${imageLoadFailures.map((image) => image.src || image.currentSrc || image.alt || "unknown image").join(", ")}.`
    });
  }

  const findings = checks
    .filter((check) => check.status === "failed")
    .map((check) => `${check.name}: ${check.detail ?? "failed"}`);

  return {
    status: findings.length === 0 ? "passed" : "failed",
    checks,
    findings
  };
}

function verifySectionContentDepth(sections: ReportRenderedSection[]): string[] {
  const findings: string[] = [];
  for (const section of sections) {
    if (section.status === "missing") {
      continue;
    }
    const sectionLabel = `${section.id} (${section.title})`;
    if (isPlaceholderReportText(section.summary)) {
      findings.push(`${sectionLabel} has a placeholder summary.`);
    }

    const narrativeText = [
      section.customerNarrative,
      section.customerNarrativeParagraphs?.join("\n"),
      section.narrative
    ].filter((value): value is string => typeof value === "string").join("\n");
    if (section.required && section.status !== "blocked" && !hasMeaningfulReportNarrative(narrativeText)) {
      findings.push(`${sectionLabel} is required but lacks a non-placeholder narrative.`);
    }
    if (isDeterministicPlaceholderReview(`${section.summary}\n${narrativeText}`)) {
      findings.push(`${sectionLabel} contains deterministic placeholder review text instead of completed review evidence.`);
    }

    const artifactEvidenceIds = new Set(section.evidence
      .filter((evidence) => Boolean(evidence.artifactPath || evidence.uri))
      .map((evidence) => evidence.id));
    if (section.required && section.status === "completed" && section.evidence.length === 0) {
      findings.push(`${sectionLabel} is required but has no evidence.`);
    }

    const sectionHasFindings = section.findings.length > 0;
    if ((section.result === "fail" || section.result === "watch") && !sectionHasFindings) {
      findings.push(`${sectionLabel} is ${section.result} but has no findings.`);
    }
    if (section.required && section.result === "not_applicable" && !sectionHasFindings && !hasExplicitNotApplicableRationale(`${section.summary}\n${narrativeText}`)) {
      findings.push(`${sectionLabel} is not applicable but lacks a concrete rationale.`);
    }

    const materialFindingsWithoutFix = section.findings
      .filter((finding) => finding.severity !== "info")
      .filter((finding) => !hasOwnerReadyFixGuidance(finding.recommendation))
      .map((finding) => finding.id);
    if (materialFindingsWithoutFix.length > 0) {
      findings.push(`${sectionLabel} has material findings without owner-ready fix guidance: ${materialFindingsWithoutFix.join(", ")}.`);
    }
    const materialFindingsWithoutEvidence = section.findings
      .filter((finding) => finding.severity !== "info")
      .filter((finding) => finding.evidenceRefs.length === 0)
      .map((finding) => finding.id);
    if (section.required && materialFindingsWithoutEvidence.length > 0) {
      findings.push(`${sectionLabel} has material findings without evidence references: ${materialFindingsWithoutEvidence.join(", ")}.`);
    }
    const materialFindingsWithoutArtifactEvidence = section.findings
      .filter((finding) => finding.severity !== "info")
      .filter((finding) => finding.evidenceRefs.length > 0 && !finding.evidenceRefs.some((evidenceRef) => artifactEvidenceIds.has(evidenceRef)))
      .map((finding) => finding.id);
    if (section.required && materialFindingsWithoutArtifactEvidence.length > 0) {
      findings.push(`${sectionLabel} has material findings without evidence artifact references: ${materialFindingsWithoutArtifactEvidence.join(", ")}.`);
    }

    const scoresWithoutEvidence = section.scores
      .filter((score) => score.evidenceRefs.length === 0)
      .map((score) => score.dimension);
    if (section.required && scoresWithoutEvidence.length > 0) {
      findings.push(`${sectionLabel} has scores without evidence references: ${scoresWithoutEvidence.join(", ")}.`);
    }
    const scoresWithoutArtifactEvidence = section.scores
      .filter((score) => score.evidenceRefs.length > 0 && !score.evidenceRefs.some((evidenceRef) => artifactEvidenceIds.has(evidenceRef)))
      .map((score) => score.dimension);
    if (section.required && scoresWithoutArtifactEvidence.length > 0) {
      findings.push(`${sectionLabel} has scores without evidence artifact references: ${scoresWithoutArtifactEvidence.join(", ")}.`);
    }

    const materialChecklistWithoutEvidence = section.checklist
      .filter((item) => item.status === "warn" || item.status === "fail")
      .filter((item) => item.evidenceRefs.length === 0)
      .map((item) => item.label);
    if (section.required && materialChecklistWithoutEvidence.length > 0) {
      findings.push(`${sectionLabel} has material checklist conclusions without evidence references: ${materialChecklistWithoutEvidence.join(", ")}.`);
    }
    const materialChecklistWithoutArtifactEvidence = section.checklist
      .filter((item) => item.status === "warn" || item.status === "fail")
      .filter((item) => item.evidenceRefs.length > 0 && !item.evidenceRefs.some((evidenceRef) => artifactEvidenceIds.has(evidenceRef)))
      .map((item) => item.label);
    if (section.required && materialChecklistWithoutArtifactEvidence.length > 0) {
      findings.push(`${sectionLabel} has material checklist conclusions without evidence artifact references: ${materialChecklistWithoutArtifactEvidence.join(", ")}.`);
    }
    if (section.required && section.status === "completed" && hasFailedPrerequisiteEvidence(section)) {
      findings.push(`${sectionLabel} depends on failed or incomplete prerequisite evidence.`);
    }
  }
  return findings;
}

function isPlaceholderReportText(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (!normalized) {
    return true;
  }
  if (/^(?:\{|\}|\[|\]|report\.section\.v1|schemaversion|status:\s*(?:completed|failed|fail|pass|watch|partial|blocked))$/.test(normalized)) {
    return true;
  }
  return normalized.includes("report.section.v1") && normalized.length < 80;
}

function isDeterministicPlaceholderReview(value: string): boolean {
  return /fallback single-agent response prepared|deterministic fallback mode|no live model reasoning was performed|enable live models for model-backed specialist output/i.test(value);
}

function hasFailedPrerequisiteEvidence(section: ReportRenderedSection): boolean {
  const metadata = reportRecord(section.metadata);
  const dependencies = reportArray(metadata?.dependencySections);
  for (const dependency of dependencies) {
    const record = reportRecord(dependency);
    const status = reportString(record?.status);
    if (status && status !== "completed") {
      return true;
    }
  }
  return false;
}

function hasMeaningfulReportNarrative(value: string): boolean {
  const normalized = value.trim();
  return normalized.length >= 80 && !isPlaceholderReportText(normalized);
}

function hasExplicitNotApplicableRationale(value: string): boolean {
  const normalized = value.trim();
  return normalized.length >= 60 && /\b(?:not applicable|no\b|absent|unavailable|missing|could not|cannot|without|not present|no .* workflow|no .* available)\b/i.test(normalized);
}

function hasOwnerReadyFixGuidance(value: string): boolean {
  const normalized = value.trim();
  return normalized.length >= 20 && /\b(?:add|remove|replace|rerun|review|document|configure|isolate|tighten|standardize|validate|fix|keep|revisit|capture|ensure|mark|split|surface|include|set|define|promote|defer|reduce|resolve|disclose|confirm|exercise|verify)\b/i.test(normalized);
}

function verifyReportOpsMeasurementCoverage(measurementPlan: unknown): ReportArtifactVerificationCheck | undefined {
  const plan = reportRecord(measurementPlan);
  if (!plan || plan.schemaVersion !== "report.measurement-plan.v1") {
    return undefined;
  }
  const unassigned = reportArray(plan.unassignedMeasurements)
    .map((measurement) => reportRecord(measurement))
    .filter((measurement): measurement is Record<string, unknown> => Boolean(measurement));
  const unassignedIds = unassigned
    .map((measurement) => reportString(measurement.id))
    .filter((id): id is string => Boolean(id));
  const warnings = reportArray(plan.warnings)
    .map((warning) => reportString(warning))
    .filter((warning): warning is string => Boolean(warning));
  const missingArtifactDetails = reportArray(plan.sections)
    .flatMap((section) => reportArray(reportRecord(section)?.measurements))
    .concat(unassigned)
    .map((measurement) => reportRecord(measurement))
    .filter((measurement): measurement is Record<string, unknown> => Boolean(measurement))
    .map((measurement) => ({
      id: reportString(measurement.id) ?? "unknown-measurement",
      missingArtifacts: reportArray(measurement.missingArtifacts)
        .map((artifact) => reportString(artifact))
        .filter((artifact): artifact is string => Boolean(artifact))
    }))
    .filter((measurement) => measurement.missingArtifacts.length > 0);
  const missingArtifactSummary = missingArtifactDetails.length > 0
    ? ` Missing primary artifacts: ${missingArtifactDetails.slice(0, 8).map((measurement) => `${measurement.id} (${measurement.missingArtifacts.join(", ")})`).join("; ")}${missingArtifactDetails.length > 8 ? `; +${missingArtifactDetails.length - 8} more` : ""}.`
    : " No missing primary measurement artifacts.";
  const warningSummary = warnings.length > 0 ? ` Warnings: ${warnings.join(" ")}` : "";
  if (unassignedIds.length > 0) {
    return {
      name: "reportops-measurement-coverage",
      status: "failed",
      detail: `Unassigned required ReportOps measurements: ${unassignedIds.join(", ")}.${missingArtifactSummary}${warningSummary}`
    };
  }
  return {
    name: "reportops-measurement-coverage",
    status: "passed",
    detail: `All required ReportOps measurements are assigned to report sections.${missingArtifactSummary}${warningSummary}`
  };
}

function reportRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function reportArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function reportString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

export async function printReportHtmlToPdf(
  html: string,
  options: { timeoutMs?: number } = {}
): Promise<Buffer> {
  return (await printReportHtmlToPdfWithDiagnostics(html, options)).pdf;
}

export async function printReportHtmlToPdfWithDiagnostics(
  html: string,
  options: { timeoutMs?: number } = {}
): Promise<ReportPdfPrintResult> {
  const { chromium } = await import("playwright");
  const browser = await launchReportBrowser(chromium);
  try {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.setContent(html, { waitUntil: "load", timeout: options.timeoutMs ?? 30000 });
    const renderedText = await page.$eval("body", (body: any) => body.innerText || body.textContent || "").catch(() => "");
    const imageLoadFailures = await page.$$eval("img", (images: any[]) => images
      .filter((image: any) => !image.complete || image.naturalWidth === 0)
      .map((image: any) => ({
        src: image.getAttribute("src") ?? "",
        currentSrc: image.currentSrc || "",
        alt: image.getAttribute("alt") ?? ""
      })));
    const pdf = await page.pdf({
      format: "Letter",
      printBackground: true,
      preferCSSPageSize: true,
      margin: {
        top: "0",
        right: "0",
        bottom: "0",
        left: "0"
      }
    });
    const extractedPdfText = extractPdfTextFromBuffer(pdf);
    const result = {
      pdf,
      pdfText: renderedText.trim().length > 0 ? renderedText : extractedPdfText,
      imageLoadFailures,
      renderedText
    };
    printedReportPdfDiagnostics.set(pdf, result);
    return result;
  } finally {
    await browser.close().catch(() => undefined);
  }
}

function renderPublicSectionHtml(section: PublicReportWorksheetSection): string {
  return `<section id="section-${escapeAttr(section.id)}">
  <div class="section-head">
    <div>
      <h2>${escapeHtml(section.title)}</h2>
      <p>${escapeHtml(section.summary)}</p>
    </div>
    <span class="status ${escapeAttr(section.result)}">${escapeHtml(section.result)}</span>
  </div>
  ${section.customerNarrative ? `<p>${escapeHtml(section.customerNarrative)}</p>` : ""}
  ${section.screenMap.length > 0 ? `<div><h3>Tested Screen Map</h3><ul class="screen-map">${section.screenMap.map((screen) => `<li><span>${escapeHtml(screen.label)}${screen.path ? `<small>${escapeHtml(screen.path)}</small>` : ""}</span><strong>${escapeHtml(screen.status)}</strong></li>`).join("")}</ul></div>` : ""}
  ${section.screenIssues.length > 0 ? `<div><h3>Screen Issues</h3>${section.screenIssues.map(renderPublicScreenIssueHtml).join("")}</div>` : ""}
  ${section.screenshots.length > 0 ? `<div><h3>Screenshots</h3><div class="screenshots">${section.screenshots.map((screenshot) => `<figure><img src="${escapeAttr(screenshot.uri)}" alt="${escapeAttr(screenshot.label)}"><figcaption>${escapeHtml(screenshot.label)}</figcaption></figure>`).join("")}</div></div>` : ""}
  ${section.actionPlan.length > 0 ? `<div><h3>Action Plan</h3><ul class="evidence">${section.actionPlan.map((item) => `<li>${escapeHtml(item.label)}${item.detail && item.detail !== item.label ? ` - ${escapeHtml(item.detail)}` : ""}</li>`).join("")}</ul></div>` : ""}
  ${section.recommendations.length > 0 ? `<div><h3>Recommended Changes</h3><ul class="evidence">${section.recommendations.map((item) => `<li>${escapeHtml(item.label)}${item.detail && item.detail !== item.label ? ` - ${escapeHtml(item.detail)}` : ""}</li>`).join("")}</ul></div>` : ""}
  ${section.scorecards.length > 0 ? `<div><h3>Scores</h3><div class="score-list">${section.scorecards.map((score) => `<p><span>${score.scoreRounded}</span>${escapeHtml(score.label)}${score.shortRationale ? ` - ${escapeHtml(score.shortRationale)}` : ""}</p>`).join("")}</div></div>` : ""}
  ${section.findings.length > 0 ? `<div><h3>Findings</h3>${section.findings.map(renderPublicFindingHtml).join("")}</div>` : ""}
  ${section.evidenceReviewed.length > 0 ? `<div><h3>Evidence Reviewed</h3><ul class="evidence">${section.evidenceReviewed.map((evidence) => `<li>${escapeHtml(evidence.label)}${evidence.note ? ` - ${escapeHtml(evidence.note)}` : ""}</li>`).join("")}</ul></div>` : ""}
  ${section.checks.length > 0 ? `<div><h3>Checklist</h3><ul class="checklist">${section.checks.map((item) => `<li><strong>${escapeHtml(item.status)}</strong><span>${escapeHtml(item.label)}${item.note ? `<br><small>${escapeHtml(item.note)}</small>` : ""}</span></li>`).join("")}</ul></div>` : ""}
</section>`;
}

function renderPublicScreenIssueHtml(issue: PublicReportWorksheetSection["screenIssues"][number]): string {
  return `<article class="screen-issue">
  <div>${issue.screenshot ? `<figure><img src="${escapeAttr(issue.screenshot.uri)}" alt="${escapeAttr(issue.screenshot.label)}"><figcaption>${escapeHtml(issue.screenshot.label)}</figcaption></figure>` : ""}</div>
  <div>
    <h3>${escapeHtml(issue.screenLabel)}</h3>
    ${issue.summary ? `<p>${escapeHtml(issue.summary)}</p>` : ""}
    ${issue.findings.map(renderPublicFindingHtml).join("")}
  </div>
</article>`;
}

function renderPublicFindingHtml(finding: PublicReportFinding): string {
  return `<article class="finding severity-${escapeAttr(finding.severity)}">
  <small>${escapeHtml(finding.severity.toUpperCase())}${finding.category ? ` / ${escapeHtml(finding.category)}` : ""}</small>
  <h3>${escapeHtml(finding.title)}</h3>
  <p>${escapeHtml(finding.whatWeFound)}</p>
  <p><strong>Why it matters:</strong> ${escapeHtml(finding.whyItMatters)}</p>
  <p><strong>Recommended fix:</strong> ${escapeHtml(finding.recommendedFix)}</p>
</article>`;
}

function escapeHtml(value: string): string {
  return String(value).replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&": return "&amp;";
      case "<": return "&lt;";
      case ">": return "&gt;";
      case "\"": return "&quot;";
      case "'": return "&#39;";
      default: return character;
    }
  });
}

function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/`/g, "&#96;");
}

function cssEscape(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, (character) => `\\${character}`);
}

function escapeScriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function duplicateValues(values: string[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) {
      duplicates.add(value);
      continue;
    }
    seen.add(value);
  }
  return [...duplicates];
}

function injectTemplateBaseHref(html: string, templateBaseUrl?: string): string {
  if (!templateBaseUrl || !/^https?:\/\//i.test(templateBaseUrl) || /<base\s/i.test(html)) {
    return html;
  }
  const baseTag = `<base href="${escapeAttr(templateBaseUrl)}">`;
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head([^>]*)>/i, `<head$1>${baseTag}`);
  }
  return html.replace(/<html([^>]*)>/i, `<html$1><head>${baseTag}</head>`);
}

type TemplatePrimitive = string | number | boolean | null | undefined;
type TemplateValue = TemplatePrimitive | TemplateObject | TemplateValue[];
interface TemplateObject {
  [key: string]: TemplateValue;
}

function buildReportTemplateView(reportData: ReportData, publicData: ReportPublicData): TemplateObject {
  const sections = publicData.worksheetSections.map((section, index) => {
    const continuation = sectionContinuationView(section, index);
    return {
    index,
    number: index + 1,
    first: index === 0,
    last: index === publicData.worksheetSections.length - 1,
    id: section.id,
    anchorId: `section-${section.id}`,
    title: section.title,
    required: section.required,
    status: section.status,
    workflowStatus: section.status,
    result: section.result,
    resultLabel: sectionResultLabel(section.result),
    continuation,
    continuationHeader: continuation.header,
    continuationTitle: continuation.title,
    continuationLabel: continuation.label,
    expectedContinuationPages: continuation.expectedPages,
    hasContinuation: continuation.hasContinuation,
    summary: section.summary,
    narrative: section.narrative,
    customerNarrative: section.customerNarrative,
    customerNarrativeParagraphs: section.customerNarrativeParagraphs.map((paragraph, paragraphIndex) => ({
      index: paragraphIndex,
      number: paragraphIndex + 1,
      text: paragraph,
      value: paragraph
    })),
    narrativeParagraphs: section.narrativeParagraphs.map((paragraph, paragraphIndex) => ({
      index: paragraphIndex,
      number: paragraphIndex + 1,
      text: paragraph,
      value: paragraph
    })),
    narrativeBullets: section.narrativeBullets.map((bullet, bulletIndex) => ({
      index: bulletIndex,
      number: bulletIndex + 1,
      text: bullet,
      value: bullet
    })),
    findings: section.findings.map(templatePublicFindingView),
    executiveFindings: section.findings.map(templatePublicFindingView),
    evidence: section.evidenceReviewed.map(templatePublicEvidenceView),
    evidenceReviewed: section.evidenceReviewed.map(templatePublicEvidenceView),
    screenshots: section.screenshots.map(templatePublicScreenshotView),
    screenshotCount: section.screenshots.length,
    screenMap: section.screenMap.map(templatePublicScreenMapView),
    screens: section.screenMap.map(templatePublicScreenMapView),
    screenCount: section.screenMap.length,
    hasScreenMap: section.hasScreenMap,
    screenIssues: section.screenIssues.map(templatePublicScreenIssueView),
    issueScreens: section.screenIssues.map(templatePublicScreenIssueView),
    screenIssueCount: section.screenIssues.length,
    hasScreenIssues: section.hasScreenIssues,
    recommendations: section.recommendations.map(templatePublicRecommendationView),
    recommendationCount: section.recommendations.length,
    actionPlan: section.actionPlan.map(templatePublicRecommendationView),
    actionItems: section.actionPlan.map(templatePublicRecommendationView),
    actionPlanCount: section.actionPlan.length,
    scores: section.scorecards.map(templatePublicScoreView),
    scorecards: section.scorecards.map(templatePublicScoreView),
    checklist: section.checks.map(templatePublicCheckView),
    checks: section.checks.map(templatePublicCheckView),
    findingCount: section.findings.length,
    evidenceCount: section.evidenceReviewed.length,
    scoreCount: section.scorecards.length,
    scorecardCount: section.scorecards.length,
    checklistCount: section.checks.length,
    checkCount: section.checks.length
    };
  });
  const findings = publicData.executiveFindings.map(templatePublicFindingView);
  const scores = publicData.scorecards.map(templatePublicScoreView);
  return {
    report: {
      title: publicData.report.title,
      generatedAt: publicData.report.generatedAt,
      generatedAtLabel: publicData.report.generatedAtLabel,
      profileId: publicData.report.profileId,
      profileLabel: publicData.report.profileLabel,
      requestId: publicData.report.requestId,
      shortRequestId: publicData.report.shortRequestId,
      sourceSystem: "",
      status: publicData.report.status,
      subjectName: publicData.report.subjectName,
      subjectUrl: publicData.report.subjectUrl,
      sectionCount: publicData.report.sectionCount,
      findingCount: publicData.report.findingCount,
      scoreCount: publicData.report.scorecardCount,
      scorecardCount: publicData.report.scorecardCount,
      missingRequiredSectionCount: publicData.report.missingRequiredSectionCount,
      incompleteRequiredSectionCount: publicData.report.incompleteRequiredSectionCount,
      originalFindingCount: reportData.findingDedupe.originalCount,
      duplicateFindingCount: reportData.findingDedupe.duplicateCount
    },
    summary: publicData.executiveSummary,
    executiveSummary: publicData.executiveSummary,
    sections,
    worksheetSections: sections,
    findings,
    executiveFindings: findings,
    fixItems: publicData.fixItems.map(templatePublicFindingView),
    remediationPlan: publicData.remediationPlan.map(templatePublicRecommendationView),
    actionPlan: publicData.remediationPlan.map(templatePublicRecommendationView),
    recommendations: publicData.recommendations.map(templatePublicRecommendationView),
    checks: publicData.checks.map(templatePublicCheckView),
    evidenceReviewed: publicData.evidenceReviewed.map(templatePublicEvidenceView),
    screenshots: publicData.screenshots.map(templatePublicScreenshotView),
    scores,
    scorecards: scores,
    scoreInputs: publicData.scoreInputs.map(templatePublicScoreView),
    overallScore: publicData.overallScore ? templatePublicScoreView(publicData.overallScore) : undefined,
    missingRequiredSections: reportData.missingRequiredSections.map((sectionId, index) => ({
      index,
      number: index + 1,
      id: sectionId,
      anchorId: `section-${sectionId}`
    })),
    incompleteRequiredSections: reportData.incompleteRequiredSections.map((sectionId, index) => ({
      index,
      number: index + 1,
      id: sectionId,
      anchorId: `section-${sectionId}`
    })),
    reportDataJson: escapeScriptJson(publicData),
    publicReportDataJson: escapeScriptJson(publicData)
  };
}

function sectionContinuationView(section: PublicReportWorksheetSection, index: number): TemplateObject {
  const contentUnits = section.customerNarrativeParagraphs.length
    + section.findings.length * 2
    + section.evidenceReviewed.length
    + section.checks.length
    + section.screenshots.length * 4
    + section.screenMap.length
    + section.screenIssues.length * 5
    + section.scorecards.length;
  const expectedPages = Math.max(1, Math.ceil(contentUnits / 12));
  return {
    title: section.title,
    label: `Section ${index + 1} continued`,
    header: `${section.title} continued`,
    expectedPages,
    hasContinuation: expectedPages > 1
  };
}

function sectionResultLabel(result: ReportSectionResult): string {
  switch (result) {
    case "pass": return "Pass";
    case "fail": return "Fail";
    case "watch": return "Watch";
    case "not_applicable": return "Omitted";
  }
}

function templatePublicFindingView(finding: PublicReportFinding): TemplateObject {
  return {
    id: finding.id,
    severity: finding.severity,
    category: finding.category,
    title: finding.title,
    detail: finding.whatWeFound,
    whatWeChecked: finding.whatWeChecked,
    whatWeFound: finding.whatWeFound,
    whyItMatters: finding.whyItMatters,
    recommendation: finding.recommendedFix,
    recommendedFix: finding.recommendedFix,
    owner: finding.owner,
    priority: finding.priority,
    confidence: finding.confidence,
    blocksLaunch: finding.blocksLaunch,
    fixChecklist: finding.fixChecklist.map((item, index) => ({
      index,
      number: index + 1,
      label: item,
      value: item
    }))
  };
}

function templatePublicEvidenceView(evidence: ReportPublicData["evidenceReviewed"][number]): TemplateObject {
  return {
    id: evidence.id,
    label: evidence.label,
    artifactPath: "",
    uri: "",
    note: evidence.note
  };
}

function templatePublicScreenshotView(screenshot: ReportPublicData["screenshots"][number]): TemplateObject {
  return {
    id: screenshot.id,
    label: screenshot.label,
    uri: screenshot.uri,
    src: screenshot.uri,
    artifactPath: "",
    note: screenshot.note,
    viewportLabel: screenshot.viewportLabel,
    width: screenshot.width,
    height: screenshot.height,
    isMobile: screenshot.isMobile
  };
}

function templatePublicScreenMapView(screen: PublicReportWorksheetSection["screenMap"][number]): TemplateObject {
  return {
    id: screen.id,
    label: screen.label,
    title: screen.label,
    path: screen.path,
    viewportLabel: screen.viewportLabel,
    status: screen.status,
    hasIssue: screen.hasIssue
  };
}

function templatePublicScreenIssueView(issue: PublicReportWorksheetSection["screenIssues"][number]): TemplateObject {
  return {
    id: issue.id,
    screenId: issue.screenId,
    screenLabel: issue.screenLabel,
    title: issue.screenLabel,
    summary: issue.summary,
    screenshot: issue.screenshot ? templatePublicScreenshotView(issue.screenshot) : undefined,
    hasScreenshot: Boolean(issue.screenshot),
    findings: issue.findings.map(templatePublicFindingView),
    findingCount: issue.findings.length
  };
}

function templatePublicRecommendationView(recommendation: ReportPublicData["recommendations"][number]): TemplateObject {
  return {
    id: recommendation.id,
    label: recommendation.label,
    title: recommendation.label,
    detail: recommendation.detail,
    priority: recommendation.priority
  };
}

function templatePublicScoreView(score: ReportPublicData["scorecards"][number]): TemplateObject {
  return {
    id: score.id,
    dimension: score.id,
    score: score.score,
    scoreRounded: score.scoreRounded,
    label: score.label,
    status: score.status,
    rationale: score.shortRationale,
    shortRationale: score.shortRationale,
    confidence: score.confidence
  };
}

function templatePublicCheckView(item: ReportPublicData["checks"][number]): TemplateObject {
  return {
    id: item.id,
    label: item.label,
    status: item.status,
    note: item.note
  };
}

function renderDataTemplate(template: string, view: TemplateObject): string {
  return renderTemplateWithContext(template, [view]);
}

function renderTemplateWithContext(template: string, contextStack: TemplateObject[]): string {
  const sectionPattern = /\{\{\s*([#^])\s*([a-zA-Z0-9_.-]+)\s*\}\}([\s\S]*?)\{\{\s*\/\s*\2\s*\}\}/g;
  const withSections = template.replace(sectionPattern, (_match, mode: string, key: string, body: string) => {
    const value = lookupTemplateValue(contextStack, key);
    const isInverted = mode === "^";
    const shouldRenderInverted = isEmptyTemplateValue(value);
    if (isInverted) {
      return shouldRenderInverted ? renderTemplateWithContext(body, contextStack) : "";
    }
    if (Array.isArray(value)) {
      return value.map((item) => {
        const itemContext = templateValueToContext(item);
        return renderTemplateWithContext(body, [itemContext, ...contextStack]);
      }).join("");
    }
    if (isEmptyTemplateValue(value)) {
      return "";
    }
    if (isTemplateObject(value)) {
      return renderTemplateWithContext(body, [value, ...contextStack]);
    }
    return renderTemplateWithContext(body, contextStack);
  });
  return withSections.replace(/\{\{\s*([a-zA-Z0-9_.-]+|\.)\s*\}\}/g, (match, key: string) => {
    const value = lookupTemplateValue(contextStack, key);
    if (isTemplateObject(value) || Array.isArray(value) || value === undefined || value === null) {
      return "";
    }
    if (key === "reportDataJson") {
      return String(value);
    }
    return escapeHtml(String(value));
  });
}

function lookupTemplateValue(contextStack: TemplateObject[], key: string): TemplateValue {
  if (key === ".") {
    return contextStack[0]?.["."] ?? "";
  }
  for (const context of contextStack) {
    const value = getTemplatePath(context, key);
    if (value !== undefined) {
      return value;
    }
  }
  return undefined;
}

function getTemplatePath(context: TemplateObject, key: string): TemplateValue {
  const parts = key.split(".");
  let value: TemplateValue = context;
  for (const part of parts) {
    if (!isTemplateObject(value) || !(part in value)) {
      return undefined;
    }
    value = value[part];
  }
  return value;
}

function templateValueToContext(value: TemplateValue): TemplateObject {
  if (isTemplateObject(value)) {
    return value;
  }
  return { ".": value };
}

function isTemplateObject(value: TemplateValue): value is TemplateObject {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function isEmptyTemplateValue(value: TemplateValue): boolean {
  return value === undefined || value === null || value === false || value === "" || (Array.isArray(value) && value.length === 0);
}

async function launchReportBrowser(chromium: any): Promise<any> {
  const channel = process.env.AGENT_HARNESS_PLAYWRIGHT_CHANNEL ?? "chrome";
  try {
    return await chromium.launch({ headless: true, channel });
  } catch (error) {
    if (process.env.AGENT_HARNESS_PLAYWRIGHT_CHANNEL) {
      throw error;
    }
    return chromium.launch({ headless: true });
  }
}
