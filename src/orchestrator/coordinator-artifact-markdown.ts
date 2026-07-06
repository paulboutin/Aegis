import type {
  CoordinatorDesignDocRecord,
  CoordinatorPlanRecord
} from "../shared/types";

export function renderCoordinatorPlanArtifactMarkdown(plan: CoordinatorPlanRecord): string {
  const lines = [
    `# ${plan.title}`,
    "",
    `Status: ${plan.status}`,
    "",
    "## Goal",
    "",
    plan.goal,
    "",
    "## Summary",
    "",
    plan.summary,
    "",
    "## Task Cards",
    ""
  ];
  for (const step of plan.steps) {
    lines.push(
      `### ${step.id}: ${step.title}`,
      "",
      `Status: ${step.status}`,
      `Role: ${step.role ?? "implementer"}`,
      `Dependencies: ${step.dependencies.length > 0 ? step.dependencies.join(", ") : "none"}`,
      `Files allowed: ${step.filesAllowed.length > 0 ? step.filesAllowed.join(", ") : "not constrained"}`,
      "",
      step.objective,
      ""
    );
    if (step.instructions) {
      lines.push("Instructions:", "", step.instructions, "");
    }
    if (step.definitionOfDone.length > 0) {
      lines.push("Definition of done:", ...step.definitionOfDone.map((item) => `- ${item}`), "");
    }
    if (step.verification.length > 0) {
      lines.push("Verification:", ...step.verification.map((item) => `- ${item}`), "");
    }
    if (step.expectedArtifacts.length > 0) {
      lines.push("Expected artifacts:", ...step.expectedArtifacts.map((item) => `- ${item}`), "");
    }
  }
  if (plan.assumptions.length > 0) {
    lines.push("## Assumptions", "", ...plan.assumptions.map((item) => `- ${item}`), "");
  }
  if (plan.risks.length > 0) {
    lines.push("## Risks", "", ...plan.risks.map((item) => `- ${item}`), "");
  }
  if (plan.notes.length > 0) {
    lines.push("## Notes", "", ...plan.notes.map((item) => `- ${item}`), "");
  }
  return `${lines.join("\n").trim()}\n`;
}

export function renderCoordinatorDesignDocArtifactMarkdown(doc: CoordinatorDesignDocRecord): string {
  const lines = [
    `# ${doc.title}`,
    "",
    `Status: ${doc.status}`,
    "",
    "## Summary",
    "",
    doc.summary,
    "",
    "## Design",
    "",
    doc.content.trim()
  ];
  if (doc.decisions.length > 0) {
    lines.push("", "## Decisions", "", ...doc.decisions.map((item) => `- ${item}`));
  }
  if (doc.openQuestions.length > 0) {
    lines.push("", "## Open Questions", "", ...doc.openQuestions.map((item) => `- ${item}`));
  }
  if (doc.notes.length > 0) {
    lines.push("", "## Notes", "", ...doc.notes.map((item) => `- ${item}`));
  }
  if (doc.supersedesDesignDocId) {
    lines.push("", `Supersedes: ${doc.supersedesDesignDocId}`);
  }
  if (doc.supersededByDesignDocId) {
    lines.push("", `Superseded by: ${doc.supersededByDesignDocId}`);
  }
  return `${lines.join("\n").trim()}\n`;
}
