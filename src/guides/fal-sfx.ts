import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerPromptGuide } from './register-guide.js';

const FAL_SFX_GUIDE = `# fal Sound Effects (grouped) — Prompt Guide

## What's in this guide
Text-to-sound-effect models on fal: Mirelo SFX 2.0, Stable Audio 3 Small SFX and Sonilo V1.1 SFX. All run through \`fal_generate_music\`.

Covered elsewhere: ElevenLabs SFX (\`elevenlabs_sfx_prompt_guide\`), CassetteAI SFX (\`cassette_sfx_prompt_guide\`).

## Picking a model
| Slug | Model | Key inputs (from the fal spec) |
|------|-------|--------------------------------|
| \`mirelo-sfx-2.0\` | Mirelo SFX 2.0. Long takes (up to 600s), sounds to avoid via \`negative_prompt\`. | \`prompt\` (required), \`negative_prompt\`, \`duration\` (0.1–600s, default **30**), \`num_samples\` (1–4, default **2**), \`seed\`, \`upload_audio_format\` (wav/mp3/aac/flac), \`upload_audio_bitrate_kbps\` |
| \`stable-audio-3-sfx-small\` | Stable Audio 3 Small, SFX checkpoint | \`prompt\`, \`duration\` (default 30s), \`negative_prompt\`, \`seed\`, \`num_inference_steps\`, \`guidance_scale\`, \`output_format\` (mp3/wav/flac/ogg/opus/m4a/aac), \`bitrate\` |
| \`sonilo-text-to-sfx\` | Sonilo V1.1 sound effects | \`prompt\`, \`duration\` (0.5–180s, default 8), \`audio_format\` (default **aac**; wav/mp3/flac) |

Prices and status are in the live section at the end of this guide.

## Inputs
\`fal_generate_music\`'s \`prompt\` maps to the fal \`prompt\` key, which all three models use.

Each model names its output-format knob differently: \`upload_audio_format\` (Mirelo), \`output_format\` (Stable Audio 3), \`audio_format\` (Sonilo). The file is saved as the model returns it, so match your output extension to the format you ask for.

## Example calls
\`\`\`
fal_generate_music({
  model: "mirelo-ai/sfx2.0/text-to-audio",
  prompt: "steady rain on a tin roof, distant thunder",
  output: "./rain.wav",
  extra_params: { duration: 20, num_samples: 1, negative_prompt: "music, voices" }
})

fal_generate_music({
  model: "fal-ai/stable-audio-3/small/sfx/text-to-audio",
  prompt: "heavy wooden door slamming in a stone hallway, short reverb tail",
  output: "./door.wav",
  extra_params: { duration: 3, output_format: "wav" }
})

fal_generate_music({
  model: "sonilo/v1.1/text-to-sound-effects",
  prompt: "crowded subway platform, train doors closing, distant announcement",
  output: "./subway.mp3",
  extra_params: { duration: 12, audio_format: "mp3" }
})
\`\`\`

## Gotchas
- **Mirelo bills per sample and makes 2 by default.** \`fal_generate_music\` writes only the first, so pass \`num_samples: 1\` unless you want to pay for variations you won't get.
- **Mirelo defaults to 30 seconds** (it bills per second); set \`duration\` for short effects.
- **Mirelo 2.0 has no ambience/loop mode** (1.6 had \`ambience\`, and fal retired 1.6 on 2026-12-15). For a seamless loop, use ElevenLabs SFX with \`loop: true\`.
- **Sonilo defaults to AAC**; a \`.wav\` output path would hold AAC bytes unless you set \`audio_format: "wav"\`.

## Access routes
| Slug | fal endpoint |
|------|--------------|
| \`mirelo-sfx-2.0\` | \`mirelo-ai/sfx2.0/text-to-audio\` |
| \`stable-audio-3-sfx-small\` | \`fal-ai/stable-audio-3/small/sfx/text-to-audio\` |
| \`sonilo-text-to-sfx\` | \`sonilo/v1.1/text-to-sound-effects\` |

## Last verified
2026-12-06: Mirelo SFX 2.0 replaced 1.6 (fal retires 1.6 on 2026-12-15), inputs from its live schema. Stable Audio 3 and Sonilo as of 2026-09-24. Not listened to side by side.
`;

export function registerFalSfxPromptGuide(server: McpServer): void {
  registerPromptGuide(
    server,
    'fal_sfx_prompt_guide',
    "Grouped guide for fal text-to-sound-effect models (Mirelo SFX 2.0, Stable Audio 3 Small SFX, Sonilo V1.1 SFX): each model's inputs and output-format knob, and Mirelo's per-sample billing. Ends with live model status, prices and options from fal; no generation, no cost.",
    FAL_SFX_GUIDE,
  );
}
