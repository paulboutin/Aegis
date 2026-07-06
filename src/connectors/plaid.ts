import { PLAID_PRODUCTS, PlaidConnectorConfig, PlaidLinkTokenCreateResult, PlaidProduct } from "../shared/types";

export interface PlaidLinkTokenSmokeCheckInput {
  config: PlaidConnectorConfig;
  appSecret: string;
  clientName?: string;
  clientUserId?: string;
}

export interface PlaidLinkTokenSmokeCheckResult {
  ok: true;
  requestId?: string;
}

export interface PlaidLinkTokenRequestInput {
  config: PlaidConnectorConfig;
  appSecret: string;
  clientName?: string;
  clientUserId?: string;
  products?: PlaidProduct[];
  countryCodes?: string[];
  language?: string;
  redirectUri?: string;
  webhookUrl?: string;
}

export interface PlaidPublicTokenExchangeRequestInput {
  config: PlaidConnectorConfig;
  appSecret: string;
  publicToken: string;
}

export interface PlaidPublicTokenExchangeRequestResult {
  accessToken: string;
  plaidItemId: string;
  requestId?: string;
}

export interface PlaidItemAccountsRequestInput {
  config: PlaidConnectorConfig;
  appSecret: string;
  accessToken: string;
}

export interface PlaidItemRemoveRequestInput {
  config: PlaidConnectorConfig;
  appSecret: string;
  accessToken: string;
}

export interface PlaidItemSnapshot {
  plaidItemId: string;
  institutionId?: string;
  availableProducts: PlaidProduct[];
  billedProducts: PlaidProduct[];
  consentExpiresAt?: string;
  webhookUrl?: string;
  error?: Record<string, unknown>;
}

export interface PlaidAccountSnapshot {
  plaidAccountId: string;
  name: string;
  officialName?: string;
  mask?: string;
  type: string;
  subtype?: string;
  isoCurrencyCode?: string;
  unofficialCurrencyCode?: string;
}

export interface PlaidItemAccountsRequestResult {
  item: PlaidItemSnapshot;
  accounts: PlaidAccountSnapshot[];
  requestId?: string;
}

const PLAID_LINK_TOKEN_PATH = "/link/token/create";
const PLAID_PUBLIC_TOKEN_EXCHANGE_PATH = "/item/public_token/exchange";
const PLAID_ACCOUNTS_GET_PATH = "/accounts/get";
const PLAID_ITEM_REMOVE_PATH = "/item/remove";

export async function requestPlaidLinkTokenSmokeCheck(input: PlaidLinkTokenSmokeCheckInput): Promise<PlaidLinkTokenSmokeCheckResult> {
  const result = await requestPlaidLinkToken(input);
  return {
    ok: true,
    requestId: result.requestId
  };
}

export async function requestPlaidLinkToken(input: PlaidLinkTokenRequestInput): Promise<PlaidLinkTokenCreateResult> {
  const products = input.products ?? input.config.products;
  const countryCodes = input.countryCodes ?? input.config.countryCodes;
  const language = input.language ?? input.config.language;
  const response = await fetch(`${plaidApiBaseUrl(input.config.environment)}${PLAID_LINK_TOKEN_PATH}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json"
    },
    body: JSON.stringify({
      client_id: input.config.clientId,
      secret: input.appSecret,
      client_name: input.clientName ?? "Aegis",
      language,
      country_codes: countryCodes,
      products,
      user: {
        client_user_id: input.clientUserId ?? "plaid-smoke-check"
      },
      webhook: input.webhookUrl ?? input.config.webhookUrl,
      redirect_uri: input.redirectUri ?? input.config.redirectUri
    })
  });
  const responseText = await response.text();
  const parsed = parsePlaidJson(responseText);
  if (!response.ok) {
    throw new Error(plaidErrorMessage("link token", response.status, parsed, responseText));
  }
  const linkToken = typeof parsed.link_token === "string" ? parsed.link_token : "";
  if (!linkToken) {
    throw new Error("Plaid link token request did not return a link token.");
  }
  return {
    linkToken,
    expiration: typeof parsed.expiration === "string" ? parsed.expiration : undefined,
    requestId: typeof parsed.request_id === "string" ? parsed.request_id : undefined,
    environment: input.config.environment,
    products,
    countryCodes
  };
}

export async function exchangePlaidPublicToken(input: PlaidPublicTokenExchangeRequestInput): Promise<PlaidPublicTokenExchangeRequestResult> {
  const response = await fetch(`${plaidApiBaseUrl(input.config.environment)}${PLAID_PUBLIC_TOKEN_EXCHANGE_PATH}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json"
    },
    body: JSON.stringify({
      client_id: input.config.clientId,
      secret: input.appSecret,
      public_token: input.publicToken
    })
  });
  const responseText = await response.text();
  const parsed = parsePlaidJson(responseText);
  if (!response.ok) {
    throw new Error(plaidErrorMessage("public token exchange", response.status, parsed, responseText));
  }
  const accessToken = typeof parsed.access_token === "string" ? parsed.access_token : "";
  const plaidItemId = typeof parsed.item_id === "string" ? parsed.item_id : "";
  if (!accessToken || !plaidItemId) {
    throw new Error("Plaid public token exchange did not return an access token and Item ID.");
  }
  return {
    accessToken,
    plaidItemId,
    requestId: typeof parsed.request_id === "string" ? parsed.request_id : undefined
  };
}

export async function requestPlaidItemAccounts(input: PlaidItemAccountsRequestInput): Promise<PlaidItemAccountsRequestResult> {
  const response = await fetch(`${plaidApiBaseUrl(input.config.environment)}${PLAID_ACCOUNTS_GET_PATH}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json"
    },
    body: JSON.stringify({
      client_id: input.config.clientId,
      secret: input.appSecret,
      access_token: input.accessToken
    })
  });
  const responseText = await response.text();
  const parsed = parsePlaidJson(responseText);
  if (!response.ok) {
    throw new Error(plaidErrorMessage("accounts get", response.status, parsed, responseText));
  }
  const item = parsePlaidItemSnapshot(parsed.item);
  const accounts = Array.isArray(parsed.accounts)
    ? parsed.accounts.map(parsePlaidAccountSnapshot).filter((account): account is PlaidAccountSnapshot => Boolean(account))
    : [];
  return {
    item,
    accounts,
    requestId: typeof parsed.request_id === "string" ? parsed.request_id : undefined
  };
}

export async function removePlaidItem(input: PlaidItemRemoveRequestInput): Promise<{ requestId?: string }> {
  const response = await fetch(`${plaidApiBaseUrl(input.config.environment)}${PLAID_ITEM_REMOVE_PATH}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json"
    },
    body: JSON.stringify({
      client_id: input.config.clientId,
      secret: input.appSecret,
      access_token: input.accessToken
    })
  });
  const responseText = await response.text();
  const parsed = parsePlaidJson(responseText);
  if (!response.ok) {
    throw new Error(plaidErrorMessage("item remove", response.status, parsed, responseText));
  }
  return {
    requestId: typeof parsed.request_id === "string" ? parsed.request_id : undefined
  };
}

export function plaidApiBaseUrl(environment: PlaidConnectorConfig["environment"]): string {
  if (environment === "development") {
    return "https://development.plaid.com";
  }
  if (environment === "production") {
    return "https://production.plaid.com";
  }
  return "https://sandbox.plaid.com";
}

function parsePlaidJson(responseText: string): Record<string, unknown> {
  if (!responseText.trim()) {
    return {};
  }
  try {
    return JSON.parse(responseText) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function plaidErrorMessage(operation: string, status: number, parsed: Record<string, unknown>, responseText: string): string {
  const errorCode = typeof parsed.error_code === "string" ? parsed.error_code : "";
  const errorMessage = typeof parsed.error_message === "string" ? parsed.error_message : "";
  const requestId = typeof parsed.request_id === "string" ? parsed.request_id : "";
  const details = [errorCode, errorMessage, requestId ? `request_id=${requestId}` : ""].filter(Boolean).join(": ");
  if (details) {
    return `Plaid ${operation} request failed with ${status}: ${details}`;
  }
  return `Plaid ${operation} request failed with ${status}: ${responseText.slice(0, 500)}`;
}

function parsePlaidItemSnapshot(value: unknown): PlaidItemSnapshot {
  const item = isRecord(value) ? value : {};
  return {
    plaidItemId: stringField(item, "item_id") ?? "",
    institutionId: stringField(item, "institution_id"),
    availableProducts: plaidProductsField(item, "available_products"),
    billedProducts: plaidProductsField(item, "billed_products"),
    consentExpiresAt: stringField(item, "consent_expiration_time"),
    webhookUrl: stringField(item, "webhook"),
    error: isRecord(item.error) ? item.error : undefined
  };
}

function parsePlaidAccountSnapshot(value: unknown): PlaidAccountSnapshot | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const plaidAccountId = stringField(value, "account_id");
  const name = stringField(value, "name");
  const balances = isRecord(value.balances) ? value.balances : {};
  if (!plaidAccountId || !name) {
    return undefined;
  }
  return {
    plaidAccountId,
    name,
    officialName: stringField(value, "official_name"),
    mask: stringField(value, "mask"),
    type: stringField(value, "type") || "unknown",
    subtype: stringField(value, "subtype"),
    isoCurrencyCode: stringField(balances, "iso_currency_code"),
    unofficialCurrencyCode: stringField(balances, "unofficial_currency_code")
  };
}

function plaidProductsField(record: Record<string, unknown>, field: string): PlaidProduct[] {
  const values = Array.isArray(record[field]) ? record[field] : [];
  return values.filter((value): value is PlaidProduct => typeof value === "string" && PLAID_PRODUCTS.includes(value as PlaidProduct));
}

function stringField(record: Record<string, unknown>, field: string): string | undefined {
  return typeof record[field] === "string" && record[field] ? record[field] : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}
