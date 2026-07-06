import { z } from "zod";

const recordSchema = z.record(z.unknown());

export const reportSubjectSchema = z.object({
  name: z.string().min(1),
  url: z.string().optional(),
  repoPath: z.string().optional(),
  sourceUri: z.string().optional()
}).passthrough();

export const reportAssemblyRequestSchema = z.object({
  requestId: z.string().min(1),
  sourceSystem: z.string().min(1),
  sourceType: z.enum(["email", "webhook", "manual", "import"]).default("email"),
  receivedAt: z.string().datetime(),
  sourceArtifact: z.string().optional(),
  subject: reportSubjectSchema,
  sourcePayload: recordSchema.optional()
}).strict();

export const reportAssemblyTemplateSchema = z.object({
  renderer: z.enum(["html-to-pdf", "docx-to-pdf", "pdf-overlay"]),
  templateId: z.string().min(1),
  templateArtifact: z.string().optional(),
  templateUrl: z.string().url().optional(),
  brand: z.object({
    name: z.string().optional(),
    logoArtifact: z.string().optional(),
    primaryColor: z.string().optional()
  }).passthrough().optional()
}).strict();

export const reportAssemblyProfileSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  template: reportAssemblyTemplateSchema,
  scoreModel: z.string().optional()
}).strict();

export const reportSectionProducerSchema = z.object({
  mode: z.enum(["workflow-run", "existing-artifact", "manual", "inline"]),
  workflowTemplateId: z.string().optional(),
  workflowRequest: z.string().optional(),
  inputArtifacts: z.array(z.string()).default([]),
  runId: z.string().optional(),
  artifactPath: z.string().optional()
}).strict().superRefine((producer, context) => {
  if (producer.mode === "workflow-run" && !producer.workflowTemplateId) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["workflowTemplateId"],
      message: "workflow-run sections require workflowTemplateId."
    });
  }
  if (producer.mode === "existing-artifact" && !producer.artifactPath) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["artifactPath"],
      message: "existing-artifact sections require artifactPath."
    });
  }
});

export const reportSectionOutputContractSchema = z.object({
  sectionJsonPath: z.string().default("final/report-section.json"),
  sectionMarkdownPath: z.string().default("final/report-section.md"),
  evidenceManifestPath: z.string().optional()
}).strict();

export const reportSectionRequestSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  required: z.boolean(),
  slot: z.string().optional(),
  dependsOn: z.array(z.string()).default([]),
  producer: reportSectionProducerSchema,
  outputContract: reportSectionOutputContractSchema
}).strict();

export const reportDeliverySchema = z.object({
  mode: z.enum(["artifact-only", "email-draft", "gmail-draft", "email-send", "manual"]),
  to: z.array(z.string()).default([]),
  cc: z.array(z.string()).default([]),
  subject: z.string().optional(),
  bodyTemplate: z.string().optional(),
  replyToSourceMessageId: z.string().optional()
}).strict();

export const reportAssemblyOutputsSchema = z.object({
  reportDataPath: z.string().default("report/report-data.json"),
  htmlPath: z.string().default("report/report.html"),
  pdfPath: z.string().default("final/report.pdf"),
  summaryPath: z.string().default("final/summary.md")
}).strict().default({});

export const reportAssemblyContractSchema = z.object({
  schemaVersion: z.literal("report.assembly.v1"),
  request: reportAssemblyRequestSchema,
  profile: reportAssemblyProfileSchema,
  sections: z.array(reportSectionRequestSchema).min(1),
  delivery: reportDeliverySchema,
  outputs: reportAssemblyOutputsSchema
}).strict().superRefine((assembly, context) => {
  const sectionIds = new Set(assembly.sections.map((section) => section.id));
  for (const [index, section] of assembly.sections.entries()) {
    for (const dependencyId of section.dependsOn) {
      if (!sectionIds.has(dependencyId) || dependencyId === section.id) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["sections", index, "dependsOn"],
          message: `Section ${section.id} references unknown or invalid dependency ${dependencyId}.`
        });
      }
    }
  }
});

export const reportFindingSchema = z.object({
  id: z.string().min(1),
  severity: z.enum(["info", "low", "medium", "high", "critical"]),
  category: z.string().optional(),
  title: z.string().min(1),
  detail: z.string(),
  recommendation: z.string(),
  owner: z.string().optional(),
  effort: z.string().optional(),
  scoreImpact: z.string().optional(),
  evidenceRefs: z.array(z.string()).default([])
}).strict();

export const reportEvidenceSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  artifactPath: z.string().optional(),
  uri: z.string().optional(),
  note: z.string().optional()
}).strict();

export const reportScoreSchema = z.object({
  dimension: z.string().min(1),
  score: z.number().min(0).max(100),
  label: z.string().optional(),
  rationale: z.string().optional(),
  evidenceRefs: z.array(z.string()).default([])
}).strict();

export const reportSectionResultSchema = z.enum(["pass", "fail", "watch", "not_applicable"]);

export const reportChecklistItemSchema = z.object({
  label: z.string().min(1),
  status: z.enum(["pass", "warn", "fail", "not-applicable"]),
  note: z.string().optional(),
  evidenceRefs: z.array(z.string()).default([])
}).strict();

export const reportSectionSchema = z.object({
  schemaVersion: z.literal("report.section.v1"),
  sectionId: z.string().min(1),
  title: z.string().min(1),
  status: z.enum(["completed", "partial", "blocked", "failed"]),
  result: reportSectionResultSchema.optional(),
  summary: z.string(),
  narrative: z.string().optional(),
  customerNarrative: z.string().optional(),
  customerNarrativeParagraphs: z.array(z.string()).optional(),
  findings: z.array(reportFindingSchema),
  evidence: z.array(reportEvidenceSchema),
  scores: z.array(reportScoreSchema),
  checklist: z.array(reportChecklistItemSchema).default([]),
  metadata: recordSchema.optional()
}).strict().superRefine((section, context) => {
  const evidenceIds = new Set(section.evidence.map((evidence) => evidence.id));
  for (const [findingIndex, finding] of section.findings.entries()) {
    for (const evidenceRef of finding.evidenceRefs) {
      if (!evidenceIds.has(evidenceRef)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["findings", findingIndex, "evidenceRefs"],
          message: `Finding ${finding.id} references unknown evidence ${evidenceRef}.`
        });
      }
    }
  }
  for (const [scoreIndex, score] of section.scores.entries()) {
    for (const evidenceRef of score.evidenceRefs) {
      if (!evidenceIds.has(evidenceRef)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["scores", scoreIndex, "evidenceRefs"],
          message: `Score ${score.dimension} references unknown evidence ${evidenceRef}.`
        });
      }
    }
  }
  for (const [checklistIndex, item] of section.checklist.entries()) {
    for (const evidenceRef of item.evidenceRefs) {
      if (!evidenceIds.has(evidenceRef)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["checklist", checklistIndex, "evidenceRefs"],
          message: `Checklist item ${item.label} references unknown evidence ${evidenceRef}.`
        });
      }
    }
  }
});

export type ReportAssemblyContract = z.infer<typeof reportAssemblyContractSchema>;
export type ReportSection = z.infer<typeof reportSectionSchema>;
