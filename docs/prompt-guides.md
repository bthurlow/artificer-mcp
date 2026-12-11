# Prompt Guides

Prompt guide tools return structured markdown with best practices for prompting specific AI providers. They are read-only reference tools (no generation, no cost) designed to be called before a generation tool to help the agent compose an effective prompt.

A guide's prose covers what changes slowly: how to prompt the model, its quirks, when to pick it. Every guide with fal routes then ends with a **Current models** section read live from fal on each call:

- each of the guide's catalog routes with fal's status, its current price (needs `FAL_KEY`), and its main options (duration, resolution, aspect ratio and the like, with defaults);
- **retirement warnings** for any route fal has deprecated, scheduled for retirement or stopped listing;
- for single-family guides, **newer models on fal that artificer's catalog doesn't have**: active endpoints of the same family and category, published after the guide's newest model. The guide's prose hasn't been checked against them, but they run through the same transport tool with `model` set to the endpoint id.

The live section overrides any price or status the prose mentions. If fal can't be reached, or `ARTIFICER_FAL_LIVE=off`, the section says so and the prose still comes back.

## Shipping guides

| Guide | Provider / model | Covers |
|-------|------------------|--------|
| `gemini_nanobanana_prompt_guide` | Nano Banana 3 (`gemini-nano-banana-3`) and its siblings | Templates, reference-image tips, aspect ratios, NB3's thinking / transparent-background / masked-edit / upscale options, what it does not support (no negative prompts or seed), env-var model override |
| `veo_video_prompt_guide` | Veo | Camera motion vocabulary, scene structure, image-to-video aspect-ratio interop, dialogue syntax, Dev API quirks, tier selection |
| `gemini_tts_prompt_guide` | Gemini TTS | Prebuilt voices, natural-language style + accent directives, model tiers (flash vs pro preview) |
| `gemini_lyria_prompt_guide` | Lyria 3 (batch) + Lyria RealTime | Prompt anatomy (genre / tempo / mood / instruments), Lyria 3 Pro timestamps, negative prompts, realtime session lifecycle, safety-filter notes |

## Structure

Each guide returns:

1. **Overview** — what the model does well and poorly
2. **Prompt template** — a fill-in-the-blank structure
3. **Good examples** — field-tested prompts with expected output descriptions
4. **Bad examples** — common mistakes and why they fail
5. **Model-specific notes** — version differences, parameter interactions, env-var overrides
6. **Official doc links** — references to the provider's documentation
7. **Current models** — live from fal (see above)

## Design principles

- Guides are **tools, not static files** — versioned, call-able by agents, and distributed with the server.
- Content is based on **official documentation + field-tested experience**, not speculation.
- Each guide is self-contained and returns in a single tool call.
- Guides evolve with the APIs — bugs and quirks discovered in real use get folded back in (see the Veo guide's aspect-ratio and dialogue notes).

## Also see

- `brand_spec_get` — not a prompt guide, but returns your project's shared brand defaults (colors, fonts, TTS voice, music prompt, scene description) so agents can compose prompts consistently across tools. See [docs/brand-spec.md](brand-spec.md).
