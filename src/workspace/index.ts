import fs from "node:fs/promises";
import path from "node:path";

import { RunRecord } from "../shared/types";

interface WorkspaceManifest {
  runId: string;
  workflowTemplateId: string;
  goal: string;
  status?: RunRecord["status"];
  currentStage?: RunRecord["currentStage"];
  createdAt?: string;
  updatedAt?: string;
  completedAt?: string | null;
  artifacts: Array<{
    path: string;
    recordedAt: string;
  }>;
}

export class WorkspaceManager {
  public async initializeWorkspace(run: RunRecord): Promise<void> {
    const directories = [
      run.workspacePath,
      path.join(run.workspacePath, "tasks"),
      path.join(run.workspacePath, "work"),
      path.join(run.workspacePath, "reviews"),
      path.join(run.workspacePath, "final"),
      path.join(run.workspacePath, "evals"),
      path.join(run.workspacePath, "logs")
    ];

    await Promise.all(directories.map((directory) => fs.mkdir(directory, { recursive: true })));

    await this.writeManifest(run, {
      runId: run.id,
      workflowTemplateId: run.workflowTemplateId,
      goal: run.goal,
      status: run.status,
      currentStage: run.currentStage,
      createdAt: run.createdAt,
      updatedAt: run.updatedAt,
      completedAt: completedManifestTimestamp(run),
      artifacts: []
    });
    await this.writeArtifact(run, "goal.md", `# Goal\n\n${run.goal}\n`);
    await this.writeArtifact(
      run,
      "workflow.json",
      `${JSON.stringify({ workflowTemplateId: run.workflowTemplateId, stages: run.currentStage }, null, 2)}\n`
    );
  }

  public async writeArtifact(run: RunRecord, relativePath: string, content: string): Promise<string> {
    const targetPath = this.resolvePath(run.workspacePath, relativePath);
    await this.ensureParentDirectory(run.workspacePath, relativePath);
    await this.assertWritableTarget(run.workspacePath, targetPath, relativePath);
    await fs.writeFile(targetPath, content, "utf8");
    await this.recordArtifact(run, relativePath);
    return targetPath;
  }

  public async writeBinaryArtifact(run: RunRecord, relativePath: string, content: Buffer): Promise<string> {
    const targetPath = this.resolvePath(run.workspacePath, relativePath);
    await this.ensureParentDirectory(run.workspacePath, relativePath);
    await this.assertWritableTarget(run.workspacePath, targetPath, relativePath);
    await fs.writeFile(targetPath, content);
    await this.recordArtifact(run, relativePath);
    return targetPath;
  }

  public async listArtifacts(run: RunRecord): Promise<string[]> {
    const workspacePath = path.resolve(run.workspacePath);
    const workspaceRealPath = await fs.realpath(workspacePath);
    return collectRelativePaths(workspacePath, workspaceRealPath, workspacePath);
  }

  public async readArtifact(run: RunRecord, relativePath: string): Promise<string> {
    const targetPath = this.resolvePath(run.workspacePath, relativePath);
    const workspaceRealPath = await fs.realpath(path.resolve(run.workspacePath));
    const targetRealPath = await fs.realpath(targetPath);

    if (!isPathWithin(workspaceRealPath, targetRealPath)) {
      throw new Error(`Artifact path escapes workspace: ${relativePath}`);
    }

    return fs.readFile(targetPath, "utf8");
  }

  public async readArtifactBuffer(run: RunRecord, relativePath: string): Promise<Buffer> {
    const targetPath = this.resolvePath(run.workspacePath, relativePath);
    const workspaceRealPath = await fs.realpath(path.resolve(run.workspacePath));
    const targetRealPath = await fs.realpath(targetPath);

    if (!isPathWithin(workspaceRealPath, targetRealPath)) {
      throw new Error(`Artifact path escapes workspace: ${relativePath}`);
    }

    return fs.readFile(targetPath);
  }

  public async updateRunMetadata(run: RunRecord): Promise<void> {
    const manifestPath = this.resolvePath(run.workspacePath, "manifest.json");
    const manifest = this.withRunMetadata(await this.readManifest(manifestPath, run), run);
    await this.writeManifest(run, manifest);
  }

  private async recordArtifact(run: RunRecord, relativePath: string): Promise<void> {
    if (relativePath === "manifest.json") {
      return;
    }

    const manifestPath = this.resolvePath(run.workspacePath, "manifest.json");
    const manifest = await this.readManifest(manifestPath, run);
    const nextManifest = this.withRunMetadata(manifest, run);
    const existingIndex = nextManifest.artifacts.findIndex((entry) => entry.path === relativePath);
    const artifactRecord = {
      path: relativePath,
      recordedAt: new Date().toISOString()
    };

    if (existingIndex === -1) {
      nextManifest.artifacts.push(artifactRecord);
    } else {
      nextManifest.artifacts[existingIndex] = artifactRecord;
    }

    await this.writeManifest(run, nextManifest);
  }

  private async readManifest(manifestPath: string, run: RunRecord): Promise<WorkspaceManifest> {
    try {
      const raw = await fs.readFile(manifestPath, "utf8");
      return JSON.parse(raw) as WorkspaceManifest;
    } catch {
      return {
        runId: run.id,
        workflowTemplateId: run.workflowTemplateId,
        goal: run.goal,
        status: run.status,
        currentStage: run.currentStage,
        createdAt: run.createdAt,
        updatedAt: run.updatedAt,
        completedAt: completedManifestTimestamp(run),
        artifacts: []
      };
    }
  }

  private withRunMetadata(manifest: WorkspaceManifest, run: RunRecord): WorkspaceManifest {
    return {
      ...manifest,
      runId: run.id,
      workflowTemplateId: run.workflowTemplateId,
      goal: run.goal,
      status: run.status,
      currentStage: run.currentStage,
      createdAt: run.createdAt,
      updatedAt: run.updatedAt,
      completedAt: completedManifestTimestamp(run)
    };
  }

  private async writeManifest(run: RunRecord, manifest: WorkspaceManifest): Promise<void> {
    const manifestPath = this.resolvePath(run.workspacePath, "manifest.json");
    await this.assertWritableTarget(run.workspacePath, manifestPath, "manifest.json");
    await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  }

  private resolvePath(workspacePath: string, relativePath: string): string {
    if (path.isAbsolute(relativePath)) {
      throw new Error(`Artifact path escapes workspace: ${relativePath}`);
    }

    const rootPath = path.resolve(workspacePath);
    const targetPath = path.resolve(rootPath, relativePath);

    if (!isPathWithin(rootPath, targetPath)) {
      throw new Error(`Artifact path escapes workspace: ${relativePath}`);
    }

    return targetPath;
  }

  private async ensureParentDirectory(workspacePath: string, relativePath: string): Promise<void> {
    const rootPath = path.resolve(workspacePath);
    const parentPath = path.dirname(this.resolvePath(rootPath, relativePath));
    const relativeParentPath = path.relative(rootPath, parentPath);

    if (!relativeParentPath) {
      return;
    }

    let currentPath = rootPath;
    for (const segment of relativeParentPath.split(path.sep)) {
      currentPath = path.join(currentPath, segment);

      try {
        const stats = await fs.lstat(currentPath);

        if (stats.isSymbolicLink()) {
          throw new Error(`Artifact path escapes workspace through symlink: ${relativePath}`);
        }

        if (!stats.isDirectory()) {
          throw new Error(`Artifact parent is not a directory: ${relativePath}`);
        }
      } catch (error) {
        if (!isNodeError(error, "ENOENT")) {
          throw error;
        }

        await fs.mkdir(currentPath);
      }
    }
  }

  private async assertWritableTarget(workspacePath: string, targetPath: string, relativePath: string): Promise<void> {
    const workspaceRealPath = await fs.realpath(path.resolve(workspacePath));
    const parentRealPath = await fs.realpath(path.dirname(targetPath));

    if (!isPathWithin(workspaceRealPath, parentRealPath)) {
      throw new Error(`Artifact path escapes workspace: ${relativePath}`);
    }

    try {
      const targetStats = await fs.lstat(targetPath);

      if (targetStats.isSymbolicLink()) {
        throw new Error(`Artifact path escapes workspace through symlink: ${relativePath}`);
      }
    } catch (error) {
      if (!isNodeError(error, "ENOENT")) {
        throw error;
      }
    }
  }
}

function completedManifestTimestamp(run: RunRecord): string | null {
  return ["completed", "failed", "canceled"].includes(run.status) ? run.updatedAt : null;
}

export function createWorkspaceManager(): WorkspaceManager {
  return new WorkspaceManager();
}

async function collectRelativePaths(rootPath: string, rootRealPath: string, currentPath: string): Promise<string[]> {
  const entries = await fs.readdir(currentPath, { withFileTypes: true });
  const paths: string[] = [];

  for (const entry of entries) {
    const entryPath = path.join(currentPath, entry.name);
    const relativePath = normalizeArtifactPath(path.relative(rootPath, entryPath));

    if (shouldSkipArtifactIndexEntry(relativePath)) {
      continue;
    }

    const stats = await fs.lstat(entryPath);

    if (stats.isSymbolicLink()) {
      continue;
    }

    const entryRealPath = await fs.realpath(entryPath);

    if (!isPathWithin(rootRealPath, entryRealPath)) {
      continue;
    }

    if (stats.isDirectory()) {
      paths.push(...(await collectRelativePaths(rootPath, rootRealPath, entryPath)));
      continue;
    }

    paths.push(path.relative(rootPath, entryPath));
  }

  return paths.sort();
}

function normalizeArtifactPath(relativePath: string): string {
  return relativePath.split(path.sep).join("/");
}

function shouldSkipArtifactIndexEntry(relativePath: string): boolean {
  const segments = normalizeArtifactPath(relativePath).split("/").filter(Boolean);
  return segments.includes("repo-worktree") || segments.includes(".git") || segments.includes("node_modules");
}

function isPathWithin(rootPath: string, targetPath: string): boolean {
  const relative = path.relative(rootPath, targetPath);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function isNodeError(error: unknown, code: string): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && error.code === code;
}
