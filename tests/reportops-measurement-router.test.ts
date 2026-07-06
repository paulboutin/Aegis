import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  buildReportOpsMeasurementPlan,
  reportAutomationAgentProfiles,
  type ReportAutomationAgentProfile,
  reportopsReportProfiles,
  writeReportOpsMeasurementPlanArtifact
} from "../src/report-automation";

test("ReportOps measurement router maps Launch Audit sections to measurement owners and artifact availability", () => {
  const profile = mustProfile("reportops-launch-audit-v1");
  const plan = buildReportOpsMeasurementPlan({
    order: reportopsOrder("REPORTOPS-LAUNCH-ROUTER", "launch-audit"),
    profile,
    availableArtifacts: [
      "orders/order.json",
      "source/source-manifest.json",
      "quality/preflight-summary.json",
      "security/review.json",
      "qa/report.json"
    ],
    generatedAt: "2026-06-07T21:00:00.000Z"
  });

  assert.equal(plan.schemaVersion, "report.measurement-plan.v1");
  assert.equal(plan.plan, "launch-audit");
  assert.equal(plan.profileId, "reportops-launch-audit-v1");
  assert.equal(plan.sections[0].sectionId, "code-quality");
  assert.ok(plan.noDuplicateScanRule.includes("quality/preflight"));
  assert.deepEqual(plan.unassignedMeasurements.map((measurement) => measurement.id), []);
  const quality = plan.sections.find((section) => section.sectionId === "code-quality");
  assert.ok(quality);
  assert.ok(quality.measurementIds.includes("intake.scope-completeness"));
  assert.ok(quality.measurementIds.includes("quality.documentation-posture"));
  assert.ok(quality.measurements.some((measurement) => measurement.owningRole === "code-security-qa:code-quality-reviewer"));
  assert.ok(quality.measurements.some((measurement) => measurement.availableArtifacts.includes("quality/preflight-summary.json")));
  const security = plan.sections.find((section) => section.sectionId === "security");
  assert.ok(security?.measurements.some((measurement) => measurement.id === "security.auth-data-surface"));
  assert.ok(plan.missingArtifactCount > 0);
});

test("ReportOps measurement router assigns intake scope completeness for all report plans", () => {
  const cases = [
    { profileId: "reportops-signal-scan-v1", plan: "signal-scan" },
    { profileId: "reportops-launch-audit-v1", plan: "launch-audit" },
    { profileId: "reportops-scale-diligence-v1", plan: "scale-diligence" }
  ];

  for (const testCase of cases) {
    const plan = buildReportOpsMeasurementPlan({
      order: reportopsOrder(`REPORTOPS-${testCase.plan}`, testCase.plan),
      profile: mustProfile(testCase.profileId),
      availableArtifacts: ["orders/order.json"],
      generatedAt: "2026-06-07T21:00:00.000Z"
    });
    const sectionIds = plan.sections
      .filter((section) => section.measurementIds.includes("intake.scope-completeness"))
      .map((section) => section.sectionId);

    assert.equal(plan.unassignedMeasurements.some((measurement) => measurement.id === "intake.scope-completeness"), false);
    assert.equal(sectionIds.length, 1, `${testCase.profileId} should assign intake scope completeness once`);
    assert.equal(plan.sections.find((section) => section.sectionId === sectionIds[0])?.required, true);
  }
});

test("ReportOps measurement router writes a durable measurement plan artifact", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-measurement-plan-"));
  const measurementPlan = buildReportOpsMeasurementPlan({
    order: reportopsOrder("REPORTOPS-SCALE-ROUTER", "scale-diligence"),
    profile: mustProfile("reportops-scale-diligence-v1"),
    availableArtifacts: [
      "orders/order.json",
      "source/source-manifest.json",
      "quality/preflight-summary.json",
      "sandbox/sandbox-summary.json",
      "database/schema-summary.json"
    ],
    generatedAt: "2026-06-07T21:10:00.000Z"
  });

  const written = await writeReportOpsMeasurementPlanArtifact({ measurementPlan, outputDir: baseDir });
  const stored = JSON.parse(await fs.readFile(written.artifactPath, "utf8")) as { schemaVersion?: string; plan?: string };

  assert.equal(written.artifactPath, path.join(baseDir, "report", "measurement-plan.json"));
  assert.equal(stored.schemaVersion, "report.measurement-plan.v1");
  assert.equal(stored.plan, "scale-diligence");
});

test("ReportOps measurement router rejects unsupported order plans", () => {
  assert.throws(
    () => buildReportOpsMeasurementPlan({
      order: reportopsOrder("REPORTOPS-UNKNOWN", "unknown-plan"),
      profile: mustProfile("reportops-signal-scan-v1")
    }),
    /Unsupported ReportOps report plan/
  );
});

test("report automation agent profiles define reusable role ownership", () => {
  const profiles = reportAutomationAgentProfiles();
  const byRole = new Map(profiles.map((profile) => [profile.role, profile]));

  const expectedRoles: ReportAutomationAgentProfile["role"][] = ["source-intake-agent", "sandbox-builder", "database-inspector", "report-synthesizer"];
  for (const role of expectedRoles) {
    assert.ok(byRole.has(role), `${role} profile exists`);
  }
  assert.ok(byRole.get("source-intake-agent")?.toolAllowlist.includes("source:quarantine-inspect"));
  assert.ok(byRole.get("sandbox-builder")?.outputArtifacts.includes("sandbox/sandbox-summary.json"));
  assert.ok(byRole.get("database-inspector")?.outputArtifacts.includes("database/redaction-check.json"));
  assert.ok(byRole.get("report-synthesizer")?.outputArtifacts.includes("final/report.pdf"));
});

function mustProfile(profileId: string) {
  const profile = reportopsReportProfiles().find((candidate) => candidate.id === profileId);
  assert.ok(profile, `${profileId} profile exists`);
  return profile;
}

function reportopsOrder(orderId: string, plan: string): Record<string, unknown> {
  return {
    schemaVersion: "reportops.order.v1",
    orderId,
    review: {
      plan,
      reportProfile: `reportops-${plan}-v1`
    }
  };
}
