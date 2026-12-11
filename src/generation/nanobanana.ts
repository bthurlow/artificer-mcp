import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { registerTool } from '../utils/register.js';
import { magick, tempPath } from '../utils/exec.js';
import { getGenAIClient } from './client.js';
import { getProvider } from '../storage/providers/registry.js';
import { resolveInput, type ResolvedInput } from '../utils/resource.js';
import { type NanobananaGenerateImageParams, nanobananaGenerateImageSchema } from './types.js';
import {
  formatFromExtension,
  imageDimensions,
  sniffImageFormat,
  sniffImageMime,
} from './image-bytes.js';

/**
 * Make the bytes match the format the output extension promises.
 *
 * The model picks its own encoding (in practice JPEG, even for a `.png`
 * request), and the Gemini API has no output-MIME option; that is
 * Vertex-only. So convert locally when the bytes and the extension
 * disagree. Bytes that already match are written untouched.
 */
/**
 * Time allowed for converting one generated image. An 8K JPEG (10880×6120)
 * took 35 s to become an 85 MB PNG (TODO #39), past magick's 30 s default.
 */
const CONVERT_TIMEOUT = 300_000;

export async function matchRequestedFormat(
  bytes: Buffer,
  outputPath: string,
  apiMime: string | undefined,
): Promise<{ bytes: Buffer; mime: string; note?: string; path?: string }> {
  const actual = sniffImageFormat(bytes);
  const ext = extname(outputPath).slice(1).toLowerCase();
  const wanted = formatFromExtension(ext);
  if (!actual || !wanted || actual === wanted) {
    const note =
      actual && ext && !wanted
        ? `${actual.magick} bytes; .${ext} is not a format this tool converts to`
        : undefined;
    return { bytes, mime: actual?.mime ?? apiMime ?? 'image/png', note };
  }
  const src = tempPath(`.${actual.ext}`);
  const dst = tempPath(`.${wanted.ext}`);
  try {
    await writeFile(src, bytes);
    await magick([src, `${wanted.magick}:${dst}`], { timeout: CONVERT_TIMEOUT });
    return {
      bytes: await readFile(dst),
      mime: wanted.mime,
      note: `converted from ${actual.magick} to ${wanted.magick}`,
    };
  } catch (error) {
    // The image is already paid for: never lose it to a failed conversion.
    // Keep the model's bytes, under their real extension, next to the output.
    const reason = (error instanceof Error ? error.message : String(error)).split('\n')[0];
    return {
      bytes,
      mime: actual.mime,
      path: `${outputPath.slice(0, outputPath.length - extname(outputPath).length)}.${actual.ext}`,
      note: `WARNING: converting ${actual.magick} to ${wanted.magick} failed (${reason}); saved the original ${actual.magick} instead`,
    };
  } finally {
    await Promise.all([rm(src, { force: true }), rm(dst, { force: true })]);
  }
}

/**
 * Infer an image MIME type from a file path extension.
 * Defaults to image/png when the extension is missing or unknown.
 */
function mimeFromPath(path: string): string {
  const ext = extname(path).slice(1).toLowerCase();
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
    case 'heic':
      return 'image/heic';
    case 'heif':
      return 'image/heif';
    case 'gif':
      return 'image/gif';
    case '':
    case 'png':
    default:
      return 'image/png';
  }
}

/**
 * Catch argument combinations the API answers with a 400, before the call
 * (and before any reference image is fetched). Returns the problem, or
 * undefined when the request is fine to send.
 */
export function nanobananaRequestProblem(p: {
  prompt?: string;
  output: string;
  reference_images?: string[];
  aspect_ratio?: string;
  background?: string;
  task?: string;
  mask?: string;
}): string | undefined {
  if (p.mask) {
    if (p.task === 'upscale') return 'mask and task "upscale" do not combine: pick one.';
    if (!p.reference_images?.length) {
      return 'mask needs the image to edit as reference_images[0] (the base image the mask covers).';
    }
  }
  if (p.task === 'upscale') {
    if (!p.reference_images?.length) {
      return 'task "upscale" needs 1–14 reference_images (the images to upscale).';
    }
    if (p.prompt?.trim()) {
      return 'task "upscale" takes no prompt: the API rejects one. Drop prompt.';
    }
    if (p.aspect_ratio) {
      return 'task "upscale" keeps each input\'s aspect ratio: the API rejects aspect_ratio. Drop it.';
    }
  } else if (!p.prompt?.trim()) {
    return 'prompt is required (only task "upscale" runs without one).';
  }
  if (p.background === 'transparent' && /\.jpe?g$/i.test(p.output)) {
    return 'background "transparent" needs an output format with alpha: use .png (or .webp), not .jpg.';
  }
  return undefined;
}

/**
 * Check a mask against its base image before a masked edit: the API wants a
 * PNG mask of exactly the base image's size (TODO #40). Returns the problem,
 * or undefined. A size it cannot read is left for the API to judge.
 */
export function maskProblem(mask: Buffer, base: Buffer): string | undefined {
  const format = sniffImageFormat(mask);
  if (format?.mime !== 'image/png') {
    return `mask must be a PNG (the API rejects ${format?.magick ?? 'other formats'}). Save the mask as .png.`;
  }
  const m = imageDimensions(mask);
  const b = imageDimensions(base);
  if (m && b && (m.width !== b.width || m.height !== b.height)) {
    return `mask is ${m.width}×${m.height} but the base image (reference_images[0]) is ${b.width}×${b.height}; they must match.`;
  }
  return undefined;
}

/**
 * Lay a masked edit's result back over its base image through the mask, so
 * pixels outside the mask are exactly the base's (TODO #40: the model keeps
 * them only to ~1/255). The result is scaled to the base's size, the mask
 * becomes its alpha, and it goes Over the base: black keeps the base, white
 * takes the result, grey blends. Returns PNG bytes. Throws on failure.
 */
export async function compositeThroughMask(
  generated: Buffer,
  basePath: string,
  maskPath: string,
): Promise<{ bytes: Buffer; note: string }> {
  const genFormat = sniffImageFormat(generated);
  const src = tempPath(`.${genFormat?.ext ?? 'png'}`);
  const dst = tempPath('.png');
  try {
    await writeFile(src, generated);
    // Header read for PNG/JPEG; ImageMagick for anything else (WebP, HEIC).
    let baseDims = imageDimensions(await readFile(basePath));
    if (!baseDims) {
      const [width, height] = (await magick(['identify', '-format', '%w %h', basePath]))
        .trim()
        .split(/\s+/)
        .map(Number);
      baseDims = { width, height };
    }
    const genDims = imageDimensions(generated);
    const size = `${baseDims.width}x${baseDims.height}`;
    await magick(
      [
        basePath,
        '(',
        src,
        '-resize',
        `${size}!`,
        '(',
        maskPath,
        '-alpha',
        'off',
        '-colorspace',
        'gray',
        ')',
        '-alpha',
        'off',
        '-compose',
        'CopyOpacity',
        '-composite',
        ')',
        '-compose',
        'Over',
        '-composite',
        `PNG:${dst}`,
      ],
      { timeout: CONVERT_TIMEOUT },
    );
    const resized =
      genDims && (genDims.width !== baseDims.width || genDims.height !== baseDims.height)
        ? `, scaled from ${genDims.width}×${genDims.height}`
        : '';
    return {
      bytes: await readFile(dst),
      note: `composited over the base through the mask${resized}`,
    };
  } finally {
    await Promise.all([rm(src, { force: true }), rm(dst, { force: true })]);
  }
}

/**
 * Register the nano-banana (Gemini image models) generation tool with the MCP server.
 *
 * Unlike Imagen (`generateImages` endpoint), nano-banana uses `generateContent`
 * with IMAGE response modality and accepts both text prompts and reference
 * images as multimodal `parts` — enabling generation, edit, and composite
 * through a single tool.
 */
export function registerNanobananaTools(server: McpServer): void {
  registerTool<NanobananaGenerateImageParams>(
    server,
    'gemini_nanobanana_generate_image',
    'Generate, edit or upscale an image via Gemini nano-banana (default gemini-nano-banana-3). Pass reference_images for edit/composite/style-transfer, image_size ("2K"/"4K"/"8K") for more than the ~1K default, background "transparent" for an alpha PNG, mask (a PNG, white = change) to edit only part of reference_images[0], or task "upscale" (no prompt) to upscale the reference images. The file format follows the output extension (png/jpg/webp/gif), converting when the model returns a different encoding. Uses GOOGLE_API_KEY.',
    nanobananaGenerateImageSchema.shape,
    async ({
      model,
      prompt,
      output,
      reference_images,
      aspect_ratio,
      image_size,
      thinking_level,
      background,
      task,
      mask,
      mask_composite,
      include_text,
    }) => {
      const problem = nanobananaRequestProblem({
        prompt,
        output,
        reference_images,
        aspect_ratio,
        background,
        task,
        mask,
      });
      if (problem) throw new Error(problem);
      const client = getGenAIClient();

      // Resolve reference images (and the mask) through the storage abstraction so remote URIs work.
      const resolvedRefs: ResolvedInput[] = [];
      let resolvedMask: ResolvedInput | undefined;
      try {
        if (reference_images) {
          for (const refPath of reference_images) {
            resolvedRefs.push(await resolveInput(refPath));
          }
        }
        if (mask) resolvedMask = await resolveInput(mask);

        // Build the multimodal parts array: prompt text (none for upscale) + any reference images.
        // A masked edit tags reference_images[0] BASE_IMAGE and the mask MASK (Part.imageMetadata).
        const parts: Array<{
          text?: string;
          inlineData?: { mimeType: string; data: string };
          imageMetadata?: { referenceType: 'BASE_IMAGE' | 'MASK' };
        }> = prompt?.trim() ? [{ text: prompt }] : [];
        let baseBytes: Buffer | undefined;
        if (reference_images) {
          for (let i = 0; i < reference_images.length; i++) {
            const bytes = await readFile(resolvedRefs[i].localPath);
            if (i === 0) baseBytes = bytes;
            parts.push({
              inlineData: {
                // Trust the bytes over the name: a reused output may carry the
                // wrong extension (JPEG in a .png, TODO #25).
                mimeType: sniffImageMime(bytes) ?? mimeFromPath(reference_images[i]),
                data: bytes.toString('base64'),
              },
              ...(resolvedMask && i === 0
                ? { imageMetadata: { referenceType: 'BASE_IMAGE' as const } }
                : {}),
            });
          }
        }
        if (resolvedMask && baseBytes) {
          const maskBytes = await readFile(resolvedMask.localPath);
          const bad = maskProblem(maskBytes, baseBytes);
          if (bad) throw new Error(bad);
          // Right after the base image, so the pair reads together.
          parts.splice(parts.findIndex((p) => p.imageMetadata) + 1, 0, {
            inlineData: { mimeType: 'image/png', data: maskBytes.toString('base64') },
            imageMetadata: { referenceType: 'MASK' },
          });
        }

        const responseModalities = include_text ? ['IMAGE', 'TEXT'] : ['IMAGE'];

        // Nano-banana models take aspect ratio as a generation-config hint when supported.
        const config: Record<string, unknown> = { responseModalities };
        const imageConfig: Record<string, string> = {};
        if (aspect_ratio) imageConfig.aspectRatio = aspect_ratio;
        // Only sent when asked for, so existing calls keep the API's 1K default.
        if (image_size) imageConfig.imageSize = image_size;
        // The SDK's Background / ImageTask enums are the upper-case names.
        if (background) imageConfig.background = background.toUpperCase();
        if (task) imageConfig.task = task.toUpperCase();
        if (Object.keys(imageConfig).length > 0) config.imageConfig = imageConfig;
        if (thinking_level) config.thinkingConfig = { thinkingLevel: thinking_level.toUpperCase() };

        // The @google/genai SDK typings for generateContent are strict on unions;
        // cast through unknown for the multimodal parts + imageConfig fields.
        const response = await client.models.generateContent({
          model,
          contents: [{ role: 'user', parts }],
          config,
        } as unknown as Parameters<typeof client.models.generateContent>[0]);

        const candidate = response.candidates?.[0];
        const responseParts = candidate?.content?.parts ?? [];

        const lines: string[] = [];
        let written = 0;
        let imageIndex = 0;
        const ext = extname(output) || '.png';
        const base = output.slice(0, -ext.length);

        for (const part of responseParts) {
          // Interim "thought" images and text from the thinking image models are not the result.
          if ((part as { thought?: boolean }).thought) continue;
          const inline = (part as { inlineData?: { data?: string; mimeType?: string } }).inlineData;
          const text = (part as { text?: string }).text;
          if (inline?.data) {
            imageIndex++;
            const requested = imageIndex === 1 ? output : `${base}_${imageIndex}${ext}`;
            let image: Buffer = Buffer.from(inline.data, 'base64');
            let compositeNote: string | undefined;
            if (resolvedMask && mask_composite !== false) {
              try {
                const c = await compositeThroughMask(
                  image,
                  resolvedRefs[0].localPath,
                  resolvedMask.localPath,
                );
                image = c.bytes;
                compositeNote = c.note;
              } catch (error) {
                // Keep the paid result as the model returned it.
                const reason = (error instanceof Error ? error.message : String(error)).split(
                  '\n',
                )[0];
                compositeNote = `WARNING: compositing over the base failed (${reason}); saved the model's image as returned`;
              }
            }
            // Sniffs the bytes, so a composited PNG is recognized as such.
            const out = await matchRequestedFormat(image, requested, inline.mimeType);
            // A failed conversion saves the original bytes under their own extension.
            const path = out.path ?? requested;
            await getProvider(path).write(path, out.bytes, out.mime);
            written++;
            const dims = imageDimensions(image);
            const details = [
              dims ? `${dims.width}×${dims.height}` : undefined,
              compositeNote,
              out.note,
            ].filter(Boolean);
            lines.push(
              `Image ${imageIndex}: saved to ${path}${details.length ? ` (${details.join(', ')})` : ''}`,
            );
          } else if (text) {
            lines.push(`Text: ${text}`);
          }
        }

        if (written === 0) {
          const finishReason = candidate?.finishReason;
          const safety = candidate?.safetyRatings
            ?.filter((r) => r.blocked)
            ?.map((r) => r.category)
            ?.join(', ');
          const reason =
            safety && safety.length > 0
              ? `blocked by safety filter (${safety})`
              : finishReason
                ? `finishReason=${finishReason}`
                : 'no image data returned';
          lines.unshift(`No images were generated — ${reason}.`);
        }

        return {
          content: [{ type: 'text', text: lines.join('\n') }],
        };
      } finally {
        await Promise.all([...resolvedRefs, resolvedMask].map((r) => r?.cleanup?.()));
      }
    },
  );
}
