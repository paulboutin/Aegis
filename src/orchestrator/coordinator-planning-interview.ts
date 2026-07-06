import path from "node:path";

import type {
  CoordinatorMessageContext,
  CoordinatorPlanningInterview,
  CoordinatorToolResult
} from "../shared/types";
import { nonEmptyString, slugifyForId } from "./coordinator-text";

export function planningInterviewFromToolResults(
  results: CoordinatorToolResult[],
  context: CoordinatorMessageContext
): CoordinatorPlanningInterview | undefined {
  const result = results.find((candidate) =>
    candidate.name === "planning.interview" &&
    candidate.status === "completed" &&
    typeof candidate.content === "object" &&
    candidate.content !== null &&
    Array.isArray((candidate.content as { questions?: unknown }).questions)
  );
  return result ? normalizeCoordinatorPlanningInterview(result.content, context) : undefined;
}

export function renderCoordinatorPlanningInterviewMessage(interview: CoordinatorPlanningInterview): string {
  return [
    interview.title,
    interview.intro,
    "Choose one of the recommended answers below, or write your own answer in the chat box."
  ].join("\n\n");
}

export function normalizeCoordinatorPlanningInterview(value: unknown, context: CoordinatorMessageContext): CoordinatorPlanningInterview {
  const record = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const rawQuestions = Array.isArray(record.questions)
    ? record.questions
    : typeof record.question === "object" && record.question !== null
      ? [record.question]
      : [];
  const questions = rawQuestions
    .map(normalizeCoordinatorPlanningInterviewQuestion)
    .filter((question): question is CoordinatorPlanningInterview["questions"][number] => Boolean(question))
    .slice(0, 1);
  if (questions.length > 0) {
    return {
      title: nonEmptyString(record.title) ?? "Planning interview",
      intro: nonEmptyString(record.intro) ?? "I need a few planning choices before I queue coding work.",
      questions
    };
  }
  return defaultCoordinatorPlanningInterview(context);
}

function normalizeCoordinatorPlanningInterviewQuestion(value: unknown): CoordinatorPlanningInterview["questions"][number] | undefined {
  const record = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const options = Array.isArray(record.options)
    ? record.options
      .map(normalizeCoordinatorPlanningInterviewOption)
      .filter((option): option is CoordinatorPlanningInterview["questions"][number]["options"][number] => Boolean(option))
      .slice(0, 4)
    : [];
  if (options.length === 0) {
    return undefined;
  }
  return {
    id: nonEmptyString(record.id) ??
      slugifyForId(nonEmptyString(record.header) ?? nonEmptyString(record.question) ?? "planning-question"),
    header: nonEmptyString(record.header) ?? "Planning choice",
    question: nonEmptyString(record.question) ?? "Which direction should I use?",
    options,
    allowWriteIn: typeof record.allowWriteIn === "boolean" ? record.allowWriteIn : true
  };
}

function normalizeCoordinatorPlanningInterviewOption(value: unknown): CoordinatorPlanningInterview["questions"][number]["options"][number] | undefined {
  const record = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const label = nonEmptyString(record.label);
  if (!label) {
    return undefined;
  }
  return {
    label,
    description: nonEmptyString(record.description) ?? label,
    recommended: typeof record.recommended === "boolean" ? record.recommended : false
  };
}

export function defaultCoordinatorPlanningInterview(context: CoordinatorMessageContext): CoordinatorPlanningInterview {
  const projectLabel = context.requestedRepoPath ? path.basename(context.requestedRepoPath) : "this project";
  return {
    title: "Planning interview",
    intro: `Before I queue coding work for ${projectLabel}, I need the choices that affect scope and risk.`,
    questions: [
      {
        id: "scope",
        header: "Scope",
        question: "How should I scope the first coding pass?",
        options: [
          {
            label: "Small focused patch",
            description: "Make the narrowest change that solves the immediate request, then report remaining follow-ups.",
            recommended: true
          },
          {
            label: "Complete feature pass",
            description: "Handle related UI, backend, tests, and docs in one queued run."
          },
          {
            label: "Investigate first",
            description: "Inspect the codebase and return a plan before any implementation run."
          }
        ],
        allowWriteIn: true
      }
    ]
  };
}
