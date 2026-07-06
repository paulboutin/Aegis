#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

function fileType(pathname) {
  if (process.platform !== "darwin") {
    return "";
  }
  try {
    return execFileSync("file", [pathname], { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
}

try {
  const bindingPath = require.resolve("better-sqlite3/build/Release/better_sqlite3.node");
  const Database = require("better-sqlite3");
  const db = new Database(":memory:");
  const sqliteVersion = db.prepare("SELECT sqlite_version() AS version").get().version;
  db.close();

  console.log(
    JSON.stringify(
      {
        ok: true,
        node: process.version,
        platform: process.platform,
        arch: process.arch,
        nodeModuleVersion: process.versions.modules,
        betterSqlite3: require("better-sqlite3/package.json").version,
        sqlite: sqliteVersion,
        binding: bindingPath,
        binary: fileType(bindingPath)
      },
      null,
      2
    )
  );
} catch (error) {
  console.error(
    JSON.stringify(
      {
        ok: false,
        node: process.version,
        platform: process.platform,
        arch: process.arch,
        nodeModuleVersion: process.versions.modules,
        message: error instanceof Error ? error.message : String(error)
      },
      null,
      2
    )
  );
  console.error("Run `npm run rebuild:native` with the same Node/npm that will start Aegis.");
  process.exit(1);
}
