import fs from "node:fs/promises";
import path from "node:path";

import { SandboxRunResult } from "../sandbox-runner";
import { SourceManifest, SourceQuarantineInspection } from "../source-intake";

export type QualityPreflightStatus = "pass" | "warn" | "fail" | "not-applicable";

export interface QualityPreflightSignal {
  id: string;
  label: string;
  status: QualityPreflightStatus;
  evidence: string[];
  note?: string;
}

export interface QualityPreflightDimension {
  id: "documentation" | "tests" | "lint-types" | "ci" | "code-smells" | "package-structure" | "sandbox";
  label: string;
  score: number;
  status: QualityPreflightStatus;
  signals: QualityPreflightSignal[];
}

export interface QualityPreflightSummary {
  schemaVersion: "quality.preflight-summary.v1";
  status: "passed" | "warning" | "failed";
  generatedAt: string;
  sourceRoot: string;
  source: {
    fileCount: number;
    totalBytes: number;
    languages: SourceManifest["languages"];
    packageManifests: SourceManifest["packageManifests"];
    candidateRoots: SourceManifest["candidateRoots"];
    candidateBuildCommands: SourceManifest["candidateBuildCommands"];
    binaryFileCount: number;
    nestedArchiveCount: number;
  };
  dimensions: QualityPreflightDimension[];
  warnings: string[];
  blockers: string[];
  reusableArtifacts: string[];
}

export interface BuildQualityPreflightSummaryInput {
  manifest: SourceManifest;
  quarantine?: SourceQuarantineInspection;
  sandbox?: SandboxRunResult;
  generatedAt?: string;
}

interface SourceFileInventory {
  paths: string[];
  packageJsonScripts: Array<{ path: string; scripts: Record<string, string> }>;
  todoMarkers: Array<{ path: string; count: number }>;
}

export async function buildQualityPreflightSummary(
  input: BuildQualityPreflightSummaryInput
): Promise<QualityPreflightSummary> {
  const inventory = await inventorySourceFiles(input.manifest.rootPath);
  const dimensions = [
    documentationDimension(inventory),
    testDimension(input.manifest, inventory, input.sandbox),
    lintTypeDimension(inventory, input.sandbox),
    ciDimension(inventory),
    codeSmellDimension(input.manifest, inventory, input.quarantine),
    packageStructureDimension(input.manifest, inventory),
    sandboxDimension(input.sandbox)
  ];
  const warnings = dimensions.flatMap((dimension) => dimension.signals
    .filter((signal) => signal.status === "warn")
    .map((signal) => `${dimension.label}: ${signal.label}${signal.note ? ` - ${signal.note}` : ""}`));
  const blockers = dimensions.flatMap((dimension) => dimension.signals
    .filter((signal) => signal.status === "fail")
    .map((signal) => `${dimension.label}: ${signal.label}${signal.note ? ` - ${signal.note}` : ""}`));

  return {
    schemaVersion: "quality.preflight-summary.v1",
    status: blockers.length > 0 ? "failed" : warnings.length > 0 ? "warning" : "passed",
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    sourceRoot: input.manifest.rootPath,
    source: {
      fileCount: input.manifest.fileCount,
      totalBytes: input.manifest.totalBytes,
      languages: input.manifest.languages,
      packageManifests: input.manifest.packageManifests,
      candidateRoots: input.manifest.candidateRoots,
      candidateBuildCommands: input.manifest.candidateBuildCommands,
      binaryFileCount: input.manifest.binaryFiles.length,
      nestedArchiveCount: input.manifest.nestedArchives.length
    },
    dimensions,
    warnings,
    blockers,
    reusableArtifacts: [
      "source/source-manifest.json",
      "source/quarantine-report.json",
      "quality/preflight-summary.json",
      "quality/preflight-summary.md",
      "sandbox/sandbox-summary.json"
    ]
  };
}

export function renderQualityPreflightMarkdown(summary: QualityPreflightSummary): string {
  const lines = [
    "# Quality Preflight Summary",
    "",
    `Status: ${summary.status}`,
    `Source files: ${summary.source.fileCount}`,
    `Package manifests: ${summary.source.packageManifests.length}`,
    ""
  ];
  for (const dimension of summary.dimensions) {
    lines.push(`## ${dimension.label}`, "", `Score: ${dimension.score}`, `Status: ${dimension.status}`, "");
    for (const signal of dimension.signals) {
      const evidence = signal.evidence.length > 0 ? ` Evidence: ${signal.evidence.join(", ")}.` : "";
      const note = signal.note ? ` ${signal.note}` : "";
      lines.push(`- ${signal.status}: ${signal.label}.${note}${evidence}`);
    }
    lines.push("");
  }
  if (summary.blockers.length > 0) {
    lines.push("## Blockers", "", ...summary.blockers.map((blocker) => `- ${blocker}`), "");
  }
  if (summary.warnings.length > 0) {
    lines.push("## Warnings", "", ...summary.warnings.map((warning) => `- ${warning}`), "");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

export async function writeQualityPreflightArtifacts(input: {
  summary: QualityPreflightSummary;
  outputDir: string;
  summaryPath?: string;
  markdownPath?: string;
}): Promise<{ summaryPath: string; markdownPath: string }> {
  const summaryPath = input.summaryPath ?? path.join(input.outputDir, "quality", "preflight-summary.json");
  const markdownPath = input.markdownPath ?? path.join(input.outputDir, "quality", "preflight-summary.md");
  await fs.mkdir(path.dirname(summaryPath), { recursive: true });
  await fs.mkdir(path.dirname(markdownPath), { recursive: true });
  await fs.writeFile(summaryPath, `${JSON.stringify(input.summary, null, 2)}\n`, "utf8");
  await fs.writeFile(markdownPath, renderQualityPreflightMarkdown(input.summary), "utf8");
  return { summaryPath, markdownPath };
}

async function inventorySourceFiles(rootPath: string): Promise<SourceFileInventory> {
  const paths: string[] = [];
  const packageJsonScripts: SourceFileInventory["packageJsonScripts"] = [];
  const todoMarkers: SourceFileInventory["todoMarkers"] = [];
  async function walk(currentPath: string): Promise<void> {
    const entries = await fs.readdir(currentPath, { withFileTypes: true });
    for (const entry of entries) {
      if ([".git", "node_modules", ".next", "dist", "build", "coverage"].includes(entry.name)) {
        continue;
      }
      const fullPath = path.join(currentPath, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
        continue;
      }
      if (!entry.isFile()) {
        continue;
      }
      const relativePath = path.relative(rootPath, fullPath).split(path.sep).join("/");
      paths.push(relativePath);
      if (isTextScanCandidate(relativePath)) {
        const markerCount = await countTodoMarkers(fullPath);
        if (markerCount > 0) {
          todoMarkers.push({ path: relativePath, count: markerCount });
        }
      }
      if (path.basename(relativePath) === "package.json") {
        const scripts = await readPackageScripts(fullPath);
        packageJsonScripts.push({ path: relativePath, scripts });
      }
    }
  }
  await walk(rootPath);
  return {
    paths: paths.sort(),
    packageJsonScripts: packageJsonScripts.sort((left, right) => left.path.localeCompare(right.path)),
    todoMarkers: todoMarkers.sort((left, right) => left.path.localeCompare(right.path))
  };
}

async function readPackageScripts(packageJsonPath: string): Promise<Record<string, string>> {
  try {
    const parsed = JSON.parse(await fs.readFile(packageJsonPath, "utf8")) as { scripts?: Record<string, unknown> };
    return Object.fromEntries(
      Object.entries(parsed.scripts ?? {}).filter((entry): entry is [string, string] => typeof entry[1] === "string")
    );
  } catch {
    return {};
  }
}

function documentationDimension(inventory: SourceFileInventory): QualityPreflightDimension {
  const readmes = inventory.paths.filter((filePath) => /^readme(\.|$)/i.test(path.basename(filePath)));
  const docs = inventory.paths.filter((filePath) => filePath.startsWith("docs/"));
  const architecture = inventory.paths.filter((filePath) => /(^|\/)(architecture|adr|design|overview)\.(md|txt)$/i.test(filePath));
  const envExamples = inventory.paths.filter((filePath) => /(^|\/)\.env\.example$|(^|\/)env\.example$|example\.env$/i.test(filePath));
  const signals: QualityPreflightSignal[] = [
    signal("docs.readme", "README present", readmes.length > 0 ? "pass" : "warn", readmes, "A README helps reviewers and operators bootstrap quickly."),
    signal("docs.docs-dir", "Documentation directory", docs.length > 0 ? "pass" : "warn", docs.slice(0, 8), "A docs directory or equivalent improves handoff quality."),
    signal("docs.architecture", "Architecture notes", architecture.length > 0 ? "pass" : "warn", architecture.slice(0, 8), "Architecture or design notes reduce diligence ambiguity."),
    signal("docs.env-example", "Environment example", envExamples.length > 0 ? "pass" : "warn", envExamples, "Example environment files make setup and secret requirements explicit.")
  ];
  return dimension("documentation", "Documentation Posture", signals);
}

function testDimension(
  manifest: SourceManifest,
  inventory: SourceFileInventory,
  sandbox?: SandboxRunResult
): QualityPreflightDimension {
  const testFiles = inventory.paths.filter((filePath) => /(^|\/)(__tests__|tests?|spec)\//i.test(filePath) || /\.(test|spec)\.[a-z0-9]+$/i.test(filePath));
  const testScripts = packageScriptsMatching(inventory, /(^|:)(test|test:unit|test:ci)$/i);
  const coverageConfig = inventory.paths.filter((filePath) => /(coverage|nyc|vitest|jest|c8|pytest)\.(config\.)?[a-z0-9]+$|\.coveragerc/i.test(filePath));
  const sandboxRanTests = sandbox?.commands.some((command) => /\b(test|pytest|vitest|jest|node --test)\b/i.test(command)) ?? false;
  const sandboxStatus = sandboxRanTests ? sandbox?.status : undefined;
  const candidateTestCommands = manifest.candidateBuildCommands.filter((command) => /\b(test|pytest)\b/i.test(command.command));
  const signals: QualityPreflightSignal[] = [
    signal("tests.files", "Test files present", testFiles.length > 0 ? "pass" : "warn", testFiles.slice(0, 12), "No obvious test files were found."),
    signal("tests.scripts", "Test command configured", testScripts.length > 0 || candidateTestCommands.length > 0 ? "pass" : "warn", [...testScripts, ...candidateTestCommands.map((command) => `${command.cwd}: ${command.command}`)], "No package test command was detected."),
    signal("tests.coverage", "Coverage configuration", coverageConfig.length > 0 ? "pass" : "warn", coverageConfig.slice(0, 8), "Coverage tooling was not obvious from static files."),
    signal("tests.sandbox", "Sandbox test command result", sandboxStatus === "completed" ? "pass" : sandboxStatus === "failed" ? "fail" : "not-applicable", sandbox ? [sandbox.resultPath] : [], sandboxRanTests ? `Sandbox status was ${sandbox?.status}.` : "No sandbox test command evidence was provided.")
  ];
  return dimension("tests", "Test Posture", signals);
}

function lintTypeDimension(inventory: SourceFileInventory, sandbox?: SandboxRunResult): QualityPreflightDimension {
  const lintScripts = packageScriptsMatching(inventory, /lint/i);
  const typeScripts = packageScriptsMatching(inventory, /typecheck|type-check|tsc/i);
  const lintConfigs = inventory.paths.filter((filePath) => /(eslint|biome|ruff|flake8|prettier|stylelint)(\.config)?\.[a-z0-9]+$|\.eslintrc|\.prettierrc|pyproject\.toml$/i.test(filePath));
  const typeConfigs = inventory.paths.filter((filePath) => /(^|\/)(tsconfig|mypy|pyright|jsconfig)(\..*)?\.json$|pyrightconfig\.json$/i.test(filePath));
  const sandboxRanLint = sandbox?.commands.some((command) => /\b(lint|typecheck|type-check|tsc|mypy|pyright|ruff)\b/i.test(command)) ?? false;
  const signals: QualityPreflightSignal[] = [
    signal("lint.scripts", "Lint command configured", lintScripts.length > 0 ? "pass" : "warn", lintScripts, "No lint command was detected."),
    signal("types.scripts", "Type/check command configured", typeScripts.length > 0 ? "pass" : "warn", typeScripts, "No type-check command was detected."),
    signal("lint.config", "Lint/format configuration", lintConfigs.length > 0 ? "pass" : "warn", lintConfigs.slice(0, 12), "No lint or formatter configuration was detected."),
    signal("types.config", "Type configuration", typeConfigs.length > 0 ? "pass" : "warn", typeConfigs.slice(0, 12), "No type configuration was detected."),
    signal("lint.sandbox", "Sandbox lint/type result", sandboxRanLint && sandbox?.status === "completed" ? "pass" : sandboxRanLint && sandbox?.status === "failed" ? "fail" : "not-applicable", sandbox ? [sandbox.resultPath] : [], sandboxRanLint ? `Sandbox status was ${sandbox?.status}.` : "No sandbox lint/type command evidence was provided.")
  ];
  return dimension("lint-types", "Lint And Type Posture", signals);
}

function ciDimension(inventory: SourceFileInventory): QualityPreflightDimension {
  const ciFiles = inventory.paths.filter((filePath) => /^\.github\/workflows\/.+\.ya?ml$/i.test(filePath) || /^\.gitlab-ci\.ya?ml$/i.test(filePath) || /^bitbucket-pipelines\.ya?ml$/i.test(filePath) || /^circle\.yml$/i.test(filePath));
  const signals = [
    signal("ci.config", "CI configuration", ciFiles.length > 0 ? "pass" : "warn", ciFiles.slice(0, 12), "No CI configuration was detected.")
  ];
  return dimension("ci", "CI Posture", signals);
}

function codeSmellDimension(
  manifest: SourceManifest,
  inventory: SourceFileInventory,
  quarantine?: SourceQuarantineInspection
): QualityPreflightDimension {
  const largeLanguageFiles = manifest.languages.filter((language) => language.bytes > 250_000);
  const todoCandidates = inventory.paths.filter((filePath) => /\.(ts|tsx|js|jsx|mjs|cjs|py|rb|go|rs|java|cs|php|css|html|md)$/i.test(filePath));
  const todoCount = inventory.todoMarkers.reduce((total, marker) => total + marker.count, 0);
  const generatedOrVendorFiles = inventory.paths.filter((filePath) => /(^|\/)(generated|vendor|third_party|dist|build)\//i.test(filePath));
  const binaryRatio = manifest.fileCount === 0 ? 0 : manifest.binaryFiles.length / manifest.fileCount;
  const generatedVendorRatio = manifest.fileCount === 0 ? 0 : generatedOrVendorFiles.length / manifest.fileCount;
  const nestedArchiveStatus = (quarantine?.nestedArchives.length ?? manifest.nestedArchives.length) > 0 ? "warn" : "pass";
  const signals = [
    signal("smells.todo-density", "TODO/FIXME/HACK density", todoCount > 20 ? "warn" : "pass", inventory.todoMarkers.slice(0, 12).map((marker) => `${marker.path}: ${marker.count}`), `${todoCount} markers found across ${todoCandidates.length} scanned text files.`),
    signal("smells.large-language-buckets", "Large language buckets", largeLanguageFiles.length === 0 ? "pass" : "warn", largeLanguageFiles.map((language) => `${language.language}: ${language.bytes} bytes`), "Large buckets can hide generated code or complexity hot spots."),
    signal("smells.generated-vendor-ratio", "Generated/vendor ratio", generatedVendorRatio <= 0.2 ? "pass" : "warn", generatedOrVendorFiles.slice(0, 12), `${Math.round(generatedVendorRatio * 100)}% of files were under generated or vendor paths.`),
    signal("smells.binary-ratio", "Binary-heavy package", binaryRatio <= 0.1 ? "pass" : "warn", manifest.binaryFiles.slice(0, 12), `${Math.round(binaryRatio * 100)}% of files were binary.`),
    signal("smells.nested-archives", "Nested archives", nestedArchiveStatus, (quarantine?.nestedArchives ?? manifest.nestedArchives).slice(0, 12), "Nested archives should be inspected before downstream workflows trust source."),
    signal("smells.quarantine", "Quarantine result", quarantine?.status === "failed" ? "fail" : quarantine?.status === "passed" ? "pass" : "not-applicable", quarantine ? [quarantine.archivePath] : [], quarantine?.findings.join("; ") || "No quarantine inspection artifact was provided.")
  ];
  return dimension("code-smells", "Code Smell Signals", signals);
}

function isTextScanCandidate(filePath: string): boolean {
  return /\.(ts|tsx|js|jsx|mjs|cjs|py|rb|go|rs|java|cs|php|css|html|md|txt|json|yaml|yml|toml)$/i.test(filePath);
}

async function countTodoMarkers(filePath: string): Promise<number> {
  const stats = await fs.stat(filePath);
  if (stats.size > 256 * 1024) {
    return 0;
  }
  const content = await fs.readFile(filePath, "utf8").catch(() => "");
  return content.match(/\b(TODO|FIXME|HACK)\b/gi)?.length ?? 0;
}

function packageStructureDimension(manifest: SourceManifest, inventory: SourceFileInventory): QualityPreflightDimension {
  const lockfiles = inventory.paths.filter((filePath) => /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb|poetry\.lock|uv\.lock|Cargo\.lock|Gemfile\.lock|go\.sum)$/i.test(filePath));
  const workspaceFiles = inventory.paths.filter((filePath) => /(^|\/)(pnpm-workspace\.yaml|turbo\.json|nx\.json|lerna\.json|rush\.json)$/i.test(filePath));
  const packageManifestPaths = manifest.packageManifests.map((entry) => entry.path);
  const candidateRootPaths = manifest.candidateRoots.map((entry) => entry.path);
  const signals = [
    signal("package.manifests", "Package manifest detected", packageManifestPaths.length > 0 ? "pass" : "warn", packageManifestPaths, packageManifestPaths.length > 0 ? `Found package manifest${packageManifestPaths.length === 1 ? "" : "s"}: ${packageManifestPaths.join(", ")}.` : "No package manifest was detected."),
    signal("package.roots", "Candidate roots detected", candidateRootPaths.length > 0 ? "pass" : "warn", candidateRootPaths, candidateRootPaths.length > 0 ? `Found candidate project root${candidateRootPaths.length === 1 ? "" : "s"}: ${candidateRootPaths.join(", ")}.` : "No candidate project root was detected."),
    signal("package.lockfiles", "Lockfile present", lockfiles.length > 0 ? "pass" : "warn", lockfiles, lockfiles.length > 0 ? `Found dependency lockfile${lockfiles.length === 1 ? "" : "s"}: ${lockfiles.join(", ")}.` : "No dependency lockfile was detected."),
    signal("package.workspaces", "Workspace metadata", workspaceFiles.length > 0 ? "pass" : "not-applicable", workspaceFiles, "No monorepo workspace metadata was detected.")
  ];
  return dimension("package-structure", "Package And Structure Signals", signals);
}

function sandboxDimension(sandbox?: SandboxRunResult): QualityPreflightDimension {
  const signals = [
    signal("sandbox.provided", "Sandbox evidence provided", sandbox ? "pass" : "not-applicable", sandbox ? [sandbox.summaryPath, sandbox.resultPath, sandbox.logPath] : [], "Sandbox evidence is optional for static-only preflight."),
    signal("sandbox.status", "Sandbox command status", sandbox?.status === "completed" ? "pass" : sandbox?.status === "failed" ? "fail" : "not-applicable", sandbox ? [sandbox.summaryPath] : [], sandbox ? `Sandbox exit code: ${sandbox.exitCode ?? "unknown"}.` : "No sandbox result was provided."),
    sandboxNetworkSignal(sandbox),
    signal("sandbox.non-root", "Sandbox non-root user", sandbox?.resourceLimits.runAsNonRoot ? "pass" : sandbox ? "warn" : "not-applicable", sandbox ? [sandbox.summaryPath] : [], sandbox?.resourceLimits.runAsNonRoot ? `Container user: ${sandbox.resourceLimits.runAsUser}.` : "The sandbox result did not confirm non-root execution."),
    signal("sandbox.artifacts", "Declared artifacts collected", !sandbox ? "not-applicable" : sandbox.collectedArtifacts.length > 0 ? "pass" : "warn", sandbox?.collectedArtifacts ?? [], "No declared sandbox artifacts were collected.")
  ];
  return dimension("sandbox", "Sandbox Evidence", signals);
}

function sandboxNetworkSignal(sandbox?: SandboxRunResult): QualityPreflightSignal {
  if (!sandbox) {
    return signal("sandbox.network", "Sandbox network policy", "not-applicable", [], "No sandbox network policy was provided.");
  }
  const phases = sandbox.phases ?? [];
  const networkedNonDependencyPhases = phases.filter((phase) =>
    phase.effectiveDockerNetwork === "bridge" && phase.id !== "dependency-prep"
  );
  if (networkedNonDependencyPhases.length > 0) {
    return signal(
      "sandbox.network",
      "Sandbox network policy",
      "fail",
      [sandbox.summaryPath],
      `Network was enabled outside dependency preparation: ${networkedNonDependencyPhases.map((phase) => phase.id).join(", ")}.`
    );
  }
  if (phases.some((phase) => phase.id === "dependency-prep" && phase.effectiveDockerNetwork === "bridge")) {
    return signal(
      "sandbox.network",
      "Sandbox network policy",
      "pass",
      [sandbox.summaryPath],
      "Network was limited to dependency preparation; build, verification, and artifact collection phases were no-network."
    );
  }
  return signal(
    "sandbox.network",
    "Sandbox network policy",
    sandbox.networkPolicy.effectiveDockerNetwork === "none" ? "pass" : "warn",
    [sandbox.summaryPath],
    `Effective Docker network: ${sandbox.networkPolicy.effectiveDockerNetwork}.`
  );
}

function packageScriptsMatching(inventory: SourceFileInventory, pattern: RegExp): string[] {
  return inventory.packageJsonScripts.flatMap((entry) => Object.entries(entry.scripts)
    .filter(([name, command]) => pattern.test(name) || pattern.test(command))
    .map(([name, command]) => `${entry.path}#${name}: ${command}`));
}

function dimension(
  id: QualityPreflightDimension["id"],
  label: string,
  signals: QualityPreflightSignal[]
): QualityPreflightDimension {
  const scoredSignals = signals.filter((entry) => entry.status !== "not-applicable");
  const score = scoredSignals.length === 0
    ? 0
    : Math.round(scoredSignals.reduce((total, entry) => total + scoreForStatus(entry.status), 0) / scoredSignals.length);
  return {
    id,
    label,
    score,
    status: statusFromScore(score, signals),
    signals
  };
}

function signal(
  id: string,
  label: string,
  status: QualityPreflightStatus,
  evidence: string[],
  note?: string
): QualityPreflightSignal {
  return { id, label, status, evidence, note };
}

function scoreForStatus(status: QualityPreflightStatus): number {
  switch (status) {
    case "pass":
      return 100;
    case "warn":
      return 55;
    case "fail":
      return 0;
    case "not-applicable":
      return 0;
  }
}

function statusFromScore(score: number, signals: QualityPreflightSignal[]): QualityPreflightStatus {
  if (signals.some((entry) => entry.status === "fail")) {
    return "fail";
  }
  if (score >= 80) {
    return "pass";
  }
  if (score > 0) {
    return "warn";
  }
  return "not-applicable";
}
