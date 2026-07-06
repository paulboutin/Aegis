#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { dirname } from "node:path";
import { createRequire } from "node:module";

const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const require = createRequire(import.meta.url);
const betterSqliteRoot = dirname(require.resolve("better-sqlite3/package.json"));

const result = spawnSync(npmCommand, ["rebuild", "better-sqlite3"], {
  cwd: dirname(dirname(betterSqliteRoot)),
  stdio: "inherit"
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
