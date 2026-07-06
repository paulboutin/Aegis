import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import {
  buildReportArtifactBundle,
  collectReportSectionArtifacts,
  createReportTemplateRegistry,
  queueReportSectionRuns,
  renderChildRunManifestJson,
  resolveReportProfile,
  waitForReportSectionRuns,
  type QueueReportSectionInput,
  type ReportProfileDefinition
} from "../src/report-automation";

const fixtureDir = path.join(process.cwd(), "tests", "fixtures", "report-automation");

async function readFixture(name: string): Promise<unknown> {
  return JSON.parse(await fs.readFile(path.join(fixtureDir, name), "utf8"));
}

test("report orchestration resolves profile, queues child workflow, waits, and collects sections", async () => {
  const order = await readFixture("reportops-order-signal-scan.json");
  const queuedRequests: QueueReportSectionInput[] = [];
  const profile: ReportProfileDefinition = {
    id: "reportops-signal-scan-v1",
    label: "ReportOps Signal Scan",
    template: {
      renderer: "html-to-pdf",
      templateId: "reportops-report-v1",
      brand: {
        name: "ReportOps",
        primaryColor: "#007a72"
      }
    },
    sections: [
      {
        id: "security-pentest-lite",
        title: "Security Pentest Lite",
        required: true,
        dependsOn: [],
        producer: {
          mode: "workflow-run",
          workflowTemplateId: "security-pentest-lite",
          workflowRequest: "Run scoped pentest-lite and emit final/report-section.json.",
          inputArtifacts: ["source/source-manifest.json"]
        },
        outputContract: {
          sectionJsonPath: "final/report-section.json",
          sectionMarkdownPath: "final/report-section.md"
        }
      },
      {
        id: "ux-readiness",
        title: "UX Readiness",
        required: false,
        dependsOn: [],
        producer: {
          mode: "existing-artifact",
          inputArtifacts: [],
          artifactPath: "fixtures/report-automation/section-blocked-ux.json"
        },
        outputContract: {
          sectionJsonPath: "final/report-section.json",
          sectionMarkdownPath: "final/report-section.md"
        }
      }
    ],
    delivery: {
      mode: "gmail-draft"
    }
  };

  const assembly = resolveReportProfile({ order, profiles: [profile] });
  const queued = await queueReportSectionRuns(assembly, async (input) => {
    queuedRequests.push(input);
    return { runId: "run_child_security" };
  });
  const completed = await waitForReportSectionRuns(queued, async (runId) => ({
    runId,
    status: "completed"
  }));
  const codeQualitySection = await readFixture("section-code-quality.json") as Record<string, unknown>;
  const childSection = {
    ...codeQualitySection,
    sectionId: "wrong-child-section-id",
    title: "Security Pentest Lite"
  };
  const uxSection = await readFixture("section-blocked-ux.json");
  const sections = await collectReportSectionArtifacts({
    assembly,
    manifest: completed,
    readArtifact: async ({ runId, path: artifactPath }) => {
      if (runId === "run_child_security" && artifactPath === "final/report-section.json") {
        return childSection;
      }
      if (artifactPath === "fixtures/report-automation/section-blocked-ux.json") {
        return uxSection;
      }
      throw new Error(`Unexpected artifact read ${runId ?? "local"}:${artifactPath}`);
    }
  });
  const bundle = buildReportArtifactBundle(assembly, sections, {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });

  assert.equal(assembly.request.requestId, "REPORTOPS-2026-0001");
  assert.equal(assembly.request.subject.name, "ExampleCo Labs");
  assert.equal(assembly.delivery.mode, "gmail-draft");
  assert.equal(queuedRequests.length, 1);
  assert.equal(queuedRequests[0]?.workflowTemplateId, "security-pentest-lite");
  assert.equal(queued.records.find((record) => record.sectionId === "ux-readiness")?.status, "skipped");
  assert.equal(completed.records.find((record) => record.sectionId === "security-pentest-lite")?.status, "completed");
  assert.match(renderChildRunManifestJson(completed), /run_child_security/);
  assert.equal(sections.length, 2);
  assert.equal(sections[0]?.sectionId, "security-pentest-lite");
  assert.equal(bundle.reportData.status, "ready");
  assert.match(bundle.html, /Security Pentest Lite/);
  assert.match(bundle.html, /UX Readiness/);
});

test("report profile resolver can apply configurable template registry defaults", () => {
  const profile: ReportProfileDefinition = {
    id: "generic-launch-v1",
    label: "Generic Launch Review",
    template: {
      renderer: "html-to-pdf",
      templateId: "generic-report-v1",
      brand: {
        primaryColor: "#111111"
      }
    },
    sections: [
      {
        id: "summary",
        title: "Summary",
        required: true,
        dependsOn: [],
        producer: {
          mode: "manual",
          inputArtifacts: []
        },
        outputContract: {
          sectionJsonPath: "final/report-section.json",
          sectionMarkdownPath: "final/report-section.md"
        }
      }
    ]
  };
  const registry = createReportTemplateRegistry([
    {
      templateId: "generic-report-v1",
      templateArtifact: "templates/generic/report.html",
      templateUrl: "https://templates.example/report.html",
      brand: {
        name: "Generic Co",
        logoArtifact: "brands/generic/logo.png",
        primaryColor: "#008577"
      }
    }
  ]);

  const assembly = resolveReportProfile({
    order: {
      orderId: "GEN-1",
      reportProfile: "generic-launch-v1",
      subject: {
        name: "Generic Product"
      }
    },
    profiles: [profile],
    templateRegistry: registry,
    receivedAt: "2026-06-07T18:00:00.000Z"
  });

  assert.equal(assembly.profile.template.templateArtifact, "templates/generic/report.html");
  assert.equal(assembly.profile.template.templateUrl, "https://templates.example/report.html");
  assert.equal(assembly.profile.template.brand?.name, "Generic Co");
  assert.equal(assembly.profile.template.brand?.logoArtifact, "brands/generic/logo.png");
  assert.equal(assembly.profile.template.brand?.primaryColor, "#111111");
});

test("report orchestration blocks required child failure and carries optional failure as blocked section", async () => {
  const order = await readFixture("reportops-order-signal-scan.json");
  const requiredProfile: ReportProfileDefinition = {
    id: "reportops-signal-scan-v1",
    label: "ReportOps Signal Scan",
    template: {
      renderer: "html-to-pdf",
      templateId: "reportops-report-v1"
    },
    sections: [
      {
        id: "security-pentest-lite",
        title: "Security Pentest Lite",
        required: true,
        dependsOn: [],
        producer: {
          mode: "workflow-run",
          workflowTemplateId: "security-pentest-lite",
          inputArtifacts: []
        },
        outputContract: {
          sectionJsonPath: "final/report-section.json",
          sectionMarkdownPath: "final/report-section.md"
        }
      }
    ]
  };
  const optionalProfile: ReportProfileDefinition = {
    ...requiredProfile,
    sections: [
      {
        ...requiredProfile.sections[0],
        required: false
      }
    ]
  };
  const requiredAssembly = resolveReportProfile({ order, profiles: [requiredProfile] });
  const optionalAssembly = resolveReportProfile({ order, profiles: [optionalProfile] });
  const requiredQueued = await queueReportSectionRuns(requiredAssembly, async () => ({ runId: "run_required" }));
  const optionalQueued = await queueReportSectionRuns(optionalAssembly, async () => ({ runId: "run_optional" }));
  const requiredFailed = await waitForReportSectionRuns(requiredQueued, async (runId) => ({ runId, status: "failed" }));
  const optionalFailed = await waitForReportSectionRuns(optionalQueued, async (runId) => ({ runId, status: "failed" }));

  await assert.rejects(
    collectReportSectionArtifacts({
      assembly: requiredAssembly,
      manifest: requiredFailed,
      readArtifact: async () => {
        throw new Error("Required artifact should not be read.");
      }
    }),
    /Required report section security-pentest-lite did not complete/
  );

  const optionalSections = await collectReportSectionArtifacts({
    assembly: optionalAssembly,
    manifest: optionalFailed,
    readArtifact: async () => {
      throw new Error("Optional failed artifact should not be read.");
    }
  });

  assert.equal(optionalSections[0]?.status, "blocked");
  assert.equal(optionalSections[0]?.sectionId, "security-pentest-lite");
});

test("report orchestration rejects partial or fallback required section artifacts", async () => {
  const order = await readFixture("reportops-order-signal-scan.json");
  const profile: ReportProfileDefinition = {
    id: "reportops-signal-scan-v1",
    label: "ReportOps Signal Scan",
    template: {
      renderer: "html-to-pdf",
      templateId: "reportops-report-v1"
    },
    sections: [
      {
        id: "code-quality",
        title: "Code Quality Scan",
        required: true,
        dependsOn: [],
        producer: {
          mode: "workflow-run",
          workflowTemplateId: "code-security-qa",
          inputArtifacts: []
        },
        outputContract: {
          sectionJsonPath: "final/report-section.json",
          sectionMarkdownPath: "final/report-section.md"
        }
      }
    ]
  };
  const assembly = resolveReportProfile({ order, profiles: [profile] });
  const queued = await queueReportSectionRuns(assembly, async () => ({ runId: "run_required_partial" }));
  const completed = await waitForReportSectionRuns(queued, async (runId) => ({ runId, status: "completed" }));
  const fallbackSection = await readFixture("section-codeqa-fallback-partial.json");

  await assert.rejects(
    collectReportSectionArtifacts({
      assembly,
      manifest: completed,
      readArtifact: async () => fallbackSection
    }),
    /Required report section code-quality is not production-ready: status is partial/
  );
});

test("report orchestration rejects required section scores without evidence", async () => {
  const order = await readFixture("reportops-order-signal-scan.json");
  const profile: ReportProfileDefinition = {
    id: "reportops-signal-scan-v1",
    label: "ReportOps Signal Scan",
    template: {
      renderer: "html-to-pdf",
      templateId: "reportops-report-v1"
    },
    sections: [
      {
        id: "code-quality",
        title: "Code Quality Scan",
        required: true,
        dependsOn: [],
        producer: {
          mode: "workflow-run",
          workflowTemplateId: "code-security-qa",
          inputArtifacts: []
        },
        outputContract: {
          sectionJsonPath: "final/report-section.json",
          sectionMarkdownPath: "final/report-section.md"
        }
      }
    ]
  };
  const assembly = resolveReportProfile({ order, profiles: [profile] });
  const queued = await queueReportSectionRuns(assembly, async () => ({ runId: "run_required_score_gap" }));
  const completed = await waitForReportSectionRuns(queued, async (runId) => ({ runId, status: "completed" }));
  const section = await readFixture("section-code-quality.json") as Record<string, unknown>;
  section.scores = (section.scores as Array<Record<string, unknown>>).map((score) => ({
    ...score,
    evidenceRefs: []
  }));

  await assert.rejects(
    collectReportSectionArtifacts({
      assembly,
      manifest: completed,
      readArtifact: async () => section
    }),
    /scores lack evidence references: Code/
  );
});

test("report orchestration rejects completed sections derived from failed dependencies", async () => {
  const order = await readFixture("reportops-order-signal-scan.json");
  const profile: ReportProfileDefinition = {
    id: "reportops-signal-scan-v1",
    label: "ReportOps Signal Scan",
    template: {
      renderer: "html-to-pdf",
      templateId: "reportops-report-v1"
    },
    sections: [
      {
        id: "code-quality",
        title: "Code Quality Scan",
        required: true,
        dependsOn: [],
        producer: {
          mode: "workflow-run",
          workflowTemplateId: "code-security-qa",
          inputArtifacts: []
        },
        outputContract: {
          sectionJsonPath: "final/report-section.json",
          sectionMarkdownPath: "final/report-section.md"
        }
      }
    ]
  };
  const assembly = resolveReportProfile({ order, profiles: [profile] });
  const queued = await queueReportSectionRuns(assembly, async () => ({ runId: "run_required_failed_dependency" }));
  const completed = await waitForReportSectionRuns(queued, async (runId) => ({ runId, status: "completed" }));
  const section = {
    ...(await readFixture("section-code-quality.json") as Record<string, unknown>),
    metadata: {
      dependencySections: [
        {
          sectionId: "sandbox-validation",
          status: "failed"
        }
      ]
    }
  };

  await assert.rejects(
    collectReportSectionArtifacts({
      assembly,
      manifest: completed,
      readArtifact: async () => section
    }),
    /failed prerequisite evidence: sandbox-validation:failed/
  );
});

test("report orchestration omits fallback optional section artifacts", async () => {
  const order = await readFixture("reportops-order-signal-scan.json");
  const profile: ReportProfileDefinition = {
    id: "reportops-signal-scan-v1",
    label: "ReportOps Signal Scan",
    template: {
      renderer: "html-to-pdf",
      templateId: "reportops-report-v1"
    },
    sections: [
      {
        id: "code-quality",
        title: "Code Quality Scan",
        required: false,
        dependsOn: [],
        producer: {
          mode: "workflow-run",
          workflowTemplateId: "code-security-qa",
          inputArtifacts: []
        },
        outputContract: {
          sectionJsonPath: "final/report-section.json",
          sectionMarkdownPath: "final/report-section.md"
        }
      }
    ]
  };
  const assembly = resolveReportProfile({ order, profiles: [profile] });
  const queued = await queueReportSectionRuns(assembly, async () => ({ runId: "run_optional_partial" }));
  const completed = await waitForReportSectionRuns(queued, async (runId) => ({ runId, status: "completed" }));
  const sections = await collectReportSectionArtifacts({
    assembly,
    manifest: completed,
    readArtifact: async () => readFixture("section-codeqa-fallback-partial.json")
  });

  assert.equal(sections[0]?.status, "blocked");
  assert.equal(sections[0]?.result, "not_applicable");
  assert.match(sections[0]?.checklist[0]?.note ?? "", /fallback|partial/i);
});
