# Video & Audio Post-Processing

31 FFmpeg-backed tools for video and audio post-processing. Requires FFmpeg 6+ with `ffmpeg` and `ffprobe` in PATH (hard floor is 4.3 for `xfade`; 6+ is the tested baseline). A libass-enabled build is needed for `video_add_subtitles` burn-in.

## Video tools (18)

### Core operations

| Tool                        | Description                                                                                                                                                    | Key params                                                                                     |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `video_concatenate`         | Join videos end-to-end, optionally with a transition (fade/wipe/dissolve/slide/etc.) when `transition` is set                                                  | `inputs[]`, `reencode`, `transition`, `transition_duration`                                    |
| `video_from_image`          | Create a short video clip from a still image (title / end cards, static intros)                                                                                | `input` (image), `duration_seconds`, `frame_rate`, optional `width`/`height`, optional `audio` |
| `video_set_audio`           | Replace or add an audio track on a finished video (video stream copied, audio re-encoded)                                                                      | `input`, `audio`, `audio_codec`, `shortest`                                                    |
| `video_make_loop`           | Turn a clip into a seamless loop (rebound or crossfade), or measure an existing clip's loop seam. Output is silent H.264, and every built loop is seam-checked | `mode` (rebound/crossfade/check), `crossfade_seconds`, `max_duration`, `min_duration`          |
| `video_trim`                | Cut to time range                                                                                                                                              | `start_seconds`, `duration_seconds` or `end_seconds`, `reencode`                               |
| `video_change_aspect_ratio` | Reframe via crop or pad                                                                                                                                        | `aspect_ratio` ("9:16", "1:1", etc.), `mode` (crop/pad), `pad_color`                           |
| `video_convert_format`      | Change container format                                                                                                                                        | `format` (mp4/webm/mov/mkv/avi/flv). Codec picked per target.                                  |
| `video_change_speed`        | Speed up or slow down                                                                                                                                          | `speed` (2.0=2x), `preserve_audio` (true=pitch-preserving, limited to 0.5-2.0x)                |
| `video_set_resolution`      | Resize to target dimensions                                                                                                                                    | `preset` (480p/720p/1080p/1440p/4k) or explicit `width`/`height`, `preserve_aspect_ratio`      |

### Effects & overlays

| Tool                      | Description                                                                                                                                                                                                                                                                                                                         | Key params                                                                                   |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `video_add_transitions`   | xfade transitions between clips: one for every cut, or one per cut                                                                                                                                                                                                                                                                  | `inputs[]`, `transition` (fade/wipeleft/dissolve/...), `transitions[]` (per cut), `duration` |
| `video_assemble_edl`      | Music-video cut from an edit decision list in song time: shots on the beat grid, per-shot cut, flash (optionally tinted), dissolve, dip, composited element (fire, smoke, a raven) or wipe behind a still (a wing), fades in and out, punch-in zoom, lip-synced clips kept in sync. Frame-exact; checks every shot before rendering | `edl` or `edl_path`, `output`                                                                |
| `video_add_image_overlay` | Logo/watermark overlay                                                                                                                                                                                                                                                                                                              | `overlay` (image path), `x`, `y`, `opacity`, `start_seconds`, `end_seconds`                  |
| `video_add_text_overlay`  | Burn text onto video                                                                                                                                                                                                                                                                                                                | `text`, `font_file`, `font_size`, `color`, `box`, time range                                 |
| `video_add_subtitles`     | SRT/VTT/ASS subtitles                                                                                                                                                                                                                                                                                                               | `subtitle_file`, `burn_in` (true=rendered, false=soft track), `force_style`                  |
| `video_add_b_roll`        | Insert b-roll at a time point                                                                                                                                                                                                                                                                                                       | `main`, `b_roll`, `insert_at_seconds`, `b_roll_duration_seconds`, `replace_main_duration`    |

### Encoding controls

| Tool                   | Description                | Key params                                                             |
| ---------------------- | -------------------------- | ---------------------------------------------------------------------- |
| `video_set_bitrate`    | Target video/audio bitrate | `video_bitrate`, `audio_bitrate`, `two_pass`                           |
| `video_set_codec`      | Change codec + quality     | `video_codec`, `audio_codec`, `crf`, `preset`                          |
| `video_set_frame_rate` | Change fps                 | `frame_rate`, `drop_duplicate_frames` (true=fps filter, false=-r flag) |

## Audio tools (13)

| Tool                       | Description                                                                                                                                                                                                       | Key params                                                                                    |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `audio_extract_from_video` | Strip audio track from video                                                                                                                                                                                      | `codec` (copy/libmp3lame/aac/...), `bitrate`                                                  |
| `audio_mix`                | Mix 2+ audio tracks into one output with per-track volume and optional delay; supports sidechain ducking against a designated dialogue track                                                                      | `tracks[]`, `duration`, `duck_to`, `duck_against_track`, `duck_attack_ms`, `duck_release_ms`  |
| `audio_normalize`          | Loudness normalization                                                                                                                                                                                            | `mode` (loudnorm=EBU R128, peak=simple), `target_lufs` (-14 for Spotify/YT), `target_peak_db` |
| `audio_convert_format`     | Change container/codec                                                                                                                                                                                            | `format` (mp3/aac/wav/flac/ogg/opus), `codec`                                                 |
| `audio_convert_properties` | Multi-property change in one pass                                                                                                                                                                                 | `sample_rate`, `channels`, `bitrate`, `codec`                                                 |
| `audio_set_bitrate`        | Bitrate-only re-encode                                                                                                                                                                                            | `bitrate` (e.g., "128k")                                                                      |
| `audio_set_channels`       | Mono/stereo/5.1 conversion                                                                                                                                                                                        | `channels` (1/2/6/8)                                                                          |
| `audio_set_sample_rate`    | Resample audio                                                                                                                                                                                                    | `sample_rate` (22050/44100/48000/96000)                                                       |
| `audio_remove_silence`     | Trim silence                                                                                                                                                                                                      | `threshold_db`, `min_silence_duration`, `remove` (start/end/both/all)                         |
| `audio_beat_grid`          | Beat grid for cutting to music: tempo, beats, the bar position carrying the kick (`downbeats`, `half_bar`), the grid-to-attack `offset_s`, and the kick phase per section. Local analysis, a few seconds per song | `start`, `end` (song time), `output` (JSON), `beats_per_bar`, `bpm_hint`                      |
| `audio_info`               | Codec, sample rate, channels, duration, bitrate                                                                                                                                                                   | `input`                                                                                       |
| `audio_pad`                | Add silence before and/or after                                                                                                                                                                                   | `pad_start_seconds`, `pad_end_seconds`                                                        |
| `audio_gate`               | Keep only given time windows, silence the rest; same length and sample rate, ramps outside each window. For gating a duet's per-singer stems to each singer's lines                                               | `windows` ([start, end] s), `fade_ms`                                                         |

## Common patterns

### Cut on the beat the listener feels

```
audio_beat_grid input=./master.wav output=./beats.json
```

Snap cuts to `downbeats` (or `half_bar` for a faster pace), not to every beat: in most pop and hip-hop one beat per bar carries the kick, and a cut on any other beat reads as early or late. Add `offset_s` (usually a few hundredths of a second, negative) to a beat time to land on the kick's attack. If `sections` shows a different `kick_phase` or `null` somewhere, use that section's phase there. If `tempo_bpm` is double or half what you hear, rerun with `bpm_hint`.

### Assemble a music video on the beat

```
audio_beat_grid input=./master.wav output=./beats.json
video_assemble_edl edl_path=./edl.json output=./cut.mp4
```

`edl.json`, in song time (paths relative to the file):

```json
{
  "audio": "master.wav",
  "beat_grid": "beats.json",
  "width": 1920,
  "height": 1080,
  "fps": 24,
  "segments": [
    {
      "song": [49.3, 59.72],
      "shots": [
        { "clip": "takes/verse-a.mp4", "clip_song_start": 49.27 },
        {
          "clip": "takes/verse-a.mp4",
          "clip_song_start": 49.27,
          "start": 51.1,
          "snap": "half",
          "punch": 1.3,
          "fx": 0.56,
          "fy": 0.38
        },
        {
          "clip": "takes/verse-b.mp4",
          "clip_song_start": 49.27,
          "start": 55.0,
          "snap": "kick",
          "in": "flash"
        }
      ]
    }
  ]
}
```

- A segment is a range of the song. The output audio is those ranges joined (10 ms fades at each splice), so splice on the same bar position to keep the groove.
- A shot plays its clip from `start − clip_song_start`. For a lip-synced take, `clip_song_start` is the song time its audio began at, so it stays in sync wherever it is cut in.
- `snap`: `"kick"` = downbeats, `"half"` = downbeats plus mid-bar, `true` or `"beat"` = any beat. `beat_grid` supplies the beats, the kick reference and the grid-to-attack offset. A `"kick"` snap can move a cut up to half a bar, to wherever the kick sits in that song's bar, so the reply lists each moved shot's `requested_start` next to its `song_start`. To keep a cut near its time (a flash on a chorus entry, say), use `"half"` or `"beat"`.
- Every shot is checked before anything renders (clip too short, a start before the clip begins, a shot shorter than a frame, an unknown transition), and all problems come back at once.
- Shots are placed on the output frame grid from the absolute timeline, so cuts never drift. More than 24 shots render in batches through lossless intermediates (`ARTIFICER_EDL_SHOTS_PER_PASS` changes the batch size; each shot holds a decoder, so lower it on a small machine).
- Output is tagged BT.709 limited range, the convention for HD.

**Elements over a cut.** Name them under `fx` and use the name as a shot's `in`:

```json
"fx": {
  "burn":  {"src": "fx/fire.mp4",  "peak": 3.7, "max_lead": 0.9, "mode": "screen", "zoom": 1.4, "cx": 0.62, "cy": 0.55},
  "smoke": {"src": "fx/smoke.mp4", "peak": 2.3, "max_lead": 0.8, "mode": "matte_light", "lo": 25, "hi": 120,
            "grade": "colorchannelmixer=rr=0.80:gg=0.84:bb=0.92", "zoom": 2.1},
  "raven": {"src": "fx/raven.mp4", "peak": 1.2, "mode": "matte_dark", "post_speed": 2.2, "tail": 1.0}
}
```

- `peak` is the moment in the element (thickest smoke, wings spread) that lands on the cut; `max_lead` caps how early it appears over the previous shot.
- `screen` for light elements shot on black (fire). `matte_light` makes grey-on-black elements opaque (smoke, which `screen` leaves thin); `matte_dark` does the same for dark-on-white elements (a raven). `lo`/`hi` set the matte's luma ramp. `multiply` is see-through on dark elements: use `matte_dark`.
- `grade` is an ffmpeg filter chain for the element's colour: a studio-lit element needs darkening and cooling to sit in a night plate.
- `zoom`/`cx`/`cy` crop into elements that fill only part of their frame; `post_speed` speeds up everything after the peak; `tail` ends the element that long after its peak, fading out.
- Elements composite in RGB (blending in YUV tints everything green). Each adds an input to the final pass, two for a matte.

**Wipes with a still (`sweep`).** A dark element on white (a raven wing) crosses the frame left to right, and the incoming shot is revealed behind its centre line:

```json
"wing": {"type": "sweep", "src": "fx/wing.png", "dur": 0.8, "scale": 1.35, "margin_px": 430, "hflip": true,
         "blur": 9, "lo": 85, "hi": 200, "grade": "colorchannelmixer=rr=0.55:gg=0.58:bb=0.68"}
```

- The wipe takes `dur` seconds centred on the cut, eased in and out. Both shots keep playing in song sync through it, so a lip-synced clip stays in sync on either side of the edge.
- `src` is a still image; its alpha is the inverted luma through the `lo`..`hi` ramp, like `matte_dark`. `scale` sets its height against the frame's. `margin_px` is how far off-frame its centre starts and ends: at least half its width keeps it hidden on the window's first and last frames.
- `hflip` mirrors it: a wing's leading edge has to face the direction of travel or it reads as flying backward. `blur` is horizontal motion blur in pixels.
- The wipe takes `dur` seconds placed by `align`: `"center"` (the default) straddles the cut, `"end"` finishes on it, `"start"` begins on it.
- A sweep needs the previous shot in the same segment (the audio jumps at a segment boundary), a window inside the segment and inside the two shots it joins, clear of the previous transition's window, the outgoing clip running to the window's end and the incoming clip already started at its beginning. Anything else is reported before rendering.

**Dissolves, dips and fades.** `"in": "dissolve"` crossfades for 1 s centred on the cut; `"in": "dip"` takes 1 s through black, full black on the cut frame. For other lengths or colours, define them under `fx` (an entry named `dissolve` or `dip` replaces the default):

```json
"fx": {
  "slow":  {"type": "dissolve", "dur": 2, "align": "end"},
  "ember": {"type": "dip", "dur": 0.6, "color": "#1a0c04"}
},
"fade_in":  {"dur": 1.5},
"fade_out": {"dur": 3, "audio": true}
```

- A dissolve keeps both shots playing in song sync through the mix, like a sweep, so lip-synced takes stay in sync inside it. It has the same rules: the previous shot in the same segment, the window inside both shots and clear of the previous transition, and enough footage: the outgoing clip past the window's end and the incoming clip before its start (half of `dur` each when centred). `align` works as for a sweep; `"end"` puts the incoming shot full on the beat.
- A dip never shows the two shots together, so it needs no extra footage and works across a segment boundary. Half of `dur` is on each side of the cut.
- `fade_in` and `fade_out` fade the start and end of the video from and to `color` (black by default). `audio: true` fades the audio over the same time; it is off by default because a master usually starts and ends itself.
- `flash.color` tints the flash: the colour, scaled by `strength`, is added to the picture in RGB (e.g. `"#ffd9a0"` for a warm lamp bloom). Without it the flash is a plain brightness lift, as before.
- Colours are ffmpeg colour names, `#RRGGBB` or `0xRRGGBB`.

### Convert landscape video to portrait for Reels/Shorts

```
video_change_aspect_ratio input=./landscape.mp4 output=./portrait.mp4 aspect_ratio=9:16 mode=crop
```

### Join clips with a crossfade

```
video_concatenate inputs=[clip1.mp4, clip2.mp4, clip3.mp4] output=./joined.mp4 transition=fade transition_duration=0.5
```

Transitions force re-encode and yuv420p output for broad player compatibility. `video_add_transitions` is also available if you want the xfade-specific surface. Inputs must share resolution and frame rate — use `video_set_resolution` first if they differ.

### Add a logo watermark

```
video_add_image_overlay input=./video.mp4 overlay=./logo.png output=./branded.mp4 x="main_w-overlay_w-10" y=10 opacity=0.7
```

Position supports FFmpeg expressions for dynamic placement.

### Prepare audio for Spotify upload

```
audio_normalize input=./raw.wav output=./mastered.wav mode=loudnorm target_lufs=-14 target_peak_db=-1
```

Common loudness targets: -14 LUFS (Spotify/YouTube), -16 LUFS (Apple Music), -23 LUFS (EBU broadcast).

### Trim silence from a podcast recording

```
audio_remove_silence input=./raw.mp3 output=./clean.mp3 threshold_db=-40 min_silence_duration=1.0 remove=both
```

`remove=both` trims leading and trailing silence. Use `remove=all` to also cut mid-audio silence (may sound unnatural).

### Insert b-roll as a cutaway

```
video_add_b_roll main=./interview.mp4 b_roll=./product-shot.mp4 output=./final.mp4 insert_at_seconds=15 b_roll_duration_seconds=3 replace_main_duration=true
```

`replace_main_duration=true` keeps the main audio continuous (standard cutaway pattern). Set to `false` to insert additively (extends total length).

### Duck a music bed under dialogue

```
audio_mix tracks=[{input:./vo.wav, volume:1.0}, {input:./music.mp3, volume:0.6}] output=./mixed.wav duck_to=-14 duck_against_track=1
```

Track 0 (dialogue) drives a sidechain compressor against track 1 (music). Whenever the VO is audible, the music drops by the `duck_to` amount (dB). `duck_attack_ms` / `duck_release_ms` shape the envelope.

### Turn a title card into a short clip

```
video_from_image input=./title-card.png output=./title.mp4 duration_seconds=2.5 frame_rate=30 width=1080 height=1920
```

Output is H.264 + yuv420p so it concatenates cleanly with other clips via `video_concatenate`.

### Attach a finished mix to a finished video

```
video_set_audio input=./video.mp4 audio=./mixed.wav output=./final.mp4 audio_codec=aac shortest=true
```

Video is stream-copied (no re-encode). Use after `audio_mix` to produce the final broadcast file.

### Make a Spotify Canvas loop (3–8s, silent)

```
video_make_loop input=./shot.mp4 output=./canvas.mp4 mode=rebound min_duration=3 max_duration=8
```

`rebound` plays the clip forward, then in reverse, dropping the duplicated turn-around frames so neither end stalls. For a clip that should keep moving in one direction, use `mode=crossfade` instead: it blends the last `crossfade_seconds` into the start. Duration limits are applied without cutting the loop mid-cycle: `max_duration` trims the source before the loop is built, and `min_duration` repeats whole cycles.

The result reports a seam verdict. It judges the last→first step against the clip's own frame-to-frame motion (SSIM), not a fixed threshold, so fast footage is not penalized for moving. Run `mode=check` on a generated first=last-frame clip to see whether it actually closed the loop before you ship it.

`rebound` holds the whole source in memory (FFmpeg's `reverse` filter), so it refuses clips above about 1.5 GB of decoded frames, roughly 16s at 1080p. Pass `max_duration` to stay under.

## Codec defaults

When no explicit codec is specified, tools pick sensible defaults by output extension:

| Extension       | Video codec | Audio codec |
| --------------- | ----------- | ----------- |
| `.mp4`          | libx264     | aac         |
| `.mov`          | libx264     | aac         |
| `.webm`         | libvpx-vp9  | libopus     |
| `.mkv`          | libx264     | aac         |
| `.mp3`          | —           | libmp3lame  |
| `.aac` / `.m4a` | —           | aac         |
| `.wav`          | —           | pcm_s16le   |
| `.flac`         | —           | flac        |
| `.ogg`          | —           | libvorbis   |
| `.opus`         | —           | libopus     |

## Architecture

- **FFmpeg wrapper** (`src/utils/exec-ffmpeg.ts`): `ffmpeg()`, `ffmpegBatch()`, `ffprobe()`, `getVideoInfo()`. Uses `execFile` (no shell) with configurable timeouts (120s default, 600s batch).
- **Video module** (`src/video/`): types + index with all 16 tool registrations.
- **Audio module** (`src/audio/`): types + index with all 9 tool registrations.
- **ADR**: See [docs/adr/004-imagemagick-cli-wrapper.md](adr/004-imagemagick-cli-wrapper.md) for the CLI wrapper pattern that both ImageMagick and FFmpeg follow.
