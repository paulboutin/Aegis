import {
  DEFAULT_CALENDLY_OAUTH_SCOPES,
  DEFAULT_DISCORD_OAUTH_SCOPES,
  DEFAULT_GITHUB_OAUTH_SCOPES,
  DEFAULT_GITLAB_OAUTH_SCOPES,
  DEFAULT_GOOGLE_ANALYTICS_OAUTH_SCOPES,
  DEFAULT_GOOGLE_CALENDAR_OAUTH_SCOPES,
  DEFAULT_GOOGLE_CHAT_OAUTH_SCOPES,
  DEFAULT_GOOGLE_DOCS_OAUTH_SCOPES,
  DEFAULT_GMAIL_OAUTH_SCOPES,
  DEFAULT_GOOGLE_DRIVE_OAUTH_SCOPES,
  DEFAULT_GOOGLE_MEET_OAUTH_SCOPES,
  DEFAULT_GOOGLE_SHEETS_OAUTH_SCOPES,
  DEFAULT_GOOGLE_SLIDES_OAUTH_SCOPES,
  DEFAULT_JIRA_OAUTH_SCOPES,
  DEFAULT_LINEAR_OAUTH_SCOPES,
  DEFAULT_BITLY_OAUTH_SCOPES,
  DEFAULT_MAILCHIMP_OAUTH_SCOPES,
  DEFAULT_MICROSOFT_EXCEL_OAUTH_SCOPES,
  DEFAULT_MICROSOFT_TEAMS_OAUTH_SCOPES,
  DEFAULT_NOTION_OAUTH_SCOPES,
  DEFAULT_PAYPAL_OAUTH_SCOPES,
  DEFAULT_SHOPIFY_OAUTH_SCOPES,
  DEFAULT_FACEBOOK_OAUTH_SCOPES,
  DEFAULT_INSTAGRAM_OAUTH_SCOPES,
  DEFAULT_LINKEDIN_OAUTH_SCOPES,
  DEFAULT_SPOTIFY_OAUTH_SCOPES,
  DEFAULT_SLACK_OAUTH_SCOPES,
  DEFAULT_STRAVA_OAUTH_SCOPES,
  DEFAULT_STRIPE_OAUTH_SCOPES,
  DEFAULT_TWITTER_X_OAUTH_SCOPES,
  DEFAULT_WHATSAPP_OAUTH_SCOPES,
  DEFAULT_ZOOM_OAUTH_SCOPES,
  DEFAULT_YOUTUBE_OAUTH_SCOPES
} from "../shared/contracts";
import { OAuthConnectorProvider } from "../shared/types";

export interface OAuthConnectorCatalogEntry {
  id: string;
  provider: OAuthConnectorProvider;
  label: string;
  defaultScopes: string[];
  authorizationEndpoint: string;
  tokenEndpoint: string;
  defaultRedirectUri: string;
  profileEndpoint?: string;
  apiBaseUrl?: string;
  apiAcceptHeader?: string;
  apiAuthorizationScheme?: "Bearer" | "OAuth";
  apiAccessTokenHeader?: string;
  apiVersionHeader?: { name: string; value: string };
  authorizationParams?: Record<string, string>;
  scopeSeparator?: " " | ",";
  tokenGrantType?: "authorization_code" | "client_credentials";
  tokenAuthMethod?: "client_secret_post" | "basic";
  tokenRequestFormat?: "form" | "json";
  authorizationPkceMethod?: "S256" | "plain";
}

const DEFAULT_REDIRECT_URI = "http://127.0.0.1:4399/oauth/callback";

export const OAUTH_CONNECTOR_CATALOG: OAuthConnectorCatalogEntry[] = [
  {
    id: "gmail",
    provider: "google",
    label: "Gmail",
    defaultScopes: [...DEFAULT_GMAIL_OAUTH_SCOPES],
    authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenEndpoint: "https://oauth2.googleapis.com/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://gmail.googleapis.com/gmail/v1/users/me/profile"
  },
  {
    id: "github",
    provider: "github",
    label: "GitHub",
    defaultScopes: [...DEFAULT_GITHUB_OAUTH_SCOPES],
    authorizationEndpoint: "https://github.com/login/oauth/authorize",
    tokenEndpoint: "https://github.com/login/oauth/access_token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://api.github.com/user",
    apiBaseUrl: "https://api.github.com",
    apiAcceptHeader: "application/vnd.github+json",
    apiVersionHeader: { name: "x-github-api-version", value: "2022-11-28" }
  },
  {
    id: "google-drive",
    provider: "google",
    label: "Google Drive",
    defaultScopes: [...DEFAULT_GOOGLE_DRIVE_OAUTH_SCOPES],
    authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenEndpoint: "https://oauth2.googleapis.com/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://www.googleapis.com/oauth2/v2/userinfo",
    apiBaseUrl: "https://www.googleapis.com/drive/v3",
    apiAcceptHeader: "application/json"
  },
  {
    id: "google-calendar",
    provider: "google",
    label: "Google Calendar",
    defaultScopes: [...DEFAULT_GOOGLE_CALENDAR_OAUTH_SCOPES],
    authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenEndpoint: "https://oauth2.googleapis.com/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://www.googleapis.com/oauth2/v2/userinfo",
    apiBaseUrl: "https://www.googleapis.com/calendar/v3",
    apiAcceptHeader: "application/json"
  },
  {
    id: "google-chat",
    provider: "google",
    label: "Google Chat",
    defaultScopes: [...DEFAULT_GOOGLE_CHAT_OAUTH_SCOPES],
    authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenEndpoint: "https://oauth2.googleapis.com/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://www.googleapis.com/oauth2/v2/userinfo",
    apiBaseUrl: "https://chat.googleapis.com/v1",
    apiAcceptHeader: "application/json"
  },
  {
    id: "google-meet",
    provider: "google",
    label: "Google Meet",
    defaultScopes: [...DEFAULT_GOOGLE_MEET_OAUTH_SCOPES],
    authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenEndpoint: "https://oauth2.googleapis.com/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://www.googleapis.com/oauth2/v2/userinfo",
    apiBaseUrl: "https://meet.googleapis.com",
    apiAcceptHeader: "application/json"
  },
  {
    id: "google-docs",
    provider: "google",
    label: "Google Docs",
    defaultScopes: [...DEFAULT_GOOGLE_DOCS_OAUTH_SCOPES],
    authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenEndpoint: "https://oauth2.googleapis.com/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://www.googleapis.com/oauth2/v2/userinfo",
    apiBaseUrl: "https://docs.googleapis.com/v1",
    apiAcceptHeader: "application/json"
  },
  {
    id: "google-sheets",
    provider: "google",
    label: "Google Sheets",
    defaultScopes: [...DEFAULT_GOOGLE_SHEETS_OAUTH_SCOPES],
    authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenEndpoint: "https://oauth2.googleapis.com/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://www.googleapis.com/oauth2/v2/userinfo",
    apiBaseUrl: "https://sheets.googleapis.com/v4",
    apiAcceptHeader: "application/json"
  },
  {
    id: "google-slides",
    provider: "google",
    label: "Google Slides",
    defaultScopes: [...DEFAULT_GOOGLE_SLIDES_OAUTH_SCOPES],
    authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenEndpoint: "https://oauth2.googleapis.com/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://www.googleapis.com/oauth2/v2/userinfo",
    apiBaseUrl: "https://slides.googleapis.com/v1",
    apiAcceptHeader: "application/json"
  },
  {
    id: "google-analytics",
    provider: "google",
    label: "Google Analytics",
    defaultScopes: [...DEFAULT_GOOGLE_ANALYTICS_OAUTH_SCOPES],
    authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenEndpoint: "https://oauth2.googleapis.com/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://www.googleapis.com/oauth2/v2/userinfo",
    apiBaseUrl: "https://analyticsdata.googleapis.com/v1beta",
    apiAcceptHeader: "application/json"
  },
  {
    id: "youtube",
    provider: "google",
    label: "YouTube",
    defaultScopes: [...DEFAULT_YOUTUBE_OAUTH_SCOPES],
    authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenEndpoint: "https://oauth2.googleapis.com/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://www.googleapis.com/oauth2/v2/userinfo",
    apiBaseUrl: "https://www.googleapis.com/youtube/v3",
    apiAcceptHeader: "application/json"
  },
  {
    id: "slack",
    provider: "slack",
    label: "Slack",
    defaultScopes: [...DEFAULT_SLACK_OAUTH_SCOPES],
    authorizationEndpoint: "https://slack.com/oauth/v2/authorize",
    tokenEndpoint: "https://slack.com/api/oauth.v2.access",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://slack.com/api/auth.test",
    apiBaseUrl: "https://slack.com/api",
    apiAcceptHeader: "application/json",
    scopeSeparator: ","
  },
  {
    id: "gitlab",
    provider: "gitlab",
    label: "GitLab",
    defaultScopes: [...DEFAULT_GITLAB_OAUTH_SCOPES],
    authorizationEndpoint: "https://gitlab.com/oauth/authorize",
    tokenEndpoint: "https://gitlab.com/oauth/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://gitlab.com/api/v4/user",
    apiBaseUrl: "https://gitlab.com/api/v4",
    apiAcceptHeader: "application/json"
  },
  {
    id: "jira",
    provider: "atlassian",
    label: "Jira",
    defaultScopes: [...DEFAULT_JIRA_OAUTH_SCOPES],
    authorizationEndpoint: "https://auth.atlassian.com/authorize",
    tokenEndpoint: "https://auth.atlassian.com/oauth/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://api.atlassian.com/me",
    apiBaseUrl: "https://api.atlassian.com",
    apiAcceptHeader: "application/json",
    authorizationParams: { audience: "api.atlassian.com", prompt: "consent" }
  },
  {
    id: "microsoft-teams",
    provider: "microsoft",
    label: "Microsoft Teams",
    defaultScopes: [...DEFAULT_MICROSOFT_TEAMS_OAUTH_SCOPES],
    authorizationEndpoint: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    tokenEndpoint: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://graph.microsoft.com/v1.0/me",
    apiBaseUrl: "https://graph.microsoft.com/v1.0",
    apiAcceptHeader: "application/json"
  },
  {
    id: "notion",
    provider: "notion",
    label: "Notion",
    defaultScopes: [...DEFAULT_NOTION_OAUTH_SCOPES],
    authorizationEndpoint: "https://api.notion.com/v1/oauth/authorize",
    tokenEndpoint: "https://api.notion.com/v1/oauth/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://api.notion.com/v1/users/me",
    apiBaseUrl: "https://api.notion.com/v1",
    apiAcceptHeader: "application/json",
    apiVersionHeader: { name: "Notion-Version", value: "2026-03-11" },
    tokenAuthMethod: "basic",
    tokenRequestFormat: "json"
  },
  {
    id: "microsoft-excel",
    provider: "microsoft",
    label: "Microsoft Excel",
    defaultScopes: [...DEFAULT_MICROSOFT_EXCEL_OAUTH_SCOPES],
    authorizationEndpoint: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    tokenEndpoint: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://graph.microsoft.com/v1.0/me",
    apiBaseUrl: "https://graph.microsoft.com/v1.0",
    apiAcceptHeader: "application/json"
  },
  {
    id: "calendly",
    provider: "calendly",
    label: "Calendly",
    defaultScopes: [...DEFAULT_CALENDLY_OAUTH_SCOPES],
    authorizationEndpoint: "https://auth.calendly.com/oauth/authorize",
    tokenEndpoint: "https://auth.calendly.com/oauth/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://api.calendly.com/users/me",
    apiBaseUrl: "https://api.calendly.com",
    apiAcceptHeader: "application/json"
  },
  {
    id: "discord",
    provider: "discord",
    label: "Discord",
    defaultScopes: [...DEFAULT_DISCORD_OAUTH_SCOPES],
    authorizationEndpoint: "https://discord.com/oauth2/authorize",
    tokenEndpoint: "https://discord.com/api/oauth2/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://discord.com/api/users/@me",
    apiBaseUrl: "https://discord.com/api",
    apiAcceptHeader: "application/json"
  },
  {
    id: "linear",
    provider: "linear",
    label: "Linear",
    defaultScopes: [...DEFAULT_LINEAR_OAUTH_SCOPES],
    authorizationEndpoint: "https://linear.app/oauth/authorize",
    tokenEndpoint: "https://api.linear.app/oauth/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    apiBaseUrl: "https://api.linear.app",
    apiAcceptHeader: "application/json",
    scopeSeparator: ","
  },
  {
    id: "stripe",
    provider: "stripe",
    label: "Stripe",
    defaultScopes: [...DEFAULT_STRIPE_OAUTH_SCOPES],
    authorizationEndpoint: "https://connect.stripe.com/oauth/authorize",
    tokenEndpoint: "https://connect.stripe.com/oauth/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://api.stripe.com/v1/account",
    apiBaseUrl: "https://api.stripe.com/v1",
    apiAcceptHeader: "application/json"
  },
  {
    id: "zoom",
    provider: "zoom",
    label: "Zoom",
    defaultScopes: [...DEFAULT_ZOOM_OAUTH_SCOPES],
    authorizationEndpoint: "https://zoom.us/oauth/authorize",
    tokenEndpoint: "https://zoom.us/oauth/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://api.zoom.us/v2/users/me",
    apiBaseUrl: "https://api.zoom.us/v2",
    apiAcceptHeader: "application/json",
    tokenAuthMethod: "basic"
  },
  {
    id: "spotify",
    provider: "spotify",
    label: "Spotify",
    defaultScopes: [...DEFAULT_SPOTIFY_OAUTH_SCOPES],
    authorizationEndpoint: "https://accounts.spotify.com/authorize",
    tokenEndpoint: "https://accounts.spotify.com/api/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://api.spotify.com/v1/me",
    apiBaseUrl: "https://api.spotify.com/v1",
    apiAcceptHeader: "application/json",
    tokenAuthMethod: "basic"
  },
  {
    id: "strava",
    provider: "strava",
    label: "Strava",
    defaultScopes: [...DEFAULT_STRAVA_OAUTH_SCOPES],
    authorizationEndpoint: "https://www.strava.com/oauth/authorize",
    tokenEndpoint: "https://www.strava.com/oauth/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://www.strava.com/api/v3/athlete",
    apiBaseUrl: "https://www.strava.com/api/v3",
    apiAcceptHeader: "application/json",
    scopeSeparator: ","
  },
  {
    id: "mailchimp",
    provider: "mailchimp",
    label: "Mailchimp",
    defaultScopes: [...DEFAULT_MAILCHIMP_OAUTH_SCOPES],
    authorizationEndpoint: "https://login.mailchimp.com/oauth2/authorize",
    tokenEndpoint: "https://login.mailchimp.com/oauth2/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://login.mailchimp.com/oauth2/metadata",
    apiBaseUrl: "https://us1.api.mailchimp.com/3.0",
    apiAcceptHeader: "application/json",
    apiAuthorizationScheme: "OAuth"
  },
  {
    id: "bitly",
    provider: "bitly",
    label: "Bitly",
    defaultScopes: [...DEFAULT_BITLY_OAUTH_SCOPES],
    authorizationEndpoint: "https://bitly.com/oauth/authorize",
    tokenEndpoint: "https://api-ssl.bitly.com/oauth/access_token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://api-ssl.bitly.com/v4/user",
    apiBaseUrl: "https://api-ssl.bitly.com/v4",
    apiAcceptHeader: "application/json"
  },
  {
    id: "paypal",
    provider: "paypal",
    label: "PayPal",
    defaultScopes: [...DEFAULT_PAYPAL_OAUTH_SCOPES],
    authorizationEndpoint: "https://www.paypal.com/signin/authorize",
    tokenEndpoint: "https://api-m.paypal.com/v1/oauth2/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    apiBaseUrl: "https://api-m.paypal.com",
    apiAcceptHeader: "application/json",
    tokenGrantType: "client_credentials",
    tokenAuthMethod: "basic"
  },
  {
    id: "shopify",
    provider: "shopify",
    label: "Shopify",
    defaultScopes: [...DEFAULT_SHOPIFY_OAUTH_SCOPES],
    authorizationEndpoint: "https://shop.myshopify.com/admin/oauth/authorize",
    tokenEndpoint: "https://shop.myshopify.com/admin/oauth/access_token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    apiBaseUrl: "https://{shop}/admin/api/2026-01",
    apiAcceptHeader: "application/json",
    apiAccessTokenHeader: "X-Shopify-Access-Token",
    scopeSeparator: ","
  },
  {
    id: "linkedin",
    provider: "linkedin",
    label: "LinkedIn",
    defaultScopes: [...DEFAULT_LINKEDIN_OAUTH_SCOPES],
    authorizationEndpoint: "https://www.linkedin.com/oauth/v2/authorization",
    tokenEndpoint: "https://www.linkedin.com/oauth/v2/accessToken",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://api.linkedin.com/v2/userinfo",
    apiBaseUrl: "https://api.linkedin.com/v2",
    apiAcceptHeader: "application/json"
  },
  {
    id: "facebook",
    provider: "facebook",
    label: "Facebook",
    defaultScopes: [...DEFAULT_FACEBOOK_OAUTH_SCOPES],
    authorizationEndpoint: "https://www.facebook.com/v25.0/dialog/oauth",
    tokenEndpoint: "https://graph.facebook.com/v25.0/oauth/access_token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://graph.facebook.com/v25.0/me?fields=id,name,email",
    apiBaseUrl: "https://graph.facebook.com/v25.0",
    apiAcceptHeader: "application/json"
  },
  {
    id: "instagram",
    provider: "instagram",
    label: "Instagram",
    defaultScopes: [...DEFAULT_INSTAGRAM_OAUTH_SCOPES],
    authorizationEndpoint: "https://www.facebook.com/v25.0/dialog/oauth",
    tokenEndpoint: "https://graph.facebook.com/v25.0/oauth/access_token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://graph.facebook.com/v25.0/me?fields=id,name,email",
    apiBaseUrl: "https://graph.facebook.com/v25.0",
    apiAcceptHeader: "application/json"
  },
  {
    id: "whatsapp",
    provider: "whatsapp",
    label: "WhatsApp",
    defaultScopes: [...DEFAULT_WHATSAPP_OAUTH_SCOPES],
    authorizationEndpoint: "https://www.facebook.com/v25.0/dialog/oauth",
    tokenEndpoint: "https://graph.facebook.com/v25.0/oauth/access_token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://graph.facebook.com/v25.0/me?fields=id,name,email",
    apiBaseUrl: "https://graph.facebook.com/v25.0",
    apiAcceptHeader: "application/json"
  },
  {
    id: "twitter-x",
    provider: "twitter-x",
    label: "Twitter / X",
    defaultScopes: [...DEFAULT_TWITTER_X_OAUTH_SCOPES],
    authorizationEndpoint: "https://x.com/i/oauth2/authorize",
    tokenEndpoint: "https://api.x.com/2/oauth2/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI,
    profileEndpoint: "https://api.x.com/2/users/me",
    apiBaseUrl: "https://api.x.com/2",
    apiAcceptHeader: "application/json",
    tokenAuthMethod: "basic",
    authorizationPkceMethod: "S256"
  }
];

export function getOAuthConnectorCatalogEntry(connectorId: string): OAuthConnectorCatalogEntry {
  return OAUTH_CONNECTOR_CATALOG.find((entry) => entry.id === connectorId) ?? {
    id: connectorId,
    provider: "google",
    label: connectorId,
    defaultScopes: [...DEFAULT_GMAIL_OAUTH_SCOPES],
    authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenEndpoint: "https://oauth2.googleapis.com/token",
    defaultRedirectUri: DEFAULT_REDIRECT_URI
  };
}

export function normalizeOAuthScopesForConnector(connectorId: string, scopes: string[]): string[] {
  const unique = Array.from(new Set(scopes.filter(Boolean)));
  if (connectorId !== "gmail") {
    return unique;
  }
  const hasQueryCapableReadScope = unique.includes("https://mail.google.com/") ||
    unique.includes("https://www.googleapis.com/auth/gmail.modify") ||
    unique.includes("https://www.googleapis.com/auth/gmail.readonly");
  if (!hasQueryCapableReadScope) {
    return unique;
  }
  return unique.filter((scope) => scope !== "https://www.googleapis.com/auth/gmail.metadata");
}

export function oauthScopesCover(connectorId: string, grantedScopes: string[], requiredScope: string): boolean {
  if (grantedScopes.includes(requiredScope)) {
    return true;
  }
  if (connectorId === "gmail" && grantedScopes.includes("https://mail.google.com/")) {
    return true;
  }
  if (connectorId === "gmail" && requiredScope === "https://www.googleapis.com/auth/gmail.readonly") {
    return grantedScopes.includes("https://www.googleapis.com/auth/gmail.modify");
  }
  if (connectorId === "gmail" && requiredScope === "https://www.googleapis.com/auth/gmail.metadata") {
    return grantedScopes.includes("https://www.googleapis.com/auth/gmail.modify") ||
      grantedScopes.includes("https://www.googleapis.com/auth/gmail.readonly");
  }
  if (connectorId === "google-calendar" && grantedScopes.includes("https://www.googleapis.com/auth/calendar")) {
    return requiredScope === "https://www.googleapis.com/auth/calendar.readonly" ||
      requiredScope === "https://www.googleapis.com/auth/calendar.events.readonly" ||
      requiredScope === "https://www.googleapis.com/auth/calendar.events";
  }
  if (connectorId === "google-calendar" && requiredScope === "https://www.googleapis.com/auth/calendar.events.readonly") {
    return grantedScopes.includes("https://www.googleapis.com/auth/calendar.readonly") ||
      grantedScopes.includes("https://www.googleapis.com/auth/calendar.events");
  }
  return false;
}

export function splitOAuthScopeList(value: string): string[] {
  return value.split(/[\s,]+/).filter(Boolean);
}
