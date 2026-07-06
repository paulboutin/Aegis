import type { ToolHandlerContext, ToolManifest } from "./index";

interface ToolRegistryLike {
  register<Input, Output>(tool: ToolManifest<Input, Output>): void;
}

export type PrimitiveConditionOperator =
  | "exists"
  | "not-exists"
  | "equals"
  | "not-equals"
  | "contains"
  | "greater-than"
  | "less-than";

export interface PrimitiveCondition {
  path?: string;
  operator: PrimitiveConditionOperator;
  value?: unknown;
}

export interface FlowFilterInput {
  input: unknown;
  condition: PrimitiveCondition;
}

export interface FlowFilterOutput {
  passed: boolean;
  output: unknown;
  [key: string]: unknown;
}

export interface FlowBranchInput {
  input: unknown;
  branches: Array<{
    id: string;
    label?: string;
    condition: PrimitiveCondition;
  }>;
  defaultBranch?: string;
}

export interface FlowBranchOutput {
  branchId: string;
  branchLabel?: string;
  matched: boolean;
  input?: unknown;
  [key: string]: unknown;
}

export interface FlowMergeInput {
  branches: Array<{
    id: string;
    output: unknown;
  }>;
  strategy?: "object" | "array";
  conflictBehavior?: "last-write-wins" | "first-write-wins" | "error";
}

export interface FlowMergeOutput {
  output: unknown;
  mergedCount: number;
}

export interface FlowLoopInput {
  items: unknown[];
  maxIterations?: number;
}

export interface FlowLoopOutput {
  iterations: Array<{
    index: number;
    item: unknown;
  }>;
  truncated: boolean;
}

export interface FlowDelayInput {
  durationMs?: number;
  until?: string;
  maxDurationMs?: number;
}

export interface FlowDelayOutput {
  delayedMs: number;
  completedAt: string;
}

export interface FlowRetryInput {
  attempt: number;
  maxAttempts: number;
  error?: string;
  retryableErrors?: string[];
  backoffMs?: number;
}

export interface FlowRetryOutput {
  shouldRetry: boolean;
  nextAttempt?: number;
  delayMs: number;
  reason: string;
}

export interface FlowManualApprovalInput {
  title: string;
  summary: string;
  approvalType?: "conversation" | "button" | "verified-artifact";
  evidence?: unknown;
  timeoutMs?: number;
}

export interface FlowManualApprovalOutput {
  status: "pending";
  approvalId: string;
  artifactPath: string;
}

export interface FlowFormatOutputInput {
  input: unknown;
  schema?: JsonSchemaLike;
  fallbackBehavior?: "return-input" | "return-null" | "fail";
}

export interface FlowFormatOutputOutput {
  output: unknown;
  valid: boolean;
  errors: string[];
}

export interface DataTemplateInput {
  template: string;
  variables?: Record<string, unknown>;
  outputType?: "text" | "json" | "markdown";
}

export interface DataTemplateOutput {
  output: unknown;
  outputType: "text" | "json" | "markdown";
}

export interface DataExtractJsonInput {
  input: unknown;
}

export interface DataExtractJsonOutput {
  output: unknown;
  sourceFormat: "json" | "fenced-json" | "object";
}

export interface DataJsonPathInput {
  input: unknown;
  path: string;
}

export interface DataJsonPathOutput {
  value: unknown;
  exists: boolean;
}

export interface DataJqInput {
  input: unknown;
  expression: string;
}

export interface DataJqOutput {
  output: unknown;
}

export interface DataMapInput {
  input: unknown;
  mapping: Record<string, string>;
  defaults?: Record<string, unknown>;
}

export interface DataMapOutput {
  output: Record<string, unknown>;
}

export type JsonSchemaPrimitiveType = "object" | "array" | "string" | "number" | "integer" | "boolean" | "null";

export interface JsonSchemaLike {
  type?: JsonSchemaPrimitiveType | JsonSchemaPrimitiveType[];
  required?: string[];
  properties?: Record<string, JsonSchemaLike>;
  items?: JsonSchemaLike;
  enum?: unknown[];
}

export interface DataValidateSchemaInput {
  input: unknown;
  schema: JsonSchemaLike;
}

export interface DataValidateSchemaOutput {
  valid: boolean;
  errors: string[];
}

export interface DataDedupeInput {
  items: unknown[];
  keyPath?: string;
}

export interface DataDedupeOutput {
  items: unknown[];
  removedCount: number;
}

export interface DataSortFilterInput {
  items: unknown[];
  filters?: PrimitiveCondition[];
  sort?: Array<{
    path: string;
    direction?: "asc" | "desc";
  }>;
}

export interface DataSortFilterOutput {
  items: unknown[];
  inputCount: number;
  outputCount: number;
}

export function registerFlowDataTools(registry: ToolRegistryLike): void {
  registry.register<FlowBranchInput, FlowBranchOutput>({
    id: "flow.branch",
    actionType: "workflow-control",
    requiredAllowlist: ["flow:branch"],
    description: "Select a workflow branch from structured conditions.",
    target: (input) => input.branches.map((branch) => branch.id).join(", "),
    describeResult: (result) => result.branchId,
    handler: async (input) => {
      const passthrough = flowControlPassthrough(input.input);
      for (const branch of input.branches) {
        if (evaluatePrimitiveCondition(input.input, branch.condition)) {
          return {
            ...passthrough,
            branchId: branch.id,
            branchLabel: branch.label,
            matched: true,
            input: input.input
          };
        }
      }
      return {
        ...passthrough,
        branchId: input.defaultBranch ?? "default",
        matched: false,
        input: input.input
      };
    }
  });

  registry.register<FlowFilterInput, FlowFilterOutput>({
    id: "flow.filter",
    actionType: "workflow-control",
    requiredAllowlist: ["flow:filter"],
    description: "Continue or stop a workflow based on a structured predicate.",
    target: (input) => input.condition.path ?? "input",
    describeResult: (result) => result.passed ? "passed" : "filtered",
    handler: async (input) => {
      const passed = evaluatePrimitiveCondition(input.input, input.condition);
      return {
        ...flowControlPassthrough(input.input),
        passed,
        output: passed ? input.input : null
      };
    }
  });

  registry.register<FlowMergeInput, FlowMergeOutput>({
    id: "flow.merge",
    actionType: "workflow-control",
    requiredAllowlist: ["flow:merge"],
    description: "Merge outputs from multiple workflow branches.",
    target: (input) => input.branches.map((branch) => branch.id).join(", "),
    describeResult: (result) => `${result.mergedCount} branch output(s)`,
    handler: async (input) => mergeFlowBranches(input)
  });

  registry.register<FlowLoopInput, FlowLoopOutput>({
    id: "flow.loop",
    actionType: "workflow-control",
    requiredAllowlist: ["flow:loop"],
    description: "Prepare bounded loop iterations for a list of items.",
    target: (input) => `${input.items.length} item(s)`,
    describeResult: (result) => `${result.iterations.length} iteration(s)${result.truncated ? " truncated" : ""}`,
    handler: async (input) => {
      const maxIterations = Math.max(0, Math.floor(input.maxIterations ?? input.items.length));
      const iterations = input.items.slice(0, maxIterations).map((item, index) => ({ index, item }));
      return {
        iterations,
        truncated: input.items.length > iterations.length
      };
    }
  });

  registry.register<FlowDelayInput, FlowDelayOutput>({
    id: "flow.delay",
    actionType: "workflow-control",
    requiredAllowlist: ["flow:delay"],
    description: "Pause a workflow step for a bounded duration.",
    target: (input) => `${input.durationMs ?? input.until ?? 0}`,
    describeResult: (result) => `${result.delayedMs}ms`,
    handler: async (input, context) => runFlowDelay(input, context)
  });

  registry.register<FlowRetryInput, FlowRetryOutput>({
    id: "flow.retry",
    actionType: "workflow-control",
    requiredAllowlist: ["flow:retry"],
    description: "Evaluate whether a failed step should be retried.",
    target: (input) => `${input.attempt}/${input.maxAttempts}`,
    describeResult: (result) => result.shouldRetry ? `retry ${result.nextAttempt}` : "stop",
    handler: async (input) => evaluateFlowRetry(input)
  });

  registry.register<FlowManualApprovalInput, FlowManualApprovalOutput>({
    id: "flow.manual-approval",
    actionType: "workspace-write",
    requiredAllowlist: ["approval:request", "filesystem:workspace-write"],
    description: "Create a manual approval request artifact.",
    target: (input) => input.title,
    describeResult: (result) => result.artifactPath,
    handler: async (input, context) => createManualApprovalRequest(input, context)
  });

  registry.register<FlowFormatOutputInput, FlowFormatOutputOutput>({
    id: "flow.format-output",
    actionType: "data-transform",
    requiredAllowlist: ["data:format"],
    description: "Validate or normalize a workflow output payload.",
    target: () => "output",
    describeResult: (result) => result.valid ? "valid" : `${result.errors.length} error(s)`,
    handler: async (input) => formatFlowOutput(input)
  });

  registry.register<DataTemplateInput, DataTemplateOutput>({
    id: "data.template",
    actionType: "data-transform",
    requiredAllowlist: ["data:template"],
    description: "Render text, Markdown, or JSON from variables.",
    target: (input) => input.outputType ?? "text",
    describeResult: (result) => `${result.outputType} output`,
    handler: async (input) => renderDataTemplate(input)
  });

  registry.register<DataExtractJsonInput, DataExtractJsonOutput>({
    id: "data.extract-json",
    actionType: "data-transform",
    requiredAllowlist: ["data:read"],
    description: "Extract a JSON object or array from raw text or a fenced JSON block.",
    target: () => "json",
    describeResult: (result) => result.sourceFormat,
    handler: async (input) => extractJsonData(input)
  });

  registry.register<DataJsonPathInput, DataJsonPathOutput>({
    id: "data.json-path",
    actionType: "data-transform",
    requiredAllowlist: ["data:read"],
    description: "Extract a value from JSON-like input by dot path.",
    target: (input) => input.path,
    describeResult: (result) => result.exists ? "value found" : "missing",
    handler: async (input) => {
      const value = readPath(input.input, input.path);
      return {
        value: value === undefined ? null : value,
        exists: value !== undefined
      };
    }
  });

  registry.register<DataJqInput, DataJqOutput>({
    id: "data.jq",
    actionType: "data-transform",
    requiredAllowlist: ["data:transform"],
    description: "Apply a jq-compatible identity or dot-path expression subset to JSON-like input.",
    target: (input) => input.expression,
    describeResult: () => "transformed",
    handler: async (input) => ({
      output: evaluateJqSubset(input.input, input.expression)
    })
  });

  registry.register<DataMapInput, DataMapOutput>({
    id: "data.map",
    actionType: "data-transform",
    requiredAllowlist: ["data:map"],
    description: "Map fields from one JSON-like shape into another.",
    target: (input) => Object.keys(input.mapping).join(", "),
    describeResult: (result) => `${Object.keys(result.output).length} top-level field(s)`,
    handler: async (input) => mapDataFields(input)
  });

  registry.register<DataValidateSchemaInput, DataValidateSchemaOutput>({
    id: "data.validate-schema",
    actionType: "data-transform",
    requiredAllowlist: ["data:validate"],
    description: "Validate JSON-like input against a minimal JSON schema contract.",
    target: () => "schema",
    describeResult: (result) => result.valid ? "valid" : `${result.errors.length} error(s)`,
    handler: async (input) => {
      const errors = validateJsonSchemaLike(input.input, input.schema, "$");
      return {
        valid: errors.length === 0,
        errors
      };
    }
  });

  registry.register<DataDedupeInput, DataDedupeOutput>({
    id: "data.dedupe",
    actionType: "data-transform",
    requiredAllowlist: ["data:dedupe"],
    description: "Remove duplicate list items by full value or configured key path.",
    target: (input) => input.keyPath ?? "item",
    describeResult: (result) => `${result.removedCount} duplicate(s) removed`,
    handler: async (input) => dedupeData(input)
  });

  registry.register<DataSortFilterInput, DataSortFilterOutput>({
    id: "data.sort-filter",
    actionType: "data-transform",
    requiredAllowlist: ["data:sort-filter"],
    description: "Filter and sort list data with structured predicates.",
    target: (input) => `${input.filters?.length ?? 0} filter(s), ${input.sort?.length ?? 0} sort key(s)`,
    describeResult: (result) => `${result.outputCount}/${result.inputCount} item(s)`,
    handler: async (input) => sortFilterData(input)
  });
}

function renderDataTemplate(input: DataTemplateInput): DataTemplateOutput {
  const variables = input.variables ?? {};
  const outputType = input.outputType ?? "text";
  const rendered = input.template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_match, pathExpression: string) => {
    const value = readPath(variables, pathExpression);
    if (value == null) {
      return "";
    }
    return typeof value === "string" ? value : JSON.stringify(value);
  });
  if (outputType === "json") {
    try {
      return {
        output: JSON.parse(rendered),
        outputType
      };
    } catch (error) {
      throw new Error(`Rendered template is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return {
    output: rendered,
    outputType
  };
}

function extractJsonData(input: DataExtractJsonInput): DataExtractJsonOutput {
  if (input.input && typeof input.input === "object") {
    return {
      output: input.input,
      sourceFormat: "object"
    };
  }
  if (typeof input.input !== "string") {
    throw new Error("JSON input must be a string, object, or array.");
  }
  const fenced = input.input.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1] ?? input.input;
  const trimmed = candidate.trim();
  if (!trimmed) {
    throw new Error("JSON input was empty.");
  }
  try {
    return {
      output: JSON.parse(trimmed),
      sourceFormat: fenced ? "fenced-json" : "json"
    };
  } catch (error) {
    throw new Error(`JSON input could not be parsed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function evaluatePrimitiveCondition(input: unknown, condition: PrimitiveCondition): boolean {
  const value = condition.path ? readPath(input, condition.path) : input;
  switch (condition.operator) {
    case "exists":
      return value !== undefined && value !== null;
    case "not-exists":
      return value === undefined || value === null;
    case "equals":
      return value === condition.value;
    case "not-equals":
      return value !== condition.value;
    case "contains":
      return Array.isArray(value)
        ? value.includes(condition.value)
        : String(value ?? "").includes(String(condition.value ?? ""));
    case "greater-than":
      return Number(value) > Number(condition.value);
    case "less-than":
      return Number(value) < Number(condition.value);
    default:
      return false;
  }
}

function flowControlPassthrough(input: unknown): Record<string, unknown> {
  return input && typeof input === "object" && !Array.isArray(input)
    ? { ...(input as Record<string, unknown>) }
    : { value: input };
}

function mergeFlowBranches(input: FlowMergeInput): FlowMergeOutput {
  if ((input.strategy ?? "object") === "array") {
    return {
      output: input.branches.map((branch) => ({ id: branch.id, output: branch.output })),
      mergedCount: input.branches.length
    };
  }

  const output: Record<string, unknown> = {};
  const conflictBehavior = input.conflictBehavior ?? "last-write-wins";
  for (const branch of input.branches) {
    if (!branch.output || typeof branch.output !== "object" || Array.isArray(branch.output)) {
      output[branch.id] = branch.output;
      continue;
    }

    for (const [key, value] of Object.entries(branch.output as Record<string, unknown>)) {
      if (Object.prototype.hasOwnProperty.call(output, key)) {
        if (conflictBehavior === "error") {
          throw new Error(`Merge conflict at key: ${key}`);
        }
        if (conflictBehavior === "first-write-wins") {
          continue;
        }
      }
      output[key] = value;
    }
  }
  return {
    output,
    mergedCount: input.branches.length
  };
}

async function runFlowDelay(input: FlowDelayInput, context: ToolHandlerContext): Promise<FlowDelayOutput> {
  const maxDurationMs = Math.max(0, Math.min(input.maxDurationMs ?? 30_000, 30_000));
  const targetDurationMs = input.until
    ? Math.max(0, Date.parse(input.until) - Date.now())
    : Math.max(0, input.durationMs ?? 0);
  const delayedMs = Math.min(targetDurationMs, maxDurationMs);
  await delay(delayedMs, context.signal);
  return {
    delayedMs,
    completedAt: new Date().toISOString()
  };
}

function evaluateFlowRetry(input: FlowRetryInput): FlowRetryOutput {
  if (input.attempt >= input.maxAttempts) {
    return {
      shouldRetry: false,
      delayMs: 0,
      reason: "Maximum attempts reached."
    };
  }
  const retryableErrors = input.retryableErrors ?? [];
  const matchesRetryableError = retryableErrors.length === 0
    || retryableErrors.some((retryable) => String(input.error ?? "").includes(retryable));
  if (!matchesRetryableError) {
    return {
      shouldRetry: false,
      delayMs: 0,
      reason: "Error does not match retryable error list."
    };
  }
  return {
    shouldRetry: true,
    nextAttempt: input.attempt + 1,
    delayMs: Math.max(0, input.backoffMs ?? 0),
    reason: "Retry is allowed."
  };
}

async function createManualApprovalRequest(
  input: FlowManualApprovalInput,
  context: ToolHandlerContext
): Promise<FlowManualApprovalOutput> {
  const approvalId = `approval_${Date.now()}`;
  const artifactPath = `approvals/${approvalId}-${sanitizeArtifactSegment(input.title || "approval", 1)}.json`;
  const request = {
    id: approvalId,
    title: input.title,
    summary: input.summary,
    approvalType: input.approvalType ?? "conversation",
    evidence: input.evidence ?? null,
    timeoutMs: input.timeoutMs,
    status: "pending",
    createdAt: new Date().toISOString()
  };
  await context.workspace.writeArtifact(context.run, artifactPath, `${JSON.stringify(request, null, 2)}\n`);
  return {
    status: "pending",
    approvalId,
    artifactPath
  };
}

function formatFlowOutput(input: FlowFormatOutputInput): FlowFormatOutputOutput {
  const errors = input.schema ? validateJsonSchemaLike(input.input, input.schema, "$") : [];
  if (errors.length === 0) {
    return {
      output: input.input,
      valid: true,
      errors
    };
  }
  if ((input.fallbackBehavior ?? "return-input") === "fail") {
    throw new Error(`Output validation failed: ${errors.join("; ")}`);
  }
  return {
    output: input.fallbackBehavior === "return-null" ? null : input.input,
    valid: false,
    errors
  };
}

export function readPath(input: unknown, pathExpression: string): unknown {
  if (!pathExpression) {
    return input;
  }
  return pathExpression.split(".").reduce<unknown>((current, segment) => {
    if (current == null || segment === "") {
      return undefined;
    }
    if (Array.isArray(current) && /^\d+$/.test(segment)) {
      return current[Number(segment)];
    }
    if (typeof current === "object" && segment in current) {
      return (current as Record<string, unknown>)[segment];
    }
    return undefined;
  }, input);
}

function writePath(target: Record<string, unknown>, pathExpression: string, value: unknown): void {
  const segments = pathExpression.split(".").filter(Boolean);
  if (segments.length === 0) {
    throw new Error("Target path is required.");
  }

  let current: Record<string, unknown> = target;
  for (const [index, segment] of segments.entries()) {
    if (index === segments.length - 1) {
      current[segment] = value;
      return;
    }

    const existing = current[segment];
    if (!existing || typeof existing !== "object" || Array.isArray(existing)) {
      current[segment] = {};
    }
    current = current[segment] as Record<string, unknown>;
  }
}

function evaluateJqSubset(input: unknown, expression: string): unknown {
  const trimmed = expression.trim();
  if (!trimmed || trimmed === ".") {
    return input;
  }
  if (trimmed.startsWith(".")) {
    return readPath(input, trimmed.slice(1));
  }
  throw new Error(`Unsupported jq expression subset: ${expression}`);
}

function mapDataFields(input: DataMapInput): DataMapOutput {
  const output: Record<string, unknown> = {};
  for (const [targetPath, sourcePath] of Object.entries(input.mapping)) {
    const value = readPath(input.input, sourcePath);
    if (value !== undefined) {
      writePath(output, targetPath, value);
      continue;
    }
    if (input.defaults && Object.prototype.hasOwnProperty.call(input.defaults, targetPath)) {
      writePath(output, targetPath, input.defaults[targetPath]);
    }
  }
  return { output };
}

function validateJsonSchemaLike(input: unknown, schema: JsonSchemaLike, pathExpression: string): string[] {
  const errors: string[] = [];
  if (schema.type && !schemaTypeMatches(input, schema.type)) {
    errors.push(`${pathExpression} expected ${Array.isArray(schema.type) ? schema.type.join("|") : schema.type}`);
    return errors;
  }

  if (schema.enum && !schema.enum.some((allowed) => JSON.stringify(allowed) === JSON.stringify(input))) {
    errors.push(`${pathExpression} must match one of the configured enum values`);
  }

  if (schema.required && input && typeof input === "object" && !Array.isArray(input)) {
    const record = input as Record<string, unknown>;
    for (const required of schema.required) {
      if (record[required] === undefined) {
        errors.push(`${pathExpression}.${required} is required`);
      }
    }
  }

  if (schema.properties && input && typeof input === "object" && !Array.isArray(input)) {
    const record = input as Record<string, unknown>;
    for (const [property, propertySchema] of Object.entries(schema.properties)) {
      if (record[property] !== undefined) {
        errors.push(...validateJsonSchemaLike(record[property], propertySchema, `${pathExpression}.${property}`));
      }
    }
  }

  if (schema.items && Array.isArray(input)) {
    for (const [index, item] of input.entries()) {
      errors.push(...validateJsonSchemaLike(item, schema.items, `${pathExpression}[${index}]`));
    }
  }

  return errors;
}

function schemaTypeMatches(input: unknown, type: JsonSchemaPrimitiveType | JsonSchemaPrimitiveType[]): boolean {
  const types = Array.isArray(type) ? type : [type];
  return types.some((candidate) => {
    switch (candidate) {
      case "array":
        return Array.isArray(input);
      case "object":
        return input !== null && typeof input === "object" && !Array.isArray(input);
      case "integer":
        return Number.isInteger(input);
      case "null":
        return input === null;
      default:
        return typeof input === candidate;
    }
  });
}

function dedupeData(input: DataDedupeInput): DataDedupeOutput {
  const seen = new Set<string>();
  const items: unknown[] = [];
  for (const item of input.items) {
    const keyValue = input.keyPath ? readPath(item, input.keyPath) : item;
    const key = JSON.stringify(keyValue);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    items.push(item);
  }
  return {
    items,
    removedCount: input.items.length - items.length
  };
}

function sortFilterData(input: DataSortFilterInput): DataSortFilterOutput {
  const filters = input.filters ?? [];
  const sortKeys = input.sort ?? [];
  const items = input.items
    .filter((item) => filters.every((condition) => evaluatePrimitiveCondition(item, condition)))
    .sort((left, right) => compareBySortKeys(left, right, sortKeys));
  return {
    items,
    inputCount: input.items.length,
    outputCount: items.length
  };
}

function compareBySortKeys(
  left: unknown,
  right: unknown,
  sortKeys: Array<{ path: string; direction?: "asc" | "desc" }>
): number {
  for (const sortKey of sortKeys) {
    const leftValue = readPath(left, sortKey.path);
    const rightValue = readPath(right, sortKey.path);
    const direction = sortKey.direction === "desc" ? -1 : 1;
    if (leftValue === rightValue) {
      continue;
    }
    if (leftValue == null) {
      return 1 * direction;
    }
    if (rightValue == null) {
      return -1 * direction;
    }
    return String(leftValue).localeCompare(String(rightValue), undefined, { numeric: true }) * direction;
  }
  return 0;
}

function delay(milliseconds: number, signal?: AbortSignal): Promise<void> {
  if (milliseconds <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(resolve, milliseconds);
    const onAbort = () => {
      clearTimeout(timeout);
      reject(new Error("Operation aborted."));
    };
    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });
}

function sanitizeArtifactSegment(value: string, fallbackIndex: number): string {
  const sanitized = value.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  return sanitized || `viewport-${fallbackIndex}`;
}
