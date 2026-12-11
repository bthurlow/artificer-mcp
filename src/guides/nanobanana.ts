import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerPromptGuide } from './register-guide.js';

const NANOBANANA_GUIDE = `# Gemini Nano-Banana (gemini-nano-banana-3) — Prompt Guide

## Overview
Nano-banana is a multimodal image model accessed via \`generateContent\` with IMAGE response modality. It accepts **text + reference images** as multimodal parts — enabling generation, edits, composites, style transfer, and reference-guided work from a single tool.

**This is artificer's only Google image route.** Google shut Imagen down (the last models on 2026-08-17) and artificer removed its tools, so nano-banana covers both the from-scratch and the work-with-existing-imagery lanes: text-to-image without \`reference_images\`; edits, inpainting, composites and style transfer with them; N variations by looping calls. Nano Banana 3 also upscales (\`task: "upscale"\`, below); for other upscalers, use an \`image.upscale\` route from \`model_catalog\` (e.g. Topaz or SeedVR2 via \`fal_generate_image\`).

**Strengths:**
- Photoreal generation from text alone
- Edits (add/remove/replace elements in an existing image)
- Composites across multiple references (subject from A, scene from B)
- Style transfer from a reference
- **Text rendering** inside images
- Character consistency across iterations

**Weaknesses:**
- No native batch variations (one image per call; loop for multiples)
- No \`negative_prompt\`, \`seed\`, or \`enhance_prompt\` — these were Imagen-only and did not carry over
- No explicit safety-level knob (server-side defaults only)

## Prompt Templates

**Generation (no references):**
\`[Subject] [action] in [setting], [style], [lighting], [composition]\`

**Edit (1 reference):**
\`In this image, [change description]. Keep [things to preserve].\`

**Composite (2+ references):**
\`Place the [subject from image 1] into the [scene from image 2]. Match the [lighting/style/perspective] of image 2.\`

**Style transfer:**
\`Redraw the subject of image 1 in the style of image 2.\`

## Good Examples

**Edit:**
> "In this image, remove the coffee cup from the table and replace it with a small vase of wildflowers. Keep the lighting and table texture identical." (+ reference image of a table)

**Composite:**
> "Place the sourdough loaf from image 1 onto the marble countertop in image 2. Match the warm morning lighting of image 2 and cast a soft shadow from the loaf." (+ 2 reference images)

**Style transfer:**
> "Redraw this photograph in the style of a loose watercolor illustration with visible brush strokes and bleeding edges, preserving the composition." (+ 1 reference image)

**Text-in-image:**
> "A minimalist product poster that reads 'Sourdough Sunday' in elegant serif lettering, centered, cream background, subtle paper texture, no other elements."

## Bad Examples

> "Make it better" — Too vague. Specify what to change and what to preserve.

> "Remove the background" (no reference image passed) — Nano-banana needs the source image as a reference to edit. Pass it in \`reference_images\`.

> "Generate 4 variations of this prompt" — One image per call. Loop on the client side instead.

## Reference-Image Tips
- The text prompt is the first \`part\`; reference images follow as \`inlineData\` parts.
- Up to 14 references are accepted (Nano Banana 3: up to 10 object images and 4 character images). For a single composite, 1–3 is still the sweet spot; past that the model starts blending them unpredictably.
- When referencing multiple images, name them in the prompt ("image 1", "image 2") so the model disambiguates.
- Higher-resolution references preserve more detail.

## Aspect ratio — generate for the platform you'll use

The \`aspect_ratio\` you pass must match the aspect ratio of the downstream destination. Nano-banana composes the scene natively at the requested aspect — it does not re-crop a square generation into a portrait intelligently, so generating at the wrong aspect and hoping to crop later produces bad framing (subjects centered for 1:1 end up cut off at 9:16).

**Critical interop rule — image-to-video:** If the generated image will be fed into Veo as an image-to-video source (\`gemini_generate_video\` with \`image=\` set), the image aspect **must match** the target video aspect. Veo honors the container size you request but composes based on the source image's aspect, so a 1:1 source going into a 9:16 video renders like a "zoomed wide shot cropped vertically" — it does not generate a true portrait composition. Always pre-generate the reference at the target aspect before calling Veo.

**Standard social aspects — pick by destination:**

| Aspect | Dimensions (1080 long edge) | Primary use |
|---|---|---|
| 9:16 | 1080 × 1920 | TikTok, Instagram Reels, Stories, YouTube Shorts, Facebook Reels |
| 1:1 | 1080 × 1080 | Instagram carousel, Facebook feed, LinkedIn feed |
| 4:5 | 1080 × 1350 | Instagram feed preferred — Meta's recommended aspect; more screen real estate on mobile |
| 16:9 | 1920 × 1080 | YouTube thumbnails, blog hero images, LinkedIn native video, web embeds |
| 2:3 | 1080 × 1620 | Pinterest standard pin — taller pins get more organic distribution |
| 1.91:1 | 1200 × 628 | Facebook/Instagram link cards, Open Graph images for blog shares |
| 3:4 | 1080 × 1440 | Older Instagram portrait, some Pinterest content |

**Pre-generation workflow for campaign assets:** if one reference asset will be used across multiple destinations (e.g., a character, a product shot), generate it once per target aspect up front. Don't generate at 1:1 and try to reuse for 9:16 video or 2:3 Pinterest — quality degrades from cropping, and image-to-video breaks.

## Model-Specific Notes
- **gemini-nano-banana-3** (Nano Banana 3, GA 2026-12-08) — **Production default** since TODO #38. Google's named replacement for \`gemini-3.1-flash-image\`, and about half its price per image. Override via \`ARTIFICER_NANOBANANA_MODEL\` env var.
- **Siblings** you can pass explicitly via \`model\` or the env override:
  - \`gemini-nano-banana-2.1\` — same price as NB3, no 8K.
  - \`gemini-3.1-flash-image\` (Nano Banana 2) — the previous default; the only model with a 512 (0.5K) tier. No shutdown date yet.
  - \`gemini-3.1-flash-lite-image\` (Nano Banana 2 Lite) — 1K only.
  - \`gemini-3-pro-image\` (Nano Banana Pro) — the most expensive tier.
  - \`gemini-2.5-flash-image\` — previous generation, **shuts down 2027-03-15**. Don't build on it.
- **Which is the flagship is contested.** Google's Vertex docs and launch blog call Nano Banana 3 the flagship; the AI Studio image page still calls Pro "the premium choice for complex visual tasks" and NB3 "high-efficiency". Start on NB3 and A/B against Pro for hero assets with dense text or complex layouts.
- **Resolution drives cost.** Per-image prices are on each route's \`cost\` in \`model_catalog\` and in the table below.
- **image_size**: \`"1K"\` (the API default when omitted, e.g. 896×1200 at 3:4), \`"2K"\`, \`"4K"\`, or \`"8K"\` (NB3 only). \`"512"\` is Nano Banana 2 only. Omitting it always gets you ~1K, so pass \`"2K"\` or more for brand masters and print. Older models (\`gemini-2.5-flash-image\`) may reject it.
- **Output format follows your extension.** The model picks its own encoding (in practice JPEG, even for a \`.png\` request), and the Gemini API has no option to request a format. The tool converts locally when the bytes and the extension disagree (\`.png\`, \`.jpg\`, \`.webp\`, \`.gif\`), and the result reports the size and any conversion. PNG output matters for PNG-only features such as tEXt metadata chunks; a JPEG in a \`.png\` file silently loses them.
- **aspect_ratio**: Optional hint but strongly recommended when composition matters. Common values: 1:1, 3:4, 4:3, 9:16, 16:9, 4:5, 2:3, 21:9. NB3 adds the extreme strips 1:4, 4:1, 1:8 and 8:1 (banners, vertical scrollers). See "Aspect ratio" section above for the interop rule with Veo image-to-video.
- **include_text**: If true, the model can emit a text commentary alongside the image — useful when you want the model to _explain_ what it changed. Interim "thought" parts from the thinking models are never saved or returned.
- **No negative prompts / seed / enhance_prompt / safety knobs.** These were Imagen-only and Imagen is retired — there is no route that offers them. **Express exclusions as positive prompt language**: instead of \`negative_prompt: "blurry, text, watermark"\`, write "…sharp focus throughout, clean composition with no text, lettering, or watermarks." Use explicit preservation language on edits ("keep the lighting", "do not change the pose").

## Nano Banana 3 options

All are NB3-only; other models may reject them.

- **thinking_level** — \`"minimal"\` / \`"medium"\` (API default) / \`"high"\`. Raise it for dense typography, infographics and multi-panel layouts; drop it for quick drafts. Sent as \`thinkingConfig.thinkingLevel\`; Google documents it only in Interactions form; confirmed accepted live (2026-12-11).
- **background** — \`"auto"\` (default) / \`"opaque"\` / \`"transparent"\`. \`"transparent"\` returns an RGBA PNG: stickers, logos, product cut-outs and overlays without a separate background-removal pass. Write it to \`.png\` (or \`.webp\`); the tool refuses \`.jpg\` because JPEG has no alpha. Say "isolated on a transparent background" in the prompt as well.
- **task: "upscale"** — upscales each image in \`reference_images\` (1–14) to \`image_size\` (default \`"2K"\`) without changing its content. Pass **no prompt and no aspect_ratio** (the API answers either with a 400, so the tool refuses them first). Returns one image per input, in input order: \`output\`, \`output_2\`, …. \`"8K"\` needs a 2K-tier input; 4K and 8K upscales can take minutes. **Write 8K to \`.jpg\`:** the model returns JPEG, and converting an 8K image to \`.png\` locally takes ~35 s and makes an ~85 MB file. (If a conversion ever fails, the tool saves the original JPEG next to your output with a warning, so the paid image is kept.) Priced like a generation at the output tier.

- **mask** (masked edit) — change only part of an image and keep the rest pixel-faithful: the tool for fixing one region of a keyframe (a hand, a face, a sign, a stray object) without re-rolling the frame.
  - \`reference_images[0]\` is the **base image** (tagged \`BASE_IMAGE\`); \`mask\` is a **PNG of exactly the same size** (tagged \`MASK\`). **White (>127) = change, black = keep**; at least one white pixel.
  - The **prompt describes what goes in the white area** ("a relaxed open hand, five fingers, matching the lighting"), not the whole image.
  - Further \`reference_images\` are context, e.g. the object or face to put there; name them in the prompt ("the hat from image 2").
  - Base image between 512×512 and about 2K. Feather or dilate the mask a few pixels past the region so the seam blends.
  - **Outside the mask stays exactly the base** (\`mask_composite\`, on by default): the tool lays the result back over the base through the mask, so black pixels are the base's bit for bit, white take the edit, grey edges blend. Write to \`.png\` to keep that exact (\`.jpg\` re-encodes the whole frame). The result is scaled to the base's size first, so \`image_size\` cannot enlarge a masked edit: edit at the base size, then upscale. Repeated fixes on one frame (mouth, then hand, then sign) no longer accumulate drift. \`mask_composite: false\` saves the model's image as returned (outside pixels then drift ~1/255).
  - The tool refuses a non-PNG mask, a size mismatch, a mask without a base image, and mask with \`task: "upscale"\`, before any charge.
  - **Making a mask:** a fal segmentation route in \`image.background_removal\` (see \`fal_background_removal_prompt_guide\`) for an object, or a drawn shape with ImageMagick: \`magick -size 1280x720 xc:black -fill white -draw "rectangle 400,200 700,520" mask.png\`.

**Not exposed yet** (TODO #38 follow-ups): \`task: "SVG_LAYERING"\` (returns a layered \`image/svg+xml\` plus a PNG preview; the tool only writes raster images) and custom WIDTHxHEIGHT sizes (documented for Vertex only).

## Access routes

| Provider | Tool                                  | Model ID                    | Cost                   | Notes |
|----------|---------------------------------------|-----------------------------|------------------------|-------|
| google   | \`gemini_nanobanana_generate_image\`  | \`gemini-nano-banana-3\` (default) | $0.0336 (1K) / $0.0504 (2K) / $0.113 (4K) / $0.3402 (8K) per image | Multimodal (text + up to 14 reference images). Exposes \`aspect_ratio\`, \`image_size\`, \`thinking_level\`, \`background\`, \`task\`, \`mask\`, \`mask_composite\`, \`reference_images[]\`, \`include_text\`. No \`seed\` / \`number_of_images\` / \`negative_prompt\` / safety knobs. |
| google   | same tool, \`model\` set | \`gemini-nano-banana-2.1\` | $0.0336 (1K) / $0.0504 (2K) / $0.113 (4K) | No 8K. |
| google   | same tool, \`model\` set | \`gemini-3.1-flash-image\` | $0.045 (0.5K) / $0.067 (1K) / $0.101 (2K) / $0.151 (4K) | Nano Banana 2, the previous default. |
| google   | same tool, \`model\` set | \`gemini-3.1-flash-lite-image\` | $0.0336 (1K only) | Nano Banana 2 Lite. |
| google   | same tool, \`model\` set | \`gemini-3-pro-image\` | $0.134 (1K/2K) / $0.24 (4K) | Nano Banana Pro. |

Google prices are the Standard paid tier (no free tier for image output), from Google's pricing page on 2026-12-11; the Batch API is half. Each route's \`cost\` in \`model_catalog\` carries the same figures.

**fal routes (added 2026-09-24).** fal hosts the same models, callable through \`fal_generate_image\` with FAL_KEY. The \`gemini-nano-banana\` entry now has a second route: \`fal-ai/nano-banana-2\` (the same Nano Banana 2 model). Nano Banana Pro, the Lite models and the fal edit endpoints have their own slugs, listed under "Newer routes" below. The fal versions differ from the Google tool in two useful ways: they take \`output_format\` (\`"png"\` / \`"jpeg"\` / \`"webp"\`, via extra_params), so fal returns the format you ask for, and \`resolution\` (\`"0.5K"\`–\`"4K"\` on Nano Banana 2; \`"1K"\`–\`"4K"\` on Pro). fal's price per image is somewhat higher than Google direct; compare the routes' \`cost\` in \`model_catalog\`. Edits on fal pass reference images as \`images\` (→ \`image_urls\`), not \`reference_images\`. Other fal image models have their own guides: \`fal_image_generation_prompt_guide\`, \`fal_image_edit_prompt_guide\`.

## Newer routes (added 2026-09-24)
Added in the 2026-09-24 fal catalog refresh. Model descriptions are fal's own; inputs came from each route's fal spec at the time. The sections above predate these routes and were not re-verified against them, so check a newer model's current inputs with \`fal_model_info\` before assuming it matches.

| Slug | Model (fal's description) | Inputs (**required**, then notable) |
|------|----------------------------|--------------------------------------|
| \`nano-banana-pro-t2i\` | Nano Banana Pro is Google's new state-of-the-art image generation and editing model | **\`prompt\`**, \`num_images\`, \`aspect_ratio\`, \`sync_mode\`, \`output_format\`, \`resolution\` (+5 more) |
| \`nano-banana-2-lite-t2i\` | Nano banana lite is the efficiency-focused model in the image generation family. Sub-2 second latency with cost-effective generation and editing, fast multi-… | **\`prompt\`**, \`aspect_ratio\`, \`num_images\`, \`sync_mode\`, \`output_format\` (+5 more) |
| \`nano-banana-2-edit\` | Nano Banana 2 is Google's new state-of-the-art image generation and editing model | **\`prompt\`**, \`output_format\`, \`resolution\`, \`image_urls\`, \`aspect_ratio\`, \`sync_mode\`, \`audio_url\`, \`num_images\`, \`video_url\` (+7 more) |
| \`nano-banana-pro-edit\` | Nano Banana Pro is Google's new state-of-the-art image generation and editing model | **\`image_urls\`**, **\`prompt\`**, \`num_images\`, \`aspect_ratio\`, \`sync_mode\`, \`output_format\`, \`resolution\` (+5 more) |
| \`nano-banana-lite-edit\` | Nano banana lite is the efficiency-focused model in the image generation family. Sub-2 second latency with cost-effective generation and editing, fast multi-… | **\`prompt\`**, \`image_urls\`, \`aspect_ratio\`, \`sync_mode\`, \`num_images\`, \`output_format\` (+5 more) |

## Last verified
2026-12-11: \`mask\` added (TODO #40). The request shape (\`Part.imageMetadata.referenceType\` \`BASE_IMAGE\` / \`MASK\`) comes from the \`@google/genai\` 3.9 types, whose generateContent converter carries it through; Google's docs show only the Interactions form (\`image_metadata\` annotations). Verified live the same day (btmusic): a mouth edit on a 1024×1024 face with an identity reference came back clean, and pixels outside the mask stayed within 1.4/255 of the base on average (JPEG re-encode level, not pixel-identical). So \`mask_composite\` (default on) now composites the result back through the mask, which makes them exact: verified live the same day (feathered mask, \`.png\` output, every pixel outside the mask byte-identical to the base, clean edge).
2026-12-11: Nano Banana 3 made the default (TODO #38). \`image_size\` gains \`"8K"\` and \`"512"\`; \`thinking_level\`, \`background\` and \`task: "upscale"\` added (they need \`@google/genai\` 3.8+, which carries \`background\` and \`task\` to the API; 3.7 dropped them silently). Google catalog routes seeded for NB3, NB2.1, Pro and Lite. Prices and options from Google's AI Studio docs (pricing, the NB3 model page, image generation, deprecations). One live NB3 call confirmed (btmusic: 2K, 16:9, 3 references → 2720×1530); the new options have not run live yet. Same day, btmusic t09: \`thinking_level\` (minimal, high), \`background: "transparent"\` (real alpha) and \`task: "upscale"\` to 8K all passed live; 8K to \`.png\` exposed the conversion timeout fixed in TODO #39.
2026-09-24: \`image_size\` added, and output is converted to match the requested extension (TODO #25, from btmusic: every \`.png\` request had written JPEG bytes at ~1K). The \`imageSize\` values come from the pinned \`@google/genai\` ImageConfig type; not yet confirmed with a live 2K/4K call.
2026-08-15 against artificer-mcp — prompt structure, aspect interop rule, and reference-image limits validated through shipping use. Model ID promoted from \`gemini-2.5-flash-image\` to \`gemini-3.1-flash-image\` and pricing added, verified against ai.google.dev model + pricing docs 2026-08-15.

## Official References
- Gemini image-generation docs: https://ai.google.dev/gemini-api/docs/image-generation
- Model list: https://ai.google.dev/gemini-api/docs/models
- Pricing: https://ai.google.dev/gemini-api/docs/pricing
`;

export function registerNanobananaPromptGuide(server: McpServer): void {
  registerPromptGuide(
    server,
    'gemini_nanobanana_prompt_guide',
    "Get structured prompt guidance for Gemini nano-banana (default gemini-nano-banana-3) — artificer's only Google image route now that Imagen is retired. Covers templates for generation/edit/composite/style transfer, reference-image tips, the aspect-ratio interop rule for image-to-video, model siblings and per-resolution pricing, Nano Banana 3's thinking/transparent-background/masked-edit/upscale options, and how to express exclusions without negative_prompt. Ends with live model status, prices and options from fal; no generation, no cost.",
    NANOBANANA_GUIDE,
    {
      families: ['nano-banana'],
    },
  );
}
