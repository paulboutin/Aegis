import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { createHarnessService } from "../src/orchestrator";

async function createTestBaseDir(): Promise<string> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-conversation-projects-"));
  await fs.mkdir(path.join(baseDir, "repo"), { recursive: true });
  await fs.mkdir(path.join(baseDir, "workflows"), { recursive: true });
  await fs.cp(path.resolve(process.cwd(), "src", "skills", "manifests"), path.join(baseDir, "src", "skills", "manifests"), { recursive: true });
  return baseDir;
}

test("project context routes own document endpoints", async () => {
  const routeSource = await fs.readFile(path.resolve(process.cwd(), "src/api/routes/project-context.ts"), "utf8");

  assert.match(routeSource, /GET \/projects\/context/);
  assert.match(routeSource, /POST \/projects\/context/);
  assert.match(routeSource, /POST \/projects\/context\/upload/);
  assert.match(routeSource, /GET \/projects\/context\/:id/);
  assert.match(routeSource, /segments\[3\] === "original"/);
  assert.match(routeSource, /PATCH \/projects\/context\/:id/);
  assert.match(routeSource, /POST \/projects\/context\/:id\/archive/);
});

test("conversation sessions persist project labels and directories", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);

  try {
    const created = service.createConversationSession({
      title: "Project chat",
      projectPath: path.join(baseDir, "repo"),
      projectName: "Harness"
    });

    assert.equal(created.session.projectPath, path.join(baseDir, "repo"));
    assert.equal(created.session.projectName, "Harness");

    const listed = service.listConversationSessions().find((session) => session.id === created.session.id);
    assert.ok(listed);
    assert.equal(listed.projectPath, path.join(baseDir, "repo"));
    assert.equal(listed.projectName, "Harness");

    const updated = service.updateConversationSession(created.session.id, {
      projectPath: null,
      projectName: null
    });
    assert.equal(updated.session.projectPath, undefined);
    assert.equal(updated.session.projectName, undefined);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("conversation sessions persist research project classifications", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);

  try {
    const created = service.createConversationSession({
      title: "Research corpus",
      projectPath: path.join(baseDir, "repo"),
      projectName: "Sources",
      projectKind: "research-corpus"
    });

    assert.equal(created.session.projectKind, "research-corpus");

    const listed = service.listConversationSessions().find((session) => session.id === created.session.id);
    assert.ok(listed);
    assert.equal(listed.projectKind, "research-corpus");

    const cleared = service.updateConversationSession(created.session.id, {
      projectKind: null
    });
    assert.equal(cleared.session.projectKind, undefined);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("research sessions do not reclassify coding sessions on the same project path", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  const repoPath = path.join(baseDir, "repo");

  try {
    const coding = service.createConversationSession({
      title: "Coding project chat",
      projectPath: repoPath,
      projectName: "Harness",
      projectKind: "standard"
    });
    const research = service.createConversationSession({
      title: "Research project chat",
      projectPath: repoPath,
      projectName: "Harness research",
      projectKind: "research-corpus"
    });

    const listed = service.listConversationSessions();
    const listedCoding = listed.find((session) => session.id === coding.session.id);
    const listedResearch = listed.find((session) => session.id === research.session.id);

    assert.ok(listedCoding);
    assert.ok(listedResearch);
    assert.equal(listedCoding.projectKind, "standard");
    assert.equal(listedResearch.projectKind, "research-corpus");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("project context documents persist outside conversations and are visible across project sessions", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  const repoPath = path.join(baseDir, "repo");

  try {
    const first = service.createConversationSession({
      title: "Project chat one",
      projectPath: repoPath,
      projectName: "Harness"
    });
    const second = service.createConversationSession({
      title: "Project chat two",
      projectPath: repoPath,
      projectName: "Harness"
    });

    const document = await service.createProjectContextDocument({
      projectPath: first.session.projectPath ?? repoPath,
      projectName: "Harness",
      title: "Implementation plan",
      documentType: "plan",
      includeMode: "pinned",
      content: "Build the project context library before dashboard polish.",
      conversationId: first.session.id,
      tags: ["planning"]
    });

    const visibleFromSecond = service.listProjectContextDocuments({
      projectPath: second.session.projectPath ?? repoPath
    });
    assert.equal(visibleFromSecond.length, 1);
    assert.equal(visibleFromSecond[0]?.id, document.id);
    assert.equal(visibleFromSecond[0]?.contentPath?.startsWith("projects/"), true);

    const read = await service.readProjectContextDocument(document.id);
    assert.match(read.content ?? "", /project context library/);

    const search = await service.searchProjectContextDocuments({
      projectPath: repoPath,
      query: "dashboard polish"
    });
    assert.equal(search.length, 1);
    assert.equal(search[0]?.document.id, document.id);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator project context read accepts id alias from model tool calls", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  let readToolObserved = false;
  let documentId = "";
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [
                {
                  id: "tool_call_read_context",
                  name: "projectContext.read",
                  kind: "read",
                  arguments: { id: documentId },
                  reason: "Read the pinned context before answering."
                }
              ]
            })
          };
        }
        if (request.promptKind === "coordinator-action-plan") {
          readToolObserved = /CONTEXT-ALPHA/.test(request.userPrompt);
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Answer from context.",
              rationale: "The context read succeeded.",
              references: {},
              actions: [
                {
                  type: "answer",
                  summary: "Return context-backed answer.",
                  rationale: "The requested context was available.",
                  content: "CONTEXT-ALPHA is available."
                }
              ],
              risk: { requiresApproval: false }
            })
          };
        }
        throw new Error(`Unexpected prompt kind: ${request.promptKind}`);
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Project context alias",
      projectPath: repoPath,
      projectName: "Harness"
    });
    const document = await service.createProjectContextDocument({
      projectPath: repoPath,
      projectName: "Harness",
      title: "Fixture coordinator rule",
      documentType: "guidance",
      includeMode: "pinned",
      content: "CONTEXT-ALPHA must be preserved in coordinator answers.",
      tags: ["CONTEXT-ALPHA"]
    });
    documentId = document.id;

    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "What pinned context applies?",
      repoPath
    });

    assert.equal(result.action.type, "chat");
    assert.equal(readToolObserved, true);
    assert.match(result.conversation.events.at(-1)?.content ?? "", /CONTEXT-ALPHA/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("project context uploads persist originals and extracted text outside the repo", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  const repoPath = path.join(baseDir, "repo");

  try {
    const [document] = await service.createProjectContextUploadDocuments({
      projectPath: repoPath,
      projectName: "Harness",
      title: "Agent workflow rules",
      documentType: "guidance",
      includeMode: "pinned",
      files: [{
        name: "AGENTS.md",
        mimeType: "text/markdown",
        bytes: Buffer.from("# Agent Rules\n\nUse one worktree per active session.\n", "utf8")
      }]
    });

    assert.ok(document);
    assert.equal(document.title, "Agent workflow rules");
    assert.equal(document.documentType, "guidance");
    assert.equal(document.source, "upload");
    assert.equal(document.includeMode, "pinned");
    assert.equal(document.previewType, "markdown");
    assert.equal(document.originalPath?.startsWith("projects/"), true);
    assert.equal(document.contentPath?.startsWith("projects/"), true);

    const original = await fs.readFile(path.join(baseDir, ".agent-harness", document.originalPath ?? ""), "utf8");
    assert.match(original, /one worktree/);

    const originalFile = await service.readProjectContextOriginalFile(document.id);
    assert.equal(originalFile.mimeType, "text/markdown");
    assert.match(originalFile.content.toString("utf8"), /one worktree/);

    const read = await service.readProjectContextDocument(document.id);
    assert.match(read.content ?? "", /Agent Rules/);

    const listed = service.listProjectContextDocuments({ projectPath: repoPath, documentType: "guidance" });
    assert.equal(listed.length, 1);
    assert.equal(listed[0]?.id, document.id);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("project context uploads validate batches before writing documents", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  const repoPath = path.join(baseDir, "repo");

  try {
    await assert.rejects(
      service.createProjectContextUploadDocuments({
        projectPath: repoPath,
        files: [
          {
            name: "valid.md",
            mimeType: "text/markdown",
            bytes: Buffer.from("# Valid\n", "utf8")
          },
          {
            name: "too-large.md",
            mimeType: "text/markdown",
            bytes: Buffer.alloc(25 * 1024 * 1024 + 1)
          }
        ]
      }),
      /exceeds 25 MiB limit/
    );

    assert.equal(service.listProjectContextDocuments({ projectPath: repoPath, includeArchived: true }).length, 0);
    await assert.rejects(
      fs.access(path.join(baseDir, ".agent-harness", "projects")),
      /ENOENT/
    );
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("project context archive hides documents from active lists without deleting content", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  const repoPath = path.join(baseDir, "repo");

  try {
    const document = await service.createProjectContextDocument({
      projectPath: repoPath,
      title: "Old note",
      content: "Archive me after migration."
    });

    const archived = await service.archiveProjectContextDocument(document.id);
    assert.equal(archived.status, "archived");
    assert.ok(archived.archivedAt);

    assert.equal(service.listProjectContextDocuments({ projectPath: repoPath }).length, 0);
    assert.equal(service.listProjectContextDocuments({ projectPath: repoPath, includeArchived: true }).length, 1);

    const read = await service.readProjectContextDocument(document.id);
    assert.match(read.content ?? "", /Archive me/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("research source events mirror into shared project context across sessions", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  const repoPath = path.join(baseDir, "repo");

  try {
    const first = service.createConversationSession({
      title: "Research one",
      projectPath: repoPath,
      projectName: "Research",
      projectKind: "research-corpus"
    });
    service.createConversationSession({
      title: "Research two",
      projectPath: repoPath,
      projectName: "Research",
      projectKind: "research-corpus"
    });

    service.appendConversationEvent(first.session.id, {
      source: "system",
      type: "status",
      content: "Queued research source: Example",
      metadata: {
        action: "research-source-added",
        source: {
          id: "source_example",
          type: "url",
          url: "https://example.com/report",
          title: "Example report",
          selected: true
        }
      }
    });

    const sources = service.listProjectContextDocuments({
      projectPath: repoPath,
      documentType: "research-source"
    });
    assert.equal(sources.length, 1);
    assert.equal(sources[0]?.title, "Example report");
    assert.equal(sources[0]?.sourceUri, "https://example.com/report");

    service.appendConversationEvent(first.session.id, {
      source: "system",
      type: "status",
      content: "Removed research source.",
      metadata: {
        action: "research-source-removed",
        sourceId: "source_example"
      }
    });

    assert.equal(service.listProjectContextDocuments({ projectPath: repoPath, documentType: "research-source" }).length, 0);
    assert.equal(service.listProjectContextDocuments({ projectPath: repoPath, documentType: "research-source", includeArchived: true }).length, 1);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("research studio assets are saved as project context documents", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  const repoPath = path.join(baseDir, "repo");

  try {
    const conversation = service.createConversationSession({
      title: "Research corpus",
      projectPath: repoPath,
      projectName: "Research",
      projectKind: "research-corpus"
    });

    await service.saveConversationResearchAsset(conversation.session.id, {
      title: "Research brief",
      path: "briefs/brief.md",
      previewType: "markdown",
      type: "brief",
      content: "# Brief\n\nShared research context."
    });

    const assets = service.listProjectContextDocuments({
      projectPath: repoPath,
      documentType: "research-asset"
    });
    assert.equal(assets.length, 1);
    assert.equal(assets[0]?.title, "Research brief");

    const read = await service.readProjectContextDocument(assets[0]!.id);
    assert.match(read.content ?? "", /Shared research context/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("placeholder conversation sessions get concise titles from the first user request", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);

  try {
    const created = service.createConversationSession({
      title: "Untitled session",
      createInitialEvent: false,
      projectPath: path.join(baseDir, "repo"),
      projectName: "Harness"
    });

    const result = await service.handleCoordinatorMessage(created.session.id, {
      content: "I think we can do a better job with session naming",
      repoPath: path.join(baseDir, "repo"),
      createRun: false
    });

    assert.equal(result.conversation.session.title, "Improve session naming");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("live audio conversation sessions persist audio routing", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);

  try {
    const created = service.createConversationSession({
      title: "Live audio chat",
      origin: "audio",
      conversationType: "live-audio",
      audioProvider: "openai-realtime",
      audioModel: "gpt-realtime",
      audioVoice: "alloy"
    });

    assert.equal(created.session.origin, "audio");
    assert.equal(created.session.conversationType, "live-audio");
    assert.equal(created.session.audioProvider, "openai-realtime");
    assert.equal(created.session.audioModel, "gpt-realtime");
    assert.equal(created.session.audioVoice, "alloy");

    const listed = service.listConversationSessions().find((session) => session.id === created.session.id);
    assert.ok(listed);
    assert.equal(listed.conversationType, "live-audio");
    assert.equal(listed.audioModel, "gpt-realtime");

    const audio = service.createAudioSession({
      conversationId: created.session.id,
      mode: "realtime-audio",
      provider: "openai-realtime",
      model: "gpt-realtime",
      voice: "alloy"
    });
    assert.equal(audio.session.conversationId, created.session.id);
    assert.equal(audio.session.status, "active");
    assert.equal(audio.session.model, "gpt-realtime");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("conversation sessions repair project labels from linked runs", async () => {
  const baseDir = await createTestBaseDir();
  const service = await createHarnessService(baseDir);
  const repoPath = path.join(baseDir, "repo");

  try {
    const run = await service.createRun({
      workflowTemplateId: "provider-smoke",
      goal: "Inspect project navigation repair",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });
    const created = service.createConversationSession({
      title: "Inspect the current project dir",
      activeRunId: run.run.id,
      createInitialEvent: false
    });

    assert.equal(created.session.projectPath, undefined);

    const listed = service.listConversationSessions().find((session) => session.id === created.session.id);
    assert.ok(listed);
    assert.equal(listed.projectPath, repoPath);
    assert.equal(listed.projectName, "repo");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
