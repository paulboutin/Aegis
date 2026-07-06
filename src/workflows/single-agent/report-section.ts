import { reportSectionSchema, type ReportSection } from "../../report-automation";
import type { RunRecord } from "../../shared/types";
import type { WorkspaceManager } from "../../workspace";

interface ArtifactBackedDependencySection {
  sectionId: string;
  title: string;
  status?: string;
  summary?: string;
  findings: Array<{
    severity?: ReportSection["findings"][number]["severity"];
    title: string;
    recommendation?: string;
  }>;
  scores: Array<{
    dimension: string;
    score?: number;
  }>;
}

async function readJsonArtifact<T>(run: RunRecord, workspace: WorkspaceManager, artifactPath: string): Promise<T | undefined> {
  try {
    return JSON.parse(await workspace.readArtifact(run, artifactPath)) as T;
  } catch {
    return undefined;
  }
}

function numberFromUnknown(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim().length > 0 && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function buildSingleAgentReportSection(run: RunRecord, resultMarkdown: string, artifacts: string[], resultPayload?: unknown): ReportSection {
  const title = reportSectionTitleFromGoal(run.goal);
  const sectionId = reportSectionIdFromGoal(run.goal) ?? slugReportSectionTitle(title);
  const structuredSection = extractStructuredReportSection(resultMarkdown, {
    sectionId,
    title,
    runId: run.id,
    producer: run.workflowTemplateId
  });
  if (structuredSection) {
    return structuredSection;
  }
  const payloadSection = normalizeSingleAgentPayloadReportSection(resultPayload, {
    sectionId,
    title,
    runId: run.id,
    producer: run.workflowTemplateId,
    artifacts
  });
  if (payloadSection) {
    return payloadSection;
  }
  const summary = firstMeaningfulLine(resultMarkdown) ?? `${title} completed.`;
  const evidenceArtifacts = preferredReportSectionEvidence(artifacts);
  const evidenceRefs = evidenceArtifacts.map((_artifactPath, index) => `evidence-${index + 1}`);
  return {
    schemaVersion: "report.section.v1",
    sectionId,
    title,
    status: "completed",
    result: "pass",
    summary,
    narrative: resultMarkdown.trim() || summary,
    customerNarrative: resultMarkdown.trim() || summary,
    findings: [],
    evidence: evidenceArtifacts.map((artifactPath, index) => ({
      id: `evidence-${index + 1}`,
      label: artifactPath,
      artifactPath
    })),
    scores: [
      {
        dimension: title,
        score: 75,
        label: `${title} readiness`,
        rationale: "Completed from the available review evidence.",
        evidenceRefs
      }
    ],
    checklist: [
      {
        label: `${title} review completed and evidence was recorded.`,
        status: "pass",
        evidenceRefs
      }
    ],
    metadata: {
      producer: run.workflowTemplateId,
      runId: run.id
    }
  };
}

export async function buildSingleAgentAnalysisReportSection(
  run: RunRecord,
  workspace: WorkspaceManager,
  resultMarkdown: string,
  artifacts: string[],
  resultPayload?: unknown
): Promise<ReportSection> {
  const title = reportSectionTitleFromGoal(run.goal);
  const sectionId = reportSectionIdFromGoal(run.goal) ?? slugReportSectionTitle(title);
  const context = {
    sectionId,
    title,
    runId: run.id,
    producer: run.workflowTemplateId
  };
  const structuredSection = extractStructuredReportSection(resultMarkdown, context);
  if (structuredSection) {
    return structuredSection;
  }
  const payloadSection = normalizeSingleAgentPayloadReportSection(resultPayload, {
    ...context,
    artifacts
  });
  const payloadSectionReady = payloadSection
    && !isDeterministicSingleAgentFallback(resultMarkdown, resultPayload)
    && (!isReportSectionGoal(run.goal) || payloadSection.evidence.length > 0);
  if (payloadSectionReady) {
    return payloadSection;
  }
  const artifactSection = await buildArtifactBackedAnalysisReportSection(run, workspace, artifacts, context);
  if (artifactSection) {
    return artifactSection;
  }
  return payloadSection ?? buildSingleAgentReportSection(run, resultMarkdown, artifacts, resultPayload);
}

async function buildArtifactBackedAnalysisReportSection(
  run: RunRecord,
  workspace: WorkspaceManager,
  artifacts: string[],
  context: { sectionId: string; title: string; runId: string; producer: string }
): Promise<ReportSection | undefined> {
  if (!isReportSectionGoal(run.goal)) {
    return undefined;
  }
  const available = new Set(artifacts);
  const sourceManifest = await readOptionalJsonArtifact<Record<string, unknown>>(run, workspace, "source/source-manifest.json", available);
  const quarantine = await readOptionalJsonArtifact<Record<string, unknown>>(run, workspace, "source/quarantine-report.json", available);
  const preflight = await readOptionalJsonArtifact<Record<string, unknown>>(run, workspace, "quality/preflight-summary.json", available);
  const sandbox = await readOptionalJsonArtifact<Record<string, unknown>>(run, workspace, "sandbox/sandbox-summary.json", available);
  const databaseAccess = await readOptionalJsonArtifact<Record<string, unknown>>(run, workspace, "database/access-request.json", available);
  const databaseSchema = await readOptionalJsonArtifact<Record<string, unknown>>(run, workspace, "database/schema-summary.json", available);
  if (!sourceManifest && !quarantine && !preflight && !sandbox && !databaseAccess && !databaseSchema) {
    return undefined;
  }

  const dependencySections = artifactBackedDependencySectionsFromGoal(run.goal);
  const sourceRecord = asRecord(preflight?.source) ?? sourceManifest ?? quarantine ?? {};
  const dimensions = Array.isArray(preflight?.dimensions) ? preflight.dimensions.filter(isRecord) : [];
  const evidence = artifactBackedReportEvidence(available, dependencySections);
  const evidenceRefs = evidence.map((item) => item.id).slice(0, 8);
  const artifactEvidenceRefs = evidence
    .filter((item) => item.artifactPath || item.uri)
    .map((item) => item.id)
    .slice(0, 8);
  const fileCount = numberFromUnknown(sourceRecord.fileCount) ?? numberFromUnknown(sourceManifest?.fileCount) ?? numberFromUnknown(quarantine?.fileCount) ?? 0;
  const languages = artifactLanguageLabels(sourceRecord.languages ?? sourceManifest?.languages ?? quarantine?.languages);
  const sandboxStatus = typeof sandbox?.status === "string" ? sandbox.status : undefined;
  const quarantineFindings = artifactFindingStrings(quarantine?.findings, 5);
  const sectionProfile = artifactBackedSectionProfile(context.sectionId, context.title);
  const hasNetworkEvidence = artifactBackedHasRuntimeNetworkEvidence(available);
  const findings = artifactBackedSectionFindings({
    sectionId: context.sectionId,
    evidenceRefs,
    dimensions,
    fileCount,
    languages,
    sandboxStatus,
    quarantineFindings,
    databaseAccess,
    databaseSchema,
    hasNetworkEvidence,
    dependencySections
  });
  const result = artifactBackedSectionResult(findings, sandboxStatus, context.sectionId);
  const status: ReportSection["status"] = sandboxStatus === "failed" || findings.some((finding) => artifactBackedFindingMeansPartialSection(finding.id))
    ? "partial"
    : "completed";
  const score = artifactBackedSectionScore(context.sectionId, dimensions, findings, sandboxStatus, dependencySections);
  const summary = artifactBackedSectionSummary(context.sectionId, context.title, {
    fileCount,
    languages,
    dimensions,
    sandboxStatus,
    quarantineFindings,
    dependencySections
  });
  const customerNarrativeParagraphs = [
    summary,
    artifactBackedSectionNarrative(context.sectionId, {
      dimensions,
      sandboxStatus,
      databaseAccess,
      databaseSchema,
      hasNetworkEvidence,
      dependencySections
    })
  ].filter((paragraph): paragraph is string => Boolean(paragraph));

  return reportSectionSchema.parse({
    schemaVersion: "report.section.v1",
    sectionId: context.sectionId,
    title: context.title,
    status,
    result,
    summary,
    narrative: customerNarrativeParagraphs.join("\n\n"),
    customerNarrative: customerNarrativeParagraphs.join("\n\n"),
    customerNarrativeParagraphs,
    findings,
    evidence,
    scores: [{
      dimension: sectionProfile.dimension,
      score,
      label: sectionProfile.scoreLabel,
      rationale: artifactBackedScoreRationale(score, findings, sandboxStatus),
      evidenceRefs: artifactEvidenceRefs
    }],
    checklist: artifactBackedChecklist({
      fileCount,
      dimensions,
      sandboxStatus,
      databaseAccess,
      databaseSchema,
      hasNetworkEvidence,
      evidenceRefs: artifactEvidenceRefs
    }),
    metadata: {
      producer: "artifact-backed-single-agent-analysis",
      runId: context.runId,
      sourceProducer: context.producer,
      sourceArtifacts: evidence.map((item) => item.artifactPath).filter(Boolean),
      dependencySections: dependencySections.map((dependency) => ({
        sectionId: dependency.sectionId,
        title: dependency.title,
        status: dependency.status,
        findingCount: dependency.findings.length,
        scoreCount: dependency.scores.length
      })),
      confidence: status === "completed" ? "medium" : "low"
    }
  });
}

function artifactBackedHasRuntimeNetworkEvidence(available: Set<string>): boolean {
  return [
    "qa/network-observations.json",
    "performance/network-observations.json",
    "performance/report.json",
    "browser/network-observations.json"
  ].some((artifactPath) => available.has(artifactPath));
}

function isReportSectionGoal(goal: string): boolean {
  return /\breport\.section\.v1\b/i.test(goal) || /^Report section (?:ID|title):/im.test(goal);
}

function isDeterministicSingleAgentFallback(resultMarkdown: string, resultPayload?: unknown): boolean {
  const payload = asRecord(resultPayload);
  return /deterministic fallback single-agent response prepared/i.test(String(payload?.summary ?? "")) ||
    /This run used deterministic fallback mode/i.test(resultMarkdown) ||
    /Enable live models for model-backed specialist output/i.test(resultMarkdown);
}

async function readOptionalJsonArtifact<T>(
  run: RunRecord,
  workspace: WorkspaceManager,
  artifactPath: string,
  available: Set<string>
): Promise<T | undefined> {
  if (!available.has(artifactPath)) {
    return undefined;
  }
  return readJsonArtifact<T>(run, workspace, artifactPath);
}

function artifactBackedDependencySectionsFromGoal(goal: string): ArtifactBackedDependencySection[] {
  if (!/Completed dependency sections to synthesize from:/i.test(goal)) {
    return [];
  }
  const sections: ArtifactBackedDependencySection[] = [];
  let current: ArtifactBackedDependencySection | undefined;
  for (const line of goal.split(/\r?\n/)) {
    const header = /^-\s+(.+?)\s+\(([^)]+)\)\s+status:\s*([^,\n]+)(?:,\s*run:\s*(\S+))?/i.exec(line.trimEnd());
    if (header) {
      current = {
        title: header[1]?.trim() ?? "Dependency section",
        sectionId: header[2]?.trim() ?? "dependency",
        status: header[3]?.trim(),
        findings: [],
        scores: []
      };
      sections.push(current);
      continue;
    }
    if (!current) {
      continue;
    }
    const summary = /^\s*Summary:\s*(.+)$/i.exec(line);
    if (summary) {
      current.summary = summary[1]?.trim();
      continue;
    }
    const scores = /^\s*Scores:\s*(.+)$/i.exec(line);
    if (scores) {
      current.scores.push(...artifactBackedDependencyScores(scores[1] ?? ""));
      continue;
    }
    const finding = /^\s*-\s*(critical|high|medium|low|info):\s*(.+?)(?:\s+Recommendation:\s*(.+))?$/i.exec(line);
    if (finding) {
      current.findings.push({
        severity: normalizeReportSeverity(finding[1]),
        title: (finding[2] ?? "Dependency finding").trim(),
        recommendation: finding[3]?.trim()
      });
    }
  }
  return sections.slice(0, 8);
}

function artifactBackedDependencyScores(value: string): ArtifactBackedDependencySection["scores"] {
  return value.split(";").map((item) => item.trim()).filter(Boolean).flatMap((item) => {
    const match = /^(.+?)\s+(\d+(?:\.\d+)?|n\/a)$/i.exec(item);
    if (!match) {
      return [];
    }
    const rawScore = Number(match[2]);
    return [{
      dimension: match[1]?.trim() || "Dependency score",
      score: Number.isFinite(rawScore) ? rawScore : undefined
    }];
  });
}

function normalizeReportSeverity(value: unknown): ReportSection["findings"][number]["severity"] {
  return value === "critical" || value === "high" || value === "medium" || value === "low" || value === "info"
    ? value
    : "info";
}

function artifactBackedReportEvidence(
  available: Set<string>,
  dependencySections: ArtifactBackedDependencySection[] = []
): ReportSection["evidence"] {
  const labels = new Map<string, string>([
    ["source/source-manifest.json", "Source inventory"],
    ["source/quarantine-report.json", "Source package safety check"],
    ["quality/preflight-summary.json", "Quality initial review summary"],
    ["quality/preflight-summary.md", "Quality initial review notes"],
    ["sandbox/sandbox-summary.json", "Sandbox validation summary"],
    ["sandbox/sandbox-result.json", "Sandbox validation result"],
    ["database/access-request.json", "Database access request"],
    ["database/schema-summary.json", "Database schema summary"],
    ["database/risk-notes.md", "Database risk notes"],
    ["qa/report.json", "Browser QA report"],
    ["qa/network-observations.json", "Network observations"]
  ]);
  const artifactEvidence = Array.from(labels.entries())
    .filter(([artifactPath]) => available.has(artifactPath))
    .map(([artifactPath, label], index) => ({
      id: `evidence-${index + 1}`,
      label,
      artifactPath,
      note: `Reviewed ${label.toLowerCase()}.`
    }));
  const dependencyEvidence = dependencySections.map((dependency, index) => ({
    id: `dependency-evidence-${index + 1}`,
    label: `Upstream ${dependency.title}`,
    note: `${dependency.title} contributed ${dependency.findings.length} finding${dependency.findings.length === 1 ? "" : "s"} and ${dependency.scores.length} score${dependency.scores.length === 1 ? "" : "s"} to this review.`
  }));
  return [...artifactEvidence, ...dependencyEvidence].slice(0, 16);
}

function artifactLanguageLabels(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item) => {
    if (typeof item === "string" && item.trim()) {
      return [item.trim()];
    }
    const record = asRecord(item);
    const language = looseStringFromRecord(record, "language");
    return language ? [language] : [];
  });
}

function artifactFindingStrings(value: unknown, limit: number): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.slice(0, limit).flatMap((item) => {
    if (typeof item === "string" && item.trim()) {
      return [item.trim()];
    }
    const record = asRecord(item);
    const summary = looseStringFromRecord(record, "summary") ?? looseStringFromRecord(record, "detail") ?? looseStringFromRecord(record, "label");
    return summary ? [summary] : [];
  });
}

function artifactBackedSectionProfile(sectionId: string, title: string): { dimension: string; scoreLabel: string } {
  if (/performance/i.test(sectionId) || /performance/i.test(title)) {
    return { dimension: "Performance readiness", scoreLabel: "Performance readiness" };
  }
  if (/architecture/i.test(sectionId) || /architecture/i.test(title)) {
    return { dimension: "Architecture scale fit", scoreLabel: "Architecture readiness" };
  }
  if (/additional-source|source|system/i.test(sectionId) || /source|system/i.test(title)) {
    return { dimension: "Additional source readiness", scoreLabel: "Additional source readiness" };
  }
  return { dimension: title, scoreLabel: `${title} readiness` };
}

function artifactBackedSectionFindings(input: {
  sectionId: string;
  evidenceRefs: string[];
  dimensions: Record<string, unknown>[];
  fileCount: number;
  languages: string[];
  sandboxStatus?: string;
  quarantineFindings: string[];
  databaseAccess?: Record<string, unknown>;
  databaseSchema?: Record<string, unknown>;
  hasNetworkEvidence: boolean;
  dependencySections: ArtifactBackedDependencySection[];
}): ReportSection["findings"] {
  const findings: ReportSection["findings"] = [];
  const refs = input.evidenceRefs;
  if (/architecture/.test(input.sectionId) && input.dependencySections.length === 0) {
    findings.push(reportArtifactFinding(
      "dependency-context-missing",
      "medium",
      "dependency evidence",
      "Upstream dependency evidence was not available.",
      "This section used local source and initial review artifacts, but it did not receive completed upstream review sections to compare security, quality, UX, or operational findings against this deeper diligence area.",
      "Rerun this review after the code quality, security, UX, and operational review sections are complete so the performance and architecture conclusions are based on the full diligence evidence set.",
      refs
    ));
  }
  for (const dependency of input.dependencySections) {
    for (const [index, finding] of dependency.findings.filter((item) => item.severity !== "info").slice(0, 2).entries()) {
      findings.push(reportArtifactFinding(
        `dependency-${dependency.sectionId}-${index + 1}`,
        finding.severity ?? "medium",
        "upstream dependency",
        `${dependency.title} finding affects this review.`,
        finding.title,
        finding.recommendation ?? `Resolve or explicitly accept the ${dependency.title} finding before treating this section as complete.`,
        refs
      ));
    }
    for (const [index, score] of dependency.scores.filter((item) => item.score !== undefined && item.score < 70).slice(0, 2).entries()) {
      findings.push(reportArtifactFinding(
        `dependency-score-${dependency.sectionId}-${index + 1}`,
        score.score !== undefined && score.score < 50 ? "high" : "medium",
        "upstream score",
        `${dependency.title} score reduces confidence.`,
        `${score.dimension} from ${dependency.title} was ${score.score}/100, so this section should inherit that confidence limit instead of scoring independently from source artifacts alone.`,
        `Raise ${score.dimension} in ${dependency.title} or document accepted risk before treating this section as ready.`,
        refs
      ));
    }
  }
  if (input.fileCount === 0) {
    findings.push(reportArtifactFinding("source-missing", "high", "intake", "Source inventory was unavailable.", "The source package did not produce a usable file inventory for this review area.", "Verify the intake source package and rerun acquisition before treating this section as complete.", refs));
  }
  for (const [index, dimension] of artifactBackedRelevantDimensions(input.sectionId, input.dimensions).entries()) {
    const label = looseStringFromRecord(dimension, "label") ?? looseStringFromRecord(dimension, "id") ?? "Review signal";
    const score = numberFromUnknown(dimension.score);
    const signals = Array.isArray(dimension.signals) ? dimension.signals.filter(isRecord) : [];
    const signalNotes = signals
      .filter((signal) => looseStringFromRecord(signal, "status") === "warn" || looseStringFromRecord(signal, "status") === "fail")
      .map((signal) => looseStringFromRecord(signal, "note") ?? looseStringFromRecord(signal, "label"))
      .filter((note): note is string => Boolean(note))
      .slice(0, 2);
    findings.push(reportArtifactFinding(
      `initial-review-${index + 1}`,
      score !== undefined && score < 60 ? "medium" : "low",
      "initial review",
      `${label} needs follow-up.`,
      `${label} scored ${score ?? "below target"}${signalNotes.length > 0 ? `: ${signalNotes.join(" ")}` : "."}`,
      "Use the cited initial review checks to add the missing documentation, test, CI, instrumentation, or cleanup evidence, then rerun the review.",
      refs
    ));
  }
  for (const [index, finding] of input.quarantineFindings.entries()) {
    findings.push(reportArtifactFinding(
      `source-safety-${index + 1}`,
      "medium",
      "source safety",
      "Source package safety finding requires review.",
      finding,
      "Resolve or explicitly accept the source package safety finding before relying on this source package for diligence conclusions.",
      refs
    ));
  }
  if (input.sandboxStatus === "failed") {
    findings.push(reportArtifactFinding(
      "sandbox-failed",
      /performance/.test(input.sectionId) ? "high" : "medium",
      "sandbox",
      "Sandbox execution evidence is missing.",
      "The disposable sandbox failed before build, runtime, or generated-artifact evidence could be collected.",
      "Restore Docker or the configured sandbox runtime, then rerun build/test/performance capture so this section can move beyond static evidence.",
      refs
    ));
  }
  if (/performance/.test(input.sectionId) && !input.hasNetworkEvidence) {
    findings.push(reportArtifactFinding(
      "network-evidence-missing",
      "medium",
      "performance",
      "Performance review lacks browser or network timing evidence.",
      "The section can inspect static project shape, but it does not yet include runtime network, page weight, or interaction timing observations.",
      "Run Browser QA or a performance capture path that records network observations, page weight, and key route timing.",
      refs
    ));
  }
  const dbMode = looseStringFromRecord(input.databaseAccess, "mode");
  if ((/architecture|scale/.test(input.sectionId) || /additional-source/.test(input.sectionId)) && !input.databaseSchema && !input.databaseAccess) {
    findings.push(reportArtifactFinding(
      "database-scope-unavailable",
      "low",
      "database",
      "Database design evidence was outside the supplied scope.",
      "This diligence section can review source structure and initial checks, but no database access request or sanitized schema summary was supplied.",
      "Provide a sanitized schema summary or explicitly mark database review out of scope before relying on scale-readiness conclusions.",
      refs
    ));
  } else if ((/architecture|scale/.test(input.sectionId) || /additional-source/.test(input.sectionId)) && !input.databaseSchema && dbMode && dbMode !== "none") {
    findings.push(reportArtifactFinding(
      "database-schema-limited",
      "low",
      "database",
      "Database design evidence is scope-limited.",
      `Database access mode was ${dbMode}, but sanitized schema evidence was not available to this section.`,
      "Provide sanitized schema summaries or approve the database inspection gate before final scale diligence.",
      refs
    ));
  }
  if (findings.length === 0) {
    findings.push(reportArtifactFinding(
      "static-review-clean",
      "info",
      "static-review",
      "No blocking issue found in available static evidence.",
      `The section reviewed ${input.fileCount} files${input.languages.length > 0 ? ` across ${input.languages.join(", ")}` : ""} and did not find a blocker in the supplied artifacts.`,
      "Keep this section on the diligence path and add runtime evidence where required by the plan.",
      refs
    ));
  }
  return findings.slice(0, 8);
}

function artifactBackedRelevantDimensions(sectionId: string, dimensions: Record<string, unknown>[]): Record<string, unknown>[] {
  const desired = /performance/.test(sectionId)
    ? new Set(["sandbox", "code-smells", "package-structure", "ci", "tests"])
    : /architecture/.test(sectionId)
      ? new Set(["documentation", "tests", "lint-types", "ci", "code-smells", "package-structure"])
      : new Set(["documentation", "tests", "lint-types", "ci", "code-smells", "package-structure", "sandbox"]);
  return dimensions
    .filter((dimension) => desired.has(looseStringFromRecord(dimension, "id") ?? ""))
    .filter((dimension) => (numberFromUnknown(dimension.score) ?? 100) < 80 || looseStringFromRecord(dimension, "status") === "warn" || looseStringFromRecord(dimension, "status") === "fail")
    .slice(0, 5);
}

function artifactBackedSectionResult(
  findings: ReportSection["findings"],
  sandboxStatus: string | undefined,
  sectionId: string
): ReportSection["result"] {
  if (findings.some((finding) => finding.severity === "critical" || finding.severity === "high")) {
    return /performance/.test(sectionId) && sandboxStatus === "failed" ? "watch" : "fail";
  }
  return findings.some((finding) => finding.severity !== "info") ? "watch" : "pass";
}

function artifactBackedFindingMeansPartialSection(findingId: string): boolean {
  return findingId === "dependency-context-missing" ||
    findingId === "network-evidence-missing" ||
    findingId === "sandbox-failed";
}

function artifactBackedSectionScore(
  sectionId: string,
  dimensions: Record<string, unknown>[],
  findings: ReportSection["findings"],
  sandboxStatus: string | undefined,
  dependencySections: ArtifactBackedDependencySection[] = []
): number {
  const relevantScores = artifactBackedRelevantDimensions(sectionId, dimensions)
    .map((dimension) => numberFromUnknown(dimension.score))
    .filter((score): score is number => score !== undefined);
  const allScores = dimensions
    .map((dimension) => numberFromUnknown(dimension.score))
    .filter((score): score is number => score !== undefined && score > 0);
  let score = relevantScores.length > 0
    ? average(relevantScores)
    : allScores.length > 0
      ? average(allScores)
      : 70;
  for (const finding of findings) {
    switch (finding.severity) {
      case "critical": score -= 25; break;
      case "high": score -= 18; break;
      case "medium": score -= 10; break;
      case "low": score -= 5; break;
      case "info": break;
    }
  }
  if (sandboxStatus === "failed") {
    score -= /performance/.test(sectionId) ? 12 : 6;
  }
  if (/architecture/.test(sectionId) && dependencySections.length === 0) {
    score -= 10;
  }
  const dependencyScores = dependencySections
    .flatMap((dependency) => dependency.scores)
    .map((dependencyScore) => dependencyScore.score)
    .filter((dependencyScore): dependencyScore is number => dependencyScore !== undefined);
  if (dependencyScores.length > 0) {
    score = Math.min(score, Math.round(average(dependencyScores)) + 5);
  }
  return Math.max(25, Math.min(90, Math.round(score)));
}

function artifactBackedSectionSummary(sectionId: string, title: string, input: {
  fileCount: number;
  languages: string[];
  dimensions: Record<string, unknown>[];
  sandboxStatus?: string;
  quarantineFindings: string[];
  dependencySections: ArtifactBackedDependencySection[];
}): string {
  const languageSummary = input.languages.length > 0 ? input.languages.join(", ") : "unknown languages";
  const dimensionScores = input.dimensions.map((dimension) => numberFromUnknown(dimension.score)).filter((score): score is number => score !== undefined && score > 0);
  const scoreSummary = dimensionScores.length > 0 ? `average initial review score ${Math.round(average(dimensionScores))}` : "no numeric initial review score";
  const dependencySummary = input.dependencySections.length > 0
    ? `${input.dependencySections.length} upstream dependency section${input.dependencySections.length === 1 ? "" : "s"}`
    : "no upstream dependency sections";
  if (/performance/.test(sectionId)) {
    const runtimeEvidence = input.sandboxStatus === "completed"
      ? "completed sandbox evidence"
      : input.sandboxStatus
        ? `sandbox status ${input.sandboxStatus}`
        : "no sandbox evidence";
    return `Performance readiness used source inventory, initial review checks, and ${runtimeEvidence} for ${input.fileCount} files (${languageSummary}); ${scoreSummary}.`;
  }
  if (/architecture/.test(sectionId)) {
    return `Architecture review used source inventory, quality initial review evidence, and ${dependencySummary} for ${input.fileCount} files (${languageSummary}); ${scoreSummary} and ${input.quarantineFindings.length} source package safety check finding(s) were considered.`;
  }
  return `${title} used source inventory and initial review evidence for ${input.fileCount} files (${languageSummary}); ${scoreSummary}.`;
}

function artifactBackedSectionNarrative(sectionId: string, input: {
  dimensions: Record<string, unknown>[];
  sandboxStatus?: string;
  databaseAccess?: Record<string, unknown>;
  databaseSchema?: Record<string, unknown>;
  hasNetworkEvidence: boolean;
  dependencySections: ArtifactBackedDependencySection[];
}): string {
  const weakDimensions = artifactBackedRelevantDimensions(sectionId, input.dimensions)
    .map((dimension) => looseStringFromRecord(dimension, "label") ?? looseStringFromRecord(dimension, "id"))
    .filter((label): label is string => Boolean(label));
  const limits = [
    input.sandboxStatus === "failed" ? "sandbox execution did not complete" : undefined,
    /performance/.test(sectionId) && !input.hasNetworkEvidence ? "browser or network timing evidence is not yet available" : undefined,
    input.databaseAccess && !input.databaseSchema ? "database evidence is limited to the access request" : undefined,
    (/architecture|scale|additional-source/.test(sectionId)) && !input.databaseAccess && !input.databaseSchema ? "database review was outside the supplied scope" : undefined,
    /architecture/.test(sectionId) && input.dependencySections.length === 0 ? "completed upstream dependency sections were not provided" : undefined
  ].filter(Boolean);
  const dependencySummary = input.dependencySections.length > 0
    ? `Upstream context included ${input.dependencySections.map((dependency) => dependency.title).join(", ")}. `
    : "";
  const weakSummary = weakDimensions.length > 0
    ? `Watch areas include ${weakDimensions.join(", ")}.`
    : "The available static review checks did not identify a blocking issue.";
  return limits.length > 0
    ? `${dependencySummary}${weakSummary} Evidence limits: ${limits.join("; ")}.`
    : `${dependencySummary}${weakSummary}`;
}

function artifactBackedScoreRationale(score: number, findings: ReportSection["findings"], sandboxStatus?: string): string {
  const materialFindings = findings.filter((finding) => finding.severity !== "info").length;
  return `Score ${score} reflects available source and initial review evidence${sandboxStatus ? `, sandbox status ${sandboxStatus},` : ""} and ${materialFindings} material finding${materialFindings === 1 ? "" : "s"}.`;
}

function artifactBackedChecklist(input: {
  fileCount: number;
  dimensions: Record<string, unknown>[];
  sandboxStatus?: string;
  databaseAccess?: Record<string, unknown>;
  databaseSchema?: Record<string, unknown>;
  hasNetworkEvidence: boolean;
  evidenceRefs: string[];
}): ReportSection["checklist"] {
  return [
    { label: "Source inventory reviewed", status: input.fileCount > 0 ? "pass" : "fail", note: input.fileCount > 0 ? `${input.fileCount} files inventoried.` : "No file inventory was available.", evidenceRefs: input.evidenceRefs },
    { label: "Quality initial review checks reviewed", status: input.dimensions.length > 0 ? "pass" : "warn", note: input.dimensions.length > 0 ? `${input.dimensions.length} dimensions reviewed.` : "No initial review dimensions were available.", evidenceRefs: input.evidenceRefs },
    { label: "Sandbox and runtime evidence reviewed", status: input.sandboxStatus === "failed" ? "warn" : input.sandboxStatus ? "pass" : "not-applicable", note: input.sandboxStatus ? `Sandbox status: ${input.sandboxStatus}.` : "No sandbox summary was available.", evidenceRefs: input.evidenceRefs },
    { label: "Browser/network evidence reviewed", status: input.hasNetworkEvidence ? "pass" : "warn", note: input.hasNetworkEvidence ? "Runtime QA evidence was available." : "Runtime browser/network evidence was not available.", evidenceRefs: input.evidenceRefs },
    { label: "Database scope reviewed", status: input.databaseSchema ? "pass" : input.databaseAccess ? "warn" : "not-applicable", note: input.databaseSchema ? "Sanitized schema evidence was available." : input.databaseAccess ? "Database access request was available, but schema evidence was limited." : "No database scope was provided.", evidenceRefs: input.evidenceRefs }
  ];
}

function reportArtifactFinding(
  id: string,
  severity: ReportSection["findings"][number]["severity"],
  category: string,
  title: string,
  detail: string,
  recommendation: string,
  evidenceRefs: string[]
): ReportSection["findings"][number] {
  return { id, severity, category, title, detail, recommendation, evidenceRefs };
}

function average(values: number[]): number {
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function extractStructuredReportSection(
  markdown: string,
  context: { sectionId: string; title: string; runId: string; producer: string }
): ReportSection | undefined {
  for (const candidate of reportSectionJsonCandidates(markdown)) {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      const normalized = normalizeLooseReportSection(parsed, context);
      if (normalized) {
        return normalized;
      }
    } catch {
      continue;
    }
  }
  return undefined;
}

function normalizeSingleAgentPayloadReportSection(
  value: unknown,
  context: { sectionId: string; title: string; runId: string; producer: string; artifacts: string[] }
): ReportSection | undefined {
  const record = asRecord(value);
  if (!record) {
    return undefined;
  }
  const responseMarkdown = looseStringFromRecord(record, "responseMarkdown");
  const summary = looseStringFromRecord(record, "summary") ?? firstMeaningfulLine(responseMarkdown ?? "") ?? `${context.title} completed.`;
  const findingLines = normalizeStringArray(record.findings);
  const nextActions = normalizeStringArray(record.nextActions);
  if (!responseMarkdown && findingLines.length === 0 && nextActions.length === 0) {
    return undefined;
  }

  const result = reportSectionResultFromText(responseMarkdown ?? summary);
  const artifactEvidence = preferredReportSectionEvidence(context.artifacts).map((artifactPath, index) => ({
    id: `artifact-${index + 1}`,
    label: artifactPath,
    artifactPath
  }));
  const linkedEvidence = responseMarkdown ? markdownLinkEvidence(responseMarkdown, artifactEvidence.length + 1) : [];
  const evidence = dedupeReportEvidence([...artifactEvidence, ...linkedEvidence]).slice(0, 16);
  const evidenceRefs = evidence.slice(0, 4).map((item) => item.id);
  const findings = findingLines.map((line, index): ReportSection["findings"][number] => ({
    id: `finding-${index + 1}`,
    severity: severityFromText(line),
    category: context.sectionId,
    title: sentenceTitle(line),
    detail: line,
    recommendation: nextActions[index] ?? nextActions[0] ?? "Review the finding and address the underlying launch-readiness risk.",
    evidenceRefs
  }));
  const scores = responseMarkdown ? extractReportOpsMeasurementScores(responseMarkdown) : [];
  const checklist = nextActions.length > 0
    ? nextActions.map((action): ReportSection["checklist"][number] => ({
        label: action,
        status: result === "not_applicable" ? "not-applicable" : result === "fail" ? "fail" : "warn",
        evidenceRefs
      }))
    : [{
        label: `${context.title} review completed and evidence was recorded.`,
        status: result === "not_applicable" ? "not-applicable" : result === "fail" ? "fail" : "pass",
        evidenceRefs
      }];
  const customerNarrativeParagraphs = responseMarkdown ? extractBoldBulletSection(responseMarkdown, "Customer narrative") : [];

  return reportSectionSchema.parse({
    schemaVersion: "report.section.v1",
    sectionId: context.sectionId,
    title: context.title,
    status: "completed",
    result,
    summary,
    narrative: responseMarkdown ?? summary,
    customerNarrative: responseMarkdown ?? summary,
    customerNarrativeParagraphs: customerNarrativeParagraphs.length > 0 ? customerNarrativeParagraphs : undefined,
    findings,
    evidence,
    scores: scores.length > 0 ? scores.map((score) => ({
      ...score,
      evidenceRefs: score.evidenceRefs.length > 0 ? score.evidenceRefs : evidenceRefs
    })) : [{
      dimension: context.title,
      score: defaultReportScore(result),
      label: `${context.title} readiness`,
      rationale: summary,
      evidenceRefs
    }],
    checklist,
    metadata: {
      producer: context.producer,
      runId: context.runId,
      sourcePayload: "work/result.json"
    }
  });
}

function reportSectionJsonCandidates(markdown: string): string[] {
  const candidates: string[] = [];
  for (const match of markdown.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) {
    const body = match[1]?.trim();
    if (body?.includes('"schemaVersion"') || body?.includes('"report.section.v1"')) {
      candidates.push(body);
    }
  }

  const text = markdown;
  for (let start = 0; start < text.length; start += 1) {
    if (text[start] !== "{") {
      continue;
    }
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let index = start; index < text.length; index += 1) {
      const character = text[index];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (character === "\\") {
          escaped = true;
        } else if (character === "\"") {
          inString = false;
        }
        continue;
      }
      if (character === "\"") {
        inString = true;
        continue;
      }
      if (character === "{") {
        depth += 1;
      } else if (character === "}") {
        depth -= 1;
        if (depth === 0) {
          const candidate = text.slice(start, index + 1).trim();
          if (candidate.includes('"schemaVersion"') || candidate.includes('"report.section.v1"')) {
            candidates.push(candidate);
          }
          start = index;
          break;
        }
      }
    }
  }

  return [...new Set(candidates)];
}

function normalizeLooseReportSection(
  value: unknown,
  context: { sectionId: string; title: string; runId: string; producer: string }
): ReportSection | undefined {
  const record = asRecord(value);
  if (!record || record.schemaVersion !== "report.section.v1") {
    return undefined;
  }

  const evidence = normalizeReportEvidence(record.evidence);
  const evidenceIds = new Set(evidence.map((item) => item.id));
  const section = {
    schemaVersion: "report.section.v1" as const,
    sectionId: looseStringFromRecord(record, "sectionId") ?? context.sectionId,
    title: looseStringFromRecord(record, "title") ?? context.title,
    status: normalizeReportSectionStatus(record.status),
    result: normalizeReportSectionResult(record.result),
    summary: looseStringFromRecord(record, "summary") ?? firstString(record.customerNarrativeParagraphs) ?? `${context.title} completed.`,
    narrative: looseStringFromRecord(record, "narrative") ?? looseStringFromRecord(record, "customerNarrative"),
    customerNarrative: looseStringFromRecord(record, "customerNarrative"),
    customerNarrativeParagraphs: normalizeStringArray(record.customerNarrativeParagraphs),
    findings: normalizeReportFindings(record.findings, evidenceIds),
    evidence,
    scores: normalizeReportScores(record.scores, record.score, record.scoreLabel, context.title, evidenceIds),
    checklist: normalizeReportChecklist(record.checklist, evidenceIds),
    metadata: {
      ...(asRecord(record.metadata) ?? {}),
      producer: context.producer,
      runId: context.runId,
      ...(Array.isArray(record.measurementIds) ? { measurementIds: normalizeStringArray(record.measurementIds) } : {})
    }
  };

  return reportSectionSchema.parse(section);
}

function normalizeReportFindings(value: unknown, evidenceIds: Set<string>): ReportSection["findings"] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item, index): ReportSection["findings"] => {
    const record = asRecord(item);
    if (!record) {
      return [];
    }
    const title = looseStringFromRecord(record, "title") ?? looseStringFromRecord(record, "summary");
    const detail = looseStringFromRecord(record, "detail") ?? title;
    const recommendation = looseStringFromRecord(record, "recommendation");
    if (!title || !detail || !recommendation) {
      return [];
    }
    return [{
      id: looseStringFromRecord(record, "id") ?? `finding-${index + 1}`,
      severity: normalizeFindingSeverity(record.severity),
      category: looseStringFromRecord(record, "category"),
      title,
      detail,
      recommendation,
      owner: looseStringFromRecord(record, "owner"),
      effort: looseStringFromRecord(record, "effort"),
      scoreImpact: looseStringFromRecord(record, "scoreImpact"),
      evidenceRefs: normalizeStringArray(record.evidenceRefs).filter((id) => evidenceIds.has(id))
    }];
  });
}

function normalizeReportEvidence(value: unknown): ReportSection["evidence"] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item, index): ReportSection["evidence"] => {
    const record = asRecord(item);
    if (!record) {
      return [];
    }
    const label = looseStringFromRecord(record, "label") ?? looseStringFromRecord(record, "note") ?? looseStringFromRecord(record, "artifactPath");
    if (!label) {
      return [];
    }
    return [{
      id: looseStringFromRecord(record, "id") ?? `evidence-${index + 1}`,
      label,
      artifactPath: looseStringFromRecord(record, "artifactPath"),
      uri: looseStringFromRecord(record, "uri"),
      note: looseStringFromRecord(record, "note")
    }];
  });
}

function normalizeReportScores(
  value: unknown,
  score: unknown,
  scoreLabel: unknown,
  title: string,
  evidenceIds: Set<string> = new Set()
): ReportSection["scores"] {
  if (Array.isArray(value)) {
    return value.flatMap((item, index): ReportSection["scores"] => {
      const record = asRecord(item);
      const scoreValue = looseNumberFromUnknown(record?.score);
      const dimension = looseStringFromRecord(record, "dimension") ?? looseStringFromRecord(record, "label") ?? `${title} score ${index + 1}`;
      if (!record || scoreValue === undefined) {
        return [];
      }
      return [{
        dimension,
        score: scoreValue,
        label: looseStringFromRecord(record, "label"),
        rationale: looseStringFromRecord(record, "rationale"),
        evidenceRefs: normalizeStringArray(record.evidenceRefs).filter((id) => evidenceIds.has(id))
      }];
    });
  }
  const scoreValue = looseNumberFromUnknown(score);
  if (scoreValue === undefined) {
    return [];
  }
  return [{
    dimension: title,
    score: scoreValue,
    label: typeof scoreLabel === "string" ? scoreLabel : `${title} readiness`,
    evidenceRefs: [...evidenceIds]
  }];
}

function normalizeReportChecklist(value: unknown, evidenceIds: Set<string> = new Set()): ReportSection["checklist"] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item, index): ReportSection["checklist"] => {
    const record = asRecord(item);
    if (!record) {
      return [];
    }
    const label = looseStringFromRecord(record, "label") ?? looseStringFromRecord(record, "summary");
    if (!label) {
      return [];
    }
    return [{
      label,
      status: normalizeChecklistStatus(record.status),
      note: looseStringFromRecord(record, "note"),
      evidenceRefs: normalizeStringArray(record.evidenceRefs).filter((id) => evidenceIds.has(id))
    }];
  });
}

function normalizeReportSectionStatus(value: unknown): ReportSection["status"] {
  return value === "partial" || value === "blocked" || value === "failed" || value === "completed" ? value : "completed";
}

function normalizeReportSectionResult(value: unknown): ReportSection["result"] {
  if (value === "pass" || value === "fail" || value === "watch" || value === "not_applicable") {
    return value;
  }
  if (typeof value === "string" && /not[-_ ]?applicable/i.test(value)) {
    return "not_applicable";
  }
  return undefined;
}

function reportSectionResultFromText(text: string): ReportSection["result"] | undefined {
  const explicit = /`result`\s*:\s*`?([a-zA-Z_-]+)`?/i.exec(text);
  const normalized = normalizeReportSectionResult(explicit?.[1]);
  if (normalized) {
    return normalized;
  }
  if (/\bnot[-_ ]?applicable\b/i.test(text)) {
    return "not_applicable";
  }
  if (/\bfail(?:ed|ure)?\b/i.test(text)) {
    return "fail";
  }
  if (/\bwatch(?:list|ed)?\b/i.test(text)) {
    return "watch";
  }
  if (/\bpass(?:ed)?\b/i.test(text)) {
    return "pass";
  }
  return undefined;
}

function normalizeFindingSeverity(value: unknown): ReportSection["findings"][number]["severity"] {
  return value === "critical" || value === "high" || value === "medium" || value === "low" || value === "info" ? value : "info";
}

function normalizeChecklistStatus(value: unknown): ReportSection["checklist"][number]["status"] {
  return value === "pass" || value === "warn" || value === "fail" || value === "not-applicable" ? value : "pass";
}

function severityFromText(text: string): ReportSection["findings"][number]["severity"] {
  if (/\bcritical\b/i.test(text)) {
    return "critical";
  }
  if (/\b(high|blocked|failed|no fallback|secret)\b/i.test(text)) {
    return "high";
  }
  if (/\b(moderate|medium|watch|warning|broad)\b/i.test(text)) {
    return "medium";
  }
  if (/\b(low|minor)\b/i.test(text)) {
    return "low";
  }
  return "info";
}

function defaultReportScore(result: ReportSection["result"]): number {
  switch (result) {
    case "pass": return 80;
    case "watch": return 60;
    case "fail": return 35;
    case "not_applicable": return 100;
    case undefined: return 75;
  }
}

function sentenceTitle(text: string): string {
  const trimmed = text.trim();
  const sentence = trimmed.split(/(?<=[.!?])\s+/)[0]?.trim() || trimmed;
  return sentence.length > 140 ? `${sentence.slice(0, 137).trimEnd()}...` : sentence;
}

function markdownLinkEvidence(markdown: string, startIndex: number): ReportSection["evidence"] {
  const evidence: ReportSection["evidence"] = [];
  for (const match of markdown.matchAll(/\[([^\]\n]{1,120})\]\(([^)\s]+)\)/g)) {
    const label = match[1]?.trim();
    const target = match[2]?.trim();
    if (!label || !target) {
      continue;
    }
    const isUri = /^[a-z][a-z0-9+.-]*:/i.test(target);
    evidence.push({
      id: `evidence-${startIndex + evidence.length}`,
      label,
      ...(isUri ? { uri: target } : { artifactPath: target })
    });
  }
  return evidence;
}

function dedupeReportEvidence(evidence: ReportSection["evidence"]): ReportSection["evidence"] {
  const seen = new Set<string>();
  const deduped: ReportSection["evidence"] = [];
  for (const item of evidence) {
    const key = item.artifactPath ?? item.uri ?? item.label;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    deduped.push(item);
  }
  return deduped;
}

function extractReportOpsMeasurementScores(markdown: string): ReportSection["scores"] {
  const lines = markdown.split(/\r?\n/);
  const scores: ReportSection["scores"] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const measurement = /^-\s+`([^`]+)`\s*$/.exec(lines[index]?.trim() ?? "");
    if (!measurement?.[1]) {
      continue;
    }
    let score: number | undefined;
    let label: string | undefined;
    const rationale: string[] = [];
    for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
      const line = lines[cursor] ?? "";
      if (/^-\s+`[^`]+`\s*$/.test(line.trim()) || /^#{1,6}\s+/.test(line) || /^\*\*[^*]+\*\*/.test(line.trim())) {
        break;
      }
      const scoreMatch = /-\s+`score`\s*:\s*`?([0-9]+(?:\.[0-9]+)?)`?/i.exec(line);
      if (scoreMatch?.[1]) {
        score = looseNumberFromUnknown(Number(scoreMatch[1]));
      }
      const labelMatch = /-\s+`scoreLabel`\s*:\s*`?([^`]+)`?/i.exec(line);
      if (labelMatch?.[1]) {
        label = labelMatch[1].trim();
      }
      const evidenceMatch = /-\s+`([^`]+)`:\s+(.+)$/i.exec(line.trim());
      if (evidenceMatch?.[1] && evidenceMatch?.[2]) {
        rationale.push(`${evidenceMatch[1]}: ${evidenceMatch[2]}`);
      }
    }
    if (score !== undefined) {
      scores.push({
        dimension: measurement[1],
        score,
        label,
        rationale: rationale[0],
        evidenceRefs: []
      });
    }
  }
  return scores;
}

function extractBoldBulletSection(markdown: string, heading: string): string[] {
  const lines = markdown.split(/\r?\n/);
  const headingPattern = new RegExp(`^\\*\\*${escapeRegExpLiteral(heading)}\\*\\*\\s*$`, "i");
  const bullets: string[] = [];
  let inSection = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (headingPattern.test(trimmed)) {
      inSection = true;
      continue;
    }
    if (!inSection) {
      continue;
    }
    if (/^(#{1,6}\s+|\*\*[^*]+\*\*\s*$)/.test(trimmed)) {
      break;
    }
    const bullet = /^-\s+(.+)$/.exec(trimmed);
    if (bullet?.[1]) {
      bullets.push(bullet[1].trim());
    }
  }
  return bullets;
}

function normalizeStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0) : [];
}

function firstString(value: unknown): string | undefined {
  return normalizeStringArray(value)[0];
}

function looseStringFromRecord(record: Record<string, unknown> | undefined, key: string): string | undefined {
  const value = record?.[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function looseNumberFromUnknown(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100 ? value : undefined;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

export function reportSectionTitleFromGoal(goal: string): string {
  const explicitTitle = /^Report section title:\s*(.+)$/im.exec(goal);
  if (explicitTitle?.[1]?.trim()) {
    return explicitTitle[1].trim();
  }
  const match = /Produce the (.+?) report section\b/i.exec(goal);
  return match?.[1]?.trim() || "Workflow Review";
}

export function reportSectionIdFromGoal(goal: string): string | undefined {
  const match = /^[-*\s]*(?:Report section ID|sectionId):?\s*([a-zA-Z0-9._:-]+)\b/im.exec(goal);
  return match?.[1]?.trim();
}

export function slugReportSectionTitle(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "workflow-review";
}

function firstMeaningfulLine(markdown: string): string | undefined {
  return markdown
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => !line.startsWith("#"))
    .find((line) => line.length > 0 && !line.startsWith("-"));
}

function preferredReportSectionEvidence(artifacts: string[]): string[] {
  const preferred = [
    "quality/report.json",
    "quality/report.md",
    "security/report.json",
    "security/report.md",
    "qa/report.json",
    "qa/report.md",
    "work/result.json",
    "work/result.md"
  ];
  const available = new Set(artifacts);
  const selected = preferred.filter((artifact) => available.has(artifact));
  return (selected.length > 0 ? selected : artifacts.filter((artifact) => artifact.endsWith(".json") || artifact.endsWith(".md"))).slice(0, 8);
}

export function extractMarkdownListSection(markdown: string, heading: string): string[] {
  const lines = markdown.split(/\r?\n/);
  const headingPattern = new RegExp(`^#{1,6}\\s+${escapeRegExpLiteral(heading)}\\s*$`, "i");
  const labelPattern = new RegExp(`^${escapeRegExpLiteral(heading)}\\s*:?\\s*$`, "i");
  const items: string[] = [];
  let inSection = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (isMarkdownListSectionBoundary(trimmed)) {
      inSection = headingPattern.test(trimmed) || labelPattern.test(trimmed);
      continue;
    }
    if (!inSection) {
      continue;
    }
    const match = /^\s*(?:[-*+]|\d+\.)\s+(.+)$/.exec(line);
    if (match?.[1]) {
      items.push(match[1].trim());
    }
  }
  return items;
}

function isMarkdownListSectionBoundary(trimmed: string): boolean {
  return /^#{1,6}\s+/.test(trimmed) ||
    /^[A-Za-z][A-Za-z\s]{2,48}:\s*$/.test(trimmed) ||
    /^(changed files?|files changed|modified files?|updated files?|verification|checks?|tests?|inspection notes|inspection concerns|recommended next steps|next steps|branch)$/i.test(trimmed);
}

function escapeRegExpLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function dedupeStrings(values: string[]): string[] {
  return Array.from(
    new Set(
      values
        .map((value) => value.trim())
        .filter((value) => value.length > 0)
    )
  );
}
