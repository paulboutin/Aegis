import { parseAdapterCommand, runAdapterCommand } from "./shared/adapter-command";

export type ImageGenerationFormat = "png" | "jpeg" | "webp";

export interface ImageGenerationRequest {
  prompt: string;
  provider?: string;
  model?: string;
  size?: string;
  format?: ImageGenerationFormat;
  quality?: string;
  style?: string;
  seed?: number;
  metadata?: Record<string, unknown>;
}

export interface ImageGenerationResult {
  image: Buffer;
  mimeType: string;
  provider?: string;
  model?: string;
  revisedPrompt?: string;
}

interface ImageGenerationCommandResponse {
  imageBase64?: string;
  mimeType?: string;
  provider?: string;
  model?: string;
  revisedPrompt?: string;
}

export async function generateImageWithConfiguredAdapter(
  request: ImageGenerationRequest,
  options: {
    adapterCommand?: string[];
    env?: Record<string, string | undefined>;
    timeoutMs?: number;
  } = {}
): Promise<ImageGenerationResult> {
  const command = options.adapterCommand ?? parseAdapterCommand(options.env?.AGENT_HARNESS_IMAGE_GENERATION_COMMAND ?? process.env.AGENT_HARNESS_IMAGE_GENERATION_COMMAND);
  if (!command.length) {
    throw new Error("Image generation is not configured. Set AGENT_HARNESS_IMAGE_GENERATION_COMMAND or provide an adapter command that returns JSON with imageBase64.");
  }
  const stdout = await runAdapterCommand(command, `${JSON.stringify(request)}\n`, {
    timeoutMs: options.timeoutMs ?? 300_000,
    maxBuffer: 50 * 1024 * 1024,
    adapterName: "Image generation adapter",
    env: {
      ...process.env,
      ...(options.env ?? {})
    }
  });
  const parsed = JSON.parse(stdout.trim()) as ImageGenerationCommandResponse;
  if (!parsed.imageBase64) {
    throw new Error("Image generation adapter returned no imageBase64 value.");
  }
  const image = Buffer.from(parsed.imageBase64, "base64");
  const mimeType = parsed.mimeType || mimeTypeFromFormat(request.format ?? "png");
  assertGeneratedImageFormat(image, mimeType);
  return {
    image,
    mimeType,
    provider: parsed.provider ?? request.provider,
    model: parsed.model ?? request.model,
    revisedPrompt: parsed.revisedPrompt
  };
}

export function mimeTypeFromFormat(format: ImageGenerationFormat): string {
  if (format === "jpeg") {
    return "image/jpeg";
  }
  if (format === "webp") {
    return "image/webp";
  }
  return "image/png";
}

export function extensionFromImageMimeType(mimeType: string): ImageGenerationFormat {
  if (mimeType === "image/jpeg") {
    return "jpeg";
  }
  if (mimeType === "image/webp") {
    return "webp";
  }
  return "png";
}

function assertGeneratedImageFormat(image: Buffer, mimeType: string): void {
  if (mimeType === "image/png" && !image.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    throw new Error("Image generation adapter returned bytes that are not a PNG image.");
  }
  if (mimeType === "image/jpeg" && !(image[0] === 0xff && image[1] === 0xd8)) {
    throw new Error("Image generation adapter returned bytes that are not a JPEG image.");
  }
  if (mimeType === "image/webp" && !(image.subarray(0, 4).toString("ascii") === "RIFF" && image.subarray(8, 12).toString("ascii") === "WEBP")) {
    throw new Error("Image generation adapter returned bytes that are not a WebP image.");
  }
}
