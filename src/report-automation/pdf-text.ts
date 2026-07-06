import { inflateRawSync, inflateSync } from "node:zlib";

export function extractPdfTextFromBuffer(bytes: Buffer): string {
  const raw = bytes.toString("latin1");
  const extractedPages = extractPdfPageTexts(raw);
  return extractedPages.length > 0
    ? extractedPages.map((page) => page.text).filter(Boolean).join("\n\n")
    : extractBasicPdfText(raw);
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
  const resources = extractPdfPageResources(pageObject, objects);
  const fontSection = resources.match(/\/Font\s*<<([\s\S]*?)>>/) ?? pageObject.match(/\/Font\s*<<([\s\S]*?)>>/);
  if (!fontSection) {
    return fontMaps;
  }
  const fontTable = resolvePdfReferenceSection(fontSection[1] || "", objects);
  for (const match of fontTable.matchAll(/\/([A-Za-z0-9_.-]+)\s+(\d+)\s+\d+\s+R\b/g)) {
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

function extractPdfPageResources(pageObject: string, objects: Map<number, string>): string {
  const direct = pageObject.match(/\/Resources\s*<<(?:[\s\S]*?)>>/);
  if (direct) {
    return direct[0] || "";
  }
  const referenced = pageObject.match(/\/Resources\s+(\d+)\s+\d+\s+R\b/);
  if (referenced) {
    return objects.get(Number(referenced[1])) || "";
  }
  const parent = pageObject.match(/\/Parent\s+(\d+)\s+\d+\s+R\b/);
  if (parent) {
    return extractPdfPageResources(objects.get(Number(parent[1])) || "", objects);
  }
  return "";
}

function resolvePdfReferenceSection(value: string, objects: Map<number, string>): string {
  const referenced = value.match(/^\s*(\d+)\s+\d+\s+R\s*$/);
  return referenced ? objects.get(Number(referenced[1])) || value : value;
}

function extractPdfObjectText(object: string, fontMaps: Map<string, Map<string, string>>): string {
  const streams = extractPdfDecodedStreams(object);
  if (streams.length === 0) {
    return extractBasicPdfText(object);
  }
  return streams.map((stream) => extractPdfTextFromContentStream(stream, fontMaps)).filter(Boolean).join(" ");
}

function extractPdfTextFromContentStream(stream: string, fontMaps: Map<string, string> | Map<string, Map<string, string>>): string {
  let currentFont = "";
  const parts: string[] = [];
  const tokenPattern = /\/([A-Za-z0-9_.-]+)\s+[-+]?(?:\d+\.?\d*|\.\d+)\s+Tf|<([0-9A-Fa-f]+)>\s*Tj|\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj|\[([\s\S]*?)\]\s*TJ/g;
  for (const match of stream.matchAll(tokenPattern)) {
    if (match[1]) {
      currentFont = match[1];
      continue;
    }
    const cmap = fontMaps instanceof Map ? fontMaps.get(currentFont) as Map<string, string> | undefined : undefined;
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
  const textRegions = [raw, ...extractPdfDecodedStreams(raw)];
  const literalStrings = textRegions.flatMap((region) => Array.from(region.matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)/g)))
    .map((match) => decodePdfLiteralString(match[1] || ""))
    .filter((value) => /[A-Za-z0-9]/.test(value));
  const hexStrings = textRegions.flatMap((region) => Array.from(region.matchAll(/<([0-9A-Fa-f]{4,})>/g)))
    .map((match) => decodePdfHexString(match[1] || ""))
    .filter((value) => /[A-Za-z0-9]/.test(value));
  return [...literalStrings, ...hexStrings].join(" ").replace(/\s+/g, " ").trim();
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
    for (const match of (section[1] || "").matchAll(/<([0-9A-Fa-f]+)>\s+<([0-9A-Fa-f]+)>\s+\[([\s\S]*?)\]/g)) {
      const start = parseInt(match[1], 16);
      const end = parseInt(match[2], 16);
      const destinations = Array.from((match[3] || "").matchAll(/<([0-9A-Fa-f]+)>/g)).map((item) => item[1] || "");
      for (let index = 0; index < destinations.length && start + index <= end && index < 4096; index += 1) {
        cmap.set(normalizePdfCMapCode((start + index).toString(16)), decodePdfUnicodeHex(destinations[index]!));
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
