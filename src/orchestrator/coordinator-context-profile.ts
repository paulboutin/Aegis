import { createHash } from "node:crypto";

import { HarnessDatabase } from "../db/database";
import { makeId } from "../shared/id";
import { nowIso } from "../shared/time";
import type {
  AgentProfileRecord,
  ContextPacket,
  ConversationEvent,
  CoordinatorMessageContext,
  CoordinatorMessageResult,
  CoordinatorProfile
} from "../shared/types";
import { COORDINATOR_GC_ESCALATION_RULES } from "./capabilities";

export function buildCoordinatorTurnContextPacket(
  database: HarnessDatabase,
  runId: string,
  conversationId: string,
  sourceConversationEvent: ConversationEvent,
  context: CoordinatorMessageContext,
  action: CoordinatorMessageResult["action"]["type"],
  traceEventIds: string[]
): ContextPacket {
  const coordinatorProfile = buildCoordinatorContextProfile(database);
  const packetWithoutHash = {
    id: makeId("ctx"),
    version: "1.0" as const,
    scope: "coordinator-turn" as const,
    runId,
    conversationId,
    role: "coordinator",
    generatedAt: nowIso(),
    source: {
      kind: "coordinator-turn" as const,
      traceEventIds,
      conversationEventId: sourceConversationEvent.id
    },
    context: {
      memoryRecordIds: context.relevantMemory.map((record) => record.id),
      conversationEventIds: context.conversationEvents.map((event) => event.id),
      steeringEventIds: [],
      dependencySessionIds: [],
      dependencyStatuses: [],
      artifactRefs: [],
      blockers: context.blockers,
      activeRunId: context.activeRun?.id,
      projectContextDocumentIds: context.projectContextDocuments.map((document) => document.id)
    },
    execution: {
      coordinatorProfile,
      coordinatorAction: action,
      workerProvider: coordinatorProfile.provider,
      workerModel: coordinatorProfile.model
    },
    hashes: {
      packetSha256: ""
    }
  } satisfies ContextPacket;

  return hashContextPacket(packetWithoutHash);
}

export function buildCoordinatorContextProfile(database: HarnessDatabase): CoordinatorProfile {
  const profile = selectActiveCoordinatorProfile(database);
  return {
    role: "coordinator",
    provider: profile?.provider,
    model: profile?.model,
    promptProfile: profile?.promptProfile ?? "force",
    skillIds: profile?.skillIds ?? [],
    delegationPolicy: "plan-and-delegate",
    allowedSpecialistRoles: Array.isArray(profile?.metadata.allowedSpecialistRoles)
      ? profile.metadata.allowedSpecialistRoles.filter((role): role is string => typeof role === "string")
      : [],
    approvalAuthority: "none",
    escalationRules: Array.isArray(profile?.metadata.escalationRules)
      ? profile.metadata.escalationRules.filter((rule): rule is string => typeof rule === "string")
      : COORDINATOR_GC_ESCALATION_RULES
  };
}

export function selectActiveCoordinatorProfile(database: HarnessDatabase): AgentProfileRecord | undefined {
  const profiles = database.listAgentProfiles({
    role: "coordinator",
    status: "active"
  });
  return profiles.find((profile) => profile.source === "user" && !profile.workflowTemplateId) ??
    profiles.find((profile) => profile.id === "profile_builtin_coordinator") ??
    profiles[0];
}

function hashContextPacket(packetWithoutHash: ContextPacket): ContextPacket {
  const packetSha256 = createHash("sha256")
    .update(JSON.stringify({ ...packetWithoutHash, hashes: { ...packetWithoutHash.hashes, packetSha256: "" } }))
    .digest("hex");

  return {
    ...packetWithoutHash,
    hashes: {
      ...packetWithoutHash.hashes,
      packetSha256
    }
  };
}
