import assert from "node:assert/strict";
import test from "node:test";

import { validateMainPromotion } from "../scripts/validate-main-promotion.mjs";

function ancestors(...pairs: string[]) {
  const allowed = new Set(pairs);
  return (ancestor: string, descendant: string) => allowed.has(`${ancestor}->${descendant}`);
}

function mergeBases(...entries: string[]) {
  const basesByPair = new Map<string, string[]>();
  for (const entry of entries) {
    const [pair, bases] = entry.split(":");
    basesByPair.set(pair, bases ? bases.split(",").filter(Boolean) : []);
  }
  return (refA: string, refB: string) => basesByPair.get(`${refA}->${refB}`) ?? [];
}

test("main promotion gate permits release branches containing development and main", () => {
  const result = validateMainPromotion({
    baseRef: "main",
    headRef: "release/2026-07-06",
    headSha: "abc123",
    isAncestor: ancestors("origin/development->abc123", "origin/main->abc123")
  });

  assert.equal(result.ok, true);
  assert.equal(result.mode, "release");
});

test("main promotion gate rejects direct development to main PRs", () => {
  const result = validateMainPromotion({
    baseRef: "main",
    headRef: "development",
    headSha: "abc123",
    isAncestor: ancestors("origin/development->abc123", "origin/main->abc123")
  });

  assert.equal(result.ok, false);
  assert.match(result.reason, /release\/\*/);
});

test("main promotion gate rejects release branches without development ancestry", () => {
  const result = validateMainPromotion({
    baseRef: "main",
    headRef: "release/2026-07-06",
    headSha: "abc123",
    isAncestor: ancestors("origin/main->abc123")
  });

  assert.equal(result.ok, false);
  assert.match(result.reason, /origin\/development/);
});

test("main promotion gate rejects release branches without main ancestry", () => {
  const result = validateMainPromotion({
    baseRef: "main",
    headRef: "release/2026-07-06",
    headSha: "abc123",
    isAncestor: ancestors("origin/development->abc123")
  });

  assert.equal(result.ok, false);
  assert.match(result.reason, /origin\/main/);
});

test("main promotion gate permits labeled hotfix branches based on main", () => {
  const result = validateMainPromotion({
    baseRef: "main",
    headRef: "hotfix/provider-timeout",
    labels: ["patch"],
    headSha: "abc123",
    isAncestor: ancestors("origin/main->abc123", "main-base->origin/main"),
    mergeBases: mergeBases("origin/development->abc123:main-base")
  });

  assert.equal(result.ok, true);
  assert.equal(result.mode, "patch");
});

test("main promotion gate rejects unlabeled hotfix branches", () => {
  const result = validateMainPromotion({
    baseRef: "main",
    headRef: "hotfix/provider-timeout",
    headSha: "abc123",
    isAncestor: ancestors("origin/main->abc123")
  });

  assert.equal(result.ok, false);
  assert.match(result.reason, /patch or hotfix label/);
});

test("main promotion gate rejects arbitrary feature branches targeting main", () => {
  const result = validateMainPromotion({
    baseRef: "main",
    headRef: "codex/promote-docs-clean-main",
    labels: ["patch"],
    headSha: "abc123",
    isAncestor: ancestors("origin/main->abc123")
  });

  assert.equal(result.ok, false);
  assert.match(result.reason, /release\/\*/);
});

test("main promotion gate rejects hotfix branches carrying unreleased development", () => {
  const result = validateMainPromotion({
    baseRef: "main",
    headRef: "hotfix/provider-timeout",
    headSha: "abc123",
    labels: ["patch"],
    isAncestor: ancestors("origin/main->abc123"),
    mergeBases: mergeBases("origin/development->abc123:origin/development")
  });

  assert.equal(result.ok, false);
  assert.match(result.reason, /unreleased origin\/development history/);
});

test("main promotion gate permits hotfix branches when development is already released", () => {
  const result = validateMainPromotion({
    baseRef: "main",
    headRef: "hotfix/provider-timeout",
    headSha: "abc123",
    labels: ["hotfix"],
    isAncestor: ancestors("origin/main->abc123", "origin/development->origin/main"),
    mergeBases: mergeBases("origin/development->abc123:origin/development")
  });

  assert.equal(result.ok, true);
  assert.equal(result.mode, "patch");
});

test("main promotion gate rejects hotfix branches carrying stale unreleased development", () => {
  const result = validateMainPromotion({
    baseRef: "main",
    headRef: "patch/provider-timeout",
    headSha: "abc123",
    labels: ["patch"],
    isAncestor: ancestors("origin/main->abc123"),
    mergeBases: mergeBases("origin/development->abc123:stale-development-commit")
  });

  assert.equal(result.ok, false);
  assert.match(result.reason, /unreleased origin\/development history/);
});

test("main promotion gate ignores non-main PRs", () => {
  const result = validateMainPromotion({
    baseRef: "development",
    headRef: "codex/main-promotion-gate",
    isAncestor: () => false
  });

  assert.equal(result.ok, true);
  assert.equal(result.mode, "none");
});
