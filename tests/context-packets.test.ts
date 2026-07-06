import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { HarnessDatabase } from "../src/db/database";
import { createHarnessService, HarnessService } from "../src/orchestrator";
import { contextPacketSchema, runReplayPacketSchema, taskSessionDetailsSchema } from "../src/shared/contracts";
import { ContextPacket } from "../src/shared/types";

async function createTestBaseDir(): Promise<string> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-context-packets-"));
  await fs.mkdir(path.join(baseDir, "repo"), { recursive: true });
  await fs.mkdir(path.join(baseDir, "workflows"), { recursive: true });
  await fs.cp(path.resolve(process.cwd(), "src", "skills", "manifests"), path.join(baseDir, "src", "skills", "manifests"), { recursive: true });
  return baseDir;
}

function createContextPacket(overrides: Partial<ContextPacket> = {}): ContextPacket {
  return {
    id: overrides.id ?? "ctx_fixture",
    version: "1.0",
    scope: "task-session",
    runId: overrides.runId ?? "run_fixture",
    taskSessionId: overrides.taskSessionId ?? "session_fixture",
    taskId: overrides.taskId ?? "task_fixture",
    role: overrides.role ?? "planner",
    generatedAt: overrides.generatedAt ?? new Date().toISOString(),
    source: overrides.source ?? {
      kind: "task-session-start",
      traceEventIds: []
    },
    context: overrides.context ?? {
      memoryRecordIds: ["mem_1"],
      conversationEventIds: ["conv_event_1"],
      steeringEventIds: ["steer_1"],
      dependencySessionIds: ["dependency_1"],
      dependencyStatuses: [{ id: "dependency_1", role: "researcher", status: "completed" }],
      artifactRefs: [{ path: "research/evidence.json", source: "dependency" }]
    },
    execution: overrides.execution ?? {
      task: {
        id: "task_fixture",
        role: "planner",
        objective: "Plan context packet fixture.",
        inputs: { memoryRecordIds: ["mem_1"] },
        expectedOutputs: ["plan.md"],
        toolAllowlist: ["workspace:write"],
        verifier: {}
      },
      agentProfile: {
        role: "planner",
        provider: "codex",
        model: "gpt-5.4-mini"
      },
      routingPolicyId: "routing_1",
      workerProvider: "codex",
      workerModel: "gpt-5.4-mini"
    },
    hashes: overrides.hashes ?? {
      packetSha256: "a".repeat(64)
    }
  };
}

function serviceDatabase(service: HarnessService): HarnessDatabase {
  return (service as unknown as { dependencies: { database: HarnessDatabase } }).dependencies.database;
}

test("context packets persist and parse after database restart", async () => {
  const baseDir = await createTestBaseDir();
  const dbPath = path.join(baseDir, ".agent-harness", "agent-harness.db");
  const firstDatabase = new HarnessDatabase(dbPath);

  try {
    const packet = createContextPacket();
    contextPacketSchema.parse(packet);
    firstDatabase.createContextPacket(packet);
    firstDatabase.close();

    const secondDatabase = new HarnessDatabase(dbPath);
    try {
      const packets = secondDatabase.listContextPackets({ taskSessionId: packet.taskSessionId });
      assert.deepEqual(packets, [packet]);
      assert.deepEqual(secondDatabase.getContextPacket(packet.id), packet);
    } finally {
      secondDatabase.close();
    }
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("runtime task-session context packets surface through details, replay, and audit export", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false
  });

  try {
    const created = await service.createCoordinatorRun({
      request: "Run a provider smoke check with inspectable context packets.",
      workflowTemplateId: "provider-smoke",
      repoPath: path.join(baseDir, "repo"),
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });

    assert.ok(await service.runWorkerCycle(created.run.id) > 0);
    const sessions = service.listTaskSessions(created.run.id).filter((session) => session.taskId);
    assert.ok(sessions.length > 0);

    const details = service.getTaskSession(sessions[0].id);
    taskSessionDetailsSchema.parse(details);
    assert.equal(details.contextPackets.length, 1);
    assert.equal(details.contextPackets[0].taskSessionId, sessions[0].id);
    assert.equal(details.contextPackets[0].execution.task?.id, sessions[0].taskId);
    assert.equal(details.contextPackets[0].context.dependencySessionIds.length, sessions[0].dependencySessionIds.length);
    assert.match(details.contextPackets[0].hashes.packetSha256, /^[a-f0-9]{64}$/);

    const replayPacket = await service.createRunReplayPacket(created.run.id);
    runReplayPacketSchema.parse(replayPacket);
    assert.ok(replayPacket.contextPackets.some((packet) => packet.taskSessionId === sessions[0].id));

    const auditPackage = await service.exportRunAudit(created.run.id);
    assert.ok(auditPackage.contextPackets.some((packet) => packet.taskSessionId === sessions[0].id));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator turns persist context packets tied to conversation and run replay", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir, {
    autoRun: false
  });

  try {
    const conversation = service.createConversationSession({
      title: "Context packet coordinator conversation",
      origin: "dashboard"
    });
    const preference = service.createMemoryRecord({
      type: "user-preference",
      scope: "conversation",
      content: "Prefer provider smoke workflows for model plumbing checks.",
      conversationId: conversation.session.id,
      tags: ["provider-smoke", "coordinator"]
    });

    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Coordinate a provider smoke workflow and keep it inspectable.",
      workflowTemplateId: "provider-smoke",
      repoPath: path.join(baseDir, "repo"),
      createRun: true
    });

    assert.equal(result.action.type, "queued-run");
    assert.ok(result.action.runId);
    const packets = serviceDatabase(service).listContextPackets({ conversationId: conversation.session.id });
    assert.equal(packets.length, 1);
    const packet = packets[0];
    contextPacketSchema.parse(packet);
    assert.equal(packet.scope, "coordinator-turn");
    assert.equal(packet.runId, result.action.runId);
    assert.equal(packet.conversationId, conversation.session.id);
    assert.equal(packet.source.kind, "coordinator-turn");
    assert.equal(packet.source.conversationEventId, result.action.recentEventIds.at(-1));
    assert.ok(packet.source.traceEventIds.length > 0);
    assert.ok(packet.context.memoryRecordIds.includes(preference.id));
    assert.equal(packet.execution.coordinatorAction, "queued-run");
    assert.equal(packet.execution.coordinatorProfile?.approvalAuthority, "none");
    assert.match(packet.hashes.packetSha256, /^[a-f0-9]{64}$/);

    const replayPacket = await service.createRunReplayPacket(result.action.runId);
    runReplayPacketSchema.parse(replayPacket);
    assert.ok(replayPacket.contextPackets.some((item) => item.id === packet.id && item.scope === "coordinator-turn"));

    const auditPackage = await service.exportRunAudit(result.action.runId);
    assert.ok(auditPackage.contextPackets.some((item) => item.id === packet.id && item.scope === "coordinator-turn"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
