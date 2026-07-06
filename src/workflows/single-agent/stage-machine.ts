import type { StageExecutionContext, StageExecutionResult } from "../../orchestrator/execution";
import type { RunRecord } from "../../shared/types";

export interface SingleAgentStageHandlers {
  execute: (run: RunRecord, context: StageExecutionContext) => Promise<StageExecutionResult>;
  verify: (run: RunRecord, context: StageExecutionContext) => Promise<StageExecutionResult>;
  finalize: (run: RunRecord) => Promise<StageExecutionResult>;
}

export function executeSingleAgentStage(
  run: RunRecord,
  context: StageExecutionContext,
  handlers: SingleAgentStageHandlers
): Promise<StageExecutionResult> {
  switch (run.currentStage) {
    case "intake":
      return Promise.resolve({ type: "transition", nextStage: "execute" });
    case "execute":
      return handlers.execute(run, context);
    case "verify":
      return handlers.verify(run, context);
    case "finalize":
      return handlers.finalize(run);
    default:
      return Promise.resolve({
        type: "fail-run",
        reason: `Unsupported single-agent stage: ${run.currentStage}`
      });
  }
}
