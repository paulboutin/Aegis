import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";

import { resolveControlPlaneConfig } from "../src/api/config";
import { createApiServer } from "../src/api/server";
import { HarnessService } from "../src/orchestrator";
import { closeServer, listen } from "./http-server-fixture";

export interface ApiTestFixture {
  baseUrl: string;
  server: http.Server;
  service: HarnessService;
}

export async function createApiTestBaseDir(prefix: string): Promise<string> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  await fs.mkdir(path.join(baseDir, "repo"), { recursive: true });
  await fs.mkdir(path.join(baseDir, "workflows"), { recursive: true });
  await fs.cp(path.resolve(process.cwd(), "src", "skills", "manifests"), path.join(baseDir, "src", "skills", "manifests"), { recursive: true });
  return baseDir;
}

export async function createApiFixture(baseDir: string): Promise<ApiTestFixture> {
  const { server, service } = await createApiServer(baseDir, {
    config: resolveControlPlaneConfig({
      cwd: baseDir,
      env: {
        AGENT_HARNESS_DATA_DIR: baseDir,
        AGENT_HARNESS_WORKER_MODE: "api-only"
      }
    }),
    validateContracts: true
  });
  const baseUrl = await listen(server);

  return { baseUrl, server, service };
}

export async function closeApiFixture(fixture: Pick<ApiTestFixture, "server" | "service">): Promise<void> {
  await closeServer(fixture.server);
  fixture.service.close();
}
