import type { AppleDeveloperToolRuntime } from "../connectors/apple-developer";
import { registerOAuthApiTools } from "../connectors/oauth-api-tools";
import type { ChildRunStatus } from "../report-automation";
import { CommandVerifier } from "../verifiers";
import { registerAgentTools } from "./agent-tools";
import { registerAppleDeveloperTools } from "./apple-developer-tools";
import { registerBrowserCaptureTools } from "./browser-capture-tools";
import { registerCodeTools } from "./code-tools";
import { registerFlowDataTools } from "./flow-data-tools";
import { registerKnowledgeTools } from "./knowledge-tools";
import { registerMediaResearchAssetTools } from "./media-research-asset-tools";
import { registerNetworkUtilityTools } from "./network-utility-tools";
import {
  registerEmailCoordinatorTools,
  registerNotificationGmailTools,
  type CoordinatorQueueFromRequestInput,
  type CoordinatorQueueFromRequestOutput
} from "./notification-email-tools";
import { registerRepoTools } from "./repo-tools";
import { registerReportOrchestrationTools } from "./report-orchestration-tools";
import { registerResearchSourceTools } from "./research-source-tools";
import { registerRuntimeVerifierTools } from "./runtime-verifier-tools";
import { inferToolRuntimeIsolation } from "./runtime-isolation-policy";
import { registerSecurityTools } from "./security-tools";
import { registerSourceSetupTools } from "./source-setup-tools";
import { registerStoreArtifactTools } from "./store-artifact-tools";
import { registerTriggerReportOpsTools, registerReportOpsWorkerTools } from "./trigger-reportops-tools";
import { registerWebCitationTools } from "./web-citation-tools";
import { RunRecord, TaskContract } from "../shared/types";
import { WorkspaceManager } from "../workspace";

export type {
  GitHubApiRequestInput,
  GitHubApiRequestOutput,
  OAuthApiApprovalPreview
} from "../connectors/oauth-api-tools";

export interface ToolManifest<Input = unknown, Output = unknown> {
  id: string;
  actionType: string;
  requiredAllowlist: string[];
  description: string;
  visibility?: "standard" | "advanced";
  riskLevel?: "low" | "medium" | "high" | "critical";
  safety?: {
    genericConnectorRequest?: boolean;
    requiresApprovalPreview?: boolean;
    typedAlternative?: string;
  };
  runtimeIsolation?: ToolRuntimeIsolation;
  target(input: Input, context: ToolHandlerContext): string;
  preApprovalValidate?(input: Input, context: ToolHandlerContext): void | Promise<void>;
  describeResult?(result: Output): string;
  handler(input: Input, context: ToolHandlerContext): Promise<Output>;
}

export interface ToolRuntimeIsolation {
  boundary: "local-process" | "workspace" | "network" | "external-service" | "none";
  networkEgress: "none" | "local-only" | "operator-configured" | "external-service" | "connector-api";
  filesystem: "none" | "repo-read" | "repo-write" | "workspace-artifacts" | "repo-and-workspace" | "source-package";
  secrets: "none" | "oauth-token" | "secret-registry" | "provider-credential";
  subprocess: "none" | "bounded-host-command" | "container";
  notes?: string[];
}

export interface ToolHandlerContext {
  run: RunRecord;
  task: TaskContract;
  workspace: WorkspaceManager;
  verifier: CommandVerifier;
  oauth?: OAuthToolRuntime;
  appleDeveloper?: AppleDeveloperToolRuntime;
  coordinator?: CoordinatorToolRuntime;
  secrets?: SecretToolRuntime;
  state?: ToolStateRuntime;
  signal?: AbortSignal;
}

export interface OAuthToolRuntime {
  getAccessToken(accountId: string, requiredScopes?: string[]): Promise<string>;
  getAppAccessToken?(connectorId: string, requiredScopes?: string[]): Promise<string>;
  getAccountMetadata?(accountId: string): Promise<Record<string, unknown>>;
}

export interface CoordinatorToolRuntime {
  queueFromRequest(input: CoordinatorQueueFromRequestInput & { repoPath: string }): Promise<CoordinatorQueueFromRequestOutput>;
  queueWorkflowRun?(input: CoordinatorQueueFromRequestInput & { repoPath: string }): Promise<CoordinatorQueueFromRequestOutput>;
  getRunStatus?(runId: string): Promise<ChildRunStatus>;
  readRunArtifact?(runId: string, artifactPath: string): Promise<unknown>;
}

export interface SecretToolRuntime {
  readSecret(id: string): Promise<string>;
}

export interface ToolStateRuntime {
  get(namespace: string, key: string): Promise<unknown | undefined>;
  set(namespace: string, key: string, value: unknown): Promise<void>;
}

export interface RegisteredTool {
  id: string;
  actionType: string;
  requiredAllowlist: string[];
  description: string;
  visibility?: "standard" | "advanced";
  riskLevel?: "low" | "medium" | "high" | "critical";
  safety?: {
    genericConnectorRequest?: boolean;
    requiresApprovalPreview?: boolean;
    typedAlternative?: string;
  };
  runtimeIsolation: ToolRuntimeIsolation;
}

export type RegisteredToolManifest<Input = unknown, Output = unknown> = ToolManifest<Input, Output> & {
  runtimeIsolation: ToolRuntimeIsolation;
};

export type { RepoWriteEdit } from "./repo-tools";
export type {
  AgentMemoryWriteInput,
  AgentReviewInput,
  AgentTaskSpecInput,
  AgentTaskSpecOutput
} from "./agent-tools";
export type {
  CodeCommandInput,
  CodeCommandOutput,
  CodeGeneratePatchInput,
  CodeGeneratePatchOutput,
  CodeRunInput,
  CodeRunOutput
} from "./code-tools";
export type {
  DataDedupeInput,
  DataDedupeOutput,
  DataExtractJsonInput,
  DataExtractJsonOutput,
  DataJqInput,
  DataJqOutput,
  DataJsonPathInput,
  DataJsonPathOutput,
  DataMapInput,
  DataMapOutput,
  DataSortFilterInput,
  DataSortFilterOutput,
  DataTemplateInput,
  DataTemplateOutput,
  DataValidateSchemaInput,
  DataValidateSchemaOutput,
  FlowBranchInput,
  FlowBranchOutput,
  FlowDelayInput,
  FlowDelayOutput,
  FlowFilterInput,
  FlowFilterOutput,
  FlowFormatOutputInput,
  FlowFormatOutputOutput,
  FlowLoopInput,
  FlowLoopOutput,
  FlowManualApprovalInput,
  FlowManualApprovalOutput,
  FlowMergeInput,
  FlowMergeOutput,
  FlowRetryInput,
  FlowRetryOutput,
  JsonSchemaLike,
  JsonSchemaPrimitiveType,
  PrimitiveCondition,
  PrimitiveConditionOperator
} from "./flow-data-tools";
export type {
  FormEncodeInput,
  FormEncodeOutput,
  HttpRequestInput,
  HttpRequestOutput,
  UrlParseInput,
  UrlParseOutput,
  WebhookNotificationInput,
  WebhookNotificationOutput,
  WebhookResponseInput,
  WebhookResponseOutput,
  WebhookVerifySignatureInput,
  WebhookVerifySignatureOutput
} from "./network-utility-tools";
export type {
  SecurityCorsCheckInput,
  SecurityCorsCheckOutput,
  SecurityHeaderCheckInput,
  SecurityHeaderCheckOutput,
  SecurityHttpProbeInput,
  SecurityHttpProbeOutput,
  SecuritySecretScanInput,
  SecuritySecretScanOutput,
  SecurityScopeValidateInput,
  SecurityScopeValidateOutput
} from "./security-tools";
export type {
  ArtifactAppendInput,
  ArtifactAppendOutput,
  ArtifactConvertInput,
  ArtifactConvertOutput,
  ArtifactReadInput,
  ArtifactReadOutput,
  ArtifactWriteInput,
  ArtifactWriteOutput,
  StoreDeleteInput,
  StoreDeleteOutput,
  StoreGetInput,
  StoreGetOutput,
  StoreListInput,
  StoreListOutput,
  StoreSetInput,
  StoreSetOutput
} from "./store-artifact-tools";
export type {
  CitationRecord,
  WebDocument,
  WebSearchResult
} from "./web-citation-tools";
export type {
  MediaGenerateImageInput,
  MediaGenerateImageOutput,
  MediaGeneratePresentationInput,
  MediaGeneratePresentationOutput,
  ResearchAssetCreateInput,
  ResearchAssetCreateOutput
} from "./media-research-asset-tools";
export type {
  CoordinatorQueueFromRequestInput,
  CoordinatorQueueFromRequestOutput,
  DashboardNotificationInput,
  DashboardNotificationOutput,
  EmailDraftNotificationInput,
  EmailDraftNotificationOutput,
  EmailParseWorkRequestInput,
  EmailParseWorkRequestOutput,
  GmailCreateDraftInput,
  GmailCreateDraftOutput,
  GmailMarkProcessedInput,
  GmailMarkProcessedOutput,
  GmailMessageSummary,
  GmailProcessedCheckInput,
  GmailProcessedCheckOutput,
  GmailReadMessageInput,
  GmailReadMessageOutput,
  GmailSearchMessagesInput,
  GmailSearchMessagesOutput,
  SummaryNotificationInput,
  SummaryNotificationOutput,
  SystemNotificationInput,
  SystemNotificationOutput
} from "./notification-email-tools";
export type {
  TriggerFileWatchInput,
  TriggerFileWatchOutput,
  TriggerGitChangeInput,
  TriggerGitChangeOutput,
  TriggerManualChatInput,
  TriggerManualChatOutput,
  TriggerManualRunInput,
  TriggerManualRunOutput,
  TriggerProviderHealthInput,
  TriggerProviderHealthOutput,
  TriggerScheduleInput,
  TriggerScheduleOutput,
  TriggerWebhookInput,
  TriggerWebhookOutput,
  ReportOpsWorkerToolInput,
  ReportOpsWorkerToolOutput
} from "./trigger-reportops-tools";
export type {
  DatabaseIntakeReviewInput,
  DatabaseIntakeReviewOutput,
  DatabaseSchemaInspectInput,
  DatabaseSchemaInspectOutput,
  QualityPreflightInspectInput,
  QualityPreflightInspectOutput,
  SandboxPlanToolInput,
  SandboxPlanToolOutput,
  SandboxRunToolInput,
  SandboxRunToolOutput,
  SourceAcquireInput,
  SourceAcquireOutput,
  SourceManifestInput,
  SourceManifestOutput,
  SourceQuarantineInspectInput,
  SourceQuarantineInspectOutput
} from "./source-setup-tools";
export type {
  ReportCollectSectionsInput,
  ReportCollectSectionsOutput,
  ReportDeliveryDraftInput,
  ReportDeliveryDraftOutput,
  ReportQueueSectionsInput,
  ReportQueueSectionsOutput,
  ReportRenderInput,
  ReportRenderOutput,
  ReportResolveProfileInput,
  ReportResolveProfileOutput,
  ReportOpsMeasurementRouterInput,
  ReportOpsMeasurementRouterOutput
} from "./report-orchestration-tools";

export type {
  ResearchAnalyzeVisualInput,
  ResearchAnalyzeVisualOutput,
  ResearchClassifyVisualInput,
  ResearchClassifyVisualOutput,
  ResearchExtractVisualsInput,
  ResearchExtractVisualsOutput,
  ResearchIngestSourceInput,
  ResearchIngestSourceOutput
} from "./research-source-tools";

export type {
  BrowserCaptureInput,
  BrowserCaptureOutput,
  BrowserCaptureUxSignals,
  BrowserCaptureViewportResult,
  BrowserFollowLinksOptions,
  BrowserInteractionResult,
  BrowserInteractionStep
} from "./browser-capture-tools";
export type {
  RuntimeVerifierCommandInput,
  RuntimeVerifierCommandStep,
  RuntimeVerifierHttpProbeInput,
  RuntimeVerifierHttpProbeStep,
  RuntimeVerifierStep,
  RuntimeVerifyLocalAppInput,
  RuntimeVerifyLocalAppOutput
} from "./runtime-verifier-tools";

export class ToolRegistry {
  private readonly tools = new Map<string, ToolManifest<any, any>>();

  public register<Input, Output>(tool: ToolManifest<Input, Output>): void {
    this.tools.set(tool.id, tool);
  }

  public get<Input, Output>(id: string): RegisteredToolManifest<Input, Output> {
    const tool = this.tools.get(id);

    if (!tool) {
      throw new Error(`Unknown tool: ${id}`);
    }

    return materializeRegisteredToolManifest(tool) as RegisteredToolManifest<Input, Output>;
  }

  public list(): RegisteredTool[] {
    return Array.from(this.tools.values())
      .map((tool) => ({
        id: tool.id,
        actionType: tool.actionType,
        requiredAllowlist: tool.requiredAllowlist,
        description: tool.description,
        visibility: tool.visibility,
        riskLevel: tool.riskLevel,
        safety: tool.safety,
        runtimeIsolation: materializeRegisteredToolManifest(tool).runtimeIsolation
      }))
      .sort((left, right) => left.id.localeCompare(right.id));
  }
}

function materializeRegisteredToolManifest<Input, Output>(tool: ToolManifest<Input, Output>): RegisteredToolManifest<Input, Output> {
  return {
    ...tool,
    runtimeIsolation: tool.runtimeIsolation ?? inferToolRuntimeIsolation(tool)
  };
}

export function createToolRegistry(): ToolRegistry {
  const registry = new ToolRegistry();

  registerRepoTools(registry);

  registerBrowserCaptureTools(registry);

  registerRuntimeVerifierTools(registry);

  registerTriggerReportOpsTools(registry);

  registerKnowledgeTools(registry);

  registerFlowDataTools(registry);

  registerSourceSetupTools(registry);

  registerReportOrchestrationTools(registry);

  registerStoreArtifactTools(registry);

  registerMediaResearchAssetTools(registry);

  registerResearchSourceTools(registry);

  registerNetworkUtilityTools(registry);

  registerReportOpsWorkerTools(registry);

  registerSecurityTools(registry);

  registerNotificationGmailTools(registry);

  registerOAuthApiTools(registry);

  registerAppleDeveloperTools(registry);

  registerEmailCoordinatorTools(registry);

  registerCodeTools(registry);

  registerAgentTools(registry);

  registerWebCitationTools(registry);

  return registry;
}
