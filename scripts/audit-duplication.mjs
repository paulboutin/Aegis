#!/usr/bin/env node

import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const outputDir = process.env.AEGIS_DUPLICATION_AUDIT_DIR || "/tmp/aegis-jscpd";
const reportPath = path.join(outputDir, "jscpd-report.json");
const args = [
  "exec",
  "--yes",
  "jscpd@4.0.5",
  "--",
  "--min-lines",
  "30",
  "--min-tokens",
  "180",
  "--threshold",
  "100",
  "--reporters",
  "console,json",
  "--output",
  outputDir,
  "--ignore",
  "node_modules/**,dist/**,.git/**,.aegis/**,coverage/**",
  "src",
  "tests",
  ...process.argv.slice(2)
];

await fs.rm(reportPath, { force: true });

const child = spawn("npm", args, { stdio: "inherit" });

child.on("error", (error) => {
  console.error(error);
  process.exitCode = 1;
});

child.on("close", async (code) => {
  process.exitCode = code ?? 1;
  if (code === 0) {
    await printSummary(reportPath);
  }
});

async function printSummary(reportPath) {
  try {
    const report = JSON.parse(await fs.readFile(reportPath, "utf8"));
    const total = report.statistics?.total;
    if (!total) {
      return;
    }
    console.log("");
    console.log("Duplication audit summary:");
    console.log(`- clone groups: ${total.clones}`);
    console.log(`- duplicated lines: ${total.duplicatedLines}`);
    console.log(`- scanned lines: ${total.lines}`);
    console.log(`- duplicated percentage: ${total.percentage}%`);
    console.log(`- report: ${reportPath}`);
  } catch {
    // jscpd already prints the actionable error; this summary is best-effort.
  }
}
