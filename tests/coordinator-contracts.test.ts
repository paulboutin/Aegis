import assert from "node:assert/strict";
import test from "node:test";

import {
  coordinatorActionPlanSchema,
  coordinatorToolCallSchema,
  coordinatorToolResultSchema,
  coordinatorTurnTranscriptSchema
} from "../src/shared/contracts";

test("coordinator tool loop contracts validate action plans and transcripts", () => {
  const toolCall = coordinatorToolCallSchema.parse({
    id: "tool_call_1",
    name: "runs.getWorkspace",
    kind: "read",
    arguments: {
      runId: "run_patch"
    },
    reason: "Inspect whether the proposed patch has already been applied."
  });
  assert.equal(toolCall.arguments.runId, "run_patch");

  const toolResult = coordinatorToolResultSchema.parse({
    id: "tool_result_1",
    callId: toolCall.id,
    name: toolCall.name,
    status: "completed",
    summary: "Run has an applied repo-write artifact.",
    references: {
      runIds: ["run_patch"],
      artifactPaths: ["work/repo-write-applied.json"]
    }
  });
  assert.equal(toolResult.references?.runIds?.[0], "run_patch");

  const actionPlan = coordinatorActionPlanSchema.parse({
    version: "1.0",
    summary: "Report that the patch was already applied.",
    rationale: "The inspected run workspace contains work/repo-write-applied.json.",
    actions: [
      {
        type: "answer",
        summary: "Answer from observed run state.",
        rationale: "No duplicate run is needed because the patch application artifact exists.",
        content: "That patch was already applied.",
        references: {
          runIds: ["run_patch"],
          artifactPaths: ["work/repo-write-applied.json"]
        }
      }
    ],
    risk: {
      requiresApproval: false
    }
  });

  assert.deepEqual(actionPlan.references.runIds, []);
  assert.equal(actionPlan.actions[0].type, "answer");
  assert.equal(actionPlan.risk.policyClasses.length, 0);

  const interviewPlan = coordinatorActionPlanSchema.parse({
    version: "1.0",
    summary: "Ask planning questions before coding.",
    rationale: "The coding request needs user choices before queueing a standard project run.",
    actions: [
      {
        type: "planning-interview",
        summary: "Interview the user.",
        rationale: "A typed planning interview is clearer than a free-form clarification.",
        interview: {
          title: "Planning interview",
          intro: "Choose a direction before I queue coding work.",
          questions: [
            {
              id: "scope",
              header: "Scope",
              question: "How should I scope the first pass?",
              options: [
                {
                  label: "Small focused patch",
                  description: "Make the narrowest useful change.",
                  recommended: true
                },
                {
                  label: "Complete feature pass",
                  description: "Handle related implementation and tests."
                }
              ],
              allowWriteIn: true
            }
          ]
        }
      }
    ],
    risk: {
      requiresApproval: false
    }
  });
  assert.equal(interviewPlan.actions[0].type, "planning-interview");

  const transcript = coordinatorTurnTranscriptSchema.parse({
    id: "coord_turn_1",
    conversationId: "conv_1",
    sourceEventId: "cevt_1",
    status: "completed",
    toolCalls: [toolCall],
    toolResults: [toolResult],
    actionPlan,
    executedActionIds: [],
    createdAt: "2026-05-06T00:00:00.000Z",
    updatedAt: "2026-05-06T00:00:00.000Z"
  });
  assert.equal(transcript.validationErrors.length, 0);

  assert.throws(() => {
    coordinatorActionPlanSchema.parse({
      version: "1.0",
      summary: "Invalid plan",
      rationale: "Unknown actions must not validate.",
      actions: [
        {
          type: "shell-command",
          summary: "Run a shell command",
          rationale: "This should be unavailable to the coordinator.",
          command: "git reset --hard"
        }
      ],
      risk: {
        requiresApproval: false
      }
    });
  });
});
