import fs from "node:fs/promises";
import path from "node:path";

import { HarnessDatabase } from "../db/database";
import { StageExecutionContext, StageExecutionResult, StageExecutor } from "../orchestrator/execution";
import { PolicyEngine } from "../policy";
import { renderReportSectionMarkdown, type ReportSection } from "../report-automation";
import { makeId } from "../shared/id";
import { nowIso } from "../shared/time";
import { EvaluationResult, JobRecord, ResearchSourceBundle, ResearchSourceKind, RunRecord } from "../shared/types";
import { LocalTaskExecutor, ToolRuntime } from "../task-runtime";
import { TraceStore } from "../trace";
import { TRACE_EVENT } from "../trace/types";
import { CommandVerifier } from "../verifiers";
import { WorkspaceManager } from "../workspace";
import { WorkflowRegistry } from "./index";
import { ResearchWorkflow } from "./research";
import { getRepairPolicyMaxAttempts } from "./task-helpers";

interface RepoMaterial {
  path: string;
  citation: string;
  excerpt: string;
}

interface WebMaterial {
  citation: string;
  title: string;
  excerpt: string;
}

interface SelectedResearchSourceSpec {
  sourceId: string;
  title: string;
  uri?: string;
  localPath?: string;
  attachmentId?: string;
  mimeType?: string;
  kind?: ResearchSourceKind;
}

interface ResearchPlanPayload {
  repoFindings: string[];
  candidateSources: string[];
  planSteps: string[];
  risks: string[];
}

interface ResearchEvidencePayload {
  evidenceItems: ResearchEvidenceItemPayload[];
  openQuestions: string[];
}

interface ResearchEvidenceItemPayload {
  id: string;
  citation: string;
  claim: string;
  claimType: "observation" | "constraint" | "risk" | "gap";
  sourceExcerpt: string;
  confidence: "high" | "medium" | "low";
  limitations: string[];
}

interface ResearchObservationPayload {
  id: string;
  text: string;
  evidenceIds: string[];
  citations: string[];
}

interface ResearchRecommendationPayload {
  id: string;
  text: string;
  observationIds: string[];
  citations: string[];
  speculative?: boolean;
}

interface ResearchWeaknessPayload {
  id: string;
  text: string;
  observationIds: string[];
  citations: string[];
}

interface ResearchMemoPayload {
  observations: ResearchObservationPayload[];
  recommendations: ResearchRecommendationPayload[];
  weakAssumptions: ResearchWeaknessPayload[];
  doNotTrustWithoutVerifying: ResearchWeaknessPayload[];
  citations: string[];
}

interface ResearchRepairPayload {
  evidenceItems: ResearchEvidenceItemPayload[];
  openQuestions: string[];
  observations: ResearchObservationPayload[];
  recommendations: ResearchRecommendationPayload[];
  weakAssumptions: ResearchWeaknessPayload[];
  doNotTrustWithoutVerifying: ResearchWeaknessPayload[];
  citations: string[];
  repairNotes?: string[];
}

const DEFAULT_RESEARCH_REPAIR_ATTEMPTS = 2;

export class ResearchStageExecutor implements StageExecutor {
  public constructor(
    private readonly database: HarnessDatabase,
    private readonly policy: PolicyEngine,
    private readonly workspace: WorkspaceManager,
    private readonly trace: TraceStore,
    private readonly verifier: CommandVerifier,
    private readonly workflows: WorkflowRegistry,
    private readonly researchWorkflow: ResearchWorkflow,
    private readonly taskExecutor: LocalTaskExecutor
  ) {}

  public async execute(_job: JobRecord, run: RunRecord, context: StageExecutionContext = {}): Promise<StageExecutionResult> {
    switch (run.currentStage) {
      case "intake":
        return {
          type: "transition",
          nextStage: "plan"
        };
      case "plan":
        return this.runPlanStage(run, context);
      case "prepare":
        return this.runPrepareStage(run, context);
      case "execute":
        return this.runExecuteStage(run, context);
      case "verify":
        return this.runVerifyStage(run, context);
      case "repair":
        return this.runRepairStage(run, context);
      case "review":
        return this.runReviewStage(run, context);
      case "finalize":
        return this.runFinalizeStage(run);
      default:
        return {
          type: "fail-run",
          reason: `Unsupported research stage: ${run.currentStage}`
        };
    }
  }

  private async runPlanStage(run: RunRecord, context: StageExecutionContext = {}): Promise<StageExecutionResult> {
    const template = await this.workflows.get(run.workflowTemplateId);
    const task = this.researchWorkflow.createPlannerTask(run, template);

    await this.taskExecutor.execute(run, task, async ({ run: currentRun, tools, model }) => {
      const repoFiles = await tools.listRepoFiles({
        limit: 24
      });
      const materials = await collectRepoMaterials(tools, [
        "README.md",
        "docs/architecture/overview.md",
        "docs/architecture/runtime.md",
        "src/orchestrator/service.ts",
        "src/task-runtime/index.ts",
        "workflows/research-memo.workflow.json"
      ]);

      const planPayload = await model.generateJson<ResearchPlanPayload>({
        promptKind: "research-plan",
        promptProfile: "force",
        systemPrompt: [
          "You are a research planning worker inside Aegis.",
          "Return strict JSON with keys: repoFindings, candidateSources, planSteps, risks.",
          "Each field must be an array of concise strings.",
          "Ground every finding in the provided source materials only."
        ].join(" "),
        responseRules: [
          "Use an outside view and identify where the source evidence may be too weak for confident conclusions.",
          "Do not soften criticism of weak assumptions.",
          "Keep candidate sources tied to concrete provided source citations."
        ],
        userPrompt: [
          `Goal:\n${currentRun.goal}`,
          "",
          `Worker Provider: ${currentRun.workerProvider}`,
          "",
          "Repo File Sample:",
          repoFiles.slice(0, 12).map((file) => `- ${file}`).join("\n"),
          "",
          "Source Materials:",
          formatRepoMaterials(materials)
        ].join("\n"),
        fallback: async () => buildDeterministicPlan(currentRun.goal, repoFiles, materials)
      });
      planPayload.candidateSources = normalizeModelSourceEntries(planPayload.candidateSources);
      planPayload.repoFindings = dedupeStrings(stringsFromUnknown(planPayload.repoFindings));
      planPayload.planSteps = dedupeStrings(stringsFromUnknown(planPayload.planSteps));
      planPayload.risks = dedupeStrings(stringsFromUnknown(planPayload.risks));

      const plan = [
        "# Research Plan",
        "",
        `Goal: ${currentRun.goal}`,
        "",
        "## Source Findings",
        ...planPayload.repoFindings.map((finding) => `- ${finding}`),
        "",
        "## Candidate Sources",
        ...planPayload.candidateSources.map((source) => `- ${source}`),
        "",
        "## Approach",
        ...planPayload.planSteps.map((step, index) => `${index + 1}. ${step}`),
        "",
        "## Risks",
        ...planPayload.risks.map((risk) => `- ${risk}`)
      ].join("\n");

      await tools.writeWorkspaceArtifact("plan.md", `${plan}\n`);
      await tools.writeWorkspaceArtifact(
        "tasks/research-plan.json",
        `${JSON.stringify(
          {
            goal: currentRun.goal,
            repoPath: currentRun.repoPath,
            workerProvider: currentRun.workerProvider,
            workerModel: currentRun.workerModel ?? null,
            repoFindings: planPayload.repoFindings,
            candidateSources: planPayload.candidateSources,
            planSteps: planPayload.planSteps,
            risks: planPayload.risks
          },
          null,
          2
        )}\n`
      );

      return {
        status: "completed",
        artifacts: ["plan.md", "tasks/research-plan.json"],
        summary:
          currentRun.workerProvider === "ollama"
            ? "Research planner used Ollama-backed analysis to build a source-grounded plan."
            : "Research planner built a deterministic source-grounded plan.",
        metadata: {
          sources: planPayload.candidateSources
        }
      };
    }, context);

    return {
      type: "transition",
      nextStage: "prepare"
    };
  }

  private async runPrepareStage(run: RunRecord, context: StageExecutionContext = {}): Promise<StageExecutionResult> {
    const artifactPath = "tasks/prepare.json";
    const content = {
      workflowTemplateId: run.workflowTemplateId,
      workerProvider: run.workerProvider,
      workerModel: run.workerModel ?? null,
      repoPath: run.repoPath,
      requestExternalWrite: run.requestExternalWrite,
      verificationMode: "deterministic-research-review"
    };

    await this.workspace.writeArtifact(run, artifactPath, `${JSON.stringify(content, null, 2)}\n`);
    this.trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: artifactPath });

    return {
      type: "transition",
      nextStage: "execute"
    };
  }

  private async runExecuteStage(run: RunRecord, context: StageExecutionContext = {}): Promise<StageExecutionResult> {
    const template = await this.workflows.get(run.workflowTemplateId);
    const researcherTask = this.researchWorkflow.createResearcherTask(run, template);

    await this.taskExecutor.execute(run, researcherTask, async ({ run: currentRun, tools, model }) => {
      const plan = await tools.readWorkspaceArtifact("plan.md");
      const planJson = JSON.parse(await tools.readWorkspaceArtifact("tasks/research-plan.json")) as {
        candidateSources?: string[];
      };
      const selectedSources = extractSelectedResearchSources(currentRun.goal);
      const candidatePaths = normalizeCandidateSources(planJson.candidateSources ?? []);
      const materials = selectedSources.length > 0
        ? await collectSelectedResearchMaterials(tools, currentRun, this.workspace, selectedSources)
        : await collectRepoMaterials(
          tools,
          candidatePaths.length > 0
            ? candidatePaths
            : ["README.md", "docs/architecture/overview.md", "docs/architecture/runtime.md", "src/task-runtime/index.ts"]
        );
      const webMaterials = selectedSources.length > 0 ? [] : await collectWebMaterials(tools, currentRun.goal);

      const evidencePayload = await model.generateJson<ResearchEvidencePayload>({
        promptKind: "research-evidence",
        promptProfile: "force",
        systemPrompt: [
          "You are a source-grounded research worker.",
          "Return strict JSON with keys: evidenceItems and openQuestions.",
          "evidenceItems must be an array of objects with keys: id, citation, claim, claimType, sourceExcerpt, confidence, limitations.",
          "Use only citations that appear in the provided materials, plus goal://user-request and repo://plan.md."
        ].join(" "),
        responseRules: [
          "Every claim must be grounded in the supplied sources.",
          "For PDF and document sources, prefer the page-specific or section-specific citation that appears closest to the quoted evidence.",
          "State limitations explicitly when the evidence is thin.",
          "Do not speculate about capabilities not present in the supplied materials."
        ],
        userPrompt: [
          `Goal:\n${currentRun.goal}`,
          "",
          "Research Plan:",
          plan,
          "",
          "Source Materials:",
          formatRepoMaterials(materials),
          "",
          "Web Materials:",
          formatWebMaterials(webMaterials)
        ].join("\n"),
        fallback: async () => buildDeterministicEvidence(currentRun.goal, materials, webMaterials)
      });
      evidencePayload.evidenceItems = normalizeEvidenceItems(evidencePayload.evidenceItems);
      evidencePayload.openQuestions = dedupeStrings(stringsFromUnknown(evidencePayload.openQuestions));

      const evidenceLines = [
        "# Evidence Log",
        "",
        "## Evidence Items",
        ...evidencePayload.evidenceItems.flatMap((item) => [
          `- ${item.id}: ${item.claim}`,
          `  Citation: ${item.citation}`,
          `  Type: ${item.claimType}`,
          `  Confidence: ${item.confidence}`,
          `  Source Excerpt: ${item.sourceExcerpt}`,
          ...(item.limitations.map((limitation) => `  Limitation: ${limitation}`))
        ]),
        "",
        "## Notes",
        ...evidencePayload.openQuestions.map((question) => `- ${question}`)
      ].join("\n");

      await tools.writeWorkspaceArtifact("research/evidence-log.md", `${evidenceLines}\n`);
      await tools.writeWorkspaceArtifact("research/evidence-log.json", `${JSON.stringify(evidencePayload, null, 2)}\n`);
      return {
        status: "completed",
        artifacts: ["research/evidence-log.md", "research/evidence-log.json"],
        summary:
          currentRun.workerProvider === "ollama"
            ? "Researcher extracted evidence from source materials using Ollama."
            : "Researcher compiled deterministic evidence from source materials.",
        metadata: {
          sources: evidencePayload.evidenceItems.map((item) => item.citation),
          evidenceItemCount: evidencePayload.evidenceItems.length,
          externalCitationCount: evidencePayload.evidenceItems.filter((item) => /^https?:\/\//.test(item.citation)).length,
          promptProfile: "force"
        }
      };
    }, context);

    const synthesizerTask = this.researchWorkflow.createSynthesizerTask(run, template);
    await this.taskExecutor.execute(run, synthesizerTask, async ({ run: currentRun, tools, model }) => {
      const evidence = await tools.readWorkspaceArtifact("research/evidence-log.md");
      const evidenceJson = JSON.parse(await tools.readWorkspaceArtifact("research/evidence-log.json")) as ResearchEvidencePayload;
      const memoPayload = await model.generateJson<ResearchMemoPayload>({
        promptKind: "research-synthesis",
        promptProfile: "force",
        systemPrompt: [
          "You are a synthesis worker producing a concise implementation memo.",
          "Return strict JSON with keys: observations, recommendations, weakAssumptions, doNotTrustWithoutVerifying, citations.",
          "observations must be an array of objects with keys: id, text, evidenceIds, citations.",
          "recommendations must be an array of objects with keys: id, text, observationIds, citations, speculative.",
          "weakAssumptions and doNotTrustWithoutVerifying must be arrays of objects with keys: id, text, observationIds, citations.",
          "Make observations concrete and implementation-oriented, not generic restatements of headings."
        ].join(" "),
        responseRules: [
          "Every recommendation must reference one or more observations by id.",
          "Every observation must reference one or more evidence items by id.",
          "Preserve page-specific PDF citations from the evidence log when they are available.",
          "Do not turn source-access or extraction failures into recommendations; use weakAssumptions or doNotTrustWithoutVerifying for source gaps.",
          "If a recommendation would be speculative, mark speculative=true and expect it to fail verification."
        ],
        userPrompt: [
          `Goal:\n${currentRun.goal}`,
          "",
          "Evidence Log:",
          evidence,
          "",
          "Evidence JSON:",
          JSON.stringify(evidenceJson, null, 2)
        ].join("\n"),
        fallback: async () => buildDeterministicMemo(currentRun.goal, evidenceJson)
      });
      memoPayload.observations = normalizeObservations(memoPayload.observations, evidenceJson.evidenceItems);
      memoPayload.recommendations = normalizeRecommendations(memoPayload.recommendations, memoPayload.observations);
      memoPayload.weakAssumptions = normalizeWeaknesses(memoPayload.weakAssumptions, memoPayload.observations);
      memoPayload.doNotTrustWithoutVerifying = normalizeWeaknesses(
        memoPayload.doNotTrustWithoutVerifying,
        memoPayload.observations
      );
      sanitizeUserFacingMemoPayload(memoPayload);

      const citations = Array.from(new Set(memoPayload.citations));
      const memo = renderResearchMemo(currentRun.goal, memoPayload, citations);

      await tools.writeWorkspaceArtifact("research/memo.md", `${memo}\n`);
      await tools.writeWorkspaceArtifact("research/memo.json", `${JSON.stringify(memoPayload, null, 2)}\n`);
      return {
        status: "completed",
        artifacts: ["research/memo.md", "research/memo.json"],
        summary:
          currentRun.workerProvider === "ollama"
            ? "Synthesizer produced an Ollama-backed memo with explicit weaknesses and verification warnings."
            : "Synthesizer produced a deterministic research memo with explicit weaknesses and verification warnings.",
        metadata: {
          citations,
          promptProfile: "force"
        }
      };
    }, context);

    return {
      type: "transition",
      nextStage: "verify"
    };
  }

  private async runVerifyStage(run: RunRecord, context: StageExecutionContext = {}): Promise<StageExecutionResult> {
    const template = await this.workflows.get(run.workflowTemplateId);
    const maxRepairAttempts = getRepairPolicyMaxAttempts(template, DEFAULT_RESEARCH_REPAIR_ATTEMPTS);
    const task = this.researchWorkflow.createCitationVerifierTask(run, template);
    const result = await this.taskExecutor.execute(run, task, async ({ run: currentRun, tools }) => {
      const memo = await tools.readWorkspaceArtifact("research/memo.md");
      const evidenceJson = JSON.parse(await tools.readWorkspaceArtifact("research/evidence-log.json")) as ResearchEvidencePayload;
      const memoJson = JSON.parse(await tools.readWorkspaceArtifact("research/memo.json")) as ResearchMemoPayload;

      const evidenceCitations = Array.from(new Set(evidenceJson.evidenceItems.map((item) => item.citation)));
      const evidenceCitationTokens = citationTokenSet(evidenceCitations);
      const memoCitations = Array.from(new Set(memoJson.citations));
      const evidenceIds = new Set(evidenceJson.evidenceItems.map((item) => item.id));
      const observationIds = new Set(memoJson.observations.map((item) => item.id));
      const unsupportedObservations = memoJson.observations.filter(
        (observation) =>
          observation.evidenceIds.length === 0 ||
          observation.evidenceIds.some((evidenceId) => !evidenceIds.has(evidenceId)) ||
          !allCitationsCovered(observation.citations, evidenceCitationTokens)
      );
      const unsupportedRecommendations = memoJson.recommendations.filter(
        (recommendation) =>
          recommendation.observationIds.length === 0 ||
          recommendation.observationIds.some((observationId) => !observationIds.has(observationId)) ||
          !allCitationsCovered(recommendation.citations, evidenceCitationTokens)
      );
      const ungroundedRecommendationTerms = memoJson.recommendations.flatMap((recommendation) => {
        const terms = findUngroundedTerms(recommendation.text, [
          currentRun.goal,
          ...recommendation.observationIds
            .map((observationId) => memoJson.observations.find((observation) => observation.id === observationId)?.text ?? ""),
          ...recommendation.observationIds.flatMap((observationId) => {
            const observation = memoJson.observations.find((candidate) => candidate.id === observationId);
            return (observation?.evidenceIds ?? []).map(
              (evidenceId) => evidenceJson.evidenceItems.find((item) => item.id === evidenceId)?.claim ?? ""
            );
          })
        ]);
        return terms.length > 8 ? terms.map((term) => `${recommendation.id}:${term}`) : [];
      });
      const weakAssumptionGaps = memoJson.weakAssumptions.filter(
        (item) =>
          item.observationIds.length === 0 ||
          item.observationIds.some((observationId) => !observationIds.has(observationId)) ||
          !allCitationsCovered(item.citations, evidenceCitationTokens)
      );
      const verificationWarningGaps = memoJson.doNotTrustWithoutVerifying.filter(
        (item) =>
          item.observationIds.length === 0 ||
          item.observationIds.some((observationId) => !observationIds.has(observationId)) ||
          !allCitationsCovered(item.citations, evidenceCitationTokens)
      );
      const genericObservations = currentRun.workerProvider === "ollama" ? memoJson.observations.filter((item) => isGenericFinding(item.text)) : [];
      const criticalSourceFindings = researchCriticalSourceFindings(currentRun.goal, evidenceJson);

      const checks = [
        {
          name: "critical-source-retrieved",
          passed: criticalSourceFindings.length === 0,
          detail:
            criticalSourceFindings.length === 0
              ? "Critical user-requested source material was retrieved or no critical source requirement was detected."
              : criticalSourceFindings.join(" ")
        },
        {
          name: "memo-has-citations-section",
          passed: memo.includes("## Citations"),
          detail: "Memo must include a citations section."
        },
        {
          name: "evidence-has-three-sources",
          passed: evidenceJson.evidenceItems.length >= 3,
          detail: `Expected at least three evidence items, found ${evidenceJson.evidenceItems.length}.`
        },
        {
          name: "memo-citations-covered-by-evidence",
          passed: allCitationsCovered(memoCitations, evidenceCitationTokens),
          detail: "All memo citations must appear in the evidence log."
        },
        {
          name: "observations-map-to-evidence",
          passed: unsupportedObservations.length === 0,
          detail: "Every observation must reference valid evidence ids and citations."
        },
        {
          name: "recommendations-map-to-observations",
          passed: unsupportedRecommendations.length === 0,
          detail: "Recommendations must reference supported observations and evidence citations."
        },
        {
          name: "memo-has-recommendations",
          passed: memoJson.recommendations.length >= 2,
          detail: "Memo should include at least two concrete recommendations."
        },
        {
          name: "memo-has-weak-assumptions",
          passed: memoJson.weakAssumptions.length >= 1 && weakAssumptionGaps.length === 0,
          detail: "Memo must expose weak assumptions and link them back to grounded observations."
        },
        {
          name: "memo-has-verification-warnings",
          passed: memoJson.doNotTrustWithoutVerifying.length >= 1 && verificationWarningGaps.length === 0,
          detail: "Memo must identify what not to trust without independent verification."
        },
        {
          name: "recommendations-avoid-ungrounded-terms",
          passed: ungroundedRecommendationTerms.length === 0,
          detail:
            ungroundedRecommendationTerms.length === 0
              ? "Recommendations should not introduce materially new terms that are absent from linked observations and evidence."
              : `Recommendations introduced materially new terms that were absent from linked observations and evidence: ${ungroundedRecommendationTerms.join(", ")}.`
        },
        {
          name: "memo-findings-not-generic",
          passed: genericObservations.length === 0,
          detail: "Ollama-backed observations should not collapse into headings or import statements."
        }
      ];

      const findings = checks.filter((check) => !check.passed).map((check) => `${check.name}: ${check.detail}`);
      const citationReview = [
        "# Citation Review",
        "",
        "## Checked References",
        ...memoCitations.map((citation) => `- ${citation}`),
        "",
        "## Outcome",
        checks.every((check) => check.passed) ? "pass" : "fail",
        "",
        "## Findings",
        ...(findings.length > 0 ? findings.map((finding) => `- ${finding}`) : ["- All memo citations and findings passed checks."])
      ].join("\n");

      await tools.writeWorkspaceArtifact("reviews/citation-review.md", `${citationReview}\n`);
      await tools.writeWorkspaceArtifact(
        "evals/research-verification.json",
        `${JSON.stringify(
          {
            checks,
            evidenceCitations,
            memoCitations,
            observations: memoJson.observations,
            recommendations: memoJson.recommendations,
            weakAssumptions: memoJson.weakAssumptions,
            doNotTrustWithoutVerifying: memoJson.doNotTrustWithoutVerifying
          },
          null,
          2
        )}\n`
      );
      await tools.writeWorkspaceArtifact(
        "evals/research-grounding.json",
        `${JSON.stringify(
          {
            unsupportedObservations: unsupportedObservations.map((item) => item.id),
            unsupportedRecommendations: unsupportedRecommendations.map((item) => item.id),
            weakAssumptionGaps: weakAssumptionGaps.map((item) => item.id),
            verificationWarningGaps: verificationWarningGaps.map((item) => item.id),
            ungroundedRecommendationTerms
          },
          null,
          2
        )}\n`
      );

      return {
        status: checks.every((check) => check.passed) ? "completed" : "failed",
        artifacts: ["reviews/citation-review.md", "evals/research-verification.json", "evals/research-grounding.json"],
        summary:
          checks.every((check) => check.passed)
            ? "Citation coverage, grounding, and weakness-disclosure checks passed."
            : "Citation coverage, grounding, or weakness-disclosure checks failed.",
        findings,
        metadata: {
          checks,
          evidenceCitationCount: evidenceCitations.length,
          memoCitationCount: memoCitations.length,
          promptProfile: "critic"
        }
      };
    }, context);

    const evaluation = {
      id: makeId("eval"),
      runId: run.id,
      taskId: task.id,
      evaluatorType: "deterministic-research-review",
      status: result.status === "completed" ? "passed" : "failed",
      findings: result.findings ?? [],
      artifacts: result.artifacts,
      timestamp: nowIso()
    } satisfies EvaluationResult;

    this.database.createEvaluation(evaluation);
    this.trace.record(
      run.id,
      result.status === "completed" ? TRACE_EVENT.verifierPassed : TRACE_EVENT.verifierFailed,
      "verifier",
      {
        evaluatorType: evaluation.evaluatorType,
        findings: evaluation.findings
      },
      task.id
    );

    if (result.status === "completed") {
      return {
        type: "transition",
        nextStage: "review"
      };
    }

    if (run.repairCount < maxRepairAttempts) {
      run.repairCount += 1;
      run.updatedAt = nowIso();
      this.database.updateRun(run);
      this.trace.record(run.id, TRACE_EVENT.jobRequeued, "stage-worker", {
        stage: "repair",
        reason: "research-verification-failed",
        repairAttempt: run.repairCount,
        findings: evaluation.findings
      });
      return {
        type: "transition",
        nextStage: "repair",
        payload: {
          trigger: "research-verification-failed",
          repairAttempt: run.repairCount,
          findings: evaluation.findings
        }
      };
    }

    return {
      type: "fail-run",
      reason: evaluation.findings.some((finding) => finding.includes("critical-source-retrieved"))
        ? "The requested transcript or captions could not be retrieved, so I stopped instead of summarizing secondary sources as if they satisfied the request."
        : "research-verification-failed-after-repair",
      payload: {
        repairCount: run.repairCount,
        findings: evaluation.findings
      }
    };
  }

  private async runRepairStage(run: RunRecord, context: StageExecutionContext = {}): Promise<StageExecutionResult> {
    const template = await this.workflows.get(run.workflowTemplateId);
    const maxRepairAttempts = getRepairPolicyMaxAttempts(template, DEFAULT_RESEARCH_REPAIR_ATTEMPTS);
    const task = this.researchWorkflow.createRepairTask(run, template);

    await this.taskExecutor.execute(run, task, async ({ run: currentRun, tools, model }) => {
      const latestEvaluation = this.database.listEvaluations(currentRun.id).slice(-1)[0];
      const evidenceJson = JSON.parse(await tools.readWorkspaceArtifact("research/evidence-log.json")) as ResearchEvidencePayload;
      const memoJson = JSON.parse(await tools.readWorkspaceArtifact("research/memo.json")) as ResearchMemoPayload;
      const verificationJson = await tools.readWorkspaceArtifact("evals/research-verification.json");
      const groundingJson = await tools.readWorkspaceArtifact("evals/research-grounding.json");
      const fallbackEvidence = buildDeterministicEvidence(currentRun.goal, [], []);
      const fallbackMemo = buildDeterministicMemo(currentRun.goal, fallbackEvidence);

      await tools.writeWorkspaceArtifact(
        `repairs/pre-repair-memo-${currentRun.repairCount}.json`,
        `${JSON.stringify(memoJson, null, 2)}\n`
      );
      await tools.writeWorkspaceArtifact(
        `repairs/pre-repair-evidence-${currentRun.repairCount}.json`,
        `${JSON.stringify(evidenceJson, null, 2)}\n`
      );

      const repairPayload = await model.generateJson<ResearchRepairPayload>({
        promptKind: "research-repair",
        promptProfile: "critic",
        systemPrompt: [
          "You are repairing a research memo that failed deterministic verifier checks.",
          "Return strict JSON with keys: evidenceItems, openQuestions, observations, recommendations, weakAssumptions, doNotTrustWithoutVerifying, citations, repairNotes.",
          "Do not invent citations outside the existing evidence citations plus goal://user-request and repo://plan.md.",
          "Preserve web citations as markdown links or raw URLs, and preserve uploaded-file citations by file name.",
          "Every observation must reference valid evidenceIds and citations.",
          "Every recommendation, weak assumption, and verification warning must reference valid observationIds and citations."
        ].join(" "),
        responseRules: [
          "Fix the verifier findings directly.",
          "Remove unsupported or speculative recommendations instead of keeping weak material.",
          "If evidence is too thin, add explicit goal, plan, source-state, or repository-state evidence with honest limitations.",
          "Return only corrected JSON; no markdown."
        ],
        userPrompt: [
          `Goal:\n${currentRun.goal}`,
          "",
          `Repair Attempt: ${currentRun.repairCount} of ${maxRepairAttempts}`,
          "",
          "Verifier Findings:",
          ...(latestEvaluation?.findings ?? ["No persisted findings were available."]).map((finding) => `- ${finding}`),
          "",
          "Current Evidence JSON:",
          JSON.stringify(evidenceJson, null, 2),
          "",
          "Current Memo JSON:",
          JSON.stringify(memoJson, null, 2),
          "",
          "Verifier Report:",
          verificationJson,
          "",
          "Grounding Report:",
          groundingJson
        ].join("\n"),
        fallback: () => ({
          evidenceItems: fallbackEvidence.evidenceItems,
          openQuestions: fallbackEvidence.openQuestions,
          observations: fallbackMemo.observations,
          recommendations: fallbackMemo.recommendations,
          weakAssumptions: fallbackMemo.weakAssumptions,
          doNotTrustWithoutVerifying: fallbackMemo.doNotTrustWithoutVerifying,
          citations: fallbackMemo.citations,
          repairNotes: ["Deterministic fallback repair used verifier-safe evidence and memo structure."]
        })
      });

      const repairedEvidence: ResearchEvidencePayload = {
        evidenceItems: normalizeEvidenceItems(repairPayload.evidenceItems),
        openQuestions: dedupeStrings(stringsFromUnknown(repairPayload.openQuestions))
      };
      const repairedMemo: ResearchMemoPayload = {
        observations: normalizeObservations(repairPayload.observations, repairedEvidence.evidenceItems),
        recommendations: normalizeRecommendations(repairPayload.recommendations, normalizeObservations(repairPayload.observations, repairedEvidence.evidenceItems)),
        weakAssumptions: [],
        doNotTrustWithoutVerifying: [],
        citations: []
      };
      repairedMemo.weakAssumptions = normalizeWeaknesses(repairPayload.weakAssumptions, repairedMemo.observations);
      repairedMemo.doNotTrustWithoutVerifying = normalizeWeaknesses(
        repairPayload.doNotTrustWithoutVerifying,
        repairedMemo.observations
      );
      repairedMemo.citations = normalizeCitations(repairPayload.citations);
      sanitizeUserFacingMemoPayload(repairedMemo);
      const citations = Array.from(new Set(repairedMemo.citations));

      const evidenceLines = renderEvidenceLog(repairedEvidence);
      const memo = renderResearchMemo(currentRun.goal, repairedMemo, citations);
      await tools.writeWorkspaceArtifact("research/evidence-log.md", `${evidenceLines}\n`);
      await tools.writeWorkspaceArtifact("research/evidence-log.json", `${JSON.stringify(repairedEvidence, null, 2)}\n`);
      await tools.writeWorkspaceArtifact("research/memo.md", `${memo}\n`);
      await tools.writeWorkspaceArtifact("research/memo.json", `${JSON.stringify(repairedMemo, null, 2)}\n`);
      await tools.writeWorkspaceArtifact(
        `repairs/research-repair-${currentRun.repairCount}.json`,
        `${JSON.stringify(
          {
            repairAttempt: currentRun.repairCount,
            findings: latestEvaluation?.findings ?? [],
            repairNotes: stringsFromUnknown(repairPayload.repairNotes),
            evidenceItemCount: repairedEvidence.evidenceItems.length,
            observationCount: repairedMemo.observations.length,
            recommendationCount: repairedMemo.recommendations.length
          },
          null,
          2
        )}\n`
      );

      return {
        status: "completed",
        artifacts: [
          "research/evidence-log.md",
          "research/evidence-log.json",
          "research/memo.md",
          "research/memo.json",
          `repairs/research-repair-${currentRun.repairCount}.json`
        ],
        summary: `Research repair attempt ${currentRun.repairCount} rewrote evidence and memo artifacts from verifier findings.`,
        findings: latestEvaluation?.findings ?? [],
        metadata: {
          repairAttempt: currentRun.repairCount,
          repairNotes: stringsFromUnknown(repairPayload.repairNotes)
        }
      };
    }, context);

    return {
      type: "transition",
      nextStage: "verify",
      payload: {
        trigger: "research-repair-complete",
        repairAttempt: run.repairCount
      }
    };
  }

  private async runReviewStage(run: RunRecord, context: StageExecutionContext = {}): Promise<StageExecutionResult> {
    const template = await this.workflows.get(run.workflowTemplateId);
    const task = this.researchWorkflow.createReviewerTask(run, template);

    await this.taskExecutor.execute(run, task, async ({ run: currentRun, tools }) => {
      const artifacts = await tools.listWorkspaceArtifacts();
      const memoJson = JSON.parse(await tools.readWorkspaceArtifact("research/memo.json")) as ResearchMemoPayload;
      const citations = Array.from(new Set(memoJson.citations));

      if (currentRun.requestExternalWrite) {
        tools.requestExternalWriteIntent("memo-package", "Research memo is ready for external delivery.");
      }

      const review = [
        "# Research Review",
        "",
        `Verifier status: ${this.database.listEvaluations(currentRun.id).slice(-1)[0]?.status ?? "unknown"}`,
        "",
        `Worker: ${currentRun.workerProvider}${currentRun.workerModel ? ` (${currentRun.workerModel})` : ""}`,
        "",
        "## Citations",
        ...citations.map((citation) => `- ${citation}`),
        "",
        "## Artifacts",
        ...artifacts.map((artifact) => `- ${artifact}`),
        "",
        "## Recommendation",
        currentRun.requestExternalWrite
          ? "- The memo package is ready, but any external delivery must wait for approval."
          : "- The memo package is ready for local review."
      ].join("\n");

      await tools.writeWorkspaceArtifact("reviews/review.md", `${review}\n`);
      return {
        status: "completed",
        artifacts: ["reviews/review.md"],
        summary: "Reviewer summarized citations, artifacts, and delivery posture.",
        metadata: {
          citations
        }
      };
    }, context);

    if (!run.requestExternalWrite) {
      return {
        type: "transition",
        nextStage: "finalize"
      };
    }

    const existingApproval = this.database.listApprovals(run.id).find((approval) => approval.status === "pending");

    if (existingApproval) {
      return {
        type: "blocked",
        runStatus: "waiting_for_approval",
        reason: "approval-pending",
        payload: {
          approvalId: existingApproval.id
        }
      };
    }

    const decision = this.policy.evaluate("external-write");
    this.trace.record(run.id, TRACE_EVENT.policyEvaluated, "policy", this.policy.toAuditPayload(decision, {
      target: "memo-package",
      summary: "external delivery of research memo package",
      workflowTemplateId: run.workflowTemplateId
    }));

    if (!decision.allowed) {
      this.trace.record(run.id, TRACE_EVENT.policyDenied, "policy", this.policy.toAuditPayload(decision, {
        target: "memo-package",
        workflowTemplateId: run.workflowTemplateId
      }));
      return {
        type: "fail-run",
        reason: decision.reason
      };
    }

    const approval = this.policy.createApprovalCheckpoint({
      run,
      decision,
      evidence: {
        evidenceKind: "external-write-artifact",
        evidenceVersion: "1.0",
        requestedArtifact: "final/summary.md",
        scope: "external delivery of research memo package"
      }
    });

    this.database.createApproval(approval);
    this.trace.record(run.id, TRACE_EVENT.approvalRequested, "policy", {
      approvalId: approval.id,
      actionType: approval.actionType,
      actionClass: approval.actionClass,
      riskLevel: approval.riskLevel,
      policy: this.policy.toAuditPayload(decision)
    });

    return {
      type: "blocked",
      runStatus: "waiting_for_approval",
      reason: "approval-requested",
      payload: {
        approvalId: approval.id
      }
    };
  }

  private async runFinalizeStage(run: RunRecord): Promise<StageExecutionResult> {
    const artifacts = await this.workspace.listArtifacts(run);
    const latestEvaluation = this.database.listEvaluations(run.id).slice(-1)[0];
    const summary = this.researchWorkflow.buildFinalSummary(run, artifacts, latestEvaluation?.findings ?? []);
    await this.workspace.writeArtifact(run, this.researchWorkflow.finalSummaryPath(), `${summary}\n`);
    this.trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "final/summary.md" });
    const reportSection = await buildResearchReportSection(run, this.workspace, summary, artifacts);
    await this.workspace.writeArtifact(run, "final/report-section.json", `${JSON.stringify(reportSection, null, 2)}\n`);
    await this.workspace.writeArtifact(run, "final/report-section.md", renderReportSectionMarkdown(reportSection));
    this.trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "final/report-section.json" });
    this.trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", { path: "final/report-section.md" });

    return {
      type: "complete-run",
      payload: {
        artifactCount: artifacts.length + 3
      }
    };
  }
}

async function collectRepoMaterials(
  tools: {
    readRepoText(relativePath: string): Promise<string>;
  },
  candidates: string[]
): Promise<RepoMaterial[]> {
  const materials: RepoMaterial[] = [];

  for (const candidate of candidates) {
    try {
      const content = await tools.readRepoText(candidate);
      materials.push({
        path: candidate,
        citation: `repo://${candidate}`,
        excerpt: extractRepoExcerpt(content)
      });
    } catch {
      continue;
    }
  }

  return materials;
}

async function collectSelectedResearchMaterials(
  tools: Pick<ToolRuntime, "ingestResearchSource">,
  run: RunRecord,
  workspace: WorkspaceManager,
  sources: SelectedResearchSourceSpec[]
): Promise<RepoMaterial[]> {
  const materials: RepoMaterial[] = [];

  for (const source of sources) {
    try {
      const workspacePath = source.localPath
        ? await copySelectedSourceFileToWorkspace(run, workspace, source)
        : undefined;
      const result = await tools.ingestResearchSource({
        sourceId: source.sourceId,
        kind: source.kind,
        title: source.title,
        uri: source.uri,
        path: workspacePath,
        mimeType: source.mimeType,
        outputPath: `research/sources/${source.sourceId}.bundle.json`,
        metadata: {
          selectedResearchSource: true,
          attachmentId: source.attachmentId,
          originalLocalPath: source.localPath
        }
      });
      materials.push(researchMaterialFromBundle(result.bundle, source));
    } catch {
      continue;
    }
  }

  return materials;
}

async function copySelectedSourceFileToWorkspace(
  run: RunRecord,
  workspace: WorkspaceManager,
  source: SelectedResearchSourceSpec
): Promise<string> {
  if (!source.localPath) {
    throw new Error("Selected file source is missing a local path.");
  }
  const rootDir = path.dirname(path.dirname(path.resolve(run.workspacePath)));
  const sourcePath = path.resolve(rootDir, source.localPath);
  const relative = path.relative(rootDir, sourcePath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Selected file path escapes harness storage: ${source.localPath}`);
  }
  const bytes = await fs.readFile(sourcePath);
  const filename = safeResearchWorkspaceFilename(source.title || path.basename(source.localPath));
  const artifactPath = path.posix.join("research", "uploads", `${source.sourceId}-${filename}`);
  await workspace.writeBinaryArtifact(run, artifactPath, bytes);
  return artifactPath;
}

function researchMaterialFromBundle(bundle: ResearchSourceBundle, source: SelectedResearchSourceSpec): RepoMaterial {
  const title = bundle.source.title || source.title || bundle.source.uri || bundle.source.path || "Selected source";
  const excerpt = selectedResearchMaterialExcerpt(bundle, title);
  return {
    path: bundle.source.path ?? bundle.source.uri ?? title,
    citation: selectedResearchCitationFromBundle(bundle, source, title),
    excerpt
  };
}

function selectedResearchMaterialExcerpt(bundle: ResearchSourceBundle, title: string): string {
  const text = bundle.textBlocks
    .map((block) => {
      const pageNumber = block.location?.pageNumber;
      const location = pageNumber
        ? `Page ${pageNumber}`
        : typeof block.location?.blockIndex === "number"
          ? `Block ${block.location.blockIndex + 1}`
          : "";
      const label = location ? `${location}: ` : "";
      const pageCitation = pageNumber && bundle.source.path
        ? `Citation: [${markdownCitationLabel(`${title} p. ${pageNumber}`)}](artifact:${bundle.source.path}#page=${pageNumber})\n`
        : "";
      return `${pageCitation}${label}${block.text || ""}`.trim();
    })
    .filter(Boolean)
    .join("\n\n");
  if (!text) {
    return title;
  }
  return limitSelectedResearchMaterial(text);
}

function limitSelectedResearchMaterial(text: string): string {
  const normalized = text.trim();
  const limit = 28000;
  if (normalized.length <= limit) {
    return normalized;
  }
  const excerpt = normalized.slice(0, limit);
  const lastBreak = Math.max(excerpt.lastIndexOf("\n\nPage "), excerpt.lastIndexOf("\n\nBlock "), excerpt.lastIndexOf("\n\n"));
  const trimmed = excerpt.slice(0, lastBreak > 8000 ? lastBreak : limit).trim();
  return `${trimmed}\n\n[Selected source text continues beyond this excerpt; use the uploaded source artifact for the complete file.]`;
}

function selectedResearchCitationFromBundle(
  bundle: ResearchSourceBundle,
  source: SelectedResearchSourceSpec,
  title: string
): string {
  if (source.uri) {
    return source.uri;
  }
  if (bundle.source.path) {
    return `[${markdownCitationLabel(title)}](artifact:${bundle.source.path})`;
  }
  return selectedResearchCitation(source);
}

function markdownCitationLabel(value: string): string {
  return String(value || "source").replace(/[\[\]\n\r]/g, " ").replace(/\s+/g, " ").trim();
}

function formatRepoMaterials(materials: RepoMaterial[]): string {
  return materials
    .map((material) => [`Source: ${material.citation}`, material.excerpt].join("\n"))
    .join("\n\n");
}

function formatWebMaterials(materials: WebMaterial[]): string {
  if (materials.length === 0) {
    return "(no web materials collected)";
  }

  return materials
    .map((material) => [`Source: ${material.citation}`, `Title: ${material.title}`, material.excerpt].join("\n"))
    .join("\n\n");
}

function renderEvidenceLog(evidencePayload: ResearchEvidencePayload): string {
  return [
    "# Evidence Log",
    "",
    "## Evidence Items",
    ...evidencePayload.evidenceItems.flatMap((item) => [
      `- ${item.id}: ${item.claim}`,
      `  Citation: ${item.citation}`,
      `  Type: ${item.claimType}`,
      `  Confidence: ${item.confidence}`,
      `  Source Excerpt: ${item.sourceExcerpt}`,
      ...item.limitations.map((limitation) => `  Limitation: ${limitation}`)
    ]),
    "",
    "## Notes",
    ...evidencePayload.openQuestions.map((question) => `- ${question}`)
  ].join("\n");
}

function renderResearchMemo(goal: string, memoPayload: ResearchMemoPayload, citations: string[]): string {
  const topic = researchMemoTopic(goal);
  return [
    "# Research Memo",
    "",
    "## Topic",
    topic,
    "",
    "## Observations",
    ...memoPayload.observations.map((finding) => `- ${finding.text}${inlineMemoCitations(finding.citations)}`),
    "",
    "## Recommendations",
    ...memoPayload.recommendations.map((recommendation) => `- ${recommendation.text}${inlineMemoCitations(recommendation.citations)}`),
    "",
    "## Weak Assumptions",
    ...memoPayload.weakAssumptions.map((item) => `- ${item.text}${inlineMemoCitations(item.citations)}`),
    "",
    "## Do Not Trust Without Verifying",
    ...memoPayload.doNotTrustWithoutVerifying.map((item) => `- ${item.text}${inlineMemoCitations(item.citations)}`),
    "",
    "## Citations",
    ...citations.map((citation) => `- ${formatMemoCitation(citation)}`)
  ].join("\n");
}

function researchMemoTopic(goal: string): string {
  const cleaned = stripResearchGoalInstructions(goal)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !/^[-*]\s/.test(line) && !/^https?:\/\//i.test(line));
  return cleaned[0] ?? "Selected research sources";
}

function stripResearchGoalInstructions(goal: string): string {
  let value = String(goal || "").trim();
  value = value.split(/\n\n---\nResearch response requirements:/i)[0] ?? value;
  value = value.replace(/\nRequirements:[\s\S]*$/i, "");
  value = value.replace(/\nSelected web links:[\s\S]*$/i, "");
  value = value.replace(/\nSelected files:[\s\S]*$/i, "");
  value = value.replace(/\nAttached files provided by the user:[\s\S]*$/i, "");
  return value.trim();
}

function inlineMemoCitations(citations: string[]): string {
  const formatted = dedupeStrings((citations || []).map((citation) => formatMemoCitation(citation)).filter(Boolean));
  return formatted.length > 0 ? ` ${formatted.join(" ")}` : "";
}

function formatMemoCitation(citation: string): string {
  let value = stripSourceDecoration(String(citation || "").trim());
  if (value.startsWith("repo://")) {
    value = stripSourceDecoration(value.slice("repo://".length));
  }
  if (value === "goal://user-request") {
    return "[user request]";
  }
  if (value === "repo://plan.md" || value === "plan.md") {
    return "[research plan]";
  }
  if (/^https?:\/\//i.test(value)) {
    return `[${value}](${value})`;
  }
  if (hasMarkdownHttpCitation(value) || hasMarkdownArtifactCitation(value)) {
    return value;
  }
  if (/^[^\[\]]+\.pdf$/i.test(value)) {
    return `[${value}]`;
  }
  return value;
}

function extractSelectedResearchSources(goal: string): SelectedResearchSourceSpec[] {
  const sources: SelectedResearchSourceSpec[] = [];
  const seen = new Set<string>();
  const add = (source: Omit<SelectedResearchSourceSpec, "sourceId">) => {
    const key = source.uri ?? source.localPath ?? source.title;
    if (!key || seen.has(key)) {
      return;
    }
    seen.add(key);
    sources.push({
      ...source,
      sourceId: `selected_${sources.length + 1}_${safeResearchSourceId(source.title || key)}`
    });
  };

  for (const line of extractResearchGoalSectionLines(goal, "Selected web links")) {
    const url = firstUrlFromText(line);
    if (url) {
      add({
        title: researchTitleFromUrl(url),
        uri: url,
        kind: inferSelectedResearchSourceKind(url, undefined, url)
      });
    }
  }

  const fileLines = [
    ...extractResearchGoalSectionLines(goal, "Selected files"),
    ...extractResearchGoalSectionLines(goal, "Attached files provided by the user")
  ];
  for (const line of fileLines) {
    const file = parseSelectedResearchFileLine(line);
    if (file) {
      add(file);
    }
  }

  return sources;
}

function extractResearchGoalSectionLines(goal: string, heading: string): string[] {
  const lines = String(goal || "").split(/\r?\n/);
  const sectionLines: string[] = [];
  let active = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.toLowerCase() === `${heading.toLowerCase()}:`) {
      active = true;
      continue;
    }
    if (active && /^[A-Za-z][A-Za-z ]{1,80}:$/.test(trimmed)) {
      break;
    }
    if (active && trimmed) {
      sectionLines.push(trimmed);
    }
  }
  return sectionLines;
}

function parseSelectedResearchFileLine(line: string): Omit<SelectedResearchSourceSpec, "sourceId"> | undefined {
  const value = line.replace(/^[-*]\s*/, "").trim();
  if (!value) {
    return undefined;
  }
  const localPath = selectedResearchLineDetail(value, "local path:");
  const attachmentId = selectedResearchLineDetail(value, "attachment id:");
  const explicitMime = selectedResearchLineDetail(value, "mime:");
  const mimeType = explicitMime || inferMimeFromSelectedResearchLine(value);
  const title = selectedResearchFileTitle(value) || path.basename(localPath || value);
  if (!localPath && !attachmentId && !/\.(pdf|docx?|pptx?|xlsx?|csv|tsv|txt|md)$/i.test(title)) {
    return undefined;
  }
  return {
    title,
    localPath,
    attachmentId,
    mimeType,
    kind: inferSelectedResearchSourceKind(title, mimeType)
  };
}

function selectedResearchFileTitle(line: string): string {
  const lower = line.toLowerCase();
  const labelIndexes = ["local path:", "attachment id:", "mime:"]
    .map((label) => lower.indexOf(label))
    .filter((index) => index >= 0);
  if (labelIndexes.length === 0) {
    return line.trim();
  }
  const firstLabelIndex = Math.min(...labelIndexes);
  const beforeLabel = line.slice(0, firstLabelIndex);
  const detailStart = beforeLabel.lastIndexOf(" (");
  return (detailStart >= 0 ? beforeLabel.slice(0, detailStart) : beforeLabel).trim();
}

function selectedResearchLineDetail(line: string, label: string): string | undefined {
  const lower = line.toLowerCase();
  const index = lower.indexOf(label);
  if (index < 0) {
    return undefined;
  }
  let value = line.slice(index + label.length).trim();
  const semicolonIndex = value.indexOf(";");
  if (semicolonIndex >= 0) {
    value = value.slice(0, semicolonIndex).trim();
  }
  if (value.endsWith(")")) {
    value = value.slice(0, -1).trim();
  }
  return value || undefined;
}

function inferMimeFromSelectedResearchLine(line: string): string | undefined {
  const match = line.match(/\(([^)]*\/[^),;]*)/);
  return match ? match[1].trim() : undefined;
}

function firstUrlFromText(value: string): string | undefined {
  const match = value.match(/https?:\/\/[^\s)]+/i);
  return match ? match[0] : undefined;
}

function selectedResearchCitation(source: SelectedResearchSourceSpec): string {
  return source.uri || source.title || source.localPath || "selected-source";
}

function inferSelectedResearchSourceKind(value: string, mimeType?: string, uri?: string): ResearchSourceKind {
  const candidate = `${mimeType || ""} ${value || ""} ${uri || ""}`.toLowerCase();
  if (candidate.includes("application/pdf") || candidate.endsWith(".pdf")) return "pdf";
  if (candidate.includes("wordprocessingml") || candidate.endsWith(".docx")) return "docx";
  if (candidate.includes("presentationml") || candidate.endsWith(".pptx")) return "pptx";
  if (candidate.includes("spreadsheet") || /\.(xlsx|xls|csv|tsv)$/i.test(candidate)) return "spreadsheet";
  if (candidate.includes("text/html") || /\.(html|htm)$/i.test(candidate)) return "html";
  if (candidate.includes("markdown") || /\.(md|mdx)$/i.test(candidate)) return "markdown";
  if (uri && /^https?:\/\//i.test(uri)) return "web";
  return "uploaded-file";
}

function researchTitleFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.pathname.split("/").filter(Boolean).pop() || parsed.hostname;
  } catch {
    return url;
  }
}

function safeResearchSourceId(value: string): string {
  const normalized = value.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return normalized.slice(0, 48) || "source";
}

function safeResearchWorkspaceFilename(value: string): string {
  const basename = path.basename(value || "source");
  const safe = basename.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
  return safe || "source";
}

function researchCriticalSourceFindings(goal: string, evidence: ResearchEvidencePayload): string[] {
  if (!researchGoalRequiresTranscript(goal)) {
    return [];
  }
  if (researchGoalSuppliesTranscript(goal) || hasRetrievedTranscriptEvidence(evidence)) {
    return [];
  }
  return [
    "The user asked for a transcript or captions, but the evidence log does not contain directly retrieved transcript/caption evidence from the requested video. Stop and tell the user the transcript was not retrievable before using secondary sources."
  ];
}

function researchGoalRequiresTranscript(goal: string): boolean {
  const normalized = goal.toLowerCase();
  return /\b(transcript|caption|captions|subtitles?)\b/.test(normalized) &&
    /\b(youtube|youtu\.be|video|watch\?v=)\b/.test(normalized);
}

function researchGoalSuppliesTranscript(goal: string): boolean {
  const lines = goal.split(/\r?\n/).map((line) => line.trim());
  const timestampIndexes: number[] = [];
  const timestampSeconds: number[] = [];
  lines.forEach((line, index) => {
    const seconds = parseTranscriptTimestampSeconds(line);
    if (seconds !== undefined) {
      timestampIndexes.push(index);
      timestampSeconds.push(seconds);
    }
  });
  if (timestampIndexes.length < 3 || !mostlyIncreasingTimestamps(timestampSeconds)) {
    return false;
  }

  let captionLineCount = 0;
  let captionWordCount = 0;
  for (let index = 0; index < timestampIndexes.length; index += 1) {
    const start = timestampIndexes[index] + 1;
    const end = timestampIndexes[index + 1] ?? lines.length;
    for (const line of lines.slice(start, end)) {
      if (!line || parseTranscriptTimestampSeconds(line) !== undefined) {
        continue;
      }
      const words = line.split(/\s+/).filter((word) => /[a-z0-9]/i.test(word));
      if (words.length === 0) {
        continue;
      }
      captionLineCount += 1;
      captionWordCount += words.length;
    }
  }

  return captionLineCount >= 3 && captionWordCount >= 40;
}

function parseTranscriptTimestampSeconds(line: string): number | undefined {
  const match = line.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) {
    return undefined;
  }
  const first = Number(match[1]);
  const second = Number(match[2]);
  const third = match[3] === undefined ? undefined : Number(match[3]);
  if (second > 59 || (third !== undefined && third > 59)) {
    return undefined;
  }
  return third === undefined
    ? first * 60 + second
    : first * 3600 + second * 60 + third;
}

function mostlyIncreasingTimestamps(values: number[]): boolean {
  let increasingPairs = 0;
  for (let index = 1; index < values.length; index += 1) {
    if (values[index] >= values[index - 1]) {
      increasingPairs += 1;
    }
  }
  return increasingPairs >= Math.max(2, values.length - 2);
}

function hasRetrievedTranscriptEvidence(evidence: ResearchEvidencePayload): boolean {
  return evidence.evidenceItems.some((item) => {
    const citation = item.citation.toLowerCase();
    const text = [item.claim, item.sourceExcerpt].join(" ").toLowerCase();
    const limitations = item.limitations.join(" ").toLowerCase();
    if (/^(goal|repo):\/\//.test(citation)) {
      return false;
    }
    if (!/^(https?:\/\/|transcript:\/\/|captions?:\/\/)/.test(citation)) {
      return false;
    }
    if (!/youtube|youtu\.be|transcript|caption|subtitle/.test(citation + " " + text)) {
      return false;
    }
    if (!/\b(transcript|caption|captions|subtitle|subtitles)\b/.test(text)) {
      return false;
    }
    if (/\b(could not|unable|failed|failure|not retrievable|not retrieve|not verify|not accessible|cache miss|missing|unavailable|no transcript|no caption)\b/.test(text + " " + limitations)) {
      return false;
    }
    return item.confidence === "high" || item.confidence === "medium";
  });
}

function buildDeterministicPlan(goal: string, repoFiles: string[], materials: RepoMaterial[]): ResearchPlanPayload {
  return {
    repoFindings:
      materials.length > 0
        ? materials.slice(0, 3).map((material) => `${material.citation} indicates relevant runtime behavior for ${goal}.`)
        : ["repo://repository-state indicates that only harness-generated planning artifacts were available for this run."],
    candidateSources: [
      ...materials.slice(0, 5).map((material) => material.citation),
      "repo://tasks/research-plan.json",
      "repo://repository-state"
    ].slice(0, 6),
    planSteps: [
      "Extract concrete constraints from the source materials.",
      "Compile evidence items tied to specific source citations.",
      "Synthesize recommendations only where the provided sources support them.",
      "Verify citation coverage and review output before any external delivery."
    ],
    risks: repoFiles.length === 0 ? ["The target repository may not expose enough source material for strong findings."] : [
      "Worker outputs can drift into generic summaries without stronger prompts.",
      "Repo-write adapter design must keep direct repo mutation approval-gated."
    ]
  };
}

function buildDeterministicEvidence(goal: string, materials: RepoMaterial[], webMaterials: WebMaterial[]): ResearchEvidencePayload {
  const items: ResearchEvidenceItemPayload[] = [
    {
      id: "ev_goal",
      citation: "goal://user-request",
      claim: `The requested memo is evaluating whether the runtime is ready to support real worker adapters for: ${goal}`,
      claimType: "constraint",
      sourceExcerpt: goal,
      confidence: "medium",
      limitations: ["Goal text describes intent, not current implementation state."]
    },
    {
      id: "ev_plan",
      citation: "repo://plan.md",
      claim: "The research plan expects source-grounded evidence, explicit citations, and approval-aware delivery.",
      claimType: "constraint",
      sourceExcerpt: "The research plan expects source-grounded evidence, explicit citations, and approval-aware delivery.",
      confidence: "high",
      limitations: []
    },
    {
      id: "ev_state",
      citation: "repo://repository-state",
      claim:
        materials.length === 0
          ? "The target repository exposed little or no readable source material, so the harness relied on generated planning artifacts."
          : `The target repository exposed ${materials.length} readable source artifact(s) for the memo.`,
      claimType: "gap",
      sourceExcerpt:
        materials.length === 0
          ? "Repository scan produced little or no readable source material."
          : `Repository scan produced ${materials.length} readable source artifact(s).`,
      confidence: "medium",
      limitations: ["Repository-state is a harness-generated observation, not a source file."]
    },
    ...materials.slice(0, 4).map((material, index) => ({
      id: `ev_repo_${index + 1}`,
      citation: material.citation,
      claim: `This source contributes implementation context relevant to worker adapters: ${extractFirstSentence(material.excerpt)}`,
      claimType: (material.path.includes("runtime") || material.path.includes("task-runtime") ? "observation" : "constraint") as ResearchEvidenceItemPayload["claimType"],
      sourceExcerpt: extractFirstSentence(material.excerpt),
      confidence: "high" as const,
      limitations: []
    })),
    ...webMaterials.slice(0, 3).map((material, index) => ({
      id: `ev_web_${index + 1}`,
      citation: material.citation,
      claim: `External source ${material.title} provides relevant public context: ${extractFirstSentence(material.excerpt)}`,
      claimType: "observation" as ResearchEvidenceItemPayload["claimType"],
      sourceExcerpt: extractFirstSentence(material.excerpt),
      confidence: "medium" as const,
      limitations: ["External sources should be cross-checked against primary source evidence before driving implementation decisions."]
    }))
  ];

  return {
    evidenceItems: items,
    openQuestions: [
      "Which worker behaviors still rely on prompt quality rather than verifier-backed structure?",
      "Which recommendations would need direct code inspection before being trusted?"
    ]
  };
}

function buildDeterministicMemo(goal: string, evidence: ResearchEvidencePayload): ResearchMemoPayload {
  const citations = Array.from(new Set(evidence.evidenceItems.map((item) => item.citation)));
  const observationEvidenceIds = evidence.evidenceItems.slice(0, 4).map((item) => item.id);
  const topic = researchMemoTopic(goal);
  return {
    observations: [
      {
        id: "obs_policy",
        text: `The current runtime already enforces approval boundaries and mediated execution for ${topic}.`,
        evidenceIds: observationEvidenceIds.slice(0, 2),
        citations: citations.slice(0, 2)
      },
      {
        id: "obs_trace",
        text: "Task execution already provides a stable mediation point for tracing tool activity and model calls.",
        evidenceIds: observationEvidenceIds.slice(1, 3),
        citations: citations.slice(1, 3)
      },
      {
        id: "obs_gap",
        text: "The remaining weakness is not orchestration shape but whether recommendations stay tightly grounded in evidence.",
        evidenceIds: observationEvidenceIds.slice(0, 1).concat(observationEvidenceIds.slice(-1)),
        citations: Array.from(new Set(citations.slice(0, 1).concat(citations.slice(-1))))
      }
    ],
    recommendations: [
      {
        id: "rec_grounding",
        text: "Require each recommendation to map back to explicit observations and evidence before it is trusted.",
        observationIds: ["obs_trace", "obs_gap"],
        citations: Array.from(new Set(citations.slice(0, 3))),
        speculative: false
      },
      {
        id: "rec_readiness",
        text: "Do not claim worker-adapter readiness until approval boundaries and mediated execution are verified directly in code.",
        observationIds: ["obs_policy"],
        citations: citations.slice(0, 2),
        speculative: false
      }
    ],
    weakAssumptions: [
      {
        id: "weak_scope",
        text: "Readiness for real worker adapters should not be trusted unless code-backed evidence shows the runtime can constrain writes and verification semantics per task.",
        observationIds: ["obs_policy", "obs_gap"],
        citations: citations.slice(0, 2)
      }
    ],
    doNotTrustWithoutVerifying: [
      {
        id: "verify_repo_boundaries",
        text: "Do not trust claims about safe repo mutation until the harness has explicit repo-write tooling and evaluator coverage for changed files.",
        observationIds: ["obs_policy"],
        citations: citations.slice(0, 2)
      }
    ],
    citations
  };
}

function normalizeCandidateSources(candidateSources: unknown): string[] {
  return stringsFromUnknown(candidateSources)
    .map((source) => stripSourceDecoration(source).replace(/^repo:\/\//, ""))
    .filter((source) => source.length > 0 && !source.endsWith("plan.md") && !source.startsWith("tasks/"));
}

function normalizeModelSourceEntries(values: unknown): string[] {
  return dedupeStrings(
    stringsFromUnknown(values)
      .map((value) => stripSourceDecoration(value))
      .map((value) => normalizeSourceEntry(value))
      .filter((value) => value.length > 0)
  );
}

function normalizeSourceEntry(source: string): string {
  const value = source.trim();
  if (value.length === 0) {
    return "";
  }
  if (isStructuredCitation(value) || hasMarkdownHttpCitation(value)) {
    return value;
  }
  return value;
}

function normalizeEvidenceItems(items: unknown): ResearchEvidenceItemPayload[] {
  return recordsFromUnknown(items)
    .map((item, index) => ({
      id: stringFromUnknown(item.id)?.trim() || `ev_${index + 1}`,
      citation: normalizeCitation(stripSourceDecoration(stringFromUnknown(item.citation) ?? "")),
      claim: stringFromUnknown(item.claim)?.trim() ?? "",
      claimType: normalizeClaimType(stringFromUnknown(item.claimType) ?? ""),
      sourceExcerpt: stringFromUnknown(item.sourceExcerpt)?.trim().slice(0, 300) ?? "",
      confidence: normalizeConfidence(stringFromUnknown(item.confidence) ?? ""),
      limitations: dedupeStrings(stringsFromUnknown(item.limitations))
    }))
    .filter((item) => item.citation.length > 0 && item.claim.length > 0);
}

function normalizeObservations(
  observations: unknown,
  evidenceItems: ResearchEvidenceItemPayload[]
): ResearchObservationPayload[] {
  const evidenceIds = new Set(evidenceItems.map((item) => item.id));
  return recordsFromUnknown(observations)
    .map((item, index) => ({
      id: stringFromUnknown(item.id)?.trim() || `obs_${index + 1}`,
      text: stringFromUnknown(item.text)?.trim() ?? "",
      evidenceIds: dedupeStrings(stringsFromUnknown(item.evidenceIds).filter((evidenceId) => evidenceIds.has(evidenceId))),
      citations: normalizeCitations(item.citations)
    }))
    .filter((item) => item.text.length > 0);
}

function normalizeRecommendations(
  recommendations: unknown,
  observations: ResearchObservationPayload[]
): ResearchRecommendationPayload[] {
  const observationIds = new Set(observations.map((item) => item.id));
  return recordsFromUnknown(recommendations)
    .map((item, index) => ({
      id: stringFromUnknown(item.id)?.trim() || `rec_${index + 1}`,
      text: stringFromUnknown(item.text)?.trim() ?? "",
      observationIds: dedupeStrings(stringsFromUnknown(item.observationIds).filter((observationId) => observationIds.has(observationId))),
      citations: normalizeCitations(item.citations),
      speculative: item.speculative === true
    }))
    .filter((item) => item.text.length > 0);
}

function sanitizeUserFacingMemoPayload(payload: ResearchMemoPayload): void {
  payload.recommendations = payload.recommendations.filter((item) => !isOperationalSourceAccessText(item.text));
  payload.weakAssumptions = payload.weakAssumptions.filter((item) => !isOperationalSourceAccessText(item.text));
  payload.doNotTrustWithoutVerifying = payload.doNotTrustWithoutVerifying.filter((item) => !isOperationalSourceAccessText(item.text));
  payload.citations = collectMemoPayloadCitations(payload);
}

function collectMemoPayloadCitations(payload: ResearchMemoPayload): string[] {
  return dedupeStrings([
    ...payload.observations.flatMap((item) => item.citations),
    ...payload.recommendations.flatMap((item) => item.citations),
    ...payload.weakAssumptions.flatMap((item) => item.citations),
    ...payload.doNotTrustWithoutVerifying.flatMap((item) => item.citations)
  ].map((citation) => normalizeCitation(stripSourceDecoration(citation))).filter(Boolean));
}

function isOperationalSourceAccessText(text: string): boolean {
  const normalized = text.toLowerCase();
  if (/\b(current workspace|local tooling|available tooling|text-extractable|text extractable|text extraction)\b/.test(normalized)) {
    return true;
  }
  if (/\b(pdf|attached file|uploaded file|source document|original posting)\b/.test(normalized) &&
      /\b(can be extracted|could not|cannot|can't|unable|failed|not readable|not read|not parsed|not text|extract(ed|ion)?|parse(d|able)?)\b/.test(normalized)) {
    return true;
  }
  return false;
}

function normalizeWeaknesses(
  weaknesses: unknown,
  observations: ResearchObservationPayload[]
): ResearchWeaknessPayload[] {
  const observationIds = new Set(observations.map((item) => item.id));
  return recordsFromUnknown(weaknesses)
    .map((item, index) => ({
      id: stringFromUnknown(item.id)?.trim() || `weak_${index + 1}`,
      text: stringFromUnknown(item.text)?.trim() ?? "",
      observationIds: dedupeStrings(stringsFromUnknown(item.observationIds).filter((observationId) => observationIds.has(observationId))),
      citations: normalizeCitations(item.citations)
    }))
    .filter((item) => item.text.length > 0);
}

function normalizeCitations(citations: unknown): string[] {
  return dedupeStrings(
    stringsFromUnknown(citations)
      .map((citation) => normalizeCitation(stripSourceDecoration(citation)))
      .filter((citation) => citation.length > 0)
  );
}

function normalizeCitation(citation: string): string {
  if (citation === "goal://user-request" || citation === "repo://plan.md") {
    return citation;
  }

  if (citation.startsWith("repo://")) {
    const inner = stripSourceDecoration(citation.slice("repo://".length));
    if (inner === "plan.md") {
      return "repo://plan.md";
    }
    if (inner === "repository-state") {
      return "repo://repository-state";
    }
    if (/^https?:\/\//i.test(inner) || hasMarkdownHttpCitation(inner) || hasMarkdownArtifactCitation(inner)) {
      return inner;
    }
    if (/^[^\s[\]]+\.(pdf|docx?|pptx?|xlsx?|csv|tsv|txt|md)$/i.test(inner)) {
      return inner;
    }
    return `repo://${inner}`;
  }

  if (isStructuredCitation(citation) || hasMarkdownHttpCitation(citation) || hasMarkdownArtifactCitation(citation)) {
    return citation;
  }

  if (citation.startsWith("goal://")) {
    return citation;
  }

  return citation;
}

function allCitationsCovered(citations: string[], evidenceCitationTokens: Set<string>): boolean {
  return citations.length > 0 && citations.every((citation) => citationIsCovered(citation, evidenceCitationTokens));
}

function citationIsCovered(citation: string, evidenceCitationTokens: Set<string>): boolean {
  return citationTokens(citation).some((token) => evidenceCitationTokens.has(token));
}

function citationTokenSet(citations: string[]): Set<string> {
  return new Set(citations.flatMap((citation) => citationTokens(citation)));
}

function citationTokens(citation: string): string[] {
  const normalized = normalizeCitation(stripSourceDecoration(citation));
  if (!normalized) {
    return [];
  }

  const tokens = [normalized];
  const markdownLinks = normalized.match(/\[[^\]]+\]\((?:https?:\/\/|artifact:)[^)]+\)/g) ?? [];
  tokens.push(...markdownLinks);

  const urls = normalized.match(/https?:\/\/[^\s;)]+/g) ?? [];
  tokens.push(...urls);

  for (const piece of normalized.split(/\s*;\s*/)) {
    const cleaned = normalizeCitation(stripSourceDecoration(piece));
    if (cleaned) {
      tokens.push(cleaned);
    }
  }

  const fileRefs = normalized.match(/[^;[\]\n]+?\.(?:pdf|docx?|pptx?|xlsx?|csv|tsv|txt|md)/gi) ?? [];
  tokens.push(...fileRefs.map((value) => normalizeCitation(stripSourceDecoration(value))));

  return dedupeStrings(tokens.map(canonicalCitationToken).filter(Boolean));
}

function canonicalCitationToken(citation: string): string {
  let value = normalizeCitation(stripSourceDecoration(citation)).trim();
  const markdown = value.match(/^\[([^\]]+)\]((?:\(https?:\/\/[^)]+\)|\(artifact:[^)]+\)))$/);
  if (markdown) {
    value = markdown[2].replace(/^\(|\)$/g, "");
  }
  return value.replace(/[),.;\s]+$/g, "").toLowerCase();
}

function isStructuredCitation(value: string): boolean {
  return /^(https?:\/\/|artifact:|file:\/\/|source:\/\/|web:\/\/|document:\/\/|transcript:\/\/|captions?:\/\/|goal:\/\/|repo:\/\/)/.test(value);
}

function hasMarkdownHttpCitation(value: string): boolean {
  return /\[[^\]]+\]\(https?:\/\/[^)]+\)/.test(value);
}

function hasMarkdownArtifactCitation(value: string): boolean {
  return /\[[^\]]+\]\(artifact:[^)]+\)/.test(value);
}

function normalizeClaimType(value: string): ResearchEvidenceItemPayload["claimType"] {
  switch (value) {
    case "constraint":
    case "risk":
    case "gap":
      return value;
    case "observation":
    default:
      return "observation";
  }
}

function normalizeConfidence(value: string): ResearchEvidenceItemPayload["confidence"] {
  switch (value) {
    case "low":
    case "medium":
      return value;
    case "high":
    default:
      return "high";
  }
}

function stripSourceDecoration(value: string): string {
  const cleaned = value
    .trim()
    .replace(/^Source:\s*/, "")
    .trim();
  if (hasMarkdownHttpCitation(cleaned) || hasMarkdownArtifactCitation(cleaned)) {
    return cleaned.replace(/\s+::.*$/, "").trim();
  }
  return cleaned
    .replace(/\s+::.*$/, "")
    .replace(/\s+-\s+.*$/, "")
    .trim();
}

function recordsFromUnknown(value: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(value)) {
    return value.filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null);
  }

  if (typeof value === "object" && value !== null) {
    return Object.values(value).filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null);
  }

  return [];
}

function stringsFromUnknown(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item) => stringsFromUnknown(item));
  }

  if (typeof value === "string") {
    return [value];
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return [String(value)];
  }

  if (typeof value === "object" && value !== null) {
    const values = Object.values(value).flatMap((item) => stringsFromUnknown(item));
    return values.length > 0 ? values : [JSON.stringify(value)];
  }

  return [];
}

function stringFromUnknown(value: unknown): string | undefined {
  return stringsFromUnknown(value)[0];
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

function extractRepoExcerpt(content: string): string {
  return content
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line, index) => index < 24 && line.trim().length > 0)
    .slice(0, 18)
    .join("\n")
    .slice(0, 1800);
}

function isGenericFinding(finding: string): boolean {
  return (
    finding.startsWith("#") ||
    finding.startsWith("import ") ||
    finding === "{" ||
    finding.length < 24
  );
}

function extractFirstSentence(content: string): string {
  const sentence = content.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+/)[0];
  return sentence || content.trim();
}

function findUngroundedTerms(text: string, evidenceTexts: string[]): string[] {
  const baseline = new Set(
    evidenceTexts
      .flatMap((value) => extractSignificantTerms(value))
      .filter((term) => term.length > 0)
  );

  return extractSignificantTerms(text).filter((term) => !baseline.has(term));
}

function extractSignificantTerms(text: string): string[] {
  const stopWords = new Set([
    "about",
    "after",
    "aligned",
    "align",
    "agent",
    "already",
    "behavior",
    "because",
    "before",
    "between",
    "could",
    "current",
    "explicit",
    "grounded",
    "harness",
    "handling",
    "implementation",
    "independent",
    "interviewer",
    "match",
    "mention",
    "mentioned",
    "observation",
    "observations",
    "policy",
    "responsibility",
    "runtime",
    "should",
    "their",
    "there",
    "these",
    "they",
    "through",
    "until",
    "using",
    "verify",
    "verification",
    "versus",
    "which",
    "worker",
    "workers",
    "write"
  ]);

  return dedupeStrings(
    text
      .toLowerCase()
      .match(/[a-z][a-z0-9-]{4,}/g) ?? []
  )
    .map(normalizeSignificantTerm)
    .filter((term) => !stopWords.has(term));
}

function normalizeSignificantTerm(term: string): string {
  if (term.endsWith("ies") && term.length > 5) {
    return `${term.slice(0, -3)}y`;
  }

  if (term.endsWith("es") && term.length > 5) {
    return term.slice(0, -2);
  }

  if (term.endsWith("s") && !term.endsWith("ss") && term.length > 5) {
    return term.slice(0, -1);
  }

  return term;
}

async function collectWebMaterials(
  tools: {
    searchWeb(query: string, limit?: number): Promise<Array<{ title: string; url: string; snippet: string }>>;
    fetchWebDocument(url: string): Promise<{ url: string; title: string; excerpt: string; content: string }>;
    extractCitation(document: { url: string; title: string; excerpt: string; content: string }): Promise<{ citation: string; title: string; excerpt: string }>;
  },
  goal: string
): Promise<WebMaterial[]> {
  try {
    const results = await tools.searchWeb(goal, 4);
    const materials: WebMaterial[] = [];

    for (const result of results.slice(0, 3)) {
      try {
        const document = await tools.fetchWebDocument(result.url);
        const citation = await tools.extractCitation(document);
        materials.push({
          citation: citation.citation,
          title: citation.title || result.title,
          excerpt: citation.excerpt || result.snippet
        });
      } catch {
        continue;
      }
    }

    return materials;
  } catch {
    return [];
  }
}

async function buildResearchReportSection(
  run: RunRecord,
  workspace: WorkspaceManager,
  summary: string,
  artifacts: string[]
): Promise<ReportSection> {
  const title = researchReportSectionTitleFromGoal(run.goal);
  const evidenceArtifacts = preferredResearchReportEvidence(artifacts);
  const evidenceRefs = evidenceArtifacts.map((_artifactPath, index) => `evidence-${index + 1}`);
  const memoJson = await readResearchMemoPayload(run, workspace, artifacts);
  const memoMarkdown = await readOptionalResearchArtifact(run, workspace, "research/memo.md", artifacts);
  const memoReady = Boolean(
    memoJson
      && memoJson.observations.length > 0
      && memoJson.recommendations.length > 0
      && !isPlaceholderResearchMemoText(`${memoMarkdown ?? ""}\n${memoJson.observations.map((item) => item.text).join("\n")}`)
  );
  const doNotTrustCount = memoJson?.doNotTrustWithoutVerifying.length ?? 0;
  const weakItems = [
    ...(memoJson?.doNotTrustWithoutVerifying ?? []),
    ...(memoJson?.weakAssumptions ?? [])
  ];
  const findings = weakItems.slice(0, 5).map((item, index): ReportSection["findings"][number] => ({
    id: item.id || `memo-risk-${index + 1}`,
    severity: index < doNotTrustCount ? "medium" : "low",
    category: "stakeholder-memo",
    title: sentenceFromText(item.text),
    detail: item.text,
    recommendation: "Resolve or explicitly disclose this evidence limitation before using the stakeholder memo as customer-ready diligence output.",
    evidenceRefs
  }));
  const customerNarrativeParagraphs = memoReady && memoJson
    ? [
        `Stakeholder memo reviewed ${memoJson.observations.length} evidence-backed observation${memoJson.observations.length === 1 ? "" : "s"} and produced ${memoJson.recommendations.length} recommendation${memoJson.recommendations.length === 1 ? "" : "s"}.`,
        ...memoJson.observations.slice(0, 3).map((item) => item.text),
        ...memoJson.recommendations.slice(0, 2).map((item) => `Recommended action: ${item.text}`)
      ]
    : [
        "Stakeholder memo evidence is not ready for customer delivery.",
        "The memo artifact did not include enough observations and recommendations to support a production report section."
      ];
  const status: ReportSection["status"] = memoReady ? "completed" : "partial";
  const result: ReportSection["result"] = !memoReady || findings.some((finding) => finding.severity === "medium") ? "watch" : "pass";
  const score = memoReady
    ? Math.max(50, 82 - findings.filter((finding) => finding.severity !== "info").length * 8)
    : 45;
  const sectionSummary = memoReady && memoJson
    ? `Stakeholder memo synthesized ${memoJson.observations.length} evidence-backed observations and ${memoJson.recommendations.length} recommendations.`
    : "Stakeholder memo is missing substantive memo evidence.";
  return {
    schemaVersion: "report.section.v1",
    sectionId: slugResearchReportSectionTitle(title),
    title,
    status,
    result,
    summary: sectionSummary,
    narrative: customerNarrativeParagraphs.join("\n\n"),
    customerNarrative: customerNarrativeParagraphs.join("\n\n"),
    customerNarrativeParagraphs,
    findings,
    evidence: evidenceArtifacts.map((artifactPath, index) => ({
      id: `evidence-${index + 1}`,
      label: artifactPath,
      artifactPath
    })),
    scores: [
      {
        dimension: title,
        score,
        label: `${title} readiness`,
        rationale: memoReady
          ? "Score is based on memo observations, recommendations, and disclosed evidence limitations."
          : "Score is limited because the memo did not produce substantive customer-ready evidence.",
        evidenceRefs
      }
    ],
    checklist: [
      {
        label: "Memo includes evidence-backed observations and recommendations.",
        status: memoReady ? "pass" : "warn",
        evidenceRefs
      }
    ],
    metadata: {
      producer: run.workflowTemplateId,
      runId: run.id,
      memoObservationCount: memoJson?.observations.length ?? 0,
      memoRecommendationCount: memoJson?.recommendations.length ?? 0,
      memoEvidenceReady: memoReady
    }
  };
}

function researchReportSectionTitleFromGoal(goal: string): string {
  const match = /Produce the (.+?) report section\b/i.exec(goal);
  return match?.[1]?.trim() || "Research Memo";
}

function slugResearchReportSectionTitle(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "research-memo";
}

async function readResearchMemoPayload(
  run: RunRecord,
  workspace: WorkspaceManager,
  artifacts: string[]
): Promise<ResearchMemoPayload | undefined> {
  if (!artifacts.includes("research/memo.json")) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(await workspace.readArtifact(run, "research/memo.json")) as Partial<ResearchMemoPayload>;
    return {
      observations: normalizeResearchMemoArray(parsed.observations),
      recommendations: normalizeResearchMemoArray(parsed.recommendations),
      weakAssumptions: normalizeResearchMemoArray(parsed.weakAssumptions),
      doNotTrustWithoutVerifying: normalizeResearchMemoArray(parsed.doNotTrustWithoutVerifying),
      citations: Array.isArray(parsed.citations) ? parsed.citations.filter((item): item is string => typeof item === "string") : []
    };
  } catch {
    return undefined;
  }
}

async function readOptionalResearchArtifact(
  run: RunRecord,
  workspace: WorkspaceManager,
  artifactPath: string,
  artifacts: string[]
): Promise<string | undefined> {
  if (!artifacts.includes(artifactPath)) {
    return undefined;
  }
  try {
    return await workspace.readArtifact(run, artifactPath);
  } catch {
    return undefined;
  }
}

function normalizeResearchMemoArray<T extends { id?: unknown; text?: unknown; observationIds?: unknown; citations?: unknown }>(
  value: unknown
): Array<T & { id: string; text: string; observationIds: string[]; citations: string[] }> {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item, index) => {
    if (!item || typeof item !== "object") {
      return [];
    }
    const record = item as T;
    const text = typeof record.text === "string" ? record.text.trim() : "";
    if (!text) {
      return [];
    }
    return [{
      ...record,
      id: typeof record.id === "string" && record.id.trim() ? record.id.trim() : `memo-item-${index + 1}`,
      text,
      observationIds: Array.isArray(record.observationIds) ? record.observationIds.filter((id): id is string => typeof id === "string") : [],
      citations: Array.isArray(record.citations) ? record.citations.filter((citation): citation is string => typeof citation === "string") : []
    }];
  });
}

function isPlaceholderResearchMemoText(value: string): boolean {
  return /Goal:\s*Project:|Research workflow completed successfully|Evidence, memo, citation review, and final summary artifacts were produced|Memo is ready for local inspection/i.test(value);
}

function sentenceFromText(value: string): string {
  const sentence = value.trim().split(/(?<=[.!?])\s+/)[0]?.trim() || value.trim();
  return sentence.length > 120 ? `${sentence.slice(0, 117).trimEnd()}...` : sentence;
}

function preferredResearchReportEvidence(artifacts: string[]): string[] {
  const preferred = [
    "research/memo.json",
    "research/memo.md",
    "research/evidence-log.json",
    "research/evidence-log.md",
    "reviews/citation-review.md"
  ];
  const available = new Set(artifacts);
  const selected = preferred.filter((artifact) => available.has(artifact));
  return (selected.length > 0 ? selected : artifacts.filter((artifact) => artifact.endsWith(".json") || artifact.endsWith(".md"))).slice(0, 8);
}
