import type { RunRecord } from "../../shared/types";
import type { TraceStore } from "../../trace";
import { TRACE_EVENT } from "../../trace/types";
import type { WorkspaceManager } from "../../workspace";
import type { RepoWriteBundle } from "../coding-stage-executor";
import type { SingleAgentEditProposalPayload } from "./verification";

export const PATCH_INSPECTION_ARTIFACT = "evals/patch-inspection.json";

export interface PatchInspectionReport {
  version: "1.0";
  runId: string;
  status: "passed" | "needs_attention" | "failed";
  summary: string;
  requestCoverage: {
    explicitGoalPaths: string[];
    touchedPaths: string[];
    missingExplicitGoalPaths: string[];
  };
  concerns: string[];
  recommendedNextSteps: string[];
  recommendationSources: PatchInspectionRecommendationSource[];
}

export interface PatchInspectionRecommendationSource {
  source: "coordinator-inspection" | "patch-author" | "residual-risk";
  text: string;
}

export async function writePatchInspection(input: {
  run: RunRecord;
  workspace: WorkspaceManager;
  trace: TraceStore;
  resultPayload?: SingleAgentEditProposalPayload;
  repoWriteBundle: RepoWriteBundle;
}): Promise<PatchInspectionReport> {
  const report = buildPatchInspectionReport(input.run, input.resultPayload, input.repoWriteBundle);
  await input.workspace.writeArtifact(input.run, PATCH_INSPECTION_ARTIFACT, `${JSON.stringify(report, null, 2)}\n`);
  input.trace.record(input.run.id, TRACE_EVENT.artifactWritten, "workspace", { path: PATCH_INSPECTION_ARTIFACT });
  return report;
}

export async function readPatchInspection(
  run: RunRecord,
  workspace: WorkspaceManager
): Promise<PatchInspectionReport | undefined> {
  try {
    return normalizePatchInspectionReport(JSON.parse(await workspace.readArtifact(run, PATCH_INSPECTION_ARTIFACT)));
  } catch {
    return undefined;
  }
}

function buildPatchInspectionReport(
  run: RunRecord,
  resultPayload: SingleAgentEditProposalPayload | undefined,
  repoWriteBundle: RepoWriteBundle
): PatchInspectionReport {
  const touchedPaths = dedupeStrings(repoWriteBundle.files.map((file) => normalizeRepoPath(file.path)).filter(Boolean));
  const explicitGoalPaths = extractExplicitGoalPaths(run.goal);
  const missingExplicitGoalPaths = explicitGoalPaths.filter((goalPath) =>
    !touchedPaths.some((touchedPath) => pathsMatch(goalPath, touchedPath))
  );
  const concerns = [
    ...missingExplicitGoalPaths.map((file) => `The user explicitly named ${file}, but the proposed patch does not change that path.`),
    ...stringArray(resultPayload?.inspectionConcerns),
    ...(resultPayload && (resultPayload.evidence ?? []).length === 0
      ? ["The patch author did not cite concrete evidence for the requested change."]
      : [])
  ];
  const blockingConcerns = missingExplicitGoalPaths.length > 0;
  const status = blockingConcerns ? "failed" : concerns.length > 0 ? "needs_attention" : "passed";
  const summary =
    status === "failed"
      ? "I found request-coverage gaps in the proposed patch."
      : status === "needs_attention"
        ? "I found advisory follow-up items after the patch passed validation."
        : "I checked the patch against the request and validation evidence, and it aligned with the requested changes.";

  const recommendationSources = buildRecommendedNextStepSources(resultPayload, missingExplicitGoalPaths);

  return {
    version: "1.0",
    runId: run.id,
    status,
    summary,
    requestCoverage: {
      explicitGoalPaths,
      touchedPaths,
      missingExplicitGoalPaths
    },
    concerns,
    recommendedNextSteps: recommendationSources.map((step) => step.text),
    recommendationSources
  };
}

function buildRecommendedNextStepSources(
  resultPayload: SingleAgentEditProposalPayload | undefined,
  missingExplicitGoalPaths: string[]
): PatchInspectionRecommendationSource[] {
  if (missingExplicitGoalPaths.length > 0) {
    return [
      {
        source: "coordinator-inspection",
        text: `Ask the patch author to update the missing explicit path${missingExplicitGoalPaths.length === 1 ? "" : "s"}: ${missingExplicitGoalPaths.join(", ")}.`
      },
      {
        source: "coordinator-inspection",
        text: "Rerun focused verification after the request-coverage gap is fixed."
      }
    ];
  }

  const authoredNextSteps = stringArray(resultPayload?.recommendedNextSteps)
    .filter((step) => !isPreApplyPatchRisk(step))
    .slice(0, 3);
  const inspectionConcerns = stringArray(resultPayload?.inspectionConcerns);

  const nextSteps: PatchInspectionRecommendationSource[] = [
    ...authoredNextSteps.map((step) => ({
      source: "patch-author" as const,
      text: step
    })),
    ...performanceNoiseRecommendations(inspectionConcerns),
    ...inspectionConcernRecommendations(inspectionConcerns),
    ...stringArray(resultPayload?.risks)
    .filter((risk) => !/^(none|no known risks?|n\/a)\.?$/i.test(risk.trim()))
    .filter((risk) => !isPreApplyPatchRisk(risk))
    .slice(0, 2)
    .map((risk) => ({
      source: "residual-risk" as const,
      text: `Review residual risk: ${risk}`
    }))
  ];

  return dedupeRecommendationSources(nextSteps).slice(0, 4);
}

function inspectionConcernRecommendations(concerns: string[]): PatchInspectionRecommendationSource[] {
  const recommendations: PatchInspectionRecommendationSource[] = [];
  if (concerns.some((concern) => /\bwall-clock|Date\.now|current time|time boundary|30-minute boundary|now-aware\b/i.test(concern))) {
    recommendations.push({
      source: "coordinator-inspection",
      text: "Make the time-sensitive path deterministic in tests by passing an explicit `now` value or keeping test fixtures away from the SLA boundary."
    });
  }
  if (concerns.some((concern) => /\btest mismatch|corrected and the suite passed|failed.*passed afterward\b/i.test(concern))) {
    recommendations.push({
      source: "coordinator-inspection",
      text: "Keep the corrected regression case in the focused test suite so the mismatch does not reappear."
    });
  }
  return recommendations;
}

function performanceNoiseRecommendations(concerns: string[]): PatchInspectionRecommendationSource[] {
  const noisyPerformanceConcern = concerns.find((concern) =>
    /\b(perf|performance|timing|latency|threshold|flak(?:e|y|iness)|noisy|rerun|failed once)\b/i.test(concern)
  );
  if (!noisyPerformanceConcern) {
    return [];
  }
  return [
    {
      source: "residual-risk",
      text: `Review residual risk: ${noisyPerformanceConcern}`
    },
    {
      source: "coordinator-inspection",
      text: "Stabilize or widen the noisy performance check before treating the timing result as a durable regression signal."
    }
  ];
}

function isPreApplyPatchRisk(risk: string): boolean {
  return /\b(human approval|approve|approval)\b/i.test(risk) && /\b(apply|applied|active checkout|repository checkout|branch diff|patch bundle)\b/i.test(risk);
}

function normalizePatchInspectionReport(value: unknown): PatchInspectionReport | undefined {
  const record = isRecord(value) ? value : undefined;
  if (!record) {
    return undefined;
  }
  const status =
    record.status === "passed" || record.status === "needs_attention" || record.status === "failed"
      ? record.status
      : "needs_attention";
  const coverage = isRecord(record.requestCoverage) ? record.requestCoverage : {};
  return {
    version: "1.0",
    runId: typeof record.runId === "string" ? record.runId : "",
    status,
    summary: typeof record.summary === "string" && record.summary.trim().length > 0
      ? record.summary.trim()
      : "Coordinator inspection completed.",
    requestCoverage: {
      explicitGoalPaths: stringArray(coverage.explicitGoalPaths),
      touchedPaths: stringArray(coverage.touchedPaths),
      missingExplicitGoalPaths: stringArray(coverage.missingExplicitGoalPaths)
    },
    concerns: stringArray(record.concerns),
    recommendedNextSteps: stringArray(record.recommendedNextSteps),
    recommendationSources: normalizeRecommendationSources(record.recommendationSources, record.recommendedNextSteps)
  };
}

function normalizeRecommendationSources(value: unknown, fallbackSteps: unknown): PatchInspectionRecommendationSource[] {
  if (!Array.isArray(value)) {
    return stringArray(fallbackSteps).map((text) => ({ source: "coordinator-inspection", text }));
  }
  return value.flatMap((item) => {
    const record = isRecord(item) ? item : undefined;
    const text = typeof record?.text === "string" ? record.text.trim() : "";
    if (!text) {
      return [];
    }
    const source =
      record?.source === "patch-author" || record?.source === "residual-risk" || record?.source === "coordinator-inspection"
        ? record.source
        : "coordinator-inspection";
    return [{ source, text }];
  });
}

function extractExplicitGoalPaths(goal: string): string[] {
  const matches = goal.matchAll(/(?:^|[\s`"'(])((?:[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_.-]+|\b[A-Za-z0-9_.-]+\.(?:ts|tsx|js|jsx|mjs|cjs|json|md|css|scss|html|swift|kt|java|py|rb|go|rs|yml|yaml|toml|sql|sh|txt)\b)/g);
  return dedupeStrings(
    Array.from(matches)
      .map((match) => ({
        filePath: normalizeRepoPath(match[1] ?? ""),
        index: match.index ?? 0
      }))
      .filter(({ filePath }) => filePath.length > 0 && !filePath.includes("*"))
      .filter(({ filePath }) => isLikelyExplicitFilePath(filePath))
      .filter(({ filePath }) => !isLikelyNonRepoPath(filePath))
      .filter(({ filePath, index }) => goalPathIsChangeTarget(goal, index, filePath))
      .map(({ filePath }) => filePath)
  );
}

function goalPathIsChangeTarget(goal: string, matchIndex: number, filePath: string): boolean {
  const context = goalPathContext(goal, matchIndex);
  if (pathIsOnlyOperationalContext(context, filePath)) {
    return false;
  }
  if (/\b(add|append|insert|create|write|update|change|modify|edit|replace|remove|delete|rename|move|refactor|implement|fix)\b/i.test(context)) {
    return true;
  }
  if (/\b(files?\s+allowed|candidate\s+files?)\s*:/i.test(context)) {
    return true;
  }
  return false;
}

function goalPathContext(goal: string, matchIndex: number): string {
  const startCandidates = [
    goal.lastIndexOf("\n", matchIndex),
    goal.lastIndexOf(";", matchIndex),
    previousSentenceBoundary(goal, matchIndex)
  ];
  const endCandidates = [
    goal.indexOf("\n", matchIndex),
    goal.indexOf(";", matchIndex),
    nextSentenceBoundary(goal, matchIndex)
  ].filter((index) => index >= 0);
  const start = Math.max(-1, ...startCandidates) + 1;
  const end = endCandidates.length > 0 ? Math.min(...endCandidates) : goal.length;
  return goal.slice(start, end).trim();
}

function previousSentenceBoundary(text: string, beforeIndex: number): number {
  const prefix = text.slice(0, beforeIndex);
  const matches = Array.from(prefix.matchAll(/[.!?]\s+/g));
  if (matches.length === 0) {
    return -1;
  }
  const last = matches[matches.length - 1];
  return (last.index ?? -1) + (last[0]?.trimEnd().length ?? 0);
}

function nextSentenceBoundary(text: string, fromIndex: number): number {
  const suffix = text.slice(fromIndex);
  const match = suffix.match(/[.!?](?=\s|$)/);
  return match?.index == null ? -1 : fromIndex + match.index;
}

function pathIsOnlyOperationalContext(context: string, filePath: string): boolean {
  const normalized = context.toLowerCase();
  const path = filePath.toLowerCase();
  const pathIndex = normalized.indexOf(path);
  if (pathIndex < 0) {
    return false;
  }
  const beforePath = normalized.slice(0, pathIndex);
  const beforePathWithoutPoliteLead = beforePath.replace(/\bplease\b|\bmake sure to\b|\bensure\b/g, " ");
  if (/\b(do not|don't|dont|never|avoid|without|leave|keep|preserve)\b[^.!?;]{0,80}\b(add|append|insert|create|write|update|change|modify|edit|replace|remove|delete|rename|move|refactor|implement|fix|touch)\b/i.test(beforePathWithoutPoliteLead)) {
    return true;
  }
  if (/\b(before editing|before patching|before changing|inspect|read|open|check|confirm|verify|run|capture|report|list)\b/.test(beforePath)) {
    return !/\b(add|append|insert|create|write|update|change|modify|edit|replace|remove|delete|rename|move|refactor|implement|fix)\b/.test(beforePath.replace(/\bbefore editing\b|\bbefore patching\b|\bbefore changing\b/g, ""));
  }
  if (/\b(repo signals?|repo findings?|required tests?|verification|do not trust without verifying)\b\s*:/i.test(context)) {
    return true;
  }
  return false;
}

function normalizeRepoPath(filePath: string): string {
  return filePath
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/[),.;:]+$/g, "")
    .trim();
}

function pathsMatch(expected: string, actual: string): boolean {
  return expected === actual || actual.endsWith(`/${expected}`) || expected.endsWith(`/${actual}`);
}

function isLikelyNonRepoPath(filePath: string): boolean {
  const normalized = filePath.toLowerCase();
  return (
    normalized.startsWith("http/") ||
    normalized.startsWith("https/") ||
    normalized.startsWith("www.") ||
    normalized.includes("@") ||
    normalized.includes("node_modules/")
  );
}

function isLikelyExplicitFilePath(filePath: string): boolean {
  const basename = filePath.split("/").filter(Boolean).at(-1)?.toLowerCase() ?? "";
  return /\.[a-z0-9]+$/i.test(basename) || ["readme", "makefile", "dockerfile", "gemfile"].includes(basename);
}

function dedupeStrings(values: string[]): string[] {
  return Array.from(new Set(values.filter((value) => value.trim().length > 0)));
}

function dedupeRecommendationSources(values: PatchInspectionRecommendationSource[]): PatchInspectionRecommendationSource[] {
  const seen = new Set<string>();
  return values.filter((value) => {
    const text = value.text.trim();
    if (!text || seen.has(text)) {
      return false;
    }
    seen.add(text);
    return true;
  });
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => String(item).trim()).filter((item) => item.length > 0) : [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
