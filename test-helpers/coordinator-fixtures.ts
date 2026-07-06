import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import type { ModelGateway } from "../src/model-runtime";

export async function createTestBaseDir(): Promise<string> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-"));
  await fs.mkdir(path.join(baseDir, "repo"), { recursive: true });
  await fs.mkdir(path.join(baseDir, "workflows"), { recursive: true });
  await fs.cp(path.resolve(process.cwd(), "src", "skills", "manifests"), path.join(baseDir, "src", "skills", "manifests"), { recursive: true });
  return baseDir;
}

export function createCodingEditGateway(readmeContent: string): ModelGateway {
  return createSingleFileCodingEditGateway("README.md", readmeContent);
}

export function createSingleFileCodingEditGateway(filePath: string, content: string): ModelGateway {
  return {
    async generate(request) {
      if (request.promptKind === "coding-implementation-branch") {
        const targetPath = path.join(request.run.repoPath, filePath);
        await fs.mkdir(path.dirname(targetPath), { recursive: true });
        await fs.writeFile(targetPath, content, "utf8");
        return {
          provider: request.run.workerProvider,
          model: request.run.workerModel ?? "test-model",
          text: `Updated ${filePath} in the isolated workspace.`
        };
      }
      const payload =
        request.promptKind === "coding-plan"
          ? {
              repoFindings: [`${filePath} contains the target content for this fixture.`],
              candidateFiles: [filePath],
              planSteps: [`Read ${filePath}.`, `Propose a bounded ${filePath} edit.`, "Verify before approval."],
              assumptions: [`The fixture repository contains ${filePath}.`],
              unknowns: ["No hidden files are relevant to this fixture."],
              failureModes: ["The approved patch bundle could drift before finalize."],
              requiredTests: ["Run the configured verifier command."],
              doNotTrustWithoutVerifying: ["Do not apply repo writes unless the approved patch hash still matches."]
            }
          : {
              summary: "Update README after approval.",
              rationale: ["Exercise the finalize-time repo write path."],
              risks: ["The patch must remain bound to the approval hash."],
              edits: [
                {
                  path: filePath,
                  content,
                  rationale: "Bounded approval-gated repo edit."
                }
              ]
            };

      return {
        provider: request.run.workerProvider,
        model: request.run.workerModel ?? "test-model",
        text: JSON.stringify(payload)
      };
    }
  };
}

export function humanReviewedApproval(note = "Evidence, hashes, and policy class reviewed."): Record<string, unknown> {
  return {
    actorType: "human",
    reviewedEvidence: true,
    reviewedHashes: true,
    reviewedPolicyClass: true,
    reviewerNote: note
  };
}

export async function waitFor<T>(
  operation: () => Promise<T>,
  predicate: (value: T) => boolean,
  options: { timeoutMs?: number; intervalMs?: number } = {}
): Promise<T> {
  const startedAt = Date.now();
  const timeoutMs = options.timeoutMs ?? 5000;
  const intervalMs = options.intervalMs ?? 50;

  for (;;) {
    const value = await operation();

    if (predicate(value)) {
      return value;
    }

    if (Date.now() - startedAt > timeoutMs) {
      throw new Error("Timed out waiting for condition.");
    }

    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}
