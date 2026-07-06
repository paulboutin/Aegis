import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

import type { RunRecord } from "../../shared/types";
import type { TraceStore } from "../../trace";
import { TRACE_EVENT } from "../../trace/types";
import type { CommandVerifier } from "../../verifiers";
import type { WorkspaceManager } from "../../workspace";
import {
  buildRepoWriteBundle,
  readProposedEdits,
  type RepoWriteBundle,
  validateRepoWriteBundleOnDisposableCopy
} from "../coding-stage-executor";
import {
  isChunkableRepoWriteLimitCheck,
  type RepoWriteChunkManifest,
  writeRepoWriteChunks
} from "./approval";
import { PATCH_INSPECTION_ARTIFACT, writePatchInspection, type PatchInspectionReport } from "./patch-inspection";

export interface SingleAgentEditProposalPayload {
  status?: "patch" | "already-satisfied" | "blocked";
  summary: string;
  rationale: string[];
  risks: string[];
  evidence?: string[];
  verification?: string[];
  inspectionConcerns?: string[];
  recommendedNextSteps?: string[];
  edits: Array<{
    path: string;
    content?: string;
    contentBase64?: string;
    encoding?: "utf8" | "base64";
    replacements?: Array<{
      oldText: string;
      newText: string;
    }>;
    rationale?: string;
  }>;
}

export interface SingleAgentNoopVerificationPayload {
  status?: "passed" | "failed" | "blocked";
  summary: string;
  evidence: string[];
  findings: string[];
}

const singleAgentReplacementSchema = z.object({
  oldText: z.string().min(1),
  newText: z.string()
});

const singleAgentEditSchema = z.object({
  path: z.string().min(1),
  content: z.string().optional(),
  contentBase64: z.string().optional(),
  encoding: z.enum(["utf8", "base64"]).optional(),
  replacements: z.array(singleAgentReplacementSchema).optional(),
  rationale: z.union([z.string(), z.array(z.unknown()), z.record(z.string(), z.unknown())]).optional().transform((value) => {
    return stringFromLooseModelValue(value);
  })
}).refine(
  (edit) =>
    typeof edit.contentBase64 === "string" && edit.contentBase64.length > 0 ||
    typeof edit.content === "string" && edit.content.length > 0 ||
    (edit.replacements?.length ?? 0) > 0,
  "Each edit must include content, contentBase64, or at least one exact replacement."
);

const modelStringArraySchema = z.union([z.string(), z.array(z.unknown())]).transform((value) => {
  return stringArray(value);
});

export const singleAgentEditProposalPayloadSchema = z.object({
  status: z.enum(["patch", "already-satisfied", "blocked"]).optional(),
  summary: z.string().min(1),
  rationale: modelStringArraySchema,
  risks: modelStringArraySchema,
  evidence: modelStringArraySchema.optional(),
  verification: modelStringArraySchema.optional(),
  inspectionConcerns: modelStringArraySchema.optional(),
  recommendedNextSteps: modelStringArraySchema.optional(),
  edits: z.array(singleAgentEditSchema)
});

export const singleAgentNoopVerificationPayloadSchema = z.object({
  status: z.enum(["passed", "failed", "blocked"]).optional(),
  summary: z.string().min(1),
  evidence: modelStringArraySchema,
  findings: modelStringArraySchema
});

export interface SingleAgentRepoWriteValidationReport {
  status: "passed" | "failed";
  commands: Array<{
    label: string;
    command: string[];
    status: string;
    code: number | null;
    output: string;
  }>;
  checks: Array<{
    name: string;
    passed: boolean;
    detail: string;
  }>;
}

export interface SingleAgentRepoWriteVerificationResult {
  checks: Record<string, unknown>;
  findings: string[];
  verificationArtifacts: string[];
  repoWriteBundle?: RepoWriteBundle;
  repoWriteChunks?: RepoWriteChunkManifest;
  repoWriteValidation?: SingleAgentRepoWriteValidationReport;
  patchInspection?: PatchInspectionReport;
}

export interface SingleAgentAlreadySatisfiedVerificationResult {
  checks: Record<string, unknown>;
  findings: string[];
  verificationArtifacts: string[];
}

export function isPatchProducingSingleAgentRun(run: RunRecord): boolean {
  return run.workflowTemplateId === "single-agent-coding" && (run.requestExternalWrite || singleAgentAnalysisGoalRequestsRepoWrite(run.goal));
}

export function isExplicitReadOnlyAnalysisGoal(goal: string): boolean {
  const normalized = goal.toLowerCase().replace(/\s+/g, " ");
  const explicitReadOnly =
    /\bread[- ]only\b/.test(normalized) ||
    /\bdo not (modify|edit|change|write|initialize|install|commit|create commits?)\b/.test(normalized) ||
    /\bwithout (modifying|editing|changing|writing|committing)\b/.test(normalized) ||
    /\bno (file )?(edits|changes|writes|commits?)\b/.test(normalized);
  const analysisIntent =
    /\b(audit|inspect|inventory|analy[sz]e|review|summari[sz]e|report|planning[- ]context|context[- ]gathering)\b/.test(normalized) ||
    /\bbefore (planning|creating a plan|implementation|coding|work)\b/.test(normalized);
  return explicitReadOnly && analysisIntent;
}

export function singleAgentAnalysisGoalRequestsRepoWrite(goal: string): boolean {
  if (isExplicitReadOnlyAnalysisGoal(goal)) {
    return false;
  }
  const normalized = goal.toLowerCase().replace(/\s+/g, " ");
  if (/\bwrite (?:a |the )?(report|summary|analysis|recommendation|memo|notes)\b/.test(normalized)) {
    return false;
  }
  return /\b(implement|fix|add|update|change|create|write|edit|modify|refactor|remove|delete|build|patch|apply|improve)\b/.test(normalized);
}

export function singleAgentImplementationRequiresNonDocumentationEdit(goal: string): boolean {
  const normalized = goal.toLowerCase();
  if (/\b(docs?|documentation|readme)\s+only\b|\bonly\s+(docs?|documentation|readme)\b/.test(normalized)) {
    return false;
  }
  if (/\b(update|edit|write|improve|draft|create)\s+(the\s+)?(docs?|documentation|readme)\b/.test(normalized)) {
    return false;
  }
  return (
    /\b(build|building|implement|prototype|working prototype|scaffold|launch|onboarding|connect|integrate|real backend|real data)\b/.test(normalized) &&
    /\b(app|ios|iphone|xcode|swift|swiftui|backend|firebase|model|google ai|onboarding|launch)\b/.test(normalized)
  );
}

export async function evaluateIosBuildableProjectStructure(
  repoPath: string,
  goal: string,
  proposedEditPaths: string[]
): Promise<{ required: boolean; present: boolean }> {
  const required = singleAgentGoalRequiresIosBuildableProjectStructure(goal);
  if (!required) {
    return { required: false, present: false };
  }

  const proposedPaths = proposedEditPaths.map(normalizeRepoPath);
  if (proposedPaths.some(isIosBuildableProjectMarkerPath)) {
    return { required: true, present: true };
  }

  const existingMarkers = await collectExistingIosBuildableProjectMarkers(repoPath);
  if (existingMarkers.length > 0) {
    return { required: true, present: true };
  }

  return { required: true, present: false };
}

export function isDocumentationOnlyPath(filePath: string): boolean {
  const normalized = filePath.replace(/\\/g, "/").toLowerCase();
  return normalized.endsWith(".md") || normalized.startsWith("docs/") || normalized.includes("/docs/");
}

export function normalizeEditProposal(value: unknown): SingleAgentEditProposalPayload {
  const record = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const status = record.status === "already-satisfied" || record.status === "blocked" || record.status === "patch"
    ? record.status
    : undefined;
  return {
    status,
    summary: typeof record.summary === "string" && record.summary.trim().length > 0 ? record.summary.trim() : "Patch proposal prepared.",
    rationale: stringArray(record.rationale),
    risks: stringArray(record.risks),
    evidence: stringArray(record.evidence),
    verification: stringArray(record.verification),
    inspectionConcerns: stringArray(record.inspectionConcerns),
    recommendedNextSteps: stringArray(record.recommendedNextSteps),
    edits: Array.isArray(record.edits)
      ? record.edits
          .map((item) => {
            const edit = typeof item === "object" && item !== null ? (item as Record<string, unknown>) : {};
            const encoding: "utf8" | "base64" | undefined = edit.encoding === "base64" ? "base64" : edit.encoding === "utf8" ? "utf8" : undefined;
            return {
              path: typeof edit.path === "string" ? edit.path : "",
              content: typeof edit.content === "string" ? edit.content : undefined,
              contentBase64: typeof edit.contentBase64 === "string" ? edit.contentBase64 : undefined,
              encoding,
              replacements: Array.isArray(edit.replacements)
                ? edit.replacements
                    .map((replacement) => {
                      const record = typeof replacement === "object" && replacement !== null ? (replacement as Record<string, unknown>) : {};
                      return {
                        oldText: typeof record.oldText === "string" ? record.oldText : "",
                        newText: typeof record.newText === "string" ? record.newText : ""
                      };
                    })
                    .filter((replacement) => replacement.oldText.length > 0)
                : undefined,
              rationale: stringFromLooseModelValue(edit.rationale)
            };
          })
          .filter((edit) => edit.path.trim().length > 0 && (
            typeof edit.contentBase64 === "string" && edit.contentBase64.length > 0 ||
            typeof edit.content === "string" && edit.content.length > 0 ||
            (edit.replacements?.length ?? 0) > 0
          ))
      : []
  };
}

export function normalizeNoopVerification(value: unknown): SingleAgentNoopVerificationPayload {
  const record = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const status = record.status === "passed" || record.status === "failed" || record.status === "blocked"
    ? record.status
    : "failed";
  return {
    status,
    summary: typeof record.summary === "string" && record.summary.trim().length > 0
      ? record.summary.trim()
      : status === "passed"
        ? "The no-op claim was verified."
        : "The no-op claim could not be verified.",
    evidence: stringArray(record.evidence),
    findings: stringArray(record.findings)
  };
}

export async function readSingleAgentResult(
  run: RunRecord,
  workspace: WorkspaceManager
): Promise<SingleAgentEditProposalPayload | undefined> {
  try {
    return normalizeEditProposal(JSON.parse(await workspace.readArtifact(run, "work/result.json")));
  } catch {
    return undefined;
  }
}

export async function verifySingleAgentRepoWrite(input: {
  run: RunRecord;
  workspace: WorkspaceManager;
  verifier: CommandVerifier;
  trace: TraceStore;
  signal?: AbortSignal;
}): Promise<SingleAgentRepoWriteVerificationResult> {
  const { run, workspace, verifier, trace, signal } = input;
  const checks: Record<string, unknown> = {};
  const findings: string[] = [];
  const proposedEdits = await readProposedEdits(run, workspace);
  const proposedEditContent = proposedEdits
    .map((edit) => edit.content ?? "")
    .join("\n");
  const requiredSymbols = extractRequestedCodeSymbols(run.goal);

  if (
    singleAgentImplementationRequiresNonDocumentationEdit(run.goal) &&
    proposedEdits.length > 0 &&
    proposedEdits.every((edit) => isDocumentationOnlyPath(edit.path))
  ) {
    findings.push("Implementation request only changed documentation; expected at least one non-documentation app or source file edit.");
  }

  const iosProjectStructureCheck = await evaluateIosBuildableProjectStructure(run.repoPath, run.goal, proposedEdits.map((edit) => edit.path));
  checks.iosBuildableProjectStructurePresent = iosProjectStructureCheck.required ? iosProjectStructureCheck.present : undefined;
  if (iosProjectStructureCheck.required && !iosProjectStructureCheck.present) {
    findings.push(
      "iOS buildable project request produced Swift files without an Xcode project, Swift package, or project generator config."
    );
  }

  const repoWriteBundle = await buildRepoWriteBundle(run, workspace, {
    candidateFiles: proposedEdits.map((edit) => edit.path),
    verifierStatus: "passed",
    verifierCode: 0
  });
  const resultPayload = await readSingleAgentResult(run, workspace);
  const patchInspection = await writePatchInspection({
    run,
    workspace,
    trace,
    resultPayload,
    repoWriteBundle
  });
  await workspace.writeArtifact(run, "work/proposed-diff.patch", `${repoWriteBundle.unifiedDiff || "(no diff output)"}\n`);
  trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "work/proposed-diff.patch" });
  await workspace.writeArtifact(run, "work/repo-write-bundle.json", `${JSON.stringify(repoWriteBundle, null, 2)}\n`);
  trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "work/repo-write-bundle.json" });
  await workspace.writeArtifact(
    run,
    "evals/repo-write-scope.json",
    `${JSON.stringify({ checks: repoWriteBundle.checks, scopeMetadata: repoWriteBundle.scopeMetadata, bundleHash: repoWriteBundle.bundleHash }, null, 2)}\n`
  );
  trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "evals/repo-write-scope.json" });

  const repoWriteValidation =
    proposedEdits.length > 0
      ? await validateRepoWriteBundleOnDisposableCopy(run, workspace, verifier, { signal }) as SingleAgentRepoWriteValidationReport
      : undefined;
  const verifierOutput = renderRepoWriteValidationVerifierOutput(run, repoWriteValidation);
  await workspace.writeArtifact(run, "evals/verifier.txt", verifierOutput);
  trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "evals/verifier.txt" });
  if (repoWriteValidation) {
    await workspace.writeArtifact(run, "evals/repo-write-validation.json", `${JSON.stringify(repoWriteValidation, null, 2)}\n`);
    trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "evals/repo-write-validation.json" });
  }

  checks.verifierCommandPassed = repoWriteValidation ? repoWriteValidation.status === "passed" : proposedEdits.length === 0;
  checks.repoWriteBundleChecksPassed = repoWriteBundle.checks.every((check) => check.passed);
  checks.repoWriteDisposableCopyValidationPassed = repoWriteValidation ? repoWriteValidation.status === "passed" : proposedEdits.length === 0;
  checks.patchInspectionStatus = patchInspection.status;
  const unchangedFiles = repoWriteBundle.files.filter((file) => file.beforeSha256 === file.afterSha256).map((file) => file.path);
  checks.repoWriteHasEffectiveChanges = repoWriteBundle.files.length > 0 && unchangedFiles.length < repoWriteBundle.files.length;
  if (repoWriteBundle.files.length > 0 && unchangedFiles.length === repoWriteBundle.files.length) {
    findings.push(`repo-write-has-effective-changes: proposed patch does not change repository content; unchanged file(s): ${unchangedFiles.join(", ")}.`);
  } else if (unchangedFiles.length > 0) {
    findings.push(`repo-write-has-effective-changes: proposed patch includes unchanged file(s): ${unchangedFiles.join(", ")}.`);
  }
  const missingRequiredSymbols = requiredSymbols.filter((symbol) => !new RegExp(`\\b${escapeRegExp(symbol)}\\b`).test(proposedEditContent));
  checks.requestedCodeSymbolsPresent = missingRequiredSymbols.length === 0;
  if (missingRequiredSymbols.length > 0) {
    findings.push(`requested-code-symbols-present: proposed patch does not include requested symbol(s): ${missingRequiredSymbols.join(", ")}.`);
  }
  if (patchInspection.status === "failed") {
    findings.push(...patchInspection.concerns.map((concern) => `patch-inspection: ${concern}`));
  }
  if (repoWriteValidation?.status === "failed") {
    findings.push(
      ...repoWriteValidation.checks.filter((check) => !check.passed).map((check) => `${check.name}: ${check.detail}`)
    );
  }

  const failedBundleChecks = repoWriteBundle.checks.filter((check) => !check.passed);
  const canUseChunkedRepoWrite =
    failedBundleChecks.length > 0 &&
    failedBundleChecks.every((check) => isChunkableRepoWriteLimitCheck(check.name));
  const repoWriteChunks = canUseChunkedRepoWrite
    ? await writeRepoWriteChunks({
        run,
        proposedEdits,
        workspace,
        trace
      })
    : undefined;
  if (repoWriteChunks) {
    checks.repoWriteChunkCount = repoWriteChunks.chunks.length;
    checks.repoWriteChunkingPassed = repoWriteChunks.unchunkableFiles.length === 0 && repoWriteChunks.chunks.length > 0;
  }
  const chunkedLimitChecksHandled =
    repoWriteChunks &&
    repoWriteChunks.unchunkableFiles.length === 0 &&
    repoWriteChunks.chunks.length > 0;
  findings.push(
    ...failedBundleChecks
      .filter((check) => !(chunkedLimitChecksHandled && isChunkableRepoWriteLimitCheck(check.name)))
      .map((check) => `${check.name}: ${check.detail}`)
  );

  return {
    checks,
    findings,
    verificationArtifacts: [
      "evals/verifier.txt",
      "evals/repo-write-scope.json",
      ...(repoWriteValidation ? ["evals/repo-write-validation.json"] : []),
      PATCH_INSPECTION_ARTIFACT,
      "work/proposed-diff.patch",
      "work/repo-write-bundle.json",
      ...(repoWriteChunks ? ["work/repo-write-chunks.json", ...repoWriteChunks.chunks.flatMap((chunk) => [
        chunk.proposedEditsArtifact,
        chunk.diffArtifact,
        chunk.bundleArtifact,
        chunk.scopeArtifact
      ])] : [])
    ],
    repoWriteBundle,
    repoWriteChunks,
    repoWriteValidation,
    patchInspection
  };
}

export async function verifySingleAgentAlreadySatisfied(input: {
  run: RunRecord;
  workspace: WorkspaceManager;
  verifier: CommandVerifier;
  trace: TraceStore;
  signal?: AbortSignal;
}): Promise<SingleAgentAlreadySatisfiedVerificationResult> {
  const { run, workspace, verifier, trace, signal } = input;
  const checks: Record<string, unknown> = {};
  const findings: string[] = [];
  const commandResult = await verifier.run(run.verifierCommand, run.repoPath, { signal });

  await workspace.writeArtifact(run, "evals/verifier.txt", `${commandResult.output || "(no verifier output)\n"}`);
  trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "evals/verifier.txt" });

  checks.verifierCommandPassed = commandResult.status === "passed";
  if (commandResult.status !== "passed") {
    findings.push(`verifier-command-passed: exit code ${commandResult.code ?? "error"}`);
  }
  checks.meaningfulVerifierCommand = !isNoopVerifierCommand(run.verifierCommand);
  if (isNoopVerifierCommand(run.verifierCommand) && !isExplicitReadOnlyAnalysisGoal(run.goal)) {
    findings.push("already-satisfied requires a meaningful verifier command or a concrete patch; the configured verifier is a no-op.");
  }

  return {
    checks,
    findings,
    verificationArtifacts: ["evals/verifier.txt"]
  };
}

export function buildAlreadySatisfiedVerifierPrompt(
  run: RunRecord,
  proposal: SingleAgentEditProposalPayload,
  editableFiles: string[],
  fileContents: Array<{ path: string; content: string }>
): {
  promptKind: string;
  systemPrompt: string;
  userPrompt: string;
  promptProfile?: "balanced" | "critic" | "force";
  responseRules?: string[];
  fallback?: () => SingleAgentNoopVerificationPayload | Promise<SingleAgentNoopVerificationPayload>;
} {
  return {
    promptKind: "coding-noop-verification",
    promptProfile: "critic",
    systemPrompt: [
      "You are an independent verifier for a no-op coding claim in Aegis.",
      "The patch author claimed the requested change is already satisfied and proposed no edits.",
      "Your job is to compare the user's goal with the current file contents and decide whether the no-op claim is objectively proven.",
      "Return strict JSON with keys: status, summary, evidence, findings.",
      "status must be passed, failed, or blocked.",
      "Use passed only when the current contents visibly and behaviorally implement the requested change.",
      "If the goal names a specific file, evidence must cite that exact file. Similar code in another file is not enough.",
      "If the evidence only proves that related code exists, but not that the requested target behavior is present, use failed.",
      "If the current contents are insufficient to determine the answer, use blocked."
    ].join(" "),
    responseRules: [
      "No markdown wrapper.",
      "Do not defer to the patch author's claim.",
      "Every evidence item should include file, line or exact excerpt when possible.",
      "Do not report passed from intent, comments, filenames, or unrelated files alone."
    ],
    userPrompt: [
      `Goal:\n${run.goal}`,
      "",
      "Editable files that can be changed for this request:",
      editableFiles.map((file) => `- ${file}`).join("\n"),
      "",
      "Patch author's no-op proposal:",
      JSON.stringify({
        summary: proposal.summary,
        rationale: proposal.rationale,
        evidence: proposal.evidence ?? []
      }, null, 2),
      "",
      "Current file contents:",
      fileContents
        .map((file) => [`File: ${file.path}`, "```", file.content.slice(0, 12000), "```"].join("\n"))
        .join("\n\n")
    ].join("\n"),
    fallback: () => ({
      status: "failed",
      summary: "No model-backed no-op verification was available.",
      evidence: [],
      findings: ["The requested change was not allowed to complete without a patch because already-satisfied could not be independently verified."]
    })
  };
}

export function buildAlreadySatisfiedRepairPrompt(
  run: RunRecord,
  proposal: SingleAgentEditProposalPayload,
  noopVerification: SingleAgentNoopVerificationPayload,
  editableFiles: string[],
  fileContents: Array<{ path: string; content: string }>,
  repairPromptSection?: string
): {
  promptKind: string;
  systemPrompt: string;
  userPrompt: string;
  promptProfile?: "balanced" | "critic" | "force";
  responseRules?: string[];
  fallback?: () => SingleAgentEditProposalPayload | Promise<SingleAgentEditProposalPayload>;
} {
  return {
    promptKind: "coding-implementation",
    promptProfile: "critic",
    systemPrompt: [
      "You are repairing a rejected no-op coding proposal in Aegis.",
      "The previous patch author claimed the requested change was already satisfied, but independent verification did not confirm that claim.",
      "Produce concrete repository edits for the requested target files.",
      "Return strict JSON with keys: status, summary, rationale, risks, evidence, edits.",
      "status must be patch, already-satisfied, or blocked.",
      "Only use already-satisfied if you can add stronger evidence that directly resolves the verifier findings.",
      "Only edit files from the editable file list.",
      "Use edit.content for complete post-change file contents or edit.replacements for exact replacements."
    ].join(" "),
    responseRules: [
      "No markdown wrapper.",
      "Prefer a concrete patch when the verifier says the no-op claim failed.",
      "Do not switch to a different target file when the goal names a specific file.",
      "Each replacement oldText must match the current file exactly once.",
      "Do not return unified diffs or @@ hunks in edit.content."
    ],
    userPrompt: [
      `Goal:\n${run.goal}`,
      ...(repairPromptSection ? ["", repairPromptSection] : []),
      "",
      "Rejected no-op proposal:",
      JSON.stringify({
        summary: proposal.summary,
        rationale: proposal.rationale,
        evidence: proposal.evidence ?? []
      }, null, 2),
      "",
      "No-op verification result:",
      JSON.stringify(noopVerification, null, 2),
      "",
      "Editable Files:",
      editableFiles.map((file) => `- ${file}`).join("\n"),
      "",
      "Current File Contents:",
      fileContents
        .map((file) => [`File: ${file.path}`, "```", file.content.slice(0, 12000), "```"].join("\n"))
        .join("\n\n")
    ].join("\n"),
    fallback: () => ({
      status: "blocked",
      summary: "The no-op claim failed verification and no corrective patch was generated.",
      rationale: [noopVerification.summary, ...noopVerification.findings],
      risks: ["The workflow cannot safely complete without either a verified no-op result or concrete edits."],
      evidence: noopVerification.evidence,
      edits: []
    })
  };
}

export function formatModelListItem(value: unknown): string {
  if (typeof value === "string") {
    return value.trim();
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (!isRecord(value)) {
    return "";
  }
  const record = value as Record<string, unknown>;
  const path = stringFromRecord(record, ["path", "file", "artifact", "source"]);
  const status = stringFromRecord(record, ["status", "result", "outcome"]);
  const summary = stringFromRecord(record, ["summary", "claim", "observation", "description", "detail", "reason", "message"]);
  const line = stringFromRecord(record, ["line", "lineNumber", "startLine"]);
  const excerpt = stringFromRecord(record, ["excerpt", "snippet", "text", "value"]);
  const location = path ? line ? `${path}:${line}` : path : "";
  const main = [location, status, summary].filter(Boolean).join(" - ");
  const rendered = excerpt && !main.includes(excerpt) ? [main, `"${excerpt}"`].filter(Boolean).join(" - ") : main;
  return rendered || JSON.stringify(record);
}

export function renderRepoWriteValidationVerifierOutput(
  run: RunRecord,
  validation: SingleAgentRepoWriteValidationReport | undefined
): string {
  if (!validation) {
    return [
      "Configured verifier was not run against the active checkout because no proposed edits were present.",
      "Patch-producing single-agent runs validate proposed edits on a disposable copy before repo-write approval."
    ].join("\n") + "\n";
  }
  const lines = [
    "Configured verifier ran on a disposable copy after applying the proposed patch.",
    "The active project checkout is verified after the approved patch bundle is applied.",
    `Repository: ${run.repoPath}`,
    `Validation status: ${validation.status}`,
    ""
  ];
  for (const command of validation.commands) {
    lines.push(`$ ${command.command.join(" ") || command.label}`);
    lines.push(`status=${command.status} code=${command.code ?? "error"} label=${command.label}`);
    if (command.output?.trim()) {
      lines.push(command.output.trim());
    }
    lines.push("");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

export function isNoopVerifierCommand(command: string[]): boolean {
  const normalized = (command || []).map((part) => String(part || "").trim()).filter(Boolean);
  if (normalized.length === 0) {
    return true;
  }
  const joined = normalized.join(" ");
  if (/^(true|:)$/.test(joined)) {
    return true;
  }
  if (/^node\s+-e\s+process\.exit\(0\);?$/.test(joined)) {
    return true;
  }
  if (/^node\s+-e\s+['"]?process\.exit\(0\);?['"]?$/.test(joined)) {
    return true;
  }
  if (/^sh\s+-c\s+['"]?(true|exit\s+0)['"]?$/.test(joined)) {
    return true;
  }
  return false;
}

export function expandAndValidateEdits(
  edits: SingleAgentEditProposalPayload["edits"],
  allowedPaths: string[],
  fileContents: Array<{ path: string; content: string }>
): { edits: Array<{ path: string; content: string; contentBase64?: string; encoding?: "utf8" | "base64"; rationale?: string }>; invalidReasons: string[] } {
  const allowed = new Set(allowedPaths);
  const currentContents = new Map(fileContents.map((file) => [file.path, file.content]));
  const normalized: Array<{ path: string; content: string; contentBase64?: string; encoding?: "utf8" | "base64"; rationale?: string }> = [];
  const invalidReasons: string[] = [];

  for (const edit of edits) {
    const editPath = edit.path.trim();
    const rationale = edit.rationale?.trim();
    if (!editPath || !allowed.has(editPath)) {
      invalidReasons.push(`Edit path is not in the editable file list: ${editPath || "(empty path)"}.`);
      continue;
    }
    if (typeof edit.contentBase64 === "string" && edit.contentBase64.length > 0) {
      normalized.push({
        path: editPath,
        content: edit.content ?? "",
        contentBase64: edit.contentBase64,
        encoding: "base64",
        rationale
      });
      continue;
    }
    const currentContent = currentContents.get(editPath);
    if (typeof currentContent !== "string") {
      invalidReasons.push(`Current content was not available for ${editPath}.`);
      continue;
    }
    if (typeof edit.content === "string" && edit.content.length > 0) {
      const structuralProblem = validateCompleteFileReplacement(editPath, currentContent, edit.content);
      if (structuralProblem) {
        invalidReasons.push(structuralProblem);
        continue;
      }
      normalized.push({
        path: editPath,
        content: edit.content,
        rationale
      });
      continue;
    }
    if ((edit.replacements?.length ?? 0) > 0) {
      const expanded = applyExactReplacements(editPath, currentContent, edit.replacements ?? []);
      if (expanded.invalidReasons.length > 0) {
        invalidReasons.push(...expanded.invalidReasons);
        continue;
      }
      normalized.push({
        path: editPath,
        content: expanded.content,
        rationale
      });
      continue;
    }
    invalidReasons.push(`Edit for ${editPath} did not include complete content or exact replacements.`);
  }

  return { edits: normalized, invalidReasons };
}

function isLikelyPatchFragmentContent(content: string): boolean {
  const lines = content.trimStart().split("\n").slice(0, 8);
  return lines.some((line) => /^@@\s/.test(line) || /^diff --git\s/.test(line) || /^---\s+a\//.test(line) || /^\+\+\+\s+b\//.test(line));
}

function validateCompleteFileReplacement(filePath: string, beforeContent: string, afterContent: string): string | undefined {
  if (isLikelyPatchFragmentContent(afterContent)) {
    return `Edit for ${filePath} looks like a diff or patch hunk, not complete file content.`;
  }
  const beforeExport = beforeContent.match(/^\s*export\s+const\s+([A-Za-z0-9_$]+)/);
  if (beforeExport && !new RegExp(`^\\s*export\\s+const\\s+${beforeExport[1]}\\b`).test(afterContent)) {
    return `Edit for ${filePath} does not preserve the exported module shape (${beforeExport[1]}).`;
  }
  if (/\.[cm]?tsx?$/.test(filePath) && beforeContent.length > 20_000 && afterContent.length < beforeContent.length * 0.5) {
    return `Edit for ${filePath} is much shorter than the current large TypeScript file; use exact replacements instead of partial full-file content.`;
  }
  return undefined;
}

function applyExactReplacements(
  filePath: string,
  currentContent: string,
  replacements: Array<{ oldText: string; newText: string }>
): { content: string; invalidReasons: string[] } {
  let content = currentContent;
  const invalidReasons: string[] = [];
  for (const replacement of replacements) {
    const matchCount = countOccurrences(content, replacement.oldText);
    if (matchCount !== 1) {
      invalidReasons.push(`Replacement for ${filePath} must match exactly once; matched ${matchCount} time(s).`);
      continue;
    }
    content = content.replace(replacement.oldText, replacement.newText);
  }
  return { content, invalidReasons };
}

function countOccurrences(content: string, needle: string): number {
  if (!needle) {
    return 0;
  }
  let count = 0;
  let index = 0;
  while (true) {
    const found = content.indexOf(needle, index);
    if (found === -1) {
      return count;
    }
    count += 1;
    index = found + needle.length;
  }
}

function extractRequestedCodeSymbols(goal: string): string[] {
  const symbols = new Set<string>();
  for (const match of goal.matchAll(/\b(?:export|exports|exporting|function|method|class|const|helper|called|named)\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/g)) {
    const symbol = match[1];
    if (symbol && !isCommonRequestWord(symbol)) {
      symbols.add(symbol);
    }
  }
  for (const match of goal.matchAll(/\b([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) {
    const symbol = match[1];
    if (symbol && !isCommonRequestWord(symbol)) {
      symbols.add(symbol);
    }
  }
  return Array.from(symbols);
}

function isCommonRequestWord(value: string): boolean {
  const normalized = value.toLowerCase();
  return new Set([
    "a",
    "an",
    "the",
    "checks",
    "options",
    "status",
    "category",
    "owner",
    "severity",
    "test",
    "describe",
    "it"
  ]).has(normalized);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stringArray(value: unknown): string[] {
  const items = Array.isArray(value)
    ? value
    : typeof value === "string" || typeof value === "number" || typeof value === "boolean" || isRecord(value)
      ? [value]
      : [];
  return items.map(formatModelListItem).filter((item) => item.trim().length > 0);
}

function stringFromLooseModelValue(value: unknown): string | undefined {
  const items = stringArray(value);
  return items.length > 0 ? items.join("; ") : undefined;
}

function stringFromRecord(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }
  }
  return "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function singleAgentGoalRequiresIosBuildableProjectStructure(goal: string): boolean {
  const normalized = goal.toLowerCase();
  if (!/\b(ios|iphone|xcode|swift|swiftui)\b/.test(normalized)) {
    return false;
  }
  return (
    /\bbuildable\b.*\b(project|structure|native)\b/.test(normalized) ||
    /\b(project|structure|native)\b.*\bbuildable\b/.test(normalized) ||
    /\bxcodebuild\b|\bxcodeproj\b|\bxcworkspace\b/.test(normalized) ||
    /\brelevant ios build\b|\bfull build\b/.test(normalized)
  );
}

async function collectExistingIosBuildableProjectMarkers(repoPath: string): Promise<string[]> {
  const roots = ["apps/ios", "."];
  const markers: string[] = [];
  const visited = new Set<string>();

  for (const root of roots) {
    await collectIosBuildableProjectMarkersFromDir(repoPath, root, 6, visited, markers);
  }

  return dedupeStrings(markers);
}

async function collectIosBuildableProjectMarkersFromDir(
  repoPath: string,
  relativeDir: string,
  depth: number,
  visited: Set<string>,
  markers: string[]
): Promise<void> {
  if (depth < 0 || visited.size > 1000) {
    return;
  }
  const normalizedDir = normalizeRepoPath(relativeDir);
  if (
    visited.has(normalizedDir) ||
    normalizedDir === ".git" ||
    normalizedDir.includes("/.git/") ||
    normalizedDir === "node_modules" ||
    normalizedDir.includes("/node_modules/")
  ) {
    return;
  }
  visited.add(normalizedDir);
  const absoluteDir = path.join(repoPath, normalizedDir === "." ? "" : normalizedDir);
  const entries = await fs.readdir(absoluteDir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const relativePath = normalizeRepoPath(normalizedDir === "." ? entry.name : `${normalizedDir}/${entry.name}`);
    if (isIosBuildableProjectMarkerPath(relativePath)) {
      markers.push(relativePath);
    }
    if (entry.isDirectory()) {
      await collectIosBuildableProjectMarkersFromDir(repoPath, relativePath, depth - 1, visited, markers);
    }
  }
}

function isIosBuildableProjectMarkerPath(filePath: string): boolean {
  const normalized = normalizeRepoPath(filePath);
  return (
    /(^|\/)[^/]+\.xcodeproj(\/|$)/.test(normalized) ||
    /(^|\/)[^/]+\.xcworkspace(\/|$)/.test(normalized) ||
    /(^|\/)Package\.swift$/.test(normalized) ||
    /(^|\/)(project\.yml|workspace\.yml|Project\.swift|Workspace\.swift)$/.test(normalized)
  );
}

function normalizeRepoPath(filePath: string): string {
  return filePath.replace(/\\/g, "/").replace(/^\/+/, "").replace(/\/+/g, "/") || ".";
}

function dedupeStrings(values: string[]): string[] {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)));
}
