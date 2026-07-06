import type { HarnessDatabase } from "../db/database";
import type { CoordinatorReferenceSet, RunRecord } from "../shared/types";
import type { ApprovalReviewService } from "./approvals";
import type { CapabilityInventoryService } from "./capabilities";

export interface CoordinatorReferenceValidationInput {
  conversationId: string;
  references: CoordinatorReferenceSet;
  transientPlanAliases: Set<string>;
  activeRun?: RunRecord;
  database: HarnessDatabase;
  approvalReviewService: ApprovalReviewService;
  capabilityInventory: CapabilityInventoryService;
  readConversationArtifact: (conversationId: string, artifactPath: string) => Promise<unknown>;
  listArtifacts: (runId: string) => Promise<string[]>;
}

export async function validateCoordinatorActionPlanReferences(input: CoordinatorReferenceValidationInput): Promise<string[]> {
  const errors: string[] = [];
  const conversationEventIds = new Set(input.database.listConversationEvents(input.conversationId).map((event) => event.id));

  for (const eventId of input.references.conversationEventIds) {
    if (!conversationEventIds.has(eventId)) {
      errors.push(`Referenced conversation event does not exist in this conversation: ${eventId}`);
    }
  }
  for (const runId of input.references.runIds) {
    if (!input.database.getRun(runId)) {
      errors.push(`Referenced run does not exist: ${runId}`);
    }
  }
  for (const taskSessionId of input.references.taskSessionIds) {
    if (!input.database.getTaskSession(taskSessionId)) {
      errors.push(`Referenced task session does not exist: ${taskSessionId}`);
    }
  }
  for (const approvalId of input.references.approvalIds) {
    if (!input.approvalReviewService.hasApproval(approvalId)) {
      errors.push(`Referenced approval does not exist: ${approvalId}`);
    }
  }
  for (const memoryRecordId of input.references.memoryRecordIds) {
    if (!input.database.getMemoryRecord(memoryRecordId)) {
      errors.push(`Referenced memory record does not exist: ${memoryRecordId}`);
    }
  }
  for (const profileId of input.references.profileIds) {
    if (!input.database.getAgentProfile(profileId)) {
      errors.push(`Referenced agent profile does not exist: ${profileId}`);
    }
  }
  for (const capabilityId of input.references.capabilityIds) {
    if (!input.capabilityInventory.hasCapabilityReference(capabilityId)) {
      errors.push(`Referenced capability does not exist: ${capabilityId}`);
    }
  }
  for (const planId of input.references.planIds) {
    if (!input.database.getCoordinatorPlan(planId) && !input.transientPlanAliases.has(normalizeCoordinatorPlanAlias(planId))) {
      errors.push(`Referenced plan does not exist: ${planId}`);
    }
  }

  for (const artifactPath of input.references.conversationArtifactPaths) {
    try {
      await input.readConversationArtifact(input.conversationId, artifactPath);
    } catch {
      errors.push(`Referenced conversation artifact does not exist in this conversation: ${artifactPath}`);
    }
  }

  if (input.references.artifactPaths.length > 0) {
    const runIds = input.references.runIds.length > 0 ? input.references.runIds : input.activeRun ? [input.activeRun.id] : [];
    if (runIds.length === 0) {
      errors.push("Artifact references require at least one run reference or active run.");
    } else {
      const artifactIndexes = new Map<string, Set<string>>();
      for (const runId of runIds) {
        const run = input.database.getRun(runId);
        if (!run) {
          continue;
        }
        artifactIndexes.set(runId, new Set(await input.listArtifacts(runId)));
      }
      for (const artifactPath of input.references.artifactPaths) {
        if (
          ![...artifactIndexes.entries()].some(([runId, artifacts]) =>
            coordinatorArtifactPathMatchesRunArtifacts(artifactPath, runId, artifacts)
          )
        ) {
          errors.push(`Referenced artifact does not exist in the referenced run context: ${artifactPath}`);
        }
      }
    }
  }

  return errors;
}

export function normalizeCoordinatorPlanAlias(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function coordinatorArtifactPathMatchesRunArtifacts(artifactPath: string, runId: string, artifacts: Set<string>): boolean {
  for (const candidate of coordinatorArtifactPathCandidatesForRun(artifactPath, runId)) {
    if (artifacts.has(candidate)) {
      return true;
    }
  }
  return false;
}

function coordinatorArtifactPathCandidatesForRun(artifactPath: string, runId: string): string[] {
  const normalized = artifactPath.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  const prefixes = [
    `${runId}/`,
    `runs/${runId}/`,
    `.agent-harness/runs/${runId}/`
  ];
  const candidates = [normalized];
  for (const prefix of prefixes) {
    if (normalized.startsWith(prefix)) {
      candidates.push(normalized.slice(prefix.length));
    }
  }
  return [...new Set(candidates.filter((candidate) => candidate.length > 0))];
}
