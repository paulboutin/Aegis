import assert from "node:assert/strict";
import test from "node:test";

import {
  buildReportData,
  buildReportPublicData,
  collectReportSectionArtifacts,
  queueReportSectionRuns,
  resolveReportProfile,
  REPORTOPS_MEASUREMENT_CATALOG,
  reportopsMeasurementIdsForPlan,
  reportopsReportProfiles,
  waitForReportSectionRuns
} from "../src/report-automation";

test("ReportOps Launch Audit and Scale Diligence profiles resolve required and optional sections", () => {
  const profiles = reportopsReportProfiles();
  const signal = resolveReportProfile({
    order: reportopsOrder("REPORTOPS-SIGNAL-1", "reportops-signal-scan-v1", "signal-scan"),
    profiles
  });
  const launch = resolveReportProfile({
    order: reportopsOrder("REPORTOPS-LAUNCH-1", "reportops-launch-audit-v1", "launch-audit"),
    profiles
  });
  const scale = resolveReportProfile({
    order: reportopsOrder("REPORTOPS-SCALE-1", "reportops-scale-diligence-v1", "scale-diligence"),
    profiles
  });

  assert.equal(signal.profile.label, "ReportOps Signal Scan");
  assert.deepEqual(signal.sections.map((section) => section.id), ["code-quality", "security-quick-pass", "top-risks", "score-summary"]);
  assert.equal(launch.profile.label, "ReportOps Launch Audit");
  assert.deepEqual(launch.sections.map((section) => section.id), ["code-quality", "security", "ux-readiness", "launch-workflow-risk", "payment-billing"]);
  assert.equal(launch.sections.find((section) => section.id === "payment-billing")?.required, false);
  assert.equal(scale.profile.label, "ReportOps Scale Diligence");
  assert.deepEqual(scale.sections.map((section) => section.id), ["architecture", "security-data-exposure", "ux", "performance", "scale-readiness", "stakeholder-memo", "additional-source"]);
  assert.equal(scale.sections.find((section) => section.id === "additional-source")?.required, false);
});

test("ReportOps measurement catalog covers each plan and profile sections name their measurements", () => {
  const catalogIds = new Set(REPORTOPS_MEASUREMENT_CATALOG.map((measurement) => measurement.id));
  assert.ok(reportopsMeasurementIdsForPlan("signal-scan").includes("quality.documentation-posture"));
  assert.ok(reportopsMeasurementIdsForPlan("signal-scan").includes("security.secrets-and-config"));
  assert.ok(reportopsMeasurementIdsForPlan("launch-audit").includes("ux.readiness"));
  assert.ok(reportopsMeasurementIdsForPlan("scale-diligence").includes("architecture.scale-fit"));

  for (const profile of reportopsReportProfiles()) {
    for (const section of profile.sections) {
      const request = section.producer.workflowRequest ?? "";
      assert.match(request, /existing upstream artifacts before re-reading source files/);
      assert.match(request, /set result separately/i);
      const sectionMeasurements = request
        .split("Cover ReportOps measurements: ")[1]
        ?.split(". Set status")[0]
        .split(", ")
        ?? [];
      assert.ok(sectionMeasurements.length > 0, `${profile.id}:${section.id} should name measurements`);
      for (const measurementId of sectionMeasurements) {
        assert.ok(catalogIds.has(measurementId), `${measurementId} should be in the measurement catalog`);
      }
    }
  }
});

test("ReportOps report profiles produce distinct public report payloads", () => {
  const profiles = reportopsReportProfiles();
  const cases = [
    { orderId: "REPORTOPS-SIGNAL-DISTINCT", profileId: "reportops-signal-scan-v1", plan: "signal-scan", expectedSections: 4 },
    { orderId: "REPORTOPS-LAUNCH-DISTINCT", profileId: "reportops-launch-audit-v1", plan: "launch-audit", expectedSections: 5 },
    { orderId: "REPORTOPS-SCALE-DISTINCT", profileId: "reportops-scale-diligence-v1", plan: "scale-diligence", expectedSections: 7 }
  ];
  const sectionTitleSets: string[] = [];

  for (const testCase of cases) {
    const assembly = resolveReportProfile({
      order: reportopsOrder(testCase.orderId, testCase.profileId, testCase.plan),
      profiles
    });
    const reportData = buildReportData(
      assembly,
      assembly.sections.map((section, index) => profileSpecificReportSection(section.id, section.title, testCase.plan, index)),
      { generatedAt: "2026-06-08T12:00:00.000Z" }
    );
    const publicData = buildReportPublicData(reportData);

    assert.equal(publicData.report.profileId, testCase.profileId);
    assert.equal(publicData.report.sectionCount, testCase.expectedSections);
    assert.equal(publicData.worksheetSections.length, testCase.expectedSections);
    assert.equal(publicData.scorecards.length, testCase.expectedSections);
    sectionTitleSets.push(publicData.worksheetSections.map((section) => section.title).join("|"));
  }

  assert.equal(new Set(sectionTitleSets).size, cases.length);
});

test("ReportOps profile orchestration queues all workflow-backed sections", async () => {
  const assembly = resolveReportProfile({
    order: reportopsOrder("REPORTOPS-LAUNCH-2", "reportops-launch-audit-v1", "launch-audit"),
    profiles: reportopsReportProfiles()
  });
  const queuedWorkflowIds: string[] = [];
  const manifest = await queueReportSectionRuns(assembly, async (input) => {
    queuedWorkflowIds.push(input.workflowTemplateId);
    return { runId: `run_${input.sectionId}` };
  });

  assert.equal(manifest.records.length, 5);
  assert.deepEqual(queuedWorkflowIds, ["code-security-qa", "security-pentest-lite", "ux-audit", "report-synthesizer", "single-agent-analysis"]);

  const scaleAssembly = resolveReportProfile({
    order: reportopsOrder("REPORTOPS-SCALE-2", "reportops-scale-diligence-v1", "scale-diligence"),
    profiles: reportopsReportProfiles()
  });
  const architecture = scaleAssembly.sections.find((section) => section.id === "architecture");
  assert.equal(architecture?.producer.workflowTemplateId, "code-security-qa");
  assert.ok(architecture?.producer.inputArtifacts.includes("source/source-manifest.json"));
  assert.ok(architecture?.producer.inputArtifacts.includes("sandbox/sandbox-summary.json"));
});

test("ReportOps profile required failures block while optional failures become blocked sections", async () => {
  const assembly = resolveReportProfile({
    order: reportopsOrder("REPORTOPS-LAUNCH-3", "reportops-launch-audit-v1", "launch-audit"),
    profiles: reportopsReportProfiles()
  });
  const manifest = await queueReportSectionRuns(assembly, async (input) => ({ runId: `run_${input.sectionId}` }));
  const optionalFailure = await waitForReportSectionRuns(manifest, async (runId) => ({
    runId,
    status: runId === "run_payment-billing" ? "failed" : "completed"
  }));
  const sections = await collectReportSectionArtifacts({
    assembly,
    manifest: optionalFailure,
    readArtifact: async ({ sectionId }) => reportSection(sectionId)
  });
  const requiredFailure = await waitForReportSectionRuns(manifest, async (runId) => ({
    runId,
    status: runId === "run_security" ? "failed" : "completed"
  }));

  assert.equal(sections.find((section) => section.sectionId === "payment-billing")?.status, "blocked");
  await assert.rejects(
    collectReportSectionArtifacts({
      assembly,
      manifest: requiredFailure,
      readArtifact: async ({ sectionId }) => reportSection(sectionId)
    }),
    /Required report section security did not complete/
  );
});

function reportopsOrder(orderId: string, reportProfile: string, plan: string): Record<string, unknown> {
  return {
    schemaVersion: "reportops.order.v1",
    orderId,
    createdAt: "2026-06-07T17:00:00.000Z",
    source: {
      system: "ReportOps",
      channel: "email"
    },
    contact: {
      businessName: "ExampleCo Labs",
      email: "jordan@example.com"
    },
    review: {
      plan,
      reportProfile
    },
    product: {
      appUrl: "https://app.exampleco.example",
      source: {
        repoUrl: "https://github.com/exampleco/app"
      }
    },
    delivery: {
      preferredDelivery: "gmail-draft",
      replyTo: "jordan@example.com"
    }
  };
}

function reportSection(sectionId: string): Record<string, unknown> {
  return {
    schemaVersion: "report.section.v1",
    sectionId,
    title: sectionId,
    status: "completed",
    summary: `${sectionId} completed.`,
    findings: [],
    evidence: [
      {
        id: `${sectionId}-evidence`,
        label: `${sectionId} evidence`,
        artifactPath: `sections/${sectionId}/evidence.json`
      }
    ],
    scores: [],
    checklist: []
  };
}

function profileSpecificReportSection(
  sectionId: string,
  title: string,
  plan: string,
  index: number
): Record<string, unknown> {
  return {
    schemaVersion: "report.section.v1",
    sectionId,
    title,
    status: "completed",
    summary: `${title} completed for ${plan}.`,
    narrative: `${title} reviewed the ${plan} inputs for this profile.`,
    findings: [
      {
        id: `${sectionId}-finding`,
        severity: "medium",
        category: title,
        title: `${title} follow-up`,
        detail: `${plan} found an improvement area in ${title}.`,
        recommendation: `Assign an owner for ${title}.`,
        evidenceRefs: [`${sectionId}-evidence`]
      }
    ],
    evidence: [
      {
        id: `${sectionId}-evidence`,
        label: `${title} evidence`,
        note: `${plan} profile evidence.`
      }
    ],
    scores: [
      {
        dimension: `${plan}-${sectionId}`,
        label: title,
        score: 90 - index,
        rationale: `${title} score for ${plan}.`
      }
    ],
    checklist: [
      {
        label: `${title} reviewed`,
        status: "pass"
      }
    ]
  };
}
