import path from "node:path";

import { HarnessDatabase } from "../../db/database";
import { StageExecutionResult } from "../../orchestrator/execution";
import { PolicyEngine } from "../../policy";
import { nowIso } from "../../shared/time";
import { RunRecord } from "../../shared/types";
import { TraceStore } from "../../trace";
import { TRACE_EVENT } from "../../trace/types";
import { WorkspaceManager } from "../../workspace";
import {
  buildRepoWriteBundle,
  editContentBuffer,
  MAX_REPO_WRITE_FILE_CONTENT_BYTES,
  MAX_REPO_WRITE_FILE_COUNT,
  MAX_REPO_WRITE_TOTAL_CONTENT_BYTES,
  RepoWriteBundle
} from "../coding-stage-executor";
import { repoWriteChunkManifestHash } from "./apply";
import { PATCH_INSPECTION_ARTIFACT, readPatchInspection } from "./patch-inspection";

type RepoWriteEdit = { path: string; content?: string; contentBase64?: string; encoding?: "utf8" | "base64"; rationale?: string };

export interface RepoWriteChunkManifest {
  version: "1.0";
  runId: string;
  sourceArtifact: string;
  chunks: Array<{
    index: number;
    proposedEditsArtifact: string;
    bundleArtifact: string;
    diffArtifact: string;
    scopeArtifact: string;
    bundleHash: string;
    fileCount: number;
    contentBytes: number;
    files: string[];
  }>;
  unchunkableFiles: Array<{ path: string; contentBytes: number; limitBytes: number }>;
  totals: {
    fileCount: number;
    contentBytes: number;
  };
}

interface ApprovalContext {
  database: HarnessDatabase;
  policy: PolicyEngine;
  workspace: WorkspaceManager;
  trace: TraceStore;
}

interface TrustedRepoWritePolicyArtifact {
  version?: string;
  autoApplyRepoWrite?: boolean;
  metadata?: Record<string, unknown>;
  createdAt?: string;
}

export function isChunkableRepoWriteLimitCheck(name: string): boolean {
  return name === "repo-write-file-count-within-limit" || name === "repo-write-total-size-within-limit";
}

export async function writeRepoWriteChunks(options: {
  run: RunRecord;
  proposedEdits: RepoWriteEdit[];
  workspace: WorkspaceManager;
  trace: TraceStore;
}): Promise<RepoWriteChunkManifest> {
  const { run, proposedEdits, workspace, trace } = options;
  const rawPayload = JSON.parse(await workspace.readArtifact(run, "work/proposed-edits.json")) as Record<string, unknown>;
  const { chunks, unchunkableFiles } = chunkRepoWriteEdits(proposedEdits);
  const manifest: RepoWriteChunkManifest = {
    version: "1.0",
    runId: run.id,
    sourceArtifact: "work/proposed-edits.json",
    chunks: [],
    unchunkableFiles,
    totals: {
      fileCount: proposedEdits.length,
      contentBytes: proposedEdits.reduce((total, edit) => total + editContentBuffer(edit).byteLength, 0)
    }
  };

  for (const [index, chunk] of chunks.entries()) {
    const chunkNumber = String(index + 1).padStart(3, "0");
    const proposedEditsArtifact = `work/chunks/proposed-edits-${chunkNumber}.json`;
    const bundleArtifact = `work/chunks/repo-write-bundle-${chunkNumber}.json`;
    const diffArtifact = `work/chunks/proposed-diff-${chunkNumber}.patch`;
    const scopeArtifact = `evals/chunks/repo-write-scope-${chunkNumber}.json`;
    await workspace.writeArtifact(run, proposedEditsArtifact, `${JSON.stringify({ ...rawPayload, edits: chunk }, null, 2)}\n`);
    trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: proposedEditsArtifact });
    const bundle = await buildRepoWriteBundle(run, workspace, {
      candidateFiles: chunk.map((edit) => edit.path),
      verifierStatus: "passed",
      verifierCode: 0,
      proposedEditsPath: proposedEditsArtifact
    });
    await workspace.writeArtifact(run, diffArtifact, `${bundle.unifiedDiff || "(no diff output)"}\n`);
    trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: diffArtifact });
    await workspace.writeArtifact(run, bundleArtifact, `${JSON.stringify(bundle, null, 2)}\n`);
    trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: bundleArtifact });
    await workspace.writeArtifact(
      run,
      scopeArtifact,
      `${JSON.stringify({ checks: bundle.checks, scopeMetadata: bundle.scopeMetadata, bundleHash: bundle.bundleHash }, null, 2)}\n`
    );
    trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: scopeArtifact });
    manifest.chunks.push({
      index: index + 1,
      proposedEditsArtifact,
      bundleArtifact,
      diffArtifact,
      scopeArtifact,
      bundleHash: bundle.bundleHash,
      fileCount: bundle.totals.fileCount,
      contentBytes: bundle.totals.contentBytes,
      files: bundle.files.map((file) => file.path)
    });
  }

  await workspace.writeArtifact(run, "work/repo-write-chunks.json", `${JSON.stringify(manifest, null, 2)}\n`);
  trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "work/repo-write-chunks.json" });
  return manifest;
}

export async function reviewRepoWriteBundle(options: ApprovalContext & {
  run: RunRecord;
  repoWriteBundle: RepoWriteBundle;
}): Promise<StageExecutionResult> {
  const { run, repoWriteBundle, database, policy, workspace, trace } = options;
  if (repoWriteBundle.totals.fileCount <= 0) {
    trace.record(run.id, TRACE_EVENT.verifierFailed, "coding-agent", {
      evaluatorType: "repo-write-bundle-review",
      findings: ["No repository edits were prepared; refusing to request repo-write approval for an empty patch bundle."]
    });
    return {
      type: "fail-run",
      reason: "repo-write-bundle-empty",
      payload: {
        findings: ["No repository edits were prepared; rerun after the patch author receives the correct editable files."]
      }
    };
  }

  const decision = policy.evaluate("repo-write", {
    target: run.repoPath,
    summary: "apply prepared small coding patch"
  });
  trace.record(run.id, TRACE_EVENT.policyEvaluated, "policy", policy.toAuditPayload(decision, {
    target: run.repoPath,
    summary: "apply prepared small coding patch",
    workflowTemplateId: run.workflowTemplateId
  }));

  if (!decision.allowed) {
    trace.record(run.id, TRACE_EVENT.policyDenied, "policy", policy.toAuditPayload(decision, {
      target: run.repoPath,
      workflowTemplateId: run.workflowTemplateId
    }));
    return {
      type: "fail-run",
      reason: decision.reason
    };
  }

  const approval = policy.createApprovalCheckpoint({
    run,
    decision,
    evidence: {
      evidenceKind: "repo-write-patch-bundle",
      evidenceVersion: "1.0",
      requestedArtifact: "work/result.md",
      patchBundleArtifact: "work/repo-write-bundle.json",
      patchArtifact: "work/proposed-diff.patch",
      scopeReportArtifact: "evals/repo-write-scope.json",
      validationArtifact: "evals/repo-write-validation.json",
      inspectionArtifact: PATCH_INSPECTION_ARTIFACT,
      patchBundleHash: repoWriteBundle.bundleHash,
      scopeMetadata: repoWriteBundle.scopeMetadata,
      riskLabels: repoWriteBundle.scopeMetadata.riskLabels,
      fileCount: repoWriteBundle.totals.fileCount,
      contentBytes: repoWriteBundle.totals.contentBytes,
      files: repoWriteBundle.files.map((file) => ({
        path: file.path,
        beforeSha256: file.beforeSha256,
        afterSha256: file.afterSha256,
        operation: file.operation
      })),
      scope: "apply prepared small coding patch after verification"
    }
  });

  const autoApproval = await autoApprovedTrustedRepoWrite(run, repoWriteBundle, approval, workspace);
  if (autoApproval) {
    database.createApproval(autoApproval);
    trace.record(run.id, TRACE_EVENT.approvalApproved, "coordinator", {
      approvalId: autoApproval.id,
      actionType: autoApproval.actionType,
      actionClass: autoApproval.actionClass,
      riskLevel: autoApproval.riskLevel,
      actorType: "coordinator",
      reviewedEvidence: true,
      reviewedHashes: true,
      reviewedPolicyClass: true,
      reviewerNote: autoApproval.reviewerDecision
    });
    return {
      type: "transition",
      nextStage: "finalize",
      payload: {
        approvalId: autoApproval.id,
        autoApproved: true
      }
    };
  }

  database.createApproval(approval);
  trace.record(run.id, TRACE_EVENT.approvalRequested, "policy", {
    approvalId: approval.id,
    actionType: approval.actionType,
    actionClass: approval.actionClass,
    riskLevel: approval.riskLevel,
    policy: policy.toAuditPayload(decision)
  });

  return {
    type: "blocked",
    runStatus: "waiting_for_approval",
    reason: "approval-requested",
    payload: {
      approvalId: approval.id
    }
  };
}

export async function reviewRepoWriteChunks(options: ApprovalContext & {
  run: RunRecord;
  manifest: RepoWriteChunkManifest;
}): Promise<StageExecutionResult> {
  const { run, manifest, database, policy, workspace, trace } = options;
  const chunkBundles = await Promise.all(
    manifest.chunks.map(async (chunk) => JSON.parse(await workspace.readArtifact(run, chunk.bundleArtifact)) as RepoWriteBundle)
  );
  const failedChunkChecks = chunkBundles.flatMap((bundle, index) =>
    bundle.checks
      .filter((check) => !check.passed)
      .map((check) => `chunk ${index + 1}: ${check.name}: ${check.detail}`)
  );
  if (failedChunkChecks.length > 0) {
    return {
      type: "fail-run",
      reason: "repo-write-chunk-validation-failed",
      payload: { findings: failedChunkChecks }
    };
  }

  const decision = policy.evaluate("repo-write", {
    target: run.repoPath,
    summary: "apply prepared chunked coding patch"
  });
  trace.record(run.id, TRACE_EVENT.policyEvaluated, "policy", policy.toAuditPayload(decision, {
    target: run.repoPath,
    summary: "apply prepared chunked coding patch",
    workflowTemplateId: run.workflowTemplateId
  }));

  if (!decision.allowed) {
    trace.record(run.id, TRACE_EVENT.policyDenied, "policy", policy.toAuditPayload(decision, {
      target: run.repoPath,
      workflowTemplateId: run.workflowTemplateId
    }));
    return {
      type: "fail-run",
      reason: decision.reason
    };
  }

  const files = chunkBundles.flatMap((bundle) =>
    bundle.files.map((file) => ({
      path: file.path,
      beforeSha256: file.beforeSha256,
      afterSha256: file.afterSha256,
      operation: file.operation
    }))
  );
  const scopeMetadata = {
    ...chunkBundles[0].scopeMetadata,
    files: chunkBundles.flatMap((bundle) => bundle.scopeMetadata.files)
  };
  const approval = policy.createApprovalCheckpoint({
    run,
    decision,
    evidence: {
      evidenceKind: "repo-write-patch-bundle",
      evidenceVersion: "1.0",
      requestedArtifact: "work/result.md",
      patchBundleArtifact: "work/repo-write-chunks.json",
      patchArtifact: "work/proposed-diff.patch",
      scopeReportArtifact: "evals/repo-write-scope.json",
      validationArtifact: "evals/repo-write-validation.json",
      inspectionArtifact: PATCH_INSPECTION_ARTIFACT,
      patchBundleHash: repoWriteChunkManifestHash(manifest),
      scopeMetadata,
      riskLabels: dedupeStrings(chunkBundles.flatMap((bundle) => bundle.scopeMetadata.riskLabels)),
      fileCount: manifest.totals.fileCount,
      contentBytes: manifest.totals.contentBytes,
      files,
      scope: "apply prepared chunked coding patch after verification"
    }
  });

  const autoApproval = await autoApprovedTrustedRepoWriteChunks(run, chunkBundles, approval, workspace);
  if (autoApproval) {
    database.createApproval(autoApproval);
    trace.record(run.id, TRACE_EVENT.approvalApproved, "coordinator", {
      approvalId: autoApproval.id,
      actionType: autoApproval.actionType,
      actionClass: autoApproval.actionClass,
      riskLevel: autoApproval.riskLevel,
      actorType: "coordinator",
      reviewedEvidence: true,
      reviewedHashes: true,
      reviewedPolicyClass: true,
      reviewerNote: autoApproval.reviewerDecision
    });
    return {
      type: "transition",
      nextStage: "finalize",
      payload: {
        approvalId: autoApproval.id,
        autoApproved: true,
        repoWriteChunks: manifest.chunks.length
      }
    };
  }

  database.createApproval(approval);
  trace.record(run.id, TRACE_EVENT.approvalRequested, "policy", {
    approvalId: approval.id,
    actionType: approval.actionType,
    actionClass: approval.actionClass,
    riskLevel: approval.riskLevel,
    policy: policy.toAuditPayload(decision),
    repoWriteChunks: manifest.chunks.length
  });

  return {
    type: "blocked",
    runStatus: "waiting_for_approval",
    reason: "approval-requested",
    payload: {
      approvalId: approval.id,
      repoWriteChunks: manifest.chunks.length
    }
  };
}

async function autoApprovedTrustedRepoWrite(
  run: RunRecord,
  repoWriteBundle: RepoWriteBundle,
  approval: ReturnType<PolicyEngine["createApprovalCheckpoint"]>,
  workspace: WorkspaceManager
): Promise<ReturnType<PolicyEngine["createApprovalCheckpoint"]> | undefined> {
  const trusted = await readJsonArtifact<TrustedRepoWritePolicyArtifact>(run, workspace, "policy/trusted-repo-write.json");
  const metadata = trusted?.metadata;
  const trust = isRecord(metadata?.trustedRepoWrite) ? metadata.trustedRepoWrite : {};
  const hasConcretePatchEvidence = await readSingleAgentResultEvidenceCount(run, workspace) > 0;
  const coordinatorInspection = await readPatchInspection(run, workspace);
  const maxFiles = numberFromUnknown(trust.maxFiles) ?? 5;
  const maxContentBytes = numberFromUnknown(trust.maxContentBytes) ?? 50_000;
  const projectPath = typeof trust.projectPath === "string" ? trust.projectPath : "";
  const autoApplyAllowed =
    trusted?.autoApplyRepoWrite === true &&
    trust.autoApplyRepoWrite === true &&
    trust.senderTrusted === true &&
    trust.projectTrusted === true &&
    projectPath.length > 0 &&
    path.resolve(projectPath) === path.resolve(run.repoPath) &&
    repoWriteBundle.totals.fileCount > 0 &&
    repoWriteBundle.totals.fileCount <= maxFiles &&
    repoWriteBundle.totals.contentBytes <= maxContentBytes &&
    repoWriteBundle.checks.every((check) => check.passed) &&
    hasConcretePatchEvidence &&
    coordinatorInspection &&
    coordinatorInspection.status !== "failed";
  if (!autoApplyAllowed) {
    return undefined;
  }
  return {
    ...approval,
    status: "approved",
    reviewerDecision: [
      "approved: actor=coordinator",
      "trustedSender=true",
      "trustedProject=true",
      `coordinatorInspection=${coordinatorInspection.status}`,
      `sender=${String(trust.senderEmail ?? "")}`,
      `projectPath=${run.repoPath}`,
      `fileCount=${repoWriteBundle.totals.fileCount}`,
      `contentBytes=${repoWriteBundle.totals.contentBytes}`
    ].join(" "),
    timestamps: {
      ...approval.timestamps,
      decidedAt: nowIso(),
      decidedBy: "coordinator"
    }
  };
}

async function autoApprovedTrustedRepoWriteChunks(
  run: RunRecord,
  chunkBundles: RepoWriteBundle[],
  approval: ReturnType<PolicyEngine["createApprovalCheckpoint"]>,
  workspace: WorkspaceManager
): Promise<ReturnType<PolicyEngine["createApprovalCheckpoint"]> | undefined> {
  const trusted = await readJsonArtifact<TrustedRepoWritePolicyArtifact>(run, workspace, "policy/trusted-repo-write.json");
  const metadata = trusted?.metadata;
  const trust = isRecord(metadata?.trustedRepoWrite) ? metadata.trustedRepoWrite : {};
  const hasConcretePatchEvidence = await readSingleAgentResultEvidenceCount(run, workspace) > 0;
  const coordinatorInspection = await readPatchInspection(run, workspace);
  const maxFiles = numberFromUnknown(trust.maxFiles) ?? 5;
  const maxContentBytes = numberFromUnknown(trust.maxContentBytes) ?? 50_000;
  const projectPath = typeof trust.projectPath === "string" ? trust.projectPath : "";
  const autoApplyAllowed =
    trusted?.autoApplyRepoWrite === true &&
    trust.autoApplyRepoWrite === true &&
    trust.senderTrusted === true &&
    trust.projectTrusted === true &&
    projectPath.length > 0 &&
    path.resolve(projectPath) === path.resolve(run.repoPath) &&
    chunkBundles.length > 0 &&
    chunkBundles.every((bundle) =>
      bundle.totals.fileCount > 0 &&
      bundle.totals.fileCount <= maxFiles &&
      bundle.totals.contentBytes <= maxContentBytes &&
      bundle.checks.every((check) => check.passed)
    ) &&
    hasConcretePatchEvidence &&
    coordinatorInspection &&
    coordinatorInspection.status !== "failed";
  if (!autoApplyAllowed) {
    return undefined;
  }
  return {
    ...approval,
    status: "approved",
    reviewerDecision: [
      "approved: actor=coordinator",
      "trustedSender=true",
      "trustedProject=true",
      `coordinatorInspection=${coordinatorInspection.status}`,
      `sender=${String(trust.senderEmail ?? "")}`,
      `projectPath=${run.repoPath}`,
      `chunks=${chunkBundles.length}`,
      `fileCount=${chunkBundles.reduce((total, bundle) => total + bundle.totals.fileCount, 0)}`,
      `contentBytes=${chunkBundles.reduce((total, bundle) => total + bundle.totals.contentBytes, 0)}`
    ].join(" "),
    timestamps: {
      ...approval.timestamps,
      decidedAt: nowIso(),
      decidedBy: "coordinator"
    }
  };
}

function chunkRepoWriteEdits(edits: RepoWriteEdit[]): {
  chunks: RepoWriteEdit[][];
  unchunkableFiles: Array<{ path: string; contentBytes: number; limitBytes: number }>;
} {
  const chunks: RepoWriteEdit[][] = [];
  const unchunkableFiles: Array<{ path: string; contentBytes: number; limitBytes: number }> = [];
  let currentChunk: RepoWriteEdit[] = [];
  let currentBytes = 0;

  for (const edit of edits) {
    const contentBytes = editContentBuffer(edit).byteLength;
    if (contentBytes > MAX_REPO_WRITE_FILE_CONTENT_BYTES) {
      unchunkableFiles.push({ path: edit.path, contentBytes, limitBytes: MAX_REPO_WRITE_FILE_CONTENT_BYTES });
      continue;
    }
    const wouldExceedCount = currentChunk.length >= MAX_REPO_WRITE_FILE_COUNT;
    const wouldExceedBytes = currentChunk.length > 0 && currentBytes + contentBytes > MAX_REPO_WRITE_TOTAL_CONTENT_BYTES;
    if (wouldExceedCount || wouldExceedBytes) {
      chunks.push(currentChunk);
      currentChunk = [];
      currentBytes = 0;
    }
    currentChunk.push(edit);
    currentBytes += contentBytes;
  }

  if (currentChunk.length > 0) {
    chunks.push(currentChunk);
  }

  return { chunks, unchunkableFiles };
}

async function readSingleAgentResultEvidenceCount(run: RunRecord, workspace: WorkspaceManager): Promise<number> {
  const result = await readJsonArtifact<{ evidence?: unknown }>(run, workspace, "work/result.json");
  return Array.isArray(result?.evidence) ? result.evidence.length : 0;
}

async function readJsonArtifact<T>(run: RunRecord, workspace: WorkspaceManager, artifactPath: string): Promise<T | undefined> {
  try {
    return JSON.parse(await workspace.readArtifact(run, artifactPath)) as T;
  } catch {
    return undefined;
  }
}

function numberFromUnknown(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim().length > 0 && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function dedupeStrings(values: string[]): string[] {
  return Array.from(new Set(values.filter((value) => value.trim().length > 0)));
}
