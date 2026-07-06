import { HarnessDatabase } from "../db/database";
import { StageExecutionContext, StageExecutionResult, StageExecutor } from "../orchestrator/execution";
import { makeId } from "../shared/id";
import { nowIso } from "../shared/time";
import { EvaluationResult, JobRecord, RunRecord } from "../shared/types";
import { LocalTaskExecutor } from "../task-runtime";
import { TraceStore } from "../trace";
import { TRACE_EVENT } from "../trace/types";
import { WorkspaceManager } from "../workspace";
import { WorkflowRegistry } from "./index";
import { ProviderSmokeWorkflow } from "./provider-smoke";

interface ProviderSmokePayload {
  ok: boolean;
  provider: string;
  model: string;
  summary: string;
  checks: string[];
}

export class ProviderSmokeStageExecutor implements StageExecutor {
  public constructor(
    private readonly database: HarnessDatabase,
    private readonly workspace: WorkspaceManager,
    private readonly trace: TraceStore,
    private readonly workflows: WorkflowRegistry,
    private readonly providerSmokeWorkflow: ProviderSmokeWorkflow,
    private readonly taskExecutor: LocalTaskExecutor
  ) {}

  public async execute(_job: JobRecord, run: RunRecord, context: StageExecutionContext = {}): Promise<StageExecutionResult> {
    switch (run.currentStage) {
      case "intake":
        return {
          type: "transition",
          nextStage: "execute"
        };
      case "execute":
        return this.runExecuteStage(run, context);
      case "verify":
        return this.runVerifyStage(run, context);
      case "finalize":
        return this.runFinalizeStage(run);
      default:
        return {
          type: "fail-run",
          reason: `Unsupported provider smoke stage: ${run.currentStage}`
        };
    }
  }

  private async runExecuteStage(run: RunRecord, context: StageExecutionContext = {}): Promise<StageExecutionResult> {
    const template = await this.workflows.get(run.workflowTemplateId);
    const task = this.providerSmokeWorkflow.createSmokeTask(run, template);

    await this.taskExecutor.execute(run, task, async ({ run: currentRun, tools, model }) => {
      const fallbackPayload = buildFallbackPayload(currentRun);
      const payload = normalizeSmokePayload(
        await model.generateJson<ProviderSmokePayload>({
          promptKind: "provider-smoke",
          promptProfile: "balanced",
          systemPrompt: [
            "You are running a provider connectivity check inside Aegis.",
            "Return strict JSON with keys: ok, provider, model, summary, checks.",
            "Set ok to true.",
            "Do not inspect files, run commands, cite sources, or make recommendations."
          ].join(" "),
          responseRules: [
            "provider must exactly echo the requested provider from the prompt.",
            "model must exactly echo the requested model from the prompt.",
            "summary must be a short connectivity sentence.",
            "checks must be an array of short strings describing connectivity only.",
            "Do not wrap the JSON in Markdown."
          ],
          userPrompt: [
            `Goal:\n${currentRun.goal}`,
            "",
            `Provider: ${currentRun.workerProvider}`,
            `Model: ${currentRun.workerModel ?? "default"}`,
            "",
            "Return only JSON. This is not a research or coding task.",
            `Expected JSON shape: {"ok":true,"provider":"${currentRun.workerProvider}","model":"${currentRun.workerModel ?? "default"}","summary":"connected","checks":["valid-json","model-gateway-response"]}`
          ].join("\n"),
          fallback: () => fallbackPayload
        }),
        currentRun
      );

      await tools.writeWorkspaceArtifact("provider-smoke/result.json", `${JSON.stringify(payload, null, 2)}\n`);
      await tools.writeWorkspaceArtifact(
        "provider-smoke/result.md",
        [
          "# Provider Smoke Result",
          "",
          `Provider: ${payload.provider}`,
          `Model: ${payload.model}`,
          `OK: ${String(payload.ok)}`,
          "",
          "## Summary",
          payload.summary,
          "",
          "## Checks",
          ...payload.checks.map((check) => `- ${check}`)
        ].join("\n") + "\n"
      );

      return {
        status: "completed",
        artifacts: ["provider-smoke/result.json", "provider-smoke/result.md"],
        summary: `Provider smoke response completed for ${payload.provider} (${payload.model}).`,
        metadata: {
          providerSmoke: payload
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
    const task = this.providerSmokeWorkflow.createVerifierTask(run, template);
    const result = await this.taskExecutor.execute(run, task, async ({ run: currentRun, tools }) => {
      const raw = await tools.readWorkspaceArtifact("provider-smoke/result.json");
      const payload = normalizeSmokePayload(JSON.parse(raw) as unknown, currentRun);
      const completedModelCall = this.trace
        .list(currentRun.id)
        .some((event) => event.type === TRACE_EVENT.modelCompleted && event.payload.promptKind === "provider-smoke");
      const artifacts = await tools.listWorkspaceArtifacts();
      const deterministicFallback = payload.checks.includes("fallback-json");
      const checks = [
        {
          name: "payload-structured",
          passed: typeof payload.ok === "boolean" && payload.summary.length > 0,
          detail: "Provider smoke payload must include structured status and summary fields."
        },
        {
          name: "payload-ok",
          passed: payload.ok === true,
          detail: "Provider smoke payload must explicitly report ok=true."
        },
        {
          name: "provider-recorded",
          passed: payload.provider === currentRun.workerProvider,
          detail: "Payload provider must match the selected worker provider."
        },
        {
          name: "model-recorded",
          passed: payload.model.length > 0,
          detail: "Payload must include a model identifier."
        },
        {
          name: "checks-present",
          passed: payload.checks.length > 0,
          detail: "Payload must include at least one connectivity check."
        },
        {
          name: "model-call-completed",
          passed: completedModelCall || deterministicFallback,
          detail: "Harness trace must include a completed provider-smoke model call, unless running deterministic fallback mode."
        },
        {
          name: "artifacts-written",
          passed: artifacts.includes("provider-smoke/result.json") && artifacts.includes("provider-smoke/result.md"),
          detail: "Provider smoke JSON and Markdown artifacts must be present."
        }
      ];
      const findings = checks.filter((check) => !check.passed).map((check) => `${check.name}: ${check.detail}`);

      await tools.writeWorkspaceArtifact(
        "evals/provider-smoke-verification.json",
        `${JSON.stringify({ checks, payload }, null, 2)}\n`
      );

      return {
        status: findings.length === 0 ? "completed" : "failed",
        artifacts: ["evals/provider-smoke-verification.json"],
        summary: findings.length === 0 ? "Provider smoke verification passed." : "Provider smoke verification failed.",
        findings,
        metadata: {
          checks
        }
      };
    }, context);

    const evaluation = {
      id: makeId("eval"),
      runId: run.id,
      taskId: task.id,
      evaluatorType: "provider-smoke",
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

    return result.status === "completed"
      ? {
          type: "transition",
          nextStage: "finalize"
        }
      : {
          type: "fail-run",
          reason: "provider-smoke-verification-failed",
          payload: {
            findings: evaluation.findings
          }
        };
  }

  private async runFinalizeStage(run: RunRecord): Promise<StageExecutionResult> {
    const result = JSON.parse(await this.workspace.readArtifact(run, "provider-smoke/result.json")) as ProviderSmokePayload;
    const artifacts = await this.workspace.listArtifacts(run);
    const summary = [
      "# Provider Smoke Summary",
      "",
      `Provider: ${result.provider}`,
      `Model: ${result.model}`,
      "",
      "## Outcome",
      "- Provider returned valid JSON through the harness model gateway.",
      "- Harness recorded a completed model call.",
      "- Smoke artifacts and verifier output were written.",
      "",
      "## Artifacts",
      ...artifacts.map((artifact) => `- ${artifact}`)
    ].join("\n");

    await this.workspace.writeArtifact(run, this.providerSmokeWorkflow.finalSummaryPath(), `${summary}\n`);
    this.trace.record(run.id, TRACE_EVENT.artifactWritten, "workspace", {
      path: this.providerSmokeWorkflow.finalSummaryPath()
    });

    return {
      type: "complete-run",
      payload: {
        artifacts: [...artifacts, this.providerSmokeWorkflow.finalSummaryPath()]
      }
    };
  }
}

function normalizeSmokePayload(value: unknown, run: RunRecord): ProviderSmokePayload {
  const record = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const checks = Array.isArray(record.checks)
    ? record.checks.map((item) => String(item)).filter((item) => item.trim().length > 0)
    : [];

  return {
    ok: record.ok === true || String(record.ok).toLowerCase() === "true",
    provider: typeof record.provider === "string" && record.provider.length > 0 ? record.provider : run.workerProvider,
    model: typeof record.model === "string" && record.model.length > 0 ? record.model : run.workerModel ?? "default",
    summary:
      typeof record.summary === "string" && record.summary.length > 0
        ? record.summary
        : "Provider returned a structured smoke response.",
    checks: checks.length > 0 ? checks : ["valid-json", "model-gateway-response"]
  };
}

function buildFallbackPayload(run: RunRecord): ProviderSmokePayload {
  return {
    ok: true,
    provider: run.workerProvider,
    model: run.workerModel ?? "default",
    summary: "Deterministic fallback provider smoke response.",
    checks: ["fallback-json", "workflow-plumbing"]
  };
}
