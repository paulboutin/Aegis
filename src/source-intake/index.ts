import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import zlib from "node:zlib";

const execFileAsync = promisify(execFile);

export interface SourceQuarantinePolicy {
  maxFiles?: number;
  maxTotalBytes?: number;
  maxPathDepth?: number;
  allowNestedArchives?: boolean;
  maxCompressionRatio?: number;
}

export interface SourceContentTypeSummary {
  mimeType: string;
  fileCount: number;
  bytes: number;
}

export interface SourceArchiveEntry {
  path: string;
  kind: "file" | "directory" | "symlink";
  compressedBytes: number;
  uncompressedBytes: number;
  compressionMethod: number;
  expansionRatio: number;
  executable: boolean;
  mimeType: string;
  nestedArchive: boolean;
  binary: boolean;
}

export interface SourceQuarantineInspection {
  schemaVersion: "source.quarantine-inspection.v1";
  status: "passed" | "failed";
  archivePath: string;
  entryCount: number;
  totalUncompressedBytes: number;
  findings: string[];
  entries: SourceArchiveEntry[];
  nestedArchives: string[];
  binaryFiles: string[];
  executableFiles: string[];
  contentTypes: SourceContentTypeSummary[];
  maxExpansionRatio: number;
}

export type SourceMalwareScanStatus = "clean" | "infected" | "failed" | "skipped";

export interface SourceMalwareScanFinding {
  path: string;
  signature: string;
  severity: "medium" | "high" | "critical";
}

export interface SourceMalwareScanResult {
  schemaVersion: "source.malware-scan.v1";
  scanner: string;
  status: SourceMalwareScanStatus;
  scannedPath: string;
  exitCode?: number | null;
  findings: SourceMalwareScanFinding[];
  rawOutput?: string;
  error?: string;
}

export interface SourceMalwareScannerCommand {
  scannerName: string;
  command: string[];
  timeoutMs?: number;
  infectedExitCodes?: number[];
}

export interface SourceSecretScanFinding {
  path: string;
  line: number;
  ruleId: string;
  excerpt: string;
  severity: "high" | "critical";
}

export interface SourceSecretScanResult {
  schemaVersion: "source.secret-scan.v1";
  status: "passed" | "failed";
  scannedFileCount: number;
  findingCount: number;
  findings: SourceSecretScanFinding[];
}

export interface SourceQuarantineReport {
  schemaVersion: "source.quarantine-report.v1";
  status: "passed" | "warning" | "failed";
  sourceKind: SourceAcquisitionResult["kind"] | CloudSourceProvider | "unknown";
  rootPath?: string;
  archivePath?: string;
  fileCount: number;
  totalBytes: number;
  entryCount?: number;
  totalUncompressedBytes?: number;
  findings: string[];
  nestedArchives: string[];
  binaryFiles: string[];
  executableFiles: string[];
  contentTypes: SourceContentTypeSummary[];
  maxExpansionRatio: number;
  binaryRisk: {
    severity: "none" | "low" | "medium" | "high";
    binaryFileRatio: number;
    binaryFileCount: number;
    totalFileCount: number;
    rationale: string;
  };
  malwareScan?: SourceMalwareScanResult;
  secretScan?: SourceSecretScanResult;
  riskSummary: {
    nestedArchiveCount: number;
    binaryFileCount: number;
    executableFileCount: number;
    binaryRiskSeverity: "none" | "low" | "medium" | "high";
    findingCount: number;
    malwareFindingCount: number;
    secretFindingCount: number;
    maxExpansionRatio: number;
  };
}

export interface SourceManifest {
  schemaVersion: "source.manifest.v1";
  rootPath: string;
  fileCount: number;
  totalBytes: number;
  languages: Array<{ language: string; fileCount: number; bytes: number }>;
  packageManifests: Array<{ path: string; kind: string }>;
  candidateRoots: Array<{ path: string; reason: string }>;
  candidateBuildCommands: Array<{ command: string; cwd: string; reason: string }>;
  buildPlan: {
    status: "ready" | "blocked";
    findings: string[];
  };
  binaryFiles: string[];
  nestedArchives: string[];
  executableFiles: string[];
  contentTypes: SourceContentTypeSummary[];
}

export interface SourceAcquisitionResult {
  kind: "local-zip" | "git";
  rootPath: string;
  manifest: SourceManifest;
  inspection?: SourceQuarantineInspection;
}

export type CloudSourceProvider = "gitlab" | "bitbucket" | "dropbox" | "google-drive";

export interface CloudSourceRequest {
  provider: CloudSourceProvider;
  sourceUri: string;
  destinationDir: string;
  privateAccess?: boolean;
  credentialRef?: string;
  maxDownloadBytes?: number;
  maxAttempts?: number;
}

export interface CloudSourceReceipt {
  schemaVersion: "source.cloud-receipt.v1";
  provider: CloudSourceProvider;
  sourceUri: string;
  status: "acquired" | "blocked" | "failed";
  attempts: number;
  rootPath?: string;
  manifestPath: "source/source-manifest.json";
  manifest?: SourceManifest;
  credentialRef?: string;
  error?: {
    code: string;
    message: string;
    retryable?: boolean;
  };
}

export interface CloudSourceAcquisitionRuntime {
  estimateSize?: (request: CloudSourceRequest) => Promise<number | undefined>;
  acquire: (request: CloudSourceRequest) => Promise<{ rootPath: string }>;
}

interface ParsedZipEntry extends SourceArchiveEntry {
  localHeaderOffset: number;
}

const defaultPolicy: Required<SourceQuarantinePolicy> = {
  maxFiles: 5000,
  maxTotalBytes: 250 * 1024 * 1024,
  maxPathDepth: 24,
  allowNestedArchives: false,
  maxCompressionRatio: 100
};

const SOURCE_SECRET_RULES: Array<{
  id: string;
  pattern: RegExp;
  severity: SourceSecretScanFinding["severity"];
}> = [
  { id: "private-key", pattern: /BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY/, severity: "critical" },
  { id: "github-token", pattern: /gh[pousr]_[A-Za-z0-9_]{20,}/, severity: "critical" },
  { id: "aws-access-key", pattern: /AKIA[0-9A-Z]{16}/, severity: "critical" },
  { id: "generic-secret-assignment", pattern: /\b(?:api[_-]?key|secret|token|password)\b\s*[:=]\s*['"][^'"]{12,}['"]/i, severity: "high" }
];

export async function inspectZipArchive(
  archivePath: string,
  policy: SourceQuarantinePolicy = {}
): Promise<SourceQuarantineInspection> {
  const resolvedPolicy = { ...defaultPolicy, ...policy };
  const archive = await fs.readFile(archivePath);
  const entries = parseZipCentralDirectory(archive);
  const findings: string[] = [];
  const totalUncompressedBytes = entries.reduce((total, entry) => total + entry.uncompressedBytes, 0);

  if (entries.filter((entry) => entry.kind !== "directory").length > resolvedPolicy.maxFiles) {
    findings.push(`Archive exceeds max file count ${resolvedPolicy.maxFiles}.`);
  }
  if (totalUncompressedBytes > resolvedPolicy.maxTotalBytes) {
    findings.push(`Archive exceeds max uncompressed bytes ${resolvedPolicy.maxTotalBytes}.`);
  }

  for (const entry of entries) {
    const safetyFinding = validateArchiveEntryPath(entry.path, resolvedPolicy.maxPathDepth);
    if (safetyFinding) {
      findings.push(safetyFinding);
    }
    if (entry.kind === "symlink") {
      findings.push(`Archive contains unsafe symlink: ${entry.path}.`);
    }
    if (entry.nestedArchive && !resolvedPolicy.allowNestedArchives) {
      findings.push(`Archive contains nested archive: ${entry.path}.`);
    }
    if (entry.executable) {
      findings.push(`Archive contains executable file: ${entry.path}.`);
    }
    if (entry.uncompressedBytes >= 1024 * 1024 && entry.expansionRatio > resolvedPolicy.maxCompressionRatio) {
      findings.push(`Archive entry exceeds max compression ratio ${resolvedPolicy.maxCompressionRatio}: ${entry.path}.`);
    }
    if (![0, 8].includes(entry.compressionMethod)) {
      findings.push(`Archive entry uses unsupported compression method ${entry.compressionMethod}: ${entry.path}.`);
    }
  }

  return {
    schemaVersion: "source.quarantine-inspection.v1",
    status: findings.length === 0 ? "passed" : "failed",
    archivePath,
    entryCount: entries.length,
    totalUncompressedBytes,
    findings,
    entries: entries.map(({ localHeaderOffset: _localHeaderOffset, ...entry }) => entry),
    nestedArchives: entries.filter((entry) => entry.nestedArchive).map((entry) => entry.path),
    binaryFiles: entries.filter((entry) => entry.binary).map((entry) => entry.path),
    executableFiles: entries.filter((entry) => entry.executable).map((entry) => entry.path),
    contentTypes: summarizeContentTypes(entries.map((entry) => ({
      mimeType: entry.mimeType,
      bytes: entry.uncompressedBytes
    }))),
    maxExpansionRatio: maxExpansionRatio(entries)
  };
}

export async function acquireLocalZipSource(input: {
  archivePath: string;
  destinationDir: string;
  policy?: SourceQuarantinePolicy;
}): Promise<SourceAcquisitionResult> {
  const inspection = await inspectZipArchive(input.archivePath, input.policy);
  if (inspection.status !== "passed") {
    throw new Error(`Source quarantine failed: ${inspection.findings.join("; ")}`);
  }

  const archive = await fs.readFile(input.archivePath);
  const entries = parseZipCentralDirectory(archive);
  await fs.rm(input.destinationDir, { recursive: true, force: true });
  await fs.mkdir(input.destinationDir, { recursive: true });

  for (const entry of entries) {
    await extractZipEntry(archive, entry, input.destinationDir);
  }

  return {
    kind: "local-zip",
    rootPath: input.destinationDir,
    inspection,
    manifest: await buildSourceManifest(input.destinationDir)
  };
}

export async function acquireGitSource(input: {
  repoUrl: string;
  destinationDir: string;
  branch?: string;
  timeoutMs?: number;
}): Promise<SourceAcquisitionResult> {
  await fs.rm(input.destinationDir, { recursive: true, force: true });
  await fs.mkdir(path.dirname(input.destinationDir), { recursive: true });
  const args = ["clone", "--depth", "1"];
  if (input.branch) {
    args.push("--branch", input.branch);
  }
  args.push(input.repoUrl, input.destinationDir);
  await execFileAsync("git", args, {
    timeout: input.timeoutMs ?? 60000,
    maxBuffer: 1024 * 1024
  });

  return {
    kind: "git",
    rootPath: input.destinationDir,
    manifest: await buildSourceManifest(input.destinationDir)
  };
}

export async function acquireCloudSource(
  request: CloudSourceRequest,
  runtime: CloudSourceAcquisitionRuntime
): Promise<CloudSourceReceipt> {
  if (request.privateAccess && !request.credentialRef) {
    return {
      schemaVersion: "source.cloud-receipt.v1",
      provider: request.provider,
      sourceUri: request.sourceUri,
      status: "blocked",
      attempts: 0,
      manifestPath: "source/source-manifest.json",
      error: {
        code: "credentials-missing",
        message: `${providerLabel(request.provider)} source requires credentials before acquisition.`
      }
    };
  }
  if (typeof request.maxDownloadBytes === "number" && request.maxDownloadBytes >= 0 && runtime.estimateSize) {
    const estimatedBytes = await runtime.estimateSize(request);
    if (typeof estimatedBytes === "number" && estimatedBytes > request.maxDownloadBytes) {
      return {
        schemaVersion: "source.cloud-receipt.v1",
        provider: request.provider,
        sourceUri: request.sourceUri,
        status: "blocked",
        attempts: 0,
        manifestPath: "source/source-manifest.json",
        credentialRef: request.credentialRef,
        error: {
          code: "download-too-large",
          message: `${providerLabel(request.provider)} source estimated ${estimatedBytes} bytes, exceeding max download size ${request.maxDownloadBytes}.`
        }
      };
    }
  }

  const maxAttempts = Math.max(1, request.maxAttempts ?? 1);
  let attempts = 0;
  let lastError: ReturnType<typeof normalizeCloudSourceError> | undefined;
  while (attempts < maxAttempts) {
    attempts += 1;
    try {
      const acquired = await runtime.acquire(request);
      return {
        schemaVersion: "source.cloud-receipt.v1",
        provider: request.provider,
        sourceUri: request.sourceUri,
        status: "acquired",
        attempts,
        rootPath: acquired.rootPath,
        manifestPath: "source/source-manifest.json",
        credentialRef: request.credentialRef,
        manifest: await buildSourceManifest(acquired.rootPath)
      };
    } catch (error) {
      lastError = normalizeCloudSourceError(error);
      if (!lastError.retryable || attempts >= maxAttempts) {
        break;
      }
    }
  }

  return {
    schemaVersion: "source.cloud-receipt.v1",
    provider: request.provider,
    sourceUri: request.sourceUri,
    status: "failed",
    attempts,
    manifestPath: "source/source-manifest.json",
    credentialRef: request.credentialRef,
    error: lastError ?? {
      code: "provider-error",
      message: "Provider acquisition failed."
    }
  };
}

export function normalizeCloudSourceError(error: unknown): { code: string; message: string; retryable: boolean } {
  const message = error instanceof Error ? error.message : String(error);
  if (/expired|link.*invalid|shared link.*invalid|signature.*expired/i.test(message)) {
    return { code: "expired-link", message, retryable: false };
  }
  if (/not found|404/i.test(message)) {
    return { code: "not-found", message, retryable: false };
  }
  if (/unauthori[sz]ed|forbidden|401|403/i.test(message)) {
    return { code: "access-denied", message, retryable: false };
  }
  if (/rate limit|429/i.test(message)) {
    return { code: "rate-limited", message, retryable: true };
  }
  if (/timeout|timed out|econnreset|temporar(?:y|ily)|network|503|502|504/i.test(message)) {
    return { code: "transient-provider-error", message, retryable: true };
  }
  return { code: "provider-error", message, retryable: false };
}

export function buildSourceQuarantineReport(input: {
  sourceKind?: SourceQuarantineReport["sourceKind"];
  manifest?: SourceManifest;
  inspection?: SourceQuarantineInspection;
  rootPath?: string;
  malwareScan?: SourceMalwareScanResult;
  secretScan?: SourceSecretScanResult;
  findings?: string[];
}): SourceQuarantineReport {
  const findings = [
    ...(input.inspection?.findings ?? []),
    ...(input.findings ?? [])
  ];
  const nestedArchives = Array.from(new Set([
    ...(input.inspection?.nestedArchives ?? []),
    ...(input.manifest?.nestedArchives ?? [])
  ])).sort();
  const binaryFiles = Array.from(new Set([
    ...(input.inspection?.binaryFiles ?? []),
    ...(input.manifest?.binaryFiles ?? [])
  ])).sort();
  const executableFiles = Array.from(new Set([
    ...(input.inspection?.executableFiles ?? []),
    ...(input.manifest?.executableFiles ?? [])
  ])).sort();
  const contentTypes = mergeContentTypes([
    ...(input.inspection?.contentTypes ?? []),
    ...(input.manifest?.contentTypes ?? [])
  ]);
  const maxRatio = Math.max(input.inspection?.maxExpansionRatio ?? 0, 0);
  const totalFileCount = input.manifest?.fileCount ?? input.inspection?.entries.filter((entry) => entry.kind !== "directory").length ?? 0;
  const binaryRisk = assessBinaryRisk(binaryFiles.length, totalFileCount);
  const status: SourceQuarantineReport["status"] = input.inspection?.status === "failed" || findings.length > 0 || input.malwareScan?.status === "infected"
    || input.secretScan?.status === "failed"
    ? "failed"
    : nestedArchives.length > 0 || executableFiles.length > 0 || binaryRisk.severity === "medium" || binaryRisk.severity === "high" || input.malwareScan?.status === "failed"
      ? "warning"
      : "passed";

  return {
    schemaVersion: "source.quarantine-report.v1",
    status,
    sourceKind: input.sourceKind ?? "unknown",
    rootPath: input.rootPath ?? input.manifest?.rootPath,
    archivePath: input.inspection?.archivePath,
    fileCount: input.manifest?.fileCount ?? input.inspection?.entries.filter((entry) => entry.kind !== "directory").length ?? 0,
    totalBytes: input.manifest?.totalBytes ?? input.inspection?.totalUncompressedBytes ?? 0,
    entryCount: input.inspection?.entryCount,
    totalUncompressedBytes: input.inspection?.totalUncompressedBytes,
    findings,
    nestedArchives,
    binaryFiles,
    executableFiles,
    contentTypes,
    maxExpansionRatio: maxRatio,
    binaryRisk,
    malwareScan: input.malwareScan,
    secretScan: input.secretScan,
    riskSummary: {
      nestedArchiveCount: nestedArchives.length,
      binaryFileCount: binaryFiles.length,
      executableFileCount: executableFiles.length,
      binaryRiskSeverity: binaryRisk.severity,
      findingCount: findings.length,
      malwareFindingCount: input.malwareScan?.findings.length ?? 0,
      secretFindingCount: input.secretScan?.findingCount ?? 0,
      maxExpansionRatio: maxRatio
    }
  };
}

export async function runSourceSecretScan(input: {
  rootPath: string;
  maxBytesPerFile?: number;
}): Promise<SourceSecretScanResult> {
  const files = await listSourceFiles(path.resolve(input.rootPath));
  const findings: SourceSecretScanFinding[] = [];
  const maxBytesPerFile = input.maxBytesPerFile ?? 256 * 1024;
  let scannedFileCount = 0;
  for (const file of files) {
    if (file.binary || file.bytes > maxBytesPerFile || !isSecretScanCandidate(file.path)) {
      continue;
    }
    const fullPath = path.join(input.rootPath, file.path);
    const content = await fs.readFile(fullPath, "utf8").catch(() => "");
    if (content.length === 0) {
      continue;
    }
    scannedFileCount += 1;
    const lines = content.split(/\r?\n/);
    lines.forEach((line, index) => {
      for (const rule of SOURCE_SECRET_RULES) {
        if (rule.pattern.test(line)) {
          findings.push({
            path: file.path,
            line: index + 1,
            ruleId: rule.id,
            excerpt: redactSourceSecret(line.trim()).slice(0, 240),
            severity: rule.severity
          });
        }
      }
    });
  }
  return {
    schemaVersion: "source.secret-scan.v1",
    status: findings.length === 0 ? "passed" : "failed",
    scannedFileCount,
    findingCount: findings.length,
    findings
  };
}

export async function writeSourceSecretScanArtifact(input: {
  result: SourceSecretScanResult;
  outputDir: string;
  artifactPath?: string;
}): Promise<{ artifactPath: string }> {
  const artifactPath = input.artifactPath ?? path.join(input.outputDir, "source", "secret-scan.json");
  await fs.mkdir(path.dirname(artifactPath), { recursive: true });
  await fs.writeFile(artifactPath, `${JSON.stringify(input.result, null, 2)}\n`, "utf8");
  return { artifactPath };
}

function assessBinaryRisk(binaryFileCount: number, totalFileCount: number): SourceQuarantineReport["binaryRisk"] {
  const binaryFileRatio = totalFileCount === 0 ? 0 : Number((binaryFileCount / totalFileCount).toFixed(2));
  const severity = binaryFileRatio >= 0.5
    ? "high"
    : binaryFileRatio >= 0.2
      ? "medium"
      : binaryFileRatio > 0
        ? "low"
        : "none";
  return {
    severity,
    binaryFileRatio,
    binaryFileCount,
    totalFileCount,
    rationale: severity === "none"
      ? "No binary files were detected."
      : `${binaryFileCount} of ${totalFileCount} files are binary (${Math.round(binaryFileRatio * 100)}%).`
  };
}

export async function runSourceMalwareScannerCommand(input: {
  targetPath: string;
  scanner: SourceMalwareScannerCommand;
}): Promise<SourceMalwareScanResult> {
  const [executable, ...configuredArgs] = input.scanner.command;
  if (!executable) {
    return {
      schemaVersion: "source.malware-scan.v1",
      scanner: input.scanner.scannerName,
      status: "skipped",
      scannedPath: input.targetPath,
      findings: [],
      error: "No malware scanner command was configured."
    };
  }

  const args = commandArgsWithTarget(configuredArgs, input.targetPath);
  const infectedExitCodes = new Set(input.scanner.infectedExitCodes ?? [1]);
  try {
    const result = await execFileAsync(executable, args, {
      timeout: input.scanner.timeoutMs ?? 120000,
      maxBuffer: 4 * 1024 * 1024
    });
    const rawOutput = joinCommandOutput(result.stdout, result.stderr);
    return {
      schemaVersion: "source.malware-scan.v1",
      scanner: input.scanner.scannerName,
      status: "clean",
      scannedPath: input.targetPath,
      exitCode: 0,
      findings: [],
      rawOutput
    };
  } catch (error) {
    if (isExecError(error)) {
      const exitCode = typeof error.code === "number" ? error.code : null;
      const rawOutput = joinCommandOutput(error.stdout, error.stderr);
      const infected = exitCode !== null && infectedExitCodes.has(exitCode);
      return {
        schemaVersion: "source.malware-scan.v1",
        scanner: input.scanner.scannerName,
        status: infected ? "infected" : "failed",
        scannedPath: input.targetPath,
        exitCode,
        findings: infected ? parseMalwareScannerFindings(rawOutput, input.targetPath) : [],
        rawOutput,
        error: infected ? undefined : error.message
      };
    }
    return {
      schemaVersion: "source.malware-scan.v1",
      scanner: input.scanner.scannerName,
      status: "failed",
      scannedPath: input.targetPath,
      exitCode: null,
      findings: [],
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

export async function writeSourceQuarantineReport(input: {
  report: SourceQuarantineReport;
  outputDir: string;
  artifactPath?: string;
}): Promise<{ artifactPath: string }> {
  const artifactPath = input.artifactPath ?? path.join(input.outputDir, "source", "quarantine-report.json");
  await fs.mkdir(path.dirname(artifactPath), { recursive: true });
  await fs.writeFile(artifactPath, `${JSON.stringify(input.report, null, 2)}\n`, "utf8");
  return { artifactPath };
}

function commandArgsWithTarget(args: string[], targetPath: string): string[] {
  if (args.some((arg) => arg.includes("{targetPath}"))) {
    return args.map((arg) => arg.replace(/\{targetPath\}/g, targetPath));
  }
  return [...args, targetPath];
}

function parseMalwareScannerFindings(rawOutput: string, targetPath: string): SourceMalwareScanFinding[] {
  const findings = rawOutput
    .split(/\r?\n/)
    .flatMap((line): SourceMalwareScanFinding[] => {
      const match = /^(.*?):\s*(.*?)\s+FOUND\s*$/i.exec(line.trim());
      if (!match) {
        return [];
      }
      return [{
        path: match[1]?.trim() || targetPath,
        signature: match[2]?.trim() || "unknown-malware",
        severity: "critical"
      }];
    });
  return findings.length > 0
    ? findings
    : [{
        path: targetPath,
        signature: "scanner-reported-infection",
        severity: "critical"
      }];
}

function joinCommandOutput(stdout: unknown, stderr: unknown): string {
  return [stdout, stderr]
    .map((value) => Buffer.isBuffer(value) ? value.toString("utf8") : typeof value === "string" ? value : "")
    .filter((value) => value.length > 0)
    .join("\n");
}

function isExecError(error: unknown): error is Error & {
  code?: number | string;
  stdout?: string | Buffer;
  stderr?: string | Buffer;
} {
  return error instanceof Error && ("code" in error || "stdout" in error || "stderr" in error);
}

export async function buildSourceManifest(rootPath: string): Promise<SourceManifest> {
  const root = path.resolve(rootPath);
  const files = await listSourceFiles(root);
  const languageStats = new Map<string, { fileCount: number; bytes: number }>();
  const packageManifests: SourceManifest["packageManifests"] = [];
  const candidateRoots = new Map<string, { path: string; reason: string }>();
  const candidateBuildCommands: SourceManifest["candidateBuildCommands"] = [];
  const binaryFiles: string[] = [];
  const nestedArchives: string[] = [];
  const executableFiles: string[] = [];
  const contentTypeStats = new Map<string, { fileCount: number; bytes: number }>();
  let totalBytes = 0;

  for (const file of files) {
    totalBytes += file.bytes;
    const contentType = contentTypeStats.get(file.mimeType) ?? { fileCount: 0, bytes: 0 };
    contentType.fileCount += 1;
    contentType.bytes += file.bytes;
    contentTypeStats.set(file.mimeType, contentType);
    const language = detectLanguage(file.path);
    if (language) {
      const stats = languageStats.get(language) ?? { fileCount: 0, bytes: 0 };
      stats.fileCount += 1;
      stats.bytes += file.bytes;
      languageStats.set(language, stats);
    }
    if (isPackageManifest(file.path)) {
      const kind = packageManifestKind(file.path);
      packageManifests.push({ path: file.path, kind });
      const rootDir = path.dirname(file.path) === "." ? "." : path.dirname(file.path);
      candidateRoots.set(rootDir, { path: rootDir, reason: `${kind} manifest` });
      candidateBuildCommands.push(...await candidateCommandsForManifest(root, file.path, kind));
    }
    if (isNestedArchivePath(file.path)) {
      nestedArchives.push(file.path);
    }
    if (file.binary) {
      binaryFiles.push(file.path);
    }
    if (file.executable) {
      executableFiles.push(file.path);
    }
  }

  const buildPlanFindings = buildPlanFindingsFor({
    candidateRoots: candidateRoots.size,
    candidateBuildCommands: candidateBuildCommands.length
  });

  return {
    schemaVersion: "source.manifest.v1",
    rootPath: root,
    fileCount: files.length,
    totalBytes,
    languages: Array.from(languageStats.entries())
      .map(([language, stats]) => ({ language, ...stats }))
      .sort((left, right) => left.language.localeCompare(right.language)),
    packageManifests: packageManifests.sort((left, right) => left.path.localeCompare(right.path)),
    candidateRoots: Array.from(candidateRoots.values()).sort((left, right) => left.path.localeCompare(right.path)),
    candidateBuildCommands,
    buildPlan: {
      status: buildPlanFindings.length === 0 ? "ready" : "blocked",
      findings: buildPlanFindings
    },
    binaryFiles: binaryFiles.sort(),
    nestedArchives: nestedArchives.sort(),
    executableFiles: executableFiles.sort(),
    contentTypes: Array.from(contentTypeStats.entries())
      .map(([mimeType, stats]) => ({ mimeType, ...stats }))
      .sort((left, right) => left.mimeType.localeCompare(right.mimeType))
  };
}

function parseZipCentralDirectory(archive: Buffer): ParsedZipEntry[] {
  const eocdOffset = findEndOfCentralDirectory(archive);
  const entryCount = archive.readUInt16LE(eocdOffset + 10);
  let offset = archive.readUInt32LE(eocdOffset + 16);
  const entries: ParsedZipEntry[] = [];

  for (let index = 0; index < entryCount; index += 1) {
    if (archive.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error("Invalid ZIP central directory.");
    }
    const compressionMethod = archive.readUInt16LE(offset + 10);
    const compressedBytes = archive.readUInt32LE(offset + 20);
    const uncompressedBytes = archive.readUInt32LE(offset + 24);
    const filenameLength = archive.readUInt16LE(offset + 28);
    const extraLength = archive.readUInt16LE(offset + 30);
    const commentLength = archive.readUInt16LE(offset + 32);
    const externalAttributes = archive.readUInt32LE(offset + 38);
    const localHeaderOffset = archive.readUInt32LE(offset + 42);
    const entryPath = archive.subarray(offset + 46, offset + 46 + filenameLength).toString("utf8");
    const mode = externalAttributes >>> 16;
    const kind = entryPath.endsWith("/") ? "directory" : (mode & 0o170000) === 0o120000 ? "symlink" : "file";
    const executable = kind === "file" && isExecutableFile(entryPath, mode);
    entries.push({
      path: entryPath,
      kind,
      compressedBytes,
      uncompressedBytes,
      compressionMethod,
      expansionRatio: compressionRatio(compressedBytes, uncompressedBytes),
      executable,
      mimeType: detectMimeType(entryPath),
      localHeaderOffset,
      nestedArchive: isNestedArchivePath(entryPath),
      binary: isLikelyBinaryPath(entryPath)
    });
    offset += 46 + filenameLength + extraLength + commentLength;
  }

  return entries;
}

function findEndOfCentralDirectory(archive: Buffer): number {
  const minOffset = Math.max(0, archive.length - 65557);
  for (let offset = archive.length - 22; offset >= minOffset; offset -= 1) {
    if (archive.readUInt32LE(offset) === 0x06054b50) {
      return offset;
    }
  }
  throw new Error("ZIP end of central directory not found.");
}

function validateArchiveEntryPath(entryPath: string, maxPathDepth: number): string | undefined {
  const normalizedInput = entryPath.replace(/\\/g, "/");
  if (normalizedInput.startsWith("/") || path.win32.isAbsolute(normalizedInput)) {
    return `Archive entry uses an absolute path: ${entryPath}.`;
  }
  const normalized = path.posix.normalize(normalizedInput);
  if (normalized === "." || normalized.startsWith("../") || normalized === "..") {
    return `Archive entry escapes extraction root: ${entryPath}.`;
  }
  if (normalized.split("/").filter(Boolean).length > maxPathDepth) {
    return `Archive entry exceeds max path depth ${maxPathDepth}: ${entryPath}.`;
  }
  return undefined;
}

async function extractZipEntry(archive: Buffer, entry: ParsedZipEntry, destinationDir: string): Promise<void> {
  if (entry.kind === "symlink") {
    throw new Error(`Refusing to extract symlink: ${entry.path}`);
  }
  const normalized = path.posix.normalize(entry.path.replace(/\\/g, "/"));
  const targetPath = path.resolve(destinationDir, normalized);
  assertPathWithin(destinationDir, targetPath);

  if (entry.kind === "directory") {
    await fs.mkdir(targetPath, { recursive: true });
    return;
  }

  const data = readZipEntryData(archive, entry);
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, data);
}

function readZipEntryData(archive: Buffer, entry: ParsedZipEntry): Buffer {
  const offset = entry.localHeaderOffset;
  if (archive.readUInt32LE(offset) !== 0x04034b50) {
    throw new Error(`Invalid ZIP local header for ${entry.path}.`);
  }
  const filenameLength = archive.readUInt16LE(offset + 26);
  const extraLength = archive.readUInt16LE(offset + 28);
  const dataStart = offset + 30 + filenameLength + extraLength;
  const compressed = archive.subarray(dataStart, dataStart + entry.compressedBytes);
  if (entry.compressionMethod === 0) {
    return Buffer.from(compressed);
  }
  if (entry.compressionMethod === 8) {
    return zlib.inflateRawSync(compressed);
  }
  throw new Error(`Unsupported compression method ${entry.compressionMethod} for ${entry.path}.`);
}

async function listSourceFiles(rootPath: string): Promise<Array<{ path: string; bytes: number; binary: boolean; executable: boolean; mimeType: string }>> {
  const files: Array<{ path: string; bytes: number; binary: boolean; executable: boolean; mimeType: string }> = [];
  async function walk(currentPath: string): Promise<void> {
    const entries = await fs.readdir(currentPath, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === ".git") {
        continue;
      }
      const fullPath = path.join(currentPath, entry.name);
      const stats = await fs.lstat(fullPath);
      if (stats.isSymbolicLink()) {
        continue;
      }
      if (stats.isDirectory()) {
        await walk(fullPath);
        continue;
      }
      if (!stats.isFile()) {
        continue;
      }
      const relativePath = path.relative(rootPath, fullPath).split(path.sep).join("/");
      files.push({
        path: relativePath,
        bytes: stats.size,
        binary: await isBinaryFile(fullPath),
        executable: isExecutableFile(relativePath, stats.mode),
        mimeType: detectMimeType(relativePath)
      });
    }
  }
  await walk(rootPath);
  return files.sort((left, right) => left.path.localeCompare(right.path));
}

async function isBinaryFile(filePath: string): Promise<boolean> {
  if (isLikelyBinaryPath(filePath)) {
    return true;
  }
  const handle = await fs.open(filePath, "r");
  try {
    const buffer = Buffer.alloc(512);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return buffer.subarray(0, bytesRead).includes(0);
  } finally {
    await handle.close();
  }
}

async function candidateCommandsForManifest(root: string, manifestPath: string, kind: string): Promise<SourceManifest["candidateBuildCommands"]> {
  const cwd = path.dirname(manifestPath) === "." ? "." : path.dirname(manifestPath);
  if (kind === "node-package") {
    const raw = await fs.readFile(path.join(root, manifestPath), "utf8");
    const parsed = JSON.parse(raw) as { scripts?: Record<string, unknown> };
    const installCommand = await nodeInstallCommand(root, cwd);
    const commands = [{ command: installCommand, cwd, reason: "Install Node package dependencies." }];
    if (typeof parsed.scripts?.build === "string") {
      commands.push({ command: "npm run build", cwd, reason: "package.json defines a build script." });
    }
    if (typeof parsed.scripts?.test === "string") {
      commands.push({ command: "npm test", cwd, reason: "package.json defines a test script." });
    }
    return commands;
  }
  if (kind === "python-project") {
    return pythonCandidateCommands(root, manifestPath, cwd);
  }
  if (kind === "go-module") {
    return [{ command: "go test ./...", cwd, reason: "go.mod detected." }];
  }
  if (kind === "rust-crate") {
    return [
      { command: "cargo fetch", cwd, reason: "Cargo.toml detected." },
      { command: "cargo test", cwd, reason: "Cargo.toml detected." }
    ];
  }
  if (kind === "gradle-project") {
    const gradle = await fileExists(path.join(root, cwd, "gradlew")) ? "./gradlew" : "gradle";
    return [{ command: `${gradle} test`, cwd, reason: `${path.basename(manifestPath)} detected.` }];
  }
  if (kind === "maven-project") {
    const maven = await fileExists(path.join(root, cwd, "mvnw")) ? "./mvnw" : "mvn";
    return [{ command: `${maven} test`, cwd, reason: "pom.xml detected." }];
  }
  return [];
}

async function nodeInstallCommand(root: string, cwd: string): Promise<string> {
  const packageRoot = path.join(root, cwd);
  const hasLockfile = await fileExists(path.join(packageRoot, "package-lock.json"))
    || await fileExists(path.join(packageRoot, "npm-shrinkwrap.json"));
  const npmFetchPolicy = "--no-audit --fund=false --fetch-retries=1 --fetch-timeout=30000";
  return hasLockfile
    ? `npm ci ${npmFetchPolicy}`
    : `npm install ${npmFetchPolicy}`;
}

async function pythonCandidateCommands(root: string, manifestPath: string, cwd: string): Promise<SourceManifest["candidateBuildCommands"]> {
  const basename = path.basename(manifestPath);
  if (basename === "requirements.txt") {
    return [
      { command: "python -m pip install -r requirements.txt", cwd, reason: "requirements.txt detected." },
      { command: "python -m pytest", cwd, reason: "requirements.txt detected." }
    ];
  }

  const manifest = await fs.readFile(path.join(root, manifestPath), "utf8").catch(() => "");
  const hasPoetry = /\[tool\.poetry\]/.test(manifest);
  const hasUv = /\[tool\.uv\]/.test(manifest) || await fileExists(path.join(root, cwd, "uv.lock"));
  if (hasPoetry) {
    return [
      { command: "poetry install", cwd, reason: "pyproject.toml uses Poetry." },
      { command: "poetry run pytest", cwd, reason: "pyproject.toml uses Poetry." }
    ];
  }
  if (hasUv) {
    return [
      { command: "uv sync", cwd, reason: "pyproject.toml uses uv." },
      { command: "uv run pytest", cwd, reason: "pyproject.toml uses uv." }
    ];
  }
  return [
    { command: "python -m pip install -e .", cwd, reason: "pyproject.toml detected." },
    { command: "python -m pytest", cwd, reason: "pyproject.toml detected." }
  ];
}

function buildPlanFindingsFor(input: { candidateRoots: number; candidateBuildCommands: number }): string[] {
  const findings: string[] = [];
  if (input.candidateRoots === 0) {
    findings.push("No supported project root or package manifest was detected.");
  }
  if (input.candidateRoots > 0 && input.candidateBuildCommands === 0) {
    findings.push("Supported package manifests were detected, but no safe build or test command could be inferred.");
  }
  return findings;
}

function detectLanguage(pathname: string): string | undefined {
  const extension = path.extname(pathname).toLowerCase();
  switch (extension) {
    case ".ts":
    case ".tsx":
      return "TypeScript";
    case ".js":
    case ".jsx":
    case ".mjs":
    case ".cjs":
      return "JavaScript";
    case ".py":
      return "Python";
    case ".rb":
      return "Ruby";
    case ".go":
      return "Go";
    case ".rs":
      return "Rust";
    case ".java":
      return "Java";
    case ".cs":
      return "C#";
    case ".php":
      return "PHP";
    case ".css":
      return "CSS";
    case ".html":
      return "HTML";
    case ".json":
      return "JSON";
    case ".md":
      return "Markdown";
    default:
      return undefined;
  }
}

function isPackageManifest(pathname: string): boolean {
  const basename = path.basename(pathname);
  return basename === "package.json"
    || basename === "pyproject.toml"
    || basename === "requirements.txt"
    || basename === "Gemfile"
    || basename === "go.mod"
    || basename === "Cargo.toml"
    || basename === "build.gradle"
    || basename === "build.gradle.kts"
    || basename === "settings.gradle"
    || basename === "settings.gradle.kts"
    || basename === "pom.xml";
}

function packageManifestKind(pathname: string): string {
  const basename = path.basename(pathname);
  if (basename === "package.json") {
    return "node-package";
  }
  if (basename === "pyproject.toml" || basename === "requirements.txt") {
    return "python-project";
  }
  if (basename === "Gemfile") {
    return "ruby-project";
  }
  if (basename === "go.mod") {
    return "go-module";
  }
  if (basename === "Cargo.toml") {
    return "rust-crate";
  }
  if (basename === "build.gradle" || basename === "build.gradle.kts" || basename === "settings.gradle" || basename === "settings.gradle.kts") {
    return "gradle-project";
  }
  if (basename === "pom.xml") {
    return "maven-project";
  }
  return "package-manifest";
}

async function fileExists(filePath: string): Promise<boolean> {
  return fs.stat(filePath).then((stats) => stats.isFile()).catch(() => false);
}

function providerLabel(provider: CloudSourceProvider): string {
  switch (provider) {
    case "gitlab": return "GitLab";
    case "bitbucket": return "Bitbucket";
    case "dropbox": return "Dropbox";
    case "google-drive": return "Google Drive";
  }
}

function isNestedArchivePath(pathname: string): boolean {
  return /\.(zip|tar|tgz|tar\.gz|tar\.bz2|tar\.xz|7z|rar)$/i.test(pathname);
}

function isLikelyBinaryPath(pathname: string): boolean {
  return /\.(png|jpe?g|gif|webp|avif|ico|pdf|docx|xlsx|pptx|sqlite|db|wasm|exe|dll|dylib|so)$/i.test(pathname);
}

function isSecretScanCandidate(pathname: string): boolean {
  return /\.(ts|tsx|js|jsx|mjs|cjs|py|rb|go|rs|java|cs|php|css|html|md|txt|json|yaml|yml|toml|env|example)$/i.test(pathname)
    || /(^|\/)\.env(\.|$)/i.test(pathname);
}

function redactSourceSecret(value: string): string {
  return value
    .replace(/(['"])([^'"]{6})[^'"]{4,}([^'"]{4})(['"])/g, "$1$2...$3$4")
    .replace(/(gh[pousr]_[A-Za-z0-9_]{6})[A-Za-z0-9_]+([A-Za-z0-9_]{4})/g, "$1...$2")
    .replace(/(AKIA[0-9A-Z]{4})[0-9A-Z]+([0-9A-Z]{4})/g, "$1...$2");
}

function isExecutableFile(pathname: string, mode: number): boolean {
  return (mode & 0o111) !== 0 || /\.(exe|dll|dylib|so|sh|bash|zsh|ps1|bat|cmd|appimage)$/i.test(pathname);
}

function detectMimeType(pathname: string): string {
  const lower = pathname.toLowerCase();
  if (isNestedArchivePath(lower)) {
    return "application/archive";
  }
  const extension = path.extname(lower);
  switch (extension) {
    case ".md":
      return "text/markdown";
    case ".txt":
      return "text/plain";
    case ".html":
      return "text/html";
    case ".css":
      return "text/css";
    case ".js":
    case ".mjs":
    case ".cjs":
    case ".ts":
    case ".tsx":
    case ".jsx":
      return "text/source";
    case ".json":
      return "application/json";
    case ".yaml":
    case ".yml":
    case ".toml":
      return "text/config";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".gif":
      return "image/gif";
    case ".webp":
      return "image/webp";
    case ".pdf":
      return "application/pdf";
    case ".docx":
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    case ".xlsx":
      return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    case ".pptx":
      return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
    case ".sqlite":
    case ".db":
      return "application/database";
    case ".wasm":
      return "application/wasm";
    case ".exe":
    case ".dll":
    case ".dylib":
    case ".so":
      return "application/executable";
    default:
      return isLikelyBinaryPath(pathname) ? "application/octet-stream" : "text/plain";
  }
}

function compressionRatio(compressedBytes: number, uncompressedBytes: number): number {
  if (uncompressedBytes === 0) {
    return 0;
  }
  if (compressedBytes === 0) {
    return Number.POSITIVE_INFINITY;
  }
  return Number((uncompressedBytes / compressedBytes).toFixed(2));
}

function maxExpansionRatio(entries: SourceArchiveEntry[]): number {
  const maxRatio = entries.reduce((max, entry) => Math.max(max, Number.isFinite(entry.expansionRatio) ? entry.expansionRatio : 0), 0);
  return Number(maxRatio.toFixed(2));
}

function summarizeContentTypes(entries: Array<{ mimeType: string; bytes: number }>): SourceContentTypeSummary[] {
  const byType = new Map<string, { fileCount: number; bytes: number }>();
  for (const entry of entries) {
    const stats = byType.get(entry.mimeType) ?? { fileCount: 0, bytes: 0 };
    stats.fileCount += 1;
    stats.bytes += entry.bytes;
    byType.set(entry.mimeType, stats);
  }
  return Array.from(byType.entries())
    .map(([mimeType, stats]) => ({ mimeType, ...stats }))
    .sort((left, right) => left.mimeType.localeCompare(right.mimeType));
}

function mergeContentTypes(contentTypes: SourceContentTypeSummary[]): SourceContentTypeSummary[] {
  const byType = new Map<string, { fileCount: number; bytes: number }>();
  for (const contentType of contentTypes) {
    const stats = byType.get(contentType.mimeType) ?? { fileCount: 0, bytes: 0 };
    stats.fileCount += contentType.fileCount;
    stats.bytes += contentType.bytes;
    byType.set(contentType.mimeType, stats);
  }
  return Array.from(byType.entries())
    .map(([mimeType, stats]) => ({ mimeType, ...stats }))
    .sort((left, right) => left.mimeType.localeCompare(right.mimeType));
}

function assertPathWithin(rootPath: string, targetPath: string): void {
  const relative = path.relative(path.resolve(rootPath), path.resolve(targetPath));
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Path escapes source root: ${targetPath}`);
  }
}
