import { createHash } from "node:crypto";

import type { HarnessDatabase } from "../db/database";
import {
  exchangePlaidPublicToken as requestPlaidPublicTokenExchange,
  removePlaidItem,
  requestPlaidItemAccounts,
  requestPlaidLinkToken,
  requestPlaidLinkTokenSmokeCheck
} from "../connectors/plaid";
import { readSecretValue } from "../connectors/oauth";
import {
  plaidAccountUpdateInputSchema,
  plaidAppConfigInputSchema,
  plaidItemDisconnectInputSchema,
  plaidLinkTokenCreateInputSchema,
  plaidPublicTokenExchangeInputSchema
} from "../shared/contracts";
import { makeId } from "../shared/id";
import { nowIso } from "../shared/time";
import type {
  HarnessPaths,
  PlaidAccount,
  PlaidAppConfig,
  PlaidConnection,
  PlaidConnectionsListOutput,
  PlaidConnectorConfig,
  PlaidItem,
  PlaidItemDisconnectResult,
  PlaidLinkTokenCreateResult,
  PlaidPublicTokenExchangeResult,
  SecretRecord
} from "../shared/types";

interface PlaidAppServiceDependencies {
  database: HarnessDatabase;
  paths: HarnessPaths;
  setSecret: (input: Record<string, unknown>) => Promise<SecretRecord>;
  deleteSecretPermanently: (id: string) => Promise<void>;
}

export class PlaidAppService {
  public constructor(private readonly dependencies: PlaidAppServiceDependencies) {}

  public getPlaidAppConfig(): PlaidAppConfig {
    const config = this.dependencies.database.getPlaidConnectorConfig("plaid");
    const secretRecord = config ? this.dependencies.database.getSecretRecord(config.appSecretId) : undefined;
    return {
      id: "plaid",
      environment: config?.environment ?? "sandbox",
      clientId: config?.clientId ?? "",
      appSecretConfigured: secretRecord?.status === "present",
      products: config?.products ?? ["transactions"],
      countryCodes: config?.countryCodes ?? ["US"],
      language: config?.language ?? "en",
      redirectUri: config?.redirectUri,
      webhookUrl: config?.webhookUrl,
      status: config?.status ?? "incomplete",
      lastSmokeCheckedAt: config?.lastSmokeCheckedAt,
      lastSmokeStatus: config?.lastSmokeStatus,
      lastError: config?.lastError,
      updatedAt: config?.updatedAt
    };
  }

  public async savePlaidAppConfig(input: Record<string, unknown>): Promise<PlaidAppConfig> {
    const parsed = plaidAppConfigInputSchema.parse(input);
    const existing = this.dependencies.database.getPlaidConnectorConfig("plaid");
    const secretId = plaidAppSecretId();
    const timestamp = nowIso();

    if (parsed.appSecret) {
      await this.dependencies.setSecret({
        id: secretId,
        name: "Plaid app secret",
        kind: "plaid-app-secret",
        provider: "plaid",
        description: "Application-level Plaid secret used only by backend connector services.",
        value: parsed.appSecret,
        metadata: {
          connectorId: "plaid",
          environment: parsed.environment,
          clientId: parsed.clientId
        }
      });
    } else {
      const existingSecret = this.dependencies.database.getSecretRecord(secretId);
      if (!existingSecret || existingSecret.status !== "present") {
        throw new Error("Plaid app secret is required before the Plaid app can be saved.");
      }
      this.dependencies.database.updateSecretRecord({
        ...existingSecret,
        name: "Plaid app secret",
        kind: "plaid-app-secret",
        provider: "plaid",
        description: "Application-level Plaid secret used only by backend connector services.",
        metadata: {
          ...existingSecret.metadata,
          connectorId: "plaid",
          environment: parsed.environment,
          clientId: parsed.clientId
        },
        updatedAt: timestamp,
        lastCheckedAt: timestamp
      });
    }

    const config: PlaidConnectorConfig = {
      id: "plaid",
      environment: parsed.environment,
      clientId: parsed.clientId,
      appSecretId: secretId,
      products: [...new Set(parsed.products)],
      countryCodes: [...new Set(parsed.countryCodes.map((countryCode) => countryCode.toUpperCase()))],
      language: parsed.language,
      redirectUri: parsed.redirectUri,
      webhookUrl: parsed.webhookUrl,
      status: "configured",
      lastSmokeCheckedAt: existing?.lastSmokeCheckedAt,
      lastSmokeStatus: existing?.lastSmokeStatus,
      lastError: undefined,
      metadata: parsed.metadata,
      createdAt: existing?.createdAt ?? timestamp,
      updatedAt: timestamp
    };
    this.dependencies.database.upsertPlaidConnectorConfig(config);
    return this.getPlaidAppConfig();
  }

  public async runPlaidAppSmokeCheck(): Promise<PlaidAppConfig> {
    const existing = this.dependencies.database.getPlaidConnectorConfig("plaid");
    if (!existing) {
      throw new Error("Configure the Plaid app before running a smoke check.");
    }
    const secretRecord = this.dependencies.database.getSecretRecord(existing.appSecretId);
    if (!secretRecord || secretRecord.status !== "present") {
      throw new Error("Plaid app secret is required before running a smoke check.");
    }
    const checkedAt = nowIso();
    try {
      const appSecret = await readSecretValue(this.dependencies.paths, existing.appSecretId);
      const result = await requestPlaidLinkTokenSmokeCheck({
        config: existing,
        appSecret,
        clientName: "Aegis Plaid smoke check",
        clientUserId: "aegis-plaid-smoke-check"
      });
      this.dependencies.database.upsertPlaidConnectorConfig({
        ...existing,
        status: "configured",
        lastSmokeCheckedAt: checkedAt,
        lastSmokeStatus: "passed",
        lastError: undefined,
        metadata: {
          ...existing.metadata,
          lastSmokeRequestId: result.requestId
        },
        updatedAt: checkedAt
      });
    } catch (error) {
      this.dependencies.database.upsertPlaidConnectorConfig({
        ...existing,
        status: "error",
        lastSmokeCheckedAt: checkedAt,
        lastSmokeStatus: "failed",
        lastError: error instanceof Error ? error.message : String(error),
        updatedAt: checkedAt
      });
    }
    return this.getPlaidAppConfig();
  }

  public async createPlaidLinkToken(input: Record<string, unknown> = {}): Promise<PlaidLinkTokenCreateResult> {
    const parsed = plaidLinkTokenCreateInputSchema.parse(input);
    const config = this.dependencies.database.getPlaidConnectorConfig("plaid");
    if (!config) {
      throw new Error("Configure the Plaid app before creating a Link token.");
    }
    const secretRecord = this.dependencies.database.getSecretRecord(config.appSecretId);
    if (!secretRecord || secretRecord.status !== "present") {
      throw new Error("Plaid app secret is required before creating a Link token.");
    }
    if (config.status !== "configured") {
      throw new Error("Plaid app config must be healthy before creating a Link token.");
    }
    const appSecret = await readSecretValue(this.dependencies.paths, config.appSecretId);
    const products = parsed.products ? [...new Set(parsed.products)] : config.products;
    const countryCodes = parsed.countryCodes
      ? [...new Set(parsed.countryCodes.map((countryCode) => countryCode.toUpperCase()))]
      : config.countryCodes;
    return requestPlaidLinkToken({
      config,
      appSecret,
      clientName: parsed.clientName ?? "Aegis",
      clientUserId: parsed.clientUserId ?? makeId("plaid_user"),
      products,
      countryCodes,
      language: parsed.language,
      redirectUri: parsed.redirectUri,
      webhookUrl: parsed.webhookUrl
    });
  }

  public async exchangePlaidPublicToken(input: Record<string, unknown>): Promise<PlaidPublicTokenExchangeResult> {
    const parsed = plaidPublicTokenExchangeInputSchema.parse(input);
    const config = this.dependencies.database.getPlaidConnectorConfig("plaid");
    if (!config) {
      throw new Error("Configure the Plaid app before exchanging a public token.");
    }
    const secretRecord = this.dependencies.database.getSecretRecord(config.appSecretId);
    if (!secretRecord || secretRecord.status !== "present") {
      throw new Error("Plaid app secret is required before exchanging a public token.");
    }
    if (config.status !== "configured") {
      throw new Error("Plaid app config must be healthy before exchanging a public token.");
    }

    const appSecret = await readSecretValue(this.dependencies.paths, config.appSecretId);
    const exchanged = await requestPlaidPublicTokenExchange({
      config,
      appSecret,
      publicToken: parsed.publicToken
    });
    const snapshot = await requestPlaidItemAccounts({
      config,
      appSecret,
      accessToken: exchanged.accessToken
    });

    const timestamp = nowIso();
    const plaidItemId = snapshot.item.plaidItemId || exchanged.plaidItemId;
    const existingItem = this.dependencies.database.getPlaidItemByPlaidItemId(plaidItemId);
    const connectionId = parsed.connectionId ?? existingItem?.connectionId ?? makeId("plaid_connection");
    const existingConnection = this.dependencies.database.getPlaidConnection(connectionId);
    const institutionName = parsed.institutionName ?? existingItem?.institutionName;
    const institutionId = parsed.institutionId ?? snapshot.item.institutionId ?? existingItem?.institutionId;
    const connection: PlaidConnection = {
      id: connectionId,
      ownerScope: parsed.ownerScope ?? existingConnection?.ownerScope ?? "user",
      ownerId: parsed.ownerId ?? existingConnection?.ownerId ?? "local-operator",
      label: parsed.connectionLabel ?? institutionName ?? existingConnection?.label ?? "Plaid connection",
      status: "active",
      metadata: {
        ...(existingConnection?.metadata ?? {}),
        ...(parsed.metadata ?? {}),
        environment: config.environment,
        lastExchangeRequestId: exchanged.requestId,
        lastAccountsRequestId: snapshot.requestId
      },
      createdAt: existingConnection?.createdAt ?? timestamp,
      updatedAt: timestamp
    };
    this.dependencies.database.upsertPlaidConnection(connection);

    const accessTokenSecretId = plaidItemAccessTokenSecretId(plaidItemId);
    await this.dependencies.setSecret({
      id: accessTokenSecretId,
      name: `Plaid Item access token (${plaidItemId})`,
      kind: "plaid-item-access-token",
      provider: "plaid",
      description: "Plaid Item access token used only by backend connector services.",
      value: exchanged.accessToken,
      metadata: {
        connectorId: "plaid",
        connectionId,
        plaidItemId,
        institutionId,
        institutionName,
        environment: config.environment
      }
    });

    const item: PlaidItem = {
      id: existingItem?.id ?? makeId("plaid_item"),
      connectionId,
      plaidItemId,
      institutionId,
      institutionName,
      accessTokenSecretId,
      status: snapshot.item.error ? "error" : "active",
      availableProducts: snapshot.item.availableProducts.length > 0 ? snapshot.item.availableProducts : config.products,
      billedProducts: snapshot.item.billedProducts,
      consentExpiresAt: snapshot.item.consentExpiresAt,
      webhookUrl: snapshot.item.webhookUrl ?? config.webhookUrl,
      lastWebhookAt: existingItem?.lastWebhookAt,
      lastSuccessfulSyncAt: timestamp,
      lastError: snapshot.item.error ? JSON.stringify(snapshot.item.error).slice(0, 500) : undefined,
      metadata: {
        ...(existingItem?.metadata ?? {}),
        ...(parsed.metadata ?? {}),
        exchangeRequestId: exchanged.requestId,
        accountsRequestId: snapshot.requestId
      },
      createdAt: existingItem?.createdAt ?? timestamp,
      updatedAt: timestamp
    };
    this.dependencies.database.upsertPlaidItem(item);

    const accounts: PlaidAccount[] = snapshot.accounts.map((account) => {
      const existingAccount = this.dependencies.database.getPlaidAccountByPlaidAccountId(item.id, account.plaidAccountId);
      const record: PlaidAccount = {
        id: existingAccount?.id ?? makeId("plaid_account"),
        itemId: item.id,
        plaidAccountId: account.plaidAccountId,
        name: account.name,
        officialName: account.officialName,
        mask: account.mask,
        type: account.type,
        subtype: account.subtype,
        isoCurrencyCode: account.isoCurrencyCode,
        unofficialCurrencyCode: account.unofficialCurrencyCode,
        status: "active",
        workflowEnabled: existingAccount?.workflowEnabled ?? false,
        metadata: existingAccount?.metadata ?? {},
        createdAt: existingAccount?.createdAt ?? timestamp,
        updatedAt: timestamp
      };
      this.dependencies.database.upsertPlaidAccount(record);
      return record;
    });

    return {
      connection,
      item,
      accounts,
      requestId: snapshot.requestId ?? exchanged.requestId
    };
  }

  public listPlaidConnections(): PlaidConnectionsListOutput {
    const connections = this.dependencies.database.listPlaidConnections({ status: "active" }).map((connection) => ({
      connection,
      items: this.dependencies.database.listPlaidItems({ connectionId: connection.id }).filter((item) => item.status !== "disconnected").map((item) => ({
        item,
        accounts: this.dependencies.database.listPlaidAccounts({ itemId: item.id }).filter((account) => account.status !== "deleted")
      }))
    })).filter((entry) => entry.items.length > 0);
    return { connections };
  }

  public updatePlaidAccount(accountId: string, input: Record<string, unknown>): PlaidAccount {
    const parsed = plaidAccountUpdateInputSchema.parse(input);
    const account = this.dependencies.database.getPlaidAccount(accountId);
    if (!account) {
      throw new Error(`Plaid account not found: ${accountId}`);
    }
    const updated: PlaidAccount = {
      ...account,
      workflowEnabled: parsed.workflowEnabled,
      updatedAt: nowIso()
    };
    this.dependencies.database.upsertPlaidAccount(updated);
    return updated;
  }

  public async disconnectPlaidItem(itemId: string, input: Record<string, unknown> = {}): Promise<PlaidItemDisconnectResult> {
    const parsed = plaidItemDisconnectInputSchema.parse(input);
    const item = this.dependencies.database.getPlaidItem(itemId);
    if (!item) {
      throw new Error(`Plaid Item not found: ${itemId}`);
    }
    let removedFromPlaid = false;
    if (parsed.removeFromPlaid) {
      const config = this.dependencies.database.getPlaidConnectorConfig("plaid");
      const appSecretRecord = config ? this.dependencies.database.getSecretRecord(config.appSecretId) : undefined;
      const itemSecretRecord = this.dependencies.database.getSecretRecord(item.accessTokenSecretId);
      if (config && appSecretRecord?.status === "present" && itemSecretRecord?.status === "present") {
        const appSecret = await readSecretValue(this.dependencies.paths, config.appSecretId);
        const accessToken = await readSecretValue(this.dependencies.paths, item.accessTokenSecretId);
        await removePlaidItem({
          config,
          appSecret,
          accessToken
        });
        removedFromPlaid = true;
      }
    }

    await this.dependencies.deleteSecretPermanently(item.accessTokenSecretId);
    if (parsed.deleteLocalData) {
      this.dependencies.database.deletePlaidItem(item.id);
      this.dependencies.database.deletePlaidConnectionIfEmpty(item.connectionId);
      return {
        itemId: item.id,
        removedFromPlaid,
        localDataDeleted: true
      };
    }

    const timestamp = nowIso();
    const disconnected: PlaidItem = {
      ...item,
      status: "disconnected",
      lastError: undefined,
      metadata: {
        ...item.metadata,
        disconnectedAt: timestamp,
        removedFromPlaid
      },
      updatedAt: timestamp
    };
    this.dependencies.database.upsertPlaidItem(disconnected);
    return {
      itemId: item.id,
      removedFromPlaid,
      localDataDeleted: false,
      item: disconnected
    };
  }
}

function plaidAppSecretId(): string {
  return "plaid_app_secret";
}

function plaidItemAccessTokenSecretId(plaidItemId: string): string {
  const digest = createHash("sha256").update(plaidItemId).digest("hex").slice(0, 16);
  return `plaid_item_access_token_${digest}`;
}
