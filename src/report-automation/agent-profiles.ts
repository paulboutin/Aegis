export interface ReportAutomationAgentProfile {
  id: string;
  role: "source-intake-agent" | "sandbox-builder" | "database-inspector" | "report-synthesizer";
  label: string;
  promptProfile: string;
  toolAllowlist: string[];
  inputArtifacts: string[];
  outputArtifacts: string[];
  policyClasses: string[];
}

export function reportAutomationAgentProfiles(): ReportAutomationAgentProfile[] {
  return [
    {
      id: "report-automation:source-intake-agent",
      role: "source-intake-agent",
      label: "Report Source Intake Agent",
      promptProfile: "report-source-intake",
      toolAllowlist: ["source:acquire", "source:quarantine-inspect", "source:manifest", "source:malware-scan", "source:secret-scan", "filesystem:workspace-write"],
      inputArtifacts: ["orders/order.json", "approvals/nda-clearance.json"],
      outputArtifacts: ["source/source-manifest.json", "source/quarantine-report.json", "source/secret-scan.json"],
      policyClasses: ["source-read", "sandbox-prep"]
    },
    {
      id: "report-automation:sandbox-builder",
      role: "sandbox-builder",
      label: "Report Sandbox Builder",
      promptProfile: "report-sandbox-builder",
      toolAllowlist: ["sandbox:plan", "sandbox:run", "filesystem:workspace-read", "filesystem:workspace-write"],
      inputArtifacts: ["source/source-manifest.json", "source/quarantine-report.json"],
      outputArtifacts: ["sandbox/sandbox-plan.json", "sandbox/sandbox-summary.json"],
      policyClasses: ["sandbox-exec"]
    },
    {
      id: "report-automation:database-inspector",
      role: "database-inspector",
      label: "Report Database Inspector",
      promptProfile: "report-database-inspector",
      toolAllowlist: ["database:intake-review", "database:schema-inspect", "filesystem:workspace-write"],
      inputArtifacts: ["orders/order.json", "approvals/database-access.json"],
      outputArtifacts: ["database/access-request.json", "database/schema-summary.json", "database/table-inventory.json", "database/redaction-check.json", "database/risk-notes.md"],
      policyClasses: ["database-read", "approval-gated"]
    },
    {
      id: "report-automation:report-synthesizer",
      role: "report-synthesizer",
      label: "Report Synthesizer",
      promptProfile: "report-synthesizer",
      toolAllowlist: ["report:normalize-section", "report:render-html", "report:print-pdf", "report:verify", "filesystem:workspace-read", "filesystem:workspace-write"],
      inputArtifacts: ["report/measurement-plan.json", "report/report-data.json", "quality/preflight-summary.json", "sandbox/sandbox-summary.json"],
      outputArtifacts: ["final/report-section.json", "final/report-section.md", "report/report-data.json", "report/report.html", "final/report.pdf"],
      policyClasses: ["read-only", "report-write"]
    }
  ];
}
