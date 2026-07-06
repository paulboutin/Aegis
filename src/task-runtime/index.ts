import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import { AppleDeveloperToolRuntime } from "../connectors/apple-developer";
import { ModelCallRecord, ModelGateway } from "../model-runtime";
import { PolicyEngine } from "../policy";
import {
  RunRecord,
  PolicyDecision,
  SkillManifest,
  SteeringEvent,
  TaskContract,
  ModelSessionEvidence,
  TaskToolUseRecord,
  TaskStatus,
  VerifierResult,
  WorkerProvider,
  WORKER_PROVIDERS
} from "../shared/types";
import { nowIso } from "../shared/time";
import {
  BrowserCaptureInput,
  BrowserCaptureOutput,
  CitationRecord,
  CoordinatorToolRuntime,
  OAuthToolRuntime,
  ResearchIngestSourceInput,
  ResearchIngestSourceOutput,
  SecurityCorsCheckInput,
  SecurityCorsCheckOutput,
  SecurityHeaderCheckInput,
  SecurityHeaderCheckOutput,
  SecurityHttpProbeInput,
  SecurityHttpProbeOutput,
  SecurityScopeValidateInput,
  SecurityScopeValidateOutput,
  SecuritySecretScanInput,
  SecuritySecretScanOutput,
  ToolRegistry,
  ToolStateRuntime,
  WebDocument,
  WebSearchResult
} from "../tools";
import { assertToolRuntimeIsolationPolicy } from "../tools/runtime-isolation-policy";
import { TraceStore } from "../trace";
import { TRACE_EVENT } from "../trace/types";
import { CommandVerifier } from "../verifiers";
import { WorkspaceManager } from "../workspace";
import { buildPromptEnvelope, PromptProfile, SkillPromptDirective, skillPromptDirectiveFromManifest } from "./prompting";

export type ToolUseRecord = TaskToolUseRecord;

export interface TaskExecutionContext {
  run: RunRecord;
  task: TaskContract;
  model: ModelRuntime;
  tools: ToolRuntime;
}

export interface TaskExecutionResult {
  status: Extract<TaskStatus, "completed" | "failed">;
  artifacts: string[];
  summary: string;
  findings?: string[];
  metadata?: Record<string, unknown>;
}

export type TaskHandler = (context: TaskExecutionContext) => Promise<TaskExecutionResult>;

export interface TaskExecutor {
  execute(run: RunRecord, task: TaskContract, handler: TaskHandler, options?: TaskExecutionOptions): Promise<TaskExecutionResult>;
}

export interface TaskExecutionOptions {
  signal?: AbortSignal;
  onTaskSessionStart?: (sessionId: string) => void;
}

export interface TaskSessionHooks {
  start(
    run: RunRecord,
    task: TaskContract
  ): { sessionId: string; guidance: SteeringEvent[]; contextPacketId?: string; contextPacketSha256?: string } | undefined;
  finish(run: RunRecord, task: TaskContract, outcome?: { sessionStatus?: "completed" | "failed" | "blocked" | "canceled" }): void;
}

export interface ApprovalToolRequest {
  actionType: string;
  tool: string;
  target: string;
  input?: unknown;
}

export class ApprovalRequiredError extends Error {
  public readonly name = "ApprovalRequiredError";

  public constructor(
    message: string,
    readonly request: ApprovalToolRequest,
    readonly decision: PolicyDecision,
    readonly taskId: string,
    readonly role: string
  ) {
    super(message);
  }
}

export class StopRequestedError extends Error {
  public readonly name = "StopRequestedError";

  public constructor(message = "Task stop requested.") {
    super(message);
  }
}

type ToolAllowlistRequirement = string[] | string[][];

export class ModelRuntime {
  private readonly modelCalls: ModelCallRecord[] = [];
  private structuredOutputCallSequence = 0;

  public constructor(
    private readonly run: RunRecord,
    private readonly task: TaskContract,
    private readonly policy: PolicyEngine,
    private readonly trace: TraceStore,
    private readonly gateway: ModelGateway,
    private readonly liveModels = false,
    private readonly contextPacket?: { id: string; sha256: string },
    private readonly skillDirectives: SkillPromptDirective[] = [],
    private readonly signal?: AbortSignal,
    private readonly taskSessionId?: string
  ) {}

  public getModelCalls(): ModelCallRecord[] {
    return [...this.modelCalls];
  }

  public async generateJson<T>(options: {
    promptKind: string;
    systemPrompt: string;
    userPrompt: string;
    promptProfile?: PromptProfile;
    responseRules?: string[];
    repoPath?: string;
    sandbox?: "read-only" | "workspace-write" | "danger-full-access";
    validate?: (payload: unknown) => T;
    maxRepairAttempts?: number;
    fallback?: () => Promise<T> | T;
  }): Promise<T> {
    throwIfStopRequested(this.signal);
    this.ensureAllowed();
    const promptProfile = options.promptProfile ?? "balanced";
    const systemPrompt = buildPromptEnvelope({
      baseSystemPrompt: options.systemPrompt,
      promptProfile,
      skills: this.skillDirectives,
      responseRules: options.responseRules
    });

    if (!this.liveModels) {
      if (!options.fallback) {
        throw new Error(`Run ${this.run.id} is not configured for model-backed execution.`);
      }

      return options.fallback();
    }

    const decision = this.policy.evaluate("model-inference");
    this.trace.record(
      this.run.id,
      TRACE_EVENT.policyEvaluated,
      this.task.role,
      this.policy.toAuditPayload(decision, {
        target: options.promptKind,
        taskId: this.task.id
      }),
      this.task.id
    );

    if (!decision.allowed) {
      throw new Error(decision.reason);
    }
    assertProfileAllowsPolicyClass(this.task, decision.actionClass, {
      runId: this.run.id,
      taskId: this.task.id,
      trace: this.trace,
      actor: this.task.role,
      target: options.promptKind,
      actionType: decision.actionType
    });

    const baseRun = this.getEffectiveRun();
    const effectiveRun = options.repoPath ? { ...baseRun, repoPath: options.repoPath } : baseRun;
    const userPrompt = appendSteeringGuidance(options.userPrompt, this.readSteeringGuidance());
    const promptHash = hashModelText(`${systemPrompt}\n\n${userPrompt}`);
    const routingDecision = readEffectiveRoutingDecision(effectiveRun);
    const activeSkillIds = this.skillDirectives.map((skill) => skill.id);
    let actualModel = effectiveRun.workerModel ?? this.getDefaultModel(effectiveRun);
    const startedAt = nowIso();
    const modelStartedAt = Date.now();
    const maxRepairAttempts = Math.max(0, Math.floor(options.maxRepairAttempts ?? 0));
    const structuredOutputCallId = this.nextStructuredOutputCallId();
    const repairDiagnostics: StructuredOutputDiagnostic[] = [];
    let currentUserPrompt = userPrompt;
    let lastResponseHash: string | undefined;
    let lastResponseProvider = effectiveRun.workerProvider;
    let lastResponseModel = actualModel;

    try {
      let payload: T | undefined;
      let response;
      for (let attempt = 0; attempt <= maxRepairAttempts; attempt += 1) {
        const modelDeadline = modelCallDeadline(options.promptKind, this.signal);
        this.trace.record(
          this.run.id,
          TRACE_EVENT.modelCalled,
          this.task.role,
          {
            provider: effectiveRun.workerProvider,
            model: actualModel,
            promptKind: options.promptKind,
            promptProfile,
            skillIds: activeSkillIds,
            steeringGuidanceCount: this.readSteeringGuidance().length,
            routingDecision,
            contextPacketId: this.contextPacket?.id,
            contextPacketSha256: this.contextPacket?.sha256,
            repairAttempt: attempt > 0 ? attempt : undefined
          },
          this.task.id
        );
        try {
          response = await withModelCallDeadline(
            this.gateway.generate({
              run: effectiveRun,
              task: this.task,
              promptKind: options.promptKind,
              systemPrompt,
              userPrompt: currentUserPrompt,
              format: "json",
              sandbox: options.sandbox,
              signal: modelDeadline.signal,
              onOutput: (event) => {
                if (modelDeadline.signal.aborted) {
                  return;
                }
                modelDeadline.markActivity();
                if (event.metadataOnly) {
                  return;
                }
                const text = lastNonEmptyLine(event.text);
                if (!text || isBenignModelRuntimeNoise(text)) {
                  return;
                }
                this.trace.record(
                  this.run.id,
                  TRACE_EVENT.modelOutput,
                  this.task.role,
                  {
                    provider: effectiveRun.workerProvider,
                    model: actualModel,
                    promptKind: options.promptKind,
                    stream: event.stream,
                    text,
                    repairAttempt: attempt > 0 ? attempt : undefined
                  },
                  this.task.id
                );
              }
            }),
            modelDeadline,
            (event) => {
              this.trace.record(
                this.run.id,
                TRACE_EVENT.modelOutput,
                this.task.role,
                {
                  provider: effectiveRun.workerProvider,
                  model: actualModel,
                  promptKind: options.promptKind,
                  stream: "stderr",
                  text: `Model call still active after ${Math.round(event.elapsedMs / 1000)}s; extending idle watchdog because output was received in the previous ${Math.round(event.timeoutMs / 1000)}s.`,
                  repairAttempt: attempt > 0 ? attempt : undefined
                },
                this.task.id
              );
            }
          );
        } finally {
          modelDeadline.dispose();
        }
        throwIfStopRequested(this.signal);
        actualModel = response.model;
        lastResponseProvider = response.provider;
        lastResponseModel = response.model;
        lastResponseHash = hashModelText(response.text);
        try {
          const parsed = JSON.parse(response.text) as unknown;
          payload = options.validate ? options.validate(parsed) : parsed as T;
          break;
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          const diagnostic = await this.writeStructuredOutputDiagnostic({
            promptKind: options.promptKind,
            callId: structuredOutputCallId,
            attempt,
            responseText: response.text,
            responseHash: lastResponseHash,
            error: message
          });
          repairDiagnostics.push(diagnostic);
          this.trace.record(
            this.run.id,
            TRACE_EVENT.modelOutput,
            this.task.role,
            {
              provider: response.provider,
              model: response.model,
              promptKind: options.promptKind,
              stream: "stderr",
              text: `Structured output validation failed: ${message}`,
              repairAttempt: attempt,
              repairExhausted: attempt >= maxRepairAttempts,
              diagnosticArtifact: diagnostic.artifactPath,
              responseHash: diagnostic.responseHash
            },
            this.task.id
          );
          if (attempt >= maxRepairAttempts) {
            throw new Error(`Structured JSON output for ${options.promptKind} failed validation after ${attempt + 1} attempt(s): ${message}`);
          }
          currentUserPrompt = buildStructuredOutputRepairPrompt({
            originalUserPrompt: userPrompt,
            error: message,
            previousOutput: response.text
          });
        }
      }
      if (payload === undefined || response === undefined) {
        throw new Error(`Structured JSON output for ${options.promptKind} was not produced.`);
      }
      const completedAt = nowIso();
      const warnings = structuredOutputWarnings(repairDiagnostics, response.cleanupWarning);
      const status = response.cleanupWarning ? "completed-with-cleanup-warning" : "completed";
      const record: ModelCallRecord = {
        provider: response.provider,
        model: response.model,
        status,
        summary: summarizeModelPayload(payload),
        promptKind: options.promptKind,
        promptProfile,
        skillIds: activeSkillIds,
        warnings,
        timestamp: completedAt,
        durationMs: Date.now() - modelStartedAt,
        promptHash,
        responseHash: lastResponseHash,
        routingPolicyId: routingDecision?.policyId,
        routingRationale: routingDecision?.rationale,
        routingWarnings: routingDecision?.warnings,
        contextPacketId: this.contextPacket?.id,
        contextPacketSha256: this.contextPacket?.sha256,
        sessionEvidence: this.buildSessionEvidence({
          provider: response.provider,
          model: response.model,
          promptKind: options.promptKind,
          status,
          startedAt,
          completedAt,
          gatewayEvidence: response.sessionEvidence
        })
      };
      this.modelCalls.push(record);
      this.trace.record(
        this.run.id,
        TRACE_EVENT.modelCompleted,
        this.task.role,
        {
          provider: record.provider,
          model: record.model,
          promptKind: record.promptKind,
          status: record.status,
          promptProfile: record.promptProfile,
          skillIds: record.skillIds,
          warnings: record.warnings,
          durationMs: record.durationMs,
          summary: record.summary,
          promptHash: record.promptHash,
          responseHash: record.responseHash,
          routingPolicyId: record.routingPolicyId,
          routingRationale: record.routingRationale,
          routingWarnings: record.routingWarnings,
          contextPacketId: record.contextPacketId,
          contextPacketSha256: record.contextPacketSha256,
          sessionEvidence: record.sessionEvidence
        },
        this.task.id
      );
      return payload;
    } catch (error) {
      if (this.signal?.aborted) {
        throw new StopRequestedError();
      }
      const message = error instanceof Error ? error.message : String(error);
      const completedAt = nowIso();
      const failedWarnings = structuredOutputWarnings(repairDiagnostics);
      this.modelCalls.push({
        provider: lastResponseProvider,
        model: lastResponseModel,
        status: "failed",
        summary: message,
        promptKind: options.promptKind,
        promptProfile,
        skillIds: activeSkillIds,
        timestamp: completedAt,
        durationMs: Date.now() - modelStartedAt,
        promptHash,
        responseHash: lastResponseHash,
        warnings: failedWarnings,
        routingPolicyId: routingDecision?.policyId,
        routingRationale: routingDecision?.rationale,
        routingWarnings: routingDecision?.warnings,
        contextPacketId: this.contextPacket?.id,
        contextPacketSha256: this.contextPacket?.sha256,
        sessionEvidence: this.buildSessionEvidence({
          provider: lastResponseProvider,
          model: lastResponseModel,
          promptKind: options.promptKind,
          status: "failed",
          startedAt,
          completedAt,
          completionReason: message
        })
      });
      this.trace.record(
        this.run.id,
        TRACE_EVENT.modelFailed,
        this.task.role,
        {
          provider: effectiveRun.workerProvider,
          model: lastResponseModel,
          promptKind: options.promptKind,
          promptProfile,
          skillIds: activeSkillIds,
          durationMs: Date.now() - modelStartedAt,
          promptHash,
          responseHash: lastResponseHash,
          warnings: failedWarnings,
          routingDecision,
          contextPacketId: this.contextPacket?.id,
          contextPacketSha256: this.contextPacket?.sha256,
          sessionEvidence: this.buildSessionEvidence({
            provider: lastResponseProvider,
            model: lastResponseModel,
            promptKind: options.promptKind,
            status: "failed",
            startedAt,
            completedAt,
            completionReason: message
          }),
          error: message
        },
        this.task.id
      );
      throw error;
    }
  }

  public async generateText(options: {
    promptKind: string;
    systemPrompt: string;
    userPrompt: string;
    promptProfile?: PromptProfile;
    responseRules?: string[];
    repoPath?: string;
    sandbox?: "read-only" | "workspace-write" | "danger-full-access";
    fullAuto?: boolean;
    fallback?: () => Promise<string> | string;
  }): Promise<string> {
    throwIfStopRequested(this.signal);
    this.ensureAllowed();
    const promptProfile = options.promptProfile ?? "balanced";
    const systemPrompt = buildPromptEnvelope({
      baseSystemPrompt: options.systemPrompt,
      promptProfile,
      skills: this.skillDirectives,
      responseRules: options.responseRules
    });

    if (!this.liveModels) {
      if (!options.fallback) {
        throw new Error(`Run ${this.run.id} is not configured for model-backed execution.`);
      }

      return options.fallback();
    }

    const decision = this.policy.evaluate("model-inference");
    this.trace.record(
      this.run.id,
      TRACE_EVENT.policyEvaluated,
      this.task.role,
      this.policy.toAuditPayload(decision, {
        target: options.promptKind,
        taskId: this.task.id
      }),
      this.task.id
    );

    if (!decision.allowed) {
      throw new Error(decision.reason);
    }
    assertProfileAllowsPolicyClass(this.task, decision.actionClass, {
      runId: this.run.id,
      taskId: this.task.id,
      trace: this.trace,
      actor: this.task.role,
      target: options.promptKind,
      actionType: decision.actionType
    });

    const baseRun = this.getEffectiveRun();
    const effectiveRun = options.repoPath ? { ...baseRun, repoPath: options.repoPath } : baseRun;
    const userPrompt = appendSteeringGuidance(options.userPrompt, this.readSteeringGuidance());
    const promptHash = hashModelText(`${systemPrompt}\n\n${userPrompt}`);
    const routingDecision = readEffectiveRoutingDecision(effectiveRun);
    const activeSkillIds = this.skillDirectives.map((skill) => skill.id);
    const actualModel = effectiveRun.workerModel ?? this.getDefaultModel(effectiveRun);
    const startedAt = nowIso();
    const modelStartedAt = Date.now();

    this.trace.record(
      this.run.id,
      TRACE_EVENT.modelCalled,
      this.task.role,
      {
        provider: effectiveRun.workerProvider,
        model: actualModel,
        promptKind: options.promptKind,
        promptProfile,
        skillIds: activeSkillIds,
        steeringGuidanceCount: this.readSteeringGuidance().length,
        routingDecision,
        contextPacketId: this.contextPacket?.id,
        contextPacketSha256: this.contextPacket?.sha256,
        repoPath: options.repoPath
      },
      this.task.id
    );

    try {
      const modelDeadline = modelCallDeadline(options.promptKind, this.signal);
      let response;
      try {
        response = await withModelCallDeadline(
          this.gateway.generate({
            run: effectiveRun,
            task: this.task,
            promptKind: options.promptKind,
            systemPrompt,
            userPrompt,
            sandbox: options.sandbox,
            fullAuto: options.fullAuto,
            signal: modelDeadline.signal,
            onOutput: (event) => {
              if (modelDeadline.signal.aborted) {
                return;
              }
              modelDeadline.markActivity();
              if (event.metadataOnly) {
                return;
              }
              const text = lastNonEmptyLine(event.text);
              if (!text || isBenignModelRuntimeNoise(text)) {
                return;
              }
              this.trace.record(
                this.run.id,
                TRACE_EVENT.modelOutput,
                this.task.role,
                {
                  provider: effectiveRun.workerProvider,
                  model: actualModel,
                  promptKind: options.promptKind,
                  stream: event.stream,
                  text
                },
                this.task.id
              );
            }
          }),
          modelDeadline,
          (event) => {
            this.trace.record(
              this.run.id,
              TRACE_EVENT.modelOutput,
              this.task.role,
              {
                provider: effectiveRun.workerProvider,
                model: actualModel,
                promptKind: options.promptKind,
                stream: "stderr",
                text: `Model call still active after ${Math.round(event.elapsedMs / 1000)}s; extending idle watchdog because output was received in the previous ${Math.round(event.timeoutMs / 1000)}s.`
              },
              this.task.id
            );
          }
        );
      } finally {
        modelDeadline.dispose();
      }
      throwIfStopRequested(this.signal);
      const completedAt = nowIso();
      const warnings = response.cleanupWarning ? [response.cleanupWarning] : undefined;
      const status = response.cleanupWarning ? "completed-with-cleanup-warning" : "completed";
      const record: ModelCallRecord = {
        provider: response.provider,
        model: response.model,
        status,
        summary: response.text.trim().slice(0, 240) || "Text response completed.",
        promptKind: options.promptKind,
        promptProfile,
        skillIds: activeSkillIds,
        warnings,
        timestamp: completedAt,
        durationMs: Date.now() - modelStartedAt,
        promptHash,
        responseHash: hashModelText(response.text),
        routingPolicyId: routingDecision?.policyId,
        routingRationale: routingDecision?.rationale,
        routingWarnings: routingDecision?.warnings,
        contextPacketId: this.contextPacket?.id,
        contextPacketSha256: this.contextPacket?.sha256,
        sessionEvidence: this.buildSessionEvidence({
          provider: response.provider,
          model: response.model,
          promptKind: options.promptKind,
          status,
          startedAt,
          completedAt,
          gatewayEvidence: response.sessionEvidence
        })
      };
      this.modelCalls.push(record);
      this.trace.record(
        this.run.id,
        TRACE_EVENT.modelCompleted,
        this.task.role,
        {
          provider: record.provider,
          model: record.model,
          promptKind: record.promptKind,
          status: record.status,
          promptProfile: record.promptProfile,
          skillIds: record.skillIds,
          warnings: record.warnings,
          durationMs: record.durationMs,
          summary: record.summary,
          promptHash: record.promptHash,
          responseHash: record.responseHash,
          routingPolicyId: record.routingPolicyId,
          routingRationale: record.routingRationale,
          routingWarnings: record.routingWarnings,
          contextPacketId: record.contextPacketId,
          contextPacketSha256: record.contextPacketSha256,
          sessionEvidence: record.sessionEvidence
        },
        this.task.id
      );
      return response.text;
    } catch (error) {
      if (this.signal?.aborted) {
        throw new StopRequestedError();
      }
      const message = error instanceof Error ? error.message : String(error);
      const completedAt = nowIso();
      this.modelCalls.push({
        provider: effectiveRun.workerProvider,
        model: this.getDefaultModel(effectiveRun),
        status: "failed",
        summary: message,
        promptKind: options.promptKind,
        promptProfile,
        skillIds: activeSkillIds,
        timestamp: completedAt,
        durationMs: Date.now() - modelStartedAt,
        promptHash,
        routingPolicyId: routingDecision?.policyId,
        routingRationale: routingDecision?.rationale,
        routingWarnings: routingDecision?.warnings,
        contextPacketId: this.contextPacket?.id,
        contextPacketSha256: this.contextPacket?.sha256,
        sessionEvidence: this.buildSessionEvidence({
          provider: effectiveRun.workerProvider,
          model: this.getDefaultModel(effectiveRun),
          promptKind: options.promptKind,
          status: "failed",
          startedAt,
          completedAt,
          completionReason: message
        })
      });
      this.trace.record(
        this.run.id,
        TRACE_EVENT.modelFailed,
        this.task.role,
        {
          provider: effectiveRun.workerProvider,
          model: this.getDefaultModel(effectiveRun),
          promptKind: options.promptKind,
          promptProfile,
          skillIds: activeSkillIds,
          durationMs: Date.now() - modelStartedAt,
          promptHash,
          routingDecision,
          contextPacketId: this.contextPacket?.id,
          contextPacketSha256: this.contextPacket?.sha256,
          sessionEvidence: this.buildSessionEvidence({
            provider: effectiveRun.workerProvider,
            model: this.getDefaultModel(effectiveRun),
            promptKind: options.promptKind,
            status: "failed",
            startedAt,
            completedAt,
            completionReason: message
          }),
          error: message
        },
        this.task.id
      );
      throw error;
    }
  }

  private async writeStructuredOutputDiagnostic(input: {
    promptKind: string;
    callId: string;
    attempt: number;
    responseText: string;
    responseHash: string;
    error: string;
  }): Promise<StructuredOutputDiagnostic> {
    const artifactPath = path.join(
      "work",
      "model-output-diagnostics",
      `${safeArtifactSlug(input.promptKind)}-${safeArtifactSlug(this.task.id)}-${input.callId}-attempt-${input.attempt + 1}.json`
    );
    const absolutePath = path.join(this.run.workspacePath, artifactPath);
    const diagnostic = {
      schemaVersion: "model.structured-output-diagnostic.v1",
      runId: this.run.id,
      taskId: this.task.id,
      taskSessionId: this.taskSessionId,
      promptKind: input.promptKind,
      callId: input.callId,
      attempt: input.attempt,
      responseHash: input.responseHash,
      error: input.error,
      rawOutput: input.responseText,
      createdAt: nowIso()
    };
    await fs.mkdir(path.dirname(absolutePath), { recursive: true });
    await fs.writeFile(absolutePath, `${JSON.stringify(diagnostic, null, 2)}\n`, "utf8");
    this.trace.record(
      this.run.id,
      TRACE_EVENT.artifactWritten,
      this.task.role,
      {
        path: artifactPath,
        kind: "model.structured-output-diagnostic",
        promptKind: input.promptKind,
        callId: input.callId,
        attempt: input.attempt
      },
      this.task.id
    );
    return {
      artifactPath,
      responseHash: input.responseHash,
      error: input.error
    };
  }

  private nextStructuredOutputCallId(): string {
    this.structuredOutputCallSequence += 1;
    return `call-${this.structuredOutputCallSequence}`;
  }

  private getDefaultModel(run: RunRecord = this.run): string {
    const provider = run.workerProvider;
    if (provider === "codex") {
      return run.workerModel ?? "gpt-5.4-mini";
    }
    if (provider === "opencode-zen" || provider === "opencode-go") {
      return run.workerModel ?? "default";
    }
    return run.workerModel ?? "qwen3-coder:480b-cloud";
  }

  private buildSessionEvidence(input: {
    provider: WorkerProvider;
    model: string;
    promptKind: string;
    status: ModelSessionEvidence["status"];
    startedAt: string;
    completedAt?: string;
    completionReason?: string;
    gatewayEvidence?: Partial<ModelSessionEvidence>;
  }): ModelSessionEvidence {
    return {
      provider: input.provider,
      model: input.model,
      promptKind: input.promptKind,
      runId: this.run.id,
      taskId: this.task.id,
      taskSessionId: this.taskSessionId,
      providerSessionId: input.gatewayEvidence?.providerSessionId,
      hostSessionArtifactPath: input.gatewayEvidence?.hostSessionArtifactPath,
      importedSessionArtifactRef: input.gatewayEvidence?.importedSessionArtifactRef,
      usage: input.gatewayEvidence?.usage,
      startedAt: input.startedAt,
      completedAt: input.completedAt,
      completionReason: input.gatewayEvidence?.completionReason ?? input.completionReason,
      status: input.status,
      contextPacketId: this.contextPacket?.id,
      contextPacketSha256: this.contextPacket?.sha256
    };
  }

  private getEffectiveRun(): RunRecord {
    const profile = this.readAgentProfile();

    if (!profile) {
      return this.run;
    }

    return {
      ...this.run,
      workerProvider: profile.provider ?? this.run.workerProvider,
      workerModel: profile.model ?? this.run.workerModel
    };
  }

  private readAgentProfile(): { provider?: WorkerProvider; model?: string } | undefined {
    const raw = this.task.inputs.agentProfile;
    if (typeof raw !== "object" || raw === null) {
      return undefined;
    }

    const profile = raw as Record<string, unknown>;
    const provider = typeof profile.provider === "string" && WORKER_PROVIDERS.includes(profile.provider as WorkerProvider)
      ? (profile.provider as WorkerProvider)
      : undefined;
    const model = typeof profile.model === "string" && profile.model.length > 0 ? profile.model : undefined;

    return provider || model ? { provider, model } : undefined;
  }

  private readSteeringGuidance(): Array<{ source: string; instruction: string; createdAt: string }> {
    const raw = this.task.inputs.steeringGuidance;

    if (!Array.isArray(raw)) {
      return [];
    }

    return raw
      .filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null)
      .map((item) => ({
        source: typeof item.source === "string" ? item.source : "user",
        instruction: typeof item.instruction === "string" ? item.instruction : "",
        createdAt: typeof item.createdAt === "string" ? item.createdAt : ""
      }))
      .filter((item) => item.instruction.length > 0);
  }

  private ensureAllowed(): void {
    if (this.task.toolAllowlist.includes("model:generate")) {
      return;
    }

    throw new Error(`Task ${this.task.id} (${this.task.role}) cannot use model:generate.`);
  }
}

interface StructuredOutputDiagnostic {
  artifactPath: string;
  responseHash: string;
  error: string;
}

export class ToolRuntime {
  private readonly toolUses: ToolUseRecord[] = [];

  public constructor(
    private readonly run: RunRecord,
    private readonly task: TaskContract,
    private readonly policy: PolicyEngine,
    private readonly workspace: WorkspaceManager,
    private readonly trace: TraceStore,
    private readonly verifier: CommandVerifier,
    private readonly registry: ToolRegistry,
    private readonly hasApproval: (request: ApprovalToolRequest) => boolean,
    private readonly oauth?: OAuthToolRuntime,
    private readonly appleDeveloper?: AppleDeveloperToolRuntime,
    private readonly coordinator?: CoordinatorToolRuntime,
    private readonly state?: ToolStateRuntime,
    private readonly signal?: AbortSignal
  ) {}

  public getToolUses(): ToolUseRecord[] {
    return [...this.toolUses];
  }

  public async listRepoFiles(options: { limit?: number; includeHidden?: boolean } = {}): Promise<string[]> {
    const entries = await this.runRegisteredTool<{ includeHidden?: boolean }, string[]>("repo.list-files", {
      includeHidden: options.includeHidden
    });
    return typeof options.limit === "number" ? entries.slice(0, options.limit) : entries;
  }

  public async readRepoText(relativePath: string): Promise<string> {
    return this.runRegisteredTool("repo.read-text", {
      path: relativePath
    });
  }

  public async listWorkspaceArtifacts(): Promise<string[]> {
    return this.runTool(
      "workspace.list-artifacts",
      "filesystem-read",
      this.run.workspacePath,
      [["filesystem:read"], ["search:read"]],
      async () => this.workspace.listArtifacts(this.run)
    );
  }

  public async readWorkspaceArtifact(relativePath: string): Promise<string> {
    return this.runTool(
      "workspace.read-artifact",
      "filesystem-read",
      relativePath,
      [["filesystem:read"], ["search:read"]],
      async () => this.workspace.readArtifact(this.run, relativePath)
    );
  }

  public async writeWorkspaceArtifact(relativePath: string, content: string): Promise<string> {
    return this.runTool(
      "workspace.write-artifact",
      "workspace-write",
      relativePath,
      [["workspace-write"], ["filesystem:workspace-write"]],
      async () => {
        await this.workspace.writeArtifact(this.run, relativePath, content);
        this.trace.record(this.run.id, TRACE_EVENT.artifactWritten, "workspace", { path: relativePath }, this.task.id);
        return relativePath;
      }
    );
  }

  public async runVerifierCommand(
    command: string[],
    cwd = this.run.repoPath,
    options: { timeoutMs?: number; maxOutputBytes?: number } = {}
  ): Promise<VerifierResult> {
    return this.runRegisteredTool("repo.run-check", {
      command,
      cwd,
      timeoutMs: options.timeoutMs,
      maxOutputBytes: options.maxOutputBytes
    });
  }

  public async captureBrowserPage(input: BrowserCaptureInput): Promise<BrowserCaptureOutput> {
    return this.runRegisteredTool("browser.capture-page", input);
  }

  public async validateSecurityScope(input: SecurityScopeValidateInput): Promise<SecurityScopeValidateOutput> {
    return this.runRegisteredTool("security.scope-validate", input);
  }

  public async securityHttpProbe(input: SecurityHttpProbeInput): Promise<SecurityHttpProbeOutput> {
    return this.runRegisteredTool("security.http-probe", input);
  }

  public async securityHeaderCheck(input: SecurityHeaderCheckInput): Promise<SecurityHeaderCheckOutput> {
    return this.runRegisteredTool("security.header-check", input);
  }

  public async securityCorsCheck(input: SecurityCorsCheckInput): Promise<SecurityCorsCheckOutput> {
    return this.runRegisteredTool("security.cors-check", input);
  }

  public async securitySecretScan(input: SecuritySecretScanInput): Promise<SecuritySecretScanOutput> {
    return this.runRegisteredTool("security.secret-scan", input);
  }

  public async searchWeb(query: string, limit = 5): Promise<WebSearchResult[]> {
    return this.runRegisteredTool("web.search", {
      query,
      limit
    });
  }

  public async fetchWebDocument(url: string): Promise<WebDocument> {
    return this.runRegisteredTool("web.fetch", {
      url
    });
  }

  public async extractCitation(document: WebDocument): Promise<CitationRecord> {
    return this.runRegisteredTool("citation.extract", document);
  }

  public async ingestResearchSource(input: ResearchIngestSourceInput): Promise<ResearchIngestSourceOutput> {
    return this.runRegisteredTool("research.ingest-source", input);
  }

  public async writeRepoText(relativePath: string, content: string, rationale?: string): Promise<string> {
    return this.runRegisteredTool("repo.write-text", {
      path: relativePath,
      content,
      rationale
    });
  }

  public async diffRepo(paths?: string[]): Promise<string> {
    return this.runRegisteredTool("repo.diff", {
      paths
    });
  }

  public requestExternalWriteIntent(target: string, summary: string): void {
    this.ensureAllowed(["external-write"]);
    const decision = this.policy.evaluate("external-write", {
      target,
      summary,
      taskId: this.task.id
    });
    const timestamp = nowIso();
    this.trace.record(
      this.run.id,
      TRACE_EVENT.policyEvaluated,
      this.task.role,
      this.policy.toAuditPayload(decision, {
        target,
        summary,
        taskId: this.task.id
      }),
      this.task.id
    );

    if (!decision.allowed) {
      this.toolUses.push({
        tool: "external.write-intent",
        actionType: "external-write",
        target,
        status: "failed",
        detail: decision.reason,
        timestamp
      });
      this.trace.record(
        this.run.id,
        TRACE_EVENT.policyDenied,
        this.task.role,
        {
          tool: "external.write-intent",
          actionType: "external-write",
          actionClass: decision.actionClass,
          riskLevel: decision.riskLevel,
          target,
          reason: decision.reason
        },
        this.task.id
      );
      throw new Error(decision.reason);
    }

    this.toolUses.push({
      tool: "external.write-intent",
      actionType: "external-write",
      target,
      status: "blocked",
      detail: summary,
      timestamp
    });
    this.trace.record(
      this.run.id,
      TRACE_EVENT.toolBlocked,
      this.task.role,
      {
        tool: "external.write-intent",
        actionType: "external-write",
        target,
        summary,
        requiresApproval: decision.requiresApproval
      },
      this.task.id
    );
  }

  private async runTool<T>(
    tool: string,
    actionType: string,
    target: string,
    allowedTools: ToolAllowlistRequirement,
    operation: () => Promise<T>,
    approvalInput?: unknown,
    describeResult?: (result: T) => string
  ): Promise<T> {
    throwIfStopRequested(this.signal);
    this.ensureAllowed(allowedTools);
    const decision = this.policy.evaluate(actionType);
    this.trace.record(
      this.run.id,
      TRACE_EVENT.policyEvaluated,
      this.task.role,
      this.policy.toAuditPayload(decision, {
        target,
        taskId: this.task.id
      }),
      this.task.id
    );

    const profileDeniedReason = profilePolicyDenialReason(this.task, decision.actionClass, actionType);
    if (
      !decision.allowed ||
      profileDeniedReason ||
      (decision.requiresApproval && !this.hasApproval({ actionType, tool, target, input: approvalInput }))
    ) {
      const reason = !decision.allowed
        ? decision.reason
        : profileDeniedReason
          ? profileDeniedReason
        : `${decision.reason} Approval is required before this tool can proceed.`;
      const timestamp = nowIso();
      this.toolUses.push({
        tool,
        actionType,
        target,
        status: "blocked",
        detail: reason,
        timestamp
      });
      this.trace.record(
        this.run.id,
        !decision.allowed || profileDeniedReason ? TRACE_EVENT.policyDenied : TRACE_EVENT.toolBlocked,
        this.task.role,
        {
          tool,
          actionType,
          actionClass: decision.actionClass,
          riskLevel: decision.riskLevel,
          target,
          reason,
          profile: readProfilePermissionContext(this.task)
        },
        this.task.id
      );
      if (decision.allowed && decision.requiresApproval && !profileDeniedReason) {
        throw new ApprovalRequiredError(reason, { actionType, tool, target, input: approvalInput }, decision, this.task.id, this.task.role);
      }
      throw new Error(reason);
    }

    this.trace.record(
      this.run.id,
      TRACE_EVENT.toolCalled,
      this.task.role,
      {
        tool,
        actionType,
        actionClass: decision.actionClass,
        riskLevel: decision.riskLevel,
        target
      },
      this.task.id
    );

    try {
      const result = await operation();
      throwIfStopRequested(this.signal);
      const timestamp = nowIso();
      const detail = describeResult ? describeResult(result) : describeToolResult(result);
      const resultStatus = toolResultStatus(result);
      this.toolUses.push({
        tool,
        actionType,
        target,
        status: "completed",
        detail,
        timestamp
      });
      this.trace.record(
        this.run.id,
        TRACE_EVENT.toolCompleted,
        this.task.role,
        {
          tool,
          actionType,
          target,
          detail,
          ...(resultStatus ? { resultStatus } : {})
        },
        this.task.id
      );
      return result;
    } catch (error) {
      if (this.signal?.aborted) {
        throw new StopRequestedError();
      }
      const message = error instanceof Error ? error.message : String(error);
      const timestamp = nowIso();
      this.toolUses.push({
        tool,
        actionType,
        target,
        status: "failed",
        detail: message,
        timestamp
      });
      this.trace.record(
        this.run.id,
        TRACE_EVENT.toolFailed,
        this.task.role,
        {
          tool,
          actionType,
          target,
          error: message
        },
        this.task.id
      );
      throw error;
    }
  }

  private ensureAllowed(expected: ToolAllowlistRequirement): void {
    const alternatives = normalizeAllowlistRequirement(expected);
    if (alternatives.some((requiredTokens) => requiredTokens.every((tool) => this.task.toolAllowlist.includes(tool)))) {
      return;
    }

    const missingTokens = [...new Set(alternatives.flat())].filter((tool) => !this.task.toolAllowlist.includes(tool));
    throw new Error(
      `Task ${this.task.id} (${this.task.role}) cannot use ${describeAllowlistRequirement(alternatives)}. ` +
        `Missing: ${missingTokens.join(", ")}. Allowed: ${this.task.toolAllowlist.join(", ")}.`
    );
  }

  private async runRegisteredTool<Input, Output>(toolId: string, input: Input): Promise<Output> {
    const tool = this.registry.get<Input, Output>(toolId);
    assertToolRuntimeIsolationPolicy(tool);
    const context = {
      run: this.run,
      task: this.task,
      workspace: this.workspace,
      verifier: this.verifier,
      oauth: this.oauth,
      appleDeveloper: this.appleDeveloper,
      coordinator: this.coordinator,
      state: this.state,
      signal: this.signal
    };
    await tool.preApprovalValidate?.(input, context);
    return this.runTool(
      tool.id,
      tool.actionType,
      tool.target(input, context),
      tool.requiredAllowlist,
      async () =>
        tool.handler(input, context),
      input,
      tool.describeResult
    );
  }
}

function normalizeAllowlistRequirement(expected: ToolAllowlistRequirement): string[][] {
  if (expected.length === 0) {
    return [[]];
  }

  return Array.isArray(expected[0]) ? (expected as string[][]) : [expected as string[]];
}

function describeAllowlistRequirement(alternatives: string[][]): string {
  if (alternatives.length === 1) {
    return alternatives[0].join(", ");
  }

  return alternatives.map((tokens) => tokens.join(", ")).join(" or ");
}

export class LocalTaskExecutor implements TaskExecutor {
  public constructor(
    private readonly modelGateway: ModelGateway,
    private readonly policy: PolicyEngine,
    private readonly workspace: WorkspaceManager,
    private readonly trace: TraceStore,
    private readonly verifier: CommandVerifier,
    private readonly registry: ToolRegistry,
    private readonly hasApproval: (run: RunRecord, request: ApprovalToolRequest) => boolean,
    private readonly updateTask: (task: TaskContract) => void,
    private readonly liveModels = false,
    private readonly taskSessionHooks?: TaskSessionHooks,
    private readonly oauth?: OAuthToolRuntime,
    private readonly appleDeveloper?: AppleDeveloperToolRuntime,
    private readonly coordinator?: CoordinatorToolRuntime,
    private readonly state?: ToolStateRuntime,
    private readonly skillResolver?: () => Promise<SkillManifest[]>
  ) {}

  public async execute(
    run: RunRecord,
    task: TaskContract,
    handler: TaskHandler,
    options: TaskExecutionOptions = {}
  ): Promise<TaskExecutionResult> {
    throwIfStopRequested(options.signal);
    const taskSession = this.taskSessionHooks?.start(run, task);
    if (taskSession) {
      options.onTaskSessionStart?.(taskSession.sessionId);
    }

    if (taskSession && taskSession.guidance.length > 0) {
      task.inputs = {
        ...task.inputs,
        steeringGuidance: taskSession.guidance.map((event) => ({
          id: event.id,
          source: event.source,
          instruction: event.instruction,
          createdAt: event.createdAt
        }))
      };
    }

    task.status = "running";
    task.updatedAt = nowIso();
    this.updateTask(task);
    this.trace.record(
      run.id,
      TRACE_EVENT.taskDispatched,
      task.role,
      {
        objective: task.objective,
        expectedOutputs: task.expectedOutputs,
        tools: task.toolAllowlist
      },
      task.id
    );

    const tools = new ToolRuntime(
      run,
      task,
      this.policy,
      this.workspace,
      this.trace,
      this.verifier,
      this.registry,
      (request) => this.hasApproval(run, request),
      this.oauth,
      this.appleDeveloper,
      this.coordinator,
      this.state,
      options.signal
    );
    const skillDirectives = await resolveSkillPromptDirectives(task, this.skillResolver);
    const activeSkillIds = skillDirectives.map((skill) => skill.id);
    const model = new ModelRuntime(
      run,
      task,
      this.policy,
      this.trace,
      this.modelGateway,
      this.liveModels,
      taskSession?.contextPacketId && taskSession.contextPacketSha256
        ? {
            id: taskSession.contextPacketId,
            sha256: taskSession.contextPacketSha256
          }
        : undefined,
      skillDirectives,
      options.signal,
      taskSession?.sessionId
    );

    try {
      throwIfStopRequested(options.signal);
      assertTaskAllowlistWithinProfile(task, this.trace);
      const result = await handler({
        run,
        task,
        model,
        tools
      });
      throwIfStopRequested(options.signal);
      task.status = result.status;
      task.output = {
        summary: result.summary,
        artifacts: result.artifacts,
        findings: result.findings ?? [],
        activeSkillIds,
        modelCalls: model.getModelCalls(),
        toolUses: tools.getToolUses(),
        ...(result.metadata ?? {})
      };
      task.updatedAt = nowIso();
      this.updateTask(task);
      this.trace.record(
        run.id,
        result.status === "completed" ? TRACE_EVENT.taskCompleted : TRACE_EVENT.taskFailed,
        task.role,
        task.output,
        task.id
      );
      this.taskSessionHooks?.finish(run, task);
      return result;
    } catch (error) {
      if (error instanceof StopRequestedError || options.signal?.aborted) {
        task.status = "failed";
        task.output = {
          summary: "Task stopped by operator.",
          artifacts: [],
          findings: [],
          activeSkillIds,
          modelCalls: model.getModelCalls(),
          toolUses: tools.getToolUses()
        };
        task.updatedAt = nowIso();
        this.updateTask(task);
        this.trace.record(run.id, TRACE_EVENT.taskFailed, task.role, task.output, task.id);
        this.taskSessionHooks?.finish(run, task, {
          sessionStatus: "canceled"
        });
        throw new StopRequestedError();
      }
      const message = error instanceof Error ? error.message : String(error);
      const approvalRequired = error instanceof ApprovalRequiredError;
      task.status = "failed";
      task.output = {
        summary: message,
        artifacts: [],
        findings: [message],
        activeSkillIds,
        modelCalls: model.getModelCalls(),
        toolUses: tools.getToolUses(),
        ...(approvalRequired
          ? {
              approvalRequired: {
                actionType: error.request.actionType,
                tool: error.request.tool,
                target: error.request.target,
                actionClass: error.decision.actionClass,
                riskLevel: error.decision.riskLevel
              }
            }
          : {})
      };
      task.updatedAt = nowIso();
      this.updateTask(task);
      this.trace.record(run.id, TRACE_EVENT.taskFailed, task.role, task.output, task.id);
      this.taskSessionHooks?.finish(run, task, {
        sessionStatus: approvalRequired ? "blocked" : "failed"
      });
      throw error;
    }
  }
}

function assertTaskAllowlistWithinProfile(task: TaskContract, trace: TraceStore): void {
  const profile = readProfilePermissionContext(task);
  if (!profile.toolAllowlist || profile.toolAllowlist.length === 0) {
    return;
  }

  const disallowed = task.toolAllowlist.filter((tool) => !profile.toolAllowlist!.includes(tool));
  if (disallowed.length === 0) {
    return;
  }

  const reason = `Task ${task.id} (${task.role}) requests tool token(s) outside active profile allowlist: ${disallowed.join(", ")}.`;
  trace.record(task.runId, TRACE_EVENT.policyDenied, task.role, {
    taskId: task.id,
    role: task.role,
    requestedTools: task.toolAllowlist,
    disallowedTools: disallowed,
    profile,
    reason
  }, task.id);
  throw new Error(reason);
}

async function resolveSkillPromptDirectives(
  task: TaskContract,
  skillResolver?: () => Promise<SkillManifest[]>
): Promise<SkillPromptDirective[]> {
  const skillIds = readProfilePermissionContext(task).skillIds ?? [];
  if (skillIds.length === 0 || !skillResolver) {
    return [];
  }

  const requested = new Set(skillIds);
  const manifests = await skillResolver();
  return manifests
    .filter((skill) => requested.has(skill.id))
    .sort((left, right) => left.id.localeCompare(right.id))
    .map(skillPromptDirectiveFromManifest);
}

function throwIfStopRequested(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new StopRequestedError();
  }
}

interface ModelCallDeadline {
  signal: AbortSignal;
  timeoutMs: number;
  promptKind: string;
  startedAt: number;
  lastActivityAt: () => number;
  markActivity: () => void;
  abort: () => void;
  dispose: () => void;
}

function modelCallDeadline(promptKind: string, parentSignal?: AbortSignal): ModelCallDeadline {
  const timeoutMs = configuredModelTimeoutMs();
  const controller = new AbortController();
  const startedAt = Date.now();
  let lastActivityAt = startedAt;
  const abort = () => controller.abort();
  if (parentSignal?.aborted) {
    abort();
  } else {
    parentSignal?.addEventListener("abort", abort, { once: true });
  }
  return {
    signal: controller.signal,
    timeoutMs,
    promptKind,
    startedAt,
    lastActivityAt: () => lastActivityAt,
    markActivity: () => {
      lastActivityAt = Date.now();
    },
    abort,
    dispose: () => parentSignal?.removeEventListener("abort", abort)
  };
}

async function withModelCallDeadline<T>(
  promise: Promise<T>,
  deadline: ModelCallDeadline,
  onStillActive?: (event: { elapsedMs: number; lastActivityMs: number; timeoutMs: number }) => void
): Promise<T> {
  let idleTimedOut = false;
  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<T>((_, reject) => {
    let lastCheckAt = deadline.startedAt;
    const check = () => {
      const now = Date.now();
      const lastActivityAt = deadline.lastActivityAt();
      if (lastActivityAt <= lastCheckAt) {
        idleTimedOut = true;
        deadline.abort();
        reject(new Error(`Model call ${deadline.promptKind} timed out after ${deadline.timeoutMs}ms without observable activity.`));
        return;
      }
      onStillActive?.({
        elapsedMs: now - deadline.startedAt,
        lastActivityMs: now - lastActivityAt,
        timeoutMs: deadline.timeoutMs
      });
      lastCheckAt = now;
      timer = setTimeout(check, deadline.timeoutMs);
    };
    timer = setTimeout(check, deadline.timeoutMs);
  });
  promise.catch(() => undefined);
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
    if (idleTimedOut) {
      deadline.abort();
    }
  }
}

function configuredModelTimeoutMs(): number {
  const raw = Number(process.env.AGENT_HARNESS_MODEL_TIMEOUT_MS ?? 300000);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 300000;
}

function assertProfileAllowsPolicyClass(
  task: TaskContract,
  actionClass: string,
  context: {
    runId: string;
    taskId: string;
    trace: TraceStore;
    actor: string;
    target: string;
    actionType: string;
  }
): void {
  const reason = profilePolicyDenialReason(task, actionClass, context.actionType);
  if (!reason) {
    return;
  }

  context.trace.record(context.runId, TRACE_EVENT.policyDenied, context.actor, {
    taskId: context.taskId,
    role: task.role,
    actionType: context.actionType,
    actionClass,
    target: context.target,
    profile: readProfilePermissionContext(task),
    reason
  }, context.taskId);
  throw new Error(reason);
}

function profilePolicyDenialReason(task: TaskContract, actionClass: string, actionType: string): string | undefined {
  const profile = readProfilePermissionContext(task);
  if (!profile.allowedPolicyClasses || profile.allowedPolicyClasses.length === 0) {
    return undefined;
  }

  if (profile.allowedPolicyClasses.includes(actionClass)) {
    return undefined;
  }

  return `Task ${task.id} (${task.role}) cannot use ${actionType}; active profile does not allow policy class ${actionClass}.`;
}

function hashModelText(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function structuredOutputWarnings(diagnostics: StructuredOutputDiagnostic[], cleanupWarning?: string): string[] | undefined {
  const warnings = [
    ...diagnostics.map((diagnostic, index) =>
      `Structured output attempt ${index + 1} failed validation: ${diagnostic.error}; diagnostic artifact: ${diagnostic.artifactPath}; responseHash: ${diagnostic.responseHash}`
    ),
    ...(cleanupWarning ? [cleanupWarning] : [])
  ];
  return warnings.length > 0 ? warnings : undefined;
}

function buildStructuredOutputRepairPrompt(input: {
  originalUserPrompt: string;
  error: string;
  previousOutput: string;
}): string {
  return [
    input.originalUserPrompt,
    "",
    "Structured output correction required:",
    `The previous response failed JSON parsing or schema validation: ${input.error}`,
    "Return only corrected JSON for the original request. Do not include markdown, prose, or invented facts.",
    "",
    "Previous invalid output excerpt:",
    truncateForRepairPrompt(input.previousOutput)
  ].join("\n");
}

function truncateForRepairPrompt(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 4000) {
    return trimmed;
  }
  return `${trimmed.slice(0, 2000)}\n...\n${trimmed.slice(-2000)}`;
}

function safeArtifactSlug(value: string): string {
  const slug = value.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return slug || "model-output";
}

function readEffectiveRoutingDecision(run: RunRecord): RunRecord["modelRoutingDecision"] | undefined {
  const decision = run.modelRoutingDecision;
  if (!decision) {
    return undefined;
  }
  if (run.workerProvider !== decision.selectedProvider || run.workerModel !== decision.selectedModel) {
    return undefined;
  }
  return decision;
}

function readProfilePermissionContext(task: TaskContract): {
  role: string;
  toolAllowlist?: string[];
  approvalPolicyClass?: string;
  allowedPolicyClasses?: string[];
  skillIds?: string[];
} {
  const raw = task.inputs.agentProfile;
  if (typeof raw !== "object" || raw === null) {
    return {
      role: task.role
    };
  }

  const profile = raw as Record<string, unknown>;
  return {
    role: typeof profile.role === "string" ? profile.role : task.role,
    toolAllowlist: Array.isArray(profile.toolAllowlist)
      ? profile.toolAllowlist.filter((item): item is string => typeof item === "string")
      : undefined,
    approvalPolicyClass: typeof profile.approvalPolicyClass === "string" ? profile.approvalPolicyClass : undefined,
    allowedPolicyClasses: Array.isArray(profile.allowedPolicyClasses)
      ? profile.allowedPolicyClasses.filter((item): item is string => typeof item === "string")
      : undefined,
    skillIds: Array.isArray(profile.skillIds) ? profile.skillIds.filter((item): item is string => typeof item === "string") : undefined
  };
}

function appendSteeringGuidance(
  userPrompt: string,
  guidance: Array<{ source: string; instruction: string; createdAt: string }>
): string {
  if (guidance.length === 0) {
    return userPrompt;
  }

  return [
    userPrompt,
    "",
    "Steering guidance to apply at this execution boundary:",
    ...guidance.map((event) => `- ${event.source} at ${event.createdAt}: ${event.instruction}`)
  ].join("\n");
}

function summarizeModelPayload(payload: unknown): string {
  if (Array.isArray(payload)) {
    return `${payload.length} item(s)`;
  }

  if (typeof payload === "object" && payload !== null) {
    return `${Object.keys(payload).length} field(s)`;
  }

  return String(payload);
}

function describeToolResult(value: unknown): string {
  if (Array.isArray(value)) {
    return `${value.length} item(s)`;
  }

  if (typeof value === "string") {
    return `${value.length} char(s)`;
  }

  if (typeof value === "object" && value !== null) {
    return Object.keys(value).join(", ") || "object";
  }

  return String(value);
}

function toolResultStatus(value: unknown): string | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const status = (value as { status?: unknown }).status;
  return typeof status === "string" && status.trim() ? status.trim() : undefined;
}

function lastNonEmptyLine(value: string): string {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .at(-1)
    ?.slice(0, 500) ?? "";
}

function isBenignModelRuntimeNoise(value: string): boolean {
  return (
    /WARN\s+codex_core_plugins::manifest: ignoring interface\.defaultPrompt: maximum of 3 prompts is supported/.test(value) ||
    /WARN\s+codex_core_plugins::manifest: ignoring interface\.defaultPrompt: prompt must be at most 128 characters/.test(value)
  );
}
