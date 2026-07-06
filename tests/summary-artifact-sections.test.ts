import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import Database from "better-sqlite3";

import { removeGeneratedArtifactSectionsFromSummary } from "../src/shared/summary-artifact-sections";

test("removes generated artifact sections from summaries", () => {
  const cleaned = removeGeneratedArtifactSectionsFromSummary([
    "Done. I completed the run.",
    "",
    "## Outcome",
    "- Work completed.",
    "",
    "## Updated Files",
    "- src/api/shell-js.ts",
    "- tests/shell-ui-api.test.ts",
    "",
    "## Artifacts",
    "- coordinator/delegation-plan.json",
    "- repo-worktree/.git",
    "",
    "_Excerpt shown. Open the result file for the full output._",
    "",
    "Key artifacts:",
    "- work/applied-diff.patch",
    "- final/summary.md",
    "",
    "## Verification",
    "- npm run build"
  ].join("\n"));

  assert.match(cleaned, /Work completed/);
  assert.match(cleaned, /## Verification/);
  assert.doesNotMatch(cleaned, /Updated Files/);
  assert.doesNotMatch(cleaned, /src\/api\/shell-js\.ts/);
  assert.doesNotMatch(cleaned, /delegation-plan/);
  assert.doesNotMatch(cleaned, /Key artifacts/);
  assert.doesNotMatch(cleaned, /final\/summary\.md/);
});

test("removes plain debug artifact blocks without deleting normal prose", () => {
  const cleaned = removeGeneratedArtifactSectionsFromSummary([
    "Summary:",
    "This run produced artifacts only and did not request repo writes.",
    "",
    "Artifacts",
    "- manifest.json",
    "- workflow.json",
    "",
    "Debug artifacts:",
    "- final/summary.md"
  ].join("\n"));

  assert.equal(cleaned, "Summary:\nThis run produced artifacts only and did not request repo writes.");
});

test("removes generated changed-file sections from summaries", () => {
  const cleaned = removeGeneratedArtifactSectionsFromSummary([
    "Done. I completed the run.",
    "",
    "Updated files in the repo:",
    "- README.md",
    "- src/server.ts",
    "",
    "Summary:",
    "Updated the service copy."
  ].join("\n"));

  assert.equal(cleaned, "Done. I completed the run.\n\nSummary:\nUpdated the service copy.");
});

test("preserves generic files sections that are report content", () => {
  const input = [
    "Summary:",
    "The report describes output files.",
    "",
    "## Files",
    "- final/report.pdf is ready for review.",
    "- diagnostic files remain internal.",
    "",
    "## Artifacts",
    "- final/summary.md"
  ].join("\n");
  const cleaned = removeGeneratedArtifactSectionsFromSummary(input);

  assert.match(cleaned, /## Files/);
  assert.match(cleaned, /final\/report\.pdf is ready/);
  assert.doesNotMatch(cleaned, /final\/summary\.md/);
});

test("summary artifact backfill only rewrites direct run final summaries", async () => {
  const baseDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "agent-harness-summary-backfill-"));
  const dbPath = path.join(baseDir, "agent-harness.db");
  const runsDir = path.join(baseDir, "runs");
  const directSummary = path.join(runsDir, "run_direct", "final", "summary.md");
  const nestedSummary = path.join(runsDir, "run_direct", "repo-worktree", "docs", "final", "summary.md");
  await fs.promises.mkdir(path.dirname(directSummary), { recursive: true });
  await fs.promises.mkdir(path.dirname(nestedSummary), { recursive: true });
  await fs.promises.writeFile(directSummary, [
    "Summary:",
    "Completed.",
    "",
    "Updated files:",
    "- src/server.ts"
  ].join("\n"));
  await fs.promises.writeFile(nestedSummary, [
    "Project docs",
    "",
    "## Artifacts",
    "- keep-this-project-content.md"
  ].join("\n"));

  const db = new Database(dbPath);
  try {
    db.exec(`
      CREATE TABLE conversation_events (id TEXT PRIMARY KEY, content TEXT, source TEXT, type TEXT);
      CREATE TABLE memory_records (id TEXT PRIMARY KEY, content TEXT, type TEXT, tags_json TEXT, source TEXT);
      CREATE TABLE conversation_runtime_events (id TEXT PRIMARY KEY, summary TEXT, kind TEXT);
    `);
  } finally {
    db.close();
  }

  execFileSync(process.execPath, [
    "--import",
    "tsx",
    "scripts/backfill-summary-artifact-sections.ts",
    `--db=${dbPath}`,
    `--runs-dir=${runsDir}`,
    "--no-backup"
  ], {
    cwd: path.resolve(__dirname, ".."),
    stdio: "pipe"
  });

  assert.equal(await fs.promises.readFile(directSummary, "utf8"), "Summary:\nCompleted.");
  assert.match(await fs.promises.readFile(nestedSummary, "utf8"), /keep-this-project-content/);
});
