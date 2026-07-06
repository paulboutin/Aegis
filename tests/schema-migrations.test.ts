import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import Database from "better-sqlite3";

import { HarnessDatabase } from "../src/db/database";

async function createTestBaseDir(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-schema-"));
}

function databasePath(baseDir: string): string {
  return path.join(baseDir, ".agent-harness", "agent-harness.db");
}

function listColumns(db: Database.Database, table: string): string[] {
  return (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map((row) => row.name);
}

function listIndexes(db: Database.Database): string[] {
  return (db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all() as Array<{ name: string }>).map(
    (row) => row.name
  );
}

test("fresh database records schema baseline, enables foreign keys, and creates core indexes", async () => {
  const baseDir = await createTestBaseDir();
  const dbPath = databasePath(baseDir);
  const database = new HarnessDatabase(dbPath);

  try {
    assert.equal(database.foreignKeysEnabled(), true);
    assert.ok(database.listSchemaMigrations().some((migration) => migration.id === "0001_foundation_schema"));
  } finally {
    database.close();
  }

  const raw = new Database(dbPath, { readonly: true, fileMustExist: true });
  try {
    const indexes = new Set(listIndexes(raw));
    assert.ok(indexes.has("runs_status_updated_idx"));
    assert.ok(indexes.has("jobs_status_available_idx"));
    assert.ok(indexes.has("approvals_run_status_idx"));
    assert.ok(indexes.has("trace_events_run_timestamp_idx"));
    assert.ok(indexes.has("coordinator_turns_conversation_created_idx"));
    assert.ok(indexes.has("coordinator_turns_source_event_idx"));
    assert.ok(indexes.has("conversation_runtime_events_conversation_created_idx"));
    assert.ok(indexes.has("coordinator_plans_conversation_updated_idx"));
    assert.ok(indexes.has("coordinator_plans_status_idx"));
    assert.ok(indexes.has("coordinator_design_docs_conversation_updated_idx"));
    assert.ok(indexes.has("coordinator_design_docs_status_idx"));
    assert.ok(indexes.has("coordinator_execution_graphs_conversation_updated_idx"));
    assert.ok(indexes.has("coordinator_execution_graphs_status_idx"));
    assert.ok(indexes.has("planner_artifacts_source_received_idx"));
    assert.ok(indexes.has("planner_artifacts_status_updated_idx"));
    assert.ok(indexes.has("planner_artifacts_knowledge_document_idx"));
    assert.ok(indexes.has("planner_refresh_runs_source_account_status_idx"));
    assert.ok(indexes.has("planner_source_state_source_updated_idx"));
    assert.ok(indexes.has("planner_tasks_artifact_idx"));
    assert.ok(indexes.has("planner_tasks_state_scheduled_idx"));
    assert.ok(indexes.has("planner_tasks_priority_updated_idx"));
    assert.ok(indexes.has("plaid_connections_owner_status_idx"));
    assert.ok(indexes.has("plaid_items_connection_status_idx"));
    assert.ok(indexes.has("plaid_accounts_item_status_idx"));
    assert.ok(indexes.has("plaid_webhook_events_status_created_idx"));
    assert.ok(indexes.has("plaid_webhook_events_plaid_item_idx"));

    const runTable = raw
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'runs'")
      .get() as { sql: string };
    assert.match(runTable.sql, /CHECK\(status IN/);
    assert.match(runTable.sql, /CHECK\(current_stage IN/);

    const coordinatorTurnsTable = raw
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'coordinator_turns'")
      .get() as { sql: string };
    assert.match(coordinatorTurnsTable.sql, /tool_calls_json TEXT NOT NULL/);
    assert.match(coordinatorTurnsTable.sql, /git_operations_json TEXT NOT NULL/);
    assert.match(coordinatorTurnsTable.sql, /CHECK\(status IN \('running', 'completed', 'failed', 'blocked'\)\)/);

    const coordinatorPlansTable = raw
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'coordinator_plans'")
      .get() as { sql: string };
    assert.match(coordinatorPlansTable.sql, /steps_json TEXT NOT NULL/);
    assert.match(coordinatorPlansTable.sql, /CHECK\(status IN \('draft', 'ready', 'executing', 'superseded', 'completed', 'blocked'\)\)/);

    const coordinatorDesignDocsTable = raw
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'coordinator_design_docs'")
      .get() as { sql: string };
    assert.match(coordinatorDesignDocsTable.sql, /content TEXT NOT NULL/);
    assert.match(coordinatorDesignDocsTable.sql, /CHECK\(status IN \('draft', 'accepted', 'superseded', 'archived'\)\)/);

    const coordinatorExecutionGraphsTable = raw
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'coordinator_execution_graphs'")
      .get() as { sql: string };
    assert.match(coordinatorExecutionGraphsTable.sql, /nodes_json TEXT NOT NULL/);
    assert.match(coordinatorExecutionGraphsTable.sql, /CHECK\(status IN \('draft', 'ready', 'running', 'paused', 'completed', 'blocked', 'superseded'\)\)/);

    const plannerArtifactsTable = raw
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'planner_artifacts'")
      .get() as { sql: string };
    assert.match(plannerArtifactsTable.sql, /source_data_json TEXT NOT NULL/);
    assert.match(plannerArtifactsTable.sql, /assessment_json TEXT/);
    assert.match(plannerArtifactsTable.sql, /UNIQUE\(source, account_id, source_id\)/);
    assert.match(plannerArtifactsTable.sql, /CHECK\(source IN \('gmail', 'google-calendar', 'slack'\)\)/);
    assert.match(plannerArtifactsTable.sql, /CHECK\(status IN \('active', 'archived', 'deleted', 'errored'\)\)/);

    const plannerRefreshRunsTable = raw
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'planner_refresh_runs'")
      .get() as { sql: string };
    assert.match(plannerRefreshRunsTable.sql, /processed_count INTEGER NOT NULL/);
    assert.match(plannerRefreshRunsTable.sql, /metadata_json TEXT NOT NULL/);
    assert.match(plannerRefreshRunsTable.sql, /CHECK\(source IN \('gmail', 'google-calendar', 'slack'\)\)/);
    assert.match(plannerRefreshRunsTable.sql, /CHECK\(status IN \('pending', 'running', 'completed', 'failed', 'canceled'\)\)/);

    const plannerSourceStateTable = raw
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'planner_source_state'")
      .get() as { sql: string };
    assert.match(plannerSourceStateTable.sql, /value_json TEXT NOT NULL/);
    assert.match(plannerSourceStateTable.sql, /PRIMARY KEY\(source, account_id, key\)/);

    const plannerTasksTable = raw
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'planner_tasks'")
      .get() as { sql: string };
    assert.match(plannerTasksTable.sql, /artifact_id TEXT/);
    assert.match(plannerTasksTable.sql, /metadata_json TEXT NOT NULL/);
    assert.match(plannerTasksTable.sql, /CHECK\(priority IN \('low', 'medium', 'high'\)\)/);
    assert.match(plannerTasksTable.sql, /CHECK\(state IN \('open', 'done', 'snoozed', 'archived'\)\)/);

    const capabilityColumns = new Set(listColumns(raw, "capability_records"));
    assert.ok(capabilityColumns.has("requires_review"));
    assert.ok(capabilityColumns.has("review_status"));
    assert.ok(capabilityColumns.has("required_inputs_json"));
    assert.ok(capabilityColumns.has("smoke_command_json"));

    const conversationColumns = new Set(listColumns(raw, "conversation_sessions"));
    assert.ok(conversationColumns.has("project_path"));
    assert.ok(conversationColumns.has("project_name"));

    const runtimeEventColumns = new Set(listColumns(raw, "conversation_runtime_events"));
    assert.ok(runtimeEventColumns.has("coordinator_turn_id"));
    assert.ok(runtimeEventColumns.has("payload_json"));

    const plannerArtifactColumns = new Set(listColumns(raw, "planner_artifacts"));
    assert.ok(plannerArtifactColumns.has("source_id"));
    assert.ok(plannerArtifactColumns.has("source_data_json"));
    assert.ok(plannerArtifactColumns.has("knowledge_document_id"));

    const plannerRefreshRunColumns = new Set(listColumns(raw, "planner_refresh_runs"));
    assert.ok(plannerRefreshRunColumns.has("processed_count"));
    assert.ok(plannerRefreshRunColumns.has("error_count"));

    const plannerSourceStateColumns = new Set(listColumns(raw, "planner_source_state"));
    assert.ok(plannerSourceStateColumns.has("value_json"));
    assert.ok(plannerSourceStateColumns.has("updated_at"));

    const plannerTaskColumns = new Set(listColumns(raw, "planner_tasks"));
    assert.ok(plannerTaskColumns.has("artifact_id"));
    assert.ok(plannerTaskColumns.has("scheduled_date"));
    assert.ok(plannerTaskColumns.has("sort_order"));

    const plaidConfigColumns = new Set(listColumns(raw, "plaid_connector_configs"));
    assert.ok(plaidConfigColumns.has("app_secret_id"));
    assert.ok(plaidConfigColumns.has("products_json"));
    assert.ok(plaidConfigColumns.has("webhook_url"));

    const plaidItemColumns = new Set(listColumns(raw, "plaid_items"));
    assert.ok(plaidItemColumns.has("access_token_secret_id"));
    assert.ok(plaidItemColumns.has("available_products_json"));
    assert.ok(plaidItemColumns.has("last_successful_sync_at"));

    const plaidAccountColumns = new Set(listColumns(raw, "plaid_accounts"));
    assert.ok(plaidAccountColumns.has("plaid_account_id"));
    assert.ok(plaidAccountColumns.has("workflow_enabled"));

    const plaidWebhookColumns = new Set(listColumns(raw, "plaid_webhook_events"));
    assert.ok(plaidWebhookColumns.has("body_sha256"));
    assert.ok(plaidWebhookColumns.has("headers_json"));
    assert.ok(plaidWebhookColumns.has("payload_json"));

    const plaidCursorColumns = new Set(listColumns(raw, "plaid_sync_cursors"));
    assert.ok(plaidCursorColumns.has("cursor"));
    assert.ok(plaidCursorColumns.has("last_synced_at"));
  } finally {
    raw.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("older database shapes migrate to the indexed foundation schema", async () => {
  const baseDir = await createTestBaseDir();
  const dbPath = databasePath(baseDir);
  await fs.mkdir(path.dirname(dbPath), { recursive: true });
  const old = new Database(dbPath);

  try {
    old.exec(`
      CREATE TABLE runs (
        id TEXT PRIMARY KEY,
        workflow_template_id TEXT NOT NULL,
        status TEXT NOT NULL,
        current_stage TEXT NOT NULL,
        goal TEXT NOT NULL,
        workspace_path TEXT NOT NULL,
        repo_path TEXT NOT NULL,
        verifier_command_json TEXT NOT NULL,
        request_external_write INTEGER NOT NULL,
        repair_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE jobs (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        queue TEXT NOT NULL,
        stage TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        status TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        available_at TEXT NOT NULL,
        last_error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE approvals (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        action_type TEXT NOT NULL,
        reason TEXT NOT NULL,
        evidence_json TEXT NOT NULL,
        status TEXT NOT NULL,
        reviewer_decision TEXT,
        timestamps_json TEXT NOT NULL
      );

      CREATE TABLE task_sessions (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        task_id TEXT,
        delegated_task_id TEXT,
        role TEXT NOT NULL,
        status TEXT NOT NULL,
        objective TEXT NOT NULL,
        agent_profile_json TEXT,
        summary TEXT,
        artifact_paths_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  } finally {
    old.close();
  }

  const migrated = new HarnessDatabase(dbPath);
  try {
    assert.equal(migrated.foreignKeysEnabled(), true);
    assert.ok(migrated.listSchemaMigrations().some((migration) => migration.id === "0001_foundation_schema"));
  } finally {
    migrated.close();
  }

  const raw = new Database(dbPath, { readonly: true, fileMustExist: true });
  try {
    assert.ok(listColumns(raw, "runs").includes("worker_provider"));
    assert.ok(listColumns(raw, "runs").includes("model_routing_decision_json"));
    assert.ok(listColumns(raw, "jobs").includes("claimed_by"));
    assert.ok(listColumns(raw, "jobs").includes("lease_expires_at"));
    assert.ok(listColumns(raw, "approvals").includes("policy_decision_json"));
    assert.ok(listColumns(raw, "task_sessions").includes("dependency_session_ids_json"));
    assert.ok(listColumns(raw, "capability_records").includes("requires_review"));
    assert.ok(listColumns(raw, "capability_records").includes("required_inputs_json"));
    assert.ok(listColumns(raw, "coordinator_turns").includes("git_operations_json"));
    assert.ok(listColumns(raw, "coordinator_plans").includes("steps_json"));
    assert.ok(listColumns(raw, "coordinator_design_docs").includes("content"));
    assert.ok(listColumns(raw, "coordinator_execution_graphs").includes("nodes_json"));
    assert.ok(listColumns(raw, "planner_artifacts").includes("source_data_json"));
    assert.ok(listColumns(raw, "planner_refresh_runs").includes("metadata_json"));
    assert.ok(listColumns(raw, "planner_source_state").includes("value_json"));
    assert.ok(listColumns(raw, "conversation_runtime_events").includes("payload_json"));
    assert.ok(listColumns(raw, "conversation_sessions").includes("project_path"));
    assert.ok(listColumns(raw, "conversation_sessions").includes("project_name"));
    assert.ok(listIndexes(raw).includes("jobs_run_status_idx"));
    assert.ok(listIndexes(raw).includes("planner_artifacts_source_received_idx"));
  } finally {
    raw.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("planner task migration repairs stale artifact foreign key targets", async () => {
  const baseDir = await createTestBaseDir();
  const dbPath = databasePath(baseDir);
  await fs.mkdir(path.dirname(dbPath), { recursive: true });
  const raw = new Database(dbPath);
  try {
    raw.pragma("foreign_keys = OFF");
    raw.exec(`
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
        FOREIGN KEY(artifact_id) REFERENCES planner_artifacts_old(id) ON DELETE SET NULL
      );
      INSERT INTO planner_tasks (
        id, artifact_id, is_manual, title, description, priority, state, due_date, scheduled_date,
        completed_at, sort_order, metadata_json, created_at, updated_at
      ) VALUES (
        'ptask_legacy', NULL, 1, 'Legacy task', '', 'medium', 'open', NULL, NULL,
        NULL, 1, '{}', '2026-05-24T12:00:00.000Z', '2026-05-24T12:00:00.000Z'
      );
    `);
  } finally {
    raw.close();
  }

  const migrated = new HarnessDatabase(dbPath);
  try {
    migrated.upsertPlannerTask({
      id: "ptask_new",
      isManual: true,
      title: "New task",
      description: "",
      priority: "medium",
      state: "open",
      dueDate: null,
      scheduledDate: null,
      completedAt: null,
      sortOrder: 2,
      createdAt: "2026-05-24T12:01:00.000Z",
      updatedAt: "2026-05-24T12:01:00.000Z",
      metadata: {}
    });
    const task = migrated.getPlannerTask("ptask_new");
    assert.equal(task?.title, "New task");
  } finally {
    migrated.close();
  }

  const verified = new Database(dbPath, { readonly: true, fileMustExist: true });
  try {
    const table = verified
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'planner_tasks'")
      .get() as { sql: string };
    assert.doesNotMatch(table.sql, /planner_artifacts_old/);
    assert.match(table.sql, /REFERENCES planner_artifacts\(id\)/);
  } finally {
    verified.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
