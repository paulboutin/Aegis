import type { RunRecord, RunStatus } from "../shared/types";

export const DEFAULT_DASHBOARD_SUPPORT_RUN_LIMIT = 50;

const TERMINAL_RUN_STATUSES: ReadonlySet<RunStatus> = new Set(["completed", "failed", "canceled"]);

export function isTerminalDashboardRunStatus(status: RunStatus): boolean {
  return TERMINAL_RUN_STATUSES.has(status);
}

export function selectDashboardSupportRuns(
  runs: RunRecord[],
  options: { includeAll?: boolean; limit?: number } = {}
): RunRecord[] {
  if (options.includeAll) {
    return runs;
  }
  const limit = Math.max(1, Math.floor(options.limit ?? DEFAULT_DASHBOARD_SUPPORT_RUN_LIMIT));
  const operational: RunRecord[] = [];
  const terminal: RunRecord[] = [];
  for (const run of runs) {
    if (isTerminalDashboardRunStatus(run.status)) {
      terminal.push(run);
    } else {
      operational.push(run);
    }
  }
  return operational.concat(terminal).slice(0, limit);
}

export function selectDashboardRecentFailureRuns(
  runs: RunRecord[],
  options: { includeAll?: boolean; limit?: number } = {}
): RunRecord[] {
  if (options.includeAll) {
    return runs;
  }
  const limit = Math.max(1, Math.floor(options.limit ?? 25));
  const failed: RunRecord[] = [];
  const terminal: RunRecord[] = [];
  const operational: RunRecord[] = [];
  for (const run of runs) {
    if (run.status === "failed") {
      failed.push(run);
    } else if (isTerminalDashboardRunStatus(run.status)) {
      terminal.push(run);
    } else {
      operational.push(run);
    }
  }
  return failed.concat(terminal, operational).slice(0, limit);
}
