import fs from "node:fs/promises";
import path from "node:path";

import { readCoordinatorGitStatus } from "./coordinator-git";

function resolveCoordinatorProjectPath(rootPath: string, relativePath: string): string {
  const root = path.resolve(rootPath);
  const resolved = path.resolve(root, relativePath);
  const normalizedRoot = `${root}${path.sep}`;
  if (resolved !== root && !resolved.startsWith(normalizedRoot)) {
    throw new Error(`Project path escapes root: ${relativePath}`);
  }
  return resolved;
}

export async function inspectCoordinatorProject(
  repoPath: string,
  options: { maxFiles: number; maxReadmeBytes: number }
): Promise<Record<string, unknown>> {
  const root = await resolveCoordinatorProjectRoot(repoPath);
  const [files, packageJson, readme, gitStatus] = await Promise.all([
    listCoordinatorProjectFiles(root, { directory: ".", maxFiles: options.maxFiles, includeHidden: false }),
    readCoordinatorPackageJson(root),
    readCoordinatorReadme(root, options.maxReadmeBytes),
    readCoordinatorGitStatus(root).catch((error) => ({
      error: error instanceof Error ? error.message : String(error)
    }))
  ]);
  const directories = Array.from(new Set(files.files.map((file) => file.split(path.sep)[0]).filter((part) => part && part !== "."))).slice(0, 30);
  return {
    repoPath: root,
    name: packageJson?.name ?? path.basename(root),
    packageJson,
    readme,
    directories,
    files: files.files,
    fileCount: files.totalCount,
    truncated: files.truncated,
    gitStatus
  };
}

async function resolveCoordinatorProjectRoot(repoPath: string): Promise<string> {
  const resolved = path.resolve(repoPath);
  const stat = await fs.stat(resolved);
  if (!stat.isDirectory()) {
    throw new Error(`Project path is not a directory: ${resolved}`);
  }
  return resolved;
}

export async function listCoordinatorProjectFiles(
  repoPath: string,
  options: { directory: string; maxFiles: number; includeHidden: boolean }
): Promise<{ repoPath: string; directory: string; files: string[]; totalCount: number; truncated: boolean }> {
  const root = await resolveCoordinatorProjectRoot(repoPath);
  const start = resolveCoordinatorProjectPath(root, options.directory);
  const stat = await fs.stat(start);
  if (!stat.isDirectory()) {
    throw new Error(`Project file listing path is not a directory: ${options.directory}`);
  }
  const files: string[] = [];
  await collectCoordinatorProjectFiles(root, start, {
    includeHidden: options.includeHidden,
    maxFiles: options.maxFiles,
    files
  });
  return {
    repoPath: root,
    directory: path.relative(root, start) || ".",
    files,
    totalCount: files.length,
    truncated: files.length >= options.maxFiles
  };
}

async function collectCoordinatorProjectFiles(
  rootPath: string,
  currentPath: string,
  options: { includeHidden: boolean; maxFiles: number; files: string[] }
): Promise<void> {
  if (options.files.length >= options.maxFiles) {
    return;
  }
  const entries = await fs.readdir(currentPath, { withFileTypes: true });
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    if (options.files.length >= options.maxFiles) {
      return;
    }
    if (!options.includeHidden && entry.name.startsWith(".")) {
      continue;
    }
    if (entry.name === "node_modules" || entry.name === ".git" || entry.name === ".agent-harness" || entry.name === "dist") {
      continue;
    }
    const entryPath = path.join(currentPath, entry.name);
    if (entry.isDirectory()) {
      await collectCoordinatorProjectFiles(rootPath, entryPath, options);
      continue;
    }
    if (entry.isFile()) {
      options.files.push(path.relative(rootPath, entryPath));
    }
  }
}

export async function readCoordinatorProjectFile(
  repoPath: string,
  relativePath: string,
  options: { maxBytes: number }
): Promise<{ repoPath: string; path: string; bytesRead: number; truncated: boolean; content: string }> {
  const root = await resolveCoordinatorProjectRoot(repoPath);
  const target = resolveCoordinatorProjectPath(root, relativePath);
  const stat = await fs.stat(target);
  if (!stat.isFile()) {
    throw new Error(`Project path is not a file: ${relativePath}`);
  }
  const handle = await fs.open(target, "r");
  try {
    const maxBytes = Math.max(1, options.maxBytes);
    const buffer = Buffer.alloc(Math.min(maxBytes, stat.size));
    const read = await handle.read(buffer, 0, buffer.length, 0);
    const content = buffer.subarray(0, read.bytesRead).toString("utf8");
    if (content.includes("\u0000")) {
      throw new Error(`Project file appears to be binary: ${relativePath}`);
    }
    return {
      repoPath: root,
      path: path.relative(root, target),
      bytesRead: read.bytesRead,
      truncated: stat.size > read.bytesRead,
      content
    };
  } finally {
    await handle.close();
  }
}

async function readCoordinatorPackageJson(repoPath: string): Promise<Record<string, unknown> | undefined> {
  try {
    const raw = await readCoordinatorProjectFile(repoPath, "package.json", { maxBytes: 20000 });
    const parsed = JSON.parse(raw.content) as Record<string, unknown>;
    return {
      name: typeof parsed.name === "string" ? parsed.name : undefined,
      version: typeof parsed.version === "string" ? parsed.version : undefined,
      description: typeof parsed.description === "string" ? parsed.description : undefined,
      scripts: typeof parsed.scripts === "object" && parsed.scripts !== null ? parsed.scripts : undefined,
      dependencies: typeof parsed.dependencies === "object" && parsed.dependencies !== null ? Object.keys(parsed.dependencies).sort() : [],
      devDependencies: typeof parsed.devDependencies === "object" && parsed.devDependencies !== null ? Object.keys(parsed.devDependencies).sort() : []
    };
  } catch {
    return undefined;
  }
}

async function readCoordinatorReadme(repoPath: string, maxBytes: number): Promise<{ path: string; content: string; truncated: boolean } | undefined> {
  const candidates = ["README.md", "README.txt", "Readme.md", "readme.md"];
  for (const candidate of candidates) {
    try {
      const file = await readCoordinatorProjectFile(repoPath, candidate, { maxBytes });
      return {
        path: file.path,
        content: file.content,
        truncated: file.truncated
      };
    } catch {
      continue;
    }
  }
  return undefined;
}
