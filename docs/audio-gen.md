# Audio Generation

artificer-mcp ships AI-powered speech and music generation via Google's Gemini TTS and Lyria stacks. Both accept any output URI the storage layer supports; non-native output extensions are transcoded via ffmpeg.

## Speech (Gemini TTS)

### gemini_generate_speech

Generate natural-sounding speech from text. Returns PCM wrapped in WAV; other extensions (`.mp3`, `.aac`, `.ogg`, ...) are transcoded automatically.

| Param           | Default                | Description                                                                                                                                                                                                              |
| --------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `text`          | required               | Script to narrate                                                                                                                                                                                                        |
| `output`        | required               | Output path or URI (.wav / .mp3 / ...)                                                                                                                                                                                   |
| `model`         | `gemini-3.8-flash-tts` | Override via `ARTIFICER_TTS_MODEL`. Also valid: `gemini-3.8-flash-lite-tts`. The preview TTS models (`gemini-3.1-flash-tts-preview`, `gemini-2.5-flash-preview-tts`, `gemini-2.5-pro-preview-tts`) shut down 2026-12-18. |
| `voice`         | `Kore` (or brand spec) | Prebuilt voice name — `Kore`, `Puck`, `Zephyr`, `Charon`, `Fenrir`, `Leda`, `Aoede`, `Orus`, `Sage`, etc.                                                                                                                |
| `language_code` | —                      | Optional ISO code (e.g., `en-US`).                                                                                                                                                                                       |
| `style`         | —                      | Natural-language delivery style (tone / pace / emotion). Composed with `tts.accent` from the brand spec when set.                                                                                                        |

### Brand-spec fallbacks

When `ARTIFICER_BRAND_SPEC.tts.*` is set:

- `voice` falls back to `tts.voice`
- `style` composes from `tts.style` + `tts.accent` when the caller omits it
- `language_code` falls back to `tts.language_code`

Pair with `gemini_tts_prompt_guide` for the full voice catalog and style-prompt examples.

## Music (Lyria)

Two tools — batch for simple music-bed use cases, realtime for interactive / streaming.

### gemini_generate_music (Lyria 3 batch)

Generate music synchronously. Default model `lyria-3-clip-preview` returns a fixed 30-second MP3. `lyria-3-pro-preview` generates up to ~2 minutes (duration is prompt-driven — e.g., "30 second clip at 120 BPM...") and emits WAV.

| Param             | Default                | Description                                                               |
| ----------------- | ---------------------- | ------------------------------------------------------------------------- |
| `prompt`          | required               | Genre / tempo / mood / instruments description                            |
| `output`          | required               | Output path or URI                                                        |
| `model`           | `lyria-3-clip-preview` | Override via `ARTIFICER_LYRIA_MODEL`. Pro variant: `lyria-3-pro-preview`. |
| `negative_prompt` | —                      | What to avoid (e.g., "no vocals, no drums")                               |

### gemini_generate_music_live (Lyria RealTime)

Open a WebSocket session, send a weighted prompt, collect audio for `duration_seconds`, then force-close. Enforces a hard wall-clock deadline so the tool always returns even when the upstream session hangs. 48 kHz stereo PCM → WAV (transcoded if the output extension isn't `.wav`).

| Param                             | Default                     | Description                                |
| --------------------------------- | --------------------------- | ------------------------------------------ |
| `prompt`                          | required                    | Weighted prompt string                     |
| `output`                          | required                    | Output path or URI                         |
| `duration_seconds`                | required                    | Audio capture length                       |
| `model`                           | `models/lyria-realtime-exp` | Override via `ARTIFICER_LYRIA_LIVE_MODEL`. |
| `temperature`, `seed`, `guidance` | —                           | Generation controls                        |

Prefer `gemini_generate_music` for one-shot music beds (simpler, deterministic). Use realtime only when you need streaming / long-form / interactive prompting.

### Brand-spec fallbacks

`ARTIFICER_BRAND_SPEC.music.default_prompt` is used by higher-level workflows (e.g., `workflow_narrated_explainer`) when the caller doesn't pass their own prompt. The raw `gemini_generate_music` tools always require an explicit prompt.

## Stem separation

### fal_separate_audio

Splits a mixed track into stems (vocals, drums, bass, other, and with Demucs's 6-stem network also guitar and piano). Writes one file per stem into `output_dir` as `<basename>-<stem>.<ext>` and returns the stem → path map. Requires `FAL_KEY`.

```
fal_separate_audio({ model: "fal-ai/demucs", audio: "./song.wav", output_dir: "./stems", stems: ["vocals"] })
```

Typical uses: an isolated vocal for lip-sync (see `fal_lipsync_prompt_guide`) or for cleaner karaoke timing, and instrumental versions. Demucs puts every singer in one `vocals` stem; it can't split a duet (use `mvsep_separate_audio` below). See `fal_stem_separation_prompt_guide`.

### mvsep_separate_audio (duets)

Splits a duet into one stem per singer with MVSep's Male/Female separation (sep_type 57; MelRoformer 2025.01 with "extract vocals first", the settings proven on a duet). Writes `<basename>-male` and `<basename>-female` into `output_dir`. Requires `MVSEP_API_TOKEN` (mvsep.com/user-api). Other MVSep algorithms run through `sep_type` and `add_opt1..3`.

```
mvsep_separate_audio({ audio: "./master.wav", output_dir: "./stems" })
audio_gate({ input: "./stems/master-male.wav", output: "./stems/male-gated.wav", windows: [[52.1, 66.4], [173.6, 186.6]] })
```

- Send the full master. Then gate each stem to its singer's lines with `audio_gate`: the separator can route a whole line to the wrong stem, and lip-sync models mouth whatever they hear.
- Jobs are never published to MVSep's public demo page (`is_demo` is always 0).
- The job hash goes out as a progress message. A job that times out is cancelled (refunded if it hadn't started); pass `hash` instead of `audio` to collect one that finished.
- A free account allows 50 jobs a day, with 10 minutes and 100 MB per file, one job at a time. WAV output needs an account.

## Forced alignment (fal)

### align_text_to_audio

Times a **known** transcript (lyrics, script, voiceover) against its audio, returning line- and word-level start/end times and optionally writing `.lrc` (synced lyrics) or `.srt` (subtitles). Each non-empty line of `text` becomes one timed line. Default model: fal's ElevenLabs forced aligner ($0.22 per started hour of audio). Requires `FAL_KEY`. Unlike ASR, the words are always exactly your text; use `fal_transcribe` when you don't have it. See the alignment section of `transcription_prompt_guide`.

```
align_text_to_audio({ audio: "./stems/song-vocals.wav", text: "line one\nline two", output: "./song.lrc" })
```

The rest of the fal audio catalog (music, SFX, TTS, dialogue, ASR) is discoverable through `model_catalog` and runs through `fal_generate_music`, `fal_generate_speech` and `fal_transcribe`. Grouped guides: `fal_music_prompt_guide`, `fal_sfx_prompt_guide`, `fal_tts_prompt_guide`, `fal_dialogue_prompt_guide`.

## Prompt guide

`gemini_lyria_prompt_guide` — prompt anatomy, Lyria 3 Pro timestamp syntax, negative-prompt patterns, realtime session lifecycle, safety-filter notes.

## Prerequisites

- `GOOGLE_API_KEY` environment variable

## Composition with post-processing

Typical pipeline:

1. `gemini_generate_speech` → WAV narration
2. `gemini_generate_music` → MP3 / WAV music bed
3. `audio_mix` with `duck_to` / `duck_against_track` → one mixed track with the music ducked under the VO
4. `video_set_audio` to mux the final mix onto a finished video

`workflow_narrated_explainer` runs this entire chain in a single call.
