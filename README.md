# artificer-mcp

[![CI](https://github.com/bthurlow/artificer-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/bthurlow/artificer-mcp/actions/workflows/ci.yml)
[![Release](https://github.com/bthurlow/artificer-mcp/actions/workflows/release.yml/badge.svg)](https://github.com/bthurlow/artificer-mcp/actions/workflows/release.yml)
[![Coverage](https://img.shields.io/endpoint?url=https%3A%2F%2Fbthurlow.github.io%2Fartificer-mcp%2Fbadges%2Fcoverage.json&cacheSeconds=300)](https://github.com/bthurlow/artificer-mcp/actions/workflows/ci.yml)
[![GitHub release](https://img.shields.io/github/v/release/bthurlow/artificer-mcp)](https://github.com/bthurlow/artificer-mcp/releases/latest)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)
[![Node](https://img.shields.io/badge/node-%3E%3D24-brightgreen)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-blue)](https://www.typescriptlang.org/)
[![MCP](https://img.shields.io/badge/MCP-compatible-purple)](https://modelcontextprotocol.io/)

> **Status:** Pre-release (v0.x). API may change before v1.0.

**artificer-mcp** is a public MCP server for AI-powered creative media generation and processing. One server covering the full creative pipeline:

- **Image generation** via Gemini Nano Banana and fal-hosted models
- **Video generation** via Veo (Vertex AI), Gemini Omni and fal-hosted models
- **Speech generation** via Gemini TTS (prebuilt voices, natural-language style/accent control)
- **Music generation** via Lyria 3 (batch) + Lyria RealTime (streaming)
- **Image processing** via ImageMagick (57 tools — resize, composite, text, social cards, ad creatives, app icons, and more)
- **Video + audio post-processing** via FFmpeg (18 video + 13 audio tools — concatenate, trim, aspect, transitions, beat-synced music-video assembly, beat grids, overlays, subtitles, b-roll, encoding controls, image-to-video, seamless loops, audio mixing with sidechain ducking, loudness normalization, gating stems to time windows, and more)
- **Pluggable storage** — local filesystem + Google Cloud Storage out of the box; S3 / OneDrive stubbed for contribution; 7 storage tools (upload, download, list, delete, exists, public URL, signed URL)
- **Opinionated workflows** — one-call chains for common patterns (brand asset pack, social carousel, multi-element carousel compose, talking-head video, ad creative set, 9:16 short-form video for IG/TikTok/YT/FB, narrated explainer)
- **Brand spec** — one JSON env var (`ARTIFICER_BRAND_SPEC`) defines colors, fonts, TTS voice, music prompt, and logo variants so every tool can soft-default to project-consistent choices
- **Prompt guides** — structured prompt guidance per AI provider (Nano Banana, Veo, Gemini TTS, Lyria, fal model families) with official-doc references + field-tested good/bad examples

Built for the [Model Context Protocol](https://modelcontextprotocol.io/). Works with Claude Code, Claude Desktop, Cursor, and any MCP-compatible client.

**Repository:** [github.com/bthurlow/artificer-mcp](https://github.com/bthurlow/artificer-mcp)

## Why artificer-mcp

Current creative-media MCP servers are fragmented — one for ImageMagick, one for FFmpeg, one for Veo, one for Nano Banana, each with its own quirks (local-path-only inputs, hardcoded model enums, safety-filter crashes, hanging processes). artificer-mcp consolidates them into one coherent server with URI-first I/O, dynamic model IDs, pluggable providers, and first-class prompt guidance.

Only need ImageMagick? The image-processing tools work without any API keys. artificer-mcp replaces the earlier standalone [imagemagick-mcp](https://github.com/bthurlow/imagemagick-mcp), which is now archived.

## Prerequisites

- **Node.js** 24+ (tested on 24 and 26)
- **ImageMagick 7+** with `magick` in PATH — [install](https://imagemagick.org/script/download.php)
- **FFmpeg 6+** with `ffmpeg` and `ffprobe` in PATH — [install](https://ffmpeg.org/download.html). Use a full build: the video tools need `libx264`, `libvpx-vp9`, `libopus`, `libmp3lame` and the `drawtext` / `subtitles` filters, which minimal builds leave out.
- **Ghostscript** (if using `pdf-to-image`) — ImageMagick calls it to read PDFs (`gswin64c` on Windows, `gs` elsewhere). Without it, PDF input fails with `PDFDelegateFailed`. [install](https://ghostscript.com/releases/gsdnld.html)
- **Google Gemini API key** (if using image or video generation) — [get one](https://aistudio.google.com/apikey)
- **fal.ai API key** (if using any `fal_*` tool) — set as `FAL_KEY`. [get one](https://fal.ai/dashboard/keys)
- **Google Cloud credentials** (if using GCS storage) — `GOOGLE_APPLICATION_CREDENTIALS` env var pointing to a service account JSON

## Installation

### From source

```bash
git clone https://github.com/bthurlow/artificer-mcp.git
cd artificer-mcp
yarn install
yarn build
```

### Claude Code

```bash
claude mcp add artificer -- node /path/to/artificer-mcp/dist/index.js
```

### Claude Desktop / Cursor

Add to your MCP config:

```json
{
  "mcpServers": {
    "artificer": {
      "command": "node",
      "args": ["/path/to/artificer-mcp/dist/index.js"],
      "env": {
        "GOOGLE_API_KEY": "your-gemini-api-key",
        "GOOGLE_APPLICATION_CREDENTIALS": "/path/to/gcs-service-account.json"
      }
    }
  }
}
```

### Environment variables

| Variable | Purpose |
|---|---|
| `GOOGLE_API_KEY` | Required for all Gemini tools. |
| `GOOGLE_APPLICATION_CREDENTIALS` | Required for `gs://` storage URIs. Path to a GCP service-account JSON. |
| `GOOGLE_CLOUD_PROJECT` | Vertex AI project, for Google methods that are Vertex-only: `gemini_generate_video` (Veo). Authenticate with Application Default Credentials. |
| `GOOGLE_CLOUD_LOCATION` | Vertex AI region (default: `us-central1`). |
| `FAL_KEY` | Required for all `fal_*` tools. Also used by `model_catalog` and `fal_model_info` for fal's live prices and a higher rate limit on its model API. |
| `ARTIFICER_FAL_LIVE` | Set to `off` to stop `model_catalog`, `fal_model_info` and the `extra_params` check from calling fal's live model API (offline use). Default on. |
| `MVSEP_API_TOKEN` | Required for `mvsep_separate_audio` (MVSep: one stem per singer of a duet). Get it at mvsep.com/user-api; keys from before 6 October 2026 were reset after MVSep's security incident. |
| `MVSEP_API_URL` | Optional MVSep API base (default `https://mvsep.com/api`, geo-routed). Pin a region, e.g. `https://de.mvsep.com/api`; a job can only be collected from the region that created it. |
| `ARTIFICER_VEO_MODEL` | Override default model for `gemini_generate_video` (fallback: `veo-3.1-generate-001`, on Vertex AI). |
| `ARTIFICER_OMNI_VIDEO_MODEL` | Override default model for `gemini_omni_generate_video` (fallback: `gemini-omni-1.2-flash`). |
| `ARTIFICER_NANOBANANA_MODEL` | Override default model for `gemini_nanobanana_generate_image` (fallback: `gemini-nano-banana-3`). |
| `ARTIFICER_TTS_MODEL` | Override default model for `gemini_generate_speech` (fallback: `gemini-3.8-flash-tts`). |
| `ARTIFICER_LYRIA_MODEL` | Override default model for `gemini_generate_music` (fallback: `lyria-3-clip-preview`). Also valid: `lyria-3-pro-preview`. |
| `ARTIFICER_LYRIA_LIVE_MODEL` | Override default model for `gemini_generate_music_live` (fallback: `models/lyria-realtime-exp`). |
| `ARTIFICER_BRAND_SPEC` | Optional JSON with project-wide brand defaults (colors, fonts, TTS voice, music prompt, logo variants). All fields optional. See [docs/brand-spec.md](docs/brand-spec.md). |

Per-call `model` args always win over env overrides.

### fal integration and the fal MCP

The `fal_*` tools call fal directly with `FAL_KEY`; they take local paths and `gs://` URIs like every other tool, and write their output where you ask. Model data comes live from fal's own catalog: `model_catalog` lists artificer's curated models with fal's current status and price, `fal_model_info` looks up or searches any fal model (status, retirement, every input), and each `*_prompt_guide` ends with a live "Current models" section. Any active fal endpoint runs through the transport tools by passing its id as `model`.

We recommend also adding **fal's official MCP server** next to artificer, for discovery: its `recommend_model` and `search_models` tools are fal's own model guidance across their whole catalog. It is a remote server that signs in with your fal account (OAuth, no API key). In Claude Code:

```bash
claude mcp add --transport http --scope user fal https://mcp.fal.ai/mcp-relay
```

then sign in with `/mcp`. Other clients: [fal's MCP setup guide](https://fal.ai/docs/documentation/setting-up/mcp). Use it to choose a model, then run it through artificer, which keeps the parts the fal MCP can't do: reading local and `gs://` inputs, writing outputs to your storage, prompt guides, brand defaults, and the post-processing and workflow tools. The two don't overlap in tool names.

### npx

```bash
claude mcp add artificer -- npx artificer-mcp
```

## Architecture

- **URI-first API** — every tool accepts local paths (`./foo.jpg`, `file:///...`) or URIs (`gs://bucket/key`, `https://...`). Storage resolution happens inside the tool.
- **Per-provider AI tools** — no unified `generate_video` enum; separate tools like `gemini_generate_video_from_image`. Each surfaces its native params. More providers pluggable.
- **Dynamic model IDs** — pass any model string. No hardcoded enums; the MCP stays forward-compatible as providers release new models.
- **Pluggable storage** — `StorageProvider` interface with URI scheme routing. Local + GCS fully implemented. S3 + OneDrive stubbed for contribution.
- **Two-tier tools** — primitives (one-op) and opinionated workflows (chained) clearly separated in descriptions.
- **Prompt guidance** — `*_prompt_guide` tools return structured markdown with official doc links, prompt templates, good/bad examples, and model-specific notes.

See [docs/](docs/) for detailed documentation per area.

## Documentation

| Doc | Covers |
|-----|--------|
| [UPGRADING.md](UPGRADING.md) | **Breaking changes and migrations between versions — read this first when a call that used to work starts failing** |
| [docs/storage.md](docs/storage.md) | Storage providers, URI routing, extending with new providers |
| [docs/image-gen.md](docs/image-gen.md) | Image generation tools (Nano Banana, fal models), prompt patterns |
| [docs/video-gen.md](docs/video-gen.md) | Veo video generation tools, model selection, prompt patterns |
| [docs/audio-gen.md](docs/audio-gen.md) | Gemini TTS speech generation + Lyria music generation (batch + realtime) |
| [docs/video-audio-post.md](docs/video-audio-post.md) | FFmpeg-backed video/audio post-processing tools |
| [docs/workflows.md](docs/workflows.md) | Opinionated compound workflows |
| [docs/brand-spec.md](docs/brand-spec.md) | Project-wide brand defaults via `ARTIFICER_BRAND_SPEC` |
| [docs/prompt-guides.md](docs/prompt-guides.md) | How prompt guides are structured and extended |
| [docs/adr/](docs/adr/) | Architectural decision records |

## Development

```bash
yarn install       # Install dependencies
yarn dev           # Run in development (tsx, no build needed)
yarn build         # Build for production (tsup)

# Checks
yarn lint          # ESLint
yarn lint:fix      # ESLint auto-fix
yarn format        # Prettier write
yarn format:check  # Prettier check
yarn typecheck     # tsc --noEmit
yarn test          # Vitest (unit + integration)
yarn test:unit     # Unit tests only
yarn test:integration  # Integration tests (requires ImageMagick + FFmpeg)
yarn test:coverage # Coverage report
yarn ci            # lint + format:check + typecheck + build + test:unit (what CI runs)
```

## Contributing

Contributions welcome, especially for:

- Additional storage providers (AWS S3, OneDrive, Azure Blob, etc.)
- Additional AI generation providers (Runway, Kling, OpenAI, etc.)
- Audio generation providers (ElevenLabs, Suno, etc.)
- Prompt guide improvements and corrections

See `docs/` for extension contracts. Before opening a PR, please run `yarn ci` to make sure all linting, types, build, and tests pass.

## License

Apache License 2.0 — see [LICENSE](LICENSE).

Copyright 2026 bthurlow.
