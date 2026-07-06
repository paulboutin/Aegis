export const TRACE_EVENT = {
  runCreated: "run.created",
  runPaused: "run.paused",
  runBlocked: "run.blocked",
  runResumed: "run.resumed",
  runCanceled: "run.canceled",
  runFinalized: "run.finalized",
  runFailed: "run.failed",
  stageEntered: "stage.entered",
  stageExited: "stage.exited",
  jobQueued: "job.queued",
  jobStarted: "job.started",
  jobCompleted: "job.completed",
  jobBlocked: "job.blocked",
  jobCanceled: "job.canceled",
  jobFailed: "job.failed",
  jobRetryScheduled: "job.retry_scheduled",
  jobRequeued: "job.requeued",
  taskDispatched: "task.dispatched",
  taskCompleted: "task.completed",
  taskFailed: "task.failed",
  coordinatorPlanCreated: "coordinator.plan_created",
  coordinatorContextPacked: "coordinator.context_packed",
  coordinatorReportCreated: "coordinator.report_created",
  delegationDispatchPlanned: "delegation.dispatch_planned",
  delegationDispatchLinked: "delegation.dispatch_linked",
  taskSessionStarted: "task_session.started",
  taskSessionStopRequested: "task_session.stop_requested",
  taskSessionStopped: "task_session.stopped",
  taskSessionCompleted: "task_session.completed",
  taskSessionFailed: "task_session.failed",
  taskSessionGuidanceAdded: "task_session.guidance_added",
  taskSessionGuidanceConsumed: "task_session.guidance_consumed",
  modelCalled: "model.called",
  modelOutput: "model.output",
  modelCompleted: "model.completed",
  modelFailed: "model.failed",
  toolCalled: "tool.called",
  toolCompleted: "tool.completed",
  toolBlocked: "tool.blocked",
  toolFailed: "tool.failed",
  policyEvaluated: "policy.evaluated",
  policyDenied: "policy.denied",
  artifactWritten: "artifact.written",
  verifierPassed: "verifier.passed",
  verifierFailed: "verifier.failed",
  approvalRequested: "approval.requested",
  approvalApproved: "approval.approved",
  approvalRejected: "approval.rejected"
} as const;

export function parseTraceType(type: string): {
  domain: string;
  action: string;
  qualifier?: string;
} {
  const [domain = "unknown", action = "unknown", qualifier] = type.split(".");

  return {
    domain,
    action,
    qualifier
  };
}
