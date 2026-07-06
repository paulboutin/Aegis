import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";

import { createHarnessService } from "../src/orchestrator";
import { readCoordinatorGitPlan } from "../src/orchestrator/coordinator-git";
import { coordinatorMessageResultSchema } from "../src/shared/contracts";
import { createTestBaseDir } from "../test-helpers/coordinator-fixtures";

const execFileAsync = promisify(execFile);

test("model-backed coordinator inspects dirty git worktree before commit guidance", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n", "utf8");
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], {
    cwd: repoPath,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.invalid",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.invalid"
    }
  });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n\nCoordinator git tooling.\n", "utf8");
  await fs.writeFile(path.join(repoPath, "notes.md"), "Untracked note.\n", "utf8");

  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coordinator-tool-plan") {
          assert.match(request.userPrompt, /workspace\.gitStatus/);
          assert.match(request.userPrompt, /workspace\.gitDiff/);
          assert.match(request.userPrompt, /requestedRepoPath/);
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [
                {
                  id: "tool_call_git_status",
                  name: "workspace.gitStatus",
                  kind: "read",
                  arguments: {},
                  reason: "The user asked what should be committed, so inspect the dirty git worktree first."
                },
                {
                  id: "tool_call_git_diff",
                  name: "workspace.gitDiff",
                  kind: "read",
                  arguments: {
                    maxBytes: 8000
                  },
                  reason: "A bounded diff is needed to summarize commit contents without staging or committing."
                }
              ]
            })
          };
        }
        if (request.promptKind === "coordinator-action-plan") {
          assert.match(request.userPrompt, /README\.md/);
          assert.match(request.userPrompt, /notes\.md/);
          assert.match(request.userPrompt, /Coordinator git tooling/);
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Summarize local git changes for commit preparation.",
              rationale: "The coordinator inspected git status and a bounded diff before answering.",
              references: {},
              actions: [
                {
                  type: "answer",
                  summary: "Answer from dirty worktree inspection.",
                  rationale: "Staging and committing are not available coordinator actions yet.",
                  content: "I found README.md modified and notes.md untracked. A good commit would group the coordinator git tooling changes after review."
                }
              ],
              risk: {
                requiresApproval: false,
                policyClasses: ["read-only"]
              }
            })
          };
        }
        throw new Error(`Unexpected prompt kind: ${request.promptKind}`);
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Commit prep",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "What should I commit from the recent coordinator work?",
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "chat");
    assert.match(result.conversation.events.at(-1)?.content ?? "", /README\.md modified/);
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.equal(turns.length, 1);
    assert.deepEqual(turns[0].toolCalls.map((call) => call.name), ["workspace.gitStatus", "workspace.gitDiff"]);
    assert.equal(turns[0].toolResults[0]?.status, "completed");
    assert.equal(turns[0].toolResults[1]?.status, "completed");
    assert.match(JSON.stringify(turns[0].toolResults[0]?.content), /notes\.md/);
    assert.match(JSON.stringify(turns[0].toolResults[1]?.content), /Coordinator git tooling/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator commits when the operator explicitly asks", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n", "utf8");
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.name", "Test"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.email", "test@example.invalid"], { cwd: repoPath });
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], { cwd: repoPath });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n\nCommitted by coordinator.\n", "utf8");
  await fs.writeFile(path.join(repoPath, "commit-notes.md"), "Include this untracked file.\n", "utf8");

  const service = await createHarnessService(baseDir, {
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
                  id: "tool_call_git_status",
                  name: "workspace.gitStatus",
                  kind: "read",
                  arguments: {},
                  reason: "The operator explicitly asked to commit the current changes."
                },
                {
                  id: "tool_call_git_diff",
                  name: "workspace.gitDiff",
                  kind: "read",
                  arguments: {},
                  reason: "Inspect the diff before forming the commit action."
                }
              ]
            })
          };
        }
        if (request.promptKind === "coordinator-action-plan") {
          assert.match(request.userPrompt, /Committed by coordinator/);
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Commit the explicitly requested local changes.",
              rationale: "The operator asked to commit, and git status/diff showed the intended dirty worktree.",
              actions: [
                {
                  type: "git-commit",
                  summary: "Commit current worktree changes.",
                  rationale: "Explicit operator request is approval for this bounded git action.",
                  message: "Add coordinator commit tooling",
                  paths: [],
                  includeAll: true
                },
                {
                  type: "answer",
                  summary: "Report commit completion.",
                  rationale: "Tell the operator what was done.",
                  content: "Committed the current coordinator changes."
                }
              ],
              risk: {
                requiresApproval: false,
                policyClasses: ["write-to-workspace"]
              }
            })
          };
        }
        throw new Error(`Unexpected prompt kind: ${request.promptKind}`);
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Commit current work",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Commit the recent coordinator changes.",
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "git-operation");
    const log = await execFileAsync("git", ["log", "-1", "--pretty=%s"], { cwd: repoPath });
    assert.equal(log.stdout.trim(), "Add coordinator commit tooling");
    const status = await execFileAsync("git", ["status", "--short"], { cwd: repoPath });
    assert.equal(status.stdout.trim(), "");
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.deepEqual(turns[0].executedActionIds, ["git-commit:1", "answer:2"]);
    assert.equal(turns[0].gitOperations.length, 1);
    assert.equal(turns[0].gitOperations[0].actionType, "git-commit");
    const commit = (await execFileAsync("git", ["rev-parse", "--short", "HEAD"], { cwd: repoPath })).stdout.trim();
    assert.equal(turns[0].gitOperations[0].commit, commit);
    assert.equal(turns[0].gitOperations[0].afterStatus?.clean, true);
    const events = service.getConversationSession(conversation.session.id).events;
    assert.match(events.at(-1)?.content ?? "", new RegExp(commit));
    assert.match(events.at(-1)?.content ?? "", /Worktree is clean/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator accepts commitMessage alias in repaired git commit plans", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n", "utf8");
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.name", "Test"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.email", "test@example.invalid"], { cwd: repoPath });
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], { cwd: repoPath });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n\nRepaired commit message alias.\n", "utf8");

  const seenPromptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        seenPromptKinds.push(request.promptKind);
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [
                {
                  id: "tool_call_git_status",
                  name: "workspace.gitStatus",
                  kind: "read",
                  arguments: {},
                  reason: "The operator explicitly asked to commit the current changes."
                },
                {
                  id: "tool_call_git_diff",
                  name: "workspace.gitDiff",
                  kind: "read",
                  arguments: {},
                  reason: "Inspect the dirty worktree before the commit action."
                }
              ]
            })
          };
        }
        if (request.promptKind === "coordinator-action-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              actions: [
                {
                  type: "answer",
                  content: "This intentionally lacks the required action-plan envelope."
                }
              ]
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan-repair");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Repair malformed commit plan.",
            rationale: "The operator asked for a bounded git commit and git inspection found a dirty worktree.",
            references: {},
            actions: [
              {
                type: "git-commit",
                summary: "Commit current worktree changes.",
                rationale: "Explicit operator request is approval for this bounded git action.",
                commitMessage: "Repair coordinator git commit parsing",
                paths: [],
                includeAll: true
              },
              {
                type: "answer",
                summary: "Report commit completion.",
                rationale: "Tell the operator what was done.",
                content: "Committed the current coordinator changes."
              }
            ],
            risk: {
              requiresApproval: true,
              policyClasses: ["repo-write-requires-approval"]
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Repair commit message alias",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Commit the recent coordinator changes.",
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "git-operation", JSON.stringify(result, null, 2));
    assert.deepEqual(seenPromptKinds, ["coordinator-tool-plan", "coordinator-action-plan", "coordinator-action-plan-repair"]);
    const log = await execFileAsync("git", ["log", "-1", "--pretty=%s"], { cwd: repoPath });
    assert.equal(log.stdout.trim(), "Repair coordinator git commit parsing");
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.equal(turns[0].status, "completed");
    assert.deepEqual(turns[0].executedActionIds, ["git-commit:1", "answer:2"]);
    assert.equal(turns[0].gitOperations[0]?.message, "Repair coordinator git commit parsing");
    assert.equal(turns[0].gitOperations[0]?.committedFiles?.includes("README.md"), true);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator repairs empty scoped git commit paths after gitPlan shorthand", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n", "utf8");
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.name", "Test"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.email", "test@example.invalid"], { cwd: repoPath });
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], { cwd: repoPath });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n\nScoped commit.\n", "utf8");
  await fs.writeFile(path.join(repoPath, "notes.md"), "Leave this untracked.\n", "utf8");

  const seenPromptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        seenPromptKinds.push(request.promptKind);
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [
                {
                  id: "tool_call_git_plan",
                  name: "workspace.gitPlan",
                  kind: "read",
                  arguments: {
                    repoPath,
                    intent: "commit",
                    files: ["README.md"],
                    commitMessage: "Commit scoped README change"
                  },
                  reason: "Preview the scoped commit before mutation."
                }
              ]
            })
          };
        }
        if (request.promptKind === "coordinator-action-plan") {
          assert.match(request.userPrompt, /wouldCommitFiles/);
          assert.match(request.userPrompt, /README\.md/);
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Commit the inspected README change.",
              rationale: "The git plan identified README.md as the intended commit scope.",
              actions: [
                {
                  type: "git-commit",
                  summary: "Commit scoped README change.",
                  rationale: "This intentionally omits paths to exercise validation repair.",
                  message: "Commit scoped README change",
                  paths: [],
                  includeAll: false
                },
                {
                  type: "answer",
                  content: "Committed the scoped README change."
                }
              ],
              risk: {
                requiresApproval: false,
                policyClasses: ["write-to-workspace"]
              }
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan-validation-repair");
        assert.match(request.userPrompt, /git-commit requires includeAll=true or at least one explicit path/);
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Repair scoped commit paths.",
            rationale: "The inspected git plan showed README.md as the scoped commit file.",
            actions: [
              {
                type: "git-commit",
                summary: "Commit scoped README change.",
                rationale: "Explicitly commit the inspected file from the git plan.",
                message: "Commit scoped README change",
                paths: ["README.md"],
                includeAll: false
              },
              {
                type: "answer",
                content: "Committed README.md and left unrelated files alone."
              }
            ],
            risk: {
              requiresApproval: false,
              policyClasses: ["write-to-workspace"]
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Commit scoped work",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Commit just the inspected README change.",
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "git-operation");
    assert.deepEqual(seenPromptKinds, ["coordinator-tool-plan", "coordinator-action-plan", "coordinator-action-plan-validation-repair"]);
    const log = await execFileAsync("git", ["log", "-1", "--pretty=%s"], { cwd: repoPath });
    assert.equal(log.stdout.trim(), "Commit scoped README change");
    const status = await execFileAsync("git", ["status", "--short"], { cwd: repoPath });
    assert.equal(status.stdout.trim(), "?? notes.md");
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.equal(turns[0].status, "completed");
    assert.deepEqual(turns[0].executedActionIds, ["git-commit:1", "answer:2"]);
    assert.deepEqual(turns[0].gitOperations[0].committedFiles, ["README.md"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator pushes after conversational approval", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  const remotePath = path.join(baseDir, "remote.git");
  await execFileAsync("git", ["init", "--bare", remotePath]);
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n", "utf8");
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.name", "Test"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.email", "test@example.invalid"], { cwd: repoPath });
  await execFileAsync("git", ["remote", "add", "origin", remotePath], { cwd: repoPath });
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], { cwd: repoPath });
  const branch = (await execFileAsync("git", ["branch", "--show-current"], { cwd: repoPath })).stdout.trim();
  await execFileAsync("git", ["push", "-u", "origin", branch], { cwd: repoPath });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n\nReady to push.\n", "utf8");
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "Prepare pushable work"], { cwd: repoPath });
  const localHead = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: repoPath })).stdout.trim();

  const service = await createHarnessService(baseDir, {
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
                  id: "tool_call_git_status",
                  name: "workspace.gitStatus",
                  kind: "read",
                  arguments: {},
                  reason: "The operator gave conversational approval to push the prepared branch."
                }
              ]
            })
          };
        }
        if (request.promptKind === "coordinator-action-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Push after conversational approval.",
              rationale: "The previous coordinator message described the push and the operator said to push it.",
              actions: [
                {
                  type: "git-push",
                  summary: "Push prepared branch.",
                  rationale: "Conversational approval authorizes this bounded git push.",
                  remote: "origin",
                  branch,
                  setUpstream: false
                },
                {
                  type: "answer",
                  summary: "Report push completion.",
                  rationale: "Tell the operator what was done.",
                  content: "Pushed the prepared branch."
                }
              ],
              risk: {
                requiresApproval: false,
                policyClasses: ["external-write-requires-approval"]
              }
            })
          };
        }
        throw new Error(`Unexpected prompt kind: ${request.promptKind}`);
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Push approval",
      origin: "dashboard"
    });
    service.appendConversationEvent(conversation.session.id, {
      source: "coordinator",
      type: "message",
      content: "The branch is ready to push when you approve it."
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Approved, push it.",
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "git-operation", JSON.stringify(result, null, 2));
    const remoteHead = (await execFileAsync("git", ["--git-dir", remotePath, "rev-parse", branch])).stdout.trim();
    assert.equal(remoteHead, localHead);
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.deepEqual(turns[0].executedActionIds, ["git-push:1", "answer:2"]);
    assert.equal(turns[0].gitOperations.length, 1);
    assert.equal(turns[0].gitOperations[0].actionType, "git-push");
    assert.equal(turns[0].gitOperations[0].pushedRef, `origin/${branch}`);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator adds origin, renames main, and pushes upstream through typed git actions", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  const remotePath = path.join(baseDir, "remote.git");
  await fs.mkdir(repoPath, { recursive: true });
  await execFileAsync("git", ["init", "--bare", remotePath]);
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.name", "Test"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.email", "test@example.invalid"], { cwd: repoPath });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Remote bootstrap\n", "utf8");
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], { cwd: repoPath });
  const localHead = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: repoPath })).stdout.trim();

  const service = await createHarnessService(baseDir, {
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
                  id: "tool_call_git_status",
                  name: "workspace.gitStatus",
                  kind: "read",
                  arguments: {},
                  reason: "Inspect the current branch before adding origin and pushing."
                },
                {
                  id: "tool_call_git_remotes",
                  name: "workspace.gitRemotes",
                  kind: "read",
                  arguments: {},
                  reason: "Confirm origin is not configured yet."
                }
              ]
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Add origin, rename the branch to main, and push upstream.",
            rationale: "The operator provided explicit bounded git commands.",
            actions: [
              {
                type: "git-remote-add",
                summary: "Add origin remote.",
                rationale: "The operator asked to add this GitHub origin remote.",
                remote: "origin",
                url: remotePath
              },
              {
                type: "git-branch",
                summary: "Rename current branch to main.",
                rationale: "The operator asked for branch -M main.",
                branch: "main",
                mode: "rename-current"
              },
              {
                type: "git-push",
                summary: "Push main upstream.",
                rationale: "The operator asked for push -u origin main.",
                remote: "origin",
                branch: "main",
                setUpstream: true
              },
              {
                type: "answer",
                summary: "Report git bootstrap completion.",
                rationale: "Tell the operator what was done.",
                content: "Added origin, renamed the branch to main, and pushed upstream."
              }
            ],
            risk: {
              requiresApproval: false,
              policyClasses: ["external-write-requires-approval"]
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Bootstrap remote",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: [
        "git remote add origin git@github.com:paulboutin/Phigure_AI.git",
        "git branch -M main",
        "git push -u origin main"
      ].join("\n"),
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "git-operation", JSON.stringify(result, null, 2));
    assert.equal((await execFileAsync("git", ["branch", "--show-current"], { cwd: repoPath })).stdout.trim(), "main");
    assert.equal((await execFileAsync("git", ["remote", "get-url", "origin"], { cwd: repoPath })).stdout.trim(), remotePath);
    const remoteHead = (await execFileAsync("git", ["--git-dir", remotePath, "rev-parse", "main"])).stdout.trim();
    assert.equal(remoteHead, localHead);
    const upstream = (await execFileAsync("git", ["rev-parse", "--abbrev-ref", "main@{upstream}"], { cwd: repoPath })).stdout.trim();
    assert.equal(upstream, "origin/main");
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.deepEqual(turns[0].executedActionIds, ["git-remote-add:1", "git-branch:2", "git-push:3", "answer:4"]);
    assert.deepEqual(turns[0].gitOperations.map((operation) => operation.actionType), ["git-remote-add", "git-branch", "git-push"]);
    assert.equal(turns[0].gitOperations[0]?.remoteUrl, remotePath);
    assert.equal(turns[0].gitOperations[1]?.mode, "rename-current");
    assert.equal(turns[0].gitOperations[2]?.pushedRef, "origin/main");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator repairs clone into non-empty folder into safe git bootstrap actions", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  const remotePath = path.join(baseDir, "remote.git");
  const originalGitAuthorName = process.env.GIT_AUTHOR_NAME;
  const originalGitAuthorEmail = process.env.GIT_AUTHOR_EMAIL;
  const originalGitCommitterName = process.env.GIT_COMMITTER_NAME;
  const originalGitCommitterEmail = process.env.GIT_COMMITTER_EMAIL;
  process.env.GIT_AUTHOR_NAME = "Test";
  process.env.GIT_AUTHOR_EMAIL = "test@example.invalid";
  process.env.GIT_COMMITTER_NAME = "Test";
  process.env.GIT_COMMITTER_EMAIL = "test@example.invalid";
  await fs.mkdir(repoPath, { recursive: true });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Existing scaffold\n", "utf8");
  await execFileAsync("git", ["init", "--bare", remotePath]);

  const seenPromptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        seenPromptKinds.push(request.promptKind);
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [
                {
                  id: "tool_call_project",
                  name: "workspace.inspectProject",
                  kind: "read",
                  arguments: { repoPath },
                  reason: "Inspect whether the clone target already has files."
                }
              ]
            })
          };
        }
        if (request.promptKind === "coordinator-action-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Clone requested repository.",
              rationale: "The operator used clone wording.",
              actions: [
                {
                  type: "clone-repository",
                  summary: "Clone the GitHub repository.",
                  rationale: "The request said clone.",
                  repoPath,
                  remoteUrl: remotePath
                }
              ],
              risk: {
                requiresApproval: false,
                policyClasses: ["external-write-requires-approval"]
              }
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan-validation-repair");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Bootstrap existing non-empty folder instead of cloning into it.",
            rationale: "The target folder already contains scaffold files, so cloning directly would fail.",
            actions: [
              {
                type: "git-init",
                summary: "Initialize git in the existing folder.",
                rationale: "The existing scaffold should become the repository contents.",
                repoPath,
                initialBranch: "main"
              },
              {
                type: "git-remote-add",
                summary: "Add origin remote.",
                rationale: "The remote URL was supplied by the operator.",
                repoPath,
                remote: "origin",
                url: remotePath
              },
              {
                type: "git-commit",
                summary: "Commit scaffold files.",
                rationale: "The initial scaffold files need an initial commit before push.",
                repoPath,
                message: "Initial Phigure planning scaffold",
                includeAll: true,
                paths: []
              },
              {
                type: "git-push",
                summary: "Push main upstream.",
                rationale: "The operator asked to publish the initial changes.",
                repoPath,
                remote: "origin",
                branch: "main",
                setUpstream: true
              },
              {
                type: "answer",
                summary: "Report safe bootstrap completion.",
                rationale: "Tell the operator clone wording was handled safely.",
                content: "Initialized the existing folder, added origin, committed the scaffold, and pushed main."
              }
            ],
            risk: {
              requiresApproval: false,
              policyClasses: ["external-write-requires-approval"]
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Clone non-empty folder",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "The repo was created on GitHub. Please clone this into the local project folder and push the initial changes up.",
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "git-operation");
    assert.deepEqual(seenPromptKinds, ["coordinator-tool-plan", "coordinator-action-plan", "coordinator-action-plan-validation-repair"]);
    assert.equal((await execFileAsync("git", ["branch", "--show-current"], { cwd: repoPath })).stdout.trim(), "main");
    assert.equal((await execFileAsync("git", ["remote", "get-url", "origin"], { cwd: repoPath })).stdout.trim(), remotePath);
    const remoteHead = (await execFileAsync("git", ["--git-dir", remotePath, "rev-parse", "main"])).stdout.trim();
    const localHead = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: repoPath })).stdout.trim();
    assert.equal(remoteHead, localHead);
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.deepEqual(turns[0].validationErrors, []);
    assert.deepEqual(turns[0].executedActionIds, ["git-init:1", "git-remote-add:2", "git-commit:3", "git-push:4", "answer:5"]);
    assert.deepEqual(turns[0].gitOperations.map((operation) => operation.actionType), ["git-init", "git-remote-add", "git-commit", "git-push"]);
  } finally {
    service.close();
    if (originalGitAuthorName === undefined) {
      delete process.env.GIT_AUTHOR_NAME;
    } else {
      process.env.GIT_AUTHOR_NAME = originalGitAuthorName;
    }
    if (originalGitAuthorEmail === undefined) {
      delete process.env.GIT_AUTHOR_EMAIL;
    } else {
      process.env.GIT_AUTHOR_EMAIL = originalGitAuthorEmail;
    }
    if (originalGitCommitterName === undefined) {
      delete process.env.GIT_COMMITTER_NAME;
    } else {
      process.env.GIT_COMMITTER_NAME = originalGitCommitterName;
    }
    if (originalGitCommitterEmail === undefined) {
      delete process.env.GIT_COMMITTER_EMAIL;
    } else {
      process.env.GIT_COMMITTER_EMAIL = originalGitCommitterEmail;
    }
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator converts answer-only git bootstrap into typed git actions before model repair", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  const remotePath = path.join(baseDir, "remote.git");
  const originalGitAuthorName = process.env.GIT_AUTHOR_NAME;
  const originalGitAuthorEmail = process.env.GIT_AUTHOR_EMAIL;
  const originalGitCommitterName = process.env.GIT_COMMITTER_NAME;
  const originalGitCommitterEmail = process.env.GIT_COMMITTER_EMAIL;
  process.env.GIT_AUTHOR_NAME = "Test";
  process.env.GIT_AUTHOR_EMAIL = "test@example.invalid";
  process.env.GIT_COMMITTER_NAME = "Test";
  process.env.GIT_COMMITTER_EMAIL = "test@example.invalid";
  await fs.mkdir(repoPath, { recursive: true });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Existing scaffold\n", "utf8");
  await execFileAsync("git", ["init", "--bare", remotePath]);

  const service = await createHarnessService(baseDir, {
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
                  id: "tool_call_git_status",
                  name: "workspace.gitStatus",
                  kind: "read",
                  arguments: { repoPath },
                  reason: "Inspect git status before pushing."
                }
              ]
            })
          };
        }
        if (request.promptKind === "coordinator-action-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Initialize the existing local project folder as a Git repository, connect it to the provided GitHub repository, commit the current project contents, and push the initial commit.",
              rationale: "The inspected git state showed the workspace is not currently a Git repository.",
              actions: [
                {
                  type: "answer",
                  summary: "Proceed with bounded git initialization and initial push.",
                  rationale: "The local folder needs Git initialization before adding the remote and pushing.",
                  content: `Use ${repoPath} as the project folder. Initialize Git there, add origin as ${remotePath}, set the branch to main, stage the current project contents, create an initial commit with message "Initial commit", then push main to origin with upstream tracking.`
                }
              ],
              references: {
                conversationEventIds: [],
                runIds: [],
                taskSessionIds: [],
                approvalIds: [],
                artifactPaths: [],
                conversationArtifactPaths: [],
                memoryRecordIds: [],
                profileIds: [],
                capabilityIds: [],
                planIds: []
              },
              risk: {
                requiresApproval: true,
                policyClasses: ["write-to-workspace", "external-write-requires-approval"]
              }
            })
          };
        }
        throw new Error(`Unexpected prompt kind: ${request.promptKind}`);
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Answer only git bootstrap",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: `The repo was created on GitHub here: ${remotePath}. Please add the repo into the local project folder and push the initial changes up.`,
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "git-operation", JSON.stringify(result, null, 2));
    assert.equal((await execFileAsync("git", ["branch", "--show-current"], { cwd: repoPath })).stdout.trim(), "main");
    assert.equal((await execFileAsync("git", ["remote", "get-url", "origin"], { cwd: repoPath })).stdout.trim(), remotePath);
    const remoteHead = (await execFileAsync("git", ["--git-dir", remotePath, "rev-parse", "main"])).stdout.trim();
    const localHead = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: repoPath })).stdout.trim();
    assert.equal(remoteHead, localHead);
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.equal(turns[0].status, "completed");
    assert.deepEqual(turns[0].executedActionIds, ["git-init:1", "git-remote-add:2", "git-commit:3", "git-push:4", "answer:5"]);
    assert.deepEqual(turns[0].gitOperations.map((operation) => operation.actionType), ["git-init", "git-remote-add", "git-commit", "git-push"]);
  } finally {
    service.close();
    if (originalGitAuthorName === undefined) {
      delete process.env.GIT_AUTHOR_NAME;
    } else {
      process.env.GIT_AUTHOR_NAME = originalGitAuthorName;
    }
    if (originalGitAuthorEmail === undefined) {
      delete process.env.GIT_AUTHOR_EMAIL;
    } else {
      process.env.GIT_AUTHOR_EMAIL = originalGitAuthorEmail;
    }
    if (originalGitCommitterName === undefined) {
      delete process.env.GIT_COMMITTER_NAME;
    } else {
      process.env.GIT_COMMITTER_NAME = originalGitCommitterName;
    }
    if (originalGitCommitterEmail === undefined) {
      delete process.env.GIT_COMMITTER_EMAIL;
    } else {
      process.env.GIT_COMMITTER_EMAIL = originalGitCommitterEmail;
    }
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator normalizes underspecified git bootstrap before model repair", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  const remotePath = path.join(baseDir, "remote.git");
  const originalGitAuthorName = process.env.GIT_AUTHOR_NAME;
  const originalGitAuthorEmail = process.env.GIT_AUTHOR_EMAIL;
  const originalGitCommitterName = process.env.GIT_COMMITTER_NAME;
  const originalGitCommitterEmail = process.env.GIT_COMMITTER_EMAIL;
  process.env.GIT_AUTHOR_NAME = "Test";
  process.env.GIT_AUTHOR_EMAIL = "test@example.invalid";
  process.env.GIT_COMMITTER_NAME = "Test";
  process.env.GIT_COMMITTER_EMAIL = "test@example.invalid";
  await fs.mkdir(repoPath, { recursive: true });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Existing scaffold\n", "utf8");
  await execFileAsync("git", ["init", "--bare", remotePath]);

  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({ toolCalls: [] })
          };
        }
        if (request.promptKind === "coordinator-action-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Initialize and push the project.",
              rationale: "The folder needs git initialization and an initial push.",
              actions: [
                {
                  type: "answer",
                  summary: "Explain setup.",
                  rationale: "Tell the user the intended git setup.",
                  content: "I will initialize git, add origin, commit current contents, and push main."
                },
                {
                  type: "git-init",
                  summary: "Initialize local git repository.",
                  rationale: "The folder is not a git repository.",
                  repoPath
                },
                {
                  type: "git-remote-add",
                  summary: "Add GitHub origin remote.",
                  rationale: "The user provided the remote.",
                  repoPath,
                  remote: "origin",
                  url: remotePath
                },
                {
                  type: "git-branch",
                  summary: "Rename current branch to main.",
                  rationale: "Use main for the initial push.",
                  repoPath,
                  branch: "main",
                  mode: "rename-current"
                },
                {
                  type: "git-commit",
                  summary: "Create initial commit from current project contents.",
                  rationale: "The current project contents need the initial commit.",
                  repoPath,
                  message: "Initial commit"
                },
                {
                  type: "git-push",
                  summary: "Push initial commit upstream.",
                  rationale: "Push the initial branch to origin.",
                  repoPath,
                  remote: "origin",
                  setUpstream: true
                }
              ],
              risk: {
                requiresApproval: true,
                policyClasses: ["write-to-workspace", "external-write-requires-approval"]
              }
            })
          };
        }
        throw new Error(`Unexpected prompt kind: ${request.promptKind}`);
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Normalize typed git bootstrap",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: `The repo was created on GitHub here: ${remotePath}. Please add it as this tracked local project folder and push the initial changes up.`,
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "git-operation");
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.equal(turns[0].status, "completed");
    assert.deepEqual(turns[0].validationErrors, []);
    assert.deepEqual(turns[0].gitOperations.map((operation) => operation.actionType), ["git-init", "git-remote-add", "git-branch", "git-commit", "git-push"]);
    assert.equal(turns[0].gitOperations.find((operation) => operation.actionType === "git-commit")?.includeAll, true);
  } finally {
    service.close();
    if (originalGitAuthorName === undefined) {
      delete process.env.GIT_AUTHOR_NAME;
    } else {
      process.env.GIT_AUTHOR_NAME = originalGitAuthorName;
    }
    if (originalGitAuthorEmail === undefined) {
      delete process.env.GIT_AUTHOR_EMAIL;
    } else {
      process.env.GIT_AUTHOR_EMAIL = originalGitAuthorEmail;
    }
    if (originalGitCommitterName === undefined) {
      delete process.env.GIT_COMMITTER_NAME;
    } else {
      process.env.GIT_COMMITTER_NAME = originalGitCommitterName;
    }
    if (originalGitCommitterEmail === undefined) {
      delete process.env.GIT_COMMITTER_EMAIL;
    } else {
      process.env.GIT_COMMITTER_EMAIL = originalGitCommitterEmail;
    }
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator creates branch, pushes, and opens PR through typed git actions", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  const remotePath = path.join(baseDir, "remote.git");
  const fakeBin = path.join(baseDir, "bin");
  const originalPath = process.env.PATH;
  await fs.mkdir(fakeBin, { recursive: true });
  await fs.writeFile(
    path.join(fakeBin, "gh"),
    [
      "#!/bin/sh",
      "if [ \"$1\" = \"--version\" ]; then echo 'gh version 2.0.0'; exit 0; fi",
      "if [ \"$1\" = \"pr\" ] && [ \"$2\" = \"list\" ]; then echo '[]'; exit 0; fi",
      "if [ \"$1\" = \"pr\" ] && [ \"$2\" = \"create\" ]; then echo 'https://github.com/example/agent-harness/pull/42'; exit 0; fi",
      "echo unexpected gh args: \"$@\" >&2",
      "exit 1"
    ].join("\n"),
    "utf8"
  );
  await fs.chmod(path.join(fakeBin, "gh"), 0o755);
  process.env.PATH = `${fakeBin}${path.delimiter}${originalPath ?? ""}`;

  await execFileAsync("git", ["init", "--bare", remotePath]);
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n", "utf8");
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.name", "Test"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.email", "test@example.invalid"], { cwd: repoPath });
  await execFileAsync("git", ["remote", "add", "origin", remotePath], { cwd: repoPath });
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], { cwd: repoPath });
  const baseBranch = (await execFileAsync("git", ["branch", "--show-current"], { cwd: repoPath })).stdout.trim();
  await execFileAsync("git", ["push", "-u", "origin", baseBranch], { cwd: repoPath });

  const service = await createHarnessService(baseDir, {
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
                  id: "tool_call_git_status",
                  name: "workspace.gitStatus",
                  kind: "read",
                  arguments: {},
                  reason: "Inspect the current branch before creating a PR branch."
                },
                {
                  id: "tool_call_git_diff",
                  name: "workspace.gitDiff",
                  kind: "read",
                  arguments: {},
                  reason: "Confirm there are no uncommitted changes before branch/PR operations."
                },
                {
                  id: "tool_call_git_branches",
                  name: "workspace.gitBranches",
                  kind: "read",
                  arguments: {},
                  reason: "Inspect branch names before creating the requested branch."
                },
                {
                  id: "tool_call_git_remotes",
                  name: "workspace.gitRemotes",
                  kind: "read",
                  arguments: {},
                  reason: "Inspect remotes before pushing and creating the PR."
                }
              ]
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        assert.match(request.userPrompt, /workspace.gitBranches/);
        assert.match(request.userPrompt, /workspace.gitRemotes/);
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Create a branch, push it, and open a PR.",
            rationale: "The operator explicitly asked for bounded branch and PR git operations.",
            actions: [
              {
                type: "git-branch",
                summary: "Create feature branch.",
                rationale: "A PR needs a topic branch.",
                branch: "coordinator/pr-tooling",
                mode: "create",
                startPoint: baseBranch
              },
              {
                type: "git-push",
                summary: "Push feature branch.",
                rationale: "The PR head must exist on the remote.",
                remote: "origin",
                branch: "coordinator/pr-tooling",
                setUpstream: true
              },
              {
                type: "git-pr-create",
                summary: "Open pull request.",
                rationale: "The operator asked to create the PR.",
                remote: "origin",
                base: baseBranch,
                head: "coordinator/pr-tooling",
                title: "Add coordinator PR tooling",
                body: "Created by coordinator typed git tooling.",
                draft: true
              },
              {
                type: "answer",
                summary: "Report branch and PR.",
                rationale: "Tell the operator what was done.",
                content: "Created branch coordinator/pr-tooling, pushed it, and opened the draft PR."
              }
            ],
            risk: {
              requiresApproval: false,
              policyClasses: ["external-write-requires-approval"]
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Branch and PR",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Create a branch for the coordinator PR tooling, push it, and open a draft PR.",
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "git-operation");
    assert.equal((await execFileAsync("git", ["branch", "--show-current"], { cwd: repoPath })).stdout.trim(), "coordinator/pr-tooling");
    const remoteHead = (await execFileAsync("git", ["--git-dir", remotePath, "rev-parse", "coordinator/pr-tooling"])).stdout.trim();
    const localHead = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: repoPath })).stdout.trim();
    assert.equal(remoteHead, localHead);
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.deepEqual(turns[0].executedActionIds, ["git-branch:1", "git-push:2", "git-pr-create:3", "answer:4"]);
    assert.deepEqual(turns[0].gitOperations.map((operation) => operation.actionType), ["git-branch", "git-push", "git-pr-create"]);
    assert.equal(turns[0].gitOperations[0]?.branch, "coordinator/pr-tooling");
    assert.equal(turns[0].gitOperations[2]?.prUrl, "https://github.com/example/agent-harness/pull/42");
    assert.equal(turns[0].gitOperations[2]?.draft, true);
  } finally {
    process.env.PATH = originalPath;
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator reuses existing open PR for matching head and base", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  const remotePath = path.join(baseDir, "remote.git");
  const fakeBin = path.join(baseDir, "bin");
  const originalPath = process.env.PATH;
  await fs.mkdir(fakeBin, { recursive: true });
  await fs.writeFile(
    path.join(fakeBin, "gh"),
    [
      "#!/bin/sh",
      "if [ \"$1\" = \"--version\" ]; then echo 'gh version 2.0.0'; exit 0; fi",
      "if [ \"$1\" = \"pr\" ] && [ \"$2\" = \"list\" ]; then echo '[{\"number\":42,\"title\":\"Existing PR\",\"url\":\"https://github.com/example/agent-harness/pull/42\",\"isDraft\":true,\"headRefName\":\"coordinator/pr-tooling\",\"baseRefName\":\"main\"}]'; exit 0; fi",
      "if [ \"$1\" = \"pr\" ] && [ \"$2\" = \"create\" ]; then echo 'create should not be called' >&2; exit 1; fi",
      "echo unexpected gh args: \"$@\" >&2",
      "exit 1"
    ].join("\n"),
    "utf8"
  );
  await fs.chmod(path.join(fakeBin, "gh"), 0o755);
  process.env.PATH = `${fakeBin}${path.delimiter}${originalPath ?? ""}`;

  await execFileAsync("git", ["init", "--bare", remotePath]);
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n", "utf8");
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.name", "Test"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.email", "test@example.invalid"], { cwd: repoPath });
  await execFileAsync("git", ["remote", "add", "origin", remotePath], { cwd: repoPath });
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], { cwd: repoPath });
  await execFileAsync("git", ["branch", "coordinator/pr-tooling"], { cwd: repoPath });

  const service = await createHarnessService(baseDir, {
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
                  id: "tool_call_turns",
                  name: "conversation.turns",
                  kind: "read",
                  arguments: {},
                  reason: "Inspect prior coordinator git operations before creating another PR."
                },
                {
                  id: "tool_call_git_branches",
                  name: "workspace.gitBranches",
                  kind: "read",
                  arguments: {},
                  reason: "Inspect branch context."
                },
                {
                  id: "tool_call_git_remotes",
                  name: "workspace.gitRemotes",
                  kind: "read",
                  arguments: {},
                  reason: "Inspect remote context."
                }
              ]
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        assert.match(request.userPrompt, /conversation.turns/);
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Open PR idempotently.",
            rationale: "The operator asked for a PR and tooling should reuse an existing one for the same head/base.",
            actions: [
              {
                type: "git-pr-create",
                summary: "Create or reuse pull request.",
                rationale: "The typed PR action handles existing matching PRs.",
                remote: "origin",
                base: "main",
                head: "coordinator/pr-tooling",
                title: "Add coordinator PR tooling",
                body: "Created by coordinator typed git tooling.",
                draft: true
              },
              {
                type: "answer",
                summary: "Report PR.",
                rationale: "Tell the operator the PR URL.",
                content: "Found the existing draft PR."
              }
            ],
            risk: {
              requiresApproval: false,
              policyClasses: ["external-write-requires-approval"]
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Existing PR",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Open the PR for coordinator/pr-tooling.",
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "git-operation");
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.equal(turns[0].toolResults.find((result) => result.name === "conversation.turns")?.summary, "Loaded 0 turn(s) with 0 git operation(s).");
    assert.equal(turns[0].gitOperations.length, 1);
    assert.equal(turns[0].gitOperations[0].actionType, "git-pr-create");
    assert.equal(turns[0].gitOperations[0].prAlreadyExisted, true);
    assert.equal(turns[0].gitOperations[0].prUrl, "https://github.com/example/agent-harness/pull/42");
    assert.equal(turns[0].gitOperations[0].title, "Existing PR");
  } finally {
    process.env.PATH = originalPath;
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator records git plans without mutating the worktree", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  const remotePath = path.join(baseDir, "remote.git");
  await execFileAsync("git", ["init", "--bare", remotePath]);
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n", "utf8");
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.name", "Test"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.email", "test@example.invalid"], { cwd: repoPath });
  await execFileAsync("git", ["remote", "add", "origin", remotePath], { cwd: repoPath });
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], { cwd: repoPath });
  const branch = (await execFileAsync("git", ["branch", "--show-current"], { cwd: repoPath })).stdout.trim();
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n\nPlan preview only.\n", "utf8");

  const service = await createHarnessService(baseDir, {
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
                  id: "tool_call_git_plan",
                  name: "workspace.gitPlan",
                  kind: "read",
                  arguments: {
                    actions: [
                      {
                        type: "git-commit",
                        message: "Preview coordinator git plan",
                        includeAll: true,
                        paths: []
                      },
                      {
                        type: "git-push",
                        remote: "origin",
                        branch,
                        setUpstream: false
                      }
                    ]
                  },
                  reason: "Preview the requested git operation before mutating the repository."
                }
              ]
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        assert.match(request.userPrompt, /workspace.gitPlan/);
        assert.match(request.userPrompt, /planHash/);
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Record a durable git plan.",
            rationale: "The operator asked for a preview, so the coordinator should record a non-mutating plan.",
            actions: [
              {
                type: "git-plan",
                summary: "Record git commit and push plan.",
                rationale: "This keeps a durable preflight record without staging, committing, or pushing.",
                actions: [
                  {
                    type: "git-commit",
                    message: "Preview coordinator git plan",
                    includeAll: true,
                    paths: []
                  },
                  {
                    type: "git-push",
                    remote: "origin",
                    branch,
                    setUpstream: false
                  }
                ]
              },
              {
                type: "answer",
                summary: "Report plan.",
                rationale: "Tell the operator the preview is recorded.",
                content: "Prepared a git plan without mutating the repository."
              }
            ],
            risk: {
              requiresApproval: false,
              policyClasses: ["read-only"]
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Git plan",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Preview the commit and push plan for this repo, but do not commit yet.",
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "git-operation");
    assert.match((await execFileAsync("git", ["status", "--short"], { cwd: repoPath })).stdout, /README\.md/);
    const log = (await execFileAsync("git", ["log", "--oneline"], { cwd: repoPath })).stdout.trim().split("\n");
    assert.equal(log.length, 1);
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.deepEqual(turns[0].toolCalls.map((call) => call.name), [
      "workspace.gitPlan",
      "workspace.gitStatus",
      "workspace.gitDiff"
    ]);
    assert.deepEqual(turns[0].executedActionIds, ["git-plan:1", "answer:2"]);
    assert.equal(turns[0].gitOperations[0]?.actionType, "git-plan");
    assert.equal(turns[0].gitOperations[0]?.status, "completed");
    assert.equal(turns[0].gitOperations[0]?.plannedActions?.length, 2);
    assert.equal(turns[0].gitOperations[0]?.wouldCommitFiles?.includes("README.md"), true);
    assert.match(turns[0].gitOperations[0]?.planHash ?? "", /^[a-f0-9]{64}$/);
    assert.match(turns[0].gitOperations[0]?.diffHash ?? "", /^[a-f0-9]{64}$/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator blocks git mutations when plan preconditions drift", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n", "utf8");
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.name", "Test"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.email", "test@example.invalid"], { cwd: repoPath });
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], { cwd: repoPath });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n\nPrecondition drift.\n", "utf8");

  const service = await createHarnessService(baseDir, {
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
                  id: "tool_call_git_plan",
                  name: "workspace.gitPlan",
                  kind: "read",
                  arguments: {
                    actions: [
                      {
                        type: "git-commit",
                        message: "Commit with stale plan",
                        includeAll: true,
                        paths: []
                      }
                    ]
                  },
                  reason: "Inspect plan hashes before committing."
                }
              ]
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Attempt commit with stale precondition.",
            rationale: "This simulates a coordinator using an out-of-date plan hash.",
            actions: [
              {
                type: "git-commit",
                summary: "Commit dirty worktree.",
                rationale: "The operator asked to commit, but the precondition should block.",
                message: "Commit with stale plan",
                includeAll: true,
                paths: [],
                preconditionDiffHash: "0000000000000000000000000000000000000000000000000000000000000000"
              },
              {
                type: "answer",
                summary: "Report commit.",
                rationale: "This should not execute because validation blocks first.",
                content: "Committed the changes."
              }
            ],
            risk: {
              requiresApproval: false,
              policyClasses: ["write-to-workspace"]
            }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Git precondition",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Commit the current changes, but only if the inspected git plan still matches.",
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.notEqual(result.action.type, "queued-run");
    assert.match(result.conversation.events.at(-1)?.content ?? "", /Git precondition failed: diffHash changed/);
    assert.match((await execFileAsync("git", ["status", "--short"], { cwd: repoPath })).stdout, /README\.md/);
    const log = (await execFileAsync("git", ["log", "--oneline"], { cwd: repoPath })).stdout.trim().split("\n");
    assert.equal(log.length, 1);
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.equal(turns[0].status, "blocked");
    assert.equal(turns[0].gitOperations.length, 0);
    assert.match(turns[0].validationErrors.join("\n"), /Git precondition failed: diffHash changed/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator git plan hash ignores precondition metadata", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n", "utf8");
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.name", "Test"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.email", "test@example.invalid"], { cwd: repoPath });
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], { cwd: repoPath });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n\nPrecondition stable.\n", "utf8");

  try {
    const basePlan = await readCoordinatorGitPlan(repoPath, {
      actions: [
        {
          type: "git-commit",
          message: "Commit guarded work",
          includeAll: false,
          paths: ["README.md"]
        }
      ],
      maxBytes: 12000
    });
    const guardedPlan = await readCoordinatorGitPlan(repoPath, {
      actions: [
        {
          type: "git-commit",
          message: "Commit guarded work",
          includeAll: false,
          paths: ["README.md"],
          preconditionPlanHash: basePlan.planHash,
          preconditionStatusHash: basePlan.statusHash,
          preconditionDiffHash: basePlan.diffHash
        }
      ],
      maxBytes: 12000
    });

    assert.equal(guardedPlan.planHash, basePlan.planHash);
    assert.equal(guardedPlan.statusHash, basePlan.statusHash);
    assert.equal(guardedPlan.diffHash, basePlan.diffHash);
    assert.deepEqual(guardedPlan.wouldCommitFiles, ["README.md"]);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator backfills git tools for commit and push requests", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  const remotePath = path.join(baseDir, "remote.git");
  await execFileAsync("git", ["init", "--bare", remotePath]);
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n", "utf8");
  await execFileAsync("git", ["init"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.name", "Test"], { cwd: repoPath });
  await execFileAsync("git", ["config", "user.email", "test@example.invalid"], { cwd: repoPath });
  await execFileAsync("git", ["remote", "add", "origin", remotePath], { cwd: repoPath });
  await execFileAsync("git", ["add", "-A"], { cwd: repoPath });
  await execFileAsync("git", ["commit", "-m", "initial"], { cwd: repoPath });
  const branch = (await execFileAsync("git", ["branch", "--show-current"], { cwd: repoPath })).stdout.trim();
  await execFileAsync("git", ["push", "-u", "origin", branch], { cwd: repoPath });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Original\n\nRecovered git request.\n", "utf8");

  const service = await createHarnessService(baseDir, {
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
                  id: "tool_call_conversation",
                  name: "conversation.get",
                  kind: "read",
                  arguments: {},
                  reason: "Incorrectly inspect conversation first."
                },
                {
                  id: "tool_call_runs",
                  name: "runs.list",
                  kind: "read",
                  arguments: {},
                  reason: "Incorrectly inspect runs first."
                }
              ]
            })
          };
        }
        if (request.promptKind === "coordinator-action-plan") {
          assert.match(request.userPrompt, /workspace.gitStatus/);
          assert.match(request.userPrompt, /Recovered git request/);
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Malformed approval plan for git request.",
              rationale: "This simulates the coordinator confusing git work with run approval.",
              actions: [
                {
                  type: "answer",
                  summary: "Wrong answer.",
                  rationale: "This does not satisfy commit/push.",
                  content: "I need approval before I can continue."
                },
                {
                  type: "present-approval",
                  summary: "Malformed approval.",
                  rationale: "Missing approvalId and runId."
                }
              ],
              risk: {
                requiresApproval: true,
                policyClasses: ["external-write-requires-approval"]
              }
            })
          };
        }
        if (request.promptKind === "coordinator-action-plan-validation-repair") {
          assert.match(request.userPrompt, /Plan requires approval/);
          assert.match(request.userPrompt, /workspace.gitStatus/);
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Repair malformed approval plan into git actions.",
              rationale: "The operator asked for commit and push, and git workspace tools provide the required state.",
              actions: [
                {
                  type: "git-commit",
                  summary: "Commit current worktree.",
                  rationale: "The operator explicitly requested commit.",
                  message: "Update Aegis",
                  paths: [],
                  includeAll: true
                },
                {
                  type: "git-push",
                  summary: "Push current branch.",
                  rationale: "The operator explicitly requested push.",
                  remote: "origin",
                  branch,
                  setUpstream: false
                },
                {
                  type: "answer",
                  summary: "Report git completion.",
                  rationale: "Tell the operator the requested git operation completed.",
                  content: "Committed and pushed the current changes."
                }
              ],
              risk: {
                requiresApproval: false,
                policyClasses: ["write-to-workspace"]
              }
            })
          };
        }
        throw new Error(`Unexpected prompt kind: ${request.promptKind}`);
      }
    }
  });

  try {
    const conversation = service.createConversationSession({
      title: "Recover git request",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Please inspect the current agent-harness codebase, commit all changes, and push changes to the remote git repo",
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "git-operation");
    const localHead = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: repoPath })).stdout.trim();
    const remoteHead = (await execFileAsync("git", ["--git-dir", remotePath, "rev-parse", branch])).stdout.trim();
    assert.equal(remoteHead, localHead);
    assert.equal((await execFileAsync("git", ["status", "--short"], { cwd: repoPath })).stdout.trim(), "");
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.deepEqual(turns[0].toolCalls.map((call) => call.name), [
      "conversation.get",
      "runs.list",
      "workspace.gitStatus",
      "workspace.gitDiff"
    ]);
    assert.deepEqual(turns[0].executedActionIds, ["git-commit:1", "git-push:2", "answer:3"]);
    assert.deepEqual(turns[0].gitOperations.map((operation) => operation.actionType), ["git-commit", "git-push"]);
    assert.equal(turns[0].gitOperations[0]?.afterStatus?.clean, true);
    assert.equal(turns[0].gitOperations[1]?.pushedRef, `origin/${branch}`);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
