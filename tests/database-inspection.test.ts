import assert from "node:assert/strict";
import test from "node:test";

import {
  checkDatabaseDumpRedaction,
  inspectDatabaseInput,
  parseSqlTableInventory,
  renderDatabaseInspectionArtifacts
} from "../src/database-inspection";
import { RunRecord } from "../src/shared/types";

test("database schema-only export produces summary and table inventory", () => {
  const result = inspectDatabaseInput({
    run: makeRun(),
    database: {
      access: {
        mode: "schema-only"
      },
      schemaSql: `
        CREATE TABLE users (
          id INTEGER PRIMARY KEY,
          email TEXT NOT NULL,
          created_at TEXT
        );
        CREATE TABLE workspaces (
          id INTEGER,
          owner_id INTEGER,
          name TEXT,
          FOREIGN KEY(owner_id) REFERENCES users(id)
        );
      `
    }
  });
  const artifacts = renderDatabaseInspectionArtifacts(result);

  assert.equal(result.status, "ready");
  assert.equal(result.schemaSummary?.tableCount, 2);
  assert.deepEqual(result.schemaSummary?.tables[0]?.columns, ["id", "email", "created_at"]);
  assert.equal(result.tableInventory?.tables[1]?.name, "workspaces");
  assert.ok(artifacts.some((artifact) => artifact.path === "database/table-inventory.json"));
  assert.match(artifacts.find((artifact) => artifact.path === "database/risk-notes.md")?.content ?? "", /schema-only/);
});

test("database sanitized dump produces inventory without requiring approval", () => {
  const result = inspectDatabaseInput({
    run: makeRun(),
    database: {
      access: {
        mode: "sanitized-export",
        environment: "production"
      },
      dumpSql: `
        CREATE TABLE accounts (
          id INTEGER,
          plan TEXT,
          redacted_email TEXT
        );
        INSERT INTO accounts VALUES (1, 'starter', 'redacted@example.invalid');
      `
    }
  });

  assert.equal(result.status, "ready");
  assert.equal(result.approvalRequired, undefined);
  assert.equal(result.redactionCheck?.status, "passed");
  assert.deepEqual(result.tableInventory?.tables[0]?.columns.map((column) => column.name), ["id", "plan", "redacted_email"]);
  assert.ok(renderDatabaseInspectionArtifacts(result).some((artifact) => artifact.path === "database/redaction-check.json"));
});

test("database sanitized dump blocks when redaction check finds sensitive values", () => {
  const result = inspectDatabaseInput({
    run: makeRun(),
    database: {
      access: {
        mode: "sanitized-export",
        environment: "production"
      },
      dumpSql: `
        CREATE TABLE customers (
          id INTEGER,
          email TEXT,
          ssn TEXT
        );
        INSERT INTO customers VALUES (1, 'jordan@customer.test', '123-45-6789');
      `
    }
  });

  assert.equal(result.status, "blocked");
  assert.equal(result.redactionCheck?.status, "failed");
  assert.equal(result.redactionCheck?.findingCount, 2);
  assert.match(result.redactionCheck?.findings.map((finding) => finding.excerpt).join("\n") ?? "", /\[REDACTED_EMAIL\]/);
  assert.match(result.redactionCheck?.findings.map((finding) => finding.excerpt).join("\n") ?? "", /\[REDACTED_SSN\]/);
  assert.match(result.riskNotes, /Redaction check: failed/);
});

test("database redaction check is not applicable outside sanitized dumps", () => {
  const check = checkDatabaseDumpRedaction({
    access: {
      mode: "schema-only"
    },
    schemaSql: "CREATE TABLE users (id INTEGER);"
  });

  assert.equal(check.status, "not-applicable");
  assert.equal(check.findingCount, 0);
});

test("database production live access blocks for approval before inspection", () => {
  const result = inspectDatabaseInput({
    run: makeRun(),
    database: {
      access: {
        mode: "production-live",
        environment: "production",
        credentialArtifact: "secrets/database-prod.json"
      }
    }
  });

  assert.equal(result.status, "approval-required");
  assert.equal(result.approvalRequired?.status, "approval-required");
  if (result.approvalRequired?.status === "approval-required") {
    assert.equal(result.approvalRequired.approval.actionType, "database-production-access");
  }
  assert.match(result.riskNotes, /Production live access must be approved/);
});

test("database SQL parser handles commas inside column types", () => {
  const inventory = parseSqlTableInventory(`
    CREATE TABLE invoices (
      id INTEGER,
      amount DECIMAL(10,2),
      status TEXT
    );
  `);

  assert.deepEqual(inventory.tables[0]?.columns.map((column) => column.name), ["id", "amount", "status"]);
  assert.equal(inventory.tables[0]?.columns[1]?.type, "DECIMAL(10,2)");
});

function makeRun(): RunRecord {
  const timestamp = "2026-06-07T18:00:00.000Z";
  return {
    id: "run_database_inspection",
    workflowTemplateId: "report-automation",
    workerProvider: "codex",
    status: "running",
    currentStage: "intake",
    goal: "Inspect database context for report automation",
    workspacePath: "/tmp/run_database_inspection",
    repoPath: process.cwd(),
    verifierCommand: [],
    requestExternalWrite: false,
    repairCount: 0,
    displayName: "Database Inspection",
    createdAt: timestamp,
    updatedAt: timestamp
  };
}
