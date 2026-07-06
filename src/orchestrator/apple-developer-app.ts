import type { HarnessDatabase } from "../db/database";
import {
  APPLE_DEVELOPER_API_KEY_SECRET_ID,
  createAppleDeveloperApiToken,
  normalizeAppleDeveloperPrivateKey,
  requestAppleDeveloperApiSmokeCheck
} from "../connectors/apple-developer";
import { readSecretValue } from "../connectors/oauth";
import { appleDeveloperAppConfigInputSchema } from "../shared/contracts";
import { nowIso } from "../shared/time";
import type {
  AppleDeveloperAppConfig,
  HarnessPaths,
  SecretRecord
} from "../shared/types";

interface AppleDeveloperAppServiceDependencies {
  database: HarnessDatabase;
  paths: HarnessPaths;
  setSecret: (input: Record<string, unknown>) => Promise<SecretRecord>;
}

export class AppleDeveloperAppService {
  public constructor(private readonly dependencies: AppleDeveloperAppServiceDependencies) {}

  public getAppleDeveloperAppConfig(): AppleDeveloperAppConfig {
    const secretRecord = this.dependencies.database.getSecretRecord(appleDeveloperApiKeySecretId());
    const metadata = secretRecord?.metadata ?? {};
    return {
      id: "apple-developer",
      keyId: stringFromUnknown(metadata.keyId) ?? "",
      issuerId: stringFromUnknown(metadata.issuerId) ?? "",
      teamId: stringFromUnknown(metadata.teamId) ?? "",
      teamName: stringFromUnknown(metadata.teamName),
      appAppleId: stringFromUnknown(metadata.appAppleId),
      bundleIds: arrayOfStrings(metadata.bundleIds) ?? [],
      apiBaseUrl: stringFromUnknown(metadata.apiBaseUrl) ?? "https://api.appstoreconnect.apple.com",
      privateKeyConfigured: secretRecord?.status === "present",
      status: appleDeveloperStatus(secretRecord),
      lastSmokeCheckedAt: stringFromUnknown(metadata.lastSmokeCheckedAt),
      lastSmokeStatus: appleDeveloperSmokeStatus(metadata.lastSmokeStatus),
      lastError: stringFromUnknown(metadata.lastError),
      updatedAt: secretRecord?.updatedAt
    };
  }

  public async saveAppleDeveloperAppConfig(input: Record<string, unknown>): Promise<AppleDeveloperAppConfig> {
    const parsed = appleDeveloperAppConfigInputSchema.parse(input);
    const existing = this.dependencies.database.getSecretRecord(appleDeveloperApiKeySecretId());
    const timestamp = nowIso();
    const metadata = {
      ...parsed.metadata,
      connectorId: "apple-developer",
      keyId: parsed.keyId.trim(),
      issuerId: parsed.issuerId.trim(),
      teamId: parsed.teamId.trim(),
      teamName: stringFromUnknown(parsed.teamName),
      appAppleId: stringFromUnknown(parsed.appAppleId),
      bundleIds: uniqueTrimmedStrings(parsed.bundleIds),
      apiBaseUrl: parsed.apiBaseUrl,
      lastSmokeCheckedAt: existing?.metadata.lastSmokeCheckedAt,
      lastSmokeStatus: existing?.metadata.lastSmokeStatus,
      lastError: undefined
    };

    if (parsed.privateKey) {
      await this.dependencies.setSecret({
        id: appleDeveloperApiKeySecretId(),
        name: "Apple Developer App Store Connect API key",
        kind: "provider-api-key",
        provider: "apple-developer",
        description: "App Store Connect API .p8 key for Apple Developer deployment automation.",
        value: normalizeAppleDeveloperPrivateKey(parsed.privateKey),
        metadata
      });
    } else {
      if (!existing || existing.status !== "present") {
        throw new Error("Apple Developer .p8 private key is required before the connector can be saved.");
      }
      this.dependencies.database.updateSecretRecord({
        ...existing,
        name: "Apple Developer App Store Connect API key",
        kind: "provider-api-key",
        provider: "apple-developer",
        description: "App Store Connect API .p8 key for Apple Developer deployment automation.",
        metadata,
        updatedAt: timestamp,
        lastCheckedAt: timestamp
      });
    }

    return this.getAppleDeveloperAppConfig();
  }

  public async runAppleDeveloperAppSmokeCheck(): Promise<AppleDeveloperAppConfig> {
    const existing = this.dependencies.database.getSecretRecord(appleDeveloperApiKeySecretId());
    if (!existing || existing.status !== "present") {
      throw new Error("Configure the Apple Developer API key before running a smoke check.");
    }
    const checkedAt = nowIso();
    const baseMetadata = existing.metadata ?? {};
    try {
      const token = createAppleDeveloperApiToken({
        issuerId: stringFromUnknown(baseMetadata.issuerId) ?? "",
        keyId: stringFromUnknown(baseMetadata.keyId) ?? "",
        privateKey: await readSecretValue(this.dependencies.paths, appleDeveloperApiKeySecretId())
      });
      const result = await requestAppleDeveloperApiSmokeCheck({
        apiBaseUrl: stringFromUnknown(baseMetadata.apiBaseUrl) ?? "https://api.appstoreconnect.apple.com",
        token: token.token
      });
      this.dependencies.database.updateSecretRecord({
        ...existing,
        metadata: {
          ...baseMetadata,
          lastSmokeCheckedAt: checkedAt,
          lastSmokeStatus: "passed",
          lastJwtExpiresAt: token.expiresAt,
          lastSmokeHttpStatus: result.status,
          lastSmokeRequestId: result.requestId,
          lastSmokeResourceCount: result.resourceCount,
          lastError: undefined
        },
        updatedAt: checkedAt,
        lastCheckedAt: checkedAt
      });
    } catch (error) {
      this.dependencies.database.updateSecretRecord({
        ...existing,
        metadata: {
          ...baseMetadata,
          lastSmokeCheckedAt: checkedAt,
          lastSmokeStatus: "failed",
          lastError: error instanceof Error ? error.message : String(error)
        },
        updatedAt: checkedAt,
        lastCheckedAt: checkedAt
      });
    }
    return this.getAppleDeveloperAppConfig();
  }
}

function appleDeveloperApiKeySecretId(): string {
  return APPLE_DEVELOPER_API_KEY_SECRET_ID;
}

function appleDeveloperStatus(record: SecretRecord | undefined): AppleDeveloperAppConfig["status"] {
  if (!record || record.status !== "present") {
    return "incomplete";
  }
  return appleDeveloperSmokeStatus(record.metadata.lastSmokeStatus) === "failed" ? "error" : "configured";
}

function appleDeveloperSmokeStatus(value: unknown): AppleDeveloperAppConfig["lastSmokeStatus"] | undefined {
  return value === "passed" || value === "failed" ? value : undefined;
}

function uniqueTrimmedStrings(values: string[] | undefined): string[] {
  return Array.from(new Set((values ?? []).map((value) => value.trim()).filter(Boolean)));
}

function arrayOfStrings(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const values = value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  return values.length > 0 ? values : undefined;
}

function stringFromUnknown(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}
