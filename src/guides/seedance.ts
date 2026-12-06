import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerTool } from '../utils/register.js';
import { z } from 'zod';

const SEEDANCE_GUIDE = `# ByteDance Seedance Video — Prompt Guide

## What this model is best for
ByteDance's Seedance is a premium-tier video model with multi-reference inputs, native audio, and start/end-frame control. Seedance 2.5 is the newest (native 30-second shots); 2.0 and 2.0 Fast cover multi-reference and cheaper work. Best for high-quality social and ad content where Veo pricing is too high but mid-tier (Wan / Hailuo) is too low.

## Picking a model
| Slug | Generation | Modality | Audio | Cost (720p) | Best for |
|------|-----------|----------|-------|-------------|----------|
| \`seedance-2-t2v\` | 2.0 | t2v | yes | $0.30/s | Latest premium t2v |
| \`seedance-2-i2v\` | 2.0 | i2v | yes | $0.30/s | Latest premium i2v |
| \`seedance-2-ref-to-video\` | 2.0 | multi-ref | yes | $0.30/s (0.6× w/ video) | Up to 9 imgs / 3 vids / 3 audios |
| \`seedance-2-fast-t2v\` | 2.0 fast | t2v | yes | $0.24/s | Cheaper Seedance 2 t2v |
| \`seedance-2-fast-i2v\` | 2.0 fast | i2v | yes | $0.24/s | Cheaper Seedance 2 i2v |
| \`seedance-2-fast-ref\` | 2.0 fast | multi-ref | yes | $0.24/s | Cheaper multi-ref |

## Retired: Seedance 1.0 and 1.5
fal deprecated every Seedance 1.0 route (Pro, Pro Fast, Lite) and retired 1.5 Pro on 2026-11-11, after which its requests went to MiniMax H3 Max. All of them were dropped from the catalog on 2026-12-06. Use Seedance 2.0 / 2.0 Fast for the same jobs, or 2.5 for long single shots.

## Known strengths
- **Multi-reference fusion** — up to 9 image refs, 3 video refs, 3 audio refs in one call (Seedance 2.0). Unique on fal.
- Native audio output on every current route.
- Start / end-frame control on i2v variants.
- Camera-fixed mode (locks the camera position) for stable shots.

## Known weaknesses
- Pricing higher than Hailuo / Wan mid-tier.
- Multi-ref input shape is the most complex in the catalog — easy to mis-pass.

## Input requirements
- **prompt** (required, all variants).
- **image** (required for i2v) — maps to \`image_url\`.
- For start/end-frame i2v: pass \`extra_params: { end_image_url: <url> }\` alongside the structural \`image\`.
- For multi-ref variants: pass \`extra_params: { reference_image_urls: [...], image_urls: [...], video_urls: [...], audio_urls: [...] }\` arrays. Use the relevant array for the inputs you have. Up to 9 image refs total on Seedance 2.0.
- \`generate_audio\` boolean (default true on most variants) — set false to skip audio.
- \`camera_fixed\` boolean — locks camera if true.

## Prompt structure
Seedance handles directorial vocabulary well — shot types, camera moves, lighting cues are respected. For multi-ref, the prompt describes the desired scene; the references provide the identity / style / motion anchors.

## Example prompts
- T2V: \`prompt: "Wide cinematic shot of a sailboat at sunset, gentle wave motion, ambient ocean audio"\`
- I2V with end frame: \`prompt: "smooth dolly-in", extra_params: { end_image_url: tighter-shot.jpg }\`
- Multi-ref: \`prompt: "the subject from the first reference performing the action from the second reference, in the style of the third", extra_params: { reference_image_urls: [a.jpg, b.jpg, c.jpg] }\`

## Access routes
| Slug | fal endpoint |
|------|--------------|
| \`seedance-2-t2v\` | \`bytedance/seedance-2.0/text-to-video\` |
| \`seedance-2-i2v\` | \`bytedance/seedance-2.0/image-to-video\` |
| \`seedance-2-ref-to-video\` | \`bytedance/seedance-2.0/reference-to-video\` |
| \`seedance-2-fast-t2v\` | \`bytedance/seedance-2.0/fast/text-to-video\` |
| \`seedance-2-fast-i2v\` | \`bytedance/seedance-2.0/fast/image-to-video\` |
| \`seedance-2-fast-ref\` | \`bytedance/seedance-2.0/fast/reference-to-video\` |

## Newer routes (added 2026-09-24)
Added in the 2026-09-24 fal catalog refresh. Model descriptions are fal's own; inputs come from each route's committed spec (\`src/catalog/fal-specs/<slug>/openapi.json\`). The sections above predate these routes and were not re-verified against them, so check a newer model's spec before assuming it matches.

| Slug | Model (fal's description) | Inputs (**required**, then notable) |
|------|----------------------------|--------------------------------------|
| \`seedance-2.5-t2v\` | Dreamina Seedance 2.5 generates native 30-second single-shot video at up to 720p from a single text prompt, reasoning about the whole shot at once so motion,… | **\`prompt\`**, \`aspect_ratio\`, \`resolution\`, \`duration\` (+4 more) |
| \`seedance-2.5-i2v\` | Dreamina Seedance 2.5 animates a single still into a native 30-second clip at up to 720p, extending one frame into continuous, coherent motion without the dr… | **\`prompt\`**, **\`image_url\`**, \`aspect_ratio\`, \`resolution\`, \`duration\`, \`end_image_url\` (+4 more) |
| \`seedance-2.5-ref\` | Dreamina Seedance 2.5 generates video from up to 50 multimodal references images, video, audio, and style inputs, locking a character, set, and palette acros… | **\`prompt\`**, \`image_urls\`, \`aspect_ratio\`, \`resolution\`, \`duration\` (+8 more) |

## Last verified
2026-12-06 — Seedance 1.0 and 1.5 dropped (deprecated or retired by fal). 2026-08-15 — Seedance 2.0 pricing re-synced (1080p at $0.682/s plus a cheaper 4k token rate). Prompt guidance is unchanged since the 2026-04-28 initial seed.

## Official references
- https://fal.ai/models/bytedance/seedance-2.0/text-to-video
`;

export function registerSeedancePromptGuide(server: McpServer): void {
  registerTool<Record<string, never>>(
    server,
    'seedance_prompt_guide',
    'Reference guide for ByteDance Seedance Video — 2.5 and 2.0 / 2.0 Fast across t2v / i2v / multi-reference. Native audio + start-end-frame control + multi-ref fusion. No API call — pure reference.',
    z.object({}).shape,
    async () => ({ content: [{ type: 'text', text: SEEDANCE_GUIDE }] }),
  );
}
