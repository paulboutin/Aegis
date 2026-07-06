import { parseAdapterCommand, runAdapterCommand } from "./shared/adapter-command";

export interface PresentationGenerationRequest {
  prompt: string;
  provider?: string;
  model?: string;
  slideCount?: number;
  format?: "pptx";
  theme?: string;
  metadata?: Record<string, unknown>;
}

export interface PresentationGenerationResult {
  content: Buffer;
  mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  provider?: string;
  model?: string;
  revisedPrompt?: string;
}

interface PresentationGenerationCommandResponse {
  pptxBase64?: string;
  mimeType?: string;
  provider?: string;
  model?: string;
  revisedPrompt?: string;
}

export async function generatePresentationWithConfiguredAdapter(
  request: PresentationGenerationRequest,
  options: {
    adapterCommand?: string[];
    env?: Record<string, string | undefined>;
    timeoutMs?: number;
  } = {}
): Promise<PresentationGenerationResult> {
  const command = options.adapterCommand ?? parseAdapterCommand(options.env?.AGENT_HARNESS_PRESENTATION_GENERATION_COMMAND ?? process.env.AGENT_HARNESS_PRESENTATION_GENERATION_COMMAND);
  if (!command.length) {
    throw new Error("Presentation generation is not configured. Set AGENT_HARNESS_PRESENTATION_GENERATION_COMMAND or provide an adapter command that returns JSON with pptxBase64.");
  }
  const stdout = await runAdapterCommand(command, `${JSON.stringify({ ...request, format: "pptx" })}\n`, {
    timeoutMs: options.timeoutMs ?? 300_000,
    maxBuffer: 100 * 1024 * 1024,
    adapterName: "Presentation generation adapter",
    env: {
      ...process.env,
      ...(options.env ?? {})
    }
  });
  const parsed = JSON.parse(stdout.trim()) as PresentationGenerationCommandResponse;
  if (!parsed.pptxBase64) {
    throw new Error("Presentation generation adapter returned no pptxBase64 value.");
  }
  const content = Buffer.from(parsed.pptxBase64, "base64");
  assertPptx(content);
  return {
    content,
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    provider: parsed.provider ?? request.provider,
    model: parsed.model ?? request.model,
    revisedPrompt: parsed.revisedPrompt
  };
}

function assertPptx(content: Buffer): void {
  if (content.subarray(0, 2).toString("utf8") !== "PK") {
    throw new Error("Presentation generation adapter returned bytes that are not a PPTX zip package.");
  }
  if (!content.toString("latin1").includes("ppt/presentation.xml")) {
    throw new Error("Presentation generation adapter returned a zip package without ppt/presentation.xml.");
  }
}
