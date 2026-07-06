import fs from "node:fs/promises";
import path from "node:path";

export async function resolveWithinRepoRoot(rootPath: string, relativePath: string): Promise<string> {
  const root = path.resolve(rootPath);
  const resolved = path.resolve(root, relativePath);

  if (!isPathWithin(root, resolved)) {
    throw new Error(`Path escapes root: ${relativePath}`);
  }

  const rootRealPath = await fs.realpath(root);
  const existingPath = await findNearestExistingPath(resolved, root);
  const existingRealPath = await fs.realpath(existingPath);

  if (!isPathWithin(rootRealPath, existingRealPath)) {
    throw new Error(`Path escapes root through symlink: ${relativePath}`);
  }

  return resolved;
}

export async function collectRepoFiles(rootPath: string, currentPath: string, includeHidden: boolean): Promise<string[]> {
  const entries = await fs.readdir(currentPath, { withFileTypes: true });
  const paths: string[] = [];

  for (const entry of entries) {
    if (!includeHidden && entry.name.startsWith(".") && entry.name !== ".agent-harness") {
      continue;
    }

    const entryPath = path.join(currentPath, entry.name);

    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".git" || entry.name === ".agent-harness") {
        continue;
      }

      paths.push(...(await collectRepoFiles(rootPath, entryPath, includeHidden)));
      continue;
    }

    paths.push(path.relative(rootPath, entryPath));
  }

  return paths.sort();
}

function isPathWithin(rootPath: string, targetPath: string): boolean {
  const relative = path.relative(rootPath, targetPath);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

async function findNearestExistingPath(targetPath: string, rootPath: string): Promise<string> {
  let candidate = targetPath;

  while (isPathWithin(rootPath, candidate)) {
    const stats = await fs.lstat(candidate).catch((error: unknown) => {
      if (isNodeError(error, "ENOENT")) {
        return undefined;
      }
      throw error;
    });

    if (stats) {
      return candidate;
    }

    const parent = path.dirname(candidate);
    if (parent === candidate) {
      break;
    }
    candidate = parent;
  }

  return rootPath;
}

function isNodeError(error: unknown, code: string): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && error.code === code;
}
