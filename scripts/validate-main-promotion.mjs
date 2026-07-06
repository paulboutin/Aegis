#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const DEFAULT_MAIN_REF = "origin/main";
const DEFAULT_DEVELOPMENT_REF = "origin/development";

export function validateMainPromotion({
  baseRef,
  headRef,
  headSha,
  labels = [],
  mainRef = DEFAULT_MAIN_REF,
  developmentRef = DEFAULT_DEVELOPMENT_REF,
  isAncestor = gitIsAncestor,
  mergeBases = gitMergeBases
}) {
  const normalizedBase = String(baseRef ?? "").trim();
  const normalizedHead = String(headRef ?? "").trim();
  const targetRef = String(headSha ?? "").trim() || "HEAD";
  const normalizedLabels = labels.map((label) => String(label).trim().toLowerCase()).filter(Boolean);

  if (normalizedBase !== "main") {
    return pass("not a main-targeting pull request", "none");
  }

  if (!normalizedHead) {
    return fail("main-targeting pull requests must expose a source branch name");
  }

  if (normalizedHead === "development") {
    return fail("do not open development directly against main; create a release/* branch from development");
  }

  if (normalizedHead.startsWith("release/")) {
    return validateReleaseBranch(normalizedHead, targetRef, mainRef, developmentRef, isAncestor);
  }

  if (normalizedHead.startsWith("hotfix/") || normalizedHead.startsWith("patch/")) {
    return validatePatchBranch(normalizedHead, normalizedLabels, targetRef, mainRef, developmentRef, isAncestor, mergeBases);
  }

  return fail("main-targeting pull requests must come from release/*, hotfix/*, or patch/* branches");
}

function validateReleaseBranch(headRef, targetRef, mainRef, developmentRef, isAncestor) {
  const errors = [];

  if (!isAncestor(developmentRef, targetRef)) {
    errors.push(`release branch ${headRef} must contain the current ${developmentRef} tip`);
  }

  if (!isAncestor(mainRef, targetRef)) {
    errors.push(`release branch ${headRef} must contain the current ${mainRef} tip to record promotion ancestry`);
  }

  return errors.length > 0 ? fail(errors.join("; ")) : pass("release branch contains main and development ancestry", "release");
}

function validatePatchBranch(headRef, labels, targetRef, mainRef, developmentRef, isAncestor, mergeBases) {
  const hasPatchLabel = labels.includes("patch") || labels.includes("hotfix");
  const errors = [];

  if (!hasPatchLabel) {
    errors.push(`${headRef} requires a patch or hotfix label`);
  }

  const isBasedOnMain = isAncestor(mainRef, targetRef);
  if (!isBasedOnMain) {
    errors.push(`${headRef} must be based on the current ${mainRef} tip`);
  }

  if (hasPatchLabel && isBasedOnMain) {
    const unreleasedDevelopmentBases = mergeBases(developmentRef, targetRef).filter((base) => !isAncestor(base, mainRef));
    if (unreleasedDevelopmentBases.length > 0) {
      errors.push(`${headRef} must not include unreleased ${developmentRef} history; use a release/* promotion instead`);
    }
  }

  return errors.length > 0 ? fail(errors.join("; ")) : pass("patch branch is explicitly labeled and based on main", "patch");
}

function pass(reason, mode) {
  return { ok: true, mode, reason };
}

function fail(reason) {
  return { ok: false, mode: "blocked", reason };
}

function gitIsAncestor(ancestor, descendant) {
  try {
    execFileSync("git", ["merge-base", "--is-ancestor", ancestor, descendant], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function gitMergeBases(refA, refB) {
  try {
    const output = execFileSync("git", ["merge-base", "--all", refA, refB], { encoding: "utf8" });
    return output
      .split(/\r?\n/u)
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function readEvent(path) {
  if (!path) {
    return {};
  }
  return JSON.parse(fs.readFileSync(path, "utf8"));
}

function labelsFromEvent(event) {
  return event?.pull_request?.labels?.map((label) => label?.name).filter(Boolean) ?? [];
}

export function promotionInputFromEnv(env = process.env) {
  const event = readEvent(env.GITHUB_EVENT_PATH);
  return {
    baseRef: env.GITHUB_BASE_REF || event?.pull_request?.base?.ref,
    headRef: env.GITHUB_HEAD_REF || event?.pull_request?.head?.ref,
    headSha: env.PROMOTION_HEAD_SHA || event?.pull_request?.head?.sha || env.GITHUB_SHA,
    labels: labelsFromEvent(event)
  };
}

function main() {
  const input = promotionInputFromEnv();
  const result = validateMainPromotion(input);

  console.log(`main promotion gate: ${result.ok ? "passed" : "failed"}`);
  console.log(`mode: ${result.mode}`);
  console.log(`reason: ${result.reason}`);

  if (!result.ok) {
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
