import { FileChangeStat, FileChangeStatus } from "./types";

export function parseUnifiedDiffFileChanges(
  diff: string,
  status: FileChangeStatus,
  operations: Map<string, FileChangeStat["operation"]> = new Map()
): FileChangeStat[] {
  const changes = new Map<string, FileChangeStat>();
  let currentPath = "";
  let previousPath = "";

  for (const line of diff.split(/\r?\n/)) {
    if (line.startsWith("diff --git ")) {
      currentPath = parseDiffGitPath(line);
      previousPath = "";
      if (currentPath) {
        ensureChange(changes, currentPath, status, operations.get(currentPath));
      }
      continue;
    }

    if (line.startsWith("--- ")) {
      previousPath = normalizeDiffPath(line.slice(4).trim());
      currentPath = "";
      continue;
    }

    if (line.startsWith("+++ ")) {
      currentPath = normalizeDiffPath(line.slice(4).trim()) || previousPath;
      if (currentPath) {
        ensureChange(changes, currentPath, status, operations.get(currentPath));
      }
      continue;
    }

    if (!currentPath) {
      continue;
    }

    if (line.startsWith("+++") || line.startsWith("---")) {
      continue;
    }

    const change = ensureChange(changes, currentPath, status, operations.get(currentPath));
    if (line.startsWith("+")) {
      change.additions += 1;
    } else if (line.startsWith("-")) {
      change.deletions += 1;
    }
  }

  return Array.from(changes.values()).sort((left, right) => left.path.localeCompare(right.path));
}

function ensureChange(
  changes: Map<string, FileChangeStat>,
  path: string,
  status: FileChangeStatus,
  operation?: FileChangeStat["operation"]
): FileChangeStat {
  const existing = changes.get(path);
  if (existing) {
    if (operation) {
      existing.operation = operation;
    }
    return existing;
  }
  const created: FileChangeStat = {
    path,
    additions: 0,
    deletions: 0,
    status,
    operation
  };
  changes.set(path, created);
  return created;
}

function parseDiffGitPath(line: string): string {
  const parts = line.trim().split(/\s+/);
  const preferred = parts[3] || parts[2] || "";
  return normalizeDiffPath(preferred);
}

function normalizeDiffPath(path: string): string {
  if (!path || path === "/dev/null") {
    return "";
  }
  return path.replace(/^"|"$/g, "").replace(/^[ab]\//, "");
}
