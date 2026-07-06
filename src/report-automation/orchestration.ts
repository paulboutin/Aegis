import {
  ReportAssemblyContract,
  ReportSection,
  reportAssemblyContractSchema,
  reportSectionSchema
} from "./contracts";
import type { SandboxPlanOverrides } from "../sandbox-runner";
import type { ReportTemplateRegistry } from "./template-registry";

export interface ReportProfileDefinition {
  id: string;
  label: string;
  template: ReportAssemblyContract["profile"]["template"];
  scoreModel?: string;
  sections: ReportAssemblyContract["sections"];
  delivery?: Partial<ReportAssemblyContract["delivery"]>;
  outputs?: Partial<ReportAssemblyContract["outputs"]>;
  sandbox?: SandboxPlanOverrides;
}

export interface ReportChildRunRecord {
  sectionId: string;
  title: string;
  required: boolean;
  dependsOn?: string[];
  producerMode: ReportAssemblyContract["sections"][number]["producer"]["mode"];
  workflowTemplateId?: string;
  runId?: string;
  artifactPath?: string;
  status: "queued" | "waiting" | "completed" | "failed" | "blocked" | "skipped";
  terminal: boolean;
}

export interface ReportChildRunManifest {
  schemaVersion: "report.child-runs.v1";
  requestId: string;
  profileId: string;
  records: ReportChildRunRecord[];
}

export interface QueueReportSectionInput {
  sectionId: string;
  title: string;
  workflowTemplateId: string;
  request: string;
  inputArtifacts: string[];
  dependencySections?: ReportDependencySectionInput[];
}

export interface ReportDependencySectionInput {
  sectionId: string;
  title: string;
  runId?: string;
  artifactPath?: string;
  status?: string;
  summary?: string;
  findings?: Array<{ severity?: string; title?: string; detail?: string; recommendation?: string }>;
  scores?: Array<{ dimension?: string; label?: string; score?: number; rationale?: string }>;
}

export interface ReportSectionAcceptanceResult {
  accepted: boolean;
  findings: string[];
}

export interface ChildRunStatus {
  runId: string;
  status: "queued" | "running" | "paused" | "waiting_for_approval" | "completed" | "failed" | "canceled";
}

export function resolveReportProfile(input: {
  order: unknown;
  profiles: ReportProfileDefinition[];
  profileId?: string;
  receivedAt?: string;
  templateRegistry?: ReportTemplateRegistry;
}): ReportAssemblyContract {
  const order = asRecord(input.order);
  const profileId = input.profileId
    ?? stringAt(order, ["review", "reportProfile"])
    ?? stringAt(order, ["reportProfile"]);
  const profile = input.profiles.find((candidate) => candidate.id === profileId);
  if (!profile) {
    throw new Error(`Report profile not found: ${profileId ?? "unknown"}.`);
  }

  return reportAssemblyContractSchema.parse({
    schemaVersion: "report.assembly.v1",
    request: {
      requestId: orderRequestId(order),
      sourceSystem: stringAt(order, ["source", "system"]) ?? stringAt(order, ["sourceSystem"]) ?? "manual",
      sourceType: sourceTypeFromOrder(order),
      receivedAt: stringAt(order, ["createdAt"]) ?? input.receivedAt ?? new Date().toISOString(),
      sourceArtifact: stringAt(order, ["sourceArtifact"]) ?? `orders/${orderRequestId(order)}/order.json`,
      subject: {
        name: stringAt(order, ["contact", "businessName"])
          ?? stringAt(order, ["contact", "name"])
          ?? stringAt(order, ["subject", "name"])
          ?? "Report Subject",
        url: stringAt(order, ["product", "appUrl"]) ?? stringAt(order, ["contact", "companyUrl"]),
        sourceUri: stringAt(order, ["product", "source", "repoUrl"])
      },
      sourcePayload: order
    },
    profile: {
      id: profile.id,
      label: profile.label,
      template: input.templateRegistry?.resolve(profile.template) ?? profile.template,
      scoreModel: profile.scoreModel
    },
    sections: profile.sections,
    delivery: {
      mode: stringAt(order, ["delivery", "preferredDelivery"]) ?? profile.delivery?.mode ?? "artifact-only",
      to: [stringAt(order, ["delivery", "replyTo"]) ?? stringAt(order, ["contact", "email"])].filter((value): value is string => Boolean(value)),
      cc: profile.delivery?.cc ?? [],
      subject: stringAt(order, ["delivery", "subject"]) ?? profile.delivery?.subject,
      bodyTemplate: profile.delivery?.bodyTemplate,
      replyToSourceMessageId: profile.delivery?.replyToSourceMessageId
    },
    outputs: profile.outputs ?? {}
  });
}

function orderRequestId(order: Record<string, unknown>): string {
  return stringAt(order, ["orderId"]) ?? stringAt(order, ["id"]) ?? "manual-report-request";
}

export async function queueReportSectionRuns(
  assembly: ReportAssemblyContract,
  queueRun: (input: QueueReportSectionInput) => Promise<{ runId: string }>
): Promise<ReportChildRunManifest> {
  const records: ReportChildRunRecord[] = [];
  for (const section of assembly.sections) {
    if (section.producer.mode !== "workflow-run") {
      records.push({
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
    const queued = section.producer.runId
      ? { runId: section.producer.runId }
      : await queueRun({
        sectionId: section.id,
        title: section.title,
        workflowTemplateId: section.producer.workflowTemplateId,
        request: section.producer.workflowRequest ?? `Produce report section ${section.title}.`,
        inputArtifacts: section.producer.inputArtifacts
      });
    records.push({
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

  return {
    schemaVersion: "report.child-runs.v1",
    requestId: assembly.request.requestId,
    profileId: assembly.profile.id,
    records
  };
}

export async function waitForReportSectionRuns(
  manifest: ReportChildRunManifest,
  getRunStatus: (runId: string) => Promise<ChildRunStatus>
): Promise<ReportChildRunManifest> {
  const records: ReportChildRunRecord[] = [];
  for (const record of manifest.records) {
    if (!record.runId || record.terminal) {
      records.push(record);
      continue;
    }
    const run = await getRunStatus(record.runId);
    const status = childRecordStatus(run.status);
    records.push({
      ...record,
      status,
      terminal: ["completed", "failed", "blocked"].includes(status)
    });
  }
  return {
    ...manifest,
    records
  };
}

export async function collectReportSectionArtifacts(input: {
  assembly: ReportAssemblyContract;
  manifest: ReportChildRunManifest;
  readArtifact: (input: { runId?: string; path: string; sectionId: string }) => Promise<unknown>;
}): Promise<ReportSection[]> {
  const recordsBySection = new Map(input.manifest.records.map((record) => [record.sectionId, record]));
  const sections: ReportSection[] = [];

  for (const sectionRequest of input.assembly.sections) {
    const record = recordsBySection.get(sectionRequest.id);
    if (record?.status === "completed" || sectionRequest.producer.mode === "existing-artifact") {
      const artifactPath = record?.artifactPath ?? sectionRequest.producer.artifactPath ?? sectionRequest.outputContract.sectionJsonPath;
      if (!artifactPath) {
        throw new Error(`Section ${sectionRequest.id} has no artifact path.`);
      }
      const section = reportSectionSchema.parse(await input.readArtifact({
        runId: record?.runId,
        path: artifactPath,
        sectionId: sectionRequest.id
      }));
      const normalizedSection = reportSectionSchema.parse({
        ...section,
        sectionId: sectionRequest.id,
        title: section.title || sectionRequest.title
      });
      const acceptance = validateReportSectionAcceptance(normalizedSection, {
        required: sectionRequest.required
      });
      if (!acceptance.accepted) {
        if (sectionRequest.required) {
          throw new Error(`Required report section ${sectionRequest.id} is not production-ready: ${acceptance.findings.join(" ")}`);
        }
        sections.push(blockedOptionalSection(sectionRequest, acceptance.findings.join(" ")));
        continue;
      }
      sections.push(normalizedSection);
      continue;
    }

    if (sectionRequest.required) {
      throw new Error(`Required report section ${sectionRequest.id} did not complete.`);
    }
    sections.push(blockedOptionalSection(sectionRequest));
  }

  return sections;
}

export function validateReportSectionAcceptance(
  section: ReportSection,
  options: { required: boolean }
): ReportSectionAcceptanceResult {
  const findings: string[] = [];
  if (options.required && section.status !== "completed") {
    findings.push(`status is ${section.status}; required sections must be completed.`);
  }
  if (!options.required && (section.status === "blocked" || section.status === "failed")) {
    findings.push(`optional section status is ${section.status}.`);
  }

  const publicText = [
    section.summary,
    section.customerNarrative,
    section.customerNarrativeParagraphs?.join("\n"),
    section.narrative,
    ...section.scores.map((score) => score.rationale ?? ""),
    JSON.stringify(section.metadata ?? {})
  ].filter((value): value is string => typeof value === "string").join("\n");
  if (isFallbackReportSectionText(publicText)) {
    findings.push("section output appears to be fallback or deterministic placeholder content.");
  }
  if (isPlaceholderReportSectionText(section.summary)) {
    findings.push("section summary is placeholder content.");
  }

  const artifactEvidenceIds = new Set(section.evidence
    .filter((evidence) => Boolean(evidence.artifactPath || evidence.uri))
    .map((evidence) => evidence.id));
  if (options.required && section.evidence.length === 0) {
    findings.push("required section has no evidence.");
  }

  const materialFindingsWithoutEvidence = section.findings
    .filter((finding) => finding.severity !== "info")
    .filter((finding) => finding.evidenceRefs.length === 0)
    .map((finding) => finding.id);
  if (materialFindingsWithoutEvidence.length > 0) {
    findings.push(`material findings lack evidence references: ${materialFindingsWithoutEvidence.join(", ")}.`);
  }
  const materialFindingsWithoutArtifactEvidence = section.findings
    .filter((finding) => finding.severity !== "info")
    .filter((finding) => finding.evidenceRefs.length > 0 && !finding.evidenceRefs.some((evidenceRef) => artifactEvidenceIds.has(evidenceRef)))
    .map((finding) => finding.id);
  if (materialFindingsWithoutArtifactEvidence.length > 0) {
    findings.push(`material findings lack evidence artifact references: ${materialFindingsWithoutArtifactEvidence.join(", ")}.`);
  }

  const scoresWithoutEvidence = section.scores
    .filter((score) => score.evidenceRefs.length === 0)
    .map((score) => score.dimension);
  if (scoresWithoutEvidence.length > 0) {
    findings.push(`scores lack evidence references: ${scoresWithoutEvidence.join(", ")}.`);
  }
  const scoresWithoutArtifactEvidence = section.scores
    .filter((score) => score.evidenceRefs.length > 0 && !score.evidenceRefs.some((evidenceRef) => artifactEvidenceIds.has(evidenceRef)))
    .map((score) => score.dimension);
  if (scoresWithoutArtifactEvidence.length > 0) {
    findings.push(`scores lack evidence artifact references: ${scoresWithoutArtifactEvidence.join(", ")}.`);
  }

  const materialChecklistWithoutEvidence = section.checklist
    .filter((item) => item.status === "warn" || item.status === "fail")
    .filter((item) => item.evidenceRefs.length === 0)
    .map((item) => item.label);
  if (materialChecklistWithoutEvidence.length > 0) {
    findings.push(`material checklist conclusions lack evidence references: ${materialChecklistWithoutEvidence.join(", ")}.`);
  }
  const materialChecklistWithoutArtifactEvidence = section.checklist
    .filter((item) => item.status === "warn" || item.status === "fail")
    .filter((item) => item.evidenceRefs.length > 0 && !item.evidenceRefs.some((evidenceRef) => artifactEvidenceIds.has(evidenceRef)))
    .map((item) => item.label);
  if (materialChecklistWithoutArtifactEvidence.length > 0) {
    findings.push(`material checklist conclusions lack evidence artifact references: ${materialChecklistWithoutArtifactEvidence.join(", ")}.`);
  }
  const failedDependencies = failedPrerequisiteLabels(section);
  if (failedDependencies.length > 0) {
    findings.push(`section depends on failed prerequisite evidence: ${failedDependencies.join(", ")}.`);
  }

  return {
    accepted: findings.length === 0,
    findings
  };
}

export function renderChildRunManifestJson(manifest: ReportChildRunManifest): string {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

function blockedOptionalSection(sectionRequest: ReportAssemblyContract["sections"][number], reason?: string): ReportSection {
  return reportSectionSchema.parse({
    schemaVersion: "report.section.v1",
    sectionId: sectionRequest.id,
    title: sectionRequest.title,
    status: "blocked",
    result: "not_applicable",
    summary: "Optional section did not complete and was included as blocked.",
    findings: [],
    evidence: [],
    scores: [],
    checklist: [
      {
        label: "Optional section completed",
        status: "not-applicable",
        note: reason ?? "The section did not produce an artifact before report assembly."
      }
    ]
  });
}

function isFallbackReportSectionText(value: string): boolean {
  return /fallback|deterministic placeholder|deterministic evidence|no live model reasoning was performed|enable live models|model-backed .* did not complete|model-backed .* unavailable/i.test(value);
}

function isPlaceholderReportSectionText(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (!normalized) {
    return true;
  }
  if (/^(?:\{|\}|\[|\]|report\.section\.v1|schemaversion|status:\s*(?:completed|failed|fail|pass|watch|partial|blocked))$/.test(normalized)) {
    return true;
  }
  return normalized.includes("report.section.v1") && normalized.length < 80;
}

function failedPrerequisiteLabels(section: ReportSection): string[] {
  const labels = new Set<string>();
  const metadata = section.metadata;
  if (isRecord(metadata)) {
    const dependencies = metadata.dependencySections;
    if (Array.isArray(dependencies)) {
      for (const dependency of dependencies) {
        if (!isRecord(dependency)) {
          continue;
        }
        const status = typeof dependency.status === "string" ? dependency.status : undefined;
        if (status && status !== "completed") {
          const sectionId = typeof dependency.sectionId === "string" ? dependency.sectionId : "dependency";
          labels.add(`${sectionId}:${status}`);
        }
      }
    }
  }
  return [...labels];
}

function childRecordStatus(status: ChildRunStatus["status"]): ReportChildRunRecord["status"] {
  switch (status) {
    case "completed":
      return "completed";
    case "failed":
    case "canceled":
      return "failed";
    case "waiting_for_approval":
    case "paused":
      return "blocked";
    case "queued":
    case "running":
      return "waiting";
  }
}

function sourceTypeFromOrder(order: Record<string, unknown>): ReportAssemblyContract["request"]["sourceType"] {
  const channel = stringAt(order, ["source", "channel"]);
  if (channel === "email" || channel === "webhook" || channel === "manual" || channel === "import") {
    return channel;
  }
  return "manual";
}

function stringAt(record: Record<string, unknown>, pathParts: string[]): string | undefined {
  let current: unknown = record;
  for (const pathPart of pathParts) {
    if (!isRecord(current)) {
      return undefined;
    }
    current = current[pathPart];
  }
  return typeof current === "string" && current.length > 0 ? current : undefined;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error("Report order must be an object.");
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
