import { createHash } from "node:crypto";
import path from "node:path";
import { inflateRawSync, inflateSync } from "node:zlib";

import type {
  ResearchCitationTarget,
  ResearchSourceBundle,
  ResearchSourceKind,
  ResearchTextBlock,
  ResearchVisualEvidence,
  ResearchVisualKind,
  ResearchVisualRelevance
} from "../shared/types";
import type { ToolHandlerContext, ToolRegistry } from "./index";

export interface ResearchIngestSourceInput {
  sourceId?: string;
  kind?: ResearchSourceKind;
  title?: string;
  uri?: string;
  path?: string;
  content?: string;
  mimeType?: string;
  outputPath?: string;
  metadata?: Record<string, unknown>;
}

export interface ResearchIngestSourceOutput {
  bundlePath: string;
  bundle: ResearchSourceBundle;
  textBlockCount: number;
  tableCount: number;
  visualCount: number;
}

export interface ResearchExtractVisualsInput {
  bundlePath: string;
  outputPath?: string;
}

export interface ResearchExtractVisualsOutput {
  bundlePath: string;
  outputPath: string;
  visualCount: number;
  visuals: ResearchVisualEvidence[];
}

export interface ResearchClassifyVisualInput {
  bundlePath?: string;
  visuals?: ResearchVisualEvidence[];
  minEvidenceScore?: number;
  outputPath?: string;
}

export interface ResearchClassifyVisualOutput {
  evidence: ResearchVisualEvidence[];
  context: ResearchVisualEvidence[];
  noise: ResearchVisualEvidence[];
  outputPath?: string;
}

export interface ResearchAnalyzeVisualInput {
  bundlePath?: string;
  visualId?: string;
  visual?: ResearchVisualEvidence;
  prompt?: string;
  model?: string;
  modelCapabilities?: string[];
  requireVision?: boolean;
  outputPath?: string;
}

export interface ResearchAnalyzeVisualOutput {
  visualId: string;
  summary: string;
  relevance: ResearchVisualRelevance;
  citationTargetId: string;
  analysisMode: "vision" | "metadata-fallback";
  visionAvailable: boolean;
  model?: string;
  outputPath?: string;
}

interface ResearchSourceInputData {
  content: string;
  textBlocks?: ResearchTextBlock[];
  citationTargets?: ResearchCitationTarget[];
  visuals: ResearchVisualEvidence[];
  fetchedBytes?: number;
}

interface ResearchImageMetadata {
  width?: number;
  height?: number;
  checksum?: string;
  sizeBytes?: number;
}

interface ZipEntry {
  name: string;
  bytes: Buffer;
}


export function registerResearchSourceTools(registry: ToolRegistry): void {
  registry.register<ResearchIngestSourceInput, ResearchIngestSourceOutput>({
    id: "research.ingest-source",
    actionType: "workspace-write",
    requiredAllowlist: ["research:ingest", "external-read", "filesystem:read", "filesystem:workspace-write"],
    description: "Create a structured research source bundle from text, URLs, uploaded files, images, or existing run artifacts.",
    target: (input) => input.uri ?? input.path ?? input.title ?? input.sourceId ?? "research source",
    describeResult: (result) => `${result.bundlePath} (${result.textBlockCount} text, ${result.visualCount} visual)`,
    handler: async (input, context) => ingestResearchSourceBundle(input, context)
  });

  registry.register<ResearchExtractVisualsInput, ResearchExtractVisualsOutput>({
    id: "research.extract-visuals",
    actionType: "workspace-write",
    requiredAllowlist: ["research:extract-visuals", "filesystem:read", "filesystem:workspace-write"],
    description: "Extract visual evidence records from a research source bundle and persist a visual manifest.",
    target: (input) => input.bundlePath,
    describeResult: (result) => `${result.visualCount} visual(s)`,
    handler: async (input, context) => extractResearchVisuals(input, context)
  });

  registry.register<ResearchClassifyVisualInput, ResearchClassifyVisualOutput>({
    id: "research.classify-visual",
    actionType: "workspace-write",
    requiredAllowlist: ["research:classify-visual", "filesystem:read", "filesystem:workspace-write"],
    description: "Classify research visuals as evidence, context, or noise using local metadata heuristics.",
    target: (input) => input.bundlePath ?? `${input.visuals?.length ?? 0} visual(s)`,
    describeResult: (result) => `${result.evidence.length} evidence, ${result.context.length} context, ${result.noise.length} noise`,
    handler: async (input, context) => classifyResearchVisuals(input, context)
  });

  registry.register<ResearchAnalyzeVisualInput, ResearchAnalyzeVisualOutput>({
    id: "research.analyze-visual",
    actionType: "workspace-write",
    requiredAllowlist: ["research:analyze-visual", "vision:analyze", "filesystem:read", "filesystem:workspace-write"],
    description: "Analyze one research visual and write a cited visual evidence summary.",
    target: (input) => input.visualId ?? input.visual?.id ?? input.bundlePath ?? "visual",
    describeResult: (result) => `${result.visualId}: ${result.relevance}`,
    handler: async (input, context) => analyzeResearchVisual(input, context)
  });

}

async function ingestResearchSourceBundle(
  input: ResearchIngestSourceInput,
  context: ToolHandlerContext
): Promise<ResearchIngestSourceOutput> {
  const sourceId = input.sourceId || `source_${slugToolAsset(input.title || input.uri || input.path || "research-source")}`;
  const sourceKind = input.kind || inferResearchSourceKind(input);
  const title = input.title || researchSourceTitleFromInput(input);
  const sourceData = await researchSourceInputData(input, context, sourceId, title);
  const imageMetadata = isResearchImageSource(input, sourceKind)
    ? await researchImageMetadata(input, context)
    : {};
  const content = sourceData.content;
  const citationTargetId = `cite_${sourceId}`;
  const textBlocks = sourceData.textBlocks ?? (content.trim()
    ? content.split(/\n{2,}/).map((block, index) => ({
      id: `${sourceId}_block_${index + 1}`,
      sourceId,
      kind: index === 0 && /^#{1,6}\s+/.test(block.trim()) ? "heading" as const : "paragraph" as const,
      text: block.trim(),
      location: { blockIndex: index },
      citationTargetId,
      metadata: {}
    }))
    : []);
  const visualCitationTargetId = `cite_${sourceId}_visual_1`;
  const directVisuals = isResearchImageSource(input, sourceKind)
    ? [{
      id: `${sourceId}_visual_1`,
      sourceId,
      kind: inferResearchVisualKind(input) as ResearchVisualKind,
      relevance: "evidence" as const,
      relevanceScore: 0.85,
      label: title,
      summary: input.metadata && typeof input.metadata.summary === "string" ? input.metadata.summary : undefined,
      imageUri: input.uri,
      artifactPath: input.path,
      mimeType: input.mimeType,
      width: imageMetadata.width,
      height: imageMetadata.height,
      altText: input.metadata && typeof input.metadata.altText === "string" ? input.metadata.altText : undefined,
      caption: input.metadata && typeof input.metadata.caption === "string" ? input.metadata.caption : undefined,
      nearbyText: content ? excerptPlainText(content, 400) : undefined,
      location: { imageIndex: 0 },
      citationTargetId: visualCitationTargetId,
      metadata: {
        ...(input.metadata || {}),
        checksum: imageMetadata.checksum
      }
    }]
    : [];
  const visuals = [...directVisuals, ...sourceData.visuals];
  const citationTargets: ResearchCitationTarget[] = [
    {
      id: citationTargetId,
      kind: input.uri ? "original-url" : input.path ? "artifact" : "uploaded-file",
      sourceId,
      label: title,
      uri: input.uri,
      path: input.path,
      artifactPath: input.path,
      metadata: {}
    },
    ...(sourceData.citationTargets ?? []),
    ...visuals.map((visual) => ({
      id: visual.citationTargetId,
      kind: researchVisualCitationKind(visual),
      sourceId: visual.id,
      parentSourceId: sourceId,
      label: visual.label || title,
      uri: visual.imageUri,
      path: visual.artifactPath,
      artifactPath: visual.artifactPath,
      location: visual.location,
      metadata: {}
    }))
  ];
  const bundle: ResearchSourceBundle = {
    version: "1.0",
    id: `bundle_${sourceId}`,
    conversationId: typeof input.metadata?.conversationId === "string" ? input.metadata.conversationId : undefined,
    runId: context.run.id,
    source: {
      id: sourceId,
      kind: sourceKind,
      title,
      uri: input.uri,
      path: input.path,
      mimeType: input.mimeType,
      sizeBytes: imageMetadata.sizeBytes ?? sourceData.fetchedBytes ?? (content ? Buffer.byteLength(content, "utf8") : undefined),
      checksum: imageMetadata.checksum ?? (typeof input.metadata?.checksum === "string" ? input.metadata.checksum : undefined)
    },
    textBlocks,
    tables: [],
    visuals,
    citationTargets,
    metadata: input.metadata || {},
    createdAt: new Date().toISOString()
  };
  const outputPath = input.outputPath || `research/sources/${sourceId}.bundle.json`;
  await context.workspace.writeArtifact(context.run, outputPath, `${JSON.stringify(bundle, null, 2)}\n`);
  return {
    bundlePath: outputPath,
    bundle,
    textBlockCount: bundle.textBlocks.length,
    tableCount: bundle.tables.length,
    visualCount: bundle.visuals.length
  };
}

function researchVisualCitationKind(visual: ResearchVisualEvidence): ResearchCitationTarget["kind"] {
  const kind = (visual.metadata as Record<string, unknown> | undefined)?.["citationKind"];
  if (kind === "page" || kind === "slide" || kind === "sheet-range" || kind === "document-section") {
    return kind;
  }
  return "extracted-image";
}

async function extractResearchVisuals(
  input: ResearchExtractVisualsInput,
  context: ToolHandlerContext
): Promise<ResearchExtractVisualsOutput> {
  const bundle = await readResearchSourceBundleArtifact(input.bundlePath, context);
  const outputPath = input.outputPath || input.bundlePath.replace(/\.bundle\.json$/i, ".visuals.json");
  await context.workspace.writeArtifact(context.run, outputPath, `${JSON.stringify({ bundleId: bundle.id, visuals: bundle.visuals }, null, 2)}\n`);
  return {
    bundlePath: input.bundlePath,
    outputPath,
    visualCount: bundle.visuals.length,
    visuals: bundle.visuals
  };
}

async function classifyResearchVisuals(
  input: ResearchClassifyVisualInput,
  context: ToolHandlerContext
): Promise<ResearchClassifyVisualOutput> {
  const visuals = input.visuals || (input.bundlePath ? (await readResearchSourceBundleArtifact(input.bundlePath, context)).visuals : []);
  const minEvidenceScore = input.minEvidenceScore ?? 0.7;
  const classified = visuals.map((visual) => ({
    ...visual,
    relevance: classifyResearchVisualRelevance(visual, minEvidenceScore),
    relevanceScore: visual.relevanceScore ?? scoreResearchVisual(visual)
  }));
  const output = {
    evidence: classified.filter((visual) => visual.relevance === "evidence"),
    context: classified.filter((visual) => visual.relevance === "context"),
    noise: classified.filter((visual) => visual.relevance === "noise"),
    outputPath: input.outputPath
  };
  if (input.outputPath) {
    await context.workspace.writeArtifact(context.run, input.outputPath, `${JSON.stringify(output, null, 2)}\n`);
  }
  return output;
}

async function analyzeResearchVisual(
  input: ResearchAnalyzeVisualInput,
  context: ToolHandlerContext
): Promise<ResearchAnalyzeVisualOutput> {
  const visual = input.visual || await findResearchVisual(input, context);
  const model = input.model || context.run.workerModel;
  const visionAvailable = researchVisionAvailable(model, input.modelCapabilities);
  const summaryParts = [
    visual.label ? `Label: ${visual.label}` : "",
    visual.summary,
    visual.caption ? `Caption: ${visual.caption}` : "",
    visual.altText ? `Alt text: ${visual.altText}` : "",
    visual.width && visual.height ? `Dimensions: ${visual.width}x${visual.height}.` : "",
    visual.imageUri || visual.artifactPath ? `Source image: ${visual.imageUri || visual.artifactPath}.` : "",
    visual.nearbyText ? `Nearby text: ${excerptPlainText(visual.nearbyText, 300)}` : ""
  ].filter(Boolean);
  const summary = summaryParts.length
    ? summaryParts.join(" ")
    : `Visual ${visual.id} is available for inspection, but no vision model summary has been recorded yet.`;
  const output: ResearchAnalyzeVisualOutput = {
    visualId: visual.id,
    summary,
    relevance: classifyResearchVisualRelevance(visual, 0.7),
    citationTargetId: visual.citationTargetId,
    analysisMode: "metadata-fallback",
    visionAvailable,
    model,
    outputPath: input.outputPath
  };
  if (input.outputPath) {
    await context.workspace.writeArtifact(context.run, input.outputPath, `${JSON.stringify(output, null, 2)}\n`);
  }
  return output;
}

function researchVisionAvailable(model: string | undefined, capabilities: string[] | undefined): boolean {
  const declared = new Set((capabilities || []).map((capability) => capability.toLowerCase()));
  if (declared.has("vision") || declared.has("visual-qa") || declared.has("screenshot-analysis")) {
    return true;
  }
  return /\b(vision|gpt-4o|gpt-5|gemini|claude-3|llava|bakllava|moondream|qwen.*vl|pixtral)\b/i.test(model || "");
}

function inferResearchSourceKind(input: ResearchIngestSourceInput): ResearchSourceKind {
  if (input.kind) {
    return input.kind;
  }
  const candidate = `${input.mimeType || ""} ${input.path || ""} ${input.uri || ""}`.toLowerCase();
  if (input.uri && /^https?:\/\//i.test(input.uri)) {
    return candidate.includes(".pdf") ? "pdf" : "web";
  }
  if (candidate.includes("application/pdf") || candidate.endsWith(".pdf")) {
    return "pdf";
  }
  if (candidate.includes("wordprocessingml") || candidate.endsWith(".docx")) {
    return "docx";
  }
  if (candidate.includes("presentationml") || candidate.endsWith(".pptx")) {
    return "pptx";
  }
  if (candidate.includes("spreadsheet") || /\.(xlsx|xls|csv|tsv)$/i.test(candidate)) {
    return "spreadsheet";
  }
  if (candidate.includes("text/html") || /\.(html|htm)$/i.test(candidate)) {
    return "html";
  }
  if (candidate.includes("markdown") || /\.(md|mdx)$/i.test(candidate)) {
    return "markdown";
  }
  if (candidate.includes("image/") || /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(candidate)) {
    return "image";
  }
  return input.path ? "uploaded-file" : "text";
}

async function researchSourceInputData(
  input: ResearchIngestSourceInput,
  context: ToolHandlerContext,
  sourceId: string,
  title: string
): Promise<ResearchSourceInputData> {
  if (typeof input.content === "string") {
    return { content: input.content, visuals: [] };
  }
  if (input.path && !isResearchImageSource(input, input.kind || inferResearchSourceKind(input))) {
    const sourceKind = input.kind || inferResearchSourceKind(input);
    if (sourceKind === "pdf") {
      return extractPdfResearchSourceData(input, context, sourceId, title);
    }
    if (sourceKind === "docx" || sourceKind === "pptx" || sourceKind === "spreadsheet") {
      return extractOoxmlResearchSourceData(input, context, sourceId, title, sourceKind);
    }
    return {
      content: await context.workspace.readArtifact(context.run, input.path).catch(() => ""),
      visuals: []
    };
  }
  if (input.uri && /^https?:\/\//i.test(input.uri)) {
    const sourceKind = input.kind || inferResearchSourceKind(input);
    if (sourceKind === "pdf") {
      return fetchPdfResearchSourceData(input, sourceId, title);
    }
    return fetchResearchWebSource(input.uri, sourceId, title).catch(() => ({ content: "", visuals: [] }));
  }
  return { content: "", visuals: [] };
}

async function extractPdfResearchSourceData(
  input: ResearchIngestSourceInput,
  context: ToolHandlerContext,
  sourceId: string,
  title: string
): Promise<ResearchSourceInputData> {
  if (!input.path) {
    return { content: "", visuals: [] };
  }
  const bytes = await context.workspace.readArtifactBuffer(context.run, input.path).catch(() => undefined);
  if (!bytes) {
    return { content: "", visuals: [] };
  }
  return extractPdfResearchSourceDataFromBytes(input, bytes, sourceId, title);
}

async function fetchPdfResearchSourceData(
  input: ResearchIngestSourceInput,
  sourceId: string,
  title: string
): Promise<ResearchSourceInputData> {
  if (!input.uri) {
    return { content: "", visuals: [] };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(input.uri, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "accept": "application/pdf, application/octet-stream;q=0.8, */*;q=0.1",
        "user-agent": "Aegis/1.0 research-source-ingest"
      }
    });
    if (!response.ok) {
      return { content: "", visuals: [] };
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    return extractPdfResearchSourceDataFromBytes(input, bytes, sourceId, title);
  } finally {
    clearTimeout(timeout);
  }
}

function extractPdfResearchSourceDataFromBytes(
  input: ResearchIngestSourceInput,
  bytes: Buffer,
  sourceId: string,
  title: string
): ResearchSourceInputData {
  const raw = bytes.toString("latin1");
  const pageCount = Math.max(1, (raw.match(/\/Type\s*\/Page\b/g) || []).length);
  const extractedPages = extractPdfPageTexts(raw);
  const text = extractedPages.length > 0
    ? extractedPages.map((page) => page.text).filter(Boolean).join("\n\n")
    : extractBasicPdfText(raw);
  const visuals = Array.from({ length: Math.min(pageCount, 12) }, (_, index) => {
    const pageNumber = index + 1;
    const pageText = extractedPages.find((page) => page.pageNumber === pageNumber)?.text || text;
    const visual: ResearchVisualEvidence = {
      id: `${sourceId}_page_${pageNumber}`,
      sourceId,
      kind: "screenshot",
      relevance: "context",
      relevanceScore: 0.5,
      label: `${title} page ${pageNumber}`,
      imageUri: input.uri,
      artifactPath: input.path,
      mimeType: input.mimeType || "application/pdf",
      nearbyText: excerptPlainText(pageText, 500),
      location: { pageNumber },
      citationTargetId: `cite_${sourceId}_page_${pageNumber}`,
      metadata: {
        citationKind: "page",
        pageNumber
      }
    };
    return visual;
  });
  return {
    content: text || `${title}\n\nPDF source with ${pageCount} page${pageCount === 1 ? "" : "s"}.`,
    textBlocks: extractedPages.length > 0
      ? extractedPages.map((page) => ({
        id: `${sourceId}_page_${page.pageNumber}_text`,
        sourceId,
        kind: "paragraph" as const,
        text: page.text,
        location: { pageNumber: page.pageNumber },
        citationTargetId: `cite_${sourceId}_page_${page.pageNumber}`,
        metadata: {
          extraction: "pdf-text-stream"
        }
      })).filter((block) => block.text.trim().length > 0)
      : undefined,
    visuals,
    fetchedBytes: bytes.byteLength
  };
}

function extractPdfPageTexts(raw: string): Array<{ pageNumber: number; text: string }> {
  const objects = parsePdfObjects(raw);
  const pages = Array.from(objects.entries())
    .filter(([, object]) => /\/Type\s*\/Page\b/.test(object))
    .map(([, object]) => ({
      refs: extractPdfContentRefs(object),
      fonts: extractPdfPageFontMaps(object, objects)
    }))
    .filter((page) => page.refs.length > 0);
  return pages.map((page, index) => ({
    pageNumber: index + 1,
    text: page.refs
      .map((ref) => objects.get(ref) ? extractPdfObjectText(objects.get(ref) || "", page.fonts) : "")
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim()
  })).filter((page) => page.text.length > 0);
}

function parsePdfObjects(raw: string): Map<number, string> {
  const objects = new Map<number, string>();
  for (const match of raw.matchAll(/(\d+)\s+\d+\s+obj\b([\s\S]*?)\bendobj\b/g)) {
    objects.set(Number(match[1]), match[2] || "");
  }
  return objects;
}

function extractPdfContentRefs(pageObject: string): number[] {
  const refs: number[] = [];
  const direct = pageObject.match(/\/Contents\s+(\d+)\s+\d+\s+R\b/);
  if (direct) {
    refs.push(Number(direct[1]));
  }
  const array = pageObject.match(/\/Contents\s+\[([^\]]+)\]/);
  if (array) {
    for (const ref of Array.from((array[1] || "").matchAll(/(\d+)\s+\d+\s+R/g))) {
      refs.push(Number(ref[1]));
    }
  }
  return Array.from(new Set(refs.filter((ref) => Number.isFinite(ref) && ref > 0)));
}

function extractPdfPageFontMaps(pageObject: string, objects: Map<number, string>): Map<string, Map<string, string>> {
  const fontMaps = new Map<string, Map<string, string>>();
  const fontSection = pageObject.match(/\/Font\s*<<([\s\S]*?)>>/);
  if (!fontSection) {
    return fontMaps;
  }
  for (const match of (fontSection[1] || "").matchAll(/\/([A-Za-z0-9_.-]+)\s+(\d+)\s+\d+\s+R\b/g)) {
    const fontName = match[1];
    const fontObject = objects.get(Number(match[2])) || "";
    const toUnicode = fontObject.match(/\/ToUnicode\s+(\d+)\s+\d+\s+R\b/);
    if (!fontName || !toUnicode) {
      continue;
    }
    const cmapObject = objects.get(Number(toUnicode[1])) || "";
    const cmapText = extractPdfDecodedStreams(cmapObject).join("\n") || cmapObject;
    const cmap = parsePdfToUnicodeCMap(cmapText);
    if (cmap.size > 0) {
      fontMaps.set(fontName, cmap);
    }
  }
  return fontMaps;
}

function extractPdfObjectText(object: string, fontMaps: Map<string, Map<string, string>>): string {
  const streams = extractPdfDecodedStreams(object);
  if (streams.length === 0) {
    return extractBasicPdfText(object);
  }
  return streams.map((stream) => extractPdfTextFromContentStream(stream, fontMaps)).filter(Boolean).join(" ");
}

function extractPdfTextFromContentStream(stream: string, fontMaps: Map<string, Map<string, string>>): string {
  let currentFont = "";
  const parts: string[] = [];
  const tokenPattern = /\/([A-Za-z0-9_.-]+)\s+[-+]?(?:\d+\.?\d*|\.\d+)\s+Tf|<([0-9A-Fa-f]+)>\s*Tj|\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj|\[([\s\S]*?)\]\s*TJ/g;
  for (const match of stream.matchAll(tokenPattern)) {
    if (match[1]) {
      currentFont = match[1];
      continue;
    }
    const cmap = fontMaps.get(currentFont);
    if (match[2]) {
      parts.push(decodePdfHexStringWithCMap(match[2], cmap));
      continue;
    }
    if (match[3]) {
      parts.push(decodePdfLiteralString(match[3]));
      continue;
    }
    if (match[4]) {
      parts.push(decodePdfTextArray(match[4], cmap));
    }
  }
  const text = parts.join("").replace(/\s+/g, " ").trim();
  return /[A-Za-z0-9]/.test(text) ? text : extractBasicPdfText(stream);
}

function decodePdfTextArray(value: string, cmap: Map<string, string> | undefined): string {
  const parts: string[] = [];
  const tokenPattern = /<([0-9A-Fa-f]+)>|\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
  for (const match of value.matchAll(tokenPattern)) {
    if (match[1]) {
      parts.push(decodePdfHexStringWithCMap(match[1], cmap));
    } else if (match[2]) {
      parts.push(decodePdfLiteralString(match[2]));
    }
  }
  return parts.join("");
}

function extractBasicPdfText(raw: string): string {
  const textRegions = [raw, ...extractPdfTextStreams(raw)];
  const literalStrings = textRegions.flatMap((region) => Array.from(region.matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)/g)))
    .map((match) => decodePdfLiteralString(match[1] || ""))
    .filter((value) => /[A-Za-z0-9]/.test(value));
  const hexStrings = textRegions.flatMap((region) => Array.from(region.matchAll(/<([0-9A-Fa-f]{4,})>/g)))
    .map((match) => decodePdfHexString(match[1] || ""))
    .filter((value) => /[A-Za-z0-9]/.test(value));
  return [...literalStrings, ...hexStrings].join(" ").replace(/\s+/g, " ").trim();
}

function extractPdfTextStreams(raw: string): string[] {
  return extractPdfDecodedStreams(raw);
}

function extractPdfDecodedStreams(raw: string): string[] {
  const streams: string[] = [];
  const streamPattern = /<<(?:.|\n|\r)*?>>\s*stream\r?\n?([\s\S]*?)\r?\n?endstream/g;
  for (const match of raw.matchAll(streamPattern)) {
    const objectHeader = match[0].slice(0, Math.max(0, match[0].indexOf("stream")));
    const streamContent = match[1] || "";
    if (/\/FlateDecode\b/.test(objectHeader)) {
      const bytes = Buffer.from(streamContent, "latin1");
      const inflated = tryInflatePdfStream(bytes);
      if (inflated) {
        streams.push(inflated.toString("latin1"));
      }
      continue;
    }
    streams.push(streamContent);
  }
  return streams;
}

function tryInflatePdfStream(bytes: Buffer): Buffer | undefined {
  try {
    return inflateSync(bytes);
  } catch {
    try {
      return inflateRawSync(bytes);
    } catch {
      return undefined;
    }
  }
}

function decodePdfHexString(value: string): string {
  const normalized = value.length % 2 === 0 ? value : `${value}0`;
  const bytes = Buffer.from(normalized, "hex");
  if (bytes.length >= 2 && (bytes[0] === 0xfe && bytes[1] === 0xff)) {
    const chars: number[] = [];
    for (let index = 2; index + 1 < bytes.length; index += 2) {
      chars.push(bytes.readUInt16BE(index));
    }
    return String.fromCharCode(...chars);
  }
  return bytes.toString("utf8");
}

function decodePdfHexStringWithCMap(value: string, cmap: Map<string, string> | undefined): string {
  if (!cmap || cmap.size === 0) {
    return decodePdfHexString(value);
  }
  const normalized = value.length % 4 === 0 ? value : value.padEnd(Math.ceil(value.length / 4) * 4, "0");
  const parts: string[] = [];
  for (let index = 0; index < normalized.length; index += 4) {
    const code = normalized.slice(index, index + 4).toUpperCase();
    parts.push(cmap.get(code) ?? decodePdfHexString(code));
  }
  return parts.join("");
}

function parsePdfToUnicodeCMap(cmapText: string): Map<string, string> {
  const cmap = new Map<string, string>();
  for (const section of cmapText.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const match of (section[1] || "").matchAll(/<([0-9A-Fa-f]+)>\s+<([0-9A-Fa-f]+)>/g)) {
      cmap.set(normalizePdfCMapCode(match[1]), decodePdfUnicodeHex(match[2]));
    }
  }
  for (const section of cmapText.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const match of (section[1] || "").matchAll(/<([0-9A-Fa-f]+)>\s+<([0-9A-Fa-f]+)>\s+<([0-9A-Fa-f]+)>/g)) {
      const start = parseInt(match[1], 16);
      const end = parseInt(match[2], 16);
      const destination = parseInt(match[3], 16);
      for (let code = start; code <= end && code - start < 4096; code += 1) {
        cmap.set(normalizePdfCMapCode(code.toString(16)), String.fromCodePoint(destination + code - start));
      }
    }
  }
  return cmap;
}

function normalizePdfCMapCode(value: string): string {
  return value.toUpperCase().padStart(4, "0");
}

function decodePdfUnicodeHex(value: string): string {
  const normalized = value.length % 4 === 0 ? value : value.padEnd(Math.ceil(value.length / 4) * 4, "0");
  const chars: string[] = [];
  for (let index = 0; index < normalized.length; index += 4) {
    const codePoint = parseInt(normalized.slice(index, index + 4), 16);
    if (Number.isFinite(codePoint)) {
      chars.push(String.fromCodePoint(codePoint));
    }
  }
  return chars.join("");
}

function decodePdfLiteralString(value: string): string {
  return value
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\([0-7]{1,3})/g, (_match, octal: string) => String.fromCharCode(parseInt(octal, 8)))
    .replace(/\\([()\\])/g, "$1");
}

async function extractOoxmlResearchSourceData(
  input: ResearchIngestSourceInput,
  context: ToolHandlerContext,
  sourceId: string,
  title: string,
  sourceKind: ResearchSourceKind
): Promise<ResearchSourceInputData> {
  if (!input.path) {
    return { content: "", visuals: [] };
  }
  const bytes = await context.workspace.readArtifactBuffer(context.run, input.path).catch(() => undefined);
  if (!bytes) {
    return { content: "", visuals: [] };
  }
  const entries = readZipEntries(bytes);
  const textEntries = entries.filter((entry) => isOoxmlTextEntry(entry.name, sourceKind));
  const textSections = textEntries.map((entry, index) => {
    const text = xmlTextContent(entry.bytes.toString("utf8"));
    const location = ooxmlTextLocation(entry.name, sourceKind);
    const citationTargetId = `cite_${sourceId}_${slugToolAsset(entry.name || `section-${index + 1}`)}`;
    return {
      entry,
      index,
      text,
      location,
      citationTargetId
    };
  }).filter((section) => section.text.length > 0);
  const content = textSections.map((section) => section.text).join("\n\n");
  const textBlocks: ResearchTextBlock[] = textSections.map((section) => ({
    id: `${sourceId}_text_${section.index + 1}`,
    sourceId,
    kind: "paragraph",
    text: section.text,
    location: section.location,
    citationTargetId: section.citationTargetId,
    metadata: {
      entryPath: section.entry.name,
      extraction: "ooxml-text"
    }
  }));
  const citationTargets: ResearchCitationTarget[] = textSections.map((section) => ({
    id: section.citationTargetId,
    kind: ooxmlTextCitationKind(sourceKind),
    sourceId,
    label: `${title} ${ooxmlTextLocationLabel(section.location, sourceKind)}`,
    path: input.path,
    artifactPath: input.path,
    location: section.location,
    metadata: {
      entryPath: section.entry.name
    }
  }));
  const visuals = entries.filter((entry) => isOoxmlMediaEntry(entry.name)).slice(0, 24).map((entry, index) => {
    const imageMeta = {
      ...imageDimensions(entry.bytes, entry.name),
      checksum: createHash("sha256").update(entry.bytes).digest("hex"),
      sizeBytes: entry.bytes.byteLength
    };
    const location = ooxmlVisualLocation(entry.name, sourceKind);
    const visual: ResearchVisualEvidence = {
      id: `${sourceId}_embedded_visual_${index + 1}`,
      sourceId,
      kind: inferResearchVisualKind({ title: entry.name, path: entry.name, metadata: {} }),
      relevance: "context",
      relevanceScore: 0,
      label: `${title} embedded visual ${index + 1}`,
      artifactPath: input.path,
      mimeType: imageMimeTypeFromPath(entry.name),
      width: imageMeta.width,
      height: imageMeta.height,
      nearbyText: excerptPlainText(content, 500),
      location,
      citationTargetId: `cite_${sourceId}_embedded_visual_${index + 1}`,
      metadata: {
        embeddedPath: entry.name,
        checksum: imageMeta.checksum,
        sizeBytes: imageMeta.sizeBytes,
        citationKind: sourceKind === "pptx" ? "slide" : sourceKind === "spreadsheet" ? "sheet-range" : "document-section"
      }
    };
    const relevanceScore = scoreResearchVisual(visual);
    return {
      ...visual,
      relevanceScore,
      relevance: classifyResearchVisualRelevance({ ...visual, relevanceScore }, 0.7)
    };
  });
  return {
    content: content || `${title}\n\n${sourceKind.toUpperCase()} source with ${entries.length} container entries.`,
    textBlocks: textBlocks.length > 0 ? textBlocks : undefined,
    citationTargets,
    visuals,
    fetchedBytes: bytes.byteLength
  };
}

function readZipEntries(bytes: Buffer): ZipEntry[] {
  const entries: ZipEntry[] = [];
  const eocdOffset = findZipEndOfCentralDirectory(bytes);
  if (eocdOffset < 0) {
    return entries;
  }
  const entryCount = bytes.readUInt16LE(eocdOffset + 10);
  let offset = bytes.readUInt32LE(eocdOffset + 16);
  for (let index = 0; index < entryCount && offset + 46 <= bytes.length; index += 1) {
    if (bytes.readUInt32LE(offset) !== 0x02014b50) {
      break;
    }
    const method = bytes.readUInt16LE(offset + 10);
    const compressedSize = bytes.readUInt32LE(offset + 20);
    const filenameLength = bytes.readUInt16LE(offset + 28);
    const extraLength = bytes.readUInt16LE(offset + 30);
    const commentLength = bytes.readUInt16LE(offset + 32);
    const localOffset = bytes.readUInt32LE(offset + 42);
    const name = bytes.subarray(offset + 46, offset + 46 + filenameLength).toString("utf8");
    const localNameLength = bytes.readUInt16LE(localOffset + 26);
    const localExtraLength = bytes.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = bytes.subarray(dataStart, dataStart + compressedSize);
    const entryBytes = method === 0 ? Buffer.from(compressed) : method === 8 ? inflateRawSync(compressed) : Buffer.alloc(0);
    if (entryBytes.length > 0 && !name.endsWith("/")) {
      entries.push({ name, bytes: entryBytes });
    }
    offset += 46 + filenameLength + extraLength + commentLength;
  }
  return entries;
}

function findZipEndOfCentralDirectory(bytes: Buffer): number {
  for (let offset = bytes.length - 22; offset >= Math.max(0, bytes.length - 65558); offset -= 1) {
    if (bytes.readUInt32LE(offset) === 0x06054b50) {
      return offset;
    }
  }
  return -1;
}

function isOoxmlTextEntry(name: string, sourceKind: ResearchSourceKind): boolean {
  if (sourceKind === "docx") {
    return name === "word/document.xml" || /^word\/footnotes\.xml$/.test(name) || /^word\/endnotes\.xml$/.test(name);
  }
  if (sourceKind === "pptx") {
    return /^ppt\/slides\/slide\d+\.xml$/.test(name) || /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(name);
  }
  if (sourceKind === "spreadsheet") {
    return name === "xl/sharedStrings.xml" || /^xl\/worksheets\/sheet\d+\.xml$/.test(name);
  }
  return false;
}

function isOoxmlMediaEntry(name: string): boolean {
  return /\/media\/[^/]+\.(png|jpe?g|gif|webp|svg)$/i.test(name);
}

function xmlTextContent(xml: string): string {
  return Array.from(xml.matchAll(/<(?:w:t|a:t|t|v)\b[^>]*>([\s\S]*?)<\/(?:w:t|a:t|t|v)>/g))
    .map((match) => stripResearchHtmlText(match[1] || ""))
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function ooxmlVisualLocation(name: string, sourceKind: ResearchSourceKind) {
  if (sourceKind === "pptx") {
    const slideNumber = Number(name.match(/slide(\d+)/i)?.[1] || "1");
    return { slideNumber };
  }
  if (sourceKind === "spreadsheet") {
    return { sheetName: "Embedded media" };
  }
  return { section: "Embedded media" };
}

function ooxmlTextLocation(name: string, sourceKind: ResearchSourceKind) {
  if (sourceKind === "pptx") {
    const slideNumber = Number(name.match(/slide(\d+)/i)?.[1] || "1");
    return { slideNumber };
  }
  if (sourceKind === "spreadsheet") {
    const sheetNumber = Number(name.match(/sheet(\d+)/i)?.[1] || "1");
    return name === "xl/sharedStrings.xml" ? { sheetName: "Shared strings" } : { sheetName: `Sheet ${sheetNumber}` };
  }
  if (/footnotes/i.test(name)) {
    return { section: "Footnotes" };
  }
  if (/endnotes/i.test(name)) {
    return { section: "Endnotes" };
  }
  return { section: "Document body" };
}

function ooxmlTextCitationKind(sourceKind: ResearchSourceKind): ResearchCitationTarget["kind"] {
  return sourceKind === "pptx" ? "slide" : sourceKind === "spreadsheet" ? "sheet-range" : "document-section";
}

function ooxmlTextLocationLabel(location: ReturnType<typeof ooxmlTextLocation>, sourceKind: ResearchSourceKind): string {
  if (sourceKind === "pptx" && location.slideNumber) {
    return `slide ${location.slideNumber}`;
  }
  if (sourceKind === "spreadsheet") {
    return location.sheetName || "sheet";
  }
  return location.section || "document section";
}

function imageMimeTypeFromPath(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  return "application/octet-stream";
}

async function fetchResearchWebSource(uri: string, sourceId: string, title: string): Promise<ResearchSourceInputData> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(uri, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "accept": "text/html, text/plain, application/xhtml+xml;q=0.9, */*;q=0.1",
        "user-agent": "Aegis/1.0 research-source-ingest"
      }
    });
    if (!response.ok) {
      return { content: "", visuals: [] };
    }
    const contentType = response.headers.get("content-type") || "";
    if (!/(text|html|xml|json|markdown)/i.test(contentType)) {
      return { content: "", visuals: [] };
    }
    const raw = await response.text();
    const isHtml = /html/i.test(contentType) || /<html[\s>]/i.test(raw);
    const content = isHtml ? htmlToPlainText(raw) : raw;
    return {
      content,
      visuals: isHtml ? extractResearchWebVisuals(raw, uri, sourceId, title, content) : [],
      fetchedBytes: Buffer.byteLength(raw, "utf8")
    };
  } finally {
    clearTimeout(timeout);
  }
}

function extractResearchWebVisuals(
  html: string,
  pageUri: string,
  sourceId: string,
  title: string,
  pageText: string
): ResearchVisualEvidence[] {
  const candidates: Array<{
    src: string;
    alt?: string;
    caption?: string;
    width?: number;
    height?: number;
    source: "figure" | "meta" | "image";
  }> = [];
  const figureRegex = /<figure\b[^>]*>([\s\S]*?)<\/figure>/gi;
  let figureMatch: RegExpExecArray | null;
  while ((figureMatch = figureRegex.exec(html)) !== null) {
    const figureHtml = figureMatch[1] || "";
    const imageMatch = figureHtml.match(/<img\b[^>]*>/i);
    if (!imageMatch) {
      continue;
    }
    const attrs = parseHtmlAttributes(imageMatch[0]);
    const src = attrs.src || attrs["data-src"] || attrs["data-original"];
    if (!src) {
      continue;
    }
    candidates.push({
      src,
      alt: attrs.alt,
      caption: stripResearchHtmlText(figureHtml.match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i)?.[1] || ""),
      width: numberAttribute(attrs.width),
      height: numberAttribute(attrs.height),
      source: "figure"
    });
  }

  const metaImageRegex = /<meta\b[^>]*(?:property|name)=["'](?:og:image|twitter:image)["'][^>]*>/gi;
  let metaMatch: RegExpExecArray | null;
  while ((metaMatch = metaImageRegex.exec(html)) !== null) {
    const attrs = parseHtmlAttributes(metaMatch[0]);
    if (attrs.content) {
      candidates.push({ src: attrs.content, alt: title, source: "meta" });
    }
  }

  const imgRegex = /<img\b[^>]*>/gi;
  let imageMatch: RegExpExecArray | null;
  while ((imageMatch = imgRegex.exec(html)) !== null) {
    const attrs = parseHtmlAttributes(imageMatch[0]);
    const src = attrs.src || attrs["data-src"] || attrs["data-original"];
    if (!src) {
      continue;
    }
    candidates.push({
      src,
      alt: attrs.alt,
      width: numberAttribute(attrs.width),
      height: numberAttribute(attrs.height),
      source: "image"
    });
  }

  const seen = new Set<string>();
  return candidates.flatMap((candidate, index) => {
    const imageUri = absolutizeResearchUri(candidate.src, pageUri);
    if (!imageUri || seen.has(imageUri) || isLikelyResearchVisualNoise(candidate, imageUri)) {
      return [];
    }
    seen.add(imageUri);
    const label = candidate.caption || candidate.alt || researchSourceTitleFromInput({ uri: imageUri });
    const visual: ResearchVisualEvidence = {
      id: `${sourceId}_web_visual_${seen.size}`,
      sourceId,
      kind: inferResearchVisualKind({
        title: label,
        uri: imageUri,
        metadata: {}
      }),
      relevance: "context",
      relevanceScore: 0,
      label,
      imageUri,
      altText: candidate.alt,
      caption: candidate.caption,
      width: candidate.width,
      height: candidate.height,
      nearbyText: excerptPlainText(pageText, 500),
      location: { imageIndex: index },
      citationTargetId: `cite_${sourceId}_web_visual_${seen.size}`,
      metadata: {
        parentUrl: pageUri,
        extractedFrom: candidate.source
      }
    };
    const relevanceScore = scoreResearchVisual(visual);
    const relevance = classifyResearchVisualRelevance({ ...visual, relevanceScore }, 0.7);
    if (relevance === "noise") {
      return [];
    }
    return [{
      ...visual,
      relevance,
      relevanceScore
    }];
  });
}

function parseHtmlAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const regex = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(tag)) !== null) {
    attrs[match[1].toLowerCase()] = decodeHtmlEntities(match[2] || match[3] || match[4] || "");
  }
  return attrs;
}

function stripResearchHtmlText(value: string): string {
  return decodeHtmlEntities(value.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'");
}

function numberAttribute(value: string | undefined): number | undefined {
  const parsed = Number(String(value || "").replace(/px$/i, ""));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function absolutizeResearchUri(src: string, baseUri: string): string {
  if (!src || /^data:/i.test(src)) {
    return "";
  }
  try {
    return new URL(src, baseUri).toString();
  } catch {
    return "";
  }
}

function isLikelyResearchVisualNoise(candidate: { src: string; alt?: string; caption?: string; width?: number; height?: number }, imageUri: string): boolean {
  const text = `${candidate.src} ${candidate.alt || ""} ${candidate.caption || ""} ${imageUri}`.toLowerCase();
  if (/\b(sprite|tracking|pixel|spacer|logo|favicon|avatar|icon|badge|button|ad-|ads?|social|share|facebook|twitter|linkedin)\b/.test(text)) {
    return true;
  }
  if (candidate.width && candidate.height && candidate.width * candidate.height < 12_000) {
    return true;
  }
  return false;
}

function htmlToPlainText(raw: string): string {
  return raw
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/(p|div|section|article|header|footer|h[1-6]|li|tr)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function researchSourceTitleFromInput(input: ResearchIngestSourceInput): string {
  if (input.title?.trim()) {
    return input.title.trim();
  }
  if (input.uri) {
    try {
      const parsed = new URL(input.uri);
      const finalSegment = parsed.pathname.split("/").filter(Boolean).pop();
      return finalSegment ? decodeURIComponent(finalSegment).replace(/[-_]+/g, " ") : parsed.hostname;
    } catch {
      return input.uri;
    }
  }
  if (input.path) {
    return path.basename(input.path);
  }
  return "Research source";
}

function isResearchImageSource(input: ResearchIngestSourceInput, sourceKind: ResearchSourceKind): boolean {
  if (sourceKind === "image") {
    return true;
  }
  const candidate = `${input.mimeType || ""} ${input.path || ""} ${input.uri || ""}`.toLowerCase();
  return candidate.includes("image/") || /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(candidate);
}

async function researchImageMetadata(input: ResearchIngestSourceInput, context: ToolHandlerContext): Promise<ResearchImageMetadata> {
  let bytes: Buffer | undefined;
  if (input.path) {
    bytes = await context.workspace.readArtifactBuffer(context.run, input.path).catch(() => undefined);
  }
  if (!bytes && typeof input.content === "string" && input.content.trim()) {
    const value = input.content.includes(",") ? input.content.split(",").pop() || "" : input.content;
    bytes = Buffer.from(value, /^[A-Za-z0-9+/=\s]+$/.test(value) ? "base64" : "utf8");
  }
  if (!bytes) {
    return {};
  }
  return {
    ...imageDimensions(bytes, input.mimeType || input.path || ""),
    checksum: createHash("sha256").update(bytes).digest("hex"),
    sizeBytes: bytes.byteLength
  };
}

function imageDimensions(bytes: Buffer, hint: string): Pick<ResearchImageMetadata, "width" | "height"> {
  if (bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return {
      width: bytes.readUInt32BE(16),
      height: bytes.readUInt32BE(20)
    };
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    return jpegDimensions(bytes);
  }
  const text = /\.(svg)$/i.test(hint) || String(hint).includes("svg") ? bytes.toString("utf8", 0, Math.min(bytes.length, 2000)) : "";
  if (text) {
    const width = numberAttribute(text.match(/\bwidth=["']?([0-9.]+)/i)?.[1]);
    const height = numberAttribute(text.match(/\bheight=["']?([0-9.]+)/i)?.[1]);
    return { width, height };
  }
  return {};
}

function jpegDimensions(bytes: Buffer): Pick<ResearchImageMetadata, "width" | "height"> {
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      break;
    }
    const marker = bytes[offset + 1];
    const length = bytes.readUInt16BE(offset + 2);
    if (length < 2) {
      break;
    }
    if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf)) {
      return {
        height: bytes.readUInt16BE(offset + 5),
        width: bytes.readUInt16BE(offset + 7)
      };
    }
    offset += 2 + length;
  }
  return {};
}

function inferResearchVisualKind(input: ResearchIngestSourceInput): ResearchVisualKind {
  const explicitKind = input.metadata?.visualKind;
  if (typeof explicitKind === "string" && ["image", "chart", "diagram", "table-visual", "screenshot", "map", "figure", "other"].includes(explicitKind)) {
    return explicitKind as ResearchVisualKind;
  }
  const candidate = `${input.title || ""} ${input.path || ""} ${input.uri || ""} ${input.mimeType || ""}`.toLowerCase();
  if (/\b(chart|graph|plot|axis|trend)\b/.test(candidate)) {
    return "chart";
  }
  if (/\b(diagram|flow|architecture|schema|workflow)\b/.test(candidate)) {
    return "diagram";
  }
  if (/\b(table|matrix)\b/.test(candidate)) {
    return "table-visual";
  }
  if (/\b(screenshot|screen capture)\b/.test(candidate)) {
    return "screenshot";
  }
  if (/\b(map|geo|location)\b/.test(candidate)) {
    return "map";
  }
  return "image";
}

async function readResearchSourceBundleArtifact(pathname: string, context: ToolHandlerContext): Promise<ResearchSourceBundle> {
  const raw = await context.workspace.readArtifact(context.run, pathname);
  const parsed = JSON.parse(raw) as ResearchSourceBundle;
  if (!parsed || parsed.version !== "1.0" || !parsed.source || !Array.isArray(parsed.visuals)) {
    throw new Error(`Artifact is not a research source bundle: ${pathname}`);
  }
  return parsed;
}

async function findResearchVisual(input: ResearchAnalyzeVisualInput, context: ToolHandlerContext): Promise<ResearchVisualEvidence> {
  if (!input.bundlePath) {
    throw new Error("research.analyze-visual requires either a visual or bundlePath.");
  }
  const bundle = await readResearchSourceBundleArtifact(input.bundlePath, context);
  const visual = input.visualId
    ? bundle.visuals.find((candidate) => candidate.id === input.visualId)
    : bundle.visuals[0];
  if (!visual) {
    throw new Error(`No visual evidence found in ${input.bundlePath}.`);
  }
  return visual;
}

function classifyResearchVisualRelevance(
  visual: ResearchVisualEvidence,
  minEvidenceScore: number
): ResearchVisualRelevance {
  const score = visual.relevanceScore ?? scoreResearchVisual(visual);
  if (score >= minEvidenceScore) {
    return "evidence";
  }
  if (score < 0.25) {
    return "noise";
  }
  return "context";
}

function scoreResearchVisual(visual: ResearchVisualEvidence): number {
  const text = [
    visual.label,
    visual.summary,
    visual.caption,
    visual.altText,
    visual.nearbyText,
    visual.kind
  ].filter(Boolean).join(" ").toLowerCase();
  let score = 0.35;
  if (["chart", "diagram", "table-visual", "map", "figure"].includes(visual.kind)) {
    score += 0.25;
  }
  if (/\b(chart|graph|diagram|figure|table|map|workflow|architecture|result|finding|trend|comparison|metric|evidence)\b/.test(text)) {
    score += 0.25;
  }
  if (/\b(logo|avatar|icon|decorative|background|banner|hero)\b/.test(text)) {
    score -= 0.35;
  }
  if (visual.caption || visual.summary || visual.nearbyText) {
    score += 0.15;
  }
  return Math.max(0, Math.min(1, Number(score.toFixed(2))));
}

function excerptPlainText(content: string, maxLength: number): string {
  const normalized = content.replace(/\s+/g, " ").trim();
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength - 3).trimEnd()}...` : normalized;
}

function slugToolAsset(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "research-asset";
}

function resolveWorkspacePath(workspacePath: string, relativePath: string): string {
  if (path.isAbsolute(relativePath)) {
    throw new Error(`Artifact path escapes workspace: ${relativePath}`);
  }
  const rootPath = path.resolve(workspacePath);
  const targetPath = path.resolve(rootPath, relativePath);
  const relative = path.relative(rootPath, targetPath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Artifact path escapes workspace: ${relativePath}`);
  }
  return targetPath;
}
