import path from "node:path";

import {
  extensionFromImageMimeType,
  generateImageWithConfiguredAdapter,
  type ImageGenerationFormat
} from "../image-generation";
import {
  generatePresentationWithConfiguredAdapter
} from "../presentation-generation";
import { buildResearchBriefPdf, buildResearchInfographicSvg, buildResearchSlideDeckPptx } from "../research-asset-files";
import type { RunRecord } from "../shared/types";
import type { ToolHandlerContext, ToolManifest } from "./index";

interface ToolRegistryLike {
  register<Input, Output>(tool: ToolManifest<Input, Output>): void;
}

export interface ResearchAssetCreateInput {
  type: "brief" | "pdf-brief" | "qa-sheet" | "study-guide" | "slide-outline" | "infographic" | "draft-article";
  request?: string;
  sourcePaths?: string[];
  outputPath?: string;
}

export interface ResearchAssetCreateOutput {
  path: string;
  type: ResearchAssetCreateInput["type"];
  title: string;
  bytes: number;
  sourcePaths: string[];
}

export interface MediaGenerateImageInput {
  prompt: string;
  outputPath?: string;
  provider?: string;
  model?: string;
  size?: string;
  format?: ImageGenerationFormat;
  quality?: string;
  style?: string;
  seed?: number;
  adapterCommand?: string[];
  metadata?: Record<string, unknown>;
}

export interface MediaGenerateImageOutput {
  path: string;
  mimeType: string;
  bytes: number;
  provider?: string;
  model?: string;
  revisedPrompt?: string;
}

export interface MediaGeneratePresentationInput {
  prompt: string;
  outputPath?: string;
  provider?: string;
  model?: string;
  slideCount?: number;
  theme?: string;
  adapterCommand?: string[];
  metadata?: Record<string, unknown>;
}

export interface MediaGeneratePresentationOutput {
  path: string;
  mimeType: string;
  bytes: number;
  provider?: string;
  model?: string;
  revisedPrompt?: string;
}

export function registerMediaResearchAssetTools(registry: ToolRegistryLike): void {
  registry.register<MediaGenerateImageInput, MediaGenerateImageOutput>({
    id: "media.generate-image",
    actionType: "workspace-write",
    requiredAllowlist: ["model:image-generate", "filesystem:workspace-write"],
    description: "Generate a real raster image asset through a configured provider/model image-generation adapter.",
    target: (input) => input.outputPath ?? input.prompt.slice(0, 80),
    describeResult: (result) => `${result.path} (${result.mimeType}, ${result.bytes} byte(s))`,
    handler: async (input, context) => generateMediaImageArtifact(input, context)
  });

  registry.register<MediaGeneratePresentationInput, MediaGeneratePresentationOutput>({
    id: "media.generate-presentation",
    actionType: "workspace-write",
    requiredAllowlist: ["model:presentation-generate", "filesystem:workspace-write"],
    description: "Generate a real editable PPTX deck through a configured provider/model presentation-generation adapter.",
    target: (input) => input.outputPath ?? input.prompt.slice(0, 80),
    describeResult: (result) => `${result.path} (${result.bytes} byte(s))`,
    handler: async (input, context) => generateMediaPresentationArtifact(input, context)
  });

  registry.register<ResearchAssetCreateInput, ResearchAssetCreateOutput>({
    id: "research.create-asset",
    actionType: "workspace-write",
    requiredAllowlist: ["workspace-write"],
    description: "Create a reusable research asset such as a brief, Q&A sheet, study guide, editable PowerPoint deck, visual infographic, or draft article from run artifacts.",
    target: (input, context) => `${context.run.id}:${input.type}`,
    describeResult: (result) => `${result.type}:${result.path}`,
    handler: async (input, context) => createResearchAssetArtifact(input, context)
  });
}

async function generateMediaImageArtifact(
  input: MediaGenerateImageInput,
  context: ToolHandlerContext
): Promise<MediaGenerateImageOutput> {
  const format = input.format ?? "png";
  const result = await generateImageWithConfiguredAdapter({
    prompt: input.prompt,
    provider: input.provider,
    model: input.model,
    size: input.size,
    format,
    quality: input.quality,
    style: input.style,
    seed: input.seed,
    metadata: input.metadata
  }, {
    adapterCommand: input.adapterCommand
  });
  const extension = extensionFromImageMimeType(result.mimeType);
  const outputPath = input.outputPath || path.posix.join(
    "generated-media",
    `${new Date().toISOString().replace(/[:.]/g, "-")}-${slugToolAsset(input.prompt.slice(0, 80) || "generated-image")}.${extension}`
  );
  await context.workspace.writeBinaryArtifact(context.run, outputPath, result.image);
  return {
    path: outputPath,
    mimeType: result.mimeType,
    bytes: result.image.byteLength,
    provider: result.provider,
    model: result.model,
    revisedPrompt: result.revisedPrompt
  };
}

async function generateMediaPresentationArtifact(
  input: MediaGeneratePresentationInput,
  context: ToolHandlerContext
): Promise<MediaGeneratePresentationOutput> {
  const result = await generatePresentationWithConfiguredAdapter({
    prompt: input.prompt,
    provider: input.provider,
    model: input.model,
    slideCount: input.slideCount,
    format: "pptx",
    theme: input.theme,
    metadata: input.metadata
  }, {
    adapterCommand: input.adapterCommand
  });
  const outputPath = input.outputPath || path.posix.join(
    "generated-media",
    `${new Date().toISOString().replace(/[:.]/g, "-")}-${slugToolAsset(input.prompt.slice(0, 80) || "generated-presentation")}.pptx`
  );
  await context.workspace.writeBinaryArtifact(context.run, outputPath, result.content);
  return {
    path: outputPath,
    mimeType: result.mimeType,
    bytes: result.content.byteLength,
    provider: result.provider,
    model: result.model,
    revisedPrompt: result.revisedPrompt
  };
}

async function createResearchAssetArtifact(
  input: ResearchAssetCreateInput,
  context: ToolHandlerContext
): Promise<ResearchAssetCreateOutput> {
  const sourcePaths = input.sourcePaths && input.sourcePaths.length > 0
    ? input.sourcePaths
    : await defaultResearchAssetSourcePaths(context);
  const sources = await Promise.all(sourcePaths.map(async (sourcePath) => ({
    path: sourcePath,
    content: await context.workspace.readArtifact(context.run, sourcePath).catch(() => "")
  })));
  const usableSources = sources.filter((source) => source.content.trim().length > 0);
  const title = researchToolAssetTitle(input.type);
  const directory = researchToolAssetDirectory(input.type);
  const asset = renderResearchToolAsset(input.type, title, context.run, usableSources, input.request);
  const outputPath = input.outputPath || path.posix.join(
    directory,
    `${new Date().toISOString().replace(/[:.]/g, "-")}-${slugToolAsset(title)}.${asset.extension}`
  );
  if (Buffer.isBuffer(asset.content)) {
    await context.workspace.writeBinaryArtifact(context.run, outputPath, asset.content);
  } else {
    await context.workspace.writeArtifact(context.run, outputPath, `${asset.content.trim()}\n`);
  }
  return {
    path: outputPath,
    type: input.type,
    title,
    bytes: Buffer.isBuffer(asset.content) ? asset.content.byteLength : Buffer.byteLength(`${asset.content.trim()}\n`, "utf8"),
    sourcePaths: usableSources.map((source) => source.path)
  };
}

async function defaultResearchAssetSourcePaths(context: ToolHandlerContext): Promise<string[]> {
  const artifactPaths = await context.workspace.listArtifacts(context.run);
  const preferred = ["final/summary.md", "research/memo.md", "research/evidence-log.md", "reviews/citation-review.md", "reviews/review.md"];
  const readable = artifactPaths.filter((artifactPath) =>
    isTextLikeToolArtifact(artifactPath) &&
    !artifactPath.endsWith(".json") &&
    !artifactPath.startsWith("tasks/") &&
    !artifactPath.startsWith("task-sessions/") &&
    !artifactPath.startsWith("sessions/") &&
    !artifactPath.startsWith("logs/") &&
    artifactPath !== "workflow.json" &&
    artifactPath !== "manifest.json"
  );
  return preferred.filter((artifactPath) => readable.includes(artifactPath))
    .concat(readable.filter((artifactPath) => !preferred.includes(artifactPath)).slice(0, 8))
    .slice(0, 12);
}

function renderResearchToolAsset(
  type: ResearchAssetCreateInput["type"],
  title: string,
  run: RunRecord,
  sources: Array<{ path: string; content: string }>,
  request?: string
): { extension: "md" | "pptx" | "svg" | "pdf"; content: string | Buffer } {
  const findings = researchToolFindings(sources, 10);
  const gaps = findings.filter((finding) => /(gap|missing|weak|unclear|verify|verification|limitation|risk)/i.test(finding.text)).slice(0, 6);
  const sourceList = sources.length
    ? sources.map((source) => `- [${source.path.split("/").pop() || source.path}](artifact:${source.path})`).join("\n")
    : "- No readable source artifacts were available.";
  const requestLines = request ? ["", `User request: ${request.trim()}`, ""] : [];
  const commonHeader = [`# ${title}`, "", `Generated: ${new Date().toISOString()}`, `Run: ${run.id}`, ...requestLines];
  if (type === "qa-sheet") {
    return markdownResearchToolAsset([...commonHeader, "## Q&A", ...researchToolQuestions(findings, gaps), "", "## Sources", sourceList].join("\n"));
  }
  if (type === "study-guide") {
    return markdownResearchToolAsset([
      ...commonHeader,
      "## Key Ideas",
      ...researchToolBullets(findings, 6),
      "",
      "## Terms And Concepts",
      ...researchToolTerms(findings),
      "",
      "## Review Questions",
      ...researchToolQuestionPrompts(findings, gaps).map((question) => `- ${question}`),
      "",
      "## Watchouts",
      ...(gaps.length ? researchToolBullets(gaps, 6) : ["- No explicit source gaps were found. [summary](artifact:final/summary.md)"]),
      "",
      "## Sources",
      sourceList
    ].join("\n"));
  }
  if (type === "slide-outline") {
    return {
      extension: "pptx",
      content: buildResearchSlideDeckPptx({
        title,
        runId: run.id,
        findings,
        gaps,
        request
      })
    };
  }
  if (type === "pdf-brief") {
    return {
      extension: "pdf",
      content: buildResearchBriefPdf({
        title,
        runId: run.id,
        findings,
        gaps,
        request
      })
    };
  }
  if (type === "infographic") {
    return {
      extension: "svg",
      content: buildResearchInfographicSvg({
        title,
        runId: run.id,
        findings,
        gaps,
        request
      })
    };
  }
  if (type === "draft-article") {
    return markdownResearchToolAsset([...commonHeader, "## Suggested Headline", researchToolHeadline(findings), "", "## Draft", ...researchToolArticle(findings, gaps), "", "## Sources", sourceList].join("\n"));
  }
  return markdownResearchToolAsset([...commonHeader, "## Executive Summary", ...researchToolBullets(findings, 4), "", "## Source Gaps And Risks", ...(gaps.length ? researchToolBullets(gaps, 6) : ["- No explicit source gaps were found. [summary](artifact:final/summary.md)"]), "", "## Sources", sourceList].join("\n"));
}

function markdownResearchToolAsset(content: string): { extension: "md"; content: string } {
  return {
    extension: "md",
    content
  };
}

function researchToolFindings(sources: Array<{ path: string; content: string }>, limit: number): Array<{ text: string; path: string }> {
  const seen = new Set<string>();
  const findings: Array<{ text: string; path: string }> = [];
  for (const source of sources) {
    for (const line of source.content.split(/\r?\n/)) {
      const text = line.trim().replace(/^[-*]\s+/, "").replace(/^\d+\.\s+/, "").trim();
      const key = text.toLowerCase().replace(/[^a-z0-9]+/g, " ").slice(0, 120);
      if (text.length > 24 && !seen.has(key)) {
        seen.add(key);
        findings.push({ text, path: source.path });
      }
      if (findings.length >= limit) {
        return findings;
      }
    }
  }
  return findings;
}

function researchToolBullets(items: Array<{ text: string; path: string }>, limit: number): string[] {
  const selected = items.slice(0, limit);
  return selected.length
    ? selected.map((item) => `- ${item.text} [source](artifact:${item.path})`)
    : ["- No processed findings were available. [summary](artifact:final/summary.md)"];
}

function researchToolQuestions(findings: Array<{ text: string; path: string }>, gaps: Array<{ text: string; path: string }>): string[] {
  const selected = findings.slice(0, 8);
  const lines = selected.flatMap((finding, index) => [
    `### ${index + 1}. ${researchToolQuestionFromFinding(finding.text)}`,
    "",
    `**Answer:** ${finding.text} [source](artifact:${finding.path})`,
    "",
    "**Source strength:** Medium; generated from processed corpus artifacts and should be verified before external use.",
    ""
  ]);
  if (gaps[0]) {
    lines.push("### Source gap", "", `**Answer:** ${gaps[0].text} [source](artifact:${gaps[0].path})`, "", "**Source strength:** Low until the gap is resolved.", "");
  }
  return lines.length ? lines : ["### What does this corpus say overall?", "", "Not enough processed findings were available. [summary](artifact:final/summary.md)", ""];
}

function researchToolQuestionPrompts(findings: Array<{ text: string; path: string }>, gaps: Array<{ text: string; path: string }>): string[] {
  const prompts = findings.slice(0, 8).map((finding) => `${researchToolQuestionFromFinding(finding.text)} [source](artifact:${finding.path})`);
  if (gaps[0]) {
    prompts.push(`Which source gap should be filled first? [source](artifact:${gaps[0].path})`);
  }
  return prompts.length ? prompts : ["What does this corpus say overall? [summary](artifact:final/summary.md)"];
}

function researchToolQuestionFromFinding(text: string): string {
  const cleaned = text.replace(/\[[^\]]+\]\([^)]+\)/g, "").replace(/[.;:]+$/, "").trim();
  return cleaned.length > 80
    ? `What evidence supports ${cleaned.slice(0, 76).trim()}...?`
    : `What evidence supports ${cleaned}?`;
}

function researchToolTerms(findings: Array<{ text: string; path: string }>): string[] {
  const terms = new Set<string>();
  findings.forEach((finding) => {
    finding.text.match(/\b[A-Z][A-Za-z0-9]+(?:\s+[A-Z][A-Za-z0-9]+){0,3}\b/g)?.forEach((term) => {
      if (term.length > 4 && !/^(Final Summary|Outcome|Source|Sources|Research|Generated)$/.test(term)) {
        terms.add(term);
      }
    });
  });
  const selected = Array.from(terms).slice(0, 8);
  return selected.length
    ? selected.map((term) => `- **${term}**: Review the cited source context before using this term externally. [summary](artifact:final/summary.md)`)
    : ["- No high-confidence terms were extracted from the processed artifacts. [summary](artifact:final/summary.md)"];
}

function researchToolSlides(findings: Array<{ text: string; path: string }>, gaps: Array<{ text: string; path: string }>): string[] {
  return [
    "## Slide 1: Research Overview",
    "- Main point: Frame the corpus and the key question. [summary](artifact:final/summary.md)",
    "",
    ...findings.slice(0, 5).flatMap((finding, index) => [`## Slide ${index + 2}: Finding ${index + 1}`, `- Main point: ${finding.text} [source](artifact:${finding.path})`, "- Speaker note: Keep this claim tied to the cited source.", ""]),
    "## Final Slide: Open Questions",
    gaps[0] ? `- Main point: ${gaps[0].text} [source](artifact:${gaps[0].path})` : "- Main point: Identify follow-up research needs. [summary](artifact:final/summary.md)"
  ];
}

function researchToolInfographicPanels(findings: Array<{ text: string; path: string }>, gaps: Array<{ text: string; path: string }>): string[] {
  return findings.slice(0, 5).flatMap((finding, index) => [`### Panel ${index + 1}`, `- Claim: ${finding.text} [source](artifact:${finding.path})`, "- Visual: icon card with a short citation footnote.", ""]).concat([
    "### Caveat Panel",
    gaps[0] ? `- Caveat: ${gaps[0].text} [source](artifact:${gaps[0].path})` : "- Caveat: Verify claims before external use. [summary](artifact:final/summary.md)"
  ]);
}

function researchToolArticle(findings: Array<{ text: string; path: string }>, gaps: Array<{ text: string; path: string }>): string[] {
  return [
    "### Lead",
    findings[0] ? `The corpus points to a clear takeaway: ${findings[0].text} [source](artifact:${findings[0].path})` : "The corpus needs more processed findings before a strong article can be drafted. [summary](artifact:final/summary.md)",
    "",
    "### Body",
    ...findings.slice(1, 5).flatMap((finding) => [`${finding.text} [source](artifact:${finding.path})`, ""]),
    "### Caveat",
    gaps[0] ? `A visible caveat remains: ${gaps[0].text} [source](artifact:${gaps[0].path})` : "A final editorial pass should verify the cited claims before publishing. [summary](artifact:final/summary.md)"
  ];
}

function researchToolHeadline(findings: Array<{ text: string; path: string }>): string {
  return findings[0] ? findings[0].text.replace(/\[[^\]]+\]\([^)]+\)/g, "").slice(0, 96) : "What the Research Corpus Shows";
}

function researchToolAssetTitle(type: ResearchAssetCreateInput["type"]): string {
  return type === "qa-sheet" ? "Research Q&A Sheet"
      : type === "study-guide" ? "Research Study Guide"
      : type === "slide-outline" ? "Research Slide Deck"
        : type === "pdf-brief" ? "Research PDF Brief"
        : type === "infographic" ? "Research Infographic"
          : type === "draft-article" ? "Draft Article"
            : "Research Brief";
}

function researchToolAssetDirectory(type: ResearchAssetCreateInput["type"]): string {
  return type === "qa-sheet" ? "qa"
    : type === "study-guide" ? "guides"
      : type === "slide-outline" ? "decks"
      : type === "pdf-brief" ? "pdf"
        : type === "infographic" ? "infographics"
          : type === "draft-article" ? "articles"
            : "briefs";
}

function slugToolAsset(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "research-asset";
}

function isTextLikeToolArtifact(pathname: string): boolean {
  return !/\.(png|jpe?g|gif|webp|avif|svg|pptx|docx|xlsx|pdf|zip|gz|tar|sqlite|db)$/i.test(pathname);
}
