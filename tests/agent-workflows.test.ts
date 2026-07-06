import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import test from "node:test";

import { HarnessDatabase } from "../src/db/database";
import { ModelGateway } from "../src/model-runtime";
import { createHarnessService } from "../src/orchestrator";
import { PolicyEngine } from "../src/policy";
import { reportSectionSchema } from "../src/report-automation";
import {
  artifactIndexSnapshotSchema,
  browserQaReportSchema,
  capabilityRecordSchema,
  codeQaRoleHandoffSchema,
  codeQaReportSchema,
  runReplayPacketSchema,
  workflowTemplateSchema
} from "../src/shared/contracts";
import { RunRecord, TaskContract } from "../src/shared/types";
import { ModelRuntime } from "../src/task-runtime";
import { TraceStore } from "../src/trace";
import { WorkspaceManager } from "../src/workspace";
import { buildSingleAgentAnalysisReportSection } from "../src/workflows/single-agent/report-section";
import {
  browserQaAdditionalCheckUrls,
  browserQaGoalForbidsAuthentication,
  browserQaShouldFollowLinks,
  buildBrowserQaTaskPlan,
  renderBrowserQaReportMarkdown
} from "../src/workflows/single-agent/browser-qa";
import { createTestBaseDir, humanReviewedApproval } from "../test-helpers/coordinator-fixtures";

function createGatewayFixture(
  baseDir: string,
  workerProvider: RunRecord["workerProvider"],
  workerModel: string
): { run: RunRecord; task: TaskContract } {
  const timestamp = new Date().toISOString();
  const runId = `run_${workerProvider.replace(/[^a-z0-9]/gi, "_")}`;
  const run: RunRecord = {
    id: runId,
    workflowTemplateId: "research-memo",
    workerProvider,
    workerModel,
    status: "running",
    currentStage: "plan",
    goal: "Exercise provider gateway.",
    workspacePath: path.join(baseDir, ".agent-harness", "runs", runId),
    repoPath: path.join(baseDir, "repo"),
    verifierCommand: ["node", "-e", "process.exit(0)"],
    requestExternalWrite: false,
    repairCount: 0,
    displayName: "provider gateway",
    createdAt: timestamp,
    updatedAt: timestamp
  };
  const task: TaskContract = {
    id: `task_${workerProvider.replace(/[^a-z0-9]/gi, "_")}`,
    runId: run.id,
    role: "researcher",
    objective: "Exercise provider gateway.",
    inputs: {},
    expectedOutputs: [],
    toolAllowlist: ["model:generate"],
    budget: {},
    verifier: {},
    stopConditions: [],
    escalationRules: [],
    status: "running",
    createdAt: timestamp,
    updatedAt: timestamp
  };

  return { run, task };
}

test("research workflow runs end to end and produces research artifacts", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);

  try {
    const created = await service.createRun({
      workflowTemplateId: "research-memo",
      goal: "Research whether the harness runtime can support non-coding workflows.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    assert.equal(created.run.status, "completed");
    assert.equal(created.run.workflowTemplateId, "research-memo");
    assert.equal(created.run.currentStage, "finalize");
    assert.equal(created.summary.currentCheckpoint, "completed");
    assert.equal(created.summary.invariantWarnings.length, 0);

    const artifacts = await service.listArtifacts(created.run.id);
    assert.ok(artifacts.includes("research/evidence-log.md"));
    assert.ok(artifacts.includes("research/evidence-log.json"));
    assert.ok(artifacts.includes("research/memo.md"));
    assert.ok(artifacts.includes("research/memo.json"));
    assert.ok(artifacts.includes("reviews/citation-review.md"));
    assert.ok(artifacts.includes("evals/research-verification.json"));
    assert.ok(artifacts.includes("evals/research-grounding.json"));
    assert.ok(artifacts.includes("final/summary.md"));
    assert.ok(artifacts.includes("final/report-section.json"));
    assert.ok(artifacts.includes("final/report-section.md"));
    assert.ok(!artifacts.includes("work/implementation.md"));

    const memo = await service.readArtifact(created.run.id, "research/memo.md");
    assert.match(memo.content, /Research Memo/);
    assert.match(memo.content, /## Observations/);
    assert.match(memo.content, /## Recommendations/);
    assert.match(memo.content, /## Weak Assumptions/);
    assert.match(memo.content, /## Do Not Trust Without Verifying/);
    assert.match(memo.content, /## Citations/);

    const memoJson = await service.readArtifact(created.run.id, "research/memo.json");
    assert.match(memoJson.content, /"weakAssumptions"/);
    assert.match(memoJson.content, /"doNotTrustWithoutVerifying"/);
    const reportSection = reportSectionSchema.parse(JSON.parse((await service.readArtifact(created.run.id, "final/report-section.json")).content));
    assert.equal(reportSection.schemaVersion, "report.section.v1");
    assert.equal(reportSection.status, "completed");
    assert.equal(reportSection.title, "Research Memo");
    assert.ok(reportSection.evidence.some((evidence) => evidence.artifactPath === "research/memo.json"));
    assert.match((await service.readArtifact(created.run.id, "final/report-section.md")).content, /Research Memo/);

    const timeline = service.getTimeline(created.run.id);
    assert.ok(timeline.some((event) => event.type === "task.completed" && event.actor === "researcher"));
    assert.ok(timeline.some((event) => event.type === "task.completed" && event.actor === "synthesizer"));
    assert.ok(timeline.some((event) => event.type === "task.completed" && event.actor === "citation-verifier"));
    assert.ok(
      timeline.some(
        (event) =>
          event.type === "verifier.passed" &&
          typeof event.payload.evaluatorType === "string" &&
          event.payload.evaluatorType === "deterministic-research-review"
      )
    );
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent analysis preserves embedded structured report sections", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(repoPath, { recursive: true });
  const emittedSection = reportSectionSchema.parse(JSON.parse(
    await fs.readFile(path.join(process.cwd(), "tests/fixtures/report-automation/section-embedded-launch-risk.json"), "utf8")
  ));
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        assert.equal(request.promptKind, "single-agent-work");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify({
            summary: "Structured launch workflow section produced.",
            responseMarkdown: JSON.stringify(emittedSection, null, 2),
            findings: ["First-run auth has no fallback."],
            nextActions: ["Add redirect-based OAuth fallback."]
          })
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-analysis",
      goal: [
        "Produce the Launch Workflow Risk report section as report.section.v1.",
        "Report section ID: launch-workflow-risk",
        "Report section title: Launch Workflow Risk"
      ].join("\n"),
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    assert.equal(created.run.status, "completed");
    const reportSection = reportSectionSchema.parse(JSON.parse((await service.readArtifact(created.run.id, "final/report-section.json")).content));
    assert.equal(reportSection.sectionId, "launch-workflow-risk");
    assert.equal(reportSection.title, "Launch Workflow Risk");
    assert.equal(reportSection.result, "fail");
    assert.equal(reportSection.summary, emittedSection.summary);
    assert.equal(reportSection.findings.length, 1);
    assert.equal(reportSection.findings[0]?.title, "First-run auth has no fallback.");
    assert.equal(reportSection.findings[0]?.evidenceRefs[0], "auth-evidence");
    assert.equal(reportSection.evidence[0]?.label, "Login path review");
    assert.equal(reportSection.scores[0]?.score, 42);
    assert.equal(reportSection.checklist[0]?.status, "fail");
    assert.notEqual(reportSection.summary, "report.section.v1");
    assert.notEqual(reportSection.summary, "{");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent analysis promotes result payload findings into report sections", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(repoPath, { recursive: true });
  const responseMarkdown = [
    "## Payment And Billing Workflow Review",
    "- `schemaVersion`: `report.section.v1`",
    "- `sectionId`: `payment-billing`",
    "- `result`: `not_applicable`",
    "",
    "**Customer narrative**",
    "- The observed app tree does not include a payment processor, checkout, subscription, invoice, or charge path.",
    "- Launch readiness is watchlisted because static review is clean, but sandbox execution failed.",
    "",
    "**ReportOps measurements**",
    "- `security.auth-data-surface`",
    "  - `result`: `watch`",
    "  - `score`: `67`",
    "  - `scoreLabel`: `Moderate auth scope`",
    "  - `evidence`",
    "    - `Owner-scoped user records`: [firestore.rules](firestore.rules) limits reads and writes to the owner.",
    "- `launch.workflow-risk`",
    "  - `result`: `watch`",
    "  - `score`: `58`",
    "  - `scoreLabel`: `Watchlisted launch path`",
    "  - `evidence`",
    "    - `Validation gap`: [quality/preflight-summary.json](quality/preflight-summary.json) is warning-level."
  ].join("\n");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        assert.equal(request.promptKind, "single-agent-work");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify({
            summary: "Payment and billing is not applicable for the observed snapshot.",
            responseMarkdown,
            findings: [
              "No payment, checkout, subscription, or invoice workflow is present, so the billing outcome is not_applicable.",
              "Launch validation is watchlisted because the sandbox failed before running commands."
            ],
            nextActions: [
              "If billing is added later, isolate it into a dedicated namespace.",
              "Re-run a live smoke test once sandbox or browser validation is available."
            ]
          })
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-analysis",
      goal: [
        "Produce the Payment And Billing Workflow Review report section as report.section.v1.",
        "Report section ID: payment-billing",
        "Report section title: Payment And Billing Workflow Review"
      ].join("\n"),
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    assert.equal(created.run.status, "completed");
    const reportSection = reportSectionSchema.parse(JSON.parse((await service.readArtifact(created.run.id, "final/report-section.json")).content));
    assert.equal(reportSection.sectionId, "payment-billing");
    assert.equal(reportSection.result, "not_applicable");
    assert.equal(reportSection.summary, "Payment and billing is not applicable for the observed snapshot.");
    assert.equal(reportSection.findings.length, 2);
    assert.match(reportSection.findings[0]?.title ?? "", /No payment/);
    assert.match(reportSection.findings[0]?.recommendation ?? "", /billing is added/);
    assert.ok(reportSection.evidence.some((evidence) => evidence.artifactPath === "work/result.json"));
    assert.ok(reportSection.evidence.some((evidence) => evidence.artifactPath === "firestore.rules"));
    assert.equal(reportSection.scores.find((score) => score.dimension === "security.auth-data-surface")?.score, 67);
    assert.equal(reportSection.scores.find((score) => score.dimension === "launch.workflow-risk")?.label, "Watchlisted launch path");
    assert.equal(reportSection.checklist[0]?.status, "not-applicable");
    assert.ok(reportSection.customerNarrativeParagraphs?.some((paragraph) => paragraph.includes("does not include a payment processor")));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("single-agent analysis fallback emits artifact-backed report sections for report workflows", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  const workspacePath = path.join(baseDir, "workspace");
  const workspace = new WorkspaceManager();
  const run = {
    id: "run_artifact_backed_analysis",
    workflowTemplateId: "single-agent-analysis",
    workerProvider: "codex",
    workerModel: "test-model",
    status: "running",
    currentStage: "finalize",
    goal: [
      "Produce the Code Quality And Architecture Review report section as report.section.v1.",
      "Report section ID: architecture",
      "Report section title: Code Quality And Architecture Review"
    ].join("\n"),
    workspacePath,
    repoPath,
    verifierCommand: ["node", "-e", "process.exit(0)"],
    requestExternalWrite: false,
    repairCount: 0,
    displayName: "artifact backed analysis fixture",
    createdAt: "2026-06-11T00:00:00.000Z",
    updatedAt: "2026-06-11T00:00:00.000Z"
  } as RunRecord;

  try {
    await fs.mkdir(repoPath, { recursive: true });
    await workspace.initializeWorkspace(run);
    await workspace.writeArtifact(run, "source/source-manifest.json", `${JSON.stringify({
      schemaVersion: "source.manifest.v1",
      fileCount: 29,
      languages: [{ language: "TypeScript", fileCount: 14, bytes: 267529 }],
      packageManifests: [{ path: "package.json", kind: "node-package" }]
    }, null, 2)}\n`);
    await workspace.writeArtifact(run, "source/quarantine-report.json", `${JSON.stringify({
      schemaVersion: "source.quarantine-report.v1",
      status: "passed",
      fileCount: 29,
      findings: []
    }, null, 2)}\n`);
    await workspace.writeArtifact(run, "quality/preflight-summary.json", `${JSON.stringify({
      schemaVersion: "quality.preflight-summary.v1",
      status: "warning",
      source: {
        fileCount: 29,
        languages: [{ language: "TypeScript", fileCount: 14, bytes: 267529 }]
      },
      dimensions: [
        { id: "documentation", label: "Documentation Posture", score: 78, status: "warn", signals: [{ status: "warn", note: "Architecture notes are missing." }] },
        { id: "tests", label: "Test Posture", score: 55, status: "warn", signals: [{ status: "warn", note: "No obvious test files were found." }] },
        { id: "lint-types", label: "Lint And Type Posture", score: 89, status: "pass", signals: [] }
      ]
    }, null, 2)}\n`);
    await workspace.writeArtifact(run, "sandbox/sandbox-summary.json", `${JSON.stringify({
      schemaVersion: "sandbox.summary.v1",
      status: "failed",
      exitCode: 125
    }, null, 2)}\n`);
    const artifacts = await workspace.listArtifacts(run);
    const reportSection = await buildSingleAgentAnalysisReportSection(
      run,
      workspace,
      "# Final Summary\n\nThis run used deterministic fallback mode, so no live model reasoning was performed.",
      artifacts,
      {
        summary: "Deterministic fallback single-agent response prepared.",
        responseMarkdown: "This run used deterministic fallback mode, so no live model reasoning was performed.",
        findings: [],
        nextActions: ["Enable live models for model-backed specialist output."]
      }
    );

    assert.equal(reportSection.sectionId, "architecture");
    assert.equal(reportSection.metadata?.producer, "artifact-backed-single-agent-analysis");
    assert.notEqual(reportSection.result, "not_applicable");
    assert.notEqual(reportSection.scores[0]?.score, 75);
    assert.ok(reportSection.evidence.some((evidence) => evidence.artifactPath === "source/source-manifest.json"));
    assert.ok(reportSection.evidence.some((evidence) => evidence.artifactPath === "quality/preflight-summary.json"));
    assert.ok(reportSection.findings.length > 0);
    assert.ok(reportSection.findings.some((finding) => finding.id === "dependency-context-missing"));
    assert.ok(reportSection.findings.some((finding) => finding.id === "database-scope-unavailable"));
    assert.match(reportSection.narrative ?? "", /database review was outside the supplied scope/i);
    assert.match(reportSection.summary, /source inventory|Architecture review/i);
    assert.ok(reportSection.checklist.some((item) => item.label === "Quality initial review checks reviewed"));

    const dependencyBackedSection = await buildSingleAgentAnalysisReportSection(
      {
        ...run,
        id: "run_artifact_backed_analysis_with_dependencies",
        goal: [
          run.goal,
          "Completed dependency sections to synthesize from:",
          "- Security And Data Exposure Review (security-data-exposure) status: completed, run: run_security",
          "  Summary: Security review found dependency and auth risks.",
          "  Scores: Security readiness 58; Dependency risk 62",
          "  Findings:",
          "  - high: Token-like material was present in source. Recommendation: Remove and rotate the token before launch.",
          "Use these completed dependency sections for read-only synthesis. Do not propose repository edits or modify files."
        ].join("\n")
      },
      workspace,
      "# Final Summary\n\nThis run used deterministic fallback mode, so no live model reasoning was performed.",
      artifacts,
      {
        summary: "Deterministic fallback single-agent response prepared.",
        responseMarkdown: "This run used deterministic fallback mode, so no live model reasoning was performed.",
        findings: [],
        nextActions: ["Enable live models for model-backed specialist output."]
      }
    );

    assert.equal(dependencyBackedSection.findings.some((finding) => finding.id === "dependency-context-missing"), false);
    assert.ok(dependencyBackedSection.evidence.some((evidence) => evidence.label === "Upstream Security And Data Exposure Review"));
    assert.ok(dependencyBackedSection.findings.some((finding) => finding.id === "dependency-security-data-exposure-1"));
    assert.ok(dependencyBackedSection.findings.some((finding) => finding.id === "dependency-score-security-data-exposure-1"));
    assert.ok(dependencyBackedSection.findings.some((finding) => finding.id === "database-scope-unavailable"));
    assert.ok((dependencyBackedSection.scores[0]?.score ?? 100) <= 67);
    assert.equal((dependencyBackedSection.metadata?.dependencySections as Array<{ sectionId?: string }> | undefined)?.[0]?.sectionId, "security-data-exposure");

    await workspace.writeArtifact(run, "sandbox/sandbox-summary.json", `${JSON.stringify({
      schemaVersion: "sandbox.summary.v1",
      status: "completed",
      exitCode: 0,
      collectedArtifacts: ["dist/index.html"],
      phases: [
        { id: "build", status: "completed", network: "none", effectiveDockerNetwork: "none", exitCode: 0 }
      ],
      networkPolicy: {
        requested: "enabled-for-dependency-install",
        effectiveDockerNetwork: "bridge",
        staticInspectionNetworkDisabled: false
      }
    }, null, 2)}\n`);
    const performanceSection = await buildSingleAgentAnalysisReportSection(
      {
        ...run,
        id: "run_artifact_backed_performance",
        goal: [
          "Produce the Performance Review report section as report.section.v1.",
          "Report section ID: performance",
          "Report section title: Performance Review"
        ].join("\n")
      },
      workspace,
      "# Final Summary\n\nThis run used deterministic fallback mode, so no live model reasoning was performed.",
      artifacts,
      {
        summary: "Deterministic fallback single-agent response prepared.",
        responseMarkdown: "This run used deterministic fallback mode, so no live model reasoning was performed.",
        findings: [],
        nextActions: ["Enable live models for model-backed specialist output."]
      }
    );

    assert.equal(performanceSection.sectionId, "performance");
    assert.equal(performanceSection.status, "partial");
    assert.equal(performanceSection.result, "watch");
    assert.equal(performanceSection.findings.some((finding) => finding.id === "sandbox-failed"), false);
    assert.equal(performanceSection.findings.some((finding) => finding.id === "dependency-context-missing"), false);
    assert.ok(performanceSection.findings.some((finding) => finding.id === "network-evidence-missing"));
    assert.doesNotMatch(`${performanceSection.summary}\n${performanceSection.customerNarrative}`, /sandbox status is failed|Restore Docker|configured sandbox runtime/i);
    assert.match(performanceSection.summary, /completed sandbox evidence/i);
    assert.ok(performanceSection.scores.every((score) => score.evidenceRefs.length > 0));
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("provider smoke workflow verifies model plumbing without research quality gates", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);

  try {
    const created = await service.createRun({
      workflowTemplateId: "provider-smoke",
      goal: "Verify provider plumbing with a structured smoke response.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    assert.equal(created.run.status, "completed");
    assert.equal(created.run.workflowTemplateId, "provider-smoke");
    assert.equal(created.run.currentStage, "finalize");
    assert.equal(created.summary.currentCheckpoint, "completed");

    const artifacts = await service.listArtifacts(created.run.id);
    assert.ok(artifacts.includes("provider-smoke/result.json"));
    assert.ok(artifacts.includes("provider-smoke/result.md"));
    assert.ok(artifacts.includes("evals/provider-smoke-verification.json"));
    assert.ok(artifacts.includes("final/summary.md"));

    const result = JSON.parse((await service.readArtifact(created.run.id, "provider-smoke/result.json")).content) as {
      ok: boolean;
      provider: string;
    };
    assert.equal(result.ok, true);
    assert.equal(result.provider, "codex");
    const smokeTask = created.tasks.find((task) => task.role === "provider-smoke");
    assert.deepEqual(smokeTask?.inputs.agentProfile, {
      role: "provider-smoke",
      provider: "codex",
      model: "gpt-5.4-mini",
      promptProfile: "balanced",
      toolAllowlist: [
        "model:generate",
        "workspace-write",
        "filesystem:workspace-write",
        "filesystem:read",
        "agent:ask",
        "agent:classifier",
        "repo:check",
        "verifier:command"
      ],
      allowedPolicyClasses: ["read-only", "write-to-workspace"],
      skillIds: ["provider-eval"]
    });
    assert.ok(created.evaluations.some((evaluation) => evaluation.evaluatorType === "provider-smoke" && evaluation.status === "passed"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model call deadline extends while the worker emits progress", async () => {
  const previousTimeout = process.env.AGENT_HARNESS_MODEL_TIMEOUT_MS;
  process.env.AGENT_HARNESS_MODEL_TIMEOUT_MS = "50";
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        await new Promise((resolve) => setTimeout(resolve, 30));
        request.onOutput?.({ stream: "stderr", text: "still inspecting\n" });
        await new Promise((resolve) => setTimeout(resolve, 30));
        request.onOutput?.({ stream: "stderr", text: "still producing result\n" });
        await new Promise((resolve) => setTimeout(resolve, 30));
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify({
            ok: true,
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-model",
            checks: ["Progress output kept the idle watchdog alive."]
          })
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "provider-smoke",
      goal: "Verify active model work is not cut off by a fixed wall-clock timeout.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    assert.equal(created.run.status, "completed", JSON.stringify(created.summary.lastFailure));
    assert.ok(service.getTimeline(created.run.id).some((event) => event.type === "model.output" && /extending idle watchdog/.test(JSON.stringify(event.payload))));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
    if (previousTimeout === undefined) {
      delete process.env.AGENT_HARNESS_MODEL_TIMEOUT_MS;
    } else {
      process.env.AGENT_HARNESS_MODEL_TIMEOUT_MS = previousTimeout;
    }
  }
});

test("provider smoke verifier rejects structured but unsuccessful provider responses", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: JSON.stringify({
            ok: false,
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-model",
            summary: "Provider returned structured JSON but did not report success.",
            checks: ["json-parse"]
          })
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "provider-smoke",
      goal: "Reject ok false smoke response.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    assert.equal(created.run.status, "failed");
    assert.match(created.summary.lastFailure?.reason ?? "", /provider-smoke-verification-failed/);
    assert.ok(created.evaluations.some((evaluation) => evaluation.status === "failed" && evaluation.findings.some((finding) => finding.includes("payload-ok"))));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("research memo omits internal response requirements from rendered topic", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);

  try {
    const created = await service.createRun({
      workflowTemplateId: "research-memo",
      goal: [
        "Inspect the selected research sources and write a concise, polished summary of the content.",
        "Requirements:",
        "- Write the answer directly in this chat as rendered markdown.",
        "- Include inline citations for every factual claim, every bullet, and every numbered item.",
        "- Do not show workflow plans, artifact lists, proposed artifact content, or internal implementation notes.",
        "Selected web links:",
        "- https://insightsoftware.com/",
        "- https://insightsoftware.com/about/",
        "Selected files:",
        "- Director of Web Engineering (1).pdf",
        "",
        "Attached files provided by the user:",
        "- Director of Web Engineering (1).pdf (application/pdf, local path: conversations/example.pdf)"
      ].join("\n"),
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    assert.equal(created.run.status, "completed");
    const memo = await service.readArtifact(created.run.id, "research/memo.md");
    assert.match(memo.content, /## Topic\nInspect the selected research sources and write a concise, polished summary of the content\./);
    assert.doesNotMatch(memo.content, /Requirements:/);
    assert.doesNotMatch(memo.content, /Write the answer directly in this chat/);
    assert.doesNotMatch(memo.content, /Selected web links:/);
    assert.doesNotMatch(memo.content, /Attached files provided by the user:/);
    const finalSummary = await service.readArtifact(created.run.id, "final/summary.md");
    assert.match(finalSummary.content, /Goal: Inspect the selected research sources and write a concise, polished summary of the content\./);
    assert.doesNotMatch(finalSummary.content, /Requirements:/);
    assert.doesNotMatch(finalSummary.content, /Write the answer directly in this chat/);
    assert.doesNotMatch(finalSummary.content, /Selected web links:/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("research memo removes source extraction mechanics from recommendations", async () => {
  const baseDir = await createTestBaseDir();
  const evidence = {
    evidenceItems: [
      {
        id: "ev_company",
        citation: "repo://[Lineos AI](https://insightsoftware.com/insightsoftware-ai/)",
        claim: "The company page describes AI product claims.",
        claimType: "observation",
        sourceExcerpt: "Lineos AI product claims.",
        confidence: "high",
        limitations: ["Company self-description."]
      },
      {
        id: "ev_role",
        citation: "[Director of Web Engineering (1).pdf]",
        claim: "The uploaded role document is selected source material.",
        claimType: "observation",
        sourceExcerpt: "Director of Web Engineering.",
        confidence: "medium",
        limitations: ["Uploaded source."]
      },
      {
        id: "ev_about",
        citation: "https://insightsoftware.com/about/",
        claim: "The About page provides company context.",
        claimType: "observation",
        sourceExcerpt: "Company context.",
        confidence: "medium",
        limitations: ["Company self-description."]
      }
    ],
    openQuestions: []
  };
  const memo = {
    observations: [
      {
        id: "obs_company",
        text: "The company page should be treated as self-description.",
        evidenceIds: ["ev_company"],
        citations: ["repo://[Lineos AI](https://insightsoftware.com/insightsoftware-ai/)"]
      },
      {
        id: "obs_role",
        text: "The selected role source is relevant to the research request.",
        evidenceIds: ["ev_role"],
        citations: ["[Director of Web Engineering (1).pdf]"]
      },
      {
        id: "obs_about",
        text: "The About page provides company context for interpreting the selected sources.",
        evidenceIds: ["ev_about"],
        citations: ["https://insightsoftware.com/about/"]
      }
    ],
    recommendations: [
      {
        id: "rec_company",
        text: "Use the company and product pages as self-description only.",
        observationIds: ["obs_company"],
        citations: ["repo://[Lineos AI](https://insightsoftware.com/insightsoftware-ai/)"],
        speculative: false
      },
      {
        id: "rec_about",
        text: "Use the About page for company context when summarizing the selected sources.",
        observationIds: ["obs_about"],
        citations: ["https://insightsoftware.com/about/"],
        speculative: false
      },
      {
        id: "rec_pdf",
        text: "Treat the job details as provisional unless the attached PDF can be extracted or the original posting is confirmed.",
        observationIds: ["obs_role"],
        citations: ["[Director of Web Engineering (1).pdf]"],
        speculative: false
      }
    ],
    weakAssumptions: [
      {
        id: "weak_vendor",
        text: "The company page is vendor self-description.",
        observationIds: ["obs_company"],
        citations: ["repo://[Lineos AI](https://insightsoftware.com/insightsoftware-ai/)"]
      }
    ],
    doNotTrustWithoutVerifying: [
      {
        id: "verify_vendor",
        text: "Do not treat the AI claims as independently audited.",
        observationIds: ["obs_company"],
        citations: ["repo://[Lineos AI](https://insightsoftware.com/insightsoftware-ai/)"]
      }
    ],
    citations: ["repo://[Lineos AI](https://insightsoftware.com/insightsoftware-ai/)", "[Director of Web Engineering (1).pdf]"]
  };
  const gateway: ModelGateway = {
    async generate(request) {
      const payload =
        request.promptKind === "research-plan"
          ? {
              repoFindings: ["Selected sources are available."],
              candidateSources: ["https://insightsoftware.com/insightsoftware-ai/", "Director of Web Engineering (1).pdf"],
              planSteps: ["Collect evidence.", "Write memo."],
              risks: ["PDF extraction must not become a user recommendation."]
            }
          : request.promptKind === "research-evidence"
            ? evidence
            : memo;

      return {
        provider: request.run.workerProvider,
        model: request.run.workerModel ?? "test-model",
        text: JSON.stringify(payload)
      };
    }
  };
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: gateway
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "research-memo",
      goal: "Inspect selected sources.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    assert.equal(created.run.status, "completed");
    const memoArtifact = await service.readArtifact(created.run.id, "research/memo.md");
    assert.match(memoArtifact.content, /Use the company and product pages as self-description only/);
    assert.match(memoArtifact.content, /\[Lineos AI\]\(https:\/\/insightsoftware\.com\/insightsoftware-ai\/\)/);
    assert.doesNotMatch(memoArtifact.content, /repo:\/\/\[Lineos AI\]/);
    assert.doesNotMatch(memoArtifact.content, /attached PDF can be extracted/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("research verifier failures trigger bounded model repair and re-verification", async () => {
  const baseDir = await createTestBaseDir();
  const evidence = {
    evidenceItems: [
      {
        id: "ev_goal",
        citation: "goal://user-request",
        claim: "The run is evaluating provider-backed research repair behavior.",
        claimType: "constraint",
        sourceExcerpt: "provider-backed research repair behavior",
        confidence: "medium",
        limitations: ["Goal text is intent, not implementation proof."]
      },
      {
        id: "ev_plan",
        citation: "repo://plan.md",
        claim: "The plan requires explicit evidence, verifier feedback, and bounded repair.",
        claimType: "constraint",
        sourceExcerpt: "explicit evidence, verifier feedback, and bounded repair",
        confidence: "high",
        limitations: []
      },
      {
        id: "ev_state",
        citation: "repo://repository-state",
        claim: "Repository state and generated artifacts can be used to verify model-call repair behavior.",
        claimType: "observation",
        sourceExcerpt: "generated artifacts can be used to verify model-call repair behavior",
        confidence: "medium",
        limitations: ["Repository-state is harness-generated."]
      }
    ],
    openQuestions: ["Which verifier findings remain after repair?"]
  };
  const repairedMemo = {
    observations: [
      {
        id: "obs_policy",
        text: "The current runtime enforces approval boundaries and mediated execution for provider verification.",
        evidenceIds: ["ev_goal", "ev_plan"],
        citations: ["goal://user-request", "repo://plan.md"]
      },
      {
        id: "obs_trace",
        text: "Task execution provides a stable mediation point for tracing tool activity and model calls.",
        evidenceIds: ["ev_plan", "ev_state"],
        citations: ["repo://plan.md", "repo://repository-state"]
      },
      {
        id: "obs_gap",
        text: "The remaining weakness is whether recommendations stay tightly grounded in evidence.",
        evidenceIds: ["ev_goal", "ev_state"],
        citations: ["goal://user-request", "repo://repository-state"]
      }
    ],
    recommendations: [
      {
        id: "rec_grounding",
        text: "Require each recommendation to map back to explicit observations and evidence before it is trusted.",
        observationIds: ["obs_trace", "obs_gap"],
        citations: ["repo://plan.md", "repo://repository-state"],
        speculative: false
      },
      {
        id: "rec_readiness",
        text: "Do not claim provider verification readiness until approval boundaries and mediated execution are verified directly.",
        observationIds: ["obs_policy"],
        citations: ["goal://user-request", "repo://plan.md"],
        speculative: false
      }
    ],
    weakAssumptions: [
      {
        id: "weak_scope",
        text: "Provider verification readiness should not be trusted unless mediated execution is verified directly.",
        observationIds: ["obs_policy", "obs_gap"],
        citations: ["goal://user-request", "repo://plan.md"]
      }
    ],
    doNotTrustWithoutVerifying: [
      {
        id: "verify_model_calls",
        text: "Do not trust provider execution claims until model calls and verifier outputs are inspected.",
        observationIds: ["obs_trace"],
        citations: ["repo://plan.md", "repo://repository-state"]
      }
    ],
    citations: ["goal://user-request", "repo://plan.md", "repo://repository-state"]
  };
  const gateway: ModelGateway = {
    async generate(request) {
      const payload =
        request.promptKind === "research-plan"
          ? {
              repoFindings: ["repo://README.md indicates a test fixture for repair behavior."],
              candidateSources: ["repo://README.md", "repo://repository-state"],
              planSteps: ["Collect evidence.", "Draft memo.", "Verify and repair if needed."],
              risks: ["Initial memo may fail verifier checks."]
            }
          : request.promptKind === "research-evidence"
            ? evidence
            : request.promptKind === "research-synthesis"
              ? {
                  observations: [
                    {
                      id: "obs_bad",
                      text: "The memo has one weak observation.",
                      evidenceIds: ["ev_goal"],
                      citations: ["goal://user-request"]
                    }
                  ],
                  recommendations: [
                    {
                      id: "rec_bad",
                      text: "Ship an unsupported production dashboard with unrelated integrations immediately.",
                      observationIds: [],
                      citations: [],
                      speculative: false
                    }
                  ],
                  weakAssumptions: [],
                  doNotTrustWithoutVerifying: [],
                  citations: ["goal://user-request"]
                }
              : {
                  ...evidence,
                  ...repairedMemo,
                  repairNotes: ["Verifier findings were repaired by grounding recommendations and warnings."]
                };

      return {
        provider: request.run.workerProvider,
        model: request.run.workerModel ?? "test-model",
        text: JSON.stringify(payload)
      };
    }
  };
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: gateway
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "research-memo",
      goal: "Research provider-backed repair behavior.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    assert.equal(created.run.status, "completed");
    assert.equal(created.run.repairCount, 1);
    assert.ok(created.evaluations.some((evaluation) => evaluation.status === "failed"));
    assert.ok(created.evaluations.some((evaluation) => evaluation.status === "passed"));

    const artifacts = await service.listArtifacts(created.run.id);
    assert.ok(artifacts.includes("repairs/research-repair-1.json"));
    assert.ok(artifacts.includes("repairs/pre-repair-memo-1.json"));

    const memo = JSON.parse((await service.readArtifact(created.run.id, "research/memo.json")).content) as {
      recommendations: Array<{ id: string }>;
    };
    assert.ok(memo.recommendations.some((recommendation) => recommendation.id === "rec_grounding"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("research transcript requests fail when transcript cannot be retrieved", async () => {
  const baseDir = await createTestBaseDir();
  const evidence = {
    evidenceItems: [
      {
        id: "ev_goal",
        citation: "goal://user-request",
        claim: "The user asked for a YouTube transcript and supporting materials.",
        claimType: "constraint",
        sourceExcerpt: "get the transcript from this YT video",
        confidence: "high",
        limitations: ["The user contract requires transcript retrieval before synthesis."]
      },
      {
        id: "youtube_gap_1",
        citation: "https://www.youtube.com/watch?v=jwtpMSRAPAQ",
        claim: "The transcript or captions could not be retrieved from the requested YouTube video.",
        claimType: "gap",
        sourceExcerpt: "Failed to fetch https://www.youtube.com/watch?v=jwtpMSRAPAQ: Cache miss",
        confidence: "high",
        limitations: ["A fetch failure is not proof that captions do not exist; it only proves they were not accessible here."]
      },
      {
        id: "video_meta_1",
        citation: "https://1minutesignal.com/signal/enterprise-ai-implementation-war",
        claim: "A third-party summary page provides metadata for the requested video.",
        claimType: "observation",
        sourceExcerpt: "May 14, 2026 25m 53s video length",
        confidence: "medium",
        limitations: ["This is a third-party summary page, not the YouTube source or a transcript."]
      }
    ],
    openQuestions: ["Can the transcript be retrieved from another authorized source?"]
  };
  const memo = {
    observations: [
      {
        id: "obs_request",
        text: "The request requires transcript retrieval before synthesis.",
        evidenceIds: ["ev_goal"],
        citations: ["goal://user-request"]
      },
      {
        id: "obs_gap",
        text: "The requested transcript was not accessible in this run.",
        evidenceIds: ["youtube_gap_1"],
        citations: ["https://www.youtube.com/watch?v=jwtpMSRAPAQ"]
      },
      {
        id: "obs_secondary",
        text: "Only secondary video metadata was available.",
        evidenceIds: ["video_meta_1"],
        citations: ["https://1minutesignal.com/signal/enterprise-ai-implementation-war"]
      }
    ],
    recommendations: [
      {
        id: "rec_stop",
        text: "Stop before synthesis because transcript retrieval was required.",
        observationIds: ["obs_request", "obs_gap"],
        citations: ["goal://user-request", "https://www.youtube.com/watch?v=jwtpMSRAPAQ"],
        speculative: false
      },
      {
        id: "rec_retry",
        text: "Retry only if an authorized transcript or captions source is available.",
        observationIds: ["obs_gap", "obs_secondary"],
        citations: ["https://www.youtube.com/watch?v=jwtpMSRAPAQ", "https://1minutesignal.com/signal/enterprise-ai-implementation-war"],
        speculative: false
      }
    ],
    weakAssumptions: [
      {
        id: "weak_secondary",
        text: "Secondary metadata cannot substitute for the requested transcript.",
        observationIds: ["obs_secondary"],
        citations: ["https://1minutesignal.com/signal/enterprise-ai-implementation-war"]
      }
    ],
    doNotTrustWithoutVerifying: [
      {
        id: "verify_transcript",
        text: "Do not trust a conversation summary until the transcript or captions are retrieved.",
        observationIds: ["obs_request", "obs_gap"],
        citations: ["goal://user-request", "https://www.youtube.com/watch?v=jwtpMSRAPAQ"]
      }
    ],
    citations: [
      "goal://user-request",
      "https://www.youtube.com/watch?v=jwtpMSRAPAQ",
      "https://1minutesignal.com/signal/enterprise-ai-implementation-war"
    ]
  };
  const gateway: ModelGateway = {
    async generate(request) {
      const payload =
        request.promptKind === "research-plan"
          ? {
              repoFindings: ["goal://user-request requires transcript retrieval."],
              candidateSources: ["repo://repository-state"],
              planSteps: ["Try to retrieve transcript.", "Stop if transcript is unavailable."],
              risks: ["Secondary sources may not satisfy the transcript request."]
            }
          : request.promptKind === "research-evidence"
            ? evidence
            : request.promptKind === "research-synthesis"
              ? memo
              : {
                  ...evidence,
                  ...memo,
                  repairNotes: ["Transcript remained unavailable after repair."]
                };

      return {
        provider: request.run.workerProvider,
        model: request.run.workerModel ?? "test-model",
        text: JSON.stringify(payload)
      };
    }
  };
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: gateway
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "research-memo",
      goal: "Can you get the transcript from this YouTube video and then search the web for relevant materials? https://www.youtube.com/watch?v=jwtpMSRAPAQ",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    assert.equal(created.run.status, "failed");
    assert.match(created.summary.lastFailure?.reason ?? "", /transcript or captions could not be retrieved/i);
    assert.ok(created.evaluations.some((evaluation) => evaluation.status === "failed" && evaluation.findings.some((finding) => finding.includes("critical-source-retrieved"))));
    const artifacts = await service.listArtifacts(created.run.id);
    assert.ok(artifacts.includes("research/evidence-log.md"));
    assert.ok(artifacts.includes("evals/research-verification.json"));
    assert.ok(!artifacts.includes("final/summary.md"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("research transcript requests can use a pasted transcript as source material", async () => {
  const baseDir = await createTestBaseDir();
  const transcript = [
    "Transcript:",
    "0:00",
    "This is a pasted transcript from the requested video.",
    "0:04",
    "It explains that finance, hyperscalers, and companies are converging around agentic workflow deployment.",
    "0:11",
    "The transcript is provided directly by the user as the primary source material for this run.",
    "0:20",
    "The research should use this transcript and then compare the themes against supporting web sources.",
    "0:31",
    "Implementation services, forward deployed engineering, governance, and workflow redesign are the key themes.",
    "0:43",
    "The pasted text is long enough to be treated as supplied source material for deterministic verification."
  ].join("\n");
  const evidence = {
    evidenceItems: [
      {
        id: "ev_transcript",
        citation: "goal://user-request",
        claim: "The user supplied a transcript for the requested YouTube video.",
        claimType: "observation",
        sourceExcerpt: "Transcript: 0:00 This is a pasted transcript from the requested video.",
        confidence: "high",
        limitations: ["The transcript is user-supplied, not independently fetched from YouTube captions."]
      },
      {
        id: "ev_support_1",
        citation: "https://example.com/supporting-source-1",
        claim: "A supporting source discusses forward deployed engineering and enterprise workflow implementation.",
        claimType: "observation",
        sourceExcerpt: "Forward deployed teams help enterprises implement AI workflows.",
        confidence: "medium",
        limitations: ["Synthetic test source."]
      },
      {
        id: "ev_support_2",
        citation: "https://example.com/supporting-source-2",
        claim: "A supporting source discusses governance and workflow redesign for enterprise AI.",
        claimType: "observation",
        sourceExcerpt: "Governance and workflow redesign are enterprise adoption requirements.",
        confidence: "medium",
        limitations: ["Synthetic test source."]
      }
    ],
    openQuestions: ["Should the pasted transcript be independently validated later?"]
  };
  const memo = {
    observations: [
      {
        id: "obs_transcript",
        text: "The pasted transcript is available as primary source material for the requested video.",
        evidenceIds: ["ev_transcript"],
        citations: ["goal://user-request"]
      },
      {
        id: "obs_support",
        text: "Supporting sources align with the transcript themes around enterprise implementation and workflow redesign.",
        evidenceIds: ["ev_support_1", "ev_support_2"],
        citations: ["https://example.com/supporting-source-1", "https://example.com/supporting-source-2"]
      }
    ],
    recommendations: [
      {
        id: "rec_use",
        text: "Use the pasted transcript as the initial source material, while labeling it as user-supplied.",
        observationIds: ["obs_transcript"],
        citations: ["goal://user-request"],
        speculative: false
      },
      {
        id: "rec_compare",
        text: "Compare transcript themes against supporting web sources before making broader claims.",
        observationIds: ["obs_support"],
        citations: ["https://example.com/supporting-source-1", "https://example.com/supporting-source-2"],
        speculative: false
      }
    ],
    weakAssumptions: [
      {
        id: "weak_user_supplied",
        text: "The pasted transcript is complete and faithful to the original YouTube video.",
        observationIds: ["obs_transcript"],
        citations: ["goal://user-request"]
      }
    ],
    doNotTrustWithoutVerifying: [
      {
        id: "verify_transcript",
        text: "Do not treat the pasted transcript as independently retrieved YouTube captions.",
        observationIds: ["obs_transcript"],
        citations: ["goal://user-request"]
      }
    ],
    citations: ["goal://user-request", "https://example.com/supporting-source-1", "https://example.com/supporting-source-2"]
  };
  const gateway: ModelGateway = {
    async generate(request) {
      const payload =
        request.promptKind === "research-plan"
          ? {
              repoFindings: ["The user provided transcript text in the goal."],
              candidateSources: ["goal://user-request", "https://example.com/supporting-source-1", "https://example.com/supporting-source-2"],
              planSteps: ["Use the supplied transcript as source material.", "Compare themes against supporting sources."],
              risks: ["The transcript is user-supplied and should be labeled that way."]
            }
          : request.promptKind === "research-evidence"
            ? evidence
            : memo;

      return {
        provider: request.run.workerProvider,
        model: request.run.workerModel ?? "test-model",
        text: JSON.stringify(payload)
      };
    }
  };
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: gateway
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "research-memo",
      goal: `Transcript analysis request for this YT video. Use the source material and search the web for relevant supporting materials. https://www.youtube.com/watch?v=jwtpMSRAPAQ\n\n${transcript}`,
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    assert.equal(created.run.status, "completed");
    assert.ok(!created.evaluations.some((evaluation) => evaluation.findings.some((finding) => finding.includes("critical-source-retrieved"))));
    const artifacts = await service.listArtifacts(created.run.id);
    assert.ok(artifacts.includes("final/summary.md"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model runtime honors task agent profile provider and model overrides", async () => {
  const baseDir = await createTestBaseDir();
  const database = new HarnessDatabase(path.join(baseDir, "agent-profile.db"));
  const trace = new TraceStore(database);
  let seenProvider = "";
  let seenModel = "";
  const gateway: ModelGateway = {
    async generate(request) {
      seenProvider = request.run.workerProvider;
      seenModel = request.run.workerModel ?? "";
      return {
        provider: request.run.workerProvider,
        model: request.run.workerModel ?? "default",
        text: JSON.stringify({ ok: true })
      };
    }
  };
  const timestamp = new Date().toISOString();
  const run: RunRecord = {
    id: "run_agent_profile",
    workflowTemplateId: "provider-smoke",
    workerProvider: "codex",
    workerModel: "gpt-5.4-mini",
    status: "running",
    currentStage: "execute",
    goal: "Exercise agent profile overrides.",
    workspacePath: path.join(baseDir, ".agent-harness", "runs", "run_agent_profile"),
    repoPath: path.join(baseDir, "repo"),
    verifierCommand: ["node", "-e", "process.exit(0)"],
    requestExternalWrite: false,
    repairCount: 0,
    displayName: "agent profile",
    createdAt: timestamp,
    updatedAt: timestamp
  };
  const task: TaskContract = {
    id: "task_agent_profile",
    runId: run.id,
    role: "provider-smoke",
    objective: "Exercise agent profile overrides.",
    inputs: {
      agentProfile: {
        role: "provider-smoke",
        provider: "opencode-zen",
        model: "opencode/gpt-5-nano",
        promptProfile: "balanced"
      }
    },
    expectedOutputs: [],
    toolAllowlist: ["model:generate"],
    budget: {},
    verifier: {},
    stopConditions: [],
    escalationRules: [],
    status: "running",
    createdAt: timestamp,
    updatedAt: timestamp
  };
  const model = new ModelRuntime(run, task, new PolicyEngine(), trace, gateway, true);

  try {
    assert.deepEqual(
      await model.generateJson({
        promptKind: "test",
        systemPrompt: "Return JSON.",
        userPrompt: "{}"
      }),
      { ok: true }
    );
    assert.equal(seenProvider, "opencode-zen");
    assert.equal(seenModel, "opencode/gpt-5-nano");
    assert.equal(model.getModelCalls()[0]?.provider, "opencode-zen");
    assert.match(model.getModelCalls()[0]?.promptHash ?? "", /^[a-f0-9]{64}$/);
    assert.match(model.getModelCalls()[0]?.responseHash ?? "", /^[a-f0-9]{64}$/);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model runtime suppresses benign Codex plugin manifest warnings from live output", async () => {
  const baseDir = await createTestBaseDir();
  const database = new HarnessDatabase(path.join(baseDir, "model-noise.db"));
  const trace = new TraceStore(database);
  const gateway: ModelGateway = {
    async generate(request) {
      request.onOutput?.({
        stream: "stderr",
        text:
          "2026-05-06T01:53:43.564076Z WARN codex_core_plugins::manifest: ignoring interface.defaultPrompt: maximum of 3 prompts is supported path=/tmp/plugin.json\n"
      });
      request.onOutput?.({
        stream: "stderr",
        text:
          "2026-05-07T22:41:28.921182Z WARN codex_core_plugins::manifest: ignoring interface.defaultPrompt: prompt must be at most 128 characters path=/tmp/plugin.json\n"
      });
      request.onOutput?.({
        stream: "stdout",
        text: "Thinking through the bounded patch.\n"
      });
      return {
        provider: request.run.workerProvider,
        model: request.run.workerModel ?? "default",
        text: JSON.stringify({ ok: true })
      };
    }
  };
  const { run, task } = createGatewayFixture(baseDir, "codex", "gpt-5.4-mini");
  const model = new ModelRuntime(run, task, new PolicyEngine(), trace, gateway, true);

  try {
    assert.deepEqual(
      await model.generateJson({
        promptKind: "test",
        systemPrompt: "Return JSON.",
        userPrompt: "{}"
      }),
      { ok: true }
    );
    const modelOutput = trace.list(run.id).filter((event) => event.type === "model.output");
    assert.equal(modelOutput.some((event) => String(event.payload.text ?? "").includes("codex_core_plugins::manifest")), false);
    assert.ok(modelOutput.some((event) => String(event.payload.text ?? "").includes("Thinking through the bounded patch.")));
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model routing policies select execution model when worker is not explicit", async () => {
  const baseDir = await createTestBaseDir();
  const gateway: ModelGateway = {
    async generate(request) {
      return {
        provider: request.run.workerProvider,
        model: request.run.workerModel ?? "default",
        text: JSON.stringify({
          ok: true,
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "default",
          summary: "routing policy selected this model",
          checks: ["valid-json", "model-gateway-response"]
        })
      };
    }
  };
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: gateway
  });

  try {
    const routingPolicy = service.upsertModelRoutingPolicy({
      workflowTemplateId: "provider-smoke",
      privacy: "remote-allowed",
      preferredProvider: "ollama",
      preferredModel: "qwen3-coder:480b-cloud",
      fallbackProviders: ["codex"],
      requiresApprovalForRemote: false,
      rationale: "Use local Ollama for provider smoke routing regression."
    });
    const preview = service.previewModelRouting({
      workflowTemplateId: "provider-smoke",
      privacy: "remote-allowed",
      requiresStructuredOutput: true
    });
    assert.equal(preview.policyId, routingPolicy.id);

    const created = await service.createRun({
      workflowTemplateId: "provider-smoke",
      goal: "Verify routing policy affects execution.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });
    assert.equal(created.run.workerProvider, preview.selected.provider);
    assert.equal(created.run.workerModel, preview.selected.model);
    assert.equal(created.run.modelRoutingDecision?.policyId, routingPolicy.id);

    const smokeTask = created.tasks.find((task) => task.role === "provider-smoke");
    assert.ok(smokeTask);
    const modelCalls = smokeTask.output?.modelCalls as Array<{ routingPolicyId?: string; provider?: string; model?: string }> | undefined;
    assert.equal(modelCalls?.[0]?.routingPolicyId, routingPolicy.id);
    assert.equal(modelCalls?.[0]?.provider, "ollama");
    assert.equal(modelCalls?.[0]?.model, "qwen3-coder:480b-cloud");
    const modelCalled = service.getTimeline(created.run.id).find((event) => event.type === "model.called" && event.taskId === smokeTask.id);
    assert.equal((modelCalled?.payload.routingDecision as { policyId?: string } | undefined)?.policyId, routingPolicy.id);

    const explicit = await service.createRun({
      workflowTemplateId: "provider-smoke",
      goal: "Verify explicit worker still wins.",
      worker: {
        provider: "codex",
        model: "gpt-5.4-mini"
      },
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });
    assert.equal(explicit.run.workerProvider, "codex");
    assert.equal(explicit.run.workerModel, "gpt-5.4-mini");
    assert.equal(explicit.run.modelRoutingDecision?.explicitOverride, true);
    assert.equal(explicit.run.modelRoutingDecision?.selectedProvider, "codex");
    assert.equal(explicit.run.modelRoutingDecision?.selectedModel, "gpt-5.4-mini");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("vision-gated QA profiles require vision-capable model routing", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    liveModels: true
  });

  try {
    const catalog = service.getModelCatalog();
    assert.ok(catalog.some((entry) => entry.provider === "codex" && entry.capabilities.includes("vision")));
    assert.ok(catalog.some((entry) => entry.provider === "ollama" && !entry.capabilities.includes("vision")));

    const qaProfile = service.listAgentProfiles().find((profile) => profile.id === "profile_builtin_browser_qa");
    assert.ok(qaProfile);
    assert.equal(qaProfile.provider, undefined);
    assert.equal(qaProfile.metadata.requiredModelCapabilities instanceof Array, true);
    assert.equal((qaProfile.metadata.requiredModelCapabilities as string[]).includes("vision"), true);

    const localVisionPreview = service.previewModelRouting({
      taskKind: "qa",
      provider: "ollama",
      model: "llava:latest",
      privacy: "remote-allowed",
      requiresStructuredOutput: true,
      requiresVision: true
    });
    assert.equal(localVisionPreview.selected.provider, "ollama");
    assert.equal(localVisionPreview.selected.model, "llava:latest");
    assert.equal(localVisionPreview.selected.capabilities.includes("vision"), true);

    const nonVisionPreview = service.previewModelRouting({
      taskKind: "qa",
      provider: "ollama",
      model: "qwen3:32b",
      privacy: "remote-allowed",
      requiresVision: true
    });
    assert.notEqual(nonVisionPreview.selected.provider, "ollama");
    assert.equal(nonVisionPreview.selected.capabilities.includes("vision"), true);
    assert.ok(nonVisionPreview.warnings.some((warning) => warning.includes("Requested provider ollama has no catalog entries")));

    await assert.rejects(
      () =>
        service.applyAgentProfileSettings({
          profile: {
            id: "profile_user_invalid_browser_qa",
            role: "browser-qa",
            label: "Invalid Browser QA",
            provider: "ollama",
            model: "qwen3:32b",
            toolAllowlist: ["browser:control", "browser:screenshot", "vision:analyze"],
            skillIds: [],
            allowedPolicyClasses: ["read-only"],
            metadata: {
              requiredModelCapabilities: ["vision"]
            }
          }
        }),
      /does not advertise required model capability\/capabilities: vision/
    );

    const validProfile = await service.applyAgentProfileSettings({
      profile: {
        id: "profile_user_browser_qa",
        role: "browser-qa",
        label: "Browser QA",
        provider: "ollama",
        model: "llava:latest",
        toolAllowlist: ["browser:control", "browser:screenshot", "browser:dom", "browser:console", "browser:network", "vision:analyze"],
        skillIds: [],
        allowedPolicyClasses: ["read-only"],
        metadata: {
          requiredModelCapabilities: ["vision"]
        }
      }
    });
    const permissionReview = validProfile.metadata.permissionReview as {
      requiredModelCapabilities?: string[];
      selectedModelCapabilities?: string[];
      capabilityDiagnostics?: {
        ready?: boolean;
        missingToolTokens?: string[];
        missingModelCapabilities?: string[];
      };
    };
    assert.deepEqual(permissionReview.requiredModelCapabilities, ["vision"]);
    assert.ok(permissionReview.selectedModelCapabilities?.includes("vision"));
    assert.equal(permissionReview.capabilityDiagnostics?.ready, true);
    assert.deepEqual(permissionReview.capabilityDiagnostics?.missingToolTokens, []);
    assert.deepEqual(permissionReview.capabilityDiagnostics?.missingModelCapabilities, []);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("browser QA planner honors explicit public no-auth smoke scope", () => {
  const timestamp = new Date().toISOString();
  const run: RunRecord = {
    id: "run_browser_public_smoke",
    workflowTemplateId: "browser-qa",
    workerProvider: "codex",
    workerModel: "test-browser-qa",
    status: "running",
    currentStage: "execute",
    goal: "Explicitly queue workflowTemplateId browser-qa. Public target URL: http://127.0.0.1:4317/. Also check /health. Scope: desktop smoke inspection only, do not authenticate, do not edit files.",
    workspacePath: "/tmp/run_browser_public_smoke",
    repoPath: "/tmp/repo",
    verifierCommand: ["node", "-e", "process.exit(0)"],
    requestExternalWrite: false,
    repairCount: 0,
    displayName: "browser public smoke",
    createdAt: timestamp,
    updatedAt: timestamp
  };

  const taskPlan = buildBrowserQaTaskPlan({
    run,
    capture: undefined,
    targetUrl: "http://127.0.0.1:4317/"
  });

  assert.equal(browserQaGoalForbidsAuthentication(run.goal), true);
  assert.equal(browserQaShouldFollowLinks(run.goal), false);
  assert.deepEqual(browserQaAdditionalCheckUrls(run.goal, "http://127.0.0.1:4317/"), ["http://127.0.0.1:4317/health"]);
  assert.equal(taskPlan.requiredTaskPaths[0]?.id, "public-page-smoke");
  assert.doesNotMatch(JSON.stringify(taskPlan), /authenticated-high-value-task/);
});

test("browser QA markdown renderer supports UX audit report title", () => {
  const markdown = renderBrowserQaReportMarkdown({
    version: "1.0",
    targetUrl: "http://127.0.0.1:4317/",
    testGoal: "Public UX smoke.",
    status: "passed",
    summary: "Public UX smoke passed.",
    viewports: [{ width: 1440, height: 900, label: "desktop" }],
    evidence: [],
    findings: [],
    nextActions: [],
    createdAt: new Date().toISOString()
  }, [], "UX Audit Report");

  assert.match(markdown, /^# UX Audit Report/);
  assert.doesNotMatch(markdown, /^# Browser QA Report/);
});

test("browser QA workflow produces structured evidence contract artifacts", async () => {
  const baseDir = await createTestBaseDir();
  const previousChromeBin = process.env.AGENT_HARNESS_CHROME_BIN;
  const previousDisableCdp = process.env.AGENT_HARNESS_BROWSER_CAPTURE_DISABLE_CDP;
  const fakeChromePath = path.join(baseDir, "fake-chrome.sh");
  await fs.writeFile(
    fakeChromePath,
    [
      "#!/bin/sh",
      "screenshot=''",
      "for arg in \"$@\"; do",
      "  case \"$arg\" in",
      "    --screenshot=*) screenshot=\"${arg#--screenshot=}\" ;;",
      "  esac",
      "done",
      "if [ -n \"$screenshot\" ]; then",
      "  printf 'fake-png-bytes' > \"$screenshot\"",
      "  exit 0",
      "fi",
      "cat <<'HTML'",
      "<!doctype html><html><head><title>Fake Dashboard</title></head><body><main><button data-testid='primary-action'>Run</button><section id='status'>Running</section></main></body></html>",
      "HTML"
    ].join("\n"),
    "utf8"
  );
  await fs.chmod(fakeChromePath, 0o755);
  process.env.AGENT_HARNESS_CHROME_BIN = fakeChromePath;
  process.env.AGENT_HARNESS_BROWSER_CAPTURE_DISABLE_CDP = "1";
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
      modelGateway: {
        async generate(request) {
          assert.equal(request.promptKind, "browser-qa-contract");
          assert.ok(request.task.role === "browser-qa" || request.task.role === "ux-auditor");
          assert.match(request.userPrompt, /qa\/screenshots\/desktop\.png/);
          assert.match(request.userPrompt, /qa\/console\/desktop\.json/);
          assert.match(request.userPrompt, /qa\/network\/desktop\.json/);
        assert.match(request.userPrompt, /qa\/accessibility\/desktop\.json/);
        assert.match(request.userPrompt, /Fake Dashboard/);
          assert.match(request.userPrompt, /Required UX Task Paths:/);
          if (request.task.role === "ux-auditor") {
            assert.match(request.systemPrompt, /UX auditor/);
            assert.match(request.userPrompt, /authenticated-high-value-task/);
            assert.match(request.userPrompt, /partial authenticated journey should remain on watch/i);
            return {
              provider: request.run.workerProvider,
              model: request.run.workerModel ?? "test-ux-audit",
              text: JSON.stringify({
                targetUrl: "http://127.0.0.1:4399/",
                status: "passed",
                summary: "The target page loaded for UX mapping.",
                viewports: [{ width: 1440, height: 900, label: "desktop" }],
                evidence: [],
                findings: [],
                nextActions: []
              })
            };
          }
          assert.match(request.userPrompt, /critical-browser-task/);
          assert.match(request.userPrompt, /partial authenticated journey should remain on watch/i);
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-browser-qa",
          text: JSON.stringify({
            targetUrl: "http://127.0.0.1:4399/",
            status: "failed",
            summary: "Desktop layout has a primary action overlap.",
            viewports: [
              { width: 1440, height: 900, label: "desktop" },
              { width: 390, height: 844, isMobile: true, label: "mobile" }
            ],
            evidence: [
              {
                path: "qa/screenshots/desktop.png",
                kind: "screenshot",
                viewport: { width: 1440, height: 900, label: "desktop" },
                description: "Desktop screenshot showing the overlap."
              },
              {
                path: "qa/dom/desktop.html",
                kind: "dom-snapshot",
                viewport: { width: 1440, height: 900, label: "desktop" }
              },
              {
                path: "qa/console/desktop.json",
                kind: "console-log",
                viewport: { width: 1440, height: 900, label: "desktop" }
              },
              {
                path: "qa/network/desktop.json",
                kind: "network-log",
                viewport: { width: 1440, height: 900, label: "desktop" }
              },
              {
                path: "qa/accessibility/desktop.json",
                kind: "accessibility-tree",
                viewport: { width: 1440, height: 900, label: "desktop" }
              }
            ],
            findings: [
              {
                id: "layout-1",
                severity: "high",
                category: "layout",
                summary: "Primary action overlaps the run status panel.",
                detail: "The button intersects the panel at desktop width, making the status copy hard to read.",
                targetUrl: "http://127.0.0.1:4399/",
                viewport: { width: 1440, height: 900, label: "desktop" },
                selector: "[data-testid='primary-action']",
                coordinates: { x: 1120, y: 84, width: 180, height: 48 },
                evidenceArtifacts: ["qa/screenshots/desktop.png"],
                recommendation: "Reserve horizontal space for the status panel before rendering the action group."
              }
            ],
            nextActions: ["Re-test desktop and mobile after layout changes."]
          })
        };
      }
    }
  });

  try {
    const template = (await service.listWorkflowTemplates()).find((candidate) => candidate.id === "browser-qa");
    assert.ok(template);
    workflowTemplateSchema.parse(template);
    assert.equal(template.id, "browser-qa");
    assert.ok(template.roles.includes("browser-qa"));
    assert.ok(template.allowedTools.includes("browser:screenshot"));
    assert.ok(template.allowedTools.includes("runtime:verify-local"));
    assert.ok(template.allowedTools.includes("verifier:command"));
    assert.ok(template.allowedTools.includes("vision:analyze"));
    assert.equal(template.verifierConfig.type, "browser-qa-contract");
    const uxTemplate = (await service.listWorkflowTemplates()).find((candidate) => candidate.id === "ux-audit");
    assert.ok(uxTemplate);
    assert.ok(uxTemplate.roles.includes("ux-auditor"));
    assert.ok(uxTemplate.allowedTools.includes("browser:screenshot"));
    assert.ok(uxTemplate.allowedTools.includes("runtime:verify-local"));
    assert.ok(uxTemplate.allowedTools.includes("verifier:command"));
    assert.equal(uxTemplate.verifierConfig.type, "browser-qa-contract");

    const profiles = service.listAgentProfiles();
    assert.ok(profiles.some((profile) => profile.id === "profile_builtin_browser_qa" && profile.role === "browser-qa"));
    assert.ok(
      profiles.some(
        (profile) => profile.role === "browser-qa" && profile.workflowTemplateId === "browser-qa" && profile.status === "active"
      )
    );
    const capabilities = await service.syncCapabilityInventory();
    assert.ok(capabilities.some((capability) => capability.id === "generated-capability:browser-qa-toolkit"));
    assert.ok(capabilities.some((capability) => capability.id === "workflow-template:browser-qa"));

    const created = await service.createRun({
      workflowTemplateId: "browser-qa",
      goal: "QA http://127.0.0.1:4399 across desktop and mobile.",
      worker: {
        provider: "ollama",
        model: "llava:latest"
      },
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    assert.equal(created.run.status, "queued");
    let processed = 0;
    for (let attempt = 0; attempt < 6 && service.getRun(created.run.id).run.status !== "completed"; attempt += 1) {
      processed += await service.runWorkerCycle(created.run.id);
    }
    assert.ok(processed > 0);
    const completed = service.getRun(created.run.id);
    assert.equal(completed.run.status, "completed");
    assert.equal(completed.tasks[0].role, "browser-qa");
    assert.deepEqual(completed.tasks[0].expectedOutputs, ["qa/report.md", "qa/report.json", "qa/findings.json", "qa/evidence-manifest.json"]);
    assert.ok(completed.tasks[0].toolAllowlist.includes("browser:screenshot"));
    assert.ok(completed.tasks[0].toolAllowlist.includes("vision:analyze"));

    const artifacts = await service.listArtifacts(created.run.id);
    assert.ok(artifacts.includes("qa/browser-capture.json"));
    assert.ok(artifacts.includes("qa/screenshots/desktop.png"));
    assert.ok(artifacts.includes("qa/dom/desktop.html"));
    assert.ok(artifacts.includes("qa/console/desktop.json"));
    assert.ok(artifacts.includes("qa/network/desktop.json"));
    assert.ok(artifacts.includes("qa/accessibility/desktop.json"));
    assert.ok(artifacts.includes("qa/report.md"));
    assert.ok(artifacts.includes("qa/report.json"));
    assert.ok(artifacts.includes("qa/findings.json"));
    assert.ok(artifacts.includes("qa/evidence-manifest.json"));
    assert.ok(artifacts.includes("qa/task-plan.json"));
    assert.ok(artifacts.includes("evals/browser-qa-verification.json"));
    assert.ok(artifacts.includes("final/summary.md"));
    assert.ok(artifacts.includes("final/report-section.json"));

    const report = browserQaReportSchema.parse(JSON.parse((await service.readArtifact(created.run.id, "qa/report.json")).content));
    const taskPlan = JSON.parse((await service.readArtifact(created.run.id, "qa/task-plan.json")).content) as {
      partialJourneyPolicy?: string;
      requiredTaskPaths?: Array<{ id?: string; label?: string; completionSignals?: string[] }>;
    };
    const screenshotArtifact = await service.readArtifact(created.run.id, "qa/screenshots/desktop.png");
    assert.match(screenshotArtifact.content, /^data:image\/png;base64,/);
    assert.equal(report.status, "failed");
    assert.equal(taskPlan.partialJourneyPolicy, "watch");
    assert.equal(taskPlan.requiredTaskPaths?.[0]?.id, "critical-browser-task");
    assert.ok((taskPlan.requiredTaskPaths?.[0]?.completionSignals ?? []).length >= 3);
    assert.ok(report.evidence.some((artifact) => artifact.path === "qa/screenshots/desktop.png" && artifact.kind === "screenshot"));
    assert.ok(report.evidence.some((artifact) => artifact.path === "qa/dom/desktop.html" && artifact.kind === "dom-snapshot"));
    assert.ok(report.evidence.some((artifact) => artifact.path === "qa/console/desktop.json" && artifact.kind === "console-log"));
    assert.ok(report.evidence.some((artifact) => artifact.path === "qa/network/desktop.json" && artifact.kind === "network-log"));
    assert.ok(report.evidence.some((artifact) => artifact.path === "qa/accessibility/desktop.json" && artifact.kind === "accessibility-tree"));
    assert.ok(report.evidence.some((artifact) => artifact.path === "qa/task-plan.json" && artifact.kind === "report"));
    assert.equal(report.findings[0].category, "layout");
    assert.equal(report.findings[0].evidenceArtifacts[0], "qa/screenshots/desktop.png");
    const reportSection = reportSectionSchema.parse(JSON.parse((await service.readArtifact(created.run.id, "final/report-section.json")).content));
    assert.ok(reportSection.evidence.some((artifact) => artifact.artifactPath === "qa/task-plan.json"));
    const reportMetadata = reportSection.metadata as {
      taskPlan?: { partialJourneyPolicy?: string };
      uxReview?: {
        role?: string;
        mode?: string;
        coverage?: { testedScreenCount?: number; missingViewports?: string[] };
        screens?: Array<{ id?: string; status?: string }>;
        issueScreens?: Array<{ findingIds?: string[] }>;
      };
    };
    assert.equal(reportMetadata.taskPlan?.partialJourneyPolicy, "watch");
    assert.equal(reportMetadata.uxReview?.role, "ux-auditor");
    assert.equal(reportMetadata.uxReview?.mode, "sitemap-plus-heuristics");
    assert.equal(reportMetadata.uxReview?.coverage?.testedScreenCount, 1);
    assert.ok(reportMetadata.uxReview?.coverage?.missingViewports?.includes("mobile"));
    assert.ok((reportMetadata.uxReview?.screens ?? []).some((screen) => screen.status === "watch"));
    assert.ok((reportMetadata.uxReview?.issueScreens ?? []).some((screen) => (screen.findingIds ?? []).includes("layout-1")));
    assert.ok(reportSection.findings.some((finding) => finding.id === "ux-coverage-missing-viewport"));
    assert.ok(reportSection.findings.some((finding) => finding.id === "ux-required-task-incomplete"));
    const consoleTelemetry = JSON.parse((await service.readArtifact(created.run.id, "qa/console/desktop.json")).content) as { available?: boolean; error?: string };
    assert.equal(consoleTelemetry.available, false);
    assert.match(consoleTelemetry.error ?? "", /CDP telemetry disabled/);
	    const accessibilityTelemetry = JSON.parse((await service.readArtifact(created.run.id, "qa/accessibility/desktop.json")).content) as { available?: boolean; error?: string };
	    assert.equal(accessibilityTelemetry.available, false);
	    assert.match(accessibilityTelemetry.error ?? "", /CDP telemetry disabled/);

    const uxRun = await service.createRun({
      workflowTemplateId: "ux-audit",
      goal: "Run a UX readiness audit for http://127.0.0.1:4399. UX review viewport: desktop.",
      worker: {
        provider: "ollama",
        model: "llava:latest"
      },
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });
    for (let attempt = 0; attempt < 12 && service.getRun(uxRun.run.id).run.status !== "failed"; attempt += 1) {
      await service.runWorkerCycle(uxRun.run.id);
    }
    const failedUxRun = service.getRun(uxRun.run.id);
    assert.equal(failedUxRun.run.status, "failed");
    assert.equal(failedUxRun.tasks[0].role, "ux-auditor");
    assert.ok(failedUxRun.tasks[0].expectedOutputs.includes("ux/app-map.json"));
    assert.ok(failedUxRun.tasks[0].toolAllowlist.includes("ux:app-map"));
    const uxArtifacts = await service.listArtifacts(uxRun.run.id);
    assert.ok(uxArtifacts.includes("ux/app-map.json"));
    assert.ok(uxArtifacts.includes("ux/app-map.md"));
    assert.ok(uxArtifacts.includes("ux/task-paths.json"));
    assert.ok(uxArtifacts.includes("ux/task-runs.json"));
    assert.ok(uxArtifacts.includes("ux/usability-matrix.json"));
    assert.ok(uxArtifacts.includes("ux/accessibility-checks.json"));
    assert.ok(uxArtifacts.includes("ux/screenshot-policy.json"));
    const uxAppMap = JSON.parse((await service.readArtifact(uxRun.run.id, "ux/app-map.json")).content) as { nodes?: unknown[] };
    assert.ok((uxAppMap.nodes ?? []).length > 0);
    const uxTaskRuns = JSON.parse((await service.readArtifact(uxRun.run.id, "ux/task-runs.json")).content) as { taskRuns?: Array<{ status?: string }> };
    assert.equal(uxTaskRuns.taskRuns?.[0]?.status, "partial");
    const uxVerification = JSON.parse((await service.readArtifact(uxRun.run.id, "evals/browser-qa-verification.json")).content) as { findings?: string[] };
    assert.ok((uxVerification.findings ?? []).some((finding) => /Required UX task path/.test(finding)));
	  } finally {
    if (previousChromeBin === undefined) {
      delete process.env.AGENT_HARNESS_CHROME_BIN;
    } else {
      process.env.AGENT_HARNESS_CHROME_BIN = previousChromeBin;
    }
    if (previousDisableCdp === undefined) {
      delete process.env.AGENT_HARNESS_BROWSER_CAPTURE_DISABLE_CDP;
    } else {
      process.env.AGENT_HARNESS_BROWSER_CAPTURE_DISABLE_CDP = previousDisableCdp;
    }
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("report synthesizer workflow ranks risks and emits score summary section", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: true,
    liveModels: false
  });

  try {
    await fs.mkdir(path.join(baseDir, "repo"), { recursive: true });
    const template = (await service.listWorkflowTemplates()).find((candidate) => candidate.id === "report-synthesizer");
    assert.ok(template);
    assert.equal(template.roles[0], "report-synthesizer");

    const created = await service.createRun({
      workflowTemplateId: "report-synthesizer",
      goal: [
        "Report section ID: top-risks",
        "Report section title: Top Risks And Fix Order",
        "Report profile: reportops-launch-audit-v1",
        "",
        "Completed dependency sections to synthesize from:",
        "- Security And Authorization Review (security) status: completed, run: run_security",
        "  Summary: Authorization review found launch-sensitive risks.",
        "  Scores: Security 62; Confidence 70",
        "  Findings:",
        "  - high: Public write path lacks owner authorization. Recommendation: Require server-side owner checks before launch.",
        "- UX Readiness Review (ux-readiness) status: completed, run: run_ux",
        "  Summary: Authenticated mobile flow loaded but did not complete a task.",
        "  Scores: UX readiness 78",
        "  Findings:",
        "  - low: Authenticated journey did not prove task completion. Recommendation: Re-test a complete signed-in task.",
        "Use these completed dependency sections for read-only synthesis. Do not propose repository edits or modify files.",
        "",
        "Produce the Top Risks And Fix Order synthesis section as report.section.v1 from completed dependency sections only."
      ].join("\n"),
      worker: {
        provider: "codex",
        model: "deterministic-report-synthesizer"
      },
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });
    for (let attempt = 0; attempt < 6 && service.getRun(created.run.id).run.status !== "completed"; attempt += 1) {
      await service.runWorkerCycle(created.run.id);
    }
    const completed = service.getRun(created.run.id);

    assert.equal(completed.run.status, "completed");
    const artifacts = await service.listArtifacts(created.run.id);
    assert.ok(artifacts.includes("report/risk-fix-order.json"));
    assert.ok(artifacts.includes("report/reportops-score-summary.json"));
    assert.ok(artifacts.includes("work/result.md"));
    assert.ok(artifacts.includes("final/report-section.json"));

    const risks = JSON.parse((await service.readArtifact(created.run.id, "report/risk-fix-order.json")).content) as Array<{ severity?: string; title?: string; detail?: string; category?: string }>;
    const scoreSummary = JSON.parse((await service.readArtifact(created.run.id, "report/reportops-score-summary.json")).content) as { score?: number; penalties?: Array<{ id?: string }> };
    const reportSection = reportSectionSchema.parse(JSON.parse((await service.readArtifact(created.run.id, "final/report-section.json")).content));
    const resultMarkdown = (await service.readArtifact(created.run.id, "work/result.md")).content;

    assert.equal(risks[0]?.severity, "high");
    assert.match(risks[0]?.title ?? "", /Security And Authorization Review has unresolved launch-readiness findings/);
    assert.match(risks[0]?.detail ?? "", /Public write path/);
    assert.equal(risks[0]?.category, "dependency-risk-order");
    assert.ok((scoreSummary.score ?? 100) < 70);
    assert.ok(scoreSummary.penalties?.some((penalty) => penalty.id === "high-risks"));
    assert.equal(reportSection.sectionId, "top-risks");
    assert.equal(reportSection.result, "fail");
    assert.equal(reportSection.metadata?.producer, "report-synthesizer");
    assert.ok(reportSection.findings.some((finding) => finding.severity === "high"));
    assert.match(resultMarkdown, /## Top Findings/);
    assert.match(resultMarkdown, /Security And Authorization Review/);
    assert.doesNotMatch(resultMarkdown, /```json|schemaVersion|\"sectionId\"/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("code security QA workflow produces security and quality contract artifacts", async () => {
  const baseDir = await createTestBaseDir();
  await fs.mkdir(path.join(baseDir, "repo", "src"), { recursive: true });
  await fs.writeFile(
    path.join(baseDir, "repo", "package.json"),
    JSON.stringify({ scripts: { test: "node -e \"process.exit(0)\"" }, dependencies: { express: "4.18.2" } }, null, 2),
    "utf8"
  );
  await fs.writeFile(
    path.join(baseDir, "repo", "src", "auth.ts"),
    [
      "export function buildLoginQuery(username: string): string {",
      "  return `select * from users where username = '${username}'`;",
      "}",
      "",
      "export function parseToken(token: string): string {",
      "  return token.split('.')[0] ?? '';",
      "}"
    ].join("\n"),
    "utf8"
  );
  const codeQaPromptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        codeQaPromptKinds.push(request.promptKind);
        assert.match(request.promptKind, /^code-security-qa-(security|dependency|quality)-contract$/);
        assert.equal(request.task.role, "static-analysis-qa");
        assert.match(request.userPrompt, /Quality Preflight Evidence/);
        assert.match(request.userPrompt, /quality\/preflight-summary\.json/);
        assert.match(request.userPrompt, /package\.json/);
        assert.match(request.userPrompt, /src\/auth\.ts/);
        assert.match(request.userPrompt, /security\/evidence\/repo-files\.json/);
        assert.match(request.userPrompt, /quality\/evidence\/verifier-command\.json/);
        assert.match(request.userPrompt, /quality\/evidence\/lint\.json/);
        assert.match(request.userPrompt, /quality\/evidence\/test\.json/);
        assert.match(request.userPrompt, /security\/evidence\/secret-scan\.json/);
        assert.match(request.userPrompt, /security\/evidence\/dependency-audit\.json/);
        const basePayload = {
            status: "failed",
            summary: {
              assessment: "failed",
              reason: "Repository has security and maintainability findings."
            },
            evidence: [
              {
                path: "security/evidence/repo-files.json",
                kind: "source-file",
                description: "Repository file inventory."
              },
              {
                path: "quality/evidence/verifier-command.json",
                kind: "command-output",
                description: "Verifier command output."
              }
            ],
            securityFindings: [],
            qualityFindings: [],
            nextActions: ["Add dependency audit and lint command evidence in the next QA pass."]
          };
        const payload = request.promptKind === "code-security-qa-security-contract"
          ? {
              ...basePayload,
              securityFindings: [
              {
                id: "sec-1",
                severity: "high",
                category: "owasp",
                standard: "OWASP",
                ruleId: "A03:2021",
                summary: "Login query interpolates user input.",
                detail: "The login query builds SQL with direct string interpolation.",
                file: "src/auth.ts",
                line: 2,
                symbol: "buildLoginQuery",
                evidenceArtifacts: ["security/evidence/repo-files.json"],
                recommendation: "Use parameterized queries and validate inputs before query construction.",
                confidence: 0.92
              }
            ]
            }
          : request.promptKind === "code-security-qa-quality-contract"
            ? {
                ...basePayload,
                qualityFindings: [
              {
                id: "qual-1",
                severity: "medium",
                category: "maintainability",
                standard: "maintainability",
                ruleId: "token-parsing",
                summary: "Token parsing lacks validation.",
                detail: "parseToken returns the first token segment without shape checks or clear error handling.",
                file: "src/auth.ts",
                line: 5,
                symbol: "parseToken",
                evidenceArtifacts: ["quality/evidence/verifier-command.json"],
                recommendation: "Validate token shape and return a typed result or error.",
                confidence: 0.8
              }
            ]
              }
            : {
                ...basePayload,
                status: "passed",
                summary: "Dependency risk pass completed with no findings."
              };
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-code-security-qa",
          text: JSON.stringify(payload)
        };
      }
    }
  });

  try {
    const template = (await service.listWorkflowTemplates()).find((candidate) => candidate.id === "code-security-qa");
    assert.ok(template);
    workflowTemplateSchema.parse(template);
    assert.equal(template.id, "code-security-qa");
    assert.ok(template.roles.includes("static-analysis-qa"));
    assert.ok(template.roles.includes("security-reviewer"));
    assert.ok(template.taskTemplates.some((taskTemplate) => taskTemplate.role === "dependency-risk-reviewer"));
    assert.ok(template.allowedTools.includes("repo:check"));
    assert.equal(template.verifierConfig.type, "code-security-qa-contract");

    const profiles = service.listAgentProfiles();
    assert.ok(
      profiles.some(
        (profile) => profile.role === "static-analysis-qa" && profile.workflowTemplateId === "code-security-qa" && profile.status === "active"
      )
    );
    const capabilities = await service.syncCapabilityInventory();
    assert.ok(capabilities.some((capability) => capability.id === "generated-capability:code-security-qa-toolkit"));
    assert.ok(capabilities.some((capability) => capability.id === "workflow-template:code-security-qa"));

    const created = await service.createRun({
      workflowTemplateId: "code-security-qa",
      goal: "Review this repo for OWASP, CWE, dependency, lint, and coding-smell risks.",
      worker: {
        provider: "codex",
        model: "gpt-5.4-mini"
      },
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    let processed = 0;
    for (let attempt = 0; attempt < 6 && service.getRun(created.run.id).run.status !== "completed"; attempt += 1) {
      processed += await service.runWorkerCycle(created.run.id);
    }
    assert.ok(processed > 0);
    assert.deepEqual(codeQaPromptKinds, [
      "code-security-qa-security-contract",
      "code-security-qa-dependency-contract",
      "code-security-qa-quality-contract"
    ]);
    const completed = service.getRun(created.run.id);
    assert.equal(completed.run.status, "completed");
    assert.equal(completed.tasks[0].role, "static-analysis-qa");
    assert.equal(typeof (completed.tasks[0].output as { summary?: unknown } | undefined)?.summary, "string");
    assert.deepEqual(completed.tasks[0].expectedOutputs, [
      "source/source-manifest.json",
      "quality/preflight-summary.json",
      "quality/preflight-summary.md",
      "security/report.md",
      "security/report.json",
      "security/findings.json",
      "security/evidence-manifest.json",
      "quality/report.md",
      "quality/report.json",
      "quality/findings.json",
      "quality/evidence-manifest.json",
      "handoffs/security-reviewer.json",
      "handoffs/dependency-risk-reviewer.json",
      "handoffs/code-quality-reviewer.json"
    ]);
    assert.ok(completed.tasks[0].toolAllowlist.includes("repo:check"));

    const artifacts = await service.listArtifacts(created.run.id);
    assert.ok(artifacts.includes("source/source-manifest.json"));
    assert.ok(artifacts.includes("quality/preflight-summary.json"));
    assert.ok(artifacts.includes("quality/preflight-summary.md"));
    assert.ok(artifacts.includes("security/evidence/repo-files.json"));
    assert.ok(artifacts.includes("security/evidence/source-excerpts.json"));
    assert.ok(artifacts.includes("security/evidence/verifier-command.json"));
    assert.ok(artifacts.includes("security/evidence/dependency-manifests.json"));
    assert.ok(artifacts.includes("security/evidence/secret-scan.json"));
    assert.ok(artifacts.includes("security/evidence/dependency-audit.json"));
    assert.ok(artifacts.includes("quality/evidence/repo-files.json"));
    assert.ok(artifacts.includes("quality/evidence/source-excerpts.json"));
    assert.ok(artifacts.includes("quality/evidence/verifier-command.json"));
    assert.ok(artifacts.includes("quality/evidence/lint.json"));
    assert.ok(artifacts.includes("quality/evidence/typecheck.json"));
    assert.ok(artifacts.includes("quality/evidence/test.json"));
    assert.ok(artifacts.includes("security/report.md"));
    assert.ok(artifacts.includes("security/report.json"));
    assert.ok(artifacts.includes("quality/report.md"));
    assert.ok(artifacts.includes("quality/report.json"));
    assert.ok(artifacts.includes("handoffs/security-reviewer.json"));
    assert.ok(artifacts.includes("handoffs/dependency-risk-reviewer.json"));
    assert.ok(artifacts.includes("handoffs/code-quality-reviewer.json"));
    assert.ok(artifacts.includes("evals/code-security-qa-verification.json"));
    assert.ok(artifacts.includes("evals/code-security-qa-policy.json"));
    assert.ok(artifacts.includes("final/summary.md"));

    const artifactIndex = await service.getArtifactIndex(created.run.id);
    artifactIndexSnapshotSchema.parse(artifactIndex);
    const indexedSecurityReport = artifactIndex.artifacts.find((artifact) => artifact.path === "security/report.json");
    const indexedQualityReport = artifactIndex.artifacts.find((artifact) => artifact.path === "quality/report.json");
    const indexedHandoff = artifactIndex.artifacts.find((artifact) => artifact.path === "handoffs/security-reviewer.json");
    assert.equal(indexedSecurityReport?.purpose, "security-evidence");
    assert.equal(indexedSecurityReport?.label, "Security QA Report");
    assert.match(indexedSecurityReport?.summary ?? "", /1 finding/);
    assert.equal(indexedQualityReport?.purpose, "quality-evidence");
    assert.equal(indexedQualityReport?.label, "Code Quality QA Report");
    assert.equal(indexedHandoff?.purpose, "handoff");
    assert.match(indexedHandoff?.summary ?? "", /security-reviewer/);

    const securityReport = codeQaReportSchema.parse(JSON.parse((await service.readArtifact(created.run.id, "security/report.json")).content));
    const qualityReport = codeQaReportSchema.parse(JSON.parse((await service.readArtifact(created.run.id, "quality/report.json")).content));
    const securityReportMarkdown = (await service.readArtifact(created.run.id, "security/report.md")).content;
    const qualityReportMarkdown = (await service.readArtifact(created.run.id, "quality/report.md")).content;
    assert.equal(securityReport.status, "failed");
    assert.doesNotMatch(securityReportMarkdown, /Status: failed/);
    assert.match(securityReportMarkdown, /Result: findings found/);
    assert.ok(securityReport.evidence.some((artifact) => artifact.path === "quality/preflight-summary.json"));
    assert.equal(securityReport.findings[0].category, "owasp");
    assert.equal(securityReport.findings[0].evidenceArtifacts[0], "security/evidence/repo-files.json");
    assert.doesNotMatch(qualityReportMarkdown, /Status: failed/);
    assert.match(qualityReportMarkdown, /Result: findings found/);
    assert.ok(qualityReport.evidence.some((artifact) => artifact.path === "quality/preflight-summary.json"));
    assert.equal(qualityReport.findings[0].category, "maintainability");
    assert.equal(qualityReport.findings[0].evidenceArtifacts[0], "quality/evidence/verifier-command.json");
    const verification = JSON.parse((await service.readArtifact(created.run.id, "evals/code-security-qa-verification.json")).content) as {
      checks?: {
        preflightArtifactsProduced?: boolean;
        preflightEvidenceReferenced?: boolean;
      };
    };
    assert.equal(verification.checks?.preflightArtifactsProduced, true);
    assert.equal(verification.checks?.preflightEvidenceReferenced, true);
    const policyGate = JSON.parse((await service.readArtifact(created.run.id, "evals/code-security-qa-policy.json")).content) as {
      status?: string;
      warningFindings?: Array<{ findingId?: string }>;
      blockingFindings?: unknown[];
    };
    assert.equal(policyGate.status, "warning");
    assert.ok(policyGate.warningFindings?.some((finding) => finding.findingId === "sec-1"));
    assert.equal(policyGate.blockingFindings?.length, 0);
    const securityHandoff = codeQaRoleHandoffSchema.parse(JSON.parse((await service.readArtifact(created.run.id, "handoffs/security-reviewer.json")).content));
    const dependencyHandoff = codeQaRoleHandoffSchema.parse(JSON.parse((await service.readArtifact(created.run.id, "handoffs/dependency-risk-reviewer.json")).content));
    const qualityHandoff = codeQaRoleHandoffSchema.parse(JSON.parse((await service.readArtifact(created.run.id, "handoffs/code-quality-reviewer.json")).content));
    assert.equal(securityHandoff.targetRole, "security-reviewer");
    assert.ok(securityHandoff.findingIds.includes("sec-1"));
    assert.equal(dependencyHandoff.targetRole, "dependency-risk-reviewer");
    assert.ok(dependencyHandoff.evidenceArtifacts.some((artifact) => artifact.includes("dependency")));
    assert.ok(dependencyHandoff.evidenceArtifacts.includes("quality/preflight-summary.json"));
    assert.equal(qualityHandoff.targetRole, "code-quality-reviewer");
    assert.ok(qualityHandoff.findingIds.includes("qual-1"));
    assert.ok(qualityHandoff.evidenceArtifacts.includes("quality/preflight-summary.json"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("code security QA fallback final section is partial and preserves deterministic findings", async () => {
  const baseDir = await createTestBaseDir();
  await fs.mkdir(path.join(baseDir, "repo", "src"), { recursive: true });
  await fs.writeFile(
    path.join(baseDir, "repo", "package.json"),
    JSON.stringify({
      scripts: {
        lint: "node -e \"process.exit(2)\"",
        test: "node -e \"process.exit(0)\""
      }
    }, null, 2),
    "utf8"
  );
  await fs.writeFile(path.join(baseDir, "repo", "src", "index.ts"), "export const value = 1;\n", "utf8");
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        assert.match(request.promptKind, /^code-security-qa-(security|dependency|quality)-contract$/);
        throw new Error("forced Code QA model failure");
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "code-security-qa",
      goal: [
        "Project: Code Quality And Test Posture",
        "Report section ID: code-quality",
        "Report section title: Code Quality And Test Posture",
        "Produce the Code Quality And Test Posture report section as report.section.v1."
      ].join("\n"),
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    for (let attempt = 0; attempt < 8 && service.getRun(created.run.id).run.status !== "completed"; attempt += 1) {
      await service.runWorkerCycle(created.run.id);
    }

    const completed = service.getRun(created.run.id);
    assert.equal(completed.run.status, "completed", JSON.stringify(completed.summary.lastFailure));
    const qualityReport = codeQaReportSchema.parse(JSON.parse((await service.readArtifact(created.run.id, "quality/report.json")).content));
    assert.equal(qualityReport.status, "failed");
    assert.equal(qualityReport.findings[0]?.id, "QUAL-FALLBACK-LINT");

    const reportSection = reportSectionSchema.parse(JSON.parse((await service.readArtifact(created.run.id, "final/report-section.json")).content));
    assert.equal(reportSection.sectionId, "code-quality");
    assert.equal(reportSection.status, "partial");
    assert.equal(reportSection.result, "fail");
    assert.equal(reportSection.metadata?.deterministicFallbackUsed, true);
    assert.equal(reportSection.metadata?.confidence, "low");
    assert.ok(reportSection.findings.length >= 1);
    const lintFinding = reportSection.findings.find((finding) => finding.id === "QUAL-FALLBACK-LINT");
    assert.ok(lintFinding);
    assert.match(lintFinding.recommendation, /Fix lint rule failures/);
    assert.ok(reportSection.evidence.some((evidence) => evidence.artifactPath === "quality/evidence/lint.json"));
    assert.ok(reportSection.scores[0]?.score !== undefined && reportSection.scores[0].score < 75);
    assert.ok(reportSection.checklist.some((item) => item.label.includes("model-backed Code QA")));
    assert.notEqual(reportSection.summary, "Status: failed");
    assert.notEqual(reportSection.result, "pass");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("security pentest lite workflow produces scoped evidence and report artifacts", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(path.join(repoPath, "src", "api"), { recursive: true });
  await fs.writeFile(path.join(repoPath, ".env"), "API_KEY='abcdefghijklmnopqrstuvwxyz123456'\n", "utf8");
  await fs.writeFile(
    path.join(repoPath, "package.json"),
    JSON.stringify({ dependencies: { firebase: "10.0.0" } }, null, 2),
    "utf8"
  );
  await fs.writeFile(
    path.join(repoPath, "package-lock.json"),
    JSON.stringify({ lockfileVersion: 3, packages: {} }, null, 2),
    "utf8"
  );
  await fs.writeFile(
    path.join(repoPath, "firestore.rules"),
    "service cloud.firestore { match /databases/{database}/documents { match /users/{userId}/moodLogs/{id} { allow read, write: if request.auth.uid == userId; } } }\n",
    "utf8"
  );
  await fs.writeFile(
    path.join(repoPath, "src", "api", "profile.ts"),
    "export const route = '/api/profile'; export const sensitive = ['health', 'voice', 'calendar', 'conversation'];\n",
    "utf8"
  );
  const server = http.createServer((request, response) => {
    response.setHeader("content-type", "application/json");
    response.setHeader("access-control-allow-origin", "*");
    if (request.method === "OPTIONS") {
      response.setHeader("access-control-allow-methods", "GET, OPTIONS");
      response.end();
      return;
    }
    response.end(JSON.stringify({ ok: true, method: request.method, url: request.url }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const service = await createHarnessService(baseDir, { autoRun: false });

  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const targetUrl = `http://127.0.0.1:${address.port}/health`;
    const template = (await service.listWorkflowTemplates()).find((candidate) => candidate.id === "security-pentest-lite");
    assert.ok(template);
    workflowTemplateSchema.parse(template);
    assert.ok(template.roles.includes("pentest-planner"));
    assert.ok(template.roles.includes("api-prober"));
    assert.ok(template.allowedTools.includes("security:http-probe"));
    assert.equal(template.verifierConfig.type, "security-pentest-lite-contract");

    const profiles = service.listAgentProfiles();
    assert.ok(profiles.some((profile) => profile.role === "api-prober" && profile.workflowTemplateId === "security-pentest-lite"));
    const capabilities = await service.syncCapabilityInventory();
    assert.ok(capabilities.some((capability) => capability.id === "generated-capability:security-pentest-lite-toolkit"));
    assert.ok(capabilities.some((capability) => capability.id === "workflow-template:security-pentest-lite"));

    const created = await service.createRun({
      workflowTemplateId: "security-pentest-lite",
      goal: `Run a scoped security assessment for ${targetUrl}. Authorized hosts: http://127.0.0.1:${address.port} only. Excluded paths: /admin. Do not authenticate, do not fuzz, and keep the request limit under 5 HTTP requests.`,
      worker: {
        provider: "codex",
        model: "gpt-5.4-mini"
      },
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    let processed = 0;
    for (let attempt = 0; attempt < 8 && service.getRun(created.run.id).run.status !== "completed"; attempt += 1) {
      processed += await service.runWorkerCycle(created.run.id);
    }
    assert.ok(processed > 0);
    const completed = service.getRun(created.run.id);
    assert.equal(completed.run.status, "completed");
    assert.deepEqual(completed.tasks.map((task) => task.role), ["pentest-planner", "attack-surface-mapper", "api-prober", "finding-validator", "pentest-reporter"]);

    const artifacts = await service.listArtifacts(created.run.id);
    for (const artifact of [
      "pentest/test-plan.json",
      "pentest/scope.json",
      "pentest/attack-surface.json",
      "pentest/auth-data-surface.json",
      "pentest/dependency-review.json",
      "pentest/evidence-manifest.json",
      "pentest/candidate-findings.json",
      "pentest/findings.json",
      "pentest/validated-findings.json",
      "handoffs/pentest-remediation.json",
      "pentest/report.md",
      "pentest/report.json",
      "final/report-section.json",
      "final/report-section.md",
      "evals/pentest-lite-verification.json",
      "final/summary.md"
    ]) {
      assert.ok(artifacts.includes(artifact), `${artifact} should be produced`);
    }

    const scope = JSON.parse((await service.readArtifact(created.run.id, "pentest/scope.json")).content) as { status?: string; targetUrls?: Array<{ authorized?: boolean }>; authorizedHosts?: string[]; limits?: { rateLimitPerMinute?: number } };
    assert.equal(scope.status, "ready");
    assert.equal(scope.targetUrls?.[0]?.authorized, true);
    assert.deepEqual(scope.authorizedHosts, ["127.0.0.1"]);
    assert.equal(scope.limits?.rateLimitPerMinute, 5);
    const findings = JSON.parse((await service.readArtifact(created.run.id, "pentest/validated-findings.json")).content) as Array<{ category?: string; evidenceArtifacts?: string[]; confidence?: number; boundary?: string }>;
    assert.ok(findings.some((finding) => finding.category === "headers"));
    assert.ok(findings.some((finding) => finding.category === "cors"));
    assert.ok(findings.some((finding) => finding.category === "secret"));
    assert.ok(findings.some((finding) => finding.category === "auth-data-surface"));
    assert.ok(findings.some((finding) => finding.category === "dependency"));
    assert.ok(findings.every((finding) => (finding.evidenceArtifacts ?? []).length > 0));
    assert.ok(findings.some((finding) => typeof finding.confidence === "number"));
    assert.ok(findings.some((finding) => typeof finding.boundary === "string"));
    const reportSection = reportSectionSchema.parse(JSON.parse((await service.readArtifact(created.run.id, "final/report-section.json")).content));
    assert.equal(reportSection.sectionId, "security-pentest-lite");
    assert.equal(reportSection.status, "completed");
    assert.ok(reportSection.findings.some((finding) => finding.category === "secret"));
    assert.ok(reportSection.findings.some((finding) => finding.category === "auth-data-surface"));
    assert.ok(reportSection.evidence.length > 0);
    assert.ok(reportSection.evidence.some((evidence) => evidence.artifactPath === "pentest/auth-data-surface.json"));
    assert.ok(reportSection.evidence.some((evidence) => evidence.artifactPath === "pentest/dependency-review.json"));
    assert.ok(reportSection.scores.every((score) => score.evidenceRefs.length > 0));
    assert.doesNotMatch(reportSection.customerNarrative ?? "", /Run a scoped security assessment|Authorized hosts|AEGIS|Aegis/);
    assert.ok(Array.isArray(reportSection.metadata?.testBoundaries));
    assert.match((await service.readArtifact(created.run.id, "final/report-section.md")).content, /Security Pentest Lite/);
    const handoff = JSON.parse((await service.readArtifact(created.run.id, "handoffs/pentest-remediation.json")).content) as { workflowTemplateId?: string; findingIds?: string[] };
    assert.equal(handoff.workflowTemplateId, "single-agent-coding");
    assert.ok((handoff.findingIds ?? []).length > 0);
    const artifactIndex = await service.getArtifactIndex(created.run.id);
    artifactIndexSnapshotSchema.parse(artifactIndex);
    assert.equal(artifactIndex.artifacts.find((artifact) => artifact.path === "pentest/report.json")?.purpose, "security-evidence");
    assert.equal(artifactIndex.artifacts.find((artifact) => artifact.path === "final/report-section.json")?.purpose, "final");
    assert.equal(artifactIndex.artifacts.find((artifact) => artifact.path === "handoffs/pentest-remediation.json")?.purpose, "handoff");
    const replayPacket = await service.createRunReplayPacket(created.run.id);
    runReplayPacketSchema.parse(replayPacket);
    assert.ok(replayPacket.artifactManifest.some((artifact) => artifact.path === "pentest/evidence-manifest.json"));
    const verification = JSON.parse((await service.readArtifact(created.run.id, "evals/pentest-lite-verification.json")).content) as { status?: string };
    assert.equal(verification.status, "passed");

    const retest = await service.createRun({
      workflowTemplateId: "security-pentest-lite",
      goal: `Retest ${targetUrl}\nPrior findings: headers-1, cors-2\nAuthorized hosts: 127.0.0.1\nRemediation artifacts: handoffs/pentest-remediation.json\nRate limit: 10`,
      worker: {
        provider: "codex",
        model: "gpt-5.4-mini"
      },
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });
    for (let attempt = 0; attempt < 8 && service.getRun(retest.run.id).run.status !== "completed"; attempt += 1) {
      await service.runWorkerCycle(retest.run.id);
    }
    assert.equal(service.getRun(retest.run.id).run.status, "completed");
    assert.ok((await service.listArtifacts(retest.run.id)).includes("pentest/retest-plan.json"));
    assert.ok((await service.listArtifacts(retest.run.id)).includes("pentest/retest-results.json"));
    const retestResults = JSON.parse((await service.readArtifact(retest.run.id, "pentest/retest-results.json")).content) as { priorFindingReferences?: string[]; remediationArtifacts?: string[] };
    assert.deepEqual(retestResults.priorFindingReferences, ["headers-1", "cors-2"]);
    assert.deepEqual(retestResults.remediationArtifacts, ["handoffs/pentest-remediation.json"]);
  } finally {
    service.close();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("code security QA policy gate blocks critical security findings", async () => {
  const baseDir = await createTestBaseDir();
  await fs.mkdir(path.join(baseDir, "repo", "src"), { recursive: true });
  await fs.writeFile(path.join(baseDir, "repo", "package.json"), JSON.stringify({ scripts: { test: "node -e \"process.exit(0)\"" } }), "utf8");
  await fs.writeFile(path.join(baseDir, "repo", "src", "secret.ts"), "export const token = 'ghp_123456789012345678901234567890123456';\n", "utf8");
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        assert.match(request.promptKind, /^code-security-qa-(security|dependency|quality)-contract$/);
        const isSecurityPass = request.promptKind === "code-security-qa-security-contract";
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-code-security-qa",
          text: JSON.stringify({
            status: isSecurityPass ? "failed" : "passed",
            summary: isSecurityPass ? "Critical secret exposure detected." : "No findings in this focused pass.",
            evidence: [{ path: "security/evidence/secret-scan.json", kind: "report" }],
            securityFindings: isSecurityPass ? [
              {
                id: "sec-critical",
                severity: "critical",
                category: "secret",
                standard: "best-practice",
                summary: "Repository contains a token-like secret.",
                detail: "The local secret scan found a token-like string in source.",
                file: "src/secret.ts",
                line: 1,
                evidenceArtifacts: ["security/evidence/secret-scan.json"],
                recommendation: "Rotate the secret and remove it from source history.",
                confidence: 0.9
              }
            ] : [],
            qualityFindings: []
          })
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "code-security-qa",
      goal: "Review this repo for blocking security risks.",
      worker: {
        provider: "codex",
        model: "gpt-5.4-mini"
      },
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    let processed = 0;
    for (let attempt = 0; attempt < 6 && service.getRun(created.run.id).run.status !== "failed"; attempt += 1) {
      processed += await service.runWorkerCycle(created.run.id);
    }
    assert.ok(processed > 0);
    const failed = service.getRun(created.run.id);
    assert.equal(failed.run.status, "failed");
    const policyGate = JSON.parse((await service.readArtifact(created.run.id, "evals/code-security-qa-policy.json")).content) as {
      status?: string;
      policyEffects?: { blockRepoWrite?: boolean };
      blockingFindings?: Array<{ findingId?: string }>;
    };
    assert.equal(policyGate.status, "blocked");
    assert.equal(policyGate.policyEffects?.blockRepoWrite, true);
    assert.ok(policyGate.blockingFindings?.some((finding) => finding.findingId === "sec-critical"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("research workflow approval gates external delivery and resumes cleanly after approval", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);

  try {
    const created = await service.createRun({
      workflowTemplateId: "research-memo",
      goal: "Prepare a research memo package for external delivery.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.status, "waiting_for_approval");
    assert.equal(created.approvals.length, 1);
    assert.equal(created.approvals[0].actionType, "external-write");
    assert.equal(created.approvals[0].actionClass, "external-write-requires-approval");
    assert.equal(created.approvals[0].riskLevel, "high");
    assert.equal(created.summary.currentCheckpoint, "approval");
    assert.ok(created.jobs.some((job) => job.stage === "review" && job.status === "blocked"));

    const resumed = await service.approveCheckpoint(created.approvals[0].id, humanReviewedApproval());
    assert.equal(resumed.run.status, "completed");
    assert.ok(resumed.jobs.some((job) => job.stage === "review" && job.status === "superseded"));
    assert.ok(resumed.jobs.some((job) => job.stage === "finalize" && job.status === "completed"));

    const summary = await service.readArtifact(resumed.run.id, "final/summary.md");
    assert.match(summary.content, /Research workflow completed successfully/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("research artifact index classifies evidence, memo, citation, and final artifacts", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);

  try {
    const created = await service.createRun({
      workflowTemplateId: "research-memo",
      goal: "Index research evidence artifacts.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    assert.equal(created.run.status, "completed");
    const artifactIndex = await service.getArtifactIndex(created.run.id);
    artifactIndexSnapshotSchema.parse(artifactIndex);
    assert.ok(artifactIndex.artifacts.some((artifact) => artifact.path === "research/evidence-log.json" && artifact.purpose === "research-evidence"));
    assert.ok(artifactIndex.artifacts.some((artifact) => artifact.path === "research/memo.md" && artifact.previewType === "markdown"));
    assert.ok(artifactIndex.artifacts.some((artifact) => artifact.path === "reviews/citation-review.md" && artifact.purpose === "review"));
    assert.ok(artifactIndex.artifacts.some((artifact) => artifact.path === "final/summary.md" && artifact.purpose === "final"));
    assert.ok(artifactIndex.artifacts.some((artifact) => artifact.path === "evals/research-verification.json" && artifact.relatedEvaluationIds.length > 0));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
