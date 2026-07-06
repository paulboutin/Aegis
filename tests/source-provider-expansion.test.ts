import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  acquireCloudSource,
  normalizeCloudSourceError,
  type CloudSourceProvider
} from "../src/source-intake";

test("cloud source providers produce the same source manifest receipt shape", async () => {
  for (const provider of ["gitlab", "bitbucket", "dropbox", "google-drive"] as CloudSourceProvider[]) {
    const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), `agent-harness-${provider}-`));
    const destinationDir = path.join(baseDir, "source");
    const receipt = await acquireCloudSource({
      provider,
      sourceUri: `${provider}://example/source`,
      destinationDir,
      privateAccess: false
    }, {
      acquire: async (request) => {
        await fs.mkdir(path.join(request.destinationDir, "src"), { recursive: true });
        await fs.writeFile(path.join(request.destinationDir, "package.json"), JSON.stringify({ scripts: { build: "node src/index.js" } }), "utf8");
        await fs.writeFile(path.join(request.destinationDir, "src", "index.js"), "console.log('ok');\n", "utf8");
        return { rootPath: request.destinationDir };
      }
    });

    assert.equal(receipt.schemaVersion, "source.cloud-receipt.v1");
    assert.equal(receipt.provider, provider);
    assert.equal(receipt.status, "acquired");
    assert.equal(receipt.attempts, 1);
    assert.equal(receipt.manifestPath, "source/source-manifest.json");
    assert.equal(receipt.manifest?.schemaVersion, "source.manifest.v1");
    assert.ok(receipt.manifest?.packageManifests.some((manifest) => manifest.kind === "node-package"));
  }
});

test("private cloud source without credentials blocks before acquisition", async () => {
  let acquired = false;
  const receipt = await acquireCloudSource({
    provider: "google-drive",
    sourceUri: "gdrive://folder/private",
    destinationDir: "/tmp/unused",
    privateAccess: true
  }, {
    acquire: async () => {
      acquired = true;
      return { rootPath: "/tmp/unused" };
    }
  });

  assert.equal(receipt.status, "blocked");
  assert.equal(receipt.attempts, 0);
  assert.equal(receipt.error?.code, "credentials-missing");
  assert.equal(acquired, false);
});

test("cloud source blocks oversized downloads before acquisition", async () => {
  let acquired = false;
  const receipt = await acquireCloudSource({
    provider: "dropbox",
    sourceUri: "dropbox://shared/large.zip",
    destinationDir: "/tmp/unused",
    maxDownloadBytes: 1024
  }, {
    estimateSize: async () => 2048,
    acquire: async () => {
      acquired = true;
      return { rootPath: "/tmp/unused" };
    }
  });

  assert.equal(receipt.status, "blocked");
  assert.equal(receipt.attempts, 0);
  assert.equal(receipt.error?.code, "download-too-large");
  assert.equal(acquired, false);
});

test("cloud source proceeds when estimated download size is within limit", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-provider-size-"));
  let acquired = false;
  const receipt = await acquireCloudSource({
    provider: "google-drive",
    sourceUri: "gdrive://folder/small",
    destinationDir: path.join(baseDir, "source"),
    maxDownloadBytes: 4096
  }, {
    estimateSize: async () => 1024,
    acquire: async (request) => {
      acquired = true;
      await fs.mkdir(request.destinationDir, { recursive: true });
      await fs.writeFile(path.join(request.destinationDir, "README.md"), "# Small\n", "utf8");
      return { rootPath: request.destinationDir };
    }
  });

  assert.equal(acquired, true);
  assert.equal(receipt.status, "acquired");
  assert.equal(receipt.attempts, 1);
  assert.equal(receipt.manifest?.fileCount, 1);
});

test("cloud source provider failures are normalized", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-provider-failure-"));
  const receipt = await acquireCloudSource({
    provider: "gitlab",
    sourceUri: "gitlab://example/private",
    destinationDir: path.join(baseDir, "source"),
    privateAccess: true,
    credentialRef: "secret/gitlab-token"
  }, {
    acquire: async () => {
      throw new Error("GitLab API returned 403 Forbidden");
    }
  });

  assert.equal(receipt.status, "failed");
  assert.equal(receipt.attempts, 1);
  assert.equal(receipt.error?.code, "access-denied");
  assert.deepEqual(normalizeCloudSourceError(new Error("HTTP 429 rate limit")), {
    code: "rate-limited",
    message: "HTTP 429 rate limit",
    retryable: true
  });
  assert.deepEqual(normalizeCloudSourceError(new Error("Dropbox shared link expired")), {
    code: "expired-link",
    message: "Dropbox shared link expired",
    retryable: false
  });
});

test("cloud source retries transient provider failures before succeeding", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-provider-retry-"));
  let attempts = 0;
  const receipt = await acquireCloudSource({
    provider: "bitbucket",
    sourceUri: "bitbucket://workspace/repo",
    destinationDir: path.join(baseDir, "source"),
    maxAttempts: 3
  }, {
    acquire: async (request) => {
      attempts += 1;
      if (attempts < 2) {
        throw new Error("Bitbucket API temporary 503");
      }
      await fs.mkdir(request.destinationDir, { recursive: true });
      await fs.writeFile(path.join(request.destinationDir, "README.md"), "# Retry\n", "utf8");
      return { rootPath: request.destinationDir };
    }
  });

  assert.equal(receipt.status, "acquired");
  assert.equal(receipt.attempts, 2);
  assert.equal(attempts, 2);
});

test("cloud source stops retrying non-retryable expired links", async () => {
  let attempts = 0;
  const receipt = await acquireCloudSource({
    provider: "dropbox",
    sourceUri: "dropbox://shared/expired",
    destinationDir: "/tmp/unused",
    maxAttempts: 3
  }, {
    acquire: async () => {
      attempts += 1;
      throw new Error("Dropbox shared link expired");
    }
  });

  assert.equal(receipt.status, "failed");
  assert.equal(receipt.attempts, 1);
  assert.equal(attempts, 1);
  assert.equal(receipt.error?.code, "expired-link");
  assert.equal(receipt.error?.retryable, false);
});
