import path from "node:path";

import { HarnessPaths } from "./types";

export interface CreateHarnessPathsOptions {
  workflowDir?: string;
  skillDir?: string;
}

export function createHarnessPaths(baseDir: string, options: CreateHarnessPathsOptions = {}): HarnessPaths {
  const rootDir = path.resolve(baseDir, ".agent-harness");

  return {
    rootDir,
    dbPath: path.join(rootDir, "agent-harness.db"),
    runsDir: path.join(rootDir, "runs"),
    workflowDir: path.resolve(options.workflowDir ?? path.join(baseDir, "workflows")),
    skillDir: path.resolve(options.skillDir ?? path.join(baseDir, "src", "skills", "manifests")),
    secretsDir: path.join(path.resolve(baseDir), ".agent-harness-secrets")
  };
}
