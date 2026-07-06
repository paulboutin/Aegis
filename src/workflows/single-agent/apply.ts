import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import { HarnessDatabase } from "../../db/database";
import { StageExecutionResult } from "../../orchestrator/execution";
import { nowIso } from "../../shared/time";
import { RunRecord } from "../../shared/types";
import { TraceStore } from "../../trace";
import { TRACE_EVENT } from "../../trace/types";
import { WorkspaceManager } from "../../workspace";
import {
  buildRepoWriteBundle,
  editContentBuffer,
  isRepoWritePatchBundleEvidence,
  readProposedEdits
} from "../coding-stage-executor";
import { resolveWithin } from "../isolated-repo-workspace";
import {
  isPatchProducingSingleAgentRun,
  readSingleAgentResult,
  type SingleAgentEditProposalPayload
} from "./verification";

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

export interface SingleAgentFinalizePatchApplicationResult {
  resultPayload?: SingleAgentEditProposalPayload;
  appliedPatch?: { files?: unknown[]; approvalId?: unknown; patchBundleHash?: unknown; appliedAt?: unknown };
  failure?: StageExecutionResult;
}

export async function applyApprovedPatchDuringSingleAgentFinalize(input: {
  run: RunRecord;
  database: HarnessDatabase;
  workspace: WorkspaceManager;
  trace: TraceStore;
}): Promise<SingleAgentFinalizePatchApplicationResult> {
  const { run, database, workspace, trace } = input;
  if (!isPatchProducingSingleAgentRun(run)) {
    return {};
  }

  const resultPayload = await readSingleAgentResult(run, workspace);
  if (resultPayload?.status === "already-satisfied") {
    return { resultPayload };
  }

  const applied = await applyApprovedPatchBundle({ run, database, workspace, trace });
  if (applied.type !== "transition") {
    return { resultPayload, failure: applied };
  }

  return {
    resultPayload,
    appliedPatch: await readJsonArtifact(run, workspace, "work/repo-write-applied.json")
  };
}

export async function applyApprovedPatchBundle(input: {
  run: RunRecord;
  database: HarnessDatabase;
  workspace: WorkspaceManager;
  trace: TraceStore;
}): Promise<StageExecutionResult> {
  const { run, database, workspace, trace } = input;
  const chunkManifest = await readJsonArtifact<RepoWriteChunkManifest>(run, workspace, "work/repo-write-chunks.json");
  if (chunkManifest && chunkManifest.chunks.length > 0) {
    return applyApprovedPatchChunks({ run, database, workspace, trace, manifest: chunkManifest });
  }

  const proposedEdits = await readProposedEdits(run, workspace);
  if (proposedEdits.length === 0) {
    return {
      type: "fail-run",
      reason: "single-agent-no-proposed-edits"
    };
  }

  const currentBundle = await buildRepoWriteBundle(run, workspace, {
    candidateFiles: proposedEdits.map((edit) => edit.path),
    verifierStatus: "passed",
    verifierCode: 0
  });
  const approvedRepoWrite = database
    .listApprovals(run.id)
    .find(
      (approval) =>
        approval.status === "approved" &&
        approval.actionType === "repo-write" &&
        isRepoWritePatchBundleEvidence(approval.evidence) &&
        approval.evidence.patchBundleHash === currentBundle.bundleHash
    );

  const approvedEvidence = approvedRepoWrite?.evidence;
  if (!approvedRepoWrite || !isRepoWritePatchBundleEvidence(approvedEvidence)) {
    return {
      type: "fail-run",
      reason: "approved-repo-write-bundle-mismatch"
    };
  }

  const beforeHashesMatch = currentBundle.files.every((file) => {
    const approvedFile = approvedEvidence.files.find((candidate) => candidate.path === file.path);
    return approvedFile?.beforeSha256 === file.beforeSha256;
  });
  if (!beforeHashesMatch) {
    return {
      type: "fail-run",
      reason: "approved-repo-write-bundle-mismatch"
    };
  }

  for (const edit of proposedEdits) {
    const targetPath = resolveWithin(run.repoPath, edit.path);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, editContentBuffer(edit));
  }

  await workspace.writeArtifact(run, "work/applied-diff.patch", `${currentBundle.unifiedDiff}\n`);
  trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "work/applied-diff.patch" });
  await workspace.writeArtifact(
    run,
    "work/repo-write-applied.json",
    `${JSON.stringify(
      {
        approvalId: approvedRepoWrite.id,
        patchBundleHash: currentBundle.bundleHash,
        appliedAt: nowIso(),
        files: proposedEdits.map((edit) => edit.path)
      },
      null,
      2
    )}\n`
  );
  trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "work/repo-write-applied.json" });

  return {
    type: "transition",
    nextStage: "finalize"
  };
}

export function repoWriteChunkManifestHash(manifest: RepoWriteChunkManifest): string {
  const stablePayload = {
    version: manifest.version,
    runId: manifest.runId,
    sourceArtifact: manifest.sourceArtifact,
    chunks: manifest.chunks.map((chunk) => ({
      index: chunk.index,
      proposedEditsArtifact: chunk.proposedEditsArtifact,
      bundleHash: chunk.bundleHash,
      fileCount: chunk.fileCount,
      contentBytes: chunk.contentBytes,
      files: chunk.files
    })),
    totals: manifest.totals
  };
  return createHash("sha256").update(JSON.stringify(stablePayload)).digest("hex");
}

async function applyApprovedPatchChunks(input: {
  run: RunRecord;
  database: HarnessDatabase;
  workspace: WorkspaceManager;
  trace: TraceStore;
  manifest: RepoWriteChunkManifest;
}): Promise<StageExecutionResult> {
  const { run, database, workspace, trace, manifest } = input;
  const approvedRepoWrite = database
    .listApprovals(run.id)
    .find(
      (approval) =>
        approval.status === "approved" &&
        approval.actionType === "repo-write" &&
        isRepoWritePatchBundleEvidence(approval.evidence) &&
        approval.evidence.patchBundleHash === repoWriteChunkManifestHash(manifest)
    );

  const approvedEvidence = approvedRepoWrite?.evidence;
  if (!approvedRepoWrite || !isRepoWritePatchBundleEvidence(approvedEvidence)) {
    return {
      type: "fail-run",
      reason: "approved-repo-write-bundle-mismatch"
    };
  }

  const appliedFiles: string[] = [];
  const bundleHashes: string[] = [];
  const appliedDiffs: string[] = [];
  for (const chunk of manifest.chunks) {
    const proposedEdits = await readProposedEdits(run, workspace, chunk.proposedEditsArtifact);
    const currentBundle = await buildRepoWriteBundle(run, workspace, {
      candidateFiles: proposedEdits.map((edit) => edit.path),
      verifierStatus: "passed",
      verifierCode: 0,
      proposedEditsPath: chunk.proposedEditsArtifact
    });
    if (currentBundle.bundleHash !== chunk.bundleHash) {
      return {
        type: "fail-run",
        reason: "approved-repo-write-bundle-mismatch"
      };
    }

    const beforeHashesMatch = currentBundle.files.every((file) => {
      const approvedFile = approvedEvidence.files.find((candidate) => candidate.path === file.path);
      return approvedFile?.beforeSha256 === file.beforeSha256;
    });
    if (!beforeHashesMatch) {
      return {
        type: "fail-run",
        reason: "approved-repo-write-bundle-mismatch"
      };
    }

    for (const edit of proposedEdits) {
      const targetPath = resolveWithin(run.repoPath, edit.path);
      await fs.mkdir(path.dirname(targetPath), { recursive: true });
      await fs.writeFile(targetPath, editContentBuffer(edit));
      appliedFiles.push(edit.path);
    }
    bundleHashes.push(currentBundle.bundleHash);
    appliedDiffs.push(currentBundle.unifiedDiff);
  }

  await workspace.writeArtifact(run, "work/applied-diff.patch", `${appliedDiffs.join("\n\n").trim()}\n`);
  trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "work/applied-diff.patch" });
  await workspace.writeArtifact(
    run,
    "work/repo-write-applied.json",
    `${JSON.stringify(
      {
        approvalId: approvedRepoWrite.id,
        patchBundleHash: repoWriteChunkManifestHash(manifest),
        chunkCount: manifest.chunks.length,
        chunkBundleHashes: bundleHashes,
        appliedAt: nowIso(),
        files: appliedFiles
      },
      null,
      2
    )}\n`
  );
  trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "work/repo-write-applied.json" });

  return {
    type: "transition",
    nextStage: "finalize"
  };
}

async function readJsonArtifact<T>(run: RunRecord, workspace: WorkspaceManager, artifactPath: string): Promise<T | undefined> {
  try {
    return JSON.parse(await workspace.readArtifact(run, artifactPath)) as T;
  } catch {
    return undefined;
  }
}
