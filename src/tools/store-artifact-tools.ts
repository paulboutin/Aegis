import fs from "node:fs/promises";
import path from "node:path";

import type { ToolHandlerContext, ToolManifest } from "./index";

interface ToolRegistryLike {
  register<Input, Output>(tool: ToolManifest<Input, Output>): void;
}

export interface StoreGetInput {
  namespace: string;
  key: string;
}

export interface StoreGetOutput {
  namespace: string;
  key: string;
  value: unknown;
  found: boolean;
}

export interface StoreSetInput {
  namespace: string;
  key: string;
  value: unknown;
  ttl?: number;
  ttlSeconds?: number;
}

export interface StoreSetOutput {
  namespace: string;
  key: string;
  artifactPath: string;
  expiresAt?: string;
}

export interface StoreDeleteInput {
  namespace: string;
  key: string;
}

export interface StoreDeleteOutput {
  namespace: string;
  key: string;
  deleted: boolean;
}

export interface StoreListInput {
  namespace: string;
  prefix?: string;
}

export interface StoreListOutput {
  namespace: string;
  keys: string[];
}

export interface ArtifactReadInput {
  path: string;
  format?: "text" | "json";
}

export interface ArtifactReadOutput {
  path: string;
  content: unknown;
  format: "text" | "json";
}

export interface ArtifactWriteInput {
  path: string;
  content: unknown;
  format?: "text" | "json" | "markdown";
}

export interface ArtifactWriteOutput {
  path: string;
  bytes: number;
}

export interface ArtifactAppendInput {
  path: string;
  content: string;
}

export interface ArtifactAppendOutput {
  path: string;
  bytes: number;
}

export interface ArtifactConvertInput {
  inputPath: string;
  outputPath: string;
  outputFormat: "text" | "json" | "markdown";
}

export interface ArtifactConvertOutput {
  inputPath: string;
  outputPath: string;
  outputFormat: "text" | "json" | "markdown";
}

export function registerStoreArtifactTools(registry: ToolRegistryLike): void {
  registry.register<StoreGetInput, StoreGetOutput>({
    id: "store.get",
    actionType: "filesystem-read",
    requiredAllowlist: ["store:read", "filesystem:read"],
    description: "Read a namespaced workflow storage value from the run workspace.",
    target: (input) => `${input.namespace}/${input.key}`,
    describeResult: (result) => result.found ? "found" : "missing",
    handler: async (input, context) => readStoreValue(input, context)
  });

  registry.register<StoreSetInput, StoreSetOutput>({
    id: "store.set",
    actionType: "workspace-write",
    requiredAllowlist: ["store:write", "filesystem:workspace-write"],
    description: "Write a namespaced workflow storage value into the run workspace.",
    target: (input) => `${input.namespace}/${input.key}`,
    describeResult: (result) => result.artifactPath,
    handler: async (input, context) => writeStoreValue(input, context)
  });

  registry.register<StoreDeleteInput, StoreDeleteOutput>({
    id: "store.delete",
    actionType: "workspace-write",
    requiredAllowlist: ["store:write", "filesystem:workspace-write"],
    description: "Delete a namespaced workflow storage value from the run workspace.",
    target: (input) => `${input.namespace}/${input.key}`,
    describeResult: (result) => result.deleted ? "deleted" : "missing",
    handler: async (input, context) => deleteStoreValue(input, context)
  });

  registry.register<StoreListInput, StoreListOutput>({
    id: "store.list",
    actionType: "filesystem-read",
    requiredAllowlist: ["store:read", "filesystem:read"],
    description: "List keys in a namespaced workflow storage bucket.",
    target: (input) => input.namespace,
    describeResult: (result) => `${result.keys.length} key(s)`,
    handler: async (input, context) => listStoreValues(input, context)
  });

  registry.register<ArtifactReadInput, ArtifactReadOutput>({
    id: "artifact.read",
    actionType: "filesystem-read",
    requiredAllowlist: ["filesystem:read"],
    description: "Read a workflow artifact from the run workspace.",
    target: (input) => input.path,
    describeResult: (result) => `${result.format} artifact`,
    handler: async (input, context) => readWorkflowArtifact(input, context)
  });

  registry.register<ArtifactWriteInput, ArtifactWriteOutput>({
    id: "artifact.write",
    actionType: "workspace-write",
    requiredAllowlist: ["filesystem:workspace-write"],
    description: "Write a workflow artifact into the run workspace.",
    target: (input) => input.path,
    describeResult: (result) => `${result.path} (${result.bytes} byte(s))`,
    handler: async (input, context) => writeWorkflowArtifact(input, context)
  });

  registry.register<ArtifactAppendInput, ArtifactAppendOutput>({
    id: "artifact.append",
    actionType: "workspace-write",
    requiredAllowlist: ["filesystem:workspace-write"],
    description: "Append text content to a workflow artifact in the run workspace.",
    target: (input) => input.path,
    describeResult: (result) => `${result.path} (${result.bytes} byte(s))`,
    handler: async (input, context) => appendWorkflowArtifact(input, context)
  });

  registry.register<ArtifactConvertInput, ArtifactConvertOutput>({
    id: "artifact.convert",
    actionType: "workspace-write",
    requiredAllowlist: ["artifact:convert", "filesystem:read", "filesystem:workspace-write"],
    description: "Convert a text, JSON, or Markdown artifact into another supported text format.",
    target: (input) => `${input.inputPath} -> ${input.outputPath}`,
    describeResult: (result) => result.outputPath,
    handler: async (input, context) => convertWorkflowArtifact(input, context)
  });
}

export async function readPersistentStoreValue(
  context: ToolHandlerContext,
  namespace: string,
  key: string
): Promise<unknown | undefined> {
  const result = await readStoreValue({ namespace, key }, context);
  return result.found ? result.value : undefined;
}

export async function writePersistentStoreValue(
  context: ToolHandlerContext,
  namespace: string,
  key: string,
  value: unknown
): Promise<void> {
  await writeStoreValue({ namespace, key, value }, context);
}

async function readStoreValue(input: StoreGetInput, context: ToolHandlerContext): Promise<StoreGetOutput> {
  const artifactPath = storeArtifactPath(input.namespace, input.key);
  try {
    const raw = await context.workspace.readArtifact(context.run, artifactPath);
    const record = JSON.parse(raw) as { value: unknown; expiresAt?: string };
    if (record.expiresAt && Date.parse(record.expiresAt) <= Date.now()) {
      return {
        namespace: input.namespace,
        key: input.key,
        value: null,
        found: false
      };
    }
    return {
      namespace: input.namespace,
      key: input.key,
      value: record.value,
      found: true
    };
  } catch (error) {
    if (isNodeError(error, "ENOENT") || error instanceof SyntaxError) {
      return {
        namespace: input.namespace,
        key: input.key,
        value: null,
        found: false
      };
    }
    throw error;
  }
}

async function writeStoreValue(input: StoreSetInput, context: ToolHandlerContext): Promise<StoreSetOutput> {
  const artifactPath = storeArtifactPath(input.namespace, input.key);
  const ttlSeconds = input.ttlSeconds ?? input.ttl;
  const expiresAt = ttlSeconds && ttlSeconds > 0
    ? new Date(Date.now() + Math.floor(ttlSeconds) * 1000).toISOString()
    : undefined;
  const record = {
    namespace: input.namespace,
    key: input.key,
    value: input.value,
    updatedAt: new Date().toISOString(),
    expiresAt
  };
  await context.workspace.writeArtifact(context.run, artifactPath, `${JSON.stringify(record, null, 2)}\n`);
  return {
    namespace: input.namespace,
    key: input.key,
    artifactPath,
    expiresAt
  };
}

async function deleteStoreValue(input: StoreDeleteInput, context: ToolHandlerContext): Promise<StoreDeleteOutput> {
  const artifactPath = storeArtifactPath(input.namespace, input.key);
  const targetPath = resolveWorkspacePath(context.run.workspacePath, artifactPath);
  try {
    await fs.rm(targetPath);
    return {
      namespace: input.namespace,
      key: input.key,
      deleted: true
    };
  } catch (error) {
    if (isNodeError(error, "ENOENT")) {
      return {
        namespace: input.namespace,
        key: input.key,
        deleted: false
      };
    }
    throw error;
  }
}

async function listStoreValues(input: StoreListInput, context: ToolHandlerContext): Promise<StoreListOutput> {
  const namespaceSegment = sanitizeArtifactSegment(input.namespace || "default", 1);
  const prefix = `store/${namespaceSegment}/`;
  const artifacts = await context.workspace.listArtifacts(context.run);
  const keys = artifacts
    .filter((artifactPath) => artifactPath.startsWith(prefix) && artifactPath.endsWith(".json"))
    .map((artifactPath) => artifactPath.slice(prefix.length, -".json".length))
    .filter((key) => !input.prefix || key.startsWith(sanitizeArtifactSegment(input.prefix, 1)))
    .sort();
  return {
    namespace: input.namespace,
    keys
  };
}

async function readWorkflowArtifact(input: ArtifactReadInput, context: ToolHandlerContext): Promise<ArtifactReadOutput> {
  const format = input.format ?? "text";
  const raw = await context.workspace.readArtifact(context.run, input.path);
  return {
    path: input.path,
    content: format === "json" ? JSON.parse(raw) : raw,
    format
  };
}

async function writeWorkflowArtifact(input: ArtifactWriteInput, context: ToolHandlerContext): Promise<ArtifactWriteOutput> {
  if (input.content === undefined) {
    throw new Error("artifact.write requires content. Use artifact.read or an upstream mapping to provide a concrete value before writing.");
  }
  const format = input.format ?? "text";
  const content = serializeArtifactContent(input.content, format);
  await context.workspace.writeArtifact(context.run, input.path, content);
  return {
    path: input.path,
    bytes: Buffer.byteLength(content, "utf8")
  };
}

async function appendWorkflowArtifact(input: ArtifactAppendInput, context: ToolHandlerContext): Promise<ArtifactAppendOutput> {
  let existing = "";
  try {
    existing = await context.workspace.readArtifact(context.run, input.path);
  } catch (error) {
    if (!isNodeError(error, "ENOENT")) {
      throw error;
    }
  }
  const content = `${existing}${input.content}`;
  await context.workspace.writeArtifact(context.run, input.path, content);
  return {
    path: input.path,
    bytes: Buffer.byteLength(content, "utf8")
  };
}

async function convertWorkflowArtifact(
  input: ArtifactConvertInput,
  context: ToolHandlerContext
): Promise<ArtifactConvertOutput> {
  const raw = await context.workspace.readArtifact(context.run, input.inputPath);
  let content = raw;
  if (input.outputFormat === "json") {
    content = `${JSON.stringify(parseLooseArtifactContent(raw), null, 2)}\n`;
  } else if (input.outputFormat === "markdown") {
    const parsed = parseLooseArtifactContent(raw);
    content = typeof parsed === "string" ? parsed : `\`\`\`json\n${JSON.stringify(parsed, null, 2)}\n\`\`\`\n`;
  }
  await context.workspace.writeArtifact(context.run, input.outputPath, content);
  return {
    inputPath: input.inputPath,
    outputPath: input.outputPath,
    outputFormat: input.outputFormat
  };
}

function parseLooseArtifactContent(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function serializeArtifactContent(content: unknown, format: "text" | "json" | "markdown"): string {
  if (format === "json") {
    return `${JSON.stringify(content, null, 2)}\n`;
  }
  return typeof content === "string" ? content : `${String(content)}\n`;
}

function storeArtifactPath(namespace: string, key: string): string {
  return `store/${sanitizeArtifactSegment(namespace || "default", 1)}/${sanitizeArtifactSegment(key || "value", 1)}.json`;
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

function sanitizeArtifactSegment(value: string, fallbackIndex: number): string {
  const sanitized = value.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  return sanitized || `viewport-${fallbackIndex}`;
}

function isNodeError(error: unknown, code: string): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && (error as NodeJS.ErrnoException).code === code;
}
