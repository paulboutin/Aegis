const approvalClassLabels: Record<string, string> = {
  "external-write-requires-approval": "External write approval",
  "repo-write": "Repository write",
  "repo-write-requires-approval": "Repository write approval",
  "self-extension-requires-approval": "Self-development approval",
  "write-to-workspace": "Workspace write"
};

export function userFacingApprovalLabel(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) {
    return "Approval";
  }
  return approvalClassLabels[raw] ?? titleCaseLabel(raw.replace(/[-_.:]+/g, " "));
}

export function userFacingAgentRoleLabel(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) {
    return "Agent";
  }
  return titleCaseLabel(raw.replace(/[-_.:]+/g, " "));
}

function titleCaseLabel(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}
