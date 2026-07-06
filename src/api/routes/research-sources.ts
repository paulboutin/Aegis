import { z } from "zod";

import { json, readBody } from "../server-helpers";
import { ApiRouteContext } from "./types";

const researchSourceMetadataInputSchema = z.object({
  url: z.string().min(1)
});

const researchSourceSearchInputSchema = z.object({
  query: z.string().min(1),
  limit: z.number().int().min(1).max(10).optional()
});

const researchSourcePreviewInputSchema = z.object({
  url: z.string().min(1)
});

export async function handleResearchSourceRoutes(context: ApiRouteContext): Promise<boolean> {
  const { method, request, response, segments } = context;

  if (method === "POST" && segments.length === 2 && segments[0] === "research" && segments[1] === "source-metadata") {
    const body = researchSourceMetadataInputSchema.parse(await readBody(request));
    json(response, 200, await fetchResearchSourceMetadata(body.url));
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "research" && segments[1] === "source-search") {
    const body = researchSourceSearchInputSchema.parse(await readBody(request));
    json(response, 200, await searchResearchSources(body.query, body.limit ?? 5));
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "research" && segments[1] === "source-preview") {
    const body = researchSourcePreviewInputSchema.parse(await readBody(request));
    json(response, 200, await previewResearchSource(body.url));
    return true;
  }

  return false;
}

async function fetchResearchSourceMetadata(sourceUrl: string): Promise<{ url: string; title: string }> {
  const parsed = new URL(sourceUrl);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Unsupported source URL: ${sourceUrl}`);
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(parsed.toString(), {
      signal: controller.signal,
      headers: {
        "user-agent": "aegis/0.1 (+https://localhost)"
      }
    });
    if (!response.ok) {
      throw new Error(`Fetch failed with ${response.status} for ${parsed.toString()}`);
    }
    const html = await response.text();
    return {
      url: parsed.toString(),
      title: researchSourceTitleFromHtml(html, parsed)
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function searchResearchSources(query: string, limit: number): Promise<{
  query: string;
  results: Array<{ title: string; url: string; snippet: string }>;
}> {
  const searchUrl = `https://duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(searchUrl, {
      signal: controller.signal,
      headers: {
        "user-agent": "aegis/0.1 (+https://localhost)"
      }
    });
    if (!response.ok) {
      throw new Error(`Search failed with ${response.status}.`);
    }
    const html = await response.text();
    const results: Array<{ title: string; url: string; snippet: string }> = [];
    const matches = html.matchAll(
      /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<a[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/g
    );
    for (const match of matches) {
      const url = normalizeResearchSearchUrl(match[1] ?? "");
      if (!url || results.some((result) => result.url === url)) {
        continue;
      }
      results.push({
        title: decodeResearchSourceHtml(stripResearchSourceHtml(match[2] ?? "")).trim() || url,
        url,
        snippet: decodeResearchSourceHtml(stripResearchSourceHtml(match[3] ?? "")).trim()
      });
      if (results.length >= limit) {
        break;
      }
    }
    return { query, results };
  } finally {
    clearTimeout(timeout);
  }
}

async function previewResearchSource(sourceUrl: string): Promise<{
  url: string;
  title: string;
  excerpt: string;
  content: string;
  contentType: string;
}> {
  const parsed = new URL(sourceUrl);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Unsupported source URL: ${sourceUrl}`);
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(parsed.toString(), {
      signal: controller.signal,
      headers: {
        "user-agent": "aegis/0.1 (+https://localhost)"
      }
    });
    if (!response.ok) {
      throw new Error(`Fetch failed with ${response.status} for ${parsed.toString()}`);
    }
    const contentType = response.headers.get("content-type") ?? "";
    const raw = await response.text();
    const isHtml = /text\/html|application\/xhtml\+xml/i.test(contentType) || /<html[\s>]/i.test(raw);
    const content = isHtml
      ? simplifyResearchSourceHtml(raw)
      : raw.replace(/\s+/g, " ").trim();
    const title = isHtml ? researchSourceTitleFromHtml(raw, parsed) : parsed.hostname || parsed.toString();
    return {
      url: parsed.toString(),
      title,
      excerpt: content.slice(0, 500),
      content: content.slice(0, 12000),
      contentType
    };
  } finally {
    clearTimeout(timeout);
  }
}

function researchSourceTitleFromHtml(html: string, url: URL): string {
  const title = decodeResearchSourceHtml(stripResearchSourceHtml(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "")).trim();
  return title || url.hostname || url.toString();
}

function normalizeResearchSearchUrl(rawHref: string): string | null {
  const decodedHref = decodeResearchSourceHtml(rawHref);
  try {
    const parsed = new URL(decodedHref, "https://duckduckgo.com");
    const redirectTarget = parsed.searchParams.get("uddg");
    const candidate = redirectTarget ? new URL(redirectTarget) : parsed;
    if (candidate.protocol !== "http:" && candidate.protocol !== "https:") {
      return null;
    }
    return candidate.toString();
  } catch {
    return null;
  }
}

function simplifyResearchSourceHtml(html: string): string {
  return decodeResearchSourceHtml(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

function stripResearchSourceHtml(value: string): string {
  return value.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
}

function decodeResearchSourceHtml(value: string): string {
  return value
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}
