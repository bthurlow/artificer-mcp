import { z } from 'zod';

/**
 * Resolve a model default, preferring an environment override when set.
 * Lets operators pin models in `.mcp.json` env without editing callers.
 */
export const envDefault = (envVar: string, fallback: string): string =>
  process.env[envVar]?.trim() || fallback;

// ── gemini_nanobanana_generate_image ───────────────────────────────────────

export interface NanobananaGenerateImageParams {
  model: string;
  prompt?: string;
  output: string;
  reference_images?: string[];
  aspect_ratio?: string;
  image_size?: '512' | '1K' | '2K' | '4K' | '8K';
  thinking_level?: 'minimal' | 'medium' | 'high';
  background?: 'auto' | 'opaque' | 'transparent';
  task?: 'upscale';
  mask?: string;
  mask_composite: boolean;
  include_text: boolean;
}

export const nanobananaGenerateImageSchema = z.object({
  model: z
    .string()
    .default(envDefault('ARTIFICER_NANOBANANA_MODEL', 'gemini-nano-banana-3'))
    .describe(
      'Gemini image model ID (nano-banana family). Default: gemini-nano-banana-3 (Nano Banana 3). Siblings: gemini-nano-banana-2.1 (same price, no 8K), gemini-3.1-flash-image (Nano Banana 2, the only one with 512), gemini-3.1-flash-lite-image (1K only), gemini-3-pro-image (Nano Banana Pro). gemini-2.5-flash-image shuts down 2027-03-15. Override the default via ARTIFICER_NANOBANANA_MODEL env var.',
    ),
  prompt: z
    .string()
    .optional()
    .describe(
      'Text prompt. If reference_images are provided, describe the edit or composition. Required, except with task "upscale", which rejects a prompt.',
    ),
  output: z.string().describe('Output path for the generated image (e.g., "./output.png").'),
  reference_images: z
    .array(z.string())
    .max(14)
    .optional()
    .describe(
      'Optional local paths to reference images (up to 14). When provided, nano-banana uses them as visual context — enabling edits, composites, style transfer, and reference-guided generation. With task "upscale", these are the images to upscale.',
    ),
  aspect_ratio: z
    .string()
    .optional()
    .describe(
      'Optional aspect ratio hint, e.g. "1:1", "3:4", "4:3", "9:16", "16:9", "21:9". Nano Banana 3 adds "1:4", "4:1", "1:8" and "8:1". Not allowed with task "upscale".',
    ),
  image_size: z
    .enum(['512', '1K', '2K', '4K', '8K'])
    .optional()
    .describe(
      'Output resolution tier. Omit for the API default, 1K (e.g. 896×1200 at 3:4), or 2K with task "upscale". Larger tiers cost more per image; see gemini_nanobanana_prompt_guide for per-tier pricing. "8K" is Nano Banana 3 only; "512" is Nano Banana 2 (gemini-3.1-flash-image) only. Older models may reject it.',
    ),
  thinking_level: z
    .enum(['minimal', 'medium', 'high'])
    .optional()
    .describe(
      'Nano Banana 3 only: how much the model reasons before drawing. Omit for the API default, "medium". "high" helps complex layouts and text; "minimal" is fastest. No effect with task "upscale".',
    ),
  background: z
    .enum(['auto', 'opaque', 'transparent'])
    .optional()
    .describe(
      'Nano Banana 3 only. "transparent" returns a PNG with an alpha channel, so the output must be .png (or .webp/.gif, converted locally); .jpg is rejected. Omit for the API default, "auto".',
    ),
  task: z
    .enum(['upscale'])
    .optional()
    .describe(
      'Nano Banana 3 only. "upscale" upscales each reference image to image_size (default 2K) without changing its content: pass 1–14 reference_images and no prompt or aspect_ratio. Returns one image per input, in order (output, output_2, ...). 8K needs a 2K-tier input.',
    ),
  mask: z
    .string()
    .optional()
    .describe(
      'Nano Banana 3 only: masked edit. Path to a PNG mask the same size as the base image, which is reference_images[0]. White pixels (>127) mark the area to change; black is kept. The prompt describes the change in that area. Further reference_images are context (e.g. the object to put there). Base image between 512×512 and ~2K. Not with task "upscale".',
    ),
  mask_composite: z
    .boolean()
    .default(true)
    .describe(
      "With mask: composite the result back over the base image through the mask, so pixels outside the mask are exactly the base's (grey mask edges blend). The result is scaled to the base image's size first, so image_size cannot enlarge a masked edit. Use a .png output to keep it exact. false saves the model's image as returned (outside pixels drift slightly, ~1/255).",
    ),
  include_text: z
    .boolean()
    .default(false)
    .describe(
      'If true, request text modality alongside image — any narration returned is included in the response.',
    ),
});

// ── gemini_generate_speech (TTS) ───────────────────────────────────────────

export interface GenerateSpeechParams {
  model: string;
  text: string;
  output: string;
  voice?: string;
  language_code?: string;
  style?: string;
}

export const generateSpeechSchema = z.object({
  model: z
    .string()
    .default(envDefault('ARTIFICER_TTS_MODEL', 'gemini-3.8-flash-tts'))
    .describe(
      'Gemini TTS model ID. Default: gemini-3.8-flash-tts (override via ARTIFICER_TTS_MODEL env var). Also valid: gemini-3.8-flash-lite-tts (cheaper, 100+ languages). The preview TTS models (gemini-3.1-flash-tts-preview, gemini-2.5-flash-preview-tts, gemini-2.5-pro-preview-tts) shut down 2026-12-18; do not use them.',
    ),
  text: z
    .string()
    .describe(
      'Text to speak. Keep under ~1000 chars per call for best results. On the default 3.8 models it is read verbatim, so put delivery instructions in `style`, not here (inline <tags> for momentary sounds are fine). The preview models also accept style prompts inline (e.g., "Say warmly: Hello baker").',
    ),
  output: z
    .string()
    .describe(
      'Output audio path. .wav is emitted natively; any other extension is transcoded via ffmpeg (requires ffmpeg on PATH).',
    ),
  voice: z
    .string()
    .optional()
    .describe(
      'Prebuilt voice name — "Kore" (warm, calm), "Puck" (upbeat), "Zephyr" (bright), "Charon" (informative), "Fenrir" (excitable), "Leda" (youthful), "Aoede" (breezy), "Orus" (firm), "Sage" (clear). See Gemini TTS docs for full list. When omitted, falls back to ARTIFICER_BRAND_SPEC.tts.voice if set, otherwise "Kore".',
    ),
  language_code: z
    .string()
    .optional()
    .describe('Optional ISO-639-1 language code (e.g., "en-US"). Usually auto-detected.'),
  style: z
    .string()
    .optional()
    .describe(
      'Optional style prefix prepended to the text as a natural-language instruction (e.g., "In a warm, encouraging tone"). Concatenated with a colon to the text.',
    ),
});

// ── gemini_generate_music (Lyria 3 batch) ───────────────────────────────────

export interface GenerateMusicParams {
  model: string;
  prompt: string;
  output: string;
  negative_prompt?: string;
}

export const generateMusicSchema = z.object({
  model: z
    .string()
    .default(envDefault('ARTIFICER_LYRIA_MODEL', 'lyria-3-clip-preview'))
    .describe(
      'Lyria 3 model ID. Default: lyria-3-clip-preview (fixed 30-second clip). Also valid: lyria-3-pro-preview (up to ~2 minutes, duration controllable via prompt; emits WAV instead of MP3). Override via ARTIFICER_LYRIA_MODEL env var.',
    ),
  prompt: z
    .string()
    .describe(
      'Music description — genre, mood, instruments, tempo. E.g., "upbeat indie folk with acoustic guitar and claps, 110 bpm, warm". Pro model supports timestamps like "[0:00-0:15] calm intro, [0:15-0:30] build to drop" for structured tracks.',
    ),
  output: z
    .string()
    .describe(
      'Output audio path. Native format: MP3 for clip, WAV for Pro. Other extensions transcoded via ffmpeg.',
    ),
  negative_prompt: z
    .string()
    .optional()
    .describe(
      'Elements to avoid — appended to the prompt as "Avoid: ...". Note: Lyria 3 does not expose a dedicated negative_prompt field like Lyria 2, so this is prompt-engineered guidance rather than a guarantee.',
    ),
});

// ── gemini_generate_music_live (Lyria RealTime) ─────────────────────────────

export interface GenerateMusicLiveParams {
  model: string;
  prompt: string;
  output: string;
  duration_seconds: number;
  temperature?: number;
  seed?: number;
  guidance?: number;
}

export const generateMusicLiveSchema = z.object({
  model: z
    .string()
    .default(envDefault('ARTIFICER_LYRIA_LIVE_MODEL', 'models/lyria-realtime-exp'))
    .describe(
      'Lyria RealTime model ID. Default: models/lyria-realtime-exp. Override via ARTIFICER_LYRIA_LIVE_MODEL env var. This tool opens a WebSocket session, collects audio for duration_seconds, then force-closes.',
    ),
  prompt: z
    .string()
    .describe(
      'Music description — genre, mood, instruments, tempo. Sent as weightedPrompts[0] with weight 1.0.',
    ),
  output: z
    .string()
    .describe(
      'Output audio path. .wav is emitted natively; other extensions transcoded via ffmpeg.',
    ),
  duration_seconds: z
    .number()
    .positive()
    .max(120)
    .default(30)
    .describe(
      'How long to capture audio before closing the session (seconds). Capped at 120s to avoid runaway sessions.',
    ),
  temperature: z
    .number()
    .min(0)
    .max(3)
    .optional()
    .describe('Audio variance. Higher = more variance. Range 0.0–3.0.'),
  seed: z.number().int().optional().describe('Seeds audio generation for reproducibility.'),
  guidance: z
    .number()
    .min(0)
    .max(6)
    .optional()
    .describe('How closely the model follows prompts. Range 0.0–6.0.'),
});

// ── gemini_generate_video ──────────────────────────────────────────────────

export interface GenerateVideoParams {
  model: string;
  prompt: string;
  output: string;
  image?: string;
  duration_seconds?: number;
  aspect_ratio: string;
  resolution: string;
  fps?: number;
  negative_prompt?: string;
  person_generation?: string;
  generate_audio: boolean;
  enhance_prompt: boolean;
  seed?: number;
  poll_interval_seconds: number;
  poll_timeout_seconds: number;
}

export const generateVideoSchema = z.object({
  model: z
    .string()
    .default(envDefault('ARTIFICER_VEO_MODEL', 'veo-3.1-generate-001'))
    .describe(
      'Vertex AI Veo model ID. Default: veo-3.1-generate-001 (override via ARTIFICER_VEO_MODEL env var). Also: veo-3.1-fast-generate-001, veo-3.1-lite-generate-001 (preview). The Gemini API ids (veo-2.0-generate-001, *-generate-preview) are shut down.',
    ),
  prompt: z.string().describe('Text description of the video to generate.'),
  output: z.string().describe('Output path for the generated video (e.g., "./output.mp4").'),
  image: z
    .string()
    .optional()
    .describe(
      'Path to an input image for image-to-video generation. When provided, the video starts from this image.',
    ),
  duration_seconds: z
    .number()
    .positive()
    .optional()
    .describe('Video duration in seconds. Model-dependent; Veo 3.1 takes 4, 6 or 8.'),
  aspect_ratio: z
    .string()
    .default('16:9')
    .describe('Aspect ratio — "16:9" (landscape) or "9:16" (portrait).'),
  resolution: z.string().default('720p').describe('Resolution — "720p" or "1080p".'),
  fps: z.number().int().positive().optional().describe('Frames per second (model-dependent).'),
  negative_prompt: z.string().optional().describe('What to discourage.'),
  person_generation: z
    .string()
    .optional()
    .describe('"dont_allow" or "allow_adult". Omit to use API default.'),
  generate_audio: z
    .boolean()
    .default(false)
    .describe('If true, generate audio alongside video (model-dependent).'),
  enhance_prompt: z
    .boolean()
    .default(false)
    .describe('If true, Gemini rewrites the prompt for better results.'),
  seed: z.number().int().optional().describe('Random seed.'),
  poll_interval_seconds: z
    .number()
    .positive()
    .default(5)
    .describe('How often to check if video generation is complete (seconds).'),
  poll_timeout_seconds: z
    .number()
    .positive()
    .default(300)
    .describe('Maximum time to wait for video generation (seconds). Default 5 minutes.'),
});

// ── gemini_omni_generate_video ─────────────────────────────────────────────

export interface OmniGenerateVideoParams {
  model: string;
  prompt: string;
  output: string;
  image?: string;
  last_frame?: string;
  reference_images?: string[];
  video?: string;
  task?: string;
  aspect_ratio?: string;
  resolution?: string;
  duration_seconds?: number;
  previous_interaction_id?: string;
  seed?: number;
  poll_interval_seconds: number;
  poll_timeout_seconds: number;
}

export const omniGenerateVideoSchema = z.object({
  model: z
    .string()
    .default(envDefault('ARTIFICER_OMNI_VIDEO_MODEL', 'gemini-omni-1.2-flash'))
    .describe(
      'Gemini Omni video model ID. Default: gemini-omni-1.2-flash (override via ARTIFICER_OMNI_VIDEO_MODEL env var).',
    ),
  prompt: z.string().describe('Text prompt describing the video, or the edit to apply.'),
  output: z.string().describe('Output path for the generated video (e.g. "./clip.mp4").'),
  image: z
    .string()
    .optional()
    .describe('Optional source image for image-to-video (the first frame). Local path or URL.'),
  last_frame: z
    .string()
    .optional()
    .describe(
      'Optional end frame for first-to-last-frame interpolation; requires `image` as the first frame. Clips in this mode are 3-10s. Local path or URL.',
    ),
  reference_images: z
    .array(z.string())
    .max(6)
    .optional()
    .describe(
      'Optional reference images for reference-to-video (subject / style consistency). Up to 6 in total, at most 3 per character for up to 2 characters. Local paths or URLs.',
    ),
  video: z
    .string()
    .optional()
    .describe(
      'Optional input video to edit or extend (15s or shorter), sent inline. Pair with task "edit" (describe the change) or "extend" (describe how it continues). To edit or extend a clip this tool just generated, pass previous_interaction_id instead. Video editing and extending are unavailable in the EEA, Switzerland and the UK. Local path or URL.',
    ),
  task: z
    .enum(['text_to_video', 'image_to_video', 'reference_to_video', 'edit', 'extend'])
    .optional()
    .describe(
      'Explicit task mode. Omit to let the model infer it from the prompt and attached media (Google recommends trying that first). "edit" and "extend" need `video` or previous_interaction_id. "extend" adds a 3-10s continuation, using the last 10s of the input, up to 30s in total.',
    ),
  aspect_ratio: z
    .enum(['16:9', '9:16'])
    .optional()
    .describe('Aspect ratio — "16:9" (the API default) or "9:16".'),
  resolution: z
    .enum(['360p', '720p', '1080p', '4k'])
    .optional()
    .describe(
      'Output resolution. "720p" is the API default. "1080p" and "4k" are upscaled from the native generation and cost more (~$0.104/s and ~$0.209/s on 1.2, vs ~$0.07/s at 720p); "360p" is the cheapest (~$0.023/s).',
    ),
  duration_seconds: z
    .number()
    .int()
    .min(3)
    .max(15)
    .optional()
    .describe(
      'Clip length in whole seconds: 3-15 on gemini-omni-1.2-flash (API default 10), but 3-10 for first-to-last-frame (`last_frame`) and for an `extend` continuation.',
    ),
  previous_interaction_id: z
    .string()
    .optional()
    .describe(
      'Interaction id returned by a prior call. Supplying it makes this a stateful follow-up edit of that result ("swap the character", "relight the scene") instead of a fresh generation.',
    ),
  seed: z.number().int().optional().describe('Random seed for reproducibility.'),
  poll_interval_seconds: z
    .number()
    .positive()
    .default(5)
    .describe('How often to poll the interaction for completion (seconds).'),
  poll_timeout_seconds: z
    .number()
    .positive()
    .default(300)
    .describe('Maximum time to wait for generation (seconds). Default 5 minutes.'),
});
