import assert from "node:assert/strict";
import test from "node:test";

import {
  boundedPlannerSourceNonnegativeInteger,
  boundedPlannerSourcePositiveInteger,
  fallbackPlannerSourcePositiveInteger
} from "../src/planner/sources/source-options";

test("planner source bounded positive integers preserve Gmail and Calendar clamp semantics", () => {
  assert.equal(boundedPlannerSourcePositiveInteger(undefined, 100, 500), 100);
  assert.equal(boundedPlannerSourcePositiveInteger(0, 100, 500), 1);
  assert.equal(boundedPlannerSourcePositiveInteger(-20, 100, 500), 1);
  assert.equal(boundedPlannerSourcePositiveInteger(12.9, 100, 500), 12);
  assert.equal(boundedPlannerSourcePositiveInteger(900, 100, 500), 500);
  assert.ok(Number.isNaN(boundedPlannerSourcePositiveInteger(Number.NaN, 100, 500)));
});

test("planner source bounded nonnegative integers preserve Calendar range semantics", () => {
  assert.equal(boundedPlannerSourceNonnegativeInteger(undefined, 7, 365), 7);
  assert.equal(boundedPlannerSourceNonnegativeInteger(-20, 7, 365), 0);
  assert.equal(boundedPlannerSourceNonnegativeInteger(0, 7, 365), 0);
  assert.equal(boundedPlannerSourceNonnegativeInteger(12.9, 7, 365), 12);
  assert.equal(boundedPlannerSourceNonnegativeInteger(900, 7, 365), 365);
  assert.ok(Number.isNaN(boundedPlannerSourceNonnegativeInteger(Number.NaN, 7, 365)));
});

test("planner source fallback positive integers preserve Slack option semantics", () => {
  assert.equal(fallbackPlannerSourcePositiveInteger(undefined, 250, 2500), 250);
  assert.equal(fallbackPlannerSourcePositiveInteger(0, 250, 2500), 250);
  assert.equal(fallbackPlannerSourcePositiveInteger(-20, 250, 2500), 250);
  assert.equal(fallbackPlannerSourcePositiveInteger(Number.NaN, 250, 2500), 250);
  assert.equal(fallbackPlannerSourcePositiveInteger(12.9, 250, 2500), 12);
  assert.equal(fallbackPlannerSourcePositiveInteger(9000, 250, 2500), 2500);
});
