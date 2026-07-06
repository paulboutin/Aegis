import path from "node:path";

import {
  MAX_REPO_WRITE_FILE_CONTENT_BYTES,
  MAX_REPO_WRITE_FILE_COUNT,
  MAX_REPO_WRITE_TOTAL_CONTENT_BYTES
} from "../coding-stage-executor";
import { createRepoWorktreeSession } from "../repo-worktree-session";
import type { RunRecord } from "../../shared/types";
import type { ModelRuntime, ToolRuntime } from "../../task-runtime";
import type { SingleAgentEditProposalPayload } from "./verification";
import {
  formatProviderAvailabilityFailure,
  isProviderAvailabilityFailure,
  summarizeModelFailure
} from "../model-failure";

export async function runBranchBackedPatchAuthor(input: {
  run: RunRecord;
  tools: ToolRuntime;
  model: ModelRuntime;
  editableFiles: string[];
  repairPromptSection?: string;
  previousBranchDiff?: string;
}): Promise<BranchBackedPatchProposal | undefined> {
  const worktreePath = path.join(input.run.workspacePath, "repo-worktree");
  const branchSession = await createRepoWorktreeSession(input.run, { worktreePath });
  const branchName = branchSession.branchName;
  const baselineCommit = branchSession.baselineCommit;
  const isolatedGoal = goalForIsolatedWorkspace(input.run.goal, input.run.repoPath, worktreePath);
  if (input.previousBranchDiff?.trim() && !input.previousBranchDiff.includes("(no diff output)")) {
    await branchSession.applyPatch(input.previousBranchDiff);
  }

  let finalMessage = "";
  let modelFailure: string | undefined;
  try {
    finalMessage = await input.model.generateText({
      promptKind: "coding-implementation-branch",
      promptProfile: "balanced",
      repoPath: worktreePath,
      sandbox: "workspace-write",
      fullAuto: true,
      systemPrompt: [
        "You are a workspace-branch coding agent in Aegis.",
        branchSession.sourceIsGitRepository
          ? "You are working in an isolated git worktree and branch, not the operator's active checkout."
          : "You are working in an isolated temporary git workspace copied or initialized inside the run workspace, not the operator's active project directory.",
        "Modify the isolated workspace directly to satisfy the user request.",
        "Read any files you need; do not limit yourself to excerpts.",
        "Only modify files listed in Target editable files. You may inspect other files for context, but do not edit them.",
        "If a target editable file does not exist yet, create it with the complete intended content.",
        "When the user explicitly names a repo file, treat that file as the required target scope. Matching clues in other files are context only unless the request explicitly asks to edit those files too.",
        "Run the relevant checks before finishing. Prefer npm run build and focused tests when available.",
        `Repo-write proposals are approval-bundled in chunks of at most ${MAX_REPO_WRITE_FILE_COUNT} files and ${MAX_REPO_WRITE_TOTAL_CONTENT_BYTES} bytes total content; keep each individual file at or below ${MAX_REPO_WRITE_FILE_CONTENT_BYTES} bytes by compressing oversized assets or using smaller checked-in assets.`,
        "If editing src/api/shell-js.ts, remember it is a TypeScript template-string export containing embedded browser JavaScript. Backslashes for embedded regexes and string escapes must be doubled in the TypeScript source, for example write /\\\\r?\\\\n/ rather than /\\r?\\n/.",
        "For embedded UI JavaScript changes, run the focused syntax/render tests before finishing: node --import tsx --test --test-name-pattern=\"embedded UI JavaScript|shell .*render\" tests/shell-ui-api.test.ts",
        "Do not commit your changes. Leave the working tree with the final proposed edits.",
        "High-risk effects, network changes, dependency installation, and writes outside this worktree are not allowed.",
        "Your final answer should summarize changed files and checks run."
      ].join(" "),
      responseRules: [
        "Do not return a JSON patch unless you cannot edit the branch.",
        "Do not claim the main repository was modified.",
        "Keep the change focused on the request."
      ],
      userPrompt: [
        `Goal:\n${isolatedGoal}`,
        ...(input.repairPromptSection ? ["", input.repairPromptSection] : []),
        "",
        `Isolated worktree:\n${worktreePath}`,
        "",
        "Use the isolated worktree above as the project root for every file read, file write, and verification command. If the original user request mentioned a different local project path, treat that path as context only and do not access it.",
        "",
        "Target editable files:",
        input.editableFiles.map((file) => `- ${file}`).join("\n"),
        "",
        branchSession.sourceIsGitRepository
          ? "The branch baseline already includes the operator's current uncommitted tracked changes. Your final diff should contain only your additional edits."
          : "The temporary workspace has its own internal git baseline for diff capture only. Do not initialize git in the operator's target directory.",
        ...(input.previousBranchDiff ? ["", "The prior branch diff has already been applied to this worktree. Repair that patch in place and leave the final corrected edits in the worktree."] : [])
      ].join("\n"),
      fallback: () => ""
    });
  } catch (error) {
    modelFailure = error instanceof Error ? error.message : String(error);
  }

  const modelFailureSummary = modelFailure ? summarizeModelFailure(modelFailure) : undefined;
  const summaryText = finalMessage.trim() ||
    (modelFailure
      ? `Branch-backed worker stopped before a final response: ${modelFailureSummary}`
      : "Branch-backed worker finished without a final text response.");
  const { changedFiles } = await branchSession.writeArtifacts(input.tools, { summaryText });
  const branchSummaryMarkdown = renderBranchBackedSummary({
    summaryText,
    branchName,
    sourceIsGitRepository: branchSession.sourceIsGitRepository,
    baselineCommit,
    changedFiles: changedFiles.map((file) => file.path)
  });
  if (isProviderAvailabilityFailure(modelFailure)) {
    throw new Error(formatProviderAvailabilityFailure(modelFailure));
  }
  if (modelFailure && changedFiles.length === 0) {
    throw new Error(modelFailureSummary);
  }

  if (changedFiles.length === 0) {
    return undefined;
  }
  const branchVerification = extractMarkdownItems(summaryText, "Verification");
  const branchInspectionConcerns = [
    ...extractMarkdownItems(summaryText, "Inspection Notes"),
    ...extractMarkdownItems(summaryText, "Inspection Concerns")
  ];
  const branchRecommendedNextSteps = extractMarkdownItems(summaryText, "Recommended Next Steps");
  const workspaceLabel = branchSession.sourceIsGitRepository ? "isolated git worktree" : "isolated temporary workspace";

  return {
    status: "patch",
    summary: modelFailure
      ? `Recovered repository edits from the ${workspaceLabel} after the model call failed or timed out.`
      : `Branch-backed worker prepared repository edits in an ${branchSession.sourceIsGitRepository ? "isolated worktree" : "isolated temporary workspace"}.`,
    rationale: [`The worker edited an ${workspaceLabel}; the runtime converted its captured diff into an approval-gated patch bundle.`],
    risks: modelFailure ? [`The model call failed or timed out after writing branch edits: ${modelFailureSummary}`] : [],
    verification: branchVerification,
    inspectionConcerns: branchInspectionConcerns,
    recommendedNextSteps: branchRecommendedNextSteps,
    evidence: [
      `work/branch-worktree.json records branch ${branchName} and baseline ${baselineCommit}.`,
      "work/branch-diff.patch contains the branch diff.",
      ...(modelFailure ? ["The runtime captured and preserved the isolated branch diff after the model call failed or timed out."] : [])
    ],
    edits: changedFiles.map((file) => ({
      path: file.path,
      content: file.content,
      contentBase64: file.contentBase64,
      encoding: file.encoding,
      rationale: "Changed by branch-backed worker."
    })),
    branchSummaryMarkdown,
    branchSummaryText: summaryText
  };
}

function goalForIsolatedWorkspace(goal: string, originalRepoPath: string, isolatedRepoPath: string): string {
  const normalizedOriginal = path.resolve(originalRepoPath);
  const variants = new Set([
    originalRepoPath,
    normalizedOriginal,
    originalRepoPath.replace(/\\/g, "/"),
    normalizedOriginal.replace(/\\/g, "/")
  ]);
  let rewritten = goal;
  for (const variant of variants) {
    if (variant.length === 0) {
      continue;
    }
    rewritten = rewritten.split(variant).join(isolatedRepoPath);
  }
  return rewritten;
}

function extractMarkdownItems(markdown: string, heading: string): string[] {
  const lines = markdown.split(/\r?\n/);
  const headingPattern = new RegExp(`^#{1,6}\\s+${escapeRegExpLiteral(heading)}\\s*$`, "i");
  const labelPattern = new RegExp(`^${escapeRegExpLiteral(heading)}\\s*:?\\s*$`, "i");
  const items: string[] = [];
  let inSection = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (isMarkdownListSectionBoundary(trimmed)) {
      inSection = headingPattern.test(trimmed) || labelPattern.test(trimmed);
      continue;
    }
    if (!inSection) {
      continue;
    }
    const match = /^\s*(?:[-*+]|\d+\.)\s+(.+)$/.exec(line);
    if (match?.[1]) {
      items.push(match[1].trim());
    }
  }
  return items;
}

function isMarkdownListSectionBoundary(trimmed: string): boolean {
  return /^#{1,6}\s+/.test(trimmed) ||
    /^[A-Za-z][A-Za-z\s]{2,48}:\s*$/.test(trimmed) ||
    /^(changed files?|files changed|modified files?|updated files?|verification|checks?|tests?|inspection notes|inspection concerns|recommended next steps|next steps|branch)$/i.test(trimmed);
}

function escapeRegExpLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface BranchBackedPatchProposal extends SingleAgentEditProposalPayload {
  branchSummaryMarkdown: string;
  branchSummaryText: string;
}

function renderBranchBackedSummary(input: {
  summaryText: string;
  branchName: string;
  sourceIsGitRepository: boolean;
  baselineCommit: string;
  changedFiles: string[];
}): string {
  return [
    "# Branch Worker Summary",
    "",
    input.summaryText.trim() || "Branch-backed worker finished without a final text response.",
    "",
    "## Branch",
    `- ${input.branchName}`,
    `- source: ${input.sourceIsGitRepository ? "git worktree" : "temporary workspace git baseline"}`,
    `- baseline: ${input.baselineCommit}`,
    "",
    "## Changed Files",
    ...(input.changedFiles.length > 0 ? input.changedFiles.map((file) => `- ${file}`) : ["- No branch changes were detected."])
  ].join("\n");
}

export function buildJsonPatchAuthorPrompt(input: {
  run: RunRecord;
  editableFiles: string[];
  fileContents: Array<{ path: string; content: string }>;
  promptProfile: "balanced" | "critic";
  repositoryContext: string;
  repairPromptSection?: string;
}): {
  promptKind: string;
  systemPrompt: string;
  userPrompt: string;
  promptProfile?: "balanced" | "critic" | "force";
  responseRules?: string[];
  fallback?: () => SingleAgentEditProposalPayload | Promise<SingleAgentEditProposalPayload>;
} {
  return {
    promptKind: "coding-implementation",
    promptProfile: input.promptProfile,
    systemPrompt: [
      "You are a patch-authoring coding agent in Aegis.",
      "Your job is to produce concrete repository edits for a small scoped change.",
      "You are not writing to the repository. You are writing a workspace patch proposal that a verifier and coordinator may later apply.",
      "Repository mutation is approval-gated, but producing proposed full-file contents in the edits array is allowed and required when the user asked for a code change.",
      "Do not describe the workspace as read-only when editable file contents are provided.",
      "Return strict JSON with keys: status, summary, rationale, risks, evidence, edits.",
      "status must be patch, already-satisfied, or blocked.",
      "edits must be an array of objects with keys: path, content, replacements, rationale.",
      "Only edit files from the provided editable file list.",
      "When an editable file is listed with empty current content because it does not exist yet, you may create it by returning complete file content.",
      "Use either content or replacements for each edit.",
      "Use content only when you can return the complete target file contents after the change.",
      "For large files or excerpted files, use replacements with exact oldText/newText snippets from the provided content.",
      "If editing src/api/shell-js.ts, remember it is a TypeScript template-string export containing embedded browser JavaScript. Backslashes for embedded regexes and string escapes must be doubled in the TypeScript source, for example write /\\\\r?\\\\n/ rather than /\\r?\\n/.",
      "For embedded UI JavaScript changes, account for the syntax tests that eval the extracted browser JavaScript from those template strings.",
      "Do not return partial file contents in content.",
      "Do not return unified diffs, patch hunks, line-number references, or snippets in content.",
      "Use status already-satisfied only when the current file contents already implement the requested change, and include evidence citing the files and functions/classes that prove it."
    ].join(" "),
    responseRules: [
      "Do not return a plan when a code change is requested.",
      "Do not invent file paths outside the editable file list.",
      "For code-change requests, return at least one edit unless every provided editable file is unrelated to the requested change.",
      "Never leave edits empty merely because repo writes are approval-gated; approval applies after this patch proposal is verified.",
      "Patch proposals must include evidence that cites the exact file contents, selectors, tokens, or behavior the edit changes; empty evidence is not eligible for trusted auto-apply.",
      "Each edit.content must be the entire target file content after the change, not a diff or partial snippet.",
      `The harness chunks repo-write approval bundles automatically, but any one edit.content over ${MAX_REPO_WRITE_FILE_CONTENT_BYTES} bytes is invalid; shrink or replace oversized assets instead of returning them unchanged.`,
      "Each replacement oldText must match the current file exactly once.",
      "If no edit is needed because the requested behavior is already present, set status to already-satisfied and cite concrete evidence."
    ],
    userPrompt: [
      `Goal:\n${input.run.goal}`,
      ...(input.repairPromptSection ? ["", input.repairPromptSection] : []),
      "",
      "Repository context:",
      input.repositoryContext,
      "",
      "Editable Files:",
      input.editableFiles.map((file) => `- ${file}`).join("\n"),
      "",
      "Current File Contents:",
      input.fileContents
        .map((file) => [`File: ${file.path}`, "```", file.content.slice(0, 8000), "```"].join("\n"))
        .join("\n\n")
    ].join("\n"),
    fallback: () => buildFallbackEditProposal(input.run)
  };
}

export function selectSmallCodingCandidateFiles(goal: string, files: string[]): string[] {
  const available = new Set(files);
  const normalized = goal.toLowerCase();
  const explicitlyMentionedFiles = inferMentionedRepoFiles(goal).filter((file) => available.has(file));
  const requestedNewFiles = inferRequestedNewFiles(goal).filter((file) => !available.has(file));
  const implementationFiles = inferImplementationCandidateFiles(goal);
  const scaffoldFiles = inferScaffoldCandidateFiles(goal, files).filter((file) => !available.has(file));
  const explicitTargetFiles = dedupeStrings([...explicitlyMentionedFiles, ...requestedNewFiles]);
  if (explicitTargetFiles.length > 0 && hasFileTargetedRequest(goal)) {
    return explicitTargetFiles.slice(0, 16);
  }
  const candidates: string[] = [];
  if (/\b(ui|dashboard|menu|nav|navigation|panel|chat|shell|agent settings|agents?|models?|default models?)\b/.test(normalized)) {
    candidates.push("src/api/shell-html.ts", "src/api/shell-js.ts", "src/api/shell-css.ts");
  }
  if (/\b(session|sessions|conversation|conversations|title|name|rename|new session|conversation window)\b/.test(normalized)) {
    candidates.push("src/orchestrator/service.ts", "src/api/server.ts", "src/api/shell-js.ts", "src/api/shell-html.ts", "src/shared/contracts.ts", "src/shared/types.ts", "src/db/database.ts");
  }
  if (/\b(approval|approve|permission|policy|auth|token|checkpoint)\b/.test(normalized)) {
    candidates.push("src/orchestrator/service.ts", "src/policy/index.ts", "src/api/server.ts", "src/shared/contracts.ts", "src/shared/types.ts");
  }
  candidates.push("README.md", "package.json", "src/orchestrator/service.ts", "src/api/shell-js.ts", "tests/single-agent-coding.test.ts");
  const preferred = candidates.filter((file) => available.has(file));
  const fallback = files.filter((file) => /^(?:(?:src|test|tests|workflows|docs|lib|app|apps|packages)\/.+|package\.json|README\.md|[^/]+\.(?:html|css|js|ts|tsx|jsx|json|md))$/.test(file));
  return dedupeStrings([...explicitlyMentionedFiles, ...requestedNewFiles, ...implementationFiles, ...scaffoldFiles, ...preferred, ...fallback]).slice(0, 24);
}

export function extractSingleAgentFilesAllowedFromGoal(goal: string, repoPath?: string): string[] {
  const repoRoot = repoPath ? path.resolve(repoPath).replace(/\\/g, "/").replace(/\/+$/, "") : "";
  const allowed = new Set<string>();
  for (const line of goal.replace(/\r\n/g, "\n").split("\n")) {
    const match = /^\s*Files allowed:\s*(.+)$/i.exec(line);
    if (!match) {
      continue;
    }
    for (const rawPart of match[1].split(",")) {
      const normalized = normalizeSingleAgentAllowedPath(rawPart, repoRoot);
      if (normalized) {
        allowed.add(normalized);
      }
    }
  }
  return Array.from(allowed);
}

export function selectSingleAgentAllowedCandidateFiles(allowedFiles: string[], repoFiles: string[]): string[] {
  const normalizedAllowed = dedupeStrings(allowedFiles.map((file) => normalizeRepoPath(file)));
  const matchedExisting = repoFiles.filter((file) =>
    normalizedAllowed.some((allowed) => singleAgentPathMatchesAllowedPattern(file, allowed))
  );
  return dedupeStrings([...normalizedAllowed, ...matchedExisting]).slice(0, 64);
}

function normalizeSingleAgentAllowedPath(value: string, repoRoot: string): string | undefined {
  const normalized = value.trim().replace(/\\/g, "/").replace(/\/+/g, "/");
  if (!normalized || normalized.includes("..")) {
    return undefined;
  }
  if (path.isAbsolute(normalized)) {
    if (!repoRoot || (normalized !== repoRoot && !normalized.startsWith(`${repoRoot}/`))) {
      return undefined;
    }
    return normalizeRepoPath(normalized.slice(repoRoot.length).replace(/^\/+/, ""));
  }
  return normalizeRepoPath(normalized);
}

function singleAgentPathMatchesAllowedPattern(filePath: string, allowedPattern: string): boolean {
  const normalizedPath = normalizeRepoPath(filePath);
  const normalizedPattern = normalizeRepoPath(allowedPattern);
  if (!normalizedPath || !normalizedPattern) {
    return false;
  }
  if (normalizedPath === normalizedPattern) {
    return true;
  }
  if (!normalizedPattern.includes("*")) {
    return false;
  }
  const escaped = normalizedPattern
    .split("**")
    .map((part) => part.split("*").map(escapeRegExp).join("[^/]*"))
    .join(".*");
  return new RegExp(`^${escaped}$`).test(normalizedPath);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasFileTargetedRequest(goal: string): boolean {
  return /\b(file|files|update|edit|modify|change|fix|repair|create|add|write|generate|build|replace|refactor)\b/i.test(goal);
}

function inferRequestedNewFiles(goal: string): string[] {
  const files = new Set<string>();
  const normalized = goal.replace(/\r\n/g, "\n");
  const filePattern = /(?:create|add|write|generate|build)\s+(?:an?\s+)?(?:new\s+)?[`"']?([A-Za-z0-9._/-]+\.(?:html|css|js|ts|tsx|jsx|json|md|txt|svg))[`"']?/gi;
  for (const match of normalized.matchAll(filePattern)) {
    const file = sanitizeRequestedRepoPath(match[1]);
    if (file) {
      files.add(file);
    }
  }
  if (/\bindex\.html\b/i.test(normalized) && /\b(create|add|write|generate|build)\b/i.test(normalized)) {
    files.add("index.html");
  }
  return Array.from(files);
}

function inferImplementationCandidateFiles(goal: string): string[] {
  if (!singleAgentImplementationRequiresNonDocumentationEdit(goal)) {
    return [];
  }

  const normalized = goal.toLowerCase();
  const candidates: string[] = [];
  if (/\b(ios|iphone|xcode|swift|swiftui)\b/.test(normalized)) {
    candidates.push(
      "apps/ios/Phigure/PhigureApp.swift",
      "apps/ios/Phigure/App/AppState.swift",
      "apps/ios/Phigure/Models/OnboardingModels.swift",
      "apps/ios/Phigure/Views/LaunchView.swift",
      "apps/ios/Phigure/Views/OnboardingView.swift",
      "apps/ios/Phigure/Services/FirebaseProfileStore.swift",
      "apps/ios/Phigure/Services/AIResponseService.swift",
      "apps/ios/Phigure/Config/Firebase.sample.plist",
      "apps/ios/README.md"
    );
  }
  if (/\b(firebase|backend|real data|persistence|data model|shared components?)\b/.test(normalized)) {
    candidates.push(
      "packages/backend-contracts/README.md",
      "packages/backend-contracts/schemas/user-profile.json",
      "packages/ai-contracts/README.md",
      "packages/ai-contracts/prompts/onboarding-system.md"
    );
  }
  return candidates;
}

function inferScaffoldCandidateFiles(goal: string, files: string[]): string[] {
  if (files.length > 0) {
    return [];
  }
  const normalized = goal.toLowerCase();
  if (!/\b(scaffold|skeleton|initialize|initialise|monorepo|structure|directories)\b/.test(normalized)) {
    return [];
  }

  const candidates = ["README.md"];
  if (/\bios\b|swiftui|swift\b/.test(normalized)) {
    candidates.push(
      "apps/ios/README.md",
      "apps/ios/Phigure/PhigureApp.swift",
      "apps/ios/Phigure/App/AppState.swift",
      "apps/ios/Phigure/Models/OnboardingModels.swift",
      "apps/ios/Phigure/Views/LaunchView.swift",
      "apps/ios/Phigure/Views/OnboardingView.swift",
      "apps/ios/Phigure/Services/FirebaseProfileStore.swift",
      "apps/ios/Phigure/Services/AIResponseService.swift",
      "apps/ios/Phigure/App/.gitkeep",
      "apps/ios/Phigure/Views/.gitkeep",
      "apps/ios/Phigure/Resources/Assets.xcassets/.gitkeep"
    );
  }
  if (/\bandroid\b|kotlin|compose\b/.test(normalized)) {
    candidates.push("apps/android/README.md", "apps/android/app/src/main/kotlin/com/phigure/.gitkeep", "apps/android/app/src/main/res/.gitkeep");
  }
  if (/\bbackend|contract|api\b/.test(normalized)) {
    candidates.push("packages/backend-contracts/README.md", "packages/backend-contracts/schemas/.gitkeep");
  }
  if (/\bprompt|model-call|ai\b/.test(normalized)) {
    candidates.push("packages/ai-contracts/README.md", "packages/ai-contracts/prompts/.gitkeep");
  }
  if (/\basset|audio|static|generated\b/.test(normalized)) {
    candidates.push("shared/assets/README.md", "shared/assets/audio/.gitkeep", "shared/assets/generated/.gitkeep");
  }
  return candidates;
}

function buildFallbackEditProposal(run: RunRecord): SingleAgentEditProposalPayload {
  return {
    status: "blocked",
    summary: "No concrete repo edits were generated in deterministic single-agent mode.",
    rationale: ["A model-backed patch author is required to prepare concrete file edits."],
    risks: [`No repository mutation should be applied for ${run.goal} without a concrete patch bundle.`],
    evidence: [],
    edits: []
  };
}

function singleAgentImplementationRequiresNonDocumentationEdit(goal: string): boolean {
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

function normalizeRepoPath(filePath: string): string {
  return filePath.replace(/\\/g, "/").replace(/^\/+/, "").replace(/\/+/g, "/");
}

function inferMentionedRepoFiles(goal: string): string[] {
  const files = new Set<string>();
  const normalized = goal.replace(/\r\n/g, "\n");
  const mentionPattern = /(?:^|[\s`"'])((?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.(?:html|css|js|ts|tsx|jsx|json|md|txt|svg|swift|kt|java|py|rb|go|rs|pbxproj|plist))(?:$|[\s`"',:;).])/g;
  for (const match of normalized.matchAll(mentionPattern)) {
    const file = sanitizeRequestedRepoPath(match[1]);
    if (file) {
      files.add(file);
    }
  }
  return Array.from(files);
}

function sanitizeRequestedRepoPath(value: string): string | undefined {
  const normalized = value.trim().replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\.\/+/, "");
  if (!normalized || normalized.startsWith("/") || normalized.includes("..") || normalized.endsWith("/")) {
    return undefined;
  }
  return normalized;
}

function dedupeStrings(values: string[]): string[] {
  return Array.from(new Set(values.filter((value) => value.trim().length > 0)));
}
