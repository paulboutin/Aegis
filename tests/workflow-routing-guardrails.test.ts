import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { createHarnessService } from "../src/orchestrator";
import { createCodingEditGateway, createTestBaseDir } from "../test-helpers/coordinator-fixtures";

test("single-agent analysis rejects accidental write requests", async () => {
  const baseDir = await createTestBaseDir();
  await fs.writeFile(path.join(baseDir, "repo", "README.md"), "# Original\n", "utf8");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        assert.equal(request.promptKind, "single-agent-work");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-agent",
          text: JSON.stringify({
            summary: "README edit discussed but not applied.",
            responseMarkdown: "No repository edit was applied.",
            findings: [],
            nextActions: []
          })
        };
      }
    }
  });

  try {
    const created = await service.createRun({
      workflowTemplateId: "single-agent-analysis",
      goal: "Edit README.md and add the requested marker.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      },
      requestExternalWrite: false
    });

    assert.equal(created.run.status, "failed");
    assert.match(created.summary.lastFailure?.reason ?? "", /single-agent-verification-failed/);
    const verification = JSON.parse((await service.readArtifact(created.run.id, "evals/single-agent-verification.json")).content) as {
      findings: string[];
    };
    assert.ok(verification.findings.some((finding) => finding.includes("single-agent-analysis cannot satisfy write/edit requests")));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator honors explicit single-agent coding workflow for mixed analyze and edit requests", async () => {
  const baseDir = await createTestBaseDir();
  await fs.writeFile(path.join(baseDir, "repo", "README.md"), "# Original\n", "utf8");
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: createCodingEditGateway("# Explicit Coding Route\n")
  });

  try {
    const created = await service.createCoordinatorRun({
      request: "Analyze README.md, then edit README.md with the requested marker.",
      workflowTemplateId: "single-agent-coding",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "const fs=require('fs'); process.exit(fs.readFileSync('README.md','utf8').includes('Explicit Coding Route') ? 0 : 1);"]
      },
      requestExternalWrite: true
    });

    assert.equal(created.run.workflowTemplateId, "single-agent-coding");
    assert.equal(created.run.requestExternalWrite, true);
    assert.equal(created.run.status, "waiting_for_approval", JSON.stringify(created.summary.lastFailure));
    assert.ok(created.approvals.some((approval) => approval.actionType === "repo-write"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
