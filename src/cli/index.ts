import fs from "node:fs/promises";
import path from "node:path";

import { createHarnessService } from "../orchestrator";
import {
  addTaskGuidanceInputSchema,
  audioTranscriptionInputSchema,
  automationDefinitionInputSchema,
  createAgentProfileChangeInputSchema,
  createCoordinatorRunInputSchema,
  createRunInputSchema,
  modelRoutingPolicyInputSchema,
  modelRoutingPreviewInputSchema,
  runReplayPacketSchema,
  setSecretInputSchema
} from "../shared/contracts";
import { AddTaskGuidanceInput, CreateCoordinatorRunInput, CreateRunInput, ModelRoutingPreviewInput } from "../shared/types";

async function main(): Promise<void> {
  const [, , command, ...args] = process.argv;
  const service = await createHarnessService(process.cwd());

  try {
    switch (command) {
      case "create-run": {
        const input = await parseCreateRunInput(args);
        writeJson(await service.createRun(input));
        break;
      }
      case "create-coordinator-run": {
        const input = await parseCreateCoordinatorRunInput(args);
        writeJson(await service.createCoordinatorRun(input));
        break;
      }
      case "get-run":
        writeJson(service.getRun(requireValue(args[0], "run id")));
        break;
      case "agent-client-contract":
        writeJson(service.getHeadlessAgentClientContract());
        break;
      case "get-delegation-plan":
        writeJson(service.getDelegationPlan(requireValue(args[0], "run id")));
        break;
      case "list-task-sessions":
        writeJson(service.listTaskSessions(requireValue(args[0], "run id")));
        break;
      case "get-task-session":
        writeJson(service.getTaskSession(requireValue(args[0], "task session id")));
        break;
      case "add-task-guidance":
        writeJson(service.addTaskGuidance(requireValue(args[0], "task session id"), parseAddTaskGuidanceInput(args.slice(1))));
        break;
      case "coordinator-report":
        writeJson(await service.createCoordinatorReport(requireValue(args[0], "run id")));
        break;
      case "command-center":
        writeJson(service.getCommandCenter());
        break;
      case "run-workspace":
        writeJson(await service.getRunWorkspace(requireValue(args[0], "run id")));
        break;
      case "artifact-index":
        writeJson(await service.getArtifactIndex(requireValue(args[0], "run id")));
        break;
      case "approval-queue":
        writeJson(await service.getApprovalQueue());
        break;
      case "set-secret":
        writeJson(await service.setSecret(await parseSetSecretInput(args)));
        break;
      case "list-secrets":
        writeJson(
          service.listSecrets({
            kind: readFlag(args, "--kind"),
            provider: readFlag(args, "--provider"),
            status: readFlag(args, "--status")
          })
        );
        break;
      case "get-secret":
        writeJson(service.getSecret(requireValue(args[0], "secret id")));
        break;
      case "check-secret":
        writeJson(await service.checkSecret(requireValue(args[0], "secret id")));
        break;
      case "check-secrets":
        writeJson(
          await service.checkSecrets({
            kind: readFlag(args, "--kind"),
            provider: readFlag(args, "--provider"),
            status: readFlag(args, "--status")
          })
        );
        break;
      case "delete-secret":
        writeJson(await service.deleteSecret(requireValue(args[0], "secret id")));
        break;
      case "create-automation":
        writeJson(service.createAutomationDefinition(await parseAutomationInput(args)));
        break;
      case "list-automations":
        writeJson(service.listAutomationDefinitions({ status: readFlag(args, "--status") }));
        break;
      case "get-automation":
        writeJson(service.getAutomationDefinition(requireValue(args[0], "automation id")));
        break;
      case "enable-automation":
        writeJson(service.setAutomationStatus(requireValue(args[0], "automation id"), "enabled"));
        break;
      case "disable-automation":
        writeJson(service.setAutomationStatus(requireValue(args[0], "automation id"), "disabled"));
        break;
      case "pause-automation":
        writeJson(service.setAutomationStatus(requireValue(args[0], "automation id"), "paused"));
        break;
      case "preview-automation":
        writeJson(service.previewAutomation(requireValue(args[0], "automation id")));
        break;
      case "trigger-automation":
        writeJson(await service.triggerAutomation(requireValue(args[0], "automation id")));
        break;
      case "conversation-summary":
        writeJson(service.createConversationSummary(requireValue(args[0], "conversation id")));
        break;
      case "get-conversation-summary":
        writeJson(service.getConversationSummary(requireValue(args[0], "conversation id")));
        break;
      case "list-memory-candidates":
        writeJson(
          service.listMemoryCandidates({
            status: readFlag(args, "--status"),
            type: readFlag(args, "--type"),
            scope: readFlag(args, "--scope"),
            runId: readFlag(args, "--run-id"),
            conversationId: readFlag(args, "--conversation-id"),
            taskSessionId: readFlag(args, "--task-session-id")
          })
        );
        break;
      case "promote-memory-candidate":
        writeJson(service.promoteMemoryCandidate(requireValue(args[0], "memory candidate id")));
        break;
      case "reject-memory-candidate":
        writeJson(service.rejectMemoryCandidate(requireValue(args[0], "memory candidate id")));
        break;
      case "memory-context-preview":
        writeJson(
          service.previewMemoryContext({
            conversationId: readFlag(args, "--conversation-id"),
            runId: readFlag(args, "--run-id"),
            taskSessionId: readFlag(args, "--task-session-id")
          })
        );
        break;
      case "create-memory-review":
        writeJson(
          service.createMemoryReview({
            conversationId: readFlag(args, "--conversation-id"),
            runId: readFlag(args, "--run-id"),
            taskSessionId: readFlag(args, "--task-session-id"),
            archiveStale: args.includes("--archive-stale")
          })
        );
        break;
      case "run-memory-maintenance":
        writeJson(
          service.runMemoryMaintenance({
            conversationId: readFlag(args, "--conversation-id"),
            summarizeConversations: args.includes("--no-summaries") ? false : undefined,
            archiveStale: args.includes("--archive-stale"),
            promoteHighConfidenceCandidates: args.includes("--promote-high-confidence")
          })
        );
        break;
      case "list-memory-reviews":
        writeJson(service.listMemoryReviews());
        break;
      case "get-memory-review":
        writeJson(service.getMemoryReview(requireValue(args[0], "memory review id")));
        break;
      case "transcribe-audio":
        writeJson(service.createAudioTranscription(requireValue(args[0], "audio session id"), await parseAudioTranscriptionInput(args.slice(1))));
        break;
      case "model-catalog":
        writeJson(service.getModelCatalog());
        break;
      case "model-routing-preview":
        writeJson(service.previewModelRouting(parseModelRoutingPreviewInput(args)));
        break;
      case "list-model-routing-policies":
        writeJson(service.listModelRoutingPolicies({ status: readFlag(args, "--status") }));
        break;
      case "get-model-routing-policy":
        writeJson(service.getModelRoutingPolicy(requireValue(args[0], "model routing policy id")));
        break;
      case "upsert-model-routing-policy":
        writeJson(service.upsertModelRoutingPolicy(parseModelRoutingPolicyInput(args)));
        break;
      case "backup-manifest": {
        const manifest = await service.createBackupManifest();
        const outputPath = args[0];
        if (outputPath) {
          await fs.mkdir(path.dirname(path.resolve(outputPath)), { recursive: true });
          await fs.writeFile(path.resolve(outputPath), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
          writeJson({ path: path.resolve(outputPath), runCount: manifest.runs.length });
          break;
        }
        writeJson(manifest);
        break;
      }
      case "verify-restore":
        writeJson(
          await service.verifyRestore({
            dataDir: args[0],
            manifestPath: readFlag(args, "--manifest")
          })
        );
        break;
      case "list-runs":
        writeJson(service.listRuns());
        break;
      case "list-tools":
        writeJson(service.listTools());
        break;
      case "list-agent-profiles":
        writeJson(service.listAgentProfiles());
        break;
      case "get-agent-profile":
        writeJson(service.getAgentProfile(requireValue(args[0], "agent profile id")));
        break;
      case "create-agent-profile-change":
        writeJson(await service.createAgentProfileChangeRequest(await parseAgentProfileChangeInput(args)));
        break;
      case "list-agent-profile-changes":
        writeJson(
          service.listAgentProfileChangeRequests({
            status: readFlag(args, "--status"),
            targetProfileId: readFlag(args, "--target-profile-id")
          })
        );
        break;
      case "get-agent-profile-change":
        writeJson(service.getAgentProfileChangeRequest(requireValue(args[0], "agent profile change id")));
        break;
      case "approve-agent-profile-change":
        writeJson(service.approveAgentProfileChangeRequest(requireValue(args[0], "agent profile change id"), {
          reviewerNote: readFlag(args, "--reviewer-note")
        }));
        break;
      case "reject-agent-profile-change":
        writeJson(service.rejectAgentProfileChangeRequest(requireValue(args[0], "agent profile change id"), {
          reviewerNote: readFlag(args, "--reviewer-note")
        }));
        break;
      case "list-skills":
        writeJson(await service.listSkills());
        break;
      case "pause-run":
        writeJson(await service.pauseRun(requireValue(args[0], "run id")));
        break;
      case "resume-run":
        writeJson(await service.resumeRun(requireValue(args[0], "run id")));
        break;
      case "cancel-run":
        writeJson(await service.cancelRun(requireValue(args[0], "run id")));
        break;
      case "approve-checkpoint":
        writeJson(await service.approveCheckpoint(requireValue(args[0], "approval id"), {
          actorType: "human",
          reviewedEvidence: true,
          reviewedHashes: true,
          reviewedPolicyClass: true,
          reviewerNote: readFlag(args, "--reviewer-note")
        }));
        break;
      case "reject-checkpoint":
        writeJson(await service.rejectCheckpoint(requireValue(args[0], "approval id"), {
          actorType: "human",
          reviewerNote: readFlag(args, "--reviewer-note")
        }));
        break;
      case "get-timeline":
        writeJson(service.getTimeline(requireValue(args[0], "run id")));
        break;
      case "audit-view":
        writeJson(await service.getAuditView(requireValue(args[0], "run id")));
        break;
      case "replay-packet": {
        const packet = await service.createRunReplayPacket(requireValue(args[0], "run id"));
        const outputPath = args[1];
        if (outputPath) {
          await fs.mkdir(path.dirname(path.resolve(outputPath)), { recursive: true });
          await fs.writeFile(path.resolve(outputPath), `${JSON.stringify(packet, null, 2)}\n`, "utf8");
          writeJson({ path: path.resolve(outputPath), runId: packet.run.id, traceEventCount: packet.traceTail.length });
          break;
        }
        writeJson(packet);
        break;
      }
      case "replay-from-packet": {
        const packetPath = path.resolve(requireValue(args[0], "replay packet path"));
        const packet = runReplayPacketSchema.parse(JSON.parse(await fs.readFile(packetPath, "utf8")));
        if (!args.includes("--dry-run")) {
          throw new Error("replay-from-packet currently supports --dry-run only.");
        }
        writeJson({
          mode: packet.replayPlan.mode,
          runId: packet.run.id,
          workflowTemplateId: packet.capturedInput.workflowTemplateId,
          canReplayAutomatically: packet.replayPlan.canReplayAutomatically,
          requiredInputs: packet.replayPlan.requiredInputs,
          steps: packet.replayPlan.steps,
          warnings: packet.replayPlan.warnings,
          artifactCount: packet.artifactManifest.length,
          modelTraceCount: packet.modelTraceSummaries.length
        });
        break;
      }
      case "export-audit": {
        const audit = await service.exportRunAudit(requireValue(args[0], "run id"));
        const outputPath = args[1];
        if (outputPath) {
          await fs.mkdir(path.dirname(path.resolve(outputPath)), { recursive: true });
          await fs.writeFile(path.resolve(outputPath), `${JSON.stringify(audit, null, 2)}\n`, "utf8");
          writeJson({ path: path.resolve(outputPath), runId: audit.run.id, artifactCount: audit.artifacts.length });
          break;
        }
        writeJson(audit);
        break;
      }
      case "list-artifacts":
        writeJson(await service.listArtifacts(requireValue(args[0], "run id")));
        break;
      case "run-worker-cycle":
        writeJson({
          processed: await service.runWorkerCycle(args[0])
        });
        break;
      case "serve-api":
        process.stdout.write("Use `npm run dev:api` to start the local HTTP API.\n");
        break;
      default:
        printHelp();
        process.exitCode = 1;
    }
  } finally {
    service.close();
  }
}

async function parseCreateCoordinatorRunInput(args: string[]): Promise<CreateCoordinatorRunInput> {
  const inputFlagIndex = args.indexOf("--input");

  if (inputFlagIndex !== -1) {
    const filePath = requireValue(args[inputFlagIndex + 1], "--input value");
    const raw = await fs.readFile(path.resolve(filePath), "utf8");
    return createCoordinatorRunInputSchema.parse(JSON.parse(raw));
  }

  const request = readFlag(args, "--request");
  const verifierCommandRaw = readFlag(args, "--verifier-command");

  if (!request) {
    throw new Error("create-coordinator-run requires --input or --request.");
  }

  return createCoordinatorRunInputSchema.parse({
    request,
    workflowTemplateId: readFlag(args, "--workflow-template-id"),
    worker: {
      provider: readFlag(args, "--worker-provider"),
      model: readFlag(args, "--worker-model")
    },
    repoPath: readFlag(args, "--repo-path") ?? process.cwd(),
    verifier: verifierCommandRaw
      ? {
          command: parseVerifierCommand(verifierCommandRaw)
        }
      : undefined,
    requestExternalWrite: args.includes("--request-external-write")
  });
}

async function parseAutomationInput(args: string[]): Promise<Record<string, unknown>> {
  const inputFlagIndex = args.indexOf("--input");
  if (inputFlagIndex !== -1) {
    const filePath = requireValue(args[inputFlagIndex + 1], "--input value");
    const raw = await fs.readFile(path.resolve(filePath), "utf8");
    return automationDefinitionInputSchema.parse(JSON.parse(raw));
  }

  const request = readFlag(args, "--request");
  if (!request) {
    throw new Error("create-automation requires --input or --request.");
  }

  const triggerType = readFlag(args, "--trigger-type") ?? "manual";
  return automationDefinitionInputSchema.parse({
    id: readFlag(args, "--id"),
    name: requireValue(readFlag(args, "--name"), "--name value"),
    description: readFlag(args, "--description"),
    status: readFlag(args, "--status"),
    mode: readFlag(args, "--mode"),
    trigger: {
      type: triggerType,
      config: {}
    },
    workflowTemplateId: readFlag(args, "--workflow-template-id"),
    request,
    worker: {
      provider: readFlag(args, "--worker-provider"),
      model: readFlag(args, "--worker-model")
    },
    repoPath: readFlag(args, "--repo-path") ?? process.cwd(),
    verifierCommand: parseVerifierCommand(readFlag(args, "--verifier-command") ?? "[\"node\",\"-e\",\"process.exit(0)\"]"),
    requestExternalWrite: args.includes("--request-external-write"),
    approvalPolicyClass: readFlag(args, "--approval-policy-class")
  });
}

async function parseSetSecretInput(args: string[]): Promise<Record<string, unknown>> {
  const inputFlagIndex = args.indexOf("--input");
  if (inputFlagIndex !== -1) {
    const filePath = requireValue(args[inputFlagIndex + 1], "--input value");
    const raw = await fs.readFile(path.resolve(filePath), "utf8");
    return setSecretInputSchema.parse(JSON.parse(raw));
  }

  const valueFile = readFlag(args, "--value-file");
  const value = valueFile ? await fs.readFile(path.resolve(valueFile), "utf8") : readFlag(args, "--value");

  return setSecretInputSchema.parse({
    id: readFlag(args, "--id"),
    name: requireValue(readFlag(args, "--name"), "--name value"),
    kind: requireValue(readFlag(args, "--kind"), "--kind value"),
    provider: readFlag(args, "--provider"),
    description: readFlag(args, "--description"),
    value: requireValue(value, "--value or --value-file value"),
    metadata: {
      envVar: readFlag(args, "--env-var")
    }
  });
}

async function parseAudioTranscriptionInput(args: string[]): Promise<Record<string, unknown>> {
  const transcriptFile = readFlag(args, "--transcript-file");
  return audioTranscriptionInputSchema.parse({
    audioPath: readFlag(args, "--audio-path"),
    transcript: transcriptFile ? await fs.readFile(path.resolve(transcriptFile), "utf8") : readFlag(args, "--transcript"),
    language: readFlag(args, "--language"),
    provider: readFlag(args, "--provider"),
    metadata: {
      source: "cli"
    }
  });
}

async function parseAgentProfileChangeInput(args: string[]): Promise<Record<string, unknown>> {
  const inputFlagIndex = args.indexOf("--input");
  if (inputFlagIndex !== -1) {
    const filePath = requireValue(args[inputFlagIndex + 1], "--input value");
    const raw = await fs.readFile(path.resolve(filePath), "utf8");
    return createAgentProfileChangeInputSchema.parse(JSON.parse(raw));
  }

  return createAgentProfileChangeInputSchema.parse({
    targetProfileId: readFlag(args, "--target-profile-id"),
    requestedBy: readFlag(args, "--requested-by"),
    reason: requireValue(readFlag(args, "--reason"), "--reason value"),
    proposedProfile: {
      id: readFlag(args, "--profile-id"),
      role: requireValue(readFlag(args, "--role"), "--role value"),
      label: requireValue(readFlag(args, "--label"), "--label value"),
      description: readFlag(args, "--description"),
      status: readFlag(args, "--profile-status"),
      version: readFlag(args, "--version"),
      workflowTemplateId: readFlag(args, "--workflow-template-id"),
      provider: readFlag(args, "--provider"),
      model: readFlag(args, "--model"),
      promptProfile: readFlag(args, "--prompt-profile"),
      toolAllowlist: splitCsv(readFlag(args, "--tool-allowlist")),
      approvalPolicyClass: readFlag(args, "--approval-policy-class"),
      skillIds: splitCsv(readFlag(args, "--skill-ids")),
      allowedPolicyClasses: splitCsv(readFlag(args, "--allowed-policy-classes")),
      metadata: {}
    }
  });
}

async function parseCreateRunInput(args: string[]): Promise<CreateRunInput> {
  const inputFlagIndex = args.indexOf("--input");

  if (inputFlagIndex !== -1) {
    const filePath = requireValue(args[inputFlagIndex + 1], "--input value");
    const raw = await fs.readFile(path.resolve(filePath), "utf8");
    return createRunInputSchema.parse(JSON.parse(raw));
  }

  const goal = readFlag(args, "--goal");
  const repoPath = readFlag(args, "--repo-path") ?? process.cwd();
  const verifierCommandRaw = readFlag(args, "--verifier-command");

  if (!goal || !verifierCommandRaw) {
    throw new Error("create-run requires --input or both --goal and --verifier-command.");
  }

  return createRunInputSchema.parse({
    workflowTemplateId: readFlag(args, "--workflow-template-id") ?? "coding-implementation",
    worker: {
      provider: readFlag(args, "--worker-provider"),
      model: readFlag(args, "--worker-model")
    },
    goal,
    repoPath,
    verifier: {
      command: parseVerifierCommand(verifierCommandRaw)
    },
    requestExternalWrite: args.includes("--request-external-write")
  });
}

function parseAddTaskGuidanceInput(args: string[]): AddTaskGuidanceInput {
  return addTaskGuidanceInputSchema.parse({
    instruction: requireValue(readFlag(args, "--instruction"), "--instruction value"),
    source: readFlag(args, "--source")
  });
}

function parseModelRoutingPreviewInput(args: string[]): ModelRoutingPreviewInput {
  return modelRoutingPreviewInputSchema.parse({
    role: readFlag(args, "--role"),
    workflowTemplateId: readFlag(args, "--workflow-template-id"),
    provider: readFlag(args, "--provider"),
    model: readFlag(args, "--model"),
    privacy: readFlag(args, "--privacy"),
    taskKind: readFlag(args, "--task-kind"),
    requiresStructuredOutput: args.includes("--structured-output") ? true : undefined
  });
}

function parseModelRoutingPolicyInput(args: string[]): Record<string, unknown> {
  const fallbackProviders = readFlag(args, "--fallback-providers");
  return modelRoutingPolicyInputSchema.parse({
    id: readFlag(args, "--id"),
    status: readFlag(args, "--status"),
    role: readFlag(args, "--role"),
    workflowTemplateId: readFlag(args, "--workflow-template-id"),
    taskKind: readFlag(args, "--task-kind"),
    privacy: readFlag(args, "--privacy"),
    preferredProvider: requireValue(readFlag(args, "--preferred-provider"), "--preferred-provider value"),
    preferredModel: readFlag(args, "--preferred-model"),
    fallbackProviders: fallbackProviders ? fallbackProviders.split(",").map((provider) => provider.trim()).filter(Boolean) : undefined,
    requiresApprovalForRemote: args.includes("--no-approval-for-remote")
      ? false
      : args.includes("--approval-for-remote")
        ? true
        : undefined,
    rationale: requireValue(readFlag(args, "--rationale"), "--rationale value")
  });
}

function parseVerifierCommand(raw: string): string[] {
  const parsed = JSON.parse(raw);

  if (!Array.isArray(parsed) || parsed.length === 0 || parsed.some((item) => typeof item !== "string")) {
    throw new Error("Verifier command must be a non-empty JSON string array.");
  }

  return parsed;
}

function splitCsv(value: string | undefined): string[] | undefined {
  return value ? value.split(",").map((item) => item.trim()).filter(Boolean) : undefined;
}

function readFlag(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  if (index === -1) {
    return undefined;
  }

  return args[index + 1];
}

function requireValue(value: string | undefined, label: string): string {
  if (!value) {
    throw new Error(`Missing ${label}.`);
  }

  return value;
}

function writeJson(payload: unknown): void {
  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
}

function printHelp(): void {
  process.stdout.write(
    [
      "Usage:",
      "  create-run --input examples/coding-run-input.json",
      "  create-run --input examples/research-run-input.json",
      "  create-run --goal \"...\" --verifier-command '[\"node\",\"-e\",\"process.exit(0)\"]'",
      "  create-run --workflow-template-id research-memo --goal \"...\" --verifier-command '[\"node\",\"-e\",\"process.exit(0)\"]'",
      "  create-run --workflow-template-id research-memo --worker-provider ollama --worker-model qwen3-coder:480b-cloud --goal \"...\" --verifier-command '[\"node\",\"-e\",\"process.exit(0)\"]'",
      "  create-coordinator-run --request \"...\"",
      "  get-delegation-plan <run-id>",
      "  list-task-sessions <run-id>",
      "  get-task-session <task-session-id>",
      "  add-task-guidance <task-session-id> --instruction \"...\"",
      "  coordinator-report <run-id>",
      "  command-center",
      "  run-workspace <run-id>",
      "  artifact-index <run-id>",
      "  approval-queue",
      "  set-secret --name \"OpenAI\" --kind provider-api-key --provider openai --value-file ./secret.txt [--env-var OPENAI_API_KEY]",
      "  list-secrets [--kind provider-api-key] [--provider openai]",
      "  get-secret <secret-id>",
      "  check-secret <secret-id>",
      "  check-secrets [--status present]",
      "  delete-secret <secret-id>",
      "  create-automation --name \"...\" --request \"...\" [--workflow-template-id provider-smoke]",
      "  create-automation --input automation.json",
      "  list-automations [--status enabled]",
      "  get-automation <automation-id>",
      "  enable-automation <automation-id>",
      "  disable-automation <automation-id>",
      "  pause-automation <automation-id>",
      "  preview-automation <automation-id>",
      "  trigger-automation <automation-id>",
      "  conversation-summary <conversation-id>",
      "  get-conversation-summary <conversation-id>",
      "  list-memory-candidates [--status candidate] [--conversation-id <conversation-id>]",
      "  promote-memory-candidate <memory-candidate-id>",
      "  reject-memory-candidate <memory-candidate-id>",
      "  memory-context-preview [--conversation-id <conversation-id>] [--run-id <run-id>]",
      "  create-memory-review [--conversation-id <conversation-id>] [--archive-stale]",
      "  run-memory-maintenance [--conversation-id <conversation-id>] [--archive-stale] [--promote-high-confidence]",
      "  list-memory-reviews",
      "  get-memory-review <memory-review-id>",
      "  transcribe-audio <audio-session-id> [--audio-path ./note.wav] [--transcript-file transcript.txt]",
      "  model-catalog",
      "  model-routing-preview [--role <role>] [--task-kind coding] [--privacy local-only]",
      "  list-model-routing-policies [--status active]",
      "  get-model-routing-policy <policy-id>",
      "  upsert-model-routing-policy --preferred-provider <provider> --rationale \"...\" [--role <role>]",
      "  backup-manifest [output-json-path]",
      "  verify-restore [data-dir] [--manifest backup-manifest.json]",
      "  get-run <run-id>",
      "  agent-client-contract",
      "  list-runs",
      "  list-tools",
      "  list-agent-profiles",
      "  get-agent-profile <agent-profile-id>",
      "  create-agent-profile-change --input profile-change.json",
      "  create-agent-profile-change --role <role> --label <label> --reason \"...\"",
      "  list-agent-profile-changes [--status pending]",
      "  get-agent-profile-change <change-id>",
      "  approve-agent-profile-change <change-id> [--reviewer-note \"...\"]",
      "  reject-agent-profile-change <change-id> [--reviewer-note \"...\"]",
      "  list-skills",
      "  pause-run <run-id>",
      "  resume-run <run-id>",
      "  cancel-run <run-id>",
      "  approve-checkpoint <approval-id> [--reviewer-note \"...\"]",
      "  reject-checkpoint <approval-id> [--reviewer-note \"...\"]",
      "  get-timeline <run-id>",
      "  audit-view <run-id>",
      "  replay-packet <run-id> [output-json-path]",
      "  replay-from-packet <replay-packet-json-path> --dry-run",
      "  export-audit <run-id> [output-json-path]",
      "  list-artifacts <run-id>",
      "  run-worker-cycle [run-id]"
    ].join("\n")
  );
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
