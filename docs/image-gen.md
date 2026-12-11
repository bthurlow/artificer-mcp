# Image Generation

artificer-mcp ships AI-powered image generation via Google's Gemini stack (nano-banana) and fal-hosted models. Imagen is gone: Google shut it down (the last models on 2026-08-17) and its tools were removed in 0.15.0; see [UPGRADING](../UPGRADING.md).

## Tools

| Tool | Backed by | Purpose |
|------|-----------|---------|
| `gemini_nanobanana_generate_image` | Nano Banana 3 (`gemini-nano-banana-3`) by default | Generation, edits and composites from up to 14 reference images. `image_size` picks 512 (NB2 only) / 1K / 2K / 4K / 8K (NB3 only), and the file format follows the output extension. NB3 adds `thinking_level`, `background: "transparent"` (RGBA PNG), `mask` (masked edits of `reference_images[0]`; outside the mask stays exactly the original) and `task: "upscale"` |

Per-call `model` overrides the default; `ARTIFICER_NANOBANANA_MODEL` sets it (see [README](../README.md#environment-variables)). For upscaling, use `task: "upscale"` on Nano Banana 3 or an `image.upscale` route below.

### fal image models (`fal_generate_image`)

`fal_generate_image` is a thin transport for every fal-hosted image model in `model_catalog` (capability `image`). Pass an explicit fal endpoint as `model` and read its guide first. Structural inputs: `prompt`, `image` → `image_url`, `images` → `image_urls`, `mask` → `mask_url`, `aspect_ratio`, `image_size`, `resolution`, `num_images`, `negative_prompt`. Everything else goes in `extra_params`, and extra file inputs (try-on person and garment images, reference images) go in `extra_files`, which uploads local paths.

Unlike `gemini_nanobanana_generate_image`, **the fal tool saves each image exactly as the model returns it**. Choose a format with `extra_params.output_format` where the model supports it, and use a matching extension; the result flags any mismatch. Extra outputs (masks, layers) are reported by URL.

| Group | What | Guide |
|---|---|---|
| `image.general` | Text-to-image (Seedream 5, GPT Image 2/2.5, FLUX.2, Recraft 4.1 incl. SVG, Ideogram 4, Qwen, MAI, Grok, Krea 2, …) | `fal_image_generation_prompt_guide` |
| `image.edit` | Instruction / multi-reference edits, outpaint, reframe, background replacement, object removal, try-on | `fal_image_edit_prompt_guide` |
| `image.upscale` | Upscale, restore, denoise, sharpen, face restore, colorize | `fal_image_upscale_prompt_guide` |
| `image.background_removal` | ML cutouts, matting, segmentation | `fal_background_removal_prompt_guide` |

Nano Banana itself is also on fal (Nano Banana 2, Pro, Lite), with native `output_format` and `resolution`; see `gemini_nanobanana_prompt_guide`. Requires `FAL_KEY`.

## Prompt guides

Pair any image tool with its prompt guide:

- `gemini_nanobanana_prompt_guide` — nano-banana templates, reference-image tips, aspect ratios
- The fal guides in the table above, one per group

Guides return structured markdown with official-doc links, field-tested good/bad examples, and model-specific notes. No API call.

## Brand spec integration

When `ARTIFICER_BRAND_SPEC` is set, agents can retrieve `scene_description`, colors, and other shared context via `brand_spec_get` and compose it into the image prompt for project-consistent results. See [docs/brand-spec.md](brand-spec.md).

## Prerequisites

- `GOOGLE_API_KEY` environment variable

## I/O contract

Every tool accepts a local path, `file://`, `gs://`, or `https://` URI as input (where applicable) and writes to any URI supported by the configured storage providers. URI resolution is transparent to the caller.
