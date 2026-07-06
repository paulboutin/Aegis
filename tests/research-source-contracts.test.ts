import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import {
  researchCitationTargetSchema,
  researchSourceBundleSchema,
  researchVisualEvidenceSchema
} from "../src/shared/contracts";

test("research source routes own metadata, search, and preview endpoints", async () => {
  const routeSource = await fs.readFile(path.resolve(process.cwd(), "src/api/routes/research-sources.ts"), "utf8");

  assert.match(routeSource, /method === "POST"[\s\S]*segments\[0\] === "research"[\s\S]*segments\[1\] === "source-metadata"/);
  assert.match(routeSource, /method === "POST"[\s\S]*segments\[0\] === "research"[\s\S]*segments\[1\] === "source-search"/);
  assert.match(routeSource, /method === "POST"[\s\S]*segments\[0\] === "research"[\s\S]*segments\[1\] === "source-preview"/);
});

test("research source bundle contract supports text, visual evidence, and citation targets", () => {
  const bundle = researchSourceBundleSchema.parse({
    version: "1.0",
    id: "bundle_web_recursive_ai",
    projectId: "project_research",
    conversationId: "conv_research",
    source: {
      id: "source_article",
      kind: "web",
      title: "Recursive AI article",
      uri: "https://example.com/recursive-ai"
    },
    textBlocks: [
      {
        id: "block_intro",
        sourceId: "source_article",
        kind: "paragraph",
        text: "Recursive workflows are being applied to long-context reasoning.",
        citationTargetId: "cite_article_intro",
        location: { blockIndex: 0 }
      }
    ],
    tables: [
      {
        id: "table_results",
        sourceId: "source_article",
        label: "Benchmark results",
        columns: ["Method", "Accuracy"],
        rows: [["Recursive", "82%"]],
        citationTargetId: "cite_article_table",
        location: { blockIndex: 3 }
      }
    ],
    visuals: [
      {
        id: "visual_flow",
        sourceId: "source_article",
        kind: "diagram",
        relevance: "evidence",
        relevanceScore: 0.92,
        label: "Recursive workflow diagram",
        summary: "A loop diagram showing model output being evaluated and fed into a next attempt.",
        imageUri: "https://example.com/assets/recursive-flow.png",
        mimeType: "image/png",
        width: 1280,
        height: 720,
        altText: "Recursive improvement workflow",
        caption: "Recursive workflow diagram",
        nearbyText: "The system repeats generation, evaluation, and revision.",
        citationTargetId: "cite_visual_flow",
        location: {
          imageIndex: 0,
          coordinates: { x: 10, y: 20, width: 80, height: 40, unit: "percent" }
        }
      }
    ],
    citationTargets: [
      {
        id: "cite_article_intro",
        kind: "original-url",
        sourceId: "source_article",
        label: "Recursive AI article",
        uri: "https://example.com/recursive-ai",
        location: { blockIndex: 0 }
      },
      {
        id: "cite_article_table",
        kind: "original-url",
        sourceId: "source_article",
        label: "Benchmark results",
        uri: "https://example.com/recursive-ai",
        location: { blockIndex: 3 }
      },
      {
        id: "cite_visual_flow",
        kind: "extracted-image",
        sourceId: "visual_flow",
        parentSourceId: "source_article",
        label: "Recursive workflow diagram",
        uri: "https://example.com/assets/recursive-flow.png",
        location: { imageIndex: 0 }
      }
    ],
    createdAt: "2026-05-13T22:00:00.000Z"
  });

  assert.equal(bundle.visuals[0]?.relevance, "evidence");
  assert.equal(bundle.citationTargets[2]?.kind, "extracted-image");
  assert.equal(bundle.textBlocks[0]?.metadata && Object.keys(bundle.textBlocks[0].metadata).length, 0);
});

test("research visual evidence validates relevance bounds and location metadata", () => {
  assert.throws(
    () => researchVisualEvidenceSchema.parse({
      id: "visual_noise",
      sourceId: "source_doc",
      kind: "image",
      relevance: "noise",
      relevanceScore: 1.4,
      citationTargetId: "cite_noise"
    }),
    /Too big|less than or equal/
  );

  const citation = researchCitationTargetSchema.parse({
    id: "cite_pdf_chart",
    kind: "page",
    sourceId: "source_pdf",
    label: "PDF chart on page 7",
    path: "uploads/report.pdf",
    location: {
      pageNumber: 7,
      coordinates: { x: 72, y: 128, width: 360, height: 240, unit: "pt" }
    }
  });

  assert.equal(citation.location?.pageNumber, 7);
});
