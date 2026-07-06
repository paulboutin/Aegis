import fs from "node:fs/promises";
import path from "node:path";

import {
  buildReportDeliveryDraft,
  buildReportOpsMeasurementPlan,
  collectReportSectionArtifacts,
  queueReportSectionRuns,
  renderChildRunManifestJson,
  renderLocalDeliveryDraftArtifact,
  resolveReportProfile,
  reportopsReportProfiles,
  waitForReportSectionRuns,
  writeReportArtifacts,
  type ChildRunStatus,
  type QueueReportSectionInput,
  type ReportChildRunManifest,
  type ReportChildRunRecord,
  type ReportDependencySectionInput
} from "../report-automation";
import { readPath as readFlowDataPath } from "./flow-data-tools";
import type { ToolHandlerContext, ToolManifest } from "./index";

interface ToolRegistryLike {
  register<Input, Output>(tool: ToolManifest<Input, Output>): void;
}

export interface ReportResolveProfileInput {
  order?: unknown;
  orderArtifactPath?: string;
  assemblyPath?: string;
  profileId?: string;
  receivedAt?: string;
  templateUrl?: string;
  templateId?: string;
  templateArtifact?: string;
}

export interface ReportResolveProfileOutput {
  profileId: string;
  requestId: string;
  assemblyPath: string;
  orderArtifactPath: string;
  artifactPaths: string[];
}

export interface ReportOpsMeasurementRouterInput {
  orderArtifactPath?: string;
  assemblyPath?: string;
  profileId?: string;
  plan?: string;
  outputPath?: string;
  availableArtifacts?: string[];
}

export interface ReportOpsMeasurementRouterOutput {
  plan: string;
  profileId: string;
  artifactPath: string;
  artifactPaths: string[];
}

export interface ReportQueueSectionsInput {
  assemblyPath?: string;
  manifestPath?: string;
  inputArtifacts?: string[];
  failureBehavior?: "block-required" | "fail" | "continue" | "collect-errors";
}

export interface ReportQueueSectionsOutput {
  manifestPath: string;
  manifest: ReportChildRunManifest;
  queuedRunIds: string[];
  artifactPaths: string[];
}

export interface ReportCollectSectionsInput {
  assemblyPath?: string;
  childRunsPath?: string;
  outputPath?: string;
  timeoutMs?: number;
  pollIntervalMs?: number;
}

export interface ReportCollectSectionsOutput {
  sectionIndexPath: string;
  sectionCount: number;
  artifactPaths: string[];
}

export interface ReportRenderInput {
  assemblyPath?: string;
  sectionIndexPath?: string;
  measurementPlanPath?: string;
  reportDataPath?: string;
  htmlPath?: string;
  pdfPath?: string;
  summaryPath?: string;
  templateUrl?: string;
  templateArtifact?: string;
  includePdf?: boolean;
}

export interface ReportRenderOutput {
  status: string;
  reportDataPath: string;
  publicDataPath: string;
  htmlPath: string;
  pdfPath?: string;
  pdfTextPath?: string;
  summaryPath: string;
  verificationPath: string;
  artifactPaths: string[];
}

export interface ReportDeliveryDraftInput {
  assemblyPath?: string;
  pdfPath?: string;
  mode?: "local" | "gmail-draft";
  draftPath?: string;
}

export interface ReportDeliveryDraftOutput {
  status: "draft";
  mode: "local" | "gmail-draft";
  artifactPath: string;
  artifactPaths: string[];
}

export function registerReportOrchestrationTools(registry: ToolRegistryLike): void {
  registry.register<ReportResolveProfileInput, ReportResolveProfileOutput>({
    id: "report.resolve-profile",
    actionType: "workspace-write",
    requiredAllowlist: ["report:resolve-profile", "filesystem:read", "filesystem:workspace-write"],
    description: "Resolve a report order into an assembly contract and store the order artifact.",
    target: (input) => input.profileId ?? "report profile",
    describeResult: (result) => result.profileId,
    handler: async (input, context) => resolveReportProfilePrimitive(input, context)
  });

  registry.register<ReportOpsMeasurementRouterInput, ReportOpsMeasurementRouterOutput>({
    id: "report.reportops-measurement-router",
    actionType: "workspace-write",
    requiredAllowlist: ["report:measurement-router", "filesystem:read", "filesystem:workspace-write"],
    description: "Build the ReportOps measurement-to-section routing plan.",
    target: (input) => input.profileId ?? "report measurements",
    describeResult: (result) => result.plan,
    handler: async (input, context) => routeReportOpsMeasurementsPrimitive(input, context)
  });

  registry.register<ReportQueueSectionsInput, ReportQueueSectionsOutput>({
    id: "report.queue-sections",
    actionType: "workflow-control",
    requiredAllowlist: ["report:queue-sections", "coordinator:queue", "filesystem:workspace-write"],
    description: "Queue report section producer workflows and store the child-run manifest.",
    target: (input) => input.assemblyPath ?? "report/assembly.json",
    describeResult: (result) => `${result.queuedRunIds.length} run(s)`,
    handler: async (input, context) => queueReportSectionsPrimitive(input, context)
  });

  registry.register<ReportCollectSectionsInput, ReportCollectSectionsOutput>({
    id: "report.collect-sections",
    actionType: "workflow-control",
    requiredAllowlist: ["report:collect-sections", "filesystem:read", "filesystem:workspace-write"],
    description: "Wait for queued section workflows and collect report section artifacts.",
    target: (input) => input.childRunsPath ?? "report/child-runs.json",
    describeResult: (result) => `${result.sectionCount} section(s)`,
    handler: async (input, context) => collectReportSectionsPrimitive(input, context)
  });

  registry.register<ReportRenderInput, ReportRenderOutput>({
    id: "report.render",
    actionType: "workspace-write",
    requiredAllowlist: ["report:render-html", "report:print-pdf", "report:verify", "filesystem:read", "filesystem:workspace-write"],
    description: "Render report data, HTML, summary, verification, and optional PDF artifacts.",
    target: (input) => input.assemblyPath ?? "report/assembly.json",
    describeResult: (result) => result.status,
    handler: async (input, context) => renderReportPrimitive(input, context)
  });

  registry.register<ReportDeliveryDraftInput, ReportDeliveryDraftOutput>({
    id: "report.delivery-draft",
    actionType: "workspace-write",
    requiredAllowlist: ["report:delivery-draft", "filesystem:workspace-write"],
    description: "Create a local delivery draft artifact for the rendered report.",
    target: (input) => input.assemblyPath ?? "report/assembly.json",
    describeResult: (result) => result.mode,
    handler: async (input, context) => createReportDeliveryDraftPrimitive(input, context)
  });
}

async function resolveReportProfilePrimitive(input: ReportResolveProfileInput, context: ToolHandlerContext): Promise<ReportResolveProfileOutput> {
  const order = input.order ?? await readOptionalJsonArtifact(context, input.orderArtifactPath ?? "orders/order.json") ?? {};
  const profileId = input.profileId ?? stringFromToolUnknown(readToolPath(order, "review.reportProfile"));
  const profiles = reportopsReportProfiles().map((profile) => profile.id === profileId && input.templateUrl
    ? {
        ...profile,
        template: {
          ...profile.template,
          templateUrl: input.templateUrl,
          templateId: input.templateId ?? profile.template.templateId,
          templateArtifact: input.templateArtifact
        }
      }
    : profile);
  const assembly = resolveReportProfile({
    order,
    profiles,
    profileId,
    receivedAt: input.receivedAt
  });
  const orderArtifactPath = input.orderArtifactPath ?? "orders/order.json";
  const assemblyPath = input.assemblyPath ?? "report/assembly.json";
  await writeJsonArtifact(context, orderArtifactPath, order);
  const sourceArtifactPath = assembly.request.sourceArtifact;
  if (sourceArtifactPath && sourceArtifactPath !== orderArtifactPath) {
    await writeJsonArtifact(context, sourceArtifactPath, order);
  }
  await writeJsonArtifact(context, assemblyPath, assembly);
  const artifactPaths = Array.from(new Set([
    orderArtifactPath,
    ...(sourceArtifactPath && sourceArtifactPath !== orderArtifactPath ? [sourceArtifactPath] : []),
    assemblyPath
  ]));
  return {
    profileId: assembly.profile.id,
    requestId: assembly.request.requestId,
    assemblyPath,
    orderArtifactPath,
    artifactPaths
  };
}

async function routeReportOpsMeasurementsPrimitive(input: ReportOpsMeasurementRouterInput, context: ToolHandlerContext): Promise<ReportOpsMeasurementRouterOutput> {
  const order = await readJsonArtifact(context, input.orderArtifactPath ?? "orders/order.json");
  const assembly = await readJsonArtifact<Record<string, unknown>>(context, input.assemblyPath ?? "report/assembly.json");
  const profileId = input.profileId ?? stringFromToolUnknown(readToolPath(assembly, "profile.id"));
  const profile = reportopsReportProfiles().find((candidate) => candidate.id === profileId);
  if (!profile) {
    throw new Error(`Report profile not found for measurement routing: ${profileId ?? "unknown"}.`);
  }
  const measurementPlan = buildReportOpsMeasurementPlan({
    order,
    profile,
    availableArtifacts: input.availableArtifacts ?? await context.workspace.listArtifacts(context.run)
  });
  const artifactPath = input.outputPath ?? "report/measurement-plan.json";
  await writeJsonArtifact(context, artifactPath, measurementPlan);
  return {
    plan: measurementPlan.plan,
    profileId: measurementPlan.profileId,
    artifactPath,
    artifactPaths: [artifactPath]
  };
}

async function queueReportSectionsPrimitive(input: ReportQueueSectionsInput, context: ToolHandlerContext): Promise<ReportQueueSectionsOutput> {
  if (!context.coordinator) {
    throw new Error("Report section queueing requires coordinator runtime support.");
  }
  const assembly = await readJsonArtifact(context, input.assemblyPath ?? "report/assembly.json") as Parameters<typeof queueReportSectionRuns>[0];
  const sectionRepoPath = await reportSectionRepoPath(context);
  const manifestPath = input.manifestPath ?? "report/child-runs.json";
  const queueSection = async (section: QueueReportSectionInput): Promise<{ runId: string }> => {
    const queued = await (context.coordinator!.queueWorkflowRun ?? context.coordinator!.queueFromRequest).call(context.coordinator, {
      projectName: section.title,
      projectPath: sectionRepoPath,
      repoPath: sectionRepoPath,
      request: reportSectionWorkflowRequest(section, assembly),
      workflowTemplateId: section.workflowTemplateId,
      inputArtifacts: section.inputArtifacts,
      metadata: {
        source: "report.queue-sections",
        reportRunId: context.run.id,
        sectionId: section.sectionId,
        inputArtifacts: section.inputArtifacts
      }
    });
    return { runId: queued.runId };
  };
  const getRunStatus = context.coordinator.getRunStatus;
  const readRunArtifact = context.coordinator.readRunArtifact;
  const dependencyAwareQueueing = (input.failureBehavior === "block-required" || input.failureBehavior === "fail")
    && getRunStatus
    && readRunArtifact;
  const manifest = dependencyAwareQueueing
    ? await queueReportSectionRunsWithDependencies(assembly, queueSection, {
        getRunStatus,
        readRunArtifact,
        writeManifest: async (manifestUpdate) => {
          await context.workspace.writeArtifact(context.run, manifestPath, renderChildRunManifestJson(manifestUpdate));
        }
      })
    : await queueReportSectionRuns(assembly, queueSection);
  await context.workspace.writeArtifact(context.run, manifestPath, renderChildRunManifestJson(manifest));
  return {
    manifestPath,
    manifest,
    queuedRunIds: manifest.records.map((record) => record.runId).filter((value): value is string => Boolean(value)),
    artifactPaths: [manifestPath]
  };
}

async function queueReportSectionRunsWithDependencies(
  assembly: Parameters<typeof queueReportSectionRuns>[0],
  queueRun: (input: QueueReportSectionInput) => Promise<{ runId: string }>,
  options: {
    getRunStatus: (runId: string) => Promise<ChildRunStatus>;
    readRunArtifact: (runId: string, artifactPath: string) => Promise<unknown>;
    writeManifest: (manifest: ReportChildRunManifest) => Promise<void>;
    timeoutMs?: number;
    pollIntervalMs?: number;
  }
): Promise<ReportChildRunManifest> {
  const recordsBySection = new Map<string, ReportChildRunRecord>();
  const pending = new Set(assembly.sections.map((section) => section.id));
  const timeoutMs = Math.max(0, options.timeoutMs ?? 3600000);
  const pollIntervalMs = Math.max(250, options.pollIntervalMs ?? 2000);
  const deadline = Date.now() + timeoutMs;

  const currentManifest = (): ReportChildRunManifest => ({
    schemaVersion: "report.child-runs.v1",
    requestId: assembly.request.requestId,
    profileId: assembly.profile.id,
    records: assembly.sections
      .map((section) => recordsBySection.get(section.id))
      .filter((record): record is ReportChildRunRecord => Boolean(record))
  });

  while (pending.size > 0) {
    let progressed = false;
    for (const section of assembly.sections) {
      if (!pending.has(section.id)) {
        continue;
      }
      const dependencyState = reportSectionDependencyState(section.dependsOn, recordsBySection);
      if (dependencyState === "waiting") {
        continue;
      }
      pending.delete(section.id);
      progressed = true;
      if (dependencyState === "blocked") {
        recordsBySection.set(section.id, {
          sectionId: section.id,
          title: section.title,
          required: section.required,
          dependsOn: section.dependsOn,
          producerMode: section.producer.mode,
          workflowTemplateId: section.producer.workflowTemplateId,
          artifactPath: section.outputContract.sectionJsonPath,
          status: "blocked",
          terminal: true
        });
        continue;
      }
      if (section.producer.mode !== "workflow-run") {
        recordsBySection.set(section.id, {
          sectionId: section.id,
          title: section.title,
          required: section.required,
          dependsOn: section.dependsOn,
          producerMode: section.producer.mode,
          artifactPath: section.producer.artifactPath,
          status: "skipped",
          terminal: true
        });
        continue;
      }
      if (!section.producer.workflowTemplateId) {
        throw new Error(`Section ${section.id} is missing workflowTemplateId.`);
      }
      const dependencySections = await reportDependencySections(section.dependsOn, recordsBySection, options.readRunArtifact);
      const queued = section.producer.runId
        ? { runId: section.producer.runId }
        : await queueRun({
            sectionId: section.id,
            title: section.title,
            workflowTemplateId: section.producer.workflowTemplateId,
            request: section.producer.workflowRequest ?? `Produce report section ${section.title}.`,
            inputArtifacts: section.producer.inputArtifacts,
            dependencySections
          });
      recordsBySection.set(section.id, {
        sectionId: section.id,
        title: section.title,
        required: section.required,
        dependsOn: section.dependsOn,
        producerMode: section.producer.mode,
        workflowTemplateId: section.producer.workflowTemplateId,
        runId: queued.runId,
        artifactPath: section.outputContract.sectionJsonPath,
        status: "queued",
        terminal: false
      });
    }

    let manifest = currentManifest();
    await options.writeManifest(manifest);
    if (pending.size === 0) {
      return manifest;
    }
    if (!progressed) {
      if (Date.now() >= deadline) {
        for (const section of assembly.sections.filter((candidate) => pending.has(candidate.id))) {
          pending.delete(section.id);
          recordsBySection.set(section.id, {
            sectionId: section.id,
            title: section.title,
            required: section.required,
            dependsOn: section.dependsOn,
            producerMode: section.producer.mode,
            workflowTemplateId: section.producer.workflowTemplateId,
            artifactPath: section.outputContract.sectionJsonPath,
            status: "blocked",
            terminal: true
          });
        }
        return currentManifest();
      }
      await delayReportTool(Math.min(pollIntervalMs, Math.max(0, deadline - Date.now())));
    }
    manifest = await waitForReportSectionRuns(manifest, options.getRunStatus);
    for (const record of manifest.records) {
      recordsBySection.set(record.sectionId, record);
    }
    await options.writeManifest(currentManifest());
  }

  return currentManifest();
}

function reportSectionDependencyState(dependsOn: string[], recordsBySection: Map<string, ReportChildRunRecord>): "ready" | "waiting" | "blocked" {
  if (dependsOn.length === 0) {
    return "ready";
  }
  const dependencyRecords = dependsOn.map((sectionId) => recordsBySection.get(sectionId));
  if (dependencyRecords.some((record) => !record || !record.terminal)) {
    return "waiting";
  }
  return dependencyRecords.every((record) => record?.status === "completed" || record?.status === "skipped")
    ? "ready"
    : "blocked";
}

async function reportDependencySections(
  dependsOn: string[],
  recordsBySection: Map<string, ReportChildRunRecord>,
  readRunArtifact: (runId: string, artifactPath: string) => Promise<unknown>
): Promise<ReportDependencySectionInput[]> {
  const sections: ReportDependencySectionInput[] = [];
  for (const sectionId of dependsOn) {
    const record = recordsBySection.get(sectionId);
    if (!record?.runId || record.status !== "completed") {
      continue;
    }
    const artifactPath = record.artifactPath ?? "final/report-section.json";
    const artifact = await readRunArtifact(record.runId, artifactPath).catch(() => undefined);
    sections.push(reportDependencySectionFromArtifact(record, artifact));
  }
  return sections;
}

async function reportSectionRepoPath(context: ToolHandlerContext): Promise<string> {
  const sourceManifest = await readOptionalJsonArtifact(context, "source/source-manifest.json") as { rootPath?: unknown } | undefined;
  if (typeof sourceManifest?.rootPath === "string" && sourceManifest.rootPath.trim()) {
    return sourceManifest.rootPath;
  }
  const quarantinePath = workspaceAbsolutePath(context, "source/quarantine");
  try {
    await fs.access(quarantinePath);
    return quarantinePath;
  } catch {
    return context.run.repoPath;
  }
}

function reportSectionWorkflowRequest(section: QueueReportSectionInput, assembly: unknown): string {
  const subjectName = stringFromToolUnknown(readToolPath(assembly, "request.subject.name"));
  const subjectUrl = stringFromToolUnknown(readToolPath(assembly, "request.subject.url"));
  const subjectHost = reportSectionAuthorizedHostFromUrl(subjectUrl);
  const profileId = stringFromToolUnknown(readToolPath(assembly, "profile.id"));
  const inputArtifacts = Array.isArray(section.inputArtifacts) ? section.inputArtifacts.filter((artifact): artifact is string => typeof artifact === "string") : [];
  const request = reportSectionReadOnlyRequest(section.request, section.workflowTemplateId);
  const dependencyContext = reportSectionDependencyContext(section.dependencySections);
  const accessContext = reportSectionAccessContext(section, assembly);
  return [
    `Report section ID: ${section.sectionId}`,
    `Report section title: ${section.title}`,
    profileId ? `Report profile: ${profileId}` : undefined,
    subjectName ? `Subject: ${subjectName}` : undefined,
    subjectUrl ? `Subject URL: ${subjectUrl}` : undefined,
    section.workflowTemplateId === "security-pentest-lite" && subjectHost ? `Authorized hosts: ${subjectHost}` : undefined,
    inputArtifacts.length > 0 ? `Use available parent report artifacts: ${inputArtifacts.join(", ")}` : undefined,
    accessContext,
    dependencyContext,
    "",
    request
  ].filter((line) => line !== undefined).join("\n");
}

function reportSectionAccessContext(section: QueueReportSectionInput, assembly: unknown): string | undefined {
  if (section.workflowTemplateId !== "browser-qa" && section.workflowTemplateId !== "ux-audit") {
    return undefined;
  }
  const loginUrl = stringFromToolUnknown(readToolPath(assembly, "request.sourcePayload.product.loginUrl"))
    ?? stringFromToolUnknown(readToolPath(assembly, "request.subject.url"));
  const hasTestAccount = Boolean(toolRecord(readToolPath(assembly, "request.sourcePayload.access.testAccount")));
  const uxViewports = reportSectionUxViewportLabels(assembly);
  if (!loginUrl && !hasTestAccount) {
    return uxViewports.length > 0 ? `UX review viewport: ${uxViewports.join(", ")}` : undefined;
  }
  const lines = [
    "Authenticated UX scope:",
    loginUrl ? `- Start at login URL: ${loginUrl}` : undefined,
    uxViewports.length > 0 ? `- UX review viewport: ${uxViewports.join(", ")}` : undefined,
    hasTestAccount ? "- Use the test account in orders/order.json at access.testAccount. Do not include passwords, tokens, UIDs, or raw credential values in report output." : undefined,
    "- Capture both the logged-out entry screen and at least one meaningful authenticated in-app screen or flow. If authentication cannot be completed, record the exact customer-facing blocker and mark the relevant checklist item warn or fail."
  ];
  return lines.filter((line): line is string => Boolean(line)).join("\n");
}

function reportSectionUxViewportLabels(assembly: unknown): string[] {
  const raw = readToolPath(assembly, "request.sourcePayload.review.ux.viewports")
    ?? readToolPath(assembly, "request.sourcePayload.review.ux.viewport")
    ?? readToolPath(assembly, "request.sourcePayload.uxViewports")
    ?? readToolPath(assembly, "request.sourcePayload.uxViewport");
  const values = Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : [];
  return [...new Set(values.flatMap((value) => {
    if (typeof value !== "string") {
      return [];
    }
    const normalized = value.trim().toLowerCase();
    if (normalized === "mobile") return ["mobile"];
    if (normalized === "desktop") return ["desktop"];
    if (normalized === "both" || normalized === "desktop-mobile" || normalized === "desktop_and_mobile") return ["desktop", "mobile"];
    return [];
  }))];
}

function reportDependencySectionFromArtifact(record: ReportChildRunRecord, artifact: unknown): ReportDependencySectionInput {
  const artifactRecord = toolRecord(artifact) ?? {};
  return {
    sectionId: record.sectionId,
    title: stringFromToolUnknown(artifactRecord.title) ?? record.title,
    runId: record.runId,
    artifactPath: record.artifactPath,
    status: stringFromToolUnknown(artifactRecord.status) ?? record.status,
    summary: stringFromToolUnknown(artifactRecord.summary),
    findings: arrayToolRecords(artifactRecord.findings).slice(0, 8).map((finding) => ({
      severity: stringFromToolUnknown(finding.severity),
      title: stringFromToolUnknown(finding.title),
      detail: stringFromToolUnknown(finding.detail),
      recommendation: stringFromToolUnknown(finding.recommendation)
    })),
    scores: arrayToolRecords(artifactRecord.scores).slice(0, 8).map((score) => ({
      dimension: stringFromToolUnknown(score.dimension),
      label: stringFromToolUnknown(score.label),
      score: numberFromToolUnknown(score.score),
      rationale: stringFromToolUnknown(score.rationale)
    }))
  };
}

function reportSectionDependencyContext(sections: ReportDependencySectionInput[] | undefined): string | undefined {
  if (!sections || sections.length === 0) {
    return undefined;
  }
  const lines = ["Completed dependency sections to synthesize from:"];
  for (const section of sections) {
    lines.push(`- ${section.title} (${section.sectionId}) status: ${section.status ?? "completed"}${section.runId ? `, run: ${section.runId}` : ""}`);
    if (section.summary) {
      lines.push(`  Summary: ${truncateToolText(section.summary, 700)}`);
    }
    if (section.scores && section.scores.length > 0) {
      lines.push(`  Scores: ${section.scores.map((score) => `${score.dimension ?? score.label ?? "score"} ${score.score ?? "n/a"}`).join("; ")}`);
    }
    if (section.findings && section.findings.length > 0) {
      lines.push("  Findings:");
      for (const finding of section.findings.slice(0, 5)) {
        lines.push(`  - ${finding.severity ?? "info"}: ${truncateToolText(finding.title ?? finding.detail ?? "Finding", 240)}${finding.recommendation ? ` Recommendation: ${truncateToolText(finding.recommendation, 240)}` : ""}`);
      }
    }
  }
  lines.push("Use these completed dependency sections for read-only synthesis. Do not propose repository edits or modify files.");
  return lines.join("\n");
}

function reportSectionReadOnlyRequest(request: string, workflowTemplateId: string): string {
  if (workflowTemplateId !== "single-agent-analysis") {
    return request;
  }
  return request
    .replace(/\breport\.risk-fix-order\b/g, "report.risk-priority-summary")
    .replace(/\bfix\s+order\b/gi, "priority order");
}

function reportSectionAuthorizedHostFromUrl(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  try {
    return new URL(value).hostname;
  } catch {
    return undefined;
  }
}

function arrayToolRecords(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => Boolean(toolRecord(item))) : [];
}

function numberFromToolUnknown(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function truncateToolText(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }
  return `${value.slice(0, Math.max(0, maxLength - 1)).trimEnd()}...`;
}

async function collectReportSectionsPrimitive(input: ReportCollectSectionsInput, context: ToolHandlerContext): Promise<ReportCollectSectionsOutput> {
  if (!context.coordinator?.getRunStatus || !context.coordinator.readRunArtifact) {
    throw new Error("Report section collection requires coordinator run status and artifact readers.");
  }
  const assembly = await readJsonArtifact(context, input.assemblyPath ?? "report/assembly.json");
  let manifest = await readJsonArtifact<ReportChildRunManifest>(context, input.childRunsPath ?? "report/child-runs.json");
  const timeoutMs = Math.max(0, input.timeoutMs ?? 0);
  const pollIntervalMs = Math.max(250, input.pollIntervalMs ?? 2000);
  const deadline = Date.now() + timeoutMs;
  do {
    manifest = await waitForReportSectionRuns(manifest, (runId) => context.coordinator!.getRunStatus!(runId));
    if (manifest.records.every((record) => record.terminal)) {
      break;
    }
    if (Date.now() >= deadline) {
      break;
    }
    await delayReportTool(Math.min(pollIntervalMs, Math.max(0, deadline - Date.now())));
  } while (Date.now() < deadline);
  await writeJsonArtifact(context, input.childRunsPath ?? "report/child-runs.json", manifest);
  const sections = await collectReportSectionArtifacts({
    assembly: assembly as Parameters<typeof collectReportSectionArtifacts>[0]["assembly"],
    manifest,
    readArtifact: async ({ runId, path: artifactPath }) => {
      if (runId) {
        return context.coordinator!.readRunArtifact!(runId, artifactPath);
      }
      return readJsonArtifact(context, artifactPath);
    }
  });
  const sectionIndexPath = input.outputPath ?? "report/section-index.json";
  await writeJsonArtifact(context, sectionIndexPath, sections);
  return {
    sectionIndexPath,
    sectionCount: sections.length,
    artifactPaths: [input.childRunsPath ?? "report/child-runs.json", sectionIndexPath]
  };
}

async function renderReportPrimitive(input: ReportRenderInput, context: ToolHandlerContext): Promise<ReportRenderOutput> {
  const assembly = await readJsonArtifact<Record<string, unknown>>(context, input.assemblyPath ?? "report/assembly.json");
  const sections = await readJsonArtifact<unknown[]>(context, input.sectionIndexPath ?? "report/section-index.json");
  const measurementPlan = await readJsonArtifact(context, input.measurementPlanPath ?? "report/measurement-plan.json").catch(() => undefined);
  if (input.templateUrl || input.templateArtifact) {
    const profile = toolRecord(assembly.profile) ?? {};
    const template = toolRecord(profile.template) ?? {};
    profile.template = {
      ...template,
      ...(input.templateUrl ? { templateUrl: input.templateUrl } : {}),
      ...(input.templateArtifact ? { templateArtifact: input.templateArtifact } : {})
    };
    assembly.profile = profile;
  }
  const written = await writeReportArtifacts(context.workspace, context.run, assembly, sections, {
    includePdf: input.includePdf ?? true,
    measurementPlan
  });
  if (written.verification.status !== "passed") {
    throw new Error(`Report verification failed: ${written.verification.findings.join("; ") || "unknown verification failure"}`);
  }
  return {
    status: written.verification.status,
    reportDataPath: written.paths.reportDataPath,
    publicDataPath: written.paths.publicDataPath,
    htmlPath: written.paths.htmlPath,
    pdfPath: written.paths.pdfPath,
    pdfTextPath: written.paths.pdfTextPath,
    summaryPath: written.paths.summaryPath,
    verificationPath: written.paths.verificationPath,
    artifactPaths: [
      written.paths.reportDataPath,
      written.paths.publicDataPath,
      written.paths.htmlPath,
      written.paths.summaryPath,
      written.paths.verificationPath,
      ...(written.paths.pdfTextPath ? [written.paths.pdfTextPath] : []),
      ...(written.paths.pdfPath ? [written.paths.pdfPath] : [])
    ]
  };
}

async function createReportDeliveryDraftPrimitive(input: ReportDeliveryDraftInput, context: ToolHandlerContext): Promise<ReportDeliveryDraftOutput> {
  const assembly = await readJsonArtifact(context, input.assemblyPath ?? "report/assembly.json");
  const draft = buildReportDeliveryDraft({
    assembly,
    mode: input.mode
  });
  const artifactPath = input.draftPath ?? "delivery/draft.json";
  await context.workspace.writeArtifact(context.run, artifactPath, renderLocalDeliveryDraftArtifact(draft));
  return {
    status: "draft",
    mode: draft.mode,
    artifactPath,
    artifactPaths: [artifactPath]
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

function delayReportTool(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
