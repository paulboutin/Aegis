import { evaluateDatabaseAccessGate, type DatabaseAccessRequest } from "../report-automation";
import { RunRecord } from "../shared/types";

export interface DatabaseInspectionInput {
  access: DatabaseAccessRequest;
  schemaSql?: string;
  dumpSql?: string;
}

export interface DatabaseInspectionResult {
  schemaVersion: "database.inspection.v1";
  status: "ready" | "approval-required" | "blocked";
  artifacts: {
    accessRequestPath: "database/access-request.json";
    schemaSummaryPath: "database/schema-summary.json";
    tableInventoryPath: "database/table-inventory.json";
    redactionCheckPath: "database/redaction-check.json";
    riskNotesPath: "database/risk-notes.md";
  };
  accessRequest: DatabaseAccessRequest;
  schemaSummary?: DatabaseSchemaSummary;
  tableInventory?: DatabaseTableInventory;
  redactionCheck?: DatabaseRedactionCheck;
  riskNotes: string;
  approvalRequired?: ReturnType<typeof evaluateDatabaseAccessGate>;
}

export interface DatabaseSchemaSummary {
  schemaVersion: "database.schema-summary.v1";
  tableCount: number;
  tables: Array<{
    name: string;
    columnCount: number;
    columns: string[];
  }>;
}

export interface DatabaseTableInventory {
  schemaVersion: "database.table-inventory.v1";
  tables: Array<{
    name: string;
    columns: Array<{ name: string; type?: string }>;
    estimatedRows?: number;
  }>;
}

export interface DatabaseRedactionFinding {
  ruleId: "email" | "ssn" | "payment-card" | "private-key" | "cloud-access-key";
  severity: "high" | "critical";
  line: number;
  excerpt: string;
}

export interface DatabaseRedactionCheck {
  schemaVersion: "database.redaction-check.v1";
  status: "passed" | "failed" | "not-applicable";
  scannedLineCount: number;
  findingCount: number;
  findings: DatabaseRedactionFinding[];
}

export function inspectDatabaseInput(input: {
  run: RunRecord;
  database: DatabaseInspectionInput;
}): DatabaseInspectionResult {
  const approval = evaluateDatabaseAccessGate({
    run: input.run,
    databaseAccess: input.database.access
  });
  if (approval.status === "approval-required") {
    return {
      schemaVersion: "database.inspection.v1",
      status: "approval-required",
      artifacts: databaseArtifactPaths(),
      accessRequest: input.database.access,
      riskNotes: renderDatabaseRiskNotes(input.database.access, []),
      approvalRequired: approval
    };
  }

  const redactionCheck = checkDatabaseDumpRedaction(input.database);
  const sql = input.database.schemaSql ?? input.database.dumpSql;
  if (!sql) {
    return {
      schemaVersion: "database.inspection.v1",
      status: "blocked",
      artifacts: databaseArtifactPaths(),
      accessRequest: input.database.access,
      redactionCheck,
      riskNotes: "No schema export, sanitized dump, or approved live connection was provided.\n"
    };
  }

  const tableInventory = parseSqlTableInventory(sql);
  const schemaSummary: DatabaseSchemaSummary = {
    schemaVersion: "database.schema-summary.v1",
    tableCount: tableInventory.tables.length,
    tables: tableInventory.tables.map((table) => ({
      name: table.name,
      columnCount: table.columns.length,
      columns: table.columns.map((column) => column.name)
    }))
  };

  return {
    schemaVersion: "database.inspection.v1",
    status: redactionCheck.status === "failed" ? "blocked" : "ready",
    artifacts: databaseArtifactPaths(),
    accessRequest: input.database.access,
    schemaSummary,
    tableInventory,
    redactionCheck,
    riskNotes: renderDatabaseRiskNotes(input.database.access, tableInventory.tables.map((table) => table.name), redactionCheck)
  };
}

export function renderDatabaseInspectionArtifacts(result: DatabaseInspectionResult): Array<{ path: string; content: string }> {
  return [
    {
      path: result.artifacts.accessRequestPath,
      content: `${JSON.stringify(result.accessRequest, null, 2)}\n`
    },
    {
      path: result.artifacts.schemaSummaryPath,
      content: `${JSON.stringify(result.schemaSummary ?? { schemaVersion: "database.schema-summary.v1", tableCount: 0, tables: [] }, null, 2)}\n`
    },
    {
      path: result.artifacts.tableInventoryPath,
      content: `${JSON.stringify(result.tableInventory ?? { schemaVersion: "database.table-inventory.v1", tables: [] }, null, 2)}\n`
    },
    {
      path: result.artifacts.redactionCheckPath,
      content: `${JSON.stringify(result.redactionCheck ?? { schemaVersion: "database.redaction-check.v1", status: "not-applicable", scannedLineCount: 0, findingCount: 0, findings: [] }, null, 2)}\n`
    },
    {
      path: result.artifacts.riskNotesPath,
      content: result.riskNotes
    }
  ];
}

export function checkDatabaseDumpRedaction(input: DatabaseInspectionInput): DatabaseRedactionCheck {
  if (input.access.mode !== "sanitized-export" || !input.dumpSql) {
    return {
      schemaVersion: "database.redaction-check.v1",
      status: "not-applicable",
      scannedLineCount: 0,
      findingCount: 0,
      findings: []
    };
  }

  const findings: DatabaseRedactionFinding[] = [];
  const lines = input.dumpSql.split(/\r?\n/);
  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    for (const rule of DATABASE_REDACTION_RULES) {
      if (rule.pattern.test(line) && !(rule.ruleId === "email" && isAllowedRedactedEmailLine(line))) {
        findings.push({
          ruleId: rule.ruleId,
          severity: rule.severity,
          line: lineNumber,
          excerpt: redactDatabaseEvidence(line.trim())
        });
      }
      rule.pattern.lastIndex = 0;
    }
  });

  return {
    schemaVersion: "database.redaction-check.v1",
    status: findings.length > 0 ? "failed" : "passed",
    scannedLineCount: lines.length,
    findingCount: findings.length,
    findings
  };
}

export function parseSqlTableInventory(sql: string): DatabaseTableInventory {
  const tables = extractCreateTableStatements(sql)
    .map((statement) => {
      const columns = splitSqlColumns(statement.body)
        .map((definition) => definition.trim())
        .filter((definition) => definition.length > 0 && !/^(primary|foreign|unique|check|constraint)\b/i.test(definition))
        .map((definition) => {
          const columnMatch = definition.match(/^["`[]?([a-zA-Z0-9_.-]+)["`\]]?\s*([a-zA-Z0-9_(),]+)?/);
          return {
            name: columnMatch?.[1] ?? definition,
            type: columnMatch?.[2]
          };
        });
      return {
        name: statement.name,
        columns
      };
    });
  return {
    schemaVersion: "database.table-inventory.v1",
    tables
  };
}

function extractCreateTableStatements(sql: string): Array<{ name: string; body: string }> {
  const statements: Array<{ name: string; body: string }> = [];
  const pattern = /create\s+table\s+(?:if\s+not\s+exists\s+)?["`[]?([a-zA-Z0-9_.-]+)["`\]]?\s*\(/gi;
  for (const match of sql.matchAll(pattern)) {
    const name = match[1] ?? "unknown";
    let index = (match.index ?? 0) + match[0].length;
    let depth = 1;
    let body = "";
    while (index < sql.length && depth > 0) {
      const character = sql[index];
      if (character === "(") {
        depth += 1;
      } else if (character === ")") {
        depth -= 1;
        if (depth === 0) {
          break;
        }
      }
      body += character;
      index += 1;
    }
    statements.push({ name, body });
  }
  return statements;
}

function splitSqlColumns(definition: string): string[] {
  const parts: string[] = [];
  let current = "";
  let depth = 0;
  for (const character of definition) {
    if (character === "(") {
      depth += 1;
    } else if (character === ")") {
      depth = Math.max(0, depth - 1);
    }
    if (character === "," && depth === 0) {
      parts.push(current);
      current = "";
      continue;
    }
    current += character;
  }
  if (current.trim().length > 0) {
    parts.push(current);
  }
  return parts;
}

function renderDatabaseRiskNotes(access: DatabaseAccessRequest, tableNames: string[], redactionCheck?: DatabaseRedactionCheck): string {
  return [
    "# Database Risk Notes",
    "",
    `- Access mode: ${access.mode ?? "absent"}`,
    `- Environment: ${access.environment ?? "unknown"}`,
    tableNames.length > 0 ? `- Tables inventoried: ${tableNames.join(", ")}` : "- Tables inventoried: none",
    `- Redaction check: ${redactionCheck?.status ?? "not-applicable"}`,
    ...(redactionCheck?.status === "failed" ? [`- Redaction findings: ${redactionCheck.findingCount}`] : []),
    "- Do not expose raw credentials to report section agents.",
    "- Production live access must be approved before connection details are used.",
    ""
  ].join("\n");
}

function databaseArtifactPaths(): DatabaseInspectionResult["artifacts"] {
  return {
    accessRequestPath: "database/access-request.json",
    schemaSummaryPath: "database/schema-summary.json",
    tableInventoryPath: "database/table-inventory.json",
    redactionCheckPath: "database/redaction-check.json",
    riskNotesPath: "database/risk-notes.md"
  };
}

const DATABASE_REDACTION_RULES: Array<{
  ruleId: DatabaseRedactionFinding["ruleId"];
  severity: DatabaseRedactionFinding["severity"];
  pattern: RegExp;
}> = [
  { ruleId: "private-key", severity: "critical", pattern: /BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY/g },
  { ruleId: "cloud-access-key", severity: "critical", pattern: /AKIA[0-9A-Z]{16}/g },
  { ruleId: "ssn", severity: "high", pattern: /\b\d{3}-\d{2}-\d{4}\b/g },
  { ruleId: "payment-card", severity: "high", pattern: /\b(?:\d[ -]*?){13,19}\b/g },
  { ruleId: "email", severity: "high", pattern: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi }
];

function isAllowedRedactedEmailLine(line: string): boolean {
  const matches = line.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? [];
  return matches.length > 0 && matches.every((email) => {
    const normalized = email.toLowerCase();
    return normalized.endsWith(".invalid") || normalized.startsWith("redacted@") || normalized.includes("@example.");
  });
}

function redactDatabaseEvidence(value: string): string {
  return value
    .replace(/BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY/g, "[REDACTED_PRIVATE_KEY]")
    .replace(/AKIA[0-9A-Z]{16}/g, "[REDACTED_CLOUD_KEY]")
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, "[REDACTED_SSN]")
    .replace(/\b(?:\d[ -]*?){13,19}\b/g, "[REDACTED_CARD]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[REDACTED_EMAIL]");
}
