import type { ApprovalCheckpoint } from "../shared/types";

export type ArtifactPurpose =
  | "coordinator"
  | "task"
  | "work"
  | "research-evidence"
  | "qa-evidence"
  | "security-evidence"
  | "quality-evidence"
  | "approval-bundle"
  | "evaluation"
  | "review"
  | "handoff"
  | "final"
  | "log"
  | "run-metadata"
  | "other";

export type ArtifactPreviewType = "markdown" | "json" | "text" | "patch" | "log" | "image" | "binary";

export interface ArtifactIndexEntry {
  path: string;
  purpose: ArtifactPurpose;
  previewType: ArtifactPreviewType;
  label: string;
  summary: string;
  sizeBytes: number;
  sha256: string;
  producingTaskSessionId?: string;
  producingTaskId?: string;
  relatedApprovalIds: string[];
  relatedEvaluationIds: string[];
}

export interface ArtifactIndexSnapshot {
  generatedAt: string;
  runId: string;
  artifacts: ArtifactIndexEntry[];
  byPurpose: Record<ArtifactPurpose, ArtifactIndexEntry[]>;
}

export function groupArtifactPathsByPurpose(artifacts: ArtifactIndexEntry[]): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(groupArtifactEntriesByPurpose(artifacts)).map(([purpose, entries]) => [
      purpose,
      entries.map((entry) => entry.path)
    ])
  );
}

export function groupArtifactEntriesByPurpose(artifacts: ArtifactIndexEntry[]): Record<ArtifactPurpose, ArtifactIndexEntry[]> {
  const groups = createArtifactPurposeBuckets<ArtifactIndexEntry>();

  for (const artifact of artifacts) {
    groups[artifact.purpose].push(artifact);
  }

  return Object.fromEntries(
    Object.entries(groups).filter(([, entries]) => entries.length > 0)
  ) as Record<ArtifactPurpose, ArtifactIndexEntry[]>;
}

export function classifyArtifactPurpose(pathname: string, relatedApprovals: ApprovalCheckpoint[]): ArtifactPurpose {
  if (relatedApprovals.length > 0 || pathname.includes("repo-write-bundle") || pathname.endsWith(".patch")) {
    return "approval-bundle";
  }

  if (pathname.startsWith("coordinator/")) {
    return "coordinator";
  }

  if (pathname.startsWith("tasks/")) {
    return "task";
  }

  if (pathname === "plan.md") {
    return "task";
  }

  if (pathname === "goal.md" || pathname === "workflow.json" || pathname === "manifest.json") {
    return "run-metadata";
  }

  if (pathname.startsWith("research/")) {
    return "research-evidence";
  }

  if (pathname.startsWith("qa/")) {
    return "qa-evidence";
  }

  if (pathname.startsWith("security/")) {
    return "security-evidence";
  }

  if (pathname.startsWith("pentest/")) {
    return "security-evidence";
  }

  if (pathname.startsWith("quality/")) {
    return "quality-evidence";
  }

  if (pathname.startsWith("evals/")) {
    return "evaluation";
  }

  if (pathname.startsWith("reviews/")) {
    return "review";
  }

  if (pathname.startsWith("handoffs/")) {
    return "handoff";
  }

  if (pathname.startsWith("final/")) {
    return "final";
  }

  if (pathname.startsWith("logs/")) {
    return "log";
  }

  if (pathname.startsWith("work/")) {
    return "work";
  }

  return "other";
}

export function inferArtifactPreviewType(pathname: string): ArtifactPreviewType {
  if (/\.(png|jpe?g|gif|webp|avif|svg)$/i.test(pathname)) {
    return "image";
  }

  if (/\.(pptx|docx|xlsx|pdf|zip)$/i.test(pathname)) {
    return "binary";
  }

  if (pathname.endsWith(".md")) {
    return "markdown";
  }

  if (pathname.endsWith(".json")) {
    return "json";
  }

  if (pathname.endsWith(".patch") || pathname.endsWith(".diff")) {
    return "patch";
  }

  if (pathname.endsWith(".log") || pathname.includes("/logs/")) {
    return "log";
  }

  return "text";
}

export function artifactMimeType(pathname: string): string {
  const normalized = pathname.toLowerCase();
  if (normalized.endsWith(".png")) {
    return "image/png";
  }
  if (normalized.endsWith(".jpg") || normalized.endsWith(".jpeg")) {
    return "image/jpeg";
  }
  if (normalized.endsWith(".svg")) {
    return "image/svg+xml";
  }
  if (normalized.endsWith(".gif")) {
    return "image/gif";
  }
  if (normalized.endsWith(".webp")) {
    return "image/webp";
  }
  if (normalized.endsWith(".avif")) {
    return "image/avif";
  }
  if (normalized.endsWith(".pptx")) {
    return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  }
  if (normalized.endsWith(".pdf")) {
    return "application/pdf";
  }
  if (normalized.endsWith(".docx")) {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }
  if (normalized.endsWith(".xlsx")) {
    return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  }
  if (normalized.endsWith(".zip")) {
    return "application/zip";
  }
  return "application/octet-stream";
}

export function isLikelyTextArtifact(pathname: string): boolean {
  return !/\.(png|jpe?g|gif|webp|avif|svg|pptx|docx|xlsx|pdf|zip|gz|tar|sqlite|db)$/i.test(pathname);
}

export function buildArtifactLabel(pathname: string): string {
  if (pathname === "security/report.md" || pathname === "security/report.json") {
    return "Security QA Report";
  }
  if (pathname === "quality/report.md" || pathname === "quality/report.json") {
    return "Code Quality QA Report";
  }
  if (pathname === "pentest/report.md" || pathname === "pentest/report.json") {
    return "Pentest Lite Report";
  }
  if (pathname === "security/findings.json") {
    return "Security Findings";
  }
  if (pathname === "quality/findings.json") {
    return "Code Quality Findings";
  }
  if (pathname === "pentest/findings.json" || pathname === "pentest/validated-findings.json") {
    return "Pentest Findings";
  }
  if (pathname.startsWith("handoffs/")) {
    const role = pathname.split("/").at(-1)?.replace(/\.json$/, "") ?? "handoff";
    return `${role.split("-").map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1)).join(" ")} Handoff`;
  }
  const filename = pathname.split("/").at(-1) ?? pathname;
  return filename
    .replace(/\.[^.]+$/, "")
    .split(/[-_]/)
    .filter((segment) => segment.length > 0)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");
}

export function summarizeArtifact(pathname: string, purpose: ArtifactPurpose, content: string): string {
  const structuredSummary = summarizeStructuredArtifact(pathname, content);
  if (structuredSummary) {
    return structuredSummary;
  }

  const firstLine = content
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 0);

  if (firstLine) {
    return firstLine.replace(/^#+\s*/, "").slice(0, 180);
  }

  return `${purpose} artifact at ${pathname}`;
}

function createArtifactPurposeBuckets<T>(): Record<ArtifactPurpose, T[]> {
  return {
    coordinator: [],
    task: [],
    work: [],
    "research-evidence": [],
    "qa-evidence": [],
    "security-evidence": [],
    "quality-evidence": [],
    "approval-bundle": [],
    evaluation: [],
    review: [],
    handoff: [],
    final: [],
    log: [],
    "run-metadata": [],
    other: []
  };
}

function summarizeStructuredArtifact(pathname: string, content: string): string | undefined {
  if (!content.trim().startsWith("{") && !content.trim().startsWith("[")) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(content) as unknown;
    if ((pathname === "security/report.json" || pathname === "quality/report.json" || pathname === "pentest/report.json") && isRecord(parsed)) {
      const status = typeof parsed.status === "string" ? parsed.status : "unknown";
      const summary = typeof parsed.summary === "string" ? parsed.summary : "No summary.";
      const findingCount = Array.isArray(parsed.findings) ? parsed.findings.length : 0;
      return `${status} · ${findingCount} finding${findingCount === 1 ? "" : "s"} · ${summary}`.slice(0, 220);
    }
    if ((pathname === "security/findings.json" || pathname === "quality/findings.json" || pathname === "pentest/findings.json" || pathname === "pentest/validated-findings.json") && Array.isArray(parsed)) {
      const severityCounts = parsed.reduce<Record<string, number>>((counts, item) => {
        const severity = isRecord(item) && typeof item.severity === "string" ? item.severity : "unknown";
        counts[severity] = (counts[severity] ?? 0) + 1;
        return counts;
      }, {});
      const distribution = Object.entries(severityCounts).map(([severity, count]) => `${severity}:${count}`).join(", ");
      return `${parsed.length} finding${parsed.length === 1 ? "" : "s"}${distribution ? ` · ${distribution}` : ""}`;
    }
    if (pathname.endsWith("evidence-manifest.json") && Array.isArray(parsed)) {
      return `${parsed.length} evidence artifact${parsed.length === 1 ? "" : "s"} linked to this report.`;
    }
    if (pathname === "security/evidence/secret-scan.json" && isRecord(parsed)) {
      const count = typeof parsed.findingCount === "number" ? parsed.findingCount : 0;
      const scanned = typeof parsed.scannedFileCount === "number" ? parsed.scannedFileCount : 0;
      return `Secret scan checked ${scanned} file${scanned === 1 ? "" : "s"} and reported ${count} potential finding${count === 1 ? "" : "s"}.`;
    }
    if (pathname.startsWith("handoffs/") && isRecord(parsed)) {
      const targetRole = typeof parsed.targetRole === "string" ? parsed.targetRole : "specialist";
      const evidenceCount = Array.isArray(parsed.evidenceArtifacts) ? parsed.evidenceArtifacts.length : 0;
      const findingCount = Array.isArray(parsed.findingIds) ? parsed.findingIds.length : 0;
      return `${targetRole} · ${findingCount} finding${findingCount === 1 ? "" : "s"} · ${evidenceCount} evidence artifact${evidenceCount === 1 ? "" : "s"}`;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
