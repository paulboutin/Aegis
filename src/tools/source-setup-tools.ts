import fs from "node:fs/promises";
import path from "node:path";

import {
  inspectDatabaseInput,
  renderDatabaseInspectionArtifacts,
  type DatabaseInspectionInput
} from "../database-inspection";
import {
  buildQualityPreflightSummary,
  writeQualityPreflightArtifacts
} from "../quality-preflight";
import {
  acquireGitSource,
  acquireLocalZipSource,
  buildSourceManifest,
  buildSourceQuarantineReport,
  type SourceManifest,
  type SourceQuarantineInspection,
  type SourceQuarantineReport
} from "../source-intake";
import {
  planSandboxRun,
  runSandbox,
  type SandboxPlan,
  type SandboxRunResult
} from "../sandbox-runner";
import { readPath as readFlowDataPath } from "./flow-data-tools";
import type { ToolHandlerContext, ToolManifest } from "./index";

interface ToolRegistryLike {
  register<Input, Output>(tool: ToolManifest<Input, Output>): void;
}

export interface SourceAcquireInput {
  source?: unknown;
  sourcePath?: string;
  orderArtifactPath?: string;
  destinationPath?: string;
  maxDownloadBytes?: number;
  sourceProvider?: string;
  sourceUri?: string;
}

export interface SourceAcquireOutput {
  status: "acquired";
  sourceKind: string;
  rootPath: string;
  manifestPath: string;
  acquisitionPath: string;
  quarantineInspectionPath?: string;
  downloadedArchivePath?: string;
  artifactPaths: string[];
}

export interface SourceQuarantineInspectInput {
  sourcePath?: string;
  outputPath?: string;
  maxFileCount?: number;
  maxExtractedBytes?: number;
  maxPathDepth?: number;
}

export interface SourceQuarantineInspectOutput {
  status: SourceQuarantineReport["status"];
  artifactPath: string;
  report: SourceQuarantineReport;
  artifactPaths: string[];
}

export interface SourceManifestInput {
  sourcePath?: string;
  outputPath?: string;
}

export interface SourceManifestOutput {
  artifactPath: string;
  manifest: SourceManifest;
  artifactPaths: string[];
}

export interface QualityPreflightInspectInput {
  sourceManifestPath?: string;
  quarantineReportPath?: string;
  sandboxResultPath?: string;
  outputPath?: string;
}

export interface QualityPreflightInspectOutput {
  status: string;
  summaryPath: string;
  markdownPath: string;
  warnings?: string[];
  blockers?: string[];
  artifactPaths: string[];
}

export interface SandboxPlanToolInput {
  sourceManifestPath?: string;
  outputPath?: string;
  commands?: string[];
  network?: "none" | "enabled" | "enabled-for-dependency-install";
  allowEmptyCommands?: boolean;
}

export interface SandboxPlanToolOutput {
  artifactPath: string;
  plan: SandboxPlan;
  artifactPaths: string[];
}

export interface SandboxRunToolInput {
  planPath?: string;
  sourcePath?: string;
  outputPath?: string;
  destroyAfterRun?: boolean;
  startDockerIfUnavailable?: boolean;
  dockerStartTimeoutMs?: number;
}

export interface SandboxRunToolOutput {
  status: SandboxRunResult["status"];
  resultPath: string;
  summaryPath: string;
  logPath: string;
  artifactPaths: string[];
}

export interface DatabaseIntakeReviewInput {
  orderArtifactPath?: string;
  outputPath?: string;
}

export interface DatabaseIntakeReviewOutput {
  status: "ready" | "blocked" | "approval-required";
  artifactPath: string;
  artifactPaths: string[];
}

export interface DatabaseSchemaInspectInput {
  accessRequestPath?: string;
  outputPath?: string;
}

export interface DatabaseSchemaInspectOutput {
  status: "ready" | "blocked" | "approval-required";
  artifactPath: string;
  artifactPaths: string[];
}

export function registerSourceSetupTools(registry: ToolRegistryLike): void {
  registry.register<SourceAcquireInput, SourceAcquireOutput>({
    id: "source.acquire",
    actionType: "external-read",
    requiredAllowlist: ["source:acquire", "external-read", "filesystem:workspace-write"],
    description: "Acquire a local archive, local directory, or Git source into the run workspace.",
    target: (input) => stringFromToolUnknown(input.sourceUri) ?? stringFromToolUnknown(readToolPath(input.source, "archiveReference")) ?? "source",
    describeResult: (result) => `${result.sourceKind} ${result.status}`,
    handler: async (input, context) => acquireSourcePrimitive(input, context)
  });

  registry.register<SourceQuarantineInspectInput, SourceQuarantineInspectOutput>({
    id: "source.quarantine-inspect",
    actionType: "workspace-write",
    requiredAllowlist: ["source:quarantine", "filesystem:read", "filesystem:workspace-write"],
    description: "Create a source quarantine report from acquired source artifacts.",
    target: (input) => input.sourcePath ?? "source/incoming",
    describeResult: (result) => result.status,
    handler: async (input, context) => inspectSourceQuarantinePrimitive(input, context)
  });

  registry.register<SourceManifestInput, SourceManifestOutput>({
    id: "source.manifest",
    actionType: "workspace-write",
    requiredAllowlist: ["source:manifest", "filesystem:read", "filesystem:workspace-write"],
    description: "Build and store a source manifest for acquired source.",
    target: (input) => input.sourcePath ?? "source/quarantine",
    describeResult: (result) => `${result.manifest.fileCount} file(s)`,
    handler: async (input, context) => buildSourceManifestPrimitive(input, context)
  });

  registry.register<QualityPreflightInspectInput, QualityPreflightInspectOutput>({
    id: "quality.preflight-inspect",
    actionType: "workspace-write",
    requiredAllowlist: ["quality:preflight", "filesystem:read", "filesystem:workspace-write"],
    description: "Summarize static code quality, documentation, test, lint, and sandbox signals.",
    target: (input) => input.sourceManifestPath ?? "source/source-manifest.json",
    describeResult: (result) => result.status,
    handler: async (input, context) => inspectQualityPreflightPrimitive(input, context)
  });

  registry.register<SandboxPlanToolInput, SandboxPlanToolOutput>({
    id: "sandbox.plan",
    actionType: "workspace-write",
    requiredAllowlist: ["sandbox:plan", "filesystem:read", "filesystem:workspace-write"],
    description: "Plan a Docker sandbox run from source manifest build commands.",
    target: (input) => input.sourceManifestPath ?? "source/source-manifest.json",
    describeResult: (result) => `${result.plan.commands.length} command(s)`,
    handler: async (input, context) => planSandboxPrimitive(input, context)
  });

  registry.register<SandboxRunToolInput, SandboxRunToolOutput>({
    id: "sandbox.run",
    actionType: "verifier-command",
    requiredAllowlist: ["sandbox:run", "filesystem:read", "filesystem:workspace-write"],
    description: "Run planned commands in a disposable Docker sandbox and store the result.",
    target: (input) => input.planPath ?? "sandbox/sandbox-plan.json",
    describeResult: (result) => result.status,
    handler: async (input, context) => runSandboxPrimitive(input, context)
  });

  registry.register<DatabaseIntakeReviewInput, DatabaseIntakeReviewOutput>({
    id: "database.intake-review",
    actionType: "workspace-write",
    requiredAllowlist: ["database:intake-review", "filesystem:workspace-write"],
    description: "Normalize database access requirements from an order.",
    target: (input) => input.orderArtifactPath ?? "orders/order.json",
    describeResult: (result) => result.status,
    handler: async (input, context) => reviewDatabaseIntakePrimitive(input, context)
  });

  registry.register<DatabaseSchemaInspectInput, DatabaseSchemaInspectOutput>({
    id: "database.schema-inspect",
    actionType: "workspace-write",
    requiredAllowlist: ["database:schema-inspect", "filesystem:read", "filesystem:workspace-write"],
    description: "Inspect provided database schema or dump metadata and store schema artifacts.",
    target: (input) => input.accessRequestPath ?? "database/access-request.json",
    describeResult: (result) => result.status,
    handler: async (input, context) => inspectDatabaseSchemaPrimitive(input, context)
  });
}

async function acquireSourcePrimitive(input: SourceAcquireInput, context: ToolHandlerContext): Promise<SourceAcquireOutput> {
  const source = toolRecord(input.source)
    ?? await readOptionalJsonArtifact(context, input.orderArtifactPath ?? "orders/order.json")
      .then((order) => toolRecord(readToolPath(order, "product.source")))
      .catch(() => undefined)
    ?? {};
  const destinationPath = input.destinationPath ?? "source/incoming";
  const destinationDir = workspaceAbsolutePath(context, destinationPath);
  const method = stringFromToolUnknown(readToolPath(source, "method")) ?? input.sourceProvider ?? "archive";
  const archiveReference = stringFromToolUnknown(readToolPath(source, "archiveReference")) ?? input.sourceUri;
  const repoUrl = stringFromToolUnknown(readToolPath(source, "repoUrl")) ?? input.sourceUri;
  const sourceUri = stringFromToolUnknown(readToolPath(source, "sourceUri")) ?? archiveReference ?? input.sourceUri;
  let sourceKind = method;
  let rootPath = destinationDir;
  let manifest: SourceManifest;
  let inspection: SourceQuarantineInspection | undefined;
  let downloadedArchivePath: string | undefined;

  if ((method === "archive" || method === "local-archive") && archiveReference && !isHttpArchiveReference(archiveReference)) {
    const archivePath = path.resolve(archiveReference);
    const stat = await fs.stat(archivePath);
    if (stat.isDirectory()) {
      await fs.rm(destinationDir, { recursive: true, force: true });
      await fs.mkdir(path.dirname(destinationDir), { recursive: true });
      await fs.cp(archivePath, destinationDir, { recursive: true });
      manifest = await buildSourceManifest(destinationDir);
      sourceKind = "local-directory";
    } else {
      const acquired = await acquireLocalZipSource({
        archivePath,
        destinationDir,
        policy: typeof input.maxDownloadBytes === "number"
          ? { maxTotalBytes: input.maxDownloadBytes }
          : undefined
      });
      sourceKind = acquired.kind;
      rootPath = acquired.rootPath;
      manifest = acquired.manifest;
      inspection = acquired.inspection;
    }
  } else if (sourceUri && (isHttpArchiveReference(sourceUri) || ["url", "http", "https", "cloud-archive", "dropbox", "google-drive"].includes(method))) {
    const archiveUrl = normalizeSharedArchiveUrl(sourceUri);
    downloadedArchivePath = "source/download/source.zip";
    const archivePath = workspaceAbsolutePath(context, downloadedArchivePath);
    await downloadArchiveUrl({
      url: archiveUrl,
      destinationPath: archivePath,
      maxBytes: input.maxDownloadBytes ?? 250 * 1024 * 1024
    });
    const acquired = await acquireLocalZipSource({
      archivePath,
      destinationDir,
      policy: typeof input.maxDownloadBytes === "number"
        ? { maxTotalBytes: input.maxDownloadBytes }
        : undefined
    });
    sourceKind = method === "archive" ? "remote-archive" : method;
    rootPath = acquired.rootPath;
    manifest = acquired.manifest;
    inspection = acquired.inspection;
  } else if ((method === "repo" || method === "git") && repoUrl) {
    const acquired = await acquireGitSource({
      repoUrl,
      destinationDir
    });
    sourceKind = acquired.kind;
    rootPath = acquired.rootPath;
    manifest = acquired.manifest;
  } else {
    throw new Error(`Unsupported or incomplete source acquisition request: ${method}.`);
  }

  const manifestPath = "source/source-manifest.json";
  const acquisitionPath = "source/acquisition.json";
  await writeJsonArtifact(context, manifestPath, manifest);
  await writeJsonArtifact(context, acquisitionPath, {
    schemaVersion: "source.acquisition.v1",
    status: "acquired",
    sourceKind,
    rootPath,
    manifestPath,
    downloadedArchivePath
  });
  const artifactPaths = [manifestPath, acquisitionPath, ...(downloadedArchivePath ? [downloadedArchivePath] : [])];
  let quarantineInspectionPath: string | undefined;
  if (inspection) {
    quarantineInspectionPath = "source/quarantine-inspection.json";
    await writeJsonArtifact(context, quarantineInspectionPath, inspection);
    artifactPaths.push(quarantineInspectionPath);
  }
  return {
    status: "acquired",
    sourceKind,
    rootPath,
    manifestPath,
    acquisitionPath,
    quarantineInspectionPath,
    downloadedArchivePath,
    artifactPaths
  };
}

async function inspectSourceQuarantinePrimitive(input: SourceQuarantineInspectInput, context: ToolHandlerContext): Promise<SourceQuarantineInspectOutput> {
  const sourcePath = input.sourcePath ?? "source/incoming";
  const sourceDir = workspaceAbsolutePath(context, sourcePath);
  const quarantineDir = workspaceAbsolutePath(context, "source/quarantine");
  await fs.rm(quarantineDir, { recursive: true, force: true });
  await fs.mkdir(path.dirname(quarantineDir), { recursive: true });
  await fs.cp(sourceDir, quarantineDir, { recursive: true });
  const manifest = await buildSourceManifest(quarantineDir);
  await writeJsonArtifact(context, "source/source-manifest.json", manifest);
  const inspection = await readOptionalJsonArtifact(context, "source/quarantine-inspection.json")
    .then((value) => value as SourceQuarantineInspection | undefined)
    .catch(() => undefined);
  const report = buildSourceQuarantineReport({
    sourceKind: inspection ? "local-zip" : "unknown",
    manifest,
    inspection,
    rootPath: quarantineDir
  });
  const artifactPath = input.outputPath ?? "source/quarantine-report.json";
  await writeJsonArtifact(context, artifactPath, report);
  return {
    status: report.status,
    artifactPath,
    report,
    artifactPaths: ["source/source-manifest.json", artifactPath]
  };
}

async function buildSourceManifestPrimitive(input: SourceManifestInput, context: ToolHandlerContext): Promise<SourceManifestOutput> {
  const manifest = await buildSourceManifest(workspaceAbsolutePath(context, input.sourcePath ?? "source/quarantine"));
  const artifactPath = input.outputPath ?? "source/source-manifest.json";
  await writeJsonArtifact(context, artifactPath, manifest);
  return {
    artifactPath,
    manifest,
    artifactPaths: [artifactPath]
  };
}

async function inspectQualityPreflightPrimitive(input: QualityPreflightInspectInput, context: ToolHandlerContext): Promise<QualityPreflightInspectOutput> {
  const manifest = await readJsonArtifact<SourceManifest>(context, input.sourceManifestPath ?? "source/source-manifest.json");
  const quarantineReport = await readOptionalJsonArtifact(context, input.quarantineReportPath ?? "source/quarantine-report.json") as SourceQuarantineReport | undefined;
  const sandbox = await readOptionalJsonArtifact(context, input.sandboxResultPath ?? "sandbox/sandbox-result.json") as SandboxRunResult | undefined;
  const summary = await buildQualityPreflightSummary({
    manifest,
    quarantine: quarantineReportToInspection(quarantineReport),
    sandbox
  });
  const summaryPath = input.outputPath ?? "quality/preflight-summary.json";
  const markdownPath = "quality/preflight-summary.md";
  await writeQualityPreflightArtifacts({
    summary,
    outputDir: context.run.workspacePath,
    summaryPath: workspaceAbsolutePath(context, summaryPath),
    markdownPath: workspaceAbsolutePath(context, markdownPath)
  });
  await context.workspace.writeArtifact(context.run, summaryPath, `${JSON.stringify(summary, null, 2)}\n`);
  await context.workspace.writeArtifact(context.run, markdownPath, await fs.readFile(workspaceAbsolutePath(context, markdownPath), "utf8"));
  return {
    status: summary.status,
    summaryPath,
    markdownPath,
    warnings: summary.warnings,
    blockers: summary.blockers,
    artifactPaths: [summaryPath, markdownPath]
  };
}

async function planSandboxPrimitive(input: SandboxPlanToolInput, context: ToolHandlerContext): Promise<SandboxPlanToolOutput> {
  const manifest = await readJsonArtifact<SourceManifest>(context, input.sourceManifestPath ?? "source/source-manifest.json");
  const plan = planSandboxRun({
    manifest,
    commands: input.commands,
    network: input.network,
    allowEmptyCommands: input.allowEmptyCommands ?? true
  });
  const artifactPath = input.outputPath ?? "sandbox/sandbox-plan.json";
  await writeJsonArtifact(context, artifactPath, plan);
  return {
    artifactPath,
    plan,
    artifactPaths: [artifactPath]
  };
}

async function runSandboxPrimitive(input: SandboxRunToolInput, context: ToolHandlerContext): Promise<SandboxRunToolOutput> {
  const plan = await readJsonArtifact<SandboxPlan>(context, input.planPath ?? "sandbox/sandbox-plan.json");
  const outputDir = workspaceAbsolutePath(context, "sandbox/run");
  const result = await runSandbox({
    sourceDir: workspaceAbsolutePath(context, input.sourcePath ?? "source/quarantine"),
    outputDir,
    plan,
    startDockerIfUnavailable: input.startDockerIfUnavailable ?? true,
    dockerStartTimeoutMs: input.dockerStartTimeoutMs
  });
  const resultPath = "sandbox/sandbox-result.json";
  const summaryPath = "sandbox/sandbox-summary.json";
  const logPath = "sandbox/logs/sandbox.log";
  await writeJsonArtifact(context, resultPath, { ...result, resultPath, summaryPath, logPath });
  const summary = JSON.parse(await fs.readFile(path.join(outputDir, "sandbox-summary.json"), "utf8")) as Record<string, unknown>;
  await writeJsonArtifact(context, summaryPath, { ...summary, resultPath, summaryPath, logPath });
  const absoluteLogPath = path.join(outputDir, "logs", "sandbox.log");
  await context.workspace.writeArtifact(context.run, logPath, await fs.readFile(absoluteLogPath, "utf8").catch(() => ""));
  return {
    status: result.status,
    resultPath,
    summaryPath,
    logPath,
    artifactPaths: [resultPath, summaryPath, logPath]
  };
}

async function reviewDatabaseIntakePrimitive(input: DatabaseIntakeReviewInput, context: ToolHandlerContext): Promise<DatabaseIntakeReviewOutput> {
  const order = await readJsonArtifact<Record<string, unknown>>(context, input.orderArtifactPath ?? "orders/order.json");
  const database = databaseInspectionInputFromOrder(order);
  const artifactPath = input.outputPath ?? "database/access-request.json";
  await writeJsonArtifact(context, artifactPath, database.access);
  return {
    status: database.access.mode === "production-live" ? "approval-required" : "ready",
    artifactPath,
    artifactPaths: [artifactPath]
  };
}

async function inspectDatabaseSchemaPrimitive(input: DatabaseSchemaInspectInput, context: ToolHandlerContext): Promise<DatabaseSchemaInspectOutput> {
  const access = await readJsonArtifact<DatabaseInspectionInput["access"]>(context, input.accessRequestPath ?? "database/access-request.json");
  const database: DatabaseInspectionInput = { access };
  const result = inspectDatabaseInput({ run: context.run, database });
  for (const artifact of renderDatabaseInspectionArtifacts(result)) {
    await context.workspace.writeArtifact(context.run, artifact.path, artifact.content);
  }
  return {
    status: result.status,
    artifactPath: input.outputPath ?? result.artifacts.schemaSummaryPath,
    artifactPaths: [
      result.artifacts.accessRequestPath,
      result.artifacts.schemaSummaryPath,
      result.artifacts.tableInventoryPath,
      result.artifacts.redactionCheckPath,
      result.artifacts.riskNotesPath
    ]
  };
}

function workspaceAbsolutePath(context: ToolHandlerContext, relativePath: string): string {
  const normalized = relativePath.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized || normalized.split("/").includes("..")) {
    throw new Error(`Invalid workspace path: ${relativePath}`);
  }
  return path.join(context.run.workspacePath, normalized);
}

async function writeJsonArtifact(context: ToolHandlerContext, artifactPath: string, value: unknown): Promise<void> {
  await context.workspace.writeArtifact(context.run, artifactPath, `${JSON.stringify(value, null, 2)}\n`);
}

async function readJsonArtifact<T = unknown>(context: ToolHandlerContext, artifactPath: string): Promise<T> {
  return JSON.parse(await context.workspace.readArtifact(context.run, artifactPath)) as T;
}

async function readOptionalJsonArtifact(context: ToolHandlerContext, artifactPath: string): Promise<unknown | undefined> {
  try {
    return await readJsonArtifact(context, artifactPath);
  } catch {
    return undefined;
  }
}

function isHttpArchiveReference(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function normalizeSharedArchiveUrl(value: string): string {
  const parsed = new URL(value);
  const hostname = parsed.hostname.toLowerCase();
  if (hostname.endsWith("dropbox.com")) {
    parsed.searchParams.set("dl", "1");
    return parsed.toString();
  }
  if (hostname === "drive.google.com") {
    const fileId = googleDriveFileId(parsed);
    if (fileId) {
      return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`;
    }
  }
  return parsed.toString();
}

function googleDriveFileId(url: URL): string | undefined {
  const filePathMatch = /\/file\/d\/([^/]+)/.exec(url.pathname);
  if (filePathMatch?.[1]) {
    return filePathMatch[1];
  }
  return url.searchParams.get("id") ?? undefined;
}

async function downloadArchiveUrl(input: { url: string; destinationPath: string; maxBytes: number }): Promise<void> {
  const response = await fetch(input.url, {
    headers: {
      "User-Agent": "Aegis-Source-Intake/1.0"
    }
  });
  if (!response.ok) {
    throw new Error(`Source archive download failed with HTTP ${response.status}.`);
  }
  const contentLengthHeader = response.headers.get("content-length");
  const contentLength = contentLengthHeader ? Number(contentLengthHeader) : undefined;
  if (typeof contentLength === "number" && Number.isFinite(contentLength) && contentLength > input.maxBytes) {
    throw new Error(`Source archive download exceeds max download size ${input.maxBytes} bytes.`);
  }
  if (!response.body) {
    throw new Error("Source archive download returned an empty response body.");
  }

  await fs.rm(input.destinationPath, { force: true });
  await fs.mkdir(path.dirname(input.destinationPath), { recursive: true });
  const handle = await fs.open(input.destinationPath, "w");
  let receivedBytes = 0;
  let position = 0;
  const reader = response.body.getReader();
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) {
        break;
      }
      receivedBytes += chunk.value.byteLength;
      if (receivedBytes > input.maxBytes) {
        throw new Error(`Source archive download exceeds max download size ${input.maxBytes} bytes.`);
      }
      await handle.write(chunk.value, 0, chunk.value.byteLength, position);
      position += chunk.value.byteLength;
    }
  } catch (error) {
    await fs.rm(input.destinationPath, { force: true });
    throw error;
  } finally {
    reader.releaseLock();
    await handle.close();
  }
}

function quarantineReportToInspection(report: SourceQuarantineReport | undefined): SourceQuarantineInspection | undefined {
  if (!report) {
    return undefined;
  }
  return {
    schemaVersion: "source.quarantine-inspection.v1",
    status: report.status === "failed" ? "failed" : "passed",
    archivePath: report.archivePath ?? report.rootPath ?? "source/quarantine",
    entryCount: report.entryCount ?? report.fileCount,
    totalUncompressedBytes: report.totalUncompressedBytes ?? report.totalBytes,
    findings: report.findings,
    entries: [],
    nestedArchives: report.nestedArchives,
    binaryFiles: report.binaryFiles,
    executableFiles: report.executableFiles,
    contentTypes: report.contentTypes,
    maxExpansionRatio: report.maxExpansionRatio
  };
}

function databaseInspectionInputFromOrder(order: Record<string, unknown>): DatabaseInspectionInput {
  const database = toolRecord(readToolPath(order, "access.database")) ?? {};
  const available = readToolPath(database, "available") === true;
  const access = toolRecord(readToolPath(database, "access")) ?? database;
  const mode = stringFromToolUnknown(readToolPath(access, "mode"))
    ?? (available ? "schema-only" : "none");
  return {
    access: {
      mode: databaseAccessMode(mode),
      environment: stringFromToolUnknown(readToolPath(access, "environment")),
      credentialArtifact: stringFromToolUnknown(readToolPath(access, "credentialArtifact")),
      summary: stringFromToolUnknown(readToolPath(access, "summary")) ?? stringFromToolUnknown(readToolPath(database, "notes"))
    },
    schemaSql: stringFromToolUnknown(readToolPath(database, "schemaSql")),
    dumpSql: stringFromToolUnknown(readToolPath(database, "dumpSql"))
  };
}

function databaseAccessMode(value: string): DatabaseInspectionInput["access"]["mode"] {
  return ["absent", "none", "schema-only", "sanitized-export", "read-only-live", "production-live"].includes(value)
    ? value as DatabaseInspectionInput["access"]["mode"]
    : "none";
}

function toolRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function readToolPath(input: unknown, pathExpression: string): unknown {
  return readFlowDataPath(input, pathExpression);
}

function stringFromToolUnknown(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}
