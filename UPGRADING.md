# Upgrading artificer-mcp

Breaking changes and the migration for each, newest first.

`CHANGELOG.md` is generated from commit subjects and lists _what_ shipped. This
file exists for the smaller set of changes that need a caller to **do
something** — and for the ones the generated changelog does not surface at all,
because they landed under a commit type it hides.

---

## 0.16.x → 0.17.0

### Nano Banana's default model is now `gemini-nano-banana-3`

`gemini_nanobanana_generate_image` now defaults to **Nano Banana 3**
(`gemini-nano-banana-3`, GA 2026-12-08). Google names it the replacement for
`gemini-3.1-flash-image`, the previous default, and it costs about half as much
per image ($0.0336 at 1K, $0.0504 at 2K).

- **Output changes for calls that don't name a model.** Same prompts, a
  different model: re-check any look you tuned on Nano Banana 2. To keep the
  old model, set `ARTIFICER_NANOBANANA_MODEL=gemini-3.1-flash-image` or pass
  `model` per call. Google has announced no shutdown date for it.
- **NB3 rejects sampling parameters** (temperature, topP, topK, seed). The tool
  never sent them, so nothing to change unless you call the API elsewhere.
- **`prompt` is no longer required by the schema**, because the new
  `task: "upscale"` takes none. The tool still refuses a call with no prompt
  unless `task` is `"upscale"`.
- **New options:** `image_size` `"8K"` (NB3) and `"512"` (NB2), `thinking_level`,
  `background` (`"transparent"` for an RGBA PNG) and `task: "upscale"`. See
  `gemini_nanobanana_prompt_guide`.
- **`gemini-2.5-flash-image` shuts down 2027-03-15.** Move any pin on it.

---

## 0.15.x → 0.16.0

### 70 fal routes removed (2 replaced by their successors); 8 prompt guides removed

The catalog now follows one rule: **a route goes as soon as fal marks it deprecated or retired, or gives it a retirement date**, not when its endpoint finally 404s. Deprecated and scheduled routes always end in retirement, and many are silently re-routed to a different model first, so dropping them early keeps callers off routes that are about to change under them. `model_catalog` applies the same rule live: a route fal has deprecated, scheduled to retire or stopped listing is hidden (`include_unavailable: true` shows it with fal's notice).

**8 prompt guide tools are gone**, because every model they covered was removed: `bytedance_lynx_prompt_guide`, `decart_lucy_prompt_guide`, `dia_dialogue_prompt_guide`, `hunyuan_video_prompt_guide`, `kandinsky_video_prompt_guide`, `legacy_video_prompt_guide`, `marey_prompt_guide` and `pika_prompt_guide`. A caller that lists tools by name must drop them.

**22 routes retired by fal (their endpoints 404):** `wan-2.1-t2v`, `wan-2.1-i2v`, `pika-2.2-t2v`, `ltx-video-v095-t2v`, `hunyuan-video-t2v`, `hunyuan-video-1.5-t2v`, `hunyuan-video-1.5-i2v`, `kandinsky-5-t2v`, `kandinsky-5-distill-t2v`, `infinity-star-t2v`, `fast-svd-t2v`, `fast-svd-lcm-t2v`, `fast-svd-lcm-i2v`, `bytedance-lynx-i2v`, `ai-avatar-multi-lipsync`, `wan-vace-video-edit`, `mai-image-2.5-t2i`, `mai-image-2.5-pro-t2i`, `mai-image-2.5-edit`, `mai-image-2.5-pro-edit`, `dia`, `nemotron-asr-multilingual`.

**34 routes deprecated or retired in fal's live catalog:**

| Slug | Status | Note |
|------|--------|------|
| `kling-2.1-master-t2v` | deprecated |  |
| `kling-2.1-master-i2v` | deprecated |  |
| `kling-2-master-t2v` | deprecated |  |
| `kling-2-master-i2v` | deprecated |  |
| `seedance-1.5-pro-t2v` | retired 2026-11-11 | fal re-routes to `minimax/h3-max/text-to-video` |
| `seedance-1.5-pro-i2v` | retired 2026-11-11 | fal re-routes to `minimax/h3-max/image-to-video` |
| `marey-t2v` | retired 2026-11-30 | fal re-routes to `minimax/h3-max/text-to-video` |
| `marey-i2v` | retired 2026-11-30 | fal re-routes to `minimax/h3-max/image-to-video` |
| `kling-2.1-pro-i2v` | deprecated |  |
| `kling-2.1-std-i2v` | deprecated |  |
| `kling-1.6-pro-t2v` | deprecated |  |
| `kling-1.6-pro-i2v` | deprecated |  |
| `kling-1.6-std-t2v` | deprecated |  |
| `kling-1.6-std-i2v` | deprecated |  |
| `kling-1.5-pro-t2v` | deprecated |  |
| `kling-1.5-pro-i2v` | deprecated |  |
| `kling-1-std-t2v` | deprecated |  |
| `kling-1-std-i2v` | deprecated |  |
| `seedance-1-pro-t2v` | deprecated |  |
| `seedance-1-pro-i2v` | deprecated |  |
| `seedance-1-pro-fast-t2v` | deprecated |  |
| `seedance-1-pro-fast-i2v` | deprecated |  |
| `seedance-1-lite-t2v` | deprecated |  |
| `seedance-1-lite-i2v` | deprecated |  |
| `seedance-1-lite-ref` | deprecated |  |
| `pika-2.1-t2v` | retired 2026-10-29 | fal re-routes to `minimax/h3-max/text-to-video` |
| `pika-2.1-i2v` | retired 2026-10-29 | fal re-routes to `minimax/h3-max/image-to-video` |
| `pika-2-turbo-t2v` | retired 2026-10-29 | fal re-routes to `minimax/h3-max/text-to-video` |
| `pika-2-turbo-i2v` | retired 2026-10-29 | fal re-routes to `minimax/h3-max/image-to-video` |
| `decart-lucy-i2v` | deprecated, retires 2026-12-27 |  |
| `infinitalk-lipsync` | deprecated |  |
| `infinitalk-v2v-lipsync` | deprecated |  |
| `flashvsr-video-upscale` | deprecated |  |
| `lucy-edit-pro` | retired 2026-11-05 |  |

**14 routes fal has scheduled to retire** (still active on fal until the date):

| Slug | Retires | Now |
|------|---------|-----|
| `mirelo-sfx-1.6` | 2026-12-15 | **Replaced by `mirelo-sfx-2.0`** (`mirelo-ai/sfx2.0/text-to-audio`). Its text input is `prompt` (1.6 took `text_prompt`), there is no `ambience` mode, and it bills per sample with 2 by default: pass `num_samples: 1`. |
| `eleven-sfx-v2` | 2027-02-01 | **Replaced by `eleven-sfx-v3`** (`elevenlabs/sound-effects/v3`). Same inputs; up to 30 s instead of 22 s. |
| `lucy-restyle` | 2026-12-27 | Removed; fal names no replacement. |
| `wan-2.2-a14b-t2v`, `wan-2.2-a14b-turbo-t2v`, `wan-2.2-a14b-lora-t2v`, `wan-2.2-a14b-i2v`, `wan-2.2-a14b-turbo-i2v`, `wan-2.2-5b-t2v`, `wan-2.2-5b-fastvideo-t2v`, `wan-2.2-5b-i2v` | 2027-01-04 | Removed; fal re-routes to MiniMax H3 Max / H3 Max Turbo (`minimax_video_prompt_guide`). Within Wan, use 2.6 Flash i2v or Wan 3.0. No Wan LoRA route remains: use the LTX-2.3 LoRA routes. |
| `wan-2.2-speech-to-video-lipsync` | 2027-01-04 | Removed; fal re-routes to `minimax/h3-max/lip-sync/image-to-video` (catalogued as `minimax-h3-max-lipsync`). |
| `wan-2.2-vace-inpaint`, `wan-2.2-vace-outpaint` | 2027-01-04 | Removed; fal re-routes to MiniMax H3 Max insert-video / reframe-video. For a new aspect ratio, `luma-ray-3.2-reframe`. |

**Mirelo SFX through `fal_generate_music` now works.** Mirelo returns one file per sample (`audio` is a list), which the tool used to reject with "`audio.url` missing"; it now writes the first sample.

Where fal gives no replacement, pick a current model in the same family with `model_catalog`: Kling 2.5 Turbo or 3.0 for old Kling tiers, Seedance 2.0 / 2.5 for Seedance 1.x, the remaining lipsync and video-upscale routes for InfiniTalk and FlashVSR. A route still answering doesn't mean it serves the model you asked for: the re-routed ones above bill and behave as their replacement.

---

## 0.14.x → 0.15.0

### TTS default is now `gemini-3.8-flash-tts`

Google shuts down `gemini-2.5-flash-preview-tts`, the old default for
`gemini_generate_speech` and `workflow_narrated_explainer`'s `tts_model`, on
**2026-11-17**. The default is now its named replacement,
`gemini-3.8-flash-tts`, called through the Interactions API.

- **If you pinned the old model** (`ARTIFICER_TTS_MODEL` or a per-call
  `model`), change it before 11-17: to `gemini-3.8-flash-tts`, or
  `gemini-3.8-flash-lite-tts` for the cheaper tier.
- **3.8 reads `text` verbatim.** Delivery instructions written into the text
  ("Say warmly: …") are now spoken aloud: move them to `style`. Inline tags
  for momentary sounds use angle brackets (`<whispers>`); the preview models'
  square-bracket tags are for those models only.
- **`workflow_narrated_explainer` now honours `ARTIFICER_TTS_MODEL`**, as its
  description always said. Before, it ignored the variable.
- The `speech.general` catalog slug `gemini-tts-2.5-flash` is now
  `gemini-tts-3.8-flash`.

### Node.js 24 or newer

`engines` is now `>=24` (was `>=22`). Node 26 is the Active LTS and CI runs
on it; unit tests also run on 24, the oldest supported line. Node 22 is in
maintenance until 2027-04-30, and `@google/genai` 3 already requires 22+.
On Node 22, upgrade before installing 0.15.0 (`npx` and package managers
that enforce `engines` will refuse it).

### `gemini_generate_video` (Veo) needs Vertex AI; `@google/genai` 3

Google shut Veo down on the Gemini API (the last models,
`veo-3.1-*-generate-preview`, on 2026-10-22), and `@google/genai` 3 refuses
`generateVideos` there. `gemini_generate_video` now uses the Vertex client.

- **Set `GOOGLE_CLOUD_PROJECT`** (optionally `GOOGLE_CLOUD_LOCATION`, default
  `us-central1`) and authenticate with Application Default Credentials. With
  only `GOOGLE_API_KEY` the tool fails fast with a configuration message; use
  `gemini_omni_generate_video` (the replacement Google names) or a fal Veo
  route instead.
- **The default model is `veo-3.1-generate-001`** (was `veo-2.0-generate-001`,
  shut down 2026-06-30). If you pinned `ARTIFICER_VEO_MODEL` to a Gemini API
  id (`veo-2.0-*`, `veo-3.0-*`, `*-generate-preview`), change it to a Vertex
  id: `veo-3.1-generate-001`, `veo-3.1-fast-generate-001` or
  `veo-3.1-lite-generate-001`.
- **Catalog:** the Veo 3.1 t2v and i2v slugs (standard, fast, lite) have a
  Google route keyed on `GOOGLE_CLOUD_PROJECT`; the dead
  `veo-3.1-lite-generate-preview` route is gone.
- **Other Gemini tools are unchanged.** `@google/genai` 3 defaults to API
  version `v1`; artificer pins `v1beta`, where the preview models it uses are
  served, so `GOOGLE_GENAI_API_VERSION` has no effect on it.

### Imagen tools removed

Google has shut down every Imagen model on the Gemini API (the last,
`imagen-4.0-*-generate-001`, on 2026-08-17; Google names
`gemini-nano-banana-2.1` as the replacement). The catalog dropped Imagen in
0.10.0; its tools now go too. **Removed (unknown-tool error if called):**

| Removed | Use instead |
|---|---|
| `gemini_generate_image` | `gemini_nanobanana_generate_image` (no `reference_images`), or a fal `image.general` route via `fal_generate_image` |
| `gemini_edit_image` | `gemini_nanobanana_generate_image` with `reference_images`, or a fal `image.edit` route |
| `gemini_upscale_image` | A fal `image.upscale` route via `fal_generate_image` (e.g. Topaz, SeedVR2, Crystal); see `fal_image_upscale_prompt_guide` |
| `gemini_image_prompt_guide` | `gemini_nanobanana_prompt_guide` |

- **Env vars no longer read:** `ARTIFICER_IMAGEN_MODEL`,
  `ARTIFICER_IMAGEN_EDIT_MODEL`, `ARTIFICER_IMAGEN_UPSCALE_MODEL`. Remove them
  from your MCP config.
- **No equivalents** for Imagen's `negative_prompt`, `seed`,
  `number_of_images` or safety knobs on nano-banana: write exclusions into the
  prompt, and loop calls for variations. Several fal image models take
  `negative_prompt` and `num_images`.

### 25 dead fal routes retired; `cogvideox_prompt_guide`, `magi_prompt_guide` and `nvidia_cosmos_prompt_guide` removed

**Removed because they 404 upstream.** Each route below returned 404 on both
fal's OpenAPI and `llms.txt` surfaces in a drift run (the first nine on
2026-11-09, the rest on 2026-11-12), and again when re-checked before
removal. The three guide tools lost their last models; calling one now gives
an unknown-tool error.

| Removed slug | Replacement |
|---|---|
| `luma-ray-2-t2v`, `luma-ray-2-flash-t2v` | `luma-ray-3.2-t2v` (`luma_ray_prompt_guide`, rewritten for Ray 3.2). There is no Flash tier; 540p is the cheap option |
| `luma-ray-2-i2v`, `luma-ray-2-flash-i2v` | `luma-ray-3.2-i2v` |
| `cogvideox-5b-t2v`, `cogvideox-5b-i2v` | An open-weights route: `wan-2.2-5b-t2v` / `wan-2.2-5b-i2v` (`wan_video_prompt_guide`) or `ltx-2.3-22b-t2v` / `ltx-2.3-22b-i2v` (`ltx_video_prompt_guide`). **`cogvideox_prompt_guide` is removed** (unknown-tool error if called) |
| `magi-distilled-t2v`, `magi-distilled-i2v` | The last MAGI routes (the full `magi-t2v` / `magi-i2v` went in 0.14.0). For physically plausible motion use `veo-3.1-t2v` / `veo-3.1-i2v`. **`magi_prompt_guide` is removed** |
| `t2v-turbo-t2v`, `fast-animatediff-t2v`, `fast-animatediff-turbo-t2v` | `fast-svd-lcm-t2v` (`legacy_video_prompt_guide`) or `wan-2.2-5b-fastvideo-t2v`, the cheapest clip on fal |
| `stable-video-i2v` | `fast-svd-lcm-i2v` |
| `wan-2.1-pro-t2v`, `wan-2.1-pro-i2v` | `wan-3.0-t2v` / `wan-3.0-i2v` (1080p by default) (`wan_video_prompt_guide`) |
| `wan-2.1-t2v-lora` | `wan-2.2-a14b-lora-t2v` |
| `wan-2.1-i2v-lora` | No Wan i2v LoRA route remains: `ltx-2.3-22b-lora-i2v` (`ltx_video_prompt_guide`) |
| `wan-2.2-5b-distill-t2v` | `wan-2.2-5b-fastvideo-t2v` |
| `krea-wan-14b-t2v` | `wan-2.2-a14b-t2v` (no Krea-tuned variant remains) |
| `pika-2.2-pikascenes-i2v` | A reference-to-video route: `wan-3.0-ref` (up to 10 images) or `grok-imagine-ref-i2v` (up to 7) |
| `hunyuan-video-i2v` | `hunyuan-video-1.5-i2v` |
| `kandinsky-5-pro-t2v` | `kandinsky-5-t2v` / `kandinsky-5-distill-t2v` |
| `kandinsky-5-pro-i2v` | No Kandinsky i2v remains: a general i2v route (Wan, Kling, Veo 3.1) |
| `cosmos-2.5-t2v`, `cosmos-2.5-i2v`, `cosmos-2.5-distilled-t2v` | No NVIDIA Cosmos route remains. For physically plausible motion use `veo-3.1-t2v` / `veo-3.1-i2v`. **`nvidia_cosmos_prompt_guide` is removed** |

- **Ray 3.2 differs from Ray 2:** durations are `"5s"` / `"10s"` (Ray 2 had
  `"9s"`), passed through `extra_params.duration` because `duration_seconds` is
  sent as an integer, which these routes reject. The aspect ratios add `1:1`
  and drop `9:21`.

## 0.13.x → 0.14.0

### 16 dead fal routes retired, and `mochi_prompt_guide` removed

**Removed: these 404 upstream.** fal culled a batch of legacy models in late
October 2026. Each route below has returned 404 on both fal's OpenAPI and
`llms.txt` surfaces since the 2026-10-26 or 11-02 drift run (re-checked
2026-11-06).

| Removed slug | Replacement |
|---|---|
| `veo-2-t2v` | `veo-3.1-t2v` / `veo-3.1-lite-t2v` (`veo_video_prompt_guide`) |
| `wan-alpha-t2v` | **None.** It was the last alpha-channel video route; generate on a flat background and key it out (`specialized_video_prompt_guide`) |
| `ltx-2-pro-t2v`, `ltx-2-fast-t2v`, `ltx-2-pro-i2v`, `ltx-2-fast-i2v` | The LTX-2.3 routes (`ltx_video_prompt_guide`) |
| `ltx-video-13b-dev-t2v`, `ltx-video-13b-dev-i2v` | LTX-2.3 22B or LTX-2-19b LoRA variants |
| `hunyuan-custom-i2v` | `bytedance-lynx-i2v` (identity-preserving i2v, `bytedance_lynx_prompt_guide`) |
| `mochi-v1-t2v` | Any general t2v route. **`mochi_prompt_guide` is removed with it** (unknown-tool error if called). |
| `magi-t2v`, `magi-i2v` | `magi-distilled-t2v` / `magi-distilled-i2v` |
| `multishot-master-t2v` | Generate shots separately, then `video_concatenate` |
| `skyreels-i2v` | A current general i2v route (Kling, Veo 3.1, Seedance) |
| `qwen-image-max-t2i`, `qwen-image-max-edit` | `qwen-image-3-t2i` / `qwen-image-3-edit` |

---

## 0.12.x → 0.13.0

### Sora 2 routes retired, and `sora_video_prompt_guide` removed

**Removed: these 404 upstream with no successor.** OpenAI shut down the Sora
API, and since 2026-10-12 all four fal routes return 404 on both fal's
OpenAPI and `llms.txt` surfaces (re-checked 2026-10-19). fal's model index
lists no replacement.

`sora-2-t2v` · `sora-2-i2v` · `sora-2-pro-t2v` · `sora-2-pro-i2v`

- **`sora_video_prompt_guide` is gone with its only models.** A caller that
  invokes it gets an unknown-tool error.
- **Replacement:** pick another `video.cinematic` route from `model_catalog`.
  For a similar premium text- or image-to-video shot with native audio, Veo 3.1
  (`veo-3.1-t2v` / `-i2v`, `veo_video_prompt_guide`) or Kling 3 / O3
  (`kling_video_prompt_guide`) are the closest. Prompts carry over, but check
  each guide for duration and resolution limits.

---

## 0.11.x → 0.12.0

### `gemini_omni_generate_video` defaults to `gemini-omni-1.1-flash`

Google deprecates `gemini-omni-flash-preview` effective **2026-10-22**, and its
migration target is `gemini-omni-1.1-flash`. The tool's default and the
`gemini-omni-flash` catalog route now use the new ID.

**Action:** if `ARTIFICER_OMNI_VIDEO_MODEL` is set to `gemini-omni-flash-preview`,
or a caller passes it as `model`, change it to `gemini-omni-1.1-flash` (or unset
the env var). Calls that rely on the default need no change.

---

## 0.10.x → 0.11.0

### Catalog routes retired, and `sana_prompt_guide` removed

**Removed — these 404 upstream with no successor.** Each was verified dead on
both fal's OpenAPI and `llms.txt` surfaces on 2026-09-24, and fal's model index
was searched for a renamed replacement before removal:

`hunyuan-video-lora-t2v` · `sana-video-t2v` · `lyra-2-zoom-i2v`

What each one costs:

- **`hunyuan-video-lora-t2v` was the last LoRA-capable Hunyuan route.** Hunyuan
  has no LoRA support at all now. For custom-style work, move to the LTX LoRA
  variants (`ltx-2.3-22b-lora-t2v` / `-i2v` and siblings; see
  `ltx_video_prompt_guide`), which cover both t2v and i2v.
- **`sana-video-t2v` was the only model behind `sana_prompt_guide`, so that tool
  is gone too.** A caller that invokes `sana_prompt_guide` now gets an
  unknown-tool error. For cheap, fast t2v iteration, pick a distilled or
  "fast" route from `model_catalog`.
- **`lyra-2-zoom-i2v` was the only pseudo-3D zoom model.** For Ken Burns-style
  motion on a still, prompt a general i2v model for camera-only movement. Expect
  some subject motion to creep in, which Lyra-2 avoided by construction.

---

## 0.9.1 → 0.10.0

Three changes require action. Each fails loudly rather than silently, so the
symptom is an error message you can match against the sections below.

### 1. Imagen is retired — `gemini_generate_image` and `gemini_edit_image` no longer default `model`

**Symptom.** A call that used to work with no `model` argument now fails schema
validation with a missing-required-field error on `model`.

**Why.** Google issued a shutdown notice on `imagen-4.0-generate-001`. Rather
than keep a default pointing at a model that will stop answering, both tools now
require `model` explicitly. Nothing was repointed automatically: silently
swapping in a different model would change what your images look like without
telling you.

**Migration — preferred.** Move to Nano Banana, which is the successor for this
work:

```diff
- gemini_generate_image({ prompt: "...", output: "./out.png" })
+ gemini_nanobanana_generate_image({ prompt: "...", output: "./out.png" })
```

For edits, `gemini_nanobanana_generate_image` takes `reference_images` instead of
a separate edit tool.

Some Imagen knobs have no Nano Banana equivalent and are simply gone:
`negative_prompt`, `seed`, `number_of_images`, per-category safety levels, and
`enhance_prompt`. Fold a `negative_prompt` into the positive prompt — instead of
`negative_prompt: "blurry, watermark"`, write `"...sharp focus throughout, clean
composition with no text or watermarks"`. Call `gemini_image_prompt_guide` for
the full capability map.

**Migration — if you must stay on Imagen.** The transports are still registered;
only the default is gone. Pass `model` per call, or restore a default with an env
var:

```bash
ARTIFICER_IMAGEN_MODEL=<the model id you were using>
ARTIFICER_IMAGEN_EDIT_MODEL=<the edit model id you were using>
```

This is a deliberate escape hatch, not a recommendation — the underlying model
still has a shutdown notice against it.

**Also new in the same area:** `negative_prompt` now throws on the Gemini
Developer API instead of being rejected confusingly by the endpoint. The error
names the fix, and Vertex AI deployments still accept it — set
`GOOGLE_CLOUD_PROJECT` to use that path. `gemini_upscale_image` is Vertex-only
and now says so up front, naming `GOOGLE_CLOUD_PROJECT`,
`GOOGLE_CLOUD_LOCATION`, and `gcloud auth application-default login`, rather
than failing deep inside the SDK.

### 2. `ARTIFICER_BRAND_SPEC` now rejects unknown nested keys

**Symptom.** The server fails at startup:

```
ARTIFICER_BRAND_SPEC failed schema validation: colors: unknown key(s)
"backgroundColor" — accepted here: primary, primary_name, secondary,
secondary_name, background, background_name, highlight, highlight_name,
extras. Put anything else under colors.extras (an object of name → value)
```

**Why.** The schema was sealed at the root but open at every nested level, so
unknown keys inside `colors`, `fonts`, `tts`, `music`, and `logo` were silently
dropped. Callers wrote fields that vanished with no error and then had to
round-trip `brand_spec_get` to work out what the schema really accepted. Those
objects are now sealed too.

**This is strictly a config change — no code changes.** The error names the
offending key and lists every accepted slot, so the fix is usually visible in the
message itself.

**Migration.** Most keys that used to disappear now have a real home, because the
schema was broadened in the same change:

| Was silently dropped                                         | Now                                                       |
| ------------------------------------------------------------ | --------------------------------------------------------- |
| `colors.background`, `colors.highlight` (+ `_name` variants) | first-class slots                                         |
| `fonts.mono`, `fonts.sans`, `fonts.display`                  | first-class slots                                         |
| anything else                                                | `colors.extras` / `fonts.extras`, objects of name → value |

```diff
  "colors": {
    "primary": "#39FF14",
-   "backgroundColor": "#0A0A0A"
+   "background": "#0A0A0A",
+   "extras": { "phosphor_glow": "#7CFF6B" }
  }
```

**Resolver behavior worth knowing.** `resolveColor` gained `background` and
`highlight`; `resolveFont` gained `mono`, `sans`, and `display`. A missing
_weight_ still falls back to `regular` — same typeface, fair degradation — but a
missing _family_ returns `undefined`, and no color role falls back to another.
Substituting a display serif where `mono` was requested would defeat the reason
mono was requested, and `background` quietly returning the brand accent would
paint a surface entirely the wrong color. Consumers should apply their own
default when they get `undefined`.

### 3. Catalog routes retired and deprecated

Not in `CHANGELOG.md` — this landed as `chore(catalog):`, which release-please
hides. It is the change most likely to surprise you, because it removes models
you may be naming today.

**Removed — these 404 upstream with no successor.** Each was verified dead on
both fal's OpenAPI and `llms.txt` surfaces, with alternate id spellings probed
before removal:

`wan-2.6-t2v` · `ltx-video-lora-i2v` · `hunyuan-video-img2vid-lora-i2v` ·
`transpixar-t2v` · `animatediff-sparsectrl-lcm-t2v` · `qwen-3-guard`

Two of those cost a capability, not just a route:

- **TransPixar was the only alpha-channel video model in the catalog.** Nothing
  produces video with a real alpha channel now. The fallback — generate on a
  flat, saturated background, then `background-remove` in color-key mode plus
  `composite` — is materially worse on soft edges, motion blur, and
  semi-transparent elements like particles or smoke, which is exactly what that
  model was good at.
- **`qwen-3-guard` was the only `safety` entry, so that capability is now
  empty.** fal hosts no replacement classifier. `fal_classify_text` still works
  but now **requires an explicit `model`** — its auto-default rule needs exactly
  one catalogued entry and there are zero. Pass a fal-hosted classifier id
  directly.

Also gone: SparseCtrl conditioning, and LoRA-capable Hunyuan **i2v** (the t2v
LoRA route survives).

**Deprecated — these still return HTTP 200 while serving a different model:**

| Slug                  | Actually serves                                      |
| --------------------- | ---------------------------------------------------- |
| `seedance-1-lite-t2v` | Seedance 1.0 Pro Fast                                |
| `seedance-1-lite-i2v` | Seedance 1.0 Pro Fast                                |
| `seedance-1-lite-ref` | **Grok Imagine Video** — a different vendor entirely |

They are **hidden from `model_catalog` by default** (pass
`include_unavailable: true` to see them with their notice) because advertising a
route that silently redirects is precisely the hidden routing this server exists
to avoid. Migrate to `seedance-1-pro-fast-t2v` / `-i2v` explicitly so you are
choosing the model rather than inheriting a redirect; for multi-reference work,
move up to `seedance-2-ref-to-video` or `seedance-2-fast-ref`.

Note the `-ref` redirect leaves the Seedance family altogether, so its
multi-reference and audio behavior are Grok's, not what `seedance_prompt_guide`
documents.

**Billing change worth auditing.** `ltx-video-13b-distilled-i2v` switched from
**per-video to per-second**: $0.04/video became $0.04/s, or $0.08/s with the
detail pass. A 10-second clip went from a flat $0.04 to $0.40–$0.80 — a 10–20×
jump if you budgeted against the old rate. Its sibling `-t2v` did **not** change,
so the pair no longer bills alike.

### Not breaking, but new behavior you may notice

- **`fal_generate_music` now writes warnings to stderr** when `extra_params`
  contains a key the model's spec does not accept — fal drops those silently, so
  the warning is the only signal. It is diagnostic only: your payload is sent
  exactly as you built it, never rewritten. If you parse stderr, expect new
  lines.
- **Nano Banana's default model moved to `gemini-3.1-flash-image`.** Override
  with `ARTIFICER_NANOBANANA_MODEL`.
- **New tools:** `audio_info`, `extend-canvas`, `gemini_omni_generate_video`,
  plus prompt guides. `background-remove` gained a flood-fill mode for
  interior-safe removal.
- **`gemini_omni_generate_video` bakes in a soundtrack, and there is no way to
  turn it off.** Omni Flash writes picture and audio (speech, music, sound
  effects) in the same pass — no `generate_audio` flag, no silent mode. If you
  are laying your own music under the clip, you **must strip the track first**
  (`audio_extract_from_video` / `video_set_audio`), or you will end up with two
  audio beds in the master. Steer it in the prompt where you do want sound;
  `"No dialogue"` suppresses speech specifically. For silent B-roll under a
  fixed master, MiniMax H3 on fal returns a bare video file and needs no strip
  step. Omni also accepts **no audio input**, so audio reference conditioning is
  unavailable. See `gemini_omni_video_prompt_guide`.
- **Fixed:** `composite`, `watermark`, and `gradient-overlay` no longer
  desaturate color output when the base image is grayscale. If you were working
  around that, you can stop.

---

## Verification status

Stated plainly so nobody assumes more coverage than exists.

- **`gemini_omni_generate_video` is verified live as of 2026-08-17, on 0.10.1 or
  newer.** A real generation completed and downloaded successfully.

  **On 0.10.0 this tool did not work end to end.** Its download hit a bare
  **403**: Omni returns results on `generativelanguage.googleapis.com`, which
  serves them behind the API key, and the transport sent no `x-goog-api-key`
  header. Fixed in 0.10.1. If you are on 0.10.0 and Omni fails at the download
  step, upgrade — nothing you configure will work around it.

  Two bugs shipped in 0.10.0 here, and **neither was catchable by the test
  suite**: the audio claim was wrong (documentation, corrected in 0.10.0 itself
  after being caught against Google's model card) and the download auth was
  missing (hidden behind a mocked `downloadAndWrite`). Both surfaced only on
  contact with the real API. Treat a green unit suite on any generation
  transport as "the argument shapes are plausible", not "it works".

- The `@google/genai` **1.50 → 2.17 major upgrade** is now exercised live on the
  **Interactions path** (that is what the Omni call uses). The other
  Google-backed tools — Veo `generateVideos`, TTS, Lyria, image generation —
  remain verified for types and build only, because the suite mocks that SDK.
- fal pricing and deprecation status are read from fal's published specs, not
  observed on an invoice.
