import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { createHarnessService } from "../src/orchestrator";
import { backupManifestSchema, restoreVerificationReportSchema } from "../src/shared/contracts";
import { createTestBaseDir } from "../test-helpers/coordinator-fixtures";

test("backup manifest inventories database state and run artifacts for migration", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);

  try {
    const created = await service.createRun({
      workflowTemplateId: "provider-smoke",
      goal: "Create backup manifest fixture.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });
    service.createConversationSession({ title: "Backup manifest conversation" });
    service.createMemoryRecord({
      type: "project",
      scope: "project",
      content: "Backup manifests should preserve migration context."
    });
    await service.setSecret({
      name: "OpenAI fixture",
      kind: "provider-api-key",
      provider: "openai",
      value: "sk-test-backup-secret-value"
    });

    const manifest = await service.createBackupManifest();
    backupManifestSchema.parse(manifest);
    assert.equal(manifest.version, "1.0");
    assert.equal(manifest.dataDir, baseDir);
    assert.equal(manifest.database.exists, true);
    assert.ok(manifest.database.sizeBytes > 0);
    assert.match(manifest.database.sha256 ?? "", /^[a-f0-9]{64}$/);
    assert.equal(manifest.counts.activeRuns, 1);
    assert.ok(manifest.counts.conversations >= 1);
    assert.equal(manifest.counts.agentProfileChanges, 0);
    assert.ok(manifest.counts.memoryRecords >= 1);
    assert.equal(manifest.counts.memoryCandidates, 0);
    assert.equal(manifest.counts.memoryReviews, 0);
    assert.ok(manifest.counts.agentProfiles > 0);
    assert.equal(manifest.counts.secretRecords, 1);
    assert.equal(manifest.paths.secretsDir, path.join(baseDir, ".agent-harness-secrets"));
    assert.equal(JSON.stringify(manifest).includes("sk-test-backup-secret-value"), false);
    const runManifest = manifest.runs.find((run) => run.id === created.run.id);
    assert.ok(runManifest);
    assert.ok(runManifest.artifactCount > 0);
    assert.ok(runManifest.artifactHashes.some((artifact) => artifact.path === "provider-smoke/result.json" && artifact.sha256.length === 64));
    assert.match(runManifest.auditPackagePath, new RegExp(created.run.id));
    assert.ok(manifest.restoreNotes.some((note) => note.includes("AGENT_HARNESS_DATA_DIR")));
    assert.ok(manifest.restoreNotes.some((note) => note.includes("write-only")));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("restore verification checks a restored data directory against a backup manifest", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);

  try {
    const created = await service.createRun({
      workflowTemplateId: "provider-smoke",
      goal: "Create restore verification fixture.",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });
    await service.setSecret({
      name: "Restore secret metadata",
      kind: "provider-api-key",
      provider: "openai",
      value: "sk-test-restore-secret"
    });

    const manifest = await service.createBackupManifest();
    const manifestPath = path.join(baseDir, "backup-manifest.json");
    await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

    const report = await service.verifyRestore({
      dataDir: baseDir,
      manifestPath
    });
    restoreVerificationReportSchema.parse(report);
    assert.ok(["passed", "warning"].includes(report.status));
    assert.equal(report.counts.activeRuns, manifest.counts.activeRuns);
    assert.equal(report.counts.agentProfileChanges, manifest.counts.agentProfileChanges);
    assert.equal(report.counts.memoryCandidates, manifest.counts.memoryCandidates);
    assert.equal(report.counts.memoryReviews, manifest.counts.memoryReviews);
    assert.equal(report.counts.secretRecords, manifest.counts.secretRecords);
    assert.ok(report.checks.some((check) => check.name === "manifest-valid" && check.status === "passed"));
    assert.ok(report.checks.some((check) => check.name === "database-readable" && check.status === "passed"));
    assert.ok(report.checks.some((check) => check.name === "manifest-database-hash" && check.status === "passed"));
    assert.ok(report.checks.some((check) => check.name === "manifest-counts" && check.status === "passed"));
    assert.ok(report.checks.some((check) => check.name === "manifest-artifact-hashes" && check.status === "passed"));
    assert.ok(report.checks.some((check) => check.name === "manifest-secret-count" && check.status === "passed"));

    const dbWalStatBefore = await fs.stat(path.join(baseDir, ".agent-harness", "agent-harness.db-wal")).catch(() => undefined);
    await service.verifyRestore({
      dataDir: baseDir,
      manifestPath
    });
    const dbWalStatAfter = await fs.stat(path.join(baseDir, ".agent-harness", "agent-harness.db-wal")).catch(() => undefined);
    assert.equal(dbWalStatAfter?.mtimeMs, dbWalStatBefore?.mtimeMs);

    await fs.rm(path.join(baseDir, ".agent-harness-secrets"), { recursive: true, force: true });
    const warningReport = await service.verifyRestore({
      dataDir: baseDir,
      manifestPath
    });
    restoreVerificationReportSchema.parse(warningReport);
    assert.equal(warningReport.status, "warning");
    assert.ok(warningReport.warnings.some((warning) => warning.includes("Secret records")));

    const artifactToTamper = manifest.runs.find((run) => run.id === created.run.id)?.artifactHashes[0];
    assert.ok(artifactToTamper);
    await fs.writeFile(path.join(baseDir, ".agent-harness", "runs", created.run.id, artifactToTamper.path), "tampered", "utf8");
    const tamperedReport = await service.verifyRestore({
      dataDir: baseDir,
      manifestPath
    });
    restoreVerificationReportSchema.parse(tamperedReport);
    assert.equal(tamperedReport.status, "failed");
    assert.ok(tamperedReport.checks.some((check) => check.name === "manifest-artifact-hashes" && check.status === "failed"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
