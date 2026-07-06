import type { RunRecord, RunSummary } from "./types";

export function runIsActivelyRecoveringFromFailure(
  run: Pick<RunRecord, "repairCount" | "status">,
  summary: Pick<RunSummary, "activeJob" | "lastFailure" | "latestModelCall">
): boolean {
  if (run.status !== "running" || !summary.lastFailure || (run.repairCount ?? 0) <= 0) {
    return false;
  }
  const activeJobStatus = summary.activeJob?.status;
  return activeJobStatus === "pending" ||
    activeJobStatus === "running" ||
    activeJobStatus === "retry_scheduled" ||
    summary.latestModelCall?.status === "running";
}
