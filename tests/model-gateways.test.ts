import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import test from "node:test";

import { CodexModelGateway, OllamaModelGateway, OpenCodeZenModelGateway, extractJsonText, type ModelGateway } from "../src/model-runtime";
import { extractCodexSessionEvidence } from "../src/model-runtime/session-evidence";
import { PolicyEngine } from "../src/policy";
import { RunRecord, TaskContract } from "../src/shared/types";
import { ModelRuntime } from "../src/task-runtime";
import { TraceStore } from "../src/trace";
import { HarnessDatabase } from "../src/db/database";
import { createTestBaseDir } from "../test-helpers/coordinator-fixtures";
import { createGatewayFixture } from "./model-runtime-fixture";

test("ollama model failures surface the gateway error without recursive default-model handling", async () => {
  const baseDir = await createTestBaseDir();
  const database = new HarnessDatabase(path.join(baseDir, "model-failure.db"));
  const trace = new TraceStore(database);
  const gateway: ModelGateway = {
    async generate() {
      throw new Error("forced ollama failure");
    }
  };
  const timestamp = new Date().toISOString();
  const run: RunRecord = {
    id: "run_model_failure",
    workflowTemplateId: "research-memo",
    workerProvider: "ollama",
    status: "running",
    currentStage: "plan",
    goal: "Exercise model failure handling.",
    workspacePath: path.join(baseDir, ".agent-harness", "runs", "run_model_failure"),
    repoPath: path.join(baseDir, "repo"),
    verifierCommand: ["node", "-e", "process.exit(0)"],
    requestExternalWrite: false,
    repairCount: 0,
    displayName: "model failure",
    createdAt: timestamp,
    updatedAt: timestamp
  };
  const task: TaskContract = {
    id: "task_model_failure",
    runId: run.id,
    role: "researcher",
    objective: "Exercise model failure handling.",
    inputs: {},
    expectedOutputs: [],
    toolAllowlist: ["model:generate"],
    budget: {},
    verifier: {},
    stopConditions: [],
    escalationRules: [],
    status: "running",
    createdAt: timestamp,
    updatedAt: timestamp
  };
  const model = new ModelRuntime(run, task, new PolicyEngine(), trace, gateway, true);

  try {
    await assert.rejects(
      () =>
        model.generateJson({
          promptKind: "test",
          systemPrompt: "Return JSON.",
          userPrompt: "{}"
        }),
      /forced ollama failure/
    );
    assert.equal(model.getModelCalls()[0]?.model, "qwen3-coder:480b-cloud");
    assert.equal(model.getModelCalls()[0]?.sessionEvidence?.status, "failed");
    assert.equal(model.getModelCalls()[0]?.sessionEvidence?.completionReason, "forced ollama failure");
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("ollama model gateway maps native token counters into session evidence", async () => {
  const baseDir = await createTestBaseDir();
  const requests: Array<Record<string, unknown>> = [];
  const server = http.createServer(async (request, response) => {
    try {
      let body = "";
      for await (const chunk of request) {
        body += chunk;
      }
      requests.push(JSON.parse(body));
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({
        model: "qwen3-coder:480b-cloud",
        response: "{\"ok\":true}",
        prompt_eval_count: 1234,
        eval_count: 56,
        total_duration: 9_000_000_000,
        prompt_eval_duration: 3_000_000_000,
        eval_duration: 6_000_000_000
      }));
    } catch (error) {
      response.writeHead(500, { "content-type": "text/plain" });
      response.end(error instanceof Error ? error.message : String(error));
    }
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const { run, task } = createGatewayFixture(baseDir, "ollama", "qwen3-coder:480b-cloud");

  try {
    const gateway = new OllamaModelGateway(`http://127.0.0.1:${address.port}`);
    const response = await gateway.generate({
      run,
      task,
      promptKind: "test",
      systemPrompt: "Return JSON.",
      userPrompt: "{}",
      format: "json"
    });

    assert.equal(response.provider, "ollama");
    assert.equal(response.model, "qwen3-coder:480b-cloud");
    assert.deepEqual(JSON.parse(response.text), { ok: true });
    assert.deepEqual(response.sessionEvidence?.usage, {
      inputTokens: 1234,
      outputTokens: 56,
      totalTokens: 1290
    });
    assert.equal(requests[0]?.model, "qwen3-coder:480b-cloud");
    assert.equal(requests[0]?.stream, false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model session evidence normalizes ollama token counter field names", () => {
  const evidence = extractCodexSessionEvidence([
    JSON.stringify({
      usage: {
        prompt_eval_count: 101,
        eval_count: 37
      }
    })
  ].join("\n"));

  assert.deepEqual(evidence?.usage, {
    inputTokens: 101,
    outputTokens: 37,
    cachedInputTokens: undefined,
    totalTokens: 138
  });
});

test("codex model gateway invokes the selected CLI model and extracts JSON", async () => {
  const baseDir = await createTestBaseDir();
  const fakeCodex = path.join(baseDir, "fake-codex.sh");
  const logPath = path.join(baseDir, "codex-args.log");
  const envPath = path.join(baseDir, "codex-env.log");
  await fs.writeFile(
    fakeCodex,
    `#!/bin/sh
printf '%s\\n' "$@" > '${logPath}'
printf '%s\\n' "$OPENAI_API_KEY" > '${envPath}'
out=''
model=''
while [ "$#" -gt 0 ]; do
  case "$1" in
    --model)
      shift
      model="$1"
      ;;
    --output-last-message)
      shift
      out="$1"
      ;;
  esac
  shift
done
cat >/dev/null
printf '{"type":"thread.started","thread_id":"codex-thread-123"}\\n'
printf '{"type":"turn.completed","usage":{"input_tokens":11,"output_tokens":7,"cached_input_tokens":3},"completion_reason":"stop"}\\n'
printf 'The final answer is {"ok":true,"model":"%s"}\\n' "$model" > "$out"
`,
    "utf8"
  );
  await fs.chmod(fakeCodex, 0o755);
  const { run, task } = createGatewayFixture(baseDir, "codex", "o3");

  try {
    const gateway = new CodexModelGateway({
      binaryPath: fakeCodex,
      timeoutMs: 5000,
      credentialResolver: async () => ({
        env: {
          OPENAI_API_KEY: "sk-test-runtime-secret"
        }
      })
    });
    const outputEvents: Array<{ stream: "stdout" | "stderr"; text: string; metadataOnly?: boolean }> = [];
    const response = await gateway.generate({
      run,
      task,
      promptKind: "test",
      systemPrompt: "Return JSON.",
      userPrompt: "{}",
      format: "json",
      sandbox: "workspace-write",
      fullAuto: true,
      onOutput: (event) => outputEvents.push(event)
    });

    assert.equal(response.provider, "codex");
    assert.equal(response.model, "o3");
    assert.deepEqual(JSON.parse(response.text), { ok: true, model: "o3" });
    assert.equal(response.sessionEvidence?.providerSessionId, "codex-thread-123");
    assert.deepEqual(response.sessionEvidence?.usage, {
      inputTokens: 11,
      outputTokens: 7,
      cachedInputTokens: 3,
      totalTokens: 18
    });
    assert.equal(response.sessionEvidence?.completionReason, "stop");
    assert.ok(outputEvents.some((event) => event.stream === "stdout" && event.metadataOnly));
    const args = await fs.readFile(logPath, "utf8");
    assert.match(args, /exec/);
    assert.match(args, /--model/);
    assert.match(args, /o3/);
    assert.match(args, /--sandbox\nworkspace-write/);
    assert.doesNotMatch(args, /--full-auto/);
    assert.match(args, /--json/);
    assert.equal((await fs.readFile(envPath, "utf8")).trim(), "sk-test-runtime-secret");
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("codex model gateway resolves with cleanup warning after logical completion grace", async () => {
  const baseDir = await createTestBaseDir();
  const fakeCodex = path.join(baseDir, "fake-codex-hanging-pipe.sh");
  await fs.writeFile(
    fakeCodex,
    `#!/bin/sh
out=''
while [ "$#" -gt 0 ]; do
  if [ "$1" = "--output-last-message" ]; then
    shift
    out="$1"
  fi
  shift
done
cat >/dev/null
printf '{"ok":true}\\n' > "$out"
printf '{"type":"thread.started","thread_id":"codex-thread-grace"}\\n'
printf '{"type":"turn.'
printf 'completed","completion_reason":"stop"}\\n'
(sleep 2) &
exit 0
`,
    "utf8"
  );
  await fs.chmod(fakeCodex, 0o755);
  const { run, task } = createGatewayFixture(baseDir, "codex", "o3");
  const gateway = new CodexModelGateway({
    binaryPath: fakeCodex,
    timeoutMs: 5000,
    completionGraceMs: 50
  });
  const startedAt = Date.now();

  try {
    const response = await gateway.generate({
      run,
      task,
      promptKind: "test",
      systemPrompt: "Return JSON.",
      userPrompt: "{}",
      format: "json"
    });

    assert.deepEqual(JSON.parse(response.text), { ok: true });
    assert.equal(response.sessionEvidence?.providerSessionId, "codex-thread-grace");
    assert.match(response.cleanupWarning ?? "", /logical completion event/);
    assert.ok(Date.now() - startedAt < 1500);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("codex model gateway resolves when exited CLI leaves stdio open", async () => {
  const baseDir = await createTestBaseDir();
  const fakeCodex = path.join(baseDir, "fake-codex-exited-open-stdio.sh");
  await fs.writeFile(
    fakeCodex,
    `#!/bin/sh
out=''
while [ "$#" -gt 0 ]; do
  if [ "$1" = "--output-last-message" ]; then
    shift
    out="$1"
  fi
  shift
done
cat >/dev/null
printf '{"ok":true}\\n' > "$out"
printf 'progress before exit\\n'
(sleep 2) &
exit 0
`,
    "utf8"
  );
  await fs.chmod(fakeCodex, 0o755);
  const { run, task } = createGatewayFixture(baseDir, "codex", "o3");
  const gateway = new CodexModelGateway({
    binaryPath: fakeCodex,
    timeoutMs: 5000,
    exitDrainMs: 50
  });
  const startedAt = Date.now();

  try {
    const response = await gateway.generate({
      run,
      task,
      promptKind: "test",
      systemPrompt: "Return JSON.",
      userPrompt: "{}",
      format: "json"
    });

    assert.deepEqual(JSON.parse(response.text), { ok: true });
    assert.match(response.cleanupWarning ?? "", /stdio did not close/);
    assert.ok(Date.now() - startedAt < 1500);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("codex model gateway buffers completion events split across stdout chunks", async () => {
  const baseDir = await createTestBaseDir();
  const fakeCodex = path.join(baseDir, "fake-codex-split-completion.sh");
  await fs.writeFile(
    fakeCodex,
    `#!/bin/sh
out=''
while [ "$#" -gt 0 ]; do
  if [ "$1" = "--output-last-message" ]; then
    shift
    out="$1"
  fi
  shift
done
cat >/dev/null
printf '{"ok":true}\\n' > "$out"
printf '{"type":"turn.'
sleep 0.1
printf 'completed","completion_reason":"stop"}\\n'
(sleep 2) &
exit 0
`,
    "utf8"
  );
  await fs.chmod(fakeCodex, 0o755);
  const { run, task } = createGatewayFixture(baseDir, "codex", "o3");
  const gateway = new CodexModelGateway({
    binaryPath: fakeCodex,
    timeoutMs: 5000,
    completionGraceMs: 50
  });
  const startedAt = Date.now();

  try {
    const response = await gateway.generate({
      run,
      task,
      promptKind: "test",
      systemPrompt: "Return JSON.",
      userPrompt: "{}",
      format: "json"
    });

    assert.deepEqual(JSON.parse(response.text), { ok: true });
    assert.equal(response.sessionEvidence?.completionReason, "stop");
    assert.match(response.cleanupWarning ?? "", /logical completion event/);
    assert.ok(Date.now() - startedAt < 1500);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model runtime records cleanup warnings as completed model calls", async () => {
  const baseDir = await createTestBaseDir();
  const database = new HarnessDatabase(path.join(baseDir, "model-cleanup-warning.db"));
  const trace = new TraceStore(database);
  const { run, task } = createGatewayFixture(baseDir, "codex", "o3");
  const gateway: ModelGateway = {
    async generate(request) {
      return {
        provider: request.run.workerProvider,
        model: request.run.workerModel ?? "test-model",
        text: JSON.stringify({ ok: true }),
        cleanupWarning: "codex emitted a logical completion event but did not close within 50ms; continuing with captured output."
      };
    }
  };
  const model = new ModelRuntime(run, task, new PolicyEngine(), trace, gateway, true);

  try {
    assert.deepEqual(
      await model.generateJson({
        promptKind: "test",
        systemPrompt: "Return JSON.",
        userPrompt: "{}"
      }),
      { ok: true }
    );
    const call = model.getModelCalls()[0];
    assert.equal(call?.status, "completed-with-cleanup-warning");
    assert.match(call?.warnings?.[0] ?? "", /did not close/);
    assert.equal(call?.sessionEvidence?.status, "completed-with-cleanup-warning");
    assert.ok(
      trace.list(run.id).some(
        (event) =>
          event.type === "model.completed" &&
          event.payload.status === "completed-with-cleanup-warning" &&
          Array.isArray(event.payload.warnings)
      )
    );
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model runtime repairs malformed JSON output with a compact correction prompt", async () => {
  const baseDir = await createTestBaseDir();
  const database = new HarnessDatabase(path.join(baseDir, "model-json-repair.db"));
  const trace = new TraceStore(database);
  const { run, task } = createGatewayFixture(baseDir, "codex", "o3");
  const requests: string[] = [];
  const gateway: ModelGateway = {
    async generate(request) {
      requests.push(request.userPrompt);
      return {
        provider: request.run.workerProvider,
        model: request.run.workerModel ?? "test-model",
        text: requests.length === 1 ? "{not-json" : JSON.stringify({ ok: true })
      };
    }
  };
  const model = new ModelRuntime(run, task, new PolicyEngine(), trace, gateway, true);

  try {
    assert.deepEqual(
      await model.generateJson<{ ok: boolean }>({
        promptKind: "test-json-repair",
        systemPrompt: "Return JSON.",
        userPrompt: "{\"ok\":true}",
        maxRepairAttempts: 1
      }),
      { ok: true }
    );
    assert.equal(requests.length, 2);
    assert.match(requests[1] ?? "", /Structured output correction required/);
    const call = model.getModelCalls()[0];
    assert.equal(call?.status, "completed");
    assert.match(call?.warnings?.[0] ?? "", /Structured output attempt 1 failed validation/);
    assert.ok(
      trace.list(run.id).some(
        (event) =>
          event.type === "model.output" &&
          event.payload.repairAttempt === 0 &&
          typeof event.payload.diagnosticArtifact === "string"
      )
    );
    const diagnosticEvent = trace.list(run.id).find(
      (event) =>
        event.type === "model.output" &&
        event.payload.promptKind === "test-json-repair" &&
        typeof event.payload.diagnosticArtifact === "string"
    );
    assert.ok(diagnosticEvent);
    const diagnostic = JSON.parse(
      await fs.readFile(path.join(run.workspacePath, diagnosticEvent.payload.diagnosticArtifact as string), "utf8")
    ) as { rawOutput?: string; error?: string; callId?: string };
    assert.equal(diagnostic.callId, "call-1");
    assert.equal(diagnostic.rawOutput, "{not-json");
    assert.match(diagnostic.error ?? "", /Expected property name|Unexpected token|not valid JSON/i);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model runtime repairs malformed JSON returned by the real codex gateway path", async () => {
  const baseDir = await createTestBaseDir();
  const database = new HarnessDatabase(path.join(baseDir, "model-codex-json-repair.db"));
  const trace = new TraceStore(database);
  const fakeCodex = path.join(baseDir, "fake-codex-malformed.sh");
  const counterPath = path.join(baseDir, "codex-count.txt");
  await fs.writeFile(
    fakeCodex,
    `#!/bin/sh
out=''
while [ "$#" -gt 0 ]; do
  if [ "$1" = "--output-last-message" ]; then
    shift
    out="$1"
  fi
  shift
done
cat >/dev/null
count=0
if [ -f '${counterPath}' ]; then
  count=$(cat '${counterPath}')
fi
count=$((count + 1))
printf '%s' "$count" > '${counterPath}'
printf '{"type":"turn.completed","completion_reason":"stop"}\\n'
if [ "$count" -eq 1 ]; then
  printf '{not-json\\n' > "$out"
else
  printf '{"ok":true,"source":"codex"}\\n' > "$out"
fi
`,
    "utf8"
  );
  await fs.chmod(fakeCodex, 0o755);
  const { run, task } = createGatewayFixture(baseDir, "codex", "o3");
  const gateway = new CodexModelGateway({ binaryPath: fakeCodex, timeoutMs: 5000 });
  const model = new ModelRuntime(run, task, new PolicyEngine(), trace, gateway, true);

  try {
    assert.deepEqual(
      await model.generateJson<{ ok: true; source: string }>({
        promptKind: "codex-json-repair",
        systemPrompt: "Return JSON.",
        userPrompt: "{\"ok\":true,\"source\":\"codex\"}",
        maxRepairAttempts: 1
      }),
      { ok: true, source: "codex" }
    );
    assert.equal((await fs.readFile(counterPath, "utf8")).trim(), "2");
    assert.match(model.getModelCalls()[0]?.warnings?.[0] ?? "", /Structured output attempt 1 failed validation/);
    const diagnosticEvent = trace.list(run.id).find(
      (event) =>
        event.type === "model.output" &&
        event.payload.promptKind === "codex-json-repair" &&
        typeof event.payload.diagnosticArtifact === "string"
    );
    assert.ok(diagnosticEvent);
    const diagnostic = JSON.parse(
      await fs.readFile(path.join(run.workspacePath, diagnosticEvent.payload.diagnosticArtifact as string), "utf8")
    ) as { rawOutput?: string };
    assert.equal(diagnostic.rawOutput, "{not-json");
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model runtime repairs schema-invalid JSON before returning structured output", async () => {
  const baseDir = await createTestBaseDir();
  const database = new HarnessDatabase(path.join(baseDir, "model-schema-repair.db"));
  const trace = new TraceStore(database);
  const { run, task } = createGatewayFixture(baseDir, "codex", "o3");
  let calls = 0;
  const gateway: ModelGateway = {
    async generate(request) {
      calls += 1;
      return {
        provider: request.run.workerProvider,
        model: request.run.workerModel ?? "test-model",
        text: calls === 1 ? JSON.stringify({ ok: false }) : JSON.stringify({ ok: true, label: "fixed" })
      };
    }
  };
  const model = new ModelRuntime(run, task, new PolicyEngine(), trace, gateway, true);

  try {
    const result = await model.generateJson<{ ok: true; label: string }>({
      promptKind: "test-schema-repair",
      systemPrompt: "Return JSON.",
      userPrompt: "{\"ok\":true,\"label\":\"fixed\"}",
      validate: (payload) => {
        const candidate = payload as { ok?: unknown; label?: unknown };
        if (candidate.ok !== true || typeof candidate.label !== "string") {
          throw new Error("Expected ok=true and label string.");
        }
        return { ok: true, label: candidate.label };
      },
      maxRepairAttempts: 1
    });

    assert.deepEqual(result, { ok: true, label: "fixed" });
    assert.equal(calls, 2);
    assert.match(model.getModelCalls()[0]?.warnings?.[0] ?? "", /Expected ok=true and label string/);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("structured output diagnostics use unique artifact paths for repeated prompt kinds", async () => {
  const baseDir = await createTestBaseDir();
  const database = new HarnessDatabase(path.join(baseDir, "model-diagnostic-paths.db"));
  const trace = new TraceStore(database);
  const { run, task } = createGatewayFixture(baseDir, "codex", "o3");
  let calls = 0;
  const gateway: ModelGateway = {
    async generate(request) {
      calls += 1;
      const oddCall = calls % 2 === 1;
      return {
        provider: request.run.workerProvider,
        model: request.run.workerModel ?? "test-model",
        text: oddCall ? `{not-json-${calls}` : JSON.stringify({ ok: true, call: calls / 2 })
      };
    }
  };
  const model = new ModelRuntime(run, task, new PolicyEngine(), trace, gateway, true);

  try {
    for (const expectedCall of [1, 2]) {
      assert.deepEqual(
        await model.generateJson<{ ok: true; call: number }>({
          promptKind: "repeated-json-repair",
          systemPrompt: "Return JSON.",
          userPrompt: "{\"ok\":true}",
          maxRepairAttempts: 1
        }),
        { ok: true, call: expectedCall }
      );
    }
    const diagnosticArtifacts = trace.list(run.id)
      .filter(
        (event) =>
          event.type === "artifact.written" &&
          event.payload.kind === "model.structured-output-diagnostic" &&
          event.payload.promptKind === "repeated-json-repair"
      )
      .map((event) => event.payload.path as string);
    assert.equal(diagnosticArtifacts.length, 2);
    assert.equal(new Set(diagnosticArtifacts).size, 2);
    assert.match(diagnosticArtifacts[0] ?? "", /repeated-json-repair-task_codex-call-1-attempt-1\.json$/);
    assert.match(diagnosticArtifacts[1] ?? "", /repeated-json-repair-task_codex-call-2-attempt-1\.json$/);
    const firstDiagnostic = JSON.parse(await fs.readFile(path.join(run.workspacePath, diagnosticArtifacts[0]), "utf8")) as { rawOutput?: string; responseHash?: string };
    const secondDiagnostic = JSON.parse(await fs.readFile(path.join(run.workspacePath, diagnosticArtifacts[1]), "utf8")) as { rawOutput?: string; responseHash?: string };
    assert.equal(firstDiagnostic.rawOutput, "{not-json-1");
    assert.equal(secondDiagnostic.rawOutput, "{not-json-3");
    assert.notEqual(firstDiagnostic.responseHash, secondDiagnostic.responseHash);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("structured output diagnostics stay unique across tasks sharing a run workspace", async () => {
  const baseDir = await createTestBaseDir();
  const database = new HarnessDatabase(path.join(baseDir, "model-cross-task-diagnostic-paths.db"));
  const trace = new TraceStore(database);
  const { run, task } = createGatewayFixture(baseDir, "codex", "o3");
  const firstTask: TaskContract = { ...task, id: "task_alpha" };
  const secondTask: TaskContract = { ...task, id: "task_beta" };
  let calls = 0;
  const gateway: ModelGateway = {
    async generate(request) {
      calls += 1;
      const oddCall = calls % 2 === 1;
      return {
        provider: request.run.workerProvider,
        model: request.run.workerModel ?? "test-model",
        text: oddCall ? `{not-json-${calls}` : JSON.stringify({ ok: true, call: calls / 2 })
      };
    }
  };

  try {
    for (const [currentTask, expectedCall] of [[firstTask, 1], [secondTask, 2]] as const) {
      const model = new ModelRuntime(run, currentTask, new PolicyEngine(), trace, gateway, true);
      assert.deepEqual(
        await model.generateJson<{ ok: true; call: number }>({
          promptKind: "shared-json-repair",
          systemPrompt: "Return JSON.",
          userPrompt: "{\"ok\":true}",
          maxRepairAttempts: 1
        }),
        { ok: true, call: expectedCall }
      );
    }
    const diagnosticArtifacts = trace.list(run.id)
      .filter(
        (event) =>
          event.type === "artifact.written" &&
          event.payload.kind === "model.structured-output-diagnostic" &&
          event.payload.promptKind === "shared-json-repair"
      )
      .map((event) => event.payload.path as string);
    assert.equal(diagnosticArtifacts.length, 2);
    assert.equal(new Set(diagnosticArtifacts).size, 2);
    assert.match(diagnosticArtifacts[0] ?? "", /shared-json-repair-task_alpha-call-1-attempt-1\.json$/);
    assert.match(diagnosticArtifacts[1] ?? "", /shared-json-repair-task_beta-call-1-attempt-1\.json$/);
    const firstDiagnostic = JSON.parse(await fs.readFile(path.join(run.workspacePath, diagnosticArtifacts[0]), "utf8")) as { rawOutput?: string; taskId?: string };
    const secondDiagnostic = JSON.parse(await fs.readFile(path.join(run.workspacePath, diagnosticArtifacts[1]), "utf8")) as { rawOutput?: string; taskId?: string };
    assert.equal(firstDiagnostic.taskId, "task_alpha");
    assert.equal(secondDiagnostic.taskId, "task_beta");
    assert.equal(firstDiagnostic.rawOutput, "{not-json-1");
    assert.equal(secondDiagnostic.rawOutput, "{not-json-3");
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model runtime fails closed when structured output repair is exhausted", async () => {
  const baseDir = await createTestBaseDir();
  const database = new HarnessDatabase(path.join(baseDir, "model-json-repair-exhausted.db"));
  const trace = new TraceStore(database);
  const { run, task } = createGatewayFixture(baseDir, "codex", "o3");
  let calls = 0;
  const gateway: ModelGateway = {
    async generate(request) {
      calls += 1;
      return {
        provider: request.run.workerProvider,
        model: request.run.workerModel ?? "test-model",
        text: calls === 1 ? "{not-json" : JSON.stringify({ ok: false })
      };
    }
  };
  const model = new ModelRuntime(run, task, new PolicyEngine(), trace, gateway, true);

  try {
    await assert.rejects(
      () =>
        model.generateJson<{ ok: true }>({
          promptKind: "test-json-repair-exhausted",
          systemPrompt: "Return JSON.",
          userPrompt: "{\"ok\":true}",
          validate: (payload) => {
            const candidate = payload as { ok?: unknown };
            if (candidate.ok !== true) {
              throw new Error("Expected ok=true.");
            }
            return { ok: true };
          },
          maxRepairAttempts: 1
        }),
      /failed validation after 2 attempt/
    );
    assert.equal(calls, 2);
    const call = model.getModelCalls()[0];
    assert.equal(call?.status, "failed");
    assert.equal(call?.warnings?.length, 2);
    assert.match(call?.warnings?.[1] ?? "", /Expected ok=true/);
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model runtime repairs malformed JSON returned by the real opencode gateway path", async () => {
  const baseDir = await createTestBaseDir();
  const database = new HarnessDatabase(path.join(baseDir, "model-opencode-json-repair.db"));
  const trace = new TraceStore(database);
  const fakeOpenCode = path.join(baseDir, "fake-opencode-malformed.sh");
  const counterPath = path.join(baseDir, "opencode-count.txt");
  await fs.writeFile(
    fakeOpenCode,
    `#!/bin/sh
count=0
if [ -f '${counterPath}' ]; then
  count=$(cat '${counterPath}')
fi
count=$((count + 1))
printf '%s' "$count" > '${counterPath}'
if [ "$count" -eq 1 ]; then
  printf 'assistant output\\n{not-json\\n'
else
  printf 'assistant output\\n\`\`\`json\\n{"ok":true,"source":"opencode"}\\n\`\`\`\\n'
fi
`,
    "utf8"
  );
  await fs.chmod(fakeOpenCode, 0o755);
  const { run, task } = createGatewayFixture(baseDir, "opencode-zen", "opencode/big-pickle");
  const gateway = new OpenCodeZenModelGateway({ binaryPath: fakeOpenCode, timeoutMs: 5000 });
  const model = new ModelRuntime(run, task, new PolicyEngine(), trace, gateway, true);

  try {
    assert.deepEqual(
      await model.generateJson<{ ok: true; source: string }>({
        promptKind: "opencode-json-repair",
        systemPrompt: "Return JSON.",
        userPrompt: "{\"ok\":true,\"source\":\"opencode\"}",
        maxRepairAttempts: 1
      }),
      { ok: true, source: "opencode" }
    );
    assert.equal((await fs.readFile(counterPath, "utf8")).trim(), "2");
    assert.match(model.getModelCalls()[0]?.warnings?.[0] ?? "", /Structured output attempt 1 failed validation/);
    const diagnosticEvent = trace.list(run.id).find(
      (event) =>
        event.type === "model.output" &&
        event.payload.promptKind === "opencode-json-repair" &&
        typeof event.payload.diagnosticArtifact === "string"
    );
    assert.ok(diagnosticEvent);
    const diagnostic = JSON.parse(
      await fs.readFile(path.join(run.workspacePath, diagnosticEvent.payload.diagnosticArtifact as string), "utf8")
    ) as { rawOutput?: string };
    assert.equal(diagnostic.rawOutput, "assistant output\n{not-json");
  } finally {
    database.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("opencode model gateway invokes the selected provider model and extracts JSON", async () => {
  const baseDir = await createTestBaseDir();
  const fakeOpenCode = path.join(baseDir, "fake-opencode.sh");
  const logPath = path.join(baseDir, "opencode-args.log");
  await fs.writeFile(
    fakeOpenCode,
    `#!/bin/sh
printf '%s\\n' "$@" > '${logPath}'
model=''
while [ "$#" -gt 0 ]; do
  if [ "$1" = "--model" ]; then
    shift
    model="$1"
  fi
  shift
done
printf 'assistant output\\n\`\`\`json\\n{"ok":true,"model":"%s"}\\n\`\`\`\\n' "$model"
`,
    "utf8"
  );
  await fs.chmod(fakeOpenCode, 0o755);
  const { run, task } = createGatewayFixture(baseDir, "opencode-zen", "opencode/big-pickle");

  try {
    const gateway = new OpenCodeZenModelGateway({ binaryPath: fakeOpenCode, timeoutMs: 5000 });
    const response = await gateway.generate({
      run,
      task,
      promptKind: "test",
      systemPrompt: "Return JSON.",
      userPrompt: "{}",
      format: "json"
    });

    assert.equal(response.provider, "opencode-zen");
    assert.equal(response.model, "opencode/big-pickle");
    assert.deepEqual(JSON.parse(response.text), { ok: true, model: "opencode/big-pickle" });
    const args = await fs.readFile(logPath, "utf8");
    assert.match(args, /run/);
    assert.match(args, /--model/);
    assert.match(args, /opencode\/big-pickle/);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model JSON extraction accepts fenced and surrounding text", () => {
  assert.equal(extractJsonText('status\n```json\n{"ok":true}\n```\n'), '{"ok":true}');
  assert.equal(extractJsonText('before {"items":[{"value":"}"}]} after'), '{"items":[{"value":"}"}]}');
  assert.equal(extractJsonText('\u001b[0mstatus\n{"ok":true}\u001b[0m'), '{"ok":true}');
});
