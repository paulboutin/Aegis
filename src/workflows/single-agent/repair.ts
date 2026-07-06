import type { HarnessDatabase } from "../../db/database";
import type { StageExecutionResult } from "../../orchestrator/execution";
import type { RunRecord } from "../../shared/types";
import { nowIso } from "../../shared/time";
import type { TraceStore } from "../../trace";
import { TRACE_EVENT } from "../../trace/types";
import type { WorkspaceManager } from "../../workspace";
import {
  MAX_REPO_WRITE_FILE_CONTENT_BYTES,
  MAX_REPO_WRITE_FILE_COUNT,
  MAX_REPO_WRITE_TOTAL_CONTENT_BYTES
} from "../coding-stage-executor";

export interface SingleAgentFailureClassification {
  kind: string;
  summary: string;
  repairHints: string[];
  focusedCommands: string[];
}

export interface SingleAgentRepoWriteValidationReport {
  commands: Array<{ command: string[]; code: number | null; output: string }>;
}

export async function prepareSingleAgentVerificationRepairTransition(input: {
  run: RunRecord;
  findings: string[];
  repairClassification?: SingleAgentFailureClassification;
  database: HarnessDatabase;
  workspace: WorkspaceManager;
  trace: TraceStore;
}): Promise<StageExecutionResult> {
  const { run, findings, repairClassification, database, workspace, trace } = input;
  run.repairCount += 1;
  run.updatedAt = nowIso();
  database.updateRun(run);
  await workspace.writeArtifact(
    run,
    "work/repair-request.json",
    `${JSON.stringify({ attempt: run.repairCount, reason: "single-agent-verification-failed", findings, repairClassification }, null, 2)}\n`
  );
  trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "work/repair-request.json" });
  trace.record(run.id, TRACE_EVENT.jobRequeued, "stage-worker", {
    stage: "execute",
    reason: "single-agent-verification-failed",
    repairAttempt: run.repairCount
  });
  return {
    type: "transition",
    nextStage: "execute",
    payload: {
      trigger: "single-agent-verification-failed",
      repairAttempt: run.repairCount,
      repairClassification
    }
  };
}

export function classifySingleAgentVerificationFailure(options: {
  findings: string[];
  repoWriteValidation?: SingleAgentRepoWriteValidationReport;
  proposedEditPaths: string[];
}): SingleAgentFailureClassification {
  const commandOutput = options.repoWriteValidation?.commands.map((command) => command.output).join("\n") ?? "";
  const text = [options.findings.join("\n"), commandOutput, options.proposedEditPaths.join("\n")].join("\n");
  const lower = text.toLowerCase();
  if (
    /invalid regular expression|missing \//i.test(text) &&
    (/\bshell_js\b|evalmachine/i.test(text) || options.proposedEditPaths.some((file) => file === "src/api/shell-js.ts"))
  ) {
    return {
      kind: "embedded-ui-js-template-escaping",
      summary: "The patch made embedded browser JavaScript unparsable inside a TypeScript template-string export.",
      repairHints: [
        "Inspect src/api/shell-js.ts for regex or string escape sequences added inside the exported template string.",
        "Because this file exports browser JavaScript as a TypeScript template string, write doubled backslashes in source: /\\\\r?\\\\n/ not /\\r?\\n/.",
        "Do not leave a regex literal split across physical lines inside SHELL_JS.",
        "Keep the UI behavior change focused; do not rewrite unrelated shell code."
      ],
      focusedCommands: [
        "node --import tsx --test --test-name-pattern=\"embedded UI JavaScript|shell .*render\" tests/shell-ui-api.test.ts",
        "npm run build"
      ]
    };
  }
  if (lower.includes("diff-whitespace-check")) {
    return {
      kind: "diff-whitespace",
      summary: "The proposed patch failed git whitespace validation.",
      repairHints: [
        "Remove trailing whitespace and extra blank lines at EOF from the changed files.",
        "Run git diff --check in the isolated worktree before finishing."
      ],
      focusedCommands: ["git diff --check", "npm run build"]
    };
  }
  if (lower.includes("package-build-after-proposed-patch") || lower.includes("tsc")) {
    return {
      kind: "build-failure",
      summary: "The proposed patch failed the package build.",
      repairHints: [
        "Run npm run build and fix the first TypeScript or syntax error it reports.",
        "Prefer the smallest correction to the changed files."
      ],
      focusedCommands: ["npm run build"]
    };
  }
  if (lower.includes("package-test-after-proposed-patch") || lower.includes("npm test")) {
    return {
      kind: "test-failure",
      summary: "The proposed patch failed the package test suite.",
      repairHints: [
        "Use the failing test names and assertion output from repo-write validation as the repair target.",
        "Run the most focused matching node --import tsx --test --test-name-pattern command before the full suite."
      ],
      focusedCommands: ["npm test"]
    };
  }
  if (lower.includes("repo-write-file-size-within-limit")) {
    return {
      kind: "repo-write-file-too-large",
      summary: "A single proposed file exceeds the per-file repo-write limit.",
      repairHints: [
        `Keep every individual proposed file at or below ${MAX_REPO_WRITE_FILE_CONTENT_BYTES} bytes.`,
        "For image or audio assets, compress, downsample, shorten, or use a smaller checked-in source asset before returning the proposal.",
        "Do not try to fix a per-file limit by moving unrelated code; chunking only solves file-count and total-size limits."
      ],
      focusedCommands: ["configured verifier command", "repo-write bundle validation"]
    };
  }
  if (lower.includes("repo-write-file-count-within-limit") || lower.includes("repo-write-total-size-within-limit")) {
    return {
      kind: "repo-write-needs-chunking",
      summary: "The proposed patch exceeded aggregate repo-write bundle limits.",
      repairHints: [
        "Keep the implementation intact; the harness can split otherwise valid aggregate repo-write proposals into approval chunks.",
        `If you must reduce scope manually, keep each chunk at or below ${MAX_REPO_WRITE_FILE_COUNT} files and ${MAX_REPO_WRITE_TOTAL_CONTENT_BYTES} bytes total content.`,
        "Do not rewrite unrelated files just to satisfy aggregate bundle limits."
      ],
      focusedCommands: ["configured verifier command", "repo-write bundle validation"]
    };
  }
  return {
    kind: "verification-failure",
    summary: "The proposed patch failed single-agent verification.",
    repairHints: [
      "Read evals/single-agent-verification.json and evals/repo-write-validation.json before changing code.",
      "Repair the existing branch diff in place and rerun the failing checks.",
      "If the target project has no package.json, do not block on npm build or npm test. Use the configured verifier and repo-write bundle validation instead.",
      "If the target project is not a git repository, do not block on repository git history. The harness validates proposed edits in a disposable git index."
    ],
    focusedCommands: ["configured verifier command", "repo-write bundle validation"]
  };
}
