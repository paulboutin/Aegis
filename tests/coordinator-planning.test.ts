import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { HarnessDatabase } from "../src/db/database";
import { createHarnessService } from "../src/orchestrator";
import { coordinatorMessageResultSchema } from "../src/shared/contracts";
import { CoordinatorAction } from "../src/shared/types";
import { createTestBaseDir, waitFor } from "../test-helpers/coordinator-fixtures";

test("model-backed coordinator creates durable plans without entering a hard mode", async () => {
  const baseDir = await createTestBaseDir();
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
                  id: "tool_call_plans",
                  name: "conversation.plans",
                  kind: "read",
                  arguments: {},
                  reason: "Inspect existing durable plans before creating a new one."
                }
              ]
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        assert.match(request.userPrompt, /conversation.plans/);
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Create a durable plan.",
            rationale: "The user asked to document a plan before execution.",
            actions: [
              {
                type: "coordinator-plan-create",
                summary: "Document coordinator plan.",
                rationale: "Planning is a durable coordinator capability, not a locked mode.",
                title: "Coordinator planning capability",
                goal: "Add durable planning records that can later delegate agent work.",
                planSummary: "Create plan records and delegate selected steps through typed coordinator actions.",
                status: "accepted",
                steps: [
                  {
                    id: "step-1",
                    title: "Implement plan records",
                    objective: "Add durable coordinator plan storage and read tooling.",
                    status: "pending",
                    role: "implementer",
                    filesAllowed: ["src/orchestrator/service.ts", "src/shared/types.ts"],
                    instructions: "Build the durable coordinator planning capability as a bounded task-card change.",
                    definitionOfDone: ["Plan records are durable.", "Delegation can launch selected steps."],
                    verification: ["npm run build"],
                    expectedArtifacts: ["implementation-notes.md"],
                    dependencies: [],
                    notes: ["Keep this tool-backed instead of intent-gated."]
                  },
                  {
                    id: "step-2",
                    title: "Cover delegation",
                    objective: "Add tests proving selected plan steps can launch agent work.",
                    status: "pending",
                    role: "implementer",
                    expectedArtifacts: ["test-results.md"],
                    dependencies: ["step-1"],
                    notes: []
                  }
                ],
                assumptions: ["The coordinator decides when planning is useful."],
                risks: ["Plan state can drift unless later actions inspect current state."]
              },
              {
                type: "answer",
                summary: "Report plan creation.",
                rationale: "Tell the operator the plan was documented.",
                content: "I documented the plan and kept it available for later delegation."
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
      title: "Coordinator planning",
      origin: "dashboard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Make a durable plan for this before kicking off agents."
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "plan");
    const plans = service.listCoordinatorPlans(conversation.session.id);
    assert.equal(plans.length, 1);
    assert.equal(plans[0].status, "ready");
    assert.equal(plans[0].steps.length, 2);
    assert.equal(plans[0].steps[0].role, "implementer");
    assert.deepEqual(plans[0].steps[0].filesAllowed, ["src/orchestrator/service.ts", "src/shared/types.ts"]);
    assert.deepEqual(plans[0].steps[0].definitionOfDone, ["Plan records are durable.", "Delegation can launch selected steps."]);
    assert.deepEqual(plans[0].steps[0].verification, ["npm run build"]);
    assert.ok(plans[0].references.conversationArtifactPaths.includes(`conversations/${conversation.session.id}/plans/${plans[0].id}/plan.json`));
    assert.ok(plans[0].references.conversationArtifactPaths.includes(`conversations/${conversation.session.id}/plans/${plans[0].id}/plan.md`));
    const planJson = JSON.parse(await fs.readFile(path.join(baseDir, ".agent-harness", `conversations/${conversation.session.id}/plans/${plans[0].id}/plan.json`), "utf8")) as { id?: string };
    assert.equal(planJson.id, plans[0].id);
    const planMarkdown = await fs.readFile(path.join(baseDir, ".agent-harness", `conversations/${conversation.session.id}/plans/${plans[0].id}/plan.md`), "utf8");
    assert.match(planMarkdown, /## Task Cards/);
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.deepEqual(turns[0].toolCalls.map((call) => call.name), ["conversation.plans"]);
    assert.deepEqual(turns[0].executedActionIds, ["coordinator-plan-create:1", "answer:2"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator creates and accepts durable design documents", async () => {
  const baseDir = await createTestBaseDir();
  let designDocId = "";
  const promptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        promptKinds.push(request.promptKind);
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [
                {
                  id: "tool_call_design_docs",
                  name: "conversation.designDocs",
                  kind: "read",
                  arguments: {},
                  reason: "Inspect existing design documents before writing an ADR."
                }
              ]
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        if (!designDocId) {
          assert.match(request.userPrompt, /conversation\.designDocs/);
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Create ADR-depth design document.",
              rationale: "The user asked for architecture planning, not executable task cards.",
              actions: [
                {
                  type: "coordinator-design-doc-create",
                  summary: "Create design document.",
                  rationale: "Capture the architecture decision before implementation planning.",
                  title: "Coordinator Direct Work Routing ADR",
                  docSummary: "Prefer direct single-agent routing for narrow code changes while preserving durable planning for broader work.",
                  content: "## Context\n\nSmall code fixes should not require task-card planning.\n\n## Decision\n\nRoute narrow fixes directly and reserve durable plans for broad implementation work.",
                  status: "draft",
                  decisions: ["Use direct single-agent coding for narrow fixes."],
                  openQuestions: ["How should design docs be promoted into task cards?"]
                },
                {
                  type: "answer",
                  summary: "Report design document creation.",
                  rationale: "Tell the operator the design doc was written.",
                  content: "I wrote the ADR-depth design document and kept it durable for review."
                }
              ],
              risk: {
                requiresApproval: false,
                policyClasses: ["read-only"]
              }
            })
          };
        }
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Accept design document.",
            rationale: "The operator accepted the durable design document.",
            actions: [
              {
                type: "coordinator-design-doc-accept",
                summary: "Accept design document.",
                rationale: "Mark the reviewed design doc as accepted.",
                designDocId,
                note: "Accepted by operator."
              },
              {
                type: "answer",
                summary: "Report acceptance.",
                rationale: "Tell the operator the design doc is accepted.",
                content: "I marked the design document as accepted."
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
      title: "Design doc mode",
      origin: "dashboard"
    });
    const created = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Write an ADR-depth design document for direct work routing before we split tasks."
    });

    coordinatorMessageResultSchema.parse(created);
    assert.equal(created.action.type, "plan");
    assert.equal(service.listCoordinatorPlans(conversation.session.id).length, 0);
    let docs = service.listCoordinatorDesignDocs(conversation.session.id);
    assert.equal(docs.length, 1);
    designDocId = docs[0].id;
    assert.equal(docs[0].status, "draft");
    assert.match(docs[0].content, /## Decision/);
    assert.ok(docs[0].references.conversationArtifactPaths.includes(`conversations/${conversation.session.id}/design-docs/${designDocId}/design-doc.json`));
    assert.ok(docs[0].references.conversationArtifactPaths.includes(`conversations/${conversation.session.id}/design-docs/${designDocId}/design-doc.md`));
    const designMarkdown = await fs.readFile(path.join(baseDir, ".agent-harness", `conversations/${conversation.session.id}/design-docs/${designDocId}/design-doc.md`), "utf8");
    assert.match(designMarkdown, /## Design/);
    assert.ok(created.conversation.events.some((event) => Array.isArray(event.metadata.coordinatorDesignDocs)));

    const accepted = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Accept that design document."
    });
    coordinatorMessageResultSchema.parse(accepted);
    docs = service.listCoordinatorDesignDocs(conversation.session.id);
    assert.equal(docs[0].status, "accepted");
    assert.ok(docs[0].notes.some((note) => /Accepted by operator/.test(note)));
    assert.deepEqual(promptKinds, ["coordinator-tool-plan", "coordinator-action-plan", "coordinator-tool-plan", "coordinator-action-plan"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator derives execution graphs and runs the next ready node", async () => {
  const baseDir = await createTestBaseDir();
  let designDocId = "";
  let graphId = "";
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
                  id: "tool_call_graphs",
                  name: "conversation.executionGraphs",
                  kind: "read",
                  arguments: {},
                  reason: "Inspect execution graphs before creating or running checklist nodes."
                }
              ]
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        if (!designDocId) {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Create accepted design doc.",
              rationale: "The graph should derive from accepted design context.",
              actions: [
                {
                  type: "coordinator-design-doc-create",
                  summary: "Create accepted design doc.",
                  rationale: "Seed accepted design context for graph derivation.",
                  title: "Checklist Runner ADR",
                  docSummary: "Define a queued checklist runner for coordinator work.",
                  content: "## Decision\n\nUse dependency-ordered graph nodes.",
                  status: "accepted",
                  decisions: ["Use ready-node execution."],
                  openQuestions: []
                }
              ],
              risk: { requiresApproval: false, policyClasses: ["read-only"] }
            })
          };
        }
        if (!graphId) {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Create execution graph.",
              rationale: "Derive an ordered checklist from the accepted design doc.",
              actions: [
                {
                  type: "coordinator-execution-graph-create",
                  summary: "Create execution graph.",
                  rationale: "Represent implementation as dependency-ordered nodes.",
                  designDocId,
                  title: "Checklist Runner Implementation",
                  graphSummary: "Implement the checklist runner in two ordered nodes.",
                  status: "ready",
                  nodes: [
                    {
                      id: "node-1",
                      title: "Add graph records",
                      objective: "Add durable execution graph records and API exposure.",
                      status: "pending",
                      nodeType: "direct-coding",
                      dependencies: [],
                      filesAllowed: ["src/orchestrator/service.ts", "src/db/database.ts"],
                      verification: ["npm run build"],
                      expectedArtifacts: ["work/result.md"],
                      risk: "repo-write",
                      notes: []
                    },
                    {
                      id: "node-2",
                      title: "Render graph checklist",
                      objective: "Render graph nodes in the conversation UI.",
                      status: "pending",
                      nodeType: "direct-coding",
                      dependencies: ["node-1"],
                      filesAllowed: ["src/api/shell-js-fragments/dashboard/chat-rendering.ts"],
                      verification: ["node --import tsx --test tests/dashboard-assets.test.ts"],
                      expectedArtifacts: ["work/result.md"],
                      risk: "repo-write",
                      notes: []
                    }
                  ]
                }
              ],
              risk: { requiresApproval: false, policyClasses: ["read-only"] }
            })
          };
        }
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Run next graph node.",
            rationale: "The first graph node has no dependencies and is ready.",
            actions: [
              {
                type: "coordinator-execution-graph-run-next",
                summary: "Run next graph node.",
                rationale: "Queue the first ready checklist node.",
                graphId,
                repoPath: path.join(baseDir, "repo"),
                requestExternalWrite: true
              }
            ],
            risk: { requiresApproval: false, policyClasses: ["repo-write"] }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({ title: "Execution graph", origin: "dashboard" });
    await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Accept the design doc for a checklist runner.",
      repoPath: path.join(baseDir, "repo")
    });
    designDocId = service.listCoordinatorDesignDocs(conversation.session.id)[0]?.id ?? "";
    assert.ok(designDocId);

    const graphResult = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Derive an execution graph from the accepted design doc.",
      repoPath: path.join(baseDir, "repo")
    });
    coordinatorMessageResultSchema.parse(graphResult);
    let graphs = service.listCoordinatorExecutionGraphs(conversation.session.id);
    assert.equal(graphs.length, 1);
    graphId = graphs[0].id;
    assert.equal(graphs[0].nodes.length, 2);
    assert.deepEqual(graphs[0].nodes.map((node) => node.status), ["pending", "pending"]);
    assert.ok(graphs[0].references.conversationArtifactPaths.includes(`conversations/${conversation.session.id}/execution-graphs/${graphId}/graph.json`));

    const runResult = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Run the next ready graph node.",
      repoPath: path.join(baseDir, "repo")
    });
    coordinatorMessageResultSchema.parse(runResult);
    assert.equal(runResult.action.type, "queued-run");
    assert.equal(runResult.run?.workflowTemplateId, "coding-implementation");
    graphs = service.listCoordinatorExecutionGraphs(conversation.session.id);
    assert.equal(graphs[0].status, "running");
    assert.equal(graphs[0].nodes[0].status, "running");
    assert.equal(graphs[0].nodes[0].runId, runResult.run?.id);
    assert.equal(graphs[0].nodes[1].status, "pending");
    assert.ok(runResult.conversation.events.some((event) => Array.isArray(event.metadata.coordinatorExecutionGraphs)));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator selects adaptive runtimes for execution graph node types", async () => {
  const baseDir = await createTestBaseDir();
  let designDocId = "";
  let graphId = "";
  const repoPath = path.join(baseDir, "repo");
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
                  id: "tool_call_graphs",
                  name: "conversation.executionGraphs",
                  kind: "read",
                  arguments: {},
                  reason: "Inspect graph state before selecting the next adaptive runtime."
                }
              ]
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        if (!designDocId) {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Create accepted adaptive runtime design doc.",
              rationale: "Graph runtime selection should derive from accepted planning context.",
              actions: [
                {
                  type: "coordinator-design-doc-create",
                  summary: "Create accepted adaptive runtime design doc.",
                  rationale: "Seed accepted design context for adaptive execution tests.",
                  title: "Adaptive Runtime ADR",
                  docSummary: "Select the lightest sufficient runtime per execution graph node.",
                  content: "## Decision\n\nNode type selects the default workflow template.",
                  status: "accepted",
                  decisions: ["Direct nodes stay single-agent."],
                  openQuestions: []
                }
              ],
              risk: { requiresApproval: false, policyClasses: ["read-only"] }
            })
          };
        }
        if (!graphId) {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Create adaptive execution graph.",
              rationale: "Exercise each supported execution graph node type.",
              actions: [
                {
                  type: "coordinator-execution-graph-create",
                  summary: "Create adaptive execution graph.",
                  rationale: "Represent mixed-size work as typed graph nodes.",
                  designDocId,
                  title: "Adaptive Runtime Implementation",
                  graphSummary: "Queue each node with the lightest matching runtime.",
                  status: "ready",
                  nodes: [
                    {
                      id: "analysis",
                      title: "Inspect current runtime",
                      objective: "Inspect the runtime selection surface without editing files.",
                      status: "pending",
                      nodeType: "direct-analysis",
                      dependencies: [],
                      filesAllowed: [],
                      verification: ["Confirm findings are written."],
                      expectedArtifacts: ["analysis/runtime.md"],
                      risk: "read-only",
                      notes: []
                    },
                    {
                      id: "small-code",
                      title: "Patch focused runtime helper",
                      objective: "Make a focused implementation change in the runtime helper.",
                      status: "pending",
                      nodeType: "direct-coding",
                      dependencies: [],
                      filesAllowed: ["src/orchestrator/service.ts"],
                      verification: ["npm run build"],
                      expectedArtifacts: ["work/result.md"],
                      risk: "repo-write",
                      notes: []
                    },
                    {
                      id: "planned",
                      title: "Implement broad package",
                      objective: "Implement a broad package that needs a plan before patching.",
                      status: "pending",
                      nodeType: "planned-coding",
                      dependencies: [],
                      filesAllowed: ["src/orchestrator/service.ts", "tests/coordinator-planning.test.ts"],
                      verification: ["npm test"],
                      expectedArtifacts: ["work/implementation.md"],
                      risk: "repo-write",
                      notes: []
                    },
                    {
                      id: "reviewed",
                      title: "Implement risky package",
                      objective: "Implement a risky package that needs review evidence.",
                      status: "pending",
                      nodeType: "reviewed-coding",
                      dependencies: [],
                      filesAllowed: ["src/orchestrator/service.ts", "src/db/database.ts"],
                      verification: ["npm test"],
                      expectedArtifacts: ["reviews/review.md"],
                      risk: "repo-write",
                      notes: []
                    },
                    {
                      id: "recover",
                      title: "Diagnose failed package",
                      objective: "Diagnose a blocked package and recommend the next repair action.",
                      status: "pending",
                      nodeType: "recovery",
                      dependencies: [],
                      filesAllowed: [],
                      verification: ["Confirm recovery recommendation is grounded in evidence."],
                      expectedArtifacts: ["analysis/recovery.md"],
                      risk: "read-only",
                      notes: []
                    },
                    {
                      id: "manual",
                      title: "Choose rollout direction",
                      objective: "Wait for the operator to choose the rollout direction.",
                      status: "pending",
                      nodeType: "manual",
                      dependencies: [],
                      filesAllowed: [],
                      verification: [],
                      expectedArtifacts: [],
                      risk: "manual",
                      notes: []
                    }
                  ]
                }
              ],
              risk: { requiresApproval: false, policyClasses: ["read-only"] }
            })
          };
        }
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Run next adaptive graph node.",
            rationale: "Queue the next pending graph node with its node-type runtime.",
            actions: [
              {
                type: "coordinator-execution-graph-run-next",
                summary: "Run next adaptive graph node.",
                rationale: "Use the execution graph runner to select the runtime.",
                graphId,
                repoPath
              }
            ],
            risk: { requiresApproval: false, policyClasses: ["repo-write"] }
          })
        };
      }
    }
  });

  try {
    const conversation = service.createConversationSession({ title: "Adaptive runtime", origin: "dashboard" });
    await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Accept the adaptive runtime design doc.",
      repoPath
    });
    designDocId = service.listCoordinatorDesignDocs(conversation.session.id)[0]?.id ?? "";
    assert.ok(designDocId);

    await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Create the adaptive execution graph.",
      repoPath
    });
    graphId = service.listCoordinatorExecutionGraphs(conversation.session.id)[0]?.id ?? "";
    assert.ok(graphId);

    const analysis = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Run the next adaptive graph node.",
      repoPath
    });
    assert.equal(analysis.action.type, "queued-run");
    assert.equal(analysis.run?.workflowTemplateId, "single-agent-analysis");
    assert.equal(analysis.run?.requestExternalWrite, false);

    const smallCode = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Run the next adaptive graph node.",
      repoPath
    });
    assert.equal(smallCode.action.type, "queued-run");
    assert.equal(smallCode.run?.workflowTemplateId, "coding-implementation");
    assert.equal(smallCode.run?.requestExternalWrite, true);

    const planned = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Run the next adaptive graph node.",
      repoPath
    });
    assert.equal(planned.action.type, "queued-run");
    assert.equal(planned.run?.workflowTemplateId, "coding-implementation");
    assert.equal(planned.run?.requestExternalWrite, true);

    const reviewed = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Run the next adaptive graph node.",
      repoPath
    });
    assert.equal(reviewed.action.type, "queued-run");
    assert.equal(reviewed.run?.workflowTemplateId, "coding-implementation");
    assert.equal(reviewed.run?.requestExternalWrite, true);

    const recovery = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Run the next adaptive graph node.",
      repoPath
    });
    assert.equal(recovery.action.type, "queued-run");
    assert.equal(recovery.run?.workflowTemplateId, "single-agent-analysis");
    assert.equal(recovery.run?.requestExternalWrite, false);

    const manual = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Run the next adaptive graph node.",
      repoPath
    });
    assert.equal(manual.action.type, "status-report");

    const graph = service.listCoordinatorExecutionGraphs(conversation.session.id)[0];
    assert.deepEqual(
      graph.nodes.map((node) => [node.id, node.status, node.runId ? "run" : "no-run"]),
      [
        ["analysis", "running", "run"],
        ["small-code", "running", "run"],
        ["planned", "running", "run"],
        ["reviewed", "running", "run"],
        ["recover", "running", "run"],
        ["manual", "blocked", "no-run"]
      ]
    );
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator partial plan updates preserve untouched steps", async () => {
  const baseDir = await createTestBaseDir();
  let planId: string | undefined;
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: planId
                ? [
                    {
                      id: "tool_call_plans",
                      name: "conversation.plans",
                      kind: "read",
                      arguments: {},
                      reason: "Inspect the durable plan before updating one selected task card."
                    }
                  ]
                : []
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        if (!planId) {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Create a two-step durable plan.",
              rationale: "The first turn stores the accepted task cards.",
              actions: [
                {
                  type: "coordinator-plan-create",
                  summary: "Create plan.",
                  rationale: "The coordinator needs durable task cards.",
                  title: "Partial update plan",
                  goal: "Prove partial updates do not replace the whole plan.",
                  planSummary: "Two steps should survive later single-step updates.",
                  status: "ready",
                  steps: [
                    {
                      id: "step-one",
                      title: "First step",
                      objective: "Complete the first step.",
                      status: "pending",
                      filesAllowed: ["README.md"],
                      instructions: "Update README.",
                      definitionOfDone: ["README update is proposed."],
                      verification: ["npm run build"],
                      expectedArtifacts: ["work/proposed-edits.json"],
                      dependencies: [],
                      notes: []
                    },
                    {
                      id: "step-two",
                      title: "Second step",
                      objective: "Complete the second step.",
                      status: "pending",
                      filesAllowed: ["docs/**"],
                      instructions: "Update docs.",
                      definitionOfDone: ["Docs update is proposed."],
                      verification: ["npm run build"],
                      expectedArtifacts: ["work/proposed-edits.json"],
                      dependencies: ["step-one"],
                      notes: []
                    }
                  ],
                  assumptions: [],
                  risks: []
                }
              ],
              risk: {
                requiresApproval: false,
                policyClasses: ["read-only"]
              }
            })
          };
        }
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Update one plan step.",
            rationale: "Only step-one changed status.",
            actions: [
              {
                type: "coordinator-plan-update",
                summary: "Mark one step passed.",
                rationale: "The first step completed.",
                planId,
                status: "executing",
                steps: [
                  {
                    id: "step-one",
                    title: "First step",
                    objective: "Complete the first step.",
                    status: "passed",
                    filesAllowed: ["README.md"],
                    instructions: "Update README.",
                    definitionOfDone: ["README update is proposed."],
                    verification: ["npm run build"],
                    expectedArtifacts: ["work/proposed-edits.json"],
                    dependencies: [],
                    notes: ["Verified."]
                  }
                ]
              }
            ],
            references: {
              planIds: [planId]
            },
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
      title: "Partial plan update",
      origin: "dashboard"
    });
    await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Create a durable two-step plan."
    });
    planId = service.listCoordinatorPlans(conversation.session.id)[0]?.id;
    assert.ok(planId);

    await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Mark the first step complete and keep the rest of the plan intact."
    });

    const plan = service.listCoordinatorPlans(conversation.session.id)[0];
    assert.equal(plan.steps.length, 2);
    assert.deepEqual(plan.steps.map((step) => step.id), ["step-one", "step-two"]);
    assert.deepEqual(plan.steps.map((step) => step.status), ["passed", "pending"]);
    assert.deepEqual(plan.steps[1].dependencies, ["step-one"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator normalizes loose planner task cards from repair output", async () => {
  const baseDir = await createTestBaseDir();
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
            text: "{"
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan-repair");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Create the implementation plan.",
            rationale: "The operator asked to audit a demo and then plan the app build.",
            actions: [
              {
                type: "answer",
                summary: "Confirm audit and planning.",
                rationale: "The operator should know the plan will be captured.",
                content: "I will inspect the demo and capture a durable plan before implementation."
              },
              {
                type: "coordinator-plan-create",
                summary: "Create a durable app plan.",
                rationale: "The coordinator should preserve planning decisions as task cards.",
                title: "Phigure mobile app plan",
                goal: "Audit Sample_App and plan a native iOS and Android monorepo.",
                planSummary: "Audit first, then interview the user before implementation.",
                status: "accepted",
                steps: [
                  {
                    id: "audit-demo",
                    title: "Audit demo feature set",
                    instructions: "Inspect ~/projects/Sample_App for feature set and Google AI model/API usage.",
                    definitionOfDone: "Feature and API inventory is captured with source references.",
                    verification: "node -e process.exit(0)"
                  },
                  {
                    title: "Interview for product choices",
                    summary: "Ask one planning question at a time based on the audit results.",
                    definitionOfDone: "The user has accepted the implementation direction.",
                    verification: "Manual interview completed."
                  }
                ],
                assumptions: [],
                risks: []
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
      title: "Phigure planning",
      origin: "dashboard",
      projectPath: "/Users/paulboutin/projects/Phigure",
      projectName: "Phigure"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Audit Sample_App, then interview me to create the mobile app plan."
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "plan");
    const plans = service.listCoordinatorPlans(conversation.session.id);
    assert.equal(plans.length, 1);
    assert.equal(plans[0].steps.length, 2);
    assert.equal(plans[0].steps[0].objective, "Inspect ~/projects/Sample_App for feature set and Google AI model/API usage.");
    assert.deepEqual(plans[0].steps[0].definitionOfDone, ["Feature and API inventory is captured with source references."]);
    assert.deepEqual(plans[0].steps[0].verification, ["node -e process.exit(0)"]);
    assert.equal(plans[0].steps[1].objective, "Ask one planning question at a time based on the audit results.");
    assert.deepEqual(plans[0].steps[1].definitionOfDone, ["The user has accepted the implementation direction."]);
    assert.deepEqual(plans[0].steps[1].verification, ["Manual interview completed."]);
    assert.equal(service.listCoordinatorTurnTranscripts(conversation.session.id)[0].status, "completed");
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator promotes planning interview tool output into UI metadata", async () => {
  const baseDir = await createTestBaseDir();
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
                  id: "tool_call_interview",
                  name: "planning.interview",
                  kind: "action",
                  arguments: {
                    title: "Plan Phigure AI Mobile App",
                    intro: "Choose the planning direction before implementation starts.",
                    questions: [
                      {
                        id: "architecture",
                        header: "Architecture",
                        question: "What app architecture should we use?",
                        options: [
                          { label: "React Native", description: "Use a shared TypeScript app for iOS and Android.", recommended: true },
                          { label: "Native Apps", description: "Build separate Swift and Kotlin apps." }
                        ],
                        allowWriteIn: true
                      }
                    ]
                  },
                  reason: "The operator asked to interview and plan before implementation."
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
            summary: "Interview before implementation.",
            rationale: "The operator asked to interview first.",
            actions: [
              {
                type: "answer",
                summary: "Ask questions as prose.",
                rationale: "The model incorrectly wrapped tool-backed questions in an answer action.",
                content: "1. Architecture: What app architecture should we use?\n- React Native\n- Native Apps"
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
      title: "Phigure planning",
      origin: "dashboard",
      projectPath: path.join(baseDir, "Phigure")
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Interview me and create a plan before starting implementation.",
      createRun: false
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "clarification");
    const coordinatorEvent = result.conversation.events.find((event) => event.source === "coordinator");
    assert.ok(coordinatorEvent);
    assert.equal(coordinatorEvent.content.includes("1. Architecture:"), false);
    const interview = coordinatorEvent.metadata.planningInterview as { title?: string; questions?: Array<{ id?: string; options?: unknown[] }> };
    assert.equal(interview.title, "Plan Phigure AI Mobile App");
    assert.equal(interview.questions?.[0]?.id, "architecture");
    assert.equal(interview.questions?.[0]?.options?.length, 2);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator accepts planning interview tool references after a selected answer", async () => {
  const baseDir = await createTestBaseDir();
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
                  id: "tool_call_next_question",
                  name: "planning.interview",
                  kind: "action",
                  arguments: {
                    title: "Phigure Fresh Planning Interview",
                    intro: "Target set: iOS first.",
                    question: {
                      id: "first_ios_slice",
                      header: "First Slice",
                      question: "What should the first usable iOS implementation prove?",
                      options: [
                        {
                          label: "Core creation flow",
                          description: "Build the main workflow end to end first.",
                          recommended: true
                        },
                        {
                          label: "Contracts first",
                          description: "Define shared models, API contracts, and fixtures first."
                        }
                      ],
                      allowWriteIn: true
                    }
                  },
                  reason: "The user answered the first planning question, so ask one next question."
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
            summary: "Continue one-question planning.",
            rationale: "The user selected iOS first, so ask the next planning question.",
            actions: [
              {
                type: "answer",
                summary: "Ask next planning question as prose.",
                rationale: "The tool call carries the UI interview card.",
                content: "Recorded: iOS first.\n\nNext question: What should the first iOS implementation milestone deliver?\n\nRecommended option: Core creation flow.\n\nOther options: Contracts first."
              }
            ],
            references: {
              capabilityIds: ["planning.interview"]
            },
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
      title: "Phigure planning follow-up",
      origin: "dashboard",
      projectPath: path.join(baseDir, "Phigure"),
      projectKind: "standard"
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Planning answer - Target: iOS first.",
      createRun: false
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "clarification");
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id)[0];
    assert.equal(turn.status, "completed");
    assert.deepEqual(turn.validationErrors, []);
    const event = result.conversation.events.find((candidate) => candidate.source === "coordinator");
    const interview = event?.metadata.planningInterview as { title?: string; questions?: Array<{ id?: string; question?: string }> } | undefined;
    assert.equal(interview?.title, "Phigure Fresh Planning Interview");
    assert.equal(interview?.questions?.[0]?.id, "first_ios_slice");
    assert.match(interview?.questions?.[0]?.question ?? "", /first usable iOS implementation/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator delegates selected durable plan steps", async () => {
  const baseDir = await createTestBaseDir();
  let planId: string | undefined;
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
                  id: "tool_call_plans",
                  name: "conversation.plans",
                  kind: "read",
                  arguments: {},
                  reason: "Inspect durable plans before deciding whether to create or delegate."
                }
              ]
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        if (!planId) {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Create plan to delegate later.",
              rationale: "The first turn documents the requested plan.",
              actions: [
                {
                  type: "coordinator-plan-create",
                  summary: "Create plan.",
                  rationale: "The operator asked to keep work in a durable plan.",
                  title: "Delegable coordinator plan",
                  goal: "Delegate implementation and verification steps to agents.",
                  planSummary: "Two implementation steps are ready for delegation.",
                  status: "ready",
                  steps: [
                    {
                      id: "impl",
                      title: "Implement capability",
                      objective: "Implement the durable coordinator planning capability.",
                      status: "pending",
                      role: "implementer",
                      filesAllowed: ["src/orchestrator/service.ts"],
                      instructions: "Implement only the coordinator planning runtime changes.",
                      definitionOfDone: ["Runtime can create and delegate plan task cards."],
                      verification: ["npm run build"],
                      expectedArtifacts: ["work/implementation.md"],
                      dependencies: [],
                      notes: []
                    },
                    {
                      id: "verify",
                      title: "Verify capability",
                      objective: "Verify the durable coordinator planning capability.",
                      status: "pending",
                      role: "implementer",
                      filesAllowed: ["tests/coordinator-planning.test.ts"],
                      instructions: "Verify the coordinator planning task-card runtime.",
                      definitionOfDone: ["Tests cover selected step delegation."],
                      verification: ["node --import tsx --test tests/coordinator-planning.test.ts"],
                      expectedArtifacts: ["work/verification.md"],
                      dependencies: ["impl"],
                      notes: []
                    }
                  ],
                  assumptions: [],
                  risks: []
                },
                {
                  type: "answer",
                  summary: "Report plan.",
                  rationale: "Tell the operator the plan exists.",
                  content: "Plan created."
                }
              ],
              risk: {
                requiresApproval: false,
                policyClasses: ["read-only"]
              }
            })
          };
        }
        assert.match(request.userPrompt, new RegExp(planId));
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Delegate selected plan steps.",
            rationale: "The user asked to kick off agents for the documented plan.",
            actions: [
              {
                type: "coordinator-plan-delegate",
                summary: "Delegate plan steps.",
                rationale: "Selected plan steps should become a coordinator delegation run.",
                planId,
                stepIds: ["impl", "verify"]
              },
              {
                type: "answer",
                summary: "Report delegation.",
                rationale: "Tell the operator the plan steps were delegated.",
                content: "I kicked off agents for the plan."
              }
            ],
            references: {
              planIds: [planId]
            },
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
      title: "Plan delegation",
      origin: "dashboard"
    });
    await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Document the plan first."
    });
    planId = service.listCoordinatorPlans(conversation.session.id)[0]?.id;
    assert.ok(planId);

    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Kick off agents for the documented plan.",
      permissionOverride: "auto"
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.ok(result.run);
    assert.equal(result.run.requestExternalWrite, true);
    const policy = JSON.parse((await service.readArtifact(result.run.id, "policy/trusted-repo-write.json")).content) as {
      autoApplyRepoWrite?: boolean;
      metadata?: {
        permissionOverride?: string;
        trustedRepoWrite?: {
          autoApplyRepoWrite?: boolean;
          senderTrusted?: boolean;
          projectTrusted?: boolean;
          maxFiles?: number;
        };
      };
    };
    assert.equal(policy.autoApplyRepoWrite, true);
    assert.equal(policy.metadata?.permissionOverride, "auto");
    assert.equal(policy.metadata?.trustedRepoWrite?.autoApplyRepoWrite, true);
    assert.equal(policy.metadata?.trustedRepoWrite?.senderTrusted, true);
    assert.equal(policy.metadata?.trustedRepoWrite?.projectTrusted, true);
    assert.ok((policy.metadata?.trustedRepoWrite?.maxFiles ?? 0) >= 50);
    const updatedPlan = service.listCoordinatorPlans(conversation.session.id)[0];
    assert.equal(updatedPlan.status, "executing");
    assert.deepEqual(updatedPlan.runIds, [result.run.id]);
    assert.deepEqual(updatedPlan.steps.map((step) => step.status), ["in_progress", "in_progress"]);
    assert.deepEqual(updatedPlan.steps.map((step) => step.runId), [result.run.id, result.run.id]);
    assert.ok(updatedPlan.references.conversationArtifactPaths.includes(`conversations/${conversation.session.id}/plans/${updatedPlan.id}/plan.json`));
    const delegationPlan = result.delegationPlan;
    assert.ok(delegationPlan);
    assert.equal(delegationPlan.tasks.length, 2);
    assert.deepEqual(delegationPlan.tasks.map((task) => task.id), ["impl", "verify"]);
    assert.deepEqual(delegationPlan.tasks.map((task) => task.status), ["pending", "pending"]);
    assert.deepEqual(delegationPlan.tasks[0].filesAllowed, ["src/orchestrator/service.ts"]);
    assert.deepEqual(delegationPlan.tasks[0].definitionOfDone, ["Runtime can create and delegate plan task cards."]);
    assert.deepEqual(delegationPlan.tasks[0].verification, ["npm run build"]);
    assert.match(delegationPlan.tasks[0].objective, /Accepted plan artifacts:/);
    assert.match(delegationPlan.tasks[0].instructions, /Use the accepted plan artifact/);
    const turns = service.listCoordinatorTurnTranscripts(conversation.session.id);
    assert.equal(turns[1].toolResults.find((toolResult) => toolResult.name === "conversation.plans")?.summary, "Loaded 1 plan(s), 0 executing.");
    assert.deepEqual(turns[1].executedActionIds, ["coordinator-plan-delegate:1", "answer:2"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator delegates explicit read-only plan steps to analysis without repo write", async () => {
  const baseDir = await createTestBaseDir();
  let planId: string | undefined;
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
                  id: "tool_call_plans",
                  name: "conversation.plans",
                  kind: "read",
                  arguments: {},
                  reason: "Inspect durable plans before delegation."
                }
              ]
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        if (!planId) {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Create read-only audit plan.",
              rationale: "The first turn documents the audit step.",
              actions: [
                {
                  type: "coordinator-plan-create",
                  summary: "Create audit plan.",
                  rationale: "The audit should be delegated later without edits.",
                  title: "Reference app audit",
                  goal: "Inspect the reference app before implementation.",
                  planSummary: "One read-only audit step is ready.",
                  status: "ready",
                  steps: [
                    {
                      id: "audit-reference",
                      title: "Audit reference app",
                      objective: "Inspect launch, onboarding, Firebase, and Google AI patterns. Do not modify files.",
                      status: "pending",
                      filesAllowed: ["/Users/paulboutin/projects/Sample_App/**", "README.md", "apps/ios/README.md"],
                      instructions: "Read the reference project and summarize reusable implementation patterns. Do not modify files.",
                      definitionOfDone: ["No files are modified.", "Audit findings are summarized for the implementation plan."],
                      verification: ["Confirm this is a read-only inspection."],
                      expectedArtifacts: ["work/audit.md"],
                      dependencies: [],
                      notes: []
                    }
                  ],
                  assumptions: [],
                  risks: []
                }
              ],
              references: {},
              risk: {
                requiresApproval: false,
                policyClasses: ["read-only"]
              }
            })
          };
        }
        assert.match(request.userPrompt, new RegExp(planId));
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Delegate the read-only plan step.",
            rationale: "The user asked to start the documented audit.",
            actions: [
              {
                type: "coordinator-plan-delegate",
                summary: "Delegate audit.",
                rationale: "The selected audit step should stay read-only.",
                planId,
                stepIds: ["audit-reference"]
              }
            ],
            references: {
              planIds: [planId]
            },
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
      title: "Read-only plan delegation",
      origin: "dashboard"
    });
    await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Document the reference audit plan first."
    });
    planId = service.listCoordinatorPlans(conversation.session.id)[0]?.id;
    assert.ok(planId);

    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Kick off the documented audit step.",
      repoPath: path.join(baseDir, "repo")
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "single-agent-analysis");
    assert.equal(result.run?.requestExternalWrite, false);
    assert.equal(result.delegationPlan?.tasks.length, 1);
    assert.equal(result.delegationPlan?.tasks[0].role, "analysis-agent");
    assert.match(result.delegationPlan?.tasks[0].objective ?? "", /Do not modify files/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator delegates writable implementer plan steps to coding workflow", async () => {
  const baseDir = await createTestBaseDir();
  let planId: string | undefined;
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
                  id: "tool_call_plans",
                  name: "conversation.plans",
                  kind: "read",
                  arguments: {},
                  reason: "Inspect durable plans before delegation."
                }
              ]
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        if (!planId) {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Create README update plan.",
              rationale: "The first turn documents a writable implementation step.",
              actions: [
                {
                  type: "coordinator-plan-create",
                  summary: "Create documentation update task.",
                  rationale: "The README update should later be applied by a coding workflow.",
                  title: "Triage docs update",
                  goal: "Update README documentation for the triage report API.",
                  planSummary: "One writable README update step is ready.",
                  status: "ready",
                  steps: [
                    {
                      id: "document-triage-report-api",
                      title: "Document triage report API",
                      objective: "Update README to document scoreTicket metadata and triageTickets(tickets, options).",
                      status: "pending",
                      role: "implementer",
                      filesAllowed: ["README.md"],
                      instructions: "Edit README with the new API contract and example output.",
                      definitionOfDone: ["README explains old and new APIs.", "README shows grouped report output."],
                      verification: ["npm run verify"],
                      expectedArtifacts: ["Updated README.md", "Line-delta summary for README.md"],
                      dependencies: [],
                      notes: []
                    }
                  ],
                  assumptions: [],
                  risks: []
                }
              ],
              references: {},
              risk: {
                requiresApproval: false,
                policyClasses: ["write-to-workspace"]
              }
            })
          };
        }
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Delegate README update.",
            rationale: "The user asked to start the writable documentation step.",
            actions: [
              {
                type: "coordinator-plan-delegate",
                summary: "Delegate README update.",
                rationale: "The selected step edits README.",
                planId,
                stepIds: ["document-triage-report-api"]
              }
            ],
            references: {
              planIds: [planId]
            },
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
    const repoPath = path.join(baseDir, "repo");
    await fs.mkdir(repoPath, { recursive: true });
    await fs.writeFile(path.join(repoPath, "README.md"), "# Fixture\n", "utf8");
    const conversation = service.createConversationSession({
      title: "Writable plan delegation",
      origin: "dashboard"
    });
    await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Create the README update plan."
    });
    planId = service.listCoordinatorPlans(conversation.session.id)[0]?.id;
    assert.ok(planId);

    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Kick off the documented README update.",
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "coding-implementation");
    assert.equal(result.run?.requestExternalWrite, true);
    assert.equal(result.delegationPlan?.tasks.length, 1);
    assert.equal(result.delegationPlan?.tasks[0].role, "implementer");
    assert.match(result.delegationPlan?.tasks[0].objective ?? "", /Update README/);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator repairs same-turn plan create and delegate aliases", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "Phigure");
  await fs.mkdir(repoPath, { recursive: true });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Phigure\n\nPlanning scaffold.\n", "utf8");
  const promptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        promptKinds.push(request.promptKind);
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
                  input: { repoPath },
                  reason: "Inspect the project before creating task cards."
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
              summary: "Create and delegate Phigure onboarding plan.",
              rationale: "This intentionally mirrors a model plan that used a title slug before the durable plan existed.",
              actions: [
                {
                  type: "coordinator-plan-create",
                  summary: "Create plan.",
                  rationale: "The user finished the planning choices.",
                  title: "Phigure iOS-First Onboarding MVP Feature Pass",
                  goal: "Implement an iOS-first onboarding MVP slice.",
                  planSummary: "Bootstrap the first onboarding task cards.",
                  status: "ready",
                  steps: [],
                  assumptions: [],
                  risks: []
                },
                {
                  type: "coordinator-plan-delegate",
                  summary: "Delegate plan.",
                  rationale: "The feature pass should now be queued.",
                  planId: "phigure-ios-onboarding-mvp-feature-pass",
                  stepIds: ["task-ios-bootstrap"]
                }
              ],
              references: {
                capabilityIds: ["workspace.inspectProject"],
                artifactPaths: [path.join(repoPath, "README.md")],
                planIds: ["phigure-ios-onboarding-mvp-feature-pass"]
              },
              risk: {
                requiresApproval: false,
                policyClasses: ["write-to-workspace"]
              }
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan-validation-repair");
        assert.match(request.userPrompt, /plan not found|unknown stepIds|task-card|requires.*steps/i);
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Repair create-then-delegate plan.",
            rationale: "Create the durable task card before delegating its title-slug alias.",
            actions: [
              {
                type: "coordinator-plan-create",
                summary: "Create plan.",
                rationale: "The completed planning choices are now concrete task cards.",
                title: "Phigure iOS-First Onboarding MVP Feature Pass",
                goal: "Implement an iOS-first onboarding MVP slice.",
                planSummary: "Bootstrap SwiftUI onboarding from the planning scaffold.",
                status: "ready",
                steps: [
                  {
                    id: "task-ios-bootstrap",
                    title: "Bootstrap iOS onboarding",
                    objective: "Create the initial SwiftUI onboarding scaffold and README notes.",
                    status: "pending",
                    role: "implementer",
                    filesAllowed: ["apps/ios/**", "README.md"],
                    instructions: "Create only the first onboarding scaffold and documentation.",
                    definitionOfDone: ["The iOS onboarding scaffold exists."],
                    verification: ["find apps/ios -maxdepth 3 -type f"],
                    expectedArtifacts: ["work/proposed-edits.json"],
                    dependencies: [],
                    notes: []
                  }
                ],
                assumptions: [],
                risks: []
              },
              {
                type: "coordinator-plan-delegate",
                summary: "Delegate plan.",
                rationale: "The title-slug alias resolves to the plan created earlier in this same action plan.",
                planId: "phigure-ios-first-onboarding-mvp-feature-pass",
                stepIds: ["task-ios-bootstrap"]
              }
            ],
            references: {
              capabilityIds: ["workspace.inspectProject"]
            },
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
      title: "Phigure same-turn plan delegation",
      origin: "dashboard",
      projectKind: "standard",
      projectPath: repoPath
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Planning answer - Scope: Complete feature pass.",
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.ok(result.run);
    assert.equal(result.run.requestExternalWrite, true);
    const plans = service.listCoordinatorPlans(conversation.session.id);
    assert.equal(plans.length, 1);
    assert.equal(plans[0].status, "executing");
    assert.deepEqual(plans[0].steps.map((step) => step.id), ["task-ios-bootstrap"]);
    assert.deepEqual(plans[0].steps.map((step) => step.status), ["in_progress"]);
    assert.deepEqual(plans[0].runIds, [result.run.id]);
    assert.equal(result.delegationPlan?.tasks[0]?.id, "task-ios-bootstrap");
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id)[0];
    assert.equal(turn.status, "completed");
    assert.deepEqual(turn.validationErrors, []);
    assert.deepEqual(promptKinds, ["coordinator-tool-plan", "coordinator-action-plan", "coordinator-action-plan-validation-repair"]);
    assert.equal(turn.toolCalls[0]?.arguments.repoPath, repoPath);
    const runtimeEvents = service.listConversationRuntimeEventsAfterCursor(conversation.session.id);
    const validationEvent = runtimeEvents.find((entry) => entry.event.kind === "coordinator.validation.failed")?.event;
    const recoveryPlaybooks = validationEvent?.payload.recoveryPlaybooks as Array<{ id: string }> | undefined;
    assert.ok(recoveryPlaybooks?.some((playbook) => playbook.id === "unknown-plan-ids"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator repairs empty actionable task-card plan creates", async () => {
  const baseDir = await createTestBaseDir();
  const promptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        promptKinds.push(request.promptKind);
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
              summary: "Create empty actionable plan.",
              rationale: "The planning interview is complete and all required planning choices are established.",
              actions: [
                {
                  type: "answer",
                  summary: "Acknowledge the final planning answer.",
                  rationale: "Tell the operator the coordinator is writing the plan.",
                  content: "I’m creating the durable task-card plan now and will not queue coding work until the plan exists."
                },
                {
                  type: "coordinator-plan-create",
                  summary: "Create the durable task-card plan.",
                  rationale: "All required planning choices are established.",
                  title: "Phigure iOS-First Onboarding V1",
                  goal: "Create a durable implementation plan for the iOS-first onboarding slice.",
                  planSummary: "No coding work should be queued until this durable plan and its task cards exist.",
                  status: "draft",
                  steps: [],
                  assumptions: [],
                  risks: []
                }
              ],
              risk: {
                requiresApproval: false,
                policyClasses: ["read-only"]
              }
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan-validation-repair");
        assert.match(request.userPrompt, /coordinator-plan-create must include at least one task-card step/);
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Create repaired actionable plan.",
            rationale: "The durable plan needs concrete task cards before it is stored.",
            actions: [
              {
                type: "answer",
                summary: "Acknowledge the final planning answer.",
                rationale: "Tell the operator the plan is being stored.",
                content: "I stored the durable task-card plan with the first iOS implementation step."
              },
              {
                type: "coordinator-plan-create",
                summary: "Create the durable task-card plan.",
                rationale: "The completed planning choices are now concrete task cards.",
                title: "Phigure iOS-First Onboarding V1",
                goal: "Create a durable implementation plan for the iOS-first onboarding slice.",
                planSummary: "Bootstrap the SwiftUI onboarding slice first, then use the contract for Android.",
                status: "ready",
                steps: [
                  {
                    id: "task-ios-onboarding-scaffold",
                    title: "Scaffold iOS onboarding",
                    objective: "Create the first SwiftUI onboarding scaffold from the demo-derived field contract.",
                    status: "pending",
                    role: "implementer",
                    filesAllowed: ["apps/ios/**", "shared/contracts/**"],
                    instructions: "Create only the first iOS onboarding scaffold and shared contract notes.",
                    definitionOfDone: ["The iOS onboarding scaffold has demo-parity fields."],
                    verification: ["find apps/ios -maxdepth 4 -type f"],
                    expectedArtifacts: ["work/proposed-edits.json"],
                    dependencies: [],
                    notes: []
                  }
                ],
                assumptions: [],
                risks: []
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
      title: "Phigure empty task-card plan repair",
      origin: "dashboard",
      projectPath: path.join(baseDir, "repo")
    });
    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "iOS first"
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "plan");
    const plans = service.listCoordinatorPlans(conversation.session.id);
    assert.equal(plans.length, 1);
    assert.equal(plans[0].status, "ready");
    assert.deepEqual(plans[0].steps.map((step) => step.id), ["task-ios-onboarding-scaffold"]);
    assert.deepEqual(promptKinds, ["coordinator-tool-plan", "coordinator-action-plan", "coordinator-action-plan-validation-repair"]);
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id)[0];
    assert.equal(turn.status, "completed");
    assert.deepEqual(turn.validationErrors, []);
    assert.deepEqual(turn.executedActionIds, ["answer:1", "coordinator-plan-create:2"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator plan delegation requires explicit selected step ids", async () => {
  const baseDir = await createTestBaseDir();
  let planId: string | undefined;
  const promptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        promptKinds.push(request.promptKind);
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [
                {
                  id: "tool_call_plans",
                  name: "conversation.plans",
                  kind: "read",
                  arguments: {},
                  reason: "Inspect durable plans before delegating selected steps."
                }
              ]
            })
          };
        }
        if (request.promptKind === "coordinator-action-plan" && !planId) {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Create plan with two steps.",
              rationale: "The user wants a durable task-card plan.",
              actions: [
                {
                  type: "coordinator-plan-create",
                  summary: "Create plan.",
                  rationale: "Keep work in a durable plan.",
                  title: "Explicit step plan",
                  goal: "Run one selected step at a time.",
                  planSummary: "Two steps are available.",
                  status: "ready",
                  steps: [
                    {
                      id: "first",
                      title: "First step",
                      objective: "Implement the first step.",
                      status: "pending",
                      role: "implementer",
                      filesAllowed: ["README.md"],
                      instructions: "Edit README only.",
                      definitionOfDone: ["README is updated."],
                      verification: ["npm run build"],
                      expectedArtifacts: ["work/result.md"],
                      dependencies: [],
                      notes: []
                    },
                    {
                      id: "second",
                      title: "Second step",
                      objective: "Implement the second step later.",
                      status: "pending",
                      role: "implementer",
                      filesAllowed: ["docs/**"],
                      instructions: "Edit docs only.",
                      definitionOfDone: ["Docs are updated."],
                      verification: ["npm run build"],
                      expectedArtifacts: ["work/result.md"],
                      dependencies: ["first"],
                      notes: []
                    }
                  ],
                  assumptions: [],
                  risks: []
                }
              ],
              risk: {
                requiresApproval: false,
                policyClasses: ["read-only"]
              }
            })
          };
        }
        if (request.promptKind === "coordinator-action-plan") {
          assert.ok(planId);
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Incorrectly delegate whole plan.",
              rationale: "This simulates a model using empty stepIds.",
              actions: [
                {
                  type: "coordinator-plan-update",
                  summary: "No-op update.",
                  rationale: "This incorrectly claims a plan update without fields.",
                  planId
                },
                {
                  type: "coordinator-plan-delegate",
                  summary: "Delegate selected work.",
                  rationale: "The selected step should be delegated, but stepIds are missing.",
                  planId,
                  stepIds: []
                }
              ],
              references: {
                planIds: [planId]
              },
              risk: {
                requiresApproval: false,
                policyClasses: ["write-to-workspace"]
              }
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan-validation-repair");
        assert.match(request.userPrompt, /coordinator-plan-delegate must include explicit stepIds/);
        assert.match(request.userPrompt, /no-op plan updates are not allowed/);
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Delegate only the selected first step.",
            rationale: "The repair must target one explicit task card.",
            actions: [
              {
                type: "coordinator-plan-delegate",
                summary: "Delegate first step.",
                rationale: "Only the intended step should become in progress.",
                planId,
                stepIds: ["first"]
              }
            ],
            references: {
              planIds: [planId]
            },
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
      title: "Explicit plan delegation",
      origin: "dashboard"
    });
    await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Create a two-step plan."
    });
    planId = service.listCoordinatorPlans(conversation.session.id)[0]?.id;
    assert.ok(planId);

    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Run the first step."
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.ok(result.run);
    const updatedPlan = service.listCoordinatorPlans(conversation.session.id)[0];
    assert.deepEqual(updatedPlan.steps.map((step) => step.status), ["in_progress", "pending"]);
    assert.deepEqual(updatedPlan.steps.map((step) => step.runId ?? ""), [result.run.id, ""]);
    assert.deepEqual(promptKinds, [
      "coordinator-tool-plan",
      "coordinator-action-plan",
      "coordinator-tool-plan",
      "coordinator-action-plan",
      "coordinator-action-plan-validation-repair"
    ]);
    const runtimeEvents = service.listConversationRuntimeEventsAfterCursor(conversation.session.id);
    const validationEvent = runtimeEvents.find((entry) => entry.event.kind === "coordinator.validation.failed")?.event;
    const recoveryPlaybooks = validationEvent?.payload.recoveryPlaybooks as Array<{ id: string }> | undefined;
    assert.ok(recoveryPlaybooks?.some((playbook) => playbook.id === "unknown-step-ids"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator plan delegation repairs similar step-id slugs before validation", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.writeFile(path.join(repoPath, "README.md"), "# Target\n", "utf8");
  let planId = "";
  let planArtifactPaths: string[] = [];
  const promptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        promptKinds.push(request.promptKind);
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({ toolCalls: [] })
          };
        }
        if (!planId) {
          assert.equal(request.promptKind, "coordinator-action-plan");
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Create iOS repair plan.",
              rationale: "The work should be represented as task cards.",
              actions: [
                {
                  type: "coordinator-plan-create",
                  summary: "Create repair plan.",
                  rationale: "Use a durable task card.",
                  title: "iOS repair plan",
                  goal: "Track the iOS project and fix Xcode references.",
                  planSummary: "Repair the iOS project.",
                  status: "executing",
                  steps: [
                    {
                      id: "track-ios-project-and-fix-xcode-references",
                      title: "Track iOS project files and fix Xcode references",
                      objective: "Add the untracked iOS project and fix Xcode references.",
                      status: "in_progress",
                      role: "implementer",
                      workflowTemplateId: "single-agent-coding",
                      filesAllowed: ["apps/ios/**"],
                      instructions: "Track the iOS files and repair the project.",
                      definitionOfDone: ["The iOS project files are included."],
                      verification: ["xcodebuild -list -project apps/ios/Phigure.xcodeproj"],
                      expectedArtifacts: ["work/proposed-edits.json"],
                      dependencies: [],
                      notes: []
                    },
                    {
                      id: "verify-ios-project",
                      title: "Verify iOS project",
                      objective: "Verify the repaired project.",
                      status: "pending",
                      role: "verifier",
                      filesAllowed: ["apps/ios/**"],
                      instructions: "Verify only after repair.",
                      definitionOfDone: ["The project is verified."],
                      verification: ["xcodebuild -list -project apps/ios/Phigure.xcodeproj"],
                      expectedArtifacts: ["evals/verifier.txt"],
                      dependencies: ["track-ios-project-and-fix-xcode-references"],
                      notes: []
                    }
                  ],
                  assumptions: [],
                  risks: []
                }
              ],
              risk: {
                requiresApproval: false,
                policyClasses: ["read-only"]
              }
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Delegate repair step.",
            rationale: "The coordinator selected the matching repair task by title but produced a close slug.",
            actions: [
              {
                type: "coordinator-plan-delegate",
                summary: "Delegate iOS repair.",
                rationale: "Continue the existing repair task.",
                planId,
                stepIds: ["track-ios-project-files-fix-xcode-references"],
                repoPath,
                requestExternalWrite: true
              }
            ],
            references: {
              planIds: [planId],
              artifactPaths: planArtifactPaths
            },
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
      title: "Similar step id repair",
      origin: "dashboard",
      projectPath: repoPath
    });
    await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Create the iOS repair plan."
    });
    planId = service.listCoordinatorPlans(conversation.session.id)[0]?.id ?? "";
    assert.ok(planId);
    planArtifactPaths = service.listCoordinatorPlans(conversation.session.id)[0]?.references.conversationArtifactPaths ?? [];
    assert.deepEqual(planArtifactPaths.map((artifactPath) => path.basename(artifactPath)), ["plan.json", "plan.md"]);

    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Continue the Track iOS project files and fix Xcode references step.",
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id).at(-1);
    assert.equal(turn?.status, "completed");
    assert.deepEqual(turn?.validationErrors, []);
    assert.deepEqual(
      turn?.actionPlan?.actions
        .filter((action): action is Extract<CoordinatorAction, { type: "coordinator-plan-delegate" }> => action.type === "coordinator-plan-delegate")
        .flatMap((action) => action.stepIds),
      ["track-ios-project-and-fix-xcode-references"]
    );
    assert.deepEqual(promptKinds, ["coordinator-tool-plan", "coordinator-action-plan", "coordinator-tool-plan", "coordinator-action-plan"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator plan continuation converts queue-run to plan delegation before validation", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.writeFile(path.join(repoPath, "README.md"), "# Target\n", "utf8");
  let planId = "";
  let planArtifactPaths: string[] = [];
  const promptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        promptKinds.push(request.promptKind);
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({ toolCalls: [] })
          };
        }
        if (!planId) {
          assert.equal(request.promptKind, "coordinator-action-plan");
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Create iOS repair plan.",
              rationale: "The repair should be represented by an accepted task card.",
              actions: [
                {
                  type: "coordinator-plan-create",
                  summary: "Create repair plan.",
                  rationale: "Use a durable task card.",
                  title: "iOS repair plan",
                  goal: "Track the iOS project and fix Xcode references.",
                  planSummary: "Repair the iOS project.",
                  status: "executing",
                  steps: [
                    {
                      id: "track-ios-project-and-fix-xcode-references",
                      title: "Track iOS project files and fix Xcode references",
                      objective: "Add the untracked iOS project and fix Xcode references.",
                      status: "pending",
                      role: "implementer",
                      workflowTemplateId: "single-agent-coding",
                      filesAllowed: ["apps/ios/**"],
                      instructions: "Track the iOS files and repair the project.",
                      definitionOfDone: ["The iOS project files are included."],
                      verification: ["xcodebuild -list -project apps/ios/Phigure.xcodeproj"],
                      expectedArtifacts: ["work/proposed-edits.json"],
                      dependencies: [],
                      notes: []
                    }
                  ],
                  assumptions: [],
                  risks: []
                }
              ],
              risk: {
                requiresApproval: false,
                policyClasses: ["read-only"]
              }
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Queue repair step.",
            rationale: "The coordinator incorrectly queued repo-write work even though the durable plan owns the task card.",
            actions: [
              {
                type: "queue-run",
                summary: "Track iOS files and repair Xcode references",
                rationale: "The accepted plan step should be executed by a coding workflow.",
                request: "Run a single-agent coding task titled `Track iOS project files and fix Xcode references`.",
                workflowTemplateId: "single-agent-coding",
                repoPath,
                requestExternalWrite: true
              }
            ],
            references: {
              planIds: [planId],
              artifactPaths: planArtifactPaths
            },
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
      title: "Queue run continuation repair",
      origin: "dashboard",
      projectPath: repoPath
    });
    await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Create the iOS repair plan."
    });
    const plan = service.listCoordinatorPlans(conversation.session.id)[0];
    planId = plan?.id ?? "";
    assert.ok(planId);
    planArtifactPaths = plan.references.conversationArtifactPaths ?? [];
    assert.deepEqual(planArtifactPaths.map((artifactPath) => path.basename(artifactPath)), ["plan.json", "plan.md"]);

    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Continue the Track iOS project files and fix Xcode references step.",
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id).at(-1);
    assert.equal(turn?.status, "completed");
    assert.deepEqual(turn?.validationErrors, []);
    assert.deepEqual(
      turn?.actionPlan?.actions.map((action) => action.type),
      ["coordinator-plan-delegate"]
    );
    assert.deepEqual(
      turn?.actionPlan?.actions
        .filter((action): action is Extract<CoordinatorAction, { type: "coordinator-plan-delegate" }> => action.type === "coordinator-plan-delegate")
        .flatMap((action) => action.stepIds),
      ["track-ios-project-and-fix-xcode-references"]
    );
    assert.deepEqual(promptKinds, ["coordinator-tool-plan", "coordinator-action-plan", "coordinator-tool-plan", "coordinator-action-plan"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator plan delegation accepts steps added by a prior same-turn update", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(repoPath, { recursive: true });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Target\n", "utf8");
  let planId = "";
  const service = await createHarnessService(baseDir, {
    autoRun: false,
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
        if (!planId) {
          assert.equal(request.promptKind, "coordinator-action-plan");
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Create placeholder plan shell.",
              rationale: "The plan shell is allowed before task cards are known.",
              actions: [
                {
                  type: "coordinator-plan-create",
                  summary: "Create placeholder plan shell.",
                  rationale: "This is explicitly only a placeholder shell.",
                  title: "Placeholder plan shell",
                  goal: "Hold later task cards.",
                  planSummary: "Placeholder shell for later task-card updates.",
                  status: "draft",
                  steps: [],
                  assumptions: [],
                  risks: []
                }
              ],
              risk: {
                requiresApproval: false,
                policyClasses: ["read-only"]
              }
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Update and delegate the first plan step.",
            rationale: "The existing plan needs steps before delegation.",
            actions: [
              {
                type: "coordinator-plan-update",
                summary: "Add task cards.",
                rationale: "The plan was created without steps.",
                planId,
                status: "ready",
                steps: [
                  {
                    id: "ios-01-scaffold-swiftui-onboarding-shell",
                    title: "Scaffold SwiftUI onboarding shell",
                    objective: "Create the first SwiftUI onboarding shell.",
                    status: "pending",
                    role: "implementer",
                    filesAllowed: ["apps/ios/**", "README.md"],
                    instructions: "Create the onboarding shell only.",
                    definitionOfDone: ["The SwiftUI onboarding shell exists."],
                    verification: ["find apps/ios -maxdepth 4 -type f"],
                    expectedArtifacts: ["work/proposed-edits.json"],
                    dependencies: [],
                    notes: []
                  }
                ]
              },
              {
                type: "coordinator-plan-delegate",
                summary: "Delegate first iOS step.",
                rationale: "The first task card was added earlier in this action plan.",
                planId,
                stepIds: ["ios-01-scaffold-swiftui-onboarding-shell"],
                repoPath,
                requestExternalWrite: true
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
      title: "Same-turn update delegate",
      origin: "dashboard",
      projectPath: repoPath
    });
    await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Create a placeholder plan."
    });
    planId = service.listCoordinatorPlans(conversation.session.id)[0]?.id ?? "";
    assert.ok(planId);

    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Add task cards and delegate the first iOS step.",
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "coding-implementation");
    const plan = service.listCoordinatorPlans(conversation.session.id)[0];
    assert.equal(plan.status, "executing");
    assert.deepEqual(plan.steps.map((step) => step.id), ["ios-01-scaffold-swiftui-onboarding-shell"]);
    assert.deepEqual(plan.steps.map((step) => step.status), ["in_progress"]);
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id).at(-1);
    assert.equal(turn?.status, "completed");
    assert.deepEqual(turn?.validationErrors, []);
    assert.deepEqual(turn?.executedActionIds, ["coordinator-plan-update:1", "coordinator-plan-delegate:2"]);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator reconciles completed plan handoff and delegates the next ready step", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(repoPath, { recursive: true });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Target\n", "utf8");
  let completedAnalysisRunId = "";
  let planId = "";
  const promptKinds: string[] = [];
  const service = await createHarnessService(baseDir, {
    liveModels: true,
    modelGateway: {
      async generate(request) {
        promptKinds.push(request.promptKind);
        if (request.promptKind === "single-agent-work") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-agent",
            text: JSON.stringify({
              summary: "Analysis complete.",
              responseMarkdown: "The reference audit is complete.",
              findings: ["Use the completed analysis as implementation guidance."],
              nextActions: ["Scaffold the iOS app."]
            })
          };
        }
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({ toolCalls: [] })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        if (!planId) {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Create plan with completed analysis dependency.",
              rationale: "The analysis run already completed and the next step should write code.",
              actions: [
                {
                  type: "coordinator-plan-create",
                  summary: "Create implementation plan.",
                  rationale: "Represent the handoff as durable task cards.",
                  title: "Implementation handoff plan",
                  goal: "Continue from analysis into implementation.",
                  planSummary: "The analysis step is in progress in the ledger but its run is already completed.",
                  status: "executing",
                  steps: [
                    {
                      id: "inspect-demo-contracts",
                      title: "Inspect demo contracts",
                      objective: "Inspect reference app and produce implementation notes.",
                      status: "in_progress",
                      role: "analysis-agent",
                      filesAllowed: [repoPath],
                      instructions: "Analysis already ran.",
                      definitionOfDone: ["Analysis handoff exists."],
                      verification: ["Review final summary."],
                      expectedArtifacts: ["final/summary.md"],
                      dependencies: [],
                      notes: [],
                      runId: completedAnalysisRunId
                    },
                    {
                      id: "scaffold-ios-app",
                      title: "Scaffold iOS app",
                      objective: "Create the initial iOS app scaffold.",
                      status: "pending",
                      role: "coding-agent",
                      filesAllowed: ["README.md", "apps/ios/**"],
                      instructions: "Create the first implementation slice.",
                      definitionOfDone: ["The scaffold exists."],
                      verification: ["find apps/ios -maxdepth 4 -type f"],
                      expectedArtifacts: ["work/proposed-edits.json"],
                      dependencies: ["inspect-demo-contracts"],
                      notes: []
                    }
                  ],
                  assumptions: [],
                  risks: []
                }
              ],
              risk: {
                requiresApproval: false,
                policyClasses: ["read-only"]
              }
            })
          };
        }
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Continue after analysis handoff.",
            rationale: "This simulates the model marking the prior run complete but inventing a next step id.",
            actions: [
              {
                type: "coordinator-plan-update",
                summary: "Mark analysis passed.",
                rationale: "The analysis completed, but this action forgot the changed fields.",
                planId
              },
              {
                type: "coordinator-plan-delegate",
                summary: "Delegate implementation.",
                rationale: "The next ready implementation step should be delegated.",
                planId,
                stepIds: ["ios-app-launch-and-onboarding-prototype"],
                repoPath,
                requestExternalWrite: true
              }
            ],
            references: {
              planIds: [planId],
              runIds: [completedAnalysisRunId]
            },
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
    const analysis = await service.createRun({
      workflowTemplateId: "single-agent-analysis",
      goal: "Inspect reference app only.",
      repoPath,
      verifier: {
        command: ["node", "-e", "process.exit(0)"]
      }
    });
    for (let attempt = 0; attempt < 4 && service.getRun(analysis.run.id).run.status !== "completed"; attempt += 1) {
      await service.runWorkerCycle(analysis.run.id);
    }
    const database = (service as unknown as { dependencies: { database: HarnessDatabase } }).dependencies.database;
    const completedAnalysis = {
      ...service.getRun(analysis.run.id).run,
      status: "completed" as const,
      currentStage: "finalize" as const,
      updatedAt: new Date().toISOString()
    };
    database.updateRun(completedAnalysis);
    assert.equal(completedAnalysis.status, "completed");
    completedAnalysisRunId = completedAnalysis.id;

    const conversation = service.createConversationSession({
      title: "Completed handoff continuation",
      origin: "dashboard",
      projectPath: repoPath
    });
    await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Create a durable plan for the completed analysis handoff.",
      repoPath
    });
    planId = service.listCoordinatorPlans(conversation.session.id)[0]?.id ?? "";
    assert.ok(planId);

    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Continue to the implementation step.",
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    assert.equal(result.run?.workflowTemplateId, "coding-implementation");
    assert.equal(result.run?.requestExternalWrite, true);
    const plan = service.listCoordinatorPlans(conversation.session.id)[0];
    assert.deepEqual(plan.steps.map((step) => [step.id, step.status]), [
      ["inspect-demo-contracts", "passed"],
      ["scaffold-ios-app", "in_progress"]
    ]);
    assert.equal(plan.steps[1].runId, result.run?.id);
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id).at(-1);
    assert.equal(turn?.status, "completed");
    assert.deepEqual(turn?.validationErrors, []);
    const delegateAction = turn?.actionPlan?.actions.find((action) => action.type === "coordinator-plan-delegate");
    assert.deepEqual(delegateAction && "stepIds" in delegateAction ? delegateAction.stepIds : [], ["scaffold-ios-app"]);
    assert.equal(promptKinds.includes("coordinator-action-plan-validation-repair"), false);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("model-backed coordinator infers omitted durable plan ids from single plan reference", async () => {
  const baseDir = await createTestBaseDir();
  const repoPath = path.join(baseDir, "repo");
  await fs.mkdir(repoPath, { recursive: true });
  await fs.writeFile(path.join(repoPath, "README.md"), "# Target\n", "utf8");
  let planId = "";
  const service = await createHarnessService(baseDir, {
    autoRun: false,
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
        if (!planId) {
          assert.equal(request.promptKind, "coordinator-action-plan");
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Create plan.",
              rationale: "Create an initial plan with one escalated step.",
              actions: [
                {
                  type: "coordinator-plan-create",
                  summary: "Create plan.",
                  rationale: "Store task cards.",
                  title: "Recovery plan",
                  goal: "Recover a failed iOS step.",
                  planSummary: "One step needs recovery.",
                  status: "executing",
                  steps: [
                    {
                      id: "ios-onboarding-01-shell",
                      title: "Scaffold iOS shell",
                      objective: "Scaffold the first iOS shell.",
                      status: "escalated",
                      role: "implementer",
                      filesAllowed: ["apps/ios/**", "README.md"],
                      instructions: "Create the shell.",
                      definitionOfDone: ["The shell exists."],
                      verification: ["find apps/ios -maxdepth 4 -type f"],
                      expectedArtifacts: ["work/proposed-edits.json"],
                      dependencies: [],
                      notes: []
                    }
                  ],
                  assumptions: [],
                  risks: []
                }
              ],
              risk: {
                requiresApproval: false,
                policyClasses: ["read-only"]
              }
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Store recovery recommendation and delegate narrower step.",
            rationale: "This mirrors a handoff continuation that references one durable plan but omits planId on plan actions.",
            references: {
              planIds: [planId]
            },
            actions: [
              {
                type: "answer",
                summary: "Report recovery recommendation.",
                rationale: "Tell the operator the recovery path is narrower.",
                content: "The recovery recommendation is to replace the broad shell step with a narrower bootstrap task."
              },
              {
                type: "coordinator-plan-update",
                summary: "Add narrower recovery task.",
                rationale: "The active plan has one unambiguous referenced id.",
                status: "ready",
                steps: [
                  {
                    id: "ios-onboarding-01a-bootstrap-files",
                    title: "Bootstrap iOS shell files",
                    objective: "Create only the minimum SwiftUI shell files.",
                    status: "pending",
                    role: "implementer",
                    filesAllowed: ["apps/ios/**", "README.md"],
                    instructions: "Create the smallest shell bootstrap patch.",
                    definitionOfDone: ["Minimal files exist."],
                    verification: ["find apps/ios -maxdepth 4 -type f"],
                    expectedArtifacts: ["work/proposed-edits.json"],
                    dependencies: [],
                    notes: []
                  }
                ]
              },
              {
                type: "coordinator-plan-delegate",
                summary: "Delegate narrower recovery task.",
                rationale: "The plan id is implied by the only referenced plan.",
                stepIds: ["ios-onboarding-01a-bootstrap-files"],
                repoPath,
                requestExternalWrite: true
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
      title: "Infer plan id",
      origin: "dashboard",
      projectPath: repoPath
    });
    await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Create the plan.",
      repoPath
    });
    planId = service.listCoordinatorPlans(conversation.session.id)[0]?.id ?? "";
    assert.ok(planId);

    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Use the recovery recommendation.",
      repoPath
    });

    coordinatorMessageResultSchema.parse(result);
    assert.equal(result.action.type, "queued-run");
    const plan = service.listCoordinatorPlans(conversation.session.id)[0];
    assert.ok(plan.steps.some((step) => step.id === "ios-onboarding-01a-bootstrap-files" && step.status === "in_progress"));
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id).at(-1);
    assert.equal(turn?.status, "completed");
    assert.deepEqual(turn?.validationErrors, []);
    const updateAction = turn?.actionPlan?.actions.find((action) => action.type === "coordinator-plan-update");
    const delegateAction = turn?.actionPlan?.actions.find((action) => action.type === "coordinator-plan-delegate");
    assert.equal(updateAction?.planId, planId);
    assert.equal(delegateAction?.planId, planId);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("coordinator handoff accepts run-prefixed artifact references when files exist", async () => {
  const baseDir = await createTestBaseDir();
  const promptKinds: string[] = [];
  let handoffRunId = "";
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        promptKinds.push(request.promptKind);
        if (request.promptKind === "single-agent-work") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-agent",
            text: JSON.stringify({
              summary: "Analysis complete.",
              responseMarkdown: "The analysis result is ready.",
              findings: [],
              nextActions: []
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Report completed artifacts.",
            rationale: "The completed run has artifacts to report.",
            references: {
              runIds: [handoffRunId],
              artifactPaths: [`${handoffRunId}/final/summary.md`, `${handoffRunId}/work/result.md`]
            },
            actions: [
              {
                type: "answer",
                summary: "Report result.",
                rationale: "The analysis run completed.",
                content: "The analysis completed and the artifacts are ready."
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
    const created = await service.createQueuedCoordinatorRun({
      request: "Run a read-only analysis.",
      workflowTemplateId: "single-agent-analysis",
      repoPath: path.join(baseDir, "repo"),
      requestExternalWrite: false
    });
    handoffRunId = created.run.id;
    const conversation = service.createConversationSession({
      title: "Run-prefixed artifacts",
      origin: "dashboard",
      activeRunId: created.run.id
    });
    service.appendConversationEvent(conversation.session.id, {
      source: "coordinator",
      type: "run-link",
      content: "Starting analysis.",
      runId: created.run.id,
      metadata: {
        action: "model-backed-coordinator"
      }
    });

    const completed = await waitFor(
      async () => {
        await service.runWorkerCycle(created.run.id);
        return service.getRun(created.run.id);
      },
      (details) => details.run.status === "completed" || details.run.status === "failed"
    );

    assert.equal(completed.run.status, "completed");
    assert.deepEqual(promptKinds, ["single-agent-work", "coordinator-action-plan"]);
    const turn = service.listCoordinatorTurnTranscripts(conversation.session.id).at(-1);
    assert.equal(turn?.status, "completed");
    assert.deepEqual(turn?.validationErrors, []);
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test("answer-only durable plan updates are repaired into coordinator-plan-update actions", async () => {
  const baseDir = await createTestBaseDir();
  const promptKinds: string[] = [];
  let planId = "";
  const service = await createHarnessService(baseDir, {
    autoRun: false,
    liveModels: true,
    modelGateway: {
      async generate(request) {
        promptKinds.push(request.promptKind);
        if (request.promptKind === "coordinator-tool-plan") {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              toolCalls: [
                {
                  id: "tool_call_plans",
                  name: "conversation.plans",
                  kind: "read",
                  arguments: {},
                  reason: "Inspect durable plans."
                }
              ]
            })
          };
        }
        if (request.promptKind === "coordinator-action-plan" && !planId) {
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Create initial durable plan.",
              rationale: "The user wants a durable plan.",
              actions: [
                {
                  type: "coordinator-plan-create",
                  summary: "Create plan.",
                  rationale: "A durable plan is needed.",
                  title: "Initial plan",
                  goal: "Build the project from task cards.",
                  planSummary: "Initial placeholder plan.",
                  status: "draft",
                  steps: [],
                  assumptions: [],
                  risks: []
                }
              ],
              risk: {
                requiresApproval: false,
                policyClasses: ["read-only"]
              }
            })
          };
        }
        if (request.promptKind === "coordinator-action-plan") {
          assert.ok(planId);
          return {
            provider: request.run.workerProvider,
            model: request.run.workerModel ?? "test-coordinator",
            text: JSON.stringify({
              version: "1.0",
              summary: "Answer with task cards but forget to update the plan.",
              rationale: "This simulates the failed recovery shape.",
              references: {
                planIds: [planId]
              },
              actions: [
                {
                  type: "answer",
                  summary: "Plan text only.",
                  rationale: "The model incorrectly answers instead of mutating the durable plan.",
                  content: "Plan update target: " + planId + "\nAcceptance status: accepted\n\nTask Cards:\n\n1. impl\nTitle: Implement capability\nStatus: pending"
                }
              ],
              risk: {
                requiresApproval: false,
                policyClasses: ["read-only"]
              }
            })
          };
        }
        assert.equal(request.promptKind, "coordinator-action-plan-validation-repair");
        assert.match(request.userPrompt, /Durable plan updates must use coordinator-plan-update/);
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-coordinator",
          text: JSON.stringify({
            version: "1.0",
            summary: "Repair answer-only plan update.",
            rationale: "The durable plan must be updated through the plan action.",
            references: {
              planIds: [planId]
            },
            actions: [
              {
                type: "coordinator-plan-update",
                summary: "Store accepted task cards.",
                rationale: "The plan text needs to become durable state.",
                planId,
                title: "Accepted plan",
                planSummary: "Accepted task-card plan.",
                status: "accepted",
                steps: [
                  {
                    id: "impl",
                    title: "Implement capability",
                    objective: "Implement the capability from the accepted plan.",
                    status: "pending",
                    filesAllowed: ["src/**"],
                    instructions: "Make the smallest safe implementation.",
                    definitionOfDone: ["Capability is implemented."],
                    verification: ["npm run build"],
                    expectedArtifacts: ["work/result.md"],
                    dependencies: [],
                    notes: []
                  }
                ],
                appendNotes: ["Recovered from answer-only task-card text."]
              },
              {
                type: "answer",
                summary: "Report plan update.",
                rationale: "Tell the operator the task cards were stored.",
                content: "I stored the accepted task-card plan."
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
      title: "Durable plan repair",
      origin: "dashboard"
    });
    await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Create a durable plan."
    });
    planId = service.listCoordinatorPlans(conversation.session.id)[0]?.id ?? "";
    assert.ok(planId);

    const result = await service.handleCoordinatorMessage(conversation.session.id, {
      content: "Update the durable plan into a full accepted implementation plan with task cards."
    });

    coordinatorMessageResultSchema.parse(result);
    const updatedPlan = service.listCoordinatorPlans(conversation.session.id)[0];
    assert.equal(updatedPlan.id, planId);
    assert.equal(updatedPlan.status, "ready");
    assert.equal(updatedPlan.steps.length, 1);
    assert.equal(updatedPlan.steps[0].id, "impl");
    assert.ok(updatedPlan.references.conversationArtifactPaths.includes(`conversations/${conversation.session.id}/plans/${planId}/plan.json`));
    const finalTurn = service.listCoordinatorTurnTranscripts(conversation.session.id).at(-1);
    assert.equal(finalTurn?.status, "completed");
    assert.deepEqual(finalTurn?.executedActionIds, ["coordinator-plan-update:1", "answer:2"]);
    assert.ok(promptKinds.includes("coordinator-action-plan-validation-repair"));
  } finally {
    service.close();
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});
