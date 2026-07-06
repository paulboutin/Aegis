import type { ToolHandlerContext, ToolManifest } from "./index";

interface ToolRegistryLike {
  register<Input, Output>(tool: ToolManifest<Input, Output>): void;
}

export interface AgentTaskSpecInput {
  objective: string;
  role?: string;
  provider?: string;
  model?: string;
  tools?: string[];
  input?: unknown;
}

export interface AgentTaskSpecOutput {
  artifactPath: string;
  taskSpec: Record<string, unknown>;
}

export interface AgentReviewInput {
  artifacts: string[];
  reviewerRole?: string;
  focus?: string;
}

export interface AgentMemoryWriteInput {
  memoryType: "project" | "user-preference" | "decision" | "guidance";
  content: string;
  scope?: string;
}

export function registerAgentTools(registry: ToolRegistryLike): void {
  registry.register<AgentTaskSpecInput, AgentTaskSpecOutput>({
    id: "agent.delegate",
    actionType: "workspace-write",
    requiredAllowlist: ["agent:delegate", "filesystem:workspace-write"],
    description: "Create a specialist agent delegation task specification artifact.",
    target: (input) => input.role ?? "agent",
    describeResult: (result) => result.artifactPath,
    handler: async (input, context) => writeAgentTaskSpec("delegate", input, context)
  });

  registry.register<AgentTaskSpecInput, AgentTaskSpecOutput>({
    id: "agent.ask",
    actionType: "workspace-write",
    requiredAllowlist: ["agent:ask", "filesystem:workspace-write"],
    description: "Create a model-backed agent question task specification artifact.",
    target: (input) => input.role ?? "agent",
    describeResult: (result) => result.artifactPath,
    handler: async (input, context) => writeAgentTaskSpec("ask", input, context)
  });

  for (const agent of [
    { id: "agent.classifier", kind: "classifier", token: "agent:classifier" },
    { id: "agent.extractor", kind: "extractor", token: "agent:extractor" },
    { id: "agent.summarizer", kind: "summarizer", token: "agent:summarizer" },
    { id: "agent.researcher", kind: "researcher", token: "agent:researcher" },
    { id: "agent.coordinator-handoff", kind: "coordinator-handoff", token: "agent:coordinator-handoff" }
  ]) {
    registry.register<AgentTaskSpecInput, AgentTaskSpecOutput>({
      id: agent.id,
      actionType: "workspace-write",
      requiredAllowlist: [agent.token, "filesystem:workspace-write"],
      description: `Create an ${agent.kind} agent task specification artifact.`,
      target: (input) => input.role ?? agent.kind,
      describeResult: (result) => result.artifactPath,
      handler: async (input, context) => writeAgentTaskSpec(agent.kind, input, context)
    });
  }

  registry.register<AgentReviewInput, AgentTaskSpecOutput>({
    id: "agent.review",
    actionType: "workspace-write",
    requiredAllowlist: ["agent:review", "filesystem:workspace-write"],
    description: "Create a reviewer agent task specification artifact.",
    target: (input) => input.reviewerRole ?? "reviewer",
    describeResult: (result) => result.artifactPath,
    handler: async (input, context) => writeAgentReviewSpec(input, context)
  });

  registry.register<AgentTaskSpecInput, AgentTaskSpecOutput>({
    id: "agent.qa-browser",
    actionType: "workspace-write",
    requiredAllowlist: ["agent:qa-browser", "browser:control", "browser:screenshot", "vision:analyze", "filesystem:workspace-write"],
    description: "Create a browser QA agent task specification artifact.",
    target: (input) => input.objective,
    describeResult: (result) => result.artifactPath,
    handler: async (input, context) => writeAgentTaskSpec("qa-browser", input, context)
  });

  registry.register<AgentTaskSpecInput, AgentTaskSpecOutput>({
    id: "agent.qa-security",
    actionType: "workspace-write",
    requiredAllowlist: ["agent:qa-security", "filesystem:workspace-write"],
    description: "Create a security QA agent task specification artifact.",
    target: (input) => input.objective,
    describeResult: (result) => result.artifactPath,
    handler: async (input, context) => writeAgentTaskSpec("qa-security", input, context)
  });

  registry.register<AgentMemoryWriteInput, AgentTaskSpecOutput>({
    id: "agent.memory-write",
    actionType: "workspace-write",
    requiredAllowlist: ["agent:memory-write", "filesystem:workspace-write"],
    description: "Create a durable-memory write request artifact.",
    target: (input) => input.memoryType,
    describeResult: (result) => result.artifactPath,
    handler: async (input, context) => writeAgentMemoryRequest(input, context)
  });
}

async function writeAgentTaskSpec(
  kind: string,
  input: AgentTaskSpecInput,
  context: ToolHandlerContext
): Promise<AgentTaskSpecOutput> {
  const taskSpec = {
    kind,
    objective: input.objective,
    role: input.role ?? kind,
    provider: input.provider,
    model: input.model,
    tools: input.tools ?? [],
    input: input.input ?? null,
    createdAt: new Date().toISOString()
  };
  const artifactPath = `agents/${Date.now()}-${sanitizeArtifactSegment(kind, 1)}.json`;
  await context.workspace.writeArtifact(context.run, artifactPath, `${JSON.stringify(taskSpec, null, 2)}\n`);
  return { artifactPath, taskSpec };
}

async function writeAgentReviewSpec(input: AgentReviewInput, context: ToolHandlerContext): Promise<AgentTaskSpecOutput> {
  return writeAgentTaskSpec("review", {
    objective: input.focus ?? "Review the supplied artifacts.",
    role: input.reviewerRole ?? "reviewer",
    input: {
      artifacts: input.artifacts,
      focus: input.focus
    }
  }, context);
}

async function writeAgentMemoryRequest(
  input: AgentMemoryWriteInput,
  context: ToolHandlerContext
): Promise<AgentTaskSpecOutput> {
  const taskSpec = {
    kind: "memory-write",
    memoryType: input.memoryType,
    scope: input.scope ?? "project",
    content: input.content,
    createdAt: new Date().toISOString()
  };
  const artifactPath = `agents/memory/${Date.now()}-${sanitizeArtifactSegment(input.memoryType, 1)}.json`;
  await context.workspace.writeArtifact(context.run, artifactPath, `${JSON.stringify(taskSpec, null, 2)}\n`);
  return { artifactPath, taskSpec };
}

function sanitizeArtifactSegment(value: string, fallbackIndex: number): string {
  const sanitized = value.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  return sanitized || `viewport-${fallbackIndex}`;
}
