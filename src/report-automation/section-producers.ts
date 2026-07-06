import { RunRecord } from "../shared/types";
import { ReportSection, reportSectionSchema } from "./contracts";

export interface PentestLiteFindingInput {
  id: string;
  status: "candidate" | "confirmed" | "blocked" | "out-of-scope";
  severity: "info" | "low" | "medium" | "high" | "critical";
  category: string;
  summary: string;
  detail: string;
  target?: string;
  evidenceArtifacts: string[];
  recommendation: string;
  confidence?: number;
  boundary?: string;
}

export interface PentestLiteEvidenceInput {
  path: string;
  kind?: string;
  target?: string;
  description?: string;
}

export function buildPentestLiteReportSection(
  run: Pick<RunRecord, "id" | "workflowTemplateId" | "goal">,
  findings: PentestLiteFindingInput[],
  evidenceArtifacts: PentestLiteEvidenceInput[],
  options: { sectionId?: string; title?: string } = {}
): ReportSection {
  const evidenceByPath = new Map<string, PentestLiteEvidenceInput>();
  for (const artifact of evidenceArtifacts) {
    evidenceByPath.set(artifact.path, artifact);
  }
  for (const finding of findings) {
    for (const artifactPath of finding.evidenceArtifacts) {
      if (!evidenceByPath.has(artifactPath)) {
        evidenceByPath.set(artifactPath, {
          path: artifactPath,
          kind: "referenced-evidence",
          description: "Evidence artifact referenced by a validated finding."
        });
      }
    }
  }

  const evidenceIdByPath = new Map<string, string>();
  const evidence = Array.from(evidenceByPath.values()).map((artifact, index) => {
    const id = `evidence-${index + 1}`;
    evidenceIdByPath.set(artifact.path, id);
    return {
      id,
      label: artifact.description ?? artifact.kind ?? artifact.path,
      artifactPath: artifact.path,
      note: artifact.target ? `Target: ${artifact.target}` : undefined
    };
  });
  const evidenceRefs = evidence.map((item) => item.id);

  const section = {
    schemaVersion: "report.section.v1" as const,
    sectionId: options.sectionId ?? reportSectionIdFromGoal(run.goal) ?? "security-pentest-lite",
    title: options.title ?? reportSectionTitleFromGoal(run.goal) ?? "Security Pentest Lite",
    status: findings.some((finding) => finding.status === "blocked") ? "partial" as const : "completed" as const,
    result: findings.some((finding) => finding.severity === "critical" || finding.severity === "high")
      ? "fail" as const
      : findings.some((finding) => finding.severity === "medium" || finding.status === "blocked")
        ? "watch" as const
        : "pass" as const,
    summary: `Security review completed with ${findings.length} validated finding${findings.length === 1 ? "" : "s"} and ${evidence.length} evidence artifact${evidence.length === 1 ? "" : "s"}.`,
    customerNarrative: pentestCustomerNarrative(findings, evidence),
    customerNarrativeParagraphs: pentestCustomerNarrative(findings, evidence).split(/\n\n+/),
    narrative: pentestCustomerNarrative(findings, evidence),
    findings: findings.map((finding) => ({
      id: finding.id,
      severity: finding.severity,
      category: finding.category,
      title: finding.summary,
      detail: [
        finding.detail,
        finding.target ? `Target: ${finding.target}` : undefined,
        typeof finding.confidence === "number" ? `Confidence: ${Math.round(finding.confidence * 100)}%.` : undefined,
        finding.boundary ? `Test boundary: ${finding.boundary}` : undefined
      ].filter(Boolean).join("\n\n"),
      recommendation: finding.recommendation,
      evidenceRefs: finding.evidenceArtifacts
        .map((artifactPath) => evidenceIdByPath.get(artifactPath))
        .filter((id): id is string => Boolean(id))
    })),
    evidence,
    scores: [
      {
        dimension: "Security readiness",
        score: scorePentestFindings(findings),
        label: securityReadinessLabel(findings),
        rationale: "Score is derived from validated pentest-lite finding severity distribution.",
        evidenceRefs
      }
    ],
    checklist: [
      {
        label: "Scope validated",
        status: findings.some((finding) => finding.category === "scope" && finding.status === "blocked") ? "fail" as const : "pass" as const,
        evidenceRefs
      },
      {
        label: "Evidence references validated",
        status: findings.every((finding) => finding.evidenceArtifacts.length > 0 || finding.status === "out-of-scope") ? "pass" as const : "warn" as const,
        evidenceRefs
      },
      {
        label: "Auth/data and dependency surfaces mapped",
        status: findings.some((finding) => finding.category === "auth-data-surface" || finding.category === "dependency") ? "pass" as const : "warn" as const,
        evidenceRefs
      },
      {
        label: "Report section contract emitted",
        status: "pass" as const
      }
    ],
    metadata: {
      runId: run.id,
      workflowTemplateId: run.workflowTemplateId,
      confidence: pentestConfidenceLabel(findings),
      testBoundaries: Array.from(new Set(findings.map((finding) => finding.boundary).filter((value): value is string => Boolean(value)))),
      sourceArtifacts: ["pentest/report.json", "pentest/validated-findings.json", "pentest/evidence-manifest.json", "pentest/auth-data-surface.json", "pentest/dependency-review.json"]
    }
  };

  return reportSectionSchema.parse(section);
}

function pentestCustomerNarrative(findings: PentestLiteFindingInput[], evidence: ReportSection["evidence"]): string {
  const materialFindings = findings.filter((finding) => finding.severity !== "info" && finding.status !== "out-of-scope");
  const categories = Array.from(new Set(findings.map((finding) => finding.category).filter(Boolean))).slice(0, 5);
  const highSeverity = findings.filter((finding) => finding.severity === "critical" || finding.severity === "high").length;
  const blocked = findings.filter((finding) => finding.status === "blocked").length;
  const first = materialFindings.length > 0
    ? `The security review found ${materialFindings.length} material issue${materialFindings.length === 1 ? "" : "s"} across ${categories.length > 0 ? categories.join(", ") : "the reviewed attack surface"}. ${highSeverity} high-or-critical issue${highSeverity === 1 ? "" : "s"} require owner review before customer delivery.`
    : `The security review did not identify high-confidence material issues in the available evidence. ${evidence.length} evidence artifact${evidence.length === 1 ? "" : "s"} supported the assessment.`;
  const second = blocked > 0
    ? `${blocked} security check${blocked === 1 ? "" : "s"} could not complete. Treat related scores as lower confidence until the target or evidence path is rerun.`
    : "The review stayed within the authorized scope and produced evidence for the mapped target, source, dependency, and configuration checks.";
  return `${first}\n\n${second}`;
}

function reportSectionIdFromGoal(goal: string): string | undefined {
  const match = /^Report section ID:\s*([a-zA-Z0-9._:-]+)\s*$/im.exec(goal);
  return match?.[1]?.trim();
}

function reportSectionTitleFromGoal(goal: string): string | undefined {
  const match = /^Report section title:\s*(.+)$/im.exec(goal);
  return match?.[1]?.trim();
}

export function renderReportSectionMarkdown(section: ReportSection): string {
  return [
    `# ${section.title}`,
    "",
    `Status: ${section.status}`,
    "",
    "## Summary",
    section.summary,
    "",
    ...(section.narrative ? ["## Narrative", section.narrative, ""] : []),
    "## Findings",
    ...(section.findings.length > 0
      ? section.findings.map((finding) => `- [${finding.severity}] ${finding.title}`)
      : ["- No findings."]),
    "",
    "## Evidence",
    ...(section.evidence.length > 0
      ? section.evidence.map((evidence) => `- ${evidence.label}${evidence.artifactPath ? ` (${evidence.artifactPath})` : ""}`)
      : ["- No evidence artifacts."]),
    ""
  ].join("\n");
}

function scorePentestFindings(findings: PentestLiteFindingInput[]): number {
  const penalty = findings.reduce((total, finding) => total + severityPenalty(finding.severity), 0);
  const boundaryPenalty = findings.some((finding) => finding.boundary) ? 4 : 0;
  return Math.max(0, 100 - penalty - boundaryPenalty);
}

function severityPenalty(severity: PentestLiteFindingInput["severity"]): number {
  switch (severity) {
    case "critical": return 35;
    case "high": return 22;
    case "medium": return 12;
    case "low": return 5;
    case "info": return 0;
  }
}

function securityReadinessLabel(findings: PentestLiteFindingInput[]): string {
  if (findings.some((finding) => finding.severity === "critical")) {
    return "Critical issues";
  }
  if (findings.some((finding) => finding.severity === "high")) {
    return "High-risk issues";
  }
  if (findings.some((finding) => finding.severity === "medium")) {
    return findings.every((finding) => finding.category === "headers" || finding.severity === "info")
      ? "Header hygiene issues"
      : "Moderate security issues";
  }
  return "No high-risk issues";
}

function pentestConfidenceLabel(findings: PentestLiteFindingInput[]): string {
  const confidences = findings
    .map((finding) => finding.confidence)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  if (confidences.length === 0) {
    return "bounded";
  }
  const average = confidences.reduce((total, value) => total + value, 0) / confidences.length;
  return average >= 0.8 ? "normal" : average >= 0.65 ? "bounded" : "low";
}
