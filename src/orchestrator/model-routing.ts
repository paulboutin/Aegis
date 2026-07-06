import {
  AgentProfileRecord,
  ModelCatalogEntry,
  ModelRoutingDecision,
  ModelRoutingPolicy,
  ModelRoutingPreview,
  ModelRoutingPreviewInput,
  WorkerProvider
} from "../shared/types";
import { modelRoutingPreviewInputSchema } from "../shared/contracts";

interface ModelRoutingServiceDependencies {
  listAgentProfiles: (filters?: { status?: string }) => AgentProfileRecord[];
  listModelRoutingPolicies: (filters?: { status?: string }) => ModelRoutingPolicy[];
  hasProviderSecret: (provider: WorkerProvider) => boolean;
}

export class ModelRoutingService {
  public constructor(private readonly dependencies: ModelRoutingServiceDependencies) {}

  public getModelCatalog(): ModelCatalogEntry[] {
    return buildModelCatalog(this.dependencies.listAgentProfiles({ status: "active" }));
  }

  public previewModelRouting(input: ModelRoutingPreviewInput = {}): ModelRoutingPreview {
    const parsed = modelRoutingPreviewInputSchema.parse(input);
    let catalog = this.getModelCatalog();
    if (
      parsed.provider &&
      parsed.model &&
      !catalog.some((entry) => entry.provider === parsed.provider && (entry.model === parsed.model || entry.model.endsWith(`/${parsed.model}`)))
    ) {
      catalog = [
        ...catalog,
        {
          provider: parsed.provider,
          model: parsed.model,
          status: "available",
          source: "static",
          execution: parsed.provider === "ollama" ? "http-local" : "cli",
          privacy: parsed.provider === "ollama" ? "local" : "remote",
          capabilities: inferModelCapabilities(parsed.provider, parsed.model),
          recommendedFor: [],
          defaultForRoles: [],
          notes: ["Request-declared provider/model entry; capabilities inferred from generic model descriptors."]
        }
      ];
    }
    const role = parsed.role ?? inferRoutingRole(parsed);
    const policy = findMatchingRoutingPolicy(this.dependencies.listModelRoutingPolicies({ status: "active" }), {
      ...parsed,
      role
    });
    const preferredProvider = parsed.provider ?? policy?.preferredProvider ?? inferPreferredProvider(parsed);
    const preferredModel = parsed.model ?? policy?.preferredModel;
    const requiredCapabilities = normalizedRequiredModelCapabilities(parsed);
    const roleCatalog = catalog.filter((entry) => entry.defaultForRoles.includes(role) || entry.recommendedFor.includes(role));
    const providerCatalog = catalog.filter((entry) => entry.provider === preferredProvider);
    const capabilityCatalog = requiredCapabilities.length > 0
      ? catalog.filter((entry) => modelCatalogEntryHasCapabilities(entry, requiredCapabilities))
      : catalog;
    const providerCapabilityCatalog = providerCatalog.filter((entry) => modelCatalogEntryHasCapabilities(entry, requiredCapabilities));
    const roleCapabilityCatalog = roleCatalog.filter((entry) => modelCatalogEntryHasCapabilities(entry, requiredCapabilities));
    const candidatePool = providerCapabilityCatalog.length > 0
      ? providerCapabilityCatalog
      : roleCapabilityCatalog.length > 0
        ? roleCapabilityCatalog
        : capabilityCatalog.length > 0
          ? capabilityCatalog
          : providerCatalog.length > 0
            ? providerCatalog
            : roleCatalog.length > 0
              ? roleCatalog
              : catalog;
    const selected =
      (preferredModel
        ? candidatePool.find((entry) => entry.model === preferredModel || entry.model.endsWith(`/${preferredModel}`))
        : undefined) ??
      candidatePool.find((entry) => entry.defaultForRoles.includes(role)) ??
      candidatePool[0] ??
      catalog[0];

    if (!selected) {
      throw new Error("Model catalog is empty.");
    }

    const warnings: string[] = [];
    if (parsed.privacy === "local-only" && selected.privacy !== "local") {
      warnings.push(`${selected.provider}/${selected.model} is not local-only; use an Ollama/local model for strict local privacy.`);
    }
    if (parsed.requiresStructuredOutput && !selected.capabilities.includes("structured-output")) {
      warnings.push(`${selected.provider}/${selected.model} does not advertise structured-output reliability.`);
    }
    const missingCapabilities = requiredCapabilities.filter((capability) => !selected.capabilities.includes(capability));
    if (missingCapabilities.length > 0) {
      warnings.push(`${selected.provider}/${selected.model} does not advertise required model capability/capabilities: ${missingCapabilities.join(", ")}.`);
    }
    if (parsed.provider && requiredCapabilities.length > 0 && providerCapabilityCatalog.length === 0) {
      warnings.push(`Requested provider ${parsed.provider} has no catalog entries advertising required capability/capabilities: ${requiredCapabilities.join(", ")}.`);
    }
    if (parsed.provider && providerCatalog.length === 0) {
      warnings.push(`No catalog entries exist for requested provider ${parsed.provider}.`);
    }
    if (parsed.model && selected.model !== parsed.model && !selected.model.endsWith(`/${parsed.model}`)) {
      warnings.push(`Requested model ${parsed.model} was not found; selected ${selected.model}.`);
    }
    if (policy?.requiresApprovalForRemote && selected.privacy === "remote") {
      warnings.push(`Policy ${policy.id} requires approval before remote routing for matching work.`);
    }
    if (providerUsesExternalAuth(selected.provider) && !this.dependencies.hasProviderSecret(selected.provider)) {
      warnings.push(`No local secret registry entry is present for ${selected.provider}; execution may depend on external CLI auth state.`);
    }

    const alternatives = catalog
      .filter((entry) => entry.provider !== selected.provider || entry.model !== selected.model)
      .filter((entry) => parsed.privacy !== "local-only" || entry.privacy === "local")
      .filter((entry) => requiredCapabilities.length === 0 || modelCatalogEntryHasCapabilities(entry, requiredCapabilities))
      .slice(0, 5);

    return {
      requested: parsed,
      selected,
      alternatives,
      rationale: [
        `Role resolved to ${role}.`,
        `Provider preference resolved to ${preferredProvider}.`,
        ...(policy ? [`Routing policy ${policy.id} matched: ${policy.rationale}`] : ["No active routing policy matched; default heuristic was used."]),
        selected.defaultForRoles.includes(role)
          ? `${selected.provider}/${selected.model} is a default catalog fit for ${role}.`
          : `${selected.provider}/${selected.model} is the closest available catalog fit.`
      ],
      warnings,
      policyId: policy?.id
    };
  }

  public createModelRoutingDecision(input: ModelRoutingPreviewInput): ModelRoutingDecision {
    const preview = this.previewModelRouting(input);
    return {
      requested: preview.requested,
      selectedProvider: preview.selected.provider,
      selectedModel: preview.selected.model,
      selectedCatalogEntry: preview.selected,
      policyId: preview.policyId,
      rationale: preview.rationale,
      warnings: preview.warnings,
      explicitOverride: false
    };
  }
}

export function buildModelCatalog(profiles: AgentProfileRecord[]): ModelCatalogEntry[] {
  const roleDefaults = new Map<string, string[]>();
  const profileCapabilities = new Map<string, string[]>();
  for (const profile of profiles) {
    if (profile.provider && profile.model) {
      const key = `${profile.provider}:${profile.model}`;
      roleDefaults.set(key, [...(roleDefaults.get(key) ?? []), profile.role]);
      const declaredCapabilities = profileDeclaredModelCapabilities(profile);
      if (declaredCapabilities.length > 0) {
        profileCapabilities.set(key, Array.from(new Set([...(profileCapabilities.get(key) ?? []), ...declaredCapabilities])).sort());
      }
    }
  }

  const entries: ModelCatalogEntry[] = [
    ...["gpt-5.4-mini", "gpt-5.4", "gpt-5.3-codex", "gpt-5.2", "gpt-5.3-codex-spark"].map((model) =>
      modelCatalogEntry({
        provider: "codex",
        model,
        execution: "cli",
        privacy: "remote",
        capabilities: inferModelCapabilities("codex", model, ["coding", "research", "structured-output", "tool-use", "long-context"]),
        recommendedFor: ["coordinator", "implementer", "reviewer", "researcher", "verifier", ...(modelLikelySupportsVision(model) ? ["browser-qa", "qa"] : [])],
        source: "static",
        notes: ["Codex CLI execution; useful for coding-heavy or high-reasoning specialist work."]
      })
    ),
    ...["qwen3-coder:480b-cloud", "qwen3:32b", "llama3.3:70b"].map((model) =>
      modelCatalogEntry({
        provider: "ollama",
        model,
        execution: "http-local",
        privacy: "local",
        capabilities: inferModelCapabilities("ollama", model, ["coding", "research", "structured-output", "local-execution"]),
        recommendedFor: ["provider-smoke", "researcher", "memory-curator", "automation-planner"],
        source: "fallback",
        notes: ["Ollama local API execution; preferred when privacy or local hosting matters."]
      })
    ),
    ...["opencode/big-pickle", "opencode/gpt-5-nano"].map((model) =>
      modelCatalogEntry({
        provider: "opencode-zen",
        model,
        execution: "cli",
        privacy: "remote",
        capabilities: inferModelCapabilities("opencode-zen", model, ["coding", "tool-use"]),
        recommendedFor: ["implementer", "reviewer", "provider-smoke"],
        source: "static",
        notes: ["OpenCode Zen CLI provider; catalog and execution adapter are wired."]
      })
    ),
    ...["alibaba-coding-plan/qwen3-coder-plus", "alibaba-coding-plan/qwen3-coder-next"].map((model) =>
      modelCatalogEntry({
        provider: "opencode-go",
        model,
        execution: "cli",
        privacy: "remote",
        capabilities: inferModelCapabilities("opencode-go", model, ["coding", "automation", "structured-output"]),
        recommendedFor: ["implementer", "automation-planner", "provider-smoke"],
        source: "static",
        notes: ["OpenCode Go CLI provider; useful for coding-plan style work."]
      })
    )
  ];

  const entryKeys = new Set(entries.map((entry) => `${entry.provider}:${entry.model}`));
  for (const profile of profiles) {
    if (!profile.provider || !profile.model || entryKeys.has(`${profile.provider}:${profile.model}`)) {
      continue;
    }
    entries.push(modelCatalogEntry({
      provider: profile.provider,
      model: profile.model,
      execution: profile.provider === "ollama" ? "http-local" : "cli",
      privacy: profile.provider === "ollama" ? "local" : "remote",
      capabilities: inferModelCapabilities(profile.provider, profile.model, profileDeclaredModelCapabilities(profile)),
      recommendedFor: [profile.role],
      source: "static",
      notes: ["Profile-declared provider/model entry; capabilities come from operator metadata and generic model descriptors."]
    }));
    entryKeys.add(`${profile.provider}:${profile.model}`);
  }

  return entries.map((entry) => ({
    ...entry,
    capabilities: Array.from(new Set([
      ...entry.capabilities,
      ...(profileCapabilities.get(`${entry.provider}:${entry.model}`) ?? [])
    ])).sort(),
    defaultForRoles: Array.from(new Set([...(entry.defaultForRoles ?? []), ...(roleDefaults.get(`${entry.provider}:${entry.model}`) ?? [])]))
  }));
}

export function inferRoutingRole(input: ModelRoutingPreviewInput): string {
  if (input.taskKind === "coordination") {
    return "coordinator";
  }
  if (input.taskKind === "memory") {
    return "memory-curator";
  }
  if (input.taskKind === "automation") {
    return "automation-planner";
  }
  if (input.taskKind === "provider-smoke" || input.workflowTemplateId === "provider-smoke") {
    return "provider-smoke";
  }
  if (input.taskKind === "qa" || input.role === "browser-qa" || input.role === "qa") {
    return input.role ?? "browser-qa";
  }
  if (input.taskKind === "research" || input.workflowTemplateId === "research-memo") {
    return "researcher";
  }
  if (input.taskKind === "coding" || input.workflowTemplateId === "coding-implementation") {
    return "implementer";
  }
  return "coordinator";
}

export function inferPreferredProvider(input: ModelRoutingPreviewInput): WorkerProvider {
  if (input.privacy === "local-only") {
    return "ollama";
  }
  if (input.taskKind === "automation") {
    return "opencode-go";
  }
  if (input.taskKind === "provider-smoke") {
    return "ollama";
  }
  return "codex";
}

export function findMatchingRoutingPolicy(
  policies: ModelRoutingPolicy[],
  input: ModelRoutingPreviewInput
): ModelRoutingPolicy | undefined {
  return policies.find((policy) => {
    if (policy.status !== "active") {
      return false;
    }
    if (policy.role && policy.role !== input.role) {
      return false;
    }
    if (policy.workflowTemplateId && policy.workflowTemplateId !== input.workflowTemplateId) {
      return false;
    }
    if (policy.taskKind && policy.taskKind !== input.taskKind) {
      return false;
    }
    if (policy.privacy && policy.privacy !== input.privacy) {
      return false;
    }
    return true;
  });
}

export function providerUsesExternalAuth(provider: WorkerProvider): boolean {
  return provider === "codex" || provider === "opencode-zen" || provider === "opencode-go";
}

function normalizedRequiredModelCapabilities(input: ModelRoutingPreviewInput): string[] {
  return Array.from(new Set([
    ...(input.requiredCapabilities ?? []).filter((capability) => capability.trim().length > 0),
    ...(input.requiresVision ? ["vision"] : [])
  ])).sort();
}

function modelCatalogEntryHasCapabilities(entry: ModelCatalogEntry, capabilities: string[]): boolean {
  return capabilities.every((capability) => entry.capabilities.includes(capability));
}

function modelCatalogEntry(input: Omit<ModelCatalogEntry, "status" | "defaultForRoles"> & { defaultForRoles?: string[] }): ModelCatalogEntry {
  return {
    ...input,
    status: input.source === "fallback" ? "fallback" : "available",
    defaultForRoles: input.defaultForRoles ?? []
  };
}

export function inferModelCapabilities(provider: WorkerProvider, model: string, baseCapabilities: string[] = []): string[] {
  const capabilities = new Set(baseCapabilities);
  if (provider === "ollama") {
    capabilities.add("local-execution");
  }
  if (modelLikelySupportsVision(model)) {
    capabilities.add("vision");
    capabilities.add("screenshot-analysis");
    capabilities.add("visual-qa");
  }
  if (modelLikelySupportsImageGeneration(model)) {
    capabilities.add("image-generation");
  }
  if (modelLikelySupportsPresentationGeneration(model)) {
    capabilities.add("presentation-generation");
  }
  return Array.from(capabilities).sort();
}

export function profileDeclaredModelCapabilities(profile: { metadata?: Record<string, unknown> }): string[] {
  const candidates = [
    profile.metadata?.modelCapabilities,
    profile.metadata?.advertisedModelCapabilities,
    profile.metadata?.selectedModelCapabilities
  ];
  return Array.from(new Set(candidates.flatMap((candidate) =>
    Array.isArray(candidate)
      ? candidate.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map((item) => item.trim())
      : []
  ))).sort();
}

function modelLikelySupportsVision(model: string): boolean {
  const normalized = model.toLowerCase();
  return [
    /\bvision\b/,
    /(^|[-_:/.])vl($|[-_:/.])/,
    /qwen[\w.-]*vl/,
    /llava/,
    /bakllava/,
    /minicpm[-_.:]?v/,
    /pixtral/,
    /molmo/,
    /gemma.*vision/,
    /llama.*vision/,
    /gpt-4o/,
    /gpt-5\.4/,
    /gpt-5\.2/,
    /claude-3/,
    /claude-4/,
    /gemini/
  ].some((pattern) => pattern.test(normalized));
}

function modelLikelySupportsImageGeneration(model: string): boolean {
  const normalized = model.toLowerCase();
  return [
    /image/,
    /gpt-image/,
    /dall[-_. ]?e/,
    /imagen/,
    /flux/,
    /stable[-_. ]?diffusion/,
    /sdxl/,
    /midjourney/,
    /ideogram/,
    /recraft/,
    /firefly/
  ].some((pattern) => pattern.test(normalized));
}

function modelLikelySupportsPresentationGeneration(model: string): boolean {
  const normalized = model.toLowerCase();
  return [
    /presentation/,
    /slide/,
    /deck/,
    /powerpoint/,
    /pptx/,
    /gamma/,
    /tome/
  ].some((pattern) => pattern.test(normalized));
}
