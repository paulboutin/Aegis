#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";

const args = process.argv.slice(2);
const source = path.resolve(readFlag("--source") ?? process.env.AGENT_HARNESS_DATA_DIR ?? process.cwd());
const target = readFlag("--target");
const manifest = readFlag("--manifest");
const force = args.includes("--force");
const excludeSecrets = args.includes("--exclude-secrets");

if (!target) {
  usage("Missing --target.");
}

const targetDir = path.resolve(target);
if (source === targetDir) {
  usage("Source and target must be different directories.");
}

await ensureTarget(targetDir, force);

const items = [
  { name: ".agent-harness", required: true },
  { name: "control-plane.env", required: false }
];

if (!excludeSecrets) {
  items.push({ name: ".agent-harness-secrets", required: false });
}

const copied = [];
const skipped = [];

for (const item of items) {
  const from = path.join(source, item.name);
  const to = path.join(targetDir, item.name);
  if (await exists(from)) {
    await fs.cp(from, to, { recursive: true, force: true, errorOnExist: false });
    copied.push(item.name);
  } else if (item.required) {
    throw new Error(`Required state path is missing: ${from}`);
  } else {
    skipped.push(item.name);
  }
}

if (manifest) {
  const manifestPath = path.resolve(manifest);
  await fs.copyFile(manifestPath, path.join(targetDir, "backup-manifest.json"));
  copied.push("backup-manifest.json");
}

const report = {
  source,
  target: targetDir,
  copied,
  skipped,
  secretsIncluded: !excludeSecrets && copied.includes(".agent-harness-secrets"),
  generatedAt: new Date().toISOString(),
  nextSteps: [
    "Set AGENT_HARNESS_DATA_DIR to the target directory on the destination machine.",
    "Run `npm run cli -- verify-restore <target> --manifest <target>/backup-manifest.json` when a manifest is available.",
    "Start the control plane and check /health, /control-plane/status, and /providers/health before queueing work."
  ]
};

await fs.writeFile(path.join(targetDir, "migration-copy-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);

function readFlag(flag) {
  const index = args.indexOf(flag);
  if (index === -1) {
    return undefined;
  }
  return args[index + 1];
}

async function ensureTarget(dir, allowExisting) {
  await fs.mkdir(dir, { recursive: true });
  const entries = await fs.readdir(dir);
  if (entries.length > 0 && !allowExisting) {
    usage(`Target directory is not empty: ${dir}. Pass --force to merge into it.`);
  }
}

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

function usage(message) {
  if (message) {
    process.stderr.write(`${message}\n\n`);
  }
  process.stderr.write(`Usage:
  node scripts/copy-control-plane-state.mjs --target <dir> [--source <dir>] [--manifest backup-manifest.json] [--exclude-secrets] [--force]

Copies local control-plane state paths, not the application source tree:
  .agent-harness/
  .agent-harness-secrets/ unless --exclude-secrets is set
  control-plane.env when present
  backup-manifest.json when --manifest is provided
`);
  process.exit(1);
}
