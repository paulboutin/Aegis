import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { RunRecord } from "../src/shared/types";
import { WorkspaceManager } from "../src/workspace";
import {
  buildReportArtifactBundle,
  buildReportData,
  buildReportPublicData,
  buildPentestLiteReportSection,
  buildReportOpsMeasurementPlan,
  containsInternalReportLanguage,
  containsPublicMarkdownSyntax,
  extractPdfTextFromBuffer,
  printReportHtmlToPdf,
  printReportHtmlToPdfWithDiagnostics,
  reportAssemblyContractSchema,
  reportSectionSchema,
  renderReportHtml,
  renderReportSectionMarkdown,
  resolveReportProfile,
  reportopsReportProfiles,
  verifyReportArtifacts,
  writeReportArtifacts
} from "../src/report-automation";

const fixtureDir = path.join(process.cwd(), "tests", "fixtures", "report-automation");

async function readFixture(name: string): Promise<unknown> {
  return JSON.parse(await fs.readFile(path.join(fixtureDir, name), "utf8"));
}

test("report automation fixtures validate against runtime contracts", async () => {
  const assembly = reportAssemblyContractSchema.parse(await readFixture("assembly-signal-scan.json"));
  const codeQuality = reportSectionSchema.parse(await readFixture("section-code-quality.json"));
  const blockedUx = reportSectionSchema.parse(await readFixture("section-blocked-ux.json"));
  const reportopsOrder = await readFixture("reportops-order-signal-scan.json") as Record<string, unknown>;

  assert.equal(assembly.schemaVersion, "report.assembly.v1");
  assert.equal(assembly.profile.id, "reportops-signal-scan-v1");
  assert.equal(assembly.sections.length, 2);
  assert.equal(assembly.outputs.pdfPath, "final/report.pdf");
  assert.equal(codeQuality.status, "completed");
  assert.equal(codeQuality.result, "fail");
  assert.equal(codeQuality.findings[0]?.evidenceRefs[0], "evidence-repo-tree");
  assert.equal(blockedUx.status, "blocked");
  assert.equal(blockedUx.result, "not_applicable");
  assert.equal(reportopsOrder.schemaVersion, "reportops.order.v1");
  assert.equal((reportopsOrder.review as Record<string, unknown>).reportProfile, assembly.profile.id);
});

test("report assembly rejects child dependencies that are not declared", async () => {
  const fixture = await readFixture("assembly-signal-scan.json") as Record<string, unknown>;
  const sections = fixture.sections as Array<Record<string, unknown>>;
  sections[1] = {
    ...sections[1],
    dependsOn: ["missing-section"]
  };

  assert.throws(
    () => reportAssemblyContractSchema.parse(fixture),
    /missing-section/
  );
});

test("report section rejects findings that reference missing evidence", async () => {
  const fixture = await readFixture("section-code-quality.json") as Record<string, unknown>;
  const findings = fixture.findings as Array<Record<string, unknown>>;
  findings[0] = {
    ...findings[0],
    evidenceRefs: ["missing-evidence"]
  };

  assert.throws(
    () => reportSectionSchema.parse(fixture),
    /missing-evidence/
  );
});

test("report section enforces score bounds and terminal section status", async () => {
  const fixture = await readFixture("section-code-quality.json") as Record<string, unknown>;
  const scores = fixture.scores as Array<Record<string, unknown>>;
  scores[0] = {
    ...scores[0],
    score: 120
  };

  assert.throws(
    () => reportSectionSchema.parse(fixture),
    /less than or equal|Too big/
  );

  fixture.status = "waiting";
  assert.throws(
    () => reportSectionSchema.parse(fixture),
    /Invalid enum value|invalid_enum_value/
  );
});

test("report renderer builds normalized report data and branded HTML", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const sections = [
    await readFixture("section-code-quality.json"),
    await readFixture("section-blocked-ux.json")
  ];
  const reportData = buildReportData(assembly, sections, {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });
  const html = renderReportHtml(reportData);

  assert.equal(reportData.schemaVersion, "report.data.v1");
  assert.equal(reportData.status, "ready");
  assert.equal(reportData.sections.length, 2);
  assert.equal(reportData.sections[0]?.status, "completed");
  assert.equal(reportData.sections[0]?.result, "fail");
  assert.equal(reportData.findings.length, 1);
  assert.match(html, /ExampleCo ReportOps Signal Scan/);
  assert.match(html, /section-code-quality/);
  assert.match(html, /Workspace membership tests are missing/);
  assert.match(html, /UX Readiness/);
});

test("report renderer resolves customer result separately from workflow status", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const codeQuality = await readFixture("section-code-quality.json") as Record<string, unknown>;
  const reportData = buildReportData(assembly, [{
    ...codeQuality,
    status: "completed",
    result: "pass",
    summary: "Status: failed",
    narrative: "result: watch\n\nThe checkout workflow needs another review before launch."
  }], {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });

  assert.equal(reportData.sections[0]?.status, "completed");
  assert.equal(reportData.sections[0]?.result, "watch");
});

test("report renderer dedupes aggregate findings across sections", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const codeQuality = await readFixture("section-code-quality.json") as Record<string, unknown>;
  const duplicateSection = {
    ...codeQuality,
    sectionId: "ux-readiness",
    title: "UX Readiness"
  };
  const reportData = buildReportData(assembly, [codeQuality, duplicateSection], {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });

  assert.equal(reportData.findingDedupe.originalCount, 2);
  assert.equal(reportData.findingDedupe.dedupedCount, 1);
  assert.equal(reportData.findingDedupe.duplicateCount, 1);
  assert.equal(reportData.findings.length, 1);
});

test("report public data projection strips internal details and rolls up scores", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const codeQuality = await readFixture("section-code-quality.json") as Record<string, unknown>;
  const legacyMeasurementHeading = ["Vi", "CE Measurements"].join("");
  const duplicateSection = {
    ...codeQuality,
    sectionId: "ux-readiness",
    title: "UX Readiness",
    customerNarrative: undefined,
    summary: "AEGIS detected repo posture signals in /Users/paulboutin/projects/app and source/source-manifest.json.",
    narrative: `Generated from deterministic AEGIS scan artifacts.\n\n# UX Readiness\n\n## Summary\nThe **desktop** and \`mobile\` landing pages rendered without blocking issues in src/components/Dashboard.tsx.\n\n**${legacyMeasurementHeading}:**\nInternal measurement detail that should not publish.\n\n## Evidence\n- [source/source-manifest.json](internal file reference)\n\nNote: I could not locate the parent internal artifact, security/review.json, or qa/report.json files directly in the run tree.\n\n## Next Actions\n- Add authenticated smoke-test screenshots before launch.`,
    evidence: [
      ...(codeQuality.evidence as Array<Record<string, unknown>>),
      {
        id: "internal-path",
        label: "Source repo path",
        artifactPath: "/Users/paulboutin/projects/app/source/source-manifest.json"
      },
      {
        id: "desktop-screenshot",
        label: "desktop screenshot",
        artifactPath: "qa/screenshots/desktop.png",
        uri: "data:image/png;base64,AAAA",
        note: "desktop screenshot for the landing page."
      }
    ],
    scores: [
      {
        dimension: "Code",
        score: 68,
        label: "Duplicate code score",
        rationale: "Score is a neutral placeholder from the completed workflow output pending richer section-specific scoring."
      }
    ],
    metadata: {
      recommendations: ["Add authenticated smoke-test screenshots before launch."],
      viewports: [{ label: "desktop", width: 1440, height: 900 }]
    }
  };
  const reportData = buildReportData(assembly, [codeQuality, duplicateSection], {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });
  const publicData = buildReportPublicData(reportData);
  const serialized = JSON.stringify(publicData);

  assert.equal(publicData.schemaVersion, "report.public-data.v1");
  assert.equal(publicData.scorecards.length, 1);
  assert.equal(publicData.scorecards[0]?.id, "code");
  assert.equal(publicData.scorecards[0]?.scoreRounded, 72);
  assert.match(publicData.report.generatedAtLabel, /Jun 7, 2026/);
  assert.equal(publicData.report.shortRequestId, "PS-2026-0001");
  assert.equal(publicData.worksheetSections[1]?.summary, "the review system found repo readiness checks in review evidence and review evidence");
  assert.equal(publicData.worksheetSections[1]?.narrative, "UX Readiness\nSummary\nThe desktop and mobile landing pages rendered without blocking issues in the app code.");
  assert.doesNotMatch(publicData.worksheetSections[1]?.narrative ?? "", /Internal measurement detail/);
  assert.equal(publicData.worksheetSections[1]?.scorecards[0]?.label, "Code readiness");
  assert.equal(publicData.worksheetSections[1]?.scorecards[0]?.shortRationale, "Duplicate code score");
  assert.ok(publicData.worksheetSections[1]?.narrativeParagraphs.some((paragraph) => paragraph.includes("desktop and mobile landing pages")));
  assert.ok(publicData.worksheetSections[0]?.customerNarrative.includes("manual behavior checks"));
  assert.doesNotMatch(publicData.worksheetSections[0]?.customerNarrative ?? "", /Status: failed|quality\.test-posture|report\.section\.v1/);
  assert.equal(publicData.worksheetSections[1]?.screenshots.length, 1);
  assert.equal(publicData.worksheetSections[1]?.screenshots[0]?.viewportLabel, "desktop");
  const uxMetadataRecommendation = publicData.worksheetSections[1]?.recommendations.find((recommendation) => recommendation.label === "Add authenticated smoke-test screenshots before launch.");
  assert.ok(uxMetadataRecommendation);
  assert.equal(uxMetadataRecommendation.detail, undefined);
  assert.ok(publicData.worksheetSections[0]?.recommendations.some((recommendation) => recommendation.detail?.includes("Add API and integration tests")));
  assert.ok(publicData.worksheetSections[0]?.actionPlan.some((action) => action.label.includes("Add API and integration tests")));
  assert.ok(publicData.worksheetSections[0]?.checks.some((check) => check.label === "Review confidence" && check.status === "pass"));
  assert.ok(publicData.worksheetSections[1]?.evidenceReviewed.some((evidence) => evidence.label === "Source inventory summary 2"));
  assert.ok(publicData.fixItems.length > 0);
  assert.ok(publicData.remediationPlan.length > 0);
  assert.ok(publicData.worksheetSections[0]?.findings.length);
  assert.ok(publicData.worksheetSections[0]?.checks.some((check) => check.label === "Remediation tasks listed" && check.status === "pass"));
  assert.doesNotMatch(serialized, /AEGIS|posture|signals|detected|preflight|deterministic|Report profile|Report section title|Subject URL|ai\.studio|\/Users\/|source\/source-manifest|security\/review|qa\/report|internal artifact|internal file reference|could not locate|directly in the run tree|neutral placeholder|pending richer|Use available parent|Produce the|\*\*|`|\[[^\]]+\]\([^)]+\)/);
  assert.equal(containsInternalReportLanguage(publicData), false);
  assert.equal(containsPublicMarkdownSyntax(publicData), false);
});

test("report public data projects UX screen maps and issue screenshots", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const section = {
    schemaVersion: "report.section.v1",
    sectionId: "ux-readiness",
    title: "UX Readiness Review",
    status: "completed",
    result: "watch",
    summary: "SampleCo's signed-in desktop experience loaded and continued beyond the entry screen.",
    customerNarrativeParagraphs: ["SampleCo opened successfully on desktop after sign-in, then continued into the text onboarding screen."],
    findings: [{
      id: "ux-incomplete-task",
      severity: "low",
      category: "interaction",
      title: "The signed-in experience did not complete a full product task.",
      detail: "The desktop review reached a later signed-in state, but did not validate a complete high-value task.",
      recommendation: "Review one high-value signed-in product task from start through successful completion.",
      evidenceRefs: ["screen-2"]
    }],
    evidence: [
      {
        id: "screen-1",
        label: "Entry screenshot",
        artifactPath: "qa/screenshots/desktop-entry.png",
        uri: "data:image/png;base64,AAAA"
      },
      {
        id: "screen-2",
        label: "Synthesis screenshot",
        artifactPath: "qa/screenshots/desktop-synthesis.png",
        uri: "data:image/png;base64,BBBB"
      }
    ],
    scores: [{ dimension: "UX readiness", score: 78, label: "Signed-in journey coverage" }],
    checklist: [{ label: "Signed-in desktop experience loaded.", status: "pass" }],
    metadata: {
      uxReview: {
        viewport: "desktop",
        screens: [
          { id: "entry", label: "Entry", path: "Sign in > Entry", viewportLabel: "desktop", status: "pass", screenshotArtifactPath: "qa/screenshots/desktop-entry.png" },
          { id: "synthesis", label: "Synthesis", path: "Sign in > Synthesis", viewportLabel: "desktop", status: "watch", screenshotArtifactPath: "qa/screenshots/desktop-synthesis.png" }
        ],
        issueScreens: [
          { id: "synthesis", label: "Synthesis", screenshotArtifactPath: "qa/screenshots/desktop-synthesis.png", summary: "The later state did not show task completion.", findingIds: ["ux-incomplete-task"] }
        ]
      }
    }
  };
  const reportData = buildReportData(assembly, [section], {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });
  const publicData = buildReportPublicData(reportData);
  const ux = publicData.worksheetSections.find((candidate) => candidate.id === "ux-readiness");

  assert.equal(ux?.hasScreenMap, true);
  assert.equal(ux?.screenMap.length, 2);
  assert.equal(ux?.screenMap[1]?.status, "warn");
  assert.equal(ux?.screenIssues.length, 1);
  assert.equal(ux?.screenIssues[0]?.screenLabel, "Synthesis");
  assert.equal(ux?.screenIssues[0]?.screenshot?.uri, "data:image/png;base64,BBBB");
  assert.equal(ux?.screenshots.length, 1);
  assert.equal(ux?.screenshots[0]?.uri, "data:image/png;base64,BBBB");
  assert.equal(ux?.evidenceReviewed.length, 0);
  assert.equal(ux?.checks.some((check) => check.label === "Evidence collected"), false);
});

test("report template augmentation renders UX screen maps for legacy templates", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const codeQuality = await readFixture("section-code-quality.json");
  const uxSection = {
    schemaVersion: "report.section.v1",
    sectionId: "ux-readiness",
    title: "UX Readiness Review",
    status: "completed",
    result: "watch",
    summary: "UX map completed.",
    findings: [{
      id: "ux-incomplete-task",
      severity: "low",
      category: "interaction",
      title: "The signed-in task did not complete.",
      detail: "The review reached a later screen but did not validate completion.",
      recommendation: "Complete the signed-in task and rerun the review.",
      evidenceRefs: ["screen-2"]
    }],
    evidence: [
      { id: "screen-1", label: "Entry screenshot", artifactPath: "qa/screenshots/mobile-entry.png", uri: "data:image/png;base64,AAAA" },
      { id: "screen-2", label: "Issue screenshot", artifactPath: "qa/screenshots/mobile-issue.png", uri: "data:image/png;base64,BBBB" }
    ],
    scores: [{ dimension: "UX readiness", score: 78, label: "UX readiness" }],
    checklist: [{ label: "Signed-in mobile experience loaded.", status: "pass" }],
    metadata: {
      uxReview: {
        viewport: "mobile",
        screens: [
          { id: "entry", label: "Entry", path: "Sign in > Entry", viewportLabel: "mobile", status: "pass", screenshotArtifactPath: "qa/screenshots/mobile-entry.png" },
          { id: "issue", label: "Issue screen", path: "Sign in > Issue screen", viewportLabel: "mobile", status: "watch", screenshotArtifactPath: "qa/screenshots/mobile-issue.png" }
        ],
        issueScreens: [
          { id: "issue", label: "Issue screen", screenshotArtifactPath: "qa/screenshots/mobile-issue.png", summary: "This screen needs follow-up.", findingIds: ["ux-incomplete-task"] }
        ]
      }
    }
  };
  const legacyTemplate = [
    "<!doctype html><html><head><title>{{report.title}}</title>",
    "<style>.optional-block:not(:has(.check-row, .screenshot-card, .narrative-paragraph)){display:none}</style>",
    "</head><body>",
    "{{#sections}}",
    "<section class=\"worksheet-section\" id=\"{{anchorId}}\">",
    "<div class=\"section-grid\">",
    "<div class=\"section-scorecards\">scores</div>",
    "<div class=\"optional-block\"><h3>Screenshots</h3><div class=\"screenshot-grid\">{{#screenshots}}<img src=\"{{uri}}\" alt=\"{{label}}\">{{/screenshots}}</div></div>",
    "<div class=\"section-full\"><h3>Evidence Reviewed</h3><div class=\"evidence-list\">legacy evidence</div></div>",
    "<div class=\"section-full\"><h3>Section Findings</h3><div class=\"section-findings\">legacy findings</div></div>",
    "</div>",
    "</section>",
    "{{/sections}}",
    "</body></html>"
  ].join("");
  const bundle = buildReportArtifactBundle(assembly, [codeQuality, uxSection], {
    generatedAt: "2026-06-07T18:00:00.000Z",
    templateHtml: legacyTemplate
  });

  assert.equal(bundle.verification.status, "passed");
  assert.match(bundle.html, /Tested Screen Map/);
  assert.match(bundle.html, /Screens With Potential Issues/);
  assert.match(bundle.html, /data-ux-screen-coverage="ux-readiness"/);
  assert.doesNotMatch(bundle.html, /optional-block ux-screen-coverage/);
});

test("report renderer builds summary and verification artifacts", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const sections = [
    await readFixture("section-code-quality.json"),
    await readFixture("section-blocked-ux.json")
  ];
  const bundle = buildReportArtifactBundle(assembly, sections, {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });

  assert.equal(bundle.reportData.status, "ready");
  assert.equal(bundle.publicData.schemaVersion, "report.public-data.v1");
  assert.equal(bundle.verification.status, "passed");
  assert.match(bundle.summaryMarkdown, /# ExampleCo ReportOps Signal Scan/);
  assert.match(bundle.summaryMarkdown, /Code Quality Scan: fail \(workflow completed\)/);
  assert.match(bundle.html, /section-code-quality/);
});

test("report verifier fails when supplied screenshots are not rendered", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const codeQuality = await readFixture("section-code-quality.json");
  const uxSection = {
    ...(await readFixture("section-blocked-ux.json") as Record<string, unknown>),
    status: "completed",
    summary: "UX review completed.",
    evidence: [
      {
        id: "desktop-screenshot",
        label: "desktop screenshot",
        artifactPath: "qa/screenshots/desktop.png",
        uri: "data:image/png;base64,AAAA",
        note: "desktop screenshot."
      }
    ],
    metadata: {
      viewports: [{ label: "desktop", width: 1440, height: 900 }]
    }
  };

  const missingScreenshotBundle = buildReportArtifactBundle(assembly, [codeQuality, uxSection], {
    generatedAt: "2026-06-07T18:00:00.000Z",
    templateHtml: "<!doctype html><html><body>{{#sections}}<section id=\"{{anchorId}}\">{{title}}</section>{{/sections}}</body></html>"
  });
  assert.equal(missingScreenshotBundle.verification.status, "failed");
  assert.match(missingScreenshotBundle.verification.findings.join("\n"), /public-screenshots/);

  const renderedScreenshotBundle = buildReportArtifactBundle(assembly, [codeQuality, uxSection], {
    generatedAt: "2026-06-07T18:00:00.000Z",
    templateHtml: "<!doctype html><html><body><h1>{{report.subjectName}}</h1>{{#sections}}<section id=\"{{anchorId}}\">{{title}}{{#screenshots}}<img src=\"{{uri}}\" alt=\"{{label}}\">{{/screenshots}}</section>{{/sections}}</body></html>"
  });
  assert.equal(renderedScreenshotBundle.verification.status, "passed");
});

test("report renderer can apply an HTML template with placeholders", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const sections = [
    await readFixture("section-code-quality.json"),
    await readFixture("section-blocked-ux.json")
  ];
  const bundle = buildReportArtifactBundle(assembly, sections, {
    generatedAt: "2026-06-07T18:00:00.000Z",
    templateHtml: [
      "<!doctype html>",
      "<html>",
      "<body>",
      "<h1>{{report.title}}</h1>",
      "<p class=\"status\">{{report.status}}</p>",
      "<main>",
      "{{#sections}}",
      "<section id=\"{{anchorId}}\" data-status=\"{{status}}\">",
      "<h2>{{number}}. {{title}}</h2>",
      "<span class=\"continuation\">{{continuationHeader}}</span>",
      "<p>{{summary}}</p>",
      "{{#scores}}<div class=\"template-score\">{{dimension}}: {{scoreRounded}} {{label}}</div>{{/scores}}",
      "{{#findings}}<article class=\"template-finding severity-{{severity}}\"><h3>{{title}}</h3><p>{{detail}}</p></article>{{/findings}}",
      "{{^findings}}<p class=\"empty-findings\">No findings</p>{{/findings}}",
      "<span class=\"missing-var\">{{missingTemplateField}}</span>",
      "</section>",
      "{{/sections}}",
      "</main>",
      "<div data-report-status=\"{{report.status}}\"></div>",
      "</body>",
      "</html>"
    ].join("")
  });

  assert.equal(bundle.verification.status, "passed");
  assert.match(bundle.html, /ExampleCo ReportOps Signal Scan/);
  assert.match(bundle.html, /<p class="status">ready<\/p>/);
  assert.match(bundle.html, /id="section-code-quality"/);
  assert.match(bundle.html, /class="template-score"/);
  assert.match(bundle.html, /class="continuation">Code Quality Scan continued<\/span>/);
  assert.match(bundle.html, /class="template-finding severity-medium"/);
  assert.match(bundle.html, /class="empty-findings">No findings<\/p>/);
  assert.match(bundle.html, /data-report-status="ready"/);
  assert.match(bundle.html, /<span class="missing-var"><\/span>/);
  assert.doesNotMatch(bundle.html, /\{\{missingTemplateField\}\}/);
  assert.doesNotMatch(bundle.html, /section-head/);
});

test("report verifier fails missing required sections", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const reportData = buildReportData(assembly, [], {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });
  const html = renderReportHtml(reportData);
  const verification = verifyReportArtifacts(reportData, html);

  assert.equal(verification.status, "failed");
  assert.match(verification.findings.join("\n"), /Missing required sections: code-quality/);
});

test("report verifier fails incomplete required sections", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const fallbackSection = await readFixture("section-codeqa-fallback-partial.json");
  const reportData = buildReportData(assembly, [fallbackSection, await readFixture("section-blocked-ux.json")], {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });
  const verification = verifyReportArtifacts(reportData, renderReportHtml(reportData));

  assert.equal(reportData.status, "blocked");
  assert.deepEqual(reportData.incompleteRequiredSections, ["code-quality"]);
  assert.equal(verification.status, "failed");
  assert.match(verification.findings.join("\n"), /Incomplete required sections: code-quality/);
});

test("report verifier fails shallow section content", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const codeQuality = await readFixture("section-shallow-malformed.json");
  const reportData = buildReportData(assembly, [codeQuality, await readFixture("section-blocked-ux.json")], {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });
  const verification = verifyReportArtifacts(reportData, renderReportHtml(reportData));

  assert.equal(verification.status, "failed");
  assert.match(verification.findings.join("\n"), /section-content-depth/);
  assert.match(verification.findings.join("\n"), /placeholder summary/);
  assert.match(verification.findings.join("\n"), /lacks a non-placeholder narrative/);
  assert.match(verification.findings.join("\n"), /is fail but has no findings/);
});

test("report verifier fails material findings without owner-ready fix guidance", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const codeQuality = await readFixture("section-code-quality.json") as Record<string, unknown>;
  const findings = codeQuality.findings as Array<Record<string, unknown>>;
  findings[0] = {
    ...findings[0],
    recommendation: "Investigate."
  };
  const reportData = buildReportData(assembly, [codeQuality, await readFixture("section-blocked-ux.json")], {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });
  const verification = verifyReportArtifacts(reportData, renderReportHtml(reportData));

  assert.equal(verification.status, "failed");
  assert.match(verification.findings.join("\n"), /section-content-depth/);
  assert.match(verification.findings.join("\n"), /owner-ready fix guidance/);
});

test("report verifier fails required score conclusions without evidence", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const codeQuality = await readFixture("section-code-quality.json") as Record<string, unknown>;
  codeQuality.scores = (codeQuality.scores as Array<Record<string, unknown>>).map((score) => ({
    ...score,
    evidenceRefs: []
  }));
  const reportData = buildReportData(assembly, [codeQuality, await readFixture("section-blocked-ux.json")], {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });
  const verification = verifyReportArtifacts(reportData, renderReportHtml(reportData));

  assert.equal(verification.status, "failed");
  assert.match(verification.findings.join("\n"), /scores without evidence references: Code/);
});

test("report verifier fails completed required sections with failed prerequisite metadata", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const codeQuality = {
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
  const reportData = buildReportData(assembly, [codeQuality, await readFixture("section-blocked-ux.json")], {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });
  const verification = verifyReportArtifacts(reportData, renderReportHtml(reportData));

  assert.equal(verification.status, "failed");
  assert.match(verification.findings.join("\n"), /failed or incomplete prerequisite evidence/);
});

test("report verifier fails unassigned ReportOps measurements", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const reportData = buildReportData(assembly, [await readFixture("section-code-quality.json"), await readFixture("section-blocked-ux.json")], {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });
  const verification = verifyReportArtifacts(reportData, renderReportHtml(reportData), {
    measurementPlan: await readFixture("measurement-plan-unassigned-intake.json")
  });

  assert.equal(verification.status, "failed");
  assert.match(verification.findings.join("\n"), /reportops-measurement-coverage/);
  assert.match(verification.findings.join("\n"), /intake\.scope-completeness/);
  assert.match(verification.findings.join("\n"), /source\/source-manifest\.json/);
});

test("report public data marks Code QA fallback fixture as partial and low-confidence", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const fallbackSection = await readFixture("section-codeqa-fallback-partial.json");
  const reportData = buildReportData(assembly, [fallbackSection, await readFixture("section-blocked-ux.json")], {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });
  const publicData = buildReportPublicData(reportData);
  const codeQuality = publicData.worksheetSections.find((section) => section.id === "code-quality");

  assert.equal(codeQuality?.status, "partial");
  assert.equal(codeQuality?.result, "watch");
  assert.ok(codeQuality?.checks.some((check) => check.label === "Review confidence" && check.status === "warn" && /Low confidence/i.test(check.note)));
  assert.ok(codeQuality?.actionPlan.some((action) => /Rerun Code QA/i.test(action.label)));
  assert.ok(publicData.fixItems.some((finding) => finding.title === "Code QA fallback reduced review confidence."));
});

test("report verifier rejects deterministic placeholder section output", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const placeholderSection = {
    ...(await readFixture("section-code-quality.json") as Record<string, unknown>),
    sectionId: "code-quality",
    title: "Code Quality Scan",
    status: "completed",
    result: "not_applicable",
    summary: "fallback single-agent response prepared.",
    narrative: "This run used deterministic fallback mode, so no live model reasoning was performed.",
    customerNarrative: "This run used deterministic fallback mode, so no live model reasoning was performed.",
    customerNarrativeParagraphs: ["This run used deterministic fallback mode, so no live model reasoning was performed."],
    findings: [],
    checklist: []
  };
  const reportData = buildReportData(assembly, [placeholderSection], {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });
  const verification = verifyReportArtifacts(reportData, renderReportHtml(reportData));

  assert.equal(verification.status, "failed");
  assert.match(verification.findings.join("\n"), /deterministic placeholder review text/);
});

test("report public data keeps required not-applicable review surfaces visible in scorecards", async () => {
  const optionalAssembly = await readFixture("assembly-signal-scan.json") as Record<string, unknown>;
  const blockedUx = await readFixture("section-blocked-ux.json");
  const optionalReportData = buildReportData(optionalAssembly, [await readFixture("section-code-quality.json"), blockedUx], {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });
  const optionalPublicData = buildReportPublicData(optionalReportData);

  assert.equal(optionalPublicData.worksheetSections.find((section) => section.id === "ux-readiness")?.required, false);
  assert.equal(optionalPublicData.worksheetSections.find((section) => section.id === "ux-readiness")?.scorecards.length, 0);

  const requiredAssembly = {
    ...optionalAssembly,
    sections: (optionalAssembly.sections as Array<Record<string, unknown>>).map((section) =>
      section.id === "ux-readiness" ? { ...section, required: true } : section
    )
  };
  const requiredReportData = buildReportData(requiredAssembly, [await readFixture("section-code-quality.json"), blockedUx], {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });
  const requiredPublicData = buildReportPublicData(requiredReportData);
  const requiredUx = requiredPublicData.worksheetSections.find((section) => section.id === "ux-readiness");

  assert.equal(requiredUx?.required, true);
  assert.equal(requiredUx?.scorecards.length, 1);
  assert.equal(requiredUx?.scorecards[0]?.status, "blocked");
  assert.equal(requiredUx?.scorecards[0]?.confidence, "low");
  assert.match(requiredUx?.scorecards[0]?.shortRationale ?? "", /required review area did not complete/i);
  assert.ok(requiredPublicData.scorecards.some((scorecard) => scorecard.id === "ux" && scorecard.status === "blocked"));
});

test("report public data dedupes repeated remediation themes across sections", async () => {
  const fixtureAssembly = await readFixture("assembly-signal-scan.json") as Record<string, unknown>;
  const fixtureSections = fixtureAssembly.sections as Array<Record<string, unknown>>;
  const assembly = {
    ...fixtureAssembly,
    sections: [
      { ...fixtureSections[0], id: "security", title: "Security Review", required: true },
      { ...fixtureSections[1], id: "scale-readiness", title: "Scale Readiness", required: true, dependsOn: ["security"] }
    ]
  };
  const baseSection = await readFixture("section-code-quality.json") as Record<string, unknown>;
  const repeatedFix = "Remove the exposed API key from source, rotate the credential, and rerun the security review.";
  const sections = [
    {
      ...baseSection,
      sectionId: "security",
      title: "Security Review",
      findings: [{
        id: "secret-1",
        severity: "high",
        category: "security",
        title: "Exposed API key is present.",
        detail: "A source file contains a token-like value.",
        recommendation: repeatedFix,
        evidenceRefs: []
      }]
    },
    {
      ...baseSection,
      sectionId: "scale-readiness",
      title: "Scale Readiness",
      findings: [{
        id: "secret-2",
        severity: "high",
        category: "operations",
        title: "Credential exposure affects scale readiness.",
        detail: "Scale readiness inherits the unresolved secret exposure risk.",
        recommendation: "Rotate the exposed credential, remove the API key from source, then rerun the security review.",
        evidenceRefs: []
      }]
    }
  ];
  const reportData = buildReportData(assembly, sections, {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });
  const publicData = buildReportPublicData(reportData);

  assert.equal(publicData.fixItems.filter((finding) => /api key|credential/i.test(`${finding.title} ${finding.recommendedFix}`)).length, 1);
  assert.equal(publicData.executiveFindings.filter((finding) => /api key|credential/i.test(`${finding.title} ${finding.recommendedFix}`)).length, 1);
  assert.equal(publicData.remediationPlan.filter((item) => /api key|credential/i.test(`${item.label} ${item.detail ?? ""}`)).length, 1);
});

test("report verifier surfaces missing ReportOps primary artifacts for assigned measurements", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const sections = [await readFixture("section-code-quality.json"), await readFixture("section-blocked-ux.json")];
  const measurementPlan = {
    schemaVersion: "report.measurement-plan.v1",
    sections: [
      {
        sectionId: "code-quality",
        title: "Code Quality Scan",
        measurements: [
          {
            id: "quality.test-posture",
            label: "Test posture",
            missingArtifacts: ["sandbox/sandbox-result.json"]
          }
        ]
      }
    ],
    unassignedMeasurements: [],
    warnings: []
  };
  const bundle = buildReportArtifactBundle(assembly, sections, {
    generatedAt: "2026-06-07T18:00:00.000Z",
    measurementPlan
  });
  const verification = bundle.verification;
  const coverage = verification.checks.find((check) => check.name === "reportops-measurement-coverage");

  assert.equal(verification.status, "passed");
  assert.equal(coverage?.status, "passed");
  assert.match(coverage?.detail ?? "", /sandbox\/sandbox-result\.json/);
  assert.ok(bundle.publicData.remediationPlan.some((item) => /collect missing evidence/i.test(item.label)));
  assert.ok(bundle.publicData.checks.some((check) => /primary evidence coverage/i.test(check.label) && check.status === "warn"));
  assert.doesNotMatch(JSON.stringify(bundle.publicData), /sandbox\/sandbox-result\.json/);
});

test("generic report builder regression covers SampleCo Demo scale sample output", async () => {
  const order = await readFixture("sampleco-demo-scale-diligence.json");
  const profiles = reportopsReportProfiles();
  const profile = profiles.find((candidate) => candidate.id === "reportops-scale-diligence-v1");
  assert.ok(profile);
  const assembly = resolveReportProfile({
    order,
    profiles,
    receivedAt: "2026-06-08T17:10:00.000Z"
  });
  const baseSection = await readFixture("section-code-quality.json") as Record<string, unknown>;
  const blockedUx = await readFixture("section-blocked-ux.json") as Record<string, unknown>;
  const sectionFor = (sectionId: string, title: string, dimension: string, score: number, overrides: Record<string, unknown> = {}) => ({
    ...baseSection,
    sectionId,
    title,
    status: "completed",
    result: score < 65 ? "watch" : "pass",
    summary: `${title} used the available SampleCo Demo sample evidence and contract fixtures.`,
    narrative: `Status: ${score < 65 ? "watch" : "pass"}\n\n${title} reviewed sample project evidence through the generic report builder contract.`,
    customerNarrative: `${title} reviewed the available sample project evidence. Any missing primary evidence remains a scope limitation until collected.`,
    scores: [{
      dimension,
      score,
      label: `${dimension} readiness`,
      rationale: `${dimension} score reflects sample evidence and known missing artifacts.`
    }],
    ...overrides
  });
  const sections = [
    sectionFor("architecture", "Code Quality And Architecture Review", "Architecture", 62),
    sectionFor("security-data-exposure", "Security And Data Exposure Review", "Security", 58),
    sectionFor("ux", "UX Readiness Review", "UX", 0, {
      ...blockedUx,
      sectionId: "ux",
      title: "UX Readiness Review",
      scores: [{ dimension: "UX", score: 0, label: "UX evidence gap", rationale: "UX workflow evidence was not available." }]
    }),
    sectionFor("performance", "Performance Review", "Performance", 55),
    sectionFor("scale-readiness", "Scale And Operational Readiness Review", "Operations", 60),
    sectionFor("stakeholder-memo", "Stakeholder Diligence Memo", "Reporting", 66)
  ];
  const measurementPlan = buildReportOpsMeasurementPlan({
    order,
    profile,
    availableArtifacts: ["orders/order.json", "source/source-manifest.json", "quality/preflight-summary.json"],
    generatedAt: "2026-06-08T17:20:00.000Z"
  });
  const bundle = buildReportArtifactBundle(assembly, sections, {
    generatedAt: "2026-06-08T17:20:00.000Z",
    measurementPlan
  });
  const pdf = await printReportHtmlToPdf(bundle.html);
  const requiredPublicSections = bundle.publicData.worksheetSections.filter((section) => section.required);
  const measurementCoverage = bundle.verification.checks.find((check) => check.name === "reportops-measurement-coverage");

  assert.ok(pdf.length > 1000);
  assert.equal(bundle.publicData.report.subjectName, "SampleCo Demo");
  assert.equal(requiredPublicSections.length, 6);
  assert.ok(requiredPublicSections.every((section) => section.scorecards.length > 0));
  assert.equal(bundle.publicData.report.scorecardCount, 6);
  assert.match(measurementCoverage?.detail ?? "", /Missing primary artifacts/i);
  assert.ok(bundle.publicData.remediationPlan.some((item) => /collect missing evidence/i.test(item.label)));
});

test("report verifier fails rendered public output with internal language", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const sections = [
    await readFixture("section-code-quality.json"),
    await readFixture("section-blocked-ux.json")
  ];
  const reportData = buildReportData(assembly, sections, {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });
  const html = [
    "<!doctype html>",
    "<html>",
    "<body>",
    "<h1>ExampleCo ReportOps Signal Scan</h1>",
    "<main>",
    "<section id=\"section-code-quality\">AEGIS detected source posture in /Users/paulboutin/projects/app.</section>",
    "<section id=\"section-ux-readiness\">Use available parent report artifacts.</section>",
    "</main>",
    "</body>",
    "</html>"
  ].join("");
  const verification = verifyReportArtifacts(reportData, html);

  assert.equal(verification.status, "failed");
  assert.match(verification.findings.join("\n"), /public-output/);
});

test("report verifier fails extracted PDF text with internal language", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const sections = [
    await readFixture("section-code-quality.json"),
    await readFixture("section-blocked-ux.json")
  ];
  const reportData = buildReportData(assembly, sections, {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });
  const pdf = Buffer.from([
    "%PDF-1.4",
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Contents 4 0 R >> endobj",
    "4 0 obj << /Length 80 >> stream",
    "BT (AEGIS detected source posture in /Users/paulboutin/projects/app.) Tj ET",
    "endstream endobj",
    `% ${"x".repeat(1200)}`,
    "%%EOF"
  ].join("\n"), "latin1");
  const extracted = extractPdfTextFromBuffer(pdf);
  const verification = verifyReportArtifacts(reportData, renderReportHtml(reportData), {
    pdf,
    pdfText: extracted,
    requirePdf: true
  });

  assert.match(extracted, /AEGIS detected/);
  assert.equal(verification.status, "failed");
  assert.match(verification.findings.join("\n"), /pdf-public-output/);
});

test("report verifier fails PDF image diagnostics with missing assets", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const sections = [
    await readFixture("section-code-quality.json"),
    await readFixture("section-blocked-ux.json")
  ];
  const reportData = buildReportData(assembly, sections, {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });
  const pdf = Buffer.from([
    "%PDF-1.4",
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Contents 4 0 R >> endobj",
    "4 0 obj << /Length 80 >> stream",
    "BT (ExampleCo ReportOps Signal Scan public report.) Tj ET",
    "endstream endobj",
    `% ${"x".repeat(1200)}`,
    "%%EOF"
  ].join("\n"), "latin1");
  const verification = verifyReportArtifacts(reportData, renderReportHtml(reportData), {
    pdf,
    pdfText: extractPdfTextFromBuffer(pdf),
    imageLoadFailures: [{ src: "missing-template-logo.png", alt: "Template logo" }],
    requirePdf: true
  });

  assert.equal(verification.status, "failed");
  assert.match(verification.findings.join("\n"), /pdf-images/);
});

test("report verifier fails material findings without public fix guidance", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const codeQuality = await readFixture("section-code-quality.json") as Record<string, unknown>;
  const findings = codeQuality.findings as Array<Record<string, unknown>>;
  findings[0] = {
    ...findings[0],
    recommendation: ""
  };
  const reportData = buildReportData(assembly, [codeQuality, await readFixture("section-blocked-ux.json")], {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });
  const html = renderReportHtml(reportData);
  const verification = verifyReportArtifacts(reportData, html);

  assert.equal(verification.status, "failed");
  assert.match(verification.findings.join("\n"), /public-fix-guidance/);
});

test("report artifact writer stores declared workspace outputs", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-report-automation-"));
  const run = makeRun(path.join(baseDir, ".agent-harness", "runs", "run_report_artifacts"));
  const workspace = new WorkspaceManager();
  await workspace.initializeWorkspace(run);
  const assembly = await readFixture("assembly-signal-scan.json");
  const sections = [
    await readFixture("section-code-quality.json"),
    await readFixture("section-blocked-ux.json")
  ];

  const written = await writeReportArtifacts(workspace, run, assembly, sections, {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });
  const artifacts = await workspace.listArtifacts(run);
  const reportData = JSON.parse(await workspace.readArtifact(run, "report/report-data.json")) as Record<string, unknown>;
  const publicData = JSON.parse(await workspace.readArtifact(run, "report/public-report-data.json")) as Record<string, unknown>;

  assert.equal(written.verification.status, "passed");
  assert.equal(written.paths.reportDataPath, "report/report-data.json");
  assert.equal(written.paths.publicDataPath, "report/public-report-data.json");
  assert.equal(reportData.status, "ready");
  assert.equal(publicData.schemaVersion, "report.public-data.v1");
  assert.ok(artifacts.includes("report/report-data.json"));
  assert.ok(artifacts.includes("report/public-report-data.json"));
  assert.ok(artifacts.includes("report/report.html"));
  assert.ok(artifacts.includes("final/summary.md"));
  assert.ok(artifacts.includes("report/verification.json"));
});

test("report artifact writer does not write customer PDF when verification fails", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-report-blocked-pdf-"));
  const run = makeRun(path.join(baseDir, ".agent-harness", "runs", "run_report_blocked_pdf"));
  const workspace = new WorkspaceManager();
  await workspace.initializeWorkspace(run);
  const assembly = await readFixture("assembly-signal-scan.json");

  const written = await writeReportArtifacts(workspace, run, assembly, [], {
    generatedAt: "2026-06-07T18:00:00.000Z",
    includePdf: true
  });
  const artifacts = await workspace.listArtifacts(run);

  assert.equal(written.verification.status, "failed");
  assert.equal(written.paths.pdfPath, undefined);
  assert.ok(artifacts.includes("report/verification.json"));
  assert.ok(!artifacts.includes("final/report.pdf"));

  await fs.rm(baseDir, { recursive: true, force: true });
});

test("report artifact writer uses workspace template artifact when configured", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-report-template-artifact-"));
  const run = makeRun(path.join(baseDir, ".agent-harness", "runs", "run_report_template_artifact"));
  const workspace = new WorkspaceManager();
  await workspace.initializeWorkspace(run);
  const assembly = await readFixture("assembly-signal-scan.json") as Record<string, unknown>;
  const profile = assembly.profile as Record<string, unknown>;
  const template = profile.template as Record<string, unknown>;
  template.templateArtifact = "templates/custom-report.html";
  const sections = [
    await readFixture("section-code-quality.json"),
    await readFixture("section-blocked-ux.json")
  ];
  await workspace.writeArtifact(
    run,
    "templates/custom-report.html",
    "<!doctype html><html><body><h1>Artifact Template</h1><main>{{#sections}}<section id=\"{{anchorId}}\"><h2>{{title}}</h2></section>{{/sections}}</main></body></html>"
  );

  await writeReportArtifacts(workspace, run, assembly, sections, {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });

  const html = await workspace.readArtifact(run, "report/report.html");
  assert.match(html, /Artifact Template/);
  assert.match(html, /id="section-code-quality"/);
});

test("report artifact writer can fetch a configured template URL", async () => {
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end("<!doctype html><html><head><title>Remote Template</title></head><body><img src=\"/assets/logo.png\" alt=\"Logo\"><h1>Remote Template</h1><main>{{#sections}}<section id=\"{{anchorId}}\"><h2>{{title}}</h2></section>{{/sections}}</main></body></html>");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-report-template-url-"));
    const run = makeRun(path.join(baseDir, ".agent-harness", "runs", "run_report_template_url"));
    const workspace = new WorkspaceManager();
    await workspace.initializeWorkspace(run);
    const assembly = await readFixture("assembly-signal-scan.json") as Record<string, unknown>;
    const profile = assembly.profile as Record<string, unknown>;
    const template = profile.template as Record<string, unknown>;
    delete template.templateArtifact;
    template.templateUrl = `http://127.0.0.1:${address.port}/report-template.html`;
    const sections = [
      await readFixture("section-code-quality.json"),
      await readFixture("section-blocked-ux.json")
    ];

    await writeReportArtifacts(workspace, run, assembly, sections, {
      generatedAt: "2026-06-07T18:00:00.000Z",
      templateFetchTimeoutMs: 1000
    });

    const html = await workspace.readArtifact(run, "report/report.html");
    assert.match(html, /Remote Template/);
    assert.match(html, new RegExp(`<base href="http://127\\.0\\.0\\.1:${address.port}/report-template\\.html">`));
    assert.match(html, /<img src="\/assets\/logo\.png" alt="Logo">/);
    assert.match(html, /id="section-code-quality"/);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});

test("pentest lite section producer emits renderer-compatible report section", async () => {
  const section = buildPentestLiteReportSection(
    makeRun("/tmp/report-section-run"),
    [
      {
        id: "headers-1",
        status: "confirmed",
        severity: "medium",
        category: "headers",
        summary: "Security headers are incomplete.",
        detail: "The target is missing one or more recommended headers.",
        target: "https://app.example.test",
        evidenceArtifacts: ["security/evidence/header-check.json"],
        recommendation: "Add the missing headers at the edge or application layer."
      }
    ],
    [
      {
        path: "security/evidence/header-check.json",
        kind: "header-check",
        target: "https://app.example.test",
        description: "HTTP security header check."
      }
    ],
    {
      sectionId: "code-quality",
      title: "Code Quality Scan"
    }
  );
  const reportData = buildReportData(await readFixture("assembly-signal-scan.json"), [section], {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });
  const markdown = renderReportSectionMarkdown(section);

  reportSectionSchema.parse(section);
  assert.equal(section.schemaVersion, "report.section.v1");
  assert.equal(section.findings[0]?.evidenceRefs[0], "evidence-1");
  assert.equal(section.scores[0]?.evidenceRefs[0], "evidence-1");
  assert.doesNotMatch(section.customerNarrative ?? "", /Report section ID|Authorized hosts|Goal:|AEGIS|Aegis/);
  assert.match(section.customerNarrative ?? "", /security review/i);
  assert.equal(reportData.status, "ready");
  assert.match(markdown, /Security headers are incomplete/);
});

test("report PDF printer emits a PDF when a local browser is available", async (t) => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const sections = [
    await readFixture("section-code-quality.json"),
    await readFixture("section-blocked-ux.json")
  ];
  const bundle = buildReportArtifactBundle(assembly, sections, {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });

  try {
    const pdf = await printReportHtmlToPdf(bundle.html, { timeoutMs: 10000 });
    const verification = verifyReportArtifacts(bundle.reportData, bundle.html, {
      pdf,
      requirePdf: true
    });
    assert.equal(pdf.subarray(0, 4).toString("utf8"), "%PDF");
    assert.equal(verification.status, "passed");
  } catch (error) {
    if (isBrowserUnavailableError(error)) {
      t.diagnostic(`Skipping browser-dependent PDF smoke check: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    throw error;
  }
});

test("report PDF printer reports failed image loads", async (t) => {
  const html = [
    "<!doctype html>",
    "<html>",
    "<body>",
    "<h1>Image diagnostics</h1>",
    "<img src=\"missing-template-logo.png\" alt=\"Template logo\">",
    "</body>",
    "</html>"
  ].join("");

  try {
    const result = await printReportHtmlToPdfWithDiagnostics(html, { timeoutMs: 10000 });
    assert.equal(result.pdf.subarray(0, 4).toString("utf8"), "%PDF");
    assert.ok(result.imageLoadFailures.some((failure) => failure.src === "missing-template-logo.png"));
    assert.match(result.pdfText, /Image diagnostics/);
  } catch (error) {
    if (isBrowserUnavailableError(error)) {
      t.diagnostic(`Skipping browser-dependent image diagnostic check: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    throw error;
  }
});

test("report renderer marks missing required sections as blocked", async () => {
  const assembly = await readFixture("assembly-signal-scan.json");
  const reportData = buildReportData(assembly, [], {
    generatedAt: "2026-06-07T18:00:00.000Z"
  });

  assert.equal(reportData.status, "blocked");
  assert.deepEqual(reportData.missingRequiredSections, ["code-quality"]);
  assert.equal(reportData.sections[0]?.status, "missing");
  assert.equal(reportData.sections[1]?.status, "missing");
});

function makeRun(workspacePath: string): RunRecord {
  const timestamp = "2026-06-07T18:00:00.000Z";
  return {
    id: "run_report_artifacts",
    workflowTemplateId: "report-automation",
    workerProvider: "codex",
    status: "running",
    currentStage: "finalize",
    goal: "Build report automation artifacts",
    workspacePath,
    repoPath: process.cwd(),
    verifierCommand: [],
    requestExternalWrite: false,
    repairCount: 0,
    displayName: "Report Automation Artifacts",
    createdAt: timestamp,
    updatedAt: timestamp
  };
}

function isBrowserUnavailableError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("Executable doesn't exist")
    || message.includes("browserType.launch")
    || message.includes("Could not find Chrome")
    || message.includes("Looks like Playwright was just installed");
}
