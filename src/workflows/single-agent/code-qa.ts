import type { HarnessDatabase } from "../../db/database";
import type { StageExecutionResult } from "../../orchestrator/execution";
import { buildQualityPreflightSummary, renderQualityPreflightMarkdown } from "../../quality-preflight";
import { buildSourceManifest, buildSourceQuarantineReport } from "../../source-intake";
import { makeId } from "../../shared/id";
import { nowIso } from "../../shared/time";
import { codeQaReportSchema, codeQaRoleHandoffSchema } from "../../shared/contracts";
import type {
  CodeQaEvidenceArtifact,
  CodeQaFinding,
  CodeQaReport,
  CodeQaRoleHandoff,
  EvaluationResult,
  RunRecord
} from "../../shared/types";
import type { ModelRuntime, ToolRuntime } from "../../task-runtime";
import { reportSectionSchema, type ReportSection } from "../../report-automation";
import type { TraceStore } from "../../trace";
import { TRACE_EVENT } from "../../trace/types";
import type { WorkspaceManager } from "../../workspace";
import type { WorkflowRegistry } from "../index";
import { formatModelListItem } from "./verification";

interface CodeQaQualityGate {
  failOnSecuritySeverities: CodeQaFinding["severity"][];
  warnOnSecuritySeverities: CodeQaFinding["severity"][];
  failOnQualitySeverities: CodeQaFinding["severity"][];
  warnOnQualitySeverities: CodeQaFinding["severity"][];
  blockRepoWrite: boolean;
  blockExternalWrite: boolean;
}

interface CodeQaAgentPayload {
  status?: "passed" | "failed" | "blocked";
  summary?: string;
  evidence?: CodeQaEvidenceArtifact[];
  securityEvidence?: CodeQaEvidenceArtifact[];
  qualityEvidence?: CodeQaEvidenceArtifact[];
  securityFindings?: CodeQaFinding[];
  qualityFindings?: CodeQaFinding[];
  nextActions?: string[];
}

interface CodeQaCheckPlanItem {
  id: string;
  scope: "security" | "quality";
  label: string;
  artifactPath: string;
  command?: string[];
  cwd?: string;
  reason?: string;
}

interface CodeQaRolePassDefinition {
  id: "security" | "dependency" | "quality";
  title: string;
  findingScope: "security" | "quality";
  focusAreas: string[];
}

export async function runCodeQaVerifyStage(input: {
  run: RunRecord;
  database: HarnessDatabase;
  workspace: WorkspaceManager;
  workflows: WorkflowRegistry;
  trace: TraceStore;
}): Promise<StageExecutionResult> {
  const { run, database, workspace, workflows, trace } = input;
  const artifacts = await workspace.listArtifacts(run);
  const requiredArtifacts = [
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
  ];
  const findings = requiredArtifacts.filter((artifact) => !artifacts.includes(artifact)).map((artifact) => `${artifact} was not produced.`);
  const securityReport = await readCodeQaReportForVerification(run, workspace, "security/report.json", findings);
  const qualityReport = await readCodeQaReportForVerification(run, workspace, "quality/report.json", findings);

  validateCodeQaEvidenceReferences(securityReport, "security", findings);
  validateCodeQaEvidenceReferences(qualityReport, "quality", findings);
  validateCodeQaPreflightEvidence(artifacts, securityReport, qualityReport, findings);
  const roleHandoffs = await readCodeQaHandoffsForVerification(run, workspace, artifacts, findings);
  validateCodeQaHandoffs(roleHandoffs, securityReport, qualityReport, findings);
  const template = await workflows.get(run.workflowTemplateId);
  const qualityGate = resolveCodeQaQualityGate(template.verifierConfig);
  const policyGate = evaluateCodeQaQualityGate(securityReport, qualityReport, qualityGate);
  findings.push(...policyGate.blockingFindings.map((finding) => finding.message));

  const checks: Record<string, unknown> = {
    requiredArtifactsProduced: requiredArtifacts.every((artifact) => artifacts.includes(artifact)),
    securityReportContractValid: Boolean(securityReport),
    qualityReportContractValid: Boolean(qualityReport),
    handoffContractsValid: roleHandoffs.length === 3,
    policyGateStatus: policyGate.status,
    policyGate,
    securityStatus: securityReport?.status,
    qualityStatus: qualityReport?.status,
    preflightArtifactsProduced: ["source/source-manifest.json", "quality/preflight-summary.json", "quality/preflight-summary.md"].every((artifact) => artifacts.includes(artifact)),
    preflightEvidenceReferenced: codeQaReportReferencesEvidence(securityReport, "quality/preflight-summary.json") && codeQaReportReferencesEvidence(qualityReport, "quality/preflight-summary.json"),
    securityFindingCount: securityReport?.findings.length,
    qualityFindingCount: qualityReport?.findings.length
  };
  await workspace.writeArtifact(run, "evals/code-security-qa-verification.json", `${JSON.stringify({ checks, findings }, null, 2)}\n`);
  await workspace.writeArtifact(run, "evals/code-security-qa-policy.json", `${JSON.stringify(policyGate, null, 2)}\n`);
  trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", {
    path: "evals/code-security-qa-verification.json"
  });
  trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", {
    path: "evals/code-security-qa-policy.json"
  });

  const evaluation = {
    id: makeId("eval"),
    runId: run.id,
    evaluatorType: "code-security-qa-contract",
    status: findings.length === 0 ? "passed" : "failed",
    findings,
    artifacts: ["evals/code-security-qa-verification.json", "evals/code-security-qa-policy.json"],
    timestamp: nowIso()
  } satisfies EvaluationResult;
  database.createEvaluation(evaluation);
  trace.record(
    run.id,
    findings.length === 0 ? TRACE_EVENT.verifierPassed : TRACE_EVENT.verifierFailed,
    "verifier",
    {
      evaluatorType: evaluation.evaluatorType,
      findings: evaluation.findings
    }
  );

  if (findings.length > 0) {
    return {
      type: "fail-run",
      reason: "code-security-qa-contract-failed",
      payload: { findings }
    };
  }

  return { type: "transition", nextStage: "finalize" };
}


export async function runCodeQaExecuteStage(input: {
  run: RunRecord;
  taskRole: string;
  tools: ToolRuntime;
  model: ModelRuntime;
}) {
  const { run, taskRole, tools, model } = input;
  const repoFiles = await tools.listRepoFiles({ limit: 320 });
  const candidateFiles = selectCodeQaCandidateFiles(repoFiles);
  const fileContents = await readRepoFilesForPrompt(tools, candidateFiles.slice(0, 12));
  const evidenceArtifacts = await captureCodeQaEvidence(run, tools, repoFiles, fileContents);
  const payload = await runSplitCodeQaModelPasses(run, taskRole, model, tools, repoFiles, candidateFiles, fileContents, evidenceArtifacts);
  const commonEvidence = dedupeCodeQaEvidence([
    ...evidenceArtifacts,
    ...normalizeCodeQaEvidence(payload.evidence)
  ]);
  const securityReport = normalizeCodeQaReport(
    payload,
    run,
    "security",
    dedupeCodeQaEvidence([...commonEvidence, ...normalizeCodeQaEvidence(payload.securityEvidence)]),
    normalizeCodeQaFindings(payload.securityFindings)
  );
  const qualityReport = normalizeCodeQaReport(
    payload,
    run,
    "quality",
    dedupeCodeQaEvidence([...commonEvidence, ...normalizeCodeQaEvidence(payload.qualityEvidence)]),
    normalizeCodeQaFindings(payload.qualityFindings)
  );
  const nextActions = stringArray(payload.nextActions);
  const securityMarkdown = renderCodeQaReportMarkdown("Security QA Report", securityReport, nextActions);
  const qualityMarkdown = renderCodeQaReportMarkdown("Code Quality QA Report", qualityReport, nextActions);
  const roleHandoffs = buildCodeQaRoleHandoffs(run, taskRole, securityReport, qualityReport, nextActions);
  const artifacts = [
    "security/report.json",
    "security/report.md",
    "security/findings.json",
    "security/evidence-manifest.json",
    "quality/report.json",
    "quality/report.md",
    "quality/findings.json",
    "quality/evidence-manifest.json",
    "handoffs/security-reviewer.json",
    "handoffs/dependency-risk-reviewer.json",
    "handoffs/code-quality-reviewer.json"
  ];

  await tools.writeWorkspaceArtifact("security/report.json", `${JSON.stringify(securityReport, null, 2)}\n`);
  await tools.writeWorkspaceArtifact("security/report.md", `${securityMarkdown.trim()}\n`);
  await tools.writeWorkspaceArtifact("security/findings.json", `${JSON.stringify(securityReport.findings, null, 2)}\n`);
  await tools.writeWorkspaceArtifact("security/evidence-manifest.json", `${JSON.stringify(securityReport.evidence, null, 2)}\n`);
  await tools.writeWorkspaceArtifact("quality/report.json", `${JSON.stringify(qualityReport, null, 2)}\n`);
  await tools.writeWorkspaceArtifact("quality/report.md", `${qualityMarkdown.trim()}\n`);
  await tools.writeWorkspaceArtifact("quality/findings.json", `${JSON.stringify(qualityReport.findings, null, 2)}\n`);
  await tools.writeWorkspaceArtifact("quality/evidence-manifest.json", `${JSON.stringify(qualityReport.evidence, null, 2)}\n`);
  for (const handoff of roleHandoffs) {
    await tools.writeWorkspaceArtifact(`handoffs/${handoff.targetRole}.json`, `${JSON.stringify(handoff, null, 2)}\n`);
  }

  return {
    status: "completed" as const,
    artifacts: Array.from(new Set([
      ...artifacts,
      ...securityReport.evidence.map((item) => item.path),
      ...qualityReport.evidence.map((item) => item.path)
    ])),
    summary: normalizeCodeQaTaskSummary(payload.summary, securityReport, qualityReport),
    findings: [
      ...securityReport.findings.map((finding) => `${finding.severity}: ${finding.summary}`),
      ...qualityReport.findings.map((finding) => `${finding.severity}: ${finding.summary}`)
    ],
    metadata: {
      codeSecurityQaStatus: {
        security: securityReport.status,
        quality: qualityReport.status
      },
      nextActions
    }
  };
}

async function captureCodeQaEvidence(
  run: RunRecord,
  tools: ToolRuntime,
  repoFiles: string[],
  fileContents: Array<{ path: string; content: string }>
): Promise<CodeQaEvidenceArtifact[]> {
  const checkPlan = buildCodeQaCheckPlan(repoFiles, fileContents);
  const inventory = {
    collectedAt: nowIso(),
    repoPath: run.repoPath,
    fileCount: repoFiles.length,
    files: repoFiles,
    checkPlan: checkPlan.map((check) => ({
      id: check.id,
      scope: check.scope,
      label: check.label,
      artifactPath: check.artifactPath,
      command: check.command,
      skipped: !check.command,
      reason: check.reason
    }))
  };
  const excerpts = {
    collectedAt: nowIso(),
    files: fileContents.map((file) => ({
      path: file.path,
      excerpt: file.content.slice(0, 6000)
    }))
  };
  const dependencyManifestSummary = buildDependencyManifestSummary(fileContents);
  const secretScan = runLightweightSecretScan(fileContents);
  const sourceManifest = await buildSourceManifest(run.repoPath);
  const quarantineReport = buildSourceQuarantineReport({
    manifest: sourceManifest,
    rootPath: run.repoPath
  });
  const qualityPreflight = await buildQualityPreflightSummary({
    manifest: sourceManifest,
    generatedAt: nowIso()
  });
  await tools.writeWorkspaceArtifact("security/evidence/repo-files.json", `${JSON.stringify(inventory, null, 2)}\n`);
  await tools.writeWorkspaceArtifact("quality/evidence/repo-files.json", `${JSON.stringify(inventory, null, 2)}\n`);
  await tools.writeWorkspaceArtifact("security/evidence/source-excerpts.json", `${JSON.stringify(excerpts, null, 2)}\n`);
  await tools.writeWorkspaceArtifact("quality/evidence/source-excerpts.json", `${JSON.stringify(excerpts, null, 2)}\n`);
  await tools.writeWorkspaceArtifact("security/evidence/dependency-manifests.json", `${JSON.stringify(dependencyManifestSummary, null, 2)}\n`);
  await tools.writeWorkspaceArtifact("security/evidence/secret-scan.json", `${JSON.stringify(secretScan, null, 2)}\n`);
  await tools.writeWorkspaceArtifact("source/source-manifest.json", `${JSON.stringify(sourceManifest, null, 2)}\n`);
  await tools.writeWorkspaceArtifact("source/quarantine-report.json", `${JSON.stringify(quarantineReport, null, 2)}\n`);
  await tools.writeWorkspaceArtifact("quality/preflight-summary.json", `${JSON.stringify(qualityPreflight, null, 2)}\n`);
  await tools.writeWorkspaceArtifact("quality/preflight-summary.md", renderQualityPreflightMarkdown(qualityPreflight));

  const evidence: CodeQaEvidenceArtifact[] = [
    {
      path: "quality/preflight-summary.json",
      kind: "report",
      description: "Reusable quality preflight summary; review this before rereading source excerpts."
    },
    {
      path: "quality/preflight-summary.md",
      kind: "report",
      description: "Markdown quality preflight summary for downstream reviewers."
    },
    {
      path: "source/source-manifest.json",
      kind: "source-file",
      description: "Source manifest used to build the quality preflight summary."
    },
    {
      path: "source/quarantine-report.json",
      kind: "report",
      description: "Source package safety report used to identify binary, archive, executable, and early secret-scan signals."
    },
    {
      path: "security/evidence/repo-files.json",
      kind: "source-file",
      description: "Repository file inventory used for security analysis."
    },
    {
      path: "quality/evidence/repo-files.json",
      kind: "source-file",
      description: "Repository file inventory used for quality analysis."
    },
    {
      path: "security/evidence/source-excerpts.json",
      kind: "source-file",
      description: "Source and manifest excerpts used for security analysis."
    },
    {
      path: "quality/evidence/source-excerpts.json",
      kind: "source-file",
      description: "Source and manifest excerpts used for quality analysis."
    },
    {
      path: "security/evidence/dependency-manifests.json",
      kind: "dependency-manifest",
      description: "Dependency manifest summary used for supply-chain and vulnerability review."
    },
    {
      path: "security/evidence/secret-scan.json",
      kind: "report",
      description: "Lightweight local secret-pattern scan over prompt-visible source and config excerpts.",
      exitCode: Number(secretScan.findingCount) > 0 ? 1 : 0
    }
  ];

  try {
    const commandResult = await tools.runVerifierCommand(run.verifierCommand);
    const payload = {
      command: run.verifierCommand,
      status: commandResult.status,
      code: commandResult.code,
      output: commandResult.output,
      collectedAt: nowIso()
    };
    await tools.writeWorkspaceArtifact("security/evidence/verifier-command.json", `${JSON.stringify(payload, null, 2)}\n`);
    await tools.writeWorkspaceArtifact("quality/evidence/verifier-command.json", `${JSON.stringify(payload, null, 2)}\n`);
    evidence.push(
      {
        path: "security/evidence/verifier-command.json",
        kind: "command-output",
        description: "Verifier command output available to the security QA agent.",
        command: run.verifierCommand,
        exitCode: commandResult.code
      },
      {
        path: "quality/evidence/verifier-command.json",
        kind: "command-output",
        description: "Verifier command output available to the code quality QA agent.",
        command: run.verifierCommand,
        exitCode: commandResult.code
      }
    );
  } catch (error) {
    const payload = {
      command: run.verifierCommand,
      error: error instanceof Error ? error.message : String(error),
      collectedAt: nowIso()
    };
    await tools.writeWorkspaceArtifact("security/evidence/verifier-command-error.json", `${JSON.stringify(payload, null, 2)}\n`);
    await tools.writeWorkspaceArtifact("quality/evidence/verifier-command-error.json", `${JSON.stringify(payload, null, 2)}\n`);
    evidence.push(
      {
        path: "security/evidence/verifier-command-error.json",
        kind: "command-output",
        description: "Verifier command failed before security QA analysis.",
        command: run.verifierCommand,
        exitCode: null
      },
      {
        path: "quality/evidence/verifier-command-error.json",
        kind: "command-output",
        description: "Verifier command failed before quality QA analysis.",
        command: run.verifierCommand,
        exitCode: null
      }
    );
  }

  const dependencyInstallCommand = codeQaDependencyInstallCommand(repoFiles);
  if (dependencyInstallCommand) {
    const installResult = await tools.runVerifierCommand(dependencyInstallCommand, ".", {
      timeoutMs: 120_000,
      maxOutputBytes: 80_000
    });
    await tools.writeWorkspaceArtifact(
      "quality/evidence/dependency-install.json",
      `${JSON.stringify(
        {
          id: "dependency-install",
          label: "dependency install",
          command: dependencyInstallCommand,
          status: installResult.status,
          code: installResult.code,
          output: installResult.output,
          collectedAt: nowIso()
        },
        null,
        2
      )}\n`
    );
    evidence.push({
      path: "quality/evidence/dependency-install.json",
      kind: "command-output",
      description: "Dependency installation completed before Code QA command evidence.",
      command: dependencyInstallCommand,
      exitCode: installResult.code
    });
  }

  for (const check of checkPlan) {
    if (!check.command) {
      await tools.writeWorkspaceArtifact(
        check.artifactPath,
        `${JSON.stringify(
          {
            id: check.id,
            label: check.label,
            status: "skipped",
            reason: check.reason ?? "No matching command prerequisite was discovered.",
            collectedAt: nowIso()
          },
          null,
          2
        )}\n`
      );
      evidence.push({
        path: check.artifactPath,
        kind: check.scope === "security" && check.id === "dependency-audit" ? "dependency-manifest" : "report",
        description: `${check.label} was skipped: ${check.reason ?? "missing prerequisite"}.`
      });
      continue;
    }

    const commandResult = await tools.runVerifierCommand(check.command, check.cwd ?? ".", {
      timeoutMs: 30_000,
      maxOutputBytes: 80_000
    });
    await tools.writeWorkspaceArtifact(
      check.artifactPath,
      `${JSON.stringify(
        {
          id: check.id,
          label: check.label,
          command: check.command,
          status: commandResult.status,
          code: commandResult.code,
          output: commandResult.output,
          collectedAt: nowIso()
        },
        null,
        2
      )}\n`
    );
    evidence.push({
      path: check.artifactPath,
      kind: "command-output",
      description: `${check.label} command output.`,
      command: check.command,
      exitCode: commandResult.code
    });
  }

  return evidence;
}

function codeQaDependencyInstallCommand(repoFiles: string[]): string[] | undefined {
  if (!repoFiles.includes("package.json")) {
    return undefined;
  }
  if (repoFiles.some((file) => file === "package-lock.json" || file === "npm-shrinkwrap.json")) {
    return ["npm", "ci", "--no-audit", "--fund=false", "--fetch-retries=1", "--fetch-timeout=30000"];
  }
  return ["npm", "install", "--no-audit", "--fund=false", "--fetch-retries=1", "--fetch-timeout=30000"];
}

function buildCodeQaCheckPlan(repoFiles: string[], fileContents: Array<{ path: string; content: string }>): CodeQaCheckPlanItem[] {
  const packageJson = readPackageJson(fileContents);
  const scripts = packageJson?.scripts ?? {};
  const hasPackageJson = repoFiles.includes("package.json");
  const hasNpmLock = repoFiles.some((file) => file === "package-lock.json" || file === "npm-shrinkwrap.json");
  const auditEnabled = process.env.AGENT_HARNESS_CODE_QA_ENABLE_NETWORK_AUDIT === "1";
  const lintScript = typeof scripts.lint === "string" ? scripts.lint : undefined;
  const lintRunsTypecheck = Boolean(lintScript && /\btsc\b/.test(lintScript) && /--noEmit\b/.test(lintScript));
  const checks: CodeQaCheckPlanItem[] = [
    {
      id: "lint",
      scope: "quality",
      label: "lint",
      artifactPath: "quality/evidence/lint.json",
      command: typeof scripts.lint === "string" ? ["npm", "run", "lint", "--if-present"] : undefined,
      reason: typeof scripts.lint === "string" ? undefined : "package.json does not define a lint script."
    },
    {
      id: "typecheck",
      scope: "quality",
      label: "typecheck",
      artifactPath: "quality/evidence/typecheck.json",
      command: typeof scripts.typecheck === "string"
        ? ["npm", "run", "typecheck", "--if-present"]
        : lintRunsTypecheck ? ["npm", "run", "lint", "--if-present"] : undefined,
      reason: typeof scripts.typecheck === "string" || lintRunsTypecheck ? undefined : "package.json does not define a typecheck script."
    },
    {
      id: "test",
      scope: "quality",
      label: "test",
      artifactPath: "quality/evidence/test.json",
      command: typeof scripts.test === "string" ? ["npm", "test", "--", "--runInBand"] : undefined,
      reason: typeof scripts.test === "string" ? undefined : "package.json does not define a test script."
    },
    {
      id: "dependency-audit",
      scope: "security",
      label: "npm audit",
      artifactPath: "security/evidence/dependency-audit.json",
      command: hasPackageJson && hasNpmLock && auditEnabled ? ["npm", "audit", "--json", "--audit-level=low"] : undefined,
      reason: !hasPackageJson
        ? "package.json was not discovered."
        : !hasNpmLock
          ? "npm audit requires package-lock.json or npm-shrinkwrap.json."
          : "Network dependency audit is disabled; set AGENT_HARNESS_CODE_QA_ENABLE_NETWORK_AUDIT=1 to enable npm audit evidence."
    }
  ];
  return checks;
}

function readPackageJson(fileContents: Array<{ path: string; content: string }>): { scripts?: Record<string, unknown>; dependencies?: Record<string, unknown>; devDependencies?: Record<string, unknown> } | undefined {
  const packageFile = fileContents.find((file) => file.path === "package.json");
  if (!packageFile) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(packageFile.content) as Record<string, unknown>;
    return {
      scripts: typeof parsed.scripts === "object" && parsed.scripts !== null ? parsed.scripts as Record<string, unknown> : {},
      dependencies: typeof parsed.dependencies === "object" && parsed.dependencies !== null ? parsed.dependencies as Record<string, unknown> : {},
      devDependencies: typeof parsed.devDependencies === "object" && parsed.devDependencies !== null ? parsed.devDependencies as Record<string, unknown> : {}
    };
  } catch {
    return undefined;
  }
}

function buildDependencyManifestSummary(fileContents: Array<{ path: string; content: string }>): Record<string, unknown> {
  const packageJson = readPackageJson(fileContents);
  const manifests = fileContents
    .filter((file) => /(^|\/)(package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|requirements\.txt|pyproject\.toml|go\.mod|Cargo\.toml)$/.test(file.path))
    .map((file) => ({
      path: file.path,
      sizeBytes: Buffer.byteLength(file.content, "utf8"),
      excerpt: file.content.slice(0, 4000)
    }));
  return {
    collectedAt: nowIso(),
    manifests,
    packageJson: packageJson
      ? {
          scriptNames: Object.keys(packageJson.scripts ?? {}).sort(),
          dependencyCount: Object.keys(packageJson.dependencies ?? {}).length,
          devDependencyCount: Object.keys(packageJson.devDependencies ?? {}).length
        }
      : undefined
  };
}

function runLightweightSecretScan(fileContents: Array<{ path: string; content: string }>): Record<string, unknown> {
  const findings: Array<{ path: string; line: number; ruleId: string; excerpt: string }> = [];
  const rules = [
    { id: "private-key", pattern: /BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY/ },
    { id: "github-token", pattern: /gh[pousr]_[A-Za-z0-9_]{20,}/ },
    { id: "aws-access-key", pattern: /AKIA[0-9A-Z]{16}/ },
    { id: "generic-secret-assignment", pattern: /\b(?:api[_-]?key|secret|token|password)\b\s*[:=]\s*['"][^'"]{12,}['"]/i }
  ];
  for (const file of fileContents) {
    const lines = file.content.split(/\r?\n/);
    lines.forEach((line, index) => {
      for (const rule of rules) {
        if (rule.pattern.test(line)) {
          findings.push({
            path: file.path,
            line: index + 1,
            ruleId: rule.id,
            excerpt: redactPotentialSecret(line.trim()).slice(0, 240)
          });
        }
      }
    });
  }
  return {
    collectedAt: nowIso(),
    scannedFileCount: fileContents.length,
    rules: rules.map((rule) => rule.id),
    findingCount: findings.length,
    findings
  };
}

function redactPotentialSecret(value: string): string {
  return value.replace(/(['"])([^'"]{6})[^'"]{4,}([^'"]{4})(['"])/g, "$1$2...$3$4");
}

function normalizeCodeQaReport(
  payload: CodeQaAgentPayload,
  run: RunRecord,
  scope: "security" | "quality",
  evidence: CodeQaEvidenceArtifact[],
  findings: CodeQaFinding[]
): CodeQaReport {
  const summary = typeof payload.summary === "string" && payload.summary.trim().length > 0
    ? payload.summary.trim()
    : `${scope === "security" ? "Security" : "Code quality"} QA report prepared.`;
  return codeQaReportSchema.parse({
    version: "1.0",
    testGoal: run.goal,
    status: normalizeCodeQaStatus(payload.status, findings),
    summary,
    evidence: evidence.length > 0
      ? evidence
      : [{
          path: `${scope}/report.md`,
          kind: "report",
          description: `${scope} report generated without additional evidence artifacts.`
        }],
    findings,
    createdAt: nowIso()
  });
}

function normalizeCodeQaTaskSummary(value: unknown, securityReport: CodeQaReport, qualityReport: CodeQaReport): string {
  if (typeof value === "string" && value.trim().length > 0) {
    return value.trim();
  }
  const statusSummary = `security=${securityReport.status}, quality=${qualityReport.status}`;
  const findingSummary = `${securityReport.findings.length + qualityReport.findings.length} finding(s)`;
  return `Code security and quality QA reports prepared (${statusSummary}; ${findingSummary}).`;
}

function normalizeCodeQaStatus(value: unknown, findings: CodeQaFinding[]): CodeQaReport["status"] {
  if (value === "passed" || value === "failed" || value === "blocked") {
    return value;
  }
  return findings.length > 0 ? "failed" : "passed";
}

function normalizeCodeQaEvidence(value: unknown): CodeQaEvidenceArtifact[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((item): CodeQaEvidenceArtifact[] => {
    const record = typeof item === "object" && item !== null ? (item as Record<string, unknown>) : {};
    const artifactPath = typeof record.path === "string" && record.path.trim().length > 0 ? record.path.trim() : undefined;
    if (!artifactPath) {
      return [];
    }
    return [{
      path: artifactPath,
      kind: normalizeCodeQaEvidenceKind(record.kind),
      description: typeof record.description === "string" && record.description.trim().length > 0 ? record.description.trim() : undefined,
      command: stringArray(record.command),
      exitCode: typeof record.exitCode === "number" && Number.isInteger(record.exitCode) ? record.exitCode : record.exitCode === null ? null : undefined,
      sha256: typeof record.sha256 === "string" && record.sha256.trim().length > 0 ? record.sha256.trim() : undefined
    }];
  });
}

function normalizeCodeQaEvidenceKind(value: unknown): CodeQaEvidenceArtifact["kind"] {
  const allowed: CodeQaEvidenceArtifact["kind"][] = ["command-output", "source-file", "dependency-manifest", "config", "report", "trace", "other"];
  return allowed.includes(value as CodeQaEvidenceArtifact["kind"]) ? (value as CodeQaEvidenceArtifact["kind"]) : "other";
}

function normalizeCodeQaFindings(value: unknown): CodeQaFinding[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.map((item, index) => {
    const record = typeof item === "object" && item !== null ? (item as Record<string, unknown>) : {};
    return {
      id: typeof record.id === "string" && record.id.trim().length > 0 ? record.id.trim() : `finding-${index + 1}`,
      severity: normalizeCodeQaSeverity(record.severity),
      category: normalizeCodeQaCategory(record.category),
      ruleId: typeof record.ruleId === "string" && record.ruleId.trim().length > 0 ? record.ruleId.trim() : undefined,
      standard: normalizeCodeQaStandard(record.standard),
      summary: typeof record.summary === "string" && record.summary.trim().length > 0 ? record.summary.trim() : "Code QA finding",
      detail: typeof record.detail === "string" && record.detail.trim().length > 0 ? record.detail.trim() : "No detail was provided.",
      file: typeof record.file === "string" && record.file.trim().length > 0 ? record.file.trim() : undefined,
      line: typeof record.line === "number" && Number.isInteger(record.line) && record.line > 0 ? record.line : undefined,
      symbol: typeof record.symbol === "string" && record.symbol.trim().length > 0 ? record.symbol.trim() : undefined,
      evidenceArtifacts: stringArray(record.evidenceArtifacts),
      recommendation: typeof record.recommendation === "string" && record.recommendation.trim().length > 0
        ? record.recommendation.trim()
        : "Review and remediate according to project standards.",
      confidence: typeof record.confidence === "number" && Number.isFinite(record.confidence)
        ? Math.max(0, Math.min(1, record.confidence))
        : 0.5
    };
  });
}

function normalizeCodeQaSeverity(value: unknown): CodeQaFinding["severity"] {
  return value === "info" || value === "low" || value === "medium" || value === "high" || value === "critical" ? value : "medium";
}

function normalizeCodeQaCategory(value: unknown): CodeQaFinding["category"] {
  const allowed: CodeQaFinding["category"][] = [
    "owasp",
    "cwe",
    "dependency",
    "secret",
    "auth",
    "input-validation",
    "crypto",
    "configuration",
    "lint",
    "type-safety",
    "complexity",
    "duplication",
    "maintainability",
    "test-coverage",
    "other"
  ];
  return allowed.includes(value as CodeQaFinding["category"]) ? (value as CodeQaFinding["category"]) : "other";
}

function normalizeCodeQaStandard(value: unknown): CodeQaFinding["standard"] {
  const allowed: NonNullable<CodeQaFinding["standard"]>[] = [
    "OWASP",
    "CWE",
    "lint",
    "typecheck",
    "dependency-audit",
    "maintainability",
    "best-practice",
    "other"
  ];
  return allowed.includes(value as NonNullable<CodeQaFinding["standard"]>)
    ? (value as NonNullable<CodeQaFinding["standard"]>)
    : undefined;
}

function dedupeCodeQaEvidence(evidence: CodeQaEvidenceArtifact[]): CodeQaEvidenceArtifact[] {
  const byPath = new Map<string, CodeQaEvidenceArtifact>();
  for (const artifact of evidence) {
    byPath.set(artifact.path, artifact);
  }
  return Array.from(byPath.values());
}

function renderCodeQaReportMarkdown(title: string, report: CodeQaReport, nextActions: string[]): string {
  return [
    `# ${title}`,
    "",
    `Result: ${codeQaReportDisplayStatus(report)}`,
    "",
    "## Summary",
    report.summary,
    "",
    "## Findings",
    ...(report.findings.length > 0
      ? report.findings.map((finding) => {
          const location = finding.file ? ` ${finding.file}${finding.line ? `:${finding.line}` : ""}` : "";
          return `- [${finding.severity}] ${finding.summary} (${finding.category}${location})`;
        })
      : ["- No findings reported."]),
    "",
    "## Evidence",
    ...report.evidence.map((artifact) => `- ${artifact.path}: ${artifact.kind}${artifact.description ? ` - ${artifact.description}` : ""}`),
    "",
    "## Next Actions",
    ...(nextActions.length > 0 ? nextActions.map((item) => `- ${item}`) : ["- No next actions reported."])
  ].join("\n");
}

function codeQaReportDisplayStatus(report: CodeQaReport): string {
  if (report.status === "blocked") {
    return "blocked";
  }
  if (report.findings.length > 0) {
    return "findings found";
  }
  return "passed";
}

function buildCodeQaRoleHandoffs(
  run: RunRecord,
  sourceRole: string,
  securityReport: CodeQaReport,
  qualityReport: CodeQaReport,
  nextActions: string[]
): CodeQaRoleHandoff[] {
  const dependencyFindings = securityReport.findings.filter((finding) => finding.category === "dependency");
  const dependencyEvidence = securityReport.evidence
    .filter((artifact) => artifact.kind === "dependency-manifest" || artifact.path.includes("dependency") || artifact.path.includes("audit"))
    .map((artifact) => artifact.path);
  const securityEvidence = securityReport.evidence
    .filter((artifact) => artifact.path.startsWith("security/") || artifact.path === "quality/preflight-summary.json")
    .map((artifact) => artifact.path);
  const preflightEvidence = qualityReport.evidence
    .filter((artifact) => artifact.path === "quality/preflight-summary.json")
    .map((artifact) => artifact.path);
  const qualityEvidence = qualityReport.evidence
    .filter((artifact) => artifact.path.startsWith("quality/"))
    .map((artifact) => artifact.path);
  const timestamp = nowIso();
  return [
    codeQaRoleHandoffSchema.parse({
      version: "1.0",
      sourceRole,
      targetRole: "security-reviewer",
      testGoal: run.goal,
      summary: "Review OWASP, CWE, auth, input-validation, crypto, configuration, and secret-scan evidence from the Code QA run.",
      focusAreas: ["OWASP", "CWE", "authentication", "input-validation", "crypto", "configuration", "secrets"],
      evidenceArtifacts: securityEvidence.length > 0 ? securityEvidence : securityReport.evidence.map((artifact) => artifact.path),
      findingIds: securityReport.findings.map((finding) => finding.id),
      recommendedNextActions: nextActions.length > 0 ? nextActions : ["Review high-confidence security findings and request focused remediation tasks."],
      createdAt: timestamp
    }),
    codeQaRoleHandoffSchema.parse({
      version: "1.0",
      sourceRole,
      targetRole: "dependency-risk-reviewer",
      testGoal: run.goal,
      summary: "Review dependency manifests, audit evidence, and supply-chain findings from the Code QA run.",
      focusAreas: ["dependency-audit", "supply-chain", "lockfiles", "package manifests", "known vulnerabilities"],
      evidenceArtifacts: dependencyEvidence.length > 0 ? Array.from(new Set([...dependencyEvidence, ...preflightEvidence])) : securityReport.evidence.map((artifact) => artifact.path),
      findingIds: dependencyFindings.map((finding) => finding.id),
      recommendedNextActions: nextActions.length > 0 ? nextActions : ["Review dependency evidence and request package update or audit follow-up tasks."],
      createdAt: timestamp
    }),
    codeQaRoleHandoffSchema.parse({
      version: "1.0",
      sourceRole,
      targetRole: "code-quality-reviewer",
      testGoal: run.goal,
      summary: "Review lint, typecheck, test, maintainability, complexity, and coding-smell evidence from the Code QA run.",
      focusAreas: ["lint", "type-safety", "tests", "maintainability", "complexity", "duplication", "coding smells"],
      evidenceArtifacts: qualityEvidence.length > 0 ? qualityEvidence : qualityReport.evidence.map((artifact) => artifact.path),
      findingIds: qualityReport.findings.map((finding) => finding.id),
      recommendedNextActions: nextActions.length > 0 ? nextActions : ["Review quality findings and request focused cleanup tasks."],
      createdAt: timestamp
    })
  ];
}

async function runSplitCodeQaModelPasses(
  run: RunRecord,
  taskRole: string,
  model: ModelRuntime,
  tools: ToolRuntime,
  repoFiles: string[],
  candidateFiles: string[],
  fileContents: Array<{ path: string; content: string }>,
  evidenceArtifacts: CodeQaEvidenceArtifact[]
): Promise<CodeQaAgentPayload> {
  if (process.env.AGENT_HARNESS_CODE_QA_COMMAND_ONLY === "1") {
    return buildFallbackCodeQaPayload(run, evidenceArtifacts);
  }
  const passPayloads: Array<{ pass: CodeQaRolePassDefinition; payload: CodeQaAgentPayload }> = [];
  try {
    for (const pass of codeQaRolePassDefinitions()) {
      const payload = await withCodeQaModelCap(model.generateJson<CodeQaAgentPayload>({
        promptKind: `code-security-qa-${pass.id}-contract`,
        promptProfile: "critic",
        systemPrompt: [
          `You are the ${pass.title} for Aegis Code QA.`,
          "Use repository file inventory, dependency manifests, configuration, source excerpts, verifier command output, and preflight evidence.",
          "Return provider-neutral Code QA report contracts, not free-form prose.",
          "Return strict JSON with keys: status, summary, evidence, securityEvidence, qualityEvidence, securityFindings, qualityFindings, nextActions."
        ].join(" "),
        responseRules: codeQaResponseRules(pass),
        userPrompt: buildCodeQaRolePassPrompt(run, taskRole, pass, repoFiles, candidateFiles, fileContents, evidenceArtifacts),
        fallback: () => buildEmptyCodeQaRolePayload(pass, evidenceArtifacts)
      }));
      passPayloads.push({ pass, payload });
    }
    return mergeCodeQaRolePassPayloads(passPayloads, evidenceArtifacts);
  } catch (error) {
    const modelErrorArtifact = "model/code-security-qa-error.json";
    const errorPayload = {
      status: "failed",
      error: error instanceof Error ? error.message : String(error),
      capturedAt: nowIso(),
      splitPasses: codeQaRolePassDefinitions().map((pass) => pass.id),
      completedPasses: passPayloads.map(({ pass }) => pass.id)
    };
    await tools.writeWorkspaceArtifact(modelErrorArtifact, `${JSON.stringify(errorPayload, null, 2)}\n`);
    evidenceArtifacts.push({
      path: modelErrorArtifact,
      kind: "trace",
      description: "Model-backed split Code QA analysis failed; deterministic evidence fallback was used."
    });
    return buildFallbackCodeQaPayload(run, evidenceArtifacts);
  }
}

function codeQaRolePassDefinitions(): CodeQaRolePassDefinition[] {
  return [
    {
      id: "security",
      title: "security reviewer",
      findingScope: "security",
      focusAreas: ["OWASP", "CWE", "auth", "input-validation", "crypto", "configuration", "secrets"]
    },
    {
      id: "dependency",
      title: "dependency risk reviewer",
      findingScope: "security",
      focusAreas: ["dependency manifests", "lockfiles", "dependency audit", "supply-chain", "known vulnerable packages"]
    },
    {
      id: "quality",
      title: "code quality reviewer",
      findingScope: "quality",
      focusAreas: ["lint", "type-safety", "tests", "maintainability", "complexity", "duplication", "coding smells"]
    }
  ];
}

function codeQaResponseRules(pass: CodeQaRolePassDefinition): string[] {
  return [
    "status must be passed, failed, or blocked.",
    "Every finding must include id, severity, category, summary, detail, evidenceArtifacts, recommendation, and confidence.",
    "Every finding should cite file, line, symbol, ruleId, and standard when available.",
    "Do not invent evidence artifact paths; evidenceArtifacts must reference paths listed in Code QA Evidence.",
    "Use severity info, low, medium, high, or critical.",
    "Use category owasp, cwe, dependency, secret, auth, input-validation, crypto, configuration, lint, type-safety, complexity, duplication, maintainability, test-coverage, or other.",
    pass.findingScope === "security"
      ? "Put findings in securityFindings; leave qualityFindings empty unless the issue is exclusively code-quality."
      : "Put findings in qualityFindings; leave securityFindings empty unless the issue is exclusively security.",
    `Focus only on this pass: ${pass.focusAreas.join(", ")}.`,
    "Do not wrap the JSON in Markdown."
  ];
}

function buildCodeQaRolePassPrompt(
  run: RunRecord,
  taskRole: string,
  pass: CodeQaRolePassDefinition,
  repoFiles: string[],
  candidateFiles: string[],
  fileContents: Array<{ path: string; content: string }>,
  evidenceArtifacts: CodeQaEvidenceArtifact[]
): string {
  return [
    `Workflow: ${run.workflowTemplateId}`,
    `Role: ${taskRole}`,
    `Focused pass: ${pass.id} (${pass.title})`,
    `Focus areas: ${pass.focusAreas.join(", ")}`,
    `Goal:\n${run.goal}`,
    "",
    "Quality Preflight Evidence:",
    "Read quality/preflight-summary.json before using source excerpts. Treat it as the reusable source-quality inventory for documentation, tests, lint/type posture, CI, package structure, sandbox evidence, and code-smell signals.",
    "",
    "Repository Inventory:",
    JSON.stringify({ fileCount: repoFiles.length, files: repoFiles.slice(0, 320), candidateFiles }, null, 2),
    "",
    "Source and Manifest Excerpts:",
    fileContents.map((file) => [`File: ${file.path}`, "```", file.content.slice(0, 6000), "```"].join("\n")).join("\n\n"),
    "",
    "Code QA Evidence:",
    JSON.stringify(evidenceArtifacts, null, 2),
    "",
    "Produce artifacts suitable for automated verification:",
    "- security/report.json",
    "- security/report.md",
    "- security/findings.json",
    "- security/evidence-manifest.json",
    "- quality/report.json",
    "- quality/report.md",
    "- quality/findings.json",
    "- quality/evidence-manifest.json",
    "",
    "If evidence cannot be gathered, set status to blocked and explain the missing prerequisite in summary/findings.",
    "Return only JSON."
  ].join("\n");
}

function buildEmptyCodeQaRolePayload(pass: CodeQaRolePassDefinition, evidence: CodeQaEvidenceArtifact[]): CodeQaAgentPayload {
  return {
    status: evidence.length > 0 ? "passed" : "blocked",
    summary: `${pass.title} completed with no model-generated findings.`,
    evidence,
    securityFindings: [],
    qualityFindings: [],
    nextActions: []
  };
}

function mergeCodeQaRolePassPayloads(
  passPayloads: Array<{ pass: CodeQaRolePassDefinition; payload: CodeQaAgentPayload }>,
  evidenceArtifacts: CodeQaEvidenceArtifact[]
): CodeQaAgentPayload {
  const securityFindings = passPayloads.flatMap(({ payload }) => normalizeCodeQaFindings(payload.securityFindings));
  const qualityFindings = passPayloads.flatMap(({ payload }) => normalizeCodeQaFindings(payload.qualityFindings));
  const nextActions = Array.from(new Set(passPayloads.flatMap(({ payload }) => stringArray(payload.nextActions))));
  const roleEvidence = passPayloads.flatMap(({ payload }) => [
    ...normalizeCodeQaEvidence(payload.evidence),
    ...normalizeCodeQaEvidence(payload.securityEvidence),
    ...normalizeCodeQaEvidence(payload.qualityEvidence)
  ]);
  const statuses = passPayloads.map(({ payload }) => payload.status);
  const status: CodeQaAgentPayload["status"] = statuses.includes("blocked")
    ? "blocked"
    : statuses.includes("failed") || securityFindings.length > 0 || qualityFindings.length > 0
      ? "failed"
      : "passed";
  const summaries = passPayloads
    .map(({ pass, payload }) => `${pass.id}: ${typeof payload.summary === "string" && payload.summary.trim().length > 0 ? payload.summary.trim() : payload.status ?? "completed"}`)
    .join(" ");
  return {
    status,
    summary: `Split Code QA role passes completed. ${summaries}`.trim(),
    evidence: dedupeCodeQaEvidence([...evidenceArtifacts, ...roleEvidence]),
    securityEvidence: dedupeCodeQaEvidence(roleEvidence.filter((artifact) => artifact.path.startsWith("security/") || artifact.path.includes("dependency") || artifact.path === "quality/preflight-summary.json")),
    qualityEvidence: dedupeCodeQaEvidence(roleEvidence.filter((artifact) => artifact.path.startsWith("quality/"))),
    securityFindings,
    qualityFindings,
    nextActions
  };
}

function buildFallbackCodeQaPayload(run: RunRecord, evidence: CodeQaEvidenceArtifact[]): CodeQaAgentPayload {
  const fallbackFindings = buildFallbackCodeQaFindings(evidence);
  const findingCount = fallbackFindings.securityFindings.length + fallbackFindings.qualityFindings.length;
  return {
    status: evidence.length > 0 ? findingCount > 0 ? "failed" : "passed" : "blocked",
    summary: evidence.length > 0
      ? findingCount > 0
        ? `Code security and quality command evidence was collected; ${findingCount} finding(s) were created from dependency, lint, typecheck, test, and audit artifacts.`
        : "Code security and quality command evidence was collected with no findings."
      : "Code security and quality QA could not collect evidence.",
    evidence,
    securityFindings: fallbackFindings.securityFindings,
    qualityFindings: fallbackFindings.qualityFindings,
    nextActions: evidence.length > 0
      ? [
          ...(findingCount > 0 ? ["Fix or explain failed command evidence before delivery."] : [])
        ]
      : ["Enable repository read access for code QA."]
  };
}

async function withCodeQaModelCap<T>(promise: Promise<T>): Promise<T> {
  const timeoutMs = configuredCodeQaModelCapMs();
  let timer: NodeJS.Timeout | undefined;
  promise.catch(() => undefined);
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Code QA model analysis exceeded ${timeoutMs}ms; using deterministic evidence fallback.`));
        }, timeoutMs);
      })
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

function configuredCodeQaModelCapMs(): number {
  const defaultCapMs = 300000;
  const raw = Number(process.env.AGENT_HARNESS_CODE_QA_MODEL_CAP_MS ?? defaultCapMs);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : defaultCapMs;
}

function buildFallbackCodeQaFindings(evidence: CodeQaEvidenceArtifact[]): {
  securityFindings: CodeQaFinding[];
  qualityFindings: CodeQaFinding[];
} {
  const securityFindings: CodeQaFinding[] = [];
  const qualityFindings: CodeQaFinding[] = [];
  for (const artifact of evidence) {
    if (artifact.exitCode === undefined || artifact.exitCode === null || artifact.exitCode === 0) {
      continue;
    }
    if (artifact.path.includes("secret-scan")) {
      securityFindings.push({
        id: "SEC-FALLBACK-SECRET-SCAN",
        severity: "critical",
        category: "secret",
        standard: "best-practice",
        summary: "Secret-pattern scan detected token-like material.",
        detail: "The lightweight local secret scan reported token-like material in the scanned source excerpts. Treat this as blocking until the value is removed from source, rotated if real, and confirmed absent from history.",
        evidenceArtifacts: [artifact.path],
        recommendation: "Remove the token-like value from source, rotate the credential if it may be real, and rerun Code QA to confirm the secret scan is clean.",
        confidence: 0.82
      });
      continue;
    }
    if (artifact.path.includes("dependency-audit")) {
      securityFindings.push({
        id: "SEC-FALLBACK-DEPENDENCY-AUDIT",
        severity: "medium",
        category: "dependency",
        standard: "dependency-audit",
        summary: "Dependency audit command did not pass.",
        detail: "The dependency audit evidence finished with a non-zero exit code. Review the audit output to determine whether this reflects vulnerable packages, an unavailable registry, or a tooling setup issue.",
        evidenceArtifacts: [artifact.path],
        recommendation: "Review the dependency audit artifact, update vulnerable packages when present, and rerun the audit in the disposable sandbox.",
        confidence: 0.72
      });
      continue;
    }
    const qualityFinding = fallbackQualityFindingForCommandArtifact(artifact);
    if (qualityFinding) {
      qualityFindings.push(qualityFinding);
    }
  }
  return { securityFindings, qualityFindings };
}

function fallbackQualityFindingForCommandArtifact(artifact: CodeQaEvidenceArtifact): CodeQaFinding | undefined {
  if (artifact.path.includes("typecheck")) {
    return {
      id: "QUAL-FALLBACK-TYPECHECK",
      severity: "medium",
      category: "type-safety",
      standard: "typecheck",
      summary: "Typecheck command did not pass.",
      detail: "The typecheck evidence finished with a non-zero exit code. This can mean actual type errors, missing dependency installation, or incomplete project setup in the scanned package.",
      evidenceArtifacts: [artifact.path],
      recommendation: "Install dependencies in the disposable sandbox, resolve reported type errors, and rerun the typecheck command.",
      confidence: 0.76
    };
  }
  if (artifact.path.includes("lint")) {
    return {
      id: "QUAL-FALLBACK-LINT",
      severity: "medium",
      category: "lint",
      standard: "lint",
      summary: "Lint command did not pass.",
      detail: "The lint evidence finished with a non-zero exit code. Review the lint artifact for rule failures or setup problems.",
      evidenceArtifacts: [artifact.path],
      recommendation: "Fix lint rule failures or document the missing lint setup, then rerun the lint command.",
      confidence: 0.72
    };
  }
  if (artifact.path.includes("test")) {
    return {
      id: "QUAL-FALLBACK-TEST",
      severity: "medium",
      category: "test-coverage",
      standard: "best-practice",
      summary: "Test command did not pass.",
      detail: "The test evidence finished with a non-zero exit code. Review the test artifact for failing tests or setup problems.",
      evidenceArtifacts: [artifact.path],
      recommendation: "Fix failing tests or define the expected test setup, then rerun the test command in the disposable sandbox.",
      confidence: 0.72
    };
  }
  return undefined;
}

async function readRepoFilesForPrompt(
  tools: {
    readRepoText(relativePath: string): Promise<string>;
  },
  files: string[]
): Promise<Array<{ path: string; content: string }>> {
  const entries: Array<{ path: string; content: string }> = [];

  for (const file of files) {
    try {
      entries.push({
        path: file,
        content: await tools.readRepoText(file)
      });
    } catch {
      entries.push({
        path: file,
        content: ""
      });
    }
  }

  return entries;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map(formatModelListItem).filter((item) => item.trim().length > 0) : [];
}

function selectCodeQaCandidateFiles(files: string[]): string[] {
  const preferredNames = [
    "package.json",
    "package-lock.json",
    "pnpm-lock.yaml",
    "yarn.lock",
    "tsconfig.json",
    "eslint.config.js",
    ".eslintrc.json",
    "src/shared/contracts.ts",
    "src/shared/types.ts",
    "src/policy/index.ts",
    "src/task-runtime/index.ts",
    "src/orchestrator/service.ts",
    "src/api/server.ts",
    "tests/shell-ui-api.test.ts",
    "tests/runtime-policy-service.test.ts"
  ];
  const available = new Set(files);
  const preferred = preferredNames.filter((file) => available.has(file));
  const sourceFallback = files.filter((file) =>
    /^(src|tests|workflows)\//.test(file) &&
    /\.(ts|tsx|js|jsx|json|yaml|yml)$/.test(file) &&
    !file.includes("node_modules/")
  );
  const manifestFallback = files.filter((file) =>
    /(^|\/)(package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|requirements\.txt|pyproject\.toml|go\.mod|Cargo\.toml)$/.test(file)
  );
  return dedupeStrings([...preferred, ...manifestFallback, ...sourceFallback]).slice(0, 24);
}

function dedupeStrings(values: string[]): string[] {
  return Array.from(
    new Set(
      values
        .map((value) => value.trim())
        .filter((value) => value.length > 0)
    )
  );
}

export async function buildCodeQaReportSection(input: {
  run: RunRecord;
  workspace: WorkspaceManager;
  fallbackSection: ReportSection;
  title: string;
  sectionId: string;
  artifacts: string[];
}): Promise<ReportSection> {
  const { run, workspace, fallbackSection, title, sectionId, artifacts } = input;
  const securityReport = codeQaReportSchema.safeParse(await readOptionalCodeQaJsonArtifact(run, workspace, "security/report.json"));
  const qualityReport = codeQaReportSchema.safeParse(await readOptionalCodeQaJsonArtifact(run, workspace, "quality/report.json"));
  const reports = [securityReport.success ? securityReport.data : undefined, qualityReport.success ? qualityReport.data : undefined]
    .filter((report): report is CodeQaReport => Boolean(report));
  if (reports.length === 0) {
    return fallbackSection;
  }

  const deterministicFallbackUsed = artifacts.includes("model/code-security-qa-error.json")
    || reports.some((report) => report.evidence.some((evidence) => evidence.path === "model/code-security-qa-error.json" || /deterministic evidence fallback/i.test(evidence.description ?? "")));
  const commandOnlyEvidenceUsed = !deterministicFallbackUsed
    && reports.some((report) => /command evidence was collected|command evidence was collected/i.test(report.summary));
  const evidence = codeQaReportEvidence(reports);
  const evidenceRefs = evidence.map((item) => item.id);
  const evidenceIdsByPath = new Map(evidence.map((item) => [item.artifactPath, item.id]));
  const findings = [
    ...reports.flatMap((report, reportIndex) => report.findings.map((finding, findingIndex): ReportSection["findings"][number] => ({
      id: finding.id || `code-qa-${reportIndex + 1}-${findingIndex + 1}`,
      severity: finding.severity,
      category: finding.category,
      title: finding.summary,
      detail: [
        finding.detail,
        finding.file ? `File: ${finding.file}${finding.line ? `:${finding.line}` : ""}` : undefined,
        finding.standard ? `Standard: ${finding.standard}` : undefined,
        deterministicFallbackUsed ? `Confidence: deterministic fallback (${Math.round(finding.confidence * 100)}%).` : `Confidence: ${Math.round(finding.confidence * 100)}%.`
      ].filter(Boolean).join("\n"),
      recommendation: finding.recommendation,
      evidenceRefs: finding.evidenceArtifacts
        .map((artifactPath) => evidenceIdsByPath.get(artifactPath))
        .filter((id): id is string => Boolean(id))
    }))),
    ...codeQaEvidenceGapFindings(reports, evidenceIdsByPath)
  ];
  const result = codeQaReportSectionResult(reports, findings, deterministicFallbackUsed);
  const status = deterministicFallbackUsed || findings.some((finding) => finding.id.startsWith("missing-command-evidence-"))
    ? "partial"
    : reports.some((report) => report.status === "blocked") ? "blocked" : "completed";
  const score = codeQaReportSectionScore(reports, findings, deterministicFallbackUsed);
  const failedReports = reports.filter((report) => report.status === "failed").length;
  const blockedReports = reports.filter((report) => report.status === "blocked").length;
  const findingSummary = `${findings.length} finding${findings.length === 1 ? "" : "s"}`;
  const fallbackSummary = deterministicFallbackUsed ? " Deterministic fallback was used because model-backed Code QA did not complete, so confidence is limited." : "";
  const summary = `${title} completed with ${findingSummary}; ${failedReports} failed report${failedReports === 1 ? "" : "s"} and ${blockedReports} blocked report${blockedReports === 1 ? "" : "s"}.${fallbackSummary}`.replace(/\s+/g, " ").trim();
  const nextActions = codeQaReportNextActions(reports, deterministicFallbackUsed);
  const customerNarrativeParagraphs = [
    failedReports > 0 || findings.length > 0
      ? `The code QA pass found ${findingSummary} that should be addressed or explicitly accepted before delivery.`
      : "The code QA pass did not find material security or quality issues in the available evidence.",
    deterministicFallbackUsed
      ? "This section used command evidence only, so it is marked partial and should receive a deeper follow-up pass."
      : commandOnlyEvidenceUsed
        ? "The section used command evidence from dependency install, lint/typecheck, source inventory, and local security checks."
        : "The section used model-backed Code QA review plus command evidence from dependency install, lint/typecheck, source inventory, and local security checks.",
    ...nextActions.slice(0, 2)
  ];

  return reportSectionSchema.parse({
    schemaVersion: "report.section.v1",
    sectionId,
    title,
    status,
    result,
    summary,
    narrative: customerNarrativeParagraphs.join("\n\n"),
    customerNarrative: summary,
    customerNarrativeParagraphs,
    findings,
    evidence,
    scores: [
      {
        dimension: title,
        score,
        label: deterministicFallbackUsed ? "Partial deterministic Code QA" : result === "pass" ? "Code QA pass" : "Code QA needs remediation",
        rationale: deterministicFallbackUsed
          ? "Score is penalized because deterministic fallback has lower confidence than a model-backed Code QA pass."
          : "Score is derived from Code QA report status and finding severity.",
        evidenceRefs
      }
    ],
    checklist: [
      ...(deterministicFallbackUsed ? [{
        label: "Run model-backed Code QA follow-up.",
        status: "warn" as const,
        note: "Deterministic fallback was used for this section.",
        evidenceRefs
      }] : []),
      ...nextActions.map((action) => ({
        label: action,
        status: result === "pass" ? "pass" as const : "warn" as const,
        evidenceRefs
      }))
    ],
    metadata: {
      producer: run.workflowTemplateId,
      runId: run.id,
      deterministicFallbackUsed,
      confidence: deterministicFallbackUsed ? "low" : "normal",
      qaEvidenceMode: deterministicFallbackUsed || commandOnlyEvidenceUsed ? "command-evidence" : "model-review-with-command-evidence",
      codeQaStatus: {
        security: securityReport.success ? securityReport.data.status : "missing",
        quality: qualityReport.success ? qualityReport.data.status : "missing"
      }
    }
  });
}

async function readOptionalCodeQaJsonArtifact(
  run: RunRecord,
  workspace: WorkspaceManager,
  artifactPath: string
): Promise<unknown> {
  try {
    return JSON.parse(await workspace.readArtifact(run, artifactPath));
  } catch {
    return undefined;
  }
}

async function readCodeQaReportForVerification(
  run: RunRecord,
  workspace: WorkspaceManager,
  artifactPath: string,
  findings: string[]
): Promise<CodeQaReport | undefined> {
  try {
    return codeQaReportSchema.parse(JSON.parse(await workspace.readArtifact(run, artifactPath)));
  } catch (error) {
    findings.push(`${artifactPath} did not match the Code QA report contract: ${error instanceof Error ? error.message : String(error)}`);
    return undefined;
  }
}

async function readCodeQaHandoffsForVerification(
  run: RunRecord,
  workspace: WorkspaceManager,
  artifacts: string[],
  findings: string[]
): Promise<CodeQaRoleHandoff[]> {
  const handoffPaths = ["handoffs/security-reviewer.json", "handoffs/dependency-risk-reviewer.json", "handoffs/code-quality-reviewer.json"];
  const handoffs: CodeQaRoleHandoff[] = [];
  for (const artifactPath of handoffPaths) {
    if (!artifacts.includes(artifactPath)) {
      continue;
    }
    try {
      handoffs.push(codeQaRoleHandoffSchema.parse(JSON.parse(await workspace.readArtifact(run, artifactPath))));
    } catch (error) {
      findings.push(`${artifactPath} did not match the Code QA role handoff contract: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return handoffs;
}

function validateCodeQaEvidenceReferences(report: CodeQaReport | undefined, label: string, findings: string[]): void {
  if (!report) {
    return;
  }
  if (report.evidence.length === 0) {
    findings.push(`${label} report must include at least one evidence artifact.`);
  }
  const evidencePaths = new Set(report.evidence.map((item) => item.path));
  for (const finding of report.findings) {
    if (finding.evidenceArtifacts.length === 0) {
      findings.push(`${label} finding ${finding.id} must reference at least one evidence artifact.`);
    }
    for (const evidenceArtifact of finding.evidenceArtifacts) {
      if (!evidencePaths.has(evidenceArtifact)) {
        findings.push(`${label} finding ${finding.id} references missing evidence artifact ${evidenceArtifact}.`);
      }
    }
  }
}

function validateCodeQaPreflightEvidence(
  artifacts: string[],
  securityReport: CodeQaReport | undefined,
  qualityReport: CodeQaReport | undefined,
  findings: string[]
): void {
  const requiredPreflightArtifacts = ["source/source-manifest.json", "quality/preflight-summary.json", "quality/preflight-summary.md"];
  for (const artifact of requiredPreflightArtifacts) {
    if (!artifacts.includes(artifact)) {
      findings.push(`${artifact} was not produced for Code QA preflight.`);
    }
  }
  if (!codeQaReportReferencesEvidence(securityReport, "quality/preflight-summary.json")) {
    findings.push("security report must cite quality/preflight-summary.json before deeper source analysis.");
  }
  if (!codeQaReportReferencesEvidence(qualityReport, "quality/preflight-summary.json")) {
    findings.push("quality report must cite quality/preflight-summary.json before deeper source analysis.");
  }
}

function codeQaReportReferencesEvidence(report: CodeQaReport | undefined, artifactPath: string): boolean {
  return Boolean(report?.evidence.some((artifact) => artifact.path === artifactPath));
}

function validateCodeQaHandoffs(
  handoffs: CodeQaRoleHandoff[],
  securityReport: CodeQaReport | undefined,
  qualityReport: CodeQaReport | undefined,
  findings: string[]
): void {
  const expectedRoles: CodeQaRoleHandoff["targetRole"][] = ["security-reviewer", "dependency-risk-reviewer", "code-quality-reviewer"];
  const handoffByRole = new Map(handoffs.map((handoff) => [handoff.targetRole, handoff]));
  for (const role of expectedRoles) {
    if (!handoffByRole.has(role)) {
      findings.push(`Missing role handoff for ${role}.`);
    }
  }
  const securityEvidence = new Set((securityReport?.evidence ?? []).map((artifact) => artifact.path));
  const qualityEvidence = new Set((qualityReport?.evidence ?? []).map((artifact) => artifact.path));
  const securityFindingIds = new Set((securityReport?.findings ?? []).map((finding) => finding.id));
  const qualityFindingIds = new Set((qualityReport?.findings ?? []).map((finding) => finding.id));
  for (const handoff of handoffs) {
    const allowedEvidence = handoff.targetRole === "code-quality-reviewer"
      ? qualityEvidence
      : new Set([...securityEvidence, ...qualityEvidence]);
    const allowedFindingIds = handoff.targetRole === "code-quality-reviewer"
      ? qualityFindingIds
      : handoff.targetRole === "dependency-risk-reviewer"
        ? new Set([...securityFindingIds])
        : securityFindingIds;
    if (handoff.evidenceArtifacts.length === 0) {
      findings.push(`${handoff.targetRole} handoff must reference at least one evidence artifact.`);
    }
    for (const artifact of handoff.evidenceArtifacts) {
      if (!allowedEvidence.has(artifact)) {
        findings.push(`${handoff.targetRole} handoff references missing evidence artifact ${artifact}.`);
      }
    }
    for (const findingId of handoff.findingIds) {
      if (!allowedFindingIds.has(findingId)) {
        findings.push(`${handoff.targetRole} handoff references missing finding ${findingId}.`);
      }
    }
  }
}

function resolveCodeQaQualityGate(verifierConfig: Record<string, unknown>): CodeQaQualityGate {
  const qualityGate = isRecord(verifierConfig.qualityGate) ? verifierConfig.qualityGate : {};
  return {
    failOnSecuritySeverities: normalizeCodeQaSeverityList(qualityGate.failOnSecuritySeverities, ["critical"]),
    warnOnSecuritySeverities: normalizeCodeQaSeverityList(qualityGate.warnOnSecuritySeverities, ["high"]),
    failOnQualitySeverities: normalizeCodeQaSeverityList(qualityGate.failOnQualitySeverities, []),
    warnOnQualitySeverities: normalizeCodeQaSeverityList(qualityGate.warnOnQualitySeverities, ["high"]),
    blockRepoWrite: typeof qualityGate.blockRepoWrite === "boolean" ? qualityGate.blockRepoWrite : true,
    blockExternalWrite: typeof qualityGate.blockExternalWrite === "boolean" ? qualityGate.blockExternalWrite : false
  };
}

function normalizeCodeQaSeverityList(value: unknown, fallback: CodeQaFinding["severity"][]): CodeQaFinding["severity"][] {
  if (!Array.isArray(value)) {
    return fallback;
  }
  const allowed: CodeQaFinding["severity"][] = ["info", "low", "medium", "high", "critical"];
  const normalized = value.filter((item): item is CodeQaFinding["severity"] => allowed.includes(item as CodeQaFinding["severity"]));
  return Array.from(new Set(normalized));
}

function evaluateCodeQaQualityGate(
  securityReport: CodeQaReport | undefined,
  qualityReport: CodeQaReport | undefined,
  qualityGate: CodeQaQualityGate
): {
  status: "passed" | "warning" | "blocked";
  qualityGate: CodeQaQualityGate;
  blockingFindings: Array<{ scope: "security" | "quality"; findingId: string; severity: string; message: string }>;
  warningFindings: Array<{ scope: "security" | "quality"; findingId: string; severity: string; message: string }>;
  policyEffects: { blockRepoWrite: boolean; blockExternalWrite: boolean };
} {
  const blockingFindings = [
    ...findCodeQaGateMatches("security", securityReport?.findings ?? [], qualityGate.failOnSecuritySeverities),
    ...findCodeQaGateMatches("quality", qualityReport?.findings ?? [], qualityGate.failOnQualitySeverities)
  ];
  const warningFindings = [
    ...findCodeQaGateMatches("security", securityReport?.findings ?? [], qualityGate.warnOnSecuritySeverities),
    ...findCodeQaGateMatches("quality", qualityReport?.findings ?? [], qualityGate.warnOnQualitySeverities)
  ].filter((warning) => !blockingFindings.some((blocking) => blocking.scope === warning.scope && blocking.findingId === warning.findingId));
  return {
    status: blockingFindings.length > 0 ? "blocked" : warningFindings.length > 0 ? "warning" : "passed",
    qualityGate,
    blockingFindings,
    warningFindings,
    policyEffects: {
      blockRepoWrite: qualityGate.blockRepoWrite && blockingFindings.length > 0,
      blockExternalWrite: qualityGate.blockExternalWrite && blockingFindings.length > 0
    }
  };
}

function findCodeQaGateMatches(
  scope: "security" | "quality",
  findings: CodeQaFinding[],
  severities: CodeQaFinding["severity"][]
): Array<{ scope: "security" | "quality"; findingId: string; severity: string; message: string }> {
  const severitySet = new Set(severities);
  return findings
    .filter((finding) => severitySet.has(finding.severity))
    .map((finding) => ({
      scope,
      findingId: finding.id,
      severity: finding.severity,
      message: `${scope} finding ${finding.id} (${finding.severity}) violates the Code QA quality gate: ${finding.summary}`
    }));
}

function codeQaReportEvidence(reports: CodeQaReport[]): ReportSection["evidence"] {
  const evidenceByPath = new Map<string, ReportSection["evidence"][number]>();
  for (const report of reports) {
    for (const artifact of report.evidence) {
      if (evidenceByPath.has(artifact.path)) {
        continue;
      }
      evidenceByPath.set(artifact.path, {
        id: `evidence-${evidenceByPath.size + 1}`,
        label: artifact.description ?? artifact.path,
        artifactPath: artifact.path,
        note: [
          artifact.kind,
          artifact.exitCode !== undefined && artifact.exitCode !== null ? `exit ${artifact.exitCode}` : undefined,
          artifact.command && artifact.command.length > 0 ? artifact.command.join(" ") : undefined
        ].filter(Boolean).join(" | ") || undefined
      });
    }
  }
  return Array.from(evidenceByPath.values()).slice(0, 32);
}

function codeQaEvidenceGapFindings(
  reports: CodeQaReport[],
  evidenceIdsByPath: Map<string | undefined, string>
): ReportSection["findings"] {
  const evidenceByPath = new Map<string, CodeQaReport["evidence"][number]>();
  for (const report of reports) {
    for (const evidence of report.evidence) {
      evidenceByPath.set(evidence.path, evidence);
    }
  }

  const requiredChecks = [
    {
      id: "typecheck",
      path: "quality/evidence/typecheck.json",
      severity: "medium" as const,
      category: "type-safety" as const,
      title: "Typecheck evidence is missing or skipped.",
      recommendation: "Add or repair the project typecheck command, rerun Code QA, and keep the passing typecheck artifact attached to this section."
    },
    {
      id: "test",
      path: "quality/evidence/test.json",
      severity: "info" as const,
      category: "test-coverage" as const,
      title: "No customer-supplied automated test script was available.",
      recommendation: "If the team has product-specific automated tests, add a runnable test script so future Code QA runs can execute it; otherwise rely on the report's build, typecheck, static review, and agent-driven browser QA evidence.",
      productionBlocking: false
    },
    {
      id: "lint",
      path: "quality/evidence/lint.json",
      severity: "low" as const,
      category: "lint" as const,
      title: "Lint evidence is missing, skipped, or failed.",
      recommendation: "Add or repair lint evidence and rerun Code QA so code-quality conclusions are based on a passing lint signal."
    },
    {
      id: "dependency-audit",
      path: "security/evidence/dependency-audit.json",
      severity: "low" as const,
      category: "dependency" as const,
      title: "Dependency audit evidence is missing or skipped.",
      recommendation: "Configure the dependency audit step, rerun Code QA, and attach passing dependency risk evidence before relying on the architecture or security score.",
      productionBlocking: false
    }
  ];

  return requiredChecks.flatMap((check): ReportSection["findings"] => {
    const evidence = evidenceByPath.get(check.path);
    const detail = [
      evidence?.description,
      evidence?.exitCode !== undefined && evidence.exitCode !== null ? `Command exit code: ${evidence.exitCode}.` : undefined
    ].filter(Boolean).join(" ");
    const missingOrSkipped = !evidence
      || evidence.exitCode !== undefined && evidence.exitCode !== null && evidence.exitCode !== 0
      || /skipped|does not define|not available|missing|disabled|failed/i.test(detail);
    if (!missingOrSkipped) {
      return [];
    }
    return [{
      id: `${check.productionBlocking === false ? "command-evidence-gap" : "missing-command-evidence"}-${check.id}`,
      severity: check.severity,
      category: check.category,
      title: check.title,
      detail: detail || `${check.path} was not available in the Code QA evidence set.`,
      recommendation: check.recommendation,
      evidenceRefs: evidenceIdsByPath.get(check.path) ? [evidenceIdsByPath.get(check.path) as string] : []
    }];
  });
}

function codeQaReportSectionResult(
  reports: CodeQaReport[],
  findings: ReportSection["findings"],
  deterministicFallbackUsed: boolean
): ReportSection["result"] {
  if (reports.some((report) => report.status === "blocked")) {
    return "watch";
  }
  if (reports.some((report) => report.status === "failed") || findings.some((finding) => finding.severity === "critical" || finding.severity === "high" || finding.severity === "medium")) {
    return "fail";
  }
  if (deterministicFallbackUsed) {
    return "watch";
  }
  return "pass";
}

function codeQaReportSectionScore(reports: CodeQaReport[], findings: ReportSection["findings"], deterministicFallbackUsed: boolean): number {
  let score = reports.some((report) => report.status === "blocked")
    ? 50
    : reports.some((report) => report.status === "failed")
      ? 62
      : 82;
  for (const finding of findings) {
    switch (finding.severity) {
      case "critical":
        score -= 25;
        break;
      case "high":
        score -= 18;
        break;
      case "medium":
        score -= 10;
        break;
      case "low":
        score -= 5;
        break;
      case "info":
        score -= 1;
        break;
    }
  }
  if (deterministicFallbackUsed) {
    score -= 10;
  }
  return Math.max(25, Math.min(95, score));
}

function codeQaReportNextActions(reports: CodeQaReport[], deterministicFallbackUsed: boolean): string[] {
  const actions = new Set<string>();
  for (const report of reports) {
    for (const finding of report.findings) {
      actions.add(finding.recommendation);
    }
  }
  if (deterministicFallbackUsed) {
    actions.add("Run a model-backed Code QA follow-up to review deterministic command evidence in more depth.");
  }
  if (actions.size === 0 && reports.some((report) => report.status === "blocked")) {
    actions.add("Resolve blocked Code QA prerequisites and rerun the section.");
  }
  return Array.from(actions);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
