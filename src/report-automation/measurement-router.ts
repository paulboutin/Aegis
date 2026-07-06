import fs from "node:fs/promises";
import path from "node:path";

import { ReportProfileDefinition } from "./orchestration";
import {
  REPORTOPS_MEASUREMENT_CATALOG,
  ReportOpsMeasurementDefinition,
  ReportOpsReportPlan,
  reportopsMeasurementsForPlan
} from "./reportops-measurements";

export interface ReportOpsMeasurementPlanMeasurement {
  id: string;
  label: string;
  dimension: ReportOpsMeasurementDefinition["dimension"];
  owningRole: string;
  primaryArtifacts: string[];
  reusableArtifact?: string;
  availableArtifacts: string[];
  missingArtifacts: string[];
  description: string;
}

export interface ReportOpsMeasurementPlanSection {
  sectionId: string;
  title: string;
  required: boolean;
  workflowTemplateId?: string;
  dependsOn: string[];
  inputArtifacts: string[];
  measurementIds: string[];
  measurements: ReportOpsMeasurementPlanMeasurement[];
}

export interface ReportOpsMeasurementPlan {
  schemaVersion: "report.measurement-plan.v1";
  generatedAt: string;
  orderId: string;
  plan: ReportOpsReportPlan;
  profileId: string;
  profileLabel: string;
  noDuplicateScanRule: string;
  availableArtifacts: string[];
  missingArtifactCount: number;
  sections: ReportOpsMeasurementPlanSection[];
  unassignedMeasurements: ReportOpsMeasurementPlanMeasurement[];
  warnings: string[];
}

export function buildReportOpsMeasurementPlan(input: {
  order: unknown;
  profile: ReportProfileDefinition;
  availableArtifacts?: string[];
  generatedAt?: string;
}): ReportOpsMeasurementPlan {
  const order = asRecord(input.order);
  const plan = normalizeReportOpsPlan(stringAt(order, ["review", "plan"]) ?? stringAt(order, ["plan"]));
  const availableArtifacts = Array.from(new Set(input.availableArtifacts ?? [])).sort();
  const availableArtifactSet = new Set(availableArtifacts);
  const catalogById = new Map(REPORTOPS_MEASUREMENT_CATALOG.map((measurement) => [measurement.id, measurement]));
  const assignedMeasurementIds = new Set<string>();
  const warnings: string[] = [];
  const sections = input.profile.sections.map((section) => {
    const measurementIds = extractMeasurementIds(section.producer.workflowRequest);
    const measurements = measurementIds.flatMap((measurementId) => {
      const definition = catalogById.get(measurementId);
      if (!definition) {
        warnings.push(`Section ${section.id} references unknown measurement ${measurementId}.`);
        return [];
      }
      if (!definition.plans.includes(plan)) {
        warnings.push(`Section ${section.id} references measurement ${measurementId}, which is not configured for ${plan}.`);
      }
      assignedMeasurementIds.add(measurementId);
      return [measurementPlanMeasurement(definition, availableArtifactSet)];
    });
    return {
      sectionId: section.id,
      title: section.title,
      required: section.required,
      workflowTemplateId: section.producer.workflowTemplateId,
      dependsOn: section.dependsOn,
      inputArtifacts: section.producer.inputArtifacts,
      measurementIds,
      measurements
    };
  });
  const unassignedMeasurements = reportopsMeasurementsForPlan(plan)
    .filter((measurement) => !assignedMeasurementIds.has(measurement.id))
    .map((measurement) => measurementPlanMeasurement(measurement, availableArtifactSet));

  for (const measurement of unassignedMeasurements) {
    warnings.push(`Measurement ${measurement.id} is configured for ${plan} but is not assigned to a profile section.`);
  }

  return {
    schemaVersion: "report.measurement-plan.v1",
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    orderId: stringAt(order, ["orderId"]) ?? stringAt(order, ["id"]) ?? "unknown-order",
    plan,
    profileId: input.profile.id,
    profileLabel: input.profile.label,
    noDuplicateScanRule: "Use source/quarantine, source/source-manifest, quality/preflight, sandbox, and database artifacts before rereading source files.",
    availableArtifacts,
    missingArtifactCount: [...sections.flatMap((section) => section.measurements), ...unassignedMeasurements]
      .reduce((count, measurement) => count + measurement.missingArtifacts.length, 0),
    sections,
    unassignedMeasurements,
    warnings
  };
}

export async function writeReportOpsMeasurementPlanArtifact(input: {
  measurementPlan: ReportOpsMeasurementPlan;
  outputDir: string;
  artifactPath?: string;
}): Promise<{ artifactPath: string }> {
  const artifactPath = input.artifactPath ?? path.join(input.outputDir, "report", "measurement-plan.json");
  await fs.mkdir(path.dirname(artifactPath), { recursive: true });
  await fs.writeFile(artifactPath, `${JSON.stringify(input.measurementPlan, null, 2)}\n`, "utf8");
  return { artifactPath };
}

function measurementPlanMeasurement(
  definition: ReportOpsMeasurementDefinition,
  availableArtifacts: Set<string>
): ReportOpsMeasurementPlanMeasurement {
  const matchingArtifacts = definition.primaryArtifacts.filter((artifact) => availableArtifacts.has(artifact));
  return {
    id: definition.id,
    label: definition.label,
    dimension: definition.dimension,
    owningRole: definition.owningRole,
    primaryArtifacts: definition.primaryArtifacts,
    reusableArtifact: definition.reusableArtifact,
    availableArtifacts: matchingArtifacts,
    missingArtifacts: definition.primaryArtifacts.filter((artifact) => !availableArtifacts.has(artifact)),
    description: definition.description
  };
}

function extractMeasurementIds(workflowRequest: string | undefined): string[] {
  const measurementText = workflowRequest
    ?.split("Cover ReportOps measurements: ")[1]
    ?.split(". Set status")[0]
    ?.replace(/\.$/, "");
  if (!measurementText) {
    return [];
  }
  return measurementText
    .split(", ")
    .map((measurementId) => measurementId.trim())
    .filter(Boolean);
}

function normalizeReportOpsPlan(value: string | undefined): ReportOpsReportPlan {
  if (value === "signal-scan" || value === "launch-audit" || value === "scale-diligence") {
    return value;
  }
  throw new Error(`Unsupported ReportOps report plan: ${value ?? "unknown"}.`);
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
}

function stringAt(record: Record<string, unknown>, pathParts: string[]): string | undefined {
  let current: unknown = record;
  for (const pathPart of pathParts) {
    if (typeof current !== "object" || current === null || !(pathPart in current)) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[pathPart];
  }
  return typeof current === "string" && current.trim().length > 0 ? current.trim() : undefined;
}
