import { makeId } from "../shared/id";
import { nowIso } from "../shared/time";
import {
  ApprovalEvidence,
  ApprovalCheckpoint,
  PolicyActionClass,
  PolicyDecision,
  PolicyDomain,
  PolicyRiskLevel,
  RunRecord
} from "../shared/types";

interface PolicyDefinition {
  actionClass: PolicyActionClass;
  domain: PolicyDomain;
  riskLevel: PolicyRiskLevel;
  requiresApproval: boolean;
  auditRequired: boolean;
  implemented: boolean;
  allowed: boolean;
  reason: string;
}

export interface PolicyEvaluationContext {
  target?: string;
  summary?: string;
  workflowTemplateId?: string;
  taskId?: string;
}

export interface ApprovalCheckpointInput {
  run: RunRecord;
  decision: PolicyDecision;
  evidence: ApprovalEvidence;
  requestedBy?: string;
}

const READ_ONLY_ACTIONS = [
  "filesystem-read",
  "repo-read",
  "repo-diff",
  "repo-check",
  "browser-read",
  "web-search",
  "web-fetch",
  "citation-read",
  "external-read",
  "data-transform",
  "workflow-control",
  "knowledge-read"
] as const;

const POLICY_DEFINITIONS: Record<string, PolicyDefinition> = {
  ...Object.fromEntries(
    READ_ONLY_ACTIONS.map((actionType) => [
      actionType,
      {
        actionClass: "read-only",
        domain: "read",
        riskLevel: "low",
        requiresApproval: false,
        auditRequired: false,
        implemented: true,
        allowed: true,
        reason: "Read-only inspection is allowed in the local runtime."
      } satisfies PolicyDefinition
    ])
  ),
  "workspace-write": {
    actionClass: "write-to-workspace",
    domain: "workspace",
    riskLevel: "medium",
    requiresApproval: false,
    auditRequired: true,
    implemented: true,
    allowed: true,
    reason: "Writes inside the isolated run workspace are allowed and audited."
  },
  "knowledge-write": {
    actionClass: "write-to-workspace",
    domain: "workspace",
    riskLevel: "medium",
    requiresApproval: false,
    auditRequired: true,
    implemented: true,
    allowed: true,
    reason: "Writes to the local knowledge store are allowed and audited."
  },
  "verifier-command": {
    actionClass: "read-only",
    domain: "read",
    riskLevel: "low",
    requiresApproval: false,
    auditRequired: true,
    implemented: true,
    allowed: true,
    reason: "Deterministic verifier commands are allowed in the local runtime."
  },
  "model-inference": {
    actionClass: "read-only",
    domain: "model",
    riskLevel: "medium",
    requiresApproval: false,
    auditRequired: true,
    implemented: true,
    allowed: true,
    reason: "Model inference is allowed in the harness runtime and recorded in traces."
  },
  "model:image-generate": {
    actionClass: "write-to-workspace",
    domain: "model",
    riskLevel: "medium",
    requiresApproval: false,
    auditRequired: true,
    implemented: true,
    allowed: true,
    reason: "Image generation is allowed when routed through a configured adapter and saved as an audited workspace artifact."
  },
  "model:presentation-generate": {
    actionClass: "write-to-workspace",
    domain: "model",
    riskLevel: "medium",
    requiresApproval: false,
    auditRequired: true,
    implemented: true,
    allowed: true,
    reason: "Presentation generation is allowed when routed through a configured adapter and saved as an audited workspace artifact."
  },
  "external-write": {
    actionClass: "external-write-requires-approval",
    domain: "external",
    riskLevel: "high",
    requiresApproval: true,
    auditRequired: true,
    implemented: true,
    allowed: true,
    reason: "External writes are high-risk and require explicit approval in v1."
  },
  "report-nda-clearance": {
    actionClass: "external-write-requires-approval",
    domain: "external",
    riskLevel: "high",
    requiresApproval: true,
    auditRequired: true,
    implemented: true,
    allowed: true,
    reason: "NDA-restricted report automation must wait for human clearance before source acquisition or inspection."
  },
  "source-quarantine-escalation": {
    actionClass: "external-write-requires-approval",
    domain: "external",
    riskLevel: "high",
    requiresApproval: true,
    auditRequired: true,
    implemented: true,
    allowed: true,
    reason: "Risky source quarantine findings require human review before source is trusted by downstream workflows."
  },
  "database-production-access": {
    actionClass: "external-write-requires-approval",
    domain: "external",
    riskLevel: "high",
    requiresApproval: true,
    auditRequired: true,
    implemented: true,
    allowed: true,
    reason: "Production live database access requires human approval before report workflows may continue."
  },
  "repo-write": {
    actionClass: "repo-write-requires-approval",
    domain: "repo",
    riskLevel: "high",
    requiresApproval: true,
    auditRequired: true,
    implemented: true,
    allowed: true,
    reason: "Repository writes are high-risk and require exact patch-bundle approval before files are mutated."
  },
  "self-development": {
    actionClass: "self-extension-requires-approval",
    domain: "self-extension",
    riskLevel: "critical",
    requiresApproval: true,
    auditRequired: true,
    implemented: true,
    allowed: true,
    reason: "Aegis self-development requires human start approval; repo mutation requires exact human-approved patch-bundle approval."
  },
  "network-change": {
    actionClass: "network-device-requires-approval",
    domain: "network-device",
    riskLevel: "critical",
    requiresApproval: true,
    auditRequired: true,
    implemented: false,
    allowed: false,
    reason: "Network mutation is a future high-risk capability and is blocked until a dedicated connector, verifier, approval, and audit path exist."
  },
  "device-control": {
    actionClass: "network-device-requires-approval",
    domain: "network-device",
    riskLevel: "critical",
    requiresApproval: true,
    auditRequired: true,
    implemented: false,
    allowed: false,
    reason: "Device control is a future high-risk capability and is blocked until a dedicated connector, verifier, approval, and audit path exist."
  },
  purchase: {
    actionClass: "purchase-requires-approval",
    domain: "purchase",
    riskLevel: "critical",
    requiresApproval: true,
    auditRequired: true,
    implemented: false,
    allowed: false,
    reason: "Purchases are a future high-risk capability and are blocked until a dedicated connector, spending policy, approval, and audit path exist."
  },
  trade: {
    actionClass: "trade-requires-approval",
    domain: "trade",
    riskLevel: "critical",
    requiresApproval: true,
    auditRequired: true,
    implemented: false,
    allowed: false,
    reason: "Trades are a future high-risk capability and are blocked until a dedicated connector, financial policy, approval, and audit path exist."
  },
  "tax-advice": {
    actionClass: "tax-advice-requires-approval",
    domain: "tax",
    riskLevel: "critical",
    requiresApproval: true,
    auditRequired: true,
    implemented: false,
    allowed: false,
    reason: "Tax advice or filing actions are future high-risk capabilities and are blocked until a dedicated policy, approval, and audit path exist."
  },
  "self-extension": {
    actionClass: "self-extension-requires-approval",
    domain: "self-extension",
    riskLevel: "critical",
    requiresApproval: true,
    auditRequired: true,
    implemented: false,
    allowed: false,
    reason: "Self-extension is a future high-risk capability and is blocked until plugin installation, code generation, approval, and audit policy are explicit."
  }
};

export class PolicyEngine {
  public evaluate(actionType: string, _context: PolicyEvaluationContext = {}): PolicyDecision {
    const definition = POLICY_DEFINITIONS[actionType];

    if (!definition) {
      return {
        actionClass: "forbidden",
        actionType,
        domain: "unknown",
        riskLevel: "critical",
        requiresApproval: false,
        auditRequired: true,
        implemented: false,
        allowed: false,
        reason: `Unsupported action type: ${actionType}.`
      };
    }

    return {
      actionType,
      ...definition
    };
  }

  public createApprovalCheckpoint(input: ApprovalCheckpointInput): ApprovalCheckpoint {
    const timestamp = nowIso();

    return {
      id: makeId("approval"),
      runId: input.run.id,
      actionType: input.decision.actionType,
      actionClass: input.decision.actionClass,
      riskLevel: input.decision.riskLevel,
      reason: input.decision.reason,
      evidence: {
        ...input.evidence,
        policy: this.toAuditPayload(input.decision)
      },
      policyDecision: input.decision,
      status: "pending",
      timestamps: {
        requestedAt: timestamp,
        requestedBy: input.requestedBy ?? "policy"
      }
    };
  }

  public toAuditPayload(decision: PolicyDecision, context: PolicyEvaluationContext = {}): Record<string, unknown> {
    return {
      actionType: decision.actionType,
      actionClass: decision.actionClass,
      domain: decision.domain,
      riskLevel: decision.riskLevel,
      requiresApproval: decision.requiresApproval,
      auditRequired: decision.auditRequired,
      implemented: decision.implemented,
      allowed: decision.allowed,
      reason: decision.reason,
      ...context
    };
  }
}

export function createPolicyEngine(): PolicyEngine {
  return new PolicyEngine();
}
