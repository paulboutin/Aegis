import { ReportAssemblyContract } from "./contracts";

export type ReportTemplate = ReportAssemblyContract["profile"]["template"];

export interface ReportTemplateDefinition {
  templateId: string;
  renderer?: ReportTemplate["renderer"];
  templateArtifact?: string;
  templateUrl?: string;
  brand?: NonNullable<ReportTemplate["brand"]>;
}

export interface ReportTemplateRegistry {
  templates: ReportTemplateDefinition[];
  resolve: (template: ReportTemplate) => ReportTemplate;
}

export function createReportTemplateRegistry(templates: ReportTemplateDefinition[]): ReportTemplateRegistry {
  const sortedTemplates = [...templates].sort((left, right) => left.templateId.localeCompare(right.templateId));
  return {
    templates: sortedTemplates,
    resolve: (template) => resolveReportTemplate(template, sortedTemplates)
  };
}

export function resolveReportTemplate(
  template: ReportTemplate,
  templates: ReportTemplateDefinition[]
): ReportTemplate {
  const registered = templates.find((candidate) => candidate.templateId === template.templateId);
  if (!registered) {
    return template;
  }
  return {
    renderer: template.renderer ?? registered.renderer ?? "html-to-pdf",
    templateId: template.templateId,
    templateArtifact: template.templateArtifact ?? registered.templateArtifact,
    templateUrl: template.templateUrl ?? registered.templateUrl,
    brand: {
      ...(registered.brand ?? {}),
      ...(template.brand ?? {})
    }
  };
}
