import { reportSectionSchema, type ReportSection } from "../../report-automation";
import type { RunRecord } from "../../shared/types";
import type { ToolRuntime } from "../../task-runtime";

interface ReportSynthesizerDependency {
  sectionId: string;
  title: string;
  status?: string;
  summary?: string;
  findings: Array<{
    severity: ReportSection["findings"][number]["severity"];
    title: string;
    detail?: string;
    recommendation?: string;
  }>;
  scores: Array<{
    dimension: string;
    score?: number;
    label?: string;
    rationale?: string;
  }>;
}

interface ReportSynthesizerRisk {
  id: string;
  severity: ReportSection["findings"][number]["severity"];
  category: string;
  title: string;
  detail: string;
  recommendation: string;
  sourceSectionId: string;
  sourceSectionTitle: string;
  launchImpact: number;
}

export async function runReportSynthesizerExecuteStage(input: {
  run: RunRecord;
  tools: ToolRuntime;
}) {
  const { run, tools } = input;
  const dependencies = extractReportSynthesizerDependencies(run.goal);
  const risks = buildReportSynthesizerRisks(dependencies);
  const scoreSummary = buildReportSynthesizerScoreSummary(dependencies, risks);
  const section = buildReportSynthesizerSection(run, dependencies, risks, scoreSummary);
  const markdown = renderReportSynthesizerMarkdown(section);
  const payload = {
    summary: section.summary,
    responseMarkdown: markdown,
    findings: section.findings.map((finding) => `${finding.severity}: ${finding.title}`),
    nextActions: section.checklist.map((item) => item.label)
  };

  await tools.writeWorkspaceArtifact("report/risk-fix-order.json", `${JSON.stringify(risks, null, 2)}\n`);
  await tools.writeWorkspaceArtifact("report/reportops-score-summary.json", `${JSON.stringify(scoreSummary, null, 2)}\n`);
  await tools.writeWorkspaceArtifact("work/result.json", `${JSON.stringify(payload, null, 2)}\n`);
  await tools.writeWorkspaceArtifact("work/result.md", `${markdown.trim()}\n`);

  return {
    status: "completed" as const,
    artifacts: [
      "report/risk-fix-order.json",
      "report/reportops-score-summary.json",
      "work/result.json",
      "work/result.md"
    ],
    summary: section.summary,
    findings: payload.findings,
    metadata: {
      producer: "report-synthesizer",
      sectionId: section.sectionId,
      result: section.result,
      score: section.scores[0]?.score
    }
  };
}

function buildReportSynthesizerSection(
  run: RunRecord,
  dependencies: ReportSynthesizerDependency[],
  risks: ReportSynthesizerRisk[],
  scoreSummary: ReturnType<typeof buildReportSynthesizerScoreSummary>
): ReportSection {
  const title = reportSectionTitleFromGoal(run.goal);
  const sectionId = reportSectionIdFromGoal(run.goal) ?? slugReportSectionTitle(title);
  const isScoreSection = /score/i.test(sectionId) || /score/i.test(title);
  const topRisks = risks.slice(0, isScoreSection ? 5 : 8);
  const evidence = dependencies.length > 0
    ? dependencies.map((dependency, index) => ({
        id: `dependency-${index + 1}`,
        label: dependency.title,
        artifactPath: dependency.sectionId,
        note: dependency.summary ?? `${dependency.title} dependency section.`
      }))
    : [{
        id: "dependency-context",
        label: "Dependency context",
        artifactPath: "work/result.md",
        note: "No completed dependency sections were provided to the synthesizer."
      }];
  const evidenceRefs = evidence.map((item) => item.id).slice(0, 4);
  const findings = topRisks.length > 0
    ? topRisks.map((risk, index): ReportSection["findings"][number] => ({
        id: risk.id || `risk-${index + 1}`,
        severity: risk.severity,
        category: risk.category,
        title: risk.title,
        detail: risk.detail,
        recommendation: risk.recommendation,
        evidenceRefs
      }))
    : [{
        id: "no-material-risks",
        severity: "info",
        category: "synthesis",
        title: "No material risks surfaced in completed dependency sections.",
        detail: "The synthesizer did not receive high-confidence fail or watch findings from completed dependency sections.",
        recommendation: "Continue with planned role-specific review coverage and rerun synthesis after any blocked sections complete.",
        evidenceRefs
      }];
  const result: ReportSection["result"] = risks.some((risk) => risk.severity === "critical" || risk.severity === "high")
    ? "fail"
    : risks.length > 0 || scoreSummary.penalties.length > 0
      ? "watch"
      : "pass";
  const status: ReportSection["status"] = dependencies.some((dependency) => dependency.status === "blocked" || dependency.status === "failed" || dependency.status === "partial")
    ? "partial"
    : "completed";
  const summary = isScoreSection
    ? `ReportOps score summary is ${scoreSummary.score}/100 after ${scoreSummary.penalties.length} evidence, blocker, or risk adjustment${scoreSummary.penalties.length === 1 ? "" : "s"}.`
    : topRisks.length > 0
      ? `Top risks are ranked from ${dependencies.length} completed dependency section${dependencies.length === 1 ? "" : "s"}; ${topRisks.length} item${topRisks.length === 1 ? "" : "s"} need owner follow-up.`
      : `No material top risks were found across ${dependencies.length} completed dependency section${dependencies.length === 1 ? "" : "s"}.`;
  const checklist: ReportSection["checklist"] = [
    {
      label: "Completed dependency sections were synthesized.",
      status: dependencies.length > 0 ? "pass" : "warn",
      note: dependencies.length > 0 ? `${dependencies.length} dependency section${dependencies.length === 1 ? "" : "s"} included.` : "No dependency sections were provided.",
      evidenceRefs
    },
    {
      label: "Top risks were ranked by severity, score impact, confidence, and launch impact.",
      status: risks.length > 0 ? "pass" : "not-applicable",
      evidenceRefs
    },
    {
      label: "ReportOps score includes missing-evidence, blocked-section, and fallback-style penalties.",
      status: scoreSummary.penalties.length > 0 ? "warn" : "pass",
      note: scoreSummary.penalties.length > 0 ? scoreSummary.penalties.map((penalty) => penalty.label).join("; ") : "No penalties were applied.",
      evidenceRefs
    }
  ];

  return reportSectionSchema.parse({
    schemaVersion: "report.section.v1",
    sectionId,
    title,
    status,
    result,
    summary,
    narrative: renderReportSynthesizerNarrative(title, dependencies, risks, scoreSummary),
    customerNarrative: renderReportSynthesizerCustomerNarrative(isScoreSection, topRisks, scoreSummary),
    findings,
    evidence,
    scores: [{
      dimension: title,
      score: scoreSummary.score,
      label: isScoreSection ? "ReportOps score" : "Risk readiness",
      rationale: scoreSummary.rationale,
      evidenceRefs
    }],
    checklist,
    metadata: {
      producer: "report-synthesizer",
      runId: run.id,
      dependencySectionIds: dependencies.map((dependency) => dependency.sectionId),
      riskFixOrderArtifact: "report/risk-fix-order.json",
      scoreSummaryArtifact: "report/reportops-score-summary.json",
      penalties: scoreSummary.penalties
    }
  });
}

function extractReportSynthesizerDependencies(goal: string): ReportSynthesizerDependency[] {
  const dependencies: ReportSynthesizerDependency[] = [];
  let current: ReportSynthesizerDependency | undefined;
  let inFindings = false;
  for (const rawLine of goal.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    const sectionMatch = /^-\s+(.+?)\s+\(([^)]+)\)\s+status:\s*([^,]+)(?:,.*)?$/i.exec(line.trim());
    if (sectionMatch) {
      current = {
        title: sectionMatch[1]?.trim() || sectionMatch[2]?.trim() || "Dependency section",
        sectionId: sectionMatch[2]?.trim() || slugReportSectionTitle(sectionMatch[1] ?? "dependency"),
        status: sectionMatch[3]?.trim(),
        findings: [],
        scores: []
      };
      dependencies.push(current);
      inFindings = false;
      continue;
    }
    if (!current) {
      continue;
    }
    const summaryMatch = /^\s*Summary:\s*(.+)$/i.exec(line);
    if (summaryMatch) {
      current.summary = summaryMatch[1]?.trim();
      inFindings = false;
      continue;
    }
    const scoresMatch = /^\s*Scores:\s*(.+)$/i.exec(line);
    if (scoresMatch) {
      current.scores.push(...parseReportSynthesizerScores(scoresMatch[1] ?? ""));
      inFindings = false;
      continue;
    }
    if (/^\s*Findings:\s*$/i.test(line)) {
      inFindings = true;
      continue;
    }
    if (inFindings) {
      const findingMatch = /^\s*-\s*(critical|high|medium|low|info):\s*(.+)$/i.exec(line);
      if (findingMatch) {
        const body = findingMatch[2]?.trim() ?? "Dependency finding";
        const [titlePart, recommendationPart] = body.split(/\s+Recommendation:\s+/i);
        current.findings.push({
          severity: normalizeReportSynthesizerSeverity(findingMatch[1]),
          title: sentenceTitle(titlePart ?? body),
          detail: titlePart?.trim() ?? body,
          recommendation: recommendationPart?.trim()
        });
      }
    }
  }
  return dependencies;
}

function parseReportSynthesizerScores(value: string): ReportSynthesizerDependency["scores"] {
  return value.split(";").flatMap((part) => {
    const trimmed = part.trim();
    if (!trimmed) {
      return [];
    }
    const scoreMatch = /(-?\d+(?:\.\d+)?)\s*$/.exec(trimmed);
    const score = scoreMatch ? clampReportSynthesizerScore(Number(scoreMatch[1])) : undefined;
    const dimension = scoreMatch ? trimmed.slice(0, scoreMatch.index).trim() : trimmed;
    return [{
      dimension: dimension || "Score",
      ...(score !== undefined ? { score } : {})
    }];
  });
}

function buildReportSynthesizerRisks(dependencies: ReportSynthesizerDependency[]): ReportSynthesizerRisk[] {
  const risks: ReportSynthesizerRisk[] = [];
  for (const dependency of dependencies) {
    if (dependency.status === "blocked" || dependency.status === "failed") {
      risks.push({
        id: `blocked-${dependency.sectionId}`,
        severity: "high",
        category: "blocked-section",
        title: `${dependency.title} did not complete.`,
        detail: `${dependency.title} status is ${dependency.status}, so report confidence is reduced until the section is repaired and rerun.`,
        recommendation: `Resolve the ${dependency.title} blocker and rerun synthesis before delivery.`,
        sourceSectionId: dependency.sectionId,
        sourceSectionTitle: dependency.title,
        launchImpact: 4
      });
    }
    const materialDependencyFindings = dependency.findings.filter((finding) => finding.severity !== "info");
    if (materialDependencyFindings.length > 0) {
      const highestSeverity = materialDependencyFindings
        .map((finding) => finding.severity)
        .sort((left, right) => reportSynthesizerSeverityRank(right) - reportSynthesizerSeverityRank(left))[0] ?? "medium";
      const topTitles = materialDependencyFindings.map((finding) => finding.title).slice(0, 3);
      risks.push({
        id: `${dependency.sectionId}-unresolved-findings`,
        severity: highestSeverity,
        category: "dependency-risk-order",
        title: `${dependency.title} has unresolved launch-readiness findings.`,
        detail: `${dependency.title} contributed ${materialDependencyFindings.length} material finding${materialDependencyFindings.length === 1 ? "" : "s"} to the readiness order: ${topTitles.join("; ")}.`,
        recommendation: `Use the ${dependency.title} remediation items as the source-of-truth fixes, assign owners, and rerun synthesis after they are resolved or explicitly accepted.`,
        sourceSectionId: dependency.sectionId,
        sourceSectionTitle: dependency.title,
        launchImpact: reportSynthesizerGroupedLaunchImpact(dependency, materialDependencyFindings)
      });
    }
    for (const [index, score] of dependency.scores.entries()) {
      if (score.score !== undefined && score.score < 75) {
        risks.push({
          id: `${dependency.sectionId}-score-${index + 1}`,
          severity: score.score < 50 ? "high" : score.score < 65 ? "medium" : "low",
          category: "score",
          title: `${score.dimension} score is below target.`,
          detail: `${dependency.title} reported ${score.dimension} at ${score.score}/100, which reduces confidence in this report area.`,
          recommendation: score.rationale ?? `Review ${dependency.title} evidence and raise ${score.dimension} before treating the report as clean.`,
          sourceSectionId: dependency.sectionId,
          sourceSectionTitle: dependency.title,
          launchImpact: score.score < 50 ? 4 : 2
        });
      }
    }
  }
  return dedupeReportSynthesizerRisks(risks)
    .sort((a, b) => reportSynthesizerRiskRank(b) - reportSynthesizerRiskRank(a))
    .slice(0, 12);
}

function buildReportSynthesizerScoreSummary(
  dependencies: ReportSynthesizerDependency[],
  risks: ReportSynthesizerRisk[]
): {
  score: number;
  baseScore: number;
  penalties: Array<{ id: string; label: string; points: number }>;
  rationale: string;
} {
  const sectionScores = dependencies.flatMap((dependency) => dependency.scores.map((score) => score.score).filter((score): score is number => score !== undefined));
  const baseScore = sectionScores.length > 0
    ? Math.round(sectionScores.reduce((total, score) => total + score, 0) / sectionScores.length)
    : dependencies.length > 0 ? 82 : 60;
  const penalties: Array<{ id: string; label: string; points: number }> = [];
  const blockedCount = dependencies.filter((dependency) => dependency.status === "blocked" || dependency.status === "failed" || dependency.status === "partial").length;
  if (dependencies.length === 0) {
    penalties.push({ id: "missing-dependencies", label: "No completed dependency sections supplied", points: 20 });
  }
  if (blockedCount > 0) {
    penalties.push({ id: "blocked-sections", label: `${blockedCount} dependency section${blockedCount === 1 ? "" : "s"} incomplete, blocked, or failed`, points: Math.min(25, blockedCount * 12) });
  }
  const highRiskCount = risks.filter((risk) => risk.severity === "critical" || risk.severity === "high").length;
  const mediumRiskCount = risks.filter((risk) => risk.severity === "medium").length;
  if (highRiskCount > 0) {
    penalties.push({ id: "high-risks", label: `${highRiskCount} high or critical risk${highRiskCount === 1 ? "" : "s"}`, points: Math.min(30, highRiskCount * 10) });
  }
  if (mediumRiskCount > 0) {
    penalties.push({ id: "medium-risks", label: `${mediumRiskCount} medium risk${mediumRiskCount === 1 ? "" : "s"}`, points: Math.min(15, mediumRiskCount * 5) });
  }
  const missingEvidenceCount = dependencies.filter((dependency) => dependency.findings.length === 0 && dependency.scores.length === 0).length;
  if (missingEvidenceCount > 0) {
    penalties.push({ id: "thin-evidence", label: `${missingEvidenceCount} dependency section${missingEvidenceCount === 1 ? "" : "s"} lacked findings and scores`, points: Math.min(12, missingEvidenceCount * 4) });
  }
  const totalPenalty = penalties.reduce((total, penalty) => total + penalty.points, 0);
  const score = clampReportSynthesizerScore(baseScore - totalPenalty);
  return {
    score,
    baseScore,
    penalties,
    rationale: penalties.length > 0
      ? `Started from dependency score average ${baseScore}/100 and applied ${totalPenalty} points of blocker, risk, or evidence penalties.`
      : `Dependency score average is ${baseScore}/100 with no blocker, risk, or evidence penalties.`
  };
}

function renderReportSynthesizerMarkdown(section: ReportSection): string {
  return [
    `# ${section.title}`,
    "",
    `Result: ${section.result}`,
    `Status: ${section.status}`,
    ...(section.scores[0]?.score !== undefined ? [`Score: ${section.scores[0].score}/100`] : []),
    "",
    "## Summary",
    section.summary,
    "",
    "## Top Findings",
    ...(section.findings.length > 0
      ? section.findings.map((finding) => `- [${finding.severity}] ${finding.title}${finding.recommendation ? ` Recommendation: ${finding.recommendation}` : ""}`)
      : ["- No material findings reported."]),
    "",
    "## Checklist",
    ...(section.checklist.length > 0
      ? section.checklist.map((item) => `- [${item.status}] ${item.label}${item.note ? ` ${item.note}` : ""}`)
      : ["- No checklist items reported."]),
    "",
    "## Evidence",
    ...(section.evidence.length > 0
      ? section.evidence.map((item) => `- ${item.label}${item.note ? ` - ${item.note}` : ""}`)
      : ["- No evidence references reported."])
  ].join("\n");
}

function renderReportSynthesizerNarrative(
  title: string,
  dependencies: ReportSynthesizerDependency[],
  risks: ReportSynthesizerRisk[],
  scoreSummary: ReturnType<typeof buildReportSynthesizerScoreSummary>
): string {
  const riskLines = risks.slice(0, 5).map((risk, index) => `${index + 1}. ${risk.severity}: ${risk.title} (${risk.sourceSectionTitle})`);
  return [
    `${title} synthesized ${dependencies.length} completed dependency section${dependencies.length === 1 ? "" : "s"} into a ranked risk and score view.`,
    `Score basis: ${scoreSummary.rationale}`,
    riskLines.length > 0 ? `Top risks:\n${riskLines.join("\n")}` : "No material top risks were available from dependency sections."
  ].join("\n\n");
}

function renderReportSynthesizerCustomerNarrative(
  isScoreSection: boolean,
  risks: ReportSynthesizerRisk[],
  scoreSummary: ReturnType<typeof buildReportSynthesizerScoreSummary>
): string {
  if (isScoreSection) {
    return `The ReportOps score is ${scoreSummary.score}/100. ${scoreSummary.penalties.length > 0 ? `The score reflects ${scoreSummary.penalties.map((penalty) => penalty.label).join(", ")}.` : "No score penalties were applied from the completed sections."}`;
  }
  if (risks.length === 0) {
    return "The completed sections did not surface material risks that change the launch-readiness priority order.";
  }
  return `The highest-priority follow-up is ${risks[0]?.title}. Address the ranked items in order because they combine severity, section score impact, and launch impact.`;
}

function normalizeReportSynthesizerSeverity(value: unknown): ReportSection["findings"][number]["severity"] {
  if (value === "critical" || value === "high" || value === "medium" || value === "low" || value === "info") {
    return value;
  }
  return "info";
}

function clampReportSynthesizerScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function reportSynthesizerLaunchImpact(
  dependency: ReportSynthesizerDependency,
  finding: ReportSynthesizerDependency["findings"][number]
): number {
  const text = `${dependency.sectionId} ${dependency.title} ${finding.title} ${finding.detail ?? ""}`.toLowerCase();
  let impact = 1;
  if (/security|auth|authorization|secret|dependency|payment|billing/.test(text)) impact += 2;
  if (/ux|launch|workflow|onboarding|browser|performance|scale|operations/.test(text)) impact += 1;
  if (finding.severity === "critical" || finding.severity === "high") impact += 1;
  return Math.min(5, impact);
}

function reportSynthesizerRiskRank(risk: ReportSynthesizerRisk): number {
  return reportSynthesizerSeverityRank(risk.severity) * 100 + risk.launchImpact * 10;
}

function reportSynthesizerSeverityRank(severity: ReportSection["findings"][number]["severity"]): number {
  const severityRank: Record<ReportSection["findings"][number]["severity"], number> = {
    critical: 5,
    high: 4,
    medium: 3,
    low: 2,
    info: 1
  };
  return severityRank[severity];
}

function reportSynthesizerGroupedLaunchImpact(
  dependency: ReportSynthesizerDependency,
  findings: ReportSynthesizerDependency["findings"]
): number {
  return Math.max(...findings.map((finding) => reportSynthesizerLaunchImpact(dependency, finding)), 1);
}

function dedupeReportSynthesizerRisks(risks: ReportSynthesizerRisk[]): ReportSynthesizerRisk[] {
  const seen = new Set<string>();
  const deduped: ReportSynthesizerRisk[] = [];
  for (const risk of risks) {
    const key = `${risk.sourceSectionId}:${risk.title.toLowerCase()}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    deduped.push(risk);
  }
  return deduped;
}

function reportSectionTitleFromGoal(goal: string): string {
  const explicitTitle = /^Report section title:\s*(.+)$/im.exec(goal);
  if (explicitTitle?.[1]?.trim()) {
    return explicitTitle[1].trim();
  }
  const match = /Produce the (.+?) report section\b/i.exec(goal);
  return match?.[1]?.trim() || "Workflow Review";
}

function reportSectionIdFromGoal(goal: string): string | undefined {
  const match = /^[-*\s]*(?:Report section ID|sectionId):?\s*([a-zA-Z0-9._:-]+)\b/im.exec(goal);
  return match?.[1]?.trim();
}

function slugReportSectionTitle(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "workflow-review";
}

function sentenceTitle(text: string): string {
  const trimmed = text.trim();
  const sentence = trimmed.split(/(?<=[.!?])\s+/)[0]?.trim() || trimmed;
  return sentence.length > 140 ? `${sentence.slice(0, 137).trimEnd()}...` : sentence;
}
