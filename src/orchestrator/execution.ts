import { JobRecord, RunRecord, RunStage, RunStatus } from "../shared/types";

export type StageExecutionResult =
  | {
      type: "transition";
      nextStage: RunStage;
      payload?: Record<string, unknown>;
    }
  | {
      type: "blocked";
      runStatus: Extract<RunStatus, "paused" | "waiting_for_approval">;
      reason: string;
      payload?: Record<string, unknown>;
    }
  | {
      type: "retry-job";
      reason: string;
      delayMs?: number;
      payload?: Record<string, unknown>;
    }
  | {
      type: "complete-run";
      payload?: Record<string, unknown>;
    }
  | {
      type: "fail-run";
      reason: string;
      payload?: Record<string, unknown>;
    };

export interface StageExecutor {
  execute(job: JobRecord, run: RunRecord, context?: StageExecutionContext): Promise<StageExecutionResult>;
}

export interface StageExecutionContext {
  signal?: AbortSignal;
  onTaskSessionStart?: (taskSessionId: string) => void;
}

export class WorkflowStageExecutor implements StageExecutor {
  public constructor(private readonly executors: Record<string, StageExecutor>) {}

  public execute(job: JobRecord, run: RunRecord, context?: StageExecutionContext): Promise<StageExecutionResult> {
    const executor = this.executors[run.workflowTemplateId];

    if (!executor) {
      throw new Error(`No stage executor registered for workflow ${run.workflowTemplateId}.`);
    }

    return executor.execute(job, run, context);
  }
}
