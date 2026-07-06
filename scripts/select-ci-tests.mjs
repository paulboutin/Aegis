#!/usr/bin/env node
import { execFileSync, spawnSync } from "node:child_process";

const FULL_SUITE = "FULL";
const DEFAULT_BASE_REF = "origin/development";

const TESTS = {
  api: ["tests/api-body-limits.test.ts", "tests/api-browser-boundary.test.ts", "tests/control-plane-api.test.ts", "tests/dashboard-assets.test.ts", "tests/event-stream-cursor.test.ts", "tests/shell-ui-api.test.ts", "tests/workflow-assets.test.ts"],
  appleDeveloper: ["tests/apple-developer-connector.test.ts"],
  connectors: ["tests/connector-sdk.test.ts", "tests/oauth-connectors.test.ts", "tests/plaid-connectors.test.ts", "tests/apple-developer-connector.test.ts"],
  dashboard: ["tests/dashboard-assets.test.ts", "tests/workflow-assets.test.ts"],
  database: ["tests/schema-migrations.test.ts", "tests/transaction-boundaries.test.ts", "tests/job-claiming.test.ts"],
  docs: ["tests/docs-architecture.test.ts"],
  knowledge: ["tests/knowledge-store.test.ts"],
  models: ["tests/model-gateways.test.ts", "tests/model-provider-env.test.ts", "tests/provider-health-history.test.ts", "tests/provider-smoke-env.test.ts"],
  planner: [
    "tests/planner-api.test.ts",
    "tests/planner-contracts.test.ts",
    "tests/planner-database.test.ts",
    "tests/planner-gmail-source.test.ts",
    "tests/planner-google-calendar-source.test.ts",
    "tests/planner-retrieval-eval.test.ts",
    "tests/planner-service.test.ts",
    "tests/planner-slack-source.test.ts",
    "tests/planner-tasks-database.test.ts"
  ],
  reports: [
    "tests/report-approval-gates.test.ts",
    "tests/report-contracts.test.ts",
    "tests/email-draft-attachments.test.ts",
    "tests/report-email-intake.test.ts",
    "tests/report-orchestration.test.ts",
    "tests/reportops-measurement-router.test.ts",
    "tests/reportops-report-profiles.test.ts",
    "tests/reportops-signal-scan-pilot.test.ts",
    "tests/reportops-worker-client.test.ts"
  ],
  operations: ["tests/backup-restore-service.test.ts", "tests/notification-inbox-service.test.ts", "tests/secret-registry-service.test.ts"],
  runtimePolicy: [
    "tests/runtime-isolation-policy.test.ts",
    "tests/runtime-policy-service.test.ts"
  ],
  sandbox: ["tests/sandbox-runner.test.ts", "tests/source-intake.test.ts", "tests/source-provider-expansion.test.ts"],
  skills: ["tests/skill-registry.test.ts", "tests/task-prompting.test.ts"],
  tools: ["tests/primitive-tools.test.ts", "tests/runtime-isolation-policy.test.ts", "tests/runtime-policy-service.test.ts"],
  verifiers: ["tests/verifier-bounds.test.ts"],
  workflows: ["tests/agent-workflows.test.ts", "tests/coding-approval-verification.test.ts", "tests/primitive-tools.test.ts", "tests/run-lifecycle-service.test.ts", "tests/saved-workflows.test.ts", "tests/single-agent-candidate-files.test.ts", "tests/single-agent-coding.test.ts", "tests/task-session-service.test.ts", "tests/workflow-routing-guardrails.test.ts", "tests/workflow-registry.test.ts", "tests/workflow-test-runs.test.ts", "tests/workflow-builder-assist.test.ts", "tests/workflow-builder-node-settings.test.ts", "tests/workflow-assets.test.ts"]
};

const fullSuiteTriggers = [
  /^\.github\/workflows\/ci\.yml$/,
  /^\.github\/workflows\/development-targeted\.yml$/,
  /^\.github\/workflows\/main-promotion-gate\.yml$/,
  /^\.github\/workflows\/main-full\.yml$/,
  /^package-lock\.json$/,
  /^package\.json$/,
  /^scripts\/select-ci-tests\.mjs$/,
  /^scripts\/validate-main-promotion\.mjs$/,
  /^src\/orchestrator\//,
  /^src\/shared\//,
  /^src\/task-runtime\//,
  /^src\/policy\//,
  /^src\/db\//,
  /^tests\/workflow-test-runs\.test\.ts$/,
  /^tests\/saved-workflows\.test\.ts$/
];

const pathRules = [
  { pattern: /^docs\//, suites: ["docs"] },
  { pattern: /^README\.md$|^CONTRIBUTING\.md$|^SECURITY\.md$|^SUPPORT\.md$|^LICENSE/, suites: ["docs"] },
  { pattern: /^src\/api\//, suites: ["api"] },
  { pattern: /^src\/connectors\/apple-developer\.ts$/, suites: ["appleDeveloper"] },
  { pattern: /^src\/connectors\//, suites: ["connectors"] },
  { pattern: /^src\/tools\/runtime-isolation-policy\.ts$/, suites: ["runtimePolicy"] },
  { pattern: /^src\/tools\/(?!runtime-isolation-policy\.ts$)/, suites: ["tools", "connectors", "workflows"] },
  { pattern: /^src\/verifiers\//, suites: ["verifiers", "tools"] },
  { pattern: /^src\/sandbox-runner\//, suites: ["sandbox"] },
  { pattern: /^src\/source-intake\//, suites: ["sandbox"] },
  { pattern: /^src\/workflows\//, suites: ["workflows", "reports"] },
  { pattern: /^src\/report-automation\//, suites: ["reports", "workflows"] },
  { pattern: /^src\/knowledge\//, suites: ["knowledge"] },
  { pattern: /^src\/planner\//, suites: ["planner"] },
  { pattern: /^src\/model-runtime\//, suites: ["models"] },
  { pattern: /^src\/skills\//, suites: ["skills"] },
  { pattern: /^src\/dashboard\//, suites: ["dashboard", "workflows"] },
  { pattern: /^tests\/api-|^tests\/control-plane-api\.test\.ts$|^tests\/shell-ui-api\.test\.ts$/, suites: ["api"] },
  { pattern: /^tests\/apple-developer-connector\.test\.ts$/, suites: ["appleDeveloper"] },
  { pattern: /^tests\/connector-|^tests\/oauth-|^tests\/plaid-/, suites: ["connectors"] },
  { pattern: /^tests\/dashboard-|^tests\/workflow-assets\.test\.ts$/, suites: ["dashboard"] },
  { pattern: /^tests\/docs-architecture\.test\.ts$/, suites: ["docs"] },
  { pattern: /^tests\/main-promotion-gate\.test\.ts$/, suites: ["docs"] },
  { pattern: /^tests\/knowledge-/, suites: ["knowledge"] },
  { pattern: /^tests\/model-|^tests\/provider-/, suites: ["models"] },
  { pattern: /^tests\/planner-/, suites: ["planner"] },
  { pattern: /^tests\/report-|^tests\/reportops-/, suites: ["reports"] },
  { pattern: /^tests\/backup-restore-service\.test\.ts$|^tests\/notification-inbox-service\.test\.ts$|^tests\/secret-registry-service\.test\.ts$/, suites: ["operations"] },
  { pattern: /^tests\/sandbox-|^tests\/source-/, suites: ["sandbox"] },
  { pattern: /^tests\/skill-|^tests\/task-prompting\.test\.ts$/, suites: ["skills"] },
  { pattern: /^tests\/primitive-tools\.test\.ts$/, suites: ["tools", "workflows"] },
  { pattern: /^tests\/runtime-isolation-policy\.test\.ts$/, suites: ["runtimePolicy"] },
  { pattern: /^tests\/runtime-policy-service\.test\.ts$/, suites: ["runtimePolicy", "tools"] },
  { pattern: /^tests\/agent-workflows\.test\.ts$/, suites: ["workflows", "reports"] },
  { pattern: /^tests\/coding-approval-verification\.test\.ts$/, suites: ["workflows"] },
  { pattern: /^tests\/run-lifecycle-service\.test\.ts$/, suites: ["workflows"] },
  { pattern: /^tests\/single-agent-/, suites: ["workflows"] },
  { pattern: /^tests\/task-session-service\.test\.ts$/, suites: ["workflows"] },
  { pattern: /^tests\/workflow-routing-guardrails\.test\.ts$|^tests\/workflow-registry\.test\.ts$/, suites: ["workflows"] },
  { pattern: /^tests\/verifier-bounds\.test\.ts$/, suites: ["verifiers"] }
];

const args = new Set(process.argv.slice(2));
const json = args.has("--json");
const run = args.has("--run");
const baseRef = valueArg("--base") ?? process.env.GITHUB_BASE_SHA ?? process.env.GITHUB_EVENT_PULL_REQUEST_BASE_SHA ?? DEFAULT_BASE_REF;
const filesArg = valueArg("--files");

const changedFiles = filesArg
  ? filesArg.split(",").map((file) => file.trim()).filter(Boolean)
  : listChangedFiles(baseRef);
const selection = selectTests(changedFiles);

if (run) {
  process.stdout.write(`${JSON.stringify(selection, null, 2)}\n`);
  if (selection.full) {
    runCommand("npm", ["run", "test:full"]);
  } else {
    for (const testSpec of selection.tests) {
      runCommand("node", ["--import", "tsx", "--test", ...testArgs(testSpec)]);
    }
  }
} else if (json) {
  process.stdout.write(`${JSON.stringify(selection, null, 2)}\n`);
} else {
  process.stdout.write(`${selection.full ? FULL_SUITE : selection.tests.join("\n")}\n`);
}

function valueArg(name) {
  const prefix = `${name}=`;
  const match = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length) : undefined;
}

function listChangedFiles(baseRefValue) {
  try {
    const mergeBase = execFileSync("git", ["merge-base", baseRefValue, "HEAD"], { encoding: "utf8" }).trim();
    const output = execFileSync("git", ["diff", "--name-only", `${mergeBase}...HEAD`], { encoding: "utf8" });
    return output.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  } catch (error) {
    return [`<diff-error:${error instanceof Error ? error.message : String(error)}>`];
  }
}

function selectTests(files) {
  if (files.length === 0) {
    return { full: false, tests: TESTS.docs, changedFiles: files, reason: "no changed files; running docs sanity test" };
  }
  if (files.some((file) => file.startsWith("<diff-error:") || fullSuiteTriggers.some((pattern) => pattern.test(file)))) {
    return { full: true, tests: ["tests/**/*.ts"], changedFiles: files, reason: "shared CI/runtime path changed" };
  }

  const suites = new Set();
  for (const file of files) {
    const matches = pathRules.filter((rule) => rule.pattern.test(file));
    if (matches.length === 0) {
      return { full: true, tests: ["tests/**/*.ts"], changedFiles: files, reason: `no targeted rule for ${file}` };
    }
    for (const match of matches) {
      match.suites.forEach((suite) => suites.add(suite));
    }
  }

  const tests = Array.from(suites).flatMap((suite) => TESTS[suite] ?? []);
  return {
    full: false,
    tests: Array.from(new Set(tests)).sort(),
    changedFiles: files,
    reason: `matched suites: ${Array.from(suites).sort().join(", ")}`
  };
}

function testArgs(testSpec) {
  const match = /^(?<file>\S+)\s+--test-name-pattern\s+"(?<pattern>.*)"$/.exec(testSpec);
  if (match?.groups) {
    return ["--test-name-pattern", match.groups.pattern, match.groups.file];
  }
  return [testSpec];
}

function runCommand(command, commandArgs) {
  process.stdout.write(`\n$ ${command} ${commandArgs.map((arg) => JSON.stringify(arg)).join(" ")}\n`);
  const result = spawnSync(command, commandArgs, { stdio: "inherit", shell: false });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}
