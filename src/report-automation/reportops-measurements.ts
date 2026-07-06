export type ReportOpsReportPlan = "signal-scan" | "launch-audit" | "scale-diligence";

export type ReportOpsMeasurementDimension =
  | "intake"
  | "code-quality"
  | "security"
  | "ux"
  | "launch"
  | "architecture"
  | "performance"
  | "operations"
  | "database"
  | "reporting";

export interface ReportOpsMeasurementDefinition {
  id: string;
  label: string;
  dimension: ReportOpsMeasurementDimension;
  plans: ReportOpsReportPlan[];
  owningRole: string;
  primaryArtifacts: string[];
  reusableArtifact?: string;
  description: string;
}

export const REPORTOPS_PREFLIGHT_ARTIFACTS = [
  "orders/order.json",
  "source/source-manifest.json",
  "source/quarantine-report.json",
  "quality/preflight-summary.json",
  "sandbox/sandbox-summary.json"
] as const;

export const REPORTOPS_MEASUREMENT_CATALOG: ReportOpsMeasurementDefinition[] = [
  {
    id: "intake.scope-completeness",
    label: "Scope completeness",
    dimension: "intake",
    plans: ["signal-scan", "launch-audit", "scale-diligence"],
    owningRole: "report-intake-coordinator",
    primaryArtifacts: ["orders/order.json", "source/source-manifest.json", "database/access-request.json"],
    reusableArtifact: "report/intake-summary.json",
    description: "Confirms order fields, source availability, NDA status, database posture, delivery target, and selected report profile."
  },
  {
    id: "quality.documentation-posture",
    label: "Documentation posture",
    dimension: "code-quality",
    plans: ["signal-scan", "launch-audit", "scale-diligence"],
    owningRole: "code-security-qa:code-quality-reviewer",
    primaryArtifacts: [...REPORTOPS_PREFLIGHT_ARTIFACTS],
    reusableArtifact: "quality/preflight-summary.json",
    description: "Measures README/docs, architecture notes, environment examples, runbook clues, and project setup clarity from quarantine inspection."
  },
  {
    id: "quality.test-posture",
    label: "Test posture",
    dimension: "code-quality",
    plans: ["signal-scan", "launch-audit", "scale-diligence"],
    owningRole: "code-security-qa:code-quality-reviewer",
    primaryArtifacts: [...REPORTOPS_PREFLIGHT_ARTIFACTS, "sandbox/sandbox-result.json"],
    reusableArtifact: "quality/preflight-summary.json",
    description: "Measures test scripts, test files, coverage configuration, CI evidence, and sandbox test/build results."
  },
  {
    id: "quality.lint-type-posture",
    label: "Lint and type posture",
    dimension: "code-quality",
    plans: ["signal-scan", "launch-audit", "scale-diligence"],
    owningRole: "code-security-qa:code-quality-reviewer",
    primaryArtifacts: [...REPORTOPS_PREFLIGHT_ARTIFACTS, "sandbox/sandbox-result.json"],
    reusableArtifact: "quality/preflight-summary.json",
    description: "Measures formatter, lint, type-check, compiler configuration, scripts, and deterministic command evidence."
  },
  {
    id: "quality.code-smell-signals",
    label: "Code smell signals",
    dimension: "code-quality",
    plans: ["signal-scan", "launch-audit", "scale-diligence"],
    owningRole: "code-security-qa:static-analysis-qa",
    primaryArtifacts: [...REPORTOPS_PREFLIGHT_ARTIFACTS, "quality/findings.json"],
    reusableArtifact: "quality/preflight-summary.json",
    description: "Flags TODO/FIXME/HACK density, large files, generated/vendor content, suspicious configuration drift, and maintainability hot spots."
  },
  {
    id: "security.dependency-risk",
    label: "Dependency risk",
    dimension: "security",
    plans: ["signal-scan", "launch-audit", "scale-diligence"],
    owningRole: "code-security-qa:dependency-risk-reviewer",
    primaryArtifacts: [...REPORTOPS_PREFLIGHT_ARTIFACTS, "security/dependency-review.json"],
    reusableArtifact: "quality/preflight-summary.json",
    description: "Reviews manifests, lockfiles, audit output, outdated ecosystem clues, and supply-chain exposure."
  },
  {
    id: "security.secrets-and-config",
    label: "Secrets and configuration exposure",
    dimension: "security",
    plans: ["signal-scan", "launch-audit", "scale-diligence"],
    owningRole: "security-pentest-lite:api-prober",
    primaryArtifacts: ["source/quarantine-report.json", "pentest/evidence-manifest.json", "pentest/findings.json"],
    reusableArtifact: "source/quarantine-report.json",
    description: "Checks secret patterns, exposed keys, dangerous environment defaults, unsafe CORS/header posture, and config disclosure."
  },
  {
    id: "security.auth-data-surface",
    label: "Authorization and data surface",
    dimension: "security",
    plans: ["launch-audit", "scale-diligence"],
    owningRole: "security-pentest-lite:attack-surface-mapper",
    primaryArtifacts: ["pentest/scope.json", "pentest/attack-surface.json", "database/schema-summary.json"],
    description: "Maps auth boundaries, admin routes, API surfaces, sensitive tables, and data exposure paths from available evidence."
  },
  {
    id: "ux.readiness",
    label: "UX readiness",
    dimension: "ux",
    plans: ["launch-audit", "scale-diligence"],
    owningRole: "ux-audit:ux-auditor",
    primaryArtifacts: ["qa/report.json", "qa/evidence-manifest.json"],
    description: "Measures core page usability, responsive rendering, console/network errors, accessibility clues, and launch-blocking UX issues."
  },
  {
    id: "launch.workflow-risk",
    label: "Launch workflow risk",
    dimension: "launch",
    plans: ["launch-audit"],
    owningRole: "launch-readiness-reviewer",
    primaryArtifacts: ["quality/review.json", "security/review.json", "qa/report.json"],
    description: "Ranks release, onboarding, payment, operational, and remediation risks that can block a launch."
  },
  {
    id: "architecture.scale-fit",
    label: "Architecture scale fit",
    dimension: "architecture",
    plans: ["scale-diligence"],
    owningRole: "architecture-reviewer",
    primaryArtifacts: ["source/source-manifest.json", "quality/review.json", "database/schema-summary.json"],
    description: "Reviews modularity, boundaries, dependency structure, deployment assumptions, and scale-sensitive design choices."
  },
  {
    id: "performance.readiness",
    label: "Performance readiness",
    dimension: "performance",
    plans: ["scale-diligence"],
    owningRole: "performance-reviewer",
    primaryArtifacts: ["sandbox/sandbox-summary.json", "qa/network-observations.json", "source/source-manifest.json"],
    description: "Reviews build/runtime weight, obvious expensive paths, frontend/network clues, and missing performance instrumentation."
  },
  {
    id: "operations.scale-readiness",
    label: "Operational scale readiness",
    dimension: "operations",
    plans: ["scale-diligence"],
    owningRole: "scale-readiness-reviewer",
    primaryArtifacts: ["source/source-manifest.json", "quality/review.json", "database/risk-notes.md"],
    description: "Measures deployment, observability, backup, incident, data migration, and maintainability readiness."
  },
  {
    id: "report.risk-fix-order",
    label: "Top risks and fix order",
    dimension: "reporting",
    plans: ["signal-scan", "launch-audit", "scale-diligence"],
    owningRole: "report-synthesizer",
    primaryArtifacts: ["quality/review.json", "security/review.json", "pentest/findings.json", "qa/report.json"],
    description: "Deduplicates findings across sections and produces a prioritized remediation order."
  },
  {
    id: "report.reportops-score-summary",
    label: "ReportOps score summary",
    dimension: "reporting",
    plans: ["signal-scan", "launch-audit", "scale-diligence"],
    owningRole: "report-synthesizer",
    primaryArtifacts: ["report/section-index.json", "report/risk-fix-order.json"],
    description: "Calculates the score summary from completed section scores, known blockers, and missing-evidence penalties."
  }
];

export function reportopsMeasurementsForPlan(plan: ReportOpsReportPlan): ReportOpsMeasurementDefinition[] {
  return REPORTOPS_MEASUREMENT_CATALOG.filter((measurement) => measurement.plans.includes(plan));
}

export function reportopsMeasurementIdsForPlan(plan: ReportOpsReportPlan): string[] {
  return reportopsMeasurementsForPlan(plan).map((measurement) => measurement.id);
}
