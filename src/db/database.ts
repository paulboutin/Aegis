import fs from "node:fs";
import path from "node:path";

import Database from "better-sqlite3";

import {
  PlannerArtifactRecord,
  PlannerArtifactStatus,
  PlannerConflictSuppression,
  PlannerRefreshRun,
  PlannerSettings,
  PlannerSource,
  PlannerSourceStateRecord,
  PlannerTask,
  PlannerTaskState,
  plannerArtifactRecordSchema,
  plannerConflictSuppressionSchema,
  plannerRefreshRunSchema,
  plannerSettingsSchema,
  plannerSourceStateRecordSchema,
  plannerTaskSchema
} from "../planner/contracts";
import {
  approvalEvidenceSchema,
  automationTriggerSchema,
  coordinatorActionPlanSchema,
  coordinatorDesignDocRecordSchema,
  coordinatorExecutionGraphRecordSchema,
  coordinatorGitOperationRecordSchema,
  coordinatorPlanRecordSchema,
  coordinatorToolCallSchema,
  coordinatorToolResultSchema,
  policyDecisionSchema,
  taskBudgetSchema,
  taskEscalationRuleSchema,
  taskOutputSchema,
  taskVerifierConfigSchema,
  stageJobPayloadSchema,
  tracePayloadSchema
} from "../shared/contracts";
import {
  ApprovalCheckpoint,
  AgentProfileRecord,
  AgentProfileChangeRequest,
  AutomationDefinition,
  AutomationEvent,
  AutomationRunLink,
  AudioEvent,
  AudioSession,
  CapabilityRecord,
  ContextPacket,
  CoordinatorTurnTranscript,
  CoordinatorDesignDocRecord,
  CoordinatorExecutionGraphRecord,
  CoordinatorPlanRecord,
  CoordinatorReport,
  ConversationEvent,
  ConversationRuntimeEvent,
  ConversationSession,
  DelegationPlan,
  EvaluationResult,
  JobRecord,
  MemoryCandidate,
  MemoryRecord,
  MemoryReviewReport,
  ModelRoutingPolicy,
  NotificationState,
  OAuthConnectorAccount,
  PlaidAccount,
  PlaidConnection,
  PlaidConnectorConfig,
  PlaidItem,
  PolicyDecision,
  ProviderHealthCheckRecord,
  ProjectContextDocument,
  RunRecord,
  SavedWorkflow,
  SecretRecord,
  SteeringEvent,
  TaskContract,
  TaskSession,
  TraceEvent
} from "../shared/types";

type SqlValue = string | number | null;

const FOUNDATION_SCHEMA_MIGRATION_ID = "0001_foundation_schema";

function parseJson<T>(value: string): T {
  return JSON.parse(value) as T;
}

function normalizeListLimit(value: number | undefined, defaultLimit: number, maxLimit: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return defaultLimit;
  }

  return Math.max(1, Math.min(maxLimit, Math.trunc(value)));
}

export class HarnessDatabase {
  private readonly db: Database.Database;

  public constructor(dbPath: string, options: { readonly?: boolean } = {}) {
    if (!options.readonly) {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new Database(dbPath, options.readonly ? { readonly: true, fileMustExist: true } : undefined);
    this.db.pragma("foreign_keys = ON");
    if (!options.readonly) {
      this.db.pragma("journal_mode = WAL");
      this.migrate();
    }
  }

  public close(): void {
    this.db.close();
  }

  public transaction<T>(operation: () => T): T {
    return this.db.transaction(operation)();
  }

  public listSchemaMigrations(): Array<{ id: string; appliedAt: string; description: string }> {
    const rows = this.db
      .prepare("SELECT * FROM schema_migrations ORDER BY applied_at ASC, id ASC")
      .all() as Record<string, SqlValue>[];

    return rows.map((row) => ({
      id: String(row.id),
      appliedAt: String(row.applied_at),
      description: String(row.description)
    }));
  }

  public foreignKeysEnabled(): boolean {
    const row = this.db.prepare("PRAGMA foreign_keys").get() as { foreign_keys: number } | undefined;
    return Number(row?.foreign_keys ?? 0) === 1;
  }

  public upsertCapabilityRecord(record: CapabilityRecord): void {
    this.db
      .prepare(
        `INSERT INTO capability_records (
          id, kind, name, version, state, source, description, policy_classes_json, profile_ids_json,
          tool_allowlist_json, owner, risk_level, requires_review, review_status, reviewed_at, reviewer, review_notes_json,
          required_inputs_json, smoke_status, smoke_command_json, last_smoke_at, last_failure, isolation_boundary,
          metadata_json, created_at, updated_at
        ) VALUES (
          @id, @kind, @name, @version, @state, @source, @description, @policyClassesJson, @profileIdsJson,
          @toolAllowlistJson, @owner, @riskLevel, @requiresReview, @reviewStatus, @reviewedAt, @reviewer, @reviewNotesJson,
          @requiredInputsJson, @smokeStatus, @smokeCommandJson, @lastSmokeAt, @lastFailure, @isolationBoundary,
          @metadataJson, @createdAt, @updatedAt
        )
        ON CONFLICT(id) DO UPDATE SET
          kind = @kind,
          name = @name,
          version = @version,
          state = @state,
          source = @source,
          description = @description,
          policy_classes_json = @policyClassesJson,
          profile_ids_json = @profileIdsJson,
          tool_allowlist_json = @toolAllowlistJson,
          owner = @owner,
          risk_level = @riskLevel,
          requires_review = @requiresReview,
          review_status = @reviewStatus,
          reviewed_at = @reviewedAt,
          reviewer = @reviewer,
          review_notes_json = @reviewNotesJson,
          required_inputs_json = @requiredInputsJson,
          smoke_status = @smokeStatus,
          smoke_command_json = @smokeCommandJson,
          last_smoke_at = @lastSmokeAt,
          last_failure = @lastFailure,
          isolation_boundary = @isolationBoundary,
          metadata_json = @metadataJson,
          updated_at = @updatedAt`
      )
      .run(serializeCapabilityRecord(record));
  }

  public getCapabilityRecord(id: string): CapabilityRecord | undefined {
    const row = this.db.prepare("SELECT * FROM capability_records WHERE id = ?").get(id) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapCapabilityRecord(row) : undefined;
  }

  public listCapabilityRecords(filters: { kind?: string; state?: string } = {}): CapabilityRecord[] {
    const clauses: string[] = [];
    const params: Record<string, SqlValue> = {};
    if (filters.kind) {
      clauses.push("kind = @kind");
      params.kind = filters.kind;
    }
    if (filters.state) {
      clauses.push("state = @state");
      params.state = filters.state;
    }

    const rows = this.db
      .prepare(`SELECT * FROM capability_records${clauses.length > 0 ? ` WHERE ${clauses.join(" AND ")}` : ""} ORDER BY kind ASC, id ASC`)
      .all(params) as Record<string, SqlValue>[];

    return rows.map(mapCapabilityRecord);
  }

  public createRun(run: RunRecord): void {
    this.db
      .prepare(
        `INSERT INTO runs (
          id, workflow_template_id, worker_provider, worker_model, status, current_stage, goal, workspace_path, repo_path,
          verifier_command_json, request_external_write, model_routing_decision_json, repair_count, display_name, created_at, updated_at
        ) VALUES (
          @id, @workflowTemplateId, @workerProvider, @workerModel, @status, @currentStage, @goal, @workspacePath, @repoPath,
          @verifierCommandJson, @requestExternalWrite, @modelRoutingDecisionJson, @repairCount, @displayName, @createdAt, @updatedAt
        )`
      )
      .run({
        id: run.id,
        workflowTemplateId: run.workflowTemplateId,
        workerProvider: run.workerProvider,
        workerModel: run.workerModel ?? null,
        status: run.status,
        currentStage: run.currentStage,
        goal: run.goal,
        workspacePath: run.workspacePath,
        repoPath: run.repoPath,
        verifierCommandJson: JSON.stringify(run.verifierCommand),
        requestExternalWrite: run.requestExternalWrite ? 1 : 0,
        modelRoutingDecisionJson: run.modelRoutingDecision ? JSON.stringify(run.modelRoutingDecision) : null,
        repairCount: run.repairCount,
        displayName: run.displayName,
        createdAt: run.createdAt,
        updatedAt: run.updatedAt
      });
  }

  public updateRun(run: RunRecord): void {
    this.db
      .prepare(
        `UPDATE runs SET
          workflow_template_id = @workflowTemplateId,
          worker_provider = @workerProvider,
          worker_model = @workerModel,
          status = @status,
          current_stage = @currentStage,
          goal = @goal,
          workspace_path = @workspacePath,
          repo_path = @repoPath,
          verifier_command_json = @verifierCommandJson,
          request_external_write = @requestExternalWrite,
          model_routing_decision_json = @modelRoutingDecisionJson,
          repair_count = @repairCount,
          display_name = @displayName,
          updated_at = @updatedAt
        WHERE id = @id`
      )
      .run({
        id: run.id,
        workflowTemplateId: run.workflowTemplateId,
        workerProvider: run.workerProvider,
        workerModel: run.workerModel ?? null,
        status: run.status,
        currentStage: run.currentStage,
        goal: run.goal,
        workspacePath: run.workspacePath,
        repoPath: run.repoPath,
        verifierCommandJson: JSON.stringify(run.verifierCommand),
        requestExternalWrite: run.requestExternalWrite ? 1 : 0,
        modelRoutingDecisionJson: run.modelRoutingDecision ? JSON.stringify(run.modelRoutingDecision) : null,
        repairCount: run.repairCount,
        displayName: run.displayName,
        updatedAt: run.updatedAt
      });
  }

  public getRun(id: string): RunRecord | undefined {
    const row = this.db.prepare("SELECT * FROM runs WHERE id = ?").get(id) as
      | Record<string, SqlValue>
      | undefined;

    if (!row) {
      return undefined;
    }

    return mapRun(row);
  }

  public listRuns(): RunRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM runs WHERE display_name != '_archived' ORDER BY created_at DESC")
      .all() as Record<string, SqlValue>[];

    return rows.map(mapRun);
  }

  public listHistory(): RunRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM runs WHERE display_name = '_archived' ORDER BY updated_at DESC")
      .all() as Record<string, SqlValue>[];

    return rows.map(mapRun);
  }

  public createProviderHealthCheckRecord(record: ProviderHealthCheckRecord): void {
    this.db
      .prepare(
        `INSERT INTO provider_health_check_records (
          id, provider, status, readiness, configured, execution, execution_available,
          default_model, detail, credential_json, catalog_source, model_count,
          models_preview_json, last_checked_at, last_error, binary_path, created_at
        ) VALUES (
          @id, @provider, @status, @readiness, @configured, @execution, @executionAvailable,
          @defaultModel, @detail, @credentialJson, @catalogSource, @modelCount,
          @modelsPreviewJson, @lastCheckedAt, @lastError, @binaryPath, @createdAt
        )`
      )
      .run(serializeProviderHealthCheckRecord(record));
  }

  public listProviderHealthCheckRecords(filters: { provider?: string; limit?: number } = {}): ProviderHealthCheckRecord[] {
    const clauses: string[] = [];
    const params: Record<string, SqlValue> = {
      limit: normalizeListLimit(filters.limit, 20, 100)
    };

    if (filters.provider) {
      clauses.push("provider = @provider");
      params.provider = filters.provider;
    }

    const rows = this.db
      .prepare(
        `SELECT * FROM provider_health_check_records${
          clauses.length > 0 ? ` WHERE ${clauses.join(" AND ")}` : ""
        } ORDER BY last_checked_at DESC, created_at DESC LIMIT @limit`
      )
      .all(params) as Record<string, SqlValue>[];

    return rows.map(mapProviderHealthCheckRecord);
  }

  public upsertAutomationDefinition(definition: AutomationDefinition): void {
    this.db
      .prepare(
        `INSERT INTO automation_definitions (
          id, name, description, status, version, mode, trigger_json, workflow_template_id,
          request, worker_json, repo_path, verifier_command_json, request_external_write,
          approval_policy_class, created_at, updated_at
        ) VALUES (
          @id, @name, @description, @status, @version, @mode, @triggerJson, @workflowTemplateId,
          @request, @workerJson, @repoPath, @verifierCommandJson, @requestExternalWrite,
          @approvalPolicyClass, @createdAt, @updatedAt
        )
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          description = excluded.description,
          status = excluded.status,
          version = excluded.version,
          mode = excluded.mode,
          trigger_json = excluded.trigger_json,
          workflow_template_id = excluded.workflow_template_id,
          request = excluded.request,
          worker_json = excluded.worker_json,
          repo_path = excluded.repo_path,
          verifier_command_json = excluded.verifier_command_json,
          request_external_write = excluded.request_external_write,
          approval_policy_class = excluded.approval_policy_class,
          updated_at = excluded.updated_at`
      )
      .run({
        id: definition.id,
        name: definition.name,
        description: definition.description ?? null,
        status: definition.status,
        version: definition.version,
        mode: definition.mode,
        triggerJson: JSON.stringify(definition.trigger),
        workflowTemplateId: definition.workflowTemplateId,
        request: definition.request,
        workerJson: JSON.stringify(definition.worker ?? null),
        repoPath: definition.repoPath,
        verifierCommandJson: JSON.stringify(definition.verifierCommand),
        requestExternalWrite: definition.requestExternalWrite ? 1 : 0,
        approvalPolicyClass: definition.approvalPolicyClass,
        createdAt: definition.createdAt,
        updatedAt: definition.updatedAt
      });
  }

  public getAutomationDefinition(id: string): AutomationDefinition | undefined {
    const row = this.db.prepare("SELECT * FROM automation_definitions WHERE id = ?").get(id) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapAutomationDefinition(row) : undefined;
  }

  public listAutomationDefinitions(filters: { status?: string } = {}): AutomationDefinition[] {
    const rows = filters.status
      ? (this.db
          .prepare("SELECT * FROM automation_definitions WHERE status = ? ORDER BY updated_at DESC")
          .all(filters.status) as Record<string, SqlValue>[])
      : (this.db
          .prepare("SELECT * FROM automation_definitions ORDER BY updated_at DESC")
          .all() as Record<string, SqlValue>[]);

    return rows.map(mapAutomationDefinition);
  }

  public deleteAutomationDefinition(id: string): boolean {
    const result = this.db.transaction((automationId: string) => {
      this.db.prepare("DELETE FROM automation_runs WHERE automation_id = ?").run(automationId);
      this.db.prepare("DELETE FROM automation_events WHERE automation_id = ?").run(automationId);
      return this.db.prepare("DELETE FROM automation_definitions WHERE id = ?").run(automationId);
    })(id);
    return Number(result.changes) > 0;
  }

  public upsertSavedWorkflow(workflow: SavedWorkflow): void {
    this.db
      .prepare(
        `INSERT INTO saved_workflows (
          id, name, workflow_kind, draft_json, active, created_at, updated_at
        ) VALUES (
          @id, @name, @workflowKind, @draftJson, @active, @createdAt, @updatedAt
        )
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          workflow_kind = excluded.workflow_kind,
          draft_json = excluded.draft_json,
          active = excluded.active,
          updated_at = excluded.updated_at`
      )
      .run({
        id: workflow.id,
        name: workflow.name,
        workflowKind: workflow.workflowKind,
        draftJson: JSON.stringify(workflow.draft),
        active: workflow.active ? 1 : 0,
        createdAt: workflow.createdAt,
        updatedAt: workflow.updatedAt
      });
  }

  public getSavedWorkflow(id: string): SavedWorkflow | undefined {
    const row = this.db.prepare("SELECT * FROM saved_workflows WHERE id = ?").get(id) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapSavedWorkflow(row) : undefined;
  }

  public listSavedWorkflows(): SavedWorkflow[] {
    const rows = this.db
      .prepare("SELECT * FROM saved_workflows ORDER BY updated_at DESC")
      .all() as Record<string, SqlValue>[];

    return rows.map(mapSavedWorkflow);
  }

  public deleteSavedWorkflow(id: string): boolean {
    const result = this.db.prepare("DELETE FROM saved_workflows WHERE id = ?").run(id);
    return Number(result.changes) > 0;
  }

  public createAutomationEvent(event: AutomationEvent): void {
    this.db
      .prepare(
        `INSERT INTO automation_events (
          id, automation_id, type, message, run_id, metadata_json, created_at
        ) VALUES (
          @id, @automationId, @type, @message, @runId, @metadataJson, @createdAt
        )`
      )
      .run({
        id: event.id,
        automationId: event.automationId,
        type: event.type,
        message: event.message,
        runId: event.runId ?? null,
        metadataJson: JSON.stringify(event.metadata),
        createdAt: event.createdAt
      });
  }

  public listAutomationEvents(automationId: string): AutomationEvent[] {
    const rows = this.db
      .prepare("SELECT * FROM automation_events WHERE automation_id = ? ORDER BY created_at ASC")
      .all(automationId) as Record<string, SqlValue>[];

    return rows.map(mapAutomationEvent);
  }

  public createAutomationRunLink(link: AutomationRunLink): void {
    this.db
      .prepare(
        `INSERT INTO automation_runs (
          id, automation_id, run_id, trigger_type, trigger_source, created_at
        ) VALUES (
          @id, @automationId, @runId, @triggerType, @triggerSource, @createdAt
        )`
      )
      .run({
        id: link.id,
        automationId: link.automationId,
        runId: link.runId,
        triggerType: link.triggerType,
        triggerSource: link.triggerSource,
        createdAt: link.createdAt
      });
  }

  public listAutomationRuns(automationId: string): AutomationRunLink[] {
    const rows = this.db
      .prepare("SELECT * FROM automation_runs WHERE automation_id = ? ORDER BY created_at DESC")
      .all(automationId) as Record<string, SqlValue>[];

    return rows.map(mapAutomationRunLink);
  }

  public archiveRun(id: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare("UPDATE runs SET display_name = '_archived', updated_at = ? WHERE id = ?")
      .run(now, id);
  }

  public deleteRun(id: string): void {
    this.db.prepare("DELETE FROM runs WHERE id = ?").run(id);
  }

  public deleteRunRecords(id: string): void {
    this.transaction(() => {
      this.db.prepare("UPDATE conversation_sessions SET active_run_id = NULL WHERE active_run_id = ?").run(id);
      for (const table of [
        "automation_events",
        "automation_runs",
        "conversation_events",
        "conversation_runtime_events",
        "context_packets",
        "delegation_plans",
        "memory_candidates",
        "memory_records",
        "project_context_documents",
        "task_sessions",
        "steering_events",
        "coordinator_reports",
        "jobs",
        "approvals",
        "evaluations",
        "trace_events",
        "tasks"
      ]) {
        this.db.prepare(`DELETE FROM ${table} WHERE run_id = ?`).run(id);
      }
      this.db.prepare("DELETE FROM runs WHERE id = ?").run(id);
    });
  }

  public createTask(task: TaskContract): void {
    this.db
      .prepare(
        `INSERT INTO tasks (
          id, run_id, role, objective, inputs_json, expected_outputs_json, tool_allowlist_json,
          budget_json, verifier_json, stop_conditions_json, escalation_rules_json, status,
          output_json, created_at, updated_at
        ) VALUES (
          @id, @runId, @role, @objective, @inputsJson, @expectedOutputsJson, @toolAllowlistJson,
          @budgetJson, @verifierJson, @stopConditionsJson, @escalationRulesJson, @status,
          @outputJson, @createdAt, @updatedAt
        )`
      )
      .run(serializeTask(task));
  }

  public updateTask(task: TaskContract): void {
    this.db
      .prepare(
        `UPDATE tasks SET
          role = @role,
          objective = @objective,
          inputs_json = @inputsJson,
          expected_outputs_json = @expectedOutputsJson,
          tool_allowlist_json = @toolAllowlistJson,
          budget_json = @budgetJson,
          verifier_json = @verifierJson,
          stop_conditions_json = @stopConditionsJson,
          escalation_rules_json = @escalationRulesJson,
          status = @status,
          output_json = @outputJson,
          updated_at = @updatedAt
        WHERE id = @id`
      )
      .run(serializeTask(task));
  }

  public upsertAgentProfile(profile: AgentProfileRecord): void {
    this.db
      .prepare(
        `INSERT INTO agent_profiles (
          id, role, label, description, status, source, version, workflow_template_id,
          provider, model, prompt_profile, tool_allowlist_json, approval_policy_class,
          skill_ids_json, allowed_policy_classes_json, metadata_json, created_at, updated_at
        ) VALUES (
          @id, @role, @label, @description, @status, @source, @version, @workflowTemplateId,
          @provider, @model, @promptProfile, @toolAllowlistJson, @approvalPolicyClass,
          @skillIdsJson, @allowedPolicyClassesJson, @metadataJson, @createdAt, @updatedAt
        )
        ON CONFLICT(id) DO UPDATE SET
          role = excluded.role,
          label = excluded.label,
          description = excluded.description,
          status = excluded.status,
          source = excluded.source,
          version = excluded.version,
          workflow_template_id = excluded.workflow_template_id,
          provider = excluded.provider,
          model = excluded.model,
          prompt_profile = excluded.prompt_profile,
          tool_allowlist_json = excluded.tool_allowlist_json,
          approval_policy_class = excluded.approval_policy_class,
          skill_ids_json = excluded.skill_ids_json,
          allowed_policy_classes_json = excluded.allowed_policy_classes_json,
          metadata_json = excluded.metadata_json,
          updated_at = excluded.updated_at`
      )
      .run(serializeAgentProfileRecord(profile));
  }

  public listAgentProfiles(filters: {
    role?: string;
    status?: string;
    workflowTemplateId?: string;
  } = {}): AgentProfileRecord[] {
    const conditions: string[] = [];
    const params: Record<string, string> = {};

    if (filters.role) {
      conditions.push("role = @role");
      params.role = filters.role;
    }
    if (filters.status) {
      conditions.push("status = @status");
      params.status = filters.status;
    }
    if (filters.workflowTemplateId) {
      conditions.push("workflow_template_id = @workflowTemplateId");
      params.workflowTemplateId = filters.workflowTemplateId;
    }

    const sql = `SELECT * FROM agent_profiles${conditions.length > 0 ? ` WHERE ${conditions.join(" AND ")}` : ""} ORDER BY source ASC, workflow_template_id ASC, role ASC, id ASC`;
    const rows = this.db.prepare(sql).all(params) as Record<string, SqlValue>[];
    return rows.map(mapAgentProfileRecord);
  }

  public getAgentProfile(id: string): AgentProfileRecord | undefined {
    const row = this.db.prepare("SELECT * FROM agent_profiles WHERE id = ?").get(id) as Record<string, SqlValue> | undefined;
    return row ? mapAgentProfileRecord(row) : undefined;
  }

  public deleteAgentProfile(id: string): void {
    this.db.prepare("DELETE FROM agent_profiles WHERE id = ?").run(id);
  }

  public findAgentProfileForTask(workflowTemplateId: string, role: string): AgentProfileRecord | undefined {
    const row = this.db
      .prepare(
        `SELECT * FROM agent_profiles
         WHERE status = 'active' AND role = ? AND (workflow_template_id = ? OR workflow_template_id IS NULL)
         ORDER BY
           CASE
             WHEN workflow_template_id = ? AND source = 'user' THEN 0
             WHEN workflow_template_id = ? AND source = 'workflow-template' THEN 1
             WHEN workflow_template_id IS NULL AND source = 'user' THEN 2
             WHEN workflow_template_id IS NULL AND source = 'builtin' THEN 3
             ELSE 4
           END,
           id ASC
         LIMIT 1`
      )
      .get(role, workflowTemplateId, workflowTemplateId, workflowTemplateId) as Record<string, SqlValue> | undefined;
    return row ? mapAgentProfileRecord(row) : undefined;
  }

  public createAgentProfileChangeRequest(request: AgentProfileChangeRequest): void {
    this.db
      .prepare(
        `INSERT INTO agent_profile_change_requests (
          id, target_profile_id, proposed_profile_json, status, requested_by, reason,
          reviewer_note, timestamps_json
        ) VALUES (
          @id, @targetProfileId, @proposedProfileJson, @status, @requestedBy, @reason,
          @reviewerNote, @timestampsJson
        )`
      )
      .run(serializeAgentProfileChangeRequest(request));
  }

  public updateAgentProfileChangeRequest(request: AgentProfileChangeRequest): void {
    this.db
      .prepare(
        `UPDATE agent_profile_change_requests SET
          target_profile_id = @targetProfileId,
          proposed_profile_json = @proposedProfileJson,
          status = @status,
          requested_by = @requestedBy,
          reason = @reason,
          reviewer_note = @reviewerNote,
          timestamps_json = @timestampsJson
        WHERE id = @id`
      )
      .run(serializeAgentProfileChangeRequest(request));
  }

  public getAgentProfileChangeRequest(id: string): AgentProfileChangeRequest | undefined {
    const row = this.db.prepare("SELECT * FROM agent_profile_change_requests WHERE id = ?").get(id) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapAgentProfileChangeRequest(row) : undefined;
  }

  public listAgentProfileChangeRequests(filters: { status?: string; targetProfileId?: string } = {}): AgentProfileChangeRequest[] {
    const conditions: string[] = [];
    const params: Record<string, string> = {};

    if (filters.status) {
      conditions.push("status = @status");
      params.status = filters.status;
    }
    if (filters.targetProfileId) {
      conditions.push("target_profile_id = @targetProfileId");
      params.targetProfileId = filters.targetProfileId;
    }

    const rows = this.db
      .prepare(
        `SELECT * FROM agent_profile_change_requests${conditions.length > 0 ? ` WHERE ${conditions.join(" AND ")}` : ""} ORDER BY json_extract(timestamps_json, '$.requestedAt') DESC`
      )
      .all(params) as Record<string, SqlValue>[];

    return rows.map(mapAgentProfileChangeRequest);
  }

  public listTasks(runId: string): TaskContract[] {
    const rows = this.db
      .prepare("SELECT * FROM tasks WHERE run_id = ? ORDER BY created_at ASC")
      .all(runId) as Record<string, SqlValue>[];

    return rows.map(mapTask);
  }

  public getLatestTask(runId: string, role: string): TaskContract | undefined {
    const row = this.db
      .prepare("SELECT * FROM tasks WHERE run_id = ? AND role = ? ORDER BY created_at DESC LIMIT 1")
      .get(runId, role) as Record<string, SqlValue> | undefined;

    return row ? mapTask(row) : undefined;
  }

  public createDelegationPlan(plan: DelegationPlan): void {
    this.db
      .prepare(
        `INSERT INTO delegation_plans (
          id, run_id, coordinator_profile_json, user_request, goal_interpretation, tasks_json,
          risks_json, approval_expectations_json, status, artifact_path, created_at, updated_at
        ) VALUES (
          @id, @runId, @coordinatorProfileJson, @userRequest, @goalInterpretation, @tasksJson,
          @risksJson, @approvalExpectationsJson, @status, @artifactPath, @createdAt, @updatedAt
        )`
      )
      .run({
        id: plan.id,
        runId: plan.runId,
        coordinatorProfileJson: JSON.stringify(plan.coordinatorProfile),
        userRequest: plan.userRequest,
        goalInterpretation: plan.goalInterpretation,
        tasksJson: JSON.stringify(plan.tasks),
        risksJson: JSON.stringify(plan.risks),
        approvalExpectationsJson: JSON.stringify(plan.approvalExpectations),
        status: plan.status,
        artifactPath: plan.artifactPath,
        createdAt: plan.createdAt,
        updatedAt: plan.updatedAt
      });
  }

  public updateDelegationPlan(plan: DelegationPlan): void {
    this.db
      .prepare(
        `UPDATE delegation_plans SET
          coordinator_profile_json = @coordinatorProfileJson,
          user_request = @userRequest,
          goal_interpretation = @goalInterpretation,
          tasks_json = @tasksJson,
          risks_json = @risksJson,
          approval_expectations_json = @approvalExpectationsJson,
          status = @status,
          artifact_path = @artifactPath,
          updated_at = @updatedAt
        WHERE id = @id`
      )
      .run({
        id: plan.id,
        coordinatorProfileJson: JSON.stringify(plan.coordinatorProfile),
        userRequest: plan.userRequest,
        goalInterpretation: plan.goalInterpretation,
        tasksJson: JSON.stringify(plan.tasks),
        risksJson: JSON.stringify(plan.risks),
        approvalExpectationsJson: JSON.stringify(plan.approvalExpectations),
        status: plan.status,
        artifactPath: plan.artifactPath,
        updatedAt: plan.updatedAt
      });
  }

  public getDelegationPlan(runId: string): DelegationPlan | undefined {
    const row = this.db.prepare("SELECT * FROM delegation_plans WHERE run_id = ? ORDER BY created_at DESC LIMIT 1").get(runId) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapDelegationPlan(row) : undefined;
  }

  public createConversationSession(session: ConversationSession): void {
    this.db
      .prepare(
        `INSERT INTO conversation_sessions (
          id, title, status, origin, conversation_type, project_path, project_name, project_kind, audio_provider, audio_model, audio_voice, active_run_id, created_at, updated_at
        ) VALUES (
          @id, @title, @status, @origin, @conversationType, @projectPath, @projectName, @projectKind, @audioProvider, @audioModel, @audioVoice, @activeRunId, @createdAt, @updatedAt
        )`
      )
      .run({
        id: session.id,
        title: session.title,
        status: session.status,
        origin: session.origin,
        conversationType: session.conversationType ?? null,
        projectPath: session.projectPath ?? null,
        projectName: session.projectName ?? null,
        projectKind: session.projectKind ?? null,
        audioProvider: session.audioProvider ?? null,
        audioModel: session.audioModel ?? null,
        audioVoice: session.audioVoice ?? null,
        activeRunId: session.activeRunId ?? null,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt
      });
  }

  public updateConversationSession(session: ConversationSession): void {
    this.db
      .prepare(
        `UPDATE conversation_sessions SET
          title = @title,
          status = @status,
          origin = @origin,
          conversation_type = @conversationType,
          project_path = @projectPath,
          project_name = @projectName,
          project_kind = @projectKind,
          audio_provider = @audioProvider,
          audio_model = @audioModel,
          audio_voice = @audioVoice,
          active_run_id = @activeRunId,
          updated_at = @updatedAt
        WHERE id = @id`
      )
      .run({
        id: session.id,
        title: session.title,
        status: session.status,
        origin: session.origin,
        conversationType: session.conversationType ?? null,
        projectPath: session.projectPath ?? null,
        projectName: session.projectName ?? null,
        projectKind: session.projectKind ?? null,
        audioProvider: session.audioProvider ?? null,
        audioModel: session.audioModel ?? null,
        audioVoice: session.audioVoice ?? null,
        activeRunId: session.activeRunId ?? null,
        updatedAt: session.updatedAt
      });
  }

  public getConversationSession(id: string): ConversationSession | undefined {
    const row = this.db.prepare("SELECT * FROM conversation_sessions WHERE id = ?").get(id) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapConversationSession(row) : undefined;
  }

  public listConversationSessions(): ConversationSession[] {
    const rows = this.db
      .prepare("SELECT * FROM conversation_sessions ORDER BY updated_at DESC")
      .all() as Record<string, SqlValue>[];

    return rows.map(mapConversationSession);
  }

  public createConversationEvent(event: ConversationEvent): void {
    this.db
      .prepare(
        `INSERT INTO conversation_events (
          id, conversation_id, source, type, content, run_id, task_session_id, metadata_json, created_at
        ) VALUES (
          @id, @conversationId, @source, @type, @content, @runId, @taskSessionId, @metadataJson, @createdAt
        )`
      )
      .run({
        id: event.id,
        conversationId: event.conversationId,
        source: event.source,
        type: event.type,
        content: event.content,
        runId: event.runId ?? null,
        taskSessionId: event.taskSessionId ?? null,
        metadataJson: JSON.stringify(event.metadata),
        createdAt: event.createdAt
      });
  }

  public updateConversationEventRunId(eventId: string, runId: string | undefined): void {
    this.db
      .prepare("UPDATE conversation_events SET run_id = ? WHERE id = ?")
      .run(runId ?? null, eventId);
  }

  public listConversationEvents(conversationId: string): ConversationEvent[] {
    const rows = this.db
      .prepare("SELECT * FROM conversation_events WHERE conversation_id = ? ORDER BY created_at ASC")
      .all(conversationId) as Record<string, SqlValue>[];

    return rows.map(mapConversationEvent);
  }

  public listConversationIdsForRun(runId: string): string[] {
    const rows = this.db
      .prepare(
        `SELECT id AS conversation_id FROM conversation_sessions WHERE active_run_id = ?
         UNION
         SELECT conversation_id FROM conversation_events WHERE run_id = ?`
      )
      .all(runId, runId) as Array<{ conversation_id: string }>;

    return rows.map((row) => String(row.conversation_id));
  }

  public createConversationRuntimeEvent(event: ConversationRuntimeEvent): void {
    this.db
      .prepare(
        `INSERT INTO conversation_runtime_events (
          id, conversation_id, run_id, task_session_id, coordinator_turn_id,
          kind, status, title, summary, payload_json, created_at
        ) VALUES (
          @id, @conversationId, @runId, @taskSessionId, @coordinatorTurnId,
          @kind, @status, @title, @summary, @payloadJson, @createdAt
        )`
      )
      .run({
        id: event.id,
        conversationId: event.conversationId,
        runId: event.runId ?? null,
        taskSessionId: event.taskSessionId ?? null,
        coordinatorTurnId: event.coordinatorTurnId ?? null,
        kind: event.kind,
        status: event.status,
        title: event.title,
        summary: event.summary,
        payloadJson: JSON.stringify(event.payload),
        createdAt: event.createdAt
      });
  }

  public listConversationRuntimeEventsAfterCursor(
    conversationId: string,
    cursor = 0,
    limit = 100
  ): Array<{ cursor: number; event: ConversationRuntimeEvent }> {
    const rows = this.db
      .prepare(
        `SELECT rowid AS cursor, * FROM conversation_runtime_events
         WHERE conversation_id = ? AND rowid > ?
         ORDER BY rowid ASC
         LIMIT ?`
      )
      .all(conversationId, Math.max(0, Math.trunc(cursor)), Math.max(1, Math.min(500, Math.trunc(limit)))) as Record<
      string,
      SqlValue
    >[];

    return rows.map((row) => ({
      cursor: Number(row.cursor),
      event: mapConversationRuntimeEvent(row)
    }));
  }

  public getLatestConversationRuntimeEventCursor(conversationId: string): number {
    const row = this.db
      .prepare("SELECT COALESCE(MAX(rowid), 0) AS cursor FROM conversation_runtime_events WHERE conversation_id = ?")
      .get(conversationId) as { cursor?: number | bigint } | undefined;
    return Number(row?.cursor ?? 0);
  }

  public createCoordinatorTurnTranscript(transcript: CoordinatorTurnTranscript): void {
    this.db
      .prepare(
        `INSERT INTO coordinator_turns (
          id, conversation_id, source_event_id, status, tool_calls_json, tool_results_json,
          action_plan_json, validation_errors_json, executed_action_ids_json, git_operations_json, created_at, updated_at
        ) VALUES (
          @id, @conversationId, @sourceEventId, @status, @toolCallsJson, @toolResultsJson,
          @actionPlanJson, @validationErrorsJson, @executedActionIdsJson, @gitOperationsJson, @createdAt, @updatedAt
        )`
      )
      .run(serializeCoordinatorTurnTranscript(transcript));
  }

  public updateCoordinatorTurnTranscript(transcript: CoordinatorTurnTranscript): void {
    this.db
      .prepare(
        `UPDATE coordinator_turns SET
          status = @status,
          tool_calls_json = @toolCallsJson,
          tool_results_json = @toolResultsJson,
          action_plan_json = @actionPlanJson,
          validation_errors_json = @validationErrorsJson,
          executed_action_ids_json = @executedActionIdsJson,
          git_operations_json = @gitOperationsJson,
          updated_at = @updatedAt
        WHERE id = @id`
      )
      .run(serializeCoordinatorTurnTranscript(transcript));
  }

  public getCoordinatorTurnTranscript(id: string): CoordinatorTurnTranscript | undefined {
    const row = this.db.prepare("SELECT * FROM coordinator_turns WHERE id = ?").get(id) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapCoordinatorTurnTranscript(row) : undefined;
  }

  public listCoordinatorTurnTranscripts(conversationId: string): CoordinatorTurnTranscript[] {
    const rows = this.db
      .prepare("SELECT * FROM coordinator_turns WHERE conversation_id = ? ORDER BY created_at ASC")
      .all(conversationId) as Record<string, SqlValue>[];

    return rows.map(mapCoordinatorTurnTranscript);
  }

  public upsertCoordinatorPlan(plan: CoordinatorPlanRecord): void {
    this.db
      .prepare(
        `INSERT INTO coordinator_plans (
          id, conversation_id, source_event_id, title, goal, summary, status, steps_json,
          assumptions_json, risks_json, notes_json, references_json, supersedes_plan_id, run_ids_json,
          created_at, updated_at
        ) VALUES (
          @id, @conversationId, @sourceEventId, @title, @goal, @summary, @status, @stepsJson,
          @assumptionsJson, @risksJson, @notesJson, @referencesJson, @supersedesPlanId, @runIdsJson,
          @createdAt, @updatedAt
        )
        ON CONFLICT(id) DO UPDATE SET
          conversation_id = excluded.conversation_id,
          source_event_id = excluded.source_event_id,
          title = excluded.title,
          goal = excluded.goal,
          summary = excluded.summary,
          status = excluded.status,
          steps_json = excluded.steps_json,
          assumptions_json = excluded.assumptions_json,
          risks_json = excluded.risks_json,
          notes_json = excluded.notes_json,
          references_json = excluded.references_json,
          supersedes_plan_id = excluded.supersedes_plan_id,
          run_ids_json = excluded.run_ids_json,
          updated_at = excluded.updated_at`
      )
      .run(serializeCoordinatorPlanRecord(plan));
  }

  public getCoordinatorPlan(id: string): CoordinatorPlanRecord | undefined {
    const row = this.db.prepare("SELECT * FROM coordinator_plans WHERE id = ?").get(id) as Record<string, SqlValue> | undefined;
    return row ? mapCoordinatorPlanRecord(row) : undefined;
  }

  public listCoordinatorPlans(conversationId: string): CoordinatorPlanRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM coordinator_plans WHERE conversation_id = ? ORDER BY created_at ASC")
      .all(conversationId) as Record<string, SqlValue>[];

    return rows.map(mapCoordinatorPlanRecord);
  }

  public upsertCoordinatorDesignDoc(doc: CoordinatorDesignDocRecord): void {
    this.db
      .prepare(
        `INSERT INTO coordinator_design_docs (
          id, conversation_id, source_event_id, title, summary, content, status,
          decisions_json, open_questions_json, notes_json, references_json,
          supersedes_design_doc_id, superseded_by_design_doc_id, created_at, updated_at
        ) VALUES (
          @id, @conversationId, @sourceEventId, @title, @summary, @content, @status,
          @decisionsJson, @openQuestionsJson, @notesJson, @referencesJson,
          @supersedesDesignDocId, @supersededByDesignDocId, @createdAt, @updatedAt
        )
        ON CONFLICT(id) DO UPDATE SET
          conversation_id = excluded.conversation_id,
          source_event_id = excluded.source_event_id,
          title = excluded.title,
          summary = excluded.summary,
          content = excluded.content,
          status = excluded.status,
          decisions_json = excluded.decisions_json,
          open_questions_json = excluded.open_questions_json,
          notes_json = excluded.notes_json,
          references_json = excluded.references_json,
          supersedes_design_doc_id = excluded.supersedes_design_doc_id,
          superseded_by_design_doc_id = excluded.superseded_by_design_doc_id,
          updated_at = excluded.updated_at`
      )
      .run(serializeCoordinatorDesignDocRecord(doc));
  }

  public getCoordinatorDesignDoc(id: string): CoordinatorDesignDocRecord | undefined {
    const row = this.db.prepare("SELECT * FROM coordinator_design_docs WHERE id = ?").get(id) as Record<string, SqlValue> | undefined;
    return row ? mapCoordinatorDesignDocRecord(row) : undefined;
  }

  public listCoordinatorDesignDocs(conversationId: string): CoordinatorDesignDocRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM coordinator_design_docs WHERE conversation_id = ? ORDER BY created_at ASC")
      .all(conversationId) as Record<string, SqlValue>[];

    return rows.map(mapCoordinatorDesignDocRecord);
  }

  public upsertCoordinatorExecutionGraph(graph: CoordinatorExecutionGraphRecord): void {
    this.db
      .prepare(
        `INSERT INTO coordinator_execution_graphs (
          id, conversation_id, source_event_id, design_doc_id, title, summary, status,
          nodes_json, notes_json, references_json, run_ids_json, created_at, updated_at
        ) VALUES (
          @id, @conversationId, @sourceEventId, @designDocId, @title, @summary, @status,
          @nodesJson, @notesJson, @referencesJson, @runIdsJson, @createdAt, @updatedAt
        )
        ON CONFLICT(id) DO UPDATE SET
          conversation_id = excluded.conversation_id,
          source_event_id = excluded.source_event_id,
          design_doc_id = excluded.design_doc_id,
          title = excluded.title,
          summary = excluded.summary,
          status = excluded.status,
          nodes_json = excluded.nodes_json,
          notes_json = excluded.notes_json,
          references_json = excluded.references_json,
          run_ids_json = excluded.run_ids_json,
          updated_at = excluded.updated_at`
      )
      .run(serializeCoordinatorExecutionGraphRecord(graph));
  }

  public getCoordinatorExecutionGraph(id: string): CoordinatorExecutionGraphRecord | undefined {
    const row = this.db.prepare("SELECT * FROM coordinator_execution_graphs WHERE id = ?").get(id) as Record<string, SqlValue> | undefined;
    return row ? mapCoordinatorExecutionGraphRecord(row) : undefined;
  }

  public listCoordinatorExecutionGraphs(conversationId: string): CoordinatorExecutionGraphRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM coordinator_execution_graphs WHERE conversation_id = ? ORDER BY created_at ASC")
      .all(conversationId) as Record<string, SqlValue>[];

    return rows.map(mapCoordinatorExecutionGraphRecord);
  }

  public createProjectContextDocument(document: ProjectContextDocument): void {
    this.db
      .prepare(
        `INSERT INTO project_context_documents (
          id, project_id, project_path, project_name, project_kind, title, summary,
          document_type, source, status, include_mode, content_path, original_path,
          mime_type, preview_type, source_uri, conversation_id, conversation_event_id,
          run_id, task_session_id, knowledge_collection_id, knowledge_document_id,
          tags_json, metadata_json, created_at, updated_at, archived_at
        ) VALUES (
          @id, @projectId, @projectPath, @projectName, @projectKind, @title, @summary,
          @documentType, @source, @status, @includeMode, @contentPath, @originalPath,
          @mimeType, @previewType, @sourceUri, @conversationId, @conversationEventId,
          @runId, @taskSessionId, @knowledgeCollectionId, @knowledgeDocumentId,
          @tagsJson, @metadataJson, @createdAt, @updatedAt, @archivedAt
        )`
      )
      .run(serializeProjectContextDocument(document));
  }

  public updateProjectContextDocument(document: ProjectContextDocument): void {
    this.db
      .prepare(
        `UPDATE project_context_documents SET
          project_id = @projectId,
          project_path = @projectPath,
          project_name = @projectName,
          project_kind = @projectKind,
          title = @title,
          summary = @summary,
          document_type = @documentType,
          source = @source,
          status = @status,
          include_mode = @includeMode,
          content_path = @contentPath,
          original_path = @originalPath,
          mime_type = @mimeType,
          preview_type = @previewType,
          source_uri = @sourceUri,
          conversation_id = @conversationId,
          conversation_event_id = @conversationEventId,
          run_id = @runId,
          task_session_id = @taskSessionId,
          knowledge_collection_id = @knowledgeCollectionId,
          knowledge_document_id = @knowledgeDocumentId,
          tags_json = @tagsJson,
          metadata_json = @metadataJson,
          updated_at = @updatedAt,
          archived_at = @archivedAt
        WHERE id = @id`
      )
      .run(serializeProjectContextDocument(document));
  }

  public getProjectContextDocument(id: string): ProjectContextDocument | undefined {
    const row = this.db.prepare("SELECT * FROM project_context_documents WHERE id = ?").get(id) as Record<string, SqlValue> | undefined;
    return row ? mapProjectContextDocument(row) : undefined;
  }

  public listProjectContextDocuments(filters: {
    projectId?: string;
    projectPath?: string;
    status?: ProjectContextDocument["status"];
    documentType?: ProjectContextDocument["documentType"];
    includeArchived?: boolean;
    query?: string;
    limit?: number;
  } = {}): ProjectContextDocument[] {
    const clauses: string[] = [];
    const params: Record<string, SqlValue> = {};
    if (filters.projectId) {
      clauses.push("project_id = @projectId");
      params.projectId = filters.projectId;
    }
    if (filters.projectPath) {
      clauses.push("project_path = @projectPath");
      params.projectPath = path.resolve(filters.projectPath);
    }
    if (filters.documentType) {
      clauses.push("document_type = @documentType");
      params.documentType = filters.documentType;
    }
    if (filters.status) {
      clauses.push("status = @status");
      params.status = filters.status;
    } else if (!filters.includeArchived) {
      clauses.push("status = 'active'");
    }
    if (filters.query) {
      clauses.push("(title LIKE @query OR summary LIKE @query OR tags_json LIKE @query OR metadata_json LIKE @query)");
      params.query = `%${filters.query}%`;
    }
    const limit = normalizeListLimit(filters.limit, 100, 500);
    params.limit = limit;
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = this.db
      .prepare(`SELECT * FROM project_context_documents ${where} ORDER BY updated_at DESC LIMIT @limit`)
      .all(params) as Record<string, SqlValue>[];

    return rows.map(mapProjectContextDocument);
  }

  public createMemoryRecord(record: MemoryRecord): void {
    this.db
      .prepare(
        `INSERT INTO memory_records (
          id, type, scope, content, source, confidence, status, run_id, conversation_id,
          task_session_id, tags_json, metadata_json, created_at, updated_at
        ) VALUES (
          @id, @type, @scope, @content, @source, @confidence, @status, @runId, @conversationId,
          @taskSessionId, @tagsJson, @metadataJson, @createdAt, @updatedAt
        )`
      )
      .run({
        id: record.id,
        type: record.type,
        scope: record.scope,
        content: record.content,
        source: record.source,
        confidence: record.confidence,
        status: record.status,
        runId: record.runId ?? null,
        conversationId: record.conversationId ?? null,
        taskSessionId: record.taskSessionId ?? null,
        tagsJson: JSON.stringify(record.tags),
        metadataJson: JSON.stringify(record.metadata),
        createdAt: record.createdAt,
        updatedAt: record.updatedAt
      });
  }

  public updateMemoryRecord(record: MemoryRecord): void {
    this.db
      .prepare(
        `UPDATE memory_records SET
          type = @type,
          scope = @scope,
          content = @content,
          source = @source,
          confidence = @confidence,
          status = @status,
          run_id = @runId,
          conversation_id = @conversationId,
          task_session_id = @taskSessionId,
          tags_json = @tagsJson,
          metadata_json = @metadataJson,
          updated_at = @updatedAt
        WHERE id = @id`
      )
      .run({
        id: record.id,
        type: record.type,
        scope: record.scope,
        content: record.content,
        source: record.source,
        confidence: record.confidence,
        status: record.status,
        runId: record.runId ?? null,
        conversationId: record.conversationId ?? null,
        taskSessionId: record.taskSessionId ?? null,
        tagsJson: JSON.stringify(record.tags),
        metadataJson: JSON.stringify(record.metadata),
        updatedAt: record.updatedAt
      });
  }

  public getMemoryRecord(id: string): MemoryRecord | undefined {
    const row = this.db.prepare("SELECT * FROM memory_records WHERE id = ?").get(id) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapMemoryRecord(row) : undefined;
  }

  public listMemoryRecords(filters: {
    query?: string;
    type?: string;
    scope?: string;
    runId?: string;
    conversationId?: string;
    status?: string;
  } = {}): MemoryRecord[] {
    const clauses = ["status = @status"];
    const params: Record<string, SqlValue> = {
      status: filters.status ?? "active"
    };

    if (filters.type) {
      clauses.push("type = @type");
      params.type = filters.type;
    }
    if (filters.scope) {
      clauses.push("scope = @scope");
      params.scope = filters.scope;
    }
    if (filters.runId) {
      clauses.push("run_id = @runId");
      params.runId = filters.runId;
    }
    if (filters.conversationId) {
      clauses.push("conversation_id = @conversationId");
      params.conversationId = filters.conversationId;
    }
    if (filters.query) {
      clauses.push("(content LIKE @query OR tags_json LIKE @query)");
      params.query = `%${filters.query}%`;
    }

    const rows = this.db
      .prepare(`SELECT * FROM memory_records WHERE ${clauses.join(" AND ")} ORDER BY updated_at DESC`)
      .all(params) as Record<string, SqlValue>[];

    return rows.map(mapMemoryRecord);
  }

  public createMemoryCandidate(candidate: MemoryCandidate): void {
    this.db
      .prepare(
        `INSERT INTO memory_candidates (
          id, type, scope, content, source, confidence, status, run_id, conversation_id,
          task_session_id, evidence_event_ids_json, tags_json, metadata_json, promoted_memory_id, created_at, updated_at
        ) VALUES (
          @id, @type, @scope, @content, @source, @confidence, @status, @runId, @conversationId,
          @taskSessionId, @evidenceEventIdsJson, @tagsJson, @metadataJson, @promotedMemoryId, @createdAt, @updatedAt
        )`
      )
      .run({
        id: candidate.id,
        type: candidate.type,
        scope: candidate.scope,
        content: candidate.content,
        source: candidate.source,
        confidence: candidate.confidence,
        status: candidate.status,
        runId: candidate.runId ?? null,
        conversationId: candidate.conversationId ?? null,
        taskSessionId: candidate.taskSessionId ?? null,
        evidenceEventIdsJson: JSON.stringify(candidate.evidenceEventIds),
        tagsJson: JSON.stringify(candidate.tags),
        metadataJson: JSON.stringify(candidate.metadata),
        promotedMemoryId: candidate.promotedMemoryId ?? null,
        createdAt: candidate.createdAt,
        updatedAt: candidate.updatedAt
      });
  }

  public updateMemoryCandidate(candidate: MemoryCandidate): void {
    this.db
      .prepare(
        `UPDATE memory_candidates SET
          type = @type,
          scope = @scope,
          content = @content,
          source = @source,
          confidence = @confidence,
          status = @status,
          run_id = @runId,
          conversation_id = @conversationId,
          task_session_id = @taskSessionId,
          evidence_event_ids_json = @evidenceEventIdsJson,
          tags_json = @tagsJson,
          metadata_json = @metadataJson,
          promoted_memory_id = @promotedMemoryId,
          updated_at = @updatedAt
        WHERE id = @id`
      )
      .run({
        id: candidate.id,
        type: candidate.type,
        scope: candidate.scope,
        content: candidate.content,
        source: candidate.source,
        confidence: candidate.confidence,
        status: candidate.status,
        runId: candidate.runId ?? null,
        conversationId: candidate.conversationId ?? null,
        taskSessionId: candidate.taskSessionId ?? null,
        evidenceEventIdsJson: JSON.stringify(candidate.evidenceEventIds),
        tagsJson: JSON.stringify(candidate.tags),
        metadataJson: JSON.stringify(candidate.metadata),
        promotedMemoryId: candidate.promotedMemoryId ?? null,
        updatedAt: candidate.updatedAt
      });
  }

  public getMemoryCandidate(id: string): MemoryCandidate | undefined {
    const row = this.db.prepare("SELECT * FROM memory_candidates WHERE id = ?").get(id) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapMemoryCandidate(row) : undefined;
  }

  public listMemoryCandidates(filters: {
    status?: string;
    type?: string;
    scope?: string;
    runId?: string;
    conversationId?: string;
    taskSessionId?: string;
  } = {}): MemoryCandidate[] {
    const clauses: string[] = [];
    const params: Record<string, SqlValue> = {};

    if (filters.status) {
      clauses.push("status = @status");
      params.status = filters.status;
    }
    if (filters.type) {
      clauses.push("type = @type");
      params.type = filters.type;
    }
    if (filters.scope) {
      clauses.push("scope = @scope");
      params.scope = filters.scope;
    }
    if (filters.runId) {
      clauses.push("run_id = @runId");
      params.runId = filters.runId;
    }
    if (filters.conversationId) {
      clauses.push("conversation_id = @conversationId");
      params.conversationId = filters.conversationId;
    }
    if (filters.taskSessionId) {
      clauses.push("task_session_id = @taskSessionId");
      params.taskSessionId = filters.taskSessionId;
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = this.db
      .prepare(`SELECT * FROM memory_candidates ${where} ORDER BY updated_at DESC`)
      .all(params) as Record<string, SqlValue>[];

    return rows.map(mapMemoryCandidate);
  }

  public createMemoryReviewReport(report: MemoryReviewReport): void {
    this.db
      .prepare(
        `INSERT INTO memory_review_reports (
          id, generated_at, filters_json, candidate_count, active_memory_count,
          duplicate_groups_json, conflict_groups_json, stale_memory_ids_json,
          recommendations_json, archived_memory_ids_json, created_at
        ) VALUES (
          @id, @generatedAt, @filtersJson, @candidateCount, @activeMemoryCount,
          @duplicateGroupsJson, @conflictGroupsJson, @staleMemoryIdsJson,
          @recommendationsJson, @archivedMemoryIdsJson, @createdAt
        )`
      )
      .run({
        id: report.id,
        generatedAt: report.generatedAt,
        filtersJson: JSON.stringify(report.filters),
        candidateCount: report.candidateCount,
        activeMemoryCount: report.activeMemoryCount,
        duplicateGroupsJson: JSON.stringify(report.duplicateGroups),
        conflictGroupsJson: JSON.stringify(report.conflictGroups),
        staleMemoryIdsJson: JSON.stringify(report.staleMemoryIds),
        recommendationsJson: JSON.stringify(report.recommendations),
        archivedMemoryIdsJson: JSON.stringify(report.archivedMemoryIds),
        createdAt: report.createdAt
      });
  }

  public getMemoryReviewReport(id: string): MemoryReviewReport | undefined {
    const row = this.db.prepare("SELECT * FROM memory_review_reports WHERE id = ?").get(id) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapMemoryReviewReport(row) : undefined;
  }

  public listMemoryReviewReports(): MemoryReviewReport[] {
    const rows = this.db
      .prepare("SELECT * FROM memory_review_reports ORDER BY created_at DESC")
      .all() as Record<string, SqlValue>[];

    return rows.map(mapMemoryReviewReport);
  }

  public upsertModelRoutingPolicy(policy: ModelRoutingPolicy): void {
    this.db
      .prepare(
        `INSERT INTO model_routing_policies (
          id, status, role, workflow_template_id, task_kind, privacy, preferred_provider,
          preferred_model, fallback_providers_json, requires_approval_for_remote, rationale, created_at, updated_at
        ) VALUES (
          @id, @status, @role, @workflowTemplateId, @taskKind, @privacy, @preferredProvider,
          @preferredModel, @fallbackProvidersJson, @requiresApprovalForRemote, @rationale, @createdAt, @updatedAt
        )
        ON CONFLICT(id) DO UPDATE SET
          status = excluded.status,
          role = excluded.role,
          workflow_template_id = excluded.workflow_template_id,
          task_kind = excluded.task_kind,
          privacy = excluded.privacy,
          preferred_provider = excluded.preferred_provider,
          preferred_model = excluded.preferred_model,
          fallback_providers_json = excluded.fallback_providers_json,
          requires_approval_for_remote = excluded.requires_approval_for_remote,
          rationale = excluded.rationale,
          updated_at = excluded.updated_at`
      )
      .run({
        id: policy.id,
        status: policy.status,
        role: policy.role ?? null,
        workflowTemplateId: policy.workflowTemplateId ?? null,
        taskKind: policy.taskKind ?? null,
        privacy: policy.privacy ?? null,
        preferredProvider: policy.preferredProvider,
        preferredModel: policy.preferredModel ?? null,
        fallbackProvidersJson: JSON.stringify(policy.fallbackProviders),
        requiresApprovalForRemote: policy.requiresApprovalForRemote ? 1 : 0,
        rationale: policy.rationale,
        createdAt: policy.createdAt,
        updatedAt: policy.updatedAt
      });
  }

  public getModelRoutingPolicy(id: string): ModelRoutingPolicy | undefined {
    const row = this.db.prepare("SELECT * FROM model_routing_policies WHERE id = ?").get(id) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapModelRoutingPolicy(row) : undefined;
  }

  public listModelRoutingPolicies(filters: { status?: string } = {}): ModelRoutingPolicy[] {
    const rows = filters.status
      ? (this.db
          .prepare("SELECT * FROM model_routing_policies WHERE status = ? ORDER BY updated_at DESC")
          .all(filters.status) as Record<string, SqlValue>[])
      : (this.db
          .prepare("SELECT * FROM model_routing_policies ORDER BY updated_at DESC")
          .all() as Record<string, SqlValue>[]);

    return rows.map(mapModelRoutingPolicy);
  }

  public upsertSecretRecord(record: SecretRecord): void {
    this.db
      .prepare(
        `INSERT INTO secret_records (
          id, name, kind, provider, description, status, storage, value_sha256,
          value_preview, metadata_json, created_at, updated_at, last_checked_at
        ) VALUES (
          @id, @name, @kind, @provider, @description, @status, @storage, @valueSha256,
          @valuePreview, @metadataJson, @createdAt, @updatedAt, @lastCheckedAt
        )
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          kind = excluded.kind,
          provider = excluded.provider,
          description = excluded.description,
          status = excluded.status,
          storage = excluded.storage,
          value_sha256 = excluded.value_sha256,
          value_preview = excluded.value_preview,
          metadata_json = excluded.metadata_json,
          updated_at = excluded.updated_at,
          last_checked_at = excluded.last_checked_at`
      )
      .run(serializeSecretRecord(record));
  }

  public updateSecretRecord(record: SecretRecord): void {
    this.db
      .prepare(
        `UPDATE secret_records SET
          name = @name,
          kind = @kind,
          provider = @provider,
          description = @description,
          status = @status,
          storage = @storage,
          value_sha256 = @valueSha256,
          value_preview = @valuePreview,
          metadata_json = @metadataJson,
          updated_at = @updatedAt,
          last_checked_at = @lastCheckedAt
        WHERE id = @id`
      )
      .run(serializeSecretRecord(record));
  }

  public deleteSecretRecord(id: string): void {
    this.db.prepare("DELETE FROM secret_records WHERE id = ?").run(id);
  }

  public getSecretRecord(id: string): SecretRecord | undefined {
    const row = this.db.prepare("SELECT * FROM secret_records WHERE id = ?").get(id) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapSecretRecord(row) : undefined;
  }

  public listSecretRecords(filters: { kind?: string; provider?: string; status?: string } = {}): SecretRecord[] {
    const clauses: string[] = [];
    const params: Record<string, string> = {};

    if (filters.kind) {
      clauses.push("kind = @kind");
      params.kind = filters.kind;
    }
    if (filters.provider) {
      clauses.push("provider = @provider");
      params.provider = filters.provider;
    }
    if (filters.status) {
      clauses.push("status = @status");
      params.status = filters.status;
    }

    const rows = this.db
      .prepare(
        `SELECT * FROM secret_records${clauses.length > 0 ? ` WHERE ${clauses.join(" AND ")}` : ""} ORDER BY kind ASC, provider ASC, name ASC`
      )
      .all(params) as Record<string, SqlValue>[];

    return rows.map(mapSecretRecord);
  }

  public upsertPlaidConnectorConfig(config: PlaidConnectorConfig): void {
    this.db
      .prepare(
        `INSERT INTO plaid_connector_configs (
          id, environment, client_id, app_secret_id, products_json, country_codes_json, language,
          redirect_uri, webhook_url, status, last_smoke_checked_at, last_smoke_status, last_error,
          metadata_json, created_at, updated_at
        ) VALUES (
          @id, @environment, @clientId, @appSecretId, @productsJson, @countryCodesJson, @language,
          @redirectUri, @webhookUrl, @status, @lastSmokeCheckedAt, @lastSmokeStatus, @lastError,
          @metadataJson, @createdAt, @updatedAt
        )
        ON CONFLICT(id) DO UPDATE SET
          environment = excluded.environment,
          client_id = excluded.client_id,
          app_secret_id = excluded.app_secret_id,
          products_json = excluded.products_json,
          country_codes_json = excluded.country_codes_json,
          language = excluded.language,
          redirect_uri = excluded.redirect_uri,
          webhook_url = excluded.webhook_url,
          status = excluded.status,
          last_smoke_checked_at = excluded.last_smoke_checked_at,
          last_smoke_status = excluded.last_smoke_status,
          last_error = excluded.last_error,
          metadata_json = excluded.metadata_json,
          updated_at = excluded.updated_at`
      )
      .run(serializePlaidConnectorConfig(config));
  }

  public getPlaidConnectorConfig(id = "plaid"): PlaidConnectorConfig | undefined {
    const row = this.db.prepare("SELECT * FROM plaid_connector_configs WHERE id = ?").get(id) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapPlaidConnectorConfig(row) : undefined;
  }

  public upsertPlaidConnection(connection: PlaidConnection): void {
    this.db
      .prepare(
        `INSERT INTO plaid_connections (
          id, owner_scope, owner_id, label, status, metadata_json, created_at, updated_at
        ) VALUES (
          @id, @ownerScope, @ownerId, @label, @status, @metadataJson, @createdAt, @updatedAt
        )
        ON CONFLICT(id) DO UPDATE SET
          owner_scope = excluded.owner_scope,
          owner_id = excluded.owner_id,
          label = excluded.label,
          status = excluded.status,
          metadata_json = excluded.metadata_json,
          updated_at = excluded.updated_at`
      )
      .run(serializePlaidConnection(connection));
  }

  public getPlaidConnection(id: string): PlaidConnection | undefined {
    const row = this.db.prepare("SELECT * FROM plaid_connections WHERE id = ?").get(id) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapPlaidConnection(row) : undefined;
  }

  public listPlaidConnections(filters: { status?: string } = {}): PlaidConnection[] {
    const clauses: string[] = [];
    const params: Record<string, string> = {};
    if (filters.status) {
      clauses.push("status = @status");
      params.status = filters.status;
    }
    const sql = `SELECT * FROM plaid_connections${clauses.length ? ` WHERE ${clauses.join(" AND ")}` : ""} ORDER BY updated_at DESC`;
    const rows = this.db.prepare(sql).all(params) as Record<string, SqlValue>[];
    return rows.map(mapPlaidConnection);
  }

  public upsertPlaidItem(item: PlaidItem): void {
    this.db
      .prepare(
        `INSERT INTO plaid_items (
          id, connection_id, plaid_item_id, institution_id, institution_name, access_token_secret_id,
          status, available_products_json, billed_products_json, consent_expires_at, webhook_url,
          last_webhook_at, last_successful_sync_at, last_error, metadata_json, created_at, updated_at
        ) VALUES (
          @id, @connectionId, @plaidItemId, @institutionId, @institutionName, @accessTokenSecretId,
          @status, @availableProductsJson, @billedProductsJson, @consentExpiresAt, @webhookUrl,
          @lastWebhookAt, @lastSuccessfulSyncAt, @lastError, @metadataJson, @createdAt, @updatedAt
        )
        ON CONFLICT(id) DO UPDATE SET
          connection_id = excluded.connection_id,
          plaid_item_id = excluded.plaid_item_id,
          institution_id = excluded.institution_id,
          institution_name = excluded.institution_name,
          access_token_secret_id = excluded.access_token_secret_id,
          status = excluded.status,
          available_products_json = excluded.available_products_json,
          billed_products_json = excluded.billed_products_json,
          consent_expires_at = excluded.consent_expires_at,
          webhook_url = excluded.webhook_url,
          last_webhook_at = excluded.last_webhook_at,
          last_successful_sync_at = excluded.last_successful_sync_at,
          last_error = excluded.last_error,
          metadata_json = excluded.metadata_json,
          updated_at = excluded.updated_at`
      )
      .run(serializePlaidItem(item));
  }

  public getPlaidItemByPlaidItemId(plaidItemId: string): PlaidItem | undefined {
    const row = this.db.prepare("SELECT * FROM plaid_items WHERE plaid_item_id = ?").get(plaidItemId) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapPlaidItem(row) : undefined;
  }

  public getPlaidItem(id: string): PlaidItem | undefined {
    const row = this.db.prepare("SELECT * FROM plaid_items WHERE id = ?").get(id) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapPlaidItem(row) : undefined;
  }

  public listPlaidItems(filters: { connectionId?: string; status?: string } = {}): PlaidItem[] {
    const clauses: string[] = [];
    const params: Record<string, string> = {};
    if (filters.connectionId) {
      clauses.push("connection_id = @connectionId");
      params.connectionId = filters.connectionId;
    }
    if (filters.status) {
      clauses.push("status = @status");
      params.status = filters.status;
    }
    const sql = `SELECT * FROM plaid_items${clauses.length ? ` WHERE ${clauses.join(" AND ")}` : ""} ORDER BY updated_at DESC`;
    const rows = this.db.prepare(sql).all(params) as Record<string, SqlValue>[];
    return rows.map(mapPlaidItem);
  }

  public deletePlaidItem(id: string): void {
    this.db.prepare("DELETE FROM plaid_items WHERE id = ?").run(id);
  }

  public deletePlaidConnectionIfEmpty(id: string): void {
    this.db.prepare("DELETE FROM plaid_connections WHERE id = ? AND NOT EXISTS (SELECT 1 FROM plaid_items WHERE connection_id = ?)").run(id, id);
  }

  public upsertPlaidAccount(account: PlaidAccount): void {
    this.db
      .prepare(
        `INSERT INTO plaid_accounts (
          id, item_id, plaid_account_id, name, official_name, mask, type, subtype, iso_currency_code,
          unofficial_currency_code, status, workflow_enabled, metadata_json, created_at, updated_at
        ) VALUES (
          @id, @itemId, @plaidAccountId, @name, @officialName, @mask, @type, @subtype, @isoCurrencyCode,
          @unofficialCurrencyCode, @status, @workflowEnabled, @metadataJson, @createdAt, @updatedAt
        )
        ON CONFLICT(item_id, plaid_account_id) DO UPDATE SET
          name = excluded.name,
          official_name = excluded.official_name,
          mask = excluded.mask,
          type = excluded.type,
          subtype = excluded.subtype,
          iso_currency_code = excluded.iso_currency_code,
          unofficial_currency_code = excluded.unofficial_currency_code,
          status = excluded.status,
          workflow_enabled = excluded.workflow_enabled,
          metadata_json = excluded.metadata_json,
          updated_at = excluded.updated_at`
      )
      .run(serializePlaidAccount(account));
  }

  public getPlaidAccountByPlaidAccountId(itemId: string, plaidAccountId: string): PlaidAccount | undefined {
    const row = this.db.prepare("SELECT * FROM plaid_accounts WHERE item_id = ? AND plaid_account_id = ?").get(itemId, plaidAccountId) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapPlaidAccount(row) : undefined;
  }

  public getPlaidAccount(id: string): PlaidAccount | undefined {
    const row = this.db.prepare("SELECT * FROM plaid_accounts WHERE id = ?").get(id) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapPlaidAccount(row) : undefined;
  }

  public listPlaidAccounts(filters: { itemId?: string; status?: string } = {}): PlaidAccount[] {
    const clauses: string[] = [];
    const params: Record<string, string> = {};
    if (filters.itemId) {
      clauses.push("item_id = @itemId");
      params.itemId = filters.itemId;
    }
    if (filters.status) {
      clauses.push("status = @status");
      params.status = filters.status;
    }
    const sql = `SELECT * FROM plaid_accounts${clauses.length ? ` WHERE ${clauses.join(" AND ")}` : ""} ORDER BY name ASC`;
    const rows = this.db.prepare(sql).all(params) as Record<string, SqlValue>[];
    return rows.map(mapPlaidAccount);
  }

  public upsertOAuthConnectorAccount(account: OAuthConnectorAccount): void {
    this.db
      .prepare(
        `INSERT INTO oauth_connector_accounts (
          id, provider, connector_id, label, status, scopes_json, client_id, client_secret_id,
          token_secret_id, redirect_uri, authorization_endpoint, token_endpoint, state,
          account_email, expires_at, last_refreshed_at, last_error, metadata_json,
          created_at, updated_at
        ) VALUES (
          @id, @provider, @connectorId, @label, @status, @scopesJson, @clientId, @clientSecretId,
          @tokenSecretId, @redirectUri, @authorizationEndpoint, @tokenEndpoint, @state,
          @accountEmail, @expiresAt, @lastRefreshedAt, @lastError, @metadataJson,
          @createdAt, @updatedAt
        )
        ON CONFLICT(id) DO UPDATE SET
          provider = excluded.provider,
          connector_id = excluded.connector_id,
          label = excluded.label,
          status = excluded.status,
          scopes_json = excluded.scopes_json,
          client_id = excluded.client_id,
          client_secret_id = excluded.client_secret_id,
          token_secret_id = excluded.token_secret_id,
          redirect_uri = excluded.redirect_uri,
          authorization_endpoint = excluded.authorization_endpoint,
          token_endpoint = excluded.token_endpoint,
          state = excluded.state,
          account_email = excluded.account_email,
          expires_at = excluded.expires_at,
          last_refreshed_at = excluded.last_refreshed_at,
          last_error = excluded.last_error,
          metadata_json = excluded.metadata_json,
          updated_at = excluded.updated_at`
      )
      .run(serializeOAuthConnectorAccount(account));
  }

  public getOAuthConnectorAccount(id: string): OAuthConnectorAccount | undefined {
    const row = this.db.prepare("SELECT * FROM oauth_connector_accounts WHERE id = ?").get(id) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapOAuthConnectorAccount(row) : undefined;
  }

  public getOAuthConnectorAccountByState(state: string): OAuthConnectorAccount | undefined {
    const row = this.db.prepare("SELECT * FROM oauth_connector_accounts WHERE state = ?").get(state) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapOAuthConnectorAccount(row) : undefined;
  }

  public deleteOAuthConnectorAccount(id: string): void {
    this.db.prepare("DELETE FROM oauth_connector_accounts WHERE id = ?").run(id);
  }

  public listOAuthConnectorAccounts(filters: { provider?: string; connectorId?: string; status?: string } = {}): OAuthConnectorAccount[] {
    const clauses: string[] = [];
    const params: Record<string, string> = {};

    if (filters.provider) {
      clauses.push("provider = @provider");
      params.provider = filters.provider;
    }
    if (filters.connectorId) {
      clauses.push("connector_id = @connectorId");
      params.connectorId = filters.connectorId;
    }
    if (filters.status) {
      clauses.push("status = @status");
      params.status = filters.status;
    }

    const rows = this.db
      .prepare(
        `SELECT * FROM oauth_connector_accounts${clauses.length > 0 ? ` WHERE ${clauses.join(" AND ")}` : ""} ORDER BY updated_at DESC`
      )
      .all(params) as Record<string, SqlValue>[];

    return rows.map(mapOAuthConnectorAccount);
  }

  public createAudioSession(session: AudioSession): void {
    this.db
      .prepare(
        `INSERT INTO audio_sessions (
          id, conversation_id, status, mode, provider, model, voice, created_at, updated_at, ended_at
        ) VALUES (
          @id, @conversationId, @status, @mode, @provider, @model, @voice, @createdAt, @updatedAt, @endedAt
        )`
      )
      .run({
        id: session.id,
        conversationId: session.conversationId ?? null,
        status: session.status,
        mode: session.mode,
        provider: session.provider,
        model: session.model ?? null,
        voice: session.voice ?? null,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        endedAt: session.endedAt ?? null
      });
  }

  public updateAudioSession(session: AudioSession): void {
    this.db
      .prepare(
        `UPDATE audio_sessions SET
          conversation_id = @conversationId,
          status = @status,
          mode = @mode,
          provider = @provider,
          model = @model,
          voice = @voice,
          updated_at = @updatedAt,
          ended_at = @endedAt
        WHERE id = @id`
      )
      .run({
        id: session.id,
        conversationId: session.conversationId ?? null,
        status: session.status,
        mode: session.mode,
        provider: session.provider,
        model: session.model ?? null,
        voice: session.voice ?? null,
        updatedAt: session.updatedAt,
        endedAt: session.endedAt ?? null
      });
  }

  public getAudioSession(id: string): AudioSession | undefined {
    const row = this.db.prepare("SELECT * FROM audio_sessions WHERE id = ?").get(id) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapAudioSession(row) : undefined;
  }

  public listAudioSessions(): AudioSession[] {
    const rows = this.db
      .prepare("SELECT * FROM audio_sessions ORDER BY updated_at DESC")
      .all() as Record<string, SqlValue>[];

    return rows.map(mapAudioSession);
  }

  public createAudioEvent(event: AudioEvent): void {
    this.db
      .prepare(
        `INSERT INTO audio_events (
          id, audio_session_id, type, source, content, metadata_json, created_at
        ) VALUES (
          @id, @audioSessionId, @type, @source, @content, @metadataJson, @createdAt
        )`
      )
      .run({
        id: event.id,
        audioSessionId: event.audioSessionId,
        type: event.type,
        source: event.source,
        content: event.content,
        metadataJson: JSON.stringify(event.metadata),
        createdAt: event.createdAt
      });
  }

  public listAudioEvents(audioSessionId: string): AudioEvent[] {
    const rows = this.db
      .prepare("SELECT * FROM audio_events WHERE audio_session_id = ? ORDER BY created_at ASC")
      .all(audioSessionId) as Record<string, SqlValue>[];

    return rows.map(mapAudioEvent);
  }

  public createContextPacket(packet: ContextPacket): void {
    this.db
      .prepare(
        `INSERT INTO context_packets (
          id, scope, run_id, task_session_id, task_id, conversation_id, packet_json, packet_sha256, created_at
        ) VALUES (
          @id, @scope, @runId, @taskSessionId, @taskId, @conversationId, @packetJson, @packetSha256, @createdAt
        )`
      )
      .run({
        id: packet.id,
        scope: packet.scope,
        runId: packet.runId,
        taskSessionId: packet.taskSessionId ?? null,
        taskId: packet.taskId ?? null,
        conversationId: packet.conversationId ?? null,
        packetJson: JSON.stringify(packet),
        packetSha256: packet.hashes.packetSha256,
        createdAt: packet.generatedAt
      });
  }

  public updateContextPacket(packet: ContextPacket): void {
    this.db
      .prepare(
        `UPDATE context_packets
         SET scope = @scope,
             run_id = @runId,
             task_session_id = @taskSessionId,
             task_id = @taskId,
             conversation_id = @conversationId,
             packet_json = @packetJson,
             packet_sha256 = @packetSha256
         WHERE id = @id`
      )
      .run({
        id: packet.id,
        scope: packet.scope,
        runId: packet.runId,
        taskSessionId: packet.taskSessionId ?? null,
        taskId: packet.taskId ?? null,
        conversationId: packet.conversationId ?? null,
        packetJson: JSON.stringify(packet),
        packetSha256: packet.hashes.packetSha256
      });
  }

  public getContextPacket(id: string): ContextPacket | undefined {
    const row = this.db.prepare("SELECT * FROM context_packets WHERE id = ?").get(id) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapContextPacket(row) : undefined;
  }

  public listContextPackets(filters: { runId?: string; taskSessionId?: string; taskId?: string; conversationId?: string } = {}): ContextPacket[] {
    const clauses: string[] = [];
    const params: Record<string, SqlValue> = {};

    if (filters.runId) {
      clauses.push("run_id = @runId");
      params.runId = filters.runId;
    }
    if (filters.taskSessionId) {
      clauses.push("task_session_id = @taskSessionId");
      params.taskSessionId = filters.taskSessionId;
    }
    if (filters.taskId) {
      clauses.push("task_id = @taskId");
      params.taskId = filters.taskId;
    }
    if (filters.conversationId) {
      clauses.push("conversation_id = @conversationId");
      params.conversationId = filters.conversationId;
    }

    const rows = this.db
      .prepare(
        `SELECT * FROM context_packets${clauses.length > 0 ? ` WHERE ${clauses.join(" AND ")}` : ""} ORDER BY created_at ASC`
      )
      .all(params) as Record<string, SqlValue>[];

    return rows.map(mapContextPacket);
  }

  public upsertPlannerArtifact(record: PlannerArtifactRecord): void {
    const parsed = plannerArtifactRecordSchema.parse(record);
    this.db
      .prepare(
        `INSERT INTO planner_artifacts (
          id, source, source_id, account_id, title, body_preview, sender, received_at, etag, is_redacted,
          source_data_json, assessment_json, override_json, knowledge_collection_id, knowledge_document_id,
          status, created_at, updated_at
        ) VALUES (
          @id, @source, @sourceId, @accountId, @title, @bodyPreview, @sender, @receivedAt, @etag, @isRedacted,
          @sourceDataJson, @assessmentJson, @overrideJson, @knowledgeCollectionId, @knowledgeDocumentId,
          @status, @createdAt, @updatedAt
        )
        ON CONFLICT(source, account_id, source_id) DO UPDATE SET
          id = excluded.id,
          title = excluded.title,
          body_preview = excluded.body_preview,
          sender = excluded.sender,
          received_at = excluded.received_at,
          etag = excluded.etag,
          is_redacted = excluded.is_redacted,
          source_data_json = excluded.source_data_json,
          assessment_json = excluded.assessment_json,
          override_json = excluded.override_json,
          knowledge_collection_id = excluded.knowledge_collection_id,
          knowledge_document_id = excluded.knowledge_document_id,
          status = excluded.status,
          updated_at = excluded.updated_at`
      )
      .run(serializePlannerArtifactRecord(parsed));
  }

  public getPlannerArtifact(id: string): PlannerArtifactRecord | undefined {
    const row = this.db.prepare("SELECT * FROM planner_artifacts WHERE id = ?").get(id) as Record<string, SqlValue> | undefined;
    return row ? mapPlannerArtifactRecord(row) : undefined;
  }

  public listPlannerArtifacts(filters: {
    source?: PlannerSource;
    accountId?: string;
    status?: PlannerArtifactStatus;
    itemType?: string;
    priority?: string;
    from?: string;
    to?: string;
    person?: string;
    query?: string;
    limit?: number;
    offset?: number;
  } = {}): PlannerArtifactRecord[] {
    const clauses: string[] = [];
    const params: Record<string, SqlValue> = {};

    if (filters.source) {
      clauses.push("source = @source");
      params.source = filters.source;
    }
    if (filters.accountId) {
      clauses.push("account_id = @accountId");
      params.accountId = filters.accountId;
    }
    if (filters.status) {
      clauses.push("status = @status");
      params.status = filters.status;
    }
    if (filters.from) {
      clauses.push("received_at >= @from");
      params.from = filters.from;
    }
    if (filters.to) {
      clauses.push("received_at <= @to");
      params.to = filters.to;
    }
    if (filters.query) {
      clauses.push("(title LIKE @query OR body_preview LIKE @query OR sender LIKE @query)");
      params.query = `%${filters.query}%`;
    }

    const rows = this.db
      .prepare(
        `SELECT * FROM planner_artifacts${clauses.length > 0 ? ` WHERE ${clauses.join(" AND ")}` : ""} ORDER BY updated_at DESC`
      )
      .all(params) as Record<string, SqlValue>[];

    const filtered = rows.map(mapPlannerArtifactRecord).filter((artifact) => {
      const effectiveItemType = typeof artifact.override.itemType === "string"
        ? artifact.override.itemType
        : artifact.assessment?.itemType;
      const effectivePriority = typeof artifact.override.priority === "string"
        ? artifact.override.priority
        : artifact.assessment?.priority;
      const person = filters.person?.toLowerCase();
      return (!filters.itemType || effectiveItemType === filters.itemType) &&
        (!filters.priority || effectivePriority === filters.priority) &&
        (!person || plannerArtifactPersonText(artifact).toLowerCase().includes(person));
    });
    const offset = Math.max(0, Math.trunc(filters.offset ?? 0));
    const limit = normalizeListLimit(filters.limit, 100, 500);
    return filtered.slice(offset, offset + limit);
  }

  public updatePlannerArtifactStatus(id: string, status: PlannerArtifactStatus, updatedAt: string): PlannerArtifactRecord {
    this.db.prepare("UPDATE planner_artifacts SET status = ?, updated_at = ? WHERE id = ?").run(status, updatedAt, id);
    const record = this.getPlannerArtifact(id);
    if (!record) {
      throw new Error(`Planner artifact not found: ${id}`);
    }
    return record;
  }

  public upsertPlannerConflictSuppression(input: PlannerConflictSuppression): PlannerConflictSuppression {
    const parsed = plannerConflictSuppressionSchema.parse(input);
    this.db
      .prepare(
        `INSERT INTO planner_conflict_suppressions (
          conflict_id, reason, created_at, updated_at
        ) VALUES (
          @conflictId, @reason, @createdAt, @updatedAt
        )
        ON CONFLICT(conflict_id) DO UPDATE SET
          reason = excluded.reason,
          updated_at = excluded.updated_at`
      )
      .run({
        conflictId: parsed.conflictId,
        reason: parsed.reason,
        createdAt: parsed.createdAt,
        updatedAt: parsed.updatedAt
      });
    return this.getPlannerConflictSuppression(parsed.conflictId) ?? parsed;
  }

  public getPlannerConflictSuppression(conflictId: string): PlannerConflictSuppression | undefined {
    const row = this.db
      .prepare("SELECT * FROM planner_conflict_suppressions WHERE conflict_id = ?")
      .get(conflictId) as Record<string, SqlValue> | undefined;
    return row ? mapPlannerConflictSuppression(row) : undefined;
  }

  public listPlannerConflictSuppressions(): PlannerConflictSuppression[] {
    const rows = this.db
      .prepare("SELECT * FROM planner_conflict_suppressions ORDER BY updated_at DESC")
      .all() as Record<string, SqlValue>[];
    return rows.map(mapPlannerConflictSuppression);
  }

  public deletePlannerConflictSuppression(conflictId: string): boolean {
    const result = this.db.prepare("DELETE FROM planner_conflict_suppressions WHERE conflict_id = ?").run(conflictId);
    return result.changes > 0;
  }

  public getPlannerSettings(): PlannerSettings | undefined {
    const row = this.db
      .prepare("SELECT * FROM planner_settings WHERE id = 'planner'")
      .get() as Record<string, SqlValue> | undefined;
    return row ? mapPlannerSettings(row) : undefined;
  }

  public upsertPlannerSettings(settings: PlannerSettings): PlannerSettings {
    const parsed = plannerSettingsSchema.parse(settings);
    this.db
      .prepare(
        `INSERT INTO planner_settings (
          id, settings_json, updated_at
        ) VALUES (
          'planner', @settingsJson, @updatedAt
        )
        ON CONFLICT(id) DO UPDATE SET
          settings_json = excluded.settings_json,
          updated_at = excluded.updated_at`
      )
      .run({
        settingsJson: JSON.stringify(parsed),
        updatedAt: parsed.updatedAt
      });
    return this.getPlannerSettings() ?? parsed;
  }

  public createPlannerRefreshRun(run: PlannerRefreshRun): void {
    const parsed = plannerRefreshRunSchema.parse(run);
    this.db
      .prepare(
        `INSERT INTO planner_refresh_runs (
          id, source, account_id, status, started_at, completed_at,
          processed_count, skipped_count, error_count, metadata_json
        ) VALUES (
          @id, @source, @accountId, @status, @startedAt, @completedAt,
          @processedCount, @skippedCount, @errorCount, @metadataJson
        )`
      )
      .run(serializePlannerRefreshRun(parsed));
  }

  public updatePlannerRefreshRun(run: PlannerRefreshRun): void {
    const parsed = plannerRefreshRunSchema.parse(run);
    this.db
      .prepare(
        `UPDATE planner_refresh_runs SET
          source = @source,
          account_id = @accountId,
          status = @status,
          started_at = @startedAt,
          completed_at = @completedAt,
          processed_count = @processedCount,
          skipped_count = @skippedCount,
          error_count = @errorCount,
          metadata_json = @metadataJson
        WHERE id = @id`
      )
      .run(serializePlannerRefreshRun(parsed));
  }

  public getPlannerRefreshRun(id: string): PlannerRefreshRun | undefined {
    const row = this.db.prepare("SELECT * FROM planner_refresh_runs WHERE id = ?").get(id) as Record<string, SqlValue> | undefined;
    return row ? mapPlannerRefreshRun(row) : undefined;
  }

  public listPlannerRefreshRuns(filters: { source?: PlannerSource; accountId?: string; status?: string; limit?: number } = {}): PlannerRefreshRun[] {
    const clauses: string[] = [];
    const params: Record<string, SqlValue> = {};
    if (filters.source) {
      clauses.push("source = @source");
      params.source = filters.source;
    }
    if (filters.accountId) {
      clauses.push("account_id = @accountId");
      params.accountId = filters.accountId;
    }
    if (filters.status) {
      clauses.push("status = @status");
      params.status = filters.status;
    }

    const rows = this.db
      .prepare(
        `SELECT * FROM planner_refresh_runs${clauses.length > 0 ? ` WHERE ${clauses.join(" AND ")}` : ""} ORDER BY started_at DESC LIMIT @limit`
      )
      .all({
        ...params,
        limit: normalizeListLimit(filters.limit, 50, 500)
      }) as Record<string, SqlValue>[];
    return rows.map(mapPlannerRefreshRun);
  }

  public upsertPlannerSourceState(record: PlannerSourceStateRecord): void {
    const parsed = plannerSourceStateRecordSchema.parse(record);
    this.db
      .prepare(
        `INSERT INTO planner_source_state (
          source, account_id, key, value_json, updated_at
        ) VALUES (
          @source, @accountId, @key, @valueJson, @updatedAt
        )
        ON CONFLICT(source, account_id, key) DO UPDATE SET
          value_json = excluded.value_json,
          updated_at = excluded.updated_at`
      )
      .run({
        source: parsed.source,
        accountId: parsed.accountId,
        key: parsed.key,
        valueJson: JSON.stringify(parsed.value),
        updatedAt: parsed.updatedAt
      });
  }

  public getPlannerSourceState(source: PlannerSource, accountId: string, key: string): PlannerSourceStateRecord | undefined {
    const row = this.db
      .prepare("SELECT * FROM planner_source_state WHERE source = ? AND account_id = ? AND key = ?")
      .get(source, accountId, key) as Record<string, SqlValue> | undefined;
    return row ? mapPlannerSourceStateRecord(row) : undefined;
  }

  public upsertPlannerTask(task: PlannerTask): void {
    const parsed = plannerTaskSchema.parse(task);
    this.db
      .prepare(
        `INSERT INTO planner_tasks (
          id, artifact_id, is_manual, title, description, priority, state,
          due_date, scheduled_date, completed_at, sort_order, metadata_json,
          created_at, updated_at
        ) VALUES (
          @id, @artifactId, @isManual, @title, @description, @priority, @state,
          @dueDate, @scheduledDate, @completedAt, @sortOrder, @metadataJson,
          @createdAt, @updatedAt
        )
        ON CONFLICT(id) DO UPDATE SET
          artifact_id = excluded.artifact_id,
          is_manual = excluded.is_manual,
          title = excluded.title,
          description = excluded.description,
          priority = excluded.priority,
          state = excluded.state,
          due_date = excluded.due_date,
          scheduled_date = excluded.scheduled_date,
          completed_at = excluded.completed_at,
          sort_order = excluded.sort_order,
          metadata_json = excluded.metadata_json,
          updated_at = excluded.updated_at`
      )
      .run(serializePlannerTask(parsed));
  }

  public getPlannerTask(id: string): PlannerTask | undefined {
    const row = this.db.prepare("SELECT * FROM planner_tasks WHERE id = ?").get(id) as Record<string, SqlValue> | undefined;
    return row ? mapPlannerTask(row) : undefined;
  }

  public listPlannerTasks(filters: {
    artifactId?: string;
    source?: PlannerSource;
    accountId?: string;
    state?: PlannerTaskState;
    priority?: string;
    scheduledDate?: string | null;
    dueDate?: string | null;
    limit?: number;
    offset?: number;
  } = {}): PlannerTask[] {
    const clauses: string[] = [];
    const params: Record<string, SqlValue> = {};
    let join = "";
    if (filters.artifactId) {
      clauses.push("planner_tasks.artifact_id = @artifactId");
      params.artifactId = filters.artifactId;
    }
    if (filters.source || filters.accountId) {
      join = " LEFT JOIN planner_artifacts ON planner_artifacts.id = planner_tasks.artifact_id";
    }
    if (filters.source) {
      clauses.push("planner_artifacts.source = @source");
      params.source = filters.source;
    }
    if (filters.accountId) {
      clauses.push("planner_artifacts.account_id = @accountId");
      params.accountId = filters.accountId;
    }
    if (filters.state) {
      clauses.push("planner_tasks.state = @state");
      params.state = filters.state;
    }
    if (filters.priority) {
      clauses.push("planner_tasks.priority = @priority");
      params.priority = filters.priority;
    }
    if (filters.scheduledDate !== undefined) {
      if (filters.scheduledDate === null) {
        clauses.push("planner_tasks.scheduled_date IS NULL");
      } else {
        clauses.push("planner_tasks.scheduled_date = @scheduledDate");
        params.scheduledDate = filters.scheduledDate;
      }
    }
    if (filters.dueDate !== undefined) {
      if (filters.dueDate === null) {
        clauses.push("planner_tasks.due_date IS NULL");
      } else {
        clauses.push("planner_tasks.due_date = @dueDate");
        params.dueDate = filters.dueDate;
      }
    }

    const rows = this.db
      .prepare(
        `SELECT planner_tasks.* FROM planner_tasks${join}${clauses.length > 0 ? ` WHERE ${clauses.join(" AND ")}` : ""}
         ORDER BY planner_tasks.sort_order IS NULL ASC, planner_tasks.sort_order ASC, planner_tasks.updated_at DESC
         LIMIT @limit OFFSET @offset`
      )
      .all({
        ...params,
        limit: normalizeListLimit(filters.limit, 100, 500),
        offset: Math.max(0, Math.trunc(filters.offset ?? 0))
      }) as Record<string, SqlValue>[];
    return rows.map(mapPlannerTask);
  }

  public updatePlannerTaskState(id: string, state: PlannerTaskState, completedAt: string | null | undefined, updatedAt: string): PlannerTask {
    this.db.prepare("UPDATE planner_tasks SET state = ?, completed_at = ?, updated_at = ? WHERE id = ?").run(state, completedAt ?? null, updatedAt, id);
    const task = this.getPlannerTask(id);
    if (!task) {
      throw new Error(`Planner task not found: ${id}`);
    }
    return task;
  }

  public updatePlannerTask(id: string, patch: Partial<Pick<PlannerTask, "title" | "description" | "priority" | "state" | "dueDate" | "scheduledDate" | "metadata" | "completedAt">>, updatedAt: string): PlannerTask {
    const existing = this.getPlannerTask(id);
    if (!existing) {
      throw new Error(`Planner task not found: ${id}`);
    }
    const next = plannerTaskSchema.parse({
      ...existing,
      ...patch,
      completedAt: patch.completedAt !== undefined ? patch.completedAt : existing.completedAt ?? null,
      updatedAt
    });
    this.upsertPlannerTask(next);
    return next;
  }

  public schedulePlannerTask(id: string, scheduledDate: string | null, dueDate: string | null, updatedAt: string): PlannerTask {
    this.db.prepare("UPDATE planner_tasks SET scheduled_date = ?, due_date = ?, updated_at = ? WHERE id = ?").run(scheduledDate, dueDate, updatedAt, id);
    const task = this.getPlannerTask(id);
    if (!task) {
      throw new Error(`Planner task not found: ${id}`);
    }
    return task;
  }

  public reorderPlannerTasks(taskIds: string[], updatedAt: string): PlannerTask[] {
    const update = this.db.prepare("UPDATE planner_tasks SET sort_order = ?, updated_at = ? WHERE id = ?");
    this.transaction(() => {
      taskIds.forEach((id, index) => update.run(index + 1, updatedAt, id));
    });
    return taskIds.map((id) => {
      const task = this.getPlannerTask(id);
      if (!task) {
        throw new Error(`Planner task not found: ${id}`);
      }
      return task;
    });
  }

  public createTaskSession(session: TaskSession): void {
    this.db
      .prepare(
        `INSERT INTO task_sessions (
          id, run_id, task_id, delegated_task_id, parent_session_id, role, status, objective, agent_profile_json,
          dependency_session_ids_json, expected_artifact_paths_json, dispatch_reason, attempt,
          summary, artifact_paths_json, created_at, updated_at
        ) VALUES (
          @id, @runId, @taskId, @delegatedTaskId, @parentSessionId, @role, @status, @objective, @agentProfileJson,
          @dependencySessionIdsJson, @expectedArtifactPathsJson, @dispatchReason, @attempt,
          @summary, @artifactPathsJson, @createdAt, @updatedAt
        )`
      )
      .run(serializeTaskSession(session));
  }

  public updateTaskSession(session: TaskSession): void {
    this.db
      .prepare(
        `UPDATE task_sessions SET
          task_id = @taskId,
          delegated_task_id = @delegatedTaskId,
          parent_session_id = @parentSessionId,
          role = @role,
          status = @status,
          objective = @objective,
          agent_profile_json = @agentProfileJson,
          dependency_session_ids_json = @dependencySessionIdsJson,
          expected_artifact_paths_json = @expectedArtifactPathsJson,
          dispatch_reason = @dispatchReason,
          attempt = @attempt,
          summary = @summary,
          artifact_paths_json = @artifactPathsJson,
          updated_at = @updatedAt
        WHERE id = @id`
      )
      .run(serializeTaskSession(session));
  }

  public listTaskSessions(runId: string): TaskSession[] {
    const rows = this.db
      .prepare("SELECT * FROM task_sessions WHERE run_id = ? ORDER BY created_at ASC")
      .all(runId) as Record<string, SqlValue>[];

    return rows.map(mapTaskSession);
  }

  public getTaskSession(id: string): TaskSession | undefined {
    const row = this.db.prepare("SELECT * FROM task_sessions WHERE id = ?").get(id) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapTaskSession(row) : undefined;
  }

  public getTaskSessionByTaskId(taskId: string): TaskSession | undefined {
    const row = this.db.prepare("SELECT * FROM task_sessions WHERE task_id = ? ORDER BY created_at DESC LIMIT 1").get(taskId) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapTaskSession(row) : undefined;
  }

  public getLatestTaskSessionByRunRole(runId: string, role: string): TaskSession | undefined {
    const row = this.db.prepare("SELECT * FROM task_sessions WHERE run_id = ? AND role = ? ORDER BY created_at DESC LIMIT 1").get(runId, role) as
      | Record<string, SqlValue>
      | undefined;

    return row ? mapTaskSession(row) : undefined;
  }

  public findAssignableTaskSession(runId: string, role: string): TaskSession | undefined {
    const row = this.db
      .prepare(
        "SELECT * FROM task_sessions WHERE run_id = ? AND role = ? AND task_id IS NULL ORDER BY created_at ASC LIMIT 1"
      )
      .get(runId, role) as Record<string, SqlValue> | undefined;

    return row ? mapTaskSession(row) : undefined;
  }

  public createSteeringEvent(event: SteeringEvent): void {
    this.db
      .prepare(
        `INSERT INTO steering_events (
          id, run_id, task_session_id, source, instruction, consumed, consumed_at, created_at
        ) VALUES (
          @id, @runId, @taskSessionId, @source, @instruction, @consumed, @consumedAt, @createdAt
        )`
      )
      .run({
        id: event.id,
        runId: event.runId,
        taskSessionId: event.taskSessionId,
        source: event.source,
        instruction: event.instruction,
        consumed: event.consumed ? 1 : 0,
        consumedAt: event.consumedAt ?? null,
        createdAt: event.createdAt
      });
  }

  public updateSteeringEvent(event: SteeringEvent): void {
    this.db
      .prepare(
        `UPDATE steering_events SET
          source = @source,
          instruction = @instruction,
          consumed = @consumed,
          consumed_at = @consumedAt
        WHERE id = @id`
      )
      .run({
        id: event.id,
        source: event.source,
        instruction: event.instruction,
        consumed: event.consumed ? 1 : 0,
        consumedAt: event.consumedAt ?? null
      });
  }

  public listSteeringEventsByRun(runId: string): SteeringEvent[] {
    const rows = this.db
      .prepare("SELECT * FROM steering_events WHERE run_id = ? ORDER BY created_at ASC")
      .all(runId) as Record<string, SqlValue>[];

    return rows.map(mapSteeringEvent);
  }

  public listSteeringEventsByTaskSession(taskSessionId: string): SteeringEvent[] {
    const rows = this.db
      .prepare("SELECT * FROM steering_events WHERE task_session_id = ? ORDER BY created_at ASC")
      .all(taskSessionId) as Record<string, SqlValue>[];

    return rows.map(mapSteeringEvent);
  }

  public listUnconsumedSteeringEvents(taskSessionId: string): SteeringEvent[] {
    const rows = this.db
      .prepare("SELECT * FROM steering_events WHERE task_session_id = ? AND consumed = 0 ORDER BY created_at ASC")
      .all(taskSessionId) as Record<string, SqlValue>[];

    return rows.map(mapSteeringEvent);
  }

  public listUnconsumedSteeringEventsByRunRole(runId: string, role: string): SteeringEvent[] {
    const rows = this.db
      .prepare(
        `SELECT steering_events.*
         FROM steering_events
         INNER JOIN task_sessions ON task_sessions.id = steering_events.task_session_id
         WHERE steering_events.run_id = ? AND task_sessions.role = ? AND steering_events.consumed = 0
         ORDER BY steering_events.created_at ASC`
      )
      .all(runId, role) as Record<string, SqlValue>[];

    return rows.map(mapSteeringEvent);
  }

  public createCoordinatorReport(report: CoordinatorReport): void {
    this.db
      .prepare(
        `INSERT INTO coordinator_reports (
          id, run_id, summary, blockers_json, completed_task_session_ids_json, open_questions_json,
          recommended_next_action, created_at
        ) VALUES (
          @id, @runId, @summary, @blockersJson, @completedTaskSessionIdsJson, @openQuestionsJson,
          @recommendedNextAction, @createdAt
        )`
      )
      .run({
        id: report.id,
        runId: report.runId,
        summary: report.summary,
        blockersJson: JSON.stringify(report.blockers),
        completedTaskSessionIdsJson: JSON.stringify(report.completedTaskSessionIds),
        openQuestionsJson: JSON.stringify(report.openQuestions),
        recommendedNextAction: report.recommendedNextAction,
        createdAt: report.createdAt
      });
  }

  public listCoordinatorReports(runId: string): CoordinatorReport[] {
    const rows = this.db
      .prepare("SELECT * FROM coordinator_reports WHERE run_id = ? ORDER BY created_at ASC")
      .all(runId) as Record<string, SqlValue>[];

    return rows.map(mapCoordinatorReport);
  }

  public createJob(job: JobRecord): void {
    this.db
      .prepare(
        `INSERT INTO jobs (
          id, run_id, kind, queue, stage, payload_json, status, attempts, max_attempts, retry_backoff_ms,
          available_at, last_error, block_reason, superseded_by_job_id, claimed_by, claimed_at, lease_expires_at, created_at, updated_at
        ) VALUES (
          @id, @runId, @kind, @queue, @stage, @payloadJson, @status, @attempts, @maxAttempts, @retryBackoffMs,
          @availableAt, @lastError, @blockReason, @supersededByJobId, @claimedBy, @claimedAt, @leaseExpiresAt, @createdAt, @updatedAt
        )`
      )
      .run(serializeJob(job));
  }

  public updateJob(job: JobRecord): void {
    this.db
      .prepare(
        `UPDATE jobs SET
          kind = @kind,
          queue = @queue,
          stage = @stage,
          payload_json = @payloadJson,
          status = @status,
          attempts = @attempts,
          max_attempts = @maxAttempts,
          retry_backoff_ms = @retryBackoffMs,
          available_at = @availableAt,
          last_error = @lastError,
          block_reason = @blockReason,
          superseded_by_job_id = @supersededByJobId,
          claimed_by = @claimedBy,
          claimed_at = @claimedAt,
          lease_expires_at = @leaseExpiresAt,
          updated_at = @updatedAt
        WHERE id = @id`
      )
      .run(serializeJob(job));
  }

  public listJobs(runId: string): JobRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM jobs WHERE run_id = ? ORDER BY created_at ASC")
      .all(runId) as Record<string, SqlValue>[];

    return rows.map(mapJob);
  }

  public listActiveJobs(runId: string): JobRecord[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM jobs WHERE run_id = ? AND status IN ('pending', 'running', 'retry_scheduled', 'blocked') ORDER BY created_at ASC"
      )
      .all(runId) as Record<string, SqlValue>[];

    return rows.map(mapJob);
  }

  public claimNextPendingJob(runId?: string, ownerId = "worker", leaseMs = 15 * 60 * 1000): JobRecord | undefined {
    const now = new Date().toISOString();
    const leaseExpiresAt = new Date(Date.now() + leaseMs).toISOString();
    const claim = this.db.transaction(() => {
      const row = (runId
        ? this.db
            .prepare(
              "SELECT * FROM jobs WHERE run_id = ? AND status IN ('pending', 'retry_scheduled') AND available_at <= ? ORDER BY created_at ASC LIMIT 1"
            )
            .get(runId, now)
        : this.db
            .prepare(
              "SELECT * FROM jobs WHERE status IN ('pending', 'retry_scheduled') AND available_at <= ? ORDER BY created_at ASC LIMIT 1"
            )
            .get(now)) as Record<string, SqlValue> | undefined;

      if (!row) {
        return undefined;
      }

      const result = this.db
        .prepare(
          `UPDATE jobs SET
            status = 'running',
            attempts = attempts + 1,
            claimed_by = ?,
            claimed_at = ?,
            lease_expires_at = ?,
            updated_at = ?,
            block_reason = NULL
          WHERE id = ? AND status IN ('pending', 'retry_scheduled')`
        )
        .run(ownerId, now, leaseExpiresAt, now, String(row.id));

      if (result.changes === 0) {
        return undefined;
      }

      const claimed = this.db.prepare("SELECT * FROM jobs WHERE id = ?").get(String(row.id)) as Record<string, SqlValue>;
      return mapJob(claimed);
    });

    return claim();
  }

  public requeueRunningJobs(currentOwnerId?: string): number {
    const now = new Date().toISOString();
    const ownerPredicate = currentOwnerId
      ? " OR claimed_by IS NULL OR claimed_by != @currentOwnerId"
      : "";
    const result = this.db
      .prepare(
        `UPDATE jobs SET
          status = 'pending',
          updated_at = @updatedAt,
          available_at = @availableAt,
          block_reason = NULL,
          claimed_by = NULL,
          claimed_at = NULL,
          lease_expires_at = NULL
        WHERE status = 'running' AND (lease_expires_at IS NULL OR lease_expires_at <= @now${ownerPredicate})`
      )
      .run({ updatedAt: now, availableAt: now, now, currentOwnerId });

    return result.changes;
  }

  public unblockJobs(runId: string): number {
    const result = this.db
      .prepare(
        "UPDATE jobs SET status = 'pending', updated_at = ?, block_reason = NULL WHERE run_id = ? AND status = 'blocked'"
      )
      .run(new Date().toISOString(), runId);

    return result.changes;
  }

  public blockPendingJobs(runId: string, reason: string): number {
    const now = new Date().toISOString();
    const result = this.db
      .prepare(
        "UPDATE jobs SET status = 'blocked', updated_at = ?, block_reason = ? WHERE run_id = ? AND status IN ('pending', 'retry_scheduled')"
      )
      .run(now, reason, runId);

    return result.changes;
  }

  public cancelActiveJobs(runId: string): number {
    const now = new Date().toISOString();
    const result = this.db
      .prepare(
        "UPDATE jobs SET status = 'canceled', updated_at = ? WHERE run_id = ? AND status IN ('pending', 'running', 'retry_scheduled', 'blocked')"
      )
      .run(now, runId);

    return result.changes;
  }

  public supersedeActiveJobs(runId: string, supersededByJobId: string): number {
    const now = new Date().toISOString();
    const result = this.db
      .prepare(
        "UPDATE jobs SET status = 'superseded', updated_at = ?, superseded_by_job_id = ?, block_reason = NULL WHERE run_id = ? AND status IN ('pending', 'running', 'retry_scheduled', 'blocked')"
      )
      .run(now, supersededByJobId, runId);

    return result.changes;
  }

  public createTraceEvent(event: TraceEvent): void {
    this.db
      .prepare(
        `INSERT INTO trace_events (id, run_id, task_id, type, actor, payload_json, timestamp)
         VALUES (@id, @runId, @taskId, @type, @actor, @payloadJson, @timestamp)`
      )
      .run({
        id: event.id,
        runId: event.runId,
        taskId: event.taskId ?? null,
        type: event.type,
        actor: event.actor,
        payloadJson: JSON.stringify(event.payload),
        timestamp: event.timestamp
      });
  }

  public listTraceEvents(runId: string): TraceEvent[] {
    const rows = this.db
      .prepare("SELECT * FROM trace_events WHERE run_id = ? ORDER BY rowid ASC")
      .all(runId) as Record<string, SqlValue>[];

    return rows.map(mapTraceEvent);
  }

  public listRecentTraceEvents(limit = 100): TraceEvent[] {
    const rows = this.db
      .prepare("SELECT * FROM trace_events ORDER BY rowid DESC LIMIT ?")
      .all(Math.max(1, Math.min(500, Math.trunc(limit)))) as Record<string, SqlValue>[];

    return rows.map(mapTraceEvent);
  }

  public listTraceEventsAfterCursor(cursor = 0, limit = 100): Array<{ cursor: number; event: TraceEvent }> {
    const rows = this.db
      .prepare("SELECT rowid AS cursor, * FROM trace_events WHERE rowid > ? ORDER BY rowid ASC LIMIT ?")
      .all(Math.max(0, Math.trunc(cursor)), Math.max(1, Math.min(500, Math.trunc(limit)))) as Record<string, SqlValue>[];

    return rows.map((row) => ({
      cursor: Number(row.cursor),
      event: mapTraceEvent(row)
    }));
  }

  public getLatestTraceCursor(): number {
    const row = this.db.prepare("SELECT COALESCE(MAX(rowid), 0) AS cursor FROM trace_events").get() as { cursor?: number | bigint } | undefined;
    return Number(row?.cursor ?? 0);
  }

  public listNotificationStates(notificationIds: string[]): NotificationState[] {
    const uniqueIds = [...new Set(notificationIds)].filter((id) => id.length > 0);
    if (uniqueIds.length === 0) {
      return [];
    }

    const placeholders = uniqueIds.map(() => "?").join(", ");
    const rows = this.db
      .prepare(`SELECT * FROM notification_states WHERE notification_id IN (${placeholders})`)
      .all(...uniqueIds) as Record<string, SqlValue>[];

    return rows.map(mapNotificationState);
  }

  public markNotificationRead(notificationId: string, timestamp: string): NotificationState {
    this.db
      .prepare(
        `INSERT INTO notification_states (notification_id, read_at, dismissed_at, updated_at)
         VALUES (?, ?, NULL, ?)
         ON CONFLICT(notification_id) DO UPDATE SET
           read_at = COALESCE(notification_states.read_at, excluded.read_at),
           updated_at = excluded.updated_at`
      )
      .run(notificationId, timestamp, timestamp);

    return this.getNotificationState(notificationId);
  }

  public markNotificationUnread(notificationId: string, timestamp: string): NotificationState {
    this.db
      .prepare(
        `INSERT INTO notification_states (notification_id, read_at, dismissed_at, updated_at)
         VALUES (?, NULL, NULL, ?)
         ON CONFLICT(notification_id) DO UPDATE SET
           read_at = NULL,
           updated_at = excluded.updated_at`
      )
      .run(notificationId, timestamp);

    return this.getNotificationState(notificationId);
  }

  public dismissNotification(notificationId: string, timestamp: string): NotificationState {
    this.db
      .prepare(
        `INSERT INTO notification_states (notification_id, read_at, dismissed_at, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(notification_id) DO UPDATE SET
           read_at = COALESCE(notification_states.read_at, excluded.read_at),
           dismissed_at = excluded.dismissed_at,
           updated_at = excluded.updated_at`
      )
      .run(notificationId, timestamp, timestamp, timestamp);

    return this.getNotificationState(notificationId);
  }

  public archiveNotification(notificationId: string, timestamp: string): NotificationState {
    this.db
      .prepare(
        `INSERT INTO notification_states (notification_id, read_at, dismissed_at, archived_at, deleted_at, updated_at)
         VALUES (?, ?, NULL, ?, NULL, ?)
         ON CONFLICT(notification_id) DO UPDATE SET
           read_at = COALESCE(notification_states.read_at, excluded.read_at),
           archived_at = excluded.archived_at,
           updated_at = excluded.updated_at`
      )
      .run(notificationId, timestamp, timestamp, timestamp);

    return this.getNotificationState(notificationId);
  }

  public deleteNotification(notificationId: string, timestamp: string): NotificationState {
    this.db
      .prepare(
        `INSERT INTO notification_states (notification_id, read_at, dismissed_at, archived_at, deleted_at, updated_at)
         VALUES (?, ?, NULL, NULL, ?, ?)
         ON CONFLICT(notification_id) DO UPDATE SET
           read_at = COALESCE(notification_states.read_at, excluded.read_at),
           deleted_at = excluded.deleted_at,
           updated_at = excluded.updated_at`
      )
      .run(notificationId, timestamp, timestamp, timestamp);

    return this.getNotificationState(notificationId);
  }

  public markAllNotificationsRead(notificationIds: string[], timestamp: string): number {
    const uniqueIds = [...new Set(notificationIds)].filter((id) => id.length > 0);
    if (uniqueIds.length === 0) {
      return 0;
    }

    const statement = this.db.prepare(
      `INSERT INTO notification_states (notification_id, read_at, dismissed_at, updated_at)
       VALUES (?, ?, NULL, ?)
       ON CONFLICT(notification_id) DO UPDATE SET
         read_at = COALESCE(notification_states.read_at, excluded.read_at),
         updated_at = excluded.updated_at`
    );
    const transaction = this.db.transaction((ids: string[]) => {
      for (const id of ids) {
        statement.run(id, timestamp, timestamp);
      }
    });
    transaction(uniqueIds);
    return uniqueIds.length;
  }

  private getNotificationState(notificationId: string): NotificationState {
    const row = this.db
      .prepare("SELECT * FROM notification_states WHERE notification_id = ?")
      .get(notificationId) as Record<string, SqlValue> | undefined;

    if (!row) {
      throw new Error(`Notification state not found after update: ${notificationId}`);
    }
    return mapNotificationState(row);
  }

  public createApproval(approval: ApprovalCheckpoint): void {
    this.db
      .prepare(
        `INSERT INTO approvals (
          id, run_id, action_type, action_class, risk_level, reason, evidence_json, policy_decision_json,
          status, reviewer_decision, timestamps_json
        ) VALUES (
          @id, @runId, @actionType, @actionClass, @riskLevel, @reason, @evidenceJson, @policyDecisionJson,
          @status, @reviewerDecision, @timestampsJson
        )`
      )
      .run({
        id: approval.id,
        runId: approval.runId,
        actionType: approval.actionType,
        actionClass: approval.actionClass,
        riskLevel: approval.riskLevel,
        reason: approval.reason,
        evidenceJson: JSON.stringify(approval.evidence),
        policyDecisionJson: JSON.stringify(approval.policyDecision),
        status: approval.status,
        reviewerDecision: approval.reviewerDecision ?? null,
        timestampsJson: JSON.stringify(approval.timestamps)
      });
  }

  public updateApproval(approval: ApprovalCheckpoint): void {
    this.db
      .prepare(
        `UPDATE approvals SET
          action_type = @actionType,
          action_class = @actionClass,
          risk_level = @riskLevel,
          reason = @reason,
          evidence_json = @evidenceJson,
          policy_decision_json = @policyDecisionJson,
          status = @status,
          reviewer_decision = @reviewerDecision,
          timestamps_json = @timestampsJson
        WHERE id = @id`
      )
      .run({
        id: approval.id,
        actionType: approval.actionType,
        actionClass: approval.actionClass,
        riskLevel: approval.riskLevel,
        reason: approval.reason,
        evidenceJson: JSON.stringify(approval.evidence),
        policyDecisionJson: JSON.stringify(approval.policyDecision),
        status: approval.status,
        reviewerDecision: approval.reviewerDecision ?? null,
        timestampsJson: JSON.stringify(approval.timestamps)
      });
  }

  public updatePendingApprovalDecision(approval: ApprovalCheckpoint): boolean {
    const result = this.db
      .prepare(
        `UPDATE approvals SET
          action_type = @actionType,
          action_class = @actionClass,
          risk_level = @riskLevel,
          reason = @reason,
          evidence_json = @evidenceJson,
          policy_decision_json = @policyDecisionJson,
          status = @status,
          reviewer_decision = @reviewerDecision,
          timestamps_json = @timestampsJson
        WHERE id = @id AND status = 'pending'`
      )
      .run({
        id: approval.id,
        actionType: approval.actionType,
        actionClass: approval.actionClass,
        riskLevel: approval.riskLevel,
        reason: approval.reason,
        evidenceJson: JSON.stringify(approval.evidence),
        policyDecisionJson: JSON.stringify(approval.policyDecision),
        status: approval.status,
        reviewerDecision: approval.reviewerDecision ?? null,
        timestampsJson: JSON.stringify(approval.timestamps)
      });

    return result.changes === 1;
  }

  public getApproval(id: string): ApprovalCheckpoint | undefined {
    const row = this.db.prepare("SELECT * FROM approvals WHERE id = ?").get(id) as
      | Record<string, SqlValue>
      | undefined;

    if (!row) {
      return undefined;
    }

    return mapApproval(row);
  }

  public listApprovals(runId: string): ApprovalCheckpoint[] {
    const rows = this.db
      .prepare("SELECT * FROM approvals WHERE run_id = ? ORDER BY id ASC")
      .all(runId) as Record<string, SqlValue>[];

    return rows.map(mapApproval);
  }

  public createEvaluation(result: EvaluationResult): void {
    this.db
      .prepare(
        `INSERT INTO evaluations (
          id, run_id, task_id, evaluator_type, status, findings_json, artifacts_json, timestamp
        ) VALUES (
          @id, @runId, @taskId, @evaluatorType, @status, @findingsJson, @artifactsJson, @timestamp
        )`
      )
      .run({
        id: result.id,
        runId: result.runId,
        taskId: result.taskId ?? null,
        evaluatorType: result.evaluatorType,
        status: result.status,
        findingsJson: JSON.stringify(result.findings),
        artifactsJson: JSON.stringify(result.artifacts),
        timestamp: result.timestamp
      });
  }

  public listEvaluations(runId: string): EvaluationResult[] {
    const rows = this.db
      .prepare("SELECT * FROM evaluations WHERE run_id = ? ORDER BY timestamp ASC")
      .all(runId) as Record<string, SqlValue>[];

    return rows.map((row) => ({
      id: String(row.id),
      runId: String(row.run_id),
      taskId: row.task_id ? String(row.task_id) : undefined,
      evaluatorType: String(row.evaluator_type),
      status: String(row.status) as EvaluationResult["status"],
      findings: parseJson<string[]>(String(row.findings_json)),
      artifacts: parseJson<string[]>(String(row.artifacts_json)),
      timestamp: String(row.timestamp)
    }));
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL,
        description TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY,
        workflow_template_id TEXT NOT NULL,
        worker_provider TEXT NOT NULL DEFAULT 'builtin',
        worker_model TEXT,
        status TEXT NOT NULL CHECK(status IN ('queued', 'running', 'paused', 'waiting_for_approval', 'completed', 'failed', 'canceled')),
        current_stage TEXT NOT NULL CHECK(current_stage IN ('intake', 'plan', 'prepare', 'execute', 'verify', 'repair', 'review', 'finalize')),
        goal TEXT NOT NULL,
        workspace_path TEXT NOT NULL,
        repo_path TEXT NOT NULL,
        verifier_command_json TEXT NOT NULL,
        request_external_write INTEGER NOT NULL,
        model_routing_decision_json TEXT,
        repair_count INTEGER NOT NULL DEFAULT 0,
        display_name TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS provider_health_check_records (
        id TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        status TEXT NOT NULL,
        readiness TEXT NOT NULL,
        configured INTEGER NOT NULL,
        execution TEXT NOT NULL,
        execution_available INTEGER NOT NULL,
        default_model TEXT NOT NULL,
        detail TEXT NOT NULL,
        credential_json TEXT NOT NULL,
        catalog_source TEXT NOT NULL,
        model_count INTEGER NOT NULL,
        models_preview_json TEXT NOT NULL,
        last_checked_at TEXT NOT NULL,
        last_error TEXT,
        binary_path TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS provider_health_check_records_provider_checked_idx
        ON provider_health_check_records(provider, last_checked_at DESC);

      CREATE TABLE IF NOT EXISTS capability_records (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        name TEXT NOT NULL,
        version TEXT,
        state TEXT NOT NULL,
        source TEXT NOT NULL,
        description TEXT,
        policy_classes_json TEXT NOT NULL,
        profile_ids_json TEXT NOT NULL,
        tool_allowlist_json TEXT NOT NULL,
        owner TEXT,
        risk_level TEXT,
        requires_review INTEGER NOT NULL DEFAULT 0,
        review_status TEXT,
        reviewed_at TEXT,
        reviewer TEXT,
        review_notes_json TEXT NOT NULL DEFAULT '[]',
        required_inputs_json TEXT NOT NULL DEFAULT '[]',
        smoke_status TEXT,
        smoke_command_json TEXT,
        last_smoke_at TEXT,
        last_failure TEXT,
        isolation_boundary TEXT,
        metadata_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS automation_definitions (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        status TEXT NOT NULL,
        version INTEGER NOT NULL,
        mode TEXT NOT NULL,
        trigger_json TEXT NOT NULL,
        workflow_template_id TEXT NOT NULL,
        request TEXT NOT NULL,
        worker_json TEXT NOT NULL,
        repo_path TEXT NOT NULL,
        verifier_command_json TEXT NOT NULL,
        request_external_write INTEGER NOT NULL,
        approval_policy_class TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS automation_events (
        id TEXT PRIMARY KEY,
        automation_id TEXT NOT NULL,
        type TEXT NOT NULL,
        message TEXT NOT NULL,
        run_id TEXT,
        metadata_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS automation_runs (
        id TEXT PRIMARY KEY,
        automation_id TEXT NOT NULL,
        run_id TEXT NOT NULL,
        trigger_type TEXT NOT NULL,
        trigger_source TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS saved_workflows (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        workflow_kind TEXT NOT NULL DEFAULT 'automation' CHECK(workflow_kind IN ('automation', 'project')),
        draft_json TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notification_states (
        notification_id TEXT PRIMARY KEY,
        read_at TEXT,
        dismissed_at TEXT,
        archived_at TEXT,
        deleted_at TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        role TEXT NOT NULL,
        objective TEXT NOT NULL,
        inputs_json TEXT NOT NULL,
        expected_outputs_json TEXT NOT NULL,
        tool_allowlist_json TEXT NOT NULL,
        budget_json TEXT NOT NULL,
        verifier_json TEXT NOT NULL,
        stop_conditions_json TEXT NOT NULL,
        escalation_rules_json TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('pending', 'running', 'completed', 'failed')),
        output_json TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS context_packets (
        id TEXT PRIMARY KEY,
        scope TEXT NOT NULL,
        run_id TEXT NOT NULL,
        task_session_id TEXT,
        task_id TEXT,
        conversation_id TEXT,
        packet_json TEXT NOT NULL,
        packet_sha256 TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS context_packets_run_id_idx ON context_packets(run_id);
      CREATE INDEX IF NOT EXISTS context_packets_task_session_id_idx ON context_packets(task_session_id);
      CREATE INDEX IF NOT EXISTS context_packets_task_id_idx ON context_packets(task_id);

      CREATE TABLE IF NOT EXISTS trace_events (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        task_id TEXT,
        type TEXT NOT NULL,
        actor TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        timestamp TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS agent_profiles (
        id TEXT PRIMARY KEY,
        role TEXT NOT NULL,
        label TEXT NOT NULL,
        description TEXT,
        status TEXT NOT NULL,
        source TEXT NOT NULL,
        version TEXT NOT NULL,
        workflow_template_id TEXT,
        provider TEXT,
        model TEXT,
        prompt_profile TEXT,
        tool_allowlist_json TEXT NOT NULL,
        approval_policy_class TEXT,
        skill_ids_json TEXT NOT NULL,
        allowed_policy_classes_json TEXT NOT NULL,
        metadata_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS agent_profile_change_requests (
        id TEXT PRIMARY KEY,
        target_profile_id TEXT,
        proposed_profile_json TEXT NOT NULL,
        status TEXT NOT NULL,
        requested_by TEXT NOT NULL,
        reason TEXT NOT NULL,
        reviewer_note TEXT,
        timestamps_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS delegation_plans (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        coordinator_profile_json TEXT NOT NULL,
        user_request TEXT NOT NULL,
        goal_interpretation TEXT NOT NULL,
        tasks_json TEXT NOT NULL,
        risks_json TEXT NOT NULL,
        approval_expectations_json TEXT NOT NULL,
        status TEXT NOT NULL,
        artifact_path TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS conversation_sessions (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        status TEXT NOT NULL,
        origin TEXT NOT NULL,
        conversation_type TEXT,
        project_path TEXT,
        project_name TEXT,
        project_kind TEXT,
        audio_provider TEXT,
        audio_model TEXT,
        audio_voice TEXT,
        active_run_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS conversation_events (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        source TEXT NOT NULL,
        type TEXT NOT NULL,
        content TEXT NOT NULL,
        run_id TEXT,
        task_session_id TEXT,
        metadata_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS conversation_runtime_events (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        run_id TEXT,
        task_session_id TEXT,
        coordinator_turn_id TEXT,
        kind TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('started', 'completed', 'failed', 'blocked', 'info')),
        title TEXT NOT NULL,
        summary TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS coordinator_turns (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        source_event_id TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('running', 'completed', 'failed', 'blocked')),
        tool_calls_json TEXT NOT NULL,
        tool_results_json TEXT NOT NULL,
        action_plan_json TEXT,
        validation_errors_json TEXT NOT NULL,
        executed_action_ids_json TEXT NOT NULL,
        git_operations_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS coordinator_plans (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        source_event_id TEXT,
        title TEXT NOT NULL,
        goal TEXT NOT NULL,
        summary TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('draft', 'ready', 'executing', 'superseded', 'completed', 'blocked')),
        steps_json TEXT NOT NULL,
        assumptions_json TEXT NOT NULL,
        risks_json TEXT NOT NULL,
        notes_json TEXT NOT NULL,
        references_json TEXT NOT NULL,
        supersedes_plan_id TEXT,
        run_ids_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS coordinator_design_docs (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        source_event_id TEXT,
        title TEXT NOT NULL,
        summary TEXT NOT NULL,
        content TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('draft', 'accepted', 'superseded', 'archived')),
        decisions_json TEXT NOT NULL,
        open_questions_json TEXT NOT NULL,
        notes_json TEXT NOT NULL,
        references_json TEXT NOT NULL,
        supersedes_design_doc_id TEXT,
        superseded_by_design_doc_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS coordinator_execution_graphs (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        source_event_id TEXT,
        design_doc_id TEXT,
        title TEXT NOT NULL,
        summary TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('draft', 'ready', 'running', 'paused', 'completed', 'blocked', 'superseded')),
        nodes_json TEXT NOT NULL,
        notes_json TEXT NOT NULL,
        references_json TEXT NOT NULL,
        run_ids_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS project_context_documents (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        project_path TEXT NOT NULL,
        project_name TEXT,
        project_kind TEXT,
        title TEXT NOT NULL,
        summary TEXT,
        document_type TEXT NOT NULL CHECK(document_type IN ('plan', 'spec', 'note', 'decision', 'guidance', 'upload', 'research-source', 'research-asset', 'run-output')),
        source TEXT NOT NULL CHECK(source IN ('user', 'coordinator', 'system', 'run', 'upload')),
        status TEXT NOT NULL CHECK(status IN ('active', 'archived')),
        include_mode TEXT NOT NULL CHECK(include_mode IN ('pinned', 'retrieval', 'manual')),
        content_path TEXT,
        original_path TEXT,
        mime_type TEXT,
        preview_type TEXT,
        source_uri TEXT,
        conversation_id TEXT,
        conversation_event_id TEXT,
        run_id TEXT,
        task_session_id TEXT,
        knowledge_collection_id TEXT,
        knowledge_document_id TEXT,
        tags_json TEXT NOT NULL,
        metadata_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        archived_at TEXT
      );

      CREATE TABLE IF NOT EXISTS planner_artifacts (
        id TEXT PRIMARY KEY,
        source TEXT NOT NULL CHECK(source IN ('gmail', 'google-calendar', 'slack')),
        source_id TEXT NOT NULL,
        account_id TEXT NOT NULL,
        title TEXT NOT NULL,
        body_preview TEXT NOT NULL,
        sender TEXT NOT NULL,
        received_at TEXT,
        etag TEXT NOT NULL DEFAULT '',
        is_redacted INTEGER NOT NULL DEFAULT 0,
        source_data_json TEXT NOT NULL,
        assessment_json TEXT,
        override_json TEXT NOT NULL,
        knowledge_collection_id TEXT,
        knowledge_document_id TEXT,
        status TEXT NOT NULL CHECK(status IN ('active', 'archived', 'deleted', 'errored')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(source, account_id, source_id)
      );

      CREATE TABLE IF NOT EXISTS planner_refresh_runs (
        id TEXT PRIMARY KEY,
        source TEXT NOT NULL CHECK(source IN ('gmail', 'google-calendar', 'slack')),
        account_id TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('pending', 'running', 'completed', 'failed', 'canceled')),
        started_at TEXT NOT NULL,
        completed_at TEXT,
        processed_count INTEGER NOT NULL DEFAULT 0,
        skipped_count INTEGER NOT NULL DEFAULT 0,
        error_count INTEGER NOT NULL DEFAULT 0,
        metadata_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS planner_source_state (
        source TEXT NOT NULL CHECK(source IN ('gmail', 'google-calendar', 'slack')),
        account_id TEXT NOT NULL,
        key TEXT NOT NULL,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY(source, account_id, key)
      );

      CREATE TABLE IF NOT EXISTS planner_tasks (
        id TEXT PRIMARY KEY,
        artifact_id TEXT,
        is_manual INTEGER NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        priority TEXT NOT NULL CHECK(priority IN ('low', 'medium', 'high')),
        state TEXT NOT NULL CHECK(state IN ('open', 'done', 'snoozed', 'archived')),
        due_date TEXT,
        scheduled_date TEXT,
        completed_at TEXT,
        sort_order REAL,
        metadata_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY(artifact_id) REFERENCES planner_artifacts(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS planner_conflict_suppressions (
        conflict_id TEXT PRIMARY KEY,
        reason TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS planner_settings (
        id TEXT PRIMARY KEY,
        settings_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS memory_records (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        scope TEXT NOT NULL,
        content TEXT NOT NULL,
        source TEXT NOT NULL,
        confidence REAL NOT NULL,
        status TEXT NOT NULL,
        run_id TEXT,
        conversation_id TEXT,
        task_session_id TEXT,
        tags_json TEXT NOT NULL,
        metadata_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS memory_candidates (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        scope TEXT NOT NULL,
        content TEXT NOT NULL,
        source TEXT NOT NULL,
        confidence REAL NOT NULL,
        status TEXT NOT NULL,
        run_id TEXT,
        conversation_id TEXT,
        task_session_id TEXT,
        evidence_event_ids_json TEXT NOT NULL,
        tags_json TEXT NOT NULL,
        metadata_json TEXT NOT NULL,
        promoted_memory_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS memory_review_reports (
        id TEXT PRIMARY KEY,
        generated_at TEXT NOT NULL,
        filters_json TEXT NOT NULL,
        candidate_count INTEGER NOT NULL,
        active_memory_count INTEGER NOT NULL,
        duplicate_groups_json TEXT NOT NULL,
        conflict_groups_json TEXT NOT NULL,
        stale_memory_ids_json TEXT NOT NULL,
        recommendations_json TEXT NOT NULL,
        archived_memory_ids_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS model_routing_policies (
        id TEXT PRIMARY KEY,
        status TEXT NOT NULL,
        role TEXT,
        workflow_template_id TEXT,
        task_kind TEXT,
        privacy TEXT,
        preferred_provider TEXT NOT NULL,
        preferred_model TEXT,
        fallback_providers_json TEXT NOT NULL,
        requires_approval_for_remote INTEGER NOT NULL,
        rationale TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS secret_records (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        kind TEXT NOT NULL,
        provider TEXT,
        description TEXT,
        status TEXT NOT NULL,
        storage TEXT NOT NULL,
        value_sha256 TEXT NOT NULL,
        value_preview TEXT NOT NULL,
        metadata_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        last_checked_at TEXT
      );

      CREATE TABLE IF NOT EXISTS oauth_connector_accounts (
        id TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        connector_id TEXT NOT NULL,
        label TEXT NOT NULL,
        status TEXT NOT NULL,
        scopes_json TEXT NOT NULL,
        client_id TEXT NOT NULL,
        client_secret_id TEXT NOT NULL,
        token_secret_id TEXT,
        redirect_uri TEXT NOT NULL,
        authorization_endpoint TEXT NOT NULL,
        token_endpoint TEXT NOT NULL,
        state TEXT NOT NULL,
        account_email TEXT,
        expires_at TEXT,
        last_refreshed_at TEXT,
        last_error TEXT,
        metadata_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS plaid_connector_configs (
        id TEXT PRIMARY KEY,
        environment TEXT NOT NULL CHECK(environment IN ('sandbox', 'development', 'production')),
        client_id TEXT NOT NULL,
        app_secret_id TEXT NOT NULL,
        products_json TEXT NOT NULL,
        country_codes_json TEXT NOT NULL,
        language TEXT NOT NULL,
        redirect_uri TEXT,
        webhook_url TEXT,
        status TEXT NOT NULL CHECK(status IN ('configured', 'incomplete', 'error')),
        last_smoke_checked_at TEXT,
        last_smoke_status TEXT CHECK(last_smoke_status IN ('passed', 'failed') OR last_smoke_status IS NULL),
        last_error TEXT,
        metadata_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS plaid_connections (
        id TEXT PRIMARY KEY,
        owner_scope TEXT NOT NULL CHECK(owner_scope IN ('user', 'workspace', 'project')),
        owner_id TEXT NOT NULL,
        label TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('active', 'disabled', 'deleted')),
        metadata_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS plaid_items (
        id TEXT PRIMARY KEY,
        connection_id TEXT NOT NULL,
        plaid_item_id TEXT NOT NULL UNIQUE,
        institution_id TEXT,
        institution_name TEXT,
        access_token_secret_id TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('pending', 'active', 'login-required', 'consent-expired', 'error', 'disconnected')),
        available_products_json TEXT NOT NULL,
        billed_products_json TEXT NOT NULL,
        consent_expires_at TEXT,
        webhook_url TEXT,
        last_webhook_at TEXT,
        last_successful_sync_at TEXT,
        last_error TEXT,
        metadata_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY(connection_id) REFERENCES plaid_connections(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS plaid_accounts (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL,
        plaid_account_id TEXT NOT NULL,
        name TEXT NOT NULL,
        official_name TEXT,
        mask TEXT,
        type TEXT NOT NULL,
        subtype TEXT,
        iso_currency_code TEXT,
        unofficial_currency_code TEXT,
        status TEXT NOT NULL CHECK(status IN ('active', 'disabled', 'deleted')),
        workflow_enabled INTEGER NOT NULL DEFAULT 0,
        metadata_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(item_id, plaid_account_id),
        FOREIGN KEY(item_id) REFERENCES plaid_items(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS plaid_webhook_events (
        id TEXT PRIMARY KEY,
        plaid_item_id TEXT,
        item_id TEXT,
        webhook_type TEXT,
        webhook_code TEXT,
        body_sha256 TEXT NOT NULL,
        headers_json TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('received', 'verified', 'rejected', 'processed', 'failed')),
        rejection_reason TEXT,
        processed_at TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY(item_id) REFERENCES plaid_items(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS plaid_sync_cursors (
        item_id TEXT PRIMARY KEY,
        cursor TEXT,
        status TEXT NOT NULL CHECK(status IN ('never-synced', 'syncing', 'synced', 'error')),
        last_synced_at TEXT,
        last_error TEXT,
        updated_at TEXT NOT NULL,
        FOREIGN KEY(item_id) REFERENCES plaid_items(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS audio_sessions (
        id TEXT PRIMARY KEY,
        conversation_id TEXT,
        status TEXT NOT NULL,
        mode TEXT NOT NULL,
        provider TEXT NOT NULL,
        model TEXT,
        voice TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        ended_at TEXT
      );

      CREATE TABLE IF NOT EXISTS audio_events (
        id TEXT PRIMARY KEY,
        audio_session_id TEXT NOT NULL,
        type TEXT NOT NULL,
        source TEXT NOT NULL,
        content TEXT NOT NULL,
        metadata_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS task_sessions (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        task_id TEXT,
        delegated_task_id TEXT,
        parent_session_id TEXT,
        role TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('planned', 'running', 'completed', 'failed', 'blocked', 'canceled')),
        objective TEXT NOT NULL,
        agent_profile_json TEXT,
        dependency_session_ids_json TEXT NOT NULL DEFAULT '[]',
        expected_artifact_paths_json TEXT NOT NULL DEFAULT '[]',
        dispatch_reason TEXT NOT NULL DEFAULT 'direct-task',
        attempt INTEGER NOT NULL DEFAULT 1,
        summary TEXT,
        artifact_paths_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS steering_events (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        task_session_id TEXT NOT NULL,
        source TEXT NOT NULL,
        instruction TEXT NOT NULL,
        consumed INTEGER NOT NULL,
        consumed_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS coordinator_reports (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        summary TEXT NOT NULL,
        blockers_json TEXT NOT NULL,
        completed_task_session_ids_json TEXT NOT NULL,
        open_questions_json TEXT NOT NULL,
        recommended_next_action TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS approvals (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        action_type TEXT NOT NULL,
        action_class TEXT NOT NULL DEFAULT 'external-write-requires-approval',
        risk_level TEXT NOT NULL DEFAULT 'high',
        reason TEXT NOT NULL,
        evidence_json TEXT NOT NULL,
        policy_decision_json TEXT NOT NULL DEFAULT '{}',
        status TEXT NOT NULL CHECK(status IN ('pending', 'approved', 'rejected')),
        reviewer_decision TEXT,
        timestamps_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS evaluations (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        task_id TEXT,
        evaluator_type TEXT NOT NULL,
        status TEXT NOT NULL,
        findings_json TEXT NOT NULL,
        artifacts_json TEXT NOT NULL,
        timestamp TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS jobs (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        queue TEXT NOT NULL,
        stage TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('pending', 'running', 'retry_scheduled', 'completed', 'failed', 'blocked', 'superseded', 'canceled')),
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 2,
        retry_backoff_ms INTEGER NOT NULL DEFAULT 100,
        available_at TEXT NOT NULL,
        last_error TEXT,
        block_reason TEXT,
        superseded_by_job_id TEXT,
        claimed_by TEXT,
        claimed_at TEXT,
        lease_expires_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);

    const existingJobColumns = new Set(
      (this.db.prepare("PRAGMA table_info(jobs)").all() as Array<{ name: string }>).map((row) => row.name)
    );
    const existingRunColumns = new Set(
      (this.db.prepare("PRAGMA table_info(runs)").all() as Array<{ name: string }>).map((row) => row.name)
    );
    const existingApprovalColumns = new Set(
      (this.db.prepare("PRAGMA table_info(approvals)").all() as Array<{ name: string }>).map((row) => row.name)
    );
    const existingTaskSessionColumns = new Set(
      (this.db.prepare("PRAGMA table_info(task_sessions)").all() as Array<{ name: string }>).map((row) => row.name)
    );
    const existingCapabilityColumns = new Set(
      (this.db.prepare("PRAGMA table_info(capability_records)").all() as Array<{ name: string }>).map((row) => row.name)
    );
    const existingCoordinatorTurnColumns = new Set(
      (this.db.prepare("PRAGMA table_info(coordinator_turns)").all() as Array<{ name: string }>).map((row) => row.name)
    );
    const existingConversationSessionColumns = new Set(
      (this.db.prepare("PRAGMA table_info(conversation_sessions)").all() as Array<{ name: string }>).map((row) => row.name)
    );
    const existingAudioSessionColumns = new Set(
      (this.db.prepare("PRAGMA table_info(audio_sessions)").all() as Array<{ name: string }>).map((row) => row.name)
    );
    const existingNotificationStateColumns = new Set(
      (this.db.prepare("PRAGMA table_info(notification_states)").all() as Array<{ name: string }>).map((row) => row.name)
    );
    const existingSavedWorkflowColumns = new Set(
      (this.db.prepare("PRAGMA table_info(saved_workflows)").all() as Array<{ name: string }>).map((row) => row.name)
    );

    if (!existingSavedWorkflowColumns.has("workflow_kind")) {
      this.db.exec("ALTER TABLE saved_workflows ADD COLUMN workflow_kind TEXT NOT NULL DEFAULT 'automation';");
    }
    if (!existingRunColumns.has("worker_provider")) {
      this.db.exec("ALTER TABLE runs ADD COLUMN worker_provider TEXT NOT NULL DEFAULT 'builtin';");
    }
    if (!existingNotificationStateColumns.has("archived_at")) {
      this.db.exec("ALTER TABLE notification_states ADD COLUMN archived_at TEXT;");
    }
    if (!existingNotificationStateColumns.has("deleted_at")) {
      this.db.exec("ALTER TABLE notification_states ADD COLUMN deleted_at TEXT;");
    }

    if (!existingRunColumns.has("worker_model")) {
      this.db.exec("ALTER TABLE runs ADD COLUMN worker_model TEXT;");
    }

    if (!existingRunColumns.has("display_name")) {
      this.db.exec("ALTER TABLE runs ADD COLUMN display_name TEXT;");
    }

    if (!existingRunColumns.has("model_routing_decision_json")) {
      this.db.exec("ALTER TABLE runs ADD COLUMN model_routing_decision_json TEXT;");
    }

    if (!existingJobColumns.has("max_attempts")) {
      this.db.exec("ALTER TABLE jobs ADD COLUMN max_attempts INTEGER NOT NULL DEFAULT 2;");
    }

    if (!existingJobColumns.has("retry_backoff_ms")) {
      this.db.exec("ALTER TABLE jobs ADD COLUMN retry_backoff_ms INTEGER NOT NULL DEFAULT 100;");
    }

    if (!existingJobColumns.has("block_reason")) {
      this.db.exec("ALTER TABLE jobs ADD COLUMN block_reason TEXT;");
    }

    if (!existingJobColumns.has("superseded_by_job_id")) {
      this.db.exec("ALTER TABLE jobs ADD COLUMN superseded_by_job_id TEXT;");
    }

    if (!existingJobColumns.has("claimed_by")) {
      this.db.exec("ALTER TABLE jobs ADD COLUMN claimed_by TEXT;");
    }

    if (!existingJobColumns.has("claimed_at")) {
      this.db.exec("ALTER TABLE jobs ADD COLUMN claimed_at TEXT;");
    }

    if (!existingJobColumns.has("lease_expires_at")) {
      this.db.exec("ALTER TABLE jobs ADD COLUMN lease_expires_at TEXT;");
    }

    if (!existingApprovalColumns.has("action_class")) {
      this.db.exec("ALTER TABLE approvals ADD COLUMN action_class TEXT NOT NULL DEFAULT 'external-write-requires-approval';");
    }

    if (!existingApprovalColumns.has("risk_level")) {
      this.db.exec("ALTER TABLE approvals ADD COLUMN risk_level TEXT NOT NULL DEFAULT 'high';");
    }

    if (!existingApprovalColumns.has("policy_decision_json")) {
      this.db.exec("ALTER TABLE approvals ADD COLUMN policy_decision_json TEXT NOT NULL DEFAULT '{}';");
    }

    if (!existingTaskSessionColumns.has("parent_session_id")) {
      this.db.exec("ALTER TABLE task_sessions ADD COLUMN parent_session_id TEXT;");
    }

    if (!existingTaskSessionColumns.has("dependency_session_ids_json")) {
      this.db.exec("ALTER TABLE task_sessions ADD COLUMN dependency_session_ids_json TEXT NOT NULL DEFAULT '[]';");
    }

    if (!existingTaskSessionColumns.has("expected_artifact_paths_json")) {
      this.db.exec("ALTER TABLE task_sessions ADD COLUMN expected_artifact_paths_json TEXT NOT NULL DEFAULT '[]';");
    }

    if (!existingTaskSessionColumns.has("dispatch_reason")) {
      this.db.exec("ALTER TABLE task_sessions ADD COLUMN dispatch_reason TEXT NOT NULL DEFAULT 'direct-task';");
    }

    if (!existingTaskSessionColumns.has("attempt")) {
      this.db.exec("ALTER TABLE task_sessions ADD COLUMN attempt INTEGER NOT NULL DEFAULT 1;");
    }

    if (!existingCapabilityColumns.has("owner")) {
      this.db.exec("ALTER TABLE capability_records ADD COLUMN owner TEXT;");
    }

    if (!existingCapabilityColumns.has("risk_level")) {
      this.db.exec("ALTER TABLE capability_records ADD COLUMN risk_level TEXT;");
    }

    if (!existingCapabilityColumns.has("requires_review")) {
      this.db.exec("ALTER TABLE capability_records ADD COLUMN requires_review INTEGER NOT NULL DEFAULT 0;");
    }

    if (!existingCapabilityColumns.has("review_status")) {
      this.db.exec("ALTER TABLE capability_records ADD COLUMN review_status TEXT;");
    }

    if (!existingCapabilityColumns.has("reviewed_at")) {
      this.db.exec("ALTER TABLE capability_records ADD COLUMN reviewed_at TEXT;");
    }

    if (!existingCapabilityColumns.has("reviewer")) {
      this.db.exec("ALTER TABLE capability_records ADD COLUMN reviewer TEXT;");
    }

    if (!existingCapabilityColumns.has("review_notes_json")) {
      this.db.exec("ALTER TABLE capability_records ADD COLUMN review_notes_json TEXT NOT NULL DEFAULT '[]';");
    }

    if (!existingCapabilityColumns.has("required_inputs_json")) {
      this.db.exec("ALTER TABLE capability_records ADD COLUMN required_inputs_json TEXT NOT NULL DEFAULT '[]';");
    }

    if (!existingCapabilityColumns.has("smoke_command_json")) {
      this.db.exec("ALTER TABLE capability_records ADD COLUMN smoke_command_json TEXT;");
    }

    if (!existingCapabilityColumns.has("last_smoke_at")) {
      this.db.exec("ALTER TABLE capability_records ADD COLUMN last_smoke_at TEXT;");
    }

    if (!existingCoordinatorTurnColumns.has("git_operations_json")) {
      this.db.exec("ALTER TABLE coordinator_turns ADD COLUMN git_operations_json TEXT NOT NULL DEFAULT '[]';");
    }

    if (!existingConversationSessionColumns.has("project_path")) {
      this.db.exec("ALTER TABLE conversation_sessions ADD COLUMN project_path TEXT;");
    }

    if (!existingConversationSessionColumns.has("project_name")) {
      this.db.exec("ALTER TABLE conversation_sessions ADD COLUMN project_name TEXT;");
    }

    if (!existingConversationSessionColumns.has("conversation_type")) {
      this.db.exec("ALTER TABLE conversation_sessions ADD COLUMN conversation_type TEXT;");
    }

    if (!existingConversationSessionColumns.has("project_kind")) {
      this.db.exec("ALTER TABLE conversation_sessions ADD COLUMN project_kind TEXT;");
    }

    if (!existingConversationSessionColumns.has("audio_provider")) {
      this.db.exec("ALTER TABLE conversation_sessions ADD COLUMN audio_provider TEXT;");
    }

    if (!existingConversationSessionColumns.has("audio_model")) {
      this.db.exec("ALTER TABLE conversation_sessions ADD COLUMN audio_model TEXT;");
    }

    if (!existingConversationSessionColumns.has("audio_voice")) {
      this.db.exec("ALTER TABLE conversation_sessions ADD COLUMN audio_voice TEXT;");
    }

    if (!existingAudioSessionColumns.has("model")) {
      this.db.exec("ALTER TABLE audio_sessions ADD COLUMN model TEXT;");
    }

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS coordinator_plans (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        source_event_id TEXT,
        title TEXT NOT NULL,
        goal TEXT NOT NULL,
        summary TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('draft', 'ready', 'executing', 'superseded', 'completed', 'blocked')),
        steps_json TEXT NOT NULL,
        assumptions_json TEXT NOT NULL,
        risks_json TEXT NOT NULL,
        notes_json TEXT NOT NULL,
        references_json TEXT NOT NULL,
        supersedes_plan_id TEXT,
        run_ids_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS coordinator_design_docs (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        source_event_id TEXT,
        title TEXT NOT NULL,
        summary TEXT NOT NULL,
        content TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('draft', 'accepted', 'superseded', 'archived')),
        decisions_json TEXT NOT NULL,
        open_questions_json TEXT NOT NULL,
        notes_json TEXT NOT NULL,
        references_json TEXT NOT NULL,
        supersedes_design_doc_id TEXT,
        superseded_by_design_doc_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS coordinator_execution_graphs (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        source_event_id TEXT,
        design_doc_id TEXT,
        title TEXT NOT NULL,
        summary TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('draft', 'ready', 'running', 'paused', 'completed', 'blocked', 'superseded')),
        nodes_json TEXT NOT NULL,
        notes_json TEXT NOT NULL,
        references_json TEXT NOT NULL,
        run_ids_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS conversation_runtime_events (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        run_id TEXT,
        task_session_id TEXT,
        coordinator_turn_id TEXT,
        kind TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('started', 'completed', 'failed', 'blocked', 'info')),
        title TEXT NOT NULL,
        summary TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS runs_status_updated_idx ON runs(status, updated_at DESC);
      CREATE INDEX IF NOT EXISTS runs_workflow_status_idx ON runs(workflow_template_id, status);
      CREATE INDEX IF NOT EXISTS jobs_status_available_idx ON jobs(status, available_at, created_at);
      CREATE INDEX IF NOT EXISTS jobs_run_status_idx ON jobs(run_id, status, created_at);
      CREATE INDEX IF NOT EXISTS approvals_run_status_idx ON approvals(run_id, status);
      CREATE INDEX IF NOT EXISTS approvals_status_idx ON approvals(status);
      CREATE INDEX IF NOT EXISTS tasks_run_status_idx ON tasks(run_id, status);
      CREATE INDEX IF NOT EXISTS task_sessions_run_status_idx ON task_sessions(run_id, status, updated_at);
      CREATE INDEX IF NOT EXISTS trace_events_run_timestamp_idx ON trace_events(run_id, timestamp);
      CREATE INDEX IF NOT EXISTS automation_events_automation_created_idx ON automation_events(automation_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS automation_runs_automation_created_idx ON automation_runs(automation_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS capability_records_kind_state_idx ON capability_records(kind, state);
      CREATE INDEX IF NOT EXISTS capability_records_state_idx ON capability_records(state);
      CREATE INDEX IF NOT EXISTS conversation_events_conversation_created_idx ON conversation_events(conversation_id, created_at ASC);
      CREATE INDEX IF NOT EXISTS conversation_runtime_events_conversation_created_idx ON conversation_runtime_events(conversation_id, created_at ASC);
      CREATE INDEX IF NOT EXISTS coordinator_turns_conversation_created_idx ON coordinator_turns(conversation_id, created_at ASC);
      CREATE INDEX IF NOT EXISTS coordinator_turns_source_event_idx ON coordinator_turns(source_event_id);
      CREATE INDEX IF NOT EXISTS coordinator_plans_conversation_updated_idx ON coordinator_plans(conversation_id, updated_at DESC);
      CREATE INDEX IF NOT EXISTS coordinator_plans_status_idx ON coordinator_plans(status, updated_at DESC);
      CREATE INDEX IF NOT EXISTS coordinator_design_docs_conversation_updated_idx ON coordinator_design_docs(conversation_id, updated_at DESC);
      CREATE INDEX IF NOT EXISTS coordinator_design_docs_status_idx ON coordinator_design_docs(status, updated_at DESC);
      CREATE INDEX IF NOT EXISTS coordinator_execution_graphs_conversation_updated_idx ON coordinator_execution_graphs(conversation_id, updated_at DESC);
      CREATE INDEX IF NOT EXISTS coordinator_execution_graphs_status_idx ON coordinator_execution_graphs(status, updated_at DESC);
      CREATE INDEX IF NOT EXISTS project_context_project_status_updated_idx ON project_context_documents(project_id, status, updated_at DESC);
      CREATE INDEX IF NOT EXISTS project_context_path_status_updated_idx ON project_context_documents(project_path, status, updated_at DESC);
      CREATE INDEX IF NOT EXISTS project_context_project_type_status_idx ON project_context_documents(project_id, document_type, status);
      CREATE INDEX IF NOT EXISTS project_context_knowledge_document_idx ON project_context_documents(knowledge_collection_id, knowledge_document_id);
      CREATE INDEX IF NOT EXISTS project_context_conversation_idx ON project_context_documents(conversation_id);
      CREATE INDEX IF NOT EXISTS project_context_run_idx ON project_context_documents(run_id);
      CREATE INDEX IF NOT EXISTS planner_artifacts_source_received_idx ON planner_artifacts(source, received_at);
      CREATE INDEX IF NOT EXISTS planner_conflict_suppressions_updated_idx ON planner_conflict_suppressions(updated_at DESC);
      CREATE INDEX IF NOT EXISTS planner_artifacts_status_updated_idx ON planner_artifacts(status, updated_at DESC);
      CREATE INDEX IF NOT EXISTS planner_artifacts_knowledge_document_idx ON planner_artifacts(knowledge_collection_id, knowledge_document_id);
      CREATE INDEX IF NOT EXISTS planner_refresh_runs_source_account_status_idx ON planner_refresh_runs(source, account_id, status, started_at DESC);
      CREATE INDEX IF NOT EXISTS planner_source_state_source_updated_idx ON planner_source_state(source, updated_at DESC);
      CREATE INDEX IF NOT EXISTS planner_tasks_artifact_idx ON planner_tasks(artifact_id);
      CREATE INDEX IF NOT EXISTS planner_tasks_state_scheduled_idx ON planner_tasks(state, scheduled_date, sort_order);
      CREATE INDEX IF NOT EXISTS planner_tasks_priority_updated_idx ON planner_tasks(priority, updated_at DESC);
      CREATE INDEX IF NOT EXISTS memory_records_status_updated_idx ON memory_records(status, updated_at DESC);
      CREATE INDEX IF NOT EXISTS memory_candidates_status_created_idx ON memory_candidates(status, created_at DESC);
      CREATE INDEX IF NOT EXISTS plaid_connections_owner_status_idx ON plaid_connections(owner_scope, owner_id, status);
      CREATE INDEX IF NOT EXISTS plaid_items_connection_status_idx ON plaid_items(connection_id, status);
      CREATE INDEX IF NOT EXISTS plaid_accounts_item_status_idx ON plaid_accounts(item_id, status);
      CREATE INDEX IF NOT EXISTS plaid_webhook_events_status_created_idx ON plaid_webhook_events(status, created_at);
      CREATE INDEX IF NOT EXISTS plaid_webhook_events_plaid_item_idx ON plaid_webhook_events(plaid_item_id, created_at);
    `);

    this.ensurePlannerSourceChecksSupportSlack();
    this.ensurePlannerTasksReferenceCurrentArtifactsTable();

    this.db
      .prepare("INSERT OR IGNORE INTO schema_migrations (id, applied_at, description) VALUES (?, ?, ?)")
      .run(FOUNDATION_SCHEMA_MIGRATION_ID, new Date().toISOString(), "Foundation schema baseline with core indexes and fresh-table checks.");
  }

  private ensurePlannerSourceChecksSupportSlack(): void {
    if (this.plannerSourceCheckSupportsSlack("planner_artifacts") &&
      this.plannerSourceCheckSupportsSlack("planner_refresh_runs") &&
      this.plannerSourceCheckSupportsSlack("planner_source_state")) {
      return;
    }

    const restoreForeignKeys = this.foreignKeysEnabled();
    this.db.pragma("foreign_keys = OFF");
    try {
      this.db.transaction(() => {
        this.db.exec(`
        ALTER TABLE planner_artifacts RENAME TO planner_artifacts_old;
        CREATE TABLE planner_artifacts (
          id TEXT PRIMARY KEY,
          source TEXT NOT NULL CHECK(source IN ('gmail', 'google-calendar', 'slack')),
          source_id TEXT NOT NULL,
          account_id TEXT NOT NULL,
          title TEXT NOT NULL,
          body_preview TEXT NOT NULL,
          sender TEXT NOT NULL,
          received_at TEXT,
          etag TEXT NOT NULL DEFAULT '',
          is_redacted INTEGER NOT NULL DEFAULT 0,
          source_data_json TEXT NOT NULL,
          assessment_json TEXT,
          override_json TEXT NOT NULL,
          knowledge_collection_id TEXT,
          knowledge_document_id TEXT,
          status TEXT NOT NULL CHECK(status IN ('active', 'archived', 'deleted', 'errored')),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          UNIQUE(source, account_id, source_id)
        );
        INSERT INTO planner_artifacts SELECT * FROM planner_artifacts_old;
        DROP TABLE planner_artifacts_old;

        ALTER TABLE planner_refresh_runs RENAME TO planner_refresh_runs_old;
        CREATE TABLE planner_refresh_runs (
          id TEXT PRIMARY KEY,
          source TEXT NOT NULL CHECK(source IN ('gmail', 'google-calendar', 'slack')),
          account_id TEXT NOT NULL,
          status TEXT NOT NULL CHECK(status IN ('pending', 'running', 'completed', 'failed', 'canceled')),
          started_at TEXT NOT NULL,
          completed_at TEXT,
          processed_count INTEGER NOT NULL DEFAULT 0,
          skipped_count INTEGER NOT NULL DEFAULT 0,
          error_count INTEGER NOT NULL DEFAULT 0,
          metadata_json TEXT NOT NULL
        );
        INSERT INTO planner_refresh_runs SELECT * FROM planner_refresh_runs_old;
        DROP TABLE planner_refresh_runs_old;

        ALTER TABLE planner_source_state RENAME TO planner_source_state_old;
        CREATE TABLE planner_source_state (
          source TEXT NOT NULL CHECK(source IN ('gmail', 'google-calendar', 'slack')),
          account_id TEXT NOT NULL,
          key TEXT NOT NULL,
          value_json TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          PRIMARY KEY(source, account_id, key)
        );
        INSERT INTO planner_source_state SELECT * FROM planner_source_state_old;
        DROP TABLE planner_source_state_old;

        CREATE INDEX IF NOT EXISTS planner_artifacts_source_received_idx ON planner_artifacts(source, received_at);
        CREATE INDEX IF NOT EXISTS planner_artifacts_status_updated_idx ON planner_artifacts(status, updated_at DESC);
        CREATE INDEX IF NOT EXISTS planner_artifacts_knowledge_document_idx ON planner_artifacts(knowledge_collection_id, knowledge_document_id);
        CREATE INDEX IF NOT EXISTS planner_refresh_runs_source_account_status_idx ON planner_refresh_runs(source, account_id, status, started_at DESC);
        CREATE INDEX IF NOT EXISTS planner_source_state_source_updated_idx ON planner_source_state(source, updated_at DESC);
      `);
      })();
    } finally {
      if (restoreForeignKeys) {
        this.db.pragma("foreign_keys = ON");
      }
    }
  }

  private plannerSourceCheckSupportsSlack(tableName: string): boolean {
    const row = this.db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(tableName) as
      | { sql?: string }
      | undefined;
    return Boolean(row?.sql?.includes("'slack'"));
  }

  private ensurePlannerTasksReferenceCurrentArtifactsTable(): void {
    const row = this.db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'planner_tasks'").get() as
      | { sql?: string }
      | undefined;
    if (!row?.sql || !row.sql.includes("planner_artifacts_old")) {
      return;
    }
    const restoreForeignKeys = this.foreignKeysEnabled();
    this.db.pragma("foreign_keys = OFF");
    try {
      this.db.transaction(() => {
        this.db.exec(`
          ALTER TABLE planner_tasks RENAME TO planner_tasks_old;
          CREATE TABLE planner_tasks (
            id TEXT PRIMARY KEY,
            artifact_id TEXT,
            is_manual INTEGER NOT NULL,
            title TEXT NOT NULL,
            description TEXT NOT NULL,
            priority TEXT NOT NULL CHECK(priority IN ('low', 'medium', 'high')),
            state TEXT NOT NULL CHECK(state IN ('open', 'done', 'snoozed', 'archived')),
            due_date TEXT,
            scheduled_date TEXT,
            completed_at TEXT,
            sort_order REAL,
            metadata_json TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            FOREIGN KEY(artifact_id) REFERENCES planner_artifacts(id) ON DELETE SET NULL
          );
          INSERT INTO planner_tasks SELECT * FROM planner_tasks_old;
          DROP TABLE planner_tasks_old;
          CREATE INDEX IF NOT EXISTS planner_tasks_artifact_idx ON planner_tasks(artifact_id);
          CREATE INDEX IF NOT EXISTS planner_tasks_state_scheduled_idx ON planner_tasks(state, scheduled_date, due_date);
          CREATE INDEX IF NOT EXISTS planner_tasks_priority_updated_idx ON planner_tasks(priority, updated_at DESC);
        `);
      })();
    } finally {
      if (restoreForeignKeys) {
        this.db.pragma("foreign_keys = ON");
      }
    }
  }
}

function mapApproval(row: Record<string, SqlValue>): ApprovalCheckpoint {
  const actionType = String(row.action_type);
  const actionClass = String(row.action_class ?? "external-write-requires-approval") as ApprovalCheckpoint["actionClass"];
  const riskLevel = String(row.risk_level ?? "high") as ApprovalCheckpoint["riskLevel"];
  const parsedDecision = parseJson<Record<string, unknown>>(String(row.policy_decision_json ?? "{}"));
  const policyDecision =
    Object.keys(parsedDecision).length > 0
      ? policyDecisionSchema.parse(parsedDecision)
      : ({
          actionType,
          actionClass,
          domain: actionType === "repo-write" ? "repo" : "external",
          riskLevel,
          requiresApproval: true,
          auditRequired: true,
          implemented: true,
          allowed: true,
          reason: String(row.reason)
        } satisfies PolicyDecision);

  return {
    id: String(row.id),
    runId: String(row.run_id),
    actionType,
    actionClass,
    riskLevel,
    reason: String(row.reason),
    evidence: approvalEvidenceSchema.parse(parseJson<unknown>(String(row.evidence_json))),
    policyDecision,
    status: String(row.status) as ApprovalCheckpoint["status"],
    reviewerDecision: row.reviewer_decision ? String(row.reviewer_decision) : undefined,
    timestamps: parseJson<Record<string, string>>(String(row.timestamps_json))
  };
}

function mapAutomationDefinition(row: Record<string, SqlValue>): AutomationDefinition {
  const worker = parseJson<AutomationDefinition["worker"] | null>(String(row.worker_json));
  return {
    id: String(row.id),
    name: String(row.name),
    description: row.description ? String(row.description) : undefined,
    status: String(row.status) as AutomationDefinition["status"],
    version: Number(row.version),
    mode: String(row.mode) as AutomationDefinition["mode"],
    trigger: automationTriggerSchema.parse(parseJson<unknown>(String(row.trigger_json))),
    workflowTemplateId: String(row.workflow_template_id),
    request: String(row.request),
    worker: worker ?? undefined,
    repoPath: String(row.repo_path),
    verifierCommand: parseJson<string[]>(String(row.verifier_command_json)),
    requestExternalWrite: Number(row.request_external_write) === 1,
    approvalPolicyClass: String(row.approval_policy_class),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function mapAutomationEvent(row: Record<string, SqlValue>): AutomationEvent {
  return {
    id: String(row.id),
    automationId: String(row.automation_id),
    type: String(row.type) as AutomationEvent["type"],
    message: String(row.message),
    runId: row.run_id ? String(row.run_id) : undefined,
    metadata: parseJson<Record<string, unknown>>(String(row.metadata_json)),
    createdAt: String(row.created_at)
  };
}

function mapAutomationRunLink(row: Record<string, SqlValue>): AutomationRunLink {
  return {
    id: String(row.id),
    automationId: String(row.automation_id),
    runId: String(row.run_id),
    triggerType: String(row.trigger_type) as AutomationRunLink["triggerType"],
    triggerSource: String(row.trigger_source) as AutomationRunLink["triggerSource"],
    createdAt: String(row.created_at)
  };
}

function mapSavedWorkflow(row: Record<string, SqlValue>): SavedWorkflow {
  const draft = parseJson<Record<string, unknown>>(String(row.draft_json));
  return {
    id: String(row.id),
    name: String(row.name),
    workflowKind: normalizeSavedWorkflowKind(row.workflow_kind, draft),
    draft,
    active: Number(row.active) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function normalizeSavedWorkflowKind(value: unknown, draft: Record<string, unknown>): SavedWorkflow["workflowKind"] {
  const explicit = String(value || "").trim();
  if (explicit === "project" || explicit === "automation") {
    return explicit;
  }
  const draftKind = String(draft.workflowKind || "").trim();
  if (draftKind === "project" || draftKind === "automation") {
    return draftKind;
  }
  const template = draft.template && typeof draft.template === "object" && !Array.isArray(draft.template)
    ? draft.template as Record<string, unknown>
    : {};
  const source = String(template.source || "").trim();
  return source === "embedded-runtime" || source === "project-template" ? "project" : "automation";
}

function mapRun(row: Record<string, SqlValue>): RunRecord {
  return {
    id: String(row.id),
    workflowTemplateId: String(row.workflow_template_id),
    workerProvider: String(row.worker_provider ?? "codex") as RunRecord["workerProvider"],
    workerModel: row.worker_model ? String(row.worker_model) : undefined,
    status: String(row.status) as RunRecord["status"],
    currentStage: String(row.current_stage) as RunRecord["currentStage"],
    goal: String(row.goal),
    workspacePath: String(row.workspace_path),
    repoPath: String(row.repo_path),
    verifierCommand: parseJson<string[]>(String(row.verifier_command_json)),
    requestExternalWrite: Number(row.request_external_write) === 1,
    modelRoutingDecision: row.model_routing_decision_json
      ? parseJson<RunRecord["modelRoutingDecision"]>(String(row.model_routing_decision_json))
      : undefined,
    repairCount: Number(row.repair_count),
    displayName: String(row.display_name),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function serializeProviderHealthCheckRecord(record: ProviderHealthCheckRecord): Record<string, SqlValue> {
  return {
    id: record.id,
    provider: record.provider,
    status: record.status,
    readiness: record.readiness,
    configured: record.configured ? 1 : 0,
    execution: record.execution,
    executionAvailable: record.executionAvailable ? 1 : 0,
    defaultModel: record.defaultModel,
    detail: record.detail,
    credentialJson: JSON.stringify(record.credential),
    catalogSource: record.catalogSource,
    modelCount: record.modelCount,
    modelsPreviewJson: JSON.stringify(record.modelsPreview),
    lastCheckedAt: record.lastCheckedAt,
    lastError: record.lastError ?? null,
    binaryPath: record.binaryPath ?? null,
    createdAt: record.createdAt
  };
}

function mapProviderHealthCheckRecord(row: Record<string, SqlValue>): ProviderHealthCheckRecord {
  return {
    id: String(row.id),
    provider: String(row.provider) as ProviderHealthCheckRecord["provider"],
    status: String(row.status),
    readiness: String(row.readiness) as ProviderHealthCheckRecord["readiness"],
    configured: Number(row.configured) === 1,
    execution: String(row.execution) as ProviderHealthCheckRecord["execution"],
    executionAvailable: Number(row.execution_available) === 1,
    defaultModel: String(row.default_model),
    detail: String(row.detail),
    credential: parseJson<ProviderHealthCheckRecord["credential"]>(String(row.credential_json)),
    catalogSource: String(row.catalog_source) as ProviderHealthCheckRecord["catalogSource"],
    modelCount: Number(row.model_count),
    modelsPreview: parseJson<string[]>(String(row.models_preview_json)),
    lastCheckedAt: String(row.last_checked_at),
    lastError: row.last_error ? String(row.last_error) : undefined,
    binaryPath: row.binary_path ? String(row.binary_path) : undefined,
    createdAt: String(row.created_at)
  };
}

function serializeCapabilityRecord(record: CapabilityRecord): Record<string, SqlValue> {
  return {
    id: record.id,
    kind: record.kind,
    name: record.name,
    version: record.version ?? null,
    state: record.state,
    source: record.source,
    description: record.description ?? null,
    policyClassesJson: JSON.stringify(record.policyClasses),
    profileIdsJson: JSON.stringify(record.profileIds),
    toolAllowlistJson: JSON.stringify(record.toolAllowlist),
    owner: record.owner ?? null,
    riskLevel: record.riskLevel ?? null,
    requiresReview: record.requiresReview ? 1 : 0,
    reviewStatus: record.reviewStatus ?? null,
    reviewedAt: record.reviewedAt ?? null,
    reviewer: record.reviewer ?? null,
    reviewNotesJson: JSON.stringify(record.reviewNotes),
    requiredInputsJson: JSON.stringify(record.requiredInputs),
    smokeStatus: record.smokeStatus ?? null,
    smokeCommandJson: record.smokeCommand ? JSON.stringify(record.smokeCommand) : null,
    lastSmokeAt: record.lastSmokeAt ?? null,
    lastFailure: record.lastFailure ?? null,
    isolationBoundary: record.isolationBoundary ?? null,
    metadataJson: JSON.stringify(record.metadata),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt
  };
}

function mapCapabilityRecord(row: Record<string, SqlValue>): CapabilityRecord {
  return {
    id: String(row.id),
    kind: String(row.kind) as CapabilityRecord["kind"],
    name: String(row.name),
    version: row.version ? String(row.version) : undefined,
    state: String(row.state) as CapabilityRecord["state"],
    source: String(row.source) as CapabilityRecord["source"],
    description: row.description ? String(row.description) : undefined,
    policyClasses: parseJson<CapabilityRecord["policyClasses"]>(String(row.policy_classes_json)),
    profileIds: parseJson<string[]>(String(row.profile_ids_json)),
    toolAllowlist: parseJson<string[]>(String(row.tool_allowlist_json)),
    owner: row.owner ? String(row.owner) : undefined,
    riskLevel: row.risk_level ? (String(row.risk_level) as CapabilityRecord["riskLevel"]) : undefined,
    requiresReview: Number(row.requires_review ?? 0) === 1,
    reviewStatus: row.review_status ? (String(row.review_status) as CapabilityRecord["reviewStatus"]) : undefined,
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : undefined,
    reviewer: row.reviewer ? String(row.reviewer) : undefined,
    reviewNotes: parseJson<string[]>(String(row.review_notes_json ?? "[]")),
    requiredInputs: parseJson<string[]>(String(row.required_inputs_json ?? "[]")),
    smokeStatus: row.smoke_status ? (String(row.smoke_status) as CapabilityRecord["smokeStatus"]) : undefined,
    smokeCommand: row.smoke_command_json ? parseJson<string[]>(String(row.smoke_command_json)) : undefined,
    lastSmokeAt: row.last_smoke_at ? String(row.last_smoke_at) : undefined,
    lastFailure: row.last_failure ? String(row.last_failure) : undefined,
    isolationBoundary: row.isolation_boundary ? (String(row.isolation_boundary) as CapabilityRecord["isolationBoundary"]) : undefined,
    metadata: parseJson<Record<string, unknown>>(String(row.metadata_json)),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function mapContextPacket(row: Record<string, SqlValue>): ContextPacket {
  return parseJson<ContextPacket>(String(row.packet_json));
}

function serializeTask(task: TaskContract): Record<string, SqlValue> {
  return {
    id: task.id,
    runId: task.runId,
    role: task.role,
    objective: task.objective,
    inputsJson: JSON.stringify(task.inputs),
    expectedOutputsJson: JSON.stringify(task.expectedOutputs),
    toolAllowlistJson: JSON.stringify(task.toolAllowlist),
    budgetJson: JSON.stringify(task.budget),
    verifierJson: JSON.stringify(task.verifier),
    stopConditionsJson: JSON.stringify(task.stopConditions),
    escalationRulesJson: JSON.stringify(task.escalationRules),
    status: task.status,
    outputJson: task.output ? JSON.stringify(task.output) : null,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt
  };
}

function mapTask(row: Record<string, SqlValue>): TaskContract {
  return {
    id: String(row.id),
    runId: String(row.run_id),
    role: String(row.role),
    objective: String(row.objective),
    inputs: parseJson<Record<string, unknown>>(String(row.inputs_json)),
    expectedOutputs: parseJson<string[]>(String(row.expected_outputs_json)),
    toolAllowlist: parseJson<string[]>(String(row.tool_allowlist_json)),
    budget: taskBudgetSchema.parse(parseJson<unknown>(String(row.budget_json))),
    verifier: taskVerifierConfigSchema.parse(parseJson<unknown>(String(row.verifier_json))),
    stopConditions: parseJson<string[]>(String(row.stop_conditions_json)),
    escalationRules: taskEscalationRuleSchema.array().parse(parseJson<unknown>(String(row.escalation_rules_json))),
    status: String(row.status) as TaskContract["status"],
    output: row.output_json ? taskOutputSchema.parse(parseJson<unknown>(String(row.output_json))) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function mapDelegationPlan(row: Record<string, SqlValue>): DelegationPlan {
  return {
    id: String(row.id),
    runId: String(row.run_id),
    coordinatorProfile: parseJson<DelegationPlan["coordinatorProfile"]>(String(row.coordinator_profile_json)),
    userRequest: String(row.user_request),
    goalInterpretation: String(row.goal_interpretation),
    tasks: parseJson<DelegationPlan["tasks"]>(String(row.tasks_json)),
    risks: parseJson<string[]>(String(row.risks_json)),
    approvalExpectations: parseJson<DelegationPlan["approvalExpectations"]>(String(row.approval_expectations_json)),
    status: String(row.status) as DelegationPlan["status"],
    artifactPath: String(row.artifact_path),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function mapConversationSession(row: Record<string, SqlValue>): ConversationSession {
  return {
    id: String(row.id),
    title: String(row.title),
    status: String(row.status) as ConversationSession["status"],
    origin: String(row.origin) as ConversationSession["origin"],
    conversationType: row.conversation_type ? String(row.conversation_type) as ConversationSession["conversationType"] : undefined,
    projectPath: row.project_path ? String(row.project_path) : undefined,
    projectName: row.project_name ? String(row.project_name) : undefined,
    projectKind: normalizeConversationProjectKind(row.project_kind),
    audioProvider: row.audio_provider ? String(row.audio_provider) : undefined,
    audioModel: row.audio_model ? String(row.audio_model) : undefined,
    audioVoice: row.audio_voice ? String(row.audio_voice) : undefined,
    activeRunId: row.active_run_id ? String(row.active_run_id) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function normalizeConversationProjectKind(value: SqlValue | undefined): ConversationSession["projectKind"] | undefined {
  const kind = value ? String(value) : "";
  if (kind === "research-corpus") {
    return "research-corpus";
  }
  return kind === "standard" ? "standard" : undefined;
}

function mapConversationEvent(row: Record<string, SqlValue>): ConversationEvent {
  return {
    id: String(row.id),
    conversationId: String(row.conversation_id),
    source: String(row.source) as ConversationEvent["source"],
    type: String(row.type) as ConversationEvent["type"],
    content: String(row.content),
    runId: row.run_id ? String(row.run_id) : undefined,
    taskSessionId: row.task_session_id ? String(row.task_session_id) : undefined,
    metadata: parseJson<Record<string, unknown>>(String(row.metadata_json)),
    createdAt: String(row.created_at)
  };
}

function serializeCoordinatorTurnTranscript(transcript: CoordinatorTurnTranscript): Record<string, SqlValue> {
  return {
    id: transcript.id,
    conversationId: transcript.conversationId,
    sourceEventId: transcript.sourceEventId,
    status: transcript.status,
    toolCallsJson: JSON.stringify(transcript.toolCalls),
    toolResultsJson: JSON.stringify(transcript.toolResults),
    actionPlanJson: transcript.actionPlan ? JSON.stringify(transcript.actionPlan) : null,
    validationErrorsJson: JSON.stringify(transcript.validationErrors),
    executedActionIdsJson: JSON.stringify(transcript.executedActionIds),
    gitOperationsJson: JSON.stringify(transcript.gitOperations),
    createdAt: transcript.createdAt,
    updatedAt: transcript.updatedAt
  };
}

function mapCoordinatorTurnTranscript(row: Record<string, SqlValue>): CoordinatorTurnTranscript {
  return {
    id: String(row.id),
    conversationId: String(row.conversation_id),
    sourceEventId: String(row.source_event_id),
    status: String(row.status) as CoordinatorTurnTranscript["status"],
    toolCalls: parseJson<unknown[]>(String(row.tool_calls_json)).map((call) => coordinatorToolCallSchema.parse(call)),
    toolResults: parseJson<unknown[]>(String(row.tool_results_json)).map((result) => coordinatorToolResultSchema.parse(result)),
    actionPlan: row.action_plan_json ? coordinatorActionPlanSchema.parse(parseJson<unknown>(String(row.action_plan_json))) : undefined,
    validationErrors: parseJson<string[]>(String(row.validation_errors_json)),
    executedActionIds: parseJson<string[]>(String(row.executed_action_ids_json)),
    gitOperations: parseJson<unknown[]>(String(row.git_operations_json ?? "[]")).map((operation) => coordinatorGitOperationRecordSchema.parse(operation)),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function serializeCoordinatorPlanRecord(plan: CoordinatorPlanRecord): Record<string, SqlValue> {
  return {
    id: plan.id,
    conversationId: plan.conversationId,
    sourceEventId: plan.sourceEventId ?? null,
    title: plan.title,
    goal: plan.goal,
    summary: plan.summary,
    status: plan.status,
    stepsJson: JSON.stringify(plan.steps),
    assumptionsJson: JSON.stringify(plan.assumptions),
    risksJson: JSON.stringify(plan.risks),
    notesJson: JSON.stringify(plan.notes),
    referencesJson: JSON.stringify(plan.references),
    supersedesPlanId: plan.supersedesPlanId ?? null,
    runIdsJson: JSON.stringify(plan.runIds),
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt
  };
}

function mapCoordinatorPlanRecord(row: Record<string, SqlValue>): CoordinatorPlanRecord {
  return coordinatorPlanRecordSchema.parse({
    id: String(row.id),
    conversationId: String(row.conversation_id),
    sourceEventId: row.source_event_id ? String(row.source_event_id) : undefined,
    title: String(row.title),
    goal: String(row.goal),
    summary: String(row.summary),
    status: String(row.status),
    steps: parseJson<unknown[]>(String(row.steps_json)),
    assumptions: parseJson<string[]>(String(row.assumptions_json)),
    risks: parseJson<string[]>(String(row.risks_json)),
    notes: parseJson<string[]>(String(row.notes_json)),
    references: parseJson<unknown>(String(row.references_json)),
    supersedesPlanId: row.supersedes_plan_id ? String(row.supersedes_plan_id) : undefined,
    runIds: parseJson<string[]>(String(row.run_ids_json)),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  });
}

function serializeCoordinatorDesignDocRecord(doc: CoordinatorDesignDocRecord): Record<string, SqlValue> {
  return {
    id: doc.id,
    conversationId: doc.conversationId,
    sourceEventId: doc.sourceEventId ?? null,
    title: doc.title,
    summary: doc.summary,
    content: doc.content,
    status: doc.status,
    decisionsJson: JSON.stringify(doc.decisions),
    openQuestionsJson: JSON.stringify(doc.openQuestions),
    notesJson: JSON.stringify(doc.notes),
    referencesJson: JSON.stringify(doc.references),
    supersedesDesignDocId: doc.supersedesDesignDocId ?? null,
    supersededByDesignDocId: doc.supersededByDesignDocId ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt
  };
}

function mapCoordinatorDesignDocRecord(row: Record<string, SqlValue>): CoordinatorDesignDocRecord {
  return coordinatorDesignDocRecordSchema.parse({
    id: String(row.id),
    conversationId: String(row.conversation_id),
    sourceEventId: row.source_event_id ? String(row.source_event_id) : undefined,
    title: String(row.title),
    summary: String(row.summary),
    content: String(row.content),
    status: String(row.status),
    decisions: parseJson<string[]>(String(row.decisions_json)),
    openQuestions: parseJson<string[]>(String(row.open_questions_json)),
    notes: parseJson<string[]>(String(row.notes_json)),
    references: parseJson<unknown>(String(row.references_json)),
    supersedesDesignDocId: row.supersedes_design_doc_id ? String(row.supersedes_design_doc_id) : undefined,
    supersededByDesignDocId: row.superseded_by_design_doc_id ? String(row.superseded_by_design_doc_id) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  });
}

function serializeCoordinatorExecutionGraphRecord(graph: CoordinatorExecutionGraphRecord): Record<string, SqlValue> {
  return {
    id: graph.id,
    conversationId: graph.conversationId,
    sourceEventId: graph.sourceEventId ?? null,
    designDocId: graph.designDocId ?? null,
    title: graph.title,
    summary: graph.summary,
    status: graph.status,
    nodesJson: JSON.stringify(graph.nodes),
    notesJson: JSON.stringify(graph.notes),
    referencesJson: JSON.stringify(graph.references),
    runIdsJson: JSON.stringify(graph.runIds),
    createdAt: graph.createdAt,
    updatedAt: graph.updatedAt
  };
}

function mapCoordinatorExecutionGraphRecord(row: Record<string, SqlValue>): CoordinatorExecutionGraphRecord {
  return coordinatorExecutionGraphRecordSchema.parse({
    id: String(row.id),
    conversationId: String(row.conversation_id),
    sourceEventId: row.source_event_id ? String(row.source_event_id) : undefined,
    designDocId: row.design_doc_id ? String(row.design_doc_id) : undefined,
    title: String(row.title),
    summary: String(row.summary),
    status: String(row.status),
    nodes: parseJson<unknown[]>(String(row.nodes_json)),
    notes: parseJson<string[]>(String(row.notes_json)),
    references: parseJson<unknown>(String(row.references_json)),
    runIds: parseJson<string[]>(String(row.run_ids_json)),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  });
}

function serializePlannerArtifactRecord(record: PlannerArtifactRecord): Record<string, SqlValue> {
  return {
    id: record.id,
    source: record.source,
    sourceId: record.sourceId,
    accountId: record.accountId,
    title: record.title,
    bodyPreview: record.bodyPreview,
    sender: record.sender,
    receivedAt: record.receivedAt ?? null,
    etag: record.etag ?? "",
    isRedacted: record.isRedacted ? 1 : 0,
    sourceDataJson: JSON.stringify(record.sourceData),
    assessmentJson: record.assessment ? JSON.stringify(record.assessment) : null,
    overrideJson: JSON.stringify(record.override),
    knowledgeCollectionId: record.knowledgeCollectionId ?? null,
    knowledgeDocumentId: record.knowledgeDocumentId ?? null,
    status: record.status,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt
  };
}

function mapPlannerArtifactRecord(row: Record<string, SqlValue>): PlannerArtifactRecord {
  return plannerArtifactRecordSchema.parse({
    id: String(row.id),
    source: String(row.source),
    sourceId: String(row.source_id),
    accountId: String(row.account_id),
    title: String(row.title),
    bodyPreview: String(row.body_preview),
    sender: String(row.sender),
    receivedAt: row.received_at ? String(row.received_at) : undefined,
    etag: String(row.etag ?? ""),
    isRedacted: Number(row.is_redacted) === 1,
    sourceData: parseJson<Record<string, unknown>>(String(row.source_data_json)),
    assessment: row.assessment_json ? parseJson<unknown>(String(row.assessment_json)) : undefined,
    override: parseJson<Record<string, unknown>>(String(row.override_json)),
    knowledgeCollectionId: row.knowledge_collection_id ? String(row.knowledge_collection_id) : undefined,
    knowledgeDocumentId: row.knowledge_document_id ? String(row.knowledge_document_id) : undefined,
    status: String(row.status),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  });
}

function mapPlannerConflictSuppression(row: Record<string, SqlValue>): PlannerConflictSuppression {
  return plannerConflictSuppressionSchema.parse({
    conflictId: String(row.conflict_id),
    reason: String(row.reason ?? ""),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  });
}

function mapPlannerSettings(row: Record<string, SqlValue>): PlannerSettings {
  return plannerSettingsSchema.parse({
    ...parseJson<Record<string, unknown>>(String(row.settings_json)),
    updatedAt: String(row.updated_at)
  });
}

function plannerArtifactPersonText(artifact: PlannerArtifactRecord): string {
  const sourceData = artifact.sourceData || {};
  const attendees = Array.isArray(sourceData.attendees) ? sourceData.attendees : [];
  return [
    artifact.sender,
    stringFromSqlUnknown(sourceData.organizerText),
    stringFromSqlUnknown(sourceData.organizerEmail),
    stringFromSqlUnknown(sourceData.location),
    ...(Array.isArray(sourceData.attendeeEmails) ? sourceData.attendeeEmails.map(stringFromSqlUnknown) : []),
    ...attendees.flatMap((attendee) => {
      if (!attendee || typeof attendee !== "object") {
        return [];
      }
      const record = attendee as Record<string, unknown>;
      return [stringFromSqlUnknown(record.email), stringFromSqlUnknown(record.displayName)];
    })
  ].filter(Boolean).join("\n");
}

function stringFromSqlUnknown(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function serializePlannerRefreshRun(run: PlannerRefreshRun): Record<string, SqlValue> {
  return {
    id: run.id,
    source: run.source,
    accountId: run.accountId,
    status: run.status,
    startedAt: run.startedAt,
    completedAt: run.completedAt ?? null,
    processedCount: run.processedCount,
    skippedCount: run.skippedCount,
    errorCount: run.errorCount,
    metadataJson: JSON.stringify(run.metadata)
  };
}

function mapPlannerRefreshRun(row: Record<string, SqlValue>): PlannerRefreshRun {
  return plannerRefreshRunSchema.parse({
    id: String(row.id),
    source: String(row.source),
    accountId: String(row.account_id),
    status: String(row.status),
    startedAt: String(row.started_at),
    completedAt: row.completed_at ? String(row.completed_at) : undefined,
    processedCount: Number(row.processed_count),
    skippedCount: Number(row.skipped_count),
    errorCount: Number(row.error_count),
    metadata: parseJson<Record<string, unknown>>(String(row.metadata_json))
  });
}

function mapPlannerSourceStateRecord(row: Record<string, SqlValue>): PlannerSourceStateRecord {
  return plannerSourceStateRecordSchema.parse({
    source: String(row.source),
    accountId: String(row.account_id),
    key: String(row.key),
    value: parseJson<unknown>(String(row.value_json)),
    updatedAt: String(row.updated_at)
  });
}

function serializePlannerTask(task: PlannerTask): Record<string, SqlValue> {
  return {
    id: task.id,
    artifactId: task.artifactId ?? null,
    isManual: task.isManual ? 1 : 0,
    title: task.title,
    description: task.description,
    priority: task.priority,
    state: task.state,
    dueDate: task.dueDate ?? null,
    scheduledDate: task.scheduledDate ?? null,
    completedAt: task.completedAt ?? null,
    sortOrder: task.sortOrder ?? null,
    metadataJson: JSON.stringify(task.metadata),
    createdAt: task.createdAt,
    updatedAt: task.updatedAt
  };
}

function mapPlannerTask(row: Record<string, SqlValue>): PlannerTask {
  return plannerTaskSchema.parse({
    id: String(row.id),
    artifactId: row.artifact_id ? String(row.artifact_id) : undefined,
    isManual: Number(row.is_manual) === 1,
    title: String(row.title),
    description: String(row.description),
    priority: String(row.priority),
    state: String(row.state),
    dueDate: row.due_date ? String(row.due_date) : undefined,
    scheduledDate: row.scheduled_date ? String(row.scheduled_date) : undefined,
    completedAt: row.completed_at ? String(row.completed_at) : undefined,
    sortOrder: row.sort_order === null || row.sort_order === undefined ? null : Number(row.sort_order),
    metadata: parseJson<Record<string, unknown>>(String(row.metadata_json)),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  });
}

function mapMemoryRecord(row: Record<string, SqlValue>): MemoryRecord {
  return {
    id: String(row.id),
    type: String(row.type) as MemoryRecord["type"],
    scope: String(row.scope) as MemoryRecord["scope"],
    content: String(row.content),
    source: String(row.source) as MemoryRecord["source"],
    confidence: Number(row.confidence),
    status: String(row.status) as MemoryRecord["status"],
    runId: row.run_id ? String(row.run_id) : undefined,
    conversationId: row.conversation_id ? String(row.conversation_id) : undefined,
    taskSessionId: row.task_session_id ? String(row.task_session_id) : undefined,
    tags: parseJson<string[]>(String(row.tags_json)),
    metadata: parseJson<Record<string, unknown>>(String(row.metadata_json)),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function serializeProjectContextDocument(document: ProjectContextDocument): Record<string, SqlValue> {
  return {
    id: document.id,
    projectId: document.projectId,
    projectPath: path.resolve(document.projectPath),
    projectName: document.projectName ?? null,
    projectKind: document.projectKind ?? null,
    title: document.title,
    summary: document.summary ?? null,
    documentType: document.documentType,
    source: document.source,
    status: document.status,
    includeMode: document.includeMode,
    contentPath: document.contentPath ?? null,
    originalPath: document.originalPath ?? null,
    mimeType: document.mimeType ?? null,
    previewType: document.previewType ?? null,
    sourceUri: document.sourceUri ?? null,
    conversationId: document.conversationId ?? null,
    conversationEventId: document.conversationEventId ?? null,
    runId: document.runId ?? null,
    taskSessionId: document.taskSessionId ?? null,
    knowledgeCollectionId: document.knowledgeCollectionId ?? null,
    knowledgeDocumentId: document.knowledgeDocumentId ?? null,
    tagsJson: JSON.stringify(document.tags),
    metadataJson: JSON.stringify(document.metadata),
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
    archivedAt: document.archivedAt ?? null
  };
}

function mapProjectContextDocument(row: Record<string, SqlValue>): ProjectContextDocument {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    projectPath: String(row.project_path),
    projectName: row.project_name ? String(row.project_name) : undefined,
    projectKind: row.project_kind ? String(row.project_kind) as ProjectContextDocument["projectKind"] : undefined,
    title: String(row.title),
    summary: row.summary ? String(row.summary) : undefined,
    documentType: String(row.document_type) as ProjectContextDocument["documentType"],
    source: String(row.source) as ProjectContextDocument["source"],
    status: String(row.status) as ProjectContextDocument["status"],
    includeMode: String(row.include_mode) as ProjectContextDocument["includeMode"],
    contentPath: row.content_path ? String(row.content_path) : undefined,
    originalPath: row.original_path ? String(row.original_path) : undefined,
    mimeType: row.mime_type ? String(row.mime_type) : undefined,
    previewType: row.preview_type ? String(row.preview_type) as ProjectContextDocument["previewType"] : undefined,
    sourceUri: row.source_uri ? String(row.source_uri) : undefined,
    conversationId: row.conversation_id ? String(row.conversation_id) : undefined,
    conversationEventId: row.conversation_event_id ? String(row.conversation_event_id) : undefined,
    runId: row.run_id ? String(row.run_id) : undefined,
    taskSessionId: row.task_session_id ? String(row.task_session_id) : undefined,
    knowledgeCollectionId: row.knowledge_collection_id ? String(row.knowledge_collection_id) : undefined,
    knowledgeDocumentId: row.knowledge_document_id ? String(row.knowledge_document_id) : undefined,
    tags: parseJson<string[]>(String(row.tags_json)),
    metadata: parseJson<Record<string, unknown>>(String(row.metadata_json)),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    archivedAt: row.archived_at ? String(row.archived_at) : undefined
  };
}

function mapMemoryCandidate(row: Record<string, SqlValue>): MemoryCandidate {
  return {
    id: String(row.id),
    type: String(row.type) as MemoryCandidate["type"],
    scope: String(row.scope) as MemoryCandidate["scope"],
    content: String(row.content),
    source: String(row.source) as MemoryCandidate["source"],
    confidence: Number(row.confidence),
    status: String(row.status) as MemoryCandidate["status"],
    runId: row.run_id ? String(row.run_id) : undefined,
    conversationId: row.conversation_id ? String(row.conversation_id) : undefined,
    taskSessionId: row.task_session_id ? String(row.task_session_id) : undefined,
    evidenceEventIds: parseJson<string[]>(String(row.evidence_event_ids_json)),
    tags: parseJson<string[]>(String(row.tags_json)),
    metadata: parseJson<Record<string, unknown>>(String(row.metadata_json)),
    promotedMemoryId: row.promoted_memory_id ? String(row.promoted_memory_id) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function mapMemoryReviewReport(row: Record<string, SqlValue>): MemoryReviewReport {
  return {
    id: String(row.id),
    generatedAt: String(row.generated_at),
    filters: parseJson<MemoryReviewReport["filters"]>(String(row.filters_json)),
    candidateCount: Number(row.candidate_count),
    activeMemoryCount: Number(row.active_memory_count),
    duplicateGroups: parseJson<MemoryReviewReport["duplicateGroups"]>(String(row.duplicate_groups_json)),
    conflictGroups: parseJson<MemoryReviewReport["conflictGroups"]>(String(row.conflict_groups_json)),
    staleMemoryIds: parseJson<string[]>(String(row.stale_memory_ids_json)),
    recommendations: parseJson<MemoryReviewReport["recommendations"]>(String(row.recommendations_json)),
    archivedMemoryIds: parseJson<string[]>(String(row.archived_memory_ids_json)),
    createdAt: String(row.created_at)
  };
}

function mapModelRoutingPolicy(row: Record<string, SqlValue>): ModelRoutingPolicy {
  return {
    id: String(row.id),
    status: String(row.status) as ModelRoutingPolicy["status"],
    role: row.role ? String(row.role) : undefined,
    workflowTemplateId: row.workflow_template_id ? String(row.workflow_template_id) : undefined,
    taskKind: row.task_kind ? (String(row.task_kind) as ModelRoutingPolicy["taskKind"]) : undefined,
    privacy: row.privacy ? (String(row.privacy) as ModelRoutingPolicy["privacy"]) : undefined,
    preferredProvider: String(row.preferred_provider) as ModelRoutingPolicy["preferredProvider"],
    preferredModel: row.preferred_model ? String(row.preferred_model) : undefined,
    fallbackProviders: parseJson<ModelRoutingPolicy["fallbackProviders"]>(String(row.fallback_providers_json)),
    requiresApprovalForRemote: Number(row.requires_approval_for_remote) === 1,
    rationale: String(row.rationale),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function serializeSecretRecord(record: SecretRecord): Record<string, SqlValue> {
  return {
    id: record.id,
    name: record.name,
    kind: record.kind,
    provider: record.provider ?? null,
    description: record.description ?? null,
    status: record.status,
    storage: record.storage,
    valueSha256: record.valueSha256,
    valuePreview: record.valuePreview,
    metadataJson: JSON.stringify(record.metadata),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    lastCheckedAt: record.lastCheckedAt ?? null
  };
}

function mapSecretRecord(row: Record<string, SqlValue>): SecretRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    kind: String(row.kind) as SecretRecord["kind"],
    provider: row.provider ? (String(row.provider) as SecretRecord["provider"]) : undefined,
    description: row.description ? String(row.description) : undefined,
    status: String(row.status) as SecretRecord["status"],
    storage: String(row.storage) as SecretRecord["storage"],
    valueSha256: String(row.value_sha256),
    valuePreview: String(row.value_preview),
    metadata: parseJson<Record<string, unknown>>(String(row.metadata_json)),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    lastCheckedAt: row.last_checked_at ? String(row.last_checked_at) : undefined
  };
}

function serializePlaidConnectorConfig(config: PlaidConnectorConfig): Record<string, SqlValue> {
  return {
    id: config.id,
    environment: config.environment,
    clientId: config.clientId,
    appSecretId: config.appSecretId,
    productsJson: JSON.stringify(config.products),
    countryCodesJson: JSON.stringify(config.countryCodes),
    language: config.language,
    redirectUri: config.redirectUri ?? null,
    webhookUrl: config.webhookUrl ?? null,
    status: config.status,
    lastSmokeCheckedAt: config.lastSmokeCheckedAt ?? null,
    lastSmokeStatus: config.lastSmokeStatus ?? null,
    lastError: config.lastError ?? null,
    metadataJson: JSON.stringify(config.metadata),
    createdAt: config.createdAt,
    updatedAt: config.updatedAt
  };
}

function mapPlaidConnectorConfig(row: Record<string, SqlValue>): PlaidConnectorConfig {
  return {
    id: "plaid",
    environment: String(row.environment) as PlaidConnectorConfig["environment"],
    clientId: String(row.client_id),
    appSecretId: String(row.app_secret_id),
    products: parseJson<PlaidConnectorConfig["products"]>(String(row.products_json)),
    countryCodes: parseJson<string[]>(String(row.country_codes_json)),
    language: String(row.language),
    redirectUri: row.redirect_uri ? String(row.redirect_uri) : undefined,
    webhookUrl: row.webhook_url ? String(row.webhook_url) : undefined,
    status: String(row.status) as PlaidConnectorConfig["status"],
    lastSmokeCheckedAt: row.last_smoke_checked_at ? String(row.last_smoke_checked_at) : undefined,
    lastSmokeStatus: row.last_smoke_status ? (String(row.last_smoke_status) as PlaidConnectorConfig["lastSmokeStatus"]) : undefined,
    lastError: row.last_error ? String(row.last_error) : undefined,
    metadata: parseJson<Record<string, unknown>>(String(row.metadata_json)),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function serializePlaidConnection(connection: PlaidConnection): Record<string, SqlValue> {
  return {
    id: connection.id,
    ownerScope: connection.ownerScope,
    ownerId: connection.ownerId,
    label: connection.label,
    status: connection.status,
    metadataJson: JSON.stringify(connection.metadata),
    createdAt: connection.createdAt,
    updatedAt: connection.updatedAt
  };
}

function mapPlaidConnection(row: Record<string, SqlValue>): PlaidConnection {
  return {
    id: String(row.id),
    ownerScope: String(row.owner_scope) as PlaidConnection["ownerScope"],
    ownerId: String(row.owner_id),
    label: String(row.label),
    status: String(row.status) as PlaidConnection["status"],
    metadata: parseJson<Record<string, unknown>>(String(row.metadata_json)),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function serializePlaidItem(item: PlaidItem): Record<string, SqlValue> {
  return {
    id: item.id,
    connectionId: item.connectionId,
    plaidItemId: item.plaidItemId,
    institutionId: item.institutionId ?? null,
    institutionName: item.institutionName ?? null,
    accessTokenSecretId: item.accessTokenSecretId,
    status: item.status,
    availableProductsJson: JSON.stringify(item.availableProducts),
    billedProductsJson: JSON.stringify(item.billedProducts),
    consentExpiresAt: item.consentExpiresAt ?? null,
    webhookUrl: item.webhookUrl ?? null,
    lastWebhookAt: item.lastWebhookAt ?? null,
    lastSuccessfulSyncAt: item.lastSuccessfulSyncAt ?? null,
    lastError: item.lastError ?? null,
    metadataJson: JSON.stringify(item.metadata),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt
  };
}

function mapPlaidItem(row: Record<string, SqlValue>): PlaidItem {
  return {
    id: String(row.id),
    connectionId: String(row.connection_id),
    plaidItemId: String(row.plaid_item_id),
    institutionId: row.institution_id ? String(row.institution_id) : undefined,
    institutionName: row.institution_name ? String(row.institution_name) : undefined,
    accessTokenSecretId: String(row.access_token_secret_id),
    status: String(row.status) as PlaidItem["status"],
    availableProducts: parseJson<PlaidItem["availableProducts"]>(String(row.available_products_json)),
    billedProducts: parseJson<PlaidItem["billedProducts"]>(String(row.billed_products_json)),
    consentExpiresAt: row.consent_expires_at ? String(row.consent_expires_at) : undefined,
    webhookUrl: row.webhook_url ? String(row.webhook_url) : undefined,
    lastWebhookAt: row.last_webhook_at ? String(row.last_webhook_at) : undefined,
    lastSuccessfulSyncAt: row.last_successful_sync_at ? String(row.last_successful_sync_at) : undefined,
    lastError: row.last_error ? String(row.last_error) : undefined,
    metadata: parseJson<Record<string, unknown>>(String(row.metadata_json)),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function serializePlaidAccount(account: PlaidAccount): Record<string, SqlValue> {
  return {
    id: account.id,
    itemId: account.itemId,
    plaidAccountId: account.plaidAccountId,
    name: account.name,
    officialName: account.officialName ?? null,
    mask: account.mask ?? null,
    type: account.type,
    subtype: account.subtype ?? null,
    isoCurrencyCode: account.isoCurrencyCode ?? null,
    unofficialCurrencyCode: account.unofficialCurrencyCode ?? null,
    status: account.status,
    workflowEnabled: account.workflowEnabled ? 1 : 0,
    metadataJson: JSON.stringify(account.metadata),
    createdAt: account.createdAt,
    updatedAt: account.updatedAt
  };
}

function mapPlaidAccount(row: Record<string, SqlValue>): PlaidAccount {
  return {
    id: String(row.id),
    itemId: String(row.item_id),
    plaidAccountId: String(row.plaid_account_id),
    name: String(row.name),
    officialName: row.official_name ? String(row.official_name) : undefined,
    mask: row.mask ? String(row.mask) : undefined,
    type: String(row.type),
    subtype: row.subtype ? String(row.subtype) : undefined,
    isoCurrencyCode: row.iso_currency_code ? String(row.iso_currency_code) : undefined,
    unofficialCurrencyCode: row.unofficial_currency_code ? String(row.unofficial_currency_code) : undefined,
    status: String(row.status) as PlaidAccount["status"],
    workflowEnabled: Boolean(row.workflow_enabled),
    metadata: parseJson<Record<string, unknown>>(String(row.metadata_json)),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function serializeOAuthConnectorAccount(account: OAuthConnectorAccount): Record<string, SqlValue> {
  return {
    id: account.id,
    provider: account.provider,
    connectorId: account.connectorId,
    label: account.label,
    status: account.status,
    scopesJson: JSON.stringify(account.scopes),
    clientId: account.clientId,
    clientSecretId: account.clientSecretId,
    tokenSecretId: account.tokenSecretId ?? null,
    redirectUri: account.redirectUri,
    authorizationEndpoint: account.authorizationEndpoint,
    tokenEndpoint: account.tokenEndpoint,
    state: account.state,
    accountEmail: account.accountEmail ?? null,
    expiresAt: account.expiresAt ?? null,
    lastRefreshedAt: account.lastRefreshedAt ?? null,
    lastError: account.lastError ?? null,
    metadataJson: JSON.stringify(account.metadata),
    createdAt: account.createdAt,
    updatedAt: account.updatedAt
  };
}

function mapOAuthConnectorAccount(row: Record<string, SqlValue>): OAuthConnectorAccount {
  return {
    id: String(row.id),
    provider: String(row.provider) as OAuthConnectorAccount["provider"],
    connectorId: String(row.connector_id),
    label: String(row.label),
    status: String(row.status) as OAuthConnectorAccount["status"],
    scopes: parseJson<string[]>(String(row.scopes_json)),
    clientId: String(row.client_id),
    clientSecretId: String(row.client_secret_id),
    tokenSecretId: row.token_secret_id ? String(row.token_secret_id) : undefined,
    redirectUri: String(row.redirect_uri),
    authorizationEndpoint: String(row.authorization_endpoint),
    tokenEndpoint: String(row.token_endpoint),
    state: String(row.state),
    accountEmail: row.account_email ? String(row.account_email) : undefined,
    expiresAt: row.expires_at ? String(row.expires_at) : undefined,
    lastRefreshedAt: row.last_refreshed_at ? String(row.last_refreshed_at) : undefined,
    lastError: row.last_error ? String(row.last_error) : undefined,
    metadata: parseJson<Record<string, unknown>>(String(row.metadata_json)),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function mapAudioSession(row: Record<string, SqlValue>): AudioSession {
  return {
    id: String(row.id),
    conversationId: row.conversation_id ? String(row.conversation_id) : undefined,
    status: String(row.status) as AudioSession["status"],
    mode: String(row.mode) as AudioSession["mode"],
    provider: String(row.provider) as AudioSession["provider"],
    model: row.model ? String(row.model) : undefined,
    voice: row.voice ? String(row.voice) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    endedAt: row.ended_at ? String(row.ended_at) : undefined
  };
}

function mapAudioEvent(row: Record<string, SqlValue>): AudioEvent {
  return {
    id: String(row.id),
    audioSessionId: String(row.audio_session_id),
    type: String(row.type) as AudioEvent["type"],
    source: String(row.source) as AudioEvent["source"],
    content: String(row.content),
    metadata: parseJson<Record<string, unknown>>(String(row.metadata_json)),
    createdAt: String(row.created_at)
  };
}

function serializeTaskSession(session: TaskSession): Record<string, SqlValue> {
  return {
    id: session.id,
    runId: session.runId,
    taskId: session.taskId ?? null,
    delegatedTaskId: session.delegatedTaskId ?? null,
    parentSessionId: session.parentSessionId ?? null,
    role: session.role,
    status: session.status,
    objective: session.objective,
    agentProfileJson: session.agentProfile ? JSON.stringify(session.agentProfile) : null,
    dependencySessionIdsJson: JSON.stringify(session.dependencySessionIds),
    expectedArtifactPathsJson: JSON.stringify(session.expectedArtifactPaths),
    dispatchReason: session.dispatchReason,
    attempt: session.attempt,
    summary: session.summary ?? null,
    artifactPathsJson: JSON.stringify(session.artifactPaths),
    createdAt: session.createdAt,
    updatedAt: session.updatedAt
  };
}

function serializeAgentProfileRecord(profile: AgentProfileRecord): Record<string, SqlValue> {
  return {
    id: profile.id,
    role: profile.role,
    label: profile.label,
    description: profile.description ?? null,
    status: profile.status,
    source: profile.source,
    version: profile.version,
    workflowTemplateId: profile.workflowTemplateId ?? null,
    provider: profile.provider ?? null,
    model: profile.model ?? null,
    promptProfile: profile.promptProfile ?? null,
    toolAllowlistJson: JSON.stringify(profile.toolAllowlist ?? []),
    approvalPolicyClass: profile.approvalPolicyClass ?? null,
    skillIdsJson: JSON.stringify(profile.skillIds),
    allowedPolicyClassesJson: JSON.stringify(profile.allowedPolicyClasses),
    metadataJson: JSON.stringify(profile.metadata),
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt
  };
}

function serializeAgentProfileChangeRequest(request: AgentProfileChangeRequest): Record<string, SqlValue> {
  return {
    id: request.id,
    targetProfileId: request.targetProfileId ?? null,
    proposedProfileJson: JSON.stringify(request.proposedProfile),
    status: request.status,
    requestedBy: request.requestedBy,
    reason: request.reason,
    reviewerNote: request.reviewerNote ?? null,
    timestampsJson: JSON.stringify(request.timestamps)
  };
}

function mapAgentProfileRecord(row: Record<string, SqlValue>): AgentProfileRecord {
  return {
    id: String(row.id),
    role: String(row.role),
    label: String(row.label),
    description: row.description ? String(row.description) : undefined,
    status: String(row.status) as AgentProfileRecord["status"],
    source: String(row.source) as AgentProfileRecord["source"],
    version: String(row.version),
    workflowTemplateId: row.workflow_template_id ? String(row.workflow_template_id) : undefined,
    provider: row.provider ? (String(row.provider) as AgentProfileRecord["provider"]) : undefined,
    model: row.model ? String(row.model) : undefined,
    promptProfile: row.prompt_profile ? String(row.prompt_profile) : undefined,
    toolAllowlist: parseJson<string[]>(String(row.tool_allowlist_json ?? "[]")),
    approvalPolicyClass: row.approval_policy_class ? String(row.approval_policy_class) : undefined,
    skillIds: parseJson<string[]>(String(row.skill_ids_json ?? "[]")),
    allowedPolicyClasses: parseJson<string[]>(String(row.allowed_policy_classes_json ?? "[]")),
    metadata: parseJson<Record<string, unknown>>(String(row.metadata_json ?? "{}")),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function mapAgentProfileChangeRequest(row: Record<string, SqlValue>): AgentProfileChangeRequest {
  return {
    id: String(row.id),
    targetProfileId: row.target_profile_id ? String(row.target_profile_id) : undefined,
    proposedProfile: parseJson<AgentProfileRecord>(String(row.proposed_profile_json)),
    status: String(row.status) as AgentProfileChangeRequest["status"],
    requestedBy: String(row.requested_by) as AgentProfileChangeRequest["requestedBy"],
    reason: String(row.reason),
    reviewerNote: row.reviewer_note ? String(row.reviewer_note) : undefined,
    timestamps: parseJson<AgentProfileChangeRequest["timestamps"]>(String(row.timestamps_json))
  };
}

function mapTaskSession(row: Record<string, SqlValue>): TaskSession {
  return {
    id: String(row.id),
    runId: String(row.run_id),
    taskId: row.task_id ? String(row.task_id) : undefined,
    delegatedTaskId: row.delegated_task_id ? String(row.delegated_task_id) : undefined,
    parentSessionId: row.parent_session_id ? String(row.parent_session_id) : undefined,
    role: String(row.role),
    status: String(row.status) as TaskSession["status"],
    objective: String(row.objective),
    agentProfile: row.agent_profile_json
      ? parseJson<TaskSession["agentProfile"]>(String(row.agent_profile_json))
      : undefined,
    dependencySessionIds: parseJson<string[]>(String(row.dependency_session_ids_json ?? "[]")),
    expectedArtifactPaths: parseJson<string[]>(String(row.expected_artifact_paths_json ?? "[]")),
    dispatchReason: String(row.dispatch_reason ?? "direct-task") as TaskSession["dispatchReason"],
    attempt: Number(row.attempt ?? 1),
    summary: row.summary ? String(row.summary) : undefined,
    artifactPaths: parseJson<string[]>(String(row.artifact_paths_json)),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function mapSteeringEvent(row: Record<string, SqlValue>): SteeringEvent {
  return {
    id: String(row.id),
    runId: String(row.run_id),
    taskSessionId: String(row.task_session_id),
    source: String(row.source) as SteeringEvent["source"],
    instruction: String(row.instruction),
    consumed: Number(row.consumed) === 1,
    consumedAt: row.consumed_at ? String(row.consumed_at) : undefined,
    createdAt: String(row.created_at)
  };
}

function mapCoordinatorReport(row: Record<string, SqlValue>): CoordinatorReport {
  return {
    id: String(row.id),
    runId: String(row.run_id),
    summary: String(row.summary),
    blockers: parseJson<string[]>(String(row.blockers_json)),
    completedTaskSessionIds: parseJson<string[]>(String(row.completed_task_session_ids_json)),
    openQuestions: parseJson<string[]>(String(row.open_questions_json)),
    recommendedNextAction: String(row.recommended_next_action),
    createdAt: String(row.created_at)
  };
}

function serializeJob(job: JobRecord): Record<string, SqlValue> {
  return {
    id: job.id,
    runId: job.runId,
    kind: job.kind,
    queue: job.queue,
    stage: job.stage,
    payloadJson: JSON.stringify(job.payload),
    status: job.status,
    attempts: job.attempts,
    maxAttempts: job.maxAttempts,
    retryBackoffMs: job.retryBackoffMs,
    availableAt: job.availableAt,
    lastError: job.lastError ?? null,
    blockReason: job.blockReason ?? null,
    supersededByJobId: job.supersededByJobId ?? null,
    claimedBy: job.status === "running" ? job.claimedBy ?? null : null,
    claimedAt: job.status === "running" ? job.claimedAt ?? null : null,
    leaseExpiresAt: job.status === "running" ? job.leaseExpiresAt ?? null : null,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt
  };
}

function mapJob(row: Record<string, SqlValue>): JobRecord {
  return {
    id: String(row.id),
    runId: String(row.run_id),
    kind: String(row.kind) as JobRecord["kind"],
    queue: String(row.queue),
    stage: String(row.stage) as JobRecord["stage"],
    payload: stageJobPayloadSchema.parse(parseJson<unknown>(String(row.payload_json))),
    status: String(row.status) as JobRecord["status"],
    attempts: Number(row.attempts),
    maxAttempts: Number(row.max_attempts),
    retryBackoffMs: Number(row.retry_backoff_ms),
    availableAt: String(row.available_at),
    lastError: row.last_error ? String(row.last_error) : undefined,
    blockReason: row.block_reason ? String(row.block_reason) : undefined,
    supersededByJobId: row.superseded_by_job_id ? String(row.superseded_by_job_id) : undefined,
    claimedBy: row.claimed_by ? String(row.claimed_by) : undefined,
    claimedAt: row.claimed_at ? String(row.claimed_at) : undefined,
    leaseExpiresAt: row.lease_expires_at ? String(row.lease_expires_at) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function mapTraceEvent(row: Record<string, SqlValue>): TraceEvent {
  return {
    id: String(row.id),
    runId: String(row.run_id),
    taskId: row.task_id ? String(row.task_id) : undefined,
    type: String(row.type),
    actor: String(row.actor),
    payload: tracePayloadSchema.parse(parseJson<unknown>(String(row.payload_json))),
    timestamp: String(row.timestamp)
  };
}

function mapConversationRuntimeEvent(row: Record<string, SqlValue>): ConversationRuntimeEvent {
  return {
    id: String(row.id),
    conversationId: String(row.conversation_id),
    runId: row.run_id ? String(row.run_id) : undefined,
    taskSessionId: row.task_session_id ? String(row.task_session_id) : undefined,
    coordinatorTurnId: row.coordinator_turn_id ? String(row.coordinator_turn_id) : undefined,
    kind: String(row.kind),
    status: String(row.status) as ConversationRuntimeEvent["status"],
    title: String(row.title),
    summary: String(row.summary),
    payload: parseJson<Record<string, unknown>>(String(row.payload_json)),
    createdAt: String(row.created_at)
  };
}

function mapNotificationState(row: Record<string, SqlValue>): NotificationState {
  return {
    notificationId: String(row.notification_id),
    readAt: row.read_at ? String(row.read_at) : undefined,
    dismissedAt: row.dismissed_at ? String(row.dismissed_at) : undefined,
    archivedAt: row.archived_at ? String(row.archived_at) : undefined,
    deletedAt: row.deleted_at ? String(row.deleted_at) : undefined,
    updatedAt: String(row.updated_at)
  };
}
