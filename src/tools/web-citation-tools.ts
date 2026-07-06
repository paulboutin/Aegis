import type { ToolManifest } from "./index";

interface ToolRegistryLike {
  register<Input, Output>(tool: ToolManifest<Input, Output>): void;
}

interface WebSearchInput {
  query: string;
  limit?: number;
}

interface WebFetchInput {
  url: string;
}

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface WebDocument {
  url: string;
  title: string;
  content: string;
  excerpt: string;
}

export interface CitationRecord {
  citation: string;
  title: string;
  excerpt: string;
}

export function registerWebCitationTools(registry: ToolRegistryLike): void {
  registry.register<WebSearchInput, WebSearchResult[]>({
    id: "web.search",
    actionType: "web-search",
    requiredAllowlist: ["web:search", "search:read"],
    description: "Search the web for public sources.",
    target: (input) => input.query,
    describeResult: (result) => `${result.length} result(s)`,
    handler: async (input) => searchWeb(input.query, input.limit ?? 5)
  });

  registry.register<WebFetchInput, WebDocument>({
    id: "web.fetch",
    actionType: "web-fetch",
    requiredAllowlist: ["web:fetch", "search:read"],
    description: "Fetch and simplify a public web page.",
    target: (input) => input.url,
    describeResult: (result) => `${result.title} (${result.content.length} char(s))`,
    handler: async (input) => fetchWebDocument(input.url)
  });

  registry.register<WebDocument, CitationRecord>({
    id: "citation.extract",
    actionType: "citation-read",
    requiredAllowlist: ["citation:extract", "search:read"],
    description: "Extract a concise citation record from a fetched web page.",
    target: (input) => input.url,
    describeResult: (result) => result.citation,
    handler: async (input) => ({
      citation: input.url,
      title: input.title,
      excerpt: input.excerpt
    })
  });
}

async function searchWeb(query: string, limit: number): Promise<WebSearchResult[]> {
  const url = `https://duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const response = await fetch(url, {
    headers: {
      "user-agent": "aegis/0.1 (+https://localhost)"
    }
  });

  if (!response.ok) {
    throw new Error(`Search request failed with ${response.status}.`);
  }

  const html = await response.text();
  const results: WebSearchResult[] = [];
  const matches = html.matchAll(
    /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<a[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/g
  );

  for (const match of matches) {
    const rawHref = match[1] ?? "";
    const titleHtml = match[2] ?? "";
    const snippetHtml = match[3] ?? "";
    const normalizedUrl = normalizeSearchUrl(rawHref);

    if (!normalizedUrl || results.some((result) => result.url === normalizedUrl)) {
      continue;
    }

    results.push({
      title: decodeHtml(stripHtml(titleHtml)).trim(),
      url: normalizedUrl,
      snippet: decodeHtml(stripHtml(snippetHtml)).trim()
    });

    if (results.length >= limit) {
      break;
    }
  }

  return results;
}

async function fetchWebDocument(url: string): Promise<WebDocument> {
  const response = await fetch(url, {
    headers: {
      "user-agent": "aegis/0.1 (+https://localhost)"
    }
  });

  if (!response.ok) {
    throw new Error(`Fetch failed with ${response.status} for ${url}`);
  }

  const html = await response.text();
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = decodeHtml(stripHtml(titleMatch?.[1] ?? url)).trim() || url;
  const content = simplifyHtmlToText(html);
  return {
    url,
    title,
    content,
    excerpt: content.slice(0, 400)
  };
}

function normalizeSearchUrl(rawHref: string): string | null {
  if (!rawHref) {
    return null;
  }

  const decodedHref = decodeHtml(rawHref);

  try {
    const parsed = new URL(decodedHref, "https://duckduckgo.com");
    const uddg = parsed.searchParams.get("uddg");

    if (uddg) {
      return decodeURIComponent(uddg);
    }

    return parsed.toString();
  } catch {
    return null;
  }
}

function simplifyHtmlToText(html: string): string {
  return decodeHtml(
    stripHtml(
      html
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    )
  )
    .replace(/\s+/g, " ")
    .trim();
}

function stripHtml(value: string): string {
  return value.replace(/<[^>]+>/g, " ");
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}
