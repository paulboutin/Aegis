import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import type { HarnessDatabase } from "../db/database";
import { setSecretInputSchema } from "../shared/contracts";
import type { HarnessPaths } from "../shared/types";
import { makeId } from "../shared/id";
import { nowIso } from "../shared/time";
import type {
  SecretRecord,
  SecretStatus,
  WorkerProvider
} from "../shared/types";

interface SecretStoreServiceDependencies {
  database: HarnessDatabase;
  paths: HarnessPaths;
  providerMatchesSecret: (provider: WorkerProvider, secretProvider: SecretRecord["provider"]) => boolean;
}

export class SecretStoreService {
  public constructor(private readonly dependencies: SecretStoreServiceDependencies) {}

  public async setSecret(input: Record<string, unknown>): Promise<SecretRecord> {
    const parsed = setSecretInputSchema.parse(input);
    const existing = parsed.id ? this.dependencies.database.getSecretRecord(parsed.id) : undefined;
    const timestamp = nowIso();
    const id = sanitizeSecretId(parsed.id ?? `secret_${parsed.kind}_${parsed.provider ?? parsed.name}`);
    const valueSha256 = createHash("sha256").update(parsed.value).digest("hex");
    const record: SecretRecord = {
      id,
      name: parsed.name,
      kind: parsed.kind,
      provider: parsed.provider,
      description: parsed.description,
      status: "present",
      storage: "local-file",
      valueSha256,
      valuePreview: redactSecretValue(parsed.value),
      metadata: parsed.metadata,
      createdAt: existing?.createdAt ?? timestamp,
      updatedAt: timestamp,
      lastCheckedAt: timestamp
    };

    await fs.mkdir(this.dependencies.paths.secretsDir, { recursive: true });
    const filePath = secretFilePath(this.dependencies.paths, id);
    await fs.writeFile(filePath, parsed.value, {
      encoding: "utf8",
      mode: 0o600
    });
    await fs.chmod(filePath, 0o600);
    this.dependencies.database.upsertSecretRecord(record);
    return record;
  }

  public listSecrets(filters: { kind?: string; provider?: string; status?: string } = {}): SecretRecord[] {
    return this.dependencies.database.listSecretRecords(filters);
  }

  public getSecret(id: string): SecretRecord {
    const record = this.dependencies.database.getSecretRecord(sanitizeSecretId(id));

    if (!record) {
      throw new Error(`Secret record not found: ${id}`);
    }

    return record;
  }

  public async checkSecret(id: string): Promise<SecretStatus> {
    const record = this.getSecret(id);
    const checkedAt = nowIso();
    const status = await readSecretStatus(this.dependencies.paths, record, checkedAt);
    const updated: SecretRecord = {
      ...record,
      status: status.status,
      lastCheckedAt: checkedAt,
      updatedAt: status.status === record.status ? record.updatedAt : checkedAt
    };
    this.dependencies.database.updateSecretRecord(updated);
    return status;
  }

  public async checkSecrets(filters: { kind?: string; provider?: string; status?: string } = {}): Promise<SecretStatus[]> {
    const records = this.listSecrets(filters);
    return Promise.all(records.map((record) => this.checkSecret(record.id)));
  }

  public async deleteSecret(id: string): Promise<SecretRecord> {
    const record = this.getSecret(id);
    const timestamp = nowIso();
    await fs.rm(secretFilePath(this.dependencies.paths, record.id), { force: true });
    const updated: SecretRecord = {
      ...record,
      status: "deleted",
      updatedAt: timestamp,
      lastCheckedAt: timestamp
    };
    this.dependencies.database.updateSecretRecord(updated);
    return updated;
  }

  public async deleteSecretPermanently(id: string): Promise<void> {
    const secretId = sanitizeSecretId(id);
    await fs.rm(secretFilePath(this.dependencies.paths, secretId), { force: true });
    this.dependencies.database.deleteSecretRecord(secretId);
  }

  public hasProviderSecret(provider: WorkerProvider): boolean {
    return this.dependencies.database
      .listSecretRecords({ status: "present" })
      .some((record) => record.provider === provider || this.dependencies.providerMatchesSecret(provider, record.provider));
  }
}

export function secretFilePath(paths: HarnessPaths, id: string): string {
  return path.join(paths.secretsDir, `${sanitizeSecretId(id)}.secret`);
}

export function sanitizeSecretId(value: string): string {
  const sanitized = value.toLowerCase().replace(/[^a-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
  return sanitized || makeId("secret");
}

async function readSecretStatus(paths: HarnessPaths, record: SecretRecord, checkedAt: string): Promise<SecretStatus> {
  if (record.status === "deleted") {
    return {
      id: record.id,
      name: record.name,
      kind: record.kind,
      provider: record.provider,
      status: "deleted",
      present: false,
      lastCheckedAt: checkedAt
    };
  }

  try {
    const value = await fs.readFile(secretFilePath(paths, record.id), "utf8");
    const valueSha256 = createHash("sha256").update(value).digest("hex");
    const present = valueSha256 === record.valueSha256;
    return {
      id: record.id,
      name: record.name,
      kind: record.kind,
      provider: record.provider,
      status: present ? "present" : "missing",
      present,
      valueSha256: present ? record.valueSha256 : undefined,
      valuePreview: present ? record.valuePreview : undefined,
      lastCheckedAt: checkedAt
    };
  } catch {
    return {
      id: record.id,
      name: record.name,
      kind: record.kind,
      provider: record.provider,
      status: "missing",
      present: false,
      lastCheckedAt: checkedAt
    };
  }
}

function redactSecretValue(value: string): string {
  const suffix = value.length <= 4 ? "" : value.slice(-4);
  return `${"*".repeat(Math.max(8, value.length - suffix.length))}${suffix}`;
}
