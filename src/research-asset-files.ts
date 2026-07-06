import { Buffer } from "node:buffer";

export interface ResearchAssetFinding {
  text: string;
  path: string;
}

interface ZipEntry {
  path: string;
  content: Buffer;
}

const PPTX_NS = "http://schemas.openxmlformats.org/presentationml/2006/main";
const DRAWING_NS = "http://schemas.openxmlformats.org/drawingml/2006/main";
const REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

export function buildResearchInfographicSvg(input: {
  title: string;
  runId: string;
  findings: ResearchAssetFinding[];
  gaps: ResearchAssetFinding[];
  request?: string;
}): string {
  const findings = input.findings.slice(0, 5);
  const gaps = input.gaps.slice(0, 2);
  const width = 1200;
  const headerHeight = 250;
  const cardHeight = 210;
  const height = headerHeight + Math.max(3, findings.length + gaps.length + 1) * cardHeight + 160;
  const palette = ["#50e3c2", "#f7c948", "#8fb3ff", "#f59e9e", "#c9a7ff"];
  const cards = findings.map((finding, index) => infographicCard({
    index: index + 1,
    y: headerHeight + index * cardHeight,
    accent: palette[index % palette.length],
    title: `Finding ${index + 1}`,
    body: finding.text,
    citation: finding.path
  })).join("\n");
  const gapCards = (gaps.length ? gaps : [{ text: "Verify source gaps before external use.", path: "final/summary.md" }]).map((gap, index) =>
    infographicCard({
      index: findings.length + index + 1,
      y: headerHeight + (findings.length + index) * cardHeight,
      accent: "#ff6b6b",
      title: "Source Gap",
      body: gap.text,
      citation: gap.path
    })
  ).join("\n");

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title desc">`,
    "<defs>",
    "<linearGradient id=\"bg\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#09111f\"/><stop offset=\"1\" stop-color=\"#111827\"/></linearGradient>",
    "<filter id=\"softShadow\" x=\"-20%\" y=\"-20%\" width=\"140%\" height=\"140%\"><feDropShadow dx=\"0\" dy=\"18\" stdDeviation=\"18\" flood-color=\"#000\" flood-opacity=\"0.28\"/></filter>",
    "</defs>",
    `<title id="title">${escapeXml(input.title)}</title>`,
    `<desc id="desc">Generated research infographic for run ${escapeXml(input.runId)}.</desc>`,
    `<rect width="${width}" height="${height}" fill="url(#bg)"/>`,
    `<text x="72" y="92" fill="#f8fafc" font-family="Inter, Arial, sans-serif" font-size="52" font-weight="800">${escapeXml(input.title)}</text>`,
    `<text x="72" y="142" fill="#94a3b8" font-family="Inter, Arial, sans-serif" font-size="24">Run ${escapeXml(input.runId)}</text>`,
    ...(input.request ? wrapSvgText(input.request, 72, 190, 30, 76, "#cbd5e1", 22) : []),
    cards,
    gapCards,
    `<text x="72" y="${height - 72}" fill="#94a3b8" font-family="Inter, Arial, sans-serif" font-size="20">Citations are embedded as artifact paths. Inspect linked source artifacts before external publishing.</text>`,
    "</svg>"
  ].join("\n");
}

export function buildResearchSlideDeckPptx(input: {
  title: string;
  runId: string;
  findings: ResearchAssetFinding[];
  gaps: ResearchAssetFinding[];
  request?: string;
}): Buffer {
  const slides = researchDeckSlides(input);
  const entries: ZipEntry[] = [
    { path: "[Content_Types].xml", content: xmlBuffer(contentTypesXml(slides.length)) },
    { path: "_rels/.rels", content: xmlBuffer(rootRelsXml()) },
    { path: "docProps/app.xml", content: xmlBuffer(appXml(slides.length)) },
    { path: "docProps/core.xml", content: xmlBuffer(coreXml(input.title)) },
    { path: "ppt/presentation.xml", content: xmlBuffer(presentationXml(slides.length)) },
    { path: "ppt/_rels/presentation.xml.rels", content: xmlBuffer(presentationRelsXml(slides.length)) },
    ...slides.map((slide, index) => ({
      path: `ppt/slides/slide${index + 1}.xml`,
      content: xmlBuffer(slideXml(index + 1, slide.title, slide.subtitle, slide.bullets, slide.footer))
    }))
  ];
  return zipEntries(entries);
}

export function buildResearchBriefPdf(input: {
  title: string;
  runId: string;
  findings: ResearchAssetFinding[];
  gaps: ResearchAssetFinding[];
  request?: string;
}): Buffer {
  const lines = [
    input.title,
    `Run: ${input.runId}`,
    ...(input.request ? [`Request: ${input.request}`] : []),
    "",
    "Executive Summary",
    ...pdfBulletLines(input.findings.slice(0, 6)),
    "",
    "Source Gaps And Risks",
    ...pdfBulletLines((input.gaps.length ? input.gaps : [{ text: "No explicit source gaps were found in the processed artifacts.", path: "final/summary.md" }]).slice(0, 5)),
    "",
    "Sources",
    ...input.findings.slice(0, 8).map((finding) => `- ${finding.path}`)
  ].flatMap((line) => wrapPdfLine(line, 92));
  return simplePdfDocument(lines);
}

function pdfBulletLines(findings: ResearchAssetFinding[]): string[] {
  return findings.length
    ? findings.map((finding) => `- ${finding.text} [${finding.path}]`)
    : ["- No readable findings were available. [final/summary.md]"];
}

function wrapPdfLine(line: string, maxLength: number): string[] {
  const normalized = line.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return [""];
  }
  const lines: string[] = [];
  let current = "";
  for (const word of normalized.split(" ")) {
    if ((current + " " + word).trim().length > maxLength && current) {
      lines.push(current);
      current = word;
    } else {
      current = (current + " " + word).trim();
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines;
}

function simplePdfDocument(lines: string[]): Buffer {
  const linesPerPage = 54;
  const pages = chunkPdfLines(lines, linesPerPage);
  const fontObjectNumber = 3 + pages.length * 2;
  const pageObjects = pages.flatMap((pageLines, index) => {
    const pageObjectNumber = 3 + index * 2;
    const contentObjectNumber = pageObjectNumber + 1;
    const pageContent = pdfPageContent(pageLines);
    return [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontObjectNumber} 0 R >> >> /Contents ${contentObjectNumber} 0 R >>`,
      `<< /Length ${Buffer.byteLength(pageContent, "utf8")} >>\nstream\n${pageContent}\nendstream`
    ];
  });
  const pageRefs = pages.map((_page, index) => `${3 + index * 2} 0 R`).join(" ");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pageRefs}] /Count ${pages.length} >>`,
    ...pageObjects,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
  ];
  const chunks = ["%PDF-1.4\n"];
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(chunks.join(""), "utf8"));
    chunks.push(`${index + 1} 0 obj\n${object}\nendobj\n`);
  });
  const xrefOffset = Buffer.byteLength(chunks.join(""), "utf8");
  chunks.push("xref\n");
  chunks.push(`0 ${objects.length + 1}\n`);
  chunks.push("0000000000 65535 f \n");
  offsets.slice(1).forEach((offset) => {
    chunks.push(`${String(offset).padStart(10, "0")} 00000 n \n`);
  });
  chunks.push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);
  return Buffer.from(chunks.join(""), "utf8");
}

function chunkPdfLines(lines: string[], linesPerPage: number): string[][] {
  const normalized = lines.length > 0 ? lines : [""];
  const pages: string[][] = [];
  for (let index = 0; index < normalized.length; index += linesPerPage) {
    pages.push(normalized.slice(index, index + linesPerPage));
  }
  return pages.length > 0 ? pages : [[""]];
}

function pdfPageContent(lines: string[]): string {
  return lines.map((line, index) => {
    const y = 760 - index * 13;
    return `BT /F1 10 Tf 54 ${y} Td (${escapePdfText(line)}) Tj ET`;
  }).join("\n");
}

function escapePdfText(value: string): string {
  return value.replace(/[\\()]/g, (match) => `\\${match}`).replace(/[^\x09\x0a\x0d\x20-\x7e]/g, "?");
}

function researchDeckSlides(input: {
  title: string;
  runId: string;
  findings: ResearchAssetFinding[];
  gaps: ResearchAssetFinding[];
  request?: string;
}): Array<{ title: string; subtitle?: string; bullets: string[]; footer?: string }> {
  const findings = input.findings.slice(0, 6);
  const gaps = input.gaps.slice(0, 3);
  const openingBullets = [
    input.request ? `Request: ${input.request}` : "Generated from processed research corpus artifacts.",
    `Run: ${input.runId}`,
    "Keep citations with each claim during editing."
  ];
  const slides = [
    {
      title: input.title,
      subtitle: "Editable research presentation",
      bullets: openingBullets,
      footer: "Generated by Aegis"
    },
    ...findings.slice(0, 5).map((finding, index) => ({
      title: `Finding ${index + 1}`,
      bullets: [finding.text, `Citation: ${finding.path}`],
      footer: finding.path
    })),
    {
      title: "Open Questions",
      bullets: gaps.length
        ? gaps.map((gap) => `${gap.text} Citation: ${gap.path}`)
        : ["No explicit source gaps were found in the processed artifacts.", "Verify claims against source material before external use."],
      footer: gaps[0]?.path || "final/summary.md"
    }
  ];
  return slides;
}

function contentTypesXml(slideCount: number): string {
  const slideOverrides = Array.from({ length: slideCount }, (_unused, index) =>
    `<Override PartName="/ppt/slides/slide${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
  ).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  ${slideOverrides}
</Types>`;
}

function rootRelsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;
}

function appXml(slideCount: number): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
  <Application>Aegis</Application>
  <PresentationFormat>On-screen Show (16:9)</PresentationFormat>
  <Slides>${slideCount}</Slides>
</Properties>`;
}

function coreXml(title: string): string {
  const created = new Date().toISOString();
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${escapeXml(title)}</dc:title>
  <dc:creator>Aegis</dc:creator>
  <cp:lastModifiedBy>Aegis</cp:lastModifiedBy>
  <dcterms:created xsi:type="dcterms:W3CDTF">${created}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${created}</dcterms:modified>
</cp:coreProperties>`;
}

function presentationXml(slideCount: number): string {
  const slideIds = Array.from({ length: slideCount }, (_unused, index) =>
    `<p:sldId id="${256 + index}" r:id="rId${index + 1}"/>`
  ).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:p="${PPTX_NS}" xmlns:a="${DRAWING_NS}" xmlns:r="${REL_NS}">
  <p:sldIdLst>${slideIds}</p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000" type="wide"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`;
}

function presentationRelsXml(slideCount: number): string {
  const slideRels = Array.from({ length: slideCount }, (_unused, index) =>
    `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${index + 1}.xml"/>`
  ).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${slideRels}</Relationships>`;
}

function slideXml(index: number, title: string, subtitle: string | undefined, bullets: string[], footer?: string): string {
  const shapes = [
    pptTextShape(2, 640000, 500000, 10800000, 780000, title, 36, true, "F8FAFC"),
    ...(subtitle ? [pptTextShape(3, 680000, 1230000, 9400000, 420000, subtitle, 18, false, "94A3B8")] : []),
    pptBulletShape(4, 780000, 1840000, 10400000, 3600000, bullets.slice(0, 6)),
    pptTextShape(5, 780000, 6150000, 10400000, 300000, footer || `Slide ${index}`, 10, false, "64748B")
  ].join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:p="${PPTX_NS}" xmlns:a="${DRAWING_NS}" xmlns:r="${REL_NS}">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="0B1020"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      ${shapes}
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;
}

function pptTextShape(id: number, x: number, y: number, cx: number, cy: number, text: string, size: number, bold: boolean, color: string): string {
  return `<p:sp>
    <p:nvSpPr><p:cNvPr id="${id}" name="Text ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
    <p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>
    <p:txBody><a:bodyPr wrap="square"/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="${size * 100}"${bold ? " b=\"1\"" : ""}><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></a:rPr><a:t>${escapeXml(shorten(text, 180))}</a:t></a:r><a:endParaRPr lang="en-US" sz="${size * 100}"/></a:p></p:txBody>
  </p:sp>`;
}

function pptBulletShape(id: number, x: number, y: number, cx: number, cy: number, bullets: string[]): string {
  const paragraphs = bullets.map((bullet) =>
    `<a:p><a:pPr marL="285750" indent="-171450"><a:buChar char="&#8226;"/></a:pPr><a:r><a:rPr lang="en-US" sz="1800"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:rPr><a:t>${escapeXml(shorten(bullet, 260))}</a:t></a:r><a:endParaRPr lang="en-US" sz="1800"/></a:p>`
  ).join("");
  return `<p:sp>
    <p:nvSpPr><p:cNvPr id="${id}" name="Bullets ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
    <p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="roundRect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="111827"/></a:solidFill><a:ln w="12700"><a:solidFill><a:srgbClr val="334155"/></a:solidFill></a:ln></p:spPr>
    <p:txBody><a:bodyPr wrap="square" lIns="260000" tIns="220000" rIns="260000" bIns="220000"/><a:lstStyle/>${paragraphs}</p:txBody>
  </p:sp>`;
}

function infographicCard(input: { index: number; y: number; accent: string; title: string; body: string; citation: string }): string {
  const y = input.y + 24;
  return [
    `<g filter="url(#softShadow)">`,
    `<rect x="72" y="${y}" width="1056" height="170" rx="28" fill="#111827" stroke="#263447"/>`,
    `<rect x="72" y="${y}" width="14" height="170" rx="7" fill="${input.accent}"/>`,
    `<circle cx="142" cy="${y + 62}" r="34" fill="${input.accent}" opacity="0.92"/>`,
    `<text x="142" y="${y + 72}" fill="#07111f" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="30" font-weight="800">${input.index}</text>`,
    `<text x="202" y="${y + 54}" fill="#f8fafc" font-family="Inter, Arial, sans-serif" font-size="28" font-weight="750">${escapeXml(input.title)}</text>`,
    ...wrapSvgText(input.body, 202, y + 94, 30, 72, "#dbeafe", 21),
    `<text x="202" y="${y + 146}" fill="#94a3b8" font-family="Inter, Arial, sans-serif" font-size="17">${escapeXml(`Source: ${input.citation}`)}</text>`,
    "</g>"
  ].join("\n");
}

function wrapSvgText(text: string, x: number, y: number, lineHeight: number, maxChars: number, fill: string, size: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxChars && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines.slice(0, 2).map((line, index) =>
    `<text x="${x}" y="${y + index * lineHeight}" fill="${fill}" font-family="Inter, Arial, sans-serif" font-size="${size}">${escapeXml(index === 1 && lines.length > 2 ? `${line}...` : line)}</text>`
  );
}

function zipEntries(entries: ZipEntry[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.path, "utf8");
    const content = entry.content;
    const crc = crc32(content);
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(content.length, 18);
    local.writeUInt32LE(content.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    name.copy(local, 30);
    localParts.push(local, content);

    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(content.length, 20);
    central.writeUInt32LE(content.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);
    centralParts.push(central);
    offset += local.length + content.length;
  }
  const central = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, central, end]);
}

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC32_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const CRC32_TABLE = Array.from({ length: 256 }, (_unused, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  return value >>> 0;
});

function xmlBuffer(value: string): Buffer {
  return Buffer.from(value.trim(), "utf8");
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function shorten(value: string, maxLength: number): string {
  const normalized = value.replace(/\[[^\]]+\]\([^)]+\)/g, "").replace(/\s+/g, " ").trim();
  return normalized.length <= maxLength ? normalized : `${normalized.slice(0, maxLength - 3).trim()}...`;
}
