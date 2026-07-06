import fs from "node:fs/promises";
import path from "node:path";

import { workflowTemplateSchema } from "../shared/contracts";
import { WorkflowTemplate } from "../shared/types";
export { listWorkflowPrimitives, WORKFLOW_PRIMITIVES } from "./primitives";

export type WorkflowTemplateOverlayResolver = (template: WorkflowTemplate) => WorkflowTemplate | undefined | Promise<WorkflowTemplate | undefined>;
export type WorkflowTemplateResolver = (id: string) => WorkflowTemplate | undefined | Promise<WorkflowTemplate | undefined>;
export type WorkflowTemplateListResolver = () => WorkflowTemplate[] | Promise<WorkflowTemplate[]>;

export interface WorkflowRegistryOptions {
  overlayResolver?: WorkflowTemplateOverlayResolver;
  templateResolver?: WorkflowTemplateResolver;
  templateListResolver?: WorkflowTemplateListResolver;
}

export class WorkflowRegistry {
  private readonly cache = new Map<string, WorkflowTemplate>();
  private readonly overlayResolver?: WorkflowTemplateOverlayResolver;
  private readonly templateResolver?: WorkflowTemplateResolver;
  private readonly templateListResolver?: WorkflowTemplateListResolver;

  public constructor(
    private readonly workflowDirectory: string,
    options?: WorkflowTemplateOverlayResolver | WorkflowRegistryOptions
  ) {
    if (typeof options === "function") {
      this.overlayResolver = options;
    } else {
      this.overlayResolver = options?.overlayResolver;
      this.templateResolver = options?.templateResolver;
      this.templateListResolver = options?.templateListResolver;
    }
  }

  public async get(id: string): Promise<WorkflowTemplate> {
    const resolved = await this.templateResolver?.(id);
    if (resolved) {
      return workflowTemplateSchema.parse(resolved);
    }

    const template = await this.getBase(id);
    return this.applyOverlay(template);
  }

  private async getBase(id: string): Promise<WorkflowTemplate> {
    const cached = this.cache.get(id);

    if (cached) {
      return cached;
    }

    const filePath = path.join(this.workflowDirectory, `${id}.workflow.json`);
    const raw = await fs.readFile(filePath, "utf8");
    const template = workflowTemplateSchema.parse(JSON.parse(raw));
    this.cache.set(id, template);
    return template;
  }

  private async applyOverlay(template: WorkflowTemplate): Promise<WorkflowTemplate> {
    if (!this.overlayResolver) {
      return template;
    }
    return (await this.overlayResolver(template)) ?? template;
  }

  public async list(): Promise<WorkflowTemplate[]> {
    const resolvedTemplates: WorkflowTemplate[] = this.templateListResolver
      ? (await this.templateListResolver()).map((template) => workflowTemplateSchema.parse(template) as WorkflowTemplate)
      : [];
    const templatesById = new Map<string, WorkflowTemplate>(resolvedTemplates.map((template) => [template.id, template]));
    let entries: string[] = [];
    try {
      entries = await fs.readdir(this.workflowDirectory);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
    }
    const ids = entries
      .filter((entry) => entry.endsWith(".workflow.json"))
      .map((entry) => entry.slice(0, -".workflow.json".length))
      .sort();

    for (const template of await Promise.all(ids.map((id) => this.get(id)))) {
      if (!templatesById.has(template.id)) {
        templatesById.set(template.id, template);
      }
    }

    return Array.from(templatesById.values()).sort((left, right) => left.id.localeCompare(right.id));
  }
}

export function loadWorkflowTemplates(workflowDirectory: string): WorkflowRegistry {
  return new WorkflowRegistry(workflowDirectory);
}
