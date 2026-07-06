import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { z } from "zod";

import { json, readBody } from "../server-helpers";
import { ApiRouteContext } from "./types";

const execFileAsync = promisify(execFile);

const openPathInputSchema = z.object({
  path: z.string().min(1)
});

export async function handleShellRoutes(context: ApiRouteContext): Promise<boolean> {
  const { method, request, response, segments, url } = context;

  if (method === "POST" && segments.length === 2 && segments[0] === "shell" && segments[1] === "select-directory") {
    json(response, 200, await selectProjectDirectory());
    return true;
  }

  if (method === "POST" && segments.length === 2 && segments[0] === "shell" && segments[1] === "open-path") {
    const body = openPathInputSchema.parse(await readBody(request));
    json(response, 200, await openHostPath(body.path));
    return true;
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "shell" && segments[1] === "git-status") {
    json(response, 200, await readShellGitStatus(url.searchParams.get("path") ?? "."));
    return true;
  }

  return false;
}

async function selectProjectDirectory(): Promise<{ path: string; name: string }> {
  if (process.platform !== "darwin") {
    throw new Error("Host folder selection is currently implemented for macOS.");
  }
  const script = 'POSIX path of (choose folder with prompt "Choose an Aegis project folder")';
  let stdout = "";
  try {
    const result = await execFileAsync("osascript", ["-e", script], { timeout: 120000 });
    stdout = result.stdout;
  } catch (error) {
    const message = commandErrorText(error);
    if (/user canceled|cancelled|-128/i.test(message)) {
      return { path: "", name: "" };
    }
    throw error;
  }
  const selectedPath = stdout.trim().replace(/\/+$/, "") || "/";
  return {
    path: selectedPath,
    name: path.basename(selectedPath) || selectedPath
  };
}

async function openHostPath(targetPath: string): Promise<{ opened: boolean; path: string }> {
  const resolvedPath = path.resolve(targetPath);
  if (process.platform !== "darwin") {
    throw new Error("Open in Finder is currently implemented for macOS.");
  }
  await execFileAsync("open", [resolvedPath], { timeout: 15000 });
  return { opened: true, path: resolvedPath };
}

async function readShellGitStatus(targetPath: string): Promise<{
  isGit: boolean;
  path: string;
  gitRoot?: string;
  branch?: string;
  changedFiles?: number;
  additions?: number;
  deletions?: number;
}> {
  const resolvedPath = path.resolve(targetPath || ".");
  try {
    const rootResult = await execFileAsync("git", ["-C", resolvedPath, "rev-parse", "--show-toplevel"], { timeout: 5000 });
    const gitRoot = rootResult.stdout.trim();
    const branchResult = await execFileAsync("git", ["-C", gitRoot, "branch", "--show-current"], { timeout: 5000 }).catch(async () => {
      return execFileAsync("git", ["-C", gitRoot, "rev-parse", "--short", "HEAD"], { timeout: 5000 });
    });
    const statusResult = await execFileAsync("git", ["-C", gitRoot, "status", "--porcelain=v1"], { timeout: 5000 });
    const diffResult = await execFileAsync("git", ["-C", gitRoot, "diff", "--numstat", "HEAD"], { timeout: 5000 }).catch(() => ({ stdout: "" }));
    let additions = 0;
    let deletions = 0;
    String(diffResult.stdout || "").split("\n").forEach((line) => {
      const parts = line.trim().split(/\s+/);
      const added = Number(parts[0]);
      const deleted = Number(parts[1]);
      if (Number.isFinite(added)) {
        additions += added;
      }
      if (Number.isFinite(deleted)) {
        deletions += deleted;
      }
    });
    const changedFiles = statusResult.stdout.split("\n").filter((line) => line.trim()).length;
    return {
      isGit: true,
      path: resolvedPath,
      gitRoot,
      branch: branchResult.stdout.trim() || "detached",
      changedFiles,
      additions,
      deletions
    };
  } catch {
    return {
      isGit: false,
      path: resolvedPath
    };
  }
}

function commandErrorText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const stderr = typeof error === "object" && error && "stderr" in error
    ? String((error as { stderr?: unknown }).stderr ?? "")
    : "";
  const stdout = typeof error === "object" && error && "stdout" in error
    ? String((error as { stdout?: unknown }).stdout ?? "")
    : "";
  return `${message}\n${stderr}\n${stdout}`;
}
