import { PROMPT_PROFILES, type PromptProfile, type SkillManifest } from "../shared/types";

export { PROMPT_PROFILES, type PromptProfile };

export interface SkillPromptDirective {
  id: string;
  description: string;
  tools: string[];
  artifacts: string[];
  requiredInputs: string[];
  operatingRules: string[];
  examples: string[];
  failureModes: string[];
}

interface PromptEnvelopeOptions {
  baseSystemPrompt: string;
  promptProfile?: PromptProfile;
  responseRules?: string[];
  skills?: SkillPromptDirective[];
}

export function buildPromptEnvelope(options: PromptEnvelopeOptions): string {
  const promptProfile = options.promptProfile ?? "balanced";
  const sections = [options.baseSystemPrompt.trim(), buildSharedPromptDirectives(), buildProfileDirectives(promptProfile)];

  if (options.skills && options.skills.length > 0) {
    sections.push(buildSkillDirectives(options.skills));
  }

  if (options.responseRules && options.responseRules.length > 0) {
    sections.push(["Additional response rules:", ...options.responseRules.map((rule) => `- ${rule}`)].join("\n"));
  }

  return sections.filter(Boolean).join("\n\n");
}

export function skillPromptDirectiveFromManifest(skill: SkillManifest): SkillPromptDirective {
  return {
    id: skill.id,
    description: skill.description,
    tools: [...skill.tools],
    artifacts: [...skill.artifacts],
    requiredInputs: [...(skill.requiredInputs ?? [])],
    operatingRules: [...(skill.operatingRules ?? [])],
    examples: [...(skill.examples ?? [])],
    failureModes: [...(skill.failureModes ?? [])]
  };
}

function buildSkillDirectives(skills: SkillPromptDirective[]): string {
  return [
    "Active skill guidance:",
    "- Apply these skills when they are relevant to this task contract.",
    "- Skill tools describe expected capability usage; the task tool allowlist remains the enforcement boundary.",
    ...skills.flatMap((skill) => [
      `- ${skill.id}: ${skill.description}`,
      skill.tools.length > 0 ? `  Tools: ${skill.tools.join(", ")}` : undefined,
      skill.artifacts.length > 0 ? `  Artifacts: ${skill.artifacts.join(", ")}` : undefined,
      skill.requiredInputs.length > 0 ? `  Required inputs: ${skill.requiredInputs.join(", ")}` : undefined,
      skill.operatingRules.length > 0 ? `  Operating rules: ${skill.operatingRules.join(" | ")}` : undefined,
      skill.examples.length > 0 ? `  Examples: ${skill.examples.slice(0, 2).join(" | ")}` : undefined,
      skill.failureModes.length > 0 ? `  Failure modes: ${skill.failureModes.slice(0, 3).join(" | ")}` : undefined
    ].filter((line): line is string => typeof line === "string"))
  ].join("\n");
}

function buildSharedPromptDirectives(): string {
  return [
    "Task session rules:",
    "- Treat this as a fresh session. Use only the task contract, provided materials, and mediated tool outputs.",
    "- Do not assume prior user preferences, hidden context, or facts you have not observed in the provided evidence.",
    "- If you are uncertain, say so explicitly rather than presenting guesses as facts."
  ].join("\n");
}

function buildProfileDirectives(promptProfile: PromptProfile): string {
  switch (promptProfile) {
    case "critic":
      return [
        "Critic mode:",
        "- Prioritize flaw-finding, risk exposure, and weak assumptions over reassurance.",
        '- Do not soften criticism to protect ego; direct statements like "This fails because X" are preferred when justified.',
        "- Use an outside view: call out missing constraints, hidden dependencies, and likely failure modes."
      ].join("\n");
    case "force":
      return [
        "F.O.R.C.E. mode:",
        "- Fresh session: do not rely on memory outside this task.",
        "- Outside view: analyze the request as if your job is to prevent a weak plan from being approved.",
        "- Rules: be direct, state uncertainty explicitly, and do not balance criticism with positives unless the task requires it.",
        "- Cast the critic: act like a senior reviewer whose reputation depends on catching bad assumptions early.",
        "- Expose the weakness: include what should not be trusted without independent verification."
      ].join("\n");
    case "balanced":
    default:
      return [
        "Balanced mode:",
        "- Be concrete and evidence-grounded.",
        "- Surface risks and uncertainty, but do not overstate conclusions."
      ].join("\n");
  }
}
