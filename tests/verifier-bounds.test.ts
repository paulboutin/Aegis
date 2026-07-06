import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { RunRecord, TaskContract } from "../src/shared/types";
import { createToolRegistry, ToolHandlerContext } from "../src/tools";
import { CommandVerifier } from "../src/verifiers";
import { WorkspaceManager } from "../src/workspace";

async function createRepoFixture(): Promise<{ baseDir: string; repoPath: string; context: ToolHandlerContext }> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-verifier-"));
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(repoPath, { recursive: true });

  const timestamp = new Date().toISOString();
  const run: RunRecord = {
    id: "run_verifier_bounds",
    workflowTemplateId: "coding-implementation",
    workerProvider: "codex",
    workerModel: "test-model",
    status: "running",
    currentStage: "verify",
    goal: "Exercise verifier bounds.",
    workspacePath: path.join(baseDir, ".agent-harness", "runs", "run_verifier_bounds"),
    repoPath,
    verifierCommand: [process.execPath, "-e", "process.exit(0)"],
    requestExternalWrite: false,
    repairCount: 0,
    displayName: "verifier bounds",
    createdAt: timestamp,
    updatedAt: timestamp
  };
  const task: TaskContract = {
    id: "task_verifier_bounds",
    runId: run.id,
    role: "verifier",
    objective: "Exercise verifier bounds.",
    inputs: {},
    expectedOutputs: [],
    toolAllowlist: ["repo:check"],
    budget: {},
    verifier: {},
    stopConditions: [],
    escalationRules: [],
    status: "running",
    createdAt: timestamp,
    updatedAt: timestamp
  };

  return {
    baseDir,
    repoPath,
    context: {
      run,
      task,
      workspace: new WorkspaceManager(),
      verifier: new CommandVerifier()
    }
  };
}

test("repo.run-check resolves cwd inside the repository", async () => {
  const { baseDir, repoPath, context } = await createRepoFixture();
  const checksPath = path.join(repoPath, "checks");
  await fs.mkdir(checksPath);

  try {
    const tool = createToolRegistry().get<
      { command: string[]; cwd?: string },
      { code: number | null; output: string; status: "passed" | "failed" }
    >("repo.run-check");
    const result = await tool.handler(
      {
        command: [process.execPath, "-e", "process.stdout.write(process.cwd())"],
        cwd: "checks"
      },
      context
    );

    assert.equal(result.status, "passed");
    assert.equal(await fs.realpath(result.output), await fs.realpath(checksPath));
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("repo.run-check rejects cwd escapes", async () => {
  const { baseDir, context } = await createRepoFixture();

  try {
    const tool = createToolRegistry().get<
      { command: string[]; cwd?: string },
      { code: number | null; output: string; status: "passed" | "failed" }
    >("repo.run-check");

    await assert.rejects(
      () =>
        tool.handler(
          {
            command: [process.execPath, "-e", "process.exit(0)"],
            cwd: ".."
          },
          context
        ),
      /Path escapes root/
    );
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("repo.read-text rejects sibling-prefix escapes", async () => {
  const { baseDir, context } = await createRepoFixture();
  const siblingPath = path.join(baseDir, "repository");
  await fs.mkdir(siblingPath);
  await fs.writeFile(path.join(siblingPath, "secret.md"), "secret", "utf8");

  try {
    const tool = createToolRegistry().get<{ path: string }, string>("repo.read-text");

    await assert.rejects(
      () => tool.handler({ path: "../repository/secret.md" }, context),
      /Path escapes root/
    );
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("repo.read-text rejects symlink escapes", async () => {
  const { baseDir, repoPath, context } = await createRepoFixture();
  const outsidePath = path.join(baseDir, "outside");
  await fs.mkdir(outsidePath);
  await fs.writeFile(path.join(outsidePath, "secret.md"), "secret", "utf8");
  await fs.symlink(path.join(outsidePath, "secret.md"), path.join(repoPath, "secret-link.md"));

  try {
    const tool = createToolRegistry().get<{ path: string }, string>("repo.read-text");

    await assert.rejects(
      () => tool.handler({ path: "secret-link.md" }, context),
      /Path escapes root through symlink/
    );
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("repo.write-text rejects symlink escapes", async () => {
  const { baseDir, repoPath, context } = await createRepoFixture();
  const outsidePath = path.join(baseDir, "outside");
  await fs.mkdir(outsidePath);
  await fs.writeFile(path.join(outsidePath, "target.md"), "original", "utf8");
  await fs.symlink(outsidePath, path.join(repoPath, "linked-outside"), "dir");
  await fs.symlink(path.join(outsidePath, "target.md"), path.join(repoPath, "target-link.md"));

  try {
    const tool = createToolRegistry().get<{ path: string; content: string }, string>("repo.write-text");

    await assert.rejects(
      () => tool.handler({ path: "linked-outside/write.md", content: "escaped" }, context),
      /Path escapes root through symlink/
    );
    await assert.rejects(fs.access(path.join(outsidePath, "write.md")));
    await assert.rejects(
      () => tool.handler({ path: "target-link.md", content: "escaped" }, context),
      /Path escapes root through symlink/
    );
    assert.equal(await fs.readFile(path.join(outsidePath, "target.md"), "utf8"), "original");
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("repo.run-check rejects symlink cwd escapes", async () => {
  const { baseDir, repoPath, context } = await createRepoFixture();
  const outsidePath = path.join(baseDir, "outside");
  await fs.mkdir(outsidePath);
  await fs.symlink(outsidePath, path.join(repoPath, "linked-cwd"), "dir");

  try {
    const tool = createToolRegistry().get<
      { command: string[]; cwd?: string },
      { code: number | null; output: string; status: "passed" | "failed" }
    >("repo.run-check");

    await assert.rejects(
      () =>
        tool.handler(
          {
            command: [process.execPath, "-e", "process.stdout.write(process.cwd())"],
            cwd: "linked-cwd"
          },
          context
        ),
      /Path escapes root through symlink/
    );
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("CommandVerifier caps captured output", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-verifier-"));

  try {
    const verifier = new CommandVerifier();
    const result = await verifier.run(
      [process.execPath, "-e", "process.stdout.write('abcdefghij')"],
      baseDir,
      { maxOutputBytes: 4 }
    );

    assert.equal(result.status, "passed");
    assert.match(result.output, /^abcd/);
    assert.match(result.output, /output truncated to 4 byte\(s\)/);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("CommandVerifier treats shell metacharacters as plain arguments", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-verifier-"));
  const literalPath = path.join(baseDir, "literal; touch injected.txt");
  const injectedPath = path.join(baseDir, "injected.txt");

  try {
    const verifier = new CommandVerifier();
    const result = await verifier.run(
      [
        process.execPath,
        "-e",
        "require('fs').writeFileSync(process.argv[1], 'literal')",
        literalPath
      ],
      baseDir
    );

    assert.equal(result.status, "passed");
    assert.equal(await fs.readFile(literalPath, "utf8"), "literal");
    await assert.rejects(fs.access(injectedPath));
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("CommandVerifier transports large argv payloads without supervisor argument overflow", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-verifier-"));
  const largeArgs = Array.from({ length: 5 }, (_, index) => `${index}`.padEnd(30_000, "x"));

  try {
    const verifier = new CommandVerifier();
    const result = await verifier.run(
      [
        process.execPath,
        "-e",
        "process.stdout.write(String(process.argv.slice(1).join('').length))",
        ...largeArgs
      ],
      baseDir,
      { maxOutputBytes: 1024 }
    );

    assert.equal(result.status, "passed");
    assert.equal(result.output, String(largeArgs.join("").length));
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("CommandVerifier does not inherit ambient secret environment variables", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-verifier-"));
  const secretKey = `AGENT_HARNESS_TEST_SECRET_${Date.now()}`;
  process.env[secretKey] = "should-not-leak";

  try {
    const verifier = new CommandVerifier();
    const result = await verifier.run(
      [
        process.execPath,
        "-e",
        "process.stdout.write(process.env[process.argv[1]] || 'absent')",
        secretKey
      ],
      baseDir
    );

    assert.equal(result.status, "passed");
    assert.equal(result.output, "absent");
  } finally {
    delete process.env[secretKey];
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("CommandVerifier passes only explicit extra environment variables", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-verifier-"));

  try {
    const verifier = new CommandVerifier();
    const result = await verifier.run(
      [
        process.execPath,
        "-e",
        "process.stdout.write(process.env.AEGIS_EXPLICIT_VERIFIER_ENV || 'missing')"
      ],
      baseDir,
      { env: { AEGIS_EXPLICIT_VERIFIER_ENV: "present" } }
    );

    assert.equal(result.status, "passed");
    assert.equal(result.output, "present");
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("CommandVerifier rejects malformed command arrays", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-verifier-"));

  try {
    const verifier = new CommandVerifier();
    assert.match((await verifier.run([], baseDir)).output, /Verifier command is empty/);
    assert.match((await verifier.run(["   "], baseDir)).output, /executable is empty/);
    assert.match((await verifier.run([process.execPath, "bad\0arg"], baseDir)).output, /null byte/);
    assert.match(
      (await verifier.run([process.execPath, 42] as unknown as string[], baseDir)).output,
      /item 1 must be a string/
    );
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("CommandVerifier preserves command spawn errors as null exit codes", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-verifier-"));

  try {
    const verifier = new CommandVerifier();
    const result = await verifier.run(["definitely-not-a-real-command"], baseDir);

    assert.equal(result.status, "failed");
    assert.equal(result.code, null);
    assert.match(result.output, /definitely-not-a-real-command/);
    assert.doesNotMatch(result.output, /aegis-command-spawn-error/);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("CommandVerifier fails commands that exceed timeout", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-verifier-"));

  try {
    const verifier = new CommandVerifier();
    const result = await verifier.run([process.execPath, "-e", "setTimeout(() => {}, 1000)"], baseDir, {
      timeoutMs: 50
    });

    assert.equal(result.status, "failed");
    assert.match(result.output, /command timed out after 50 ms/);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("CommandVerifier timeout stops child processes in the verifier process group", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-verifier-"));
  const escapedPath = path.join(baseDir, "escaped-after-timeout.txt");

  try {
    const verifier = new CommandVerifier();
    const result = await verifier.run(
      [
        process.execPath,
        "-e",
        [
          "const { spawn } = require('child_process');",
          "spawn(process.execPath, ['-e', \"setTimeout(() => require('fs').writeFileSync(process.argv[1], 'escaped'), 300)\", process.argv[1]], { stdio: 'ignore' });",
          "setTimeout(() => {}, 10000);"
        ].join("\n"),
        escapedPath
      ],
      baseDir,
      { timeoutMs: 50 }
    );

    assert.equal(result.status, "failed");
    assert.match(result.output, /command timed out after 50 ms/);
    await new Promise((resolve) => setTimeout(resolve, 700));
    await assert.rejects(fs.access(escapedPath));
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("CommandVerifier cleanup stops background children after successful command exit", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-verifier-"));
  const escapedPath = path.join(baseDir, "escaped-after-success.txt");

  try {
    const verifier = new CommandVerifier();
    const result = await verifier.run(
      [
        process.execPath,
        "-e",
        [
          "const { spawn } = require('child_process');",
          "const child = spawn(process.execPath, ['-e', \"setTimeout(() => require('fs').writeFileSync(process.argv[1], 'escaped'), 300)\", process.argv[1]], { stdio: 'ignore' });",
          "child.unref();"
        ].join("\n"),
        escapedPath
      ],
      baseDir,
      { timeoutMs: 1_000 }
    );

    assert.equal(result.status, "passed");
    await new Promise((resolve) => setTimeout(resolve, 700));
    await assert.rejects(fs.access(escapedPath));
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
