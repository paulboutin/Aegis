import fs from "node:fs";
import path from "node:path";

import Database from "better-sqlite3";

import { removeGeneratedArtifactSectionsFromSummary } from "../src/shared/summary-artifact-sections";

type Target = {
  column: string;
  idColumn: string;
  table: string;
  where: string;
};

type DbChange = {
  id: string;
  table: string;
  beforeLength: number;
  afterLength: number;
};

type FileChange = {
  path: string;
  beforeLength: number;
  afterLength: number;
};

const TARGETS: Target[] = [
  { table: "conversation_events", idColumn: "id", column: "content", where: "source IN ('coordinator', 'system') AND type = 'message'" },
  { table: "memory_records", idColumn: "id", column: "content", where: "(type = 'run-summary' OR tags_json LIKE '%conversation-summary%') AND source IN ('system', 'coordinator')" },
  { table: "conversation_runtime_events", idColumn: "id", column: "summary", where: "kind LIKE 'run-%' OR kind LIKE '%handoff%' OR kind LIKE '%summary%'" }
];

const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");
const noBackup = args.has("--no-backup") || dryRun;
const explicitDb = process.argv.slice(2).find((arg) => arg.startsWith("--db="));
const explicitRunsDir = process.argv.slice(2).find((arg) => arg.startsWith("--runs-dir="));
const dbPath = path.resolve(explicitDb ? explicitDb.slice("--db=".length) : process.env.AGENT_HARNESS_DB_PATH || ".agent-harness/agent-harness.db");
const runsDir = path.resolve(explicitRunsDir ? explicitRunsDir.slice("--runs-dir=".length) : path.join(path.dirname(dbPath), "runs"));

if (!fs.existsSync(dbPath)) {
  throw new Error(`Database not found: ${dbPath}`);
}

void main();

async function main(): Promise<void> {
  if (!noBackup) {
    const backupPath = `${dbPath}.summary-artifact-backfill-${new Date().toISOString().replace(/[:.]/g, "-")}.bak`;
    const backupDb = new Database(dbPath, { readonly: true, fileMustExist: true });
    try {
      await backupDb.backup(backupPath);
    } finally {
      backupDb.close();
    }
    process.stdout.write(`Backup: ${backupPath}\n`);
  }

  const db = new Database(dbPath);
  const changes: DbChange[] = [];

  try {
    for (const target of TARGETS) {
      const rows = db.prepare(`SELECT ${target.idColumn} AS id, ${target.column} AS value FROM ${target.table} WHERE ${target.where}`).all() as Array<{ id: string; value: string }>;
      for (const row of rows) {
        const before = String(row.value || "");
        const after = removeGeneratedArtifactSectionsFromSummary(before);
        if (after === before) {
          continue;
        }
        changes.push({
          id: row.id,
          table: target.table,
          beforeLength: before.length,
          afterLength: after.length
        });
        if (!dryRun) {
          db.prepare(`UPDATE ${target.table} SET ${target.column} = ? WHERE ${target.idColumn} = ?`).run(after, row.id);
        }
      }
    }
  } finally {
    db.close();
  }

  const fileChanges = cleanRunSummaryFiles(runsDir, dryRun, noBackup);

  process.stdout.write(JSON.stringify({
    database: dbPath,
    runsDir: fs.existsSync(runsDir) ? runsDir : null,
    dryRun,
    changedRows: changes.length,
    changedFiles: fileChanges.length,
    byTable: changes.reduce<Record<string, number>>((accumulator, change) => {
      accumulator[change.table] = (accumulator[change.table] || 0) + 1;
      return accumulator;
    }, {}),
    sample: changes.slice(0, 10),
    fileSample: fileChanges.slice(0, 10)
  }, null, 2));
  process.stdout.write("\n");
}

function cleanRunSummaryFiles(runsRoot: string, isDryRun: boolean, skipBackup: boolean): FileChange[] {
  if (!fs.existsSync(runsRoot)) {
    return [];
  }
  const summaryPaths = findRunSummaryFiles(runsRoot);
  const changes: FileChange[] = [];
  const backupRoot = skipBackup
    ? ""
    : `${runsRoot}.summary-artifact-backfill-${new Date().toISOString().replace(/[:.]/g, "-")}.bak`;

  for (const summaryPath of summaryPaths) {
    const before = fs.readFileSync(summaryPath, "utf8");
    const after = removeGeneratedArtifactSectionsFromSummary(before);
    if (after === before) {
      continue;
    }
    changes.push({
      path: summaryPath,
      beforeLength: before.length,
      afterLength: after.length
    });
    if (isDryRun) {
      continue;
    }
    if (backupRoot) {
      const relativePath = path.relative(runsRoot, summaryPath);
      const backupPath = path.join(backupRoot, relativePath);
      fs.mkdirSync(path.dirname(backupPath), { recursive: true });
      fs.copyFileSync(summaryPath, backupPath);
    }
    fs.writeFileSync(summaryPath, after, "utf8");
  }
  if (backupRoot && changes.length) {
    process.stdout.write(`Run summary backup: ${backupRoot}\n`);
  }
  return changes;
}

function findRunSummaryFiles(root: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      continue;
    }
    const summaryPath = path.join(root, entry.name, "final", "summary.md");
    if (fs.existsSync(summaryPath) && fs.statSync(summaryPath).isFile()) {
      results.push(summaryPath);
    }
  }
  return results.sort();
}
