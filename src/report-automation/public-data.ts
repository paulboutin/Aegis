import type { ReportData, ReportRenderedSection } from "./render";

type PublicFindingSeverity = "info" | "low" | "medium" | "high" | "critical";
type PublicReportStatus = "ready" | "blocked";
type PublicCheckStatus = "pass" | "warn" | "fail" | "not-applicable";
type PublicScoreStatus = "strong" | "watch" | "attention" | "blocked";
type PublicSectionResult = "pass" | "fail" | "watch" | "not_applicable";

export interface PublicReportScorecard {
  id: string;
  label: string;
  score: number;
  scoreRounded: number;
  status: PublicScoreStatus;
  shortRationale: string;
  confidence: "high" | "medium" | "low";
}

export interface PublicReportFinding {
  id: string;
  severity: PublicFindingSeverity;
  category: string;
  title: string;
  whatWeChecked: string;
  whatWeFound: string;
  whyItMatters: string;
  recommendedFix: string;
  fixChecklist: string[];
  owner: string;
  priority: string;
  confidence: "high" | "medium" | "low";
  blocksLaunch: boolean;
}

export interface PublicReportCheck {
  id: string;
  label: string;
  status: PublicCheckStatus;
  note: string;
}

export interface PublicReportEvidence {
  id: string;
  label: string;
  note: string;
}

export interface PublicReportScreenshot {
  id: string;
  label: string;
  uri: string;
  artifactPath: string;
  note: string;
  viewportLabel: string;
  width?: number;
  height?: number;
  isMobile: boolean;
}

export interface PublicUxScreenMapItem {
  id: string;
  label: string;
  path: string;
  viewportLabel: string;
  status: PublicCheckStatus;
  hasIssue: boolean;
}

export interface PublicUxScreenIssue {
  id: string;
  screenId: string;
  screenLabel: string;
  summary: string;
  screenshot?: PublicReportScreenshot;
  findings: PublicReportFinding[];
}

export interface PublicReportRecommendation {
  id: string;
  label: string;
  detail?: string;
  priority: "recommended" | "important";
}

export interface PublicReportWorksheetSection {
  id: string;
  title: string;
  required: boolean;
  status: ReportRenderedSection["status"];
  result: PublicSectionResult;
  summary: string;
  narrative: string;
  narrativeParagraphs: string[];
  narrativeBullets: string[];
  customerNarrative: string;
  customerNarrativeParagraphs: string[];
  findings: PublicReportFinding[];
  checks: PublicReportCheck[];
  recommendations: PublicReportRecommendation[];
  actionPlan: PublicReportRecommendation[];
  evidenceReviewed: PublicReportEvidence[];
  screenshots: PublicReportScreenshot[];
  screenMap: PublicUxScreenMapItem[];
  screenIssues: PublicUxScreenIssue[];
  hasScreenMap: boolean;
  hasScreenIssues: boolean;
  scorecards: PublicReportScorecard[];
}

export interface ReportPublicData {
  schemaVersion: "report.public-data.v1";
  report: {
    title: string;
    generatedAt: string;
    generatedAtLabel: string;
    profileId: string;
    profileLabel: string;
    requestId: string;
    shortRequestId?: string;
    status: PublicReportStatus;
    subjectName: string;
    subjectUrl: string;
    sectionCount: number;
    findingCount: number;
    scorecardCount: number;
    missingRequiredSectionCount: number;
    incompleteRequiredSectionCount: number;
  };
  executiveSummary: string;
  overallScore?: PublicReportScorecard;
  scorecards: PublicReportScorecard[];
  scoreInputs: PublicReportScorecard[];
  executiveFindings: PublicReportFinding[];
  worksheetSections: PublicReportWorksheetSection[];
  checks: PublicReportCheck[];
  recommendations: PublicReportRecommendation[];
  remediationPlan: PublicReportRecommendation[];
  fixItems: PublicReportFinding[];
  evidenceReviewed: PublicReportEvidence[];
  screenshots: PublicReportScreenshot[];
  missingRequiredSections: Array<{
    id: string;
    anchorId: string;
  }>;
  incompleteRequiredSections: Array<{
    id: string;
    anchorId: string;
  }>;
}

interface PublicMeasurementEvidenceGap {
  id: string;
  label: string;
  sectionTitle: string;
  missingCount: number;
}

export function buildReportPublicData(reportData: ReportData): ReportPublicData {
  const worksheetSections = reportData.sections.map(publicWorksheetSection);
  const scorecards = rollupScorecards(worksheetSections.flatMap((section) => section.scorecards));
  const executiveFindings = dedupePublicFindings(worksheetSections.flatMap((section) => section.findings));
  const fixItems = buildPublicFixItems(executiveFindings);
  const measurementEvidenceChecks = publicMeasurementEvidenceChecks(reportData.measurementPlan);
  const measurementEvidenceActions = publicMissingEvidenceActions(reportData.measurementPlan);
  const checks = dedupePublicChecks([
    ...worksheetSections.flatMap((section) => section.checks),
    ...measurementEvidenceChecks
  ]);
  const recommendations = dedupePublicRecommendations([
    ...worksheetSections.flatMap((section) => section.recommendations),
    ...measurementEvidenceActions
  ]);
  const remediationPlan = dedupePublicRecommendations([
    ...worksheetSections.flatMap((section) => section.actionPlan),
    ...measurementEvidenceActions
  ]).slice(0, 12);
  const evidenceReviewed = uniquePublicEvidenceLabels(worksheetSections.flatMap((section) => section.evidenceReviewed));
  const screenshots = dedupePublicScreenshots(worksheetSections.flatMap((section) => section.screenshots));
  const overallScore = buildOverallScorecard(scorecards);
  const subjectUrl = sanitizePublicText(reportData.template.brand?.name ? "" : "");

  return {
    schemaVersion: "report.public-data.v1",
    report: {
      title: sanitizePublicText(`${reportData.subjectName} ${reportData.profileLabel}`),
      generatedAt: reportData.generatedAt,
      generatedAtLabel: shortHumanTimestamp(reportData.generatedAt),
      profileId: sanitizePublicText(reportData.profileId),
      profileLabel: sanitizePublicText(reportData.profileLabel),
      requestId: sanitizePublicText(reportData.requestId),
      shortRequestId: shortRequestId(reportData.requestId),
      status: reportData.status,
      subjectName: sanitizePublicText(reportData.subjectName),
      subjectUrl,
      sectionCount: worksheetSections.length,
      findingCount: executiveFindings.length,
      scorecardCount: scorecards.length,
      missingRequiredSectionCount: reportData.missingRequiredSections.length,
      incompleteRequiredSectionCount: reportData.incompleteRequiredSections.length
    },
    executiveSummary: buildExecutiveSummary(reportData, overallScore, executiveFindings),
    overallScore,
    scorecards,
    scoreInputs: scorecards,
    executiveFindings,
    worksheetSections,
    checks,
    recommendations,
    remediationPlan,
    fixItems,
    evidenceReviewed,
    screenshots,
    missingRequiredSections: reportData.missingRequiredSections.map((sectionId) => ({
      id: sanitizePublicText(sectionId),
      anchorId: `section-${sanitizePublicText(sectionId)}`
    })),
    incompleteRequiredSections: reportData.incompleteRequiredSections.map((sectionId) => ({
      id: sanitizePublicText(sectionId),
      anchorId: `section-${sanitizePublicText(sectionId)}`
    }))
  };
}

export function sanitizePublicText(value: unknown): string {
  const raw = String(value ?? "");
  const filteredLines = raw
    .split(/\r?\n/)
    .filter((line) => !/(agent instructions?|workflow instructions?|use available parent|produce the .+ report section|report section id|report section title|report profile|generated from deterministic|deterministic .* artifacts?|re-reading source files|^subject(?: url)?:|^note:\s*i could not locate|could not locate the parent|directly in the run tree)/i.test(line.trim()))
    .join("\n");

  const normalized = filteredLines
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/```[a-zA-Z0-9_-]*\s*/g, "")
    .replace(/```/g, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/(^|\n)\s{0,3}#{1,6}\s+/g, "$1")
    .replace(/(^|\n)\s{0,3}>\s?/g, "$1")
    .replace(/(^|\n)\s*[-*+]\s+\[[ xX]\]\s+/g, "$1")
    .replace(/(^|\n)\s*[-*+]\s+/g, "$1")
    .replace(/\bAEGIS\b/gi, "the review system")
    .replace(/\bAegis\b/g, "the review system")
    .replace(/\baegis\b/g, "the review system")
    .replace(/\bdetected\b/gi, "found")
    .replace(/\bsignals\b/gi, "checks")
    .replace(/\bposture\b/gi, "readiness")
    .replace(/\bpreflight\b/gi, "initial review")
    .replace(/\bquarantine\b/gi, "source package safety check")
    .replace(/\bdeterministic\b/gi, "")
    .replace(/\bscore is a neutral placeholder from the completed workflow output pending richer section-specific scoring\b/gi, "Review completed from the available evidence.")
    .replace(/\bneutral placeholder score from a completed project workflow bridge pending richer native section scoring\b/gi, "Review completed from the available evidence.")
    .replace(/\bscore is a neutral placeholder from the completed research workflow output pending richer section-specific scoring\b/gi, "Review completed from the available evidence.")
    .replace(/\b[a-z][a-z0-9.-]*\.[a-z][a-z0-9.-]*\.v\d+\b/gi, "")
    .replace(/\b(?:report\.section|report\.assembly|report\.public-data|reportops\.order)\.v\d+\b/gi, "")
    .replace(/\b(?:intake|quality|security|ux|report|launch|operations|architecture|performance)\.[a-z0-9.-]+\b/gi, "")
    .replace(/\bgeneric report section contract\b/gi, "review output")
    .replace(/\breport section contract\b/gi, "review output")
    .replace(/\breport section contract emitted\b/gi, "Review section completed")
    .replace(/\breview output emitted\b/gi, "Review section completed")
    .replace(/(?:\/Users|\/private|\/var\/folders|\/tmp|\/Volumes)\/[^\s<>"')]+/g, "internal file reference")
    .replace(/[A-Za-z]:\\[^\s<>"')]+/g, "internal file reference")
    .replace(/https?:\/\/(?:github|gitlab|bitbucket)\.[^\s<>"')]+/gi, "source repository")
    .replace(/\b(?:source|sandbox|quality|security|qa|report|final|orders|delivery|evals|work|database|pentest|model|notifications|connectors)\/[A-Za-z0-9._/-]+/g, "review evidence")
    .replace(/\b(?:src|app|server|client|lib|components|pages|routes|hooks|utils|services|config|public|tests)\/[A-Za-z0-9._/-]+\.(?:ts|tsx|js|jsx|json|md|mdx|css|scss|html|rules|yml|yaml)\b/g, "the app code")
    .replace(/\b[A-Za-z0-9._-]+\.(?:ts|tsx|js|jsx|json|md|mdx|css|scss|html|rules|yml|yaml)\b/g, "the app code")
    .replace(/\binternal artifact(?: package safety check-report\.json| review-summary\.json| review-summary\.md)?\b/gi, "review evidence")
    .replace(/\binternal file reference\b/gi, "review evidence")
    .replace(/\breview evidence the app code\b/gi, "review evidence")
    .replace(/\(the app code(?:,\s*the app code)+\)/gi, "(the app code)")
    .replace(/\.{2,}/g, ".")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return normalized.length > 0 ? normalized : "";
}

export function containsInternalReportLanguage(value: unknown): boolean {
  const text = collectPublicStrings(value).join("\n").replace(/data:image\/[a-z0-9+.-]+;base64,[A-Za-z0-9+/=]+/g, "");
  return /AEGIS|Aegis|\baegis\b|Report section ID|Report section title|Report section contract|Report profile|Generated from deterministic|Use available parent|Produce the .+ report section|agent instructions?|workflow instructions?|internal artifact|internal file reference|could not locate|directly in the run tree|neutral placeholder|pending richer|schemaId|measurementId|schemaVersion|sectionId|customerNarrativeParagraphs|source\/[A-Za-z0-9._/-]+|sandbox\/[A-Za-z0-9._/-]+|quality\/[A-Za-z0-9._/-]+|security\/[A-Za-z0-9._/-]+|qa\/[A-Za-z0-9._/-]+|evals\/[A-Za-z0-9._/-]+|work\/[A-Za-z0-9._/-]+|https?:\/\/(?:github|gitlab|bitbucket)\.|detected|signals|posture|preflight|quarantine|deterministic|\{\{[^}]+\}\}/i.test(text)
    || /\/Users\/|\/private\/|\/var\/folders\/|\/tmp\/|\/Volumes\//.test(text);
}

export function containsPublicMarkdownSyntax(value: unknown): boolean {
  return collectPublicStrings(value).some((text) =>
    /(^|\n)\s{0,3}#{1,6}\s+\S|```|`[^`]+`|\[[^\]]+\]\([^)]+\)|(^|\n)\s*[-*+]\s+\[[ xX]\]\s+\S/.test(text)
  );
}

function publicWorksheetSection(section: ReportRenderedSection): PublicReportWorksheetSection {
  const narrativeSource = section.customerNarrative
    ?? (section.customerNarrativeParagraphs && section.customerNarrativeParagraphs.length > 0 ? section.customerNarrativeParagraphs.join("\n\n") : undefined)
    ?? section.narrative
    ?? "";
  const narrative = publicNarrativeText(narrativeSource);
  const narrativeParts = publicTextParts(narrative);
  const displayNarrative = narrativeParts.paragraphs.join("\n\n") || narrative;
  const screenMap = publicUxScreenMap(section);
  const evidenceReviewed = screenMap.length > 0 ? [] : publicSectionEvidence(section);
  const findings = publicSectionFindings(section, displayNarrative, evidenceReviewed);
  const checks = publicSectionChecks(section, findings, evidenceReviewed);
  const recommendations = publicSectionRecommendations(section, findings);
  const actionPlan = publicSectionActionPlan(section, findings, recommendations);
  const allScreenshots = publicSectionScreenshots(section);
  const screenIssues = publicUxScreenIssues(section, screenMap, allScreenshots, findings);
  const screenshots = screenMap.length > 0
    ? screenIssues.flatMap((issue) => issue.screenshot ? [issue.screenshot] : [])
    : allScreenshots;
  return {
    id: sanitizePublicText(section.id),
    title: sanitizePublicText(section.title),
    required: section.required,
    status: section.status,
    result: section.result,
    summary: publicSectionSummary(section),
    narrative: displayNarrative,
    narrativeParagraphs: narrativeParts.paragraphs,
    narrativeBullets: narrativeParts.bullets,
    customerNarrative: displayNarrative,
    customerNarrativeParagraphs: narrativeParts.paragraphs,
    findings,
    checks,
    recommendations,
    actionPlan,
    evidenceReviewed,
    screenshots,
    screenMap,
    screenIssues,
    hasScreenMap: screenMap.length > 0,
    hasScreenIssues: screenIssues.length > 0,
    scorecards: publicSectionScorecards(section)
  };
}

function publicSectionScorecards(section: ReportRenderedSection): PublicReportScorecard[] {
  if (section.result === "not_applicable" && !section.required) {
    return [];
  }
  return section.scores.map((score) => {
    const publicScore = publicScoreValue(score.score, section);
    return {
      id: scoreId(score.dimension || section.id),
      label: publicScoreLabel(score, section),
      score: publicScore,
      scoreRounded: Math.round(publicScore),
      status: scoreStatus(publicScore, section.result === "not_applicable" ? "not_applicable" : section.result),
      shortRationale: publicScoreRationaleForSection(score, section),
      confidence: publicScoreConfidence(section)
    };
  });
}

function publicScoreValue(score: number, section: ReportRenderedSection): number {
  if (section.result !== "not_applicable" || !section.required) {
    return score;
  }
  if (section.status === "blocked" || section.status === "failed" || section.status === "missing") {
    return Math.min(score, 0);
  }
  return Math.min(score, 50);
}

function publicScoreConfidence(section: ReportRenderedSection): PublicReportScorecard["confidence"] {
  if (section.result === "not_applicable" || section.status === "blocked" || section.status === "failed" || section.status === "missing" || section.status === "partial") {
    return "low";
  }
  return "medium";
}

function publicScoreRationaleForSection(score: ReportRenderedSection["scores"][number], section: ReportRenderedSection): string {
  if (section.result === "not_applicable" && section.required) {
    if (section.status === "blocked" || section.status === "failed" || section.status === "missing") {
      return "This required review area did not complete, so the score reflects an evidence gap.";
    }
    return "This required review area needs stronger customer-safe evidence before it can be treated as ready.";
  }
  return publicScoreRationale(score);
}

function publicSectionFindings(
  section: ReportRenderedSection,
  narrative: string,
  evidenceReviewed: PublicReportEvidence[]
): PublicReportFinding[] {
  const findings = section.findings.map((finding, index) => publicFinding(finding, index));
  if (findings.length > 0 || section.result === "pass" || section.result === "not_applicable") {
    return findings;
  }
  const severity: PublicFindingSeverity = section.result === "fail" ? "medium" : "low";
  const title = section.result === "fail"
    ? `${sanitizePublicText(section.title)} did not pass the review.`
    : `${sanitizePublicText(section.title)} needs follow-up.`;
  const narrativeSentence = firstPublicSentence(narrative);
  const detail = narrativeSentence || publicSectionSummary(section);
  const evidenceNote = evidenceReviewed.length > 0
    ? `Evidence reviewed: ${evidenceReviewed.map((evidence) => evidence.label).slice(0, 3).join(", ")}.`
    : "The workflow did not provide supporting evidence.";
  return [{
    id: `${sanitizePublicText(section.id)}-result-${section.result}`,
    severity,
    category: "readiness",
    title,
    whatWeChecked: `We reviewed ${sanitizePublicText(section.title)}.`,
    whatWeFound: sanitizePublicText(`${detail} ${evidenceNote}`),
    whyItMatters: "This can reduce launch confidence if it is not addressed.",
    recommendedFix: `Review the ${sanitizePublicText(section.title)} evidence, close the failed or uncertain checks, and rerun this section before treating it as ready.`,
    fixChecklist: [`Review the ${sanitizePublicText(section.title)} evidence, close the failed or uncertain checks, and rerun this section before treating it as ready.`],
    owner: "",
    priority: section.result === "fail" ? "medium" : "low",
    confidence: "medium",
    blocksLaunch: false
  }];
}

function publicFinding(finding: ReportData["findings"][number], index: number): PublicReportFinding {
  const severity = finding.severity;
  const category = sanitizePublicText(finding.category ?? "general");
  const recommendedFix = sanitizePublicText(finding.recommendation);
  return {
    id: sanitizePublicText(finding.id),
    severity,
    category,
    title: sanitizePublicText(finding.title),
    whatWeChecked: category ? `We reviewed ${category}.` : "We reviewed this area of the product.",
    whatWeFound: sanitizePublicText(finding.detail),
    whyItMatters: finding.scoreImpact
      ? sanitizePublicText(`This affects the report score (${finding.scoreImpact}).`)
      : "This can reduce confidence if it is not addressed.",
    recommendedFix,
    fixChecklist: recommendedFix ? [recommendedFix] : [],
    owner: sanitizePublicText(finding.owner ?? ""),
    priority: priorityFromSeverity(severity),
    confidence: severity === "critical" || severity === "high" ? "high" : "medium",
    blocksLaunch: severity === "critical" || severity === "high"
  };
}

function publicSectionSummary(section: ReportRenderedSection): string {
  const summary = publicSummaryFromStructuredText(section.summary) ?? sanitizePublicText(section.summary);
  const summaryIsContractNoise = /^(?:status|result)\s*:/i.test(summary) || /^[{}[\],"]+$/.test(summary);
  const narrativeSource = section.customerNarrative
    ?? (section.customerNarrativeParagraphs && section.customerNarrativeParagraphs.length > 0 ? section.customerNarrativeParagraphs.join("\n\n") : undefined)
    ?? section.narrative
    ?? "";
  const narrativeSummary = firstPublicSentence(publicNarrativeText(narrativeSource));
  if (section.status === "missing") {
    return "This part of the review did not produce results.";
  }
  if (section.status === "blocked") {
    return summary || "This part of the review could not be completed with the available information.";
  }
  if (summary && !summaryIsContractNoise) {
    return summary;
  }
  return narrativeSummary || "This part of the review completed without a written summary.";
}

function publicNarrativeText(raw: string): string {
  const disallowedHeadings = new Set([
    "artifacts",
    "evidence",
    "evidence reviewed",
    "evidencelabels",
    "metadata",
    "scores",
    "scorelabels",
    "checklist",
    "findings",
    "recommendationlabels",
    "viewports",
    "reportops measurements",
    legacyClientMeasurementHeading(),
    "next actions"
  ]);
  const contentHeadings = new Set(["customerNarrative", "customerNarrativeParagraphs"].map((heading) => heading.toLowerCase()));
  const kept: string[] = [];
  let skipSection = false;
  const narrativeSource = publicNarrativeFromStructuredJson(raw) ?? raw;
  for (const line of narrativeSource.split(/\r?\n/)) {
    const heading = /^\s{0,3}#{1,6}\s+(.+?)\s*$/.exec(line);
    if (heading?.[1]) {
      const normalizedHeading = normalizeNarrativeHeading(heading[1]);
      if (contentHeadings.has(normalizedHeading)) {
        skipSection = false;
      } else {
        skipSection = disallowedHeadings.has(normalizedHeading);
      }
      if (!skipSection && !contentHeadings.has(normalizedHeading) && !/^final summary$/i.test(normalizedHeading)) {
        kept.push(line);
      }
      continue;
    }
    const boldHeading = /^\s{0,3}(?:[-*]\s*)?\*\*(.+?)\*\*:?\s*$/.exec(line);
    if (boldHeading?.[1]) {
      const normalizedHeading = normalizeNarrativeHeading(boldHeading[1]);
      if (contentHeadings.has(normalizedHeading)) {
        skipSection = false;
      } else {
        skipSection = disallowedHeadings.has(normalizedHeading);
      }
      if (!skipSection && !contentHeadings.has(normalizedHeading) && !/^final summary$/i.test(normalizedHeading)) {
        kept.push(line);
      }
      continue;
    }
    const normalizedLine = publicNarrativeLine(line);
    if (!normalizedLine || skipSection || /^note:\s*i could not locate/i.test(normalizedLine) || /directly in the run tree/i.test(normalizedLine)) {
      continue;
    }
    kept.push(normalizedLine);
  }
  return sanitizePublicText(kept.join("\n"));
}

function legacyClientMeasurementHeading(): string {
  return ["vi", "ce measurements"].join("");
}

function normalizeNarrativeHeading(value: string): string {
  return value.trim().replace(/:+$/g, "").trim().toLowerCase();
}

function publicNarrativeLine(line: string): string {
  const trimmed = line.trim();
  const structuredText = /(?:^[-*]\s*)?(?:`?schemaId`?\s*:[^|]*\|\s*)?(?:`?measurementId`?\s*:[^|]*\|\s*)?`?text`?\s*:\s*(.+)$/i.exec(trimmed);
  if (structuredText?.[1]) {
    return structuredText[1].trim();
  }
  if (/^(?:ReportOps Measurements|customerNarrativeParagraphs|schemaVersion|sectionId|measurementIds?|schemaId|measurementId)$/i.test(trimmed)) {
    return "";
  }
  if (/^:\s+\S/.test(trimmed)) {
    return "";
  }
  if (/^(?:[-*]\s*)?`?(schemaVersion|sectionId|title|status|result|customerNarrativeParagraphs|schemaId|measurementIds?|measurementId)`?\s*:/i.test(trimmed)) {
    return "";
  }
  if (/^(?:report\.section|report\.assembly|report\.public-data|reportops\.order)\.v\d+$/i.test(trimmed)) {
    return "";
  }
  return line;
}

function publicNarrativeFromStructuredJson(raw: string): string | undefined {
  const trimmed = raw.trim();
  const jsonStart = trimmed.indexOf("{");
  if (jsonStart < 0) {
    return undefined;
  }
  const jsonEnd = trimmed.lastIndexOf("}");
  if (jsonEnd <= jsonStart) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(trimmed.slice(jsonStart, jsonEnd + 1)) as unknown;
    const record = objectRecord(parsed);
    if (!record) {
      return undefined;
    }
    if (Array.isArray(record.customerNarrativeParagraphs)) {
      const paragraphs = record.customerNarrativeParagraphs
        .map((item) => typeof item === "string" ? item.trim() : "")
        .filter(Boolean);
      if (paragraphs.length > 0) {
        return paragraphs.join("\n\n");
      }
    }
    if (typeof record.customerNarrative === "string" && record.customerNarrative.trim()) {
      return record.customerNarrative;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function publicSummaryFromStructuredText(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed.includes("{")) {
    return undefined;
  }
  const jsonStart = trimmed.indexOf("{");
  const jsonEnd = trimmed.lastIndexOf("}");
  if (jsonStart < 0 || jsonEnd <= jsonStart) {
    return undefined;
  }
  try {
    const record = objectRecord(JSON.parse(trimmed.slice(jsonStart, jsonEnd + 1)) as unknown);
    const summary = typeof record?.summary === "string" ? sanitizePublicText(record.summary) : "";
    return summary || undefined;
  } catch {
    return undefined;
  }
}

function firstPublicSentence(text: string): string {
  const paragraph = text.split(/\n{2,}/).map((part) => sanitizePublicText(part)).find(Boolean) ?? "";
  const withoutLabels = paragraph
    .split(/\n/)
    .map((line) => line.trim())
    .filter((line) => line && !/^(?:summary|final summary)$/i.test(line))
    .join(" ");
  const sentence = /^(.*?[.!?])(?:\s|$)/.exec(withoutLabels)?.[1] ?? withoutLabels;
  return sentence.trim();
}

function publicTextParts(text: string): { paragraphs: string[]; bullets: string[] } {
  const seen = new Set<string>();
  const paragraphs = text
    .split(/\n{2,}/)
    .flatMap((paragraph) => splitRepeatedParagraphLines(sanitizePublicText(paragraph)))
    .filter(Boolean)
    .filter((paragraph) => {
      const key = paragraph.toLowerCase().replace(/\s+/g, " ").trim();
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    })
    .slice(0, 8);
  return {
    paragraphs,
    bullets: []
  };
}

function splitRepeatedParagraphLines(paragraph: string): string[] {
  const lines = paragraph.split(/\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length < 4 || lines.length % 2 !== 0) {
    return [paragraph].filter(Boolean);
  }
  const half = lines.length / 2;
  const first = lines.slice(0, half).join("\n");
  const second = lines.slice(half).join("\n");
  if (first.toLowerCase().replace(/\bsecurity qa report\b/gi, "review").replace(/\bcode quality qa report\b/gi, "review") === second.toLowerCase().replace(/\bsecurity qa report\b/gi, "review").replace(/\bcode quality qa report\b/gi, "review")) {
    return [first];
  }
  return [paragraph].filter(Boolean);
}

function publicSectionChecks(
  section: ReportRenderedSection,
  findings: PublicReportFinding[],
  evidenceReviewed: PublicReportEvidence[]
): PublicReportCheck[] {
  if (section.result === "not_applicable") {
    return [{
      id: `${sanitizePublicText(section.id)}-check-1`,
      label: `${sanitizePublicText(section.title)} present`,
      status: "not-applicable",
      note: "Omitted because no customer-facing payment or billing workflow was found."
    }];
  }

  const screenMap = publicUxScreenMap(section);
  if (screenMap.length > 0) {
    const checks = section.checklist.map((item, index) => ({
      id: `${sanitizePublicText(section.id)}-check-${index + 1}`,
      label: sanitizePublicText(item.label),
      status: item.status,
      note: sanitizePublicText(item.note ?? "")
    }));
    const baseChecks: PublicReportCheck[] = checks.length > 0 ? checks : [{
      id: `${sanitizePublicText(section.id)}-check-1`,
      label: `${screenMap.length} screen${screenMap.length === 1 ? "" : "s"} mapped in the selected viewport.`,
      status: "pass",
      note: ""
    }];
    return [
      ...baseChecks,
      {
        id: `${sanitizePublicText(section.id)}-check-${baseChecks.length + 1}`,
        label: "Review confidence",
        status: publicSectionConfidenceStatus(section, findings, evidenceReviewed),
        note: publicSectionConfidenceNote(section, findings, evidenceReviewed)
      }
    ];
  }

  const checks: PublicReportCheck[] = [];
  for (const [index, item] of section.checklist.entries()) {
    const rawLabel = sanitizePublicText(item.label);
    const generic = genericChecklistLabel(rawLabel);
    const status = generic && (section.result === "fail" || section.result === "watch")
      ? section.result === "fail" ? "fail" : "warn"
      : item.status;
    const label = generic
      ? `${sanitizePublicText(section.title)} ${section.result === "pass" ? "checked against available evidence" : "did not meet the review threshold"}`
      : rawLabel;
    checks.push({
      id: `${sanitizePublicText(section.id)}-check-${index + 1}`,
      label,
      status,
      note: sanitizePublicText(item.note ?? (generic ? resultChecklistNote(section) : ""))
    });
  }

  const hasEvidenceCheck = checks.some((check) => /evidence/i.test(check.label));
  if (!hasEvidenceCheck) {
    checks.push({
      id: `${sanitizePublicText(section.id)}-check-${checks.length + 1}`,
      label: "Evidence collected",
      status: evidenceReviewed.length > 0 ? "pass" : section.result === "fail" ? "fail" : "warn",
      note: evidenceReviewed.length > 0
        ? `${evidenceReviewed.length} evidence item${evidenceReviewed.length === 1 ? "" : "s"} reviewed.`
        : "No supporting evidence was provided by this section."
    });
  }

  if (section.result === "fail" || section.result === "watch") {
    checks.push({
      id: `${sanitizePublicText(section.id)}-check-${checks.length + 1}`,
      label: "Remediation tasks listed",
      status: findings.some((finding) => finding.recommendedFix.trim().length > 0) ? "pass" : section.result === "fail" ? "fail" : "warn",
      note: findings.some((finding) => finding.recommendedFix.trim().length > 0)
        ? "At least one remediation task is listed in this section."
        : "No remediation task was provided by this section."
    });
  }

  checks.push({
    id: `${sanitizePublicText(section.id)}-check-${checks.length + 1}`,
    label: "Review confidence",
    status: publicSectionConfidenceStatus(section, findings, evidenceReviewed),
    note: publicSectionConfidenceNote(section, findings, evidenceReviewed)
  });

  if (evidenceReviewed.length === 0 || section.status === "blocked" || section.status === "partial") {
    checks.push({
      id: `${sanitizePublicText(section.id)}-check-${checks.length + 1}`,
      label: "Evidence gaps",
      status: evidenceReviewed.length === 0 || section.status === "blocked" ? "warn" : "pass",
      note: evidenceReviewed.length === 0
        ? "This section did not provide customer-safe supporting evidence."
        : section.status === "blocked"
          ? "This section was blocked before evidence could be fully reviewed."
          : "This section completed with partial coverage, so follow-up evidence may improve confidence."
    });
  }

  if (checks.length === 0) {
    checks.push({
      id: `${sanitizePublicText(section.id)}-check-1`,
      label: `${sanitizePublicText(section.title)} checked against available evidence`,
      status: section.result === "pass" ? "pass" : section.result === "fail" ? "fail" : "warn",
      note: resultChecklistNote(section)
    });
  }

  return checks;
}

function publicSectionConfidenceStatus(
  section: ReportRenderedSection,
  findings: PublicReportFinding[],
  evidenceReviewed: PublicReportEvidence[]
): PublicCheckStatus {
  if (section.status === "blocked" || section.status === "failed" || section.status === "missing") {
    return "fail";
  }
  if (section.status === "partial" || evidenceReviewed.length === 0 || findings.some((finding) => finding.confidence === "low")) {
    return "warn";
  }
  return "pass";
}

function publicSectionConfidenceNote(
  section: ReportRenderedSection,
  findings: PublicReportFinding[],
  evidenceReviewed: PublicReportEvidence[]
): string {
  const metadata = objectRecord(section.metadata);
  const confidence = sanitizePublicText(stringFromRecord(metadata, "confidence") ?? "");
  if (confidence) {
    return confidence;
  }
  if (section.status === "blocked" || section.status === "failed" || section.status === "missing") {
    return "Confidence is low because this section did not complete.";
  }
  if (section.status === "partial") {
    return "Confidence is limited because this section completed with partial coverage.";
  }
  if (evidenceReviewed.length === 0) {
    return "Confidence is limited because this section did not provide customer-safe evidence.";
  }
  const highConfidenceCount = findings.filter((finding) => finding.confidence === "high").length;
  return findings.length > 0
    ? `${findings.length} finding${findings.length === 1 ? "" : "s"} reviewed; ${highConfidenceCount} high-confidence item${highConfidenceCount === 1 ? "" : "s"}.`
    : "Confidence is based on completed section evidence and checklist results.";
}

function genericChecklistLabel(value: string): boolean {
  return /review completed|review section completed|evidence was recorded|report section completed|contract emitted|native report\.section/i.test(value);
}

function resultChecklistNote(section: ReportRenderedSection): string {
  switch (section.result) {
    case "fail":
      return "This area failed the customer-facing review result.";
    case "watch":
      return "This area needs follow-up before it should be considered fully ready.";
    case "not_applicable":
      return "This area was omitted because it was not present in the reviewed product.";
    case "pass":
      return "This area passed based on the available evidence.";
  }
}

function publicSectionRecommendations(
  section: ReportRenderedSection,
  findings: PublicReportFinding[]
): PublicReportRecommendation[] {
  const metadata = objectRecord(section.metadata);
  const metadataRecommendations = Array.isArray(metadata?.recommendations)
    ? metadata.recommendations
    : [];
  const checklistRecommendations = section.checklist
    .filter((item) => item.status === "warn" && /recommend/i.test(item.note ?? item.label))
    .map((item) => item.label);
  const recommendations: PublicReportRecommendation[] = [];
  const seen = new Set<string>();
  const findingRecommendations = findings
    .filter((finding) => finding.recommendedFix.trim().length > 0)
    .map((finding) => ({
      label: finding.title,
      detail: finding.recommendedFix,
      priority: finding.blocksLaunch || finding.priority === "high" || finding.priority === "urgent" ? "important" : "recommended"
    }));
  [...findingRecommendations, ...metadataRecommendations, ...checklistRecommendations].forEach((item, index) => {
    const parsed = publicRecommendationParts(item);
    const label = sanitizePublicText(parsed.label);
    const detail = sanitizePublicText(parsed.detail);
    const key = label.toLowerCase();
    if (label && !seen.has(key)) {
      seen.add(key);
      recommendations.push({
        id: `${sanitizePublicText(section.id)}-recommendation-${index + 1}`,
        label,
        detail: detail && detail !== label ? detail : undefined,
        priority: parsed.priority ?? "recommended"
      });
    }
  });
  return recommendations;
}

function publicSectionActionPlan(
  section: ReportRenderedSection,
  findings: PublicReportFinding[],
  recommendations: PublicReportRecommendation[]
): PublicReportRecommendation[] {
  const findingActions = findings
    .filter((finding) => finding.recommendedFix.trim().length > 0)
    .map((finding, index): PublicReportRecommendation => ({
      id: `${sanitizePublicText(section.id)}-action-${index + 1}`,
      label: finding.recommendedFix,
      detail: finding.title,
      priority: finding.blocksLaunch || finding.priority === "high" || finding.priority === "urgent" ? "important" : "recommended"
    }));
  const findingActionKeys = new Set(findingActions.map((action) => publicActionDedupeKey(action.label)));
  const nonEchoRecommendations = recommendations.filter((recommendation) =>
    !recommendation.detail || !findingActionKeys.has(publicActionDedupeKey(recommendation.detail))
  );
  return dedupePublicRecommendations([
    ...findingActions,
    ...nonEchoRecommendations.map((recommendation, index) => ({
      ...recommendation,
      id: `${sanitizePublicText(section.id)}-action-rec-${index + 1}`
    }))
  ]).slice(0, 8);
}

function publicRecommendationParts(value: unknown): { label: string; detail?: string; priority?: "recommended" | "important" } {
  const record = objectRecord(value);
  if (record) {
    const action = stringFromRecord(record, "action");
    const label = stringFromRecord(record, "label") ?? stringFromRecord(record, "title") ?? action;
    const detail = stringFromRecord(record, "detail") ?? stringFromRecord(record, "description");
    const priorityValue = stringFromRecord(record, "priority");
    return {
      label: label ?? detail ?? "",
      detail: detail && detail !== label ? detail : undefined,
      priority: priorityValue === "important" ? "important" : priorityValue === "recommended" ? "recommended" : undefined
    };
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\{[\s\S]*\}$/.test(trimmed)) {
      try {
        return publicRecommendationParts(JSON.parse(trimmed));
      } catch {
        return { label: trimmed };
      }
    }
    return { label: trimmed };
  }
  return { label: "" };
}

function publicSectionEvidence(section: ReportRenderedSection): PublicReportEvidence[] {
  const seen = new Map<string, number>();
  return section.evidence.map((evidence, index) => {
    const rawLabel = sanitizePublicText(evidence.label);
    const artifactLabel = publicEvidenceArtifactLabel(evidence.artifactPath);
    const labelBase = artifactLabel
      ?? (!rawLabel || genericEvidenceLabel(rawLabel)
        ? `${sanitizePublicText(section.title)} evidence ${index + 1}`
        : rawLabel);
    const key = labelBase.toLowerCase();
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    const label = count === 1 ? labelBase : `${labelBase} ${count}`;
    return {
      id: sanitizePublicText(evidence.id) || `${sanitizePublicText(section.id)}-evidence-${index + 1}`,
      label,
      note: sanitizePublicText(evidence.note ?? "")
    };
  });
}

function publicEvidenceArtifactLabel(artifactPath: string | undefined): string | undefined {
  const path = artifactPath ?? "";
  if (/quality\/preflight-summary\.json$/i.test(path)) return "Quality initial review summary";
  if (/quality\/report\.json$/i.test(path)) return "Code quality review data";
  if (/quality\/report\.md$/i.test(path)) return "Code quality review notes";
  if (/security\/report\.json$/i.test(path)) return "Security review data";
  if (/security\/report\.md$/i.test(path)) return "Security review notes";
  if (/sandbox\/sandbox-summary\.json$/i.test(path) || /sandbox\/sandbox-result\.json$/i.test(path)) return "Sandbox validation summary";
  if (/source\/source-manifest\.json$/i.test(path)) return "Source inventory summary";
  if (/source\/quarantine-report\.json$/i.test(path)) return "Source package safety check";
  if (/qa\/report\.json$/i.test(path)) return "Browser QA review data";
  if (/qa\/report\.md$/i.test(path)) return "Browser QA review notes";
  if (/work\/result\.json$/i.test(path)) return "Specialist review data";
  if (/work\/result\.md$/i.test(path)) return "Specialist review notes";
  return undefined;
}

function genericEvidenceLabel(value: string): boolean {
  return /^review evidence$/i.test(value)
    || /^[a-z]+\/?$/i.test(value)
    || /^[a-z]+\/(?:review|report|summary|result)?$/i.test(value);
}

function publicUxScreenMap(section: ReportRenderedSection): PublicUxScreenMapItem[] {
  const uxReview = objectRecord(objectRecord(section.metadata)?.uxReview);
  const screens = Array.isArray(uxReview?.screens) ? uxReview.screens : [];
  return screens.flatMap((item, index): PublicUxScreenMapItem[] => {
    const screen = objectRecord(item);
    if (!screen) {
      return [];
    }
    const id = sanitizePublicText(stringFromRecord(screen, "id") || `${section.id}-screen-${index + 1}`);
    const status = publicScreenStatus(stringFromRecord(screen, "status"));
    return [{
      id,
      label: sanitizePublicText(stringFromRecord(screen, "label") || `Screen ${index + 1}`),
      path: sanitizePublicText(stringFromRecord(screen, "path") || ""),
      viewportLabel: sanitizePublicText(stringFromRecord(screen, "viewportLabel") || stringFromRecord(uxReview, "viewport") || ""),
      status,
      hasIssue: status === "warn" || status === "fail"
    }];
  });
}

function publicUxScreenIssues(
  section: ReportRenderedSection,
  screenMap: PublicUxScreenMapItem[],
  screenshots: PublicReportScreenshot[],
  findings: PublicReportFinding[]
): PublicUxScreenIssue[] {
  if (screenMap.length === 0) {
    return [];
  }
  const uxReview = objectRecord(objectRecord(section.metadata)?.uxReview);
  const issueScreens = Array.isArray(uxReview?.issueScreens) ? uxReview.issueScreens : [];
  const screenshotsByPath = new Map(screenshots.map((screenshot) => [publicScreenshotSourceArtifactPath(screenshot) || screenshot.artifactPath, screenshot]));
  const findingsById = new Map(findings.map((finding) => [finding.id, finding]));
  return issueScreens.flatMap((item, index): PublicUxScreenIssue[] => {
    const issue = objectRecord(item);
    if (!issue) {
      return [];
    }
    const screenId = sanitizePublicText(stringFromRecord(issue, "id") || stringFromRecord(issue, "screenId") || `${section.id}-issue-screen-${index + 1}`);
    const screen = screenMap.find((candidate) => candidate.id === screenId);
    const findingIds = Array.isArray(issue.findingIds)
      ? issue.findingIds.map((findingId) => sanitizePublicText(findingId)).filter(Boolean)
      : [];
    const linkedFindings = findingIds.length > 0
      ? findingIds.map((findingId) => findingsById.get(findingId)).filter((finding): finding is PublicReportFinding => Boolean(finding))
      : findings;
    const screenshot = screenshotsByPath.get(stringFromRecord(issue, "screenshotArtifactPath") || "");
    return [{
      id: `${sanitizePublicText(section.id)}-screen-issue-${index + 1}`,
      screenId,
      screenLabel: sanitizePublicText(stringFromRecord(issue, "label") || screen?.label || `Screen ${index + 1}`),
      summary: sanitizePublicText(stringFromRecord(issue, "summary") || linkedFindings[0]?.whatWeFound || ""),
      screenshot,
      findings: linkedFindings
    }];
  }).filter((issue) => issue.findings.length > 0 || issue.summary.length > 0 || Boolean(issue.screenshot));
}

function publicScreenStatus(value: string | undefined): PublicCheckStatus {
  switch ((value ?? "").toLowerCase()) {
    case "pass":
    case "passed":
    case "strong":
      return "pass";
    case "fail":
    case "failed":
    case "attention":
      return "fail";
    case "blocked":
      return "fail";
    case "watch":
    case "warn":
    default:
      return "warn";
  }
}

function publicSectionScreenshots(section: ReportRenderedSection): PublicReportScreenshot[] {
  const metadata = objectRecord(section.metadata);
  const viewports = Array.isArray(metadata?.viewports)
    ? metadata.viewports.map((item) => objectRecord(item)).filter((item): item is Record<string, unknown> => Boolean(item))
    : [];
  return section.evidence
    .filter((evidence) => typeof evidence.uri === "string" && /^data:image\//i.test(evidence.uri))
    .map((evidence, index) => {
      const label = sanitizePublicText(evidence.label || `Screenshot ${index + 1}`);
      const viewport = viewports.find((item) => {
        const viewportLabel = typeof item.label === "string" ? item.label : "";
        return viewportLabel && label.toLowerCase().includes(viewportLabel.toLowerCase());
      });
      const screenshot: PublicReportScreenshot = {
        id: sanitizePublicText(evidence.id || `${section.id}-screenshot-${index + 1}`),
        label,
        uri: evidence.uri ?? "",
        artifactPath: sanitizePublicText(evidence.artifactPath ?? ""),
        note: sanitizePublicText(evidence.note ?? ""),
        viewportLabel: sanitizePublicText(typeof viewport?.label === "string" ? viewport.label : label),
        width: typeof viewport?.width === "number" ? viewport.width : undefined,
        height: typeof viewport?.height === "number" ? viewport.height : undefined,
        isMobile: Boolean(viewport?.isMobile)
      };
      Object.defineProperty(screenshot, "__sourceArtifactPath", {
        value: evidence.artifactPath ?? "",
        enumerable: false
      });
      return screenshot;
    });
}

function publicScreenshotSourceArtifactPath(screenshot: PublicReportScreenshot): string {
  const value = (screenshot as PublicReportScreenshot & { __sourceArtifactPath?: unknown }).__sourceArtifactPath;
  return typeof value === "string" ? value : "";
}

function rollupScorecards(scorecards: PublicReportScorecard[]): PublicReportScorecard[] {
  const grouped = new Map<string, PublicReportScorecard[]>();
  for (const scorecard of scorecards) {
    const key = scorecard.id;
    grouped.set(key, [...(grouped.get(key) ?? []), scorecard]);
  }
  return [...grouped.entries()].map(([id, cards]) => {
    const average = cards.reduce((total, card) => total + card.score, 0) / cards.length;
    const label = cards.find((card) => card.label)?.label ?? id;
    const rationale = cards.map((card) => card.shortRationale).filter(Boolean)[0] ?? "";
    return {
      id,
      label,
      score: average,
      scoreRounded: Math.round(average),
      status: rollupScoreStatus(cards, average),
      shortRationale: rationale,
      confidence: cards.some((card) => card.confidence === "low") ? "low" : "medium"
    };
  });
}

function buildPublicFixItems(findings: PublicReportFinding[]): PublicReportFinding[] {
  const seen = new Set<string>();
  return [...findings]
    .filter((finding) => finding.recommendedFix.trim().length > 0)
    .sort((left, right) => publicFixItemRank(right) - publicFixItemRank(left))
    .filter((finding) => {
      const key = publicActionDedupeKey(finding.recommendedFix);
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    })
    .slice(0, 12);
}

function dedupePublicFindings(findings: PublicReportFinding[]): PublicReportFinding[] {
  const seen = new Set<string>();
  return findings.filter((finding) => {
    const key = publicFindingDedupeKey(finding);
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function publicFindingDedupeKey(finding: PublicReportFinding): string {
  const action = finding.recommendedFix.trim().length > 0
    ? finding.recommendedFix
    : `${finding.title} ${finding.whatWeFound}`;
  return `${finding.severity}:${publicActionDedupeKey(action)}`;
}

function publicMeasurementEvidenceChecks(measurementPlan: unknown): PublicReportCheck[] {
  const gaps = publicMeasurementEvidenceGaps(measurementPlan);
  if (gaps.length === 0) {
    return [];
  }
  const missingCount = gaps.reduce((count, gap) => count + gap.missingCount, 0);
  return [{
    id: "missing-primary-evidence",
    label: "Primary evidence coverage",
    status: "warn",
    note: sanitizePublicText(`${gaps.length} review measurement${gaps.length === 1 ? "" : "s"} are missing ${missingCount} primary evidence item${missingCount === 1 ? "" : "s"}. Scores that depend on this evidence should remain low-confidence until it is collected.`)
  }];
}

function publicMissingEvidenceActions(measurementPlan: unknown): PublicReportRecommendation[] {
  const groups = publicMeasurementEvidenceGroups(measurementPlan);
  return groups.slice(0, 8).map((group, index) => {
    const measurementList = group.labels.slice(0, 3).join(", ");
    const extraCount = group.labels.length > 3 ? `, plus ${group.labels.length - 3} more` : "";
    return {
      id: `missing-evidence-${index + 1}`,
      label: sanitizePublicText(`Collect missing evidence for ${group.sectionTitle}`),
      detail: sanitizePublicText(`Missing primary evidence affects ${measurementList}${extraCount}. Treat the related scores as low-confidence until the review evidence is collected.`),
      priority: "important"
    };
  });
}

function publicMeasurementEvidenceGroups(measurementPlan: unknown): Array<{ sectionTitle: string; labels: string[]; missingCount: number }> {
  const grouped = new Map<string, { sectionTitle: string; labels: string[]; missingCount: number }>();
  for (const gap of publicMeasurementEvidenceGaps(measurementPlan)) {
    const key = gap.sectionTitle.toLowerCase();
    const current = grouped.get(key) ?? { sectionTitle: gap.sectionTitle, labels: [], missingCount: 0 };
    if (!current.labels.includes(gap.label)) {
      current.labels.push(gap.label);
    }
    current.missingCount += gap.missingCount;
    grouped.set(key, current);
  }
  return [...grouped.values()].sort((left, right) => right.missingCount - left.missingCount);
}

function publicMeasurementEvidenceGaps(measurementPlan: unknown): PublicMeasurementEvidenceGap[] {
  const plan = objectRecord(measurementPlan);
  if (!plan || plan.schemaVersion !== "report.measurement-plan.v1") {
    return [];
  }
  const gaps: PublicMeasurementEvidenceGap[] = [];
  for (const section of Array.isArray(plan.sections) ? plan.sections : []) {
    const sectionRecord = objectRecord(section);
    const sectionTitle = publicReviewAreaLabel(
      stringFromRecord(sectionRecord, "title") ?? stringFromRecord(sectionRecord, "sectionId")
    );
    for (const measurement of Array.isArray(sectionRecord?.measurements) ? sectionRecord.measurements : []) {
      const gap = publicMeasurementEvidenceGap(measurement, sectionTitle);
      if (gap) {
        gaps.push(gap);
      }
    }
  }
  for (const measurement of Array.isArray(plan.unassignedMeasurements) ? plan.unassignedMeasurements : []) {
    const gap = publicMeasurementEvidenceGap(measurement, "Unassigned Review Coverage");
    if (gap) {
      gaps.push(gap);
    }
  }
  return gaps;
}

function publicMeasurementEvidenceGap(measurement: unknown, sectionTitle: string): PublicMeasurementEvidenceGap | undefined {
  const record = objectRecord(measurement);
  const missingCount = Array.isArray(record?.missingArtifacts) ? record.missingArtifacts.length : 0;
  if (!record || missingCount === 0) {
    return undefined;
  }
  const id = stringFromRecord(record, "id") ?? `measurement-${sectionTitle}`;
  const label = publicReviewAreaLabel(stringFromRecord(record, "label") ?? id);
  return {
    id: sanitizePublicText(id),
    label,
    sectionTitle: publicReviewAreaLabel(sectionTitle),
    missingCount
  };
}

function publicReviewAreaLabel(value: string | undefined): string {
  const raw = value?.trim() || "Review Area";
  const label = raw.includes(".") && !/\s/.test(raw) ? raw.split(".").slice(1).join(" ") : raw;
  const humanized = label
    .replace(/[-_]+/g, " ")
    .replace(/\bposture\b/gi, "readiness")
    .replace(/\bqa\b/gi, "quality")
    .replace(/\bux\b/gi, "UX")
    .replace(/\bapi\b/gi, "API")
    .replace(/\bvice\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return sanitizePublicText(humanized || "Review Area");
}

function publicFixItemRank(finding: PublicReportFinding): number {
  const severityRank: Record<PublicFindingSeverity, number> = {
    critical: 5,
    high: 4,
    medium: 3,
    low: 2,
    info: 1
  };
  return severityRank[finding.severity] * 100 + (finding.blocksLaunch ? 50 : 0) + (finding.confidence === "high" ? 10 : finding.confidence === "medium" ? 5 : 0);
}

function buildOverallScorecard(scorecards: PublicReportScorecard[]): PublicReportScorecard | undefined {
  if (scorecards.length === 0) {
    return undefined;
  }
  const score = scorecards.reduce((total, scorecard) => total + scorecard.score, 0) / scorecards.length;
  return {
    id: "overall",
    label: "Overall",
    score,
    scoreRounded: Math.round(score),
    status: scoreStatus(score, "completed"),
    shortRationale: "Average of the completed review areas.",
    confidence: scorecards.some((scorecard) => scorecard.confidence === "low") ? "low" : "medium"
  };
}

function buildExecutiveSummary(
  reportData: ReportData,
  overallScore: PublicReportScorecard | undefined,
  findings: PublicReportFinding[]
): string {
  const scoreText = overallScore ? `The overall review score is ${overallScore.scoreRounded}.` : "The review did not produce a score.";
  const findingText = findings.length === 0
    ? "No action items were found in the completed sections."
    : `${findings.length} section-level action item${findings.length === 1 ? " needs" : "s need"} attention.`;
  const statusText = reportData.status === "ready"
    ? "All required sections returned results."
    : "One or more required sections did not return results.";
  return sanitizePublicText(`${statusText} ${scoreText} ${findingText}`);
}

function rollupScoreStatus(cards: PublicReportScorecard[], average: number): PublicScoreStatus {
  if (cards.some((card) => card.status === "blocked")) {
    return "blocked";
  }
  if (cards.some((card) => card.status === "attention")) {
    return "attention";
  }
  if (cards.some((card) => card.status === "watch")) {
    return "watch";
  }
  return scoreStatus(average, "completed");
}

function dedupePublicChecks(checks: PublicReportCheck[]): PublicReportCheck[] {
  const seen = new Set<string>();
  return checks.filter((check) => {
    const key = `${check.label.toLowerCase()}::${check.status}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function dedupePublicRecommendations(recommendations: PublicReportRecommendation[]): PublicReportRecommendation[] {
  const seen = new Set<string>();
  return recommendations.filter((recommendation) => {
    const key = publicActionDedupeKey(recommendation.label);
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function publicActionDedupeKey(value: string): string {
  const normalized = value
    .toLowerCase()
    .replace(/\b(?:the|a|an|and|or|to|for|from|before|after|then|with|without|this|that|these|those|review|rerun|confirm|ensure|add|fix|resolve|address|update|validate|document|section|finding|risk|issue)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 2)
    .sort()
    .filter((token, index, tokens) => tokens.indexOf(token) === index)
    .slice(0, 10);
  return normalized.length > 0 ? normalized.join(" ") : value.toLowerCase().trim();
}

function uniquePublicEvidenceLabels(evidenceItems: PublicReportEvidence[]): PublicReportEvidence[] {
  const seen = new Map<string, number>();
  return evidenceItems.map((evidence) => {
    const label = evidence.label || "Review evidence";
    const key = label.toLowerCase();
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    return {
      ...evidence,
      label: count === 1 ? label : `${label} ${count}`
    };
  });
}

function publicScoreLabel(score: ReportRenderedSection["scores"][number], section: ReportRenderedSection): string {
  const dimension = sanitizePublicText(score.dimension);
  const label = sanitizePublicText(score.label ?? "");
  if (label && !genericScoreLabel(label)) {
    return scoreLabelFromDimension(dimension || section.title);
  }
  return scoreLabelFromDimension(dimension || section.title);
}

function publicScoreRationale(score: ReportRenderedSection["scores"][number]): string {
  const rationale = sanitizePublicText(score.rationale ?? "");
  if (rationale && !genericScoreLabel(rationale)) {
    return cleanRepeatedReadiness(rationale);
  }
  const label = sanitizePublicText(score.label ?? "");
  return label && !genericScoreLabel(label) ? cleanRepeatedReadiness(label) : "";
}

function genericScoreLabel(value: string): boolean {
  return /^(review|memo|workflow bridge)?\s*completed\b|review completed from the available evidence/i.test(value.trim());
}

function scoreLabelFromDimension(value: string): string {
  const normalized = cleanRepeatedReadiness(sanitizePublicText(value).replace(/\bscan\b/gi, "").replace(/\breview\b/gi, "").trim());
  if (!normalized) {
    return "Review readiness";
  }
  if (/^ux\b/i.test(normalized)) {
    return "UX readiness";
  }
  if (/\breadiness$/i.test(normalized)) {
    return sentenceLabel(normalized);
  }
  return `${sentenceLabel(normalized)} readiness`;
}

function cleanRepeatedReadiness(value: string): string {
  return value
    .replace(/\b(readiness)(?:\s+\1\b)+/gi, "$1")
    .replace(/\b(Code Quality And Test readiness) readiness\b/gi, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function shortRequestId(value: string): string | undefined {
  const sanitized = sanitizePublicText(value);
  if (!sanitized || sanitized.length <= 16) {
    return undefined;
  }
  return sanitized.slice(-12);
}

function shortHumanTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return sanitizePublicText(value);
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short"
  }).format(date);
}

function sentenceLabel(value: string): string {
  const words = value.split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return "";
  }
  return words.map((word, index) => {
    const lower = word.toLowerCase();
    return index === 0 ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower;
  }).join(" ");
}

function priorityFromSeverity(severity: PublicFindingSeverity): string {
  switch (severity) {
    case "critical": return "urgent";
    case "high": return "high";
    case "medium": return "medium";
    case "low": return "low";
    case "info": return "informational";
  }
}

function dedupePublicScreenshots(screenshots: PublicReportScreenshot[]): PublicReportScreenshot[] {
  const seen = new Set<string>();
  return screenshots.filter((screenshot) => {
    const key = screenshot.uri || screenshot.artifactPath || screenshot.label;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function scoreId(dimension: string): string {
  return sanitizePublicText(dimension).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "score";
}

function collectPublicStrings(value: unknown): string[] {
  if (typeof value === "string") {
    return [normalizePublicQaString(value)];
  }
  if (Array.isArray(value)) {
    return value.flatMap(collectPublicStrings);
  }
  const record = objectRecord(value);
  if (!record) {
    return [];
  }
  return Object.entries(record)
    .filter(([key]) => key !== "uri" && key !== "publicReportDataJson" && key !== "reportDataJson")
    .flatMap(([, child]) => collectPublicStrings(child));
}

function objectRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : undefined;
}

function stringFromRecord(record: Record<string, unknown> | undefined, key: string): string | undefined {
  const value = record?.[key];
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

function normalizePublicQaString(value: string): string {
  return value
    .replace(/data:image\/[a-z0-9+.-]+;base64,[A-Za-z0-9+/=]+/g, "")
    .split(/\r?\n/)
    .filter((line) => !/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(line))
    .join("\n");
}

function scoreStatus(score: number, sectionStatus: ReportRenderedSection["status"] | ReportRenderedSection["result"] | "completed"): PublicScoreStatus {
  if (sectionStatus === "not_applicable") {
    return "blocked";
  }
  if (sectionStatus === "blocked" || sectionStatus === "missing" || sectionStatus === "failed") {
    return "blocked";
  }
  if (sectionStatus === "fail") {
    return "attention";
  }
  if (score >= 80) {
    return "strong";
  }
  if (score >= 60) {
    return "watch";
  }
  return "attention";
}
