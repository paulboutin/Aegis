import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { workflowTemplateSchema } from "../src/shared/contracts";
import { WorkflowRegistry } from "../src/workflows";
import { createTestBaseDir } from "../test-helpers/coordinator-fixtures";

test("workflow schema validation rejects malformed workflow definitions", async () => {
  const baseDir = await createTestBaseDir();
  const invalidWorkflow = {
    id: "broken-workflow",
    version: "1.0.0",
    stages: ["intake"]
  };

  await fs.writeFile(
    path.join(baseDir, "workflows", "broken-workflow.workflow.json"),
    `${JSON.stringify(invalidWorkflow, null, 2)}\n`,
    "utf8"
  );

  await assert.rejects(async () => {
    const registry = new WorkflowRegistry(path.join(baseDir, "workflows"));
    await registry.get("broken-workflow");
  });

  assert.throws(() => {
    workflowTemplateSchema.parse(invalidWorkflow);
  });

  await fs.rm(baseDir, { recursive: true, force: true });
});
