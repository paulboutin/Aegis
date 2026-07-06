import { ReportProfileDefinition } from "./orchestration";
import { REPORTOPS_PREFLIGHT_ARTIFACTS } from "./reportops-measurements";

export function reportopsReportProfiles(): ReportProfileDefinition[] {
  return [
    {
      id: "reportops-signal-scan-v1",
      label: "ReportOps Signal Scan",
      template: reportopsTemplate(),
      sections: [
        workflowSection(
          "code-quality",
          "Code Quality Scan",
          true,
          "code-security-qa",
          [
            "intake.scope-completeness",
            "quality.documentation-posture",
            "quality.test-posture",
            "quality.lint-type-posture",
            "quality.code-smell-signals"
          ],
          [...REPORTOPS_PREFLIGHT_ARTIFACTS, "sandbox/sandbox-result.json"]
        ),
        workflowSection(
          "security-quick-pass",
          "Security Quick Pass",
          true,
          "security-pentest-lite",
          ["security.dependency-risk", "security.secrets-and-config"],
          [...REPORTOPS_PREFLIGHT_ARTIFACTS, "pentest/scope.json"]
        ),
        workflowSection(
          "top-risks",
          "Top Risks And Fix Order",
          true,
          "report-synthesizer",
          ["report.risk-fix-order"],
          ["quality/review.json", "security/review.json", "pentest/findings.json"],
          ["code-quality", "security-quick-pass"]
        ),
        workflowSection(
          "score-summary",
          "ReportOps Score Summary",
          true,
          "report-synthesizer",
          ["report.reportops-score-summary"],
          ["report/section-index.json", "report/risk-fix-order.json"],
          ["top-risks"]
        )
      ],
      delivery: {
        mode: "gmail-draft"
      }
    },
    {
      id: "reportops-launch-audit-v1",
      label: "ReportOps Launch Audit",
      template: reportopsTemplate(),
      sections: [
        workflowSection("code-quality", "Code Quality And Test Posture", true, "code-security-qa", [
          "intake.scope-completeness",
          "quality.documentation-posture",
          "quality.test-posture",
          "quality.lint-type-posture",
          "quality.code-smell-signals",
          "security.dependency-risk"
        ]),
        workflowSection("security", "Security And Authorization Review", true, "security-pentest-lite", [
          "security.secrets-and-config",
          "security.auth-data-surface"
        ]),
        workflowSection("ux-readiness", "UX Readiness Review", true, "ux-audit", ["ux.readiness"]),
        workflowSection("launch-workflow-risk", "Launch Workflow Risk", true, "report-synthesizer", [
          "launch.workflow-risk",
          "report.risk-fix-order",
          "report.reportops-score-summary"
        ], ["quality/review.json", "security/review.json", "qa/report.json"], ["code-quality", "security", "ux-readiness"]),
        workflowSection("payment-billing", "Payment And Billing Workflow Review", false, "single-agent-analysis", [
          "security.auth-data-surface",
          "launch.workflow-risk"
        ])
      ],
      delivery: {
        mode: "gmail-draft"
      }
    },
    {
      id: "reportops-scale-diligence-v1",
      label: "ReportOps Scale Diligence",
      template: reportopsTemplate(),
      sections: [
        workflowSection("architecture", "Code Quality And Architecture Review", true, "code-security-qa", [
          "intake.scope-completeness",
          "quality.documentation-posture",
          "quality.test-posture",
          "quality.lint-type-posture",
          "quality.code-smell-signals",
          "architecture.scale-fit"
        ], [...REPORTOPS_PREFLIGHT_ARTIFACTS, "sandbox/sandbox-result.json", "sandbox/sandbox-summary.json"]),
        workflowSection("security-data-exposure", "Security And Data Exposure Review", true, "security-pentest-lite", [
          "security.secrets-and-config",
          "security.auth-data-surface",
          "security.dependency-risk"
        ]),
        workflowSection("ux", "UX Readiness Review", true, "ux-audit", ["ux.readiness"]),
        workflowSection("performance", "Performance Review", true, "single-agent-analysis", ["performance.readiness"], [
          ...REPORTOPS_PREFLIGHT_ARTIFACTS,
          "sandbox/sandbox-result.json",
          "sandbox/sandbox-summary.json",
          "qa/report.json",
          "qa/network-observations.json",
          "performance/report.json",
          "performance/network-observations.json",
          "browser/network-observations.json"
        ]),
        workflowSection("scale-readiness", "Scale And Operational Readiness Review", true, "report-synthesizer", [
          "operations.scale-readiness",
          "report.risk-fix-order",
          "report.reportops-score-summary"
        ], ["quality/review.json", "security/review.json", "database/risk-notes.md"], ["architecture", "security-data-exposure", "performance"]),
        workflowSection("stakeholder-memo", "Stakeholder Diligence Memo", true, "research-memo", [
          "report.risk-fix-order",
          "report.reportops-score-summary"
        ], ["report/section-index.json", "report/risk-fix-order.json"], ["scale-readiness"]),
        workflowSection("additional-source", "Additional Source Or System Review", false, "single-agent-analysis", [
          "quality.code-smell-signals",
          "security.secrets-and-config"
        ])
      ],
      delivery: {
        mode: "gmail-draft"
      }
    }
  ];
}

function reportopsTemplate(): ReportProfileDefinition["template"] {
  return {
    renderer: "html-to-pdf",
    templateId: "reportops-report-v1",
    brand: {
      name: "ReportOps",
      primaryColor: "#007a72"
    }
  };
}

function workflowSection(
  id: string,
  title: string,
  required: boolean,
  workflowTemplateId: string,
  measurementIds: string[] = [],
  inputArtifacts: string[] = [...REPORTOPS_PREFLIGHT_ARTIFACTS],
  dependsOn: string[] = []
): ReportProfileDefinition["sections"][number] {
  return {
    id,
    title,
    required,
    dependsOn,
    producer: {
      mode: "workflow-run",
      workflowTemplateId,
      workflowRequest: workflowTemplateId === "report-synthesizer"
        ? reportSynthesizerWorkflowRequest(title, measurementIds)
        : workflowRequest(title, measurementIds),
      inputArtifacts
    },
    outputContract: {
      sectionJsonPath: "final/report-section.json",
      sectionMarkdownPath: "final/report-section.md"
    }
  };
}

function reportSynthesizerWorkflowRequest(title: string, measurementIds: string[]): string {
  const measurementLine = measurementIds.length > 0
    ? ` Cover ReportOps measurements: ${measurementIds.join(", ")}.`
    : "";
  return `Produce the ${title} synthesis section as report.section.v1 using existing upstream artifacts before re-reading source files and from completed dependency sections only.${measurementLine} Set status to the workflow execution state and set result separately as pass, fail, watch, or not_applicable for the customer-facing outcome. Build top-risk ordering from prior section findings, severity, score impact, confidence, and launch impact. Generate a ReportOps score summary with penalties for missing evidence, blocked sections, failed prerequisites, and fallback-style low-confidence producers. Include customerNarrative or customerNarrativeParagraphs with schema IDs, internal measurement IDs, and workflow artifact paths stripped. Use meaningful score labels, unique evidence labels, and recommendation labels that do not repeat their details.`;
}

function workflowRequest(title: string, measurementIds: string[]): string {
  const measurementLine = measurementIds.length > 0
    ? ` Cover ReportOps measurements: ${measurementIds.join(", ")}.`
    : "";
  return `Produce the ${title} report section as report.section.v1 using existing upstream artifacts before re-reading source files.${measurementLine} Set status to the workflow execution state and set result separately as pass, fail, watch, or not_applicable for the customer-facing outcome. Include customerNarrative or customerNarrativeParagraphs with schema IDs, internal measurement IDs, and workflow artifact paths stripped. Use meaningful score labels, unique evidence labels, and recommendation labels that do not repeat their details.`;
}
