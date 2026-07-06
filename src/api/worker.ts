import { HarnessService } from "../orchestrator";

export interface ControlPlaneWorkerOptions {
  pollIntervalMs?: number;
  maintenanceIntervalMs?: number;
  onCycleComplete?: (processed: number) => void;
}

export interface ControlPlaneWorkerStatus {
  mode: "api-worker";
  running: boolean;
  stopped: boolean;
  pollIntervalMs: number;
  totalProcessed: number;
  lastProcessed: number;
  lastCycleAt?: string;
  lastError?: string;
  maintenanceIntervalMs: number;
  maintenanceRuns: number;
  lastMaintenanceAt?: string;
  nextMaintenanceAt?: string;
  lastMaintenanceError?: string;
}

export class ControlPlaneWorker {
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  private stopped = true;
  private totalProcessed = 0;
  private lastProcessed = 0;
  private lastCycleAt: string | undefined;
  private lastError: string | undefined;
  private readonly pollIntervalMs: number;
  private readonly maintenanceIntervalMs: number;
  private maintenanceRuns = 0;
  private nextMaintenanceDueAt: number;
  private lastMaintenanceAt: string | undefined;
  private lastMaintenanceError: string | undefined;
  private wakeRequested = false;
  private readonly onCycleComplete: ((processed: number) => void) | undefined;

  public constructor(private readonly service: HarnessService, options: ControlPlaneWorkerOptions = {}) {
    this.pollIntervalMs = options.pollIntervalMs ?? 500;
    this.maintenanceIntervalMs = options.maintenanceIntervalMs ?? 900_000;
    this.nextMaintenanceDueAt = Date.now() + this.maintenanceIntervalMs;
    this.onCycleComplete = options.onCycleComplete;
  }

  public start(): void {
    if (!this.stopped) {
      return;
    }

    this.stopped = false;
    this.schedule(0);
  }

  public stop(): void {
    this.stopped = true;
    this.wakeRequested = false;

    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  }

  public wake(): void {
    if (this.stopped) {
      return;
    }

    if (this.running) {
      this.wakeRequested = true;
      return;
    }

    this.schedule(0);
  }

  public getStatus(): ControlPlaneWorkerStatus {
    return {
      mode: "api-worker",
      running: this.running,
      stopped: this.stopped,
      pollIntervalMs: this.pollIntervalMs,
      totalProcessed: this.totalProcessed,
      lastProcessed: this.lastProcessed,
      lastCycleAt: this.lastCycleAt,
      lastError: this.lastError,
      maintenanceIntervalMs: this.maintenanceIntervalMs,
      maintenanceRuns: this.maintenanceRuns,
      lastMaintenanceAt: this.lastMaintenanceAt,
      nextMaintenanceAt: this.maintenanceIntervalMs === 0 ? undefined : new Date(this.nextMaintenanceDueAt).toISOString(),
      lastMaintenanceError: this.lastMaintenanceError
    };
  }

  private schedule(delayMs: number): void {
    if (this.stopped) {
      return;
    }

    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }

    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.runCycle();
    }, delayMs);
  }

  private async runCycle(): Promise<void> {
    if (this.running || this.stopped) {
      this.schedule(this.pollIntervalMs);
      return;
    }

    this.running = true;

    try {
      const processed = await this.service.runWorkerCycle();
      await this.runMaintenanceIfDue();
      this.lastProcessed = processed;
      this.totalProcessed += processed;
      this.lastCycleAt = new Date().toISOString();
      this.lastError = undefined;
      if (processed > 0) {
        this.onCycleComplete?.(processed);
      }
    } catch (error) {
      this.lastProcessed = 0;
      this.lastCycleAt = new Date().toISOString();
      this.lastError = error instanceof Error ? error.message : String(error);
      this.onCycleComplete?.(0);
    } finally {
      this.running = false;
      const nextDelayMs = this.wakeRequested ? 0 : this.pollIntervalMs;
      this.wakeRequested = false;
      this.schedule(nextDelayMs);
    }
  }

  private async runMaintenanceIfDue(): Promise<void> {
    if (this.maintenanceIntervalMs === 0 || Date.now() < this.nextMaintenanceDueAt) {
      return;
    }

    try {
      await this.service.runScheduledAutomations();
      await this.service.runScheduledSavedWorkflows();
      this.service.runMemoryMaintenance({
        summarizeConversations: true,
        archiveStale: false,
        promoteHighConfidenceCandidates: false
      });
      this.maintenanceRuns += 1;
      this.lastMaintenanceAt = new Date().toISOString();
      this.lastMaintenanceError = undefined;
    } catch (error) {
      this.lastMaintenanceAt = new Date().toISOString();
      this.lastMaintenanceError = error instanceof Error ? error.message : String(error);
    } finally {
      this.nextMaintenanceDueAt = Date.now() + this.maintenanceIntervalMs;
    }
  }
}
