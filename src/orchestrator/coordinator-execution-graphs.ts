import type {
  CoordinatorExecutionGraphNode,
  CoordinatorExecutionGraphRecord
} from "../shared/types";

export function normalizeCoordinatorExecutionGraphNode(node: CoordinatorExecutionGraphNode): CoordinatorExecutionGraphNode {
  return {
    id: node.id,
    title: node.title,
    objective: node.objective,
    status: node.status ?? "pending",
    nodeType: node.nodeType ?? "direct-coding",
    dependencies: node.dependencies ?? [],
    filesAllowed: node.filesAllowed ?? [],
    instructions: node.instructions,
    verification: node.verification ?? [],
    expectedArtifacts: node.expectedArtifacts ?? [],
    risk: node.risk ?? "repo-write",
    workflowTemplateId: node.workflowTemplateId,
    runId: node.runId,
    notes: node.notes ?? []
  };
}

export function mergeCoordinatorExecutionGraphNodes(
  existingNodes: CoordinatorExecutionGraphNode[],
  incomingNodes: CoordinatorExecutionGraphNode[]
): CoordinatorExecutionGraphNode[] {
  const normalizedIncoming = incomingNodes.map(normalizeCoordinatorExecutionGraphNode);
  const incomingById = new Map(normalizedIncoming.map((node) => [node.id, node]));
  const seen = new Set<string>();
  const merged = existingNodes.map((existingNode) => {
    const incoming = incomingById.get(existingNode.id);
    if (!incoming) {
      return existingNode;
    }
    seen.add(existingNode.id);
    return {
      ...existingNode,
      ...incoming,
      notes: incoming.notes.length > 0 ? incoming.notes : existingNode.notes
    };
  });
  for (const incoming of normalizedIncoming) {
    if (!seen.has(incoming.id)) {
      merged.push(incoming);
    }
  }
  return merged;
}

export function validateCoordinatorExecutionGraphNodes(nodes: CoordinatorExecutionGraphNode[]): string[] {
  const ids = new Set(nodes.map((node) => node.id));
  const errors: string[] = [];
  for (const node of nodes) {
    const missing = node.dependencies.filter((dependency) => !ids.has(dependency) || dependency === node.id);
    if (missing.length > 0) {
      errors.push(`execution graph node ${node.id} references unknown or invalid dependencies: ${missing.join(", ")}`);
    }
    if (node.nodeType !== "manual" && node.expectedArtifacts.length === 0) {
      errors.push(`execution graph node ${node.id} must list expectedArtifacts.`);
    }
    if (node.nodeType !== "manual" && node.verification.length === 0) {
      errors.push(`execution graph node ${node.id} must list verification.`);
    }
    if (node.risk === "repo-write" && node.filesAllowed.length === 0) {
      errors.push(`execution graph node ${node.id} must constrain filesAllowed for repo-write work.`);
    }
  }
  return errors;
}

export function nextReadyCoordinatorExecutionGraphNode(nodes: CoordinatorExecutionGraphNode[]): CoordinatorExecutionGraphNode | undefined {
  const completed = new Set(nodes.filter((node) => node.status === "completed" || node.status === "skipped").map((node) => node.id));
  return nodes.find((node) =>
    node.status === "pending" &&
    node.dependencies.every((dependency) => completed.has(dependency))
  );
}

export function deriveCoordinatorExecutionGraphStatus(
  nodes: CoordinatorExecutionGraphNode[],
  fallback: CoordinatorExecutionGraphRecord["status"]
): CoordinatorExecutionGraphRecord["status"] {
  if (nodes.length > 0 && nodes.every((node) => node.status === "completed" || node.status === "skipped")) {
    return "completed";
  }
  if (nodes.some((node) => node.status === "running")) {
    return "running";
  }
  if (nodes.some((node) => node.status === "blocked")) {
    return "blocked";
  }
  return fallback;
}

export function workflowTemplateForExecutionGraphNode(node: CoordinatorExecutionGraphNode): string {
  return runtimeForExecutionGraphNode(node).workflowTemplateId;
}

export function runtimeForExecutionGraphNode(node: CoordinatorExecutionGraphNode): {
  workflowTemplateId: string;
  requestExternalWrite: boolean;
  rationale: string;
} {
  if (node.workflowTemplateId) {
    return {
      workflowTemplateId: node.workflowTemplateId,
      requestExternalWrite: node.risk === "repo-write" || node.risk === "external-write",
      rationale: `Use explicit workflow override ${node.workflowTemplateId}.`
    };
  }
  switch (node.nodeType) {
    case "direct-analysis":
      return {
        workflowTemplateId: "single-agent-analysis",
        requestExternalWrite: false,
        rationale: "Use one read-only analysis agent for a bounded inspection node."
      };
    case "direct-coding":
      return {
        workflowTemplateId: "coding-implementation",
        requestExternalWrite: node.risk === "repo-write" || node.risk === "external-write",
        rationale: "Use the designer-managed coding implementation workflow for a focused implementation node."
      };
    case "planned-coding":
      return {
        workflowTemplateId: "coding-implementation",
        requestExternalWrite: node.risk === "repo-write" || node.risk === "external-write",
        rationale: "Use the fuller coding implementation workflow for a broad package that needs planning before implementation."
      };
    case "reviewed-coding":
      return {
        workflowTemplateId: "coding-implementation",
        requestExternalWrite: node.risk === "repo-write" || node.risk === "external-write",
        rationale: "Use the fuller coding implementation workflow because this node calls for review and verification evidence."
      };
    case "recovery": {
      const writeRisk = node.risk === "repo-write" || node.risk === "external-write";
      return {
        workflowTemplateId: writeRisk ? "coding-implementation" : "single-agent-analysis",
        requestExternalWrite: writeRisk,
        rationale: writeRisk
          ? "Use the implementation workflow because recovery may need a bounded corrective patch."
          : "Use one analysis agent to diagnose the blocker and propose the next recovery action."
      };
    }
    case "manual":
      return {
        workflowTemplateId: "single-agent-analysis",
        requestExternalWrite: false,
        rationale: "Manual nodes block for operator action instead of queueing agent work."
      };
  }
}

export function renderCoordinatorExecutionGraphNodeRequest(
  graph: CoordinatorExecutionGraphRecord,
  node: CoordinatorExecutionGraphNode
): string {
  return [
    `Execution graph: ${graph.title}`,
    `Node: ${node.id} - ${node.title}`,
    `Node type: ${node.nodeType}`,
    `Risk: ${node.risk}`,
    `Runtime: ${workflowTemplateForExecutionGraphNode(node)}`,
    `Runtime rationale: ${runtimeForExecutionGraphNode(node).rationale}`,
    "",
    node.objective,
    node.instructions ? `\nInstructions:\n${node.instructions}` : "",
    node.filesAllowed.length > 0 ? `\nFiles allowed:\n${node.filesAllowed.map((file) => `- ${file}`).join("\n")}` : "",
    node.verification.length > 0 ? `\nVerification:\n${node.verification.map((item) => `- ${item}`).join("\n")}` : "",
    node.expectedArtifacts.length > 0 ? `\nExpected artifacts:\n${node.expectedArtifacts.map((item) => `- ${item}`).join("\n")}` : ""
  ].filter((part) => part.trim().length > 0).join("\n");
}

export function renderCoordinatorExecutionGraphArtifactMarkdown(graph: CoordinatorExecutionGraphRecord): string {
  const lines = [
    `# ${graph.title}`,
    "",
    `Execution Graph ID: ${graph.id}`,
    `Status: ${graph.status}`,
    graph.designDocId ? `Design Doc: ${graph.designDocId}` : "",
    "",
    "## Summary",
    "",
    graph.summary,
    "",
    "## Checklist",
    ""
  ].filter((line) => line !== "");
  for (const node of graph.nodes) {
    lines.push(
      `### ${node.id}: ${node.title}`,
      "",
      `Status: ${node.status}`,
      `Type: ${node.nodeType}`,
      `Risk: ${node.risk}`,
      `Dependencies: ${node.dependencies.length > 0 ? node.dependencies.join(", ") : "none"}`,
      `Files allowed: ${node.filesAllowed.length > 0 ? node.filesAllowed.join(", ") : "not constrained"}`,
      "",
      node.objective,
      ""
    );
    if (node.instructions) {
      lines.push("Instructions:", "", node.instructions, "");
    }
    if (node.verification.length > 0) {
      lines.push("Verification:", ...node.verification.map((item) => `- ${item}`), "");
    }
    if (node.expectedArtifacts.length > 0) {
      lines.push("Expected artifacts:", ...node.expectedArtifacts.map((item) => `- ${item}`), "");
    }
  }
  if (graph.notes.length > 0) {
    lines.push("## Notes", "", ...graph.notes.map((item) => `- ${item}`), "");
  }
  return `${lines.join("\n").trim()}\n`;
}
