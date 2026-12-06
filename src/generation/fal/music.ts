import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerTool } from '../../utils/register.js';
import { downloadAndWrite } from '../utils/download-and-write.js';
import { getFalClient } from './client.js';
import { runFalJob } from './queue.js';
import { resolveForFal, resolveExtraFiles } from './inputs.js';
import { checkExtraParams } from './extra-params.js';
import { type FalGenerateMusicParams, falGenerateMusicSchema } from './types-audio.js';

const STRUCTURAL_FAL_KEYS = new Set(['prompt', 'lyrics', 'audio_url']);

/**
 * Build the fal music-input payload. Structural args win on collision;
 * collisions on non-structural keys are passed through silently (callers
 * deliberately overriding with extra_params).
 */
export function buildMusicInput(
  args: { prompt?: string; lyrics?: string; audioUrl?: string },
  extra: Record<string, unknown> | undefined,
): { input: Record<string, unknown>; collisions: string[] } {
  const input: Record<string, unknown> = { ...(extra ?? {}) };
  const collisions: string[] = [];

  const assign = (key: string, value: unknown): void => {
    if (value === undefined) return;
    if (key in input && STRUCTURAL_FAL_KEYS.has(key)) {
      collisions.push(key);
    }
    input[key] = value;
  };

  assign('prompt', args.prompt);
  assign('lyrics', args.lyrics);
  assign('audio_url', args.audioUrl);

  return { input, collisions };
}

/**
 * Extract `audio.url` from a fal music / SFX response.
 *
 * Most models return `{ audio: { url: string, ... } }`. Multi-sample
 * models (Mirelo SFX) return `{ audio: [{ url }, ...] }`, one per sample;
 * the first is written (every sample is billed, so pass `num_samples: 1`).
 * If a future model differs, expand the matcher here.
 */
export function extractMusicOutput(data: unknown): string {
  if (typeof data !== 'object' || data === null) {
    throw new Error(
      `fal returned a non-object result (got ${typeof data}); expected { audio: { url } }`,
    );
  }
  const raw = (data as { audio?: unknown }).audio;
  const audio = Array.isArray(raw) ? raw[0] : raw;
  if (typeof audio !== 'object' || audio === null) {
    throw new Error('fal music response missing `audio` field');
  }
  const url = (audio as { url?: unknown }).url;
  if (typeof url !== 'string' || url.length === 0) {
    throw new Error('fal music response `audio.url` missing or not a string');
  }
  return url;
}

export function registerFalMusicTools(server: McpServer): void {
  registerTool<FalGenerateMusicParams>(
    server,
    'fal_generate_music',
    'Generate music, songs, or sound effects via any fal-hosted text-to-audio model. Transport tool — pass explicit `model`. Covers music.general / music.song / music.sfx sub-classes in the catalog. Returns JSON with `audio` (written output) and `source_url`. Uses FAL_KEY env var.',
    falGenerateMusicSchema.shape,
    async (
      {
        model,
        prompt,
        output,
        lyrics,
        reference_audio,
        extra_params,
        extra_files,
        poll_timeout_seconds,
      },
      extra,
    ) => {
      const client = getFalClient();

      const audioResolved = reference_audio
        ? await resolveForFal(reference_audio, (b) => client.storage.upload(b))
        : undefined;
      const extraFilesResolved = await resolveExtraFiles(extra_files, (b) =>
        client.storage.upload(b),
      );

      try {
        const mergedExtra = { ...(extra_params ?? {}), ...extraFilesResolved.resolved };
        const { input, collisions } = buildMusicInput(
          { prompt, lyrics, audioUrl: audioResolved?.url },
          mergedExtra,
        );

        if (collisions.length > 0) {
          // eslint-disable-next-line no-console
          console.error(
            `fal_generate_music: ${collisions.join(', ')} present in extra_params ` +
              `but also as structural arg(s); structural args win. ` +
              `Remove from extra_params to silence this warning.`,
          );
        }

        // Warn about keys fal will drop on the floor. The motivating case:
        // callers pass a top-level `audio_format: "wav"` to MiniMax Music,
        // fal ignores it (the knob is `audio_setting.format`), and the
        // pipeline gets MP3 with no error anywhere. Diagnostic only — the
        // request is still sent exactly as the caller built it.
        for (const warning of await checkExtraParams('fal_generate_music', model, mergedExtra)) {
          // eslint-disable-next-line no-console
          console.error(warning);
        }

        const result = await runFalJob(client, {
          tool: 'fal_generate_music',
          model,
          input,
          logs: false,
          timeoutSeconds: poll_timeout_seconds,
          output,
          extra,
        });

        const audioUrl = extractMusicOutput(result.data);
        const { mime, bytes } = await downloadAndWrite(audioUrl, output, {
          defaultMime: 'audio/mpeg',
        });

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  model,
                  audio: { uri: output, bytes, mime },
                  source_url: audioUrl,
                },
                null,
                2,
              ),
            },
          ],
        };
      } finally {
        await audioResolved?.cleanup?.();
        await extraFilesResolved.cleanup();
      }
    },
  );
}
