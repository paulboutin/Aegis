import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import { HarnessDatabase } from "../db/database";
import { backupManifestSchema } from "../shared/contracts";
import { createHarnessPaths } from "../shared/fs";
import { nowIso } from "../shared/time";
import type {
  BackupManifest,
  HarnessPaths,
  RestoreVerificationReport,
  RunRecord
} from "../shared/types";

interface RunArtifactIndex {
  artifacts: Array<{
    path: string;
    sizeBytes: number;
    sha256: string;
  }>;
}

interface BackupServiceDependencies {
  database: HarnessDatabase;
  paths: HarnessPaths;
  listRuns: () => RunRecord[];
  listHistory: () => RunRecord[];
  getArtifactIndex: (runId: string) => Promise<RunArtifactIndex>;
}

export class BackupService {
  public constructor(private readonly dependencies: BackupServiceDependencies) {}

  public async createBackupManifest(): Promise<BackupManifest> {
    const activeRuns = this.dependencies.listRuns();
    const archivedRuns = this.dependencies.listHistory();
    const allRuns = [...activeRuns, ...archivedRuns];
    const dbStat = await statIfExists(this.dependencies.paths.dbPath);
    const databaseHash = dbStat ? await sha256File(this.dependencies.paths.dbPath) : undefined;
    const runManifests = await Promise.all(
      allRuns.map(async (run) => {
        const artifactIndex = await this.dependencies.getArtifactIndex(run.id);
        const artifactHashes = artifactIndex.artifacts.map((artifact) => ({
          path: artifact.path,
          sizeBytes: artifact.sizeBytes,
          sha256: artifact.sha256
        }));

        return {
          id: run.id,
          status: run.status,
          workflowTemplateId: run.workflowTemplateId,
          artifactCount: artifactHashes.length,
          artifactBytes: artifactHashes.reduce((total, artifact) => total + artifact.sizeBytes, 0),
          artifactHashes,
          auditPackagePath: `/runs/${run.id}/audit`
        };
      })
    );
    const warnings: string[] = [];
    if (await pathExists(`${this.dependencies.paths.dbPath}-wal`)) {
      warnings.push("SQLite WAL file exists; stop the service or checkpoint the database before filesystem-level backup.");
    }
    if (runManifests.some((run) => run.artifactCount === 0)) {
      warnings.push("One or more runs have no artifacts; verify whether they were just queued or intentionally cleaned.");
    }

    return {
      version: "1.0",
      generatedAt: nowIso(),
      dataDir: path.dirname(this.dependencies.paths.rootDir),
      paths: {
        rootDir: this.dependencies.paths.rootDir,
        dbPath: this.dependencies.paths.dbPath,
        runsDir: this.dependencies.paths.runsDir,
        workflowDir: this.dependencies.paths.workflowDir,
        skillDir: this.dependencies.paths.skillDir,
        secretsDir: this.dependencies.paths.secretsDir
      },
      database: {
        exists: dbStat != null,
        sizeBytes: dbStat?.size ?? 0,
        sha256: databaseHash,
        walExists: await pathExists(`${this.dependencies.paths.dbPath}-wal`),
        shmExists: await pathExists(`${this.dependencies.paths.dbPath}-shm`)
      },
      counts: {
        activeRuns: activeRuns.length,
        archivedRuns: archivedRuns.length,
        automations: this.dependencies.database.listAutomationDefinitions().length,
        conversations: this.dependencies.database.listConversationSessions().length,
        agentProfileChanges: this.dependencies.database.listAgentProfileChangeRequests().length,
        memoryRecords: this.dependencies.database.listMemoryRecords().length,
        memoryCandidates: this.dependencies.database.listMemoryCandidates().length,
        memoryReviews: this.dependencies.database.listMemoryReviewReports().length,
        audioSessions: this.dependencies.database.listAudioSessions().length,
        agentProfiles: this.dependencies.database.listAgentProfiles().length,
        secretRecords: this.dependencies.database.listSecretRecords().length
      },
      runs: runManifests.sort((left, right) => left.id.localeCompare(right.id)),
      restoreNotes: [
        "Stop the control-plane service before copying the data directory for a filesystem-level backup.",
        "Copy the full data directory, including .agent-harness/agent-harness.db, WAL/SHM files when present, runs, logs, local env files, and .agent-harness-secrets when credential material should be preserved.",
        "Restore into a clean AGENT_HARNESS_DATA_DIR, then run /health and /control-plane/status before queueing new work.",
        "Provider API keys and external CLI credentials are write-only through API and CLI responses; restore missing material through the secrets path instead of embedding raw values into exported run artifacts."
      ],
      warnings
    };
  }

  public async verifyRestore(input: { dataDir?: string; manifestPath?: string } = {}): Promise<RestoreVerificationReport> {
    const dataDir = path.resolve(input.dataDir ?? path.dirname(this.dependencies.paths.rootDir));
    const paths = createHarnessPaths(dataDir);
    const checks: RestoreVerificationReport["checks"] = [];
    const warnings: string[] = [];
    let counts: RestoreVerificationReport["counts"] = {
      activeRuns: 0,
      archivedRuns: 0,
      automations: 0,
      conversations: 0,
      agentProfileChanges: 0,
      memoryRecords: 0,
      memoryCandidates: 0,
      memoryReviews: 0,
      audioSessions: 0,
      agentProfiles: 0,
      secretRecords: 0
    };
    let manifest: BackupManifest | undefined;

    if (input.manifestPath) {
      try {
        const parsedManifest = JSON.parse(await fs.readFile(path.resolve(input.manifestPath), "utf8")) as unknown;
        checks.push({
          name: "manifest-readable",
          status: "passed",
          detail: `Loaded manifest ${path.resolve(input.manifestPath)}.`
        });
        manifest = backupManifestSchema.parse(parsedManifest) as BackupManifest;
        checks.push({
          name: "manifest-valid",
          status: "passed",
          detail: "Manifest matches the backup manifest schema."
        });
      } catch (error) {
        checks.push({
          name: checks.some((check) => check.name === "manifest-readable" && check.status === "passed") ? "manifest-valid" : "manifest-readable",
          status: "failed",
          detail: error instanceof Error ? error.message : String(error)
        });
      }
    }

    checks.push(await restorePathCheck("root-dir", paths.rootDir, "directory"));
    checks.push(await restorePathCheck("runs-dir", paths.runsDir, "directory"));
    checks.push(await restorePathCheck("database", paths.dbPath, "file"));

    if (await pathExists(paths.dbPath)) {
      let database: HarnessDatabase | undefined;
      try {
        database = new HarnessDatabase(paths.dbPath, { readonly: true });
        counts = {
          activeRuns: database.listRuns().length,
          archivedRuns: database.listHistory().length,
          automations: database.listAutomationDefinitions().length,
          conversations: database.listConversationSessions().length,
          agentProfileChanges: database.listAgentProfileChangeRequests().length,
          memoryRecords: database.listMemoryRecords().length,
          memoryCandidates: database.listMemoryCandidates().length,
          memoryReviews: database.listMemoryReviewReports().length,
          audioSessions: database.listAudioSessions().length,
          agentProfiles: database.listAgentProfiles().length,
          secretRecords: database.listSecretRecords().length
        };
        checks.push({
          name: "database-readable",
          status: "passed",
          detail: "SQLite database opened and core tables were readable."
        });
      } catch (error) {
        checks.push({
          name: "database-readable",
          status: "failed",
          detail: error instanceof Error ? error.message : String(error)
        });
      } finally {
        database?.close();
      }
    }

    if (counts.secretRecords > 0) {
      const secretsExists = await pathExists(paths.secretsDir);
      checks.push({
        name: "secrets-dir",
        status: secretsExists ? "passed" : "warning",
        detail: secretsExists
          ? "Secret metadata exists and the local secrets directory is present."
          : "Secret metadata exists but the local secrets directory is missing; restore credential material before provider execution."
      });
      if (!secretsExists) {
        warnings.push("Secret records were restored without local secret material.");
      }
    }

    if (manifest) {
      if (manifest.database.sha256 && await pathExists(paths.dbPath)) {
        const restoredDatabaseHash = await sha256File(paths.dbPath);
        const matches = restoredDatabaseHash === manifest.database.sha256;
        const status = matches ? "passed" : manifest.database.walExists || manifest.database.shmExists ? "warning" : "failed";
        checks.push({
          name: "manifest-database-hash",
          status,
          detail: matches
            ? "Restored database hash matches the manifest."
            : `Restored database hash ${restoredDatabaseHash} differs from manifest hash ${manifest.database.sha256}.`
        });
      }
      const expectedRuns = manifest.counts.activeRuns + manifest.counts.archivedRuns;
      const restoredRuns = counts.activeRuns + counts.archivedRuns;
      checks.push({
        name: "manifest-run-count",
        status: expectedRuns === restoredRuns ? "passed" : "warning",
        detail: `Manifest has ${expectedRuns} run(s); restored data directory has ${restoredRuns}.`
      });
      const countMismatches = compareManifestCounts(manifest.counts, counts);
      checks.push({
        name: "manifest-counts",
        status: countMismatches.length === 0 ? "passed" : "warning",
        detail: countMismatches.length === 0
          ? "All exported manifest count buckets match the restored database."
          : `Count mismatch: ${countMismatches.join("; ")}.`
      });
      checks.push({
        name: "manifest-secret-count",
        status: manifest.counts.secretRecords === counts.secretRecords ? "passed" : "warning",
        detail: `Manifest has ${manifest.counts.secretRecords} secret record(s); restored data directory has ${counts.secretRecords}.`
      });
      checks.push(await verifyManifestArtifacts(paths.runsDir, manifest));
      if (manifest.dataDir !== dataDir) {
        warnings.push("Manifest dataDir differs from the verified data directory; this is expected after migration but should be reviewed.");
      }
    }

    if (await pathExists(`${paths.dbPath}-wal`)) {
      warnings.push("SQLite WAL file is present; ensure it was copied intentionally with the restored database.");
    }

    const status = checks.some((check) => check.status === "failed")
      ? "failed"
      : checks.some((check) => check.status === "warning") || warnings.length > 0
        ? "warning"
        : "passed";

    return {
      version: "1.0",
      generatedAt: nowIso(),
      dataDir,
      status,
      manifestPath: input.manifestPath ? path.resolve(input.manifestPath) : undefined,
      checks,
      counts,
      warnings
    };
  }
}

async function statIfExists(filePath: string): Promise<{ size: number } | undefined> {
  try {
    const stat = await fs.stat(filePath);
    return {
      size: stat.size
    };
  } catch {
    return undefined;
  }
}

function compareManifestCounts(
  expected: BackupManifest["counts"],
  restored: RestoreVerificationReport["counts"]
): string[] {
  return (Object.keys(expected) as Array<keyof BackupManifest["counts"]>).flatMap((key) => {
    const restoredValue = restored[key];
    return expected[key] === restoredValue ? [] : [`${key} expected ${expected[key]} restored ${restoredValue}`];
  });
}

async function verifyManifestArtifacts(
  runsDir: string,
  manifest: BackupManifest
): Promise<RestoreVerificationReport["checks"][number]> {
  const failures: string[] = [];
  let checked = 0;

  for (const run of manifest.runs) {
    const runDir = path.resolve(runsDir, run.id);
    if (!(await pathExists(runDir))) {
      failures.push(`${run.id}: run directory missing`);
      continue;
    }

    for (const artifact of run.artifactHashes) {
      checked += 1;
      const artifactPath = path.resolve(runDir, artifact.path);
      if (!artifactPath.startsWith(`${runDir}${path.sep}`)) {
        failures.push(`${run.id}/${artifact.path}: artifact path escapes run directory`);
        continue;
      }

      const stat = await statIfExists(artifactPath);
      if (!stat) {
        failures.push(`${run.id}/${artifact.path}: missing`);
        continue;
      }
      if (stat.size !== artifact.sizeBytes) {
        failures.push(`${run.id}/${artifact.path}: size ${stat.size} differs from manifest ${artifact.sizeBytes}`);
        continue;
      }

      const sha256 = await sha256File(artifactPath);
      if (sha256 !== artifact.sha256) {
        failures.push(`${run.id}/${artifact.path}: hash mismatch`);
      }
    }
  }

  return {
    name: "manifest-artifact-hashes",
    status: failures.length === 0 ? "passed" : "failed",
    detail: failures.length === 0
      ? `Verified ${checked} artifact hash(es) from the manifest.`
      : `Verified ${checked} artifact hash(es); ${failures.length} failure(s): ${failures.slice(0, 5).join("; ")}.`
  };
}

async function restorePathCheck(
  name: string,
  targetPath: string,
  expected: "file" | "directory"
): Promise<RestoreVerificationReport["checks"][number]> {
  try {
    const stat = await fs.stat(targetPath);
    const matches = expected === "file" ? stat.isFile() : stat.isDirectory();
    return {
      name,
      status: matches ? "passed" : "failed",
      detail: matches ? `${targetPath} exists.` : `${targetPath} exists but is not a ${expected}.`
    };
  } catch {
    return {
      name,
      status: "failed",
      detail: `${targetPath} is missing.`
    };
  }
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function sha256File(filePath: string): Promise<string> {
  const content = await fs.readFile(filePath);
  return createHash("sha256").update(content).digest("hex");
}
