import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerPromptGuide } from './register-guide.js';

const ELEVENLABS_SFX_GUIDE = `# ElevenLabs Sound Effects v3 Prompt Guide

## What this model is best for
Short, descriptive sound effects — impacts, ambient textures, Foley cues, transitions — 0.5 to 30 seconds. Billed per second and cheap, so iterate and pick favorites.

## Known strengths
- **Fast**: typical generation under 10 seconds wall time.
- **Among the cheapest SFX on fal**, billed per second (Cassette bills a flat fee per generation, so it wins on long clips; compare in the live section).
- **\`prompt_influence\` knob** lets you tune how literally the model follows the prompt (0.3 default; raise for strict adherence, lower for creative variation).
- **\`loop: true\`** produces seamless loops — critical for ambient beds and background textures in videos.
- Wide output format support (MP3 / PCM / Opus / μ-law / a-law) via \`output_format\` in extra_params.

## Known weaknesses / quirks
- **Max duration is 30 seconds** (v2 stopped at 22). For longer ambient textures, use \`loop: true\` and repeat in post.
- **If you omit \`duration_seconds\` the model chooses.** Usually reasonable for effect-like sounds but unpredictable for ambients — set it explicitly for anything time-sensitive.
- **Tool-level \`prompt\` maps to fal's \`text\` field** — the tool's structural arg name differs from the underlying fal key. Both work via the tool; just know the mapping if you inspect the fal payload.
- Descriptive English prompts work best. Non-English descriptions sometimes produce less characteristic sounds.

## Input requirements
- **text** (required) — description of the sound. Best results: concrete nouns + concrete descriptors.
- **duration_seconds** (optional) — float 0.5–30. Pass via \`extra_params\`.
- **prompt_influence** (optional) — float 0–1. Default 0.3. Pass via \`extra_params\`.
- **loop** (optional, boolean) — default false. Pass via \`extra_params\`.
- **output_format** (optional) — codec_samplerate_bitrate. Default "mp3_44100_128".

Source: fal's live schema for \`eleven-sfx-v3\` (identical to v2's apart from the 30 s maximum).

Note on tool mapping: \`fal_generate_music\`'s structural \`prompt\` arg is what you pass — it's mapped to fal's \`text\` key transparently. If you bypass via \`extra_params.text\` you get the same result.

## Prompt structure
Lead with the object making the sound, then texture/material, then action verb, then environment if relevant:

- **Object + material**: \`glass shattering\`, \`metal spoon on cast iron pan\`
- **Action verb**: \`whooshing\`, \`crackling\`, \`tinkling\`
- **Texture adjectives**: \`sharp\`, \`low\`, \`muffled\`, \`metallic\`, \`organic\`
- **Environment (optional)**: \`in a large empty hall\`, \`outdoors in wind\`, \`indoors small room\`

Keep prompts under ~15 words. Long prompts don't help SFX the way they help music.

## Example prompts

**Transition whoosh for a reel (2s, loopable):**
\`\`\`json
{
  "model": "elevenlabs/sound-effects/v3",
  "prompt": "quick whoosh of air, sharp fast transition, tight reverb tail",
  "output": "./whoosh.mp3",
  "extra_params": { "duration_seconds": 2, "prompt_influence": 0.5 }
}
\`\`\`

**Ambient kitchen loop (12s, loop on):**
\`\`\`json
{
  "model": "elevenlabs/sound-effects/v3",
  "prompt": "warm home kitchen ambience, gentle oven hum, faint bird song through a window, subtle refrigerator drone",
  "output": "./kitchen.mp3",
  "extra_params": { "duration_seconds": 12, "loop": true }
}
\`\`\`

**Trailer braam impact:**
\`\`\`json
{
  "model": "elevenlabs/sound-effects/v3",
  "prompt": "spacious braam, deep sub bass impact suitable for a high-impact movie trailer moment",
  "output": "./braam.mp3",
  "extra_params": { "duration_seconds": 3, "prompt_influence": 0.7 }
}
\`\`\`

## Access routes

| Provider | Tool                   | Model ID                                | Cost                 | Notes |
|----------|------------------------|-----------------------------------------|----------------------|-------|
| fal      | \`fal_generate_music\` | \`elevenlabs/sound-effects/v3\`  | per second (live price below) | Max 30s. Use \`loop: true\` for ambient beds. |

## Last verified
2026-12-06: moved to v3 (fal retires v2 on 2027-02-01 and names v3 its replacement); inputs checked against v3's live schema. Prompting advice carried over from v2 (2026-04-24), not re-listened on v3.

## Official references
- Model page: https://fal.ai/models/elevenlabs/sound-effects/v3
- ElevenLabs upstream SFX docs: https://elevenlabs.io/docs/api-reference/sound-generation
`;

export function registerElevenlabsSfxPromptGuide(server: McpServer): void {
  registerPromptGuide(
    server,
    'elevenlabs_sfx_prompt_guide',
    'Prompt guidance for ElevenLabs Sound Effects v3 on fal. Short descriptive SFX up to 30s. Covers duration_seconds, prompt_influence, loop:true for ambient beds, output format choices, and prompt anatomy (object + material + action verb + environment). Ends with live model status, prices and options from fal; no generation, no cost.',
    ELEVENLABS_SFX_GUIDE,
    {
      families: ['elevenlabs/sound-effects'],
    },
  );
}
