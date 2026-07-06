import fs from "node:fs/promises";
import path from "node:path";

import { HarnessPaths } from "../shared/types";
import type { ToolStateRuntime } from ".";

export function createFileToolStateRuntime(paths: HarnessPaths): ToolStateRuntime {
  const root = path.join(paths.rootDir, "tool-state");
  return {
    get: async (namespace, key) => {
      try {
        const raw = await fs.readFile(stateFilePath(root, namespace, key), "utf8");
        const record = JSON.parse(raw) as { value: unknown };
        return record.value;
      } catch (error) {
        if (isNodeError(error, "ENOENT") || error instanceof SyntaxError) {
          return undefined;
        }
        throw error;
      }
    },
    set: async (namespace, key, value) => {
      const filePath = stateFilePath(root, namespace, key);
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await fs.writeFile(filePath, `${JSON.stringify({
        namespace,
        key,
        value,
        updatedAt: new Date().toISOString()
      }, null, 2)}\n`, "utf8");
    }
  };
}

function stateFilePath(root: string, namespace: string, key: string): string {
  return path.join(root, sanitizeStateSegment(namespace || "default"), `${sanitizeStateSegment(key || "value")}.json`);
}

function sanitizeStateSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9_.:-]+/g, "_").replace(/^_+|_+$/g, "") || "value";
}

function isNodeError(error: unknown, code: string): error is NodeJS.ErrnoException {
  return typeof error === "object" && error !== null && "code" in error && (error as NodeJS.ErrnoException).code === code;
}
